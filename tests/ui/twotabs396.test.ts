// @vitest-environment jsdom
/**
 * 396차: 같은 앱 두 탭 견딤 감사(STEP 285·NC 273·SKP 288차와 같은 주제). 표는 docs/CHANGELOG.md 396차 절.
 * 사용자는 같은 앱을 두 탭(또는 홈 화면 앱 창 + 브라우저 탭)에 열어 두고 쓴다 — 같은 도면을 두 탭에서 고치고, 한 탭에서 설정을 바꾸고 다른 탭에서 다른 것을
 * 바꾸며, 새 판 앱이 한 탭에 뜨면 IndexedDB 판을 올리려 한다. 380차(tests/app/multitab380)가 묶음 값 합치기·살아 있는 탭의 자동 저장본을 이미 고쳤고,
 * 여기는 리드 기준 (가)~(마)를 진짜 앱에서 다시 본다.
 * 가) 다른 탭이 바꾼 값(시스템 변수·플롯 스탬프 묶음)은 이 탭이 다른 값을 바꾼 뒤에도 남는다(380차 그대로).
 * 나) 다른 탭이 테마·ANNOAUTOSCALE을 바꾸면(storage 사건) 이 탭 화면·상태 막대 단추가 따라가고, 이 탭에서 한 번 누르면 보이는 것이 바뀐다
 *     (396차가 고침 — 전에는 옛 테마·옛 켜짐을 보인 채 단추가 다른 탭이 쓴 저장소 값을 뒤집어 한 번 누름이 헛돌고 다른 탭 값을 되돌렸다).
 * 다) 두 탭이 같은 도면을 고쳐 자동 저장해도 서로의 자동 저장본을 덮지 않는다(탭마다 열쇠 — 복구 목록에서 때로 가른다).
 * 라) 최근 문서·저장 글꼴·자동 저장의 IndexedDB 연결은 일하는 동안 새 판 탭이 판을 올리려 하면(versionchange) 닫는다 — 새 탭의 열기가 막히지 않는다
 *     (396차가 고침 — 전에는 onversionchange가 없어 일하는 동안 새 탭이 blocked를 받고, 이 앱의 여는 길은 blocked면 곧바로 포기했다).
 * 마) 다른 탭이 더한·지운 최근 문서를 이 탭이 더하기로 덮거나 되살리지 않는다(항목마다 쓰기).
 * 진짜 시작 길(src/editor.ts startEditor — reopen395 꼴), 가짜 화면·글꼴·엔진. IndexedDB는 tests/app/fake-idb를 감싸 연결과 versionchange를 센다.
 * 다른 탭의 쓰기는 localStorage를 직접 바꾸고 `storage` 사건을 보낸다. 파일 끝에 localStorage와 가짜를 모두 되돌린다. 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { listRecovery } from '../../src/app/autosave';
import { DocState } from '../../src/app/docstate';
import { plotStampSettings, setPlotStampOn } from '../../src/app/filecmds-stamp';
import { saveFonts } from '../../src/app/fontstore';
import { RecentStore } from '../../src/app/recent';
import { browserSysvar, setSysvarText } from '../../src/app/sysvars';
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
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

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

// IndexedDB: tests/app/fake-idb를 감싸 저장소마다 열린 연결을 적고, 「새 판 탭」이 판을 올리려 할 때를 흉내 낸다 ---------------------------
type Req = { result?: unknown; error?: unknown; onsuccess?: (() => void) | null; onerror?: (() => void) | null; onupgradeneeded?: ((e: { oldVersion: number }) => void) | null; onblocked?: (() => void) | null };
type Conn = { close(): void; onversionchange?: ((this: Conn, e: unknown) => void) | null; addEventListener?: (type: string, fn: (e: unknown) => void) => void };
/** 새 판 탭의 판 올리기 결과: 그때 열려 있던 연결 수, versionchange를 받고 닫은 수, 새 탭의 열기가 막혔는가(blocked) */
type Upgrade = { open: number; closedOnEvent: number; blocked: boolean };
const base = createFakeIndexedDB();
/** 저장소 이름 → 지금 열린 연결 */
const live = new Map<string, Set<Conn>>();
/** 연결마다 addEventListener('versionchange')로 단 듣개(앱이 그 꼴로 달아도 센다) */
const vcListeners = new WeakMap<Conn, ((e: unknown) => void)[]>();
/** 다음에 그 저장소 연결이 열리면(이 탭이 일을 시작하면) 그 일이 끝나기 전에 새 판 탭이 판 올리기를 시작한다 */
const armed = new Map<string, (r: Upgrade) => void>();

/**
 * 새 판 탭이 `indexedDB.open(name, 2)`를 부른 때(브라우저 꼴): 열린 연결마다 versionchange를 보내고, 그 처리 뒤에도 close()를 부르지 않은 연결이 남으면
 * 새 탭의 여는 요청에 blocked(Chrome은 versionchange에 close()를 부른 연결은 거래가 남아도 막는 것으로 보지 않는다)
 */
function newTabUpgrade(name: string): Upgrade {
  const conns = [...(live.get(name) ?? [])];
  let closedOnEvent = 0;
  for (const c of conns) {
    const ev = { type: 'versionchange', oldVersion: 1, newVersion: 2, target: c };
    c.onversionchange?.call(c, ev);
    for (const fn of vcListeners.get(c) ?? []) fn(ev);
    if (!live.get(name)?.has(c)) closedOnEvent++;
  }
  return { open: conns.length, closedOnEvent, blocked: conns.some((c) => live.get(name)?.has(c)) };
}

const idb = {
  open(name: string, version?: number) {
    const inner = base.indexedDB.open(name, version) as Req;
    const outer: Req = {};
    inner.onupgradeneeded = (e) => {
      outer.result = inner.result;
      outer.onupgradeneeded?.(e);
    };
    inner.onerror = () => {
      outer.error = inner.error;
      outer.onerror?.();
    };
    inner.onsuccess = () => {
      const db = inner.result as Conn;
      let set = live.get(name);
      if (!set) live.set(name, (set = new Set()));
      const book = set;
      const close = db.close.bind(db);
      let closed = false;
      db.close = () => {
        if (closed) return;
        closed = true;
        book.delete(db);
        close();
      };
      db.addEventListener = (type, fn) => {
        if (type === 'versionchange') vcListeners.set(db, [...(vcListeners.get(db) ?? []), fn]);
      };
      book.add(db);
      outer.result = db;
      outer.onsuccess?.();
      // 앱이 성공을 받은 바로 뒤(거래를 만들고 요청이 끝나기 전) — 앱의 거래 요청보다 먼저 울리게 여기서 건다
      const fire = armed.get(name);
      if (fire) {
        armed.delete(name);
        setTimeout(() => fire(newTabUpgrade(name)), 0);
      }
    };
    return outer;
  },
};

/** 다른 탭이 이 브라우저 보관 값을 바꾼 것처럼: 저장소를 바꾸고 이 창에 storage 사건(브라우저는 다른 탭의 쓰기만 이 창에 알린다) */
function otherTab(key: string, value: string | null): void {
  const oldValue = localStorage.getItem(key);
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue: value, storageArea: localStorage, url: location.href }));
}

/** 약속을 마감 안에서 기다린다(넘으면 null) */
function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

let app: App;
/** 시작할 때의 localStorage(파일 끝에 그대로 되돌림) */
let savedStorage: [string, string][] = [];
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

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/util2-select')]);
  savedStorage = Object.keys(localStorage).map((k) => [k, localStorage.getItem(k) ?? '']);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', idb);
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
  app.cancel(true);
  document.querySelectorAll('.dialog-back').forEach((d) => d.remove());
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  armed.clear();
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
  // 이 파일이 쓴 localStorage를 시작 때로(테마는 화면에도 — 다음 파일이 같은 문서를 쓰지 않아도 깨끗하게)
  localStorage.clear();
  for (const [k, v] of savedStorage) localStorage.setItem(k, v);
  delete document.documentElement.dataset.theme;
});

describe('396차 같은 앱 두 탭', () => {
  it('가) 다른 탭이 바꾼 시스템 변수·플롯 스탬프 칸은 이 탭이 다른 값을 바꾼 뒤에도 남는다', async () => {
    const fails: string[] = [];
    // 값마다 열쇠(시스템 변수 — opencad.sysvar.<이름>)
    otherTab('opencad.sysvar.PICKFIRST', '0');
    const err = setSysvarText(app, 'PICKADD', '1');
    if (err) fails.push(`이 탭 SETVAR PICKADD 1 실패: ${err}`);
    if (localStorage.getItem('opencad.sysvar.PICKFIRST') !== '0') fails.push(`이 탭이 PICKADD를 바꾸자 다른 탭이 바꾼 PICKFIRST가 ${localStorage.getItem('opencad.sysvar.PICKFIRST')}로 돌아감`);
    if (browserSysvar('PICKFIRST') !== 0) fails.push(`이 탭이 읽는 PICKFIRST ${browserSysvar('PICKFIRST')} — 다른 탭이 쓴 0이 아님`);
    if (localStorage.getItem('opencad.sysvar.PICKADD') !== '1') fails.push('이 탭이 바꾼 PICKADD 1이 남지 않음');
    // 이 탭 길로 기본값으로 되돌린다(PICKFIRST 0이면 아래 ERASE가 먼저 고른 것을 쓰지 않고 객체 선택을 기다린다 — 앱은 시스템 변수가 바뀔 때 설정 묶음을
    // 다시 읽어 들고 있으므로 저장소만 지우면 PICKADD 때 읽은 0이 남는다)
    for (const [n, v] of [['PICKFIRST', '1'], ['PICKADD', '2']] as const) {
      const e = setSysvarText(app, n, v);
      if (e) fails.push(`되돌리기 SETVAR ${n} ${v} 실패: ${e}`);
    }
    // 묶음(플롯 스탬프 — JSON 하나에 여러 칸): 이 탭이 먼저 읽어 둔 뒤 다른 탭이 사용자 필드를 바꾸고, 이 탭이 「플롯 스탬프 켜기」만 바꾼다
    const mine = plotStampSettings();
    otherTab('opencad.plotstamp', JSON.stringify({ ...mine, custom1: '다른 탭 필드' }));
    setPlotStampOn(!mine.on);
    let stored: { on?: boolean; custom1?: string } = {};
    try {
      stored = JSON.parse(localStorage.getItem('opencad.plotstamp') ?? '{}') as typeof stored;
    } catch {
      fails.push('플롯 스탬프 저장 값이 JSON이 아님');
    }
    if (stored.custom1 !== '다른 탭 필드') fails.push(`이 탭이 스탬프 켜기를 바꾸자 다른 탭이 쓴 사용자 필드가 「${stored.custom1 ?? ''}」로 돌아감`);
    if (stored.on !== !mine.on) fails.push('이 탭이 바꾼 스탬프 켜기가 남지 않음');
    setPlotStampOn(mine.on);
    expect(fails).toEqual([]);
  });

  it('나) 다른 탭이 테마·ANNOAUTOSCALE을 바꾸면 이 탭이 따라가고, 이 탭에서 한 번 누르면 보이는 것이 바뀐다', async () => {
    const fails: string[] = [];
    const shown = () => (document.documentElement.dataset.theme === 'light' ? 1 : 0);
    const themeBtn = document.querySelector<HTMLButtonElement>('.theme-btn');
    if (!themeBtn) fails.push('시험 전제: 제목 막대 테마 단추가 없음');
    const start = shown();
    otherTab('opencad.colortheme', String(1 - start));
    await quiet();
    if (shown() === start) fails.push(`다른 탭이 테마를 ${1 - start ? '밝게' : '어둡게'} 바꿨는데 이 탭 화면은 ${start ? '밝게' : '어둡게'} 그대로(storage 사건을 따라가지 않음)`);
    const label = themeBtn?.getAttribute('aria-label');
    const want = shown() === 1 ? '어두운 테마로 바꾸기' : '밝은 테마로 바꾸기';
    if (label !== want) fails.push(`테마 단추 글 「${label}」이 화면(${shown() ? '밝게' : '어둡게'})과 맞지 않음`);
    const beforeTheme = shown();
    themeBtn?.click();
    await quiet();
    if (shown() === beforeTheme) fails.push(`테마 단추를 한 번 눌렀는데 화면이 ${beforeTheme ? '밝게' : '어둡게'} 그대로 — 단추가 화면이 아니라 다른 탭이 쓴 저장소 값을 뒤집음`);
    if (localStorage.getItem('opencad.colortheme') !== String(shown())) fails.push(`누른 뒤 저장 값 ${localStorage.getItem('opencad.colortheme')}이 화면 테마 ${shown()}와 다름`);

    // ANNOAUTOSCALE(상태 막대 단추 — 도면이 열려 있을 때 보임)
    const st = await app.openFile('twotabs-anno.dxf', sample(), 'local');
    await quiet();
    if (!st) fails.push('시험 전제: 도면을 열지 못함');
    app.ui.refreshStatus();
    const auto = document.querySelector<HTMLButtonElement>('button[aria-label="주석 축척 변경 시 축척 추가"]');
    if (!auto || auto.hidden) fails.push('시험 전제: ANNOAUTOSCALE 단추가 보이지 않음');
    const on = () => !!auto?.classList.contains('on');
    const startOn = on();
    otherTab('opencad.annoautoscale', JSON.stringify(startOn ? -4 : 4));
    await quiet();
    if (on() === startOn) fails.push(`다른 탭이 ANNOAUTOSCALE을 ${startOn ? '껐는데' : '켰는데'} 이 탭 상태 막대 단추는 ${startOn ? '켜짐' : '꺼짐'} 그대로`);
    const beforeOn = on();
    auto?.click();
    await quiet();
    if (on() === beforeOn) fails.push(`ANNOAUTOSCALE 단추를 한 번 눌렀는데 ${beforeOn ? '켜짐' : '꺼짐'} 그대로 — 단추가 다른 탭이 쓴 값을 뒤집음`);
    if (st) await app.close(st, true);
    await quiet();
    expect(fails).toEqual([]);
  });

  it('다) 두 탭이 같은 도면을 고쳐 자동 저장해도 서로의 자동 저장본을 덮지 않는다 — 탭마다 열쇠, 복구 목록에서 때로 가른다', async () => {
    const fails: string[] = [];
    await listRecovery();
    const rows = base.dbs.get('opencad-recovery')?.stores.get('docs')?.rows;
    if (!rows) {
      expect(['시험 전제: 자동 저장 저장소가 없음']).toEqual([]);
      return;
    }
    // 다른 탭(같은 도면을 연 다른 창)이 1분 전에 남긴 자동 저장본
    const otherKey = 'othertab1-1';
    const otherRow = { id: otherKey, name: 'twotabs-same.dxf', format: 'dxf', version: 'AC1032', savedAt: Date.now() - 60_000, size: 2, data: new Uint8Array([1, 2]) };
    rows.set(otherKey, structuredClone(otherRow));
    const st = await app.openFile('twotabs-same.dxf', sample(), 'local');
    await quiet();
    if (!st) fails.push('시험 전제: 도면을 열지 못함');
    else {
      await eraseOne();
      // 탭이 숨을 때의 곧바로 자동 저장(394차) — 같은 이름 도면을 이 탭도 남긴다
      app.onHide?.();
      const mine = () => [...rows.keys()].filter((k) => k !== otherKey && (rows.get(k) as { name?: string }).name === 'twotabs-same.dxf');
      try {
        await vi.waitFor(() => {
          if (!mine().length) throw new Error('아직');
        }, { timeout: 3000, interval: 10 });
      } catch {
        fails.push('이 탭이 고친 도면을 숨김에 자동 저장하지 않음(시험 전제)');
      }
      for (const k of mine()) if (k === otherKey) fails.push(`이 탭 자동 저장 열쇠 ${k}가 다른 탭 열쇠와 같음`);
      const kept = rows.get(otherKey) as typeof otherRow | undefined;
      if (!kept) fails.push('이 탭의 자동 저장이 같은 도면의 다른 탭 자동 저장본을 지움');
      else if (kept.savedAt !== otherRow.savedAt || [...kept.data].join() !== '1,2') fails.push('이 탭의 자동 저장이 같은 도면의 다른 탭 자동 저장본을 덮음');
      const list = (await listRecovery()).filter((e) => e.name === 'twotabs-same.dxf');
      if (list.length !== 2) fails.push(`복구 목록의 같은 이름 도면 ${list.length}개 — 둘이어야 함`);
      else if (list[0]!.savedAt === list[1]!.savedAt) fails.push('복구 목록의 같은 이름 도면 둘을 때로 가를 수 없음');
      await app.close(st, true);
      await quiet();
    }
    rows.delete(otherKey);
    expect(fails).toEqual([]);
  });

  it('라) 최근 문서·저장 글꼴·자동 저장 연결은 일하는 동안 새 판 탭이 판을 올리려 하면 닫는다 — 새 탭의 열기가 막히지 않는다', async () => {
    const fails: string[] = [];
    const cases: [string, string, () => Promise<unknown>][] = [
      ['최근 문서(recent.ts)', 'opencad-2d', () => new RecentStore().list()],
      ['저장 글꼴(fontstore.ts)', 'opencad-fonts', () => saveFonts([{ name: 'twotabs.shx', data: new Uint8Array([1, 2, 3]) }])],
      ['자동 저장(autosave.ts)', 'opencad-recovery', () => listRecovery()],
    ];
    for (const [what, name, work] of cases) {
      const got = new Promise<Upgrade>((res) => armed.set(name, res));
      await within(work(), 3000);
      const r = await within(got, 3000);
      armed.delete(name);
      if (!r) {
        fails.push(`${what}: 일하는 동안 연결이 열리지 않음(시험 전제)`);
        continue;
      }
      if (r.open === 0) fails.push(`${what}: 새 판 탭이 열 때 열린 연결이 없음(시험 전제 — 일하는 동안이 아님)`);
      if (r.blocked) fails.push(`${what}: 일하는 동안 새 판 탭이 판을 올리려 하자 versionchange에 연결 ${r.open - r.closedOnEvent}개를 닫지 않아 새 탭의 열기가 막힘(blocked)`);
      await quiet();
      const left = live.get(name)?.size ?? 0;
      if (left) fails.push(`${what}: 일이 끝난 뒤에도 연결 ${left}개가 열려 있음`);
    }
    expect(fails).toEqual([]);
  });

  it('마) 다른 탭이 더한·지운 최근 문서를 이 탭이 더하기로 덮거나 되살리지 않는다', async () => {
    const fails: string[] = [];
    const mine = (app.ui as unknown as { recent?: RecentStore }).recent;
    if (!mine) fails.push('시험 전제: 시작 화면 최근 문서 저장소(Shell.recent)가 없음');
    const here = mine ?? new RecentStore();
    const other = new RecentStore();
    const buf = (n: number) => new Uint8Array(n).buffer;
    await other.add('twotabs-other.dxf', buf(11));
    await here.add('twotabs-mine.dxf', buf(12));
    let ids = (await other.list()).map((e) => e.id);
    if (!ids.includes('twotabs-other.dxf:11')) fails.push('이 탭이 최근 문서를 더하자 다른 탭이 더한 문서가 목록에서 빠짐');
    if (!ids.includes('twotabs-mine.dxf:12')) fails.push('이 탭이 더한 최근 문서가 남지 않음');
    await other.remove('twotabs-other.dxf:11');
    await here.add('twotabs-mine2.dxf', buf(13));
    ids = (await here.list()).map((e) => e.id);
    if (ids.includes('twotabs-other.dxf:11')) fails.push('다른 탭이 지운 최근 문서가 이 탭의 더하기로 되살아남');
    if (!ids.includes('twotabs-mine.dxf:12') || !ids.includes('twotabs-mine2.dxf:13')) fails.push(`이 탭이 더한 최근 문서가 모두 남지 않음: ${ids.join(', ')}`);
    for (const id of ['twotabs-mine.dxf:12', 'twotabs-mine2.dxf:13']) await here.remove(id);
    expect(fails).toEqual([]);
  });
});
