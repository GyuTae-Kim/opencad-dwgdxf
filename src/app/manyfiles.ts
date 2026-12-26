/**
 * 여러 도면을 같은 셈으로 읽어 한 표로 모으는 묶음의 바탕(811차에 runset.ts · symbolset.ts의 같은 몫을 모음): 파일과 열린 도면을 더하고 빼고, 한 번에 하나씩 읽고, 멈춘다. 화면 없이 돈다
 *  - 파일은 한 번에 하나만 읽고 센 것만 남긴다. 읽지 못한 것은 까닭을 적고 다음으로 간다
 *  - 파일로 더한 도면의 외부 참조 안은 보지 못한다. 몇 개인지 말한다
 */
import { MODEL_SPACE } from '../core/model';
import { type Failure, convertFailure } from '../convert/rules';
import type { App } from './app';
import { type BatchFile, unread } from './batchrun';
import { DocState } from './docstate';
import { type EngineClient, EngineError } from './engine';
import { baseName } from './export';
import { Picker } from './pick';
import { NO_RENDERER } from './scene';

export interface OneFile {
  readonly id: number;
  /** 파일이거나 열린 도면 */
  readonly file: BatchFile | null;
  readonly st: DocState | null;
  state: 'new' | 'reading' | 'done' | 'failed';
  /** 보지 못한 외부 참조의 수 */
  refs: number;
  /** 도면의 단위를 모른다 */
  bare: boolean;
  failure?: Failure;
  /** 셀 때의 지금 도면의 고르기와, 열린 도면을 고친 횟수 */
  by: string;
  gen: number;
}
export type ManyEngine = Pick<EngineClient, 'open' | 'closeDoc' | 'cancel'>;

export abstract class ManyFiles<F extends OneFile> {
  readonly files: F[] = [];
  running = false;
  onChange?: () => void;
  private serial = 0;
  private stops = 0;

  constructor(
    protected readonly here: { readonly app: App; readonly st: DocState },
    private readonly engine: () => ManyEngine,
  ) {}

  /** 지금 도면에서 고른 것 가운데 다른 도면도 따르는 몫의 글: 달라지면 다시 센다 */
  protected abstract get by(): string;
  /** 센 것이 없는 처음 값 */
  protected abstract blank(): Omit<F, keyof OneFile>;
  /** 읽은 도면 하나를 센다. open = 이 앱에 열린 도면 */
  protected abstract count(f: F, app: App, st: DocState, open: boolean): void | Promise<void>;

  add(files: readonly BatchFile[], open: readonly DocState[] = []): void {
    const put = (file: BatchFile | null, st: DocState | null): void => void this.files.push({ ...this.blank(), id: ++this.serial, file, st, state: 'new', refs: 0, bare: false, by: '', gen: -1 } as unknown as F);
    for (const file of files) put(file, null);
    for (const st of open) if (st !== this.here.st && !this.files.some((f) => f.st === st)) put(null, st);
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
  undone = (): F[] => this.files.filter((f) => f.state !== 'done' || (f.st && f.gen !== f.st.gen) || f.by !== this.by);

  /** 센다. 그대로인 것은 두고, 고르기가 달라졌거나 고친 열린 도면은 다시 센다 */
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
        Object.assign(f, this.blank());
        f.state = 'failed';
        f.failure = e instanceof EngineError ? convertFailure(e.code, e.message) : unread(e, f.file?.size ?? 0);
      }
    }
    this.running = false;
    this.onChange?.();
  }
  private async open(f: F, st: DocState): Promise<void> {
    const { app } = this.here;
    if (!app.docs.includes(st)) throw new Error('closed');
    await app.ensureScene(st, MODEL_SPACE);
    await this.count(f, app, st, true);
  }
  private async read(f: F, file: BatchFile, live: () => boolean): Promise<void> {
    const engine = this.engine();
    const data = await file.arrayBuffer();
    if (!live()) return;
    const got = await engine.open(file.name, data);
    const st = new DocState(got.docId, got.doc, file.name, file.size, got.readMs);
    try {
      if (!live()) return;
      const scene = st.addScene(NO_RENDERER, got.model, MODEL_SPACE);
      const { app } = this.here;
      const picker = new Picker(st.doc, scene.entities, app.text, MODEL_SPACE, undefined, undefined, scene.source);
      picker.live = { version: () => 0, layers: st.layers, vpFrozen: () => undefined };
      await this.count(f, Object.create(app, { pickerFor: { value: () => picker } }) as App, st, false);
      f.refs = [...st.doc.blocks.values()].filter((b) => b.flags & 4).length;
    } finally {
      st.dispose(NO_RENDERER);
      engine.closeDoc(got.docId);
    }
  }

  protected get done(): F[] {
    return this.files.filter((f) => f.state === 'done');
  }
  /** 센 도면들의 이름. 첫째가 지금 도면. 이름이 겹치면 폴더까지 */
  names(): string[] {
    const list = [baseName(this.here.st.saveName), ...this.done.map((f) => baseName(f.st?.saveName ?? f.file!.name))];
    return list.map((n, i) => (i && list.some((m, k) => k !== i && m === n) && this.done[i - 1]!.file?.folder ? `${this.done[i - 1]!.file!.folder}/${n}` : n));
  }
}
