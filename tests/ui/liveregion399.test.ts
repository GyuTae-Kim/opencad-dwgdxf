// @vitest-environment jsdom
/**
 * 399차: 화면 낭독기 알림 홍수·누락 견딤 감사(STEP 288·NC 276차와 같은 주제). 표는 docs/CHANGELOG.md 399차 절.
 * 화면 낭독기(VoiceOver·TalkBack·NVDA)는 알림 칸(aria-live·role=log·status·alert)이 바뀔 때마다 그 글을 읽는다. 이 시험은 문서 전체에 MutationObserver
 * 하나를 걸어 바뀜을 알림 칸마다 센다:
 * - 「읽힌 바뀜」 = 알림 칸 안에 글이 든 마디가 새로 붙음(같은 글의 새 마디·textContent 다시 넣기 포함)·글 마디 바뀜·칸 안에서 숨었던 것이 보임.
 *   그 마디나 위가 aria-live="off"·aria-hidden="true"이거나 숨었으면(hidden·보기 모드의 명령행 — jsdom은 styles.css를 읽지 않는다) 읽히지 않는다.
 * - 「글이 든 채 붙은 칸」 = 알림 칸 자신이 글과 함께 새로 붙거나 숨김에서 글과 함께 보임 — 화면 낭독기는 칸이 생긴 뒤의 바뀜만 읽어 그 글을 놓친다
 *   (role=alert는 붙거나 보일 때 읽히므로 셈 밖).
 * - 「묶음」 = 관찰자 부름 한 번(한 일 차례). 시각은 가짜 시계(Date·performance — 앱의 setTimeout·rAF는 진짜, 공용 규칙 13번).
 * 가) 끌기(창 고르기·그립·화면 이동·확대·선 고무줄·휴대폰 보기 재기·정보 카드 — 포인터 사건 60번)에 알림 칸이 1초에 두 번 넘게 바뀌지 않고, 긴 출력(LIST
 *     200개·DBLIST 300개 — 수천 줄)도 한 번에 읽히는 줄은 LOG_BURST(10) 안 — 기록(보이는 줄)은 그대로(399차가 고침 — commandline.ts print).
 *     잠시 뒤의 보통 명령(ID)은 줄마다 읽힌다.
 * 나) 같은 글을 다시 알려야 할 때(같은 없는 명령 두 번·같은 오류·안내 알림 두 번·같은 입력 오류 두 번·휴대폰 카드 같은 결과 두 번) 둘째도 읽힌다.
 * 다) role=alert는 오류에만(정적 글 — 칸 표 밖 새 자리면 실패), aria-live="assertive" 없음.
 * 라) 같은 소식을 두 알림 칸이 읽지 않는다: 기록 줄 뒤 알림(356차)·보기 모드 명령 밖 오류(270차)·시작 화면 열기 실패 안내 상자(399차가 고침 — shell.ts).
 * 마) 알림 칸은 빈 채 미리 붙어 있다: 알림 상자 칸(첫 알림)·휴대폰 카드(숨김 → 보임)·도면층 수(팔레트 다시 그리기) — 399차가 고침(dom.ts toastArea·
 *     mobileview.ts 감싼 칸·palettes.ts 몸 밖 칸).
 * 진짜 시작 길(src/editor.ts startEditor — backbutton398 꼴), 가짜 화면·글꼴·엔진. 파일 끝에 관찰자·가짜 시계·전역 가짜를 되돌린다(공용 규칙 19번 —
 * 앱 시계는 setupFiles가 비운다). 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { openErrorInfo } from '../../src/app/openerror';
import { gripPoints } from '../../src/edit/geom';
import { form, toast } from '../../src/app/ui/dom';
import type { Shell } from '../../src/app/ui/shell';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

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
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let nextId = 0;
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++nextId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save(): Promise<{ data: Uint8Array }> {
      return { data: new Uint8Array([48, 10]) };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

/** 한 묶음에 읽혀도 되는 기록 줄 수(commandline.ts LOG_BURST와 같은 값) */
const BURST = 10;
/** 끌기 동안 한 알림 칸이 1초 안에 바뀌어도 되는 수 */
const PER_SECOND = 2;

// ---------------------------------------------------------------------------
// 알림 칸 바뀜 세기
// ---------------------------------------------------------------------------

const LIVE_ROLES = ['log', 'status', 'alert'];
const LIVE_SEL = '[aria-live],[role=log],[role=status],[role=alert]';
/** 알림 칸 뿌리: 스스로나 위로 가장 가까운 aria-live·알림 역할 */
function rootOf(n: Node | null): Element | null {
  for (let e = n instanceof Element ? n : (n?.parentElement ?? null); e; e = e.parentElement) {
    if (e.hasAttribute('aria-live') || LIVE_ROLES.includes(e.getAttribute('role') ?? '')) return e;
  }
  return null;
}
const isOff = (root: Element): boolean => root.getAttribute('aria-live') === 'off';
const isAlert = (root: Element): boolean => root.getAttribute('role') === 'alert';
/** 화면 낭독기에 없는 마디: 문서 밖·aria-hidden·숨김·보기 모드의 명령행(styles.css #app.view-mode .cmdline display:none) */
function unseen(n: Node): boolean {
  if (!n.isConnected) return true;
  for (let e = n instanceof Element ? n : n.parentElement; e; e = e.parentElement) {
    if (e.getAttribute('aria-hidden') === 'true' || (e instanceof HTMLElement && e.hidden)) return true;
    if (e.classList.contains('cmdline') && e.closest('.view-mode')) return true;
  }
  return false;
}
const words = (n: Node): string => (n.textContent ?? '').replace(/\s+/g, ' ').trim();
/** 칸 이름(첫 class, 없으면 부모 class 뒤 role) */
function label(root: Element): string {
  const c = typeof root.className === 'string' ? root.className.split(' ')[0] : '';
  if (c) return c;
  const p = root.parentElement;
  const pc = p && typeof p.className === 'string' ? p.className.split(' ')[0] : '';
  return `${pc || p?.tagName.toLowerCase() || ''}>${root.getAttribute('role') ?? 'live'}`;
}

interface Batch {
  at: number;
  /** 칸 이름 → 읽힌 글들 */
  said: Map<string, string[]>;
  /** 글이 든 채 붙은(또는 숨김에서 보인) 알림 칸 */
  born: string[];
}
const batches: Batch[] = [];
const observer = new MutationObserver((recs) => {
  const b: Batch = { at: Date.now(), said: new Map(), born: [] };
  const born = new Set<Element>();
  const say = (root: Element, text: string): void => {
    const k = label(root);
    b.said.set(k, [...(b.said.get(k) ?? []), text]);
  };
  const inBorn = (root: Element): boolean => [...born].some((x) => x === root || x.contains(root));
  for (const r of recs) {
    if (r.type === 'childList') {
      for (const n of Array.from(r.addedNodes)) {
        if (unseen(n) || !words(n)) continue;
        if (n instanceof Element) {
          for (const lr of [n, ...Array.from(n.querySelectorAll(LIVE_SEL))]) {
            if (rootOf(lr) !== lr || isOff(lr) || isAlert(lr) || inBorn(lr) || unseen(lr) || !words(lr)) continue;
            born.add(lr);
            b.born.push(`${label(lr)}「${words(lr).slice(0, 40)}」`);
          }
        }
        // 글이 든 채 붙은 칸 안의 마디는 읽히지 않는다 — 다만 알림(role=alert)은 붙을 때 읽힌다
        const root = rootOf(n);
        if (!root || isOff(root) || (!isAlert(root) && inBorn(root))) continue;
        say(root, words(n));
      }
    } else if (r.type === 'characterData') {
      const root = rootOf(r.target);
      if (root && !isOff(root) && !inBorn(root) && !unseen(r.target) && words(r.target)) say(root, words(r.target));
    } else if (r.type === 'attributes' && r.attributeName === 'hidden') {
      const t = r.target as HTMLElement;
      // 숨김에서 보임으로 바뀐 것만
      if (t.hidden || r.oldValue === null || unseen(t) || !words(t)) continue;
      if (rootOf(t) === t && !isOff(t)) {
        if (isAlert(t)) say(t, words(t));
        else if (!inBorn(t)) {
          born.add(t);
          b.born.push(`${label(t)}(숨김 → 보임)「${words(t).slice(0, 40)}」`);
        }
        continue;
      }
      const root = rootOf(t.parentElement);
      if (root && !isOff(root) && !inBorn(root)) say(root, words(t));
    }
  }
  if (b.said.size || b.born.length) batches.push(b);
});

const mark = (): number => batches.length;
const since = (i: number): Batch[] => batches.slice(i);
/** 칸마다: 1초 창 안 가장 많은 읽힌 묶음 수·한 묶음에 가장 많이 읽힌 줄 수 */
function rates(bs: Batch[]): Map<string, { perSec: number; most: number }> {
  const out = new Map<string, { perSec: number; most: number }>();
  const ats = new Map<string, number[]>();
  for (const b of bs)
    for (const [k, texts] of b.said) {
      const o = out.get(k) ?? { perSec: 0, most: 0 };
      o.most = Math.max(o.most, texts.length);
      out.set(k, o);
      ats.set(k, [...(ats.get(k) ?? []), b.at]);
    }
  for (const [k, list] of ats) {
    let best = 0;
    for (let i = 0; i < list.length; i++) best = Math.max(best, list.filter((t) => t >= list[i]! && t < list[i]! + 1000).length);
    out.get(k)!.perSec = best;
  }
  return out;
}
/** 이 묶음들에서 needle이 든 글을 읽은 칸 */
const regionsSaying = (bs: Batch[], needle: string): string[] => [...new Set(bs.flatMap((b) => [...b.said].filter(([, t]) => t.some((x) => x.includes(needle))).map(([k]) => k)))];
const bornIn = (bs: Batch[]): string[] => bs.flatMap((b) => b.born);
/** 시험 기록(LIVE399_STATS=1이면 파일 끝에 한 줄 — 판정표의 흉내 셈) */
const stats: Record<string, unknown> = {};

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

const frames = new Map<number, FrameRequestCallback>();
let frameSeq = 0;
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
/** 진짜 단조 시계(가짜 시계를 걸기 전에 쥔다 — 마감 기다림용) */
const realNow = performance.now.bind(performance);
/** 조건을 마감 안에서 기다린다(공용 규칙 13번 — Date·performance는 가짜라 마감은 진짜 시계) */
async function until(cond: () => boolean, ms = 2000): Promise<boolean> {
  const end = realNow() + ms;
  while (!cond()) {
    if (realNow() > end) return false;
    await new Promise((r) => setTimeout(r, 10));
  }
  return true;
}
/** 가짜 시계(Date·performance — beforeAll부터 파일 끝까지, 시계 함수는 진짜)를 ms 앞으로. 사람의 다음 조작은 1초 넘게 뒤라 기록 줄 창(LOG_BURST)이 새로 열린다 */
function tick(ms: number): void {
  vi.advanceTimersByTime(ms);
}
/** 포인터 사건(jsdom에 PointerEvent가 없어 MouseEvent에 pointerId·pointerType을 붙인다 — hiddentab394 꼴) */
function pev(type: string, x: number, y: number): PointerEvent {
  const ev = new MouseEvent(type, { clientX: x, clientY: y, button: 0, buttons: 1, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pointerId', { value: 1 });
  Object.defineProperty(ev, 'pointerType', { value: 'mouse' });
  return ev as PointerEvent;
}

/** 잡히지 않은 거절·창 오류 */
const unhandled: string[] = [];
const onRejection = (r: unknown): void => void unhandled.push(`unhandledRejection ${r instanceof Error ? `${r.name}: ${r.message}` : String(r)}`);
const onError = (e: ErrorEvent): void => void unhandled.push(`error ${e.message}`);

let app: App;
/** 앱 시작 바로 뒤 알림 상자 칸: 없음·빈 채·글이 듦 */
let wrapAtStart = '';
let handles: string[] = [];
const shell = (): Shell => app.ui as unknown as Shell;
const events = (): Record<string, (...a: unknown[]) => void> => (app.view as unknown as { events: Record<string, (...a: unknown[]) => void> }).events;
const priv = (): { press: { kind: string } | null } => app as unknown as { press: { kind: string } | null };
const hist = (): HTMLElement => document.querySelector<HTMLElement>('.cmd-history')!;
const cardShown = (): boolean => !!document.querySelector('.mview-card:not([hidden])');
/** 명령행에 치고 Enter */
function typeLine(text: string): void {
  app.cmd.input.value = text;
  app.cmd.submitCurrent();
}
async function tidy(): Promise<void> {
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
  app.cancel(true);
  if (app.viewOnly) shell().mobile.setMode('edit');
  await quiet();
}

/** 선 n개짜리 DXF(긴 출력 — 핸들은 겹치지 않게 F000부터) */
function linesDxf(n: number): ArrayBuffer {
  const ents: string[] = [];
  for (let i = 0; i < n; i++) ents.push('0', 'LINE', '5', (0xf000 + i).toString(16).toUpperCase(), '8', '0', '10', String(i * 10), '20', '0', '30', '0', '11', String(i * 10), '21', '5', '31', '0');
  const text = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1018', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...ents, '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  const u = new TextEncoder().encode(text);
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
}

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/util2-select')]);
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
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  const wrap = document.querySelector('.toast-wrap');
  wrapAtStart = !wrap ? '없음' : words(wrap) ? `글이 듦「${words(wrap)}」` : '빈 채';
  await quiet();
  const st = await app.openFile('live-lines.dxf', linesDxf(300), 'sample');
  expect(st, '선 300개 도면 열기').toBeTruthy();
  handles = st!.doc.blocks.get(st!.space)!.entities.map((e) => e.handle);
  expect(handles.length, '선 300개').toBe(300);
  await quiet();
  // 시각은 가짜(Date·performance — 앱의 setTimeout·rAF는 그대로): 시험이 사람의 조작 사이를 tick으로 띄운다
  vi.useFakeTimers({ toFake: ['Date', 'performance'] });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'], attributeOldValue: true });
});

afterAll(async () => {
  vi.useRealTimers();
  observer.disconnect();
  if (app) {
    await tidy();
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  document.body.replaceChildren();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  // 전역 가짜·창 크기를 되돌린다(공용 규칙 19번 — 앱 시계는 setupFiles가)
  for (const u of undo.splice(0).reverse()) u();
  if (process.env.LIVE399_STATS) console.info(`LIVE399 ${JSON.stringify(stats)}`);
});

describe('399차 화면 낭독기 알림 홍수·누락', () => {
  it('가) 끌기(포인터 사건 60번)·긴 출력(LIST 200개·DBLIST 300개)에 알림 칸이 1초에 두 번 넘게 바뀌거나 한 번에 10줄 넘게 읽히지 않는다 — 기록은 그대로', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    await tidy();
    try {
      const drag = async (name: string, run: () => void | Promise<void>): Promise<void> => {
        const i = mark();
        await run();
        await quiet();
        const r = rates(since(i));
        stats[name] = Object.fromEntries(r);
        for (const [k, o] of r) {
          if (o.perSec > PER_SECOND) fails.push(`${name}: ${k}이(가) 1초에 ${o.perSec}번 바뀜(${PER_SECOND} 안이어야)`);
          if (o.most > BURST) fails.push(`${name}: ${k}이(가) 한 번에 ${o.most}줄 읽힘(${BURST} 안이어야)`);
        }
      };
      const moves = (f: (k: number) => void): void => {
        for (let k = 1; k <= 60; k++) {
          tick(16);
          f(k);
        }
      };
      // 편집 화면 — 빈 곳에서 누른 채 끌기(창·올가미 고르기: 물음이 끌기마다 바뀌지만 물음은 알림 칸 밖)
      const ev = pev('pointerdown', 0, 0);
      await drag('창 고르기 끌기', () => {
        events().down!({ x: -5000, y: -5000 }, { x: -5000, y: -5000 }, ev);
        moves((k) => events().drag!({ x: -5000, y: -5000 }, { x: -5000 + k * 10, y: -5000 + k * 7 }, false, ev));
      });
      tick(16);
      events().drag!({ x: -5000, y: -5000 }, { x: -4400, y: -4580 }, true, ev);
      await quiet();
      // 그립 끌기(선 하나의 첫 그립). 가짜 장면에는 고르개가 없어 앱이 그립 목록을 만들지 않는다 — 편집 커널의 그립을 그대로 넣는다
      app.setSelection([handles[0]!]);
      await quiet();
      const line0 = app.active!.doc.entityIndex.get(handles[0]!)!;
      const grips = gripPoints(line0, app.active!.doc).map((g) => ({ handle: handles[0]!, id: g.id, point: g.point }));
      (app as unknown as { gripList: typeof grips }).gripList = grips;
      const g0 = grips[0]?.point ?? { x: 0, y: 0 };
      tick(2000);
      await drag('그립 끌기', () => {
        events().down!({ x: g0.x, y: g0.y }, { x: g0.x, y: g0.y }, ev);
        if (priv().press?.kind !== 'grip') fails.push(`그립을 눌러도 그립 누름이 아님(${priv().press?.kind ?? '없음'} — 시험 전제)`);
        moves((k) => events().drag!({ x: 0, y: 0 }, { x: k * 3, y: k * 2 }, false, ev));
      });
      tick(16);
      events().drag!({ x: 0, y: 0 }, { x: 180, y: 120 }, true, ev);
      await quiet();
      app.cancel(true);
      app.clearSelection();
      await quiet();
      // 화면 이동·확대(카메라가 바뀔 때마다 viewChanged)
      tick(2000);
      await drag('화면 이동·확대', () => moves(() => events().viewChanged!()));
      // 선 고무줄: 첫 점 뒤 커서를 60번 움직인다
      tick(2000);
      void app.run('LINE');
      await quiet();
      typeLine('0,0');
      await quiet();
      tick(2000);
      await drag('선 고무줄', () => moves((k) => events().move!({ x: k * 5, y: k * 3 }, { x: k * 5, y: k * 3 }, pev('pointermove', k * 5, k * 3))));
      app.cmd.escape();
      await quiet();
      // 휴대폰 보기 모드 — 재기(DIST) 중 커서·화면 이동, 정보 카드를 띄운 채 화면 이동
      shell().mobile.setMode('view');
      await quiet();
      tick(2000);
      void app.run('DIST');
      await quiet();
      if (!cardShown()) fails.push('보기 모드 DIST에 카드가 뜨지 않음(시험 전제)');
      tick(2000);
      await drag('보기 모드 재기 커서', () => moves((k) => events().move!({ x: k * 5, y: k * 3 }, { x: k * 5, y: k * 3 }, pev('pointermove', k * 5, k * 3))));
      tick(2000);
      await drag('보기 모드 재기 중 화면 이동', () => moves(() => events().viewChanged!()));
      app.cmd.escape();
      await quiet();
      app.setSelection([handles[1]!]);
      await quiet();
      tick(2000);
      await drag('보기 모드 정보 카드 화면 이동', () => moves(() => events().viewChanged!()));
      app.clearSelection();
      shell().mobile.setMode('edit');
      await quiet();

      // 긴 출력: 고른 300개 가운데 200개를 LIST, 300개 DBLIST(시계는 멈춤 — 한 묶음)
      const longRun = async (name: string, cmd: string, last: RegExp): Promise<void> => {
        tick(5000);
        const i = mark();
        await app.run(cmd);
        await quiet();
        const bs = since(i);
        const r = rates(bs).get('cmd-history');
        stats[name] = { ...r, lines: hist().childElementCount, off: hist().querySelectorAll('[aria-live="off"]').length };
        if (!r) fails.push(`${name}: 기록 칸이 읽히지 않음(시험 전제)`);
        else if (r.most > BURST) fails.push(`${name}: 기록 칸이 한 번에 ${r.most}줄 읽힘(${BURST} 안이어야 — 넘는 줄은 기록에만)`);
        // 기록은 그대로: 400줄(앞 것부터 빠짐 — 전과 같음), 마지막 줄은 그 명령의 끝 줄, 읽히지 않는 줄도 글은 그대로
        if (hist().childElementCount !== 400) fails.push(`${name}: 기록 줄 ${hist().childElementCount}(400 — 기록을 줄이면 안 됨)`);
        const lastLine = hist().lastElementChild?.textContent ?? '';
        if (!last.test(lastLine)) fails.push(`${name}: 기록 끝 줄 「${lastLine.slice(0, 40)}」(${last}이어야)`);
        if (!app.cmd.historyText().includes(lastLine)) fails.push(`${name}: 기록 복사에 끝 줄이 없음`);
        // 끝 줄(요약)은 읽힌다
        const heard = bs.flatMap((b) => b.said.get('cmd-history') ?? []);
        if (!heard.some((t) => last.test(t))) fails.push(`${name}: 끝 줄(요약 ${last})이 읽히지 않음(읽힌 것 ${heard.length}줄)`);
      };
      app.setSelection(handles);
      await quiet();
      await longRun('LIST 200개', 'LIST', /^길이 합계\(200개\)/);
      app.clearSelection();
      await quiet();
      await longRun('DBLIST 300개', 'DBLIST', /^객체 300개\.$/);
      // 잠시 뒤 보통 명령은 줄마다 읽힌다(창이 다시 열림)
      tick(5000);
      const i = mark();
      void app.run('ID');
      await quiet();
      typeLine('10,20');
      await quiet();
      const idSaid = since(i).flatMap((b) => b.said.get('cmd-history') ?? []);
      stats['잠시 뒤 ID'] = idSaid.length;
      if (!idSaid.some((t) => /^명령: ID/.test(t))) fails.push(`잠시 뒤 ID: 「명령: ID」 줄이 읽히지 않음(${idSaid.join(' / ')})`);
      if (!idSaid.some((t) => /X = .*Y = /.test(t))) fails.push(`잠시 뒤 ID: 결과 줄이 읽히지 않음(${idSaid.join(' / ')})`);
    } finally {
      await tidy();
    }
    fails.push(...unhandled);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('나) 같은 글을 다시 알릴 때 둘째도 읽힌다 — 같은 없는 명령 두 번·같은 오류·안내 알림 두 번·같은 입력 오류 두 번·휴대폰 카드 같은 결과 두 번', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    await tidy();
    /** 두 번 해서 둘째 차례에 needle을 읽은 칸 */
    const twice = async (name: string, needle: string, once: () => void | Promise<void>): Promise<void> => {
      const heard: string[][] = [];
      for (let n = 0; n < 2; n++) {
        tick(2000);
        const i = mark();
        await once();
        await quiet();
        heard.push(regionsSaying(since(i), needle));
      }
      stats[`나 ${name}`] = heard;
      if (!heard[0]!.length) fails.push(`${name}: 첫 번째도 읽히지 않음(시험 전제)`);
      else if (!heard[1]!.length) fails.push(`${name}: 둘째(같은 글)가 읽히지 않음 — 첫째는 ${heard[0]!.join('·')}`);
    };
    await twice('같은 없는 명령', 'ZZQ399', () => typeLine('ZZQ399'));
    await twice('같은 오류 알림', '399 같은 오류 알림', () => void toast('399 같은 오류 알림', 'error', 0));
    await twice('같은 안내 알림', '399 같은 안내 알림', () => void toast('399 같은 안내 알림', 'info', 0));
    for (const t of Array.from(document.querySelectorAll('.toast'))) t.remove();
    // 입력 오류(form validate) — 확인을 두 번
    const p = form('399 입력', [{ key: 'a', label: '값', type: 'text', value: '1' }], { validate: () => '399 같은 입력 오류' });
    if (!(await until(() => !!document.querySelector('.dialog .form-error')))) fails.push('입력 상자가 뜨지 않음(시험 전제)');
    const ok = Array.from(document.querySelectorAll<HTMLButtonElement>('.dialog button')).find((b) => b.textContent === '확인');
    if (!ok) fails.push('확인 단추가 없음(시험 전제)');
    else await twice('같은 입력 오류', '399 같은 입력 오류', () => ok.click());
    Array.from(document.querySelectorAll<HTMLButtonElement>('.dialog button')).find((b) => b.textContent === '취소')?.click();
    await quiet();
    if ((await Promise.race([p, new Promise((r) => setTimeout(() => r('timeout'), 500))])) !== null) fails.push('입력 상자 취소가 null로 풀리지 않음(시험 전제)');
    // 휴대폰 보기 카드 — 같은 점 ID 두 번(결과 카드 글이 같다)
    shell().mobile.setMode('view');
    await quiet();
    await twice('휴대폰 카드 같은 결과', 'X = ', async () => {
      void app.run('ID');
      await quiet();
      typeLine('10,20');
    });
    await tidy();
    fails.push(...unhandled);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('다) role=alert는 오류에만(정적 글 — 칸 표 밖 새 자리면 실패)·aria-live="assertive" 없음', () => {
    const ROOT = process.cwd();
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        const p = join(d, n);
        return statSync(p).isDirectory() ? walk(p) : n.endsWith('.ts') ? [p] : [];
      });
    const SRC = new Map(walk(join(ROOT, 'src/app')).map((p) => [relative(ROOT, p).split('\\').join('/'), readFileSync(p, 'utf8')]));
    const count = (re: RegExp): Record<string, number> => {
      const out: Record<string, number> = {};
      for (const [f, t] of [...SRC].sort(([a], [b]) => a.localeCompare(b))) {
        const n = [...t.matchAll(re)].length;
        if (n) out[f] = n;
      }
      return out;
    };
    // 판정(docs/CHANGELOG.md 399차 표): 모두 입력 오류·거절·실패 글
    const ALERT: Record<string, [number, string]> = {
      'src/app/arctext.ts': [1, '호 문자 값 오류'],
      'src/app/compareset-ui.ts': [1, '여러 도면 비교의 ZIP을 읽지 못함·칸 밖에 놓음·PDF를 저장하지 못함(791차)'],
      'src/app/sendset-ui.ts': [2, '보낼 묶음의 ZIP을 읽지 못함·저장하지 못함, 새 이름이 겹쳐 만들 수 없음(795차)'],
      'src/app/modelsheets-ui.ts': [1, '모형에 든 도면을 찾지 못함 · 내거나 저장하지 못함(797차)'],
      'src/app/basis-ui.ts': [1, '근거를 도면에 넣거나 PDF로 내지 못함(798차)'],
      'src/app/qtyset-ui.ts': [1, '여러 도면 수량의 ZIP을 읽지 못함·배율이 수가 아님(794차)'],
      'src/app/checkset-ui.ts': [1, '여러 도면 점검의 ZIP이나 표준 도면을 읽지 못함·PDF를 저장하지 못함(793차)'],
      'src/app/layoutset-ui.ts': [1, '배치를 만들지 못함 · 틀을 넣거나 남기지 못함(801차)'],
      'src/app/wordset-ui.ts': [1, '두 말 도면의 ZIP이나 옮긴 표를 읽지 못함·용어집을 남기지 못함·저장하지 못함(800차)'],
      'src/app/titleset-ui.ts': [1, '표제란 고치기의 ZIP이나 CSV를 읽지 못함·숫자가 없는 첫 번호·저장하지 못함(792차)'],
      'src/app/reviseset-ui.ts': [1, '개정 표시에서 저장하지 못함(806차)'],
      'src/app/batch-ui.ts': [1, '여러 도면 바꾸기의 ZIP을 읽지 못함·저장하지 못함(790차)'],
      'src/app/constraints.ts': [1, '매개변수 식 오류'],
      'src/app/copytolayer.ts': [1, '도면층 이름 오류'],
      'src/app/dimstyle.ts': [1, '치수 스타일 수 칸 오류'],
      'src/app/fieldcmds.ts': [1, '필드 고르기 오류'],
      'src/app/filecmds-layout.ts': [1, '배치 값 오류'],
      'src/app/layerfilter-ui.ts': [2, '필터 이름·식 오류'],
      'src/app/mgr-ui.ts': [1, '관리자 상자 거절'],
      'src/app/mlinecmds.ts': [1, '여러 줄 스타일 값 오류'],
      'src/app/refedit-ui.ts': [1, '편집할 수 없는 참조'],
      'src/app/roomfin-ui.ts': [1, '방 면적표의 높이 값 오류(787차)'],
      'src/app/roomset.ts': [1, '방 면적표의 막을 틈 값 오류(778차)'],
      'src/app/tablecmds.ts': [1, '표 스타일 값 오류'],
      'src/app/textedit/styledlg.ts': [1, '문자 스타일 값·거절'],
      'src/app/ui/dom.ts': [1, '입력 상자 확인 오류(form)'],
      'src/app/ui/shell.ts': [1, '시작 화면 열기 실패'],
    };
    const SET_ALERT: Record<string, string> = { 'src/app/startup.ts': '앱을 불러오지 못함', 'src/app/ui/shell.ts': '시작 화면 열기 실패(기록이 읽히면 role 없이 — 399차)' };
    const TOAST_ERROR: Record<string, string> = { 'src/app/app.ts': '열기·받기 실패', 'src/app/autosave.ts': '자동 저장 실패', 'src/app/sharehtml.ts': '공유용 HTML을 만들지 못함(앱 메뉴에서 부르는 일 — 명령행 기록 없음)', 'src/app/ui/mobileview.ts': '보기 모드 명령 밖 오류 줄' };
    const fails: string[] = [];
    const alerts = count(/\brole: 'alert'/g);
    for (const [f, n] of Object.entries(alerts)) if (ALERT[f]?.[0] !== n) fails.push(`${f}: role 'alert' ${n}자리 — 표(${ALERT[f]?.[0] ?? 0}) 밖(오류인지 보고 표에)`);
    for (const f of Object.keys(ALERT)) if (!alerts[f]) fails.push(`${f}: 표의 role 'alert'가 없어짐(표를 고친다)`);
    for (const f of Object.keys(count(/setAttribute\('role', 'alert'\)/g))) if (!SET_ALERT[f]) fails.push(`${f}: setAttribute role alert — 표 밖`);
    for (const f of Object.keys(count(/(?<!function )\btoast\([^;\n]*'error'/g))) if (!TOAST_ERROR[f]) fails.push(`${f}: 오류 알림(toast 'error') — 표 밖`);
    // 알림 줄의 오류 알림만 role=alert(정보·경고는 칸의 polite)
    if (count(/\brole: kind === 'error'/g)['src/app/ui/dom.ts'] !== 1) fails.push('ui/dom.ts toast의 role이 오류만이 아님');
    const assertive = count(/assertive/g);
    if (Object.keys(assertive).length) fails.push(`aria-live assertive: ${Object.keys(assertive).join('·')}(진행·정보를 끊어 읽음 — 오류만 role=alert)`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('마) 알림 칸은 빈 채 미리 붙어 있다 — 알림 상자 칸(첫 알림)·휴대폰 카드(숨김 → 보임)·도면층 수(팔레트 다시 그리기)', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    await tidy();
    if (wrapAtStart !== '빈 채') fails.push(`앱 시작 뒤 알림 상자 칸 ${wrapAtStart}(빈 채 붙어 있어야 — 첫 알림 때 칸을 만들면 글이 든 채 붙어 첫 알림이 읽히지 않는다)`);
    // 휴대폰 카드: 숨은 채에서 재기 물음이 뜬다
    shell().mobile.setMode('view');
    await quiet();
    // 안내(찾지 못한 참조)·지난 결과 카드를 차례로 닫는다
    for (let k = 0; k < 4 && cardShown(); k++) {
      document.querySelector<HTMLButtonElement>('.mview-card:not([hidden]) .mv-close')?.click();
      await quiet();
    }
    if (cardShown()) fails.push('카드를 닫아도 보임(시험 전제)');
    tick(2000);
    let i = mark();
    void app.run('ID');
    await quiet();
    const cardBorn = bornIn(since(i));
    const cardSaid = since(i).flatMap((b) => [...b.said].filter(([k]) => k !== 'cmd-history').flatMap(([, t]) => t));
    stats['마 카드'] = { born: cardBorn, said: cardSaid.length };
    if (cardBorn.length) fails.push(`휴대폰 카드가 글과 함께 보임: ${cardBorn.join(' · ')}`);
    if (!cardSaid.some((t) => t.includes('점 지정'))) fails.push('휴대폰 카드의 재기 물음이 읽히지 않음');
    app.cmd.escape();
    await tidy();
    // 도면층 팔레트: 찾기 칸 글자마다 다시 그린다 — 「…개 도면층 중 …개 표시」
    shell().openPalette('layers');
    await quiet();
    const search = document.querySelector<HTMLInputElement>('.palette .search');
    if (!search) fails.push('도면층 찾기 칸이 없음(시험 전제)');
    else {
      i = mark();
      search.value = 'Q';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await quiet();
      const born = bornIn(since(i));
      const said = since(i).flatMap((b) => [...b.said].flatMap(([, t]) => t)).filter((t) => t.includes('표시'));
      stats['마 도면층 찾기'] = { born, said };
      if (born.length) fails.push(`도면층 찾기 한 글자: ${born.join(' · ')}`);
      if (!said.length) fails.push('도면층 찾기 한 글자: 찾은 수가 읽히지 않음');
      // 수가 그대로인 다시 그리기(고른 것 바뀜 등)는 다시 읽지 않는다
      i = mark();
      shell().refreshPalette();
      await quiet();
      const again = since(i);
      stats['마 도면층 다시 그리기'] = { born: bornIn(again), said: again.flatMap((b) => [...b.said].flatMap(([, t]) => t)) };
      if (bornIn(again).length) fails.push(`도면층 팔레트 다시 그리기: ${bornIn(again).join(' · ')}`);
      if (again.some((b) => [...b.said].some(([, t]) => t.some((x) => x.includes('표시'))))) fails.push('도면층 팔레트 다시 그리기: 같은 수를 다시 읽음');
      search.value = '';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await quiet();
    }
    shell().palette.close();
    await quiet();
    // 이 파일에서 지금까지 글이 든 채 붙은 칸 모두(가·나의 휴대폰 카드·첫 알림 포함)
    const all = bornIn(batches);
    stats['마 모두'] = all;
    if (all.length) fails.push(`이 파일에서 글이 든 채 붙은 칸 ${all.length}: ${[...new Set(all)].slice(0, 6).join(' · ')}`);
    fails.push(...unhandled);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('라) 같은 소식을 두 알림 칸이 읽지 않는다 — 기록 줄 뒤 알림·보기 모드 명령 밖 오류·시작 화면 열기 실패 안내 상자', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    await tidy();
    const once = (name: string, bs: Batch[], needle: string): void => {
      const rs = regionsSaying(bs, needle);
      stats[`라 ${name}`] = rs;
      if (!rs.length) fails.push(`${name}: 아무 칸도 읽지 않음`);
      else if (rs.length > 1) fails.push(`${name}: 같은 소식을 ${rs.length}칸이 읽음(${rs.join('·')})`);
    };
    // 기록 줄 뒤 같은 틱 알림(356차 — 알림은 화면에만)
    tick(2000);
    let i = mark();
    app.cmd.print('399 같은 소식 줄');
    toast('399 같은 소식 줄', 'info', 0);
    await quiet();
    once('기록 줄 뒤 알림', since(i), '399 같은 소식 줄');
    // 보기 모드 명령 밖 오류 줄(270차 — 기록이 숨어 알림으로)
    shell().mobile.setMode('view');
    await quiet();
    i = mark();
    app.cmd.print('399 보기 모드 오류 줄', 'err');
    await quiet();
    once('보기 모드 명령 밖 오류', since(i), '399 보기 모드 오류 줄');
    shell().mobile.setMode('edit');
    await quiet();
    // 시작 화면(문서 없음)의 열기 실패: 기록 두 줄과 안내 상자
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
    if (document.querySelector('.start')?.hasAttribute('hidden') !== false) fails.push('문서를 닫아도 시작 화면이 아님(시험 전제)');
    const info = openErrorInfo('read');
    tick(2000);
    i = mark();
    app.reportOpenError('broken399.dwg', info);
    await quiet();
    if (!document.querySelector('.start-error:not([hidden])')) fails.push('시작 화면에 열기 실패 안내 상자가 뜨지 않음(시험 전제)');
    once('시작 화면 열기 실패', since(i), info.message);
    fails.push(...unhandled);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});
