// @vitest-environment jsdom
/**
 * 438차: 약어·전문 용어 풀이 감사(WCAG 3.1.4 약어 + 3.1.3 낯선 낱말 — 둘 다 AAA라 판단 거리; NC 316·SKP 330·STEP 327차와 같은 주제).
 * 표는 docs/CHANGELOG.md 438차 절. 인지 장애·CAD를 처음 쓰는 사람·외국어 사용자는 약어의 풀이가 화면 어디에도 없으면 그 칸을 읽지 못한다.
 * 셈 안은 앱이 보여 주는 UI 글(첫 화면·리본·메뉴·상태 막대·특성 팔레트·색 고르기 창), 셈 밖은 사용자 문서 글·명령 이름(명령행에 치는 낱말 —
 * 다만 리본처럼 단추 이름이면 셈 안)·단위 기호·키 이름·제품 이름.
 *  가) 소스 글 표: 리본·응용프로그램 메뉴 이름(label)과 리본 묶음 제목의 약어는 RIBBON 표 그대로 — same은 같은 줄 풍선 글(tip)에 풀이,
 *      around는 둘레 풀이(까닭), judge는 판단 거리(까닭). 새 약어 이름이 생기면 표에 없어 실패한다.
 *  나) 첫 화면(index.html 정적 소개 + 앱 시작 화면): 약어마다 같은 덩이(block) 또는 같은 화면(screen)에 둘레 풀이 낱말, 판단 거리는 FIRST 표에.
 *  다) 상태 막대: 켬/끔 단추는 그림 단추 + 우리말 이름 — 이름·풍선 글에 괄호 밖 약어 0(괄호 안 명령·변수 이름은 우리말 뒤).
 *  라) ByLayer·ByBlock(438차가 고친 것 — 화면 어디에도 풀이가 없었다): 특성 팔레트 칸(색 단추·선종류·선가중치)·리본 특성 고르기 상자·색 고르기 창
 *      단추가 그 값을 보이면 접근 설명(aria-describedby → aria-description → 이름이 아닌 title — context427 꼴)이 풀이 글이다.
 *  마) 풀이 글이 네 언어(en·ja·zh-CN·de) 사전으로 옮겨진다.
 * 진짜 시작 길(src/editor.ts startEditor — nontext434 꼴). 어긴 것 목록 전체를 메시지로 낸다. 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { closeMenu } from '../../src/app/ui/dom';
import type { Shell } from '../../src/app/ui/shell';
import { startEditor } from '../../src/editor';
import { translate } from '../../site/i18n.mjs';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것 */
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
  // 워커 대신 DXF 읽기로 문서를 돌려준다(names424 꼴)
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
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

// ---------------------------------------------------------------------------
// 표
// ---------------------------------------------------------------------------

const ROOT = process.cwd();
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const HANGUL = /[가-힣]/;
/** 약어 낱말: 대문자 둘 넘게(뒤 숫자 포함)·ByLayer·ByBlock·판 이름(R12·R2.6)·2D·3D — 앞뒤가 글자면(OpenCAD·WebGL2) 낱말 안이라 뺀다 */
const TOKEN = /(?<![A-Za-z0-9])(?:[A-Z]{2,}[0-9]*|By(?:Layer|Block)|R\d(?:[\d.]*\d)?|\dD)(?![A-Za-z])/g;
/** 제품·도구 이름(셈 밖) */
const PRODUCT = /AutoLISP|AutoCAD|OpenCAD|Express Tools|Windows|GitHub|JavaScript|WebGL2/g;
const tokens = (s: string): string[] => [...s.replace(PRODUCT, ' ').matchAll(TOKEN)].map((m) => m[0]);

type Verdict = { same?: RegExp; around?: string; judge?: string };
/** 리본·응용프로그램 메뉴 이름과 리본 묶음 제목의 약어(src/app/ui/shell.ts) */
const RIBBON: Record<string, Verdict> = {
  '3D 폴리선': { judge: '흔한 꼴(3차원) — 판단 거리' },
  '3D 면': { judge: '흔한 꼴(3차원) — 판단 거리' },
  'ByLayer로': { around: '같은 묶음 옆 리본 특성 고르기 상자·특성 팔레트·색 고르기 창의 설명 「도면층 설정을 따름」(438차)' },
  'ID 점': { same: /점의 좌표/ },
  'PDF 자르기': { around: '형식 이름 — 같은 묶음 「PDF 부착」 풍선 「PDF 페이지」·첫 화면 「PDF 출력」' },
  'DWG 부착': { around: '형식 이름 — 첫 화면 소개 「DWG·DXF 도면」' },
  'PDF 부착': { same: /페이지를 언더레이로/ },
  UCS: { same: /사용자 좌표계/ },
  'UCS 관리자': { around: '같은 묶음 옆 「UCS」 풍선 「사용자 좌표계…」·도움말(F1) 명령 표 「UCS 사용자 좌표계」' },
  'SHX 글꼴': { same: /글꼴/ },
  'CTB→STB': { same: /색상 종속 플롯 스타일 표를 이름 있는 표로/ },
  PNG: { same: /이미지/ },
  SVG: { same: /벡터 그림/ },
  JPEG: { judge: '형식 이름 — 풍선 「JPEG로 저장」에 뜻 없음, 같은 묶음 PNG·BMP 풍선(이미지·비트맵)이 둘레 — 판단 거리' },
  BMP: { same: /비트맵/ },
  WMF: { same: /메타파일/ },
  'URL 목록': { same: /하이퍼링크/ },
  'CAD 표준': { around: '첫 화면 소개 글(도면을 그리고 고치고 저장하는 웹 캐드)' },
  'PNG로 내보내기': { around: '리본 「PNG」 풍선 「이미지」' },
  'SVG로 내보내기': { around: '리본 「SVG」 풍선 「벡터 그림」' },
  '평면에서 IFC 만들기': { around: '형식 이름 — 리본 「출력」 탭의 같은 단추 풍선 「건물의 3D 모델을 주고받는 IFC 파일」' },
  '플롯(PDF)…': { around: '여는 창 제목 「플롯(PDF로 출력)」' },
  '게시(배치를 PDF로)…': { around: '여는 창 「PDF 한 파일에 담습니다」' },
};
/** 첫 화면 약어: block = 같은 덩이 글에, screen = 같은 화면 글에 둘레 풀이 낱말; judge = 판단 거리 */
const FIRST: Record<string, { block?: RegExp; screen?: RegExp; judge?: string }> = {
  DWG: { screen: /DWG·DXF 도면/ },
  DXF: { screen: /DWG·DXF 도면/ },
  CAD: { screen: /캐드/ },
  ASCII: { block: /이진/ },
  // 「출력」 둘레(지원 목록·안내) + 안내의 도구 줄 「DWG PDF 변환」(PDF 파일로 바꾸는 도구 이름 — 「변환」이 둘레)
  PDF: { block: /출력|변환/ },
  PNG: { block: /출력/ },
  SVG: { block: /출력/ },
  MIT: { block: /오픈소스|라이선스/ },
  SKP: { block: /다른 도구/ },
  STEP: { block: /다른 도구/ },
  NC: { block: /다른 도구/ },
  '2D': { judge: '흔한 꼴(2차원)' },
  R: { judge: 'AutoCAD 판 이름(R12·R2.6·R2000·R2018) — 첫 화면 정적 글·사전 열쇠가 바뀌어 결정 거리' },
  AI: { judge: '첫 화면 정적 안내(만든 사람 소개) — 결정 거리' },
  CAM: { judge: '첫 화면 정적 안내(만든 사람 소개) — 결정 거리' },
};
const firstKey = (t: string) => (/^R\d/.test(t) ? 'R' : t);
/** ByLayer·ByBlock 풀이(438차 — src/app/ui/colorpick.ts byTip) */
const GLOSS: Record<string, string> = { ByLayer: '도면층 설정을 따름', ByBlock: '블록 참조 설정을 따름' };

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
const shell = () => app.ui as unknown as Shell;
const sample = (() => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const press = (el: EventTarget, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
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
  frames.clear();
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

// ---------------------------------------------------------------------------
// 도우미
// ---------------------------------------------------------------------------

/** 접근 설명(context427 꼴): aria-describedby → aria-description → 이름이 아닌 title */
function desc(el: Element): string {
  const by = el.getAttribute('aria-describedby');
  if (by) return by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim();
  const ad = el.getAttribute('aria-description');
  if (ad) return ad;
  const t = el.getAttribute('title') ?? '';
  return t && t !== (el.getAttribute('aria-label') ?? '') ? t : '';
}
/** 칸이 보이는 값: 고르기 상자는 고른 항목 글, 그 밖은 글 */
const shown = (el: Element) => (el instanceof HTMLSelectElement ? (el.selectedOptions[0]?.textContent ?? '') : (el.textContent ?? '')).trim();
/** 첫 화면 덩이마다 약어의 둘레 풀이 */
function firstFails(where: string, root: ParentNode, fails: string[], seen: Set<string>): void {
  const screen = (root as Element).textContent ?? '';
  for (const el of root.querySelectorAll('h1, h2, h3, p, li, summary, strong, button, .start-foot')) {
    if (el.closest('[hidden], .recent-card')) continue;
    const text = (el.textContent ?? '').replace(/\s+/g, ' ');
    for (const t of tokens(text)) {
      const v = FIRST[firstKey(t)];
      seen.add(firstKey(t));
      if (!v) fails.push(`${where} 「${text.slice(0, 40)}」: 표에 없는 약어 ${t}`);
      else if (v.block && !v.block.test(text)) fails.push(`${where} 「${text.slice(0, 40)}」: ${t}의 둘레 풀이(${v.block})가 같은 덩이에 없음`);
      else if (v.screen && !v.screen.test(screen)) fails.push(`${where}: ${t}의 둘레 풀이(${v.screen})가 화면에 없음`);
    }
  }
}
/** ByLayer·ByBlock을 보이는 칸마다 설명이 풀이 글인지 */
function byFails(where: string, els: Iterable<Element>, fails: string[], found: string[]): void {
  for (const el of els) {
    const v = shown(el);
    const g = GLOSS[v];
    if (!g) continue;
    found.push(`${where} ${el.getAttribute('aria-label') ?? ''} ${v}`);
    if (desc(el) !== g) fails.push(`${where} 「${el.getAttribute('aria-label') ?? v}」 값 ${v}: 설명 「${desc(el)}」 — 풀이 「${g}」 없음`);
  }
}

describe('438차 약어·전문 용어 풀이(WCAG 3.1.4·3.1.3)', () => {
  it('가) 소스 글 표 — 리본·메뉴 이름의 약어는 RIBBON 표 그대로(same은 같은 줄 풍선 글에 풀이)', () => {
    const fails: string[] = [];
    const seen = new Set<string>();
    const lines = readFileSync(join(ROOT, 'src/app/ui/shell.ts'), 'utf8').split('\n');
    lines.forEach((line, i) => {
      // 되돌리기 기록 이름(명령 이름 — session.commit label)은 화면 이름이 아니다
      if (line.includes('session.commit')) return;
      const names = [...line.matchAll(/label: '([^']*)'/g)].map((m) => m[1]!);
      const group = /^\s*title: '([^']*)',\s*$/.exec(line)?.[1];
      if (group) names.push(group);
      for (const n of names) {
        if (!tokens(n).length) continue;
        seen.add(n);
        const v = RIBBON[n];
        if (!v) fails.push(`shell.ts:${i + 1} 「${n}」: 표에 없는 약어 이름(${tokens(n).join('·')})`);
        else if (v.same && !v.same.test(line)) fails.push(`shell.ts:${i + 1} 「${n}」: 같은 줄 풍선 글에 풀이(${v.same}) 없음`);
        else if (!v.same && !v.around && !v.judge) fails.push(`「${n}」: 판정 없음`);
      }
    });
    for (const n of Object.keys(RIBBON)) if (!seen.has(n)) fails.push(`표의 「${n}」가 소스에 없음 — 표가 낡음`);
    expect(fails).toEqual([]);
  });

  it('나) 첫 화면(index.html 정적 소개·앱 시작 화면) — 약어마다 둘레 풀이, 판단 거리는 FIRST 표에', () => {
    const fails: string[] = [];
    const seen = new Set<string>();
    const html = new DOMParser().parseFromString(readFileSync(join(ROOT, 'index.html'), 'utf8'), 'text/html');
    const intro = html.querySelector('#app main');
    expect(intro, 'index.html 정적 소개').toBeTruthy();
    firstFails('정적 소개', intro!, fails, seen);
    const start = document.querySelector<HTMLElement>('.start');
    expect(start && !start.hidden, '앱 시작 화면').toBe(true);
    firstFails('시작 화면', start!, fails, seen);
    for (const k of Object.keys(FIRST)) if (!seen.has(k)) fails.push(`표의 ${k}가 첫 화면에 없음 — 표가 낡음`);
    expect(fails).toEqual([]);
  });

  it('다) 상태 막대 — 켬/끔 단추 이름·풍선 글에 괄호 밖 약어 0(명령·변수 이름은 우리말 뒤 괄호)', () => {
    const fails: string[] = [];
    const btns = [...document.querySelectorAll<HTMLButtonElement>('.statusbar button')];
    expect(btns.length, '상태 막대 단추').toBeGreaterThan(12);
    for (const b of btns) {
      const name = b.getAttribute('aria-label') ?? b.textContent ?? '';
      if (!HANGUL.test(name.charAt(0))) fails.push(`상태 막대 이름 「${name}」: 우리말로 시작하지 않음`);
      for (const s of [name, b.getAttribute('title') ?? '']) {
        const out = s.replace(/\([^()]*\)/g, ' ');
        for (const t of tokens(out)) fails.push(`상태 막대 「${name}」 「${s}」: 괄호 밖 약어 ${t}`);
      }
    }
    expect(fails).toEqual([]);
  });

  it('라) ByLayer·ByBlock — 특성 팔레트 칸·리본 특성 고르기 상자·색 고르기 창 단추의 설명이 풀이 글(438차)', async () => {
    const fails: string[] = [];
    const found: string[] = [];
    const st = await app.openFile('abbr438.dxf', sample.slice(0), 'sample');
    expect(st, '견본 도면 열기').toBeTruthy();
    await quiet();
    // 새 객체의 현재 특성: 색 ByLayer·선종류 ByLayer·선가중치 ByBlock(앱의 setHeader와 같은 길)
    const ops = (
      [
        ['$CECOLOR', 256],
        ['$CELTYPE', 'ByLayer'],
        ['$CELWEIGHT', -2],
      ] as const
    ).map(([name, after]) => ({ kind: 'header' as const, name, before: st!.doc.header.get(name), after }));
    st!.session.commit({ label: 'SETVAR', ops } as never);
    app.setSelection([]);
    await quiet();
    app.ui.openPalette('props');
    await quiet();
    const pal = [...document.querySelectorAll('.palette-body select[data-field], .palette-body .prop-color')];
    byFails('특성 팔레트', pal, fails, found);
    const c = shell().combos;
    byFails('리본', [c?.linetype, c?.lineweight].filter((x): x is HTMLSelectElement => !!x), fails, found);
    // 색 고르기 창(특성 팔레트 색 단추로 — ByLayer·ByBlock 단추가 있는 꼴)
    document.querySelector<HTMLButtonElement>('.palette-body .prop-color')?.click();
    await quiet();
    const pick = [...document.querySelectorAll('.colorpick button')];
    byFails('색 고르기 창', pick, fails, found);
    await closeDialogs();
    expect(found.filter((f) => f.startsWith('특성 팔레트')).length, `특성 팔레트에 ByLayer·ByBlock 칸 셋(시험 전제) — ${found.join(', ')}`).toBeGreaterThanOrEqual(3);
    expect(found.filter((f) => f.startsWith('리본')).length, `리본 고르기 상자(시험 전제) — ${found.join(', ')}`).toBeGreaterThanOrEqual(1);
    expect(found.filter((f) => f.startsWith('색 고르기 창')).length, `색 고르기 창 단추 둘(시험 전제) — ${found.join(', ')}`).toBe(2);
    expect(fails).toEqual([]);
  });

  it('마) 풀이 글이 네 언어 사전으로 옮겨진다(한글 없음)', () => {
    const fails: string[] = [];
    for (const g of Object.values(GLOSS))
      for (const lang of LANGS) {
        const t = String(translate(g, lang));
        if (t === g || HANGUL.test(t)) fails.push(`${lang} 「${g}」 → 「${t}」`);
      }
    expect(fails).toEqual([]);
  });
});
