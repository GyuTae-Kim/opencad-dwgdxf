// @vitest-environment jsdom
/**
 * 388차: 브라우저 인쇄 견딤 감사(STEP 275·NC 262·SKP 278차와 같은 주제). 표는 docs/CHANGELOG.md 388차 절.
 * DWG는 앱 PLOT 인쇄(src/app/plot.ts printPages — 쪽을 SVG 그림으로 #mgr-print에 놓고 그 동안만 @media print 스타일을 붙여 window.print())가 있고
 * Ctrl+P는 AutoCAD처럼 PLOT 상자를 연다(384차 keys.ts onceKey). 브라우저 메뉴(파일 → 인쇄)·휴대폰 공유 → 인쇄로 바로 찍으면 styles.css에 인쇄 규칙이
 * 하나도 없어 화면이 그대로 찍혔다. jsdom은 인쇄·배치를 하지 않으니 판정은 CSS 글(인쇄 덩이)과 실제 앱 DOM(선택자 맞춤)·사건으로 한다.
 * 가) 도면 위에 뜬 판(명령행·팔레트 — 인쇄 폭 760px 미만에서는 아래쪽 시트·진행 막·휴대폰 측정 띠·도면 칸 안 판·덧그림 캔버스의 커서·그립·고르기·동적 입력)과
 *     body에 붙는 판(알림·메뉴·대화 상자·리본 펼침·디자인센터·블록 팔레트·글 편집기·site-kit 언어 메뉴)·겹친 리본은 인쇄에서 숨는다.
 *     도면 그림(GL 캔버스)·PLOT 인쇄 영역·화면 행(제목·리본·탭·상태 막대 — 도면만 찍을지는 모양 결정이라 그대로)은 남는다.
 * 나) 브라우저는 바탕을 기본으로 찍지 않는다 — 어두운 테마 글 변수와 밝은 글을 박은 칸이 흰 종이에서 읽힌다(바탕을 찍도록 고른 인쇄도 바탕을 지워 같게).
 * 다) 도면 캔버스는 인쇄 상자 비가 화면과 달라도 늘어나지 않는다(object-fit). 몸통 높이는 풀지 않는다(풀면 작업 영역 행·캔버스가 0).
 *     PLOT 인쇄 덩이는 html·body 높이·넘침을 풀어 여러 쪽이 첫 쪽에서 잘리지 않고, 새 인쇄 덩이는 PLOT 인쇄 영역을 숨기지 않는다.
 * 라) afterprint가 오지 않는 길(휴대폰 — 60초 대체)에서 다시 PLOT 인쇄해도 인쇄 영역·스타일은 하나, 인쇄 창을 닫으면(취소 포함 — afterprint)
 *     듣개·대체 시계까지 걷힌다.
 * 마) 인쇄 미리보기가 창 폭을 쪽 폭으로 바꿔 보내는 resize(인쇄 매체 동안)에 끌어 둔 디자인센터·블록 팔레트·열린 메뉴 자리를 옮기지 않는다.
 *     인쇄가 아닌 창 줄이기는 그대로 창 안으로 들인다(375차). 브라우저 인쇄 사건(beforeprint·afterprint)만으로는 아무것도 바뀌지 않는다.
 * 진짜 시작 길(src/editor.ts startEditor — exportfail370 꼴), 가짜 화면·글꼴·엔진. 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 * 파일 끝에 앱이 건 시계(setTimeout·setInterval)를 모두 비운다(공용 규칙 18번). 셈 밖: 코어(엔진 워커·그리기), site-kit 안.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { closeMenu, showMenu } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { createFakeIndexedDB } from '../app/fake-idb';
import { settle } from '../polish/real-app';
import { withoutComments } from '../srctext';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 여는 길의 미리보기와 플롯이 쓰는 GL 캔버스만 더한다(exportfail370 꼴)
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
  // 워커 대신 DXF 읽기로 문서를 돌려준다(exportfail370 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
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
// 대화 상자·메뉴는 진짜, 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));
// 모형 플롯 쪽은 장면으로 그린다 — 가짜 엔진은 장면이 없으니 빈 쪽(용지만)을 돌려준다(exportfail370 꼴 — 쪽 그림 SVG·주소는 진짜 길)
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), modelPage: () => ({ width: 420, height: 297, layers: [], background: 0xffffff, lwScale: 1 }) }));

// ---------------------------------------------------------------------------
// CSS 글 읽기(forcedcolors385 꼴)
// ---------------------------------------------------------------------------

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(join(ROOT, dir))) {
    const p = `${dir}/${n}`;
    if (statSync(join(ROOT, p)).isDirectory()) walk(p, out);
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

interface Rule {
  file: string;
  sel: string;
  media: string;
  decls: Map<string, string>;
}
/** 맨 위(괄호·대괄호 밖)에서만 가른다 */
function splitTop(s: string, sep: (ch: string) => boolean): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && sep(ch)) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function declsOf(body: string): Map<string, string> {
  const decls = new Map<string, string>();
  for (const d of body.split(';')) {
    const i = d.indexOf(':');
    if (i > 0) decls.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
  }
  return decls;
}
function parseCss(file: string, src: string): Rule[] {
  const css = src.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Rule[] = [];
  const stack: string[] = [];
  let buf = '';
  for (const ch of css) {
    if (ch === '{') {
      stack.push(buf.trim().replace(/\s+/g, ' '));
      buf = '';
    } else if (ch === '}') {
      const head = stack.pop() ?? '';
      if (!head.startsWith('@')) {
        const media = stack.filter((s) => s.startsWith('@')).join(' ');
        const decls = declsOf(buf);
        for (const sel of splitTop(head, (c) => c === ',')) out.push({ file, sel, media, decls });
      }
      buf = '';
    } else buf += ch;
  }
  return out;
}
/** .ts 안 CSS의 머리가 CSS 선택자 꼴인가(코드 줄의 중괄호는 뺀다 — forcedcolors385 꼴) */
const SEL_OK = /^(?:[\w\s.#>+~*,=\-[\]"']|::?[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?)+$/;
function tsRules(): Rule[] {
  const out: Rule[] = [];
  for (const file of walk('src')) {
    const t = withoutComments(read(file));
    for (const m of t.matchAll(/([^{};`]+)\{([^{}`]*)\}/g)) {
      const head = m[1]!.trim().replace(/\s+/g, ' ');
      if (!head || !SEL_OK.test(head)) continue;
      const decls = declsOf(m[2]!);
      if (!decls.size || [...decls.keys()].some((k) => !/^-?[a-z][a-z-]*$/.test(k))) continue;
      for (const sel of splitTop(head, (c) => c === ',')) out.push({ file, sel, media: '', decls });
    }
  }
  return out;
}

const CSS = read('src/styles.css');
const RULES = parseCss('src/styles.css', CSS);
const PRINT = RULES.filter((r) => r.media === '@media print');
/** 인쇄에서 숨기는 선택자(display: none !important) */
const HIDE = PRINT.filter((r) => /^none\s*!important$/.test(r.decls.get('display') ?? '')).map((r) => r.sel);
/** 그 칸이나 조상이 인쇄에서 숨는가 */
const hiddenInPrint = (el: Element): string | null => HIDE.find((s) => el.closest(s)) ?? null;

/** :root 변수(보통 화면 위에 인쇄 덩이를 덮는다) */
function rootVars(rules: Rule[]): Record<string, string> {
  const t: Record<string, string> = {};
  for (const r of rules) if (r.sel === ':root') for (const [k, v] of r.decls) if (k.startsWith('--')) t[k] = v;
  return t;
}
const PRINT_VARS = { ...rootVars(RULES.filter((r) => !r.media)), ...rootVars(PRINT) };
const resolve = (v: string): string => {
  let s = v;
  for (let i = 0; i < 5 && s.includes('var('); i++) s = s.replace(/var\((--[\w-]+)(?:,[^)]*)?\)/g, (_m, n: string) => PRINT_VARS[n] ?? '');
  return s.replace(/\s*!important$/, '').trim();
};
function rgbOf(v: string): [number, number, number] | null {
  const s = v.trim().replace(/\s*!important$/, '');
  const hex = /^#([0-9a-fA-F]{3,8})$/.exec(s);
  if (hex) {
    let x = hex[1]!;
    if (x.length <= 4) x = [...x.slice(0, 3)].map((c) => c + c).join('');
    return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)) as [number, number, number];
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return s === 'white' ? [255, 255, 255] : null;
}
const lum = (c: [number, number, number]): number => {
  const f = (v: number) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
/** 흰 종이 위 대비 */
const onWhite = (c: [number, number, number]): number => 1.05 / (lum(c) + 0.05);

/** 밝은 테마 앞 조각을 뗀 선택자(인쇄 덩이의 `:root .x`는 `.x`를 덮는다) */
const bare = (s: string) => s.replace(/^(?::root)?(?:\[data-theme=['"]light['"]\])?\s+/, '');
/** 보통 화면 규칙(인쇄·강제 색 덩이 밖) 가운데 흰 종이에서 3:1이 안 되는 글 색을 박은 것 — styles.css + .ts 창 CSS */
const LIGHT_TEXT = [...RULES.filter((r) => r.media !== '@media print' && !r.media.includes('forced-colors')), ...tsRules()].flatMap((r) => {
  const v = r.decls.get('color');
  const c = v ? rgbOf(v) : null;
  return c && onWhite(c) < 3 ? [{ ...r, value: v!, ratio: onWhite(c) }] : [];
});
/** 밝은 글을 박은 칸이 드는 판(선택자 앞 조각 → 그 판). 그 판이 인쇄에서 숨으면 글 색은 셈 밖 */
const PANEL: [RegExp, string][] = [
  [/^\.(cmd-|cmdline)/, '.cmdline'],
  [/^\.toast/, '.toast-wrap'],
  [/^\.menu /, '.menu'],
  [/^\.chip\.warn/, '.palette'],
  [/^\.mv-/, '.mview-card'],
  [/^\.re-bar/, '.re-bar'],
  [/^\.cmp-/, '.cmp-pop'],
  [/^\.dc-/, '.dc-panel'],
  [/^\.bp-/, '.bp-panel'],
  [/^\.te-/, '.te-wrap'],
  [/^\.(form-error|polar-add-item|mgr-list|u2-|ltx-|as-item|lf-|re-tree)/, '.dialog-back'],
];
/** 셈 밖 — 앱이 뜨기 전 정적 소개(index.html — 앱이 시작 화면으로 바꾼다) */
const OUT = new Set(['.site-intro.boot-start a']);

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

/** 앱이 건 시계(공용 규칙 18번 — 파일 끝에 모두 비운다)와 60초 대체 시계 셈 */
const timeouts = new Map<unknown, number>();
const cleared = new Set<unknown>();
const intervals: unknown[] = [];
const live60 = () => [...timeouts].filter(([id, ms]) => ms === 60_000 && !cleared.has(id)).length;

/** 살아 있는 afterprint 듣개(once는 afterPrint()가 보낼 때 빠진다) */
const printListeners = new Map<unknown, boolean>();
function watchPrintListeners(): void {
  const t: EventTarget = window;
  const add = t.addEventListener;
  const remove = t.removeEventListener;
  patch(window, 'addEventListener', function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | AddEventListenerOptions) {
    add.call(this, type, fn, o);
    if (type === 'afterprint' && fn) printListeners.set(fn, typeof o === 'object' && !!o.once);
  });
  patch(window, 'removeEventListener', function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | EventListenerOptions) {
    remove.call(this, type, fn, o);
    if (type === 'afterprint' && fn) printListeners.delete(fn);
  });
}
/** 인쇄 창이 닫힘(인쇄·취소 모두 — 브라우저가 afterprint를 보낸다) */
function afterPrint(): void {
  window.dispatchEvent(new Event('afterprint'));
  for (const [fn, once] of [...printListeners]) if (once) printListeners.delete(fn);
}

/** 인쇄 매체인가(matchMedia('print') — 인쇄 미리보기가 쪽을 짜는 동안) */
let printMedia = false;
function setWindow(w: number, hgt: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: hgt });
}

const made: string[] = [];
const revoked = new Set<string>();
const printFn = vi.fn();
const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const dlg = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => (d.getAttribute('aria-label') ?? '').startsWith(label)) ?? null;
const button = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === label) ?? null;
/** 붙어 있는 PLOT 인쇄 스타일 */
const plotStyles = () => [...document.head.querySelectorAll('style')].filter((s) => (s.textContent ?? '').includes('#mgr-print'));

async function quiet(): Promise<void> {
  await settle();
  await settle();
}

/** 세운 칸(인쇄 숨김 판정용 — 진짜 앱이 같은 자리에 붙이는 판) */
const made_els: Element[] = [];
function put<T extends HTMLElement>(parent: Element, tag: string, cls: string, id?: string): T {
  const el = document.createElement(tag) as T;
  if (cls) el.className = cls;
  if (id) el.id = id;
  parent.append(el);
  made_els.push(el);
  return el;
}

/** PLOT → 프린터 「브라우저 인쇄」 → 확인 → 쪽 그림을 읽고 인쇄 창까지 */
async function plotPrint(): Promise<void> {
  const calls = printFn.mock.calls.length;
  const run = app.run('PLOT');
  await vi.waitFor(() => expect(dlg('플롯'), '플롯 상자').not.toBeNull(), { timeout: 5000 });
  const device = dlg('플롯')!.querySelector<HTMLSelectElement>('select[aria-label="프린터/플로터 이름"]')!;
  device.value = 'print';
  device.dispatchEvent(new Event('change', { bubbles: true }));
  button(dlg('플롯')!, '확인')!.click();
  await vi.waitFor(
    () => {
      for (const img of document.querySelectorAll('#mgr-print img')) img.dispatchEvent(new Event('load'));
      expect(printFn.mock.calls.length, 'window.print').toBeGreaterThan(calls);
    },
    { timeout: 5000 },
  );
  await run;
  await quiet();
}

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  // 시계: 앱이 건 것을 적어 두었다가 파일 끝에 모두 비운다
  const st = globalThis.setTimeout as unknown as (...a: unknown[]) => unknown;
  const ct = globalThis.clearTimeout as unknown as (id: unknown) => void;
  const si = globalThis.setInterval as unknown as (...a: unknown[]) => unknown;
  for (const o of new Set<object>([globalThis, window])) {
    patch(o, 'setTimeout', (f: unknown, ms?: number, ...a: unknown[]) => {
      const id = st(f, ms, ...a);
      timeouts.set(id, ms ?? 0);
      return id;
    });
    patch(o, 'clearTimeout', (id: unknown) => {
      cleared.add(id);
      ct(id);
    });
    patch(o, 'setInterval', (f: unknown, ms?: number) => {
      const id = si(f, ms);
      intervals.push(id);
      return id;
    });
  }
  patch(URL, 'createObjectURL', () => {
    const u = `blob:p/${made.length + 1}`;
    made.push(u);
    return u;
  });
  patch(URL, 'revokeObjectURL', (u: string) => void revoked.add(u));
  patch(window, 'print', printFn);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: printMedia && media.includes('print'), media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', () => 1);
  patch(globalThis, 'cancelAnimationFrame', () => {});
  for (const k of ['innerWidth', 'innerHeight']) {
    const had = Object.getOwnPropertyDescriptor(window, k);
    undo.push(() => (had ? Object.defineProperty(window, k, had) : Reflect.deleteProperty(window, k)));
  }
  setWindow(1600, 900);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  watchPrintListeners();
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  const bytes = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  const st0 = await app.openFile('print-sample.dxf', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, 'sample');
  expect(st0, '견본 도면 열기').toBeTruthy();
  await quiet();
  // 플롯은 장면이 없어도 지금 화면 범위로 쪽을 만든다(가짜 엔진은 그리기를 하지 않는다 — exportfail370 꼴)
  vi.spyOn(app, 'ensureScene').mockResolvedValue(undefined);
});

afterAll(async () => {
  closeMenu();
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  for (const el of made_els) el.remove();
  document.querySelector('#mgr-print')?.remove();
  for (const s of plotStyles()) s.remove();
  document.body.replaceChildren();
  // 공용 규칙 18번: 환경이 닫힌 뒤 앱 시계가 울려 document·window를 찾지 않게 모두 비운다
  for (const id of intervals) clearInterval(id as never);
  for (const id of timeouts.keys()) clearTimeout(id as never);
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

// ---------------------------------------------------------------------------
// 가) 도면을 가리는 판은 숨고, 도면 그림·PLOT 인쇄 영역·화면 행은 남는다
// ---------------------------------------------------------------------------

describe('가) 브라우저 인쇄에서 도면 위·body에 뜬 판은 숨는다', () => {
  it('인쇄 덩이의 숨김 규칙이 실제 앱의 덮개(명령행·팔레트 시트·진행 막·측정 띠·겹친 리본)와 도면 칸 안 판·body 판을 모두 덮고, 도면 그림·PLOT 인쇄 영역·화면 행은 남긴다', () => {
    const fails: string[] = [];
    const workspace = q('.workspace')!;
    // 도면 칸(진짜 CadView가 만드는 꼴 — 가짜 화면은 만들지 않는다): GL 캔버스, 덧그림 캔버스, 그 위에 붙는 판
    const drawing = put(workspace, 'div', 'drawing');
    const glCanvas = put(drawing, 'canvas', '');
    const overlay = put(drawing, 'canvas', 'overlay');
    const onDrawing: [string, Element][] = [
      ['덧그림 캔버스(커서·그립·고르기·동적 입력)', overlay],
      ['빠른 특성(editcmds2-qp)', put(drawing, 'div', 'opencad-qp')],
      ['도면 비교 띠', put(drawing, 'div', 'cmp-bar')],
      ['도면 비교 창', put(drawing, 'div', 'cmp-pop')],
      ['참조 편집 띠', put(drawing, 'div', 're-bar')],
    ];
    // body 바로 밑 판(ui/dom.ts toast·showMenu·dialog, shell 리본 펼침, 디자인센터·블록 팔레트, 글 편집기, site-kit 언어 메뉴)
    const onBody: [string, Element][] = [
      ['알림', put(document.body, 'div', 'toast-wrap')],
      ['바로 가기·그립 메뉴', put(document.body, 'div', 'menu')],
      ['대화 상자', put(document.body, 'div', 'dialog-back')],
      ['리본 펼침', put(document.body, 'div', 'ribbon-pop')],
      ['디자인센터', put(document.body, 'div', 'dc-panel')],
      ['블록 팔레트', put(document.body, 'div', 'bp-panel')],
      ['글 편집기 상자', put(document.body, 'div', 'te-ui te-wrap')],
      ['글 편집기 띠', put(document.body, 'div', 'te-ui te-bar')],
      ['site-kit 언어 메뉴(몸 포털)', put(document.body, 'div', 'language-list')],
    ];
    const mgr = put(document.body, 'div', '', 'mgr-print');
    const mgrImg = put(mgr, 'img', '');
    const root = q('#app')!;
    const real: [string, string][] = [
      ['명령행', '.cmdline'],
      ['팔레트(인쇄 폭 760px 미만에서는 도면을 덮는 아래쪽 시트)', '.palette'],
      ['여는 중 진행 막', '.busy'],
      ['휴대폰 측정 띠·정보 카드', '.mview-card'],
    ];
    const mustHide: [string, Element | null][] = [...real.map(([n, s]): [string, Element | null] => [n, q(s)]), ...onDrawing, ...onBody];
    for (const [name, el] of mustHide) {
      if (!el) fails.push(`${name}: 앱에 없음(시험 전제)`);
      else if (!hiddenInPrint(el)) fails.push(`${name}: 인쇄에서 도면 위에 남음`);
    }
    // 겹친 리본(좁거나 낮은 화면 — shell applyLayout): 작업 영역 위에 겹쳐 펼친다
    root.classList.add('ribbon-overlay');
    if (!hiddenInPrint(q('.ribbon')!)) fails.push('겹친 리본: 인쇄에서 도면 위에 남음');
    root.classList.remove('ribbon-overlay');
    const mustShow: [string, Element | null][] = [
      ['앱 틀', root],
      ['도면 그림(GL 캔버스)', glCanvas],
      ['PLOT 인쇄 영역', mgr],
      ['PLOT 쪽 그림', mgrImg],
      ['작업 영역', workspace],
      ['제목 막대', q('.titlebar')],
      ['리본 탭', q('.ribbon-tabs')],
      ['리본(붙은 꼴)', q('.ribbon')],
      ['도면 탭', q('.filetabs')],
      ['배치 탭', q('.layouttabs')],
      ['상태 막대', q('.statusbar')],
    ];
    for (const [name, el] of mustShow) {
      const by = el ? hiddenInPrint(el) : '앱에 없음';
      if (by) fails.push(`${name}: 인쇄에서 숨음(${by})`);
    }
    for (const el of [drawing, mgr, ...onBody.map(([, e]) => e)]) el.remove();
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 어두운 테마 글이 흰 종이에서 읽힌다
// ---------------------------------------------------------------------------

describe('나) 어두운 테마의 글이 흰 종이에 묻히지 않는다', () => {
  it('인쇄 덩이의 글 변수는 흰 종이에서 4.5:1을 넘고, #app 안 바탕을 지우며, 밝은 글을 박은 칸은 인쇄 덩이가 덮거나 인쇄에서 숨는 판 안이다', () => {
    const fails: string[] = [];
    for (const n of ['--text', '--text-dim', '--text-faint', '--accent', '--danger']) {
      const v = resolve(`var(${n})`);
      const c = rgbOf(v);
      const r = c ? onWhite(c) : 0;
      if (r < 4.5) fails.push(`${n} ${v} — 흰 종이 ${r.toFixed(2)}:1 (바람 4.5)`);
    }
    // 바탕을 찍도록 고른 인쇄(배경 그래픽)에서 어두운 바탕 위 어두운 글이 되지 않게
    if (!PRINT.some((r) => r.sel === '#app *' && /^none\s*!important$/.test(r.decls.get('background') ?? ''))) fails.push('#app 안 바탕을 지우지 않음(바탕을 찍도록 고른 인쇄에서 어두운 바탕이 남는다)');
    const panelHidden = new Map<string, boolean>();
    const isPanelHidden = (panel: string): boolean => {
      if (!panelHidden.has(panel)) {
        const realEl = q(panel);
        let el: Element | null = realEl;
        let tmp: Element | null = null;
        if (!el) {
          // 도면 칸 안 판(참조 편집·비교 띠 — app.view.el에 붙는다)은 .drawing 밑, 그 밖은 body 바로 밑에 세워 본다
          if (panel === '.re-bar' || panel === '.cmp-pop') {
            tmp = put(q('.workspace')!, 'div', 'drawing');
            el = put(tmp, 'div', panel.slice(1));
          } else el = tmp = put(document.body, 'div', panel.slice(1));
        }
        panelHidden.set(panel, !!hiddenInPrint(el));
        tmp?.remove();
      }
      return panelHidden.get(panel)!;
    };
    for (const r of LIGHT_TEXT) {
      const sel = bare(r.sel);
      if (OUT.has(sel)) continue;
      const fixes = PRINT.filter((p) => bare(p.sel) === sel);
      const ok = fixes.some((p) => {
        if (/exact/.test(p.decls.get('print-color-adjust') ?? '')) return true;
        const c = p.decls.get('color');
        const rgb = c ? rgbOf(resolve(c)) : null;
        return !!rgb && onWhite(rgb) >= 4.5;
      });
      if (ok) continue;
      const panel = PANEL.find(([re]) => re.test(sel))?.[1];
      if (panel && isPanelHidden(panel)) continue;
      fails.push(`${r.file} ${r.sel} — 글 ${r.value}(흰 종이 ${r.ratio.toFixed(2)}:1)${panel ? `, 판 ${panel}이 인쇄에서 숨지 않음` : ', 인쇄 덩이가 덮지 않음'}`);
    }
    expect(LIGHT_TEXT.length, '밝은 글을 박은 칸(시험 전제)').toBeGreaterThan(10);
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 다) 그림 비율·몸통 높이·한 덩이
// ---------------------------------------------------------------------------

describe('다) 인쇄 쪽 — 도면 그림이 늘어나지 않고 몸통 높이는 그대로', () => {
  it('도면 캔버스는 object-fit: contain, html·body·#app·작업 영역의 높이·넘침은 인쇄 덩이가 풀지 않고, 인쇄 덩이는 강제 색 덩이(styles.css 끝) 바로 앞 한 덩이', () => {
    const fails: string[] = [];
    if (!PRINT.some((r) => r.sel === '.drawing canvas' && r.decls.get('object-fit') === 'contain'))
      fails.push('.drawing canvas — 인쇄 상자 비가 화면과 달라 그림이 늘어남(object-fit: contain 없음)');
    for (const r of PRINT) if (/^(html|body|#app|\.workspace|\.drawing)$/.test(r.sel) && ['height', 'overflow', 'max-height', 'min-height'].some((k) => r.decls.has(k))) fails.push(`${r.sel} — 인쇄에서 높이·넘침을 품(작업 영역 행·캔버스가 0이 된다)`);
    const blocks = CSS.match(/@media print\s*\{/g)?.length ?? 0;
    if (blocks !== 1) fails.push(`@media print 덩이 ${blocks}개(바람 1)`);
    else {
      // 덮는 규칙(보통 화면) 뒤 — 인쇄 덩이 뒤에는 강제 색 덩이(styles.css 끝 한 덩이 — forcedcolors385)만 온다
      const at = CSS.search(/@media print\s*\{/);
      let depth = 0;
      let end = -1;
      for (let i = CSS.indexOf('{', at); i < CSS.length; i++) {
        if (CSS[i] === '{') depth++;
        else if (CSS[i] === '}' && --depth === 0) {
          end = i;
          break;
        }
      }
      const between = CSS.slice(end + 1, CSS.indexOf('@media (forced-colors: active)')).replace(/\/\*[\s\S]*?\*\//g, '').trim();
      if (end < 0 || between) fails.push(`인쇄 덩이 뒤에 강제 색 덩이 말고 다른 규칙이 있음(${between.slice(0, 60)})`);
    }
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) PLOT 인쇄 길
// ---------------------------------------------------------------------------

describe('라) PLOT 인쇄 — 두 번 불러도 인쇄 영역은 하나, 인쇄 창을 닫으면 모두 걷힌다', () => {
  it('afterprint가 오지 않은 채(휴대폰 — 60초 대체 길) 다시 PLOT 인쇄하면 앞 인쇄 영역·스타일·쪽 주소·듣개·대체 시계를 걷고, PLOT 덩이는 여러 쪽을 풀고 새 인쇄 덩이와 다투지 않는다', async () => {
    const fails: string[] = [];
    const from = made.length;
    const base60 = live60();
    unhandled.length = 0;
    await plotPrint();
    const first = made.slice(from);
    if (!first.length) fails.push('첫 PLOT 인쇄가 쪽 그림을 만들지 않음(시험 전제)');
    await plotPrint();
    const boxes = document.querySelectorAll('#mgr-print').length;
    if (boxes !== 1) fails.push(`두 번째 PLOT 인쇄 뒤 인쇄 영역 #mgr-print ${boxes}개(바람 1 — 두 PLOT 쪽이 함께 찍힘)`);
    if (plotStyles().length !== 1) fails.push(`PLOT 인쇄 스타일 ${plotStyles().length}개(바람 1)`);
    const left = first.filter((u) => !revoked.has(u)).length;
    if (left) fails.push(`앞 PLOT 쪽 주소 ${left}개를 거두지 않음`);
    if (printListeners.size !== 1) fails.push(`afterprint 듣개 ${printListeners.size}개(바람 1)`);
    if (live60() - base60 !== 1) fails.push(`60초 대체 시계 ${live60() - base60}개(바람 1)`);
    // 다) PLOT 덩이: html·body 높이(100%)·넘침(hidden)을 풀어야 둘째 쪽부터 잘리지 않는다. 새 인쇄 덩이는 PLOT 인쇄 영역을 숨기지 않는다
    const css = plotStyles()[0]?.textContent ?? '';
    const media = css.slice(css.indexOf('@media print'));
    if (!/html,\s*body\s*\{\s*height:\s*auto\s*!important;\s*overflow:\s*visible\s*!important/.test(media)) fails.push('PLOT 인쇄 덩이가 html·body 높이·넘침을 풀지 않음 — 여러 쪽(여러 배치)이 첫 쪽에서 잘림');
    if (!media.includes('body>*:not(#mgr-print){display:none!important}')) fails.push('PLOT 인쇄 덩이가 #mgr-print만 남기지 않음');
    const box = q('#mgr-print');
    for (const el of [box, box?.querySelector('img') ?? null]) if (el && hiddenInPrint(el)) fails.push(`새 인쇄 덩이가 PLOT 인쇄 영역을 숨김(${hiddenInPrint(el)})`);
    // 인쇄 창을 닫음(인쇄·취소 모두 afterprint)
    afterPrint();
    await quiet();
    if (document.querySelectorAll('#mgr-print').length) fails.push(`인쇄 창을 닫은 뒤 인쇄 영역 ${document.querySelectorAll('#mgr-print').length}개 남음`);
    if (plotStyles().length) fails.push(`인쇄 창을 닫은 뒤 PLOT 인쇄 스타일 ${plotStyles().length}개 남음`);
    const notRevoked = made.slice(from).filter((u) => !revoked.has(u)).length;
    if (notRevoked) fails.push(`인쇄 창을 닫은 뒤 거두지 않은 쪽 주소 ${notRevoked}개`);
    if (printListeners.size) fails.push(`인쇄 창을 닫은 뒤 afterprint 듣개 ${printListeners.size}개 남음`);
    if (live60() - base60) fails.push(`인쇄 창을 닫은 뒤 60초 대체 시계 ${live60() - base60}개 남음`);
    // 데스크톱 길: 인쇄 창이 print() 안에서 닫힌다(afterprint가 print가 돌아오기 전에 온다) — 걷은 뒤 대체 시계를 다시 걸지 않는다
    const at = made.length;
    printFn.mockImplementationOnce(() => afterPrint());
    await plotPrint();
    if (document.querySelectorAll('#mgr-print').length || plotStyles().length) fails.push('print() 안에서 닫힌 인쇄 뒤 인쇄 영역·스타일이 남음');
    if (made.slice(at).some((u) => !revoked.has(u))) fails.push('print() 안에서 닫힌 인쇄 뒤 쪽 주소가 남음');
    if (printListeners.size) fails.push(`print() 안에서 닫힌 인쇄 뒤 afterprint 듣개 ${printListeners.size}개 남음`);
    if (live60() - base60) fails.push(`print() 안에서 닫힌 인쇄 뒤 60초 대체 시계 ${live60() - base60}개 남음(걷은 뒤 다시 걸림)`);
    if (unhandled.length) fails.push(`잡히지 않은 예외 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) 인쇄 미리보기 resize·브라우저 인쇄 사건
// ---------------------------------------------------------------------------

describe('마) 인쇄 뒤 화면이 그대로', () => {
  it('인쇄 매체 동안 쪽 폭으로 줄어든 resize에 끌어 둔 디자인센터·블록 팔레트·열린 메뉴 자리를 옮기지 않고, 인쇄가 아닌 창 줄이기는 창 안으로 들인다(375차)', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    void app.run('ADCENTER');
    await quiet();
    void app.run('BLOCKSPALETTE');
    await quiet();
    const panels: [string, HTMLElement | null][] = [
      ['디자인센터', q('.dc-panel')],
      ['블록 팔레트', q('.bp-panel')],
    ];
    for (const [name, p] of panels) {
      if (!p) fails.push(`${name}: 열리지 않음(시험 전제)`);
      else {
        // 사용자가 머리를 끌어 오른쪽 아래로 옮겨 둔 자리
        p.style.left = '1200px';
        p.style.top = '600px';
      }
    }
    showMenu(1300, 500, [{ label: '가', run() {} }, { label: '나', run() {} }]);
    const menu = q('.menu');
    if (!menu) fails.push('메뉴: 열리지 않음(시험 전제)');
    const menuAt = menu ? `${menu.style.left},${menu.style.top}` : '';
    // 인쇄: 미리보기가 쪽(A4 세로 ≈ 718 × 1047 CSS px)으로 짜는 동안 resize, 끝나면 원래 창으로 resize
    window.dispatchEvent(new Event('beforeprint'));
    printMedia = true;
    setWindow(718, 1047);
    window.dispatchEvent(new Event('resize'));
    printMedia = false;
    setWindow(1600, 900);
    afterPrint();
    window.dispatchEvent(new Event('resize'));
    await quiet();
    for (const [name, p] of panels) if (p && `${p.style.left},${p.style.top}` !== '1200px,600px') fails.push(`${name}: 인쇄 뒤 자리 ${p.style.left},${p.style.top}(바람 1200px,600px — 인쇄 쪽 폭으로 잘림)`);
    if (menu && `${menu.style.left},${menu.style.top}` !== menuAt) fails.push(`메뉴: 인쇄 뒤 자리 ${menu.style.left},${menu.style.top}(바람 ${menuAt})`);
    // 인쇄가 아닌 창 줄이기는 그대로 창 안으로 들인다
    setWindow(800, 600);
    window.dispatchEvent(new Event('resize'));
    await quiet();
    for (const [name, p] of panels) if (p && !(parseFloat(p.style.left) <= 800 - 80 && parseFloat(p.style.top) <= 600 - 40)) fails.push(`${name}: 창을 줄여도 창 밖 ${p.style.left},${p.style.top}(375차 — 들여야 함)`);
    if (menu?.isConnected && !(parseFloat(menu.style.left) <= 800)) fails.push(`메뉴: 창을 줄여도 창 밖 ${menu.style.left}`);
    setWindow(1600, 900);
    window.dispatchEvent(new Event('resize'));
    closeMenu();
    void app.run('BLOCKSPALETTECLOSE');
    await quiet();
    q('.dc-panel')?.remove();
    if (unhandled.length) fails.push(`잡히지 않은 예외 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });

  it('브라우저 인쇄 사건(beforeprint·afterprint)만으로는 도면·명령·화면 칸이 바뀌지 않는다(PLOT이 없을 때)', async () => {
    unhandled.length = 0;
    const snap = () => [app.active?.name ?? '', String((app as unknown as { running: unknown }).running ?? ''), document.body.children.length, document.querySelectorAll('#mgr-print').length, plotStyles().length].join('|');
    const before = snap();
    window.dispatchEvent(new Event('beforeprint'));
    afterPrint();
    await quiet();
    expect([snap(), unhandled.length]).toEqual([before, 0]);
  });
});
