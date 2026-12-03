// @vitest-environment jsdom
/**
 * 422차: 가만히 있을 때 일 감사(배터리·발열 — NC 300·SKP 314·STEP 311차와 같은 주제). 표는 docs/CHANGELOG.md 422차 절.
 * 휴대폰·노트북 사용자는 도면을 연 채 자리를 비우거나 회의 중 화면을 켜 둔다 — 그동안 입력이 없는데 앱이 그리기 틀을 되풀이해 요청하거나 시계를 새로 걸거나
 * 엔진 워커에 일을 보내거나 자동 저장이 바뀌지 않은 도면을 다시 직렬화하면 배터리가 닳고 기기가 뜨거워진다.
 * 가) 도면을 열고 확대·고르기·명령(ERASE)·자동 저장 한 번·알림·글 편집기·블록 팔레트·디자인센터를 한 번씩 쓰고 끝낸 뒤 가만히 21분(가짜 시계 — 자동 저장
 *     30초 시계 42번, SAVETIME 10분 둘 넘게): 새 그리기 틀 요청·새 시계(setTimeout·setInterval)·엔진 부름·자동 저장 직렬화·IndexedDB 열기가 모두 0(통과 확인).
 * 나) 글 편집기·블록 팔레트·디자인센터를 연 채 가만히 21분: 그리기 틀 요청 0 — 글 편집기가 열린 동안 틀마다 카메라·그리기 영역 상자를 읽는 고리가
 *     돌았다(422차가 고침: 앱의 보기 바뀜(viewChanged)이 부르는 follow가 다음 틀에 한 번 자리를 맞춘다 — 바뀔 때만 다시 놓음은 그대로). 열린 팔레트의
 *     폴링(0.8초 — 394차 visibleInterval)은 돌되 바뀐 것이 없으면 다시 그리지 않는다(뜻 있음 — 팔레트 칸 그대로).
 * 다) 글 편집기는 확대·이동 뒤(보기 바뀜) 다음 틀에 한 번 자리를 맞추고, 보기가 그대로면 다시 놓지 않으며, 닫으면 맞춤 틀을 거둔다.
 * 라) 진짜 CadView(가짜 GL): 확대(휠)·커서·고른 것·그립·스냅·툴팁 덧그림을 한 번씩 그린 뒤 가만히 — 그리기 틀 요청 0(dirty 깃발로 한 번 그리기, 통과 확인).
 * 마) src 글 표: requestAnimationFrame·setInterval·visibleInterval 자리 수와 멈춤 길이 표와 같고, 이름 붙은 함수를 넘기는 틀 요청은 표의 것(블록 팔레트 미리보기
 *     — 끝 있는 되풀이, 화면 자판 맞춤 — 한 번)뿐이다.
 * 탭 숨김(숨은 동안 폴링·알림 시계 멈춤)은 394차 시험(tests/ui/hiddentab394.test.ts)이 덮는다 — 여기서는 보이는 채 가만히 있을 때만 본다.
 * 진짜 시작 길(src/editor.ts startEditor — hiddentab394·timejump378 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음, 저장은 작은 바이트). 가짜 시계는
 * startEditor 앞에서 setInterval·Date·performance만(자동 저장 30초 시계·팔레트 폴링이 가짜로 걸리게 — setTimeout은 진짜: 가짜 IndexedDB·settle가 쓴다).
 * 그리기 틀(rAF)은 손으로 모아 돌린다. 가만히 있는 동안 건 것은 부른 자리(src 파일:줄)와 함께 모아 어긴 것을 모두 한 번에 낸다. 끝에 원래 서술자·진짜 시계로.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import { toast } from '../../src/app/ui/dom';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것(라)의 진짜 CadView만 쓴다), 엔진 save 수(자동 저장 직렬화) */
const gl = vi.hoisted(() => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return { noop, saves: 0 };
});
vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      return new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => gl.noop) });
    }
  },
}));
vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 앱은 가짜 화면(라)만 진짜 CadView — vi.importActual). 그리기 영역 상자는 800×600(글 편집기가 자리 값으로 읽는다)
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려주고(hiddentab394 꼴), 저장(자동 저장 직렬화)은 수만 센다
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save() {
      gl.saves++;
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const ROOT = process.cwd();
/** 가만히 있는 시간: SAVETIME 기본 10분 둘 넘게(30초 시계 42번) */
const IDLE_MS = 21 * 60_000;
/** 가만히 있는 동안 그리기 틀·가짜 시계를 돌리는 간격 */
const STEP_MS = 5_000;

const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

/** 가만히 있는 동안 건 일(「종류 부른 자리」 → 수). 재지 않을 때는 null */
let tally: Map<string, number> | null = null;
/** 부른 자리: 쌓임에서 처음 나오는 src 파일:줄 */
function where(): string {
  for (const l of (new Error().stack ?? '').split('\n')) {
    const m = /src\/[\w/.-]+\.ts:\d+/.exec(l);
    if (m) return m[0];
  }
  return '(src 밖)';
}
function note(kind: string): void {
  if (!tally) return;
  const k = `${kind} ${where()}`;
  tally.set(k, (tally.get(k) ?? 0) + 1);
}

// 그리기 틀(rAF): 모아 두었다가 돌린다(틀마다 요청한 자리도)
let frameSeq = 0;
const frames = new Map<number, FrameRequestCallback>();
const frameAt = new Map<number, string>();
/** 지금 기다리는 틀을 한 번씩 돌린다(화면이 한 번 새로 고쳐짐) */
function frameOnce(): void {
  const list = [...frames.values()];
  frames.clear();
  frameAt.clear();
  for (const f of list) f(performance.now());
}
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.size; i++) frameOnce();
}
async function quiet(): Promise<void> {
  await settle();
  flushFrames();
  await settle();
}
/** 마이크로태스크만 비운다(시계를 걸지 않는다 — 공용 규칙 13번 예외 꼴) */
async function drain(): Promise<void> {
  for (let i = 0; i < 50; i++) await Promise.resolve();
}

/**
 * ms 동안 가만히: STEP_MS마다 기다리는 그리기 틀을 한 번 돌리고(화면 새로 고침) 가짜 시계(30초 자동 저장·팔레트 폴링·Date·performance)를 돌린다.
 * 그동안 새로 건 그리기 틀·setTimeout·setInterval·엔진 부름·IndexedDB 열기와 자동 저장 직렬화 수를 돌려준다
 */
async function idle(ms: number): Promise<{ tally: Map<string, number>; saves: number }> {
  await quiet();
  const saves0 = gl.saves;
  const got = new Map<string, number>();
  tally = got;
  try {
    for (let t = 0; t < ms; t += STEP_MS) {
      frameOnce();
      vi.advanceTimersByTime(STEP_MS);
      await drain();
    }
  } finally {
    tally = null;
  }
  return { tally: got, saves: gl.saves - saves0 };
}
/** 가만히 있는 동안 건 일을 어긴 것 글로 */
function idleFails(step: string, r: { tally: Map<string, number>; saves: number }): string[] {
  const out = [...r.tally].map(([k, n]) => `${step}: ${k} ${n}번`);
  if (r.saves) out.push(`${step}: 자동 저장 직렬화(엔진 save) ${r.saves}번 — 바뀐 것이 없는데 다시 직렬화`);
  return out;
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
const sample = () => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/util2-select')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  // IndexedDB 열기(자동 저장·최근 문서 — 열 때마다 하나)를 센다
  const idb = createFakeIndexedDB().indexedDB;
  patch(globalThis, 'indexedDB', Object.assign({}, idb, {
    open(name: string, version?: number) {
      note('indexedDB.open');
      return idb.open(name, version);
    },
  }));
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => {
    note('requestAnimationFrame');
    frames.set(++frameSeq, cb);
    frameAt.set(frameSeq, where());
    return frameSeq;
  });
  patch(globalThis, 'cancelAnimationFrame', (id: number) => {
    frames.delete(id);
    frameAt.delete(id);
  });
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  // 자동 저장 30초 시계(registerAutosaveCommands — startEditor가 건다)·팔레트 폴링이 가짜로 걸리게 시작 앞에서(timejump378 꼴)
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date', 'performance'], now: new Date(2026, 11, 3, 12, 0, 0).getTime() });
  // 가만히 있는 동안 새로 건 시계를 센다(가짜 setInterval·진짜 setTimeout 위에 — 끝에 되돌린 뒤 진짜 시계로)
  for (const o of new Set<object>([globalThis, window])) {
    for (const name of ['setTimeout', 'setInterval'] as const) {
      const real = (o as unknown as Record<string, (...a: unknown[]) => unknown>)[name]!;
      patch(o, name, function (this: unknown, ...a: unknown[]) {
        note(name);
        return real.apply(this, a);
      });
    }
  }
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  // 엔진(워커) 부름을 센다 — 메서드마다(가짜 엔진 — 진짜는 부름마다 postMessage)
  const eng = app.engine as unknown as Record<string, unknown>;
  for (let p: object | null = Object.getPrototypeOf(eng); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
    for (const name of Object.getOwnPropertyNames(p)) {
      const fn = eng[name];
      if (name === 'constructor' || typeof fn !== 'function' || Object.prototype.hasOwnProperty.call(eng, name)) continue;
      eng[name] = function (this: unknown, ...a: unknown[]) {
        note(`engine.${name}`);
        return (fn as (...x: unknown[]) => unknown).apply(this, a);
      };
    }
  }
  await quiet();
});

afterAll(async () => {
  tally = null;
  activeEditor()?.cancel();
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  // 남은 진짜 시계(알림 떼기 등)는 공용 파일 끝 정리(tests/file-end-timers.ts)가 비운다. 여기서는 감싼 시계·rAF·전역을 되돌리고 진짜 시계로
  for (const u of undo.reverse()) u();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// 가) 일을 한 번씩 하고 끝낸 뒤
// ---------------------------------------------------------------------------

describe('422차 가만히 있을 때 일', () => {
  it('가) 열기·확대·고르기·ERASE·자동 저장·알림·글 편집기·블록 팔레트·디자인센터를 한 번씩 쓰고 끝낸 뒤 가만히 21분 — 새 틀·시계·엔진·직렬화·저장소 0', async () => {
    const fails: string[] = [];
    const st = await app.openFile('idle-a.dxf', sample(), 'sample');
    expect(st, '견본 도면을 열지 못함(시험 전제)').toBeTruthy();
    await quiet();
    await app.zoomToExtents();
    await quiet();
    const h = st!.doc.blocks.get(st!.space)?.entities.find((e) => st!.doc.entityIndex.has(e.handle))?.handle;
    expect(h, '고를 객체(시험 전제)').toBeTruthy();
    app.setSelection([h!]);
    await quiet();
    await app.run('ERASE');
    await quiet();
    if (!st!.session?.dirty) fails.push('ERASE 뒤 고침 표시 없음(시험 전제)');
    const saves0 = gl.saves;
    await app.run('AUTOSAVENOW');
    await quiet();
    if (gl.saves !== saves0 + 1) fails.push(`AUTOSAVENOW 저장 ${gl.saves - saves0}번(시험 전제 1)`);
    toast('가만히 시험 알림', 'info', 4200);
    const p = openTextEditor(app, { mode: 'mtext', label: '가만히 422', text: 'abc', height: 2.5, style: 'Standard' });
    await quiet();
    if (!activeEditor()) fails.push('글 편집기가 열리지 않음(시험 전제)');
    activeEditor()?.cancel();
    await p;
    await app.run('BLOCKSPALETTE');
    await quiet();
    await app.run('BLOCKSPALETTECLOSE');
    await app.run('ADCENTER');
    await quiet();
    await app.run('ADCCLOSE');
    await quiet();
    fails.push(...idleFails('끝낸 뒤 가만히 21분', await idle(IDLE_MS)));
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  // ---------------------------------------------------------------------------
  // 나) 연 채 가만히
  // ---------------------------------------------------------------------------

  it('나) 글 편집기·블록 팔레트·디자인센터를 연 채 가만히 21분 — 그리기 틀 요청 0(422차가 고침), 팔레트는 바뀐 것이 없으면 다시 그리지 않는다', async () => {
    const fails: string[] = [];
    await app.run('BLOCKSPALETTE');
    await app.run('ADCENTER');
    await quiet();
    const grid = document.querySelector('.bp-grid');
    const first = grid?.firstElementChild ?? null;
    if (!grid || !first) fails.push('블록 팔레트 칸이 없음(시험 전제)');
    const p = openTextEditor(app, { mode: 'mtext', label: '연 채 422', text: '가만히', height: 2.5, style: 'Standard', at: { x: 10, y: 10 } });
    await quiet();
    const ed = activeEditor();
    if (!ed) fails.push('글 편집기가 열리지 않음(시험 전제)');
    const place = ed ? vi.spyOn(ed, 'place') : null;
    fails.push(...idleFails('연 채 가만히 21분', await idle(IDLE_MS)));
    if (place?.mock.calls.length) fails.push(`연 채 가만히: 글 편집기 자리 맞춤 ${place.mock.calls.length}번(보기가 그대로인데 다시 놓음)`);
    if (grid && grid.firstElementChild !== first) fails.push('연 채 가만히: 블록 팔레트가 바뀐 것 없이 다시 그려짐');
    place?.mockRestore();
    ed?.cancel();
    await p;
    await app.run('BLOCKSPALETTECLOSE');
    await app.run('ADCCLOSE');
    await quiet();
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  // ---------------------------------------------------------------------------
  // 다) 글 편집기는 보기 바뀜을 따라간다
  // ---------------------------------------------------------------------------

  it('다) 글 편집기는 확대·이동 뒤 다음 틀에 한 번 자리를 맞추고, 보기가 그대로면 다시 놓지 않으며, 닫으면 맞춤 틀을 거둔다', async () => {
    const fails: string[] = [];
    const p = openTextEditor(app, { mode: 'mtext', label: '따라가기 422', text: 'abc', height: 2.5, style: 'Standard', at: { x: 10, y: 10 } });
    await quiet();
    const ed = activeEditor();
    expect(ed, '글 편집기(시험 전제)').toBeTruthy();
    type Cam = { cx: number; cy: number; scale: number };
    const view = app.view as unknown as { camera: () => Cam; worldToScreen: (x: number, y: number) => { x: number; y: number }; events: { viewChanged: () => void } };
    const cam0 = view.camera;
    const w2s0 = view.worldToScreen;
    /** 가짜 화면의 카메라를 바꾼다(확대·이동 — 도면 점이 화면에서 옮긴다) */
    const setCam = (c: Cam) => {
      view.camera = () => c;
      view.worldToScreen = (x, y) => ({ x: (x - c.cx) * c.scale + 400, y: -(y - c.cy) * c.scale + 300 });
    };
    const place = vi.spyOn(ed!, 'place');
    const wrap = document.querySelector<HTMLElement>('.te-wrap');
    const before = wrap?.style.transform ?? '';
    /** 글 편집기가 요청해 아직 기다리는 그리기 틀 */
    const editorFrames = () => [...frames.keys()].filter((id) => frameAt.get(id)?.includes('src/app/textedit/')).length;
    try {
      // 보기가 그대로인 보기 바뀜 알림: 다시 놓지 않는다
      view.events.viewChanged();
      flushFrames();
      if (place.mock.calls.length) fails.push(`보기가 그대로인데 자리 맞춤 ${place.mock.calls.length}번`);
      // 확대·이동(카메라가 바뀜) → 보기 바뀜 둘: 다음 틀에 한 번
      setCam({ cx: 40, cy: -20, scale: 2 });
      view.events.viewChanged();
      view.events.viewChanged();
      if (place.mock.calls.length) fails.push('보기 바뀜 알림에서 곧바로 자리 맞춤(다음 틀에 한 번이어야 — 잇단 알림을 한 틀로)');
      flushFrames();
      if (place.mock.calls.length !== 1) fails.push(`확대·이동 뒤 자리 맞춤 ${place.mock.calls.length}번(바람 1)`);
      if ((wrap?.style.transform ?? '') === before) fails.push('확대·이동 뒤에도 편집 상자 자리가 그대로');
      // 닫으면 맞춤 틀을 거둔다: 바뀐 뒤 알림만 받고 닫으면 글 편집기 틀이 남지 않고 자리 맞춤도 없다
      setCam({ cx: 0, cy: 0, scale: 1 });
      view.events.viewChanged();
      ed!.cancel();
      await p;
      const left = editorFrames();
      flushFrames();
      if (left) fails.push(`닫은 뒤 글 편집기가 남긴 그리기 틀 ${left}개`);
      if (place.mock.calls.length !== 1) fails.push(`닫은 뒤 자리 맞춤 ${place.mock.calls.length - 1}번 더`);
    } finally {
      view.camera = cam0;
      view.worldToScreen = w2s0;
      place.mockRestore();
      activeEditor()?.cancel();
    }
    await quiet();
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  // ---------------------------------------------------------------------------
  // 라) 진짜 CadView
  // ---------------------------------------------------------------------------

  it('라) 진짜 CadView(가짜 GL): 확대(휠)·커서·고른 것·그립·스냅·툴팁 덧그림을 한 번씩 그린 뒤 가만히 — 그리기 틀 요청 0(통과 확인)', async () => {
    const { CadView } = await vi.importActual<typeof import('../../src/app/view')>('../../src/app/view');
    const host = document.body.appendChild(document.createElement('div'));
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => gl.noop) as never;
    let v: InstanceType<typeof CadView>;
    try {
      v = new CadView(host);
    } finally {
      HTMLCanvasElement.prototype.getContext = get;
    }
    const fails: string[] = [];
    try {
      const doc = new DocState(1, createNewDocument('metric'), 'idle-view.dxf', 0, 0);
      doc.cameras.set(MODEL_SPACE, { cx: 0, cy: 0, scale: 1 });
      let changed = 0;
      v.on({ move() {}, down() {}, click() {}, drag() {}, dblclick() {}, context() {}, leave() {}, viewChanged: () => void changed++ } as unknown as Parameters<typeof v.on>[0]);
      v.setState(doc);
      flushFrames();
      const scale0 = v.camera().scale;
      v.el.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: 120, clientY: 90, bubbles: true, cancelable: true }));
      if (v.camera().scale === scale0 || !changed) fails.push('휠로 확대해도 카메라·보기 바뀜이 그대로(시험 전제)');
      flushFrames();
      const o = v.overlay;
      o.cursor = { x: 5, y: 5 };
      o.selection = [{ segs: [0, 0, 10, 10] }];
      o.grips = [{ x: 0, y: 0 }, { x: 10, y: 10 }];
      o.snap = { p: { x: 10, y: 10 }, kind: 'end' };
      o.tip = '거리 14.1421';
      v.requestOverlay();
      if (!frames.size) fails.push('덧그림 요청에 그리기 틀이 없음(시험 전제)');
      flushFrames();
      const r = await idle(60_000);
      fails.push(...[...r.tally].filter(([k]) => k.startsWith('requestAnimationFrame')).map(([k, n]) => `CadView 가만히 1분: ${k} ${n}번`));
    } finally {
      v.setState(null);
      flushFrames();
      host.remove();
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) src 글 표
// ---------------------------------------------------------------------------

/**
 * 고리·시계 자리 표(422차): 파일 → requestAnimationFrame 자리 수(typeof 검사 뺌)·이름 붙은 함수를 넘기는 틀 요청·setInterval 자리 수·visibleInterval 자리 수,
 * 그리고 멈춤 길(파일에 있어야 할 글). 새 자리를 더하면 언제 시작하고 언제 멈추는지(입력·일이 끝나면 멈추는지) 판단해 여기에 더한다 — 가만히 있을 때 도는
 * 것은 뜻이 있을 때만(자동 저장 주기·열린 팔레트 폴링). 이름 붙은 함수를 넘기는 틀 요청은 그 함수가 저를 다시 요청하는지 보고 끝이 있을 때만 표에.
 */
const LOOPS: Record<string, { raf?: number; named?: string[]; interval?: number; poll?: number; stop: string[]; why: string }> = {
  'src/app/view.ts': { raf: 2, stop: ['this.raf = 0'], why: '그리기·덧그림 요청 — dirty 깃발로 틀 한 번(요청이 있을 때만)' },
  'src/app/viewlink-app.ts': { raf: 2, stop: [], why: '보기 링크 — 배치 뒤 한 번(두 틀 기다림)' },
  'src/app/blkcmds-palette.ts': { raf: 2, named: ['step', 'step'], poll: 1, stop: ['job !== this.job', 'this.stopPoll()'], why: '미리보기 12개씩(끝 있는 되풀이 — 다 그리거나 다시 그리면 멈춤)·열린 동안 0.8초 폴링(닫으면·숨으면 멈춤)' },
  'src/app/ui/mobileview.ts': { raf: 1, stop: ['this.fitQueued = false'], why: '보기 단추 이름 맞춤 — 한 번' },
  'src/app/textedit/editor.ts': { raf: 1, stop: ['cancelAnimationFrame(this.followRaf)'], why: '글 편집기 — 보기가 바뀔 때 다음 틀 한 번 자리 맞춤(422차 — 전에는 열린 동안 틀마다 고리)' },
  'src/app/ui/layout.ts': { raf: 1, named: ['apply'], stop: ['raf = 0'], why: '화면 자판 높이 맞춤 — 한 번' },
  'src/app/ui/shell.ts': { raf: 1, stop: ['cancelAnimationFrame(this.fitRaf)'], why: '상태 막대 넘침 맞춤 — 한 번' },
  'src/app/refedit-ui.ts': { raf: 1, stop: [], why: '참조 편집 미리보기 — 한 번 그리기' },
  'src/app/autosave.ts': { interval: 1, stop: ['prev.gen === st.gen'], why: '자동 저장 30초 — 앱이 사는 동안(주기는 그대로), 바뀐 것이 없으면 직렬화 0' },
  'src/app/ui/dom.ts': { interval: 1, poll: 1, stop: ['clearInterval(p.id)'], why: 'visibleInterval — 숨으면 멈추고 끄는 함수가 멈춤(394차)' },
  'src/app/designcenter.ts': { poll: 1, stop: ['this.stopPoll()'], why: '디자인센터 0.8초 — 닫으면 멈춤, 서명은 편집 세대' },
  'src/app/refedit.ts': { poll: 1, stop: ['stopTick?.()'], why: '참조 편집 0.25초 — 세션이 끝나면 멈춤' },
  'src/app/xcompare.ts': { poll: 1, stop: ['this.stopTick()'], why: '참조 비교 0.25초 — 닫으면 멈춤' },
  'src/app/compare-session.ts': { poll: 1, stop: ['this.stopTick()'], why: '도면 비교 0.25초 — 닫으면 멈춤' },
};

function srcFiles(dir = join(ROOT, 'src')): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...srcFiles(p));
    else if (/\.ts$/.test(n)) out.push(relative(ROOT, p).split('\\').join('/'));
  }
  return out;
}

describe('마) 고리·시계 자리(src 글)', () => {
  it('requestAnimationFrame·setInterval·visibleInterval 자리 수와 멈춤 길이 표와 같고, 이름 붙은 함수를 넘기는 틀 요청은 표의 것뿐이다', () => {
    const bad: string[] = [];
    const seen = new Set<string>();
    for (const f of srcFiles()) {
      const t = readFileSync(join(ROOT, f), 'utf8');
      const raf = [...t.matchAll(/(?<!typeof )requestAnimationFrame\(/g)].length;
      const named = [...t.matchAll(/requestAnimationFrame\(([A-Za-z_$][\w$]*)\)/g)].map((m) => m[1]!);
      const interval = [...t.matchAll(/setInterval\(/g)].length;
      const poll = [...t.matchAll(/visibleInterval\(/g)].length;
      if (!raf && !interval && !poll) continue;
      seen.add(f);
      const row = LOOPS[f];
      if (!row) {
        bad.push(`${f}: 표에 없는 고리·시계(rAF ${raf}·setInterval ${interval}·visibleInterval ${poll}) — 언제 멈추는지 판단해 LOOPS 표에`);
        continue;
      }
      if ((row.raf ?? 0) !== raf) bad.push(`${f}: requestAnimationFrame ${raf}자리(표 ${row.raf ?? 0})`);
      if ((row.named ?? []).join(',') !== named.join(',')) bad.push(`${f}: 이름 붙은 함수를 넘기는 틀 요청 [${named.join(', ')}](표 [${(row.named ?? []).join(', ')}]) — 저를 다시 요청하는 틀마다 고리인지 판단`);
      if ((row.interval ?? 0) !== interval) bad.push(`${f}: setInterval ${interval}자리(표 ${row.interval ?? 0})`);
      if ((row.poll ?? 0) !== poll) bad.push(`${f}: visibleInterval ${poll}자리(표 ${row.poll ?? 0})`);
      for (const s of row.stop) if (!t.includes(s)) bad.push(`${f}: 멈춤 길 「${s}」 없음(${row.why})`);
    }
    for (const f of Object.keys(LOOPS)) if (!seen.has(f)) bad.push(`${f}: 표에 있는데 고리·시계가 없음`);
    expect(bad, `어긴 것 ${bad.length}: ${bad.join(' / ')}`).toEqual([]);
  });
});

describe('끝', () => {
  it('잡히지 않은 예외가 없다', async () => {
    await quiet();
    expect(unhandled).toEqual([]);
  });
});
