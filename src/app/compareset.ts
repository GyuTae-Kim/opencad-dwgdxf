/**
 * 여러 도면을 앞 판과 한꺼번에 견주는 차례(COMPARESET — 791차): 앞 묶음과 뒤 묶음을 이름으로 짝짓고(edit/compare/pairs.ts), 한 짝씩 워커에서 견주고, 결과를 표로
 * 묶는다. 화면(compareset-ui.ts) 없이 돈다. 파일 넣기와 멈추기는 여러 도면 바꾸기(batchrun.ts)와 같다
 *  - 한 번에 한 짝만 읽는다. 파일의 바이트는 차례가 왔을 때 읽는다
 *  - 이름으로 짝을 찾지 못한 도면이 두 묶음에 다 남으면, 비교를 시작할 때 그 도면들의 표제란에서 번호를 읽어 짝짓는다(797차)
 *  - 읽지 못한 도면은 어느 쪽의 것인지와 까닭을 적고 다음으로 간다. 멈추면 그때까지의 결과가 남고, 다시 시작하면 남은 것만 한다
 */
import type { DrawingDiff, SheetName } from '../edit/compare/diff';
import { type Guess, pairFiles, pairNumbers } from '../edit/compare/pairs';
import type { ChangeKind } from '../edit/compare/relate';
import type { RowFacts } from '../edit/compare/rows';
import type { TitleRow } from '../edit/batch/titles';
import type { ExtractResult } from '../edit/extract';
import type { DiffWhat, DrawingFile } from '../worker/protocol';
import { type Failure, convertFailure } from '../convert/rules';
import { type BatchFile, unread } from './batchrun';
import { ChangeWords, KINDS, type Word } from './changewords';
import { numbersOf } from './checkset';
import { type EngineClient, EngineError } from './engine';
import { nameOrder } from './nameorder';
import { type Behind, SeeThrough, readBehind, refsBehind } from './throughrefs';

export type PairSide = 'before' | 'after';
const SIDES = ['before', 'after'] as const;

export interface PairRow {
  readonly id: number;
  /** 없으면 새 도면 */
  readonly before: BatchFile | null;
  /** 없으면 지워진 도면 */
  readonly after: BatchFile | null;
  /** 짐작한 짝의 까닭이나, 손으로 고른 짝 */
  readonly how?: Guess | 'hand';
  state: 'new' | 'reading' | 'done' | 'failed';
  /** 진행 몫(0~1), 모르면 −1 */
  progress: number;
  diff?: DrawingDiff;
  failure?: Failure & { side?: PairSide };
  /** 모형의 테두리가 든 외부 참조들. 결과가 그것까지 보고 낸 것이다(800차) */
  frames?: Partial<Record<PairSide, NonNullable<ReturnType<typeof refsBehind>>>>;
}

/** 견줄 두 파일의 바이트. 틀이 든 참조가 있으면 함께 */
export async function pairBytes(r: PairRow): Promise<[DrawingFile, DrawingFile]> {
  const file = async (side: PairSide): Promise<DrawingFile> => ({ name: r[side]!.name, data: await r[side]!.arrayBuffer(), ...(r.frames?.[side] ? { refs: await readBehind(r.frames[side]) } : {}) });
  return [await file('before'), await file('after')];
}

/** 줄의 결과. moved = 통째로 옮겨지기만 했다 */
export type Outcome = 'changed' | 'moved' | 'same' | 'added' | 'gone' | 'failed' | 'new';
export const OUTCOMES: Readonly<Record<Outcome, string>> = { changed: '바뀜', moved: '옮겨지기만 함', same: '바뀜 없음', added: '새로 생긴 도면', gone: '지워진 도면', failed: '못 읽음', new: '아직 비교하지 않음' };

/** 갈래의 차례. 표의 열과 같다 */
export const KIND_ORDER = Object.keys(KINDS) as ChangeKind[];

const rowsOf = (d: DrawingDiff): RowFacts[] => d.spaces.flatMap((s) => s.rows);
/** 바뀐 곳의 수: 목록의 줄 하나가 한 곳이다. 새 배치와 지워진 배치도 한 곳씩 센다 */
export const placesIn = (d: DrawingDiff | undefined): number => (d ? rowsOf(d).length + d.added.length + d.removed.length + (d.sheets ? d.sheets.added.length + d.sheets.removed.length : 0) : 0);

const sheetText = (s: SheetName): string => [s.number, s.name].filter(Boolean).join(' ');
/** 공간의 이름: 배치, 모형, 모형에 든 도면 한 장이나 테두리 밖(797차) */
export const spaceText = (s: { name: string; sheet?: SheetName }, word: Word): string => (s.sheet ? (sheetText(s.sheet) ? word('도면 {0}').replace('{0}', () => sheetText(s.sheet!)) : word('테두리 밖')) : s.name ? `${word('배치')} ${s.name}` : word('모형'));

/** 갈래마다의 수. 한 곳은 대표 갈래 하나에만 들어 모두 더하면 바뀐 곳의 수에서 배치의 수를 뺀 것이다 */
export function kindCounts(d: DrawingDiff): Map<ChangeKind, number> {
  const n = new Map<ChangeKind, number>();
  for (const r of rowsOf(d)) n.set(r.kinds[0]!, (n.get(r.kinds[0]!) ?? 0) + 1);
  return new Map(KIND_ORDER.flatMap((k) => (n.has(k) ? [[k, n.get(k)!] as const] : [])));
}

export function outcomeOf(r: PairRow): Outcome {
  if (!r.before) return 'added';
  if (!r.after) return 'gone';
  if (r.state === 'failed') return 'failed';
  if (!r.diff) return 'new';
  return placesIn(r.diff) ? 'changed' : r.diff.spaces.some((s) => s.whole) ? 'moved' : 'same';
}

/** 바뀐 것이 많은 차례: 바뀜, 옮겨지기만 함, 못 읽음, 새로 생긴 도면, 지워진 도면, 바뀜 없음. 같으면 이름 */
const RANK: readonly Outcome[] = ['changed', 'moved', 'failed', 'added', 'gone', 'new', 'same'];
export function byChanges(x: PairRow, y: PairRow): number {
  return RANK.indexOf(outcomeOf(x)) - RANK.indexOf(outcomeOf(y)) || placesIn(y.diff) - placesIn(x.diff) || byName(x, y);
}
export const pathOf = (f: BatchFile | null): string => (f ? [f.folder, f.name].filter(Boolean).join('/') : '');
export const byName = (x: PairRow, y: PairRow): number => nameOrder(pathOf(x.after ?? x.before), pathOf(y.after ?? y.before)) || x.id - y.id;

export type CompareEngine = Pick<EngineClient, 'diff' | 'cancel' | 'titles'>;

export class CompareSet {
  readonly files: Record<PairSide, BatchFile[]> = { before: [], after: [] };
  rows: PairRow[] = [];
  running = false;
  /** 도는 일이 볼 것(짝과, 번호를 읽을 도면)의 수와 끝낸 수 */
  todo = 0;
  finished = 0;
  /** 이번에 견준 짝의 수. 번호를 읽느라 끝낸 수와 다르다 */
  compared = 0;
  /** 화면이 바뀐 줄을 다시 그린다. null이면 모두 */
  onChange?: (row: PairRow | null) => void;
  onEnd?: (stopped: boolean) => void;
  private serial = 0;
  /** 멈춘 횟수. 돌던 일은 시작 때의 값과 다르면 결과를 버린다 */
  private stops = 0;
  /** 손으로 고른 짝: 뒤 도면 → 앞 도면(없으면 null) */
  private readonly hand = new Map<BatchFile, BatchFile | null>();
  /** 결과를 낸 설정 */
  what: DiffWhat = { props: 0 };

  constructor(readonly engine: CompareEngine) {
    this.through = new SeeThrough(engine);
  }

  add(side: PairSide, files: readonly BatchFile[]): void {
    for (const f of files) this.files[side].push(f);
    this.pair();
  }

  clear(side: PairSide): void {
    this.stop();
    this.files[side].length = 0;
    this.hand.clear();
    this.titles.clear();
    this.looked.clear();
    this.pair();
  }

  /** 뒤 도면의 짝을 손으로 고른다. 그 앞 도면을 쓰던 줄은 짝을 잃는다 */
  choose(after: BatchFile, before: BatchFile | null): void {
    for (const [a, b] of this.hand) if (b && b === before) this.hand.delete(a);
    // 짐작이 다른 줄에 도로 옮겨 붙지 않게, 지금의 짝을 모두 그대로 둔다
    for (const r of this.rows) if (r.after && r.after !== after && !this.hand.has(r.after)) this.kept.set(r.after, r);
    this.hand.set(after, before);
    this.pair();
    this.kept.clear();
  }
  private readonly kept = new Map<BatchFile, PairRow>();
  /** 표제란에서 읽은 줄들. 읽지 못했으면 빈 목록 */
  private readonly titles = new Map<BatchFile, TitleRow[]>();

  /** 이름으로 짝을 찾지 못해 번호를 읽어 볼 도면들. 한쪽에만 남았으면 읽어도 짝이 없다. 손으로 짝이 없다고 한 것은 뺀다 */
  unnamed(): BatchFile[] {
    const lone = this.rows.filter((r) => !r.before !== !r.after && r.how !== 'hand');
    return lone.some((r) => r.before) && lone.some((r) => r.after) ? lone.map((r) => (r.before ?? r.after)!).filter((f) => !this.titles.has(f)) : [];
  }

  /** 짝을 다시 짓는다. 두 파일이 그대로인 줄은 결과도 그대로다 */
  private pair(): void {
    const { before, after } = this.files;
    const taken = new Set([...this.hand.values()].filter((b) => b !== null));
    const made: Pick<PairRow, 'before' | 'after' | 'how'>[] = [...this.hand].map(([a, b]) => ({ before: b, after: a, how: 'hand' }));
    for (const [a, r] of this.kept) {
      const b = r.before && !taken.has(r.before) ? r.before : null;
      if (b) taken.add(b);
      made.push({ before: b, after: a, ...(b && r.how ? { how: r.how } : {}) });
    }
    const [olds, news] = [before.filter((b) => !taken.has(b)), after.filter((a) => !this.hand.has(a) && !this.kept.has(a))];
    for (const p of pairFiles(olds, news)) made.push({ before: olds[p.before] ?? null, after: news[p.after] ?? null, ...(p.guess ? { how: p.guess } : {}) });
    const lone = { before: made.filter((m) => !m.after && m.how !== 'hand'), after: made.filter((m) => !m.before && m.how !== 'hand') };
    // 표제란의 어느 칸이 번호인지는 읽은 도면들을 함께 보고 정한다
    const numbers = numbersOf([...lone.before.map((m) => m.before!), ...lone.after.map((m) => m.after!)].map((f) => this.titles.get(f) ?? []));
    for (const [b, a] of pairNumbers(numbers.slice(0, lone.before.length), numbers.slice(lone.before.length))) {
      made.splice(made.indexOf(lone.before[b]!), 1);
      made[made.indexOf(lone.after[a]!)] = { before: lone.before[b]!.before, after: lone.after[a]!.after, how: 'number' };
    }
    const had = new Map(this.rows.map((r) => [r.after ?? r.before, r]));
    this.rows = made.map((m): PairRow => {
      const r = had.get(m.after ?? m.before);
      return r && r.before === m.before && r.after === m.after ? { ...r, ...m, ...(m.how ? {} : { how: undefined }) } : { ...m, id: ++this.serial, state: 'new', progress: 0 };
    });
    this.rows.sort(byName);
    this.onChange?.(null);
  }

  /** 읽어 둔, 도면마다의 참조들. 표제란을 읽지 못했으면 없다 */
  private readonly looked = new Map<BatchFile, Pick<Behind, 'links' | 'veiled'>>();
  private readonly through: SeeThrough;
  private async look(f: BatchFile): Promise<{ rows: TitleRow[] }> {
    try {
      const t = await this.engine.titles(f.name, await f.arrayBuffer());
      this.looked.set(f, { links: t.links, veiled: t.veiled });
      return t;
    } catch {
      return { rows: [] };
    }
  }
  /** 두 도면의 틀이 든 참조들. 참조 안의 참조까지 본다. 넣은 것이 없으면 null */
  private async framesOf(r: PairRow, behind: NonNullable<DrawingDiff['behind']>, live: () => boolean): Promise<NonNullable<PairRow['frames']> | null> {
    const out: NonNullable<PairRow['frames']> = {};
    for (const side of SIDES) {
      const own: Behind = { file: r[side]!, ...behind[side] };
      const all = (): Behind[] => [own, ...this.files[side].flatMap((file) => (file === own.file ? [] : [{ file, links: this.looked.get(file)?.links }]))];
      for (let refs = refsBehind(own, all()); refs; refs = refsBehind(own, all())) {
        out[side] = refs;
        const next = refs.files.find((f) => !this.looked.has(f));
        if (!next || !live()) break;
        await this.look(next);
        // 읽지 못한 참조도 한 번만 본다
        if (!this.looked.has(next)) this.looked.set(next, {});
      }
    }
    return out.before || out.after ? out : null;
  }

  stop(): void {
    if (!this.running) return;
    this.stops++;
    this.engine.cancel();
    this.running = false;
    for (const r of this.rows) if (r.state === 'reading') r.state = 'new';
    this.onChange?.(null);
    this.onEnd?.(true);
  }

  /** 다른 설정으로 낸 결과가 있는지 */
  stale = (what: DiffWhat): boolean => (what.props !== this.what.props || !!what.hatch !== !!this.what.hatch) && this.rows.some((r) => r.state === 'done');

  /** 견준다. what = 이 브라우저의 COMPAREPROPS와 해치. 같은 설정으로 이어 하면 끝낸 것은 두고, 못 읽은 것은 다시 해 본다 */
  async run(what: DiffWhat): Promise<void> {
    if (this.running) return;
    if (this.stale(what)) for (const r of this.rows) [r.state, r.diff, r.failure] = ['new', undefined, undefined];
    this.what = what;
    const undone = (): PairRow[] => this.rows.filter((r) => r.before && r.after && r.state !== 'done');
    const loose = this.unnamed();
    if (!undone().length && !loose.length) return;
    const mine = this.stops;
    const live = (): boolean => mine === this.stops;
    [this.running, this.todo, this.finished, this.compared] = [true, undone().length + loose.length, 0, 0];
    this.onChange?.(null);
    for (const f of loose) {
      const r = this.rows.find((x) => (x.before ?? x.after) === f)!;
      [r.state, r.progress] = ['reading', -1];
      this.onChange?.(r);
      // 읽지 못한 도면은 번호가 없는 것이다: 새 도면이나 지워진 도면으로 남는다
      const got = await this.look(f);
      if (!live()) return;
      this.titles.set(f, got.rows);
      r.state = 'new';
      this.finished++;
      this.onChange?.(r);
    }
    // 틀이 참조에 든 도면은 그쪽 묶음에 넣은 참조와 함께 다시 읽는다(800차)
    for (const side of SIDES) await this.through.all(this.files[side].flatMap((file) => ((t) => (t && this.titles.has(file) ? [{ file, ...t }] : [{ file }]))(this.looked.get(file))), live, (x) => this.titles.get(x.file) ?? [], (got, x) => void this.titles.set(x.file, got));
    if (!live()) return;
    if (loose.length) this.pair();
    const rows = undone();
    this.todo = this.finished + rows.length;
    for (const r of rows) {
      [r.state, r.progress, r.failure] = ['reading', -1, undefined];
      this.onChange?.(r);
      let side: PairSide | undefined = 'before';
      try {
        const old = await r.before!.arrayBuffer();
        side = 'after';
        const now = await r.after!.arrayBuffer();
        if (!live()) return;
        side = undefined;
        const step = (stage: string, f: number): void => {
          if (!live()) return;
          side = stage === 'before' || stage === 'after' ? stage : undefined;
          r.progress = stage === 'before' ? f * 0.45 : stage === 'after' ? 0.45 + f * 0.45 : -1;
          this.onChange?.(r);
        };
        r.frames = undefined;
        let diff = await this.engine.diff({ name: r.before!.name, data: old }, { name: r.after!.name, data: now }, what, step);
        if (!live()) return;
        // 모형의 테두리가 참조에 있을 수 있다: 그쪽 묶음에 넣은 참조면 함께 주고 다시 견준다(800차)
        const frames = diff.behind && (await this.framesOf(r, diff.behind, live));
        if (!live()) return;
        if (frames) {
          const again = await pairBytes({ ...r, frames }).then(([a, b]) => (live() ? this.engine.diff(a, b, what, step) : null)).catch(() => null);
          if (!live()) return;
          if (again?.sheets) [diff, r.frames] = [again, frames];
        }
        [r.diff, r.state] = [diff, 'done'];
      } catch (e) {
        if (!live()) return;
        const why = e instanceof EngineError ? convertFailure(e.code, e.message) : unread(e, (side === 'before' ? r.before : r.after)!.size);
        [r.state, r.failure] = ['failed', { ...why, ...(side ? { side } : {}) }];
      }
      this.finished++;
      this.compared++;
      this.onChange?.(r);
    }
    this.running = false;
    this.onChange?.(null);
    this.onEnd?.(false);
  }
}

// --- 글과 표 --------------------------------------------------------------------

/** 통째로 옮겨졌으면 얼마나: 「통째로 옮겨짐 ↗ 1236.93 (X 1200 · Y 300)」 */
export function wholeText(s: DrawingDiff['spaces'][number], w: ChangeWords): string {
  if (!s.whole) return '';
  const { motion, stay } = s.whole;
  const far = w.motion(motion, true);
  return [`${s.name || s.sheet ? `${spaceText(s, w.word)}: ` : ''}${w.word('통째로 옮겨짐')} ${far}`, ...(stay ? [w.fill('제자리에 남은 것 {0}개', String(stay))] : [])].join(' · ');
}

/** 결과에 덧붙이는 말: 통째로 옮긴 만큼, 새 배치와 지워진 배치, 견주지 않은 것 */
export function notesOf(d: DrawingDiff, w: ChangeWords): string[] {
  if (d.same) return [w.word('두 파일이 똑같음')];
  const { sheets } = d;
  const changed = d.spaces.filter((s) => s.sheet && sheetText(s.sheet) && s.rows.length);
  return [
    ...(sheets ? [w.fill('모형에 든 도면을 테두리마다 비교함: {0}장 가운데 {1}장 바뀜', String(sheets.pairs), String(changed.length)) + (changed.length ? ` (${changed.map((s) => sheetText(s.sheet!)).join(', ')})` : '')] : []),
    ...(sheets?.added.length ? [`${w.word('새 도면')}: ${sheets.added.map((s) => sheetText(s) || '?').join(', ')}`] : []),
    ...(sheets?.removed.length ? [`${w.word('지워진 도면')}: ${sheets.removed.map((s) => sheetText(s) || '?').join(', ')}`] : []),
    ...d.spaces.map((s) => wholeText(s, w)).filter(Boolean),
    ...(d.added.length ? [`${w.word('새 배치')}: ${d.added.join(', ')}`] : []),
    ...(d.removed.length ? [`${w.word('지워진 배치')}: ${d.removed.join(', ')}`] : []),
    ...(d.unseen ? [w.word('비교하지 않은 해치나 특성은 다름')] : []),
    ...(d.hidden ? [w.fill('끄거나 동결한 도면층의 객체 {0}개는 비교하지 않음', String(d.hidden))] : []),
  ];
}

export const wordsFor = (d: DrawingDiff | undefined, word?: Word): ChangeWords => ((w) => (word ? w.on(word) : w))(new ChangeWords(d?.units ?? { lunits: 2, luprec: 4, aunits: 0, auprec: 0, insunits: 0, angbase: 0, angdir: 0, measurement: 1 }));

const HOW: Readonly<Record<NonNullable<PairRow['how']>, string>> = { stem: '판 표시를 뗀 이름이 같아 짐작함', many: '이름이 비슷한 것이 여럿이라 가장 나중 판으로 짐작함', place: '이름이 같은 것이 여럿이라 폴더로 짐작함', number: '이름은 다르지만 표제란의 도면 번호가 같아 짐작함', hand: '직접 고름' };
export const howText = (r: PairRow): string => (r.how ? HOW[r.how] : '');

/** 도면마다 한 줄인 표 */
export function pairSheet(rows: readonly PairRow[], tr: Word): ExtractResult {
  const columns = ['뒤 도면', '앞 도면', '짝', '결과', '까닭', '바뀐 곳 수', ...KIND_ORDER.map((k) => KINDS[k]), '배치에서 바뀐 곳', '비고'].map(tr);
  return {
    columns,
    rows: rows.map((r) => {
      const { diff, failure } = r;
      const n = diff && kindCounts(diff);
      return [
        pathOf(r.after),
        pathOf(r.before),
        r.before && r.after ? tr(howText(r) || '이름이 같음') : '',
        tr(OUTCOMES[outcomeOf(r)]),
        failure ? [...(failure.side ? [`${tr(failure.side === 'before' ? '앞 도면' : '뒤 도면')}:`] : []), tr(failure.info.message), tr(failure.info.hint)].join(' ') + (failure.detail ? ` (${failure.detail})` : '') : '',
        diff ? String(placesIn(diff)) : '',
        ...KIND_ORDER.map((k) => (n ? String(n.get(k) ?? 0) : '')),
        diff ? String(diff.spaces.reduce((m, s) => m + (s.name ? s.rows.length : 0), 0) + diff.added.length + diff.removed.length) : '',
        diff ? notesOf(diff, wordsFor(diff)).join(' / ') : '',
      ];
    }),
  };
}

/** 바뀐 곳마다 한 줄인 표 */
export function placeSheet(rows: readonly PairRow[], tr: Word): ExtractResult {
  return {
    columns: ['뒤 도면', '앞 도면', '배치', '바뀐 것', '객체', '내용', '도면층'].map(tr),
    rows: rows.flatMap((r) => {
      if (!r.diff) return [];
      const w = wordsFor(r.diff);
      return r.diff.spaces.flatMap((s) =>
        s.rows.map((x) => {
          const { kind, name } = w.title(x);
          return [pathOf(r.after), pathOf(r.before), s.sheet ? spaceText(s, tr) : s.name || tr('모형'), kind, name, x.details.length ? w.about(x) : '', x.layer];
        }),
      );
    }),
  };
}
