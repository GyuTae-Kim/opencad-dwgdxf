/**
 * 객체 스냅: 끝점·중간점·중심·기하학적 중심·노드·사분점·교차점·연장선·삽입·수직·접점·근처점·가상 교차점·평행.
 * 연장선(EXT)·평행(PAR)은 커서를 끝점·선분 위에 잠시 머물러 얻은 획득점(SnapContext, 앱이 모은다)을 쓴다.
 * 중심·기하학적 중심은 원·호·닫힌 폴리선의 테두리 위에 커서를 두어도 잡힌다(AutoCAD와 같다).
 * 접점은 원·호·폴리선의 호 구간·타원·타원호·스플라인에 잡힌다(AutoCAD와 같다 — 타원은 해석적, 스플라인은 매개변수 위 근 찾기).
 * 지연된 접점은 명령이 받겠다고 한 점 요청에서만이고,
 * 원을 그리는 명령(CIRCLE 3P·Ttr·TTT)은 선·폴리선 직선 구간·구성선·광선에도 받는다(SnapContext.deferTanLines).
 * PDF 밑그림의 선에도 끝점·중간점·중심·사분점·교차점·수직·접점·근처점이 잡힌다(765차 — snap-underlay.ts).
 * 블록 참조(겹친 것·다중 삽입·외부 참조) 안의 객체에도 맨 위의 객체와 같은 점이 잡힌다(772차 — snap-inner.ts).
 */
import type { CadDocument, Entity, Vec3 } from '../core/model';
import { type ExpandBudget, SNAP_EXPAND_LIMIT, expandBudget, spendExpand } from '../core/limits';
import { tableKey } from '../core/model';
import { type Mat, apply, applyDir, applyXY, identity, multiply, rotationZ, scaling, translation, withOcs } from '../geom/matrix';
import { bulgeArc, ccwSweep, nurbsPoints, sharedFitCurve } from '../geom/curves';
import { type LayersNow, type Picker, seenLayer } from './pick';
import type { Pt, SnapKind } from './view';
import { lwVertices } from '../core/lwpoly';
import { polyVertices } from '../core/polyverts';
import { entityPath } from '../edit/geom/path';
import { segmentShape } from '../edit/geom/gripops';
import { type ArcPiece, type EllPiece, type LinePiece, type NurbsPiece, pieceNearest } from '../edit/geom/curve';
import { intersectPieces } from '../edit/geom/intersect';
import { commonTangentCurves, tangentNearPick, tangentsFromPoint } from '../edit/geom/tangent';
import { type Trail, apparentSnaps, curveSlack, seenOn, trailPath } from './snap-app';
import { type NearPiece, crossings, curveDistance, drawnAt, drawnCrossings, farCurves, farSegments, nearShapes, nearestSeen, perpendicularFeet, rawPiece, selfCrossings } from './snap-exact';
import { nearestShown, underlayPieces } from './snap-underlay';
import { centerOf, innerNear, placedAt } from './snap-inner';
import { type Cells, bothShow, eachNear, latticeOf } from './minsert';
import { ctrlCount, fitCount, leaderVertices, splineCtrl, splineFit } from '../core/flat3';
import { entityZAt, intersectionZ } from './snapz';
import { xclipShows } from '../edit/xclip';

export interface SnapPoint {
  x: number;
  y: number;
  /**
   * 스냅 점의 WCS Z(객체의 3D 위치 — AutoCAD OSNAPZ 0). 정의점(끝점·중간점·중심·기하학적 중심·사분점·노드·삽입점)은 그 Z,
   * 교차점·근처점·수직·접점은 그 점이 놓인 객체 위의 Z(snapz.ts — 교차점은 두 객체가 3D에서도 만날 때만).
   * 연장선·평행·가상 교차점·지연된 접점과 Z를 모르는 객체(블록 참조 안 등)는 없음
   */
  z?: number;
  kind: SnapKind;
  /** 스냅 점을 준 객체(교차점·근처점처럼 선분에서 구한 것은 없음) */
  handle?: string;
  handle2?: string;
  /**
   * 점이 놓인 객체의 경로(바깥 블록 참조부터 그 안의 객체까지의 핸들 — 교차점은 둘). 치수를 그 객체에 잇는다(771차). 정의점은 블록 안의 것만 단다
   * (맨 위의 객체는 handle). 외부 참조와 밑그림의 것, 다중 삽입의 첫 칸이 아닌 것은 이을 수 없어 달지 않는다
   */
  on?: string[][];
  /** 연장선·평행 스냅의 정렬선(점선으로 보인다): 시작점과 단위 방향 */
  lines?: { from: Pt; dir: Pt }[];
  /** 지연된 접점: 기준점이 아직 없어 원·호 위 찍은 자리만 정했다(명령이 다음 점을 받은 뒤 접점을 구한다) */
  deferred?: boolean;
  /** 지연된 접점이 놓인 곡선(원을 그리는 명령에서는 선도). 블록 참조 안의 것과 밑그림의 것은 핸들로 다시 찾을 수 없다(772차) */
  piece?: TanCurve | LinePiece;
  /** 도면 공간에서 뷰포트에 보이는 모형 객체에 잡은 점(vpsnap.ts): 그 뷰포트와 모형 좌표. x·y는 종이 좌표다 */
  viewport?: ViewportSnap;
}

/** 고르는 중의 스냅 점: trail은 블록 참조 안의 어느 객체의 것인지(findSnaps가 고른 점만 on으로 편다). null은 이을 수 없는 것. dim은 치수의 정의점 */
type RawSnap = SnapPoint & { trail?: Trail | null; dim?: boolean };

/** 뷰포트 안 모형 객체 스냅의 출처 */
export interface ViewportSnap {
  /** 뷰포트 핸들 */
  handle: string;
  /** 스냅 점의 모형 좌표(평면) */
  model: Pt;
}

/** 제도 설정 대화상자의 순서(AutoCAD 2026) */
export const ALL_SNAPS: SnapKind[] = ['end', 'mid', 'cen', 'gcen', 'nod', 'qua', 'int', 'ext', 'ins', 'per', 'tan', 'nea', 'app', 'par'];
export const SNAP_NAMES: Record<string, string> = {
  end: '끝점',
  mid: '중간점',
  cen: '중심',
  qua: '사분점',
  int: '교차점',
  ins: '삽입',
  nod: '노드',
  per: '수직',
  nea: '근처점',
  tan: '접점',
  ext: '연장선',
  gcen: '기하학적 중심',
  app: '가상 교차점',
  par: '평행',
};

/** 기본 켜진 스냅: AutoCAD 기본 OSMODE 4133 = 끝점(1)·중심(4)·교차점(32)·연장선(4096) */
export const DEFAULT_SNAPS: SnapKind[] = ['end', 'cen', 'int', 'ext'];

/** 연장선 획득점: 선분 끝(바깥 방향) 또는 호 끝(호가 놓인 원과 호 범위) */
export interface ExtAnchor {
  p: Pt;
  /** 선분 끝: 끝점에서 바깥으로 나가는 단위 방향 */
  dir?: Pt;
  /** 호 끝: 도면 좌표의 반시계 호(중심·반지름·시작 각·사잇각) */
  arc?: { cx: number; cy: number; r: number; a0: number; sweep: number };
}

/** 스냅이 쓰는 추적 상태(앱이 모아 넘긴다) */
export interface SnapContext {
  /** 연장선 획득점 */
  ext?: readonly ExtAnchor[];
  /** 평행: 획득한 선분 방향(단위 벡터) */
  par?: readonly Pt[];
  /** 접점을 지연된 접점으로 잡는다(기준점과 상관없이 원·호 위 찍은 자리, 명령이 받겠다고 한 점 요청만) */
  deferTan?: boolean;
  /** 지연된 접점을 선(선·폴리선 직선 구간·구성선·광선)에도 잡는다(원을 그리는 명령: 원은 선에도 접한다) */
  deferTanLines?: boolean;
}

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

/**
 * 속성이 그려지는지(그리기 — render/build.ts text — 와 같은 규칙): ATTMODE 0은 모두, 1은 「보이지 않음」인 것을 숨기고 2는 모두 보인다.
 * 블록 안의 속성 정의는 상수만 그린다
 */
function attShown(doc: CadDocument, a: { type: string; attFlags?: number }): boolean {
  const mode = doc.header.get('$ATTMODE');
  const flags = a.attFlags ?? 0;
  return mode !== 0 && (!(flags & 1) || mode === 2) && (a.type === 'ATTRIB' || (flags & 2) !== 0);
}

/**
 * 객체의 정의 스냅점(월드 좌표). 블록 참조는 안쪽 객체까지(깊이 제한, 펼친 객체 수는 펼침 몫 안 — 몫을 넘는 참조는 삽입점만).
 * 다중 삽입의 점은 out이 아니라 cells에 첫 칸의 것만 담는다(칸은 부르는 쪽이 커서로 찾는다 — minsert.ts). cells를 주지 않으면 첫 칸만 out에
 */
export function entitySnaps(doc: CadDocument, e: Entity, m: Mat, out: RawSnap[], depth = 0, budget: ExpandBudget = expandBudget(0, SNAP_EXPAND_LIMIT), layers: LayersNow = () => undefined, holder = tableKey(e.layer), cells?: Cells<RawSnap>[], trail?: Trail): void {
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
    case 'INSERT': {
      const om = withOcs(m, e.extrusion);
      out.push({ ...apply(om, e.insert.x, e.insert.y, e.insert.z), kind: 'ins' });
      const at = out.length;
      for (const a of e.attribs) if (attShown(doc, a) && seenLayer(a, holder, layers) !== null) entitySnaps(doc, a, m, out, depth + 1, budget);
      for (let i = at; i < out.length; i++) out[i]!.trail = null;
      if (depth >= 3) return;
      const b = doc.blocks.get(tableKey(e.block));
      if (!b || b.entities.length > 400 || !spendExpand(budget, b.entities.length)) return;
      const local = multiply(translation(e.insert.x, e.insert.y, e.insert.z), multiply(rotationZ(e.rotation), scaling(e.scale.x || 1, e.scale.y || 1, e.scale.z || 1)));
      const bm = multiply(om, multiply(local, translation(-b.basePoint.x, -b.basePoint.y, -b.basePoint.z)));
      // 끄거나 동결한 도면층의 것과 숨긴 것(동적 블록의 가시성)은 화면에 없으므로 잡지 않는다(761차)
      const inner: RawSnap[] = [];
      const deep: Cells<RawSnap>[] | undefined = cells && [];
      for (const c of b.entities) {
        const layer = c.type === 'ATTDEF' && !attShown(doc, c) ? null : seenLayer(c, holder, layers);
        if (layer === null) continue;
        const from = inner.length;
        const own: Trail = { h: c.handle, up: trail };
        entitySnaps(doc, c, bm, inner, depth + 1, budget, layers, layer, deep, own);
        // 더 안쪽 참조의 점은 벌써 제 객체를 안다(속성은 참조가 지닌 것이라 null)
        for (let i = from; i < inner.length; i++) if (inner[i]!.trail === undefined) inner[i]!.trail = own;
      }
      // 760차: XCLIP으로 잘려 보이지 않는 자리의 점은 잡지 않는다(삽입점과 속성은 자르지 않는다). 761차: 블록 안의 자른 참조도
      const shows = inner.length || deep?.length ? xclipShows(doc, e, m) : null;
      const grid = cells && latticeOf(e, om);
      const items: RawSnap[] = grid ? [] : out;
      for (const s of inner) if (!shows || shows(s.x, s.y)) items.push(s);
      for (const d of deep ?? []) if (shows) d.shows = bothShow(d.shows, shows);
      if (grid) cells.push({ grid, items, inner: deep! });
      else for (const d of deep ?? []) cells!.push(d);
      return;
    }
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


const pointExtent = (s: SnapPoint) => ({ box: { minX: s.x, minY: s.y, maxX: s.x, maxY: s.y } });

/** Tab으로 도는 스냅 후보의 최대 개수 */
const MAX_CYCLE = 24;

const PRIORITY: Record<string, number> = { end: 0, int: 0, cen: 1, mid: 1, qua: 1, ins: 1, nod: 1, gcen: 1, per: 2, tan: 2, app: 2, ext: 3, par: 3, nea: 5 };

/** 곡선 위에 놓이는 정의점(그려진 꺾은선 위를 겨눠도 잡는다) */
const ON_CURVE = new Set<SnapKind>(['mid', 'qua', 'tan']);

function segInter(a: number[], i: number, j: number): Pt | null {
  const x1 = a[i]!;
  const y1 = a[i + 1]!;
  const x2 = a[i + 2]!;
  const y2 = a[i + 3]!;
  const x3 = a[j]!;
  const y3 = a[j + 1]!;
  const x4 = a[j + 2]!;
  const y4 = a[j + 3]!;
  const d = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(d) < 1e-18) return null;
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / d;
  const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / d;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return { x: x1 + t * (x2 - x1), y: y1 + t * (y2 - y1) };
}

/** 2×2 부분이 뒤집힌(대칭) 변환인지 */
function mirrored(m: Mat): boolean {
  return m[0]! * m[5]! - m[1]! * m[4]! < 0;
}

/** 객체 좌표의 반시계 호를 도면 좌표의 반시계 호로(OCS가 뒤집혀 있으면 방향이 바뀐다) */
function worldArc(m: Mat, cx: number, cy: number, z: number, r: number, a0: number, sweep: number): { cx: number; cy: number; r: number; a0: number; sweep: number } {
  const c = applyXY(m, cx, cy, z);
  const s = applyXY(m, cx + r * Math.cos(a0), cy + r * Math.sin(a0), z);
  const e = applyXY(m, cx + r * Math.cos(a0 + sweep), cy + r * Math.sin(a0 + sweep), z);
  const rr = Math.hypot(s.x - c.x, s.y - c.y);
  const from = mirrored(m) ? e : s;
  return { cx: c.x, cy: c.y, r: rr, a0: Math.atan2(from.y - c.y, from.x - c.x), sweep };
}

/** 평면도에서 원이 원으로 보이는 변환인지(고르게 늘이고 돌리고 뒤집은 것) */
function keepsCircles(m: Mat): boolean {
  const [a, b, c, d] = [m[0]!, m[1]!, m[4]!, m[5]!];
  const size = a * a + b * b + c * c + d * d;
  return size > 0 && Math.abs(a * b + c * d) <= 1e-9 * size && Math.abs(a * a + c * c - b * b - d * d) <= 1e-9 * size;
}

/** 각 a가 반시계 호(a0에서 sweep) 안에 드는지 */
function onArc(a: number, a0: number, sweep: number): boolean {
  return sweep >= Math.PI * 2 - 1e-12 || ccwSweep(a0, a) <= sweep + 1e-9 || Math.abs(ccwSweep(a0, a) - Math.PI * 2) < 1e-9;
}

/**
 * 연장선 획득점이 될 수 있는 객체의 끝(선·호·열린 경량 폴리선·맞춤이 아닌 열린 2D POLYLINE·광선의 시작점). at = 블록 참조 안의 객체를 놓는 변환.
 * 다르게 늘이거나 기울여 타원으로 보이는 호에는 없다: 타원호에도 없고, 전에는 기운 호의 연장이 보이지 않는 원 위였다(772차)
 */
export function extAnchorsOf(e: Entity, at: Mat = identity()): ExtAnchor[] {
  switch (e.type) {
    case 'RAY': {
      // 광선의 끝점은 시작점 하나다: 연장은 뒤쪽으로(767차)
      const d = applyDir(at, e.direction.x, e.direction.y, e.direction.z);
      const l = Math.hypot(d.x, d.y);
      return l < 1e-12 ? [] : [{ p: applyXY(at, e.base.x, e.base.y, e.base.z), dir: { x: -d.x / l, y: -d.y / l } }];
    }
    case 'POLYLINE': {
      // 196차: Autodesk 객체 스냅 탭 도움말은 연장을 객체의 끝점 위에서 보이는 임시 연장선·호라고만 적고 폴리선 종류를 가르지 않는다.
      // 맞춤이 아닌 2D POLYLINE은 188차 `segmentShape`의 경량 꼴로 아래 경량 폴리선 갈래를 그대로 쓴다(닫힘도 그 갈래가 거른다).
      // 곡선 맞춤·스플라인 맞춤 2D POLYLINE·3D 폴리선·메시·폴리면은 전처럼 획득점이 없다
      const lw = segmentShape(e);
      return lw ? extAnchorsOf(lw, at) : [];
    }
    case 'LINE': {
      const a = applyXY(at, e.start.x, e.start.y, e.start.z);
      const b = applyXY(at, e.end.x, e.end.y, e.end.z);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l = Math.hypot(dx, dy);
      if (l < 1e-12) return [];
      return [
        { p: a, dir: { x: -dx / l, y: -dy / l } },
        { p: b, dir: { x: dx / l, y: dy / l } },
      ];
    }
    case 'ARC': {
      const m = withOcs(at, e.extrusion);
      if (!keepsCircles(m)) return [];
      const a = worldArc(m, e.center.x, e.center.y, e.center.z, e.radius, e.startAngle, ccwSweep(e.startAngle, e.endAngle));
      const P = (t: number) => ({ x: a.cx + a.r * Math.cos(t), y: a.cy + a.r * Math.sin(t) });
      return [
        { p: P(a.a0), arc: a },
        { p: P(a.a0 + a.sweep), arc: a },
      ];
    }
    case 'LWPOLYLINE': {
      if (e.closed) return [];
      const vs = lwVertices(e);
      if (vs.length < 2) return [];
      const m = withOcs(at, e.extrusion);
      const end = (i: number, j: number, bulgeFrom: number): ExtAnchor | null => {
        // i = 끝 정점, j = 이웃 정점. 끝 선분의 볼록도는 bulgeFrom 정점의 것(앞 정점에서 뒤 정점으로)
        const a = vs[i]!;
        const b = vs[j]!;
        const pa = applyXY(m, a.x, a.y, e.elevation);
        const pb = applyXY(m, b.x, b.y, e.elevation);
        const bulge = vs[bulgeFrom]!.bulge;
        const first = i < j ? a : b;
        const second = i < j ? b : a;
        const arc = bulgeArc(first.x, first.y, second.x, second.y, bulge);
        // 볼록도 호의 사잇각은 부호가 있다(음수 = 시계 방향): 반시계 호로 바꾼다
        if (arc && !keepsCircles(m)) return null;
        if (arc) return { p: pa, arc: worldArc(m, arc.cx, arc.cy, e.elevation, arc.r, arc.sweep < 0 ? arc.a0 + arc.sweep : arc.a0, Math.abs(arc.sweep)) };
        const l = Math.hypot(pa.x - pb.x, pa.y - pb.y);
        return l < 1e-12 ? null : { p: pa, dir: { x: (pa.x - pb.x) / l, y: (pa.y - pb.y) / l } };
      };
      const n = vs.length;
      return [end(0, 1, 0), end(n - 1, n - 2, n - 2)].filter((x): x is ExtAnchor => !!x);
    }
    default:
      return [];
  }
}

/** 커서 근처(aperture 안)의 연장선 획득점 후보. doc을 주면 블록 참조 안의 객체에서도(772차) */
export function findExtAnchor(picker: Picker, p: Pt, aperture: number, doc?: CadDocument): ExtAnchor | null {
  let best: ExtAnchor | null = null;
  let bd = Infinity;
  const take = (a: ExtAnchor): void => {
    const d = Math.hypot(a.p.x - p.x, a.p.y - p.y);
    if (d > aperture || d >= bd) return;
    bd = d;
    best = a;
  };
  for (const c of picker.candidates(p.x, p.y, aperture).slice(0, 200)) {
    const e = picker.entity(c.handle);
    if (!e) continue;
    if (e.type !== 'INSERT') extAnchorsOf(e).forEach(take);
    else if (doc)
      for (const x of innerNear(doc, picker, c.handle, p, aperture, 0))
        for (const a of extAnchorsOf(x.of.e, x.of.m)) {
          const { x: dx, y: dy } = x.by ?? { x: 0, y: 0 };
          const q = { x: a.p.x + dx, y: a.p.y + dy };
          if (seenOn(x, q)) take({ ...a, p: q, ...(a.arc ? { arc: { ...a.arc, cx: a.arc.cx + dx, cy: a.arc.cy + dy } } : {}) });
        }
  }
  return best;
}

/** 방향을 얻지 않는 객체: 글자의 획과 해치 무늬 */
const NO_DIR = new Set(['TEXT', 'MTEXT', 'ATTRIB', 'ATTDEF', 'HATCH']);

/**
 * 커서 아래 선분의 방향(평행 획득). 없으면 null. 곧은 선(폴리선의 직선 구간·치수선 등 포함)만 — 원·호·타원·스플라인을 그린 꺾은선의 방향은
 * 얻지 않는다(756차 — 전에는 원 위에 머물면 그 현의 방향으로 스냅이 잡혔다)
 */
export function segmentDirAt(doc: CadDocument, picker: Picker, p: Pt, aperture: number): { dir: Pt; at: Pt } | null {
  const owners: string[] = [];
  const s = picker.segmentsNear(p.x, p.y, aperture, 50, owners);
  const { pieces, raw } = nearShapes(doc, picker, s, owners, p, aperture);
  let best: { dir: Pt; at: Pt } | null = null;
  let bd = Infinity;
  for (const { pc, handle } of [...pieces, ...raw.map((i) => rawPiece(s, i, owners[i] ?? ''))]) {
    if (pc.k !== 'line' || NO_DIR.has(picker.entity(handle)?.type ?? '')) continue;
    const l = Math.hypot(pc.b.x - pc.a.x, pc.b.y - pc.a.y);
    if (l < 1e-12) continue;
    const { p: at, d } = pieceNearest(pc, p);
    if (d < bd) {
      bd = d;
      best = { dir: { x: (pc.b.x - pc.a.x) / l, y: (pc.b.y - pc.a.y) / l }, at };
    }
  }
  return best;
}

/** 두 연장(선은 끝에서 바깥으로, 호는 호 밖의 원)의 교점. 나란하거나 만나지 않으면 없음 */
function extCross(a: ExtAnchor, b: ExtAnchor): Pt[] {
  const circle = (c: NonNullable<ExtAnchor['arc']>): ArcPiece => ({ k: 'arc', c: { x: c.cx, y: c.cy }, r: c.r, a0: 0, sw: Math.PI * 2 });
  const hits: Pt[] = [];
  if (a.dir && b.dir) {
    const den = a.dir.x * b.dir.y - a.dir.y * b.dir.x;
    if (Math.abs(den) < 1e-9) return [];
    const t = ((b.p.x - a.p.x) * b.dir.y - (b.p.y - a.p.y) * b.dir.x) / den;
    hits.push({ x: a.p.x + a.dir.x * t, y: a.p.y + a.dir.y * t });
  } else if (a.arc && b.arc) {
    // 같은 원의 두 끝(한 호의 양쪽 획득점)은 만나는 점이 없다
    if (Math.hypot(a.arc.cx - b.arc.cx, a.arc.cy - b.arc.cy) + Math.abs(a.arc.r - b.arc.r) <= 1e-9 * a.arc.r) return [];
    hits.push(...intersectPieces(circle(a.arc), circle(b.arc)).map((h) => h.p));
  } else {
    const [l, c] = a.dir ? [a, b.arc!] : [b, a.arc!];
    hits.push(...intersectPieces({ k: 'line', a: l.p, b: { x: l.p.x + l.dir!.x, y: l.p.y + l.dir!.y }, inf0: true, inf1: true }, circle(c)).map((h) => h.p));
  }
  const on = (e: ExtAnchor, q: Pt) => (e.dir ? (q.x - e.p.x) * e.dir.x + (q.y - e.p.y) * e.dir.y > 0 : !!e.arc && !onArc(Math.atan2(q.y - e.arc.cy, q.x - e.arc.cx), e.arc.a0, e.arc.sweep));
  return hits.filter((q) => on(a, q) && on(b, q));
}

/** 연장선 스냅 후보: 두 연장(선·호)의 교점(cross) 먼저, 그다음 선분 끝의 바깥 연장과 호의 원 위 연장 */
export function extSnaps(anchors: readonly ExtAnchor[], p: Pt, aperture: number): (SnapPoint & { cross?: boolean })[] {
  const out: (SnapPoint & { cross?: boolean })[] = [];
  const rays = (...es: ExtAnchor[]) => es.flatMap((a) => (a.dir ? [{ from: a.p, dir: a.dir }] : []));
  for (let i = 0; i < anchors.length; i++)
    for (let j = i + 1; j < anchors.length; j++)
      for (const q of extCross(anchors[i]!, anchors[j]!)) {
        const lines = rays(anchors[i]!, anchors[j]!);
        if (Math.hypot(q.x - p.x, q.y - p.y) <= aperture) out.push({ ...q, kind: 'ext', cross: true, ...(lines.length ? { lines } : {}) });
      }
  for (const a of anchors) {
    if (a.dir) {
      const t = (p.x - a.p.x) * a.dir.x + (p.y - a.p.y) * a.dir.y;
      if (t <= 0) continue;
      const q = { x: a.p.x + a.dir.x * t, y: a.p.y + a.dir.y * t };
      if (Math.hypot(q.x - p.x, q.y - p.y) <= aperture) out.push({ ...q, kind: 'ext', lines: rays(a) });
    } else if (a.arc) {
      const c = a.arc;
      const ang = Math.atan2(p.y - c.cy, p.x - c.cx);
      if (Math.abs(Math.hypot(p.x - c.cx, p.y - c.cy) - c.r) > aperture || onArc(ang, c.a0, c.sweep)) continue;
      out.push({ x: c.cx + c.r * Math.cos(ang), y: c.cy + c.r * Math.sin(ang), kind: 'ext' });
    }
  }
  return out;
}

/** 평행 스냅 후보: 기준점에서 획득한 방향(앞뒤)으로 나가는 선 위 */
export function parSnaps(base: Pt, dirs: readonly Pt[], p: Pt, aperture: number): SnapPoint[] {
  const out: SnapPoint[] = [];
  for (const d of dirs)
    for (const s of [1, -1]) {
      const u = { x: d.x * s, y: d.y * s };
      const vx = p.x - base.x;
      const vy = p.y - base.y;
      const t = vx * u.x + vy * u.y;
      if (t <= 0) continue;
      if (Math.abs(vx * u.y - vy * u.x) > aperture) continue;
      out.push({ x: base.x + u.x * t, y: base.y + u.y * t, kind: 'par', lines: [{ from: base, dir: u }] });
    }
  return out;
}

/** 기준점에서 원(중심 c, 반지름 r)에 그은 접선의 접점들. 기준점이 원 안이면 없음 */
export function tangentPoints(base: Pt, c: Pt, r: number): Pt[] {
  const dx = base.x - c.x;
  const dy = base.y - c.y;
  const d = Math.hypot(dx, dy);
  if (r <= 0 || d <= r * (1 + 1e-12)) return [];
  const th = Math.atan2(dy, dx);
  const ph = Math.acos(r / d);
  return [th + ph, th - ph].map((a) => ({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) }));
}

/** θ − sin θ. 작은 각은 빼면 자릿수를 잃어 급수로 */
function sliver(t: number): number {
  const s = t * t;
  return Math.abs(t) > 0.3 ? t - Math.sin(t) : ((t * s) / 6) * (1 - (s / 20) * (1 - (s / 42) * (1 - (s / 72) * (1 - s / 110))));
}

/**
 * 닫힌 꼭짓점 목록(볼록도 포함)의 면적 중심. 면적이 0이면 null.
 * 첫 꼭짓점에서 재고, 호 구간은 활꼴의 넓이와 중심을 더한다(772차 — 전에는 도면 원점에서 재어 측량 좌표에서 0.4까지, 호를 잘게 나눈 꺾은선으로 재어
 * 반지름 10에 0.01쯤 어긋났다)
 */
export function polygonCentroid(vs: readonly { x: number; y: number; bulge: number }[]): Pt | null {
  const n = vs.length;
  const o = vs[0];
  if (!o) return null;
  let A = 0;
  let sx = 0;
  let sy = 0;
  const add = (area: number, x: number, y: number): void => {
    A += area;
    sx += area * x;
    sy += area * y;
  };
  for (let i = 0; i < n; i++) {
    const a = vs[i]!;
    const b = vs[(i + 1) % n]!;
    const [x0, y0, x1, y1] = [a.x - o.x, a.y - o.y, b.x - o.x, b.y - o.y];
    add((x0 * y1 - x1 * y0) / 2, (x0 + x1) / 3, (y0 + y1) / 3);
    const arc = bulgeArc(x0, y0, x1, y1, a.bulge);
    if (!arc) continue;
    // 활꼴: 넓이는 사잇각의 부호를 따르고, 중심은 호의 가운데 쪽으로 4r·sin³(θ/2) / 3(θ − sin θ)
    const f = sliver(arc.sweep);
    const d = (4 * arc.r * Math.sin(arc.sweep / 2) ** 3) / (3 * f);
    const w = arc.a0 + arc.sweep / 2;
    add((arc.r * arc.r * f) / 2, arc.cx + d * Math.cos(w), arc.cy + d * Math.sin(w));
  }
  if (Math.abs(A) < 1e-18) return null;
  return { x: o.x + sx / A, y: o.y + sy / A };
}

/** 닫힌 폴리선의 기하학적 중심(도면 좌표, z는 폴리선 평면 위 — 객체 스냅의 Z). 닫히지 않았으면 null. at = 블록 참조 안의 것을 놓는 변환(늘이거나 기울여도 중심은 중심으로 간다) */
export function geometricCenter(e: Entity, at: Mat = identity()): Vec3 | null {
  if (e.type === 'LWPOLYLINE') {
    if (!e.closed) return null;
    const c = polygonCentroid(lwVertices(e));
    return c ? apply(withOcs(at, e.extrusion), c.x, c.y, e.elevation) : null;
  }
  if (e.type === 'POLYLINE' && e.kind === '2d' && e.flags & 1) {
    const vs = polyVertices(e)
      .filter((v) => !(v.flags & 16))
      .map((v) => ({ x: v.location.x, y: v.location.y, bulge: e.flags & 2 ? 0 : v.bulge }));
    const c = polygonCentroid(vs);
    return c ? apply(withOcs(at, e.extrusion), c.x, c.y, e.elevation) : null;
  }
  return null;
}

/** 도면 좌표의 원·호(반시계 호: 시작 각·사잇각, 원이면 사잇각 2π) */
export interface WorldCircle {
  cx: number;
  cy: number;
  r: number;
  a0: number;
  sweep: number;
}

const onCircle = (c: WorldCircle, q: Pt) => onArc(Math.atan2(q.y - c.cy, q.x - c.cx), c.a0, c.sweep);

/**
 * 지연된 접점 하나 풀기: 점 p에서 원·호 c에 그은 접선의 접점 중 원·호 위에 있고 찍은 자리(pick)에 가까운 것.
 * p가 원 안이거나 접점이 호 밖이면 null
 */
export function tangentFrom(c: WorldCircle, pick: Pt, p: Pt): Pt | null {
  let best: Pt | null = null;
  for (const q of tangentPoints(p, { x: c.cx, y: c.cy }, c.r)) if (onCircle(c, q) && (!best || Math.hypot(q.x - pick.x, q.y - pick.y) < Math.hypot(best.x - pick.x, best.y - pick.y))) best = q;
  return best;
}

/**
 * 지연된 접점 둘 풀기: 두 원·호의 공통 접선(바깥 둘·안쪽 둘) 중 두 접점이 원·호 위에 있고 찍은 자리에 가장 가까운 것.
 * 그런 접선이 없으면(한 원이 다른 원 안, 같은 중심) null
 */
export function commonTangent(c1: WorldCircle, pick1: Pt, c2: WorldCircle, pick2: Pt): [Pt, Pt] | null {
  const dx = c2.cx - c1.cx;
  const dy = c2.cy - c1.cy;
  const D2 = dx * dx + dy * dy;
  if (D2 < 1e-24) return null;
  let best: [Pt, Pt] | null = null;
  let bd = Infinity;
  for (const s of [1, -1]) {
    // 접선 n·x + k = 0(|n| = 1): c1까지 r1, c2까지 s·r2 → n·(c2 − c1) = s·r2 − r1
    const dr = s * c2.r - c1.r;
    const h2 = D2 - dr * dr;
    if (h2 < -1e-12 * D2) continue;
    const h = Math.sqrt(Math.max(0, h2));
    for (const t of h > 1e-12 ? [1, -1] : [1]) {
      const nx = (dx * dr - t * dy * h) / D2;
      const ny = (dy * dr + t * dx * h) / D2;
      const T1 = { x: c1.cx - nx * c1.r, y: c1.cy - ny * c1.r };
      const T2 = { x: c2.cx - nx * s * c2.r, y: c2.cy - ny * s * c2.r };
      if (Math.hypot(T2.x - T1.x, T2.y - T1.y) < 1e-12 || !onCircle(c1, T1) || !onCircle(c2, T2)) continue;
      const d = Math.hypot(T1.x - pick1.x, T1.y - pick1.y) + Math.hypot(T2.x - pick2.x, T2.y - pick2.y);
      if (d < bd) {
        bd = d;
        best = [T1, T2];
      }
    }
  }
  return best;
}

/** 원·호(도면 좌표)와 호 범위 — 접점·중심 테두리 스냅용 */
export function circleOf(e: Entity): WorldCircle | null {
  if (e.type === 'CIRCLE') {
    const c = applyXY(withOcs(identity(), e.extrusion), e.center.x, e.center.y, e.center.z);
    return { cx: c.x, cy: c.y, r: e.radius, a0: 0, sweep: Math.PI * 2 };
  }
  if (e.type === 'ARC') return worldArc(withOcs(identity(), e.extrusion), e.center.x, e.center.y, e.center.z, e.radius, e.startAngle, ccwSweep(e.startAngle, e.endAngle));
  return null;
}

/** 접점이 잡히는 곡선 조각: 원·호, 타원·타원호, 스플라인(NURBS) */
export type TanCurve = ArcPiece | EllPiece | NurbsPiece;

/**
 * 접점이 잡히는 객체(원·호·폴리선 호 구간·타원·타원호·스플라인, 원 그리기에서는 선·구성선·광선도)의 평면도 조각.
 * AutoCAD 객체 스냅 설명처럼 접점은 원·호·타원·타원호·폴리선 호·스플라인에 잡힌다
 */
function tanPieces(e: Entity, lines: boolean): (TanCurve | LinePiece)[] {
  const ok =
    e.type === 'CIRCLE' ||
    e.type === 'ARC' ||
    e.type === 'ELLIPSE' ||
    e.type === 'SPLINE' ||
    e.type === 'LWPOLYLINE' ||
    (e.type === 'POLYLINE' && (e.kind === '2d' || (lines && e.kind === '3d'))) ||
    (lines && (e.type === 'LINE' || e.type === 'XLINE' || e.type === 'RAY'));
  if (!ok) return [];
  const path = entityPath(e);
  if (!path) return [];
  return path.pieces.filter((pc): pc is TanCurve | LinePiece => pc.k === 'arc' || pc.k === 'ell' || pc.k === 'nurbs' || (lines && pc.k === 'line' && Math.hypot(pc.b.x - pc.a.x, pc.b.y - pc.a.y) > 0));
}

/**
 * 지연된 접점 하나 풀기(원·호·타원·스플라인): 점 p에서 곡선에 그은 접선의 접점 중 곡선 범위 안에 있고 찍은 자리(pick)에 가까운 것.
 * 원·호는 tangentFrom과 같다. 없으면 null
 */
export function tangentFromCurve(c: TanCurve, pick: Pt, p: Pt): Pt | null {
  if (c.k === 'arc') return tangentFrom(arcPieceCircle(c), pick, p);
  return tangentNearPick(c, pick, p);
}

/**
 * 지연된 접점 둘 풀기: 두 곡선의 공통 접선 중 두 접점이 곡선 범위 안에 있고 찍은 자리에 가장 가까운 것.
 * 둘 다 원·호면 해석적(commonTangent), 타원·스플라인이 끼면 수치(src/edit/geom/tangent.ts). 없으면 null
 */
export function commonTangentOf(c1: TanCurve, pick1: Pt, c2: TanCurve, pick2: Pt): [Pt, Pt] | null {
  if (c1.k === 'arc' && c2.k === 'arc') return commonTangent(arcPieceCircle(c1), pick1, arcPieceCircle(c2), pick2);
  return commonTangentCurves(c1, pick1, c2, pick2);
}

/** 호 조각(부호 있는 중심각)을 도면 좌표의 반시계 원·호로 */
export function arcPieceCircle(pc: ArcPiece): WorldCircle {
  const full = Math.abs(pc.sw) >= Math.PI * 2 - 1e-12;
  if (full) return { cx: pc.c.x, cy: pc.c.y, r: pc.r, a0: 0, sweep: Math.PI * 2 };
  return { cx: pc.c.x, cy: pc.c.y, r: pc.r, a0: pc.sw < 0 ? pc.a0 + pc.sw : pc.a0, sweep: Math.abs(pc.sw) };
}

/** 선 조각에서 p에 가장 가까운 점(무한한 쪽은 자르지 않는다) */
function nearestOnLine(pc: LinePiece, p: Pt): Pt {
  const dx = pc.b.x - pc.a.x;
  const dy = pc.b.y - pc.a.y;
  let t = ((p.x - pc.a.x) * dx + (p.y - pc.a.y) * dy) / (dx * dx + dy * dy);
  if (!pc.inf0 && t < 0) t = 0;
  if (!pc.inf1 && t > 1) t = 1;
  return { x: pc.a.x + dx * t, y: pc.a.y + dy * t };
}

/**
 * 접점 대상 조각: 객체에서 pick에 가장 가까운 원·호·폴리선 호 구간·타원·타원호·스플라인(lines면 선·폴리선 직선 구간·구성선·광선도).
 * 지연된 접점을 받은 명령이 스냅 점(객체 위)으로 대상을 다시 찾는다. 대상이 아니면 null
 */
export function tanPieceAt(e: Entity, pick: Pt, lines = false): TanCurve | LinePiece | null {
  let best: TanCurve | LinePiece | null = null;
  let bd = Infinity;
  for (const pc of tanPieces(e, lines)) {
    let d: number;
    if (pc.k === 'arc') {
      const c = arcPieceCircle(pc);
      const a = Math.atan2(pick.y - c.cy, pick.x - c.cx);
      // 호 밖이면 가까운 끝까지
      d = onArc(a, c.a0, c.sweep)
        ? Math.abs(Math.hypot(pick.x - c.cx, pick.y - c.cy) - c.r)
        : Math.min(...[c.a0, c.a0 + c.sweep].map((t) => Math.hypot(pick.x - c.cx - c.r * Math.cos(t), pick.y - c.cy - c.r * Math.sin(t))));
    } else if (pc.k === 'line') {
      const q = nearestOnLine(pc, pick);
      d = Math.hypot(q.x - pick.x, q.y - pick.y);
    } else d = pieceNearest(pc, pick).d;
    if (d < bd - 1e-12) {
      bd = d;
      best = pc;
    }
  }
  return best;
}

/** 지연된 접점: 커서에서 가장 가까운 조각 위의 점과 그 거리 */
interface OnPiece {
  q: Pt;
  d: number;
  piece: TanCurve | LinePiece;
}

/** 조각에서 커서에 가장 가까운 점(호는 호 범위 안일 때만) */
function deferredOn(piece: TanCurve | LinePiece, p: Pt): OnPiece | null {
  if (piece.k === 'arc') {
    const c = arcPieceCircle(piece);
    const a = Math.atan2(p.y - c.cy, p.x - c.cx);
    return onArc(a, c.a0, c.sweep) ? { q: { x: c.cx + c.r * Math.cos(a), y: c.cy + c.r * Math.sin(a) }, d: Math.abs(Math.hypot(p.x - c.cx, p.y - c.cy) - c.r), piece } : null;
  }
  // 타원·스플라인: 곡선 위 가장 가까운 점(범위 안)
  const q = piece.k === 'line' ? nearestOnLine(piece, p) : pieceNearest(piece, p).p;
  return { q, d: Math.hypot(q.x - p.x, q.y - p.y), piece };
}

const closer = (a: OnPiece | null, b: OnPiece | null): OnPiece | null => (b && (!a || b.d < a.d) ? b : a);

/** 기준점에서 곡선에 그은 접선의 접점들(곡선 범위 안) */
function tangentFeet(pc: TanCurve, base: Pt): Pt[] {
  // 타원·타원호(해석적)·스플라인(근 찾기)
  if (pc.k !== 'arc') return tangentsFromPoint(pc, base).map((s) => s.p);
  const c = arcPieceCircle(pc);
  return tangentPoints(base, { x: c.cx, y: c.cy }, c.r).filter((q) => onCircle(c, q));
}

/** 커서 자리(스냅이 아니라 입력한 점)에 걸친, 블록 참조 안의 접점 대상 조각 */
export function innerTanPiece(doc: CadDocument, picker: Picker, handle: string, p: Pt, reach: number): TanCurve | LinePiece | null {
  let best: OnPiece | null = null;
  for (const { pc, q, d } of innerNear(doc, picker, handle, p, reach, 0)) best = closer(best, { q, d, piece: pc });
  return best && best.piece;
}

/** 커서 근처의 스냅점(가장 알맞은 것). ctx는 연장선·평행 획득점(앱이 모은다) */
export function findSnap(doc: CadDocument, picker: Picker, p: Pt, aperture: number, modes: ReadonlySet<SnapKind>, base?: Pt | null, ctx?: SnapContext): SnapPoint | null {
  return findSnaps(doc, picker, p, aperture, modes, base, ctx)[0] ?? null;
}

/**
 * 점수 차례로 온 후보를 담는다(같은 자리는 하나만). 치수의 정의점(노드)은 같은 자리의 형상에 자리를 내준다: 같은 점에서 치수를 하나 더 그리면 앞 치수가 아니라
 * 그 형상을 잡아야 이어진다(771차). 담겼으면 물러난 것(없으면 s)을, 버렸으면 null을 돌려준다
 */
function keepSnap(out: SnapPoint[], s: SnapPoint, eps: number, ofDim: (s: SnapPoint) => boolean): SnapPoint | null {
  const i = out.findIndex((o) => Math.abs(o.x - s.x) <= eps && Math.abs(o.y - s.y) <= eps);
  if (i < 0) return out.push(s), s;
  const o = out[i]!;
  if (o.kind !== 'nod' || !ofDim(o) || ofDim(s)) return null;
  out[i] = s;
  return o;
}

/**
 * 두 스냅 목록(각 findSnaps 결과)을 점수 차례로 합친다(같은 자리는 하나만, 앞의 MAX_CYCLE개).
 * scores는 findSnaps가 채운 점수(커서까지 거리 / 조준창 + 종류 차례) — 조준창으로 나눈 값이라 축척이 다른 공간끼리 견줄 수 있다. ofDim = 치수의 점인지
 */
export function mergeSnaps(a: readonly SnapPoint[], b: readonly SnapPoint[], scores: ReadonlyMap<SnapPoint, number>, aperture: number, ofDim: (s: SnapPoint) => boolean = () => false): SnapPoint[] {
  if (!b.length) return [...a];
  const all = [...a, ...b].map((s, i) => ({ s, i, score: scores.get(s) ?? Infinity }));
  all.sort((x, y) => x.score - y.score || x.i - y.i);
  const out: SnapPoint[] = [];
  const eps = aperture * 1e-6;
  for (const { s } of all) {
    if (out.length >= MAX_CYCLE) break;
    keepSnap(out, s, eps, ofDim);
  }
  return out;
}

/**
 * 커서 근처의 스냅점 후보 전부(알맞은 차례 — 거리와 종류 우선순위). 같은 자리의 후보는 하나만 둔다.
 * 겹친 후보는 스냅 표식 위에서 Tab으로 돈다(AutoCAD와 같다). 첫 후보가 findSnap의 결과다.
 * scores를 주면 돌려준 점마다 그 점수를 담는다(mergeSnaps)
 */
export function findSnaps(doc: CadDocument, picker: Picker, p: Pt, aperture: number, modes: ReadonlySet<SnapKind>, base?: Pt | null, ctx?: SnapContext, scores?: Map<SnapPoint, number>): SnapPoint[] {
  if (!modes.size) return [];
  const cands = picker.candidates(p.x, p.y, aperture);
  const found: { s: RawSnap; score: number }[] = [];
  /** d: 커서까지의 거리(테두리로 잡는 중심은 조준창의 절반으로 친다) */
  const considerAt = (s: RawSnap, d: number) => {
    if (!modes.has(s.kind)) return;
    if (d > aperture) return;
    found.push({ s, score: d / aperture + (PRIORITY[s.kind] ?? 1) * 0.15 });
  };
  // 크게 확대해 화면의 꺾은선이 곡선에서 조준창보다 멀리 벗어날 수 있으면 그 거리(보통은 0 — 756차, snap-exact.ts)
  const slack = curveSlack(picker, aperture);
  /** 곡선 위의 점은 그 점이나 그 점이 그려진 꺾은선 위의 자리 가운데 커서에 가까운 쪽으로 견준다 */
  const consider = (s: RawSnap, drawn?: Pt | null) => {
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d > aperture && slack && d <= aperture + slack && drawn === undefined && s.handle && ON_CURVE.has(s.kind)) drawn = drawnAt(picker, s.handle, s, slack);
    considerAt(s, drawn ? Math.min(d, Math.hypot(drawn.x - p.x, drawn.y - p.y)) : d);
  };
  /** 커서가 객체의 테두리 위(화면의 꺾은선이나 곡선)인지 */
  const onRim = (handle: string) => {
    const d = picker.distance(handle, p.x, p.y, aperture + slack);
    return d <= aperture || (slack > 0 && d <= aperture + slack && curveDistance(doc, picker, handle, p, aperture + slack) <= aperture);
  };
  // 평면도에서 구한 점(교차점·근처점·수직·접점)이 놓인 객체: 후보를 고른 뒤 그 객체 위의 Z를 달고(snapz.ts) 객체를 적는다(on)
  type On = string | undefined | Pick<NearPiece, 'handle' | 'trail' | 'z'>;
  const objs = new Map<RawSnap, On[]>();
  const onObj = (s: SnapPoint, ...hs: On[]): SnapPoint => {
    objs.set(s, hs);
    return s;
  };
  const tan = modes.has('tan') && !!(base || ctx?.deferTan);
  const later = (t: OnPiece | null, handle?: string): void => {
    if (t) considerAt({ x: t.q.x, y: t.q.y, kind: 'tan', ...(handle ? { handle } : {}), deferred: true, piece: t.piece }, t.d);
  };
  const m = identity();
  // 후보들이 펼침 몫 하나를 함께 쓴다(커서를 움직일 때마다 돈다)
  const budget = expandBudget(0, SNAP_EXPAND_LIMIT);
  const near = cands.slice(0, 200).map((c) => c.handle);
  if (slack) near.push(...farCurves(picker, p, aperture, slack));
  for (const handle of near) {
    const e = picker.entity(handle);
    if (!e) continue;
    const pts: RawSnap[] = [];
    const reach = aperture + slack;
    /** 다중 삽입은 커서 둘레에 오는 칸의 점만 */
    const gather = (d: CadDocument, o: Entity, at: Mat, to: RawSnap[], depth: number, layers: LayersNow) => {
      const cells: Cells<RawSnap>[] = [];
      entitySnaps(d, o, at, to, depth, budget, layers, undefined, cells);
      if (cells.length)
        eachNear(cells, p, reach, pointExtent, (s, by, shows) => {
          const q: RawSnap = { ...s, x: s.x + by.x, y: s.y + by.y, ...(s.z !== undefined ? { z: s.z + by.z } : {}), ...(by.x || by.y ? { trail: null } : {}) };
          if (!shows || shows(q.x, q.y)) to.push(q);
        });
    };
    gather(doc, e, m, pts, 0, picker.layers);
    if (e.type === 'INSERT') {
      // 이은 외부 참조: 참조 도면의 객체에도 블록 안의 객체처럼(760차 — 전에는 삽입점뿐이었다)
      for (const x of picker.xrefs?.parts(handle, [p.x - reach, p.y - reach, p.x + reach, p.y + reach]) ?? []) {
        const own: RawSnap[] = [];
        gather(x.doc, x.e, x.m, own, 1, x.layers);
        for (const s of own) if (x.shows(s.x, s.y)) pts.push({ ...s, trail: null, ...(x.flat ? { z: undefined } : {}) });
      }
    }
    for (const s of pts) consider({ ...s, handle });
    // 테두리 위에 커서가 있으면 중심·기하학적 중심(AutoCAD와 같다)
    const round = e.type === 'CIRCLE' || e.type === 'ARC' || e.type === 'ELLIPSE';
    const poly = e.type === 'LWPOLYLINE' || e.type === 'POLYLINE';
    if (((round && modes.has('cen')) || (poly && modes.has('gcen'))) && onRim(handle)) {
      const c = poly ? geometricCenter(e) : centerOf(e, m);
      if (c) considerAt({ ...c, kind: poly ? 'gcen' : 'cen', handle }, aperture * 0.5);
    }
    if (tan) {
      if (ctx?.deferTan) {
        // 지연된 접점: 커서에서 가장 가까운 원·호(폴리선 호 구간 포함, 원 그리기는 선도) 위 점 — 접점은 명령이 다음 점을 받은 뒤 구한다
        let t: OnPiece | null = null;
        for (const pc of tanPieces(e, !!ctx.deferTanLines)) t = closer(t, deferredOn(pc, p));
        later(t, handle);
      } else if (base && (e.type !== 'SPLINE' || onRim(handle)))
        // 스플라인은 접점을 근 찾기로 구하므로, 커서가 그 곡선 가까이(조준창 안)일 때만 — 접점은 곡선 위라 그보다 멀면 잡히지 않는다
        for (const pc of tanPieces(e, false)) if (pc.k !== 'line') for (const q of tangentFeet(pc, base)) consider(onObj({ x: q.x, y: q.y, kind: 'tan', handle }, handle));
    }
    // 블록 참조 안의 객체에도 같은 차례로(772차 — 전에는 맨 위의 객체뿐)
    if (e.type !== 'INSERT' || !(tan || modes.has('cen') || modes.has('gcen'))) continue;
    let one: { of: object; by?: object; t: OnPiece | null } | null = null;
    for (const x of innerNear(doc, picker, handle, p, aperture, slack)) {
      const { of, pc } = x;
      /** 테두리로 잡는 중심. 자르기로 보이지 않는 자리면 잡지 않는다 */
      const rim = (kind: 'cen' | 'gcen', c: Vec3 | null): void => {
        const q = c && placedAt(x, c);
        if (q && seenOn(x, q)) considerAt({ ...q, kind, handle, trail: x.trail }, aperture * 0.5);
      };
      if (modes.has('cen')) rim('cen', centerOf(of.e, of.m));
      if (modes.has('gcen')) rim('gcen', (of.gcen ??= geometricCenter(of.e, of.m)));
      if (!tan) continue;
      if (!ctx?.deferTan) {
        if (pc.k !== 'line') for (const q of tangentFeet(pc, base!)) if (seenOn(x, q)) consider(onObj({ x: q.x, y: q.y, kind: 'tan', handle }, x));
        continue;
      }
      // 한 객체에서 하나: 조각은 객체의 차례로 온다
      if (one && (one.of !== of || one.by !== x.by)) {
        later(one.t, handle);
        one = null;
      }
      one ??= { of, by: x.by, t: null };
      if (pc.k === 'line' && !ctx.deferTanLines) continue;
      const t = deferredOn(pc, p);
      one.t = closer(one.t, t && !seenOn(x, t.q) ? { q: x.q, d: x.d, piece: pc } : t);
    }
    if (one) later(one.t, handle);
  }
  // PDF 밑그림의 선(765차). 도면 객체 뒤에 넣어, 같은 자리면 도면 객체의 점이 이긴다
  const underSegs: number[] = [];
  const under = underlayPieces(doc, picker, cands.map((c) => c.handle), p, aperture, underSegs);
  for (const u of under) {
    for (const s of u.points) {
      consider(s);
      if (s.kind === 'cen' && u.rim) considerAt({ ...s }, aperture * 0.5);
    }
    const { pc } = u;
    if (!tan || !u.segs.length || (pc.k === 'line' && !ctx?.deferTanLines)) continue;
    if (ctx?.deferTan) {
      const t = deferredOn(pc, p);
      const q = t && !seenOn(u, t.q) ? nearestShown(u, p, aperture) : null;
      later(t && !seenOn(u, t.q) ? q && { q, d: Math.hypot(q.x - p.x, q.y - p.y), piece: pc } : t);
    } else if (pc.k !== 'line') for (const q of tangentFeet(pc, base!)) if (seenOn(u, q)) consider(onObj({ x: q.x, y: q.y, kind: 'tan' }, u));
  }
  if (modes.has('ext') && ctx?.ext?.length) {
    // 두 연장의 교점이 조준창 안이면 한 연장 위의 점보다 먼저(객체 스냅 추적과 같다 — 756차). 가장 가까운 연장의 자리를 차지한다
    const xs = extSnaps(ctx.ext, p, aperture);
    const least = Math.min(...xs.map((s) => Math.hypot(s.x - p.x, s.y - p.y)));
    for (const { cross, ...s } of xs) considerAt(s, cross ? least : Math.hypot(s.x - p.x, s.y - p.y));
  }
  if (modes.has('par') && base && ctx?.par?.length) for (const s of parSnaps(base, ctx.par, p, aperture)) consider(s);
  const needSegs = modes.has('int') || modes.has('nea') || (modes.has('per') && base);
  if (needSegs) {
    // 선분마다 그 객체(교차점·근처점·수직의 Z를 구한다 — 후보가 정해진 뒤 앞의 것만)
    const owners: string[] = [];
    const segs = picker.segmentsNear(p.x, p.y, aperture, 800, owners);
    if (slack) farSegments(doc, picker, p, aperture, slack, segs, owners);
    const n = segs.length / 4;
    const own = (i: number) => (owners.length === n ? owners[i] : undefined);
    // 755차: 선분이 놓인 곡선 조각으로 셈한다(전에는 화면의 꺾은선 — 원과의 교차점이 현 위, 원에 내린 수선은 거의 잡히지 않았다). 조각이 없는 것은 선분 그대로
    const { pieces, raw, eps } = nearShapes(doc, picker, segs, owners, p, aperture);
    const lines = raw.map((i) => rawPiece(segs, i, own(i) ?? ''));
    const drawnOn = (handle: string, q: Pt) => (slack && handle ? drawnAt(picker, handle, q, slack) : null);
    // 밑그림의 현을 화면의 선분 뒤에 잇는다
    for (const v of underSegs) segs.push(v);
    for (const u of under) if (u.segs.length) pieces.push({ ...u, segs: u.segs.map((i) => i + n) });
    if (modes.has('int') && segs.length > 4) {
      const all = [...pieces, ...lines];
      for (let i = 0; i < pieces.length; i++) {
        const A = pieces[i]!;
        for (let j = i + 1; j < all.length; j++) {
          const B = all[j]!;
          const hits = crossings(segs, A, B, eps);
          // 잘려 보이지 않는 교점은 그려진 자리를 가른 뒤에 뺀다(765차 — 먼저 빼면 그 자리가 멀리 있는 다른 교점의 것이 되었다)
          const drawn = slack && hits.length ? drawnCrossings(segs, A, B, hits) : [];
          hits.forEach((q, k) => {
            if (seenOn(A, q) && seenOn(B, q)) consider(onObj({ ...q, kind: 'int' }, A, B), drawn[k] ?? null);
          });
        }
        for (const q of selfCrossings(segs, A)) if (seenOn(A, q)) consider(onObj({ ...q, kind: 'int' }, A, A));
      }
      for (let x = 0; x < raw.length; x++)
        for (let y = x + 1; y < raw.length; y++) {
          const i = raw[x]!;
          const j = raw[y]!;
          const q = segInter(segs, i * 4, j * 4);
          if (!q) continue;
          // 같은 꺾은선의 이어진 꼭짓점은 교차점이 아니다
          const shared =
            (Math.abs(q.x - segs[i * 4]!) < 1e-12 && Math.abs(q.y - segs[i * 4 + 1]!) < 1e-12) ||
            (Math.abs(q.x - segs[i * 4 + 2]!) < 1e-12 && Math.abs(q.y - segs[i * 4 + 3]!) < 1e-12);
          const shared2 =
            (Math.abs(q.x - segs[j * 4]!) < 1e-12 && Math.abs(q.y - segs[j * 4 + 1]!) < 1e-12) ||
            (Math.abs(q.x - segs[j * 4 + 2]!) < 1e-12 && Math.abs(q.y - segs[j * 4 + 3]!) < 1e-12);
          if (shared && shared2) continue;
          consider(onObj({ ...q, kind: 'int' }, own(i), own(j)));
        }
    }
    if (modes.has('per') && base) {
      for (const A of pieces) for (const q of perpendicularFeet(A.pc, base, p, A.ts)) if (seenOn(A, q)) consider(onObj({ ...q, kind: 'per' }, A), drawnOn(A.handle, q));
      for (const l of lines) for (const q of perpendicularFeet(l.pc, base, p)) consider(onObj({ ...q, kind: 'per' }, l));
    }
    if (modes.has('nea') && !found.length) {
      for (const A of pieces) {
        if (!A.handle) continue;
        const q = nearestSeen(segs, A, p);
        consider(onObj({ ...q, kind: 'nea' }, A), drawnOn(A.handle, q));
      }
      for (const u of under) {
        const q = u.segs.length ? nearestShown(u, p, aperture) : null;
        if (q) consider(onObj({ x: q.x, y: q.y, kind: 'nea' }, u));
      }
      for (const l of lines) consider(onObj({ ...pieceNearest(l.pc, p).p, kind: 'nea' }, l));
    }
  }
  if (modes.has('app')) {
    // 가상 교차점: 근처 객체의 곡선을 늘린 것(선 → 무한선, 호 → 원, 타원호 → 타원)끼리의 정확한 교점(snap-app.ts)
    for (const q of apparentSnaps(doc, picker, p, aperture)) consider({ x: q.x, y: q.y, kind: 'app', handle: q.handle, handle2: q.handle2 });
  }
  // 알맞은 차례(점수가 같으면 먼저 찾은 것), 같은 자리는 하나만. Tab으로 돌 후보는 앞의 MAX_CYCLE개면 된다(촘촘한 해치 위에서도 가볍게)
  found.sort((a, b) => a.score - b.score);
  const out: RawSnap[] = [];
  const eps = aperture * 1e-6;
  const ofDim = (s: RawSnap) => !!s.dim;
  for (const { s, score } of found) {
    if (out.length >= MAX_CYCLE) break;
    const was = keepSnap(out, s, eps, ofDim);
    if (was) scores?.set(s, scores.get(was) ?? score);
  }
  for (const s of out) {
    const { trail } = s;
    if (trail) s.on = [trailPath(s.handle, trail)!];
    delete s.trail;
    delete s.dim;
    const hs = objs.get(s);
    if (!hs) continue;
    const of = hs.map((h) => (typeof h === 'object' ? h : { handle: h ?? '', trail: undefined, z: undefined }));
    const on = of.map((h) => trailPath(h.handle, h.trail));
    if (on.every((x): x is string[] => x !== null)) s.on = on;
    const zs = of.map((h) => {
      if (h.z) return h.z(s);
      const e = h.handle ? picker.entity(h.handle) : undefined;
      return e ? entityZAt(e, s) : undefined;
    });
    // 교차점은 두 객체가 그 자리에서 같은 Z를 지날 때만(3D에서도 만날 때). 평면도에서만 겹치면 Z 없이(지금 고도 — 전과 같다)
    const z = zs.length >= 2 ? intersectionZ(zs[0], zs[1]) : zs[0];
    if (z !== undefined) s.z = z;
  }
  return out;
}
