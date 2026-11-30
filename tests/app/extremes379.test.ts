// @vitest-environment jsdom
/**
 * 379차: 끝값 장면 견딤 감사(SKP 267·NC 251·STEP 265차와 같은 주제 — 빈·아주 작은·아주 큰·원점에서 먼 도면). 표는 docs/CHANGELOG.md 379차 절.
 * 망가지지는 않았지만 끝에 있는 도면 — 빈 도면(AutoCAD는 $EXTMIN 1e20·$EXTMAX −1e20), 점 하나·길이 0인 선(범위 크기 0), 0.001·1e9 단위,
 * 지도 좌표(5e8~4e9)의 몇 mm 상세, 끝 시스템 변수(격자 간격 0·1e-9·1e9, $LIMMIN > $LIMMAX), 깨진 범위·각(NaN·Infinity·아주 큰 값) — 를 열어도
 * 가) 끝나지 않는 고리가 없다: 호 각을 2π씩 더하던 고리(CENTERMARK·DIMARC·DIMBREAK·극 배열 그립·필드 Angle·호 길이 치수 재기)는 아주 큰·무한 각에서
 *     끝나지 않았다(379차가 고침 — edit/geom/math turnUp: 한 바퀴 안은 고리와 같은 값, 그 밖은 2π 나머지).
 * 나) 범위 맞춤(진짜 CadView 카메라): 범위 크기 0이면 배율을 한도(1e12)로 보내지 않고 지금 배율 그대로 가운데만(379차가 고침), 0.001·1e9·먼 원점 상세는
 *     전과 같은 맞춤, 빈 도면은 기본 보기. 격자는 간격 0·1e-9·1e9·배율 끝에서도 화면당 한도 안(통과 확인). 한계 검사(LIMCHECK)는 쓸 수 없는 한계
 *     (뒤집힘·NaN·크기 0)를 없는 한계로(379차가 고침 — 전에는 모든 점이 「**한계 밖」).
 * 다) 값 글: 시스템 변수 글(SETVAR·변수 이름)·길이 글(formatLength)에 NaN·Infinity·JS 지수 꼴(1e+21)이 없다(379차가 고침 — AutoCAD 과학 꼴 1.0000E+21,
 *     유한하지 않으면 「-」). 1e9·0.001·먼 원점 좌표(ID·DIST)·빈 도면 STATUS는 그대로(통과 확인).
 * 재발 막기: src/app·src/edit에서 각을 2π씩 더하고 빼는 고리 줄(파일마다)이 표와 같다 — 새 자리는 turnUp으로.
 * 진짜 시작 길(src/editor.ts startEditor — timejump378 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음), 머리 변수는 메모리에서 바꾸고 되돌린다.
 * 카메라·격자는 진짜 CadView(vi.importActual — resize375 꼴, 그리기는 가짜 GL). 명령 흐름은 cmds2 harness(고르기는 핸들로).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { Picker } from '../../src/app/pick';
import type { SpaceScene } from '../../src/app/scene';
import { TextEngine } from '../../src/text/layout';
import { WORLD } from '../../src/app/ucs';
import { fitScale } from '../../src/app/vpzoom';
import { registerAnnot2Misc } from '../../src/app/annot2-misc';
import { registerDimCommands } from '../../src/app/dimcmds';
import type { ArcEntity, DimensionEntity, Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { formatLength, type UnitSettings } from '../../src/core/units';
import { makePrim, newVars } from '../../src/edit/constraint/prims';
import { objectProperty } from '../../src/edit/field/evaluate';
import * as gmath from '../../src/edit/geom/math';
import { dimMeasure } from '../../src/edit/geom/xannot';
import { startEditor } from '../../src/editor';
import { makeHarness, modelEntities } from '../cmds2/harness';
import { arc, ellipse } from '../edit/make';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 그리기 틀(GL) 대신: 무엇이든 받아 주는 빈 객체(resize375 꼴) */
const gl = vi.hoisted(() => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return { noop };
});
vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      return gl.noop;
    }
  },
}));
vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 앱은 가짜 화면. 카메라·격자 시험만 진짜 CadView(vi.importActual)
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
  // 워커 대신 DXF 읽기로 문서를 돌려준다(timejump378 꼴 — 장면은 짓지 않는다)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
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
// 대화 상자·메뉴는 진짜. 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const ROOT = process.cwd();
const TAU = 2 * Math.PI;
/** 고리가 끝나는지 보는 시간 한도(ms) — 고치기 전 호 시작 각 1e10 rad는 고리가 16억 번(수 초), 고친 뒤는 몇 ms */
const LOOP_MS = 300;
/** 아주 큰 호 시작 각(rad) — 깨진 파일 꼴(DXF 읽기는 각을 그대로 둔다) */
const BIG = 1e10;

const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

// 그리기 틀(rAF): 모아 두었다가 flushFrames로 돌린다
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

function press(target: EventTarget, init: KeyboardEventInit): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
}

let app: App;
let st: DocState;
const historyLines = () => app.cmd.historyText().split('\n');
/** 명령행에 글을 넣고 Enter */
async function typeCommand(text: string): Promise<void> {
  app.cmd.input.value = text;
  press(app.cmd.input, { key: 'Enter' });
  await quiet();
}
async function stop(): Promise<void> {
  press(app.cmd.input, { key: 'Escape' });
  await quiet();
}
/** 이 글들에 NaN·Infinity·JS 지수 꼴(1e+21 — AutoCAD 과학 꼴 1.0000E+21은 대문자)이 없다 */
const BAD = /NaN|Infinity|\de[+-]\d/;

/** 머리 변수를 잠시 바꾸고 되돌린다 */
async function withHeader(vals: Record<string, unknown>, f: () => Promise<void>): Promise<void> {
  const H = st.doc.header as unknown as Map<string, unknown>;
  const keep = Object.keys(vals).map((k) => [k, H.has(k), H.get(k)] as const);
  try {
    for (const [k, v] of Object.entries(vals)) H.set(k, v);
    await f();
  } finally {
    for (const [k, had, v] of keep) had ? H.set(k, v) : H.delete(k);
    await stop();
  }
}

beforeAll(async () => {
  // 여는 길·보기 모드 안내가 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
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
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  const opened = await app.openFile('extremes.dxf', b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, 'sample');
  expect(opened).toBeTruthy();
  st = opened as DocState;
  await quiet();
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

afterEach(() => {
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
});

// ---------------------------------------------------------------------------
// 가) 끝나지 않는 고리
// ---------------------------------------------------------------------------

/** 고리 꼴 그대로의 값(작은 각에서만 — 시험이 견줄 기준) */
function loopRef(a: number, strict: boolean): number {
  let x = a;
  while (strict ? x < 0 : x <= 0) x += TAU;
  return x;
}

/** 시작 각이 아주 큰 호(끝 각 0 — 중심각 고리가 −1e10부터 돈다) */
const bigArc = (): Entity => ({ ...arc(0, 0, 5, 0, 90), startAngle: BIG, endAngle: 0 }) as Entity;

describe('가) 호 각 고리 — 아주 큰·무한 각에서도 끝난다(379차가 고침)', () => {
  it('turnUp(edit/geom/math): 한 바퀴 안의 음수는 고리와 같은 값, 양수·NaN은 그대로, 아주 큰·무한 각은 고리 없이 2π 나머지·NaN', () => {
    const turnUp = (gmath as unknown as { turnUp?: (a: number, strict?: boolean) => number }).turnUp;
    expect(typeof turnUp, '새 도움 함수').toBe('function');
    for (const strict of [false, true]) {
      for (const a of [-0.5, -1, -3, -Math.PI, -TAU + 1e-9, -1e-15, 0, -0]) expect(turnUp!(a, strict), `${a} ${strict}`).toBe(loopRef(a, strict));
      for (const a of [-TAU, -7, -12.5, -100, -1e5]) expect(turnUp!(a, strict), `${a} ${strict}`).toBeCloseTo(loopRef(a, strict), 6);
      for (const a of [1e-12, 1, 7, 1e10]) expect(turnUp!(a, strict)).toBe(a);
      expect(Number.isNaN(turnUp!(NaN, strict))).toBe(true);
      expect(Number.isNaN(turnUp!(-Infinity, strict)), '−∞ + 2π = −∞ 이던 고리').toBe(true);
      for (const a of [-1e17, -1e300, -Number.MAX_VALUE]) {
        const v = turnUp!(a, strict);
        expect(v >= 0 && v <= TAU && (strict ? v < TAU : v > 0), `${a} ${strict} → ${v}`).toBe(true);
      }
    }
  });

  it('CENTERMARK: 시작 각이 아주 큰 호에서 멈추지 않고 중심 표식을 만든다(전에는 roundOf 고리가 16억 번); 보통 호는 그대로', async () => {
    const h = makeHarness();
    registerAnnot2Misc(h.app);
    const a = h.add(bigArc()) as ArcEntity;
    const t0 = performance.now();
    await h.run('CENTERMARK', [{ pick: a.handle, at: [5, 0] }, '']);
    expect(performance.now() - t0, '시간 한도').toBeLessThan(LOOP_MS);
    expect(modelEntities(h.doc, 'INSERT')).toHaveLength(1);
    const n = h.add(arc(20, 0, 5, 0, 90)) as ArcEntity;
    await h.run('CENTERMARK', [{ pick: n.handle, at: [25, 0] }, '']);
    expect(modelEntities(h.doc, 'INSERT')).toHaveLength(2);
  });

  it('DIMARC: 시작 각이 아주 큰 호에서 멈추지 않고 호 길이 치수를 만든다(전에는 중심각 고리가 물을 때마다 16억 번)', async () => {
    const h = makeHarness();
    registerDimCommands(h.app);
    const a = h.add(bigArc()) as ArcEntity;
    const t0 = performance.now();
    await h.run('DIMARC', [{ pick: a.handle, at: [5, 0] }, '9,9']);
    expect(performance.now() - t0, '시간 한도').toBeLessThan(LOOP_MS);
    const dims = h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'DIMENSION') as DimensionEntity[];
    expect(dims).toHaveLength(1);
  });

  it('필드 Angle(objectProperty)·호 길이 치수 재기(dimMeasure — STRETCH·옮기기·돌리기·축척이 다시 잼): 아주 큰 각에서 멈추지 않고 유한한 값', () => {
    let t0 = performance.now();
    const v = objectProperty(bigArc(), 'angle') as { num: number };
    expect(performance.now() - t0, '필드 시간 한도').toBeLessThan(LOOP_MS);
    expect(v.num > 0 && v.num <= TAU).toBe(true);
    const d = { type: 'DIMENSION', subtype: 'ARC_DIMENSION', dimType: 0, rotation: 0, defPoint2: { x: 0, y: 0, z: 0 }, defPoint3: { x: 0, y: 0, z: 0 }, arc: { start: { x: 5, y: 0, z: 0 }, center: { x: 0, y: 0, z: 0 }, startAngle: BIG, endAngle: 0 } } as unknown as DimensionEntity;
    t0 = performance.now();
    const m = dimMeasure(d);
    expect(performance.now() - t0, '치수 시간 한도').toBeLessThan(LOOP_MS);
    expect(m >= 0 && m < 5 * TAU).toBe(true);
    // 보통 호(0° → 90°): 전과 같은 값
    expect((objectProperty(arc(0, 0, 5, 0, 90), 'angle') as { num: number }).num).toBe(Math.PI / 2);
  });

  it('구속 변수(makePrim — 기하 구속·동적 블록이 객체를 변수로 올림): 시작 매개변수가 아주 큰 타원에서 멈추지 않는다; 보통 타원은 그대로', () => {
    const t0 = performance.now();
    const p = makePrim({ ...ellipse(0, 0, 10, 0, 0.5), startParam: BIG, endParam: 0 } as Entity, newVars());
    expect(performance.now() - t0, '시간 한도').toBeLessThan(LOOP_MS);
    expect(p).not.toBeNull();
    expect(makePrim(ellipse(0, 0, 10, 0, 0.5, 0, Math.PI), newVars())).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 나) 범위 맞춤·격자·한계
// ---------------------------------------------------------------------------

type RealView = InstanceType<typeof import('../../src/app/view').CadView>;
/** 진짜 CadView(그리기 영역 1000×600 CSS 픽셀, 그리기는 가짜) */
async function realView(): Promise<{ v: RealView; host: HTMLElement }> {
  const { CadView } = await vi.importActual<typeof import('../../src/app/view')>('../../src/app/view');
  const host = document.body.appendChild(document.createElement('div'));
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => gl.noop) as never;
  let v: RealView;
  try {
    v = new CadView(host);
  } finally {
    HTMLCanvasElement.prototype.getContext = get;
  }
  v.on({ move() {}, click() {}, context() {}, down() {}, drag() {}, leave() {}, viewChanged() {} } as unknown as Parameters<typeof v.on>[0]);
  v.el.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600, x: 0, y: 0, toJSON() {} }) as DOMRect;
  v.resize();
  return { v, host };
}
/** 장면 범위만 있는 도면(그리기 틀은 돌리지 않는다 — 끝에 setState(null)) */
function docWith(bounds: SpaceScene['bounds'] | undefined): DocState {
  const s = new DocState(1, createNewDocument('metric'), 't.dxf', 0, 0);
  if (bounds !== undefined) s.scenes.set(MODEL_SPACE, { bounds } as unknown as SpaceScene);
  return s;
}
type Box = { minX: number; minY: number; maxX: number; maxY: number };
const box = (minX: number, minY: number, maxX: number, maxY: number): Box => ({ minX, minY, maxX, maxY });

describe('나) 범위 맞춤 — 진짜 CadView 카메라', () => {
  it('범위 크기 0(점 하나·길이 0인 선 — 원점 가까이·지도 좌표): ZOOM E·처음 보기가 배율을 한도로 보내지 않고 지금 배율 그대로 가운데만(379차가 고침 — 전에는 배율 1e12)', async () => {
    const { v, host } = await realView();
    try {
      for (const [x, y] of [
        [5e8, 4e9],
        [1, 1],
        [0, 0],
      ] as const) {
        const s = docWith(box(x, y, x, y));
        s.cameras.set(MODEL_SPACE, { cx: 0, cy: 0, scale: 2 });
        v.setState(s);
        v.zoomExtents();
        expect(v.camera(), `ZOOM E ${x},${y}`).toEqual({ cx: x, cy: y, scale: 2 });
        // ZOOM 윈도우·객체로 같은 점 두 번도 같다
        v.zoomRect(x, y, x, y);
        expect(v.camera().scale).toBe(2);
        // 처음 보기(카메라 없음): 기본 배율 1에 그 점이 가운데
        const f = docWith(box(x, y, x, y));
        v.setState(f);
        expect(v.camera(), `처음 보기 ${x},${y}`).toEqual({ cx: x, cy: y, scale: 1 });
      }
    } finally {
      v.setState(null);
      host.remove();
    }
  });

  it('0.001 단위·1e9 단위·지도 좌표의 5 mm 상세: 맞춤은 전과 같고 값이 유한, 먼 원점에서도 화소마다 좌표가 다르다; 빈 도면은 기본 보기(통과 확인)', async () => {
    const { v, host } = await realView();
    try {
      for (const b of [box(0, 0, 0.001, 0.0005), box(-1e9, -5e8, 1e9, 5e8), box(5e8, 4e9, 5e8 + 5, 4e9 + 3)]) {
        const s = docWith(b);
        s.cameras.set(MODEL_SPACE, { cx: 0, cy: 0, scale: 1 });
        v.setState(s);
        v.zoomExtents();
        const c = v.camera();
        expect(c, JSON.stringify(b)).toEqual({ cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, scale: fitScale(b.maxX - b.minX, b.maxY - b.minY, 1000, 600, 0.04) });
        const p0 = v.screenToWorld(500, 300);
        const p1 = v.screenToWorld(501, 299);
        expect([p1.x - p0.x, p1.y - p0.y].map((d) => d * c.scale).map((d) => Math.round(d * 1e3) / 1e3)).toEqual([1, 1]);
        const q = v.worldToScreen(p0.x, p0.y);
        expect([Math.abs(q.x - 500) < 1e-3, Math.abs(q.y - 300) < 1e-3]).toEqual([true, true]);
      }
      const e = docWith(undefined);
      e.cameras.set(MODEL_SPACE, { cx: 7, cy: 7, scale: 3 });
      v.setState(e);
      v.zoomExtents();
      expect(v.camera()).toEqual({ cx: 0, cy: 0, scale: 1 });
    } finally {
      v.setState(null);
      host.remove();
    }
  });

  it('격자: 간격 1e-9·1e9·1·10과 배율 끝(1e-12·1e-6·1·1e6·1e12)·지도 좌표에서도 화면당 선 수가 한도 안이고 좌표가 유한(379차가 고침 — 지도 좌표에서 아주 촘촘한 격자를 크게 확대하면 선 번호가 2^53을 넘어 k++가 늘지 않아 끝나지 않았다); 간격 0·NaN·음수는 기본 간격', async () => {
    const { v, host } = await realView();
    const calls: number[][] = [];
    // 끝나지 않는 고리는 선을 끝없이 긋는다 — 2만 번을 넘으면 던져 시험을 멈춘다(고치기 전 실패 꼴)
    const put = (...a: number[]) => {
      if (calls.push(a) > 20_000) throw new Error('끝나지 않는 격자 고리');
    };
    const ctx = { beginPath() {}, stroke() {}, save() {}, restore() {}, moveTo: put, lineTo: put, lineWidth: 1, strokeStyle: '' };
    const draw = (v as unknown as { drawGrid(g: unknown, gi: unknown, dark: boolean): void }).drawGrid.bind(v);
    try {
      const s = docWith(undefined);
      v.setState(s);
      let drew = 0;
      // 주 격자 1부터: 주 격자가 있으면 끝나지 않는 고리가 주 격자 줄을 건너뛰며(선을 긋지 않고) 돌아 던질 수 없다 — 주 격자 1이 먼저 잡는다
      for (const major of [1, 5])
      for (const g of [1e-9, 1e9, 1, 10]) {
        for (const scale of [1e-12, 1e-6, 1, 1e6, 1e12]) {
          for (const [cx, cy] of [
            [0, 0],
            [5e8, 4e9],
          ] as const) {
            s.cameras.set(MODEL_SPACE, { cx, cy, scale });
            calls.length = 0;
            draw(ctx, { x: g, y: g, major, baseX: 0, baseY: 0, ucs: WORLD }, false);
            expect(calls.length, `${g} ${scale} ${cx}`).toBeLessThanOrEqual(2 * 2 * 2001);
            expect(calls.flat().every(Number.isFinite), `${g} ${scale} ${cx}`).toBe(true);
            if (calls.length) drew++;
          }
        }
      }
      expect(drew, '그린 경우도 있다(셈이 도는지)').toBeGreaterThan(0);
      // 도면의 *ACTIVE 뷰포트 격자·스냅 간격이 0·NaN·음수·무한이면 기본(미터법 10)
      const doc = createNewDocument('metric');
      const act = doc.vports.find((p) => p.name.toUpperCase() === '*ACTIVE');
      if (act) {
        act.gridSpacing = { x: 0, y: NaN };
        act.snapSpacing = { x: -1, y: Infinity };
      }
      const d2 = new DocState(2, doc, 'g.dxf', 0, 0);
      expect([d2.grid.x, d2.grid.y, d2.snap.x, d2.snap.y]).toEqual([10, 10, 10, 10]);
    } finally {
      v.setState(null);
      host.remove();
    }
  });
});

describe('라) 고르기 색인 — 원점에서 먼 아주 작은 도면', () => {
  it('점 하나·0.0000001 크기 도면(지도 좌표)을 크게 확대해 가리켜도 고르기 후보 찾기가 끝나고 그 객체를 찾는다(379차가 고침 — 칸 번호가 2^53을 넘어 gx++가 늘지 않아 끝나지 않았다); 보통 도면은 그대로', () => {
    const doc = createNewDocument('metric');
    for (const [boxes, q, tol, want] of [
      [[{ handle: 'P', minX: 5e8, minY: 4e9, maxX: 5e8, maxY: 4e9 }], [5e8, 4e9], 5e-12, ['P']],
      [[{ handle: 'S', minX: 5e8, minY: 4e9, maxX: 5e8 + 1e-6, maxY: 4e9 + 1e-6 }], [5e8, 4e9], 1e-9, ['S']],
      [[{ handle: 'A', minX: 0, minY: 0, maxX: 10, maxY: 10 }, { handle: 'B', minX: 50, minY: 50, maxX: 60, maxY: 60 }], [55, 55], 0.5, ['B']],
    ] as [{ handle: string; minX: number; minY: number; maxX: number; maxY: number }[], [number, number], number, string[]][]) {
      const pk = new Picker(doc, boxes, new TextEngine(null), MODEL_SPACE);
      // 끝나지 않는 고리는 같은 칸의 상자를 끝없이 본다 — 10만 번을 넘으면 던져 시험을 멈춘다(고치기 전 실패 꼴)
      const p = pk as unknown as { near(i: number, x: number, y: number, t: number): boolean };
      const near = p.near.bind(pk);
      let n = 0;
      p.near = (i, x, y, t) => {
        if (++n > 100_000) throw new Error('끝나지 않는 고르기 고리');
        return near(i, x, y, t);
      };
      expect(pk.candidates(q[0], q[1], tol).map((b) => b.handle), boxes[0]!.handle).toEqual(want);
    }
  });
});

describe('나) 한계 검사·격자 켜기 — 실제 앱', () => {
  const lineCount = () => (st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => e.type === 'LINE').length;

  it('LIMCHECK 1에 뒤집힌·NaN·크기 0 한계: 없는 한계로 보고 LINE 점이 들어간다(379차가 고침 — 전에는 모든 점이 「**한계 밖」); 바른 한계 밖은 그대로 막는다', async () => {
    const cases: [object, object][] = [
      [{ x: 100, y: 100 }, { x: 0, y: 0 }],
      [{ x: NaN, y: 0 }, { x: 50, y: 50 }],
      [{ x: 5, y: 5 }, { x: 5, y: 5 }],
    ];
    for (const [lo, hi] of cases) {
      await withHeader({ $LIMCHECK: 1, $LIMMIN: lo, $LIMMAX: hi }, async () => {
        const n = lineCount();
        const h0 = historyLines().length;
        await typeCommand('LINE');
        await typeCommand('10,10');
        await typeCommand('20,20');
        await typeCommand('');
        const out = historyLines().slice(h0);
        expect([lineCount() - n, out.some((l) => l.includes('한계 밖'))], `${JSON.stringify(lo)} ${JSON.stringify(hi)} | ${out.join(' | ')}`).toEqual([1, false]);
      });
    }
    await withHeader({ $LIMCHECK: 1, $LIMMIN: { x: 0, y: 0 }, $LIMMAX: { x: 50, y: 50 } }, async () => {
      const h0 = historyLines().length;
      await typeCommand('LINE');
      await typeCommand('100,100');
      expect(historyLines().slice(h0).some((l) => l.includes('**한계 밖'))).toBe(true);
    });
  });

  it('격자 켜기: 앱이 주는 간격이 유한한 양수(통과 확인)', async () => {
    const was = app.gridOn;
    try {
      app.gridOn = true;
      const gi = app.view.gridInfo?.() as { x: number; y: number } | null;
      expect(gi).not.toBeNull();
      expect([gi!.x > 0 && Number.isFinite(gi!.x), gi!.y > 0 && Number.isFinite(gi!.y)]).toEqual([true, true]);
    } finally {
      app.gridOn = was;
    }
  });
});

// ---------------------------------------------------------------------------
// 다) 값 글
// ---------------------------------------------------------------------------

describe('다) 값 글 — NaN·Infinity·JS 지수 꼴 없이', () => {
  it('깨진 범위: EXTMIN에 NaN·Infinity·1e30을 넣고 변수 이름을 치면 글에 NaN·Infinity·1e+30이 없다(379차가 고침 — 1.0000E+30·「-」); 빈 도면 표지 ±1e20은 자리 글 그대로', async () => {
    const got: Record<string, string> = {};
    const vals: [string, number][] = [
      ['NaN', NaN],
      ['+Inf', Infinity],
      ['-Inf', -Infinity],
      ['1e30', 1e30],
      ['1e20', 1e20],
      ['-1e20', -1e20],
    ];
    for (const [k, v] of vals) {
      await withHeader({ $EXTMIN: { x: v, y: v, z: v } }, async () => {
        const h0 = historyLines().length;
        await typeCommand('EXTMIN');
        const out = historyLines().slice(h0).filter((l) => l.startsWith('EXTMIN ='));
        expect(out, k).toHaveLength(1);
        got[k] = out[0]!.replace(/[^ -~]/g, '');
      });
    }
    for (const [k, line] of Object.entries(got)) expect(line, k).not.toMatch(BAD);
    expect(got['1e30']).toContain('1.0000E+30');
    expect(got['1e20']).toContain('100000000000000000000');
  });

  it('STATUS(빈 장면·깨진 한계): 「*없음*」이고 NaN·Infinity·지수 꼴이 없다(통과 확인)', async () => {
    await withHeader({ $LIMMIN: { x: NaN, y: Infinity }, $EXTMIN: { x: 1e20, y: 1e20, z: 1e20 } }, async () => {
      const h0 = historyLines().length;
      await typeCommand('STATUS');
      const out = historyLines().slice(h0);
      expect(out.some((l) => l.includes('*없음*'))).toBe(true);
      expect(out.filter((l) => BAD.test(l))).toEqual([]);
    });
  });

  it('ID·DIST — 지도 좌표(5e8, 4e9)에서 0.001 차이가 정밀도 4자리로 보인다(통과 확인)', async () => {
    const keep = st.units;
    const s = st as unknown as { units: UnitSettings };
    try {
      s.units = { ...keep, lunits: 2, luprec: 4 };
      let h0 = historyLines().length;
      await typeCommand('ID');
      await typeCommand('500000000.001,4000000000.002');
      let out = historyLines().slice(h0).join(' | ');
      expect(out).toContain('500000000.0010');
      expect(out).toContain('4000000000.0020');
      h0 = historyLines().length;
      await typeCommand('DIST');
      await typeCommand('500000000,4000000000');
      await typeCommand('@0.001,0');
      out = historyLines().slice(h0).join(' | ');
      expect(out).toContain('0.0010');
      expect(out).not.toMatch(BAD);
    } finally {
      s.units = keep;
      await stop();
    }
  });

  it('formatLength: 1e9·0.001·LUPREC 0은 그대로, 1e21 이상은 AutoCAD 과학 꼴(379차가 고침 — 전에는 toFixed의 1e+21), 유한하지 않으면 「-」', () => {
    const u = { lunits: 2, luprec: 4 };
    expect([formatLength(1e9, u), formatLength(0.001, u), formatLength(0.001, { lunits: 2, luprec: 0 }), formatLength(NaN, u), formatLength(-Infinity, u)]).toEqual(['1000000000.0000', '0.0010', '0', '-', '-']);
    expect([formatLength(1e20, u), formatLength(1e21, u), formatLength(-2.5e25, u)]).toEqual(['100000000000000000000.0000', '1.0000E+21', '-2.5000E+25']);
  });
});

// ---------------------------------------------------------------------------
// 재발 막기
// ---------------------------------------------------------------------------

describe('재발 막기 — 각을 2π씩 더하고 빼는 고리 줄 표', () => {
  it('src/app·src/edit에서 `while (…) a += 2π` 꼴 줄(주석 빼고)이 파일마다 표와 같다 — 파일 각에 기대는 새 자리는 turnUp으로', () => {
    // 극 배열 그립: 시작 각을 2π 나머지로 먼저 줄여 한두 번(379차), 모깎기: atan2 차이라 한 바퀴 안,
    // 구속 변수(prims): 호는 atan2 차이라 한 바퀴 안, 타원 매개변수는 2π 나머지로 먼저 줄여 한두 번(379차)
    const want = { 'src/app/assocarray-grips.ts': 4, 'src/edit/constraint/prims.ts': 3, 'src/edit/geom/fillet.ts': 2 };
    const re = /while \(.+\) *[A-Za-z_.]+ *[-+]= *(2 \* Math\.PI|Math\.PI \* 2|TAU)/;
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : n.endsWith('.ts') ? [join(d, n)] : []));
    const got: Record<string, number> = {};
    for (const f of [...walk(join(ROOT, 'src/app')), ...walk(join(ROOT, 'src/edit'))]) {
      const n = readFileSync(f, 'utf8')
        .split('\n')
        .filter((l) => re.test(l) && !/^\s*(\*|\/\/|\/\*)/.test(l)).length;
      if (n) got[relative(ROOT, f)] = n;
    }
    expect(got).toEqual(want);
  });
});
