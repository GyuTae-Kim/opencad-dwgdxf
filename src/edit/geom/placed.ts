/**
 * 변환으로 놓은 객체의 형상: 도면에서 본 조각(스냅 · 고르기)과, 놓인 평면에서 잰 참 길이와 넓이(774차).
 *
 * 전에는 재는 곳마다 맨 위의 객체만 보았고, 기운 평면의 호 · 폴리선은 평면도에 눌린 값이 되기도 했다(AREA와 넓이 필드는 눌린 넓이, LIST와 특성 칸은
 * 참 넓이). 블록 참조 안의 객체를 잰 값은 그 참조를 분해해 맨 위에 놓은 객체의 값이다
 */
import type { AcisCurve, AcisEntity, EllipseEntity, Entity, Vec3 } from '../../core/model';
import { type Mat, apply, applyDir, identity, withOcs } from '../../geom/matrix';
import { type LinePiece, type Path, type Piece, pathLength3, pathSignedArea } from './curve';
import { type Affine, cross3, dot3, len3 } from './math';
import { mapNurbs } from './nurbs';
import { arcUnder, entityPath } from './path';

type Pt = { x: number; y: number };

/** 4×4 변환의 평면도 부분(객체 Z에서) → 2D 아핀 [a, b, c, d, e, f] (x' = a·x + c·y + e) */
function planAffine(m: Mat, z: number): Affine {
  return [m[0]!, m[4]!, m[1]!, m[5]!, m[3]! + m[2]! * z, m[7]! + m[6]! * z];
}

/** 조각을 2D 아핀으로 옮긴다(호는 닮음이면 호, 아니면 타원호 — 둘 다 정확) */
export function affinePiece(pc: Piece, A: readonly number[]): Piece {
  const [a, b, c, d, e, f] = A as [number, number, number, number, number, number];
  const P = (q: Pt) => ({ x: a * q.x + c * q.y + e, y: b * q.x + d * q.y + f });
  const L = (q: Pt) => ({ x: a * q.x + c * q.y, y: b * q.x + d * q.y });
  switch (pc.k) {
    case 'line':
      return { ...pc, a: P(pc.a), b: P(pc.b) };
    case 'arc': {
      const det = a * d - b * c;
      const s = Math.sqrt(Math.abs(det));
      const similar = Math.abs(a - (det < 0 ? -d : d)) <= 1e-12 * Math.max(1, s) && Math.abs(b - (det < 0 ? c : -c)) <= 1e-12 * Math.max(1, s);
      if (similar && s > 0) {
        const u = L({ x: Math.cos(pc.a0), y: Math.sin(pc.a0) });
        return { ...pc, c: P(pc.c), r: pc.r * s, a0: Math.atan2(u.y, u.x), sw: det < 0 ? -pc.sw : pc.sw };
      }
      return { k: 'ell', c: P(pc.c), u: L({ x: pc.r, y: 0 }), v: L({ x: 0, y: pc.r }), t0: pc.a0, dt: pc.sw };
    }
    case 'ell':
      return { ...pc, c: P(pc.c), u: L(pc.u), v: L(pc.v) };
    case 'nurbs':
      return { ...pc, n: mapNurbs(pc.n, (q) => ({ ...P(q), z: q.z })) };
  }
}

/** 변환 m으로 놓은 타원의 가운데와 두 반지름 */
function axesOf(e: EllipseEntity, m: Mat): { c: Vec3; u: Vec3; v: Vec3 } {
  const n = e.extrusion ?? { x: 0, y: 0, z: 1 };
  const u = e.majorAxis;
  return {
    c: apply(m, e.center.x, e.center.y, e.center.z),
    u: applyDir(m, u.x, u.y, u.z),
    v: applyDir(m, (n.y * u.z - n.z * u.y) * e.ratio, (n.z * u.x - n.x * u.z) * e.ratio, (n.x * u.y - n.y * u.x) * e.ratio),
  };
}

/** 높이가 고르지 않을 수 있는 객체의 조각(Z까지) */
const spatial = (e: Entity, m: Mat): Piece[] =>
  (entityPath(e, true)?.pieces ?? []).map((pc) => {
    if (pc.k === 'nurbs') return { ...pc, n: mapNurbs(pc.n, (q) => apply(m, q.x, q.y, q.z)) };
    if (pc.k !== 'line') return pc;
    const [a, b] = [apply(m, pc.a.x, pc.a.y, pc.za), apply(m, pc.b.x, pc.b.y, pc.zb)];
    return { ...pc, a, b, za: a.z, zb: b.z };
  });

const isSpatial = (e: Entity): boolean => e.type === 'LINE' || e.type === 'SPLINE' || (e.type === 'POLYLINE' && e.kind !== '2d');

/**
 * 변환 m으로 놓은 객체의 평면도 조각. 기운 참조 안에서는 높이가 평면도의 자리를 옮긴다: 높이가 고르지 않은 선 · 스플라인과 기운 원도 그려진 자리에 놓는다
 * (772차 — 전에는 객체의 높이 하나로 옮겨, 그린 곡선과 어긋난 조각은 화면의 꺾은선으로 셈했다)
 */
export function placedPieces(e: Entity, m: Mat): Piece[] {
  const moved = (o: Entity, at: Mat): Piece[] => {
    const path = entityPath(o);
    return path ? path.pieces.map((pc) => affinePiece(pc, planAffine(at, path.z))) : [];
  };
  if (!m[2] && !m[6]) return moved(e, m);
  if (e.type === 'XLINE' || e.type === 'RAY') return entityPath({ ...e, base: apply(m, e.base.x, e.base.y, e.base.z), direction: applyDir(m, e.direction.x, e.direction.y, e.direction.z) })?.pieces ?? [];
  if (e.type === 'ELLIPSE') {
    const [pc] = entityPath(e)?.pieces ?? [];
    return pc?.k === 'ell' ? [{ ...pc, ...axesOf(e, m) }] : [];
  }
  if (isSpatial(e)) return spatial(e, m);
  // 평면에 놓인 객체: 제 평면의 좌표에서 바로
  return moved({ ...e, extrusion: undefined }, withOcs(m, e.extrusion));
}

/** 놓인 평면에서 잰 객체의 형상 */
export interface TrueShape extends Path {
  /** 도면에서 본 조각(pieces와 같은 차례) */
  plan: Piece[];
  /** 넓이를 재는 경로. 넓이가 없는 선이면 null */
  face: Path | null;
  /** 한 평면에 놓이지 않은 곡선이라 face가 도면에서 본 것이다 */
  skew?: boolean;
}

/** 서로 수직이 아닐 수 있는 두 방향을 길이를 지키는 평면 좌표로: u는 가로축 위에 놓인다 */
function basis(u: Vec3, v: Vec3): readonly [Pt, Pt] {
  const l = len3(u);
  if (!(l > 0)) return [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  return [
    { x: l, y: 0 },
    { x: dot3(u, v) / l, y: len3(cross3(u, v)) / l },
  ];
}

const UNIT: Affine = [1, 0, 0, 1, 0, 0];

/** 점들이 놓인 평면: 그 위의 점 o, 단위 법선 n, 평면의 좌표로 옮기는 셈(점 p와 방향 d). 한 직선 위에 있으면 undefined, 한 평면에 놓이지 않았으면 null */
export function planeOf(pts: readonly Vec3[]): { o: Vec3; n: Vec3; p: (q: Vec3) => Vec3; d: (v: Vec3) => Vec3 } | null | undefined {
  const o = pts[0]!;
  const from = (p: Vec3): Vec3 => ({ x: p.x - o.x, y: p.y - o.y, z: p.z - o.z });
  const off = pts.map(from);
  // 가장 먼 점과, 그 방향에서 가장 멀리 벗어난 점이 평면을 정한다
  const u = off.reduce((a, b) => (len3(b) > len3(a) ? b : a));
  const w = off.reduce((a, b) => (len3(cross3(u, b)) > len3(cross3(u, a)) ? b : a));
  const n = cross3(u, w);
  const [size, area] = [len3(u), len3(n)];
  if (!(area > 1e-9 * size * size)) return undefined;
  const near = 1e-6 * size + 1e-15 * (Math.abs(o.x) + Math.abs(o.y) + Math.abs(o.z));
  if (off.some((p) => Math.abs(dot3(p, n)) > near * area)) return null;
  const ax = { x: u.x / size, y: u.y / size, z: u.z / size };
  const unit = { x: n.x / area, y: n.y / area, z: n.z / area };
  const ay = cross3(unit, ax);
  const d = (v: Vec3): Vec3 => ({ x: dot3(v, ax), y: dot3(v, ay), z: 0 });
  return { o, n: unit, p: (q) => d(from(q)), d };
}
/** 모두 같은 높이인지 */
const level = (pts: readonly Vec3[]): boolean => pts.every((p) => p.z === pts[0]!.z);

/** 높이가 고르지 않은 경로를 그것이 놓인 평면으로 눕힌다. 한 평면에 놓이지 않았으면 null */
function laid(path: Path): Path | null {
  const ends = (p: LinePiece): [Vec3, Vec3] => [
    { ...p.a, z: p.za ?? path.z },
    { ...p.b, z: p.zb ?? path.z },
  ];
  const pts = path.pieces.flatMap((p) => (p.k === 'line' ? ends(p) : p.k === 'nurbs' ? p.n.ctrl : []));
  if (level(pts)) return path;
  const on = planeOf(pts);
  // 한 직선 위의 것은 넓이가 없다(도면에서 보아도 0)
  if (!on) return on === undefined ? path : null;
  return {
    ...path,
    z: 0,
    pieces: path.pieces.map((p) => {
      if (p.k === 'nurbs') return { ...p, n: mapNurbs(p.n, on.p) };
      if (p.k !== 'line') return p;
      const [a, b] = ends(p).map(on.p) as [Vec3, Vec3];
      return { ...p, a, b, za: 0, zb: 0 };
    }),
  };
}

/** 넓이가 없는 선 하나 */
const lone = (p: Path): boolean => p.pieces.length === 1 && p.pieces[0]!.k === 'line' && !p.closed;

/** 변환 m으로 놓은 객체의 참 형상. 곡선이 아니거나 끝이 없으면 null */
export function trueShape(e: Entity, m: Mat = identity()): TrueShape | null {
  if (e.type === 'XLINE' || e.type === 'RAY') return null;
  if (isSpatial(e)) {
    const path = entityPath(e, true);
    if (!path?.pieces.length) return null;
    const pieces = spatial(e, m);
    const at = { ...path, pieces, z: apply(m, 0, 0, path.z).z };
    if (lone(at)) return { ...at, plan: pieces, face: null };
    const face = laid(at);
    return { ...at, plan: pieces, face: face ?? at, ...(face ? {} : { skew: true }) };
  }
  if (e.type === 'ELLIPSE') {
    const path = entityPath(e);
    const pc = path?.pieces[0];
    if (!path || pc?.k !== 'ell') return null;
    const at = axesOf(e, m);
    const [u, v] = basis(at.u, at.v);
    const flat = { ...path, pieces: [{ ...pc, c: { x: 0, y: 0 }, u, v }] };
    return { ...flat, plan: [{ ...pc, ...at }], face: flat };
  }
  const path = entityPath({ ...e, extrusion: undefined });
  if (!path?.pieces.length) return null;
  const M = withOcs(m, e.extrusion);
  const [u, v] = basis({ x: M[0]!, y: M[4]!, z: M[8]! }, { x: M[1]!, y: M[5]!, z: M[9]! });
  const A: Affine = [u.x, u.y, v.x, v.y, 0, 0];
  const same = A.every((a, i) => Math.abs(a - UNIT[i]!) < 1e-15);
  const pieces = same ? path.pieces : path.pieces.map((p) => (p.k === 'arc' ? { ...p, ...arcUnder(A, p.c, p.r, p.a0, p.sw) } : affinePiece(p, A)) as Piece);
  const flat = { ...path, pieces };
  const plane = planAffine(M, path.z);
  return { ...flat, plan: path.pieces.map((p) => affinePiece(p, plane)), face: lone(flat) ? null : flat };
}

/** 참 길이(닫힌 것은 둘레) */
export const shapeLength = (s: TrueShape): number => pathLength3(s);
/** 참 넓이(열린 것은 끝과 처음을 곧게 이은 것). 넓이가 없으면 null */
export const shapeArea = (s: TrueShape): number | null => s.face && Math.abs(pathSignedArea(s.face));

type RegionEdges = Pick<AcisEntity, 'wires' | 'acisCurves' | 'acisLoops'>;

/** 영역(REGION)의 모서리를 옮긴다(점과 방향) */
const movedEdges = (e: RegionEdges, p: (q: Vec3) => Vec3, d: (v: Vec3) => Vec3): RegionEdges => ({
  wires: e.wires?.map((l) => l.map(p)),
  acisCurves: e.acisCurves?.map((k): AcisCurve | null => (!k ? k : k.k === 'line' ? { ...k, a: p(k.a), b: p(k.b) } : k.k === 'ell' ? { ...k, c: p(k.c), u: d(k.u), v: d(k.v) } : { ...k, ctrl: k.ctrl.map(p) })),
  acisLoops: e.acisLoops,
});

/** 변환 m으로 놓은 영역(REGION)의 모서리 */
export const placedRegion = (e: AcisEntity, m: Mat): RegionEdges =>
  movedEdges(
    e,
    (p) => apply(m, p.x, p.y, p.z),
    (v) => applyDir(m, v.x, v.y, v.z),
  );

/** 변환 m으로 놓은 영역(REGION)의 모서리를 그것이 놓인 평면에 눕힌 것. 고리의 넓이와 둘레가 참값이 된다 */
export function laidRegion(e: AcisEntity, m: Mat = identity()): RegionEdges {
  const at = placedRegion(e, m);
  const pts = at.wires?.flat() ?? [];
  const on = pts.length && !level(pts) ? planeOf(pts) : null;
  return on ? movedEdges(at, on.p, on.d) : at;
}

/** 평면에 놓인 객체(해치)의 넓이가 변환 m으로 몇 배가 되는지 */
export function planeScale(e: Entity, m: Mat): number {
  const M = withOcs(m, e.extrusion);
  return len3(cross3({ x: M[0]!, y: M[4]!, z: M[8]! }, { x: M[1]!, y: M[5]!, z: M[9]! }));
}
