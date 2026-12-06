// @vitest-environment jsdom
/**
 * 483차: 시작 화면 최근 문서는 탭에 돌아오면(visibilitychange → 보임) 다시 읽는다(NC 362차와 같은 꼴 — ROADMAP 394차 보고 (1)). 표는 docs/CHANGELOG.md 483차 절.
 * 전에는 되살린 쪽(pageshow persisted — 387차)만 다시 읽어, 탭을 숨겼다가(다른 탭·앱 바꾸기·화면 꺼짐) 돌아오면 그사이 다른 탭이 연 문서가 목록에 없고,
 * 자정을 넘겨 돌아오면 어제 연 파일이 날짜 없이 시각(「오후 3:00」)만 보였다(같은 날이면 시각만 — recentTimeLabel).
 *  가) 숨긴 사이 다른 탭이 남긴 최근 문서가 돌아오면 목록에 보인다
 *  나) 자정을 넘겨 돌아오면 시각 글이 지금 기준으로(월·일이 붙음) — 시험 동안 Date.now 멈춤(진짜 시계를 읽지 않는다 — clock450)
 *  다) 도면을 연 동안(시작 화면 숨음)은 돌아와도 최근 문서를 읽지 않는다
 * 진짜 시작 길(src/editor.ts startEditor — bfcache387 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음). 시험마다 어긴 것을 모두 모아 한 번에 낸다.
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
/** 읽을 때마다 get을 부르는 속성으로 바꿔 둔다(끝에 원래 서술자로) */
function patchGet(o: object, name: string, get: () => unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, get });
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

/** 탭이 숨었는가(가짜 — document.hidden이 읽는다) */
let hiddenNow = false;
/** 탭을 숨기거나 보이게 한다(브라우저처럼 문서에 visibilitychange) */
async function setHidden(h: boolean): Promise<void> {
  hiddenNow = h;
  document.dispatchEvent(new Event('visibilitychange'));
  await quiet();
}

/** 어제 15:00과 다음 날 9:00(지역 시각 — 자정을 넘김). 진짜 시계는 읽지 않는다 */
const T0 = new Date(2026, 5, 15, 15, 0).getTime();
const T1 = new Date(2026, 5, 16, 9, 0).getTime();
const NAME = 'other-tab483.dxf';

let app: App;
const sample = () => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
/** 시작 화면 최근 목록 줄(이름·크기와 때 글) */
const rows = () =>
  [...document.querySelectorAll<HTMLElement>('.recent-open')].map((b) => ({ name: b.querySelector('.recent-name')?.textContent ?? '', meta: b.querySelector('small')?.textContent ?? '' }));
const rowOf = (name: string) => rows().find((r) => r.name.includes(name));
/** 시작 화면이 숨었는가(최근 문서 제목의 조상에 hidden) */
const startHidden = (): boolean => !!document.getElementById('start-recent-title')?.closest('[hidden]');

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../src/app/refs'), import('../src/app/shxfonts'), import('../src/app/util2-select')]);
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
  patchGet(document, 'hidden', () => hiddenNow);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  // 이 파일 동안 벽시계를 멈춘다(최근 문서 때를 찍고 글로 바꾸는 앱 시각 — 시험이 옮긴다)
  vi.spyOn(Date, 'now').mockReturnValue(T0);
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

describe('483차 시작 화면 최근 문서 — 탭에 돌아오면 다시 읽는다', () => {
  it('가) 숨긴 사이 다른 탭이 남긴 최근 문서가 탭에 돌아오면 목록에 보인다(같은 날 — 시각만)', async () => {
    const fails: string[] = [];
    if (startHidden()) fails.push('시작 화면이 보이지 않음(시험 전제)');
    await setHidden(true);
    // 다른 탭이 같은 저장소에 최근 문서를 남긴다(이 탭에는 알림이 없다)
    if (!(await new RecentStore().add(NAME, sample()))) fails.push('다른 탭 최근 문서 쓰기 실패(시험 전제)');
    await quiet();
    if (rowOf(NAME)) fails.push('숨은 동안 목록이 이미 바뀜(시험 전제)');
    await setHidden(false);
    const row = rowOf(NAME);
    if (!row) fails.push(`돌아온 뒤 다른 탭이 연 문서가 목록에 없음: [${rows().map((r) => r.name).join(',')}]`);
    else if (!row.meta.endsWith(` · ${recentTimeLabel(T0, T0)}`)) fails.push(`같은 날 때 글이 다름: ${row.meta} (바람 … · ${recentTimeLabel(T0, T0)})`);
    expect(fails).toEqual([]);
  });

  it('나) 자정을 넘겨 돌아오면 때 글이 지금 기준으로 — 어제 연 파일에 월·일이 붙는다', async () => {
    const fails: string[] = [];
    const today = recentTimeLabel(T0, T0);
    const nextDay = recentTimeLabel(T0, T1);
    if (today === nextDay) fails.push(`같은 날·다음 날 때 글이 같음(시험 전제): ${today}`);
    await setHidden(true);
    vi.mocked(Date.now).mockReturnValue(T1);
    await setHidden(false);
    const meta = rowOf(NAME)?.meta ?? '(줄 없음)';
    if (!meta.endsWith(` · ${nextDay}`)) fails.push(`자정을 넘겨 돌아온 뒤 때 글 ${meta} (바람 … · ${nextDay} — 옛 글 … · ${today})`);
    expect(fails).toEqual([]);
  });

  it('다) 도면을 연 동안(시작 화면 숨음)은 돌아와도 최근 문서를 읽지 않는다', async () => {
    const fails: string[] = [];
    const st = await app.openFile('open483.dxf', sample(), 'sample');
    await quiet();
    if (!st) fails.push('견본 도면을 열지 못함(시험 전제)');
    if (!startHidden()) fails.push('도면을 연 뒤에도 시작 화면이 보임(시험 전제)');
    const reads = vi.spyOn(RecentStore.prototype, 'list');
    await setHidden(true);
    await setHidden(false);
    if (reads.mock.calls.length) fails.push(`시작 화면이 숨은 동안 돌아오자 최근 문서를 ${reads.mock.calls.length}번 읽음`);
    reads.mockRestore();
    expect(fails).toEqual([]);
  });
});

describe('끝', () => {
  it('잡히지 않은 예외가 없다', async () => {
    await quiet();
    expect(unhandled).toEqual([]);
  });
});
