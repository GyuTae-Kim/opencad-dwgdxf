/**
 * 교차점·수직·근처점 스냅의 정확한 형상(755차).
 *
 * 전에는 화면 장면의 선분(곡선을 꺾은선으로 그린 Float32 선분)으로 구했다(가상 교차점은 9차에 고침 — snap-app.ts). 그래서
 *  - 원·호·타원·스플라인과의 교차점이 곡선이 아니라 현 위에 놓였고(반지름 100인 원과 x = 37의 교점이 0.0016, 60 × 30 타원은 0.011 어긋남),
 *  - 원에 밖에서 내린 수선은 현이 꺾이는 자리마다 발이 없어 24방향 가운데 18곳에서 잡히지 않고, 잡힌 자리도 현의 발이라 0.89까지 어긋났으며,
 *  - 근처점이 원 안쪽의 현 위였다.
 *
 * 그려진 선분은 「무엇이 커서 근처에 보이는지」만 정한다: 선분의 두 끝이 놓인 곡선 조각(edit/geom/curve.ts)을 찾아 그 조각으로 셈하고,
 * 조각이 없는 것(문자 획·해치 무늬·치수 화살표·폭 있는 폴리선의 가장자리 …)은 전처럼 선분으로 셈한다. 그래서 끈 도면층·숨은 블록 부분에는
 * 전과 같이 잡히지 않는다.
 */
import type { CadDocument } from '../core/model';
import { type Piece, pieceAt, pieceBox, pieceD1, pieceNearest } from '../edit/geom/curve';
import { intersectPieces } from '../edit/geom/intersect';
import type { Box } from '../edit/geom/math';
import { piecePeriodic, pieceD2 } from '../edit/geom/tangent';
import type { Picker } from './pick';
import { collectPieces } from './snap-app';
import type { Pt } from './view';

interface Boxed {
  pc: Piece;
  box: Box;
}

/** 커서 근처에 보이는 것 */
export interface NearShapes {
  /** 곡선 조각(정확한 형상)과 그 객체, 그 조각의 선분 번호 */
  pieces: { pc: Piece; handle: string; segs: number[] }[];
  /** 조각이 없는 선분의 번호 */
  raw: number[];
}

/** 객체의 조각(형상 캐시와 수명이 같다 — 편집으로 형상을 다시 지으면 조각도 다시 짓는다) */
const cache = new WeakMap<object, Boxed[]>();

function piecesOf(doc: CadDocument, picker: Picker, handle: string): Boxed[] {
  const geo = picker.geometry(handle);
  let list = cache.get(geo);
  if (!list) {
    const e = picker.entity(handle);
    const found: { pc: Piece; handle: string }[] = [];
    if (e) collectPieces(doc, e, null, handle, 0, found);
    list = found.map(({ pc }) => ({ pc, box: pc.k === 'line' && (pc.inf0 || pc.inf1) ? { minX: -Infinity, minY: -Infinity, maxX: Infinity, maxY: Infinity } : pieceBox(pc) }));
    cache.set(geo, list);
  }
  return list;
}

/** 선분(segmentsNear의 결과)을 조각으로 바꾼다 */
export function nearShapes(doc: CadDocument, picker: Picker, segs: readonly number[], owners: readonly string[], p: Pt, aperture: number): NearShapes {
  const n = segs.length / 4;
  const out: NearShapes = { pieces: [], raw: [] };
  // 현의 끝은 곡선 위에 있다(Float32 반올림만큼만 어긋난다)
  const eps = Math.max(aperture * 0.05, 1e-7 * Math.max(Math.abs(p.x), Math.abs(p.y)));
  const at = new Map<Piece, number>();
  for (let i = 0; i < n; i++) {
    const a = { x: segs[i * 4]!, y: segs[i * 4 + 1]! };
    const b = { x: segs[i * 4 + 2]!, y: segs[i * 4 + 3]! };
    const handle = owners.length === n ? owners[i]! : '';
    let best: Piece | null = null;
    let bd = eps;
    for (const { pc, box } of handle ? piecesOf(doc, picker, handle) : []) {
      if (Math.min(a.x, b.x) < box.minX - eps || Math.max(a.x, b.x) > box.maxX + eps || Math.min(a.y, b.y) < box.minY - eps || Math.max(a.y, b.y) > box.maxY + eps) continue;
      const d = Math.max(pieceNearest(pc, a).d, pieceNearest(pc, b).d);
      if (d <= bd) {
        bd = d;
        best = pc;
      }
    }
    if (!best) {
      out.raw.push(i);
      continue;
    }
    const k = at.get(best);
    if (k !== undefined) out.pieces[k]!.segs.push(i);
    else {
      at.set(best, out.pieces.length);
      out.pieces.push({ pc: best, handle, segs: [i] });
    }
  }
  return out;
}

const isEnd = (pc: Piece, t: number): boolean => !piecePeriodic(pc) && (Math.abs(t) < 1e-9 || Math.abs(1 - t) < 1e-9);

/** 두 조각의 교점(두 조각의 끝끼리 만나는 자리는 이어진 꼭짓점이라 뺀다) */
export function crossings(A: Piece, B: Piece): Pt[] {
  return intersectPieces(A, B)
    .filter((h) => !(isEnd(A, h.t) && isEnd(B, h.u)))
    .map((h) => h.p);
}

/** 스스로 만나는 스플라인: 두 현이 만난 자리 근처의 정확한 교점(뉴턴). 없으면 null */
export function selfCrossing(pc: Piece, m1: Pt, m2: Pt): Pt | null {
  let t = pieceNearest(pc, m1).t;
  let u = pieceNearest(pc, m2).t;
  for (let i = 0; i < 30; i++) {
    const P = pieceAt(pc, t);
    const Q = pieceAt(pc, u);
    const D = pieceD1(pc, t);
    const E = pieceD1(pc, u);
    const det = E.x * D.y - D.x * E.y;
    if (Math.abs(det) < 1e-18) return null;
    const rx = Q.x - P.x;
    const ry = Q.y - P.y;
    const dt = (E.x * ry - E.y * rx) / det;
    const du = (D.x * ry - D.y * rx) / det;
    t = Math.min(1, Math.max(0, t + dt));
    u = Math.min(1, Math.max(0, u + du));
    if (Math.abs(dt) + Math.abs(du) < 1e-14) break;
  }
  return Math.abs(t - u) > 1e-6 ? pieceAt(pc, t) : null;
}

/** 기준점에서 조각에 내린 수선의 발(곡선 범위 안). 타원·스플라인은 커서에 가까운 것 하나 */
export function perpendicularFeet(pc: Piece, base: Pt, cursor: Pt): Pt[] {
  if (pc.k === 'line') {
    const dx = pc.b.x - pc.a.x;
    const dy = pc.b.y - pc.a.y;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-24) return [];
    const t = ((base.x - pc.a.x) * dx + (base.y - pc.a.y) * dy) / l2;
    return (t < 0 && !pc.inf0) || (t > 1 && !pc.inf1) ? [] : [pieceAt(pc, t)];
  }
  if (pc.k === 'arc') {
    const l = Math.hypot(base.x - pc.c.x, base.y - pc.c.y);
    // 중심에서는 모든 반지름이 수직이다
    if (!(l > 1e-12 * pc.r)) return [pieceNearest(pc, cursor).p];
    const u = { x: ((base.x - pc.c.x) / l) * pc.r, y: ((base.y - pc.c.y) / l) * pc.r };
    return [
      { x: pc.c.x + u.x, y: pc.c.y + u.y },
      { x: pc.c.x - u.x, y: pc.c.y - u.y },
    ].filter((q) => pieceNearest(pc, q).d <= 1e-9 * Math.max(1, pc.r));
  }
  // g(t) = (P − base)·D1 의 근(가까운 쪽·먼 쪽 수선 모두)
  const periodic = piecePeriodic(pc);
  let t = pieceNearest(pc, cursor).t;
  for (let i = 0; i < 40; i++) {
    const P = pieceAt(pc, t);
    const D = pieceD1(pc, t);
    const E = pieceD2(pc, t);
    const w = { x: P.x - base.x, y: P.y - base.y };
    const dg = D.x * D.x + D.y * D.y + w.x * E.x + w.y * E.y;
    if (!dg) return [];
    const dt = Math.max(-0.05, Math.min(0.05, -(w.x * D.x + w.y * D.y) / dg));
    t += dt;
    if (Math.abs(dt) < 1e-15) break;
  }
  if (periodic) t = ((t % 1) + 1) % 1;
  if (!(t >= -1e-9 && t <= 1 + 1e-9)) return [];
  const q = pieceAt(pc, Math.min(1, Math.max(0, t)));
  const D = pieceD1(pc, Math.min(1, Math.max(0, t)));
  const w = { x: q.x - base.x, y: q.y - base.y };
  return Math.abs(w.x * D.x + w.y * D.y) <= 1e-6 * Math.hypot(w.x, w.y) * Math.hypot(D.x, D.y) ? [q] : [];
}
