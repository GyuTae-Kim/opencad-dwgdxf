/**
 * 두 말 도면의 차례(WORDSET — 800차): 도면들의 글을 모아 같은 글은 한 줄로 두고, 표로 내보내고, 옮긴 표를 들여 도면마다 넣는다. 화면(wordset-ui.ts) 없이 돈다. 파일 모으기 · 저장하기는
 * 여러 도면 바꾸기(batchrun.ts)와 같다.
 *  - 앱은 번역하지 않는다. 글은 이 브라우저 밖으로 나가지 않는다
 *  - 같은 글인지는 표시가 든 글(edit/batch/marks.ts)로 본다. 서식의 꼴이 같으면 색이 달라도 한 줄이다
 *  - 옮긴 글이 비었거나 표시가 깨진 줄은 넣지 않는다. 낸 파일은 다시 읽어, 넣은 글 말고는 처음 도면과 같을 때만 낸다
 */
import type { FindKind } from '../edit/annot/textslots';
import type { DrawingEdits, Refusal } from '../edit/batch/job';
import { type InsertHow, type MarkKind, type MarkNote, type Tongue, brokenMarks, tidy, wantsWords, wordKey } from '../edit/batch/marks';
import type { WordJob, WordLine, WordPlace } from '../edit/batch/words';
import type { ExtractResult } from '../edit/extract';
import { type Failure, convertFailure } from '../convert/rules';
import { StoredShx } from '../convert/fonts';
import type { BatchReport, WordReport } from '../worker/protocol';
import { type BatchFile, unread } from './batchrun';
import type { Word } from './changewords';
import { type EngineClient, EngineError } from './engine';
import { nameOrder } from './nameorder';

export interface WordFile {
  readonly id: number;
  readonly file: BatchFile;
  /** 낼 것으로 고른 것 */
  on: boolean;
  state: 'new' | 'reading' | 'read' | 'working' | 'done' | 'failed';
  progress: number;
  sheet?: WordReport;
  /** 넣은 결과. 미리 본 것이면 out이 비어 있다 */
  report?: BatchReport;
  out: { name: string; blob: Blob }[];
  failure?: Failure;
  /** 마지막으로 한 할 일과, 마지막으로 미리 본 할 일 */
  done: string;
  seen: string;
}

/** 원문 하나 */
export interface WordRow {
  key: string;
  no: number;
  notes: MarkNote[];
  /** 자리마다의 표시의 뜻(쌓은 글이 다를 수 있다) */
  places: { file: WordFile; place: WordPlace }[];
}

/** 넣기의 고르기. tongue = 옮길 말 */
export interface WordOptions extends Omit<WordJob, 'pairs'> {
  tongue: Tongue;
}
export const FIRST: WordOptions = { tongue: 'en', how: 'replace', gap: ' ', limit: 0.8, font: '', locked: false };

export type WordEngine = Pick<EngineClient, 'words' | 'batch' | 'cancel' | 'shx'>;
export const pathOf = (f: WordFile): string => [f.file.folder, f.file.name].filter(Boolean).join('/');
export const refusedOf = (f: WordFile): Refusal | undefined => f.report?.refused ?? f.sheet?.refused;

/** 표를 들인 결과 */
export interface TakenTable {
  /** 옮긴 글을 받은 줄 */
  set: number;
  /** 비어 있어 넣지 않는 줄 */
  blank: number;
  /** 표시가 깨진 줄: 원문과 어긋난 표시 */
  broken: { no: number; source: string; marks: string[] }[];
  /** 번호는 있으나 원문이 바뀐 줄 */
  changed: { no: number; source: string; now: string }[];
  /** 같은 원문에 다른 번역이 둘 넘게 있는 줄 */
  clash: { source: string; texts: string[] }[];
  /** 도면에 없는 원문 */
  strange: number;
  /** 옮길 줄인데 표에 없는 것 */
  missing: number;
}

export class WordSet {
  files: WordFile[] = [];
  options: WordOptions = { ...FIRST };
  /** 원문의 열쇠 → 옮긴 글 */
  readonly words = new Map<string, string>();
  /** 사람이 옮길 줄로 넣거나 뺀 것 */
  readonly chosen = new Map<string, boolean>();
  doing: 'read' | 'look' | 'run' | null = null;
  todo = 0;
  finished = 0;
  onChange?: (f: WordFile | null) => void;
  onEnd?: (what: 'read' | 'look' | 'run', stopped: boolean) => void;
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
    this.onChange?.(null);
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

  /** 원문마다 한 줄, 처음 나온 차례 */
  rows(): WordRow[] {
    if (this.list) return this.list;
    const by = new Map<string, WordRow>();
    for (const file of this.files)
      for (const place of file.sheet?.places ?? []) {
        const key = wordKey(place.text);
        let r = by.get(key);
        if (!r) by.set(key, (r = { key, no: by.size + 1, notes: place.notes, places: [] }));
        r.places.push({ file, place });
      }
    return (this.list = [...by.values()]);
  }

  /** 옮길 줄인지: 사람이 고른 것, 아니면 옮긴 글이 있거나 옮길 글로 보이는 것 */
  isOn = (r: WordRow): boolean => this.chosen.get(r.key) ?? (!!this.words.get(r.key) || wantsWords(r.key, this.options.tongue));
  textOf = (r: WordRow): string => this.words.get(r.key) ?? '';
  brokenOf = (r: WordRow): string[] => ((t) => (t ? brokenMarks(r.key, t) : []))(this.textOf(r));

  /** 옮긴 글을 적는다. 빈 글이면 지운다 */
  set(r: WordRow, text: string): void {
    const t = tidy(text);
    if (t) this.words.set(r.key, t);
    else this.words.delete(r.key);
  }
  choose(rows: readonly WordRow[], on: boolean): void {
    for (const r of rows) this.chosen.set(r.key, on);
    this.onChange?.(null);
  }

  /** 넣을 짝들: 옮길 줄 가운데 글이 있고 표시가 온전한 것 */
  pairs(): [string, string][] {
    return this.rows().flatMap((r): [string, string][] => ((t) => (t && t !== r.key && this.isOn(r) && !brokenMarks(r.key, t).length ? [[r.key, t]] : []))(this.textOf(r)));
  }

  /** 용어집의 짝으로 빈 줄을 채운다. differs = 이미 적은 글과 용어집의 글이 다른 줄 */
  fill(pairs: readonly (readonly [string, string])[]): { filled: number; differs: { row: WordRow; book: string }[] } {
    const by = new Map(pairs.map(([a, b]) => [wordKey(a), tidy(b)]));
    const out = { filled: 0, differs: [] as { row: WordRow; book: string }[] };
    for (const r of this.rows()) {
      const to = by.get(r.key);
      if (!to) continue;
      const own = this.textOf(r);
      if (!own) {
        this.words.set(r.key, to);
        out.filled++;
      } else if (own !== to) out.differs.push({ row: r, book: to });
    }
    this.onChange?.(null);
    return out;
  }

  // --- 표 -----------------------------------------------------------------------

  table(tr: Word, markText: (n: MarkNote, i: number) => string): ExtractResult {
    return {
      columns: COLUMNS.map(tr),
      rows: this.rows().map((r) => [
        String(r.no),
        r.key,
        this.textOf(r),
        this.isOn(r) ? 'O' : 'X',
        r.notes.map(markText).join('\n'),
        String(r.places.length),
        [...new Set(r.places.map((p) => p.place.kind))].map((k) => tr(KIND_TEXT[k])).join(', '),
        [...new Set(r.places.map((p) => pathOf(p.file)))].join(', '),
      ]),
    };
  }

  /** 옮긴 표를 들인다. 머리글로 열을 찾고, 없으면 이 앱이 낸 차례로 본다. 이 표가 아니면 null */
  take(lines: readonly (readonly string[])[], tr: Word): TakenTable | null {
    const [head, ...body] = lines;
    if (!head) return null;
    const col = (i: number): number => ((k) => (k >= 0 ? k : -1))(head.findIndex((h) => [COLUMNS[i]!, tr(COLUMNS[i]!)].includes(h.trim())));
    const named = [col(1), col(2)].every((k) => k >= 0);
    const [no, source, target, on] = named ? [col(0), col(1), col(2), col(3)] : [0, 1, 2, 3];
    const by = new Map(this.rows().map((r) => [r.key, r]));
    const byNo = new Map(this.rows().map((r) => [String(r.no), r]));
    const out: TakenTable = { set: 0, blank: 0, broken: [], changed: [], clash: [], strange: 0, missing: 0 };
    const got = new Map<WordRow, Set<string>>();
    const flags = new Map<WordRow, string>();
    const bare = (s: string | undefined): string => ((t) => (/^'[=+\-@\t\r]/.test(t) ? t.slice(1) : t))(tidy(s ?? ''));
    const lost: { no: string; source: string; to: string }[] = [];
    for (const line of named ? body : lines) {
      const [key, to] = [wordKey(bare(line[source])), bare(line[target])];
      const r = by.get(key);
      if (!r) {
        if (key) lost.push({ no: (line[no] ?? '').trim(), source: key, to });
        continue;
      }
      const l = got.get(r) ?? new Set();
      got.set(r, l);
      if (to) l.add(to);
      if (on >= 0) flags.set(r, (line[on] ?? '').trim().toUpperCase());
    }
    if (!got.size) return null;
    for (const { no, source, to } of lost) {
      const r = byNo.get(no);
      // 그 번호의 원문이 따로 없으면, 원문이 바뀐 것이다
      if (r && !got.has(r)) {
        out.changed.push({ no: r.no, source, now: r.key });
        got.set(r, new Set());
        flags.delete(r);
      } else if (to) out.strange++;
    }
    const moved = new Set(out.changed.map((c) => c.no));
    for (const [r, texts] of got) {
      const flag = flags.get(r);
      // 옮기지 않을 줄(X)로 냈는데 글을 채워 왔으면 옮긴 것이다. 옮길 줄을 X로 바꿔 왔으면 뺀 것이다
      if (flag === 'X' || flag === 'O') this.chosen.set(r.key, flag === 'O' || (texts.size > 0 && !this.isOn(r)));
      if (moved.has(r.no)) continue;
      if (texts.size > 1) {
        out.clash.push({ source: r.key, texts: [...texts] });
        continue;
      }
      const [to] = texts;
      if (!to) {
        if (this.isOn(r)) out.blank++;
        continue;
      }
      this.words.set(r.key, to);
      const marks = brokenMarks(r.key, to);
      if (marks.length) out.broken.push({ no: r.no, source: r.key, marks });
      else out.set++;
    }
    out.missing = this.rows().filter((r) => !got.has(r) && this.isOn(r) && !this.textOf(r)).length;
    this.onChange?.(null);
    return out;
  }

  // --- 차례 ---------------------------------------------------------------------

  /** 도면 하나에 할 일. 그 도면에 있는 글만. 없으면 null */
  editsOf(f: WordFile, pairs = this.pairs()): DrawingEdits | null {
    const own = new Set((f.sheet?.places ?? []).map((p) => wordKey(p.text)));
    const list = pairs.filter(([a]) => own.has(a));
    if (!list.length) return null;
    const { tongue: _, ...rest } = this.options;
    return { attribs: [], finds: [], kinds: [], blocks: true, locked: this.options.locked, words: { pairs: list, ...rest } };
  }
  private readonly key = (f: WordFile, pairs?: [string, string][]): string => JSON.stringify(this.editsOf(f, pairs));
  /** 지금 할 일로 낸 것인지, 본 것인지 */
  fresh = (f: WordFile, pairs?: [string, string][]): boolean => f.state === 'done' && f.done === this.key(f, pairs);
  looked = (f: WordFile, pairs?: [string, string][]): boolean => !!f.report && (f.seen === this.key(f, pairs) || this.fresh(f, pairs));
  ready(pairs = this.pairs()): WordFile[] {
    return this.files.filter((f) => f.on && f.sheet && !f.sheet.refused && this.editsOf(f, pairs));
  }

  read(): Promise<void> {
    return this.each('read', this.files.filter((f) => !f.sheet && f.state !== 'failed'), async (f, data, live) => {
      const sheet = await this.engine.words(f.file.name, data, (_, p) => live() && this.at(f, p));
      if (live()) [f.sheet, f.state, this.list] = [sheet, 'read', null];
    });
  }

  /** 넣으면 어떻게 되는지만 본다. 파일은 쓰지 않는다 */
  look(): Promise<void> {
    const pairs = this.pairs();
    return this.each('look', this.ready(pairs).filter((f) => !this.looked(f, pairs)), async (f, data, live) => {
      const edits = this.editsOf(f, pairs)!;
      const { report } = await this.engine.batch(f.file.name, data, edits, null, (_, p) => live() && this.at(f, p));
      if (live()) [f.report, f.seen, f.out, f.done, f.state] = [report, JSON.stringify(edits), [], '', 'read'];
    });
  }

  run(): Promise<void> {
    const pairs = this.pairs();
    const list = this.ready(pairs);
    for (const f of this.files) if (!list.includes(f) || !this.fresh(f, pairs)) [f.out, f.report, f.failure, f.done, f.state] = [[], undefined, f.sheet ? undefined : f.failure, '', f.sheet ? 'read' : f.state];
    return this.each('run', list.filter((f) => f.state !== 'done'), async (f, data, live) => {
      const edits = this.editsOf(f, pairs)!;
      const got = await this.engine.batch(f.file.name, data, edits, 'same', (stage, p) => live() && this.at(f, stage === 'read' ? p * 0.3 : stage === 'compare' ? 0.4 + p * 0.5 : -1), true);
      if (!live()) return;
      [f.report, f.done, f.seen, f.state] = [got.report, JSON.stringify(edits), JSON.stringify(edits), 'done'];
      const type = got.report.source.format === 'dxf' ? 'application/dxf' : 'application/acad';
      f.out = got.data ? [{ name: f.file.name, blob: new Blob([got.data as BlobPart], { type }) }] : [];
    });
  }

  private at(f: WordFile, p: number): void {
    f.progress = p;
    this.onChange?.(f);
  }

  private async each(what: 'read' | 'look' | 'run', list: readonly WordFile[], work: (f: WordFile, data: ArrayBuffer, live: () => boolean) => Promise<void>): Promise<void> {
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
    if (!live()) return;
    this.doing = null;
    this.onChange?.(null);
    this.onEnd?.(what, false);
  }
}

// --- 글 ---------------------------------------------------------------------------

export const COLUMNS = ['번호', '원문', '옮긴 글', '옮김', '표시의 뜻', '곳의 수', '종류', '도면'];
export const KIND_TEXT: Readonly<Record<FindKind, string>> = { text: '문자', attrib: '속성', dim: '치수', table: '표', mleader: '다중 지시선' };
export const MARKS: Readonly<Record<MarkKind, string>> = { style: '서식이 다른 토막', stack: '쌓은 글', field: '필드', tab: '탭', measure: '잰 값', column: '단 나누기', under: '치수선 아래로', brace: '중괄호' };
export const HOWS: Readonly<Record<InsertHow, string>> = { replace: '원문을 옮긴 글로 바꾸기', below: '원문 아래에 덧붙이기', beside: '원문 옆에 넣기' };
export const TONGUES: Readonly<Record<Tongue, string>> = { en: '영어', ko: '한국어', ja: '일본어', zh: '중국어' };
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

/** 넣은 글과 넣지 않은 글의 표 */
export function lineSheet(files: readonly WordFile[], tr: Word, fill: (t: string, ...v: string[]) => string): ExtractResult {
  return {
    columns: ['도면', '배치', '종류', '원문', '옮긴 글', '결과', '살펴볼 것'].map(tr),
    rows: files.flatMap((f) => (f.report?.words ?? []).map((l) => [pathOf(f), l.inBlock ? `${tr('블록')} ${l.place}` : l.place || tr('모형'), tr(KIND_TEXT[l.kind]), l.before, l.after, tr(l.why ? '넣지 않음' : HOWS[l.how]), noticeText(l, tr, fill)])),
  };
}
