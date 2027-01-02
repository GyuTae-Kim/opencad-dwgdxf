/** 832차: 앞 차수의 자들이 찾은 것 — 귀에 남은 짧은 벽의 두 쪽이 모두 트인 ㄷ자 방, 1 mm 어긋난 벽과 기둥 사이의 트인 데, 겹쳐 그은 줄, 가지가 겹친 나무, 거꾸로 찍은 주차 방향, 조금 움직인 종단도, 치수에 닿은 번호. 답은 손셈이다 */
import { describe, expect, it } from 'vitest';
import { sameInk } from '../src/app/figblock';
import { SymbolCount } from '../src/app/symbolcount';
import { fillArea } from '../src/edit/parking/fill';
import { dimText, figureOf } from '../src/edit/basis/figure';
import { plainPlan, splitRegion } from '../src/edit/basis/split';
import { basisOf } from '../src/edit/basis/sums';
import { readWalls, standIn } from '../src/edit/wallqty/read';
import { PlanDoc, planApp } from './plansheet';

type Seg = [number, number, number, number];
const read = (walls: readonly Seg[], posts: readonly Seg[] = [], other: readonly Seg[] = []) => {
  const of = (layer: string) => ([a, b, c, d]: Seg) => ({ a: { x: a, y: b }, b: { x: c, y: d }, layer, names: [], dashed: false, on: null });
  return readWalls({ mm: 1, strokes: [...walls.map(of('벽체')), ...posts.map(of('기둥')), ...other.map(of('공구'))], bends: [], fills: [], labels: [] }, (l) => l === '벽체', (x) => x.layer === '기둥', new Set(), false, { cut: true, plies: 'ask', own: [] })!;
};
const areas = (w: ReturnType<typeof read>): number[] => w.rooms.map((r) => Math.round(r.area / 1e4) / 100).sort((a, b) => a - b);

describe('벽과 방 읽기', () => {
  it('귀에 남은 짧은 벽의 두 쪽이 모두 트였어도 ㄷ자 방을 읽는다', () => {
    /** 왼쪽 위의 귀에 길이 L의 벽만 남고, 왼쪽 벽은 1,200, 위의 벽은 안방의 칸막이까지 트였다 */
    const you = (L: number): Seg[] => [[0, 0, 0, 4400], [-150, -150, -150, 4400], [-150, 4400, 0, 4400], [-150, 5600, L, 5600], [-150, 5750, L, 5750], [-150, 5600, -150, 5750], [L, 5600, L, 5750], [1600, 3700, 1600, 5750], [1720, 3820, 1720, 5600], [1600, 5750, 7150, 5750], [1720, 5600, 4480, 5600], [4600, 5600, 7000, 5600], [1600, 3700, 4600, 3700], [1720, 3820, 4480, 3820], [4600, 3700, 4600, 5600], [4480, 3820, 4480, 5600], [0, 0, 7000, 0], [-150, -150, 7150, -150], [7000, 0, 7000, 5600], [7150, -150, 7150, 5750]];
    // 7 × 5.6 − 3 × 1.9 = 33.5
    expect([650, 400, 900].map((L) => areas(read(you(L))))).toEqual(Array(3).fill([4.91, 33.5]));
  });
  it('벽 끝에서 홀로 선 기둥들까지는 그대로 트인 데로 보지 않는다', () => {
    const room: Seg[] = [[0, 0, 9000, 0], [9000, 0, 9000, 6000], [9000, 6000, 0, 6000], [0, 6000, 0, 0], [-200, -200, 9200, -200], [9200, -200, 9200, 6200], [9200, 6200, -200, 6200], [-200, 6200, -200, -200]];
    const post = (x: number): Seg[] => [[x, 2800, x + 400, 2800], [x + 400, 2800, x + 400, 3200], [x + 400, 3200, x, 3200], [x, 3200, x, 2800]];
    expect(read([...room, ...[1000, 2400, 3800, 5200, 6600].flatMap(post)]).rooms.length).toBe(1);
  });
  it('벽의 면이 기둥의 옆면과 한 줄이면 1 mm 어긋나도 그 사이의 트인 데를 막는다', () => {
    // 3.6 × 2.8 m 방의 가운데로 나온 두께 100의 벽과, 맞은편 벽에서 나온 기둥 사이 1,200
    const plan = (top: number, foot: number): number[] => areas(read([[0, 0, 1450, 0], [1850, 0, 3600, 0], [3600, 0, 3600, 2800], [3600, 2800, 1550, 2800], [1550, 2800, 1550, 1400], [1550, 1400, 1450, 1400], [1450, 1400, 1450, 2800], [1450, 2800, 0, 2800], [0, 2800, 0, 0], [-200, -200, 1450, -200], [1850, -200, 3800, -200], [3800, -200, 3800, 3000], [3800, 3000, -200, 3000], [-200, 3000, -200, -200]], [[1450 + foot, -200, 1850, -200], [1850, -200, 1850, 200], [1850, 200, 1450 + top, 200], [1450 + top, 200, 1450 + foot, -200]]));
    expect([plan(0, 0), plan(0.5, -0.5), plan(-0.5, 0.5)].map((l) => l.length)).toEqual([2, 2, 2]);
  });
  it('호 없이 선 하나로 열어 그린 문짝의 끝이 기둥에 닿을 듯해도 그 사이를 막지 않는다', () => {
    // 9,210 × 3,250의 아래 벽에 문 900(3,210 ~ 4,110), 문짝은 위로 900, 그 20 위에 570 × 640 기둥
    const walls: Seg[] = [[4110, 0, 9210, 0], [9210, 0, 9210, 3250], [9210, 3250, 0, 3250], [0, 3250, 0, 0], [0, 0, 3210, 0], [3210, 0, 3210, -200], [3210, -200, -200, -200], [-200, -200, -200, 3450], [-200, 3450, 9410, 3450], [9410, 3450, 9410, -200], [9410, -200, 4110, -200], [4110, -200, 4110, 0]];
    const post: Seg[] = [[2995, 920, 3565, 920], [3565, 920, 3565, 1560], [3565, 1560, 2995, 1560], [2995, 1560, 2995, 920]];
    const w = readWalls({ mm: 1, strokes: [...walls.map((s) => [s, '벽체'] as const), ...post.map((s) => [s, '기둥'] as const), [[3210, 0, 3210, 900], '문'] as const].map(([[a, b, c, d], layer]) => ({ a: { x: a, y: b }, b: { x: c, y: d }, layer, names: [], dashed: false, on: null })), bends: [], fills: [], labels: [] }, (l) => l === '벽체', (x) => x.layer === '기둥', new Set(), false, { cut: true, plies: 'ask', own: [] })!;
    expect([areas(w), w.rooms[0]!.isles]).toEqual([[29.57], 1]);
  });
  it('벽의 도면층에 홀로 선 기둥에 등의 블록이 걸쳐도 그 기둥을 센다. 블록이 아닌 선이면 벽의 끝이다', () => {
    const room: Seg[] = [[0, 0, 9000, 0], [9000, 0, 9000, 6000], [9000, 6000, 0, 6000], [0, 6000, 0, 0], [-200, -200, 9200, -200], [9200, -200, 9200, 6200], [9200, 6200, -200, 6200], [-200, 6200, -200, -200]];
    const post: Seg[] = [[4000, 2800, 4450, 2800], [4450, 2800, 4450, 3280], [4450, 3280, 4000, 3280], [4000, 3280, 4000, 2800]];
    // 600 × 600의 한 변이 기둥의 오른쪽 면 위에서 끝난다
    const box: Seg[] = [[4450, 3000, 5050, 3000], [5050, 3000, 5050, 3600], [5050, 3600, 4450, 3600], [4450, 3600, 4450, 3000]];
    const lone = (...names: string[]): number => standIn({ mm: 1, strokes: [...[...room, ...post].map((s) => [s, '벽체', []] as const), ...box.map((s) => [s, '전등', names] as const)].map(([[a, b, c, d], layer, names]) => ({ a: { x: a, y: b }, b: { x: c, y: d }, layer, names: [...names], dashed: false, on: null })), bends: [], fills: [], labels: [] }, (l) => l === '벽체', () => false).lone.length;
    expect([lone('LED등'), lone()]).toEqual([1, 0]);
  });
  it('벽의 가운데를 따라 겹쳐 그은 두 세대의 둘레는 트인 데의 창이 아니다', () => {
    const walls: Seg[] = [[0, 0, 4000, 0], [4200, 0, 8000, 0], [8000, 0, 8000, 3000], [8000, 3000, 4200, 3000], [4000, 3000, 0, 3000], [0, 3000, 0, 0], [-200, -200, 8200, -200], [8200, -200, 8200, 3200], [8200, 3200, -200, 3200], [-200, 3200, -200, -200], [4000, 0, 4000, 1000], [4200, 0, 4200, 1000], [4000, 1000, 4200, 1000], [4000, 1900, 4000, 3000], [4200, 1900, 4200, 3000], [4000, 1900, 4200, 1900]];
    const line: Seg = [4100, -1000, 4100, 4000];
    const kinds = (other: Seg[]): string[] => read(walls, [], other).spans.flatMap((s) => s.holes.map((h) => h.kind));
    expect([kinds([]), kinds([line, line]), kinds([line, [4160, -1000, 4160, 4000]])]).toEqual([['open'], ['open'], ['unsure']]);
  });
});

it('가지가 겹친 나무도 모두 같은 기호다. 안에 다른 동그라미가 더 있으면 아니다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  const tree = (x: number, k = 1): string[] => [d.add({ type: 'CIRCLE', center: { x, y: 0, z: 0 }, radius: 1500 * k }), ...[0, 1, 2, 3, 4].map((i) => d.line(x, 0, x + 1100 * k * Math.cos(1.2566 * i), 1100 * k * Math.sin(1.2566 * i)))];
  const first = tree(0);
  for (const x of [20_000, 22_100, 24_200]) tree(x);
  tree(40_000, 2);
  tree(44_200, 2);
  tree(60_000);
  d.add({ type: 'CIRCLE', center: { x: 61_400, y: 0, z: 0 }, radius: 300 });
  const { st, app } = planApp(d);
  const q = new SymbolCount(app, st);
  q.all = [];
  await q.add(first, '나무');
  await q.run();
  expect([q.seen[0]!.hits.length, q.seen[0]!.near.map((h) => h.why.join())]).toEqual([4, ['size', 'size', 'more']]);
});

it('주차 방향을 거꾸로 찍으면 앞머리가 그은 쪽으로 기운다', async () => {
  const ring = [[0, 0], [20_000, 0], [20_000, 16_000], [0, 16_000]].map(([x, y]) => ({ x: x!, y: y! }));
  const kind = { name: '', w: 2500, l: 5000 };
  /** 구획의 앞머리가 놓인 쪽의 x: 줄의 방향 × 기운 쪽 */
  const way = async (turn: number): Promise<number[]> => (await fillArea({ rings: [ring] }, kind, () => kind, { angle: 60, lean: 1, aisle: 5000, clear: 0, back: false, double: false, cross: 0, turn }, { segs: [], solids: [] })).rows.map((r) => Math.round(Math.cos(r.turn) * r.lean));
  const [right, left] = [await way(0), await way(Math.PI)];
  expect([right.length > 0, new Set(right), new Set(left)]).toEqual([true, new Set([1]), new Set([-1])]);
});

it('종단도의 선이 0.07 mm만 움직였거나 서로 반대로 움직여 합이 같아도 다시 그린다', () => {
  const line = (...verts: number[]): never => ({ type: 'LWPOLYLINE', verts: Float64Array.from(verts) }) as never;
  const was = [line(0, 9338.25, 0, 5000, 8663.33, 0)];
  expect([sameInk(was, [line(0, 9338.25, 0, 5000, 8663.33, 0)]), sameInk(was, [line(0, 9338.32, 0, 5000, 8663.33, 0)]), sameInk(was, [line(0, 9339.25, 0, 5000, 8662.33, 0)]), sameInk(was, [])]).toEqual([true, false, false, false]);
});

it('면적 산출 근거의 세모 조각에서 번호가 치수의 글을 비켜 놓인다', () => {
  // 직각 세모 하나(두 변 1.155와 0.949): 45° 돌아 있어 번호가 두 치수 사이에 낀다
  const pts = [[2.0035, 19.7329], [1.1868, 18.9162], [1.8578, 18.2452]].map(([x, y]) => ({ x: x!, y: y! }));
  const loops = [pts.map((a, i) => ({ k: 'line' as const, a, b: pts[(i + 1) % 3]! }))];
  const s = splitRegion(loops, plainPlan(), 0.001, 'tri');
  const b = basisOf(s, 0.5481, 1, { len: 3, area: 2, cutLen: 'round', cutArea: 'round' }, 'parts');
  // 도면의 작은 글 하나가 가운데에 놓였다
  const taken = [[1.6563, 18.9119], [1.6713, 18.8067], [1.705, 18.8115], [1.69, 18.9167]].map(([x, y]) => ({ x: x!, y: y! }));
  const f = figureOf(s, b, 7, 3, 0.1475, [taken]);
  const box = (p: { x: number; y: number }, n: number, h: number, rot: number): { x: number; y: number }[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => ((x, y) => ({ x: p.x + x * Math.cos(rot) - y * Math.sin(rot), y: p.y + x * Math.sin(rot) + y * Math.cos(rot) }))(u! * 0.28 * n * h, v! * 0.5 * h));
  const apart = (p: { x: number; y: number }[], q: { x: number; y: number }[]): boolean => [p, q].some((l) => l.some((a, i) => ((e) => ((f2) => Math.max(...p.map(f2)) <= Math.min(...q.map(f2)) || Math.max(...q.map(f2)) <= Math.min(...p.map(f2)))((z: { x: number; y: number }) => z.x * -e.y + z.y * e.x))({ x: l[(i + 1) % 4]!.x - a.x, y: l[(i + 1) % 4]!.y - a.y })));
  const tags = f.notes.filter((n) => n.tag).map((n) => box(n.p, n.text.length, n.h, n.rot));
  const dims = [taken, ...f.dims.map((x) => ((t) => box(t.p, x.text.length, x.h, t.rot))(dimText(x)))];
  expect([tags.length, tags.every((t) => dims.every((x) => apart(t, x)))]).toEqual([1, true]);
});
