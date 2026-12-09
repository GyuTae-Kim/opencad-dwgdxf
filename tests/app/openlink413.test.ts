// @vitest-environment jsdom
/**
 * 413차: 링크로 여는 길 견딤 감사(NC 290·SKP 304·STEP 302차와 같은 주제). 표는 docs/CHANGELOG.md 413차 절.
 * 사용자는 앱을 링크로 연다 — 남이 보낸 ?open=<주소>, 보기 링크(#view=), 공유 받기·연결 프로그램이 만든 ?recent=<id>·?share-error=. 그 링크를 손으로 고치거나
 * 잘리거나 느린·끊긴 네트워크로 받아도
 * (가) 이상한 값은 알아듣는 글로 남거나 그 칸만 버린다 — 영어 원문 오류·엉뚱한 보기 없음(보기 링크 숫자 칸이 비면 0이 아니라 버림),
 * (나) ?open= 받기는 진행이 보이고 「취소」가 되며, 못 받으면 까닭 글(받지 못함·DWG/DXF가 아님·빈 파일)이 남는다 — 리다이렉트로 넘어간 주소도 같은 정책,
 * (다) ?recent=가 없는 id면 알아듣는 글과 시작 화면, (라) 한 번 쓰는 인자는 쓴 뒤 지우고 ?open=은 남긴다, (마) 주소 글은 HTML로 풀리지 않는다,
 * (바) 링크로 연 도면은 최근 문서에 줄을 만들지 않는다.
 * 진짜 시작 길(src/editor.ts startEditor — urlinput371 꼴)을 ?open= 주소로 세운다. 알림은 진짜를 감싸 세고, 가짜(fetch·그리기 틀·IndexedDB·시계 등)는
 * 끝에 원래 서술자로, 주소는 '/'로 돌린다. 어긴 것은 목록 전체를 메시지로 낸다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { CHUNK_TEXT, MEMORY_TEXT } from '../../src/app/openerror';
import { OPEN_URL_REFUSALS, crossOriginFailure } from '../../src/app/openurl';
import { handleLaunchQuery } from '../../src/app/pwa-app';
import { RecentStore } from '../../src/app/recent';
import { toast } from '../../src/app/ui/dom';
import { Shell } from '../../src/app/ui/shell';
import { decodeViewLink } from '../../src/app/viewlink';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 여는 길의 미리보기가 쓰는 GL 캔버스만 더한다(urlinput371 꼴)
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
  // 워커 대신 진짜 형식 판별·읽기(io/index readCadFile)로 문서를 돌려준다 — HTML·0바이트는 워커처럼 EngineError(file.unrecognized·file.empty)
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
const frames: FrameRequestCallback[] = [];
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.length; i++) for (const f of frames.splice(0)) f(0);
}
/** 받기는 시험마다 정한다(기본은 망 없음 — Chrome 글) */
const offline = async (): Promise<unknown> => {
  throw new TypeError('Failed to fetch');
};
let respond: (url: string, init?: RequestInit) => Promise<unknown> = offline;
const fetchMock = vi.fn((u: unknown, init?: RequestInit) => respond(String(u), init));
const ok = (bytes: ArrayBuffer) => async () => ({ ok: true, status: 200, arrayBuffer: async () => bytes.slice(0) });

const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();

let app: App;
let shell: Shell;
let print: MockInstance;
const printed = () => print.mock.calls.map((c) => String(c[0]));
const errs = () => print.mock.calls.filter((c) => c[1] === 'err').map((c) => String(c[0]));
const toasts = () => vi.mocked(toast).mock.calls.map((c): [string, unknown] => [String(c[0]), c[1]]);
const parts = () => shell as unknown as { busy: HTMLElement; busyText: HTMLElement; busyBar: HTMLElement };
const busy = () => parts().busy;
/** 진행 상자 안의 보이는 「취소」 단추 */
const stopButton = () => [...busy().querySelectorAll('button')].find((b) => !b.hidden && b.textContent === '취소');
/** 남이 만든 글이 HTML로 풀렸으면 생기는 요소 */
const injected = () => document.querySelectorAll('img[onerror], [onmouseover]').length;
const closeDialogs = () => {
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
};
/** 브라우저 오류 원문(영어) — 화면·명령행 글에 남으면 어김 */
const RAW = /Failed to fetch|NetworkError|Load failed|network error|Invalid URL|allocation failed/;
/** 넘겨진 끝 주소가 다른 사이트 http(평문) — 파일 주소로 열기 규칙(opencad-site-kit/open-url) */
const INSECURE = `파일을 받지 못했습니다: ${OPEN_URL_REFUSALS.insecure}`;
const lost = (host: string) => `파일을 받지 못했습니다: ${host}`;

/** 시작 주소: 남이 보낸 ?open= 링크 */
const START_URL = 'https://files.example/start-413.dxf';
const START = `/?open=${encodeURIComponent(START_URL)}`;
/** 시작 주소의 물음 부분(location.search 꼴) */
const START_SEARCH = START.slice(1);
const start ={ names: [] as string[], search: '' };

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', fetchMock);
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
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
  respond = ok(sample);
  history.replaceState(null, '', START);
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  shell = app.ui as unknown as Shell;
  // 다른 사이트 파일이라 받기 전에 확인 창 — 「열기」를 고른 뒤에 받는다(파일 주소로 열기 — 확인 창 시험은 openurl-share)
  let confirm: HTMLButtonElement | undefined;
  await vi.waitFor(() => {
    confirm = [...document.querySelectorAll<HTMLButtonElement>('.dialog[aria-label="다른 사이트의 파일 열기"] footer button')].find((b) => b.textContent === '열기');
    expect(confirm).toBeTruthy();
  });
  expect(fetchMock.mock.calls.some((c) => String(c[0]) === START_URL), '확인 전에 받지 않는다').toBe(false);
  confirm!.click();
  await vi.waitFor(() => expect(app.docs.length).toBe(1), { timeout: 5000 });
  await settle();
  start.names = app.docs.map((d) => d.name);
  start.search = location.search;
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

/** 화면·명령행에 남은 영어 원문 */
function rawLeft(): string[] {
  return [...printed(), ...toasts().map(([t]) => t), ...[...document.querySelectorAll('.toast-text')].map((e) => e.textContent ?? '')].filter((t) => RAW.test(t));
}

// ---------------------------------------------------------------------------
// 가) 시작 주소의 ?open= — 받아 열고 링크는 남긴다
// ---------------------------------------------------------------------------

describe('가) 시작 주소 ?open= — 받아 연 뒤 링크는 주소에 남는다(새로 고침에 다시 연다)', () => {
  it('남이 보낸 ?open= 링크로 도면을 열고, ?open=은 주소에 그대로', () => {
    expect(start.names).toEqual(['start-413.dxf']);
    expect(start.search).toBe(START_SEARCH);
  });
});

// ---------------------------------------------------------------------------
// 나) 보기 링크 숫자 칸 — 빈 칸은 0이 아니라 버린다
// ---------------------------------------------------------------------------

describe('나) 보기 링크 숫자 칸이 비거나 빈칸이면 그 칸(가운데·크기)을 버린다 — 0으로 읽어 엉뚱한 곳을 맞추지 않는다', () => {
  it('표: 빈 칸·빈칸이 든 링크는 null(기본 보기), 대조: 0은 0', () => {
    const bad: string[] = [];
    for (const h of ['view=c:,5;s:10,10', 'view=c:5,;s:10,10', 'view=c: ,5;s:10,10', 'view=c:1,%20;s:10,10', 'view=c:1,2;s:,10', 'view=c:1,2;s:10,']) {
      const v = decodeViewLink(h);
      if (v) bad.push(`${h} → ${JSON.stringify(v)}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
    expect(decodeViewLink('view=c:0,0;s:10,5')).toEqual({ center: [0, 0], size: [10, 5] });
    expect(decodeViewLink('view=c:-0.5,1e3;s:2,3')).toEqual({ center: [-0.5, 1000], size: [2, 3] });
  });
});

// ---------------------------------------------------------------------------
// 다) ?open= 받지 못한 까닭 — 영어 원문 대신 알아듣는 글
// ---------------------------------------------------------------------------

describe('다) ?open= 받기 실패 — 브라우저 영어 원문 대신 호스트와 있는 안내 글', () => {
  async function open(value: string): Promise<void> {
    await shell.openUrl(value);
    await settle();
  }

  it('망 끊김·CORS(브라우저 셋 글)·몸 받다 끊김·메모리·잘못된 주소 글 — 까닭 줄과 할 일 줄, 원문 0', async () => {
    const bad: string[] = [];
    const cases: { name: string; url: string; make: () => Promise<unknown>; line: string; hint?: string }[] = [
      // 파일 주소로 열기: 다른 사이트가 응답 없이 실패하면(CORS 막힘과 연결 끊김을 가를 수 없다) 그 사이트 이름과 내려받아 직접 열라는 한 줄
      ...['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed'].map((m) => ({
        name: `망 ${m}`,
        url: 'https://files.example/plan.dxf',
        make: async () => {
          throw new TypeError(m);
        },
        line: crossOriginFailure('files.example'),
      })),
      // 같은 사이트의 망 실패는 413차 그대로 — 호스트와 있는 안내 줄
      {
        name: '같은 사이트 망',
        url: '/plan-413.dxf',
        make: async () => {
          throw new TypeError('Failed to fetch');
        },
        line: lost(location.host),
        hint: CHUNK_TEXT,
      },
      {
        name: '몸 받다 끊김',
        url: 'https://files.example/cut.dxf',
        make: async () => {
          const body = new ReadableStream<Uint8Array>({
            start(c) {
              c.enqueue(new Uint8Array(sample.slice(0, 64)));
              c.error(new TypeError('network error'));
            },
          });
          return new Response(body, { status: 200 });
        },
        line: lost('files.example'),
        hint: CHUNK_TEXT,
      },
      {
        name: '메모리',
        url: '/huge-413.dxf',
        make: async () => ({
          ok: true,
          status: 200,
          arrayBuffer: async () => {
            throw new RangeError('Array buffer allocation failed');
          },
        }),
        line: lost(location.host),
        hint: MEMORY_TEXT,
      },
      { name: '잘못된 주소 글', url: 'http://[::1', make: offline, line: `파일을 받지 못했습니다: ${OPEN_URL_REFUSALS.invalid}` },
    ];
    for (const c of cases) {
      print.mockClear();
      vi.mocked(toast).mockClear();
      // 앞 경우의 알림 마디는 걷는다(경우마다 제 글만 센다)
      for (const t of Array.from(document.querySelectorAll('.toast'))) t.remove();
      respond = c.make;
      const n = app.docs.length;
      await open(c.url);
      const lines = printed();
      const e = errs();
      if (JSON.stringify(e) !== JSON.stringify([c.line])) bad.push(`${c.name}: 오류 줄 ${JSON.stringify(e)} ≠ ${JSON.stringify([c.line])}`);
      const next = lines[lines.indexOf(c.line) + 1];
      if (c.hint && next !== c.hint) bad.push(`${c.name}: 다음 줄 ${JSON.stringify(next)} ≠ 할 일 안내`);
      const shown = toasts().filter(([, k]) => k === 'error').map(([t]) => t);
      const want = c.hint ? `${c.line}\n${c.hint}` : c.line;
      if (JSON.stringify(shown) !== JSON.stringify([want])) bad.push(`${c.name}: 오류 알림 ${JSON.stringify(shown)}`);
      for (const r of rawLeft()) bad.push(`${c.name}: 영어 원문 「${r}」`);
      if (app.docs.length !== n) bad.push(`${c.name}: 도면이 열림`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('대조: 404·5xx는 상태 그대로 한 줄, 200인데 HTML·0바이트는 열기 실패 까닭(DWG/DXF가 아님·빈 파일)', async () => {
    const bad: string[] = [];
    for (const status of [404, 503]) {
      print.mockClear();
      respond = async () => ({ ok: false, status });
      await open('https://files.example/gone.dxf');
      if (JSON.stringify(errs()) !== JSON.stringify([`파일을 받지 못했습니다: HTTP ${status}`])) bad.push(`${status}: ${JSON.stringify(errs())}`);
    }
    const html = new TextEncoder().encode('<!doctype html><title>Page not found</title><h1>404</h1>');
    for (const [name, bytes, why] of [
      ['page-413.dxf', html.buffer as ArrayBuffer, '— DXF나 DWG 파일이 아닙니다.'],
      ['empty-413.dxf', new ArrayBuffer(0), '— 빈 파일입니다.'],
    ] as const) {
      print.mockClear();
      respond = ok(bytes);
      const n = app.docs.length;
      await open(`https://files.example/${name}`);
      const e = errs();
      if (!(e.length === 1 && e[0]!.includes(name) && e[0]!.endsWith(why))) bad.push(`${name}: ${JSON.stringify(e)}`);
      if (app.docs.length !== n) bad.push(`${name}: 도면이 열림`);
    }
    for (const r of rawLeft()) bad.push(`영어 원문 「${r}」`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('리다이렉트로 http(평문) 다른 출처에 닿으면 받기 전 주소와 같은 정책으로 거른다, 대조: 다른 사이트에서 https로 넘기면 연다', async () => {
    const bad: string[] = [];
    const moved = (url: string) => async () => ({ ok: true, status: 200, redirected: true, url, arrayBuffer: async () => sample.slice(0) });
    respond = moved('http://plain.example/x.dxf');
    let n = app.docs.length;
    await open('/redirect-413.dxf');
    if (JSON.stringify(errs()) !== JSON.stringify([INSECURE])) bad.push(`같은 출처 → http 다른 출처: 오류 줄 ${JSON.stringify(errs())}`);
    if (app.docs.length !== n) bad.push('같은 출처 → http 다른 출처: 받은 도면을 엶');
    print.mockClear();
    respond = moved('https://cdn.example/shared/x.dxf');
    n = app.docs.length;
    await open('https://files.example/share-413.dxf');
    if (errs().length) bad.push(`https → https: ${JSON.stringify(errs())}`);
    if (app.docs.length !== n + 1) bad.push('https → https: 열지 않음');
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) 받는 동안 — 진행 상자·받은 몫 막대·「취소」
// ---------------------------------------------------------------------------

describe('라) 받는 동안 진행이 보이고 「취소」가 된다', () => {
  it('느린 받기: 진행 상자(이름 여는 중…)와 취소 단추 — 누르면 받기를 멈추고 상자를 닫으며 오류 알림·명령행 오류 없음', async () => {
    const bad: string[] = [];
    let signal: AbortSignal | undefined;
    let release: (() => void) | null = null;
    respond = (_u, init) =>
      new Promise((resolve, reject) => {
        signal = init?.signal ?? undefined;
        signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')));
        release = () => resolve({ ok: false, status: 404 });
      });
    const n = app.docs.length;
    const job = shell.openUrl('https://slow.example/slow-413.dxf');
    await vi.waitFor(() => expect(busy().hidden).toBe(false), { timeout: 1000 }).catch(() => bad.push('받는 동안 진행 상자 없음(화면에 아무것도 없음)'));
    if (!busy().hidden && !(parts().busyText.textContent ?? '').includes('slow-413.dxf')) bad.push(`진행 상자 글 「${parts().busyText.textContent}」`);
    const stop = stopButton();
    if (stop) stop.click();
    else {
      bad.push('「취소」 단추 없음');
      (release as (() => void) | null)?.();
    }
    await job;
    await settle();
    if (stop) {
      if (!signal?.aborted) bad.push('취소해도 받기가 멈추지 않음(signal 없음)');
      if (errs().length) bad.push(`취소 뒤 오류 줄 ${JSON.stringify(errs())}`);
      if (toasts().some(([, k]) => k === 'error')) bad.push('취소 뒤 오류 알림');
    }
    if (app.docs.length !== n) bad.push('도면 수가 바뀜');
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('나눠 오는 몸: 막대가 받은 몫(Content-Length)을 따라가고, 다 받으면 열며 여는 단계에는 취소 단추가 없다', async () => {
    const bad: string[] = [];
    let ctl!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        ctl = c;
      },
    });
    const all = new Uint8Array(sample);
    const half = Math.floor(all.byteLength / 2);
    respond = async () => new Response(body, { status: 200, headers: { 'content-length': String(all.byteLength) } });
    const n = app.docs.length;
    const job = shell.openUrl('https://files.example/stream-413.dxf');
    ctl.enqueue(all.slice(0, half));
    // 461차: 받기는 막대의 앞 몫 0.3(ui/shell.ts URL_SHARE) — 다 받은 뒤 여는 단계가 그 뒤를 잇는다(받기 100% 뒤 3%로 돌아가지 않게)
    const want = `${Math.round((half / all.byteLength) * 0.3 * 100)}%`;
    await vi.waitFor(() => expect(parts().busyBar.style.width).toBe(want), { timeout: 1000 }).catch(() => bad.push(`첫 조각 뒤 막대 「${parts().busyBar.style.width}」(상자 ${busy().hidden ? '숨음' : '보임'}) ≠ ${want}`));
    if (!stopButton()) bad.push('받는 동안 취소 단추 없음');
    ctl.enqueue(all.slice(half));
    ctl.close();
    await job;
    await settle();
    if (app.docs.length !== n + 1 || app.active?.name !== 'stream-413.dxf') bad.push(`다 받은 뒤 열지 않음(${app.active?.name})`);
    if (stopButton()) bad.push('연 뒤에도 취소 단추가 보임');
    if (errs().length) bad.push(`오류 줄 ${JSON.stringify(errs())}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  /** 몸을 조각 n개로 나눠 보내는 응답(content-length는 따로 — 압축 흉내) */
  function chunked(bytes: Uint8Array, n: number, length: number): Response {
    const step = Math.ceil(bytes.byteLength / n);
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < bytes.byteLength; i += step) c.enqueue(bytes.slice(i, i + step));
        c.close();
      },
    });
    return new Response(body, { status: 200, headers: { 'content-length': String(length) } });
  }

  it('리드 검토: 조각 여럿을 받아 넘긴 버퍼가 원본과 같은 바이트(길이·내용)', async () => {
    const all = new Uint8Array(sample);
    respond = async () => chunked(all, 7, all.byteLength);
    const open = vi.spyOn(app, 'openFile');
    await shell.openUrl('https://files.example/bytes-413.dxf');
    await settle();
    const data = open.mock.calls.at(-1)?.[1] as ArrayBuffer | undefined;
    open.mockRestore();
    const got = data ? new Uint8Array(data) : new Uint8Array(0);
    const same = got.byteLength === all.byteLength && got.every((b, i) => b === all[i]);
    expect(same, `받은 ${got.byteLength}바이트 ≠ 원본 ${all.byteLength}바이트`).toBe(true);
    expect(app.active?.name).toBe('bytes-413.dxf');
  });

  it('리드 검토: content-length가 몸보다 작으면(gzip으로 보낸 글 파일 — 압축 크기) 진행 몫이 1을 넘지 않는다', async () => {
    const all = new Uint8Array(sample);
    respond = async () => chunked(all, 5, Math.floor(all.byteLength / 3));
    const busySpy = vi.spyOn(shell, 'setBusy');
    await shell.openUrl('https://files.example/gzip-413.dxf');
    await settle();
    const over = busySpy.mock.calls.filter(([t, f]) => typeof t === 'string' && t.includes('gzip-413.dxf') && (f ?? 0) > 1).map(([, f]) => f);
    busySpy.mockRestore();
    expect(over, `1을 넘은 진행 몫 ${JSON.stringify(over)}`).toEqual([]);
    expect(app.active?.name).toBe('gzip-413.dxf');
  });
});

// ---------------------------------------------------------------------------
// 마) ?recent= — 없는 id·연결 프로그램 큐·같은 id 두 번
// ---------------------------------------------------------------------------

describe('마) ?recent=·?share-error= — 알아듣는 글, 한 번 쓰고 지움, 큐의 다른 주소는 이 창 주소를 건드리지 않음', () => {
  it('없는 id + share-error: 알림 둘, 시작 길 주소에서 둘만 지우고 ?open=·해시는 그대로, 새로 고침처럼 다시 불러도 또 열지 않는다', async () => {
    const tail = '#view=c:1,2;s:3,4';
    history.replaceState(null, '', `/?open=${encodeURIComponent(START_URL)}&recent=gone-413&share-error=too-big${tail}`);
    await handleLaunchQuery(shell);
    await settle();
    expect(location.search).toBe(START_SEARCH);
    expect(location.hash).toBe(tail);
    const t = toasts().map(([x]) => x);
    expect(t).toContain('저장해 둔 파일을 찾지 못해 목록에서 지웠습니다.');
    expect(t).toContain('공유한 파일이 60MB보다 커서 받지 못했습니다. 파일 열기로 여십시오.');
    vi.mocked(toast).mockClear();
    await handleLaunchQuery(shell);
    await settle();
    expect(toasts()).toEqual([]);
    history.replaceState(null, '', '/');
  });

  it('연결 프로그램 큐로 온 다른 주소(?recent=)는 그 도면을 열고 이 창 주소는 그대로, 같은 id가 겹쳐 와도 탭 하나', async () => {
    history.replaceState(null, '', '/?sample-keep');
    expect(await shell.recent.add('shared-413.dxf', sample.slice(0))).toBe(true);
    const id = `shared-413.dxf:${sample.byteLength}`;
    const n = app.docs.length;
    const url = `${location.origin}/?recent=${encodeURIComponent(id)}`;
    await Promise.all([handleLaunchQuery(shell, url), handleLaunchQuery(shell, url)]);
    await settle();
    expect(location.search).toBe('?sample-keep');
    expect(app.docs.length).toBe(n + 1);
    expect(app.active?.name).toBe('shared-413.dxf');
    history.replaceState(null, '', '/');
  });
});

// ---------------------------------------------------------------------------
// 바) 링크로 연 도면과 최근 문서
// ---------------------------------------------------------------------------

describe('바) 링크로 연 도면은 최근 문서에 줄을 만들지 않는다 — 같은 링크를 두 번 열어도', () => {
  it('같은 ?open= 링크 두 번 — 최근 문서 목록에 그 이름 0줄', async () => {
    respond = ok(sample);
    await shell.openUrl('https://files.example/twice-413.dxf');
    await shell.openUrl('https://files.example/twice-413.dxf');
    await settle();
    const rows = (await new RecentStore().list()).filter((e) => e.name === 'twice-413.dxf' || e.name === 'start-413.dxf');
    expect(rows).toEqual([]);
  });
});
