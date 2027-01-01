/**
 * 기호가 덮는 데와 빠진 데(COVERAGE — 824차). 화면을 모른다. 길이는 mm, 넓이는 m²
 * AutoCAD에 같은 명령이 없어 규칙은 모두 정한 것이고, 거리와 넓이는 앱이 정하지 않는다
 *  - 덮는 데는 기호마다의 동그라미와 보이는 데가 겹친 것이다. 둘레는 안에 그린 꺾은선(0.5 mm까지 안쪽)이고, 넓이는 꺾은선과 호 사이를 더해 둥근 대로 낸다. 걸어가는 거리면 벽의 튀어나온 귀마다, 거기까지 걸은 만큼 줄어든 동그라미를 더한다
 *  - 빠진 데는 그 둘레들과 방의 둘레가 나눈 면 가운데 덮이지 않은 것이다. 점을 찍어 재지 않으므로 좁은 데도 놓치지 않는다. 거리를 1 mm보다 적게 넘는 데와, 홀로 놓인 1 mm보다 좁은 그늘(826차 — 두 기호의 그늘의 선이 거의 한 줄일 때 생기는 실오라기)은 세지 않는다
 *  - 가장 먼 점은 네모를 넷씩 나눠 가며, 그 네모에서 나올 수 있는 가장 먼 거리가 이미 찾은 것보다 1 mm도 크지 않으면 버리는 법으로 찾는다
 * 일의 양: 방마다 닿는 부채꼴의 수와 둘레를 나눈 토막의 수
 */
import type { Vec2 } from '../../core/model';
import { type Curve, pieceToCurve } from '../hatch/curves';
import { buildGraph } from '../hatch/graph';
import { inRing } from '../light/calc';
import { cross, far, sub, toSeg } from '../runs/plane';
import { type Loop, facesOf, widest } from '../wallqty/faces';
import { type Source, type Space, type Wedge, along } from './space';

/** 동그라미를 안쪽의 꺾은선으로 볼 때 가운데가 안으로 드는 깊이 */
export const SAG = 0.5;
/** 이보다 적게 넘는 데는 셈의 끝자리에서 나온 것이다 */
export const SLACK = 1;

/** 빠진 데 하나 */
export interface Gap {
  /** 첫째가 바깥 둘레, 나머지는 그 안에 덮인 데와 기둥 */
  loops: Vec2[][];
  area: number;
  /** 가장 먼 점과, 거기서 덮는 거리를 넘은 만큼. 벽이나 기둥에 가려 닿는 기호가 없는 데가 있으면 over는 null이고 at은 그런 점 */
  at: Vec2;
  over: number | null;
  /** 그 점에서 기호까지의 길과, 그 기호 */
  path: Vec2[];
  root: number;
}
export interface Cover {
  /** 방의 넓이(m²) */
  area: number;
  /** 닿는 기호가 하나라도 있는지 */
  met: boolean;
  gaps: Gap[];
}
interface Arc {
  a: number;
  b: number;
  n: number;
}
/** 한 자리에서 이 방에 닿는 것 */
interface Beam {
  from: Source;
  /** 덮는 거리. 0보다 작으면 여기서는 덮지 못한다 */
  rho: number;
  own: { w: Wedge; arcs: Arc[] }[];
  /** 보이는 데가 끊기는 선들 */
  shades: [Vec2, Vec2][];
}
export const at = (p: Vec2, t: number, d: number): Vec2 => ({ x: p.x + d * Math.cos(t), y: p.y + d * Math.sin(t) });
export const reach = (p: Vec2, w: Wedge, t: number): [number, number] => [w.near ? along(p, t, w.near) : 0, along(p, t, w.far)];
const TAU = 2 * Math.PI;
export const within = (w: Wedge, t: number, slack = 0): number | null => {
  for (const x of [t, t + TAU, t - TAU]) if (x >= w.a - slack && x <= w.b + slack) return Math.min(w.b, Math.max(w.a, x));
  return null;
};

/** 변의 줄이 rho와 만나는 각들(그 부채꼴 안) */
function crosses(p: Vec2, w: Wedge, rho: number): number[] {
  return [w.near, w.far].flatMap((e) => {
    if (!e) return [];
    const u = sub(e.b, e.a);
    const l = Math.hypot(u.x, u.y);
    const h = cross(sub(e.a, p), u) / l;
    if (Math.abs(h) >= rho) return [];
    // 줄에 내린 발의 쪽
    const foot = Math.atan2(-u.x * Math.sign(h || 1), u.y * Math.sign(h || 1));
    const half = Math.acos(Math.abs(h) / rho);
    return [foot - half, foot + half].flatMap((t) => ((x) => (x !== null && x > w.a && x < w.b ? [x] : []))(within(w, ((t % TAU) + TAU) % TAU)));
  });
}
/** 보이는 데가 끊기는 선들: 이웃한 두 부채꼴의 깊이가 다르면 그 사이가 그늘의 선이다. sides = 보는 점에서 시작하는 두 옆도(온 둘레를 보지 않는 눈 — 825차) */
export function shadesOf(p: Vec2, mine: readonly Wedge[], sides = false): [Vec2, Vec2][] {
  const shades: [Vec2, Vec2][] = [];
  const shade = (t: number, a: number, b: number): void => void (Math.abs(a - b) > 1e-6 && shades.push([at(p, t, Math.min(a, b)), at(p, t, Math.max(a, b))]));
  const [heads, tails] = [new Map<number, Wedge>(), new Map<number, Wedge>()];
  for (const w of mine) (heads.has(w.group) || heads.set(w.group, w), tails.set(w.group, w));
  mine.forEach((w, i) => {
    const [before, next] = [mine[i - 1], mine[i + 1]];
    const joined = (x: Wedge | undefined, y: Wedge | undefined): boolean => !!x && !!y && x.group === y.group && Math.abs(x.b - y.a) < 1e-10;
    const [first, last] = [heads.get(w.group)!, tails.get(w.group)!];
    // 온 둘레를 본 것이면 처음과 끝도 이어진다
    const whole = w.near === null && Math.abs(last.b - first.a - TAU) < 1e-9;
    const [n, f] = reach(p, w, w.b);
    const y = joined(w, next) ? next! : whole && w === last ? first : null;
    if (y) ((q) => (shade(w.b, n, q[0]), shade(w.b, f, q[1])))(reach(p, y, y.a));
    // 귀에서 본 것의 두 옆은 벽이거나 이웃한 칸이다
    else if (w.near || sides) shade(w.b, n, f);
    if (!joined(before, w) && !(whole && w === first) && (w.near || sides)) ((q) => shade(w.a, q[0], q[1]))(reach(p, w, w.a));
  });
  return shades;
}
function beamOf(from: Source, cells: ReadonlySet<number>): Beam | null {
  const rho = -from.cost;
  const { p } = from;
  const mine = from.view.wedges.filter((w) => cells.has(w.cell));
  if (!mine.length) return null;
  const step = rho > SAG ? 2 * Math.acos(1 - SAG / rho) : 1;
  const own = mine.map((w) => {
    const arcs: Arc[] = [];
    if (rho > 0) {
      const cuts = [w.a, ...crosses(p, w, rho).sort((x, y) => x - y), w.b];
      for (let i = 1; i < cuts.length; i++) {
        const [a, b] = [cuts[i - 1]!, cuts[i]!];
        if (b - a < 1e-10) continue;
        // 변에 꼭 닿기만 하는 데가 있으니 두 군데를 본다
        const [[n0, f0], [n1, f1]] = [reach(p, w, a + 0.31 * (b - a)), reach(p, w, a + 0.62 * (b - a))];
        if (Math.min(n0, n1) < rho && Math.max(f0, f1) > rho) arcs.push({ a, b, n: Math.max(1, Math.ceil((b - a) / step - 1e-9)) });
      }
    }
    return { w, arcs };
  });
  const shades = shadesOf(p, mine);
  return { from, rho, own, shades };
}
/** 그 부채꼴에서 그 점이 보이는지. d = 거리, t = 각 */
export function shows(p: Vec2, w: Wedge, d: number, t: number): boolean {
  const x = within(w, t, 1e-9);
  if (x === null) return false;
  const [n, f] = reach(p, w, x);
  return d >= n * (1 - 1e-9) - 1e-6 && d <= f * (1 + 1e-9) + 1e-6;
}
/** 그 점까지의 거리에서 덮는 거리를 뺀 것. 보이지 않으면 null */
function costTo({ from, own }: Beam, q: Vec2): number | null {
  const d = far(from.p, q);
  if (d < 1e-6) return from.cost;
  const t = Math.atan2(q.y - from.p.y, q.x - from.p.x);
  return own.some(({ w }) => shows(from.p, w, d, t)) ? from.cost + d : null;
}
/** 꺾은선으로 본 동그라미 안인지 */
function covers({ from: { p }, rho, own }: Beam, q: Vec2): boolean {
  const d = far(p, q);
  if (d >= rho) return false;
  const t = Math.atan2(q.y - p.y, q.x - p.x);
  for (const { w, arcs } of own) {
    const x = within(w, t);
    if (x === null) continue;
    const [n, f] = reach(p, w, x);
    if (d < n || d > f) continue;
    const arc = arcs.find((c) => x >= c.a && x <= c.b);
    if (!arc) return true;
    const k = Math.min(arc.n - 1, Math.floor(((x - arc.a) / (arc.b - arc.a)) * arc.n));
    const [a, b] = [k, k + 1].map((i) => at(p, arc.a + ((arc.b - arc.a) * i) / arc.n, rho)) as [Vec2, Vec2];
    return cross(sub(b, a), sub(q, a)) >= 0;
  }
  return false;
}

/** 그 점에서 덮는 거리를 가장 적게 넘는 것과 그 만큼. of = 볼 것들(cost의 차례) */
type Cost = (p: Vec2, of?: readonly Beam[]) => { c: number; from: Source } | null;
/** 방 하나의 덮인 데와 빠진 데. all = 벽을 넘겨 셈: 부채꼴을 보지 않고 동그라미만 본다 */
export function coverOf(s: Space, room: number, list: readonly Source[], all = false): Cover {
  const cells = new Set(s.cells.flatMap((c, i) => (c.room === room ? [i] : [])));
  const edges = [...cells].flatMap((i) => s.cells[i]!.edges.map((e) => ({ ...e, inner: e.to >= 0 && cells.has(e.to) })));
  const walls = edges.filter((e) => !e.inner);
  const beams = all ? [] : list.flatMap((x) => beamOf(x, cells) ?? []);
  const discs = all ? list.map((x) => ({ p: x.p, rho: -x.cost, from: x })) : [];
  // --- 나누는 선들 -------------------------------------------------------------------------
  const lines: [Vec2, Vec2][] = walls.map((e) => [e.a, e.b]);
  /** 동그라미의 토막이면 그 가운데와 반지름 */
  const bows: ({ p: Vec2; rho: number } | undefined)[] = [];
  const box = walls.reduce((b, { a }) => [Math.min(b[0]!, a.x), Math.min(b[1]!, a.y), Math.max(b[2]!, a.x), Math.max(b[3]!, a.y)], [Infinity, Infinity, -Infinity, -Infinity]) as [number, number, number, number];
  // 볼록하고 안이 빈 방에서는 덮는 데도 볼록하다: 두 끝이 다른 것의 안이면 그 토막은 덮인 데의 둘레가 아니다
  const after = new Map(walls.map((e) => [e.va, e]));
  const plain = cells.size === 1 && walls.every((e) => ((n) => !!n && cross(sub(e.b, e.a), sub(n.b, n.a)) >= -1e-6)(after.get(e.vb)));
  const rounds = [...beams.filter((b) => !b.from.prev && b.own.every(({ w }) => !w.near)).map((b) => ({ p: b.from.p, rho: b.rho })), ...discs].filter((x) => x.rho > 0);
  const hid = (a: Vec2, b: Vec2, me: Vec2): boolean => (plain || all) && rounds.some((x) => x.p !== me && x.rho > 2 && far(x.p, a) < x.rho - 1 && far(x.p, b) < x.rho - 1);
  const chords = (p: Vec2, rho: number, { a, b, n }: Arc): void => {
    let was = at(p, a, rho);
    for (let i = 1; i <= n; i++) {
      const q = at(p, a + ((b - a) * i) / n, rho);
      if (Math.max(was.x, q.x) >= box[0] && Math.min(was.x, q.x) <= box[2] && Math.max(was.y, q.y) >= box[1] && Math.min(was.y, q.y) <= box[3] && !hid(was, q, p)) (bows[lines.length] = { p, rho }), lines.push([was, q]);
      was = q;
    }
  };
  for (const { from, rho, own, shades } of beams) {
    if (rho <= 0) continue;
    for (const { arcs } of own) for (const a of arcs) chords(from.p, rho, a);
    for (const [a, b] of shades) {
      const [d0, d1] = [far(from.p, a), Math.min(rho, far(from.p, b))];
      if (d1 - d0 > 1e-6) ((t) => lines.push([a, at(from.p, t, d1)]))(Math.atan2(b.y - from.p.y, b.x - from.p.x));
    }
  }
  const ringOf = (rho: number): number => Math.max(8, Math.ceil(TAU / (rho > SAG ? 2 * Math.acos(1 - SAG / rho) : 1)));
  for (const { p, rho } of discs) if (rho > 0) chords(p, rho, { a: 0, b: TAU, n: ringOf(rho) });
  const curves: Curve[] = [];
  const bow: (typeof bows)[number][] = [];
  lines.forEach(([a, b], i) => ((c) => c && (curves.push(c), bow.push(bows[i])))(pieceToCurve({ k: 'line', a, b })));
  const g = buildGraph(curves, { mergeTol: 0.01, sampleTol: 2, gapTol: 0 });
  /** 빠진 면의 둘레에 놓인 꺾은선과 호 사이의 넓이: 덮인 데다 */
  const sliver = (l: Loop): number => l.walk.reduce((n, h) => {
    const x = bow[g.pieces[h >> 1]!.curve];
    if (!x) return n;
    const [u, v] = [g.start(h), g.end(h)].map((k) => sub({ x: g.vx[k]!, y: g.vy[k]! }, x.p)) as [Vec2, Vec2];
    const c = Math.abs(cross(u, v));
    return n + (x.rho * x.rho * Math.atan2(c, u.x * v.x + u.y * v.y) - c) / 2;
  }, 0);
  const { faces, face } = facesOf(g);
  const loops = loopsAround(walls);
  /** 방 안인지: 바깥 둘레와 기둥의 둘레를 함께 센다 */
  const inRoom = (p: Vec2): boolean => loops.reduce((n, l) => (inRing(l, p) ? !n : n), false);
  const near = [...beams].sort((x, y) => x.from.cost - y.from.cost);
  const dark = (p: Vec2): boolean => !near.some((b) => b.rho > 0 && covers(b, p)) && !discs.some((x) => ((d) => d < x.rho && ((n) => ((t) => cross(sub(at(x.p, ((t + 1) * TAU) / n, x.rho), at(x.p, (t * TAU) / n, x.rho)), sub(p, at(x.p, (t * TAU) / n, x.rho))) >= 0)(Math.floor((((Math.atan2(p.y - x.p.y, p.x - x.p.x) + TAU) % TAU) / TAU) * n)))(ringOf(x.rho)))(far(x.p, p)));
  const cost: Cost = (p, of = near) => {
    let best: { c: number; from: Source } | null = null;
    for (const b of of) {
      if (best && b.from.cost >= best.c) break;
      if (best && b.from.cost + far(b.from.p, p) >= best.c) continue;
      const c = costTo(b, p);
      if (c !== null && (!best || c < best.c)) best = { c, from: b.from };
    }
    for (const x of discs) ((c) => (!best || c < best.c) && (best = { c, from: x.from }))(x.from.cost + far(x.p, p));
    return best;
  };
  /** 덮이지 않은 다른 면과 맞닿았는지: 가는 면 여럿으로 갈린 그늘은 한 그늘이다 */
  const beside = (f: (typeof faces)[number], i: number): boolean => f.loops.some((l) => l.walk.some((h) => ((k) => k > 0 && k !== i && faces[k]!.wide >= 0.02 && inRoom(faces[k]!.at) && dark(faces[k]!.at))(face[h ^ 1]!)));
  let area = 0;
  const gaps: Gap[] = [];
  faces.forEach((f, i) => {
    if (!i || !inRoom(f.at)) return;
    area += f.area;
    if (f.wide < 0.02 || !dark(f.at)) return;
    const got = farthest(f.loops, f.at, near, walls, cost, inRoom, all);
    if (got.over !== null && got.over <= SLACK) return;
    if (got.over === null && f.wide < SLACK && !beside(f, i)) return;
    gaps.push({ loops: f.loops.map(({ xs, ys }) => xs.map((x, k) => ({ x, y: ys[k]! }))), area: Math.max(0, f.area - f.loops.reduce((n, l) => n + sliver(l), 0)) / 1e6, ...got });
  });
  gaps.sort((x, y) => y.area - x.area);
  return { area: area / 1e6, met: all ? discs.length > 0 : beams.length > 0, gaps };
}
/** 변들을 이은 둘레들 */
export function loopsAround(edges: readonly { a: Vec2; b: Vec2; va: number; vb: number }[]): Vec2[][] {
  const by = new Map<number, { a: Vec2; b: Vec2; va: number; vb: number }[]>();
  for (const e of edges) ((l) => (l ? void l.push(e) : void by.set(e.va, [e])))(by.get(e.va));
  const out: Vec2[][] = [];
  const left = new Set(edges);
  for (const e of edges) {
    if (!left.has(e)) continue;
    const ring: Vec2[] = [];
    for (let x: (typeof edges)[number] | undefined = e; x && left.has(x); x = by.get(x.vb)?.find((n) => left.has(n))) (left.delete(x), ring.push(x.a));
    out.push(ring);
  }
  return out;
}

/** 벽들이 볼록한 귀로만 한 줄로 이어졌고, 모두 90°까지 도는지(825차: 굽은 벽은 토막이 많아, 둘까지만 보면 그 곁을 토막의 크기까지 잘게 나눈다) */
function bulges(walls: readonly { a: Vec2; b: Vec2; va: number; vb: number }[]): boolean {
  const by = new Map(walls.map((e) => [e.va, e]));
  const heads = new Set(walls);
  let joints = 0;
  for (const e of walls) {
    const next = by.get(e.vb);
    if (!next || next === e) continue;
    if (cross(sub(e.b, e.a), sub(next.b, next.a)) < 0 || !heads.delete(next)) return false;
    joints++;
  }
  if (joints !== walls.length - 1 || by.size !== walls.length) return false;
  const first = [...heads][0]!;
  const start = sub(first.b, first.a);
  return walls.length === 2 || walls.every((e) => ((d) => start.x * d.x + start.y * d.y >= 0 && cross(start, d) >= 0)(sub(e.b, e.a)));
}

/** 빠진 데 하나에서 가장 먼 점 */
function farthest(loops: readonly Loop[], inner: Vec2, beams: readonly Beam[], walls: readonly { a: Vec2; b: Vec2; va: number; vb: number }[], cost: Cost, inRoom: (p: Vec2) => boolean, all: boolean): Omit<Gap, 'loops' | 'area'> {
  const rings = loops.map(({ xs, ys }) => xs.map((x, k): Vec2 => ({ x, y: ys[k]! })));
  const sides = rings.flatMap((r) => r.map((a, i) => ({ a, b: r[(i + 1) % r.length]! })));
  const inGap = (p: Vec2): boolean => rings.reduce((n, l) => (inRing(l, p) ? !n : n), false);
  const deep = ((w) => ({ x: w.x, y: w.y }))(widest(loops));
  let best = { p: inner, c: -Infinity, from: null as Source | null };
  let blind: Vec2 | null = null;
  /** 어느 것에서도 보이지 않는 점의 곁 0.5 mm에서 보이는 점: 있으면 그 그늘은 1 mm보다 좁은 실오라기다(831차: 기둥에 스친 두 선 사이의 그늘 때문에 2.3 m 모자란 먼 점을 말하지 않았다) */
  const beside = (p: Vec2, of: readonly Beam[]): { p: Vec2; c: number; from: Source } | null => {
    for (let i = 0; i < 8; i++) {
      const q = at(p, (i * TAU) / 8, SLACK / 2);
      const got = inRoom(q) ? cost(q, of) : null;
      if (got) return { p: q, ...got };
    }
    return null;
  };
  const see = (p: Vec2, of = beams): void => {
    const sure = cost(p, of);
    const got = sure ? { p, ...sure } : beside(p, of);
    if (!got) blind ??= p;
    else if (got.c > best.c) best = got;
  };
  for (const p of [deep, inner]) see(p);
  // 둘레의 귀는 빠진 데의 끝이다: 보이지 않는 것으로 나와도 그늘의 선에 놓인 것이라 가린 데로 세지 않는다
  for (const { a } of sides) ((got) => got && got.c > best.c && (best = { p: a, ...got }))(cost(a));
  const xs = sides.map(({ a }) => a.x);
  const ys = sides.map(({ a }) => a.y);
  const [x0, y0, x1, y1] = [xs.reduce((m, v) => Math.min(m, v)), ys.reduce((m, v) => Math.min(m, v)), xs.reduce((m, v) => Math.max(m, v)), ys.reduce((m, v) => Math.max(m, v))];
  /** beams = 그 네모에서 가장 가까울 수 있는 것들 */
  interface Box { c: Vec2; h: number; top: number; walls: readonly (typeof walls)[number][]; sides: readonly { a: Vec2; b: Vec2 }[]; beams: readonly Beam[] }
  const meets = (c: Vec2, h: number, a: Vec2, b: Vec2): boolean => {
    if (Math.max(a.x, b.x) < c.x - h || Math.min(a.x, b.x) > c.x + h || Math.max(a.y, b.y) < c.y - h || Math.min(a.y, b.y) > c.y + h) return false;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    return Math.abs(cross({ x: dx, y: dy }, sub(c, a))) <= h * (Math.abs(dx) + Math.abs(dy));
  };
  /** 그 네모에서 나올 수 있는 가장 큰 값 */
  const topOf = (c: Vec2, h: number, near: readonly (typeof walls)[number][], of: readonly Beam[]): number => {
    if (!inRoom(c)) return Infinity;
    // 벽 하나나, 볼록하게 이어진 벽들(귀 하나 · 잘게 편 굽은 벽)로만 잘린 네모는 볼록하다: 가운데에서 보이는 것이 온 네모에서 보인다
    if (near.length > 1 && !bulges(near)) return all ? cost(c)!.c + h * Math.SQRT2 : Infinity;
    if (all) return cost(c)!.c + h * Math.SQRT2;
    let top = Infinity;
    for (const b of of) {
      if (b.from.cost >= top) break;
      const d = b.from.cost + far(b.from.p, c) + h * Math.SQRT2;
      if (d < top && costTo(b, c) !== null && !b.shades.some(([u, v]) => meets(c, h, u, v))) top = d;
    }
    return top;
  };
  const heap: Box[] = [];
  const push = (c: Vec2, h: number, up: readonly (typeof walls)[number][], us: readonly { a: Vec2; b: Vec2 }[], of: readonly Beam[]): void => {
    const [w, s] = [up.filter((e) => meets(c, h, e.a, e.b)), us.filter((e) => meets(c, h, e.a, e.b))];
    const on = inGap(c);
    if (!s.length && !on) return;
    if (on) see(c, of);
    const top = topOf(c, h, w, of);
    if (top <= best.c + SLACK) return;
    heap.push({ c, h, top, walls: w, sides: s, beams: top < Infinity ? of.filter((b) => b.from.cost + far(b.from.p, c) - h * Math.SQRT2 <= top + 1e-6) : of });
    for (let i = heap.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (!before(heap[i]!, heap[p]!)) break;
      [heap[p], heap[i]] = [heap[i]!, heap[p]!];
      i = p;
    }
  };
  const before = (p: Box, q: Box): boolean => p.top > q.top || (p.top === q.top && p.h > q.h);
  const size = Math.max(x1 - x0, y1 - y0) / 2;
  push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, size, walls, sides, beams);
  // 네모의 수는 답을 가르는 데서만 는다. 끝나지 않으면 이미 찾은 것 가운데 가장 먼 점을 답한다
  for (let n = 0; heap.length && !blind && n < 20_000; n++) {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        const m = r < heap.length && before(heap[r]!, heap[l]!) ? r : l;
        if (m >= heap.length || !before(heap[m]!, heap[i]!)) break;
        [heap[m], heap[i]] = [heap[i]!, heap[m]!];
        i = m;
      }
    }
    if (top.top <= best.c + SLACK) break;
    if (top.h < 0.25) continue;
    const h = top.h / 2;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) push({ x: top.c.x + i * h, y: top.c.y + j * h }, h, top.walls, top.sides, top.beams);
  }
  if (blind || !best.from) return { at: blind ?? deep, over: null, path: [], root: -1 };
  const path = [best.p];
  for (let x: Source | null = best.from; x; x = x.prev) path.push(x.p);
  return { at: best.p, over: best.c, path, root: best.from.root };
}

/** 고리의 선까지의 가장 가까운 거리 */
export const offLines = (rings: readonly (readonly Vec2[])[], p: Vec2): number => rings.reduce((m, r) => r.reduce((n, a, i) => Math.min(n, toSeg(p, a, r[(i + 1) % r.length]!).d), m), Infinity);
