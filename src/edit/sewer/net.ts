/**
 * 관로의 짜임(SEWER — 812차): 평면의 선들에서 맨홀이 놓일 자리와 구간을 내고, 물이 나가는 끝에서 거슬러 흐르는 쪽을 정한다. m로만 본다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 맨홀은 선의 두 끝, 폴리선의 꼭짓점, 다른 선이 닿는 데에 놓인다. 곧은 데의 꼭짓점도 사람이 찍은 것이라 맨홀이다
 *  - 한 선의 끝이나 꼭짓점이 다른 선의 가운데에 닿으면 거기서 나뉘어 이어진다. 꼭짓점 없이 가로지르기만 하면 이어지지 않는다: 하나가 위로 지나간다
 *  - 흐르는 쪽은 선을 그린 쪽과 상관없다. 물이 나가는 끝 하나를 사람이 정하고, 모든 구간은 거기로 간다. 고리가 있으면 어느 쪽으로 흐르는지 정할 수 없다
 *  - 줄기: 나가는 끝까지 가장 긴 길이 첫째이고, 나머지는 저마다의 처음에서 앞의 줄기에 닿는 데까지다
 * 일의 양: 선의 토막마다 둘레 한 칸(토막의 가운뎃값 길이)에 든 토막
 */
import type { Vec2 } from '../../core/model';
import { Grid, cross, far, sub, toSeg } from '../runs/plane';

/** 도면의 선 하나: 편 점들과 그 점까지의 거리(굽은 데는 호의 길이), 맨홀이 놓일 점의 차례 */
export interface Way {
  id: string;
  pts: readonly Vec2[];
  s: readonly number[];
  stops: readonly number[];
}
export interface Span {
  /** 두 끝의 맨홀. 흐르는 쪽을 정하면 a가 위다 */
  a: number;
  b: number;
  pts: Vec2[];
  s: number[];
  long: number;
  way: string;
}
export interface Net {
  nodes: Vec2[];
  spans: Span[];
  /** 꼭 겹쳐 그려 하나로 본 구간 */
  twins: number;
}
/** 이만큼(m) 안이면 한자리다 */
export const JOIN = 0.05;

/** 선 하나를 두 거리 사이로 자른 것 */
function cutWay({ pts, s, id }: Way, from: number, to: number, a: number, b: number): Span {
  const at = (d: number): Vec2 => {
    let i = 1;
    while (i < s.length - 1 && s[i]! < d) i++;
    const t = (d - s[i - 1]!) / (s[i]! - s[i - 1]! || 1);
    return { x: pts[i - 1]!.x + (pts[i]!.x - pts[i - 1]!.x) * t, y: pts[i - 1]!.y + (pts[i]!.y - pts[i - 1]!.y) * t };
  };
  const inner = pts.map((p, i) => ({ p, s: s[i]! })).filter((q) => q.s > from + 1e-9 && q.s < to - 1e-9);
  return { a, b, way: id, long: to - from, pts: [at(from), ...inner.map((q) => q.p), at(to)], s: [0, ...inner.map((q) => q.s - from), to - from] };
}

export function netOf(ways: readonly Way[]): Net {
  const segs = ways.flatMap((w, k) => w.pts.slice(1).map((q, i) => ({ w, k, i, p: w.pts[i]!, q })));
  const lens = segs.map((x) => far(x.p, x.q)).sort((a, b) => a - b);
  const grid = new Grid<(typeof segs)[number]>(Math.max(1, lens[lens.length >> 1] ?? 1));
  for (const x of segs) grid.put(x, x.p, x.q);
  // 한자리의 점은 하나로
  const nodes: Vec2[] = [];
  const near = new Grid<number>(1);
  const nodeAt = (p: Vec2): number => {
    let [best, d] = [-1, JOIN];
    for (const i of near.near(p, p)) ((e) => e <= d && ([best, d] = [i, e]))(far(nodes[i]!, p));
    if (best >= 0) return best;
    near.put(nodes.length, p, p);
    return nodes.push({ x: p.x, y: p.y }) - 1;
  };
  const cuts = ways.map((w) => w.stops.map((i) => ({ s: w.s[i]!, n: nodeAt(w.pts[i]!) })));
  // 다른 선의 가운데에 닿은 점
  nodes.forEach((p, n) => {
    for (const { w, k, i, p: a, q: b } of grid.near(p, p)) {
      const { d, t } = toSeg(p, a, b);
      if (d > JOIN) continue;
      const s = w.s[i]! + (w.s[i + 1]! - w.s[i]!) * t;
      if (!cuts[k]!.some((c) => c.n === n && Math.abs(c.s - s) <= 3 * JOIN)) cuts[k]!.push({ s, n });
    }
  });
  const spans: Span[] = [];
  /** 두 맨홀을 잇는 구간들 */
  const between = new Map<string, Span[]>();
  let twins = 0;
  ways.forEach((w, k) => {
    const own = cuts[k]!.sort((a, b) => a.s - b.s);
    own.slice(1).forEach((c, i) => {
      const b = own[i]!;
      if (b.n === c.n && c.s - b.s <= 3 * JOIN) return;
      const x = cutWay(w, b.s, c.s, b.n, c.n);
      const mid = (z: Span): Vec2 => pointAt(z, z.long / 2);
      const key = `${Math.min(x.a, x.b)} ${Math.max(x.a, x.b)}`;
      const same = between.get(key) ?? [];
      if (same.some((y) => Math.abs(y.long - x.long) <= 3 * JOIN && far(mid(x), mid(y)) <= 3 * JOIN)) twins++;
      else (spans.push(x), between.set(key, [...same, x]));
    });
  });
  return { nodes, spans, twins };
}
/** 구간의 처음에서 잰 거리의 자리 */
export function pointAt({ pts, s }: Pick<Span, 'pts' | 's'>, d: number): Vec2 {
  let i = 1;
  while (i < s.length - 1 && s[i]! < d) i++;
  const t = (d - s[i - 1]!) / (s[i]! - s[i - 1]! || 1);
  return { x: pts[i - 1]!.x + (pts[i]!.x - pts[i - 1]!.x) * t, y: pts[i - 1]!.y + (pts[i]!.y - pts[i - 1]!.y) * t };
}
const turned = (x: Span): Span => ({ ...x, a: x.b, b: x.a, pts: [...x.pts].reverse(), s: x.s.map((v) => x.long - v).reverse() });

/** 이어진 것끼리 나눈다: 구간의 차례들 */
export function parts(net: Net): number[][] {
  const by = Array.from(net.nodes, (): number[] => []);
  net.spans.forEach((s, i) => (by[s.a]!.push(i), by[s.b]!.push(i)));
  const seen = new Set<number>();
  const out: number[][] = [];
  net.spans.forEach((_, i) => {
    if (seen.has(i)) return;
    const own = [i];
    seen.add(i);
    for (const k of own) for (const n of [net.spans[k]!.a, net.spans[k]!.b]) for (const x of by[n]!) if (!seen.has(x)) (seen.add(x), own.push(x));
    out.push(own);
  });
  return out;
}

export interface Flow {
  /** 나가는 끝에서 거슬러 이어진 맨홀들. 위에서 아래로: 어느 맨홀이든 그 위의 것이 앞에 온다 */
  order: number[];
  /** 맨홀마다 나가는 구간(위가 이 맨홀)과, 들어오는 구간들 */
  out: Map<number, Span>;
  into: Map<number, Span[]>;
  /** 고리를 이루는 구간들: 비어 있지 않으면 흐르는 쪽을 정할 수 없다 */
  loops: Span[];
  outlet: number;
  /** 줄기마다의 맨홀. 처음에서 아래로. 첫째 줄기는 나가는 끝까지, 나머지는 앞의 줄기의 맨홀까지 */
  lines: number[][];
}
export function flowOf(net: Net, outlet: number): Flow {
  const by = Array.from(net.nodes, (): Span[] => []);
  for (const s of net.spans) (by[s.a]!.push(s), by[s.b]!.push(s));
  const order = [outlet];
  const out = new Map<number, Span>();
  const into = new Map<number, Span[]>([[outlet, []]]);
  const used = new Set<Span>();
  const loops: Span[] = [];
  for (const n of order)
    for (const s of by[n]!) {
      if (used.has(s)) continue;
      used.add(s);
      const up = s.a === n ? s.b : s.a;
      if (into.has(up)) {
        loops.push(s);
        continue;
      }
      const down = s.b === n ? s : turned(s);
      out.set(up, down);
      into.get(n)!.push(down);
      into.set(up, []);
      order.push(up);
    }
  order.reverse();
  // 저마다의 처음에서 나가는 끝까지의 길이
  const far0 = new Map<number, number>([[outlet, 0]]);
  for (const n of [...order].reverse()) ((s) => s && far0.set(n, far0.get(s.b)! + s.long))(out.get(n));
  const heads = order.filter((n) => !into.get(n)!.length && n !== outlet).sort((a, b) => far0.get(b)! - far0.get(a)! || a - b);
  const taken = new Set<number>();
  const lines = heads.map((h) => {
    const line = [h];
    taken.add(h);
    for (let s = out.get(h); s; s = out.get(s.b)) {
      line.push(s.b);
      if (taken.has(s.b)) break;
      taken.add(s.b);
    }
    return line;
  });
  return { order, out, into, loops, outlet, lines };
}

/** 한 맨홀을 함께 쓰는 두 관이 그 맨홀에서 이만큼(m) 안에서 만나는 것은 가로지르는 것이 아니다 */
export const ROUND = 1;
/** 이어지지 않고 가로지르는 두 구간과, 저마다의 처음에서 잰 거리. 한 맨홀을 함께 쓰는 두 구간은 그 둘레를 빼고 */
export function crossings(list: readonly Span[]): { x: number; y: number; s: number; t: number; at: Vec2 }[] {
  const segs = list.flatMap((w, k) => w.pts.slice(1).map((q, i) => ({ k, i, p: w.pts[i]!, q })));
  const lens = segs.map((x) => far(x.p, x.q)).sort((a, b) => a - b);
  const grid = new Grid<(typeof segs)[number]>(Math.max(1, lens[lens.length >> 1] ?? 1));
  for (const x of segs) grid.put(x, x.p, x.q);
  const out: ReturnType<typeof crossings> = [];
  for (const x of segs)
    for (const y of grid.near(x.p, x.q)) {
      if (y.k <= x.k) continue;
      const [u, v] = [sub(x.q, x.p), sub(y.q, y.p)];
      const den = cross(u, v);
      if (Math.abs(den) < 1e-9 * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) continue;
      const w = sub(y.p, x.p);
      const [a, b] = [cross(w, v) / den, cross(w, u) / den];
      if (a < 0 || a > 1 || b < 0 || b > 1) continue;
      const [e, f] = [list[x.k]!, list[y.k]!];
      const at = { x: x.p.x + u.x * a, y: x.p.y + u.y * a };
      const [s, t] = [e.s[x.i]! + (e.s[x.i + 1]! - e.s[x.i]!) * a, f.s[y.i]! + (f.s[y.i + 1]! - f.s[y.i]!) * b];
      // 맨홀에서 만나는 것은 가로지르는 것이 아니다. 나란히 나가는 굽은 두 관은 맨홀 곁에서 스치기도 한다
      const ends = (z: Span, d: number): Vec2 | null => (Math.min(d, z.long - d) <= ROUND ? (d < z.long / 2 ? z.pts[0]! : z.pts.at(-1)!) : null);
      const [m, n] = [ends(e, s), ends(f, t)];
      if (m && n && far(m, n) <= 2 * JOIN) continue;
      if (!out.some((o) => o.x === x.k && o.y === y.k && far(o.at, at) <= JOIN)) out.push({ x: x.k, y: y.k, s, t, at });
    }
  return out;
}
