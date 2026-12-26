/**
 * 여러 도면의 표제란을 한 표에서 고치는 차례(TITLESET — 792차). 화면(titleset-ui.ts) 없이 돈다. 파일 모으기 · 저장하기는 여러 도면 바꾸기(batchrun.ts)와 같다.
 *  - 도면마다 속성이 든 블록 참조를 읽어(edit/batch/titles.ts) 줄로 두고, 고친 칸과 찾아 바꿀 곳 가운데 고른 것을 워커에서 넣어 새 파일로 쓴다
 *  - 형식과 판은 처음 파일과 같다. 다시 읽어 고친 것 말고는 처음 파일과 같을 때만 낸다(edit/batch/check.ts). 아니면 까닭을 적는다
 *  - 한 번에 한 도면만 읽는다. 하나가 실패해도 나머지를 하고, 멈추면 그때까지 낸 것이 남는다
 */
import type { BatchReport, TitleReport } from '../worker/protocol';
import { type DrawingChange, type DrawingEdits, type FindRule, type Refusal, blockText, changedCount, expandCell } from '../edit/batch/job';
import { type TitleCell, type TitleRow, guessTitles } from '../edit/batch/titles';
import type { FindKind } from '../edit/annot/textslots';
import type { ExtractResult } from '../edit/extract';
import { csvSafe } from '../edit/util/csv';
import { oneLine } from '../edit/util/oneline';
import { tableKey } from '../core/model';
import { type Failure, convertFailure, sourceLabel } from '../convert/rules';
import { StoredShx } from '../convert/fonts';
import { type BatchFile, outputPaths, unread } from './batchrun';
import { type EngineClient, EngineError } from './engine';
import { nameOrder } from './nameorder';
import { SeeThrough } from './throughrefs';

export type TitleState = 'new' | 'reading' | 'read' | 'working' | 'done' | 'failed';

export interface TitleFile {
  readonly id: number;
  readonly file: BatchFile;
  /** 낼 것으로 고른 것 */
  on: boolean;
  state: TitleState;
  /** 진행 몫(0~1), 모르면 −1 */
  progress: number;
  titles?: TitleReport;
  /** 고친 칸: 글 자리 → 새 값 */
  readonly cells: Map<string, string>;
  /** 찾은 곳들. 표에서 고친 칸은 거기의 값이 이긴다 */
  found: DrawingChange[];
  /** 찾은 곳 가운데 바꾸지 않을 자리 */
  readonly off: Set<string>;
  report?: BatchReport;
  out: { name: string; blob: Blob }[];
  failure?: Failure;
  /** 마지막으로 한 할 일. 같으면 다시 하지 않는다 */
  done: string;
}

/** 표의 줄 하나 */
export interface GridRow {
  file: TitleFile;
  row: TitleRow;
}

export interface FindJob {
  finds: FindRule[];
  kinds: FindKind[];
  blocks: boolean;
}

export type TitleEngine = Pick<EngineClient, 'titles' | 'titleSheet' | 'batch' | 'cancel' | 'shx'>;

export const pathOf = (f: TitleFile): string => [f.file.folder, f.file.name].filter(Boolean).join('/');
/** 까닭이 있어 낼 수 없는 도면 */
export const refusedOf = (f: TitleFile): Refusal | undefined => f.report?.refused ?? f.titles?.refused;

export class TitleSet {
  files: TitleFile[] = [];
  /** 표에 보일 블록(이름의 대문자) */
  picked = new Set<string>();
  /** 채우기와 번호에서 뺄 줄(도면 번호 : 핸들) */
  readonly out = new Set<string>();
  /** 잠긴 도면층의 글도 고친다 */
  locked = false;
  /** 찾은 할 일. 찾은 곳들은 이 규칙의 것이다 */
  job: FindJob | null = null;
  doing: 'read' | 'find' | 'run' | null = null;
  todo = 0;
  finished = 0;
  onChange?: (f: TitleFile | null) => void;
  onEnd?: (what: 'read' | 'find' | 'run', stopped: boolean) => void;
  private serial = 0;
  private stops = 0;
  /** 보일 블록을 손으로 골랐다 */
  private chosen = false;
  private readonly fonts: StoredShx;
  private readonly through: SeeThrough;

  constructor(readonly engine: TitleEngine) {
    this.fonts = new StoredShx(engine);
    this.through = new SeeThrough(engine);
  }

  add(files: readonly BatchFile[]): void {
    for (const file of files) this.files.push({ id: ++this.serial, file, on: true, state: 'new', progress: 0, cells: new Map(), found: [], off: new Set(), out: [], done: '' });
    this.files.sort((a, b) => nameOrder(pathOf(a), pathOf(b)) || a.id - b.id);
    // 새 도면은 찾아 보지 않았다: 앞에 찾은 것만 바꾸고 다 한 줄 알지 않게 한다
    this.forget();
    this.onChange?.(null);
  }

  clear(): void {
    this.stop();
    this.files = [];
    this.picked = new Set();
    this.out.clear();
    [this.job, this.chosen] = [null, false];
    this.onChange?.(null);
  }

  stop(): void {
    const what = this.doing;
    if (!what) return;
    this.stops++;
    if (this.engine.cancel()) this.fonts.lost();
    this.doing = null;
    for (const f of this.files) if (f.state === 'reading' || f.state === 'working') f.state = f.titles ? 'read' : 'new';
    this.onChange?.(null);
    this.onEnd?.(what, true);
  }

  // --- 표 -----------------------------------------------------------------------

  /** 속성이 든 블록들: 이름과 놓인 수. 표제란으로 짐작한 것이 앞이다 */
  blocks(): { key: string; name: string; n: number }[] {
    const by = new Map<string, { key: string; name: string; n: number }>();
    for (const f of this.files)
      for (const r of f.titles?.rows ?? []) {
        const key = tableKey(r.block);
        const had = by.get(key);
        if (had) had.n++;
        else by.set(key, { key, name: r.block, n: 1 });
      }
    return [...by.values()].sort((a, b) => +this.picked.has(b.key) - +this.picked.has(a.key) || nameOrder(a.name, b.name));
  }

  pick(key: string, on: boolean): void {
    this.chosen = true;
    if (on) this.picked.add(key);
    else this.picked.delete(key);
    this.onChange?.(null);
  }

  /** 낼 수 없는 도면의 줄은 고쳐도 소용이 없어 뺀다 */
  grid(): GridRow[] {
    return this.files.flatMap((file) => (file.titles?.refused ? [] : (file.titles?.rows ?? []).filter((r) => this.picked.has(tableKey(r.block))).map((row) => ({ file, row }))));
  }

  /** 줄들의 열: 처음 나온 차례 */
  static columns(rows: readonly GridRow[]): string[] {
    return [...new Set(rows.flatMap((r) => r.row.cells.map((c) => c.tag)))];
  }

  /** 칸에서 고칠 수 없는 까닭 */
  held(r: TitleRow, c: TitleCell): TitleCell['hold'] | 'locked' {
    return c.hold ?? (r.locked && !this.locked ? 'locked' : undefined);
  }

  static value({ file }: GridRow, c: TitleCell): string {
    return file.cells.get(c.at) ?? c.value;
  }

  /** 칸에 값을 넣는다. 처음 값과 같으면 고치지 않은 것이다. 넣지 못하는 칸이면 거짓 */
  set({ file, row }: GridRow, c: TitleCell, value: string): boolean {
    if (this.held(row, c)) return false;
    const v = c.many ? value.replace(/\r\n?/g, '\n') : oneLine(value);
    if (v === c.value) file.cells.delete(c.at);
    else file.cells.set(c.at, v);
    return true;
  }

  static rowKey = ({ file, row }: GridRow): string => `${file.id}:${row.handle}`;

  /** 고른 줄들의 그 열을 차례로 채운다. next는 칸마다 부른다. 채운 칸의 수 */
  private lay(tag: string, next: (i: number) => string): number {
    let n = 0;
    for (const r of this.grid()) {
      const c = r.row.cells.find((x) => x.tag === tag);
      if (!c || this.out.has(TitleSet.rowKey(r)) || this.held(r.row, c)) continue;
      this.set(r, c, next(n++));
    }
    this.onChange?.(null);
    return n;
  }

  fill = (tag: string, value: string): number => this.lay(tag, () => value);

  /** 차례로 번호를 매긴다. first의 마지막 숫자를 하나씩 늘리고 자릿수를 지킨다(A-009 → A-010). 숫자가 없으면 −1 */
  number(tag: string, first: string): number {
    const m = /^([^]*?)(\d+)(\D*)$/.exec(first);
    if (!m) return -1;
    const [, head, digits, tail] = m as unknown as [string, string, string, string];
    return this.lay(tag, (i) => head + String(BigInt(digits) + BigInt(i)).padStart(digits.length, '0') + tail);
  }

  /** 고친 칸을 모두 처음 값으로 */
  revert(): void {
    for (const f of this.files) f.cells.clear();
    this.onChange?.(null);
  }

  /** 넣을 칸들. 고친 뒤 고칠 수 없게 된 것(잠긴 도면층을 다시 뺌)은 빼고 */
  cellsOf(f: TitleFile): { at: string; value: string }[] {
    return (f.titles?.rows ?? []).flatMap((r) => r.cells.flatMap((c) => (f.cells.has(c.at) && !this.held(r, c) ? [{ at: c.at, value: f.cells.get(c.at)! }] : [])));
  }

  /** 표에서 고친 칸의 글인지 */
  typed(f: TitleFile, at: string): boolean {
    return f.cells.has(at) || [...f.cells.keys()].some((k) => /[/&=#*]/.test(k) && expandCell({ at: k, value: '' }).some((c) => c.at === at));
  }

  /** 바꿀 곳으로 고른 것들 */
  chosenOf(f: TitleFile): DrawingChange[] {
    return f.found.filter((c) => !c.why && !f.off.has(c.at) && !this.typed(f, c.at));
  }

  /** 도면 하나에 할 일. 없으면 null */
  editsOf(f: TitleFile): DrawingEdits | null {
    const cells = this.cellsOf(f);
    const only = this.chosenOf(f).map((c) => c.at);
    if (!cells.length && !only.length) return null;
    const { finds, kinds, blocks } = this.job ?? { finds: [], kinds: [], blocks: true };
    return { attribs: [], finds: only.length ? finds : [], kinds, blocks, locked: this.locked, cells, only };
  }

  /** 지금 할 일로 낸 것인지 */
  fresh = (f: TitleFile): boolean => f.state === 'done' && f.done === JSON.stringify(this.editsOf(f));
  /** 낼 것이 있는 도면들 */
  ready = (): TitleFile[] => this.files.filter((f) => f.on && f.titles && !f.titles.refused && this.editsOf(f));

  // --- 차례 ---------------------------------------------------------------------

  read(): Promise<void> {
    return this.each(
      'read',
      this.files.filter((f) => !f.titles && f.state !== 'failed'),
      async (f, data, live) => {
        const titles = await this.engine.titles(f.file.name, data, (_, p) => live() && this.at(f, p));
        if (live()) [f.titles, f.state] = [titles, 'read'];
      },
      // 틀이 참조에 든 도면의 표제란은 참조와 함께 다시 읽는다(802차). 고친 칸의 자리는 그대로다
      (live) => this.through.all(this.files.flatMap((f) => (f.titles ? [{ file: f.file, links: f.titles.links, veiled: f.titles.veiled, titles: f.titles }] : [])), live, (x) => x.titles.rows, (rows, x) => {
        // 칸을 찍을 도면의 차례는 참조를 풀지 않은 도면의 것이다
        const sheetOf = (space: string): number => ((at) => (at.length === 1 ? at[0]! : -1))((x.titles.sheets ?? []).flatMap((s, i) => (s.space === space ? [i] : [])));
        x.titles.rows = rows.map((r) => (r.drawn && !x.titles.rows.includes(r) ? { ...r, drawn: { ...r.drawn, sheet: sheetOf(r.drawn.space) } } : r));
      }),
    );
  }

  /** 자리표가 바뀌었다: 글로 적은 표제란을 다시 읽는다. 고친 칸은 그대로 두되, 없어진 칸의 것은 버린다 */
  async reread(): Promise<void> {
    if (this.doing) return;
    for (const f of this.files) if (f.titles) [f.titles, f.state] = [undefined, 'new'];
    await this.read();
    for (const f of this.files) {
      if (!f.titles) continue;
      const now = new Set(f.titles.rows.flatMap((r) => r.cells.map((c) => c.at)));
      for (const at of [...f.cells.keys()]) if (!now.has(at)) f.cells.delete(at);
    }
    this.onChange?.(null);
  }

  /** 바꿀 곳을 찾는다. 뺀 도면도 찾아 둔다: 나중에 다시 넣어도 빠지지 않게. 파일은 쓰지 않는다 */
  find(job: FindJob): Promise<void> {
    this.job = job;
    for (const f of this.files) {
      f.found = [];
      f.off.clear();
    }
    const edits: DrawingEdits = { attribs: [], ...job, locked: this.locked };
    return this.each('find', this.files.filter((f) => f.titles && !f.titles.refused), async (f, data, live) => {
      const { report } = await this.engine.batch(f.file.name, data, edits, null, (_, p) => live() && this.at(f, p));
      if (live()) [f.found, f.state] = [report.changes, 'read'];
    });
  }

  /** 찾은 것을 버린다: 규칙이 바뀌었다 */
  forget(): void {
    if (!this.job) return;
    this.job = null;
    for (const f of this.files) {
      f.found = [];
      f.off.clear();
    }
    this.onChange?.(null);
  }

  run(): Promise<void> {
    const list = this.ready();
    // 낼 것이 없어진 도면의 앞 결과는 남기지 않는다
    for (const f of this.files) if (!list.includes(f) || !this.fresh(f)) [f.out, f.report, f.failure, f.done, f.state] = [[], undefined, f.titles ? undefined : f.failure, '', f.titles ? 'read' : f.state];
    return this.each('run', list.filter((f) => f.state !== 'done'), async (f, data, live) => {
      const edits = this.editsOf(f)!;
      const got = await this.engine.batch(f.file.name, data, edits, 'same', (stage, p) => live() && this.at(f, stage === 'read' ? p * 0.3 : stage === 'compare' ? 0.4 + p * 0.5 : -1), true);
      if (!live()) return;
      [f.report, f.done, f.state] = [got.report, JSON.stringify(edits), 'done'];
      const type = got.report.source.format === 'dxf' ? 'application/dxf' : 'application/acad';
      f.out = got.data ? [{ name: f.file.name, blob: new Blob([got.data as BlobPart], { type }) }] : [];
    });
  }

  private at(f: TitleFile, p: number): void {
    f.progress = p;
    this.onChange?.(f);
  }

  private async each(what: 'read' | 'find' | 'run', list: readonly TitleFile[], work: (f: TitleFile, data: ArrayBuffer, live: () => boolean) => Promise<void>, last?: (live: () => boolean) => Promise<void>): Promise<void> {
    if (this.doing) return;
    const mine = this.stops;
    const live = (): boolean => mine === this.stops;
    [this.doing, this.todo, this.finished] = [what, list.length, 0];
    this.onChange?.(null);
    await this.fonts.ready();
    for (const f of list) {
      if (!live()) return;
      [f.state, f.progress, f.failure] = [what === 'run' ? 'working' : 'reading', -1, undefined];
      this.onChange?.(f);
      let data: ArrayBuffer | null = null;
      try {
        data = await f.file.arrayBuffer();
        if (!live()) return;
        await work(f, data, live);
      } catch (e) {
        if (!live()) return;
        [f.state, f.out] = ['failed', []];
        f.failure = data && e instanceof EngineError ? convertFailure(e.code, e.message) : unread(e, f.file.size);
      }
      if (!live()) return;
      this.finished++;
      this.onChange?.(f);
    }
    if (live()) await last?.(live);
    if (!live()) return;
    this.doing = null;
    if (what === 'read' && !this.chosen) this.picked = guessTitles(this.files.map((f) => f.titles?.rows ?? []));
    this.onChange?.(null);
    this.onEnd?.(what, false);
  }
}

// --- CSV --------------------------------------------------------------------------

/** 그 블록에 없는 속성의 칸. AutoCAD의 ATTOUT과 같은 표시 */
const NONE = '<>';

/** 지금 값의 표. 파일 · 배치 · 블록 · 핸들 다음에 태그가 온다. 핸들 앞의 작은따옴표는 스프레드시트가 수로 바꾸지 않게 하는 것(ATTOUT과 같다) */
export function titleCsv(rows: readonly GridRow[], tr: (s: string) => string): ExtractResult {
  const tags = TitleSet.columns(rows);
  return {
    columns: [...['파일', '배치', '블록', '핸들'].map(tr), ...tags],
    rows: rows.map((r) => {
      const by = new Map(r.row.cells.map((c) => [c.tag, TitleSet.value(r, c)]));
      return [pathOf(r.file), placeText(r.row, tr), blockText(r.row.block, tr), `'${r.row.handle}`, ...tags.map((t) => by.get(t) ?? NONE)];
    }),
  };
}

export const placeText = (r: TitleRow, tr: (s: string) => string): string => (r.inBlock ? `${tr('블록')} ${r.place}` : r.place || tr('모형'));

/** 쉼표 · 쌍반점 · 탭으로 나눈 글을 칸으로. 나눈 글자는 첫 줄에서 따옴표 밖에 가장 많은 것이다 */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\ufeff/, '');
  const head = (/^(?:"(?:[^"]|"")*"|[^"\r\n])*/.exec(s)?.[0] ?? '').replace(/"(?:[^"]|"")*"/g, '');
  const sep = [',', ';', '\t'].reduce((a, b) => (head.split(b).length > head.split(a).length ? b : a));
  const rows: string[][] = [[]];
  let [cell, quoted] = ['', false];
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') cell += s[i++ + 1]!;
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep || c === '\n' || c === '\r') {
      rows.at(-1)!.push(cell);
      cell = '';
      if (c === sep) continue;
      if (c === '\r' && s[i + 1] === '\n') i++;
      rows.push([]);
    } else cell += c;
  }
  rows.at(-1)!.push(cell);
  return rows.filter((r) => r.some((x) => x !== ''));
}

const NUMBER = /^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)\s*$/;
const MONTHS = ['jan', 'feb', 'mar mrz', 'apr', 'may mai', 'jun', 'jul', 'aug', 'sep', 'oct okt', 'nov', 'dec dez'];
/** 스프레드시트가 날짜로 읽은 두 수(1/2 · 3-4 · 1/50)를 적는 꼴들: 2-Jan · 01-Feb · Jan-50 · 01월 02일 · 1月2日 · 2026-01-02 · 1/2/2026 */
function datedAs(a: number, b: number, now: string): boolean {
  const s = now.trim();
  const word = /^(?:(\d{1,2})[-. ]+)?([A-Za-z]{3})\.?(?:-(\d{2}))?$/.exec(s);
  if (word) {
    const m = MONTHS.findIndex((t) => t.split(' ').includes(word[2]!.toLowerCase())) + 1;
    return word[1] ? !word[3] && ((m === a && +word[1] === b) || (m === b && +word[1] === a)) : !!word[3] && m === a && +word[3] === b;
  }
  const east = /^(\d{1,2})[월月]\s*(\d{1,2})[일日]$/.exec(s);
  if (east) return +east[1]! === a && +east[2]! === b;
  const [iso, us] = [/^(\d{4})-(\d{2})-(\d{2})$/.exec(s), /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)];
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]].map(Number) : us ? [us[3], us[1], us[2]].map(Number) : [];
  return y !== undefined && m === a && (d === b || (d === 1 && y % 100 === b));
}
/** 사람이 고친 것이 아니라 스프레드시트가 꼴만 바꾼 값: 앞의 0이 떨어진 수(0012 → 12), 달/날/해로 바뀐 날짜(2026-01-05 → 1/5/2026), 날짜가 된 비와 번호(1/2 → 2-Jan · 3-4 → 03월 04일), 줄여 적은 긴 수(1.23E+12), 빼는 수가 된 괄호((12) → -12) */
export function reshaped(was: string, now: string): boolean {
  if (NUMBER.test(was) && NUMBER.test(now)) return Number(was) === Number(now);
  // (12)는 장부에서 -12다
  const debit = /^\s*\((\d+(?:\.\d+)?)\)\s*$/.exec(was);
  if (debit) return NUMBER.test(now) && Number(now) === -Number(debit[1]);
  if (/^\s*\d+(?:\.\d+)?E[+-]\d+\s*$/i.test(now) && /^\s*\d+(?:\.\d+)?(?:E[+-]?\d+)?\s*$/i.test(was)) return Math.abs(Number(was) - Number(now)) <= 1e-2 * Math.abs(Number(now)) && was.trim() !== now.trim();
  const two = /^\s*(\d{1,2})\s*[-/]\s*(\d{1,2})\s*$/.exec(was);
  if (two) return datedAs(+two[1]!, +two[2]!, now);
  const [a, b] = [/^\s*(\d{4})\D(\d{1,2})\D(\d{1,2})\s*$/.exec(was), /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(now)];
  return !!a && !!b && +a[1]! === +b[3]! && +a[2]! === +b[1]! && +a[3]! === +b[2]!;
}

export interface CsvResult {
  /** 값을 넣은 칸 */
  set: number;
  /** 수나 날짜의 꼴만 달라 그대로 둔 칸 */
  kept: number;
  /** 값이 다르지만 고칠 수 없는 칸 */
  held: number;
  /** 표에 없는 줄 */
  strange: number;
  /** 모르는 열의 이름 */
  unknown: string[];
}

/** 고친 CSV를 표에 넣는다. 줄은 파일의 경로와 번호로 찾는다(폴더가 달라졌으면 이름으로, 하나뿐일 때). 이 앱이 낸 표가 아니면 null */
export function takeCsv(set: TitleSet, text: string): CsvResult | null {
  const [head, ...lines] = parseCsv(text);
  if (!head || head.length < 5) return null;
  const rows = set.grid();
  const by = new Map(rows.map((r) => [`${pathOf(r.file)}\u0000${r.row.handle}`, r]));
  // 폴더를 뗀 이름으로. 겹치면 어느 것인지 모른다
  const byName = new Map<string, GridRow | null>();
  for (const r of rows) {
    const k = `${r.file.file.name}\u0000${r.row.handle}`;
    byName.set(k, byName.has(k) ? null : r);
  }
  const res: CsvResult = { set: 0, kept: 0, held: 0, strange: 0, unknown: [] };
  const known = new Set(TitleSet.columns(rows));
  const tags = head.slice(4).map((t) => bare(t).trim().toUpperCase());
  res.unknown = tags.filter((t) => t && !known.has(t));
  let found = false;
  for (const line of lines) {
    const [path, handle] = [bare(line[0] ?? ''), (line[3] ?? '').trim().replace(/^'/, '').toUpperCase()];
    const r = by.get(`${path}\u0000${handle}`) ?? byName.get(`${path.split('/').at(-1)!}\u0000${handle}`);
    if (!r) {
      res.strange++;
      continue;
    }
    found = true;
    tags.forEach((t, i) => {
      const raw = line[i + 4];
      const c = r.row.cells.find((x) => x.tag === t);
      if (raw === undefined || raw === NONE || !c) return;
      const now = TitleSet.value(r, c);
      const v = raw.replace(/\r\n?/g, '\n');
      if (v === now || v === csvSafe(now)) return;
      if (reshaped(now, v)) res.kept++;
      else if (set.held(r.row, c)) res.held++;
      else {
        set.set(r, c, bare(v));
        res.set++;
      }
    });
  }
  if (!found) return null;
  set.onChange?.(null);
  return res;
}

/** 수식으로 읽히지 않게 붙인 작은따옴표(util/csv.ts csvSafe)를 뗀다 */
const bare = (s: string): string => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);

/** 도면마다 한 줄인 결과 */
export function titleResults(set: TitleSet, tr: (s: string) => string, why: (f: TitleFile) => string[]): ExtractResult {
  const list = set.files;
  const names = outputPaths(list);
  let k = 0;
  return {
    columns: ['파일', '결과', '까닭', '형식', '바꾼 문자 수', '낸 파일'].map(tr),
    rows: list.map((f) => [
      pathOf(f),
      tr(outcomeOf(f)),
      why(f).join(' '),
      f.titles ? sourceLabel(f.titles.source.format, f.titles.source.version) : '',
      f.report && f.out.length ? String(changedCount(f.report.changes)) : '',
      f.out.map(() => names[k++]!.name).join(', '),
    ]),
  };
}

export function outcomeOf(f: TitleFile): string {
  if (f.state === 'failed') return '못 함';
  if (refusedOf(f)) return '내지 않음';
  if (f.state === 'done') return f.out.length ? '완료' : '바꿀 문자가 없음';
  return f.on ? '하지 않음' : '뺌';
}
