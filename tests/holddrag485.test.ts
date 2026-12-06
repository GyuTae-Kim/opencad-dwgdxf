// @vitest-environment jsdom
/**
 * 485차: 창·판 끌기 손잡이를 누른 채 탭이 숨으면(앱 바꾸기·화면 끔 — 브라우저가 떼기·취소를 보내지 않는다) 남은 끌기가 돌아온 뒤 이어지던 것
 * (SKP 379차 꼴 — 394차가 그리기 화면 누름 장부에 한 「숨으면 놓기」의 둘째 장부). 표는 docs/CHANGELOG.md 485차 절.
 * 가) 팔레트 크기 손잡이: 누른 채 끌다 숨었다 돌아와 단추 없이 손잡이 위를 지나도 폭이 그대로이고, 누르기만 한 채 숨었다 돌아와 한 번 누르면
 *     다음 크기 한 칸이다(옛 떼기 처리기가 함께 돌아 두 칸 뛰지 않음). 떼기를 못 본 채 다시 누를 때도 한 칸.
 * 나) 디자인센터·블록 팔레트 머리: 숨었다 돌아와, 그리고 취소(pointercancel) 뒤에도 단추 없는 움직임에 창이 커서를 따라가지 않는다.
 * 다) 글 편집기(MTEXT) 폭 손잡이: 숨었다 돌아와 단추 없는 움직임에 폭이 그대로.
 * 대조: 숨기 전 왼쪽 끌기는 그대로 폭을 바꾸고 창을 옮긴다.
 * 진짜 시작 길(src/editor.ts startEditor — buttons409 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음). 숨김은 document.hidden·visibilityState를
 * 덮어쓰고 visibilitychange를 보낸다(hiddentab394 꼴). 파일 끝에 가짜를 되돌린다. 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app/app';
import { DocState } from '../src/app/docstate';
import { activeEditor, openTextEditor } from '../src/app/textedit/editor';
import { closeMenu } from '../src/app/ui/dom';
import { startEditor } from '../src/editor';
import { settle } from './polish/real-app';
import { createFakeIndexedDB } from './app/fake-idb';

vi.mock('../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
      return noop;
    }
  },
}));
vi.mock('../src/app/view', async (orig) => {
  const { FakeView } = await import('./polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('./polish/fakes');
  const { readDxf: read } = await import('../src/io/dxf/reader');
  let docId = 0;
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(_name: string, doc: unknown) {
      return { docId: ++docId, doc, readMs: 0, model: { ms: 0 } };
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
vi.mock('../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('./polish/fakes')).FakeFonts }));
vi.mock('../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
/** 읽기 접근자로 덮어쓴다(visibilityState·hidden — 끝에 원래대로) */
function patchGet(o: object, name: string, get: () => unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, get });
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

/** 탭이 숨었는가(가짜 — document.hidden·visibilityState가 읽는다) */
let hiddenNow = false;
/** 누른 채 탭이 숨었다 돌아온다(브라우저처럼 문서에 visibilitychange — 그사이 떼기·취소는 오지 않는다) */
async function hideAndShow(): Promise<void> {
  hiddenNow = true;
  document.dispatchEvent(new Event('visibilitychange'));
  await quiet();
  hiddenNow = false;
  document.dispatchEvent(new Event('visibilitychange'));
  await quiet();
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const q = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);

type Press = { x?: number; y?: number; button?: number; buttons?: number; pointerType?: string };
/** 포인터 사건 하나(jsdom에는 PointerEvent가 없다 — buttons409 꼴로 MouseEvent에 pointerId·pointerType) */
function send(t: EventTarget, type: string, o: Press = {}): void {
  const ev = new MouseEvent(type, { clientX: o.x ?? 0, clientY: o.y ?? 0, button: o.button ?? 0, buttons: o.buttons ?? 0, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pointerId', { value: o.pointerType === 'touch' ? 7 : 1 });
  Object.defineProperty(ev, 'pointerType', { value: o.pointerType ?? 'mouse' });
  t.dispatchEvent(ev);
}
/** 팔레트 폭 손잡이를 누르기만 했을 때의 다음 크기(390차 단계 — 창 1024px이라 640까지 모두 됨) */
const step = (w: number) => [320, 480, 640].find((s) => s > w + 1e-6) ?? 320;

beforeAll(async () => {
  // 여는 길·팔레트 명령이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../src/app/refs'), import('../src/app/shxfonts'), import('../src/app/designcenter'), import('../src/app/blkcmds-palette')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(Element.prototype, 'releasePointerCapture', () => {});
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  patchGet(document, 'visibilityState', () => (hiddenNow ? 'hidden' : 'visible'));
  patchGet(document, 'hidden', () => hiddenNow);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  const st = await app.openFile('hold485.dxf', sample.slice(0), 'sample');
  expect(st, '견본 도면').toBeTruthy();
  await quiet();
});

afterAll(async () => {
  hiddenNow = false;
  if (app) {
    closeMenu();
    app.cancel(true);
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

describe('485차 끌기 손잡이 — 누른 채 숨었다 돌아오면 끌기가 끝나 있다', () => {
  it('가) 팔레트 크기 손잡이: 단추 없는 움직임에 폭 그대로, 누르기만 한 채 숨었다 돌아와(또는 떼기를 못 본 채) 한 번 누르면 다음 크기 한 칸', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    app.ui.openPalette('props');
    await quiet();
    const pal = q('.palette');
    const grip = q('.palette-resize');
    if (!pal || !grip) fails.push('팔레트·손잡이 없음(시험 전제)');
    else {
      const width = () => Number.parseFloat(pal.style.getPropertyValue('--palette-w'));
      // 대조: 왼쪽으로 끄는 동안 폭이 바뀐다 — 그 채로 숨는다
      const w0 = width();
      send(grip, 'pointerdown', { x: 500, y: 300, buttons: 1 });
      send(grip, 'pointermove', { x: 400, y: 300, buttons: 1 });
      const w1 = width();
      if (w1 === w0) fails.push(`끄는 동안 폭 그대로 ${w0}(시험 전제)`);
      await hideAndShow();
      send(grip, 'pointermove', { x: 250, y: 300 });
      if (width() !== w1) fails.push(`숨었다 돌아와 단추 없는 움직임에 폭 ${w1} → ${width()}(끌기가 이어짐)`);
      // 누르기만 한 채 숨었다 돌아와 한 번 누르기
      const w2 = width();
      send(grip, 'pointerdown', { x: 500, y: 300, buttons: 1 });
      await hideAndShow();
      send(grip, 'pointerdown', { x: 500, y: 300, buttons: 1 });
      send(grip, 'pointerup', { x: 500, y: 300 });
      if (width() !== step(w2)) fails.push(`숨었다 돌아와 한 번 누르기: 폭 ${w2} → ${width()}(바람 ${step(w2)} — 옛 떼기가 함께 돌아 두 칸)`);
      // 떼기를 못 본 채 다시 누르기(숨김 없이)
      const w3 = width();
      send(grip, 'pointerdown', { x: 500, y: 300, buttons: 1 });
      send(grip, 'pointerdown', { x: 500, y: 300, buttons: 1 });
      send(grip, 'pointerup', { x: 500, y: 300 });
      if (width() !== step(w3)) fails.push(`떼기를 못 본 채 다시 누르기: 폭 ${w3} → ${width()}(바람 ${step(w3)})`);
    }
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.length}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('나) 디자인센터·블록 팔레트 머리: 숨었다 돌아와, 그리고 취소 뒤에 단추 없는 움직임에 창이 커서를 따라가지 않는다 — 대조 왼쪽 끌기는 옮김', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    void app.run('ADCENTER');
    await quiet();
    void app.run('BLOCKSPALETTE');
    await quiet();
    for (const [name, panelSel, headSel] of [
      ['디자인센터', '.dc-panel', '.dc-head'],
      ['블록 팔레트', '.bp-panel', '.bp-head'],
    ] as const) {
      const p = q(panelSel);
      const head = q(headSel);
      if (!p || !head) {
        fails.push(`${name}: 열리지 않음(시험 전제)`);
        continue;
      }
      const rect = vi.spyOn(p, 'getBoundingClientRect').mockImplementation(() => {
        const left = Number.parseFloat(p.style.left) || 600;
        const top = Number.parseFloat(p.style.top) || 100;
        return { left, top, width: 300, height: 400, right: left + 300, bottom: top + 400, x: left, y: top, toJSON: () => ({}) } as DOMRect;
      });
      const title = head.querySelector('.t') ?? head;
      const at = () => `${p.style.left},${p.style.top}`;
      // 대조: 왼쪽으로 끌면 옮긴다 — 그 채로 숨는다
      send(title, 'pointerdown', { x: 700, y: 110, buttons: 1 });
      send(title, 'pointermove', { x: 500, y: 200, buttons: 1 });
      if (p.style.left !== '400px') fails.push(`${name} 대조 왼쪽 끌기: left ${p.style.left}(바람 400px — 시험 전제)`);
      const a1 = at();
      await hideAndShow();
      send(title, 'pointermove', { x: 250, y: 250 });
      if (at() !== a1) fails.push(`${name}: 숨었다 돌아와 단추 없는 움직임에 자리 ${a1} → ${at()}(창이 커서를 따라감)`);
      // 취소(브라우저 몸짓 등) 뒤
      send(title, 'pointerdown', { x: 450, y: 150, buttons: 1 });
      send(title, 'pointercancel', { x: 450, y: 150 });
      const a2 = at();
      send(title, 'pointermove', { x: 300, y: 300 });
      if (at() !== a2) fails.push(`${name}: 취소 뒤 단추 없는 움직임에 자리 ${a2} → ${at()}(창이 커서를 따라감)`);
      rect.mockRestore();
    }
    void app.run('BLOCKSPALETTECLOSE');
    await quiet();
    void app.run('ADCCLOSE');
    await quiet();
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.length}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('다) 글 편집기 폭 손잡이: 숨었다 돌아와 단추 없는 움직임에 폭 그대로 — 대조 끄는 동안은 바뀜', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    const done = vi.fn();
    const p = openTextEditor(app, { mode: 'mtext', label: '폭 485', text: 'abc', height: 2.5, style: 'Standard' }).then(done);
    await quiet();
    const ed = activeEditor() as unknown as { props: { width: number } } | null;
    const hd = q('.te-handle');
    if (!ed || !hd) fails.push('편집기·폭 손잡이 없음(시험 전제)');
    else {
      const w0 = ed.props.width;
      send(hd, 'pointerdown', { x: 100, y: 100, buttons: 1 });
      send(hd, 'pointermove', { x: 300, y: 100, buttons: 1 });
      const w1 = ed.props.width;
      if (w1 === w0) fails.push('대조 끄는 동안 폭 그대로(시험 전제)');
      await hideAndShow();
      send(hd, 'pointermove', { x: 400, y: 100 });
      if (ed.props.width !== w1) fails.push(`숨었다 돌아와 단추 없는 움직임에 폭 ${w1} → ${ed.props.width}`);
    }
    // 끝: 바깥 왼쪽 누름 = 확인
    send(document.body, 'pointerdown', { x: 5, y: 5, buttons: 1 });
    await quiet();
    await p;
    if (!done.mock.calls.length) fails.push('바깥 왼쪽 누름이 확정하지 않음(시험 끝)');
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.length}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});
