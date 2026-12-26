/**
 * 여러 도면을 한꺼번에 바꾸는 차례(DWGCONVERT — 790차): 파일을 모으고(폴더 · ZIP), 하나씩 보거나 바꾸고, 결과를 묶는다. 화면(batch-ui.ts) 없이 돈다.
 *  - 전용 엔진 워커를 쓴다: 열린 도면의 워커와 문서 · 되돌리기와 상관없고, 멈추기는 그 워커만 끈다
 *  - 한 번에 한 도면만 읽는다. 파일의 바이트는 차례가 왔을 때 읽고, 낸 것은 Blob으로 쥔다(브라우저가 디스크로 내릴 수 있다)
 *  - 읽거나 쓰지 못한 파일은 까닭을 적고 다음으로 간다. 멈추면 그때까지 낸 것은 남고, 같은 할 일로 다시 시작하면 남은 것만 한다
 */
import type { BatchReport, BatchTarget, WordReport } from '../worker/protocol';
import type { CadDocument } from '../core/model';
import type { DrawingEdits } from '../edit/batch/job';
import type { NeedRef } from '../edit/batch/pack';
import type { WordJob, WordLine } from '../edit/batch/words';
import type { FixJob, FixLine } from '../edit/check/looks';
import { changedCount, leftCount, nothingToEdit } from '../edit/batch/job';
import { type PdfTarget, NOTE_XREF } from '../convert/pdf-rules';
import { type Failure, convertFailure, lossSummary, outputName, readFailure, sourceLabel } from '../convert/rules';
import { StoredShx } from '../convert/fonts';
import type { ExtractResult } from '../edit/extract';
import { ZipError, readZip } from '../edit/transmit/unzip';
import { type EngineClient, EngineError } from './engine';

/** 바꿀 파일 하나. ZIP 안의 것은 달라고 할 때 푼다 */
export interface BatchFile {
  name: string;
  /** 고른 폴더나 ZIP 안의 폴더('a/b'). 낸 파일도 이 폴더에 둔다 */
  folder: string;
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
  /** 열려 있는 도면이면 그 편집에 바로 하는 길(livefile.ts — 799차 · 801차) */
  live?: LiveFile;
}
export interface LiveFile {
  /** 고친 횟수. 점검한 뒤 달라졌으면 다시 읽는다 */
  stamp(): number;
  /** 고른 것을 한 번에 되돌릴 수 있게 고친다 */
  fix(job: FixJob, locked: boolean): Promise<FixLine[]>;
  /** 옮길 글을 뽑고, 옮긴 글을 한 번에 되돌릴 수 있게 넣는다(두 말 도면) */
  words(): Promise<WordReport>;
  put(job: WordJob): Promise<WordLine[]>;
}

/** 여러 도면 점검에 넣어 둔 도면들. 그 창이 적어 둔다: 다른 수량 판이 같은 도면을 다시 고르지 않고 더한다(811차) */
export const bundled = new WeakMap<object, () => readonly BatchFile[]>();

export interface Gathered {
  files: BatchFile[];
  /** 도면이 아니라 뺀 파일의 수와 이름 */
  other: number;
  rest: string[];
  /** 뺀 파일들. 보낼 묶음 만들기(sendset.ts)는 그 가운데 도면이 쓰는 그림과 글꼴을 함께 넣는다 */
  more: BatchFile[];
  /** 읽지 못한 ZIP의 이름 */
  bad: string[];
}

const DRAWING = /\.(?:dwg|dxf|dwt|dws)$/i;

const split = (path: string): { folder: string; name: string } => ((i) => ({ folder: path.slice(0, Math.max(0, i)), name: path.slice(i + 1) }))(path.lastIndexOf('/'));

/** 고르거나 끌어 놓은 것에서 도면을 모은다. path = 폴더째 고른 파일의 폴더부터의 경로 */
export async function gather(list: readonly { file: File; path: string }[]): Promise<Gathered> {
  const out: Gathered = { files: [], other: 0, rest: [], more: [], bad: [] };
  const take = (path: string, size: number, arrayBuffer: () => Promise<ArrayBuffer>): void => {
    const { folder, name } = split(path);
    // macOS가 묶음에 함께 넣는 숨은 파일
    if (name.startsWith('.') || /(?:^|\/)__MACOSX(?:\/|$)/.test(folder)) return;
    if (DRAWING.test(name)) out.files.push({ name, folder, size, arrayBuffer });
    else {
      out.other++;
      out.rest.push(name);
      out.more.push({ name, folder, size, arrayBuffer });
    }
  };
  for (const { file, path } of list) {
    if (!/\.zip$/i.test(file.name)) {
      take(path || file.name, file.size, () => file.arrayBuffer());
      continue;
    }
    try {
      const { folder } = split(path);
      // 묶음의 이름을 폴더로 둔다: 여러 묶음의 같은 이름이 섞이지 않게
      const root = [folder, file.name.replace(/\.zip$/i, '')].filter(Boolean).join('/');
      for (const z of await readZip(file)) take(`${root}/${z.path}`, z.size, z.bytes);
    } catch {
      out.bad.push(file.name);
    }
  }
  return out;
}

/** 끌어 놓은 것을 폴더 안까지 편다. 끌어 놓기 사건 안에서 바로 불러야 한다(항목은 사건이 끝나면 비워진다) */
export async function dropped(dt: DataTransfer): Promise<{ file: File; path: string }[]> {
  const roots = [...dt.items].flatMap((i) => {
    const entry = i.kind === 'file' ? (i.webkitGetAsEntry?.() ?? null) : null;
    return entry ? [entry] : [];
  });
  if (!roots.length) return [...dt.files].map((file) => ({ file, path: '' }));
  const all: { file: File; path: string }[] = [];
  const walk = async (e: FileSystemEntry): Promise<void> => {
    if (e.isFile) {
      all.push({ file: await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)), path: e.fullPath.replace(/^\//, '') });
      return;
    }
    const reader = (e as FileSystemDirectoryEntry).createReader();
    // 한 번에 100개까지만 준다: 빈 답이 올 때까지 읽는다
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
      if (!some.length) return;
      for (const x of some) await walk(x);
    }
  };
  for (const e of roots) await walk(e);
  return all;
}

/** 할 일 */
export interface BatchPlan {
  edits: DrawingEdits | null;
  /** 도면으로 낼 형식. null이면 도면은 내지 않는다(PDF만) */
  target: BatchTarget | null;
  pdf: PdfTarget | null;
}

/** 할 일이 하나도 없는지: 읽은 형식 그대로이면 바꿀 글이 있어야 한다 */
export const idlePlan = (p: BatchPlan): boolean => !p.pdf && (!p.target || (p.target === 'same' && !p.edits));

export type RowState = 'new' | 'reading' | 'looked' | 'working' | 'done' | 'failed';

export interface BatchRow {
  readonly id: number;
  readonly file: BatchFile;
  /** 할 것으로 고른 것 */
  on: boolean;
  state: RowState;
  /** 진행 몫(0~1), 모르면 −1 */
  progress: number;
  /** 바꾸기 전에 본 것 */
  seen?: BatchReport;
  /** 바꾼 결과 */
  report?: BatchReport;
  pages?: number;
  /** PDF의 알림 */
  notes: string[];
  out: { name: string; blob: Blob }[];
  failure?: Failure;
}

export type BatchEngine = Pick<EngineClient, 'batch' | 'cancel' | 'shx' | 'open' | 'build' | 'closeDoc' | 'needs' | 'pack'>;

/** 파일을 읽지 못한 까닭. ZIP 안의 것은 따로 말한다. 여러 도면 비교(compareset.ts)도 쓴다 */
export function unread(e: unknown, size: number): Failure {
  if (!(e instanceof ZipError)) return readFailure(e, size);
  const [message, hint] =
    e.code === 'locked'
      ? ['암호를 건 ZIP이라 풀지 못했습니다.', '압축을 푼 뒤 도면 파일을 넣으십시오.']
      : e.code === 'method'
        ? ['이 앱이 모르는 방식으로 압축한 ZIP입니다.', '압축을 푼 뒤 도면 파일을 넣으십시오.']
        : ['ZIP 안의 파일이 깨져 있습니다.', '원본 ZIP을 다시 받거나 압축을 푼 뒤 도면 파일을 넣으십시오.'];
  return { info: { code: 'zip', message, hint }, detail: '', opened: false, kind: 'read_error' };
}

const MIME = { dwg: 'application/acad', dxf: 'application/dxf' };

export class BatchRun {
  readonly rows: BatchRow[] = [];
  /** 도는 일 */
  doing: 'look' | 'run' | null = null;
  /** 도는 일이 볼 파일의 수와 끝낸 수 */
  todo = 0;
  finished = 0;
  /** 화면이 바뀐 줄을 다시 그린다. null이면 모두 */
  onChange?: (row: BatchRow | null) => void;
  /** 일을 마치거나 멈췄다 */
  onEnd?: (what: 'look' | 'run', stopped: boolean) => void;
  private serial = 0;
  /** 멈춘 횟수. 돌던 일은 시작 때의 값과 다르면 결과를 버린다 */
  private stops = 0;
  private last = '';
  private readonly fonts: StoredShx;
  private maker?: { make: import('../convert/pdf-make').PdfMaker['make'] };

  constructor(private readonly engine: BatchEngine) {
    this.fonts = new StoredShx(engine);
  }

  add(files: readonly BatchFile[]): void {
    for (const file of files) this.rows.push({ id: ++this.serial, file, on: true, state: 'new', progress: 0, notes: [], out: [] });
    this.onChange?.(null);
  }

  clear(): void {
    this.stop();
    this.rows.length = 0;
    this.onChange?.(null);
  }

  /** 할 일이 바뀌면 바꾸기 전에 본 것은 맞지 않는다 */
  forget(): void {
    for (const r of this.rows)
      if (r.seen) {
        r.seen = undefined;
        if (r.state === 'looked') r.state = 'new';
        this.onChange?.(r);
      }
  }

  stop(): void {
    if (!this.doing) return;
    this.stops++;
    if (this.engine.cancel()) this.fonts.lost();
    const what = this.doing;
    this.doing = null;
    for (const r of this.rows)
      if (r.state === 'reading' || r.state === 'working') {
        r.state = r.seen ? 'looked' : 'new';
        this.onChange?.(r);
      }
    this.onEnd?.(what, true);
  }

  /** 바꾸기 전에 바뀔 글을 본다. 파일은 쓰지 않는다 */
  look(edits: DrawingEdits): Promise<void> {
    this.forget();
    return this.each('look', this.rows.filter((r) => r.on), async (r, data, live) => {
      const { report } = await this.engine.batch(r.file.name, data, edits, null, (_, f) => live() && this.at(r, f));
      if (live()) [r.seen, r.state] = [report, 'looked'];
    });
  }

  run(plan: BatchPlan): Promise<void> {
    // 같은 할 일로 이어 하면 끝낸 것은 두고, 할 일이 바뀌었으면 모두 다시 한다
    const key = JSON.stringify(plan);
    for (const r of this.rows)
      if (key !== this.last || !r.on) {
        [r.out, r.notes, r.report, r.pages, r.failure] = [[], [], undefined, undefined, undefined];
        if (r.state === 'done' || r.state === 'failed') r.state = r.seen ? 'looked' : 'new';
      }
    this.last = key;
    this.onChange?.(null);
    return this.each('run', this.rows.filter((r) => r.on && r.state !== 'done'), (r, data, live) => this.convert(r, data, plan, live));
  }

  private async convert(r: BatchRow, data: ArrayBuffer, { edits, target, pdf }: BatchPlan, live: () => boolean): Promise<void> {
    const out: BatchRow['out'] = [];
    const { file } = r;
    // PDF만 낼 때도 무엇을 바꿨는지 적는다. 워커로 옮긴 바이트는 비므로 두 번 읽는다: 사본을 함께 쥐지 않는다
    const first = !!target || !!edits;
    const share = pdf && first ? 0.5 : 1;
    let report: BatchReport | undefined;
    if (first) {
      const got = await this.engine.batch(file.name, data, edits, target, (stage, f) => live() && this.at(r, stage === 'write' ? -1 : f * share * 0.85));
      if (!live()) return;
      report = got.report;
      if (got.data && report.wrote) {
        const { format } = report.wrote;
        // 읽은 형식 그대로면 이름도 그대로 둔다(.dwt). 확장자가 내용과 다르던 파일은 내용대로 고친다
        const keep = target === 'same' && !(format === 'dxf' ? /\.dw[gts]$/i : /\.dxf$/i).test(file.name);
        out.push({ name: keep ? file.name : outputName(file.name, format), blob: new Blob([got.data as BlobPart], { type: MIME[format] }) });
      }
    }
    if (pdf) {
      this.maker ??= new (await import('../convert/pdf-make')).PdfMaker(this.engine, this.fonts);
      const bytes = first ? await file.arrayBuffer() : data;
      if (!live()) return;
      let whole = false;
      const got = await this.maker.make(file, bytes, pdf, (f) => live() && this.at(r, f < 0 ? f : 1 - share + f * share), edits ?? undefined, undefined, async (doc) => {
        const made = await this.bound(file, doc, edits, live);
        whole = !!made;
        return made;
      });
      if (!live()) return;
      out.push({ name: got.name, blob: got.blob });
      // 찾은 참조는 그렸다: 하나도 넣지 않았다는 말 대신 찾지 못한 것만 말한다
      [r.pages, r.notes] = [got.pages, whole ? got.notes.map((n) => (n === NOTE_XREF ? '찾지 못한 외부 참조는 PDF에도 그리지 못했습니다.' : n)) : got.notes];
    }
    [r.report, r.out, r.state] = [report, out, 'done'];
  }

  /** 참조 도면이 부르는 참조들. 읽지 못하면 없다고 보고, 멈춰서 읽지 못한 것일 수 있어 다음에 다시 읽는다 */
  private readonly refs = new WeakMap<BatchFile, Promise<NeedRef[]>>();
  private refsIn(file: BatchFile): Promise<NeedRef[]> {
    let p = this.refs.get(file);
    if (!p) this.refs.set(file, (p = file.arrayBuffer().then((data) => this.engine.needs(file.name, data)).then((n) => n.refs, () => (this.refs.delete(file), []))));
    return p;
  }

  /**
   * PDF에 그릴 사본: 함께 넣은 파일에서 찾은 외부 참조를 묶는다(802차). 틀이 참조에 있어도 테두리마다 쪽이 나뉘고 그 선이 그려진다. 찾은 것이 없으면 null.
   * 글은 묶기 전에 바꾼다: 참조 안의 글은 그 파일의 것이다
   */
  private async bound(file: BatchFile, doc: CadDocument, edits: DrawingEdits | null, live: () => boolean): Promise<ArrayBuffer | null> {
    if (![...doc.blocks.values()].some((b) => b.flags & 4)) return null;
    const { refsOf } = await import('../edit/batch/through');
    const { chainOf, findFile, readBehind } = await import('./throughrefs');
    const all = this.rows.map((x) => x.file);
    const known = new Map([[file, refsOf(doc)]]);
    const to = (x: BatchFile): { key: string; hit: BatchFile | null }[] => known.get(x)!.map(({ key, path }) => ({ key, hit: findFile(x, path, all, (o) => o).hit }));
    for (const x of known.keys()) for (const { hit } of to(x)) if (live() && hit && !known.has(hit)) known.set(hit, await this.refsIn(hit));
    const chain = live() ? chainOf(file, to) : { files: [], links: [] };
    // 멈춘 뒤에는 새 워커에 일을 보내지 않는다
    if (!chain.files.length) return null;
    const data = await file.arrayBuffer();
    const said = edits && (await this.engine.batch(file.name, data.slice(0) as ArrayBuffer, edits, { format: 'dwg', version: 'AC1032' })).data;
    const job = { bind: false, purge: false, paths: [] };
    if (!live()) return null;
    return (await this.engine.pack({ name: file.name, data: (said ?? data) as ArrayBuffer }, await readBehind(chain), job, null, { ...job, bind: true })).flat;
  }

  private at(r: BatchRow, f: number): void {
    r.progress = f;
    this.onChange?.(r);
  }

  private async each(what: 'look' | 'run', rows: readonly BatchRow[], work: (r: BatchRow, data: ArrayBuffer, live: () => boolean) => Promise<void>): Promise<void> {
    if (this.doing || !rows.length) return;
    const mine = this.stops;
    const live = (): boolean => mine === this.stops;
    [this.doing, this.todo, this.finished] = [what, rows.length, 0];
    this.onChange?.(null);
    await this.fonts.ready();
    for (const r of rows) {
      if (!live()) return;
      [r.state, r.progress, r.failure] = [what === 'look' ? 'reading' : 'working', -1, undefined];
      this.onChange?.(r);
      let data: ArrayBuffer | null = null;
      try {
        data = await r.file.arrayBuffer();
        if (!live()) return;
        await work(r, data, live);
      } catch (e) {
        if (!live()) return;
        [r.state, r.out] = ['failed', []];
        if (!data) r.failure = unread(e, r.file.size);
        else if (e instanceof EngineError) r.failure = convertFailure(e.code, e.message);
        else r.failure = (await import('../convert/pdf-rules')).pdfFailure(e);
      }
      if (!live()) return;
      this.finished++;
      this.onChange?.(r);
    }
    this.doing = null;
    this.onChange?.(null);
    this.onEnd?.(what, false);
  }
}

/** 낸 파일들의 경로. 같은 경로(대소문자 무시)는 둘째부터 「이름(2).확장자」 */
export function outputPaths(rows: readonly Pick<BatchRow, 'file' | 'out'>[]): { name: string; blob: Blob }[] {
  const taken = new Set<string>();
  return rows.flatMap((r) =>
    r.out.map(({ name, blob }) => {
      const path = [r.file.folder, name].filter(Boolean).join('/');
      return { name: freeName(path, (p) => taken.has(p.toLowerCase()), (p) => taken.add(p.toLowerCase())), blob };
    }),
  );
}

function freeName(path: string, has: (p: string) => boolean, add: (p: string) => void): string {
  const dot = path.lastIndexOf('.');
  let out = path;
  for (let i = 2; has(out); i++) out = `${path.slice(0, dot)}(${i})${path.slice(dot)}`;
  add(out);
  return out;
}

/** 결과 표: 파일마다 한 줄. tr은 화면 언어로 옮기기(파일 이름과 형식은 그대로) */
export function resultSheet(rows: readonly BatchRow[], tr: (s: string) => string): ExtractResult {
  const names = outputPaths(rows);
  let k = 0;
  return {
    columns: ['파일', '결과', '까닭', '읽은 형식', '낸 형식', '바꾼 문자 수', '바꾸지 않은 문자 수', '빠진 객체', '바뀐 객체', 'PDF 쪽 수', '알림', '낸 파일'].map(tr),
    rows: rows.map((r) => {
      const { report, failure } = r;
      const loss = lossSummary(report?.warnings ?? []);
      const files = r.out.map(() => names[k++]!.name);
      return [
        [r.file.folder, r.file.name].filter(Boolean).join('/'),
        tr(outcomeOf(r)),
        failure ? [failure.info.message, failure.info.hint].map(tr).join(' ') + (failure.detail ? ` (${failure.detail})` : '') : '',
        report ? sourceLabel(report.source.format, report.source.version) : '',
        report?.wrote ? sourceLabel(report.wrote.format, report.wrote.version) : '',
        report ? String(changedCount(report.changes)) : '',
        report ? String(leftCount(report.changes)) : '',
        report ? String(loss.dropped) : '',
        report ? String(loss.converted) : '',
        r.pages === undefined ? '' : String(r.pages),
        [...(report?.read ?? []).map((w) => tr(w.message) + (w.count ? ` (${w.count})` : '')), ...loss.losses.map((l) => `${tr(l.message)} (${l.count})${l.types.length ? ` ${l.types.join(', ')}` : ''}`), ...r.notes.map(tr)].join(' / '),
        files.join(', '),
      ];
    }),
  };
}

/** 줄의 결과를 한 낱말로 */
export function outcomeOf(r: BatchRow): string {
  if (r.state === 'done') return r.out.length ? '완료' : '바꿀 문자가 없음';
  if (r.state === 'failed') return '못 함';
  return r.on ? '하지 않음' : '뺌';
}

/** 바뀐(또는 바뀔) 글의 표: 글마다 한 줄 */
export function changeSheet(rows: readonly Pick<BatchRow, 'file' | 'report' | 'seen'>[], tr: (s: string) => string, words: (c: BatchReport['changes'][number]) => { place: string; what: string; why: string }): ExtractResult {
  return {
    columns: ['파일', '공간이나 블록', '종류', '앞의 문자', '바꾼 문자', '바뀐 곳 수', '바꾸지 않은 까닭'].map(tr),
    rows: rows.flatMap((r) =>
      ((r.report ?? r.seen)?.changes ?? []).map((c) => {
        const { place, what, why } = words(c);
        return [[r.file.folder, r.file.name].filter(Boolean).join('/'), place, what, c.before, c.after, String(c.n), why];
      }),
    ),
  };
}

/** 고른 폴더에 쓴다. 있는 파일은 덮어쓰지 않는다: 원본 폴더를 골라도 원본이 그대로 남게 「이름(2)」로 쓴다. 쓴 파일의 수 */
export async function saveInto(root: FileSystemDirectoryHandle, files: readonly { name: string; blob: Blob }[], onEach?: (done: number) => void): Promise<number> {
  let n = 0;
  for (const { name, blob } of files) {
    const parts = name.split('/').map((s) => s.replace(/[\\:*?"<>|\u0000-\u001f\u007f]/g, '_'));
    const last = parts.pop()!;
    let dir = root;
    for (const p of parts) dir = await dir.getDirectoryHandle(p, { create: true });
    const dot = last.lastIndexOf('.');
    let free = last;
    for (let i = 2; await exists(dir, free); i++) free = `${last.slice(0, dot)}(${i})${last.slice(dot)}`;
    const w = await (await dir.getFileHandle(free, { create: true })).createWritable();
    await w.write(blob);
    await w.close();
    n++;
    onEach?.(n);
  }
  return n;
}

async function exists(dir: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch (e) {
    // 같은 이름의 폴더가 있어도 그 이름은 쓸 수 없다
    return e instanceof DOMException && e.name === 'TypeMismatchError';
  }
}

export { nothingToEdit };
