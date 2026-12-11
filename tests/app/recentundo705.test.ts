// @vitest-environment jsdom
/**
 * 705차 ①: 최근 문서 「되돌리기」 알림 시간 — 리드 결정 12-11(앱 공통, STEP 503 꼴).
 * 지운 최근 문서를 되살리는 길은 그 알림의 「되돌리기」뿐이다(`recent.restore`를 부르는 곳은 ui/shell.ts offerUndo 하나).
 * WCAG 2.2 Understanding 2.2.1 — 같은 일을 할 다른 길이 없는 알림은 끄기·고치기·늘이기 가운데 하나를 주거나 「20 Hour Exception」(20시간 넘음)이어야 한다.
 * 425차 알림은 10초 뒤 저절로 닫혔다(올림·초점·숨은 탭 동안 멈춤은 셋 어느 것도 아님) → 24시간(setTimeout 한도 2^31 − 1 ms 안).
 * ✕·「되돌리기」로 닫힘은 그대로. 세는 길: 425차 undo425(진짜 시작 길 startEditor·시험용 IndexedDB). 시계는 읽지 않고, 그 사이 걸린 시계를 직접 울려
 * 「20시간이 지남」을 본다(가짜 시계 0). 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import type { RecentStore } from '../../src/app/recent';
import { closeMenu } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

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
  class QuietEngine extends FakeEngine {
    async save(): Promise<never> {
      throw new Error('save');
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: QuietEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기(undo425 꼴)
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

let app: App;
const idb = createFakeIndexedDB();
const shell = () => app.ui as unknown as { recent: RecentStore; refreshRecent(): Promise<void> };

beforeAll(async () => {
  // 명령이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/autosave'), import('../../src/app/shxfonts')]);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', idb.indexedDB);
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
  if (app) {
    closeMenu();
    app.cancel(true);
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    await shell().recent.clear();
    await quiet();
  }
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

// ---------------------------------------------------------------------------
// 도우미
// ---------------------------------------------------------------------------

const H = 60 * 60 * 1000;
/** setTimeout이 받는 가장 긴 미룸(넘으면 브라우저가 곧바로 울린다) */
const LIMIT = 2 ** 31 - 1;
const rows = () => [...document.querySelectorAll<HTMLElement>('ul.recent .recent-row')];
const listed = () => rows().map((r) => r.querySelector('.recent-name')?.textContent ?? '');
const del = (name: string) => rows().find((r) => r.querySelector('.recent-name')?.textContent === name)?.querySelector<HTMLButtonElement>('.recent-del');
const clearBtn = () => document.querySelector<HTMLButtonElement>('.recent-clear');
const undoBtns = () => [...document.querySelectorAll<HTMLButtonElement>('.toast .toast-action')].filter((b) => b.textContent === '되돌리기');
async function refresh(): Promise<void> {
  await shell().refreshRecent();
  await quiet();
}

/** 조건을 마감(3초) 안에서 기다림 — 시험 파일은 시계를 읽지 않음(vi.waitFor) */
async function until(ok: () => boolean): Promise<boolean> {
  try {
    await vi.waitFor(
      () => {
        if (!ok()) throw new Error('아직');
      },
      { timeout: 3000, interval: 10 },
    );
    return true;
  } catch {
    return false;
  }
}

type Timer = { run: () => void; ms: number };

/** act(지우기)를 하고 「되돌리기」 알림이 뜰 때까지 걸린 미룸 시계(1초 이상)를 모은다. 알림이 없으면 null */
async function deleteWithTimers(act: () => void): Promise<{ toast: Element; timers: Timer[] } | null> {
  const spy = vi.spyOn(globalThis, 'setTimeout');
  act();
  const shown = await until(() => undoBtns().length === 1);
  const timers = spy.mock.calls
    .map((c) => ({ run: c[0] as unknown, ms: Number(c[1] ?? 0) }))
    .filter((t): t is Timer => typeof t.run === 'function' && t.ms >= 1000);
  spy.mockRestore();
  const toast = shown ? undoBtns()[0]!.closest('.toast') : null;
  return toast ? { toast, timers } : null;
}

/** 모은 시계 가운데 from < ms ≤ to를 울린다(그만큼 시간이 지난 꼴 — 올림·초점이 없는 사용자) */
async function elapse(timers: Timer[], from: number, to: number): Promise<void> {
  for (const t of timers) if (t.ms > from && t.ms <= to) t.run();
  await quiet();
}

describe('705차 ①: 최근 문서 「되돌리기」 알림은 20시간 넘게 남는다(WCAG 2.2.1 20 Hour Exception — 다른 되살릴 길 없음)', () => {
  it('ㄱ 줄 ✕ — 20시간 안의 시계를 모두 울려도 알림이 남고 되돌리면 그대로, 다시 지우면 24시간 시계(한도 안)가 닫아 사본을 놓고 다른 길(Ctrl+Z)로는 돌아오지 않음', async () => {
    for (const [n, bytes] of [
      ['a705.dxf', [1]],
      ['b705.dxf', [2, 2]],
    ] as const)
      expect(await shell().recent.add(n, new Uint8Array(bytes).buffer)).toBe(true);
    await refresh();
    expect(listed(), '시험 전제(줄 둘)').toEqual(['b705.dxf', 'a705.dxf']);

    // (1) ✕ 뒤 20시간이 지나도 알림이 남고, 「되돌리기」가 됨
    const first = await deleteWithTimers(() => del('b705.dxf')?.click());
    let stillOpen = false;
    let restored = false;
    if (first) {
      await elapse(first.timers, 0, 20 * H);
      stillOpen = first.toast.isConnected;
      const b = undoBtns()[0];
      if (stillOpen && b) {
        b.click();
        restored = await until(() => listed().includes('b705.dxf'));
      }
    }

    // (2) 다시 지우고 되돌리지 않음 — 20시간 넘는 닫힘 시계(setTimeout 한도 안)가 알림을 닫고, 줄은 돌아오지 않음
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    await refresh();
    const second = await deleteWithTimers(() => del('b705.dxf')?.click());
    let longClose = false;
    let inLimit = false;
    if (second) {
      await elapse(second.timers, 0, 20 * H);
      const open = second.toast.isConnected;
      const long = second.timers.filter((t) => t.ms > 20 * H);
      inLimit = long.length > 0 && long.every((t) => t.ms <= LIMIT);
      await elapse(second.timers, 20 * H, LIMIT);
      longClose = open && !second.toast.isConnected;
    }
    // 알림이 닫힌 뒤 다른 길(시작 화면 Ctrl+Z)로는 되살지 않는다 — 되살리는 길은 알림 하나
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    await quiet();
    await refresh();
    const notBack = !listed().includes('b705.dxf');

    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    await shell().recent.clear();
    await refresh();
    expect({ stillOpen, restored, inLimit, longClose, notBack }).toEqual({ stillOpen: true, restored: true, inLimit: true, longClose: true, notBack: true });
  });

  it('ㄴ 「모두 지우기」 — 20시간 안의 시계를 모두 울려도 알림이 남고 되돌리면 두 줄이 그대로', async () => {
    for (const [n, bytes] of [
      ['c705.dxf', [3]],
      ['d705.dxf', [4, 4]],
    ] as const)
      expect(await shell().recent.add(n, new Uint8Array(bytes).buffer)).toBe(true);
    await refresh();
    const order = listed();
    expect(order, '시험 전제(줄 둘)').toEqual(['d705.dxf', 'c705.dxf']);
    const got = await deleteWithTimers(() => clearBtn()?.click());
    let stillOpen = false;
    let restored = false;
    if (got) {
      await elapse(got.timers, 0, 20 * H);
      stillOpen = got.toast.isConnected;
      const b = undoBtns()[0];
      if (stillOpen && b) {
        b.click();
        restored = await until(() => listed().join() === order.join());
      }
    }
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    await shell().recent.clear();
    await refresh();
    expect({ shown: !!got, stillOpen, restored }).toEqual({ shown: true, stillOpen: true, restored: true });
  });
});
