/**
 * 353차: 보이는 이름표가 접근 이름에 드는지(WCAG 2.2 2.5.3 Label in Name — STEP 241차와 같은 일) — 다섯 언어 화면.
 * 말로 조작하는 사용자가 화면에 보이는 낱말로 칸을 부를 수 있게, 글이 보이는 누를 칸의 접근 이름(aria-labelledby·aria-label·감싼 label·글·title 차례)은
 * 보이는 글을 담아야 한다(리드가 적어 둔 기준): 대소문자·문장부호·기호와 익힘 글자 「(A)」는 셈 밖, 아이콘·기호·글자 한 자 그림(응용프로그램 메뉴 「A」·
 * 굵게 「B」)만 보이는 칸은 셈 밖, 보이는 글 뒤에 단축키·명령 이름을 붙인 이름은 담는 것으로 본다. 값을 보이는 고르기 단추(특성 창 색·주석 축척,
 * 리본 색, 상태 막대 주석 축척 「1:1」)는 고르기 상자처럼 보이는 글이 값이라 셈 밖.
 * 번역층(src/app/i18n.ts)은 글 마디와 aria-label을 같은 사전으로 따로 옮긴다 — 원문이 다른 두 글(보이는 「가져오기」 ↔ 풀이 「비교 도면의 객체 가져오기(COMPAREIMPORT)」)은
 * 한 언어에서만 갈릴 수 있다(일본어 インポート ↔ 読み込み, 264차 메뉴 이름 시험 꼴).
 * (1) 앱 틀(제목 막대·응용프로그램 메뉴·리본 모든 탭·접힌 패널 단추·파일 탭·상태 막대·시작 화면)과 도면 위 띠(도면 비교·참조 편집)·비교 설정 창·
 *     문자 편집기 도구 모음(덧붙인 단추 둘 — entity.ts 「속성 정의...」·tablecmds.ts 「모든 셀」)·추가 각도 목록·입력 대화 상자를 진짜 함수로 그리고
 *     진짜 번역층으로 다섯 언어에서 칸마다 본다. 화면·명령행·엔진·글꼴·토스트는 가짜(viewa11y252·menuname264 꼴).
 * (2) 대화 상자의 확인 칸·라디오: <label>로 감싼 칸에 단 aria-label(직접 또는 이름을 받는 도움 함수)은 그 label 글을 다섯 언어에서 담는다 —
 *     소스 글에서 짝을 찾는다(같은 식이면 통과, 두 리터럴이면 다섯 언어 번역으로 견줌, 그 밖의 꼴은 실패 — 고쳐 같은 식으로 두거나 이 표에).
 * (3) src의 'aria-label' 자리 수를 파일마다 고정한다 — 새 자리가 생기면 보이는 글이 있는 칸인지 보고 이 표의 수를 고친다(351·352차 「표 밖 새 자리」 꼴).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { installLocalization } from '../../src/app/i18n';
import { DEGREE_UNITS } from '../../src/app/polar';
import { closeMenu } from '../../src/app/ui/dom';
import { translate } from '../../site/i18n.mjs';
import { makeApp, settle } from '../polish/real-app';
const { JSDOM } = createRequire(import.meta.url)('jsdom');

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 메뉴·대화 상자는 진짜(그 칸의 이름을 본다), 토스트만 가짜
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));

const LANGS = [
  ['ko', ''],
  ['en', 'en/'],
  ['ja', 'ja/'],
  ['zh-CN', 'zh-CN/'],
  ['de', 'de/'],
] as const;

let dispose: (() => void) | undefined;
afterEach(async () => {
  closeMenu();
  await settle();
  dispose?.();
  dispose = undefined;
  vi.unstubAllGlobals();
});

const stubDom = (path: string) => {
  const dom = new JSDOM('<!doctype html><html lang="ko"><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"></header></div></body></html>', {
    url: `https://gyutae-kim.github.io/opencad-dwgdxf/${path}`,
  });
  const w = dom.window as unknown as Record<string, unknown>;
  // 문자 편집기의 캔버스는 jsdom에 그리기가 없다(글만 본다)
  (dom.window.HTMLCanvasElement.prototype as unknown as { getContext: () => null }).getContext = () => null;
  for (const name of ['window', 'document', 'Node', 'NodeFilter', 'Element', 'HTMLElement', 'HTMLButtonElement', 'HTMLInputElement', 'HTMLSelectElement', 'HTMLTextAreaElement', 'HTMLAnchorElement', 'MouseEvent', 'KeyboardEvent', 'MutationObserver', 'location', 'history', 'localStorage', 'CustomEvent'])
    vi.stubGlobal(name, w[name]);
  vi.stubGlobal('getComputedStyle', (el: Element, pseudo?: string) => dom.window.getComputedStyle(el, pseudo));
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  return dom;
};

type ShellPart = {
  activeTab: number;
  ribbon: HTMLElement;
  buildTitle(): void;
  buildStatus(): void;
  buildRibbon(): void;
  buildStart(): void;
  refreshTabs(): void;
  foldedPanel(p: unknown): HTMLElement;
};

/** 셸 전체를 만들지 않고 제목 막대·상태 막대·시작 화면·파일 탭과 리본 모든 탭(탭마다 패널)을 그린다(menuname264 꼴). 리본 탭 수를 돌려준다 */
async function frame(app: App, root: HTMLElement): Promise<number> {
  const { Shell } = await import('../../src/app/ui/shell');
  const part = (cls: string, tag = 'div') => {
    const e = document.createElement(tag);
    e.className = cls;
    return e;
  };
  const ribbonTabs = part('ribbon-tabs');
  const ribbons = part('ribbons');
  const fileTabs = part('filetabs');
  const start = part('start');
  const status = part('statusbar');
  root.append(ribbonTabs, ribbons, fileTabs, start, status);
  const sh = Object.assign(Object.create(Shell.prototype) as object, {
    app,
    // 언어 바꿈(relang — 최근 문서 다시 그리기)은 이 시험 밖: 번역층 뿌리 밖의 요소에 단다
    root: document.createElement('div'),
    title: root.querySelector('.titlebar'),
    status,
    statusBtns: {},
    ribbonTabs,
    ribbon: part('ribbon'),
    fileTabs,
    start,
    startError: part('start-error'),
    recentClear: part('recent-clear', 'button'),
    recentList: part('recent', 'ul'),
    activeTab: 0,
    overlayMode: false,
    foldedPop: null,
    combos: null,
    refreshStatus() {},
    refreshRibbonState() {},
    afterRibbonCommand() {},
  }) as unknown as ShellPart;
  sh.buildTitle();
  sh.buildStatus();
  sh.buildStart();
  sh.refreshTabs();
  sh.buildRibbon();
  const tabs = ribbonTabs.children.length;
  for (let i = 0; i < tabs; i++) {
    sh.activeTab = i;
    sh.ribbon = part('ribbon');
    ribbons.append(sh.ribbon);
    sh.buildRibbon();
  }
  // 접힌 패널 단추(좁은 창 — jsdom은 폭이 0이라 접히지 않아 하나를 직접)
  ribbons.append(sh.foldedPanel({ title: '그리기', large: [{ label: '선', cmd: 'LINE', icon: 'line' }] }));
  return tabs;
}

const FIELD = 'input, select, textarea';
const CONTROLS = 'button, [role="button"], [role="tab"], [role^="menuitem"], a[href], input, select, textarea';
/** 값을 보이는 고르기 단추(보이는 글이 값 — 고르기 상자 꼴, 이름은 줄 이름표·뜻) */
const VALUE_BUTTONS = '.prop-color, .rprop-color, .as-scale-btn';
/** 요소 글(aria-hidden·drop 꼴을 뺀 글 마디, 빈칸은 하나로) */
const text = (el: Element | null, drop = ''): string => {
  if (!el) return '';
  const c = el.cloneNode(true) as Element;
  for (const x of c.querySelectorAll(`[aria-hidden="true"], script, style${drop ? `, ${drop}` : ''}`)) x.remove();
  return (c.textContent ?? '').replace(/\s+/g, ' ').trim();
};
/** 보이는 글: 입력 칸은 감싼 label의 글(칸 자신·다른 칸 뺌), 그 밖은 제 글 */
const shown = (el: HTMLElement): string => (el.matches(FIELD) ? text(el.closest('label'), `${FIELD}, button`) : text(el));
/** 접근 이름(이 앱의 칸 꼴만 셈): aria-labelledby → aria-label → 감싼 label(입력 칸) 또는 글 → title */
const accName = (el: HTMLElement): string => {
  const by = el.getAttribute('aria-labelledby');
  if (by) return by.split(/\s+/).map((id) => text(document.getElementById(id))).join(' ');
  const label = el.getAttribute('aria-label')?.trim();
  if (label) return label;
  return shown(el) || (el.getAttribute('title') ?? '');
};
/** 견줌 꼴: 소문자, 익힘 글자 「(A)」·「（A）」를 빼고 글자·숫자만 */
const squash = (s: string) =>
  s
    .toLocaleLowerCase()
    .replace(/[(（]\s*&?[a-z]\s*[)）]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
/** 셈 밖 글: 글자가 없는 기호·수(「▾」·「⋯」·「◀」), 라틴 글자 한 자 그림(「A」·「B」) */
const glyph = (s: string) => !/\p{L}/u.test(squash(s)) || /^[a-z]$/.test(squash(s));

describe('보이는 이름표가 접근 이름에 든다(WCAG 2.5.3 — 353차)', () => {
  it.each(LANGS)('%s: 앱 틀·도면 위 띠·비교 설정·문자 편집기·추가 각도 목록·입력 대화 상자에서 글이 보이는 누를 칸의 이름은 보이는 글을 담는다', async (lang, path) => {
    const dom = stubDom(path);
    const h = makeApp();
    const app = h.app;
    const root = document.getElementById('app')!;
    const tabs = await frame(app, root);
    // 응용프로그램 메뉴(메뉴 항목 — 글 + 단축키)
    root.querySelector<HTMLButtonElement>('button.app-button')!.click();
    // 도면 위 띠: 도면 비교(가져오기·내보내기·정보가 있는 꼴)와 그 설정 창, 참조 편집
    const viewEl = document.createElement('div');
    viewEl.className = 'drawing';
    root.append(viewEl);
    (app.view as unknown as { el: HTMLElement }).el = viewEl;
    const { CompareToolbar } = await import('../../src/app/compare-ui');
    const { compareSettings } = await import('../../src/app/compare-vars');
    const noop = () => {};
    const bar = new CompareToolbar(app, { sets: [], current: -1, busy: false, result: null, settings: compareSettings() }, { prev: noop, next: noop, importObjects: noop, exportSnapshot: noop, info: noop, close: noop });
    bar.openSettings();
    const { RefEditBar } = await import('../../src/app/refedit-ui');
    new RefEditBar(app, { add: noop, remove: noop, save: noop, discard: noop }).set('A', 1, true);
    // 극좌표 추가 각도 목록(DSETTINGS 극좌표 추적 쪽)
    const { polarAddEditor } = await import('../../src/app/polar-addlist');
    root.append(polarAddEditor([15], DEGREE_UNITS).el);
    // 여러 줄 문자 편집기 도구 모음 + 덧붙인 단추(속성 정의 편집 — textedit/entity.ts, 표 셀 — tablecmds.ts의 글 그대로)
    const { TextEditor } = await import('../../src/app/textedit/editor');
    const ed = new TextEditor(null, {
      mode: 'mtext',
      label: '시험',
      text: 'abc',
      height: 2.5,
      style: 'Standard',
      extra: [
        { label: '속성 정의...', title: '태그·프롬프트·기본값 편집', run: noop },
        { label: '모든 셀', title: '표의 모든 셀을 대화상자에서 고칩니다', run: noop },
      ],
    });
    const edited = ed.open();
    // 입력 대화 상자(ui/dom.ts form — 이름표 줄 + 칸, 바닥 단추)
    const { form } = await import('../../src/app/ui/dom');
    const asked = form('도면 특성', [
      { key: 'a', label: '이름', type: 'text', value: '' },
      { key: 'b', label: '주석', type: 'check', value: true },
      { key: 'c', label: '형식', type: 'select', value: 'dxf', options: [{ value: 'dxf', label: 'DXF' }] },
    ]);
    dispose = await installLocalization(root);
    await settle();
    await vi.waitFor(() => expect(document.documentElement.lang).toBe(lang), { timeout: 3000 });

    const checked: string[] = [];
    const left: string[] = [];
    let value = 0;
    for (const el of document.querySelectorAll<HTMLElement>(CONTROLS)) {
      if (el.closest('[hidden]') || el.matches('[type="hidden"], .language-list *')) continue;
      if (el.matches(VALUE_BUTTONS)) {
        value++;
        continue;
      }
      const vis = shown(el);
      if (!vis || glyph(vis)) continue;
      const name = accName(el);
      checked.push(vis);
      if (!squash(name).includes(squash(vis))) left.push(`${el.className || el.tagName.toLowerCase()}: 「${vis}」 ↔ 「${name}」`);
    }
    // 끝: 메뉴·편집기·대화 상자를 닫는다
    closeMenu();
    ed.cancel();
    expect(await edited).toBeNull();
    document.querySelector('.dialog')!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(await asked).toBeNull();

    expect(left).toEqual([]);
    // 눈멀지 않았다: 리본 탭이 여럿이고 본 칸이 많다(리본·메뉴·시작 화면·띠·편집기·대화 상자), 값 단추는 셈 밖으로 셌다
    expect(tabs).toBeGreaterThan(5);
    expect(checked.length).toBeGreaterThan(150);
    expect(value).toBeGreaterThan(0);
    // 고친 칸(353차)이 본 칸에 들었다 — 화면 언어 글로
    for (const k of ['확인', '속성 정의...', '가져오기', '변경 사항 저장', '파일 열기']) expect(checked, k).toContain(lang === 'ko' ? k : translate(k, lang));
  });
});

const SRC = new URL('../../src/', import.meta.url);
/** src 아래 .ts 파일(경로는 src/ 뒤) */
const sources = (dir = SRC, out: [string, string][] = []): [string, string][] => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) sources(new URL(`${e.name}/`, dir), out);
    else if (e.name.endsWith('.ts')) {
      const u = new URL(e.name, dir);
      out.push([fileURLToPath(u).split('/src/').pop()!, readFileSync(u, 'utf8')]);
    }
  }
  return out;
};

/** 식 하나: 작은따옴표 리터럴, 템플릿 리터럴(중첩 없음), 이름·속성·첨자 */
const EXPR = String.raw`'(?:[^'\\\n]|\\.)*'|\`[^\`]*\`|[\w.[\]]+`;
const LITERAL = /^'(?:[^'\\\n]|\\.)*'$/;
const unq = (s: string) => s.slice(1, -1).replace(/\\(.)/g, '$1');

describe('대화 상자 확인 칸·라디오: 감싼 label 글을 aria-label이 담는다(소스 글 — 353차)', () => {
  it('짝마다 같은 식이거나 두 리터럴의 다섯 언어 번역이 담는다 — 그 밖의 꼴 0', () => {
    const pairs: string[] = [];
    const fail: string[] = [];
    const odd: string[] = [];
    let same = 0;
    for (const [file, src] of sources()) {
      if (!file.startsWith('app/')) continue;
      // 이름을 다는 정의: 직접(const x = h('input', { type: 'checkbox'|'radio', …, 'aria-label': 식 })) · 도움 함수(const ck = (label: string, …) => { const c = h('input', { type: 'checkbox', 'aria-label': label }) …) 부름
      const defs: { v: string; at: number; aria: string }[] = [];
      // 속성 글에 든 템플릿 자리(`${…}`)의 중괄호는 넘긴다
      for (const m of src.matchAll(/const (\w+) = h\('input', \{((?:[^{}]|\$\{[^}]*\})*)\}\)/g)) {
        if (!/type: '(?:checkbox|radio)'/.test(m[2]!)) continue;
        const a = new RegExp(String.raw`'aria-label': (${EXPR})`).exec(m[2]!);
        if (a) defs.push({ v: m[1]!, at: m.index!, aria: a[1]! });
      }
      for (const m of src.matchAll(/const (\w+) = \((\w+): string[^)]*\) => \{\s*const \w+ = h\('input', \{ type: 'checkbox', 'aria-label': (\w+) \}\)/g)) {
        if (m[2] !== m[3]) continue;
        for (const c of src.matchAll(new RegExp(String.raw`const (\w+) = ${m[1]}\(('(?:[^'\\\n]|\\.)*')`, 'g'))) defs.push({ v: c[1]!, at: c.index!, aria: c[2]! });
      }
      // 감싼 label: h('label', {…}, 칸, 글) · h('label', {…}, h('span', {}, 글), 칸)
      const wraps: { v: string; at: number; shown: string }[] = [];
      for (const m of src.matchAll(new RegExp(String.raw`h\('label', \{[^}]*\}, (\w+), (${EXPR})\)`, 'g'))) wraps.push({ v: m[1]!, at: m.index!, shown: m[2]! });
      for (const m of src.matchAll(new RegExp(String.raw`h\('label', \{[^}]*\}, h\('span', \{\}, (${EXPR})\), (\w+)\)`, 'g'))) wraps.push({ v: m[2]!, at: m.index!, shown: m[1]! });
      for (const w of wraps) {
        // 그 칸의 정의: 앞에서 가장 가까운 같은 이름(함수마다 같은 이름 c·cb를 다시 쓴다)
        const d = defs.filter((x) => x.v === w.v && x.at < w.at).at(-1);
        if (!d) continue;
        const tag = `${file} ${w.v}: ${d.aria} ↔ ${w.shown}`;
        pairs.push(tag);
        if (d.aria === w.shown) {
          same++;
          continue;
        }
        if (!LITERAL.test(d.aria) || !LITERAL.test(w.shown)) {
          odd.push(tag);
          continue;
        }
        for (const [lang] of LANGS) {
          const t = (s: string) => (lang === 'ko' ? s : translate(s, lang));
          const [name, vis] = [t(unq(d.aria)), t(unq(w.shown))];
          if (!squash(name).includes(squash(vis))) fail.push(`${lang} ${file} ${w.v}: 「${vis}」 ↔ 「${name}」`);
        }
      }
    }
    expect(fail).toEqual([]);
    expect(odd).toEqual([]);
    // 눈멀지 않았다: 같은 식(도움 함수 안 label·같은 리터럴)과 리터럴 짝(익힘 글자 「(A)」 붙은 label)을 함께 찾는다
    expect(same).toBeGreaterThan(5);
    expect(pairs.length).toBeGreaterThan(15);
    for (const k of ["app/refedit-ui.ts rAuto: '모든 중첩된 객체 자동 선택' ↔ '모든 중첩된 객체 자동 선택(A)'", "app/laywalk.ts restore: '종료 시 복원' ↔ '종료 시 복원(R)'"]) expect(pairs).toContain(k);
  });
});

/**
 * src의 'aria-label' 자리 수(파일마다 — 353차 감사 표의 216줄·217자리 − 353차가 뗀 둘: 시작 화면 끌어 놓기 칸·참조 편집 띠 단추 도움 함수).
 * 새 자리가 생기면: 글이 보이는 칸이면 그 이름이 보이는 글을 담는지(다섯 언어 — 위 두 시험의 꼴), 아이콘만 있는 칸·이름표 없는 입력 칸이면 셈 밖 — 보고 수를 고친다.
 * 434차(WCAG 1.1.1 — tests/app/nontext434) +8, 모두 셈 밖: 미리보기 캔버스 넷(blockinsert·dimstyle 둘·styledlg)·주석 표지 그림(styledlg)·기호 단추 ▲▼(cadstandards)·도면 캔버스(view.ts).
 */
const ARIA_SITES: Record<string, number> = {
  // 790차 넷, 모두 셈 밖: 파일 목록의 이름, 규칙을 지우는 기호 단추, 묶음 제목 아래의 고르기, 진행 막대
  'app/batch-ui.ts': 4,
  // 791차 넷, 모두 셈 밖: 도면 목록의 이름, 거르기와 차례 고르기, 짝 고르기(옆의 보이는 글과 같다), 진행 막대. 796차 하나: 네모 묶음의 이름(보이는 글과 같다)
  'app/compareset-ui.ts': 5,
  // 796차 셋, 모두 셈 밖: 그림을 굴리는 칸의 이름, 글 고르기(위의 보이는 글과 같다), 줄이고 키우는 기호 단추
  'app/titlepick-ui.ts': 3,
  // 793차 둘, 모두 셈 밖: 도면 목록의 이름, 진행 막대
  // 799차 셋, 모두 셈 밖: 고르는 네모(이름 = 「고치기: 갈래 번호」), 그대로 두기 · 다시 보기(보이는 글로 시작), 고친 도면 묶음의 이름
  // 809차 하나 더: 부호가 놓인 다른 도면으로 가는 단추(보이는 글이 이름에 든다)
  'app/checkset-ui.ts': 6,
  // 795차, 모두 셈 밖: 도면 목록, 새 이름의 칸(보이는 글은 화살표뿐), 이름의 규칙, 고르기들(묶음의 제목과 같은 글), 진행 막대
  'app/sendset-ui.ts': 5,
  // 797차 다섯, 모두 셈 밖: 도면 목록, 진행 막대, 그림을 굴리는 칸, 줄이고 키우는 기호 단추, 고르기들(앞의 보이는 글과 같다)
  'app/modelsheets-ui.ts': 5,
  // 798차 열, 모두 셈 밖: 그림의 묶음 · 나눈 선과 귀(그림 단추 — 이름이 곧 무엇인지), 고르기들과 칸들(앞의 보이는 글과 같거나 어느 방의 것인지 말한다), 목록 · 산출식 · 진행 막대
  // 821차 +2: 대지의 넓이(보이는 이름 그대로)와 연면적에 넣을 층의 묶음
  'app/basis-ui.ts': 12,
  // 794차 여덟, 모두 셈 밖: 도면 목록 · 묶음 셋(셀 것 · 넣을 것 · 나눌 속성) · 표의 이름, 단위와 배율(옆의 보이는 글과 같다), 진행 막대
  'app/qtyset-ui.ts': 8,
  // 792차 여섯, 모두 셈 밖: 도면 목록 · 표 · 바꿀 곳의 이름, 표의 칸(이름 = 열의 태그), 규칙을 지우는 기호 단추, 진행 막대
  // 801차 여덟, 모두 셈 밖: 자리의 목록 · 만들 배치의 표와 그림의 이름, 줄마다의 네모와 단추(어느 자리의 것인지 — 보이는 글이 이름에 든다), 표의 칸
  'app/layoutset-ui.ts': 8,
  // 800차: 두 말 도면의 목록 · 표 · 옮긴 글의 칸 · 살펴볼 것 · 진행 막대(보이는 글과 같거나 보이는 이름이 없는 칸)
  'app/wordset-ui.ts': 5,
  'app/titleset-ui.ts': 6,
  'app/annot2-leader.ts': 1,
  'app/annot2-misc.ts': 3,
  'app/annoscale-palette.ts': 3,
  'app/annoscale-status.ts': 4,
  'app/arctext.ts': 2,
  'app/assocarray-ui.ts': 2,
  'app/blkcmds-palette.ts': 5,
  'app/blockinsert.ts': 1,
  'app/cadstandards.ts': 4,
  'app/commandline.ts': 1,
  // 797차 하나, 셈 밖: 비교할 공간 고르기(보이는 글은 고른 값 — aria-label이 무엇을 고르는지 말한다)
  'app/compare-ui.ts': 12,
  'app/comparelist-panel.ts': 9,
  'app/constraints.ts': 3,
  'app/copytolayer.ts': 1,
  'app/designcenter.ts': 5,
  'app/dimstyle.ts': 10,
  'app/dynblock.ts': 2,
  'app/editcmds2-image.ts': 1,
  'app/editcmds2-qp.ts': 6,
  'app/express-draw.ts': 1,
  'app/fieldcmds.ts': 6,
  'app/i18n.ts': 4,
  'app/laytrans.ts': 1,
  'app/layerfilter-ui.ts': 16,
  // 783차: 판·범위·단위·다시 세기·접기·닫기와, 줄 펴기(aria-labelledby로 도면층 이름을 잇는다). 784차 +1: 표 넣기(그림 단추)
  'app/layerqty-panel.ts': 8,
  'app/layerstate-ui.ts': 4,
  'app/layertools-ui.ts': 1,
  'app/laywalk.ts': 2,
  'app/mgr-ui.ts': 5,
  'app/mlinecmds.ts': 6,
  'app/options.ts': 1,
  'app/polar-addlist.ts': 4,
  'app/refedit-ui.ts': 8,
  // 777차: 판·목록·설정(778차, 단위 칸이 옮겨 간 자리)·접기·닫기의 이름과 줄마다 번호를 든 이름 셋(「1」 ↔ 「1번 방 보기」 — 보이는 번호가 이름에 든다)
  // 779차 둘 더: 앞 목록의 띠와 고르는 칸(둘 다 「앞 목록」 — 칸에 보이는 글은 고른 값)
  // 802차: 접기 · 닫기는 그림뿐, 판과 도면층 묶음의 이름, 표의 칸(쪽 · 줄), 읽지 못한 자리의 번호 단추(이름에 그 번호가 든다)
  'app/plandim-ui.ts': 6,
  // 803차: 닫기와 줄 빼기는 그림뿐, 판과 고르는 칸의 이름, 한 이름표에 칸이 둘인 것(시작 번호 · 자릿수 · 실제 좌표), 목록의 칸(그 점의 번호), 자리로 가는 단추와 경계표 단추(보이는 글이 이름에 든다)
  // 804차 둘: 경계의 첫 귀와 도는 방향(한 이름표에 칸이 둘), 「이 차례로 번호 매기기」(보이는 글이 이름에 든다)
  'app/pointset-ui.ts': 18,
  // 804차: 판과 닫기, 수량의 표, 줄의 단추(보이는 글이 이름에 든다), 번호 단추, 높이와 이름의 칸, 빼기는 그림뿐
  // 810차 하나 더: 세지 않은 도면층의 단추(그 이름이 보이고, 이름에 든다)
  'app/runqty-ui.ts': 11,
  // 805차: 판과 닫기(그림뿐), 구르는 표의 이름
  'app/terrain-ui.ts': 4,
  // 806차: 목록과 진행 막대, 구름을 합치는 단추(번호를 든 이름), 도면마다의 내용 칸과 열기
  // 808차 하나 더: 구름을 그림에서 보는 단추(번호를 든 이름)
  'app/reviseset-ui.ts': 6,
  // 808차: 그림의 이름, 축소와 확대(그림뿐), 배치 고르기
  'app/revisepic.ts': 3,
  // 808차: 판과 닫기, 진행, 개수의 표, 줄과 번호의 단추(보이는 글이 이름에 든다), 비슷한 것의 까닭을 든 단추, 켜는 칸과 이름의 칸, 빼기는 그림뿐
  // 809차 하나 더: 바꿀 블록 고르기(보이는 이름표의 글이 이름에 든다)
  // 810차 하나 더: 글을 속성으로 하는 칸(어느 기호의 것인지를 앞에 붙임)
  // 811차 둘 뺌: 모은 도면을 빼기와 구르는 표의 이름은 manyfiles-ui.ts로
  'app/symbolcount-ui.ts': 16,
  // 810차: 판과 닫기, 진행, 표, 잰 값과 번호의 단추(보이는 글이 이름에 든다), 종류의 이름과 크기의 칸, 구역의 이름, 그려진 크기의 이름, 빼기는 그림뿐
  'app/parking-ui.ts': 14,
  // 809차: 부호와 개수의 열, 같은 층의 수(보이는 이름표의 글이 이름에 든다)
  'app/checkcross-ui.ts': 2,
  // 806차: 모은 도면을 빼기(그림뿐)와 구르는 표의 이름(811차에 배관 · 기호 · 주차 구획의 것을 하나로)
  'app/manyfiles-ui.ts': 2,
  // 811차: 판과 닫기(그림뿐), 단의 표, 그려진 계단의 번호 단추(보이는 번호가 이름에 든다)
  'app/stairs-ui.ts': 5,
  // 812차: 판과 닫기(그림뿐), 구르는 표
  'app/sewer-ui.ts': 4,
  // 813차: 판과 닫기(그림뿐), 구르는 표
  'app/rebar-ui.ts': 4,
  // 815차: 판과 닫기(그림뿐), 구르는 표, 줄의 부호(보이는 부호에 단면을 덧붙임)와 보마다의 번호(보이는 번호 앞에 부호)
  'app/frame-ui.ts': 7,
  // 832차 +1: 규격마다 시킬 길이의 칸(보이는 규격 뒤에 말)
  'app/steel-ui.ts': 8,
  // 816차: 판과 닫기(그림뿐), 구르는 표, 번호 단추(보이는 번호 앞에 까닭), 모르는 자리를 정하는 묶음과 줄 이름 읽기 / 마감표가 든 도면 고르기
  'app/wallqty-ui.ts': 6,
  // 818차: 판과 닫기(그림뿐), 구르는 표, 단가표의 칸, 파일 칸, 줄(품명과 규격), 물량이 온 자리(보이는 글 뒤에 도면과 기능), 공종의 이름 칸과 앞뒤 화살표, 이름 읽기
  // 832차 +6: 구역마다 보기(보이는 이름 뒤에 말), 그 구역만 볼 때의 줄, 구역의 이름 칸(보이는 번호와 함께)과 앞뒤 화살표와 빼기
  'app/bill-ui.ts': 18,
  'app/billdiff-ui.ts': 7,
  // 835차 +2: 층마다의 표(구르는 묶음), 뜨거나 겹친 벽의 수의 단추(보이는 수 앞에 무엇인지)
  'app/bim-ui.ts': 8,
  // 819차: 판과 닫기(그림뿐), 벽마다의 그림 묶음, 모르는 자리의 단추(보이는 글 앞에 무엇인지), 개구부 하나의 묶음, 이름 읽기
  // 820차 +1: 어느 방의 것인지 고르는 단추(보이는 방의 이름 앞에 전개도의 이름)
  'app/elev-ui.ts': 7,
  // 820차: 판과 닫기(그림뿐), 면의 묶음, 벽을 바닥에 맞추는 단추(보이는 글 앞에 어느 둘인지), 이름 읽기
  'app/tile-ui.ts': 5,
  // 822차: 판과 닫기(그림뿐), 자리로 가는 번호 단추(보이는 수로 끝나는 이름), 묶음을 보는 분전반의 회로로 정하는 단추(보이는 글 앞에 어느 묶음인지), 이름 읽기. 823차 +1: 하위 분전반을 보는 단추(보이는 이름이 든 이름)
  'app/circuit-ui.ts': 6,
  // 823차: 판과 닫기(그림뿐), 자리로 가는 번호 단추(보이는 수로 끝나는 이름), 있던 등을 지우고 넣는 단추(지울 수), 조명률 표의 칸(기구의 이름), 이름 읽기
  'app/light-ui.ts': 6,
  // 824차: 닫기와 판의 이름, 볼 것의 고르기, 번호와 「가기」 단추(보이는 글이 이름에 듦), 기호마다의 거리 칸. 825차 +3: 고른 선 · 문 · 카메라로 「가기」(보이는 글이 이름에 듦). 826차 +1: 더할 자리와 덮지 못하는 데로 「가기」와 번호(보이는 글이 이름에 듦)
  'app/cover-ui.ts': 12,
  // 817차: 판과 닫기(그림뿐), 구르는 표, 번호 단추(보이는 번호 앞에 까닭), 줄(부호와 크기)과 하나하나(부호와 번호), 줄 이름 읽기
  'app/slab-ui.ts': 7,
  // 827차: 닫기와 판의 이름, 줄의 묶음, 면 · 선 · 까닭의 번호 단추와 자재 지우기(보이는 글이 이름에 듦). 828차 +3: 둘레의 변의 단추(보이는 글이 이름에 듦)와 처마 · 물매의 칸
  'app/roof-ui.ts': 11,
  // 828차: 닫기와 판의 이름, 줄의 묶음, 면과 떨어진 데의 번호 단추, 켜 지우기, 읽은 것과 면의 단추와 자재의 칸(보이는 글이 이름에 듦)
  'app/pave-ui.ts': 9,
  // 829차: 닫기와 판의 이름, 줄의 묶음, 까닭마다의 방과 자리의 단추, 문과 창과 벽의 단추와 그 높이 · 갈래의 칸(보이는 글이 이름에 듦)
  'app/coat-ui.ts': 12,
  // 830차: 닫기와 판의 이름, 줄의 묶음, 까닭마다의 방과 기구의 단추, 기구의 크기 칸, 줄을 맞추는 단추(보이는 글이 이름에 듦)
  'app/ceil-ui.ts': 7,
  'app/roomstuff-ui.ts': 1,
  'app/roompanel.ts': 10,
  // 787차: 마감 물량 묶음과 모르는 자리를 묻는 묶음의 이름, 줄마다 번호를 든 이름(「천장 높이」 ↔ 「1번 방의 천장 높이」)
  'app/roomfin-ui.ts': 3,
  // 778차: 설정 묶음의 이름·도면층 찾기(나머지 칸은 감싼 label이 이름)
  'app/roomset.ts': 2,
  'app/tablecell-palette.ts': 5,
  'app/tablecmds.ts': 5,
  'app/textedit/editor.ts': 9,
  'app/textedit/palette.ts': 6,
  'app/textedit/styledlg.ts': 15,
  'app/transmit.ts': 5,
  'app/ui/colorpick.ts': 3,
  'app/ui/dom.ts': 7,
  'app/ui/mobileview.ts': 7,
  'app/ui/palettes.ts': 16,
  'app/ui/shell.ts': 19,
  'app/view.ts': 1,
  'app/xcompare.ts': 1,
};

describe("src의 'aria-label' 자리는 353차 표 그대로(새 자리는 보고 수를 고친다)", () => {
  it('파일마다 자리 수가 표와 같다', () => {
    const got = Object.fromEntries(
      sources()
        .map(([f, s]) => [f, (s.match(/'aria-label'/g) ?? []).length] as const)
        .filter(([, n]) => n > 0)
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    );
    expect(got).toEqual(ARIA_SITES);
    expect(Object.values(ARIA_SITES).reduce((a, b) => a + b, 0)).toBe(555);
  });
});
