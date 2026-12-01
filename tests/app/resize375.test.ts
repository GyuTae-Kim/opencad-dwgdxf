// @vitest-environment jsdom
/**
 * 375차: 화면 크기 바뀜 견딤 감사(STEP 261·SKP 263·NC 247차와 같은 주제 — 휴대폰 쪽 기능 견딤). 표는 docs/CHANGELOG.md 375차 절.
 * 작업하는 도중 화면 크기가 바뀌어도(휴대폰을 돌림·화면 나누기·창 크기 바꾸기·소프트 키보드가 뜨고 내려감·좁은 화면 ↔ 넓은 화면 경계) —
 * 가) 열린 바로 가기 메뉴(ui/dom.ts showMenu)는 새 보이는 영역 안으로 다시 놓인다(375차가 고침 — 전에는 연 때의 자리에 남아,
 *     넓은 창 오른쪽 아래에 연 메뉴가 휴대폰을 세로로 돌리거나 소프트 키보드가 올라오면 창 밖·자판 밑에 남았다).
 * 나) 머리를 끌어 옮긴 블록 팔레트·디자인센터는 새 창 안으로(375차가 고침 — 끌기와 같은 한계. 전에는 넓은 창 오른쪽으로 옮긴 채 좁아지면
 *     머리(끌기·닫기 단추)가 창 밖에 남았다).
 * 다) 오른쪽 팔레트의 저장한 폭이 지금 창에 넘치면 창 안으로 줄여 보인다(375차가 고침 — 그리기 영역을 팔레트 최소 폭만큼 남김, 창이 넓어지면 저장한 폭).
 * 라) 그리기 영역 캔버스(view.ts CadView — ResizeObserver)는 새 크기·화소 배율에 맞고 보던 화면 가운데·확대가 그대로다.
 * 마) 소프트 키보드(layout.ts watchViewport — visualViewport)가 뜨고 내려가는 사이 돌림이 겹쳐도 CSS 변수(--vvh·--kb-lift)가 맞고, 잇단 알림은 그리기 틀 하나.
 * 바) 상태 막대 맞춤(shell.ts ResizeObserver → scheduleFitStatus)은 좁음 ↔ 넓음 경계를 넘을 때 항목을 잃지 않는다(숨긴 것은 「⋯」 메뉴에).
 * 사) 겹침 리본 경계·글 편집기 도구 막대(textedit — window resize → place)·진행 중인 명령이 돌림 뒤에도 맞고, 메뉴·팔레트를 되풀이해 열고 닫아도
 *     크기 듣개가 쌓이지 않으며, 잡히지 않은 예외가 없다.
 * 진짜 시작 길(src/editor.ts startEditor — listeners364 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음). jsdom은 레이아웃이 없어 자리는 앱이 읽는 값
 * (getBoundingClientRect·clientWidth 가짜 — 메뉴 200×150, 떠 있는 팔레트 기본 자리, 상태 막대 항목 60px)으로 본다. 창 크기·visualViewport·ResizeObserver·
 * matchMedia·그리기 틀·화소 배율은 가짜 — 끝에 원래 서술자로.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import type { Shell } from '../../src/app/ui/shell';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 그리기 틀(GL) 대신: resize 인자만 적고 나머지는 아무것도 하지 않는다(touchtile243 꼴) */
const gl = vi.hoisted(() => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return { noop, resize: [] as number[][] };
});
vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      return new Proxy({}, { get: (_t, k) => (k === 'resize' ? (...a: number[]) => void gl.resize.push(a) : typeof k === 'symbol' || k === 'then' ? undefined : () => gl.noop) });
    }
  },
}));
vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 앱은 가짜 화면(라)의 캔버스 시험만 진짜 CadView — vi.importActual). 블록 팔레트가 닫을 때 떼는 듣기(removeEventListener)를 더한다
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(listeners364 꼴 — 장면은 짓지 않는다)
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
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 메뉴(showMenu·closeMenu)는 진짜. 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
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

const win = window as unknown as { innerWidth: number; innerHeight: number; devicePixelRatio: number };
/** 가짜 visualViewport: 소프트 키보드가 가리면 height가 줄고 resize, 화면이 밀리면 scroll */
const vv = Object.assign(new EventTarget(), { width: 1300, height: 800, offsetTop: 0, offsetLeft: 0, scale: 1 });

/** 창을 w×h로(돌림·창 크기 바꾸기). kb는 소프트 키보드가 가린 높이 — 창 resize 뒤 visualViewport resize(브라우저 차례) */
function rotate(w: number, h: number, kb = 0): void {
  win.innerWidth = w;
  win.innerHeight = h;
  vv.width = w;
  vv.height = h - kb;
  window.dispatchEvent(new Event('resize'));
  vv.dispatchEvent(new Event('resize'));
}
/** 소프트 키보드만 뜨고 내려감(창 크기는 그대로 — iOS·안드로이드 기본) */
function keyboard(kb: number): void {
  vv.height = win.innerHeight - kb;
  vv.dispatchEvent(new Event('resize'));
}

// ResizeObserver: 관찰자마다 지켜보는 칸을 적고, notify로 그 칸의 크기 바뀜을 알린다
const observers: { cb: ResizeObserverCallback; targets: Element[]; self: object }[] = [];
class FakeResizeObserver {
  private readonly rec: { cb: ResizeObserverCallback; targets: Element[]; self: object };
  constructor(cb: ResizeObserverCallback) {
    this.rec = { cb, targets: [], self: this };
    observers.push(this.rec);
  }
  observe(t: Element): void {
    this.rec.targets.push(t);
  }
  unobserve(): void {}
  disconnect(): void {
    this.rec.targets.length = 0;
  }
}
function notify(el: Element): number {
  let n = 0;
  for (const o of observers)
    if (o.targets.includes(el)) {
      o.cb([{ target: el } as unknown as ResizeObserverEntry], o.self as ResizeObserver);
      n++;
    }
  return n;
}

// 그리기 틀(rAF): 모아 두었다가 flushFrames로 돌린다(cancelAnimationFrame은 지운다)
let frameSeq = 0;
const frames = new Map<number, FrameRequestCallback>();
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.size; i++) {
    const list = [...frames.values()];
    frames.clear();
    for (const f of list) f(0);
  }
}

// 자리: 칸마다 넣은 값, 없으면 메뉴(200×150 — 지금 style 자리)·떠 있는 팔레트(CSS 기본 자리 right 12·top 120)·상태 막대 항목(60px)
type Box = { left?: number; top?: number; width?: number; height?: number };
const rects = new Map<Element, () => Box>();
const px = (s: string) => parseFloat(s) || 0;
let statusW = 0;
function statusWidth(el: HTMLElement): number {
  if (el.classList.contains('statusbar')) return statusW;
  for (let e: HTMLElement | null = el; e && !e.classList.contains('statusbar'); e = e.parentElement) if (e.hidden || e.classList.contains('st-hidden') || e.style.display === 'none') return 0;
  if (el.classList.contains('status-spacer')) return 0;
  return el.classList.contains('status-sep') ? 9 : 60;
}
function fakeRect(this: Element): DOMRect {
  const el = this as HTMLElement;
  const s = el.style;
  const f = rects.get(el);
  let r: Box = {};
  if (f) r = f();
  else if (el.classList?.contains('menu')) r = { left: px(s.left), top: px(s.top), width: 200, height: 150 };
  else if (el.classList?.contains('bp-panel') || el.classList?.contains('dc-panel')) {
    const w = el.classList.contains('bp-panel') ? 340 : 700;
    r = { left: s.left ? px(s.left) : win.innerWidth - 12 - w, top: s.top ? px(s.top) : 120, width: w, height: 400 };
  } else if (el.closest?.('.statusbar')) r = { width: statusWidth(el) };
  const left = r.left ?? 0;
  const top = r.top ?? 0;
  const width = r.width ?? 0;
  const height = r.height ?? 0;
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}
/** 메뉴·팔레트의 style 자리 [left, top] */
const at = (el: HTMLElement): [number, number] => [px(el.style.left), px(el.style.top)];

// 살아 있는 창·visualViewport의 resize·scroll 듣기(대상|사건 → 처리기 — 같은 처리기는 하나)
const live = new Map<string, Set<unknown>>();
function track(who: string, t: EventTarget): void {
  const add = t.addEventListener;
  const rm = t.removeEventListener;
  patch(t, 'addEventListener', function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | AddEventListenerOptions) {
    if (fn && (type === 'resize' || type === 'scroll')) {
      const k = `${who}|${type}`;
      if (!live.has(k)) live.set(k, new Set());
      live.get(k)!.add(fn);
    }
    return add.call(this, type, fn, o);
  });
  patch(t, 'removeEventListener', function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | EventListenerOptions) {
    if (fn) live.get(`${who}|${type}`)?.delete(fn);
    return rm.call(this, type, fn, o);
  });
}
const listenerCounts = () => Object.fromEntries([...live].map(([k, s]) => [k, s.size]));

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);
const sample = () => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const esc = () => new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

let app: App;
let shell: Shell;
const viewEvents = () => (app.view as unknown as { events: Record<string, (...a: unknown[]) => void> }).events;
/** 도면 위 오른쪽 누르기(CadView가 넘기는 context 처리기 — listeners364 꼴) */
function contextAt(x: number, y: number): void {
  viewEvents().context!({ x, y }, { x, y }, new MouseEvent('contextmenu', { clientX: x, clientY: y }));
}
/** 끌기(포인터 사건 — 떠 있는 팔레트 머리) */
function pointer(t: Element, type: string, x: number, y: number): void {
  const ev = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pointerId', { value: 1 });
  t.dispatchEvent(ev);
}

beforeAll(async () => {
  // 여는 길·보기 모드 안내가 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'getBoundingClientRect', fakeRect);
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(globalThis, 'ResizeObserver', FakeResizeObserver);
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  patch(window, 'innerWidth', 1300);
  patch(window, 'innerHeight', 800);
  patch(window, 'devicePixelRatio', 1);
  patch(window, 'visualViewport', vv);
  track('window', window);
  track('vv', vv);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  // 다) 넓은 화면에서 끌어 둔 팔레트 폭(저장 한도 900)
  localStorage.setItem('opencad.palette.width', '900');
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  shell = app.ui as unknown as Shell;
  await settle();
  expect(await app.openFile('opencad-sample.dxf', sample(), 'sample')).toBeTruthy();
  await settle();
  flushFrames();
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  // 창 크기 바뀜 뒤 150ms에 도는 리본 다시 그리기·상태 막대 맞춤(shell.ts)이 끝나길 시간으로 한 번 기다린다
  await new Promise((r) => setTimeout(r, 200));
  flushFrames();
  document.body.replaceChildren();
  localStorage.removeItem('opencad.palette.width');
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

// ---------------------------------------------------------------------------
// 가) 열린 바로 가기 메뉴
// ---------------------------------------------------------------------------

describe('가) 열린 바로 가기 메뉴(ui/dom.ts showMenu) — 크기가 바뀌면 새 보이는 영역 안으로(375차가 고침)', () => {
  it('넓은 창 오른쪽 아래에 연 메뉴가 돌림(가로 → 세로)·소프트 키보드·자판이 뜬 채 돌림에 창 밖·자판 밑에 남지 않는다', async () => {
    rotate(1300, 800);
    contextAt(1250, 700);
    await settle();
    const m = document.querySelector<HTMLElement>('.menu')!;
    expect(m).not.toBeNull();
    // 연 때: 메뉴(가짜 200×150)가 창 안 — 1300 − 200 − 4, 800 − 150 − 4
    expect(at(m)).toEqual([1096, 646]);
    // 세로로 돌림(400×800): 오른쪽 끝이 창 안
    rotate(400, 800);
    expect(m.isConnected).toBe(true);
    expect(at(m)).toEqual([196, 646]);
    // 소프트 키보드가 350px를 가림(보이는 높이 450): 아래 끝이 보이는 영역 안(450 − 150 − 4)
    keyboard(350);
    expect(at(m)).toEqual([196, 296]);
    // 자판이 뜬 채 가로로 돌림(800×400, 250 가림 → 보이는 높이 150 — 메뉴보다 낮음): 위 여백 4(메뉴는 CSS max-height로 그 안에서 스크롤)
    rotate(800, 400, 250);
    expect(at(m)).toEqual([196, 4]);
    keyboard(0);
    rotate(1300, 800);
    expect(at(m)).toEqual([196, 4]);
    // 닫기는 그대로(Esc)
    m.dispatchEvent(esc());
    expect(document.querySelector('.menu')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 나) 끌어 옮긴 떠 있는 팔레트
// ---------------------------------------------------------------------------

describe('나) 머리를 끌어 옮긴 블록 팔레트·디자인센터 — 창이 줄면 끌기와 같은 한계로 창 안에(375차가 고침)', () => {
  it('블록 팔레트(BLOCKSPALETTE): 넓은 창 오른쪽 아래로 옮긴 뒤 세로·가로로 돌려도 머리가 창 안(왼쪽 ≤ 폭 − 80, 위 ≤ 높이 − 40)', async () => {
    rotate(1300, 800);
    void app.run('BLOCKSPALETTE');
    await settle();
    const el = document.querySelector<HTMLElement>('.bp-panel')!;
    expect(el).not.toBeNull();
    const head = el.querySelector('.bp-head')!;
    // 기본 자리(1300 − 12 − 340 = 948, 120)에서 머리를 (1000,130) → (1250,600)으로 끎: 1250 − 52, 600 − 10
    pointer(head, 'pointerdown', 1000, 130);
    pointer(head, 'pointermove', 1250, 600);
    pointer(head, 'pointerup', 1250, 600);
    expect(at(el)).toEqual([1198, 590]);
    rotate(400, 800);
    expect(at(el)).toEqual([320, 590]);
    rotate(800, 400);
    expect(at(el)).toEqual([320, 360]);
    rotate(1300, 800);
    expect(at(el)).toEqual([320, 360]);
    void app.run('BLOCKSPALETTECLOSE');
    await settle();
    expect(document.querySelector('.bp-panel')).toBeNull();
  });

  it('디자인센터(ADCENTER): 같은 꼴', async () => {
    rotate(1300, 800);
    void app.run('ADCENTER');
    await settle();
    const el = document.querySelector<HTMLElement>('.dc-panel')!;
    expect(el).not.toBeNull();
    const head = el.querySelector('.dc-head')!;
    // 기본 자리(1300 − 12 − 700 = 588, 120)에서 (600,130) → (1250,600): 왼쪽은 끌기 한계 1300 − 80
    pointer(head, 'pointerdown', 600, 130);
    pointer(head, 'pointermove', 1250, 600);
    pointer(head, 'pointerup', 1250, 600);
    expect(at(el)).toEqual([1220, 590]);
    rotate(400, 800);
    expect(at(el)).toEqual([320, 590]);
    rotate(800, 400);
    expect(at(el)).toEqual([320, 360]);
    void app.run('ADCENTER');
    await settle();
    expect(document.querySelector('.dc-panel')).toBeNull();
    rotate(1300, 800);
  });
});

// ---------------------------------------------------------------------------
// 다) 오른쪽 팔레트 폭
// ---------------------------------------------------------------------------

describe('다) 오른쪽 팔레트(ui/palettes.ts)의 저장한 폭 — 지금 창에 넘치면 창 안으로(375차가 고침)', () => {
  it('저장한 폭 900px: 창이 800px(옆 팔레트)로 줄면 560px(그리기 영역에 팔레트 최소 폭 240 남김), 다시 넓어지면 900px', () => {
    rotate(1300, 800);
    const el = shell.palette.el;
    expect(el.style.getPropertyValue('--palette-w')).toBe('900px');
    rotate(800, 1280);
    expect(el.style.getPropertyValue('--palette-w')).toBe('560px');
    rotate(1300, 800);
    expect(el.style.getPropertyValue('--palette-w')).toBe('900px');
  });
});

// ---------------------------------------------------------------------------
// 라) 그리기 영역 캔버스
// ---------------------------------------------------------------------------

describe('라) 그리기 영역 캔버스(view.ts CadView — ResizeObserver → resize)', () => {
  it('새 크기·화소 배율에 맞고(흐리거나 늘어나지 않음 — 배율 3까지) 보던 화면 가운데·확대가 그대로, 잇단 같은 크기 알림은 한 번(404차)', async () => {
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
    v.on({ move() {}, click() {}, context() {}, down() {}, drag() {}, leave() {}, viewChanged() {} } as unknown as Parameters<typeof v.on>[0]);
    const st = new DocState(1, createNewDocument('metric'), 't.dxf', 0, 0);
    st.cameras.set(MODEL_SPACE, { cx: 100, cy: 50, scale: 2 });
    v.setState(st);
    let box = { width: 800, height: 600 };
    rects.set(v.el, () => box);
    const ov = (v as unknown as { ovCanvas: HTMLCanvasElement }).ovCanvas;
    win.devicePixelRatio = 2;
    expect(notify(v.el)).toBe(1);
    expect(gl.resize.at(-1)).toEqual([800, 600, 2]);
    expect([ov.width, ov.height]).toEqual([1600, 1200]);
    expect([v.width, v.height]).toEqual([800, 600]);
    expect(v.camera()).toEqual({ cx: 100, cy: 50, scale: 2 });
    expect(v.worldToScreen(100, 50)).toEqual({ x: 400, y: 300 });
    // 세로로 돌림·배율 3
    box = { width: 600, height: 800 };
    win.devicePixelRatio = 3;
    notify(v.el);
    expect(gl.resize.at(-1)).toEqual([600, 800, 3]);
    expect([ov.width, ov.height]).toEqual([1800, 2400]);
    expect(v.camera()).toEqual({ cx: 100, cy: 50, scale: 2 });
    expect(v.worldToScreen(100, 50)).toEqual({ x: 300, y: 400 });
    // 잇단 알림 다섯(돌리는 동안): 첫 알림에 한 번 맞추고 같은 크기·배율의 나머지 넷은 건너뛴다(404차 — 전에는 알림마다 맞추고 도면 전체를 다시 그렸다).
    // 배율 4는 3까지
    box = { width: 1000, height: 500 };
    win.devicePixelRatio = 4;
    const n = gl.resize.length;
    for (let i = 0; i < 5; i++) notify(v.el);
    expect(gl.resize.length - n).toBe(1);
    expect(gl.resize.at(-1)).toEqual([1000, 500, 3]);
    expect([ov.width, ov.height]).toEqual([3000, 1500]);
    expect(v.worldToScreen(100, 50)).toEqual({ x: 500, y: 250 });
    win.devicePixelRatio = 1;
    rects.delete(v.el);
    host.remove();
    flushFrames();
  });
});

// ---------------------------------------------------------------------------
// 마) 소프트 키보드
// ---------------------------------------------------------------------------

describe('마) 소프트 키보드(ui/layout.ts watchViewport — visualViewport → CSS 변수)', () => {
  it('자판이 뜨고 내려가는 사이 돌림이 겹쳐도 --vvh·--kb-lift·kb-up이 맞고, 잇단 알림은 그리기 틀 하나로 모인다', () => {
    const ws = (shell as unknown as { workspace: HTMLElement }).workspace;
    rects.set(ws, () => ({ top: 0, width: win.innerWidth, height: win.innerHeight }));
    const css = () => [document.documentElement.style.getPropertyValue('--vvh'), ws.style.getPropertyValue('--kb-lift'), ws.classList.contains('kb-up')];
    rotate(1300, 800);
    flushFrames();
    expect(css()).toEqual(['800px', '0px', false]);
    // 자판이 뜸(300 가림): resize 셋·scroll 둘이 잇달아 와도 그리기 틀 하나
    const n = frames.size;
    vv.height = 500;
    for (let i = 0; i < 3; i++) vv.dispatchEvent(new Event('resize'));
    for (let i = 0; i < 2; i++) vv.dispatchEvent(new Event('scroll'));
    expect(frames.size - n).toBe(1);
    flushFrames();
    expect(css()).toEqual(['500px', '300px', true]);
    // 자판이 뜬 채 가로로 돌림(800×400, 250 가림)
    rotate(800, 400, 250);
    vv.dispatchEvent(new Event('scroll'));
    flushFrames();
    expect(css()).toEqual(['150px', '250px', true]);
    // 자판이 내려감
    keyboard(0);
    flushFrames();
    expect(css()).toEqual(['400px', '0px', false]);
    rotate(1300, 800);
    flushFrames();
    expect(css()).toEqual(['800px', '0px', false]);
    rects.delete(ws);
  });
});

// ---------------------------------------------------------------------------
// 바) 상태 막대 맞춤
// ---------------------------------------------------------------------------

describe('바) 상태 막대 맞춤(ui/shell.ts ResizeObserver → scheduleFitStatus) — 경계를 넘을 때 항목을 잃지 않는다', () => {
  it('넓음 → 좁음 → 넓음 → 좁음: 숨긴 단추는 모두 「⋯」 메뉴에, 넓어지면 모두 다시 보이고, 같은 폭이면 같은 것을 숨긴다', () => {
    const s = shell as unknown as { status: HTMLElement; statusMore: HTMLButtonElement; statusItems: { el: HTMLElement; prio: number }[] };
    const bar = s.status;
    bar.style.padding = '0px';
    Object.defineProperty(bar, 'clientWidth', { configurable: true, get: () => statusW });
    Object.defineProperty(bar, 'scrollWidth', { configurable: true, get: () => Math.max(statusW, [...bar.children].reduce((a, c) => a + c.getBoundingClientRect().width, 0)) });
    const buttons = () => s.statusItems.map((it) => it.el).filter((el): el is HTMLButtonElement => el instanceof HTMLButtonElement && !el.hidden && el.style.display !== 'none');
    const hiddenIdx = () => buttons().filter((b) => b.classList.contains('st-hidden')).map((b) => s.statusItems.findIndex((it) => it.el === b));
    const fit = (w: number) => {
      statusW = w;
      expect(notify(bar)).toBe(1);
      flushFrames();
    };
    fit(5000);
    expect(s.statusMore.hidden).toBe(true);
    expect(hiddenIdx()).toEqual([]);
    fit(300);
    const narrow = hiddenIdx();
    expect(narrow.length).toBeGreaterThan(0);
    expect(s.statusMore.hidden).toBe(false);
    // 「⋯」 메뉴: 숨긴 단추마다 한 항목(잃은 것 없음)
    s.statusMore.click();
    const menu = document.querySelector<HTMLElement>('.menu')!;
    expect(menu.querySelectorAll('button[role="menuitem"]').length).toBe(narrow.length);
    menu.dispatchEvent(esc());
    expect(document.querySelector('.menu')).toBeNull();
    fit(5000);
    expect(hiddenIdx()).toEqual([]);
    expect(s.statusMore.hidden).toBe(true);
    fit(300);
    expect(hiddenIdx()).toEqual(narrow);
    process.stderr.write(`[resize375] 상태 막대 단추 ${buttons().length} · 300px에서 숨김 ${narrow.length}\n`);
    fit(5000);
    statusW = 0;
  });
});

// ---------------------------------------------------------------------------
// 사) 겹침 리본·글 편집기·진행 중인 명령·듣개 쌓임·잡히지 않은 예외
// ---------------------------------------------------------------------------

describe('사) 겹침 리본 경계·글 편집기·진행 중인 명령 — 돌림 뒤에도 맞고, 크기 듣개가 쌓이지 않는다', () => {
  it('겹침 리본 경계(760px)를 오가도 리본 펼침이 맞다 — 좁아지면 닫힌 채, 넓어지면 고른 상태로', () => {
    const s = shell as unknown as { root: HTMLElement; ribbon: HTMLElement; ribbonTabs: HTMLElement };
    rotate(1300, 800);
    expect(s.root.classList.contains('layout-desktop')).toBe(true);
    expect(s.root.classList.contains('ribbon-overlay')).toBe(false);
    expect(s.ribbon.classList.contains('collapsed')).toBe(false);
    rotate(400, 800);
    expect(s.root.classList.contains('layout-phone')).toBe(true);
    expect(s.root.classList.contains('ribbon-overlay')).toBe(true);
    expect(s.ribbon.classList.contains('collapsed')).toBe(true);
    // 겹침 리본을 펼친 채 넓은 화면으로
    (s.ribbonTabs.children[0] as HTMLElement).click();
    expect(s.ribbon.classList.contains('collapsed')).toBe(false);
    rotate(1300, 800);
    expect(s.root.classList.contains('layout-desktop')).toBe(true);
    expect(s.root.classList.contains('ribbon-overlay')).toBe(false);
    expect(s.ribbon.classList.contains('collapsed')).toBe(false);
  });

  it('글 편집기(textedit — window resize → place): 돌리면 도구 막대를 새 창 안으로 다시 놓는다', async () => {
    rotate(1300, 800);
    void openTextEditor(app, { mode: 'mtext', label: '시험 글', text: 'abc', height: 2.5, style: 'Standard' });
    await vi.waitFor(() => expect(document.querySelector('.te-box')).not.toBeNull(), { timeout: 5000 });
    const ed = activeEditor()!;
    // 편집 상자가 화면 (1000,600)에 있다고 둔다. 막대는 가짜 offsetWidth·Height 0 → 600×34로 센다
    rects.set(ed.wrap, () => ({ left: 1000, top: 600, width: 200, height: 40 }));
    rotate(1300, 800);
    expect([ed.bar.style.left, ed.bar.style.top]).toEqual(['696px', '558px']);
    // 세로(400): 막대가 창보다 넓어 왼쪽 여백 4
    rotate(400, 800);
    expect([ed.bar.style.left, ed.bar.style.top]).toEqual(['4px', '558px']);
    // 가로(800×400): 아래 끝 안(400 − 34 − 4)
    rotate(800, 400);
    expect([ed.bar.style.left, ed.bar.style.top]).toEqual(['196px', '362px']);
    ed.bar.dispatchEvent(esc());
    await settle();
    expect(activeEditor()).toBeNull();
    rects.delete(ed.wrap);
    rotate(1300, 800);
    flushFrames();
  });

  it('진행 중인 명령(LINE 첫 점 물음)은 돌림·자판·경계 넘기에도 그대로', async () => {
    void app.run('LINE');
    await settle();
    expect(app.busyCommand).toBe('LINE');
    expect(app.pendingInput?.kind).toBe('point');
    rotate(400, 800);
    keyboard(300);
    rotate(800, 400, 200);
    keyboard(0);
    rotate(1300, 800);
    flushFrames();
    await settle();
    expect(app.busyCommand).toBe('LINE');
    expect(app.pendingInput?.kind).toBe('point');
    app.cancel(true);
    await settle();
  });

  it('메뉴·블록 팔레트·디자인센터를 되풀이해 열고 닫아도 창·visualViewport의 resize·scroll 듣개 수가 그대로, 잇단 resize 20번에 그리기 틀은 듣는 곳마다 하나', async () => {
    const cycle = async () => {
      contextAt(300, 300);
      await settle();
      document.querySelector('.menu')!.dispatchEvent(esc());
      void app.run('BLOCKSPALETTE');
      await settle();
      void app.run('BLOCKSPALETTECLOSE');
      await settle();
      void app.run('ADCENTER');
      await settle();
      void app.run('ADCENTER');
      await settle();
    };
    await cycle();
    const before = listenerCounts();
    for (let i = 0; i < 3; i++) await cycle();
    expect(listenerCounts()).toEqual(before);
    process.stderr.write(`[resize375] 크기 듣개 ${JSON.stringify(before)}\n`);
    // 돌리는 동안 잇단 resize(창·visualViewport 둘씩 스무 번): 그리기 틀은 키보드 CSS 변수(layout.ts)·보기 단추 맞춤(mobileview.ts) 하나씩
    flushFrames();
    const n = frames.size;
    for (let i = 0; i < 20; i++) rotate(i % 2 ? 400 : 800, i % 2 ? 800 : 400);
    expect(frames.size - n).toBeLessThanOrEqual(2);
    flushFrames();
    rotate(1300, 800);
    flushFrames();
  });

  it('이 파일 내내 잡히지 않은 예외·약속 거부가 없다', () => {
    expect(unhandled).toEqual([]);
  });
});
