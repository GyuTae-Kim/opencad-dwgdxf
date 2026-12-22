// @vitest-environment jsdom
/**
 * 752차(표는 docs/CHANGELOG.md 752차 절): 답을 손으로 아는 작은 도면으로 편집 명령의 값을 견준다.
 *  (가) OFFSET — 안쪽으로 줄어 사라지는 변·호가 있으면 옛 변의 조각이 남거나 목이 있는 도형이 둘로 나뉘지 않았다.
 *  (나) FILLET — 삼각형처럼 두 변이 양쪽에서 만나면 고른 차례에 따라 셋째 변을 지웠다.
 *  (다) CHAMFER — 폴리선의 두 변을 고르면 거리가 고른 차례가 아니라 그려진 차례를 따랐다.
 */
import { describe, expect, it } from 'vitest';
import type { App } from '../../src/app/app';
import { registerCommands } from '../../src/app/commands';
import { registerModifyCommands } from '../../src/app/modify';
import { lwVertices } from '../../src/core/lwpoly';
import type { Entity, LwPolylineEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { type Input, makeHarness } from '../cmds2/harness';
import { NEG_Z, line, lw } from '../edit/make';

type V = [number, number, number?];
const Q = Math.tan(Math.PI / 8); // 90도 호의 볼록도
const n = (v: number) => +v.toFixed(4) + 0;
const pts = (e: Entity): V[] => lwVertices(e as LwPolylineEntity).map((v) => (Math.abs(v.bulge) > 1e-9 ? [n(v.x), n(v.y), n(v.bulge)] : [n(v.x), n(v.y)]));
/** 시작 꼭짓점과 도는 방향을 맞춘 닫힌 고리(왼쪽 아래부터 반시계) */
const ring = (vs: V[]): V[] => {
  let a = 0;
  vs.forEach((v, i) => (a += v[0] * vs[(i + 1) % vs.length]![1] - vs[(i + 1) % vs.length]![0] * v[1]));
  if (a < 0) vs = vs.map((v, i) => [v[0], v[1], ...(vs[(i + vs.length - 1) % vs.length]![2] ? [-vs[(i + vs.length - 1) % vs.length]![2]!] : [])] as V).reverse();
  const at = vs.reduce((b, v, i) => (v[1] < vs[b]![1] || (v[1] === vs[b]![1] && v[0] < vs[b]![0]) ? i : b), 0);
  return [...vs.slice(at), ...vs.slice(0, at)];
};
const rect = (x0: number, y0: number, x1: number, y1: number): V[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

async function run(cmd: string, es: Entity[], inputs: (h: string[]) => Input[], header: Record<string, number> = {}) {
  const h = makeHarness((doc) => {
    doc.header.set('$INSUNITS', 0);
    for (const [k, v] of Object.entries(header)) doc.header.set(k, v);
  });
  const app = h.app as App;
  (app as unknown as { entity(x: string): Entity | undefined }).entity = (x) => h.doc.entityIndex.get(x);
  registerCommands(app);
  registerModifyCommands(app);
  const hs = es.map((e) => h.add({ ...e, handle: '' } as Entity).handle);
  await h.run(cmd, inputs(hs));
  const model = h.doc.blocks.get(MODEL_SPACE)!.entities;
  return { printed: h.printed, old: hs.map((x) => h.doc.entityIndex.get(x)!), added: model.filter((e) => !hs.includes(e.handle)) as LwPolylineEntity[] };
}
const pick = (h: string, x: number, y: number): Input => ({ pick: h, at: [x, y] });

describe('OFFSET', () => {
  /** 간격띄운 새 객체들의 고리(왼쪽 것부터) */
  const offset = async (e: Entity, d: string, at: [number, number], side: [number, number]) => {
    const r = await run('OFFSET', [e], (h) => [d, pick(h[0]!, ...at), { click: side }, '']);
    return r.added.map((x) => ring(pts(x))).sort((a, b) => a[0]![0] - b[0]![0]);
  };
  const chamfered = () => lw([[0, 0], [40, 0], [40, 27], [37, 30], [0, 30]], true);
  const octagon = () => lw([[3, 0], [37, 0], [40, 3], [40, 27], [37, 30], [3, 30], [0, 27], [0, 3]], true);

  it('작은 모따기가 사라지는 안쪽 간격띄우기는 네모(전에는 사라진 변 둘레에 꼬인 꼭짓점이 남았다)', async () => {
    expect(await offset(chamfered(), '10', [20, 0], [20, 10])).toEqual([rect(10, 10, 30, 20)]);
    expect(await offset(octagon(), '10', [20, 0], [20, 10])).toEqual([rect(10, 10, 30, 20)]);
  });
  it('모따기가 남는 거리는 전처럼 — 변 x + y = 67이 3만큼 안으로', async () => {
    const c = n(67 - 3 * Math.SQRT2);
    expect(await offset(chamfered(), '3', [20, 0], [20, 10])).toEqual([[[3, 3], [37, 3], [37, n(c - 37)], [n(c - 27), 27], [3, 27]]]);
  });

  const bell = (half: number) => [[0, 0], [30, 0], [30, 15 - half], [50, 15 - half], [50, 0], [80, 0], [80, 30], [50, 30], [50, 15 + half], [30, 15 + half], [30, 30], [0, 30]] as [number, number][];
  const rooms = [rect(5, 5, 25, 25), rect(55, 5, 75, 25)];
  it('목이 있는 도형: 목 폭이 거리의 두 배보다 좁거나 같으면 두 방으로 나뉜다 — 도는 방향과 상관없이', async () => {
    for (const vs of [bell(3), bell(3).reverse(), bell(5)]) expect(await offset(lw(vs, true), '5', [10, 0], [10, 10])).toEqual(rooms);
  });
  it('목 폭이 거리의 두 배보다 넓으면 하나로 이어진 채(목 폭 20 − 10 = 10)', async () => {
    const [r, ...rest] = await offset(lw(bell(10), true), '5', [10, 0], [10, 10]);
    expect(rest).toEqual([]);
    expect(r).toEqual([[5, 5], [25, 5], [25, 10], [55, 10], [55, 5], [75, 5], [75, 25], [55, 25], [55, 20], [25, 20], [25, 25], [5, 25]]);
  });

  const bump = (b: number) => lw([[0, 0], [60, 0], [60, 40], [35, 40, b], [25, 40], [0, 40]], true);
  it('사라진 호를 사이에 둔 곧은 두 변은 직선으로 잇는다(볼록 반원 r5를 안으로 6, 오목 반원 r5를 밖으로 6)', async () => {
    expect(await offset(bump(1), '6', [5, 0], [5, 10])).toEqual([rect(6, 6, 54, 34)]);
    expect(await offset(bump(-1), '6', [5, 0], [5, -10])).toEqual([rect(-6, -6, 66, 46)]);
  });
  it('호가 남는 거리는 전처럼 — 반지름이 거리만큼 준다', async () => {
    const d = lw([[0, 0], [20, 0, 1], [20, 20], [0, 20]], true);
    expect(await offset(d, '4', [5, 0], [5, 10])).toEqual([[[4, 4], [20, 4, 1], [20, 16], [4, 16]]]);
    expect(await offset(d, '4', [5, 0], [5, -10])).toEqual([[[-4, -4], [20, -4, 1], [20, 24], [-4, 24]]]);
    const r5 = lw([[5, 0], [35, 0, Q], [40, 5], [40, 25, Q], [35, 30], [5, 30, Q], [0, 25], [0, 5, Q]], true);
    expect(await offset(r5, '8', [20, 0], [20, 10])).toEqual([rect(8, 8, 32, 22)]);
    expect(await offset(r5, '3', [20, 0], [20, 10])).toEqual([[[5, 3], [35, 3, n(Q)], [37, 5], [37, 25, n(Q)], [35, 27], [5, 27, n(Q)], [3, 25], [3, 5, n(Q)]]]);
  });
  it('남는 넓이가 없는 거리는 거절한다', async () => {
    for (const e of [lw(rect(0, 0, 40, 30) as [number, number][], true), chamfered()]) {
      const r = await run('OFFSET', [e], (h) => ['15', pick(h[0]!, 20, 0), { click: [20, 12] }, '']);
      expect(r.added).toEqual([]);
      expect(r.printed).toContain('해당 거리로 간격띄우기할 수 없습니다.');
    }
  });
  it('−Z 폴리선(월드 −40..0)도 같은 값', async () => {
    const r = await run('OFFSET', [lw([[0, 0], [40, 0], [40, 27], [37, 30], [0, 30]], true, { ...NEG_Z })], (h) => ['10', pick(h[0]!, -20, 0), { click: [-20, 10] }, '']);
    expect(r.added.map((e) => [ring(pts(e)), e.extrusion?.z ?? 1])).toEqual([[rect(-30, 10, -10, 20), 1]]);
  });
});

describe('FILLET', () => {
  it('삼각형의 두 변은 고른 차례와 상관없이 그 두 변의 꼭짓점을 깎는다(전에는 뒤 변을 먼저 고르면 셋째 변이 사라졌다)', async () => {
    // (40, 0)의 각은 atan(30/40): 접점까지 5 / tan(각/2) = 15 → (25, 0)과 (28, 9)
    const want = [[0, 0], [25, 0, n(Math.tan((Math.PI - Math.atan(0.75)) / 4))], [28, 9], [0, 30]];
    const tri = () => lw([[0, 0], [40, 0], [0, 30]], true);
    for (const order of [[[20, 0], [20, 15]], [[20, 15], [20, 0]]] as [number, number][][]) {
      const r = await run('FILLET', [tri()], (h) => order.map((p) => pick(h[0]!, ...p)), { $FILLETRAD: 5 });
      expect(ring(pts(r.old[0]!))).toEqual(want);
    }
  });
  it('사다리꼴의 마주 보는 두 변은 만나는 쪽(위 꼭짓점 (20, 40))에서 깎는다 — 두 차례 같은 값', async () => {
    const k = 4 / Math.sqrt(5); // 접점까지 2 / tan(각/2) = 4
    for (const order of [[[35, 10], [5, 10]], [[5, 10], [35, 10]]] as [number, number][][]) {
      const r = await run('FILLET', [lw([[0, 0], [40, 0], [30, 20], [10, 20]], true)], (h) => order.map((p) => pick(h[0]!, ...p)), { $FILLETRAD: 2 });
      const v = ring(pts(r.old[0]!));
      expect(v.map((p) => p.slice(0, 2))).toEqual([[0, 0], [40, 0], [n(20 + k), n(40 - 2 * k)], [n(20 - k), n(40 - 2 * k)]]);
    }
  });
  it('폴리선 모두(P)에 반지름 0이면 둥근 모서리를 되돌리고 그 수를 알린다', async () => {
    const r = await run('FILLET', [lw([[5, 0], [35, 0, Q], [40, 5], [40, 25, Q], [35, 30], [5, 30, Q], [0, 25], [0, 5, Q]], true)], (h) => ['P', pick(h[0]!, 10, 0)], { $FILLETRAD: 0 });
    expect(ring(pts(r.old[0]!))).toEqual(rect(0, 0, 40, 30));
    expect(r.printed.join('\n')).toMatch(/(^|\D)4개/);
  });
  it('폴리선 모두에 반지름 5는 전처럼 네 모서리를 깎고 센다', async () => {
    const r = await run('FILLET', [lw(rect(0, 0, 40, 30) as [number, number][], true)], (h) => ['P', pick(h[0]!, 10, 0)], { $FILLETRAD: 5 });
    expect(pts(r.old[0]!).filter((v) => v[2]).length).toBe(4);
    expect(r.printed.join('\n')).toMatch(/(^|\D)4개/);
  });
});

describe('CHAMFER', () => {
  const box = () => lw(rect(0, 0, 40, 30) as [number, number][], true);
  const chamfer = async (order: [number, number][], pre: string[] = [], header: Record<string, number> = { $CHAMFERA: 5, $CHAMFERB: 10 }) =>
    ring(pts((await run('CHAMFER', [box()], (h) => [...pre, ...order.map((p) => pick(h[0]!, ...p))], header)).old[0]!));
  it('첫 거리는 먼저 고른 변에(선 두 개와 같다). 전에는 폴리선이 그려진 차례를 따랐다', async () => {
    expect(await chamfer([[10, 0], [40, 20]])).toEqual([[0, 0], [35, 0], [40, 10], [40, 30], [0, 30]]);
    expect(await chamfer([[40, 20], [10, 0]])).toEqual([[0, 0], [30, 0], [40, 5], [40, 30], [0, 30]]);
    const two = await run('CHAMFER', [line(0, 0, 40, 0), line(40, 0, 40, 30)], (h) => [pick(h[1]!, 40, 20), pick(h[0]!, 10, 0)], { $CHAMFERA: 5, $CHAMFERB: 10 });
    expect(two.old.map((e) => [(e as { start: { x: number; y: number } }).start, (e as { end: { x: number; y: number } }).end].map((p) => [n(p.x), n(p.y)]))).toEqual([[[0, 0], [30, 0]], [[40, 5], [40, 30]]]);
  });
  it('닫는 꼭짓점과 길이·각도 방식도 고른 차례', async () => {
    expect(await chamfer([[0, 20], [10, 0]])).toEqual([[10, 0], [40, 0], [40, 30], [0, 30], [0, 5]]);
    expect(await chamfer([[10, 0], [0, 20]])).toEqual([[5, 0], [40, 0], [40, 30], [0, 30], [0, 10]]);
    // 길이 10은 먼저 고른 변, 다른 변은 10·tan 30°
    const t = n(10 * Math.tan(Math.PI / 6));
    expect(await chamfer([[40, 20], [10, 0]], ['A', '10', '30'])).toEqual([[0, 0], [n(40 - t), 0], [40, 10], [40, 30], [0, 30]]);
    expect(await chamfer([[10, 0], [40, 20]], ['A', '10', '30'])).toEqual([[0, 0], [30, 0], [40, t], [40, 30], [0, 30]]);
  });
});
