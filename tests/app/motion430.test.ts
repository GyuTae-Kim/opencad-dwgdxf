// @vitest-environment jsdom
/**
 * 430차: 저절로 움직이거나 바뀌는 내용 감사(WCAG 2.2.2 일시 정지·멈춤·숨김, 2.3.1 세 번 번쩍임 — NC 308·SKP 322차와 같은 주제). 표는 docs/CHANGELOG.md 430차 절.
 * 주의력·읽기·전정 장애 사용자에게 저절로 움직이는 것은 다른 내용을 읽지 못하게 하고, 화면 낭독기는 저절로 바뀌는 글을 거듭 읽는다.
 * 가) 도면을 열면 진행 상자가 떴다가 끝나면 숨는다(사용자가 시작한 일의 본질 — 끝나면 멈춤). 연 뒤 가만히 31초(가짜 시계 — 자동 저장 30초 시계 한 번 포함):
 *     문서의 DOM 바뀜 0(깜박임·저절로 움직임·저절로 바뀌는 글 0), 그리기 틀 요청 0, 새 setTimeout·setInterval 0(422차 idle422는 21분 동안 시계·틀만 센다).
 * 나) 누르지 않은 포인터 움직임 30번씩 셋(편집 화면 명령 없음·LINE 첫 점 뒤 점 물음·휴대폰 보기 모드 DIST): 알림 칸(aria-live·role=log/status/alert —
 *     aria-live=off·숨김 뺌)에 쓰인 바뀜 0. 좌표 표시(.coords)는 움직일 때마다 바뀌지만 알림 칸 밖이라 읽히지 않는다(전제: 편집 화면 둘에서 바뀜).
 *     399차 liveregion399는 누른 채 끌기(1초 두 번 안)를 본다.
 * 다·라) 소스 글(src의 TS·CSS, index.html, public SVG): @keyframes·CSS 애니메이션 선언·text-decoration blink·<blink>·<marquee>·동영상·autoplay·앱 자신의
 *     움직이는 그림(gif·apng)·SVG 애니메이션·파선 위상(행진하는 개미)·시간 위상 0 — 깜박이는 것 0이라 번쩍임 최대 0번/초(2.3.1 문턱 3번/초).
 *     진행 막대의 모름 꼴(busy-slide — 714차)은 사용자가 시작한 일이 끝나면 멈추는 진행 표시이고(2.2.2 Note 4) 1.2초에 한 번 미끄러져 번쩍이지 않아 뺀다(BUSY).
 *     동작 줄이기 덩이의 animation-duration(418차)은 움직임을 끄는 쪽이라 셈 밖. 명령행·글 편집기 커서는 브라우저 기본 글 커서(셈 밖).
 * 진짜 시작 길(src/editor.ts startEditor — idle422 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음). 가짜 시계는 startEditor 앞에서 setInterval·Date·
 * performance만(setTimeout은 진짜 — 가짜 IndexedDB·settle가 쓴다). 시험마다 어긴 것을 모두 모아 한 번에 낸다. 파일 끝에 관찰자·감싼 시계·가짜를 되돌리고
 * 진짜 시계로(공용 규칙 18·19번 — 남은 앱 시계는 setupFiles가 비운다).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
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
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(idle422 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

const ROOT = process.cwd();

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
/** 지금 기다리는 그리기 틀을 한 번씩 돌린다 */
function frameOnce(): void {
  const list = [...frames.values()];
  frames.clear();
  for (const f of list) f(performance.now());
}
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.size; i++) frameOnce();
}
async function quiet(): Promise<void> {
  await settle();
  flushFrames();
  await settle();
}
/** 마이크로태스크만 비운다(시계를 걸지 않는다 — 공용 규칙 13번 예외 꼴) */
async function drain(): Promise<void> {
  for (let i = 0; i < 50; i++) await Promise.resolve();
}

/** 가만히 있는 동안 새로 건 시계(setTimeout·setInterval) 수. 재지 않을 때는 null */
let newTimers: string[] | null = null;

/** 문서 전체 바뀜(관찰자 부름마다 모음 — 읽을 때 takeRecords로 남은 것까지) */
const seen: MutationRecord[] = [];
const observer = new MutationObserver((recs) => void seen.push(...recs));
function records(): MutationRecord[] {
  seen.push(...observer.takeRecords());
  return seen.splice(0);
}

const LIVE_ROLES = ['log', 'status', 'alert'];
/** 알림 칸 뿌리: 스스로나 위로 가장 가까운 aria-live·알림 역할 */
function liveRoot(n: Node | null): Element | null {
  for (let e = n instanceof Element ? n : (n?.parentElement ?? null); e; e = e.parentElement) {
    if (e.hasAttribute('aria-live') || LIVE_ROLES.includes(e.getAttribute('role') ?? '')) return e;
  }
  return null;
}
/** 화면 낭독기에 없는 마디: 문서 밖·aria-hidden·숨김·aria-live=off·보기 모드의 명령행(liveregion399 꼴) */
function unheard(n: Node): boolean {
  if (!n.isConnected) return true;
  for (let e = n instanceof Element ? n : n.parentElement; e; e = e.parentElement) {
    if (e.getAttribute('aria-hidden') === 'true' || e.getAttribute('aria-live') === 'off' || (e instanceof HTMLElement && e.hidden)) return true;
    if (e.classList.contains('cmdline') && e.closest('.view-mode')) return true;
  }
  return false;
}
const words = (n: Node): string => (n.textContent ?? '').replace(/\s+/g, ' ').trim();
/** 칸 이름(첫 class, 없으면 부모 class 뒤 role) */
function label(e: Element): string {
  const c = typeof e.className === 'string' ? e.className.split(' ')[0] : '';
  if (c) return c;
  const p = e.parentElement;
  const pc = p && typeof p.className === 'string' ? p.className.split(' ')[0] : '';
  return `${pc || p?.tagName.toLowerCase() || ''}>${e.getAttribute('role') ?? 'live'}`;
}
/** 바뀜 가운데 화면 낭독기가 읽을 알림 칸 바뀜(칸 이름「글」) */
function liveWrites(recs: MutationRecord[]): string[] {
  const out: string[] = [];
  for (const r of recs) {
    const nodes = r.type === 'childList' ? Array.from(r.addedNodes) : r.type === 'characterData' || (r.type === 'attributes' && r.attributeName === 'hidden') ? [r.target] : [];
    for (const n of nodes) {
      const root = liveRoot(n);
      if (!root || unheard(n) || !words(n)) continue;
      out.push(`${label(root)}「${words(n).slice(0, 40)}」`);
    }
  }
  return out;
}
/** 바뀜 한 줄(어긴 것 글) */
function describeRec(r: MutationRecord): string {
  const t = r.target instanceof Element ? r.target : r.target.parentElement;
  const where = t ? `${t.tagName.toLowerCase()}${t.className && typeof t.className === 'string' ? `.${t.className.split(' ')[0]}` : ''}` : '?';
  return r.type === 'attributes' ? `${where} [${r.attributeName}]` : `${where} ${r.type}「${words(r.target).slice(0, 30)}」`;
}

/** 포인터 사건(jsdom에 PointerEvent가 없어 MouseEvent에 pointerId·pointerType — liveregion399 꼴). 누르지 않은 움직임은 buttons 0 */
function pev(type: string, x: number, y: number): PointerEvent {
  const ev = new MouseEvent(type, { clientX: x, clientY: y, button: 0, buttons: 0, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pointerId', { value: 1 });
  Object.defineProperty(ev, 'pointerType', { value: 'mouse' });
  return ev as PointerEvent;
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
const shell = (): Shell => app.ui as unknown as Shell;
const events = (): Record<string, (...a: unknown[]) => void> => (app.view as unknown as { events: Record<string, (...a: unknown[]) => void> }).events;
const sample = (): ArrayBuffer => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'setPointerCapture', () => {});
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
  // 자동 저장 30초 시계(startEditor가 건다)가 가짜로 걸리게 시작 앞에서(idle422 꼴)
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date', 'performance'], now: new Date(2026, 11, 4, 9, 0, 0).getTime() });
  // 가만히 있는 동안 새로 건 시계를 센다(가짜 setInterval·진짜 setTimeout 위에 — 끝에 되돌린 뒤 진짜 시계로)
  for (const o of new Set<object>([globalThis, window])) {
    for (const name of ['setTimeout', 'setInterval'] as const) {
      const real = (o as unknown as Record<string, (...a: unknown[]) => unknown>)[name]!;
      patch(o, name, function (this: unknown, ...a: unknown[]) {
        newTimers?.push(`${name}(${String(a[1] ?? 0)} ms)`);
        return real.apply(this, a);
      });
    }
  }
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeOldValue: true });
});

afterAll(async () => {
  newTimers = null;
  observer.disconnect();
  if (app) {
    app.cancel(true);
    if (app.viewOnly) shell().mobile.setMode('edit');
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// 가·나) 실제 앱
// ---------------------------------------------------------------------------

describe('430차 저절로 움직이거나 바뀌는 내용 — 실제 앱', () => {
  it('가) 연 도면의 진행 상자는 끝나면 숨고, 가만히 31초 동안 DOM 바뀜·그리기 틀·새 시계 0', async () => {
    const fails: string[] = [];
    const busy = vi.spyOn(app.ui as unknown as { setBusy: (t: string | null, f?: number, c?: () => void) => void }, 'setBusy');
    const st = await app.openFile('motion430.dxf', sample(), 'sample');
    await quiet();
    if (!st) fails.push('견본 도면을 열지 못함(시험 전제)');
    const texts = busy.mock.calls.map((c) => c[0]);
    if (!texts.some((t) => typeof t === 'string' && t.length > 0)) fails.push(`여는 동안 진행 상자 글이 없음(시험 전제 — ${JSON.stringify(texts)})`);
    if (texts.at(-1) !== null) fails.push(`연 뒤 진행 상자를 닫지 않음(마지막 ${JSON.stringify(texts.at(-1))}) — 끝난 일의 진행 표시가 남아 움직임`);
    const box = document.querySelector<HTMLElement>('.busy');
    if (!box) fails.push('진행 상자(.busy)가 없음(시험 전제)');
    else if (!box.hidden) fails.push('연 뒤 진행 상자가 보임');
    busy.mockRestore();
    // 시험 전제: 관찰자가 도면 열기의 바뀜(도면 탭·진행 상자)을 보았다(가만히 있을 때 0이 빈 관찰이 아님)
    if (!records().length) fails.push('관찰자가 도면 열기의 바뀜을 보지 못함(시험 전제)');
    // 가만히: 1초마다 기다리는 틀을 한 번 돌리고 가짜 시계(자동 저장 30초 시계·Date·performance)를 돌린다
    const f0 = frameSeq;
    newTimers = [];
    try {
      for (let t = 0; t < 31; t++) {
        frameOnce();
        vi.advanceTimersByTime(1000);
        await drain();
      }
    } finally {
      const timers = newTimers;
      newTimers = null;
      for (const x of timers) fails.push(`가만히 있는 동안 새 시계 ${x}`);
    }
    const recs = records();
    for (const r of recs.slice(0, 20)) fails.push(`가만히 있는 동안 DOM 바뀜 ${describeRec(r)}`);
    if (recs.length > 20) fails.push(`… DOM 바뀜 모두 ${recs.length}`);
    if (frameSeq !== f0) fails.push(`가만히 있는 동안 그리기 틀 요청 ${frameSeq - f0}번(스스로 움직임·깜박임)`);
    fails.push(...unhandled.map((e) => `잡히지 않은 오류 ${String(e)}`));
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('나) 누르지 않은 포인터 움직임(명령 없음·LINE 점 물음·보기 모드 DIST — 30번씩)에 알림 칸 쓰임 0, 좌표 글은 바뀜(알림 칸 밖)', async () => {
    const fails: string[] = [];
    if (!app.active) {
      expect(await app.openFile('motion430b.dxf', sample(), 'sample'), '견본 도면 열기').toBeTruthy();
      await quiet();
    }
    const coords = document.querySelector('.coords');
    if (!coords) fails.push('좌표 표시(.coords)가 없음(시험 전제)');
    else if (liveRoot(coords)) fails.push(`좌표 표시가 알림 칸(${label(liveRoot(coords)!)}) 안 — 움직일 때마다 읽힘`);
    const hover = async (name: string, needCoords: boolean): Promise<void> => {
      records();
      const shown = new Set<string>();
      for (let k = 1; k <= 30; k++) {
        vi.advanceTimersByTime(16);
        events().move!({ x: k * 7, y: k * 3 }, { x: 100 + k * 5, y: 100 + k * 3 }, pev('pointermove', 100 + k * 5, 100 + k * 3));
        if (coords) shown.add(coords.textContent ?? '');
        await drain();
      }
      await quiet();
      // 가리킴 미리보기(40 ms 뒤 — 진짜 setTimeout)까지
      await new Promise((r) => setTimeout(r, 60));
      await quiet();
      const recs = records();
      const said = liveWrites(recs);
      for (const s of said.slice(0, 10)) fails.push(`${name}: 알림 칸 쓰임 ${s}`);
      if (said.length > 10) fails.push(`${name}: … 알림 칸 쓰임 모두 ${said.length}`);
      if (needCoords && shown.size < 20) fails.push(`${name}: 좌표 글이 ${shown.size}가지뿐(시험 전제 — 움직일 때마다 바뀌어야)`);
      // 시험 전제: 관찰자가 좌표 글 바뀜을 보았다(알림 칸 셈이 빈 관찰이 아님)
      if (needCoords && coords && !recs.some((r) => r.target === coords || coords.contains(r.target))) fails.push(`${name}: 관찰자가 좌표 글 바뀜을 보지 못함(시험 전제)`);
    };
    try {
      await hover('편집 화면 명령 없음', true);
      void app.run('LINE');
      await quiet();
      app.cmd.input.value = '0,0';
      app.cmd.submitCurrent();
      await quiet();
      if (app.pendingInput?.kind !== 'point') fails.push(`LINE 첫 점 뒤 점 물음이 아님(${app.pendingInput?.kind ?? '없음'} — 시험 전제)`);
      await hover('LINE 점 물음(고무줄)', true);
      app.cmd.escape();
      await quiet();
      shell().mobile.setMode('view');
      await quiet();
      void app.run('DIST');
      await quiet();
      if (!document.querySelector('.mview-card:not([hidden])')) fails.push('보기 모드 DIST에 카드가 뜨지 않음(시험 전제)');
      await hover('보기 모드 DIST', false);
      app.cmd.escape();
      await quiet();
    } finally {
      app.cancel(true);
      if (app.viewOnly) shell().mobile.setMode('edit');
      await quiet();
    }
    fails.push(...unhandled.map((e) => `잡히지 않은 오류 ${String(e)}`));
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 다·라) 소스 글 — 깜박임·번쩍임 자리
// ---------------------------------------------------------------------------

/** 깜박임·저절로 움직임을 만드는 꼴 → 뜻 */
const BLINK: [RegExp, string][] = [
  [/@keyframes/, '@keyframes — 저절로 도는 애니메이션'],
  [/(?<![-\w])animation(?:-(?:name|iteration-count|play-state|delay|direction|timing-function|fill-mode))?\s*:/, 'CSS 애니메이션 선언'],
  [/text-decoration[^;{}]*blink/, 'text-decoration: blink'],
  [/<(?:blink|marquee)[\s>]/i, '<blink>·<marquee>'],
  [/<video[\s>]|autoplay/i, '동영상·autoplay'],
  [/(?:src=|url\()\s*['"]?[^'")\s]*\.(?:gif|apng)/i, '앱 자신의 움직이는 그림(gif·apng)'],
  [/<(?:animate|animateTransform|animateMotion|set)[\s>]/, 'SVG 애니메이션(SMIL)'],
  [/lineDashOffset/, '파선 위상 움직임(행진하는 개미)'],
  [/(?:Date\.now|performance\.now)\(\)\s*%/, '시간 위상(깜박임 주기)'],
];

/** 진행 막대의 모름 꼴(714차) — 조각이 1.2초에 한 번 미끄러질 뿐 켜졌다 꺼지지 않는다 */
const BUSY = /^src\/styles\.css:\d+ .* — (?:animation: busy-slide 1\.2s ease-in-out infinite alternate;|@keyframes busy-slide \{)$/;

function files(dir: string, exts: RegExp): string[] {
  return (readdirSync(join(ROOT, dir), { recursive: true }) as string[])
    .map((f) => `${dir}/${f.split('\\').join('/')}`)
    .filter((f) => exts.test(f))
    .sort();
}

describe('430차 저절로 움직이거나 바뀌는 내용 — 소스 글', () => {
  it('다·라) 깜박임·번쩍임을 만드는 꼴 0(@keyframes·애니메이션 선언·blink·marquee·동영상·움직이는 그림·SVG 애니메이션·파선 위상·시간 위상) — 번쩍임 최대 0번/초', () => {
    const list = [...files('src', /\.(?:ts|css)$/), 'index.html', ...files('public', /\.(?:svg|html)$/)];
    const hits: string[] = [];
    for (const f of list) {
      const lines = readFileSync(join(ROOT, f), 'utf8').split('\n');
      lines.forEach((line, i) => {
        for (const [re, why] of BLINK) if (re.test(line)) hits.push(`${f}:${i + 1} ${why} — ${line.trim().slice(0, 80)}`);
      });
    }
    // 시험 전제: 훑은 파일에 동작 줄이기 덩이(418차)가 있다(움직임을 끄는 animation-duration은 꼴 밖)
    expect(list.length, '훑은 파일 수').toBeGreaterThan(100);
    expect(readFileSync(join(ROOT, 'src/styles.css'), 'utf8')).toMatch(/animation-duration:\s*0s\s*!important/);
    expect(hits.filter((x) => BUSY.test(x)), '진행 막대의 모름 꼴').toHaveLength(2);
    hits.splice(0, hits.length, ...hits.filter((x) => !BUSY.test(x)));
    expect(hits, `깜박임·번쩍임 꼴 ${hits.length}(번쩍임 최대 ${hits.length ? '셈 필요' : '0번/초'}): ${hits.join(' / ')}`).toEqual([]);
  });
});
