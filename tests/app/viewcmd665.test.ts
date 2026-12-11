// @vitest-environment jsdom
/**
 * 665차: 보기 링크(VIEWLINK)가 주소 줄의 써 보기 명령 인자(cmd)를 담는지(663차 다음 후보 ⓐ). 표는 docs/CHANGELOG.md 665차 절.
 * ?sample&cmd=LINE(AutoCAD 명령어 사전 쪽의 「써 보기」 — src/editor.ts가 예제를 연 뒤 그 명령을 시작)으로 예제를 연 채 복사하면 663차 viewBase가
 * ?sample과 cmd를 함께 남겨, 받는 사람의 앱이 보기와 함께 그 써 보기 명령을 시작했다(받는 사람이 바란 것은 보기).
 * 지킬 것: 남에게 주는 보기 링크는 지금 도면(예제면 ?sample, 받은 주소면 ?open)과 보기만 — 한 번 쓰는 시작 인자 cmd는 늘 뺀다. 주소 줄은 그대로.
 * 시험 틀은 663차 tests/app/viewlinkbase663.test.ts 그대로(진짜 시작 길 startEditor를 같은 사이트 ?open= 주소로 세우고 VIEWLINK는 진짜 명령).
 * 클립보드는 쓴 글을 모으는 가짜(못 쓰는 꼴은 거절). 가짜(fetch·그리기 틀·IndexedDB·시계 등)는 끝에 원래 서술자로, 주소는 '/'로 돌린다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { toast } from '../../src/app/ui/dom';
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
  // 워커 대신 진짜 형식 판별·읽기로 문서를 돌려준다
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
// 알림은 진짜(화면 글 마디를 본다)를 감싸 부른 글도 센다
vi.mock('../../src/app/ui/dom', async (orig) => {
  const real = await orig<typeof import('../../src/app/ui/dom')>();
  return { ...real, toast: vi.fn(real.toast) };
});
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
/** 클립보드에 쓴 글 — clipFails면 거절(브라우저 권한 꼴) */
const written: string[] = [];
let clipFails = false;

/** 알림 글(링크가 파일 인자를 담음) */
const WITH_FILE = '보기 링크를 복사했습니다(가운데·배율·배치 탭 — 받는 사람이 누르면 이 앱에서 같은 파일을 열고 이 보기로 맞춥니다).';

/** 시작 주소: 같은 사이트 ?open=(상대 주소 — 확인 창 없음) */
const START = '/?open=samples/a-665.dxf';

let app: App;
let shell: Shell;
let stA: DocState;
let stB: DocState;

/** 진짜 VIEWLINK 한 번: 클립보드 글·알림·복사 전후 주소 줄 */
async function copyLink(): Promise<{ link: URL; toasts: string[]; before: string; after: string }> {
  written.length = 0;
  vi.mocked(toast).mockClear();
  const before = location.href;
  await app.run('VIEWLINK');
  await settle();
  expect(written, '클립보드에 쓴 링크 하나').toHaveLength(1);
  return { link: new URL(written[0]!), toasts: vi.mocked(toast).mock.calls.map((c) => String(c[0])), before, after: location.href };
}
/** 링크의 물음 인자 이름 */
const keys = (u: URL) => [...u.searchParams.keys()];
/** 주소 줄을 search로 두고 예제를 연다(써 보기 주소의 예제 — 명령 시작은 editor.ts 몫이라 여기서는 여는 것만) */
async function openSampleAt(search: string): Promise<DocState> {
  history.replaceState(null, '', `/${search}`);
  await shell.openSample();
  await settle();
  const st = app.active!;
  expect(st.name).toBe('opencad-sample.dxf');
  return st;
}

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', fetchMock);
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(navigator, 'clipboard', {
    writeText: async (t: string) => {
      if (clipFails) throw new Error('클립보드 권한 없음');
      written.push(t);
    },
  });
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
  expect(stA.name).toBe('a-665.dxf');
  expect(stA.sourceUrl).toBe(new URL('samples/a-665.dxf', document.baseURI).href);
  stB = (await app.openFile('b-665.dxf', sample.slice(0)))!;
  await settle();
  expect(stB.sourceUrl).toBeUndefined();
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
  clipFails = false;
});

afterEach(async () => {
  await settle();
  flushFrames();
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
});

describe('가) 링크의 써 보기 cmd — 늘 뺌, 지금 도면 인자(?sample·?open)는 그대로, 주소 줄 그대로', () => {
  it('?sample&cmd=LINE으로 예제를 연 채 복사하면 링크는 ?sample만(cmd 없음) — 받는 사람의 앱이 LINE을 시작하지 않게', async () => {
    const stS = await openSampleAt('?sample&cmd=LINE');
    const r = await copyLink();
    expect(keys(r.link)).toEqual(['sample']);
    expect(r.link.hash.startsWith('#view=')).toBe(true);
    expect(r.after, '주소 줄 그대로').toBe(r.before);
    expect(location.search).toBe('?sample&cmd=LINE');
    await app.close(stS, true);
    history.replaceState(null, '', '/');
  });

  it('인자 차례가 바뀐 ?cmd=CIRCLE&sample도 링크는 ?sample만', async () => {
    const stS = await openSampleAt('?cmd=CIRCLE&sample');
    const r = await copyLink();
    expect(keys(r.link)).toEqual(['sample']);
    expect(r.after).toBe(r.before);
    await app.close(stS, true);
    history.replaceState(null, '', '/');
  });

  it('?open=A&cmd=LINE으로 받은 A 그대로 복사하면 링크는 ?open=A만(cmd 없음)', async () => {
    history.replaceState(null, '', `${START}&cmd=LINE`);
    app.activate(stA);
    const r = await copyLink();
    expect(keys(r.link)).toEqual(['open']);
    expect(r.link.searchParams.get('open')).toBe('samples/a-665.dxf');
    expect(r.after, '주소 줄 그대로').toBe(r.before);
  });

  it('대조: ?sample만으로 연 예제 그대로 — 링크는 ?sample(663차 그대로)', async () => {
    const stS = await openSampleAt('?sample');
    const r = await copyLink();
    expect(keys(r.link)).toEqual(['sample']);
    await app.close(stS, true);
    history.replaceState(null, '', '/');
  });

  it('대조: ?sample&cmd=LINE 뒤 다른 도면 B를 열고 복사 — 링크에 물음 없음(663차 그대로)', async () => {
    const stS = await openSampleAt('?sample&cmd=LINE');
    app.activate(stB);
    const r = await copyLink();
    expect(keys(r.link)).toEqual([]);
    // 692차(리드 결정 12-11 — 주소는 지금 도면): B를 고른 동안 주소 줄은 ?sample만 뺀다(cmd 등 다른 인자 그대로 — tests/app/openarg692)
    expect(location.search).toBe('?cmd=LINE');
    await app.close(stS, true);
    history.replaceState(null, '', '/');
  });
});

describe('나) 알림 글·클립보드를 못 쓸 때', () => {
  it('cmd를 뺀 예제 링크도 파일 인자(?sample)를 담으니 알림은 「받는 사람이 누르면 이 앱에서 같은 파일을 열고」', async () => {
    const stS = await openSampleAt('?sample&cmd=LINE');
    expect((await copyLink()).toasts).toEqual([WITH_FILE]);
    await app.close(stS, true);
    history.replaceState(null, '', '/');
  });

  it('클립보드를 못 쓰면 주소 막대에 넣는 보기 링크(옛 길 그대로)도 cmd 없음', async () => {
    const stS = await openSampleAt('?sample&cmd=LINE');
    clipFails = true;
    written.length = 0;
    await app.run('VIEWLINK');
    await settle();
    expect(written).toEqual([]);
    expect(location.search).toBe('?sample');
    expect(location.hash.startsWith('#view=')).toBe(true);
    await app.close(stS, true);
    history.replaceState(null, '', '/');
  });
});
