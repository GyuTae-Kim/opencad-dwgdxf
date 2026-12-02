// @vitest-environment jsdom
/**
 * 409차: 오른쪽·가운데 단추와 길게 누르기·문맥 메뉴 키 견딤 감사(NC 286·STEP 298차와 같은 주제). 표는 docs/CHANGELOG.md 409차 절.
 * CAD 사용자는 오른쪽 단추를 많이 쓰고(도면 오른쪽 클릭·목록·팔레트의 문맥 메뉴), 가운데 단추로 화면을 옮기며, 펜 옆 단추는 오른쪽 단추로 오고,
 * 키보드 사용자는 메뉴 키·Shift+F10으로 문맥 메뉴를 연다. 시험은 그 사건 차례 그대로 보내(pointerdown·contextmenu·pointerup·auxclick — button·pointerType·detail)
 * 끌기 상태(크기·자리·포인터 캡처·저장소 쓰기)·고른 것·열린 메뉴 수·메뉴 자리·초점·명령·도면 상태와 잡히지 않은 오류를 센다. 어긴 것은 시험마다 모아 한 번에 낸다.
 * 가) 끌기 손잡이(팔레트 크기·시트 손잡이·디자인센터·블록 팔레트 머리·글 편집기 폭 손잡이)는 왼쪽(손가락·펜 끝)으로만 끈다 — 오른쪽·가운데·펜 옆 단추로는
 *     끌기도, 끌지 않은 누르기의 다음 크기·되돌리기 한 걸음도 없고, 오른쪽 누름 뒤 문맥 메뉴가 떠 pointerup이 오지 않아도 단추 없는 움직임이 따라가지 않는다(409차가 고침).
 * 나) 문맥 메뉴: 상태 막대 객체 스냅의 오른쪽 클릭·메뉴 키·Shift+F10은 메뉴 하나(브라우저 메뉴는 막음·누른 자리·첫 항목 초점·Esc로 연 단추),
 *     켜짐은 그대로 — Shift+F10은 극좌표 추적(F10)을 바꾸지 않고 기본 동작(문맥 메뉴)을 넘긴다(409차가 고침). 열린 메뉴 위 오른쪽 클릭은 메뉴 하나 그대로,
 *     안드로이드 길게 누르기(도면층 줄)는 그 자리 메뉴 하나.
 * 다) 글 편집기 바깥 가운데 누름은 글을 확정하지 않는다(편집기는 화면 이동을 따라간다 — 409차가 고침), 대조 왼쪽 누름은 확정.
 * 라) 목록 줄: 디자인센터 내용 줄의 가운데 누름·도면층 변환기 매핑 줄과 도면층 상태 줄의 오른쪽·가운데 누름은 고르지 않는다(409차가 고침),
 *     대조 왼쪽은 고른다.
 * 마) 도면 탭 가운데 누름은 그 탭만 닫는다 — 두 번 누르면 둘째(auxclick detail 2)가 닫은 탭 뒤로 당겨진 다음 탭을 닫지 않는다(409차가 고침 — 405차 ✕ 꼴).
 * 진짜 시작 길(src/editor.ts startEditor — doubletap405 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음).
 * 파일 끝에 감시·가짜·가짜 시계를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import { closeMenu } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
      return noop;
    }
  },
}));
vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf: read } = await import('../../src/io/dxf/reader');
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
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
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
/** 가짜 시각(Date·performance)만 흘린다 — 앱의 setTimeout·rAF는 그대로(doubletap405 꼴) */
function tick(ms: number): void {
  vi.advanceTimersByTime(ms);
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
type ShellPriv = { statusBtns: Record<string, HTMLButtonElement> };
const shell = () => app.ui as unknown as ShellPriv;
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();

/** 포인터 캡처 수(손잡이가 끌기를 시작했는지) */
let captures = 0;
/** 손잡이 크기 저장(opencad.palette.*) 수 */
let paletteWrites = 0;
const q = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const menus = () => document.querySelectorAll('.menu').length;
const backs = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')];
const topBack = () => backs().pop() ?? null;

type Press = { x?: number; y?: number; button?: number; buttons?: number; pointerType?: string; ctrlKey?: boolean; detail?: number };
/** 포인터·마우스 사건 하나(jsdom에는 PointerEvent가 없다 — resize375 꼴로 MouseEvent에 pointerId·pointerType). 사건을 돌려준다(기본 동작을 막았는지) */
function send(t: EventTarget, type: string, o: Press = {}): MouseEvent {
  const ev = new MouseEvent(type, { clientX: o.x ?? 0, clientY: o.y ?? 0, button: o.button ?? 0, buttons: o.buttons ?? 0, ctrlKey: !!o.ctrlKey, detail: o.detail ?? 0, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pointerId', { value: o.pointerType === 'touch' ? 7 : 1 });
  Object.defineProperty(ev, 'pointerType', { value: o.pointerType ?? 'mouse' });
  t.dispatchEvent(ev);
  return ev;
}
/** 오른쪽·가운데·펜 옆 단추 — 끌기 손잡이가 끌기를 시작하지 않아야 할 누름 */
const OTHER: [string, Press][] = [
  ['오른쪽', { button: 2, buttons: 2 }],
  ['가운데', { button: 1, buttons: 4 }],
  ['펜 옆 단추', { button: 2, buttons: 2, pointerType: 'pen' }],
];
/** 누른 채 끌어 놓기와 끌지 않고 누르기(같은 단추) */
function dragAndTap(t: Element, o: Press, from: [number, number], to: [number, number]): void {
  send(t, 'pointerdown', { ...o, x: from[0], y: from[1] });
  send(t, 'pointermove', { ...o, x: to[0], y: to[1] });
  send(t, 'pointerup', { ...o, x: to[0], y: to[1], buttons: 0 });
  send(t, 'pointerdown', { ...o, x: from[0], y: from[1] });
  send(t, 'pointerup', { ...o, x: from[0], y: from[1], buttons: 0 });
}
/** 오른쪽 누름 뒤 문맥 메뉴가 떠 pointerup이 오지 않은 채 단추 없이 움직임 */
function rightThenMenu(t: Element, from: [number, number], to: [number, number]): MouseEvent {
  send(t, 'pointerdown', { button: 2, buttons: 2, x: from[0], y: from[1] });
  const cm = send(t, 'contextmenu', { button: 2, buttons: 2, x: from[0], y: from[1] });
  send(t, 'pointermove', { x: to[0], y: to[1], buttons: 0 });
  return cm;
}
async function closeAll(): Promise<void> {
  closeMenu();
  for (const b of backs()) b.remove();
  await quiet();
  app.cancel(true);
  await quiet();
}
async function openDoc(name: string): Promise<DocState> {
  const st = await app.openFile(name, sample.slice(0), 'sample');
  expect(st, name).toBeTruthy();
  await quiet();
  return st!;
}
const primary = (root: ParentNode | null) => (root ? q<HTMLButtonElement>('footer .btn.primary', root) : null);
const buttonIn = (root: ParentNode | null, text: string) => (root ? [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === text) ?? null : null);

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([
    import('../../src/app/refs'),
    import('../../src/app/shxfonts'),
    import('../../src/app/fieldcmds'),
    import('../../src/app/designcenter'),
    import('../../src/app/blkcmds-palette'),
    import('../../src/app/laytrans'),
    import('../../src/app/layerstate-ui'),
  ]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'setPointerCapture', () => void captures++);
  patch(Element.prototype, 'releasePointerCapture', () => {});
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  const setItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
    if (k.startsWith('opencad.palette')) paletteWrites++;
    return setItem.call(this, k, v);
  });
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  await openDoc('right409.dxf');
  vi.useFakeTimers({ toFake: ['Date', 'performance'] });
});

afterAll(async () => {
  vi.useRealTimers();
  if (app) {
    await closeAll();
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

// ---------------------------------------------------------------------------
// 가) 끌기 손잡이
// ---------------------------------------------------------------------------

describe('가) 끌기 손잡이는 왼쪽으로만 끈다', () => {
  it('팔레트 크기 손잡이: 오른쪽·가운데·펜 옆 단추는 폭·다음 크기·저장·캡처 0, 문맥 메뉴 뒤 단추 없는 움직임도 따라가지 않음 — 대조 왼쪽 끌기·누르기·손가락 길게 누르기', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    app.ui.openPalette('props');
    await quiet();
    const pal = q('.palette');
    const grip = q('.palette-resize');
    if (!pal || !grip) fails.push('팔레트·손잡이 없음(시험 전제)');
    else {
      const width = () => pal.style.getPropertyValue('--palette-w');
      for (const [name, o] of OTHER) {
        const w0 = width();
        const s0 = paletteWrites;
        const c0 = captures;
        dragAndTap(grip, o, [500, 300], [300, 300]);
        if (width() !== w0) fails.push(`${name}: 폭 ${w0} → ${width()}(끌기·누르기로 바뀌면 안 됨)`);
        if (paletteWrites !== s0) fails.push(`${name}: 크기 저장 ${paletteWrites - s0}번`);
        if (captures !== c0) fails.push(`${name}: 포인터 캡처 ${captures - c0}번(끌기 시작)`);
      }
      const w1 = width();
      const s1 = paletteWrites;
      const cm = rightThenMenu(grip, [500, 300], [200, 300]);
      if (width() !== w1) fails.push(`오른쪽 누름 뒤 문맥 메뉴(뗌 없음) → 단추 없는 움직임에 폭 ${w1} → ${width()}`);
      if (!cm.defaultPrevented) fails.push('손잡이 오른쪽 클릭: 브라우저 메뉴를 막지 않음');
      if (menus()) fails.push(`손잡이 오른쪽 클릭: 앱 메뉴 ${menus()}개`);
      // 메뉴를 닫은 뒤 다음 누르기(왼쪽)까지 — 남은 끌기가 있으면 여기서 저장된다
      send(document.body, 'pointerup', { x: 200, y: 300 });
      if (paletteWrites !== s1) fails.push(`오른쪽 누름 뒤 문맥 메뉴: 크기 저장 ${paletteWrites - s1}번`);
      // 대조: 왼쪽 끌기는 폭을 바꾸고, 끌지 않은 왼쪽 누르기는 다음 크기로
      const w2 = width();
      send(grip, 'pointerdown', { x: 500, y: 300, buttons: 1 });
      send(grip, 'pointermove', { x: 400, y: 300, buttons: 1 });
      send(grip, 'pointerup', { x: 400, y: 300 });
      const w3 = width();
      if (w3 === w2) fails.push(`대조 왼쪽 끌기: 폭 그대로 ${w3}`);
      send(grip, 'pointerdown', { x: 500, y: 300, buttons: 1 });
      send(grip, 'pointerup', { x: 500, y: 300 });
      if (width() === w3) fails.push(`대조 왼쪽 누르기: 다음 크기로 가지 않음 ${w3}`);
      // 대조: 손가락 길게 누르기(안드로이드는 길게 누르면 contextmenu) 뒤 떼기 — 메뉴 없음, 끌지 않았으니 누르기 한 번(다음 크기)
      const w4 = width();
      send(grip, 'pointerdown', { x: 500, y: 300, buttons: 1, pointerType: 'touch' });
      tick(700);
      const lc = send(grip, 'contextmenu', { x: 500, y: 300 });
      send(grip, 'pointerup', { x: 500, y: 300, pointerType: 'touch' });
      if (!lc.defaultPrevented) fails.push('손잡이 길게 누르기: 브라우저 메뉴를 막지 않음');
      if (menus()) fails.push(`손잡이 길게 누르기: 앱 메뉴 ${menus()}개`);
      if (width() === w4) fails.push(`대조 손가락 누르기: 다음 크기로 가지 않음 ${w4}`);
    }
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });

  it('디자인센터·블록 팔레트 머리: 오른쪽·가운데·펜 옆 단추로는 창이 옮겨 가지 않고, 문맥 메뉴 뒤 단추 없는 움직임도 — 대조 왼쪽 끌기', async () => {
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
      for (const [b, o] of OTHER) {
        const a0 = at();
        const c0 = captures;
        dragAndTap(title, o, [700, 110], [300, 300]);
        if (at() !== a0) fails.push(`${name} ${b}: 자리 ${a0} → ${at()}`);
        if (captures !== c0) fails.push(`${name} ${b}: 포인터 캡처 ${captures - c0}번`);
      }
      const a1 = at();
      rightThenMenu(title, [700, 110], [250, 250]);
      if (at() !== a1) fails.push(`${name}: 오른쪽 누름 뒤 문맥 메뉴(뗌 없음) → 단추 없는 움직임에 자리 ${a1} → ${at()}`);
      if (menus()) fails.push(`${name}: 머리 오른쪽 클릭 앱 메뉴 ${menus()}개`);
      send(title, 'pointerup', { x: 250, y: 250 });
      // 대조: 왼쪽 끌기
      send(title, 'pointerdown', { x: 700, y: 110, buttons: 1 });
      send(title, 'pointermove', { x: 500, y: 200, buttons: 1 });
      send(title, 'pointerup', { x: 500, y: 200 });
      if (p.style.left !== '400px') fails.push(`${name} 대조 왼쪽 끌기: left ${p.style.left}(바람 400px)`);
      rect.mockRestore();
    }
    void app.run('BLOCKSPALETTECLOSE');
    await quiet();
    void app.run('ADCCLOSE');
    await quiet();
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });

  it('글 편집기 폭 손잡이: 오른쪽·가운데·펜 옆 단추는 폭·되돌리기 걸음 그대로 — 대조 왼쪽 끌기는 폭과 한 걸음', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    const done = vi.fn();
    const p = openTextEditor(app, { mode: 'mtext', label: '폭 409', text: 'abc', height: 2.5, style: 'Standard' }).then(done);
    await quiet();
    const ed = activeEditor() as unknown as { undoStack: unknown[]; props: { width: number } } | null;
    const hd = q('.te-handle');
    if (!ed || !hd) fails.push('편집기·폭 손잡이 없음(시험 전제)');
    else {
      for (const [b, o] of OTHER) {
        const w0 = ed.props.width;
        const u0 = ed.undoStack.length;
        const c0 = captures;
        dragAndTap(hd, o, [100, 100], [300, 100]);
        if (ed.props.width !== w0) fails.push(`${b}: 폭 ${w0} → ${ed.props.width}`);
        if (ed.undoStack.length !== u0) fails.push(`${b}: 되돌리기 걸음 ${ed.undoStack.length - u0}개 쌓임`);
        if (captures !== c0) fails.push(`${b}: 포인터 캡처 ${captures - c0}번`);
      }
      const w1 = ed.props.width;
      rightThenMenu(hd, [100, 100], [400, 100]);
      if (ed.props.width !== w1) fails.push(`오른쪽 누름 뒤 문맥 메뉴(뗌 없음) → 단추 없는 움직임에 폭 ${w1} → ${ed.props.width}`);
      send(hd, 'pointerup', { x: 400, y: 100 });
      // 대조: 왼쪽 끌기
      const w2 = ed.props.width;
      const u2 = ed.undoStack.length;
      send(hd, 'pointerdown', { x: 100, y: 100, buttons: 1 });
      send(hd, 'pointermove', { x: 300, y: 100, buttons: 1 });
      send(hd, 'pointerup', { x: 300, y: 100 });
      if (ed.props.width === w2) fails.push('대조 왼쪽 끌기: 폭 그대로');
      if (ed.undoStack.length !== u2 + 1) fails.push(`대조 왼쪽 끌기: 되돌리기 걸음 ${ed.undoStack.length - u2}개(바람 1)`);
    }
    // 끝: 바깥 왼쪽 누름 = 확인
    send(document.body, 'pointerdown', { x: 5, y: 5, buttons: 1 });
    await quiet();
    await p;
    if (!done.mock.calls.length) fails.push('바깥 왼쪽 누름이 확정하지 않음(시험 끝)');
    await closeAll();
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 문맥 메뉴
// ---------------------------------------------------------------------------

describe('나) 문맥 메뉴는 알맞게 하나 열리고 닫힌다', () => {
  it('상태 막대 객체 스냅: 오른쪽 클릭·메뉴 키·Shift+F10 모두 메뉴 하나(누른 자리·첫 항목 초점·Esc로 단추), 켜짐·극좌표 그대로', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    await closeAll();
    const b = shell().statusBtns.osnap;
    if (!b) fails.push('객체 스냅 단추 없음(시험 전제)');
    else {
      const pressed0 = b.getAttribute('aria-pressed');
      const polar0 = app.polarOn;
      /** 연 메뉴 하나·첫 항목 초점·Esc로 닫고 단추로 */
      const check = (how: string, x: number) => {
        if (menus() !== 1) fails.push(`${how}: 메뉴 ${menus()}개(바람 1)`);
        const m = q('.menu');
        if (m && m.style.left !== `${x}px`) fails.push(`${how}: 메뉴 left ${m.style.left}(바람 ${x}px — 누른 자리)`);
        const a = document.activeElement;
        if (!(a instanceof HTMLElement) || a.getAttribute('role') !== 'menuitem' || !m?.contains(a)) fails.push(`${how}: 첫 항목에 초점 없음(${a?.tagName})`);
        (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        if (menus()) fails.push(`${how}: Esc 뒤 메뉴 ${menus()}개`);
        if (document.activeElement !== b) fails.push(`${how}: Esc 뒤 초점이 연 단추가 아님(${document.activeElement?.tagName})`);
      };
      // 마우스 오른쪽 클릭(macOS — 누를 때 contextmenu)
      b.focus();
      send(b, 'pointerdown', { button: 2, buttons: 2, x: 300, y: 700 });
      const cm = send(b, 'contextmenu', { button: 2, buttons: 2, x: 300, y: 700 });
      send(b, 'pointerup', { button: 2, x: 300, y: 700 });
      if (!cm.defaultPrevented) fails.push('오른쪽 클릭: 브라우저 메뉴를 막지 않음(앱 메뉴와 함께 뜸)');
      // 열린 메뉴 위 오른쪽 클릭: 메뉴 하나 그대로·브라우저 메뉴 막음
      const m0 = q('.menu');
      const item = q('[role="menuitem"]', m0 ?? document);
      if (item) {
        send(item, 'pointerdown', { button: 2, buttons: 2, x: 310, y: 710 });
        const ci = send(item, 'contextmenu', { button: 2, buttons: 2, x: 310, y: 710 });
        send(item, 'pointerup', { button: 2, x: 310, y: 710 });
        if (!ci.defaultPrevented) fails.push('열린 메뉴 위 오른쪽 클릭: 브라우저 메뉴를 막지 않음');
        if (menus() !== 1 || q('.menu') !== m0) fails.push(`열린 메뉴 위 오른쪽 클릭: 메뉴 ${menus()}개·같은 메뉴 ${q('.menu') === m0}`);
      }
      check('오른쪽 클릭', 300);
      // 키보드 메뉴 키: 앱이 막지 않으면 브라우저가 초점 칸에 contextmenu(button 0)를 보낸다
      const k = new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true });
      b.dispatchEvent(k);
      if (k.defaultPrevented) fails.push('메뉴 키: 앱이 기본 동작(문맥 메뉴)을 막음');
      send(b, 'contextmenu', { x: 120, y: 740 });
      check('메뉴 키', 120);
      // Shift+F10: 극좌표 추적(F10)을 바꾸지 않고 기본 동작(문맥 메뉴)을 넘긴다
      const f = new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true });
      b.dispatchEvent(f);
      if (f.defaultPrevented) fails.push('Shift+F10: 앱이 기본 동작(문맥 메뉴)을 막음');
      if (app.polarOn !== polar0) fails.push(`Shift+F10: 극좌표 추적 ${polar0} → ${app.polarOn}(말없이 제도 설정이 바뀜)`);
      if (!f.defaultPrevented) {
        send(b, 'contextmenu', { x: 140, y: 740 });
        check('Shift+F10', 140);
      }
      if (b.getAttribute('aria-pressed') !== pressed0) fails.push(`객체 스냅 켜짐 ${pressed0} → ${b.getAttribute('aria-pressed')}(오른쪽 클릭·메뉴 키가 켜고 끔)`);
      // 대조: Shift 없는 F10은 극좌표 추적을 켜고 끈다(두 번 — 제자리)
      const p1 = app.polarOn;
      const f1 = new KeyboardEvent('keydown', { key: 'F10', bubbles: true, cancelable: true });
      b.dispatchEvent(f1);
      if (app.polarOn === p1 || !f1.defaultPrevented) fails.push('대조 F10: 극좌표 추적을 켜고 끄지 않음');
      b.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', bubbles: true, cancelable: true }));
    }
    await closeAll();
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });

  it('도면층 팔레트 줄: 안드로이드 길게 누르기는 그 자리 메뉴 하나, 떼는 손가락은 항목을 누르지 않음', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    app.ui.openPalette('layers');
    await quiet();
    const tr = [...document.querySelectorAll<HTMLElement>('.palette tr')].find((r) => r.querySelector('td'));
    if (!tr) fails.push('도면층 줄 없음(시험 전제)');
    else {
      const layers0 = JSON.stringify([...app.active!.doc.layers.values()].map((l) => [l.name, l.off, l.color]));
      send(tr, 'pointerdown', { x: 120, y: 220, buttons: 1, pointerType: 'touch' });
      tick(700);
      const c = send(tr, 'contextmenu', { x: 120, y: 220 });
      send(tr, 'pointerup', { x: 120, y: 220, pointerType: 'touch' });
      if (!c.defaultPrevented) fails.push('길게 누르기: 브라우저 메뉴를 막지 않음');
      if (menus() !== 1) fails.push(`길게 누르기: 메뉴 ${menus()}개(바람 1)`);
      const m = q('.menu');
      if (m && (m.style.left !== '120px' || m.style.top !== '220px')) fails.push(`길게 누르기: 메뉴 자리 ${m.style.left},${m.style.top}(바람 120px,220px)`);
      if (JSON.stringify([...app.active!.doc.layers.values()].map((l) => [l.name, l.off, l.color])) !== layers0) fails.push('길게 누르기 뒤 도면층이 바뀜(항목이 눌림)');
    }
    await closeAll();
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 다) 글 편집기 바깥 누름
// ---------------------------------------------------------------------------

describe('다) 글 편집기 바깥 가운데 누름', () => {
  it('바깥 가운데 누름은 글을 확정하지 않고(편집기 그대로), 대조 왼쪽 누름은 확정', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    const done = vi.fn();
    const p = openTextEditor(app, { mode: 'mtext', label: '가운데 409', text: 'abc', height: 2.5, style: 'Standard' }).then(done);
    await quiet();
    if (!activeEditor()) fails.push('편집기 없음(시험 전제)');
    const target = q('.ribbon') ?? document.body;
    send(target, 'pointerdown', { button: 1, buttons: 4, x: 400, y: 300 });
    send(target, 'pointerup', { button: 1, x: 400, y: 300 });
    send(target, 'auxclick', { button: 1, detail: 1, x: 400, y: 300 });
    await quiet();
    if (done.mock.calls.length || !activeEditor()) fails.push('바깥 가운데 누름이 글을 확정함(편집기 닫힘 — 가운데 끌기 화면 이동을 막음)');
    send(target, 'pointerdown', { x: 400, y: 300, buttons: 1 });
    await quiet();
    await p;
    if (!done.mock.calls.length || activeEditor()) fails.push('대조 바깥 왼쪽 누름이 확정하지 않음');
    await closeAll();
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) 목록 줄 고르기
// ---------------------------------------------------------------------------

describe('라) 오른쪽·가운데 누름은 목록 줄을 고르지 않는다', () => {
  it('디자인센터 내용 줄: 가운데 누름은 고르지 않음 — 대조 왼쪽은 고름, 오른쪽은 문맥 메뉴 대상 고르기(의도)', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    void app.run('ADCENTER');
    await quiet();
    // 첫 도면은 펼쳐져 열린다 — 접혀 있을 때만 펼친다
    if (!q('.dc-tree .n.k')) {
      q('.dc-tree .n:not(.k)')?.click();
      await quiet();
    }
    const kind = [...document.querySelectorAll<HTMLElement>('.dc-tree .n.k')].find((n) => Number(n.querySelector('.c')?.textContent ?? 0) >= 2);
    kind?.click();
    await quiet();
    const rows = () => [...document.querySelectorAll<HTMLElement>('.dc-content [role="option"]')];
    const sel = () => rows().map((r, i) => (r.classList.contains('sel') ? i : -1)).filter((i) => i >= 0).join(',');
    if (rows().length < 2) fails.push(`내용 줄 ${rows().length}개(시험 전제 — 둘 이상)`);
    else {
      send(rows()[0]!, 'mousedown', { button: 0 });
      if (sel() !== '0') fails.push(`대조 왼쪽: 고른 줄 ${sel()}(바람 0)`);
      send(rows()[1]!, 'mousedown', { button: 1 });
      if (sel() !== '0') fails.push(`가운데 누름: 고른 줄 ${sel()}(바람 0 그대로)`);
      send(rows()[1]!, 'mousedown', { button: 2 });
      if (sel() !== '1') fails.push(`오른쪽 누름(문맥 메뉴 대상): 고른 줄 ${sel()}(바람 1)`);
    }
    void app.run('ADCCLOSE');
    await quiet();
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });

  it('도면층 변환기 매핑 줄·도면층 상태 줄: 오른쪽·가운데 누름은 고르지 않음(메뉴 없음) — 대조 왼쪽은 고름', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    await closeAll();
    // 도면층 변환기: 새 변환 대상 하나 → 변환 시작 둘을 매핑 → 매핑 줄 둘
    void app.run('LAYTRANS');
    await quiet();
    const lt = topBack();
    buttonIn(lt, '새로 만들기(N)...')?.click();
    await quiet();
    const nameField = q<HTMLInputElement>('[aria-label="이름"]', topBack() ?? document);
    if (nameField) {
      nameField.value = 'T409';
      nameField.dispatchEvent(new Event('input', { bubbles: true }));
    }
    primary(topBack())?.click();
    await quiet();
    const fromItems = () => [...(lt?.querySelector('[role="listbox"]')?.querySelectorAll<HTMLElement>('.it') ?? [])];
    if (fromItems().length >= 2) {
      send(fromItems()[0]!, 'mousedown', { button: 0 });
      send(fromItems()[1]!, 'mousedown', { button: 0, ctrlKey: true });
    }
    buttonIn(lt, '매핑(M)')?.click();
    await quiet();
    const maps = () => [...(lt?.querySelectorAll<HTMLElement>('table.ltx-table tr') ?? [])].filter((r) => r.querySelector('td'));
    const mapSel = () => maps().map((r, i) => (r.classList.contains('sel') ? i : -1)).filter((i) => i >= 0).join(',');
    if (maps().length < 2) fails.push(`도면층 변환기 매핑 줄 ${maps().length}개(시험 전제 — 둘 이상)`);
    else {
      send(maps()[0]!, 'mousedown', { button: 0 });
      if (mapSel() !== '0') fails.push(`도면층 변환기 대조 왼쪽: 고른 줄 ${mapSel()}(바람 0)`);
      send(maps()[1]!, 'mousedown', { button: 2 });
      if (mapSel() !== '0') fails.push(`도면층 변환기 오른쪽 누름: 고른 줄 ${mapSel()}(바람 0 그대로)`);
      send(maps()[0]!, 'mousedown', { button: 1, ctrlKey: true });
      if (mapSel() !== '0') fails.push(`도면층 변환기 Ctrl+가운데 누름: 고른 줄 ${mapSel()}(바람 0 그대로 — 뒤집지 않음)`);
    }
    await closeAll();
    // 도면층 상태: 새 상태 둘(둘째가 고른 것)
    void app.run('LAYERSTATE');
    await quiet();
    const ls = topBack();
    for (let i = 0; i < 2; i++) {
      buttonIn(ls, '새로 만들기(N)...')?.click();
      await quiet();
      primary(topBack())?.click();
      await quiet();
    }
    const rows = () => [...(ls?.querySelectorAll<HTMLElement>('table.ltx-table tr') ?? [])].filter((r) => r.querySelector('td') && !r.querySelector('td[colspan]'));
    const rowSel = () => rows().map((r, i) => (r.classList.contains('sel') ? i : -1)).filter((i) => i >= 0).join(',');
    if (rows().length < 2) fails.push(`도면층 상태 줄 ${rows().length}개(시험 전제 — 둘 이상)`);
    else {
      send(rows()[1]!, 'mousedown', { button: 0 });
      if (rowSel() !== '1') fails.push(`도면층 상태 대조 왼쪽: 고른 줄 ${rowSel()}(바람 1)`);
      send(rows()[0]!, 'mousedown', { button: 2 });
      if (rowSel() !== '1') fails.push(`도면층 상태 오른쪽 누름: 고른 줄 ${rowSel()}(바람 1 그대로)`);
      send(rows()[0]!, 'mousedown', { button: 1 });
      if (rowSel() !== '1') fails.push(`도면층 상태 가운데 누름: 고른 줄 ${rowSel()}(바람 1 그대로)`);
    }
    await closeAll();
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) 도면 탭 가운데 누름
// ---------------------------------------------------------------------------

describe('마) 도면 탭 가운데 누름은 그 탭만 닫는다', () => {
  it('가운데 두 번 누르기: 둘째 auxclick(detail 2)이 당겨진 다음 탭을 닫지 않음 — 대조 따로 한 번씩은 차례로 닫음', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    await closeAll();
    // 고치지 않은 새 도면 넷(앞 시험이 고친 도면은 닫을 때 묻는다) — 탭은 0번이 「시작」, 문서 d는 탭 docs.indexOf(d) + 1
    const fresh: DocState[] = [];
    for (const n of ['tabA409.dxf', 'tabB409.dxf', 'tabC409.dxf', 'tabD409.dxf']) fresh.push(await openDoc(n));
    const tabOf = (d: DocState) => document.querySelectorAll<HTMLElement>('.filetab')[app.docs.indexOf(d) + 1] ?? null;
    const middle = (t: HTMLElement | null, detail: number, button = 1) => t?.dispatchEvent(new MouseEvent('auxclick', { button, detail, bubbles: true, cancelable: true }));
    const [a, b, c, d] = fresh as [DocState, DocState, DocState, DocState];
    const n0 = app.docs.length;
    const place = app.docs.indexOf(b) + 1;
    middle(tabOf(b), 1);
    await quiet();
    tick(150);
    // 둘째 누름은 그때 그 자리에 있는 탭(닫은 b 뒤로 당겨진 c)에 닿는다
    middle(document.querySelectorAll<HTMLElement>('.filetab')[place] ?? null, 2);
    await quiet();
    if (app.docs.includes(b)) fails.push('가운데 누름: 누른 탭의 도면이 닫히지 않음');
    if (!app.docs.includes(c)) fails.push('가운데 두 번 누르기: 둘째 누름이 당겨진 다음 탭의 도면까지 닫음');
    if (app.docs.length !== n0 - 1) fails.push(`가운데 두 번 누르기: 도면 ${n0} → ${app.docs.length}(바람 하나 닫음)`);
    // 대조: 따로 한 번씩(detail 1)은 그때마다 닫는다
    const n1 = app.docs.length;
    middle(tabOf(c), 1);
    await quiet();
    tick(800);
    middle(tabOf(d), 1);
    await quiet();
    if (app.docs.includes(c) || app.docs.includes(d) || app.docs.length !== n1 - 2) fails.push(`대조 따로 한 번씩 두 번: 도면 ${n1} → ${app.docs.length}(바람 둘 닫음)`);
    // 대조: 오른쪽 auxclick은 닫지 않음
    const n2 = app.docs.length;
    middle(tabOf(a), 1, 2);
    await quiet();
    if (app.docs.length !== n2 || !app.docs.includes(a)) fails.push('오른쪽 auxclick이 도면을 닫음');
    await closeAll();
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });
});
