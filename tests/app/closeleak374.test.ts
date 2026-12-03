// @vitest-environment jsdom
/**
 * 374차: 닫은 도면 메모리 남음 감사(STEP 260·SKP 262·NC 246차와 같은 주제 — 368차 워커 쪽 문서 닫기의 메인 쪽 짝) + 373차가 남긴 명령 밖 `void import().then` 넷.
 * 표는 docs/CHANGELOG.md 374차 절.
 * 가) 도면 A를 열어 고르기·명령 하나(LINE)·특성 팔레트·배치 탭·도면 비교를 한 번씩 쓰고, 도면 B를 열어 탭을 오간 뒤 A를 닫으면
 *     App(과 내보낸 지금 비교·외부 참조 비교·글 편집기)에서 닿는 것을 따라가는 걸음(넓이 우선, 본 것은 Set, 한도 20만 객체)이 A의 DocState·CadDocument·
 *     편집 세션·장면(SpaceScene·편집 덧그림)에 닿지 않고, A와 비교가 올린 GPU 버퍼를 모두 놓는다(가짜 그리기 틀의 upload·dispose 셈).
 *     gc는 부르지 않는다 — 닿는가·놓았는가만. 걸음은 DOM 마디·window·그리기 틀·엔진 클라이언트 안과 닫힌 함수(약속·시계·듣개)는 따라가지 못한다(셈만 적는다).
 *     모듈 안 변수는 걸음 밖 — CHANGELOG 표의 코드 읽기 줄. 그 가운데 남던 하나(뷰포트 최대화 상태 viewtools-vpmax maxed — 최대화한 채 닫으면
 *     다음 VPMAX·VPMIN까지 닫은 도면을 쥠)는 내보낸 읽기 maximized(A)로 본다(374차가 고침).
 * 나) 명령 밖 `void import(…).then` 넷(두 번 누르기의 표 빈 셀·표·문자 편집, Ctrl+H 고르기 방식)이 조각을 받지 못해도(오프라인 첫 쓰기)
 *     잡히지 않은 거부 없이 명령 밖 실패 줄(app.reportFailure — 「오류: {0}」, 372차)로 알린다.
 * 진짜 시작 길(src/editor.ts startEditor — reentry372 꼴), 가짜 화면·글꼴·엔진(견본 도면 DXF를 읽고 장면은 빈 표시 목록). 가짜는 끝에 원래 서술자로.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { App } from '../../src/app/app';
import { activeCompare } from '../../src/app/compare';
import type { DocState } from '../../src/app/docstate';
import { activeEditor } from '../../src/app/textedit/editor';
import type { Shell } from '../../src/app/ui/shell';
import { maximized } from '../../src/app/viewtools-vpmax';
import { activeXCompare } from '../../src/app/xcompare';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** fail: 그 나눠 받은 모듈의 함수가 조각 받기 실패 글로 거부(던짐). table: 표로 볼 객체 핸들 */
const ctl = vi.hoisted(() => ({
  fail: '' as '' | 'tablecmds' | 'editcmds' | 'util2-select',
  table: '',
  /** 브라우저가 나눠 받은 조각을 받지 못할 때의 글(오프라인 첫 쓰기) */
  chunk: 'Failed to fetch dynamically imported module: /assets/chunk.js',
}));
/** 가짜 그리기 틀이 올린·놓은 GPU 장면 */
const gpu = vi.hoisted(() => ({ uploaded: new Set<object>(), disposed: new Set<object>(), n: 0 }));

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // GPU 버퍼를 세는 그리기 틀과, 진짜 화면처럼 지금 도면을 쥐는 setState
  class CountView extends FakeView {
    glCanvas = document.createElement('canvas');
    state: unknown = null;
    override renderer = {
      upload: () => {
        const g = { gpu: ++gpu.n };
        gpu.uploaded.add(g);
        return g;
      },
      dispose: (g: object | null) => void (g && gpu.disposed.add(g)),
      hideEntities(): void {},
      hideEntity(): void {},
      setImage(): void {},
      hasImage: () => false,
    };
    override setState(s?: unknown): void {
      this.state = s ?? null;
    }
    setLoadPreview(): void {}
    renderGL(): void {}
  }
  return { ...(await orig<object>()), CadView: CountView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 빈 표시 목록의 장면(가짜 그리기 틀이 GPU 버퍼 하나로 센다)
  const scene = () => ({
    list: { chunks: [], glyphs: {}, entities: [], minX: 0, minY: 0, maxX: 100, maxY: 100, xlines: [], xlineHandles: [] },
    styles: [],
    layers: [],
    layerIndex: [],
    warnings: [],
    ms: 0,
  });
  class SceneEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: scene() };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    override build(): Promise<never> {
      return Promise.resolve(scene()) as never;
    }
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SceneEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));
// 나눠 받는 모듈 셋: 그 함수가 조각 받기 실패 글로 거부한다(이미 받은 모듈의 동적 가져오기 자체를 실패시키려면 모듈 캐시를 흔들어야 해 다른 시험에 샌다 —
// 같은 `.then` 안의 같은 약속이라 받는 길은 같다, reentry372 꼴)
const chunkError = () => new TypeError(ctl.chunk);
vi.mock('../../src/app/tablecmds', async (orig) => {
  const real = await orig<typeof import('../../src/app/tablecmds')>();
  return {
    ...real,
    editTableCellAt: (...a: Parameters<typeof real.editTableCellAt>) => (ctl.fail === 'tablecmds' ? Promise.reject(chunkError()) : real.editTableCellAt(...a)),
    editTableAt: (...a: Parameters<typeof real.editTableAt>) => (ctl.fail === 'tablecmds' ? Promise.reject(chunkError()) : real.editTableAt(...a)),
  };
});
vi.mock('../../src/app/editcmds', async (orig) => {
  const real = await orig<typeof import('../../src/app/editcmds')>();
  return { ...real, editText: (...a: Parameters<typeof real.editText>) => (ctl.fail === 'editcmds' ? Promise.reject(chunkError()) : real.editText(...a)) };
});
vi.mock('../../src/app/util2-select', async (orig) => {
  const real = await orig<typeof import('../../src/app/util2-select')>();
  return {
    ...real,
    pickstyle: () => {
      if (ctl.fail === 'util2-select') throw chunkError();
      return real.pickstyle();
    },
  };
});
vi.mock('../../src/edit/table/entity', async (orig) => {
  const real = await orig<typeof import('../../src/edit/table/entity')>();
  return { ...real, isEditableTable: (x: Parameters<typeof real.isEditableTable>[0]) => (!!ctl.table && x?.handle === ctl.table) || real.isEditableTable(x) };
});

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

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);
const intervals: unknown[] = [];
const frames: FrameRequestCallback[] = [];
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.length; i++) for (const f of frames.splice(0)) f(0);
}
const offline = vi.fn(async () => {
  throw new TypeError('Failed to fetch');
});

const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();

let app: App;
let shell: Shell;
let print: MockInstance;
const errs = () => print.mock.calls.filter((c) => c[1] === 'err').map((c) => String(c[0]));
const busy = () => (shell as unknown as { busy: HTMLElement }).busy;

beforeAll(async () => {
  // 명령·여는 길·두 번 누르기가 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([
    import('../../src/app/refs'),
    import('../../src/app/shxfonts'),
    import('../../src/app/tablecmds'),
    import('../../src/app/editcmds'),
    import('../../src/app/util2-select'),
  ]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', offline);
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  const si = globalThis.setInterval;
  for (const o of new Set<object>([globalThis, window])) patch(o, 'setInterval', (f: () => void, ms?: number) => (intervals.push(si(f, ms)), intervals.at(-1)));
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  patch(globalThis, 'cancelAnimationFrame', () => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  shell = app.ui as unknown as Shell;
  await settle();
  print = vi.spyOn(app.cmd, 'print');
});

afterAll(async () => {
  ctl.fail = '';
  ctl.table = '';
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  flushFrames();
  document.body.replaceChildren();
  for (const id of intervals) clearInterval(id as never);
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

beforeEach(() => {
  ctl.fail = '';
  ctl.table = '';
  print.mockClear();
  unhandled.length = 0;
});

// ---------------------------------------------------------------------------
// 닿는 것 따라가기(도달 가능성)
// ---------------------------------------------------------------------------

/** 걸음이 안을 보지 않는 것: DOM 마디·window·이벤트(jsdom 겉 객체 포함), 형식 배열·버퍼, 약한 모음, 약속 */
function opaque(o: object): boolean {
  if (o === globalThis || o instanceof EventTarget || o instanceof Event) return true;
  if (ArrayBuffer.isView(o) || o instanceof ArrayBuffer || o instanceof WeakMap || o instanceof WeakSet || o instanceof WeakRef || o instanceof Promise) return true;
  // jsdom 겉 객체(스타일·위치·기록 등 — 안쪽 구현으로 문서 전체에 닿는다)
  return Object.getOwnPropertySymbols(o).some((s) => s.description === 'impl' || s.description === 'wrapper');
}

interface Reach {
  /** 본 객체 수(함수 포함) */
  seen: number;
  /** 만난 함수 — 닫힌 함수가 잡은 것은 따라가지 못한다 */
  functions: number;
  /** 한도를 넘어 다 보지 못함(실패가 아니라 「한도」) */
  capped: boolean;
  /** 닿은 과녁과 그 길 */
  hits: string[];
}

/** 뿌리에서 닿는 것을 넓이 우선으로 따라간다: 객체 자기 속성(값 — 읽기 함수는 부르지 않음)·Map 열쇠와 값·Set 값·배열 */
function reach(roots: [string, unknown][], targets: Map<object, string>, skip: Set<object>, limit = 200_000): Reach {
  const seen = new Set<object>();
  const from = new Map<object, [object | null, string]>();
  const queue: object[] = [];
  const hits: string[] = [];
  let functions = 0;
  const pathOf = (o: object): string => {
    const parts: string[] = [];
    for (let at: object | null = o, n = 0; at && n < 60; n++) {
      const [up, key]: [object | null, string] = from.get(at)!;
      parts.unshift(key);
      at = up;
    }
    return parts.join('');
  };
  const add = (v: unknown, up: object | null, key: string): void => {
    if (v === null || (typeof v !== 'object' && typeof v !== 'function')) return;
    const o = v as object;
    if (seen.has(o)) return;
    seen.add(o);
    if (typeof v === 'function') {
      functions++;
      return;
    }
    if (skip.has(o) || opaque(o)) return;
    from.set(o, [up, key]);
    const t = targets.get(o);
    if (t) {
      hits.push(`${t} ← ${pathOf(o)}`);
      return;
    }
    queue.push(o);
  };
  for (const [name, r] of roots) add(r, null, name);
  let capped = false;
  for (let i = 0; i < queue.length; i++) {
    if (seen.size > limit) {
      capped = true;
      break;
    }
    const o = queue[i]!;
    if (o instanceof Map) {
      let n = 0;
      for (const [k, v] of o) {
        add(k, o, `.keys[${n}]`);
        add(v, o, `.get(${typeof k === 'string' ? JSON.stringify(k.slice(0, 40)) : `#${n}`})`);
        n++;
      }
    } else if (o instanceof Set) {
      let n = 0;
      for (const v of o) add(v, o, `.values[${n++}]`);
    }
    const list = Array.isArray(o);
    for (const k of Reflect.ownKeys(o)) {
      const d = Object.getOwnPropertyDescriptor(o, k);
      if (d && 'value' in d) add(d.value, o, list && typeof k === 'string' && /^\d+$/.test(k) ? `[${k}]` : `.${String(k)}`);
    }
  }
  return { seen: seen.size, functions, capped, hits };
}

/** 열린 도면의 장면·덧그림이 쥔 GPU 버퍼(놓지 않아야 맞는 것) */
function liveGpu(): Set<object> {
  const live = new Set<object>();
  for (const d of app.docs) {
    for (const s of d.scenes.values()) live.add(s.gpu);
    for (const e of d.edits.values()) if (e.overlay) live.add(e.overlay.gpu);
    for (const v of d.ltVariants.values()) live.add(v.scene.gpu);
  }
  return live;
}

// ---------------------------------------------------------------------------
// 가) 닫은 도면 A
// ---------------------------------------------------------------------------

describe('가) 닫은 도면은 앱에서 닿지 않고 GPU 버퍼를 놓는다', () => {
  it('A에서 고르기·LINE·특성 팔레트·배치 탭·비교를 쓰고 B를 열어 탭을 오간 뒤 A를 닫으면 A의 DocState·문서·편집 세션·장면에 닿지 않는다', async () => {
    gpu.uploaded.clear();
    gpu.disposed.clear();
    const A = (await app.openFile('a.dxf', sample.slice(0), 'sample')) as DocState;
    expect(A, '도면 A').toBeTruthy();
    await settle();
    // 고르기 + 특성 팔레트
    const line = [...A.doc.entityIndex.values()].find((e) => e.type === 'LINE')!;
    app.setSelection([line.handle]);
    shell.openPalette('props');
    await settle();
    // 명령 하나(LINE — 명령 취소 줄·마지막 점·최근 입력·편집 덧그림)
    const run = app.run('LINE');
    for (const t of ['0,0', '10,10', '']) {
      await settle();
      app.submitInput(t);
    }
    await run;
    await settle();
    expect(A.session.dirty, 'LINE이 A를 고침').toBe(true);
    // 배치 탭 한 번(배치 장면)
    const paper = A.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE)!;
    await app.setSpace(tableKey(paper.blockName));
    await app.setSpace(MODEL_SPACE);
    // 모형 타일 뷰포트(VPORTS로 나눈 꼴)를 최대화한 채 둔다(VPMAX — 최대화 상태는 모듈 안 Map이라 걸음 밖: maximized(A)로 본다)
    const tile = (x0: number, x1: number) => ({ ll: { x: x0, y: 0 }, ur: { x: x1, y: 1 }, cam: null, prev: [] });
    A.tiles = { list: [tile(0, 0.5), tile(0.5, 1)], active: 0 };
    await app.run('VPMAX');
    expect(maximized(A)?.kind, '타일 뷰포트 최대화').toBe('tiles');
    // 도면 B를 열고 탭을 오간다
    const B = (await app.openFile('b.dxf', sample.slice(0), 'sample')) as DocState;
    expect(B, '도면 B').toBeTruthy();
    for (const d of [A, B, A]) app.activate(d);
    await settle();
    // 도면 비교 한 번(A와 열린 B) — 연 채로 A를 닫는다(세션이 스스로 끝나야 함)
    await app.run('-COMPARE', 'b.dxf');
    await settle();
    expect(activeCompare()?.st, 'A를 비교 중').toBe(A);
    shell.openPalette('props');
    await settle();
    expect(gpu.uploaded.size, '올린 GPU 버퍼(장면·덧그림·비교)').toBeGreaterThan(3);

    const targets = new Map<object, string>([
      [A, 'A DocState'],
      [A.doc, 'A CadDocument'],
      [A.session, 'A 편집 세션'],
    ]);
    const gpuA: object[] = [];
    for (const [k, s] of A.scenes) {
      targets.set(s, `A 장면 ${k}`);
      gpuA.push(s.gpu);
    }
    for (const [k, e] of A.edits) if (e.overlay) targets.set(e.overlay, `A 편집 덧그림 ${k}`), gpuA.push(e.overlay.gpu);
    expect(gpuA.length, 'A의 모형·배치 장면').toBeGreaterThanOrEqual(2);

    expect(await app.close(A, true)).toBe(true);
    await settle();
    // 비교 세션은 0.25초 시계가 닫은 도면을 보고 끝낸다(compare-session tick)
    await vi.waitFor(() => expect(activeCompare(), '비교가 끝남').toBeNull(), { timeout: 3000, interval: 50 });
    await settle();
    flushFrames();
    expect(app.docs).toEqual([B]);
    expect(app.active).toBe(B);

    const r = reach(
      [
        ['app', app],
        ['activeCompare()', activeCompare()],
        ['activeXCompare()', activeXCompare()],
        ['activeEditor()', activeEditor()],
      ],
      targets,
      new Set<object>([app.view.renderer as object, app.engine as object]),
    );
    // jsdom 환경의 console은 시험 기록에 남지 않아 표준 출력에 바로 쓴다(보고에 옮길 셈)
    process.stdout.write(`374차 걸음: 본 객체 ${r.seen}개(닫힌 함수 ${r.functions}개 — 따라가지 못함)${r.capped ? ' · 한도(20만)에 닿아 다 보지 못함' : ''}\n`);
    expect(r.seen, '걸음이 열린 B·앱 상태를 따라감').toBeGreaterThan(5000);
    expect(r.hits, '닫은 도면 A에 닿는 길').toEqual([]);
    expect(maximized(A), '닫은 도면의 뷰포트 최대화 상태(viewtools-vpmax maxed — 걸음 밖 모듈 Map)').toBeNull();
    // GPU: A의 장면·덧그림과 비교가 올린 버퍼를 모두 놓았다(열린 B의 것만 남음)
    for (const g of gpuA) expect(gpu.disposed.has(g), 'A 장면의 GPU 버퍼를 놓음').toBe(true);
    const live = liveGpu();
    const kept = [...gpu.uploaded].filter((g) => !gpu.disposed.has(g) && !live.has(g));
    expect(kept.length, '놓지 않은 GPU 버퍼(열린 도면 밖)').toBe(0);
    expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
    expect(busy().hidden, '바쁨 막이 남지 않음').toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 나) 명령 밖 void import 넷
// ---------------------------------------------------------------------------

describe('나) 명령 밖 `void import().then` 넷이 조각을 받지 못해도 잡히지 않은 거부 없이 명령행에 알린다', () => {
  // 조각 받기 실패는 「오류: Failed to fetch …」(영어 원문) 대신 이미 있는 안내 글 한 줄(412차 — openerror.ts failureLine)
  const FAIL = '인터넷 연결을 확인한 뒤 페이지를 새로 고치십시오.';
  const dblclick = (h: string | null) => {
    // 그 자리에서 고르는 객체(가짜 화면에는 객체 상자가 없다)
    patch(app, 'picker', () => ({ pick: () => h, geometry: () => ({ segs: [] }) }));
    const events = (app.view as unknown as { events: Record<string, (...a: unknown[]) => void> }).events;
    events.dblclick!({ x: 5, y: 5 }, { x: 5, y: 5 });
  };
  const open = async () => {
    if (!app.docs.length) await app.openFile('c.dxf', sample.slice(0), 'sample');
    await settle();
    return app.active!;
  };

  it('두 번 누르기 — 표 빈 셀(app 3057 editTableCellAt)', async () => {
    await open();
    ctl.fail = 'tablecmds';
    dblclick(null);
    await settle();
    expect(unhandled, '잡히지 않은 거부').toEqual([]);
    expect(errs()).toEqual([FAIL]);
  });

  it('두 번 누르기 — 표(app 3066 editTableAt)', async () => {
    const st = await open();
    const e = [...st.doc.entityIndex.values()].find((x) => x.type === 'LINE')!;
    ctl.table = e.handle;
    ctl.fail = 'tablecmds';
    dblclick(e.handle);
    await settle();
    expect(unhandled, '잡히지 않은 거부').toEqual([]);
    expect(errs()).toEqual([FAIL]);
  });

  it('두 번 누르기 — 속성 블록의 문자 편집(app 3093 editText)', async () => {
    const st = await open();
    // 문자·치수는 TEXTEDIT 고리(editcmds 330)가 먼저 맡는다 — 이 길은 바꿀 수 있는 속성이 든 블록 참조
    const e = [...st.doc.entityIndex.values()].find((x) => x.type === 'INSERT' && x.attribs.some((a) => !(a.attFlags & 2)))!;
    expect(e, '견본 도면의 속성 든 블록 참조').toBeTruthy();
    ctl.fail = 'editcmds';
    dblclick(e.handle);
    await settle();
    expect(unhandled, '잡히지 않은 거부').toEqual([]);
    expect(errs()).toEqual([FAIL]);
  });

  it('Ctrl+H 고르기 방식 켜고 끄기(app 3308 pickstyle)', async () => {
    await open();
    ctl.fail = 'util2-select';
    (app as unknown as { ctrlKey(a: unknown, inCmd: boolean): void }).ctrlKey({ toggle: 'pickstyle' }, false);
    await settle();
    expect(unhandled, '잡히지 않은 거부').toEqual([]);
    expect(errs()).toEqual([FAIL]);
  });

  it('대조: 조각을 받으면 그대로(Ctrl+H는 「<그룹 …>」 줄, 오류 줄 0)', async () => {
    await open();
    (app as unknown as { ctrlKey(a: unknown, inCmd: boolean): void }).ctrlKey({ toggle: 'pickstyle' }, false);
    await settle();
    (app as unknown as { ctrlKey(a: unknown, inCmd: boolean): void }).ctrlKey({ toggle: 'pickstyle' }, false);
    await settle();
    expect(errs()).toEqual([]);
    expect(print.mock.calls.map((c) => String(c[0])).filter((t) => t.startsWith('<그룹'))).toHaveLength(2);
  });
});
