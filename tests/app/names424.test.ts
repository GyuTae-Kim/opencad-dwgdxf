// @vitest-environment jsdom
/**
 * 424차: 이름이 하는 일을 알려 주는지 감사(WCAG 2.4.6 제목과 이름표·4.1.2 이름·역할·값·1.3.1 제목·영역 구조 — NC 302·SKP 316·STEP 313차와 같은 주제).
 * 표는 docs/CHANGELOG.md 424차 절. 화면 낭독기·음성 제어 사용자는 단추·링크를 이름으로 찾고(로터 목록·「○○ 누르기」) 제목·영역으로 화면을 건너뛴다
 * (보이는 글과 이름 일치는 353차, 칸 이름표는 360차가 보았다). 진짜 시작 길(src/editor.ts startEditor — buttons409 꼴)로 화면 상태마다
 * (시작 화면·응용프로그램 메뉴·도면 열림·리본 탭마다·도면 둘·특성·도면층 팔레트·대화 상자·명령 중·단추 든 알림 둘·휴대폰 보기 모드) 보이는 칸
 * (hidden·inert·aria-hidden·모달 상자 밖·그 상태에서 CSS가 숨기는 칸 밖)의 접근 이름(aria-labelledby → aria-label → 감싼 label → 글 → title)과
 * 설명(aria-describedby, 없으면 이름이 아닌 title)을 셈해
 *  가) 같은 이름·같은 설명의 누를 칸이 여럿인데 하는 일이 다른 묶음(같은 명령 data-cmd는 지킴 — 메뉴 항목은 그 메뉴 안에서만 견준다:
 *      메뉴는 떠 있는 동안 초점을 쥐고 바깥 누르기에 닫힌다). 424차가 고친 셋: 단추 든 알림 둘(새 버전·조각 받기 실패)의 「새로 고침」·「알림 닫기」,
 *      같은 이름 다른 크기 최근 문서 둘(열쇠 name:size)의 「최근 문서에서 지우기: 이름」, 리본 파라메트릭 「수평」·「수직」(기하 구속 ↔ 치수 구속) —
 *      보이는 글은 그대로 두고 설명(aria-describedby)을 그 알림 글·그 줄의 크기·때 글·그 패널 이름으로,
 *  나) 이름 없음·기호만(「✕」·「⋯」)·명령 별칭·클래스 이름만, 토글(aria-pressed)인데 이름이 동작 낱말(켜기·끄기 — 눌림과 엇갈려 읽힌다),
 *  다) 제목 차례 뜀·같은 수준 같은 글 제목, 같은 역할 영역(main·navigation·banner·region·toolbar …)이 여럿인데 이름 없음·겹침(제목 뜀 셋은 KEPT 표 —
 *      태그를 바꿔야 해 사용자 결정 거리),
 *  라) 이름·설명이 네 언어(en·ja·zh-CN·de) 사전으로 옮겨지는지(도면 글 — ft 가둠·translate="no" — 은 사전 밖이 맞아 뺀다)를
 *  상태마다 모아 어긴 것 목록 전체를 메시지로 낸다. 마) 상태가 바뀌면 이름·상태 속성이 따라가는지(테마 단추·상태 막대 토글·도면층 켜기·도면 탭·
 *  리본 탭·메뉴 열림·명령행 물음)를 단언한다.
 * jsdom은 CSS를 풀지 않으므로 그 상태에서 styles.css가 숨기는 칸(보기 모드 단추·손가락 기기 글·숨긴 상태 막대 항목 등)은 CSS_HIDDEN 표로 뺀다.
 * 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { CHUNK_TEXT } from '../../src/app/openerror';
import { closeMenu, toast } from '../../src/app/ui/dom';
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
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(_name: string, doc: unknown) {
      return { docId: ++docId, doc, readMs: 0, model: { ms: 0 } };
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
// 알림은 진짜(단추 든 알림 둘의 이름을 본다) — 남은 알림 시계는 파일 끝 공용 정리(tests/file-end-timers.ts)가 비운다
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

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

let app: App;
/** 앱의 셸(app.ui는 UiHooks 꼴 — 최근 문서·팔레트·휴대폰 보기는 셸에)과 상태 막대 단추(셸 안 칸) */
const shell = () => app.ui as unknown as Shell;
const statusBtns = () => (app.ui as unknown as { statusBtns: Record<string, HTMLButtonElement> }).statusBtns;
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const q = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const press = (el: EventTarget, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

async function openDoc(name: string): Promise<DocState> {
  const st = await app.openFile(name, sample.slice(0), 'sample');
  expect(st, name).toBeTruthy();
  await quiet();
  return st!;
}
async function closeDialogs(): Promise<void> {
  for (const b of [...document.querySelectorAll<HTMLElement>('.dialog-back')].reverse()) press(b, 'Escape');
  await quiet();
}

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds'), import('../../src/app/layerstate-ui')]);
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
    closeMenu();
    await closeDialogs();
    app.cancel(true);
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

// ---------------------------------------------------------------------------
// 보이는 칸과 접근 이름
// ---------------------------------------------------------------------------

type Mode = 'edit' | 'view';
/**
 * 그 상태에서 styles.css가 숨기는 칸(jsdom은 CSS를 풀지 않는다). edit: 데스크톱 편집 화면(가는 포인터), view: 휴대폰 보기 모드(#app.view-mode —
 * 보기 단추 줄·연필 단추가 보이고 리본·명령행·상태 막대·빠른 막대가 숨는다). 숨긴 상태 막대 항목(st-hidden)·접힌 리본은 두 모드 모두
 */
const CSS_HIDDEN: Record<Mode, string[]> = {
  edit: ['.viewbar', '.mode-btn', '.coarse-only', '.start .view-copy', '.statusbar > .st-hidden', '.ribbon.collapsed'],
  view: [
    '.mode-btn.edit-only',
    '.coarse-only',
    '#app.view-mode > .ribbon-tabs',
    '#app.view-mode > .ribbon',
    '#app.view-mode > .statusbar',
    '#app.view-mode .cmdline',
    '#app.view-mode .qat',
    '#app.view-mode .start-new-card',
    '#app.view-mode .start .edit-copy',
    '.statusbar > .st-hidden',
    '#app.view-mode .lf-split > .lf-tree',
    '#app.view-mode .layer-table table.grid tr > :nth-child(1)',
    '#app.view-mode .layer-table table.grid tr > :nth-child(3)',
    '#app.view-mode .layer-table table.grid tr > :nth-child(4)',
    '#app.view-mode .layer-table table.grid tr > :nth-child(7)',
    '#app.view-mode .layer-table table.grid tr > :nth-child(8)',
  ],
};

const FSI = String.fromCharCode(0x2068);
const PDI = String.fromCharCode(0x2069);
/** ft()로 가둔 도면 글(사전 밖이 맞다) */
const MARKED = new RegExp(`${FSI}[^${PDI}]*${PDI}`, 'g');
const MARKS = new RegExp(`[${FSI}${PDI}]`, 'g');
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const HANGUL = /[가-힣]/;

const hiddenNode = (e: Element, mode: Mode): boolean =>
  (e instanceof HTMLElement && (!!e.hidden || e.hasAttribute('inert') || e.style.display === 'none')) || e.getAttribute('aria-hidden') === 'true' || CSS_HIDDEN[mode].some((s) => e.matches(s));

/** 보이는 모달 상자(aria-modal) 가운데 맨 위 — 있으면 그 밖은 보조 기술에 숨는다 */
function topModal(mode: Mode): Element | null {
  return [...document.querySelectorAll('[aria-modal="true"]')].filter((m) => shownIn(m, mode, null)).pop() ?? null;
}
function shownIn(el: Element, mode: Mode, modal: Element | null): boolean {
  if (!el.isConnected || (modal && !modal.contains(el))) return false;
  for (let e: Element | null = el; e; e = e.parentElement) if (hiddenNode(e, mode)) return false;
  return true;
}

/** 글(aria-hidden·숨김·CSS 숨김·그림·안의 입력 칸 뺌) */
function textOf(el: Element, mode: Mode): string {
  let out = '';
  for (const n of el.childNodes) {
    if (n.nodeType === 3) out += n.textContent ?? '';
    else if (n instanceof Element && !hiddenNode(n, mode) && !n.matches('svg, script, style, input, select, textarea')) out += ` ${n.matches('img') ? (n.getAttribute('alt') ?? '') : textOf(n, mode)} `;
  }
  return out;
}
/** 번역층이 옮기는 글 마디 하나하나(도면 글 — 칸 자신·조상·자식의 translate="no"·data-i18n-skip — 은 뺀다: 배치 탭 단추 등) */
function pieces(el: Element, mode: Mode, out: string[] = []): string[] {
  if (el.closest('[translate="no"], [data-i18n-skip]')) return out;
  for (const n of el.childNodes) {
    if (n.nodeType === 3) {
      const t = squash(n.textContent ?? '');
      if (t) out.push(t);
    } else if (n instanceof Element && !hiddenNode(n, mode) && !n.matches('svg, script, style, input, select, textarea, [translate="no"], [data-i18n-skip]')) pieces(n, mode, out);
  }
  return out;
}

interface Named {
  name: string;
  from: 'labelledby' | 'aria-label' | 'label' | 'content' | 'title' | 'placeholder' | 'none';
  desc: string;
  /** 번역층이 옮길 글(이름·설명 — 도면 글 칸 뺌) */
  i18n: string[];
}
const FIELD = 'input, select, textarea';
function named(el: HTMLElement, mode: Mode): Named {
  const refs = (ids: string) => ids.split(/\s+/).map((id) => document.getElementById(id)).filter((x): x is HTMLElement => !!x);
  let name = '';
  let from: Named['from'] = 'none';
  let i18n: string[] = [];
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const r = refs(by);
    name = squash(r.map((x) => textOf(x, mode)).join(' '));
    from = 'labelledby';
    i18n = r.flatMap((x) => pieces(x, mode));
  }
  const al = el.getAttribute('aria-label')?.trim();
  if (!name && al) {
    name = squash(al);
    from = 'aria-label';
    i18n = [al];
  }
  const lab = el.matches(FIELD) ? el.closest('label') : null;
  if (!name && lab) {
    name = squash(textOf(lab, mode));
    from = 'label';
    i18n = pieces(lab, mode);
  }
  if (!name && !el.matches(FIELD)) {
    name = squash(textOf(el, mode));
    from = 'content';
    i18n = pieces(el, mode);
  }
  const title = el.getAttribute('title')?.trim() ?? '';
  if (!name && title) {
    name = squash(title);
    from = 'title';
    i18n = [title];
  }
  const ph = el.getAttribute('placeholder')?.trim() ?? '';
  if (!name && ph && el.matches('input, textarea')) {
    name = squash(ph);
    from = 'placeholder';
    i18n = [ph];
  }
  if (!name) from = 'none';
  const described = el.getAttribute('aria-describedby');
  const d = described ? refs(described) : [];
  let desc = '';
  if (d.length) {
    desc = squash(d.map((x) => textOf(x, mode)).join(' '));
    i18n.push(...d.flatMap((x) => pieces(x, mode)));
  } else if (from !== 'title' && title) {
    desc = squash(title);
    i18n.push(title);
  }
  return { name, from, desc, i18n };
}

const where = (el: Element): string => {
  const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : '';
  const role = el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : '';
  const box = el.parentElement?.closest('[role="dialog"], [role="menu"], [role="toolbar"], [role="tablist"], .toast, .palette, .ribbon, .titlebar, .statusbar, .filetabs, .layouttabs, .start, .cmdline');
  const boxName = box ? (typeof box.className === 'string' && box.className.trim() ? box.className.trim().split(/\s+/)[0] : box.tagName.toLowerCase()) : 'body';
  return `${el.tagName.toLowerCase()}${cls}${role} @${boxName}`;
};

// ---------------------------------------------------------------------------
// 상태마다 셈
// ---------------------------------------------------------------------------

const CONTROLS =
  'button, a[href], [role="button"], [role="tab"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], [role="treeitem"], summary, input:not([type="hidden"]), select, textarea';
const HEADINGS = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
const LANDMARKS = 'main, nav, aside, header, footer, section, form, [role]';
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;

/**
 * 다)에서 둔 것(424차 판단 — 사용자 결정 거리): 고치려면 제목 태그를 바꿔야 한다(h3에 aria-level은 ARIA in HTML이 허용하지 않음 — NC 302차 판단,
 * 태그를 바꾸면 styles.css `.card h3`·`.prop-group h4`·대화 상자 몸 h4 꼴과 그 시험이 바뀐다). 표 밖 새 뜀은 실패한다
 */
const KEPT: { re: RegExp; why: string }[] = [
  { re: /^제목 차례 뜀: h1 「OpenCAD 무료 DWG·DXF 캐드」 → h3 「(새로 그리기|최근 문서|처음이라면|지원 범위)」$/, why: '시작 화면 카드 제목 h3(h2 없이 — 뒤 안내 #viewer-guide가 h2)' },
  { re: /^제목 차례 뜀: - 「\(맨 앞\)」 → h4 「[^」]+」$/, why: '편집 화면에는 h1이 없고(시작 화면 h1이 숨음) 팔레트 묶음 제목이 h4' },
  { re: /^제목 차례 뜀: h2 「[^」]+」 → h4 「[^」]+」$/, why: '대화 상자 제목 h2 아래 몸 소제목 h4(도면 정보·전송·참조 편집·선종류 불러오기)' },
];

const found = { 가: new Map<string, string[]>(), 나: new Map<string, string[]>(), 다: new Map<string, string[]>(), 라: new Map<string, string[]>() };
const add = (m: Map<string, string[]>, msg: string, state: string) => {
  const l = m.get(msg) ?? [];
  if (!l.includes(state)) l.push(state);
  m.set(msg, l);
};
const seen = { states: [] as string[], controls: 0, headings: 0, landmarks: 0, pieces: new Set<string>() };

const landmarkRole = (el: Element, name: string): string | null => {
  const r = el.getAttribute('role');
  if (r) return ['banner', 'main', 'navigation', 'complementary', 'contentinfo', 'search', 'toolbar'].includes(r) || ((r === 'region' || r === 'form') && name) ? r : null;
  const tag = el.tagName.toLowerCase();
  const scoped = !!el.parentElement?.closest('article, aside, main, nav, section, [role="article"], [role="complementary"], [role="main"], [role="navigation"], [role="region"]');
  if (tag === 'main') return 'main';
  if (tag === 'nav') return 'navigation';
  if (tag === 'aside') return 'complementary';
  if (tag === 'header') return scoped ? null : 'banner';
  if (tag === 'footer') return scoped ? null : 'contentinfo';
  if (tag === 'section') return name ? 'region' : null;
  if (tag === 'form') return name ? 'form' : null;
  return null;
};

function audit(state: string, mode: Mode = 'edit'): void {
  seen.states.push(state);
  const modal = topModal(mode);
  const scope: ParentNode = modal ?? document;
  const unmark = (s: string) => s.replace(MARKS, '');
  // 가)·나)
  const groups = new Map<string, { el: HTMLElement; n: Named }[]>();
  for (const el of scope.querySelectorAll<HTMLElement>(CONTROLS)) {
    if (!shownIn(el, mode, modal)) continue;
    seen.controls++;
    const n = named(el, mode);
    for (const p of n.i18n) seen.pieces.add(p);
    const tag = `${where(el)}`;
    if (!n.name) add(found.나, `이름 없음: ${tag}`, state);
    else if (!/[\p{L}\p{N}]/u.test(n.name)) add(found.나, `기호만 「${n.name}」: ${tag}`, state);
    else if (n.from !== 'content' && (n.name === el.dataset.cmd || /^[A-Z][A-Z0-9]+$/.test(n.name))) add(found.나, `명령 별칭만 「${n.name}」: ${tag}`, state);
    else if (/^[a-z]+(-[a-z0-9]+)+$/.test(n.name)) add(found.나, `클래스 이름 「${n.name}」: ${tag}`, state);
    if (el.hasAttribute('aria-pressed') && /(켜기|끄기|보이기|숨기기)$/.test(unmark(n.name))) add(found.나, `토글 이름이 동작 낱말 「${unmark(n.name)}」(aria-pressed ${el.getAttribute('aria-pressed')}): ${tag}`, state);
    if (el.matches(FIELD) || !n.name) continue;
    const menu = el.closest('[role="menu"]');
    const scopeKey = menu ? `menu:${[...document.querySelectorAll('[role="menu"]')].indexOf(menu)}` : 'page';
    const key = `${scopeKey}\n${unmark(n.name).toLocaleLowerCase()}\n${unmark(n.desc).toLocaleLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), { el, n }]);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    // 같은 명령(리본 data-cmd)이면 같은 일. 424차 첫 실행에서 그 밖의 같은 이름·같은 설명 묶음은 고친 셋(알림 둘·최근 문서·리본 쌍둥이)뿐이었다
    // (대화 상자 머리 ✕ 「닫기」와 바닥 「닫기」는 설명(title)이 달라 다른 묶음이고 둘 다 그 상자를 닫는 같은 일)
    const cmds = new Set(list.map((x) => x.el.dataset.cmd ?? ''));
    if (cmds.size === 1 && !cmds.has('')) continue;
    const n0 = list[0]!.n;
    add(found.가, `「${unmark(n0.name)}」(${n0.desc ? `설명 「${unmark(n0.desc)}」` : '설명 없음'}) × ${list.length}: ${list.map((x) => where(x.el)).join(' | ')}`, state);
  }
  // 다) 제목 차례·같은 글
  const heads = [...scope.querySelectorAll<HTMLElement>(HEADINGS)].filter((h) => shownIn(h, mode, modal));
  seen.headings += heads.length;
  let prev = modal ? 1 : 0;
  let prevText = modal ? '(대화 상자)' : '(맨 앞)';
  const same = new Map<string, number>();
  for (const hd of heads) {
    const lvl = Number(hd.getAttribute('aria-level') ?? /^H(\d)$/.exec(hd.tagName)?.[1] ?? '2');
    const text = squash(textOf(hd, mode));
    for (const p of pieces(hd, mode)) seen.pieces.add(p);
    if (lvl > prev + 1) add(found.다, `제목 차례 뜀: ${prev ? `h${prev}` : '-'} 「${unmark(prevText)}」 → h${lvl} 「${unmark(text)}」`, state);
    same.set(`h${lvl} 「${unmark(text)}」`, (same.get(`h${lvl} 「${unmark(text)}」`) ?? 0) + 1);
    prev = lvl;
    prevText = text;
  }
  for (const [k, n] of same) if (n > 1) add(found.다, `같은 수준 같은 글 제목 ${k} × ${n}`, state);
  // 다) 영역
  const roles = new Map<string, string[]>();
  for (const el of scope.querySelectorAll<HTMLElement>(LANDMARKS)) {
    if (!shownIn(el, mode, modal)) continue;
    const n = named(el, mode);
    const name = n.from === 'labelledby' || n.from === 'aria-label' ? n.name : '';
    const role = landmarkRole(el, name);
    if (!role) continue;
    seen.landmarks++;
    if (name) for (const p of n.i18n) seen.pieces.add(p);
    roles.set(role, [...(roles.get(role) ?? []), name]);
  }
  for (const [role, names] of roles) {
    if (names.length < 2) continue;
    const blank = names.filter((x) => !x).length;
    const dup = names.filter((x, i) => x && names.indexOf(x) !== i);
    if (blank || dup.length) add(found.다, `영역 ${role} ${names.length}개 — 이름 없음 ${blank}${dup.length ? `, 겹친 이름 ${dup.map((x) => `「${unmark(x)}」`).join('·')}` : ''}`, state);
  }
}

/**
 * 라) 모은 글마다 네 언어로 옮겨 도면 글(가둠)을 뺀 뒤 한글이 남는지. 틀에 앱 낱말을 먼저 화면 언어로 넣는 칸(도면층 색 견본 title 「색: {0}」 —
 * uiText(색 이름), 328차)은 시험이 한국어 화면에서 모으므로 잡은 값까지 옮겨(uiParameters) 한 번 더 본다
 */
function untranslated(): string[] {
  const out: string[] = [];
  const left1 = (p: string, lang: string) => [translate(p, lang), translate(p, lang, true)].every((t) => HANGUL.test(String(t).replace(MARKED, '')));
  for (const p of seen.pieces) {
    if (!HANGUL.test(p.replace(MARKED, ''))) continue;
    const left = LANGS.filter((lang) => left1(p, lang));
    if (left.length) out.push(`「${p.replace(MARKS, '')}」 — ${left.join('·')}`);
  }
  return out.sort();
}

const listOf = (m: Map<string, string[]>) => [...m].map(([msg, st]) => `${msg} — ${st.join('·')}`);

describe('424차 이름·제목·영역 감사(실제 앱 상태마다)', () => {
  it('가)~라) 상태마다 같은 이름 다른 일·이름 없음·제목 뜀·영역 이름·번역 빠짐이 없다', async () => {
    // 1. 시작 화면: 같은 이름·다른 크기 최근 문서 둘(열쇠 name:size)
    expect(await shell().recent.add('same424.dxf', new ArrayBuffer(16))).toBe(true);
    expect(await shell().recent.add('same424.dxf', new ArrayBuffer(32))).toBe(true);
    app.ui.showStart(true);
    await quiet();
    expect(document.querySelectorAll('.recent-row').length).toBeGreaterThanOrEqual(2);
    audit('시작 화면');
    // 고친 칸(424차): 같은 이름 두 줄의 ✕는 제 줄의 크기·때 글을 설명으로(둘이 다르다)
    const dels = [...document.querySelectorAll<HTMLElement>('.recent-del')].filter((b) => (b.getAttribute('aria-label') ?? '').includes('same424.dxf'));
    expect(dels.map((b) => named(b, 'edit').desc)).toEqual(dels.map((b) => squash(b.closest('li')!.querySelector('small')!.textContent ?? '')));
    expect(new Set(dels.map((b) => named(b, 'edit').desc)).size).toBe(2);
    // 2. 응용프로그램 메뉴
    q<HTMLButtonElement>('.app-button')!.click();
    await quiet();
    expect(q('[role="menu"]')).toBeTruthy();
    audit('응용프로그램 메뉴');
    closeMenu();
    await quiet();
    // 3. 도면 열림 + 리본 탭마다
    const a = await openDoc('names-a.dxf');
    audit('도면 열림');
    const tabCount = document.querySelectorAll('.ribbon-tabs [role="tab"]').length;
    let twins: string[] = [];
    for (let i = 1; i <= tabCount; i++) {
      const t = document.querySelectorAll<HTMLElement>('.ribbon-tabs [role="tab"]')[i % tabCount]!;
      const label = squash(t.textContent ?? '');
      t.click();
      await quiet();
      audit(`리본 「${label}」`);
      if (label === '파라메트릭') twins = [...document.querySelectorAll<HTMLElement>('.ribbon button[data-cmd$="HORIZONTAL"], .ribbon button[data-cmd$="VERTICAL"]')].map((b) => `${b.dataset.cmd}: ${named(b, 'edit').desc}`);
    }
    // 고친 칸(424차): 파라메트릭 쌍둥이(기하 구속 ↔ 치수 구속)는 제 패널 이름을 설명으로
    expect(twins).toEqual(['GCHORIZONTAL: 기하학적', 'GCVERTICAL: 기하학적', 'DCHORIZONTAL: 치수', 'DCVERTICAL: 치수']);
    // 4. 도면 둘(탭 둘)
    await openDoc('names-b.dxf');
    audit('도면 둘');
    // 5. 특성 팔레트·도면층 팔레트
    app.ui.openPalette('props');
    await quiet();
    audit('특성 팔레트');
    app.ui.openPalette('layers');
    await quiet();
    audit('도면층 팔레트');
    // 6. 대화 상자(도면 정보)
    void app.run('DWGINFO');
    await quiet();
    expect(q('.dialog')).toBeTruthy();
    audit('대화 상자(도면 정보)');
    await closeDialogs();
    // 7. 명령 중(LINE 첫 점)
    void app.run('LINE');
    await quiet();
    audit('명령 중');
    app.cancel(true);
    await quiet();
    // 8. 단추 든 알림 둘(새 버전 · 조각 받기 실패 — 둘 다 「새로 고침」·「알림 닫기」)
    const t1 = toast('새 버전이 있습니다.', 'info', 0, { label: '새로 고침', run() {} });
    const t2 = toast(CHUNK_TEXT, 'warn', 0, { label: '새로 고침', run() {} });
    await quiet();
    audit('단추 든 알림 둘');
    // 고친 칸(424차): 두 알림의 「새로 고침」·「알림 닫기」가 제 알림 글을 설명으로
    for (const t of [t1, t2]) for (const b of t.querySelectorAll<HTMLElement>('button')) expect(named(b, 'edit').desc, b.className).toBe(squash(t.querySelector('.toast-text')!.textContent ?? ''));
    t1.remove();
    t2.remove();
    // 9. 휴대폰 보기 모드 + 도면층 시트
    app.activate(a);
    await quiet();
    shell().palette.close();
    shell().mobile.setMode('view');
    await quiet();
    audit('휴대폰 보기 모드', 'view');
    app.ui.openPalette('layers');
    await quiet();
    audit('휴대폰 도면층 시트', 'view');
    shell().palette.close();
    shell().mobile.setMode('edit');
    await quiet();

    expect.soft(listOf(found.가), '가) 같은 이름·다른 일').toEqual([]);
    expect.soft(listOf(found.나), '나) 이름 없음·기호·별칭·토글').toEqual([]);
    expect.soft(listOf(new Map([...found.다].filter(([msg]) => !KEPT.some((k) => k.re.test(msg))))), '다) 제목·영역(KEPT 표 밖)').toEqual([]);
    expect.soft(untranslated(), '라) 네 언어 번역 빠짐').toEqual([]);
    // 눈멀지 않았다: 상태가 많고 본 칸·제목·영역·글이 많다
    expect(seen.states.length).toBeGreaterThanOrEqual(15);
    expect(seen.controls).toBeGreaterThan(1000);
    expect(seen.headings).toBeGreaterThan(5);
    expect(seen.landmarks).toBeGreaterThan(5);
  });

  it('마) 상태가 바뀌면 이름·상태 속성이 따라간다', async () => {
    const fails: string[] = [];
    // 테마 단추: 이름이 누를 때 할 일(다른 테마로)로 바뀌고 되돌리면 돌아온다
    const theme = q<HTMLButtonElement>('.theme-btn')!;
    const n0 = theme.getAttribute('aria-label');
    theme.click();
    await quiet();
    const n1 = theme.getAttribute('aria-label');
    if (n1 === n0) fails.push(`테마 단추 이름이 바뀌지 않음(${n0})`);
    theme.click();
    await quiet();
    if (theme.getAttribute('aria-label') !== n0) fails.push(`테마 단추 이름이 돌아오지 않음(${theme.getAttribute('aria-label')})`);
    // 상태 막대 객체 스냅: 이름은 그대로, aria-pressed가 켜짐을 따른다
    const os = statusBtns().osnap!;
    const name = os.getAttribute('aria-label');
    const was = app.osnapOn;
    app.toggleOsnap();
    await quiet();
    if (os.getAttribute('aria-pressed') !== String(app.osnapOn) || app.osnapOn === was) fails.push(`객체 스냅 aria-pressed ${os.getAttribute('aria-pressed')} ↔ 켜짐 ${app.osnapOn}`);
    if (os.getAttribute('aria-label') !== name) fails.push(`객체 스냅 이름이 바뀜(${os.getAttribute('aria-label')})`);
    app.toggleOsnap();
    await quiet();
    // 도면층 켜기: 줄 단추 이름이 상태(켜짐 ↔ 꺼짐)를 따른다
    app.ui.openPalette('layers');
    await quiet();
    const row = q<HTMLElement>('.palette tr[data-layer]')!;
    const key = row.dataset.layer;
    const tog = () => [...document.querySelectorAll<HTMLElement>('.palette tr[data-layer]')].find((r) => r.dataset.layer === key)!.querySelector<HTMLButtonElement>('button[data-act="off"]')!;
    const before = tog().getAttribute('aria-label') ?? '';
    tog().click();
    await quiet();
    const after = tog().getAttribute('aria-label') ?? '';
    if (!before.endsWith('켜짐') || !after.endsWith('꺼짐')) fails.push(`도면층 켜기 이름 「${before}」 → 「${after}」`);
    tog().click();
    await quiet();
    shell().palette.close();
    // 도면 탭: 지금 탭만 aria-current
    const [d1, d2] = app.docs;
    for (const d of [d2!, d1!]) {
      app.activate(d);
      await quiet();
      const cur = [...document.querySelectorAll<HTMLElement>('.filetab-open[aria-current="true"]')].map((b) => squash(b.textContent ?? ''));
      if (cur.length !== 1 || !cur[0]!.startsWith(d.saveName)) fails.push(`도면 탭 aria-current ${JSON.stringify(cur)} ↔ ${d.saveName}`);
    }
    // 리본 탭: 고른 탭만 aria-selected, 패널 이름이 그 탭
    const rt = () => [...document.querySelectorAll<HTMLElement>('.ribbon-tabs [role="tab"]')];
    rt()[2]!.click();
    await quiet();
    const sel = rt().filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.id);
    if (sel.join() !== rt()[2]!.id || q('#ribbon-panel')!.getAttribute('aria-labelledby') !== rt()[2]!.id) fails.push(`리본 탭 고름 ${sel.join()} · 패널 ${q('#ribbon-panel')!.getAttribute('aria-labelledby')}`);
    rt()[0]!.click();
    await quiet();
    // 응용프로그램 메뉴: 열면 aria-expanded true, 닫으면 false
    const appBtn = q<HTMLButtonElement>('.app-button')!;
    appBtn.click();
    await quiet();
    const open = appBtn.getAttribute('aria-expanded');
    closeMenu();
    await quiet();
    if (open !== 'true' || appBtn.getAttribute('aria-expanded') !== 'false') fails.push(`응용프로그램 메뉴 aria-expanded ${open} → ${appBtn.getAttribute('aria-expanded')}`);
    // 명령행: 명령 중에는 입력 칸 설명이 물음 글, 끝나면 빈다
    const input = q<HTMLInputElement>('.cmd-input')!;
    const prompt = () => squash(document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent ?? '');
    void app.run('LINE');
    await quiet();
    const asking = prompt();
    app.cancel(true);
    await quiet();
    if (!asking || prompt()) fails.push(`명령행 물음 설명 「${asking}」 → 「${prompt()}」`);
    expect(fails).toEqual([]);
  });
});
