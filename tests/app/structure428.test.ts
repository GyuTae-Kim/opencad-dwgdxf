// @vitest-environment jsdom
/**
 * 428차: 표·묶음·목록 구조 감사(WCAG 1.3.1 정보와 관계 — NC 306·STEP 317·SKP 320차와 같은 주제). 표는 docs/CHANGELOG.md 428차 절.
 * 눈으로는 줄·열·띠·들여쓰기로 「이 값은 이 머리의 값」·「이 칸들은 한 묶음」·「이것은 목록의 셋째 줄」을 안다 — 화면 낭독기는 그 관계를
 * 표 머리·표 이름, 묶음(role=group·radiogroup·fieldset)과 그 이름, 목록 역할, 이름-값 짝(term·definition·라벨 이음)으로만 듣는다.
 * (A) 진짜 시작 길(src/editor.ts startEditor — context427 꼴)로 화면 상태마다(시작 화면·리본 탭마다·특성 팔레트(선·표 셀)·도면층·치수 팔레트·
 *     도면 정보·도움말·디자인센터·도면층 필터 특성·참조 편집·전송·CDORDER·배치 마법사 쪽마다·색 고르기) 보이는 DOM을 훑어 단언한다:
 *  가) 표: 팔레트 안 표·제목 바로 뒤 표·한 상자에 둘 이상인 표는 이름(aria-labelledby가 보이는 제목·탭을 가리킴)이 있다,
 *  나) 묶음: 특성 팔레트 묶음(제목 h4가 있는 .prop-group)·리본 패널(이름 띠가 있는 .rpanel)은 group + 그 제목으로 이름, 라디오는 radiogroup(이름)·fieldset 안
 *      (보이는 묶음 제목이 없어 이름을 주려면 새 원문인 둘 — 주석 축척·참조 편집 — 은 428차 판단으로 뺀다),
 *  다) 목록: CSS가 글머리표를 지운 ul·ol(styles.css의 list-style: none 규칙을 읽어 고름)은 role=list, 굵게 보인 지금 단계(ol)는 aria-current=step,
 *  라) 이름-값 짝: 특성 팔레트 읽기 전용 줄·칸 없는 div.form-row는 이름 칸 term·값 칸 definition(값 칸 aria-labelledby = 이름 칸),
 *  마) ARIA 부모-자식: option은 listbox 안, tab은 tablist 안, treeitem은 tree 안(평평한 나무는 aria-level — 들여쓴 깊이와 같은 차례), menuitem은 menu 안,
 *      tree·listbox·tablist·menu·radiogroup은 자식 역할을 하나 이상 품는다(비었을 때 안내 글만 든 것은 428차 보고 둔 것 — 셈만).
 *  머리 칸(th) 없는 표는 428차 보고 둔 것(th로 바꾸면 붙박이 머리 꼴이 붙어 모양이 바뀜 — 사용자 결정 거리)이라 셈만 한다.
 * (B) 워크플로 작업·단계 시간 한도가 최근 성공 실행 다섯의 가장 긴 시간 × 2 이상인지(428차 잰 값 표 — 워크플로 글을 읽는 꼴).
 * 어긴 것 목록 전체를 메시지로 낸다. 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { newFilter } from '../../src/app/layerfilter-ui';
import { refEditDialog } from '../../src/app/refedit-ui';
import { tableCellSelection } from '../../src/app/tablecell';
import { closeMenu } from '../../src/app/ui/dom';
import { pickColor } from '../../src/app/ui/colorpick';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createTable } from '../../src/edit/table/model';
import { addTableOps, saveTableStyleOps } from '../../src/edit/table/ops';
import { defaultTableStyle } from '../../src/edit/table/style';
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
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const press = (el: EventTarget, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const backs = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')];
async function closeDialogs(): Promise<void> {
  for (let i = 0; i < 5 && backs().length; i++) {
    for (const b of backs().reverse()) press(b, 'Escape');
    await quiet();
  }
}
/** 대화 상자가 하나 더 뜰 때까지(시간으로 — 공용 규칙 13번) */
async function opened(was: number, label: string): Promise<HTMLElement> {
  await vi.waitFor(() => expect(backs().length, `${label} 대화 상자(시험 전제)`).toBeGreaterThan(was), { timeout: 4000 });
  await quiet();
  return backs().pop()!;
}

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds'), import('../../src/app/layerstate-ui'), import('../../src/app/designcenter'), import('../../src/app/transmit'), import('../../src/app/express-draw'), import('../../src/app/filecmds-layout')]);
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
  // 시험의 가짜 글꼴로는 배치하지 못한다: 줄 수만 대략(표 행 높이 맞춤 — fixture28 꼴)
  patch(app.text, 'layoutMText', (p: { height: number; text: string }) => {
    const lines = p.text.split('\\P').length;
    return { glyphs: [], lines: [], minX: 0, minY: -p.height - (lines - 1) * p.height * (5 / 3), maxX: p.text.length * p.height, maxY: 0 };
  });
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
// 구조 훑기
// ---------------------------------------------------------------------------

/** 데스크톱 편집 화면에서 styles.css가 숨기는 칸(jsdom은 CSS를 풀지 않는다 — names424 표) */
const CSS_HIDDEN = ['.viewbar', '.mode-btn', '.coarse-only', '.statusbar > .st-hidden', '.ribbon.collapsed'];
const shown = (el: Element): boolean => {
  if (!el.isConnected) return false;
  for (let e: Element | null = el; e; e = e.parentElement) {
    if ((e instanceof HTMLElement && (e.hidden || e.hasAttribute('inert'))) || e.getAttribute('aria-hidden') === 'true') return false;
    const at = e;
    if (CSS_HIDDEN.some((s) => at.matches(s))) return false;
  }
  return true;
};
const squash = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
const tag = (el: Element) => {
  const cls = el.getAttribute('class');
  return `${el.tagName.toLowerCase()}${cls ? `.${cls.trim().split(/\s+/)[0]}` : ''}「${squash(el.textContent).slice(0, 24)}」`;
};
/** aria-labelledby가 가리키는 글(가리킨 요소가 하나라도 없거나 글이 비면 null) */
function labelledText(el: Element): string | null {
  const by = el.getAttribute('aria-labelledby');
  if (!by) return null;
  const parts = by.split(/\s+/).map((id) => document.getElementById(id));
  if (parts.some((p) => !p)) return null;
  const t = squash(parts.map((p) => p!.textContent).join(' '));
  return t || null;
}
/** 표·묶음·목록의 이름: aria-labelledby → aria-label → caption·legend */
function nameOf(el: Element): string {
  const by = labelledText(el);
  if (by) return by;
  const al = squash(el.getAttribute('aria-label'));
  if (al) return al;
  const cap = el.querySelector(':scope > caption, :scope > legend');
  return squash(cap?.textContent);
}

/** styles.css에서 글머리표를 지운(list-style: none) ul·ol 선택자 — WebKit은 이런 목록의 목록 뜻을 뺀다 */
const BARE_LISTS = (() => {
  const css = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const out: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/list-style:\s*none/.test(m[2]!)) continue;
    for (const s of m[1]!.split(',').map((x) => x.trim()))
      if (/(^|[\s>])(ul|ol)([.#[:][^\s>]*)?$/.test(s) && !/:(hover|focus|active)/.test(s)) out.push(s.replace(/::?[\w-]+(\([^)]*\))?$/, ''));
  }
  return out;
})();
/** 보이는 묶음 제목이 없어 이름을 주려면 새 원문인 라디오(428차 판단 — 칸 이름이 홀로 뜻이 통함): 주석 축척 상자·참조 편집 */
const SELF_NAMED_RADIOS = new Set(['as-mode', 're-mode']);
/** 비었을 때 안내 글만 든 목록·나무(428차 보고 둔 것 ㉢) */
const EMPTY_NOTE = /(^|-)empty$/;

interface Tally {
  states: string[];
  tables: number;
  headless: string[];
  groups: number;
  lists: number;
  pairs: number;
  aria: number;
  empty: string[];
}
const tally: Tally = { states: [], tables: 0, headless: [], groups: 0, lists: 0, pairs: 0, aria: 0, empty: [] };

/** 지금 보이는 화면을 훑어 어긴 것을 fails에 */
function audit(state: string, fails: string[]): void {
  tally.states.push(state);
  const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].filter(shown);
  // 같은 글은 한 줄(처음 난 상태)로 — 모달이 아닌 상자 뒤 화면(리본·팔레트)이 상태마다 되풀이되지 않게
  const bad = (what: string) => {
    if (!fails.some((f) => f.startsWith(`${what} — `))) fails.push(`${what} — ${state}`);
  };

  // 마) ARIA 부모-자식
  const parentOf: [string, string][] = [
    ['option', '[role="listbox"]'],
    ['tab', '[role="tablist"]'],
    ['treeitem', '[role="tree"]'],
    ['menuitem', '[role="menu"]'],
  ];
  for (const [child, parent] of parentOf)
    for (const el of all(`[role="${child}"]`)) {
      tally.aria++;
      if (!el.parentElement?.closest(parent)) bad(`${child} ${tag(el)}의 부모 ${parent} 없음`);
    }
  const owns: [string, string][] = [
    ['tree', '[role="treeitem"]'],
    ['listbox', '[role="option"]'],
    ['tablist', '[role="tab"]'],
    ['menu', '[role="menuitem"]'],
    ['radiogroup', 'input[type="radio"], [role="radio"]'],
  ];
  for (const [role, kid] of owns)
    for (const el of all(`[role="${role}"]`)) {
      tally.aria++;
      if (el.querySelector(kid)) continue;
      const only = el.children.length === 1 ? el.children[0]!.getAttribute('class') ?? '' : '';
      if (only.split(/\s+/).some((c) => EMPTY_NOTE.test(c))) tally.empty.push(`${state} ${role} ${tag(el)}`);
      else bad(`${role} ${tag(el)} 안에 ${kid} 없음`);
    }
  // 평평한 나무(나무 바로 밑 treeitem): 모두 aria-level, 들여쓴 깊이(inline padding-left) 차례와 같은 차례
  for (const tree of all('[role="tree"]')) {
    const items = [...tree.querySelectorAll<HTMLElement>(':scope > [role="treeitem"]')];
    if (!items.length) continue;
    const lv = items.map((it) => Number(it.getAttribute('aria-level') ?? NaN));
    items.forEach((it, i) => {
      if (!(lv[i]! >= 1)) bad(`나무 「${nameOf(tree)}」 ${tag(it)}에 aria-level 없음(깊이가 눈으로만)`);
    });
    const pad = items.map((it) => parseFloat(it.style.paddingLeft || 'NaN'));
    for (let i = 0; i < items.length; i++)
      for (let j = 0; j < items.length; j++)
        if (pad[i]! < pad[j]! && !(lv[i]! < lv[j]!)) {
          bad(`나무 「${nameOf(tree)}」 ${tag(items[i]!)}(들여씀 ${pad[i]}) ↔ ${tag(items[j]!)}(${pad[j]})의 aria-level ${lv[i]}·${lv[j]}`);
          i = j = items.length;
        }
  }

  // 가) 표: 머리(th) 없는 표는 셈만(㉠); 팔레트 안·제목 바로 뒤·한 상자에 둘 이상이면 이름
  for (const t of all('table')) {
    tally.tables++;
    if (!t.querySelector('th')) tally.headless.push(`${state} ${tag(t)}`);
    const box = t.closest('.dialog, .dialog-back, [role="dialog"]');
    const inPalette = !!t.closest('.palette');
    const prev = (t.previousElementSibling ?? (t.parentElement && t.parentElement.children.length === 1 ? t.parentElement.previousElementSibling : null)) as HTMLElement | null;
    const titled = !!prev && /^(H[1-6])$/.test(prev.tagName);
    const many = !!box && box.querySelectorAll('table').length > 1 && !t.closest('fieldset');
    if (!(inPalette || titled || many)) continue;
    const n = nameOf(t);
    if (!n) bad(`표 ${tag(t)} 이름 없음${inPalette ? '(팔레트)' : titled ? `(앞 제목 「${squash(prev!.textContent)}」)` : '(한 상자에 표 둘 이상)'}`);
    else if (titled && n !== squash(prev!.textContent)) bad(`표 ${tag(t)} 이름 「${n}」 ↔ 앞 제목 「${squash(prev!.textContent)}」`);
  }

  // 나) 묶음
  for (const g of all('.prop-group')) {
    const h4 = g.querySelector<HTMLElement>(':scope > h4');
    if (!h4) continue;
    tally.groups++;
    if (g.getAttribute('role') !== 'group' || labelledText(g) !== squash(h4.textContent)) bad(`특성 묶음 「${squash(h4.textContent)}」 group·이름 없음(role ${g.getAttribute('role')}, 이름 「${labelledText(g) ?? ''}」)`);
  }
  for (const p of all('.rpanel')) {
    const title = p.querySelector<HTMLElement>(':scope > .rpanel-title');
    const controls = p.querySelectorAll('button, select, input').length;
    if (!title || controls < 2) continue;
    tally.groups++;
    if (p.getAttribute('role') !== 'group' || labelledText(p) !== squash(title.textContent)) bad(`리본 패널 「${squash(title.textContent)}」 group·이름 없음(role ${p.getAttribute('role')}, 이름 「${labelledText(p) ?? ''}」)`);
  }
  for (const r of all('input[type="radio"]')) {
    const name = r.getAttribute('name') ?? '';
    if (SELF_NAMED_RADIOS.has(name)) continue;
    tally.groups++;
    const g = r.closest<HTMLElement>('[role="radiogroup"], fieldset');
    if (!g) bad(`라디오 「${name}」 ${squash(r.parentElement?.textContent)} — radiogroup·fieldset 밖`);
    else if (!nameOf(g)) bad(`라디오 묶음 「${name}」 이름 없음`);
  }

  // 다) 목록
  for (const sel of BARE_LISTS)
    for (const l of all(sel)) {
      tally.lists++;
      if (l.getAttribute('role') !== 'list') bad(`글머리표 없는 ${tag(l)}(${sel}) — role=list 없음(WebKit이 목록 뜻을 뺀다)`);
    }
  for (const ol of all('ol')) {
    const items = [...ol.querySelectorAll<HTMLElement>(':scope > li')];
    const bold = items.filter((li) => /font-weight:\s*(700|bold)/.test(li.getAttribute('style') ?? ''));
    if (!bold.length) continue;
    tally.lists++;
    const cur = items.filter((li) => li.getAttribute('aria-current') === 'step');
    if (cur.length !== 1 || cur[0] !== bold[0]) bad(`단계 목록 ${tag(ol)} 지금 단계(굵게 「${squash(bold[0]!.textContent)}」) aria-current=step ${cur.length}개`);
  }

  // 라) 이름-값 짝
  const pairs = [...all('.prop-row:not(.edit)'), ...all('div.form-row').filter((row) => row.children.length === 2 && !row.children[1]!.matches('input, select, textarea, button') && !row.children[1]!.querySelector('input, select, textarea, button'))];
  for (const row of pairs) {
    tally.pairs++;
    const [k, v] = [row.children[0] as HTMLElement | undefined, row.children[1] as HTMLElement | undefined];
    const label = squash(k?.textContent);
    if (!k || !v) {
      bad(`이름-값 줄 ${tag(row)} 칸 둘이 아님`);
      continue;
    }
    if (k.getAttribute('role') !== 'term' || v.getAttribute('role') !== 'definition') bad(`이름-값 줄 「${label}」 term·definition 없음(${k.getAttribute('role')}·${v.getAttribute('role')})`);
    else if (labelledText(v) !== label) bad(`이름-값 줄 「${label}」 값 칸 이름 「${labelledText(v) ?? ''}」`);
  }
}

// ---------------------------------------------------------------------------
// 시험
// ---------------------------------------------------------------------------

describe('428차 표·묶음·목록 구조(실제 앱)', () => {
  it('가)~마) 화면 상태마다 표 이름·묶음 이름·목록 역할·이름-값 짝·ARIA 부모-자식 꼴이 맞다', async () => {
    const fails: string[] = [];
    // 시작 화면(최근 문서 목록)
    audit('시작 화면', fails);
    const st = await app.openFile('st428.dxf', sample.slice(0), 'sample');
    expect(st, '견본 도면(시험 전제)').toBeTruthy();
    await quiet();
    // 리본 탭마다(고른 탭을 다시 누르면 접히므로 고르지 않은 탭만 누른다)
    const ribbonTabs = () => [...document.querySelectorAll<HTMLElement>('.ribbon-tabs [role="tab"]')];
    expect(ribbonTabs().length, '리본 탭(시험 전제)').toBeGreaterThan(3);
    for (let i = 0; i < ribbonTabs().length; i++) {
      const t = ribbonTabs()[i]!;
      if (t.getAttribute('aria-selected') !== 'true') t.click();
      await quiet();
      audit(`리본 「${squash(t.textContent)}」`, fails);
    }
    ribbonTabs()[0]!.click();
    await quiet();
    // 특성 팔레트(선 하나) · 도면층 · 치수
    const line = [...st!.doc.entityIndex.values()].find((e) => e.type === 'LINE');
    expect(line, '견본 도면의 선(시험 전제)').toBeTruthy();
    app.setSelection([line!.handle]);
    app.ui.openPalette('props');
    await quiet();
    audit('특성 팔레트(선)', fails);
    app.setSelection([]);
    app.ui.openPalette('props');
    await quiet();
    audit('특성 팔레트(고른 것 없음 — 현재 특성)', fails);
    app.ui.openPalette('layers');
    await quiet();
    audit('도면층 팔레트', fails);
    app.ui.openPalette('dims');
    await quiet();
    audit('치수 팔레트', fails);
    // 표 셀 팔레트(견본에 표가 없어 넣는다 — context427 꼴)
    const nh = () => st!.session.newHandle();
    const ts = defaultTableStyle(true, 'T428');
    const saved = saveTableStyleOps(st!.doc, nh, ts);
    st!.session.commit({ label: 'TABLESTYLE', ops: saved.ops });
    const t = createTable({ cols: 3, colWidth: 40, dataRows: 2, rowLines: 1, first: 'title', second: 'header' }, ts);
    const added = addTableOps(st!.doc, nh, { space: MODEL_SPACE, data: t, style: ts, styleHandle: saved.handle, insert: { x: 10, y: 100, z: 0 }, props: { ...entityDefaults() } });
    st!.session.commit({ label: 'TABLE', ops: added.ops });
    app.setSelection([added.table.handle]);
    app.ui.openPalette('props');
    await quiet();
    audit('특성 팔레트(표 객체)', fails);
    app.setSelection([]);
    expect(tableCellSelection(app)?.select(added.table.handle, { r: 2, c: 0 })).toBe(true);
    app.ui.openPalette('props');
    await quiet();
    audit('표 셀 팔레트', fails);
    tableCellSelection(app)?.clear();
    app.ui.openPalette('layers');
    await quiet();
    // 대화 상자들
    let was = backs().length;
    void app.run('DWGINFO');
    await opened(was, '도면 정보');
    audit('도면 정보', fails);
    await closeDialogs();
    was = backs().length;
    void app.run('HELP');
    await opened(was, '도움말');
    audit('도움말(단축키)', fails);
    await closeDialogs();
    void app.run('ADCENTER');
    await vi.waitFor(() => expect(document.querySelector('.dc-tree .n'), '디자인센터(시험 전제)').not.toBeNull(), { timeout: 4000 });
    if (!document.querySelector('.dc-tree .n.k')) document.querySelector<HTMLElement>('.dc-tree .n:not(.k)')?.click();
    await quiet();
    const kinds = [...document.querySelectorAll<HTMLElement>('.dc-tree .n')];
    expect(kinds.some((n) => n.classList.contains('k')), '디자인센터 종류 줄(시험 전제)').toBe(true);
    for (const n of kinds) if (n.getAttribute('aria-level') !== (n.classList.contains('k') ? '2' : '1')) fails.push(`디자인센터 ${tag(n)} aria-level ${n.getAttribute('aria-level')}`);
    audit('디자인센터', fails);
    await app.run('ADCCLOSE');
    await quiet();
    was = backs().length;
    void newFilter(app, 'property');
    await opened(was, '도면층 필터 특성');
    audit('도면층 필터 특성', fails);
    await closeDialogs();
    was = backs().length;
    void refEditDialog(
      [
        { label: 'XR1', depth: 0, kind: 'xref', path: 'xr1.dwg', preview: () => null },
        { label: 'B1', depth: 1, kind: 'block', preview: () => null },
        { label: 'B2', depth: 2, kind: 'block', preview: () => null },
      ],
      { unique: false, attdefs: false, lock: false },
      'auto',
    );
    await opened(was, '참조 편집');
    audit('참조 편집', fails);
    await closeDialogs();
    was = backs().length;
    void app.run('ETRANSMIT');
    await opened(was, '전송');
    audit('전송(ETRANSMIT)', fails);
    await closeDialogs();
    app.cancel(true);
    await quiet();
    app.setSelection((st!.doc.blocks.get(MODEL_SPACE)?.entities ?? []).map((e) => e.handle));
    was = backs().length;
    void app.run('CDORDER');
    await opened(was, 'CDORDER');
    audit('CDORDER', fails);
    await closeDialogs();
    app.cancel(true);
    app.setSelection([]);
    await quiet();
    // 배치 마법사: 쪽마다(바닥 단추 「< 뒤로」·「다음 >」·「취소」의 둘째)
    was = backs().length;
    void app.run('LAYOUTWIZARD');
    const wizard = await opened(was, '배치 마법사');
    for (let page = 0; page < 7; page++) {
      audit(`배치 마법사 ${page + 1}쪽`, fails);
      const next = wizard.querySelectorAll<HTMLButtonElement>('footer .btn')[1];
      if (!next || page === 6) break;
      next.click();
      await quiet();
    }
    await closeDialogs();
    app.cancel(true);
    await quiet();
    // 색 고르기
    was = backs().length;
    void pickColor({ aci: 1 });
    await opened(was, '색 고르기');
    audit('색 고르기', fails);
    await closeDialogs();
    expect(fails).toEqual([]);
    // 눈멀지 않았다: 상태·표·묶음·목록·짝·ARIA 자리를 많이 보았다
    expect(tally.states.length).toBeGreaterThan(20);
    expect(tally.tables).toBeGreaterThanOrEqual(6);
    expect(tally.groups).toBeGreaterThan(40);
    expect(tally.lists).toBeGreaterThanOrEqual(2);
    expect(tally.pairs).toBeGreaterThan(8);
    expect(tally.aria).toBeGreaterThan(100);
    // 보고 둔 것(셈만): 머리 칸 없는 표 ㉠·빈 안내 글만 든 목록 ㉢
    expect(tally.headless.length).toBeGreaterThanOrEqual(3);
  });
});

// ---------------------------------------------------------------------------
// (B) 작업·단계 시간 한도 ≥ 최근 가장 긴 시간 × 2
// ---------------------------------------------------------------------------

/**
 * 428차 잰 값(초): 워크플로마다 최근 성공 실행 다섯(gh run list --status success --limit 5, 실행마다 gh run view --json jobs)의 가장 긴 작업·단계 시간.
 * deploy.yml test는 423차 판정으로 다섯 모두 건너뛰어(4~14초) 돌 때의 PR 조각 시간(같은 시험)으로 셈한다. 글꼴 기다림 단계는 0초였으나
 * 캐시 없는 첫 실행의 apt 길(#451 326초 — 공용 규칙 20번)이 있어 따로 10분 이상을 본다. 새 작업·한도 단계를 더하면 잰 값을 여기에.
 */
const JOB_MAX: Record<string, number> = {
  'deploy.yml build': 43,
  'deploy.yml test': 90,
  'deploy.yml deploy': 87,
  'deploy.yml baseline-reports': 66,
  'mobile-validation.yml test': 90,
  'mobile-validation.yml validate-mobile': 69,
  'mobile-validation.yml browser-check': 48,
  // 448차 triage: 아직 잰 실행 없음(실패·끊긴 조각이 있을 때만 돈다) — 가장 나쁜 꼴 어림(목록 읽기 셋 + 쉼 15초 둘 + 작업 준비)
  'mobile-validation.yml triage': 50,
  'seo-check.yml validate': 42,
};
const STEP_MAX: Record<string, number> = {
  'deploy.yml Check whether a pull request already passed these test shards on this tree': 11,
  'deploy.yml Confirm the live site serves this build': 65,
  'deploy.yml Wait for mobile audit tools (Korean glyphs, lighthouse)': 0,
  'deploy.yml Measure the baseline cold mobile loads (three rounds)': 27,
  'mobile-validation.yml Wait for mobile audit tools (Korean glyphs, lighthouse)': 0,
  'mobile-validation.yml Compare cold mobile loads': 27,
  'mobile-validation.yml Wait for browser check tools (Korean glyphs, playwright-cli)': 0,
  'mobile-validation.yml Check the candidate build in a mobile browser': 16,
};

describe('워크플로 시간 한도 여유(428차)', () => {
  it('모든 작업에 작업 단위 timeout-minutes가 있고 작업·한도 단계 모두 최근 가장 긴 시간 × 2 이상(글꼴 기다림 단계는 10분 이상)', () => {
    const dir = join(process.cwd(), '.github/workflows');
    const fails: string[] = [];
    const jobs = new Set<string>();
    const steps = new Set<string>();
    for (const f of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n))) {
      const lines = readFileSync(join(dir, f), 'utf8').split('\n');
      const start = lines.findIndex((l) => /^jobs:\s*$/.test(l));
      if (start < 0) continue;
      let job = '';
      let limit: number | null = null;
      let step = '';
      const close = () => {
        if (!job) return;
        const key = `${f} ${job}`;
        jobs.add(key);
        if (limit === null) fails.push(`${key} — 작업 단위 timeout-minutes 없음(GitHub 기본 360분)`);
        else if (!(key in JOB_MAX)) fails.push(`${key} — 잰 값 표에 없음(최근 가장 긴 시간을 JOB_MAX에)`);
        else if (limit * 60 < 2 * JOB_MAX[key]!) fails.push(`${key} — ${limit}분 < 가장 긴 ${JOB_MAX[key]}초 × 2`);
      };
      for (let i = start + 1; i < lines.length; i++) {
        const l = lines[i]!;
        if (/^\S/.test(l)) break;
        const head = /^ {2}([\w-]+):\s*$/.exec(l);
        if (head) {
          close();
          job = head[1]!;
          limit = null;
          continue;
        }
        const own = /^ {4}timeout-minutes:\s*(\d+)\s*$/.exec(l);
        if (own) limit = Number(own[1]);
        const name = /^ {6}- name:\s*(.+?)\s*$/.exec(l);
        if (name) step = name[1]!;
        else if (/^ {6}- /.test(l)) step = '';
        const st = /^ {8}timeout-minutes:\s*(\d+)\s*$/.exec(l);
        if (!st) continue;
        const key = `${f} ${step}`;
        const v = Number(st[1]);
        steps.add(key);
        if (!step || !(key in STEP_MAX)) fails.push(`${f}:${i + 1} 한도 단계 「${step}」 — 잰 값 표에 없음(STEP_MAX에)`);
        else if (v * 60 < 2 * STEP_MAX[key]!) fails.push(`${key} — ${v}분 < 가장 긴 ${STEP_MAX[key]}초 × 2`);
        if (/^Wait for /.test(step) && v < 10) fails.push(`${key} — 글꼴 기다림 ${v}분 < 10(공용 규칙 20번)`);
      }
      close();
    }
    for (const k of Object.keys(JOB_MAX)) if (!jobs.has(k)) fails.push(`표의 작업 ${k}이 워크플로에 없음`);
    for (const k of Object.keys(STEP_MAX)) if (!steps.has(k)) fails.push(`표의 단계 ${k}가 워크플로에 없음(한도 없음 또는 이름 바뀜)`);
    expect(jobs.size, '워크플로 작업을 찾지 못함').toBeGreaterThan(5);
    expect(steps.size, '한도 단계를 찾지 못함').toBeGreaterThan(5);
    expect(fails).toEqual([]);
  });
});
