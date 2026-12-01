// @vitest-environment jsdom
/**
 * 394차: 탭 숨김·되돌아옴(백그라운드 탭·절전) 견딤 감사(STEP 283·SKP 286차와 같은 주제). 표는 docs/CHANGELOG.md 394차 절.
 * 숨은 탭에서는 rAF가 멈추고 시계가 늦춰지며, 휴대폰 브라우저는 숨은 탭을 알림 없이 없앨 수 있다(pagehide·beforeunload 없이 — visibilitychange → hidden이
 * 마지막으로 믿을 수 있는 사건이다).
 * 가) 고친 도면이 있으면 숨을 때(·pagehide) 자동 저장을 바로 시작한다 — 때가 된 도면 셈과 상관없이 한 번. SAVETIME 0이면 하지 않고, 같은 세대는 다시 저장하지
 *     않으며, 진행 중이면 건너뛴다(394차가 고침 — 전에는 30초 시계가 때가 된 도면만 저장해 처음 고친 도면은 SAVETIME 뒤까지 자동 저장본이 없었다).
 * 나) 시간으로 닫는 알림(정보·경고·오류)은 숨은 동안 시계를 멈추고 보이면 ms를 처음부터 다시 잰다(394차가 고침 — WCAG 2.2.1). 단추 있는 알림은 시간으로 닫지 않는다.
 * 다) 폴링(디자인센터·블록 팔레트 800 ms는 진짜로, 참조 편집·참조 비교·도면 비교 250 ms는 소스로)은 숨으면 멈추고 보이면 다시 돈다(394차가 고침). 자동 저장 30초
 *     시계는 숨은 동안에도 돈다.
 * 라) 숨는 순간 누르고 있던 키(Shift 직교·Ctrl 한 번 누르기)·끌기(올가미·창)는 숨김·pagehide에 풀리고 앱이 view.releaseHeld를 부른다. 진짜 CadView(가짜 GL)의
 *     releaseHeld는 손가락·조준 시계·화면 이동·오른쪽 끌기·스페이스를 놓은 것으로 한다(394차가 고침).
 * 진짜 시작 길(src/editor.ts startEditor — bfcache387 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음, save는 셈만). 숨김은 document.visibilityState·hidden을
 * 덮어쓰고 visibilitychange를 보낸다(파일 끝에 되돌림). 알림 시계는 그 시험 안에서만 가짜 setTimeout(끝에 진짜로). 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { listRecovery } from '../../src/app/autosave';
import { DocState } from '../../src/app/docstate';
import { prefSet } from '../../src/app/prefstore';
import { toast } from '../../src/app/ui/dom';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것(bfcache387 꼴 — 라)의 진짜 CadView만 쓴다), 앱 view가 releaseHeld를 부른 수, 엔진 save 수 */
const gl = vi.hoisted(() => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return { noop, released: 0, saves: 0 };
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
    override releaseHeld(): void {
      gl.released++;
    }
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
    /** 자동 저장이 부르는 저장 — 수만 센다(작은 바이트) */
    async save(): Promise<{ data: Uint8Array }> {
      gl.saves++;
      return { data: new Uint8Array([48, 10]) };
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

const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
/** 읽기 접근자로 덮어쓴다(visibilityState·hidden — 끝에 원래대로: 문서 자신에 없던 것은 지워 Document.prototype 것이 다시 보이게) */
function patchGet(o: object, name: string, get: () => unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, get });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

/** 탭이 숨었는가(가짜 — document.visibilityState·hidden이 읽는다) */
let hiddenNow = false;
/** 탭을 숨기거나 보이게 한다(브라우저처럼 문서에 visibilitychange) */
function setHidden(h: boolean): void {
  hiddenNow = h;
  document.dispatchEvent(new Event('visibilitychange'));
}

/** 살아 있는 setInterval(id → ms) — 창·전역 둘 다 감싼다(listeners364 꼴) */
const live = new Map<unknown, number>();
const liveOf = (ms: number) => [...live.values()].filter((m) => m === ms).length;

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

/** keydown 사건(거품 오름·막을 수 있음) */
function kev(init: KeyboardEventInit, type = 'keydown'): KeyboardEvent {
  return new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init });
}
function press(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const ev = kev(init);
  target.dispatchEvent(ev);
  return ev;
}
/** 포인터 사건(jsdom에 PointerEvent가 없어 MouseEvent에 pointerId·pointerType을 붙인다 — aimcover26 꼴) */
function pev(type: string, x: number, y: number, o: { id: number; kind: 'mouse' | 'touch'; button?: number; buttons?: number }): PointerEvent {
  const ev = new MouseEvent(type, { clientX: x, clientY: y, button: o.button ?? 0, buttons: o.buttons ?? 0, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pointerId', { value: o.id });
  Object.defineProperty(ev, 'pointerType', { value: o.kind });
  return ev as PointerEvent;
}

let app: App;
/** App의 감춘 칸(읽기·가짜용) */
type Priv = {
  shiftHeld: boolean;
  ctrlTap: { downAt: number | null };
  press: { kind: string } | null;
  pressEnter(inCmd: boolean): void;
};
const priv = () => app as unknown as Priv;
function blurAll(): void {
  (document.activeElement as HTMLElement | null)?.blur?.();
}
const sample = () => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
/** 지금 공간에서 아직 있는 객체 하나를 지운다(도면을 고친다 — 진짜 ERASE, 편집 세대가 바뀐다) */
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
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  const si = globalThis.setInterval;
  const ci = globalThis.clearInterval;
  const setI = (f: () => void, ms?: number) => {
    const id = si(f, ms);
    live.set(id, ms ?? 0);
    return id;
  };
  const clearI = (id?: unknown) => {
    live.delete(id);
    ci(id as never);
  };
  for (const o of new Set<object>([globalThis, window])) {
    patch(o, 'setInterval', setI);
    patch(o, 'clearInterval', clearI);
  }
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
});

afterAll(async () => {
  vi.useRealTimers();
  hiddenNow = false;
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  prefSet('opencad.savetime', null);
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  // 남은 시계(자동 저장 30초 등)는 공용 파일 끝 정리(tests/file-end-timers.ts)가 비운다. 여기서는 감싼 setInterval·visibilityState·hidden을 되돌린다
  for (const u of undo.reverse()) u();
});

// ---------------------------------------------------------------------------
// 나) 알림 시계 — 도면을 열기 전에(가짜 setTimeout을 쓰는 동안 자동 저장·가짜 저장소가 돌지 않게)
// ---------------------------------------------------------------------------

describe('394차 탭 숨김·되돌아옴', () => {
  it('나) 시간으로 닫는 알림은 숨은 동안 닫히지 않고, 보이면 ms를 처음부터 다시 잰다(단추 있는 알림은 시간으로 닫지 않음)', () => {
    const fails: string[] = [];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let action: HTMLElement | null = null;
    try {
      const up = (t: HTMLElement) => t.isConnected;
      // 대조: 보이는 동안은 4.2초 뒤 닫힌다(그대로)
      const a = toast('숨김 시험 대조 알림', 'info', 4200);
      vi.advanceTimersByTime(4300);
      if (up(a)) fails.push('보이는 동안 4.2초가 지나도 닫히지 않음(시험 전제)');
      // 떠 있던 경고: 1초 뒤 숨김 → 숨은 채 10분
      const b = toast('숨김 시험 경고 알림', 'warn', 4200);
      vi.advanceTimersByTime(1000);
      setHidden(true);
      vi.advanceTimersByTime(600_000);
      if (!up(b)) fails.push('떠 있던 경고 알림이 숨은 동안 닫힘(돌아온 사용자가 읽지 못함)');
      // 숨은 동안 뜬 오류·정보·단추 알림
      const c = toast('숨김 시험 오류 알림', 'error', 4200);
      const d = toast('숨김 시험 정보 알림', 'info', 8000);
      action = toast('숨김 시험 단추 알림', 'warn', 4200, { label: '다시 시도', run() {} });
      vi.advanceTimersByTime(600_000);
      if (!up(c)) fails.push('숨은 동안 뜬 오류 알림이 돌아오기 전에 닫힘');
      if (!up(d)) fails.push('숨은 동안 뜬 정보 알림이 돌아오기 전에 닫힘');
      if (!up(action)) fails.push('단추 있는 알림이 숨은 동안 닫힘(그대로여야 함)');
      setHidden(false);
      // 보인 뒤 ms를 처음부터: 4초 뒤에는 아직 떠 있다
      vi.advanceTimersByTime(4000);
      if (!up(b) || !up(c)) fails.push(`보인 뒤 4초 만에 닫힘(경고 ${up(b) ? '남음' : '닫힘'}·오류 ${up(c) ? '남음' : '닫힘'} — ms를 처음부터 다시 재지 않음)`);
      // 다 지나면 닫힌다(시간으로 닫는 꼴은 그대로)
      vi.advanceTimersByTime(4500);
      if (up(b) || up(c) || up(d)) fails.push('보인 뒤 8.5초가 지나도 닫히지 않음');
      if (!up(action)) fails.push('단추 있는 알림이 시간으로 닫힘');
    } finally {
      action?.remove();
      if (hiddenNow) setHidden(false);
      vi.useRealTimers();
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  // ---------------------------------------------------------------------------
  // 다) 폴링
  // ---------------------------------------------------------------------------

  it('다) 디자인센터·블록 팔레트의 800 ms 폴링은 숨으면 멈추고 보이면 다시 돈다 — 자동 저장 30초 시계는 그대로, 250 ms 셋도 같은 시계(소스)', async () => {
    const fails: string[] = [];
    if (liveOf(30_000) !== 1) fails.push(`자동 저장 30초 시계 ${liveOf(30_000)}개(시험 전제 1)`);
    await app.run('ADCENTER');
    await app.run('BLOCKSPALETTE');
    await quiet();
    if (liveOf(800) !== 2) fails.push(`팔레트 둘을 연 뒤 800 ms 폴링 ${liveOf(800)}개(시험 전제 2)`);
    setHidden(true);
    await quiet();
    if (liveOf(800) !== 0) fails.push(`숨은 동안 800 ms 폴링 ${liveOf(800)}개가 돈다(바람 0 — 숨은 탭에서 1초마다 깨어 셈)`);
    if (liveOf(30_000) !== 1) fails.push(`숨은 동안 자동 저장 30초 시계 ${liveOf(30_000)}개(바람 1 — 돌아야 함)`);
    setHidden(false);
    await quiet();
    if (liveOf(800) !== 2) fails.push(`보인 뒤 800 ms 폴링 ${liveOf(800)}개(바람 2 — 다시 돌아야 함)`);
    await app.run('ADCCLOSE');
    await app.run('BLOCKSPALETTECLOSE');
    await quiet();
    if (liveOf(800) !== 0) fails.push(`팔레트를 닫은 뒤 800 ms 폴링 ${liveOf(800)}개(바람 0)`);
    // 폴링 다섯 자리는 모두 보이는 동안만 도는 시계로(창 시계를 직접 걸지 않는다)
    for (const f of ['refedit.ts', 'xcompare.ts', 'compare-session.ts', 'designcenter.ts', 'blkcmds-palette.ts']) {
      const src = readFileSync(join(process.cwd(), 'src/app', f), 'utf8');
      if (src.includes('setInterval(')) fails.push(`${f}: setInterval을 직접 건다(숨은 동안도 돎)`);
      if (!src.includes('visibleInterval(')) fails.push(`${f}: visibleInterval을 쓰지 않음`);
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  // ---------------------------------------------------------------------------
  // 가) 자동 저장
  // ---------------------------------------------------------------------------

  it('가) 고친 도면이 있으면 숨을 때·pagehide에 자동 저장을 바로 시작한다 — 같은 세대는 다시 하지 않고, 잇단 숨김은 하나, SAVETIME 0이면 하지 않는다', async () => {
    const fails: string[] = [];
    const st = await app.openFile('hidden-a.dxf', sample(), 'sample');
    expect(st).toBeTruthy();
    await quiet();
    const at = (step: string, want: number) => {
      if (gl.saves !== want) fails.push(`${step}: 저장 ${gl.saves}번(바람 ${want})`);
    };
    at('깨끗한 도면을 엶', 0);
    setHidden(true);
    await quiet();
    at('깨끗한 도면에서 숨김', 0);
    setHidden(false);
    await eraseOne();
    if (!st!.session?.dirty) fails.push('ERASE 뒤 고침 표시 없음(시험 전제)');
    at('고친 뒤 보이는 동안(처음 고친 도면은 SAVETIME 뒤 — 그대로)', 0);
    setHidden(true);
    await quiet();
    at('고친 뒤 숨김 — 바로 자동 저장 시작', 1);
    if (!(await listRecovery()).length) fails.push('숨긴 뒤 자동 저장본이 없음');
    setHidden(false);
    setHidden(true);
    await quiet();
    at('고침 없이 다시 숨김(같은 세대)', 1);
    setHidden(false);
    await eraseOne();
    // 잇단 숨김(보임을 사이에) — 진행 중이면 건너뛴다
    setHidden(true);
    setHidden(false);
    setHidden(true);
    await quiet();
    at('다시 고친 뒤 잇단 숨김 둘', 2);
    setHidden(false);
    prefSet('opencad.savetime', '0');
    await eraseOne();
    setHidden(true);
    await quiet();
    at('SAVETIME 0(자동 저장 끔)에서 고친 뒤 숨김', 2);
    setHidden(false);
    prefSet('opencad.savetime', null);
    // 쪽을 떠남(pagehide) — 숨김 사건이 먼저 오지 않는 브라우저 몫
    const ev = new Event('pagehide');
    Object.defineProperty(ev, 'persisted', { value: true });
    window.dispatchEvent(ev);
    await quiet();
    at('SAVETIME을 되돌린 뒤 pagehide', 3);
    const back = new Event('pageshow');
    Object.defineProperty(back, 'persisted', { value: true });
    window.dispatchEvent(back);
    await quiet();
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  // ---------------------------------------------------------------------------
  // 라) 누르고 있던 것
  // ---------------------------------------------------------------------------

  it('라) 숨으면 Shift 직교·Ctrl 한 번 누르기·올가미(창) 끌기가 풀리고 앱이 view.releaseHeld를 부른다(pagehide도)', async () => {
    const fails: string[] = [];
    blurAll();
    gl.released = 0;
    press(document.body, { key: 'Shift', code: 'ShiftLeft', shiftKey: true });
    press(document.body, { key: 'Control', code: 'ControlLeft', ctrlKey: true });
    if (!priv().shiftHeld) fails.push('Shift를 눌러도 잠시 켜기가 없음(시험 전제)');
    if (priv().ctrlTap.downAt === null) fails.push('Ctrl을 눌러도 한 번 누르기 시각이 없음(시험 전제)');
    // 빈 곳을 누른 채 끈다(명령 없음 — 창·올가미 고르기)
    const ev = pev('pointerdown', 50, 50, { id: 1, kind: 'mouse' });
    const events = (app.view as unknown as { events: Record<string, (...a: unknown[]) => void> }).events;
    events.down!({ x: -390, y: 290 }, { x: 10, y: 10 }, ev);
    events.drag!({ x: 10, y: 10 }, { x: 60, y: 70 }, false, ev);
    events.drag!({ x: 10, y: 10 }, { x: 90, y: 120 }, false, ev);
    const o = app.view.overlay;
    if (!priv().press) fails.push('누른 채 끌어도 누름이 없음(시험 전제)');
    if (!o.lasso && !o.windowRect) fails.push('누른 채 끌어도 올가미·창 그림이 없음(시험 전제)');
    setHidden(true);
    await quiet();
    if (priv().shiftHeld) fails.push('숨은 뒤 Shift 직교 잠시 켜기가 남음(돌아와 친 거리가 직교 방향으로)');
    if (priv().ctrlTap.downAt !== null) fails.push('숨은 뒤 Ctrl 한 번 누르기 시각이 남음');
    if (priv().press) fails.push(`숨은 뒤 누름(${priv().press?.kind})이 남음(돌아오면 단추 없이 끌기가 커서를 따라감)`);
    if (o.lasso || o.windowRect) fails.push('숨은 뒤 올가미·창 그림이 남음');
    if (gl.released < 1) fails.push('숨김에 view.releaseHeld를 부르지 않음(손가락·화면 이동·스페이스가 남음)');
    setHidden(false);
    await quiet();
    const before = gl.released;
    const leave = new Event('pagehide');
    Object.defineProperty(leave, 'persisted', { value: true });
    window.dispatchEvent(leave);
    if (gl.released <= before) fails.push('pagehide에 view.releaseHeld를 부르지 않음');
    const back = new Event('pageshow');
    Object.defineProperty(back, 'persisted', { value: true });
    window.dispatchEvent(back);
    window.dispatchEvent(kev({ key: 'Shift', code: 'ShiftLeft' }, 'keyup'));
    window.dispatchEvent(kev({ key: 'Control', code: 'ControlLeft' }, 'keyup'));
    await quiet();
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('라) 진짜 CadView(가짜 GL)의 releaseHeld: 손가락·조준 시계·화면 이동·오른쪽 끌기·스페이스를 놓은 것으로 — 돌아와 새 손가락이 두 손가락 확대가 되지 않는다', async () => {
    const { CadView } = await vi.importActual<typeof import('../../src/app/view')>('../../src/app/view');
    const { AIM_HOLD_MS } = await import('../../src/app/aim');
    const host = document.body.appendChild(document.createElement('div'));
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => gl.noop) as never;
    let v: InstanceType<typeof CadView>;
    try {
      v = new CadView(host);
    } finally {
      HTMLCanvasElement.prototype.getContext = get;
    }
    const doc = new DocState(1, createNewDocument('metric'), 'hidden-view.dxf', 0, 0);
    doc.cameras.set(MODEL_SPACE, { cx: 0, cy: 0, scale: 1 });
    v.on({ move() {}, down() {}, click() {}, drag() {}, viewChanged() {}, leave() {}, rightDown: () => true, rightDrag() {} } as unknown as Parameters<typeof v.on>[0]);
    v.setState(doc);
    v.aimEnabled = () => true;
    type VPriv = { touches: Map<number, unknown>; pinch: unknown; aim: unknown; panning: unknown; leftDown: unknown; spaceHeld: boolean; rightDrag: { active: boolean } };
    const p = () => v as unknown as VPriv;
    const release = () => {
      const f = (v as unknown as { releaseHeld?: () => void }).releaseHeld;
      if (typeof f === 'function') f.call(v);
      else fails.push('CadView에 releaseHeld가 없음');
    };
    const enter = vi.spyOn(priv(), 'pressEnter').mockImplementation(() => {});
    const fails: string[] = [];
    try {
      // 손가락 하나를 댄 채 숨음 → 조준 시계가 숨은 동안 울리지 않고, 돌아와 새 손가락은 한 손가락
      v.el.dispatchEvent(pev('pointerdown', 100, 100, { id: 11, kind: 'touch' }));
      if (p().touches.size !== 1) fails.push('손가락을 대도 누름이 없음(시험 전제)');
      release();
      const t0 = Date.now();
      while (Date.now() - t0 < AIM_HOLD_MS + 150) await new Promise((r) => setTimeout(r, 25));
      if (p().aim) fails.push('놓은 뒤에도 조준 시계가 울려 조준이 켜짐');
      if (p().touches.size) fails.push(`놓은 뒤 손가락 ${p().touches.size}개가 남음`);
      v.el.dispatchEvent(pev('pointerdown', 200, 150, { id: 12, kind: 'touch' }));
      if (p().pinch || p().touches.size !== 1) fails.push(`돌아와 댄 새 손가락이 남은 손가락과 두 손가락 확대가 됨(손가락 ${p().touches.size}개)`);
      v.el.dispatchEvent(pev('pointerup', 200, 150, { id: 12, kind: 'touch' }));
      v.el.dispatchEvent(pev('pointercancel', 100, 100, { id: 11, kind: 'touch' }));
      // 가운데 단추로 화면 이동 중 숨음 → 돌아와 단추 없이 움직여도 화면이 옮지 않는다
      v.el.dispatchEvent(pev('pointerdown', 300, 300, { id: 1, kind: 'mouse', button: 1, buttons: 4 }));
      if (!p().panning) fails.push('가운데 단추를 눌러도 화면 이동이 없음(시험 전제)');
      release();
      const cam = { ...v.camera() };
      v.el.dispatchEvent(pev('pointermove', 360, 340, { id: 1, kind: 'mouse' }));
      const now = v.camera();
      if (p().panning || now.cx !== cam.cx || now.cy !== cam.cy) fails.push('놓은 뒤 단추 없이 움직여도 화면 이동이 이어짐');
      if (v.el.classList.contains('cursor-grab')) fails.push('놓은 뒤 잡기 커서가 남음');
      v.el.dispatchEvent(pev('pointerup', 360, 340, { id: 1, kind: 'mouse', button: 1 }));
      // 오른쪽 끌기·왼쪽 누름
      v.el.dispatchEvent(pev('pointerdown', 120, 120, { id: 1, kind: 'mouse', button: 2, buttons: 2 }));
      if (!p().rightDrag.active) fails.push('오른쪽 단추를 눌러도 끌기 지켜보기가 없음(시험 전제)');
      release();
      if (p().rightDrag.active) fails.push('놓은 뒤 오른쪽 끌기가 남음');
      v.el.dispatchEvent(pev('pointerup', 120, 120, { id: 1, kind: 'mouse', button: 2 }));
      v.el.dispatchEvent(pev('pointerdown', 130, 130, { id: 1, kind: 'mouse', button: 0, buttons: 1 }));
      v.el.dispatchEvent(pev('pointermove', 180, 190, { id: 1, kind: 'mouse', buttons: 1 }));
      if (!p().leftDown) fails.push('왼쪽 단추로 끌어도 누름이 없음(시험 전제)');
      release();
      if (p().leftDown) fails.push('놓은 뒤 왼쪽 누름(끌기)이 남음');
      v.el.dispatchEvent(pev('pointerup', 180, 190, { id: 1, kind: 'mouse', button: 0 }));
      // 스페이스 끌기
      blurAll();
      press(document.body, { key: ' ', code: 'Space' });
      if (!p().spaceHeld) fails.push('스페이스를 눌러도 끌기 상태가 없음(시험 전제)');
      release();
      if (p().spaceHeld) fails.push('놓은 뒤 스페이스 끌기가 남음');
    } finally {
      enter.mockRestore();
      window.dispatchEvent(kev({ key: ' ', code: 'Space' }, 'keyup'));
      host.remove();
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

describe('끝', () => {
  it('잡히지 않은 예외가 없다', async () => {
    await quiet();
    expect(unhandled).toEqual([]);
  });
});
