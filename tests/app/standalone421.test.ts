// @vitest-environment jsdom
/**
 * 421차: 설치 앱(홈 화면·독립 창 — display-mode: standalone, iOS는 navigator.standalone) 견딤 감사(NC 298·SKP 312·STEP 309차와 같은 주제). 표는 docs/CHANGELOG.md 421차 절.
 * 독립 창에는 주소 막대·뒤로·새로 고침 단추·탭이 없다. 진짜 앱(startEditor — shortcuts420 꼴)을 독립 창 흉내(matchMedia '(display-mode: standalone)' 참)로 세워 본다.
 * 가) 앱 창 밖으로 가는 링크(포트폴리오·OpenCAD 도구 목록·안내)가 새 창(target=_blank·rel=noopener)인지, 주소 막대에 기대는 안내(보기 링크 복사 실패)가 없는지
 * 나) 설치 앱 파일 열기(런치 큐)가 여러 파일을 모두 열고, 대화 상자·글 편집기가 열린 채 온 파일·주소는 닫힌 뒤에 여는지(앞 도면과 엇갈리지 않게),
 *     공유 받기(서비스 워커 — tools/sw-template.js)가 여러 파일을 모두 담고 앱이 모두 여는지.
 *     733차: 공유 받기도 크기로 거절하지 않는지(60MB 넘는 파일 — 서비스 워커와 앱이 같은 가짜 IndexedDB를 쓰는 진짜 앱 열기, 큰 파일 알림·메모리 실패 알림·최근 문서에 남기지 않음)
 * 다) 화면에 붙은 띠(고정 위치·맨 위·맨 아래)가 독립 창에서 안전 영역(env(safe-area-inset-*))을 비우는지(소스 글 — styles.css)
 * 라) 첫 그림 전 테마(index.html head 스크립트)가 밝은 테마의 바탕(data-theme)·머리 색(theme-color)을 모듈보다 먼저 정하는지
 * 마) 「새로 고치십시오」 안내가 도는 독립 창에 앱 안 새로 고침(응용프로그램 메뉴·WebGL 실패 화면)이 있는지
 * 바) 보통 브라우저 탭은 그대로인지(같은 탭 링크·주소 막대 알림·메뉴에 새로 고침 없음·실패 화면 그대로)
 * 어긴 것은 목록 전체를 메시지로 낸다. 파일 끝에 matchMedia·navigator.standalone·launchQueue 가짜를 되돌린다(공용 규칙 19번).
 */
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fillTemplate } from 'opencad-site-kit/pwa/sw-plugin';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { applyUpdate, handleLaunchQuery } from '../../src/app/pwa-app';
import { THEME_COLORS } from '../../src/app/theme';
import * as dom from '../../src/app/ui/dom';
import type { Shell } from '../../src/app/ui/shell';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 독립 창인가(matchMedia 가짜가 읽는다)·WebGL 실패 흉내 */
const mode = vi.hoisted(() => ({ standalone: true, webglFail: false }));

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
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    constructor(parent: unknown) {
      // 그래픽 장치가 없는 브라우저(App 생성자가 던짐 → editor.ts 실패 화면)
      if (mode.webglFail) throw new Error('WebGL2를 쓸 수 없습니다.');
      super(parent);
    }
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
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
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
// 새로 고침은 새 판 바꾸기와 같은 길(applyUpdate — 저장하지 않은 도면은 묻고 자동 저장)로 가는지만 본다(쪽 다시 읽기는 jsdom이 하지 못한다).
// 설치(installPwa — 런치 큐 잇기)는 진짜
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), applyUpdate: vi.fn(async () => true) }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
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

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const SAMPLE = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
/** jsdom 22의 File에는 arrayBuffer가 없다 — 앱·서비스 워커가 쓰는 칸만 있는 파일 */
const fileLike = (name: string, bytes: Uint8Array = SAMPLE): File =>
  ({ name, size: bytes.byteLength, type: '', arrayBuffer: async () => new Uint8Array(bytes).buffer }) as unknown as File;

type LaunchParams = { files?: { getFile(): Promise<File> }[]; targetURL?: string };
let consumer: ((p: LaunchParams) => void) | null = null;
const handles = (...files: File[]) => files.map((f) => ({ getFile: async () => f }));

let app: App;
let shell: Shell;
/** 앱의 IndexedDB(733차 — 공유 받기 서비스 워커와 함께 쓴다: 진짜 기기에서 둘은 같은 출처의 같은 저장소) */
const appIdb = createFakeIndexedDB();
const toastTexts = () => vi.mocked(dom.toast).mock.calls.map((c) => String(typeof c[0] === 'function' ? c[0]() : c[0]));

/** 응용프로그램 메뉴를 열어 항목 글을 읽고 닫는다 */
function appMenu(): HTMLButtonElement[] {
  document.querySelector<HTMLButtonElement>('.app-button')!.click();
  const items = [...document.querySelectorAll<HTMLButtonElement>('.menu button')];
  return items;
}

beforeAll(async () => {
  // 나눠 받는 모듈을 미리(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/viewlink-app')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', appIdb.indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({
    matches: /display-mode:\s*standalone/.test(media) && mode.standalone,
    media,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
  patch(globalThis, 'launchQueue', { setConsumer: (fn: (p: LaunchParams) => void) => void (consumer = fn) });
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  mode.standalone = true;
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  shell = app.ui as unknown as Shell;
  await quiet();
});

afterAll(async () => {
  dom.closeMenu();
  for (const b of [...document.querySelectorAll('.dialog-back')]) b.remove();
  vi.restoreAllMocks();
  mode.standalone = true;
  mode.webglFail = false;
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  history.replaceState(null, '', '/');
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  for (const u of undo.reverse()) u();
  consumer = null;
  expect(unhandled).toEqual([]);
});

// ---------------------------------------------------------------------------
// 가) 앱 창 밖 링크·주소 막대 안내
// ---------------------------------------------------------------------------

describe('가) 앱 창 밖으로 가는 링크·주소 막대에 기대는 안내', () => {
  it('독립 창 판정: display-mode standalone 또는 iOS navigator.standalone, 둘 다 아니면 보통 탭', () => {
    const fails: string[] = [];
    mode.standalone = true;
    if (dom.inAppWindow() !== true) fails.push('display-mode: standalone인데 독립 창이 아니라고 함');
    mode.standalone = false;
    if (dom.inAppWindow() !== false) fails.push('보통 탭인데 독립 창이라고 함');
    patch(navigator, 'standalone', true);
    if (dom.inAppWindow() !== true) fails.push('iOS 홈 화면(navigator.standalone)인데 독립 창이 아니라고 함');
    patch(navigator, 'standalone', false);
    mode.standalone = true;
    expect(fails).toEqual([]);
  });

  it('독립 창의 제목 막대·시작 화면 링크는 모두 새 창(target=_blank·rel=noopener) — 같은 창에서 넘어가 연 도면을 버리지 않는다', () => {
    const links = [...document.querySelectorAll<HTMLAnchorElement>('#app a[href]')].filter((a) => /^https?:/.test(a.getAttribute('href') ?? ''));
    const fails = links
      .filter((a) => a.target !== '_blank' || !/(^|\s)noopener(\s|$)/.test(a.rel))
      .map((a) => `${a.getAttribute('href')} 「${a.textContent?.trim()}」 target=${a.target || '없음'} rel=${a.rel || '없음'}`);
    // 제목 막대 포트폴리오·시작 화면 끝 줄(도구 목록·포트폴리오·GitHub)
    expect(links.length, links.map((a) => a.href).join(', ')).toBeGreaterThanOrEqual(4);
    expect(fails).toEqual([]);
  });

  it('바) 보통 탭은 그대로 — 앱 창 밖 링크도 같은 탭에서 넘어간다(target을 달지 않는다)', () => {
    const box = document.createElement('div');
    box.innerHTML = '<a href="https://gyutae-kim.github.io/">포트폴리오</a> · <a href="https://github.com/GyuTae-Kim/opencad-dwgdxf" target="_blank" rel="noopener">GitHub</a>';
    mode.standalone = false;
    dom.linksOutOfAppWindow(box);
    const tab = [...box.querySelectorAll('a')].map((a) => `${a.target || '-'} ${a.rel || '-'}`);
    mode.standalone = true;
    dom.linksOutOfAppWindow(box);
    const own = [...box.querySelectorAll('a')].map((a) => `${a.target || '-'} ${a.rel || '-'}`);
    expect({ tab, own }).toEqual({ tab: ['- -', '_blank noopener'], own: ['_blank noopener', '_blank noopener'] });
  });

  it('보기 링크 복사(VIEWLINK)가 클립보드를 못 쓰면 독립 창은 링크를 고를 수 있는 칸에 보인다(주소 막대 안내 없음) — 보통 탭은 그대로 주소 막대', async () => {
    const fails: string[] = [];
    expect(await app.openFile('view421.dxf', SAMPLE.buffer.slice(SAMPLE.byteOffset, SAMPLE.byteOffset + SAMPLE.byteLength) as ArrayBuffer, 'sample')).toBeTruthy();
    await quiet();
    // jsdom에는 navigator.clipboard가 없다 — 쓰기가 던진다(권한 거절·보안 문맥 아님과 같은 길)
    mode.standalone = true;
    vi.mocked(dom.toast).mockClear();
    await app.run('VIEWLINK');
    await quiet();
    const back = [...document.querySelectorAll<HTMLElement>('.dialog-back')].pop();
    const link = back?.querySelector<HTMLElement>('[translate="no"]');
    if (toastTexts().some((t) => t.includes('주소 막대'))) fails.push(`독립 창 알림이 주소 막대를 가리킴: ${toastTexts().join(' / ')}`);
    if (!back) fails.push('독립 창: 보기 링크를 보이는 상자가 없음');
    else {
      if (back.querySelector('[role="dialog"]')?.getAttribute('aria-label') !== '보기 링크 복사') fails.push('독립 창: 상자 이름이 「보기 링크 복사」가 아님');
      if (!link) fails.push('독립 창: 상자에 링크 글이 없음');
      else {
        if (link.textContent !== location.href || !location.hash) fails.push(`독립 창: 상자의 링크 ${link.textContent} ≠ 보기 링크 ${location.href}`);
        if (!/user-select:\s*all/.test(link.getAttribute('style') ?? '')) fails.push('독립 창: 링크 글이 누르면 통째로 골라지지 않음(user-select: all)');
        if (getSelection()?.toString() !== location.href) fails.push(`독립 창: 링크를 골라 두지 않음(고른 글 「${getSelection()?.toString()}」)`);
      }
      if (back.querySelector('input, textarea')) fails.push('독립 창: 값을 받는 칸이 생김(읽는 글이어야)');
      if (!back.textContent?.includes('클립보드를 쓸 수 없습니다')) fails.push('독립 창: 클립보드를 쓸 수 없다는 까닭 글이 없음');
      back.remove();
    }
    history.replaceState(null, '', '/');
    // 바) 보통 탭: 전처럼 주소 막대에 넣고 알림
    mode.standalone = false;
    vi.mocked(dom.toast).mockClear();
    await app.run('VIEWLINK');
    await quiet();
    if (!toastTexts().some((t) => t.includes('주소 막대'))) fails.push(`보통 탭: 주소 막대 알림이 바뀜: ${toastTexts().join(' / ')}`);
    if (document.querySelector('.dialog-back')) fails.push('보통 탭: 상자가 떴다(전에는 알림만)');
    if (!location.hash) fails.push('보통 탭: 주소에 보기 링크를 넣지 않음');
    for (const b of [...document.querySelectorAll('.dialog-back')]) b.remove();
    history.replaceState(null, '', '/');
    mode.standalone = true;
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 설치 앱 파일 열기·공유 받기
// ---------------------------------------------------------------------------

describe('나) 설치 앱 파일 열기(런치 큐)·공유 받기', () => {
  it('여러 파일은 모두 열고, 대화 상자·글 편집기가 열린 채 온 파일·주소는 닫힌 뒤에 연다(앞 도면에 묶인 상자·편집기와 엇갈리지 않게)', async () => {
    const fails: string[] = [];
    expect(consumer, '런치 큐에 받는 함수가 걸리지 않음').toBeTypeOf('function');
    const n0 = app.docs.length;
    consumer!({ files: handles(fileLike('launch-a.dxf'), fileLike('launch-b.dxf')) });
    await vi.waitFor(() => expect(app.docs.length).toBe(n0 + 2), { timeout: 5000 });

    // 대화 상자가 열린 채(앞 도면의 상자)
    const box = dom.dialog('열린 상자', '앞 도면의 상자');
    consumer!({ files: handles(fileLike('launch-c.dxf')) });
    await quiet();
    await quiet();
    if (app.docs.length !== n0 + 2) fails.push('대화 상자가 열린 채 받은 파일을 그 뒤에서 열었다(상자는 앞 도면에 묶인 채)');
    box.remove();
    await vi.waitFor(() => expect(app.docs.length).toBe(n0 + 3), { timeout: 5000 });
    if (app.active?.name !== 'launch-c.dxf') fails.push(`상자를 닫은 뒤 받은 파일이 앞에 오지 않음(${app.active?.name})`);

    // 글 편집기가 열린 채(확인하면 그 도면에 쓴다 — 401차)
    const te = document.body.appendChild(document.createElement('div'));
    te.className = 'te-wrap';
    consumer!({ files: handles(fileLike('launch-d.dxf')) });
    await quiet();
    await quiet();
    if (app.docs.length !== n0 + 3) fails.push('글 편집기가 열린 채 받은 파일을 그 뒤에서 열었다(확인한 글이 새 도면에 들어간다)');
    te.remove();
    await vi.waitFor(() => expect(app.docs.length).toBe(n0 + 4), { timeout: 5000 });

    // 이미 열린 창에 공유 받기 주소(?recent=)가 오면 — 상자가 닫힌 뒤
    const openRecent = vi.spyOn(shell, 'openRecent').mockResolvedValue(true);
    const box2 = dom.dialog('열린 상자 둘', '앞 도면의 상자');
    consumer!({ targetURL: `${location.origin}/?recent=shared-421` });
    await quiet();
    await quiet();
    if (openRecent.mock.calls.length) fails.push('대화 상자가 열린 채 받은 공유 주소의 도면을 그 뒤에서 열었다');
    box2.remove();
    await vi.waitFor(() => expect(openRecent).toHaveBeenCalledWith('shared-421', true), { timeout: 5000 });
    openRecent.mockRestore();
    expect(fails).toEqual([]);
  });

  it('공유 받은 여러 파일(?recent=가 파일마다)을 모두 연다 — 한 번 쓴 인자는 주소에서 지운다', async () => {
    const opened: string[] = [];
    history.replaceState(null, '', '/?recent=a.dwg%3A1&recent=b.dxf%3A2&sample#view=1');
    await handleLaunchQuery({ openRecent: async (id: string) => (opened.push(id), true) });
    const left = location.pathname + location.search + location.hash;
    history.replaceState(null, '', '/');
    expect({ opened, left }).toEqual({ opened: ['a.dwg:1', 'b.dxf:2'], left: '/?sample#view=1' });
  });

  it('서비스 워커가 공유 받은 여러 파일을 모두 최근 문서에 담고 파일마다 ?recent=로 보낸다(733차부터 60MB 넘는 것도 — 크기로 빼지 않는다)', async () => {
    const fails: string[] = [];
    const sw = shareWorker();
    const two = await sw.share([fileLike('평면.dxf', new Uint8Array(10)), 'text', fileLike('입면.dwg', new Uint8Array(12))]);
    if (two.pathname !== '/app/en/') fails.push(`보낸 쪽 ${two.pathname}`);
    if (JSON.stringify(two.searchParams.getAll('recent')) !== JSON.stringify(['평면.dxf:10', '입면.dwg:12'])) fails.push(`둘 공유: recent ${two.searchParams.getAll('recent').join(',') || '없음'}`);
    if (two.searchParams.get('share-error')) fails.push(`둘 공유: share-error ${two.searchParams.get('share-error')}`);
    for (const id of ['평면.dxf:10', '입면.dwg:12']) if (!sw.rows().includes(id)) fails.push(`최근 문서에 ${id} 없음`);
    const big = bigFile('big.dwg', 61 * 1024 * 1024);
    const mixed = await sw.share([big, fileLike('작은.dxf', new Uint8Array(3))]);
    if (JSON.stringify(mixed.searchParams.getAll('recent')) !== JSON.stringify([`big.dwg:${61 * 1024 * 1024}`, '작은.dxf:3'])) fails.push(`큰 것과 함께: recent ${mixed.searchParams.getAll('recent').join(',') || '없음'}`);
    if (mixed.searchParams.get('share-error')) fails.push(`큰 것과 함께: share-error ${mixed.searchParams.get('share-error')}`);
    // 하나만 공유하면 전과 같다
    const one = await sw.share([fileLike('하나.dxf', new Uint8Array(4))]);
    if (one.search !== `?recent=${encodeURIComponent('하나.dxf:4')}`) fails.push(`하나 공유: ${one.search}`);
    expect(fails).toEqual([]);
  });

  // 733차: 공유 받기도 크기로 거절하지 않는다(2026-11-02 사용자 원칙 — 전에는 60MB보다 크면 받지 않고 「공유한 파일이 60MB보다 커서 받지 못했습니다. 파일 열기로 여십시오.」;
  // 파일 고르기·끌어 놓기·설치 앱·넣은 화면은 크기와 상관없이 연다). 열면 파일 고르기와 같은 결과: 아주 큰 파일 알림, 못 읽으면 메모리 탓 알림, 큰 파일은 최근 문서에 남기지 않음
  it('733차: 공유 받은 큰 파일(150 MB)도 작은 파일과 함께 연다 — 큰 파일 알림을 띄우고 큰 기록은 최근 문서에서 지운다(파일 고르기처럼), 작은 것은 남긴다', async () => {
    const fails: string[] = [];
    const sw = shareWorker(appIdb);
    const size = 150 * 1024 * 1024;
    const to = await sw.share([bigFile('공유큰.dxf', size), fileLike('공유작은.dxf')]);
    const ids = to.searchParams.getAll('recent');
    if (JSON.stringify(ids) !== JSON.stringify([`공유큰.dxf:${size}`, `공유작은.dxf:${SAMPLE.byteLength}`])) fails.push(`recent ${ids.join(',') || '없음'}`);
    if (to.searchParams.get('share-error')) fails.push(`share-error ${to.searchParams.get('share-error')}`);
    vi.mocked(dom.toast).mockClear();
    const n0 = app.docs.length;
    await handleLaunchQuery(shell, to.href);
    await quiet();
    const names = app.docs.slice(n0).map((d) => d.name);
    if (JSON.stringify(names) !== JSON.stringify(['공유큰.dxf', '공유작은.dxf'])) fails.push(`연 도면 ${names.join(',') || '없음'}`);
    if (!toastTexts().includes('큰 파일(150.0 MB)이라 여는 데 시간이 걸리고 메모리를 많이 씁니다. 다른 탭을 닫아 두면 좋습니다.')) fails.push(`큰 파일 알림 없음: ${toastTexts().join(' / ')}`);
    if (toastTexts().some((t) => t.includes('60MB'))) fails.push('60MB 거절 알림');
    const left = sw.rows();
    if (left.includes(`공유큰.dxf:${size}`)) fails.push('큰 기록이 최근 문서에 남음');
    if (!left.includes(`공유작은.dxf:${SAMPLE.byteLength}`)) fails.push('작은 기록이 최근 문서에 없음');
    for (const d of app.docs.slice(n0)) await app.close(d, true);
    await quiet();
    expect(fails).toEqual([]);
  });

  it('733차: 공유 받은 큰 파일의 바이트를 읽지 못하면(메모리) 파일 고르기와 같은 「메모리가 모자라」 알림, 기록은 지우고 탭은 열지 않는다', async () => {
    const fails: string[] = [];
    const sw = shareWorker(appIdb);
    const size = 150 * 1024 * 1024;
    const to = await sw.share([bigFile('못읽음.dxf', size)]);
    // 노드 File의 arrayBuffer는 Blob의 것(앱이 최근 문서에서 받은 파일의 바이트를 읽을 때 한 번 메모리 실패)
    const read = vi.spyOn(NodeBlob.prototype, 'arrayBuffer').mockRejectedValueOnce(new RangeError('Array buffer allocation failed'));
    const n0 = app.docs.length;
    try {
      await handleLaunchQuery(shell, to.href);
      await quiet();
    } finally {
      read.mockRestore();
    }
    if (app.docs.length !== n0) fails.push(`탭 ${app.docs.length - n0}개 열림`);
    const said = app.cmd.historyText();
    if (!said.includes('못읽음.dxf — 메모리가 모자라 도면을 열지 못했습니다.')) fails.push(`명령행: ${said.slice(-300)}`);
    if (sw.rows().includes(`못읽음.dxf:${size}`)) fails.push('못 읽은 큰 기록이 최근 문서에 남음');
    expect(fails).toEqual([]);
  });
});

const SCOPE = 'https://x.test/app/';
/**
 * 큰 파일(733차): 바이트는 견본 DXF, 크기만 size. 노드의 File이라 가짜 IndexedDB(structuredClone)에 받은 파일 그대로 담긴다(jsdom File은 복제되지 않는다)
 */
function bigFile(name: string, size: number): File {
  const f = new NodeFile([SAMPLE], name);
  Object.defineProperty(f, 'size', { value: size });
  return f as unknown as File;
}

/** 공유 받기만 쓰는 서비스 워커 흉내(sw.test.ts runSw의 줄인 꼴). idb: 그 IndexedDB(733차 — 앱과 함께 쓸 때) */
function shareWorker(idb = createFakeIndexedDB()) {
  const listeners = new Map<string, (e: Record<string, unknown>) => void>();
  const self = {
    location: { origin: 'https://x.test' },
    registration: { scope: SCOPE },
    clients: { claim: async () => {} },
    skipWaiting: () => {},
    addEventListener: (t: string, f: (e: Record<string, unknown>) => void) => listeners.set(t, f),
  };
  const src = fillTemplate(read('tools/sw-template.js'), { version: 'v1', staticVersion: 's1', precache: ['./'], assets: [] });
  const caches = { open: async () => ({ put: async () => {}, match: async () => undefined, keys: async () => [] }), keys: async () => [], delete: async () => true };
  new Function('self', 'caches', 'fetch', 'indexedDB', src)(self, caches, async () => new Response(''), idb.indexedDB);
  return {
    async share(files: unknown[]): Promise<URL> {
      let p: Promise<Response> | undefined;
      listeners.get('fetch')!({
        request: { url: `${SCOPE}en/share-target`, method: 'POST', mode: 'navigate', headers: new Headers(), formData: async () => ({ getAll: () => files }) },
        respondWith: (x: Promise<Response>) => (p = x),
      });
      const res = await p!;
      return new URL(res.headers.get('location')!);
    },
    rows: () => [...((idb.dbs.get('opencad-2d')?.stores.get('recent')?.rows.keys() ?? []) as Iterable<string>)],
  };
}

// ---------------------------------------------------------------------------
// 다) 안전 영역(소스 글)
// ---------------------------------------------------------------------------

/** 주석을 뺀 글에서 { 짝이 맞는 블록 본문 */
function blockAfter(text: string, at: number): string {
  const s = text.indexOf('{', at);
  let depth = 0;
  for (let j = s; j < text.length; j++) {
    if (text[j] === '{') depth++;
    else if (text[j] === '}' && --depth === 0) return text.slice(s + 1, j);
  }
  return '';
}
/** 규칙들(안쪽 규칙만) → 선택자마다 선언을 이은 글 */
function rules(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    for (const sel of m[1]!.split(',').map((s) => s.trim().replace(/\s+/g, ' ')))
      if (sel && !sel.startsWith('@')) out.set(sel, `${out.get(sel) ?? ''}${m[2]}`);
  return out;
}

describe('다) 화면에 붙은 띠의 안전 영역(독립 창 — 상태 막대가 앱 위에 비치고 홈 표시줄이 바로 앱 위)', () => {
  const css = read('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const standalone = rules(blockAfter(css, css.indexOf('@media (display-mode: standalone)')));
  const all = rules(css);

  it('맨 위·맨 아래 띠와 고정 위치 띠가 그 쪽 안전 영역을 비운다', () => {
    const need: [where: Map<string, string>, scope: string, sel: string, side: 'top' | 'bottom'][] = [
      [standalone, '독립 창', '#app', 'top'],
      [standalone, '독립 창', '.dialog-back', 'top'],
      [standalone, '독립 창', '.dialog-back', 'bottom'],
      [standalone, '독립 창', '.toast-wrap', 'top'],
      [standalone, '독립 창', '.language-control-floating', 'top'],
      [all, '늘', '.statusbar', 'bottom'],
      [all, '늘', '#app.view-mode > .layouttabs', 'bottom'],
      // 431차: 초점이 갈 때만 왼쪽 위에 보이는 건너뛰기 링크(독립 창에서 상태 막대 밑으로)
      [all, '늘', '.skip-link', 'top'],
    ];
    const fails = need.filter(([where, , sel, side]) => !new RegExp(`env\\(safe-area-inset-${side}`).test(where.get(sel) ?? '')).map(([, scope, sel, side]) => `${scope} ${sel} — safe-area-inset-${side} 없음`);
    expect(standalone.size, '독립 창 블록을 찾지 못함').toBeGreaterThan(0);
    expect(fails).toEqual([]);
  });

  it('고정 위치(position: fixed) 띠가 위 표나 「여는 단추 옆에 놓는 것」 표에 모두 든다 — 새로 생기면 독립 창 안전 영역을 본다', () => {
    const fixed = [...all].filter(([, d]) => /position:\s*fixed/.test(d)).map(([s]) => s).sort();
    // 메뉴·접힌 리본 펼침·언어 목록은 여는 단추(앱 안 — #app 좌우 안전 영역 안, 독립 창은 위 테두리 아래) 옆에 스크립트가 놓는다.
    // 건너뛰기 링크(431차)는 위 표(늘 — safe-area-inset-top)
    const known = ['.dialog-back', '.language-control-floating', '.language-list', '.menu', '.ribbon-pop', '.skip-link', '.toast-wrap'];
    expect(fixed).toEqual(known);
  });
});

// ---------------------------------------------------------------------------
// 라) 첫 그림 전 테마
// ---------------------------------------------------------------------------

describe('라) 첫 그림 전 바탕·머리 색(index.html head 스크립트)', () => {
  const html = read('index.html');
  const head = html.slice(0, html.indexOf('</head>'));
  const script = [...head.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]!).find((s) => s.includes('theme'));

  it('밝은 테마(저장 값 1)면 모듈보다 먼저 data-theme=light·theme-color를 밝은 머리 색으로, 아니거나 저장소가 던지면 그대로(어두운)', () => {
    const fails: string[] = [];
    if (!script) fails.push('index.html head에 첫 그림 전 테마 스크립트가 없음 — 밝은 테마 사용자는 모듈(main.ts)이 돌기 전 어두운 바탕·머리 색이 먼저 그려진다');
    else {
      const pref = /const PREF = '([^']+)'/.exec(read('src/app/theme.ts'))?.[1];
      if (!pref || !script.includes(pref)) fails.push(`스크립트가 테마 보관 열쇠(${pref})를 읽지 않음`);
      const run = (storage: { getItem(k: string): string | null }) => {
        const doc = document.implementation.createHTMLDocument('t');
        const meta = doc.createElement('meta');
        meta.name = 'theme-color';
        meta.content = THEME_COLORS.dark;
        doc.head.append(meta);
        let threw: unknown = null;
        try {
          new Function('document', 'localStorage', script)(doc, storage);
        } catch (e) {
          threw = e;
        }
        return { theme: doc.documentElement.dataset.theme ?? '', color: meta.content, threw };
      };
      const light = run({ getItem: (k) => (k === pref ? '1' : null) });
      if (light.theme !== 'light' || light.color !== THEME_COLORS.light) fails.push(`밝은 테마: data-theme=${light.theme} theme-color=${light.color}`);
      const dark = run({ getItem: (k) => (k === pref ? '0' : null) });
      if (dark.theme || dark.color !== THEME_COLORS.dark) fails.push(`어두운 테마: data-theme=${dark.theme} theme-color=${dark.color}`);
      const blocked = run({
        getItem: () => {
          throw new DOMException('막힘', 'SecurityError');
        },
      });
      if (blocked.threw || blocked.theme || blocked.color !== THEME_COLORS.dark) fails.push(`저장소가 던짐: threw=${String(blocked.threw)} data-theme=${blocked.theme} theme-color=${blocked.color}`);
    }
    expect(fails).toEqual([]);
  });

  it('독립 창 머리 색: 앱 정보(manifest)·head의 theme-color는 어두운 테마 색과 같다(밝은 테마는 스크립트·applyColorTheme이 바꾼다)', () => {
    const manifest = JSON.parse(read('public/manifest.webmanifest'));
    expect([manifest.theme_color, manifest.background_color, /<meta name="theme-color" content="([^"]+)"/.exec(html)?.[1]]).toEqual([THEME_COLORS.dark, THEME_COLORS.dark, THEME_COLORS.dark]);
  });
});

// ---------------------------------------------------------------------------
// 마) 앱 안 새로 고침
// ---------------------------------------------------------------------------

describe('마) 독립 창의 앱 안 새로 고침', () => {
  it('응용프로그램 메뉴: 독립 창에만 「새로 고침」 — 새 판 바꾸기와 같은 길(저장하지 않은 도면은 묻고 자동 저장)', async () => {
    const fails: string[] = [];
    mode.standalone = true;
    const own = appMenu();
    const item = own.find((b) => b.textContent?.trim() === '새로 고침');
    if (!item) fails.push(`독립 창 메뉴에 「새로 고침」 없음: ${own.map((b) => b.textContent?.trim()).join(' / ')}`);
    else {
      vi.mocked(applyUpdate).mockClear();
      item.click();
      await quiet();
      const calls = vi.mocked(applyUpdate).mock.calls;
      if (calls.length !== 1 || calls[0]![0] !== app || typeof calls[0]![1] !== 'function') fails.push(`새로 고침이 applyUpdate(app, 다시 읽기)로 가지 않음(${calls.length}번)`);
    }
    dom.closeMenu();
    // 바) 보통 탭은 브라우저 새로 고침이 있다 — 메뉴 그대로
    mode.standalone = false;
    const tab = appMenu();
    if (tab.some((b) => b.textContent?.trim() === '새로 고침')) fails.push('보통 탭 메뉴에 「새로 고침」이 생김');
    dom.closeMenu();
    mode.standalone = true;
    expect(fails).toEqual([]);
  });

  it('WebGL 실패 화면: 독립 창에만 「새로 고침」 단추(하드웨어 가속을 켠 뒤 다시 읽을 길), 보통 탭은 그대로', () => {
    const fails: string[] = [];
    mode.webglFail = true;
    for (const standalone of [true, false]) {
      mode.standalone = standalone;
      const root = document.body.appendChild(document.createElement('div'));
      let threw = false;
      try {
        startEditor(root);
      } catch {
        threw = true;
      }
      const buttons = [...root.querySelectorAll('button')].map((b) => b.textContent?.trim());
      if (!threw) fails.push(`${standalone ? '독립 창' : '보통 탭'}: WebGL 실패를 던지지 않음`);
      if (!root.textContent?.includes('이 브라우저에서는 OpenCAD를 실행할 수 없습니다')) fails.push(`${standalone ? '독립 창' : '보통 탭'}: 실패 화면이 아님`);
      if (standalone && !buttons.includes('새로 고침')) fails.push(`독립 창 실패 화면에 「새로 고침」 단추 없음(${buttons.join(',') || '단추 없음'})`);
      if (!standalone && buttons.length) fails.push(`보통 탭 실패 화면에 단추가 생김(${buttons.join(',')})`);
      root.remove();
    }
    mode.webglFail = false;
    mode.standalone = true;
    expect(fails).toEqual([]);
  });
});
