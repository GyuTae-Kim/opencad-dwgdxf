/** 805차: 지반의 셈(TERRAIN) — 높이의 글과 짝, 삼각망과 꺾이는 선, 튀는 점, 등고선, 터파기, 단면과 평균 단면법. 답은 손셈이다 */
import { describe, expect, it } from 'vitest';
import { type Ridge, type Shot, buildGround } from '../src/edit/ground/build';
import { contours, smoothed } from '../src/edit/ground/contour';
import { pairHeights, readHeight } from '../src/edit/ground/heights';
import { aprons, reached, tidyRing } from '../src/edit/ground/pit';
import { alongCut, crossAt, endAreas, pathOf, stations, zOf } from '../src/edit/ground/section';
import { type Facet, Finder, type P2, type Piece, area, cutFill, flat, keep, overlay, zAt } from '../src/edit/ground/soup';
import { rimsOf } from '../src/edit/ground/rims';
import { fillLoops } from '../src/edit/ground/tin';

type Z = [number, number, number];
const shots = (l: readonly Z[]): Shot[] => l.map(([x, y, z], i) => ({ x, y, z, src: `p${i}` }));
/** 가로세로 n칸, 칸마다 w m인 격자 */
const grid = (n: number, w: number, z: (x: number, y: number) => number): Z[] => Array.from({ length: (n + 1) ** 2 }, (_, i): Z => ((x, y) => [x, y, z(x, y)])((i % (n + 1)) * w, Math.floor(i / (n + 1)) * w));
const ridge = (...pts: [number, number, number | null][]): Ridge => ({ src: 'r', closed: false, pts: pts.map(([x, y, z]) => ({ x, y, z })) });
const height = (faces: Facet[], x: number, y: number): number | null => ((f) => (f ? +zAt(f, { x, y }).toFixed(6) : null))(new Finder(faces).at({ x, y }));
const box = (x0: number, y0: number, x1: number, y1: number): P2[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const sum = (l: readonly Piece[], cut: boolean): number => l.reduce((n, p) => n + (p.cut === cut ? p.sum : 0), 0);
const against = (g: Facet[], plan: Facet[]): Piece[] => {
  const out: Piece[] = [];
  overlay(g, new Finder(plan), (ring, a, b) => void out.push(...cutFill(ring, a, b)));
  return out;
};
/** 바닥 floor를 z까지 파고 1 : n으로 올린 것 */
function dig(g: Facet[], floor: P2[], z: number, n: number): number {
  const from = new Map<Piece, Facet>();
  overlay(g, new Finder(aprons(floor, 100).map((f): Facet => ({ ...f, z, a: f.a / n, b: f.b / n }))), (ring, a, b) => {
    for (const p of cutFill(ring, a, b)) if (p.cut) from.set(p, b);
  });
  const banks = reached([...from.keys()], (p) => p.ring.filter((c) => Math.abs(zAt(from.get(p)!, c) - z) < 1e-7).length > 1);
  return sum(banks, true) + sum(against(g, fillLoops([floor])!.map((ring) => ({ ...flat(z), ring }))), true);
}

describe('높이의 글', () => {
  it('높이를 읽고, 지반에서 잰 것과 번호는 읽지 않는다. 글은 늘 놓이는 쪽의 점과 짝이다', () => {
    expect(['12.34', 'EL. 12.34', 'EL+12.34', 'E.L 12,34 m', '\u00b10.00', '-3.5', '표고 101.2', '1234', 'GL-1.2', '12.34+5', 'P12', '12.3456'].map((t) => readHeight(t)?.z ?? null)).toEqual([12.34, 12.34, 12.34, 12.34, 0, -3.5, 101.2, 1234, null, null, null, null]);
    // 점의 오른쪽 위에 적은 글: 옆 점의 글이 더 가까워도 제 것이다
    const marks = [0, 2.2, 4.4, 20].map((x) => ({ x, y: 0 }));
    const text = (x: number): { ring: P2[]; h: number } => ({ h: 1, ring: box(x + 0.5, 0.2, x + 2.1, 1.2) });
    expect(pairHeights(marks, [text(0), text(2.2), text(4.4)]).of).toEqual([0, 1, 2, -1]);
    // 흔한 자리가 없고 두 점의 한가운데면 정하지 않는다
    expect(pairHeights([{ x: 0, y: 0 }, { x: 3, y: 0 }], [{ h: 1, ring: box(1, 0, 2, 1) }])).toEqual({ of: [-1, -1], unsure: [0] });
  });
});

describe('지반', () => {
  it('옹벽의 선을 건너 잇지 않고, 높이가 없는 귀는 점과 앞뒤에서 얻고, 만나는 선의 다른 높이와 쓰지 못한 선을 말한다', () => {
    const wall = (x: number): number => (x > 10 ? 3 : 0);
    const flatWall = grid(4, 5, (x) => 10 + wall(x)).filter(([x]) => x !== 10);
    const edges = [ridge([10, 0, 10], [10, 20, 10]), ridge([10.1, 0, 13], [10.1, 20, 13])];
    const g = buildGround(shots(flatWall), edges)!;
    expect([height(g.faces, 9.9, 7.3), height(g.faces, 10.2, 12.9), height(g.faces, 10.05, 3.3)]).toEqual([10, 13, 11.5]);
    expect(height(buildGround(shots(flatWall), [])!.faces, 9.9, 7.3)).not.toBe(10);
    // 가운데 귀는 두 끝의 점 사이에서
    const b = buildGround(shots(grid(2, 10, (x) => x / 10)), [ridge([0, 0, null], [7, 7, null], [20, 20, null]), ridge([3, 1, null], [4, 9, null])])!;
    expect([b.bare, height(b.faces, 7, 7), b.odd]).toEqual([['r'], 0.7, []]);
    const x = buildGround(shots(grid(2, 10, () => 5)), [ridge([1, 1, 5], [9, 9, 5]), ridge([1, 9, 7], [9, 1, 7])])!;
    expect([x.crossing.map((c) => [+c.at.x.toFixed(6), +c.at.y.toFixed(6), ...c.z]), height(x.faces, 5, 5), x.lost]).toEqual([[[5, 5, 5, 7]], 6, []]);
  });

  it('0과 소수점을 빠뜨린 점과 튀는 점을 까닭과 함께 말하고, 한자리의 높이는 둘레에 가까운 것을 쓰고, 긴 바깥 세모를 벗긴다', () => {
    const land = grid(6, 10, (x, y) => 20 + x / 50 + y / 40);
    const bad = land.map((p, i): Z => (i === 8 ? [p[0], p[1], 0] : i === 24 ? [p[0], p[1], 2085] : i === 40 ? [p[0], p[1], 60] : p));
    const g = buildGround(shots([...bad, [10, 0, 99]]), [])!;
    expect(g.odd.map((o) => [o.src, o.by])).toEqual([['p24', 100], ['p40', null], ['p8', 0]]);
    expect(g.same.map((s) => [s.z, s.used])).toEqual([[[20.2, 99], 20.2]]);
    expect([buildGround(shots(land), [])!.odd, buildGround(shots(grid(6, 10, (x) => (x > 30 ? 4 : 0.3))), [])!.odd]).toEqual([[], []]);
    // 가파른 능선과 골에 격자로 찍은 점은 모두 성하다: 전에는 꼭대기 줄이 걸린 뒤 그 옆 줄이 차례로 걸렸다(807차). 넣은 잘못은 그대로 찾는다
    const roof = (k: number): Z[] => grid(7, 10, (x, y) => 60 + k * Math.abs(x - 30) - y / 50);
    expect([-0.6, 0.6].map((k) => buildGround(shots(roof(k)), [ridge([30, 0, 60], [30, 70, 58.6])])!.odd.length)).toEqual([0, 0]);
    expect(buildGround(shots(roof(-0.6).map((p, i): Z => (i === 28 ? [p[0], p[1], p[2] + 50] : p))), [])!.odd.map((o) => o.src)).toEqual(['p28']);
    // 이웃과의 차가 본디 큰 가파른 땅에서도, 둘레의 면을 이은 높이에서 30 m 떨어진 점을 묻는다. 성한 점은 묻지 않는다(808차)
    const crest = (up: number): Z[] => [...grid(5, 20, (x, y) => 200 - 0.5 * Math.abs(x - 45) - y / 10 + (x === 20 && y === 40 ? up : 0)), ...[0, 20, 40, 60, 80, 100].map((y): Z => [45, y, 200 - y / 10])];
    expect([30, 0].map((up) => buildGround(shots(crest(up)), [])!.odd.map((o) => o.src))).toEqual([['p13'], []]);
    // 볼록한 땅의 꼭대기: 둘레는 10 안팎이고 제 높이는 15라 가운뎃값만 보면 나누어 맞지 않는다. 둘레 너머의 면을 이으면 맞는다(810차)
    const dome = grid(6, 10, (x, y) => 15.2 - 0.45 * Math.min(18, Math.hypot(x - 20, y - 20)));
    const top = dome.findIndex((p) => p[0] === 20 && p[1] === 20);
    expect(buildGround(shots(dome.map((p, i): Z => (i === top ? [p[0], p[1], 1520] : p))), [])!.odd.map((o) => [o.src, o.by])).toEqual([[`p${top}`, 100]]);
    // 가장자리에서 잘못 셋이 나란하면 가운데의 것은 성한 이웃이 하나뿐이다: 그 너머의 이웃으로 본다(814차)
    const edge = grid(4, 5, (x, y) => 44 + x / 50 + y / 100).map(([x, y, z]): Z => [x === 5 && y === 10 ? 2.5 : x, y, z]);
    const mid = edge.findIndex((p) => p[0] === 0 && p[1] === 10);
    const near = (i: number): number => [mid, ...edge.flatMap((p, j) => (p[0] === 0 && Math.abs(p[1] - 10) === 5 ? [j] : []))].indexOf(i);
    const three = buildGround(shots(edge.map((p, i): Z => (near(i) < 0 ? p : [p[0], p[1], near(i) ? 0 : 4410]))), [])!.odd;
    expect(three.map((o) => o.by).sort((a, b) => a! - b!)).toEqual([0, 0, 100]);
    // 옹벽 아래의 높이가 정말 0인 땅은 적지 않은 것이 아니다(807차)
    expect(buildGround(shots(grid(6, 10, (x) => (x > 30 ? 3 : 0))), [])!.odd).toEqual([]);
    // 땅의 귀와 그 옆이 함께 소수점을 빠뜨렸으면 귀의 점은 성한 이웃이 하나뿐이다: 전에는 아무 말이 없었다(815차)
    const nook = grid(4, 20, (x, y) => 28.3 + x / 50 + y / 100).map(([x, y, z], i): Z => [i === 6 ? 26 : x, i === 6 ? 26 : y, z]);
    expect(buildGround(shots(nook.map((p, i): Z => (i === 0 || i === 1 ? [p[0], p[1], Math.round(p[2] * 100)] : p))), [])!.odd.map((o) => [o.src, o.by]).sort()).toEqual([['p0', 100], ['p1', 100]]);
    // 옹벽 아래가 0을 지나는 데의 점: 곁의 아래쪽 점들도 0 곁이다(815차)
    const foot: Z[] = [[-25.7, 12.8, -0.03], [-21.1, 4.3, 0.12], [-1.4, 0.8, 0.02], [-8.2, 18.6, -0.17], [8.1, -2.6, 2.79], [3.6, 19, 2.62], [22.2, -3.7, 2.24]];
    expect(buildGround(shots(foot), [ridge([0, 0, 0], [0, 18.2, -0.28]), ridge([0.05, 0, 3], [0.05, 18.2, 2.72])])!.odd).toEqual([]);
    // 평평한 둑의 한쪽 비탈에 점이 다섯뿐인 땅: 가장 낮은 것이 걸린 뒤 옆의 것이 차례로 걸렸다(815차)
    const bank = [...Array.from({ length: 36 }, (_, i): Z => [(i % 6) * 10 + 9, Math.floor(i / 6) * 10, 34 + 0.01 * (i % 6)]), ...Array.from({ length: 5 }, (_, j): Z => [0, j * 12.5, 27 + 0.3 * ((j * 2) % 3)])];
    expect(buildGround(shots(bank), [])!.odd).toEqual([]);
    // ㄴ자로 잰 땅: 빈 귀는 30 m 변의 세모로 덮인다
    const el = grid(6, 10, () => 1).filter(([x, y]) => x <= 20 || y <= 20);
    const whole = (t: number): number => Math.round(buildGround(shots(el), [], t)!.faces.reduce((n, f) => n + area(f.ring), 0));
    expect([whole(0), whole(20)]).toEqual([2800, 2050]);
  });

  it('꺾인 땅의 귀는 튀는 점이 아니다: 성한 이웃이 둘뿐인 귀와, 비탈에 점이 몇 개뿐인 귀(835차)', () => {
    // 폭 8 m인 마루(x 23 ~ 31)의 양쪽이 1 m에 0.79 m씩 낮아지는 둑에 6.5 × 10.3 m 격자로 찍었다. (39, 61.8)의 높이만 0으로 잘못 적음: 전에는 그 오른쪽의 가장자리 점도 5 m 튀었다고 했다
    const dam = (x: number, y: number): number => +(30 - 0.79 * Math.max(0, Math.abs(x - 27) - 4) - 0.014 * y).toFixed(2);
    const g = buildGround(shots(Array.from({ length: 64 }, (_, k): Z => ((x, y) => [x, y, k === 54 ? 0 : dam(x, y)])((k >> 3) * 6.5, (k % 8) * 10.3))), [])!;
    expect(g.odd.map((o) => [o.at.x, +o.at.y.toFixed(1), o.by])).toEqual([[39, 61.8, 0]]);
    // 마루(x 125까지) 너머의 비탈에 점이 넷뿐이고 모두 한 면 위에 있다: 가장 낮은 귀와 그 이웃은 튀는 점이 아니다
    const h = (x: number, y: number): number => +(38 - 0.5 * Math.max(0, x - 125) + 0.011 * y).toFixed(2);
    const spots: Z[] = [[0, 0], [60, 0], [125, 0], [122.1, 13.7], [125, 29.6], [60, 60], [0, 90], [90, 100], [125, 150], [0, 195], [60, 195], [125, 195], [172.6, 41.8], [172.2, 109.9], [179.6, 194.7], [179.6, 0]].map(([x, y]): Z => [x!, y!, h(x!, y!)]);
    expect(buildGround(shots(spots), [])!.odd).toEqual([]);
    // 같은 데에 정말 튀는 점을 적으면 말한다
    expect(buildGround(shots(spots.map((p, i): Z => (i === 15 ? [p[0], p[1], p[2] - 40] : p))), [])!.odd.map((o) => o.at.x)).toEqual([179.6]);
  });
  it('등고선은 점의 높이를 꼭 지나도 갈라지지 않고, 평평한 데에 어지러운 선을 내지 않으며, 매끈하게 해도 서로 지나지 않는다', () => {
    const net = (l: Z[]): Parameters<typeof contours>[0] & { hard: Uint8Array } => ((g) => ({ ...g.tin, dead: g.dead }))(buildGround(shots(l), [])!);
    // 뿔: 가운데 10, 축을 따라 1 m에 1씩 낮다. 짝수 높이는 점의 높이와 같다. 등고선은 한 대각선이 2(10 - z)인 마름모
    const cone = contours(net(grid(8, 2, (x, y) => 10 - Math.abs(x - 8) - Math.abs(y - 8))), 1).filter((c) => c.closed);
    expect(cone.map((c) => [c.z, Math.round(Math.abs(area(c.pts)))])).toEqual([3, 4, 5, 6, 7, 8, 9].map((z) => [z, 2 * (10 - z) ** 2]));
    expect(contours(net(grid(4, 5, (x) => (x > 9 ? 2 : x / 5))), 1).map((c) => [c.z, c.closed, c.pts.every((p) => Math.abs(p.x - 5 * c.z) < 1e-9)])).toEqual([[1, false, true], [2, false, true]]);
    const hills = net(grid(8, 5, (x, y) => 5 * Math.sin(x / 6) * Math.cos(y / 9) + (Math.round(x * 7 + y * 3) % 5) / 4));
    const lines = contours(smoothed(hills), 0.5);
    const segs = lines.flatMap((c) => c.pts.slice(1).map((p, i) => ({ k: c.k, a: c.pts[i]!, b: p })));
    const side = (a: P2, b: P2, c: P2): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    let met = 0;
    segs.forEach((s, i) => segs.slice(i + 1).forEach((t) => void (s.k !== t.k && side(s.a, s.b, t.a) * side(s.a, s.b, t.b) < -1e-9 && side(t.a, t.b, s.a) * side(t.a, t.b, s.b) < -1e-9 && met++)));
    expect([lines.length > 20, met, lines.some((c) => c.pts.length > 3 * (contours(hills, 0.5).find((o) => o.k === c.k)?.pts.length ?? 1e9))]).toEqual([true, 0, true]);
  });
});

describe('깎기와 쌓기', () => {
  const level = buildGround(shots(grid(6, 10, () => 10)), [])!.faces;
  it('네모 바닥의 터파기는 각뿔대의 부피이고, 들어간 귀에서는 먼저 닿는 비탈이 이기고, 골짜기 너머의 언덕은 파지 않는다', () => {
    // 10 × 6 바닥, 깊이 3, 1:0.5 → 위는 13 × 9
    const frustum = (3 / 6) * (2 * 10 * 6 + 10 * 9 + 13 * 6 + 2 * 13 * 9);
    expect(dig(level, box(20, 25, 30, 31), 7, 0.5)).toBeCloseTo(frustum, 6);
    // ㄴ자: 한 변 4인 네모 셋. 깊이 2, 1:1 → 넓이 (48 + 32t + 4t² - t²)를 0 ~ 2로 모은 것
    const el = tidyRing([[20, 20], [28, 20], [28, 24], [24, 24], [24, 28], [20, 28]].map(([x, y]) => ({ x: x!, y: y! })));
    expect(dig(level, el, 8, 1)).toBeCloseTo(48 * 2 + 32 * 2 + (4 - 0) * (8 / 3), 6);
    // 골짜기(5)가 바닥을 두른 언덕(10): 비탈은 골짜기에서 땅에 닿는다
    const moat = buildGround(shots(grid(12, 5, (x, y) => ((r) => (r <= 5 ? 10 : r <= 15 ? 4 : 30))(Math.max(Math.abs(x - 30), Math.abs(y - 30))))), [])!.faces;
    const near = moat.filter((f) => f.ring.every((p) => Math.max(Math.abs(p.x - 30), Math.abs(p.y - 30)) <= 15.001));
    expect(dig(moat, box(28, 28, 32, 32), 5, 1)).toBeCloseTo(dig(near, box(28, 28, 32, 32), 5, 1), 9);
  });

  it('깎기와 쌓기를 상쇄하지 않는다. 거의 겹친 귀가 있는 조각도 잃지 않는다', () => {
    const slope = buildGround(shots(grid(4, 5, (x) => x / 10)), [])!.faces;
    const w = against(slope, [{ ...flat(1), ring: box(-1, -1, 21, 21) }]);
    // 단면은 밑변 10, 높이 1인 세모. 너비 20
    expect([sum(w, true), sum(w, false)].map((v) => +v.toFixed(6))).toEqual([100, 100]);
    const ring = keep([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 4 - 1e-13, y: 4 }, { x: 0, y: 4 }], (p) => 3 - p.x + p.y);
    expect(ring).toEqual([{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 1 }, { x: 4, y: 4 }, { x: 0, y: 4 }]);
  });

  it('깎고 쌓는 자리의 테두리는 조각의 변이 어긋나게 나뉘어도 한 고리이고, 빈 데는 거꾸로 돌고, 귀만 닿은 두 자리는 두 고리다(806차)', () => {
    const slope = buildGround(shots(grid(4, 5, (x) => x / 10)), [])!.faces;
    // 계획면을 지반의 세모와 다른 데서 나눈 네 조각으로
    const w = against(slope, [box(-1, -1, 7, 21), box(7, -1, 21, 8), box(7, 8, 21, 21)].map((ring) => ({ ...flat(1), ring })));
    const rims = (cut: boolean): [number, number][] => rimsOf(w.filter((p) => p.cut === cut)).map((r) => [r.length, +area(r).toFixed(6)]);
    expect([rims(true), rims(false)]).toEqual([[[4, 200]], [[4, 200]]]);
    const hole = [box(0, 0, 30, 10), box(0, 20, 30, 30), box(0, 10, 10, 20), box(20, 10, 30, 20)].map((ring) => ({ ring }));
    expect(rimsOf(hole).map((r) => [r.length, area(r)])).toEqual([[4, 900], [4, -100]]);
    expect(rimsOf([{ ring: box(0, 0, 10, 10) }, { ring: box(10, 10, 20, 20) }]).map((r) => area(r))).toEqual([100, 100]);
    // 실처럼 가는 조각이 바깥에 붙어도 테두리가 끊기지 않는다
    expect(rimsOf([{ ring: box(0, 0, 10, 10) }, { ring: [{ x: 0, y: 0 }, { x: 5, y: -1e-6 }, { x: 10, y: 0 }] }]).map((r) => +area(r).toFixed(3))).toEqual([100]);
  });

  it('횡단의 왼쪽은 나아가는 쪽의 왼쪽이고, 끝의 짧은 토막은 제 길이로 세고, 중심선이 점과 변을 지나도 끊기지 않는다', () => {
    const slope = buildGround(shots(grid(4, 5, (_, y) => y / 10)), [])!.faces;
    const [ground, work] = [new Finder(slope), new Finder(against(slope, [{ ...flat(0), ring: box(-1, -1, 21, 21) }]))];
    // 점들을 지나는 중심선: 동쪽으로. 왼쪽(북)이 높다
    const path = pathOf([{ x: 0, y: 10 }, { x: 18, y: 10 }]);
    const list = stations(path.long, 5).map((s) => crossAt(path, s, [10, 5], ground, work));
    expect([list.map((c) => c.s), zOf(list[1]!.ground, -10), zOf(list[1]!.ground, 5), list.map((c) => +c.cut.toFixed(6))]).toEqual([[0, 5, 10, 15, 18], 2, 0.5, [18.75, 18.75, 18.75, 18.75, 18.75]]);
    expect(endAreas(list).cut).toBeCloseTo(18.75 * 18, 6);
    const long = alongCut(pathOf([{ x: 5, y: 0 }, { x: 5, y: 10 }, { x: 15, y: 20 }]), ground, work);
    expect([long.ground.length, zOf(long.ground, 10), +zOf(long.plan, 4)!.toFixed(9), long.ground[0]!.at(-1)!.z]).toEqual([1, 1, 0, 2]);
  });
});
