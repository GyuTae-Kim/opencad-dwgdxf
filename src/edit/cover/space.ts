/**
 * 걸어 다니거나 곧게 보이는 빈 데(COVERAGE — 824차): 방과 문 자리를 칸으로 나누고, 한 점에서 보이는 데를 칸마다의 부채꼴로 낸다. 화면을 모른다. 길이는 mm
 *  - 칸은 선이 나눈 면이다. 이웃한 칸으로 넘어가는 변은 문 자리의 것뿐이고, 벽을 함께 쓰는 두 방은 문 자리 밖에서 넘어가지 못한다
 *  - 보이는 데: 칸의 귀마다 각을 끊고, 끊은 사이의 가운데로 쏜 선이 처음 만나는 변을 찾는다. 가운데의 선은 귀를 지나지 않으므로 끝자리에 흔들리지 않는다. 넘어가는 변을 만나면 그 너머의 칸에서 이어 본다
 *  - 걸어가는 길은 벽의 튀어나온 귀에서만 꺾인다: 그런 귀(마디)들을 이은 가장 짧은 길이다
 * 일의 양: 보는 점마다, 지나는 칸마다 변의 수의 제곱
 */
import type { Vec2 } from '../../core/model';
import { type Curve, pieceToCurve } from '../hatch/curves';
import { type Graph, buildGraph } from '../hatch/graph';
import type { Shape } from '../light/calc';
import { inRing } from '../light/calc';
import { cross, far, mid, sub, toSeg } from '../runs/plane';
import { type Bounds, boundsOf, facesOf } from '../wallqty/faces';

const TAU = 2 * Math.PI;
/** 이보다 가까운 귀는 하나다 */
const SAME = 1;

/** 칸의 변. 칸은 a에서 b로 가는 왼쪽에 있다. id의 짝(id ^ 1)이 너머의 칸에서 본 같은 변이다 */
export interface Edge {
  id: number;
  a: Vec2;
  b: Vec2;
  va: number;
  vb: number;
  /** 넘어갈 수 있는 칸. 벽이면 -1 */
  to: number;
}
export interface Cell {
  edges: Edge[];
  /** 방의 차례. 문 자리면 -1 */
  room: number;
  box: Bounds;
  area: number;
}
/** 벽의 튀어나온 귀 하나: 거기서 볼 수 있는 쪽을 칸마다 나눈 것 */
export interface Node {
  p: Vec2;
  v: number;
  start: Start[];
}
/** 그 칸에서 a부터 b까지(라디안, a < b) */
export interface Start {
  cell: number;
  a: number;
  b: number;
}
export interface Space {
  cells: Cell[];
  nodes: Node[];
  /** 귀의 번호마다의 마디 */
  at: Map<number, Node[]>;
}

const angle = (p: Vec2, q: Vec2): number => Math.atan2(q.y - p.y, q.x - p.x);
/** from에서 반시계로 잰 각을 [from, from + 2π)로 */
const after = (from: number, t: number): number => {
  const d = (t - from) % TAU;
  return from + (d < 0 ? d + TAU : d);
};

/** ways = 지나갈 수 있는 문 자리의 네모들. 방과 겹쳐도 된다 */
export function spaceOf(rooms: readonly Shape[], ways: readonly (readonly Vec2[])[]): Space {
  const curves = [...rooms.flatMap((r) => [r.ring, ...r.inner]), ...ways].flatMap((ring) => ring.flatMap((a, i) => ((c) => (c ? [c] : []))(far(a, ring[(i + 1) % ring.length]!) > SAME ? pieceToCurve({ k: 'line', a, b: ring[(i + 1) % ring.length]! }) : null))).filter((c): c is Curve => !!c);
  const g: Graph = buildGraph(curves, { mergeTol: SAME, sampleTol: 2, gapTol: 0 });
  const { faces, face } = facesOf(g);
  const pt = (v: number): Vec2 => ({ x: g.vx[v]!, y: g.vy[v]! });
  const boxes = rooms.map((r) => boundsOf(r.ring));
  const has = (i: number, p: Vec2): boolean => ((b) => p.x > b.minX && p.x < b.maxX && p.y > b.minY && p.y < b.maxY && inRing(rooms[i]!.ring, p))(boxes[i]!);
  const solid = (i: number, p: Vec2): boolean => rooms[i]!.inner.some((x) => inRing(x, p));
  const inWay = (p: Vec2, slack = 0): boolean => ways.some((w) => inRing(w, p) || (slack > 0 && w.some((a, i) => toSeg(p, a, w[(i + 1) % w.length]!).d <= slack)));
  // --- 칸 ---------------------------------------------------------------------------------
  const cells: Cell[] = [];
  const cellOf = faces.map((f, i): number => {
    if (!i) return -1;
    const own = rooms.map((_, k) => k).filter((k) => has(k, f.at));
    // 기둥이나 벽의 속은 문 자리가 겹쳐도 지나지 못한다
    if (own.some((k) => solid(k, f.at)) || (!own.length && !inWay(f.at))) return -1;
    // 겹친 두 둘레면 좁은 방의 것이다
    const room = own.length ? own.reduce((m, k) => ((a, b) => (a.maxX - a.minX) * (a.maxY - a.minY) < (b.maxX - b.minX) * (b.maxY - b.minY))(boxes[k]!, boxes[m]!) ? k : m) : -1;
    cells.push({ edges: [], room, box: boundsOf(f.loops[0]!.xs.map((x, k) => ({ x, y: f.loops[0]!.ys[k]! }))), area: f.area });
    return cells.length - 1;
  });
  /** 그 반모서리를 넘어 갈 수 있는 칸 */
  const over = (h: number): number => {
    const [from, to] = [cellOf[face[h]!]!, cellOf[face[h ^ 1]!]!];
    if (from < 0 || to < 0) return -1;
    const [p, q] = [cells[from]!.room, cells[to]!.room];
    return p < 0 || q < 0 || p === q || inWay(mid(pt(g.start(h)), pt(g.end(h))), SAME) ? to : -1;
  };
  faces.forEach((f, i) => {
    const c = cellOf[i]!;
    if (c >= 0) for (const l of f.loops) for (const h of l.walk) if (face[h ^ 1] !== face[h]) cells[c]!.edges.push({ id: h, a: pt(g.start(h)), b: pt(g.end(h)), va: g.start(h), vb: g.end(h), to: over(h) });
  });
  // --- 튀어나온 귀 --------------------------------------------------------------------------
  const nodes: Node[] = [];
  g.outs.forEach((outs, v) => {
    if (outs.length < 2) return;
    const p = pt(v);
    const at = outs.map((h) => angle(p, pt(g.end(h))));
    const free = outs.map((h) => cellOf[face[h]!]!);
    /** 그 선이 벽인지: 왼쪽과 오른쪽 어느 쪽에서도 넘지 못한다 */
    const wall = outs.map((h) => face[h] !== face[h ^ 1] && over(h) < 0);
    const first = wall.findIndex((w, i) => w || free[(i + outs.length - 1) % outs.length]! < 0);
    if (first < 0) return;
    let run: Start[] = [];
    const flush = (): void => {
      if (run.length && run.at(-1)!.b - run[0]!.a > Math.PI + 1e-7) nodes.push({ p, v, start: run });
      run = [];
    };
    let turn = at[first]!;
    for (let k = 0; k < outs.length; k++) {
      const i = (first + k) % outs.length;
      if (wall[i] || free[i]! < 0) flush();
      const next = k === outs.length - 1 ? at[first]! + TAU : after(turn, at[(i + 1) % outs.length]!);
      if (free[i]! >= 0) run.push({ cell: free[i]!, a: turn, b: next });
      turn = next;
    }
    flush();
  });
  const by = new Map<number, Node[]>();
  for (const n of nodes) ((l) => (l ? void l.push(n) : void by.set(n.v, [n])))(by.get(n.v));
  return { cells, nodes, at: by };
}

/** 점이 든 칸. 없으면 -1 */
export function cellAt({ cells }: Space, p: Vec2): number {
  return cells.findIndex(({ edges, box: b }) => {
    if (p.x < b.minX || p.x > b.maxX || p.y < b.minY || p.y > b.maxY) return false;
    let on = false;
    for (const { a, b: q } of edges) if (a.y > p.y !== q.y > p.y && p.x < ((q.x - a.x) * (p.y - a.y)) / (q.y - a.y) + a.x) on = !on;
    return on;
  });
}

// ---------------------------------------------------------------------------
// 보이는 데
// ---------------------------------------------------------------------------

/** 한 점에서 본 부채꼴 하나: 그 칸에서 near(없으면 보는 점)부터 far까지가 보인다 */
export interface Wedge {
  cell: number;
  a: number;
  b: number;
  near: Edge | null;
  far: Edge;
  /** 두 옆이 이어진 부채꼴인지: 앞의 것과 같은 무리(한 칸에서 한 번에 본 것) */
  group: number;
}
/** 그 쪽으로 쏜 선이 변의 줄과 만나는 거리 */
export function along(p: Vec2, t: number, { a, b }: Pick<Edge, 'a' | 'b'>): number {
  const d = { x: Math.cos(t), y: Math.sin(t) };
  const e = sub(b, a);
  return cross(sub(a, p), e) / cross(d, e);
}
export interface View {
  wedges: Wedge[];
  /** 보이는 귀의 번호마다의 거리 */
  sees: Map<number, number>;
}
/** p에서 보이는 데. v = p가 귀면 그 번호 */
export function look(s: Space, p: Vec2, starts: readonly Start[], v = -1): View {
  const wedges: Wedge[] = [];
  const sees = new Map<number, number>();
  let group = 0;
  const into = (cell: number, a: number, b: number, near: Edge | null): void => {
    const { edges } = s.cells[cell]!;
    const own = group++;
    const list = edges.filter((e) => e.id !== near?.id && e.va !== v && e.vb !== v).map((e) => ({ e, u: sub(e.a, p), w: sub(e.b, p) }));
    // 각을 끊는 귀들. 한 귀는 두 변의 끝이다
    const marks = new Map<number, { t: number; v: number; d: number }>();
    for (const e of edges) for (const [id, q] of [[e.va, e.a], [e.vb, e.b]] as const) {
      if (id === v || marks.has(id)) continue;
      const t = after(a - 1e-12, angle(p, q));
      if (t <= b + 1e-12) marks.set(id, { t, v: id, d: far(p, q) });
    }
    const spots = [...marks.values()].sort((x, y) => x.t - y.t);
    const cuts = [a, ...spots.map((x) => x.t).filter((t) => t > a && t < b), b];
    const row: Wedge[] = [];
    const rays = cuts.slice(1).flatMap((t1, i) => ((t0) => (t1 - t0 < 1e-11 ? [] : [((m) => ({ t0, t1, m, dx: Math.cos(m), dy: Math.sin(m), from: near ? along(p, m, near) * (1 + 1e-12) : 0, best: Infinity, hit: null as Edge | null }))((t0 + t1) / 2)]))(cuts[i]!));
    /** 가운데의 각이 t보다 크지 않은 선의 수 */
    const upto = (t: number): number => {
      let [lo, hi] = [0, rays.length];
      while (lo < hi) ((k) => (rays[k]!.m <= t ? (lo = k + 1) : (hi = k)))((lo + hi) >> 1);
      return lo;
    };
    for (const { e, u, w } of list) {
      const [ex, ey] = [w.x - u.x, w.y - u.y];
      const test = (i0: number, i1: number): void => {
        for (let i = Math.max(0, i0); i < Math.min(rays.length, i1); i++) {
          const r = rays[i]!;
          const [k0, k1] = [r.dx * u.y - r.dy * u.x, r.dx * w.y - r.dy * w.x];
          if (k0 > 0 === k1 > 0) continue;
          const d = (u.x * ey - u.y * ex) / (r.dx * ey - r.dy * ex);
          if (d > r.from && d < r.best) [r.best, r.hit] = [d, e];
        }
      };
      // 그 변이 놓인 각의 선들만 본다(826차): 굽은 벽은 변도 선도 많다. 보는 점과 거의 한 줄인 변은 모두 본다
      const k = cross(u, w);
      if (Math.abs(k) < 1e-6 * Math.hypot(u.x, u.y) * Math.hypot(w.x, w.y)) {
        test(0, rays.length);
        continue;
      }
      const span = Math.atan2(Math.abs(k), u.x * w.x + u.y * w.y);
      const lo = after(a - 1e-12, k > 0 ? Math.atan2(u.y, u.x) : Math.atan2(w.y, w.x));
      test(upto(lo) - 1, upto(lo + span) + 1);
      if (lo + span > a + TAU) test(0, upto(lo + span - TAU) + 1);
    }
    for (const { t0, t1, hit } of rays) {
      if (!hit) continue;
      const last = row.at(-1);
      if (last && last.far === hit && last.b === t0) last.b = t1;
      else row.push({ cell, a: t0, b: t1, near, far: hit, group: own });
    }
    // 두 옆 가운데 어느 쪽에서라도 막히지 않고 닿으면 보이는 귀다
    for (const { t, v: id, d } of spots) {
      if (sees.has(id)) continue;
      const by = row.filter((x) => x.a <= t + 1e-9 && x.b >= t - 1e-9);
      if (by.some((x) => ((c) => along(p, c, x.far) >= d * (1 - 1e-9) - 1e-6 && (!x.near || along(p, c, x.near) <= d * (1 + 1e-9) + 1e-6))(Math.min(x.b, Math.max(x.a, t))))) sees.set(id, d);
    }
    wedges.push(...row);
    for (let i = 0; i < row.length; i++) {
      const w = row[i]!;
      if (w.far.to < 0) continue;
      const twin = s.cells[w.far.to]!.edges.find((e) => e.id === (w.far.id ^ 1));
      if (twin) into(w.far.to, w.a, w.b, twin);
    }
  };
  for (const { cell, a, b } of starts) into(cell, a, b, null);
  return { wedges, sees };
}

// ---------------------------------------------------------------------------
// 가장 짧은 길
// ---------------------------------------------------------------------------

/** 덮는 것 하나, 또는 거기서 걸어 꺾이는 귀. cost = 여기까지의 길이에서 덮는 거리를 뺀 것이라, 여기서 -cost까지가 덮인다 */
export interface Source {
  p: Vec2;
  cost: number;
  /** 어느 기호에서 왔는지와, 바로 앞의 자리 */
  root: number;
  prev: Source | null;
  view: View;
}
/** 덮는 기호: 빈 데의 한 점과, 이미 쓴 거리(벽에 걸친 기호에서 방까지)와 덮는 거리 */
export interface Reach {
  p: Vec2;
  off: number;
  r: number;
  root: number;
}
/** p에서 온 둘레를(또는 a부터 b까지만 — 825차) 본다. 빈 데가 아니면 null. 칸을 나눈 선 위에 꼭 놓였으면 조금 비켜 본다 */
export function lookFrom(s: Space, p: Vec2, a = -Math.PI, b = Math.PI): { p: Vec2; view: View } | null {
  for (const [dx, dy] of [[0, 0], [0.013, 0.007], [-0.011, 0.017], [0.019, -0.013], [-0.017, -0.019]] as const) {
    const q = { x: p.x + dx, y: p.y + dy };
    const cell = cellAt(s, q);
    if (cell < 0 || s.cells[cell]!.edges.some((e) => toSeg(q, e.a, e.b).d < 1e-3)) continue;
    return { p: q, view: look(s, q, [{ cell, a, b }]) };
  }
  return null;
}
/** 기호마다, walk면 벽의 귀를 돌아 이어지는 자리까지. 닿지 못하는 귀는 들지 않는다. views = 귀마다 본 것(되풀이 부를 때 나눠 쓴다), most = 이보다 비싼 귀는 보지 않음(826차). 일의 양: 닿은 귀마다 보이는 데 한 번 */
export function sourcesOf(s: Space, list: readonly Reach[], walk: boolean, views = new Map<Node, View>(), most = Infinity): Source[] {
  const out: Source[] = [];
  const best = new Map<Node, { cost: number; prev: Source }>();
  const heap: { cost: number; node: Node }[] = [];
  const relax = (from: Source): void => {
    for (const [v, d] of from.view.sees)
      for (const node of s.at.get(v) ?? []) {
        // 그 귀의 벽 속에서 온 길은 아니다: 귀에서 되돌아본 쪽이 볼 수 있는 쪽이어야 한다
        const back = after(node.start[0]!.a - 1e-9, angle(node.p, from.p));
        if (back > node.start.at(-1)!.b + 1e-9) continue;
        const cost = from.cost + d;
        if (cost > most || cost >= (best.get(node)?.cost ?? Infinity) - 1e-9) continue;
        best.set(node, { cost, prev: from });
        heap.push({ cost, node });
        for (let i = heap.length - 1; i > 0; ) {
          const up = (i - 1) >> 1;
          if (heap[up]!.cost <= heap[i]!.cost) break;
          [heap[up], heap[i]] = [heap[i]!, heap[up]!];
          i = up;
        }
      }
  };
  for (const { p, off, r, root } of list) {
    const got = lookFrom(s, p);
    if (got) out.push({ p: got.p, cost: off - r, root, prev: null, view: got.view });
  }
  if (!walk) return out;
  for (const x of [...out]) relax(x);
  const done = new Set<Node>();
  while (heap.length) {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        const m = r < heap.length && heap[r]!.cost < heap[l]!.cost ? r : l;
        if (m >= heap.length || heap[m]!.cost >= heap[i]!.cost) break;
        [heap[m], heap[i]] = [heap[i]!, heap[m]!];
        i = m;
      }
    }
    if (done.has(top.node)) continue;
    done.add(top.node);
    const { cost, prev } = best.get(top.node)!;
    if (!views.has(top.node)) views.set(top.node, look(s, top.node.p, top.node.start, top.node.v));
    const here: Source = { p: top.node.p, cost, root: prev.root, prev, view: views.get(top.node)! };
    out.push(here);
    relax(here);
  }
  return out;
}
