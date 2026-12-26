// @vitest-environment jsdom
/**
 * 448차: id 참조 무결성 감사(WCAG 4.1.2 이름·역할·값(A)·1.3.1 정보와 관계(A) — NC 326·STEP 337·SKP 340차와 같은 주제). 표는 docs/CHANGELOG.md 448차 절.
 * 칸의 이름·설명·이음(aria-labelledby·aria-describedby·aria-controls·aria-owns·aria-activedescendant·aria-errormessage·aria-details·label[for]·input[list]·
 * td[headers]·[form]·[popovertarget]·쪽 안 href="#…")은 id로 다른 요소를 가리킨다 — 가리킨 id가 문서에 없으면 이름·설명이 말없이 비고, 같은 id가 둘이면
 * 화면 낭독기가 엉뚱한 요소를 읽는다.
 *  가) 정적 표: src/app·src/editor.ts에서 그 속성을 두는 자리(주석 줄 밖 — 파일마다 속성별 셈, REF_TABLE)를 고정한다. 새 자리는 그 대상과 함께 표에 더한다.
 *  나) 실제 앱(진짜 시작 길 startEditor — structure428·landmarks446 꼴 가짜)에서 상태마다 ① 문서 안 같은 id 0, ② 가리킨 id마다 요소가 있음(list는 datalist),
 *      ③ aria-activedescendant가 그 위젯(또는 그 위젯의 aria-controls·aria-owns가 가리킨 것) 안, ④ label[for]가 레이블 받는 요소,
 *      ⑤ 같은 상자를 닫았다 다시 열기·상자 위에 상자·단추 든 알림 셋·치수 칸 오류를 탭을 오가며 다시 낼 때도 ①②,
 *      ⑥ 숨은 대상(hidden·aria-hidden·그 상태 CSS 숨김 — 접근 이름·설명 셈에는 쓰여 어김이 아님)은 표(HIDDEN_TARGETS — 번호는 N)로만.
 *      도면 캔버스(view.ts — 시험은 가짜 화면)의 aria-describedby가 가리키는 두 id는 도면이 열린 상태마다 꼭 하나씩 있는지 따로 본다.
 *  다) site-kit 겹침: site-kit 요소 id(언어 메뉴·방문 통계)·index.html id와 앱이 글자로 만드는 id가 겹치지 않는다.
 *  라) 스스로 확인: 작은 DOM에서 셈이 ①~④·쪽 안 링크 어김을 모두 잡고 숨은 대상을 가른다.
 * 어긴 것은 모두 모아 한 번에 낸다(상태·속성·id). 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { newFilter } from '../../src/app/layerfilter-ui';
import { CHUNK_TEXT } from '../../src/app/openerror';
import { refEditDialog } from '../../src/app/refedit-ui';
import { pickColor } from '../../src/app/ui/colorpick';
import { closeMenu, form, toast, undoToast } from '../../src/app/ui/dom';
import type { Shell } from '../../src/app/ui/shell';
import { startEditor } from '../../src/editor';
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
    aiming = false;
    setLoadPreview(): void {}
    zoomCenter(): void {}
    panWorld(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(structure428·landmarks446 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(_name: string, doc: unknown) {
      return { docId: ++docId, doc, readMs: 0, model: { ms: 0 } };
    }
    // 공간 그리기(블록 편집기)는 곧바로 끝난다 — 장면은 짓지 않는다(landmarks446 꼴)
    override async build(): Promise<never> {
      return {} as never;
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

// ---------------------------------------------------------------------------
// 가) 정적 표
// ---------------------------------------------------------------------------

/**
 * 가리키는 자리 표(448차 셈 — 39자리·16파일, 그 뒤 더한 자리는 줄 끝 주석): 「파일 속성 자리 수」. 주석 줄 밖에서 h() 속성(`'aria-…':`)·setAttribute·h('input')의 list 짧은 꼴을 센다
 * (removeAttribute·getAttribute·hasAttribute는 셈 밖). 대상: 아래 줄 끝 주석(만드는 자리 — 번호 꼴·고정 글·임의 꼴)
 */
const REF_TABLE = [
  'src/app/aliasedit.ts list 1', // mgr-cmds-<임의>
  'src/app/basis-ui.ts list 2', // ab-uses · ab-floors · ab-layers(798차 — 창 하나에 하나씩, 창과 함께 만든다)
  'src/app/compareset-ui.ts aria-controls 1', // cs-detail-N(791차 — 줄마다 번호, 줄과 함께 만든다)
  'src/app/compareset-ui.ts aria-describedby 2', // cs-name-N(「자세히」가 어느 도면의 것인지)과 cs-state-N(줄 단추의 결과)
  'src/app/compareset-ui.ts aria-labelledby 1', // cs-before · cs-after(두 칸의 제목)
  'src/app/checkset-ui.ts aria-controls 1', // ck-detail-N(793차 — 줄마다 열쇠, 줄과 함께 만든다)
  'src/app/checkset-ui.ts aria-describedby 2', // ck-name-N(「자세히」가 어느 도면이나 갈래의 것인지)과 ck-state-N(줄 단추의 결과)
  'src/app/qtyset-ui.ts aria-describedby 2', // qs-name-N(단위와 배율의 칸이 어느 도면의 것인지 — 줄과 함께 만든다, 794차)
  'src/app/sendset-ui.ts aria-controls 1', // sd-detail-N(795차 — 줄마다 번호, 줄과 함께 만든다)
  'src/app/sendset-ui.ts aria-describedby 2', // sd-name-N(새 이름의 칸과 「자세히」가 어느 도면의 것인지 — 줄과 함께 만든다, 795차)
  'src/app/sendset-ui.ts aria-labelledby 1', // sd-name-N(보낼 도면을 고르는 네모의 이름, 795차)
  'src/app/wordset-ui.ts aria-controls 1', // ws-detail-N(800차 — 줄마다 번호, 줄과 함께 만든다)
  'src/app/wordset-ui.ts aria-describedby 4', // 807차 +1: 「이 글로 맞추기」가 가리키는 ws-src-N. 801차 +1: 줄을 나누는 칸이 가리키는 ws-src-N. ws-name-N(「자세히」가 어느 도면의 것인지)과 ws-src-N · ws-bad-N(옮긴 글의 칸이 어느 원문의 것이고 표시가 어떻게 다른지 — 줄과 함께 만든다)
  'src/app/wordset-ui.ts aria-labelledby 2', // ws-name-N(낼 도면을 고르는 네모)과 ws-src-N(옮길 줄을 고르는 네모)
  'src/app/titleset-ui.ts aria-controls 1', // ts-detail-N(792차 — 줄마다 번호, 줄과 함께 만든다)
  'src/app/titleset-ui.ts aria-describedby 2', // ts-name-N(「자세히」가 어느 도면의 것인지)과 ts-row-N-핸들(표의 칸이 어느 줄의 것인지 — 줄과 함께 만든다)
  'src/app/titleset-ui.ts aria-labelledby 2', // ts-name-N(낼 도면을 고르는 네모의 이름)과 ts-row-N-핸들(채울 줄을 고르는 네모의 이름)
  'src/app/reviseset-ui.ts aria-controls 1', // rv-detail-N(806차 — 줄마다 번호, 줄과 함께 만든다)
  'src/app/reviseset-ui.ts aria-describedby 1', // rv-name-N(「자세히」가 어느 도면의 것인지)
  'src/app/batch-ui.ts aria-controls 1', // bt-detail-N(790차 — 줄마다 번호, 줄과 함께 만든다)
  'src/app/batch-ui.ts aria-describedby 1', // bt-name-N(「자세히」가 어느 파일의 것인지)
  'src/app/batch-ui.ts aria-labelledby 1', // bt-name-N(고르는 네모의 이름 = 파일 이름)
  'src/app/commandline.ts aria-describedby 1', // cmd-prompt-N
  'src/app/comparelist-panel.ts aria-activedescendant 1', // cl-row-N(785차 — 보이는 줄만 그리는 목록의 키보드가 있는 줄, 그리지 않았으면 removeAttribute)
  'src/app/designcenter.ts aria-activedescendant 1', // dc-opt-N(573차 — 내용 목록 활성 항목, 이름마다 번호; 없으면 removeAttribute)
  'src/app/dimstyle.ts aria-activedescendant 1', // dsm-opt-N(576차 — 치수 스타일 관리자 스타일 목록 활성 항목 = 고른 줄, 열쇠마다 번호; 숨으면 removeAttribute)
  'src/app/dimstyle.ts aria-describedby 1', // ds-error-<변수>(틀린 칸일 때만)
  'src/app/express-draw.ts aria-activedescendant 1', // cdo-opt-N(577차 — CDORDER 색 순서 목록 활성 항목 = 고른 줄, 색 열쇠마다 번호; 없으면 removeAttribute)
  'src/app/express-draw.ts aria-labelledby 1', // cdo-note
  'src/app/filecmds-layout.ts aria-labelledby 1', // wz-<묶음>-t
  'src/app/layerfilter-ui.ts aria-labelledby 2', // lf-prev-t·lf-def-t
  'src/app/layerfilter-ui.ts list 1', // lf-dl-lt·lf-dl-ps·lf-dl-name(숨은 묶음)
  'src/app/layerqty-panel.ts aria-labelledby 1', // lq-open-N lq-name-N(783차 — 펴는 단추의 이름 뒤에 그 줄의 도면층 이름)
  'src/app/layertools-ui.ts aria-activedescendant 1', // ltx-opt-<목록 번호>-N(575차 — 도면층 도구 목록 PickList 활성 항목, 열쇠마다 번호; 없으면 removeAttribute)
  'src/app/mgr-ui.ts list 1', // BLOCK 상자 mgr-blocknames-<임의>
  'src/app/polar-addlist.ts aria-activedescendant 1', // polar-add-N-i
  'src/app/refedit-ui.ts aria-controls 2', // re-page-N-k
  'src/app/refedit-ui.ts aria-labelledby 2', // re-tab-N-k
  'src/app/roomfin-ui.ts aria-describedby 1', // rm-high-bad · rm-tall-bad-<줄>(787차 — 틀린 높이일 때만, 까닭 글은 칸과 함께 만든다)
  'src/app/roomset.ts aria-describedby 3', // rm-ends-help(막히지 않은 벽 끝의 설명)·rm-gap-help(막을 틈의 설명)·rm-gap-bad(틀린 수일 때만)
  'src/app/textedit/styledlg.ts aria-activedescendant 1', // tsd-opt-N(576차 — 문자 스타일 상자 스타일 목록 활성 항목 = 고른 줄, 이름마다 번호; 숨으면 removeAttribute)
  'src/app/ui/colorpick.ts aria-labelledby 1', // cp-picked
  'src/app/ui/dom.ts aria-describedby 3', // toast-text-N 둘·form-error-N
  'src/app/ui/dom.ts aria-labelledby 1', // 메뉴 — 연 단추 id 또는 menu-name-N
  'src/app/ui/dom.ts list 1', // form-list-N
  'src/app/ui/palettes.ts aria-controls 1', // palette-panel
  'src/app/ui/palettes.ts aria-describedby 1', // prop-hint-N
  'src/app/ui/palettes.ts aria-labelledby 4', // palette-tab-<탭>·pal-sN 둘·palette-tab-<탭>(표)
  'src/app/ui/shell.ts aria-controls 1', // ribbon-panel
  'src/app/ui/shell.ts aria-describedby 2', // ribbon-panel-title-T-I·ribbon-pop-title(같은 이름 단추)·recent-meta-i
  'src/app/ui/shell.ts aria-labelledby 5', // ribbon-tab-i·ribbon-panel-title-T-I·start-recent-title·info-kN·info-kinds
  'src/app/util2-select.ts list 2', // u2-qs-values·u2-fi-values
  'src/app/view.ts aria-describedby 1', // filetab-current·layouttab-current
  'src/editor.ts aria-labelledby 2', // help-ops·help-cmds
];

const SITE_ATTRS: [string, RegExp][] = [
  ...['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'aria-errormessage', 'aria-details', 'aria-flowto', 'headers', 'form'].map(
    (a): [string, RegExp] => [a, new RegExp(`'${a}'\\s*:|setAttribute\\('${a}'`, 'g')],
  ),
  ['for', /'for'\s*:|htmlFor|setAttribute\('for'/g],
  ['list', /setAttribute\('list'|h\('input', \{[^}]*[{ ,]list[,}:]/g],
  ['popovertarget', /popovertarget|popoverTarget/g],
];

function walk(d: string): string[] {
  return readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.ts') ? [join(d, e.name)] : []));
}
const APP_FILES = [...walk(join(ROOT, 'src/app')), join(ROOT, 'src/editor.ts')];
const comment = (line: string) => /^\s*(\/\/|\*|\/\*)/.test(line);

function refTable(): string[] {
  const out: string[] = [];
  for (const f of APP_FILES) {
    const counts = new Map<string, number>();
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      if (comment(line)) continue;
      for (const [attr, re] of SITE_ATTRS) {
        const n = line.match(re)?.length ?? 0;
        if (n) counts.set(attr, (counts.get(attr) ?? 0) + n);
      }
    }
    for (const [attr, n] of counts) out.push(`${relative(ROOT, f)} ${attr} ${n}`);
  }
  return out.sort();
}

/** 도면 캔버스가 aria-describedby로 가리키는 id(view.ts 글 그대로 — 시험의 가짜 화면은 캔버스가 없다) */
const VIEW_REFS = (/glCanvas\.setAttribute\('aria-describedby', '([^']+)'\)/.exec(readFileSync(join(ROOT, 'src/app/view.ts'), 'utf8'))?.[1] ?? '').split(/\s+/).filter(Boolean);

// ---------------------------------------------------------------------------
// 셈
// ---------------------------------------------------------------------------

const REF_ATTRS = ['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'aria-errormessage', 'aria-details', 'aria-flowto', 'for', 'list', 'headers', 'form', 'popovertarget'] as const;
/** 그 뜻의 요소에 둘 때만 id 참조(다른 요소의 같은 이름 속성은 셈 밖) */
const REF_HOST: Partial<Record<(typeof REF_ATTRS)[number], string>> = {
  for: 'label, output',
  list: 'input',
  headers: 'td, th',
  form: 'button, fieldset, input, object, output, select, textarea',
  popovertarget: 'button, input',
};
/** 레이블을 받는 요소(HTML labelable — 숨은 input 빼고) */
const LABELABLE = new Set(['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'METER', 'OUTPUT', 'PROGRESS']);

type Mode = 'edit' | 'view';
let mode: Mode = 'edit';
/** 그 상태에서 styles.css가 숨기는 칸(jsdom은 CSS를 풀지 않는다 — landmarks446 CSS_HIDDEN과 같다) */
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
function shown(el: Element): boolean {
  if (!el.isConnected) return false;
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (e instanceof HTMLElement && (e.hidden || e.hasAttribute('inert') || e.style.display === 'none')) return false;
    if (e.getAttribute('aria-hidden') === 'true') return false;
    const at = e;
    if (CSS_HIDDEN[mode].some((s) => at.matches(s))) return false;
  }
  return true;
}
const squash = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
const tag = (el: Element) => {
  const cls = el.getAttribute('class');
  return `${el.tagName.toLowerCase()}${cls ? `.${cls.trim().split(/\s+/)[0]}` : ''}「${squash(el.textContent).slice(0, 24)}」`;
};
/** 숨은 대상 표의 열쇠 — 번호는 N(알림·상자 번호가 실행마다 다름) */
const norm = (id: string) => id.replace(/\d+/g, 'N');

interface Audit {
  fails: string[];
  hidden: string[];
  refs: number;
  active: number;
  lists: number;
  labels: number;
}

/** scope 안 ①~④·쪽 안 링크. view: 도면이 열려 캔버스 설명 두 id가 하나씩 있어야 함 */
function audit(scope: ParentNode, state: string, view: boolean): Audit {
  const a: Audit = { fails: [], hidden: [], refs: 0, active: 0, lists: 0, labels: 0 };
  const byId = new Map<string, Element[]>();
  for (const el of scope.querySelectorAll('[id]')) byId.set(el.id, [...(byId.get(el.id) ?? []), el]);
  for (const [id, els] of byId) if (els.length > 1) a.fails.push(`${state}: ① 같은 id 「${id}」 ${els.length}개 — ${els.map(tag).join('·')}`);
  const one = (id: string): Element | null => byId.get(id)?.[0] ?? null;
  for (const attr of REF_ATTRS)
    for (const el of scope.querySelectorAll(`[${attr}]`)) {
      const host = REF_HOST[attr];
      if (host && !el.matches(host)) continue;
      for (const id of (el.getAttribute(attr) ?? '').trim().split(/\s+/).filter(Boolean)) {
        a.refs++;
        const t = one(id);
        if (!t) {
          a.fails.push(`${state}: ② ${attr}="${id}" — 가리킬 요소 없음(${tag(el)})`);
          continue;
        }
        if (!shown(t)) a.hidden.push(`${attr} → ${norm(id)}`);
        if (attr === 'list') {
          a.lists++;
          if (t.tagName !== 'DATALIST') a.fails.push(`${state}: ② list="${id}" — datalist가 아님(${tag(t)})`);
        }
        if (attr === 'for') {
          a.labels++;
          if (!LABELABLE.has(t.tagName)) a.fails.push(`${state}: ④ for="${id}" — 레이블 받는 요소가 아님(${tag(t)})`);
        }
        if (attr === 'aria-activedescendant') {
          a.active++;
          const owners = ['aria-controls', 'aria-owns']
            .flatMap((x) => (el.getAttribute(x) ?? '').split(/\s+/).filter(Boolean))
            .map(one)
            .filter((x): x is Element => !!x);
          if (![el, ...owners].some((s) => s !== t && s.contains(t))) a.fails.push(`${state}: ③ aria-activedescendant="${id}" — 위젯 밖(${tag(el)} → ${tag(t)})`);
        }
      }
    }
  for (const link of scope.querySelectorAll('a[href^="#"]')) {
    const id = decodeURIComponent((link.getAttribute('href') ?? '').slice(1));
    if (id && !one(id)) a.fails.push(`${state}: ② href="#${id}" — 가리킬 요소 없음(${tag(link)})`);
  }
  if (view)
    for (const id of VIEW_REFS) {
      const n = byId.get(id)?.length ?? 0;
      if (n !== 1) a.fails.push(`${state}: ② 도면 캔버스 aria-describedby의 ${id} ${n}개(view.ts — 도면이 열린 동안 하나)`);
    }
  return a;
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

let app: App;
const shell = (): Shell => app.ui as unknown as Shell;
const sample = (() => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const q = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const press = (el: EventTarget, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const backs = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')];
async function closeDialogs(): Promise<void> {
  for (let i = 0; i < 5 && backs().length; i++) {
    for (const b of backs().reverse()) press(b, 'Escape');
    await quiet();
  }
}
/** 대화 상자가 하나 더 뜰 때까지(시간으로 — 공용 규칙 13번). 못 뜨면 null */
async function opened(was: number): Promise<HTMLElement | null> {
  try {
    await vi.waitFor(() => expect(backs().length).toBeGreaterThan(was), { timeout: 4000 });
  } catch {
    return null;
  }
  await quiet();
  return backs().pop() ?? null;
}

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds'), import('../../src/app/layerstate-ui'), import('../../src/app/transmit'), import('../../src/app/express-draw'), import('../../src/app/filecmds-layout')]);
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
    if (app.viewOnly) shell().mobile.setMode('edit');
    if (app.active?.blockEdit) await app.closeBlockEditor(false);
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  mode = 'edit';
  frames.clear();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

// ---------------------------------------------------------------------------
// 나) 실제 앱 상태마다
// ---------------------------------------------------------------------------

/**
 * ⑥ 숨은 대상(어김 아님 — 접근 이름·설명 셈은 숨은 요소의 글도 쓴다): 「속성 → id(번호는 N)」. 표 밖 새 숨은 대상은 그 출처가 보이는 동안 대상이
 * 숨는지(이름·설명이 보이는 글과 다름) 보고 더한다
 */
const HIDDEN_TARGETS: string[] = [
  // 고르지 않은 탭이 가리키는 숨은 쪽(참조 편집)·닫힌 팔레트 몸과 그 탭(출처도 숨음)
  'aria-controls → palette-panel',
  'aria-controls → re-page-N-N',
  'aria-labelledby → palette-tab-find',
  // 휴대폰 보기 모드가 숨기는 리본·명령행(출처도 함께 숨음)
  'aria-controls → ribbon-panel',
  'aria-labelledby → ribbon-panel-title-N-N',
  'aria-labelledby → ribbon-tab-N',
  // 물음이 없을 때 숨는 물음 글(360차에 보고 둔 것 — 설명이 빔)
  'aria-describedby → cmd-prompt-N',
  // 도면을 연 뒤 숨는 시작 화면(최근 문서 목록과 그 제목이 함께 숨음)
  'aria-labelledby → start-recent-title',
  // 도면층 필터 특성의 숨은 묶음 안 datalist(값 목록 — 보이는 칸이 아님)
  'list → lf-dl-lt',
  'list → lf-dl-name',
  'list → lf-dl-ps',
];

describe('448차 id 참조 — 실제 앱 상태마다', () => {
  it('①같은 id 0·②가리킨 요소 있음·③activedescendant 위젯 안·④for 대상·⑤되만들기 겹침 0·⑥숨은 대상 표', async () => {
    const pre: string[] = [];
    const fails: string[] = [];
    const hidden = new Set<string>();
    const tally = { states: 0, refs: 0, active: 0, lists: 0, labels: 0 };
    const record = (state: string) => {
      const r = audit(document, state, !!app.active);
      fails.push(...r.fails);
      for (const x of r.hidden) hidden.add(x);
      tally.states++;
      tally.refs += r.refs;
      tally.active += r.active;
      tally.lists += r.lists;
      tally.labels += r.labels;
    };
    /** cmd로 상자를 열어 상태를 모으고 닫는다(못 열면 시험 전제) */
    const dialogState = async (state: string, open: () => unknown, then?: (dlg: HTMLElement) => Promise<void>) => {
      const was = backs().length;
      void open();
      const dlg = await opened(was);
      if (!dlg) {
        pre.push(`${state} 상자가 뜨지 않음(시험 전제)`);
        return;
      }
      record(state);
      if (then) await then(dlg);
      await closeDialogs();
      app.cancel(true);
      await quiet();
    };
    try {
      // 시작 화면·단추 든 알림 셋(⑤ — 알림마다 다른 id)
      record('시작 화면');
      toast(CHUNK_TEXT, 'warn', 0, { label: '새로 고침', run: () => {} });
      undoToast('최근 문서에서 지웠습니다: a.dxf', () => {});
      undoToast('최근 문서에서 지웠습니다: b.dxf', () => {});
      await quiet();
      record('단추 든 알림 셋');
      for (const t of [...document.querySelectorAll('.toast')]) t.remove();
      // 도면 열림·리본 탭마다
      const st = await app.openFile('idref448.dxf', sample.slice(0), 'sample');
      if (!st) pre.push('견본 도면을 열지 못함(시험 전제)');
      await quiet();
      record('도면 열림');
      const ribbonTabs = () => [...document.querySelectorAll<HTMLElement>('.ribbon-tabs [role="tab"]')];
      if (ribbonTabs().length < 4) pre.push(`리본 탭 ${ribbonTabs().length}개(시험 전제)`);
      for (let i = 0; i < ribbonTabs().length; i++) {
        const t = ribbonTabs()[i]!;
        if (t.getAttribute('aria-selected') !== 'true') t.click();
        await quiet();
        record(`리본 「${squash(t.textContent)}」`);
      }
      ribbonTabs()[0]?.click();
      await quiet();
      // 메뉴(연 단추가 이름 — menu-name-N 또는 연 단추 id)
      const opener = [...document.querySelectorAll<HTMLElement>('.ribbon [aria-haspopup="menu"]')].find(shown);
      if (!opener) pre.push('리본에 메뉴 단추 없음(시험 전제)');
      else {
        opener.click();
        await quiet();
        if (!q('[role="menu"]')) pre.push('메뉴가 뜨지 않음(시험 전제)');
        record('리본 펼침 메뉴');
        closeMenu();
        await quiet();
      }
      // 팔레트(선 하나·고른 것 없음·도면층·치수·찾기)
      const line = st ? [...st.doc.entityIndex.values()].find((e) => e.type === 'LINE') : undefined;
      if (!line) pre.push('견본 도면의 선(시험 전제)');
      else app.setSelection([line.handle]);
      app.ui.openPalette('props');
      await quiet();
      record('특성 팔레트(선)');
      app.setSelection([]);
      app.ui.openPalette('props');
      await quiet();
      record('특성 팔레트(고른 것 없음)');
      app.ui.openPalette('layers');
      await quiet();
      record('도면층 팔레트');
      app.ui.openPalette('dims');
      await quiet();
      record('치수 팔레트');
      void app.run('FIND');
      await quiet();
      record('찾기 팔레트');
      shell().palette.close();
      await quiet();
      // 명령 중(물음 글)·명령행 자동 완성
      void app.run('LINE');
      await quiet();
      record('명령 중(LINE)');
      app.cancel(true);
      await quiet();
      const input = q<HTMLInputElement>('.cmd-input');
      if (!input) pre.push('명령 입력 칸 없음(시험 전제)');
      else {
        input.value = 'LI';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await quiet();
        if (!q('.cmd-suggest:not([hidden])')) pre.push('명령행 자동 완성 목록이 뜨지 않음(시험 전제)');
        record('명령행 자동 완성');
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await quiet();
      }
      // 대화 상자 — 도면 정보·도움말(닫고 다시 — ⑤)·옵션·플롯
      await dialogState('도면 정보', () => app.run('DWGINFO'));
      await dialogState('도움말', () => app.run('HELP'));
      await dialogState('도움말 다시', () => app.run('HELP'));
      await dialogState('옵션', () => app.run('OPTIONS'));
      await dialogState('플롯', () => app.run('PLOT'));
      // 제도 설정 극좌표 탭 — 추가 각도 하나 넣어 고른 칸(aria-activedescendant ③)
      await dialogState('제도 설정 극좌표', () => app.run('DSETTINGS', 'P'), async (dlg) => {
        const add = q<HTMLButtonElement>('button[aria-label="추가 각도 새로 만들기"]', dlg);
        const edit = q<HTMLInputElement>('.polar-add-edit', dlg);
        if (!add || !edit) {
          pre.push('추가 각도 목록 없음(시험 전제)');
          return;
        }
        add.click();
        edit.value = '15';
        press(edit, 'Enter');
        await quiet();
        if (!q('[aria-activedescendant]', dlg)) pre.push('추가 각도를 넣어도 고른 칸이 없음(시험 전제)');
        record('제도 설정 극좌표 — 추가 각도 고름');
      });
      // 치수 스타일 수정 — 틀린 숫자 칸(ds-error), 탭을 오가 다시(⑤)
      await dialogState('치수 스타일 관리자', () => app.run('DIMSTYLE'), async () => {
        const edit = [...document.querySelectorAll<HTMLButtonElement>('.dialog button')].find((b) => b.textContent === '수정...');
        if (!edit) {
          pre.push('치수 스타일 관리자 수정 단추 없음(시험 전제)');
          return;
        }
        const was = backs().length;
        edit.click();
        const dlg = await opened(was);
        if (!dlg) {
          pre.push('치수 스타일 수정 창 없음(시험 전제)');
          return;
        }
        const tab = (t: string) => [...dlg.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((b) => b.textContent === t)?.click();
        for (const round of ['', ' 다시']) {
          tab('1차 단위');
          await quiet();
          const rnd = q<HTMLInputElement>('input[aria-label="반올림"]', dlg);
          if (!rnd) {
            pre.push('치수 스타일 반올림 칸 없음(시험 전제)');
            return;
          }
          rnd.value = 'x';
          rnd.dispatchEvent(new Event('change'));
          await quiet();
          if (!rnd.getAttribute('aria-describedby')) pre.push('틀린 숫자 칸에 설명 이음 없음(시험 전제)');
          record(`치수 스타일 틀린 칸${round}`);
          tab('대체 단위');
          await quiet();
        }
      });
      // 도면층 필터 특성(lf-*·list 셋) 위에 색 고르기(상자 위에 상자 — ⑤)
      await dialogState('도면층 필터 특성', () => newFilter(app, 'property'), async (dlg) => {
        const more = q<HTMLButtonElement>('button.mini[title="색 선택"]', dlg);
        if (!more) {
          pre.push('필터 색 선택 단추 없음(시험 전제)');
          return;
        }
        const was = backs().length;
        more.click();
        if (!(await opened(was))) pre.push('필터 위 색 고르기가 뜨지 않음(시험 전제)');
        record('도면층 필터 특성 + 색 고르기');
      });
      await dialogState('색 고르기', () => pickColor({ aci: 1 }));
      // 참조 편집(번호 꼴 탭·쪽) — 두 번(⑤)
      for (const round of ['', ' 다시'])
        await dialogState(`참조 편집${round}`, () =>
          refEditDialog(
            [
              { label: 'XR1', depth: 0, kind: 'xref', path: 'xr1.dwg', preview: () => null },
              { label: 'B1', depth: 1, kind: 'block', preview: () => null },
            ],
            { unique: false, attdefs: false, lock: false },
            'auto',
          ),
        );
      await dialogState('전송(ETRANSMIT)', () => app.run('ETRANSMIT'));
      if (st) app.setSelection((st.doc.blocks.get('*MODEL_SPACE')?.entities ?? []).map((e) => e.handle));
      await dialogState('CDORDER', () => app.run('CDORDER'));
      app.setSelection([]);
      await dialogState('신속 선택(QSELECT)', () => app.run('QSELECT'));
      await dialogState('별칭 편집(ALIASEDIT)', () => app.run('ALIASEDIT'));
      // form 상자 — 고를 값 목록(form-list)·틀린 칸(form-error)
      await dialogState(
        'form 상자',
        () => form('간격띄우기', [{ key: 'd', label: '거리', type: 'number', value: 1, list: ['1', '2'] }]),
        async (dlg) => {
          const box = q<HTMLInputElement>('input[aria-label="거리"]', dlg);
          if (!box) {
            pre.push('form 거리 칸 없음(시험 전제)');
            return;
          }
          box.value = 'x';
          press(box, 'Enter');
          await quiet();
          if (!box.getAttribute('aria-describedby')) pre.push('form 틀린 칸에 설명 이음 없음(시험 전제)');
          record('form 상자 틀린 칸');
        },
      );
      // 배치 마법사 쪽마다(라디오 묶음 이름 wz-*-t)
      await dialogState('배치 마법사 1쪽', () => app.run('LAYOUTWIZARD'), async (wizard) => {
        for (let page = 1; page < 7; page++) {
          const next = wizard.querySelectorAll<HTMLButtonElement>('footer .btn')[1];
          if (!next) break;
          next.click();
          await quiet();
          record(`배치 마법사 ${page + 1}쪽`);
        }
      });
      // 블록 편집기(배치 탭 자리 이름 줄 — layouttab-current가 span)
      if (!(await app.openBlockEditor('M8_BOLT'))) pre.push('블록 편집기를 열지 못함(시험 전제 — 견본 블록 M8_BOLT)');
      await quiet();
      record('블록 편집기');
      await app.closeBlockEditor(false);
      await quiet();
      // 휴대폰 보기 모드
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
    expect.soft(pre, `시험 전제: ${pre.join(' / ')}`).toEqual([]);
    expect.soft(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
    expect.soft([...hidden].sort(), `⑥ 숨은 대상 표(어김 아님) — 실제: ${[...hidden].sort().join(' · ')}`).toEqual([...HIDDEN_TARGETS].sort());
    // 눈멀지 않았다: 상태·참조·고른 칸·목록을 보았고, 앱에 label[for]는 없다(칸은 label로 감싼다)
    expect.soft(tally.states, '모은 상태 수').toBeGreaterThanOrEqual(30);
    expect.soft(tally.refs, '본 참조 수').toBeGreaterThan(300);
    expect.soft(tally.active, 'aria-activedescendant를 본 수').toBeGreaterThanOrEqual(1);
    expect.soft(tally.lists, 'input[list]를 본 수').toBeGreaterThanOrEqual(5);
    expect(tally.labels, 'label[for]를 본 수').toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 가)·다) 정적
// ---------------------------------------------------------------------------

describe('448차 id 참조 — 정적 표·site-kit 겹침', () => {
  it('가) 가리키는 자리 표(파일마다 속성별 셈)가 REF_TABLE과 같다 — 도면 캔버스 설명 id 둘은 shell.ts가 만든다', () => {
    expect(refTable()).toEqual([...REF_TABLE].sort());
    expect(VIEW_REFS, 'view.ts 캔버스 설명 id(시험 전제)').toEqual(['filetab-current', 'layouttab-current']);
    const shellSrc = readFileSync(join(ROOT, 'src/app/ui/shell.ts'), 'utf8');
    for (const id of VIEW_REFS) expect(shellSrc, `${id}를 만드는 자리`).toContain(`'${id}'`);
  });

  it('다) site-kit 요소 id·index.html id와 앱이 글자로 만드는 id가 겹치지 않는다', () => {
    const kit = ['i18n/language-menu.ts', 'analytics/analytics.ts'].flatMap((f) => [...readFileSync(join(ROOT, 'node_modules/opencad-site-kit', f), 'utf8').matchAll(/\.id = '([\w-]+)'/g)].map((m) => m[1]!));
    expect(kit.sort(), 'site-kit id(시험 전제)').toEqual(['language-menu', 'opencad-analytics-choice', 'opencad-ga4']);
    const page = [...readFileSync(join(ROOT, 'index.html'), 'utf8').matchAll(/\sid="([\w-]+)"/g)].map((m) => m[1]!);
    expect(page.sort(), 'index.html id(시험 전제)').toEqual(['app', 'viewer-guide', 'viewer-guide-title']);
    const made = new Set<string>();
    for (const f of APP_FILES)
      for (const m of readFileSync(f, 'utf8').matchAll(/(?:[{,\s]id: |\.id = |const PANEL_ID = |id: on \? )'([\w-]+)'/g)) made.add(m[1]!);
    expect(made.size, '앱이 글자로 만드는 id(시험 전제)').toBeGreaterThan(20);
    const clash = [...kit, ...page].filter((id) => made.has(id));
    expect(clash, '겹친 id').toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) 스스로 확인
// ---------------------------------------------------------------------------

describe('448차 id 참조 — 스스로 확인', () => {
  it('라) 같은 id·없는 id·위젯 밖 고른 칸·레이블 못 받는 for·datalist 아닌 list·없는 쪽 안 링크를 모두 잡고, 숨은 대상은 표로 가른다', () => {
    const box = document.body.appendChild(document.createElement('div'));
    try {
      box.innerHTML =
        '<p id="x">하나</p><p id="x">둘</p><div role="listbox" aria-labelledby="none" aria-activedescendant="o2"><div role="option" id="o1">가</div></div><div id="o2">나</div>' +
        '<label for="x">이름</label><input list="o1"><a href="#gone">가기</a><a href="#">맨 위</a><div hidden id="h">숨은 설명</div><button aria-describedby="h">단추</button>';
      const r = audit(box, '작은 쪽', false);
      expect(r.fails).toEqual([
        '작은 쪽: ① 같은 id 「x」 2개 — p「하나」·p「둘」',
        '작은 쪽: ② aria-labelledby="none" — 가리킬 요소 없음(div「가」)',
        '작은 쪽: ③ aria-activedescendant="o2" — 위젯 밖(div「가」 → div「나」)',
        '작은 쪽: ④ for="x" — 레이블 받는 요소가 아님(p「하나」)',
        '작은 쪽: ② list="o1" — datalist가 아님(div「가」)',
        '작은 쪽: ② href="#gone" — 가리킬 요소 없음(a「가기」)',
      ]);
      expect(r.hidden).toEqual(['aria-describedby → h']);
      // 고친 꼴은 셈이 0
      box.innerHTML = '<div role="listbox" aria-label="목록" aria-activedescendant="o1"><div role="option" id="o1">가</div></div><label for="i">이름</label><input id="i" list="d"><datalist id="d"></datalist>';
      expect(audit(box, '고친 쪽', false).fails).toEqual([]);
    } finally {
      box.remove();
    }
  });
});
