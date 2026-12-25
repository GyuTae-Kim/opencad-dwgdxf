/** 도형 객체(사양 20.4.3~20.4.50, 20.4.75~20.4.96) → 문서 모델 */
import type {
  AcisEntity,
  ArcEntity,
  AttribEntity,
  CadColor,
  CircleEntity,
  DimensionEntity,
  EllipseEntity,
  Entity,
  EntityBase,
  FaceEntity,
  HatchEdge,
  HatchEntity,
  HatchPath,
  HatchPatternLine,
  ImageEntity,
  InsertEntity,
  LeaderEntity,
  LineEntity,
  LwPolylineEntity,
  MeshEntity,
  MLeaderEntity,
  MLeaderLeader,
  MLeaderLine,
  MLineEntity,
  MLineVertex,
  MTextEntity,
  Ole2FrameEntity,
  PointEntity,
  PolylineEntity,
  PolyVertex,
  ShapeEntity,
  SplineEntity,
  TableEntity,
  TextEntity,
  TextHAlign,
  TextVAlign,
  ToleranceEntity,
  UnderlayEntity,
  UnknownEntity,
  Vec2,
  Vec3,
  ViewportEntity,
  XData,
  XLineEntity,
} from '../../../core/model';
import { EDGE_ARC, EDGE_ELLIPSE, EDGE_LINE, packEdge } from '../../../core/hatchedges';
import { TABLE_CELL_LIMIT, TABLE_EMPTY_CELLS } from '../../../core/limits';
import { emptyList, shareColor, shareEmpty, shareOrigin, shareUnitScale, shareXDirection, shareZAxis } from '../../../core/model';
import { gridMajorRead, ucsElevationOf, ucsOrthoRead, viewportShadePlotOf } from '../../../core/finalize';
import { tidyWidths } from '../../../core/lwpoly';
import { EMPTY_F64, f64Of, newF64 } from '../../../core/f64pool';
import { unpack3 } from '../../../core/flat3';
import { decodeCadEscapes } from '../../../core/codepage';
import { type BitReader, DwgFormatError } from '../bitstream';
import { cmcToCad, encToCad, readLighting } from '../color';
import { entityLineweightFromIndex } from '../lineweight';
import { applyMTextSaveXData, applyRoundTripXData } from '../xdata';
import { R14, R2000, R2004, R2007, R2010, R2013, R2018 } from '../version';
import { hex } from './nonentities';
import { applyMviewXData } from '../../mview';
import { fillFitControl, splineFitBits } from '../splineflags';
import { type AcisShape, decodeSatBytes, sabShape, satShape, setAcisShape } from '../../acis';
import { readTableCellsOld, readTableContentR24 } from './table';
import { TABLE_TOO_LARGE, decodeTableBody } from './tableraw';
import type { EntCommon, ObjectReader, RawEed } from './reader';
import { oleCorners } from '../../oledata';

/** 핸들 → 이름 */
export interface Names {
  layer(h: number): string;
  ltype(h: number): string;
  style(h: number): string;
  dimstyle(h: number): string;
  block(h: number): string;
  app(h: number): string;
  mlinestyle(h: number): string;
  /** DBCOLOR(색상표 색) */
  bookColor(h: number): CadColor | undefined;
}

export type ParsedKind = 'entity' | 'vertex' | 'seqend' | 'block' | 'endblk' | 'attrib';

export interface ParsedEntity {
  handle: number;
  owner: number;
  entmode: number;
  prev: number;
  next: number;
  kind: ParsedKind;
  entity: Entity | null;
  vertex?: PolyVertex;
  /** R2004+: 소유한 하위 객체(정점·속성) */
  children?: number[];
  firstChild?: number;
  lastChild?: number;
  seqend?: number;
  /** BLOCK 도형의 이름 */
  blockName?: string;
  /** BLOCK·ENDBLK 도형의 도면층 */
  layer?: string;
  /** MTEXT 실제 글자 범위 */
  extents?: { height: number; width: number };
}

const PI2 = Math.PI * 2;

export function xdataFromEed(eed: RawEed[] | null, names: Names): XData[] | undefined {
  if (!eed) return undefined;
  return eed.map((x) => ({ app: names.app(x.app), items: x.items }));
}

function linetypeName(or: ObjectReader, c: EntCommon, names: Names): string {
  if (or.ver <= R14) {
    if (c.isByLayerLt) return 'ByLayer';
    return names.ltype(c.ltype) || 'ByLayer';
  }
  switch (c.ltypeFlags) {
    case 0:
      return 'ByLayer';
    case 1:
      return 'ByBlock';
    case 2:
      return 'Continuous';
    default:
      return names.ltype(c.ltype) || 'ByLayer';
  }
}

/** 공통 도형 속성 */
function entBase(or: ObjectReader, c: EntCommon, names: Names): Omit<EntityBase, 'type'> {
  const h = or.h;
  const e: Omit<EntityBase, 'type'> = {
    handle: hex(h.handle),
    layer: names.layer(c.layer) || '0',
    linetype: linetypeName(or, c, names),
    // 색 번호만 있는 색(대부분의 도형 — ByLayer·ByBlock·색 번호)은 얼려 둔 객체를 함께 쓴다(735차 — 전에는 ByLayer만)
    color: shareColor(encToCad(c.color)),
    lineweight: or.ver >= R2000 ? entityLineweightFromIndex(c.lineweight) : -1,
    ltscale: c.ltscale,
    transparency: c.color.transparency ?? -1,
  };
  if (c.colorHandle) {
    // 색상표 색: RGB와 이름은 DBCOLOR 객체에 있다(ACI는 ENC 아래 비트 그대로)
    const bc = names.bookColor(c.colorHandle);
    if (bc) {
      const col: CadColor = { aci: e.color.aci };
      if (bc.rgb !== undefined) col.rgb = bc.rgb;
      if (bc.name) col.name = bc.name;
      e.color = col;
    }
  }
  if (h.owner) e.owner = hex(h.owner);
  if (c.invisible & 1) e.invisible = true;
  if (c.entmode === 1) e.paperSpace = true;
  const xd = xdataFromEed(h.eed, names);
  if (xd) {
    e.xdata = xd;
    // R2000 이하: 그 판에 칸이 없는 선가중치·트루컬러를 AutoCAD 왕복 확장 자료에서(137차)
    if (or.ver <= R2000) applyRoundTripXData(e, xd, or.ver);
    // 하이퍼링크: PE_URL 확장 자료의 문자열(주소, 설명, 위치)
    const url = xd.find((x) => x.app.toUpperCase() === 'PE_URL');
    if (url) {
      const strs = url.items.filter((it) => it.code === 1000).map((it) => String(it.value));
      if (strs[0]) {
        e.hyperlink = { url: strs[0] };
        if (strs[1]) e.hyperlink.description = strs[1];
        if (strs[2]) e.hyperlink.location = strs[2];
      }
    }
  }
  if (h.xdict) e.xdict = hex(h.xdict);
  if (h.reactors.length) e.reactors = h.reactors.map(hex);
  if (c.plotStyle) e.plotStyle = hex(c.plotStyle);
  if (c.material) e.material = hex(c.material);
  return e;
}

const isZAxis = (v: Vec3): boolean => Math.abs(v.x) < 1e-12 && Math.abs(v.y) < 1e-12 && Math.abs(v.z - 1) < 1e-12;

function setExtrusion(e: { extrusion?: Vec3 }, v: Vec3): void {
  if (!isZAxis(v)) e.extrusion = v;
}

function setThickness(e: { thickness?: number }, t: number): void {
  if (t) e.thickness = t;
}

// ---------------------------------------------------------------------------
// 문자
// ---------------------------------------------------------------------------

interface TextData {
  insert: Vec3;
  alignPoint?: Vec3;
  extrusion: Vec3;
  thickness: number;
  oblique: number;
  rotation: number;
  height: number;
  widthFactor: number;
  text: string;
  generation: number;
  halign: number;
  valign: number;
}

function readTextData(r: BitReader, ver: number): TextData {
  if (ver <= R14) {
    const elev = r.BD();
    const ins = r.RD2();
    const al = r.RD2();
    const extrusion = r.BD3();
    const thickness = r.BD();
    const oblique = r.BD();
    const rotation = r.BD();
    const height = r.BD();
    const widthFactor = r.BD();
    const text = r.TV();
    const generation = r.BS();
    const halign = r.BS();
    const valign = r.BS();
    return {
      insert: { x: ins.x, y: ins.y, z: elev },
      alignPoint: { x: al.x, y: al.y, z: elev },
      extrusion,
      thickness,
      oblique,
      rotation,
      height,
      widthFactor,
      text,
      generation,
      halign,
      valign,
    };
  }
  const df = r.RC();
  const elev = df & 1 ? 0 : r.RD();
  const ins = r.RD2();
  // 0x02가 서면 맞춤점이 기본값 (0, 0)이다(없다는 뜻이 아니다 — AutoCAD가 같은 도면을 쓴 DXF의 11이 (0, 0)이다)
  let al: Vec2 = { x: 0, y: 0 };
  if (!(df & 2)) al = { x: r.DD(ins.x), y: r.DD(ins.y) };
  const extrusion = r.BE();
  const thickness = r.BT();
  const oblique = df & 4 ? 0 : r.RD();
  const rotation = df & 8 ? 0 : r.RD();
  const height = r.RD();
  const widthFactor = df & 0x10 ? 1 : r.RD();
  const text = r.TV();
  const generation = df & 0x20 ? 0 : r.BS();
  const halign = df & 0x40 ? 0 : r.BS();
  const valign = df & 0x80 ? 0 : r.BS();
  return {
    insert: { x: ins.x, y: ins.y, z: elev },
    alignPoint: { x: al.x, y: al.y, z: elev },
    extrusion,
    thickness,
    oblique,
    rotation,
    height,
    widthFactor,
    text,
    generation,
    halign,
    valign,
  };
}

function textEntity(type: 'TEXT' | 'ATTRIB' | 'ATTDEF', b: Omit<EntityBase, 'type'>, t: TextData, style: string): TextEntity {
  const e: TextEntity = {
    ...b,
    type,
    insert: t.insert,
    height: t.height,
    text: t.text,
    rotation: t.rotation,
    widthFactor: t.widthFactor,
    oblique: t.oblique,
    style,
    generation: t.generation,
    halign: (t.halign <= 5 ? t.halign : 0) as TextHAlign,
    valign: (t.valign <= 3 ? t.valign : 0) as TextVAlign,
  };
  if (t.alignPoint && (t.halign !== 0 || t.valign !== 0)) e.alignPoint = t.alignPoint;
  setExtrusion(e, t.extrusion);
  setThickness(e, t.thickness);
  return e;
}

interface AttribTail {
  tag: string;
  flags: number;
  lock: boolean;
  prompt?: string;
  mtext?: MTextEntity;
}

function readAttribTail(or: ObjectReader, isDef: boolean, names: Names): AttribTail {
  const r = or.dat;
  const ver = or.ver;
  if (ver >= R2010) r.RC(); // 버전
  let attType = 1;
  if (ver >= R2018) attType = r.RC();
  const out: AttribTail = { tag: '', flags: 0, lock: false };
  if (attType === 1) {
    out.tag = decodeCadEscapes(r.TV());
    r.BS(); // 필드 길이
    out.flags = r.RC();
    if (ver >= R2007) out.lock = r.B() === 1;
  } else {
    // 여러 줄 속성(R2018): 끼워 넣은 MTEXT(공통 자료는 entmode부터) 다음에 태그 등이 온다
    const c = or.embeddedEntityCommon();
    const mb = entBase(or, c, names);
    delete mb.owner;
    delete mb.xdata;
    delete mb.reactors;
    delete mb.xdict;
    mb.handle = hex(or.h.handle);
    out.mtext = readMText(or, mb, names);
    const annSize = r.BS();
    if (annSize > 0) {
      r.checkCount(annSize, 8);
      r.pos += annSize * 8;
      or.hdl.H(or.h.handle);
      r.BS();
    }
    out.tag = decodeCadEscapes(r.TV());
    r.BS();
    out.flags = r.RC();
    out.lock = r.B() === 1;
  }
  if (isDef) {
    if (ver >= R2010) r.RC();
    out.prompt = decodeCadEscapes(r.TV());
  }
  return out;
}

// ---------------------------------------------------------------------------
// 진입점
// ---------------------------------------------------------------------------

export function readEntity(or: ObjectReader, names: Names): ParsedEntity {
  const h = or.h;
  const c = or.commonEntity();
  const r = or.dat;
  const hr = or.hdl;
  const ver = or.ver;
  const hb = h.handle;
  const out: ParsedEntity = { handle: hb, owner: h.owner, entmode: c.entmode, prev: c.prev, next: c.next, kind: 'entity', entity: null };
  const b = entBase(or, c, names);
  const type = h.typeName;

  switch (type) {
    case 'TEXT': {
      const t = readTextData(r, ver);
      const style = names.style(hr.H(hb));
      out.entity = textEntity('TEXT', b, t, style);
      break;
    }
    case 'ATTRIB':
    case 'ATTDEF': {
      const t = readTextData(r, ver);
      // 문자 스타일 핸들이 끼워 넣은 MTEXT의 핸들보다 앞에 있다
      const style = names.style(hr.H(hb));
      const tail = readAttribTail(or, type === 'ATTDEF', names);
      const te = textEntity(type, b, t, style) as unknown as AttribEntity;
      te.tag = tail.tag;
      // 값과 물음도 태그처럼 푼다(759차 — dxf/entities.ts attrib)
      te.text = decodeCadEscapes(te.text);
      te.attFlags = tail.flags;
      if (tail.lock) te.lockPosition = true;
      if (tail.prompt !== undefined) te.prompt = tail.prompt;
      if (tail.mtext) te.mtext = tail.mtext;
      out.entity = te;
      if (type === 'ATTRIB') out.kind = 'attrib';
      break;
    }
    case 'BLOCK':
      out.kind = 'block';
      out.blockName = r.TV();
      out.layer = b.layer;
      break;
    case 'ENDBLK':
      out.kind = 'endblk';
      out.layer = b.layer;
      break;
    case 'SEQEND':
      out.kind = 'seqend';
      break;
    case 'INSERT':
    case 'MINSERT':
      out.entity = readInsert(or, b, out, names, type === 'MINSERT');
      break;
    case 'VERTEX_2D': {
      out.kind = 'vertex';
      const flags = r.RC();
      const p = r.BD3();
      let sw = r.BD();
      let ew: number;
      if (sw < 0) {
        sw = -sw;
        ew = sw;
      } else ew = r.BD();
      const bulge = r.BD();
      if (ver >= R2010) r.BL();
      const tangent = r.BD();
      const v: PolyVertex = { location: p, bulge, startWidth: sw, endWidth: ew, flags };
      if (flags & 2) v.tangent = tangent;
      out.vertex = v;
      break;
    }
    case 'VERTEX_3D':
    case 'VERTEX_MESH':
    case 'VERTEX_PFACE': {
      out.kind = 'vertex';
      const flags = r.RC();
      const p = r.BD3();
      out.vertex = { location: p, bulge: 0, startWidth: 0, endWidth: 0, flags };
      break;
    }
    case 'VERTEX_PFACE_FACE': {
      out.kind = 'vertex';
      const idx = [r.BS(), r.BS(), r.BS(), r.BS()];
      while (idx.length > 3 && idx[idx.length - 1] === 0) idx.pop();
      out.vertex = { location: { x: 0, y: 0, z: 0 }, bulge: 0, startWidth: 0, endWidth: 0, flags: 128, faceIndices: idx };
      break;
    }
    case 'POLYLINE_2D':
    case 'POLYLINE_3D':
    case 'POLYLINE_PFACE':
    case 'POLYLINE_MESH':
      out.entity = readPolyline(or, b, out, type);
      break;
    case 'ARC': {
      const center = r.BD3();
      const radius = r.BD();
      const thickness = r.BT();
      const extrusion = r.BE();
      const startAngle = r.BD();
      const endAngle = r.BD();
      const e: ArcEntity = { ...b, type: 'ARC', center, radius, startAngle, endAngle };
      setExtrusion(e, extrusion);
      setThickness(e, thickness);
      out.entity = e;
      break;
    }
    case 'CIRCLE': {
      const center = r.BD3();
      const radius = r.BD();
      const thickness = r.BT();
      const extrusion = r.BE();
      const e: CircleEntity = { ...b, type: 'CIRCLE', center, radius };
      setExtrusion(e, extrusion);
      setThickness(e, thickness);
      out.entity = e;
      break;
    }
    case 'LINE': {
      let start: Vec3;
      let end: Vec3;
      if (ver <= R14) {
        start = r.BD3();
        end = r.BD3();
      } else {
        const zz = r.B();
        const sx = r.RD();
        const ex = r.DD(sx);
        const sy = r.RD();
        const ey = r.DD(sy);
        let sz = 0;
        let ez = 0;
        if (!zz) {
          sz = r.RD();
          ez = r.DD(sz);
        }
        start = { x: sx, y: sy, z: sz };
        end = { x: ex, y: ey, z: ez };
      }
      const thickness = r.BT();
      const extrusion = r.BE();
      const e: LineEntity = { ...b, type: 'LINE', start, end };
      setExtrusion(e, extrusion);
      setThickness(e, thickness);
      out.entity = e;
      break;
    }
    case 'DIMENSION_ORDINATE':
    case 'DIMENSION_LINEAR':
    case 'DIMENSION_ALIGNED':
    case 'DIMENSION_ANG3PT':
    case 'DIMENSION_ANG2LN':
    case 'DIMENSION_RADIUS':
    case 'DIMENSION_DIAMETER':
    case 'ARC_DIMENSION':
    case 'LARGE_RADIAL_DIMENSION':
      out.entity = readDimension(or, b, names, type);
      break;
    case 'POINT': {
      const position = r.BD3();
      const thickness = r.BT();
      const extrusion = r.BE();
      const angle = r.BD();
      const e: PointEntity = { ...b, type: 'POINT', position, angle };
      setExtrusion(e, extrusion);
      setThickness(e, thickness);
      out.entity = e;
      break;
    }
    case '3DFACE': {
      let pts: [Vec3, Vec3, Vec3, Vec3];
      let invis = 0;
      if (ver <= R14) {
        pts = [r.BD3(), r.BD3(), r.BD3(), r.BD3()];
        invis = r.BS();
      } else {
        const noFlags = r.B();
        const zz = r.B();
        const x = r.RD();
        const y = r.RD();
        const z = zz ? 0 : r.RD();
        const p1 = { x, y, z };
        const p2 = r.DD3(p1);
        const p3 = r.DD3(p2);
        const p4 = r.DD3(p3);
        pts = [p1, p2, p3, p4];
        if (!noFlags) invis = r.BS();
      }
      out.entity = { ...b, type: '3DFACE', points: pts, invisibleEdges: invis } as FaceEntity;
      break;
    }
    case 'SOLID':
    case 'TRACE': {
      const thickness = r.BT();
      const elev = r.BD();
      const p: Vec3[] = [];
      for (let i = 0; i < 4; i++) {
        const q = r.RD2();
        p.push({ x: q.x, y: q.y, z: elev });
      }
      const extrusion = r.BE();
      const e: FaceEntity = { ...b, type, points: p as [Vec3, Vec3, Vec3, Vec3], invisibleEdges: 0 };
      setExtrusion(e, extrusion);
      setThickness(e, thickness);
      out.entity = e;
      break;
    }
    case 'SHAPE': {
      const insert = r.BD3();
      const size = r.BD();
      const rotation = r.BD();
      const widthFactor = r.BD();
      const oblique = r.BD();
      const thickness = r.BD();
      const shapeNumber = r.BS();
      const extrusion = r.BD3();
      const sh = hr.H(hb);
      const e: ShapeEntity = { ...b, type: 'SHAPE', insert, size, name: '', shapeNumber, rotation, widthFactor, oblique };
      if (sh) e.styleHandle = hex(sh);
      setExtrusion(e, extrusion);
      setThickness(e, thickness);
      out.entity = e;
      break;
    }
    case 'VIEWPORT':
      out.entity = readViewport(or, b, names);
      break;
    case 'ELLIPSE': {
      const center = r.BD3();
      const majorAxis = r.BD3();
      const extrusion = r.BD3();
      const ratio = r.BD();
      const startParam = r.BD();
      const endParam = r.BD();
      const e: EllipseEntity = { ...b, type: 'ELLIPSE', center, majorAxis, ratio, startParam, endParam };
      setExtrusion(e, extrusion);
      out.entity = e;
      break;
    }
    case 'SPLINE':
    case 'HELIX':
      out.entity = readSpline(or, b, type === 'HELIX');
      break;
    case 'REGION':
    case '3DSOLID':
    case 'BODY':
    case 'SURFACE':
    case 'PLANESURFACE':
    case 'EXTRUDEDSURFACE':
    case 'LOFTEDSURFACE':
    case 'REVOLVEDSURFACE':
    case 'SWEPTSURFACE':
    case 'NURBSURFACE': {
      const e: AcisEntity = { ...b, type };
      // R2000~R2010: 객체 본문의 SAT 자료에서 모서리 선(R2013+는 자료 저장소에서 — build.ts)
      if (type === 'REGION' || type === '3DSOLID' || type === 'BODY') {
        const start = r.pos;
        // R13·R14는 앞의 두 비트 배치가 다를 수 있어 차례로 해 본다
        for (const skip of or.ver <= R14 ? [2, 1, 0] : [2]) {
          try {
            r.pos = start;
            const got = readAcisWires(r, skip);
            if (got?.shape.wires.length) {
              setAcisShape(e, got.shape);
              // DXF(R2000~R2010)에 그대로 옮길 SAT는 판 4.0 이상만(R13·R14의 판 1.x는 AutoCAD DXF가 쓰지 않는 판이라 와이어로 쓴다)
              if (got.sat && Number(got.sat.trim().split(/\s+/)[0]) >= 400) e.sat = got.sat;
              break;
            }
          } catch {
            /* 자료를 풀지 못하면 그리지 않는다(원본 본문은 그대로 남는다) */
          }
        }
      }
      out.entity = e;
      break;
    }
    case 'RAY':
    case 'XLINE': {
      const base = r.BD3();
      const direction = r.BD3();
      out.entity = { ...b, type, base, direction } as XLineEntity;
      break;
    }
    case 'MTEXT': {
      const ext = { height: 0, width: 0 };
      out.entity = readMText(or, b, names, ext);
      out.extents = ext;
      break;
    }
    case 'LEADER':
      out.entity = readLeader(or, b, names);
      break;
    case 'TOLERANCE': {
      if (ver <= R14) {
        r.BS();
        r.BD();
        r.BD();
      }
      const insert = r.BD3();
      const direction = r.BD3();
      const extrusion = r.BD3();
      const text = r.TV();
      const dimStyle = names.dimstyle(hr.H(hb));
      const e: ToleranceEntity = { ...b, type: 'TOLERANCE', dimStyle, insert, text, direction };
      setExtrusion(e, extrusion);
      out.entity = e;
      break;
    }
    case 'MLINE':
      out.entity = readMLine(or, b, names);
      break;
    case 'LWPOLYLINE':
      out.entity = readLwPolyline(or, b);
      break;
    case 'HATCH':
      out.entity = readHatch(or, b, 'HATCH');
      break;
    case 'IMAGE':
    case 'WIPEOUT':
      out.entity = readImage(or, b, type);
      break;
    case 'OLE2FRAME':
    case 'OLEFRAME': {
      const flags = r.BS();
      const mode = ver >= R2000 ? r.BS() : 0;
      const e: Ole2FrameEntity = { ...b, type, upperLeft: { x: 0, y: 0, z: 0 }, lowerRight: { x: 0, y: 0, z: 0 } };
      // R2000+ OLE2FRAME: 자료 길이(BL)·자료·끝 RC. 자료는 DXF 310과 같은 바이트이고 머리에 모서리가 있다(R2000 이전·OLEFRAME은 표본이 없어 그대로)
      if (type === 'OLE2FRAME' && ver >= R2000) {
        try {
          const data = r.rawBytes(r.checkCount(r.BL(), 8));
          const tail = r.RC();
          const c = oleCorners(data);
          if (c) [e.upperLeft, e.lowerRight] = c;
          e.ole = { flags, mode, tail, data };
        } catch {
          /* 배치가 다른 자료는 전처럼 위치를 모르는 채로 둔다(같은 판 DWG로는 원본 본문 그대로 쓴다) */
        }
      }
      out.entity = e;
      break;
    }
    case 'MULTILEADER':
      out.entity = readMLeader(or, b);
      break;
    case 'ACAD_TABLE':
      out.entity = readTable(or, b, names);
      break;
    case 'MESH':
      out.entity = readMesh(or, b);
      break;
    case 'PDFUNDERLAY':
    case 'DWFUNDERLAY':
    case 'DGNUNDERLAY':
      out.entity = readUnderlay(or, b, type);
      break;
    default: {
      const e: UnknownEntity = { ...b, type: 'UNKNOWN', originalType: type };
      if (c.graphics) e.graphics = c.graphics;
      out.entity = e;
      break;
    }
  }
  if (out.entity && c.graphics && out.entity.type !== 'UNKNOWN') {
    // 프록시 그림이 있는 ACIS·기타 도형은 그림 바이트를 남긴다
    if (out.entity.type === 'REGION' || out.entity.type === '3DSOLID' || out.entity.type === 'BODY') {
      (out.entity as unknown as { graphics?: Uint8Array }).graphics = c.graphics;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 블록 참조
// ---------------------------------------------------------------------------

function readInsertScale(r: BitReader, ver: number): Vec3 {
  if (ver <= R14) return r.BD3();
  switch (r.BB()) {
    case 3:
      return { x: 1, y: 1, z: 1 };
    case 1: {
      const y = r.DD(1);
      return { x: 1, y, z: r.DD(1) };
    }
    case 2: {
      const x = r.RD();
      return { x, y: x, z: x };
    }
    default: {
      const x = r.RD();
      const y = r.DD(x);
      return { x, y, z: r.DD(x) };
    }
  }
}

function readInsert(or: ObjectReader, b: Omit<EntityBase, 'type'>, out: ParsedEntity, names: Names, minsert: boolean): InsertEntity {
  const r = or.dat;
  const hr = or.hdl;
  const ver = or.ver;
  const hb = or.h.handle;
  const insert = r.BD3();
  const scale = readInsertScale(r, ver);
  const rotation = r.BD();
  const extrusion = r.BD3();
  const hasAttribs = r.B() === 1;
  let owned = 0;
  // 소유 객체 수는 속성이 있을 때만 있다(사양은 늘 있다고 하지만 ACAD_TABLE 표본으로 확인)
  if (ver >= R2004 && hasAttribs) owned = r.BL();
  let columnCount = 1;
  let rowCount = 1;
  let columnSpacing = 0;
  let rowSpacing = 0;
  if (minsert) {
    columnCount = r.BS();
    rowCount = r.BS();
    columnSpacing = r.BD();
    rowSpacing = r.BD();
  }
  const block = names.block(hr.H(hb));
  if (hasAttribs) {
    if (ver < R2004) {
      out.firstChild = hr.H(hb);
      out.lastChild = hr.H(hb);
    } else {
      hr.checkCount(owned, 8);
      out.children = [];
      for (let i = 0; i < owned; i++) out.children.push(hr.H(hb));
    }
    out.seqend = hr.H(hb);
  }
  // 축척 1은 얼린 점 하나를 함께 쓴다(큰 지도 도면의 블록 참조 수십만 개 — 96차). 속성은 io/dwg/build.ts가 붙인다 — 없으면 함께 쓰는 얼린 빈 배열(735차)
  const e: InsertEntity = { ...b, type: 'INSERT', block, insert, scale: shareUnitScale(scale), rotation, columnCount, rowCount, columnSpacing, rowSpacing, attribs: emptyList() };
  setExtrusion(e, extrusion);
  return e;
}

// ---------------------------------------------------------------------------
// 폴리선
// ---------------------------------------------------------------------------

function readPolyChildren(or: ObjectReader, out: ParsedEntity, owned: number): void {
  const hr = or.hdl;
  const hb = or.h.handle;
  if (or.ver < R2004) {
    out.firstChild = hr.H(hb);
    out.lastChild = hr.H(hb);
  } else {
    hr.checkCount(owned, 8);
    out.children = [];
    for (let i = 0; i < owned; i++) out.children.push(hr.H(hb));
  }
  out.seqend = hr.H(hb);
}

function readPolyline(or: ObjectReader, b: Omit<EntityBase, 'type'>, out: ParsedEntity, type: string): PolylineEntity {
  const r = or.dat;
  const ver = or.ver;
  const e: PolylineEntity = {
    ...b,
    type: 'POLYLINE',
    kind: '2d',
    flags: 0,
    verts: EMPTY_F64,
    bulges: undefined,
    widths: undefined,
    vflags: undefined,
    tangents: undefined,
    faceRecs: undefined,
    elevation: 0,
    defaultStartWidth: 0,
    defaultEndWidth: 0,
    mCount: 0,
    nCount: 0,
    mDensity: 0,
    nDensity: 0,
    smoothType: 0,
  };
  let owned = 0;
  if (type === 'POLYLINE_2D') {
    e.flags = r.BS();
    e.smoothType = r.BS();
    e.defaultStartWidth = r.BD();
    e.defaultEndWidth = r.BD();
    setThickness(e, r.BT());
    e.elevation = r.BD();
    setExtrusion(e, r.BE());
  } else if (type === 'POLYLINE_3D') {
    e.kind = '3d';
    const f75 = r.RC();
    const f70 = r.RC();
    e.flags = 8 | (f70 & 1 ? 1 : 0);
    if (f75 & 1) {
      e.smoothType = 5;
      e.flags |= 4;
    } else if (f75 & 2) {
      e.smoothType = 6;
      e.flags |= 4;
    }
  } else if (type === 'POLYLINE_PFACE') {
    e.kind = 'polyface';
    e.flags = 64;
    e.mCount = r.BS();
    e.nCount = r.BS();
  } else {
    e.kind = 'mesh';
    e.flags = r.BS() | 16;
    e.smoothType = r.BS();
    e.mCount = r.BS();
    e.nCount = r.BS();
    e.mDensity = r.BS();
    e.nDensity = r.BS();
  }
  if (ver >= R2004) owned = r.BL();
  readPolyChildren(or, out, owned);
  return e;
}

function readLwPolyline(or: ObjectReader, b: Omit<EntityBase, 'type'>): LwPolylineEntity {
  const r = or.dat;
  const ver = or.ver;
  const flag = r.BS();
  let constantWidth = 0;
  let elevation = 0;
  let thickness = 0;
  let normal: Vec3 = { x: 0, y: 0, z: 1 };
  if (flag & 4) constantWidth = r.BD();
  if (flag & 8) elevation = r.BD();
  if (flag & 2) thickness = r.BD();
  if (flag & 1) normal = r.BD3();
  const np = r.checkCount(r.BL(), 16);
  let nb = 0;
  let nid = 0;
  let nw = 0;
  if (flag & 16) nb = r.checkCount(r.BL(), 2);
  if (ver >= R2010 && flag & 1024) nid = r.checkCount(r.BL(), 2);
  if (flag & 32) nw = r.checkCount(r.BL(), 4);
  // 정점 평탄 좌표 [x, y, 볼록, …]와 정점별 폭 [시작, 끝, …](모두 +0이면 없음)
  const verts = newF64(np * 3);
  if (ver <= R14) {
    for (let i = 0; i < np; i++) {
      verts[i * 3] = r.RD();
      verts[i * 3 + 1] = r.RD();
    }
  } else if (np > 0) {
    let x = r.RD();
    let y = r.RD();
    verts[0] = x;
    verts[1] = y;
    for (let i = 1; i < np; i++) {
      x = r.DD(x);
      y = r.DD(y);
      verts[i * 3] = x;
      verts[i * 3 + 1] = y;
    }
  }
  for (let i = 0; i < nb; i++) {
    const v = r.BD();
    if (i < np) verts[i * 3 + 2] = v;
  }
  for (let i = 0; i < nid; i++) r.BL();
  let widths: Float64Array | undefined;
  for (let i = 0; i < nw; i++) {
    const s = r.BD();
    const w = r.BD();
    if (i < np) {
      widths ??= newF64(np * 2);
      widths[i * 2] = s;
      widths[i * 2 + 1] = w;
    }
  }
  const e: LwPolylineEntity = { ...b, type: 'LWPOLYLINE', verts, widths: tidyWidths(widths), closed: (flag & 512) !== 0, plinegen: (flag & 256) !== 0, constantWidth, elevation };
  setExtrusion(e, normal);
  setThickness(e, thickness);
  return e;
}

// ---------------------------------------------------------------------------
// 스플라인
// ---------------------------------------------------------------------------

function readSpline(or: ObjectReader, b: Omit<EntityBase, 'type'>, helix: boolean): SplineEntity {
  const r = or.dat;
  const ver = or.ver;
  const first = r.BL();
  let scenario = first;
  let flags = 0;
  let knotParam = -1;
  if (ver >= R2013) {
    // R2013+: 맞춤점 방식(비트 1)이면 맞춤 자료, 매듭 매개변수가 사용자 지정(15)이면 조정점 자료. 비트 4는 닫힘
    const f1 = r.BL();
    knotParam = r.BL();
    if (f1 & 1) scenario = 2;
    if (knotParam === 15) scenario = 1;
    if (f1 & 4) flags |= 1;
  }
  const degree = r.BL();
  const e: SplineEntity = {
    ...b,
    type: 'SPLINE',
    flags: 0,
    degree,
    knots: [],
    controlVerts: EMPTY_F64,
    fitVerts: EMPTY_F64,
    knotTolerance: 0,
    controlTolerance: 0,
    fitTolerance: 0,
  };
  let nknots = 0;
  let nctrl = 0;
  let nfit = 0;
  let weighted = false;
  if (scenario === 2) {
    e.fitTolerance = r.BD();
    const bt = r.BD3();
    const et = r.BD3();
    if (bt.x || bt.y || bt.z) e.startTangent = bt;
    if (et.x || et.y || et.z) e.endTangent = et;
    nfit = r.checkCount(r.BL(), 64);
  } else if (scenario === 1) {
    const rational = r.B();
    const closed = r.B();
    const periodic = r.B();
    if (rational) flags |= 4;
    if (closed) flags |= 1;
    if (periodic) flags |= 2;
    e.knotTolerance = r.BD();
    e.controlTolerance = r.BD();
    nknots = r.checkCount(r.BL(), 2);
    nctrl = r.checkCount(r.BL(), 64);
    weighted = r.B() === 1;
  } else {
    throw new DwgFormatError(`스플라인 종류 ${scenario}`);
  }
  for (let i = 0; i < nknots; i++) e.knots.push(r.BD());
  // 맞춤점만 있는 스플라인의 매듭은 함께 쓰는 얼린 빈 배열(735차 — 아래 fillFitControl은 새 배열을 넣는다)
  e.knots = shareEmpty(e.knots);
  const weights: number[] = [];
  // 조정점·맞춤점은 평탄 좌표로(src/core/flat3.ts)
  const cv: number[] = [];
  for (let i = 0; i < nctrl; i++) {
    const p = r.BD3();
    cv.push(p.x, p.y, p.z);
    if (weighted) weights.push(r.BD());
  }
  e.controlVerts = f64Of(cv);
  if (weighted) e.weights = weights;
  const fv: number[] = [];
  for (let i = 0; i < nfit; i++) {
    const p = r.BD3();
    fv.push(p.x, p.y, p.z);
  }
  e.fitVerts = f64Of(fv);
  // DWG에는 평면 여부가 없어 점들로 판단한다(DXF 70 비트 8)
  const n = planeNormal(unpack3(e.controlVerts.length ? e.controlVerts : e.fitVerts));
  if (n) {
    flags |= 8;
    // 평면 스플라인의 법선 (0, 0, 1)은 얼린 Z축 하나를 함께 쓴다(735차)
    e.normal = shareZAxis(n);
  }
  // AutoCAD가 같은 도면을 DXF로 쓸 때의 70: 첫 값이 1인 맞춤점 스플라인만 1024 + 매듭 매개변수 비트(예: 1064·1160).
  // R2000~R2010의 맞춤점 자료는 현 길이 맞춤점 방식(AutoCAD가 그 DWG를 DXF로 쓰면 1064)
  if (ver >= R2013 && scenario === 2 && first === 1) flags |= splineFitBits(knotParam);
  if (ver < R2013 && scenario === 2) flags |= splineFitBits(0);
  e.flags = flags;
  // 맞춤점 자료만 담긴 DWG: AutoCAD가 다시 구하는 조정점·매듭을 채운다(그 DXF에 적히는 값과 같다)
  if (scenario === 2 && !helix) fillFitControl(e, ver >= R2013 ? knotParam : 0);
  if (helix) {
    r.BS(); // 주 버전
    r.BS(); // 부 버전
    const axisBase = r.BD3();
    const start = r.BD3();
    const axis = r.BD3();
    const radius = r.BD();
    const turns = r.BD();
    const turnHeight = r.BD();
    const ccw = r.B() === 1;
    const constrain = r.RC();
    e.helix = { axisBase, start, axis, radius, turns, turnHeight, ccw, constrain };
  }
  return e;
}

/** 점들이 한 평면에 있으면 단위 법선(모두 한 직선 위면 Z축), 아니면 null */
function planeNormal(pts: Vec3[]): Vec3 | null {
  if (pts.length < 3) return { x: 0, y: 0, z: 1 };
  const p0 = pts[0];
  let ext = 0;
  for (const p of pts) ext = Math.max(ext, Math.abs(p.x - p0.x), Math.abs(p.y - p0.y), Math.abs(p.z - p0.z));
  if (ext === 0) return { x: 0, y: 0, z: 1 };
  const tol = ext * 1e-9;
  let n: Vec3 | null = null;
  let best = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = { x: pts[i].x - p0.x, y: pts[i].y - p0.y, z: pts[i].z - p0.z };
    for (let j = i + 1; j < pts.length; j++) {
      const b = { x: pts[j].x - p0.x, y: pts[j].y - p0.y, z: pts[j].z - p0.z };
      const c = { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
      const len = Math.hypot(c.x, c.y, c.z);
      if (len > best) {
        best = len;
        n = { x: c.x / len, y: c.y / len, z: c.z / len };
      }
    }
    if (best > ext * ext * 1e-3) break;
  }
  if (!n || best <= ext * ext * 1e-12) return { x: 0, y: 0, z: 1 };
  for (const p of pts) {
    const d = (p.x - p0.x) * n.x + (p.y - p0.y) * n.y + (p.z - p0.z) * n.z;
    if (Math.abs(d) > tol) return null;
  }
  if (n.z < 0 || (n.z === 0 && (n.y < 0 || (n.y === 0 && n.x < 0)))) n = { x: -n.x, y: -n.y, z: -n.z };
  return n;
}

// ---------------------------------------------------------------------------
// 여러 줄 문자
// ---------------------------------------------------------------------------

function readMText(or: ObjectReader, b: Omit<EntityBase, 'type'>, names: Names, ext?: { height: number; width: number }): MTextEntity {
  const r = or.dat;
  const hr = or.hdl;
  const ver = or.ver;
  const insert = r.BD3();
  const extrusion = r.BD3();
  const direction = r.BD3();
  const width = r.BD();
  let rectHeight: number | undefined;
  if (ver >= R2007) rectHeight = r.BD();
  const height = r.BD();
  const attachment = r.BS();
  const drawingDirection = r.BS();
  const extH = r.BD(); // 실제 글자 범위(DXF에는 없음)
  const extW = r.BD();
  if (ext) {
    ext.height = extH;
    ext.width = extW;
  }
  const text = r.TV();
  const style = names.style(hr.H(or.h.handle));
  let lineSpacingStyle = 1;
  let lineSpacingFactor = 1;
  if (ver >= R2000) {
    lineSpacingStyle = r.BS();
    lineSpacingFactor = r.BD();
    r.B();
  }
  let backgroundFlags = 0;
  let backgroundScale = 1.5;
  let backgroundColor: CadColor | undefined;
  if (ver >= R2004) {
    backgroundFlags = r.BL();
    if (backgroundFlags & 1 || (ver >= R2018 && backgroundFlags & 0x10)) {
      backgroundScale = r.BD();
      backgroundColor = cmcToCad(r.CMC());
      r.BL(); // 투명도
    }
  }
  const e: MTextEntity = {
    ...b,
    type: 'MTEXT',
    insert,
    height,
    width,
    attachment,
    drawingDirection,
    text,
    style,
    direction: shareXDirection(direction),
    rotation: 0,
    lineSpacingStyle,
    lineSpacingFactor,
    backgroundFlags,
    backgroundScale,
  };
  if (rectHeight !== undefined) e.rectHeight = rectHeight;
  if (backgroundColor) e.backgroundColor = backgroundColor;
  // R2000 이하: 그 판에 칸이 없는 줄 간격(R14 이하)·배경을 AutoCAD 여러 줄 문자 저장 묶음에서(140차)
  if (ver <= R2000 && e.xdata) applyMTextSaveXData(e, ver <= R14, true);
  setExtrusion(e, extrusion);
  if (ver >= R2018) {
    try {
      const notAnnotative = r.B();
      if (notAnnotative) {
        r.BS();
        r.B();
        hr.H(or.h.handle); // 등록 앱
        r.BL();
        r.BD3();
        r.BD3();
        r.BD();
        r.BD();
        r.BD();
        r.BD();
        const ctype = r.BS();
        if (ctype !== 0) {
          const count = r.BL();
          const cw = r.BD();
          const gutter = r.BD();
          const autoHeight = r.B() === 1;
          const flowReversed = r.B() === 1;
          const heights: number[] = [];
          if (!autoHeight && ctype === 2) {
            r.checkCount(count, 2);
            // 음수 높이(내용 높이를 음수로 둔 값)는 DXF처럼 0(지정 안 함)으로 둔다
            for (let i = 0; i < count; i++) heights.push(Math.max(0, r.BD()));
          }
          e.columns = { type: ctype, count, width: cw, gutter, autoHeight, flowReversed, heights };
        }
      }
    } catch {
      // 단 정보는 선택 사항
    }
  }
  return e;
}

// ---------------------------------------------------------------------------
// 치수
// ---------------------------------------------------------------------------

function readDimension(or: ObjectReader, b: Omit<EntityBase, 'type'>, names: Names, type: string): DimensionEntity {
  const r = or.dat;
  const hr = or.hdl;
  const ver = or.ver;
  const hb = or.h.handle;
  if (ver >= R2010) r.RC();
  const extrusion = r.BD3();
  const tm = r.RD2();
  const elev = r.BD();
  const flags1 = r.RC();
  const text = r.TV();
  const textRotation = r.BD();
  const horizontalDirection = r.BD();
  r.BD3(); // 삽입 축척
  r.BD(); // 삽입 회전
  let attachment = 5;
  let lineSpacingStyle = 1;
  let lineSpacingFactor = 1;
  // R2000 전 DWG에는 실제 측정값 칸이 없다(136차): AutoCAD가 같은 도면을 쓴 R13·R14 DXF에도 42가 없어 DXF·R12 리더처럼 NaN(없음)으로 둔다.
  // 전에는 0이라 특성 창 측정값·표시 문자가 0이었다(재야 하면 edit/geom/dimmeasure.ts)
  let measurement = NaN;
  if (ver >= R2000) {
    attachment = r.BS();
    lineSpacingStyle = r.BS();
    lineSpacingFactor = r.BD();
    measurement = r.BD();
  }
  // R2007+: 알 수 없는 비트(DXF 73) 뒤 화살표 반전 1·2(DXF 74·75 — 130차: 실제 도면 3개에 반전 5개)
  let flip1 = 0;
  let flip2 = 0;
  if (ver >= R2007) {
    r.B();
    flip1 = r.B();
    flip2 = r.B();
  }
  const p12 = r.RD2();
  const zero: Vec3 = { x: 0, y: 0, z: 0 };
  const e: DimensionEntity = {
    ...b,
    type: 'DIMENSION',
    block: '',
    dimStyle: '',
    dimType: 0,
    defPoint: zero,
    textMid: { x: tm.x, y: tm.y, z: elev },
    defPoint2: zero,
    defPoint3: zero,
    defPoint4: zero,
    defPoint5: zero,
    text,
    measurement,
    rotation: 0,
    obliqueAngle: 0,
    textRotation,
    horizontalDirection,
    attachment,
    leaderLength: 0,
    lineSpacingStyle,
    lineSpacingFactor,
  };
  if (p12.x || p12.y) e.insertPoint = { x: p12.x, y: p12.y, z: elev };
  if (flip1) e.flipArrow1 = true;
  if (flip2) e.flipArrow2 = true;
  setExtrusion(e, extrusion);
  let dt = 0;
  switch (type) {
    case 'DIMENSION_ORDINATE': {
      dt = 6;
      e.defPoint = r.BD3();
      e.defPoint2 = r.BD3();
      e.defPoint3 = r.BD3();
      if (r.RC() & 1) dt |= 64;
      break;
    }
    case 'DIMENSION_LINEAR':
      dt = 0;
      e.defPoint2 = r.BD3();
      e.defPoint3 = r.BD3();
      e.defPoint = r.BD3();
      e.obliqueAngle = r.BD();
      e.rotation = r.BD();
      break;
    case 'DIMENSION_ALIGNED':
      dt = 1;
      e.defPoint2 = r.BD3();
      e.defPoint3 = r.BD3();
      e.defPoint = r.BD3();
      e.obliqueAngle = r.BD();
      break;
    case 'DIMENSION_ANG3PT':
      dt = 5;
      e.defPoint = r.BD3();
      e.defPoint2 = r.BD3();
      e.defPoint3 = r.BD3();
      e.defPoint4 = r.BD3();
      break;
    case 'DIMENSION_ANG2LN': {
      dt = 2;
      const p16 = r.RD2();
      e.defPoint5 = { x: p16.x, y: p16.y, z: elev };
      e.defPoint2 = r.BD3();
      e.defPoint3 = r.BD3();
      e.defPoint4 = r.BD3();
      e.defPoint = r.BD3();
      break;
    }
    case 'DIMENSION_RADIUS':
      dt = 4;
      e.defPoint = r.BD3();
      e.defPoint4 = r.BD3();
      e.leaderLength = r.BD();
      break;
    case 'DIMENSION_DIAMETER':
      dt = 3;
      e.defPoint4 = r.BD3();
      e.defPoint = r.BD3();
      e.leaderLength = r.BD();
      break;
    case 'ARC_DIMENSION': {
      dt = 5;
      e.subtype = 'ARC_DIMENSION';
      e.defPoint = r.BD3();
      e.defPoint2 = r.BD3();
      e.defPoint3 = r.BD3();
      const center = r.BD3();
      e.defPoint4 = center;
      const partial = r.B() === 1;
      const startAngle = r.BD();
      const endAngle = r.BD();
      const hasLeader = r.B() === 1;
      const l1 = r.BD3();
      const l2 = r.BD3();
      e.arc = { center, start: e.defPoint2, end: e.defPoint3, startAngle, endAngle, partial };
      if (hasLeader) {
        e.arc.leader1 = l1;
        e.arc.leader2 = l2;
      }
      break;
    }
    case 'LARGE_RADIAL_DIMENSION': {
      dt = 4;
      e.subtype = 'LARGE_RADIAL_DIMENSION';
      // 중심(10)·현 점(15)·꺾기 각도·재지정 중심(13)·꺾기 점(14). ObjectARX AcDbRadialDimensionLarge의 실수는 꺾기 각도(jogAngle) 하나이고
      // DXF에서는 40이다 — DXF 리더가 40을 leaderLength로 읽고 DXF·DWG 쓰기가 그 값을 40·이 BD로 쓴다. 전에는 읽고 버려 DWG에서 연 치수를
      // DXF·다른 판 DWG로 저장하면 0이 됐다(158차)
      e.defPoint = r.BD3();
      e.defPoint4 = r.BD3();
      e.leaderLength = r.BD();
      e.defPoint2 = r.BD3();
      e.defPoint3 = r.BD3();
      break;
    }
  }
  if (!(flags1 & 1)) dt |= 128;
  if (flags1 & 2) dt |= 32;
  e.dimType = dt;
  e.dimStyle = names.dimstyle(hr.H(hb));
  e.block = names.block(hr.H(hb));
  return e;
}

// ---------------------------------------------------------------------------
// 지시선
// ---------------------------------------------------------------------------

function readLeader(or: ObjectReader, b: Omit<EntityBase, 'type'>, names: Names): LeaderEntity {
  const r = or.dat;
  const hr = or.hdl;
  const ver = or.ver;
  r.B();
  const creation = r.BS();
  const pathType = r.BS();
  const n = r.checkCount(r.BL(), 64);
  // 정점은 평탄 좌표로(src/core/flat3.ts)
  const verts: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = r.BD3();
    verts.push(p.x, p.y, p.z);
  }
  r.BD3(); // 원점
  const normal = r.BD3();
  const horizontalDirection = r.BD3();
  const blockOffset = r.BD3();
  let annotationOffset: Vec3 | undefined;
  if (ver >= R14) annotationOffset = r.BD3();
  if (ver <= R14) r.BD();
  // R2010+에는 글 상자 크기가 없다(표본으로 확인)
  let textHeight = 0;
  let textWidth = 0;
  if (ver < R2010) {
    textHeight = r.BD();
    textWidth = r.BD();
  }
  const hooklineOnX = r.B() === 1;
  const arrowHead = r.B() === 1;
  if (ver <= R14) {
    r.BS();
    r.BD();
    r.B();
    r.B();
    r.BS();
    r.BS();
    r.B();
    r.B();
  } else {
    r.BS();
    r.B();
    r.B();
  }
  const ann = hr.H(or.h.handle);
  const dimStyle = names.dimstyle(hr.H(or.h.handle));
  const e: LeaderEntity = {
    ...b,
    type: 'LEADER',
    dimStyle,
    verts: f64Of(verts),
    arrowHead,
    pathType,
    creation,
    hooklineDirection: hooklineOnX ? 1 : 0,
    hookline: false,
    textHeight,
    textWidth,
    // 흔한 값(가로 방향 X축·오프셋 원점)은 얼린 점을 함께 쓴다(735차 — 지시선마다 점 셋)
    horizontalDirection: shareXDirection(horizontalDirection),
    blockOffset: shareOrigin(blockOffset),
  };
  if (annotationOffset) e.annotationOffset = shareOrigin(annotationOffset);
  if (ann) e.annotation = hex(ann);
  if (!isZAxis(normal)) {
    e.normal = normal;
    e.extrusion = normal;
  }
  return e;
}

// ---------------------------------------------------------------------------
// 다중선
// ---------------------------------------------------------------------------

function readMLine(or: ObjectReader, b: Omit<EntityBase, 'type'>, names: Names): MLineEntity {
  const r = or.dat;
  const hr = or.hdl;
  const scale = r.BD();
  const justification = r.RC();
  const startPoint = r.BD3();
  const normal = r.BD3();
  const oc = r.BS();
  const lines = r.RC();
  const nv = r.checkCount(r.BS(), 64);
  const vertices: MLineVertex[] = [];
  for (let i = 0; i < nv; i++) {
    const position = r.BD3();
    const direction = r.BD3();
    const miter = r.BD3();
    const elements: MLineVertex['elements'] = [];
    for (let k = 0; k < lines; k++) {
      const np = r.checkCount(r.BS(), 2);
      const params: number[] = [];
      for (let j = 0; j < np; j++) params.push(r.BD());
      const nf = r.checkCount(r.BS(), 2);
      const fillParams: number[] = [];
      for (let j = 0; j < nf; j++) fillParams.push(r.BD());
      elements.push({ params, fillParams });
    }
    vertices.push({ position, direction, miter, elements });
  }
  const sh = hr.H(or.h.handle);
  // 71 플래그를 그대로 담는다(1 정점 있음, 2 닫힘, 4·8 마구리 생략)
  const flags = oc;
  const e: MLineEntity = {
    ...b,
    type: 'MLINE',
    styleName: names.mlinestyle(sh),
    scale,
    justification,
    flags,
    startPoint,
    normal,
    vertices,
    elementCount: lines,
  };
  if (sh) e.styleHandle = hex(sh);
  return e;
}

// ---------------------------------------------------------------------------
// 뷰포트
// ---------------------------------------------------------------------------

function readViewport(or: ObjectReader, b: Omit<EntityBase, 'type'>, names: Names): ViewportEntity {
  const r = or.dat;
  const hr = or.hdl;
  const ver = or.ver;
  const hb = or.h.handle;
  const center = r.BD3();
  const width = r.BD();
  const height = r.BD();
  const e: ViewportEntity = {
    ...b,
    type: 'VIEWPORT',
    center,
    width,
    height,
    status: 0,
    id: 0,
    viewCenter: { x: 0, y: 0 },
    snapBase: { x: 0, y: 0 },
    snapSpacing: { x: 0, y: 0 },
    gridSpacing: { x: 0, y: 0 },
    viewDirection: { x: 0, y: 0, z: 1 },
    viewTarget: { x: 0, y: 0, z: 0 },
    lensLength: 50,
    frontClip: 0,
    backClip: 0,
    viewHeight: 0,
    snapAngle: 0,
    twistAngle: 0,
    circleSides: 100,
    flags: 0,
    frozenLayers: [],
    renderMode: 0,
    ucsPerViewport: false,
  };
  if (ver <= R14) {
    // R13·R14는 보기 정보를 ACAD 확장 자료(MVIEW)에 둔다
    applyMviewXData(e, (v) => names.layer(parseInt(v, 16)));
    return e;
  }
  e.viewTarget = r.BD3();
  e.viewDirection = r.BD3();
  e.twistAngle = r.BD();
  e.viewHeight = r.BD();
  e.lensLength = r.BD();
  e.frontClip = r.BD();
  e.backClip = r.BD();
  e.snapAngle = r.BD();
  e.viewCenter = r.RD2();
  e.snapBase = r.RD2();
  e.snapSpacing = r.RD2();
  e.gridSpacing = r.RD2();
  e.circleSides = r.BS();
  const major = ver >= R2007 ? gridMajorRead(r.BS()) : undefined;
  if (major) e.gridMajor = major;
  const nfrozen = r.checkCount(r.BL(), 0);
  e.flags = r.BL();
  e.styleSheet = r.TV();
  e.renderMode = r.RC();
  r.B();
  e.ucsPerViewport = r.B() === 1;
  e.ucsOrigin = r.BD3();
  e.ucsXAxis = r.BD3();
  e.ucsYAxis = r.BD3();
  // UCS 고도와 직교 유형(DXF 146·79 — 794차)
  const elevation = ucsElevationOf(r.BD());
  if (elevation) e.ucsElevation = elevation;
  const ortho = ucsOrthoRead(r.BS());
  if (ortho) e.ucsOrtho = ortho;
  if (ver >= R2004) {
    // 음영 플롯 방식(DXF 170 — 228차): 1~3만 둔다(0·범위 밖은 쓰기가 0으로 써서 칸이 없어도 같다)
    const shade = viewportShadePlotOf(r.BS());
    if (shade) e.shadePlotMode = shade;
  }
  const lighting = ver >= R2007 ? readLighting(r) : undefined;
  if (lighting) e.lighting = lighting;
  hr.checkCount(nfrozen, 8);
  for (let i = 0; i < nfrozen; i++) {
    const n = names.layer(hr.H(hb));
    if (n) e.frozenLayers.push(n);
  }
  const clip = hr.H(hb);
  if (clip) e.clipBoundary = hex(clip);
  return e;
}

// ---------------------------------------------------------------------------
// 해치
// ---------------------------------------------------------------------------

/** 시계 방향 경계 각도를 반시계 순서로 바꾼다(모델 규칙) */
function ccwAngles(start: number, end: number, ccw: boolean): [number, number] {
  if (ccw) return [start, end];
  return [PI2 - end, PI2 - start];
}

function readHatch(or: ObjectReader, b: Omit<EntityBase, 'type'>, type: 'HATCH'): HatchEntity {
  const r = or.dat;
  const hr = or.hdl;
  const ver = or.ver;
  const hb = or.h.handle;
  const e: HatchEntity = {
    ...b,
    type,
    patternName: '',
    solid: false,
    associative: false,
    hatchStyle: 0,
    patternType: 1,
    patternAngle: 0,
    patternScale: 1,
    patternDouble: false,
    elevation: 0,
    paths: [],
    patternLines: [],
    pixelSize: 0,
    seedPoints: [],
  };
  if (ver >= R2004) {
    const isGrad = r.BL();
    r.BL();
    const angle = r.BD();
    const shift = r.BD();
    const single = r.BL();
    const tint = r.BD();
    const nc = r.checkCount(r.BL(), 8);
    const colors: CadColor[] = [];
    for (let i = 0; i < nc; i++) {
      r.BD(); // 위치(463)
      const aci = r.BS(); // 사양은 '알 수 없음'이라 하지만 DXF 63(ACI)과 같다
      const rgb = r.BLu();
      r.RC();
      colors.push(cmcToCad({ index: aci, rgb }));
    }
    const name = r.TV();
    if (isGrad) {
      e.gradient = {
        enabled: true,
        name,
        color1: colors[0] ?? { aci: 5 },
        color2: colors[1] ?? colors[0] ?? { aci: 2 },
        singleColor: single !== 0,
        tint,
        angle,
        shift,
      };
    }
  }
  e.elevation = r.BD();
  setExtrusion(e, r.BD3());
  e.patternName = r.TV();
  e.solid = r.B() === 1;
  e.associative = r.B() === 1;
  const np = r.checkCount(r.BL(), 8);
  let anyDerived = false;
  const boundaryCounts: number[] = [];
  for (let p = 0; p < np; p++) {
    const flags = r.BL();
    const path: HatchPath = { flags };
    if (flags & 4) anyDerived = true;
    if (!(flags & 2)) {
      const ns = r.checkCount(r.BL(), 8);
      // 모서리는 객체 없이 수 배열 기록으로(src/core/hatchedges.ts)
      const edges: number[] = [];
      for (let s = 0; s < ns; s++) {
        const et = r.RC();
        if (et === 1) {
          const a = r.RD2();
          const b = r.RD2();
          edges.push(EDGE_LINE, a.x, a.y, b.x, b.y);
        } else if (et === 2) {
          const center = r.RD2();
          const radius = r.BD();
          const sa = r.BD();
          const ea = r.BD();
          const ccw = r.B() === 1;
          const [s0, e0] = ccwAngles(sa, ea, ccw);
          edges.push(EDGE_ARC, center.x, center.y, radius, s0, e0, ccw ? 1 : 0);
        } else if (et === 3) {
          const center = r.RD2();
          const majorAxis = r.RD2();
          const ratio = r.BD();
          const sa = r.BD();
          const ea = r.BD();
          const ccw = r.B() === 1;
          const [s0, e0] = ccwAngles(sa, ea, ccw);
          edges.push(EDGE_ELLIPSE, center.x, center.y, majorAxis.x, majorAxis.y, ratio, s0, e0, ccw ? 1 : 0);
        } else if (et === 4) {
          const degree = r.BL();
          const rational = r.B() === 1;
          const periodic = r.B() === 1;
          const nk = r.checkCount(r.BL(), 2);
          const nc = r.checkCount(r.BL(), 128);
          const knots: number[] = [];
          for (let i = 0; i < nk; i++) knots.push(r.BD());
          const controlPoints: Vec2[] = [];
          const weights: number[] = [];
          for (let i = 0; i < nc; i++) {
            controlPoints.push(r.RD2());
            if (rational) weights.push(r.BD());
          }
          const edge: HatchEdge = { type: 'spline', degree, rational, periodic, knots, controlPoints };
          if (rational) edge.weights = weights;
          if (ver >= R2010) {
            const nf = r.checkCount(r.BL(), 128);
            if (nf > 0) {
              const fit: Vec2[] = [];
              for (let i = 0; i < nf; i++) fit.push(r.RD2());
              edge.fitPoints = fit;
              edge.startTangent = r.RD2();
              edge.endTangent = r.RD2();
            }
          }
          packEdge(edge, edges);
        } else {
          throw new DwgFormatError(`해치 경계 종류 ${et}`);
        }
      }
      path.edgeData = edges.slice();
    } else {
      const bulges = r.B() === 1;
      const closed = r.B() === 1;
      const nv = r.checkCount(r.BL(), 128);
      // 정점 평탄 좌표 [x, y, 볼록, …]
      const verts = newF64(nv * 3);
      for (let i = 0; i < nv; i++) {
        const p = r.RD2();
        verts[i * 3] = p.x;
        verts[i * 3 + 1] = p.y;
        if (bulges) verts[i * 3 + 2] = r.BD();
      }
      path.polyline = { closed, verts };
    }
    boundaryCounts.push(r.BL());
    e.paths.push(path);
  }
  e.hatchStyle = r.BS();
  e.patternType = r.BS();
  if (!e.solid) {
    e.patternAngle = r.BD();
    e.patternScale = r.BD();
    e.patternDouble = r.B() === 1;
    const nl = r.checkCount(r.BS(), 8);
    for (let i = 0; i < nl; i++) {
      const angle = r.BD();
      const base = r.BD2();
      const offset = r.BD2();
      const nd = r.checkCount(r.BS(), 2);
      const dashes: number[] = [];
      for (let k = 0; k < nd; k++) dashes.push(r.BD());
      // 대시 없는(실선) 무늬 선의 대시는 함께 쓰는 얼린 빈 배열(736차 — DXF 리더와 같게)
      const pl: HatchPatternLine = { angle, base, offset, dashes: shareEmpty(dashes) };
      e.patternLines.push(pl);
    }
  }
  if (anyDerived) e.pixelSize = r.BD();
  const ns = r.checkCount(r.BL(), 128);
  for (let i = 0; i < ns; i++) e.seedPoints.push(r.RD2());
  // 단색 해치의 무늬 선·씨앗점 없는 해치는 함께 쓰는 얼린 빈 배열(735차 — DXF 리더와 같게)
  e.patternLines = shareEmpty(e.patternLines);
  e.seedPoints = shareEmpty(e.seedPoints);
  // 연관 경계 핸들
  for (let p = 0; p < e.paths.length; p++) {
    const n = boundaryCounts[p];
    if (n > 0 && n < 100000) {
      const src: string[] = [];
      for (let i = 0; i < n; i++) src.push(hex(hr.H(hb)));
      e.paths[p].sources = src;
    }
  }
  return e;
}

// ---------------------------------------------------------------------------
// 이미지·가림막
// ---------------------------------------------------------------------------

function readImage(or: ObjectReader, b: Omit<EntityBase, 'type'>, type: 'IMAGE' | 'WIPEOUT'): ImageEntity {
  const r = or.dat;
  const hr = or.hdl;
  const ver = or.ver;
  r.BL();
  const insert = r.BD3();
  const uVector = r.BD3();
  const vVector = r.BD3();
  const imageSize = r.RD2();
  const displayFlags = r.BS();
  const clipping = r.B() === 1;
  const brightness = r.RC();
  const contrast = r.RC();
  const fade = r.RC();
  let clipInverted: boolean | undefined;
  if (ver >= R2010) clipInverted = r.B() === 1;
  const clipBoundaryType = r.BS();
  const clipBoundary: Vec2[] = [];
  if (clipBoundaryType === 1) {
    clipBoundary.push(r.RD2(), r.RD2());
  } else {
    const n = r.checkCount(r.BL(), 128);
    for (let i = 0; i < n; i++) clipBoundary.push(r.RD2());
    // DXF처럼 다각형 경계는 첫 점으로 닫아 둔다
    const f = clipBoundary[0];
    const l = clipBoundary[clipBoundary.length - 1];
    if (n > 2 && (f.x !== l.x || f.y !== l.y)) clipBoundary.push({ x: f.x, y: f.y });
  }
  const def = hr.H(or.h.handle);
  const e: ImageEntity = { ...b, type, insert, uVector, vVector, imageSize, displayFlags, clipping, brightness, contrast, fade, clipBoundaryType, clipBoundary };
  if (def) e.imageDef = hex(def);
  if (clipInverted) e.clipInverted = true;
  return e;
}

// ---------------------------------------------------------------------------
// 다중 지시선
// ---------------------------------------------------------------------------

function readMLeader(or: ObjectReader, b: Omit<EntityBase, 'type'>): MLeaderEntity {
  const r = or.dat;
  const hr = or.hdl;
  const ver = or.ver;
  const hb = or.h.handle;
  const H = () => hr.H(hb);
  // 모델에 자리가 없는 값은 DXF 그룹 코드로 props에 둔다(DXF·DWG 쓰기용)
  const props: Record<number, number> = {};
  if (ver >= R2010) props[270] = r.BS();
  // MLeaderAnnotContext
  const nroots = r.checkCount(r.BL(), 64);
  const leaders: MLeaderLeader[] = [];
  for (let k = 0; k < nroots; k++) {
    const hasLast = r.B() === 1;
    const hasDogleg = r.B() === 1;
    const lastLeaderPoint = r.BD3();
    const doglegVector = r.BD3();
    const nb = r.checkCount(r.BL(), 128);
    for (let i = 0; i < nb; i++) {
      r.BD3();
      r.BD3();
    }
    const index = r.BL();
    const doglegLength = r.BD();
    const nl = r.checkCount(r.BL(), 64);
    const lines: MLeaderLine[] = [];
    for (let i = 0; i < nl; i++) {
      const npts = r.checkCount(r.BL(), 64);
      const vertices: Vec3[] = [];
      for (let j = 0; j < npts; j++) vertices.push(r.BD3());
      const nbi = r.checkCount(r.BL(), 2);
      const breaks: { start: Vec3; end: Vec3 }[] = [];
      for (let j = 0; j < nbi; j++) {
        r.BL(); // 구간 번호
        const npairs = r.checkCount(r.BL(), 128);
        for (let q = 0; q < npairs; q++) breaks.push({ start: r.BD3(), end: r.BD3() });
      }
      const li = r.BL();
      const line: MLeaderLine = { vertices, index: li };
      if (breaks.length) line.breaks = breaks;
      if (ver >= R2010) {
        r.BS();
        line.color = cmcToCad(r.CMC());
        H();
        r.BL();
        r.BD();
        H();
        r.BL();
      }
      lines.push(line);
    }
    let attachmentDirection = 0;
    if (ver >= R2010) attachmentDirection = r.BS();
    leaders.push({ lastLeaderPoint, doglegVector, doglegLength, hasLastPoint: hasLast, hasDogleg, lines, index, attachmentDirection });
  }
  const scale = r.BD();
  const contentBase = r.BD3();
  const textHeight = r.BD();
  const arrowSize = r.BD();
  const landingGap = r.BD();
  const cprops: Record<number, number> = {};
  cprops[174] = r.BS();
  cprops[175] = r.BS();
  const textAlign = r.BS();
  cprops[176] = textAlign;
  cprops[177] = r.BS();
  const ctx: MLeaderEntity['context'] = {
    scale,
    contentBase,
    textHeight,
    arrowSize,
    landingGap,
    leaders,
    basePoint: { x: 0, y: 0, z: 0 },
    baseDirection: { x: 1, y: 0, z: 0 },
    baseVertical: { x: 0, y: 1, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
  };
  if (r.B()) {
    const text = r.TV();
    const normal = r.BD3();
    const style = H();
    const location = r.BD3();
    const direction = r.BD3();
    const rotation = r.BD();
    const width = r.BD();
    const height = r.BD();
    const lineSpacingFactor = r.BD();
    const lineSpacingStyle = r.BS();
    const color = cmcToCad(r.CMC());
    const attachment = r.BS();
    const flowDirection = r.BS();
    const backgroundColor = cmcToCad(r.CMC());
    const backgroundScale = r.BD();
    const tprops: Record<number, number> = {};
    tprops[92] = r.BL();
    // 사양 순서: 배경색 켜짐(DXF 291), 배경 채우기 켜짐(DXF 292 = backgroundFill)
    tprops[291] = r.B();
    const backgroundFill = r.B() === 1;
    tprops[173] = r.BS();
    tprops[293] = r.B();
    tprops[142] = r.BD();
    tprops[143] = r.BD();
    tprops[294] = r.B();
    const ncs = r.checkCount(r.BL(), 2);
    for (let i = 0; i < ncs; i++) r.BD();
    tprops[295] = r.B();
    r.B();
    ctx.text = {
      text,
      location,
      direction,
      normal,
      rotation,
      width,
      height,
      lineSpacingFactor,
      lineSpacingStyle,
      color,
      attachment: attachment || textAlign + 1,
      flowDirection,
      backgroundFill,
      backgroundColor,
      backgroundScale,
      props: tprops,
    };
    if (style) ctx.text.styleHandle = hex(style);
  } else if (r.B()) {
    const blk = H();
    const normal = r.BD3();
    const location = r.BD3();
    const scaleV = r.BD3();
    const rotation = r.BD();
    const color = cmcToCad(r.CMC());
    const matrix: number[] = [];
    for (let i = 0; i < 16; i++) matrix.push(r.BD());
    ctx.block = { location, normal, scale: scaleV, rotation, color, matrix };
    if (blk) ctx.block.blockHandle = hex(blk);
  }
  ctx.basePoint = r.BD3();
  ctx.baseDirection = r.BD3();
  ctx.baseVertical = r.BD3();
  cprops[297] = r.B();
  if (ver >= R2010) {
    cprops[273] = r.BS();
    cprops[272] = r.BS();
  }
  ctx.props = cprops;
  // MLEADER 본체
  const style = H();
  props[90] = r.BL(); // 재지정 플래그
  const leaderLineType = r.BS();
  const leaderLineColor = cmcToCad(r.CMC());
  const ltype = H();
  const leaderLineWeight = r.BL();
  const landing = r.B() === 1;
  const dogleg = r.B() === 1;
  const doglegLength = r.BD();
  const arrow = H();
  const arrowSz = r.BD();
  const contentType = r.BS();
  const textStyle = H();
  props[173] = r.BS();
  props[95] = r.BS();
  props[174] = r.BS();
  props[175] = r.BS();
  const textColor = cmcToCad(r.CMC());
  const textFrame = r.B() === 1;
  const block = H();
  const blockColor = cmcToCad(r.CMC());
  const blockScale = r.BD3();
  const blockRotation = r.BD();
  const blockConnection = r.BS();
  props[293] = r.B();
  // 화살촉 목록은 R2007까지만 있다(사양의 "-R2007")
  if (ver <= R2007) {
    // 항목마다 자료 흐름에 1비트, 핸들 흐름에 핸들 하나
    const na = hr.checkCount(r.checkCount(r.BL(), 1), 8);
    for (let i = 0; i < na; i++) {
      r.B();
      H();
    }
  }
  const nlab = r.checkCount(r.BL(), 2);
  const blockAttributes: NonNullable<MLeaderEntity['blockAttributes']> = [];
  for (let i = 0; i < nlab; i++) {
    const ad = H();
    const text = r.TV();
    const index = r.BS();
    const width = r.BD();
    blockAttributes.push({ attdefHandle: hex(ad), index, width, text });
  }
  props[294] = r.B();
  props[178] = r.BS();
  props[179] = r.BS();
  const sc = r.BD();
  if (ver >= R2010) {
    props[271] = r.BS();
    props[273] = r.BS();
    props[272] = r.BS();
  }
  if (ver >= R2013) props[295] = r.B();
  const e: MLeaderEntity = {
    ...b,
    type: 'MULTILEADER',
    leaderLineType,
    leaderLineColor,
    // 1/100 mm 값 그대로다(-2 ByBlock). 30은 0.30 mm다
    leaderLineWeight,
    landing,
    dogleg,
    doglegLength,
    arrowSize: arrowSz,
    contentType,
    textColor,
    textFrame,
    blockColor,
    blockScale,
    blockRotation,
    blockConnection,
    scale: sc,
    context: ctx,
  };
  if (style) e.styleHandle = hex(style);
  if (ltype) e.leaderLineTypeHandle = hex(ltype);
  if (arrow) e.arrowHeadHandle = hex(arrow);
  if (textStyle) e.textStyleHandle = hex(textStyle);
  if (block) e.blockHandle = hex(block);
  if (blockAttributes.length) e.blockAttributes = blockAttributes;
  e.props = props;
  return e;
}

// ---------------------------------------------------------------------------
// 표
// ---------------------------------------------------------------------------

function readTable(or: ObjectReader, b: Omit<EntityBase, 'type'>, names: Names): TableEntity {
  const r = or.dat;
  const hr = or.hdl;
  const ver = or.ver;
  const hb = or.h.handle;
  const insert = r.BD3();
  const scale = readInsertScale(r, ver);
  const rotation = r.BD();
  const extrusion = r.BD3();
  const hasAttribs = r.B() === 1;
  let owned = 0;
  if (ver >= R2004 && hasAttribs) owned = r.BL();
  const block = names.block(hr.H(hb));
  if (hasAttribs) {
    if (ver < R2004) {
      hr.H(hb);
      hr.H(hb);
    } else {
      hr.checkCount(owned, 8);
      for (let i = 0; i < owned; i++) hr.H(hb);
    }
    hr.H(hb); // SEQEND
  }
  const e: TableEntity = {
    ...b,
    type: 'ACAD_TABLE',
    block,
    insert,
    direction: { x: Math.cos(rotation), y: Math.sin(rotation), z: 0 },
    scale,
    rotation,
    rows: 0,
    columns: 0,
    rowHeights: [],
    columnWidths: [],
  };
  setExtrusion(e, extrusion);
  // 표 본문 전체를 풀면(tablecodec.ts, 표본 71개가 같은 비트로 다시 써진다) DXF와 같은 원본 태그(병합·셀 재지정)도 만든다.
  const save = { d: r.pos, h: hr.pos, s: or.str.pos };
  const full = decodeTableBody(or, e, (h) => names.style(h));
  /** 행 × 열이 한도 안이어도 칸을 펼치지 못한다: 한도를 넘는 표와 같이 마무리가 셀 없는 표로 두고 경고한다(core/finalize.ts) */
  const tooLarge = (): TableEntity => {
    e.rows = TABLE_CELL_LIMIT + 1;
    e.columns = 1;
    return e;
  };
  if (full === TABLE_TOO_LARGE) return tooLarge();
  if (full) {
    e.rows = full.rows;
    e.columns = full.columns;
    e.rowHeights = full.rowHeights;
    e.columnWidths = full.columnWidths;
    e.cells = full.cells;
    if (full.tableStyle) e.tableStyle = full.tableStyle;
    e.raw = full.raw;
    e.rawVersion = `AC${ver}`;
    return e;
  }
  r.pos = save.d;
  hr.pos = save.h;
  or.str.pos = save.s;
  // 셀 자료는 선택 사항: 읽다 실패해도 표 도형은 남긴다(그림은 익명 *T 블록).
  // 행·열 크기를 다 읽은 뒤 셀에서 멈추면 크기는 살리고 셀 문자만 버린다.
  try {
    if (ver >= R2010) readTableContentR24(or, e);
    else readTableCellsOld(or, e);
  } catch {
    delete e.cells;
    if (e.rowHeights.length !== e.rows || e.columnWidths.length !== e.columns) {
      e.rows = 0;
      e.columns = 0;
      e.rowHeights = [];
      e.columnWidths = [];
    }
  }
  // 본문 끝을 망가뜨려 위의 검사를 피해도 셀 없이 크기만 남은 큰 표를 두지 않는다(고르거나 저장할 때 칸마다 객체를 만든다)
  return !e.cells && e.rows * e.columns > TABLE_EMPTY_CELLS ? tooLarge() : e;
}

// ---------------------------------------------------------------------------
// 메시·참조 밑그림
// ---------------------------------------------------------------------------

function readMesh(or: ObjectReader, b: Omit<EntityBase, 'type'>): MeshEntity {
  const r = or.dat;
  r.BS(); // 버전
  r.B(); // 접힘 혼합
  const subdivision = r.BL();
  // 정점·면·모서리는 수 배열로(src/core/meshdata.ts)
  const nv = r.checkCount(r.BL(), 64);
  const verts: number[] = [];
  for (let i = 0; i < nv; i++) {
    const p = r.BD3();
    verts.push(p.x, p.y, p.z);
  }
  const nf = r.checkCount(r.BL(), 2);
  const faceData: number[] = [];
  for (let i = 0; i < nf; ) {
    const n = r.BL();
    i++;
    if (n <= 0 || n > nf) break;
    faceData.push(n);
    for (let k = 0; k < n; k++) faceData.push(r.BL());
    i += n;
  }
  const ne = r.checkCount(r.BL(), 2);
  const edgePairs: number[] = [];
  for (let i = 0; i < ne; i++) {
    const a = r.BL();
    edgePairs.push(a, r.BL());
  }
  return { ...b, type: 'MESH', verts: f64Of(verts), faceData: faceData.slice(), edgePairs: edgePairs.slice(), subdivision };
}

function readUnderlay(or: ObjectReader, b: Omit<EntityBase, 'type'>, type: UnderlayEntity['type']): UnderlayEntity {
  const r = or.dat;
  const hr = or.hdl;
  // 실제 파일 순서: 돌출 방향, 삽입점, 회전, 축척(사양에 없는 객체라 표본으로 확인)
  const extrusion = r.BD3();
  const insert = r.BD3();
  const rotation = r.BD();
  const scale = r.BD3();
  const flags = r.RC();
  const contrast = r.RC();
  const fade = r.RC();
  const n = r.checkCount(r.BL(), 128);
  const clipBoundary: Vec2[] = [];
  for (let i = 0; i < n; i++) clipBoundary.push(r.RD2());
  const def = hr.H(or.h.handle);
  const e: UnderlayEntity = { ...b, type, insert, scale, rotation, flags, contrast, fade, clipBoundary };
  if (def) e.definition = hex(def);
  setExtrusion(e, extrusion);
  return e;
}

/**
 * ACIS 객체 본문(ODA 명세 20.4.32 3DSOLID): 비었음 B, 모름 B, 판 BS — 판 1이면 (크기 BL, 감춘 SAT 바이트)… 0으로 끝,
 * 판 2이면 SAB(끝 표지까지). 모서리 선만 돌려준다
 */
function readAcisWires(r: BitReader, lead = 2): { shape: AcisShape; sat?: string } | null {
  if (lead >= 1 && r.B()) return null;
  if (lead >= 2) r.B();
  const version = r.BS();
  if (version === 1) {
    const parts: number[] = [];
    for (let guard = 0; guard < 100000; guard++) {
      const size = r.BL();
      if (!size) break;
      r.checkCount(size, 8);
      for (let i = 0; i < size; i++) parts.push(r.RC());
    }
    if (!parts.length) return null;
    const sat = decodeSatBytes(Uint8Array.from(parts));
    return { shape: satShape(sat), sat };
  }
  if (version === 2) {
    // SAB: 끝 표지("End-of-ACIS-data"·"End-of-ASM-data")까지
    const bytes: number[] = [];
    const tail = /End\x0e\x02of\x0e[\x03\x04](ACIS|ASM)\x0d\x04data$/;
    for (let guard = 0; guard < 50000000 && r.pos + 8 <= r.end; guard++) {
      const c = r.RC();
      bytes.push(c);
      // 표지는 "data"로 끝난다: 'a'가 나올 때만 끝 32바이트를 맞춰 본다
      if (c === 0x61 && tail.test(String.fromCharCode(...bytes.slice(-32)))) break;
    }
    const w = sabShape(Uint8Array.from(bytes));
    return w ? { shape: w } : null;
  }
  return null;
}
