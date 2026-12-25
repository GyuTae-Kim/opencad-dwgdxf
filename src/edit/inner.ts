/**
 * 닫힌 도형의 안쪽이 제 변의 어느 쪽인지(도면층 물량표 — 784차 검토). 화면과 앱을 모른다.
 *
 *  - 닫힌 도형: 원, 닫힌 폴리선, 닫혔다고 적지 않았어도 끝이 처음으로 돌아온 폴리선
 *  - 도는 쪽은 부호 있는 넓이로 안다. 저를 가로지르거나 두 번 돌았거나 넓이가 없으면 안쪽을 한쪽으로 말할 수 없어 null이다
 *  - 저를 건드리기만 한 것(구멍을 이은 폴리선, 삐져나갔다 되돌아온 토막, 한 꼭짓점에서 만난 두 네모)은 괜찮다. 건드린 자리마다 그 바로 뒤의 변에서 양쪽을 감은 수가
 *    바깥 0과 안쪽 1인지 본다. 감은 수는 다음 건드린 자리까지 바뀌지 않는다
 *  - 일의 양: 변의 수 n에 대해 n log n과, 건드린 자리의 수 × n
 */
import type { Entity } from '../core/model';
import { type Mat, apply, withOcs } from '../geom/matrix';
import { type ArcPiece, type LinePiece, pathSignedArea, pieceAt, pieceBox, pieceTangent } from './geom/curve';
import { arcParam, intersectPieces } from './geom/intersect';
import { TAU, cross, dist, dot } from './geom/math';
import { entityPath, polyVerts } from './geom/path';
import { planeOf } from './geom/placed';
import { type Rest, plant, visit } from './lumps';

export interface Inner {
  /** 놓인 도형의 법선(길이 1). 변의 방향 d에서 안쪽은 up × d 쪽이다 */
  up: readonly [number, number, number];
  /** 제 좌표에서 도는 쪽: 반시계면 1, 시계면 −1. 이쪽으로 도는 호는 안쪽이 원의 안이다 */
  turn: 1 | -1;
}

/** 끝이 처음으로 돌아왔다고 보는 거리 */
const BACK = 2e-6;

/** 안쪽이 있을 수 있는 도형인지. 객체마다 묻으므로 두 끝만 본다 */
export function mayEnclose(e: Entity): boolean {
  if (e.type === 'CIRCLE') return true;
  if (e.type === 'ELLIPSE') return Math.abs(Math.abs(e.endParam - e.startParam) - TAU) < 1e-9 || Math.abs(e.endParam - e.startParam) < 1e-12;
  if (e.type === 'LWPOLYLINE') {
    const { verts: v } = e;
    const n = v.length - 3;
    return n >= 3 && (e.closed || Math.hypot(v[0]! - v[n]!, v[1]! - v[n + 1]!) <= BACK);
  }
  if (e.type !== 'POLYLINE' || (e.kind !== '2d' && e.kind !== '3d')) return false;
  if (e.flags & 1) return true;
  const vs = polyVerts(e);
  const [a, b] = [vs[0]?.location, vs.at(-1)?.location];
  return vs.length > 2 && !!a && !!b && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= BACK;
}

type Flat = LinePiece | ArcPiece;
const longOf = (p: Flat): number => (p.k === 'line' ? dist(p.a, p.b) : p.r * Math.abs(p.sw));

/** 제 평면의 조각들과 그 평면의 법선(놓인 자리에서) */
function laid(e: Entity, m: Mat): { pieces: Flat[]; n: { x: number; y: number; z: number } } | null {
  if (e.type === 'POLYLINE' && e.kind === '3d') {
    const pts = polyVerts(e).map(({ location: p }) => apply(m, p.x, p.y, p.z));
    const on = planeOf(pts);
    if (!on) return null;
    const q = pts.map(on.p);
    return { n: on.n, pieces: q.flatMap((a, i): Flat[] => ((b) => (dist(a, b) > 0 ? [{ k: 'line', a, b }] : []))(q[(i + 1) % q.length]!)) };
  }
  const pieces = entityPath({ ...e, extrusion: undefined })?.pieces.filter((p): p is Flat => p.k === 'line' || p.k === 'arc');
  if (!pieces?.length) return null;
  const M = withOcs(m, e.extrusion);
  const [ux, uy, uz, vx, vy, vz] = [M[0]!, M[4]!, M[8]!, M[1]!, M[5]!, M[9]!];
  return { pieces, n: { x: uy * vz - uz * vy, y: uz * vx - ux * vz, z: ux * vy - uy * vx } };
}

/** 점 q가 선 위의 어디인지(두 끝이 0과 1) */
const along = ({ a, b }: LinePiece, q: { x: number; y: number }): number => dot({ x: q.x - a.x, y: q.y - a.y }, { x: b.x - a.x, y: b.y - a.y }) / dist(a, b) ** 2;

/** 두 조각이 만난 자리들의 매개변수. 안쪽끼리 가로지르면 'cross' */
function meets(P: Flat, Q: Flat, eps: number): [number, number][] | 'cross' {
  const [lp, lq] = [longOf(P), longOf(Q)];
  const [ep, eq] = [eps / lp, eps / lq];
  const inside = (t: number, e: number): boolean => t >= -e && t <= 1 + e;
  const out: [number, number][] = [];
  // 한 직선이나 한 원 위에 놓였으면 저마다의 끝에서 만난다
  if (P.k === 'line' && Q.k === 'line') {
    const off = (q: { x: number; y: number }): number => Math.abs(cross({ x: P.b.x - P.a.x, y: P.b.y - P.a.y }, { x: q.x - P.a.x, y: q.y - P.a.y })) / lp;
    if (off(Q.a) <= eps && off(Q.b) <= eps) {
      for (const [q, u] of [[Q.a, 0], [Q.b, 1]] as const) if (inside(along(P, q), ep)) out.push([along(P, q), u]);
      for (const [p, t] of [[P.a, 0], [P.b, 1]] as const) if (inside(along(Q, p), eq)) out.push([t, along(Q, p)]);
      return out;
    }
  } else if (P.k === 'arc' && Q.k === 'arc' && dist(P.c, Q.c) <= eps && Math.abs(P.r - Q.r) <= eps) {
    const angle = (p: ArcPiece, k: number): number => p.a0 + p.sw * k;
    for (const u of [0, 1]) if (inside(arcParam(P, angle(Q, u)), ep)) out.push([arcParam(P, angle(Q, u)), u]);
    for (const t of [0, 1]) if (inside(arcParam(Q, angle(P, t)), eq)) out.push([t, arcParam(Q, angle(P, t))]);
    return out;
  }
  for (const { t, u } of intersectPieces(P, Q)) {
    const mid = t > ep && t < 1 - ep && u > eq && u < 1 - eq;
    if (mid && Math.abs(cross(pieceTangent(P, t), pieceTangent(Q, u))) > 1e-6) return 'cross';
    out.push([t, u]);
  }
  return out;
}

/** p에서 조각의 처음부터 끝까지 본 각. 조각 위의 점이면 왼쪽에서 본 각과 오른쪽에서 본 각 */
function seenFrom(q: Flat, p: { x: number; y: number }, eps: number): [number, number] {
  const [a, b] = q.k === 'line' ? [q.a, q.b] : [pieceAt(q, 0), pieceAt(q, 1)];
  const [u, v] = [{ x: a.x - p.x, y: a.y - p.y }, { x: b.x - p.x, y: b.y - p.y }];
  const c = Math.atan2(cross(u, v), dot(u, v));
  let on: boolean;
  let add = 0;
  if (q.k === 'line') {
    const l = dist(a, b);
    on = Math.abs(cross(u, v)) <= eps * l && dot(u, v) < 0;
  } else {
    const d = dist(p, q.c);
    const t = arcParam(q, Math.atan2(p.y - q.c.y, p.x - q.c.x));
    on = Math.abs(d - q.r) <= eps && t >= 0 && t <= 1;
    // 현과 호 사이에 든 점은 한 바퀴를 더 본다
    if (!on && d < q.r && cross({ x: b.x - a.x, y: b.y - a.y }, { x: p.x - a.x, y: p.y - a.y }) * q.sw < 0) add = Math.sign(q.sw) * TAU;
  }
  if (!on) return [c + add, c + add];
  const left = c < 0 ? c + TAU : c;
  return [left, left - TAU];
}

/** 변환 m으로 놓은 닫힌 도형의 안쪽. 정할 수 없으면 null */
export async function innerOf(e: Entity, m: Mat, rest: Rest): Promise<Inner | null> {
  // 원의 안쪽은 늘 원의 안이다. 법선은 곧은 변에만 쓴다
  if (e.type === 'CIRCLE' || e.type === 'ELLIPSE') return { up: [0, 0, 1], turn: 1 };
  const flat = laid(e, m);
  if (!flat) return null;
  const { n: up } = flat;
  const tall = Math.hypot(up.x, up.y, up.z);
  // 원점에서 멀어도 끝자리가 흔들리지 않게 첫 점에서 잰다
  const o = pieceAt(flat.pieces[0]!, 0);
  const near = (q: { x: number; y: number }): { x: number; y: number } => ({ x: q.x - o.x, y: q.y - o.y });
  const all = flat.pieces.map((p): Flat => (p.k === 'line' ? { ...p, a: near(p.a), b: near(p.b) } : { ...p, c: near(p.c) }));
  let [size, long] = [0, 0];
  for (const p of all) {
    const b = pieceBox(p);
    size = Math.max(size, Math.abs(b.minX), Math.abs(b.minY), Math.abs(b.maxX), Math.abs(b.maxY));
    long += longOf(p);
  }
  const eps = Math.max(2 ** -19 * Math.min(1, size / 16), 2 ** -47 * (Math.abs(o.x) + Math.abs(o.y) + size));
  // 점이나 다름없는 토막은 방향을 알 수 없다. 빼도 감은 수는 같다
  const pieces = all.filter((p) => longOf(p) > 8 * eps);
  const n = pieces.length;
  const area = pathSignedArea({ pieces: all, closed: true, z: 0 });
  if (!(tall > 0) || !(Math.abs(area) > eps * long)) return null;
  const turn = area > 0 ? 1 : -1;

  const s = turn / tall;
  const inner: Inner = { up: [up.x * s, up.y * s, up.z * s], turn };
  // 네모와 세모는 모두 한쪽으로만 꺾이면 저를 건드리지 않는다
  if (n <= 4 && pieces.every((p, i) => ((q) => p.k === 'line' && q.k === 'line' && cross({ x: p.b.x - p.a.x, y: p.b.y - p.a.y }, { x: q.b.x - q.a.x, y: q.b.y - q.a.y }) * turn > eps * longOf(p))(pieces[(i + 1) % n]!))) return inner;

  // --- 저를 건드린 자리 ---
  /** 조각의 번호 + 그 안의 매개변수 */
  const stops = new Set<number>();
  /** 이웃한 조각은 이은 점에서 늘 만난다 */
  const check = (i: number, j: number): boolean => {
    const hits = meets(pieces[i]!, pieces[j]!, eps);
    if (hits === 'cross') return false;
    const [ei, ej] = [pieces[i]!, pieces[j]!].map((p) => (4 * eps) / longOf(p)) as [number, number];
    for (const [t, u] of hits) {
      if ((j === i + 1 && t > 1 - ei && u < ej) || (i === 0 && j === n - 1 && t < ei && u > 1 - ej)) continue;
      for (const [k, s, e0] of [[i, t, ei], [j, u, ej]] as const) stops.add(s > 1 - e0 ? (k + 1) % n : s < e0 ? k : k + s);
    }
    return true;
  };
  if (n <= 24) {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (!check(i, j)) return null;
  } else {
    const boxOf = (i: number): ReturnType<typeof pieceBox> => pieceBox(pieces[i]!);
    const lumps = await plant(Int32Array.from({ length: n }, (_, i) => i), boxOf, () => 1, rest);
    for (let i = 0; i < n; i++) {
      if (!(i & 63)) await rest();
      const b = boxOf(i);
      let ok = true;
      visit(lumps, b.minX - eps, b.minY - eps, b.maxX + eps, b.maxY + eps, 0, (j) => j > i && !(ok = check(i, j)));
      if (!ok) return null;
    }
  }

  // --- 건드린 자리마다 양쪽을 감은 수 ---
  const cuts = [...stops].sort((a, b) => a - b);
  let work = 0;
  for (const [k, from] of cuts.entries()) {
    if ((work += n) > 50_000) {
      work = 0;
      await rest();
    }
    const i = Math.floor(from);
    const to = Math.min(1, (cuts[k + 1] ?? Infinity) - i);
    // 같은 자리를 두 번 적은 것
    if ((to - from + i) * longOf(pieces[i]!) <= 8 * eps) continue;
    const t = (from - i + to) / 2;
    const p = pieceAt(pieces[i]!, t);
    const d = pieceTangent(pieces[i]!, t);
    let [left, right] = [0, 0];
    for (const q of pieces) {
      const [l, r] = seenFrom(q, p, 2 * eps);
      // 거꾸로 지나는 조각에서는 왼쪽과 오른쪽이 바뀐다
      const same = l === r || dot(d, q.k === 'line' ? { x: q.b.x - q.a.x, y: q.b.y - q.a.y } : pieceTangent(q, arcParam(q, Math.atan2(p.y - q.c.y, p.x - q.c.x)))) > 0;
      left += same ? l : r;
      right += same ? r : l;
    }
    for (const w of [left, right]) {
      const round = Math.round(w / TAU);
      if (round !== 0 && round !== turn) return null;
    }
  }
  return inner;
}
