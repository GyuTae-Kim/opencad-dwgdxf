// @vitest-environment jsdom
/**
 * 446차: 랜드마크 감사(WCAG 1.3.1 정보와 관계·2.4.1 블록 건너뛰기의 랜드마크 길·1.3.6 목적 알기(AAA — 판단 거리) — NC 324·STEP 335·SKP 338차와 같은 주제).
 * 표는 docs/CHANGELOG.md 446차 절. 화면 낭독기 사용자는 랜드마크 목록(VoiceOver 로터·NVDA D 키)으로 영역을 건너다닌다 — 영역이 랜드마크로 갈리지 않거나
 * 이름 없는 같은 역할이 여럿이면, 또는 쪽 머리(banner)·꼬리말(contentinfo) 역할이 엉뚱한 줄에 붙으면 목록이 화면 짜임을 잘못 알린다.
 * 진짜 시작 길(src/editor.ts startEditor — bypass431 꼴 가짜: 화면·엔진·글꼴)에서 정적 소개(index.html #app — 앱이 서기 전)와 앱 상태마다(시작 화면·
 * 도면 열림·특성·도면층·찾기 팔레트·명령 중·블록 편집기·참조 편집 띠·휴대폰 보기 모드·대화 상자 옵션·플롯) 보이는 랜드마크를 역할·이름·포함 관계로 모은다.
 * 역할은 HTML-AAM 꼴(names424 landmarkRole과 같음): main·nav·aside·search는 늘, header·footer는 sectioning content(article·aside·main·nav·section)·
 * 랜드마크 역할 조상이 없을 때 banner·contentinfo(role=dialog는 가두지 않는다), section·form은 이름이 있을 때, role=none·presentation은 빠짐.
 *  가) 규칙: 모달 밖은 main 하나, banner·contentinfo는 하나까지이고 최상위(다른 랜드마크·상자 안이 아님), 같은 역할이 둘 넘으면 모두 이름이 있고 서로 다름.
 *      모달이 열리면 나머지는 숨으므로(aria-modal) 상자 안만 보고 main 0이 맞다. 446차가 고친 것: ui/dom.ts dialog()의 머리(header)·바닥(footer)이
 *      role=dialog 안이라 쪽 banner(상자 제목·닫기)·contentinfo(확인·취소)로 나갔다 → 둘에 role=none(태그·CSS 선택자·보이는 화면 그대로).
 *  나) 랜드마크 표: 상태마다 「역할 「이름」 ⊂ 바깥」 목록을 고정한다(LANDMARK_TABLE).
 *  다) 랜드마크 밖: 보이는 글·누를 칸(건너뛰기 링크 빼고)이 어느 랜드마크에도 들지 않는 덩이(#app·body 바로 밑 칸)는 판단 거리 표(OUTSIDE_OK) 안이어야 한다 —
 *      제목 막대·리본 탭·리본·도면 탭·배치 탭·상태 막대·보기 단추 줄(431차 판단: 2.4.1은 건너뛰기 링크로 지킴; 리본 탭 tablist·리본 tabpanel·도면 탭 group·
 *      배치 탭 tablist·보기 단추 줄 toolbar는 역할이 드러남), 알림 칸(role=status — 읽히는 알림 영역). 표 밖 새 덩이는 실패한다.
 *  라) site-kit: 방문 통계 동의 상자(aside — 이름 있는 complementary)와 앱 랜드마크가 같은 역할로 겹치지 않는다(앱 상태마다 complementary 0).
 *  마) 랜드마크 이름이 네 언어(en·ja·zh-CN·de) 사전으로 옮겨진다.
 *  바) 스스로 확인: 작은 DOM(banner 둘·이름 없는 nav 둘·main 없음·밖 글·상자 안 header·footer)에서 셈이 어김을 모두 잡는다.
 * jsdom은 CSS를 풀지 않는다 — 그 상태에서 styles.css가 숨기는 칸(bypass431 CSS_HIDDEN 꼴)은 뺀다. 어긴 것은 모두 모아 한 번에 낸다.
 * 파일 끝에 가짜·감싼 것을 되돌린다(공용 규칙 18·19번 — 남은 앱 시계는 setupFiles가 비운다).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { RefEditBar } from '../../src/app/refedit-ui';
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
  // 워커 대신 DXF 읽기로 문서를 돌려준다(bypass431 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    // 공간 그리기(블록 편집기)는 곧바로 끝난다 — 장면은 짓지 않는다(addScene 가짜, location442 꼴)
    override async build(): Promise<never> {
      return {} as never;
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
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const GUIDE = 'DWG·DXF 도면을 확인하고 수정하는 무료 캐드';

/**
 * 나) 상태마다 랜드마크 표(문서 차례 — 「역할 「이름」 ⊂ 바깥 랜드마크」). 모달은 상자 안만(나머지는 aria-modal로 숨음). 446차 고치기 전에는 대화 상자 둘에
 * 「banner ⊂ 상자」·「contentinfo ⊂ 상자」가 있었다(상자 제목 줄·단추 줄)
 */
const EDIT = ['main'];
const LANDMARK_TABLE: Record<string, string[]> = {
  // 안내(#viewer-guide) 안 navigation 「도면 도구」: 앱 안 도구 쪽(DWG 버전 변환·DWG PDF 변환·AutoCAD 명령어 사전) 링크 줄 — 사용 안내 줄과 같은 꼴(안내 region 안, 이름 있음).
  // 사전 쪽을 더하며 이름을 「도면 변환 도구」에서 바꿨다(변환 도구만이 아니게 됨)
  '정적 소개': ['main', 'navigation 「사이트 이동」 ⊂ main', 'region 「최근 문서」 ⊂ main', `region 「${GUIDE}」 ⊂ main`, `navigation 「OpenCAD 사용 안내」 ⊂ region 「${GUIDE}」`, `navigation 「도면 도구」 ⊂ region 「${GUIDE}」`],
  '시작 화면': ['main', `region 「${GUIDE}」 ⊂ main`, `navigation 「OpenCAD 사용 안내」 ⊂ region 「${GUIDE}」`, `navigation 「도면 도구」 ⊂ region 「${GUIDE}」`],
  '도면 열림': EDIT,
  '특성 팔레트': EDIT,
  '도면층 팔레트': EDIT,
  '찾기 팔레트': EDIT,
  '명령 중': EDIT,
  '블록 편집기': EDIT,
  '참조 편집 띠': EDIT,
  '휴대폰 보기 모드': EDIT,
  '대화 상자 옵션': [],
  '대화 상자 플롯': [],
};

/** 다) 랜드마크 밖이어도 되는 덩이(판단 거리 — #app·body 바로 밑 칸의 태그.첫 클래스) */
const OUTSIDE_OK = new Set(['div.titlebar', 'div.ribbon-tabs', 'div.ribbon', 'div.filetabs', 'div.layouttabs', 'div.statusbar', 'div.viewbar', 'div.toast-wrap']);
/** 다) 도면을 연 편집 화면에서 정말 밖에 있는 덩이(셈이 눈멀지 않았는지 — 431차 표의 제목 막대·리본·도면 탭·배치 탭·상태 막대) */
const OUTSIDE_EDIT = ['div.filetabs', 'div.layouttabs', 'div.ribbon', 'div.ribbon-tabs', 'div.statusbar', 'div.titlebar'];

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

type Mode = 'edit' | 'view';
/** 그 상태에서 styles.css가 숨기는 칸(bypass431 CSS_HIDDEN과 같다 — edit: 데스크톱 편집 화면, view: 휴대폰 보기 모드 #app.view-mode) */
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

/** 보조 기술에 보이는지: 문서에 붙어 있고 조상까지 hidden·inert·aria-hidden·인라인 display none·그 상태의 CSS 숨김이 없다 */
function shown(el: Element): boolean {
  if (!el.isConnected) return false;
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (e instanceof HTMLElement && (e.hidden || e.hasAttribute('inert') || e.style.display === 'none' || e.getAttribute('aria-hidden') === 'true')) return false;
    const at = e;
    if (CSS_HIDDEN[mode].some((s) => at.matches(s))) return false;
  }
  return true;
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------------------
// 랜드마크 셈(HTML-AAM)
// ---------------------------------------------------------------------------

const LANDMARK_ROLES = new Set(['banner', 'navigation', 'main', 'complementary', 'contentinfo', 'search', 'region', 'form']);
/** header·footer를 쪽 머리·꼬리말에서 빼는 조상(HTML-AAM — sectioning content와 그 역할들. role=dialog는 여기에 없다) */
const SCOPING = 'article, aside, main, nav, section, [role="article"], [role="complementary"], [role="main"], [role="navigation"], [role="region"]';
const DIALOG = '[role="dialog"], [role="alertdialog"]';
const CANDIDATES = 'main, nav, aside, header, footer, section, form, search, [role]';

/** 접근 이름(랜드마크 — aria-labelledby → aria-label) */
function nameOf(el: Element): string {
  const ids = el.getAttribute('aria-labelledby');
  if (ids) return squash(ids.split(/\s+/).map((id) => el.ownerDocument.getElementById(id)?.textContent ?? '').join(' '));
  return squash(el.getAttribute('aria-label') ?? '');
}

/** 랜드마크 역할(아니면 null). role=none·presentation은 초점을 받거나 전역 aria 이름이 있으면 브라우저가 무시한다 — 그때는 암묵 역할 */
function roleOf(el: Element): string | null {
  const explicit = (el.getAttribute('role') ?? '').trim().split(/\s+/)[0] ?? '';
  const name = nameOf(el);
  const conflict = el.hasAttribute('tabindex') || ['aria-label', 'aria-labelledby', 'aria-describedby'].some((a) => el.hasAttribute(a));
  if (explicit && !((explicit === 'none' || explicit === 'presentation') && conflict)) {
    if (!LANDMARK_ROLES.has(explicit)) return null;
    return (explicit === 'region' || explicit === 'form') && !name ? null : explicit;
  }
  switch (el.tagName.toLowerCase()) {
    case 'main':
      return 'main';
    case 'nav':
      return 'navigation';
    case 'aside':
      return 'complementary';
    case 'search':
      return 'search';
    case 'header':
      return el.parentElement?.closest(SCOPING) ? null : 'banner';
    case 'footer':
      return el.parentElement?.closest(SCOPING) ? null : 'contentinfo';
    case 'section':
      return name ? 'region' : null;
    case 'form':
      return name ? 'form' : null;
    default:
      return null;
  }
}

type Land = { el: HTMLElement; role: string; name: string; up: Land | null; dialog: string | null };
const show = (l: Land) => `${l.role}${l.name ? ` 「${l.name}」` : ''}`;

/** scope 안 보이는 랜드마크(문서 차례)와 바깥 랜드마크·든 상자 */
function landmarks(scope: ParentNode): Land[] {
  const list: Land[] = [];
  const byEl = new Map<Element, Land>();
  for (const el of scope.querySelectorAll<HTMLElement>(CANDIDATES)) {
    if (!shown(el)) continue;
    const role = roleOf(el);
    if (!role) continue;
    const box = el.parentElement?.closest(DIALOG);
    const l: Land = { el, role, name: nameOf(el), up: null, dialog: box ? nameOf(box) || '(이름 없음)' : null };
    list.push(l);
    byEl.set(el, l);
  }
  for (const l of list) for (let e = l.el.parentElement; e && !l.up; e = e.parentElement) l.up = byEl.get(e) ?? null;
  return list;
}

/** 가) 규칙 — 어긴 것을 fails에 */
function rules(state: string, list: Land[], modal: boolean, fails: string[]): void {
  const by = (r: string) => list.filter((l) => l.role === r);
  const mains = by('main').length;
  if (!modal && mains !== 1) fails.push(`${state}: main ${mains}개(하나)`);
  if (modal && mains) fails.push(`${state}: 모달인데 main ${mains}개(나머지는 숨음 — 0)`);
  for (const r of ['banner', 'contentinfo']) {
    if (by(r).length > 1) fails.push(`${state}: ${r} ${by(r).length}개(하나까지)`);
    for (const l of by(r)) {
      if (l.up) fails.push(`${state}: ${r}가 최상위가 아님 — ${show(l.up)} 안`);
      else if (l.dialog) fails.push(`${state}: ${r}가 최상위가 아님 — 상자 「${l.dialog}」 안(${l.el.tagName.toLowerCase()} — 상자 줄이 쪽 ${r === 'banner' ? '머리' : '꼬리말'}로 읽힘)`);
    }
  }
  for (const r of new Set(list.map((l) => l.role))) {
    const same = by(r);
    if (same.length < 2) continue;
    const blank = same.filter((l) => !l.name).length;
    const dup = same.map((l) => l.name).filter((n, i, a) => n && a.indexOf(n) !== i);
    if (blank || dup.length) fails.push(`${state}: ${r} ${same.length}개 — 이름 없음 ${blank}${dup.length ? `·겹친 이름 ${dup.map((n) => `「${n}」`).join('·')}` : ''}`);
  }
}

const CONTROLS = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="tab"], [role="button"], [role="option"], [role="menuitem"], [tabindex]';
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
const hasText = (el: Element) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && squash(n.textContent ?? '') !== '');
const blockKey = (b: Element) => `${b.tagName.toLowerCase()}${b.classList[0] ? `.${b.classList[0]}` : ''}`;

/** 다) 랜드마크 밖 덩이: root 아래 보이는 글·누를 칸이 랜드마크에 들지 않으면 그 칸의 덩이(stop을 부모로 둔 조상) 이름 */
function outside(root: Element, list: Land[], stop: (parent: Element) => boolean): string[] {
  const lands = new Set<Element>(list.map((l) => l.el));
  const blocks = new Set<string>();
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (SKIP_TAGS.has(el.tagName) || el.closest('a.skip-link')) continue;
    if (!el.matches(CONTROLS) && !hasText(el)) continue;
    if (!shown(el)) continue;
    let inside = false;
    for (let e: Element | null = el; e && !inside; e = e.parentElement) inside = lands.has(e);
    if (inside) continue;
    let b: Element = el;
    while (b.parentElement && !stop(b.parentElement)) b = b.parentElement;
    blocks.add(blockKey(b));
  }
  return [...blocks].sort();
}

// ---------------------------------------------------------------------------
// 상태마다 모으기
// ---------------------------------------------------------------------------

type Rec = { state: string; table: string[]; fails: string[]; out: string[]; names: string[]; roles: string[] };
const recs: Rec[] = [];
const appStop = (p: Element) => p === document.body || p.id === 'app';

/** 지금 화면을 한 상태로 모은다 — 모달(맨 위 .dialog-back)이 있으면 그 상자 안만 */
function record(state: string): Rec {
  const backs = document.querySelectorAll('.dialog-back');
  const top = backs[backs.length - 1]?.querySelector<HTMLElement>(DIALOG) ?? null;
  const fails: string[] = [];
  if (top && top.getAttribute('aria-modal') !== 'true') fails.push(`${state}: 맨 위 상자에 aria-modal 없음(시험 전제 — 나머지가 숨지 않음)`);
  const list = landmarks(top ?? document);
  rules(state, list, !!top, fails);
  const rec: Rec = {
    state,
    table: list.map((l) => `${show(l)}${l.up ? ` ⊂ ${show(l.up)}` : l.dialog ? ` ⊂ 상자 「${l.dialog}」` : ''}`),
    fails,
    // 모달은 상자째로 나머지와 갈린다(dialog 역할·이름) — 상자 안 글의 밖 셈은 하지 않는다
    out: top ? [] : outside(document.body, list, appStop),
    names: list.map((l) => l.name).filter(Boolean),
    roles: list.map((l) => l.role),
  };
  recs.push(rec);
  return rec;
}

let app: App;
const shell = (): Shell => app.ui as unknown as Shell;
const q = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const sample = (): ArrayBuffer => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

/** 마감 안에서 모달 상자가 뜰 때까지(공용 규칙 13번 — 횟수 아닌 시간·조건) */
async function openDialog(cmd: string): Promise<HTMLElement | null> {
  void app.run(cmd);
  try {
    await vi.waitFor(() => expect(q('.dialog-back [role="dialog"]')).not.toBeNull(), { timeout: 5000 });
  } catch {
    return null;
  }
  await quiet();
  return q('.dialog-back [role="dialog"]');
}
/** 맨 위 상자를 Esc로 닫고 모두 닫힐 때까지 */
async function closeDialogs(): Promise<void> {
  const deadline = Date.now() + 5000;
  while (q('.dialog-back') && Date.now() < deadline) {
    const backs = document.querySelectorAll('.dialog-back');
    backs[backs.length - 1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await quiet();
  }
}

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
  for (const k of ['innerWidth', 'innerHeight']) {
    const had = Object.getOwnPropertyDescriptor(window, k);
    undo.push(() => (had ? Object.defineProperty(window, k, had) : Reflect.deleteProperty(window, k)));
  }
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1280 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 800 });
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  // 정적 소개(index.html #app 그대로 — 앱이 서기 전 검색·화면 낭독기가 받는 쪽). 앱이 서면 #viewer-guide만 시작 화면으로 옮긴다
  const page = new DOMParser().parseFromString(readFileSync(join(ROOT, 'index.html'), 'utf8'), 'text/html');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  root.append(...[...page.getElementById('app')!.childNodes].map((n) => document.importNode(n, true)));
  record('정적 소개');
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
});

afterAll(async () => {
  if (app) {
    await closeDialogs();
    app.cancel(true);
    shell().setBusy(null);
    if (app.viewOnly) shell().mobile.setMode('edit');
    if (app.active?.blockEdit) await app.closeBlockEditor(false);
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

// ---------------------------------------------------------------------------
// 가)·나)·다)·마) 실제 앱
// ---------------------------------------------------------------------------

describe('446차 랜드마크 — 실제 앱 상태마다', () => {
  it('가) 규칙·나) 표·다) 밖 덩이·마) 이름 번역', async () => {
    const pre: string[] = [];
    try {
      // 1. 시작 화면(도면 없음 — 정적 안내 #viewer-guide가 main 안으로)
      record('시작 화면');
      // 2. 도면 열림(넓은 화면 편집 — 홈 리본)
      if (!(await app.openFile('landmarks446.dxf', sample(), 'sample'))) pre.push('견본 도면을 열지 못함(시험 전제)');
      await quiet();
      record('도면 열림');
      // 3~5. 팔레트(main 안)
      app.ui.openPalette('props');
      await quiet();
      record('특성 팔레트');
      app.ui.openPalette('layers');
      await quiet();
      record('도면층 팔레트');
      void app.run('FIND');
      await quiet();
      if (!q('.palette:not([hidden])')) pre.push('FIND가 찾기 팔레트를 열지 않음(시험 전제)');
      record('찾기 팔레트');
      shell().palette.close();
      await quiet();
      // 6. 명령 중(LINE 첫 점 — 명령행 물음)
      void app.run('LINE');
      await quiet();
      record('명령 중');
      app.cancel(true);
      await quiet();
      // 7. 블록 편집기(견본 블록 — 배치 탭 자리 이름 줄·리본 맥락 탭)
      if (!(await app.openBlockEditor('M8_BOLT'))) pre.push('블록 편집기를 열지 못함(시험 전제 — 견본 블록 M8_BOLT)');
      await quiet();
      record('블록 편집기');
      await app.closeBlockEditor(false);
      await quiet();
      // 8. 참조 편집 띠(진짜 띠를 도면 칸 — main 안 그림 자리 — 에: 가짜 화면은 요소가 없다)
      const host = q('main.workspace')?.firstElementChild ?? null;
      if (!host) pre.push('main 안 그림 자리가 없음(시험 전제)');
      const bar = new RefEditBar({ view: { el: host ?? document.body } } as unknown as App, { add() {}, remove() {}, save() {}, discard() {} });
      bar.set('BLOCK446', 1, true);
      await quiet();
      record('참조 편집 띠');
      bar.dispose();
      // 9. 휴대폰 보기 모드(보기 단추 줄 — 리본·명령행·상태 막대 숨음)
      mode = 'view';
      shell().mobile.setMode('view');
      await quiet();
      record('휴대폰 보기 모드');
      shell().mobile.setMode('edit');
      mode = 'edit';
      await quiet();
      // 10·11. 대화 상자(모달 — 공용 dialog())
      for (const [cmd, state] of [
        ['OPTIONS', '대화 상자 옵션'],
        ['PLOT', '대화 상자 플롯'],
      ] as const) {
        if (!(await openDialog(cmd))) pre.push(`${cmd}가 대화 상자를 열지 않음(시험 전제)`);
        record(state);
        await closeDialogs();
        if (q('.dialog-back')) pre.push(`${cmd} 상자를 닫지 못함(시험 전제)`);
      }
    } finally {
      await closeDialogs();
      app.cancel(true);
      if (app.viewOnly) shell().mobile.setMode('edit');
      mode = 'edit';
      await quiet();
    }
    const table = recs.map((r) => `${r.state}: [${r.table.join(' · ')}] 밖 [${r.out.join(' · ')}]`).join(' / ');
    expect.soft(pre, `시험 전제: ${pre.join(' / ')}`).toEqual([]);
    // 가) 규칙
    const fails = recs.flatMap((r) => r.fails);
    expect.soft(fails, `가) 어긴 것 ${fails.length}: ${fails.join(' / ')} — 표: ${table}`).toEqual([]);
    // 나) 랜드마크 표
    const want = Object.entries(LANDMARK_TABLE).map(([s, t]) => `${s}: ${t.join(' · ')}`);
    const got = recs.map((r) => `${r.state}: ${r.table.join(' · ')}`);
    expect.soft(got, `나) 랜드마크 표 — 밖 덩이까지: ${table}`).toEqual(want);
    // 다) 랜드마크 밖 덩이 — 판단 거리 표 안, 편집 화면은 그 덩이들이 정말 밖(셈이 눈멀지 않음)
    const stray = recs.flatMap((r) => r.out.filter((b) => !OUTSIDE_OK.has(b)).map((b) => `${r.state}: ${b}`));
    expect.soft(stray, `다) 판단 거리 표 밖 새 덩이 — 표: ${table}`).toEqual([]);
    expect.soft(recs.find((r) => r.state === '도면 열림')?.out.filter((b) => b !== 'div.toast-wrap'), `다) 편집 화면 밖 덩이 — 표: ${table}`).toEqual(OUTSIDE_EDIT);
    // 라) 앱 상태마다 complementary 0 — site-kit 동의 상자(이름 있는 complementary)와 같은 역할로 겹치지 않는다
    const comp = recs.filter((r) => r.roles.includes('complementary')).map((r) => r.state);
    expect.soft(comp, '라) 앱 랜드마크에 complementary').toEqual([]);
    // 마) 랜드마크 이름이 네 언어로 옮겨진다
    const untranslated: string[] = [];
    for (const n of new Set(recs.flatMap((r) => r.names)))
      for (const lang of LANGS) {
        const t = String(translate(n, lang));
        if (t === n || /[가-힣]/.test(t)) untranslated.push(`${lang}: 「${n}」 → 「${t}」`);
      }
    expect.soft(untranslated, '마) 랜드마크 이름 번역 빠짐').toEqual([]);
    expect(recs.length).toBe(Object.keys(LANDMARK_TABLE).length);
  });
});

// ---------------------------------------------------------------------------
// 라) site-kit 방문 통계 동의 상자(소스 글 — 게시 주소에서만 뜬다)
// ---------------------------------------------------------------------------

describe('446차 랜드마크 — site-kit', () => {
  it('라) 방문 통계 동의 상자는 body 직속 aside(이름 있는 complementary) — 앱 소스에 complementary·aside 0', () => {
    const fails: string[] = [];
    const kit = readFileSync(join(ROOT, 'node_modules/opencad-site-kit/analytics/analytics.ts'), 'utf8');
    if (!/createElement\('aside'\)/.test(kit)) fails.push('site-kit 동의 상자가 aside가 아님(표를 다시 — 시험 전제)');
    if (!/box\.setAttribute\('aria-label', copy\.label\)/.test(kit)) fails.push('site-kit 동의 상자에 이름(aria-label) 없음 — 이름 없는 complementary');
    if (!/document\.body\.append\(box\)/.test(kit)) fails.push('site-kit 동의 상자가 body 직속이 아님(표를 다시)');
    const shellSrc = readFileSync(join(ROOT, 'src/app/ui/shell.ts'), 'utf8');
    const dom = readFileSync(join(ROOT, 'src/app/ui/dom.ts'), 'utf8');
    for (const [file, src] of [
      ['ui/shell.ts', shellSrc],
      ['ui/dom.ts', dom],
    ] as const)
      if (/h\('aside'|role: 'complementary'/.test(src)) fails.push(`${file}에 앱 complementary — site-kit 동의 상자와 같은 역할(이름으로 가를 것)`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 바) 스스로 확인 — 셈이 어김을 잡는가
// ---------------------------------------------------------------------------

describe('446차 랜드마크 — 스스로 확인', () => {
  it('바) banner 둘·이름 없는 nav 둘·main 없음·밖 글·상자 안 header·footer를 모두 잡고, role=none 줄은 빠진다', () => {
    const box = document.body.appendChild(document.createElement('div'));
    try {
      box.innerHTML =
        '<header>머리 하나</header><header>머리 둘</header><nav><a href="#a">가</a></nav><nav><a href="#b">나</a></nav><p>랜드마크 밖 글</p><section>이름 없는 구역</section>' +
        '<nav aria-label="이름 있는 길"><a href="#c">다</a></nav>';
      const fails: string[] = [];
      const list = landmarks(box);
      rules('작은 쪽', list, false, fails);
      expect(fails).toEqual(['작은 쪽: main 0개(하나)', '작은 쪽: banner 2개(하나까지)', '작은 쪽: banner 2개 — 이름 없음 2', '작은 쪽: navigation 3개 — 이름 없음 2']);
      expect(outside(box, list, (p) => p === box)).toEqual(['p', 'section']);
      box.innerHTML = '<div role="dialog" aria-modal="true" aria-label="상자"><header><h2>제목</h2></header><p>몸</p><footer><button>확인</button></footer></div>';
      const modal = box.querySelector(DIALOG)!;
      const f2: string[] = [];
      rules('상자', landmarks(modal), true, f2);
      expect(f2).toEqual(['상자: banner가 최상위가 아님 — 상자 「상자」 안(header — 상자 줄이 쪽 머리로 읽힘)', '상자: contentinfo가 최상위가 아님 — 상자 「상자」 안(footer — 상자 줄이 쪽 꼬리말로 읽힘)']);
      for (const el of modal.querySelectorAll('header, footer')) el.setAttribute('role', 'none');
      const f3: string[] = [];
      rules('상자', landmarks(modal), true, f3);
      expect(f3).toEqual([]);
      // main 안 header·footer는 쪽 머리·꼬리말이 아니다(HTML-AAM)
      box.innerHTML = '<main><header>글 머리</header><footer>글 끝</footer></main>';
      expect(landmarks(box).map(show)).toEqual(['main']);
    } finally {
      box.remove();
    }
  });
});
