// @vitest-environment jsdom
/**
 * 484차: 시작 화면 최근 문서 때 글은 탭을 켜 둔 채 자정을 넘기면 그 자리에서 지금 기준으로 다시 쓴다(ROADMAP 483차 보고 (1) — 394차 (1)의 「켜 둔 채로」 몫).
 * 표는 docs/CHANGELOG.md 484차 절. 전에는 다시 읽는 곳이 시작 화면 열기·되살린 쪽(387차)·탭에 돌아옴(483차)뿐이라, 탭을 숨기지 않고 켜 둔 채 자정을 넘기면
 * 어제 연 파일이 날짜 없이 시각(「오후 3:00」 — 같은 날 꼴)만 보였다.
 *  가) 최근 문서가 보이면 다음 날 0시 뒤 1초에 울리는 시계가 하나 걸린다
 *  나) 그 시계가 울리면 때 글이 지금 기준으로(어제 연 파일에 월·일) — 줄을 새로 만들지 않아 키보드 초점은 그 줄 그대로, 다음 자정 시계를 다시 건다
 *  다) 시작 화면이 숨은 동안(도면을 연 동안) 울리면 쓰지 않고 다시 걸지 않는다 — 시작 화면을 다시 열면 읽고 다시 건다
 * 긴 시계(10분 이상)는 잡아 두었다가 시험이 부른다(진짜로 기다리지 않음). 시험 동안 Date.now 멈춤(진짜 시계를 읽지 않는다 — clock450).
 * 진짜 시작 길(src/editor.ts startEditor — recentvisible483 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음). 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app/app';
import { DocState } from '../src/app/docstate';
import { RecentStore, recentTimeLabel } from '../src/app/recent';
import { startEditor } from '../src/editor';
import { createFakeIndexedDB } from './app/fake-idb';
import { settle } from './polish/real-app';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것(bfcache387 꼴) */
const gl = vi.hoisted(() => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return { noop };
});
vi.mock('../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      return new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => gl.noop) });
    }
  },
}));
vi.mock('../src/app/view', async (orig) => {
  const { FakeView } = await import('./polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('./polish/fakes');
  const { readDxf: read } = await import('../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(bfcache387 꼴)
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
vi.mock('../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('./polish/fakes')).FakeFonts }));
// 대화 상자·메뉴는 진짜. 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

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

/** 10분 이상 긴 시계는 잡아 둔다(시험이 부른다) — id → [부를 것, 기다림] */
const LONG = 600_000;
let longSeq = 0;
const longTimers = new Map<number, [() => void, number]>();
/** 걸려 있는 긴 시계의 기다림(ms) */
const pendingLong = (): number[] => [...longTimers.values()].map(([, ms]) => ms);
/** 걸려 있는 긴 시계를 모두 울린다(앞에 건 것부터 — 울리는 동안 새로 건 것은 다음 차례) */
async function ringLong(): Promise<number> {
  const due = [...longTimers.entries()];
  for (const [id] of due) longTimers.delete(id);
  for (const [, [fn]] of due) fn();
  await quiet();
  return due.length;
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

/** 연 날 15:00 · 그날 23:50 · 다음 날 0:00:01(23:50의 시계가 울리는 때) · 그다음 날 0:00:01(지역 시각). 진짜 시계는 읽지 않는다 */
const OPENED = new Date(2026, 5, 15, 15, 0).getTime();
const T0 = new Date(2026, 5, 15, 23, 50).getTime();
const T1 = new Date(2026, 5, 16, 0, 0, 1).getTime();
const T2 = new Date(2026, 5, 17, 0, 0, 1).getTime();
const NAME = 'midnight484.dxf';

let app: App;
const sample = () => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const shell = () => app.ui as unknown as { refreshRecent(): Promise<void> };
/** 시작 화면 최근 목록의 그 이름 줄(누름 단추와 때 글) */
const rowOf = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.recent-open')].find((b) => (b.querySelector('.recent-name')?.textContent ?? '').includes(name));
const metaOf = (name: string): string => rowOf(name)?.querySelector('small')?.textContent ?? '(줄 없음)';
/** 시작 화면이 숨었는가(최근 문서 제목의 조상에 hidden) */
const startHidden = (): boolean => !!document.getElementById('start-recent-title')?.closest('[hidden]');

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../src/app/refs'), import('../src/app/shxfonts'), import('../src/app/util2-select')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  const realSet = window.setTimeout.bind(window);
  const realClear = window.clearTimeout.bind(window);
  patch(window, 'setTimeout', (fn: TimerHandler, ms?: number, ...rest: unknown[]) => {
    if (typeof fn !== 'function' || !ms || ms < LONG) return realSet(fn, ms, ...rest);
    const id = 0x40000000 + ++longSeq;
    longTimers.set(id, [() => (fn as (...a: unknown[]) => void)(...rest), ms]);
    return id;
  });
  patch(window, 'clearTimeout', (id?: number) => (id !== undefined && longTimers.delete(id) ? undefined : realClear(id)));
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
  // 이 파일 동안 벽시계를 멈춘다(최근 문서 때를 찍고 글로 바꾸는 앱 시각 — 시험이 옮긴다)
  vi.spyOn(Date, 'now').mockReturnValue(OPENED);
  await new RecentStore().add(NAME, sample());
  vi.mocked(Date.now).mockReturnValue(T0);
  await shell().refreshRecent();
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
  longTimers.clear();
});

describe('484차 시작 화면 최근 문서 — 켜 둔 채 자정을 넘기면 때 글을 다시 쓴다', () => {
  it('가) 최근 문서가 보이면 다음 날 0시 뒤 1초에 울리는 시계가 하나 걸린다(23:50 → 10분 1초)', () => {
    const fails: string[] = [];
    if (startHidden()) fails.push('시작 화면이 보이지 않음(시험 전제)');
    if (!metaOf(NAME).endsWith(` · ${recentTimeLabel(OPENED, T0)}`)) fails.push(`같은 날 때 글이 다름: ${metaOf(NAME)} (바람 … · ${recentTimeLabel(OPENED, T0)} — 시험 전제)`);
    const want = T1 - T0;
    if (JSON.stringify(pendingLong()) !== JSON.stringify([want])) fails.push(`자정 시계 [${pendingLong().join(',')}] ms (바람 [${want}] — 하나, 다음 날 0시 뒤 1초)`);
    expect(fails).toEqual([]);
  });

  it('나) 시계가 울리면 때 글이 지금 기준으로 — 어제 연 파일에 월·일, 키보드 초점은 그 줄 그대로, 다음 자정 시계를 다시 건다', async () => {
    const fails: string[] = [];
    const today = recentTimeLabel(OPENED, T0);
    const nextDay = recentTimeLabel(OPENED, T1);
    if (today === nextDay) fails.push(`같은 날·다음 날 때 글이 같음(시험 전제): ${today}`);
    const btn = rowOf(NAME);
    btn?.focus();
    if (!btn || document.activeElement !== btn) fails.push('최근 문서 줄에 초점을 두지 못함(시험 전제)');
    vi.mocked(Date.now).mockReturnValue(T1);
    const rang = await ringLong();
    if (rang !== 1) fails.push(`울린 자정 시계 ${rang}(바람 1)`);
    if (!metaOf(NAME).endsWith(` · ${nextDay}`)) fails.push(`켜 둔 채 자정을 넘긴 뒤 때 글 ${metaOf(NAME)} (바람 … · ${nextDay} — 옛 글 … · ${today})`);
    if (!btn?.isConnected || document.activeElement !== btn) fails.push(`때 글을 다시 쓴 뒤 초점이 줄을 떠남: ${document.activeElement?.className ?? '(없음)'}`);
    const want = T2 - T1;
    if (JSON.stringify(pendingLong()) !== JSON.stringify([want])) fails.push(`다음 자정 시계 [${pendingLong().join(',')}] ms (바람 [${want}])`);
    expect(fails).toEqual([]);
  });

  it('다) 시작 화면이 숨은 동안 울리면 쓰지 않고 다시 걸지 않는다 — 시작 화면을 다시 열면 읽고 다시 건다', async () => {
    const fails: string[] = [];
    const st = await app.openFile('open484.dxf', sample(), 'sample');
    await quiet();
    if (!st) fails.push('견본 도면을 열지 못함(시험 전제)');
    if (!startHidden()) fails.push('도면을 연 뒤에도 시작 화면이 보임(시험 전제)');
    const before = metaOf(NAME);
    vi.mocked(Date.now).mockReturnValue(T2);
    const rang = await ringLong();
    if (rang !== 1) fails.push(`울린 자정 시계 ${rang}(바람 1 — 시작 화면이 숨기 전에 건 것)`);
    if (metaOf(NAME) !== before) fails.push(`숨은 시작 화면의 때 글을 고침: ${before} → ${metaOf(NAME)}`);
    if (pendingLong().length) fails.push(`숨은 동안 자정 시계를 다시 걸음 [${pendingLong().join(',')}]`);
    if (st) await app.close(st, true);
    await quiet();
    if (startHidden()) fails.push('도면을 닫은 뒤 시작 화면이 숨음(시험 전제)');
    const twoDays = recentTimeLabel(OPENED, T2);
    if (!metaOf(NAME).endsWith(` · ${twoDays}`)) fails.push(`시작 화면을 다시 연 뒤 때 글 ${metaOf(NAME)} (바람 … · ${twoDays})`);
    const want = new Date(2026, 5, 18).getTime() - T2 + 1000;
    if (JSON.stringify(pendingLong()) !== JSON.stringify([want])) fails.push(`다시 연 뒤 자정 시계 [${pendingLong().join(',')}] ms (바람 [${want}])`);
    expect(fails).toEqual([]);
  });
});

describe('끝', () => {
  it('잡히지 않은 예외가 없다', async () => {
    await quiet();
    expect(unhandled).toEqual([]);
  });
});
