/**
 * EXPLODE: 한 단계 분해.
 * - INSERT(MINSERT 격자 포함): 블록 내용을 참조 변환으로 옮긴다. 도면층 0·ByBlock 특성은 그대로 둔다(AutoCAD와 같다).
 *   옮길 수 없는 내용(원본 ACIS 자료가 있는 영역·3D 솔리드, 모르는 객체 등)이 있으면 분해하지 않고 그 까닭을 돌려준다(163차 — 버리지 않는다).
 *   속성은 ExplodeAttribs가 정한다 — EXPLODE는 속성 값을 지우고 블록 정의의 ATTDEF를 다시 보이고, BURST·조회는 현재 값을 담은
 *   TEXT(여러 줄 속성은 MTEXT)로 남기며 상수가 아닌 ATTDEF는 버린다.
 * - LWPOLYLINE·2D POLYLINE → LINE·ARC(폭은 버리고 OCS는 그대로), 3D POLYLINE → LINE, 메시·폴리페이스·MESH → 3DFACE.
 * - DIMENSION·ACAD_TABLE → 블록 그림, LEADER·MULTILEADER → 선·화살촉·문자·블록, MTEXT → 줄마다 TEXT,
 *   무늬 HATCH → LINE, MLINE → LINE, TOLERANCE → 틀 선 + MTEXT.
 */
import type {
  AcisCurve,
  AcisEntity,
  AttribEntity,
  CadDocument,
  Entity,
  FaceEntity,
  HatchEntity,
  InsertEntity,
  LeaderEntity,
  MLeaderEntity,
  MLineEntity,
  MLineStyleObject,
  MTextEntity,
  PolylineEntity,
  TextEntity,
  ToleranceEntity,
  Vec2,
  Vec3,
} from '../../core/model';
import { pushAll } from '../../core/arrays';
import { BYBLOCK, normalizeHandle, recordBlockMap, tableKey } from '../../core/model';
import { minsertGrid } from '../../core/limits';
import { polyLocs, polyVertices } from '../../core/polyverts';
import { bulgeArc, interpolateFitPoints } from '../../geom/curves';
import { drawnDimVars } from '../../app/inquiry';
import { builtinArrow } from '../../render/arrows';
import { hatchLoops, hatchRings, patternSegments, userPattern } from '../../render/hatch';
import { ringsCross } from '../../render/hatchcover';
import { drawnTextHeight } from '../../text/layout';
import { type Affine, affApply, affMul, affRotate, affScale, affTranslate, normAngle, norm3, cross3 } from './math';
import { arcFrom, cloneEntity, freshEntity, inherit, lineFrom, makeEllipse, makeSpline, polyVerts } from './path';
import { lwCount } from '../../core/lwpoly';
import { isNaturalExt, isPlanarExt, ocsToWcs, planProj, planZ, wcsToOcs } from './ocs';
import { transformEntity } from './transform';
import { type EditResult, MSG, type TransformOptions, allocBlockName } from './types';
import { dropExplodeSources, mapBlockContents } from './xannot';
import { drawOrder } from '../draworder';
import { metrics, mtextDir } from './xtext';
import { mlineDrawing } from '../mline/draw';
import { toleranceLayout } from '../annot/tolerance';
import { type Nurbs, domain, normalizeNurbs, subNurbs } from './nurbs';
import { explodeArcText } from '../textools/arctext';
import { meshFaces, meshVertices } from '../../core/meshdata';
import { leaderVertices } from '../../core/flat3';
import { annotativeSource, plainExplodedParts } from '../annoscale/xdata';
import { columnWrapWidth, memberColumnWidths } from '../util/mtextcols';
import { generateDimensionGeometry } from '../dim/generate';

/**
 * 한 단계 분해가 만드는 객체 수의 어림(펼침 몫을 미리 셀 때): 블록 참조는 블록 내용 × 칸 + 속성, 치수·표는 블록 내용.
 * 블록을 펼치지 않는 객체는 1이다(자기 자료만큼만 만든다)
 */
export function explodeCost(e: Entity, doc: CadDocument): number {
  if (e.type !== 'INSERT' && e.type !== 'DIMENSION' && e.type !== 'ACAD_TABLE') return 1;
  const n = (e.block ? doc.blocks.get(tableKey(e.block))?.entities.length : 0) ?? 0;
  if (e.type !== 'INSERT') return Math.max(1, n);
  const { rows, cols } = minsertGrid(e);
  return Math.max(1, rows * cols * n + e.attribs.length);
}

/**
 * 블록 참조의 속성을 분해 결과에 어떻게 남길지(123차).
 * - `definitions`: EXPLODE와 분해해 넣기 — Autodesk EXPLODE 도움말 "속성이 든 블록을 분해하면 속성 값을 지우고 속성 정의를 다시 보인다",
 *   블록 팔레트의 분해 옵션은 넣을 때 그 구성 요소로 분해한다. 블록 정의의 ATTDEF(상수 포함)를 참조 변환으로 옮기고 참조의 속성은 버린다.
 * - `values`: BURST(Express Tools 도움말 — 속성 값을 문자로)와 도면을 바꾸지 않는 조회(범위·모서리 — 보이는 그림) — 속성은 현재 값의 문자,
 *   상수 ATTDEF는 문자, 상수가 아닌 ATTDEF는 버린다(122차까지 EXPLODE도 이 꼴이었다).
 */
export type ExplodeAttribs = 'definitions' | 'values';

/**
 * 객체를 한 단계 분해한다. partial은 도면을 바꾸지 않는 조회(범위, 모서리)용으로, 다중 삽입이 칸 한도를 넘어도 한도까지 펼친다.
 * 편집은 잘린 칸을 잃으므로 거부하고 원본을 남긴다. 블록 내용에 옮길 수 없는 객체가 있어도 같다(163차 — 그 객체를 잃지 않게).
 * 결과는 주석 객체가 아니다(120차 — plainExplodedParts). 주석 객체의 어느 축척 표현을 분해할지는 부르는 쪽이 고른다(explodeView).
 */
export function explodeEntity(e: Entity, doc: CadDocument, partial = false, attribs: ExplodeAttribs = 'values'): EditResult {
  const r = explodeOnce(e, doc, partial, attribs);
  if (partial || !r.add?.length) return r;
  // 문자가 나올 수 없는 원본(폴리선·메시·해치 무늬·여러 줄 …)은 이어받은 주석 표지만 보면 된다 — 표지는 확장 데이터에 있다
  // (큰 도면 EXPLODE의 조각 대부분이 폴리선 조각이라 조각마다 보지 않는다)
  const text = TEXT_SOURCES.has(e.type);
  const anno = (text || !!e.xdata) && annotativeSource(doc, e);
  if (text || anno) plainExplodedParts(doc, r.add, anno);
  // 바깥이 주석 객체면 조각은 지금 표현뿐 — 안쪽 객체의 축척 표현을 들고 오지 않는다(688차, EXPLODE 도움말 「Other scale representations are removed.」)
  if (anno) dropExplodeSources(r.add);
  return r;
}

/** 분해 결과에 문자(TEXT·MTEXT·속성 문자)가 나올 수 있는 종류 */
const TEXT_SOURCES = new Set(['INSERT', 'DIMENSION', 'ACAD_TABLE', 'MTEXT', 'MULTILEADER', 'TOLERANCE', 'ARCALIGNEDTEXT']);

function explodeOnce(e: Entity, doc: CadDocument, partial: boolean, attribs: ExplodeAttribs): EditResult {
  const done = (add: Entity[], extra: Partial<EditResult> = {}): EditResult => (add.length ? { remove: e.handle ? [e.handle] : [], add, ...extra } : { message: MSG.cannotExplode });
  switch (e.type) {
    case 'INSERT':
      return explodeInsert(e, doc, partial, attribs);
    case 'LWPOLYLINE':
      return done(explodeBulges(e, e.verts, lwCount(e), e.closed, e.elevation));
    case 'POLYLINE':
      return done(explodePolyline(e));
    case 'MESH': {
      const out: Entity[] = [];
      const mv = meshVertices(e);
      for (const f of meshFaces(e)) out.push(...faceEntities(e, f.map((i) => mv[i]!).filter(Boolean), f.map(() => true)));
      return done(out);
    }
    case 'DIMENSION': {
      const b = e.block ? doc.blocks.get(tableKey(e.block)) : undefined;
      const strip = !isNaturalExt(e.extrusion);
      const opt = { mirrorText: true, exact: true, mirrorHatch: true, dz: planZ(e.extrusion, e.textMid.z) };
      if (!b || !b.entities.length) {
        // 608차: 치수 블록이 없는(또는 빈) 치수(다른 프로그램이 만든 DXF 등)는 그리기(render/build.ts `dimension`)처럼 치수를 만들 때와
        // 같은 생성기로 지은 객체로 분해한다 — 전에는 그림은 보이는데 「분해할 수 없음」이었다. 옮김도 그리기처럼 OCS·글 고도만(삽입점
        // 옮김 없음), 도면에 없는 기본 화살촉 블록은 그리기가 장면에만 두던 것을 결과 블록으로 넣는다. 생성기가 못 지으면 전과 같다
        let geo: ReturnType<typeof generateDimensionGeometry> | null = null;
        try {
          geo = generateDimensionGeometry(doc, e);
        } catch {
          geo = null;
        }
        if (!geo?.entities.length) return { message: MSG.cannotExplode };
        const r = mapBlockContents(geo.entities, planProj(e.extrusion, e.textMid.z), doc, opt, strip);
        const blocks = [...r.blocks];
        for (const ab of geo.arrowBlocks)
          if (!doc.blocks.has(tableKey(ab.name))) blocks.push({ name: ab.name, handle: '', recordHandle: '', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: ab.entities });
        // 609차: 정의점 POINT가 놓이는 정의점 도면층이 도면에 없으면 결과에 이름을 실어 호출한 쪽이 치수 명령처럼 만든다
        // (전에는 분해 뒤 도면층 표에 없는 Defpoints를 가리켜 DXF로 저장해도 그대로였다)
        const dp = geo.defpointsLayer && !doc.layers.has(tableKey(geo.defpointsLayer)) ? { defpointsLayer: geo.defpointsLayer } : {};
        return done(r.ents, blocks.length ? { blocks, ...dp } : dp);
      }
      let A: Affine = planProj(e.extrusion, e.textMid.z);
      const ip = e.insertPoint;
      if (ip && (ip.x || ip.y)) A = affMul(affTranslate(ip.x, ip.y), A);
      const r = mapBlockContents(b.entities, A, doc, opt, strip);
      return done(r.ents, r.blocks.length ? { blocks: r.blocks } : {});
    }
    case 'ACAD_TABLE': {
      const b = doc.blocks.get(tableKey(e.block));
      if (!b) return { message: MSG.cannotExplode };
      const ang = Math.atan2(e.direction.y, e.direction.x);
      const local = affMul(affTranslate(e.insert.x, e.insert.y), affMul(affRotate(ang), affMul(affScale(e.scale.x || 1, e.scale.y || 1), affTranslate(-b.basePoint.x, -b.basePoint.y))));
      const A = affMul(planProj(e.extrusion, 0), local);
      const r = mapBlockContents(b.entities, A, doc, { mirrorText: true, exact: true, mirrorHatch: true, dz: planZ(e.extrusion, e.insert.z) }, false);
      return done(r.ents, r.blocks.length ? { blocks: r.blocks } : {});
    }
    case 'LEADER':
      return done(explodeLeader(e, doc));
    case 'MULTILEADER':
      return done(explodeMLeader(e, doc));
    case 'MTEXT':
      return done(mtextToTexts(e, doc));
    case 'HATCH':
    case 'MPOLYGON':
      return explodeHatch(e);
    case 'MLINE':
      return done(explodeMLine(e, doc));
    case 'TOLERANCE':
      return done(explodeTolerance(e, doc));
    case 'ARCALIGNEDTEXT':
      return explodeArcText(e);
    case 'REGION':
    case '3DSOLID':
    case 'BODY': {
      // 원본 ACIS 자료가 있으면 보이는 선 조각으로 바꾸고 원본을 지우지 않는다(형상을 잃는다). REGION은 모서리 곡선을 정확히 알면 AutoCAD처럼
      // 선·원·호·타원·스플라인으로, 3D 솔리드·바디는 거절한다(면을 영역·바디로 나누려면 ACIS 형상을 새로 만들어야 한다)
      const acis = !!((e.raw && e.raw.length) || e.dwgRaw || e.sat);
      if (e.type === 'REGION' && e.acisCurves?.length) {
        const out = regionCurves(e);
        if (out) return done(out);
        if (acis) return { message: MSG.regionExplode };
      }
      if (acis) return { message: e.type === 'REGION' ? MSG.regionExplode : MSG.solidExplode };
      const out: Entity[] = [];
      for (const w of e.wires ?? []) for (let i = 1; i < w.length; i++) out.push(line3(e, w[i - 1]!, w[i]!));
      return done(out);
    }
    default:
      return { message: MSG.cannotExplode };
  }
}

/**
 * REGION 모서리의 정확한 곡선 → 선·원·호·타원·스플라인(AutoCAD EXPLODE와 같다). 모든 모서리가 XY 평면(같은 Z)의 알려진 곡선일 때만,
 * 아니면 null
 */
function regionCurves(e: AcisEntity): Entity[] | null {
  const curves = e.acisCurves ?? [];
  if (!curves.length || curves.some((c) => !c)) return null;
  const zs: number[] = [];
  for (const c of curves as AcisCurve[]) {
    if (c.k === 'line') zs.push(c.a.z, c.b.z);
    else if (c.k === 'ell') {
      if (Math.abs(c.u.z) > 1e-9 * Math.hypot(c.u.x, c.u.y) || Math.abs(c.v.z) > 1e-9 * Math.hypot(c.v.x, c.v.y)) return null;
      zs.push(c.c.z);
    } else for (const p of c.ctrl) zs.push(p.z); // 조정점 수는 곡선을 따른다(펼치지 않는다 — 111차)
  }
  const z = zs[0] ?? 0;
  if (zs.some((v) => Math.abs(v - z) > 1e-9 * Math.max(1, Math.abs(z)))) return null;
  const out: Entity[] = [];
  for (const c of curves as AcisCurve[]) {
    if (c.k === 'line') {
      out.push(line3(e, c.a, c.b));
      continue;
    }
    if (c.k === 'ell') {
      const ul = Math.hypot(c.u.x, c.u.y);
      const vl = Math.hypot(c.v.x, c.v.y);
      const dt = c.s1 - c.s0;
      const full = Math.abs(Math.abs(dt) - 2 * Math.PI) < 1e-9;
      const circle = Math.abs(ul - vl) <= 1e-9 * Math.max(ul, vl) && Math.abs(c.u.x * c.v.x + c.u.y * c.v.y) <= 1e-9 * ul * vl;
      if (circle) {
        const center = { x: c.c.x, y: c.c.y, z };
        if (full) {
          out.push({ type: 'CIRCLE', ...inherit(e), center, radius: ul } as Entity);
          continue;
        }
        // 호는 반시계: 매개변수 틀(u × v)이 시계 방향이면 큰 쪽 → 작은 쪽(어느 방향으로 따라가든 같은 점들이다)
        const at = (t: number) => Math.atan2(c.u.y * Math.cos(t) + c.v.y * Math.sin(t), c.u.x * Math.cos(t) + c.v.x * Math.sin(t));
        const ccw = c.u.x * c.v.y - c.u.y * c.v.x > 0;
        const [a0, a1] = ccw ? [at(Math.min(c.s0, c.s1)), at(Math.max(c.s0, c.s1))] : [at(Math.max(c.s0, c.s1)), at(Math.min(c.s0, c.s1))];
        out.push({ type: 'ARC', ...inherit(e), center, radius: ul, startAngle: normAngle(a0), endAngle: normAngle(a1) } as Entity);
        continue;
      }
      out.push(makeEllipse(e, { k: 'ell', c: { x: c.c.x, y: c.c.y }, u: { x: c.u.x, y: c.u.y }, v: { x: c.v.x, y: c.v.y }, t0: c.s0, dt }, z));
      continue;
    }
    let n: Nurbs = { degree: c.degree, knots: c.knots, ctrl: c.ctrl, ...(c.weights ? { weights: c.weights } : {}) };
    const [d0, d1] = domain(n);
    const lo = Math.min(c.s0, c.s1);
    const hi = Math.max(c.s0, c.s1);
    const whole = Math.abs(lo - d0) <= 1e-9 * Math.max(1, Math.abs(d1 - d0)) && Math.abs(d1 - hi) <= 1e-9 * Math.max(1, Math.abs(d1 - d0));
    if (!whole) n = subNurbs(n, lo, hi);
    let size = 1;
    for (const p of c.ctrl) size = Math.max(size, Math.abs(p.x), Math.abs(p.y));
    const p0 = c.ctrl[0]!;
    const p1 = c.ctrl[c.ctrl.length - 1]!;
    const closed = whole && Math.hypot(p0.x - p1.x, p0.y - p1.y) < 1e-9 * size;
    out.push(makeSpline(e, n, closed));
  }
  return out;
}

function line3(src: Entity, a: Vec3, b: Vec3): Entity {
  return lineFrom(src, { ...a }, { ...b });
}

// ---------------------------------------------------------------------------
// 블록 참조
// ---------------------------------------------------------------------------

function explodeInsert(e: InsertEntity, doc: CadDocument, partial: boolean, attribs: ExplodeAttribs): EditResult {
  const b = doc.blocks.get(tableKey(e.block));
  if (!b) return { message: '블록 정의를 찾을 수 없습니다.' };
  if (b.flags & 4) return { message: '외부 참조는 분해할 수 없습니다.' };
  const rec = doc.blockRecords.get(tableKey(e.block));
  if (rec && rec.explodable === false) return { message: '이 블록은 분해할 수 없도록 정의되어 있습니다.' };
  const P = planProj(e.extrusion, e.insert.z);
  const sx = e.scale.x || 1;
  const sy = e.scale.y || 1;
  const sz = e.scale.z || 1;
  const place = affMul(affTranslate(e.insert.x, e.insert.y), affRotate(e.rotation));
  const { rows, cols, cut } = minsertGrid(e);
  if (cut && !partial) return { message: '칸이 너무 많은 다중 삽입은 분해하지 않았습니다(원본은 그대로입니다).' };
  // 동적 블록 표현(*U)에서 가시성 상태로 숨은(60) 객체는 분해 결과에 넣지 않는다(AutoCAD와 같다)
  const dynRep = /^\*U/i.test(e.block);
  // EXPLODE(definitions)는 블록 정의의 ATTDEF를 모두 그대로 옮긴다(상수·숨김 깃발 포함 — 정의는 태그로 보인다)
  const defs = attribs === 'definitions';
  // 블록에 그리기 순서 표가 있으면 그 차례로 꺼낸다(표는 블록의 것이라 새 자리에 없다 — 764차)
  const all = drawOrder(doc, e.block, b.entities).filter((c) => (defs || !(c.type === 'ATTDEF' && !((c as AttribEntity).attFlags & 2))) && !(dynRep && c.invisible));
  const opt: TransformOptions = { mirrorText: true, exact: true, mirrorHatch: true, dz: planZ(e.extrusion, e.insert.z) - b.basePoint.z * sz };
  const blocks: NonNullable<EditResult['blocks']> = [];
  // 가로세로 축척이 다른 참조 속의 돌린 참조는 기울어져 축척과 회전으로 나타낼 수 없다 → 익명 블록 *E에 모아 같은 축척으로 참조하고, 그런 것뿐이면
  // 분해하지 않는다(757차 — EXPLODE 도움말 「collected into an anonymous block (named with a "*E" prefix)」. 전에는 가장 가까운 축척·회전으로 바꿔 그림이 틀어졌다)
  const lin = affMul(P, affMul(affRotate(e.rotation), affScale(sx, sy)));
  const skewed = partial || Math.abs(sx) === Math.abs(sy) ? [] : all.filter((c) => c.type === 'INSERT' && transformEntity(c, lin, doc, opt).message === MSG.shear);
  if (skewed.length && skewed.length === all.length && !e.attribs.length) return { message: MSG.cannotExplode };
  const content = skewed.length ? all.filter((c) => !skewed.includes(c)) : all;
  let rest: string | undefined;
  if (skewed.length) {
    const kept = mapBlockContents(skewed, affTranslate(0, 0), doc, {}, false);
    rest = allocBlockName(doc, '*E');
    blocks.push(...kept.blocks, { name: rest, handle: '', recordHandle: '', basePoint: { ...b.basePoint }, flags: 1, entities: kept.ents });
  }
  const out: Entity[] = [];
  let message: string | undefined;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const cell = affMul(place, affTranslate(c * e.columnSpacing, r * e.rowSpacing));
      const A = affMul(P, affMul(cell, affMul(affScale(sx, sy), affTranslate(-b.basePoint.x, -b.basePoint.y))));
      const res = mapBlockContents(
        defs ? content : content.map((x) => (x.type === 'ATTDEF' ? attdefAsText(x as AttribEntity) : x)),
        A,
        doc,
        opt,
        false,
      );
      // 옮길 수 없는 내용(원본 ACIS 자료가 있는 영역·3D 솔리드·곡면, 모르는 객체 등)은 버리지 않는다(163차, Autodesk EXPLODE 도움말 — 블록은 한 단계씩
      // 분해하고, 비균등 축척 블록에서 분해할 수 없는 객체는 *E 익명 블록으로 모아 참조하며 모두 그러면 참조를 분해하지 않는다). ACIS 형상은 새 핸들로
      // 복사하면 원본 본문을 잃어 *E 블록으로 모으지 않고(기울어지는 참조만 모은다 — 757차), 잘리는 다중 삽입처럼 거부하고 원본을 남긴다. 조회(partial)는 옮길 수 있는 내용만 본다
      if (res.lost && !partial) return { message: res.lost };
      pushAll(out, res.ents);
      pushAll(blocks, res.blocks);
      if (rest) out.push({ ...inherit(e), type: 'INSERT', block: rest, insert: { ...affApply(cell, { x: 0, y: 0 }), z: e.insert.z }, scale: { ...e.scale }, rotation: e.rotation, extrusion: e.extrusion && { ...e.extrusion }, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] });
      if (res.message && !message) message = res.message;
    }
  // 속성 → 현재 값의 문자(EXPLODE는 값을 지운다)
  if (!defs)
    for (const a of e.attribs) {
      if (a.attFlags & 1 || (dynRep && a.invisible)) continue;
      if (a.mtext) {
        out.push(freshEntity({ ...cloneEntity(a.mtext), ...inherit(a), type: 'MTEXT' } as MTextEntity));
        continue;
      }
      out.push(attribAsText(a));
    }
  const res: EditResult = { remove: e.handle ? [e.handle] : [], add: out };
  if (blocks.length) res.blocks = blocks;
  if (message) res.message = message;
  return res;
}

function attribAsText(a: AttribEntity): TextEntity {
  return {
    type: 'TEXT',
    ...inherit(a as unknown as Entity),
    insert: { ...a.insert },
    alignPoint: a.alignPoint ? { ...a.alignPoint } : undefined,
    height: a.height,
    text: a.text,
    rotation: a.rotation,
    widthFactor: a.widthFactor,
    oblique: a.oblique,
    style: a.style,
    generation: a.generation,
    halign: a.halign,
    valign: a.valign,
    extrusion: a.extrusion ? { ...a.extrusion } : undefined,
    thickness: a.thickness,
  };
}

function attdefAsText(a: AttribEntity): TextEntity {
  return attribAsText(a);
}

// ---------------------------------------------------------------------------
// 폴리선
// ---------------------------------------------------------------------------

/**
 * 볼록도 정점 → LINE·ARC(원본 OCS 유지). v는 정점 n개의 (x, y, 볼록도)를 셋씩 잇댄 값(LWPOLYLINE verts 그대로).
 * 106차 — 정점마다 객체로 풀지 않고(lwVerts) 조각은 lineFrom·arcFrom으로 스프레드 없이 만든다(결과·속성 차례는 전과 같다)
 */
function explodeBulges(src: Entity, v: ArrayLike<number>, n: number, closed: boolean, elev: number): Entity[] {
  const out: Entity[] = [];
  const ext = src.extrusion;
  const natural = !ext || isPlanarExt(ext) && ext.z > 0;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n;
    const ax = v[i * 3]!;
    const ay = v[i * 3 + 1]!;
    const bulge = v[i * 3 + 2]!;
    const bx = v[j * 3]!;
    const by = v[j * 3 + 1]!;
    const arc = Math.abs(bulge) > 1e-12 ? bulgeArc(ax, ay, bx, by, bulge) : null;
    if (arc) {
      const lo = arc.sweep > 0 ? arc.a0 : arc.a0 + arc.sweep;
      out.push(arcFrom(src, { x: arc.cx, y: arc.cy, z: elev }, arc.r, normAngle(lo), normAngle(lo + Math.abs(arc.sweep)), natural ? undefined : { ...ext! }));
    } else {
      // 길이 0인 조각은 뺀다(Math.hypot(dx, dy) <= 0과 같다 — 둘 다 0일 때만, NaN·무한은 남긴다)
      if (bx - ax === 0 && by - ay === 0) continue;
      const pa = natural ? { x: ax, y: ay, z: elev } : ocsToWcs({ x: ax, y: ay, z: elev }, ext);
      const pb = natural ? { x: bx, y: by, z: elev } : ocsToWcs({ x: bx, y: by, z: elev }, ext);
      out.push(lineFrom(src, pa, pb));
    }
  }
  return out;
}

function explodePolyline(e: PolylineEntity): Entity[] {
  const closed = (e.flags & 1) !== 0;
  if (e.kind === '2d') {
    // 일반 배열(형식 배열이 아니다): 정점 값이 빠졌으면 undefined 그대로 — 전처럼
    const v: number[] = [];
    for (const p of polyVerts(e)) v.push(p.location.x, p.location.y, p.bulge);
    return explodeBulges(e, v, v.length / 3, closed, e.elevation);
  }
  if (e.kind === '3d') {
    const vs = polyVerts(e);
    const out: Entity[] = [];
    for (let i = 0; i < (closed ? vs.length : vs.length - 1); i++) out.push(line3(e, vs[i]!.location, vs[(i + 1) % vs.length]!.location));
    return out;
  }
  if (e.kind === 'mesh') {
    const M = e.mCount;
    const N = e.nCount;
    const v = polyLocs(e);
    const out: Entity[] = [];
    if (M * N > v.length) return out;
    const cm = (e.flags & 1) !== 0;
    const cn = (e.flags & 32) !== 0;
    for (let i = 0; i < (cm ? M : M - 1); i++)
      for (let j = 0; j < (cn ? N : N - 1); j++) {
        const i1 = (i + 1) % M;
        const j1 = (j + 1) % N;
        out.push(...faceEntities(e, [v[i * N + j]!, v[i * N + j1]!, v[i1 * N + j1]!, v[i1 * N + j]!], [true, true, true, true]));
      }
    return out;
  }
  // 폴리페이스
  const ev = polyVertices(e);
  const coords = ev.filter((v) => v.flags & 64 || !v.faceIndices).map((v) => v.location);
  const out: Entity[] = [];
  for (const f of ev) {
    if (!f.faceIndices || f.flags & 64) continue;
    const idx = f.faceIndices.filter((k) => k !== 0);
    const pts = idx.map((k) => coords[Math.abs(k) - 1]).filter((p): p is Vec3 => !!p);
    out.push(...faceEntities(e, pts, idx.map((k) => k > 0)));
  }
  return out;
}

/** 점 3·4개 면 → 3DFACE(더 많으면 부채꼴로 나눈다). vis[i]: 변 i(i → i+1)가 보이는지 */
function faceEntities(src: Entity, pts: Vec3[], vis: boolean[]): FaceEntity[] {
  const mk = (p: Vec3[], v: boolean[]): FaceEntity => {
    const q = [...p];
    while (q.length < 4) q.push({ ...q[q.length - 1]! });
    let bits = 0;
    for (let i = 0; i < 4; i++) if (v[i] === false) bits |= 1 << i;
    return { type: '3DFACE', ...inherit(src), points: [q[0]!, q[1]!, q[2]!, q[3]!], invisibleEdges: bits };
  };
  if (pts.length < 3) return [];
  if (pts.length <= 4) return [mk(pts, vis)];
  const out: FaceEntity[] = [];
  for (let i = 1; i + 1 < pts.length; i++) out.push(mk([pts[0]!, pts[i]!, pts[i + 1]!], [i === 1 ? vis[0]! : false, vis[i]!, i + 1 === pts.length - 1 ? vis[pts.length - 1]! : false]));
  return out;
}

// ---------------------------------------------------------------------------
// 지시선
// ---------------------------------------------------------------------------

function arrowEntities(src: Entity, doc: CadDocument, name: string, tip: Vec2, dir: number, size: number, z: number): Entity[] {
  if (!(size > 0)) return [];
  // 이름 또는 블록 레코드 핸들(재지정 341~344는 핸들) — 그리기 `arrowAt`(render/build.ts)과 같은 차례로 푼다(580차): 이름의 블록
  // 먼저, 아니고 16진이면 그리기·소거와 같은 지도(`recordBlockMap`)에서. 이름으로만 찾아 핸들로 가리킨 화살촉 블록을 기본 화살촉으로 바꾸던 것
  const blk = name ? (doc.blocks.get(tableKey(name)) ?? (/^[0-9A-F]+$/i.test(name) ? recordBlockMap(doc).get(normalizeHandle(name)) : undefined)) : undefined;
  if (blk) name = blk.name;
  if (blk && blk.entities.length) {
    const ins: InsertEntity = {
      type: 'INSERT',
      ...inherit(src),
      block: blk.name,
      insert: { x: tip.x, y: tip.y, z },
      scale: { x: size, y: size, z: size },
      rotation: normAngle(dir),
      columnCount: 1,
      rowCount: 1,
      columnSpacing: 0,
      rowSpacing: 0,
      attribs: [],
    };
    return [ins];
  }
  const shape = builtinArrow(name) ?? builtinArrow('')!;
  const c = Math.cos(dir) * size;
  const s = Math.sin(dir) * size;
  const X = (x: number, y: number): Vec3 => ({ x: tip.x + c * x - s * y, y: tip.y + s * x + c * y, z });
  const out: Entity[] = [];
  for (const l of shape.lines) for (let i = 2; i + 1 < l.length; i += 2) out.push(line3(src, X(l[i - 2]!, l[i - 1]!), X(l[i]!, l[i + 1]!)));
  for (const f of shape.fills)
    for (let i = 0; i + 5 < f.length; i += 6) {
      const a = X(f[i]!, f[i + 1]!);
      const b = X(f[i + 2]!, f[i + 3]!);
      const d = X(f[i + 4]!, f[i + 5]!);
      out.push({ type: 'SOLID', ...inherit(src), points: [a, b, d, { ...d }], invisibleEdges: 0 });
    }
  return out;
}

/** 꼭짓점을 잇는 선 조각 — 스플라인이고 셋 이상이면 맞춤 곡선 SPLINE 하나. `fit`은 이미 지은 맞춤 곡선(582차 — 지시선 화살촉 방향과 함께 씀) */
function polyEntities(src: Entity, v: Vec3[], spline: boolean, fit = spline && v.length > 2 ? interpolateFitPoints(v) : null): Entity[] {
  if (v.length < 2) return [];
  if (fit) return [makeSpline(src, normalizeNurbs({ degree: fit.degree, knots: fit.knots, ctrl: fit.ctrl }))];
  const out: Entity[] = [];
  for (let i = 1; i < v.length; i++) out.push(line3(src, v[i - 1]!, v[i]!));
  return out;
}

function explodeLeader(e: LeaderEntity, doc: CadDocument): Entity[] {
  const lv = leaderVertices(e);
  // 582차: 맞춤점 셋 이상인 스플라인 지시선은 곡선을 한 번 지어 SPLINE과 화살촉 방향에 함께 쓴다
  const fit = e.pathType === 1 && lv.length > 2 ? interpolateFitPoints(lv) : null;
  const out = polyEntities(e, lv, e.pathType === 1, fit);
  if (e.arrowHead && lv.length >= 2) {
    // 그리기(render/build.ts `leader`)와 같은 판단(580차): 지시선 하위 스타일(이름$7)을 쓰고, DIMASZ가 수면 0도 그대로(화살촉 없음),
    // DIMLDRBLK가 비면 DIMBLK가 아니라 닫고 채운 화살촉. 전에는 DIMBLK(건축 눈금·점·사용자 블록)로 넘어가 분해하면 화살촉이 바뀌었다
    // 581차: 스타일 고르는 차례도 그리기(build.ts `dimVars` 1996줄 — Builder 안이라 여기서 부를 수 없음)와 같게 — 하위 스타일 ?? 그 이름
    // ?? STANDARD. 전에는 표에 없는 스타일이면 머리말 값만 써 분해하면 화살촉 꼴·크기가 바뀌었다. STANDARD로 물러날 때는 STANDARD
    // 자체(하위 스타일 STANDARD$7이 아님 — 그리기와 같음)라 subtype을 넘기지 않는다. 585차: 그 차례를 공차 분해·대칭과 함께 `drawnDimVars`로
    const v = drawnDimVars(doc, { dimStyle: e.dimStyle, overrides: e.overrides, subtype: 'LEADER' });
    const fin = (x: unknown, d: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : d);
    const asz = fin(v.DIMASZ, 2.5) * (fin(v.DIMSCALE, 1) || 1);
    const a = lv[0]!;
    // 582차: 스플라인이면 그리기(build.ts `leader` 2177~2195줄 — 맞춤 곡선 표본의 첫 현)처럼 곡선 첫머리 쪽 — 지은 곡선의 첫 두 조정점
    // (시작 접선. 그리기 첫 현은 표본이 잘수록 이 방향으로 다가가고, 표본 한 칸이 도는 각의 절반쯤 안에 든다 — 보기마다 다른 표본
    // 허용 오차를 분해는 모름). 전에는 첫 두 맞춤점의 현이라 첫 구간이 굽은 지시선이면 분해 뒤 화살촉이 그림과 다른 쪽을 가리켰다
    const b = fit ? fit.ctrl[1]! : lv[1]!;
    // 581차: 그리기(build.ts `leader` 2199줄)와 같은 길이 문턱 — 평면 첫 선분(스플라인이면 위 시작 접선)이 0(1e-9 이하)이면 방향이 없어
    // 화살촉을 그리지 않는다. 전에는 방향 0의 화살촉을 만들어 분해하면 그림에 없던 화살촉이 생겼다
    const seg = Math.hypot(a.x - b.x, a.y - b.y);
    if (seg > asz * 2 || seg > 1e-9) out.push(...arrowEntities(e, doc, String(v.DIMLDRBLK || ''), a, Math.atan2(a.y - b.y, a.x - b.x), asz, a.z));
  }
  return out;
}

function explodeMLeader(e: MLeaderEntity, doc: CadDocument): Entity[] {
  const out: Entity[] = [];
  const c = e.context;
  // 그리기(render/build.ts blockByRecord)·소거·WBLOCK과 같은 지도 — 정의 없는 블록 레코드의 핸들은 풀지 않는다(579차:
  // 그리기는 내용 블록이면 344로 넘어가고 화살촉이면 기본 화살촉 — 분해해도 그림이 바뀌지 않게)
  const byRecord = recordBlockMap(doc);
  const arrowName = e.arrowHeadHandle ? (byRecord.get(e.arrowHeadHandle)?.name ?? '') : '';
  const size = c.arrowSize || e.arrowSize;
  if (e.leaderLineType !== 0)
    for (const ld of c.leaders) {
      for (const ln of ld.lines) {
        const v = [...ln.vertices];
        if (ld.lastLeaderPoint) v.push(ld.lastLeaderPoint);
        // 583차: 점 셋 이상인 스플라인 지시선은 곡선을 한 번 지어 SPLINE과 화살촉 방향에 함께 쓴다(582차 `explodeLeader` 꼴). 그리기
        // (build.ts `mleader` 2233~2248줄)는 맞춤 곡선 표본의 첫 현으로 정한다 — 분해는 지은 곡선의 첫 두 조정점(시작 접선). 전에는
        // 첫 두 점의 현이라 첫 구간이 굽은 지시선이면 분해 뒤 화살촉이 그림과 다른 쪽을 가리켰다. 길이 문턱은 그리기처럼 없음
        const fit = e.leaderLineType === 2 && v.length > 2 ? interpolateFitPoints(v) : null;
        out.push(...polyEntities(e, v, e.leaderLineType === 2, fit));
        if (v.length >= 2) {
          const b = fit ? fit.ctrl[1]! : v[1]!;
          out.push(...arrowEntities(e, doc, arrowName, v[0]!, Math.atan2(v[0]!.y - b.y, v[0]!.x - b.x), size, v[0]!.z));
        }
      }
      if (e.dogleg && ld.lastLeaderPoint && ld.doglegVector && ld.doglegLength > 0) {
        const p = ld.lastLeaderPoint;
        const d = ld.doglegVector;
        out.push(line3(e, p, { x: p.x + d.x * ld.doglegLength, y: p.y + d.y * ld.doglegLength, z: p.z + d.z * ld.doglegLength }));
      }
    }
  if (c.text && (e.contentType === 2 || c.text.text)) {
    const t = c.text;
    const att = t.attachment >= 1 && t.attachment <= 3 ? t.attachment : 1;
    const mt: MTextEntity = {
      type: 'MTEXT',
      ...inherit(e),
      insert: { ...t.location },
      height: c.textHeight,
      width: t.width,
      attachment: att,
      drawingDirection: 1,
      text: t.text,
      style: 'Standard',
      direction: { ...t.direction },
      rotation: 0,
      lineSpacingStyle: t.lineSpacingStyle,
      lineSpacingFactor: t.lineSpacingFactor,
      backgroundFlags: 0,
      backgroundScale: 1.5,
    };
    const st = t.styleHandle || e.textStyleHandle;
    if (st) for (const s of doc.textStyles.values()) if (s.handle === st) mt.style = s.name;
    out.push(mt);
  }
  if (c.block && (e.contentType === 1 || c.block.blockHandle)) {
    const bd = c.block;
    const name = (bd.blockHandle && byRecord.get(bd.blockHandle)?.name) || (e.blockHandle && byRecord.get(e.blockHandle)?.name) || '';
    if (name)
      out.push({
        type: 'INSERT',
        ...inherit(e),
        block: name,
        insert: { ...bd.location },
        scale: { ...bd.scale },
        rotation: bd.rotation,
        columnCount: 1,
        rowCount: 1,
        columnSpacing: 0,
        rowSpacing: 0,
        attribs: [],
      });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 문자
// ---------------------------------------------------------------------------

/**
 * MTEXT → 줄마다 TEXT. 588차: 줄 나눔(빈칸·한글·한자 뒤)·줄 자리(문단 정렬·들여쓰기·줄 간격·단)·글(`\~` 빈칸)·높이(drawnTextHeight)는
 * 그리기(render/build.ts `mtext` — `layoutMText`)와 같은 배치 엔진의 줄(`textLines`)로 받는다. 전에는 서식을 지운 글(plainText)을 빈칸에서만
 * 나누고 부착점 열로 자리를 따로 지어 한글 긴 줄·문단 정렬·`\~`·높이 0이 그림과 달랐다.
 * 589차: 줄 안 서식 조각(배치 엔진 줄의 `runs` — \H 높이·\W 폭 비율·\Q 기울기·\C·\c 색·\A 세로 정렬)마다 TEXT를 그 서식으로 — 그리기
 * (layout.ts `glyphItem`·`emitItem`)와 같은 높이 h × 배율·폭 비율 스타일 × \W·기울기 스타일 + \Q·글리프 색(BYBLOCK이면 그리기처럼 MTEXT 색).
 * 조각이 하나인 줄은 588차처럼 줄 하나(문단 정렬 맞춤점), 여럿이면 조각마다 왼쪽 맞춤 TEXT를 조각 첫 자리에. 전에는 줄마다 TEXT 하나(스타일
 * 서식·MTEXT 색)라 조각의 높이·폭·기울기·색·세로 자리가 그림과 달랐다. 글꼴(\f·\F)·굵게·기울임·자간(\T)은 TEXT 칸으로 못 나타내 문자 스타일 그대로
 * 592차: 확장 자료 단(R2000~R2013 꼴 — 단 정보가 확장 자료에만 있음)은 그리기(build.ts `mtext`)와 같은 도우미 `columnWrapWidth`로 단 폭을
 * 읽어 그 폭으로 줄을 나눈다(첫 단 = 제 단 정보의 단 폭, 다른 단 = 첫 단의 단 폭). 전에는 41(다른 단은 전체 폭)로 나눠 줄 나눔·줄 자리가 그림과 달랐다.
 */
export function mtextToTexts(e: MTextEntity, doc: CadDocument): Entity[] {
  const style = doc.textStyles.get(tableKey(e.style));
  const h = drawnTextHeight(e.height, style);
  const wf = style?.widthFactor && style.widthFactor > 0 ? style.widthFactor : 1;
  const wrap = e.xdata ? columnWrapWidth(e, () => memberColumnWidths(doc)) : undefined;
  const lay = metrics().layoutMText({
    text: e.text,
    height: e.height,
    width: wrap ?? e.width,
    attachment: e.attachment,
    lineSpacingStyle: e.lineSpacingStyle,
    lineSpacingFactor: e.lineSpacingFactor,
    style,
    columns: e.columns && e.columns.count > 1 ? e.columns : undefined,
    rectHeight: e.rectHeight,
    textLines: true,
  });
  const n = norm3(e.extrusion ?? { x: 0, y: 0, z: 1 });
  const u = mtextDir(e);
  const v = cross3(n, u);
  const out: Entity[] = [];
  const natural = !e.extrusion || isPlanarExt(e.extrusion) && e.extrusion.z > 0;
  const ud = natural ? u : wcsToOcs(u, e.extrusion);
  const rot = normAngle(Math.atan2(ud.y, ud.x));
  for (const ln of lay.textLines ?? []) {
    if (!ln.text.trim()) continue;
    // 조각이 하나면 588차처럼 줄 하나(문단 정렬 2 가운데·3 오른쪽은 맞춤점 — 줄 가운데·끝, 그 밖은 줄 첫 자리), 여럿이면 조각마다 왼쪽
    const parts = ln.runs.length > 1 ? ln.runs.map((r) => ({ ...r, align: 1 })) : [{ ...ln, style: ln.runs[0]?.style }];
    for (const pt of parts) {
      if (!pt.text.trim()) continue;
      const st = pt.style;
      const ha = pt.align === 2 ? 1 : pt.align === 3 ? 2 : 0;
      const x = pt.x + (ha === 1 ? pt.width / 2 : ha === 2 ? pt.width : 0);
      const y = pt.base;
      const w: Vec3 = { x: e.insert.x + u.x * x + v.x * y, y: e.insert.y + u.y * x + v.y * y, z: e.insert.z + u.z * x + v.z * y };
      const p = natural ? w : wcsToOcs(w, e.extrusion);
      const t: TextEntity = {
        type: 'TEXT',
        ...inherit(e),
        insert: { ...p },
        height: h * (st?.height ?? 1),
        text: pt.text,
        rotation: rot,
        widthFactor: wf * (st?.widthFactor ?? 1),
        oblique: (style?.oblique ?? 0) + (st?.oblique ?? 0),
        style: e.style,
        generation: 0,
        halign: ha,
        valign: 0,
        extrusion: natural ? undefined : { ...n },
      };
      // 조각 색(\C·\c): BYBLOCK은 그리기(build.ts `colorSpec` — 그 객체 색)처럼 MTEXT 색 그대로
      if (st?.color && st.color.aci !== BYBLOCK) t.color = { ...st.color };
      if (ha !== 0) {
        t.alignPoint = { ...p };
        const k = ha === 1 ? pt.width / 2 : pt.width;
        t.insert = { x: p.x - Math.cos(rot) * k, y: p.y - Math.sin(rot) * k, z: p.z };
      }
      out.push(t);
    }
    // 590차: 쌓기 글(\S)의 선(분수선 `/`·사선 `#` — 배치 엔진 줄의 `lines`, 그리기와 같은 값)은 LINE으로 — 끝점은 조각 TEXT와 같은 셈(WCS),
    // 색은 조각 색처럼(BYBLOCK이면 MTEXT 색). 위·아래 글은 `runs`의 조각 둘. 전에는 쌓기가 「위/아래」 한 TEXT(제 높이·선 없음)였다.
    // 591차: 밑줄(\L)·윗줄(\O)·취소선(\K) 선도 같은 칸으로 와 LINE — 전에는 분해 뒤 사라졌다
    for (const l of ln.lines ?? []) {
      const wp = (x: number, y: number): Vec3 => ({ x: e.insert.x + u.x * x + v.x * y, y: e.insert.y + u.y * x + v.y * y, z: e.insert.z + u.z * x + v.z * y });
      const seg = lineFrom(e, wp(l.x0, l.y0), wp(l.x1, l.y1));
      if (l.color && l.color.aci !== BYBLOCK) seg.color = { ...l.color };
      out.push(seg);
    }
  }
  return out;
}

function explodeTolerance(e: ToleranceEntity, doc: CadDocument): Entity[] {
  // 585차: 그리기(build.ts TOLERANCE)처럼 그 이름 ?? STANDARD. 전에는 표에 없는 스타일이면 머리말 값이라 분해한 글 높이·틀이 그림과 달랐다.
  // 694차: 공차는 지시선 하위 스타일($7)이 있으면 그 값(그리기와 같은 고르기 — edit/dim/vars.ts `childStyleSuffix`), DSTYLE 재지정도 그리기와 같이
  const dv = drawnDimVars(doc, { dimStyle: e.dimStyle, overrides: e.overrides, subtype: 'TOLERANCE' });
  const sc = Number(dv.DIMSCALE) || 1;
  const h = (Number(dv.DIMTXT) || 2.5) * sc;
  // 586차: 틀·칸·글 자리는 그리기(build.ts TOLERANCE)와 같은 도우미 `toleranceLayout`에 같은 값으로 — 칸 안쪽 여백 = DIMGAP × DIMSCALE
  // (build.ts `num(DIMGAP, 0.625)` 꼴; 도우미가 max(여백, 글 높이 / 4)라 음수·0이면 글 높이 / 4), 칸 높이 2h, GDT 기호는 선, 글은 칸마다.
  // 전에는 글 전체를 두른 상자 하나(여백 글 높이 × 0.5 — DIMGAP을 안 봄)와 칸을 ' | '로 이은 MTEXT 하나라 틀·글 자리·기호가 그림과 달랐다
  const dg = dv.DIMGAP;
  const gap = (typeof dg === 'number' && Number.isFinite(dg) ? dg : 0.625) * sc;
  const styleName = String(dv.DIMTXSTY || 'Standard');
  const style = doc.textStyles.get(tableKey(styleName));
  const eng = metrics();
  const tl = toleranceLayout(e.text, h, gap, (t) => {
    const l = eng.layoutMText({ text: t, height: h, width: 0, attachment: 4, lineSpacingStyle: 1, lineSpacingFactor: 1, style });
    const w = l.maxX - l.minX;
    return Number.isFinite(w) ? w : t.length * h * 0.7;
  });
  const ang = Math.atan2(e.direction.y, e.direction.x);
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const W = (x: number, y: number): Vec3 => ({ x: e.insert.x + c * x - s * y, y: e.insert.y + s * x + c * y, z: e.insert.z });
  const out: Entity[] = [];
  // 획마다 그리기(`polyline`)처럼 잇달은 두 점의 선분 — 닫힌 획(틀·원)은 닫는 선분까지
  for (const st of tl.strokes) {
    const p = st.pts.map((q) => W(q.x, q.y));
    for (let i = 0; i + 1 < p.length; i++) out.push(line3(e, p[i]!, p[i + 1]!));
    if (st.closed && p.length > 2) out.push(line3(e, p[p.length - 1]!, p[0]!));
  }
  // 글은 칸마다 그리기 `emitText` 자리(왼쪽 가운데 기준)에
  for (const t of tl.texts)
    out.push({
      type: 'MTEXT',
      ...inherit(e),
      insert: W(t.x, t.y),
      height: h,
      width: 0,
      attachment: 4,
      drawingDirection: 1,
      text: t.text,
      style: styleName,
      direction: { x: c, y: s, z: 0 },
      rotation: ang,
      lineSpacingStyle: 1,
      lineSpacingFactor: 1,
      backgroundFlags: 0,
      backgroundScale: 1.5,
    });
  return out;
}

// ---------------------------------------------------------------------------
// 해치·여러 줄
// ---------------------------------------------------------------------------

function explodeHatch(e: HatchEntity): EditResult {
  if (e.solid || e.gradient) return { message: '솔리드·그라데이션 해치는 분해할 수 없습니다.' };
  const tol = 1e-3;
  // 그리기와 같게: 고리가 서로 걸치면 품은 고리 수로(753차)
  const rings = hatchRings(e, tol);
  const crossed = ringsCross(rings, 2 * tol) ? e.hatchStyle : undefined;
  const loops = crossed === undefined ? hatchLoops(e, tol) : rings;
  let lines = e.patternLines;
  if (!lines.length) lines = userPattern(e);
  const segs = patternSegments(lines, loops, 40000, undefined, Infinity, crossed);
  if (!segs || !segs.length) return { message: MSG.cannotExplode };
  const out: Entity[] = [];
  for (let i = 0; i + 3 < segs.length; i += 4) {
    const a = ocsToWcs({ x: segs[i]!, y: segs[i + 1]!, z: e.elevation }, e.extrusion);
    const b = ocsToWcs({ x: segs[i + 2]!, y: segs[i + 3]!, z: e.elevation }, e.extrusion);
    out.push(line3(e, a, b));
  }
  return { remove: e.handle ? [e.handle] : [], add: out };
}

/**
 * 여러 줄 → 선·호(587차 — 그림과 같게). 스타일은 그리기(render/build.ts 244~247·2669 — Builder 안 지도라 같은 차례를 여기에)처럼
 * 핸들로 먼저 찾고 없으면 이름으로(같은 이름은 뒤 객체). 요소 선(끊기 반영)·마구리(객체 플래그 4·8, 사각·바깥 호·안쪽 호)·연결부는
 * 그리기와 같은 `mlineDrawing`으로 짓는다(채우기는 내지 않는다 — 전과 같다). 요소 선 색은 그리기(build.ts 2686)처럼 BYLAYER·BYBLOCK이면
 * 객체 색, 마구리·연결부는 객체 속성. 돌출 방향이 자연 +Z면 그리기처럼 정점 0의 Z에, 아니면 그 OCS 평면에서 같은 그림을 지어 되돌린다.
 */
function explodeMLine(e: MLineEntity, doc: CadDocument): Entity[] {
  let byHandle: MLineStyleObject | undefined;
  let byName: MLineStyleObject | undefined;
  const key = tableKey(e.styleName);
  for (const o of doc.objects.values())
    if (o.type === 'MLINESTYLE') {
      const ms = o as MLineStyleObject;
      if (ms.handle === e.styleHandle) byHandle = ms;
      if (tableKey(ms.name) === key) byName = ms;
    }
  const st = (e.styleHandle && byHandle) || byName;
  const n = e.normal;
  const natural = isNaturalExt(n);
  const src: MLineEntity = natural
    ? e
    : { ...e, vertices: e.vertices.map((v) => ({ ...v, position: wcsToOcs(v.position, n), direction: wcsToOcs(v.direction, n), miter: wcsToOcs(v.miter, n) })) };
  const p0 = e.vertices[0]?.position;
  const elev = !p0 ? 0 : natural ? p0.z : wcsToOcs(p0, n).z;
  const W = (p: Vec2): Vec3 => (natural ? { x: p.x, y: p.y, z: elev } : ocsToWcs({ x: p.x, y: p.y, z: elev }, n));
  const d = mlineDrawing(src, st ?? null);
  const out: Entity[] = [];
  const lines = (from: Entity, pl: readonly Vec2[]) => {
    for (let i = 1; i < pl.length; i++) out.push(lineFrom(from, W(pl[i - 1]!), W(pl[i]!)));
  };
  d.elements.forEach((pls, k) => {
    const se = st?.elements[k];
    const from: Entity = se
      ? ({
          ...e,
          color: (se.color.aci === 256 || se.color.aci === 0) && se.color.rgb === undefined ? e.color : se.color,
          linetype: se.linetype.toUpperCase() === 'BYLAYER' ? e.linetype : se.linetype,
        } as Entity)
      : e;
    for (const pl of pls) lines(from, pl);
  });
  for (const pl of d.caps) {
    if (pl.length > 2) out.push(capArc(e, pl, elev, natural ? undefined : n));
    else lines(e, pl);
  }
  for (const pl of d.joints) lines(e, pl);
  return out;
}

/** 반원 마구리 꺾은선(edit/mline/draw.ts `halfCircle` — 첫·끝 점이 지름, 가운데 점 쪽으로 볼록) → ARC(반시계 각) */
function capArc(src: Entity, pl: readonly Vec2[], elev: number, ext: Vec3 | undefined): Entity {
  const a = pl[0]!;
  const b = pl[pl.length - 1]!;
  const m = pl[(pl.length - 1) >> 1]!;
  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2;
  const r = Math.hypot(b.x - a.x, b.y - a.y) / 2;
  const [s, t] = (a.x - cx) * (m.y - cy) - (a.y - cy) * (m.x - cx) > 0 ? [a, b] : [b, a];
  return arcFrom(src, { x: cx, y: cy, z: elev }, r, normAngle(Math.atan2(s.y - cy, s.x - cx)), normAngle(Math.atan2(t.y - cy, t.x - cx)), ext ? { ...ext } : undefined);
}

