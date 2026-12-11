// @vitest-environment jsdom
/**
 * 706차 ①: 단추 든 알림의 수 한도 — 705차 위험(리드가 정함).
 * 705차가 최근 문서 「되돌리기」 알림을 24시간 남기면서(WCAG 2.2.1 20 Hour Exception), 단추 든 알림은 수 한도가 없어 ✕·「되돌리기」를 누를 때까지
 * 쌓이고 알림마다 지운 사본을 쥐었다(ui/shell.ts offerUndo — 닫힘 시계 → 알림 → 단추 → 되돌리기 함수 → 사본). ✕·「되돌리기」로 떼어도
 * 24시간 닫힘 시계가 남아 떼어 낸 알림(과 사본)을 그만큼 쥐었다.
 * STEP pushToast 꼴: 한도(셋)를 넘으면 가장 오래된 안내(info)부터, 없으면 가장 오래된 것부터 뺀다. 이 앱은 초점이 든 알림은 빼지 않는다
 * (시간 닫힘이 초점 동안 멈추는 것과 같은 뜻 — 새 알림은 초점이 없어 한도는 늘 지켜진다). 단추 없는 알림의 셈(280차)은 그대로 따로.
 * 「사본을 놓음」은 그 알림의 닫힘 시계를 지웠는가로 센다(걸린 시계가 떼어 낸 알림을 쥐는 마지막 줄).
 * 세는 길: 705차 recentundo705(진짜 시작 길 startEditor·시험용 IndexedDB). 시계는 읽지 않고 setTimeout·clearTimeout 부름만 엿본다(가짜 시계 0).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import type { RecentStore } from '../../src/app/recent';
import { closeMenu, toast } from '../../src/app/ui/dom';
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
// 가짜 세우기·거두기(recentundo705 꼴)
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
const rows = () => [...document.querySelectorAll<HTMLElement>('ul.recent .recent-row')];
const listed = () => rows().map((r) => r.querySelector('.recent-name')?.textContent ?? '');
const del = (name: string) => rows().find((r) => r.querySelector('.recent-name')?.textContent === name)?.querySelector<HTMLButtonElement>('.recent-del');
const toasts = () => [...document.querySelectorAll<HTMLElement>('.toast-wrap .toast')];
const undoOf = (t: Element) => [...t.querySelectorAll<HTMLButtonElement>('.toast-action')].find((b) => b.textContent === '되돌리기');
const undoToasts = () => toasts().filter((t) => !!undoOf(t));
const actionToasts = () => toasts().filter((t) => t.classList.contains('has-action'));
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

/** 줄 이름들(앞이 오래된 것)을 최근 문서에 넣고 목록을 다시 그림 */
async function seed(names: string[]): Promise<void> {
  for (const [i, n] of names.entries()) expect(await shell().recent.add(n, new Uint8Array([i + 1]).buffer)).toBe(true);
  await refresh();
}

/** 시험 사이 정리: 알림을 떼고 최근 문서를 비움 */
async function reset(): Promise<void> {
  for (const t of [...document.querySelectorAll('.toast')]) t.remove();
  await shell().recent.clear();
  await refresh();
}

type Shown = { el: HTMLElement; id: unknown };

/** 줄 ✕를 누르고 새로 뜬 「되돌리기」 알림과 그 알림의 20시간 넘는 닫힘 시계 id. 알림이 없으면 null */
async function deleteRow(name: string): Promise<Shown | null> {
  const before = new Set(toasts());
  const spy = vi.spyOn(globalThis, 'setTimeout');
  del(name)?.click();
  const ok = await until(() => toasts().some((t) => !before.has(t) && !!undoOf(t)));
  const ids = spy.mock.calls.flatMap((c, i) => (Number(c[1] ?? 0) > 20 * H ? [spy.mock.results[i]?.value as unknown] : []));
  spy.mockRestore();
  const el = ok ? toasts().find((t) => !before.has(t) && !!undoOf(t)) : undefined;
  return el ? { el, id: ids[ids.length - 1] } : null;
}

/** act 동안 clearTimeout이 받은 값들 */
async function clearedDuring(act: () => Promise<void> | void): Promise<unknown[]> {
  const spy = vi.spyOn(globalThis, 'clearTimeout');
  await act();
  await quiet();
  const got = spy.mock.calls.map((c) => c[0] as unknown);
  spy.mockRestore();
  return got;
}

// ---------------------------------------------------------------------------

describe('706차 ①: 단추 든 알림도 수 한도(셋) — 빠지거나 닫힌 「되돌리기」 알림은 사본을 놓음', () => {
  it('ㄱ 되돌리기 알림 넷째 — 셋만 남고 가장 오래된 것이 빠지며 그 닫힘 시계를 지움, 남은 알림은 그대로 되돌림', async () => {
    await seed(['a706.dxf', 'b706.dxf', 'c706.dxf', 'd706.dxf']);
    expect(listed(), '시험 전제(줄 넷)').toEqual(['d706.dxf', 'c706.dxf', 'b706.dxf', 'a706.dxf']);
    const first = await deleteRow('a706.dxf');
    await deleteRow('b706.dxf');
    await deleteRow('c706.dxf');
    let fourth: Shown | null = null;
    const cleared = await clearedDuring(async () => {
      fourth = await deleteRow('d706.dxf');
    });
    const shown = undoToasts().length;
    const oldestGone = !!first && !first.el.isConnected;
    const released = !!first && first.id !== undefined && cleared.includes(first.id);
    const newest = fourth as Shown | null;
    let restored = false;
    if (newest?.el.isConnected) {
      undoOf(newest.el)?.click();
      restored = await until(() => listed().includes('d706.dxf'));
    }
    await reset();
    expect({ four: !!newest, shown, oldestGone, released, restored }).toEqual({ four: true, shown: 3, oldestGone: true, released: true, restored: true });
  });

  it('ㄴ ✕로 닫은 되돌리기 알림은 그 닫힘 시계를 지움(떼어 낸 알림이 사본을 24시간 쥐지 않음)', async () => {
    await seed(['e706.dxf']);
    const got = await deleteRow('e706.dxf');
    const close = got?.el.querySelector<HTMLButtonElement>('.toast-close');
    const cleared = await clearedDuring(() => close?.click());
    const r = { shown: !!got, closed: !!got && !got.el.isConnected, released: !!got && got.id !== undefined && cleared.includes(got.id) };
    await reset();
    expect(r).toEqual({ shown: true, closed: true, released: true });
  });

  it('ㄷ 「되돌리기」로 닫은 알림도 그 닫힘 시계를 지움 — 줄은 돌아옴', async () => {
    await seed(['f706.dxf']);
    const got = await deleteRow('f706.dxf');
    const b = got ? undoOf(got.el) : undefined;
    const cleared = await clearedDuring(() => b?.click());
    const restored = await until(() => listed().includes('f706.dxf'));
    const r = { shown: !!got, restored, released: !!got && got.id !== undefined && cleared.includes(got.id) };
    await reset();
    expect(r).toEqual({ shown: true, restored: true, released: true });
  });

  it('ㄹ 초점이 든 가장 오래된 알림은 빼지 않음 — 그다음 것이 빠지고 초점은 그 자리', async () => {
    await seed(['g706.dxf', 'h706.dxf', 'i706.dxf', 'j706.dxf']);
    const g = await deleteRow('g706.dxf');
    const h = await deleteRow('h706.dxf');
    await deleteRow('i706.dxf');
    const btn = g ? undoOf(g.el) : undefined;
    btn?.focus();
    const focused = !!btn && document.activeElement === btn;
    await deleteRow('j706.dxf');
    const r = {
      focused,
      shown: undoToasts().length,
      keptFocused: !!g?.el.isConnected,
      nextGone: !!h && !h.el.isConnected,
      focusStays: !!btn && document.activeElement === btn,
    };
    btn?.blur();
    await reset();
    expect(r).toEqual({ focused: true, shown: 3, keptFocused: true, nextGone: true, focusStays: true });
  });

  it('ㅁ 대조: 안내가 아닌 단추 든 알림(경고 「새로 고침」)은 남고 가장 오래된 되돌리기 알림이 빠짐', async () => {
    const warn = toast('706 조각을 받지 못했습니다.', 'warn', 0, { label: '새로 고침', run: () => {} });
    await seed(['k706.dxf', 'l706.dxf', 'm706.dxf']);
    const k = await deleteRow('k706.dxf');
    await deleteRow('l706.dxf');
    await deleteRow('m706.dxf');
    const r = { warnKept: warn.isConnected, oldestUndoGone: !!k && !k.el.isConnected, actions: actionToasts().length, undos: undoToasts().length };
    await reset();
    expect(r).toEqual({ warnKept: true, oldestUndoGone: true, actions: 3, undos: 2 });
  });

  it('ㅂ 대조: 단추 없는 알림은 따로 센다(280차 그대로) — 되돌리기 셋과 단추 없는 셋이 모두 남음', async () => {
    await seed(['n706.dxf', 'o706.dxf', 'p706.dxf']);
    await deleteRow('n706.dxf');
    await deleteRow('o706.dxf');
    await deleteRow('p706.dxf');
    const plain = ['가 706', '나 706', '다 706'].map((s) => toast(s, 'info', 0));
    const r = { undos: undoToasts().length, plain: plain.filter((t) => t.isConnected).length };
    await reset();
    expect(r).toEqual({ undos: 3, plain: 3 });
  });
});
