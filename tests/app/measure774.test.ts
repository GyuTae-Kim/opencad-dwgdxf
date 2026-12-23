// @vitest-environment jsdom
/**
 * 774차: 재는 명령이 어디에 든 형상이든 같은 값을 말한다(MEASUREGEOM · AREA · MEASUREANGLE · DIST · LIST · MASSPROP · 필드).
 * 답은 손으로 셈한 닫힌 식이다. 앱은 화면 · 엔진만 가짜(tests/polish/fakes)이고 장면과 고르기는 진짜다
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, InsertEntity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { packEdges } from '../../src/core/hatchedges';
import { packLw } from '../../src/core/lwpoly';
import { pack3 } from '../../src/core/flat3';
import { packPoly } from '../../src/core/polyverts';
import { createNewDocument } from '../../src/core/newdoc';
import { registerCommands } from '../../src/app/commands';
import { registerBlkXrefCommands } from '../../src/app/blkcmds-xref';
import { expandXrefBounds, linkXrefFiles } from '../../src/app/refs';
import { objectProperty } from '../../src/edit/field/evaluate';
import { entityLength, entityProperties } from '../../src/app/inquiry';
import { areaCaution } from '../../src/app/measurepick';
import { newViewport } from '../../src/edit/filecmds/layoutgeom';
import { applyOps } from '../../src/edit/session';
import { setXclipOps } from '../../src/edit/xclip';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

type Pt = { x: number; y: number };
const PI = Math.PI;
const text = new TextEngine(null);
const files = new Map<string, CadDocument>();
const renderer = { upload: () => ({}), dispose() {}, gl: { getParameter: () => 4096 } } as never;
const msgOf = (doc: CadDocument, space = MODEL_SPACE) => {
  const s = buildSpace(doc, space, { text });
  return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 };
};
let serial = 0xa000;
const base = (type: string) => ({ ...entityDefaults(), type, handle: (serial++).toString(16).toUpperCase() });
const V = (x: number, y: number, z = 0) => ({ x, y, z });
const line = (x0: number, y0: number, x1: number, y1: number, z0 = 0, z1 = 0) => ({ ...base('LINE'), start: V(x0, y0, z0), end: V(x1, y1, z1) }) as unknown as Entity;
const circle = (x: number, y: number, r: number, more: object = {}) => ({ ...base('CIRCLE'), center: V(x, y), radius: r, ...more }) as unknown as Entity;
const arc = (x: number, y: number, r: number, a0: number, a1: number, more: object = {}) => ({ ...base('ARC'), center: V(x, y), radius: r, startAngle: a0, endAngle: a1, ...more }) as unknown as Entity;
const ellipse = (x: number, y: number, a: number, ratio: number) => ({ ...base('ELLIPSE'), center: V(x, y), majorAxis: V(a, 0), ratio, startParam: 0, endParam: 2 * PI }) as unknown as Entity;
const lw = (vs: [number, number, number?][], closed: boolean, more: object = {}) => ({ ...base('LWPOLYLINE'), ...packLw(vs.map(([x, y, bulge = 0]) => ({ x, y, bulge, startWidth: 0, endWidth: 0 }))), closed, plinegen: false, constantWidth: 0, elevation: 0, ...more }) as unknown as Entity;
const poly3 = (vs: [number, number, number][], closed: boolean) => ({ ...base('POLYLINE'), kind: '3d', flags: closed ? 9 : 8, elevation: 0, startWidth: 0, endWidth: 0, meshM: 0, meshN: 0, smoothType: 0, ...packPoly(vs.map((v) => ({ location: V(...v), bulge: 0, startWidth: 0, endWidth: 0, flags: 32, tangent: 0 })) as never) }) as unknown as Entity;
const square = (x: number, y: number, s: number): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const hatch = (x: number, y: number) =>
  ({ ...base('HATCH'), elevation: 0, solid: true, patternName: 'SOLID', patternScale: 1, patternAngle: 0, patternLines: [], hatchStyle: 0, associative: false, seeds: [],
    paths: [{ flags: 3, polyline: { ...packLw(square(x, y, 20).map(([a, b]) => ({ x: a, y: b, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true } }, { flags: 0, edgeData: packEdges([{ type: 'arc', center: { x: x + 10, y: y + 10 }, radius: 5, startAngle: 0, endAngle: 2 * PI, ccw: true }]) }] }) as unknown as Entity;
/** 한 변 20k인 네모에서 가운데 10k 네모를 뺀 영역 */
const region = (x: number, y: number, k = 1) =>
  ({ ...base('REGION'), wires: [square(x, y, 20 * k), square(x + 5 * k, y + 5 * k, 10 * k)].flatMap((s) => s.map((p, i) => [V(...p), V(...s[(i + 1) % 4]!)])) }) as unknown as Entity;
const insert = (block: string, x: number, y: number, more: Partial<InsertEntity> = {}) =>
  ({ ...base('INSERT'), block, insert: V(x, y), scale: V(1, 1, 1), rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], ...more }) as unknown as InsertEntity;
const put = (d: CadDocument, space: string, ...ents: Entity[]) => {
  for (const e of ents) {
    d.blocks.get(space)!.entities.push(e);
    d.entityIndex.set(e.handle, e);
  }
};
const define = (d: CadDocument, name: string, entities: Entity[], xrefPath?: string) => {
  d.blocks.set(tableKey(name), { name, handle: 'B' + name, recordHandle: 'R' + name, basePoint: V(0, 0), flags: xrefPath ? 4 : 0, xrefPath, entities });
  for (const e of entities) d.entityIndex.set(e.handle, e);
};

function setup(prep: (d: CadDocument) => void): RealApp {
  const h = makeApp((d) => {
    d.header.set('$LUPREC', 6 as never);
    d.header.set('$AUPREC', 6 as never);
    prep(d);
  });
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  h.view.pixelSize = () => 0.02;
  registerCommands(h.app);
  Object.assign(h.app, { osnapOn: false, polarOn: false, otrackOn: false, dynOn: false });
  h.app.edits.syncLayers(h.st);
  for (const sp of [MODEL_SPACE, PAPER_SPACE]) h.st.addScene(renderer, msgOf(h.doc, sp) as never, sp);
  return h;
}
const click = async (h: RealApp, p: Pt) => {
  const ev = { pointerType: 'mouse', shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0 } as PointerEvent;
  h.view.events.move!(p, p, ev);
  h.view.events.click!(p, p, ev);
  await settle();
};
/** 명령 하나를 입력(글이나 누를 자리)으로 돌리고 새로 나온 줄을 준다 */
async function run(h: RealApp, name: string, ...inputs: (string | Pt)[]): Promise<string[]> {
  const from = h.out().length;
  void h.app.run(name);
  await settle();
  for (const x of inputs) {
    if (typeof x === 'string') {
      h.app.submitInput(x);
      await settle();
    } else await click(h, x);
  }
  if (h.app.busyCommand) h.app.cancel();
  await settle();
  // 결과와 알림만: 되비친 명령 · 프롬프트와 취소는 뺀다
  return h.out().slice(from).filter((t) => !/^명령:|^\*|지정|선택:/.test(t));
}
const last = (l: string[]) => l.at(-1) ?? '';
const numbers = (t: string) => (t.replace(/[²a-zA-Z³]/g, ' ').match(/-?\d+(\.\d+)?(E[+-]\d+)?/g) ?? []).map(Number);

/** 재는 형상: 누를 자리와, 가로 · 세로로 sx · sy만큼 늘였을 때의 손셈 [넓이, 둘레]. 원 · 호의 반지름과 각도는 고른 배율일 때만 있다 */
const OVAL = 48.442241102738385; // 반지름 10 · 5인 타원의 둘레(완전 타원 적분 40·E(√3/2))
interface Shape { e: () => Entity; at: [number, number]; area?: [number, number, number]; r?: number; sweep?: number }
/** 넓이는 [배율 1의 넓이, 배율 1의 둘레, 가로만 2배일 때의 둘레]. 해치는 둘레가 없다(NaN) */
const SHAPES: Record<string, Shape> = {
  선: { e: () => line(0, 0, 30, 40), at: [15, 20] },
  원: { e: () => circle(100, 0, 10), at: [110, 0], area: [100 * PI, 20 * PI, 2 * OVAL], r: 10 },
  호: { e: () => arc(200, 0, 10, 0, PI / 2), at: [200 + 10 * Math.SQRT1_2, 10 * Math.SQRT1_2], area: [50 * (PI / 2 - 1), 5 * PI, OVAL / 2], r: 10, sweep: 90 },
  타원: { e: () => ellipse(300, 0, 5, 2), at: [305, 0], area: [50 * PI, OVAL, 20 * PI] },
  '호 구간': { e: () => lw([[400, 0], [420, 0, 1], [420, 10], [400, 10, 1]], true), at: [425, 5], area: [200 + 25 * PI, 40 + 10 * PI, 80 + OVAL], r: 5, sweep: 180 },
  '열린 폴리선': { e: () => lw([[500, 0], [510, 0], [510, 10]], false), at: [505, 0], area: [50, 20, 30] },
  해치: { e: () => hatch(600, 0), at: [602, 2], area: [400 - 25 * PI, NaN, NaN] },
  영역: { e: () => region(700, 0), at: [700, 3], area: [300, 120, 180] },
};
const NAMES = Object.keys(SHAPES);

/** 든 곳: 도면을 짓고, 형상의 자리를 화면의 자리로 옮긴다. k = 고른 배율, null이면 가로만 2배. see = 뷰포트로 본다 */
interface Place { make: (d: CadDocument, e: Entity[]) => void; to: (x: number, y: number) => Pt; k: number | null; paper?: boolean }
const turn = (x: number, y: number, a: number, k: number): Pt => ({ x: k * (x * Math.cos(a) - y * Math.sin(a)), y: k * (x * Math.sin(a) + y * Math.cos(a)) });
const FAR = { x: 4_123_456.78, y: 412_345.67 };
/** 용지 전체의 뷰포트와, 모형 (400, 0)이 종이 (200, 150)에 놓이는 뷰포트(비틀면 원점이) */
const viewports = (k: number, twistAngle: number): ViewportEntity[] => [1, 2].map((id) => ({ ...newViewport([0, 0, 400, 300], { handle: `F${id}`, id, scale: k, bounds: twistAngle ? { minX: 0, minY: 0, maxX: 0, maxY: 0 } : { minX: 400, minY: 0, maxX: 400, maxY: 0 } }), twistAngle }));
const PLACES: Record<string, Place> = {
  '맨 위': { make: (d, e) => put(d, MODEL_SPACE, ...e), to: (x, y) => ({ x, y }), k: 1 },
  블록: { make: (d, e) => (define(d, 'B', e), put(d, MODEL_SPACE, insert('B', 50, 60, { scale: V(3, 3, 3), rotation: 0.5 }))), to: (x, y) => { const p = turn(x, y, 0.5, 3); return { x: p.x + 50, y: p.y + 60 }; }, k: 3 },
  '가로만 2배': { make: (d, e) => (define(d, 'B', e), put(d, MODEL_SPACE, insert('B', 5, 6, { scale: V(2, 1, 1) }))), to: (x, y) => ({ x: 5 + 2 * x, y: 6 + y }), k: null },
  '좌우 뒤집음': { make: (d, e) => (define(d, 'B', e), put(d, MODEL_SPACE, insert('B', 0, 0, { scale: V(-2, 2, 2) }))), to: (x, y) => ({ x: -2 * x, y: 2 * y }), k: 2 },
  '돌출 −Z': { make: (d, e) => (define(d, 'B', e), put(d, MODEL_SPACE, insert('B', 7, 8, { extrusion: V(0, 0, -1) }))), to: (x, y) => ({ x: -7 - x, y: 8 + y }), k: 1 },
  '겹친 블록': { make: (d, e) => (define(d, 'B', e), define(d, 'O', [insert('B', 10, 0, { scale: V(2, 2, 2) })]), put(d, MODEL_SPACE, insert('O', 0, 20, { scale: V(0.5, 0.5, 0.5), rotation: PI / 2 }))), to: (x, y) => ({ x: -y, y: 20 + 5 + x }), k: 1 },
  '다중 삽입의 셋째 칸': { make: (d, e) => (define(d, 'B', e), put(d, MODEL_SPACE, insert('B', 0, 0, { columnCount: 3, rowCount: 2, columnSpacing: 1000, rowSpacing: 200 }))), to: (x, y) => ({ x: x + 2000, y: y + 200 }), k: 1 },
  '측량 좌표의 블록': { make: (d, e) => (define(d, 'B', e), put(d, MODEL_SPACE, insert('B', FAR.x, FAR.y, { scale: V(2, 2, 2) }))), to: (x, y) => ({ x: FAR.x + 2 * x, y: FAR.y + 2 * y }), k: 2 },
  '1:50 뷰포트 너머': { make: (d, e) => (put(d, MODEL_SPACE, ...e), put(d, PAPER_SPACE, ...viewports(1 / 50, 0))), to: (x, y) => ({ x: 200 + (x - 400) / 50, y: 150 + y / 50 }), k: 1, paper: true },
  '비튼 뷰포트 너머의 블록': { make: (d, e) => (define(d, 'B', e), put(d, MODEL_SPACE, insert('B', 0, 0, { scale: V(2, 2, 2) })), put(d, PAPER_SPACE, ...viewports(1 / 10, 0.7))), to: (x, y) => { const p = turn(2 * x, 2 * y, 0.7, 1 / 10); return { x: 200 + p.x, y: 150 + p.y }; }, k: 2, paper: true },
};
const bed = (place: Place): RealApp => {
  const h = setup((d) => place.make(d, NAMES.map((n) => SHAPES[n]!.e())));
  if (place.paper) {
    h.st.space = PAPER_SPACE;
    // 종이에서는 형상이 작게 보인다
    h.view.pixelSize = () => 0.001;
  }
  return h;
};
/** 셈한 값이 손셈과 다른 줄 */
const wrong = (rows: [string, number[], number[]][]): string[] => rows.filter(([, a, b]) => a.length !== b.length || a.some((v, i) => Math.abs(v - b[i]!) > 1e-6 * Math.max(1, Math.abs(b[i]!)))).map(([n, a, b]) => `${n}: ${a.join(' ')} ≠ ${b.join(' ')}`);

beforeEach(() => files.clear());
afterEach(() => document.body.replaceChildren());

describe('든 곳마다 같은 값', () => {
  it.each(Object.keys(PLACES))('%s: 넓이와 둘레', async (name) => {
    const place = PLACES[name]!;
    const h = bed(place);
    const rows: [string, number[], number[]][] = [];
    for (const n of NAMES) {
      const { at, area } = SHAPES[n]!;
      const out = last(await run(h, 'AREA', 'O', place.to(...at)));
      const k = place.k;
      rows.push([n, area ? numbers(out) : [+out.includes('잴 수')], area ? [k ? area[0] * k * k : area[0] * 2, k ? area[1] * k : area[2]].filter((v) => !Number.isNaN(v)) : [1]]);
    }
    expect(wrong(rows)).toEqual([]);
  });

  it.each(Object.keys(PLACES))('%s: 반지름 · 지름과 각도', async (name) => {
    const place = PLACES[name]!;
    const h = bed(place);
    const rows: [string, number[], number[]][] = [];
    for (const n of NAMES) {
      const { at, r, sweep } = SHAPES[n]!;
      const p = place.to(...at);
      const rad = last(await run(h, 'MEASUREGEOM', 'R', p));
      rows.push([`${n} 반지름`, r && place.k ? numbers(rad) : [+/타원에는|아닙니다|없습니다/.test(rad), numbers(rad).length], r && place.k ? [r * place.k, 2 * r * place.k] : [1, 0]]);
      if (!sweep) continue;
      const ang = last(await run(h, 'MEASUREANGLE', p));
      rows.push([`${n} 각도`, place.k ? numbers(ang) : [+ang.includes('타원에는')], place.k ? [sweep] : [1]]);
    }
    expect(wrong(rows)).toEqual([]);
  });
});

describe('외부 참조와 자르기', () => {
  async function attached(prep: (d: CadDocument) => void, xref: CadDocument): Promise<RealApp> {
    files.set('p.dxf', xref);
    const h = setup(prep);
    const docs = new Map<number, CadDocument>([[1, h.doc]]);
    let id = 50;
    Object.assign(h.app.engine, {
      open: async (name: string) => {
        const doc = files.get(name.toLowerCase())!;
        docs.set(++id, doc);
        return { docId: id, doc, model: msgOf(doc) };
      },
      build: async (d: number, sp: string) => msgOf(docs.get(d)!, sp),
    });
    registerBlkXrefCommands(h.app);
    await linkXrefFiles(h.app, [{ name: 'p.dxf', arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File]);
    redraw(h);
    return h;
  }
  const redraw = (h: RealApp) => {
    h.st.addScene(renderer, msgOf(h.doc) as never, MODEL_SPACE);
    expandXrefBounds(h.app, h.st);
    h.app.resetPicker(h.st, MODEL_SPACE);
  };

  it('참조 도면의 객체와, 그 도면의 블록 안 객체도 도면에 놓인 크기로 잰다', async () => {
    const x = createNewDocument('metric');
    define(x, 'IN', [circle(0, 0, 4), hatch(50, 0)]);
    put(x, MODEL_SPACE, SHAPES['호 구간']!.e(), region(700, 0), insert('IN', 0, 0, { scale: V(2, 2, 2) }));
    const h = await attached((d) => (define(d, 'P', [], 'p.dxf'), put(d, MODEL_SPACE, insert('P', 10, 20, { scale: V(3, 3, 3), rotation: PI / 2 }))), x);
    const to = (a: number, b: number): Pt => ({ x: 10 - 3 * b, y: 20 + 3 * a });
    const rows: [string, number[], number[]][] = [
      ['호 구간 넓이', numbers(last(await run(h, 'AREA', 'O', to(425, 5)))), [9 * (200 + 25 * PI), 3 * (40 + 10 * PI)]],
      ['호 구간 반지름', numbers(last(await run(h, 'MEASUREGEOM', 'R', to(425, 5)))), [15, 30]],
      ['영역', numbers(last(await run(h, 'AREA', 'O', to(700, 3)))), [2700, 360]],
      ['안쪽 원', numbers(last(await run(h, 'MEASUREGEOM', 'R', to(8, 0)))), [24, 48]],
      ['안쪽 해치', numbers(last(await run(h, 'AREA', 'O', to(104, 4)))), [36 * (400 - 25 * PI)]],
    ];
    expect(wrong(rows)).toEqual([]);
  });

  it('잘려 보이지 않는 객체는 재지 않고, 보이는 것은 자르기 전의 모양 그대로 잰다', async () => {
    const b = insert('B', 0, 0);
    const h = setup((d) => (define(d, 'B', [circle(0, 0, 10), circle(3, 0, 8), hatch(30, 0)]), put(d, MODEL_SPACE, b)));
    applyOps(h.doc, setXclipOps(h.doc, b, MODEL_SPACE, [[-20, -20], [40, -20], [40, 5], [-20, 5]].map(([x, y]) => ({ x: x!, y: y! })), () => h.st.session.newHandle()));
    redraw(h);
    const got = [];
    for (const p of [{ x: -10, y: 0 }, { x: 32, y: 2 }]) got.push(numbers(last(await run(h, 'AREA', 'O', p))));
    expect(wrong([['원', got[0]!, [100 * PI, 20 * PI]], ['해치', got[1]!, [400 - 25 * PI]]])).toEqual([]);
    // 경계 위쪽은 보이지 않는다: 고를 것도 없다
    expect(await run(h, 'AREA', 'O', { x: 0, y: 10 })).toEqual([]);
  });
});

describe('잴 수 없는 까닭과 알림', () => {
  const area = (e: Entity, p: Pt) => run(setup((d) => put(d, MODEL_SPACE, e)), 'AREA', 'O', p);

  it('잴 객체가 없는 자리 · 넓이가 없는 선은 까닭을 말한다', async () => {
    const solid = { ...base('SOLID'), points: [V(0, 0), V(10, 0), V(0, 10), V(10, 10)] } as unknown as Entity;
    const h = setup((d) => (define(d, 'S', [solid]), define(d, 'L', [line(0, 0, 10, 0)]), put(d, MODEL_SPACE, insert('S', 0, 0), insert('L', 50, 0))));
    const mid = { x: 5, y: 5 };
    expect([last(await run(h, 'AREA', 'O', mid)), last(await run(h, 'MEASUREGEOM', 'R', mid)), last(await run(h, 'MEASUREANGLE', mid)), last(await run(h, 'AREA', 'O', { x: 55, y: 0 }))]).toEqual([
      ...Array(3).fill('블록 참조의 이 자리에는 잴 객체가 없습니다. 안쪽 객체의 선을 누르십시오.'),
      '면적을 잴 수 없는 객체입니다.',
    ]);
  });

  it('스스로 엇갈린 폴리선은 값과 함께 알린다. 엇갈리지 않은 것과 오목한 것은 알리지 않는다', async () => {
    // (0,0) (20,20) (20,0) (0,10): 두 세모 40/3²·… 를 뺀 값. 신발끈 = (0 − 400 + 200 + 0)/2 = −100
    const bow = await area(lw([[0, 0], [20, 20], [20, 0], [0, 10]], true), { x: 20, y: 5 });
    const crossed = '경계가 스스로 엇갈려, 이 면적은 겹친 곳을 두 번 세거나 반대로 도는 쪽을 뺀 값입니다. 엇갈리지 않게 나눠서 재십시오.';
    expect([numbers(bow[0]!)[0], bow[1]]).toEqual([100, crossed]);
    // 같은 방향으로 두 번 도는 경계는 가운데를 두 번 센다: 두 번 감은 10 × 10과 반지름 10인 오각 별(5/2 · 10² · sin 144°)
    const twice = await area(lw([...square(0, 0, 10), ...square(0, 0, 10)], true), { x: 5, y: 0 });
    const star = await area(lw([0, 2, 4, 1, 3].map((i) => [10 * Math.cos((2 * PI * i) / 5), 10 * Math.sin((2 * PI * i) / 5)]), true), { x: 10, y: 0 });
    expect(wrong([['두 번 감은 네모', numbers(twice[0]!), [200, 80]], ['별', numbers(star[0]!).slice(0, 1), [250 * Math.sin(0.8 * PI)]]])).toEqual([]);
    expect([twice[1], star[1]]).toEqual([crossed, crossed]);
    const off = { x: FAR.x, y: FAR.y };
    const quiet = [
      await area(lw([[0, 0], [20, 0], [20, 20], [10, 5], [0, 20]], true), { x: 10, y: 0 }),
      await area(lw([[off.x, off.y], [off.x + 0.02, off.y], [off.x + 0.02, off.y + 0.02], [off.x + 0.01, off.y + 0.005]], true), { x: off.x + 0.01, y: off.y }),
      await area(SHAPES['호 구간']!.e(), { x: 425, y: 5 }),
    ];
    expect(quiet.map((l) => l.length)).toEqual([1, 1, 1]);
  });

  it('아주 가늘고 긴 경계와 되짚은 경계는 엇갈렸다고 하지 않고, 나비꼴은 모두 알린다', () => {
    let seed = 7;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const sorted = () => Array.from({ length: 6 }, () => 0.01 + 0.98 * r()).sort((a, b) => a - b);
    const bad: string[] = [];
    for (const off of [0, FAR.x])
      for (const w of [1, 1e-2, 1e-4])
        for (let k = 0; k < 40; k++) {
          const [a, L] = [r() * PI, 3000 + 7000 * r()];
          const place = (v: [number, number][]) => lw(v.map(([x, y]) => [off + x * Math.cos(a) - y * Math.sin(a), off / 10 + x * Math.sin(a) + y * Math.cos(a)]), true);
          const thin = place([...[0, ...sorted(), 1].map((x): [number, number] => [x * L, w * (0.1 + r())]), ...[1, ...sorted().reverse(), 0].map((x): [number, number] => [x * L, -w * (0.1 + r())])]);
          // 바깥 네모에서 안쪽 네모까지 자른 선을 되짚는다. 가는 길에만 점이 하나 더 있어 반올림만큼 어긋난다
          const keyhole = place([[0, 0], [L, 0], [L, w], [0, w], [0, w / 2], [L * 0.2, w / 2], [L * 0.6, w / 2], [L * 0.6, w * 0.8], [L * 0.9, w * 0.8], [L * 0.9, w * 0.2], [L * 0.6, w * 0.2], [L * 0.6, w / 2], [0, w / 2]]);
          const bow = place([[0, 0], [L, w], [L, 0], [0, w * (0.2 + 0.7 * r())]]);
          const got = [thin, keyhole, bow].map((e) => areaCaution(e));
          if (got.join() !== ',,cross') bad.push([off, w, L.toFixed(), ...got].join());
        }
    expect(bad).toEqual([]);
  });

  it('기운 평면의 3D 폴리선은 그 평면의 넓이, 한 평면에 놓이지 않은 것은 위에서 본 넓이라고 알린다', async () => {
    const flat = await area(poly3([[0, 0, 0], [30, 0, 0], [30, 30, 40], [0, 30, 40]], true), { x: 15, y: 0 });
    const bent = await area(poly3([[0, 0, 0], [30, 0, 0], [30, 30, 40], [0, 30, 0]], true), { x: 15, y: 0 });
    expect([flat.length, ...numbers(flat[0]!), numbers(bent[0]!)[0], bent[1]]).toEqual([1, 1500, 160, 900, '한 평면에 놓이지 않은 객체라, 이 면적은 위에서 내려다본 넓이입니다.']);
  });

  it('MASSPROP은 블록 참조와 기운 객체를 뺀 까닭을 말한다', async () => {
    const h = setup((d) => (define(d, 'B', [circle(0, 0, 5)]), put(d, MODEL_SPACE, insert('B', 0, 0), circle(50, 0, 5, { extrusion: V(0.6, 0, 0.8) }), circle(100, 0, 10))));
    h.app.setSelection(h.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle), 'replace');
    const out = await run(h, 'MASSPROP');
    expect(out.slice(0, 2)).toEqual(['블록 참조 1개는 뺐습니다. 안쪽 객체의 면적과 둘레는 AREA의 객체(O)로 재고, 관성 모멘트는 분해한 뒤 재십시오.', '기운 평면에 놓인 1개는 뺐습니다. 면적과 둘레는 AREA의 객체(O)로 재십시오.']);
    expect(wrong([['면적', numbers(out.find((t) => t.startsWith('면적'))!), [100 * PI]]])).toEqual([]);
  });
});

describe('같은 값을 말하는 다른 곳', () => {
  it('기운 원 · 폴리선 · 스플라인과 측량 좌표의 영역도 AREA · LIST · 특성 칸 · 필드가 같다', async () => {
    const n = { extrusion: V(0.6, 0, 0.8) };
    const tilted = [circle(0, 0, 10, n), arc(0, 0, 10, 0, PI / 2, n), lw([[0, 0], [20, 0, 1], [20, 10], [0, 10, 1]], true, n)];
    const near = region(FAR.x, FAR.y, 0.1);
    const want: Record<string, number[]> = { CIRCLE: [100 * PI, 20 * PI], ARC: [50 * (PI / 2 - 1), 5 * PI], LWPOLYLINE: [200 + 25 * PI, 40 + 10 * PI], REGION: [3, 12] };
    const h = setup((d) => put(d, MODEL_SPACE, ...tilted, near));
    const num = (e: Entity, p: string) => { const v = objectProperty(e, p, h.doc); return v && 'num' in v ? (v.num as number) : NaN; };
    const rows: [string, number[], number[]][] = [...tilted, near].flatMap((e): [string, number[], number[]][] => {
      const geo = entityProperties(h.doc, e, h.st.units).flatMap((g) => g.rows);
      const area = geo.find((r) => r.k === '면적');
      return [
        [`${e.type} 필드`, [num(e, 'area'), num(e, e.type === 'REGION' ? 'perimeter' : 'length')], want[e.type]!],
        [`${e.type} 특성 칸`, area ? numbers(area.v) : [want[e.type]![0]!], [want[e.type]![0]!]],
        [`${e.type} 길이`, [entityLength(e) ?? want[e.type]![1]!], [want[e.type]![1]!]],
      ];
    });
    expect(wrong(rows)).toEqual([]);
  });

  it('배치에서 뷰포트 너머의 두 점은 DIST와 MEASUREGEOM 거리가 같고, 다중 점과 면적의 점도 모형의 값이다', async () => {
    const h = bed({ ...PLACES['1:50 뷰포트 너머']!, make: (d) => (put(d, MODEL_SPACE, ...square(0, 0, 200).map((p, i, l) => line(...p, ...l[(i + 1) % 4]!))), put(d, PAPER_SPACE, ...viewports(1 / 50, 0))) });
    h.app.osnapOn = true;
    h.app.snapModes.clear();
    h.app.snapModes.add('end');
    const at = square(0, 0, 200).map(([x, y]) => PLACES['1:50 뷰포트 너머']!.to(x, y));
    const dist = await run(h, 'DIST', at[0]!, at[1]!);
    const geom = await run(h, 'MEASUREGEOM', at[0]!, at[1]!);
    expect(geom.slice(0, dist.length)).toEqual(dist);
    const rows: [string, number[], number[]][] = [
      ['두 점', numbers(dist[0]!).slice(0, 1), [200]],
      ['다중 점', numbers((await run(h, 'MEASUREGEOM', at[0]!, 'M', at[1]!, at[2]!, '')).filter((t) => t.startsWith('거리 =')).at(-1)!), [400]],
      ['면적의 점', numbers((await run(h, 'AREA', at[0]!, at[1]!, at[2]!, '')).filter((t) => t.startsWith('면적 =')).at(-1)!), [20000, 400 + 200 * Math.SQRT2]],
    ];
    expect(wrong(rows)).toEqual([]);
  });

  it('구성선 · 광선에는 길이와 넓이가 없고, 급히 꺾이거나 점이 많은 스플라인의 길이와 넓이도 끝자리까지 맞다', () => {
    const spline = (ctrl: [number, number][]) => {
      const n = ctrl.length - 3;
      const knots = [0, 0, 0, ...Array.from({ length: n + 1 }, (_, i) => i / n), 1, 1, 1];
      return { ...base('SPLINE'), flags: 0, degree: 3, knots, controlVerts: pack3(ctrl.map(([x, y]) => V(x, y))), fitVerts: new Float64Array(0), knotTolerance: 1e-10, controlTolerance: 1e-10, fitTolerance: 1e-10 } as unknown as Entity;
    };
    const endless = { ...base('XLINE'), base: V(0, 0), direction: V(1, 0) } as unknown as Entity;
    // 손셈: 곡선의 식을 4만 칸으로 나눠 곧은 거리를 더한 값
    const sharp: [number, number][] = [[0, 0], [10, 1], [-2, 1], [8, 0]];
    const at = (t: number, k: 0 | 1) => 3 * t * (1 - t) ** 2 * sharp[1]![k] + 3 * t * t * (1 - t) * sharp[2]![k] + t ** 3 * sharp[3]![k];
    let sum = 0;
    for (let i = 0; i < 40000; i++) sum += Math.hypot(at((i + 1) / 40000, 0) - at(i / 40000, 0), at((i + 1) / 40000, 1) - at(i / 40000, 1));
    // 조정점 200개가 반지름 80과 100을 오가는 한 바퀴. 넓이는 드 부어 셈으로 찍은 점 78,800개의 신발끈 값(고치기 전 25319.911)
    const wavy = Array.from({ length: 200 }, (_, i): [number, number] => { const [w, r] = [(i / 199) * 2 * PI, i % 2 ? 100 : 80]; return [r * Math.cos(w), r * Math.sin(w)]; });
    expect([objectProperty(endless, 'length'), objectProperty(endless, 'area'), Math.abs(entityLength(spline(sharp))! - sum) < 1e-7, Math.abs((objectProperty(spline(wavy), 'area') as { num: number }).num - 25320.154795) < 1e-5]).toEqual([null, null, true, true]);
  });

  it('피트-인치 도면에서도 블록 안의 원은 분해한 원과 같은 글이다', async () => {
    const h = setup((d) => (define(d, 'B', [circle(0, 0, 10)]), put(d, MODEL_SPACE, insert('B', 0, 0, { scale: V(3, 3, 3) }), circle(100, 0, 30))));
    Object.assign(h.st.units, { lunits: 4, luprec: 4, insunits: 1 });
    const say = async (x: number) => [last(await run(h, 'MEASUREGEOM', 'R', { x, y: 0 })), last(await run(h, 'AREA', 'O', { x, y: 0 }))];
    const inside = await say(30);
    expect(inside).toEqual(await say(130));
    // 반지름 30인치 = 2'-6", 둘레 60π = 188.4956 = 15'-8 1/2"
    expect([inside[0]!.split('\n')[0], inside[1]!.slice(inside[1]!.indexOf('둘레'))]).toEqual([`반지름 = 2'-6"`, `둘레 = 15'-8 1/2"`]);
  });

  it('두 선의 각도는 다른 블록 안의 선 사이에서도 도면에서 본 각도이고, 단위와 정밀도를 따른다', async () => {
    const h = setup((d) => {
      define(d, 'B', [line(0, 0, 10, 10)]);
      put(d, MODEL_SPACE, insert('B', 0, 0, { scale: V(2, 1, 1) }), line(50, 0, 60, 0));
    });
    // 가로로 2배 늘어난 45° 선은 atan(1/2)
    const deg = (Math.atan(0.5) * 180) / PI;
    expect(wrong([['각도', numbers(last(await run(h, 'MEASUREANGLE', { x: 10, y: 5 }, { x: 55, y: 0 }))), [deg, 180 - deg]]])).toEqual([]);
  });
});
