/**
 * 절단·경계 모서리: 어떤 객체든 평면도 조각 목록으로(블록 참조·치수는 분해한 그림, 지시선·여러 줄·면은 선분).
 * EDGEMODE = 1이면 모서리를 자연스럽게 연장한다(선 → 무한선, 호 → 원, 타원호 → 타원, 열린 폴리선 → 끝 세그먼트의 연장).
 */
import { EDGE_DEPTH_LIMIT, type ExpandBudget, expandBudget, minsertGrid, spendExpand } from '../../core/limits';
import { pushAll } from '../../core/arrays';
import type { BlockDef, CadDocument, Entity, InsertEntity, Vec2 } from '../../core/model';
import { tableKey } from '../../core/model';
import { type ArcPiece, type EllPiece, type LinePiece, type Piece, pathBox, pieceAt, pieceBox, pieceTangent } from './curve';
import { type Affine, type Box, TAU, add, affApply, affMul, affRotate, affScale, affTranslate, boxValid, emptyBox, growBox, sub } from './math';
import { entityPath } from './path';
import { planProj } from './ocs';
import { explodeCost, explodeEntity } from './explode';
import { textOutline } from './textjust';
import { drawnTextHeight } from '../../text/layout';
import { leaderVertices } from '../../core/flat3';

function segs(points: Vec2[], closed: boolean): LinePiece[] {
  const out: LinePiece[] = [];
  const n = points.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    if (Math.hypot(b.x - a.x, b.y - a.y) > 0) out.push({ k: 'line', a, b });
  }
  return out;
}

/**
 * 객체의 모서리 조각(평면도 WCS). 블록 참조·치수는 펼침 몫(budget — 부를 때마다 새로, 기본 + 도면 객체 수) 안에서만 분해하고,
 * 몫을 넘는 참조는 모서리를 내지 않는다(budget.cut)
 */
export function edgePieces(e: Entity, doc?: CadDocument, depth = 0, budget?: ExpandBudget): Piece[] {
  const path = entityPath(e);
  if (path) return path.pieces.map((p) => ({ ...p }));
  switch (e.type) {
    case 'INSERT':
    case 'DIMENSION':
    case 'ACAD_TABLE':
    case 'MULTILEADER': {
      if (!doc || depth > EDGE_DEPTH_LIMIT) return [];
      const bud = budget ?? expandBudget(doc.entityIndex.size);
      if (!spendExpand(bud, explodeCost(e, doc))) return [];
      const r = explodeEntity(e, doc, true);
      const out: Piece[] = [];
      for (const c of r.add ?? []) if (c.type !== 'TEXT' && c.type !== 'MTEXT' && c.type !== 'ATTDEF' && c.type !== 'POINT') pushAll(out, edgePieces(c, doc, depth + 1, bud));
      return out;
    }
    case 'LEADER':
      return segs(
        leaderVertices(e).map((v) => ({ x: v.x, y: v.y })),
        false,
      );
    case 'MLINE': {
      const out: Piece[] = [];
      const nEl = e.elementCount || e.vertices[0]?.elements.length || 0;
      for (let k = 0; k < nEl; k++) {
        const pts = e.vertices.map((v) => {
          const d = v.elements[k]?.params[0] ?? 0;
          return { x: v.position.x + v.miter.x * d, y: v.position.y + v.miter.y * d };
        });
        pushAll(out, segs(pts, (e.flags & 2) !== 0));
      }
      return out;
    }
    case 'SOLID':
    case 'TRACE': {
      const P = planProj(e.extrusion, e.points[0].z);
      const q = e.points.map((p) => affApply(P, p));
      return segs([q[0]!, q[1]!, q[3]!, q[2]!], true);
    }
    case '3DFACE':
      return segs(
        e.points.map((p) => ({ x: p.x, y: p.y })),
        true,
      );
    case 'IMAGE':
    case 'WIPEOUT': {
      let bnd = e.clipBoundary.map((p) => ({ x: p.x, y: p.y }));
      if (!e.clipping || bnd.length < 2)
        bnd = [
          { x: -0.5, y: -0.5 },
          { x: e.imageSize.x - 0.5, y: -0.5 },
          { x: e.imageSize.x - 0.5, y: e.imageSize.y - 0.5 },
          { x: -0.5, y: e.imageSize.y - 0.5 },
        ];
      else if (bnd.length === 2) {
        const [a, b] = bnd as [Vec2, Vec2];
        bnd = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
      }
      // 픽셀 좌표의 원점은 이미지 왼쪽 위(y 아래로)
      const u = e.uVector;
      const v = e.vVector;
      const H = e.imageSize.y;
      const w = bnd.map((p) => ({ x: e.insert.x + u.x * (p.x + 0.5) + v.x * (H - 0.5 - p.y), y: e.insert.y + u.y * (p.x + 0.5) + v.y * (H - 0.5 - p.y) }));
      return segs(w, true);
    }
    case 'VIEWPORT': {
      const c = e.center;
      const w = e.width / 2;
      const h = e.height / 2;
      return segs(
        [
          { x: c.x - w, y: c.y - h },
          { x: c.x + w, y: c.y - h },
          { x: c.x + w, y: c.y + h },
          { x: c.x - w, y: c.y + h },
        ],
        true,
      );
    }
    case 'REGION':
    case '3DSOLID':
    case 'BODY': {
      const out: Piece[] = [];
      for (const w of e.wires ?? []) pushAll(out, segs(w.map((p) => ({ x: p.x, y: p.y })), false));
      return out;
    }
    default:
      return [];
  }
}

const TEXT_EDGES = new Set(['TEXT', 'MTEXT', 'ATTRIB', 'ATTDEF']);

/** 조각의 나머지(호 → 원의 나머지, 타원호 → 타원의 나머지) */
export function complement(p: ArcPiece | EllPiece): Piece {
  if (p.k === 'arc') {
    const sg = p.sw >= 0 ? 1 : -1;
    return { k: 'arc', c: p.c, r: p.r, a0: p.a0 + p.sw, sw: sg * (TAU - Math.abs(p.sw)) };
  }
  const sg = p.dt >= 0 ? 1 : -1;
  return { k: 'ell', c: p.c, u: p.u, v: p.v, t0: p.t0 + p.dt, dt: sg * (TAU - Math.abs(p.dt)) };
}

/** 모서리 목록(연장 포함) */
export function edgeSet(e: Entity, doc: CadDocument | undefined, extend: boolean, budget?: ExpandBudget): Piece[] {
  // 문자는 글자 상자가 절단·경계 모서리다(AutoCAD TRIM·EXTEND와 같다 — 스냅·교점에는 쓰지 않는다)
  if (TEXT_EDGES.has(e.type)) {
    const box = doc ? textOutline(e, doc) : null;
    return box ? segs(box, true) : [];
  }
  const base = edgePieces(e, doc, 0, budget);
  if (!extend) return base;
  const path = entityPath(e);
  if (!path || path.closed || !path.pieces.length) return base;
  const out = [...base];
  const first = path.pieces[0]!;
  const last = path.pieces[path.pieces.length - 1]!;
  const extendEnd = (p: Piece, atStart: boolean) => {
    if (p.k === 'line') {
      if (p.inf0 || p.inf1) return;
      const pt = atStart ? p.a : p.b;
      const d = sub(p.b, p.a);
      const dir = atStart ? { x: -d.x, y: -d.y } : d;
      out.push({ k: 'line', a: pt, b: add(pt, dir), inf1: true });
    } else if (p.k === 'arc' || p.k === 'ell') {
      out.push(complement(p));
    } else {
      // 스플라인: 끝 접선 방향 반직선
      const t = atStart ? 0 : 1;
      const pt = pieceAt(p, t);
      const tg = pieceTangent(p, t);
      const dir = atStart ? { x: -tg.x, y: -tg.y } : tg;
      out.push({ k: 'line', a: pt, b: add(pt, dir), inf1: true });
    }
  };
  if (path.pieces.length === 1 && (first.k === 'arc' || first.k === 'ell')) {
    out.push(complement(first));
    return out;
  }
  extendEnd(first, true);
  extendEnd(last, false);
  return out;
}

// ---------------------------------------------------------------------------
// 모서리 범위(절단 모서리 미리 거르기)
// ---------------------------------------------------------------------------

const blockBoxCache = new WeakMap<BlockDef, { ents: Entity[]; box: Box | null }>();

/** 블록 정의 모서리의 범위(블록 좌표). 블록 정의마다 기억하고, 내용 객체가 하나라도 바뀌면 다시 구한다 */
function blockEdgeBox(b: BlockDef, doc: CadDocument, depth: number): Box | null {
  const c = blockBoxCache.get(b);
  if (c && c.ents.length === b.entities.length && c.ents.every((x, i) => x === b.entities[i])) return c.box;
  const box = emptyBox();
  for (const e of b.entities) {
    // 블록 안 문자는 블록 참조의 모서리가 아니다(edgePieces)
    if (TEXT_EDGES.has(e.type)) continue;
    const eb = edgeBox(e, doc, depth + 1);
    if (eb === 'inf' || !eb) continue;
    growBox(box, eb.minX, eb.minY);
    growBox(box, eb.maxX, eb.maxY);
  }
  const out = boxValid(box) ? box : null;
  blockBoxCache.set(b, { ents: [...b.entities], box: out });
  return out;
}

/** 블록 좌표 → 평면도 변환: 다중 삽입은 분해가 펼치는 칸(minsertGrid)의 네 모서리 칸. 블록 상자를 옮겨 참조 범위를 구할 때 쓴다 */
export function insertCornerMats(e: InsertEntity, b: BlockDef): Affine[] {
  const P = planProj(e.extrusion, e.insert.z);
  const { rows, cols } = minsertGrid(e);
  const mats: Affine[] = [];
  for (const r of rows > 1 ? [0, rows - 1] : [0])
    for (const c of cols > 1 ? [0, cols - 1] : [0])
      mats.push(
        affMul(
          P,
          affMul(
            affTranslate(e.insert.x, e.insert.y),
            affMul(affRotate(e.rotation), affMul(affTranslate(c * e.columnSpacing, r * e.rowSpacing), affMul(affScale(e.scale.x || 1, e.scale.y || 1), affTranslate(-b.basePoint.x, -b.basePoint.y)))),
          ),
        ),
      );
  return mats;
}

/** 상자를 변환들로 옮긴 범위 */
export function mapBox(b: Box, mats: Affine[]): Box {
  const out = emptyBox();
  for (const m of mats)
    for (const [x, y] of [
      [b.minX, b.minY],
      [b.maxX, b.minY],
      [b.maxX, b.maxY],
      [b.minX, b.maxY],
    ] as const) {
      const q = affApply(m, { x, y });
      growBox(out, q.x, q.y);
    }
  return out;
}

/** 객체 모서리의 평면도 범위(무한선은 'inf', 모서리가 없으면 null). 정확한 모서리를 만들기 전에 거르는 데 쓴다 */
export function edgeBox(e: Entity, doc?: CadDocument, depth = 0): Box | 'inf' | null {
  const path = entityPath(e);
  if (path) {
    if (e.type === 'XLINE' || e.type === 'RAY') return 'inf';
    return pathBox(path);
  }
  if (doc && depth <= EDGE_DEPTH_LIMIT && (e.type === 'INSERT' || e.type === 'DIMENSION')) {
    const b = doc.blocks.get(tableKey(e.block));
    if (!b) return null;
    const bb = blockEdgeBox(b, doc, depth);
    if (!bb) return null;
    if (e.type === 'DIMENSION') {
      let A: Affine = planProj(e.extrusion, 0);
      const ip = e.insertPoint;
      if (ip && (ip.x || ip.y)) A = affMul(affTranslate(ip.x, ip.y), A);
      return mapBox(bb, [A]);
    }
    return mapBox(bb, insertCornerMats(e, b));
  }
  // 문자: 글자를 배치하지 않고 넉넉한 범위로 거른다(정확한 상자는 edgeSet이 만든다)
  if (e.type === 'TEXT' || e.type === 'ATTRIB' || e.type === 'ATTDEF' || e.type === 'MTEXT') {
    // 높이 0·음수는 그리기처럼 대신 높이(548차 — 전에는 2.5라 마지막 높이가 크면 그린 글이 상자 밖)
    const h = drawnTextHeight(e.height, doc?.textStyles.get(tableKey(e.style)));
    const n = e.text.length + ('tag' in e ? e.tag.length : 0) + 4;
    const wf = 'widthFactor' in e && e.widthFactor > 0 ? e.widthFactor : 1;
    const far = 'alignPoint' in e && e.alignPoint ? Math.hypot(e.alignPoint.x - e.insert.x, e.alignPoint.y - e.insert.y) : 0;
    const R = far + h * n * Math.max(1, wf) * 1.5 + (e.type === 'MTEXT' ? e.width * 2 : 0);
    return { minX: e.insert.x - R, minY: e.insert.y - R, maxX: e.insert.x + R, maxY: e.insert.y + R };
  }
  const box = emptyBox();
  for (const pc of edgePieces(e, doc, depth)) {
    if (pc.k === 'line' && (pc.inf0 || pc.inf1)) return 'inf';
    const pb = pieceBox(pc);
    growBox(box, pb.minX, pb.minY);
    growBox(box, pb.maxX, pb.maxY);
  }
  return boxValid(box) ? box : null;
}

export function boxesOverlap(a: Box, b: Box, pad = 0): boolean {
  return a.minX <= b.maxX + pad && b.minX <= a.maxX + pad && a.minY <= b.maxY + pad && b.minY <= a.maxY + pad;
}
