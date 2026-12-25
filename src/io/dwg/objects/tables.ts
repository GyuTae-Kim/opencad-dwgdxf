/** 표 제어 객체와 표 레코드(사양 20.4.51~20.4.70) */
import type { CadColor, DefaultLighting, LinetypeElement, Vec2, Vec3, ViewProjection } from '../../../core/model';
import type { BitReader, DwgColor } from '../bitstream';
import { cmcToCad, readLighting } from '../color';
import { lineweightFromIndex } from '../lineweight';
import { R14, R2000, R2004, R2007, R2010 } from '../version';
import { gridMajorRead } from '../../../core/finalize';
import type { ObjectReader } from './reader';

export interface ControlObject {
  handle: number;
  typeName: string;
  entries: number[];
  /** BLOCK_CONTROL: 모형·배치 공간, LTYPE_CONTROL: ByLayer·ByBlock */
  extra: number[];
}

export interface RecordCommon {
  handle: number;
  typeName: string;
  name: string;
  /** 70 플래그(64·16 비트 포함) */
  flags: number;
  xrefIndex: number;
  owner: number;
  xdict: number;
  xrefBlock: number;
}

export interface LayerRec extends RecordCommon {
  color: CadColor;
  off: boolean;
  frozen: boolean;
  locked: boolean;
  plot: boolean;
  lineweight: number;
  ltype: number;
  plotStyle: number;
  material: number;
  transparency: number;
}

export interface StyleRec extends RecordCommon {
  height: number;
  widthFactor: number;
  oblique: number;
  generation: number;
  lastHeight: number;
  font: string;
  bigFont: string;
}

export interface LtypeRec extends RecordCommon {
  description: string;
  patternLength: number;
  elements: (LinetypeElement & { shapeFile: number })[];
}

export interface DimStyleRec extends RecordCommon {
  vars: Record<string, number | string>;
  /** 변수 이름 → 핸들(이름으로 풀 것) */
  handleVars: Record<string, number>;
}

export interface BlockHeaderRec extends RecordCommon {
  anonymous: boolean;
  hasAttribs: boolean;
  isXref: boolean;
  isOverlaid: boolean;
  /** 불러오지 않은(언로드한) 외부 참조 */
  unloaded: boolean;
  basePoint: Vec3;
  xrefPath: string;
  description: string;
  insertUnits: number;
  explodable: boolean;
  scalable: boolean;
  blockEntity: number;
  endBlk: number;
  firstEntity: number;
  lastEntity: number;
  owned: number[] | null;
  layout: number;
}

export interface VportRec extends RecordCommon {
  height: number;
  aspect: number;
  center: Vec2;
  target: Vec3;
  direction: Vec3;
  twist: number;
  lens: number;
  lowerLeft: Vec2;
  upperRight: Vec2;
  snapBase: Vec2;
  snapSpacing: Vec2;
  gridSpacing: Vec2;
  /** 스냅 스타일(0 표준, 1 등각투영)·등각평면(0 왼쪽, 1 위, 2 오른쪽) */
  snapStyle: number;
  snapIsoPair: number;
  /** 스냅 회전 각도(라디안 — 749차) */
  snapAngle: number;
  lighting?: DefaultLighting;
  gridMajor?: number;
}

export interface ViewRec extends RecordCommon {
  height: number;
  width: number;
  center: Vec2;
  target: Vec3;
  direction: Vec3;
  twist: number;
  /** R2000+ 렌더 모드 RC(DXF 281 — 232차). 본문을 종이 공간 비트까지 읽었을 때만, 아니면 0 */
  renderMode: number;
  /**
   * 렌즈·앞뒤 자르기 BD 셋과 보기 모드 비트 넷(DXF 42·43·44·71 — 233차, 거르기 전 값). 본문을 종이 공간 비트까지 읽었을 때만, 아니면 undefined.
   * 범위·기본값은 build가 viewProjectionRead로 거른다
   */
  projection?: ViewProjection;
}

export interface UcsRec extends RecordCommon {
  origin: Vec3;
  xAxis: Vec3;
  yAxis: Vec3;
  /** R2000+ 고도 BD(DXF 146 — 235차, 거르기 전 값). R13·R14이거나 본문이 짧으면 0 */
  elevation: number;
}

export type TableRecord = LayerRec | StyleRec | LtypeRec | DimStyleRec | BlockHeaderRec | VportRec | ViewRec | UcsRec | RecordCommon;

export function readControl(or: ObjectReader): ControlObject {
  or.commonObject();
  const h = or.h;
  const r = or.dat;
  const n = r.BL();
  const hr = or.hdl;
  const entries: number[] = [];
  // 핸들 하나는 1바이트 이상이다. 작은 객체가 100만 개라고 적어도 남은 비트로 막는다
  const count = n >= 0 && n < 1000000 && n * 8 <= hr.remainingBits() + 64 ? n : 0;
  for (let i = 0; i < count; i++) entries.push(hr.H(h.handle));
  const extra: number[] = [];
  if (h.typeName === 'BLOCK_CONTROL' || h.typeName === 'LTYPE_CONTROL') {
    for (let i = 0; i < 2 && hr.pos < hr.end - 7; i++) extra.push(hr.H(h.handle));
  }
  return { handle: h.handle, typeName: h.typeName, entries, extra };
}

/** 표 레코드 공통: 이름, 플래그, 외부 참조 */
function recordCommon(or: ObjectReader): RecordCommon {
  or.commonObject();
  const h = or.h;
  const r = or.dat;
  // R2007 이전 DWG는 코드 페이지에 없는 글자를 \U+XXXX로 적는다: DXF 리더처럼 이름은 풀어 둔다(쓰기가 다시 감춘다 — 724차부터 객체의 글은 TV가 푼다, bitstream.ts plain)
  const name = r.TV();
  let flags = 0;
  // 64(참조됨) 비트는 DXF가 쓰지 않으므로 담지 않는다
  r.B();
  // R2007+에는 외부 참조 번호(BS)가 없다(실제 파일 기준)
  const xrefIndex = or.ver >= R2007 ? -1 : r.BS() - 1;
  if (r.B()) flags |= 16;
  return { handle: h.handle, typeName: h.typeName, name, flags, xrefIndex, owner: h.owner, xdict: h.xdict, xrefBlock: 0 };
}

export function readLayer(or: ObjectReader): LayerRec {
  const rc = recordCommon(or);
  const r = or.dat;
  const ver = or.ver;
  let frozen = false;
  let on = true;
  let locked = false;
  let plot = true;
  let lw = -3;
  if (ver <= R14) {
    frozen = r.B() === 1;
    on = r.B() === 0; // 사양은 '켜짐'이라 하지만 실제로는 1이 꺼짐
    if (r.B()) rc.flags |= 2;
    locked = r.B() === 1;
  } else {
    const v = r.BS();
    frozen = (v & 1) !== 0;
    on = (v & 2) === 0;
    if (v & 4) rc.flags |= 2;
    locked = (v & 8) !== 0;
    plot = (v & 16) !== 0;
    lw = lineweightFromIndex((v & 0x3e0) >> 5);
  }
  if (frozen) rc.flags |= 1;
  if (locked) rc.flags |= 4;
  const c: DwgColor = r.CMC();
  let color = cmcToCad(c);
  if (color.aci < 0) {
    on = false;
    color = { ...color, aci: -color.aci };
  }
  const hr = or.hdl;
  rc.xrefBlock = hr.H(rc.handle);
  let plotStyle = 0;
  if (ver >= R2000) plotStyle = hr.H(rc.handle);
  const material = ver >= R2007 ? hr.H(rc.handle) : 0;
  const ltype = hr.H(rc.handle);
  return { ...rc, color, off: !on, frozen, locked, plot, lineweight: lw, ltype, plotStyle, material, transparency: 255 };
}

export function readStyle(or: ObjectReader): StyleRec {
  const rc = recordCommon(or);
  const r = or.dat;
  // 사양 표의 설명과 달리 첫 비트가 쉐이프 파일(70 비트 1), 둘째가 세로 쓰기(비트 4)다
  if (r.B()) rc.flags |= 1;
  if (r.B()) rc.flags |= 4;
  const height = r.BD();
  const widthFactor = r.BD();
  const oblique = r.BD();
  const generation = r.RC();
  const lastHeight = r.BD();
  const font = r.TV();
  const bigFont = r.TV();
  rc.xrefBlock = or.hdl.H(rc.handle);
  return { ...rc, height, widthFactor, oblique, generation, lastHeight, font, bigFont };
}

export function readLtype(or: ObjectReader): LtypeRec {
  const rc = recordCommon(or);
  const r = or.dat;
  const ver = or.ver;
  const description = r.TV();
  const patternLength = r.BD();
  r.RC(); // 정렬 'A'
  const n = r.RC();
  const elements: LtypeRec['elements'] = [];
  let anyText = false;
  for (let i = 0; i < n; i++) {
    const length = r.BD();
    const code = r.BS();
    const ox = r.RD();
    const oy = r.RD();
    const scale = r.BD();
    const rotation = r.BD();
    const flags = r.BS();
    if (flags & 2) anyText = true;
    const el: LinetypeElement & { shapeFile: number; textOffset?: number } = {
      length,
      // 74(1 절대 회전, 2 문자, 4 쉐이프, 8은 R2010+ DXF도 그대로 쓴다)
      flags,
      scale,
      rotation,
      offset: { x: ox, y: oy },
      shapeFile: 0,
    };
    if (flags & 4) el.shapeNumber = code;
    if (flags & 2) el.textOffset = code;
    elements.push(el);
  }
  // 문자열 영역
  let area: Uint8Array | null = null;
  let unicode = false;
  if (ver <= R2004) {
    area = new Uint8Array(256);
    for (let i = 0; i < 256; i++) area[i] = r.RC();
  } else if (anyText) {
    area = new Uint8Array(512);
    for (let i = 0; i < 512; i++) area[i] = r.RC();
    unicode = true;
  }
  if (area) {
    for (const el of elements as (LinetypeElement & { textOffset?: number })[]) {
      if (el.textOffset === undefined) continue;
      el.text = areaString(area, el.textOffset, unicode, r.decoder);
      delete el.textOffset;
    }
  }
  const hr = or.hdl;
  rc.xrefBlock = hr.H(rc.handle);
  for (const el of elements) {
    if (hr.pos + 8 > hr.end) break;
    el.shapeFile = hr.H(rc.handle);
  }
  return { ...rc, description, patternLength, elements };
}

function areaString(area: Uint8Array, off: number, unicode: boolean, decoder: TextDecoder): string {
  if (unicode) {
    let s = '';
    for (let i = off; i + 1 < area.length; i += 2) {
      const c = area[i] | (area[i + 1] << 8);
      if (c === 0) break;
      s += String.fromCharCode(c);
    }
    return s;
  }
  let e = off;
  while (e < area.length && area[e] !== 0) e++;
  return decoder.decode(area.subarray(off, e));
}

export function readBlockHeader(or: ObjectReader): BlockHeaderRec {
  const rc = recordCommon(or);
  const r = or.dat;
  const ver = or.ver;
  const anonymous = r.B() === 1;
  const hasAttribs = r.B() === 1;
  const isXref = r.B() === 1;
  const isOverlaid = r.B() === 1;
  if (anonymous) rc.flags |= 1;
  if (hasAttribs) rc.flags |= 2;
  if (isXref) rc.flags |= 4;
  if (isOverlaid) rc.flags |= 8;
  // DWG의 이 비트는 "불러오지 않음(언로드)"이다. DXF 70의 32는 반대로 "확인됨(불러옴)"이라 따로 둔다.
  const unloaded = ver >= R2000 && r.B() === 1;
  if ((isXref || isOverlaid) && !unloaded) rc.flags |= 32;
  // R2004+의 소유 객체 수·핸들은 외부 참조·덧씌우기 블록에는 없다(ODA 명세, AutoCAD가 만든 외부 참조 DWG로 확인)
  const owns = ver >= R2004 && !isXref && !isOverlaid;
  let ownedCount = 0;
  if (owns) ownedCount = r.BL();
  const basePoint = r.BD3();
  const xrefPath = r.TV();
  let insertCount = 0;
  let description = '';
  let insertUnits = 0;
  let explodable = true;
  let scalable = true;
  if (ver >= R2000) {
    for (let guard = 0; guard < 1000000; guard++) {
      if (r.RC() === 0) break;
      insertCount++;
    }
    description = r.TV();
    const preview = r.BL();
    if (preview > 0) {
      r.checkCount(preview, 8);
      r.pos += preview * 8;
    }
  }
  if (ver >= R2007) {
    insertUnits = r.BS();
    explodable = r.B() === 1;
    scalable = r.RC() !== 0;
  }
  const hr = or.hdl;
  const base = rc.handle;
  hr.H(base); // NULL
  const blockEntity = hr.H(base);
  let firstEntity = 0;
  let lastEntity = 0;
  let owned: number[] | null = null;
  if (ver < R2004) {
    if (!isXref && !isOverlaid) {
      firstEntity = hr.H(base);
      lastEntity = hr.H(base);
    }
  } else {
    owned = [];
    if (owns) {
      if (ownedCount < 0 || ownedCount > 10000000) ownedCount = 0;
      hr.checkCount(ownedCount, 8);
      for (let i = 0; i < ownedCount; i++) owned.push(hr.H(base));
    }
  }
  const endBlk = hr.H(base);
  let layout = 0;
  if (ver >= R2000) {
    for (let i = 0; i < insertCount && hr.pos < hr.end; i++) hr.H(base);
    if (hr.pos + 8 <= hr.end) layout = hr.H(base);
  }
  return {
    ...rc,
    anonymous,
    hasAttribs,
    isXref,
    isOverlaid,
    unloaded,
    basePoint,
    xrefPath,
    description,
    insertUnits,
    explodable,
    scalable,
    blockEntity,
    endBlk,
    firstEntity,
    lastEntity,
    owned,
    layout,
  };
}

/** VIEW·VPORT의 보기 모드(4비트) */
function viewMode(r: BitReader): number {
  let m = 0;
  if (r.B()) m |= 1;
  if (r.B()) m |= 2;
  if (r.B()) m |= 4;
  if (!r.B()) m |= 16;
  return m;
}

export function readVport(or: ObjectReader): VportRec {
  const rc = recordCommon(or);
  const r = or.dat;
  const ver = or.ver;
  const height = r.BD();
  const aspect = r.BD();
  const center = r.RD2();
  const target = r.BD3();
  const direction = r.BD3();
  const twist = r.BD();
  const lens = r.BD();
  r.BD();
  r.BD();
  viewMode(r);
  if (ver >= R2000) r.RC();
  const lighting = ver >= R2007 ? readLighting(r) : undefined;
  const lowerLeft = r.RD2();
  const upperRight = r.RD2();
  r.B(); // UCSFOLLOW
  r.BS();
  r.B();
  r.B();
  r.B();
  r.B();
  const gridSpacing = r.RD2();
  r.B(); // 스냅 켜기
  const snapStyle = r.B();
  const snapIsoPair = r.BS();
  const snapAngle = r.BD();
  const snapBase = r.RD2();
  const snapSpacing = r.RD2();
  // UCS(이 앱은 표준 좌표계로 쓴다)를 지나 격자 표시 비트와 주 격자선 사이의 칸 수(DXF 61 — 794차)
  let gridMajor: number | undefined;
  if (ver >= R2007) {
    try {
      r.B();
      r.B();
      for (let i = 0; i < 3; i++) r.BD3();
      r.BD();
      r.BS();
      r.BS();
      const n = r.BS();
      if (!r.overflowed()) gridMajor = gridMajorRead(n);
    } catch {
      /* 본문이 짧으면 처음 값으로 둔다(readUcs와 같다) */
    }
  }
  return {
    ...rc,
    height,
    aspect: height !== 0 ? aspect / height : aspect,
    center,
    target,
    direction,
    twist,
    lens,
    lowerLeft,
    upperRight,
    snapBase,
    snapSpacing,
    gridSpacing,
    snapStyle,
    snapIsoPair,
    snapAngle,
    lighting,
    gridMajor,
  };
}

export function readView(or: ObjectReader): ViewRec {
  const rc = recordCommon(or);
  const r = or.dat;
  const ver = or.ver;
  const height = r.BD();
  const width = r.BD();
  const center = r.RD2();
  const target = r.BD3();
  const direction = r.BD3();
  const twist = r.BD();
  // 종이 공간 비트(DXF 70 비트 1 — DXF 참조서 VIEW "paper space view"): VPORT와 같은 머리(렌즈·앞뒤 자르기·보기 모드·R2000+ 렌더 모드·
  // R2007+ 조명 칸 — readVport) 뒤의 B다(쓰기 writer/tables.ts view와 같은 배치). 전에는 읽지 않아 종이 공간 뷰가 모형 뷰가 됐다(153차).
  // 본문이 짧아 읽지 못하면 전처럼 둔다
  let renderMode = 0;
  let projection: ViewProjection | undefined;
  try {
    // 렌즈·앞뒤 자르기·보기 모드(DXF 42·43·44·71 — 233차): 전에는 읽고 버렸다. 보기 모드 비트 넷은 R13~R14·R2000+ 모두 같은 배치(1·2·4·16의 반대 —
    // DXF 71의 8(UCS 따라감)은 자리가 없다). 렌더 모드와 같이 종이 공간 비트까지 읽혔을 때만 둔다
    const lensLength = r.BD();
    const frontClip = r.BD();
    const backClip = r.BD();
    const vm = viewMode(r);
    // 렌더 모드(DXF 281 — 232차): 전에는 읽고 버렸다. 종이 공간 비트까지 읽혔을 때만 둔다(범위는 build가 viewRenderModeOf로 거른다)
    const mode = ver >= R2000 ? r.RC() : 0;
    if (ver >= R2007) {
      r.B();
      r.RC();
      r.BD();
      r.BD();
      r.CMC();
    }
    if (r.B()) rc.flags |= 1;
    renderMode = mode;
    projection = { viewMode: vm, lensLength, frontClip, backClip };
  } catch {
    /* 종이 공간 비트·렌더 모드·보기 모드 묶음 없이 전처럼 */
  }
  return { ...rc, height, width, center, target, direction, twist, renderMode, projection };
}

export function readUcs(or: ObjectReader): UcsRec {
  const rc = recordCommon(or);
  const r = or.dat;
  const origin = r.BD3();
  const xAxis = r.BD3();
  const yAxis = r.BD3();
  // 고도(DXF 146 — 235차): R2000+는 Y 축 바로 뒤 BD다(쓰기 writer/tables.ts ucs가 그 자리에 BD·BS·BS를 쓴다 — 셋 가운데 실수는 고도 하나. VIEW 연결 UCS·
  // VIEWPORT 도형의 UCS도 Y 축 뒤 고도 BD·직교 유형 BS 꼴). 전에는 Y 축에서 멈췄다. 고도가 첫 칸이라 뒤 칸(직교 유형 등)은 읽지 않는다.
  // 본문이 짧으면(옛 판·깨진 레코드) 전처럼 0 — 비트 리더는 자료 끝을 넘어도 버퍼 안이면 던지지 않아 자료 흐름을 넘었는지도 본다. 범위는 build가 ucsElevationOf로 거른다
  let elevation = 0;
  if (or.ver >= R2000) {
    try {
      const e = r.BD();
      if (!r.overflowed()) elevation = e;
    } catch {
      /* 고도 없이 전처럼 */
    }
  }
  return { ...rc, origin, xAxis, yAxis, elevation };
}

export function readSimpleRecord(or: ObjectReader): RecordCommon {
  const rc = recordCommon(or);
  if (rc.typeName === 'VPENT_HEADER') {
    if (or.dat.B()) rc.flags |= 1;
  }
  return rc;
}

/** DIMSTYLE: 변수를 DXF 이름으로 */
export function readDimStyle(or: ObjectReader): DimStyleRec {
  const rc = recordCommon(or);
  const r = or.dat;
  const ver = or.ver;
  const v: Record<string, number | string> = {};
  const B = (n: string) => (v[n] = r.B());
  const BS = (n: string) => (v[n] = r.BS());
  const BD = (n: string) => (v[n] = r.BD());
  const RC = (n: string) => (v[n] = r.RC());
  const CMC = (n: string) => (v[n] = cmcToCad(r.CMC()).aci);
  if (ver <= R14) {
    for (const n of ['DIMTOL', 'DIMLIM', 'DIMTIH', 'DIMTOH', 'DIMSE1', 'DIMSE2', 'DIMALT', 'DIMTOFL', 'DIMSAH', 'DIMTIX', 'DIMSOXD']) B(n);
    RC('DIMALTD');
    RC('DIMZIN');
    B('DIMSD1');
    B('DIMSD2');
    RC('DIMTOLJ');
    RC('DIMJUST');
    RC('DIMFIT');
    B('DIMUPT');
    RC('DIMTZIN');
    RC('DIMALTZ');
    RC('DIMALTTZ');
    RC('DIMTAD');
    BS('DIMUNIT');
    BS('DIMAUNIT');
    BS('DIMDEC');
    BS('DIMTDEC');
    BS('DIMALTU');
    BS('DIMALTTD');
    for (const n of ['DIMSCALE', 'DIMASZ', 'DIMEXO', 'DIMDLI', 'DIMEXE', 'DIMRND', 'DIMDLE', 'DIMTP', 'DIMTM', 'DIMTXT', 'DIMCEN', 'DIMTSZ', 'DIMALTF', 'DIMLFAC', 'DIMTVP', 'DIMTFAC', 'DIMGAP']) BD(n);
    v.DIMPOST = r.T();
    v.DIMAPOST = r.T();
    v.DIMBLK = r.T();
    v.DIMBLK1 = r.T();
    v.DIMBLK2 = r.T();
    BS('DIMCLRD');
    BS('DIMCLRE');
    BS('DIMCLRT');
  } else {
    v.DIMPOST = r.TV();
    v.DIMAPOST = r.TV();
    for (const n of ['DIMSCALE', 'DIMASZ', 'DIMEXO', 'DIMDLI', 'DIMEXE', 'DIMRND', 'DIMDLE', 'DIMTP', 'DIMTM']) BD(n);
    if (ver >= R2007) {
      BD('DIMFXL');
      BD('DIMJOGANG');
      BS('DIMTFILL');
      CMC('DIMTFILLCLR');
    }
    for (const n of ['DIMTOL', 'DIMLIM', 'DIMTIH', 'DIMTOH', 'DIMSE1', 'DIMSE2']) B(n);
    BS('DIMTAD');
    BS('DIMZIN');
    BS('DIMAZIN');
    if (ver >= R2007) BS('DIMARCSYM');
    for (const n of ['DIMTXT', 'DIMCEN', 'DIMTSZ', 'DIMALTF', 'DIMLFAC', 'DIMTVP', 'DIMTFAC', 'DIMGAP', 'DIMALTRND']) BD(n);
    B('DIMALT');
    BS('DIMALTD');
    B('DIMTOFL');
    B('DIMSAH');
    B('DIMTIX');
    B('DIMSOXD');
    CMC('DIMCLRD');
    CMC('DIMCLRE');
    CMC('DIMCLRT');
    for (const n of ['DIMADEC', 'DIMDEC', 'DIMTDEC', 'DIMALTU', 'DIMALTTD', 'DIMAUNIT', 'DIMFRAC', 'DIMLUNIT', 'DIMDSEP', 'DIMTMOVE', 'DIMJUST']) BS(n);
    B('DIMSD1');
    B('DIMSD2');
    BS('DIMTOLJ');
    BS('DIMTZIN');
    BS('DIMALTZ');
    BS('DIMALTTZ');
    B('DIMUPT');
    BS('DIMATFIT');
    if (ver >= R2007) B('DIMFXLON');
    if (ver >= R2010) {
      B('DIMTXTDIRECTION');
      BD('DIMALTMZF');
      v.DIMALTMZS = r.TV();
      BD('DIMMZF');
      v.DIMMZS = r.TV();
    }
    // 1/100 mm 값 그대로다(-1 ByLayer, -2 ByBlock). 30은 0.30 mm다
    v.DIMLWD = r.BS();
    v.DIMLWE = r.BS();
  }
  if (r.B()) rc.flags |= 1;
  const hr = or.hdl;
  const base = rc.handle;
  rc.xrefBlock = hr.H(base);
  const handleVars: Record<string, number> = {};
  handleVars.DIMTXSTY = hr.H(base);
  if (ver >= R2000) {
    handleVars.DIMLDRBLK = hr.H(base);
    handleVars.DIMBLK = hr.H(base);
    handleVars.DIMBLK1 = hr.H(base);
    handleVars.DIMBLK2 = hr.H(base);
  }
  if (ver >= R2007) {
    handleVars.DIMLTYPE = hr.H(base);
    handleVars.DIMLTEX1 = hr.H(base);
    handleVars.DIMLTEX2 = hr.H(base);
  }
  return { ...rc, vars: v, handleVars };
}
