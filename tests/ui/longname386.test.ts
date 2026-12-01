// @vitest-environment jsdom
/**
 * 386차: 파일에서 온 아주 긴 이름 넘침 견딤 감사(STEP 273·NC 260·SKP 276차와 같은 주제). 표는 docs/CHANGELOG.md 386차 절.
 * DWG·DXF의 이름(파일·도면층·블록·배치 이름 …)은 띄어쓰기 없이 아주 길 수 있다(AutoCAD 이름 최대 255자·한글 300자·결합 문자). 그 이름이 드는 칸은
 *  (가) 창보다 넓어져 가로로 밀리거나 잘리지 않는다 — 줄을 바꾸거나(overflow-wrap: anywhere 꼴) 말줄임(넘침 숨김·말줄임·한 줄 + 폭 한도),
 *  (나) 말줄임이면 전체 이름을 볼 길(title)이 있고, (다) 보이는 줄만 그리는 목록이 없어 줄바꿈이 줄 높이를 깨지 않으며(그런 목록 0 — 표),
 *  (라) 이름이 든 글 틀(「… <{0}>:」·「배치 "{0}"이(가) …」)의 뒤 글이 DOM에 그대로 있다.
 * ㄱ) 정적: src/styles.css를 규칙으로 읽어 이름 칸 표(NAME_CELLS)마다 그 꼴이 서는지 본다 — 어긴 칸 목록 전체를 메시지로(386차 고치기 전 6칸:
 *     배치 탭·알림 글·바쁨 상자·메뉴·대화 상자 제목·대화 상자 몸).
 * ㄴ) 실제 앱(filetext376 꼴 — 진짜 startEditor, 견본 DXF의 이름을 줄 통째로 바꿔 읽음): 도면 탭·도면층 이름 칸·블록 팔레트·배치 탭·블록 편집기 줄의 title
 *     (배치 탭·블록 편집기 줄은 386차가 더함), LAYOUT D 물음과 배치 삭제 물음 상자 몸의 뒤 글.
 * jsdom은 배치를 재지 않아 실제 320 px 화면에서 재 보는 것은 이 시험 밖이다(CSS 글과 DOM 꼴로 판정).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { ft } from '../../src/app/filetext';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(filetext376 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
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
// 대화 상자·메뉴는 진짜. 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// ㄱ) 정적 — styles.css의 이름 칸 꼴
// ---------------------------------------------------------------------------

interface Rule {
  sels: string[];
  media: string;
  decls: Map<string, string>;
}

/** 맨 위 쉼표로만 선택자를 가른다(:is(…)·[…] 안 쉼표는 그대로) */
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

function parseCss(src: string): Rule[] {
  const css = src.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Rule[] = [];
  const stack: string[] = [];
  let buf = '';
  for (const ch of css) {
    if (ch === '{') {
      stack.push(buf.trim().replace(/\s+/g, ' '));
      buf = '';
    } else if (ch === '}') {
      const head = stack.pop() ?? '';
      if (!head.startsWith('@')) {
        const decls = new Map<string, string>();
        for (const d of buf.split(';')) {
          const i = d.indexOf(':');
          if (i > 0) decls.set(d.slice(0, i).trim(), d.slice(i + 1).trim().replace(/\s*!important$/, ''));
        }
        out.push({ sels: splitSelectors(head), media: stack.filter((s) => s.startsWith('@')).join(' '), decls });
      }
      buf = '';
    } else buf += ch;
  }
  return out;
}

const RULES = parseCss(readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8'));
/** 매체 조건 없는 규칙에서 그 선택자가 받는 선언(뒤 규칙이 앞을 덮는다) */
function declsOf(sel: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of RULES) if (!r.media && r.sels.includes(sel)) for (const [k, v] of r.decls) out.set(k, v);
  return out;
}

/**
 * 이름 칸 표. wrap: 줄을 바꾼다 — 그 선택자나 from(물려주는 조상 규칙)에 overflow-wrap: anywhere|break-word 또는 word-break: break-all|break-word
 * (word-break: break-word는 CSS Text 3이 normal + overflow-wrap: anywhere로 정한 옛 낱말), 제 white-space가 한 줄이 아님.
 * clip: 말줄임 — 제 넘침 숨김·말줄임, 한 줄(제 것이나 from), 폭 한도(제 것이나 from의 max-width·width, 또는 flex 부모 from의 min-width: 0).
 * fixed: 고르기 칸 — 제 width·max-width(목록을 열면 이름 전체).
 */
const NAME_CELLS: { sel: string; mode: 'wrap' | 'clip' | 'fixed'; from?: string[]; flexNone?: boolean; where: string }[] = [
  { sel: '.cmd-history', mode: 'wrap', where: '명령행 기록(도면층·블록·배치 이름 틀 글)' },
  { sel: '.cmd-prompt', mode: 'wrap', where: '명령행 물음 「… <{0}>:」' },
  { sel: '.toast-text', mode: 'wrap', where: '알림 글' },
  { sel: '.busy-box', mode: 'wrap', where: '바쁨 상자 「{0} 여는 중…」' },
  { sel: '.menu', mode: 'wrap', where: '메뉴 머리글·항목(상태 막대 「⋯」의 배치·주석 축척 이름, 그룹 필터 이름 등)' },
  { sel: '.dialog-title', mode: 'wrap', where: '대화 상자 제목(「속성 편집 - {0}」)' },
  { sel: '.dialog .body', mode: 'wrap', where: '대화 상자 몸(물음 글·입력 칸 이름 — 「배치 "{0}"이(가) …」·「"{0}"을(를) 앞으로 이동」)' },
  { sel: '.recent-name', mode: 'wrap', where: '최근 문서 이름' },
  { sel: '.start-error-name', mode: 'wrap', where: '시작 화면 열기 실패 파일 이름' },
  { sel: '.boot-recent button', mode: 'wrap', where: '처음 화면 최근 문서' },
  { sel: '.prop-row .v', mode: 'wrap', where: '특성 팔레트 값' },
  { sel: '.mv-res', mode: 'wrap', where: '휴대폰 결과 줄' },
  { sel: '.filetab span', mode: 'clip', from: ['.filetab'], where: '도면 탭 이름(title — 여는 단추)' },
  { sel: '.layouttab', mode: 'clip', flexNone: true, where: '배치 탭·블록 편집기 줄(title — 386차)' },
  { sel: 'table.grid td.layer-name', mode: 'clip', from: ['table.grid td'], where: '도면층 팔레트 이름 칸(title)' },
  { sel: '.mv-layer', mode: 'clip', from: ['.mv-title'], where: '휴대폰 개체 카드 도면층 이름(화면 읽기 이름 — 글 전체)' },
  { sel: '.rprop select', mode: 'fixed', where: '리본 도면층·선종류 고르기' },
  { sel: '.cell-select', mode: 'fixed', where: '도면층 팔레트 선종류 고르기' },
  { sel: '.prop-row.edit select', mode: 'fixed', where: '특성 팔레트 고르기' },
  { sel: '.form .form-row select', mode: 'fixed', where: '입력 대화 상자 고르기' },
];

const WRAPS = (d: Map<string, string>) => /^(anywhere|break-word)$/.test(d.get('overflow-wrap') ?? d.get('word-wrap') ?? '') || /^(break-all|break-word)$/.test(d.get('word-break') ?? '');
const ONE_LINE = (d: Map<string, string>) => /^(nowrap|pre)$/.test(d.get('white-space') ?? '');
const LIMIT = (d: Map<string, string>) => /\d/.test(d.get('max-width') ?? '') || /\d/.test(d.get('width') ?? '');

function violations(): string[] {
  const out: string[] = [];
  for (const c of NAME_CELLS) {
    const own = declsOf(c.sel);
    const from = (c.from ?? []).map(declsOf);
    const bad: string[] = [];
    if (!own.size) bad.push('규칙 없음');
    else if (c.mode === 'wrap') {
      if (![own, ...from].some(WRAPS)) bad.push('줄바꿈 꼴(overflow-wrap: anywhere) 없음');
      if (ONE_LINE(own)) bad.push('한 줄(white-space)');
    } else if (c.mode === 'clip') {
      if (!/^(hidden|clip)$/.test(own.get('overflow') ?? own.get('overflow-x') ?? '')) bad.push('넘침 숨김 없음');
      if (own.get('text-overflow') !== 'ellipsis') bad.push('말줄임 없음');
      if (![own, ...from].some(ONE_LINE)) bad.push('한 줄 아님');
      if (![own, ...from].some(LIMIT) && !from.some((d) => d.get('min-width') === '0')) bad.push('폭 한도 없음');
      if (c.flexNone && !/^none$|^0 0 /.test(own.get('flex') ?? '') && own.get('flex-shrink') !== '0') bad.push('flex: none 없음(탭이 많으면 줄어 말줄임)');
    } else if (!LIMIT(own)) bad.push('폭 한도 없음');
    if (bad.length) out.push(`${c.sel} — ${c.where}: ${bad.join(', ')}`);
  }
  return out;
}

describe('ㄱ) 정적 — 이름이 드는 칸은 줄을 바꾸거나 말줄임·폭 한도가 있다(styles.css)', () => {
  it('이름 칸 표의 모든 칸이 제 꼴을 갖는다(어긴 칸 목록 전체)', () => {
    expect(violations()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// ㄴ) 실제 앱 — 아주 긴 이름의 도면
// ---------------------------------------------------------------------------

const C = String.fromCharCode;
/** 띄어쓰기·하이픈 없는 255자 도면층 이름(줄을 나눌 자리가 없다) */
const LAYER = `A_WALL_FULL_${'X'.repeat(243)}`;
/** 한글 300자 블록 이름 */
const BLOCK = '블'.repeat(300);
/** 결합 문자(e + U+0301)와 밑줄로 된 배치 이름 둘 */
const LAYOUT1 = `${`e${C(0x301)}`.repeat(60)}_${'L'.repeat(190)}`;
const LAYOUT2 = `SHEET_${'Z'.repeat(249)}`;
/** 파일 이름 */
const FILE = `P_${'Q'.repeat(250)}.dxf`;
const RENAME = new Map<string, string>([
  ['가공', LAYER],
  ['M8_BOLT', BLOCK],
  ['Layout1', LAYOUT1],
  ['A3 도면', LAYOUT2],
]);
function longDxf(): ArrayBuffer {
  const lines = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'), 'utf8').split('\n');
  const b = new TextEncoder().encode(lines.map((l) => RENAME.get(l) ?? l).join('\n'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

// 그리기 틀(rAF): 모아 두었다가 flushFrames로 돌린다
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

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);
const dlg = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => (d.getAttribute('aria-label') ?? '').startsWith(label)) ?? null;
const paper = () => app.active!.doc.layouts.filter((l) => !/^\*MODEL_SPACE$/i.test(l.blockName));

let app: App;

beforeAll(async () => {
  // 여는 길·보기 모드 안내가 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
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
  expect(await app.openFile(FILE, longDxf(), 'sample')).toBeTruthy();
  await quiet();
  // 리더가 긴 이름을 자르지 않고 그대로 읽었다(시험의 앞 조건)
  const d = app.active!.doc;
  expect([...d.layers.values()].map((l) => l.name)).toContain(LAYER);
  expect([...d.blocks.values()].map((b) => b.name)).toContain(BLOCK);
  expect(paper().map((l) => l.name).sort()).toEqual([LAYOUT1, LAYOUT2].sort());
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

describe('ㄴ) 실제 앱 — 아주 긴 이름의 도면(띄어쓰기 없는 255자·한글 300자·결합 문자)', () => {
  it('도면 탭: 이름 글 그대로, 여는 단추 title에 이름 전체(ft)', () => {
    const open = [...document.querySelectorAll<HTMLButtonElement>('.filetab-open')].find((b) => b.textContent === FILE);
    expect(open, '긴 이름 도면 탭').toBeTruthy();
    expect(open!.title.startsWith(ft(FILE))).toBe(true);
  });

  it('배치 탭: 이름 글 그대로, title에 이름 전체(ft — 386차가 더함), 모형 탭은 title 없음', () => {
    const tabs = [...document.querySelectorAll<HTMLButtonElement>('button.layouttab[data-layout]')];
    for (const name of [LAYOUT1, LAYOUT2]) {
      const t = tabs.find((b) => b.textContent === name);
      expect(t, name.slice(0, 12)).toBeTruthy();
      expect(t!.title, `배치 탭 title ${name.slice(0, 12)}…`).toBe(ft(name));
    }
    expect(tabs.find((b) => b.textContent === '모형')?.hasAttribute('title')).toBe(false);
  });

  it('블록 편집기 줄: 「블록 편집기: {0}」 글과 같은 title(386차가 더함), 상태 막대 글에도 이름 전체', () => {
    const st = app.active! as unknown as { blockEdit: unknown };
    const before = st.blockEdit;
    st.blockEdit = { name: BLOCK };
    try {
      app.ui.refreshLayouts();
      app.ui.refreshStatus();
      const label = document.querySelector<HTMLElement>('.layouttab.blockedit-label')!;
      expect(label.textContent).toBe(`블록 편집기: ${ft(BLOCK)}`);
      expect(label.title).toBe(`블록 편집기: ${ft(BLOCK)}`);
      expect([...document.querySelectorAll('.statusbar .status-text')].map((s) => s.textContent)).toContain(`블록 편집기: ${ft(BLOCK)}`);
    } finally {
      st.blockEdit = before;
      app.ui.refreshLayouts();
      app.ui.refreshStatus();
    }
    expect(document.querySelector('.layouttab.blockedit-label')).toBeNull();
  });

  it('도면층 팔레트: 이름 칸 글 그대로, title이 이름 전체(ft)로 시작한다', async () => {
    app.ui.openPalette('layers');
    await quiet();
    const cell = [...document.querySelectorAll<HTMLTableCellElement>('td.layer-name')].find((c) => c.textContent === LAYER);
    expect(cell, '긴 도면층 이름 칸').toBeTruthy();
    expect(cell!.title.startsWith(ft(LAYER))).toBe(true);
  });

  it('블록 팔레트: 이름 글 그대로, title에 이름 전체(ft)', async () => {
    void app.run('BLOCKSPALETTE');
    await quiet();
    const item = [...document.querySelectorAll<HTMLElement>('.bp-item')].find((el) => el.querySelector('span')?.textContent === BLOCK);
    expect(item, '긴 블록 이름 항목').toBeTruthy();
    expect(item!.title.startsWith(ft(BLOCK))).toBe(true);
    void app.run('BLOCKSPALETTECLOSE');
    await quiet();
  });

  it('LAYOUT D: 물음 「… <{0}>:」의 뒤 글과 배치 삭제 물음 상자 몸의 뒤 글이 그대로, 취소하면 배치가 그대로', async () => {
    const def = paper()[0]!.name;
    void app.run('LAYOUT', 'D');
    await quiet();
    expect(document.querySelector('.cmd-prompt')!.textContent).toBe(`삭제할 배치 이름 입력 <${ft(def)}>:`);
    app.submitInput('');
    await vi.waitFor(() => expect(dlg('배치 삭제'), '배치 삭제 물음 상자').not.toBeNull(), { timeout: 4000 });
    const box = dlg('배치 삭제')!;
    expect(box.querySelector('.dialog .body')!.textContent).toBe(`배치 "${ft(def)}"이(가) 영구적으로 삭제됩니다(명령 취소로 되돌릴 수 있습니다).`);
    [...box.querySelectorAll<HTMLButtonElement>('footer .btn')].find((b) => b.textContent === '취소')!.click();
    await quiet();
    expect(dlg('배치 삭제')).toBeNull();
    expect(paper().map((l) => l.name).sort()).toEqual([LAYOUT1, LAYOUT2].sort());
  });

  it('끝: 잡히지 않은 예외 없음', () => {
    expect(unhandled).toEqual([]);
  });
});
