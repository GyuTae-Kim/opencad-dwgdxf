/** STRETCH의 호: 끝점을 옮기고 현의 높이를 지킨다(stretch.ts와 동적 블록의 신축이 함께 쓴다 — 읽기 워커에 stretch.ts를 통째로 싣지 않게 따로 둔다) */
import type { ArcEntity, CircleEntity, Vec2 } from '../../core/model';
import { bulgeArc } from '../../geom/curves';
import { add, affApply, ccwSweep, dist } from './math';
import { frameOf, isNaturalExt, planProj } from './ocs';
import { makeArc } from './path';

/** 호의 끝점 가운데 `inside`인 것만 옮긴다. 현의 높이는 그대로. 두 끝이 한 점이 되면 null */
export function stretchArc(e: ArcEntity, inside: (p: Vec2, i: 0 | 1) => boolean, d: Vec2): ArcEntity | CircleEntity | null {
  const pr = planProj(e.extrusion, e.center.z);
  const sw = ccwSweep(e.startAngle, e.endAngle);
  const s0 = affApply(pr, { x: e.center.x + e.radius * Math.cos(e.startAngle), y: e.center.y + e.radius * Math.sin(e.startAngle) });
  const s1 = affApply(pr, { x: e.center.x + e.radius * Math.cos(e.endAngle), y: e.center.y + e.radius * Math.sin(e.endAngle) });
  // 평면도에서의 방향(−Z면 시계)
  const mirrored = pr[0] * pr[3] - pr[1] * pr[2] < 0;
  const b0 = Math.tan(sw / 4) * (mirrored ? -1 : 1);
  const c0 = dist(s0, s1);
  const n0 = inside(s0, 0) ? add(s0, d) : s0;
  const n1 = inside(s1, 1) ? add(s1, d) : s1;
  const c1 = dist(n0, n1);
  if (!(c1 > 1e-12 * Math.max(1, e.radius))) return null;
  // 현의 높이 h = b·c/2를 지킨다: b' = b·c/c'
  const sag = (b0 * c0) / 2;
  const b1 = (2 * sag) / c1;
  const arc = bulgeArc(n0.x, n0.y, n1.x, n1.y, b1);
  if (!arc) return null;
  return makeArc(e, { k: 'arc', c: { x: arc.cx, y: arc.cy }, r: arc.r, a0: arc.a0, sw: arc.sweep }, !e.extrusion || isNaturalExt(e.extrusion) ? e.center.z : frameOf(e.extrusion).n.z * e.center.z);
}
