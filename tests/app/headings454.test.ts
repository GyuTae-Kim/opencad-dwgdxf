// @vitest-environment jsdom
/**
 * 454차: 보이는 머리글 감사(WCAG 1.3.1 정보와 관계(A) — 2.4.6 머리글·이름(AA)·2.4.10 마디 머리(AAA, 판단 거리)와 맞물림 — NC 332·STEP 343·SKP 346차와 같은 주제).
 * 표는 docs/CHANGELOG.md 454차 절. 화면 낭독기 사용자는 머리글 목록(VoiceOver 로터·NVDA H 키)으로 판·창·대화 상자의 묶음을 찾는다 — 눈에는 머리로 보이는 글(창 제목·
 * 묶음 이름)이 머리글이 아니면 그 묶음으로 건너뛰지 못하고, 머리글이 아닌 글(단추 글·값 글)이 머리글이면 목록이 엉뚱한 글을 알린다.
 * 진짜 시작 길(src/editor.ts startEditor — landmarks446 꼴 가짜)에서 정적 소개(index.html #app)와 앱 상태마다(시작 화면·도면 열림·응용프로그램 메뉴·특성 팔레트
 * (고른 것 없음·선)·도면층·찾기 팔레트·디자인센터·블록 팔레트·대화 상자 도면 정보·도움말·SHX 글꼴·옵션·휴대폰 보기 모드) 보이는 머리글과 머리 꼴 칸을 모은다.
 *  가) ① 닿는 머리글 표(HEADING_TABLE — 단계·글, 모달이면 상자 안만), ② 머리 꼴 칸(class 끝 낱말 head·title·caption·heading·legend·label·brand, .ltx-h·legend·
 *      caption·b·strong)은 판정 표(CELLS) 안이어야 하고 「머리글」 판정 칸은 머리글이거나 머리글을 품어야 한다 — 454차가 고친 것: 디자인센터·블록 팔레트 창 머리의
 *      보이는 제목(span.t — 굵은 글, 공용 대화 상자 제목 h2.dialog-title과 같은 꼴)이 머리글이 아니었다 → role=heading·aria-level 2(요소·CSS·보이는 글 그대로).
 *      ③ 누르는 칸 안 머리글·수와 기호만 든 머리글(값 글) 0, ④ 빈 이름 머리글·같은 단계 잇단 같은 글 0, ⑤ 대화 상자 이름과 첫 머리글(표에만).
 *  나) 소스 표: src의 머리글 요소(h('h1')~h('h6'))·role heading·aria-level 자리 수와 index.html 머리글이 표와 같다(새 머리글은 단계를 보고 표를 고친다).
 *  다) 스스로 확인: 작은 DOM에서 셈이 ②~④ 어김·표 밖 머리 꼴 칸을 모두 잡는다.
 * 단계 뜀(h1→h3·h2→h4·편집 화면 h1 없음)은 사용자 결정 거리라 표에만 둔다. jsdom은 CSS를 풀지 않는다 — 그 상태에서 styles.css가 숨기는 칸은 뺀다(landmarks446 꼴).
 * 앱이 찍는 콘솔 오류·경고는 받아 0인지 본다(454차 (B) — 시험 중 콘솔 잡음). 파일 끝에 가짜·감싼 것을 되돌린다(공용 규칙 18·19번 — 남은 앱 시계는 setupFiles가 비운다).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { closeMenu } from '../../src/app/ui/dom';
import type { Shell } from '../../src/app/ui/shell';
import { startEditor } from '../../src/editor';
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
  // 블록 팔레트가 끌어 놓기 처리기를 달고 뗀다(떼기가 없으면 닫기가 던진다 — tabkeys260 꼴)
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
  // 워커 대신 DXF 읽기로 문서를 돌려준다(landmarks446 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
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
const GUIDE = 'DWG·DXF 도면을 확인하고 수정하는 무료 캐드';
const TITLE = 'OpenCAD 무료 DWG·DXF 캐드';

/**
 * ① 상태마다 닿는 머리글(문서 차례 — 「hN 「글」」, 모달은 상자 안만). 454차 고치기 전에는 디자인센터·블록 팔레트에 머리글이 0이었다(창 제목 span.t)
 */
const HEADING_TABLE: Record<string, string[]> = {
  '정적 소개': [`h1 「${TITLE}」`, 'h2 「최근 문서」', 'h2 「지원 형식과 기능」', `h2 「${GUIDE}」`],
  '시작 화면': [`h1 「${TITLE}」`, 'h3 「새로 그리기」', 'h3 「최근 문서」', 'h3 「처음이라면」', 'h3 「지원 범위」', `h2 「${GUIDE}」`],
  '도면 열림': [],
  '응용프로그램 메뉴': [],
  '특성 팔레트(고른 것 없음)': ['h4 「새 객체의 현재 특성」'],
  '특성 팔레트(선)': ['h4 「일반」', 'h4 「형상」', 'h4 「정보」', 'h4 「측정」'],
  '도면층 팔레트': [],
  '찾기 팔레트': [],
  디자인센터: ['h2 「디자인센터」'],
  '블록 팔레트': ['h2 「블록」'],
  '대화 상자 도면 정보': ['h2 「도면 정보」', 'h4 「객체 종류」'],
  '대화 상자 도움말': ['h2 「도움말」', 'h4 「조작」', 'h4 「명령(명령행에 입력)」', 'h4 「점 입력」'],
  '대화 상자 SHX 글꼴': ['h2 「SHX 글꼴」'],
  '대화 상자 옵션': ['h2 「옵션」'],
  '휴대폰 보기 모드': [],
};

/** ② 머리 꼴 칸 판정: HEAD = 머리글이거나 머리글을 품어야 함, 그 밖은 머리글이 아니어도 되는 까닭(KEEP·판단 거리) */
const HEAD = '머리글';
const CELLS: readonly (readonly [string, string])[] = [
  ['.dc-head', HEAD],
  ['.bp-head', HEAD],
  ['.dialog-title', HEAD],
  ['.recent-head', HEAD],
  ['.rpanel-title', 'KEEP — 리본(도구 막대) 단추 묶음의 이름표: 묶음(role=group)·펼친 판(role=dialog) 이름으로 이미 쓰임, 11px 흐린 보통 굵기'],
  ['.prop-title', 'KEEP — 값 글(고른 객체의 종류 「선」·「전체 (3)」 — 묶음 이름은 아래 h4)'],
  ['.palette-head', 'KEEP — 팔레트 탭 줄(tablist)·닫기: 머리글을 품지 않는 것이 맞는 꼴'],
  ['.titlebar .title', 'KEEP — 상표(앱 이름은 시작 화면 h1)'],
  ['.titlebar .title b', 'KEEP — 상표'],
  ['.dropzone strong', 'KEEP — 끌어 놓기 칸(role=button) 이름 안(단추 이름 속 머리글은 ③ 어김)'],
  ['.mv-title', 'KEEP — 휴대폰 카드 머리: 정보 카드는 값 글(종류·도면층), 알림 카드 제목은 판단 거리(알림 영역 안)'],
  ['.mv-title b', 'KEEP — 같음'],
  ['b[role="definition"]', 'KEEP — 값 글(도면 정보 이름-값 짝의 값)'],
  ['.shx-dialog b', '판단 거리 — 목록 위 굵은 이름(목록 이름으로 둘지 머리글로 둘지 — 454차는 창의 보이는 제목만)'],
  ['.ltx-h', 'KEEP — 목록·칸 이름표(「(F)」 기억 글자·쌍점 — AutoCAD 상자 이름표 꼴)'],
  ['legend', 'KEEP — fieldset 묶음 이름'],
  ['.menu .label', 'KEEP — 메뉴 안(menu 자식에 머리글을 둘 수 없음 — 하나뿐이면 메뉴 이름, 264차)'],
];

/** ② 상태마다 보이는 머리 꼴 칸 판정 종류(CELLS 선택자) */
const CELL_TABLE: Record<string, string[]> = {
  '정적 소개': [],
  '시작 화면': ['.dropzone strong', '.recent-head', '.rpanel-title', '.titlebar .title', '.titlebar .title b'],
  '도면 열림': ['.rpanel-title', '.titlebar .title', '.titlebar .title b'],
  '응용프로그램 메뉴': ['.rpanel-title', '.titlebar .title', '.titlebar .title b'],
  '특성 팔레트(고른 것 없음)': ['.palette-head', '.rpanel-title', '.titlebar .title', '.titlebar .title b'],
  '특성 팔레트(선)': ['.palette-head', '.prop-title', '.rpanel-title', '.titlebar .title', '.titlebar .title b'],
  '도면층 팔레트': ['.palette-head', '.rpanel-title', '.titlebar .title', '.titlebar .title b'],
  '찾기 팔레트': ['.palette-head', '.rpanel-title', '.titlebar .title', '.titlebar .title b'],
  디자인센터: ['.dc-head', '.rpanel-title', '.titlebar .title', '.titlebar .title b'],
  '블록 팔레트': ['.bp-head', '.rpanel-title', '.titlebar .title', '.titlebar .title b'],
  '대화 상자 도면 정보': ['.dialog-title', 'b[role="definition"]'],
  '대화 상자 도움말': ['.dialog-title'],
  '대화 상자 SHX 글꼴': ['.dialog-title', '.shx-dialog b'],
  '대화 상자 옵션': ['.dialog-title', 'legend'],
  '휴대폰 보기 모드': ['.mv-title', '.mv-title b', '.titlebar .title', '.titlebar .title b'],
};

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
/** 그 상태에서 styles.css가 숨기는 칸(landmarks446 CSS_HIDDEN + 시작 화면 소개 글 둘 — 편집 화면은 .view-copy, 휴대폰 보기 모드는 .edit-copy) */
const CSS_HIDDEN: Record<Mode, string[]> = {
  edit: ['.viewbar', '.mode-btn', '.coarse-only', '.statusbar > .st-hidden', '.ribbon.collapsed', '.start .view-copy'],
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

const squash = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const tagOf = (el: Element) => `${el.tagName.toLowerCase()}${[...el.classList].map((c) => `.${c}`).join('')}`;
/** 오류 글(모의 공장이 감싼 오류까지 cause 사슬로) */
const errText = (x: unknown): string => (x instanceof Error ? `${x.name}: ${x.message}${x.cause ? ` ← ${errText(x.cause)}` : ''}` : String(x));

// ---------------------------------------------------------------------------
// 셈
// ---------------------------------------------------------------------------

const HEADINGS = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
const DIALOG = '[role="dialog"], [role="alertdialog"]';
const CLICKABLE = 'button, a[href], [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="treeitem"], label, summary';
/** 머리 꼴 class 끝 낱말(토픽 기준 — 굵고 큰 글을 내는 칸 이름) */
const HEADISH = /^(?:[a-z0-9]+-)*(?:head|title|caption|heading|legend|label|brand)$/;
const isHeading = (el: Element) => el.matches(HEADINGS);
/** 단계: aria-level → 태그 → role=heading 기본 2 */
const levelOf = (el: Element) => Number(el.getAttribute('aria-level') ?? /^H(\d)$/.exec(el.tagName)?.[1] ?? '2');
const headish = (el: Element) => ['LEGEND', 'CAPTION', 'B', 'STRONG'].includes(el.tagName) || el.matches('.ltx-h') || [...el.classList].some((c) => HEADISH.test(c));

/** 접근 이름(상자 — aria-labelledby → aria-label) */
function nameOf(el: Element): string {
  const ids = el.getAttribute('aria-labelledby');
  if (ids) return squash(ids.split(/\s+/).map((id) => el.ownerDocument.getElementById(id)?.textContent ?? '').join(' '));
  return squash(el.getAttribute('aria-label'));
}

type Rec = { state: string; heads: string[]; cells: string[]; counts: string[]; dialogs: string[]; fails: string[] };

/** scope 안 보이는 머리글·머리 꼴 칸·상자를 모으고 ②~④ 어김을 fails에 */
function audit(scope: ParentNode, state: string): Rec {
  const fails: string[] = [];
  const heads: string[] = [];
  let prev = '';
  for (const el of scope.querySelectorAll<HTMLElement>(HEADINGS)) {
    if (!shown(el)) continue;
    const text = squash(el.textContent);
    const desc = `h${levelOf(el)} 「${text}」`;
    heads.push(desc);
    const host = el.parentElement?.closest(CLICKABLE);
    if (host && (!(scope instanceof Element) || scope.contains(host))) fails.push(`${state}: ③ 누르는 칸 안 머리글 ${desc} ⊂ ${tagOf(host)}`);
    if (!text) fails.push(`${state}: ④ 빈 이름 머리글 ${tagOf(el)}`);
    else if (!/\p{L}/u.test(text)) fails.push(`${state}: ③ 수·기호만 든 머리글(값 글) ${desc}`);
    if (text && desc === prev) fails.push(`${state}: ④ 같은 단계 잇단 같은 글 ${desc}`);
    prev = desc;
  }
  const count = new Map<string, number>();
  for (const el of scope.querySelectorAll<HTMLElement>('[class], legend, caption, b, strong')) {
    if (!headish(el) || !shown(el)) continue;
    const hit = CELLS.find(([sel]) => el.matches(sel));
    if (!hit) {
      fails.push(`${state}: ② 표 밖 머리 꼴 칸 ${tagOf(el)} 「${squash(el.textContent).slice(0, 40)}」`);
      continue;
    }
    count.set(hit[0], (count.get(hit[0]) ?? 0) + 1);
    if (hit[1] === HEAD && !isHeading(el) && !el.querySelector(HEADINGS)) fails.push(`${state}: ② 머리글이 아닌 보이는 머리 ${tagOf(el)} 「${squash(el.textContent)}」`);
  }
  const boxes = [...(scope instanceof Element && scope.matches(DIALOG) ? [scope] : []), ...scope.querySelectorAll<HTMLElement>(DIALOG)].filter(shown);
  const dialogs = boxes.map((b) => {
    const first = [...b.querySelectorAll<HTMLElement>(HEADINGS)].find(shown);
    return `상자 「${nameOf(b)}」 — ${first ? `첫 머리글 h${levelOf(first)} 「${squash(first.textContent)}」` : '머리글 없음'}`;
  });
  const cells = [...count.keys()].sort();
  return { state, heads, cells, counts: cells.map((c) => `${c} ×${count.get(c)}`), dialogs, fails };
}

const recs: Rec[] = [];
/** 지금 화면을 한 상태로 모은다 — 모달(맨 위 .dialog-back)이 있으면 그 상자 안만 */
function record(state: string): Rec {
  const backs = document.querySelectorAll('.dialog-back');
  const top = backs[backs.length - 1]?.querySelector<HTMLElement>(DIALOG) ?? null;
  const rec = audit(top ?? document, state);
  if (top && top.getAttribute('aria-modal') !== 'true') rec.fails.push(`${state}: 맨 위 상자에 aria-modal 없음(시험 전제 — 나머지가 숨지 않음)`);
  recs.push(rec);
  return rec;
}

let app: App;
let errors: MockInstance;
let warnings: MockInstance;
const shell = (): Shell => app.ui as unknown as Shell;
const q = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const sample = (): ArrayBuffer => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
/** 모달 상자를 모두 치운다(바탕을 지우면 ui/dom.ts dialog 관찰자가 닫는다) */
async function closeDialogs(): Promise<void> {
  for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  await quiet();
}
/** 마감 안에서 모달 상자가 뜰 때까지(공용 규칙 13번 — 횟수 아닌 시간·조건) */
async function openDialog(cmd: string): Promise<boolean> {
  void app.run(cmd);
  try {
    await vi.waitFor(() => expect(q('.dialog-back [role="dialog"]')).not.toBeNull(), { timeout: 5000 });
  } catch {
    return false;
  }
  await quiet();
  return true;
}

beforeAll(async () => {
  // 여는 길·명령이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/designcenter'), import('../../src/app/blkcmds-palette')]);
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
  // 콘솔은 받아 셈한다(끝에 0인지 — 로그를 덮어 숨기지 않고 단언)
  errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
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
    closeMenu();
    await closeDialogs();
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
// 가) 실제 앱
// ---------------------------------------------------------------------------

describe('454차 보이는 머리글 — 실제 앱 상태마다', () => {
  it('가) ① 머리글 표·② 머리 꼴 칸 판정·③ 누르는 칸 안·값 글 머리글 0·④ 빈·잇단 같은 머리글 0·⑤ 상자 이름(표)', async () => {
    const pre: string[] = [];
    try {
      // 1. 시작 화면(도면 없음 — 정적 안내 #viewer-guide가 시작 화면 끝으로)
      record('시작 화면');
      // 2. 도면 열림(넓은 화면 편집 — 홈 리본)
      const st = await app.openFile('headings454.dxf', sample(), 'sample');
      if (!st) pre.push('견본 도면을 열지 못함(시험 전제)');
      await quiet();
      shell().palette.close();
      await quiet();
      record('도면 열림');
      // 3. 응용프로그램 메뉴(메뉴 안 묶음 이름은 role=presentation .label)
      q<HTMLButtonElement>('.app-button')?.click();
      await quiet();
      if (!q('.menu[role="menu"]')) pre.push('응용프로그램 메뉴가 열리지 않음(시험 전제)');
      record('응용프로그램 메뉴');
      closeMenu();
      await quiet();
      // 4·5. 특성 팔레트 — 고른 것 없음(새 객체의 현재 특성)·선 하나(고른 종류·묶음 이름)
      app.setSelection([]);
      app.ui.openPalette('props');
      await quiet();
      record('특성 팔레트(고른 것 없음)');
      const line = st ? [...st.doc.entityIndex.values()].find((e) => e.type === 'LINE') : undefined;
      if (!line) pre.push('견본 도면의 선(시험 전제)');
      else app.setSelection([line.handle]);
      app.ui.openPalette('props');
      await quiet();
      record('특성 팔레트(선)');
      app.setSelection([]);
      // 6·7. 도면층·찾기 팔레트
      app.ui.openPalette('layers');
      await quiet();
      record('도면층 팔레트');
      void app.run('FIND');
      await quiet();
      if (!q('.palette:not([hidden])')) pre.push('FIND가 찾기 팔레트를 열지 않음(시험 전제)');
      record('찾기 팔레트');
      shell().palette.close();
      await quiet();
      // 8·9. 떠 있는 창(454차가 고친 둘 — 창 머리의 보이는 제목)
      for (const [cmd, sel, state, close] of [
        ['ADCENTER', '.dc-panel', '디자인센터', 'ADCCLOSE'],
        ['BLOCKSPALETTE', '.bp-panel', '블록 팔레트', 'BLOCKSPALETTECLOSE'],
      ] as const) {
        void app.run(cmd);
        try {
          await vi.waitFor(() => expect(q(sel)).not.toBeNull(), { timeout: 5000 });
        } catch {
          pre.push(`${cmd}가 창을 열지 않음(시험 전제)`);
        }
        await quiet();
        record(state);
        await app.run(close);
        await quiet();
        if (q(sel)) pre.push(`${close}가 창을 닫지 않음(시험 전제)`);
      }
      // 10~13. 대화 상자(모달 — 공용 dialog())
      for (const [cmd, state] of [
        ['DWGINFO', '대화 상자 도면 정보'],
        ['HELP', '대화 상자 도움말'],
        ['SHXFONTS', '대화 상자 SHX 글꼴'],
        ['OPTIONS', '대화 상자 옵션'],
      ] as const) {
        if (!(await openDialog(cmd))) pre.push(`${cmd}가 대화 상자를 열지 않음(시험 전제)`);
        record(state);
        await closeDialogs();
        app.cancel(true);
        await quiet();
        if (q('.dialog-back')) pre.push(`${cmd} 상자를 닫지 못함(시험 전제)`);
      }
      // 14. 휴대폰 보기 모드(보기 단추 줄 — 리본·명령행·상태 막대 숨음)
      mode = 'view';
      shell().mobile.setMode('view');
      await quiet();
      record('휴대폰 보기 모드');
      shell().mobile.setMode('edit');
      mode = 'edit';
      await quiet();
    } finally {
      closeMenu();
      await closeDialogs();
      app.cancel(true);
      if (app.viewOnly) shell().mobile.setMode('edit');
      mode = 'edit';
      await quiet();
    }
    const table = recs.map((r) => `${r.state}: 머리글 [${r.heads.join(' · ')}] 칸 [${r.counts.join(' · ')}] 상자 [${r.dialogs.join(' · ')}]`).join('\n');
    expect.soft(pre, `시험 전제: ${pre.join(' / ')}`).toEqual([]);
    // ②~④ 어김
    const fails = recs.flatMap((r) => r.fails);
    expect.soft(fails, `②~④ 어긴 것 ${fails.length}:\n${fails.join('\n')}\n— 표:\n${table}`).toEqual([]);
    // ① 머리글 표
    const want = Object.entries(HEADING_TABLE).map(([s, t]) => `${s}: ${t.join(' · ')}`);
    const got = recs.map((r) => `${r.state}: ${r.heads.join(' · ')}`);
    expect.soft(got, `① 머리글 표 — 표:\n${table}`).toEqual(want);
    // ② 머리 꼴 칸 판정 종류
    const wantCells = Object.entries(CELL_TABLE).map(([s, t]) => `${s}: ${[...t].sort().join(' · ')}`);
    const gotCells = recs.map((r) => `${r.state}: ${r.cells.join(' · ')}`);
    expect.soft(gotCells, `② 머리 꼴 칸 종류 — 표:\n${table}`).toEqual(wantCells);
    // 눈멀지 않았다: 상태 수·머리글·KEEP 칸을 센다
    expect.soft(recs.length).toBe(Object.keys(HEADING_TABLE).length);
    expect.soft(recs.reduce((n, r) => n + r.heads.length, 0)).toBeGreaterThan(15);
    // (B) 앱이 찍은 콘솔 오류·경고 0(받아 단언 — 오류 길을 일부러 시험하지 않는다)
    const noise = [...errors.mock.calls.map((c) => `error ${errText(c[0])}`), ...warnings.mock.calls.map((c) => `warn ${errText(c[0])}`)];
    expect.soft(noise, `콘솔 ${noise.length}:\n${noise.join('\n')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 소스 표
// ---------------------------------------------------------------------------

describe('454차 보이는 머리글 — 소스 표', () => {
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const p = join(d, n);
      return statSync(p).isDirectory() ? walk(p) : n.endsWith('.ts') ? [p] : [];
    });
  const SRC = walk(join(ROOT, 'src')).map((p) => [relative(ROOT, p).split('\\').join('/'), readFileSync(p, 'utf8')] as const);
  /** 파일마다 꼴 수(0 뺌) */
  const per = (re: RegExp) => Object.fromEntries(SRC.map(([f, t]) => [f, [...t.matchAll(re)].length] as const).filter(([, n]) => n > 0));

  it('src 머리글 요소(h1 1·h2 30·h3 8·h4 27 — index.html h1 1·h2 3과 합쳐 h1 2·h2 33·h3 8·h4 27; 834차 IFC 판과 833차 두 판의 물량 견주기 판과 831차 철골 판과 830차 천장 판과 829차 방수 판과 828차 포장 판과 827차 지붕 판과 824차 덮는 범위 판과 823차 조도 계산 판과 822차 전기 회로 판과 820차 타일 나누기 판과 819차 전개도 판과 777차 방 면적표 판과 783차 도면층 물량표 판·785차 비교의 바뀐 것 목록 판·802차 평면 치수 판·803차 점 번호 판·804차 배관 · 배선 수량 판·805차 지반 판·808차 기호 세기 판·810차 주차 구획 판·811차 계단 판·812차 관로 판·813차 철근 판의 제목 하나씩, 809차 부호와 일람표의 세 목록)·role heading 2(454차 창 제목 둘)·aria-level 6(나무 줄 넷 + 창 제목 둘)', () => {
    const levels = Object.fromEntries(
      SRC.map(([f, t]) => {
        const n = [1, 2, 3, 4, 5, 6].map((l) => [l, t.split(`h('h${l}'`).length - 1] as const).filter(([, c]) => c > 0);
        return [f, n.map(([l, c]) => `h${l} ${c}`).join('·')] as const;
      }).filter(([, s]) => s),
    );
    expect(levels).toEqual({
      'src/app/annoscale-palette.ts': 'h4 1',
      'src/app/assocarray-ui.ts': 'h4 1',
      'src/app/compare-ui.ts': 'h4 3',
      'src/app/comparelist-panel.ts': 'h2 1',
      // 791차: 여러 도면 비교 창의 두 칸(앞 도면 · 뒤 도면). 창 제목(h2)이 없는 다른 판의 h4와 같은 꼴이고, 칸(role=group)의 이름이기도 하다
      'src/app/compareset-ui.ts': 'h4 1',
      'src/app/dynblock.ts': 'h4 1',
      'src/app/layerqty-panel.ts': 'h2 1',
      'src/app/refedit-ui.ts': 'h4 2',
      'src/app/plandim-ui.ts': 'h2 1',
      'src/app/pointset-ui.ts': 'h2 1',
      'src/app/runqty-ui.ts': 'h2 1',
      'src/app/symbolcount-ui.ts': 'h2 1',
      'src/app/parking-ui.ts': 'h2 1',
      'src/app/stairs-ui.ts': 'h2 1',
      'src/app/sewer-ui.ts': 'h2 1',
      'src/app/rebar-ui.ts': 'h2 1',
      'src/app/frame-ui.ts': 'h2 1',
      'src/app/steel-ui.ts': 'h2 1',
      'src/app/wallqty-ui.ts': 'h2 1',
      'src/app/slab-ui.ts': 'h2 1',
      'src/app/roof-ui.ts': 'h2 1',
      'src/app/pave-ui.ts': 'h2 1',
      'src/app/ceil-ui.ts': 'h2 1',
      'src/app/coat-ui.ts': 'h2 1',
      'src/app/bill-ui.ts': 'h2 1',
      'src/app/billdiff-ui.ts': 'h2 1',
      'src/app/bim-ui.ts': 'h2 1',
      'src/app/elev-ui.ts': 'h2 1',
      'src/app/tile-ui.ts': 'h2 1',
      'src/app/circuit-ui.ts': 'h2 1',
      'src/app/light-ui.ts': 'h2 1',
      'src/app/cover-ui.ts': 'h2 1',
      'src/app/checkcross-ui.ts': 'h3 3',
      'src/app/terrain-ui.ts': 'h2 1',
      'src/app/roompanel.ts': 'h2 1',
      'src/app/tablecell-palette.ts': 'h4 2',
      'src/app/tables.ts': 'h4 1',
      'src/app/textedit/palette.ts': 'h4 1',
      'src/app/textedit/styledlg.ts': 'h4 3',
      'src/app/transmit.ts': 'h4 3',
      'src/app/ui/dom.ts': 'h2 1',
      'src/app/ui/palettes.ts': 'h4 3',
      'src/app/ui/shell.ts': 'h1 1·h3 5·h4 2',
      'src/app/xcompare.ts': 'h4 1',
      'src/editor.ts': 'h2 1·h4 3',
    });
    // 창 머리의 보이는 제목(공용 대화 상자 h2와 같은 단계)
    expect(per(/role: 'heading'/g)).toEqual({ 'src/app/blkcmds-palette.ts': 1, 'src/app/designcenter.ts': 1 });
    expect(per(/'aria-level'/g)).toEqual({ 'src/app/blkcmds-palette.ts': 1, 'src/app/comparelist-panel.ts': 1, 'src/app/designcenter.ts': 3, 'src/app/layerfilter-ui.ts': 1, 'src/app/refedit-ui.ts': 1 });
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    expect([1, 2, 3, 4, 5, 6].map((l) => html.split(`<h${l}`).length - 1)).toEqual([1, 3, 0, 0, 0, 0]);
  });
});

// ---------------------------------------------------------------------------
// 다) 스스로 확인 — 셈이 어김을 잡는가
// ---------------------------------------------------------------------------

describe('454차 보이는 머리글 — 스스로 확인', () => {
  it('다) 머리글 아닌 창 제목·누르는 칸 안 머리글·값 글 머리글·빈 머리글·잇단 같은 머리글·표 밖 머리 꼴 칸을 모두 잡고, KEEP 칸·역할 머리글은 지난다', () => {
    const box = document.body.appendChild(document.createElement('div'));
    try {
      box.innerHTML =
        '<div class="dc-head"><span class="t">창</span></div><button type="button"><h4>단추 안</h4></button><h4>12.5</h4><h4> </h4><h4>같음</h4><h4>같음</h4>' +
        '<div class="zz-head">새 머리</div><div class="rpanel-title">그리기</div><div class="bp-head"><span class="t" role="heading" aria-level="2">블록</span></div>';
      const r = audit(box, '작은 쪽');
      expect(r.fails).toEqual([
        '작은 쪽: ③ 누르는 칸 안 머리글 h4 「단추 안」 ⊂ button',
        '작은 쪽: ③ 수·기호만 든 머리글(값 글) h4 「12.5」',
        '작은 쪽: ④ 빈 이름 머리글 h4',
        '작은 쪽: ④ 같은 단계 잇단 같은 글 h4 「같음」',
        '작은 쪽: ② 머리글이 아닌 보이는 머리 div.dc-head 「창」',
        '작은 쪽: ② 표 밖 머리 꼴 칸 div.zz-head 「새 머리」',
      ]);
      expect(r.heads).toEqual(['h4 「단추 안」', 'h4 「12.5」', 'h4 「」', 'h4 「같음」', 'h4 「같음」', 'h2 「블록」']);
      expect(r.cells).toEqual(['.bp-head', '.dc-head', '.rpanel-title']);
      // 고친 꼴(역할 머리글)은 지난다
      box.querySelector('.dc-head .t')!.setAttribute('role', 'heading');
      expect(audit(box.querySelector('.dc-head')!.parentElement!, '작은 쪽').fails.filter((f) => f.includes('dc-head'))).toEqual([]);
    } finally {
      box.remove();
    }
  });
});
