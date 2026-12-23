/**
 * 객체의 정의 스냅점: 끝점 · 중간점 · 중심 · 사분점 · 노드 · 삽입점. 블록 참조(INSERT)는 안쪽 객체로 내려가야 해 snap.ts entitySnaps가 다룬다.
 * 블록의 상자 나무(snap-block.ts)도 여기서 점이 놓이는 범위를 얻는다: 점을 내는 종류를 더하면 나무에도 저절로 든다
 */
import type { Entity, Vec3 } from '../core/model';
import { ctrlCount, fitCount, leaderVertices, splineCtrl, splineFit } from '../core/flat3';
import { lwVertices } from '../core/lwpoly';
import { polyVertices } from '../core/polyverts';
import { bulgeArc, ccwSweep, nurbsPoints, sharedFitCurve } from '../geom/curves';
import { type Mat, apply, applyDir, withOcs } from '../geom/matrix';
import type { RawSnap, SnapPoint } from './snap';

/**
 * 가운데에서 켤레 반지름 u · v를 지닌 타원의 사분점이 놓이는 첫 매개변수. 제 축이 그대로 축이면(3D에서 여전히 원이거나, 축을 따라서만 늘임) 0,
 * 돌아간 블록을 다르게 늘여 축이 옮겨졌으면 보이는 타원의 긴 축이나 짧은 축(772차 — 그 참조를 분해한 타원의 사분점과 같다)
 */
function axisTurn(m: Mat, u: Vec3, v: Vec3): number {
  const [a, b] = [applyDir(m, u.x, u.y, u.z), applyDir(m, v.x, v.y, v.z)];
  const [aa, bb, ab] = [a.x * a.x + a.y * a.y + a.z * a.z, b.x * b.x + b.y * b.y + b.z * b.z, a.x * b.x + a.y * b.y + a.z * b.z];
  return Math.abs(ab) <= 1e-9 * Math.sqrt(aa * bb) ? 0 : Math.atan2(2 * ab, aa - bb) / 2;
}

const X_AXIS: Vec3 = { x: 1, y: 0, z: 0 };
const Y_AXIS: Vec3 = { x: 0, y: 1, z: 0 };

function arcSnaps(m: Mat, cx: number, cy: number, z: number, r: number, a0: number, sweep: number, full: boolean, out: SnapPoint[]): void {
  const P = (a: number) => apply(m, cx + r * Math.cos(a), cy + r * Math.sin(a), z);
  const c = apply(m, cx, cy, z);
  out.push({ ...c, kind: 'cen' });
  const turn = axisTurn(m, X_AXIS, Y_AXIS);
  for (let k = 0; k < 4; k++) {
    const a = turn + (k * Math.PI) / 2;
    if (full || ccwSweep(a0, a) <= sweep + 1e-9) out.push({ ...P(a), kind: 'qua' });
  }
  if (!full) {
    out.push({ ...P(a0), kind: 'end' }, { ...P(a0 + sweep), kind: 'end' }, { ...P(a0 + sweep / 2), kind: 'mid' });
  }
}

function polySnaps(m: Mat, vs: { x: number; y: number; bulge: number }[], closed: boolean, z: number, out: SnapPoint[]): void {
  const n = vs.length;
  for (const v of vs) out.push({ ...apply(m, v.x, v.y, z), kind: 'end' });
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = vs[i]!;
    const b = vs[(i + 1) % n]!;
    const arc = bulgeArc(a.x, a.y, b.x, b.y, a.bulge);
    if (arc) {
      const am = arc.a0 + arc.sweep / 2;
      out.push({ ...apply(m, arc.cx + arc.r * Math.cos(am), arc.cy + arc.r * Math.sin(am), z), kind: 'mid' });
      out.push({ ...apply(m, arc.cx, arc.cy, z), kind: 'cen' });
    } else out.push({ ...apply(m, (a.x + b.x) / 2, (a.y + b.y) / 2, z), kind: 'mid' });
  }
}

/** 블록 참조가 아닌 객체의 정의점을 변환 m으로 놓아 out에 */
export function defPoints(e: Entity, m: Mat, out: RawSnap[]): void {
  switch (e.type) {
    case 'LINE': {
      const a = apply(m, e.start.x, e.start.y, e.start.z);
      const b = apply(m, e.end.x, e.end.y, e.end.z);
      out.push({ ...a, kind: 'end' }, { ...b, kind: 'end' }, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, kind: 'mid' });
      return;
    }
    case 'XLINE':
    case 'RAY': {
      // 구성선의 중간점은 기준점, 광선의 끝점은 시작점이다(767차). 화면에 수직이라 그려지지 않는 것은 잡지 않는다
      const d = applyDir(m, e.direction.x, e.direction.y, e.direction.z);
      if (Math.hypot(d.x, d.y) >= 1e-12) out.push({ ...apply(m, e.base.x, e.base.y, e.base.z), kind: e.type === 'XLINE' ? 'mid' : 'end' });
      return;
    }
    case 'CIRCLE':
      // 반지름 0·음수 원·호, 축비 0·음수·주축 0 타원은 그리지 않는다(522차) — 화면에 없는 중심·사분점·끝점을 잡지 않는다(527차)
      if (!(e.radius > 0)) return;
      arcSnaps(withOcs(m, e.extrusion), e.center.x, e.center.y, e.center.z, e.radius, 0, Math.PI * 2, true, out);
      return;
    case 'ARC':
      if (!(e.radius > 0)) return;
      arcSnaps(withOcs(m, e.extrusion), e.center.x, e.center.y, e.center.z, e.radius, e.startAngle, ccwSweep(e.startAngle, e.endAngle), false, out);
      return;
    case 'ELLIPSE': {
      if (!(e.ratio > 0) || Math.hypot(e.majorAxis.x, e.majorAxis.y, e.majorAxis.z) < 1e-12) return;
      const n = e.extrusion ?? { x: 0, y: 0, z: 1 };
      const M = e.majorAxis;
      const mn = { x: (n.y * M.z - n.z * M.y) * e.ratio, y: (n.z * M.x - n.x * M.z) * e.ratio, z: (n.x * M.y - n.y * M.x) * e.ratio };
      const P = (t: number) => apply(m, e.center.x + M.x * Math.cos(t) + mn.x * Math.sin(t), e.center.y + M.y * Math.cos(t) + mn.y * Math.sin(t), e.center.z + M.z * Math.cos(t) + mn.z * Math.sin(t));
      out.push({ ...apply(m, e.center.x, e.center.y, e.center.z), kind: 'cen' });
      const full = Math.abs(e.endParam - e.startParam - Math.PI * 2) < 1e-9 || Math.abs(e.endParam - e.startParam) < 1e-12;
      const sweep = full ? Math.PI * 2 : ccwSweep(e.startParam, e.endParam);
      const turn = axisTurn(m, M, mn);
      for (let k = 0; k < 4; k++) {
        const t = turn + (k * Math.PI) / 2;
        if (full || ccwSweep(e.startParam, t) <= sweep + 1e-9) out.push({ ...P(t), kind: 'qua' });
      }
      if (!full) out.push({ ...P(e.startParam), kind: 'end' }, { ...P(e.startParam + sweep), kind: 'end' }, { ...P(e.startParam + sweep / 2), kind: 'mid' });
      return;
    }
    case 'LWPOLYLINE':
      polySnaps(withOcs(m, e.extrusion), lwVertices(e), e.closed, e.elevation, out);
      return;
    case 'POLYLINE': {
      const vs = polyVertices(e).filter((v) => !(v.flags & 16) && !(v.faceIndices && !(v.flags & 64)));
      if (e.kind === '2d') polySnaps(withOcs(m, e.extrusion), vs.map((v) => ({ x: v.location.x, y: v.location.y, bulge: e.flags & 2 ? 0 : v.bulge })), (e.flags & 1) !== 0, e.elevation, out);
      else for (const v of vs) out.push({ ...apply(m, v.location.x, v.location.y, v.location.z), kind: 'end' });
      return;
    }
    case 'SPLINE': {
      const hasCtrl = ctrlCount(e) >= 2;
      if (!hasCtrl && fitCount(e) < 2) return;
      // 차수가 1보다 작은 스플라인은 그리지 않는다(523차) — 화면에 없는 끝점·맞춤점을 잡지 않는다(526차)
      if (hasCtrl && !(e.degree >= 1)) return;
      // 곡선은 끝점을 구할 때만 푼다. 닫힌 맞춤점 스플라인은 전역 보간이라 오래 걸린다
      if (!(e.flags & 1)) {
        let pts: number[];
        if (hasCtrl) pts = nurbsPoints(e.degree, e.knots, splineCtrl(e), e.weights, 1e9);
        else {
          const s = sharedFitCurve(e);
          pts = nurbsPoints(s.degree, s.knots, s.ctrl, undefined, 1e9);
        }
        out.push({ ...apply(m, pts[0]!, pts[1]!, pts[2]!), kind: 'end' });
        out.push({ ...apply(m, pts[pts.length - 3]!, pts[pts.length - 2]!, pts[pts.length - 1]!), kind: 'end' });
      }
      for (const f of splineFit(e)) out.push({ ...apply(m, f.x, f.y, f.z), kind: 'nod' });
      return;
    }
    case 'POINT':
      out.push({ ...apply(m, e.position.x, e.position.y, e.position.z), kind: 'nod' });
      return;
    case 'TEXT':
    case 'ATTRIB':
    case 'ATTDEF': {
      const p = e.alignPoint && (e.halign !== 0 || e.valign !== 0) && e.halign !== 3 && e.halign !== 5 ? e.alignPoint : e.insert;
      out.push({ ...apply(withOcs(m, e.extrusion), p.x, p.y, p.z), kind: 'ins' });
      return;
    }
    case 'MTEXT':
      out.push({ ...apply(m, e.insert.x, e.insert.y, e.insert.z), kind: 'ins' });
      return;
    case 'DIMENSION':
      for (const p of [e.defPoint, e.defPoint2, e.defPoint3, e.defPoint4]) if (p.x || p.y || p.z) out.push({ ...apply(m, p.x, p.y, p.z), kind: 'nod', dim: true });
      return;
    case 'SOLID':
    case 'TRACE': {
      const om = withOcs(m, e.extrusion);
      for (const p of e.points) out.push({ ...apply(om, p.x, p.y, p.z), kind: 'end' });
      return;
    }
    case '3DFACE':
      for (const p of e.points) out.push({ ...apply(m, p.x, p.y, p.z), kind: 'end' });
      return;
    case 'LEADER':
      for (const p of leaderVertices(e)) out.push({ ...apply(m, p.x, p.y, p.z), kind: 'end' });
      return;
    case 'MULTILEADER':
      for (const l of e.context.leaders) {
        for (const ln of l.lines) for (const p of ln.vertices) out.push({ ...apply(m, p.x, p.y, p.z), kind: 'end' });
        if (l.lastLeaderPoint) out.push({ ...apply(m, l.lastLeaderPoint.x, l.lastLeaderPoint.y, l.lastLeaderPoint.z), kind: 'end' });
      }
      return;
    case 'VIEWPORT': {
      const c = e.center;
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const)
        out.push({ ...apply(m, c.x + (sx * e.width) / 2, c.y + (sy * e.height) / 2, c.z), kind: 'end' });
      return;
    }
    default:
      return;
  }
}
