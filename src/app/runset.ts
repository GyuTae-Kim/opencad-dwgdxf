/**
 * 여러 도면의 배관 · 배선을 한 표로(RUNQTY — 806차): 지금 도면의 판(runqty.ts)에 다른 도면 파일과 열린 도면을 더하면, 도면마다 같은 셈으로 읽고 계통 · 항목 · 규격이 같은 줄끼리 모아 도면마다의
 * 수량과 합계를 낸다. 화면(runset-ui.ts) 없이 돈다. 정한 것이다
 *  - 그 도면에서 고른 것(셀 도면층 · 구역 · 기호)이 이 브라우저에 있으면 그것으로 센다: 그 도면을 열어 본 수와 같다. 없으면 지금 도면의 것을 따르고, 같은 이름의 도면층이 하나도 없으면 굵기의 글로 짐작한다
 *  - 파일은 한 번에 하나만 읽고, 수량만 남긴다. 읽지 못한 것은 까닭을 적고 다음으로 간다
 *  - 파일로 더한 도면의 외부 참조 안은 보지 못한다. 몇 개인지 말한다
 */
import { MODEL_SPACE } from '../core/model';
import { type Failure, convertFailure } from '../convert/rules';
import type { ExtractResult } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import type { App } from './app';
import { type BatchFile, unread } from './batchrun';
import { DocState } from './docstate';
import { type EngineClient, EngineError } from './engine';
import { baseName } from './export';
import { nameOrder } from './nameorder';
import { Picker } from './pick';
import { type RunCfg, RunQty, type RunRow, byKind, itemOf } from './runqty';
import { NO_RENDERER } from './scene';

type Row = Pick<RunRow, 'kind' | 'sys' | 'fit' | 'name' | 'size' | 'sum' | 'guess' | 'twin'>;
export interface RunFile {
  readonly id: number;
  /** 파일이거나 열린 도면 */
  readonly file: BatchFile | null;
  readonly st: DocState | null;
  state: 'new' | 'reading' | 'done' | 'failed';
  rows: Row[];
  /** 도면의 단위를 모른다 */
  bare: boolean;
  /** 보지 못한 외부 참조의 수 */
  refs: number;
  /** 관으로 셌지만 지시선일 수 있는 선의 수 */
  maybe: number;
  /** 그 도면에서 고른 것으로 셌다 */
  own: boolean;
  failure?: Failure;
  /** 셀 때의 지금 도면의 고르기와, 열린 도면을 고친 횟수 */
  by: string;
  gen: number;
}
export type RunEngine = Pick<EngineClient, 'open' | 'closeDoc' | 'cancel'>;

/** 표의 줄 하나. sums = 도면마다(첫째가 지금 도면) */
export interface SetLine extends Omit<Row, 'sum'> {
  sums: number[];
  all: number;
}

export class RunSet {
  readonly files: RunFile[] = [];
  running = false;
  onChange?: () => void;
  private serial = 0;
  private stops = 0;

  constructor(
    readonly base: RunQty,
    private readonly engine: () => RunEngine,
  ) {}

  /** 지금 도면의 고르기에서 다른 도면도 따르는 몫 */
  private get shared(): Partial<RunCfg> {
    const { layers, gap, fold, leads, by, waste, fits, off, rise, mm } = this.base.cfg;
    return { layers, gap, fold, leads, by, waste, fits, off, rise, mm };
  }
  private get by(): string {
    return JSON.stringify(this.shared);
  }

  add(files: readonly BatchFile[], open: readonly DocState[] = []): void {
    const base = { rows: [], bare: false, refs: 0, maybe: 0, own: false, by: '', gen: -1, state: 'new' as const };
    for (const file of files) this.files.push({ ...base, id: ++this.serial, file, st: null });
    for (const st of open) if (st !== this.base.st && !this.files.some((f) => f.st === st)) this.files.push({ ...base, id: ++this.serial, file: null, st });
    this.onChange?.();
  }
  drop(id: number): void {
    const i = this.files.findIndex((f) => f.id === id);
    if (i < 0) return;
    if (this.files[i]!.state === 'reading') this.stop();
    this.files.splice(i, 1);
    this.onChange?.();
  }
  stop(): void {
    if (!this.running) return;
    this.stops++;
    this.engine().cancel();
    this.running = false;
    for (const f of this.files) if (f.state === 'reading') f.state = 'new';
    this.onChange?.();
  }
  /** 고르기를 바꿔 다시 세야 하는 것과 아직 세지 않은 것 */
  undone = (): RunFile[] => this.files.filter((f) => f.state === 'new' || f.state === 'failed' || (f.state === 'done' && ((f.st && f.gen !== f.st.gen) || f.by !== this.by)));

  /** 센다. 그대로인 것은 두고, 고르기가 달라졌거나 고친 열린 도면은 다시 센다 */
  async run(): Promise<void> {
    if (this.running) return;
    const mine = this.stops;
    const live = (): boolean => mine === this.stops;
    this.running = true;
    for (const f of this.undone()) {
      [f.state, f.failure] = ['reading', undefined];
      this.onChange?.();
      try {
        await (f.st ? this.countOpen(f, f.st) : this.countFile(f, f.file!, live));
        if (!live()) return;
        [f.state, f.by, f.gen] = ['done', this.by, f.st?.gen ?? -1];
      } catch (e) {
        if (!live()) return;
        [f.state, f.rows] = ['failed', []];
        f.failure = e instanceof EngineError ? convertFailure(e.code, e.message) : unread(e, f.file?.size ?? 0);
      }
    }
    this.running = false;
    this.onChange?.();
  }
  private take(f: RunFile, q: RunQty): void {
    q.follow(this.shared);
    q.load();
    f.rows = q.rows.map(({ kind, sys, fit, name, size, sum, guess, twin }) => ({ kind, sys, name, size, sum, guess, twin, ...(fit ? { fit } : {}) }));
    [f.bare, f.own, f.maybe] = [q.mm === null, q.own, q.read?.maybe.length ?? 0];
  }
  private async countOpen(f: RunFile, st: DocState): Promise<void> {
    const { app } = this.base;
    if (!app.docs.includes(st)) throw new Error('closed');
    await app.ensureScene(st, MODEL_SPACE);
    this.take(f, new RunQty(app, st));
  }
  private async countFile(f: RunFile, file: BatchFile, live: () => boolean): Promise<void> {
    const engine = this.engine();
    const data = await file.arrayBuffer();
    if (!live()) return;
    const got = await engine.open(file.name, data);
    const st = new DocState(got.docId, got.doc, file.name, file.size, got.readMs);
    try {
      if (!live()) return;
      const scene = st.addScene(NO_RENDERER, got.model, MODEL_SPACE);
      const { app } = this.base;
      const picker = new Picker(st.doc, scene.entities, app.text, MODEL_SPACE, undefined, undefined, scene.source);
      picker.live = { version: () => 0, layers: st.layers, vpFrozen: () => undefined };
      this.take(f, new RunQty(Object.create(app, { pickerFor: { value: () => picker } }) as App, st));
      f.refs = [...st.doc.blocks.values()].filter((b) => b.flags & 4).length;
    } finally {
      st.dispose(NO_RENDERER);
      engine.closeDoc(got.docId);
    }
  }

  // --- 표 ---------------------------------------------------------------------------

  /** 센 도면들의 이름. 첫째가 지금 도면. 이름이 겹치면 폴더까지 */
  names(): string[] {
    const list = [baseName(this.base.st.saveName), ...this.done.map((f) => baseName(f.st?.saveName ?? f.file!.name))];
    return list.map((n, i) => (i && list.some((m, k) => k !== i && m === n) && this.done[i - 1]!.file?.folder ? `${this.done[i - 1]!.file!.folder}/${n}` : n));
  }
  private get done(): RunFile[] {
    return this.files.filter((f) => f.state === 'done');
  }
  /** 계통 · 항목 · 규격이 같은 줄끼리. 구역은 나누지 않고 모은다 */
  lines(): SetLine[] {
    const lists: Row[][] = [this.base.rows, ...this.done.map((f) => f.rows)];
    const by = new Map<string, SetLine>();
    lists.forEach((rows, i) => {
      for (const r of rows) {
        const key = [r.kind, r.sys, r.name, r.size, r.fit ? `${r.fit.kind}${r.fit.n}` : ''].join('\n');
        let l = by.get(key);
        if (!l) by.set(key, (l = { kind: r.kind, sys: r.sys, name: r.name, size: r.size, guess: 0, twin: 0, all: 0, sums: lists.map(() => 0), ...(r.fit ? { fit: r.fit } : {}) }));
        l.sums[i] = l.sums[i]! + r.sum;
        l.all += r.sum;
        l.guess += r.guess;
        l.twin += r.twin;
      }
    });
    return [...by.values()].sort(byKind(nameOrder));
  }
  /** 줄들을 글로: 첫 줄이 머리글 */
  sheet(word: (ko: string) => string): string[][] {
    const lines = this.lines();
    const { waste } = this.base.cfg;
    const [guess, twin] = [lines.some((l) => l.guess > 0), lines.some((l) => l.twin > 0.005)];
    const long = (l: SetLine): boolean => l.kind !== 'fit' && l.kind !== 'symbol';
    const n = (l: SetLine, v: number): string => (long(l) ? fixed(v, 2) : String(v));
    return [
      [word('계통'), word('항목'), word('규격'), word('단위'), ...this.names(), word('합계'), ...(guess ? [word('굵기를 짐작한 것')] : []), ...(twin ? [word('두 배로 셌을 수 있는 것')] : []), ...(waste > 0 ? [`${word('할증 뒤')} (${waste}%)`] : [])],
      ...lines.map((l) => [l.sys, itemOf(l, word), l.size || (long(l) ? word('굵기 모름') : ''), long(l) ? 'm' : word('개'), ...l.sums.map((v) => (v ? n(l, v) : '')), n(l, l.all), ...(guess ? [l.guess ? n(l, l.guess) : ''] : []), ...(twin ? [l.twin > 0.005 ? n(l, l.twin) : ''] : []), ...(waste > 0 ? [n(l, long(l) ? l.all * (1 + waste / 100) : l.all)] : [])]),
    ];
  }
  csv(word: (ko: string) => string): ExtractResult {
    const [columns, ...rows] = this.sheet(word) as [string[], ...string[][]];
    return { columns, rows };
  }
}
