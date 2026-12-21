// @vitest-environment jsdom
/**
 * 파일 주소로 열기(다섯 앱 공통 사양 — 규칙은 opencad-site-kit/open-url, 화면 몫은 src/app/openurl.ts·ui/shell.ts openStartUrl·openUrl·askUrl).
 * 포럼·메신저에 붙인 「이 파일 보기」 링크(앱 주소 + ?open=<공개 파일 주소>)가 앱으로 바로 열리게 한다.
 * 진짜 시작 길(src/editor.ts startEditor — openlink413 꼴 가짜: 화면·엔진(진짜 읽기)·글꼴)을 ?open 없이 세우고
 *  가) 규칙 연결: 받기 설정(다른 사이트는 cors·쿠키 없음·보낸 쪽 주소 없음, 같은 사이트는 전과 같음)·GitHub 파일 쪽 주소 바꾸기·받지 않는 까닭 글·넘겨진 끝 주소
 *  나) 다른 사이트 확인 창(시작 주소): 제목·사이트 이름·주소 전체(고정폭·줄바꿈), 「열기」면 받고 ?open은 남김, 「취소」·Esc면 받지 않고 시작 화면 그대로·?open만 뺌,
 *      같은 사이트는 창 없이 받음
 *  다) 다른 사이트가 응답 없이 실패: 그 사이트 이름과 내려받아 직접 열라는 한 줄, 알림 「원래 주소 열기」(새 창·noopener·넣은 주소)
 *  라) 「링크 복사」: 주소로 연 도면(예제 포함)만 앱 메뉴·휴대폰 보기 더 보기에, 이 앱 + ?open=<받은 주소>를 클립보드에, 못 쓰면 링크 글 상자
 *  마) 시작 화면 「주소로 열기」: 주소 칸(type=url)·안내 글, 받지 않는 주소는 상자에 까닭 글, 넣은 주소는 확인 창 없이 받음, Enter가 놓기 칸 고르기 창으로 번지지 않음
 *  바) 새 글이 네 언어 사전으로 옮겨진다(한국어가 남지 않음), 통째 열쇠 = 틀 번역 + 까닭 번역
 * 바깥 망 0(fetch·클립보드·새 창은 가짜). 파일 끝에 가짜를 원래 서술자로 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { githubRawUrl } from 'opencad-site-kit/open-url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { OPEN_URL_MOVED, OPEN_URL_REFUSALS, crossOriginFailure, openLinkItems, withoutOpenQuery } from '../../src/app/openurl';
import { closeMenu, toast } from '../../src/app/ui/dom';
import type { Shell } from '../../src/app/ui/shell';
import { startEditor } from '../../src/editor';
import { translate } from '../../site/i18n.mjs';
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
  const { CadReadError } = await import('../../src/core/errors');
  let docId = 0;
  // 워커 대신 진짜 형식 판별·읽기로 문서를 돌려준다(openlink413 꼴)
  class SampleEngine extends FakeEngine {
    async open(name: string, data: ArrayBuffer) {
      try {
        return { docId: ++docId, doc: readCadFile(new Uint8Array(data), name), readMs: 0, model: { ms: 0 } };
      } catch (e) {
        if (e instanceof CadReadError) throw new real.EngineError(e.code, e.message);
        throw e;
      }
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...real, EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 알림은 진짜(화면 마디·단추)를 감싸 부른 글도 센다
vi.mock('../../src/app/ui/dom', async (orig) => {
  const real = await orig<typeof import('../../src/app/ui/dom')>();
  return { ...real, toast: vi.fn(real.toast) };
});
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
/** 받기는 시험마다 정한다(기본은 망 없음 — Chrome 글) */
const offline = async (): Promise<unknown> => {
  throw new TypeError('Failed to fetch');
};
const ok = (bytes: ArrayBuffer, extra: object = {}) => async () => ({ ok: true, status: 200, arrayBuffer: async () => bytes.slice(0), ...extra });
let respond: (url: string, init?: RequestInit) => Promise<unknown> = offline;
const fetchMock = vi.fn((u: unknown, init?: RequestInit) => respond(String(u), init));
const writeText = vi.fn(async (_t: string) => {});
const openWindow = vi.fn((..._a: unknown[]) => null);

let app: App;
let shell: Shell;
/** 명령행 기록 줄(진짜를 감싸 센다) */
let print: MockInstance;
const printed = (): [string, unknown][] => print.mock.calls.map((c) => [String(c[0]), c[1]]);
// 글을 함수로 준 알림(큰 파일 — 언어를 바꾸면 다시 씀)은 지금 글로
const toastTexts = () => vi.mocked(toast).mock.calls.map((c) => String(typeof c[0] === 'function' ? c[0]() : c[0]));
const dialogBox = (name: string) => document.querySelector<HTMLElement>(`.dialog[aria-label="${name}"]`);
const footerButton = (box: Element | null, label: string) => [...(box?.querySelectorAll<HTMLButtonElement>('footer button') ?? [])].find((b) => b.textContent === label);
const confirmBox = () => dialogBox('다른 사이트의 파일 열기');
const busy = () => (shell as unknown as { busy: HTMLElement }).busy;
const start = () => (shell as unknown as { start: HTMLElement }).start;
/** 메뉴 항목 이름(지금 뜬 메뉴) */
const menuLabels = () => [...document.querySelectorAll<HTMLButtonElement>('.menu button[role="menuitem"]')].map((b) => b.textContent ?? '');
const menuItem = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.menu button[role="menuitem"]')].find((b) => b.textContent === label);

beforeAll(async () => {
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', fetchMock);
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(navigator, 'clipboard', { writeText });
  patch(window, 'open', openWindow);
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
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  shell = app.ui as unknown as Shell;
  await settle();
  print = vi.spyOn(app.cmd, 'print');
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
  print.mockClear();
  fetchMock.mockClear();
  writeText.mockClear();
  writeText.mockImplementation(async () => {});
  openWindow.mockClear();
  vi.mocked(toast).mockClear();
  respond = offline;
  unhandled.length = 0;
  history.replaceState(null, '', '/');
});

afterEach(async () => {
  await settle();
  flushFrames();
  closeMenu();
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
  for (const t of Array.from(document.querySelectorAll('.toast'))) t.remove();
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
  expect(busy().hidden, '여는 중 상자가 남지 않음').toBe(true);
});

const errLines = () => printed().filter(([, c]) => c === 'err').map(([t]) => t);
const refused = (why: string) => `파일을 받지 못했습니다: ${why}`;

// ---------------------------------------------------------------------------
// 가) 규칙 연결
// ---------------------------------------------------------------------------

describe('가) 받기는 공용 규칙(opencad-site-kit/open-url)대로', () => {
  it('다른 사이트: GitHub 파일 쪽 주소는 원본 파일 주소로, cors·쿠키 없음·보낸 쪽 주소 없음으로 받아 열고 받은 주소를 도면에 적는다', async () => {
    const page = 'https://github.com/owner/repo/blob/main/plans/gh-plan.dxf';
    const raw = githubRawUrl(new URL(page)).href;
    expect(raw).not.toBe(page);
    respond = ok(sample);
    await shell.openUrl(page);
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(raw);
    expect(init).toMatchObject({ mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(errLines()).toEqual([]);
    expect(app.active?.name).toBe('gh-plan.dxf');
    expect(app.active?.sourceUrl).toBe(raw);
  });

  it('같은 사이트: 전과 같은 받기(신호만 — cors·쿠키 설정 없음), 상대 주소는 쪽 기준 절대 주소로 적는다', async () => {
    respond = ok(sample);
    await shell.openUrl('samples/same-site.dxf');
    await settle();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(new URL('samples/same-site.dxf', document.baseURI).href);
    expect(Object.keys(init ?? {})).toEqual(['signal']);
    expect(app.active?.sourceUrl).toBe(String(url));
  });

  it('받지 않는 주소는 받기 전에 까닭마다 한 줄(다른 사이트 http·사용자 이름·암호·읽지 못하는 주소·file:/data:/javascript:), 빈 주소는 아무 일 없음', async () => {
    const cred = new URL('https://files.example/cred.dxf');
    cred.username = 'user';
    cred.password = 'pw';
    const cases: [string, string][] = [
      ['http://other.example/plain.dxf', refused(OPEN_URL_REFUSALS.insecure)],
      [cred.href, refused(OPEN_URL_REFUSALS.credentials)],
      ['http://[::1', refused(OPEN_URL_REFUSALS.invalid)],
      ['javascript:alert(1)', refused(OPEN_URL_REFUSALS.scheme)],
      ['file:///etc/hosts', refused(OPEN_URL_REFUSALS.scheme)],
    ];
    const bad: string[] = [];
    for (const [value, line] of cases) {
      print.mockClear();
      await shell.openUrl(value);
      await settle();
      if (JSON.stringify(errLines()) !== JSON.stringify([line])) bad.push(`${value}: ${JSON.stringify(errLines())} ≠ ${line}`);
    }
    print.mockClear();
    await shell.openUrl('   ');
    if (printed().length) bad.push(`빈 주소: 줄 ${JSON.stringify(printed())}`);
    expect(bad, bad.join('\n')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(app.docs.length).toBe(0);
  });

  it('넘겨진 끝 주소: 같은 사이트에서 다른 사이트(https)로 넘겨지면 받지 않는다, 대조: 다른 사이트에서 다른 https로 넘기면 연다', async () => {
    respond = ok(sample, { redirected: true, url: 'https://cdn.example/moved.dxf' });
    await shell.openUrl('/moved-here.dxf');
    await settle();
    expect(errLines()).toEqual([refused(OPEN_URL_MOVED)]);
    expect(app.docs.length).toBe(0);
    print.mockClear();
    await shell.openUrl('https://files.example/share.dxf');
    await settle();
    expect(errLines()).toEqual([]);
    expect(app.docs.length).toBe(1);
  });

  it('시작 주소의 ?open= 인자만 빼는 주소(다른 인자·조각·?sample 꼴은 그대로)', () => {
    expect(withoutOpenQuery('https://x.example/app/en/?sample&open=a.dxf&cmd=LINE#view=c:1,2;s:3,4')).toBe('/app/en/?sample&cmd=LINE#view=c:1,2;s:3,4');
    expect(withoutOpenQuery('https://x.example/app/?open=https%3A%2F%2Ffiles.example%2Fa.dxf')).toBe('/app/');
    expect(withoutOpenQuery('https://x.example/app/?opener=1&open')).toBe('/app/?opener=1');
  });
});

// ---------------------------------------------------------------------------
// 나) 다른 사이트 확인 창(시작 주소)
// ---------------------------------------------------------------------------

describe('나) 시작 주소 ?open=의 다른 사이트 파일은 받기 전에 확인 창', () => {
  const FILE = 'https://files.example/shared/very-long-folder-name-for-wrapping/confirm-plan.dxf';
  const SEARCH = `?keep=1&open=${encodeURIComponent(FILE)}`;

  /** 확인 창을 띄운다 — 받기 약속은 감싸 돌려준다(async 함수가 약속을 그대로 돌려주면 고를 때까지 기다린다) */
  async function ask(): Promise<{ job: Promise<void> }> {
    history.replaceState(null, '', `/${SEARCH}#view=c:1,2;s:3,4`);
    const job = shell.openStartUrl(FILE);
    await vi.waitFor(() => expect(confirmBox()).toBeTruthy());
    return { job };
  }

  it('창: 제목·사이트 이름이 든 안내·주소 전체(고정폭·번역 안 함·줄바꿈)·「열기」「취소」, 고르기 전에는 받지 않는다', async () => {
    const { job } = await ask();
    const box = confirmBox()!;
    expect(box.querySelector('.dialog-title')?.textContent).toBe('다른 사이트의 파일 열기');
    expect(box.querySelector('.body p')?.textContent).toBe(
      'files.example에서 파일을 받아 이 브라우저에서 엽니다. 파일은 OpenCAD 서버를 거치지 않지만, 그 사이트에는 이 기기의 인터넷 주소(IP)가 전해집니다.',
    );
    const address = box.querySelector<HTMLElement>('.open-url-address')!;
    expect(address.textContent).toBe(FILE);
    expect(address.getAttribute('translate')).toBe('no');
    expect(address.getAttribute('style')).toContain('font-family:var(--mono)');
    expect(address.getAttribute('style')).toContain('overflow-wrap:anywhere');
    expect([...box.querySelectorAll('footer button')].map((b) => b.textContent)).toEqual(['열기', '취소']);
    expect(document.activeElement).toBe(footerButton(box, '열기'));
    expect(fetchMock).not.toHaveBeenCalled();
    footerButton(box, '취소')!.click();
    await job;
  });

  it('「열기」: 받아 열고(다른 사이트 받기 설정) ?open은 주소에 남는다(새로 고침에 다시 연다)', async () => {
    respond = ok(sample);
    const { job } = await ask();
    footerButton(confirmBox(), '열기')!.click();
    await job;
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]![0])).toBe(FILE);
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(app.active?.name).toBe('confirm-plan.dxf');
    expect(location.search).toBe(SEARCH);
    expect(confirmBox()).toBeNull();
  });

  it('「취소」·Esc: 받지 않고 시작 화면 그대로, 주소에서 ?open만 뺀다(다른 인자·조각은 그대로)', async () => {
    const bad: string[] = [];
    for (const how of ['취소', 'Esc'] as const) {
      const { job } = await ask();
      if (how === '취소') footerButton(confirmBox(), '취소')!.click();
      else document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await job;
      await settle();
      if (fetchMock.mock.calls.length) bad.push(`${how}: 받음`);
      if (app.docs.length) bad.push(`${how}: 도면이 열림`);
      if (start().hidden) bad.push(`${how}: 시작 화면이 숨음`);
      if (confirmBox()) bad.push(`${how}: 창이 남음`);
      if (location.pathname + location.search + location.hash !== '/?keep=1#view=c:1,2;s:3,4') bad.push(`${how}: 주소 ${location.href}`);
      if (errLines().length || toastTexts().length) bad.push(`${how}: 알림·오류 줄 ${JSON.stringify([...errLines(), ...toastTexts()])}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('같은 사이트 파일은 창 없이 받는다(전과 같다)', async () => {
    respond = ok(sample);
    await shell.openStartUrl('/samples/same-start.dxf');
    await settle();
    expect(confirmBox()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(app.active?.name).toBe('same-start.dxf');
  });
});

// ---------------------------------------------------------------------------
// 다) 다른 사이트 받기 실패
// ---------------------------------------------------------------------------

describe('다) 다른 사이트가 응답 없이 실패하면 그 사이트 이름과 할 일, 알림의 「원래 주소 열기」', () => {
  it('CORS 막힘·연결 끊김(TypeError): 한 줄(명령행·알림), 「원래 주소 열기」는 넣은 주소를 새 창·noopener로, 영어 원문 없음', async () => {
    const page = 'https://github.com/owner/repo/blob/main/blocked.dxf';
    const host = githubRawUrl(new URL(page)).host;
    await shell.openUrl(page);
    await settle();
    const line = crossOriginFailure(host);
    expect(errLines()).toEqual([line]);
    expect(toastTexts()).toEqual([line]);
    expect(printed().some(([t]) => /Failed to fetch/.test(t))).toBe(false);
    const action = [...document.querySelectorAll<HTMLButtonElement>('.toast .toast-action')].find((b) => b.textContent === '원래 주소 열기');
    expect(action, '알림 단추').toBeTruthy();
    action!.click();
    expect(openWindow).toHaveBeenCalledWith(page, '_blank', 'noopener');
    expect(app.docs.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 734차 큰 파일 알림
// ---------------------------------------------------------------------------

describe('734차: 주소로 받는 아주 큰 파일(100 MB 넘음)도 파일 고르기·공유 받기처럼 큰 파일 알림(전에는 받는 진행 막대만)', () => {
  const MB = 1024 * 1024;
  const bigNote = (size: string) => `큰 파일(${size})이라 여는 데 시간이 걸리고 메모리를 많이 씁니다. 다른 탭을 닫아 두면 좋습니다.`;
  /** 받는 크기(Content-Length)를 알리는 응답 머리 */
  const sized = (n: number) => ({ headers: { get: (k: string) => (k.toLowerCase() === 'content-length' ? String(n) : null) } });
  const bigToasts = () => toastTexts().filter((t) => t.startsWith('큰 파일('));

  it('?open=·「주소로 열기」(같은 openUrl): 받는 크기가 100 MB를 넘으면 받기 전에 한 번 알리고 그대로 연다', async () => {
    respond = ok(sample, sized(150 * MB));
    await shell.openUrl('https://files.example/big-plan.dxf');
    await settle();
    expect(bigToasts()).toEqual([bigNote('150.0 MB')]);
    expect(errLines()).toEqual([]);
    expect(app.active?.name).toBe('big-plan.dxf');
  });

  it('gzip으로 온 글 파일(Content-Length는 압축 크기 30 MB)이 받고 보니 100 MB를 넘으면 열기 전에 한 번 알린다', async () => {
    // 받은 바이트의 크기만 150 MB로(견본 DXF 그대로 — 큰 버퍼를 만들지 않는다)
    const bytes = sample.slice(0);
    Object.defineProperty(bytes, 'byteLength', { value: 150 * MB });
    respond = async () => ({ ok: true, status: 200, arrayBuffer: async () => bytes, ...sized(30 * MB) });
    await shell.openUrl('https://files.example/zipped-plan.dxf');
    await settle();
    expect(bigToasts()).toEqual([bigNote('150.0 MB')]);
    expect(app.active?.name).toBe('zipped-plan.dxf');
  });

  it('가드 — 100 MB 이하·크기를 모르는 받기는 알리지 않는다(파일 고르기와 같은 문턱)', async () => {
    respond = ok(sample, sized(100 * MB));
    await shell.openUrl('https://files.example/edge-plan.dxf');
    respond = ok(sample);
    await shell.openUrl('https://files.example/plain-plan.dxf');
    await settle();
    expect(bigToasts()).toEqual([]);
    expect(app.docs.map((d) => d.name)).toEqual(['edge-plan.dxf', 'plain-plan.dxf']);
  });
});

// ---------------------------------------------------------------------------
// 라) 링크 복사
// ---------------------------------------------------------------------------

describe('라) 「링크 복사」 — 주소로 연 도면만, 이 앱 + ?open=<받은 주소>', () => {
  const FILE = 'https://files.example/share/link-plan.dxf';

  it('앱 메뉴: 주소로 연 도면이면 「링크 복사」가 있고, 누르면 공유 링크를 클립보드에 넣고 복사됨 알림', async () => {
    respond = ok(sample);
    await shell.openUrl(FILE);
    await settle();
    document.querySelector<HTMLButtonElement>('.app-button')!.click();
    const item = menuItem('링크 복사');
    expect(item, `앱 메뉴 ${JSON.stringify(menuLabels())}`).toBeTruthy();
    item!.click();
    await settle();
    expect(writeText).toHaveBeenCalledTimes(1);
    const link = new URL(writeText.mock.calls[0]![0]);
    expect(link.origin + link.pathname).toBe(location.origin + location.pathname);
    expect([...link.searchParams.keys()]).toEqual(['open']);
    expect(link.searchParams.get('open')).toBe(FILE);
    expect(link.hash).toBe('');
    expect(toastTexts()).toContain('이 파일을 여는 링크를 복사했습니다.');
  });

  it('휴대폰 보기 더 보기: 같은 「링크 복사」가 보기 링크 앞에', async () => {
    respond = ok(sample);
    await shell.openUrl(FILE);
    await settle();
    const more = shell.mobile.bar.querySelector<HTMLButtonElement>('button[aria-label^="더 보기"]')!;
    more.click();
    const labels = menuLabels();
    expect(labels.indexOf('링크 복사')).toBeGreaterThanOrEqual(0);
    expect(labels.indexOf('링크 복사') + 1).toBe(labels.indexOf('보기 링크 복사'));
    menuItem('링크 복사')!.click();
    await settle();
    expect(new URL(writeText.mock.calls[0]![0]).searchParams.get('open')).toBe(FILE);
  });

  it('예제 도면(같은 사이트 주소로 받음)은 예제 절대 주소로, 파일을 골라 연 도면은 「링크 복사」가 없다', async () => {
    respond = ok(sample);
    await shell.openSample();
    await settle();
    const sampleUrl = new URL('samples/opencad-sample.dxf', document.baseURI).href;
    expect(app.active?.sourceUrl).toBe(sampleUrl);
    expect(openLinkItems(app.active).map((i) => i.label)).toEqual(['링크 복사']);
    await app.openFile('picked.dxf', sample.slice(0), 'local');
    await settle();
    expect(app.active?.name).toBe('picked.dxf');
    expect(openLinkItems(app.active)).toEqual([]);
    document.querySelector<HTMLButtonElement>('.app-button')!.click();
    expect(menuLabels()).not.toContain('링크 복사');
    expect(menuLabels()).toContain('도면 정보');
  });

  it('클립보드를 못 쓰면 링크 글을 상자에 보이고 통째로 골라 둔다(주소 막대는 그대로)', async () => {
    respond = ok(sample);
    await shell.openUrl(FILE);
    await settle();
    writeText.mockImplementation(async () => {
      throw new DOMException('denied', 'NotAllowedError');
    });
    const before = location.href;
    await openLinkItems(app.active)[0]!.run!();
    await vi.waitFor(() => expect(dialogBox('링크 복사')).toBeTruthy());
    const text = dialogBox('링크 복사')!.querySelector<HTMLElement>('p[translate="no"]')!;
    expect(new URL(text.textContent!).searchParams.get('open')).toBe(FILE);
    expect(getSelection()?.toString()).toBe(text.textContent);
    expect(location.href).toBe(before);
  });
});

// ---------------------------------------------------------------------------
// 마) 시작 화면 「주소로 열기」
// ---------------------------------------------------------------------------

describe('마) 시작 화면 「주소로 열기」 — 넣은 주소는 확인 창 없이 같은 흐름', () => {
  const button = () => start().querySelector<HTMLButtonElement>('.dropzone button.start-url')!;
  const box = () => dialogBox('주소로 열기');
  const input = () => box()!.querySelector<HTMLInputElement>('input')!;
  const submit = async (value: string) => {
    input().value = value;
    footerButton(box(), '열기')!.click();
    await settle();
  };

  it('놓기 칸 안 「파일 열기」 곁의 보조 단추, 누르면 주소 칸(type=url)·안내 글 상자', async () => {
    expect(button().textContent).toBe('주소로 열기');
    expect(button().classList.contains('primary')).toBe(false);
    const pick = vi.spyOn(shell, 'pickFiles').mockImplementation(() => {});
    button().click();
    await vi.waitFor(() => expect(box()).toBeTruthy());
    expect(pick).not.toHaveBeenCalled();
    expect(input().type).toBe('url');
    expect(input().getAttribute('aria-label')).toBe('파일 주소');
    expect(box()!.querySelector('.form-note')?.textContent).toBe('GitHub 파일 주소도 됩니다.');
    pick.mockRestore();
  });

  it('Enter로 눌러도 놓기 칸의 고르기 창이 함께 열리지 않는다', () => {
    const pick = vi.spyOn(shell, 'pickFiles').mockImplementation(() => {});
    button().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(pick).not.toHaveBeenCalled();
    pick.mockRestore();
  });

  it('칸에서 Enter로 확인한 뒤 같은 Enter가 초점이 돌아온 단추를 눌러도(브라우저 keypress) 상자를 다시 띄우지 않는다 — 받는 동안 한 번', async () => {
    button().click();
    await vi.waitFor(() => expect(box()).toBeTruthy());
    let release!: () => void;
    respond = () => new Promise((resolve) => (release = () => resolve({ ok: true, status: 200, arrayBuffer: async () => sample.slice(0) })));
    input().value = 'https://files.example/enter-plan.dxf';
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(box()).toBeNull();
    // 브라우저: keydown이 상자를 닫아 초점이 단추로 돌아온 뒤 같은 Enter의 keypress가 그 단추를 누른다
    button().click();
    await settle();
    expect(box(), '상자가 다시 뜸').toBeNull();
    release();
    await vi.waitFor(() => expect(app.docs.length).toBe(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('빈 칸·받지 않는 주소는 상자를 닫지 않고 까닭 글, 넣은 다른 사이트 주소는 확인 창 없이 받아 연다', async () => {
    button().click();
    await vi.waitFor(() => expect(box()).toBeTruthy());
    const error = () => box()?.querySelector('.form-error')?.textContent;
    await submit('  ');
    expect(error()).toBe('파일 주소를 넣으십시오.');
    await submit('http://other.example/typed.dxf');
    expect(error()).toBe(OPEN_URL_REFUSALS.insecure);
    expect(input().getAttribute('aria-invalid')).toBe('true');
    expect(fetchMock).not.toHaveBeenCalled();
    respond = ok(sample);
    await submit(' https://files.example/typed-plan.dxf ');
    await vi.waitFor(() => expect(app.docs.length).toBe(1));
    await settle();
    expect(box()).toBeNull();
    expect(confirmBox()).toBeNull();
    expect(String(fetchMock.mock.calls[0]![0])).toBe('https://files.example/typed-plan.dxf');
    expect(app.active?.sourceUrl).toBe('https://files.example/typed-plan.dxf');
  });
});

// ---------------------------------------------------------------------------
// 바) 번역
// ---------------------------------------------------------------------------

describe('바) 새 글이 네 언어로 옮겨진다', () => {
  const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
  const load = (l: string): Record<string, string> => JSON.parse(readFileSync(join(process.cwd(), `site/locales/${l}.json`), 'utf8'));
  const SHOWN = [
    '다른 사이트의 파일 열기',
    'files.example에서 파일을 받아 이 브라우저에서 엽니다. 파일은 OpenCAD 서버를 거치지 않지만, 그 사이트에는 이 기기의 인터넷 주소(IP)가 전해집니다.',
    '열기',
    '취소',
    crossOriginFailure('files.example'),
    '원래 주소 열기',
    ...Object.values(OPEN_URL_REFUSALS),
    ...[...Object.values(OPEN_URL_REFUSALS), OPEN_URL_MOVED].map(refused),
    '주소로 열기',
    '파일 주소',
    'GitHub 파일 주소도 됩니다.',
    '파일 주소를 넣으십시오.',
    '링크 복사',
    '이 파일을 여는 링크를 복사했습니다.',
    '클립보드를 쓸 수 없습니다(브라우저 권한).',
    '다른 사이트의 파일 주소로 열면 OpenCAD 서버를 거치지 않고 그 사이트에서 이 브라우저로 바로 받습니다.',
  ];

  it('보이는 글마다 한국어가 남지 않고, 사이트 이름은 그대로 끼운다', () => {
    const left: string[] = [];
    for (const l of LANGS)
      for (const s of SHOWN) {
        const t = translate(s, l);
        if (/[가-힣]/.test(t)) left.push(`${l}: ${s} → ${t}`);
        if (s.startsWith('files.example') && !t.includes('files.example')) left.push(`${l}: 사이트 이름 빠짐 — ${t}`);
      }
    expect(left, left.join('\n')).toEqual([]);
  });

  it('통째 열쇠 「파일을 받지 못했습니다: <까닭>」 = 틀 번역 + 까닭 번역(320차 꼴)', () => {
    for (const l of LANGS) {
      const d = load(l);
      for (const why of Object.values(OPEN_URL_REFUSALS)) expect(d[refused(why)], `${l} ${why}`).toBe(d['파일을 받지 못했습니다: {0}']!.replace('{0}', d[why]!));
    }
  });
});
