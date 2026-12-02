// @vitest-environment jsdom
/**
 * 406차: 테마(밝음·어두움·고대비)가 열린 채 바뀔 때 견딤 감사(NC 283차와 같은 새 주제). 표는 docs/CHANGELOG.md 406차 절.
 * 사용자는 앱을 연 채 제목 막대 단추·앱 메뉴·COLORTHEME·옵션으로 화면 테마를 바꾸거나 다른 탭에서 바꾼다(storage — 396차가 따라감).
 * 운영 체제 어두움 자동 바뀜(prefers-color-scheme)·고대비(forced-colors·prefers-contrast)는 앱이 보지 않는다 — 고른 테마 그대로(CSS 질의만).
 * 가·나) 캔버스 화소로 그린 블록 미리보기(INSERT 상자·디자인센터 아래 미리보기·블록 팔레트 썸네일)는 테마가 이 탭·다른 탭에서 바뀐 뒤에도
 *     선과 CSS 바탕의 대비가 3 이상(WCAG 1.4.11). 전에는 그릴 때 읽은 --text로 그려 밝은 테마의 INSERT 미리보기(바탕 --canvas-model)가 늘 안 보이고,
 *     열린 디자인센터·블록 팔레트는 테마가 바뀌면 바탕(--bg-input)만 바뀌어 선이 안 보였다(406차가 고침 — 미리보기 바탕은 도면 바탕, 선은 밝은 고정 색).
 * 다·마) 운영 체제 테마·고대비 바뀜(가짜 matchMedia change)은 고른 테마·제목 막대 단추·상태 막대 켜짐 표시(aria-pressed)를 바꾸지 않는다.
 * 마) 앱 메뉴 「밝은/어두운 테마로 바꾸기」는 연 채 다른 탭이 테마를 바꿔도 글이 말하는 테마로(406차가 고침 — 전에는 지금 값을 뒤집어 글과 반대).
 * 라) 테마 바뀜 한 번은 저장소 쓰기 하나·덧그림 요청 하나·장면 다시 짓기 0, 다른 탭의 바뀜은 이 탭 저장소 쓰기 0. 도면 탭(과 디자인센터·블록 팔레트)을
 *     세 번 열고 닫아도 테마 듣개(storage·opencad:colortheme·matchMedia change)가 늘지 않는다.
 * 어긴 것은 시험마다 모아 한 번에 낸다. 진짜 시작 길(src/editor.ts startEditor), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음).
 * 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { colorTheme, THEME_EVENT } from '../../src/app/theme';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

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
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  class OpenEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: OpenEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 테마 토큰(styles.css — 밝은 테마는 :root 위에 덮는다, 도면 영역 --canvas-*는 그대로)
// ---------------------------------------------------------------------------

const CSS = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8');
function tokens(sel: string): Record<string, string> {
  const at = CSS.indexOf(`\n${sel} {`);
  if (at < 0) throw new Error(`styles.css에 ${sel} 덩이 없음`);
  const body = CSS.slice(CSS.indexOf('{', at) + 1, CSS.indexOf('}', at));
  const t: Record<string, string> = {};
  for (const m of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) t[m[1]!] = m[2]!.trim();
  return t;
}
const DARK = tokens(':root');
const LIGHT_ONLY = tokens(":root[data-theme='light']");
const TOK = { dark: DARK, light: { ...DARK, ...LIGHT_ONLY } };
const theme = (): 'dark' | 'light' => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

function resolve(v: string): string {
  for (let i = 0; i < 5 && v.includes('var('); i++) v = v.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g, (_m, n: string, fb?: string) => TOK[theme()][n] ?? fb?.trim() ?? '');
  return v.trim();
}
function rgb(c: string): number[] | null {
  const s = c.trim().toLowerCase();
  const short = /^#([0-9a-f]{3})$/.exec(s);
  if (short) return [...short[1]!].map((x) => parseInt(x + x, 16));
  const long = /^#([0-9a-f]{6})/.exec(s);
  if (long) return [0, 2, 4].map((i) => parseInt(long[1]!.slice(i, i + 2), 16));
  const fn = /^rgba?\(([^)]+)\)/.exec(s);
  if (fn) return fn[1]!.split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number);
  return null;
}
function lum(c: number[]): number {
  const [r, g, b] = c.map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const x = rgb(a);
  const y = rgb(b);
  if (!x || !y) return NaN;
  const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p);
  return (hi! + 0.05) / (lo! + 0.05);
}
/** 캔버스 CSS 바탕: 문서의 style 글(앱 모듈이 넣은 규칙)에서 이 캔버스에 맞는 마지막 background 선언, 인라인 style이 있으면 그것 — 그 테마 토큰으로 푼 값 */
function cssBackground(cv: HTMLCanvasElement): string | null {
  let bg: string | null = null;
  for (const s of document.querySelectorAll('style')) {
    for (const m of (s.textContent ?? '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const d = /(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/.exec(m[2]!);
      if (!d) continue;
      const hit = m[1]!.split(',').some((sel) => {
        try {
          return !!sel.trim() && cv.matches(sel.trim());
        } catch {
          return false;
        }
      });
      if (hit) bg = d[1]!;
    }
  }
  const inline = /background(?:-color)?\s*:\s*([^;]+)/.exec(cv.getAttribute('style') ?? '');
  if (inline) bg = inline[1]!;
  return bg ? resolve(bg) : null;
}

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

/** 미리보기 캔버스에만 가짜 2D — 마지막으로 그린 선·글 색을 적는다(다른 캔버스는 지금처럼 null) */
const PREVIEW = '.mgr-prev, .dc-item > canvas, .dc-bottom > canvas, .bp-item > canvas';
const ink = new WeakMap<HTMLCanvasElement, string>();
function fakeContext(cv: HTMLCanvasElement): CanvasRenderingContext2D {
  const props: Record<string, unknown> = {};
  return new Proxy({} as CanvasRenderingContext2D, {
    get: (_t, k) => {
      if (k === 'canvas') return cv;
      if (typeof k === 'symbol' || k === 'then') return undefined;
      if (k in props) return props[k];
      if (k === 'measureText') return () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
      return () => undefined;
    },
    set: (_t, k, v) => {
      props[String(k)] = v;
      if (k === 'strokeStyle' || k === 'fillStyle') ink.set(cv, String(v));
      return true;
    },
  });
}

/** 가짜 matchMedia: 질의마다 matches와 change 듣개를 들고, 시험이 바뀜을 보낸다 */
const media = new Map<string, { matches: boolean; fns: Set<(e: unknown) => void> }>();
const mq = { adds: 0, removes: 0 };
function entry(q: string): { matches: boolean; fns: Set<(e: unknown) => void> } {
  let e = media.get(q);
  if (!e) media.set(q, (e = { matches: false, fns: new Set() }));
  return e;
}
function fakeMatchMedia(q: string): object {
  const e = entry(q);
  const add = (f: (e: unknown) => void) => {
    mq.adds++;
    e.fns.add(f);
  };
  const remove = (f: (e: unknown) => void) => {
    mq.removes++;
    e.fns.delete(f);
  };
  return {
    media: q,
    onchange: null,
    get matches() {
      return e.matches;
    },
    addEventListener: (t: string, f: (e: unknown) => void) => t === 'change' && add(f),
    removeEventListener: (t: string, f: (e: unknown) => void) => t === 'change' && remove(f),
    addListener: add,
    removeListener: remove,
  };
}
function flipMedia(q: string, matches: boolean): void {
  const e = entry(q);
  e.matches = matches;
  for (const f of [...e.fns]) f({ matches, media: q });
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const PREF = 'opencad.colortheme';
const shown = () => (theme() === 'light' ? 1 : 0);
const name = (v: number) => (v ? '밝게' : '어둡게');
const themeBtn = () => document.querySelector<HTMLButtonElement>('.theme-btn');
const overlays = () => (app.view as unknown as { overlayRequests: number }).overlayRequests;
const statusPressed = () =>
  [...document.querySelectorAll<HTMLElement>('.statusbar [aria-pressed]')].map((b) => `${b.getAttribute('aria-label') ?? b.textContent}=${b.getAttribute('aria-pressed')}`).join(' ');

/** 다른 탭이 테마를 바꿈: 저장소 값을 쓰고 storage 사건(다른 탭의 쓰기만 온다) */
function otherTab(v: number): void {
  const oldValue = localStorage.getItem(PREF);
  localStorage.setItem(PREF, String(v));
  window.dispatchEvent(new StorageEvent('storage', { key: PREF, oldValue, newValue: String(v), storageArea: localStorage, url: location.href }));
}
async function setTheme(v: number): Promise<void> {
  if (shown() !== v) themeBtn()?.click();
  await quiet();
  expect(shown(), `시험 전제: 테마 ${name(v)}`).toBe(v);
}
async function openDoc(file: string): Promise<DocState> {
  const st = await app.openFile(file, sample.slice(0), 'sample');
  expect(st, file).toBeTruthy();
  await quiet();
  return st!;
}
async function openPreviews(): Promise<void> {
  void app.run('ADCENTER');
  await quiet();
  void app.run('BLOCKSPALETTE');
  await quiet();
  void app.run('INSERT');
  await quiet();
}
async function closePreviews(): Promise<void> {
  for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  app.cancel(true);
  await quiet();
  void app.run('ADCCLOSE');
  await quiet();
  void app.run('BLOCKSPALETTECLOSE');
  await quiet();
}
/** 열린 미리보기마다 마지막에 그린 선 색과 지금 테마의 CSS 바탕 대비(3 밑이면 안 보임) */
function checkPreviews(when: string, fails: string[]): void {
  const list: [string, HTMLCanvasElement | null][] = [
    ['INSERT 상자 미리보기', document.querySelector<HTMLCanvasElement>('canvas.mgr-prev')],
    ['디자인센터 아래 미리보기', document.querySelector<HTMLCanvasElement>('.dc-bottom > canvas')],
    ['블록 팔레트 썸네일', document.querySelector<HTMLCanvasElement>('.bp-item > canvas')],
  ];
  for (const [what, cv] of list) {
    if (!cv) {
      fails.push(`${when}: ${what}가 없음(시험 전제)`);
      continue;
    }
    const line = ink.get(cv);
    const bg = cssBackground(cv);
    if (!line || !bg) {
      fails.push(`${when}: ${what} 선 ${line ?? '그리지 않음'} · 바탕 ${bg ?? '규칙 없음'}(시험 전제)`);
      continue;
    }
    const c = contrast(line, bg);
    if (!(c >= 3)) fails.push(`${when}(${name(shown())}): ${what} 선 ${line} · 바탕 ${bg} 대비 ${c.toFixed(2)} — 3 밑(안 보임)`);
  }
}

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/designcenter'), import('../../src/app/blkcmds-palette'), import('../../src/app/blockinsert')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', function (this: HTMLCanvasElement, kind: string) {
    return kind === '2d' && this.matches(PREVIEW) ? fakeContext(this) : null;
  });
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', fakeMatchMedia);
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  // 앱이 그릴 때 읽는 테마 토큰(getComputedStyle(body·문서 뿌리).getPropertyValue('--text') 등 — jsdom은 사용자 정의 속성을 물려주지 않아 둘 모두에)
  const decl = (t: Record<string, string>) => Object.entries(t).map(([k, v]) => `${k}:${v}`).join(';');
  const tok = document.head.appendChild(document.createElement('style'));
  tok.id = 'theme406-tokens';
  tok.textContent = `:root,body{${decl(DARK)}} :root[data-theme="light"],:root[data-theme="light"] body{${decl(LIGHT_ONLY)}}`;
  undo.push(() => tok.remove());
  localStorage.removeItem(PREF);
  delete document.documentElement.dataset.theme;
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  await openDoc('theme406.dxf');
});

afterAll(async () => {
  if (app) {
    await closePreviews();
    app.cancel(true);
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
  localStorage.removeItem(PREF);
  delete document.documentElement.dataset.theme;
  media.clear();
});

// ---------------------------------------------------------------------------
// 가·나) 열린 미리보기
// ---------------------------------------------------------------------------

describe('가·나) 캔버스로 그린 블록 미리보기는 테마가 바뀐 뒤에도 보인다', () => {
  it('INSERT 상자·디자인센터·블록 팔레트를 연 채 이 탭·다른 탭에서 테마를 바꿔도, 밝은 테마에서 열어도 선과 바탕 대비가 3 이상', async () => {
    const fails: string[] = [];
    await setTheme(0);
    await openPreviews();
    checkPreviews('어두운 테마에서 열고', fails);
    themeBtn()?.click();
    await quiet();
    if (shown() !== 1) fails.push('시험 전제: 제목 막대 단추로 밝게 바뀌지 않음');
    checkPreviews('연 채 제목 막대 단추로 바꾼 뒤', fails);
    otherTab(0);
    await quiet();
    if (shown() !== 0) fails.push('시험 전제: 다른 탭이 어둡게 바꾼 것을 따르지 않음');
    checkPreviews('연 채 다른 탭이 바꾼 뒤', fails);
    await closePreviews();
    await setTheme(1);
    await openPreviews();
    checkPreviews('밝은 테마에서 열고', fails);
    otherTab(0);
    await quiet();
    checkPreviews('밝게 연 채 다른 탭이 어둡게 바꾼 뒤', fails);
    await closePreviews();
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) 고른 테마와 바뀜
// ---------------------------------------------------------------------------

describe('마) 고른 테마가 바뀜 도중 뒤집히지 않는다', () => {
  it('앱 메뉴 「밝은/어두운 테마로 바꾸기」는 연 채 다른 탭이 먼저 그 테마로 바꿔도 글이 말하는 테마로', async () => {
    const fails: string[] = [];
    for (const start of [0, 1]) {
      await setTheme(start);
      const want = 1 - start;
      const label = want ? '밝은 테마로 바꾸기' : '어두운 테마로 바꾸기';
      document.querySelector<HTMLButtonElement>('.app-button')!.click();
      await quiet();
      const item = [...document.querySelectorAll<HTMLButtonElement>('.menu [role="menuitem"]')].find((b) => (b.textContent ?? '').includes(label));
      if (!item) {
        fails.push(`${name(start)} 연 앱 메뉴에 「${label}」 없음(시험 전제)`);
        continue;
      }
      otherTab(want);
      await quiet();
      item.click();
      await quiet();
      if (shown() !== want) fails.push(`「${label}」(연 채 다른 탭이 이미 ${name(want)}): 화면 ${name(shown())} — 글과 반대로 뒤집힘`);
      if (localStorage.getItem(PREF) !== String(want)) fails.push(`「${label}」 뒤 저장 값 ${localStorage.getItem(PREF)} — ${want}이어야`);
      const btn = shown() ? '어두운 테마로 바꾸기' : '밝은 테마로 바꾸기';
      if (themeBtn()?.getAttribute('aria-label') !== btn) fails.push(`「${label}」 뒤 제목 막대 단추 글 「${themeBtn()?.getAttribute('aria-label')}」이 화면(${name(shown())})과 맞지 않음`);
      document.querySelector('.menu')?.remove();
    }
    expect(fails).toEqual([]);
  });

  it('다·마) 운영 체제 어두움·밝음·고대비 바뀜은 고른 테마·제목 막대 단추·상태 막대 켜짐 표시를 바꾸지 않는다', async () => {
    const fails: string[] = [];
    const queries = ['(prefers-color-scheme: dark)', '(prefers-color-scheme: light)', '(forced-colors: active)', '(prefers-contrast: more)'];
    for (const start of [0, 1]) {
      await setTheme(start);
      const label0 = themeBtn()?.getAttribute('aria-label');
      const pressed0 = statusPressed();
      for (const q of queries) {
        flipMedia(q, true);
        await quiet();
        if (shown() !== start || colorTheme() !== start) fails.push(`${name(start)} 고른 채 ${q} 켜짐: 화면 ${name(shown())}·COLORTHEME ${colorTheme()} — 고른 테마를 덮음`);
        if (themeBtn()?.getAttribute('aria-label') !== label0) fails.push(`${q} 켜짐 뒤 제목 막대 단추 글 「${themeBtn()?.getAttribute('aria-label')}」(전 「${label0}」)`);
        if (statusPressed() !== pressed0) fails.push(`${q} 켜짐 뒤 상태 막대 켜짐 표시가 바뀜: ${statusPressed()} (전 ${pressed0})`);
        flipMedia(q, false);
        await quiet();
      }
    }
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) 무거운 일·듣개
// ---------------------------------------------------------------------------

describe('라) 테마 바뀜은 가볍고 듣개가 쌓이지 않는다', () => {
  it('이 탭 바뀜 한 번: 저장소 쓰기 하나·덧그림 요청 하나·장면 다시 짓기 0·테마 사건 하나, 다른 탭 바뀜: 이 탭 저장소 쓰기 0', async () => {
    const fails: string[] = [];
    await setTheme(0);
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const scenes = vi.mocked(DocState.prototype.addScene);
    const s0 = scenes.mock.calls.length;
    const o0 = overlays();
    let events = 0;
    const onTheme = () => void events++;
    window.addEventListener(THEME_EVENT, onTheme);
    themeBtn()?.click();
    await quiet();
    const keys = set.mock.calls.map((c) => String(c[0]));
    if (keys.length !== 1 || keys[0] !== PREF) fails.push(`제목 막대 단추 한 번: 저장소 쓰기 ${keys.length}번(${keys.join(', ')})`);
    if (overlays() - o0 > 1) fails.push(`제목 막대 단추 한 번: 덧그림 요청 ${overlays() - o0}번`);
    if (scenes.mock.calls.length !== s0) fails.push(`제목 막대 단추 한 번: 장면 다시 짓기 ${scenes.mock.calls.length - s0}번`);
    if (events !== 1) fails.push(`제목 막대 단추 한 번: 테마 사건 ${events}번`);
    // 다른 탭: 그 탭의 쓰기 뒤에 세기 시작
    const oldValue = localStorage.getItem(PREF);
    localStorage.setItem(PREF, '0');
    set.mockClear();
    events = 0;
    window.dispatchEvent(new StorageEvent('storage', { key: PREF, oldValue, newValue: '0', storageArea: localStorage, url: location.href }));
    await quiet();
    if (shown() !== 0) fails.push('다른 탭 바뀜을 따르지 않음(시험 전제)');
    if (set.mock.calls.length) fails.push(`다른 탭 바뀜: 이 탭 저장소 쓰기 ${set.mock.calls.length}번(${set.mock.calls.map((c) => c[0]).join(', ')}) — 다른 탭 값을 덮을 수 있음`);
    if (scenes.mock.calls.length !== s0) fails.push(`다른 탭 바뀜: 장면 다시 짓기 ${scenes.mock.calls.length - s0}번`);
    if (events > 1) fails.push(`다른 탭 바뀜: 테마 사건 ${events}번`);
    window.removeEventListener(THEME_EVENT, onTheme);
    set.mockRestore();
    expect(fails).toEqual([]);
  });

  it('도면 탭을 세 번 열고 닫아도(디자인센터·블록 팔레트도) storage·테마 사건·matchMedia change 듣개가 늘지 않는다', async () => {
    const fails: string[] = [];
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const m0 = mq.adds - mq.removes;
    for (const n of [1, 2, 3]) {
      const st = await openDoc(`theme406-${n}.dxf`);
      void app.run('ADCENTER');
      await quiet();
      void app.run('BLOCKSPALETTE');
      await quiet();
      void app.run('ADCCLOSE');
      await quiet();
      void app.run('BLOCKSPALETTECLOSE');
      await quiet();
      await app.close(st, true);
      await quiet();
    }
    const net = (type: string) => add.mock.calls.filter((c) => c[0] === type).length - remove.mock.calls.filter((c) => c[0] === type).length;
    for (const type of ['storage', THEME_EVENT]) if (net(type) > 0) fails.push(`도면 탭 세 번 열고 닫기 뒤 window ${type} 듣개 ${net(type)}개 늘어남`);
    if (mq.adds - mq.removes > m0) fails.push(`도면 탭 세 번 열고 닫기 뒤 matchMedia change 듣개 ${mq.adds - mq.removes - m0}개 늘어남`);
    add.mockRestore();
    remove.mockRestore();
    expect(fails).toEqual([]);
  });

  it('잡히지 않은 예외·약속 거부가 없다', () => {
    expect(unhandled).toEqual([]);
  });
});
