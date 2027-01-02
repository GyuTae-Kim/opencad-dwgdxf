// @vitest-environment jsdom
/**
 * 432차: 일관된 식별 감사(WCAG 3.2.4 — NC 310·SKP 324·STEP 321차와 같은 주제). 표는 docs/CHANGELOG.md 432차 절.
 * 인지 장애·화면 낭독기·음성 조작 사용자는 「이 일은 이 이름」으로 익혀 쓴다. 진짜 시작 길(src/editor.ts startEditor — gestures426 꼴)에서
 * 같은 일이 나오는 자리(빠른 막대·제목 막대·상태 막대·도면 탭·시작 화면·리본 탭마다·응용프로그램 메뉴·오른쪽 누름 메뉴 셋·휴대폰 보기 단추 줄·더 보기)를 모아
 * 「일」은 누르면 부르는 길(명령 이름·인자, 파일 고르기·팔레트·전체 보기 등 — 가짜로 받아 적기만 한다)로 가른다.
 *  가) 같은 일 · 다른 이름: 두 자리 넘게 나오는 일의 이름(보이는 글, 아이콘만이면 접근 이름 — 키 안내 괄호·말줄임 뺌)이 다르면 GROUPS 표에 있어야 하고,
 *      모든 자리 이름이 표의 핵심 낱말을 품어야 한다(대상·CAD 명령 이름 덧붙임은 지킴). 같은 일의 그림(아이콘)은 하나(✕ close·close2는 같은 그림).
 *      432차가 고친 것: 리본 「범위」 → 「전체 보기」(풍선 「전체 보기(범위)」), 빠른 막대 「다시 실행」 → 「명령 복구」·「PDF로 인쇄」 → 「플롯」,
 *      오른쪽 누름 「좌표 확인」 → 「점 좌표 (ID)」·「빠른 선택...」 → 「신속 선택」, 익스프레스 「중복 삭제」 → 「중복 정리」·「블록 대체」 → 「블록 대치」(그림도),
 *      도면 탭 「+」 그림 plus → open, 리본 VPMAX 그림 fullscreen → viewport.
 *  나) 같은 그림 · 다른 일: 아이콘만 있는 칸끼리 같은 그림이 다른 일이면 어김(✕ 닫기 무리는 지킴). 아이콘만 있는 칸의 그림을 보이는 이름이 있는 다른 일이
 *      쓰는 것은 KEPT_SHARED 표 그대로여야 한다(보이는 이름이 일을 가름 — 새 겹침만 잡는다; 그림을 새로 그리는 것은 사용자 결정 거리).
 *  다) 키 안내 꼴: 꾸밈 키는 Ctrl·Shift·Alt 차례, 「+」 앞뒤 빈칸·「^Z」·「CTRL」 없음 — 한국어와 네 언어(독일어 Strg·Umschalt도 같은 차례).
 *      도움말 표·리본 풍선 「Shift+Ctrl+L」 → 「Ctrl+Shift+L」(432차). 독일어 Strg ↔ Ctrl 섞임·맥 ⌘는 앞 차수 결정 거리라 보지 않는다.
 *  라) 네 언어: 무리마다 사전의 핵심 낱말 번역(STEMS — 바탕 열쇠 번역에 들어 있어야 함)이 모든 자리 이름의 번역에 들어 있다.
 *      432차가 맞춘 값: 「전체 보기(범위)」 넷, en 「명령 복구」 Redo, ja 「명령 취소 (Ctrl+Z)」·「플롯」(印刷 → プロット)·「등각 제도」(等角投影図法 → アイソメトリック製図), zh 「찾기...」.
 * 도면층 팔레트 줄 토글(켜짐·잠김 — 상태 이름은 424차)·필터 메뉴는 모으지 않는다(같은 낱말 — 표에 지킴). 어긴 것 목록 전체를 메시지로 낸다.
 * 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { commandMenu, idleMenu } from '../../src/app/ctxmenu';
import { DocState } from '../../src/app/docstate';
import type { ContextMenuItem } from '../../src/app/hooks';
import { closeMenu } from '../../src/app/ui/dom';
import { ICONS } from '../../src/app/ui/icons';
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
    aiming = false;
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
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

// ---------------------------------------------------------------------------
// 표
// ---------------------------------------------------------------------------

const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
type Lang = (typeof LANGS)[number];
/**
 * 같은 일 무리: core = 모든 자리 이름이 품는 핵심 낱말, stems = 네 언어 사전의 그 낱말 번역(소문자 — base(없으면 core) 열쇠의 번역에 들어 있다),
 * extra = 이름 밖 같은 일 글(도움말 표·풍선)도 같은 낱말로
 */
const GROUPS: Record<string, { core: string; base?: string; stems?: Record<Lang, string>; extra?: string[] }> = {
  CLOSE: { core: '닫기', stems: { en: 'close', ja: '閉じる', 'zh-CN': '关闭', de: 'schließen' } },
  OPEN: { core: '열기', stems: { en: 'open', ja: '開く', 'zh-CN': '打开', de: 'öffnen' } },
  QSAVE: { core: '저장', stems: { en: 'save', ja: '保存', 'zh-CN': '保存', de: 'speichern' } },
  NEW: { core: '새', base: '새로 만들기', stems: { en: 'new', ja: '新規', 'zh-CN': '新建', de: 'neu' } },
  // ja는 AutoCAD 일본어판 낱말 印刷(742차 — 画層プロパティ管理·-LAYER 도움말의 印刷·印刷スタイル. 303·432차의 プロット은 같은 사전 다수로 고른 값이라 바꿨다)
  PLOT: { core: '플롯', stems: { en: 'plot', ja: '印刷', 'zh-CN': '打印', de: 'plott' } },
  COPY: { core: '복사', stems: { en: 'copy', ja: 'コピー', 'zh-CN': '复制', de: 'kopier' } },
  ZOOMEXTENTS: { core: '전체 보기', stems: { en: 'fit to view', ja: '全体を表示', 'zh-CN': '适合窗口', de: 'gesamtansicht' }, extra: ['전체 보기(범위)'] },
  // 822차: 리본의 단추는 짧은 이름, 휴대폰의 더 보기는 부하표까지
  ROOMLIGHT: { core: '조도 계산', stems: { en: 'illuminance', ja: '照度計算', 'zh-CN': '照度计算', de: 'beleuchtungsstärke' } },
  COVERAGE: { core: '덮는 범위', stems: { en: 'coverage', ja: 'カバー範囲', 'zh-CN': '覆盖范围', de: 'abdeckung' } },
  CIRCUITS: { core: '전기 회로', stems: { en: 'circuits', ja: '電気回路', 'zh-CN': '电气回路', de: 'stromkreise' } },
  ZOOMIN: { core: '확대', stems: { en: 'zoom in', ja: '拡大', 'zh-CN': '放大', de: 'vergrößer' } },
  ZOOMOUT: { core: '축소', stems: { en: 'zoom out', ja: '縮小', 'zh-CN': '缩小', de: 'verklein' } },
  PAN: { core: '초점이동', stems: { en: 'pan', ja: '画面移動', 'zh-CN': '平移', de: 'pan' } },
  ZOOMPREVIOUS: { core: '이전', stems: { en: 'previous', ja: '前', 'zh-CN': '上一个', de: 'vorherig' } },
  U: { core: '명령 취소', stems: { en: 'undo', ja: 'コマンドの取り消し', 'zh-CN': '撤销', de: 'rückgängig' } },
  REDO: { core: '명령 복구', stems: { en: 'redo', ja: 'コマンドのやり直し', 'zh-CN': '恢复命令', de: 'befehlswiederherstellung' } },
  HELP: { core: '도움말', stems: { en: 'help', ja: 'ヘルプ', 'zh-CN': '帮助', de: 'hilfe' } },
  PROPERTIES: { core: '특성', stems: { en: 'propert', ja: 'プロパティ', 'zh-CN': '特性', de: 'eigenschaft' } },
  VPMAX: { core: '최대화', stems: { en: 'maximize', ja: '最大化', 'zh-CN': '最大化', de: 'maximier' } },
  LAYER: { core: '도면층', stems: { en: 'layer', ja: '画層', 'zh-CN': '图层', de: 'layer' } },
  FIND: { core: '찾기', base: '찾기 및 대치', stems: { en: 'find', ja: '検索', 'zh-CN': '查找', de: 'such' } },
  QSELECT: { core: '신속 선택', stems: { en: 'quick select', ja: 'クイック選択', 'zh-CN': '快速选择', de: 'schnellauswahl' } },
  OVERKILL: { core: '중복 정리', stems: { en: 'clean up', ja: '整理', 'zh-CN': '清理', de: 'bereinig' } },
  // ja는 같은 사전 명령 제목 「등각투영 제도」·「<등각투영 제도 끄기>」·상태 막대 풍선의 アイソメトリック製図(432차가 홀로 等角投影図法이던 리본 「등각 제도」를 맞춤 — en·zh도 셋이 같은 값)
  ISODRAFT: { core: '등각', base: '등각 제도', stems: { en: 'isometric drafting', ja: 'アイソメトリック製図', 'zh-CN': '等轴测绘图', de: 'isometrisches zeichnen' } },
  BLOCKREPLACE: { core: '블록 대치' },
  ID: { core: 'ID' },
  PNGOUT: { core: 'PNG' },
  SVGOUT: { core: 'SVG' },
  PUBLISH: { core: '게시' },
  DRAWINGRECOVERY: { core: '도면 복구' },
  LWDISPLAY: { core: '선가중치' },
  BACKGROUND: { core: '배경색' },
  QUICKCALC: { core: '계산기' },
  DIST: { core: '거리' },
  AREA: { core: '면적' },
  UNISOLATEOBJECTS: { core: '격리 끝' },
  DIMLIST: { core: '치수' },
  VIEWLINK: { core: '보기 링크' },
  BURST: { core: '분해' },
  DIMLINEAR: { core: '선형' },
  MLEADER: { core: '지시선' },
  MTEXT: { core: '문자' },
  TXT2MTXT: { core: '여러 줄로' },
  UNITS: { core: '단위' },
};
/**
 * 아이콘만 있는 칸의 그림을 보이는 이름이 있는 다른 일이 쓰는 것(리본·메뉴 — 이름이 일을 가름). 아이콘만 있는 칸 셋:
 * 빠른 막대 열기·저장·명령 취소·명령 복구, 제목 막대 휴대폰 보기 모드(eye)·테마(sun — 어두운 테마일 때), 상태 막대 특성·뷰포트 최대화·등각투영·직교·배경색
 */
const KEPT_SHARED: Record<string, string[]> = {
  // 시작 화면 「새 도면 (mm)」(같은 NEW에 단위 인자 — 「인치」 단추는 그림 없음)
  new: ['NEW metric'],
  open: ['RECOVER', 'SCRIPT', 'XOPEN'],
  save: ['COMPAREEXPORT', 'EXPORT', 'IFCEXPORT', 'SAVEALL', 'SAVEAS', 'WBLOCK'],
  undo: ['LAYERP', 'RSCRIPT'],
  redo: ['ATTSYNC', 'DIMREGEN', 'RESETBLOCK', 'RESUME', 'UPDATEFIELD'],
  eye: ['CONSTRAINTBAR', 'DCDISPLAY', 'LAYWALK', 'UNISOLATEOBJECTS'],
  sun: ['LAYTHW'],
  props: ['DWGPROPS', 'DYNPROPS', 'PLOTSTYLE'],
  viewport: ['LAYOUTSET', 'MVIEW', 'VPORTS', 'VPSYNC'],
  polygon: ['POLYGON', 'REVCLOUD', 'REVISIONSET', 'VPCLIP'], // 806차: 개정 표시는 구름형 수정 기호의 그림
  ortho: ['GCPERPENDICULAR'],
  background: ['TEXTMASK'],
};
/** ✕(닫기·없애기 무리 — 안쪽 여백만 다른 같은 그림) */
const X = new Set(['close', 'close2']);
/** 누르지 않는 칸(다른 길로 일을 하거나 상자를 띄움) — 이름으로 일을 적는다 */
const LINKED: Record<string, string> = { '방문 통계 설정': 'ANALYTICS', '보기 링크 복사': 'VIEWLINK' };
/** 상태 막대 켜고 끄기(앱 필드를 바꾸므로 누르지 않는다) */
const STATUS_JOB: Record<string, string> = {
  osnap: 'TOGGLE:osnap',
  polar: 'TOGGLE:polar',
  grid: 'TOGGLE:grid',
  snap: 'TOGGLE:snap',
  ortho: 'TOGGLE:ortho',
  iso: 'ISODRAFT',
  otrack: 'TOGGLE:otrack',
  dyn: 'TOGGLE:dyn',
};
const PALETTE_JOB: Record<string, string> = { layers: 'LAYER', props: 'PROPERTIES', find: 'FIND', dims: 'DIMLIST' };

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
const stubs: (() => void)[] = [];
function patch(o: object, name: string, value: unknown, list = undo): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  list.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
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
type Mobile = { setMode(m: string): void };
const mobile = () => (shell() as unknown as { mobile: Mobile }).mobile;
const statusBtns = () => (app.ui as unknown as { statusBtns: Record<string, HTMLButtonElement> }).statusBtns;
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const press = (el: EventTarget, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const menu = () => document.querySelector<HTMLElement>('.menu[role="menu"]');
const items = () => [...(menu()?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]') ?? [])];

// ---------------------------------------------------------------------------
// 자리 모으기
// ---------------------------------------------------------------------------

type Spot = { where: string; job: string; text: string; name: string; tip: string; kbd: string; glyph: string };
const spots: Spot[] = [];
const helpKeys: string[] = [];
/** SVG 안쪽 글 → 그림 이름(같은 SVG는 「a=b」 — 초점이동 pan과 이동 move) */
const bySvg = new Map<string, string>();
const svgInner = (html: string) => {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d.querySelector('svg')?.innerHTML ?? '';
};
const glyphOfName = (n?: string) => (n ? bySvg.get(svgInner(ICONS[n] ?? '')) ?? `?${n}` : '');
const glyphOf = (el: Element) => {
  const s = el.querySelector('svg');
  return s ? bySvg.get(s.innerHTML) ?? '?svg' : '';
};
/** 보이는 글(그림·kbd 뺌) */
const ownText = (el: Element) =>
  [...el.childNodes]
    .filter((n) => !(n instanceof Element && n.tagName === 'KBD'))
    .map((n) => n.textContent ?? '')
    .join('')
    .trim();

const calls: string[] = [];
/** 누르면 부르는 길(가짜는 받아 적기만) */
function jobOf(click: () => void): string {
  calls.length = 0;
  click();
  return calls[0] ?? '';
}
function add(where: string, el: Element, job: string): void {
  const text = ownText(el);
  spots.push({
    where,
    job: job || `?:${text || el.getAttribute('aria-label') || el.getAttribute('title')}`,
    text,
    name: el.getAttribute('aria-label') ?? (text || el.getAttribute('title') || ''),
    tip: el.getAttribute('data-tip') ?? el.getAttribute('title') ?? '',
    kbd: el.querySelector('kbd')?.textContent ?? '',
    glyph: glyphOf(el),
  });
}
function addItems(where: string, list: ContextMenuItem[]): void {
  for (const it of list) {
    if (it.separator || !it.label || it.label.startsWith('반복 ')) continue;
    if (it.items) {
      if (!/^최근 /.test(it.label)) addItems(where, it.items);
      continue;
    }
    const job = it.run ? jobOf(() => void it.run!()) : '';
    spots.push({ where, job: job || `?:${it.label}`, text: it.label, name: it.label, tip: '', kbd: it.kbd ?? '', glyph: glyphOfName(it.icon) });
  }
}
/** 메뉴 항목마다 메뉴를 새로 열고 하나씩 누른다(누르면 닫힌다) */
async function menuSpots(where: string, open: () => void): Promise<void> {
  open();
  await quiet();
  const n = items().length;
  closeMenu();
  await quiet();
  for (let i = 0; i < n; i++) {
    open();
    await quiet();
    const it = items()[i];
    if (!it) continue;
    const text = ownText(it);
    const linked = LINKED[text];
    calls.length = 0;
    add(where, it, linked ?? (it.disabled ? '' : jobOf(() => it.click())));
    if (menu()) closeMenu();
    await quiet();
  }
}

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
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
  const names = new Map<string, string[]>();
  for (const [n, html] of Object.entries(ICONS)) {
    const k = svgInner(html);
    names.set(k, [...(names.get(k) ?? []), n]);
  }
  for (const [k, ns] of names) bySvg.set(k, ns.sort().join('='));

  // 도움말 상자 조작 표의 키 칸(진짜 HELP)
  await app.run('HELP');
  await quiet();
  for (const td of document.querySelectorAll('table[aria-labelledby="help-ops"] tr > td:first-child')) helpKeys.push(td.textContent ?? '');
  for (const b of [...document.querySelectorAll<HTMLElement>('.dialog-back')].reverse()) press(b, 'Escape');
  await quiet();

  // 도면 하나를 열고 오른쪽 누름 메뉴 셋(기본·편집 — 모두 고른 채·명령 중 물음)을 만든다(진짜 길)
  const st = await app.openFile('consistent432.dxf', sample.slice(0), 'sample');
  expect(st, '견본 도면 열기').toBeTruthy();
  await quiet();
  const pt = { x: 0, y: 0 };
  const ctxDefault = idleMenu(app, pt, []).items;
  // 고른 객체 하나(shortcuts420 꼴 — 가짜 화면은 장면을 짓지 않아 SELECTALL은 고르지 못한다)
  app.setSelection([[...app.active!.doc.entityIndex.keys()][0]!]);
  await quiet();
  const ctxEdit = idleMenu(app, pt, []);
  expect(ctxEdit.mode, '편집 메뉴(고른 것 있음)').toBe('edit');
  const ctxCommand = commandMenu(app, { kind: 'point', keywords: [] });
  app.setSelection([]);
  await quiet();

  // 받아 적는 가짜
  patch(app, 'run', (name: string, arg?: string) => {
    calls.push(arg ? `${name} ${arg}` : name);
    return Promise.resolve();
  }, stubs);
  patch(app, 'close', () => (calls.push('CLOSE'), Promise.resolve(true)), stubs);
  patch(app, 'zoomToExtents', () => (calls.push('ZOOMEXTENTS'), Promise.resolve()), stubs);
  patch(app, 'clearSelection', () => void calls.push('CLEARSEL'), stubs);
  patch(app, 'cancel', () => void calls.push('CANCEL'), stubs);
  patch(app, 'acceptInput', () => void calls.push('ACCEPT'), stubs);
  patch(app.view, 'zoomPrevious', () => void calls.push('ZOOMPREVIOUS'), stubs);
  patch(shell(), 'pickFiles', () => void calls.push('OPEN'), stubs);
  patch(shell(), 'openPalette', (tab: string) => void calls.push(PALETTE_JOB[tab] ?? `PALETTE:${tab}`), stubs);
  patch(shell(), 'openSample', () => (calls.push('SAMPLE'), Promise.resolve()), stubs);
  patch(shell(), 'toggleTheme', () => void calls.push('THEME'), stubs);
  const realSetMode = Object.getPrototypeOf(mobile()).setMode as (this: Mobile, m: string) => void;
  patch(mobile(), 'setMode', (m: string) => void calls.push(`MODE:${m}`), stubs);
  patch(mobile(), 'startMeasure', (n: string) => void calls.push(n), stubs);
  patch(mobile(), 'pickRefFiles', () => (calls.push('REFFILES'), Promise.resolve()), stubs);

  for (const b of document.querySelectorAll<HTMLButtonElement>('.qat button')) add('빠른 막대', b, jobOf(() => b.click()));
  for (const b of document.querySelectorAll<HTMLButtonElement>('.title-right button')) add('제목 막대', b, jobOf(() => b.click()));
  for (const [key, b] of Object.entries(statusBtns())) add('상태 막대', b, STATUS_JOB[key] ?? (jobOf(() => b.click()) || `STATUS:${key}`));
  for (const b of document.querySelectorAll<HTMLButtonElement>('.filetabs button.icon-btn')) add('도면 탭', b, jobOf(() => b.click()));
  for (const b of document.querySelectorAll<HTMLButtonElement>('.start button.btn')) if (!b.closest('.recent-card')) add('시작 화면', b, jobOf(() => b.click()));
  // 리본: 탭마다(고른 탭만 그린다) 명령 단추 — 일은 data-cmd(누르지 않는다)
  const tabs = () => [...document.querySelectorAll<HTMLButtonElement>('.ribbon-tabs .ribbon-tab')];
  const n = tabs().length;
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      tabs()[i]!.click();
      await quiet();
    }
    const tab = tabs()[i]!.textContent ?? '';
    for (const b of document.querySelectorAll<HTMLButtonElement>('.ribbon button[data-cmd]')) if (b.dataset.cmd) add(`리본 ${tab}`, b, b.dataset.cmd);
  }
  tabs()[0]!.click();
  await quiet();
  await menuSpots('응용프로그램 메뉴', () => document.querySelector<HTMLButtonElement>('.app-button')!.click());
  addItems('오른쪽 누름(기본)', ctxDefault);
  addItems('오른쪽 누름(편집)', ctxEdit.items);
  addItems('오른쪽 누름(명령 중)', ctxCommand);
  // 휴대폰 보기 모드(진짜 setMode): 보기 단추 줄과 더 보기 메뉴
  realSetMode.call(mobile(), 'view');
  await quiet();
  const more = document.querySelector<HTMLButtonElement>('.viewbar .vb-more');
  for (const b of document.querySelectorAll<HTMLButtonElement>('.viewbar button')) add('휴대폰 단추 줄', b, b === more ? '' : jobOf(() => b.click()));
  if (more) await menuSpots('휴대폰 더 보기', () => more.click());
  for (const u of stubs.reverse()) u();
  stubs.length = 0;
  realSetMode.call(mobile(), 'edit');
  await quiet();
});

afterAll(async () => {
  for (const u of stubs.reverse()) u();
  if (app) {
    closeMenu();
    for (const b of [...document.querySelectorAll<HTMLElement>('.dialog-back')].reverse()) press(b, 'Escape');
    app.cancel(true);
    if (app.viewOnly) mobile().setMode('edit');
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  localStorage.removeItem('opencad-dwgdxf.mobile-mode');
  frames.clear();
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

// ---------------------------------------------------------------------------
// 도우미
// ---------------------------------------------------------------------------

const label = (s: Spot) => s.text || s.name;
/** 견줄 이름: 끝 키 안내 괄호(「 (Ctrl+N)」·「 (F1)」)와 말줄임을 뺀다 */
const norm = (s: string) =>
  s
    .replace(/ \((?:Ctrl|Shift|Alt|F\d)[^()]*\)$/, '')
    .replace(/(…|\.\.\.)$/, '')
    .trim();
const fam = (g: string) => (X.has(g) ? '✕' : g);
const known = () => spots.filter((s) => !s.job.startsWith('?:'));
function byJob(): Map<string, Spot[]> {
  const m = new Map<string, Spot[]>();
  for (const s of known()) m.set(s.job, [...(m.get(s.job) ?? []), s]);
  return m;
}
const show = (s: Spot) => `${s.where} 「${label(s)}」${s.glyph ? ` [${s.glyph}]` : ''}`;
const MODS = ['Ctrl', 'Shift', 'Alt'];
const ALIAS: Record<string, string> = { Strg: 'Ctrl', Umschalt: 'Shift' };
/** 키 안내 꼴 어김(꾸밈 키 차례·「+」 빈칸·^·CTRL) */
function keyIssues(s: string): string[] {
  const out: string[] = [];
  if (/(?:Ctrl|Shift|Alt|Strg|Umschalt) \+|\+ (?:Ctrl|Shift|Alt|Strg|Umschalt|[A-Z0-9])/.test(s)) out.push('「+」 앞뒤 빈칸');
  if (/\^[A-Z]|CTRL|SHIFT/.test(s)) out.push('^·대문자 키 이름');
  for (const m of s.matchAll(/(?:(?:Ctrl|Shift|Alt|Strg|Umschalt)\+){2,}/g)) {
    const idx = m[0]
      .split('+')
      .filter(Boolean)
      .map((k) => MODS.indexOf(ALIAS[k] ?? k));
    if (idx.some((v, i) => i > 0 && v <= idx[i - 1]!)) out.push(`꾸밈 키 차례 「${m[0]}」(Ctrl·Shift·Alt)`);
  }
  return out;
}

describe('432차 일관된 식별(WCAG 3.2.4)', () => {
  it('모은 자리: 빠른 막대·제목 막대·상태 막대·도면 탭·시작 화면·리본·메뉴 넷·휴대폰 단추 줄·더 보기, 도움말 표 키 칸', () => {
    const where = new Set(spots.map((s) => s.where.replace(/^리본 .*/, '리본')));
    const want = ['빠른 막대', '제목 막대', '상태 막대', '도면 탭', '시작 화면', '리본', '응용프로그램 메뉴', '오른쪽 누름(기본)', '오른쪽 누름(편집)', '오른쪽 누름(명령 중)', '휴대폰 단추 줄', '휴대폰 더 보기'];
    expect(want.filter((w) => !where.has(w))).toEqual([]);
    expect(helpKeys.length).toBeGreaterThan(10);
    expect(spots.length).toBeGreaterThan(300);
  });

  it('가) 같은 일 · 다른 이름·그림 — 여러 이름이면 표에 있고 모두 핵심 낱말을 품는다, 그림은 하나', () => {
    const fails: string[] = [];
    const m = byJob();
    for (const [job, list] of m) {
      if (list.length < 2) continue;
      const names = [...new Set(list.map((s) => norm(label(s))))];
      const g = GROUPS[job];
      if (names.length > 1 && !g) fails.push(`표에 없는 여러 이름 일 ${job}: ${names.join(' | ')}`);
      if (g) for (const s of list) if (!label(s).includes(g.core) || !s.name.includes(g.core)) fails.push(`${job} 핵심 낱말 「${g.core}」 없음: ${show(s)} 이름 「${s.name}」`);
      const glyphs = [...new Set(list.map((s) => fam(s.glyph)).filter(Boolean))];
      if (glyphs.length > 1) fails.push(`${job} 그림 ${glyphs.join(' ↔ ')}: ${list.filter((s) => s.glyph).map(show).join(', ')}`);
    }
    for (const job of Object.keys(GROUPS)) if ((m.get(job)?.length ?? 0) < 2) fails.push(`표의 ${job}가 두 자리 밑(${m.get(job)?.length ?? 0}) — 표가 낡음`);
    expect(fails).toEqual([]);
  });

  it('나) 같은 그림 · 다른 일 — 아이콘만 있는 칸끼리 겹치지 않고, 그 그림을 쓰는 다른 일은 KEPT_SHARED 그대로', () => {
    const fails: string[] = [];
    const own = new Map<string, Set<string>>();
    for (const s of spots) if (!s.text && s.glyph && !X.has(s.glyph)) own.set(s.glyph, new Set([...(own.get(s.glyph) ?? []), s.job]));
    for (const [g, jobs] of own) {
      if (jobs.size > 1) fails.push(`아이콘만 있는 칸의 그림 ${g}가 다른 일 ${[...jobs].join('·')}`);
      const others = [...new Set(spots.filter((s) => s.glyph === g && !jobs.has(s.job)).map((s) => s.job))].sort();
      const kept = [...(KEPT_SHARED[g] ?? [])].sort();
      if (others.join() !== kept.join()) fails.push(`아이콘만 있는 「${[...jobs].join('·')}」의 그림 ${g}를 쓰는 다른 일: ${others.join(', ') || '없음'} — 둔 것 ${kept.join(', ') || '없음'}`);
    }
    for (const g of Object.keys(KEPT_SHARED)) if (!own.has(g)) fails.push(`KEPT_SHARED ${g}: 아이콘만 있는 칸이 이 그림을 쓰지 않음 — 표가 낡음`);
    expect(fails).toEqual([]);
  });

  it('다) 키 안내 꼴 — 꾸밈 키 차례·빈칸이 한 꼴(한국어와 네 언어)', () => {
    const fails: string[] = [];
    const texts = new Map<string, string>();
    for (const s of spots) for (const t of [s.name, s.tip, s.kbd]) if (t && /\+/.test(t)) texts.set(t, s.where);
    for (const k of helpKeys) texts.set(k, '도움말 표');
    for (const [t, where] of texts) {
      for (const p of keyIssues(t)) fails.push(`${where} 「${t}」: ${p}`);
      if (/[가-힣]/.test(t)) for (const lang of LANGS) for (const p of keyIssues(String(translate(t, lang)))) fails.push(`${where} ${lang} 「${String(translate(t, lang))}」: ${p}`);
    }
    expect(fails).toEqual([]);
  });

  it('라) 네 언어 — 무리마다 사전의 핵심 낱말 번역이 모든 자리 이름(과 도움말·풍선 글)에 같다', () => {
    const fails: string[] = [];
    const m = byJob();
    for (const [job, g] of Object.entries(GROUPS)) {
      if (!g.stems) continue;
      const base = g.base ?? g.core;
      const strs = [...new Set([...(m.get(job) ?? []).map(label), ...(g.extra ?? [])])];
      for (const lang of LANGS) {
        const stem = g.stems[lang];
        const tb = String(translate(base, lang)).toLowerCase();
        if (!tb.includes(stem)) fails.push(`${job} 사전 「${base}」 ${lang} 「${tb}」에 「${stem}」 없음`);
        for (const s of strs) {
          const t = String(translate(s, lang));
          if (!t.toLowerCase().includes(stem)) fails.push(`${job} ${lang}: 「${s}」 → 「${t}」(「${stem}」 없음)`);
        }
      }
    }
    expect(fails).toEqual([]);
  });
});
