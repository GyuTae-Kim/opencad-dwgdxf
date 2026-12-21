/**
 * STRETCH: 걸침 다각형 안의 정의점만 옮긴다. 정의점이 모두 안에 있거나 하나씩 찍어 고른 객체(`picked`)는 객체 전체를 옮긴다.
 * - 선·폴리선·스플라인·지시선·여러 줄·면: 안의 끝점·정점(조정점·맞춤점)
 * - 호: 안의 끝점, 현의 높이(sagitta)는 그대로(AutoCAD와 같다)
 * - 원·타원·문자·블록 참조·점·이미지 등: 중심·삽입점이 안에 있으면 이동
 * - 치수: 안의 정의점(측정값을 다시 잰다). 블록 그림은 같은 다각형으로 늘려 근사한다
 *   (정확한 모양은 치수 생성기로 다시 만든다)
 * - 해치: 경계 정점(폴리선 경계·선 모서리)과 씨앗점. 원호 모서리는 원호 객체와 같이 안의 끝점·현의 높이 그대로(596차 — 한 바퀴 원은 중심),
 *   타원 모서리는 중심. 스플라인 모서리는 스플라인 객체와 같이 맞춤점이 들면 조정점을 다시 구하고, 아니면 안의 조정점(597차).
 *   폴리선 경계의 볼록 조각은 폴리선처럼 볼록도 그대로 — 단 두 끝이 경로 출처 원호 객체의 두 끝이면 그 원호처럼 현의 높이 그대로(598차),
 *   경로 전체가 출처 원 객체 한 바퀴(점 찍기 — 반원 볼록 조각 둘)면 그 원처럼 중심이 안에 있을 때만 통째 이동(599차)이고,
 *   잡는 점도 둘레 꼭짓점 대신 그 중심 하나(601차 — 오목한 걸침 폴리곤).
 *   거꾸로 모서리 경로의 원호 모서리가 출처 폴리선 볼록 조각(두 끝·볼록도)이면 그 폴리선처럼 볼록도 그대로(600차)
 */
import type { BlockDef, CadDocument, DimensionEntity, Entity, HatchEntity, MLineEntity, SplineEntity, Vec2, Vec3 } from '../../core/model';
import { tableKey } from '../../core/model';
import { bulgeVertices, lwPoints, lwVertices, packBulge, setLwVertices } from '../../core/lwpoly';
import { polyVertices, setPolyVertices } from '../../core/polyverts';
import { bulgeArc, fitPointsCurve } from '../../geom/curves';
import { type Affine, add, affApply, affInv, affTranslate, ccwSweep, dist, norm, normAngle, pointInPolygon, rot90, sub } from './math';
import { cloneEntity, freshEntity, makeArc } from './path';
import { frameOf, isNaturalExt, ocsToWcs, planProj, wcsToOcs } from './ocs';
import { transformEntity } from './transform';
import { keepIdentity } from './trim';
import { type EditResult, allocBlockName, mergeResults } from './types';
import { dimMeasure, updateDimNumber } from './xannot';
import { dimGeomMeasurement } from './dimmeasure';
import { measureScaleOf } from '../dim/vars';
import { layoutArcText } from '../../text/arctext';
import { hatchEdges, packEdges } from '../../core/hatchedges';
import { meshVertices, packMesh } from '../../core/meshdata';
import { ctrlCount, leaderVertices, pack3, splineCtrl, splineFit } from '../../core/flat3';
import { EMPTY_F64 } from '../../core/f64pool';

/** 걸침 영역: 두 점이면 사각형 */
function polygonOf(crossing: readonly Vec2[]): Vec2[] {
  if (crossing.length === 2) {
    const [a, b] = crossing as [Vec2, Vec2];
    return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
  }
  return [...crossing];
}

function makeInside(poly: Vec2[]): (p: { x: number; y: number }) => boolean {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const tol = 1e-9 * Math.max(1, maxX - minX, maxY - minY, Math.abs(minX), Math.abs(maxY));
  const rect =
    poly.length === 4 &&
    poly.every((p) => (Math.abs(p.x - minX) <= tol || Math.abs(p.x - maxX) <= tol) && (Math.abs(p.y - minY) <= tol || Math.abs(p.y - maxY) <= tol));
  if (rect) return (p) => p.x >= minX - tol && p.x <= maxX + tol && p.y >= minY - tol && p.y <= maxY + tol;
  return (p) => pointInPolygon(p, poly);
}

export interface StretchOptions {
  /** 치수 블록을 다시 만드는 함수(치수 생성기). 없으면 블록 내용을 같은 영역으로 늘여 근사한다 */
  regenDimension?: (d: DimensionEntity, doc: CadDocument) => BlockDef | null;
  /**
   * 하나씩 찍어 고른 객체의 핸들: 걸침 영역과 관계없이 늘이지 않고 통째로 옮긴다(165차 — Autodesk STRETCH 도움말:
   * 창 안에 다 든 객체나 하나씩 고른 객체는 늘이지 않고 옮긴다). 영역이 없어도(찍기만 했을 때) 이 객체들은 옮긴다
   */
  picked?: ReadonlySet<string>;
}

export function stretch(entities: Entity[], crossing: Vec2[], displacement: Vec2, doc: CadDocument, opts: StretchOptions = {}): EditResult {
  const poly = polygonOf(crossing);
  if (poly.length < 3 && !opts.picked?.size) return {};
  const inside = poly.length >= 3 ? makeInside(poly) : null;
  const parts: EditResult[] = [];
  const M = affTranslate(displacement.x, displacement.y);
  for (const e of entities) {
    const r = opts.picked?.has(e.handle) ? transformEntity(e, M, doc) : inside ? stretchOne(e, inside, displacement, M, doc, opts) : null;
    if (r) parts.push(r);
  }
  return mergeResults(parts);
}

/** 정의점(평면도 WCS)들 — 문서를 주면 해치 경로 출처도 본다(601차) */
function keyPoints(e: Entity, doc?: CadDocument): Vec2[] {
  const P = (p: Vec3, ext?: Vec3) => {
    const q = ext && !isNaturalExt(ext) ? ocsToWcs(p, ext) : p;
    return { x: q.x, y: q.y };
  };
  switch (e.type) {
    case 'LINE':
      return [P(e.start), P(e.end)];
    case 'ARC': {
      const pr = planProj(e.extrusion, e.center.z);
      return [e.startAngle, e.endAngle].map((a) => affApply(pr, { x: e.center.x + e.radius * Math.cos(a), y: e.center.y + e.radius * Math.sin(a) }));
    }
    case 'CIRCLE':
      return [affApply(planProj(e.extrusion, e.center.z), e.center)];
    case 'ELLIPSE':
      return [P(e.center)];
    case 'LWPOLYLINE': {
      const pr = planProj(e.extrusion, e.elevation);
      return lwPoints(e).map((v) => affApply(pr, v));
    }
    case 'POLYLINE': {
      const ev = polyVertices(e);
      if (e.kind === '2d') {
        const pr = planProj(e.extrusion, e.elevation);
        return ev.map((v) => affApply(pr, v.location));
      }
      return ev.filter((v) => !v.faceIndices || v.flags & 64).map((v) => P(v.location));
    }
    case 'SPLINE':
      return [...splineCtrl(e), ...splineFit(e)].map((p) => P(p));
    case 'XLINE':
    case 'RAY':
      return [P(e.base)];
    case 'POINT':
      return [P(e.position, e.extrusion)];
    case 'TEXT':
    case 'ATTRIB':
    case 'ATTDEF': {
      const q = (e.halign !== 0 || e.valign !== 0) && e.alignPoint && e.halign !== 3 && e.halign !== 5 ? e.alignPoint : e.insert;
      return [affApply(planProj(e.extrusion, q.z), q)];
    }
    case 'INSERT':
    case 'SHAPE':
      return [affApply(planProj(e.extrusion, e.insert.z), e.insert)];
    case 'MTEXT':
    case 'TOLERANCE':
    case 'ACAD_TABLE':
    case 'IMAGE':
    case 'WIPEOUT':
    case 'PDFUNDERLAY':
    case 'DWFUNDERLAY':
    case 'DGNUNDERLAY':
      return [P(e.insert)];
    case 'OLE2FRAME':
    case 'OLEFRAME':
      return [P(e.upperLeft), P(e.lowerRight)];
    case 'ARCALIGNEDTEXT':
      return layoutArcText(e)?.glyphs.map((g) => ({ x: g.x, y: g.y })) ?? [];
    case 'VIEWPORT':
      return [P(e.center)];
    case 'DIMENSION':
      return dimPoints(e).map((k) => k.p);
    case 'LEADER':
      return leaderVertices(e).map((v) => P(v));
    case 'MULTILEADER': {
      const out: Vec2[] = [P(e.context.contentBase)];
      for (const ld of e.context.leaders) {
        if (ld.lastLeaderPoint) out.push(P(ld.lastLeaderPoint));
        for (const ln of ld.lines) for (const v of ln.vertices) out.push(P(v));
      }
      return out;
    }
    case 'HATCH':
    case 'MPOLYGON':
      return hatchPoints(e, doc);
    case 'SOLID':
    case 'TRACE': {
      const pr = planProj(e.extrusion, e.points[0].z);
      return e.points.map((p) => affApply(pr, p));
    }
    case '3DFACE':
      return e.points.map((p) => P(p));
    case 'MLINE':
      return e.vertices.map((v) => P(v.position));
    case 'MESH':
      return meshVertices(e).map((v) => P(v));
    case 'REGION':
    case '3DSOLID':
    case 'BODY':
      return (e.wires ?? []).flat().map((p) => P(p));
    default:
      return [];
  }
}

function stretchOne(e: Entity, inside: (p: Vec2) => boolean, d: Vec2, M: Affine, doc: CadDocument, opts: StretchOptions = {}): EditResult | null {
  const kp = keyPoints(e, doc);
  if (!kp.length) return null;
  const flags = kp.map(inside);
  if (!flags.some(Boolean)) return null;
  if (flags.every(Boolean)) return transformEntity(e, M, doc);
  const out = partial(e, inside, d, doc, opts);
  if (!out) return null;
  return out;
}

const mv = (p: Vec3, d: Vec2): Vec3 => ({ x: p.x + d.x, y: p.y + d.y, z: p.z });

/** OCS 점을 WCS 이동량만큼(평면 OCS) */
function mvOcs(p: Vec3, d: Vec2, ext: Vec3 | undefined): Vec3 {
  if (!ext || isNaturalExt(ext)) return mv(p, d);
  const f = frameOf(ext);
  const dw = { x: d.x, y: d.y, z: 0 };
  return { x: p.x + dw.x * f.ax.x + dw.y * f.ax.y, y: p.y + dw.x * f.ay.x + dw.y * f.ay.y, z: p.z };
}

function partial(e: Entity, inside: (p: Vec2) => boolean, d: Vec2, doc: CadDocument, opts: StretchOptions): EditResult | null {
  const In = (p: { x: number; y: number }) => inside({ x: p.x, y: p.y });
  switch (e.type) {
    case 'LINE': {
      const r = cloneEntity(e);
      if (In(e.start)) r.start = mv(e.start, d);
      if (In(e.end)) r.end = mv(e.end, d);
      return { replace: [r] };
    }
    case 'ARC': {
      const pr = planProj(e.extrusion, e.center.z);
      const sw = ccwSweep(e.startAngle, e.endAngle);
      const s0 = affApply(pr, { x: e.center.x + e.radius * Math.cos(e.startAngle), y: e.center.y + e.radius * Math.sin(e.startAngle) });
      const s1 = affApply(pr, { x: e.center.x + e.radius * Math.cos(e.endAngle), y: e.center.y + e.radius * Math.sin(e.endAngle) });
      // 평면도에서의 방향(−Z면 시계)
      const mirrored = pr[0] * pr[3] - pr[1] * pr[2] < 0;
      const b0 = Math.tan(sw / 4) * (mirrored ? -1 : 1);
      const c0 = dist(s0, s1);
      const n0 = inside(s0) ? add(s0, d) : s0;
      const n1 = inside(s1) ? add(s1, d) : s1;
      const c1 = dist(n0, n1);
      if (!(c1 > 1e-12 * Math.max(1, e.radius))) return null;
      // 현의 높이 h = b·c/2를 지킨다: b' = b·c/c'
      const sag = (b0 * c0) / 2;
      const b1 = (2 * sag) / c1;
      const arc = bulgeArc(n0.x, n0.y, n1.x, n1.y, b1);
      if (!arc) return null;
      const out = makeArc(e, { k: 'arc', c: { x: arc.cx, y: arc.cy }, r: arc.r, a0: arc.a0, sw: arc.sweep }, affApply3z(pr, e.center.z, e.extrusion));
      return { replace: [keepIdentity(e, out)] };
    }
    case 'LWPOLYLINE': {
      const pr = planProj(e.extrusion, e.elevation);
      const inv = affInv(pr)!;
      const r = cloneEntity(e);
      setLwVertices(
        r,
        lwVertices(e).map((v) => {
          const w = affApply(pr, v);
          if (!inside(w)) return v;
          const q = affApply(inv, add(w, d));
          return { ...v, x: q.x, y: q.y };
        }),
      );
      return { replace: [r] };
    }
    case 'POLYLINE': {
      const r = cloneEntity(e);
      if (e.kind === '2d') {
        const pr = planProj(e.extrusion, e.elevation);
        const inv = affInv(pr)!;
        setPolyVertices(
          r,
          polyVertices(e).map((v) => {
            const w = affApply(pr, v.location);
            if (!inside(w)) return { ...v, location: { ...v.location } };
            const q = affApply(inv, add(w, d));
            return { ...v, location: { x: q.x, y: q.y, z: v.location.z } };
          }),
        );
      } else setPolyVertices(r, polyVertices(e).map((v) => ((!v.faceIndices || v.flags & 64) && In(v.location) ? { ...v, location: mv(v.location, d) } : { ...v, location: { ...v.location } })));
      return { replace: [r] };
    }
    case 'SPLINE':
      return { replace: [stretchSpline(e, In, d)] };
    case 'DIMENSION':
      return stretchDimension(e, inside, d, doc, opts);
    case 'LEADER': {
      const r = cloneEntity(e);
      r.verts = pack3(leaderVertices(e).map((v) => (In(v) ? mv(v, d) : { ...v })));
      return { replace: [r] };
    }
    case 'MULTILEADER': {
      const r = cloneEntity(e);
      const c = r.context;
      const contentIn = In(e.context.contentBase);
      if (contentIn) {
        c.contentBase = mv(c.contentBase, d);
        c.basePoint = mv(c.basePoint, d);
        if (c.text) c.text.location = mv(c.text.location, d);
        if (c.block) c.block.location = mv(c.block.location, d);
      }
      for (const ld of c.leaders) {
        if (ld.lastLeaderPoint && In(ld.lastLeaderPoint)) ld.lastLeaderPoint = mv(ld.lastLeaderPoint, d);
        for (const ln of ld.lines) ln.vertices = ln.vertices.map((v) => (In(v) ? mv(v, d) : v));
      }
      return { replace: [r] };
    }
    case 'HATCH':
    case 'MPOLYGON':
      return { replace: [stretchHatch(e, inside, d, doc)] };
    case 'SOLID':
    case 'TRACE': {
      const pr = planProj(e.extrusion, e.points[0].z);
      const r = cloneEntity(e);
      r.points = e.points.map((p) => (inside(affApply(pr, p)) ? mvOcs(p, d, e.extrusion) : { ...p })) as typeof r.points;
      return { replace: [r] };
    }
    case '3DFACE': {
      const r = cloneEntity(e);
      r.points = e.points.map((p) => (In(p) ? mv(p, d) : { ...p })) as typeof r.points;
      return { replace: [r] };
    }
    case 'MLINE':
      return { replace: [stretchMLine(e, In, d)] };
    case 'MESH': {
      const r = cloneEntity(e);
      r.verts = packMesh(
        meshVertices(e).map((v) => (In(v) ? mv(v, d) : { ...v })),
        [],
        [],
      ).verts;
      return { replace: [r] };
    }
    case 'OLE2FRAME':
    case 'OLEFRAME': {
      const r = cloneEntity(e);
      if (In(e.upperLeft)) r.upperLeft = mv(e.upperLeft, d);
      if (In(e.lowerRight)) r.lowerRight = mv(e.lowerRight, d);
      return { replace: [r] };
    }
    case 'REGION':
    case '3DSOLID':
    case 'BODY': {
      // ACIS 형상(원본 태그·DWG 본문·SAT)은 일부만 늘일 수 없다 — 모서리 선만 바꾸면 저장한 형상과 달라진다(옮기기와 같다)
      if ((e.raw && e.raw.length) || e.dwgRaw || e.sat) return null;
      const r = cloneEntity(e);
      if (e.wires) r.wires = e.wires.map((w) => w.map((p) => (In(p) ? mv(p, d) : { ...p })));
      delete r.acisCurves;
      delete r.acisLoops;
      return { replace: [r] };
    }
    default:
      return null;
  }
}

function affApply3z(_pr: Affine, z: number, ext: Vec3 | undefined): number {
  if (!ext || isNaturalExt(ext)) return z;
  return frameOf(ext).n.z * z;
}

function stretchSpline(e: SplineEntity, In: (p: Vec3) => boolean, d: Vec2): SplineEntity {
  const r = cloneEntity(e);
  const fit = splineFit(e);
  const fitMoved = fit.some(In);
  r.fitVerts = pack3(fit.map((p) => (In(p) ? mv(p, d) : p)));
  if (fitMoved && fit.length >= 2) {
    // 맞춤점을 옮겼으면 조정점을 맞춤점에서 다시 구한다(그리는 쪽과 같은 보간)
    if (ctrlCount(e) >= 2) {
      const s = fitPointsCurve(r);
      r.degree = s.degree;
      r.knots = s.knots;
      r.controlVerts = pack3(s.ctrl);
      r.weights = undefined;
    }
    return r;
  }
  const ctrl = splineCtrl(e);
  r.controlVerts = pack3(ctrl.map((p) => (In(p) ? mv(p, d) : p)));
  if (ctrl.some(In)) {
    // 조정점을 옮기면 맞춤 데이터는 더 이상 맞지 않는다
    r.fitVerts = EMPTY_F64;
    r.startTangent = undefined;
    r.endTangent = undefined;
  }
  return r;
}

function stretchMLine(e: MLineEntity, In: (p: Vec3) => boolean, d: Vec2): MLineEntity {
  const r = cloneEntity(e);
  r.vertices = e.vertices.map((v) => ({ ...v, position: In(v.position) ? mv(v.position, d) : { ...v.position } }));
  if (r.vertices.length) r.startPoint = { ...r.vertices[0]!.position };
  recomputeMLine(r);
  return r;
}

/** 정점 위치에서 방향·마이터를 다시 구한다(요소 간격은 그대로) */
export function recomputeMLine(r: MLineEntity): void {
  const n = r.vertices.length;
  const closed = (r.flags & 2) !== 0;
  const dirs: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = r.vertices[i]!.position;
    const b = r.vertices[closed ? (i + 1) % n : Math.min(i + 1, n - 1)]!.position;
    let dv = norm({ x: b.x - a.x, y: b.y - a.y });
    if (i === n - 1 && !closed) dv = dirs[i - 1] ?? dv;
    dirs.push(dv);
  }
  for (let i = 0; i < n; i++) {
    const v = r.vertices[i]!;
    const dIn = i > 0 ? dirs[i - 1]! : closed ? dirs[n - 1]! : dirs[0]!;
    const dOut = dirs[i]!;
    const nIn = rot90(dIn);
    const nOut = rot90(dOut);
    let m = norm(add(nIn, nOut));
    if (!(Math.hypot(m.x, m.y) > 0)) m = nOut;
    // 마이터 길이 보정: 요소 간격은 법선 거리이므로 마이터 방향 길이 = 간격 / cos
    const cosA = m.x * nOut.x + m.y * nOut.y;
    const k = Math.abs(cosA) > 1e-9 ? 1 / cosA : 1;
    const old = Math.hypot(v.miter.x, v.miter.y) > 0 ? v.miter : { x: m.x, y: m.y, z: 0 };
    const oldN = rot90({ x: v.direction.x, y: v.direction.y });
    const oldCos = old.x * oldN.x + old.y * oldN.y;
    const oldK = Math.abs(oldCos) > 1e-9 ? 1 / oldCos : 1;
    v.direction = { x: dOut.x, y: dOut.y, z: 0 };
    v.miter = { x: m.x, y: m.y, z: 0 };
    v.elements = v.elements.map((el) => ({ params: el.params.map((p, j) => (j === 0 ? (p / oldK) * k : p)), fillParams: [...el.fillParams] }));
  }
}

// ---------------------------------------------------------------------------
// 치수
// ---------------------------------------------------------------------------

type DimKey = 'defPoint' | 'defPoint2' | 'defPoint3' | 'defPoint4' | 'defPoint5' | 'textMid';

/** 치수의 정의점(평면도 WCS) */
export function dimPoints(e: DimensionEntity): { key: DimKey; p: Vec2 }[] {
  const ocs = (p: Vec3) => {
    const q = ocsToWcs(p, e.extrusion);
    return { x: q.x, y: q.y };
  };
  const w = (p: Vec3) => ({ x: p.x, y: p.y });
  const k = e.dimType & 7;
  const out: { key: DimKey; p: Vec2 }[] = [{ key: 'textMid', p: ocs(e.textMid) }];
  if (e.subtype === 'ARC_DIMENSION') out.push({ key: 'defPoint', p: w(e.defPoint) }, { key: 'defPoint2', p: w(e.defPoint2) }, { key: 'defPoint3', p: w(e.defPoint3) }, { key: 'defPoint4', p: w(e.defPoint4) });
  else if (k === 0 || k === 1) out.push({ key: 'defPoint2', p: w(e.defPoint2) }, { key: 'defPoint3', p: w(e.defPoint3) }, { key: 'defPoint', p: w(e.defPoint) });
  else if (k === 3 || k === 4) out.push({ key: 'defPoint', p: w(e.defPoint) }, { key: 'defPoint4', p: w(e.defPoint4) });
  else if (k === 2) out.push({ key: 'defPoint2', p: w(e.defPoint2) }, { key: 'defPoint3', p: w(e.defPoint3) }, { key: 'defPoint4', p: w(e.defPoint4) }, { key: 'defPoint', p: w(e.defPoint) }, { key: 'defPoint5', p: ocs(e.defPoint5) });
  else if (k === 5) out.push({ key: 'defPoint2', p: w(e.defPoint2) }, { key: 'defPoint3', p: w(e.defPoint3) }, { key: 'defPoint4', p: w(e.defPoint4) }, { key: 'defPoint', p: w(e.defPoint) });
  else if (k === 6) out.push({ key: 'defPoint', p: w(e.defPoint) }, { key: 'defPoint2', p: w(e.defPoint2) }, { key: 'defPoint3', p: w(e.defPoint3) });
  return out;
}

/**
 * 치수 정의점 하나를 옮긴 새 치수(측정값을 다시 잰다). doc을 주면 길이 측정값에 DIMLFAC 몫을 곱한다
 * (AutoCAD 42 — 145차, edit/dim/vars.ts measureScaleOf. 치수 스타일·재지정·공간으로 정해지므로 doc이 없으면 곱하지 않는다)
 */
export function moveDimPoint(e: DimensionEntity, key: DimKey, d: Vec2, doc?: CadDocument): DimensionEntity {
  const r = cloneEntity(e);
  if (key === 'textMid' || key === 'defPoint5') {
    const p = e[key];
    const w = ocsToWcs(p, e.extrusion);
    const q = wcsToOcs({ x: w.x + d.x, y: w.y + d.y, z: w.z }, e.extrusion);
    r[key] = { x: q.x, y: q.y, z: p.z };
    if (key === 'textMid') r.dimType = e.dimType | 128;
  } else r[key] = mv(e[key], d);
  const k = e.dimType & 7;
  if (Number.isFinite(e.measurement)) {
    const lf = doc ? measureScaleOf(doc, r) : 1;
    if (e.subtype === 'ARC_DIMENSION' || k === 0 || k === 1 || k === 3 || k === 4) r.measurement = dimMeasure(r) * lf;
    else if (k === 2 || k === 5) {
      // AutoCAD 저장 값과 같은 셈(dimmeasure.ts — 두 선은 교점에서 호 자리가 든 부채꼴, 세 점은 호 자리 쪽, 137차).
      // 잴 수 없으면(평행한 두 선) 전처럼 두 방향 사이 작은 쪽 각
      const m = dimGeomMeasurement(r);
      r.measurement = Number.isFinite(m) ? m : angularMeasure(r);
    }
    else if (k === 6) {
      const dx = r.defPoint2.x - r.defPoint.x;
      const dy = r.defPoint2.y - r.defPoint.y;
      // 51(수평 방향)이 있으면 그 반대 각도가 재는 UCS X축(치수 블록 ordinate.ts와 같다 — 26차)
      const a = -(e.horizontalDirection || 0);
      r.measurement = (!a ? Math.abs(e.dimType & 64 ? dx : dy) : Math.abs(e.dimType & 64 ? dx * Math.cos(a) + dy * Math.sin(a) : -dx * Math.sin(a) + dy * Math.cos(a))) * lf;
    }
  }
  if (e.subtype === 'ARC_DIMENSION' && e.arc) {
    // 호 정의(중심·끝) 갱신
    r.arc = { ...e.arc, center: { ...r.defPoint4 }, start: { ...r.defPoint2 }, end: { ...r.defPoint3 } };
  }
  return r;
}

function angularMeasure(d: DimensionEntity): number {
  if ((d.dimType & 7) === 5) {
    const c = d.defPoint4;
    const a1 = Math.atan2(d.defPoint2.y - c.y, d.defPoint2.x - c.x);
    const a2 = Math.atan2(d.defPoint3.y - c.y, d.defPoint3.x - c.x);
    let s = normAngle(a2 - a1);
    if (s > Math.PI) s = 2 * Math.PI - s;
    return s;
  }
  // 두 선 각도: (13→14)와 (15→10)
  const u = sub(d.defPoint3, d.defPoint2);
  const v = sub(d.defPoint, d.defPoint4);
  let s = Math.abs(normAngle(Math.atan2(v.y, v.x) - Math.atan2(u.y, u.x)));
  if (s > Math.PI) s = 2 * Math.PI - s;
  return s;
}

function stretchDimension(e: DimensionEntity, inside: (p: Vec2) => boolean, d: Vec2, doc: CadDocument, opts: StretchOptions): EditResult | null {
  let r = e;
  let moved = false;
  for (const k of dimPoints(e))
    if (inside(k.p)) {
      r = moveDimPoint(r, k.key, d, doc);
      moved = true;
    }
  if (!moved) return null;
  if (!(e.dimType & 128)) r.dimType = r.dimType & ~128;
  if (inside(dimPoints(e)[0]!.p)) r.dimType |= 128;
  if (opts.regenDimension) {
    const nb = opts.regenDimension(r, doc);
    if (nb) {
      r.block = nb.name;
      return { replace: [r], blocks: [nb] };
    }
  }
  const b = e.block ? doc.blocks.get(tableKey(e.block)) : undefined;
  if (!b || !b.entities.length || !isNaturalExt(e.extrusion) || (e.insertPoint && (e.insertPoint.x || e.insertPoint.y))) return { replace: [r] };
  // 블록 그림 근사: 같은 영역으로 늘인다
  const ents: Entity[] = [];
  for (const c of b.entities) {
    const one = stretchOne(c, inside, d, affTranslate(d.x, d.y), doc);
    const got = one ? [...(one.replace ?? []), ...(one.add ?? [])] : [cloneEntity(c)];
    for (const x of got) ents.push(freshEntity(x));
  }
  updateDimNumber(doc, e, r, ents);
  const name = allocBlockName(doc, '*D');
  const nb = { ...b, name, handle: '', recordHandle: '', endHandle: undefined, entities: ents, flags: b.flags | 1 };
  r.block = name;
  return { replace: [r], blocks: [nb] };
}

// ---------------------------------------------------------------------------
// 해치
// ---------------------------------------------------------------------------

type ArcEdge = Extract<ReturnType<typeof hatchEdges>[number], { type: 'arc' }>;

/**
 * 해치 원호 모서리(한 바퀴가 아닌 것)의 두 끝(해치 OCS). 모서리 각은 시작에서 끝까지 반시계로 곡선을 정한다
 * (bpoly.ts hatchEdgePiece·xhatch.ts와 같은 꼴 — ccw는 나아가는 방향만). 한 바퀴 원이면 null
 */
function arcEdgeEnds(ed: ArcEdge): [Vec2, Vec2] | null {
  if (ccwSweep(ed.startAngle, ed.endAngle) >= Math.PI * 2 - 1e-9) return null;
  const at = (a: number): Vec2 => ({ x: ed.center.x + ed.radius * Math.cos(a), y: ed.center.y + ed.radius * Math.sin(a) });
  return [at(ed.startAngle), at(ed.endAngle)];
}

/**
 * 해치 원호 모서리 늘이기 — 원호 객체(ARC 갈래)와 같은 규칙: 영역 안의 끝점을 옮기고 현의 높이(sagitta)를 지킨다(596차 —
 * 전에는 중심이 안일 때만 통째로 옮겨, 끝점만 든 창에서 경계 원호 객체는 바뀌고 해치 채움은 경계에서 떨어졌다).
 * 한 바퀴 원은 원 객체처럼 중심. mvp는 해치 OCS 점을 평면도에서 판정해 옮긴다(해치 평면 안에서 셈 — ±Z면 원호 객체와 같은 값).
 * keepBulge면 폴리선 볼록 조각처럼 볼록도 그대로(600차 — 출처 폴리선 볼록 조각에서 온 모서리; 603차 — 해치 꼭짓점 그립의 앞 원호 끝, grips.ts hatchGrip)
 */
export function stretchArcEdge(ed: ArcEdge, mvp: (q: Vec2) => Vec2, keepBulge = false): ArcEdge {
  const ends = arcEdgeEnds(ed);
  if (!ends) return { ...ed, center: mvp(ed.center) };
  const [s0, s1] = ends;
  const n0 = mvp(s0);
  const n1 = mvp(s1);
  const keep = { ...ed, center: { ...ed.center } };
  if (n0.x === s0.x && n0.y === s0.y && n1.x === s1.x && n1.y === s1.y) return keep;
  const c1 = dist(n0, n1);
  if (!(c1 > 1e-12 * Math.max(1, ed.radius))) return keep;
  // h = b·c/2를 지킨다: b' = b·c/c'(모서리는 시작에서 끝까지 반시계라 b > 0) — 폴리선 출처면 b' = b
  const b0 = Math.tan(ccwSweep(ed.startAngle, ed.endAngle) / 4);
  const b1 = keepBulge ? b0 : (b0 * dist(s0, s1)) / c1;
  const arc = bulgeArc(n0.x, n0.y, n1.x, n1.y, b1);
  if (!arc) return keep;
  const lo = arc.sweep >= 0 ? arc.a0 : arc.a0 + arc.sweep;
  return { ...ed, center: { x: arc.cx, y: arc.cy }, radius: arc.r, startAngle: normAngle(lo), endAngle: normAngle(lo + Math.abs(arc.sweep)) };
}

type SplineEdge = Extract<ReturnType<typeof hatchEdges>[number], { type: 'spline' }>;

/**
 * 해치 스플라인 모서리 늘이기 — 스플라인 객체(stretchSpline)와 같은 규칙(597차): 맞춤점이 하나라도 영역 안이면 맞춤점을 옮기고,
 * 조정점이 둘 이상이면 조정점·매듭·차수를 맞춤점에서 다시 구한다(그리기는 조정점이 둘 이상이면 조정점으로 그린다). 맞춤점이 안 들면
 * 안의 조정점을 옮기고 맞춤 자료를 버린다. 전에는 조정점·맞춤점을 저마다 옮겨, 맞춤점 스플라인 경계 객체는 옮긴 맞춤점을 지나게
 * 다시 지어지고 해치 채움은 옛 조정점 곡선에 남았다. 닫힘(70 비트 1)은 조각의 주기 표시로, 매듭 매개변수는 기본(현 길이 — 조각에 그 비트가 없다).
 * 700차: 비연관 해치 꼭짓점 그립(grips.ts hatchGrip)이 스플라인 모서리 끝점만 옮길 때도 이 셈(같은 셈 한 곳)
 */
export function stretchSplineEdge(ed: SplineEdge, mvp: (q: Vec2) => Vec2): SplineEdge {
  const moved = (a: readonly Vec2[], b: readonly Vec2[]) => a.some((q, i) => q.x !== b[i]!.x || q.y !== b[i]!.y);
  const fit = ed.fitPoints ?? [];
  const fit1 = fit.map(mvp);
  if (fit.length >= 2 && moved(fit, fit1)) {
    if (ed.controlPoints.length < 2) return { ...ed, fitPoints: fit1 };
    const s = fitPointsCurve({
      fitVerts: pack3(fit1.map((q) => ({ x: q.x, y: q.y, z: 0 }))),
      flags: ed.periodic ? 1 : 0,
      startTangent: ed.startTangent && { x: ed.startTangent.x, y: ed.startTangent.y, z: 0 },
      endTangent: ed.endTangent && { x: ed.endTangent.x, y: ed.endTangent.y, z: 0 },
    });
    return { ...ed, degree: s.degree, knots: s.knots, controlPoints: s.ctrl.map((q) => ({ x: q.x, y: q.y })), rational: false, weights: undefined, fitPoints: fit1 };
  }
  const ctrl1 = ed.controlPoints.map(mvp);
  if (!moved(ed.controlPoints, ctrl1)) return { ...ed, controlPoints: ctrl1, fitPoints: ed.fitPoints && fit1 };
  // 조정점을 옮기면 맞춤 자료는 더 이상 맞지 않는다(stretchSpline과 같음)
  return { ...ed, controlPoints: ctrl1, fitPoints: undefined, startTangent: undefined, endTangent: undefined };
}

function hatchPoints(e: HatchEntity, doc?: CadDocument): Vec2[] {
  const pr = planProj(e.extrusion, e.elevation);
  const out: Vec2[] = [];
  for (const p of e.paths) {
    if (p.polyline) {
      const vs = bulgeVertices(p.polyline.verts);
      // 출처 원 객체 한 바퀴에서 온 경로는 그 원처럼 중심 하나(601차 — 전에는 둘레 꼭짓점 둘이라, 꼭짓점 둘은 담고 중심은 안 담은
      // 오목한 걸침 폴리곤에서 원은 그대로인데 해치는 통째 옮았다)
      const cc = doc ? sourceCircleCenter(p.sources, doc, pr, p.polyline.closed, vs) : null;
      if (cc) out.push(cc);
      else for (const v of vs) out.push(affApply(pr, v));
    }
    for (const ed of hatchEdges(p)) {
      if (ed.type === 'line') out.push(affApply(pr, ed.start), affApply(pr, ed.end));
      else if (ed.type === 'arc') {
        // 원호 객체처럼 두 끝(596차), 한 바퀴 원은 중심
        const ends = arcEdgeEnds(ed);
        if (ends) out.push(affApply(pr, ends[0]), affApply(pr, ends[1]));
        else out.push(affApply(pr, ed.center));
      } else if (ed.type === 'ellipse') out.push(affApply(pr, ed.center));
      // 스플라인 객체처럼 조정점 + 맞춤점(597차 — 전에는 맞춤점이 있으면 맞춤점만이라 조정점만 든 창에서 해치가 그대로였다)
      else for (const q of [...ed.controlPoints, ...(ed.fitPoints ?? [])]) out.push(affApply(pr, q));
    }
  }
  return out;
}

/**
 * 경로 출처 가운데 원호(ARC) 객체의 두 끝(평면도)과 맞춤 허용치(598차). 점 찍어 지은 해치는 선·원호 경계를 폴리선 경로로
 * 짓는다(edit/hatch/boundary.ts loopToPath) — 그 볼록 조각은 원호 객체에서 왔으므로 늘이기도 원호 객체 규칙을 따른다
 */
function sourceArcEnds(sources: readonly string[] | undefined, doc: CadDocument): [Vec2, Vec2, number][] {
  const out: [Vec2, Vec2, number][] = [];
  for (const h of sources ?? []) {
    const s = doc.entityIndex.get(h);
    if (s?.type !== 'ARC') continue;
    const [a, b] = keyPoints(s);
    if (a && b) out.push([a, b, 1e-6 * Math.max(1, s.radius)]);
  }
  return out;
}

/**
 * 경로 출처 가운데 폴리선(LWPOLYLINE·2D POLYLINE) 볼록 조각의 두 끝(평면도)·|볼록도|·맞춤 허용치(600차). 점 찍어 지은 해치는
 * 고리에 스플라인·타원이 있으면 모서리 경로로 짓고 폴리선 볼록 조각을 원호 모서리로 넣는다(edit/hatch/curves.ts bulgeVerts와 같은
 * 꼭짓점 — 2D는 flags 16 뺌, 맞춤 곡선(flags 4)은 볼록도 0) — 그 모서리는 폴리선에서 왔으므로 늘이기도 폴리선 규칙(볼록도 그대로)
 */
function sourcePolyArcs(sources: readonly string[] | undefined, doc: CadDocument): [Vec2, Vec2, number, number][] {
  const out: [Vec2, Vec2, number, number][] = [];
  for (const h of sources ?? []) {
    const s = doc.entityIndex.get(h);
    let vs: { x: number; y: number; bulge: number }[];
    let closed: boolean;
    if (s?.type === 'LWPOLYLINE') {
      vs = lwVertices(s);
      closed = s.closed;
    } else if (s?.type === 'POLYLINE' && s.kind === '2d' && !(s.flags & 4)) {
      vs = polyVertices(s)
        .filter((v) => !(v.flags & 16))
        .map((v) => ({ x: v.location.x, y: v.location.y, bulge: v.bulge }));
      closed = !!(s.flags & 1);
    } else continue;
    const pr = planProj(s.extrusion, s.elevation);
    const n = vs.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = vs[i]!;
      if (!(Math.abs(a.bulge) > 1e-12)) continue;
      const p = affApply(pr, a);
      const q = affApply(pr, vs[(i + 1) % n]!);
      out.push([p, q, Math.abs(a.bulge), 1e-6 * Math.max(1, dist(p, q))]);
    }
  }
  return out;
}

/**
 * 경로가 출처 원(CIRCLE) 객체 한 바퀴면 그 원 중심(평면도), 아니면 null(599차). 점 찍어 지은 해치는 원 한 바퀴를 반원 볼록
 * 조각 둘의 폴리선 경로로 짓는다(edit/hatch/boundary.ts loopToPath) — 꼭짓점이 둘레 위라 중심으로만 옮기는 원 객체와 규칙이 갈렸다.
 * 닫힌 경로의 모든 조각이 볼록 조각이고 꼭짓점·조각 가운데 점이 모두 그 원 위일 때만(원과 현·두 원 렌즈 꼴은 가운데 점으로 뺀다)
 */
function sourceCircleCenter(
  sources: readonly string[] | undefined,
  doc: CadDocument,
  pr: Affine,
  closed: boolean,
  vs: readonly { x: number; y: number; bulge: number }[],
): Vec2 | null {
  if (!closed || vs.length < 2 || vs.some((v) => !(Math.abs(v.bulge) > 1e-12))) return null;
  // 조각 가운데 점 = 현 가운데 + 볼록도/2 × (현을 오른쪽으로 돌린 것) — 평면도 변환은 아핀이라 OCS에서 구해 옮긴다
  const pts: Vec2[] = [];
  vs.forEach((a, i) => {
    const b = vs[(i + 1) % vs.length]!;
    pts.push(affApply(pr, a), affApply(pr, { x: (a.x + b.x) / 2 + (a.bulge / 2) * (b.y - a.y), y: (a.y + b.y) / 2 - (a.bulge / 2) * (b.x - a.x) }));
  });
  for (const h of sources ?? []) {
    const s = doc.entityIndex.get(h);
    if (s?.type !== 'CIRCLE') continue;
    const c = keyPoints(s)[0];
    const tol = 1e-6 * Math.max(1, s.radius);
    if (c && pts.every((q) => Math.abs(dist(q, c) - s.radius) <= tol)) return c;
  }
  return null;
}

function stretchHatch(e: HatchEntity, inside: (p: Vec2) => boolean, d: Vec2, doc: CadDocument): HatchEntity {
  const pr = planProj(e.extrusion, e.elevation);
  const inv = affInv(pr)!;
  const r = cloneEntity(e);
  const mvp = (q: Vec2): Vec2 => {
    const w = affApply(pr, q);
    return inside(w) ? affApply(inv, add(w, d)) : { ...q };
  };
  for (const p of r.paths) {
    if (p.polyline) {
      const vs = bulgeVertices(p.polyline.verts);
      // 원 객체 한 바퀴에서 온 경로는 그 원처럼(CIRCLE 갈래): 중심이 영역 안일 때만 통째 옮기고 아니면 그대로, 볼록도 그대로
      // (599차 — 전에는 창 안 꼭짓점만 옮겨, 둘레 꼭짓점만 담은 창에서 원은 그대로인데 해치 반원 하나가 끌려 원 밖으로 나왔다)
      const cc = sourceCircleCenter(p.sources, doc, pr, p.polyline.closed, vs);
      const ccIn = cc !== null && inside(cc);
      const move = cc ? (q: Vec2): Vec2 => (ccIn ? affApply(inv, add(affApply(pr, q), d)) : { ...q }) : mvp;
      const out = vs.map((v) => ({ ...v, ...move(v) }));
      // 원호 객체에서 온 볼록 조각은 그 원호처럼(ARC 갈래): 한 끝만 영역 안이면 현의 높이 h = b·c/2를 지킨다 — b' = b·c/c'
      // (598차 — 전에는 폴리선처럼 볼록도 그대로라, 모깎기 모서리 경계를 한쪽만 늘이면 해치 모서리 호가 경계 원호와 갈렸다)
      const arcs = sourceArcEnds(p.sources, doc);
      const n = vs.length;
      if (arcs.length && !cc)
        for (let i = 0; i < (p.polyline.closed ? n : n - 1); i++) {
          const j = (i + 1) % n;
          if (!(Math.abs(vs[i]!.bulge) > 1e-12)) continue;
          const a = affApply(pr, vs[i]!);
          const b = affApply(pr, vs[j]!);
          if (inside(a) === inside(b)) continue;
          if (!arcs.some(([s, t, tol]) => (dist(a, s) <= tol && dist(b, t) <= tol) || (dist(a, t) <= tol && dist(b, s) <= tol))) continue;
          const c1 = dist(affApply(pr, out[i]!), affApply(pr, out[j]!));
          if (c1 > 1e-12 * Math.max(1, dist(a, b))) out[i]!.bulge = (vs[i]!.bulge * dist(a, b)) / c1;
        }
      p.polyline.verts = packBulge(out);
    }
    if (p.edgeData) {
      // 출처 폴리선 볼록 조각에서 온 원호 모서리(두 끝·|볼록도|가 맞고 출처 원호 객체의 두 끝과는 안 맞음)는 그 폴리선처럼 볼록도 그대로
      // (600차 — 전에는 596차 원호 규칙(현의 높이)이라, 볼록 조각 한 끝만 담은 창에서 경계 폴리선 호와 해치 호가 갈렸다)
      const polys = sourcePolyArcs(p.sources, doc);
      const arcs = polys.length ? sourceArcEnds(p.sources, doc) : [];
      const fromPoly = (ed: ArcEdge): boolean => {
        const ends = polys.length ? arcEdgeEnds(ed) : null;
        if (!ends) return false;
        const a = affApply(pr, ends[0]);
        const b = affApply(pr, ends[1]);
        const same = (s: Vec2, t: Vec2, tol: number) => (dist(a, s) <= tol && dist(b, t) <= tol) || (dist(a, t) <= tol && dist(b, s) <= tol);
        const bulge = Math.tan(ccwSweep(ed.startAngle, ed.endAngle) / 4);
        return polys.some(([s, t, bb, tol]) => same(s, t, tol) && Math.abs(bb - bulge) <= 1e-6 * Math.max(1, bb)) && !arcs.some(([s, t, tol]) => same(s, t, tol));
      };
      p.edgeData = packEdges(
        hatchEdges(p).map((ed) => {
          if (ed.type === 'line') return { ...ed, start: mvp(ed.start), end: mvp(ed.end) };
          if (ed.type === 'arc') return stretchArcEdge(ed, mvp, fromPoly(ed));
          if (ed.type === 'ellipse') return { ...ed, center: mvp(ed.center) };
          return stretchSplineEdge(ed, mvp);
        }),
      );
    }
    p.sources = undefined;
  }
  r.associative = false;
  r.seedPoints = e.seedPoints.map(mvp);
  return r;
}

