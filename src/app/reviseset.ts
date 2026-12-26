/**
 * 여러 도면에 한꺼번에 개정을 표시하는 차례(REVISIONSET — 806차): 여러 도면 비교(compareset.ts)의 짝마다 뒤 도면에 구름과 번호를 달고, 개정 표에 줄을 넣어 새 파일로 낸다. 화면(reviseset-ui.ts) 없이
 * 돈다. 셈은 edit/revise이고 워커가 한다. 처음 파일은 바꾸지 않는다
 *  - 한 번에 한 짝만 읽는다. 하나가 실패해도 나머지를 하고, 멈추면 그때까지 낸 것이 남는다. 같은 할 일로 다시 하면 낸 것은 둔다
 *  - 넣은 파일 가운데 그 도면이 부르는 외부 참조가 있으면 함께 읽어, 참조 안에서 바뀐 것도 두른다
 */
import type { ExtractResult } from '../edit/extract';
import type { NeedRef } from '../edit/batch/pack';
import type { RevisePicture } from '../edit/revise/picture';
import { FIRST_JOB, NAMED, PASTS, type ReviseJob, type ReviseReport, SKIPS, type Skip, WHERES } from '../edit/revise/job';
import type { DrawingFile, PackFiles } from '../worker/protocol';
import { type Failure, convertFailure } from '../convert/rules';
import { type BatchFile, unread } from './batchrun';
import { type CompareSet, type PairRow, type PairSide, byName, pathOf } from './compareset';
import { type EngineClient, EngineError } from './engine';
import { uiText } from './i18n-text';
import { chainOf, findFile, readBehind } from './throughrefs';

export interface ReviseRow {
  readonly id: number;
  readonly before: BatchFile;
  readonly after: BatchFile;
  on: boolean;
  /** 이 도면만의 내용. null이면 모두의 것 */
  text: string | null;
  /** 뺀 구름과 합친 구름들 */
  drop: string[];
  merge: string[][];
  state: 'new' | 'working' | 'looked' | 'done' | 'failed';
  progress: number;
  report?: ReviseReport;
  /** 그 결과를 낸 할 일 */
  key: string;
  /** 구름의 자리와 차례를 정하는 할 일, 그리고 그때 받은 그림(808차). 구름을 빼는 것은 자리를 바꾸지 않는다 */
  spots: string;
  sight: { spots: string; list: RevisePicture[] } | null;
  out: { name: string; blob: Blob }[];
  failure?: Failure & { side?: PairSide };
}
type Engine = Pick<EngineClient, 'revise' | 'needs' | 'cancel'>;

/** 간직한 고르기를 읽는다. 꼴이 다른 것은 처음 값으로 */
export function keptJob(v: unknown): ReviseJob {
  const o = (typeof v === 'object' && v && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const num = (k: 'gather' | 'margin' | 'arc' | 'size' | 'denom', least: number): number => (typeof o[k] === 'number' && Number.isFinite(o[k]) && (o[k] as number) >= least ? (o[k] as number) : FIRST_JOB[k]);
  const yes = (k: 'clouds' | 'tags' | 'pastTags' | 'row' | 'roll' | 'title' | 'locked'): boolean => (typeof o[k] === 'boolean' ? (o[k] as boolean) : FIRST_JOB[k]);
  return {
    ...FIRST_JOB,
    by: typeof o.by === 'string' ? o.by : '',
    block: typeof o.block === 'string' ? o.block : '',
    gather: num('gather', 0), margin: num('margin', 0), arc: num('arc', 0.5), size: num('size', 0.5), denom: num('denom', 0),
    clouds: yes('clouds'), tags: yes('tags'), pastTags: yes('pastTags'), row: yes('row'), roll: yes('roll'), title: yes('title'), locked: yes('locked'),
    where: WHERES.find((x) => x === o.where) ?? 'auto',
    past: PASTS.find((x) => x === o.past) ?? 'keep',
    also: Array.isArray(o.also) ? SKIPS.filter((x) => (o.also as unknown[]).includes(x)) : [],
  };
}

export class ReviseSet {
  rows: ReviseRow[] = [];
  job: ReviseJob = { ...FIRST_JOB };
  doing: 'look' | 'run' | 'see' | null = null;
  todo = 0;
  finished = 0;
  onChange?: (r: ReviseRow | null) => void;
  onEnd?: (what: 'look' | 'run' | 'see', stopped: boolean) => void;
  private stops = 0;

  constructor(
    readonly pairs: CompareSet,
    private readonly engine: Engine,
  ) {}

  /** 비교 창의 짝에 맞춘다. 두 파일이 그대로인 줄은 결과도 그대로다 */
  sync(): void {
    const had = new Map(this.rows.map((r) => [r.after, r]));
    this.rows = this.pairs.rows
      .filter((p): p is PairRow & { before: BatchFile; after: BatchFile } => !!p.before && !!p.after)
      .sort(byName)
      .map((p) => ((r) => (r?.before === p.before ? r : { id: p.id, before: p.before, after: p.after, on: true, text: null, drop: [], merge: [], state: 'new' as const, progress: 0, key: '', spots: '', sight: null, out: [] }))(had.get(p.after)));
  }
  jobOf = (r: ReviseRow): ReviseJob => ({ ...this.job, text: r.text ?? this.job.text, drop: r.drop, merge: r.merge });
  private keyOf = (r: ReviseRow): string => JSON.stringify(this.jobOf(r));
  private spotsOf = (r: ReviseRow): string => (({ gather, margin, arc, size, where, denom, also, merge }) => JSON.stringify([gather, margin, arc, size, where, denom, also, merge]))(this.jobOf(r));
  /** 지금 할 일로 두를 자리의 그림. 없거나 구름의 자리가 달라졌으면 null */
  pictures = (r: ReviseRow): RevisePicture[] | null => ((now) => (r.sight?.spots === now && r.spots === now ? r.sight.list : null))(this.spotsOf(r));
  /** 결과가 지금 할 일의 것인지 */
  fresh = (r: ReviseRow): boolean => !!r.key && r.key === this.keyOf(r);
  /** 구름의 차례가 달라지는 것을 바꿨다: 뺀 것과 합친 것은 다른 구름을 가리키게 된다. 버린 도면의 수 */
  set(to: Partial<ReviseJob>): number {
    const moved = (['gather', 'margin', 'arc', 'size', 'where', 'denom', 'also'] as const).some((k) => k in to && JSON.stringify(to[k]) !== JSON.stringify(this.job[k]));
    Object.assign(this.job, to);
    let n = 0;
    if (moved)
      for (const r of this.rows)
        if (r.drop.length || r.merge.length) {
          [r.drop, r.merge] = [[], []];
          n++;
        }
    this.onChange?.(null);
    return n;
  }
  /** 구름을 두르거나 뺀다 */
  toggle(r: ReviseRow, id: string, on: boolean): void {
    r.drop = on ? r.drop.filter((x) => x !== id) : [...r.drop.filter((x) => x !== id), id];
    this.onChange?.(r);
  }
  /** 두 구름을 합치거나, 합친 것을 모두 푼다. 합치면 차례가 달라져 다시 보아야 한다 */
  join(r: ReviseRow, ids: string[] | null): void {
    if (!ids) r.merge = [];
    else {
      const own = r.merge.find((l) => l.some((x) => ids.includes(x)));
      if (own) for (const x of ids) own.includes(x) || own.push(x);
      else r.merge.push(ids);
      r.merge = [...r.merge];
    }
    r.drop = [];
    this.onChange?.(r);
  }

  stop(): void {
    const what = this.doing;
    if (!what) return;
    this.stops++;
    this.engine.cancel();
    this.doing = null;
    for (const r of this.rows) if (r.state === 'working') r.state = r.report ? 'looked' : 'new';
    this.onChange?.(null);
    this.onEnd?.(what, true);
  }

  look = (): Promise<void> => this.each('look', this.rows.filter((r) => r.on && !(r.report && this.fresh(r))));
  /** 그 도면의 두를 자리를 그림과 함께 다시 본다. 낸 파일은 그대로 둔다 */
  see = (r: ReviseRow): Promise<void> => this.each('see', [r]);
  run = (): Promise<void> => this.each('run', this.rows.filter((r) => r.on && !(r.state === 'done' && this.fresh(r))));

  /** 파일마다의 참조들 */
  private readonly refs = new WeakMap<BatchFile, NeedRef[]>();
  /** 그 도면이 부르는 것 가운데 같은 묶음에 넣은 것들을 끝까지. 없으면 null */
  private async behind(side: PairSide, first: BatchFile, own: NeedRef[], live: () => boolean): Promise<PackFiles | null> {
    const all = this.pairs.files[side];
    this.refs.set(first, own);
    const to = (x: BatchFile): { key: string; hit: BatchFile | null }[] => (this.refs.get(x) ?? []).map(({ key, path }) => ({ key, hit: findFile(x, path, all, (o) => o).hit }));
    for (const queue = [first], seen = new Set(queue); queue.length; ) {
      const x = queue.shift()!;
      if (!this.refs.has(x)) {
        this.refs.set(x, await x.arrayBuffer().then((data) => this.engine.needs(x.name, data)).then((n) => n.refs, () => []));
        if (!live()) return null;
      }
      for (const { hit } of to(x)) if (hit && !seen.has(hit)) (seen.add(hit), queue.push(hit));
    }
    const chain = chainOf(first, to);
    return chain.files.length ? readBehind(chain) : null;
  }

  private async each(what: 'look' | 'run' | 'see', list: readonly ReviseRow[]): Promise<void> {
    if (this.doing || !list.length) return;
    const mine = this.stops;
    const live = (): boolean => mine === this.stops;
    [this.doing, this.todo, this.finished] = [what, list.length, 0];
    this.onChange?.(null);
    const names = Object.fromEntries(NAMED.map((k) => [k, uiText(k)]));
    for (const r of list) {
      if (!live()) return;
      [r.state, r.progress, r.failure] = ['working', -1, undefined];
      this.onChange?.(r);
      let side: PairSide | undefined = 'before';
      const key = this.keyOf(r);
      const job = this.jobOf(r);
      const spots = this.spotsOf(r);
      const step = (stage: string, f: number): void => {
        if (!live()) return;
        side = stage === 'before' || stage === 'after' ? stage : undefined;
        r.progress = stage === 'before' ? f * 0.3 : stage === 'after' ? 0.3 + f * 0.3 : stage === 'compare' ? 0.6 + f * 0.4 : -1;
        this.onChange?.(r);
      };
      const files = async (refs?: Partial<Record<PairSide, PackFiles | null>>): Promise<[DrawingFile, DrawingFile]> => {
        const one = async (s: PairSide): Promise<DrawingFile> => ((side = s), { name: r[s].name, data: await r[s].arrayBuffer(), ...(refs?.[s] ? { refs: refs[s]! } : {}) });
        const out: [DrawingFile, DrawingFile] = [await one('before'), await one('after')];
        side = undefined;
        return out;
      };
      try {
        const ask = async (dry: boolean, refs?: Parameters<typeof files>[0]): ReturnType<Engine['revise']> => this.engine.revise(...(await files(refs)), job, names, dry, step, what === 'see');
        // 참조가 있는지는 읽어 보아야 안다: 참조가 있는 도면만 두 번 읽는다
        let got = await ask(what !== 'run');
        if (!live()) return;
        const { links } = got.report;
        if (links) {
          const refs = { before: await this.behind('before', r.before, links.before, live), after: await this.behind('after', r.after, links.after, live) };
          if (!live()) return;
          if (refs.before || refs.after) got = await ask(what !== 'run', refs);
          if (!live()) return;
        }
        const { pictures, ...told } = got.report;
        if (pictures) r.sight = { spots, list: pictures };
        // 그림만 물었고 낸 파일이 지금 할 일의 것이면 그 결과를 둔다
        const held = what === 'see' && r.out.length > 0 && r.key === key;
        if (!held) [r.report, r.key, r.spots] = [told, key, spots];
        if (!held) r.out = got.data ? [{ name: r.after.name, blob: new Blob([got.data as BlobPart], { type: got.report.source.format === 'dxf' ? 'application/dxf' : 'application/acad' }) }] : [];
        r.state = what === 'run' || held ? 'done' : 'looked';
      } catch (e) {
        if (!live()) return;
        const why = e instanceof EngineError ? convertFailure(e.code, e.message) : unread(e, (side === 'before' ? r.before : r.after).size);
        [r.state, r.out, r.report, r.failure] = ['failed', [], undefined, { ...why, ...(side ? { side } : {}) }];
      }
      this.finished++;
      this.onChange?.(r);
    }
    this.doing = null;
    this.onChange?.(null);
    this.onEnd?.(what, false);
  }
}

// --- 글 ---------------------------------------------------------------------------------

export const SKIP_TEXT: Readonly<Record<Skip, string>> = { dim: '값이 그대로인 치수', layer: '도면층만 바뀐 것', prop: '색 · 선종류 같은 특성만 바뀐 것', order: '그리기 차례만 바뀐 것', hatch: '해치만 바뀐 것', title: '표제란과 개정 표', mark: '구름과 번호' };
type Fill = (text: string, ...v: string[]) => string;

/** 도면 하나의 결과를 말로. 앞의 것이 먼저다. bad = 살펴볼 것 */
export function tellOf({ report }: ReviseRow, word: (ko: string) => string, fill: Fill): { text: string; bad?: true }[] {
  if (!report) return [];
  const { clouds, skipped, unseen, tables, titles, past } = report;
  const out: { text: string; bad?: true }[] = [];
  const place = (s: string): string => (s ? `${s}: ` : '');
  if (report.same) return [{ text: word('두 파일이 똑같음') }];
  if (report.whole) out.push({ text: word('통째로 옮겨진 도면이라, 옮긴 뒤에 더 바뀐 것만 둘렀습니다.') });
  if (!clouds.length && !report.refused) out.push({ text: word('두를 것이 없습니다.') });
  const left = SKIPS.flatMap((k) => (skipped[k] ? [`${word(SKIP_TEXT[k])} ${skipped[k]}`] : []));
  if (left.length) out.push({ text: `${word('두르지 않은 것')}: ${left.join(', ')}` });
  if (unseen) out.push({ text: fill(report.bare ? '어느 배치에도 보이지 않는 바뀐 곳 {0}개는 두르지 않았습니다.' : '어느 배치에도 보이지 않는 바뀐 곳 {0}개는 모형에 둘렀습니다.', String(unseen)), bad: true });
  for (const t of tables) {
    const at = place(t.place);
    if (t.why === 'still') out.push({ text: `${at}${word('바뀐 것이 없는 도면이라 개정 표에 줄을 넣지 않았습니다.')}` });
    else if (t.why) out.push({ text: `${at}${word(t.why === 'full' ? '개정 표가 꽉 차 줄을 넣지 못했습니다. 「꽉 찬 표에서 가장 오래된 줄 밀어내기」를 고르면 넣습니다.' : t.why === 'locked' ? '개정 표가 잠긴 도면층에 있어 줄을 넣지 못했습니다.' : '개정 표의 칸이 필드라 줄을 넣지 못했습니다.')}`, bad: true });
    else out.push({ text: `${at}${fill(t.how === 'same' ? '개정 표의 {0}번 줄을 고쳤습니다({1}).' : t.how === 'roll' ? '가장 오래된 줄을 밀어내고 개정 표에 {0}번 줄을 넣었습니다({1}).' : t.how === 'grow' ? '개정 표를 한 줄 늘려 {0}번 줄을 넣었습니다({1}).' : '개정 표에 {0}번 줄을 넣었습니다({1}).', t.no, t.date)}` });
    if (t.lost.length && !t.why) out.push({ text: `${at}${word('개정 표에 칸이 없어 적지 못한 것')}: ${t.lost.map((c) => word({ no: '개정 번호', date: '날짜', text: '내용', by: '그린 사람' }[c])).join(', ')}` });
    if (t.bare) out.push({ text: `${at}${word('내용이 비어 있습니다.')}`, bad: true });
    if (t.long) out.push({ text: `${at}${word('내용이 개정 표의 칸보다 깁니다.')}`, bad: true });
  }
  if (!tables.length && clouds.length) out.push({ text: word(report.behind ? '개정 표가 외부 참조에 있을 수 있어 줄을 넣지 않았습니다.' : '개정 표를 알아보지 못해 줄을 넣지 않았습니다.'), bad: true });
  for (const t of titles) out.push({ text: `${place(t.place)}${fill('표제란의 개정 {0} → {1}', t.before || '-', t.after)}` });
  if (past.clouds || past.tags) out.push({ text: fill('앞 개정의 구름 {0}개와 번호 {1}개를 고른 대로 바꿨습니다.', String(past.clouds), String(past.tags)) });
  if (past.held) out.push({ text: fill('앞 개정의 것 {0}개는 잠긴 도면층에 있어 그대로 두었습니다.', String(past.held)), bad: true });
  return out;
}
/** 줄의 결과를 한마디로 */
export function stateText(r: ReviseRow, word: (ko: string) => string, fill: Fill): string {
  if (r.state === 'working') return word('읽는 중…');
  if (r.state === 'failed') return word(r.failure?.side === 'before' ? '앞 도면을 읽지 못함' : r.failure?.side === 'after' ? '뒤 도면을 읽지 못함' : '못 함');
  const { report } = r;
  if (!report) return '';
  if (report.refused) return word('내지 않음');
  const on = report.clouds.filter((c) => !c.dropped).length;
  const nos = [...new Set(report.tables.filter((t) => !t.why).map((t) => t.no))];
  return [report.clouds.length ? fill('구름 {0}', String(on)) : word(report.same ? '두 파일이 똑같음' : '두를 것이 없음'), ...(nos.length ? [fill('개정 {0}', nos.join(', '))] : []), ...(r.state === 'done' && r.out.length ? [word('완료')] : [])].join(' · ');
}

/** 도면마다 한 줄인 결과 */
export function reviseSheet(rows: readonly ReviseRow[], word: (ko: string) => string, fill: Fill, why: (r: ReviseRow) => string[]): ExtractResult {
  return {
    columns: ['뒤 도면', '앞 도면', '결과', '개정 번호', '날짜', '내용', '구름 수', '비고'].map(word),
    rows: rows.filter((r) => r.on).map((r) => {
      const t = r.report?.tables.find((x) => !x.why);
      return [pathOf(r.after), pathOf(r.before), stateText(r, word, fill), t?.no ?? '', t?.date ?? '', r.text ?? '', r.report ? String(r.report.clouds.filter((c) => !c.dropped).length) : '', [...why(r), ...tellOf(r, word, fill).map((x) => x.text)].join(' ')];
    }),
  };
}
