/**
 * 여러 도면의 기호를 한 표로(SYMBOLCOUNT — 808차): 지금 도면에서 세는 기호를 다른 도면 파일과 열린 도면에서도 찾아 도면마다의 수와 합계를 낸다. 화면 없이 돈다. 정한 것이다
 *  - 열린 도면에서 비슷한 것을 세기로 했거나 뺀 것은 따른다. 파일은 꼭 같은 것만 센다. 비슷한 것이 몇 개인지 말한다
 *  - 파일은 한 번에 하나만 읽고 수만 남긴다. 파일로 더한 도면의 외부 참조 안은 보지 못한다: 몇 개인지 말한다
 */
import { MODEL_SPACE } from '../core/model';
import { type Failure, convertFailure } from '../convert/rules';
import type { ExtractResult } from '../edit/extract';
import type { App } from './app';
import { type BatchFile, unread } from './batchrun';
import { DocState } from './docstate';
import { type EngineClient, EngineError } from './engine';
import { baseName } from './export';
import { Picker } from './pick';
import { NO_RENDERER } from './scene';
import { SymbolCount } from './symbolcount';

export interface SymbolFile {
  readonly id: number;
  readonly file: BatchFile | null;
  readonly st: DocState | null;
  state: 'new' | 'reading' | 'done' | 'failed';
  /** 기호의 이름표마다의 수와 비슷한 것의 수 */
  n: Map<string, number>;
  near: number;
  bare: boolean;
  refs: number;
  failure?: Failure;
  /** 셀 때의 기호들과, 열린 도면을 고친 횟수 */
  by: string;
  gen: number;
}
type Engine = Pick<EngineClient, 'open' | 'closeDoc' | 'cancel'>;

export class SymbolSet {
  readonly files: SymbolFile[] = [];
  running = false;
  onChange?: () => void;
  private serial = 0;
  private stops = 0;
  constructor(
    readonly base: SymbolCount,
    private readonly engine: () => Engine,
  ) {}
  private get by(): string {
    return JSON.stringify(this.base.used().map((k) => [k.id, k.opt]));
  }
  add(files: readonly BatchFile[], open: readonly DocState[] = []): void {
    const base = { near: 0, bare: false, refs: 0, by: '', gen: -1, state: 'new' as const };
    for (const file of files) this.files.push({ ...base, n: new Map(), id: ++this.serial, file, st: null });
    for (const st of open) if (st !== this.base.st && !this.files.some((f) => f.st === st)) this.files.push({ ...base, n: new Map(), id: ++this.serial, file: null, st });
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
  undone = (): SymbolFile[] => this.files.filter((f) => f.state !== 'done' || (f.st && f.gen !== f.st.gen) || f.by !== this.by);

  async run(): Promise<void> {
    if (this.running) return;
    const mine = this.stops;
    const live = (): boolean => mine === this.stops;
    this.running = true;
    for (const f of this.undone()) {
      [f.state, f.failure] = ['reading', undefined];
      this.onChange?.();
      const { by } = this;
      try {
        await (f.st ? this.open(f, f.st) : this.read(f, f.file!, live));
        if (!live()) return;
        [f.state, f.by, f.gen] = ['done', by, f.st?.gen ?? -1];
      } catch (e) {
        if (!live()) return;
        [f.state, f.n] = ['failed', new Map()];
        f.failure = e instanceof EngineError ? convertFailure(e.code, e.message) : unread(e, f.file?.size ?? 0);
      }
    }
    this.running = false;
    this.onChange?.();
  }
  private async take(f: SymbolFile, q: SymbolCount): Promise<void> {
    q.all = this.base.all;
    q.own.use = [...this.base.own.use];
    if (!(await q.run())) throw new Error('scene');
    f.n = new Map(q.seen.map((s) => [s.kept.id, s.hits.length]));
    [f.near, f.bare] = [q.seen.reduce((n, s) => n + s.near.length, 0), q.mm === null];
  }
  private async open(f: SymbolFile, st: DocState): Promise<void> {
    const { app } = this.base;
    if (!app.docs.includes(st)) throw new Error('closed');
    await app.ensureScene(st, MODEL_SPACE);
    const q = new SymbolCount(app, st);
    const { yes, no, mm } = q.own;
    await this.take(f, new SymbolCount(app, st, { yes, no, mm, room: false }));
  }
  private async read(f: SymbolFile, file: BatchFile, live: () => boolean): Promise<void> {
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
      await this.take(f, new SymbolCount(Object.create(app, { pickerFor: { value: () => picker } }) as App, st, { room: false }));
      f.refs = [...st.doc.blocks.values()].filter((b) => b.flags & 4).length;
    } finally {
      st.dispose(NO_RENDERER);
      engine.closeDoc(got.docId);
    }
  }

  private get done(): SymbolFile[] {
    return this.files.filter((f) => f.state === 'done');
  }
  /** 센 도면들의 이름. 첫째가 지금 도면. 이름이 겹치면 폴더까지 */
  private names(): string[] {
    const list = [baseName(this.base.st.saveName), ...this.done.map((f) => baseName(f.st?.saveName ?? f.file!.name))];
    return list.map((n, i) => (i && list.some((m, k) => k !== i && m === n) && this.done[i - 1]!.file?.folder ? `${this.done[i - 1]!.file!.folder}/${n}` : n));
  }
  /** 줄들을 글로: 첫 줄이 머리글 */
  sheet(word: (ko: string) => string): string[][] {
    return [
      [word('기호'), ...this.names(), word('합계')],
      ...this.base.seen.map(({ kept, hits }) => ((l) => [kept.name, ...l.map(String), String(l.reduce((a, b) => a + b, 0))])([hits.length, ...this.done.map((f) => f.n.get(kept.id) ?? 0)])),
    ];
  }
  csv(word: (ko: string) => string): ExtractResult {
    const [columns, ...rows] = this.sheet(word) as [string[], ...string[][]];
    return { columns, rows };
  }
}
