// @vitest-environment jsdom
/**
 * 408차: 그래픽 문맥(WebGL) 잃음·되찾음 견딤 감사(NC 285·STEP 297·SKP 299차와 같은 주제). 표는 docs/CHANGELOG.md 408차 절.
 * 휴대폰이 앱을 뒤로 보냈다 돌아올 때·잠자기에서 깨어날 때·GPU 드라이버가 다시 시작될 때·탭이 많아 브라우저가 오래된 문맥을 거둘 때 도면 캔버스의 WebGL2 문맥이 사라진다.
 * jsdom에는 WebGL이 없어 진짜 렌더러(GLRenderer) 밑에 가짜 gl을 둔다: 잃은 동안 isContextLost() 참·create*는 null·get*Parameter는 null(브라우저 꼴),
 * 되찾으면 새 세대의 객체를 내준다 — 옛 세대 객체를 묶으면(옛 핸들로 그림) 센다. 진짜 startEditor·진짜 CadView 위에서 캔버스에 webglcontextlost·webglcontextrestored를 보낸다.
 * 가) 잃은 동안 그리기·고르기·줌·새 도면 열기·도면 탭 바꾸기·배치 탭·그림 내보내기가 오류 없이 — PNG·JPEG는 잃은 캔버스의 빈 그림을 내보내지 않고 되찾은 뒤 그린다(408차가 고침).
 * 나) 되찾은 뒤 모든 도면 탭의 장면·배치 장면·편집 덧그림·깊이 확대 세부 장면이 새 문맥에 다시 올라가고(408차가 고침 — 덧그림·세부 장면이 옛 핸들을 쥐어 그 객체·영역이
 *     비었다) 카메라·고른 것·도면층은 그대로.
 * 다) 잃은 동안 알림 줄에 「그래픽을 다시 준비하는 중…」 하나(알림 영역이 한 번 읽음 — 같은 글의 다른 칸 없음), 되찾으면 뗀다(408차가 고침 — 전에는 말없이 빈 캔버스).
 *     되찾음 사건이 왔는데 그새 또 잃었으면 오류 없이 다음 되찾음에 맡긴다(408차가 고침 — 잃은 문맥에 셰이더를 만들어 「셰이더 오류」를 던졌다).
 * 라) 잃고 되찾기 세 번: 되찾을 때마다 만든 GPU 객체 수가 같고(쌓이지 않음) 잃은 gl에 delete 0·새 듣개 0·저장소 쓰기 0·엔진 일 0.
 * 마) 안내가 초점을 가져가지 않는다(명령행 입력 초점 그대로).
 * 어긴 것은 시험마다 모아 한 번에 낸다. 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import type { DocState } from '../../src/app/docstate';
import { download, exportRaster } from '../../src/app/export';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import type { GpuScene } from '../../src/render/webgl';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

/** 엔진 가짜의 셈과 다시 짓기 붙잡기(편집 덧그림이 다시 짓기 전 그대로 남게) */
const eng = vi.hoisted(() => ({ hold: false, opens: 0, builds: 0 }));

vi.mock('../../src/app/engine', async (orig) => {
  const { readDxf } = await import('../../src/io/dxf/reader');
  const { buildSpace } = await import('../../src/render/build');
  const { TextEngine } = await import('../../src/text/layout');
  const text = new TextEngine(null);
  const docs = new Map<number, Parameters<typeof buildSpace>[0]>();
  const built = new Set<string>();
  const scene = (doc: Parameters<typeof buildSpace>[0], space: string) => {
    const s = buildSpace(doc, space, { text });
    return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex.entries()], warnings: s.warnings, ms: 0, annotative: s.annotative ?? 0 };
  };
  let docId = 0;
  // 워커 대신: 견본 DXF를 읽고 장면을 메인에서 짓는다. hold면 이미 지은 공간의 다시 짓기(편집이 멈춘 뒤)를 끝내지 않는다
  class SceneEngine {
    edits: unknown[] = [];
    edit(docId: number, ops: unknown[]): void {
      this.edits.push({ docId, ops });
    }
    hide(): void {}
    closeDoc(): void {}
    images(): void {}
    shx(): void {}
    replace(): void {}
    async open(_name: string, data: ArrayBuffer) {
      eng.opens++;
      const doc = readDxf(new Uint8Array(data));
      const id = ++docId;
      docs.set(id, doc);
      built.add(`${id}:${tableKey(MODEL_SPACE)}`);
      return { docId: id, doc, readMs: 0, model: scene(doc, MODEL_SPACE) };
    }
    async build(id: number, space: string) {
      eng.builds++;
      const key = `${id}:${tableKey(space)}`;
      if (eng.hold && built.has(key)) return new Promise<never>(() => {});
      built.add(key);
      return scene(docs.get(id)!, space);
    }
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
  }
  return { ...(await orig<object>()), EngineClient: SceneEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), download: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 gl(세대가 있는 객체)·가짜 2D
// ---------------------------------------------------------------------------

type GlObj = { gen: number; kind: string };
const gl = {
  lost: false,
  gen: 1,
  /** 세대마다 만든 객체 수 */
  made: new Map<number, number>(),
  /** 잃은 gl에 부른 delete 수 */
  lostDeletes: 0,
  /** 되찾은 뒤 옛 세대 객체를 넘긴 부르기(옛 핸들로 그림) */
  stale: new Set<string>(),
  canvas: null as HTMLCanvasElement | null,
};
const isObj = (x: unknown): x is GlObj => !!x && typeof x === 'object' && 'gen' in x && 'kind' in x;

function fakeGl(cv: HTMLCanvasElement): unknown {
  const fixed: Record<string, (...a: unknown[]) => unknown> = {
    isContextLost: () => gl.lost,
    getShaderParameter: () => (gl.lost ? null : true),
    getProgramParameter: (_p, name) => (gl.lost ? null : name === 'ACTIVE_UNIFORMS' ? 0 : true),
    getShaderInfoLog: () => (gl.lost ? null : ''),
    getProgramInfoLog: () => (gl.lost ? null : ''),
    getActiveUniform: () => null,
    getUniformLocation: () => (gl.lost ? null : { gen: gl.gen, kind: 'uniform' }),
    getError: () => 0,
    getExtension: () => null,
    getParameter: () => (gl.lost ? null : 4096),
  };
  return new Proxy(
    {},
    {
      get: (_t, k) => {
        if (k === 'canvas') return cv;
        if (typeof k === 'symbol' || k === 'then') return undefined;
        // 상수(ARRAY_BUFFER 등)는 이름 그대로
        if (/^[A-Z0-9_]+$/.test(k)) return k;
        if (k in fixed) return fixed[k];
        if (k.startsWith('create'))
          return () => {
            if (gl.lost) return null;
            gl.made.set(gl.gen, (gl.made.get(gl.gen) ?? 0) + 1);
            return { gen: gl.gen, kind: k.slice(6) };
          };
        if (k.startsWith('delete'))
          return () => {
            if (gl.lost) gl.lostDeletes++;
          };
        return (...a: unknown[]) => {
          if (!gl.lost) for (const x of a) if (isObj(x) && x.gen !== gl.gen) gl.stale.add(`${k}(${x.kind} 세대 ${x.gen})`);
        };
      },
    },
  );
}

/** 잃은 도면 캔버스를 옮겨 그린 2D 캔버스(JPEG·BMP 길) */
const lostDrawn = new WeakSet<HTMLCanvasElement>();
const noop: unknown = new Proxy(function () {}, { get: (_t, k) => (k === 'then' || typeof k === 'symbol' ? undefined : noop), apply: () => noop });
function fake2d(cv: HTMLCanvasElement): unknown {
  const props: Record<string, unknown> = {};
  return new Proxy(
    {},
    {
      get: (_t, k) => {
        if (k === 'canvas') return cv;
        if (typeof k === 'symbol' || k === 'then') return undefined;
        if (k in props) return props[k];
        if (k === 'measureText') return (s: unknown) => ({ width: 7 * String(s).length, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, fontBoundingBoxAscent: 9, fontBoundingBoxDescent: 3 });
        if (k === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(1, w * h) * 4) });
        if (k === 'getLineDash') return () => [];
        if (k === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
        if (k === 'drawImage')
          return (src: unknown) => {
            if (src === gl.canvas && gl.lost) lostDrawn.add(cv);
          };
        return () => noop;
      },
      set: (_t, k, v) => {
        props[String(k)] = v;
        return true;
      },
    },
  );
}

// ---------------------------------------------------------------------------
// 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

let frameSeq = 0;
const frames = new Map<number, FrameRequestCallback>();
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.size; i++) {
    const list = [...frames.values()];
    frames.clear();
    for (const f of list) f(0);
  }
}
async function quiet(): Promise<void> {
  await settle();
  flushFrames();
  await settle();
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);
/** 내보낸 그림(toBlob): 잃은 캔버스(또는 그것을 옮겨 그린 캔버스)에서 나왔으면 blank */
const blobs: { kind: string; blank: boolean }[] = [];

let app: App;
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const LOST_TEXT = '그래픽을 다시 준비하는 중…';
const notes = () => [...document.querySelectorAll('.toast-wrap .toast')].filter((t) => t.textContent?.includes(LOST_TEXT));
// 692차: 화면 읽기가 읽는 글만 센다 — 잃은 동안 도면 캔버스 앞 인쇄용 한 줄(view.ts printNote — aria-hidden, 화면 CSS도 숨김)이 같은 글을 하나 더 두지만 읽히지 않는다
const textCount = () => {
  const body = document.body.cloneNode(true) as HTMLElement;
  for (const n of body.querySelectorAll('[aria-hidden="true"]')) n.remove();
  return (body.textContent ?? '').split(LOST_TEXT).length - 1;
};
let stA: DocState;
let stB: DocState;

function lose(): Event {
  gl.lost = true;
  const ev = new Event('webglcontextlost', { cancelable: true });
  app.view.glCanvas.dispatchEvent(ev);
  return ev;
}
/** 되찾음 사건. stillLost면 그새 또 잃은 채(문맥 세대를 올리지 않음) */
function restore(stillLost = false): void {
  if (!stillLost) {
    gl.lost = false;
    gl.gen++;
  }
  app.view.glCanvas.dispatchEvent(new Event('webglcontextrestored'));
}
async function openDoc(file: string): Promise<DocState> {
  const st = await app.openFile(file, sample.slice(0), 'sample');
  expect(st, file).toBeTruthy();
  await quiet();
  return st!;
}
async function drawLine(a: string, b: string): Promise<void> {
  void app.run('LINE');
  await quiet();
  app.submitInput(a);
  await quiet();
  app.submitInput(b);
  await quiet();
  app.submitInput('');
  await quiet();
}
/** 앱이 쥔 GPU 장면 모두(문서마다 공간 장면·배치 변형·편집 덧그림, 깊이 확대 세부 장면) */
function gpuScenes(): [string, GpuScene][] {
  const out: [string, GpuScene][] = [];
  for (const d of app.docs) {
    for (const [k, sc] of d.scenes) out.push([`${d.name} 장면 ${k}`, sc.gpu]);
    for (const [k, v] of d.ltVariants) out.push([`${d.name} 배치 변형 ${k}`, v.scene.gpu]);
    for (const [k, e] of d.edits) if (e.overlay) out.push([`${d.name} 편집 덧그림 ${k}`, e.overlay.gpu]);
  }
  if (app.view.detail) out.push(['깊이 확대 세부 장면', app.view.detail.scene.gpu]);
  return out;
}
/** 지금 문맥 세대가 아닌(옛 핸들·잃은 동안 만든 null) 객체를 쥔 장면 */
function staleScenes(): string[] {
  const out: string[] = [];
  for (const [n, g] of gpuScenes()) {
    const bad = [...g.buffers, ...g.vaos].filter((o) => !isObj(o) || o.gen !== gl.gen);
    if (bad.length) out.push(`${n}(객체 ${g.buffers.length + g.vaos.length} 가운데 옛·빈 ${bad.length})`);
  }
  return out;
}
const cameras = () => app.docs.map((d) => `${d.name}:${[...d.cameras].map(([k, c]) => `${k}=${c.cx.toFixed(3)},${c.cy.toFixed(3)},${c.scale.toFixed(6)}`).join(';')}`).join(' | ');
const selection = () => app.docs.map((d) => `${d.name}:${[...d.selection].join(',')}`).join(' | ');
const layers = () => app.docs.map((d) => `${d.name}:${[...d.layers.values()].map((l) => `${l.name}=${l.on ? 1 : 0}${l.frozen ? 'f' : ''}`).join(',')}`).join(' | ');

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/psltscale')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', function (this: HTMLCanvasElement, kind: string) {
    if (kind === 'webgl2') {
      gl.canvas = this;
      return fakeGl(this);
    }
    return kind === '2d' ? fake2d(this) : null;
  });
  patch(HTMLCanvasElement.prototype, 'toBlob', function (this: HTMLCanvasElement, cb: BlobCallback, type?: string) {
    blobs.push({ kind: type ?? 'image/png', blank: this === gl.canvas ? gl.lost : lostDrawn.has(this) });
    cb(new Blob(['x'], { type: type ?? 'image/png' }));
  });
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (q: string) => ({ media: q, matches: false, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  // 도면 칸 800×600(깊이 확대 세부 장면을 만들 만한 크기)
  patch(app.view.el, 'getBoundingClientRect', () => ({ left: 0, top: 0, x: 0, y: 0, width: 800, height: 600, right: 800, bottom: 600, toJSON: () => ({}) }));
  app.view.resize();
  stA = await openDoc('contextlost408-a.dxf');
  stB = await openDoc('contextlost408-b.dxf');
  app.activate(stA);
  await quiet();
});

afterAll(async () => {
  gl.lost = false;
  eng.hold = false;
  if (app) for (const st of [...app.docs]) await app.close(st, true);
  await quiet();
  frames.clear();
  for (const f of undo.splice(0).reverse()) f();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
});

describe('408차 그래픽 문맥 잃음·되찾음', () => {
  it('가·나·다·마) 잃은 동안 그리기·고르기·줌·열기·탭·배치·PNG·JPEG가 오류 없이(빈 그림 없음), 안내 하나 — 되찾으면 모든 탭 장면·덧그림·세부 장면이 새 문맥에, 상태 그대로', async () => {
    const fails: string[] = [];
    // 앞: A에 선 하나(다시 짓기를 붙잡아 편집 덧그림이 남게), 그 뒤 깊이 확대 세부 장면
    eng.hold = true;
    await drawLine('10,10', '200,120');
    if (![...stA.edits.values()].some((e) => e.overlay)) fails.push('A 편집 덧그림이 없음(시험 전제)');
    const base = stA.scenes.get(tableKey(MODEL_SPACE));
    const box = base && base.entities.length ? base.entities.at(0) : null;
    const ext = base?.bounds ? Math.max(base.bounds.maxX - base.bounds.minX, base.bounds.maxY - base.bounds.minY) : 0;
    if (!box || !(ext > 0)) fails.push('A 모형 장면 상자가 없음(시험 전제)');
    else {
      const cx = (box.minX + box.maxX) / 2;
      const cy = (box.minY + box.maxY) / 2;
      app.view.zoomRect(cx - ext * 0.01, cy - ext * 0.0075, cx + ext * 0.01, cy + ext * 0.0075);
      (app as unknown as { updateDetail(): void }).updateDetail();
      await quiet();
    }
    if (!app.view.detail?.scene.gpu.buffers.length) fails.push('깊이 확대 세부 장면이 없음(시험 전제)');
    if (staleScenes().length) fails.push(`잃기 전부터 옛 장면: ${staleScenes().join(', ')}(시험 전제)`);
    app.cmd.input.focus();
    const focused = document.activeElement;
    const errs0 = unhandled.length;

    // 잃음
    const ev = lose();
    await quiet();
    if (!ev.defaultPrevented) fails.push('webglcontextlost에 preventDefault 없음 — 되찾지 않는다');
    if (notes().length !== 1) fails.push(`잃은 뒤 「${LOST_TEXT}」 알림 ${notes().length}개(바람 1) — 도면 칸이 말없이 빈다`);
    if (notes().some((n) => n.closest('[aria-hidden="true"]'))) fails.push('안내 알림이 화면 읽기에 숨음');
    if (textCount() > 1) fails.push(`「${LOST_TEXT}」 글이 문서에 ${textCount()}번(두 번 읽힘)`);
    if (document.activeElement !== focused) fails.push(`안내가 초점을 가져감(${document.activeElement?.tagName ?? '없음'})`);

    // 잃은 동안: 새 도면 열기·그리기, 탭 바꾸기·배치 탭(처음 짓기)·줌, 고르기, 그림 내보내기, 그리기 틀
    const stC = await openDoc('contextlost408-c.dxf');
    await drawLine('30,30', '90,60');
    app.activate(stB);
    await quiet();
    const layout = stB.layouts.find((l) => tableKey(l.blockName) !== tableKey(MODEL_SPACE))?.blockName;
    if (!layout) fails.push('B에 배치가 없음(시험 전제)');
    else await app.setSpace(layout);
    await quiet();
    await app.zoomToExtents();
    await quiet();
    app.activate(stA);
    await quiet();
    const first = base && base.entities.length ? base.entities.at(0).handle : null;
    if (first) app.setSelection([first]);
    await quiet();
    void app.run('PNGOUT');
    const jpg = exportRaster(app, 'jpg');
    await quiet();
    lose();
    await quiet();
    if (notes().length !== 1) fails.push(`잃음 사건 두 번 뒤 알림 ${notes().length}개(바람 1 — 쌓이지 않게)`);
    const early = blobs.filter((b) => b.blank);
    if (early.length) fails.push(`잃은 동안 빈 그림 내보냄 ${early.length}개(${early.map((b) => b.kind).join(', ')})`);
    if (unhandled.length > errs0) fails.push(`잃은 동안 잡히지 않은 오류 ${unhandled.length - errs0}: ${unhandled.slice(errs0).map(String).join(' / ')}`);
    const cam = cameras();
    const sel = selection();
    const lay = layers();

    // 되찾음
    const upload = vi.spyOn(app.view.renderer, 'upload');
    restore();
    const uploads = upload.mock.calls.length;
    upload.mockRestore();
    await quiet();
    const shot = await jpg;
    await quiet();
    if (notes().length) fails.push(`되찾은 뒤에도 알림 ${notes().length}개 남음`);
    const stale = staleScenes();
    if (stale.length) fails.push(`되찾은 뒤 옛 핸들·빈 버퍼를 쥔 장면 ${stale.length}: ${stale.join(', ')}`);
    if (gl.stale.size) fails.push(`되찾은 뒤 옛 세대 객체로 그림: ${[...gl.stale].slice(0, 6).join(', ')}`);
    const want = gpuScenes().length;
    if (uploads !== want) fails.push(`되찾을 때 다시 올린 장면 ${uploads}(쥔 장면 ${want} — 탭마다 ${app.docs.map((d) => `${d.name} ${d.scenes.size + d.ltVariants.size}`).join(', ')})`);
    if (!app.docs.includes(stC) || stC.scenes.size < 1) fails.push('잃은 동안 연 도면 C의 장면이 없음');
    if (stB.scenes.size < 2) fails.push(`B 장면 ${stB.scenes.size}(모형+배치 바람 2)`);
    if (cameras() !== cam) fails.push(`되찾은 뒤 카메라 바뀜: ${cam} → ${cameras()}`);
    if (selection() !== sel) fails.push(`되찾은 뒤 고른 것 바뀜: ${sel} → ${selection()}`);
    if (layers() !== lay) fails.push('되찾은 뒤 도면층 보이기 바뀜');
    const sent = vi.mocked(download).mock.calls.map((c) => (c[0] as Blob).type);
    if (!sent.includes('image/png')) fails.push(`잃은 동안 시작한 PNGOUT이 되찾은 뒤 내려받지 않음(내려받기 ${sent.join(', ') || '0'})`);
    if (!shot) fails.push('잃은 동안 시작한 JPEG 내보내기가 되찾은 뒤 그림을 만들지 않음');
    const blank = blobs.filter((b) => b.blank);
    if (blank.length) fails.push(`빈 그림 내보냄 ${blank.length}개(${blank.map((b) => b.kind).join(', ')})`);
    if (document.activeElement !== focused) fails.push('되찾은 뒤 초점이 바뀜');
    if (unhandled.length > errs0) fails.push(`잡히지 않은 오류 ${unhandled.length - errs0}: ${unhandled.slice(errs0).map(String).join(' / ')}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('가·다) 되찾음 사건이 왔는데 그새 또 잃었으면 오류 없이 안내를 둔 채 다음 되찾음에 맡긴다', async () => {
    const fails: string[] = [];
    const errs0 = unhandled.length;
    gl.stale.clear();
    lose();
    await quiet();
    restore(true);
    await quiet();
    if (unhandled.length > errs0) fails.push(`잃은 채 온 되찾음 사건에서 잡히지 않은 오류: ${unhandled.slice(errs0).map(String).join(' / ')}`);
    if (notes().length !== 1) fails.push(`잃은 채 온 되찾음 뒤 알림 ${notes().length}개(바람 1 — 아직 잃음)`);
    restore();
    await quiet();
    if (notes().length) fails.push(`진짜 되찾은 뒤 알림 ${notes().length}개 남음`);
    if (staleScenes().length) fails.push(`진짜 되찾은 뒤 옛 장면: ${staleScenes().join(', ')}`);
    if (gl.stale.size) fails.push(`옛 세대 객체로 그림: ${[...gl.stale].slice(0, 6).join(', ')}`);
    if (unhandled.length > errs0) fails.push(`잡히지 않은 오류: ${unhandled.slice(errs0).map(String).join(' / ')}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('라) 잃고 되찾기 세 번 — 되찾을 때마다 만든 GPU 객체 수가 같고 잃은 gl delete·새 듣개·저장소 쓰기·엔진 일 0, 알림이 쌓이지 않는다', async () => {
    const fails: string[] = [];
    const add = vi.spyOn(EventTarget.prototype, 'addEventListener');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    const del0 = gl.lostDeletes;
    const opens0 = eng.opens;
    const builds0 = eng.builds;
    const made: number[] = [];
    const most: number[] = [];
    for (let i = 0; i < 3; i++) {
      lose();
      await quiet();
      most.push(notes().length);
      restore();
      made.push(gl.made.get(gl.gen) ?? 0);
      await quiet();
    }
    const listeners = add.mock.calls.map((c) => String(c[0]));
    const writes = write.mock.calls.length;
    add.mockRestore();
    write.mockRestore();
    if (new Set(made).size !== 1) fails.push(`되찾을 때마다 만든 GPU 객체 ${made.join(' → ')}(같아야 함 — 쌓임)`);
    if (gl.lostDeletes > del0) fails.push(`잃은 gl에 delete ${gl.lostDeletes - del0}번`);
    if (listeners.length) fails.push(`잃고 되찾는 동안 새 듣개 ${listeners.length}: ${listeners.join(', ')}`);
    if (writes) fails.push(`잃고 되찾는 동안 저장소 쓰기 ${writes}`);
    if (eng.opens > opens0 || eng.builds > builds0) fails.push(`잃고 되찾는 동안 엔진 일(열기 ${eng.opens - opens0}·짓기 ${eng.builds - builds0})`);
    if (most.some((n) => n !== 1)) fails.push(`잃은 동안 알림 ${most.join(', ')}(늘 1)`);
    if (notes().length) fails.push(`세 번 뒤 알림 ${notes().length}개 남음`);
    if (staleScenes().length) fails.push(`세 번 뒤 옛 장면: ${staleScenes().join(', ')}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('가) 그림 내보내기 기다림: 잃은 동안은 되찾을 때까지(마감이 지나면 거짓), 잃지 않았으면 곧바로', async () => {
    lose();
    const late = await app.view.whenRestored(20);
    restore();
    const now = await app.view.whenRestored(20);
    await quiet();
    const waits = (app.view as unknown as { restoreWaits: Set<unknown> }).restoreWaits;
    expect({ late, now, left: waits.size }).toEqual({ late: false, now: true, left: 0 });
  });

  it('잡히지 않은 예외·약속 거부가 없다', () => {
    expect(unhandled.map(String)).toEqual([]);
  });
});
