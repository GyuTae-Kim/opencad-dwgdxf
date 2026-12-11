// @vitest-environment jsdom
/**
 * 663차: 보기 링크(VIEWLINK)가 주소 줄의 앞 파일 인자를 담는지(STEP 484·485차에서 온 꼴). 표는 docs/CHANGELOG.md 663차 절.
 * 보기 링크는 주소 줄(location.href)에 해시만 바꿔 만들었다 — ?open=A(또는 예제 ?sample)로 연 뒤 다른 도면 B를 열고 복사하면 링크가 ?open=A#view=…라
 * 받는 사람의 앱은 A를 받아 B의 보기를 얹었다(그림 틀림). 링크가 파일 인자를 담을 때도 알림은 「파일은 담지 않으니」였다(글 틀림).
 * 주소 줄은 그대로 둔다(리드 결정 12-10 — 사용자가 연 주소, 링크가 북마크). 남에게 주는 링크만 지금 도면을 가리키게.
 * 692차(리드 결정 12-11 — 12-10 결정 고침): 주소 줄도 같은 판정으로 지금 도면에 맞춘다(tests/app/openarg692) — 이 파일의 주소 줄 단언은 그 뒤 꼴.
 * 진짜 시작 길(src/editor.ts startEditor — openlink413 틀)을 같은 사이트 ?open= 주소로 세우고, VIEWLINK는 진짜 명령(standalone421 꼴)으로 부른다.
 * 클립보드는 쓴 글을 모으는 가짜. 가짜(fetch·그리기 틀·IndexedDB·시계 등)는 끝에 원래 서술자로, 주소는 '/'로 돌린다.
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
/** 클립보드에 쓴 글 */
const written: string[] = [];

/** 알림 글 둘(링크가 파일 인자를 담음 ↔ 안 담음) */
const WITH_FILE = '보기 링크를 복사했습니다(가운데·배율·배치 탭 — 받는 사람이 누르면 이 앱에서 같은 파일을 열고 이 보기로 맞춥니다).';
const NO_FILE = '보기 링크를 복사했습니다(가운데·배율·배치 탭 — 파일은 담지 않으니 받는 사람도 같은 파일을 여십시오).';

/** 시작 주소: 같은 사이트 ?open=(상대 주소 — 확인 창 없음) */
const START = '/?open=samples/a-663.dxf';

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

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', fetchMock);
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(navigator, 'clipboard', { writeText: async (t: string) => void written.push(t) });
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
  expect(stA.name).toBe('a-663.dxf');
  expect(stA.sourceUrl).toBe(new URL('samples/a-663.dxf', document.baseURI).href);
  stB = (await app.openFile('b-663.dxf', sample.slice(0)))!;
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
});

afterEach(async () => {
  await settle();
  flushFrames();
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
});

describe('가) 링크의 파일 인자 — 지금 도면을 가리킬 때만(692차부터 주소 줄도 같은 판정)', () => {
  it('대조: ?open=으로 연 그 도면 그대로 복사하면 링크가 그 ?open=을 담는다', async () => {
    history.replaceState(null, '', START);
    app.activate(stA);
    const r = await copyLink();
    expect(keys(r.link)).toEqual(['open']);
    expect(r.link.searchParams.get('open')).toBe('samples/a-663.dxf');
    expect(r.link.hash.startsWith('#view=')).toBe(true);
    expect(r.after, '주소 줄 그대로').toBe(r.before);
  });

  it('?open=으로 연 뒤 다른 도면(파일로 연 B)을 열고 복사하면 링크에 ?open=이 없다(받는 사람이 A를 받아 B의 보기를 얹지 않게)', async () => {
    history.replaceState(null, '', START);
    app.activate(stB);
    const r = await copyLink();
    expect(keys(r.link)).toEqual([]);
    expect(r.link.pathname).toBe('/');
    expect(r.link.hash.startsWith('#view=')).toBe(true);
    expect(r.after, '복사는 주소 줄을 바꾸지 않는다').toBe(r.before);
    // 692차(리드 결정 12-11 — 12-10 「주소 줄 그대로(북마크)」를 고침): B를 고른 동안 주소 줄도 ?open=을 뺀다(주소는 지금 도면 — tests/app/openarg692)
    expect(location.search).toBe('');
  });

  it('대조: B에서 A로 돌아오면 다시 ?open=을 담는다', async () => {
    history.replaceState(null, '', START);
    app.activate(stB);
    await copyLink();
    app.activate(stA);
    const r = await copyLink();
    expect(r.link.searchParams.get('open')).toBe('samples/a-663.dxf');
  });

  it('?sample(써 보기 &cmd=)로 예제를 연 뒤 B를 열고 복사하면 링크에 ?sample·cmd가 없다 — 예제 그대로는 ?sample을 담는다(대조)', async () => {
    history.replaceState(null, '', '/?sample&cmd=LINE');
    await shell.openSample();
    await settle();
    const stS = app.active!;
    expect(stS.name).toBe('opencad-sample.dxf');
    const onSample = await copyLink();
    expect(onSample.link.searchParams.has('sample'), '예제 그대로는 ?sample을 담는다').toBe(true);
    expect(onSample.after).toBe(onSample.before);
    app.activate(stB);
    const onB = await copyLink();
    expect(keys(onB.link)).toEqual([]);
    expect(onB.after, '복사는 주소 줄을 바꾸지 않는다').toBe(onB.before);
    // 692차: B를 고른 동안 주소 줄은 ?sample만 뺀다(다른 인자 그대로 — tests/app/openarg692)
    expect(location.search).toBe('?cmd=LINE');
    await app.close(stS, true);
    history.replaceState(null, '', '/');
  });

  it('대조: 주소에 인자가 없고 파일로 연 도면 — 링크에 물음 없음', async () => {
    history.replaceState(null, '', '/');
    app.activate(stB);
    const r = await copyLink();
    expect(keys(r.link)).toEqual([]);
    expect(r.after).toBe(r.before);
  });
});

describe('나) 알림 글 — 링크가 파일 인자를 담는지에 따라', () => {
  it('?open=·?sample을 담은 링크는 「받는 사람이 누르면 이 앱에서 같은 파일을 열고」, 담지 않은 링크는 「파일은 담지 않으니」', async () => {
    history.replaceState(null, '', START);
    app.activate(stA);
    expect((await copyLink()).toasts).toEqual([WITH_FILE]);
    app.activate(stB);
    expect((await copyLink()).toasts).toEqual([NO_FILE]);
    history.replaceState(null, '', '/?sample');
    await shell.openSample();
    await settle();
    const stS = app.active!;
    expect((await copyLink()).toasts).toEqual([WITH_FILE]);
    await app.close(stS, true);
    history.replaceState(null, '', '/');
    app.activate(stB);
    expect((await copyLink()).toasts).toEqual([NO_FILE]);
  });
});
