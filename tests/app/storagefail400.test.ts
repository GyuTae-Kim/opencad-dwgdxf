// @vitest-environment jsdom
/**
 * 400차: 저장 실패 견딤 감사(STEP 289·NC 277차와 같은 주제 — 369차 저장소 실패 견딤의 새 주기). 표는 docs/CHANGELOG.md 400차 절.
 * 브라우저 저장소는 쓰기가 실패할 수 있다 — 가득 참(QuotaExceededError: 요청 거절, 또는 요청이 된 뒤 거래가 커밋에서 abort), 막힘(SecurityError — 닿기만 해도 던짐).
 * 가) 쓰기가 실패해도 앱이 던지지 않고(unhandledrejection·error 0) 설정·화면은 이 세션에 고른 대로(테마 단추·SAVETIME·SELECTIONCYCLING)
 * 나) 사용자가 「남았다」고 믿을 것을 남기지 못하면 알린다 — 숨김·30초 시계 자동 저장(있는 원문 AUTOSAVE_FAILED), 고친 별칭(「별칭을 저장했습니다」 대신),
 *     넣은 SHX 글꼴·불러온 펜 표(새 원문 NOT_KEPT). 최근 문서 목록은 남기지 못한 도면을 보이지 않는다
 *     (400차가 고침 — 전에는 자동 저장 실패를 다음 차례로 조용히 넘기고, 별칭은 늘 「저장했습니다」, 글꼴·펜 표는 알림 0)
 * 다) 다음 차례(30초 시계의 다음 때·다음 숨김)에 다시 시도하고, 같은 실패를 거듭 알리지 않는다. 다시 되면 조용히(알림 표시는 풀려 다음 실패는 한 번 더)
 * 라) 저장 실패를 핑계로 지우지 않는다(IndexedDB delete·clear, localStorage removeItem·clear 0)
 * 마) 망가진 값(별칭·펜 표·팔레트 폭·테마·SAVETIME·선택 순환·최근 문서 항목·저장 글꼴)을 읽어도 시작하고 기본값으로 돌며, 망가진 값을 지우지 않는다
 * 진짜 시작 길(src/editor.ts startEditor — twotabs396 꼴), 가짜 화면·글꼴·엔진. IndexedDB는 tests/app/fake-idb를 감싸 저장소마다 put을 거절하거나 커밋에서
 * abort하게 하고 열기를 SecurityError로 던지게 한다. Storage.prototype.setItem을 던지게 바꾼다. 30초 시계는 setInterval을 감싸 그 부름을 직접 부르고
 * Date만 가짜로 흘린다. 파일 끝에 바꾼 프로토타입·가짜·가짜 시계·관찰자·localStorage를 되돌린다. 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { ALIAS_KEY, loadAliasStore } from '../../src/app/aliasedit';
import { AUTOSAVE_FAILED, listRecovery, saveTime } from '../../src/app/autosave';
import { addCtb, ctbList } from '../../src/app/ctblib';
import { DocState } from '../../src/app/docstate';
import { NOT_KEPT, prefSet } from '../../src/app/prefstore';
import { colorTheme, setColorTheme } from '../../src/app/theme';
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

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
/** 읽기 접근자로 덮어쓴다(visibilityState·hidden — 끝에 원래대로) */
function patchGet(o: object, name: string, get: () => unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, get });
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

const quota = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError');
const insecure = () => new DOMException('The operation is insecure.', 'SecurityError');

// IndexedDB: tests/app/fake-idb를 감싸 저장소마다 put을 거절(요청 오류 → 거래 abort)하거나 커밋에서 abort(요청은 됐지만 값은 남지 않음 — 브라우저가
// 가득 찬 저장소를 알리는 흔한 꼴)하게 하고, 열기를 SecurityError로 던지게 한다. put 시도·지우는 호출·열린 일을 센다 ---------------------------
type Fail = 'ok' | 'reject' | 'abort';
const base = createFakeIndexedDB();
const failOf = new Map<string, Fail>();
let idbInsecure = false;
/** 저장소 이름 → put 시도 수 */
const puts = new Map<string, number>();
/** 지우는 호출(저장소.방법) — 실패 동안 생기면 (라) 어김 */
const wipes: string[] = [];
let opening = 0;
let inTx = 0;

function wrapDb(name: string, db: Loose): void {
  const tx0 = db.transaction.bind(db);
  db.transaction = (names: string | string[], mode?: string) => {
    const tx: Loose = tx0(names, mode);
    inTx++;
    let failed = false;
    let done = false;
    let complete: (() => void) | null = null;
    // 가짜는 요청이 모두 끝나면 oncomplete를 부른다 — 거절·커밋 abort면 그 대신 거래 오류(QuotaExceededError)와 onabort
    Object.defineProperty(tx, 'oncomplete', {
      configurable: true,
      get: () => () => {
        if (done) return;
        done = true;
        inTx--;
        if (failed) {
          tx.error = quota();
          tx.onabort?.();
        } else complete?.();
      },
      set: (f: (() => void) | null) => void (complete = f),
    });
    const os0 = tx.objectStore;
    tx.objectStore = (s: string) => {
      const os = os0(s);
      return {
        ...os,
        put: (v: unknown, k?: unknown) => {
          puts.set(name, (puts.get(name) ?? 0) + 1);
          const how = failOf.get(name) ?? 'ok';
          if (how === 'ok') return os.put(v, k);
          failed = true;
          const r: Loose = {};
          setTimeout(() => {
            if (how === 'reject') {
              r.error = quota();
              r.onerror?.();
              tx.onerror?.();
            } else {
              r.result = k;
              r.onsuccess?.();
            }
          }, 0);
          return r;
        },
        delete: (k: unknown) => (wipes.push(`${name}.delete`), os.delete(k)),
        clear: () => (wipes.push(`${name}.clear`), os.clear()),
      };
    };
    return tx;
  };
}

const idb = {
  open(name: string, version?: number): Loose {
    if (idbInsecure) throw insecure();
    opening++;
    const req: Loose = base.indexedDB.open(name, version);
    let ok: (() => void) | null = null;
    Object.defineProperty(req, 'onsuccess', {
      configurable: true,
      get: () => () => {
        opening--;
        wrapDb(name, req.result);
        ok?.();
      },
      set: (f: (() => void) | null) => void (ok = f),
    });
    return req;
  },
};

/** 진짜 단조 시계 — 가짜 시계를 걸기 전에 잡아 둔다(나·다·라는 자동 저장 간격을 옮기려고 Date·performance를 함께 가짜로 둔다 — 466차) */
const realNow = performance.now.bind(performance);
/** IndexedDB 일(열기·거래)이 매크로 작업 세 번 잇달아 없을 때까지 — 마감 3초(진짜 시계 realNow) */
async function idle(): Promise<void> {
  const end = realNow() + 3000;
  let calm = 0;
  while (calm < 3 && realNow() < end) {
    await new Promise((r) => setTimeout(r, 0));
    calm = opening === 0 && inTx === 0 ? calm + 1 : 0;
  }
  await quiet();
}

// localStorage: setItem을 가득 참·막힘으로 던지게(읽기는 그대로), 지우기를 센다 ---------------------------------------------------------------
let storeFail: 'ok' | 'quota' | 'insecure' = 'ok';

// 탭 숨김(394차 — 숨으면 바뀐 도면을 곧바로 자동 저장)과 30초 시계 ---------------------------------------------------------------------------
let hiddenNow = false;
function setHidden(h: boolean): void {
  hiddenNow = h;
  document.dispatchEvent(new Event('visibilitychange'));
}
/** 자동 저장 30초 시계의 부름(진짜 시계에 걸지 않고 시험이 부른다) */
let tick30: (() => void) | null = null;

// 알림 상자(새로 붙은 알림의 글)·명령행 기록 -------------------------------------------------------------------------------------------------
const toasts: string[] = [];
const watch = new MutationObserver((recs) => {
  for (const r of recs)
    for (const n of Array.from(r.addedNodes)) if (n instanceof HTMLElement && n.classList.contains('toast')) toasts.push(n.querySelector('.toast-text')?.textContent ?? '');
});
const told = (text: string): number => toasts.filter((t) => t === text).length;
const hist = (): string[] => Array.from(document.querySelectorAll('.cmd-history > div')).map((d) => d.textContent ?? '');

/** 다음 파일 고르기(input type=file의 click)가 돌려줄 파일 */
let nextFiles: unknown[] | null = null;

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
const shell = (): Shell => app.ui as unknown as Shell;
let savedStorage: [string, string][] = [];
const sampleBytes = (): ArrayBuffer => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
/** 고른 파일 꼴(이름·크기·바이트) */
const fileOf = (name: string, data: ArrayBuffer): File => ({ name, size: data.byteLength, type: '', arrayBuffer: async () => data.slice(0) }) as unknown as File;
/** 도형 하나짜리 SHX(shapes) — 해석되는 가장 작은 꼴 */
function tinyShx(): ArrayBuffer {
  const head = Array.from('AutoCAD-86 shapes 1.0\r\n', (c) => c.charCodeAt(0));
  const u = new Uint8Array([...head, 0x1a, 0, 0, 0, 0, 1, 0, 65, 0, 3, 0, 0x41, 0, 0]);
  return u.buffer;
}
/** 지금 공간에서 아직 있는 객체 하나를 지운다(도면을 고친다 — 진짜 ERASE) */
async function eraseOne(): Promise<void> {
  const st = app.active!;
  const h = st.doc.blocks.get(st.space)?.entities.find((e) => st.doc.entityIndex.has(e.handle))?.handle;
  expect(h, '지울 객체').toBeTruthy();
  st.selection.add(h!);
  await app.run('ERASE');
  await quiet();
}
/** 명령을 시작하고 물음마다 명령행에 치고 Enter */
async function answer(name: string, ...lines: string[]): Promise<void> {
  const run = app.run(name);
  for (const t of lines) {
    await quiet();
    app.cmd.input.value = t;
    app.cmd.submitCurrent();
  }
  await quiet();
  await run;
}
/** 열린 대화 상자의 단추 */
function press(label: string): boolean {
  const b = Array.from(document.querySelectorAll<HTMLButtonElement>('.dialog button')).find((x) => x.textContent === label);
  b?.click();
  return !!b;
}
async function closeAll(): Promise<void> {
  app.cancel(true);
  for (const d of Array.from(document.querySelectorAll('.dialog-back'))) d.remove();
  for (const d of [...app.docs]) await app.close(d, true);
  await idle();
}

/** 시작 전에 넣는 망가진 값(마) */
const BROKEN: [string, string][] = [
  [ALIAS_KEY, '{"set":5,"removed":"x"}'],
  ['opencad.ctb', '{"bad":1}'],
  ['opencad.palette.width', 'wide'],
  ['opencad.colortheme', 'x'],
  ['opencad.savetime', 'soon'],
  ['opencad.selectioncycling', '{}'],
];

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/util2-select')]);
  savedStorage = Object.keys(localStorage).map((k) => [k, localStorage.getItem(k) ?? '']);
  for (const [k, v] of BROKEN) localStorage.setItem(k, v);
  // 망가진 최근 문서 항목(크기·때가 수가 아니고 바이트 없음 — 410차부터 목록에서 건너뛰고 지우지는 않는다)·바른 다른 항목과 바이트가 아닌 저장 글꼴
  const keep = { id: 'keep:3', name: 'keep.dxf', size: 3, time: Date.now() - 86_400_000, data: new ArrayBuffer(3) };
  base.dbs.set('opencad-2d', { version: 1, stores: new Map([['recent', { keyPath: 'id', rows: new Map<unknown, unknown>([['bad:1', { id: 'bad:1', name: 'bad.dxf', size: 'big', time: 'soon' }], ['keep:3', keep]]) }]]) });
  base.dbs.set('opencad-fonts', { version: 1, stores: new Map([['shx', { rows: new Map<unknown, unknown>([['bad.shx', 'not bytes']]) }]]) });
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', idb);
  const setItem0 = Storage.prototype.setItem;
  const removeItem0 = Storage.prototype.removeItem;
  const clear0 = Storage.prototype.clear;
  patch(Storage.prototype, 'setItem', function (this: Storage, k: string, v: string) {
    if (storeFail === 'quota') throw quota();
    if (storeFail === 'insecure') throw insecure();
    return setItem0.call(this, k, v);
  });
  patch(Storage.prototype, 'removeItem', function (this: Storage, k: string) {
    if (this === localStorage) wipes.push(`localStorage.removeItem ${k}`);
    return removeItem0.call(this, k);
  });
  patch(Storage.prototype, 'clear', function (this: Storage) {
    if (this === localStorage) wipes.push('localStorage.clear');
    return clear0.call(this);
  });
  const click0 = HTMLInputElement.prototype.click;
  patch(HTMLInputElement.prototype, 'click', function (this: HTMLInputElement) {
    if (this.type === 'file' && nextFiles) {
      const files = nextFiles;
      nextFiles = null;
      Object.defineProperty(this, 'files', { configurable: true, value: files });
      setTimeout(() => this.dispatchEvent(new Event('change')), 0);
      return;
    }
    return click0.call(this);
  });
  const si = globalThis.setInterval;
  const setI = (f: () => void, ms?: number) => {
    if (ms === 30_000) {
      tick30 = f;
      return 0;
    }
    return si(f, ms);
  };
  for (const o of new Set<object>([globalThis, window])) patch(o, 'setInterval', setI);
  patchGet(document, 'visibilityState', () => (hiddenNow ? 'hidden' : 'visible'));
  patchGet(document, 'hidden', () => hiddenNow);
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
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  watch.observe(document.body, { childList: true, subtree: true });
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await idle();
});

afterAll(async () => {
  vi.useRealTimers();
  storeFail = 'ok';
  idbInsecure = false;
  failOf.clear();
  hiddenNow = false;
  await closeAll();
  watch.disconnect();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
  // 이 파일이 쓴 localStorage를 시작 때로(테마는 화면에도)
  localStorage.clear();
  for (const [k, v] of savedStorage) localStorage.setItem(k, v);
  delete document.documentElement.dataset.theme;
});

describe('400차 저장 실패 견딤', () => {
  it('마) 망가진 값을 읽어도 시작하고 기본값으로 돌며, 망가진 값을 지우지 않는다', async () => {
    const fails: string[] = [];
    if (!app) fails.push('앱이 시작하지 않음');
    if (unhandled.length) fails.push(`시작하며 잡히지 않은 예외·거부 ${unhandled.length}: ${unhandled.map(String).join(' / ')}`);
    const al = loadAliasStore();
    if (Object.keys(al.set).length || al.removed.length) fails.push(`망가진 별칭 값을 기본(빈 것)으로 읽지 않음: ${JSON.stringify(al)}`);
    if (ctbList().length) fails.push(`망가진 펜 표 값에서 표 ${ctbList().length}개를 읽음`);
    if (colorTheme() !== 0) fails.push(`망가진 테마 값에서 테마 ${colorTheme()}(기본 0)`);
    if (saveTime() !== 10) fails.push(`망가진 SAVETIME 값에서 ${saveTime()}분(기본 10)`);
    if (app.selectionCycling !== 0) fails.push(`망가진 선택 순환 값에서 ${app.selectionCycling}(기본 0)`);
    for (const [k, v] of BROKEN) if (localStorage.getItem(k) !== v) fails.push(`망가진 값 ${k}을(를) 시작하며 지우거나 바꿈(${String(localStorage.getItem(k))})`);
    const rows = Array.from(document.querySelectorAll('.recent .recent-name')).map((e) => e.textContent);
    // 410차: 크기·때가 수가 아닌 항목은 건너뛴다(전에는 「NaN MB · Invalid Date」로 그렸다) — 목록은 그리고(바른 항목) 망가진 항목은 지우지 않는다
    if (!rows.includes('keep.dxf') || rows.includes('bad.dxf')) fails.push(`최근 문서 목록(바른 keep.dxf만 — 망가진 bad.dxf는 건너뜀): ${rows.join(', ')}`);
    if (!base.dbs.get('opencad-2d')?.stores.get('recent')?.rows.has('bad:1')) fails.push('망가진 최근 문서 항목을 지움');
    if (!base.dbs.get('opencad-fonts')?.stores.get('shx')?.rows.has('bad.shx')) fails.push('바이트가 아닌 저장 글꼴을 지움');
    if (wipes.length) fails.push(`시작하며 지우는 호출: ${wipes.join(', ')}`);
    expect(fails).toEqual([]);
  });

  it('가) 설정 쓰기가 가득 참·막힘으로 실패해도 이 세션에서는 고른 대로 — 던지지 않는다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    wipes.length = 0;
    const themeBtn = document.querySelector<HTMLButtonElement>('.theme-btn');
    if (!themeBtn) fails.push('시험 전제: 제목 막대 테마 단추가 없음');
    for (const how of ['quota', 'insecure'] as const) {
      storeFail = how;
      const before = colorTheme();
      themeBtn?.click();
      await quiet();
      const shown = document.documentElement.dataset.theme === 'light' ? 1 : 0;
      if (colorTheme() === before || shown === before) fails.push(`${how}: 테마 단추를 눌렀는데 테마 ${colorTheme()}·화면 ${shown}이 그대로(저장 실패를 따라 되돌아감)`);
      themeBtn?.click();
      await quiet();
      await answer('SAVETIME', how === 'quota' ? '7' : '8');
      if (saveTime() !== (how === 'quota' ? 7 : 8)) fails.push(`${how}: SAVETIME을 바꿨는데 ${saveTime()}분`);
      await answer('SELECTIONCYCLING', '2');
      if (app.selectionCycling !== 2) fails.push(`${how}: SELECTIONCYCLING 2를 넣었는데 ${app.selectionCycling}`);
      app.selectionCycling = 0;
    }
    storeFail = 'ok';
    if (unhandled.length) fails.push(`잡히지 않은 예외·거부 ${unhandled.length}: ${unhandled.map(String).join(' / ')}`);
    if (wipes.length) fails.push(`설정 쓰기 실패 동안 지우는 호출: ${wipes.join(', ')}`);
    // 이 창 기억을 비운다(저장소가 될 때 지우기 — 성공한 쓰기는 이 창 기억을 지운다)
    prefSet('opencad.savetime', null);
    setColorTheme(0);
    expect(fails).toEqual([]);
  });

  it('나·다·라) 숨김·30초 시계 자동 저장이 남기지 못하면 한 번 알리고, 다음 차례에 다시 시도하며, 지우지 않는다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    if (!tick30) fails.push('시험 전제: 자동 저장 30초 시계를 잡지 못함');
    // 자동 저장 간격은 단조 시계다(466차) — 벽시계와 단조 시계를 함께 옮긴다(Date만 옮기면 때가 지나지 않는다; 가짜로 두지 않은 시계 차례는 시험이 부른다)
    vi.useFakeTimers({ toFake: ['Date', 'performance'] });
    vi.setSystemTime(new Date('2026-12-02T09:00:00Z'));
    const later = (min: number) => vi.advanceTimersByTime(min * 60_000);
    const st = await app.openFile('storagefail-auto.dxf', sampleBytes(), 'local');
    await idle();
    if (!st) fails.push('시험 전제: 도면을 열지 못함');
    await eraseOne();
    if (!st?.session?.dirty) fails.push('시험 전제: ERASE 뒤 고침 표시 없음');
    wipes.length = 0;
    const tried = () => puts.get('opencad-recovery') ?? 0;
    const at = (step: string, put: number, warn: number) => {
      if (tried() !== put) fails.push(`${step}: 자동 저장 put ${tried()}번(바람 ${put} — 다음 차례에 다시 시도)`);
      if (told(AUTOSAVE_FAILED) !== warn) fails.push(`${step}: 자동 저장 실패 알림 ${told(AUTOSAVE_FAILED)}번(바람 ${warn})`);
    };
    const tick = async () => {
      tick30?.();
      await idle();
    };
    const hide = async () => {
      setHidden(true);
      await idle();
      setHidden(false);
    };
    const p0 = tried();
    const w0 = told(AUTOSAVE_FAILED);
    failOf.set('opencad-recovery', 'abort');
    await tick();
    at('30초 시계 — 처음 고친 도면(SAVETIME 뒤에)', p0, w0);
    later(11);
    await tick();
    at('30초 시계 SAVETIME 뒤 — 커밋 abort(가득 참)', p0 + 1, w0 + 1);
    await tick();
    at('곧바로 다음 30초(아직 때가 아님)', p0 + 1, w0 + 1);
    later(11);
    await tick();
    at('다음 때 — 다시 시도, 같은 실패', p0 + 2, w0 + 1);
    await hide();
    at('숨김 — 다시 시도, 같은 실패', p0 + 3, w0 + 1);
    failOf.set('opencad-recovery', 'reject');
    await hide();
    at('숨김 — put 거절(가득 참)', p0 + 4, w0 + 1);
    idbInsecure = true;
    await hide();
    at('숨김 — 열기 SecurityError(막힘)', p0 + 4, w0 + 1);
    idbInsecure = false;
    failOf.set('opencad-recovery', 'ok');
    await hide();
    at('숨김 — 저장소가 다시 됨(조용히 남김)', p0 + 5, w0 + 1);
    if (!(await listRecovery()).some((e) => e.name === 'storagefail-auto.dxf')) fails.push('저장소가 다시 된 뒤 숨김에 자동 저장본이 남지 않음');
    if (!st?.session?.dirty || app.active !== st) fails.push('자동 저장 실패 뒤 도면 고침 표시·지금 도면이 바뀜');
    await eraseOne();
    failOf.set('opencad-recovery', 'abort');
    await hide();
    at('다시 된 뒤 고치고 숨김 — 새로 실패(한 번 더 알림)', p0 + 6, w0 + 2);
    failOf.set('opencad-recovery', 'ok');
    await hide();
    at('다시 됨', p0 + 7, w0 + 2);
    if (wipes.length) fails.push(`자동 저장 실패 동안 지우는 호출: ${wipes.join(', ')}`);
    if (unhandled.length) fails.push(`잡히지 않은 예외·거부 ${unhandled.length}: ${unhandled.map(String).join(' / ')}`);
    vi.useRealTimers();
    await closeAll();
    expect(fails).toEqual([]);
  });

  it('나) 고친 별칭을 남기지 못하면 「별칭을 저장했습니다」가 아니라 이 세션에서만 쓴다고 알린다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    wipes.length = 0;
    storeFail = 'quota';
    const run = app.run('ALIASEDIT');
    await quiet();
    const dlg = document.querySelector('.dialog');
    const field = (label: string) => dlg?.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
    if (!field('별칭') || !field('명령')) fails.push('시험 전제: 별칭 편집 상자의 별칭·명령 칸이 없음');
    else {
      field('별칭')!.value = 'SF4';
      field('명령')!.value = 'LINE';
      if (!press('추가·편집')) fails.push('시험 전제: 추가·편집 단추가 없음');
      if (!press('확인')) fails.push('시험 전제: 확인 단추가 없음');
    }
    await run;
    await quiet();
    storeFail = 'ok';
    const lines = hist();
    if (localStorage.getItem(ALIAS_KEY)?.includes('SF4')) fails.push('시험 전제: 가득 찬 저장소에 별칭이 남음');
    if (lines.includes('별칭을 저장했습니다.')) fails.push('별칭을 이 브라우저에 남기지 못했는데 「별칭을 저장했습니다.」');
    if (!lines.includes(NOT_KEPT)) fails.push('별칭을 남기지 못했다는 줄(이 세션에서만 씀)이 명령행에 없음');
    if (app.findCommand('SF4')?.name !== 'LINE') fails.push('이 세션에서 고친 별칭 SF4가 듣지 않음(저장 실패를 따라 되돌아감)');
    if (wipes.length) fails.push(`별칭 쓰기 실패 동안 지우는 호출: ${wipes.join(', ')}`);
    if (unhandled.length) fails.push(`잡히지 않은 예외·거부 ${unhandled.length}: ${unhandled.map(String).join(' / ')}`);
    app.setAlias('SF4', null);
    prefSet(ALIAS_KEY, null);
    expect(fails).toEqual([]);
  });

  it('나) 불러온 펜 표를 남기지 못하면 알리고 이 세션에서는 쓴다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    wipes.length = 0;
    const w0 = told(NOT_KEPT);
    storeFail = 'insecure';
    addCtb({ name: 'storagefail400.ctb', pens: [{ color: null, gray: false, screen: 100, lineweight: null }] });
    await quiet();
    storeFail = 'ok';
    if (told(NOT_KEPT) !== w0 + 1) fails.push(`펜 표를 이 브라우저에 남기지 못했는데 알림 ${told(NOT_KEPT) - w0}번(바람 1)`);
    if (!ctbList().some((t) => t.name === 'storagefail400.ctb')) fails.push('이 세션에서 불러온 펜 표를 고를 수 없음');
    if (localStorage.getItem('opencad.ctb') !== '{"bad":1}') fails.push('펜 표 쓰기 실패 동안 저장소 값이 바뀜');
    if (wipes.length) fails.push(`펜 표 쓰기 실패 동안 지우는 호출: ${wipes.join(', ')}`);
    if (unhandled.length) fails.push(`잡히지 않은 예외·거부 ${unhandled.length}: ${unhandled.map(String).join(' / ')}`);
    expect(fails).toEqual([]);
  });

  it('나) 넣은 SHX 글꼴을 남기지 못하면 알린다(불러오기는 그대로) — 저장소가 되면 조용히', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    wipes.length = 0;
    const loadOne = async (name: string) => {
      const run = app.run('SHXFONTS');
      await quiet();
      nextFiles = [fileOf(name, tinyShx())];
      if (!press('파일 고르기…')) fails.push('시험 전제: SHX 상자의 파일 고르기 단추가 없음');
      await run;
      await idle();
      await idle();
    };
    const w0 = told(NOT_KEPT);
    failOf.set('opencad-fonts', 'abort');
    await loadOne('sf400a.shx');
    if (!hist().some((l) => l.startsWith('SHX 글꼴 1개를 불러왔습니다.'))) fails.push('시험 전제: SHX 글꼴을 불러오지 못함');
    if (!app.text.shx?.has('sf400a.shx')) fails.push('이 세션에서 불러온 SHX 글꼴이 없음');
    if (told(NOT_KEPT) !== w0 + 1) fails.push(`SHX 글꼴을 이 브라우저에 남기지 못했는데(커밋 abort) 알림 ${told(NOT_KEPT) - w0}번(바람 1)`);
    failOf.set('opencad-fonts', 'reject');
    await loadOne('sf400b.shx');
    if (told(NOT_KEPT) !== w0 + 2) fails.push(`SHX 글꼴 put 거절인데 알림 모두 ${told(NOT_KEPT) - w0}번(바람 2 — 불러올 때마다 하나)`);
    failOf.set('opencad-fonts', 'ok');
    const w1 = told(NOT_KEPT);
    await loadOne('sf400c.shx');
    if (told(NOT_KEPT) !== w1) fails.push('저장소가 되는데 SHX 글꼴 보관 실패 알림');
    if (!base.dbs.get('opencad-fonts')?.stores.get('shx')?.rows.has('sf400c.shx')) fails.push('저장소가 되는데 SHX 글꼴이 남지 않음');
    if (wipes.length) fails.push(`글꼴 쓰기 실패 동안 지우는 호출: ${wipes.join(', ')}`);
    if (unhandled.length) fails.push(`잡히지 않은 예외·거부 ${unhandled.length}: ${unhandled.map(String).join(' / ')}`);
    for (const d of Array.from(document.querySelectorAll('.dialog-back'))) d.remove();
    expect(fails).toEqual([]);
  });

  it('나·라) 최근 문서 목록은 남기지 못한 도면을 보이지 않고, 저장 실패로 다른 항목을 지우지 않는다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    wipes.length = 0;
    const shown = () => Array.from(document.querySelectorAll('.recent .recent-name')).map((e) => e.textContent ?? '');
    const cases: [string, () => void][] = [
      ['커밋 abort(가득 참)', () => failOf.set('opencad-2d', 'abort')],
      ['put 거절(가득 참)', () => failOf.set('opencad-2d', 'reject')],
      ['열기 SecurityError(막힘)', () => (idbInsecure = true)],
    ];
    let i = 0;
    for (const [what, arm] of cases) {
      const name = `storagefail-r${++i}.dxf`;
      arm();
      await shell().openFiles([fileOf(name, sampleBytes())]);
      await idle();
      const blocked = idbInsecure;
      idbInsecure = false;
      failOf.set('opencad-2d', 'ok');
      if (!app.docs.some((d) => d.name === name)) fails.push(`${what}: 시험 전제 — 도면을 열지 못함(저장 실패가 열기로 번짐?)`);
      if (shown().includes(name)) fails.push(`${what}: 최근 문서에 남기지 못한 ${name}을(를) 목록에 보임`);
      // 막힘이면 목록을 읽지도 못해 빈 목록(기본값 — 마)이 맞다. 가득 참은 읽기가 되므로 다른 항목이 그대로 보여야 한다
      if (!blocked && !shown().includes('keep.dxf')) fails.push(`${what}: 저장 실패 뒤 다른 최근 문서 항목이 목록에서 빠짐`);
    }
    await shell().openFiles([fileOf('storagefail-ok.dxf', sampleBytes())]);
    await idle();
    if (!shown().includes('storagefail-ok.dxf')) fails.push('대조: 저장소가 되는데 연 도면이 최근 문서에 없음');
    const kept = base.dbs.get('opencad-2d')?.stores.get('recent')?.rows;
    if (!shown().includes('keep.dxf') || !kept?.has('keep:3') || !kept.has('bad:1')) fails.push('저장 실패 뒤 다른 최근 문서 항목이 저장소·목록에서 빠짐');
    if (wipes.length) fails.push(`최근 문서 쓰기 실패 동안 지우는 호출: ${wipes.join(', ')}`);
    if (unhandled.length) fails.push(`잡히지 않은 예외·거부 ${unhandled.length}: ${unhandled.map(String).join(' / ')}`);
    await closeAll();
    expect(fails).toEqual([]);
  });
});
