// @vitest-environment jsdom
/**
 * 776차: 커서만 올려도 재는 빠른 측정(MEASUREGEOM의 Quick). 답은 손으로 셈한 닫힌 식이고, 사이 거리는 놓인 선분을 모두 훑는 셈과 견준다.
 * 앱은 화면 · 엔진만 가짜(tests/polish/fakes)이고 장면과 고르기는 진짜다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, InsertEntity, SpatialFilterObject, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { packLw } from '../../src/core/lwpoly';
import { pack3 } from '../../src/core/flat3';
import { packPoly } from '../../src/core/polyverts';
import { registerCommands } from '../../src/app/commands';
import { newViewport } from '../../src/edit/filecmds/layoutgeom';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { place } from '../../src/app/quickcmd';
import { docVar } from '../../src/app/docvars';
import { writeDxf } from '../../src/io/dxf/writer';
import { writeDwg } from '../../src/io/dwg/writer/index';
import { readCadFile } from '../../src/io/index';
import { createNewDocument } from '../../src/core/newdoc';
import { expandXrefBounds, linkXrefFiles } from '../../src/app/refs';
import type { Box } from '../../src/app/overlay-place';
import { type RealApp, makeApp, settle } from '../polish/real-app';
import { applyOps } from '../../src/edit/session';
import { setXclipOps } from '../../src/edit/xclip';
import { of, reseed } from './nestmodel';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

type Pt = { x: number; y: number };
type XY = [number, number];
const PI = Math.PI;
const text = new TextEngine(null);
const renderer = { upload: () => ({}), dispose() {}, hideEntities() {}, gl: { getParameter: () => 4096 } } as never;
let serial = 0xa000;
const base = (type: string, layer = '0') => ({ ...entityDefaults(), type, layer, handle: (serial++).toString(16).toUpperCase() });
const V = (x: number, y: number, z = 0) => ({ x, y, z });
const line = (x0: number, y0: number, x1: number, y1: number, layer?: string) => ({ ...base('LINE', layer), start: V(x0, y0), end: V(x1, y1) }) as unknown as Entity;
const circle = (x: number, y: number, r: number, layer?: string) => ({ ...base('CIRCLE', layer), center: V(x, y), radius: r }) as unknown as Entity;
const arc = (x: number, y: number, r: number, a0: number, a1: number) => ({ ...base('ARC'), center: V(x, y), radius: r, startAngle: a0, endAngle: a1 }) as unknown as Entity;
const xline = (x: number, y: number, u: number, v: number) => ({ ...base('XLINE'), base: V(x, y), direction: V(u / Math.hypot(u, v), v / Math.hypot(u, v)) }) as unknown as Entity;
const lw = (vs: [number, number, number?][], closed: boolean, layer?: string) => ({ ...base('LWPOLYLINE', layer), ...packLw(vs.map(([x, y, bulge = 0]) => ({ x, y, bulge, startWidth: 0, endWidth: 0 }))), closed, plinegen: false, constantWidth: 0, elevation: 0 }) as unknown as Entity;
const insert = (block: string, x: number, y: number, more: Partial<InsertEntity> = {}) =>
  ({ ...base('INSERT'), block, insert: V(x, y), scale: V(1, 1, 1), rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], ...more }) as unknown as InsertEntity;
const put = (d: CadDocument, space: string, ...ents: Entity[]) => {
  for (const e of ents) {
    d.blocks.get(space)!.entities.push(e);
    d.entityIndex.set(e.handle, e);
  }
};
const define = (d: CadDocument, name: string, entities: Entity[]) => {
  d.blocks.set(tableKey(name), { name, handle: 'B' + name, recordHandle: 'R' + name, basePoint: V(0, 0), flags: 0, entities });
  for (const e of entities) d.entityIndex.set(e.handle, e);
};

function setup(prep: (d: CadDocument) => void, mid: Pt = { x: 0, y: 0 }, half = 6000): RealApp {
  const h = makeApp((d) => {
    d.header.set('$LUPREC', 6 as never);
    d.header.set('$AUPREC', 6 as never);
    prep(d);
  });
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  h.view.pixelSize = () => 0.02;
  h.view.visibleWorld = () => [mid.x - half, mid.y - half, mid.x + half, mid.y + half];
  registerCommands(h.app);
  Object.assign(h.app, { osnapOn: true, polarOn: true, otrackOn: true, dynOn: true });
  h.app.edits.syncLayers(h.st);
  for (const sp of [MODEL_SPACE, PAPER_SPACE]) {
    const s = buildSpace(h.doc, sp, { text });
    h.st.addScene(renderer, { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 } as never, sp);
  }
  return h;
}
/** 빠른 측정을 켠다(늦게 받는 조각이라 물음이 뜰 때까지 기다린다) */
async function start(h: RealApp): Promise<void> {
  void h.app.run('MEASUREQUICK');
  await vi.waitFor(() => expect(h.app.pendingInput?.free).toBeTruthy());
}
const mouse = (more: object = {}) => ({ pointerType: 'mouse', shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0, ...more }) as PointerEvent;
/** 누르고 새로 나온 줄 */
async function press(h: RealApp, p: Pt, more: object = {}): Promise<string[]> {
  const from = h.out().length;
  h.view.events.move!(p, p, mouse(more));
  h.view.events.click!(p, p, mouse(more));
  await settle();
  return h.out().slice(from).flatMap((t) => t.split('\n'));
}
const numbers = (t: readonly string[]) => (t.join(' ').replace(/[²°a-zA-Z³]/g, ' ').match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
const wrong = (rows: [string, number[], number[]][]): string[] => rows.filter(([, a, b]) => a.length !== b.length || a.some((v, i) => !(Math.abs(v - b[i]!) <= 2e-6 * Math.max(1, Math.abs(b[i]!))))).map(([n, a, b]) => `${n}: ${a.join(' ')} ≠ ${b.join(' ')}`);

afterEach(() => document.body.replaceChildren());

const OVAL = 48.442241102738385; // 반지름 10 · 5인 타원의 둘레(완전 타원 적분 40·E(√3/2))
const SHARP: XY[] = [[800, 0], [810, 10], [798, 10], [808, 0]];
/** 3차 곡선의 길이: 식을 2만 칸으로 나눠 더한 값 */
function curveLength(c: XY[], to: (x: number, y: number) => Pt): number {
  const w = c.map((q) => to(...q));
  const at = (t: number, k: 'x' | 'y') => (1 - t) ** 3 * w[0]![k] + 3 * t * (1 - t) ** 2 * w[1]![k] + 3 * t * t * (1 - t) * w[2]![k] + t ** 3 * w[3]![k];
  let sum = 0;
  for (let i = 0; i < 20000; i++) sum += Math.hypot(at((i + 1) / 20000, 'x') - at(i / 20000, 'x'), at((i + 1) / 20000, 'y') - at(i / 20000, 'y'));
  return sum;
}
const ROOM: XY[] = [[500, 0], [540, 0], [540, 30], [500, 30]];
/** 기운 두 벽: 방향 (3, 4)/5, 사이 20 */
const WALLS: [XY, XY][] = [[[600, 0], [630, 40]], [[616, -12], [646, 28]]];
const shapes = (): Entity[] => [
  line(0, 0, 30, 40), circle(100, 0, 10), arc(200, 0, 10, 0, PI / 2), lw([[400, 0], [420, 0, 1], [420, 10], [400, 10, 1]], true),
  { ...base('ELLIPSE'), center: V(300, 0), majorAxis: V(5, 0), ratio: 2, startParam: 0, endParam: 2 * PI } as unknown as Entity,
  { ...base('SPLINE'), flags: 0, degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1], controlVerts: pack3(SHARP.map(([x, y]) => V(x, y))), fitVerts: new Float64Array(0), knotTolerance: 1e-10, controlTolerance: 1e-10, fitTolerance: 1e-10 } as unknown as Entity,
  lw(ROOM, true), circle(530, 20, 5), ...WALLS.map(([a, b]) => line(...a, ...b)),
];
interface Place { make: (d: CadDocument, e: Entity[]) => void; to: (x: number, y: number) => Pt; k: number | null; paper?: boolean }
const turn = (x: number, y: number, a: number, k: number): Pt => ({ x: k * (x * Math.cos(a) - y * Math.sin(a)), y: k * (x * Math.sin(a) + y * Math.cos(a)) });
const FAR = { x: 4_123_456.78, y: 412_345.67 };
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

/** 놓인 선분과 원을 모두 훑어, 점에서 u와 그 반대로 가장 가까운 만남의 거리를 더한다 */
function across(p: Pt, u: Pt, segs: [Pt, Pt][]): number {
  const best = [Infinity, Infinity];
  for (const [a, b] of segs) {
    const [vx, vy, wx, wy] = [b.x - a.x, b.y - a.y, a.x - p.x, a.y - p.y];
    const den = u.x * vy - u.y * vx;
    if (Math.abs(den) < 1e-12) continue;
    const [t, s] = [(wx * vy - wy * vx) / den, (wx * u.y - wy * u.x) / den];
    if (s < 0 || s > 1) continue;
    const i = t > 0 ? 1 : 0;
    best[i] = Math.min(best[i]!, Math.abs(t));
  }
  return best[0]! + best[1]!;
}

describe('든 곳마다 재는 값', () => {
  it.each(Object.keys(PLACES))('%s', async (name) => {
    const { make, to, k, paper } = PLACES[name]!;
    const h = setup((d) => make(d, shapes()), paper ? { x: 200, y: 150 } : to(0, 0), paper ? 400 : 6000);
    if (paper) {
      h.st.space = PAPER_SPACE;
      h.view.pixelSize = () => 0.001;
    }
    await start(h);
    const rows: [string, number[], number[]][] = [];
    const s = k ?? 1;
    const held: [string, XY, number[], number[]][] = [
      ['선', [15, 20], [50 * s], [Math.hypot(60, 40)]],
      ['원', [110, 0], [10 * s, 20 * s], [2 * OVAL]],
      ['호', [200 + 10 * Math.SQRT1_2, 10 * Math.SQRT1_2], [10 * s, 5 * PI * s, 90], [OVAL / 2]],
      ['호 구간', [425, 5], [5 * s, 5 * PI * s, 180], [OVAL / 2]],
      ['타원', [305, 0], [OVAL * s], [20 * PI]],
      ['폴리선의 변', [520, 0], [40 * s], [80]],
    ];
    for (const [n, at, want, wide] of held) rows.push([n, numbers(await press(h, to(...at))), k ? want : wide]);
    const scale = paper ? { '1:50 뷰포트 너머': 50, '비튼 뷰포트 너머의 블록': 10 }[name]! : 1;
    rows.push(['스플라인', numbers(await press(h, to(804, 7.5))), [curveLength(SHARP, to) * scale]]);
    rows.push(['닫힌 자리', numbers(await press(h, to(510, 10))), k ? [(1200 - 25 * PI) * k * k, (140 + 10 * PI) * k] : [2 * (1200 - 25 * PI), 220 + OVAL]]);
    // 기운 두 벽 사이
    const p = to(620, 12);
    const segs = WALLS.map(([a, b]): [Pt, Pt] => [to(...a), to(...b)]);
    const flat = Math.abs(segs[0]![0].x - segs[0]![1].x) < 1e-9 || Math.abs(segs[0]![0].y - segs[0]![1].y) < 1e-9;
    const [a, b] = segs[0]!;
    const n = { x: -(b.y - a.y) / Math.hypot(b.x - a.x, b.y - a.y), y: (b.x - a.x) / Math.hypot(b.x - a.x, b.y - a.y) };
    expect(flat).toBe(false);
    rows.push(['기운 두 선 사이', numbers(await press(h, p)), [across(p, n, segs) * scale]]);
    expect(wrong(rows)).toEqual([]);
    h.app.cancel();
    await settle();
    expect(h.view.overlay.quick).toBeNull();
  });
});

/** 화면에 띄운 글 상자들(줄마다)과 칠한 색. 가짜 캔버스로 덧그림을 한 번 그린다 */
function shown(h: RealApp, cursor: Pt | null, scale = 10): { rows: string[]; boxes: Box[]; colors: Set<string>; fills: number } {
  const [rows, boxes, colors]: [string[], Box[], Set<string>] = [[], [], new Set()];
  let fills = 0;
  const nop = () => {};
  const g = {
    save: nop, restore: nop, beginPath: nop, closePath: nop, moveTo: nop, lineTo: nop, strokeRect: nop, set strokeStyle(c: string) { colors.add(c); }, fillStyle: '', lineWidth: 1, font: '',
    stroke: nop, fill: () => void fills++, measureText: (t: string) => ({ width: t.length * 7 }), fillText: (t: string) => void rows.push(t), fillRect: (x: number, y: number, w: number, hh: number) => void boxes.push({ x0: x, y0: y, x1: x + w, y1: y + hh }),
  };
  const o = cursor ?? { x: 20, y: 15 };
  const W = (x: number, y: number): Pt => ({ x: 400 + (x - o.x) * scale, y: 300 - (y - o.y) * scale });
  const c = cursor && W(cursor.x, cursor.y);
  h.view.overlay.quick?.({ g, W, dark: true, area: { x0: -1000, y0: -1000, x1: 2000, y1: 2000 }, avoid: c ? [{ x0: c.x - 7, y0: c.y - 7, x1: c.x + 7, y1: c.y + 7 }] : [], cursor: c });
  return { rows, boxes, colors, fills };
}
const hover = (h: RealApp, p: Pt, more: object = {}) => {
  h.view.events.move!(p, p, mouse(more));
  return shown(h, p);
};
/** 방 둘: 40 × 30(안에 반지름 5인 기둥)과 20 × 30, 사이 10. 끈 도면층의 선과 동결한 선이 첫 방을 가른다 */
const flat = (d: CadDocument) => {
  for (const [name, off, frozen] of [['OFF', true, false], ['ICE', false, true]] as const) d.layers.set(tableKey(name), { ...d.layers.get('0')!, name, handle: 'E' + name, off, frozen });
  put(d, MODEL_SPACE, lw([[0, 0], [40, 0], [40, 30], [0, 30]], true), circle(30, 20, 5), lw([[50, 0], [70, 0], [70, 30], [50, 30]], true), line(20, 0, 20, 30, 'OFF'), line(0, 5, 40, 5, 'ICE'), line(0, 60, 30, 90), line(30, 90, 60, 60));
};
const one = 40 * 30 - 25 * PI;

describe('띄우는 글', () => {
  it('커서를 올리면 사이 거리 · 길이와 각 · 반지름을 띄우고 명령행에는 적지 않는다', async () => {
    const h = setup(flat);
    await start(h);
    const lines = h.out().length;
    const gap = hover(h, { x: 10, y: 10 });
    expect(gap.rows.sort()).toEqual(['30.000000 mm', '40.000000 mm']);
    // 변: 양 끝이 꼭 90도라 글 대신 주황 네모
    const side = hover(h, { x: 15, y: 0 });
    expect([side.rows, side.colors.has('#ff9a3c')]).toEqual([['길이 = 40.000000 mm'], true]);
    // 45도로 오르내리는 지붕: 꼭대기가 90도, 다른 끝은 이어진 것이 없다
    const roof = hover(h, { x: 10, y: 70 });
    expect([roof.rows, roof.colors.has('#ff9a3c')]).toEqual([[`길이 = ${(30 * Math.SQRT2).toFixed(6)} mm`], true]);
    expect(hover(h, { x: 35, y: 20 }).rows).toEqual(['반지름 = 5.000000 mm', '지름 = 10.000000 mm']);
    // 끈 선과 동결한 선에는 재지 않는다
    expect([hover(h, { x: 20, y: 10 }).rows.sort(), hover(h, { x: 10, y: 5 }).rows.sort()]).toEqual([['30.000000 mm', '40.000000 mm'], ['30.000000 mm', '40.000000 mm']]);
    // 막는 것이 없는 자리
    expect(hover(h, { x: -30, y: -30 }).rows).toEqual([]);
    expect(h.out().length).toBe(lines);
    // 커서가 화면을 떠나면 글도 없다
    expect(shown(h, null).rows).toEqual([]);
  });

  it('누른 자리의 넓이와 둘레, 시프트로 더하고 빼기, 커서를 옮기면 지우기', async () => {
    const h = setup(flat);
    await start(h);
    expect(numbers(await press(h, { x: 10, y: 10 }))).toEqual([+one.toFixed(6), +(140 + 10 * PI).toFixed(6)]);
    expect(shown(h, { x: 10, y: 10 }).fills).toBe(1);
    expect(shown(h, { x: 10, y: 10 }).rows).toContain(`면적 = ${one.toFixed(6)} mm²`);
    // 조금 움직인 동안은 남고(8픽셀 안), 더 움직이면 지운다
    const near = { x: 10.1, y: 10 };
    expect(hover(h, near).fills).toBe(1);
    const more = await press(h, { x: 60, y: 10 }, { shiftKey: true });
    expect(numbers(more).map((v) => +v.toFixed(5))).toEqual([600, 100, one + 600, 240 + 10 * PI].map((v) => +v.toFixed(5)));
    expect(more[1]).toContain('총 면적');
    expect(hover(h, { x: 45, y: 40 }, { shiftKey: true }).fills).toBe(2);
    // 다시 누르면 뺀다
    expect(numbers(await press(h, { x: 12, y: 12 }, { shiftKey: true }))).toEqual([600, 100]);
    expect(await press(h, { x: 60, y: 12 }, { shiftKey: true })).toEqual(['고른 자리를 모두 뺐습니다.']);
    await press(h, { x: 10, y: 10 });
    expect(hover(h, { x: 14, y: 10 }).fills).toBe(0);
    // 기둥 안은 기둥만
    expect(numbers(await press(h, { x: 30, y: 21 }))).toEqual([+(25 * PI).toFixed(6), +(10 * PI).toFixed(6)]);
  });

  it('누른 자리가 객체 위면 그 값, 열린 자리면 사이 거리, 아무것도 없으면 까닭', async () => {
    const h = setup((d) => {
      flat(d);
      put(d, MODEL_SPACE, xline(0, 200, 1, 0));
    });
    await start(h);
    const edge = await press(h, { x: 15, y: 0 });
    expect(edge).toEqual(['길이 = 40.000000 mm']);
    expect(h.cmd.lines.at(-1)!.measure).toEqual({ kind: 'distance', label: '길이', value: '40.000000 mm', details: [{ k: '각도', v: '90.000000°' }, { k: '각도', v: '90.000000°' }] });
    expect(await press(h, { x: 45, y: 10 })).toEqual(['가로 = 10.000000 mm']);
    expect(await press(h, { x: 100, y: 200 })).toEqual(['구성선과 광선은 끝이 없어 길이가 없습니다.']);
    expect(await press(h, { x: -30, y: -30 })).toEqual(['화면 안에 이 자리를 둘러싼 닫힌 경계나 이 자리를 사이에 둔 두 선이 없습니다.']);
  });

  it('손가락은 이어 누르면 더하고 다시 누르면 빼며, 커서가 없어도 잰 것이 남는다', async () => {
    const h = setup(flat);
    await start(h);
    const touch = { pointerType: 'touch' };
    expect(numbers(await press(h, { x: 10, y: 10 }, touch))).toEqual([+one.toFixed(6), +(140 + 10 * PI).toFixed(6)]);
    expect(numbers(await press(h, { x: 60, y: 10 }, touch)).slice(0, 2)).toEqual([600, 100]);
    expect(shown(h, null).fills).toBe(2);
    expect(numbers(await press(h, { x: 11, y: 11 }, touch))).toEqual([600, 100]);
    await press(h, { x: 15, y: 0 }, touch);
    expect(shown(h, null).rows).toContain('길이 = 40.000000 mm');
  });

  it('피트-인치 도면의 글', async () => {
    const h = setup((d) => {
      flat(d);
      d.header.set('$LUNITS', 4 as never);
      d.header.set('$LUPREC', 4 as never);
      d.header.set('$INSUNITS', 1 as never);
    });
    await start(h);
    expect(hover(h, { x: 10, y: 10 }).rows.sort()).toEqual([`2'-6"`, `3'-4"`]);
    expect(await press(h, { x: 60, y: 10 })).toEqual([`면적 = 600.0000,  둘레 = 8'-4"`]);
  });

  it.each(['맨 위', '블록'])('%s의 구성선 · 광선 · 겹친 선 · T자로 만나는 선 · 닫힌 스플라인으로 둘러싼 자리', async (where) => {
    /** 닫힌 자리의 안과 넓이 · 둘레(없으면 열렸다) */
    const ring = Array.from({ length: 60 }, (_, i) => V(500 + 20 * Math.cos((i * PI) / 30), 20 * Math.sin((i * PI) / 30)));
    const own: Entity[] = [
      // 구성선 둘과 광선 둘이 두른 30 × 20. 광선은 (30, 0)에서 위로, (30, 20)에서 왼쪽으로
      xline(0, 0, 1, 0), xline(0, 0, 0, 1), { ...xline(30, 0, 0, 1), type: 'RAY' } as Entity, { ...xline(30, 20, -1, 0), type: 'RAY' } as Entity,
      // 겹쳐 그은 변이 있는 10 × 10
      lw([[100, 40], [110, 40], [110, 50], [100, 50]], true), line(103, 40, 120, 40), line(110, 40, 110, 50), line(110, 50, 100, 50),
      // 변을 지나쳐 그은 우물 정자의 가운데 12 × 8
      line(195, 40, 220, 40), line(195, 48, 220, 48), line(200, 35, 200, 60), line(212, 35, 212, 60),
      // 다각형 60각형(닫힌 1차 스플라인)
      { ...base('SPLINE'), flags: 1, degree: 1, knots: Array.from({ length: 63 }, (_, i) => Math.min(60, Math.max(0, i - 1))), controlVerts: pack3([...ring, ring[0]!].map(({ x, y }) => V(x, y + 100))), fitVerts: new Float64Array(0), knotTolerance: 1e-10, controlTolerance: 1e-10, fitTolerance: 1e-10 } as unknown as Entity,
      // 0.5가 벌어진 네모
      lw([[300, 40], [310, 40], [310, 50], [300, 50], [300, 40.5]], false),
    ];
    const h = setup((d) => (where === '맨 위' ? put(d, MODEL_SPACE, ...own) : (define(d, 'B', own), put(d, MODEL_SPACE, insert('B', 0, 0)))));
    await start(h);
    const poly = [30 * 400 * Math.sin(PI / 30), 60 * 40 * Math.sin(PI / 60)];
    const rows: [string, number[], number[]][] = [];
    for (const [n, x, y, want] of [['구성선', 12, 8, [600, 100]], ['겹친 선', 104, 44, [100, 40]], ['우물 정자', 205, 43, [96, 40]], ['스플라인', 505, 103, poly]] as const) rows.push([n, numbers(await press(h, { x, y })), [...want]]);
    expect(wrong(rows)).toEqual([]);
    // 벌어진 자리는 닫히지 않는다: 사이 거리만
    expect((await press(h, { x: 305, y: 44 })).filter((t) => t.includes('면적'))).toEqual([]);
  });

  it('ㄷ자 방의 건너편에 있는 기둥까지 셈에 든다', async () => {
    const h = setup((d) => put(d, MODEL_SPACE, lw([[0, 0], [300, 0], [300, 200], [290, 200], [290, 10], [10, 10], [10, 200], [0, 200]], true), circle(295, 190, 2)));
    await start(h);
    expect(wrong([['ㄷ자', numbers(await press(h, { x: 5, y: 190 })), [300 * 200 - 280 * 190 - 4 * PI, 2 * 300 + 4 * 200 - 20 + 4 * PI]]])).toEqual([]);
  });

  it('네 변이 모두 가까운 마름모 방에서도 먼 끝을 막은 벽과 기둥이 셈에 든다', async () => {
    // 반 대각선 1000 · 200을 45도 돌린 것: 누른 자리에서 가로세로로는 236에서 벽을 만나고, 막은 벽(u = 800)과 기둥(u = -800)은 그 네모 밖이다
    const at = (u: number, v: number): [number, number] => [(u - v) * Math.SQRT1_2, (u + v) * Math.SQRT1_2];
    const h = setup((d) => put(d, MODEL_SPACE, lw([at(1000, 0), at(0, 200), at(-1000, 0), at(0, -200)], true), line(...at(800, -60), ...at(800, 60)), circle(...at(-800, 0), 10)));
    await start(h);
    const side = Math.hypot(1000, 200);
    expect(wrong([['마름모', numbers(await press(h, { x: 0, y: 0 })), [400000 - 8000 - 100 * PI, 4 * side - 0.4 * side + 80 + 20 * PI]]])).toEqual([]);
  });

  it('수직 거리는 나란한 두 선과 한 중심의 두 호 사이에서만', async () => {
    const h = setup((d) => put(d, MODEL_SPACE, line(0, 0, 40, 30), line(0, 20, 40, 50), line(100, 0, 140, 30), line(100, 20, 140, 60), arc(200, 0, 30, 0.2, 1.4), arc(200, 0, 50, 0.2, 1.4)));
    await start(h);
    const at = (a: number) => ({ x: 200 + 38 * Math.cos(a), y: 38 * Math.sin(a) });
    const got = [{ x: 20, y: 24 }, { x: 120, y: 24 }, at(0.7), at(PI / 4)].map((p) => hover(h, p).rows.map((r) => +parseFloat(r).toFixed(4)));
    // 나란한 둘은 세로 20인 사이라 수직으로 16(가로와 세로로 잰 것은 같은 둘 사이라 빼고), 벌어진 둘은 세로만, 두 호는 반지름의 차
    expect([got[0], got[1]!.length, got[2]![0], got[3]![0]]).toEqual([[16], 2, 20, 20]);
    expect(got[1]!.includes(16)).toBe(false);
  });

  it('나란한 두 선 가운데 하나를 다른 선이 막은 자리에서는 그 둘의 수직 거리를 띄우지 않는다', async () => {
    // 방향 (4, 3)/5인 두 선의 사이는 16. 자리에서 아래 선까지는 5.6이고, 막은 선은 그 앞 2.9쯤에 있다. 가로와 세로로는 막은 선에 닿지 않는다
    const pair = [line(0, 0, 40, 30), line(0, 20, 40, 50)];
    const p = { x: 20, y: 22 };
    const rows = async (...more: Entity[]) => {
      const h = setup((d) => put(d, MODEL_SPACE, ...pair, ...more));
      await start(h);
      return hover(h, p).rows.map((r) => +parseFloat(r).toFixed(4));
    };
    expect((await rows()).includes(16)).toBe(true);
    expect((await rows(line(20.6, 19, 23, 20.5))).includes(16)).toBe(false);
    // 막지 않고 곁에만 있으면 그대로
    expect((await rows(line(30, 27, 34, 28))).includes(16)).toBe(true);
  });

  it('위에서 본 모양은 그대로이고 높이만 바꾼 선도 고치고 되돌리는 대로 참 길이를 말한다', async () => {
    let wall: Entity | undefined;
    const h = setup((d) => put(d, MODEL_SPACE, (wall = line(0, 0, 30, 40))));
    h.app.edits.attach(h.st);
    await start(h);
    const said = () => hover(h, { x: 15, y: 20 }).rows.map((r) => +/[\d.]+/.exec(r)![0]);
    const got = [said()];
    h.st.session.commit({ label: 'z', ops: [{ kind: 'modify', block: MODEL_SPACE, before: wall!, after: { ...wall!, end: V(30, 40, 120) } as Entity }] });
    got.push(said());
    h.st.session.undo();
    got.push(said());
    expect(got).toEqual([[50], [130], [50]]);
  });

  it.each([1, 2])('높이가 다른 선과 기운 원은 참 길이와 참 반지름이다(%d배로 놓은 블록)', async (k) => {
    const n = { x: 0.6, y: 0, z: 0.8 };
    const own = [
      { ...base('LINE'), start: V(0, 0), end: V(30, 40, 120) } as unknown as Entity,
      { ...circle(0, 0, 10), extrusion: n } as Entity,
      { ...base('POLYLINE'), kind: '3d', flags: 8, elevation: 0, startWidth: 0, endWidth: 0, meshM: 0, meshN: 0, smoothType: 0, ...packPoly([[100, 0, 0], [103, 4, 12], [120, 4, 12]].map(([x, y, z]) => ({ location: V(x!, y!, z!), bulge: 0, startWidth: 0, endWidth: 0, flags: 32, tangent: 0 })) as never) } as unknown as Entity,
    ];
    const h = setup((d) => (k === 1 ? put(d, MODEL_SPACE, ...own) : (define(d, 'B', own), put(d, MODEL_SPACE, insert('B', 0, 0, { scale: V(k, k, k) })))));
    await start(h);
    const rows: [string, number[], number[]][] = [
      ['선', numbers(await press(h, { x: 21 * k, y: 28 * k })), [130 * k]],
      // 기운 원의 위아래 끝: 위에서 보면 타원이고 세로 반지름이 10이다
      ['기운 원', numbers(await press(h, { x: 0, y: 10 * k })), [10 * k, 20 * k]],
      ['3D 폴리선', numbers(await press(h, { x: 101.5 * k, y: 2 * k })), [13 * k]],
    ];
    expect(wrong(rows)).toEqual([]);
  });

  it('재지 않는 것: 글자 · 해치 · 점 · 격리로 숨긴 것', async () => {
    const h = setup((d) => {
      flat(d);
      put(d, MODEL_SPACE,
        { ...base('TEXT'), insert: V(200, 0), height: 10, text: 'ABCDEFG', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 } as unknown as Entity,
        { ...base('HATCH'), elevation: 0, solid: true, patternName: 'SOLID', patternScale: 1, patternAngle: 0, patternLines: [], hatchStyle: 0, associative: false, seeds: [], paths: [{ flags: 3, polyline: { ...packLw([[200, 20], [240, 20], [240, 50], [200, 50]].map(([x, y]) => ({ x: x!, y: y!, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true } }] } as unknown as Entity,
        { ...base('POINT'), position: V(210, 60) } as unknown as Entity);
    });
    await start(h);
    const got = [[210, 5], [200, 35], [220, 35], [210, 60], [205, 15]].map(([x, y]) => hover(h, { x: x!, y: y! }).rows.length);
    expect(got).toEqual([0, 0, 0, 0, 0]);
    // 기둥을 숨기면 방의 넓이에서 빠지지 않는다
    const post = h.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'CIRCLE')!;
    // 숨기면 워커가 그것을 뺀 장면을 다시 짓는다
    const hide = (...list: string[]) => {
      h.app.setHiddenObjects(h.st, list);
      const s = buildSpace(h.doc, MODEL_SPACE, { text, hidden: new Set(list) });
      h.st.addScene(renderer, { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 } as never, MODEL_SPACE);
      h.app.resetPicker(h.st, MODEL_SPACE);
    };
    hide(post.handle);
    expect(numbers(await press(h, { x: 10, y: 10 }))).toEqual([1200, 140]);
    expect(hover(h, { x: 35, y: 20 }).rows.sort()).toEqual(['30.000000 mm', '40.000000 mm']);
    hide();
    expect(numbers(await press(h, { x: 10, y: 10 }))[0]).toBe(+one.toFixed(6));
  });

  it('글 상자는 서로와 십자선과 떠 있는 판을 피하고, 자리가 없으면 띄우지 않는다', () => {
    reseed(776);
    const area = { x0: 0, y0: 0, x1: 390, y1: 300 };
    const hits = (a: Box, b: Box): boolean => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.5 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.5;
    let [bad, none] = [0, 0];
    for (let i = 0; i < 300; i++) {
      const c = { x: of(0, 390), y: of(0, 300) };
      const avoid: Box[] = [{ x0: c.x - 7, y0: c.y - 7, x1: c.x + 7, y1: c.y + 7 }, { x0: 0, y0: c.y - 2, x1: 390, y1: c.y + 2 }, { x0: c.x - 2, y0: 0, x1: c.x + 2, y1: 300 }, { x0: 250, y0: 0, x1: 390, y1: 90 }];
      const put: Box[] = [];
      for (let k = 0; k < 4; k++) {
        const a = of(0, 2 * PI);
        const [w, hh] = [Math.round(of(40, 150)), Math.round(of(19, 64))];
        const b = place({ at: { x: of(0, 390), y: of(0, 300) }, off: { x: Math.cos(a), y: Math.sin(a) } }, w, hh, area, avoid, put, c);
        if (!b) {
          none++;
          continue;
        }
        if (b.x1 - b.x0 !== w || b.y1 - b.y0 !== hh || b.x0 < 0 || b.y0 < 0 || b.x1 > 390 || b.y1 > 300 || [...avoid, ...put].some((q) => hits(b, q))) bad++;
        put.push(b);
      }
    }
    expect(bad).toBe(0);
    // 대개는 자리가 있다
    expect(none).toBeLessThan(300);
    expect(place({ at: { x: 5, y: 5 }, off: { x: 0, y: 1 } }, 60, 40, { x0: 0, y0: 0, x1: 50, y1: 30 }, [], [], null)).toBeNull();
  });
});

describe('배치와 외부 참조', () => {
  const vps = (d: CadDocument, ...list: Partial<ViewportEntity>[]) => put(d, PAPER_SPACE, viewports(1 / 10, 0)[0]!, ...list.map((m, i) => ({ ...viewports(1 / 10, 0)[1]!, handle: `D${i}`, id: i + 2, ...m })));
  const paperApp = (prep: (d: CadDocument) => void) => {
    const h = setup(prep, { x: 200, y: 150 }, 400);
    h.st.space = PAPER_SPACE;
    h.view.pixelSize = () => 0.01;
    return h;
  };
  // 종이 (200, 150)에 모형 (400, 0)이 온다
  const at = (x: number, y: number): Pt => ({ x: 200 + (x - 400) / 10, y: 150 + y / 10 });
  const room = () => [lw([[380, -20], [420, -20], [420, 20], [380, 20]], true, 'A'), line(400, -20, 400, 20, 'B')];
  const layered = (d: CadDocument) => ['A', 'B'].forEach((name, i) => d.layers.set(tableKey(name), { ...d.layers.get('0')!, name, handle: `EB${i}` }));

  it('뷰포트에서만 동결한 선은 그 뷰포트 너머로 재지 않고, 종이의 객체가 먼저이고, 겹친 뷰포트에서는 재지 않는다', async () => {
    const run = async (frozenLayers: string[], more: Partial<ViewportEntity>[] = []) => {
      const h = paperApp((d) => {
        layered(d);
        put(d, MODEL_SPACE, ...room());
        vps(d, { frozenLayers }, ...more);
        put(d, PAPER_SPACE, circle(200, 150, 0.5));
      });
      await start(h);
      const p = at(390, 10);
      const got = [hover(h, p).rows.sort(), numbers(await press(h, p)), hover(h, { x: 200.5, y: 150 }).rows, hover(h, at(380, 5)).rows];
      return got;
    };
    const paper = ['반지름 = 0.500000 mm', '지름 = 1.000000 mm'];
    expect(await run([])).toEqual([['20.000000 mm', '40.000000 mm'], [800, 120], paper, ['길이 = 40.000000 mm']]);
    expect(await run(['B'])).toEqual([['40.000000 mm', '40.000000 mm'], [1600, 160], paper, ['길이 = 40.000000 mm']]);
    expect((await run(['A'])).map((q) => q.length)).toEqual([0, 0, 2, 0]);
    expect((await run([], [{}])).slice(0, 2)).toEqual([[], []]);
  });

  /** 블록 P에 외부 참조로 잇는다 */
  const linkP = async (h: RealApp, x: CadDocument) => {
  const msgOf = (doc: CadDocument, sp = MODEL_SPACE) => {
    const s = buildSpace(doc, sp, { text });
    return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 };
  };
  const docs = new Map<number, CadDocument>([[1, h.doc]]);
  Object.assign(h.app.engine, { open: async () => (docs.set(50, x), { docId: 50, doc: x, model: msgOf(x) }), build: async (d: number, sp: string) => msgOf(docs.get(d)!, sp) });
  await linkXrefFiles(h.app, [{ name: 'p.dxf', arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File]);
  h.st.addScene(renderer, msgOf(h.doc) as never, MODEL_SPACE);
  expandXrefBounds(h.app, h.st);
  h.app.resetPicker(h.st, MODEL_SPACE);
  };
  it('외부 참조 안의 것은 참조 도면의 객체로 재고, 끈 참조 도면층의 것은 재지 않는다', async () => {
    const x = createNewDocument('metric');
    layered(x);
    put(x, MODEL_SPACE, ...room());
    const h = setup((d) => {
      for (const [i, name] of ['P|A', 'P|B'].entries()) d.layers.set(tableKey(name), { ...d.layers.get('0')!, name, handle: `EC${i}`, off: name === 'P|B' });
      define(d, 'P', []);
      Object.assign(d.blocks.get('P')!, { flags: 4, xrefPath: 'p.dxf' });
      put(d, MODEL_SPACE, insert('P', 100, 0, { scale: V(2, 2, 2) }));
    });
    await linkP(h, x);
    await start(h);
    // 방은 (860, -40)에서 한 변 80. 가운데 선(도면층 B)은 껐다
    expect([hover(h, { x: 880, y: 10 }).rows.sort(), numbers(await press(h, { x: 880, y: 10 })), hover(h, { x: 860, y: 15 }).rows]).toEqual([['80.000000 mm', '80.000000 mm'], [6400, 320], ['길이 = 80.000000 mm']]);
  });

  /** 방 [860, 940] × [−40, 40]과 가운데 벽 x = 900이 든 외부 참조를 자른다. where = 자르기를 단 곳 */
  const clipped = async (where: '참조' | '참조 안의 블록', pts: Pt[], inverted: boolean, ...more: Entity[]) => {
    let n = 0xf000;
    const cut = (d: CadDocument, e: InsertEntity, by: Pt[]) => {
      applyOps(d, setXclipOps(d, e, MODEL_SPACE, by, () => (n++).toString(16).toUpperCase()));
      for (const o of d.objects.values()) if (o.type === 'SPATIAL_FILTER' && inverted) (o as SpatialFilterObject).inverted = true;
    };
    const x = createNewDocument('metric');
    const inside = where !== '참조';
    if (inside) {
      define(x, 'IN', room());
      const e = insert('IN', 0, 0);
      put(x, MODEL_SPACE, e);
      cut(x, e, pts.map((q) => ({ x: (q.x - 100) / 2, y: q.y / 2 })));
    } else put(x, MODEL_SPACE, ...room());
    layered(x);
    const h = setup((d) => {
      define(d, 'P', []);
      Object.assign(d.blocks.get('P')!, { flags: 4, xrefPath: 'p.dxf' });
      const e = insert('P', 100, 0, { scale: V(2, 2, 2) });
      put(d, MODEL_SPACE, e, ...more);
      if (!inside) cut(d, e, pts);
    });
    await linkP(h, x);
    await start(h);
    return h;
  };
  it('자른 외부 참조와 그 안의 자른 블록: 잘린 벽까지는 재지 않고, 잘린 자리는 닫히지 않으며, 다른 선이 막으면 닫힌다', async () => {
    const rect = [{ x: 850, y: -50 }, { x: 920, y: 50 }];
    const got = [];
    for (const where of ['참조', '참조 안의 블록'] as const)
      for (const inverted of [false, true]) {
        const open = await clipped(where, rect, inverted);
        const shut = await clipped(where, rect, inverted, line(inverted ? 925 : 915, -40, inverted ? 925 : 915, 40));
        const right = { x: inverted ? 930 : 910, y: 10 };
        got.push([hover(open, { x: 880, y: 10 }).rows.sort(), numbers(await press(open, { x: 880, y: 10 })), hover(open, right).rows, numbers(await press(open, right)), hover(open, { x: 940, y: 10 }).rows, hover(shut, right).rows.sort(), numbers(await press(shut, right))]);
      }
    const mm = (...v: number[]) => v.map((q) => `${q.toFixed(6)} mm`);
    // 차례로: 왼쪽 방의 사이 거리와 넓이, 오른쪽 방(세로 벽이 하나뿐)의 사이 거리와 누른 값, 오른쪽 벽, 선으로 막은 뒤의 오른쪽 방
    const kept = [mm(40, 80), [3200, 240], mm(80), [80], [], mm(15, 80), [1200, 190]];
    const flipped = [[], [], mm(80), [80], ['길이 = 80.000000 mm'], mm(15, 80), [1200, 190]];
    expect(got).toEqual([kept, flipped, kept, flipped]);
  });

  it('다각형으로 자른 뷰포트: 다 보이는 방만 넓이를 재고, 가려진 벽까지는 재지 않는다', async () => {
    const run = async (pts: XY[]) => {
      const rim = lw(pts.map(([x, y]): XY => [at(x, y).x, at(x, y).y]), true);
      const h = paperApp((d) => {
        layered(d);
        put(d, MODEL_SPACE, ...room());
        put(d, PAPER_SPACE, rim);
        vps(d, { clipBoundary: rim.handle });
      });
      await start(h);
      return [at(390, 10), at(410, 10)].map((p) => hover(h, p).rows.sort()).concat([numbers(await press(h, at(390, 10))).map(String), numbers(await press(h, at(410, 10))).map(String)]);
    };
    const mm = (...v: number[]) => v.map((q) => `${q.toFixed(6)} mm`);
    // 왼쪽 방(20 × 40)만 모두 보이고 오른쪽 방은 x = 415에서 잘린다
    expect(await run([[370, -30], [415, -30], [415, 30], [370, 30]])).toEqual([mm(20, 40), mm(40), ['800', '120'], ['40']]);
    // 오른쪽 위로 비스듬히 자르면 오른쪽 방의 한 귀가 잘린다: (410, 10)에서 네 벽은 모두 보인다
    expect(await run([[370, -30], [430, -30], [430, 5], [405, 30], [370, 30]])).toEqual([mm(20, 40), mm(20, 40), ['800', '120'], ['20', '40']]);
  });
});

describe('MEASUREMODE와 옵션', () => {
  const send = async (h: RealApp, t: string) => {
    h.app.submitInput(t);
    await settle();
  };
  const open = async (h: RealApp, cmd = 'MEASUREGEOM') => {
    void h.app.run(cmd);
    await settle();
    await vi.waitFor(() => expect(h.app.pendingInput).toBeTruthy());
    return h.cmd.prompt.slice(0, 7);
  };
  const D = '첫 번째 점 ';
  const Q = '잴 자리에 커';

  it('0이면 마지막에 쓴 옵션으로, 1이면 늘 빠른 측정으로 시작한다. 도면에 저장하고 되돌린다', async () => {
    const h = setup(flat);
    expect(await open(h)).toBe(D);
    // 첫 물음은 언제나 첫 점과 모든 옵션을 받고, 마지막에 쓴 옵션은 Enter로 고르는 기본값이다
    const usual = () => /<(.*)>:$/.exec(h.cmd.prompt)?.[1];
    const seen: unknown[] = [usual()];
    for (const k of ['R', 'AR', 'V', 'A']) {
      await send(h, k);
      const inside = h.cmd.prompt;
      h.app.cancel();
      await settle();
      seen.push(await open(h), usual());
      await send(h, '');
      seen.push(h.cmd.prompt === inside);
      h.app.cancel();
      await settle();
      await open(h);
    }
    expect(seen).toEqual(['거리', D, '반지름', true, D, '면적', true, D, '부피', true, D, '각도', true]);
    // 점을 찍으면 거리를 재고 그다음부터는 거리가 기본이다. 거리가 기본이면 Enter로 끝난다
    for (const v of ['0,0', '3,4', 'X']) await send(h, v);
    expect([h.out().some((t) => t.startsWith('거리 = 5')), await open(h), usual()]).toEqual([true, D, '거리']);
    await send(h, '');
    expect(h.app.pendingInput ?? null).toBeNull();
    await open(h);
    await send(h, 'Q');
    await vi.waitFor(() => expect(h.app.pendingInput?.free).toBeTruthy());
    // 다시 시작하면 바로 빠른 측정이고, 손에 익은 대로 Q를 또 쳐도 그대로다
    h.app.cancel();
    await settle();
    expect(await open(h)).toBe(Q);
    const lines = h.out().length;
    await send(h, 'q');
    await vi.waitFor(() => expect(h.app.pendingInput?.free).toBeTruthy());
    expect([h.cmd.prompt.slice(0, 7), h.out().slice(lines).filter((t) => t.includes('올바르지'))]).toEqual([Q, []]);
    // 빠른 측정에서 다른 옵션으로, 거기서 종료
    await send(h, 'D');
    expect([h.cmd.prompt.slice(0, 7), h.view.overlay.quick]).toEqual([D, null]);
    await send(h, 'M');
    expect(h.cmd.prompt).toBe('빠른 측정을 늘 기본으로 쓰시겠습니까? [예(Y)/아니요(N)] <아니요>:');
    await send(h, 'Y');
    expect(docVar(h.doc, 'MEASUREMODE')).toBe('1');
    await send(h, 'X');
    expect(h.app.pendingInput).toBeFalsy();
    expect(await open(h)).toBe(Q);
    // Enter로 끝난다
    await send(h, '');
    expect([h.app.pendingInput ?? null, h.view.overlay.quick]).toEqual([null, null]);
    const kept = [readCadFile(writeDxf(h.doc, { version: 'AC1032' }).data, 'x.dxf'), readCadFile(writeDwg(h.doc, { version: 'AC1032' }).data, 'x.dwg')].map((d) => docVar(d, 'MEASUREMODE'));
    expect(kept).toEqual(['1', '1']);
    h.st.session.undo();
    expect(docVar(h.doc, 'MEASUREMODE') ?? '0').toBe('0');
  });

  it('MEASUREMODE 명령은 0과 1만 받고 같은 값이면 도면을 바꾸지 않는다', async () => {
    const h = setup(flat);
    const run = async (v: string) => {
      await open(h, 'MEASUREMODE');
      const q = h.cmd.prompt;
      await send(h, v);
      return [q, docVar(h.doc, 'MEASUREMODE') ?? null, h.engine.edits.length];
    };
    const at = (n: string) => `MEASUREMODE에 대한 새 값 입력 <${n}>:`;
    const zero = await run('0');
    expect(zero.slice(0, 2)).toEqual([at('0'), null]);
    expect((await run('2')).slice(0, 2)).toEqual([at('0'), null]);
    expect(h.out().at(-1)).toBe('0 또는 1을 입력하십시오.');
    expect((await run('1')).slice(0, 2)).toEqual([at('0'), '1']);
    expect((await run('')).slice(0, 2)).toEqual([at('1'), '1']);
    expect((await run('0')).slice(0, 2)).toEqual([at('1'), '0']);
  });

  it('조각을 받는 사이에 Esc로 그만두면 뒤에 시작한 명령의 그림을 지우지 않는다', async () => {
    const h = setup(flat);
    void h.app.run('MEASUREQUICK');
    h.app.cancel();
    void h.app.run('DIST');
    await settle();
    h.view.events.click!({ x: 0, y: 0 }, { x: 0, y: 0 }, mouse());
    await settle();
    const marks = [{ p: { x: 1, y: 1 } }];
    h.view.overlay.marks = marks;
    await settle();
    expect([h.view.overlay.marks, h.view.overlay.quick, h.app.pendingInput?.free ?? null]).toEqual([marks, null, null]);
    expect(h.cmd.prompt.startsWith('두 번째 점 지정')).toBe(true);
  });

  it('Esc로 끝내면 그림이 남지 않고, 누른 자리는 도면 한계와 객체 스냅과 추적에 묶이지 않는다', async () => {
    const h = setup(flat);
    h.doc.header.set('$LIMCHECK', 1 as never);
    h.doc.header.set('$LIMMIN', { x: 0, y: 0 } as never);
    h.doc.header.set('$LIMMAX', { x: 1, y: 1 } as never);
    h.app.orthoOn = true;
    await start(h);
    expect(numbers(await press(h, { x: 10, y: 10 }))[0]).toBe(+one.toFixed(6));
    hover(h, { x: 39.95, y: 29.9 });
    expect([h.view.overlay.snap, (h.view.overlay as { dynFields?: unknown }).dynFields ?? null, h.view.overlay.tip]).toEqual([null, null, null]);
    h.app.cancel();
    await settle();
    expect([h.view.overlay.quick, h.app.pendingInput ?? null]).toEqual([null, null]);
  });
});
