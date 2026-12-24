// @vitest-environment jsdom
/**
 * 440차: 일관된 차례 감사(WCAG 3.2.3 Consistent Navigation — AA, NC 318·STEP 329차와 같은 주제). 표는 docs/CHANGELOG.md 440차 절.
 * 인지 장애·저시력(확대해 한 부분만 보는)·화면 낭독기 사용자는 「늘 같은 자리에 있는」 단추 차례를 외워 쓴다 — 상태·폭이 바뀌어 차례가 뒤섞이면 다른 단추를 누른다.
 * 가)·나) 상태별: 되풀이해 나오는 묶음(제목 막대·빠른 막대·리본 탭·리본 단추·도면 탭 고정 칸·상태 막대·명령행 둘레·팔레트 머리·도면층 표 머리·휴대폰 단추 줄·
 *     휴대폰 카드)의 항목 열쇠(data-cmd·원문 aria-label·원문 글·class)를 시작 화면·도면·명령 중·고른 것 있음·오류 알림·보기 모드에서 뽑아, 함께 있는 항목끼리
 *     상대 차례가 같은지(숨거나 더해지는 것은 지킴). 오른쪽 누름 메뉴(명령 중·고른 것 없음·있음)도.
 * 다) 폭별: 넓은·좁은(겹침 리본)·손가락 태블릿·휴대폰 세로·가로(matchMedia 가짜)에서 같은 묶음 차례, 넓은 화면 리본 패널 ↔ 휴대폰 단추 줄·더 보기 메뉴(같은 명령을
 *     옮겨 담음 — 같은 패널에서 온 명령끼리 패널 차례; 패널을 건너는 차례는 휴대폰 줄의 할 일 차례라 결정 거리), 상태 막대 ↔ 「⋯」 넘침 메뉴.
 *     440차가 고침: 더 보기의 「확대·축소·초점이동」 → 리본 「탐색」 차례 「초점이동·확대·축소」(mobileview.ts).
 * 라) 보이는 차례 = DOM 차례: 소스 CSS(styles.css·index.html·.ts 창 CSS)에 order·*-reverse 0, 도면 칸 겹친 띠 append 차례(위 → 아래), 휴대폰 카드 결과의
 *     낮은 화면(휴대폰 가로) 칸 자리가 DOM 차례(몸·✕·동작)와 같은지 — 440차가 고침(styles.css — 전에는 몸 | 다시 재기 | ✕로 Tab 차례와 갈림).
 * 바) CI 동시 실행 그룹(440차 (B) — 바꿈 없음, 표 고정): PR 번호 그룹은 pull_request만 받는 워크플로에만, 배포는 pages 하나, 배포 건너뛰기는 success만 셈.
 * 진짜 시작 길(src/editor.ts startEditor — interrupt439 꼴 가짜: 화면·엔진·글꼴). 어긴 것 목록 전체를 메시지로 낸다.
 * 파일 끝에 가짜·감싼 것을 되돌린다(공용 규칙 18·19번 — 남은 앱 시계는 setupFiles가 비운다).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { commandMenu, idleMenu } from '../../src/app/ctxmenu';
import { DocState } from '../../src/app/docstate';
import { closeMenu, toast } from '../../src/app/ui/dom';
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
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    aiming = false;
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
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
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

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

/** 폭·손가락 판정(matchMedia 가짜가 읽는다) */
const env = { coarse: false };
function mediaMatches(media: string): boolean {
  const w = window.innerWidth;
  const hgt = window.innerHeight;
  return media.split(',').some((part) =>
    part.split(/ and /).every((c) => {
      const m = /\(\s*([a-z-]+)\s*(?::\s*([^)]+))?\)/.exec(c);
      if (!m) return /all|screen/.test(c);
      const v = (m[2] ?? '').trim();
      const n = parseFloat(v);
      switch (m[1]) {
        case 'max-width':
          return w <= n;
        case 'min-width':
          return w >= n;
        case 'max-height':
          return hgt <= n;
        case 'min-height':
          return hgt >= n;
        case 'pointer':
        case 'any-pointer':
          return v === (env.coarse ? 'coarse' : 'fine');
        case 'hover':
        case 'any-hover':
          return v === (env.coarse ? 'none' : 'hover');
        case 'orientation':
          return v === (w > hgt ? 'landscape' : 'portrait');
        default:
          return false;
      }
    }),
  );
}

let app: App;
const shell = (): Shell => app.ui as unknown as Shell;
const inner = () => shell() as unknown as { applyLayout(): void; buildRibbon(): void; openPalette(t: string): void; statusMoreMenu(): void; statusItems: { el: HTMLElement }[]; statusMore: HTMLButtonElement };
const q = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const all = (sel: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(sel)];
const sample = (): ArrayBuffer => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

/** 고른 것 있음: 도면 객체 셋(장면은 가짜라 SELECTALL 대신 객체 목록에서) */
function selectSome(): void {
  const st = app.active;
  if (st) app.setSelection([...st.doc.entityIndex.keys()].slice(0, 3));
}

async function setWidth(w: number, hgt: number, coarse: boolean): Promise<void> {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: hgt });
  env.coarse = coarse;
  inner().applyLayout();
  inner().buildRibbon();
  shell().refreshTabs();
  shell().refreshStatus();
  await quiet();
}

// ---------------------------------------------------------------------------
// 묶음 열쇠 뽑기·견주기
// ---------------------------------------------------------------------------

/** 같은 열쇠가 둘이면 #2 … (구분선 등) */
function uniq(keys: string[]): string[] {
  const seen = new Map<string, number>();
  return keys.map((k) => {
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return n > 1 ? `${k}#${n}` : k;
  });
}
/** 항목 열쇠: data-cmd → 원문 aria-label → 원문 글 → class(번역 글이 아닌 것 — 시험은 한국어 원문 화면) */
const keyOf = (el: Element): string =>
  el.getAttribute('data-cmd') || el.getAttribute('aria-label') || (el.textContent ?? '').replace(/\s+/g, ' ').trim() || String(el.className).split(' ')[0] || el.tagName;
/** 메뉴 항목의 이름 글(그림·단축키 칸 빼고) */
const itemLabel = (b: Element): string =>
  [...b.childNodes]
    .filter((n) => n.nodeType === 3)
    .map((n) => n.textContent ?? '')
    .join('')
    .replace(new RegExp(`^(?:✓ |${String.fromCharCode(0x2003)}| )`), '')
    .trim();
const menuLabels = (): string[] => all('.menu [role="menuitem"]').map(itemLabel);

function groups(): Record<string, string[]> {
  const g: Record<string, string[]> = {};
  const title = q('.titlebar');
  if (title) g['제목 막대'] = all('button, a', title).filter((e) => !e.closest('.qat, .language-control')).map((e) => (e.classList.contains('theme-btn') ? 'theme' : keyOf(e)));
  g['빠른 도구 막대'] = all('.qat button').map(keyOf);
  g['리본 탭'] = all('.ribbon-tab').map(keyOf);
  g['리본 단추'] = all('.ribbon button').map(keyOf);
  const ft = q('.filetabs');
  // 고정 칸만(열린 도면 탭 차례는 문서 차례 — 셈 밖)
  if (ft?.firstElementChild && ft.lastElementChild) g['도면 탭 고정 칸'] = [keyOf(ft.firstElementChild.querySelector('.filetab-open') ?? ft.firstElementChild), keyOf(ft.lastElementChild)];
  const sb = q('.statusbar');
  if (sb) g['상태 막대'] = [...sb.children].map((e) => e.getAttribute('aria-label') || String(e.className).split(' ')[0] || e.tagName);
  g['명령행 둘레'] = all('.cmdline .cmd-history, .cmdline .cmd-prompt, .cmdline .cmd-input, .cmdline .cmd-suggest').map((e) => e.className.split(' ')[0]!);
  const pal = q('.palette');
  if (pal && !pal.hidden) {
    g['특성 팔레트 머리'] = all('.palette-head [role="tab"], .palette-head > button', pal).map(keyOf);
    const th = all('thead th', pal).map((e) => keyOf(e));
    if (th.length) g['도면층 표 머리'] = th;
  }
  g['휴대폰 보기 단추 줄'] = all('.viewbar > button').map((e) => e.querySelector('.vb-lbl')?.textContent?.trim() || e.getAttribute('aria-label') || '');
  const card = q('.mview-card');
  if (card && !card.hidden) g['휴대폰 카드'] = [...card.children].map((e) => String(e.className).split(' ')[0]!);
  for (const k of Object.keys(g)) g[k] = uniq(g[k]!);
  return g;
}

/** 함께 있는 항목끼리 상대 차례가 같은지 — 다르면 두 차례를 돌려준다 */
function relDiff(a: readonly string[], b: readonly string[]): string | null {
  const sa = new Set(a);
  const sb = new Set(b);
  const x = a.filter((k) => sb.has(k));
  const y = b.filter((k) => sa.has(k));
  return x.join('|') === y.join('|') ? null : `${x.join('·')} ↔ ${y.join('·')}`;
}

interface Snap {
  name: string;
  g: Record<string, string[]>;
}
function compareAll(snaps: Snap[], fails: string[]): void {
  for (let i = 0; i < snaps.length; i++)
    for (let j = i + 1; j < snaps.length; j++)
      for (const [grp, keys] of Object.entries(snaps[i]!.g)) {
        const other = snaps[j]!.g[grp];
        if (!other) continue;
        const d = relDiff(keys, other);
        if (d) fails.push(`${grp}: ${snaps[i]!.name} ↔ ${snaps[j]!.name} — ${d}`);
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
  patch(globalThis, 'matchMedia', (media: string) => ({
    get matches() {
      return mediaMatches(media);
    },
    media,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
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
  expect(await app.openFile('navorder440.dxf', sample(), 'sample'), '견본 도면 열기').toBeTruthy();
  await quiet();
});

afterAll(async () => {
  if (app) {
    closeMenu();
    app.cancel(true);
    shell().mobile?.setMode('edit');
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  frames.clear();
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

// ---------------------------------------------------------------------------
// 가)·나)·다) 상태·폭마다 묶음 차례
// ---------------------------------------------------------------------------

/**
 * 휴대폰 단추 줄·더 보기 항목 → 명령(같은 명령을 리본에서 찾는 열쇠). 776차 더 보기의 첫 항목 「빠른 측정」은 뺀다: 리본의 측정 메뉴에서는 도움말의
 * 옵션 차례대로 거리보다 앞이지만, 단추 줄에는 자리가 없어 따로 여는 메뉴에 있다
 */
const MOBILE_CMD: Record<string, string> = {
  '전체 보기': 'ZOOMEXTENTS',
  거리: 'DIST',
  반지름: 'MEASURERADIUS',
  각도: 'MEASUREANGLE',
  면적: 'AREA',
  도면층: 'LAYER',
  치수: 'DIMLIST',
  '점 좌표 (ID)': 'ID',
  '문자 찾기': 'FIND',
  확대: 'ZOOMIN',
  축소: 'ZOOMOUT',
  초점이동: 'PAN',
};

describe('440차 일관된 차례 — 가)·나)·다) 상태·폭마다 같은 묶음의 상대 차례', () => {
  it('시작 화면·도면·명령 중·고른 것 있음·오류 알림, 넓은·좁은·손가락 태블릿·휴대폰 세로·가로, 보기 모드에서 묶음마다 함께 있는 항목의 차례가 같다', async () => {
    const fails: string[] = [];
    const snaps: Snap[] = [];
    const take = (name: string) => snaps.push({ name, g: groups() });
    const st = app.active;
    // 도면 연 화면(넓은) — 팔레트 도면층 탭(팔레트 머리·도면층 표 머리)
    inner().openPalette('layers');
    await quiet();
    take('넓은·도면');
    app.activate(null);
    await quiet();
    if (q('.start')?.hidden !== false) fails.push('시작 화면이 아님(시험 전제)');
    take('넓은·시작 화면');
    app.activate(st);
    await quiet();
    void app.run('LINE');
    await quiet();
    if (app.busyCommand !== 'LINE') fails.push(`명령 진행 중이 아님(${app.busyCommand ?? '없음'} — 시험 전제)`);
    take('넓은·명령 중');
    app.cancel();
    await quiet();
    selectSome();
    await quiet();
    if (!app.active?.selection.size) fails.push('고른 것이 없음(시험 전제)');
    take('넓은·고른 것 있음');
    app.clearSelection();
    await quiet();
    const err = toast('저장하지 못했습니다.', 'error', 0);
    await quiet();
    take('넓은·오류 알림');
    err.remove();
    // 폭: 좁은(겹침 리본)·손가락 태블릿·휴대폰 세로·가로(편집 화면)
    for (const [name, w, hgt, coarse] of [
      ['좁은', 700, 900, false],
      ['손가락 태블릿', 1024, 768, true],
      ['휴대폰 세로', 390, 844, true],
      ['휴대폰 가로', 844, 390, true],
    ] as const) {
      await setWidth(w, hgt, coarse);
      take(`${name}·도면`);
    }
    // 보기 모드(휴대폰 세로·가로) — 재기 물음 카드
    for (const [name, w, hgt] of [
      ['휴대폰 세로', 390, 844],
      ['휴대폰 가로', 844, 390],
    ] as const) {
      await setWidth(w, hgt, true);
      shell().mobile.setMode('view');
      await quiet();
      all('.viewbar > button').find((b) => b.querySelector('.vb-lbl')?.textContent === '거리')?.click();
      await quiet();
      if (q('.mview-card')?.hidden !== false) fails.push(`${name} 보기 모드: 재기 카드가 보이지 않음(시험 전제)`);
      take(`${name}·보기 모드 재는 중`);
      app.cancel();
      await quiet();
      shell().mobile.setMode('edit');
      await quiet();
    }
    await setWidth(1280, 800, false);
    compareAll(snaps, fails);
    // 시험이 실제로 본 묶음 수(전제) — 묶음마다 둘 이상의 상태·폭
    const seen = new Set(snaps.flatMap((s) => Object.keys(s.g).filter((k) => s.g[k]!.length)));
    if (seen.size < 11) fails.push(`본 묶음 ${seen.size}개(11 — 시험 전제): ${[...seen].join('·')}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('오른쪽 누름 메뉴: 명령 중·고른 것 없음·있음에 함께 있는 항목의 차례가 같다', async () => {
    const fails: string[] = [];
    const labels = (items: readonly { label?: string; separator?: boolean }[]) => uniq(items.filter((i) => !i.separator && i.label).map((i) => i.label!));
    app.clearSelection();
    const none = labels(idleMenu(app, { x: 0, y: 0 }, []).items);
    const cmd = labels(commandMenu(app, { kind: 'point', keywords: [] }));
    selectSome();
    await quiet();
    if (!app.active?.selection.size) fails.push('고른 것이 없음(시험 전제)');
    const sel = labels(idleMenu(app, { x: 0, y: 0 }, []).items);
    app.clearSelection();
    await quiet();
    compareAll(
      [
        { name: '명령 중', g: { '오른쪽 누름 메뉴': cmd } },
        { name: '고른 것 없음', g: { '오른쪽 누름 메뉴': none } },
        { name: '고른 것 있음', g: { '오른쪽 누름 메뉴': sel } },
      ],
      fails,
    );
    if (!none.includes('초점이동') || !cmd.includes('초점이동')) fails.push('오른쪽 누름 메뉴에 초점이동 없음(시험 전제)');
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('상태 막대 「⋯」 넘침 메뉴의 항목 차례 = 막대 차례(숨긴 단추만 옮겨 담음)', async () => {
    const fails: string[] = [];
    const items = inner().statusItems;
    const buttons = items.map((it) => it.el).filter((el): el is HTMLButtonElement => el instanceof HTMLButtonElement && !el.hidden && el.style.display !== 'none');
    for (const it of items) if (!it.el.classList.contains('status-spacer')) it.el.classList.add('st-hidden');
    inner().statusMore.hidden = false;
    inner().statusMoreMenu();
    await quiet();
    const want = buttons.map((el) => {
      const t = (el.title || el.getAttribute('aria-label') || '').split(/ \(| · /)[0]!.trim();
      const text = el.classList.contains('icon-btn') ? '' : (el.textContent ?? '').replace(/▾/g, '').trim();
      return text ? `${t} ${text}` : t;
    });
    const got = menuLabels();
    if (got.length < 10) fails.push(`넘침 메뉴 항목 ${got.length}개(시험 전제 — 숨긴 단추 ${buttons.length})`);
    const d = relDiff(want, got);
    if (d || got.join('|') !== want.join('|')) fails.push(`넘침 메뉴 차례가 막대와 다름: ${d ?? `${want.join('·')} ↔ ${got.join('·')}`}`);
    closeMenu();
    for (const it of items) it.el.classList.remove('st-hidden');
    inner().statusMore.hidden = true;
    await quiet();
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('넓은 화면 리본 패널 ↔ 휴대폰 단추 줄·더 보기: 같은 패널에서 옮겨 온 명령끼리 패널 차례(440차 — 초점이동·확대·축소)', async () => {
    const fails: string[] = [];
    // 리본: 탭마다 패널의 명령 차례(펼침 메뉴는 그 항목을 그 자리에)
    const panels: { name: string; cmds: string[] }[] = [];
    const tabs = all('.ribbon-tab');
    for (let i = 0; i < tabs.length; i++) {
      const tab = all('.ribbon-tab')[i]!;
      if (!tab.classList.contains('active')) tab.click();
      await quiet();
      for (const p of all('.ribbon .rpanel')) {
        const cmds: string[] = [];
        for (const b of all('button[data-cmd]', p)) {
          if (b.getAttribute('aria-haspopup') === 'menu' && !(b as HTMLButtonElement).disabled) {
            b.click();
            await quiet();
            const labels = menuLabels();
            if (!labels.length) fails.push(`${keyOf(b)}: 펼침 메뉴가 열리지 않음(시험 전제)`);
            for (const l of labels) if (MOBILE_CMD[l]) cmds.push(MOBILE_CMD[l]!);
            closeMenu();
            await quiet();
          }
          cmds.push(b.getAttribute('data-cmd')!);
        }
        panels.push({ name: `${keyOf(tab)} 「${p.querySelector('.rpanel-title')?.textContent ?? ''}」`, cmds });
      }
    }
    all('.ribbon-tab')[0]?.click();
    await quiet();
    // 휴대폰: 보기 단추 줄 + 더 보기 메뉴(보기 모드)
    await setWidth(390, 844, true);
    shell().mobile.setMode('view');
    await quiet();
    const bar = all('.viewbar > button').map((e) => e.querySelector('.vb-lbl')?.textContent?.trim() || '');
    q('.vb-more')?.click();
    await quiet();
    const more = menuLabels();
    closeMenu();
    shell().mobile.setMode('edit');
    await setWidth(1280, 800, false);
    if (more.length !== 10) fails.push(`더 보기 항목 ${more.length}개(10 — 시험 전제)`);
    const mobile = [...bar, ...more].map((l) => MOBILE_CMD[l]).filter((c): c is string => !!c);
    let checked = 0;
    for (const p of panels) {
      const mine = mobile.filter((c) => p.cmds.includes(c));
      if (mine.length < 2) continue;
      checked++;
      const d = relDiff(p.cmds, mine);
      if (d) fails.push(`리본 ${p.name} ↔ 휴대폰 단추 줄·더 보기: ${d}`);
    }
    if (checked < 3) fails.push(`견준 패널 ${checked}개(3 — 홈 유틸리티·뷰 탐색·뷰 팔레트 — 시험 전제)`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) 보이는 차례 = DOM 차례
// ---------------------------------------------------------------------------

describe('440차 일관된 차례 — 라) 보이는 차례 = DOM 차례', () => {
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const p = join(d, n);
      return statSync(p).isDirectory() ? walk(p) : /\.(ts|css)$/.test(n) ? [p] : [];
    });

  it('소스 CSS(styles.css·index.html·.ts 창 CSS)에 order·*-reverse 0 — 보이는 차례를 DOM과 다르게 바꾸는 규칙이 없다', () => {
    const fails: string[] = [];
    const files = [...walk(join(ROOT, 'src')), join(ROOT, 'index.html')];
    for (const f of files) {
      const t = readFileSync(f, 'utf8');
      const name = relative(ROOT, f).split('\\').join('/');
      // CSS 선언 꼴만(「{」·「;」 뒤 — .ts 객체 열쇠 order: n은 「,」 뒤라 셈 밖, sensory362 TS_RE 꼴)
      const cssOrder = /[;{]\s*order\s*:\s*-?\d/.exec(t);
      if (cssOrder) fails.push(`${name}: CSS order(${cssOrder[0].trim()})`);
      if (/(?:row|column)-reverse/.test(t)) fails.push(`${name}: *-reverse`);
      if (/\.style\.order\s*=|setProperty\(\s*['"]order['"]/.test(t)) fails.push(`${name}: 스크립트 order`);
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('도면 칸 겹친 띠의 DOM 차례가 보이는 위 → 아래(시작 화면·진행 막 → 도면(위쪽 막대) → 명령행 → 휴대폰 카드)', () => {
    const host = shell().drawingHost;
    // 가짜 화면은 문서에 붙지 않는다 — 도면 칸(.drawing)은 app.ts가 명령행보다 먼저 만든다(소스)
    const keys = [...host.children].map((e) => String(e.className).split(' ')[0] || e.getAttribute('role') || e.tagName);
    expect(keys, '도면 칸 자식 차례').toEqual(['start', 'busy', 'cmdline', 'status']);
    expect(host.lastElementChild?.querySelector('.mview-card'), '휴대폰 카드는 끝 칸 안').toBeTruthy();
    const src = read('src/app/app.ts');
    const view = src.indexOf('this.view = new CadView(drawingParent)');
    const cmd = src.indexOf('this.cmd = new CommandLine(drawingParent');
    expect(view > 0 && cmd > view, '도면 칸(CadView)이 명령행보다 먼저 도면 칸에 붙음').toBe(true);
    // 위쪽 막대(비교·참조 편집)는 도면 칸 끝 — 명령행·카드보다 앞
    for (const f of ['src/app/compare-ui.ts', 'src/app/refedit-ui.ts']) expect(read(f), f).toContain('app.view.el.append(this.el)');
  });

  it('휴대폰 카드 결과: 낮은 화면(휴대폰 가로)의 칸 자리 차례 = DOM 차례 = 세로 화면 차례(몸 · ✕ · 동작 — 440차)', async () => {
    const fails: string[] = [];
    const mv = shell().mobile as unknown as { lastMeasure: string | null; renderResult(): void; card: HTMLElement };
    const had = mv.lastMeasure;
    mv.lastMeasure = 'DIST';
    mv.card.replaceChildren();
    mv.renderResult();
    const dom = [...mv.card.children].map((e) => String(e.className).split(' ')[0]!);
    mv.card.replaceChildren();
    mv.card.classList.remove('is-result');
    mv.card.hidden = true;
    mv.lastMeasure = had;
    await quiet();
    if (dom.join('|') !== 'mv-body|mv-close|mv-acts') fails.push(`결과 카드 DOM 차례 ${dom.join('·')}(몸·✕·동작 — 시험 전제)`);
    const css = read('src/styles.css');
    const col = (cls: string): number => Number(new RegExp(`\\.mview-card\\.is-result > \\.${cls} \\{[^}]*grid-column: (\\d+);`).exec(css)?.[1] ?? NaN);
    const low = { 'mv-body': 1, 'mv-close': col('mv-close'), 'mv-acts': col('mv-acts') };
    if (Object.values(low).some((n) => Number.isNaN(n))) fails.push(`낮은 화면 칸 자리를 읽지 못함(${JSON.stringify(low)} — 시험 전제)`);
    const seen = (Object.keys(low) as (keyof typeof low)[]).sort((a, b) => low[a] - low[b]);
    if (seen.join('|') !== dom.join('|')) fails.push(`낮은 화면 보이는 차례 ${seen.join(' | ')} ≠ DOM·Tab 차례 ${dom.join(' · ')}(세로 화면은 몸 | ✕ / 동작 줄)`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 바) CI 동시 실행 그룹(440차 (B) — 표 고정)
// ---------------------------------------------------------------------------

describe('440차 (B) 동시 실행 그룹', () => {
  it('그룹 표 그대로: PR 번호 그룹은 pull_request만 받는 워크플로에만, 배포는 pages 하나(push·손으로 돌림 한 줄), 배포 건너뛰기는 success만 센다', () => {
    const fails: string[] = [];
    const dir = join(ROOT, '.github/workflows');
    const want: Record<string, string> = {
      'deploy.yml': 'pages',
      'mobile-validation.yml': 'mobile-validation-${{ github.event.pull_request.number }}',
      'seo-check.yml': 'seo-validation-${{ github.event.pull_request.number }}',
    };
    const files = readdirSync(dir).filter((n) => /\.ya?ml$/.test(n)).sort();
    if (files.join('|') !== Object.keys(want).sort().join('|')) fails.push(`워크플로 ${files.join('·')}(표 — 새 워크플로는 그룹을 판정하고 표에)`);
    for (const f of files) {
      const text = readFileSync(join(dir, f), 'utf8');
      const group = /^concurrency:\n {2}group: (.+)\n {2}cancel-in-progress: (true|false)$/m.exec(text);
      if (!group) {
        fails.push(`${f}: concurrency 그룹 없음`);
        continue;
      }
      if (group[1] !== want[f]) fails.push(`${f}: 그룹 ${group[1]}(표 ${want[f]})`);
      if (group[2] !== 'true') fails.push(`${f}: cancel-in-progress ${group[2]}`);
      const on = /^on:\n((?: {2}.*\n)+)/m.exec(text)?.[1] ?? '';
      const triggers = [...on.matchAll(/^ {2}([a-z_]+):/gm)].map((m) => m[1]!);
      if (/pull_request\.number/.test(group[1]!) && !/\|\|/.test(group[1]!) && triggers.join('|') !== 'pull_request')
        fails.push(`${f}: PR 번호 그룹인데 트리거 ${triggers.join('·')} — 다른 트리거는 빈 번호로 한 그룹에 모여 서로 취소(그룹에 || github.ref)`);
    }
    const deploy = readFileSync(join(dir, 'deploy.yml'), 'utf8');
    if (!deploy.includes('map(select(. == "success")) | length') || !deploy.includes('"$SHARDS $SHARDS"')) fails.push('deploy.yml: 시험 건너뛰기 판정이 PR 조각 success 수를 세지 않음(cancelled가 통과로 세일 수 있음)');
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});
