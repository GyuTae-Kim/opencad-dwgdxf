// @vitest-environment jsdom
/**
 * 431차: 블록 건너뛰기(WCAG 2.4.1 Bypass Blocks — NC 309·SKP 323·STEP 320차와 같은 주제). 표는 docs/CHANGELOG.md 431차 절.
 * 키보드·스위치 사용자는 Tab마다 한 칸씩 지나간다 — 도면을 연 넓은 화면은 제목 막대·빠른 막대·리본 탭·리본 단추·도면 탭을 다 지나야 명령행에 닿았다.
 * 영역(main 하나)은 화면 낭독기의 건너뛰기 길(ARIA11)이지만 낭독기를 쓰지 않는 키보드 사용자에게는 건너뛰기 링크나 드러난 키가 있어야 한다(G1·G123):
 * 글자를 치면 명령행으로 가는 CAD 관례(app.ts onKey)는 도움말·풍선 어디에도 「본문으로 가는 키」로 드러나 있지 않고, 시작 화면·휴대폰 보기 모드에서는
 * 하지 않는다. 그래서 431차가 앱 뿌리 맨 앞에 「본문으로 건너뛰기」 링크(ui/shell.ts skipToMain)를 두었다.
 * 가) 진짜 시작 길(src/editor.ts startEditor — names424 꼴 가짜: 화면·엔진·글꼴)에서 화면마다(시작 화면·여는 중·도면 열림 넓은 리본·좁은 화면 겹침 리본·
 *     휴대폰 보기 모드) 쪽 첫 Tab 칸이 그 링크이고, 누르면 기본 동작(주소 #로 옮김)을 막고 초점이 본문 첫 칸(시작 화면 놓기 칸·진행 상자 「취소」·
 *     명령행·보기 모드는 main 안 카드, 카드가 없으면 main 밖 보기 단추 줄)으로 간다. 링크에 초점만 주면 화면이 바뀌지 않는다(3.2.1).
 *     링크 없이 본문 첫 칸까지의 Tab 수를 메시지에 적는다.
 * 나) 영역: 보이는 main은 하나(하나라 이름 없이 됨)이고 본문 첫 칸을 품으며, 링크는 앱 뿌리 첫 칸(main 밖·앞)이다. 사전 넷이 링크 글을 옮긴다.
 * 다) styles.css: 링크는 초점이 없을 때 clip-path로 접히고, 왼쪽 위 고정(독립 창 안전 영역)이며 z는 진행 막·시작 화면·겹침 리본·초점 든 명령행·팔레트·
 *     측정 띠 위, 알림·메뉴·접힌 패널 팝업·대화 상자 밑.
 * jsdom은 CSS를 풀지 않는다 — 그 상태에서 styles.css가 숨기는 칸(names424 CSS_HIDDEN 꼴)은 Tab 차례에서 빼고, 브라우저처럼 초점도 받지 않게 focus를 감싼다.
 * 시험마다 어긴 것을 모두 모아 한 번에 낸다. 파일 끝에 가짜·감싼 것을 되돌린다(공용 규칙 18·19번 — 남은 앱 시계는 setupFiles가 비운다).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import type { Shell } from '../../src/app/ui/shell';
import { startEditor } from '../../src/editor';
import { translate } from '../../site/i18n.mjs';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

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
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(motion430 꼴)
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
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

const ROOT = process.cwd();
const LINK_TEXT = '본문으로 건너뛰기';
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;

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

/** 창 크기(앱 배치는 resize에서 다시 맞춘다) */
function size(w: number, hgt: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: hgt });
}

type Mode = 'edit' | 'view';
/**
 * 그 상태에서 styles.css가 숨기는 칸(jsdom은 CSS를 풀지 않는다 — names424 CSS_HIDDEN의 Tab 칸이 드는 몫). edit: 데스크톱 편집 화면(가는 포인터) —
 * 보기 단추 줄·모드 단추·접힌 리본, view: 휴대폰 보기 모드(#app.view-mode) — 리본·명령행·상태 막대·빠른 막대가 숨고 보기 단추 줄·연필 단추가 보인다
 */
const CSS_HIDDEN: Record<Mode, string[]> = {
  edit: ['.viewbar', '.mode-btn', '.coarse-only', '.statusbar > .st-hidden', '.ribbon.collapsed'],
  view: [
    '.mode-btn.edit-only',
    '.coarse-only',
    '#app.view-mode > .ribbon-tabs',
    '#app.view-mode > .ribbon',
    '#app.view-mode > .statusbar',
    '#app.view-mode .cmdline',
    '#app.view-mode .qat',
    '#app.view-mode .start-new-card',
    '.statusbar > .st-hidden',
  ],
};
let mode: Mode = 'edit';

/** 보이는지: 문서에 붙어 있고 조상까지 hidden·inert·인라인 display none·그 상태의 CSS 숨김이 없다(aria-hidden은 Tab 차례를 빼지 않는다) */
function shown(el: Element): boolean {
  if (!el.isConnected) return false;
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (e instanceof HTMLElement && (e.hidden || e.hasAttribute('inert') || e.style.display === 'none')) return false;
    const at = e;
    if (CSS_HIDDEN[mode].some((s) => at.matches(s))) return false;
  }
  return true;
}
const TABBABLE = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]';
/** 쪽 처음부터의 Tab 차례(문서 차례 — 앱에 양수 tabindex는 없다) */
const tabOrder = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && shown(el));
/** 칸 이름(메시지) */
function label(el: Element | null): string {
  if (!el) return '(없음)';
  if (el === document.body) return '(본문 body)';
  const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : '';
  const text = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return `${el.tagName.toLowerCase()}${cls}「${text}」`;
}

let app: App;
const shell = (): Shell => app.ui as unknown as Shell;
const q = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const sample = (): ArrayBuffer => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
/** 화면 상태(초점 밖): 지금 도면·도면 수·명령·메뉴·대화 상자·보기 모드 */
const snap = (): string =>
  `${app.active?.saveName ?? '-'}|${app.docs.length}|${app.busyCommand ?? '-'}|메뉴 ${document.querySelectorAll('[role="menu"]').length}|상자 ${document.querySelectorAll('.dialog-back').length}|${app.viewOnly ? '보기' : '편집'}`;

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(Element.prototype, 'releasePointerCapture', () => {});
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  // 브라우저처럼 그 상태에서 숨은 칸(CSS 숨김 포함)은 초점을 받지 않는다(jsdom은 CSS를 풀지 않아 보기 모드의 명령행 칸도 받는다)
  const realFocus = HTMLElement.prototype.focus;
  patch(HTMLElement.prototype, 'focus', function (this: HTMLElement, o?: FocusOptions) {
    if (shown(this)) realFocus.call(this, o);
  });
  for (const k of ['innerWidth', 'innerHeight']) {
    const had = Object.getOwnPropertyDescriptor(window, k);
    undo.push(() => (had ? Object.defineProperty(window, k, had) : Reflect.deleteProperty(window, k)));
  }
  size(1280, 800);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
});

afterAll(async () => {
  if (app) {
    app.cancel(true);
    shell().setBusy(null);
    if (app.viewOnly) shell().mobile.setMode('edit');
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

// ---------------------------------------------------------------------------
// 가·나) 실제 앱
// ---------------------------------------------------------------------------

/**
 * 화면 하나: 링크 없이 본문 첫 칸까지의 Tab 수를 적고, 쪽 첫 Tab 칸이 링크인지·링크 초점만으로 바뀜이 없는지·누르면 주소 그대로 본문 첫 칸으로
 * 가는지 본다(어긴 것은 fails에)
 */
async function check(name: string, target: HTMLElement | null, fails: string[], tabs: string[]): Promise<void> {
  const order = tabOrder();
  const link = order.find((el) => el.matches('a.skip-link')) ?? null;
  const plain = order.filter((el) => el !== link);
  const at = target ? plain.indexOf(target) : -1;
  tabs.push(`${name} ${at < 0 ? '?' : at + 1}번(칸 ${plain.length})`);
  if (!target || at < 0) {
    fails.push(`${name}: 본문 첫 칸 ${label(target)}이 Tab 차례에 없음(시험 전제)`);
    return;
  }
  if (!link || order[0] !== link) {
    fails.push(`${name}: 쪽 첫 Tab 칸이 건너뛰기 링크가 아님(${label(order[0] ?? null)})`);
    return;
  }
  if ((link.textContent ?? '').trim() !== LINK_TEXT) fails.push(`${name}: 링크 글 「${link.textContent}」`);
  if (link.getAttribute('href') !== '#') fails.push(`${name}: 링크 주소 ${link.getAttribute('href')}(# — 보기 링크 #view=를 건드리지 않게)`);
  const before = snap();
  link.focus();
  await quiet();
  if (document.activeElement !== link) fails.push(`${name}: 링크가 초점을 받지 못함(${label(document.activeElement)})`);
  if (snap() !== before) fails.push(`${name}: 링크 초점만으로 화면이 바뀜 ${before} → ${snap()}`);
  const href = location.href;
  const ev = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  link.dispatchEvent(ev);
  await quiet();
  if (!ev.defaultPrevented) fails.push(`${name}: 누름의 기본 동작(주소 #로 옮김)을 막지 않음`);
  if (location.href !== href) fails.push(`${name}: 누르니 주소가 바뀜 ${href} → ${location.href}`);
  if (document.activeElement !== target) fails.push(`${name}: 누른 뒤 초점이 ${label(document.activeElement)} — 본문 첫 칸 ${label(target)}이 아님`);
  if (snap() !== before) fails.push(`${name}: 누르니 초점 밖 화면이 바뀜 ${before} → ${snap()}`);
}

describe('431차 블록 건너뛰기 — 실제 앱', () => {
  it('가) 화면마다 쪽 첫 Tab 칸이 건너뛰기 링크이고, 누르면 주소 그대로 본문 첫 칸으로 간다(초점만으로는 바뀜 없음)', async () => {
    const fails: string[] = [];
    const tabs: string[] = [];
    try {
      // 1. 시작 화면(도면 없음) — 본문 첫 칸은 놓기 칸
      await check('시작 화면', q('.start .dropzone'), fails, tabs);
      // 2. 여는 중(주소로 받는 동안 — 진행 상자 「취소」)
      shell().setBusy('도면을 받는 중…', 0.3, () => {});
      await quiet();
      await check('여는 중', q('.busy button'), fails, tabs);
      shell().setBusy(null);
      await quiet();
      // 3. 도면 열림 — 넓은 화면(1280 × 800)의 펼친 리본(홈 탭 — jsdom은 배치가 없어 패널을 접지 않는다)
      if (!(await app.openFile('bypass431.dxf', sample(), 'sample'))) fails.push('견본 도면을 열지 못함(시험 전제)');
      await quiet();
      await check('도면 열림 · 넓은 화면 리본', app.cmd.input, fails, tabs);
      // 4. 좁은 화면(700 × 800) — 겹침 리본은 닫힌 채
      size(700, 800);
      window.dispatchEvent(new Event('resize'));
      await quiet();
      await check('도면 열림 · 좁은 화면 겹침 리본', app.cmd.input, fails, tabs);
      size(1280, 800);
      window.dispatchEvent(new Event('resize'));
      await quiet();
      // 5. 휴대폰 보기 모드 — 명령행이 숨어 본문 첫 칸은 main 안 첫 Tab 칸(측정 띠 카드 — 견본 도면의 빠진 참조 안내), 카드를 닫아 main에 Tab 칸이
      //    없으면 main 밖 보기 단추 줄(전체 보기)
      mode = 'view';
      shell().mobile.setMode('view');
      await quiet();
      const inMain = () => tabOrder().find((el) => !!q('main')?.contains(el)) ?? null;
      if (!inMain()) fails.push('보기 모드 main에 Tab 칸이 없음(시험 전제 — 빠진 참조 안내 카드)');
      await check('휴대폰 보기 모드 · 카드', inMain(), fails, tabs);
      q<HTMLButtonElement>('.mview-card:not([hidden]) .mv-close')?.click();
      await quiet();
      if (inMain()) fails.push(`카드를 닫아도 main에 Tab 칸이 남음(${label(inMain())} — 시험 전제)`);
      await check('휴대폰 보기 모드 · 카드 닫음', q('.viewbar button'), fails, tabs);
    } finally {
      shell().setBusy(null);
      if (app.viewOnly) shell().mobile.setMode('edit');
      mode = 'edit';
      await quiet();
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')} — 링크 없이 본문 첫 칸까지 Tab 수: ${tabs.join(' · ')}`).toEqual([]);
  });

  it('나) 보이는 main은 하나이고 본문 첫 칸을 품으며, 링크는 앱 뿌리 첫 칸(main 앞·밖)이고 네 언어로 옮겨진다', async () => {
    const fails: string[] = [];
    if (!app.active) {
      if (!(await app.openFile('bypass431b.dxf', sample(), 'sample'))) fails.push('견본 도면을 열지 못함(시험 전제)');
      await quiet();
    }
    const LAND = 'main, nav, aside, header, footer, section, [role="main"], [role="navigation"], [role="banner"], [role="complementary"], [role="contentinfo"], [role="search"], [role="region"]';
    const lands = [...document.querySelectorAll<HTMLElement>(LAND)].filter((el) => shown(el) && !el.closest('.dialog-back, [role="menu"]'));
    const mains = lands.filter((el) => el.matches('main, [role="main"]'));
    if (mains.length !== 1) fails.push(`보이는 main ${mains.length}개(${lands.map((el) => label(el)).join(', ')})`);
    const main = mains[0];
    if (main && !main.contains(app.cmd.input)) fails.push('main이 명령행을 품지 않음');
    const root = q('#app');
    const link = q<HTMLAnchorElement>('a.skip-link');
    if (!link) fails.push('건너뛰기 링크가 없음');
    else {
      if (root?.firstElementChild !== link) fails.push(`앱 뿌리 첫 칸이 링크가 아님(${label(root?.firstElementChild ?? null)})`);
      if (main && (main.contains(link) || !(link.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING))) fails.push('링크가 main 안이거나 main 뒤');
    }
    for (const lang of LANGS) {
      const t = String(translate(LINK_TEXT, lang));
      if (t === LINK_TEXT || /[가-힣]/.test(t)) fails.push(`${lang}: 링크 글이 옮겨지지 않음(${t})`);
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 다) styles.css — 접힘·자리·z 순서
// ---------------------------------------------------------------------------

/** 맨 위 쉼표로만 선택자를 가른다(:is(…)·[…] 안 쉼표는 그대로) — focusobscured352와 같은 꼴 */
function splitSelectors(head: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
/** 매체 밖 규칙의 선언(같은 선택자가 여럿이면 뒤의 것) */
function declsOf(css: string): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  const stack: string[] = [];
  let buf = '';
  for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (ch === '{') {
      stack.push(buf.trim().replace(/\s+/g, ' '));
      buf = '';
    } else if (ch === '}') {
      const head = stack.pop() ?? '';
      if (!head.startsWith('@') && !stack.some((s) => s.startsWith('@'))) {
        for (const sel of splitSelectors(head)) {
          const m = out.get(sel) ?? new Map<string, string>();
          for (const d of buf.split(';')) {
            const i = d.indexOf(':');
            if (i > 0) m.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
          }
          out.set(sel, m);
        }
      }
      buf = '';
    } else buf += ch;
  }
  return out;
}

describe('431차 블록 건너뛰기 — styles.css', () => {
  it('다) 링크는 초점이 없을 때 접히고, 왼쪽 위 고정(안전 영역)·z는 앱 판 위·알림·메뉴·대화 상자 밑', () => {
    const fails: string[] = [];
    const rules = declsOf(readFileSync(join(ROOT, 'src/styles.css'), 'utf8'));
    const get = (sel: string, prop: string) => rules.get(sel)?.get(prop);
    const z = (sel: string) => Number(get(sel, 'z-index'));
    if (get('.skip-link', 'position') !== 'fixed') fails.push(`.skip-link position ${get('.skip-link', 'position')}(fixed — 문서 흐름·그리드 행 밖)`);
    for (const side of ['top', 'left']) if (!new RegExp(`env\\(safe-area-inset-${side}`).test(get('.skip-link', side) ?? '')) fails.push(`.skip-link ${side} ${get('.skip-link', side)}(독립 창 안전 영역 env(safe-area-inset-${side}))`);
    if (!/^inset\(50%\)$/.test(get('.skip-link:not(:focus)', 'clip-path') ?? '')) fails.push(`.skip-link:not(:focus) clip-path ${get('.skip-link:not(:focus)', 'clip-path')}(초점이 없을 때 접힘)`);
    const below = ['.busy', '.start', '#app.ribbon-overlay > .ribbon', '.cmdline:focus-within', '.palette:focus-within', '.mview-card'];
    const above = ['.toast-wrap', '.menu', '.ribbon-pop', '.dialog-back'];
    for (const sel of [...below, ...above]) if (!Number.isFinite(z(sel))) fails.push(`${sel} z-index를 읽지 못함(시험 전제)`);
    const zl = z('.skip-link');
    if (!Number.isFinite(zl)) fails.push('.skip-link z-index 없음');
    for (const sel of below) if (!(zl > z(sel))) fails.push(`.skip-link z ${zl} ≤ ${sel} ${z(sel)} — 초점 받은 링크가 그 판에 가림`);
    for (const sel of above) if (!(zl < z(sel))) fails.push(`.skip-link z ${zl} ≥ ${sel} ${z(sel)} — 링크가 그 위에 뜸`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});
