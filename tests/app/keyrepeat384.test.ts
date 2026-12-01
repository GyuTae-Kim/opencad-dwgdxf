// @vitest-environment jsdom
/**
 * 384차: 키를 누르고 있을 때(자동 반복) 견딤 감사(SKP 272·NC 256·STEP 270차와 같은 주제). 표는 docs/CHANGELOG.md 384차 절.
 * 키를 누르고 있으면 브라우저는 keydown을 repeat: true로 거듭 보낸다(처음 약 0.5초 뒤 30 ms 안팎마다). 시험은 실제 사용 차례대로
 * 처음 누름(repeat 없음) → 되풀이(repeat: true) 다섯 → (뗌)으로 보내고, 손을 뗀 뒤 상태·돈 명령 수를 센다(진짜 시계로 기다리지 않는다 — 사건을 바로 보낸다).
 * 가) 켜고 끄기(F2·F3·F5·F7~F12·Ctrl+G·B·L·F·U·H·I·E·9·Ctrl+Shift+A)는 처음 누름만 — 되풀이는 기본 동작만 막는다(384차가 고침 — 전에는 되풀이마다 뒤집혀
 *     손을 뗀 때 상태가 우연).
 * 나) 한 번만 할 일(F1·Ctrl+O·S·N·P·1·2·K·0·8·V·Shift+S·L·C·V)·빈 명령행 Enter·Space·Ctrl+J의 직전 명령 되풀이·도면 탭 Delete 닫기·시작 화면 놓기 칸 Enter는
 *     처음 누름만(384차가 고침 — 전에는 되풀이마다 명령·창을 다시 돌리고, 도면 탭 Delete는 초점이 옆 탭으로 가 도면을 차례로 모두 닫았다).
 *     메뉴·대화 상자가 받은(그 키로 닫은) Esc·Enter의 되풀이는 뒤로 새지 않는다(384차가 고침 — 전에는 고른 것을 풀고 돌던 명령을 취소하거나 그 물음에 Enter를 넣었다).
 * 다) 반복이 맞는 일(Ctrl+Z·Y·Shift+Z·Tab·PageDown, 명령 물음 안 Enter, 글 편집기 Ctrl+Z)은 되풀이마다 그대로(통과 확인). Ctrl+A·C는 402차부터 한 번만 할 일(나).
 * 라) 누른 채 창을 떠나면(blur — keyup이 오지 않는다) Shift 직교 잠시 켜기·스페이스 끌기가 풀린다(384차가 고침 — 전에는 남아 거리 입력이 남은 직교로,
 *     모든 왼쪽 누름이 화면 이동으로 갔다). 입력기 조합 중 Enter 되풀이는 명령으로 새지 않는다(377차 — 통과 확인). 올가미 Space 되풀이는 꼴을 한 번만 바꾼다(384차가 고침).
 * 진짜 시작 길(src/editor.ts startEditor — ime377 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음). 스페이스 끌기만 진짜 CadView(resize375 꼴 — 가짜 GL).
 * 새 도움 함수(keys.ts onceKey)는 모듈 이름 공간으로 읽는다(고치기 전에는 없어서 그 시험만 실패).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import * as keys from '../../src/app/keys';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import { dialog, form, showMenu } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것(resize375 꼴 — 스페이스 끌기 시험의 진짜 CadView만 쓴다) */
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
  // 워커 대신 DXF 읽기로 문서를 돌려준다(ime377 꼴)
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
// 대화 상자·메뉴는 진짜. 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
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
async function quiet(): Promise<void> {
  await settle();
  flushFrames();
  await settle();
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

/** keydown 사건(거품 오름·막을 수 있음). jsdom이 init의 repeat·keyCode를 받지 않으면 그 사건의 속성을 덮어쓴다(사건과 함께 버려짐) */
function kev(init: KeyboardEventInit, type = 'keydown'): KeyboardEvent {
  const ev = new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init });
  if (init.repeat !== undefined && ev.repeat !== init.repeat) Object.defineProperty(ev, 'repeat', { value: init.repeat });
  if (init.keyCode !== undefined && ev.keyCode !== init.keyCode) Object.defineProperty(ev, 'keyCode', { value: init.keyCode });
  return ev;
}
function press(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const ev = kev(init);
  target.dispatchEvent(ev);
  return ev;
}
/**
 * 지금 초점 — 처음 누름이 초점을 옮기면 되풀이는 옮긴 곳으로 간다(브라우저와 같다). 초점이 있던 칸이 문서에서 빠졌으면 본문
 * (브라우저의 초점 바로잡기 — jsdom은 빠진 칸을 activeElement로 남겨 그 칸에 보낸 사건이 창까지 오르지 않는다)
 */
const focused = (): EventTarget => {
  const a = document.activeElement;
  return a?.isConnected ? a : document.body;
};
/**
 * 키를 누르고 있기: 처음 누름(repeat 없음)을 target에, 되풀이 n번(repeat: true)을 그때의 초점(또는 to)에 보낸다.
 * 누름 사이에는 앱이 하던 일(약속·그리기 틀)을 마치게 한다(브라우저의 되풀이 사이 30 ms 안팎 — 진짜 시계로 기다리지 않음).
 * 돌려주는 것: 되풀이가 모두 기본 동작을 막았는지
 */
async function hold(target: EventTarget, init: KeyboardEventInit, n = 5, to?: () => EventTarget): Promise<boolean> {
  press(target, init);
  await quiet();
  let prevented = true;
  for (let i = 0; i < n; i++) {
    if (!press(to ? to() : target, { ...init, repeat: true }).defaultPrevented) prevented = false;
    await quiet();
  }
  return prevented;
}

let app: App;
/** App의 감춘 칸(읽기·가짜용) */
type Priv = {
  running: { name: string } | null;
  shiftHeld: boolean;
  press: unknown;
  orthoOn: boolean;
  polarOn: boolean;
  otrackOn: boolean;
  pressEnter(inCmd: boolean): void;
  updateSelectPreview(): void;
  cycleDoc(d: number): void;
  cycleLayout(d: number): void;
};
const priv = () => app as unknown as Priv;
const runName = () => priv().running?.name ?? null;
const historyLines = () => app.cmd.historyText().split('\n');
const lines = (re: RegExp) => historyLines().filter((l) => re.test(l)).length;
/** 명령행에 글을 넣고 Enter(보통 Enter) */
async function typeCommand(text: string): Promise<void> {
  app.cmd.input.value = text;
  press(app.cmd.input, { key: 'Enter' });
  await quiet();
}
async function stop(): Promise<void> {
  press(app.cmd.input, { key: 'Escape' });
  await quiet();
}
function blurAll(): void {
  (document.activeElement as HTMLElement | null)?.blur?.();
}
async function openSample(name: string): Promise<void> {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  expect(await app.openFile(name, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, 'sample')).toBeTruthy();
  await quiet();
}
const firstHandle = () => [...app.active!.doc.entityIndex.keys()][0]!;

beforeAll(async () => {
  // 여는 길·보기 모드 안내가 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번). Ctrl+H 그룹 고르기도 나눠 받는다
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/util2-select')]);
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
  await openSample('keys.dxf');
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

// ---------------------------------------------------------------------------
// 가) 켜고 끄기
// ---------------------------------------------------------------------------

describe('가) 켜고 끄기는 누르고 있어도 처음 누름만(384차가 고침)', () => {
  it('jsdom이 KeyboardEvent init의 repeat를 받는지(받지 않으면 사건 속성을 덮어쓴다)', () => {
    const got = new KeyboardEvent('keydown', { repeat: true }).repeat;
    process.stderr.write(`[keyrepeat384] jsdom init repeat: ${got}\n`);
    expect(kev({ key: 'F7', repeat: true }).repeat).toBe(true);
  });

  it('keys.ts onceKey 표 — 켜고 끄기·한 번만 할 일만 참, 반복이 맞는 키·글 칸의 키는 거짓', () => {
    const k = keys as unknown as { onceKey?: (ev: { key: string; code?: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }, typing: boolean, inCmd: boolean) => boolean };
    expect(typeof k.onceKey, '새 도움 함수').toBe('function');
    const o = (key: string, mods: { ctrl?: boolean; shift?: boolean; alt?: boolean; code?: string } = {}, typing = false, inCmd = false) =>
      k.onceKey!({ key, code: mods.code, ctrlKey: !!mods.ctrl, metaKey: false, shiftKey: !!mods.shift, altKey: !!mods.alt }, typing, inCmd);
    const fkeys = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'].map((f) => o(f));
    expect(fkeys, 'F4·F6은 앱이 받지 않음').toEqual([true, true, true, false, true, false, true, true, true, true, true, true]);
    const ctrl = 'gblfuhik08jm\\o1ns9pe2vzyacxr'.split('').map((c) => `${c}:${o(c, { ctrl: true })}`);
    // Ctrl+A·C는 402차부터 한 번만 할 일(되풀이마다 SELECTALL·COPYCLIP을 다시 시작해 1초에 31번 — tests/ui/keyrepeat402)
    expect(ctrl.join(' ')).toBe(
      'g:true b:true l:true f:true u:true h:true i:true k:true 0:true 8:true j:false m:false \\:false o:true 1:true n:true s:true 9:true p:true e:true 2:true v:true z:false y:false a:true c:true x:false r:false',
    );
    const shift = 'slcvza'.split('').map((c) => `${c}:${o(c, { ctrl: true, shift: true })}`);
    expect(shift.join(' ')).toBe('s:true l:true c:true v:true z:false a:false');
    // 글 칸(명령행 밖): 그 칸의 키(Ctrl+V 붙여넣기·Ctrl+G 등)는 거짓, 어디서나 하는 앱 키(Ctrl+O·S·기능 키)는 참
    expect([o('g', { ctrl: true }, true), o('v', { ctrl: true }, true), o('e', { ctrl: true }, true), o('o', { ctrl: true }, true), o('s', { ctrl: true, shift: true }, true), o('c', { ctrl: true, shift: true }, true), o('F7', {}, true)]).toEqual([
      false,
      false,
      false,
      true,
      true,
      false,
      true,
    ]);
    // 명령행: Ctrl 제도 보조는 앱 키(참), 글 칸 꼴 조건(Ctrl+E·2·V)은 거짓
    expect([o('g', { ctrl: true }, true, true), o('e', { ctrl: true }, true, true), o('v', { ctrl: true }, true, true)]).toEqual([true, false, false]);
    // 한글 자판(같은 자리의 키 — 377차 shortcutKey)·Alt 섞임·보통 키
    expect([o('ㅎ', { ctrl: true, code: 'KeyG' }), o('g', { ctrl: true, alt: true }), o('Enter'), o(' '), o('a'), o('Escape'), o('Delete'), o('ArrowUp'), o('z')]).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it('실제 앱(그리기 영역): 기능 키·Ctrl 켜고 끄기를 누르고 있으면 처음 누름만 뒤집고, 되풀이는 기본 동작만 막는다', async () => {
    blurAll();
    const p = priv();
    const flags = () => [app.gridOn, app.snapOn, app.osnapOn, app.dynOn, p.orthoOn, p.polarOn, p.otrackOn, app.cmd.el.hidden, !!document.querySelector('.cmd-history.expanded')].map(Number).join('');
    const snap = () => `${historyLines().length}/${flags()}`;
    const cases: [string, KeyboardEventInit][] = [
      ['F2', { key: 'F2' }],
      ['F3', { key: 'F3' }],
      ['F5', { key: 'F5' }],
      ['F7', { key: 'F7' }],
      ['F8', { key: 'F8' }],
      ['F9', { key: 'F9' }],
      ['F10', { key: 'F10' }],
      ['F11', { key: 'F11' }],
      ['F12', { key: 'F12' }],
      ['Ctrl+G', { key: 'g', code: 'KeyG', ctrlKey: true }],
      ['Ctrl+B', { key: 'b', code: 'KeyB', ctrlKey: true }],
      ['Ctrl+L', { key: 'l', code: 'KeyL', ctrlKey: true }],
      ['Ctrl+F', { key: 'f', code: 'KeyF', ctrlKey: true }],
      ['Ctrl+U', { key: 'u', code: 'KeyU', ctrlKey: true }],
      ['Ctrl+H', { key: 'h', code: 'KeyH', ctrlKey: true }],
      ['Ctrl+I', { key: 'i', code: 'KeyI', ctrlKey: true }],
      ['Ctrl+E', { key: 'e', code: 'KeyE', ctrlKey: true }],
      ['Ctrl+9', { key: '9', code: 'Digit9', ctrlKey: true }],
      ['Ctrl+Shift+A', { key: 'A', code: 'KeyA', ctrlKey: true, shiftKey: true }],
      ['한글 Ctrl+ㅎ', { key: 'ㅎ', code: 'KeyG', ctrlKey: true }],
    ];
    // 켜고 끈 값 되돌리기는 칸에 바로 쓴다(키로 되돌리면 직교를 켤 때 꺼진 극좌표가 돌아오지 않는다 — 함께 켤 수 없음). 끄는 것 먼저, 켜는 것 나중
    const names = ['gridOn', 'snapOn', 'osnapOn', 'dynOn', 'orthoOn', 'polarOn', 'otrackOn'] as const;
    const fields = app as unknown as Record<(typeof names)[number], boolean>;
    const keep = () => ({ on: names.map((n) => fields[n]), hidden: app.cmd.el.hidden, expanded: !!document.querySelector('.cmd-history.expanded') });
    const restore = (k: ReturnType<typeof keep>) => {
      for (const want of [false, true]) names.forEach((n, i) => k.on[i] === want && (fields[n] = want));
      app.cmd.el.hidden = k.hidden;
      document.querySelector('.cmd-history')?.classList.toggle('expanded', k.expanded);
    };
    const got: Record<string, string> = {};
    for (const [name, init] of cases) {
      const f0 = flags();
      const k0 = keep();
      const s0 = snap();
      press(document.body, init);
      await quiet();
      const s1 = snap();
      let prevented = true;
      for (let i = 0; i < 5; i++) if (!press(document.body, { ...init, repeat: true }).defaultPrevented) prevented = false;
      await quiet();
      const s2 = snap();
      got[name] = `${s1 !== s0 ? '바뀜' : '그대로'} ${s2 === s1 ? '처음 누름만' : '되풀이마다'} ${prevented ? '막음' : '기본'}`;
      // 다음 경우를 위해 켜고 끈 값을 되돌린다(순환·기록 줄은 되돌리지 않음)
      restore(k0);
      expect(flags(), `${name} 되돌림`).toBe(f0);
    }
    expect(got).toEqual(Object.fromEntries(cases.map(([n]) => [n, '바뀜 처음 누름만 막음'])));
  });
});

// ---------------------------------------------------------------------------
// 나) 한 번만 할 일·다) 반복이 맞는 일
// ---------------------------------------------------------------------------

describe('나) 한 번만 할 일은 처음 누름만, 다) 반복이 맞는 일은 되풀이마다', () => {
  it('실제 앱: 열기·저장·플롯·새 도면·상자 여는 단축키는 누르고 있어도 한 번(되풀이는 기본 동작만 막음), 되돌리기·다시 하기·다음 도면·배치는 되풀이마다', async () => {
    blurAll();
    app.setSelection([firstHandle()]);
    const run = vi.spyOn(app, 'run').mockImplementation(async () => {});
    const doc = vi.spyOn(priv(), 'cycleDoc').mockImplementation(() => {});
    const lay = vi.spyOn(priv(), 'cycleLayout').mockImplementation(() => {});
    try {
      const once: [string, KeyboardEventInit][] = [
        ['HELP', { key: 'F1' }],
        ['OPEN', { key: 'o', code: 'KeyO', ctrlKey: true }],
        ['QSAVE', { key: 's', code: 'KeyS', ctrlKey: true }],
        ['SAVEAS', { key: 'S', code: 'KeyS', ctrlKey: true, shiftKey: true }],
        ['PLOT', { key: 'p', code: 'KeyP', ctrlKey: true }],
        ['NEW', { key: 'n', code: 'KeyN', ctrlKey: true }],
        ['PROPERTIES', { key: '1', code: 'Digit1', ctrlKey: true }],
        ['ADCENTER', { key: '2', code: 'Digit2', ctrlKey: true }],
        ['HYPERLINK', { key: 'k', code: 'KeyK', ctrlKey: true }],
        ['CLEANSCREENON', { key: '0', code: 'Digit0', ctrlKey: true }],
        ['QUICKCALC', { key: '8', code: 'Digit8', ctrlKey: true }],
        ['LAYERSTATE', { key: 'L', code: 'KeyL', ctrlKey: true, shiftKey: true }],
        ['COPYBASE', { key: 'C', code: 'KeyC', ctrlKey: true, shiftKey: true }],
        ['PASTEBLOCK', { key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true }],
        ['PASTECLIP', { key: 'v', code: 'KeyV', ctrlKey: true }],
        // 402차: 모두 고르기·클립보드로 복사도 처음 누름만(전에는 되풀이 쪽 — 되풀이마다 명령을 다시 시작했다)
        ['SELECTALL', { key: 'a', code: 'KeyA', ctrlKey: true }],
        ['COPYCLIP', { key: 'c', code: 'KeyC', ctrlKey: true }],
      ];
      const again: [string, KeyboardEventInit][] = [
        ['U', { key: 'z', code: 'KeyZ', ctrlKey: true }],
        ['REDO', { key: 'y', code: 'KeyY', ctrlKey: true }],
        ['REDO(Shift+Z)', { key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true }],
        ['다음 도면(Ctrl+Tab)', { key: 'Tab', code: 'Tab', ctrlKey: true }],
        ['다음 배치(Ctrl+PageDown)', { key: 'PageDown', code: 'PageDown', ctrlKey: true }],
      ];
      const got: Record<string, string> = {};
      for (const [n, init] of [...once, ...again]) {
        run.mockClear();
        doc.mockClear();
        lay.mockClear();
        const prevented = await hold(document.body, init);
        const names = [...run.mock.calls.map((c) => String(c[0])), ...doc.mock.calls.map(() => 'cycleDoc'), ...lay.mock.calls.map(() => 'cycleLayout')];
        got[n] = `${[...new Set(names)].join(',')}×${names.length} ${prevented ? '막음' : '기본'}`;
      }
      const want = (n: string) => (n.startsWith('REDO') ? 'REDO' : n.startsWith('다음 도면') ? 'cycleDoc' : n.startsWith('다음 배치') ? 'cycleLayout' : n);
      expect(got).toEqual(Object.fromEntries([...once.map(([n]) => [n, `${n}×1 막음`]), ...again.map(([n]) => [n, `${want(n)}×6 막음`])]));
    } finally {
      run.mockRestore();
      doc.mockRestore();
      lay.mockRestore();
      app.setSelection([]);
    }
  });

  it('실제 앱: 빈 명령행에서 Enter·Space·Ctrl+J를 누르고 있으면 직전 명령은 처음 누름만 다시 돈다(그리기 영역·명령행)', async () => {
    await typeCommand('REDRAW');
    expect(runName()).toBeNull();
    const redraws = () => lines(/^명령: REDRAW$/);
    const got: Record<string, number> = {};
    const cases: [string, () => EventTarget, KeyboardEventInit][] = [
      ['그리기 영역 Enter', () => document.body, { key: 'Enter' }],
      ['그리기 영역 Space', () => document.body, { key: ' ', code: 'Space' }],
      ['그리기 영역 Ctrl+J', () => document.body, { key: 'j', code: 'KeyJ', ctrlKey: true }],
      ['명령행 Enter', () => app.cmd.input, { key: 'Enter' }],
      ['명령행 Space', () => app.cmd.input, { key: ' ', code: 'Space' }],
      ['명령행 Ctrl+M', () => app.cmd.input, { key: 'm', code: 'KeyM', ctrlKey: true }],
    ];
    for (const [name, target, init] of cases) {
      blurAll();
      if (target() === app.cmd.input) app.cmd.input.focus();
      const n0 = redraws();
      await hold(target(), init);
      got[name] = redraws() - n0;
      expect(runName(), name).toBeNull();
    }
    expect(got).toEqual(Object.fromEntries(cases.map(([n]) => [n, 1])));
    blurAll();
  });

  it('실제 앱: 명령 물음 안에서 누르고 있는 Enter는 그 물음에 들어가고(다 — LINE이 끝남), 명령이 끝난 뒤 되풀이로 다시 시작하지 않는다', async () => {
    const starts = () => lines(/^명령: LINE$/);
    await typeCommand('LINE');
    await typeCommand('0,0');
    expect(runName()).toBe('LINE');
    const n0 = starts();
    const input = app.cmd.input;
    input.focus();
    input.value = '10,0';
    await hold(input, { key: 'Enter' });
    expect([runName(), starts() - n0]).toEqual([null, 0]);
    blurAll();
  });
});

// ---------------------------------------------------------------------------
// 나) 메뉴·대화 상자가 받은 키의 되풀이
// ---------------------------------------------------------------------------

describe('나) 메뉴·대화 상자가 받은(그 키로 닫은) Esc·Enter의 되풀이는 뒤로 새지 않는다(384차가 고침)', () => {
  it('메뉴를 닫은 Esc를 누르고 있어도 고른 것이 그대로이고, 새로 누른 Esc는 그대로 푼다', async () => {
    blurAll();
    app.setSelection([firstHandle()]);
    const n = app.active!.selection.size;
    expect(n).toBeGreaterThan(0);
    showMenu(100, 100, [
      { label: '가', run: () => {} },
      { label: '나', run: () => {} },
    ] as never);
    await quiet();
    const item = document.activeElement as HTMLElement;
    expect(item.closest('.menu')).not.toBeNull();
    await hold(item, { key: 'Escape' }, 3, focused);
    expect([document.querySelector('.menu'), app.active!.selection.size]).toEqual([null, n]);
    press(focused(), { key: 'Escape' });
    await quiet();
    expect(app.active!.selection.size, '새 누름').toBe(0);
  });

  it('명령 중 상자를 Enter로 확인한 뒤 누르고 있어도 그 명령 물음에 Enter가 들어가지 않는다(그리기 영역)', async () => {
    // 선분이 하나 있어야 「다음 점」의 Enter가 LINE을 끝낸다(점 하나뿐이면 Enter를 받지 않고 다시 묻는다)
    await typeCommand('LINE');
    await typeCommand('0,0');
    await typeCommand('10,0');
    const prompt = app.cmd.prompt;
    // 시작 줄도 센다: 새어 나간 되풀이 셋은 「끝 → 다시 시작 → 첫 점 Enter로 앞 선 끝에서 이어 그림」으로 같은 물음에 돌아와 물음만으로는 보이지 않는다
    const starts = lines(/^명령: LINE$/);
    blurAll();
    let result: unknown = 'open';
    const done = form('시험 상자', [{ key: 'n', label: '이름', type: 'text', value: '' }]).then((v) => (result = v));
    await quiet();
    const back = [...document.querySelectorAll<HTMLElement>('.dialog-back')].pop()!;
    const input = back.querySelector<HTMLInputElement>('input')!;
    input.focus();
    input.value = '가';
    await hold(input, { key: 'Enter' }, 3, focused);
    await done;
    await quiet();
    expect([result, back.isConnected, runName(), app.cmd.prompt, lines(/^명령: LINE$/) - starts]).toEqual([{ n: '가' }, false, 'LINE', prompt, 0]);
  });

  it('명령 중 상자를 Esc로 닫은 뒤 누르고 있어도 돌던 명령을 취소하지 않는다(초점이 명령행으로 돌아옴)', async () => {
    expect(runName()).toBe('LINE');
    app.cmd.input.focus();
    const back = dialog('시험 상자', '본문');
    await quiet();
    const btn = document.activeElement as HTMLElement;
    expect(back.contains(btn)).toBe(true);
    await hold(btn, { key: 'Escape' }, 3, focused);
    expect([back.isConnected, document.activeElement === app.cmd.input, runName()]).toEqual([false, true, 'LINE']);
    await stop();
    expect(runName()).toBeNull();
    blurAll();
  });
});

// ---------------------------------------------------------------------------
// 라) 누르고 있음·입력기·올가미
// ---------------------------------------------------------------------------

describe('라) 누른 채 창을 떠나면 「누르고 있음」이 풀린다(384차가 고침)·조합 중·올가미', () => {
  it('Shift를 누른 채 창을 떠나면(blur — keyup 없음) 직교 잠시 켜기가 풀린다', () => {
    blurAll();
    press(document.body, { key: 'Shift', code: 'ShiftLeft', shiftKey: true });
    const held = priv().shiftHeld;
    window.dispatchEvent(new Event('blur'));
    expect([held, priv().shiftHeld]).toEqual([true, false]);
    window.dispatchEvent(kev({ key: 'Shift', code: 'ShiftLeft' }, 'keyup'));
  });

  it('스페이스를 누른 채 창을 떠나면(blur) 스페이스 끌기 이동이 풀린다(view.ts — 진짜 CadView, 가짜 GL)', async () => {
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
    // 앱의 스페이스(= Enter — 직전 명령 되풀이)는 이 시험 밖
    const enter = vi.spyOn(priv(), 'pressEnter').mockImplementation(() => {});
    try {
      blurAll();
      await hold(document.body, { key: ' ', code: 'Space' }, 3);
      const held = (v as unknown as { spaceHeld: boolean }).spaceHeld;
      window.dispatchEvent(new Event('blur'));
      expect([held, (v as unknown as { spaceHeld: boolean }).spaceHeld]).toEqual([true, false]);
    } finally {
      enter.mockRestore();
      window.dispatchEvent(kev({ key: ' ', code: 'Space' }, 'keyup'));
      host.remove();
    }
  });

  it('입력기 조합 중 Enter를 누르고 있어도 명령행이 명령을 돌리지 않는다(377차 — 통과 확인)', async () => {
    const run = vi.spyOn(app, 'run').mockImplementation(async () => {});
    try {
      const input = app.cmd.input;
      input.focus();
      input.value = 'ㅣㅑㅜ';
      await hold(input, { key: 'Enter', isComposing: true });
      await hold(input, { key: 'Enter', keyCode: 229 });
      expect([run.mock.calls.length, input.value]).toEqual([0, 'ㅣㅑㅜ']);
    } finally {
      run.mockRestore();
      app.cmd.clearInput();
      blurAll();
    }
  });

  it('올가미를 끄는 동안 Space를 누르고 있어도 꼴(걸침·윈도우·울타리)은 처음 누름에 한 번만 바뀌고 Enter로 가지 않는다', async () => {
    const cycle = vi.fn();
    const lasso = { cycle, pts: [], mode: 'crossing', label: '걸침' };
    const p = priv();
    const prev = vi.spyOn(p, 'updateSelectPreview').mockImplementation(() => {});
    const enter = vi.spyOn(p, 'pressEnter').mockImplementation(() => {});
    try {
      blurAll();
      p.press = { kind: 'window', world: { x: 0, y: 0 }, screen: { x: 0, y: 0 }, lasso };
      const prevented = await hold(document.body, { key: ' ', code: 'Space' });
      expect([cycle.mock.calls.length, enter.mock.calls.length, prevented]).toEqual([1, 0, true]);
    } finally {
      p.press = null;
      (app.view.overlay as { lasso: unknown }).lasso = null;
      app.cmd.setPrompt('');
      prev.mockRestore();
      enter.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// 글 편집기·시작 화면·도면 탭
// ---------------------------------------------------------------------------

describe('글 편집기·시작 화면·도면 탭', () => {
  it('글 편집기: Ctrl+B·I·U(켜고 끄기)·Ctrl+F(필드 상자)는 누르고 있어도 처음 누름만, Ctrl+Z는 되풀이마다(다)', async () => {
    void openTextEditor(app, { mode: 'mtext', label: '시험 글', text: 'abc', height: 2.5, style: 'Standard' });
    await quiet();
    const ed = activeEditor();
    expect(ed).not.toBeNull();
    const toggle = vi.spyOn(ed!, 'toggle').mockImplementation(() => {});
    const undoSpy = vi.spyOn(ed!, 'undo').mockImplementation(() => {});
    const field = vi.spyOn(ed! as unknown as { insertField(): Promise<void> }, 'insertField').mockImplementation(async () => {});
    try {
      const box = document.querySelector<HTMLElement>('[contenteditable]')!;
      for (const c of ['b', 'i', 'u']) await hold(box, { key: c, code: `Key${c.toUpperCase()}`, ctrlKey: true });
      await hold(box, { key: 'f', code: 'KeyF', ctrlKey: true });
      await hold(box, { key: 'z', code: 'KeyZ', ctrlKey: true });
      expect([toggle.mock.calls.map((c) => c[0]), field.mock.calls.length, undoSpy.mock.calls.length]).toEqual([['bold', 'italic', 'underline'], 1, 6]);
    } finally {
      toggle.mockRestore();
      undoSpy.mockRestore();
      field.mockRestore();
      ed!.cancel();
      await quiet();
    }
  });

  it('시작 화면 놓기 칸: Enter를 누르고 있어도 파일 고르기는 한 번', async () => {
    const pick = vi.spyOn(app.ui as unknown as { pickFiles(): void }, 'pickFiles').mockImplementation(() => {});
    try {
      const zone = document.querySelector<HTMLElement>('.dropzone')!;
      expect(zone).not.toBeNull();
      await hold(zone, { key: 'Enter' });
      expect(pick.mock.calls.length).toBe(1);
    } finally {
      pick.mockRestore();
    }
  });

  it('도면 탭: 이름 단추에서 Delete를 누르고 있어도 처음 누른 탭 하나만 닫는다(닫은 뒤 초점이 옆 탭으로 가도)', async () => {
    await openSample('keys2.dxf');
    await openSample('keys3.dxf');
    expect(app.docs.map((d) => d.name)).toEqual(['keys.dxf', 'keys2.dxf', 'keys3.dxf']);
    const tabs = [...document.querySelectorAll<HTMLElement>('.filetab-open')];
    const second = tabs.find((t) => t.textContent?.startsWith('keys2.dxf'))!;
    second.focus();
    press(second, { key: 'Delete' });
    await quiet();
    expect(app.docs.map((d) => d.name)).toEqual(['keys.dxf', 'keys3.dxf']);
    const next = document.activeElement as HTMLElement;
    for (let i = 0; i < 3; i++) {
      press(focused(), { key: 'Delete', repeat: true });
      await quiet();
    }
    expect([next.className, app.docs.map((d) => d.name)]).toEqual(['filetab-open', ['keys.dxf', 'keys3.dxf']]);
    for (const d of app.docs.filter((x) => x.name !== 'keys.dxf')) await app.close(d, true);
    await quiet();
    blurAll();
  });

  it('잡히지 않은 예외·약속 거부가 없다', () => {
    expect(unhandled).toEqual([]);
  });
});
