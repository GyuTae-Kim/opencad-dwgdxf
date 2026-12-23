// @vitest-environment jsdom
/**
 * 410차: 저장된 값 읽기 견딤 감사(NC 287·STEP 299차와 같은 주제). 표는 docs/CHANGELOG.md 410차 절.
 * 사용자 브라우저 저장소에는 지금 판이 쓰지 않은 값이 있을 수 있다 — 옛 판 형식, 도중에 끊겨 잘린 JSON, 다른 판 탭이 쓴 값, 개발자 도구로 고친 값
 * (수 자리에 빈 글·소수·Infinity·음수, 목록 자리에 객체, 칸마다 다른 꼴). 진짜 시작 길(src/editor.ts startEditor — twotabs396 꼴)에 그런 값을 넣어 두고
 * 앱을 세운 뒤 가) 이상한 칸만 기본값·나머지는 살림·화면에 NaN 없음·잡히지 않은 오류 0, 나) 읽기만으로 다시 쓰지 않음(펜 표 넣기가 읽지 못한 뒤 표를
 * 지우지 않음), 라) 다른 탭이 이상한 값을 쓴 storage 사건, 마) 큰 값·깊은 중첩을 본다. IndexedDB는 tests/app/fake-idb에 기록을 바로 넣는다(글꼴은
 * 커서가 필요해 감싼다 — 브라우저처럼 커서 처리에서 던지면 잡히지 않은 오류로 적고 그 거래를 멈춘다). 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 * 바) 738차: 저장한 흰 모형 배경(OPTIONS — 다른 판이 쓴 대문자 꼴 #FFFFFF)으로 시작하면 도면을 열기 전 상태 막대·리본 「배경색」이 눌린 채(on·aria-pressed) —
 *     상태 막대는 시작 길 끝 activate(null)이 이미 맞췄고(셈 가드), 리본은 738차가 고침(전에는 켜짐 표시도 aria-pressed도 없었다).
 * 파일 끝에 localStorage·sessionStorage·가짜를 모두 되돌린다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { ALIAS_KEY, loadAliasStore } from '../../src/app/aliasedit';
import { saveTime } from '../../src/app/autosave';
import { addCtb, ctbList } from '../../src/app/ctblib';
import { DocState } from '../../src/app/docstate';
import { fieldEval } from '../../src/app/fieldcmds';
import { loadFonts } from '../../src/app/fontstore';
import { layerStateOptions } from '../../src/app/layerstate-core';
import { xfadectl } from '../../src/app/refedit';
import { browserSysvar, setBrowserSysvar } from '../../src/app/sysvars';
import { colorTheme } from '../../src/app/theme';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

/** 앱이 넘긴 설정(자동 구속 autoConstrain 넷째 인자·TXT2MTXT textsToMText 셋째 인자) */
const seen = vi.hoisted(() => ({ auto: [] as unknown[], t2m: [] as unknown[] }));

vi.mock('../../src/edit/constraint/auto', async (orig) => {
  const m = await orig<typeof import('../../src/edit/constraint/auto')>();
  return { ...m, autoConstrain: (...a: Parameters<typeof m.autoConstrain>) => (seen.auto.push(a[3]), [] as ReturnType<typeof m.autoConstrain>) };
});
vi.mock('../../src/edit/textools/txt2mtxt', async (orig) => {
  const m = await orig<typeof import('../../src/edit/textools/txt2mtxt')>();
  return { ...m, textsToMText: (...a: Parameters<typeof m.textsToMText>) => (seen.t2m.push(a[2]), null) };
});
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
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

const frames = new Map<number, FrameRequestCallback>();
let frameSeq = 0;
async function quiet(): Promise<void> {
  await settle();
  for (let i = 0; i < 10 && frames.size; i++) {
    const list = [...frames.values()];
    frames.clear();
    for (const f of list) f(0);
  }
  await settle();
}

/** 잡히지 않은 오류(창 error·약속 거절)와, 브라우저라면 잡히지 않은 오류가 될 IndexedDB 요청 처리 안의 던짐 */
const unhandled: string[] = [];
const onRejection = (e: unknown) => void unhandled.push(`약속 거절: ${String(e)}`);
const onError = (e: ErrorEvent) => void unhandled.push(`오류: ${String(e.error ?? e.message)}`);

type Req = { result?: unknown; error?: unknown; onsuccess?: (() => void) | null; onerror?: (() => void) | null; onupgradeneeded?: ((e: { oldVersion: number }) => void) | null; onblocked?: (() => void) | null };
type Store = Record<string, unknown> & { openCursor?: () => Req };
type Tx = { objectStore(n: string): Store };
type Db = { transaction(names: string | string[], mode?: string): Tx };
const base = createFakeIndexedDB();
/** fake-idb를 감싸 커서(openCursor — fontstore loadFonts)를 더한다: 항목마다 onsuccess, 끝이면 result null. 처리에서 던지면 적고 멈춘다(브라우저 꼴) */
const idb = {
  open(name: string, version?: number) {
    const inner = base.indexedDB.open(name, version) as Req;
    const outer: Req = {};
    inner.onupgradeneeded = (e) => {
      outer.result = inner.result;
      outer.onupgradeneeded?.(e);
    };
    inner.onsuccess = () => {
      const db = inner.result as Db;
      const transaction = db.transaction.bind(db);
      db.transaction = (names, mode) => {
        const tx = transaction(names, mode);
        const objectStore = tx.objectStore.bind(tx);
        tx.objectStore = (n) => {
          const s = objectStore(n);
          s.openCursor = () => {
            const rows = [...(base.dbs.get(name)?.stores.get(n)?.rows ?? new Map<unknown, unknown>()).entries()];
            const r: Req = {};
            let i = 0;
            const step = (): void =>
              void setTimeout(() => {
                r.result = i < rows.length ? { key: rows[i]![0], value: structuredClone(rows[i]![1]), continue: () => (i++, step()) } : null;
                try {
                  r.onsuccess?.();
                } catch (e) {
                  unhandled.push(`${name}/${n} 커서 처리에서 던짐(브라우저는 잡히지 않은 오류·거래 멈춤): ${String(e)}`);
                }
              }, 0);
            step();
            return r;
          };
          return s;
        };
        return tx;
      };
      outer.result = db;
      outer.onsuccess?.();
    };
    return outer;
  },
};

const bytes = (n: number) => new Uint8Array(n).fill(48);
const rows = (db: string, store: string) => base.dbs.get(db)?.stores.get(store)?.rows.size ?? -1;

/** 시작 전 저장소에 넣는 이상한 값(열쇠 → 값) */
const LOCAL: [string, string][] = [
  ['opencad.sysvar.PICKBOX', ''],
  ['opencad.sysvar.AUTOSNAP', ' '],
  ['opencad.sysvar.PICKFIRST', ''],
  ['opencad.sysvar.GRIPSIZE', '4.5'],
  ['opencad.sysvar.COORDS', '1.5'],
  ['opencad.sysvar.SELECTIONPREVIEW', 'Infinity'],
  ['opencad.sysvar.ZOOMFACTOR', '-20'],
  ['opencad.sysvar.POLARANG', '22.5'],
  ['opencad.savetime', ''],
  ['opencad.xfadectl', ''],
  ['opencad.fieldeval', ''],
  ['opencad.colortheme', 'dark'],
  ['opencad.annoautoscale', '1e999'],
  ['opencad.palette.width', 'NaN'],
  ['opencad.palette.sheet', 'Infinity'],
  ['opencad-dwgdxf.mobile-mode', '{"x":1}'],
  ['opencad.plotstamp', '{"on":true,"fie'],
  ['opencad.refedit', '{"settings":{"unique":'],
  [ALIAS_KEY, '{"set":{"ZZQ":"line"},"removed":{"oops":true}}'],
  ['opencad.ctb', JSON.stringify([{ name: 'A410', pens: [] }, { name: 5, pens: [] }, { name: 'B410', pens: [] }])],
  ['opencad.autoconstrain', '{"distTol":1e999,"angleTol":-1,"types":["COINCIDENT","FOO"],"tangentNeedsPoint":"no","perpNeedsPoint":false}'],
  ['opencad.txt2mtxt', '{"combine":"no","order":"diagonal","wordWrap":true}'],
  ['opencad.layerstate.options', '{"offMissing":"false","asOverrides":true,"hideXref":1}'],
  ['opencad.quickcalc.v1', '{"history":[null,{"expr":"1+1","result":"2"}],"vars":{"k":"x","n":2}}'],
  // 바른 값(738차 바)) — 다른 판이 쓴 대문자 흰색
  ['opencad.options.modelBg', '#FFFFFF'],
];

let app: App;
let savedLocal: [string, string][] = [];
let savedSession: [string, string][] = [];
const downloads: string[] = [];
const sample = () => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
/** 조건을 마감 안에서 기다린다(공용 규칙 13번 — 횟수가 아니라 시간과 조건; 가짜 IndexedDB는 요청마다 시계 한 차례) */
async function until(ok: () => boolean, ms = 2000): Promise<boolean> {
  const end = Date.now() + ms;
  while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 5));
  return ok();
}
/** 약속을 마감 안에서 기다린다(넘으면 null) */
function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}
/** 화면 글에 NaN·Invalid Date */
const badText = (t: string | null | undefined) => (t ?? '').match(/NaN|Invalid Date|undefined/g) ?? [];
/** 다른 탭이 쓴 것처럼 저장소를 바꾸고 storage 사건 */
function otherTab(key: string, value: string): void {
  const oldValue = localStorage.getItem(key);
  localStorage.setItem(key, value);
  window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue: value, storageArea: localStorage, url: location.href }));
}

beforeAll(async () => {
  // 여는 길·명령이 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/util2-select'), import('../../src/app/util2-misc'), import('../../src/app/constraints'), import('../../src/app/textools')]);
  savedLocal = Object.keys(localStorage).map((k) => [k, localStorage.getItem(k) ?? '']);
  savedSession = Object.keys(sessionStorage).map((k) => [k, sessionStorage.getItem(k) ?? '']);
  for (const [k, v] of LOCAL) localStorage.setItem(k, v);
  sessionStorage.setItem('opencad.opening', '{"a":{"name":"x.dwg","si');
  const now = Date.now();
  // 최근 문서: 크기 빠진 옛 꼴·때가 글인 기록(그 기록만 건너뛰고 지우지 않는다), 글꼴: 바이트가 아닌 값, 복구본: 크기 빠짐·모르는 형식
  base.dbs.set('opencad-2d', {
    version: 1,
    stores: new Map([
      ['recent', { keyPath: 'id', rows: new Map<unknown, unknown>([
        ['good410.dxf:3', { id: 'good410.dxf:3', name: 'good410.dxf', size: 3, time: now - 60_000, data: bytes(3).buffer }],
        ['nosize410.dxf:4', { id: 'nosize410.dxf:4', name: 'nosize410.dxf', time: now - 30_000, data: bytes(4).buffer }],
        ['badtime410.dxf:5', { id: 'badtime410.dxf:5', name: 'badtime410.dxf', size: 5, time: 'yesterday', data: bytes(5).buffer }],
      ]) }],
    ]),
  });
  base.dbs.set('opencad-fonts', { version: 1, stores: new Map([['shx', { rows: new Map<unknown, unknown>([['good410.shx', bytes(8)], ['neg410.shx', -1], ['text410.shx', 'abc']]) }]]) });
  base.dbs.set('opencad-recovery', {
    version: 1,
    stores: new Map([['docs', { keyPath: 'id', rows: new Map<unknown, unknown>([['zz410old-1', { id: 'zz410old-1', name: 'lost410.dxf', format: 'qqq', version: 'AC1027', savedAt: now - 120_000, data: bytes(2048) }]]) }]]),
  });
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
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
  patch(URL, 'createObjectURL', () => 'blob:410');
  patch(URL, 'revokeObjectURL', () => {});
  patch(HTMLAnchorElement.prototype, 'click', function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  await new Promise((r) => setTimeout(r, 50));
  await quiet();
});

afterAll(async () => {
  if (app) {
    app.cancel(true);
    document.querySelectorAll('.dialog-back').forEach((d) => d.remove());
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
  localStorage.clear();
  for (const [k, v] of savedLocal) localStorage.setItem(k, v);
  sessionStorage.clear();
  for (const [k, v] of savedSession) sessionStorage.setItem(k, v);
  delete document.documentElement.dataset.theme;
});

describe('410차 저장된 값 읽기', () => {
  it('가)·나) 시작: 이상한 칸만 기본값 — 시스템 변수·자동 저장 간격·필드·흐림·별칭·펜 표·최근 문서·글꼴·복구본, 화면 NaN 0, 다시 쓰기 0, 오류 0', async () => {
    const fails: string[] = [];
    const s = app.settings;
    const want: [string, number, number][] = [
      ['PICKBOX(빈 글)', s.pickbox, 5],
      ['AUTOSNAP(빈칸)', s.autosnap, 63],
      ['PICKFIRST(빈 글)', s.pickfirst, 1],
      ['GRIPSIZE(4.5 — 정수 변수)', s.gripSize, 5],
      ['SELECTIONPREVIEW(Infinity)', s.selectionPreview, 3],
      ['ZOOMFACTOR(-20)', s.zoomFactor, 60],
      ['POLARANG(22.5 — 바른 각도는 살림)', s.polarAng, 22.5],
      ['COORDS(1.5 — 정수 변수)', browserSysvar('COORDS'), 1],
      ['SAVETIME(빈 글)', saveTime(), 10],
      ['XFADECTL(빈 글)', xfadectl(), 50],
      ['FIELDEVAL(빈 글)', fieldEval(), 31],
      ['COLORTHEME(dark)', colorTheme(), 0],
    ];
    for (const [n, got, w] of want) if (got !== w) fails.push(`${n} → ${got}(기본·바른 값 ${w})`);
    localStorage.setItem('opencad.savetime', '-5');
    if (saveTime() !== 10) fails.push(`SAVETIME(-5) → ${saveTime()}(기본 10 — 0이면 자동 저장이 말없이 꺼짐)`);
    localStorage.setItem('opencad.savetime', '');
    // 별칭: removed가 목록이 아니어도 set 별칭은 산다(시작 때 적용)
    const alias = new Map(app.aliasEntries()).get('ZZQ');
    if (loadAliasStore().set.ZZQ !== 'LINE' || alias !== 'LINE') fails.push(`별칭 ZZQ(removed 칸만 이상) — 저장 읽기 ${loadAliasStore().set.ZZQ}, 앱 별칭 ${alias}`);
    // 펜 표: 이름이 글이 아닌 항목만 건너뛴다(뒤 표도 읽음)
    const names = ctbList().map((t) => t.name);
    if (!names.includes('A410') || !names.includes('B410')) fails.push(`펜 표 목록 ${JSON.stringify(names)} — A410·B410 둘 다 있어야`);
    // 최근 문서(시작 화면): 크기·때가 이상한 기록은 건너뛰고 화면에 NaN·Invalid Date 없음, 기록은 지우지 않음
    const recent = [...document.querySelectorAll('.recent-row')].map((r) => r.textContent ?? '');
    if (!recent.some((t) => t.includes('good410.dxf'))) fails.push(`시작 화면 최근 문서에 good410.dxf 없음: ${JSON.stringify(recent)}`);
    for (const t of recent) if (badText(t).length) fails.push(`시작 화면 최근 문서 줄 「${t}」`);
    if (rows('opencad-2d', 'recent') !== 3) fails.push(`최근 문서 기록 ${rows('opencad-2d', 'recent')}개(3 — 이상한 기록을 지우면 안 됨)`);
    // 글꼴: 바이트가 아닌 값은 건너뛰고 읽기가 끝난다(기록은 그대로)
    const fonts = await within(loadFonts(), 1500);
    if (fonts === null) fails.push('글꼴 읽기(loadFonts)가 1.5초 안에 끝나지 않음');
    else if (JSON.stringify(fonts.map((f) => [f.name, f.data.byteLength])) !== JSON.stringify([['good410.shx', 8]])) fails.push(`읽은 글꼴 ${JSON.stringify(fonts.map((f) => [f.name, f.data.byteLength]))}(good410.shx 8바이트만)`);
    if (rows('opencad-fonts', 'shx') !== 3) fails.push(`글꼴 기록 ${rows('opencad-fonts', 'shx')}개(3)`);
    // 복구 관리자: 크기 빠진 복구본도 NaN 없이, 모르는 형식은 열기와 같은 확장자로 내려받기
    void app.run('DRAWINGRECOVERY');
    expect(await until(() => !!document.querySelector('.recovery')?.textContent)).toBe(true);
    const rec = document.querySelector('.recovery');
    if (!rec?.textContent?.includes('lost410.dxf')) fails.push(`복구 관리자에 lost410.dxf 없음: ${rec?.textContent ?? '(창 없음)'}`);
    else {
      for (const b of badText(rec.textContent)) fails.push(`복구 관리자 글에 ${b}: ${rec.textContent}`);
      [...rec.querySelectorAll('button')].find((b) => b.textContent === '내려받기')?.click();
      if (downloads.at(-1) !== 'lost410_recover.dxf') fails.push(`복구본 내려받기 이름 ${downloads.at(-1)}(lost410_recover.dxf)`);
    }
    if (rows('opencad-recovery', 'docs') !== 1) fails.push(`복구본 기록 ${rows('opencad-recovery', 'docs')}개(1)`);
    [...document.querySelectorAll<HTMLButtonElement>('.dialog-back button')].find((b) => b.textContent === '닫기')?.click();
    await quiet();
    for (const b of badText(document.body.textContent)) fails.push(`화면 글에 ${b}`);
    // 나) 읽기만으로 다시 쓰지 않는다(저장 시간·흐림·필드는 이 시험이 바꾼 열쇠라 뺌)
    for (const [k, v] of LOCAL) if (!['opencad.savetime'].includes(k) && localStorage.getItem(k) !== v) fails.push(`시작이 저장소 ${k}를 다시 씀: ${JSON.stringify(v)} → ${JSON.stringify(localStorage.getItem(k))}`);
    if (unhandled.length) fails.push(...unhandled.splice(0));
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('바) 738차: 저장한 흰 모형 배경으로 시작하면 도면을 열기 전 상태 막대·리본 「배경색」이 눌린 채(on·aria-pressed)', async () => {
    const fails: string[] = [];
    if (app.active) fails.push(`열린 도면 ${app.active.name}(시험 전제 — 도면을 열기 전)`);
    const bg = (app.view as unknown as { modelBg: number }).modelBg;
    if (bg !== 0xffffff) fails.push(`시작한 모형 배경 ${bg?.toString(16)}(저장한 ffffff)`);
    const tabs = () => [...document.querySelectorAll<HTMLButtonElement>('.ribbon-tabs [role="tab"]')];
    const ribbon = () => document.querySelector<HTMLButtonElement>('.ribbon button[data-cmd="BACKGROUND"]');
    // 배경색이 있는 리본 탭으로(고른 탭을 다시 누르면 리본을 접으므로 둘째 탭부터 — doubletap405 꼴)
    for (let i = 1; i < tabs().length && !ribbon(); i++) {
      tabs()[i]!.click();
      await quiet();
    }
    const status = document.querySelector<HTMLButtonElement>('.statusbar button[aria-label="배경색 전환"]');
    for (const [what, b] of [['상태 막대', status], ['리본', ribbon()]] as const) {
      if (!b) fails.push(`${what} 「배경색」 단추가 없음`);
      else if (!b.classList.contains('on') || b.getAttribute('aria-pressed') !== 'true') fails.push(`${what} 「배경색」 켜짐 표시 ${b.classList.contains('on')}·aria-pressed ${b.getAttribute('aria-pressed')}(흰 배경 — true·true)`);
    }
    tabs()[0]!.click();
    await quiet();
    expect(fails).toEqual([]);
  });

  it('가) 묶음 값은 칸마다 — 자동 구속·TXT2MTXT·도면층 상태 옵션·계산기 기록, 나) 펜 표 넣기가 읽지 못한 뒤 표를 지우지 않음', async () => {
    const fails: string[] = [];
    setBrowserSysvar('PICKFIRST', 1);
    await app.openFile('opencad-sample.dxf', sample());
    await quiet();
    const st = app.active!;
    const pick = (types: string[]) => (st.doc.blocks.get(st.space)?.entities ?? []).filter((e) => types.includes(e.type)).slice(0, 2).map((e) => e.handle);
    // 자동 구속: 공차 1e999(Infinity)·-1·모르는 종류·글 'no'는 그 칸만 기본값, 바른 칸(perpNeedsPoint false)은 그대로
    st.selection.clear();
    for (const h of pick(['LINE'])) st.selection.add(h);
    void app.run('AUTOCONSTRAIN');
    await quiet();
    app.cancel(true);
    await quiet();
    const auto = seen.auto.at(-1) as Record<string, unknown> | undefined;
    const autoWant = { distTol: 0.05, angleTol: 1, tangentNeedsPoint: true, perpNeedsPoint: false };
    if (!auto) fails.push('AUTOCONSTRAIN이 자동 구속 설정을 넘기지 않음(시험 전제)');
    else {
      for (const [k, v] of Object.entries(autoWant)) if (auto[k] !== v) fails.push(`자동 구속 ${k} = ${String(auto[k])}(${v})`);
      if (!Array.isArray(auto.types) || auto.types.includes('FOO') || auto.types.length !== 9) fails.push(`자동 구속 종류 ${JSON.stringify(auto.types)}(모르는 종류가 있으면 기본 아홉)`);
    }
    // TXT2MTXT: combine 'no'·order 'diagonal'은 기본값, 바른 wordWrap true는 그대로
    st.selection.clear();
    for (const h of pick(['TEXT', 'MTEXT'])) st.selection.add(h);
    void app.run('TXT2MTXT');
    await quiet();
    app.cancel(true);
    await quiet();
    const t2m = seen.t2m.at(-1) as Record<string, unknown> | undefined;
    if (!t2m) fails.push('TXT2MTXT가 설정을 넘기지 않음(시험 전제)');
    else if (t2m.combine !== true || t2m.order !== 'position' || t2m.wordWrap !== true) fails.push(`TXT2MTXT 설정 ${JSON.stringify(t2m)}(combine true·order position·wordWrap true)`);
    // 도면층 상태 옵션: 글 'false'·수 1은 기본값, 바른 asOverrides true는 그대로
    const ls = layerStateOptions();
    if (JSON.stringify(ls) !== JSON.stringify({ offMissing: false, asOverrides: true, hideXref: false })) fails.push(`도면층 상태 옵션 ${JSON.stringify(ls)}`);
    // 계산기: null 기록 항목·글 변수가 있어도 열리고 바른 기록·변수는 보인다
    void app.run('QUICKCALC');
    await quiet();
    const qc = document.querySelector('.u2-result');
    if (!qc?.isConnected) fails.push('QUICKCALC 창이 열리지 않음(저장한 기록에 null 항목)');
    else {
      const box = qc.closest('.dialog-back') ?? document.body;
      if (!box.textContent?.includes('1+1 = 2')) fails.push('계산기 기록에 바른 항목 「1+1 = 2」 없음');
      if (!box.textContent?.includes('변수: n')) fails.push(`계산기 변수 글: ${box.textContent?.match(/변수: [^삼]*/)?.[0]}(수가 아닌 k는 빼고 n)`);
    }
    app.cancel(true);
    document.querySelectorAll('.dialog-back').forEach((d) => d.remove());
    await quiet();
    // 펜 표 넣기: 저장소를 다시 읽어 얹을 때 읽지 못한 항목 뒤의 표(B410)를 지우지 않는다
    addCtb({ name: 'C410', pens: [] });
    const kept = (JSON.parse(localStorage.getItem('opencad.ctb') ?? '[]') as { name: unknown }[]).map((t) => t.name);
    for (const n of ['A410', 'B410', 'C410']) if (!kept.includes(n)) fails.push(`펜 표를 넣자 저장소에서 ${n}이 사라짐: ${JSON.stringify(kept)}`);
    if (unhandled.length) fails.push(...unhandled.splice(0));
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('라) 다른 탭이 이상한 값을 쓴 storage 사건 — 기본값으로 읽고 화면 NaN·오류 0', async () => {
    const fails: string[] = [];
    otherTab('opencad.colortheme', '{"dark":true}');
    otherTab('opencad.sysvar.AUTOSNAP', '');
    otherTab('opencad.sysvar.COORDS', 'NaN');
    otherTab('opencad.annoautoscale', '[1,');
    otherTab('opencad.savetime', ' ');
    await quiet();
    if (colorTheme() !== 0 || document.documentElement.dataset.theme === 'dark') fails.push(`테마 ${colorTheme()} / ${document.documentElement.dataset.theme}`);
    if (browserSysvar('AUTOSNAP') !== 63) fails.push(`다른 탭이 비운 AUTOSNAP → ${browserSysvar('AUTOSNAP')}(63)`);
    if (browserSysvar('COORDS') !== 1) fails.push(`COORDS NaN → ${browserSysvar('COORDS')}`);
    if (saveTime() !== 10) fails.push(`다른 탭이 빈칸으로 쓴 SAVETIME → ${saveTime()}(10)`);
    for (const b of badText(document.body.textContent)) fails.push(`화면 글에 ${b}`);
    if (unhandled.length) fails.push(...unhandled.splice(0));
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('마) 큰 값(약 2 MB 별칭)·깊은 중첩 JSON — 던지지 않고 기본값·읽기 한 번 시간', () => {
    const fails: string[] = [];
    const big = JSON.stringify({ set: Object.fromEntries(Array.from({ length: 40_000 }, (_, i) => [`Z${i}`, `LINE${'X'.repeat(30)}`])), removed: [] });
    localStorage.setItem(ALIAS_KEY, big);
    let t = performance.now();
    const n = Object.keys(loadAliasStore().set).length;
    const bigMs = performance.now() - t;
    if (n !== 40_000) fails.push(`큰 별칭 ${n}개(40000)`);
    localStorage.setItem(ALIAS_KEY, `${'['.repeat(50_000)}${']'.repeat(50_000)}`);
    t = performance.now();
    let deep: unknown;
    try {
      deep = loadAliasStore();
    } catch (e) {
      fails.push(`깊은 중첩 별칭 읽기가 던짐: ${String(e)}`);
    }
    const deepMs = performance.now() - t;
    if (deep && JSON.stringify(deep) !== JSON.stringify({ set: {}, removed: [] })) fails.push(`깊은 중첩 별칭 → ${JSON.stringify(deep).slice(0, 80)}`);
    localStorage.setItem(ALIAS_KEY, '{"set":"ab","removed":[]}');
    if (Object.keys(loadAliasStore().set).length) fails.push(`set이 글이면 글자마다 별칭: ${JSON.stringify(loadAliasStore().set)}`);
    localStorage.removeItem(ALIAS_KEY);
    // 읽기 한 번 시간은 판단 거리(로컬 기록) — 첫 화면을 멈출 만큼(1.5초)이면 어김
    if (bigMs > 1500 || deepMs > 1500) fails.push(`읽기 시간 큰 값 ${bigMs.toFixed(0)} ms·깊은 중첩 ${deepMs.toFixed(0)} ms`);
    console.info(`410 읽기 시간: 2 MB 별칭 ${bigMs.toFixed(1)} ms, 깊은 중첩 ${deepMs.toFixed(1)} ms`);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});
