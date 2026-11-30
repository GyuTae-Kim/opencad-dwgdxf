// @vitest-environment jsdom
/**
 * 380차: 같은 앱을 여러 탭에서 열기 견딤 감사(SKP 268·NC 252·STEP 266차와 같은 주제 — 탭 둘·창 둘·홈 화면 앱과 브라우저 탭). 표는 docs/CHANGELOG.md 380차 절.
 * 같은 기기의 탭들은 localStorage·IndexedDB를 함께 쓴다. 실제 탭을 띄우지 않고 「다른 탭」을 흉내 낸다 — 이 탭이 일하는 사이(대화 상자가 열린 동안 등)
 * localStorage를 직접 바꾸고, IndexedDB는 tests/app/fake-idb.ts 하나를 두 저장소 객체·다른 탭 열쇠가 함께 쓴다.
 * 가) 묶음 값(JSON 하나에 여러 칸)을 이 탭이 읽어 둔 옛 값 전체로 다시 쓰면 다른 탭이 바꾼 칸이 지워진다(380차가 고침 — 쓰기 직전 다시 읽어 바꾼 칸만:
 *     prefstore.ts mergeChanged·prefMerge). 자리: util2-ui loadPref(창 기억 — 한 번 읽으면 저장소를 다시 보지 않음)·도면층 상태 옵션·MATCHPROP 설정·
 *     자동 구속 설정·TXT2MTXT 설정·전송 설정·참조 편집 설정·명령 별칭·OPTIONS(바꾸지 않은 칸도 모두 씀)·플롯 스탬프·펜 표 목록·보기 모드 스냅.
 *     탭 하나만 쓰는 보통 경우는 전과 같은 값.
 * 나) 자동 저장 복구: 시작 알림·DRAWINGRECOVERY 목록·모두 삭제가 살아 있는 다른 탭의 자동 저장본을 「복구할 도면」으로 넣었다(380차가 고침 — 탭이 살아 있는
 *     동안 Web Locks 잠금을 쥐고, 쥐어진 탭의 것은 뺌; Web Locks가 없으면 전처럼). 자동 저장은 탭마다 열쇠라 덮지 않고, 최근 문서 정리는 직전에 다시 읽고,
 *     다른 탭이 지운 기록은 「찾지 못해 목록에서 지웠습니다」, 연결은 일마다 닫아 새 판 탭의 판 올리기를 막지 않는다(통과 확인).
 * 진짜 시작 길(src/editor.ts startEditor — timejump378 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음, 저장은 작은 바이트). 대화 상자는
 * form·resultDialog·refEditDialog를 감싸 한 번씩 갈음한다(그 안에서 다른 탭이 쓴다). 쓴 열쇠는 시험마다 지운다(이 창 기억까지 — prefSet null).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { autosaveNow, forgetRecovery } from '../../src/app/autosave';
import { ALIAS_KEY } from '../../src/app/aliasedit';
import { addCtb, ctbList } from '../../src/app/ctblib';
import { DocState } from '../../src/app/docstate';
import { matchSettings, setMatchSettings } from '../../src/app/editcmds';
import { plotStampSettings, setPlotStampOn } from '../../src/app/filecmds-stamp';
import { layerStateOptions, setLayerStateOptions } from '../../src/app/layerstate-core';
import { resultDialog } from '../../src/app/mgr-ui';
import * as prefstore from '../../src/app/prefstore';
import { RecentStore } from '../../src/app/recent';
import { refEditDialog } from '../../src/app/refedit-ui';
import { form, toast } from '../../src/app/ui/dom';
import { readViewSnaps, storeViewSnaps } from '../../src/app/ui/mobileview';
import { loadPref, savePref } from '../../src/app/util2-ui';
import { MODEL_SPACE } from '../../src/core/model';
import { AUTO_DEFAULTS } from '../../src/edit/constraint/auto';
import { DEFAULT_STAMP } from '../../src/edit/filecmds/stamp';
import { DEFAULT_SETTINGS } from '../../src/edit/transmit/plan';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { insert } from '../util2/helpers';
import { createFakeIndexedDB } from './fake-idb';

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
  // 워커 대신 DXF 읽기로 문서를 돌려주고(timejump378 꼴), 저장은 작은 바이트(자동 저장·전송이 쓴다)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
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
// 대화 상자는 진짜를 감싸 한 번씩 갈음한다(mockImplementationOnce). 알림(toast)만 가짜
vi.mock('../../src/app/ui/dom', async (orig) => {
  const m = await orig<typeof import('../../src/app/ui/dom')>();
  return { ...m, toast: vi.fn(), form: vi.fn(m.form) };
});
vi.mock('../../src/app/mgr-ui', async (orig) => {
  const m = await orig<typeof import('../../src/app/mgr-ui')>();
  return { ...m, resultDialog: vi.fn(m.resultDialog) };
});
vi.mock('../../src/app/refedit-ui', async (orig) => {
  const m = await orig<typeof import('../../src/app/refedit-ui')>();
  return { ...m, refEditDialog: vi.fn(m.refEditDialog) };
});
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), download: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const ROOT = process.cwd();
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

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

// 다른 탭의 자동 저장본 둘: 살아 있는 탭(잠금을 쥠)과 꺼진 탭(잠금 없음 — 복구할 것)
// 문서 번호 990 — 이 탭이 연 도면(docId 1)의 열쇠 끝 `-1`과 섞이지 않게
const LIVE = 'live380-990';
const DEAD = 'dead380-990';
const ALIVE = 'opencad-recovery-alive:';
const recEntry = (id: string, name: string) => ({ id, name, format: 'dxf', version: 'AC1032', savedAt: Date.now(), size: 6, data: new Uint8Array([48, 10, 69, 79, 70, 10]) });
const fakeIdb = createFakeIndexedDB();
const recRows = new Map<unknown, unknown>([
  [LIVE, recEntry(LIVE, 'live.dxf')],
  [DEAD, recEntry(DEAD, 'dead.dxf')],
]);
fakeIdb.dbs.set('opencad-recovery', { version: 1, stores: new Map([['docs', { keyPath: 'id', rows: recRows }]]) });
// 가짜 Web Locks: 다른 탭이 쥔 잠금 + 이 탭이 청한 잠금을 query가 돌려준다
const held = new Set<string>([`${ALIVE}live380`]);
let queryFails = false;
const locks = {
  request: vi.fn((name: string) => {
    held.add(name);
    return new Promise<void>(() => {});
  }),
  query: vi.fn(async () => {
    if (queryFails) throw new DOMException('The operation is insecure.', 'SecurityError');
    return { held: [...held].map((name) => ({ name, mode: 'exclusive' })), pending: [] };
  }),
};

let app: App;
let st: DocState;
let startToasts: string[] = [];

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', fakeIdb.indexedDB);
  patch(navigator, 'locks', locks);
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
  // 시작할 때 다른 창에서 남은 자동 저장본 알림(registerAutosaveCommands)
  await vi.waitFor(() => expect(vi.mocked(toast).mock.calls.some((c) => String(c[0]).startsWith('복구할 수 있는 도면이'))).toBe(true));
  startToasts = vi.mocked(toast).mock.calls.map((c) => String(c[0]));
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  const opened = await app.openFile('tabs.dxf', b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, 'sample');
  expect(opened).toBeTruthy();
  st = opened as DocState;
  await quiet();
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  // 남은 상자(실패한 시험이 연 관리자 등)를 문서가 있을 때 걷는다 — 상자 감시자(MutationObserver)가 환경을 거둔 뒤 돌지 않게(resize375 꼴)
  document.body.replaceChildren();
  await quiet();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

afterEach(() => {
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
});

/** 명령행에 글을 넣고 Enter */
function enter(text: string): void {
  app.cmd.input.value = text;
  app.cmd.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
}
/** 다른 탭이 쓴 것처럼(이 탭의 길을 거치지 않고) */
function otherTab(key: string, value: unknown): void {
  localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
}
const stored = (key: string): unknown => JSON.parse(localStorage.getItem(key) ?? 'null');
/** 이 창 기억까지 지운다 */
function clean(...keys: string[]): void {
  for (const k of keys) prefstore.prefSet(k, null);
}
type Field = { key: string; value?: unknown };
/** 다음 form 하나: 열린 동안 other(다른 탭)가 쓰고, 사용자는 보인 값에서 change만 바꿔 확인 */
function nextForm(change: Record<string, unknown>, other?: () => void): void {
  vi.mocked(form).mockImplementationOnce(async (_title, fields) => {
    other?.();
    return { ...Object.fromEntries((fields as Field[]).map((f) => [f.key, f.value])), ...change } as Record<string, string | number | boolean>;
  });
}
/** 명령을 돌려 steps를 하고 끝낸다(남은 물음은 취소) */
async function during(name: string, arg: string | undefined, steps: () => Promise<void>): Promise<void> {
  const run = app.run(name, arg);
  await quiet();
  await steps();
  app.cancel(true);
  await quiet();
  await run;
}

// ---------------------------------------------------------------------------
// 가) 묶음 값
// ---------------------------------------------------------------------------

describe('가) 묶음 값 — 쓰기 직전 다시 읽어 이 탭이 바꾼 칸만 얹는다(다른 탭이 바꾼 칸을 지우지 않음)', () => {
  it('합치기 도우미(prefstore mergeChanged·prefMerge): 칸마다·안쪽 객체·글 목록은 모음, 탭 하나면 after 그대로', () => {
    const { mergeChanged, prefMerge } = prefstore as unknown as {
      mergeChanged?: <T>(now: unknown, before: T, after: T) => T;
      prefMerge?: <T>(key: string, before: T, after: T) => T;
    };
    expect(typeof mergeChanged, 'mergeChanged가 없다(380차 전)').toBe('function');
    expect(typeof prefMerge, 'prefMerge가 없다(380차 전)').toBe('function');
    // 이 탭: a 1 → 3, c.x 1 → 2 / 다른 탭: b 1 → 2
    expect(mergeChanged!({ a: 1, b: 2, c: { x: 1, y: 1 } }, { a: 1, b: 1, c: { x: 1, y: 1 } }, { a: 3, b: 1, c: { x: 2, y: 1 } })).toEqual({ a: 3, b: 2, c: { x: 2, y: 1 } });
    // 칸을 지운 것도 이 탭이 바꾼 칸
    expect(mergeChanged!({ a: 1, b: 2 }, { a: 1, b: 1 }, { b: 1 })).toEqual({ b: 2 });
    // 글 목록(모음): 이 탭은 a를 빼고 d를 더함, 다른 탭은 b를 빼고 c를 더함
    expect(mergeChanged!(['a', 'c'], ['a', 'b'], ['b', 'd'])).toEqual(['d', 'c']);
    // 바꾼 것이 없으면 다른 탭 값 그대로, 저장소가 비었거나 다른 꼴이면 after
    expect(mergeChanged!({ a: 9 }, { a: 1 }, { a: 1 })).toEqual({ a: 9 });
    expect(mergeChanged!(undefined, { a: 1 }, { a: 2 })).toEqual({ a: 2 });
    expect(mergeChanged!(5, { a: 1 }, { a: 2 })).toEqual({ a: 2 });
    // 탭 하나(저장소 = before): after 그대로
    const before = { x: 1, list: ['p'], o: { k: true } };
    const after = { x: 2, list: ['p', 'q'], o: { k: false } };
    expect(mergeChanged!(structuredClone(before), before, after)).toEqual(after);
    const K = 'opencad.t380.merge';
    otherTab(K, { x: 1, y: 7 });
    expect(prefMerge!(K, { x: 1, y: 1 }, { x: 4, y: 1 })).toEqual({ x: 4, y: 7 });
    expect(stored(K)).toEqual({ x: 4, y: 7 });
    clean(K);
  });

  it('util2-ui loadPref: 한 번 읽은 뒤 다른 탭이 바꾼 값을 읽는다(380차 전 — 창 기억이 옛 값을 돌려줌) — 그 위에 한 칸 얹기도 다른 칸을 지키고', () => {
    const K = 'opencad.t380.qc';
    otherTab(K, { history: [], vars: {} });
    expect(loadPref(K, { history: [] as unknown[], vars: {} as Record<string, number> })).toEqual({ history: [], vars: {} });
    otherTab(K, { history: [], vars: { x: 1 } });
    const s = loadPref(K, { history: [] as unknown[], vars: {} as Record<string, number> });
    expect(s.vars, '다른 탭이 저장한 변수').toEqual({ x: 1 });
    // QuickCalc 기록 꼴(util2-misc pushHistory — 쓰기 직전 읽고 한 칸 얹기)
    savePref(K, { ...s, history: [{ expr: '1+1', result: '2' }] });
    expect(stored(K)).toEqual({ history: [{ expr: '1+1', result: '2' }], vars: { x: 1 } });
    clean(K);
  });

  it('도면층 상태 옵션(layerstate-core): 이 탭이 한 칸을 바꿔도 다른 탭이 바꾼 칸이 남는다', () => {
    const K = 'opencad.layerstate.options';
    otherTab(K, { offMissing: false });
    expect(layerStateOptions().offMissing).toBe(false);
    otherTab(K, { offMissing: true });
    setLayerStateOptions({ hideXref: true });
    expect(stored(K)).toMatchObject({ offMissing: true, hideXref: true });
    clean(K);
  });

  it('MATCHPROP 특성 설정(editcmds): 연 때 설정에서 바꾼 특성만 — 다른 탭이 끈 특성이 남는다', () => {
    const K = 'opencad.matchprop.off';
    otherTab(K, []);
    const on = matchSettings();
    otherTab(K, ['color']);
    const next = new Set(on);
    next.delete('layer');
    (setMatchSettings as (on: ReadonlySet<string>, before?: ReadonlySet<string>) => void)(next, on);
    expect(new Set(stored(K) as string[])).toEqual(new Set(['color', 'layer']));
    clean(K);
  });

  it('AUTOCONSTRAIN 설정(S): 대화 상자를 연 동안 다른 탭이 바꾼 각도 공차가 남는다', async () => {
    const K = 'opencad.autoconstrain';
    clean(K);
    nextForm({ dist: 2 }, () => otherTab(K, { ...AUTO_DEFAULTS, angleTol: 5 }));
    await during('AUTOCONSTRAIN', undefined, async () => {
      enter('S');
      await vi.waitFor(() => expect(localStorage.getItem(K)).not.toBeNull());
      await vi.waitFor(() => expect(stored(K)).toMatchObject({ distTol: 2 }));
    });
    expect(stored(K)).toMatchObject({ distTol: 2, angleTol: 5 });
    clean(K);
  });

  it('TXT2MTXT 설정(SE): 다른 탭이 바꾼 줄 정렬이 남는다 · 탭 하나면 고른 값 그대로', async () => {
    const K = 'opencad.txt2mtxt';
    clean(K);
    nextForm({ wordWrap: true }, () => otherTab(K, { combine: true, order: 'selection', wordWrap: false }));
    await during('TXT2MTXT', undefined, async () => {
      enter('SE');
      await vi.waitFor(() => expect(stored(K)).toMatchObject({ wordWrap: true }));
    });
    expect(stored(K)).toEqual({ combine: true, order: 'selection', wordWrap: true });
    // 보통(다른 탭 없음): 고른 값 그대로
    clean(K);
    nextForm({ combine: false });
    await during('TXT2MTXT', undefined, async () => {
      enter('SE');
      await vi.waitFor(() => expect(localStorage.getItem(K)).not.toBeNull());
    });
    expect(stored(K)).toEqual({ combine: false, order: 'position', wordWrap: false });
    clean(K);
  });

  it('ETRANSMIT 설정: 전송 대화 상자를 연 동안 다른 탭이 바꾼 폴더 유형이 남는다', async () => {
    const K = 'opencad.etransmit';
    clean(K);
    const run = app.run('ETRANSMIT');
    await vi.waitFor(() => expect(document.querySelector('.et-dlg')).not.toBeNull());
    otherTab(K, { ...DEFAULT_SETTINGS, folder: 'flat' });
    const dlg = document.querySelector('.et-dlg')!;
    const rep = [...dlg.querySelectorAll('label')].find((l) => l.textContent?.includes('전송 보고서(.txt)를 패키지에 넣기'))!.querySelector('input') as HTMLInputElement;
    rep.click();
    const back = dlg.closest('.dialog-back') ?? document.body;
    [...back.querySelectorAll('button')].find((b) => b.textContent === '확인')!.click();
    await vi.waitFor(() => expect(stored(K)).toMatchObject({ report: false }));
    await run;
    await quiet();
    expect(stored(K)).toEqual({ ...DEFAULT_SETTINGS, folder: 'flat', report: false });
    clean(K);
  });

  it('REFEDIT 설정: 참조 편집 대화 상자를 연 동안 다른 탭이 바꾼 칸이 남는다', async () => {
    const K = 'opencad.refedit';
    clean(K);
    // 정의가 없는 블록의 참조: 대화 상자는 뜨고(설정을 남김) 고른 수준은 「블록 정의를 찾을 수 없습니다」로 끝난다 — 참조 편집 세션을 열지 않는다
    const ms = st.doc.blocks.get(MODEL_SPACE)!;
    const ins = insert(st.session!.newHandle(), 'NODEF380', 0, 0);
    ins.owner = ms.recordHandle;
    ms.entities.push(ins);
    st.doc.entityIndex.set(ins.handle, ins);
    vi.mocked(refEditDialog).mockImplementationOnce(async (_levels, settings, mode) => {
      otherTab(K, { settings: { ...settings, attdefs: true }, mode });
      return { index: 0, mode, settings: { ...settings, unique: !settings.unique } };
    });
    try {
      await app.run('REFEDIT', `${ins.handle}@0,0`);
      await quiet();
      expect(vi.mocked(refEditDialog)).toHaveBeenCalled();
      expect(stored(K)).toMatchObject({ settings: { unique: false, attdefs: true, lock: true }, mode: 'auto' });
    } finally {
      ms.entities.splice(ms.entities.indexOf(ins), 1);
      st.doc.entityIndex.delete(ins.handle);
    }
    clean(K);
  });

  it('ALIASEDIT: 다른 탭이 그 사이 더한 별칭을 이 탭의 확인이 지우지 않는다', async () => {
    clean(ALIAS_KEY);
    vi.mocked(resultDialog).mockImplementationOnce(async (_title, body, opt) => {
      otherTab(ALIAS_KEY, { set: { ZZ380: 'LINE' }, removed: [] });
      (body.querySelector('input[aria-label="별칭"]') as HTMLInputElement).value = 'QQ380';
      (body.querySelector('input[aria-label="명령"]') as HTMLInputElement).value = 'CIRCLE';
      [...body.querySelectorAll('button')].find((b) => b.textContent === '추가·편집')!.click();
      return opt.submit() as never;
    });
    await app.run('ALIASEDIT');
    await quiet();
    expect(stored(ALIAS_KEY)).toMatchObject({ set: { ZZ380: 'LINE', QQ380: 'CIRCLE' } });
    app.setAlias('QQ380', null);
    clean(ALIAS_KEY);
  });

  it('OPTIONS: 대화 상자를 연 동안 다른 탭이 바꾼 값(PICKFIRST·SAVETIME)을 바꾸지 않은 칸으로 되돌리지 않는다 — 바꾼 칸은 씀', async () => {
    const keys = ['opencad.sysvar.PICKFIRST', 'opencad.savetime', 'opencad.sysvar.CURSORSIZE'];
    clean(...keys);
    vi.mocked(resultDialog).mockImplementationOnce(async (_title, body, opt) => {
      otherTab('opencad.sysvar.PICKFIRST', '0');
      otherTab('opencad.savetime', '3');
      (body.querySelector('input[aria-label="십자선 크기"]') as HTMLInputElement).value = '50';
      return opt.submit() as never;
    });
    await app.run('OPTIONS');
    await quiet();
    expect(keys.map((k) => localStorage.getItem(k))).toEqual(['0', '3', '50']);
    clean(...keys);
    // 보통(다른 탭 없음): 확인 뒤 읽는 값은 보인 값·바꾼 값 그대로
    vi.mocked(resultDialog).mockImplementationOnce(async (_title, body, opt) => {
      (body.querySelector('input[aria-label="십자선 크기"]') as HTMLInputElement).value = '40';
      return opt.submit() as never;
    });
    await app.run('OPTIONS');
    await quiet();
    expect(localStorage.getItem('opencad.sysvar.CURSORSIZE')).toBe('40');
    clean(...keys);
  });

  it('PLOTSTAMP: 다른 탭이 바꾼 스탬프 필드가 남는다 · PLOT 「플롯 스탬프 켜기」도 옛 기억 전체로 쓰지 않는다', async () => {
    const K = 'opencad.plotstamp';
    clean(K);
    nextForm({ on: true }, () => otherTab(K, { ...DEFAULT_STAMP, layout: false }));
    await app.run('PLOTSTAMP');
    await quiet();
    expect(stored(K)).toMatchObject({ on: true, layout: false });
    // PLOT 대화 상자의 켜기(setPlotStampOn — 이 탭은 기억(cached)이 있다)
    expect(plotStampSettings().on).toBe(true);
    otherTab(K, { ...(stored(K) as object), drawing: false });
    setPlotStampOn(false);
    expect(stored(K)).toMatchObject({ on: false, layout: false, drawing: false });
    clean(K);
  });

  it('펜 표(CTB) 목록: 다른 탭이 그 뒤 불러온 표를 이 탭이 표 하나 더할 때 지우지 않는다', () => {
    const K = 'opencad.ctb';
    ctbList();
    otherTab(K, [{ name: 'other380', pens: [] }]);
    addCtb({ name: 'mine380', pens: [] });
    expect((stored(K) as { name: string }[]).map((t) => t.name).sort()).toEqual(['mine380', 'other380']);
    clean(K);
  });

  it('보기 모드 스냅(mobileview): 보기 모드에 있는 동안 다른 탭이 켠 스냅을 이 탭 칩 한 번이 지우지 않는다', () => {
    const K = 'opencad-dwgdxf.mobile-snaps';
    otherTab(K, 'end');
    expect(readViewSnaps()).toEqual(['end']);
    otherTab(K, 'end,cen');
    storeViewSnaps(['end', 'mid']);
    expect(new Set(localStorage.getItem(K)!.split(','))).toEqual(new Set(['end', 'cen', 'mid']));
    clean(K);
  });
});

// ---------------------------------------------------------------------------
// 나) IndexedDB — 자동 저장 복구·최근 문서·연결
// ---------------------------------------------------------------------------

describe('나) 자동 저장 복구 — 살아 있는 다른 탭의 자동 저장본은 「복구할 도면」이 아니다', () => {
  const rows = () => fakeIdb.dbs.get('opencad-recovery')!.stores.get('docs')!.rows;
  const managerRows = () => [...document.querySelectorAll('.recovery tbody tr')].map((r) => r.textContent ?? '');
  async function openManager(): Promise<string[]> {
    await app.run('DRAWINGRECOVERY');
    await vi.waitFor(() => expect(document.querySelector('.recovery')).not.toBeNull());
    await quiet();
    return managerRows();
  }

  it('시작 알림은 꺼진 탭의 것만 세고, 이 탭은 살아 있는 동안 잠금을 쥔다', () => {
    expect(startToasts).toContain('복구할 수 있는 도면이 1개 있습니다. DRAWINGRECOVERY로 여십시오.');
    expect(locks.request.mock.calls.some((c) => String(c[0]).startsWith(ALIVE))).toBe(true);
  });

  it('Web Locks를 물을 수 없으면 전처럼 모두 보인다(보통 — 꺼진 탭 복구는 그대로)', async () => {
    queryFails = true;
    try {
      const list = await openManager();
      expect(list.length).toBe(2);
    } finally {
      queryFails = false;
      await app.run('DRAWINGRECOVERYHIDE');
    }
  });

  it('DRAWINGRECOVERY 목록·모두 삭제: 살아 있는 탭의 것은 넣지 않고 지우지 않는다', async () => {
    const list = await openManager();
    expect(list.length).toBe(1);
    expect(list[0]).toContain('dead.dxf');
    [...document.querySelectorAll('button')].find((b) => b.textContent === '모두 삭제')!.click();
    await vi.waitFor(() => expect([...document.querySelectorAll('.dialog')].some((d) => d.textContent?.includes('자동 저장본 1개를 모두 지울까요?'))).toBe(true));
    const confirm = [...document.querySelectorAll('.dialog')].find((d) => d.textContent?.includes('자동 저장본 1개를 모두 지울까요?'))!;
    [...confirm.querySelectorAll('button')].find((b) => b.textContent === '삭제')!.click();
    await vi.waitFor(() => expect(rows().has(DEAD)).toBe(false));
    expect(rows().has(LIVE)).toBe(true);
    await app.run('DRAWINGRECOVERYHIDE');
  });

  it('자동 저장은 탭마다 열쇠 — 이 탭의 자동 저장이 다른 탭 것을 덮지 않는다(통과)', async () => {
    const live = rows().get(LIVE);
    st.session!.dirty = true;
    try {
      expect(await autosaveNow(app)).toBe(1);
      const mine = [...rows().keys()].filter((k) => String(k).endsWith(`-${st.docId}`) && k !== LIVE);
      expect(mine.length).toBe(1);
      expect(rows().get(LIVE)).toBe(live);
    } finally {
      st.session!.dirty = false;
      forgetRecovery(st);
      await quiet();
    }
  });
});

describe('나) 최근 문서·연결 — 두 저장소 객체가 같은 가짜 IndexedDB를 차례를 섞어 쓴다(통과 확인)', () => {
  it('넘침 정리는 직전에 다시 읽어 다른 탭이 방금 남긴 기록을 지우지 않고, 다른 탭이 지운 기록을 열면 「찾지 못해 목록에서 지웠습니다」', async () => {
    const a = new RecentStore();
    const b = new RecentStore();
    await a.clear();
    for (let i = 0; i < 8; i++) await a.add(`a${i}.dxf`, new ArrayBuffer(10 + i));
    await b.add('b.dxf', new ArrayBuffer(99));
    await a.add('a8.dxf', new ArrayBuffer(30));
    const list = await a.list();
    expect(list.length).toBe(8);
    expect(list.map((e) => e.name)).toContain('b.dxf');
    // 다른 탭이 지운 기록을 이 탭 화면에서 연다
    const id = list.find((e) => e.name === 'b.dxf')!.id;
    await b.remove(id);
    vi.mocked(toast).mockClear();
    const shell = app.ui as unknown as { openRecent(id: string): Promise<boolean> };
    expect(await shell.openRecent(id)).toBe(false);
    expect(vi.mocked(toast).mock.calls.map((c) => c[0])).toContain('저장해 둔 파일을 찾지 못해 목록에서 지웠습니다.');
    await quiet();
    await a.clear();
  });

  it('연결은 일마다 닫는다 — 쉬는 연결이 없어 새 판 탭의 판 올리기(versionchange)를 막지 않는다', async () => {
    await quiet();
    expect(fakeIdb.openConnections()).toBe(0);
  });
});
