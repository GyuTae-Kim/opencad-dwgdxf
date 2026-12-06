// @vitest-environment jsdom
/**
 * 471차 — 기다리는 사이 도면이 바뀐 그림 내보내기·인쇄·붙여넣기(STEP 359차 꼴, 표는 docs/CHANGELOG.md 471차 절).
 * 그림을 만드는(캔버스 toBlob·배치 쪽 워커·쪽 그림 읽기·시스템 클립보드 읽기) 사이 탭을 바꾸거나 도면을 닫거나 다른 도면을 열거나
 * Esc로 그만두면(모두 명령 취소 신호를 올린다 — 탭 바꿈·닫기·열기는 app.activate가 cancel) 고치기 전에는:
 *  - PNGOUT·JPGOUT·BMPOUT·SVGOUT(메뉴·리본 단추도 이 명령): 기다린 뒤 지금 도면(app.active)을 다시 읽어 떠난 도면의 그림을
 *    새 도면 이름으로 내려받고 「저장했습니다」(Esc면 「*취소*」 뒤에 그대로 저장)
 *  - WMFOUT: 화면 쪽을 만든 뒤 끝 글 / PLOT 「인쇄」: 쪽 그림을 읽은 뒤 인쇄 창과 「보냈습니다」
 *  - PASTESPEC: 시스템 클립보드를 읽은 뒤 「선택하여 붙여넣기」 상자, 그림을 만든 뒤 그림 연결 글
 * → 기다린 뒤 신호(그림 내보내기는 같은 도면인지도)를 보고 알림·기록 없이 버린다. 대조: 그만두지 않으면 그대로 낸다
 * (PLOT 「인쇄」 대조는 exportfail370).
 * 진짜 시작 길(src/editor.ts startEditor — latepick470 꼴), 엔진·화면·글꼴은 가짜, 그림·쪽 만들기는 시험이 손으로 끝낸다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { baseName, download, exportRaster, exportSvg } from '../../src/app/export';
import { clipboardContent } from '../../src/app/modify';
import { MODEL_SPACE } from '../../src/core/model';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    glCanvas = document.createElement('canvas');
    setLoadPreview(): void {}
    renderGL(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const real = await orig<typeof import('../../src/app/engine')>();
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커처럼 DXF를 읽는다(견본 도면·둘째·셋째 도면)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save(): Promise<never> {
      throw new Error('save');
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...real, EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));
// 그림 만들기는 시험이 손으로 끝내고(캔버스·워커 대신), 내려받기는 센다. 모형 쪽은 빈 쪽(용지만 — exportfail370 꼴)
vi.mock('../../src/app/export', async (orig) => ({
  ...(await orig<object>()),
  download: vi.fn(),
  exportRaster: vi.fn(),
  exportSvg: vi.fn(),
  modelPage: () => ({ width: 420, height: 297, layers: [], background: 0xffffff, lwScale: 1 }),
}));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기(latepick470·exportfail370 꼴)
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
/** 시험 하나 동안만(afterEach에서 원래대로) */
const local: (() => void)[] = [];
function stub(o: object, name: string, value: unknown, getter = false): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, getter ? { configurable: true, get: value as () => unknown } : { configurable: true, writable: true, value });
  local.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
const intervals: unknown[] = [];
const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
let st: DocState;
let print: MockInstance;
const sampleBytes = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
const sample = () => sampleBytes.buffer.slice(sampleBytes.byteOffset, sampleBytes.byteOffset + sampleBytes.byteLength) as ArrayBuffer;
/** from 뒤에 명령행에 낸 글 */
const said = (from: number) => print.mock.calls.slice(from).map((c) => String(c[0]));
const downloads = () => vi.mocked(download).mock.calls.map((c) => String(c[1]));
const dlg = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => d.getAttribute('aria-label') === label) ?? null;
const buttonIn = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === label) ?? null;
const closeDialogs = () => {
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
};

/** 손으로 여는 기다림 */
function gate<T>(): { wait: Promise<T>; open: (v: T) => void } {
  let open!: (v: T) => void;
  const wait = new Promise<T>((r) => (open = r));
  return { wait, open };
}

/** 그 명령의 그림 만들기를 붙잡는다(SVGOUT은 exportSvg, 나머지는 exportRaster) */
function holdPicture(name: string): { called: () => boolean; finish: () => void } {
  const g = gate<Blob | null>();
  let n = 0;
  const impl = async () => {
    n++;
    return g.wait;
  };
  if (name === 'SVGOUT') vi.mocked(exportSvg).mockImplementation(impl);
  else vi.mocked(exportRaster).mockImplementation(impl);
  return { called: () => n > 0, finish: () => g.open(new Blob(['그림'])) };
}

async function openOther(name: string): Promise<DocState> {
  const d = (await app.openFile(name, sample()))!;
  expect(d, `${name} 열기`).toBeTruthy();
  await settle();
  return d;
}

/** 모형 객체 몇을 미리 고른다(명령이 PICKFIRST로 받는다 — 가짜 화면에는 장면이 없어 ALL이 비어 있음) */
function preselect(d: DocState): void {
  for (const e of d.doc.blocks.get(MODEL_SPACE)!.entities.slice(0, 20)) d.selection.add(e.handle);
}

const EXT: Record<string, string> = { PNGOUT: 'png', JPGOUT: 'jpg', BMPOUT: 'bmp', SVGOUT: 'svg' };

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  const si = globalThis.setInterval;
  for (const o of new Set<object>([globalThis, window])) patch(o, 'setInterval', (f: () => void, ms?: number) => (intervals.push(si(f, ms)), intervals.at(-1)));
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', () => 1);
  patch(globalThis, 'cancelAnimationFrame', () => {});
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  // 인쇄 쪽 그림 주소(jsdom에는 없다)·인쇄 창
  let urls = 0;
  patch(URL, 'createObjectURL', () => `blob:t471/${++urls}`);
  patch(URL, 'revokeObjectURL', () => {});
  patch(window, 'print', vi.fn());
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await settle();
  st = (await app.openFile('opencad-sample.dxf', sample(), 'sample'))!;
  expect(st, '견본 도면 열기').toBeTruthy();
  await settle();
  // 플롯은 장면이 없어도 지금 화면 범위로 쪽을 만든다(가짜 엔진은 그리기를 하지 않는다 — exportfail370 꼴)
  vi.spyOn(app, 'ensureScene').mockResolvedValue(undefined);
  print = vi.spyOn(app.cmd, 'print');
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  document.body.replaceChildren();
  for (const id of intervals) clearInterval(id as never);
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

beforeEach(() => {
  vi.mocked(download).mockClear();
  vi.mocked(window.print).mockClear();
  unhandled.length = 0;
});

afterEach(async () => {
  for (const f of local.splice(0).reverse()) f();
  // 남은 인쇄 영역은 인쇄 뒤처럼 걷는다(60초 대체 시계도 지운다)
  window.dispatchEvent(new Event('afterprint'));
  closeDialogs();
  app.cancel(true);
  await settle();
  for (const d of [...app.docs]) if (d !== st) await app.close(d, true);
  if (app.active !== st) app.activate(st);
  st.selection.clear();
  vi.mocked(exportRaster).mockReset();
  vi.mocked(exportSvg).mockReset();
  await settle();
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
  expect(app.docs, '견본 도면 그대로').toEqual([st]);
});

// ---------------------------------------------------------------------------
// 가) 그림 내보내기 — PNGOUT·JPGOUT·BMPOUT·SVGOUT
// ---------------------------------------------------------------------------

describe('471차 가) 그림 내보내기 — 그림을 만드는 사이 도면이 바뀌면 떠난 도면의 그림을 내려받지 않는다', () => {
  it.each(Object.keys(EXT))('대조 %s: 그만두지 않으면 그 도면 이름으로 내려받고 저장 글 하나', async (name) => {
    const pic = holdPicture(name);
    const run = app.run(name);
    await vi.waitFor(() => expect(pic.called()).toBe(true), { timeout: 3000 });
    const from = print.mock.calls.length;
    pic.finish();
    await run;
    expect({ downloads: downloads(), saved: said(from).filter((l) => l.includes('저장했습니다')).length }).toEqual({ downloads: [`${baseName(st.name)}.${EXT[name]}`], saved: 1 });
  });

  it.each(Object.keys(EXT))('%s: 탭을 바꾸면 내려받기·글 0', async (name) => {
    const other = await openOther('둘471.dxf');
    app.activate(st);
    const pic = holdPicture(name);
    const run = app.run(name);
    await vi.waitFor(() => expect(pic.called()).toBe(true), { timeout: 3000 });
    const from = print.mock.calls.length;
    app.activate(other);
    pic.finish();
    await run;
    await settle();
    expect({ downloads: downloads(), said: said(from) }).toEqual({ downloads: [], said: [] });
  });

  /** [멈춤, 일을 시작할 도면을 고름, 멈추기] — 멈추는 동안의 글(여는 도면의 읽기 글·「*취소*」)은 셈 밖, 멈춘 뒤 명령이 낸 글만 센다 */
  const STOPS: [string, () => Promise<void>, () => Promise<void>][] = [
    ['그 도면을 닫으면', async () => app.activate(await openOther('닫을471.dxf')), async () => void (await app.close(app.active!, true))],
    ['다른 도면을 열면', async () => undefined, async () => void (await openOther('셋471.dxf'))],
    ['Esc로 그만두면', async () => undefined, async () => app.cancel()],
  ];

  it.each(STOPS)('PNGOUT: %s 내려받기·저장 글 0', async (_s, setup, stop) => {
    await setup();
    const pic = holdPicture('PNGOUT');
    const run = app.run('PNGOUT');
    await vi.waitFor(() => expect(pic.called()).toBe(true), { timeout: 3000 });
    await stop();
    const from = print.mock.calls.length;
    pic.finish();
    await run;
    await settle();
    expect({ downloads: downloads(), said: said(from) }).toEqual({ downloads: [], said: [] });
  });
});

// ---------------------------------------------------------------------------
// 나) WMFOUT·PLOT 「인쇄」
// ---------------------------------------------------------------------------

/** 편집 반영(flush)을 한 번 붙잡는다 — WMFOUT의 화면 쪽 만들기 첫 기다림 */
function holdFlush(): { called: () => boolean; finish: () => void } {
  const g = gate<void>();
  let n = 0;
  const real = app.edits.flush.bind(app.edits);
  const spy = vi.spyOn(app.edits, 'flush').mockImplementation(async (d) => {
    if (n++ === 0) return g.wait;
    return real(d);
  });
  local.push(() => spy.mockRestore());
  return { called: () => n > 0, finish: () => g.open() };
}

describe('471차 나) WMFOUT·PLOT 「인쇄」 — 쪽·쪽 그림을 기다리는 사이 탭을 바꾸면 끝내지 않는다', () => {
  it('대조 WMFOUT: 그만두지 않으면 쪽을 만든 뒤 끝 글을 낸다(빈 쪽이라 「그려져 있지 않습니다」)', async () => {
    preselect(st);
    const flush = holdFlush();
    const run = app.run('WMFOUT');
    await vi.waitFor(() => expect(flush.called()).toBe(true), { timeout: 3000 });
    const from = print.mock.calls.length;
    flush.finish();
    await run;
    expect(said(from)).toEqual(['고른 객체가 지금 화면에 그려져 있지 않습니다.']);
  });

  it('WMFOUT: 탭을 바꾸면 글·내려받기 0', async () => {
    const other = await openOther('둘471.dxf');
    app.activate(st);
    preselect(st);
    const flush = holdFlush();
    const run = app.run('WMFOUT');
    await vi.waitFor(() => expect(flush.called()).toBe(true), { timeout: 3000 });
    const from = print.mock.calls.length;
    app.activate(other);
    flush.finish();
    await run;
    await settle();
    expect({ downloads: downloads(), said: said(from) }).toEqual({ downloads: [], said: [] });
  });

  it('PLOT 「인쇄」: 쪽 그림을 읽는 사이 탭을 바꾸면 인쇄 창·글 0, 인쇄 영역을 걷는다', async () => {
    const other = await openOther('둘471.dxf');
    app.activate(st);
    const run = app.run('PLOT');
    await vi.waitFor(() => expect(dlg('플롯')).not.toBeNull(), { timeout: 5000 });
    const device = dlg('플롯')!.querySelector<HTMLSelectElement>('select[aria-label="프린터/플로터 이름"]')!;
    device.value = 'print';
    device.dispatchEvent(new Event('change', { bubbles: true }));
    buttonIn(dlg('플롯')!, '확인')!.click();
    await vi.waitFor(() => expect(document.querySelector('#mgr-print img')).not.toBeNull(), { timeout: 5000 });
    const from = print.mock.calls.length;
    app.activate(other);
    for (const img of document.querySelectorAll('#mgr-print img')) img.dispatchEvent(new Event('load'));
    await run;
    await settle();
    expect({ printed: vi.mocked(window.print).mock.calls.length, said: said(from), area: !!document.querySelector('#mgr-print') }).toEqual({ printed: 0, said: [], area: false });
  });
});

// ---------------------------------------------------------------------------
// 다) PASTESPEC — 시스템 클립보드 읽기·그림 만들기
// ---------------------------------------------------------------------------

/** 시스템 클립보드(읽기만 — readText) */
function heldClipboard(): { asked: () => boolean; finish: (text: string) => void } {
  const g = gate<string>();
  let asked = false;
  stub(navigator, 'clipboard', () => ({
    readText: () => {
      asked = true;
      return g.wait;
    },
  }), true);
  return { asked: () => asked, finish: (t) => g.open(t) };
}

describe('471차 다) PASTESPEC — 클립보드를 읽거나 그림을 만드는 사이 탭을 바꾸면 상자·연결 0', () => {
  it('대조: 그만두지 않으면 클립보드를 읽은 뒤 「선택하여 붙여넣기」 상자', async () => {
    const cb = heldClipboard();
    const run = app.run('PASTESPEC');
    await vi.waitFor(() => expect(cb.asked()).toBe(true), { timeout: 3000 });
    cb.finish('글471');
    await vi.waitFor(() => expect(dlg('선택하여 붙여넣기')).not.toBeNull(), { timeout: 3000 });
    buttonIn(dlg('선택하여 붙여넣기')!, '취소')!.click();
    await run;
  });

  it('클립보드를 읽는 사이 탭을 바꾸면 상자·글 0', async () => {
    const other = await openOther('둘471.dxf');
    app.activate(st);
    const cb = heldClipboard();
    const run = app.run('PASTESPEC');
    await vi.waitFor(() => expect(cb.asked()).toBe(true), { timeout: 3000 });
    const from = print.mock.calls.length;
    app.activate(other);
    cb.finish('글471');
    // 고치기 전에는 상자가 떠 명령이 끝나지 않는다 — 명령이 끝나거나 상자가 뜰 때까지(마감 안)만 기다리고, 뜬 상자는 취소로 닫는다
    let ended = false;
    void run.then(() => (ended = true));
    await vi.waitFor(() => expect(ended || !!dlg('선택하여 붙여넣기')).toBe(true), { timeout: 3000 });
    const shown = !!dlg('선택하여 붙여넣기');
    if (shown) buttonIn(dlg('선택하여 붙여넣기')!, '취소')!.click();
    await run;
    await settle();
    expect({ dialog: shown, said: said(from) }).toEqual({ dialog: false, said: [] });
  });

  it('복사한 객체를 그림으로 만드는 사이 탭을 바꾸면 그림 연결·글 0', async () => {
    preselect(st);
    await app.run('COPYCLIP');
    expect(clipboardContent(), '복사한 객체(시험 전제)').not.toBeNull();
    st.selection.clear();
    const other = await openOther('둘471.dxf');
    app.activate(st);
    const cb = heldClipboard();
    // 그림 캔버스: 그리기는 빈 일, toBlob은 시험이 끝낸다
    const png = gate<Blob | null>();
    let drawn = false;
    const noop = () => {};
    stub(HTMLCanvasElement.prototype, 'getContext', () => ({ fillRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, closePath: noop, fill: noop, stroke: noop }));
    stub(HTMLCanvasElement.prototype, 'toBlob', (done: BlobCallback) => {
      drawn = true;
      void png.wait.then(done);
    });
    const run = app.run('PASTESPEC');
    await vi.waitFor(() => expect(cb.asked()).toBe(true), { timeout: 3000 });
    cb.finish('');
    await vi.waitFor(() => expect(dlg('선택하여 붙여넣기')).not.toBeNull(), { timeout: 3000 });
    const sel = dlg('선택하여 붙여넣기')!.querySelector('select')!;
    sel.value = 'picture';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    buttonIn(dlg('선택하여 붙여넣기')!, '확인')!.click();
    await vi.waitFor(() => expect(drawn, '그림 만들기(toBlob)').toBe(true), { timeout: 3000 });
    const from = print.mock.calls.length;
    app.activate(other);
    png.open(new Blob(['png'], { type: 'image/png' }));
    await run;
    await settle();
    expect(said(from)).toEqual([]);
  });
});
