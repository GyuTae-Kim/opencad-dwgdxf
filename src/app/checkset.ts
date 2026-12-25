/**
 * 여러 도면을 내보내기 전에 한꺼번에 점검하는 차례(CHECKSET — 793차). 화면(checkset-ui.ts) 없이 돈다. 파일 모으기는 여러 도면 바꾸기(batchrun.ts)와 같다.
 *  - 도면마다 워커가 읽은 것(edit/check/facts.ts)을 모아, 다른 도면과 견주어야 아는 것까지 찾은 것(Finding)으로 바꾼다. 고르기를 바꾸면 다시 읽지 않고 다시 모은다
 *  - 무엇이 잘못인지 단정하지 않는다: 이 도면의 값과, 견준 값(실제 길이 · 다른 도면의 값 · 뷰포트의 축척)을 함께 적는다. 고치지도 않는다
 *  - 한 번에 한 도면만 읽는다. 읽지 못한 도면은 까닭을 적고 다음으로 간다
 *
 * AutoCAD의 Batch Standards Checker는 이름 있는 객체를 표준 파일과 견주고 보고서를 낸다(도움말을 읽음). 표준에 없는 도면층은 그것과 같은 뜻이고, 나머지와 아래는 정한 것이다.
 */
import type { DrawingFacts, Spot, TitleFact } from '../edit/check/facts';
import type { ExtractResult } from '../edit/extract';
import { type TitleCell, type TitleRow, guessTitles } from '../edit/batch/titles';
import { DRAWN } from '../edit/batch/job';
import { tableKey } from '../core/model';
import { type Failure, convertFailure } from '../convert/rules';
import { type BatchFile, unread } from './batchrun';
import type { Word } from './changewords';
import { type EngineClient, EngineError } from './engine';
import { nameOrder } from './nameorder';

/** 갈래의 차례가 번호의 차례다 */
export const CHECKS = {
  dim: '치수의 글이 실제와 다름',
  number: '도면 번호가 겹치거나 빠짐',
  blank: '표제란의 빈 칸',
  odd: '다른 도면과 다른 표제란 값',
  scale: '표제란과 뷰포트의 축척이 다름',
  ref: '찾지 못한 참조 파일',
  font: '찾지 못한 글꼴',
  view: '빈 뷰포트',
  lock: '잠그지 않은 뷰포트',
  outside: '용지 밖으로 나간 객체',
  twin: '똑같이 겹쳐 그린 객체',
  zero: '도면층 0에 그린 객체',
  layer: '표준에 없는 도면층',
} as const;
export type CheckKind = keyof typeof CHECKS;
export const CHECK_ORDER = Object.keys(CHECKS) as CheckKind[];
/** 표제란의 칸에서 고칠 수 있는 갈래 */
export const TITLE_KINDS: ReadonlySet<CheckKind> = new Set(['number', 'blank', 'odd', 'scale']);
/** 도면에 자리가 있어 그림에 번호를 놓는 갈래 */
export const MARKED: ReadonlySet<CheckKind> = new Set(['dim', 'number', 'blank', 'odd', 'scale', 'view', 'lock', 'outside', 'twin']);

export interface CheckFile {
  readonly id: number;
  readonly file: BatchFile;
  state: 'new' | 'reading' | 'done' | 'failed';
  /** 진행 몫(0~1), 모르면 −1 */
  progress: number;
  facts?: DrawingFacts;
  failure?: Failure;
  /** 찾지 못했지만 AutoCAD에 함께 든 것으로 짐작해 말하지 않은 글꼴 */
  assumed?: string[];
}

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
  /** 용지 밖에 통째로 있는 수 */
  whole?: number;
}

export type CheckEngine = Pick<EngineClient, 'check' | 'cancel'>;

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

export const pathOf = (f: CheckFile): string => [f.file.folder, f.file.name].filter(Boolean).join('/');

/** 표제란의 줄 하나 */
export interface TitleLine {
  file: CheckFile;
  title: TitleFact;
}

const bare = (tag: string): string => tag.replace(/[\s_.\-]/g, '').toUpperCase();
/** 도면 번호로 볼 태그: 앞의 것이 먼저다. 개정 번호 · 공사 번호는 아니다 */
export const NUMBERS = [/^(?:도면|시트)번호$|^도번$|^(?:DWG|DRAWING|SHEET|DRG)(?:NO|NUM|NUMBER)$|^(?:図面|図)番号?$|^[图圖]号?$|^[图圖][号號]$|^(?:ZEICHNUNGS?|PLAN|BLATT)(?:NR|NUMMER)$/, /^(?:NO|NR|NUMBER|번호|番号|编号|編號|SHEET|BLATT)$/];
export const SCALES = [/^(?:DWG|DRAWING|SHEET|도면)?(?:SCALES?|축척|척도)$|^縮尺$|^尺度$|^比例$|^MA(?:SS|\u1e9e|\u00df)STAB$/];
export const guess = (tags: readonly string[], rules: readonly RegExp[]): string => rules.flatMap((r) => tags.filter((t) => r.test(bare(t))))[0] ?? '';

/** 글로 적은 표제란에서 그 뜻의 칸의 이름. 태그의 규칙에 없는 말일 수 있다 */
export const roleTag = (rows: readonly TitleRow[], role: NonNullable<TitleCell['role']>): string => rows.flatMap((r) => (r.drawn ? r.cells.filter((c) => c.role === role) : []))[0]?.tag ?? '';
/** 그 태그의 칸. 글로 적은 표제란은 도면마다 이름의 말이 다를 수 있어, 없으면 뜻이 같은 칸이다 */
export const cellFor = (row: TitleRow, tag: string, role: NonNullable<TitleCell['role']>): TitleCell | undefined => row.cells.find((c) => c.tag === tag) ?? (row.drawn ? row.cells.find((c) => c.role === role) : undefined);

/** 칸의 글에서 축척의 분모들. 1/100 · 1:100 · A1 1/100 A3 1/200 · 1/4"=1'-0". 수가 없으면 빈 목록 */
export function scalesIn(text: string): number[] {
  const out: number[] = [];
  // 「A1:1/100」의 앞은 용지의 이름이다
  const rest = text.replace(/(^|[^A-Za-z])[A-E]\d\s*[:=\uff1a-]?\s*(?=\d+(?:\.\d+)?\s*[:/\uff1a\uff0f]\s*\d)/gi, '$1 ').replace(/(\d+(?:\s+\d+\/\d+|\/\d+)?)\s*"\s*=\s*(\d+)\s*'(?:\s*-?\s*(\d+)\s*")?/g, (_, paper: string, ft: string, inch?: string) => {
    const v = paper.split(/\s+/).reduce((s, x) => s + ((a) => (a.length > 1 ? Number(a[0]) / Number(a[1]) : Number(a[0])))(x.split('/')), 0);
    if (v > 0) out.push((Number(ft) * 12 + Number(inch ?? 0)) / v);
    return ' ';
  });
  for (const m of rest.matchAll(/(\d+(?:\.\d+)?)\s*[:/\uff1a\uff0f]\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)/g)) {
    const d = Number(m[2]!.replace(/,/g, '')) / Number(m[1]);
    if (d > 0 && Number.isFinite(d)) out.push(d);
  }
  return out;
}
/** 분모를 글로: 100이면 1/100, 0.5면 2/1 */
export const scaleText = (d: number): string => ((s) => (d >= 1 ? `1/${s(d)}` : `${s(1 / d)}/1`))((v: number) => String(+v.toPrecision(6)));

/** 필드가 값을 찾지 못해 남는 글 */
const HOLLOW = /^(?:-{4,}|#{4,})$/;
const same = (v: string): string => v.normalize('NFKC').replace(/\s+/g, ' ').trim();

/** 빠진 번호로 볼 틈: 이보다 넓으면 다른 갈래의 번호다 */
const GAP = 5;

/** 차례에서 빠진 번호: 숫자 앞뒤가 같은 것끼리 셋 넘게 있을 때, 그 간격으로 뛰어 비는 자리 */
export function missingNumbers(values: readonly string[]): { no: string; from: string; to: string }[] {
  const groups = new Map<string, Map<number, { text: string; make: (n: number) => string }>>();
  for (const v of values) {
    const m = /^([^]*?)(\d+)(\s*(?:\/|of)\s*\d+)$/i.exec(v) ?? /^([^]*?)(\d+)(\D*)$/.exec(v);
    if (!m) continue;
    const [, head, digits, tail] = m as unknown as [string, string, string, string];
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
      const place = `${i}\u0000${r.place}`;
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
  standard: { name: string; layers: string[] } | null;
}
const SETUP = 'opencad-checkset';
const standardOf = (name: string, names: string[]): NonNullable<CheckSet['standard']> => ({ name, names, layers: new Set(names.map(tableKey)) });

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
  standard: { name: string; names: string[]; layers: Set<string> } | null = null;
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
  onEnd?: (stopped: boolean) => void;
  private serial = 0;
  private stops = 0;

  constructor(
    readonly engine: CheckEngine,
    /** 이 브라우저에 있는 SHX 글꼴인지 */
    private readonly hasFont: (name: string) => boolean = () => false,
  ) {}

  add(files: readonly BatchFile[], rest: readonly string[]): void {
    for (const file of files) this.files.push({ id: ++this.serial, file, state: 'new', progress: 0 });
    for (const n of rest) this.rest.add(n.toLowerCase());
    this.files.sort((a, b) => nameOrder(pathOf(a), pathOf(b)) || a.id - b.id);
    this.gather();
  }

  clear(): void {
    this.stop();
    this.files = [];
    this.rest.clear();
    [this.block, this.numberTag, this.scaleTag] = ['', '', ''];
    this.gather();
  }

  stop(): void {
    if (!this.running) return;
    this.stops++;
    this.engine.cancel();
    this.running = false;
    for (const f of this.files) if (f.state === 'reading') f.state = 'new';
    this.gather();
    this.onEnd?.(true);
  }

  /** 읽지 않은 도면을 읽는다. 못 읽은 것은 다시 해 본다 */
  async run(): Promise<void> {
    if (this.running) return;
    const list = this.files.filter((f) => f.state !== 'done');
    if (!list.length) return;
    const mine = this.stops;
    const live = (): boolean => mine === this.stops;
    [this.running, this.todo, this.finished] = [true, list.length, 0];
    this.onChange?.(null);
    for (const f of list) {
      [f.state, f.progress, f.failure] = ['reading', -1, undefined];
      this.onChange?.(f);
      let read = false;
      try {
        const data = await f.file.arrayBuffer();
        if (!live()) return;
        read = true;
        const facts = await this.engine.check(f.file.name, data, (_, p) => {
          if (!live()) return;
          f.progress = p;
          this.onChange?.(f);
        });
        if (!live()) return;
        [f.facts, f.state] = [facts, 'done'];
      } catch (e) {
        if (!live()) return;
        [f.state, f.failure] = ['failed', read && e instanceof EngineError ? convertFailure(e.code, e.message) : unread(e, f.file.size)];
      }
      this.finished++;
      this.onChange?.(f);
    }
    this.running = false;
    this.gather();
    this.onEnd?.(false);
  }

  /** 표준 도면을 읽어 도면층의 이름을 둔다. null이면 뗀다 */
  async setStandard(file: BatchFile | null): Promise<void> {
    if (file) {
      const facts = await this.engine.check(file.name, await file.arrayBuffer());
      this.standard = standardOf(file.name, facts.layers.map((l) => l.name));
    } else this.standard = null;
    this.gather();
  }

  /** 다시 쓸 점검 설정: 끈 갈래와 표준 도면층(794차). 켠 것이 아니라 끈 것을 적어, 뒤에 생긴 갈래는 켜져 있다 */
  setup(): CheckSetup {
    return { type: SETUP, version: 1, off: CHECK_ORDER.filter((k) => !this.on.has(k)), standard: this.standard && { name: this.standard.name, layers: this.standard.names } };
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
    this.standard = s ? standardOf(s.name, s.layers.filter((l) => typeof l === 'string')) : null;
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
    const put = (kind: CheckKind, file: CheckFile | null, spot: Spot | null, more: Partial<Finding>): void => void out.push({ kind, file, no: 0, spot, name: '', mine: '', other: '', n: 1, ...more });
    this.titleFindings(put);
    const have = new Set([...this.rest, ...this.files.map((f) => f.file.name.toLowerCase())]);
    for (const file of done) {
      const x = file.facts!;
      for (const d of x.dims) put('dim', file, d, { mine: d.written, other: d.real, name: d.block ?? '' });
      for (const r of x.refs) if (!have.has(r.file)) put('ref', file, r, { name: r.path, mine: r.kind });
      const lost = x.fonts.filter((n) => !have.has(n) && !BUNDLED.has(n) && !this.hasFont(n));
      file.assumed = lost.filter((n) => ASSUMED.has(n));
      for (const n of lost) if (!ASSUMED.has(n)) put('font', file, null, { name: n });
      for (const v of x.views) {
        const scale = v.scales.length ? scaleText(v.scales[0]!) : '';
        if (v.empty) put('view', file, v, { name: scale });
        if (!v.locked) put('lock', file, v, { name: scale });
      }
      for (const o of x.outside) put('outside', file, o, { n: o.handles.length, whole: o.whole });
      for (const t of x.twins) put('twin', file, t, { n: t.handles.length, name: t.on });
      for (const z of x.zero) put('zero', file, z, { n: z.n, name: '0' });
      if (this.standard) for (const l of x.layers) if (!this.standard.layers.has(tableKey(l.name))) put('layer', file, l, { n: l.n, name: l.name });
    }
    this.findings = this.numbered(out.filter((f) => this.on.has(f.kind)));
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

  private titleFindings(put: (kind: CheckKind, file: CheckFile | null, spot: Spot | null, more: Partial<Finding>) => void): void {
    const { lines } = this;
    const { number, scale } = this.roles();
    const many = new Map<CheckFile, number>();
    for (const l of lines) many.set(l.file, (many.get(l.file) ?? 0) + 1);
    const label = (l: TitleLine): string => pathOf(l.file) + (many.get(l.file)! > 1 ? ` (${l.title.row.place || 'Model'})` : '');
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

// --- 글과 표 --------------------------------------------------------------------

export type Fill = (text: string, ...values: string[]) => string;

const REFS = { xref: '외부 참조', image: '그림', pdf: 'PDF' } as const;

/** 갈래마다의 수, 갈래의 차례로 */
export const kindCounts = (list: readonly Finding[]): [CheckKind, number][] => CHECK_ORDER.flatMap((k): [CheckKind, number][] => ((n) => (n ? [[k, n]] : []))(list.filter((f) => f.kind === k).length));

/** 찾은 것 하나를 글로. fill은 {0}에 값을 넣은 화면 언어의 글을 돌려준다 */
export function findingText(f: Finding, word: Word, fill: Fill): string {
  const { kind, name, mine, other } = f;
  const n = String(f.n);
  const inBlock = f.spot?.block ? ` · ${word('블록')} ${f.spot.block}` : '';
  switch (kind) {
    case 'dim':
      return fill('실제 {0}, 적힌 글 {1}', other, mine) + inBlock;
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
    case 'lock':
      return [word('뷰포트가 잠겨 있지 않음'), name].filter(Boolean).join(' · ');
    case 'outside':
      return fill('객체 {0}개', n) + (f.whole ? ` · ${fill('통째로 밖에 있는 것 {0}개', String(f.whole))}` : '');
    case 'twin':
    case 'zero':
    case 'layer':
      return `${word('도면층')} ${name} · ${fill('객체 {0}개', n)}`;
  }
}

/** 보지 못했거나 견주지 못한 것 */
export function notesOf(f: CheckFile, word: Word, fill: Fill): string[] {
  const x = f.facts;
  if (!x) return [];
  const xrefs = x.refs.filter((r) => r.kind === 'xref').length;
  const blind = x.views.filter((v) => v.empty === null).length;
  return [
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
      ...set.findings.map((f) => [
        f.file ? pathOf(f.file) : word('묶음 전체'),
        f.no ? String(f.no) : '',
        f.spot ? f.spot.place || word('모형') : '',
        word(CHECKS[f.kind]),
        findingText(f, word, fill),
        f.kind === 'ref' ? '' : f.mine,
        f.other,
        ['outside', 'twin', 'zero', 'layer'].includes(f.kind) ? String(f.n) : '',
        // 앞의 작은따옴표는 스프레드시트가 수로 바꾸지 않게 하는 것(표제란 표와 같다)
        f.spot?.handles.length ? `'${f.spot.handles.join(' ')}` : '',
      ]),
      ...set.files.flatMap((f) => (f.failure ? [[pathOf(f), '', '', word('못 읽음'), [word(f.failure.info.message), word(f.failure.info.hint)].join(' '), '', '', '', '']] : [])),
    ],
  };
}
