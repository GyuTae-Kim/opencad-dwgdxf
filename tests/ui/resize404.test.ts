// @vitest-environment jsdom
/**
 * 404차: 창 크기·화면 방향 바뀜 견딤 감사(NC 281차와 같은 주제 — 375차 화면 크기 바뀜 감사가 덜 본 자리). 표는 docs/CHANGELOG.md 404차 절.
 * 사용자는 무언가를 하는 도중 창 크기를 바꾸거나(창 끌기·분할 화면·브라우저 확대 Ctrl +/-) 휴대폰·태블릿을 돌리고(resize·orientationchange),
 * 화면 자판이 뜨고 내린다(visualViewport resize). 넓은 꼴(리본·팔레트·명령행) ↔ 휴대폰 시트(760px) 경계를 넘기도 한다.
 * 가) 열린 것: 넓은 창에서 연 팔레트가 시트가 되면 뒤로 단추가 그 시트를 닫고, 시트로 연 것이 넓은 팔레트가 되면 뒤로 감시를 거둔다(404차가 고침 —
 *     전에는 연 때의 꼴로만 걸어 시트가 된 팔레트에서 뒤로 단추가 앱을 떠났다). 리본 패널 안 키보드 초점(명령 단추·도면층 고르기 상자)은 크기 바뀜
 *     뒤 리본을 다시 그려도 같은 칸에 남는다(404차가 고침 — 전에는 150ms 뒤 다시 그리며 본문으로 빠졌다).
 * 나) 끌기 도중 크기가 바뀜: 그리기 영역의 창 고르기 시작점·올가미 점·화면 이동 기준은 같은 도면 점을 가리키고(404차가 고침 — 화면은 가운데 기준이라
 *     전에는 크기 바뀜의 절반만큼 다른 도면 점으로 튀었다), 휴대폰 시트 손잡이 끌기는 지금 작업 영역 높이로 셈한다(404차가 고침).
 * 다) 크기 바뀜마다 무거운 일: 창 끌기 1초(resize 30번)에 저장소 쓰기 0·알림 칸 글 바꿈 0·리본 다시 그리기 1·그리기 틀은 듣는 곳마다 하나.
 *     브라우저 확대 한 번(배율 질의 change + ResizeObserver)에 도면 전체 그리기 한 번, 같은 크기 알림은 다시 그리지 않는다(404차가 고침 — 전에는 둘).
 * 라) 보이는 것: 그리기 영역 크기가 바뀌면 앱에 보기 바뀜을 알려(빠른 특성 창 자리·깊이 확대 세부 장면) 새 영역에 맞추고(404차가 고침), 명령행 기록 칸이
 *     낮아져도 맨 아래를 보던 칸은 마지막 줄을 보인다(404차가 고침 — 전에는 scrollTop이 그대로라 마지막 줄이 가려졌다. 위로 굴려 보던 칸은 그대로).
 * 마) 화면 자판: 명령행·팔레트 찾기 칸에 초점을 둔 채 자판이 뜨고(visualViewport resize) 창 resize가 겹쳐도(파이어폭스 안드로이드 꼴) 칸·초점·친 글이 남는다.
 * 진짜 시작 길(src/editor.ts startEditor — resize375 꼴), 가짜 화면·글꼴·엔진. 그리기 영역(나·다·라)은 진짜 CadView(vi.importActual — GLRenderer는
 * resize 인자를 적는 가짜). jsdom은 레이아웃이 없어 자리·크기는 앱이 읽는 값(getBoundingClientRect·scrollHeight·clientHeight 가짜)으로 본다.
 * 어긴 것은 경우마다 목록으로 모아 한 번에 낸다. 창 크기·화소 배율·visualViewport·ResizeObserver·matchMedia·그리기 틀·CloseWatcher·감시는 파일 끝에 되돌린다.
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

/** 그리기 틀(GL) 대신: resize 인자만 적고 나머지는 아무것도 하지 않는다(resize375 꼴) */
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
  // 앱은 가짜 화면. 그리기 영역 시험(나·다·라)만 진짜 CadView(vi.importActual)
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
// 메뉴·뒤로 감시는 진짜, 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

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
/** 가짜 visualViewport: 자판이 가리면 height가 줄고 resize */
const vv = Object.assign(new EventTarget(), { width: 1300, height: 800, offsetTop: 0, offsetLeft: 0, scale: 1 });

/** 창을 w×h로(돌림·창 크기·브라우저 확대). kb는 자판이 가린 높이 — 창 resize·orientationchange 뒤 visualViewport resize(브라우저 차례) */
function rotate(w: number, h: number, kb = 0): void {
  win.innerWidth = w;
  win.innerHeight = h;
  vv.width = w;
  vv.height = h - kb;
  window.dispatchEvent(new Event('resize'));
  window.dispatchEvent(new Event('orientationchange'));
  vv.dispatchEvent(new Event('resize'));
}
/** 자판만 뜨고 내림(창 크기는 그대로 — 크롬 안드로이드 108+·iOS) */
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
function notify(el: Element): void {
  for (const o of observers) if (o.targets.includes(el)) o.cb([{ target: el } as unknown as ResizeObserverEntry], o.self as ResizeObserver);
}

// matchMedia: 질의마다 change 듣개를 적는다(배율 질의 change — 브라우저 확대 흉내). 맞음은 모두 false
const media: { q: string; fn: () => void; once: boolean }[] = [];
function fakeMatchMedia(q: string) {
  return {
    matches: false,
    media: q,
    addEventListener(_t: string, fn: () => void, o?: { once?: boolean }) {
      media.push({ q, fn, once: !!o?.once });
    },
    removeEventListener(_t: string, fn: () => void) {
      const i = media.findIndex((m) => m.q === q && m.fn === fn);
      if (i >= 0) media.splice(i, 1);
    },
    addListener() {},
    removeListener() {},
  };
}
/** 배율 질의(resolution)의 change를 보낸다(once는 한 번 뒤 지운다) */
function fireResolution(): void {
  const hit = media.filter((m) => m.q.startsWith('(resolution'));
  for (const m of hit) if (m.once) media.splice(media.indexOf(m), 1);
  for (const m of hit) m.fn();
}

// 그리기 틀(rAF): 모아 두었다가 flushFrames로 돌린다
let frameSeq = 0;
const frames = new Map<number, FrameRequestCallback>();
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.size; i++) {
    const list = [...frames.values()];
    frames.clear();
    for (const f of list) f(0);
  }
}

// 자리: 칸마다 넣은 값, 없으면 0
type Box = { left?: number; top?: number; width?: number; height?: number };
const rects = new Map<Element, () => Box>();
function fakeRect(this: Element): DOMRect {
  const f = rects.get(this);
  const r: Box = f ? f() : {};
  const left = r.left ?? 0;
  const top = r.top ?? 0;
  const width = r.width ?? 0;
  const height = r.height ?? 0;
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

// 가짜 CloseWatcher(크롬 안드로이드 뒤로 단추 — backbutton398 꼴)
class FakeCloseWatcher {
  static live: FakeCloseWatcher[] = [];
  onclose: (() => void) | null = null;
  constructor() {
    FakeCloseWatcher.live.push(this);
  }
  destroy(): void {
    const i = FakeCloseWatcher.live.indexOf(this);
    if (i >= 0) FakeCloseWatcher.live.splice(i, 1);
  }
  fire(): void {
    const i = FakeCloseWatcher.live.indexOf(this);
    if (i < 0) return;
    FakeCloseWatcher.live.splice(i, 1);
    this.onclose?.();
  }
}
/** 뒤로 단추: 가장 나중 감시자가 받는다. 없으면 브라우저가 앞 쪽으로 간다(앱을 떠남) */
function back(): 'closed' | 'leave' {
  const top = FakeCloseWatcher.live[FakeCloseWatcher.live.length - 1];
  if (!top) return 'leave';
  top.fire();
  return 'closed';
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);
const sample = () => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
/** 포인터 사건(jsdom에 PointerEvent가 없어 MouseEvent + pointerId) */
function pointer(t: Element, type: string, x: number, y: number, button = 0): void {
  const ev = new MouseEvent(type, { clientX: x, clientY: y, button, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pointerId', { value: 1 });
  t.dispatchEvent(ev);
}

let app: App;
let shell: Shell;
type ShellIn = { ribbon: HTMLElement; workspace: HTMLElement; palette: { el: HTMLElement }; combos: { layer?: HTMLSelectElement } | null };
const sh = () => shell as unknown as ShellIn;

/** 창 크기를 바꾸고 150ms 뒤 리본 다시 그리기(shell.ts)가 끝날 때까지 기다린다(조건 — 리본 첫 패널이 바뀜) */
async function rotateAndSettle(w: number, h: number, kb = 0): Promise<void> {
  const old = sh().ribbon.firstElementChild;
  rotate(w, h, kb);
  await vi.waitFor(
    () => {
      if (old?.isConnected) throw new Error('리본을 아직 다시 그리지 않았다');
    },
    { timeout: 4000, interval: 20 },
  );
  flushFrames();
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
  patch(globalThis, 'matchMedia', fakeMatchMedia);
  patch(globalThis, 'CloseWatcher', FakeCloseWatcher);
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  patch(window, 'innerWidth', 1300);
  patch(window, 'innerHeight', 800);
  patch(window, 'devicePixelRatio', 1);
  patch(window, 'visualViewport', vv);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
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
  // 창 크기 바뀜 뒤 150ms에 도는 리본 다시 그리기·상태 막대 맞춤이 끝나길 시간으로 한 번 기다린다
  await new Promise((r) => setTimeout(r, 200));
  flushFrames();
  document.body.replaceChildren();
  localStorage.removeItem('opencad.palette.sheet');
  history.replaceState(null, '', '/');
  FakeCloseWatcher.live.length = 0;
  media.length = 0;
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

// ---------------------------------------------------------------------------
// 가) 경계를 넘을 때 열린 것 — 팔레트 뒤로 감시·리본 초점
// ---------------------------------------------------------------------------

describe('가) 넓은 꼴 ↔ 휴대폰 시트 경계(760px)를 넘거나 리본을 다시 그려도 열린 것·초점이 맞다', () => {
  it('팔레트(ui/palettes.ts): 넓게 연 것이 시트가 되면 뒤로 단추가 닫고, 시트로 연 것이 넓어지면 뒤로 감시를 거둔다(404차가 고침)', async () => {
    const bad: string[] = [];
    const pal = sh().palette.el;
    await rotateAndSettle(1300, 800);
    const base = FakeCloseWatcher.live.length;
    // 넓게 연 팔레트(붙박이 — 뒤로 감시 없음) → 세로로 돌려 시트(400)
    shell.openPalette('props');
    if (pal.hidden) bad.push('넓은 창에서 팔레트가 열리지 않음');
    if (FakeCloseWatcher.live.length !== base) bad.push(`넓은 팔레트가 뒤로 감시를 걸었다(${FakeCloseWatcher.live.length - base})`);
    await rotateAndSettle(400, 800);
    const r1 = back();
    if (r1 !== 'closed' || !pal.hidden) bad.push(`넓게 연 팔레트가 시트가 된 뒤 뒤로 단추: ${r1}·팔레트 ${pal.hidden ? '닫힘' : '열림'}(닫혀야 함 — 앱을 떠나면 어김)`);
    // 시트로 연 팔레트(뒤로 감시 하나) → 가로로 돌려 넓은 팔레트(1300)
    shell.openPalette('props');
    if (FakeCloseWatcher.live.length !== base + 1) bad.push(`시트로 연 팔레트의 뒤로 감시 ${FakeCloseWatcher.live.length - base}(하나여야 함)`);
    await rotateAndSettle(1300, 800);
    if (FakeCloseWatcher.live.length !== base) bad.push(`시트가 넓은 팔레트가 된 뒤 뒤로 감시가 ${FakeCloseWatcher.live.length - base}개 남음(거둬야 함 — 넓은 팔레트는 뒤로 단추로 닫지 않는다)`);
    // 경계를 오가도 쌓이지 않는다
    await rotateAndSettle(400, 800);
    await rotateAndSettle(700, 380);
    if (FakeCloseWatcher.live.length !== base + 1) bad.push(`시트로 다시 넘어가 시트 사이를 돌린 뒤 뒤로 감시 ${FakeCloseWatcher.live.length - base}(하나여야 함)`);
    await rotateAndSettle(1300, 800);
    if (pal.hidden) bad.push('경계를 오간 뒤 팔레트가 닫혀 있음(열린 채여야 함)');
    (pal.querySelector('.palette-head > button') as HTMLButtonElement | null)?.click();
    if (!pal.hidden) bad.push('닫기 단추로 닫히지 않음');
    if (FakeCloseWatcher.live.length !== base) bad.push(`닫은 뒤 뒤로 감시 ${FakeCloseWatcher.live.length - base}개 남음`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('리본(ui/shell.ts buildRibbon): 창 크기·브라우저 확대 뒤 다시 그려도 패널 안 키보드 초점(명령 단추·도면층 고르기 상자)이 같은 칸에 남는다(404차가 고침)', async () => {
    const bad: string[] = [];
    await rotateAndSettle(1300, 800);
    const btns = [...sh().ribbon.querySelectorAll<HTMLButtonElement>('button[data-cmd]')].filter((b) => !b.disabled);
    const pick = btns[2]!;
    const cmd = pick.dataset.cmd;
    pick.focus();
    if (document.activeElement !== pick) bad.push('리본 단추에 초점을 두지 못함(시험 세우기)');
    // 브라우저 확대(Ctrl +): 창 CSS 크기가 줄고 resize
    await rotateAndSettle(1180, 720);
    const a1 = document.activeElement as HTMLElement | null;
    if (!a1 || !sh().ribbon.contains(a1) || a1.dataset.cmd !== cmd) bad.push(`확대 뒤 초점: ${a1 === document.body ? '본문' : (a1?.dataset.cmd ?? a1?.tagName)}(리본 단추 ${cmd}여야 함)`);
    const layer = sh().combos?.layer;
    if (!layer) bad.push('도면층 고르기 상자가 없음(시험 세우기)');
    layer?.focus();
    await rotateAndSettle(1300, 800);
    const a2 = document.activeElement;
    if (!a2 || a2 !== sh().combos?.layer) bad.push(`창을 키운 뒤 초점: ${a2 === document.body ? '본문' : a2?.tagName}(새 도면층 고르기 상자여야 함)`);
    (document.activeElement as HTMLElement | null)?.blur();
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나)·다)·라) 그리기 영역(진짜 CadView)
// ---------------------------------------------------------------------------

type ViewIn = { el: HTMLElement; overlay: { lasso: { pts: { x: number; y: number }[]; mode: string } | null }; renderGL: () => void };
async function makeView() {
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
  const seen = { drag: [] as { a: { x: number; y: number } }[], viewChanged: 0 };
  v.on({
    move() {},
    click() {},
    context() {},
    down() {},
    drag(a: { x: number; y: number }) {
      seen.drag.push({ a });
    },
    leave() {},
    viewChanged() {
      seen.viewChanged++;
    },
  } as unknown as Parameters<typeof v.on>[0]);
  const st = new DocState(1, createNewDocument('metric'), 't.dxf', 0, 0);
  st.cameras.set(MODEL_SPACE, { cx: 0, cy: 0, scale: 1 });
  v.setState(st);
  const box = { width: 800, height: 600 };
  rects.set(v.el, () => box);
  win.devicePixelRatio = 1;
  notify(v.el);
  const vin = v as unknown as ViewIn;
  const draws = vi.spyOn(vin, 'renderGL');
  const done = () => {
    // 이 화면의 배율 질의 듣개를 지운다(다음 시험의 fireResolution이 떼어 낸 화면을 다시 맞추지 않게 — 배율 질의는 CadView만 건다)
    for (let i = media.length - 1; i >= 0; i--) if (media[i]!.q.startsWith('(resolution')) media.splice(i, 1);
    rects.delete(v.el);
    host.remove();
    draws.mockRestore();
    win.devicePixelRatio = 1;
    flushFrames();
  };
  return { v, vin, box, seen, draws, done };
}
const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;
const fmt = (p: { x: number; y: number }) => `(${+p.x.toFixed(3)}, ${+p.y.toFixed(3)})`;

describe('나) 끌기 도중 크기가 바뀜 — 시작점·기준이 같은 도면 점(끌기는 이어 간다)', () => {
  it('그리기 영역(view.ts): 창 고르기 시작점·올가미 점·화면 이동 기준이 크기 바뀜 뒤에도 같은 도면 점(404차가 고침)', async () => {
    const bad: string[] = [];
    const { v, vin, box, seen, done } = await makeView();
    // 창 고르기: (100,100)을 눌러 (300,300)으로 끎 → 세로로 돌림(800×600 → 600×600)
    pointer(v.el, 'pointerdown', 100, 100);
    pointer(v.el, 'pointermove', 300, 300);
    const a0 = seen.drag.at(-1)!.a;
    const w0 = v.screenToWorld(a0.x, a0.y);
    vin.overlay.lasso = { pts: [{ x: 100, y: 100 }, { x: 300, y: 300 }], mode: 'crossing' };
    const l0 = vin.overlay.lasso.pts.map((p) => v.screenToWorld(p.x, p.y));
    box.width = 600;
    notify(v.el);
    pointer(v.el, 'pointermove', 320, 300);
    const a1 = seen.drag.at(-1)!.a;
    const w1 = v.screenToWorld(a1.x, a1.y);
    if (!near(w0, w1)) bad.push(`창 고르기 시작점이 도면 ${fmt(w0)} → ${fmt(w1)}로 튐`);
    const l1 = vin.overlay.lasso.pts.map((p) => v.screenToWorld(p.x, p.y));
    l0.forEach((p, i) => {
      if (!near(p, l1[i]!)) bad.push(`올가미 점 ${i}이 도면 ${fmt(p)} → ${fmt(l1[i]!)}로 튐`);
    });
    vin.overlay.lasso = null;
    pointer(v.el, 'pointerup', 320, 300);
    // 화면 이동(가운데 단추): (100,100)을 잡아 (150,100)으로 → 창을 넓힘(600 → 1000) → 같은 자리에서 조금 움직임
    pointer(v.el, 'pointerdown', 100, 100, 1);
    const grab = v.screenToWorld(100, 100);
    pointer(v.el, 'pointermove', 150, 100, 1);
    const g0 = v.screenToWorld(150, 100);
    if (!near(grab, g0)) bad.push(`(시험 세우기) 화면 이동 중 손가락 아래 도면 ${fmt(g0)} ≠ 잡은 ${fmt(grab)}`);
    box.width = 1000;
    notify(v.el);
    pointer(v.el, 'pointermove', 151, 100, 1);
    const g1 = v.screenToWorld(151, 100);
    const want = { x: grab.x, y: grab.y };
    if (!near(g1, want)) bad.push(`크기 바뀜 뒤 화면 이동이 잡은 도면 점 ${fmt(want)} 대신 ${fmt(g1)}를 손가락 아래로(튐)`);
    pointer(v.el, 'pointerup', 151, 100, 1);
    done();
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('휴대폰 시트 손잡이(ui/palettes.ts): 끄는 도중 돌리면 지금 작업 영역 높이로 셈한다(404차가 고침)', async () => {
    const bad: string[] = [];
    await rotateAndSettle(400, 800);
    const ws = sh().workspace;
    rects.set(ws, () => ({ left: 0, top: 0, width: win.innerWidth, height: win.innerHeight - 100 }));
    shell.openPalette('props');
    const grip = sh().palette.el.querySelector('.palette-resize')!;
    const sheetH = () => ws.style.getPropertyValue('--sheet-h');
    // 작업 영역 0~700: (200,400)을 눌러 300으로 → (700 − 300) / 700 = 57%
    pointer(grip, 'pointerdown', 200, 400);
    pointer(grip, 'pointermove', 200, 300);
    if (sheetH() !== '57%') bad.push(`(시험 세우기) 끌기 시트 높이 ${sheetH()}(57%여야 함)`);
    // 끄는 도중 가로로 돌림(700×380 — 아직 시트): 작업 영역 0~280, 손가락 200 → (280 − 200) / 280 = 29%
    rotate(700, 380);
    pointer(grip, 'pointermove', 200, 200);
    if (sheetH() !== '29%') bad.push(`돌린 뒤 시트 높이 ${sheetH()}(29%여야 함 — 누를 때의 작업 영역으로 셈하면 71%)`);
    pointer(grip, 'pointerup', 200, 200);
    if (localStorage.getItem('opencad.palette.sheet') !== '0.286') bad.push(`뗄 때 저장한 시트 비율 ${localStorage.getItem('opencad.palette.sheet')}(0.286이어야 함)`);
    (sh().palette.el.querySelector('.palette-head > button') as HTMLButtonElement | null)?.click();
    rects.delete(ws);
    localStorage.removeItem('opencad.palette.sheet');
    await rotateAndSettle(1300, 800);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

describe('다) 크기 바뀜마다 무거운 일 — 틀에 묶이고 저장소·알림 칸은 건드리지 않는다', () => {
  it('브라우저 확대 한 번(배율 질의 change + ResizeObserver)에 도면 전체 그리기 한 번, 같은 크기 알림은 다시 그리지 않는다(404차가 고침)', async () => {
    const bad: string[] = [];
    const { v, box, draws, done } = await makeView();
    // 확대 200%: CSS 크기 절반·배율 2 — 브라우저 차례대로 배율 질의 change가 먼저, 그다음 ResizeObserver
    const r0 = gl.resize.length;
    const d0 = draws.mock.calls.length;
    win.devicePixelRatio = 2;
    box.width = 400;
    box.height = 300;
    fireResolution();
    notify(v.el);
    if (gl.resize.length - r0 !== 1) bad.push(`확대 한 번에 그리기 버퍼 맞춤 ${gl.resize.length - r0}번(한 번이어야 함)`);
    if (draws.mock.calls.length - d0 !== 1) bad.push(`확대 한 번에 도면 전체 그리기 ${draws.mock.calls.length - d0}번(한 번이어야 함)`);
    if (JSON.stringify(gl.resize.at(-1)) !== '[400,300,2]') bad.push(`버퍼 크기 ${JSON.stringify(gl.resize.at(-1))}([400,300,2]여야 함)`);
    // 같은 크기·배율 알림 다섯(돌리는 동안 겹친 알림)
    const r1 = gl.resize.length;
    const d1 = draws.mock.calls.length;
    for (let i = 0; i < 5; i++) notify(v.el);
    if (gl.resize.length !== r1 || draws.mock.calls.length !== d1) bad.push(`같은 크기 알림 다섯에 버퍼 맞춤 ${gl.resize.length - r1}·그리기 ${draws.mock.calls.length - d1}번(0이어야 함)`);
    // 배율만 바뀜(모니터 옮김): 맞춤·그리기 한 번
    win.devicePixelRatio = 1;
    fireResolution();
    if (gl.resize.length - r1 !== 1 || JSON.stringify(gl.resize.at(-1)) !== '[400,300,1]') bad.push(`배율만 바뀐 뒤 버퍼 ${JSON.stringify(gl.resize.at(-1))}·맞춤 ${gl.resize.length - r1}번`);
    done();
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('창 끌기 1초(resize 30번): 저장소 쓰기 0·알림 칸 글 바꿈 0·리본 다시 그리기 한 번·그리기 틀은 듣는 곳마다 하나', async () => {
    const bad: string[] = [];
    await rotateAndSettle(1300, 800);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const build = vi.spyOn(shell as unknown as { buildRibbon: () => void }, 'buildRibbon');
    const liveSel = '[aria-live]:not([aria-live="off"]), [role="status"], [role="log"], [role="alert"]';
    let liveHits = 0;
    const mo = new MutationObserver((list) => {
      for (const m of list) {
        const t = m.target instanceof Element ? m.target : m.target.parentElement;
        if (t?.closest(liveSel)) liveHits++;
      }
    });
    mo.observe(document.body, { subtree: true, childList: true, characterData: true });
    flushFrames();
    const f0 = frames.size;
    const old = sh().ribbon.firstElementChild;
    for (let i = 0; i < 30; i++) rotate(1300 - (i % 2) * 10, 800 - (i % 2) * 10);
    if (frames.size - f0 > 2) bad.push(`resize 30번에 그리기 틀 ${frames.size - f0}개(듣는 곳마다 하나 — 둘 이하)`);
    await vi.waitFor(
      () => {
        if (old?.isConnected) throw new Error('리본을 아직 다시 그리지 않았다');
      },
      { timeout: 4000, interval: 20 },
    );
    flushFrames();
    await settle();
    mo.disconnect();
    if (build.mock.calls.length !== 1) bad.push(`리본 다시 그리기 ${build.mock.calls.length}번(150ms 시계 하나 — 한 번이어야 함)`);
    if (setItem.mock.calls.length) bad.push(`저장소 쓰기 ${setItem.mock.calls.length}번(${setItem.mock.calls.map((c) => c[0]).join(', ')}) — 0이어야 함`);
    if (liveHits) bad.push(`알림 칸 글 바꿈 ${liveHits}번(0이어야 함)`);
    process.stderr.write(`[resize404] 창 끌기 30번: 틀 ${frames.size} · 리본 ${build.mock.calls.length} · 저장소 ${setItem.mock.calls.length} · 알림 칸 ${liveHits}\n`);
    setItem.mockRestore();
    build.mockRestore();
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

describe('라) 크기 바뀜 뒤 보이는 것이 새 크기에 맞는다', () => {
  it('그리기 영역 크기가 바뀌면 보기 바뀜을 한 번 알린다(빠른 특성 창 자리·깊이 확대 세부 장면 — 404차가 고침), 같은 크기는 알리지 않는다', async () => {
    const bad: string[] = [];
    const { v, box, seen, done } = await makeView();
    const c0 = seen.viewChanged;
    box.width = 500;
    box.height = 700;
    notify(v.el);
    if (seen.viewChanged - c0 !== 1) bad.push(`크기 바뀜에 보기 바뀜 알림 ${seen.viewChanged - c0}번(한 번이어야 함)`);
    notify(v.el);
    if (seen.viewChanged - c0 !== 1) bad.push(`같은 크기 알림에도 보기 바뀜 ${seen.viewChanged - c0 - 1}번 더`);
    win.devicePixelRatio = 2;
    fireResolution();
    if (seen.viewChanged - c0 !== 1) bad.push(`배율만 바뀌었는데 보기 바뀜 ${seen.viewChanged - c0 - 1}번 더(보이는 도면 영역은 그대로)`);
    done();
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('명령행 기록 칸(commandline.ts)이 낮아져도 맨 아래를 보던 칸은 마지막 줄을 보이고, 위로 굴려 보던 칸은 그대로(404차가 고침)', async () => {
    const bad: string[] = [];
    await rotateAndSettle(1300, 800);
    const hist = (app.cmd as unknown as { hist: HTMLElement }).hist;
    // styles.css .cmd-history: 기본 64px, 좁은 화면 50px, 낮은 화면(480 밑) 37px(779차 — 전에는 34px). 글 높이 600px
    const clientH = () => (win.innerHeight < 480 ? 37 : win.innerWidth < 760 ? 50 : 64);
    let top = 0;
    Object.defineProperty(hist, 'scrollHeight', { configurable: true, get: () => 600 });
    Object.defineProperty(hist, 'clientHeight', { configurable: true, get: clientH });
    Object.defineProperty(hist, 'scrollTop', { configurable: true, get: () => Math.min(top, 600 - clientH()), set: (n: number) => (top = Math.max(0, Math.min(n, 600 - clientH()))) });
    const end = () => hist.scrollTop + hist.clientHeight >= hist.scrollHeight - 1;
    app.cmd.print('시험 줄(404차)');
    if (!end()) bad.push('(시험 세우기) 찍은 뒤 맨 아래가 아님');
    // 가로로 눕힘(800×400 — 37px)
    await rotateAndSettle(800, 400);
    if (!end()) bad.push(`낮아진 기록 칸이 마지막 줄을 가림(scrollTop ${hist.scrollTop} + ${hist.clientHeight} < ${hist.scrollHeight})`);
    await rotateAndSettle(1300, 800);
    if (!end()) bad.push('다시 넓힌 뒤 맨 아래가 아님');
    // 위로 굴려 지난 줄을 보던 칸은 그대로
    hist.scrollTop = 100;
    await rotateAndSettle(400, 800);
    if (hist.scrollTop !== 100) bad.push(`위로 굴려 보던 기록 칸이 ${hist.scrollTop}로 옮겨짐(100 그대로여야 함)`);
    await rotateAndSettle(1300, 800);
    Reflect.deleteProperty(hist, 'scrollHeight');
    Reflect.deleteProperty(hist, 'clientHeight');
    Reflect.deleteProperty(hist, 'scrollTop');
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

describe('마) 화면 자판 — 칸·초점·친 글이 남는다', () => {
  it('명령행·팔레트 찾기 칸에 초점을 둔 채 자판이 뜨고 창 resize가 겹쳐도(파이어폭스 안드로이드 꼴) 그대로', async () => {
    const bad: string[] = [];
    await rotateAndSettle(1300, 800);
    const input = (app.cmd as unknown as { input: HTMLInputElement }).input;
    input.focus();
    input.value = 'LIN';
    keyboard(300);
    flushFrames();
    await rotateAndSettle(1300, 500, 0);
    if (document.activeElement !== input || input.value !== 'LIN') bad.push(`명령행: 초점 ${document.activeElement === input ? '그대로' : '잃음'}·글 「${input.value}」`);
    input.value = '';
    keyboard(0);
    await rotateAndSettle(1300, 800);
    // 휴대폰 시트의 찾기 칸
    await rotateAndSettle(400, 800);
    shell.openPalette('find');
    const find = sh().palette.el.querySelector<HTMLInputElement>('input.search');
    if (!find || document.activeElement !== find) bad.push('(시험 세우기) 찾기 칸에 초점이 없음');
    if (find) find.value = '벽';
    keyboard(350);
    flushFrames();
    await rotateAndSettle(400, 450, 0);
    if (sh().palette.el.hidden) bad.push('자판·창 resize 뒤 시트가 닫힘');
    if (!find || document.activeElement !== find || find.value !== '벽') bad.push(`찾기 칸: 초점 ${find && document.activeElement === find ? '그대로' : '잃음'}·글 「${find?.value}」`);
    keyboard(0);
    (sh().palette.el.querySelector('.palette-head > button') as HTMLButtonElement | null)?.click();
    await rotateAndSettle(1300, 800);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('이 파일 내내 잡히지 않은 예외·약속 거부가 없다', () => {
    expect(unhandled).toEqual([]);
  });
});
