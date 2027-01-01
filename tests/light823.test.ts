/** 823차: 등의 개수와 방의 밝기(ROOMLIGHT) — 광속법, 조명률 표, 배광 파일, 점마다의 밝기와 가림, 늘어놓기, 도면에서 읽고 넣고 맞추기. 답은 손셈이다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { circuitsOf } from '../src/app/circuit';
import { type RoomLights, lateLights, lightsOf } from '../src/app/light';
import { lightCells, lightCsv } from '../src/app/lightfile';
import { type InsertEntity, MODEL_SPACE } from '../src/core/model';
import { type Lit, type Shape, cellsIn, cornersOf, fluxTo, indexOf, lightUp, luxOf, needOf, pointsIn, readTable, sightIn, sizeOf, utilAt } from '../src/edit/light/calc';
import { candela, foldTo, readIes } from '../src/edit/light/ies';
import { arrange, bandsOf } from '../src/edit/light/lay';
import { cfgOf, isLampMark, lampOf, readTableMark, tableMark } from '../src/edit/light/mark';
import { readTable as readDrawn } from '../src/edit/table/read';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

type P = [number, number];
const pts = (...l: P[]) => l.map(([x, y]) => ({ x, y }));
const box = (x0: number, y0: number, x1: number, y1: number) => pts([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
const room = (w: number, d: number, ...inner: Shape['inner'][number][]): Shape => ({ ring: box(0, 0, w, d), inner });
/** 확산하는 등: 바로 아래의 광도가 cd */
const soft = (x: number, y: number, h: number, cd = 1000, keep = 1): Lit => ({ at: { x, y }, turn: 0, flip: false, h, spread: { k: 'soft', out: Math.PI * cd }, keep });
const r2 = (v: number): number => Math.round(v * 100) / 100;

describe('광속법', () => {
  it('실지수는 등에서 작업면까지의 높이로 내고, 네모가 아닌 방은 둘레로 낸다. 기둥은 넓이에서 뺀다', () => {
    // 10 × 8, 2.8 − 0.8 = 2: 80 ÷ (2 × 18) = 2.22. 방 공간 비는 5 × 2 × 18 ÷ 80 = 2.25
    const s = sizeOf(room(10000, 8000));
    expect([s.area, s.per, r2(indexOf(s, 2).k), indexOf(s, 2).rcr]).toEqual([80, 36, 2.22, 2.25]);
    // 6 × 5에서 3 × 3을 뺀 ㄱ자: 넓이 21, 둘레 22. 기둥 0.6 × 0.5를 빼면 20.7
    const ell = { ring: pts([0, 0], [6000, 0], [6000, 2000], [3000, 2000], [3000, 5000], [0, 5000]), inner: [box(1000, 1000, 1600, 1500)] };
    expect([sizeOf(ell).area.toFixed(3), sizeOf(ell).per]).toEqual(['20.700', 22]);
  });
  it('개수는 올리고, 딱 떨어지는 것은 하나 더하지 않는다. 다른 광속에는 효율을 한 번만 곱한다', () => {
    // 500 × 80 ÷ (4,000 × 0.6 × 0.8) = 20.83, 300 × 16 ÷ (2,000 × 0.6 × 0.8) = 5
    expect([needOf(500, 80, 4000, 0.6, 0.8), needOf(300, 16, 2000, 0.6, 0.8).n, needOf(1, 1, 9000, 0.9, 0.9).n]).toEqual([{ raw: 40000 / 1920, n: 21 }, 5, 1]);
    expect([fluxTo(5000, 'lamp', 'lamp', null), fluxTo(5000, 'lamp', 'out', 0.8), fluxTo(4000, 'out', 'lamp', 0.8), fluxTo(5000, 'lamp', 'out', null)]).toEqual([5000, 4000, 5000, null]);
  });
  it('조명률 표: %와 소수 쉼표와 여러 줄의 머리글을 읽고, 두 줄 사이는 곧게 잇고, 표보다 좁은 방은 모른다', () => {
    const t = readTable(cellsIn('천장\t70\t50\n벽\t50\t30\n바닥\t20\t10\n0.6\t40\t32\n1.0\t52\t44\n2.0\t66\t60\n'));
    if ('bad' in t) throw new Error(t.bad);
    expect([t.cols, t.percent, utilAt(t, 0, 1.5, 'k')!.u.toFixed(3), utilAt(t, 1, 0.8, 'k')!.u.toFixed(3), utilAt(t, 0, 3, 'k'), utilAt(t, 0, 0.59, 'k'), utilAt(t, 0, 0.6, 'k')]).toEqual([['70/50/20', '50/30/10'], true, '0.590', '0.380', { u: 0.66, end: true }, null, { u: 0.4, end: false }]);
    // 방 공간 비는 작을수록 넓은 방이다
    const c = readTable(cellsIn('RCR 80/50 70/30\n1 0,95 0,88\n3 0,75 0,66'));
    if ('bad' in c) throw new Error(c.bad);
    expect([c.percent, utilAt(c, 1, 2, 'rcr')!.u.toFixed(3), utilAt(c, 0, 0.5, 'rcr'), utilAt(c, 0, 3.1, 'rcr')]).toEqual([false, '0.770', { u: 0.95, end: true }, null]);
    expect([cellsIn('a,b\n1,0.5')[1], cellsIn('a, b\n1.0, 0.5')[1]!.map((x) => x.trim()), cellsIn('k;b\n0,6;0,5')[1]]).toEqual([['1', '0.5'], ['1.0', '0.5'], ['0,6', '0,5']]);
    expect(['1 0.5\n2 0.6', 'k a\nb c', 'k a b\n1 0.5\n2 0.6 0.7', 'k a b\n1 0.5\n2 0.6', 'k a\n1 0.5\n1 0.6'].map((x) => readTable(cellsIn(x)))).toEqual([{ bad: 'head', line: 0 }, { bad: 'rows', line: 0 }, { bad: 'cell', line: 2 }, { bad: 'cell', line: 2 }, { bad: 'cell', line: 3 }]);
    expect((readTable(cellsIn('70/50 50/30\n1 0.5 0.4')) as { cols: string[] }).cols).toEqual(['70/50', '50/30']);
  });
});

describe('점마다의 밝기', () => {
  it('광도 × 코사인 ÷ 거리의 제곱이고 보수율을 곱한다. 원뿔의 밖과 작업면보다 낮은 등은 0이다', () => {
    // 1,000 cd, 2 m: 바로 아래 250. 옆으로 2 m면 광도 707 × 0.707 ÷ 8 = 62.5
    expect([luxOf(soft(0, 0, 2000), { x: 0, y: 0 }), luxOf(soft(0, 0, 2000), { x: 0, y: 2000 }), luxOf(soft(0, 0, 2000, 1000, 0.8), { x: 0, y: 0 }), luxOf(soft(0, 0, -100), { x: 0, y: 0 })].map(r2)).toEqual([250, 62.5, 200, 0]);
    // 60° 원뿔(반각 30°), 1,000 lm: 1,000 ÷ (2π × (1 − cos 30°)) = 1,187.95 cd
    const cone: Lit = { ...soft(0, 0, 2000), spread: { k: 'cone', beam: 60, out: 1000 } };
    expect([luxOf(cone, { x: 0, y: 0 }), luxOf(cone, { x: 1150, y: 0 }) > 0, luxOf(cone, { x: 1160, y: 0 })].map((v) => (typeof v === 'number' ? r2(v) : v))).toEqual([296.99, true, 0]);
  });
  it('점은 방의 방향으로 고르게 나눈 칸의 가운데이고, 벽에서 뺀 폭 안의 점은 없다. 평균과 가장 어두운 점과 귀를 낸다', () => {
    const s = room(3000, 2000);
    expect([pointsIn(s, 0, 1000, 0).length, pointsIn(s, 0, 999, 0).length, pointsIn(s, 0, 1000, 600).length, pointsIn(s, 0, 500, 600)[0]]).toEqual([6, 12, 0, { x: 750, y: 750 }]);
    // 기둥의 면에 꼭 놓인 점은 어느 쪽 면이든 방 안이 아니다
    expect([box(300, 200, 500, 800), box(500, 200, 700, 800)].map((q) => pointsIn(room(3000, 2000, q), 0, 1000, 0).length)).toEqual([5, 5]);
    const seen = lightUp(s, [soft(500, 500, 2000)], pointsIn(s, 0, 1000, 0))!;
    const at = (dx: number, dy: number): number => (1000 * 4 * 1e6 * 1e6) / (dx * dx + dy * dy + 4e6) ** 2;
    // I0 × h² ÷ d⁴
    const want = [[0, 0], [1000, 0], [2000, 0], [0, 1000], [1000, 1000], [2000, 1000]].map(([x, y]) => at(x!, y!));
    expect([seen.pts.map((p) => r2(p.e)), r2(seen.avg), r2(seen.min), seen.at, r2(seen.corner!.e), seen.corner!.p]).toEqual([want.map(r2), r2(want.reduce((a, b) => a + b, 0) / 6), r2(at(2000, 1000)), { x: 2500, y: 1500 }, r2(at(2500, 1500)), { x: 3000, y: 2000 }]);
  });
  it('꺾인 방의 모퉁이 너머와 기둥 뒤에는 닿지 않는다. 귀를 스치는 것은 막힌 것이 아니고, 기둥의 두 귀를 꿰는 것은 막힌 것이다', () => {
    const ell: Shape = { ring: pts([0, 0], [6000, 0], [6000, 2000], [2000, 2000], [2000, 6000], [0, 6000]), inner: [] };
    const see = sightIn(ell);
    expect([see({ x: 5000, y: 1000 }, { x: 1000, y: 5000 }), see({ x: 5000, y: 1000 }, { x: 1000, y: 1500 }), see({ x: 3000, y: 1000 }, { x: 1000, y: 3000 })]).toEqual([false, true, true]);
    const post = sightIn(room(6000, 6000, box(2000, 2000, 3000, 3000)));
    expect([post({ x: 1000, y: 1000 }, { x: 4000, y: 4000 }), post({ x: 1000, y: 2500 }, { x: 5000, y: 2500 }), post({ x: 1000, y: 2000 }, { x: 5000, y: 2000 }), post({ x: 1000, y: 1500 }, { x: 5000, y: 1500 })]).toEqual([false, false, true, true]);
    // 튀어나온 모서리와 굽은 벽의 마디는 귀가 아니다
    expect([cornersOf(ell.ring).length, cornersOf(Array.from({ length: 48 }, (_, i) => ({ x: 3000 * Math.cos((i * Math.PI) / 24), y: 3000 * Math.sin((i * Math.PI) / 24) }))).length]).toEqual([5, 0]);
  });
});

/** 배광 파일. rows = 가로 각마다의 광도 */
const ies = (h: number[], rows: number[][], { head = 'IESNA:LM-63-2002', lamps = 1, lm = 1000, times = 1, ballast = 1, second = 1, type = 1, tilt = 'NONE', v = [0, 45, 90] } = {}): string => [head, '[TEST] T-1', '[MANUFAC] 가', `TILT=${tilt}`, `${lamps} ${lm} ${times} ${v.length} ${h.length} ${type} 2 0.3 1.2 0`, `${ballast} ${second} 40`, v.join(' '), h.join(' '), ...rows.map((r) => r.join(' '))].join('\r\n');
describe('배광 파일', () => {
  const read = (t: string) => ((r) => {
    if ('bad' in r) throw new Error(r.bad);
    return r;
  })(readIes(t));
  it('배율과 안정기 계수를 곱한다. 그다음 계수는 1991년 꼴에서만 곱한다. 광속이 -1이면 기구에서 나온 광속을 바로 잰 것이다', () => {
    const rows = [[100, 100, 100]];
    const at = (more: object): number => candela(read(ies([0], rows, more)), 0, 10);
    expect([at({}), at({ times: 2, ballast: 0.9 }), at({ second: 1.1 }), r2(at({ second: 1.1, head: 'IESNA91' }))]).toEqual([100, 180, 100, 110]);
    const a = read(ies([0], rows, { lamps: 2, lm: 1500 }));
    // 아래 반구에 고른 100 cd: 200π lm
    expect([a.lamp, r2(a.out), a.watt, a.wide, a.long, read(ies([0], rows, { lm: -1 })).lamp]).toEqual([3000, r2(200 * Math.PI), 40, 0.3, 1.2, null]);
  });
  it('네 쪽 · 두 쪽(0° ~ 180°, 90° ~ 270°) · 쪽마다 다른 배광을 편다', () => {
    const c = (h: number[], cd: number[]) => ((x) => [0, 30, 90, 180, 270, 330].map((a) => r2(candela(x, a, 0))))(read(ies(h, cd.map((q) => [q, q, q]))));
    expect(c([0, 90], [100, 190])).toEqual([100, 130, 190, 100, 190, 130]);
    expect(c([0, 90, 180], [100, 190, 280])).toEqual([100, 130, 190, 280, 190, 130]);
    expect(c([90, 180, 270], [100, 190, 280])).toEqual([190, 160, 100, 190, 280, 220]);
    expect(c([0, 90, 180, 270, 360], [100, 190, 280, 370, 100])).toEqual([100, 130, 190, 280, 370, 190]);
    // 270°에서 그친 파일은 처음으로 이어진다
    expect(c([0, 90, 180, 270], [100, 190, 280, 370])).toEqual([100, 130, 190, 280, 370, 190]);
    expect([foldTo('quarter', 135), foldTo('half', -30), foldTo('side', 30), foldTo('side', 300)]).toEqual([45, 30, 150, 240]);
    // 광속은 온 둘레로 적분한 것: 고른 배광은 갈래와 상관없이 같다
    expect([[0], [0, 90], [0, 90, 180], [90, 180, 270], [0, 120, 240], [0, 180, 360]].map((h) => r2(read(ies(h, h.map(() => [100, 100, 100]))).out))).toEqual(Array.from({ length: 6 }, () => r2(200 * Math.PI)));
  });
  it('읽지 못하는 꼴은 까닭을 말한다', () => {
    const rows = [[1, 1, 1]];
    expect([ies([0], rows, { tilt: 'INCLUDE' }), ies([0], rows, { tilt: 'lamp.tlt' }), ies([0], rows, { type: 2 }), ies([0, 45], [[1, 1, 1], [1, 1, 1]]), ies([0], rows, { v: [0, 90, 45] }), ies([0], [[1, 1]]), 'x', ies([0], rows, { times: 0 })].map((t) => (readIes(t) as { bad: string }).bad)).toEqual(['tilt', 'tilt', 'type', 'angles', 'angles', 'form', 'form', 'form']);
  });
  it('돌려 놓은 등은 배광도 돌고, 거울로 놓은 등은 뒤집힌다. 가로 각은 위에서 본 시계 방향이다', () => {
    const x = read(ies([0, 90, 180, 270, 360], [100, 200, 300, 400, 100].map((q) => [q, q, q])));
    const at = (turn: number, flip: boolean, dx: number, dy: number): number => r2(luxOf({ at: { x: 0, y: 0 }, turn, flip, h: 1000, spread: { k: 'ies', ies: x, out: x.out }, keep: 1 }, { x: dx, y: dy }) * 2 ** 1.5);
    // 0°가 +x: 시계 방향이면 −y가 90°다
    expect([at(0, false, 1000, 0), at(0, false, 0, -1000), at(0, false, 0, 1000), at(0, true, 0, 1000), at(Math.PI / 2, false, 0, 1000), at(Math.PI / 2, false, 1000, 0)]).toEqual([100, 200, 400, 200, 100, 200]);
  });
});

describe('늘어놓기', () => {
  const o = { w: 600, d: 600, wall: null, most: null, lines: [], blocks: [] };
  it('드는 개수를 채우는 가장 적은 수를 고르게 놓고, 벽까지는 사이의 절반이다. 벽까지의 거리와 가장 먼 사이를 지킨다', () => {
    const a = arrange(room(6000, 4000), 0, { ...o, n: 6 })!;
    expect([a.cols, a.rows, a.pts]).toEqual([3, 2, pts([1000, 1000], [3000, 1000], [5000, 1000], [1000, 3000], [3000, 3000], [5000, 3000])]);
    const b = arrange(room(6000, 4000), 0, { ...o, n: 6, wall: 500 })!;
    expect([b.pts[0], b.pts[5], b.su, b.sv]).toEqual([{ x: 500, y: 500 }, { x: 5500, y: 3500 }, 2500, 3000]);
    // 하나면 되는 방에도 사이가 2.5 m를 넘지 않게: 3 × 2
    expect(((c) => [c.cols, c.rows, c.pts.length])(arrange(room(6000, 4000), 0, { ...o, n: 1, most: 2500 })!)).toEqual([3, 2, 6]);
    // 폭 2 m 복도는 한 줄
    expect(((c) => [c.cols, c.rows])(arrange(room(20000, 2000), 0, { ...o, n: 5 })!)).toEqual([5, 1]);
  });
  it('기둥과 보에 걸린 자리는 옮기고, 꺾인 방의 밖에는 놓지 않는다', () => {
    const a = arrange(room(6000, 4000, box(2800, 700, 3400, 1300)), 0, { ...o, n: 6 })!;
    expect([a.moved, a.pts.length, a.pts.every((p) => Math.abs(p.x - 3100) >= 599 || Math.abs(p.y - 1000) >= 599)]).toEqual([1, 6, true]);
    const beam = [[pts([0, 2900], [6000, 2900])[0]!, { x: 6000, y: 2900 }], [{ x: 0, y: 3200 }, { x: 6000, y: 3200 }]] as [{ x: number; y: number }, { x: number; y: number }][];
    const b = arrange(room(6000, 4000), 0, { ...o, w: 100, d: 100, n: 6, lines: beam, blocks: bandsOf(beam) })!;
    // 두 줄 사이에 든 작은 등도 보에 걸린 것이다
    expect([b.moved, b.pts.filter((p) => p.y > 2851 && p.y < 3249).length]).toEqual([3, 0]);
    const ell: Shape = { ring: pts([0, 0], [6000, 0], [6000, 3000], [3000, 3000], [3000, 6000], [0, 6000]), inner: [] };
    const c = arrange(ell, 0, { ...o, n: 3 })!;
    expect([c.pts.length, c.pts]).toEqual([3, pts([1500, 1500], [4500, 1500], [1500, 4500])]);
    expect(arrange(room(500, 500), 0, { ...o, n: 1 })).toBeNull();
  });
});

/** 안쪽이 10 × 8 m인 사무실과 4 × 8 m인 창고. 등은 600 × 600 */
class Office extends PlanDoc {
  readonly lamp: ReturnType<PlanDoc['block']>;
  constructor(unit = 4, s = 1, turn = 0) {
    super();
    this.doc.header.set('$INSUNITS', unit);
    this.lamp = this.block('LED등', () => void this.rect([-300 * s, -300 * s, 300 * s, 300 * s]));
    this.at = { x: 0, y: 0, s, turn };
    this.layer('벽체').rect([-200, -200, 14300, 8200]);
    this.rect([0, 0, 10000, 8000]);
    this.rect([10100, 0, 14100, 8000]);
    this.text('사무실', 5000, 4000, { h: 250 });
    this.text('창고', 12000, 4000, { h: 250 });
  }
  put(x: number, y: number, more: object = {}): string {
    const { s, turn } = this.at;
    return this.layer('전등').lamp({ insert: { x: (x * Math.cos(turn) - y * Math.sin(turn)) * s, y: (x * Math.sin(turn) + y * Math.cos(turn)) * s, z: 0 }, rotation: turn, ...more });
  }
  async read(cfg: object = {}): Promise<{ set: RoomLights; st: ReturnType<typeof planApp>['st']; app: ReturnType<typeof planApp>['app'] }> {
    const { st, app } = planApp(this);
    Object.assign(app, { ensureScene: async () => {}, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
    Object.assign(this, { session: st.session });
    const set = await lightsOf(app, st);
    set.set({ lux: 500, plane: 0.8, hang: 2.8, keep: 0.8, lamps: { 'b:LED등': lampOf({ flux: 4000, base: 'out', ufBase: 'out', u: 0.6, watt: 32 }) }, ...cfg });
    return { set, st, app };
  }
}
const inserts = (d: PlanDoc): InsertEntity[] => d.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is InsertEntity => e.type === 'INSERT');

describe('도면에서', () => {
  beforeEach(() => void globalThis.localStorage?.clear?.());
  it('방마다 드는 개수와 놓인 등의 평균과 용량을 낸다. 비어 있는 값은 셈하지 않고 말한다. 범례 밖 · 방 밖 · 겹친 등을 가른다', async () => {
    const d = new Office();
    for (const [x, y] of [[2500, 2000], [7500, 2000], [2500, 6000], [7500, 6000], [2503, 2000]] as P[]) d.put(x, y);
    d.put(20000, 0);
    const { set } = await d.read();
    const [a, b] = set.rooms as [RoomLights['rooms'][number], RoomLights['rooms'][number]];
    // 21개. 놓인 넷은 4 × 4,000 × 0.48 ÷ 80 = 96 lx, 128 W ÷ 80
    expect([a.room.name, a.room.area.toFixed(2), a.need!.n, r2(a.need!.index), a.lights.length, r2(a.now!), a.watt, b.need!.n, b.lights.length]).toEqual(['사무실', '80.00', 21, 2.22, 4, 96, 128, 9, 0]);
    expect([set.twins.length, set.outside.length, b.nowLacks, b.seen]).toEqual([1, 1, ['none'], null]);
    // 점마다: 등 넷에서 바로. 앱과 다른 길로 — 광도는 4,000 ÷ π, 높이 2 m
    const lamps: P[] = [[2500, 2000], [7500, 2000], [2500, 6000], [7500, 6000]];
    const e = (x: number, y: number): number => lamps.reduce((n, [u, v]) => n + ((4000 / Math.PI) * 4 * 0.8) / (((x - u) ** 2 + (y - v) ** 2) / 1e6 + 4) ** 2, 0);
    const grid = Array.from({ length: 16 }, (_, j) => Array.from({ length: 20 }, (_q, i) => e(250 + 500 * i, 250 + 500 * j))).flat();
    expect([a.seen!.pts.length, r2(a.seen!.avg), r2(a.seen!.min), r2(a.seen!.corner!.e)]).toEqual([320, r2(grid.reduce((x, y) => x + y, 0) / 320), r2(Math.min(...grid)), r2(e(0, 0))]);
    set.set({ keep: null, plane: 2.8 });
    expect([set.rooms[0]!.need, set.rooms[0]!.lacks, set.rooms[0]!.seenLacks]).toEqual([null, ['low', 'keep'], ['low']]);
  });
  it('벽의 도면층에 홀로 선 네모와 동그라미는 기둥이다: 넓이에서 빼고 빛을 막고 그 속에 점이 없다. 기둥의 도면층에 그린 것과 답이 같다', async () => {
    const post = async (layer: string, draw: (d: Office) => void) => {
      const d = new Office();
      d.put(5250, 1250);
      draw(d.layer(layer) as Office);
      const { set } = await d.read();
      const a = set.rooms[0]!;
      const at = (x: number, y: number) => a.seen!.pts.find(({ p }) => ((q) => Math.abs(q.x - x) < 1 && Math.abs(q.y - y) < 1)(set.back(p)))?.e;
      return { set, a, at, told: [a.room.area.toFixed(3), a.room.shape.inner.length, a.need!.raw.toFixed(6), a.seen!.pts.length, r2(a.seen!.avg), at(5250, 3250), at(5250, 2250)] };
    };
    const square = (d: Office): void => void d.rect([5000, 2000, 5500, 2500]);
    const [on, off] = [await post('벽체', square), await post('기둥', square)];
    // 80 − 0.25. 500 × 79.75 ÷ 1,920. 등과 기둥의 바로 뒤는 0이고, 기둥 속의 점 하나가 빠진다
    expect(on.told).toEqual(['79.750', 1, (39875 / 1920).toFixed(6), 319, on.told[4], 0, undefined]);
    expect(off.told).toEqual(on.told);
    expect([on.set.read.lone.length, off.set.read.lone.length, on.at(6750, 3250)! > 0]).toEqual([1, 0, true]);
    // 지름 600인 동그라미: 0.2827 m²
    const ring = (d: Office): void => void d.add({ type: 'CIRCLE', center: { x: 5250, y: 2250, z: 0 }, radius: 300 });
    const [wall, col] = [await post('벽체', ring), await post('기둥', ring)];
    expect([wall.a.room.area.toFixed(4), wall.at(5250, 3250), wall.set.read.lone.length]).toEqual([(80 - 0.09 * Math.PI).toFixed(4), 0, 1]);
    expect(col.told).toEqual(wall.told);
  });
  it('겉모습이 비슷한 것은 기둥으로 보지 않는다: 다른 도면층의 가구, 벽의 도면층에 넣은 등, 벽에 붙은 토막, 글을 두른 네모. 홀로 선 짧은 벽은 벽으로 막는다', async () => {
    const d = new Office();
    d.put(5250, 1250);
    d.layer('가구').rect([1000, 1000, 1500, 1500]);
    d.add({ type: 'CIRCLE', center: { x: 2500, y: 6500, z: 0 }, radius: 450 });
    // 등의 네모가 벽의 도면층에 놓였다
    d.layer('벽체').lamp({ insert: { x: 8000, y: 6000, z: 0 } });
    d.layer('실번호').rect([3000, 3000, 3600, 3400]);
    d.text('101', 3300, 3200, { h: 150, align: 1, layer: '실번호' });
    const { set } = await d.read();
    const a = set.rooms[0]!;
    expect([a.room.area.toFixed(3), a.room.shape.inner.length, a.lights.length, set.read.lone.length, set.read.loose.length]).toEqual(['80.000', 0, 2, 0, 2]);
    // 벽에 붙은 400 × 400의 토막은 둘레가 돌아 나가고, 홀로 선 1,200 × 200은 벽이다
    const e = new Office();
    e.layer('벽체').path([4000, 0], [4000, 400], [4400, 400], [4400, 0]);
    e.rect([6000, 3000, 7200, 3200]);
    const b = (await e.read()).set;
    expect([b.rooms[0]!.room.area.toFixed(3), b.rooms[0]!.room.shape.inner.length, b.read.lone.length]).toEqual(['79.600', 1, 0]);
    // 두 문 사이의 300 × 200인 벽 끝은 벽의 줄에 있다
    const f = new PlanDoc();
    f.doc.header.set('$INSUNITS', 4);
    f.layer('벽체').path([1000, 0], [0, 0], [0, 8000], [10000, 8000], [10000, 0], [3100, 0], [3100, -200], [10200, -200], [10200, 8200], [-200, 8200], [-200, -200], [1000, -200], [1000, 0]);
    f.rect([1900, -200, 2200, 0]);
    f.layer('문').line(1900, 0, 1900, 900);
    f.arc(1900, 0, 900, 90, 180);
    f.line(2200, 0, 2200, 900);
    f.arc(2200, 0, 900, 0, 90);
    const { st, app } = planApp(f);
    Object.assign(app, { ensureScene: async () => {}, text: new TextEngine(null) });
    const c = await lightsOf(app, st);
    expect([c.rooms.length, c.rooms[0]!.room.area.toFixed(3), c.rooms[0]!.room.shape.inner.length, c.read.lone.length]).toEqual([1, '80.000', 0, 0]);
  });
  it('둘레를 골라 방으로 삼아도 벽과 기둥의 도면층의 것은 막고, 벽에 걸친 기둥은 방에 나온 데만 뺀다', async () => {
    const d = new Office();
    d.layer('벽체').rect([2000, 2000, 2500, 2500]);
    // 왼쪽 벽에 반쯤 걸친 기둥: 방에 250 × 500
    d.layer('기둥').rect([-250, 5000, 250, 5500]);
    const ring = d.layer('둘레').rect([0, 0, 10000, 8000]);
    const { set } = await d.read();
    expect(await set.pick([ring])).toBe(1);
    expect([set.read.from, set.rooms[0]!.room.area.toFixed(3), set.rooms[0]!.room.shape.inner.length]).toEqual(['pick', '79.625', 2]);
    // 등의 모서리가 기둥의 면(x = 5,000)에 꼭 닿아도 기둥으로 보았다고 말한다(826차)
    const t = new PlanDoc();
    t.doc.header.set('$INSUNITS', 4);
    const lit = t.block('LED등', () => void t.rect([-300, -300, 300, 300]));
    t.layer('벽체').rect([5000, 2000, 5500, 2600]);
    const edge = t.layer('둘레').rect([0, 0, 10000, 8000]);
    t.layer('전등');
    lit({ insert: { x: 4700, y: 2500, z: 0 } });
    const touch = planApp(t);
    Object.assign(touch.app, { ensureScene: async () => {}, text: new TextEngine(null) });
    const g = await lightsOf(touch.app, touch.st);
    await g.pick([edge]);
    expect([g.rooms[0]!.room.area.toFixed(3), g.read.lone.length]).toEqual(['79.700', 1]);
    // 비스듬한 1,000 × 200과 꺾인 벽(1,000 × 200 + 200 × 800)도: 그 도면층의 벽이 방을 두르지 않아도 된다
    const e = new PlanDoc();
    e.doc.header.set('$INSUNITS', 4);
    e.layer('벽체').path([2000, 2000], [2800, 2600], [2680, 2760], [1880, 2160], [2000, 2000]);
    e.path([6000, 4000], [7000, 4000], [7000, 4200], [6200, 4200], [6200, 5000], [6000, 5000], [6000, 4000]);
    const own = e.layer('둘레').rect([0, 0, 10000, 8000]);
    const { st, app } = planApp(e);
    Object.assign(app, { ensureScene: async () => {}, text: new TextEngine(null) });
    const got = await lightsOf(app, st);
    await got.pick([own]);
    expect([got.rooms[0]!.room.area.toFixed(3), got.rooms[0]!.room.shape.inner.length, got.read.lone.length, got.read.loose.length]).toEqual(['79.440', 2, 0, 0]);
  });
  it('m로 그려 돌려 놓은 도면과 거울로 놓은 등도 같다. 고친 값은 앞의 값과 견준다', async () => {
    const d = new Office(6, 0.001, Math.PI / 6);
    d.put(2500, 2000, { scale: { x: -1, y: 1, z: 1 } });
    const { set } = await d.read();
    const [a] = set.rooms.filter((r) => r.room.name === '사무실') as [RoomLights['rooms'][number]];
    expect([a.room.area.toFixed(1), a.need!.n, a.lights.length, a.seen!.pts.length, r2(a.seen!.max)]).toEqual(['80.0', 21, 1, 320, r2(((4000 / Math.PI) * 0.8 * 4) / (4 + 2 * 0.25 ** 2) ** 2)]);
    set.room(a, { lux: 300 });
    const next = set.rooms.find((r) => r.room.name === '사무실')!;
    // 300 × 80 ÷ 1,920 = 12.5
    expect([next.need!.n, next.was!.need, set.rooms.find((r) => r.room.name === '창고')!.need!.n]).toEqual([13, 21, 9]);
  });
  it('조명률 표의 칸을 고르기 전에는 셈하지 않고, 배광 파일의 내용이 없으면 확산으로 보지 않고 말한다. 천장 모듈 속의 등을 센다', async () => {
    const d = new Office();
    const module = d.block('천장판', () => [[-1000, 0], [1000, 0]].forEach(([x, y]) => d.put(x!, y!)));
    d.put(2000, 2000);
    d.layer('천장');
    module({ insert: { x: 6000, y: 4000, z: 0 } });
    const { set } = await d.read({ lamps: { 'b:LED등': lampOf({ flux: 4000, table: 'K\t70/50/20\t50/30/10\n1\t0.5\t0.4\n3\t0.7\t0.6' }) } });
    const at = () => set.rooms[0]!;
    expect([at().lights.length, set.opened, at().lacks, at().seenLacks]).toEqual([3, ['천장판'], ['col'], ['eff']]);
    set.set({ col: '50/30/10' });
    // 지수 2.222: 0.4 + 0.2 × 1.222 ÷ 2
    expect(at().need!.u).toBeCloseTo(0.4 + 0.1 * (80 / 36 - 1), 9);
    set.lamp('b:LED등', { eff: 80, ies: '없는.ies' });
    expect([at().lacks, at().seenLacks]).toEqual([['ies'], ['ies']]);
  });
  it('드는 개수를 늘어놓아 같은 블록으로 넣고, 다시 넣으면 앞의 것을 걷는다. 전기 회로가 이어 읽고, 명령 취소 한 번에 되돌아간다', async () => {
    const d = new Office();
    d.layer('보');
    d.line(0, 1000, 10000, 1000);
    d.line(0, 1300, 10000, 1300);
    const own = d.put(12000, 2000);
    const { set, st, app } = await d.read();
    expect(set.layers.filter((l) => l.on).map((l) => l.key)).toEqual(['보']);
    expect([set.place(ctx(), set.used), set.kept.full]).toEqual([set.layout(set.rooms[0]!)!.pts.length, 1]);
    await set.load();
    const a = (): RoomLights['rooms'][number] => set.rooms[0]!;
    const mine = inserts(d).filter(isLampMark);
    expect([a().lights.length >= 21, a().lights.length, mine.every((e) => e.layer === '전등' && e.block === 'LED등'), mine.some((e) => e.insert.y > 700 && e.insert.y < 1600), set.others(a()).length]).toEqual([true, mine.length, true, false, 0]);
    // 앞서 미리 본 밝기와 넣은 뒤의 밝기가 같다
    expect(r2(a().seen!.avg)).toBe(r2(set.foresee(a())!.avg));
    set.set({ lux: 200 });
    // 200 × 80 ÷ 1,920 = 8.3 → 9
    const n = set.place(ctx(), [a()]);
    await set.load();
    expect([a().need!.n, a().lights.length, inserts(d).length]).toEqual([9, n, n + 1]);
    expect((await circuitsOf(app, st)).kinds.map((k) => [k.name, k.n])).toEqual([['LED등', n + 1]]);
    st.session.undo();
    expect(inserts(d).length).toBe(mine.length + 1);
    // 사람이 놓은 등이 있는 방은 그러라고 할 때만 걷는다
    await set.load();
    const b = set.rooms[1]!;
    expect([set.place(ctx(), [b]), set.place(ctx(), [b], true) > 0, d.doc.entityIndex.has(own)]).toEqual([0, true, false]);
  });
  it('등이 없는 도면에서는 블록을 만들어 넣는다. 긴 등은 방의 긴 쪽을 따라 놓는다', async () => {
    const d = new Office();
    const { set } = await d.read({ lamps: {} });
    const key = set.make(ctx(), 300, 1200);
    set.lamp(key, { flux: 4000, base: 'out', ufBase: 'out', u: 0.6 });
    // 도면에 등이 둘이면 어느 것인지 고른다
    expect(set.rooms[0]!.lacks).toEqual(['lamp']);
    set.set({ lamp: key });
    expect([key, set.kinds.find((k) => k.key === key)!.size, set.rooms[0]!.need!.n]).toEqual(['b:등-300x1200', [300, 1200], 21]);
    set.place(ctx(), set.used);
    const turns = inserts(d).map((e) => [e.insert.x < 10050, Math.round((e.rotation * 180) / Math.PI)]);
    // 사무실은 가로가 길어 90° 돌리고, 창고는 세로가 길어 그대로
    expect([...new Set(turns.map(String))].sort()).toEqual(['false,0', 'true,90']);
    expect(d.doc.layers.has('전기-전등')).toBe(true);
  });
  it('둘레를 골라 방으로 삼는다. 이어진 선도 되고 안의 네모는 기둥이다. 닫히지 않은 것은 말한다', async () => {
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    d.layer('X');
    const all = [d.rect([0, 0, 4000, 3000]), d.rect([1000, 1000, 1500, 1500]), ...d.path([5000, 0], [9000, 0], [9000, 3000], [5000, 3000], [5000, 0]), d.rect([0, 0, 4000, 3000])];
    const open = d.path([0, 9000], [4000, 9000], [4000, 12000]);
    const { st, app } = planApp(d);
    Object.assign(app, { ensureScene: async () => {}, text: new TextEngine(null) });
    const set = await lightsOf(app, st);
    expect([set.rooms.length, await set.pick(open), set.read.bad]).toEqual([0, 0, { open: 1 }]);
    expect([await set.pick(all), set.rooms.map((r) => [r.room.label, r.room.area.toFixed(2)]), set.read.from]).toEqual([2, [['방 1', '11.75'], ['방 2', '12.00']], 'pick']);
  });
  it('굽은 벽의 방은 둥근 대로의 넓이와 0.05 % 안에서 같고, 나눠 그리지 않은 굽은 벽의 바깥에 칸막이가 붙어도 두 방이 이어지지 않는다(825차)', async () => {
    const [d, r, T] = [new PlanDoc(), 4000, 150];
    d.doc.header.set('$INSUNITS', 4);
    d.layer('벽체').rect([-200, -200, 11200, 11200]);
    // 11 × 11 m의 왼쪽 아래 귀에 반지름 4 m인 사분원 방. 두께 150. 바깥 호의 가운데에 두께 100인 칸막이(y 2,500 ~ 2,600)가 닿는다
    const R = r + T;
    const on = (y: number): number => Math.sqrt(R * R - y * y);
    const edge = [d.line(0, 0, r, 0), d.line(0, r, 0, 0), d.arc(0, 0, r, 0, 90)];
    d.arc(0, 0, R, 0, 90);
    d.path([on(2500), 2500], [11000, 2500], [11000, 0], [R, 0]);
    d.path([on(2600), 2600], [11000, 2600], [11000, 11000], [0, 11000], [0, R]);
    const { st, app } = planApp(d);
    Object.assign(app, { ensureScene: async () => {}, text: new TextEngine(null) });
    const set = await lightsOf(app, st);
    // 바깥 호와 x축과 y = h 사이의 넓이
    const under = (h: number): number => (h * on(h) + R * R * Math.asin(h / R)) / 2;
    const want = [(Math.PI * r * r) / 4, 11000 * 2500 - under(2500), 11000 * 8400 - ((Math.PI * R * R) / 4 - under(2600))].map((v) => v / 1e6);
    const off = (): number[] => set.rooms.map((x) => x.room.area).sort((a, b) => a - b).map((v, i) => Math.abs(v / want[i]! - 1));
    expect([set.rooms.length, off().filter((v) => v > 5e-4)]).toEqual([3, []]);
    expect([await set.pick(edge), Math.abs(set.rooms[0]!.room.area / want[0]! - 1) < 5e-4, Math.abs(set.rooms[0]!.room.per / (8 + 2 * Math.PI) - 1) < 5e-4]).toEqual([1, true, true]);
  });
  it('표를 넣고, 등을 지우면 옛것이라고 말하고 맞춘다. 표에 넣은 값이 적혀 있다', async () => {
    const d = new Office();
    const gone = d.put(2500, 2000);
    const { set, st, app } = await d.read();
    expect(await set.insertTable({ ...ctx(), getPoint: async () => ({ point: { x: 20000, y: 0 } }) } as never)).toBe(true);
    const e = d.doc.blocks.get(MODEL_SPACE)!.entities.at(-1)!;
    const rows = (): string[] => ((x) => Array.from({ length: x.rows }, (_, i) => x.cells.slice(i * x.cols, (i + 1) * x.cols).map((c) => c.text).join('|')))(readDrawn(d.doc.entityIndex.get(e.handle) as never, d.doc)!.data);
    expect(rows().map((r) => r.split('|').slice(0, 11).join('|')).slice(1, 3)).toEqual(['방|넓이(m²)|바라는 밝기(lx)|넣을 등|등에서 작업면까지(m)|실지수|조명률|보수율|드는 개수|놓은 개수|광속법의 평균(lx)', '사무실|80.00|500|LED등|2.00|2.22|0.600|0.80|21|1|24']);
    expect([await lateLights(app, st), readTableMark(e)!.cfg!.lamps['b:LED등']!.flux]).toEqual([[], 4000]);
    const at = d.doc.entityIndex.get(gone)!;
    st.session.commit({ label: 'T', ops: [{ kind: 'remove', block: MODEL_SPACE, entity: at, index: d.doc.blocks.get(MODEL_SPACE)!.entities.indexOf(at) }] });
    expect((await lateLights(app, st)).map((t) => t.text)).toEqual(['지금과 다른 조도 계산의 표 1개']);
    await set.refit(ctx());
    expect([await lateLights(app, st), rows()[2]!.split('|')[9]]).toEqual([[], '0']);
  });
  it('엑셀에는 식이 살아 있고 CSV에는 같은 값이 있다. 간직한 값에서 바른 것만 읽는다', async () => {
    const d = new Office();
    for (const x of [2500, 7500]) d.put(x, 4000);
    const { set } = await d.read();
    const cells = lightCells(set, (w) => w);
    const f = (c: number): string => ((x) => (typeof x === 'string' ? x : `${x.v}${x.f ? ` =${x.f}` : ''}`))(cells[1]![c]!);
    expect([f(1), f(4), f(10), f(11), f(12), f(14), f(19)]).toEqual(['80.0000', '2.2222 =2*B2/(D2*C2)', '20.833 =F2*B2/(H2*I2*J2)', '21 =MAX(1,ROUNDUP(K2*(1-1E-6),0))', '504.0 =L2*H2*I2*J2/B2', '48.0 =N2*H2*I2*J2/B2', '0.800 =S2/B2']);
    expect(lightCsv(set, (w) => w).rows[0]!.slice(0, 5)).toEqual(['사무실', '80.0000', '36.0000', '2.0000', '2.2222']);
    const c = cfgOf({ lux: -1, keep: 2, plane: 0, lamps: { a: { flux: 0, base: 'x', u: 0.5 } }, rooms: [{ x: 1 }, { x: 1, y: 2, name: 'A', lux: 300 }], picks: [[], ['1']], step: 0.01 });
    expect([c.lux, c.keep, c.plane, c.lamps.a!.flux, c.lamps.a!.base, c.rooms.length, c.picks, c.step]).toEqual([null, null, 0, null, 'lamp', 1, [['1']], 0]);
    expect(readTableMark({ xdata: [tableMark(c)] } as never)!.cfg).toEqual(c);
    // 긴 조명률 표가 여럿이면 표는 빼고 적는다
    const long = cfgOf({ lamps: Object.fromEntries([1, 2].map((i) => [`b:${i}`, { flux: 5, table: '0.1 '.repeat(3000) }])) });
    expect(readTableMark({ xdata: [tableMark(long)] } as never)!.cfg!.lamps['b:1']).toEqual({ ...long.lamps['b:1'], table: '' });
  });
});
