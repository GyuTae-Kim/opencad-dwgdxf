// @vitest-environment jsdom
/**
 * 427차: 맥락 바뀜 없이 감사(WCAG 3.2.1 초점 · 3.2.2 입력 — NC 305·STEP 316차와 같은 주제). 표는 docs/CHANGELOG.md 427차 절.
 * 키보드·화면 낭독기·스위치 사용자는 칸을 차례로 지나가며 무엇이 있는지 본다. 닫힌 고르기 상자(select)의 ↑↓·End는 Windows·Linux Chrome/Edge·Firefox에서
 * 누를 때마다 값을 바꾸고 change를 보내, 「바뀜마다 일」을 하는 칸은 지나가기만 해도 그 일이 일어난다:
 *  가) 초점만으로(focus·focusin) 메뉴·명령·도면 탭·배치·보기·대화 상자·초점이 바뀌지 않는다(늘 있는 화면 — 리본·탭 줄·상태 막대·명령행·팔레트),
 *  다) 탭 줄(리본·팔레트·도면 탭·배치)은 화살표로 초점만 옮기고(수동 활성) 누르기로는 지금처럼 바꾼다,
 *  나)·라) 늘 있는 화면의 고르기 상자(리본 도면층·도면층 상태·선종류·선가중치, 특성 팔레트 칸, 도면층 줄, 표 셀 팔레트)는 값을 고르기만 해도
 *      예고 없는 대화 상자·초점 옮김·도면/탭 바뀜이 없다 — 427차가 고친 것: 「…」로 끝나는 항목(새 도면층 상태…·도면층 상태 관리…·색 선택...)이
 *      대화 상자를 여는 칸은 그것을 칸 설명으로 미리 알린다(동작 그대로),
 *      글 편집기 막대(문자 스타일·글꼴·색상·Aa·자리맞추기·줄 간격두기·글머리·열·기호)는 키보드로 지나가며 고른 값(:focus-visible)이면 초점을 그 칸에 두고
 *      (전에는 ↓ 한 번에 초점이 글 칸으로 옮겨졌다), 마우스·손가락으로 고르면 지금처럼 글 칸으로 — 「색상 선택...」·「기타...」·「열 설정...」은 칸 설명으로 예고,
 *  마) 예고 글이 네 언어(en·ja·zh-CN·de) 사전으로 옮겨진다.
 * 진짜 시작 길(src/editor.ts startEditor — names424·gestures426 꼴, 가짜 화면은 확대·이동 부름을 적는다). jsdom은 :focus-visible을 모르므로
 * 키보드로 옮긴 초점(지금 초점)으로 흉내 낸다(keyrepeat402 꼴). 어긴 것 목록 전체를 메시지로 낸다. 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { saveLayerState } from '../../src/app/layerstate-core';
import { tableCellSelection } from '../../src/app/tablecell';
import { TextEditor, activeEditor } from '../../src/app/textedit/editor';
import { closeMenu } from '../../src/app/ui/dom';
import type { Shell } from '../../src/app/ui/shell';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createTable } from '../../src/edit/table/model';
import { addTableOps, saveTableStyleOps } from '../../src/edit/table/ops';
import { defaultTableStyle } from '../../src/edit/table/style';
import { startEditor } from '../../src/editor';
import { translate } from '../../site/i18n.mjs';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것 */
const gl = vi.hoisted(() => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return { noop };
});
/** 가짜 화면이 받은 보기 바꿈(확대·이동·범위) 부름 */
const rec = vi.hoisted(() => ({ calls: [] as string[] }));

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
    zoomCenter(f: number): void {
      rec.calls.push(`zoomCenter ${f}`);
    }
    panWorld(dx: number, dy: number): void {
      rec.calls.push(`panWorld ${dx},${dy}`);
    }
    override zoomExtents(): void {
      rec.calls.push('zoomExtents');
    }
    override zoomAll(): void {
      rec.calls.push('zoomAll');
    }
    override zoomRect(): void {
      rec.calls.push('zoomRect');
    }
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

/** 키보드로 옮긴 초점인지(:focus-visible 흉내 — 참이면 지금 초점 칸만) */
let keyboard = false;

let app: App;
const shell = () => app.ui as unknown as Shell;
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const press = (el: EventTarget, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const dialogs = () => document.querySelectorAll('.dialog-back').length;

async function openDoc(name: string): Promise<DocState> {
  const st = await app.openFile(name, sample.slice(0), 'sample');
  expect(st, name).toBeTruthy();
  await quiet();
  return st!;
}
async function closeDialogs(): Promise<void> {
  for (let i = 0; i < 5 && dialogs(); i++) {
    for (const b of [...document.querySelectorAll<HTMLElement>('.dialog-back')].reverse()) press(b, 'Escape');
    await quiet();
  }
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
  // jsdom은 :focus-visible을 모른다 — 키보드로 옮긴 초점(지금 초점)으로 흉내(keyrepeat402 꼴)
  const matches = Element.prototype.matches;
  patch(Element.prototype, 'matches', function (this: Element, sel: string) {
    return sel === ':focus-visible' ? keyboard && this === document.activeElement : matches.call(this, sel);
  });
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
  keyboard = false;
  if (app) {
    activeEditor()?.cancel();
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

/** 대화 상자를 여는 항목의 예고(칸 설명) — 427차 */
const ADVISED = /대화 상자를 엽니다/;
const HANGUL = /[가-힣]/;
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
/** 늘 있는 화면(대화 상자·메뉴 밖) */
const PERSIST = '.titlebar, .qat, .ribbon-tabs, .ribbon, .filetabs, .layouttabs, .statusbar, .cmdline, .palette';
const FOCUSABLE = 'button, a[href], select, input:not([type="hidden"]), textarea, [role="tab"], [tabindex]';
/** 데스크톱 편집 화면에서 styles.css가 숨기는 칸(jsdom은 CSS를 풀지 않는다 — names424 표) */
const CSS_HIDDEN = ['.viewbar', '.mode-btn', '.coarse-only', '.statusbar > .st-hidden', '.ribbon.collapsed'];
/** 예고가 맞은 설명 글(마 — 네 언어로 옮겨지는지) */
const advised = new Set<string>();

const shown = (el: Element): boolean => {
  if (!el.isConnected) return false;
  for (let e: Element | null = el; e; e = e.parentElement) {
    if ((e instanceof HTMLElement && (e.hidden || e.hasAttribute('inert'))) || e.getAttribute('aria-hidden') === 'true') return false;
    const at = e;
    if (CSS_HIDDEN.some((s) => at.matches(s))) return false;
  }
  return true;
};
const where = (el: Element | null): string => {
  if (!el || el === document.body) return '(본문)';
  const name = (el.getAttribute('aria-label') ?? el.getAttribute('title') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const box = el.parentElement?.closest(`${PERSIST}, .te-bar, .te-ui, .dialog-back, [role="menu"]`);
  return `${el.tagName.toLowerCase()}「${name}」@${box ? box.classList[0] : 'body'}`;
};
/** 접근 설명: aria-describedby → aria-description → 이름이 아닌 title */
function desc(el: HTMLElement): string {
  const by = el.getAttribute('aria-describedby');
  if (by) return by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim();
  const ad = el.getAttribute('aria-description');
  if (ad) return ad;
  const t = el.getAttribute('title') ?? '';
  return t && t !== (el.getAttribute('aria-label') ?? '') ? t : '';
}

interface Snap {
  doc: string | null;
  docs: number;
  space: string | null;
  depth: number;
  cmd: string | null;
  ribbon: string | null;
  pal: string | null;
  menus: number;
  dialogs: number;
  view: number;
}
function snap(): Snap {
  const st = app.active;
  const pal = document.querySelector<HTMLElement>('.palette');
  return {
    doc: st?.saveName ?? null,
    docs: app.docs.length,
    space: st?.displaySpace ?? null,
    depth: st?.session.depth ?? 0,
    cmd: app.busyCommand,
    ribbon: document.querySelector('.ribbon-tabs [aria-selected="true"]')?.id ?? null,
    pal: pal && !pal.hidden ? (document.querySelector('.palette-tabs [aria-selected="true"]')?.id ?? null) : null,
    menus: document.querySelectorAll('[role="menu"]').length,
    dialogs: dialogs(),
    view: rec.calls.length,
  };
}
const changed = (a: Snap, b: Snap, keys: (keyof Snap)[]) => keys.filter((k) => a[k] !== b[k]).map((k) => `${k} ${a[k]} → ${b[k]}`);

/**
 * 고르기 상자의 값을 하나씩 골라(닫힌 상자의 ↓·End처럼 — 앞 max-1개와 끝 하나) 바뀜을 잰다: 대화 상자가 열리면 칸 설명에 예고가 있어야 하고,
 * 열리지 않으면 초점이 그 칸(다시 그린 뒤 같은 칸 — data-field·이름)에 남고 도면·탭·명령은 그대로다. 칸이 맡은 값(도면층·색·현재 값)은 바뀌어도 된다
 */
async function tryOptions(label: string, get: () => HTMLSelectElement | null, fails: string[], max = 12): Promise<number> {
  const first = get();
  if (!first) {
    fails.push(`${label}: 칸 없음(시험 전제)`);
    return 0;
  }
  const values = [...first.options].map((o) => o.value).filter((v) => v !== '');
  const pick = values.length > max ? [...values.slice(0, max - 1), values[values.length - 1]!] : values;
  let n = 0;
  for (const v of pick) {
    const s = get();
    if (!s || s.disabled) break;
    const key = s.dataset.field ?? s.getAttribute('aria-label');
    const text = [...s.options].find((o) => o.value === v)?.textContent ?? v;
    s.focus();
    const before = snap();
    s.value = v;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    await quiet();
    n++;
    const after = snap();
    const opened = after.dialogs > before.dialogs;
    if (opened) {
      const d = desc(s);
      if (!ADVISED.test(d)) fails.push(`${label} 「${text}」: 예고 없이 대화 상자가 열림(칸 설명 「${d}」)`);
      else advised.add(d);
      await closeDialogs();
      continue;
    }
    for (const m of changed(before, after, ['doc', 'docs', 'space', 'ribbon', 'pal', 'menus', 'cmd'])) fails.push(`${label} 「${text}」: ${m}`);
    const act = document.activeElement as HTMLElement | null;
    const same = act === s || (!!act && act.tagName === 'SELECT' && (act.dataset.field ?? act.getAttribute('aria-label')) === key);
    if (!same) fails.push(`${label} 「${text}」: 초점이 ${where(act)}로 옮겨짐`);
  }
  return n;
}

// ---------------------------------------------------------------------------
// 시험
// ---------------------------------------------------------------------------

describe('427차 맥락 바뀜 없이(실제 앱)', () => {
  it('가) 초점만으로는 메뉴·명령·도면 탭·배치·보기·대화 상자·초점이 바뀌지 않는다(늘 있는 화면의 모든 칸)', async () => {
    const a = await openDoc('ctx427-a.dxf');
    await openDoc('ctx427-b.dxf');
    app.activate(a);
    await quiet();
    const line = [...a.doc.entityIndex.values()].find((e) => e.type === 'LINE');
    expect(line, '견본 도면의 선(시험 전제)').toBeTruthy();
    app.setSelection([line!.handle]);
    app.ui.openPalette('props');
    await quiet();
    const fails: string[] = [];
    let seen = 0;
    const pass = async (state: string) => {
      const list = [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !!el.closest(PERSIST) && shown(el) && !(el as HTMLButtonElement).disabled);
      for (const el of list) {
        if (!el.isConnected) continue;
        const before = snap();
        el.focus();
        if (document.activeElement !== el) continue;
        seen++;
        await quiet();
        for (const m of changed(before, snap(), ['doc', 'docs', 'space', 'depth', 'cmd', 'ribbon', 'pal', 'menus', 'dialogs', 'view'])) fails.push(`${state} ${where(el)}: ${m}`);
        if (document.activeElement !== el) fails.push(`${state} ${where(el)}: 초점이 ${where(document.activeElement)}로 옮겨짐`);
      }
    };
    await pass('편집 화면 + 특성 팔레트');
    app.ui.openPalette('layers');
    await quiet();
    await pass('도면층 팔레트');
    expect(fails).toEqual([]);
    // 눈멀지 않았다: 리본·탭 줄·상태 막대·명령행·팔레트 칸을 많이 보았다
    expect(seen).toBeGreaterThan(80);
  });

  it('다) 탭 줄(리본·팔레트·도면 탭·배치)은 화살표로 초점만 옮기고, 누르기로는 지금처럼 바꾼다', async () => {
    const fails: string[] = [];
    const check = async (label: string, tabs: () => HTMLElement[], selected: () => string, click: boolean) => {
      const list = tabs();
      if (list.length < 2) {
        fails.push(`${label}: 탭 ${list.length}개(시험 전제 — 둘 이상)`);
        return;
      }
      const was = selected();
      const i = Math.max(0, list.findIndex((t) => t.getAttribute('aria-selected') === 'true' || t.getAttribute('aria-current') === 'true' || t.classList.contains('active')));
      list[i]!.focus();
      press(list[i]!, 'ArrowRight');
      await quiet();
      const next = tabs()[(i + 1) % list.length]!;
      if (document.activeElement !== next) fails.push(`${label}: → 뒤 초점이 다음 탭이 아님(${where(document.activeElement)})`);
      if (selected() !== was) fails.push(`${label}: 화살표만으로 고른 것이 바뀜(${was} → ${selected()})`);
      if (!click) return;
      next.click();
      await quiet();
      if (selected() === was) fails.push(`${label}: 누르기로 바뀌지 않음(${was})`);
      tabs()[i]!.click();
      await quiet();
      if (selected() !== was) fails.push(`${label}: 다시 눌러 돌아가지 않음(${selected()})`);
    };
    await check('리본 탭', () => [...document.querySelectorAll<HTMLElement>('.ribbon-tabs [role="tab"]')], () => document.querySelector('.ribbon-tabs [aria-selected="true"]')?.id ?? '', true);
    app.ui.openPalette('props');
    await quiet();
    await check('팔레트 탭', () => [...document.querySelectorAll<HTMLElement>('.palette-tabs [role="tab"]')], () => document.querySelector('.palette-tabs [aria-selected="true"]')?.id ?? '', true);
    await check('도면 탭', () => [...document.querySelectorAll<HTMLElement>('.filetab-open')], () => app.active?.saveName ?? '(시작)', true);
    await check('배치 탭', () => [...document.querySelectorAll<HTMLElement>('.layouttabs [role="tab"]')], () => app.active?.displaySpace ?? '', false);
    expect(fails).toEqual([]);
  });

  it('나)·라) 늘 있는 화면의 고르기 상자: 값만으로 예고 없는 대화 상자·초점 옮김·도면/탭 바뀜이 없다(「…」 항목은 칸 설명으로 예고)', async () => {
    const fails: string[] = [];
    const st = app.active!;
    shell().palette.close();
    app.setSelection([]);
    // 리본 홈 탭의 고르기 상자
    // 리본 홈 탭(이미 고른 탭을 누르면 리본을 접으므로 고르지 않았을 때만)
    const home = document.querySelectorAll<HTMLElement>('.ribbon-tabs [role="tab"]')[0]!;
    if (home.getAttribute('aria-selected') !== 'true') home.click();
    await quiet();
    const combos = () => shell().combos;
    let tried = 0;
    // 도면층 상태: 저장된 상태가 없으면 ↓ 첫 항목이 곧 「새 도면층 상태…」(대화 상자), End는 「도면층 상태 관리…」
    tried += await tryOptions('리본 도면층 상태(저장된 상태 없음)', () => combos()?.layerState ?? null, fails);
    expect(saveLayerState(app, 'S427')).toBe(true);
    (shell() as unknown as { refreshRibbonState(): void }).refreshRibbonState();
    await quiet();
    // 이름 = 그 상태 복원(큰 바뀜 — 칸 설명 「고르면 복원」이 예고, 지킴)
    if (!/고르면 복원/.test(desc(combos()!.layerState!))) fails.push(`리본 도면층 상태: 복원 예고 없음(「${desc(combos()!.layerState!)}」)`);
    tried += await tryOptions('리본 도면층 상태(저장된 상태 하나)', () => combos()?.layerState ?? null, fails);
    tried += await tryOptions('리본 도면층', () => combos()?.layer ?? null, fails);
    tried += await tryOptions('리본 선종류', () => combos()?.linetype ?? null, fails);
    tried += await tryOptions('리본 선가중치', () => combos()?.lineweight ?? null, fails);
    // 특성 팔레트(선 하나를 고름) — 칸마다 다시 그린 뒤 같은 칸(data-field)
    const line = [...st.doc.entityIndex.values()].find((e) => e.type === 'LINE')!;
    app.setSelection([line.handle]);
    app.ui.openPalette('props');
    await quiet();
    const fields = [...new Set([...document.querySelectorAll<HTMLSelectElement>('.palette-body select[data-field]')].map((s) => s.dataset.field!))];
    if (fields.length < 3) fails.push(`특성 팔레트 고르기 칸 ${fields.length}개(시험 전제 — 셋 이상)`);
    for (const f of fields) tried += await tryOptions(`특성 「${f}」`, () => document.querySelector<HTMLSelectElement>(`.palette-body select[data-field="${f}"]`), fails, 6);
    // 도면층 팔레트 첫 줄의 선종류·선가중치
    app.setSelection([]);
    app.ui.openPalette('layers');
    await quiet();
    const rowSel = [...document.querySelectorAll<HTMLSelectElement>('.palette tr[data-layer] select')].slice(0, 2).map((s) => s.getAttribute('aria-label')!);
    for (const n of rowSel) tried += await tryOptions(`도면층 줄 「${n}」`, () => [...document.querySelectorAll<HTMLSelectElement>('.palette tr[data-layer] select')].find((s) => s.getAttribute('aria-label') === n) ?? null, fails, 6);
    // 표 셀 팔레트(견본에 표가 없어 넣는다 — fixture28 꼴): 배경 채우기·문자 색상 끝 「색 선택...」은 색 대화 상자
    const nh = () => st.session.newHandle();
    const ts = defaultTableStyle(true, 'T427');
    const saved = saveTableStyleOps(st.doc, nh, ts);
    st.session.commit({ label: 'TABLESTYLE', ops: saved.ops });
    const t = createTable({ cols: 3, colWidth: 40, dataRows: 3, rowLines: 1, first: 'title', second: 'header' }, ts);
    const added = addTableOps(st.doc, nh, { space: MODEL_SPACE, data: t, style: ts, styleHandle: saved.handle, insert: { x: 10, y: 100, z: 0 }, props: { ...entityDefaults() } });
    st.session.commit({ label: 'TABLE', ops: added.ops });
    expect(tableCellSelection(app)?.select(added.table.handle, { r: 2, c: 0 })).toBe(true);
    app.ui.openPalette('props');
    await quiet();
    for (const f of ['pf-cell-정렬', 'pf-cell-배경 채우기', 'pf-cell-문자 색상'])
      tried += await tryOptions(`표 셀 「${f.slice(8)}」`, () => document.querySelector<HTMLSelectElement>(`.palette-body select[data-field="${f}"]`), fails, 20);
    tableCellSelection(app)?.clear();
    shell().palette.close();
    await quiet();
    expect(fails).toEqual([]);
    expect(tried).toBeGreaterThan(40);
  });

  it('나)·라) 글 편집기 막대: 키보드로 지나가며 고른 값은 초점을 그 칸에 두고, 마우스·손가락은 지금처럼 글 칸으로 — 상자 항목은 칸 설명으로 예고', async () => {
    const fails: string[] = [];
    const ed = new TextEditor(app, { mode: 'mtext', label: '여러 줄 문자', text: 'abc', height: 2.5, style: 'Standard' });
    void ed.open();
    await quiet();
    const bar = document.querySelector<HTMLElement>('.te-bar')!;
    const box = document.querySelector<HTMLElement>('.te-box')!;
    const selects = () => [...bar.querySelectorAll<HTMLSelectElement>('select')];
    expect(selects().length, '글 편집기 고르기 칸(시험 전제)').toBeGreaterThanOrEqual(8);
    const pickIn = async (i: number, v: string) => {
      const s = selects()[i]!;
      s.focus();
      const was = dialogs();
      s.value = v;
      s.dispatchEvent(new Event('change', { bubbles: true }));
      await quiet();
      return { s, opened: dialogs() > was, text: [...s.options].find((o) => o.value === v)?.textContent ?? v, name: s.getAttribute('aria-label') ?? '' };
    };
    let kbSeen = 0;
    // 키보드: 닫힌 상자를 ↓로 지나가는 것처럼 값마다
    keyboard = true;
    for (let i = 0; i < selects().length; i++) {
      for (const v of [...selects()[i]!.options].map((o) => o.value).filter((x) => x !== '')) {
        const r = await pickIn(i, v);
        kbSeen++;
        if (r.opened) {
          if (!ADVISED.test(desc(r.s))) fails.push(`키보드 「${r.name}」 「${r.text}」: 예고 없이 대화 상자가 열림(칸 설명 「${desc(r.s)}」)`);
          else advised.add(desc(r.s));
          await closeDialogs();
          continue;
        }
        if (document.activeElement !== r.s) fails.push(`키보드 「${r.name}」 「${r.text}」: 초점이 ${where(document.activeElement)}로 옮겨짐`);
      }
    }
    keyboard = false;
    // 마우스·손가락(:focus-visible 아님): 지금처럼 고른 뒤 글 칸으로, 상자 항목은 지금처럼 상자
    let mouseDialogs = 0;
    for (let i = 0; i < selects().length; i++) {
      const values = [...selects()[i]!.options].map((o) => o.value).filter((x) => x !== '');
      const r = await pickIn(i, values[0]!);
      if (r.opened) await closeDialogs();
      else if (document.activeElement !== box) fails.push(`마우스 「${r.name}」 「${r.text}」: 글 칸으로 돌아가지 않음(${where(document.activeElement)})`);
      for (const v of values.filter((x) => ['more', 'other', 'settings'].includes(x))) {
        const d = await pickIn(i, v);
        if (d.opened) {
          mouseDialogs++;
          await closeDialogs();
        } else fails.push(`마우스 「${d.name}」 「${d.text}」: 대화 상자가 열리지 않음`);
      }
    }
    ed.cancel();
    await quiet();
    expect(fails).toEqual([]);
    expect(kbSeen).toBeGreaterThan(40);
    expect(mouseDialogs).toBe(3);
  });

  it('마) 예고 글(칸 설명)이 네 언어 사전으로 옮겨진다', () => {
    const fails: string[] = [];
    for (const d of advised) for (const lang of LANGS) if (HANGUL.test(String(translate(d, lang)))) fails.push(`${lang}: 「${d}」`);
    expect(fails).toEqual([]);
    // 리본 도면층 상태(복원 + 상자)와 「…」 상자 예고 — 둘 이상
    expect(advised.size).toBeGreaterThanOrEqual(2);
  });
});
