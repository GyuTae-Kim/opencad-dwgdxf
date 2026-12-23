/**
 * 기운 평면에 놓인 닫힌 객체의 질량 특성(775차 — 전에는 빼고 알리기만 했다).
 *
 * AutoCAD 도움말 MASSPROP(검색 요지): 첫 번째로 고른 영역과 한 평면에 있는 것만 받고, 지금 UCS의 XY 평면에 있지 않으면 경계 상자는 3D 상자, 도심은
 * 3D 점이며 관성 모멘트 같은 나머지는 내지 않는다. 셈은 평면의 영역과 같은 적분이다(massprop.ts). 3D 상자의 한 축은 그 축을 평면에 내린 방향으로
 * 가로축을 잡아 잰 폭에서 나오므로, 원호와 스플라인도 꺾은선이 아니라 정확한 곡선의 끝으로 셈한다
 */
import type { AcisCurve, AcisEntity, Entity, Vec2, Vec3 } from '../../core/model';
import { type Mat, apply, multiply, withOcs } from '../../geom/matrix';
import { type Piece, flattenPiece, pieceSize } from './curve';
import { cross3, dot3, len3 } from './math';
import { type RegionLoop, curveLoop, massPropsOfGroups, regionGroups } from './massprop';
import { entityPath } from './path';
import { placedPieces, placedRegion, planeOf } from './placed';

/** 경로 조각의 정확한 곡선(평면도 — MASSPROP이 REGION의 모서리와 같은 식으로 적분한다, 748차) */
export function pieceCurve(p: Piece): AcisCurve {
  const P = (q: Vec2): Vec3 => ({ x: q.x, y: q.y, z: 0 });
  if (p.k === 'line') return { k: 'line', a: P(p.a), b: P(p.b) };
  if (p.k === 'arc') return { k: 'ell', c: P(p.c), u: P({ x: p.r, y: 0 }), v: P({ x: 0, y: p.r }), s0: p.a0, s1: p.a0 + p.sw };
  if (p.k === 'ell') return { k: 'ell', c: P(p.c), u: P(p.u), v: P(p.v), s0: p.t0, s1: p.t0 + p.dt };
  return { k: 'nurbs', ...p.n, s0: p.u0, s1: p.u1 };
}

/** 이어진 조각들의 고리 [x, y, …]. 안팎 판정에 넉넉한 촘촘함(적분은 조각의 정확한 곡선으로 — curveLoop, 748차) */
export function pieceRing(pieces: readonly Piece[]): number[] {
  let size = 0;
  for (const p of pieces) size = Math.max(size, pieceSize(p));
  const tol = Math.max(size, 1e-9) * 1e-7;
  const ring: number[] = [];
  for (const p of pieces) {
    const f = flattenPiece(p, tol);
    for (let i = 0; i < f.length - 1; i++) ring.push(f[i]!.x, f[i]!.y);
  }
  return ring;
}

interface Plane {
  o: Vec3;
  n: Vec3;
  /** 객체의 크기 */
  size: number;
}

/** 닫힌 객체가 놓인 평면(변환 m으로 놓은 뒤). 닫히지 않았거나 한 평면에 놓이지 않았으면 null */
function planeFor(e: Entity, m: Mat): Plane | null {
  const across = (pts: readonly Vec3[]): number => pts.reduce((d, p) => Math.max(d, len3({ x: p.x - pts[0]!.x, y: p.y - pts[0]!.y, z: p.z - pts[0]!.z })), 0);
  if (e.type === 'REGION') {
    const pts = placedRegion(e, m).wires?.flat() ?? [];
    const on = pts.length ? planeOf(pts) : null;
    return on ? { o: on.o, n: on.n, size: across(pts) } : null;
  }
  const path = entityPath(e, true);
  if (!path?.closed || !path.pieces.length) return null;
  if (e.type === 'SPLINE' || (e.type === 'POLYLINE' && e.kind === '3d')) {
    const pts = path.pieces.flatMap((p): Vec3[] => (p.k === 'nurbs' ? p.n.ctrl : p.k === 'line' ? [{ ...p.a, z: p.za ?? path.z }, { ...p.b, z: p.zb ?? path.z }] : [])).map((p) => apply(m, p.x, p.y, p.z));
    const on = pts.length ? planeOf(pts) : null;
    return on ? { o: on.o, n: on.n, size: across(pts) } : null;
  }
  // 타원은 도면 좌표로, 나머지는 제 평면의 좌표로 적힌다
  const M = withOcs(m, e.extrusion);
  const n = { x: M[2]!, y: M[6]!, z: M[10]! };
  const own = e.type === 'ELLIPSE' ? null : entityPath({ ...e, extrusion: undefined });
  const c = own?.pieces[0];
  const at = e.type === 'ELLIPSE' ? apply(m, e.center.x, e.center.y, e.center.z) : own && c ? (({ x, y }) => apply(M, x, y, own.z))(c.k === 'line' ? c.a : c.k === 'nurbs' ? c.n.ctrl[0]! : c.c) : null;
  const l = len3(n);
  return at && l > 0 ? { o: at, n: { x: n.x / l, y: n.y / l, z: n.z / l }, size: path.pieces.reduce((s, p) => Math.max(s, pieceSize(p)), 0) } : null;
}

const minus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

/** 한 평면인지: 떨어진 거리는 도형의 크기와 좌표의 반올림만큼까지 같은 것으로 본다 */
function coplanar(a: Plane, b: Plane): boolean {
  const d = minus(b.o, a.o);
  const near = 1e-6 * Math.max(a.size, b.size) + 1e-15 * (Math.abs(a.o.x) + Math.abs(a.o.y) + Math.abs(a.o.z));
  const turn = len3(cross3(a.n, b.n));
  return Math.abs(dot3(d, a.n)) <= near + 1e-9 * len3(d) && turn <= 1e-6;
}

export interface TiltedMass {
  area: number;
  perimeter: number;
  /** [X, Y, Z]의 처음과 끝 */
  box: [number, number][];
  centroid: Vec3;
}

/**
 * 첫 번째로 잴 수 있는 객체의 평면이 XY 평면과 나란하지 않으면, 그 평면에 있는 것을 함께 잰다. m = 도면 좌표를 지금 UCS로 옮기는 변환.
 * apart = 다른 평면이라 뺀 수, unfit = 닫히지 않았거나 잴 수 없어 뺀 수. 첫 번째가 나란하면 null(평면의 셈이 잰다)
 */
export function tiltedMass(ents: readonly (Entity | null | undefined)[], m: Mat): { mass: TiltedMass | null; apart: number; unfit: number } | null {
  const planes = ents.map((e) => (e && e.type !== 'INSERT' ? planeFor(e, m) : null));
  const first = planes.find((p) => p);
  if (!first || Math.hypot(first.n.x, first.n.y) <= 1e-6) return null;
  const { o, n } = first;
  const mine: Entity[] = [];
  let apart = 0;
  let unfit = 0;
  ents.forEach((e, i) => {
    const p = planes[i];
    if (!e || !p) unfit++;
    else if (coplanar(first, p)) mine.push(e);
    else apart++;
  });
  /** 가로축을 ax로 잡은 평면의 좌표로 잰다 */
  const inFrame = (ax: Vec3) => {
    const ay = cross3(n, ax);
    const F = multiply(new Float64Array([ax.x, ax.y, ax.z, -dot3(ax, o), ay.x, ay.y, ay.z, -dot3(ay, o), n.x, n.y, n.z, -dot3(n, o)]), m);
    const groups: RegionLoop[][] = [];
    const curves: RegionLoop[] = [];
    for (const e of mine) {
      if (e.type === 'REGION') groups.push(...regionGroups(placedRegion(e as AcisEntity, F)));
      else {
        const pieces = placedPieces(e, F);
        curves.push(curveLoop(pieces.map(pieceCurve), pieceRing(pieces)));
      }
    }
    if (curves.length) groups.push(curves);
    return { mp: massPropsOfGroups(groups), ay };
  };
  const box: [number, number][] = [];
  let mass: TiltedMass | null = null;
  for (const k of ['x', 'y', 'z'] as const) {
    // 축을 평면에 내린 방향. 축이 평면과 수직이면 그 값은 하나다
    const down = { x: -n[k] * n.x, y: -n[k] * n.y, z: -n[k] * n.z };
    down[k] += 1;
    const l = len3(down);
    if (l < 1e-9) {
      box.push([o[k], o[k]]);
      continue;
    }
    const ax = { x: down.x / l, y: down.y / l, z: down.z / l };
    const { mp, ay } = inFrame(ax);
    if (!mp) return { mass: null, apart, unfit };
    box.push([o[k] + mp.box[0] * l, o[k] + mp.box[2] * l]);
    const [u, v] = mp.centroid;
    mass ??= { area: Math.abs(mp.area), perimeter: mp.perimeter, box, centroid: { x: o.x + u * ax.x + v * ay.x, y: o.y + u * ax.y + v * ay.y, z: o.z + u * ax.z + v * ay.z } };
  }
  return { mass, apart, unfit };
}
