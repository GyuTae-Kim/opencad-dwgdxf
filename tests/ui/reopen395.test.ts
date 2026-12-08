// @vitest-environment jsdom
/**
 * 395차: 도면을 거듭 열고 닫을 때 새는 것 견딤 감사(STEP 284·SKP 287차와 같은 주제). 표는 docs/CHANGELOG.md 395차 절.
 * 사용자는 한 탭에서 도면을 여러 개 열고 닫기를 거듭한다(도면 탭·최근 문서·끌어 놓기·참조 비교). 도면마다 거는 것을 닫을 때 거두지 않으면 열고 닫을 때마다
 * 메모리(특히 엔진 워커 힙)·사건 처리가 쌓인다. 374차(tests/app/closeleak374)는 닫은 도면 하나가 App에서 닿는가를 걸음으로 보았고, 여기는 열고 닫기를 되풀이하며
 * 「한 번에 느는 수」를 센다.
 * 가) 작은 DXF 도면을 다섯 번 열고 닫는 동안(한 번에: 도면 A를 열어 고치고, B를 열고, A로 돌아와, 엔진이 거절하는 열기 실패 하나, B 닫기, 고친 A를
 *     CLOSEALL이 물으면 「저장 안 함」) 첫 번 뒤부터 느는 수가 모두 0이다 — 엔진 워커 문서(열기마다 closeDoc), 창·문서 듣개(사건 종류마다 — `{ once }`·
 *     `{ signal }`도 셈), 관찰 중인 MutationObserver·ResizeObserver, object URL, setInterval, 기다리는 rAF. 화면(CadView)은 앱에 하나이고
 *     소스에 `new CadView(`·`new GLRenderer(`·`getContext('webgl2'`가 하나씩이다(도면마다 WebGL 문맥을 만들지 않음 — 브라우저 문맥 한도와 상관없음).
 * 나) 닫은 도면의 깊이 확대 장면(view.detail — GPU 버퍼와 표시 목록)을 닫을 때 놓는다. 열려 있는 다른 도면의 것은 그대로(395차가 고침 — 전에는 다음
 *     화면 바뀜까지, 마지막 도면을 닫으면 그대로 남았고, 워커를 다시 띄운 뒤 같은 번호로 연 새 도면에 그 장면이 그려질 수 있었다).
 * 다) 대화 상자의 일회 관찰자는 단추로 닫아도·밖에서 떼어도 끊긴다. 소스의 일회 관찰자는 모두 body 바로 밑에 붙인 상자의 붙음을 보고 끊는다(번역층 둘은 앱 평생).
 * 라) 내려받기의 object URL은 1초 뒤 거둔다.
 * 마) 닫은 도면의 LAYISO 저장이 워커를 다시 띄운 뒤 같은 문서 번호로 연 다른 도면의 LAYUNISO에 쓰이지 않는다(395차가 고침 — 문서 번호 열쇠 → 도면 열쇠).
 * 진짜 시작 길(src/editor.ts startEditor — hiddentab394 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음). 창·문서의 addEventListener·removeEventListener는
 * vi.spyOn으로 감싸 세고, 관찰자·object URL·setInterval·rAF는 세는 가짜로 바꾼다(파일 끝에 모두 되돌림). 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { download } from '../../src/app/export';
import { ask } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

/** 만든 화면·그리기 틀 수, 엔진이 연·닫은 문서 번호(nextId를 되돌리면 워커를 다시 띄운 뒤처럼 같은 번호가 나온다) */
const ctl = vi.hoisted(() => ({ views: 0, gl: 0, nextId: 0, opened: [] as number[], closed: [] as number[] }));
vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      ctl.gl++;
      const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
      return noop;
    }
  },
}));
vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    constructor(parent: unknown) {
      super(parent);
      ctl.views++;
    }
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  class SampleEngine extends FakeEngine {
    /** 이름이 .bad로 끝나면 엔진이 거절한 것처럼 던진다(문서를 만들지 않음) */
    async open(name: string, data: ArrayBuffer) {
      if (name.endsWith('.bad')) throw new Error('not a drawing');
      const docId = ++ctl.nextId;
      ctl.opened.push(docId);
      return { docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    override closeDoc(...a: unknown[]): void {
      ctl.closed.push(a[0] as number);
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
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 세는 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

/** 소스 자리(파일:줄) — 그것을 만든 곳(어긴 것 글에) */
function site(): string {
  const line = (new Error().stack ?? '').split('\n').find((l) => l.includes('/src/')) ?? '';
  return /src\/[^\s:)]+:\d+/.exec(line)?.[0] ?? '?';
}

type AddFn = (type: string, fn: EventListenerOrEventListenerObject | null, opts?: boolean | AddEventListenerOptions) => void;
type RemoveFn = (type: string, fn: EventListenerOrEventListenerObject | null, opts?: boolean | EventListenerOptions) => void;
/** 살아 있는 창·문서 듣개: 「대상 사건 (포착)」 → 듣개 → 실제로 단 함수(`{ once }`면 울릴 때 장부에서 빼는 감싼 함수) */
const liveL = new Map<string, Map<EventListenerOrEventListenerObject, EventListenerOrEventListenerObject>>();
const spies: { mockRestore(): void }[] = [];
/** 대상의 addEventListener·removeEventListener를 감싸 센다(원래 함수로 그대로 단다) */
function trackListeners(target: EventTarget, name: string): void {
  const add = target.addEventListener as AddFn;
  const remove = target.removeEventListener as RemoveFn;
  const keyOf = (type: string, opts?: boolean | EventListenerOptions) => `${name} ${type}${(typeof opts === 'boolean' ? opts : !!opts?.capture) ? ' (포착)' : ''}`;
  spies.push(
    vi.spyOn(target as { addEventListener: AddFn }, 'addEventListener').mockImplementation((type, fn, opts) => {
      if (!fn) return;
      const o = typeof opts === 'object' ? opts : undefined;
      if (o?.signal?.aborted) return;
      const key = keyOf(type, opts);
      let m = liveL.get(key);
      if (!m) liveL.set(key, (m = new Map()));
      // 같은 사건·듣개·포착을 다시 달면 브라우저는 아무것도 하지 않는다
      if (m.has(fn)) return;
      const book = m;
      const real: EventListenerOrEventListenerObject = o?.once
        ? function (this: unknown, ev: Event) {
            book.delete(fn);
            return typeof fn === 'function' ? fn.call(this, ev) : fn.handleEvent(ev);
          }
        : fn;
      book.set(fn, real);
      o?.signal?.addEventListener('abort', () => book.delete(fn), { once: true });
      add.call(target, type, real, opts);
    }),
    vi.spyOn(target as { removeEventListener: RemoveFn }, 'removeEventListener').mockImplementation((type, fn, opts) => {
      if (!fn) return;
      const m = liveL.get(keyOf(type, opts));
      const real = m?.get(fn) ?? fn;
      m?.delete(fn);
      remove.call(target, type, real, opts);
    }),
  );
}

/** 관찰 중인 MutationObserver → 만든 자리 */
const liveMO = new Map<object, string>();
/** 관찰 중인 ResizeObserver → 만든 자리 */
const liveRO = new Map<object, string>();
/** 거두지 않은 object URL → 만든 자리 */
const liveURL = new Map<string, string>();
/** 살아 있는 setInterval(id → ms) */
const liveI = new Map<unknown, number>();
let urlSeq = 0;

// 그리기 틀(rAF): 모아 두었다가 quiet가 돌린다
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

let app: App;
const sample = () => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
/** 지금 공간에서 아직 있는 객체 하나를 지운다(도면을 고친다 — 진짜 ERASE) */
async function eraseOne(): Promise<void> {
  const st = app.active!;
  const h = st.doc.blocks.get(st.space)?.entities.find((e) => st.doc.entityIndex.has(e.handle))?.handle;
  expect(h, '지울 객체').toBeTruthy();
  st.selection.add(h!);
  await app.run('ERASE');
  await quiet();
}
/** 열린 대화 상자에서 그 글의 단추 */
function dialogButton(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>('.dialog-back button')].find((b) => b.textContent?.trim() === label);
}

/** 지금 셈(종류마다): 창·문서 듣개, 관찰자, object URL, setInterval, rAF, 엔진 워커 문서, 화면·그리기 틀, 열린 도면 */
function snapshot(): Map<string, number> {
  const s = new Map<string, number>();
  const bump = (k: string, n = 1) => {
    if (n) s.set(k, (s.get(k) ?? 0) + n);
  };
  for (const [k, m] of liveL) bump(`듣개 ${k}`, m.size);
  for (const at of liveMO.values()) bump(`MutationObserver ${at}`);
  for (const at of liveRO.values()) bump(`ResizeObserver ${at}`);
  for (const at of liveURL.values()) bump(`object URL ${at}`);
  for (const ms of liveI.values()) bump(`setInterval ${ms}ms`);
  bump('기다리는 rAF', frames.size);
  bump('엔진 워커 문서(열기 − closeDoc)', ctl.opened.filter((id) => !ctl.closed.includes(id)).length);
  bump('화면 CadView', ctl.views);
  bump('그리기 틀 GLRenderer', ctl.gl);
  bump('열린 도면', app.docs.length);
  return s;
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
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  const RealMO = globalThis.MutationObserver;
  class CountedMO {
    private readonly real: MutationObserver;
    private readonly at = site();
    constructor(cb: MutationCallback) {
      this.real = new RealMO((records) => cb(records, this as unknown as MutationObserver));
    }
    observe(target: Node, init?: MutationObserverInit): void {
      liveMO.set(this, this.at);
      this.real.observe(target, init);
    }
    disconnect(): void {
      liveMO.delete(this);
      this.real.disconnect();
    }
    takeRecords(): MutationRecord[] {
      return this.real.takeRecords();
    }
  }
  class CountedRO {
    private readonly at = site();
    private readonly targets = new Set<Element>();
    observe(t: Element): void {
      this.targets.add(t);
      liveRO.set(this, this.at);
    }
    unobserve(t: Element): void {
      this.targets.delete(t);
      if (!this.targets.size) liveRO.delete(this);
    }
    disconnect(): void {
      this.targets.clear();
      liveRO.delete(this);
    }
  }
  const si = globalThis.setInterval;
  const ci = globalThis.clearInterval;
  const setI = (f: () => void, ms?: number) => {
    const id = si(f, ms);
    liveI.set(id, ms ?? 0);
    return id;
  };
  const clearI = (id?: unknown) => {
    liveI.delete(id);
    ci(id as never);
  };
  for (const o of new Set<object>([globalThis, window])) {
    patch(o, 'MutationObserver', CountedMO);
    patch(o, 'ResizeObserver', CountedRO);
    patch(o, 'setInterval', setI);
    patch(o, 'clearInterval', clearI);
  }
  patch(URL, 'createObjectURL', () => {
    const u = `blob:reopen395/${++urlSeq}`;
    liveURL.set(u, site());
    return u;
  });
  patch(URL, 'revokeObjectURL', (u: string) => void liveURL.delete(u));
  trackListeners(window, 'window');
  trackListeners(document, 'document');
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
  vi.useRealTimers();
  app.cancel(true);
  document.querySelectorAll('.dialog-back').forEach((d) => d.remove());
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  // 창·문서 듣개 감싼 것(spyOn)부터 되돌리고, 관찰자·URL·시계·rAF 가짜를 원래 서술자로. 남은 시계는 공용 파일 끝 정리(tests/file-end-timers.ts)가 비운다
  for (const s of spies) s.mockRestore();
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

describe('395차 도면을 거듭 열고 닫기', () => {
  it('가) 작은 DXF 도면을 다섯 번 열고 닫아도(고침·탭 둘·열기 실패·CLOSEALL 물음) 한 번에 느는 것이 없다 — 화면·WebGL 문맥은 앱에 하나', async () => {
    const fails: string[] = [];
    const snaps: Map<string, number>[] = [];
    for (let i = 1; i <= 5; i++) {
      const a = await app.openFile(`reopen-${i}-a.dxf`, sample(), 'local');
      if (!a) {
        fails.push(`${i}번: 도면 A를 열지 못함(시험 전제)`);
        break;
      }
      await quiet();
      await eraseOne();
      const b = await app.openFile(`reopen-${i}-b.dxf`, sample(), 'local');
      await quiet();
      app.activate(a);
      await quiet();
      // 도면을 보는 중 엔진이 거절한 열기(알림)
      if (await app.openFile(`reopen-${i}.bad`, new ArrayBuffer(4), 'local')) fails.push(`${i}번: 거절한 열기가 도면을 냄(시험 전제)`);
      await quiet();
      if (b) await app.close(b, true);
      await quiet();
      // 고친 A는 CLOSEALL이 묻는다 — 「저장 안 함」
      const run = app.run('CLOSEALL');
      await quiet();
      const no = dialogButton('저장 안 함');
      if (no) no.click();
      else {
        fails.push(`${i}번: CLOSEALL이 고친 도면을 묻지 않음(시험 전제)`);
        document.querySelectorAll('.dialog-back').forEach((d) => d.remove());
      }
      await run;
      await quiet();
      for (const d of [...app.docs]) {
        fails.push(`${i}번: 닫은 뒤 남은 도면 ${d.name}`);
        await app.close(d, true);
      }
      const left = ctl.opened.filter((id) => !ctl.closed.includes(id));
      if (left.length) fails.push(`${i}번: 닫은 도면의 엔진 워커 문서 ${left.join(',')}(closeDoc 없음)`);
      snaps.push(snapshot());
    }
    const first = snaps[0] ?? new Map<string, number>();
    const last = snaps[snaps.length - 1] ?? first;
    // 세는 가짜가 앱의 것을 보는지(시험 전제): 앱 평생 창·문서 듣개, 상태 막대 ResizeObserver, 자동 저장 시계, 엔진이 연 문서
    // (한국어 화면은 번역층 관찰자를 걸지 않아 열고 닫은 뒤 관찰자는 0 — 관찰자 셈이 되는지는 다)가 본다)
    const sum = (pre: string) => [...first].filter(([k]) => k.startsWith(pre)).reduce((t, [, v]) => t + v, 0);
    if (sum('듣개 window ') < 5) fails.push(`창 듣개 ${sum('듣개 window ')}(시험 전제 — 앱 평생 듣개를 세지 못함)`);
    if (sum('듣개 document ') < 2) fails.push(`문서 듣개 ${sum('듣개 document ')}(시험 전제)`);
    if (sum('ResizeObserver ') < 1) fails.push(`ResizeObserver ${sum('ResizeObserver ')}(시험 전제 — 상태 막대)`);
    if (sum('setInterval ') < 1) fails.push(`setInterval ${sum('setInterval ')}(시험 전제 — 자동 저장 30초)`);
    if (ctl.opened.length !== snaps.length * 2) fails.push(`엔진이 연 문서 ${ctl.opened.length}(시험 전제 ${snaps.length * 2})`);
    for (const k of new Set([...first.keys(), ...last.keys()])) {
      const d = (last.get(k) ?? 0) - (first.get(k) ?? 0);
      if (d) fails.push(`${k}: 둘째~다섯째 열고 닫기에 ${d > 0 ? '+' : ''}${d}(한 번에 ${d / Math.max(1, snaps.length - 1)})`);
    }
    if (ctl.views !== 1) fails.push(`화면(CadView)을 ${ctl.views}번 만듦(앱에 하나)`);
    // 그리기 틀·WebGL 문맥을 만드는 곳은 화면 하나 안에만(도면마다 만들지 않음)
    const src = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
    const count = (text: string, part: string) => text.split(part).length - 1;
    const appSrc = src('src/app/app.ts');
    const viewSrc = src('src/app/view.ts');
    const glSrc = src('src/render/webgl.ts');
    if (count(appSrc, 'new CadView(') !== 1) fails.push(`app.ts new CadView( ${count(appSrc, 'new CadView(')}(바람 1)`);
    if (count(viewSrc, 'new GLRenderer(') !== 1) fails.push(`view.ts new GLRenderer( ${count(viewSrc, 'new GLRenderer(')}(바람 1)`);
    if (count(glSrc, "getContext('webgl2'") !== 1) fails.push(`webgl.ts getContext('webgl2' ${count(glSrc, "getContext('webgl2'")}(바람 1)`);
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.length}: ${unhandled.map(String).join(' | ')}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')} — 끝 셈 ${[...last].map(([k, v]) => `${k}=${v}`).join(', ')}`).toEqual([]);
  });

  it('나) 닫은 도면의 깊이 확대 장면을 닫을 때 놓는다 — 열려 있는 다른 도면의 것은 그대로', async () => {
    const fails: string[] = [];
    const a = await app.openFile('detail-a.dxf', sample(), 'local');
    const b = await app.openFile('detail-b.dxf', sample(), 'local');
    await quiet();
    expect(a && b, '도면 둘(시험 전제)').toBeTruthy();
    // 깊이 확대 다시 나누기(app.scheduleDetail — 고침마다 벽시계 250 ms 뒤 updateDetail)는 이 파일의 가짜 세계(DocState.addScene 막음 — 기본 장면 없음)에서
    // 울리면 언제나 장면을 놓는다(src/app/app.ts updateDetail 첫 줄). 여기서 보는 것은 닫기 길(app.close)뿐이라, 앞 시험 가)의 고침이 걸어 둔 시계를 거두고
    // 이 시험 동안 새로 걸지 않는다(568차 — 전에는 무거운 부하에서 아래 걸음이 250 ms를 넘으면 그 시계가 단언 앞에서 울려 「놓음」·「dispose 1번」으로 흔들렸다)
    clearTimeout((app as unknown as { detailTimer: number }).detailTimer);
    const hold = vi.spyOn(app, 'scheduleDetail').mockImplementation(() => {});
    type Detail = { docId: number; space: string; gen: number; region: number[]; scale: number; scene: { dispose(): void } };
    const view = app.view as unknown as { detail: Detail | null };
    let disposed = 0;
    // A를 보는 동안 만든 깊이 확대 장면(장면 짓기는 가짜라 직접 둔다 — 앱이 쓰는 칸만)
    const made: Detail = { docId: a!.docId, space: a!.space, gen: a!.gen, region: [-1e9, -1e9, 1e9, 1e9], scale: 1, scene: { dispose: () => void disposed++ } };
    view.detail = made;
    await app.close(b!, true);
    await quiet();
    if (view.detail?.docId !== a!.docId) fails.push('B를 닫자 열려 있는 A의 깊이 확대 장면을 놓음');
    if (disposed) fails.push(`B를 닫자 A의 장면 dispose ${disposed}번`);
    await app.close(a!, true);
    await quiet();
    if (view.detail) fails.push('마지막 도면 A를 닫은 뒤에도 A의 깊이 확대 장면(GPU 버퍼·표시 목록)이 view.detail에 남음');
    if (disposed !== 1) fails.push(`A를 닫은 뒤 장면 dispose ${disposed}번(바람 1)`);
    view.detail = null;
    hold.mockRestore();
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('다) 대화 상자의 일회 관찰자는 단추로 닫아도·밖에서 떼어도 끊긴다 — 소스의 일회 관찰자는 모두 body 바로 밑 상자의 붙음을 본다', async () => {
    const fails: string[] = [];
    const before = liveMO.size;
    const p1 = ask('제목', '글', [{ label: '예', value: 'y', primary: true }]);
    await quiet();
    if (liveMO.size <= before) fails.push('ask 상자가 관찰자를 걸지 않음(시험 전제)');
    dialogButton('예')?.click();
    if ((await p1) !== 'y') fails.push('단추 값이 오지 않음(시험 전제)');
    await quiet();
    if (liveMO.size !== before) fails.push(`단추로 닫은 뒤 남은 관찰자 ${liveMO.size - before}`);
    const p2 = ask('제목', '글', [{ label: '예', value: 'y', primary: true }]);
    await quiet();
    document.querySelector('.dialog-back')?.remove();
    if ((await p2) !== null) fails.push('밖에서 뗀 상자가 null로 끝나지 않음');
    await quiet();
    if (liveMO.size !== before) fails.push(`밖에서 뗀 뒤 남은 관찰자 ${liveMO.size - before}`);
    // 소스: 번역층(i18n.ts — 앱 평생 둘) 밖의 MutationObserver는 모두 body 바로 밑에 붙인 상자(dialog·body.append)의 붙음을 보고 끊는다.
    // 상자를 받는 도우미(express-util whenClosed)는 부르는 곳마다 dialog()의 상자를 넘기는지 본다
    const root = join(process.cwd(), 'src/app');
    let n = 0;
    let helperCalls = 0;
    for (const f of (readdirSync(root, { recursive: true }) as string[]).filter((x) => x.endsWith('.ts')).sort()) {
      if (f === 'i18n.ts') continue;
      const lines = readFileSync(join(root, f), 'utf8').split('\n');
      lines.forEach((l, i) => {
        if (l.includes('whenClosed(') && !l.includes('export function whenClosed(')) {
          helperCalls++;
          if (!lines.slice(Math.max(0, i - 40), i + 1).join('\n').includes('dialog(')) fails.push(`${f}:${i + 1}: whenClosed에 dialog()의 상자가 아닌 것을 넘김`);
        }
        if (!l.includes('new MutationObserver')) return;
        n++;
        const after = lines.slice(i, i + 14).join('\n');
        const before2 = lines.slice(Math.max(0, i - 50), i + 1).join('\n');
        if (!/isConnected|document\.body\.contains\(/.test(after)) fails.push(`${f}:${i + 1}: 끊는 조건이 상자 붙음이 아님`);
        if (!after.includes('observe(document.body, { childList: true })')) fails.push(`${f}:${i + 1}: body 바로 밑 바뀜을 보지 않음`);
        if (!/dialog\(|document\.body\.append\(back\)|export function whenClosed\(/.test(before2)) fails.push(`${f}:${i + 1}: 보는 상자가 dialog()·body.append로 붙인 것이 아님`);
      });
    }
    if (n < 25) fails.push(`일회 관찰자 ${n}곳(시험 전제 — 30쯤)`);
    if (!helperCalls) fails.push('whenClosed 부름 0(시험 전제)');
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('라) 내려받기의 object URL은 1초 뒤 거둔다', () => {
    const fails: string[] = [];
    const before = liveURL.size;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      download(new Blob(['0\n']), 'reopen395.svg');
      if (liveURL.size !== before + 1) fails.push(`내려받기 URL ${liveURL.size - before}(시험 전제 1)`);
      vi.advanceTimersByTime(1000);
      if (liveURL.size !== before) fails.push(`1초 뒤 남은 URL ${liveURL.size - before}`);
      if (document.querySelector('a[download="reopen395.svg"]')) fails.push('내려받기 고리 a가 남음');
    } finally {
      vi.useRealTimers();
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('마) 닫은 도면의 LAYISO 저장이 같은 문서 번호로 연 다른 도면(워커를 다시 띄운 뒤)의 LAYUNISO에 쓰이지 않는다', async () => {
    const fails: string[] = [];
    const printed: string[] = [];
    const watcher = { print: (t: string) => void printed.push(t) };
    app.cmd.watchers.add(watcher);
    try {
      const a = await app.openFile('iso-a.dxf', sample(), 'local');
      await quiet();
      expect(a, '도면 A(시험 전제)').toBeTruthy();
      const h = a!.doc.blocks.get(a!.space)?.entities.find((e) => a!.doc.entityIndex.has(e.handle))?.handle;
      a!.selection.add(h!);
      await app.run('LAYISO');
      await quiet();
      if (!printed.some((t) => t.startsWith('도면층 ') && t.includes('LAYUNISO'))) fails.push('LAYISO가 격리하지 않음(시험 전제)');
      await app.close(a!, true);
      await quiet();
      // 워커를 다시 띄운 뒤처럼 같은 문서 번호
      ctl.nextId = a!.docId - 1;
      const b = await app.openFile('iso-b.dxf', sample(), 'local');
      await quiet();
      if (b?.docId !== a!.docId) fails.push(`같은 번호가 나오지 않음(시험 전제 — ${b?.docId}·${a!.docId})`);
      printed.length = 0;
      await app.run('LAYUNISO');
      await quiet();
      if (!printed.includes('격리한 도면층이 없습니다.')) fails.push(`격리하지 않은 B에서 LAYUNISO가 닫은 A의 저장으로 풂: ${printed.join(' | ')}`);
      if (b?.session?.dirty) fails.push('격리하지 않은 B가 LAYUNISO로 고친 도면이 됨');
      if (b) await app.close(b, true);
      await quiet();
    } finally {
      app.cmd.watchers.delete(watcher);
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});
