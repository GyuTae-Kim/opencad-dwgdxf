// @vitest-environment jsdom
/**
 * 414차: 다른 웹페이지 안에 넣었을 때(iframe 임베드) 견딤 감사(NC 291·SKP 305·STEP 303차와 같은 주제). 표는 docs/CHANGELOG.md 414차 절.
 * 넣는 쪽(남의 사이트)은 iframe에 sandbox="allow-scripts"만 주기도 한다 — allow-same-origin이 없으면 출처가 null이라 저장소(localStorage·IndexedDB·쿠키)가
 * 던지고, Chrome은 navigator.serviceWorker를 읽기만 해도·new Worker도·경로를 바꾸는 replaceState도 SecurityError다. allow 속성이 없으면 클립보드·전체 화면이,
 * allow-popups·allow-modals가 없으면 새 창·alert/confirm이 막힌다. 틀은 아주 작거나(200×150) 숨겨(크기 0) 둘 수 있고, 부모 페이지가 초점을 쥔 채 파일을 넘긴다.
 * 진짜 시작 길(src/editor.ts startEditor)을 그 흉내(window.top ≠ window·가짜 부모·위 전역들이 던짐) 안에서 세우고 부모 글(MessageEvent)을 보낸다.
 * 가) 편집기가 끝까지 서고(시작 주소 ?open=·부모 파일 받기), 막힌 엔진 워커·언어 바꾸기는 알아듣는 글로 — 영어 원문·잡히지 않은 오류 0,
 * 나) 부모가 넘긴 파일은 파일 열기와 같은 길·같은 글·같은 차례, 1 GiB 넘어도 크기로 거절하지 않음, 다) 이상한 글은 앱에 닿지 않음(걸러짐은 site-kit 몫),
 * 라) 작은 틀·크기 0 틀에서 오류·NaN 없음, 숨긴 틀에서 연 도면은 틀이 커지면 보이게, 마) 부모에 초점이 있으면 초점·굴림을 가져가지 않음.
 * 시험마다 어긴 것을 모두 모아 한 번에 낸다. 파일 끝에 모든 가짜·spy·환경 바꿈을 원래 서술자로 되돌린다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { App } from '../../src/app/app';
import { CommandLine } from '../../src/app/commandline';
import { DocState } from '../../src/app/docstate';
import { installLocalization } from '../../src/app/i18n';
import { toast } from '../../src/app/ui/dom';
import { startInViewMode } from '../../src/app/ui/mobileview';
import type { Shell } from '../../src/app/ui/shell';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것(resize404 꼴) — 숨긴 틀 시험(라)의 진짜 CadView만 쓴다 */
const gl = vi.hoisted(() => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return { noop };
});
vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      return gl.noop;
    }
  },
}));
vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 앱은 가짜 화면(여는 길의 미리보기가 쓰는 GL 캔버스만 더함 — openlink413 꼴). 엔진 클라이언트는 진짜(워커 만들기가 던지는 길을 본다)
  class OpenView extends FakeView {
    glCanvas = document.createElement('canvas');
    setLoadPreview(): void {}
    renderGL(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 알림은 진짜(화면 글 마디)를 감싸 부른 글도 센다
vi.mock('../../src/app/ui/dom', async (orig) => {
  const real = await orig<typeof import('../../src/app/ui/dom')>();
  return { ...real, toast: vi.fn(real.toast) };
});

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
/** 읽기만 해도 던지는 칸(출처 null 틀의 저장소·서비스 워커) */
function blocked(o: object, name: string): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, {
    configurable: true,
    get() {
      throw sec(`Failed to read the '${name}' property: The document is sandboxed and lacks the 'allow-same-origin' flag.`);
    },
  });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
const sec = (message: string) => new DOMException(message, 'SecurityError');

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);
const frames: FrameRequestCallback[] = [];
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.length; i++) for (const f of frames.splice(0)) f(0);
}
/** 그리기 영역 크기(진짜 CadView의 getBoundingClientRect)와 크기 바뀜 알림(ResizeObserver) */
const rects = new Map<Element, { width: number; height: number }>();
const observers: [Element, () => void][] = [];
const notify = (el: Element) => observers.filter(([e]) => e === el).forEach(([, cb]) => cb());

/** 조건이 될 때까지 마감 안에서 기다린다(공용 규칙 13번 — 횟수가 아니라 시간과 조건). 되면 true */
async function until(cond: () => boolean, ms = 3000): Promise<boolean> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 10));
  }
  return true;
}

const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const fetchMock = vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => sample.slice(0) }));

/** 넣는 쪽 페이지(부모 창): 앱이 보낸 글을 모은다 */
const HOST = 'https://host.test';
const parent = { postMessage: vi.fn() };
type Reply = { type?: string; id?: unknown; code?: string; accept?: unknown };
const replies = (type?: string, id?: string): Reply[] => parent.postMessage.mock.calls.map((c) => c[0] as Reply).filter((m) => (type === undefined || m.type === type) && (id === undefined || m.id === id));
/** 부모가 보낸 글(MessageEvent) — source는 그 창 */
function post(data: unknown, source: unknown = parent): void {
  const ev = new MessageEvent('message', { data, origin: HOST });
  Object.defineProperty(ev, 'source', { value: source });
  window.dispatchEvent(ev);
}

/** 시작 주소: 남이 보낸 ?open= 링크로 넣은 틀 */
const START_URL = 'https://files.example/embed-414.dxf';
const START = `/?open=${encodeURIComponent(START_URL)}`;
/** 이미 있는 원문(openerror.ts — 사전에 통째로) */
const LOAD = '도면 처리 모듈을 불러오지 못했습니다.';
const GUIDE = '인터넷 연결을 확인한 뒤 페이지를 새로 고치십시오.';
/** 브라우저 오류 원문(영어)·엉뚱한 까닭 — 화면·명령행 글에 남으면 어김 */
const RAW = /Failed to construct|cannot be accessed from origin|SecurityError|sandboxed|파일을 열지 못했습니다: /;
// 도면 글 표시(ft — U+2068·U+2069)는 빼고 본다(날 글자를 쓰지 않는다 — 공용 규칙 15번)
const ISO = new RegExp(`[${String.fromCharCode(0x2068)}${String.fromCharCode(0x2069)}]`, 'g');

let app: App | undefined;
let shell: Shell;
let print: MockInstance;
const boot: { error: unknown; opencad: unknown } = { error: null, opencad: null };
const lines = () => print.mock.calls.map((c) => String(c[0]).replace(ISO, ''));
const toasts = () => vi.mocked(toast).mock.calls.map((c) => String(typeof c[0] === 'function' ? (c[0] as () => string)() : c[0]));
const busy = () => (shell as unknown as { busy: HTMLElement }).busy;
const modals = { alert: vi.fn(), confirm: vi.fn(() => false), prompt: vi.fn(() => null), open: vi.fn(() => null) };
let activate: MockInstance;

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  // 다른 사이트의 iframe 안: top이 이 창이 아니고, 부모는 넣는 쪽 페이지
  patch(window, 'top', {});
  patch(window, 'parent', parent);
  try {
    patch(window, 'origin', 'null');
  } catch {
    /* 이 jsdom에 없는 칸 */
  }
  // sandbox(allow-scripts만): 저장소·쿠키·서비스 워커는 닿기만 해도, IndexedDB 열기·워커 만들기는 SecurityError
  blocked(window, 'localStorage');
  blocked(window, 'sessionStorage');
  blocked(navigator, 'serviceWorker');
  blocked(document, 'cookie');
  patch(globalThis, 'indexedDB', {
    open() {
      throw sec('Failed to execute \'open\' on \'IDBFactory\': access to the Indexed Database API is denied in this context.');
    },
  });
  patch(globalThis, 'Worker', class {
    constructor() {
      throw sec("Failed to construct 'Worker': Script at 'https://x.test/assets/engine.worker.js' cannot be accessed from origin 'null'.");
    }
  });
  // allow 속성 없음(클립보드·전체 화면)·allow-popups·allow-modals 없음
  const denied = () => Promise.reject(new DOMException('The Clipboard API has been blocked because of a permissions policy applied to the current document.', 'NotAllowedError'));
  patch(navigator, 'clipboard', { writeText: denied, readText: denied, read: denied });
  patch(document, 'fullscreenEnabled', false);
  for (const [k, f] of Object.entries(modals)) patch(window, k, f);
  // 아주 작은 틀
  patch(window, 'innerWidth', 200);
  patch(window, 'innerHeight', 150);
  patch(window, 'devicePixelRatio', 1);
  patch(globalThis, 'fetch', fetchMock);
  // jsdom의 Blob에는 arrayBuffer가 없다 — 파일 열기(shell.openFiles)가 엔진까지 가게 FileReader로
  patch(Blob.prototype, 'arrayBuffer', function (this: Blob) {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as ArrayBuffer);
      r.onerror = () => reject(r.error);
      r.readAsArrayBuffer(this);
    });
  });
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'scrollIntoView', vi.fn());
  patch(Element.prototype, 'setPointerCapture', () => {});
  const zero = Element.prototype.getBoundingClientRect;
  patch(Element.prototype, 'getBoundingClientRect', function (this: Element) {
    const r = rects.get(this);
    if (!r) return zero.call(this);
    return { x: 0, y: 0, left: 0, top: 0, right: r.width, bottom: r.height, width: r.width, height: r.height, toJSON() {} };
  });
  patch(globalThis, 'ResizeObserver', class {
    constructor(private readonly cb: () => void) {}
    observe(el: Element): void {
      observers.push([el, this.cb]);
    }
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  patch(globalThis, 'cancelAnimationFrame', () => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  print = vi.spyOn(CommandLine.prototype, 'print');
  activate = vi.spyOn(App.prototype, 'activate');
  history.replaceState(null, '', START);
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  // 배포 판처럼(개발 서버 아님): 홈 화면 앱 연결이 서비스 워커를 쓸 수 있는지 본다
  vi.stubEnv('DEV', false);
  try {
    startEditor(root);
  } catch (e) {
    boot.error = e;
  } finally {
    vi.unstubAllEnvs();
  }
  boot.opencad = (window as unknown as { opencad?: App }).opencad;
  app = activate.mock.contexts[0] as App | undefined;
  shell = app?.ui as unknown as Shell;
  // 파일 주소로 열기: 다른 사이트 파일이라 받기 전에 확인 창 — 틀 안에서도 「열기」를 고른 뒤에 받는다(창이 안 뜨면 아래 받기 단언이 어김을 남긴다)
  const confirm = () => [...document.querySelectorAll<HTMLButtonElement>('.dialog[aria-label="다른 사이트의 파일 열기"] footer button')].find((b) => b.textContent === '열기');
  expect(await until(() => !!confirm(), 2000)).toBe(true);
  confirm()?.click();
  // 시작 주소의 ?open=을 받아 여는 길이 끝날 때까지(받지 않았으면 마감까지)
  expect(await until(() => fetchMock.mock.calls.length > 0 && !!shell && busy().hidden && print.mock.calls.length > 0, 2000)).toBe(true);
  await settle();
});

afterAll(async () => {
  app?.cancel(true);
  for (const d of [...(app?.docs ?? [])]) await app!.close(d, true);
  await settle();
  flushFrames();
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
  document.body.replaceChildren();
  document.documentElement.removeAttribute('data-embedded');
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

beforeEach(() => {
  unhandled.length = 0;
});

// ---------------------------------------------------------------------------
// 가) 막힌 틀에서 편집기가 끝까지 선다
// ---------------------------------------------------------------------------

describe('가) sandbox 틀(출처 null)에서 편집기 시작', () => {
  it('서비스 워커를 읽기만 해도 던지는 틀에서도 편집기가 끝까지 서서 시작 주소 ?open=을 받고, 부모에게 받을 준비를 알린다', () => {
    const fails: string[] = [];
    if (boot.error) fails.push(`startEditor가 던짐: ${boot.error instanceof Error ? `${boot.error.name}: ${boot.error.message}` : String(boot.error)}`);
    if (!app) fails.push('앱이 만들어지지 않음');
    if (!boot.opencad) fails.push('편집기 시작이 끝나지 않음(window.opencad 없음 — installPwa 뒤 줄이 빠짐)');
    if (!fetchMock.mock.calls.some((c) => String((c as unknown[])[0]) === START_URL)) fails.push('시작 주소 ?open= 도면을 받지 않음(주소 인자가 빠짐)');
    const ready = replies('opencad:ready');
    if (ready.length !== 1 || JSON.stringify(ready[0]?.accept) !== JSON.stringify(['.dwg', '.dxf'])) fails.push(`부모에 받을 준비 알림 ${ready.length}번 · accept ${JSON.stringify(ready[0]?.accept)}`);
    if (!document.documentElement.hasAttribute('data-embedded')) fails.push('<html data-embedded> 없음');
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류: ${unhandled.map(String).join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('엔진 워커를 띄울 수 없으면(new Worker SecurityError) 시작 주소의 도면과 부모가 넘긴 도면 모두 알아듣는 글 — 영어 원문 0, 여는 중 상자 남지 않음, 부모에 done', async () => {
    const fails: string[] = [];
    if (!app) fails.push('앱이 만들어지지 않음');
    else {
      const atStart = lines();
      if (fetchMock.mock.calls.length && !atStart.some((l) => l.endsWith(LOAD))) fails.push(`시작 주소 도면: 「${LOAD}」 없음 — ${JSON.stringify(atStart)}`);
      print.mockClear();
      vi.mocked(toast).mockClear();
      post({ type: 'opencad:open', protocol: 1, id: 'w', files: [{ name: 'plan.dxf', data: sample.slice(0) }] });
      if (!(await until(() => replies('opencad:done', 'w').length === 1))) fails.push(`부모에 done이 오지 않음 — ${JSON.stringify(replies(undefined, 'w'))}`);
      await settle();
      const got = lines();
      if (!got.some((l) => l === `plan.dxf — ${LOAD}`)) fails.push(`부모가 넘긴 도면: 「plan.dxf — ${LOAD}」 없음 — ${JSON.stringify(got)}`);
      if (!got.includes(GUIDE)) fails.push(`할 일 줄 「${GUIDE}」 없음`);
      const raw = [...atStart, ...got, ...toasts(), document.querySelector('.start-error')?.textContent ?? ''].filter((t) => RAW.test(t));
      if (raw.length) fails.push(`영어 원문·엉뚱한 까닭: ${JSON.stringify(raw)}`);
      if (!busy().hidden) fails.push('여는 중 상자가 남음');
    }
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류: ${unhandled.map(String).join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('대조: 막힌 전체 화면은 있는 한 줄(「전체 화면을 쓸 수 없습니다.」) 하나', async () => {
    const fails: string[] = [];
    if (!app) fails.push('앱이 만들어지지 않음');
    else {
      vi.mocked(toast).mockClear();
      await app.run('FULLSCREEN');
      await settle();
      const told = toasts().filter((t) => t === '전체 화면을 쓸 수 없습니다.');
      if (told.length !== 1) fails.push(`전체 화면 알림 ${told.length}개 — ${JSON.stringify(toasts())}`);
    }
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류: ${unhandled.map(String).join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나)·다) 부모가 넘기는 파일과 이상한 글
// ---------------------------------------------------------------------------

describe('나) 부모가 넘기는 파일 — 파일 열기와 같은 길', () => {
  it('0바이트·같은 파일 거듭은 파일 열기(shell.openFiles)와 같은 글·같은 차례, 1 GiB 넘는 도면도 크기로 거절하지 않고 연다', async () => {
    const fails: string[] = [];
    if (!app) fails.push('앱이 만들어지지 않음');
    else {
      const set = () => [new File([], 'empty.dxf'), new File([sample.slice(0)], 'twice.dxf'), new File([sample.slice(0)], 'twice.dxf')];
      print.mockClear();
      await shell.openFiles(set());
      await settle();
      const direct = lines();
      print.mockClear();
      post({ type: 'opencad:open', protocol: 1, id: 'same', files: [{ name: 'empty.dxf', data: new ArrayBuffer(0) }, { name: 'twice.dxf', data: sample.slice(0) }, { name: 'twice.dxf', data: sample.slice(0) }] });
      if (!(await until(() => replies('opencad:done', 'same').length === 1))) fails.push(`부모에 done이 오지 않음 — ${JSON.stringify(replies(undefined, 'same'))}`);
      await settle();
      const embedded = lines();
      if (!direct.length || JSON.stringify(direct) !== JSON.stringify(embedded)) fails.push(`파일 열기와 다른 글·차례:\n  파일 열기 ${JSON.stringify(direct)}\n  부모가 넘김 ${JSON.stringify(embedded)}`);
      // 1 GiB 넘는 도면(바이트를 만들지 않는 가짜 Blob — 크기만 본다)
      const opened = vi.spyOn(shell, 'openFiles');
      post({ type: 'opencad:open', protocol: 1, id: 'huge', files: [{ name: 'huge.dwg', data: { size: 2 ** 30 + 1, [Symbol.toStringTag]: 'Blob' } }] });
      expect(await until(() => replies(undefined, 'huge').length > 0)).toBe(true);
      await settle();
      const huge = replies(undefined, 'huge');
      if (huge.some((m) => m.code === 'too-large')) fails.push('1 GiB 넘는 도면을 크기로 거절(부모에 too-large, 앱 화면은 조용함)');
      if (!opened.mock.calls.some((c) => c[0].some((f) => f.name === 'huge.dwg'))) fails.push('1 GiB 넘는 도면을 파일 열기에 넘기지 않음');
      opened.mockRestore();
    }
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류: ${unhandled.map(String).join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});

describe('다) 이상한 글 — 앱에 닿지 않는다(걸러짐은 site-kit 몫)', () => {
  it('모양이 다른 글·다른 창·파일 아닌 값·아주 많은 파일은 열기·알림·명령행 줄 0, 잡히지 않은 오류 0', async () => {
    const fails: string[] = [];
    if (!app) fails.push('앱이 만들어지지 않음');
    else {
      const opened = vi.spyOn(shell, 'openFiles');
      print.mockClear();
      vi.mocked(toast).mockClear();
      const dxf = () => sample.slice(0, 16);
      const ok = (id: string, files: unknown) => ({ type: 'opencad:open', protocol: 1, id, files });
      const before = replies('opencad:error').length;
      const weird: unknown[] = [
        null,
        'opencad:open',
        42,
        { type: 'x' },
        { type: 'opencad:nope', protocol: 1 },
        { type: 'opencad:open' },
        { type: 'opencad:open', protocol: 2, id: 'p2', files: [{ name: 'a.dxf', data: dxf() }] },
        { type: 'opencad:open', protocol: 1, id: { x: 1 }, files: [{ name: 'a.dxf', data: dxf() }] },
        ok('s', 'a.dxf'),
        ok('e', []),
        ok('n', Array.from({ length: 33 }, (_, i) => ({ name: `${i}.dxf`, data: dxf() }))),
        ok('b', [{ name: '   ', data: dxf() }]),
        ok('p', [{ name: '../a.dxf', data: dxf() }]),
        ok('l', [{ name: `${'x'.repeat(300)}.dxf`, data: dxf() }]),
        ok('t', [{ name: 'a.dxf', data: 'AAAA' }]),
        ok('u', [{ name: 'a.dxf', data: null }]),
        ok('k', [null]),
      ];
      for (const m of weird) post(m);
      // 부모가 아닌 창이 보낸 바른 꼴
      post(ok('other', [{ name: 'a.dxf', data: dxf() }]), {});
      post(ok('self', [{ name: 'a.dxf', data: dxf() }]), window);
      await settle();
      if (opened.mock.calls.length) fails.push(`이상한 글로 파일 열기 ${opened.mock.calls.length}번`);
      if (lines().length) fails.push(`명령행 줄: ${JSON.stringify(lines())}`);
      if (toasts().length) fails.push(`알림: ${JSON.stringify(toasts())}`);
      const bad = replies('opencad:error').slice(before);
      // 「opencad:open」 꼴로 온 열둘은 부모에 bad-request(site-kit 몫), 나머지는 듣지 않음
      if (bad.length !== 12 || bad.some((m) => m.code !== 'bad-request')) fails.push(`부모에 오류 답 ${bad.length}개(bad-request 12여야) — ${JSON.stringify(bad)}`);
      opened.mockRestore();
    }
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류: ${unhandled.map(String).join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) 아주 작은 틀·숨긴 틀
// ---------------------------------------------------------------------------

describe('라) 아주 작은 틀(200×150)·크기 0 틀', () => {
  it('창 크기 200×150 → 0×0 → 200×150: 잡히지 않은 오류·NaN 없음, 휴대폰 보기 판정은 손가락 기기만', async () => {
    const fails: string[] = [];
    // 창 크기 바뀜 뒤 리본 다시 그리기(shell.ts 150ms 미룸 — 그 시계만 명령행 keepEnd를 부른다)가 돈 것을 조건으로 본다(458차 — 전에는 고정 200 ms × 3)
    const keep = vi.spyOn(CommandLine.prototype, 'keepEnd');
    for (const [w, h] of [
      [200, 150],
      [0, 0],
      [200, 150],
    ] as const) {
      patch(window, 'innerWidth', w);
      patch(window, 'innerHeight', h);
      const before = keep.mock.calls.length;
      window.dispatchEvent(new Event('resize'));
      if (!(await until(() => keep.mock.calls.length > before))) fails.push(`창 ${w}×${h}: 리본 다시 그리기 미룸이 돌지 않음`);
      flushFrames();
    }
    keep.mockRestore();
    const nan = [...document.querySelectorAll('[style]')].map((e) => e.getAttribute('style') ?? '').filter((s) => /NaN|Infinity/.test(s));
    if (nan.length) fails.push(`NaN·Infinity가 든 style: ${JSON.stringify(nan.slice(0, 5))}`);
    if (startInViewMode(null, false, 200, 150)) fails.push('데스크톱(손가락 아님) 작은 틀을 보기 모드로 시작');
    if (!startInViewMode(null, true, 200, 150)) fails.push('손가락 기기의 작은 틀을 편집 화면으로 시작(휴대폰 보기여야)');
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류: ${unhandled.map(String).join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('숨긴 틀(크기 0)에서 연 도면은 틀이 커지면 보이게 다시 맞춘다 — 대조: 손댄(저장된) 보기는 배율 그대로(진짜 CadView)', async () => {
    const fails: string[] = [];
    const { CadView } = await vi.importActual<typeof import('../../src/app/view')>('../../src/app/view');
    const make = (camera?: { cx: number; cy: number; scale: number }) => {
      const host = document.body.appendChild(document.createElement('div'));
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = (() => gl.noop) as never;
      let v: InstanceType<typeof CadView>;
      try {
        v = new CadView(host);
      } finally {
        HTMLCanvasElement.prototype.getContext = get;
      }
      // 그리지는 않는다(가짜 장면 — 카메라·크기 셈만 본다)
      const vin = v as unknown as { renderGL(): void; renderOverlay(): void };
      vi.spyOn(vin, 'renderGL').mockImplementation(() => {});
      vi.spyOn(vin, 'renderOverlay').mockImplementation(() => {});
      const box = { width: 0, height: 0 };
      rects.set(v.el, box);
      notify(v.el);
      const st = new DocState(1, createNewDocument('metric'), 'hidden.dxf', 0, 0);
      const bounds = { minX: 0, minY: 0, maxX: 1000, maxY: 500 };
      st.scenes.set(MODEL_SPACE, new Proxy({ bounds }, { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : typeof k === 'symbol' || k === 'then' ? undefined : () => gl.noop) }) as never);
      if (camera) st.cameras.set(MODEL_SPACE, { ...camera });
      v.setState(st);
      // 숨긴 채 첫 그리기(카메라를 그때 크기로 정한다)
      v.camera();
      box.width = 800;
      box.height = 600;
      notify(v.el);
      flushFrames();
      const a = v.worldToScreen(bounds.minX, bounds.minY);
      const b = v.worldToScreen(bounds.maxX, bounds.maxY);
      const done = () => {
        rects.delete(v.el);
        host.remove();
      };
      return { v, span: { w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }, done };
    };
    const hidden = make();
    if (!(hidden.span.w >= 400 || hidden.span.h >= 300)) fails.push(`숨긴 틀에서 연 도면이 커진 틀(800×600)에 ${hidden.span.w.toFixed(2)}×${hidden.span.h.toFixed(2)}px — 1×1에 맞춘 배율 그대로(사실상 빈 화면)`);
    if (![hidden.span.w, hidden.span.h].every(Number.isFinite)) fails.push('화면 좌표가 유한하지 않음');
    hidden.done();
    const kept = make({ cx: 500, cy: 250, scale: 0.25 });
    if (kept.v.camera().scale !== 0.25) fails.push(`대조: 저장된 보기의 배율이 ${kept.v.camera().scale}로 바뀜(0.25 그대로여야)`);
    kept.done();
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류: ${unhandled.map(String).join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) 부모 페이지에 초점이 있을 때
// ---------------------------------------------------------------------------

describe('마) 부모 페이지에 초점이 있는 동안 부모가 넘긴 파일', () => {
  it('열지 못한 안내 상자를 띄워도 초점·굴림(scrollIntoView — 부모 페이지까지 굴린다)을 가져가지 않는다 — 대조: 틀에 초점이 있으면 전처럼 보이게 굴림', async () => {
    const fails: string[] = [];
    if (!app) fails.push('앱이 만들어지지 않음');
    else {
      const scroll = vi.mocked(Element.prototype.scrollIntoView);
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');
      let focused = false;
      patch(document, 'hasFocus', () => focused);
      (document.activeElement as HTMLElement | null)?.blur();
      scroll.mockClear();
      post({ type: 'opencad:open', protocol: 1, id: 'f1', files: [{ name: 'away.dxf', data: sample.slice(0) }] });
      expect(await until(() => replies('opencad:done', 'f1').length === 1)).toBe(true);
      await settle();
      const box = document.querySelector<HTMLElement>('.start-error');
      if (!box || box.hidden) fails.push('열지 못한 안내 상자가 보이지 않음');
      if (scroll.mock.calls.length) fails.push(`부모에 초점이 있는데 안내 상자로 굴림 ${scroll.mock.calls.length}번(부모 페이지 굴림을 빼앗음)`);
      if (focus.mock.calls.length) fails.push(`부모에 초점이 있는데 앱이 초점을 옮김 ${focus.mock.calls.length}번`);
      if (document.activeElement !== document.body) fails.push(`초점이 ${document.activeElement?.tagName}로 옮겨짐`);
      // 대조: 틀(앱)에 초점이 있으면 전처럼 보이게 굴린다
      focused = true;
      scroll.mockClear();
      post({ type: 'opencad:open', protocol: 1, id: 'f2', files: [{ name: 'here.dxf', data: sample.slice(0) }] });
      expect(await until(() => replies('opencad:done', 'f2').length === 1)).toBe(true);
      await settle();
      if (scroll.mock.calls.length !== 1) fails.push(`대조: 틀에 초점이 있을 때 안내 상자로 굴림 ${scroll.mock.calls.length}번(1이어야)`);
      focus.mockRestore();
    }
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류: ${unhandled.map(String).join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 가) 언어 바꾸기(맨 끝 — 화면 언어를 되돌린다)
// ---------------------------------------------------------------------------

describe('가) sandbox 틀에서 언어 바꾸기', () => {
  it('주소의 경로를 바꿀 수 없어도(Chromium — 출처 null은 물음·조각만) 화면 언어는 바뀌고 잡히지 않은 거절 0, 대조: 되돌리기', async () => {
    const fails: string[] = [];
    const root = document.getElementById('app')!;
    const dispose = await installLocalization(root);
    const real = history.replaceState.bind(history);
    patch(history, 'replaceState', (state: unknown, title: string, url?: string | URL | null) => {
      if (url != null) {
        const u = new URL(String(url), location.href);
        if (u.pathname !== location.pathname) throw sec(`Failed to execute 'replaceState' on 'History': A history state object with URL '${u.href}' cannot be created in a document with origin 'null' and URL '${location.href}'.`);
      }
      real(state, title, url);
    });
    const changed: string[] = [];
    const seen = (e: Event) => void changed.push(String((e as CustomEvent).detail));
    root.addEventListener('languagechange', seen);
    const pick = (lang: string) => document.querySelector<HTMLButtonElement>(`#language-menu button[data-language="${lang}"]`);
    if (!pick('en')) fails.push('언어 메뉴에 영어 항목이 없음');
    pick('en')?.click();
    if (!(await until(() => changed.includes('en') || unhandled.length > 0))) fails.push('영어로 바뀌지 않음(languagechange 없음)');
    await settle();
    if (!changed.includes('en')) fails.push(`화면 언어 바꾸기가 끝나지 않음 — html lang ${document.documentElement.lang}`);
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류: ${unhandled.map(String).join(' / ')}`);
    unhandled.length = 0;
    // 되돌리기(경로 그대로 — 막히지 않는다)
    pick('ko')?.click();
    expect(await until(() => changed.includes('ko') || document.documentElement.lang === 'ko')).toBe(true);
    await settle();
    root.removeEventListener('languagechange', seen);
    dispose();
    if (unhandled.length) fails.push(`되돌릴 때 잡히지 않은 거절·오류: ${unhandled.map(String).join(' / ')}`);
    // 파일 내내 막힌 모달·새 창은 부르지 않았다
    for (const [k, f] of Object.entries(modals)) if (f.mock.calls.length) fails.push(`window.${k} ${f.mock.calls.length}번`);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});
