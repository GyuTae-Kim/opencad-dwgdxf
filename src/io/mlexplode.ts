/**
 * 그 판에 없는 다중 지시선(MULTILEADER — R2007부터)을 보이는 객체로 나누기. DXF 쓰기(R2004·R2000·R12 — `io/dxf/wconvert.ts`)와
 * DWG 쓰기(R2004·R2000 — `io/dwg/writer/context.ts`, 725차)가 함께 쓴다. 이 앱은 프록시 그림을 만들지 않아 그대로 쓰면 옛 프로그램에서 보이지 않는다.
 * 726차: 메시(R2010부터)의 폴리페이스 메시·호 길이/꺾기 반지름 치수(R2004부터)와 표의 그림 블록 참조도 함께 쓴다.
 * 730차: 어느 형식으로도 그대로 쓸 수 없어 빼는 판단(`unwritable` — 모양이 잘못된 객체·정의 없는 이미지 등)도 함께 쓴다.
 * 731차: 타원의 축·비를 AutoCAD 범위로 맞추는 것(`ellipseForWrite`)도 함께 쓴다.
 * DXF 판 변환 전체(wconvert)를 DWG 쓰기에 끌어오지 않게 따로 둔다
 */
import type { CadDocument, EllipseEntity, Entity, EntityBase, InsertEntity, MLeaderEntity, MTextEntity, MeshEntity, PolyVertex, PolylineEntity, Vec3 } from '../core/model';
import { recordBlockMap } from '../core/model';
import { meshFaces, meshVertices } from '../core/meshdata';
import { packPoly } from '../core/polyverts';
import { leaderCount } from '../core/flat3';

/** 바꾼 객체의 공통 칸(도면층·선종류·색·선가중치·축척·투명도·숨김·돌출·두께) */
export function base(e: Entity, handle = ''): EntityBase {
  const b: EntityBase = {
    type: '',
    handle,
    layer: e.layer,
    linetype: e.linetype,
    color: e.color,
    lineweight: e.lineweight,
    ltscale: e.ltscale,
    transparency: e.transparency,
  };
  if (e.invisible) b.invisible = true;
  if (e.extrusion) b.extrusion = e.extrusion;
  if (e.thickness) b.thickness = e.thickness;
  return b;
}

export function polyline(e: Entity, kind: PolylineEntity['kind'], vertices: PolyVertex[], flags: number, handle: string, elevation = 0): PolylineEntity {
  return {
    ...base(e, handle),
    type: 'POLYLINE',
    kind,
    flags,
    ...packPoly(vertices),
    elevation,
    defaultStartWidth: 0,
    defaultEndWidth: 0,
    mCount: 0,
    nCount: 0,
    mDensity: 0,
    nDensity: 0,
    smoothType: 0,
  };
}

export function v(p: { x: number; y: number; z?: number }, flags = 0, bulge = 0): PolyVertex {
  return { location: { x: p.x, y: p.y, z: p.z ?? 0 }, bulge, startWidth: 0, endWidth: 0, flags };
}

/** 그림 블록의 블록 참조(표·호 길이/꺾기 반지름 치수 — 그 판에 없는 종류). 객체의 핸들을 이어받는다 */
export function blockInsert(e: Entity, block: string, insert: Vec3, scale: Vec3 = { x: 1, y: 1, z: 1 }, rotation = 0): InsertEntity {
  return {
    ...base(e, e.handle),
    type: 'INSERT',
    block,
    insert,
    scale,
    rotation,
    columnCount: 1,
    rowCount: 1,
    columnSpacing: 0,
    rowSpacing: 0,
    attribs: [],
  };
}

/** 그 판에 없는 메시 → 폴리페이스 메시(점·면이 없으면 null). 폴리페이스 면은 정점 4개까지라 그보다 많은 면은 부채꼴 삼각형으로 나눈다 */
export function meshPolyface(e: MeshEntity): PolylineEntity | null {
  if (!e.verts.length || !e.faceData.length) return null;
  const mverts = meshVertices(e);
  const vs: PolyVertex[] = mverts.map((p) => v(p, 192));
  for (const f of meshFaces(e)) {
    if (f.length < 3) continue;
    const groups: number[][] = [];
    if (f.length <= 4) groups.push(f);
    else for (let i = 1; i + 1 < f.length; i++) groups.push([f[0]!, f[i]!, f[i + 1]!]);
    for (const g of groups) {
      const fv = v({ x: 0, y: 0 }, 128);
      fv.faceIndices = g.map((k) => k + 1);
      vs.push(fv);
    }
  }
  const pl = polyline(e, 'polyface', vs, 64, e.handle);
  pl.mCount = mverts.length;
  pl.nCount = vs.length - mverts.length;
  return pl;
}

/** 다중 지시선을 나눌 때 핸들(대문자)로 푸는 문자 스타일·블록 이름 — 문서에서(쓰기가 표·블록을 정하기 전에도 같게) */
export interface MLeaderNames {
  style(h: string): string | undefined;
  block(h: string): string | undefined;
}

/** 문서의 문자 스타일·블록 핸들 → 이름(블록은 그리기·MLEADER 명령과 같은 지도 `recordBlockMap` — 정의의 레코드 핸들도 표 핸들도) */
export function mleaderNames(doc: CadDocument): MLeaderNames {
  const styles = new Map<string, string>();
  for (const t of doc.textStyles.values()) if (t.handle) styles.set(t.handle.toUpperCase(), t.name);
  const blocks = new Map<string, string>();
  for (const [h, b] of recordBlockMap(doc)) blocks.set(h.toUpperCase(), b.name);
  return { style: (h) => styles.get(h), block: (h) => blocks.get(h) };
}

/**
 * 그 판에 없는 다중 지시선 → 3D 폴리선(지시선)·선(걸이)·MTEXT·INSERT(화살촉은 그리지 않는다). 첫 객체가 핸들을 이어받는다.
 * DXF 쓰기(R2004·R2000·R12)와 DWG 쓰기(R2004·R2000 — 725차)가 함께 쓴다
 */
export function explodeMLeaderWith(e: MLeaderEntity, names: MLeaderNames): Entity[] {
  const out: Entity[] = [];
  const c = e.context;
  let first = true;
  const take = () => {
    const h = first ? e.handle : '';
    first = false;
    return h;
  };
  if (e.leaderLineType !== 0) {
    for (const ld of c.leaders) {
      for (const ln of ld.lines) {
        const pts: Vec3[] = [...ln.vertices];
        if (ld.lastLeaderPoint) pts.push(ld.lastLeaderPoint);
        if (pts.length >= 2) out.push(polyline(e, '3d', pts.map((p) => v(p, 32)), 8, take()));
      }
      if (e.dogleg && ld.hasDogleg && ld.lastLeaderPoint && ld.doglegVector) {
        const p0 = ld.lastLeaderPoint;
        const d = ld.doglegVector;
        const len = ld.doglegLength || e.doglegLength;
        out.push({ ...base(e, take()), type: 'LINE', start: p0, end: { x: p0.x + d.x * len, y: p0.y + d.y * len, z: p0.z + d.z * len } } as Entity);
      }
    }
  }
  if (c.text && c.text.text) {
    const t = c.text;
    let style = 'Standard';
    const sh = t.styleHandle ?? e.textStyleHandle;
    if (sh) style = names.style(sh.toUpperCase()) ?? style;
    const m: MTextEntity = {
      ...base(e, take()),
      type: 'MTEXT',
      insert: t.location,
      height: t.height || c.textHeight,
      width: t.width,
      attachment: t.attachment || 1,
      drawingDirection: t.flowDirection || 1,
      text: t.text,
      style,
      direction: t.direction,
      rotation: 0,
      lineSpacingStyle: t.lineSpacingStyle || 1,
      lineSpacingFactor: t.lineSpacingFactor || 1,
      backgroundFlags: 0,
      backgroundScale: 1.5,
    };
    if (t.color && t.color.aci !== 0) m.color = t.color;
    delete m.extrusion;
    out.push(m);
  }
  if (c.block && c.block.blockHandle) {
    const name = names.block(c.block.blockHandle.toUpperCase());
    if (name !== undefined) {
      const ins: InsertEntity = {
        ...base(e, take()),
        type: 'INSERT',
        block: name,
        insert: c.block.location,
        scale: c.block.scale,
        rotation: c.block.rotation,
        columnCount: 1,
        rowCount: 1,
        columnSpacing: 0,
        rowSpacing: 0,
        attribs: [],
      };
      out.push(ins);
    }
  }
  return out;
}

/** 쓸 수 없을 만큼 모양이 잘못된 객체 */
function invalid(e: Entity): boolean {
  switch (e.type) {
    case 'ELLIPSE':
      return Math.hypot(e.majorAxis.x, e.majorAxis.y, e.majorAxis.z) < 1e-12 || !(e.ratio > 0);
    case 'LEADER':
      return leaderCount(e) < 2;
    case 'SPLINE':
      return e.degree < 1 || (e.controlVerts.length === 0 && e.fitVerts.length === 0);
    case 'MESH':
      return !e.verts.length || !e.faceData.length;
  }
  return false;
}

/**
 * 731차: 쓰는 타원의 축·비·매개변수 — DXF 쓰기(io/dxf/wentities.ts)와 DWG 쓰기(io/dwg/writer/entities.ts)가 함께 쓴다.
 * AutoCAD의 비는 1E-6~1.0(ObjectARX 「AcDbEllipse Constructor」: radiusRatio must be in the range 1E-6 to 1.0) — 비가 1보다 크면(단축이 더 긴 타원)
 * 축을 바꾸고 매개변수를 π/2 당기며, 1E-6보다 작으면 1E-6으로 쓴다. 전에는 DXF 쓰기만 이렇게 쓰고 DWG 쓰기는 읽은 값(비 1.5·1E-7)을 그대로 써
 * 같은 타원이 형식마다 달랐다. 축을 바꾼 온 타원은 0~2π로(전에는 DXF가 시작·끝을 같은 3π/2로 썼다). 비 0 이하·축 0은 unwritable이 먼저 뺀다
 */
export function ellipseForWrite(e: EllipseEntity): { majorAxis: Vec3; ratio: number; startParam: number; endParam: number } {
  let major = e.majorAxis;
  let ratio = e.ratio;
  let p0 = e.startParam;
  let p1 = e.endParam;
  if (ratio > 1) {
    const TAU = Math.PI * 2;
    const full = Math.abs(p1 - p0 - TAU) < 1e-9 || Math.abs(p1 - p0) < 1e-12;
    // 단축 = 법선 × 장축 × 비 — 이것이 새 장축이 된다
    const n = e.extrusion ?? { x: 0, y: 0, z: 1 };
    major = { x: (n.y * major.z - n.z * major.y) * ratio, y: (n.z * major.x - n.x * major.z) * ratio, z: (n.x * major.y - n.y * major.x) * ratio };
    ratio = 1 / ratio;
    if (full) {
      p0 = 0;
      p1 = TAU;
    } else {
      p0 -= Math.PI / 2;
      p1 -= Math.PI / 2;
      if (p0 < 0) p0 += TAU;
      if (p1 < 0) p1 += TAU;
    }
  }
  return { majorAxis: major, ratio: Math.max(1e-6, Math.min(1, ratio)), startParam: p0, endParam: p1 };
}

/** 밑그림을 빼는 경고 글(정의가 없거나 그 판에 없다) */
export const UNDERLAY_DROPPED = '이 버전에 없거나 정의가 없는 밑그림을 쓰지 않았습니다.';

/** 쓰지 않고 빼는 까닭(쓰기 경고 코드·글·종류) */
export interface Unwritable {
  code: string;
  message: string;
  type?: string;
}

/**
 * 730차: 어느 형식으로도 그대로 쓸 수 없어 빼는 도형 — DXF 쓰기(io/dxf/wconvert.ts convertOnce)와 DWG 쓰기(io/dwg/writer/context.ts planEntity)가 함께 쓴다.
 * 모양이 잘못된 객체(축·비가 0인 타원, 차수·점이 없는 스플라인, 점 하나 지시선, 빈 메시), 이름도 번호도 모르는 쉐이프(R12는 번호 자리가 없어 이름만),
 * 정의가 없는 이미지·밑그림(AutoCAD는 이미지 정의를 떼면 그 이미지를 모두 지운다 — 「About Detaching Raster Images」), 그림 블록 이름이 없는 표(표는 그 그림 블록을 가리키는 블록 참조 — DXF 참조 2·343).
 * 전에는 DXF만 빼고 DWG는 잘못된 모양·정의 핸들 0·쉐이프 번호 0으로 그대로 썼고(차수 0 스플라인은 다시 읽지도 못했다), 이름 없는 표는 판·형식마다 다른 줄로 빼거나 블록 핸들 0으로 썼다. null = 쓸 수 있다
 */
export function unwritable(e: Entity, ver: number, hasObject: (h: string | undefined, types: string[]) => boolean): Unwritable | null {
  const r12 = ver <= 1009;
  if (invalid(e)) return { code: 'entity.invalid_dropped', message: '모양이 잘못된 객체를 쓰지 않았습니다.', type: e.type };
  switch (e.type) {
    case 'SHAPE':
      // 이름을 모르면 AutoCAD처럼 쉐이프 번호(70)로 쓴다(DWG에서 읽은 SHAPE는 번호만 있다). R12에는 번호 자리가 없다
      if (!e.name && (r12 || !(e.shapeNumber! > 0))) return { code: 'entity.shape_dropped', message: '쉐이프 이름을 몰라 SHAPE를 쓰지 않았습니다.' };
      break;
    case 'IMAGE':
      if (r12 || !hasObject(e.imageDef, ['IMAGEDEF'])) return { code: 'entity.image_dropped', message: 'IMAGEDEF가 없거나 R12라 IMAGE를 쓰지 않았습니다.' };
      break;
    case 'PDFUNDERLAY':
    case 'DWFUNDERLAY':
    case 'DGNUNDERLAY':
      if (!hasObject(e.definition, [e.type.replace('UNDERLAY', 'DEFINITION')])) return { code: 'entity.underlay_dropped', message: UNDERLAY_DROPPED, type: e.type };
      break;
    case 'ACAD_TABLE':
      // 732차: 셀 자료로 그림을 지을 수 있는 표는 쓰기가 먼저 블록을 지어 이름을 준다(io/dimblock.ts) — 여기 오는 것은 행·열이 없는 표
      if (!e.block)
        return { code: 'entity.table_dropped', message: ver < 1018 ? '이 버전에 없는 표(ACAD_TABLE)에 그림 블록이 없어 쓰지 않았습니다.' : '그림 블록이 없는 표(ACAD_TABLE)를 쓰지 않았습니다.' };
      break;
  }
  return null;
}
