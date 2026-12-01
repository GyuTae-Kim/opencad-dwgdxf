// @vitest-environment jsdom
/**
 * 392차: 확대 입력(브라우저 확대·휠·트랙패드·핀치) 견딤 감사(NC 268·STEP 280·SKP 283차와 같은 주제 — DWG만 도면 캔버스 휠이 앱 몫). 표는 docs/CHANGELOG.md 392차 절.
 * 사용자는 글자·화면을 키우려고 브라우저 확대(Ctrl/⌘ + 휠·Ctrl/⌘ + +·-·0·트랙패드 두 손가락 벌리기 — 브라우저에는 ctrlKey인 wheel로 온다·휴대폰 두 손가락 벌리기)를 쓴다.
 * 가) 앱이 브라우저 확대를 막지 않는다: 리본·도면 탭·배치 탭·상태 막대·팔레트·명령행·처음 화면·대화 상자 위 Ctrl+휠, 어디서나 Ctrl/⌘ + +·=·-(숫자판 포함),
 *     처음 화면(연 도면 없음)의 Ctrl/⌘+0(392차가 고침 — 전에는 전체 화면을 불러 브라우저 확대 되돌리기를 먹었다). 대화 상자의 Ctrl+0도 브라우저 몫.
 *     도면 캔버스 위 Ctrl+휠(도면 확대)·도면 화면의 Ctrl+0(화면 정리 — AutoCAD 꼴)은 앱 몫 그대로.
 * 나) 줄·쪽 단위 휠(deltaMode 1·2)의 한 칸 확대량이 픽셀 휠과 같은 꼴 — 한 칸에 수십 배도 거의 0도 아니다(392차가 고침 — Ctrl+쪽 단위 한 칸 20배),
 *     도면 탭·상태 막대의 줄·쪽 단위 휠 가로 넘김도 픽셀 휠과 같은 꼴(392차가 고침 — 전에는 줄 단위 한 칸 3px).
 * 다) 아주 큰 delta(빠른 휠·운영 체제 한 칸 100줄)·트랙패드 관성 수십 번·Shift+휠에도 카메라 배율이 유한·양수이고 한 사건 확대는 4배 안,
 *     같은 크기 반대 사건으로 제자리(392차가 고침 — 전에는 한 사건에 수십억 배로 도면이 점이 되거나 배율 끝(1e-12)에 붙어 반대 사건이 다른 끝(1e12)으로 갔다).
 * 라) touch-action: none은 그리기 캔버스·팔레트 손잡이에만(392차가 고침 — 전에는 도면 칸 전체라 그 안에 붙는 빠른 특성·비교·참조 편집 띠 위
 *     두 손가락 벌리기가 쪽 확대도 도면 확대도 하지 않았다), viewport는 확대를 막지 않는다(정적 글).
 * 진짜 시작 길(src/editor.ts startEditor — keyrepeat384 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음). 캔버스 휠은 진짜 CadView(vi.importActual — inputswitch391 꼴).
 * 파일 끝 시계 정리는 tests/setup.ts(391차)가 맡는다. 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { dialog } from '../../src/app/ui/dom';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것(캔버스 휠 시험의 진짜 CadView만 쓴다) */
const gl = vi.hoisted(() => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return { noop };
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
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(keyrepeat384 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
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
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 대화 상자·메뉴는 진짜. 알림(toast)만 가짜
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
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

let app: App;

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번 — keyrepeat384 꼴)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  expect(unhandled).toEqual([]);
});

function press(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(ev);
  return ev;
}
function wheel(target: EventTarget, init: WheelEventInit): WheelEvent {
  const ev = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: 400, clientY: 300, ...init });
  target.dispatchEvent(ev);
  return ev;
}
function blurAll(): void {
  (document.activeElement as HTMLElement | null)?.blur?.();
}
const q = (sel: string) => document.querySelector(sel) as HTMLElement;

/** 브라우저 확대 키(Ctrl 꼴과 ⌘ 꼴 — 미국 자판 + 는 Shift+=, 숫자판 +·-) */
const ZOOM_KEYS: [string, KeyboardEventInit][] = [
  ['Ctrl+=', { key: '=', code: 'Equal', ctrlKey: true }],
  ['Ctrl++', { key: '+', code: 'Equal', ctrlKey: true, shiftKey: true }],
  ['Ctrl+-', { key: '-', code: 'Minus', ctrlKey: true }],
  ['Ctrl+숫자판+', { key: '+', code: 'NumpadAdd', ctrlKey: true }],
  ['Ctrl+숫자판-', { key: '-', code: 'NumpadSubtract', ctrlKey: true }],
  ['⌘+=', { key: '=', code: 'Equal', metaKey: true }],
  ['⌘+-', { key: '-', code: 'Minus', metaKey: true }],
];
/** 브라우저 확대 되돌리기 키 */
const RESET_KEYS: [string, KeyboardEventInit][] = [
  ['Ctrl+0', { key: '0', code: 'Digit0', ctrlKey: true }],
  ['Ctrl+숫자판0', { key: '0', code: 'Numpad0', ctrlKey: true }],
  ['⌘+0', { key: '0', code: 'Digit0', metaKey: true }],
];

// ---------------------------------------------------------------------------
// 가) 브라우저 확대를 막지 않는다
// ---------------------------------------------------------------------------

describe('가) 브라우저 확대(Ctrl/⌘ + 휠·+·-·0)를 앱이 막지 않는다', () => {
  it('처음 화면(연 도면 없음): 확대 키·되돌리기 키·Ctrl+휠·트랙패드 벌리기를 먹지 않고 명령도 돌리지 않는다', async () => {
    const run = vi.spyOn(app, 'run').mockImplementation(async () => {});
    const bad: string[] = [];
    try {
      blurAll();
      const start = q('.start');
      if (app.active || !start || start.hidden) bad.push('처음 화면이 아님');
      const btn = start?.querySelector('button') ?? start;
      for (const [where, t] of [['본문', document.body], ['처음 화면', start], ['처음 화면 단추', btn]] as [string, EventTarget][]) {
        for (const [name, init] of [...ZOOM_KEYS, ...RESET_KEYS]) {
          run.mockClear();
          if (press(t, init).defaultPrevented) bad.push(`${where} ${name}: 기본 동작(브라우저 확대)을 막음`);
          if (run.mock.calls.length) bad.push(`${where} ${name}: 명령 ${run.mock.calls.map((c) => c[0]).join(',')}`);
        }
        for (const [name, init] of [
          ['Ctrl+휠', { ctrlKey: true, deltaY: -100 }],
          ['트랙패드 벌리기', { ctrlKey: true, deltaY: -4 }],
          ['⌘+휠', { metaKey: true, deltaY: -100 }],
        ] as [string, WheelEventInit][])
          if (wheel(t, init).defaultPrevented) bad.push(`${where} ${name}: 기본 동작을 막음`);
      }
      await quiet();
    } finally {
      run.mockRestore();
    }
    expect(bad).toEqual([]);
  });

  it('도면을 연 뒤: 리본·도면 탭·배치 탭·상태 막대·팔레트·명령행·대화 상자 위 Ctrl+휠과 확대 키는 브라우저 몫, Ctrl/⌘+0은 도면 화면에서 화면 정리·대화 상자에서는 브라우저 몫', async () => {
    const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
    expect(await app.openFile('zoom.dxf', b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, 'sample')).toBeTruthy();
    await quiet();
    const run = vi.spyOn(app, 'run').mockImplementation(async () => {});
    const bad: string[] = [];
    // 도면 탭은 넘치는 꼴(세로 휠을 가로 넘김으로 바꾸는 자리 — Ctrl이면 넘겨야 한다)
    const tabs = q('.filetabs');
    let left = 0;
    Object.defineProperty(tabs, 'scrollWidth', { configurable: true, get: () => 2000 });
    Object.defineProperty(tabs, 'clientWidth', { configurable: true, get: () => 500 });
    Object.defineProperty(tabs, 'scrollLeft', { configurable: true, get: () => left, set: (v: number) => void (left = v) });
    try {
      if (!app.active || !q('.start')?.hidden) bad.push('도면 화면이 아님');
      const targets: [string, EventTarget][] = [
        ['리본', q('.ribbon')],
        ['리본 탭', q('.ribbon-tabs')],
        ['도면 탭(넘침)', tabs],
        ['배치 탭', q('.layouttabs')],
        ['상태 막대', q('.statusbar')],
        ['팔레트', q('.palette')],
        ['명령행', app.cmd.input],
      ];
      for (const [where, t] of targets) {
        if (!t) {
          bad.push(`${where} 없음`);
          continue;
        }
        for (const [name, init] of [
          ['Ctrl+휠', { ctrlKey: true, deltaY: -100 }],
          ['트랙패드 벌리기', { ctrlKey: true, deltaY: -4 }],
          ['줄 단위 Ctrl+휠', { ctrlKey: true, deltaY: -3, deltaMode: 1 }],
        ] as [string, WheelEventInit][])
          if (wheel(t, init).defaultPrevented) bad.push(`${where} ${name}: 기본 동작을 막음`);
        for (const [name, init] of ZOOM_KEYS) {
          run.mockClear();
          if (press(t, init).defaultPrevented) bad.push(`${where} ${name}: 기본 동작을 막음`);
          if (run.mock.calls.length) bad.push(`${where} ${name}: 명령 ${run.mock.calls.map((c) => c[0]).join(',')}`);
        }
      }
      if (left !== 0) bad.push(`도면 탭이 Ctrl+휠로 넘어감(${left})`);
      // 도면 화면의 Ctrl+0은 화면 정리(AutoCAD 꼴 — 앱 몫 그대로)
      for (const [where, t] of [['도면(본문)', document.body], ['명령행', app.cmd.input]] as [string, EventTarget][]) {
        blurAll();
        run.mockClear();
        const ev = press(t, RESET_KEYS[0]![1]);
        if (!ev.defaultPrevented || run.mock.calls[0]?.[0] !== 'CLEANSCREENON') bad.push(`${where} Ctrl+0: 화면 정리가 아님(${ev.defaultPrevented} ${run.mock.calls.map((c) => c[0]).join(',')})`);
      }
      // 모달 대화 상자 안: 확대·되돌리기 키도 Ctrl+휠도 브라우저 몫
      const back = dialog('확대 시험', '본문');
      const inBox = back.querySelector('button') as HTMLButtonElement;
      inBox.focus();
      for (const [name, init] of [...ZOOM_KEYS, ...RESET_KEYS]) {
        run.mockClear();
        if (press(inBox, init).defaultPrevented) bad.push(`대화 상자 ${name}: 기본 동작을 막음`);
        if (run.mock.calls.length) bad.push(`대화 상자 ${name}: 명령 ${run.mock.calls.map((c) => c[0]).join(',')}`);
      }
      if (wheel(inBox, { ctrlKey: true, deltaY: -100 }).defaultPrevented) bad.push('대화 상자 Ctrl+휠: 기본 동작을 막음');
      back.remove();
      blurAll();
      await quiet();
    } finally {
      for (const k of ['scrollWidth', 'clientWidth', 'scrollLeft']) Reflect.deleteProperty(tabs, k);
      run.mockRestore();
    }
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 탭·상태 막대의 줄·쪽 단위 휠
// ---------------------------------------------------------------------------

describe('나) 도면 탭·상태 막대의 휠 가로 넘김', () => {
  it('줄 단위(deltaMode 1)·쪽 단위(2) 한 칸이 픽셀 휠 한 칸(100px)과 같은 꼴로 넘어간다 — 거의 0이 아니다', () => {
    const bad: string[] = [];
    for (const sel of ['.filetabs', '.statusbar']) {
      const el = q(sel);
      let left = 0;
      Object.defineProperty(el, 'scrollWidth', { configurable: true, get: () => 4000 });
      Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 500 });
      Object.defineProperty(el, 'scrollLeft', { configurable: true, get: () => left, set: (v: number) => void (left = v) });
      try {
        const step = (init: WheelEventInit): { moved: number; prevented: boolean } => {
          left = 1000;
          const ev = wheel(el, init);
          return { moved: left - 1000, prevented: ev.defaultPrevented };
        };
        const px = step({ deltaY: 100 });
        const line = step({ deltaY: 3, deltaMode: 1 });
        const page = step({ deltaY: 1, deltaMode: 2 });
        if (px.moved !== 100 || !px.prevented) bad.push(`${sel} 픽셀 한 칸: ${JSON.stringify(px)}`);
        if (line.moved < 50 || line.moved > 200 || !line.prevented) bad.push(`${sel} 줄 단위 한 칸(3줄)이 ${line.moved}px(픽셀 한 칸 100px)`);
        if (page.moved < 100 || page.moved > 500 || !page.prevented) bad.push(`${sel} 쪽 단위 한 칸이 ${page.moved}px(칸 너비 500px)`);
        const back = step({ deltaY: -3, deltaMode: 1 });
        if (back.moved !== -line.moved) bad.push(`${sel} 줄 단위 반대 칸: ${back.moved}`);
        const ctrl = step({ deltaY: 3, deltaMode: 1, ctrlKey: true });
        if (ctrl.moved || ctrl.prevented) bad.push(`${sel} Ctrl+줄 단위 휠이 넘기거나 막음(브라우저 확대 몫)`);
        const side = step({ deltaX: 3, deltaY: 1, deltaMode: 1 });
        if (side.moved || side.prevented) bad.push(`${sel} 가로 휠(트랙패드 옆 밀기)을 가로챔`);
      } finally {
        for (const k of ['scrollWidth', 'clientWidth', 'scrollLeft']) Reflect.deleteProperty(el, k);
      }
    }
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 가·나·다) 도면 캔버스 휠 — 진짜 CadView
// ---------------------------------------------------------------------------

type View = InstanceType<typeof import('../../src/app/view').CadView>;
const CAM0 = { cx: 100, cy: 50, scale: 2 };
/** 커서 자리(캔버스 800×600의 가운데가 아닌 곳 — 커서 아래 점을 고정하는 확대에서 가운데 좌표도 바뀌게) */
const AT = { clientX: 600, clientY: 150 };
async function makeView(): Promise<View> {
  const { CadView } = await vi.importActual<typeof import('../../src/app/view')>('../../src/app/view');
  const host = document.body.appendChild(document.createElement('div'));
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => gl.noop) as never;
  let v: View;
  try {
    v = new CadView(host);
  } finally {
    HTMLCanvasElement.prototype.getContext = get;
  }
  Object.defineProperty(v.el, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => ({}) }),
  });
  v.resize();
  const st = new DocState(1, createNewDocument('metric'), 't.dxf', 0, 0);
  st.cameras.set(MODEL_SPACE, { ...CAM0 });
  v.setState(st);
  return v;
}
function dropView(v: View): void {
  v.setState(null);
  v.el.parentElement?.remove();
  frames.clear();
}
const finite = (c: { cx: number; cy: number; scale: number }) => Number.isFinite(c.cx) && Number.isFinite(c.cy) && Number.isFinite(c.scale) && c.scale > 0;
const show = (c: { cx: number; cy: number; scale: number }) => `(${c.cx.toPrecision(6)}, ${c.cy.toPrecision(6)}) × ${c.scale.toPrecision(6)}`;

describe('가·나·다) 도면 캔버스 휠(진짜 CadView)', () => {
  it('한 칸 확대량: 픽셀·줄·쪽 단위와 Ctrl(트랙패드 핀치·Ctrl+휠)이 모두 1.02~4배 — 수십 배도 거의 0도 아니다, 캔버스 위에서는 도면 확대(기본 동작 막음 — CAD)', async () => {
    const v = await makeView();
    const bad: string[] = [];
    const got: string[] = [];
    for (const ctrlKey of [false, true])
      for (const [name, deltaMode, deltaY] of [
        ['픽셀 100', 0, 100],
        ['줄 3', 1, 3],
        ['줄 1', 1, 1],
        ['쪽 1', 2, 1],
      ] as [string, number, number][]) {
        const label = `${ctrlKey ? 'Ctrl+' : ''}${name}`;
        v.setViewCamera({ ...CAM0 });
        const ev = wheel(v.el, { deltaY: -deltaY, deltaMode, ctrlKey });
        const f = v.camera().scale / CAM0.scale;
        got.push(`${label} ${f.toFixed(3)}`);
        if (!ev.defaultPrevented) bad.push(`${label}: 캔버스 위 휠이 도면 확대가 아님(기본 동작을 막지 않음)`);
        if (!(f >= 1.02 && f <= 4 + 1e-9)) bad.push(`${label}: 한 칸 ${f.toPrecision(4)}배(1.02~4배여야)`);
      }
    // 픽셀·줄 단위 한 칸이 같은 꼴(줄 3 ≈ 픽셀 100 — 마우스 한 칸)
    const n = (s: string) => Number(got.find((g) => g.startsWith(`${s} `))?.split(' ').at(-1));
    for (const p of ['', 'Ctrl+']) {
      const r = Math.log(n(`${p}줄 3`)) / Math.log(n(`${p}픽셀 100`));
      if (!(r > 0.5 && r < 2)) bad.push(`${p}줄 3 / 픽셀 100 확대 비가 ${r.toFixed(2)}(${got.join(' · ')})`);
    }
    dropView(v);
    expect(bad).toEqual([]);
  });

  it('아주 큰 delta·트랙패드 관성 수십 번·Shift+휠: 배율이 유한·양수, 한 사건 4배 안, 같은 크기 반대 사건으로 제자리', async () => {
    const v = await makeView();
    const bad: string[] = [];
    // 같은 사건을 한 번 보내고 반대로 한 번: 한 사건 배율·유한·제자리
    for (const [name, init] of [
      ['픽셀 1000(빠른 휠)', { deltaY: 1000 }],
      ['픽셀 3300(운영 체제 한 칸 100줄)', { deltaY: 3300 }],
      ['픽셀 10000', { deltaY: 10000 }],
      ['줄 100', { deltaY: 100, deltaMode: 1 }],
      ['쪽 10', { deltaY: 10, deltaMode: 2 }],
      ['Ctrl+픽셀 10000(핀치 드라이버)', { deltaY: 10000, ctrlKey: true }],
      ['Ctrl+쪽 3', { deltaY: 3, deltaMode: 2, ctrlKey: true }],
      ['픽셀 −10000(확대 쪽 먼저)', { deltaY: -10000 }],
    ] as [string, WheelEventInit][]) {
      v.setViewCamera({ ...CAM0 });
      wheel(v.el, { ...AT, ...init });
      const out = { ...v.camera() };
      wheel(v.el, { ...AT, ...init, deltaY: -(init.deltaY ?? 0) });
      const back = { ...v.camera() };
      const f = out.scale / CAM0.scale;
      if (!finite(out) || !finite(back)) bad.push(`${name}: 카메라가 유한하지 않음 ${show(out)} → ${show(back)}`);
      if (!(f >= 0.25 - 1e-12 && f <= 4 + 1e-9)) bad.push(`${name}: 한 사건에 ${f.toPrecision(4)}배(4배 안이어야 — 도면이 점이 되거나 한없이 커짐)`);
      if (Math.abs(back.scale / CAM0.scale - 1) > 1e-9 || Math.abs(back.cx - CAM0.cx) > 1e-6 || Math.abs(back.cy - CAM0.cy) > 1e-6)
        bad.push(`${name}: 반대 사건 뒤 제자리가 아님 ${show(back)}(처음 ${show(CAM0)})`);
    }
    // 트랙패드 관성(작은 delta 수십 번) — 휠·핀치 모두, 같은 수만큼 반대로 하면 제자리
    for (const [name, init, times] of [
      ['관성 휠 8 × 40', { deltaY: 8 }, 40],
      ['관성 핀치 3 × 40', { deltaY: 3, ctrlKey: true }, 40],
      ['빠른 휠 1000 × 10', { deltaY: 1000 }, 10],
    ] as [string, WheelEventInit, number][]) {
      v.setViewCamera({ ...CAM0 });
      let broke = '';
      for (let i = 0; i < times; i++) {
        wheel(v.el, { ...AT, ...init });
        if (!finite(v.camera())) broke ||= `${i + 1}번째 ${show(v.camera())}`;
      }
      const far = { ...v.camera() };
      for (let i = 0; i < times; i++) wheel(v.el, { ...AT, ...init, deltaY: -(init.deltaY ?? 0) });
      const back = { ...v.camera() };
      if (broke) bad.push(`${name}: 카메라가 깨짐 ${broke}`);
      if (!finite(far) || Math.abs(back.scale / CAM0.scale - 1) > 1e-6) bad.push(`${name}: 반대로 같은 수 뒤 배율 ${back.scale}(처음 ${CAM0.scale}, 가장 멀리 ${far.scale})`);
    }
    // Shift+휠(macOS·Firefox — deltaY 0, deltaX만): 카메라 그대로·유한, 기본 동작은 막음(캔버스는 넘길 것이 없음)
    v.setViewCamera({ ...CAM0 });
    const sh = wheel(v.el, { ...AT, deltaX: 120, deltaY: 0, shiftKey: true });
    const c = v.camera();
    if (!finite(c) || c.scale !== CAM0.scale || Math.abs(c.cx - CAM0.cx) > 1e-9 || Math.abs(c.cy - CAM0.cy) > 1e-9) bad.push(`Shift+휠: 카메라가 바뀜 ${show(c)}`);
    if (!sh.defaultPrevented) bad.push('Shift+휠: 캔버스 위 기본 동작을 막지 않음');
    dropView(v);
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) touch-action·viewport(정적 글)
// ---------------------------------------------------------------------------

describe('라) 휴대폰 두 손가락 벌리기', () => {
  it('touch-action: none은 그리기 캔버스·팔레트 손잡이에만(도면 칸 안 띠·패널·처음 화면은 쪽 확대), viewport는 확대를 막지 않는다', () => {
    const bad: string[] = [];
    const css = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const none: string[] = [];
    const stack: string[] = [];
    let start = 0;
    for (let k = 0; k < css.length; k++) {
      const c = css[k];
      if (c === '{') {
        stack.push(css.slice(start, k).trim());
        start = k + 1;
      } else if (c === '}') {
        const head = stack.pop() ?? '';
        if (!head.startsWith('@') && /touch-action\s*:\s*none/.test(css.slice(start, k))) none.push(...head.split(',').map((s) => s.trim()));
        start = k + 1;
      }
    }
    const allowed = ['.drawing canvas', '.palette-resize'];
    for (const s of none) if (!allowed.includes(s)) bad.push(`touch-action: none이 ${s}에 — 그 안 패널·띠 위 두 손가락 벌리기가 쪽을 키우지 못함`);
    if (!none.includes('.drawing canvas')) bad.push(`그리기 캔버스에 touch-action: none이 없음(손가락 확대·끌기가 앱 몫이어야 — 지금 ${none.join(', ')})`);
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    const vp = /<meta\s+name="viewport"\s+content="([^"]*)"/.exec(html)?.[1] ?? '';
    if (!/width=device-width/.test(vp)) bad.push(`viewport가 없거나 다름: ${vp}`);
    if (/user-scalable\s*=\s*(no|0)|maximum-scale|minimum-scale/.test(vp)) bad.push(`viewport가 확대를 막음: ${vp}`);
    expect(bad).toEqual([]);
  });
});
