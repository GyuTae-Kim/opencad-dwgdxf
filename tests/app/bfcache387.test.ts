// @vitest-environment jsdom
/**
 * 387차: 뒤로·앞으로 가기와 쪽 되살림(bfcache) 견딤 감사(STEP 274·NC 261·SKP 277차와 같은 주제). 표는 docs/CHANGELOG.md 387차 절.
 * 브라우저는 이 앱에서 다른 쪽으로 갔다가 「뒤로」로 돌아오면 쪽을 처음부터 읽지 않고 멈춰 둔 그대로 되살린다(떠날 때 pagehide, 돌아올 때 pageshow —
 * 둘 다 persisted: true). 그 사이 keyup·blur는 오지 않을 수 있고, 다른 탭은 저장소를 바꿀 수 있다. 시험 차례는 실제 사용 그대로:
 * 상태를 만든다 → pagehide(persisted) → (그사이 다른 탭이 저장소를 바꿈) → pageshow(persisted).
 * 가) 누르고 있음(Shift 직교 잠시 켜기·스페이스 끌기·Ctrl 한 번 누르기)은 쪽을 떠날 때 풀린다(387차가 고침 — 전에는 창 blur에서만 풀려
 *     되살린 쪽에서 친 거리가 남은 직교 방향으로, 모든 왼쪽 누름이 화면 이동으로 갔다). 명령 진행 중 물음은 사용자 상태라 그대로(통과 확인).
 * 나) 되살린 시작 화면의 최근 문서는 다시 읽는다(387차가 고침 — 전에는 그사이 다른 탭이 연 문서·「n분 전」 글이 떠날 때 그대로). 첫 읽기(persisted: false)는 그대로.
 * 다) Alt·⌘+←·→·⌘[·⌘](뒤로·앞으로 가기)는 그리기 영역·명령행·도면 탭·도면층 필터 트리가 막지 않는다(트리는 387차가 고침 — 하위 필터가 있는 줄에서 막았다).
 * 마) 떠나기 경고(beforeunload)는 고친 도면이 있는 동안만 건다(387차가 고침 — 늘 걸어 두면 일부 브라우저가 쪽을 되살림 캐시에 넣지 않는다).
 *     고침(명령)·명령 취소·다시 하기·저장(markSaved)·바로 고침 표시·닫기마다 듣개와 경고가 맞는다.
 * 진짜 시작 길(src/editor.ts startEditor — keyrepeat384 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음). 스페이스 끌기만 진짜 CadView(가짜 GL).
 * 시험마다 어긴 것을 모두 모아 한 번에 낸다(첫 단언에서 멈추지 않게).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { layerFilterPanel } from '../../src/app/layerfilter-ui';
import { RecentStore } from '../../src/app/recent';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것(keyrepeat384 꼴 — 스페이스 끌기 시험의 진짜 CadView만 쓴다) */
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

/** 창에 살아 있는 beforeunload 처리기(시작 전에 창의 달기·떼기를 감싸 센다 — 브라우저처럼 같은 처리기는 하나) */
const leaveGuards = new Set<unknown>();
function watchLeaveGuards(): void {
  const t: EventTarget = window;
  const add = t.addEventListener;
  const remove = t.removeEventListener;
  patch(window, 'addEventListener', function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | AddEventListenerOptions) {
    add.call(this, type, fn, o);
    if (type === 'beforeunload' && fn) leaveGuards.add(fn);
  });
  patch(window, 'removeEventListener', function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | EventListenerOptions) {
    remove.call(this, type, fn, o);
    if (type === 'beforeunload' && fn) leaveGuards.delete(fn);
  });
}
/** 떠나려 할 때 브라우저가 경고를 띄우는지(처리기가 기본 동작을 막았는지) */
function warnsOnLeave(): boolean {
  const ev = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(ev);
  return ev.defaultPrevented;
}

/** 쪽 사건(pagehide·pageshow). jsdom에 PageTransitionEvent가 없거나 persisted를 받지 않으면 사건 속성을 덮어쓴다 */
function pageEvent(type: 'pagehide' | 'pageshow', persisted: boolean): Event {
  const C = (globalThis as { PageTransitionEvent?: typeof PageTransitionEvent }).PageTransitionEvent;
  const ev: Event = C ? new C(type, { persisted }) : new Event(type);
  if ((ev as PageTransitionEvent).persisted !== persisted) Object.defineProperty(ev, 'persisted', { value: persisted });
  return ev;
}
/** 쪽을 떠난다(되살림 캐시에 멈춰 둠) */
function leavePage(): void {
  window.dispatchEvent(pageEvent('pagehide', true));
}
/** 쪽으로 돌아온다(persisted: 되살림이면 true, 처음 읽기면 false) */
async function comeBack(persisted = true): Promise<void> {
  window.dispatchEvent(pageEvent('pageshow', persisted));
  await quiet();
}

/** keydown 사건(거품 오름·막을 수 있음) */
function kev(init: KeyboardEventInit, type = 'keydown'): KeyboardEvent {
  return new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init });
}
function press(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const ev = kev(init);
  target.dispatchEvent(ev);
  return ev;
}

let app: App;
/** App의 감춘 칸(읽기·가짜용) */
type Priv = {
  running: { name: string } | null;
  shiftHeld: boolean;
  ctrlTap: { downAt: number | null };
  pressEnter(inCmd: boolean): void;
};
const priv = () => app as unknown as Priv;
const runName = () => priv().running?.name ?? null;
async function typeCommand(text: string): Promise<void> {
  app.cmd.input.value = text;
  press(app.cmd.input, { key: 'Enter' });
  await quiet();
}
function blurAll(): void {
  (document.activeElement as HTMLElement | null)?.blur?.();
}
const sample = () => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
async function openSample(name: string): Promise<DocState> {
  const st = await app.openFile(name, sample(), 'sample');
  expect(st).toBeTruthy();
  await quiet();
  return st as DocState;
}
/** 지금 공간의 첫 객체를 지운다(도면을 고친다 — 진짜 ERASE) */
async function eraseOne(): Promise<void> {
  const st = app.active!;
  const h = st.doc.blocks.get(st.space)?.entities.find((e) => st.doc.entityIndex.has(e.handle))?.handle;
  expect(h, '지울 객체').toBeTruthy();
  st.selection.add(h!);
  await app.run('ERASE');
  await quiet();
}

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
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
  watchLeaveGuards();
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
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

// ---------------------------------------------------------------------------
// 마) 떠나기 경고 — 시작 화면(도면 없음)부터 차례로
// ---------------------------------------------------------------------------

describe('마) 떠나기 경고는 고친 도면이 있는 동안만 건다(387차가 고침)', () => {
  it('고침·명령 취소·다시 하기·저장·바로 고침 표시·닫기마다 beforeunload 듣개와 경고가 맞는다', async () => {
    const fails: string[] = [];
    const check = (step: string, guarded: boolean) => {
      const got = `${leaveGuards.size}/${warnsOnLeave()}`;
      const want = guarded ? '1/true' : '0/false';
      if (got !== want) fails.push(`${step}: 듣개/경고 ${got} (바람 ${want})`);
    };
    check('시작 화면(도면 없음)', false);
    const a = await openSample('leave-a.dxf');
    check('깨끗한 도면을 엶', false);
    await eraseOne();
    if (!a.session?.dirty) fails.push('ERASE 뒤 고침 표시 없음(시험 전제)');
    check('ERASE로 고침', true);
    await app.run('U');
    await quiet();
    check('U로 되돌려 깨끗함', false);
    await app.run('REDO');
    await quiet();
    check('REDO로 다시 고침', true);
    a.session!.markSaved();
    check('저장(save.ts가 부르는 markSaved)', false);
    a.session!.dirty = true;
    check('바로 고침 표시(viewtools-iso.ts 꼴)', true);
    const b = await openSample('leave-b.dxf');
    check('깨끗한 둘째 도면을 엶(첫 도면은 고친 채)', true);
    await eraseOne();
    await app.close(a, true);
    check('고친 첫 도면을 버리고 닫음(둘째도 고친 채)', true);
    await app.close(b, true);
    check('고친 둘째 도면도 버리고 닫음(도면 없음)', false);
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 시작 화면의 최근 문서
// ---------------------------------------------------------------------------

describe('나) 되살린 시작 화면의 최근 문서는 다시 읽는다(387차가 고침)', () => {
  it('그사이 다른 탭이 연 문서가 되살린 뒤 목록에 보이고, 처음 읽기(persisted: false)는 목록을 그대로 둔다', async () => {
    const fails: string[] = [];
    app.activate(null);
    await quiet();
    const names = () => [...document.querySelectorAll('.recent-name')].map((e) => e.textContent ?? '');
    const before = names();
    leavePage();
    // 다른 탭이 같은 저장소에 최근 문서를 남긴다
    if (!(await new RecentStore().add('other-tab387.dxf', sample()))) fails.push('다른 탭 최근 문서 쓰기 실패(시험 전제)');
    await comeBack(false);
    if (names().includes('other-tab387.dxf')) fails.push(`처음 읽기(persisted: false)에 목록을 다시 읽음: ${names().join(',')}`);
    await comeBack(true);
    if (!names().includes('other-tab387.dxf')) fails.push(`되살린 뒤 다른 탭이 연 문서가 목록에 없음: [${names().join(',')}] (떠날 때 [${before.join(',')}])`);
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 가) 누르고 있음·명령 물음
// ---------------------------------------------------------------------------

describe('가) 쪽을 떠날 때 누르고 있음이 풀린다(387차가 고침)·명령 물음은 그대로', () => {
  beforeAll(async () => {
    await openSample('held.dxf');
  });

  it('Shift 직교 잠시 켜기·Ctrl 한 번 누르기는 pagehide에 풀리고, 돌아온 뒤에도 풀린 채', async () => {
    const fails: string[] = [];
    blurAll();
    press(document.body, { key: 'Shift', code: 'ShiftLeft', shiftKey: true });
    if (!priv().shiftHeld) fails.push('Shift를 눌러도 잠시 켜기가 없음(시험 전제)');
    leavePage();
    if (priv().shiftHeld) fails.push('pagehide 뒤 Shift 직교 잠시 켜기가 남음');
    await comeBack(true);
    if (priv().shiftHeld) fails.push('되살린 뒤 Shift 직교 잠시 켜기가 남음');
    window.dispatchEvent(kev({ key: 'Shift', code: 'ShiftLeft' }, 'keyup'));
    press(document.body, { key: 'Control', code: 'ControlLeft', ctrlKey: true });
    if (priv().ctrlTap.downAt === null) fails.push('Ctrl을 눌러도 한 번 누르기 시각이 없음(시험 전제)');
    leavePage();
    if (priv().ctrlTap.downAt !== null) fails.push('pagehide 뒤 Ctrl 한 번 누르기 시각이 남음(돌아와 뗀 Ctrl이 한 번 누르기로 읽힐 수 있음)');
    await comeBack(true);
    window.dispatchEvent(kev({ key: 'Control', code: 'ControlLeft' }, 'keyup'));
    expect(fails).toEqual([]);
  });

  it('스페이스 끌기(view.ts — 진짜 CadView, 가짜 GL)는 pagehide에 풀린다', async () => {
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
    const held = () => (v as unknown as { spaceHeld: boolean }).spaceHeld;
    const fails: string[] = [];
    try {
      blurAll();
      press(document.body, { key: ' ', code: 'Space' });
      if (!held()) fails.push('스페이스를 눌러도 끌기 상태가 없음(시험 전제)');
      leavePage();
      if (held()) fails.push('pagehide 뒤 스페이스 끌기가 남음(되살린 뒤 모든 왼쪽 누름이 화면 이동)');
      await comeBack(true);
      if (held()) fails.push('되살린 뒤 스페이스 끌기가 남음');
    } finally {
      enter.mockRestore();
      window.dispatchEvent(kev({ key: ' ', code: 'Space' }, 'keyup'));
      host.remove();
    }
    expect(fails).toEqual([]);
  });

  it('명령 진행 중 물음은 떠났다 돌아와도 그대로 이어진다(통과 확인)', async () => {
    blurAll();
    await typeCommand('LINE');
    const prompt = app.cmd.prompt;
    leavePage();
    await comeBack(true);
    expect([runName(), app.cmd.prompt]).toEqual(['LINE', prompt]);
    press(app.cmd.input, { key: 'Escape' });
    await quiet();
    expect(runName()).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 다) 뒤로·앞으로 가기 키
// ---------------------------------------------------------------------------

describe('다) 뒤로·앞으로 가기 키(Alt·⌘+←·→·⌘[·⌘])를 앱이 막지 않는다', () => {
  it('그리기 영역·명령행·도면 탭·도면층 필터 트리(387차가 고침) — 수정 키 없는 트리 ←·→는 그대로 접고 편다', () => {
    const fails: string[] = [];
    const nav: [string, KeyboardEventInit][] = [
      ['Alt+←', { key: 'ArrowLeft', code: 'ArrowLeft', altKey: true }],
      ['Alt+→', { key: 'ArrowRight', code: 'ArrowRight', altKey: true }],
      ['⌘+←', { key: 'ArrowLeft', code: 'ArrowLeft', metaKey: true }],
      ['⌘+→', { key: 'ArrowRight', code: 'ArrowRight', metaKey: true }],
      ['⌘[', { key: '[', code: 'BracketLeft', metaKey: true }],
      ['⌘]', { key: ']', code: 'BracketRight', metaKey: true }],
    ];
    const box = document.body.appendChild(document.createElement('div'));
    try {
      box.append(layerFilterPanel(app, () => {}).wrap(document.createElement('div')));
      const tree = box.querySelector<HTMLElement>('.lf-tree');
      const tab = document.querySelector<HTMLElement>('.filetab-open');
      const places: [string, HTMLElement | null][] = [
        ['그리기 영역(본문)', document.body],
        ['명령행', app.cmd.input],
        ['도면 탭', tab],
        ['도면층 필터 트리', tree],
      ];
      for (const [where, el] of places) {
        if (!el) {
          fails.push(`${where}: 칸 없음(시험 전제)`);
          continue;
        }
        el.focus?.();
        for (const [name, init] of nav) if (press(el, init).defaultPrevented) fails.push(`${where}: ${name}을(를) 막음`);
      }
      // 수정 키 없는 ←는 트리가 받는다(맨 위 줄 접기 — 하위가 있으면)
      if (tree && !press(tree, { key: 'ArrowLeft', code: 'ArrowLeft' }).defaultPrevented) fails.push('도면층 필터 트리: 수정 키 없는 ←를 받지 않음(맨 위 줄에 하위 필터가 없으면 시험 전제)');
    } finally {
      box.remove();
      blurAll();
    }
    expect(fails).toEqual([]);
  });
});

describe('끝', () => {
  it('잡히지 않은 예외가 없다', async () => {
    await quiet();
    expect(unhandled).toEqual([]);
  });
});
