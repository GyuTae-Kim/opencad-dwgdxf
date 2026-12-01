// @vitest-environment jsdom
/**
 * 402차: 키 누르고 있기(자동 반복) 견딤 감사(STEP 291·NC 279차와 같은 주제 — 384차 감사를 잇는다). 표는 docs/CHANGELOG.md 402차 절.
 * 운영 체제는 키를 누른 채 두면 약 0.5초 뒤부터 초당 약 30번 keydown을 repeat: true로 거듭 보내고, 뗄 때 keyup 한 번이다. 시험은 그 차례 그대로
 * 처음 누름 → (가짜 시계 0.5초) → 되풀이 30번(33 ms마다 — 1초) → keyup을 보내고, 그 1초 동안의 실행 수(명령 시작)·다시 그리기 요청 수·엔진 일 수·
 * 저장소 쓰기(Storage.prototype.setItem)·알림 칸 바뀜(MutationObserver — 399차 꼴, aria-live="off" 줄 뺌)을 센다. 어긴 것은 시험마다 모아 한 번에 낸다.
 * 가) 한 번만 할 일: Ctrl+A 모두 고르기·Ctrl+C 클립보드로 복사(그리기 영역)는 처음 누름만(402차가 고침 — 전에는 되풀이마다 명령을 다시 시작해 1초에 31번),
 *     명령(처음 누름)이 연 대화 상자를 그 Enter의 되풀이가 확인하지 않고, 대화 상자 목록의 Delete는 한 칸만 지우며, 키보드로 고른 단추의 Enter 되풀이는
 *     단추를 다시 누르지 않는다(기본 동작을 막음 — Space처럼 한 번)(402차가 고침 — 앱 키 길 한 곳: 되풀이는 처음 누름을 받은 층에서만,
 *     층 안 Enter·Delete는 처음 누름만).
 * 나) 이어서 할 일(Ctrl+Z·Ctrl+Y·Ctrl+Tab·명령행 ↑·Esc)은 되풀이마다 그대로 하되 저장소 쓰기·알림 칸 줄(399차 LOG_BURST)이 1초에 쌓이지 않는다(통과 확인).
 * 다) 누른 채 창을 떠나면(blur — keyup이 오지 않는다) 그 키의 되풀이가 돌아와 이어지지 않는다(402차가 고침 — heldKey를 blur에 거둠)·Shift 직교가 풀린다(384차).
 * 라) 글 칸(명령행·대화 상자 글 칸)에서 누른 채 둔 Backspace·Delete·화살표는 앱이 받지 않고 기본 동작(글자 지우기·커서)을 막지 않으며, 명령행 Enter는 명령을 한 번만 시작한다.
 * 마) 되풀이에 앱이 일을 하면 기본 동작을 막는다(짝).
 * 진짜 시작 길(src/editor.ts startEditor — keyrepeat384 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음). 파일 끝에 관찰자·감시·가짜 시계를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { form } from '../../src/app/ui/dom';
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
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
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
/** 가짜 시각(Date·performance)만 흘린다 — 앱의 setTimeout·rAF는 그대로(liveregion399 꼴) */
function tick(ms: number): void {
  vi.advanceTimersByTime(ms);
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

function kev(init: KeyboardEventInit, type = 'keydown'): KeyboardEvent {
  const ev = new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init });
  if (init.repeat !== undefined && ev.repeat !== init.repeat) Object.defineProperty(ev, 'repeat', { value: init.repeat });
  return ev;
}
function press(target: EventTarget, init: KeyboardEventInit, type = 'keydown'): KeyboardEvent {
  const ev = kev(init, type);
  target.dispatchEvent(ev);
  return ev;
}
/** 지금 초점(되풀이는 그때 초점을 받은 요소로 간다 — 문서에서 빠졌으면 본문, keyrepeat384 꼴) */
const focused = (): EventTarget => {
  const a = document.activeElement;
  return a?.isConnected ? a : document.body;
};

// ---------------------------------------------------------------------------
// 1초 셈: 실행·다시 그리기·엔진·저장소·알림 칸
// ---------------------------------------------------------------------------

let app: App;
type Priv = { shiftHeld: boolean; setShift(on: boolean): void };
const priv = () => app as unknown as Priv;
let setItem: ReturnType<typeof vi.spyOn>;
let render: ReturnType<typeof vi.spyOn>;
const engineEdits = () => (app.engine as unknown as { edits: unknown[] }).edits.length;
const overlays = () => (app.view as unknown as { overlayRequests: number }).overlayRequests;
const historyLines = () => app.cmd.historyText().split('\n');

/** 읽히는 알림 칸 바뀜(399차 꼴을 줄인 것): aria-live·role=log·status·alert 칸 안에 더한 마디·바뀐 글, aria-live="off" 줄은 뺀다 */
const LIVE = '[aria-live],[role=log],[role=status],[role=alert]';
let said = 0;
const observer = new MutationObserver((recs) => {
  for (const r of recs) {
    const nodes = r.type === 'childList' ? Array.from(r.addedNodes) : r.type === 'characterData' ? [r.target] : [];
    for (const n of nodes) {
      const el = n instanceof Element ? n : n.parentElement;
      if (!el || !(n.textContent ?? '').trim()) continue;
      if (el.closest('[aria-live="off"]')) continue;
      if (el.closest(LIVE)) said++;
    }
  }
});

interface Took {
  /** 앱이 돌린 명령(app.run) 이름 */
  runs: string[];
  /** 명령행 기록 줄 */
  lines: number;
  store: number;
  engine: number;
  render: number;
  overlay: number;
  said: number;
  /** 되풀이가 모두 기본 동작을 막았는지 / 하나도 막지 않았는지 */
  allPrevented: boolean;
  nonePrevented: boolean;
}
let runLog: string[] = [];
function snap() {
  return { runs: runLog.length, lines: historyLines().length, store: setItem.mock.calls.length, engine: engineEdits(), render: render.mock.calls.length, overlay: overlays(), said };
}
/**
 * 키를 1초 누르고 있기: 처음 누름(target) → 가짜 시계 500 ms → 되풀이 n번(33 ms마다, 그때 초점 — 또는 to) → keyup. between(i)는 i번째 되풀이 앞에 부른다(blur 흉내)
 */
async function hold(target: EventTarget, init: KeyboardEventInit, opt: { n?: number; to?: () => EventTarget; between?: (i: number) => void } = {}): Promise<Took> {
  const n = opt.n ?? 30;
  const s0 = snap();
  press(target, init);
  await quiet();
  tick(500);
  let all = true;
  let none = true;
  for (let i = 0; i < n; i++) {
    opt.between?.(i);
    tick(33);
    const ev = press(opt.to ? opt.to() : focused(), { ...init, repeat: true });
    if (ev.defaultPrevented) none = false;
    else all = false;
    await quiet();
  }
  press(focused(), { key: init.key, code: init.code }, 'keyup');
  await quiet();
  const s1 = snap();
  return {
    runs: runLog.slice(s0.runs),
    lines: s1.lines - s0.lines,
    store: s1.store - s0.store,
    engine: s1.engine - s0.engine,
    render: s1.render - s0.render,
    overlay: s1.overlay - s0.overlay,
    said: s1.said - s0.said,
    allPrevented: all,
    nonePrevented: none,
  };
}
/** 판정표 흉내 셈(파일 끝에 한 줄 — KEYREPEAT402_STATS=1) */
const stats: Record<string, string> = {};
const row = (t: Took) => `실행 ${t.runs.length}(${[...new Set(t.runs)].join(',')}) 줄 ${t.lines} 저장 ${t.store} 엔진 ${t.engine} 그리기 ${t.render}/${t.overlay} 알림 ${t.said} ${t.allPrevented ? '막음' : t.nonePrevented ? '기본' : '섞임'}`;

async function typeCommand(text: string): Promise<void> {
  app.cmd.input.value = text;
  press(app.cmd.input, { key: 'Enter' });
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
const dialogs = () => document.querySelectorAll('.dialog-back').length;
async function closeDialogs(): Promise<void> {
  for (let i = 0; i < 5 && dialogs(); i++) {
    const back = [...document.querySelectorAll<HTMLElement>('.dialog-back')].pop()!;
    press(back.querySelector('.dialog') ?? back, { key: 'Escape' });
    await quiet();
  }
}

/** 명령이 여는 대화 상자(시험 명령 — 진짜 form 상자): 확인하면 값, 닫으면 null */
let formResult: unknown = 'pending';
let runSpy: ReturnType<typeof vi.spyOn>;
let logThrough: (name: string, ...rest: unknown[]) => Promise<void>;
const countOnly = (async (name: string) => void runLog.push(name)) as App['run'];
/** 명령을 돌리지 않고 세기만(되풀이 셈 — jsdom에 클립보드가 없다) */
async function countingOnly(body: () => Promise<void>): Promise<void> {
  runSpy.mockImplementation(countOnly);
  try {
    await body();
  } finally {
    runSpy.mockImplementation(logThrough as App['run']);
  }
}

beforeAll(async () => {
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/util2-select'), import('../../src/app/annoscale-ui')]);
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
  await openSample('keys402.dxf');
  app.register({
    name: 'KR402FORM',
    title: '시험 상자',
    async run() {
      formResult = await form('시험 상자', [{ key: 'v', label: '값', type: 'text', value: '1' }]);
    },
  } as Parameters<App['register']>[0]);
  // 셈: 명령 시작(app.run — 그대로 돈다. countOnly 동안은 돌리지 않고 세기만)·저장소 쓰기·다시 그리기 요청
  const realRun = app.run.bind(app) as (n: string, ...r: unknown[]) => Promise<void>;
  logThrough = (name: string, ...rest: unknown[]) => {
    runLog.push(name);
    return realRun(name, ...rest);
  };
  runSpy = vi.spyOn(app, 'run').mockImplementation(logThrough as App['run']);
  setItem = vi.spyOn(Storage.prototype, 'setItem');
  render = vi.spyOn(app.view, 'requestRender');
  vi.useFakeTimers({ toFake: ['Date', 'performance'] });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
});

afterAll(async () => {
  vi.useRealTimers();
  observer.disconnect();
  if (process.env.KEYREPEAT402_STATS) process.stderr.write(`[keyrepeat402] ${JSON.stringify(stats)}\n`);
  if (app) {
    await closeDialogs();
    app.cancel(true);
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
  runLog = [];
});

// ---------------------------------------------------------------------------
// 가) 한 번만 할 일
// ---------------------------------------------------------------------------

describe('가) 한 번만 할 일은 1초 누르고 있어도 한 번', () => {
  it('그리기 영역: Ctrl+A·Ctrl+C는 처음 누름만 명령을 시작하고(402차가 고침), 빈 명령행 Enter의 직전 명령·F8 직교는 한 번(384차 — 통과 확인)', async () => {
    await typeCommand('REDRAW');
    blurAll();
    const fails: string[] = [];
    // 명령은 돌리지 않고 센다(Ctrl+C — jsdom에 클립보드가 없다). 고른 것이 그대로 남아 되풀이마다 같은 조건
    app.setSelection([firstHandle()]);
    await countingOnly(async () => {
      const cases: [string, KeyboardEventInit, string][] = [
        ['Ctrl+A', { key: 'a', code: 'KeyA', ctrlKey: true }, 'SELECTALL'],
        ['Ctrl+C', { key: 'c', code: 'KeyC', ctrlKey: true }, 'COPYCLIP'],
        ['Enter(직전 명령)', { key: 'Enter' }, 'REDRAW'],
      ];
      for (const [name, init, cmd] of cases) {
        const t = await hold(document.body, init);
        stats[name] = row(t);
        const n = t.runs.filter((r) => r === cmd).length;
        if (n !== 1) fails.push(`${name}: ${cmd} ${n}번 시작(1초 — 되풀이 30)`);
        if (!t.allPrevented) fails.push(`${name}: 되풀이 기본 동작을 막지 않음`);
      }
      const ortho = () => (app as unknown as { orthoOn: boolean }).orthoOn;
      const o0 = ortho();
      const t = await hold(document.body, { key: 'F8' });
      stats.F8 = row(t);
      if (ortho() === o0) fails.push('F8: 처음 누름이 직교를 뒤집지 않음');
      press(document.body, { key: 'F8' });
      await quiet();
      if (ortho() !== o0) fails.push('F8: 새로 누름이 되돌리지 않음(되풀이가 뒤집음)');
    });
    app.setSelection([]);
    expect(fails).toEqual([]);
  });

  it('명령이 연 대화 상자: 명령행 Enter를 누르고 있어도 되풀이가 그 상자를 확인하지 않는다(402차가 고침), 상자는 새로 누른 Esc로 닫힌다', async () => {
    const fails: string[] = [];
    blurAll();
    formResult = 'pending';
    app.cmd.input.focus();
    app.cmd.input.value = 'KR402FORM';
    const t = await hold(app.cmd.input, { key: 'Enter' });
    stats['명령행 Enter → 상자'] = row(t);
    if (t.runs.filter((r) => r === 'KR402FORM').length !== 1) fails.push(`KR402FORM ${t.runs.filter((r) => r === 'KR402FORM').length}번 시작`);
    if (formResult !== 'pending') fails.push(`되풀이가 상자를 확인함(${JSON.stringify(formResult)})`);
    if (dialogs() !== 1) fails.push(`상자 ${dialogs()}개(1이어야 — 확인으로 닫힘)`);
    if (!t.allPrevented) fails.push('되풀이 기본 동작을 막지 않음');
    await closeDialogs();
    if (formResult !== null) fails.push(`새로 누른 Esc 뒤 ${JSON.stringify(formResult)}(null이어야)`);
    expect(fails).toEqual([]);
  });

  it('대화 상자 목록(SCALELISTEDIT 축척 목록): Delete를 누르고 있어도 고른 한 칸만 지운다(402차가 고침), 취소하면 그대로', async () => {
    const fails: string[] = [];
    blurAll();
    await typeCommand('SCALELISTEDIT');
    const list = document.querySelector<HTMLElement>('.dialog .as-list');
    expect(list, '축척 목록').toBeTruthy();
    const items = () => list!.querySelectorAll('.as-item').length;
    const n0 = items();
    const last = [...list!.querySelectorAll<HTMLElement>('.as-item')].pop()!;
    last.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await quiet();
    list!.focus();
    const t = await hold(list!, { key: 'Delete', code: 'Delete' });
    stats['상자 목록 Delete'] = row(t);
    if (n0 - items() !== 1) fails.push(`축척 ${n0 - items()}개 지움(${n0} → ${items()} — 1이어야)`);
    if (!t.allPrevented) fails.push('되풀이 기본 동작을 막지 않음');
    await closeDialogs();
    if (dialogs()) fails.push('Esc로 상자가 닫히지 않음');
    expect(fails).toEqual([]);
  });

  it('키보드로 고른 단추(상태 막대): Enter를 누르고 있으면 되풀이는 단추를 다시 누르지 않는다 — 기본 동작을 막음(402차가 고침), 처음 누름은 단추가 받는다', async () => {
    const fails: string[] = [];
    const b = document.querySelector<HTMLButtonElement>('.statusbar button');
    expect(b, '상태 막대 단추').toBeTruthy();
    // jsdom은 :focus-visible을 모른다 — 키보드로 옮긴 초점(지금 초점)으로 흉내
    const matches = Element.prototype.matches;
    patch(Element.prototype, 'matches', function (this: Element, sel: string) {
      return sel === ':focus-visible' ? this === document.activeElement : matches.call(this, sel);
    });
    try {
      b!.focus();
      const first = press(b!, { key: 'Enter' });
      if (first.defaultPrevented) fails.push('처음 누름의 기본 동작(단추 누르기)을 막음');
      await quiet();
      tick(500);
      let pressed = 0;
      for (let i = 0; i < 30; i++) {
        tick(33);
        if (!press(focused(), { key: 'Enter', repeat: true }).defaultPrevented) pressed++;
        await quiet();
      }
      press(focused(), { key: 'Enter' }, 'keyup');
      await quiet();
      stats['단추 Enter'] = `기본 동작(단추 누르기) ${pressed}/30`;
      if (pressed) fails.push(`되풀이 ${pressed}번이 기본 동작(단추 누르기)으로`);
    } finally {
      Element.prototype.matches = matches;
      blurAll();
    }
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 이어서 할 일 — 되풀이마다 무거운 일이 쌓이지 않는지(통과 확인)
// ---------------------------------------------------------------------------

describe('나) 이어서 할 일은 되풀이마다 그대로, 무거운 일은 쌓이지 않는다', () => {
  it('Ctrl+Z·Ctrl+Y(선 31개)·Ctrl+Tab(도면 셋)·명령행 ↑·Esc: 1초에 저장소 쓰기 0·알림 칸 줄 LOG_BURST(10)+1 안·엔진 일은 한 단계에 하나·되풀이는 기본 동작을 막음', async () => {
    const fails: string[] = [];
    for (let i = 0; i < 31; i++) {
      await typeCommand('LINE');
      await typeCommand(`${i},0`);
      await typeCommand(`${i},10`);
      await typeCommand('');
    }
    blurAll();
    const check = (name: string, t: Took, want: { runs?: number; cmd?: string }) => {
      stats[name] = row(t);
      if (want.cmd && t.runs.filter((r) => r === want.cmd).length !== want.runs) fails.push(`${name}: ${want.cmd} ${t.runs.filter((r) => r === want.cmd).length}번(${want.runs}이어야 — 반복이 맞는 일)`);
      if (t.store) fails.push(`${name}: 저장소 쓰기 ${t.store}번`);
      if (t.said > 11) fails.push(`${name}: 알림 칸 줄 ${t.said}(1초 — 11 넘음)`);
      if (t.engine > t.runs.length) fails.push(`${name}: 엔진 일 ${t.engine}(단계 ${t.runs.length}보다 많음)`);
      if (!t.allPrevented) fails.push(`${name}: 되풀이 기본 동작을 막지 않음`);
    };
    check('Ctrl+Z', await hold(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true }), { cmd: 'U', runs: 31 });
    check('Ctrl+Y', await hold(document.body, { key: 'y', code: 'KeyY', ctrlKey: true }), { cmd: 'REDO', runs: 31 });
    await openSample('keys402b.dxf');
    await openSample('keys402c.dxf');
    blurAll();
    const docs: string[] = [];
    const t = await hold(document.body, { key: 'Tab', code: 'Tab', ctrlKey: true }, { between: () => docs.push(app.active!.name) });
    check('Ctrl+Tab', t, {});
    if (new Set(docs).size !== 3) fails.push(`Ctrl+Tab: 도면 ${new Set(docs).size}개를 돎(3이어야)`);
    app.cmd.input.focus();
    check('명령행 ↑', await hold(app.cmd.input, { key: 'ArrowUp', code: 'ArrowUp' }), {});
    app.cmd.input.value = '';
    blurAll();
    app.setSelection([firstHandle()]);
    const esc = await hold(document.body, { key: 'Escape', code: 'Escape' });
    check('Esc', esc, {});
    if (app.active!.selection.size) fails.push('Esc: 고른 것이 남음');
    if (esc.lines > 1) fails.push(`Esc: 기록 줄 ${esc.lines}(되풀이마다 찍음)`);
    for (const d of app.docs.filter((x) => x.name !== 'keys402.dxf')) await app.close(d, true);
    await quiet();
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 다) 누른 채 창을 떠남
// ---------------------------------------------------------------------------

describe('다) 누른 채 창을 떠나면(blur) 누르고 있던 것이 남지 않는다', () => {
  it('Ctrl+Z를 누른 채 창을 떠났다 돌아와 오는 되풀이는 앱이 받지 않는다(402차가 고침 — heldKey), Shift 직교 잠시 켜기도 풀린다(384차)', async () => {
    const fails: string[] = [];
    blurAll();
    await countingOnly(async () => {
      const t = await hold(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true }, { n: 10, between: (i) => i === 5 && void window.dispatchEvent(new Event('blur')) });
      stats['Ctrl+Z blur'] = row(t);
      const u = t.runs.filter((r) => r === 'U').length;
      if (u !== 6) fails.push(`U ${u}번(처음 누름 + 떠나기 전 되풀이 5 = 6이어야 — 돌아온 되풀이가 이어짐)`);
      if (!t.allPrevented) fails.push('떠난 뒤 되풀이의 기본 동작을 막지 않음');
    });
    press(document.body, { key: 'Shift', code: 'ShiftLeft', shiftKey: true });
    if (!priv().shiftHeld) fails.push('Shift 누름이 직교 잠시 켜기를 켜지 않음');
    window.dispatchEvent(new Event('blur'));
    if (priv().shiftHeld) fails.push('blur 뒤 Shift 직교 잠시 켜기가 남음');
    priv().setShift(false);
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라)·마) 글 칸
// ---------------------------------------------------------------------------

describe('라) 글 칸에서 누른 채 둔 키는 그 칸의 것, 마) 앱이 받은 되풀이는 기본 동작을 막는다', () => {
  it('명령행 Backspace·대화 상자 글 칸 Backspace·Delete·← 는 앱이 받지 않고 기본 동작을 막지 않는다, 명령행 LINE Enter는 한 번 시작한다', async () => {
    const fails: string[] = [];
    blurAll();
    app.cmd.input.focus();
    app.cmd.input.value = 'abc';
    const bs = await hold(app.cmd.input, { key: 'Backspace', code: 'Backspace' });
    stats['명령행 Backspace'] = row(bs);
    if (bs.runs.length || !bs.nonePrevented) fails.push(`명령행 Backspace: 실행 ${bs.runs.length}·${bs.nonePrevented ? '' : '기본 동작을 막음'}`);
    app.cmd.input.value = '';
    blurAll();
    formResult = 'pending';
    await typeCommand('KR402FORM');
    const field = document.activeElement as HTMLElement;
    if (field?.tagName !== 'INPUT' || !field.closest('.dialog')) fails.push('상자 글 칸에 초점이 없음');
    for (const [name, init] of [
      ['상자 글 칸 Backspace', { key: 'Backspace', code: 'Backspace' }],
      ['상자 글 칸 Delete', { key: 'Delete', code: 'Delete' }],
      ['상자 글 칸 ←', { key: 'ArrowLeft', code: 'ArrowLeft' }],
    ] as [string, KeyboardEventInit][]) {
      const t = await hold(field, init);
      stats[name] = row(t);
      if (t.runs.length || !t.nonePrevented) fails.push(`${name}: 실행 ${t.runs.length}·${t.nonePrevented ? '' : '기본 동작을 막음'}`);
    }
    if (formResult !== 'pending' || dialogs() !== 1) fails.push('글 칸 키가 상자를 닫음');
    await closeDialogs();
    blurAll();
    app.cmd.input.focus();
    app.cmd.input.value = 'LINE';
    const ln = await hold(app.cmd.input, { key: 'Enter' });
    stats['명령행 LINE Enter'] = row(ln);
    const starts = ln.runs.filter((r) => r === 'LINE').length;
    if (starts !== 1) fails.push(`명령행 LINE Enter: LINE ${starts}번 시작`);
    app.cancel(true);
    await quiet();
    blurAll();
    expect(fails).toEqual([]);
  });

  it('잡히지 않은 예외·약속 거부가 없다', () => {
    expect(unhandled).toEqual([]);
  });
});
