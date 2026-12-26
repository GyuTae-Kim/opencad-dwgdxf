// @vitest-environment jsdom
/**
 * 436차: 동시 입력 방식 감사(WCAG 2.5.6 Concurrent Input Mechanisms + 2.1.1 키보드 — NC 314·SKP 328·STEP 325차와 같은 주제). 표는 docs/CHANGELOG.md 436차 절.
 * 손 떨림·한 손 사용자는 손가락과 마우스·키보드를 섞어 쓰고, 태블릿에 트랙패드·키보드를 붙인 사람·터치 노트북 사용자는 「손가락 기기」(pointer: coarse)로
 * 판정되기 쉽다 — 판정 하나로 마우스 길·키보드 길을 끄면 그 사람은 쓸 수 없다.
 * 가) 판정 자리 표(소스 글): 손가락 판정은 styles.css 네 덩이와 mobileview.ts isCoarse·onCoarseChange(셸이 파일 고르기 accept·처음 보기 모드에만)뿐이고,
 *     손가락 판정 CSS 덩이가 숨기는 것은 안내 글(.fine-only)뿐(outline·pointer-events 끄기 0 — 나머지는 누르는 크기), 판정으로 보이는 초점 칸은 눈 단추와 명령행의 완료·취소 단추(746차)뿐(마),
 *     any-pointer·any-hover·hover: none·pointer: fine·ontouchstart·maxTouchPoints·userAgent 판정 0, 손가락·마우스 가르기는 사건마다(pointerType — app.ts·view.ts·fieldcmds.ts),
 *     mousedown 듣기는 표의 자리만(목록 줄 고르기·끌기 켜기·초점 지키기 — 손가락 톡은 브라우저의 호환 마우스 사건으로 닿는다). 새 자리는 판정하고 이 표를 고친다.
 * 나·다·라) 진짜 시작 길(src/editor.ts startEditor — gestures426·bypass431 꼴 가짜: 화면·엔진·글꼴)의 넓은 창 편집 화면에서 마우스 판정과 손가락 판정 두 상태마다
 *     같은 길이 된다: 마우스 누르기로 점 찍기·오른쪽 누름 메뉴·눌러 끌어 올가미(나), 손가락 톡으로 점 찍기·길게 눌러 메뉴(다), 글자가 명령행으로·F8 직교(라).
 * 마) 판정이 바뀌거나 모드 단추를 누를 때: 손가락 판정의 편집 화면에서만 보이는 눈 단추(휴대폰 보기 모드로)에 초점이 있는데 마우스·키보드를 붙여 판정이 바뀌거나,
 *     연필·눈 단추를 키보드로 눌러 그 단추가 숨으면 — 초점이 문서(body)로 빠지지 않고 보이는 짝 단추나 본문 첫 칸으로 간다(436차가 고침).
 *     판정 바뀜에 보기 모드는 그대로(391차), 보이는 단추에 있는 초점은 옮기지 않는다.
 * jsdom은 CSS를 풀지 않는다 — 그 상태에서 styles.css가 숨기는 칸(bypass431 CSS_HIDDEN 꼴 + 판정·모드에 따른 모드 단추·안내 글)은 계산된 꼴의 display를 none으로,
 * 초점도 받지 않게 감싼다(브라우저처럼). matchMedia는 가짜(inputswitch391 꼴 — 바꾼 뒤 change). 어긴 것 목록 전체를 메시지로 낸다.
 * 파일 끝에 가짜·감싼 것을 되돌린다(공용 규칙 18·19번 — 남은 앱 시계는 setupFiles가 비운다).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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
  // 워커 대신 DXF 읽기로 문서를 돌려준다(bypass431 꼴)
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
const MODE_KEY = 'opencad-dwgdxf.mobile-mode';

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

/** 가짜 입력 방식(손가락 판정). setCoarse가 matches가 뒤집힌 질의마다 change를 보낸다(inputswitch391 꼴 — 목록마다 따로) */
const device = { coarse: false };
class FakeMql extends EventTarget {
  onchange: ((e: Event) => void) | null = null;
  last: boolean;
  constructor(readonly media: string) {
    super();
    this.last = this.evaluate();
  }
  get matches(): boolean {
    return this.evaluate();
  }
  evaluate(): boolean {
    return this.media === '(pointer: coarse)' && device.coarse;
  }
  addListener(fn: (e: Event) => void): void {
    this.addEventListener('change', fn);
  }
  removeListener(fn: (e: Event) => void): void {
    this.removeEventListener('change', fn);
  }
}
const lists: FakeMql[] = [];
/** 키보드·마우스를 떼거나(손가락 판정) 붙임(마우스 판정) */
function setCoarse(c: boolean): void {
  device.coarse = c;
  for (const l of lists) {
    const now = l.evaluate();
    if (now === l.last) continue;
    l.last = now;
    l.dispatchEvent(Object.assign(new Event('change'), { matches: now, media: l.media }));
  }
}

let app: App;
const shell = (): Shell => app.ui as unknown as Shell;
const q = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);

/**
 * 그 상태에서 styles.css가 숨기는 칸(jsdom은 CSS를 풀지 않는다 — bypass431 CSS_HIDDEN 꼴). 모드 단추(「보기 모드 ↔ 편집 화면 단추」 규칙):
 * 연필은 보기 모드에서만, 눈은 손가락 판정의 편집 화면에서만(391차). 안내 글: 손가락 판정이면 .fine-only, 아니면 .coarse-only가 숨는다
 */
function cssHidden(): string[] {
  const view = !!app?.viewOnly;
  return [
    ...(view
      ? ['#app.view-mode > .ribbon-tabs', '#app.view-mode > .ribbon', '#app.view-mode > .statusbar', '#app.view-mode .cmdline', '#app.view-mode .qat', '#app.view-mode .start-new-card']
      : ['.viewbar', '.mode-btn.view-only']),
    ...(view || !device.coarse ? ['.mode-btn.edit-only'] : []),
    device.coarse ? '.fine-only' : '.coarse-only',
    '.statusbar > .st-hidden',
    '.ribbon.collapsed',
  ];
}
const selfHidden = (el: Element): boolean => cssHidden().some((s) => el.matches(s));
/** 보이는지: 문서에 붙어 있고 조상까지 hidden·inert·인라인 display none·그 상태의 CSS 숨김이 없다 */
function shown(el: Element | null): boolean {
  if (!el || !el.isConnected) return false;
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (e instanceof HTMLElement && (e.hidden || e.hasAttribute('inert') || e.style.display === 'none')) return false;
    if (selfHidden(e)) return false;
  }
  return true;
}
/** 칸 이름(메시지) */
function label(el: Element | null): string {
  if (!el) return '(없음)';
  if (el === document.body) return '(문서 body)';
  const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : '';
  const text = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return `${el.tagName.toLowerCase()}${cls}「${text}」`;
}
const sample = (): ArrayBuffer => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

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
  patch(globalThis, 'matchMedia', (media: string) => {
    const l = new FakeMql(media);
    lists.push(l);
    return l;
  });
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  // 브라우저처럼 그 상태에서 CSS가 숨긴 칸은 계산된 display가 none이고(앱의 refocusStuck·focusables가 읽는다) 초점을 받지 않는다
  const realStyle = globalThis.getComputedStyle;
  patch(globalThis, 'getComputedStyle', (el: Element, pseudo?: string | null) => {
    const cs = realStyle(el, pseudo);
    if (!pseudo && selfHidden(el)) Object.defineProperty(cs, 'display', { configurable: true, value: 'none' });
    return cs;
  });
  const realFocus = HTMLElement.prototype.focus;
  patch(HTMLElement.prototype, 'focus', function (this: HTMLElement, o?: FocusOptions) {
    if (shown(this)) realFocus.call(this, o);
  });
  for (const k of ['innerWidth', 'innerHeight']) {
    const had = Object.getOwnPropertyDescriptor(window, k);
    undo.push(() => (had ? Object.defineProperty(window, k, had) : Reflect.deleteProperty(window, k)));
  }
  // 넓은 창(태블릿에 키보드를 붙인 꼴·터치 노트북) — 판정이 손가락이어도 편집 화면
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1280 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 800 });
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.removeItem(MODE_KEY);
  history.replaceState(null, '', '/');
  device.coarse = false;
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  expect(await app.openFile('concurrent436.dxf', sample(), 'sample'), '견본 도면 열기').toBeTruthy();
  await quiet();
});

afterAll(async () => {
  if (app) {
    closeMenu();
    app.cancel(true);
    if (app.viewOnly) shell().mobile.setMode('edit');
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  device.coarse = false;
  localStorage.removeItem(MODE_KEY);
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  frames.clear();
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

// ---------------------------------------------------------------------------
// 가) 판정 자리 표 — 소스 글
// ---------------------------------------------------------------------------

describe('436차 동시 입력 — 가) 판정 자리 표', () => {
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const p = join(d, n);
      return statSync(p).isDirectory() ? walk(p) : /\.(ts|css)$/.test(n) ? [p] : [];
    });
  const SRC = new Map(walk(join(ROOT, 'src')).map((p) => [relative(ROOT, p).split('\\').join('/'), readFileSync(p, 'utf8')]));
  /** 글 그대로 낱 셈 — 파일마다(listeners364 꼴) */
  const count = (lit: string): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const [f, t] of [...SRC].sort(([a], [b]) => a.localeCompare(b))) {
      const n = t.split(lit).length - 1;
      if (n) out[f] = n;
    }
    return out;
  };

  it('손가락 판정은 표의 자리뿐이고, 판정 CSS 덩이는 안내 글만 숨기며(초점 칸은 눈 단추·명령행 단추), 손가락·마우스는 사건마다 가른다', () => {
    const fails: string[] = [];
    const want: Record<string, Record<string, number>> = {
      // styles.css @media 넷(크기·모드 단추·안내 글·보기 모드 도면층 칸), mobileview.ts isCoarse·주석 둘·onCoarseChange
      // 745차 styles.css 4 → 5: 도면층 표 고르기 칸(.cell-select)의 폭만 — 막는 입력 길 없음
      'pointer: coarse': { 'src/app/ui/mobileview.ts': 4, 'src/styles.css': 5 },
      // 셸: 파일 고르기 accept(처음·바뀜)·처음 보기 모드(startInViewMode — 기억한 모드나 겹침 배치일 때만)
      'isCoarse(': { 'src/app/ui/mobileview.ts': 1, 'src/app/ui/shell.ts': 3 },
      'onCoarseChange(': { 'src/app/ui/mobileview.ts': 1, 'src/app/ui/shell.ts': 1 },
      // 사건마다 그 기기의 길(판정 아님): 손가락 커서·맴돌기·그립 맴돌기·창 끌기·오른쪽 끌기·고르기 거리, view.ts 손가락 몸짓
      // 749차 fieldcmds.ts 1: 필드의 객체를 고른 마지막 누름이 손가락일 때만 뒤따르는 click(늦어도 0.4초)을 기다려 상자를 다시 보인다 — 막는 입력 길 없음
      // 776차 app.ts 15 → 17: 빠른 측정의 커서와 누름 — 손가락이면 고르는 거리를 넓히고 이어 누르기로 더한다(시프트가 없다). 마우스 · 펜의 길은 그대로
      pointerType: { 'src/app/app.ts': 17, 'src/app/fieldcmds.ts': 1, 'src/app/view.ts': 6 },
      // 목록 줄 고르기(도면층 도구·변환·디자인센터·도면층 상태)·끌기 켜기(도면층 필터)·초점 지키기(명령행 제안 둘·글 편집기) — 톡은 호환 마우스 사건으로 닿는다
      // 746차 명령행 2 → 3: 완료·Enter·취소 단추 묶음의 초점 지키기(기본 동작만 막는다 — 누르기는 click 그대로)
      "'mousedown'": {
        'src/app/commandline.ts': 3,
        'src/app/designcenter.ts': 1,
        'src/app/layerfilter-ui.ts': 2,
        'src/app/layerstate-ui.ts': 1,
        'src/app/layertools-ui.ts': 1,
        'src/app/laytrans.ts': 1,
        // 802차: 평면의 마지막 구석을 누른 손가락의 호환 사건이 막 뜬 판에 떨어지는 것을 막기만 한다. 판 안을 새로 누르면(손가락 · 펜 · 마우스 모두) 받는다
        'src/app/plandim-ui.ts': 1,
        'src/app/textedit/editor.ts': 1,
      },
    };
    for (const [lit, w] of Object.entries(want)) {
      const got = count(lit);
      if (JSON.stringify(got) !== JSON.stringify(w)) fails.push(`${lit} 자리 ${JSON.stringify(got)}(표 ${JSON.stringify(w)}) — 새 판정 자리는 막는 입력 길을 판정하고 표를 고친다`);
    }
    // 입력 길과 무관한 판정 하나: 위챗(MicroMessenger) 안 브라우저면 시작 화면 알림 띠 모듈을 나눠 받는다(ui/shell.ts showWeChatNotice — 유입 늘리기 ⑤,
    // 위챗 안은 내려받기를 막아 「브라우저에서 열기」를 알린다. 입력·누르기 길은 그대로)
    const NOT_INPUT: Record<string, Record<string, number>> = { userAgent: { 'src/app/ui/shell.ts': 1 } };
    for (const lit of ['any-pointer', 'any-hover', 'hover: none', 'pointer: fine', 'ontouchstart', 'maxTouchPoints', 'userAgent', "'touchstart'"]) {
      const got = count(lit);
      if (JSON.stringify(got) !== JSON.stringify(NOT_INPUT[lit] ?? {})) fails.push(`${lit} 판정 ${JSON.stringify(got)}(없어야 — 판정 하나로 입력 길을 끄지 않게)`);
    }
    const shell = SRC.get('src/app/ui/shell.ts') ?? '';
    if (!shell.includes('if (!/MicroMessenger/i.test(navigator.userAgent) || isFramed()) return;')) fails.push('ui/shell.ts의 userAgent 자리가 위챗 띠 판정이 아님');
    // styles.css의 손가락 판정 덩이 안 규칙: 숨김·누르기 끄기·초점 테 끄기는 안내 글(.fine-only)만, 판정으로 보이는 것은 눈 단추와 안내 글
    const css = (SRC.get('src/styles.css') ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules: { media: string[]; sel: string; body: string }[] = [];
    const stack: string[] = [];
    let start = 0;
    for (let k = 0; k < css.length; k++) {
      const c = css[k];
      if (c === '{') {
        stack.push(css.slice(start, k).trim());
        start = k + 1;
      } else if (c === '}') {
        const head = stack.pop() ?? '';
        if (!head.startsWith('@')) rules.push({ media: stack.filter((s) => s.startsWith('@media')), sel: head.replace(/\s+/g, ' '), body: css.slice(start, k) });
        start = k + 1;
      }
    }
    const coarse = rules.filter((r) => r.media.some((m) => /pointer:\s*coarse/.test(m)));
    if (coarse.length < 20) fails.push(`손가락 판정 덩이 규칙 ${coarse.length}개를 읽음(시험 전제)`);
    const kills = coarse.filter((r) => /display:\s*none|visibility:\s*hidden|pointer-events:\s*none|outline:\s*(?:none|0)[\s;]/.test(r.body)).map((r) => r.sel);
    if (JSON.stringify(kills) !== JSON.stringify(['.fine-only'])) fails.push(`손가락 판정 덩이가 숨기거나 끄는 규칙 ${JSON.stringify(kills)}(['.fine-only'] — 안내 글만)`);
    const shows = coarse.filter((r) => /display:\s*(?!none)[a-z-]+/.test(r.body)).map((r) => r.sel);
    // 「.cmd-prompt .kw」(747차 — 옵션 낱말)는 보이기가 아니라 누르는 높이 24px만 주는 규칙: 초점을 받는 칸이 아니다
    if (JSON.stringify(shows) !== JSON.stringify(['#app:not(.view-mode) .mode-btn.edit-only', '.cmd-keys', '.cmd-prompt .kw', '.coarse-only'])) fails.push(`손가락 판정으로 보이는 규칙 ${JSON.stringify(shows)}(눈 단추·명령행 완료/취소 단추·안내 글 — 초점 칸은 앞의 둘, 마)가 판정 바뀜 초점을 본다)`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나·다·라) 판정 두 상태마다 마우스·손가락·키보드 길
// ---------------------------------------------------------------------------

type Handlers = Record<string, (...a: unknown[]) => void>;
const events = (): Handlers => (app.view as unknown as { events: Handlers }).events;
/** 화면이 앱에 넘기는 포인터 사건(가짜 화면은 화면 점 = 도면 점) */
const pev = (pointerType: 'mouse' | 'touch', button = 0, x = 120, y = 80) =>
  ({ pointerType, button, buttons: button === 2 ? 2 : 1, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, clientX: x, clientY: y, preventDefault() {}, stopPropagation() {} }) as unknown as PointerEvent;
const menu = () => q('.menu[role="menu"]');
const press = (key: string, code: string) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
const blur = () => (document.activeElement as HTMLElement | null)?.blur?.();

/** 한 판정 상태에서 마우스·손가락·키보드 길을 모두 해 본다(안 된 길은 fails에) */
async function paths(state: string, fails: string[], done: string[]): Promise<void> {
  if (app.viewOnly) fails.push(`${state}: 넓은 창인데 보기 모드(시험 전제)`);
  // 나·다) 점 찍기 — 마우스 누르기·손가락 톡
  for (const kind of ['mouse', 'touch'] as const) {
    void app.run('LINE');
    await quiet();
    if (app.pendingInput?.kind !== 'point') {
      fails.push(`${state}: LINE이 점을 묻지 않음(시험 전제)`);
      app.cancel();
      await quiet();
      continue;
    }
    app.lastPoint = null;
    const x = kind === 'mouse' ? 37 : 53;
    events().click!({ x, y: 21 }, { x, y: 21 }, pev(kind, 0, x, 21));
    await quiet();
    if (!app.lastPoint) fails.push(`${state}: ${kind === 'mouse' ? '마우스 누르기' : '손가락 톡'}로 점을 찍지 못함`);
    else done.push(`${state} ${kind} 점`);
    app.cancel();
    await quiet();
  }
  // 나·다) 바로 가기 메뉴 — 마우스 오른쪽 누름·손가락 길게 누름(안드로이드 contextmenu)
  for (const [kind, button] of [['mouse', 2], ['touch', 0]] as const) {
    closeMenu();
    events().context!({ x: 200, y: 150 }, { x: 200, y: 150 }, pev(kind, button, 200, 150));
    await quiet();
    if (!menu()) fails.push(`${state}: ${kind === 'mouse' ? '오른쪽 누름' : '길게 누름'} 메뉴가 뜨지 않음`);
    else done.push(`${state} ${kind} 메뉴`);
    closeMenu();
    await quiet();
  }
  // 나) 마우스로 눌러 끌기 — 올가미(창) 고르기가 시작된다
  const o = app.view.overlay;
  events().down!({ x: 300, y: 200 }, { x: 300, y: 200 }, pev('mouse', 0, 300, 200));
  events().drag!({ x: 300, y: 200 }, { x: 360, y: 240 }, false, pev('mouse', 0, 360, 240));
  if (!o.lasso && !o.windowRect) fails.push(`${state}: 마우스 끌기가 올가미·창 고르기를 시작하지 않음`);
  else done.push(`${state} mouse 끌기`);
  events().drag!({ x: 300, y: 200 }, { x: 360, y: 240 }, true, pev('mouse', 0, 360, 240));
  await quiet();
  app.clearSelection();
  // 라) 키보드 — 글자는 명령행으로, F8 직교
  blur();
  app.cmd.input.value = '';
  press('l', 'KeyL');
  if (app.cmd.input.value !== 'l') fails.push(`${state}: 글자 l이 명령행으로 가지 않음(「${app.cmd.input.value}」)`);
  else done.push(`${state} 글자`);
  app.cmd.input.value = '';
  blur();
  const ortho = app.orthoOn;
  press('F8', 'F8');
  if (app.orthoOn === ortho) fails.push(`${state}: F8이 직교를 바꾸지 않음`);
  else done.push(`${state} F8`);
  press('F8', 'F8');
  if (app.orthoOn !== ortho) fails.push(`${state}: 두 번째 F8 뒤 직교가 처음과 다름`);
  await quiet();
}

describe('436차 동시 입력 — 나·다·라) 판정 두 상태의 입력 길(실제 앱)', () => {
  it('마우스 판정·손가락 판정 모두 마우스 누르기·오른쪽 누름·끌기, 손가락 톡·길게 누름, 글자·F8이 된다', async () => {
    const fails: string[] = [];
    const done: string[] = [];
    try {
      setCoarse(false);
      await quiet();
      await paths('마우스 판정', fails, done);
      setCoarse(true);
      await quiet();
      await paths('손가락 판정', fails, done);
    } finally {
      closeMenu();
      app.cancel(true);
      setCoarse(false);
      await quiet();
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')} — 된 길: ${done.join(' · ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) 판정 바뀜·모드 단추 누름 뒤 초점
// ---------------------------------------------------------------------------

describe('436차 동시 입력 — 마) 판정 바뀜·모드 단추 뒤 초점(실제 앱)', () => {
  it('숨는 모드 단추에 있던 초점은 짝 단추·본문 첫 칸으로 가고(문서로 빠지지 않음), 보이는 단추의 초점과 보기 모드는 그대로', async () => {
    const fails: string[] = [];
    const eye = () => q<HTMLButtonElement>('.mode-btn.edit-only');
    const pencil = () => q<HTMLButtonElement>('.mode-btn.view-only');
    const main = () => q('main');
    /** 초점이 문서로 빠지거나 숨은 칸에 남지 않았는지(브라우저는 숨은 칸의 초점을 문서로 옮긴다) */
    const landed = (what: string, want: Element | null, wantName: string) => {
      const a = document.activeElement;
      if (a === document.body || !shown(a)) fails.push(`${what}: 초점이 ${label(a)}${a === document.body ? '' : '(숨음 — 브라우저에서는 문서로 빠짐)'} — ${wantName}이어야`);
      else if (want && a !== want) fails.push(`${what}: 초점이 ${label(a)} — ${wantName} ${label(want)}이어야`);
      else if (!want && !main()?.contains(a)) fails.push(`${what}: 초점이 ${label(a)} — ${wantName}(main 안)이어야`);
    };
    try {
      // 1. 손가락 판정 편집 화면 — 눈 단추에 초점, 마우스·키보드를 붙여 마우스 판정이 됨 → 눈 단추가 숨는다
      setCoarse(true);
      await quiet();
      eye()?.focus();
      if (document.activeElement !== eye()) fails.push(`손가락 판정 편집 화면: 눈 단추가 초점을 받지 못함(시험 전제 — ${label(document.activeElement)})`);
      setCoarse(false);
      await quiet();
      if (app.viewOnly) fails.push('판정 바뀜이 편집 화면을 보기 모드로 바꿈');
      landed('판정 바뀜(손가락 → 마우스, 눈 단추)', null, '본문 첫 칸');
      // 2. 손가락 판정 — 눈 단추를 키보드로 누름 → 보기 모드, 눈 단추가 숨는다
      setCoarse(true);
      await quiet();
      eye()?.focus();
      eye()?.click();
      await quiet();
      if (!app.viewOnly) fails.push('눈 단추가 보기 모드로 바꾸지 않음(시험 전제)');
      landed('눈 단추 누름(손가락 판정)', pencil(), '짝 연필 단추');
      // 3. 보기 모드 — 연필 단추에 초점, 판정이 바뀌어도 연필은 보인다 → 초점·보기 모드 그대로(391차)
      pencil()?.focus();
      setCoarse(false);
      await quiet();
      if (!app.viewOnly) fails.push('판정 바뀜이 사용자가 고른 보기 모드를 바꿈(391차)');
      if (document.activeElement !== pencil()) fails.push(`판정 바뀜(보기 모드): 보이는 연필 단추의 초점이 ${label(document.activeElement)}로 옮겨짐`);
      // 4. 마우스 판정 보기 모드 — 연필 단추를 키보드로 누름 → 편집 화면, 연필·눈 모두 숨는다
      pencil()?.click();
      await quiet();
      if (app.viewOnly) fails.push('연필 단추가 편집 화면으로 바꾸지 않음(시험 전제)');
      landed('연필 단추 누름(마우스 판정)', null, '본문 첫 칸');
      // 5. 손가락 판정 보기 모드 — 연필 단추를 누름 → 편집 화면, 눈 단추가 보인다
      setCoarse(true);
      await quiet();
      shell().mobile.setMode('view');
      await quiet();
      pencil()?.focus();
      pencil()?.click();
      await quiet();
      landed('연필 단추 누름(손가락 판정)', eye(), '짝 눈 단추');
      // 6. 손가락 판정 편집 화면 — 명령행의 완료 단추에 초점, 판정이 바뀌면 단추가 숨는다 → 명령행 입력란(746차), 물음은 그대로
      void app.run('MOVE');
      await quiet();
      const done = () => q<HTMLButtonElement>('.cmd-keys button');
      done()?.focus();
      if (document.activeElement !== done()) fails.push('물음 중 완료 단추가 초점을 받지 못함(시험 전제)');
      setCoarse(false);
      await quiet();
      landed('판정 바뀜(완료 단추)', q('.cmd-input'), '명령행 입력란');
      if (app.pendingInput?.prompt !== '객체 선택:') fails.push(`판정 바뀜이 물음을 바꿈: ${app.pendingInput?.prompt}`);
      app.cancel();
      await quiet();
    } finally {
      if (app.viewOnly) shell().mobile.setMode('edit');
      setCoarse(false);
      blur();
      await quiet();
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});
