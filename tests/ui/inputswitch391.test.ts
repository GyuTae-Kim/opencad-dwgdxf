// @vitest-environment jsdom
/**
 * 391차: 입력 방식·화면 배율 바뀜 견딤 감사(STEP 278·SKP 281·NC 266차와 같은 주제 + DWG만 화면 배율). 표는 docs/CHANGELOG.md 391차 절.
 * 노트북 겸 태블릿(2-in-1)은 쓰는 동안 입력 방식이 바뀌고(키보드를 떼면 태블릿 모드, 마우스를 꽂거나 빼면 `(pointer: coarse)` 값이 바뀐다 — 손가락·마우스·펜을 섞는다),
 * 창을 다른 모니터로 옮기거나 브라우저를 확대하면 devicePixelRatio가 바뀐다(DWG는 자체 그리기 — view.ts가 앱 몫).
 * 가) 처음 한 번 정한 입력 방식 값: 파일 고르기 accept가 손가락 기기 바뀜을 따라간다(391차가 고침 — 전에는 시작 때 값이 남았다).
 * 가·다) 보기 모드에서 손가락 기기가 아니게 되어도 나가는 연필 단추가 남는다(391차가 고침 — 전에는 CSS가 손가락에서만 보여 보기 모드에 갇히고,
 *     시작 화면 안내 「…제목 막대의 연필 단추(편집 화면)…」가 없는 단추를 가리켰다). 들어가는 눈 단추는 손가락 기기에서만 그대로.
 * 라) 창 크기는 그대로 화면 배율만 바뀌면 도면 캔버스의 그리기 버퍼가 새 배율로 맞는다(391차가 고침 — ResizeObserver는 CSS 크기만 보아 옛 배율이 남았다).
 *     고르기·스냅·그립 판정 거리(화면 px — pixelSize·worldToScreen)는 배율과 상관없이 그대로다. 알림은 바뀜마다 한 번(듣개가 쌓이지 않음).
 * 나) 손가락·마우스·펜 섞기: 마우스로 끄는 동안 닿은 손가락(손바닥)이 끌기를 가로채지 않고(391차가 고침 — 전에는 마우스를 떼도 끌기 끝이 오지 않았다),
 *     손가락으로 화면을 옮기거나 조준하는 동안 마우스 움직임이 화면·십자선을 튀게 하지 않으며(391차가 고침), 마우스·펜을 누르면 손가락 누름(조준)을 버린다.
 *     펜 가리킴(버튼 0)·지우개 단추는 남는 상태가 없고, 손바닥을 댄 채 펜 누르기는 펜 누르기다. 손가락 톡·마우스 누르기 하나는 그대로.
 * 진짜 시작 길(src/editor.ts startEditor — resize375 꼴), 가짜 화면·글꼴·엔진. 라)·나)는 진짜 CadView(vi.importActual — resize375 라) 꼴).
 * matchMedia·devicePixelRatio·ResizeObserver·그리기 틀은 가짜 — 끝에 원래 서술자로. 파일 끝 시계 정리는 tests/setup.ts(391차)가 맡는다.
 * 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import type { Shell } from '../../src/app/ui/shell';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

/** 그리기 틀(GL) 대신: resize 인자만 적는다(resize375 꼴) */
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
  // 앱은 가짜 화면(라·나의 캔버스 시험만 진짜 CadView — vi.importActual)
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  class SampleEngine extends FakeEngine {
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

const win = window as unknown as { devicePixelRatio: number };
/** 가짜 입력 방식·배율. 바꾼 뒤 flip()이 matches가 뒤집힌 질의 목록에 change를 보낸다(브라우저 꼴 — 목록마다 따로) */
const device = { coarse: false };
class FakeMql extends EventTarget {
  onchange: ((e: Event) => void) | null = null;
  last: boolean;
  constructor(readonly media: string) {
    super();
    this.last = this.evaluate();
  }
  get matches(): boolean {
    return this.evaluate();
  }
  evaluate(): boolean {
    if (this.media === '(pointer: coarse)') return device.coarse;
    const m = /^\(resolution: ([\d.]+)dppx\)$/.exec(this.media);
    return m ? Number(m[1]) === win.devicePixelRatio : false;
  }
  addListener(fn: (e: Event) => void): void {
    this.addEventListener('change', fn);
  }
  removeListener(fn: (e: Event) => void): void {
    this.removeEventListener('change', fn);
  }
}
const lists: FakeMql[] = [];
function flip(): void {
  for (const l of lists) {
    const now = l.evaluate();
    if (now === l.last) continue;
    l.last = now;
    l.dispatchEvent(Object.assign(new Event('change'), { matches: now, media: l.media }));
  }
}

// ResizeObserver: 지켜보는 칸을 적고 notify로 크기 바뀜을 알린다(resize375 꼴)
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
let frameSeq = 0;
const frames = new Map<number, FrameRequestCallback>();
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.size; i++) {
    const list = [...frames.values()];
    frames.clear();
    for (const f of list) f(0);
  }
}
const rects = new Map<Element, () => { width: number; height: number }>();
function fakeRect(this: Element): DOMRect {
  const r = rects.get(this)?.() ?? { width: 0, height: 0 };
  return { left: 0, top: 0, width: r.width, height: r.height, right: r.width, bottom: r.height, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);
const css = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8');

let app: App;
let shell: Shell;

beforeAll(async () => {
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
  patch(globalThis, 'matchMedia', (q: string) => {
    const l = new FakeMql(q);
    lists.push(l);
    return l;
  });
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  patch(window, 'innerWidth', 1300);
  patch(window, 'innerHeight', 800);
  patch(window, 'devicePixelRatio', 1);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.removeItem('opencad.mobileMode');
  history.replaceState(null, '', '/');
  // 시작은 마우스 기기(2-in-1에 키보드·터치패드를 붙인 노트북 모드)
  device.coarse = false;
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  shell = app.ui as unknown as Shell;
  await settle();
  flushFrames();
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  flushFrames();
  document.body.replaceChildren();
  for (const k of Object.keys(localStorage)) if (k.startsWith('opencad.mobile')) localStorage.removeItem(k);
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  expect(unhandled).toEqual([]);
});

/** 키보드를 떼거나(손가락 기기가 됨) 붙임 */
function setCoarse(c: boolean): void {
  device.coarse = c;
  flip();
}

/** styles.css에서 sel을 고르는 규칙마다 둘러싼 @media 머리와 선언 */
function rulesFor(sel: string): { media: string[]; body: string }[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: { media: string[]; body: string }[] = [];
  const stack: string[] = [];
  let start = 0;
  for (let k = 0; k < text.length; k++) {
    const c = text[k];
    if (c === '{') {
      stack.push(text.slice(start, k).trim());
      start = k + 1;
    } else if (c === '}') {
      const head = stack.pop() ?? '';
      if (!head.startsWith('@') && head.split(',').map((s) => s.trim()).includes(sel)) out.push({ media: stack.filter((h) => h.startsWith('@media')), body: text.slice(start, k) });
      start = k + 1;
    }
  }
  return out;
}
const coarseOnly = (r: { media: string[] }) => r.media.some((m) => /pointer:\s*coarse/.test(m));

// ---------------------------------------------------------------------------
// 가) 처음 한 번 정한 입력 방식 값 · 다) 안내 글
// ---------------------------------------------------------------------------

describe('가·다) 손가락 기기 바뀜(키보드 떼기·마우스 꽂기)', () => {
  it('파일 고르기 accept가 시작 → 손가락 → 마우스 → 손가락 바뀜을 따라간다', () => {
    const bad: string[] = [];
    const input = (shell as unknown as { fileInput: HTMLInputElement }).fileInput;
    const fine = input.getAttribute('accept') ?? '';
    if (!/\.dwg/.test(fine) || !/\.dxf/.test(fine)) bad.push(`마우스로 시작한 accept에 확장자가 없음(${fine})`);
    setCoarse(true);
    if (input.hasAttribute('accept')) bad.push(`손가락 기기가 된 뒤에도 accept가 남음(${input.getAttribute('accept')}) — iOS꼴 확장자 거르기가 .dwg를 막는다`);
    setCoarse(false);
    if (input.getAttribute('accept') !== fine) bad.push(`마우스로 돌아온 뒤 accept가 처음 값이 아님(${input.getAttribute('accept')})`);
    setCoarse(true);
    if (input.hasAttribute('accept')) bad.push('두 번째 손가락 바뀜을 따르지 않음');
    setCoarse(false);
    expect(bad).toEqual([]);
  });

  it('보기 모드에서 손가락 기기가 아니게 되어도 나가는 연필 단추가 남고(안내 글이 가리키는 단추), 들어가는 눈 단추는 손가락 기기에서만', () => {
    const bad: string[] = [];
    const mobile = (shell as unknown as { mobile: { setMode(m: 'view' | 'edit'): void } }).mobile;
    const root = document.getElementById('app')!;
    setCoarse(true);
    mobile.setMode('view');
    setCoarse(false);
    if (!root.classList.contains('view-mode')) bad.push('손가락 바뀜이 사용자가 고른 보기 모드를 저절로 바꿈');
    const exit = document.querySelector('.mode-btn.view-only');
    if (!exit) bad.push('연필 단추(편집 화면으로)가 없음');
    const exitRules = rulesFor('#app.view-mode .mode-btn.view-only');
    if (!exitRules.some((r) => !coarseOnly(r) && /display:\s*inline-flex/.test(r.body)))
      bad.push(`보기 모드의 연필 단추가 손가락 기기(@media (pointer: coarse))에서만 보임 — 마우스로 바뀌면 보기 모드에서 나갈 길이 없음(규칙 ${exitRules.length}, 모두 손가락 덩이 안: ${exitRules.every(coarseOnly)})`);
    const hide = rulesFor('.mode-btn');
    if (!hide.some((r) => !r.media.length && /display:\s*none/.test(r.body))) bad.push('기본(.mode-btn) 숨김이 없음');
    const enter = rulesFor('#app:not(.view-mode) .mode-btn.edit-only');
    if (!enter.length || !enter.every(coarseOnly)) bad.push('들어가는 눈 단추가 손가락 기기 밖에서도 보임(마우스 화면에 휴대폰 보기 모드를 권함)');
    // 안내 글(시작 화면 보기 모드 소개)이 가리키는 단추
    const guide = [...document.querySelectorAll('.view-copy li')].map((li) => li.textContent ?? '').join(' ');
    if (!guide.includes('연필 단추')) bad.push(`보기 모드 안내 글이 연필 단추를 가리키지 않음(${guide})`);
    mobile.setMode('edit');
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라)·나) 진짜 CadView
// ---------------------------------------------------------------------------

type View = InstanceType<typeof import('../../src/app/view').CadView>;
const calls: string[] = [];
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
  const tag = (ev: Event) => (ev as PointerEvent).pointerType ?? 'mouse';
  const pt = (p: { x: number; y: number }) => `${Math.round(p.x)},${Math.round(p.y)}`;
  v.on({
    move: (_w: unknown, p: { x: number; y: number }, ev: Event) => void calls.push(`move ${tag(ev)} ${pt(p)}`),
    click: (_w: unknown, p: { x: number; y: number }, ev: Event) => void calls.push(`click ${tag(ev)} ${pt(p)}`),
    down: (_w: unknown, p: { x: number; y: number }, ev: Event) => void calls.push(`down ${tag(ev)} ${pt(p)}`),
    drag: (ld: { x: number; y: number }, p: { x: number; y: number }, end: boolean, ev: Event) => void calls.push(`drag ${tag(ev)} ${pt(ld)}>${pt(p)}${end ? ' end' : ''}`),
    context() {},
    dblclick() {},
    leave() {},
    viewChanged: () => void calls.push('viewChanged'),
  } as unknown as Parameters<View['on']>[0]);
  const st = new DocState(1, createNewDocument('metric'), 't.dxf', 0, 0);
  st.cameras.set(MODEL_SPACE, { cx: 100, cy: 50, scale: 2 });
  v.setState(st);
  rects.set(v.el, () => ({ width: 800, height: 600 }));
  notify(v.el);
  return v;
}
/** 포인터 사건(jsdom — MouseEvent에 pointerId·pointerType) */
function ptr(v: View, type: string, kind: 'mouse' | 'touch' | 'pen', id: number, x: number, y: number, button = 0, buttons = 1): void {
  const ev = new MouseEvent(type, { clientX: x, clientY: y, button, buttons, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pointerId', { value: id });
  Object.defineProperty(ev, 'pointerType', { value: kind });
  v.el.dispatchEvent(ev);
}

describe('라) 화면 배율만 바뀜(창을 다른 모니터로·브라우저 확대 — 창 크기 그대로)', () => {
  it('그리기 버퍼·오버레이 캔버스가 새 배율로 맞고, 판정 거리(화면 px)는 그대로, 알림은 바뀜마다 한 번', async () => {
    const bad: string[] = [];
    win.devicePixelRatio = 1;
    const v = await makeView();
    const ov = (v as unknown as { ovCanvas: HTMLCanvasElement }).ovCanvas;
    const px0 = v.pixelSize();
    const s0 = v.worldToScreen(100, 50);
    for (const dpr of [2, 1.5, 1, 3]) {
      const n = gl.resize.length;
      win.devicePixelRatio = dpr;
      flip();
      const got = gl.resize.slice(n);
      if (got.length !== 1) bad.push(`배율 ${dpr}: 그리기 틀 맞춤 ${got.length}번(한 번이어야 — 0이면 옛 배율이 남음)`);
      const last = gl.resize.at(-1);
      if (!last || last[0] !== 800 || last[1] !== 600 || last[2] !== dpr) bad.push(`배율 ${dpr}: 그리기 버퍼 ${JSON.stringify(last)}`);
      if (ov.width !== Math.round(800 * dpr) || ov.height !== Math.round(600 * dpr)) bad.push(`배율 ${dpr}: 오버레이 캔버스 ${ov.width}×${ov.height}`);
      if (v.pixelSize() !== px0) bad.push(`배율 ${dpr}: 고르기·스냅 거리(pixelSize)가 바뀜 ${px0} → ${v.pixelSize()}`);
      const s = v.worldToScreen(100, 50);
      if (s.x !== s0.x || s.y !== s0.y) bad.push(`배율 ${dpr}: 그립·고르기 화면 자리가 바뀜`);
    }
    // 창 크기 바뀜은 그대로 ResizeObserver로(375차)
    rects.set(v.el, () => ({ width: 640, height: 480 }));
    notify(v.el);
    const last = gl.resize.at(-1);
    if (!last || last[0] !== 640 || last[2] !== 3) bad.push(`창 크기 바뀜: ${JSON.stringify(last)}`);
    win.devicePixelRatio = 1;
    flip();
    rects.delete(v.el);
    v.el.parentElement?.remove();
    flushFrames();
    expect(bad).toEqual([]);
  });
});

describe('나) 손가락·마우스·펜 섞기', () => {
  it('마우스로 창 선택을 끄는 동안 닿은 손가락(손바닥)은 끌기를 가로채지 않는다 — 떼면 그 끌기의 끝, 화면은 그대로', async () => {
    const v = await makeView();
    const cam0 = { ...v.camera() };
    calls.length = 0;
    ptr(v, 'pointerdown', 'mouse', 1, 100, 100);
    ptr(v, 'pointermove', 'mouse', 1, 200, 180);
    ptr(v, 'pointerdown', 'touch', 7, 300, 300);
    ptr(v, 'pointermove', 'touch', 7, 330, 340);
    ptr(v, 'pointerup', 'touch', 7, 330, 340, 0, 0);
    ptr(v, 'pointermove', 'mouse', 1, 250, 200);
    ptr(v, 'pointerup', 'mouse', 1, 250, 200, 0, 0);
    const bad: string[] = [];
    const drags = calls.filter((c) => c.startsWith('drag'));
    if (drags.at(-1) !== 'drag mouse 100,100>250,200 end') bad.push(`마우스 끌기의 끝이 오지 않음: ${drags.join(' | ')}`);
    if (drags.some((d) => !d.startsWith('drag mouse 100,100>'))) bad.push(`손가락 자리에서 시작한 끌기: ${drags.join(' | ')}`);
    if (calls.some((c) => c.startsWith('click'))) bad.push(`누르기가 생김: ${calls.filter((c) => c.startsWith('click')).join(' | ')}`);
    if (calls.includes('viewChanged') || JSON.stringify(v.camera()) !== JSON.stringify(cam0)) bad.push(`손바닥이 화면을 옮김(${JSON.stringify(v.camera())})`);
    v.el.parentElement?.remove();
    expect(bad).toEqual([]);
  });

  it('손가락으로 화면을 옮기는 동안 마우스·펜이 움직여도 화면이 튀지 않고 끌기가 생기지 않는다', async () => {
    const v = await makeView();
    const cam0 = { ...v.camera() };
    calls.length = 0;
    ptr(v, 'pointerdown', 'touch', 8, 100, 100);
    ptr(v, 'pointermove', 'touch', 8, 140, 100);
    const mid = { ...v.camera() };
    ptr(v, 'pointermove', 'mouse', 1, 500, 400, 0, 0);
    ptr(v, 'pointermove', 'pen', 2, 600, 450, 0, 0);
    const after = { ...v.camera() };
    ptr(v, 'pointermove', 'touch', 8, 160, 100);
    ptr(v, 'pointerup', 'touch', 8, 160, 100, 0, 0);
    const bad: string[] = [];
    if (mid.cx !== cam0.cx - 40 / cam0.scale) bad.push(`손가락 끌기가 화면을 옮기지 않음(${mid.cx})`);
    if (after.cx !== mid.cx || after.cy !== mid.cy) bad.push(`마우스·펜 움직임에 화면이 튐 ${JSON.stringify(mid)} → ${JSON.stringify(after)}`);
    if (v.camera().cx !== cam0.cx - 60 / cam0.scale) bad.push(`손가락 끌기 끝 자리가 다름(${v.camera().cx})`);
    if (calls.some((c) => c.startsWith('drag'))) bad.push(`끌기가 생김: ${calls.filter((c) => c.startsWith('drag')).join(' | ')}`);
    // 화면 바뀜 알림: 손가락 움직임 둘(setCamera마다)·뗌 하나 — 마우스·펜 움직임 몫은 없다
    if (calls.filter((c) => c === 'viewChanged').length !== 3) bad.push(`화면 바뀜 알림 ${calls.filter((c) => c === 'viewChanged').length}번(3이어야)`);
    v.el.parentElement?.remove();
    expect(bad).toEqual([]);
  });

  it('손가락 정밀 조준 중 마우스가 움직여도 십자선이 그대로고, 마우스를 누르면 조준을 버리고 마우스 누르기 하나만', async () => {
    const v = await makeView();
    v.aimEnabled = () => true;
    calls.length = 0;
    ptr(v, 'pointerdown', 'touch', 9, 200, 200);
    await vi.waitFor(
      () => {
        if (!v.aiming) throw new Error('조준이 시작되지 않음');
      },
      { timeout: 5000, interval: 20 },
    );
    calls.length = 0;
    ptr(v, 'pointermove', 'mouse', 1, 600, 500, 0, 0);
    const bad: string[] = [];
    if (calls.some((c) => c.startsWith('move mouse'))) bad.push(`조준 중 마우스 움직임이 커서를 옮김: ${calls.join(' | ')}`);
    ptr(v, 'pointerdown', 'mouse', 1, 600, 500);
    if (v.aiming) bad.push('마우스를 눌러도 조준이 남음');
    ptr(v, 'pointerup', 'mouse', 1, 600, 500, 0, 0);
    ptr(v, 'pointerup', 'touch', 9, 210, 205, 0, 0);
    const clicks = calls.filter((c) => c.startsWith('click'));
    if (clicks.join(' | ') !== 'click mouse 600,500') bad.push(`누르기: ${clicks.join(' | ') || '없음'}`);
    v.el.parentElement?.remove();
    expect(bad).toEqual([]);
  });

  it('펜 가리킴·지우개 단추는 남는 상태가 없고, 손바닥을 댄 채 펜 누르기는 펜 누르기 — 손가락 톡·마우스 누르기 하나는 그대로', async () => {
    const v = await makeView();
    const bad: string[] = [];
    calls.length = 0;
    // 펜 가리킴(닿지 않음 — 버튼 0): 커서만
    ptr(v, 'pointermove', 'pen', 3, 120, 130, 0, 0);
    if (calls.join(' | ') !== 'move pen 120,130') bad.push(`펜 가리킴: ${calls.join(' | ')}`);
    // 지우개 단추(button 5): 아무것도 하지 않고 남는 것도 없다
    calls.length = 0;
    ptr(v, 'pointerdown', 'pen', 3, 120, 130, 5, 32);
    ptr(v, 'pointerup', 'pen', 3, 120, 130, 5, 0);
    ptr(v, 'pointerdown', 'mouse', 1, 50, 60);
    ptr(v, 'pointerup', 'mouse', 1, 50, 60, 0, 0);
    if (calls.join(' | ') !== 'down mouse 50,60 | click mouse 50,60') bad.push(`지우개 뒤 마우스 누르기: ${calls.join(' | ')}`);
    // 손바닥(손가락)을 댄 채 펜 누르기
    calls.length = 0;
    ptr(v, 'pointerdown', 'touch', 10, 400, 500);
    ptr(v, 'pointerdown', 'pen', 3, 220, 230);
    ptr(v, 'pointerup', 'pen', 3, 220, 230, 0, 0);
    ptr(v, 'pointermove', 'touch', 10, 420, 520);
    ptr(v, 'pointerup', 'touch', 10, 420, 520, 0, 0);
    if (calls.filter((c) => !c.startsWith('move')).join(' | ') !== 'down pen 220,230 | click pen 220,230') bad.push(`손바닥 + 펜: ${calls.join(' | ')}`);
    // 손가락 톡 하나
    calls.length = 0;
    ptr(v, 'pointerdown', 'touch', 11, 300, 310);
    ptr(v, 'pointerup', 'touch', 11, 300, 310, 0, 0);
    if (calls.filter((c) => c.startsWith('click')).join(' | ') !== 'click touch 300,310') bad.push(`손가락 톡: ${calls.join(' | ')}`);
    v.el.parentElement?.remove();
    expect(bad).toEqual([]);
  });
});
