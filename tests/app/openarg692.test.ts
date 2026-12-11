// @vitest-environment jsdom
/**
 * 692차: 다른 도면을 연 뒤 주소 줄에 남는 ?open=·?sample(리드 결정 12-11 — 12-10 「그대로(링크가 북마크)」를 고침, SKP 483과 같은 꼴). 표는 docs/CHANGELOG.md 692차 절.
 * 근거: MDN History replaceState — 지금 기록 항목(주소)을 고친다; 주소는 지금 보이는 도면을 나타낸다. 전에는 ?open=A로 연 뒤 B를 열어도 주소가 ?open=A라
 * 새로 고침이 지금 보던 B가 아닌 A를 다시 열었다.
 * 지금 고른 도면(탭)이 주소의 링크 파일·예제가 아니면 그 인자만 뺀다(다른 인자·해시 그대로). 링크 도면을 보는 동안·같은 링크를 다시 열 때·열기 실패 때는 그대로.
 * 탭이 여럿이라 링크 탭으로 돌아오면 뺀 인자를 되돌린다(663차 보기 링크 viewBase와 같은 판정 한 곳 — 돌아온 A의 보기 링크가 다시 ?open=을 담는 663차 대조와 맞음).
 * 진짜 시작 길(src/editor.ts startEditor — viewlinkbase663 틀)을 같은 사이트 ?open= 주소로 세운다. 가짜(fetch·그리기 틀·IndexedDB·시계 등)는 끝에 원래 서술자로, 주소는 '/'로 돌린다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import type { Shell } from '../../src/app/ui/shell';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 여는 길의 미리보기가 쓰는 GL 캔버스만 더한다(openlink413 꼴)
  class OpenView extends FakeView {
    glCanvas = document.createElement('canvas');
    setLoadPreview(): void {}
    renderGL(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const real = await orig<typeof import('../../src/app/engine')>();
  const { FakeEngine } = await import('../polish/fakes');
  const { readCadFile } = await import('../../src/io/index');
  let docId = 0;
  // 워커 대신 진짜 형식 판별·읽기로 문서를 돌려준다(읽지 못하는 바이트는 진짜처럼 던짐 — 열기 실패 꼴)
  class SampleEngine extends FakeEngine {
    async open(name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readCadFile(new Uint8Array(data), name), readMs: 0, model: { ms: 0 } };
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
  return { ...real, EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);
const intervals: unknown[] = [];
const frames: FrameRequestCallback[] = [];
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.length; i++) for (const f of frames.splice(0)) f(0);
}

const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
/** 받기: 같은 사이트 파일·예제는 예제 바이트 */
const fetchMock = vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => sample.slice(0) }));

/** 링크 파일(같은 사이트 상대 주소 — 확인 창 없음) */
const LINK = 'samples/a-692.dxf';
/** 시작 주소: ?open= 링크 + 다른 인자 하나 + 해시(뺄 때 그대로 남아야 할 것) */
const START = `/?open=${LINK}&x=1#k`;

let app: App;
let shell: Shell;
let stA: DocState;
let stB: DocState;

/** 지금 주소 줄의 물음 인자(이름=값)와 해시 */
const addr = () => ({ q: Object.fromEntries(new URLSearchParams(location.search)), hash: location.hash });

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', fetchMock);
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(navigator, 'clipboard', { writeText: async () => undefined });
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  const si = globalThis.setInterval;
  for (const o of new Set<object>([globalThis, window])) patch(o, 'setInterval', (f: () => void, ms?: number) => (intervals.push(si(f, ms)), intervals.at(-1)));
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  patch(globalThis, 'cancelAnimationFrame', () => {});
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  history.replaceState(null, '', START);
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  shell = app.ui as unknown as Shell;
  await vi.waitFor(() => expect(app.docs.length).toBe(1), { timeout: 5000 });
  await settle();
  stA = app.docs[0]!;
  expect(stA.name).toBe('a-692.dxf');
  expect(stA.sourceUrl).toBe(new URL(LINK, document.baseURI).href);
  expect(addr(), '링크 도면을 연 그대로 — 주소 그대로').toEqual({ q: { open: LINK, x: '1' }, hash: '#k' });
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  flushFrames();
  document.body.replaceChildren();
  for (const id of intervals) clearInterval(id as never);
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

beforeEach(() => {
  unhandled.length = 0;
});

afterEach(async () => {
  await settle();
  flushFrames();
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
});

describe('가) 다른 도면을 열면 주소에서 그 파일 인자만 뺀다', () => {
  it('?open=A로 연 뒤 파일로 B를 열면 주소에 ?open=이 없다(다른 인자·해시 그대로) — 새로 고침이 A를 다시 열지 않게', async () => {
    stB = (await app.openFile('b-692.dxf', sample.slice(0)))!;
    await settle();
    expect(app.active).toBe(stB);
    expect(stB.sourceUrl).toBeUndefined();
    expect(addr()).toEqual({ q: { x: '1' }, hash: '#k' });
  });

  it('A 탭으로 돌아오면 ?open=을 되돌리고(주소 = 지금 고른 도면), 다시 B 탭이면 뺀다', async () => {
    app.activate(stA);
    expect(addr()).toEqual({ q: { x: '1', open: LINK }, hash: '#k' });
    app.activate(stB);
    expect(addr()).toEqual({ q: { x: '1' }, hash: '#k' });
    app.activate(stA);
    expect(addr().q.open).toBe(LINK);
  });

  it('?sample(써 보기 &cmd=)로 예제를 연 뒤 B 탭이면 ?sample만 뺀다 — 예제 그대로·예제 탭으로 돌아오면 ?sample(대조)', async () => {
    history.replaceState(null, '', '/?sample&cmd=LINE');
    await shell.openSample();
    await settle();
    const stS = app.active!;
    expect(stS.name).toBe('opencad-sample.dxf');
    expect(location.search, '예제를 연 그대로').toBe('?sample&cmd=LINE');
    app.activate(stB);
    expect(location.search).toBe('?cmd=LINE');
    app.activate(stS);
    expect(new URLSearchParams(location.search).has('sample')).toBe(true);
    await app.close(stS, true);
    await settle();
    history.replaceState(null, '', '/');
  });
});

describe('나) 그대로 두는 꼴(가드)', () => {
  it('같은 링크를 다시 열면(주소로 열기 — 같은 받은 주소) 주소 그대로', async () => {
    history.replaceState(null, '', START);
    app.activate(stA);
    await shell.openUrl(LINK);
    await settle();
    const again = app.active!;
    expect(again).not.toBe(stA);
    expect(again.sourceUrl).toBe(stA.sourceUrl);
    expect(addr()).toEqual({ q: { open: LINK, x: '1' }, hash: '#k' });
    await app.close(again, true);
    await settle();
  });

  it('열기 실패(받기 실패·읽지 못하는 파일) 뒤에는 주소 그대로', async () => {
    history.replaceState(null, '', START);
    app.activate(stA);
    const docs = app.docs.length;
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) });
    await shell.openUrl('samples/missing-692.dxf');
    await settle();
    expect(await app.openFile('bad-692.dxf', new Uint8Array([1, 2, 3, 4]).buffer)).toBeNull();
    await settle();
    expect(app.docs.length).toBe(docs);
    expect(app.active).toBe(stA);
    expect(addr()).toEqual({ q: { open: LINK, x: '1' }, hash: '#k' });
  });

  it('대조: 주소에 파일 인자가 없으면 파일로 연 도면을 열고 탭을 바꿔도 주소 그대로', async () => {
    history.replaceState(null, '', '/?x=2#z');
    app.activate(stB);
    const stC = (await app.openFile('c-692.dxf', sample.slice(0)))!;
    await settle();
    app.activate(stB);
    app.activate(stC);
    expect(addr()).toEqual({ q: { x: '2' }, hash: '#z' });
    await app.close(stC, true);
    await settle();
  });
});
