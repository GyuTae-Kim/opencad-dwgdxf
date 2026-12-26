/**
 * 여러 도면을 내보내기 전에 한꺼번에 점검하는 차례(CHECKSET — 793차). 화면(checkset-ui.ts) 없이 돈다. 파일 모으기는 여러 도면 바꾸기(batchrun.ts)와 같다.
 *  - 도면마다 워커가 읽은 것(edit/check/facts.ts)을 모아, 다른 도면과 견주어야 아는 것까지 찾은 것(Finding)으로 바꾼다. 고르기를 바꾸면 다시 읽지 않고 다시 모은다
 *  - 무엇이 잘못인지 단정하지 않는다: 이 도면의 값과, 견준 값(실제 길이 · 다른 도면의 값 · 뷰포트의 축척)을 함께 적는다
 *  - 고른 것만 고친다(799차): 무엇을 고칠 수 있고 어떻게 바뀌는지는 checkfix.ts가 답한다. 여러 도면은 새 파일로, 열린 도면은 그 편집에 한다. 고친 도면은 다시 점검해 남은 것을 보인다
 *  - 「그대로 두기」로 한 것은 접어 둔다. 파일의 지문과 찾은 것의 내용으로 기억해, 그 객체가 바뀌면 다시 나온다
 *  - 도면끼리 견주는 것(부호와 일람표 · 참조 기호 · 도면 목록 — 809차)은 crosscheck.ts가 한다
 *  - 한 번에 한 도면만 읽는다. 읽지 못한 도면은 까닭을 적고 다음으로 간다
 *
 * AutoCAD의 Batch Standards Checker는 이름 있는 객체를 표준 파일과 견주고 보고서를 낸다(도움말을 읽음). 표준에 없는 도면층은 그것과 같은 뜻이고, 나머지와 아래는 정한 것이다.
 */
import type { AnnoFact, DimFact, DrawingFacts, PaperFact, Spot, TitleFact, TwinFact, ViewFact } from '../edit/check/facts';
import type { SumWhy } from '../edit/check/dimchain';
import type { ExtractResult } from '../edit/extract';
import { type TitleCell, type TitleRow, guessTitles } from '../edit/batch/titles';
import { DRAWN } from '../edit/batch/job';
import { NAMES, NUMBERS, REVS, SCALES, bareTag, guess, scaleText, scalesIn } from '../edit/batch/titletags';
import type { DrawingEdits, Refusal } from '../edit/batch/job';
import { type FixLine, type LayerLook, idleJob } from '../edit/check/looks';
import type { BatchReport, WriteWarning } from '../worker/protocol';
import { tableKey } from '../core/model';
import { unitName } from '../core/units';
import { type Failure, convertFailure } from '../convert/rules';
import { type BatchFile, unread } from './batchrun';
import { jobOf } from './checkfix';
import type { Word } from './changewords';
import { type EngineClient, EngineError } from './engine';
import { CROSS_NOTES, CROSS_SAYS, type CrossFound, type CrossKind, type CrossPlace, type CrossSay, type CrossView, crossCheck, noPick } from './crosscheck';
import { baseName } from './export';
import { nameOrder } from './nameorder';
import { SeeThrough } from './throughrefs';

/** 갈래의 차례가 번호의 차례다 */
export const CHECKS = {
  tag: '평면의 부호와 일람표가 다름',
  call: '참조 기호가 가리키는 도면이나 상세가 없음',
  lone: '가리키는 기호가 없는 상세',
  index: '도면 목록과 표제란이 다름',
  vague: '읽지 못한 부호와 개수',
  dim: '치수의 글이 실제와 다름',
  sum: '이어진 치수의 합과 전체 치수가 다름',
  round: '반올림 때문에 합이 맞지 않는 치수',
  lfac: '뷰포트의 축척에 맞지 않는 배치 치수',
  late: '도면을 고친 뒤 맞추지 않은 점 번호와 좌표표',
  number: '도면 번호가 겹치거나 빠짐',
  blank: '표제란의 빈 칸',
  odd: '다른 도면과 다른 표제란 값',
  scale: '표제란과 뷰포트의 축척이 다름',
  unit: '다른 도면과 다른 도면 단위',
  ref: '찾지 못한 참조 파일',
  font: '찾지 못한 글꼴',
  view: '빈 뷰포트',
  lock: '잠그지 않은 뷰포트',
  anno: '뷰포트와 다른 주석 축척',
  outside: '용지 밖으로 나간 객체',
  twin: '똑같이 겹쳐 그린 객체',
  zero: '도면층 0에 그린 객체',
  defp: 'Defpoints에 그린 객체',
  layer: '표준에 없는 도면층',
  empty: '빈 도면층과 쓰지 않는 블록',
} as const;
export type CheckKind = keyof typeof CHECKS;
export const CHECK_ORDER = Object.keys(CHECKS) as CheckKind[];
/** 표제란의 칸에서 고칠 수 있는 갈래 */
export const TITLE_KINDS: ReadonlySet<CheckKind> = new Set(['number', 'blank', 'odd', 'scale']);
/** 도면에 자리가 있어 그림에 번호를 놓는 갈래 */
export const MARKED: ReadonlySet<CheckKind> = new Set(['tag', 'call', 'lone', 'index', 'vague', 'dim', 'sum', 'round', 'lfac', 'late', 'number', 'blank', 'odd', 'scale', 'view', 'lock', 'anno', 'outside', 'twin']);

export interface CheckFile {
  readonly id: number;
  /** 지금 보는 파일. 고친 뒤에는 고친 것이다 */
  file: BatchFile;
  state: 'new' | 'reading' | 'done' | 'failed';
  /** 진행 몫(0~1), 모르면 −1 */
  progress: number;
  facts?: Facts;
  failure?: Failure;
  /** 점검한 때의 고친 횟수(열린 도면) */
  stamp?: number;
  /** 고치기 전의 파일과 점검한 것 */
  first?: { file: BatchFile; facts: Facts };
  /** 새 파일로 고친 것 */
  out?: Blob;
  /** 고친 것과 고치지 않은 것 */
  log: FixLine[];
  /** 마지막에 새 파일로 내지 않은 까닭 */
  refused?: Refusal;
  warnings?: readonly WriteWarning[];
  /** 찾지 못했지만 AutoCAD에 함께 든 것으로 짐작해 말하지 않은 글꼴 */
  assumed?: string[];
}

export type Facts = DrawingFacts & { refused?: Refusal; source?: BatchReport['source'] };

export interface Finding {
  kind: CheckKind;
  /** 없으면 묶음 전체의 것 */
  file: CheckFile | null;
  /** 도면 안의 번호. 묶음 전체의 것은 0 */
  no: number;
  spot: Spot | null;
  /** 무엇의: 칸의 태그 · 파일 · 글꼴 · 도면층 */
  name: string;
  /** 이 도면의 값과 견준 값. 없으면 빈 글 */
  mine: string;
  other: string;
  /** 객체나 다른 도면의 수 */
  n: number;
  /** 용지 밖에 통째로 있는 수, 합이 다른 치수 가운데 손으로 적은 것의 수 */
  whole?: number;
  /** 합이 다른 까닭(810차) */
  why?: SumWhy;
  /** 이 찾은 것의 표시: 갈래 · 객체 · 값이 같으면 같다. 고른 것과 그대로 두기로 한 것을 이것으로 기억한다 */
  mark: string;
  /** 도면끼리 견준 것(809차): 말하는 글과 그 값, 함께 볼 다른 도면의 자리, 고르면 바꿀 글 */
  say?: CrossSay;
  args?: string[];
  places?: CrossPlace<CheckFile>[];
  put?: { at: string; value: string };
  /** 읽은 것 그대로: 고칠 수 있는지를 정하는 데 쓴다 */
  src?: DimFact | PaperFact | TwinFact | ViewFact | AnnoFact;
}

/** 그대로 두기로 한 것: 파일의 지문(없으면 이름) → 표시 → 그때의 파일 이름들 */
export type Kept = Record<string, Record<string, string[]>>;

export type CheckEngine = Pick<EngineClient, 'check' | 'titles' | 'cancel' | 'batch'>;

/**
 * AutoCAD에 함께 든 SHX 글꼴. 받는 쪽에도 있으므로 찾지 못했다고 하지 않는다(794차에 근거를 확인).
 * 큰 글꼴 열 개는 도움말 「About Using Asian Big Font SHX Files」(2018)의 「제품에 든 아시아 말 큰 글꼴」 표, txt와 simplex는 「About Substitute Fonts」(2027)가
 * 글꼴이 없을 때 처음 설정으로 쓴다고 적은 것이다
 */
const shxNames = (list: string): Set<string> => new Set(list.split(' ').map((n) => `${n}.shx`));
export const BUNDLED = shxNames('@extfont2 bigfont chineset extfont extfont2 gbcbig whgdtxt whgtxt whtgtxt whtmtxt txt simplex');
/** 함께 든 것으로 알려져 있으나 도움말에서 목록을 찾지 못한 것. 찾지 못했다고 하지는 않되, 짐작이라고 도면마다 적는다 */
export const ASSUMED = shxNames(
  'monotxt complex italic romans romand romanc romant italicc italict scripts scriptc greeks greekc gothice gothicg gothici cyrillic cyriltlc syastro symap symath symeteo symusic isocp isocp2 isocp3 isoct isoct2 isoct3 gdt amgdt gbenor gbeitc special ltypeshp',
);

export { NUMBERS, SCALES, guess, scaleText, scalesIn };

export const pathOf = (f: CheckFile): string => [f.file.folder, f.file.name].filter(Boolean).join('/');

/** 표제란의 줄 하나 */
export interface TitleLine {
  file: CheckFile;
  title: TitleFact;
}

/** 글로 적은 표제란에서 그 뜻의 칸의 이름. 태그의 규칙에 없는 말일 수 있다 */
export const roleTag = (rows: readonly TitleRow[], role: NonNullable<TitleCell['role']>): string => rows.flatMap((r) => (r.drawn ? r.cells.filter((c) => c.role === role) : []))[0]?.tag ?? '';
/** 그 태그의 칸. 글로 적은 표제란은 도면마다 이름의 말이 다를 수 있어, 없으면 뜻이 같은 칸이다 */
export const cellFor = (row: TitleRow, tag: string, role: NonNullable<TitleCell['role']>): TitleCell | undefined => row.cells.find((c) => c.tag === tag) ?? (row.drawn ? row.cells.find((c) => c.role === role) : undefined);

/** 도면마다 표제란에 적힌 번호들. sheets = 도면마다의 줄. 어느 블록이 표제란이고 어느 칸이 번호인지는 함께 짐작한다(797차) */
export function numbersOf(sheets: readonly (readonly TitleRow[])[]): string[][] {
  const picked = guessed(sheets);
  const own = sheets.map((rows) => rows.filter((r) => picked.has(tableKey(r.block))));
  const all = own.flat();
  const tag = guess([...new Set(all.flatMap((r) => r.cells.map((c) => c.tag)))], NUMBERS) || roleTag(all, 'number');
  return own.map((rows) => (tag ? [...new Set(rows.flatMap((r) => ((v) => (v && !HOLLOW.test(v) ? [v] : []))(same(cellFor(r, tag, 'number')?.value ?? ''))))] : []));
}

/** 필드가 값을 찾지 못해 남는 글 */
const HOLLOW = /^(?:-{4,}|#{4,})$/;
const same = (v: string): string => v.normalize('NFKC').replace(/\s+/g, ' ').trim();

/** 워커 둘이 나눠 읽을 때: 이보다 적은 도면은 워커를 띄우는 값이 더 들고, 둘째 워커는 이 크기(바이트)까지만 맡는다 */
const PAIRED = 3;
const SMALL = 24_000_000;

/** 빠진 번호로 볼 틈: 이보다 넓으면 다른 갈래의 번호다 */
const GAP = 5;

/** 차례에서 빠진 번호: 숫자 앞뒤가 같은 것끼리 셋 넘게 있을 때, 그 간격으로 뛰어 비는 자리 */
export function missingNumbers(values: readonly string[]): { no: string; from: string; to: string }[] {
  const groups = new Map<string, Map<number, { text: string; make: (n: number) => string }>>();
  for (const v of values) {
    const runs = [...v.matchAll(/\d+/g)];
    const last = runs.at(-1);
    if (!last) continue;
    // 「3 / 12」 「3 of 12」의 뒤는 전체 매수다
    const was = runs.at(-2);
    const whole = was && last.index + last[0].length === v.length && ['/', 'of'].includes(v.slice(was.index + was[0].length, last.index).trim().toLowerCase());
    const { index, 0: digits } = whole ? was : last;
    const [head, tail] = [v.slice(0, index), v.slice(index + digits.length)];
    if (digits.length > 9) continue;
    const key = `${head.toUpperCase()}\u0000${tail.toUpperCase()}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = new Map()));
    g.set(Number(digits), { text: v, make: (n) => head + String(n).padStart(digits.length, '0') + tail });
  }
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const out: { no: string; from: string; to: string }[] = [];
  for (const g of groups.values()) {
    if (g.size < 3) continue;
    const list = [...g].sort((a, b) => a[0] - b[0]);
    const step = list.slice(1).reduce((s, x, i) => gcd(s, x[0] - list[i]![0]), 0);
    for (let i = 1; i < list.length; i++) {
      const [[a, from], [b, to]] = [list[i - 1]!, list[i]!];
      if ((b - a) / step - 1 > GAP) continue;
      for (let n = a + step; n < b; n += step) out.push({ no: from.make(n), from: from.text, to: to.text });
    }
  }
  return out;
}

/**
 * 표제란으로 짐작한 블록(titles.ts guessTitles) 가운데, 문이나 볼트의 이름표를 뺀 것. 속성이 든 블록이 이름표뿐인 묶음에서도 짐작은 하나를 고르는데, 그 빈 칸을 표제란의
 * 빈 칸이라고 하면 안 된다: 놓인 데의 반 넘게에서 혼자이고, 속성이 둘 넘거나 번호 · 축척의 칸이 있어야 한다
 */
export function guessed(sheets: readonly (readonly TitleRow[])[]): Set<string> {
  const picked = guessTitles(sheets);
  const at = new Map<string, Map<string, number>>();
  const tags = new Map<string, Set<string>>();
  sheets.forEach((rows, i) => {
    for (const r of rows) {
      if (r.drawn) continue;
      const k = tableKey(r.block);
      if (!at.has(k)) {
        at.set(k, new Map());
        tags.set(k, new Set());
      }
      const place = `${i}\u0000${r.place}\u0000${r.sheet ?? ''}`;
      at.get(k)!.set(place, (at.get(k)!.get(place) ?? 0) + 1);
      for (const c of r.cells) tags.get(k)!.add(c.tag);
    }
  });
  return new Set(
    [...picked].filter((k) => {
      // 글로 적은 표제란은 칸의 이름으로 찾은 것이고, 모형 하나에 여럿일 수 있다
      if (k === DRAWN) return true;
      const [places, own] = [[...at.get(k)!.values()], [...tags.get(k)!]];
      return places.filter((n) => n === 1).length * 2 > places.length && (own.length > 1 || !!guess(own, NUMBERS) || !!guess(own, SCALES));
    }),
  );
}

/** 파일로 주고받고 이 브라우저에 두는 점검 설정 */
export interface CheckSetup {
  type: typeof SETUP;
  version: 1;
  off: CheckKind[];
  /** looks = 도면층의 정의(799차 — 없는 도면에 만들 때 쓴다) */
  standard: { name: string; layers: string[]; looks?: LayerLook[] } | null;
}
const SETUP = 'opencad-checkset';
const standardOf = (name: string, names: string[], looks: LayerLook[] = []): NonNullable<CheckSet['standard']> => ({ name, names, layers: new Set(names.map(tableKey)), looks });

/** 글의 지문(FNV-1a 둘) */
const hashOf = (s: string): string => {
  let [a, b] = [0x811c9dc5, 0x9e3779b9];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ (c + i), 0x85ebca6b);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
};
/** 자리까지 같아야 같은 것인 갈래: 옮기거나 늘이면 다시 보인다 */
const PLACED: ReadonlySet<CheckKind> = new Set(['outside', 'twin', 'view']);

/** 틀이 든 참조와 함께 다시 읽은 줄들(800차)에 자리를 붙인다. 속성 블록은 점검할 때 잰 자리 그대로다 */
export const titleFacts = (rows: readonly TitleRow[], had: readonly TitleFact[]): TitleFact[] =>
  rows.flatMap((row) => {
    if (row.drawn) return [{ row, spot: { space: row.drawn.space, place: row.place, handles: row.drawn.handles, boxes: [row.drawn.box] }, at: row.drawn.boxes }];
    const own = had.find((t) => t.row.handle === row.handle && t.row.place === row.place);
    return own ? [{ ...own, row }] : [];
  });

export class CheckSet {
  files: CheckFile[] = [];
  /** 넣은 것 가운데 도면이 아닌 파일의 이름(소문자): 참조와 글꼴을 찾을 때 본다 */
  readonly rest = new Set<string>();
  readonly on = new Set<CheckKind>(CHECK_ORDER);
  /** 고른 표제란 블록(이름의 대문자)과 칸. 빈 글이면 짐작한다 */
  block = '';
  numberTag = '';
  scaleTag = '';
  /** 표준 도면의 도면층(layers는 이름의 대문자) */
  standard: { name: string; names: string[]; layers: Set<string>; looks: LayerLook[] } | null = null;
  /** 고칠 때 고른 것(799차): 표준에 없는 도면층마다 옮길 층 · 도면층 0과 Defpoints의 것을 옮길 층 · 글꼴마다 바꿀 글꼴 */
  readonly to = { layers: new Map<string, string>(), zero: '', defp: '', fonts: new Map<string, string>() };
  /** 부호와 일람표를 견줄 때 고른 것(809차)과, 창에 보일 것 */
  readonly pick = noPick();
  cross: CrossView<CheckFile> = { tables: [], shapes: [], sheets: [], notes: new Map() };
  /** 고칠 것으로 고른 찾은 것(도면 번호와 표시) */
  readonly chosen = new Set<string>();
  /** 잠긴 도면층의 것도 고친다 */
  locked = false;
  kept: Kept = {};
  /** 그대로 두기로 해 접어 둔 것 */
  folded: Finding[] = [];
  /** 도는 일 */
  doing: 'check' | 'fix' | null = null;
  running = false;
  todo = 0;
  finished = 0;
  /** 모은 것. 바뀌면 다시 셈한다 */
  findings: Finding[] = [];
  /** 표제란 줄들 */
  lines: TitleLine[] = [];
  /** 반이 안 되는 도면만 채워 빈 칸이라고 하지 않은 태그 */
  sparse: string[] = [];
  onChange?: (f: CheckFile | null) => void;
  onEnd?: (stopped: boolean, what: 'check' | 'fix') => void;
  /** 그대로 두기로 한 것이 바뀌었다 */
  onKeep?: (before: Kept, after: Kept) => void;
  private serial = 0;
  private stops = 0;
  private readonly through: SeeThrough;
  /** 지금 함께 읽는 둘째 워커 */
  private helper: CheckEngine | null = null;

  constructor(
    readonly engine: CheckEngine,
    /** 이 브라우저에 있는 SHX 글꼴인지 */
    private readonly hasFont: (name: string) => boolean = () => false,
    /** 이 브라우저에 있는 SHX 글꼴의 이름들 */
    readonly fontNames: () => readonly string[] = () => [],
    /** 점검할 때 함께 읽을 둘째 워커(811차). 없으면 하나씩 읽는다 */
    private readonly mate: () => CheckEngine | null = () => null,
  ) {
    this.through = new SeeThrough(engine);
  }

  add(files: readonly BatchFile[], rest: readonly string[]): void {
    for (const file of files) this.files.push({ id: ++this.serial, file, state: 'new', progress: 0, log: [] });
    for (const n of rest) this.rest.add(n.toLowerCase());
    this.files.sort((a, b) => nameOrder(pathOf(a), pathOf(b)) || a.id - b.id);
    this.gather();
  }

  clear(): void {
    this.stop();
    this.files = [];
    this.rest.clear();
    this.chosen.clear();
    [this.block, this.numberTag, this.scaleTag] = ['', '', ''];
    for (const m of [this.pick.tables, this.pick.shapes, this.pick.sheets]) m.clear();
    this.gather();
  }

  /** 도면을 뺀다(닫은 열린 도면) */
  remove(test: (f: CheckFile) => boolean): void {
    this.files = this.files.filter((f) => !test(f));
    this.gather();
  }

  stop(): void {
    if (!this.running) return;
    this.stops++;
    this.engine.cancel();
    this.helper?.cancel();
    this.helper = null;
    const what = this.doing ?? 'check';
    [this.running, this.doing] = [false, null];
    for (const f of this.files) if (f.state === 'reading') f.state = f.facts ? 'done' : 'new';
    this.gather();
    this.onEnd?.(true, what);
  }

  /** 읽지 않은 도면과, 점검한 뒤 고친 열린 도면을 읽는다. 못 읽은 것은 다시 해 본다 */
  run(): Promise<void> {
    return this.each('check', this.files.filter((f) => f.state !== 'done' || this.stale(f)), (f, live, engine) => this.read(f, live, f.file, engine), true);
  }

  /** 점검한 뒤에 고친 열린 도면 */
  stale = (f: CheckFile): boolean => !!f.file.live && f.stamp !== f.file.live.stamp();

  private async read(f: CheckFile, live: () => boolean, file = f.file, engine = this.engine): Promise<boolean> {
    const stamp = file.live?.stamp();
    const data = await file.arrayBuffer();
    if (!live()) return false;
    const facts: Facts = await engine.check(file.name, data, (_, p) => live() && this.at(f, p));
    if (!live()) return false;
    [f.file, f.facts, f.stamp] = [file, facts, stamp];
    return true;
  }

  /** 고칠 것이 있는 도면들과 저마다의 할 일 */
  ready = (): CheckFile[] => this.files.filter((f) => f.facts && !idleJob(jobOf(this, f)));

  /** 고른 것을 고친다. 낸 파일은 다시 점검해, 그 자리에 고친 도면을 둔다. 처음 파일은 first에 남는다 */
  fix(): Promise<void> {
    return this.each('fix', this.ready(), async (f, live) => {
      f.refused = undefined;
      // 창을 연 채 도면을 고칠 수 있다: 달라졌으면 다시 보고, 그대로인 것만 고친다
      if (this.stale(f)) {
        if (!(await this.read(f, live))) return;
        this.gather();
      }
      const job = jobOf(this, f);
      if (idleJob(job)) return;
      const { file, facts } = f;
      if (file.live) {
        const lines = await file.live.fix(job, this.locked);
        if (!live()) return;
        f.log.push(...lines);
        await this.read(f, live);
      } else {
        const edits: DrawingEdits = { attribs: [], finds: [], kinds: [], blocks: true, locked: this.locked, fix: job };
        const data = await file.arrayBuffer();
        if (!live()) return;
        const got = await this.engine.batch(file.name, data, edits, 'same', (stage, p) => live() && this.at(f, stage === 'read' ? p * 0.3 : stage === 'compare' ? 0.4 + p * 0.4 : -1), true);
        if (!live()) return;
        const { report } = got;
        if (!got.data) {
          [f.refused, f.warnings] = [report.refused, report.warnings];
          // 고칠 것이 모두 까닭이 있어 그대로 둔 도면
          if (!report.refused) f.log.push(...(report.fixed ?? []));
          return;
        }
        const blob = new Blob([got.data as BlobPart], { type: report.source.format === 'dxf' ? 'application/dxf' : 'application/acad' });
        if (!(await this.read(f, live, { name: file.name, folder: file.folder, size: blob.size, arrayBuffer: () => blob.arrayBuffer() }))) return;
        f.first ??= { file, facts: facts! };
        f.out = blob;
        f.log.push(...(report.fixed ?? []));
      }
      for (const k of this.chosen) if (k.startsWith(`${f.id}\n`)) this.chosen.delete(k);
    });
  }

  /** 낸 파일을 버리고 처음 파일로 돌아간다. 열린 도면에서 고친 것은 그 도면에서 되돌린다 */
  revert(): void {
    for (const f of this.files) {
      f.refused = undefined;
      if (f.first) [f.file, f.facts, f.first, f.out, f.log] = [f.first.file, f.first.facts, undefined, undefined, []];
    }
    this.gather();
  }

  /** 새 파일로 고친 도면들 */
  made = (): CheckFile[] => this.files.filter((f) => f.first);

  private at(f: CheckFile, p: number): void {
    f.progress = p;
    this.onChange?.(f);
  }

  /**
   * 차례로 한다. pair = 읽기만 하는 일이라 워커 둘이 나눠 해도 되는 것(811차): 도면마다 따로 읽어 모으므로 답은 읽은 차례와 상관없다. 둘째는 작은 파일만 맡고, 메모리가 모자라 읽지 못한 것은 끝에 하나씩
   * 다시 읽는다
   */
  private async each(what: 'check' | 'fix', list: readonly CheckFile[], work: (f: CheckFile, live: () => boolean, engine: CheckEngine) => Promise<unknown>, pair = false): Promise<void> {
    if (this.running || !list.length) return;
    const mine = this.stops;
    const live = (): boolean => mine === this.stops;
    [this.running, this.doing, this.todo, this.finished] = [true, what, list.length, 0];
    this.onChange?.(null);
    const rest = [...list];
    const again: CheckFile[] = [];
    const lane = async (engine: CheckEngine, most: number): Promise<void> => {
      for (;;) {
        const i = rest.findIndex((f) => f.file.size <= most);
        const f = i < 0 ? undefined : rest.splice(i, 1)[0];
        if (!f) return;
        [f.state, f.progress, f.failure] = ['reading', -1, undefined];
        this.onChange?.(f);
        try {
          await work(f, live, engine);
          if (!live()) return;
          f.state = 'done';
        } catch (e) {
          if (!live()) return;
          if (this.helper && e instanceof EngineError && (e.code === 'memory' || e.code === 'worker')) {
            f.state = 'new';
            again.push(f);
            continue;
          }
          // 고치다 실패해도 앞서 점검한 것은 그대로다
          [f.state, f.failure] = [f.facts ? 'done' : 'failed', e instanceof EngineError ? convertFailure(e.code, e.message) : unread(e, f.file.size)];
        }
        this.finished++;
        this.onChange?.(f);
      }
    };
    this.helper = pair && list.length > PAIRED ? this.mate() : null;
    await Promise.all([lane(this.engine, Infinity), ...(this.helper ? [lane(this.helper, SMALL)] : [])]);
    if (!live()) return;
    this.helper = null;
    rest.push(...again);
    await lane(this.engine, Infinity);
    if (!live()) return;
    await this.through.all(this.files.flatMap((f) => (f.facts ? [{ file: f.file, links: f.facts.links, veiled: f.facts.veiled, facts: f.facts }] : [])), live, (x) => x.facts.titles.map((t) => t.row), (rows, x) => void (x.facts.titles = titleFacts(rows, x.facts.titles)));
    if (!live()) return;
    [this.running, this.doing] = [false, null];
    this.gather();
    this.onEnd?.(false, what);
  }

  // --- 고르기와 그대로 두기 --------------------------------------------------------

  isChosen = (f: Finding): boolean => !!f.file && this.chosen.has(`${f.file.id}\n${f.mark}`);
  choose(list: readonly Finding[], on: boolean): void {
    for (const f of list) {
      if (!f.file) continue;
      const k = `${f.file.id}\n${f.mark}`;
      if (on) this.chosen.add(k);
      else this.chosen.delete(k);
    }
    this.onChange?.(null);
  }

  /** 도면의 지문. 다른 이름으로 저장해도 그대로다. 없으면 이름 */
  private idOf = (f: CheckFile): string => f.facts?.id || f.file.name.toLowerCase();
  private isKept(f: Finding, alone: ReadonlySet<string>): boolean {
    const id = f.file && this.idOf(f.file);
    const names = id && Object.hasOwn(this.kept, id) && Object.hasOwn(this.kept[id]!, f.mark) ? this.kept[id]![f.mark]! : null;
    // 도면을 베껴 만든 도면은 지문이 같다: 함께 넣었으면 이름까지 본다
    return !!names && (alone.has(id!) || names.includes(f.file!.file.name.toLowerCase()));
  }
  /** 그대로 두기로 하거나(on) 다시 보이게 한다 */
  keep(f: Finding, on: boolean): void {
    if (!f.file) return;
    const [id, name, before] = [this.idOf(f.file), f.file.file.name.toLowerCase(), this.kept];
    const own = { ...(Object.hasOwn(before, id) ? before[id] : {}) };
    if (on) own[f.mark] = [...new Set([...(own[f.mark] ?? []), name])];
    else delete own[f.mark];
    this.kept = { ...before, [id]: own };
    if (!Object.keys(own).length) delete this.kept[id];
    this.chosen.delete(`${f.file.id}\n${f.mark}`);
    this.onKeep?.(before, this.kept);
    this.gather();
  }
  /** 이 도면에서 접어 둔 것 */
  foldedOf = (f: CheckFile): Finding[] => this.folded.filter((x) => x.file === f);

  /** 표준 도면을 읽어 도면층의 이름을 둔다. null이면 뗀다 */
  async setStandard(file: BatchFile | null): Promise<void> {
    if (file) {
      const facts = await this.engine.check(file.name, await file.arrayBuffer());
      this.standard = standardOf(file.name, facts.layers.map((l) => l.name), facts.looks);
    } else this.standard = null;
    this.gather();
  }

  /** 다시 쓸 점검 설정: 끈 갈래와 표준 도면층(794차). 켠 것이 아니라 끈 것을 적어, 뒤에 생긴 갈래는 켜져 있다 */
  setup(): CheckSetup {
    return { type: SETUP, version: 1, off: CHECK_ORDER.filter((k) => !this.on.has(k)), standard: this.standard && { name: this.standard.name, layers: this.standard.names, ...(this.standard.looks.length ? { looks: this.standard.looks } : {}) } };
  }

  /** 점검 설정을 따른다. 이 앱이 낸 것이 아니면 거짓. 모르는 갈래의 이름은 지나친다 */
  use(raw: unknown): boolean {
    const v = raw as Partial<CheckSetup> | null;
    if (typeof v !== 'object' || v?.type !== SETUP || !Array.isArray(v.off)) return false;
    const s = v.standard;
    if (s && (typeof s.name !== 'string' || !Array.isArray(s.layers))) return false;
    for (const k of CHECK_ORDER)
      if (v.off.includes(k)) this.on.delete(k);
      else this.on.add(k);
    this.standard = s ? standardOf(s.name, s.layers.filter((l) => typeof l === 'string'), looksIn(s.looks)) : null;
    this.gather();
    return true;
  }

  /** 속성이 든 블록들의 이름 */
  blocks(): string[] {
    return [...new Map(this.files.flatMap((f) => (f.facts?.titles ?? []).map((t) => [tableKey(t.row.block), t.row.block] as const))).values()].sort(nameOrder);
  }
  /** 표제란 블록의 태그들: 처음 나온 차례 */
  tags(): string[] {
    return [...new Set(this.lines.flatMap((l) => l.title.row.cells.map((c) => c.tag)))];
  }
  /** 지금 쓰는 칸: 고른 것, 아니면 짐작한 것 */
  roles(): { number: string; scale: string } {
    const tags = this.tags();
    const rows = this.lines.map((l) => l.title.row);
    return { number: tags.includes(this.numberTag) ? this.numberTag : guess(tags, NUMBERS) || roleTag(rows, 'number'), scale: tags.includes(this.scaleTag) ? this.scaleTag : guess(tags, SCALES) || roleTag(rows, 'scale') };
  }

  /** 읽은 것에서 찾은 것을 모은다 */
  gather(): void {
    const done = this.files.filter((f) => f.facts);
    const titles = done.map((f) => f.facts!.titles.map((t) => t.row));
    const picked = this.block ? new Set([this.block]) : guessed(titles);
    this.lines = done.flatMap((file) => file.facts!.titles.filter((t) => picked.has(tableKey(t.row.block))).map((title) => ({ file, title })));
    const out: Finding[] = [];
    /** seed = 표시에만 쓰는 값: 객체의 핸들이 적히지 않는 것의 지문 */
    const put = (kind: CheckKind, file: CheckFile | null, spot: Spot | null, more: Partial<Finding>, seed = ''): void => {
      const f: Finding = { kind, file, no: 0, spot, name: '', mine: '', other: '', n: 1, mark: '', ...more };
      const place = PLACED.has(kind) ? (spot?.boxes ?? []).flatMap((b) => [b.minX, b.minY, b.maxX, b.maxY]).map((v) => +v.toPrecision(9)).join() : '';
      // 도면층은 어디에 몇 개가 있든 그 이름이다
      f.mark = hashOf(kind === 'layer' ? `layer\n${tableKey(f.name)}` : [kind, spot?.space, spot?.block, f.src && 'at' in f.src ? f.src.at : spot?.handles.join(), f.name, f.mine, f.other, place, seed].join('\n'));
      out.push(f);
    };
    this.titleFindings(put);
    this.crossFindings(done, put);
    const have = new Set([...this.rest, ...this.files.map((f) => f.file.name.toLowerCase())]);
    for (const file of done) {
      const x = file.facts!;
      for (const d of x.dims) put('dim', file, d, { mine: d.written, other: d.real, name: d.block ?? '', src: d });
      for (const d of x.sums) put(d.why === 'round' ? 'round' : 'sum', file, d, { mine: d.sum, other: d.whole, name: d.block ?? '', n: d.n, why: d.why, whole: d.typed });
      for (const d of x.papers) put('lfac', file, d, { mine: d.was, other: d.shows, src: d });
      for (const d of x.late) put('late', file, d, { name: d.what, n: d.handles.length });
      for (const r of x.refs) if (!have.has(r.file)) put('ref', file, r, { name: r.path, mine: r.kind });
      const lost = x.fonts.filter((n) => !have.has(n) && !BUNDLED.has(n) && !this.hasFont(n));
      file.assumed = lost.filter((n) => ASSUMED.has(n));
      for (const n of lost) if (!ASSUMED.has(n)) put('font', file, null, { name: n });
      for (const v of x.views) {
        const scale = v.scales.length ? scaleText(v.scales[0]!) : '';
        if (v.empty) put('view', file, v, { name: scale });
        if (!v.locked) put('lock', file, v, { name: scale, src: v });
      }
      for (const a of x.annos) put('anno', file, a, { mine: a.from, other: a.to || scaleText(a.scale), src: a });
      for (const o of x.outside) put('outside', file, o, { n: o.handles.length, whole: o.whole });
      for (const t of x.twins) put('twin', file, t, { n: t.handles.length, name: t.on, src: t });
      for (const [kind, list] of [['zero', x.zero], ['defp', x.defp]] as const) for (const z of list) put(kind, file, z, { n: z.n, name: kind === 'zero' ? '0' : z.name }, z.sum);
      if (this.standard) for (const l of x.layers) if (!this.standard.layers.has(tableKey(l.name))) put('layer', file, l, { n: l.n, name: l.name });
      // 표준에 든 빈 도면층은 쓰려고 만들어 둔 것이다
      const spare = [...[...x.unused.layers, ...x.unused.inner].filter((l) => !this.standard?.layers.has(tableKey(l))), ...x.unused.blocks];
      if (spare.length) put('empty', file, null, { mine: spare.join(', '), n: spare.length, name: String(spare.length - x.unused.blocks.length) });
    }
    this.unitFindings(done, put);
    const ids = new Map<string, number>();
    for (const f of done) ids.set(this.idOf(f), (ids.get(this.idOf(f)) ?? 0) + 1);
    const alone = new Set([...ids].flatMap(([id, n]) => (n === 1 ? [id] : [])));
    const seen = out.filter((f) => this.on.has(f.kind));
    this.folded = seen.filter((f) => this.isKept(f, alone));
    const away = new Set(this.folded);
    this.findings = this.numbered(seen.filter((f) => !away.has(f)));
    this.onChange?.(null);
  }

  /** 도면마다 공간의 차례, 갈래의 차례, 위에서 아래로 번호를 매긴다 */
  private numbered(list: Finding[]): Finding[] {
    const spaces = new Map<string, number>();
    const rank = (f: Finding): number => (f.spot ? (spaces.get(`${f.file?.id} ${f.spot.space}`) ?? 0) : 1e9);
    for (const f of this.files) for (const [i, s] of [...new Set(list.flatMap((x) => (x.file === f && x.spot ? [x.spot.space] : [])))].sort((a, b) => +(b === '*MODEL_SPACE') - +(a === '*MODEL_SPACE') || nameOrder(a, b)).entries()) spaces.set(`${f.id} ${s}`, i);
    const at = new Map(this.files.map((f, i) => [f, i]));
    const top = (f: Finding): number => -(f.spot?.boxes[0]?.maxY ?? -Infinity);
    const left = (f: Finding): number => f.spot?.boxes[0]?.minX ?? 0;
    const sorted = list
      .map((f, i) => ({ f, i }))
      .sort((x, y) => (x.f.file ? at.get(x.f.file)! : -1) - (y.f.file ? at.get(y.f.file)! : -1) || rank(x.f) - rank(y.f) || CHECK_ORDER.indexOf(x.f.kind) - CHECK_ORDER.indexOf(y.f.kind) || top(x.f) - top(y.f) || left(x.f) - left(y.f) || x.i - y.i)
      .map(({ f }) => f);
    const count = new Map<CheckFile, number>();
    for (const f of sorted)
      if (f.file) {
        f.no = (count.get(f.file) ?? 0) + 1;
        count.set(f.file, f.no);
      }
    return sorted;
  }

  /** 도면끼리 맞는지(809차): 부호와 일람표, 참조 기호, 도면 목록 */
  private crossFindings(done: readonly CheckFile[], put: (kind: CheckKind, file: CheckFile | null, spot: Spot | null, more: Partial<Finding>) => void): void {
    const { number } = this.roles();
    const tags = this.tags();
    const [names, rev] = [tags.filter((t) => NAMES.some((r) => r.test(bareTag(t)))), guess(tags, REVS)];
    const files = done.map((file) => ({
      file,
      facts: file.facts!.cross,
      stem: baseName(file.file.name),
      titles: this.lines.flatMap(({ file: f, title: { row, spot } }) => {
        if (f !== file) return [];
        const value = (c: TitleCell | undefined): string => ((v) => (HOLLOW.test(v) ? '' : v))(same(c?.value ?? ''));
        // 두 칸에 나눠 적은 이름은 이은 것까지
        const each = row.cells.filter((c) => !c.hidden && (names.includes(c.tag) || (row.drawn && c.role === 'name'))).map(value).filter(Boolean);
        return [{ handle: row.handle, number: value(number ? cellFor(row, number, 'number') : undefined), names: each.length > 1 ? [each.join(' '), ...each] : each, rev: value(rev || row.drawn ? cellFor(row, rev, 'rev') : undefined), spot }];
      }),
    }));
    const { found, view } = crossCheck<CheckFile>(files, this.pick);
    this.cross = view;
    for (const { kind, file, spot, ...x } of found as (CrossFound<CheckFile> & { kind: CrossKind })[]) put(kind, file, spot, { ...x, name: x.args[0] ?? '' });
  }

  /** 단위: 셋 가운데 둘이 넘게 같은 단위일 때, 다른 단위를 적었거나 적지 않은 도면 */
  private unitFindings(files: readonly CheckFile[], put: (kind: CheckKind, file: CheckFile | null, spot: Spot | null, more: Partial<Finding>) => void): void {
    // R12에는 단위를 적을 데가 없다
    const done = files.filter((f) => f.facts!.source?.version !== 'AC1009');
    if (done.length < 3) return;
    const votes = new Map<number, number>();
    for (const f of done) votes.set(f.facts!.unit, (votes.get(f.facts!.unit) ?? 0) + 1);
    const [most, n] = [...votes].reduce((a, b) => (b[1] > a[1] ? b : a));
    if (!most || n * 3 < done.length * 2) return;
    for (const f of done) if (f.facts!.unit !== most) put('unit', f, null, { mine: String(f.facts!.unit), other: String(most), n });
  }

  private titleFindings(put: (kind: CheckKind, file: CheckFile | null, spot: Spot | null, more: Partial<Finding>) => void): void {
    const { lines } = this;
    const { number, scale } = this.roles();
    const many = new Map<CheckFile, number>();
    for (const l of lines) many.set(l.file, (many.get(l.file) ?? 0) + 1);
    const label = (l: TitleLine): string => pathOf(l.file) + (many.get(l.file)! > 1 ? ` (${l.title.row.place || ['Model', ...((n) => (n === undefined ? [] : [`#${n + 1}`]))(l.title.row.sheet ?? l.title.row.drawn?.sheet)].join(' ')})` : '');
    /** 그 태그의 칸들. 숨긴 속성은 도면에 나오지 않으니 뺀다 */
    const cells = (tag: string) => lines.flatMap((l) => l.title.row.cells.flatMap((c, i) => (asTag(l.title.row, c) === tag && !c.hidden ? [{ l, c, v: same(c.value), spot: { ...l.title.spot, boxes: l.title.at[i] ? [l.title.at[i]!] : l.title.spot.boxes } as Spot }] : [])));
    // 도면마다 말이 다른 글로 적은 칸(도면번호 · DWG NO)도 같은 뜻이면 한 칸으로 본다
    const asTag = (row: TitleRow, c: TitleCell): string => (row.drawn && c.role === 'number' && number && cellFor(row, number, 'number') === c ? number : row.drawn && c.role === 'scale' && scale && cellFor(row, scale, 'scale') === c ? scale : c.tag);
    this.sparse = [];
    for (const tag of this.tags()) {
      const list = cells(tag);
      const full = list.filter((x) => x.v && !HOLLOW.test(x.v));
      const blank = list.filter((x) => !full.includes(x));
      // 개정 칸처럼 대부분의 도면이 비워 두는 칸은 장마다 말하지 않는다
      if (blank.length && (list.length === 1 || full.length * 2 >= list.length)) for (const x of blank) put('blank', x.l.file, x.spot, { name: tag, mine: x.v });
      else if (blank.length) this.sparse.push(tag);
      if (tag === number) {
        const by = new Map<string, typeof full>();
        for (const x of full) by.set(x.v.toUpperCase(), [...(by.get(x.v.toUpperCase()) ?? []), x]);
        for (const twins of by.values()) if (twins.length > 1) for (const x of twins) put('number', x.l.file, x.spot, { name: tag, mine: x.v, other: twins.filter((y) => y !== x).map((y) => label(y.l)).join(', '), n: twins.length });
        for (const m of missingNumbers(full.map((x) => x.v))) put('number', null, null, { name: tag, mine: m.no, other: `${m.from} ~ ${m.to}`, n: 0 });
        continue;
      }
      if (full.length < 3) continue;
      const votes = new Map<string, number>();
      for (const x of full) votes.set(x.v, (votes.get(x.v) ?? 0) + 1);
      const [most, n] = [...votes].reduce((a, b) => (b[1] > a[1] ? b : a));
      // 셋 가운데 둘이 넘게 같은 값인 칸에서, 다른 값을 적은 도면
      if (n * 3 >= full.length * 2 && votes.size > 1) for (const x of full) if (x.v !== most) put('odd', x.l.file, x.spot, { name: tag, mine: x.v, other: most, n });
    }
    if (!scale) return;
    for (const { l, v, spot } of cells(scale)) {
      const told = scalesIn(v);
      const views = l.file.facts!.views.filter((x) => x.space === l.title.spot.space && x.scales.length);
      if (!told.length || !views.length || views.some((x) => x.scales.some((a) => told.some((b) => Math.abs(a / b - 1) < 0.005)))) continue;
      put('scale', l.file, spot, { name: scale, mine: v, other: [...new Set(views.map((x) => scaleText(x.scales[0]!)))].join(', ') });
    }
  }

  /** 도면의 찾은 것들 */
  of(f: CheckFile): Finding[] {
    return this.findings.filter((x) => x.file === f);
  }
}

/** 가져온 설정의 도면층 정의. 꼴이 다른 것은 뺀다 */
const looksIn = (v: unknown): LayerLook[] => (Array.isArray(v) ? (v as LayerLook[]).filter((l) => typeof l?.name === 'string' && typeof l.linetype === 'string' && typeof l.color?.aci === 'number' && [l.lineweight, l.transparency].every(Number.isFinite)) : []);

// --- 글과 표 --------------------------------------------------------------------

export type Fill = (text: string, ...values: string[]) => string;

const REFS = { xref: '외부 참조', image: '그림', pdf: 'PDF' } as const;

const unitText = (code: string, word: Word): string => (code === '0' ? word('단위 없음') : word(unitName(Number(code))));

/** 갈래마다의 수, 갈래의 차례로 */
export const kindCounts = (list: readonly Finding[]): [CheckKind, number][] => CHECK_ORDER.flatMap((k): [CheckKind, number][] => ((n) => (n ? [[k, n]] : []))(list.filter((f) => f.kind === k).length));

/** 찾은 것 하나를 글로. fill은 {0}에 값을 넣은 화면 언어의 글을 돌려준다 */
export function findingText(f: Finding, word: Word, fill: Fill): string {
  const { kind, name, mine, other } = f;
  const n = String(f.n);
  const inBlock = f.spot?.block ? ` · ${word('블록')} ${f.spot.block}` : '';
  switch (kind) {
    case 'tag':
    case 'call':
    case 'lone':
    case 'index':
    case 'vague':
      return fill(CROSS_SAYS[f.say!], ...f.args!);
    case 'dim':
      return fill('실제 {0}, 적힌 글 {1}', other, mine) + inBlock;
    case 'sum':
    case 'round':
      return `${fill('이어진 치수 {0}개의 합 {1}, 전체 치수 {2}', n, mine, other)}${f.why === 'typed' ? ` · ${fill('글을 손으로 적은 치수 {0}개', String(f.whole))}` : f.why === 'points' ? ` · ${word('치수를 잰 자리가 서로 다름')}` : ''}${inBlock}`;
    case 'lfac':
      return fill('실제 {0}, 보이는 값 {1}', other, mine);
    case 'late':
      return name === 'table' ? word('좌표표의 값이 지금 도면과 다름') : fill('점이 옮겨졌거나 없어진 번호 {0}개', n);
    case 'number':
      return f.file ? fill('{0} 번호가 {1}에도 있음', mine, other) : fill('{0} 번호의 도면이 없음({1} 사이)', mine, other);
    case 'blank':
      return (mine ? `${name}: ${mine}` : fill('{0} 칸이 비어 있음', name)) + inBlock;
    case 'odd':
      return fill('{0}: 이 도면은 {1}, 다른 {2}장은 {3}', name, mine, n, other);
    case 'scale':
      return fill('적힌 축척 {0}, 뷰포트의 축척 {1}', mine, other);
    case 'ref':
      return `${word(REFS[mine as keyof typeof REFS])} ${name}`;
    case 'font':
      return name;
    case 'view':
      return [word('모형이 보이지 않음'), name].filter(Boolean).join(' · ');
    case 'anno':
      return fill('주석 축척 {0}, 뷰포트의 축척 {1}', mine, other);
    case 'unit':
      return fill('이 도면은 {0}, 다른 {1}장은 {2}', unitText(mine, word), n, unitText(other, word));
    case 'empty': {
      const [layers, blocks] = [Number(name), f.n - Number(name)];
      return `${[...(layers ? [fill('빈 도면층 {0}개', String(layers))] : []), ...(blocks ? [fill('쓰지 않는 블록 {0}개', String(blocks))] : [])].join(' · ')}: ${mine}`;
    }
    case 'lock':
      return [word('뷰포트가 잠겨 있지 않음'), name].filter(Boolean).join(' · ');
    case 'outside':
      return fill('객체 {0}개', n) + (f.whole ? ` · ${fill('통째로 밖에 있는 것 {0}개', String(f.whole))}` : '');
    case 'twin':
    case 'zero':
    case 'defp':
    case 'layer':
      return `${word('도면층')} ${name} · ${fill('객체 {0}개', n)}`;
  }
}

/** 보지 못했거나 견주지 못한 것 */
export function notesOf(f: CheckFile, word: Word, fill: Fill, kept = 0, set?: CheckSet): string[] {
  const x = f.facts;
  if (!x) return [];
  const xrefs = x.refs.filter((r) => r.kind === 'xref').length;
  const blind = x.views.filter((v) => v.empty === null).length;
  return [
    ...(kept ? [fill('그대로 두기로 한 것 {0}개', String(kept))] : []),
    ...(set?.cross.notes.get(f) ?? []).map(({ say, args }) => fill(CROSS_NOTES[say], ...args)),
    ...(x.typed ? [fill('글을 손으로 적은 치수 {0}개', String(x.typed)) + (x.mute ? ` · ${fill('수가 없어 비교하지 못한 것 {0}개', String(x.mute))}` : '')] : []),
    ...(x.hidden ? [fill('끄거나 동결한 도면층의 객체 {0}개는 보지 않음', String(x.hidden))] : []),
    ...(xrefs ? [word('외부 참조 안은 그 파일을 넣어야 봄')] : []),
    ...(blind ? [fill('비었는지 알 수 없는 뷰포트 {0}개', String(blind))] : []),
    ...(f.assumed?.length ? [`${word('찾지 못했지만 AutoCAD에 함께 든 것으로 짐작한 글꼴(확인하지 않음)')}: ${f.assumed.join(', ')}`] : []),
    ...(x.loose.length ? [`${word('플롯 영역이 「배치」가 아니라 용지 밖을 보지 않은 배치')}: ${x.loose.join(', ')}`] : []),
  ];
}

/** 찾은 것마다 한 줄. 읽지 못한 도면도 한 줄씩 */
export function findingSheet(set: CheckSet, word: Word, fill: Fill): ExtractResult {
  return {
    columns: ['파일', '번호', '배치', '점검 갈래', '내용', '이 도면의 값', '비교한 값', '객체 수', '핸들'].map(word),
    rows: [
      ...[...set.findings, ...set.folded].map((f) => [
        f.file ? pathOf(f.file) : word('묶음 전체'),
        f.no ? String(f.no) : '',
        f.spot ? f.spot.place || word('모형') : '',
        word(CHECKS[f.kind]) + (set.folded.includes(f) ? ` (${word('그대로 두기')})` : ''),
        findingText(f, word, fill),
        f.kind === 'ref' ? '' : f.kind === 'unit' ? unitText(f.mine, word) : f.mine,
        f.kind === 'unit' ? unitText(f.other, word) : f.other,
        ['tag', 'call', 'index', 'sum', 'round', 'late', 'outside', 'twin', 'zero', 'defp', 'layer', 'empty'].includes(f.kind) ? String(f.n) : '',
        // 앞의 작은따옴표는 스프레드시트가 수로 바꾸지 않게 하는 것(표제란 표와 같다)
        f.spot?.handles.length ? `'${f.spot.handles.join(' ')}` : '',
      ]),
      ...set.files.flatMap((f) => (f.failure ? [[pathOf(f), '', '', word('못 읽음'), [word(f.failure.info.message), word(f.failure.info.hint)].join(' '), '', '', '', '']] : [])),
    ],
  };
}
