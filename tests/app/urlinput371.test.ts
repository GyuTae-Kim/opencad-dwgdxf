// @vitest-environment jsdom
/**
 * 371차: 주소로 받는 값 견딤 감사(STEP 258·NC 243·SKP 260차와 같은 주제 — 기능·보안 쪽 견딤). 표는 docs/CHANGELOG.md 371차 절.
 * 앱이 주소에서 받는 값 — 보기 링크(#view= — 시작할 때 한 번·연 뒤 hashchange), 시작 물음(?open=·?sample), ?open= 주소 끝의 도면 이름,
 * 공유 받기 인자(?recent=·?share-error=), 언어 마디(경로·?lang=) — 이 깨졌거나 이상하거나 남이 만든 것이어도
 * (가) 잡히지 않은 예외·거부 0, (나) 화면이 깨지지 않는다(쓸 수 없는 보기 값·앱이 만들 수 없이 긴 값은 버리고 기본 보기), (다) 남의 글이 HTML로 풀리지 않는다,
 * (라) 받을 수 없는 ?open=은 받기 실패 알림으로 알리고 여는 중 상자가 남지 않는다, (마) 깨진 보기 링크는 조용히·같은 안내는 하나만, (바) hashchange도 같다,
 * (사) 한 번 쓰는 인자는 쓴 뒤 주소에서 지우고 다른 인자·해시는 그대로.
 * 진짜 시작 길(src/editor.ts startEditor — exportfail370 꼴)을 그 주소(history.replaceState)로 세운다. 알림은 진짜를 감싸 세고(화면 글이 HTML로 풀리는지 본다),
 * 가짜(fetch·그리기 틀·IndexedDB·시계 등)는 끝에 원래 서술자로, 주소는 '/'로 돌린다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { ft } from '../../src/app/filetext';
import { crossOriginFailure } from '../../src/app/openurl';
import { toast } from '../../src/app/ui/dom';
import { Shell } from '../../src/app/ui/shell';
import { handleLaunchQuery } from '../../src/app/pwa-app';
import { startEditor } from '../../src/editor';
import { currentLanguage } from '../../site/i18n-core.mjs';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 여는 길의 미리보기가 쓰는 GL 캔버스만 더한다(exportfail370 꼴)
  class OpenView extends FakeView {
    glCanvas = document.createElement('canvas');
    setLoadPreview(): void {}
    renderGL(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다. 이름에 broken이 든 도면은 읽지 못한다(열기 실패 길 — 이름이 안내에 들어간다)
  class SampleEngine extends FakeEngine {
    async open(name: string, data: ArrayBuffer) {
      if (name.includes('broken')) throw new Error('읽을 수 없는 시험 도면');
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    // 시작 길(참조 편집 저장 지킴)이 감싸는 저장 — 작은 DXF 바이트
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 알림은 진짜(화면 글 마디를 본다)를 감싸 부른 글도 센다
vi.mock('../../src/app/ui/dom', async (orig) => {
  const real = await orig<typeof import('../../src/app/ui/dom')>();
  return { ...real, toast: vi.fn(real.toast) };
});
// 공유 받기 인자(handleLaunchQuery)는 진짜, 서비스 워커 등록만 가짜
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
/** 그리기 틀(rAF)은 모아 두고 손으로 돌린다 — 시작 주소의 보기 링크는 연 뒤 두 틀 뒤에 적용된다 */
const frames: FrameRequestCallback[] = [];
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.length; i++) for (const f of frames.splice(0)) f(0);
}
/** 받기는 시험마다 정한다(기본은 망 없음) */
const offline = async (): Promise<unknown> => {
  throw new TypeError('Failed to fetch');
};
let respond: (url: string) => Promise<unknown> = offline;
const fetchMock = vi.fn((u: unknown) => respond(String(u)));
const ok = (bytes: ArrayBuffer) => async () => ({ ok: true, status: 200, arrayBuffer: async () => bytes.slice(0) });

const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();

let app: App;
let shell: Shell;
let print: MockInstance;
let zoom: MockInstance;
const errs = () => print.mock.calls.filter((c) => c[1] === 'err').map((c) => String(c[0]));
const toasts = () => vi.mocked(toast).mock.calls.map((c): [string, unknown] => [String(c[0]), c[1]]);
const toastTexts = () => [...document.querySelectorAll('.toast-text')].map((e) => e.textContent ?? '');
const busy = () => (shell as unknown as { busy: HTMLElement }).busy;
/** 남이 만든 글이 HTML로 풀렸으면 생기는 요소 */
const injected = () => document.querySelectorAll('img[onerror], [onmouseover]').length;
const closeDialogs = () => {
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
};
const missingLayout = (name: string) => `주소의 보기에 있는 배치 탭 "${ft(name)}"이(가) 이 도면에 없습니다.`;
const APPLIED = '주소의 보기(가운데·배율·배치 탭)를 적용했습니다.';

/** 시작 주소: 빈 ?open=, 모르는 언어, 화면 가운데가 넘치는 보기 링크 */
const START = '/?open=&lang=xx#view=c:1e308,0;s:10,10';
const start = { openUrl: -1, language: '', zooms: [] as number[][], toasts: [] as [string, unknown][] };

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', fetchMock);
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  // 자동 저장 시계는 끝에 거둔다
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
  // 가짜 화면에는 GL이 없다 — 장면은 짓지 않는다(listeners364 꼴)
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  const openUrl = vi.spyOn(Shell.prototype, 'openUrl');
  history.replaceState(null, '', START);
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  shell = app.ui as unknown as Shell;
  await settle();
  start.openUrl = openUrl.mock.calls.length;
  start.language = currentLanguage(location.href);
  print = vi.spyOn(app.cmd, 'print');
  zoom = vi.spyOn(app.view, 'zoomRect');
  // 시작 뒤 처음 연 도면에 주소의 보기를 적용한다(두 그리기 틀 뒤 — viewlink-app opened)
  const st = await app.openFile('opencad-sample.dxf', sample.slice(0), 'sample');
  expect(st, '견본 도면 열기').toBeTruthy();
  for (let i = 0; i < 2; i++) {
    flushFrames();
    await settle();
  }
  start.zooms = zoom.mock.calls.map((c) => c.slice(0, 4) as number[]);
  start.toasts = toasts();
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
  zoom.mockClear();
  fetchMock.mockClear();
  vi.mocked(toast).mockClear();
  respond = offline;
  unhandled.length = 0;
});

afterEach(async () => {
  await settle();
  flushFrames();
  closeDialogs();
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
  expect(busy().hidden, '여는 중 상자가 남지 않음').toBe(true);
  expect(injected(), '남의 글이 HTML로 풀린 요소').toBe(0);
});

// ---------------------------------------------------------------------------
// 가) 시작 주소
// ---------------------------------------------------------------------------

describe('가) 시작 주소 — 빈 ?open=·모르는 언어·화면 가운데가 넘치는 보기 링크', () => {
  it('빈 ?open=은 받기를 시작하지 않는다(여는 중 상자·알림 없음 — ?open 없이 연 것과 같다)', () => {
    expect(start.openUrl).toBe(0);
    expect(start.toasts.filter(([t]) => t.startsWith('파일을 받지 못했습니다'))).toEqual([]);
  });

  it('모르는 언어(?lang=xx)는 한국어로 시작한다', () => {
    expect(start.language).toBe('ko');
  });

  it('가운데가 1e308인 보기 링크는 버리고 연 화면 그대로(전에는 적용 — CadView.zoomRect의 가운데 (x0+x1)/2가 Infinity, 빈 그리기 영역)', () => {
    const centers = start.zooms.map(([x0, y0, x1, y1]) => [(x0! + x1!) / 2, (y0! + y1!) / 2]);
    expect(centers.every(([cx, cy]) => Math.abs(cx!) < 1e20 && Math.abs(cy!) < 1e20), String(centers)).toBe(true);
    expect(start.toasts.map(([t]) => t)).not.toContain(APPLIED);
  });
});

// ---------------------------------------------------------------------------
// 나) 보기 링크 — 연 뒤 hashchange(시작 때와 같은 풀기)
// ---------------------------------------------------------------------------

describe('나) 보기 링크 hashchange — 쓸 수 없는 값은 조용히 버리고, 없는 배치는 한 번 알린다', () => {
  async function hash(h: string): Promise<void> {
    history.replaceState(history.state, '', `${location.pathname}${location.search}${h}`);
    window.dispatchEvent(new Event('hashchange'));
    await settle();
  }

  it('대조: 쓸 수 있는 링크는 그 범위로 맞춘다', async () => {
    await hash('#view=c:10,20;s:40,30');
    expect(zoom.mock.calls.map((c) => c.slice(0, 4))).toEqual([[-10, 5, 30, 35]]);
  });

  it.each([
    '#view=',
    '#view=;;;',
    '#garbage',
    '#view=10,20,2',
    '#view=c:1;s:2',
    '#view=c:NaN,0;s:1,1',
    '#view=c:Infinity,0;s:1,1',
    '#view=c:x,2;s:1,5',
    '#view=c:1,2;s:0,5',
    '#view=c:1,2;s:-1,5',
    '#view=c:%E0%A4%A,1;s:1,1',
  ])('깨진 꼴 %s — 조용히 버린다(화면·알림 그대로)', async (h) => {
    await hash(h);
    expect(zoom).not.toHaveBeenCalled();
    expect(toasts()).toEqual([]);
  });

  it.each(['#view=c:1e308,0;s:10,10', '#view=c:-1e300,1e300;s:1,1', '#view=c:0,0;s:1e308,1e308', '#view=c:0,0;s:1e20,1'])(
    '범위 밖 값 %s — 버린다(전에는 적용 — 화면 가운데가 넘치거나 도면이 점 하나)',
    async (h) => {
      await hash(h);
      expect(zoom).not.toHaveBeenCalled();
      expect(toasts()).toEqual([]);
    },
  );

  it('아주 긴 해시(1 MiB 배치 이름)·아주 많은 항목(20만)은 상한을 넘어 버린다(전에는 다 풀어 모형에 적용)', async () => {
    await hash(`#view=c:1,2;s:3,4;lay:${'A'.repeat(1 << 20)}`);
    await hash(`#view=${'c:1,2;'.repeat(200_000)}s:3,4`);
    expect(zoom).not.toHaveBeenCalled();
    expect(toasts()).toEqual([]);
  });

  it('대조: 앱이 만들 수 있는 가장 긴 배치 이름(한글 255자 — 부호화 2295자)은 상한 안이라 풀어 배치를 찾는다', async () => {
    const name = '가'.repeat(255);
    await hash(`#view=c:0,0;s:1,1;lay:${encodeURIComponent(name)}`);
    expect(toasts()).toEqual([[missingLayout(name), 'warn']]);
    expect(zoom).not.toHaveBeenCalled();
  });

  it('없는 배치는 알리고 건너뛴다 — 같은 링크를 되풀이해도 떠 있는 알림은 하나', async () => {
    const h = `#view=c:0,0;s:1,1;lay:${encodeURIComponent('없는 배치')}`;
    await hash(h);
    await hash('#');
    await hash(h);
    expect(zoom).not.toHaveBeenCalled();
    expect(toastTexts().filter((t) => t === missingLayout('없는 배치'))).toHaveLength(1);
  });

  it('배치 이름에 HTML이 든 링크 — 안내는 글로(HTML로 풀리지 않는다)', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await hash(`#view=c:0,0;s:1,1;lay:${encodeURIComponent(name)}`);
    expect(toastTexts()).toContain(missingLayout(name));
    expect(injected()).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 다) 시작 물음 ?open= — editor.ts가 넘기는 값 그대로 Shell.openUrl에
// ---------------------------------------------------------------------------

describe('다) ?open= — 받을 수 없는 주소는 받기 실패 알림으로, 이상한 이름도 연다', () => {
  async function open(value: string): Promise<void> {
    await shell.openUrl(value);
    await settle();
  }

  it.each(['javascript:alert(1)', 'data:application/dxf;base64,MAo=', 'file:///etc/hosts'])('%s — 받기 전에 거른다(받기 실패 알림)', async (v) => {
    const n = app.docs.length;
    await open(v);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(errs()).toEqual(['파일을 받지 못했습니다: https 주소만 열 수 있습니다.']);
    expect(app.docs.length).toBe(n);
  });

  it('잘못된 주소 글(http://[::1)은 TypeError를 받아 받기 실패 알림으로', async () => {
    await open('http://[::1');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(errs()).toHaveLength(1);
    expect(errs()[0]!.startsWith('파일을 받지 못했습니다: ')).toBe(true);
  });

  it('다른 출처가 CORS로 거절(TypeError)·404면 그 까닭으로', async () => {
    await open('https://other.example/plan.dxf');
    respond = async () => ({ ok: false, status: 404 });
    await open('https://other.example/missing.dxf');
    // 413차: 망·CORS 실패는 브라우저 영어 원문 대신 주소의 호스트. 파일 주소로 열기: 다른 사이트가 응답 없이 실패하면 그 사이트 이름과 내려받아 직접 열라는 한 줄
    expect(errs()).toEqual([crossOriginFailure('other.example'), '파일을 받지 못했습니다: HTTP 404']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('주소 끝 이름이 끊긴 퍼센트 꼴(%E0%A4%A)이어도 받은 도면을 그 글 그대로의 이름으로 연다(전에는 URIError — 「받지 못했습니다: URI malformed」)', async () => {
    respond = ok(sample);
    await open('https://files.example/%E0%A4%A.dxf');
    expect(errs()).toEqual([]);
    expect(app.active?.name).toBe('%E0%A4%A.dxf');
  });

  it('이름에 HTML(<img src=x onerror=…>)이 든 도면 — 탭·창 제목·안내는 글로', async () => {
    respond = ok(sample);
    const name = '<img src=x onerror=alert(1)>.dxf';
    await open(`https://files.example/${encodeURIComponent('<img src=x onerror=alert(1)>')}.dxf`);
    expect(app.active?.name).toBe(name);
    expect(document.title).toContain(name);
    expect(document.body.textContent).toContain(name);
    expect(injected()).toBe(0);
  });

  it('읽지 못하는 도면(이름에 HTML) — 열기 실패 안내도 글로, 여는 중 상자 닫힘', async () => {
    respond = ok(new TextEncoder().encode('garbage').buffer as ArrayBuffer);
    const n = app.docs.length;
    await open(`https://files.example/${encodeURIComponent('<b onmouseover=alert(1)>broken</b>')}.dxf`);
    expect(app.docs.length).toBe(n);
    expect(injected()).toBe(0);
  });

  it('아주 긴 이름(5천 자)도 그대로 연다', async () => {
    respond = ok(sample);
    const base = 'a'.repeat(5000);
    await open(`https://files.example/${base}.dxf`);
    expect(errs()).toEqual([]);
    expect(app.active?.name).toBe(`${base}.dxf`);
  });
});

// ---------------------------------------------------------------------------
// 라) 공유 받기 인자 — 한 번 쓰고 주소에서 지운다
// ---------------------------------------------------------------------------

describe('라) ?recent=·?share-error= — 정해 둔 글로 알리고, 쓴 뒤 둘만 지운다', () => {
  it('없는 id·남이 만든 실패 까닭 — ?sample·다른 인자·해시는 그대로, 다시 불러도 또 쓰지 않는다', async () => {
    const tail = '#view=c:1,2;s:3,4';
    history.replaceState(null, '', `/?sample&recent=nope-371&share-error=${encodeURIComponent('<img src=x onerror=alert(1)>')}&lang=xx${tail}`);
    await handleLaunchQuery(shell);
    await settle();
    expect(location.search).toBe('?sample&lang=xx');
    expect(location.hash).toBe(tail);
    expect(toasts()).toContainEqual(['공유한 파일을 이 브라우저에 저장하지 못했습니다. 파일 열기로 여십시오.', 'warn']);
    expect(toasts().some(([t]) => t.startsWith('저장해 둔 파일을'))).toBe(true);
    vi.mocked(toast).mockClear();
    await handleLaunchQuery(shell);
    await settle();
    expect(toasts()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) 언어 마디
// ---------------------------------------------------------------------------

describe('마) 언어 마디 — 모르는 것은 한국어', () => {
  it('모르는 경로 마디(/xx/)·?lang=yy는 한국어, 대조: ?lang=en은 영어', () => {
    history.replaceState(null, '', '/xx/?lang=yy');
    expect(currentLanguage(location.href)).toBe('ko');
    history.replaceState(null, '', '/?lang=en');
    expect(currentLanguage(location.href)).toBe('en');
    history.replaceState(null, '', '/');
  });
});
