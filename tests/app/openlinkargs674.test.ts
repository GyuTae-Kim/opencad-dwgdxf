// @vitest-environment jsdom
/**
 * 674차: 「링크 복사」(주소로 연 도면의 공유 링크 — src/app/openurl.ts copyOpenLink → site-kit openUrlLink)가 주소 줄의 다른 인자를 담는지(663차 다음 후보 ⓑ).
 * 처리 원칙(리드 결정 12-10 — 남에게 주는 링크는 지금 도면만): 링크는 앱 쪽 경로 + ?open=<지금 도면을 받은 주소>뿐이고, 주소 줄의 ?sample·써 보기 cmd·
 * 다른 도면의 ?open·#view=는 담지 않는다. 주소 줄은 그대로.
 * 셈(진짜 App — 고치기 전 코드): 틀림 0 — site-kit openUrlLink가 앱 쪽 주소의 물음·조각을 모두 비우고 open만 넣고, 넣는 주소는 지금 도면(DocState.sourceUrl).
 * 이 파일은 그 동작을 굳히는 가드다(site-kit을 올려 규칙이 바뀌면 여기서 잡힘).
 * 시험 틀은 665차 tests/app/viewcmd665.test.ts 그대로(진짜 시작 길 startEditor를 같은 사이트 ?open= 주소로 세움). 「링크 복사」는 앱 메뉴 A·휴대폰 보기 더 보기와
 * 같은 진짜 메뉴 줄(openLinkItems). 클립보드는 쓴 글을 모으는 가짜(못 쓰는 꼴은 거절). 가짜는 끝에 원래 서술자로, 주소는 '/'로 돌린다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { openLinkItems } from '../../src/app/openurl';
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

/** 시작 주소: 같은 사이트 ?open=(상대 주소 — 확인 창 없음) */
const START = '/?open=samples/a-674.dxf';
const abs = (path: string) => new URL(path, document.baseURI).href;

let app: App;
let shell: Shell;
let stA: DocState;

/** 진짜 「링크 복사」 메뉴 줄 한 번: 클립보드 글·복사 전후 주소 줄 */
async function copyOpenLink(): Promise<{ link: URL; before: string; after: string }> {
  written.length = 0;
  const items = openLinkItems(app.active);
  expect(items.map((i) => i.label)).toEqual(['링크 복사']);
  const before = location.href;
  items[0]!.run!();
  await settle();
  expect(written, '클립보드에 쓴 링크 하나').toHaveLength(1);
  return { link: new URL(written[0]!), before, after: location.href };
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
  expect(stA.name).toBe('a-674.dxf');
  expect(stA.sourceUrl).toBe(abs('samples/a-674.dxf'));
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

describe('674차 가) 「링크 복사」는 지금 도면의 ?open=만 — 주소 줄의 다른 인자·조각은 담지 않음(가드)', () => {
  it('?open=A&cmd=LINE#view=… 주소 줄에서 A 그대로 복사 — 링크는 ?open=<A 절대 주소>뿐(cmd·#view 없음), 주소 줄 그대로', async () => {
    history.replaceState(null, '', `${START}&cmd=LINE#view=1,2,3`);
    app.activate(stA);
    const r = await copyOpenLink();
    expect([keys(r.link), r.link.searchParams.get('open'), r.link.hash]).toEqual([['open'], abs('samples/a-674.dxf'), '']);
    expect(r.after, '주소 줄 그대로').toBe(r.before);
  });

  it('?sample&cmd=LINE 주소 줄로 예제를 연 채 복사 — 링크는 ?open=<예제 절대 주소>뿐(sample·cmd 없음)', async () => {
    history.replaceState(null, '', '/?sample&cmd=LINE');
    await shell.openSample();
    await settle();
    const stS = app.active!;
    expect(stS.name).toBe('opencad-sample.dxf');
    const r = await copyOpenLink();
    expect([keys(r.link), r.link.searchParams.get('open'), r.link.hash]).toEqual([['open'], abs('samples/opencad-sample.dxf'), '']);
    expect(location.search, '주소 줄 그대로').toBe('?sample&cmd=LINE');
    await app.close(stS, true);
    history.replaceState(null, '', '/');
  });

  it('?open=A 주소 줄에서 다른 도면 C를 주소로 열고 복사 — 링크는 C를 가리킴(A 없음)', async () => {
    history.replaceState(null, '', `${START}#view=1,2,3`);
    await shell.openUrl('samples/c-674.dxf');
    await settle();
    const stC = app.active!;
    expect(stC.name).toBe('c-674.dxf');
    const r = await copyOpenLink();
    expect([keys(r.link), r.link.searchParams.get('open'), r.link.hash]).toEqual([['open'], abs('samples/c-674.dxf'), '']);
    await app.close(stC, true);
    history.replaceState(null, '', '/');
  });

  it('언어 쪽 경로(/en/)의 주소 줄 — 링크는 그 경로 그대로 + ?open=뿐', async () => {
    history.replaceState(null, '', '/en/?cmd=CIRCLE&sample#view=1,2,3');
    app.activate(stA);
    const r = await copyOpenLink();
    // 넣는 주소는 받을 때 푼 절대 주소 그대로(지금 쪽 /en/ 기준으로 다시 풀지 않는다)
    expect([r.link.pathname, keys(r.link), r.link.searchParams.get('open'), r.link.hash]).toEqual(['/en/', ['open'], stA.sourceUrl, '']);
    history.replaceState(null, '', '/');
  });
});

describe('674차 나) 클립보드를 못 쓸 때 상자의 링크 글도 같은 꼴(가드)', () => {
  it('?open=A&cmd=LINE#view=… 주소 줄 — 상자 링크 글은 ?open=<A>뿐, 주소 줄 그대로', async () => {
    history.replaceState(null, '', `${START}&cmd=LINE#view=1,2,3`);
    app.activate(stA);
    clipFails = true;
    written.length = 0;
    const before = location.href;
    openLinkItems(app.active)[0]!.run!();
    await settle();
    expect(written).toEqual([]);
    const shown = [...document.querySelectorAll<HTMLElement>('p[translate="no"]')].map((p) => p.textContent ?? '').filter((t) => t.startsWith('http'));
    expect(shown).toHaveLength(1);
    const link = new URL(shown[0]!);
    expect([keys(link), link.searchParams.get('open'), link.hash]).toEqual([['open'], abs('samples/a-674.dxf'), '']);
    expect(location.href).toBe(before);
    history.replaceState(null, '', '/');
  });
});
