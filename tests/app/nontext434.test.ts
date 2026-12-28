// @vitest-environment jsdom
/**
 * 434차: 글 아닌 내용 대체 감사(WCAG 1.1.1 — NC 312·SKP 326·STEP 323차와 같은 주제). 표는 docs/CHANGELOG.md 434차 절.
 * 화면 낭독기 사용자는 그림을 볼 수 없다 — 뜻 있는 그림(도면 캔버스·미리보기·뜻을 전하는 기호)에 대체 글이 없으면 무엇인지 모르고,
 * 꾸밈 그림(이름 있는 단추 안 아이콘)이 숨지 않으면 「그림, 그림…」을 들으며 헤맨다. 진짜 시작 길(src/editor.ts startEditor — names424 꼴)에서
 *  가) 보이는 svg·img·canvas·[role=img]는 숨김(aria-hidden·alt="")이거나 이름이 있고, 이름 있는 누를 칸 안 그림은 숨김
 *      (434차가 고친 것: 여러 줄 편집 도구(MLEDIT) 그림 열두 칸 — mlinecmds.ts toolIcon 틀에 aria-hidden),
 *  나) 누를 칸 이름이 기호 글자뿐이 아니다(434차: CAD 표준 구성 ▲·▼ — 앱 규칙 「기호 단추는 풀이가 이름」),
 *  마) 뜻을 전하는 기호 글자(▲ 등)가 글 없이 읽히지 않는다(434차: 문자 스타일 목록 주석 표지 ▲ → role=img 「주석」),
 *  다) 도면 캔버스는 role=img 「도면」 + 지금 도면 탭·배치 탭 글 설명, 연 도면이 없으면 숨김, 덧그림 캔버스는 숨김(434차 — view.ts·ui/shell.ts),
 *  라) 소스 글 표: src/app의 캔버스·SVG 틀·SVG 미리보기·img 자리마다 이름·숨김·옆 글(KEPT) — 표 밖 새 자리면 실패
 *      (434차: INSERT·치수 스타일 둘·문자 스타일 미리보기 캔버스에 role=img 「미리보기」),
 *  바) 새로 단 이름 글이 네 언어 사전으로 옮겨진다(새 원문 0).
 * 상태: 첫 화면·응용프로그램 메뉴·도면 열림·리본 탭·특성 팔레트·도면층 팔레트·대화 상자 셋(MLEDIT·STANDARDS·STYLE). 어긴 것 목록 전체를 메시지로 낸다.
 * jsdom은 CSS를 풀지 않으므로 그 상태에서 styles.css가 숨기는 칸은 CSS_HIDDEN(names424 편집 화면 표)으로 뺀다. site-kit 언어 메뉴는 셈 밖.
 * 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { closeMenu } from '../../src/app/ui/dom';
import { withAnnotativeFlag } from '../../src/edit/annoscale/xdata';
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
const ROOT = process.cwd();
const sample = (() => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const press = (el: EventTarget, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

async function closeDialogs(): Promise<void> {
  for (const b of [...document.querySelectorAll<HTMLElement>('.dialog-back')].reverse()) press(b, 'Escape');
  await quiet();
}
/** 견본 도면 하나를 연 채로(이미 열었으면 그대로) */
async function ensureDoc(): Promise<DocState> {
  if (!app.active) {
    const st = await app.openFile('nontext434.dxf', sample.slice(0), 'sample');
    expect(st, '견본 도면 열기').toBeTruthy();
    await quiet();
  }
  return app.active!;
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
// 보이는 그림·누를 칸·기호 글자
// ---------------------------------------------------------------------------

const GRAPHIC = 'svg, img, canvas, [role="img"]';
const CONTROL = 'button, a[href], [role="button"], [role^="menuitem"], [role="tab"], [role="option"]';
/** 편집 화면(가는 포인터)에서 styles.css가 숨기는 칸(names424 CSS_HIDDEN edit) + site-kit 언어 메뉴(셈 밖) */
const GONE = ['[hidden]', '[inert]', '.viewbar', '.mode-btn', '.coarse-only', '.start .view-copy', '.statusbar > .st-hidden', '.ribbon.collapsed', '.language-control', '.language-list'].join(', ');
/** 뜻을 전하는 기호 글자(켜짐 표시 ✓·펼침 ▾는 셈 밖 — 글자 이름 「check mark」·aria-haspopup·aria-expanded가 뜻을 전한다) */
const SYMBOL = /[▲▼◀▶●■◆★⚠]/u;
const HANGUL = /[가-힣]/;
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;

const gone = (el: Element) => !!el.closest(GONE);
const ariaHidden = (el: Element) => !!el.closest('[aria-hidden="true"]');
/** 접근 이름 셈에 드는 글(aria-hidden 빼고, role=img·img는 그 이름) */
function textOf(n: Node): string {
  if (n.nodeType === 3) return n.textContent ?? '';
  if (!(n instanceof Element)) return '';
  if (n.getAttribute('aria-hidden') === 'true' || n.matches('script, style')) return '';
  if (n.getAttribute('role') === 'img') return n.getAttribute('aria-label') ?? '';
  if (n instanceof HTMLImageElement) return n.alt;
  return [...n.childNodes].map(textOf).join('');
}
const refsText = (ids: string) =>
  ids
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')
    .trim();
/** 누를 칸 접근 이름: aria-labelledby → aria-label → 글 → title */
function accName(el: Element): string {
  const by = el.getAttribute('aria-labelledby');
  if (by) return refsText(by);
  const label = el.getAttribute('aria-label')?.trim();
  if (label) return label;
  return textOf(el).replace(/\s+/g, ' ').trim() || (el.getAttribute('title') ?? '');
}
/** 그림 이름: aria-labelledby → aria-label → img alt → svg title */
function graphicName(el: Element): string {
  const by = el.getAttribute('aria-labelledby');
  if (by) return refsText(by);
  return (el.getAttribute('aria-label') ?? (el instanceof HTMLImageElement ? el.alt : el.querySelector(':scope > title')?.textContent) ?? '').trim();
}
const desc = (el: Element) => {
  const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : '';
  const name = el.matches(CONTROL) ? ` 「${accName(el)}」` : '';
  return `${el.tagName.toLowerCase()}${cls}${name}`;
};

let seenGraphics = 0;
/** 가)라) 보이는 그림마다: 숨김이거나 이름이 있고, 이름 있는 누를 칸 안 그림은 숨김(목록 항목 썸네일·표지는 옆 이름 글 — 라) */
function graphicFails(where: string, root: ParentNode = document): string[] {
  const out: string[] = [];
  for (const g of root.querySelectorAll(GRAPHIC)) {
    if (g.parentElement?.closest('svg') || gone(g)) continue;
    seenGraphics++;
    if (ariaHidden(g)) continue;
    const role = g.getAttribute('role');
    if (role === 'presentation' || role === 'none' || (g instanceof HTMLImageElement && g.getAttribute('alt') === '')) continue;
    const ctl = g.parentElement?.closest(CONTROL);
    if (ctl) {
      if (ctl.getAttribute('role') === 'option' && textOf(ctl).trim()) continue;
      out.push(`${where}: 누를 칸 ${desc(ctl)} 안 그림 ${desc(g)}이 숨지 않음(aria-hidden 없음)`);
      continue;
    }
    if (!graphicName(g)) out.push(`${where}: 그림 ${desc(g)} — 이름도 숨김도 없음`);
  }
  return out;
}
/** 나) 보이는 누를 칸 이름이 기호 글자뿐 */
function glyphNameFails(where: string, root: ParentNode = document): string[] {
  const out: string[] = [];
  for (const c of root.querySelectorAll(CONTROL)) {
    if (gone(c) || ariaHidden(c)) continue;
    const name = accName(c);
    if (name && !/[\p{L}\p{N}]/u.test(name)) out.push(`${where}: ${desc(c)} — 누를 칸 이름이 기호 글자뿐`);
  }
  return out;
}
/** 마) 뜻을 전하는 기호 글자가 글 없이 읽힘(role=img 이름 안·aria-hidden·이름을 aria-label로 단 누를 칸 안은 지킴) */
function symbolFails(where: string, root: Node = document.body): string[] {
  const out: string[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = n.textContent ?? '';
    const p = n.parentElement;
    if (!SYMBOL.test(t) || !p || gone(p) || ariaHidden(p) || p.closest('script, style, [role="img"][aria-label]')) continue;
    const ctl = p.closest(CONTROL);
    if (ctl && (ctl.hasAttribute('aria-label') || ctl.hasAttribute('aria-labelledby'))) continue;
    out.push(`${where}: 기호 글자 「${t.trim()}」가 뜻을 글 없이 전함(${desc(ctl ?? p)})`);
  }
  return out;
}
const audit = (where: string, root?: HTMLElement): string[] => [...graphicFails(where, root), ...glyphNameFails(where, root), ...symbolFails(where, root)];

/** 제목이 title인 대화 상자를 시간 안에서 기다린다(공용 규칙 13번) */
async function dialogOpen(title: string, fails: string[]): Promise<HTMLElement | null> {
  const find = () => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => d.querySelector('.dialog-title')?.textContent === title) ?? null;
  try {
    await vi.waitFor(
      () => {
        if (!find()) throw new Error(title);
      },
      { timeout: 3000, interval: 10 },
    );
  } catch {
    fails.push(`대화 상자 「${title}」가 열리지 않음`);
  }
  return find();
}

describe('글 아닌 내용에 대체 글이 있다(WCAG 1.1.1 — 434차)', () => {
  it('가)나)마) 첫 화면·응용프로그램 메뉴·도면 열림·리본 탭·특성·도면층 팔레트: 그림은 숨김이거나 이름, 누를 칸 안 그림은 숨김, 기호 글자만으로 뜻을 전하지 않음', async () => {
    const fails: string[] = [];
    seenGraphics = 0;
    fails.push(...audit('첫 화면'));
    document.querySelector<HTMLButtonElement>('.app-button')!.click();
    await quiet();
    fails.push(...audit('응용프로그램 메뉴'));
    closeMenu();
    await quiet();
    await ensureDoc();
    fails.push(...audit('도면 열림'));
    const tab = document.querySelectorAll<HTMLElement>('.ribbon-tabs [role="tab"]')[1]!;
    tab.click();
    await quiet();
    fails.push(...audit(`리본 「${tab.textContent}」`));
    app.ui.openPalette('props');
    await quiet();
    fails.push(...audit('특성 팔레트'));
    app.ui.openPalette('layers');
    await quiet();
    fails.push(...audit('도면층 팔레트'));
    expect(fails).toEqual([]);
    // 눈멀지 않았다: 리본·빠른 막대·상태 막대·메뉴·팔레트 아이콘을 여럿 보았다
    expect(seenGraphics).toBeGreaterThan(60);
  });

  it('가)나)라)마) 대화 상자: 여러 줄 편집 도구(MLEDIT)·CAD 표준 구성(STANDARDS)·문자 스타일(STYLE — 주석 스타일 표지·미리보기)', async () => {
    const st = await ensureDoc();
    const fails: string[] = [];
    // 주석 문자 스타일 하나(목록 표지 ▲)
    const ts = [...st.doc.textStyles.values()].find((s) => s.name && !(s.flags & 1))!;
    const had = ts.xdata;
    ts.xdata = withAnnotativeFlag(ts.xdata, true);
    try {
      for (const [cmd, title] of [
        ['MLEDIT', '여러 줄 편집 도구'],
        ['STANDARDS', '표준 구성'],
        ['STYLE', '문자 스타일'],
      ] as const) {
        void app.run(cmd).catch(() => {});
        const dlg = await dialogOpen(title, fails);
        if (dlg) {
          const where = `대화 상자 「${title}」`;
          fails.push(...audit(where, dlg));
          if (cmd === 'STYLE') {
            const opt = [...dlg.querySelectorAll('[role="option"]')].find((o) => o.textContent?.includes(ts.name));
            const name = opt ? textOf(opt) : '(줄 없음)';
            if (!name.includes('주석')) fails.push(`${where}: 주석 스타일 줄 이름 「${name.trim()}」에 「주석」이 없음`);
            if (!dlg.querySelector('canvas')) fails.push(`${where}: 미리보기 캔버스가 없음(눈멂)`);
          }
        }
        await closeDialogs();
      }
    } finally {
      ts.xdata = had;
      app.cancel(true);
      await quiet();
    }
    expect(fails).toEqual([]);
  });

  it('다) 도면 캔버스: 연 도면이 없으면 숨김, 열면 role=img 「도면」 + 지금 도면 탭·배치 탭 글 설명, 덧그림 캔버스는 숨김', async () => {
    const st = await ensureDoc();
    const { CadView } = await vi.importActual<typeof import('../../src/app/view')>('../../src/app/view');
    const host = document.body.appendChild(document.createElement('div'));
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => gl.noop) as never;
    let v: InstanceType<typeof CadView>;
    try {
      v = new CadView(host);
    } finally {
      HTMLCanvasElement.prototype.getContext = get;
    }
    const fails: string[] = [];
    try {
      const glc = v.glCanvas;
      const ovc = (v as unknown as { ovCanvas: HTMLCanvasElement }).ovCanvas;
      fails.push(...graphicFails('도면 캔버스(연 도면 없음)', host));
      if (glc.getAttribute('aria-hidden') !== 'true') fails.push('연 도면이 없는데 도면 캔버스가 화면 낭독기에 보임');
      v.setState(st);
      fails.push(...graphicFails('도면 캔버스(도면 열림)', host));
      if (glc.getAttribute('aria-hidden') === 'true') fails.push('도면을 열었는데 도면 캔버스가 숨어 있음');
      if (glc.getAttribute('role') !== 'img' || glc.getAttribute('aria-label') !== '도면') fails.push(`도면 캔버스 역할·이름 「${glc.getAttribute('role')}」·「${glc.getAttribute('aria-label')}」(role=img·「도면」이어야)`);
      const about = refsText(glc.getAttribute('aria-describedby') ?? '');
      if (!about.includes(st.saveName) || !about.includes('모형')) fails.push(`도면 캔버스 설명 「${about}」에 지금 도면 「${st.saveName}」·배치 「모형」이 없음`);
      if (ovc.getAttribute('aria-hidden') !== 'true') fails.push('덧그림 캔버스(커서·그립·스냅 표지)가 숨지 않음');
      v.setState(null);
      if (glc.getAttribute('aria-hidden') !== 'true') fails.push('도면을 닫았는데(setState null) 도면 캔버스가 다시 숨지 않음');
    } finally {
      v.setState(null);
      host.remove();
      frames.clear();
    }
    expect(fails).toEqual([]);
  });

  it('라) 소스 글 표: 캔버스·SVG 틀·SVG 미리보기·img 자리마다 이름·숨김·옆 글 — 표 밖 새 자리면 실패', () => {
    const SRC = new Map<string, string>();
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith('.ts')) SRC.set(relative(ROOT, p).split('\\').join('/'), readFileSync(p, 'utf8'));
      }
    };
    walk(join(ROOT, 'src/app'));
    /** 이름·숨김 없이 두는 h('canvas') 자리: role=option 안 썸네일(옆 블록 이름 글 — 라) */
    const KEPT_CANVAS: Record<string, RegExp> = {
      'src/app/designcenter.ts': /const cv = h\('canvas', \{\}\)/,
      'src/app/blkcmds-palette.ts': /const c = h\('canvas', \{ width: 74, height: 58 \}\)/,
    };
    /** document.createElement('canvas') 자리: 도면 GL·덧그림(다 — 위 DOM 시험)·화면 밖 그리기(DOM에 붙지 않음) */
    // 776차: view.ts 셋째는 큰 강조를 떠 두는 그림(화면에 붙지 않고 덧그림에 얹는다)
    // 805차: 지반의 그림을 떠 두는 것(화면에 붙지 않고 덧그림에 얹는다. 판이 같은 것을 글과 표로 말한다)
    const CREATED: Record<string, number> = { 'src/app/blkcmds-misc.ts': 1, 'src/app/export.ts': 1, 'src/app/pdfraster.ts': 1, 'src/app/refs.ts': 1, 'src/app/terrain-ui.ts': 1, 'src/app/view.ts': 3 };
    /** SVG 글 틀이 숨지 않아도 되는 자리: SVG 파일 내보내기(화면 밖) */
    const SVG_FILE = new Set(['src/app/export.ts']);
    const fails: string[] = [];
    const created: Record<string, number> = {};
    let canvases = 0;
    let templates = 0;
    for (const [f, s] of SRC) {
      s.split('\n').forEach((l, i) => {
        const at = `${f}:${i + 1}`;
        if (l.includes("h('canvas'")) {
          canvases++;
          if (!/'aria-label'|'aria-hidden'/.test(l) && !KEPT_CANVAS[f]?.test(l)) fails.push(`${at}: 이름·숨김 없는 캔버스 — ${l.trim().slice(0, 100)}`);
        }
        if (l.includes("document.createElement('canvas')")) created[f] = (created[f] ?? 0) + 1;
        if (/[`'"]<svg[\s>]/.test(l) && !SVG_FILE.has(f)) {
          templates++;
          if (!l.includes('aria-hidden="true"')) fails.push(`${at}: 숨지 않는 SVG 글 틀(아이콘은 aria-hidden="true") — ${l.trim().slice(0, 100)}`);
        }
        if (l.includes("h('img'") && !/\balt:/.test(l)) fails.push(`${at}: alt 없는 img`);
      });
      const ns = s.split("createElementNS(NS, 'svg')").length - 1;
      const named = s.split("svg.setAttribute('role', 'img')").length - 1;
      if (ns !== named) fails.push(`${f}: SVG 미리보기 ${ns}곳 가운데 role=img ${named}곳`);
    }
    expect(created, 'document.createElement(canvas) 자리 표 — 새 자리는 화면에 붙는지 보고 표에').toEqual(CREATED);
    expect(fails).toEqual([]);
    // 눈멀지 않았다: 캔버스 열둘(808차 — 개정 표시에서 구름을 두를 자리의 그림은 숨김: 옆 목록이 구름마다 글로 말하고 빼거나 두른다, 801차 — 배치 한꺼번에 만들기의 모형 그림은 숨김: 목록이 글로 말한다, 만들 배치의 그림은 이름이 있음. 797차 — 모형에 든 도면의 그림판은 숨김: 목록이 같은 것을 글로 말한다)·아이콘 틀 넷(icons·layerfilter-ui·annoscale-status·mlinecmds)을 보았다
    // 820차: 타일 나누기 판의 면 그림(숨김: 단추의 글이 면과 온 장 · 자른 장을 말한다)
    // 819차: 전개도 판의 벽 그림(숨김: 단추의 글이 벽의 글자와 폭과 문 · 창의 수를 말한다)
    expect([canvases, templates]).toEqual([12, 6]);
  });

  it('바) 434차가 단 이름 글(도면·미리보기·주석·위로 이동·아래로 이동)이 네 언어 사전으로 옮겨진다', () => {
    const miss: string[] = [];
    for (const k of ['도면', '미리보기', '주석', '위로 이동', '아래로 이동'])
      for (const lang of LANGS) {
        const t = translate(k, lang);
        if (t === k || HANGUL.test(t)) miss.push(`${lang}: ${k} → ${t}`);
      }
    expect(miss).toEqual([]);
  });
});
