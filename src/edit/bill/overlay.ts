/**
 * 두 판의 물량을 놓인 자리로 겹쳐, 앞 판에만 있는 것과 뒤 판에만 있는 것을 찾는다(BILLQTY의 견주기 — 833차). 화면을 모른다. 자리는 모두 mm이고 한 좌표다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 벽: 두 면이 모두 tol 안에서 같은 자리면 같은 벽이다. 길이 쪽으로는 겹친 구간만. 문과 창은 놓인 구간에서 뺀 높이로 견준다
 *  - 선(부재 · 걸레받이 · 경계석): 나란하고 tol 안에 겹친 구간이 같은 것이다. 한 자리에 여럿이면 그 수까지 견준다
 *  - 면(바닥 · 포장 · 지붕): 겹친 넓이가 같은 것이다. tol 안에서 비킨 둘레는 먼저 한 둘레로 맞춘다
 *  - 하나씩 세는 것: tol 안의 가장 가까운 것끼리 하나씩 짝짓는다
 *  - 자리는 같은데 양만 다른 것(문을 넓힘 · 나누는 법이 바뀜)은 따로 알린다
 * 일의 양: 조각마다 상자가 닿는 조각만 본다. 면은 겹친 둘레의 변의 수, 선은 나란히 놓인 선의 수
 */
import type { Vec2 } from '../../core/model';
import { Grid, add, cross, dot, far, sub, toSeg, unit } from '../runs/plane';
import { areaOf, meetOf } from '../wallqty/poly';
import { type Piece, Splitter, type Zone } from '../zone/cut';

export type Shape = { k: 'quads'; quads: Vec2[][] } | { k: 'line'; pts: [Vec2, Vec2] } | { k: 'dot'; at: Vec2 };
/** 한쪽에만 있는 것의 조각. v = 그 물량의 몫 */
export interface Bit {
  /** 물량의 차례 */
  i: number;
  v: number;
  /** 자리는 같은데 양만 다르다 */
  same: boolean;
  shape: Shape;
}
export interface Half {
  bits: Bit[];
  /** 자리를 모르는 것들의 v */
  lost: number;
  /** 몇 mm 비켰지만 같은 것으로 본 물량들 */
  moved: Set<number>;
}
/** 이보다 덜 비킨 것은 좌표의 끝자리다(mm) */
const HAIR = 0.05;
/** 셈의 끝자리로 남는 몫 */
const DUST = 1e-9;

// --- 선 ------------------------------------------------------------------------------------------

/** 한 줄로 놓인 것. lo와 hi = 벽의 두 면이 줄에서 왼쪽으로 비킨 거리(선이면 둘 다 0), segs = [시작, 끝, 1 mm마다의 양] */
interface Stroke {
  i: number;
  a: Vec2;
  e: Vec2;
  long: number;
  lo: number;
  hi: number;
  segs: [number, number, number][];
  wall: boolean;
}
const lineOf = (i: number, a: Vec2, b: Vec2, v: number): Stroke[] => ((long) => (long > 1e-6 ? [{ i, a, e: unit(sub(b, a)), long, lo: 0, hi: 0, segs: [[0, long, v / long]], wall: false }] : []))(far(a, b));
const lengthOf = (l: readonly Vec2[]): number => l.reduce((n, p, k) => (k ? n + far(p, l[k - 1]!) : 0), 0);
const along = (i: number, pts: readonly Vec2[], v: number): Stroke[] => ((all) => (all > 0 ? pts.slice(1).flatMap((q, k) => lineOf(i, pts[k]!, q, (v * far(pts[k]!, q)) / all)) : []))(lengthOf(pts));

/** 벽의 조각들을 한 줄로: 두께가 꼭 맞는 쪽이 벽의 방향이다 */
function wallStroke(i: number, p: Extract<Piece, { k: 'wall' }>): Stroke[] {
  const all = p.loops.flat();
  const edges = p.loops.flatMap((l) => l.map((a, k) => sub(l[(k + 1) % l.length]!, a))).filter((d) => Math.hypot(d.x, d.y) > 1);
  const spread = (e: Vec2): number => ((vs) => vs.reduce((m, v) => Math.max(m, v), -Infinity) - vs.reduce((m, v) => Math.min(m, v), Infinity))(all.map((q) => cross(e, sub(q, all[0]!))));
  // 벽의 끝이 비스듬히 잘리면 변이 여러 방향이다: 온 벽의 폭이 두께와 가장 가까운 변
  const e = edges.map((d) => ({ e: unit(d), l: Math.hypot(d.x, d.y) })).map((x) => ({ ...x, off: p.t === undefined ? spread(x.e) : Math.abs(spread(x.e) - p.t) })).sort((a, b) => (Math.abs(a.off - b.off) > 0.5 ? a.off - b.off : b.l - a.l))[0]?.e;
  if (!e) return [];
  const o = all.reduce((m, q) => (dot(e, q) < dot(e, m) ? q : m));
  const to = (q: Vec2): Vec2 => ({ x: dot(e, sub(q, o)), y: cross(e, sub(q, o)) });
  const polys = p.loops.map((l) => l.map(to));
  const less = p.less.map((h) => ((us) => ({ u0: us.reduce((m, u) => Math.min(m, u), Infinity), u1: us.reduce((m, u) => Math.max(m, u), -Infinity), v: h.v }))(h.loop.map((q) => to(q).x)));
  const [lo, hi] = [polys.flat().reduce((m, q) => Math.min(m, q.y), Infinity), polys.flat().reduce((m, q) => Math.max(m, q.y), -Infinity)];
  const long = polys.flat().reduce((m, q) => Math.max(m, q.x), 0);
  const gross = p.v + less.reduce((n, h) => n + h.v, 0);
  const area = polys.reduce((n, l) => n + Math.abs(areaOf(l)), 0);
  if (!(area > 0) || !(long > 1e-6)) return [];
  const cuts = [...polys.flat().map((q) => q.x), ...less.flatMap((h) => [h.u0, h.u1])].filter((u) => u >= 0 && u <= long).sort((a, b) => a - b).filter((u, k, l) => !k || u - l[k - 1]! > 1e-6);
  const segs = cuts.slice(1).flatMap((u1, k): [number, number, number][] => {
    const u0 = cuts[k]!;
    const m = (u0 + u1) / 2;
    const wide = polys.reduce((n, l) => n + ((ys) => ys.reduce((s, y, j) => (j % 2 ? s + y - ys[j - 1]! : s), 0))(l.flatMap((a, j) => ((b) => (a.x > m !== b.x > m ? [a.y + ((m - a.x) / (b.x - a.x)) * (b.y - a.y)] : []))(l[(j + 1) % l.length]!)).sort((a, b) => a - b)), 0);
    // 더 두꺼운 벽이 지나가 잘려 나간 데는 이 벽이 아니다
    return wide > 1e-6 ? [[u0, u1, (gross * wide) / area - less.reduce((n, h) => n + (h.u0 < m && h.u1 > m ? h.v / (h.u1 - h.u0) : 0), 0)]] : [];
  });
  // 줄은 두 면의 가운데에: 거꾸로 그은 같은 벽도 한 줄에 놓인다
  const v = (lo + hi) / 2;
  return [{ i, a: { x: o.x - v * e.y, y: o.y + v * e.x }, e, long, lo: lo - v, hi: hi - v, segs, wall: true }];
}
type Ring = Extract<Piece, { k: 'area' | 'room' }>;
/** 넓이로 견주는 것. 둘레를 따라 드는 것은 줄로 견준다 */
const flatOf = (p: Piece): Ring | null => (p.k === 'area' || (p.k === 'room' && !p.rim && !p.bars) ? p : null);
const strokesOf = (list: readonly Piece[]): Stroke[] => list.flatMap((p, i): Stroke[] => {
  if (p.k === 'wall') return wallStroke(i, p);
  if (p.k === 'line') return along(i, p.pts, p.v);
  if (p.k !== 'room' || flatOf(p)) return [];
  const all = (p.rim ?? []).reduce((n, l) => n + lengthOf(l), 0);
  // 토막마다의 양이 있으면 그대로, 모자란 몫은 둘레에 고르게
  const own = (p.bars ?? []).flatMap((b) => along(i, b.pts, b.v));
  const left = p.v - (p.bars ?? []).reduce((n, b) => n + b.v, 0);
  if (!p.bars) return (p.rim ?? []).flatMap((l) => along(i, l, all > 0 ? (p.v * lengthOf(l)) / all : 0));
  const sum = own.reduce((n, s) => n + s.long, 0);
  return own.map((s) => ({ ...s, segs: s.segs.map(([a, b, d]): [number, number, number] => [a, b, d + left / sum]) }));
});

/** 다른 줄이 s 위에 놓인 구간들(s의 자리로)과 그 비킨 거리. tol 안이 아니면 null */
function onto(s: Stroke, y: Stroke, tol: number): { segs: [number, number, number][]; off: number } | null {
  const c = dot(s.e, y.e);
  if (Math.abs(c) < 0.9 || s.wall !== y.wall) return null;
  const d = sub(y.a, s.a);
  const [p0, q0] = [dot(d, s.e), cross(s.e, d)];
  const [p1, q1] = [p0 + c * y.long, q0 + cross(s.e, y.e) * y.long];
  const [u0, u1] = [Math.max(0, Math.min(p0, p1)), Math.min(s.long, Math.max(p0, p1))];
  if (!(u1 > u0)) return null;
  const at = (u: number): number => q0 + ((q1 - q0) * (u - p0)) / (p1 - p0);
  const [lo, hi] = c > 0 ? [y.lo, y.hi] : [-y.hi, -y.lo];
  const off = [u0, u1].reduce((m, u) => Math.max(m, Math.abs(at(u) + lo - s.lo), Math.abs(at(u) + hi - s.hi)), 0);
  if (off > tol) return null;
  return { off, segs: y.segs.map(([a, b, v]): [number, number, number] => ((p, q) => [Math.min(p, q), Math.max(p, q), v / Math.abs(c)])(p0 + c * a, p0 + c * b)) };
}
/** 한쪽의 줄들에서 다른 쪽에 없는 데 */
function strokeBits(own: readonly Stroke[], other: readonly Stroke[], tol: number, moved: Set<number>): { bit: Bit; s: Stroke; u0: number; u1: number }[] {
  const size = Math.max(500, tol, [...own, ...other].reduce((m, s) => m + s.long, 0) / Math.max(1, own.length + other.length));
  const index = (l: readonly Stroke[]): Grid<Stroke> => ((g) => (l.forEach((s) => ((a, b) => g.put(s, a, b))(...endsOf(s))), g))(new Grid<Stroke>(size));
  const [mine, yours] = [index(own), index(other)];
  const near = (g: Grid<Stroke>, s: Stroke): Stroke[] => [...g.near(...endsOf(s))];
  return own.flatMap((s) => {
    const cuts = [0, ...s.segs.flatMap((x) => [x[0], x[1]]), s.long];
    /** tol 안의 끝은 이 줄의 끊긴 데로 맞춘다 */
    const snap = (u: number): number => ((c) => (Math.abs(c - u) <= tol ? c : u))(cuts.reduce((m, c) => (Math.abs(c - u) < Math.abs(m - u) ? c : m)));
    const put = (l: Stroke[], note: boolean): [number, number, number][] => l.flatMap((y) => {
      const got = onto(s, y, tol);
      if (!got) return [];
      const segs = got.segs.map(([a, b, v]): [number, number, number, number] => [snap(a), snap(b), v, Math.max(Math.abs(snap(a) - a), Math.abs(snap(b) - b))]).filter(([a, b]) => b > 0 && a < s.long && b > a);
      if (note && segs.length && (got.off > HAIR || segs.some((x) => x[3] > HAIR))) moved.add(s.i);
      return segs.map(([a, b, v]): [number, number, number] => [a, b, v]);
    });
    const [X, Y] = [put(near(mine, s).filter((x) => x !== s), false), put(near(yours, s), true)];
    const all = [...cuts, ...[...X, ...Y].flatMap(([a, b]) => [a, b])].filter((u) => u >= 0 && u <= s.long).sort((a, b) => a - b).filter((u, k, l) => !k || u - l[k - 1]! > 1e-6);
    const at = (l: readonly [number, number, number][], m: number): number => l.reduce((n, [a, b, v]) => (a < m && b > m ? n + v : n), 0);
    const rows = all.slice(1).map((u1, k) => {
      const u0 = all[k]!;
      const m = (u0 + u1) / 2;
      const d = at(s.segs, m);
      const has = Y.some(([a, b]) => a < m && b > m);
      return { u0, u1, d, has, left: has ? ((DX, DY) => (DX > 0 && DY < DX ? d * (1 - Math.max(0, DY) / DX) : 0))(d + at(X, m), at(Y, m)) : d };
    });
    // 같은 줄의 다른 데가 겹쳤으면, 사이나 끝에 남은 tol보다 짧은 틈은 비킨 것이다
    const some = rows.some((x) => x.has);
    const out: { bit: Bit; s: Stroke; u0: number; u1: number }[] = [];
    for (let k = 0; k < rows.length; k++) {
      const from = k;
      // 벽은 문이 걸친 데와 아닌 데를 나눠 둔다: 귀를 나눠 가질 때 넓이로 몫을 낸다
      while (k + 1 < rows.length && rows[k + 1]!.has === rows[from]!.has && (!s.wall || Math.abs(rows[k + 1]!.d - rows[from]!.d) <= 1e-9 * Math.abs(rows[from]!.d)) && Math.abs(rows[k + 1]!.left / (rows[k + 1]!.d || 1) - rows[from]!.left / (rows[from]!.d || 1)) < 1e-9) k++;
      const l = rows.slice(from, k + 1);
      const [u0, u1] = [l[0]!.u0, l.at(-1)!.u1];
      const v = l.reduce((n, x) => n + x.left * (x.u1 - x.u0), 0);
      if (!l[0]!.has && some && u1 - u0 <= tol) {
        moved.add(s.i);
        continue;
      }
      if (v > DUST) out.push({ bit: { i: s.i, v, same: l[0]!.has, shape: { k: 'line', pts: [add(s.a, s.e, u0), add(s.a, s.e, u1)] } }, s, u0, u1 });
    }
    return out;
  });
}
const endsOf = (s: Stroke): [Vec2, Vec2] => [s.a, add(s.a, s.e, s.long)];
const quadOf = ({ s, u0, u1 }: { s: Stroke; u0: number; u1: number }): Vec2[] => [[u0, s.lo], [u1, s.lo], [u1, s.hi], [u0, s.hi]].map(([u, v]) => ({ x: s.a.x + u! * s.e.x - v! * s.e.y, y: s.a.y + u! * s.e.y + v! * s.e.x }));

// --- 면 ------------------------------------------------------------------------------------------

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const boxOf = (l: readonly Vec2[]): Box => l.reduce((b, p) => ({ x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
const meets = (a: Box, b: Box, tol: number): boolean => a.x0 <= b.x1 + tol && a.x1 >= b.x0 - tol && a.y0 <= b.y1 + tol && a.y1 >= b.y0 - tol;

/** 둘레를 다른 판의 둘레에 맞춘다: tol 안의 귀는 그 귀로, 귀가 없으면 변 위로, 변 곁의 귀는 변에 넣는다. off = 가장 많이 비킨 거리 */
function fitted(loop: readonly Vec2[], by: readonly (readonly Vec2[])[], tol: number): { loop: Vec2[]; off: number } {
  const edges = by.flatMap((l) => l.map((a, i) => ({ a, b: l[(i + 1) % l.length]! })));
  const near = ((b) => edges.filter((e) => Math.min(e.a.x, e.b.x) <= b.x1 + tol && Math.max(e.a.x, e.b.x) >= b.x0 - tol && Math.min(e.a.y, e.b.y) <= b.y1 + tol && Math.max(e.a.y, e.b.y) >= b.y0 - tol))(boxOf(loop));
  let off = 0;
  const put = (p: Vec2): Vec2 => {
    let best: { p: Vec2; d: number } | null = null;
    for (const { a } of near) ((d) => d <= tol && (!best || d < best.d) && (best = { p: a, d }))(far(a, p));
    if (!best) for (const { a, b } of near) ((g) => g.d <= tol && (!best || g.d < best.d) && (best = { p: add(a, sub(b, a), g.t), d: g.d }))(toSeg(p, a, b));
    if (!best) return p;
    off = Math.max(off, (best as { d: number }).d);
    return (best as { p: Vec2 }).p;
  };
  const pts = loop.map(put);
  return {
    off,
    loop: pts.flatMap((p, i) => {
      const q = pts[(i + 1) % pts.length]!;
      const long = far(p, q);
      if (!(long > 0)) return [p];
      const on = near.flatMap(({ a }) => ((g) => (g.d <= tol && g.t * long > tol && (1 - g.t) * long > tol ? [{ p: a, t: g.t, d: g.d }] : []))(toSeg(a, p, q))).sort((x, y) => x.t - y.t);
      for (const x of on) off = Math.max(off, x.d);
      return [p, ...on.map((x) => x.p)];
    }),
  };
}
interface Flat {
  i: number;
  v: number;
  loops: Vec2[][];
  box: Box;
}
/** 한쪽의 면들에서 다른 쪽에 없는 데 */
function flatBits(own: readonly Flat[], other: readonly Flat[]): Bit[] {
  return own.flatMap((f): Bit[] => {
    const [Y, X] = [other.filter((o) => meets(f.box, o.box, 0)), own.filter((o) => o !== f && meets(f.box, o.box, 0))];
    const dens = new Map<Flat, number>();
    const zones = [...Y, ...X].map((o, of): Zone => ({ loops: o.loops, of }));
    const cells: { v: number; on: readonly number[]; quad: Vec2[] | null }[] = [];
    new Splitter(zones, zones.length, { room: 'cut', line: 'cut', over: 'apart' }, 1).cover(f.loops, (v, on, quad) => void cells.push({ v, on, quad }));
    const area = cells.reduce((n, c) => n + c.v, 0);
    if (!(area > 0)) return f.v > DUST ? [{ i: f.i, v: f.v, same: false, shape: { k: 'quads', quads: f.loops } }] : [];
    const d = f.v / area;
    const of = (o: Flat): number => {
      let got = dens.get(o);
      if (got === undefined) dens.set(o, (got = o.v / (flatArea(o.loops) || 1)));
      return got;
    };
    const gone: { v: number; quads: Vec2[][] }[] = [{ v: 0, quads: [] }, { v: 0, quads: [] }];
    for (const c of cells) {
      const [DY, DX] = [c.on.reduce((n, k) => (k < Y.length ? n + of(Y[k]!) : n), 0), c.on.reduce((n, k) => (k >= Y.length ? n + of(X[k - Y.length]!) : n), d)];
      const has = c.on.some((k) => k < Y.length);
      const v = has ? (DY < DX ? d * c.v * (1 - DY / DX) : 0) : d * c.v;
      if (!(v > DUST)) continue;
      const g = gone[has ? 1 : 0]!;
      g.v += v;
      g.quads.push(...(c.quad ? [c.quad] : f.loops));
    }
    return gone.flatMap((g, k): Bit[] => (g.v > DUST * Math.max(1, f.v) ? [{ i: f.i, v: g.v, same: k === 1, shape: { k: 'quads', quads: g.quads } }] : []));
  });
}
/** 짝수 번 두르면 밖인 고리들의 넓이 */
function flatArea(loops: readonly (readonly Vec2[])[]): number {
  let n = 0;
  new Splitter([], 0, { room: 'cut', line: 'cut', over: 'apart' }, 1).cover(loops, (v) => void (n += v));
  return n;
}

// --- 하나씩 세는 것 --------------------------------------------------------------------------------

function spotBits(was: readonly Piece[], now: readonly Piece[], tol: number): [Bit[], Bit[], Set<number>, Set<number>] {
  const spots = (l: readonly Piece[]): { i: number; v: number; at: Vec2 }[] => l.flatMap((p, i) => (p.k === 'spot' ? [{ i, v: p.v, at: p.at }] : []));
  const [A, B] = [spots(was), spots(now)];
  const grid = new Grid<(typeof B)[number]>(Math.max(100, tol * 2));
  for (const b of B) grid.put(b, b.at, b.at);
  const pairs = A.flatMap((a) => [...grid.near(a.at, a.at)].flatMap((b) => ((d) => (d <= tol ? [{ a, b, d }] : []))(far(a.at, b.at)))).sort((p, q) => p.d - q.d);
  const met = new Map<object, { v: number }>();
  const [ma, mb] = [new Set<number>(), new Set<number>()];
  for (const { a, b, d } of pairs) {
    if (met.has(a) || met.has(b)) continue;
    met.set(a, b);
    met.set(b, a);
    if (d > HAIR) (ma.add(a.i), mb.add(b.i));
  }
  const bits = (l: readonly { i: number; v: number; at: Vec2 }[]): Bit[] => l.flatMap((p): Bit[] => ((o) => ((v) => (v > DUST ? [{ i: p.i, v, same: !!o, shape: { k: 'dot', at: p.at } }] : []))(p.v - (o?.v ?? 0)))(met.get(p)));
  return [bits(A), bits(B), ma, mb];
}

/** 두 판의 물량을 겹친다. tol = 같은 자리로 보는 거리(mm) */
export function overlay(was: readonly Piece[], now: readonly Piece[], tol: number): { was: Half; now: Half } {
  const half = (): Half => ({ bits: [], lost: 0, moved: new Set() });
  const [A, B] = [half(), half()];
  // --- 선과 벽
  const [sa, sb] = [strokesOf(was), strokesOf(now)];
  const [la, lb] = [strokeBits(sa, sb, tol, A.moved), strokeBits(sb, sa, tol, B.moved)];
  // 귀를 어느 벽의 것으로 세는지는 두 벽의 길이에 달렸다: 가로지른 두 벽이 서로 나눠 가진 귀는 바뀐 것이 아니다
  const walls = lb.filter((x) => x.s.wall && !x.bit.same).map((x) => ({ x, q: quadOf(x), v: x.bit.v }));
  const grid = new Grid<(typeof walls)[number]>(1000);
  const axis = (x: { s: Stroke; u0: number; u1: number }): [Vec2, Vec2] => [add(x.s.a, x.s.e, x.u0), add(x.s.a, x.s.e, x.u1)];
  for (const w of walls) grid.put(w, ...axis(w.x));
  for (const x of la) {
    if (!x.s.wall || x.bit.same) continue;
    const q = quadOf(x);
    const [size, v0] = [areaOf(q), x.bit.v];
    for (const w of grid.near(...axis(x))) {
      if (Math.abs(dot(w.x.s.e, x.s.e)) > 0.9) continue;
      const met = meetOf(q, w.q);
      const over = areaOf(met);
      if (!(over > 1)) continue;
      const [p, r] = [Math.min((v0 * over) / size, x.bit.v), Math.min((w.v * over) / areaOf(w.q), w.x.bit.v)];
      x.bit.v -= p;
      w.x.bit.v -= r;
      // 한쪽에만 문이 걸쳤으면 그 몫은 같은 자리에서 바뀐 것이다
      if (Math.abs(p - r) > DUST) (p > r ? A : B).bits.push({ i: p > r ? x.bit.i : w.x.bit.i, v: Math.abs(p - r), same: true, shape: { k: 'quads', quads: [met] } });
    }
  }
  for (const [h, l] of [[A, la], [B, lb]] as const) h.bits.push(...l.flatMap((x) => (x.bit.v > 1e-6 * Math.max(1, x.bit.v) ? [x.s.wall ? { ...x.bit, shape: { k: 'quads' as const, quads: [quadOf(x)] } } : x.bit] : [])));
  // --- 면
  const flats = (l: readonly Piece[]): Flat[] => l.flatMap((p, i) => ((f) => (f ? ((loops) => (loops.length ? [{ i, v: f.v, loops, box: boxOf(loops.flat()) }] : []))(f.loops.filter((r) => r.length > 2).map((r) => [...r])) : []))(flatOf(p)));
  const fb = flats(now);
  const fa = flats(was).map((f) => {
    const by = fb.filter((o) => meets(f.box, o.box, tol)).flatMap((o) => o.loops.map((l) => ({ l, o })));
    if (!by.length) return f;
    let off = 0;
    const loops = f.loops.map((l) => ((g) => ((off = Math.max(off, g.off)), g.loop))(fitted(l, by.map((x) => x.l), tol)));
    if (off > HAIR) {
      A.moved.add(f.i);
      for (const { o } of by) if (loops.some((l) => l.some((p) => o.loops.some((m) => m.includes(p))))) B.moved.add(o.i);
    }
    return { ...f, loops, box: boxOf(loops.flat()) };
  });
  A.bits.push(...flatBits(fa, fb));
  B.bits.push(...flatBits(fb, fa));
  // --- 하나씩 세는 것과 자리를 모르는 것
  const [da, db, ma, mb] = spotBits(was, now, tol);
  A.bits.push(...da);
  B.bits.push(...db);
  for (const i of ma) A.moved.add(i);
  for (const i of mb) B.moved.add(i);
  for (const [h, l] of [[A, was], [B, now]] as const) h.lost = l.reduce((n, p) => n + (p.k === 'lost' ? p.v : 0), 0);
  return { was: A, now: B };
}

// --- 원점 ----------------------------------------------------------------------------------------

/** 꼴이 같은 조각을 짝지어 볼 이름: 벽과 선은 길이, 면은 넓이와 상자, 점은 견주지 않는다. 한 방의 바닥과 천장과 걸레받이처럼 겹친 것은 하나다(834차) */
function signs(list: readonly Piece[]): { at: Vec2; a: number; b: number }[] {
  const seen = new Grid<{ at: Vec2; a: number; b: number }>(1000);
  return list.flatMap((p) => {
    if (p.k === 'lost' || p.k === 'spot') return [];
    const pts = p.k === 'line' ? p.pts : p.loops.flat();
    if (!pts.length) return [];
    const b = boxOf(pts);
    const s = { at: { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, a: b.x1 - b.x0, b: b.y1 - b.y0 };
    if ([...seen.near({ x: s.at.x - 2, y: s.at.y - 2 }, { x: s.at.x + 2, y: s.at.y + 2 })].some((o) => far(o.at, s.at) <= 2 && Math.abs(o.a - s.a) <= 2 && Math.abs(o.b - s.b) <= 2)) return [];
    seen.put(s, s.at, s.at);
    return [s];
  }).sort((p, q) => q.a + q.b - p.a - p.b);
}
export interface Shift {
  x: number;
  y: number;
  /** 그때와 지금의 겹친 수, 견준 수 */
  n: number;
  stay: number;
  of: number;
  /** 딴 데로 옮겼을 때 가장 많이 겹친 수 */
  next: number;
}
/** 앞 판을 얼마나 옮겨야 꼴이 같은 것이 가장 많이 겹치는지(mm). 견준 것은 크기가 큰 것부터 80개까지다 */
export function shiftOf(was: readonly Piece[], now: readonly Piece[], tol: number): Shift | null {
  const [A, B] = [signs(was).slice(0, 80), signs(now).slice(0, 400)];
  if (!A.length || !B.length) return null;
  const size = Math.max(tol, 5);
  const grid = new Grid<{ x: number; y: number; i: number }>(size);
  const all: { x: number; y: number; i: number }[] = [];
  A.forEach((a, i) => B.forEach((b) => {
    if (Math.abs(a.a - b.a) > 2 || Math.abs(a.b - b.b) > 2) return;
    const d = { x: b.at.x - a.at.x, y: b.at.y - a.at.y, i };
    all.push(d);
    grid.put(d, d, d);
  }));
  const count = (p: Vec2): { n: number; at: Vec2 } => ((l) => ({ n: new Set(l.map((q) => q.i)).size, at: l.length ? { x: l.map((q) => q.x).sort((a, b) => a - b)[l.length >> 1]!, y: l.map((q) => q.y).sort((a, b) => a - b)[l.length >> 1]! } : p }))([...grid.near(p, p)].filter((q) => far(q, p) <= size));
  const stay = count({ x: 0, y: 0 }).n;
  let best = { n: stay, at: { x: 0, y: 0 } };
  const each = all.map(count);
  for (const c of each) if (c.n > best.n) best = c;
  const apart = (p: Vec2): boolean => far(p, best.at) > 4 * size;
  const next = each.reduce((m, c) => (c.n > m && apart(c.at) ? c.n : m), apart({ x: 0, y: 0 }) ? stay : 0);
  return { x: Math.round(best.at.x * 1000) / 1000, y: Math.round(best.at.y * 1000) / 1000, n: best.n, stay, of: A.length, next };
}
/**
 * 그 어림을 믿을 만한지(834차 — 정한 것). 폭이 늘어난 평면은 왼쪽 벽이 맞는 거리와 오른쪽 벽이 맞는 거리가 저마다 하나씩이라, 많이 겹친 쪽이 맞는 쪽이 아니다
 *  - move: 옮겨야 한다. 넷 넘게, 셋에 하나 넘게 겹치고, 딴 데로 옮긴 것보다 눈에 띄게 많다
 *  - keep: 그대로 견준다. 그대로인 것이 있고 옮길 근거가 모자란다
 *  - ask: 모른다. 사람이 같은 데를 두 도면에서 찍는다
 */
export function trustOf(s: Shift): 'move' | 'keep' | 'ask' {
  if (s.n <= s.stay) return s.stay || s.of < 4 ? 'keep' : 'ask';
  const firm = s.n >= 4 && 3 * s.n >= s.of;
  if (firm && s.n - s.next >= Math.max(2, s.n / 5)) return 'move';
  return s.stay && !firm && (s.n < 4 || 2 * s.stay >= s.n) ? 'keep' : 'ask';
}
/** 두 판에 하나씩만 있는 같은 이름이 모두(또는 거의) 말하는 거리. 둘 넘게 같아야 한다: 축 하나는 옮겼을 수 있다 */
export function agreed(was: ReadonlyMap<string, number>, now: ReadonlyMap<string, number>, tol: number): { d: number; names: string[] } | null {
  const l = [...was].flatMap(([name, a]) => ((b) => (b === undefined ? [] : [{ name, d: b - a }]))(now.get(name))).sort((p, q) => p.d - q.d);
  const mid = l[l.length >> 1];
  if (!mid) return null;
  const own = l.filter((x) => Math.abs(x.d - mid.d) <= tol);
  return own.length > 1 && own.length * 3 >= l.length * 2 ? { d: mid.d, names: own.map((x) => x.name) } : null;
}
/** 물량의 자리를 다른 좌표로 */
export function carried(p: Piece, f: (q: Vec2) => Vec2, k: number): Piece {
  const l = (x: readonly (readonly Vec2[])[]): Vec2[][] => x.map((r) => r.map(f));
  if (p.k === 'lost') return p;
  if (p.k === 'spot') return { ...p, at: f(p.at) };
  if (p.k === 'line') return { ...p, pts: p.pts.map(f) };
  if (p.k === 'wall') return { ...p, loops: l(p.loops), less: p.less.map((h) => ({ ...h, loop: h.loop.map(f) })), mid: f(p.mid), ...(p.t === undefined ? {} : { t: p.t * k }) };
  return { ...p, loops: l(p.loops), ...(p.rim ? { rim: l(p.rim) } : {}), ...(p.bars ? { bars: p.bars.map((b) => ({ v: b.v, pts: b.pts.map(f) })) } : {}) };
}
