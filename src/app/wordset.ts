/**
 * 두 말 도면의 차례(WORDSET — 800차): 도면들의 글을 모아 같은 글은 한 줄로 두고, 표로 내보내고, 옮긴 표를 들여 도면마다 넣는다. 화면(wordset-ui.ts) 없이 돈다. 파일 모으기 · 저장하기는
 * 여러 도면 바꾸기(batchrun.ts)와 같다.
 *  - 앱은 번역하지 않는다. 글은 이 브라우저 밖으로 나가지 않는다
 *  - 같은 글인지는 표시가 든 글(edit/batch/marks.ts)로 본다. 서식의 꼴이 같으면 색이 달라도 한 줄이다
 *  - 옮긴 글이 비었거나 표시가 깨진 줄은 넣지 않는다. 낸 파일은 다시 읽어, 넣은 글 말고는 처음 도면과 같을 때만 낸다
 *  - 같은 원문을 자리마다 다르게 옮기려면 그 줄을 나눈다(801차): 종류 · 도면층 · 배치나 블록 · 도면 · 자리 하나씩. 나눈 것은 표의 「나눈 자리」 열에 적혀, 표를 다시 들이면 그대로 나뉜다
 *  - 열린 도면에는 바로 적고 한 번에 되돌린다(801차 — livefile.ts). 적은 뒤와 도면을 고친 뒤에는 글을 다시 뽑는다
 */
import { tableKey } from '../core/model';
import type { FindKind } from '../edit/annot/textslots';
import type { DrawingEdits, Refusal } from '../edit/batch/job';
import { type InsertHow, type MarkKind, type MarkNote, type Tongue, brokenMarks, looseKey, tidy, wantsWords, wordKey } from '../edit/batch/marks';
import { numberFill } from '../edit/batch/numfill';
import type { WordJob, WordLine, WordPlace } from '../edit/batch/words';
import type { ExtractResult } from '../edit/extract';
import { type Failure, convertFailure } from '../convert/rules';
import { StoredShx } from '../convert/fonts';
import type { BatchReport, WordReport } from '../worker/protocol';
import { type BatchFile, unread } from './batchrun';
import type { Word } from './changewords';
import { type EngineClient, EngineError } from './engine';
import { nameOrder } from './nameorder';
import { reshaped } from './titleset';

export interface WordFile {
  readonly id: number;
  readonly file: BatchFile;
  /** 낼 것으로 고른 것 */
  on: boolean;
  state: 'new' | 'reading' | 'read' | 'working' | 'done' | 'failed';
  progress: number;
  sheet?: WordReport;
  /** 열린 도면을 읽었을 때의 고친 횟수 */
  stamp?: number;
  /** 열린 도면에 적은 결과(801차). 다시 볼 때까지 남는다 */
  put?: WordLine[];
  /** 넣은 결과. 미리 본 것이면 out이 비어 있다 */
  report?: BatchReport;
  out: { name: string; blob: Blob }[];
  failure?: Failure;
  /** 마지막으로 한 할 일과, 마지막으로 미리 본 할 일 */
  done: string;
  seen: string;
}

/** 한 원문을 나누는 법: 글의 종류(속성은 태그까지) · 도면층 · 배치나 블록 · 도면 · 자리 하나씩 */
export type SplitBy = 'kind' | 'layer' | 'place' | 'file' | 'each';
export const SPLITS: Readonly<Record<SplitBy, string>> = { kind: '종류', layer: '도면층', place: '배치 · 블록', file: '도면', each: '자리' };

interface Spot {
  file: WordFile;
  place: WordPlace;
}
/** 한 줄. 나누지 않으면 원문 하나에 하나다 */
export interface WordRow {
  /** 옮긴 글을 적는 열쇠: 원문, 나눈 줄이면 나눈 자리까지 */
  id: string;
  key: string;
  no: number;
  /** 나눈 줄: 몇째이고 어느 자리들인지 */
  part?: { by: SplitBy; sub: number };
  notes: MarkNote[];
  /** 자리마다의 표시의 뜻(쌓은 글이 다를 수 있다) */
  places: Spot[];
}
/** 필드나 식이 정하거나 내용이 잠긴 자리의 수. all = 모두 그렇다: 옮겨도 넣을 수 없다 */
export const heldOf = (r: WordRow): { n: number; all: boolean } => ((n) => ({ n, all: n === r.places.length }))(r.places.filter((s) => s.place.hold).length);
export const HELD = '필드나 식이 정하거나 내용이 잠긴 글이라 바꿀 수 없음';
export const noOf = (r: WordRow): string => (r.part ? `${r.no}-${r.part.sub}` : String(r.no));
const whereOf = (p: WordPlace, tr: Word): string => (p.inBlock ? `${tr('블록')} ${p.place}` : p.place || tr('모형'));
/** 나눈 자리를 가르는 값. 화면의 말과 상관없다 */
const partKey = (by: SplitBy, { file, place: p }: Spot): string => (by === 'kind' ? [p.kind, p.tag ?? ''].join(' ') : by === 'layer' ? tableKey(p.layer) : by === 'place' ? `${p.inBlock ? 'b' : 'l'} ${p.place}` : by === 'file' ? pathOf(file) : `${pathOf(file)} ${p.at}`);
const idOf = (key: string, by: SplitBy, of: string): string => [key, by, of].join('\u0001');
/** 나눈 자리를 글로: 「종류: 속성 실명」. 나누지 않은 줄은 빈 글 */
export function partText(r: WordRow, tr: Word): string {
  if (!r.part) return '';
  const { by } = r.part;
  const { file, place: p } = r.places[0]!;
  return `${tr(SPLITS[by])}: ${by === 'kind' ? [tr(KIND_TEXT[p.kind]), p.tag ?? ''].filter(Boolean).join(' ') : by === 'layer' ? p.layer : by === 'place' ? whereOf(p, tr) : by === 'file' ? pathOf(file) : [pathOf(file), whereOf(p, tr), p.layer, p.at].join(' · ')}`;
}

/** 넣기의 고르기. tongue = 옮길 말 */
export interface WordOptions extends Omit<WordJob, 'pairs'> {
  tongue: Tongue;
}
export const FIRST: WordOptions = { tongue: 'en', how: 'replace', gap: ' ', limit: 0.8, font: '', locked: false };

export type WordEngine = Pick<EngineClient, 'words' | 'batch' | 'cancel' | 'shx'>;
export const pathOf = (f: WordFile): string => [f.file.folder, f.file.name].filter(Boolean).join('/');
export const refusedOf = (f: WordFile): Refusal | undefined => f.report?.refused ?? f.sheet?.refused;

/** 넣을 줄 하나 */
export interface Said {
  row: WordRow;
  to: string;
}
function groupBy<T>(list: Iterable<T>, key: (x: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x);
    const had = out.get(k);
    if (had) had.push(x);
    else out.set(k, [x]);
  }
  return out;
}

/** 표를 들인 결과 */
export interface TakenTable {
  /** 옮긴 글을 받은 줄 */
  set: number;
  /** 비어 있어 넣지 않는 줄 */
  blank: number;
  /** 표시가 깨진 줄: 원문과 어긋난 표시 */
  broken: { no: string; source: string; marks: string[] }[];
  /** 번호는 있으나 원문이 바뀐 줄 */
  changed: { no: string; source: string; now: string }[];
  /** 같은 원문에 다른 번역이 둘 넘게 있는 줄 */
  clash: { source: string; texts: string[] }[];
  /** 도면에 없는 원문 */
  strange: number;
  /** 옮길 줄인데 표에 없는 것 */
  missing: number;
  /** 나눈 자리가 도면에 없는 줄 */
  apart: { source: string; where: string }[];
  /** 스프레드시트가 원문을 수나 날짜로 바꿨지만 그 줄로 본 것: 옮긴 글도 바뀌었을 수 있다 */
  reshaped: number;
  /** 옮긴 글이 스프레드시트가 만든 날짜나 줄인 수의 꼴이라 넣지 않은 줄(3-5를 적으면 5-Mar가 된다) */
  dated: { no: string; source: string; to: string }[];
}

/** 스프레드시트가 날짜나 줄인 수로 다시 적은 꼴. 원문에 달의 이름이 있으면 옮긴 날짜다 */
const DATED = /^(?:\d{1,2}[-.] ?[A-Z][a-z]{2}|[A-Z][a-z]{2}-\d{2}|\d{1,2}월 \d{1,2}일|\d(?:\.\d+)?E\+\d+)$/;
const MONTHLY = /[월月]|\b(?:Jan|Feb|Mar|Mrz|Apr|May|Mai|Jun|Jul|Aug|Sep|Oct|Okt|Nov|Dec|Dez)/i;

type Doing = 'read' | 'look' | 'run' | 'put';

export class WordSet {
  files: WordFile[] = [];
  options: WordOptions = { ...FIRST };
  /** 줄의 열쇠(id) → 옮긴 글 */
  readonly words = new Map<string, string>();
  /** 사람이 옮길 줄로 넣거나 뺀 것 */
  readonly chosen = new Map<string, boolean>();
  /** 나눈 원문과 나눈 법 */
  readonly splits = new Map<string, SplitBy>();
  doing: Doing | null = null;
  todo = 0;
  finished = 0;
  onChange?: (f: WordFile | null) => void;
  onEnd?: (what: Doing, stopped: boolean) => void;
  private serial = 0;
  private stops = 0;
  private list: WordRow[] | null = null;
  private readonly fonts: StoredShx;

  constructor(readonly engine: WordEngine) {
    this.fonts = new StoredShx(engine);
  }

  add(files: readonly BatchFile[]): void {
    for (const file of files) this.files.push({ id: ++this.serial, file, on: true, state: 'new', progress: 0, out: [], done: '', seen: '' });
    this.files.sort((a, b) => nameOrder(pathOf(a), pathOf(b)) || a.id - b.id);
    this.list = null;
    this.onChange?.(null);
  }

  clear(): void {
    this.stop();
    this.files = [];
    this.list = null;
    this.words.clear();
    this.chosen.clear();
    this.splits.clear();
    this.onChange?.(null);
  }

  /** 닫은 도면을 뺀다 */
  drop(gone: (f: WordFile) => boolean): void {
    if (this.doing || !this.files.some(gone)) return;
    this.files = this.files.filter((f) => !gone(f));
    this.list = null;
  }

  stop(): void {
    const what = this.doing;
    if (!what) return;
    this.stops++;
    if (this.engine.cancel()) this.fonts.lost();
    this.doing = null;
    for (const f of this.files) if (f.state === 'reading' || f.state === 'working') f.state = f.sheet ? 'read' : 'new';
    this.list = null;
    this.onChange?.(null);
    this.onEnd?.(what, true);
  }

  // --- 줄 -----------------------------------------------------------------------

  /** 원문마다 한 줄(나눈 원문은 나눈 자리마다), 처음 나온 차례 */
  rows(): WordRow[] {
    if (this.list) return this.list;
    const by = new Map<string, Spot[]>();
    for (const file of this.files)
      for (const place of file.sheet?.places ?? []) {
        const key = wordKey(place.text);
        const had = by.get(key);
        if (had) had.push({ file, place });
        else by.set(key, [{ file, place }]);
      }
    this.list = [];
    let no = 0;
    for (const [key, spots] of by) {
      no++;
      const how = this.splits.get(key);
      if (!how) {
        this.list.push({ id: key, key, no, notes: spots[0]!.place.notes, places: spots });
        continue;
      }
      let sub = 0;
      for (const [of, places] of groupBy(spots, (s) => partKey(how, s))) this.list.push({ id: idOf(key, how, of), key, no, part: { by: how, sub: ++sub }, notes: places[0]!.place.notes, places });
    }
    return this.list;
  }

  /** 그 줄의 원문을 나눌 수 있는 법과 나뉘는 줄의 수 */
  ways(r: WordRow): [SplitBy, number][] {
    const spots = r.part ? this.rows().flatMap((x) => (x.key === r.key ? x.places : [])) : r.places;
    if (spots.length < 2) return [];
    return (Object.keys(SPLITS) as SplitBy[]).flatMap((by): [SplitBy, number][] => ((n) => (n > 1 ? [[by, n]] : []))(new Set(spots.map((s) => partKey(by, s))).size));
  }

  /** 한 원문을 나누거나(by) 도로 합친다(null). 옮긴 글과 고른 것은 그 자리가 있던 줄의 것을 잇는다. 합치면 글이 있는 첫 줄의 것이다 */
  split(key: string, by: SplitBy | null): void {
    const was = this.rows().filter((r) => r.key === key);
    const old = was.map((r) => ({ places: new Set(r.places.map((s) => s.place)), text: this.textOf(r), on: this.chosen.get(r.id) }));
    for (const r of was) (this.words.delete(r.id), this.chosen.delete(r.id));
    if (by) this.splits.set(key, by);
    else this.splits.delete(key);
    this.list = null;
    for (const r of this.rows()) {
      if (r.key !== key) continue;
      const from = old.filter((o) => r.places.some((s) => o.places.has(s.place)));
      const [text, on] = [from.find((o) => o.text)?.text, from.find((o) => o.on !== undefined)?.on];
      if (text) this.words.set(r.id, text);
      if (on !== undefined) this.chosen.set(r.id, on);
    }
  }

  /** 옮길 줄인지: 사람이 고른 것, 아니면 옮긴 글이 있거나 옮길 글로 보이는 것 */
  isOn = (r: WordRow): boolean => this.chosen.get(r.id) ?? (!!this.words.get(r.id) || (!heldOf(r).all && wantsWords(r.key, this.options.tongue)));
  textOf = (r: WordRow): string => this.words.get(r.id) ?? '';
  brokenOf = (r: WordRow): string[] => ((t) => (t ? brokenMarks(r.key, t) : []))(this.textOf(r));

  /** 옮긴 글을 적는다. 빈 글이면 지운다 */
  set(r: WordRow, text: string): void {
    const t = tidy(text);
    if (t) this.words.set(r.id, t);
    else this.words.delete(r.id);
  }
  choose(rows: readonly WordRow[], on: boolean): void {
    for (const r of rows) this.chosen.set(r.id, on);
    this.onChange?.(null);
  }

  /** 넣을 줄들: 옮길 줄 가운데 글이 있고 표시가 온전한 것 */
  said(): Said[] {
    return this.rows().flatMap((row): Said[] => ((to) => (to && to !== row.key && this.isOn(row) && !brokenMarks(row.key, to).length ? [{ row, to }] : []))(this.textOf(row)));
  }
  /** 용어집에 넣을 짝들. 나눈 자리마다 다르게 옮긴 원문은 뺀다 */
  pairs(): [string, string][] {
    return [...groupBy(this.said(), (s) => s.row.key)].flatMap(([key, l]): [string, string][] => (l.every((s) => s.to === l[0]!.to) ? [[key, l[0]!.to]] : []));
  }

  /**
   * 용어집의 짝으로 빈 줄을 채운다. differs = 이미 적은 글과 용어집의 글이 다른 줄. loose = 띄어쓰기 · 대소문자 · 부호만 다른 원문의 짝으로 채운 줄(809차): 그런 짝이 여럿인데
   * 옮긴 글이 저마다 다르거나 서식의 표시가 맞지 않으면 채우지 않는다. 사람이 볼 수 있게 따로 답한다
   */
  fill(pairs: readonly (readonly [string, string])[]): { filled: number; differs: { row: WordRow; book: string }[]; loose: WordRow[] } {
    const by = new Map(pairs.map(([a, b]) => [wordKey(a), tidy(b)]));
    const near = new Map([...groupBy([...by], ([a]) => looseKey(a))].flatMap(([k, l]) => (k && l.every(([, b]) => b === l[0]![1]) ? [[k, l[0]![1]] as const] : [])));
    const out = { filled: 0, differs: [] as { row: WordRow; book: string }[], loose: [] as WordRow[] };
    for (const r of this.rows()) {
      const to = by.get(r.key);
      if (!to) {
        const like = this.textOf(r) ? undefined : near.get(looseKey(r.key));
        if (!like || like === r.key || brokenMarks(r.key, like).length) continue;
        this.words.set(r.id, like);
        out.filled++;
        out.loose.push(r);
        continue;
      }
      const own = this.textOf(r);
      if (!own) {
        this.words.set(r.id, to);
        out.filled++;
      } else if (own !== to) out.differs.push({ row: r, book: to });
    }
    this.onChange?.(null);
    return out;
  }

  /** 수만 다른 글이 이미 옮겨져 있거나 용어집에 있으면 그 꼴로 빈 옮길 줄을 채운다(807차). 채운 줄을 답한다 */
  fillNumbers(pairs: readonly (readonly [string, string])[] = []): WordRow[] {
    const own = numberFill(this.pairs());
    const book = numberFill(pairs.map(([a, b]) => [wordKey(a), tidy(b)] as const));
    const out = this.rows().filter((r) => {
      if (this.textOf(r) || !this.isOn(r)) return false;
      const to = own(r.key) ?? book(r.key);
      if (!to || to === r.key || brokenMarks(r.key, to).length) return false;
      this.words.set(r.id, to);
      return true;
    });
    this.onChange?.(null);
    return out;
  }

  /** 띄어쓰기 · 대소문자 · 전각과 반각 · 부호만 다른 줄들의 묶음(807차). 처음 나온 차례 */
  variants(): WordRow[][] {
    return [...groupBy(this.rows(), (r) => looseKey(r.key))].flatMap(([k, l]) => (k && new Set(l.map((r) => r.key)).size > 1 ? [l] : []));
  }
  /** 그 묶음의 다른 줄들을 이 줄의 글로 맞춘다. 이 줄을 이미 옮겼으면 그 옮긴 글로. 서식의 표시가 다른 줄은 두고, 맞춘 수를 답한다 */
  unify(r: WordRow): number {
    let n = 0;
    // 앞서 다른 줄에 맞췄던 것이면 도로 제 글이다. 사람이 적은 번역은 지우지 않는다
    const own = this.textOf(r);
    const to = own && looseKey(own) !== looseKey(r.key) ? own : r.key;
    for (const o of this.variants().find((l) => l.includes(r)) ?? []) {
      if (o.key === r.key) to === r.key && (this.words.delete(o.id), this.chosen.delete(o.id));
      else if (!heldOf(o).all && !brokenMarks(o.key, to).length) (this.words.set(o.id, to), this.chosen.set(o.id, true), n++);
    }
    this.onChange?.(null);
    return n;
  }

  // --- 표 -----------------------------------------------------------------------

  table(tr: Word, markText: (n: MarkNote, i: number) => string): ExtractResult {
    return {
      columns: COLUMNS.map(tr),
      rows: this.rows().map((r) => [
        noOf(r),
        r.key,
        this.textOf(r),
        this.isOn(r) ? 'O' : 'X',
        [...r.notes.map(markText), ...(heldOf(r).all ? [tr(HELD)] : [])].join('\n'),
        String(r.places.length),
        [...new Set(r.places.map((p) => p.place.kind))].map((k) => tr(KIND_TEXT[k])).join(', '),
        [...new Set(r.places.map((p) => pathOf(p.file)))].join(', '),
        partText(r, tr),
      ]),
    };
  }

  /** 옮긴 표를 들인다. 머리글로 열을 찾고, 없으면 이 앱이 낸 차례로 본다. 이 표가 아니면 null */
  take(lines: readonly (readonly string[])[], tr: Word): TakenTable | null {
    const [head, ...body] = lines;
    if (!head) return null;
    const col = (i: number): number => ((k) => (k >= 0 ? k : -1))(head.findIndex((h) => [COLUMNS[i]!, tr(COLUMNS[i]!)].includes(h.trim())));
    const named = [col(1), col(2)].every((k) => k >= 0);
    const [no, source, target, on, where] = named ? [col(0), col(1), col(2), col(3), col(8)] : [0, 1, 2, 3, 8];
    const out: TakenTable = { set: 0, blank: 0, broken: [], changed: [], clash: [], strange: 0, missing: 0, apart: [], reshaped: 0, dated: [] };
    const got = new Map<WordRow, Set<string>>();
    const flags = new Map<WordRow, string>();
    const bare = (s: string | undefined): string => ((t) => (/^'[=+\-@\t\r]/.test(t) ? t.slice(1) : t))(tidy(s ?? ''));
    const list = (named ? body : lines).map((line) => ({ key: wordKey(bare(line[source])), to: bare(line[target]), no: (line[no] ?? '').trim(), flag: (line[on] ?? '').trim().toUpperCase(), where: bare(line[where]).trim() }));
    // 나눈 표이면 그 표대로 나눈다: 표를 낸 뒤 창을 새로 열었거나, 옮기는 사람이 줄을 나눠 적은 것
    const known = new Set(this.rows().map((r) => r.key));
    const cut = new Map<string, SplitBy>();
    for (const { key, where } of list) {
      const by = where && known.has(key) && !cut.has(key) ? (Object.keys(SPLITS) as SplitBy[]).find((k) => [SPLITS[k], tr(SPLITS[k])].some((t) => where.startsWith(`${t}:`))) : undefined;
      if (by) cut.set(key, by);
    }
    for (const [key, by] of cut) if (this.splits.get(key) !== by) this.split(key, by);
    const by = groupBy(this.rows(), (r) => r.key);
    const byNo = new Map(this.rows().map((r) => [noOf(r), r]));
    const lost: { no: string; source: string; to: string }[] = [];
    for (const { key, to, no, flag, where } of list) {
      const row = byNo.get(no);
      // 0012가 12로 바뀐 줄이 정말 12라고 적은 줄로 가지 않게: 번호가 가리키는 줄이 먼저다(807차)
      const all = row && row.key !== key && reshaped(row.key, key) ? undefined : by.get(key);
      if (!all) {
        if (key) lost.push({ no, source: key, to });
        continue;
      }
      // 나눈 자리를 적지 않은 줄은 그 원문이 있는 데 모두다
      const mine = where && all[0]!.part ? all.filter((r) => [partText(r, tr), partText(r, (t) => t)].includes(where)) : all;
      if (!mine.length) out.apart.push({ source: key, where });
      for (const r of mine) {
        const l = got.get(r) ?? new Set();
        got.set(r, l);
        if (to) l.add(to);
        if (on >= 0) flags.set(r, flag);
      }
    }
    if (!got.size && !out.apart.length) return null;
    for (const { no, source, to } of lost) {
      const r = byNo.get(no);
      // 스프레드시트가 원문을 수나 날짜로 읽어 꼴만 바꿨다(0012 → 12 · 1/2 → 2-Jan): 그 줄이다(807차)
      if (r && !got.has(r) && reshaped(r.key, source)) {
        got.set(r, new Set(to && to !== source ? [to] : []));
        if (to) out.reshaped++;
        continue;
      }
      // 그 번호의 원문이 따로 없으면, 원문이 바뀐 것이다
      if (r && !got.has(r)) {
        out.changed.push({ no: noOf(r), source, now: r.key });
        got.set(r, new Set());
        flags.delete(r);
      } else if (to) out.strange++;
    }
    const moved = new Set(out.changed.map((c) => c.no));
    for (const [r, texts] of got) {
      const flag = flags.get(r);
      // 옮기지 않을 줄(X)로 냈는데 글을 채워 왔으면 옮긴 것이다. 옮길 줄을 X로 바꿔 왔으면 뺀 것이다
      if (flag === 'X' || flag === 'O') this.chosen.set(r.id, flag === 'O' || (texts.size > 0 && !this.isOn(r)));
      if (moved.has(noOf(r))) continue;
      if (texts.size > 1) {
        out.clash.push({ source: r.key, texts: [...texts] });
        continue;
      }
      const [to] = texts;
      if (!to) {
        if (this.isOn(r)) out.blank++;
        continue;
      }
      if (DATED.test(to) && !DATED.test(r.key) && !MONTHLY.test(r.key)) {
        out.dated.push({ no: noOf(r), source: r.key, to });
        continue;
      }
      this.words.set(r.id, to);
      const marks = brokenMarks(r.key, to);
      if (marks.length) out.broken.push({ no: noOf(r), source: r.key, marks });
      else out.set++;
    }
    out.missing = this.rows().filter((r) => !got.has(r) && this.isOn(r) && !this.textOf(r)).length;
    this.onChange?.(null);
    return out;
  }

  // --- 차례 ---------------------------------------------------------------------

  /** 도면 하나에 할 일. 그 도면에 있는 글만. 없으면 null */
  editsOf(f: WordFile, said = this.said()): (DrawingEdits & { words: WordJob }) | null {
    const [pairs, spots] = [new Map<string, string>(), [] as [string, string][]];
    const by = new Map(said.map((x) => [x.row.id, x.to]));
    for (const place of f.sheet?.places ?? []) {
      const key = wordKey(place.text);
      const how = this.splits.get(key);
      const to = by.get(how ? idOf(key, how, partKey(how, { file: f, place })) : key);
      if (to === undefined) continue;
      if (how) spots.push([place.at, to]);
      else pairs.set(key, to);
    }
    if (!pairs.size && !spots.length) return null;
    const { tongue: _, ...rest } = this.options;
    return { attribs: [], finds: [], kinds: [], blocks: true, locked: this.options.locked, words: { pairs: [...pairs], ...(spots.length ? { spots } : {}), ...rest } };
  }
  private readonly key = (f: WordFile, said?: Said[]): string => JSON.stringify(this.editsOf(f, said));
  /** 지금 할 일로 낸 것인지, 본 것인지 */
  fresh = (f: WordFile, said?: Said[]): boolean => f.state === 'done' && f.done === this.key(f, said);
  looked = (f: WordFile, said?: Said[]): boolean => !!f.report && (f.seen === this.key(f, said) || this.fresh(f, said));
  ready(said = this.said()): WordFile[] {
    return this.files.filter((f) => f.on && f.sheet && !f.sheet.refused && this.editsOf(f, said));
  }
  /** 읽은 뒤에 고친 열린 도면 */
  stale = (f: WordFile): boolean => !!f.file.live && !!f.sheet && f.stamp !== f.file.live.stamp();
  private async take1(f: WordFile, live: () => boolean, from: () => Promise<WordReport>): Promise<boolean> {
    const stamp = f.file.live?.stamp();
    const sheet = await from();
    if (!live()) return false;
    [f.sheet, f.stamp, this.list] = [sheet, stamp, null];
    return true;
  }

  /** 새로 넣은 도면과, 읽은 뒤에 고친 열린 도면의 글을 뽑는다 */
  read(): Promise<void> {
    return this.each('read', this.files.filter((f) => (!f.sheet && f.state !== 'failed') || this.stale(f)), async (f, data, live) => {
      if (await this.take1(f, live, () => f.file.live?.words() ?? this.engine.words(f.file.name, data, (_, p) => live() && this.at(f, p)))) f.state = 'read';
    });
  }

  /** 넣으면 어떻게 되는지만 본다. 파일은 쓰지 않는다 */
  look(): Promise<void> {
    const said = this.said();
    return this.each('look', this.ready(said).filter((f) => !this.looked(f, said)), async (f, data, live) => {
      const edits = this.editsOf(f, said)!;
      const { report } = await this.engine.batch(f.file.name, data, edits, null, (_, p) => live() && this.at(f, p));
      if (live()) [f.report, f.seen, f.out, f.done, f.state] = [report, JSON.stringify(edits), [], '', 'read'];
    });
  }

  run(): Promise<void> {
    const said = this.said();
    const list = this.ready(said).filter((f) => !f.file.live);
    for (const f of this.files) if (!f.file.live && (!list.includes(f) || !this.fresh(f, said))) [f.out, f.report, f.failure, f.done, f.state] = [[], undefined, f.sheet ? undefined : f.failure, '', f.sheet ? 'read' : f.state];
    return this.each('run', list.filter((f) => f.state !== 'done'), async (f, data, live) => {
      const edits = this.editsOf(f, said)!;
      const got = await this.engine.batch(f.file.name, data, edits, 'same', (stage, p) => live() && this.at(f, stage === 'read' ? p * 0.3 : stage === 'compare' ? 0.4 + p * 0.5 : -1), true);
      if (!live()) return;
      [f.report, f.done, f.seen, f.state] = [got.report, JSON.stringify(edits), JSON.stringify(edits), 'done'];
      const type = got.report.source.format === 'dxf' ? 'application/dxf' : 'application/acad';
      f.out = got.data ? [{ name: f.file.name, blob: new Blob([got.data as BlobPart], { type }) }] : [];
    });
  }

  /** 열린 도면에 적는다. 읽은 뒤에 고쳤으면 다시 읽고, 아직 있는 글에만 적는다 */
  put(): Promise<void> {
    return this.each('put', this.ready().filter((f) => f.file.live), async (f, _, live) => {
      const open = f.file.live!;
      if (this.stale(f) && !(await this.take1(f, live, () => open.words()))) return;
      const edits = this.editsOf(f);
      if (edits) f.put = await open.put(edits.words);
      if (await this.take1(f, live, () => open.words())) [f.report, f.seen, f.state] = [undefined, '', 'read'];
    });
  }

  private at(f: WordFile, p: number): void {
    f.progress = p;
    this.onChange?.(f);
  }

  private async each(what: Doing, list: readonly WordFile[], work: (f: WordFile, data: ArrayBuffer, live: () => boolean) => Promise<void>): Promise<void> {
    if (this.doing) return;
    const mine = this.stops;
    const live = (): boolean => mine === this.stops;
    [this.doing, this.todo, this.finished] = [what, list.length, 0];
    this.onChange?.(null);
    await this.fonts.ready();
    for (const f of list) {
      if (!live()) return;
      [f.state, f.progress, f.failure] = [what === 'run' || what === 'put' ? 'working' : 'reading', -1, undefined];
      this.onChange?.(f);
      let data: ArrayBuffer | null = null;
      try {
        // 열린 도면은 미리 볼 때만 바이트로 쓴다: 읽기와 적기는 그 도면에 바로 한다
        data = f.file.live && what !== 'look' ? new ArrayBuffer(0) : await f.file.arrayBuffer();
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
    if (!live()) return;
    this.doing = null;
    this.onChange?.(null);
    this.onEnd?.(what, false);
  }
}

// --- 글 ---------------------------------------------------------------------------

export const COLUMNS = ['번호', '원문', '옮긴 글', '옮김', '표시의 뜻', '곳의 수', '종류', '도면', '나눈 자리'];
export const KIND_TEXT: Readonly<Record<FindKind, string>> = { text: '문자', attrib: '속성', dim: '치수', table: '표', mleader: '다중 지시선' };
export const MARKS: Readonly<Record<MarkKind, string>> = { style: '서식이 다른 토막', stack: '쌓은 글', field: '필드', tab: '탭', measure: '잰 값', column: '단 나누기', under: '치수선 아래로', brace: '중괄호' };
export const HOWS: Readonly<Record<InsertHow, string>> = { replace: '원문을 옮긴 글로 바꾸기', below: '원문 아래에 덧붙이기', beside: '원문 옆에 넣기' };
export const TONGUES: Readonly<Record<Tongue, string>> = { en: '영어', ko: '한국어', ja: '일본어', zh: '중국어', same: '같은 말(표기 고치기)' };
export const WHYS: Readonly<Record<NonNullable<WordLine['why']>, string>> = { field: '필드가 정하는 값', locked: '잠긴 도면층', cell: '내용이 잠긴 셀', font: '도면의 글꼴에 없는 글자', twice: '같은 글이 이미 아래에 있음', marks: '표시가 깨짐' };

/** 살펴볼 것의 갈래: 넘침 · 넣지 않음 · 줄임 · 글꼴에 없는 글자 · 행이 늘어남 */
export type Notice = 'over' | 'held' | 'letters' | 'squeeze' | 'grown' | 'blind';
export const NOTICES: Readonly<Record<Notice, string>> = { over: '넘침', held: '넣지 않음', letters: '글꼴에 없는 글자', squeeze: '폭을 줄임', grown: '표의 행이 늘어남', blind: '자리를 재지 못함' };
export function noticesOf(l: WordLine): Notice[] {
  if (l.why) return ['held'];
  return [...(l.over ? ['over' as const] : []), ...(l.letters ? ['letters' as const] : []), ...(l.squeeze ? ['squeeze' as const] : []), ...(l.grown ? ['grown' as const] : []), ...(l.blind ? ['blind' as const] : [])];
}
/** 그 줄을 말로 */
export function noticeText(l: WordLine, tr: Word, fill: (t: string, ...v: string[]) => string): string {
  if (l.why) return [tr(WHYS[l.why]), ...(l.why === 'font' && l.letters ? [l.letters] : [])].join(': ');
  const { over } = l;
  const pct = over && over.room > 0 ? String(Math.ceil((over.need / over.room) * 100)) : '';
  return [
    ...(over ? [over.by === 'text' ? fill('이웃 글과 겹침: {0}', over.other ?? '') : over.by === 'line' ? tr('선과 겹침') : over.tall ? tr('칸의 위나 아래로 나감') : over.by === 'fit' ? fill('두 점에 맞춘 글이 처음의 {0}%로 눌림', String(Math.floor((over.room / over.need) * 100))) : pct ? fill(over.by === 'column' ? '표의 열을 넘침: 열 폭의 {0}%' : '칸을 넘침: 들어갈 자리의 {0}%', pct) : tr('칸을 넘침')] : []),
    ...(l.letters ? [`${tr('글꼴에 없는 글자')}: ${l.letters}`] : []),
    ...(l.squeeze ? [fill('옮긴 글의 폭을 {0}%로 줄임', String(Math.round(l.squeeze * 100)))] : []),
    ...(l.grown ? [fill('표가 {0}만큼 길어짐', String(+l.grown.toPrecision(4)))] : []),
    ...(l.blind ? [tr('돌아간 평면의 글이라 자리를 재지 못함')] : []),
  ].join(' · ');
}

/** 미리 보거나 넣은 것들. 열린 도면은 마지막에 적은 것 */
export const linesOf = (f: WordFile): readonly WordLine[] => f.report?.words ?? f.put ?? [];
/** 넣은 글과 넣지 않은 글의 표 */
export function lineSheet(files: readonly WordFile[], tr: Word, fill: (t: string, ...v: string[]) => string): ExtractResult {
  return {
    columns: ['도면', '배치', '종류', '원문', '옮긴 글', '결과', '살펴볼 것'].map(tr),
    rows: files.flatMap((f) => linesOf(f).map((l) => [pathOf(f), l.inBlock ? `${tr('블록')} ${l.place}` : l.place || tr('모형'), tr(KIND_TEXT[l.kind]), l.before, l.after, tr(l.why ? '넣지 않음' : HOWS[l.how]), noticeText(l, tr, fill)])),
  };
}
