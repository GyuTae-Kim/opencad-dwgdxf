/**
 * 도면 문서 모델.
 *
 * DXF 리더와 DWG 리더는 모두 이 형태로 문서를 만든다. 값은 DXF 그룹 코드의 뜻을 그대로 따르되,
 * 다음만 정규화한다.
 * - 각도는 라디안이다(DXF 파일의 도 단위 값도 라디안으로 바꾼다).
 * - 핸들은 앞자리 0이 없는 대문자 16진 문자열이다. 핸들이 없으면 빈 문자열이다.
 * - 색은 CadColor, 선가중치는 1/100 mm 정수(-1 ByLayer, -2 ByBlock, -3 기본값)다.
 * - 좌표는 파일에 저장된 좌표계 그대로다. OCS 객체(원·호·문자 등)는 extrusion으로 WCS를 구한다.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** ACI 0 = ByBlock, 256 = ByLayer, 257 = ByEntity(DWG), 1..255 = 색 번호. rgb가 있으면 화면에는 rgb를 쓴다. */
export interface CadColor {
  aci: number;
  rgb?: number;
  /** 색상표 이름(예: "PANTONE$...") */
  name?: string;
}

export const BYLAYER = 256;
export const BYBLOCK = 0;

export const LW_BYLAYER = -1;
export const LW_BYBLOCK = -2;
export const LW_DEFAULT = -3;

/** 투명도: -1 ByLayer(값 없음), -2 ByBlock, 0..255 불투명도(255 = 불투명). */
export const TRANSPARENCY_BYLAYER = -1;
export const TRANSPARENCY_BYBLOCK = -2;

export type XDataValue = string | number | Vec3 | Uint8Array;

export interface XDataItem {
  code: number;
  value: XDataValue;
}

export interface XData {
  app: string;
  items: XDataItem[];
}

/** 모르는 객체나 나중에 다시 쓸 객체를 위해 남기는 원본 태그. */
export interface RawTag {
  code: number;
  value: string | number;
}

// ---------------------------------------------------------------------------
// 객체(Entity)
// ---------------------------------------------------------------------------

export interface EntityBase {
  type: string;
  handle: string;
  /** 소유 블록 레코드 핸들 */
  owner?: string;
  layer: string;
  /** 선종류 이름. 기본값 "ByLayer" */
  linetype: string;
  color: CadColor;
  lineweight: number;
  ltscale: number;
  transparency: number;
  /** DXF 60: 1이면 보이지 않음 */
  invisible?: boolean;
  /** DXF 67: 종이 공간 객체(R12 형식이나 ENTITIES 구역의 배치 객체) */
  paperSpace?: boolean;
  /** OCS Z축. 없으면 (0, 0, 1) */
  extrusion?: Vec3;
  thickness?: number;
  xdata?: XData[];
  /** 확장 사전 핸들 */
  xdict?: string;
  reactors?: string[];
  /** 플롯 스타일 핸들(명명된 플롯 스타일 도면) */
  plotStyle?: string;
  /** 재질 핸들(347, ByLayer이면 없음) */
  material?: string;
  /** 하이퍼링크(PE_URL 확장 데이터) */
  hyperlink?: { url: string; description?: string; location?: string };
  /** DWG 리더가 남긴 원본 본문(같은 버전으로 다시 쓸 때만 쓴다) */
  dwgRaw?: DwgRawBody;
  /** DXF 리더가 남긴 원본 태그 — 그 판에 없는 종류를 옛 판 DXF에서 읽었을 때만(같은 판 DXF로 고치지 않고 쓸 때 그대로 쓴다, 727차 — io/dxf/rawkeep.ts) */
  dxfRaw?: DxfRawEntity;
}

/**
 * 옛 판 DXF에서 읽은, 그 판보다 새 종류(다중 지시선·표·나선·메시·밑그림·호 길이/꺾기 반지름 치수)의 원본 태그(727차).
 * AutoCAD가 함께 쓴 프록시 그림(AcDbEntity 92·310)으로 그 판의 프로그램이 모양을 그린다. fingerprint는 읽기를 마친 모델 값(공통 칸 포함)의 지문이다
 */
export interface DxfRawEntity {
  /** 원본 DXF 판(AC1018 …) */
  version: string;
  /** 레코드 이름(MULTILEADER·HELIX·ARC_DIMENSION …) */
  type: string;
  /** AcDbEntity 다음 태그(하위 클래스 표지 포함, 확장 자료 제외) */
  tags: RawTag[];
  /** 프록시 그림(AcDbEntity 92·310) */
  graphics?: Uint8Array;
  fingerprint: string;
}

/**
 * DWG 객체의 형식별 본문 비트(공통 자료·공통 핸들 뒤). DWG 쓰기가 같은 버전일 때 그대로 되쓴다.
 * fingerprint는 읽을 때 모델 값의 지문이다. 값이 바뀌었으면 원본을 쓰지 않는다.
 */
export interface DwgRawBody {
  /** 원본 DWG 버전(AC1015 …) */
  version: string;
  /** 고정 이름 또는 클래스 DXF 이름 */
  typeName: string;
  /** 고정 종류 번호(500 미만), 클래스면 0 */
  typeNum: number;
  data: Uint8Array;
  dataBits: number;
  /** R2007+ 문자열 흐름 */
  strings?: Uint8Array;
  stringBits?: number;
  handles: Uint8Array;
  handleBits: number;
  /** R2013+ 자료 저장소(AcDsPrototype_1b)를 쓰는 객체 */
  dataStore?: boolean;
  /** 도형의 프록시 그림(공통 자료에 다시 쓴다) */
  graphics?: Uint8Array;
  fingerprint: string;
}

export interface LineEntity extends EntityBase {
  type: 'LINE';
  start: Vec3;
  end: Vec3;
}

export interface PointEntity extends EntityBase {
  type: 'POINT';
  position: Vec3;
  /** 점 표시의 X축 각도 */
  angle: number;
}

export interface CircleEntity extends EntityBase {
  type: 'CIRCLE';
  /** OCS 중심 */
  center: Vec3;
  radius: number;
}

export interface ArcEntity extends EntityBase {
  type: 'ARC';
  /** OCS 중심 */
  center: Vec3;
  radius: number;
  /** OCS 각도(라디안), 반시계 방향 */
  startAngle: number;
  endAngle: number;
}

export interface EllipseEntity extends EntityBase {
  type: 'ELLIPSE';
  /** WCS 중심 */
  center: Vec3;
  /** WCS 장축 끝점(중심 기준 상대 벡터) */
  majorAxis: Vec3;
  /** 단축/장축 비 */
  ratio: number;
  startParam: number;
  endParam: number;
}

/** 경량 폴리선 정점 하나를 풀어 쓴 모양(편집 계산용). 문서에는 LwPolylineEntity.verts·widths로 평탄하게 둔다(src/core/lwpoly.ts) */
export interface LwVertex {
  x: number;
  y: number;
  bulge: number;
  startWidth: number;
  endWidth: number;
}

export interface LwPolylineEntity extends EntityBase {
  type: 'LWPOLYLINE';
  /**
   * 정점 평탄 좌표 [x0, y0, 볼록0, x1, y1, 볼록1, …](OCS). 정점 수 = length / 3.
   * 큰 도면에서 정점마다 객체를 두지 않으려고(문서 메모리·GC) 수만 이어 두고, 형식 배열이라 내용이 JS 힙(한계 약 4GB) 밖에 놓인다.
   */
  verts: Float64Array;
  /** 정점별 폭 [시작0, 끝0, 시작1, 끝1, …]. 모두 +0이면 없다(undefined) */
  widths?: Float64Array;
  closed: boolean;
  /** 선종류 생성(PLINEGEN, 70 비트 128) */
  plinegen: boolean;
  constantWidth: number;
  /** OCS 고도 */
  elevation: number;
}

/** POLYLINE 정점 하나를 풀어 쓴 모양(편집 계산용). 문서에는 PolylineEntity.verts 등 평탄 배열로 둔다(src/core/polyverts.ts) */
export interface PolyVertex {
  /** 2D 폴리선은 OCS, 3D·메시는 WCS */
  location: Vec3;
  bulge: number;
  startWidth: number;
  endWidth: number;
  /** VERTEX 70 플래그 */
  flags: number;
  /** 곡선 맞춤 접선 방향(라디안), flags & 2일 때 */
  tangent?: number;
  /** 폴리페이스 면 레코드의 정점 번호(71~74, 음수 = 보이지 않는 모서리) */
  faceIndices?: number[];
}

export type PolylineKind = '2d' | '3d' | 'mesh' | 'polyface';

export interface PolylineEntity extends EntityBase {
  type: 'POLYLINE';
  kind: PolylineKind;
  /** POLYLINE 70 플래그 */
  flags: number;
  /**
   * 정점 평탄 좌표 [x0, y0, z0, x1, y1, z1, …](2D는 OCS, 3D·메시는 WCS, 폴리페이스 면 레코드도 한 칸). 정점 수 = length / 3.
   * 큰 도면에서 정점마다 객체를 두지 않으려고(문서 메모리·GC) 수만 이어 두고, 형식 배열이라 내용이 JS 힙 밖에 놓인다. 풀어 쓰기·되담기는 src/core/polyverts.ts
   */
  verts: Float64Array;
  /** 정점별 볼록 [b0, b1, …]. 모두 +0이면 없다 */
  bulges?: Float64Array;
  /** 정점별 폭 [시작0, 끝0, 시작1, 끝1, …]. 모두 +0이면 없다 */
  widths?: Float64Array;
  /** 정점 플래그(VERTEX 70) [f0, f1, …]. 모두 0이면 없다 */
  vflags?: number[];
  /** 곡선 맞춤 접선 방향(라디안) [t0, t1, …], 접선이 없는 정점은 null. 하나도 없으면 없다 */
  tangents?: (number | null)[];
  /** 폴리페이스 면 레코드의 정점 번호(71~74) [i0, i1, …], 면 레코드가 아닌 정점은 null. 하나도 없으면 없다 */
  faceRecs?: (number[] | null)[];
  /** 2D 폴리선의 고도(그룹 10의 Z) */
  elevation: number;
  defaultStartWidth: number;
  defaultEndWidth: number;
  /** 메시 M·N 개수(71·72), 폴리페이스는 정점 수·면 수 */
  mCount: number;
  nCount: number;
  mDensity: number;
  nDensity: number;
  /** 75: 0 없음, 5 2차 B 스플라인, 6 3차 B 스플라인, 8 베지어 */
  smoothType: number;
}

export interface SplineEntity extends EntityBase {
  type: 'SPLINE';
  /** 70: 1 닫힘, 2 주기, 4 유리, 8 평면, 16 선형 */
  flags: number;
  degree: number;
  knots: number[];
  /**
   * 조정점 평탄 좌표 [x0, y0, z0, x1, y1, z1, …](WCS). 조정점 수 = length / 3.
   * 큰 도면에서 점마다 객체를 두지 않으려고(문서 메모리·GC) 수만 이어 두고, 형식 배열이라 내용이 JS 힙 밖에 놓인다. 풀어 쓰기·되담기는 src/core/flat3.ts
   */
  controlVerts: Float64Array;
  /** 유리 스플라인의 가중치(없으면 모두 1) */
  weights?: number[];
  /** 맞춤점 평탄 좌표 [x0, y0, z0, …](WCS). 맞춤점 수 = length / 3 */
  fitVerts: Float64Array;
  startTangent?: Vec3;
  endTangent?: Vec3;
  knotTolerance: number;
  controlTolerance: number;
  fitTolerance: number;
  normal?: Vec3;
  /** HELIX(AcDbHelix)일 때 나선 정의 */
  helix?: {
    axisBase: Vec3;
    start: Vec3;
    axis: Vec3;
    radius: number;
    turns: number;
    turnHeight: number;
    ccw: boolean;
    constrain: number;
  };
}

export interface XLineEntity extends EntityBase {
  type: 'XLINE' | 'RAY';
  base: Vec3;
  /** 단위 방향 벡터(WCS) */
  direction: Vec3;
}

export type TextHAlign = 0 | 1 | 2 | 3 | 4 | 5; // left, center, right, aligned, middle, fit
export type TextVAlign = 0 | 1 | 2 | 3; // baseline, bottom, middle, top

export interface TextEntity extends EntityBase {
  type: 'TEXT' | 'ATTRIB' | 'ATTDEF';
  /** OCS 첫 정렬점(10) */
  insert: Vec3;
  /** OCS 두 번째 정렬점(11). 왼쪽·기준선 정렬이면 없음 */
  alignPoint?: Vec3;
  height: number;
  text: string;
  rotation: number;
  widthFactor: number;
  oblique: number;
  style: string;
  /** 71: 2 좌우 반전, 4 상하 반전 */
  generation: number;
  halign: TextHAlign;
  valign: TextVAlign;
}

export interface AttribEntity extends Omit<TextEntity, 'type'> {
  type: 'ATTRIB' | 'ATTDEF';
  tag: string;
  /** ATTDEF 3 */
  prompt?: string;
  /** 70: 1 숨김, 2 상수, 4 확인, 8 미리 설정 */
  attFlags: number;
  lockPosition?: boolean;
  /** 여러 줄 속성(R2018)이면 MTEXT 정의 */
  mtext?: MTextEntity;
}

export interface MTextColumns {
  type: number; // 0 없음, 1 정적, 2 동적
  count: number;
  width: number;
  gutter: number;
  autoHeight: boolean;
  flowReversed: boolean;
  heights: number[];
}

export interface MTextEntity extends EntityBase {
  type: 'MTEXT';
  /** WCS 삽입점 */
  insert: Vec3;
  /** 문자 높이(40) */
  height: number;
  /** 참조 사각형 폭(41), 0이면 줄바꿈 없음 */
  width: number;
  /** 정의된 높이(46) */
  rectHeight?: number;
  /** 71: 1 위 왼쪽 … 9 아래 오른쪽 */
  attachment: number;
  /** 72: 1 왼→오, 3 위→아래, 5 스타일 따름 */
  drawingDirection: number;
  /** 원본 서식 문자열(1 + 3 이어 붙임) */
  text: string;
  style: string;
  /** WCS X축 방향(11). 없으면 rotation을 쓴다 */
  direction?: Vec3;
  rotation: number;
  /** 73: 1 최소, 2 정확하게 */
  lineSpacingStyle: number;
  lineSpacingFactor: number;
  /** 90: 1 배경색 사용, 2 도면 배경색 사용, 16 텍스트 프레임 */
  backgroundFlags: number;
  backgroundColor?: CadColor;
  backgroundScale: number;
  columns?: MTextColumns;
}

export interface InsertEntity extends EntityBase {
  type: 'INSERT';
  block: string;
  /** OCS 삽입점 */
  insert: Vec3;
  scale: Vec3;
  rotation: number;
  columnCount: number;
  rowCount: number;
  columnSpacing: number;
  rowSpacing: number;
  attribs: AttribEntity[];
  /** 표 자료의 칸이 파일에 없어 문서 예산을 넘었다. 표로 다루지 않는다(읽을 때 정하고 저장하지 않는다, core/finalize.ts) */
  tableTooLarge?: boolean;
}

export interface DimensionEntity extends EntityBase {
  type: 'DIMENSION';
  /** ARC_DIMENSION·LARGE_RADIAL_DIMENSION도 이 형식(subtype에 원래 이름) */
  subtype?: 'ARC_DIMENSION' | 'LARGE_RADIAL_DIMENSION';
  /** 치수 그림 익명 블록(*D…) */
  block: string;
  dimStyle: string;
  /** 70 원본 값. 하위 3비트 종류 0 회전·수평·수직, 1 정렬, 2 각도, 3 지름, 4 반지름, 5 3점 각도, 6 세로좌표 */
  dimType: number;
  /** 10 정의점(WCS) */
  defPoint: Vec3;
  /** 11 문자 중간점(OCS) */
  textMid: Vec3;
  /** 12 (MINSERT 형식 치수의 삽입점, 거의 쓰지 않음) */
  insertPoint?: Vec3;
  /** 13·14·15·16 정의점(WCS, 16은 OCS) */
  defPoint2: Vec3;
  defPoint3: Vec3;
  defPoint4: Vec3;
  defPoint5: Vec3;
  /** 1 문자 재지정("" = 측정값, "<>" 포함 가능, " " = 숨김) */
  text: string;
  /**
   * 42 실제 측정값. 길이 치수는 정의점으로 잰 값 × 치수 문자의 DIMLFAC 몫(AutoCAD가 적는 값 — 145차, edit/dim/vars.ts measureScaleOf),
   * 각도는 라디안. R2000 전 파일에서 읽으면 NaN(edit/geom/dimmeasure.ts dimMeasurementOf가 잰다)
   */
  measurement: number;
  /** 50 회전(선형 치수) */
  rotation: number;
  /** 52 치수보조선 기울기 */
  obliqueAngle: number;
  /** 53 문자 회전 */
  textRotation: number;
  /** 51 수평 방향 */
  horizontalDirection: number;
  /** 71 문자 부착 */
  attachment: number;
  /** 40 지시선 길이(반지름·지름) */
  leaderLength: number;
  lineSpacingStyle: number;
  lineSpacingFactor: number;
  /** ARC_DIMENSION의 호 정의 */
  arc?: { center: Vec3; start: Vec3; end: Vec3; startAngle: number; endAngle: number; partial: boolean; leader1?: Vec3; leader2?: Vec3 };
  /** ACAD DSTYLE 확장 데이터 재지정(그룹 코드 → 값) */
  overrides?: Record<number, string | number>;
  /**
   * 첫째·둘째 화살표 반전(DXF 74·75, R2007+ DWG의 비트 — AutoCAD "화살표 반전" AIDIMFLIPARROW). 켠 것만 둔다(130차).
   * 치수 그림 블록은 그대로 그리고, 이 앱이 블록을 다시 만들 때는 회전·정렬 선형 치수의 닫고 채운 화살촉과 치수선을 자르는 블록 화살촉만 반전해 그린다
   * (131·150·534차, edit/dim/linear.ts — 다른 종류와 눈금·작은 점 화살촉은 반전 없이 그리고 값은 저장에 그대로 옮긴다)
   */
  flipArrow1?: boolean;
  flipArrow2?: boolean;
}

export interface LeaderEntity extends EntityBase {
  type: 'LEADER';
  dimStyle: string;
  /** 정점 평탄 좌표 [x0, y0, z0, …](WCS). 큰 도면의 문서 메모리를 줄이려고 수만 이어 두고 형식 배열로 JS 힙 밖에 둔다(풀어 쓰기는 src/core/flat3.ts) */
  verts: Float64Array;
  /** 71: 화살표 사용 */
  arrowHead: boolean;
  /** 72: 0 직선, 1 스플라인 */
  pathType: number;
  /** 73: 0 문자, 1 공차, 2 블록, 3 없음 */
  creation: number;
  /** 74: 걸이 방향 */
  hooklineDirection: number;
  hookline: boolean;
  textHeight: number;
  textWidth: number;
  /** 340 주석 객체 핸들 */
  annotation?: string;
  normal?: Vec3;
  horizontalDirection?: Vec3;
  blockOffset?: Vec3;
  annotationOffset?: Vec3;
  overrides?: Record<number, string | number>;
}

export interface MLeaderLine {
  vertices: Vec3[];
  breaks?: { start: Vec3; end: Vec3 }[];
  index: number;
  color?: CadColor;
}

export interface MLeaderLeader {
  lastLeaderPoint?: Vec3;
  doglegVector?: Vec3;
  doglegLength: number;
  hasLastPoint: boolean;
  hasDogleg: boolean;
  lines: MLeaderLine[];
  index: number;
  attachmentDirection: number;
}

export interface MLeaderEntity extends EntityBase {
  type: 'MULTILEADER';
  styleHandle?: string;
  /** 170: 0 보이지 않음, 1 직선, 2 스플라인 */
  leaderLineType: number;
  leaderLineColor: CadColor;
  leaderLineTypeHandle?: string;
  leaderLineWeight: number;
  landing: boolean;
  dogleg: boolean;
  doglegLength: number;
  arrowHeadHandle?: string;
  arrowSize: number;
  /** 172: 0 없음, 1 블록, 2 여러 줄 문자, 3 공차 */
  contentType: number;
  textStyleHandle?: string;
  textColor: CadColor;
  textFrame: boolean;
  blockHandle?: string;
  blockColor: CadColor;
  blockScale: Vec3;
  blockRotation: number;
  blockConnection: number;
  scale: number;
  context: {
    scale: number;
    contentBase: Vec3;
    textHeight: number;
    arrowSize: number;
    landingGap: number;
    leaders: MLeaderLeader[];
    text?: {
      text: string;
      location: Vec3;
      direction: Vec3;
      normal: Vec3;
      rotation: number;
      width: number;
      height: number;
      lineSpacingFactor: number;
      lineSpacingStyle: number;
      color: CadColor;
      attachment: number;
      flowDirection: number;
      styleHandle?: string;
      backgroundFill: boolean;
      backgroundColor?: CadColor;
      backgroundScale: number;
      /** DXF 쓰기용: 모델에 없는 값(그룹 코드 → 값: 92 배경 투명도, 291, 173 단 종류, 293, 142, 143, 294, 295) */
      props?: Record<number, number>;
    };
    block?: {
      blockHandle?: string;
      location: Vec3;
      normal: Vec3;
      scale: Vec3;
      rotation: number;
      color: CadColor;
      /** 4x4 변환(16개, 행 우선) */
      matrix?: number[];
    };
    basePoint: Vec3;
    baseDirection: Vec3;
    baseVertical: Vec3;
    normal: Vec3;
    /** DXF 쓰기용: 모델에 없는 값(그룹 코드 → 값: 174·175 부착, 176 정렬, 177 부착 방식, 297, 272·273) */
    props?: Record<number, number>;
  };
  /** 블록 내용의 속성 값 */
  blockAttributes?: { attdefHandle: string; index: number; width: number; text: string }[];
  /** DXF 쓰기용: 모델에 없는 본문 값(그룹 코드 → 값: 270 판, 90 재지정 플래그, 173·95·174·175 문자 부착, 293~295, 178·179, 271~273) */
  props?: Record<number, number>;
}

export interface HatchLineEdge {
  type: 'line';
  start: Vec2;
  end: Vec2;
}

/**
 * 해치 호 경계. startAngle·endAngle은 늘 반시계 순서의 각도(라디안)다.
 * 파일은 시계 방향 호(73 = 0)의 각도를 보각(2π − 각도)으로 저장하므로, 리더가
 * start = 2π − 파일 end, end = 2π − 파일 start로 바꿔 둔다. ccw가 거짓이면 경로는 end에서 start로 지난다.
 */
export interface HatchArcEdge {
  type: 'arc';
  center: Vec2;
  radius: number;
  startAngle: number;
  endAngle: number;
  ccw: boolean;
}

/** 해치 타원 경계. 각도 규칙은 HatchArcEdge와 같고, 값은 장축 기준 기하 각도(매개변수 아님)다. */
export interface HatchEllipseEdge {
  type: 'ellipse';
  center: Vec2;
  majorAxis: Vec2;
  ratio: number;
  startAngle: number;
  endAngle: number;
  ccw: boolean;
}

export interface HatchSplineEdge {
  type: 'spline';
  degree: number;
  rational: boolean;
  periodic: boolean;
  knots: number[];
  controlPoints: Vec2[];
  weights?: number[];
  fitPoints?: Vec2[];
  startTangent?: Vec2;
  endTangent?: Vec2;
}

export type HatchEdge = HatchLineEdge | HatchArcEdge | HatchEllipseEdge | HatchSplineEdge;

/** 해치 폴리선 경계. verts = 정점 평탄 좌표 [x0, y0, 볼록0, x1, y1, 볼록1, …](OCS, 큰 도면의 문서 메모리를 줄이려고 수만 이어 두고 형식 배열로 JS 힙 밖에 둔다) */
export interface HatchPolyline {
  closed: boolean;
  verts: Float64Array;
}

export interface HatchPath {
  /** 92: 1 외부, 2 폴리선, 4 파생, 8 텍스트 상자, 16 가장 바깥 */
  flags: number;
  /** 폴리선 경계(flags & 2) */
  polyline?: HatchPolyline;
  /**
   * 모서리 경계(선·호·타원호·스플라인)를 모서리 객체 대신 수 배열 하나로 둔다(큰 도면의 문서 메모리·GC).
   * 기록 형식과 풀어 쓰기(hatchEdges)·되담기(packEdges)는 src/core/hatchedges.ts
   */
  edgeData?: number[];
  /** 연관 경계 객체 핸들 */
  sources?: string[];
}

export interface HatchPatternLine {
  /** 무늬 선 각도(라디안, 이미 해치 각도·축척이 적용된 값) */
  angle: number;
  base: Vec2;
  offset: Vec2;
  /** 양수 = 선, 음수 = 틈, 0 = 점 */
  dashes: number[];
}

export interface HatchGradient {
  /** 450: 0 일반 해치, 1 그라데이션 */
  enabled: boolean;
  name: string;
  color1: CadColor;
  color2: CadColor;
  /** 452: 1 한 가지 색 */
  singleColor: boolean;
  tint: number;
  angle: number;
  /** 461 이동량(0 = 가운데) */
  shift: number;
}

export interface HatchEntity extends EntityBase {
  type: 'HATCH' | 'MPOLYGON';
  patternName: string;
  solid: boolean;
  associative: boolean;
  /** 75: 0 홀짝, 1 바깥만, 2 무시 */
  hatchStyle: number;
  /** 76: 0 사용자, 1 미리 정의, 2 사용자 정의 */
  patternType: number;
  patternAngle: number;
  patternScale: number;
  patternDouble: boolean;
  /** OCS 고도 */
  elevation: number;
  paths: HatchPath[];
  patternLines: HatchPatternLine[];
  pixelSize: number;
  seedPoints: Vec2[];
  gradient?: HatchGradient;
  /** MPOLYGON 채우기 색 */
  fillColor?: CadColor;
}

export interface FaceEntity extends EntityBase {
  type: 'SOLID' | 'TRACE' | '3DFACE';
  /** SOLID·TRACE는 OCS, 3DFACE는 WCS. SOLID의 그리는 순서는 1-2-4-3 */
  points: [Vec3, Vec3, Vec3, Vec3];
  /** 3DFACE 70: 숨긴 모서리 비트 */
  invisibleEdges: number;
}

export interface ImageEntity extends EntityBase {
  type: 'IMAGE' | 'WIPEOUT';
  insert: Vec3;
  uVector: Vec3;
  vVector: Vec3;
  /** 픽셀 단위 이미지 크기 */
  imageSize: Vec2;
  imageDef?: string;
  /** IMAGEDEF_REACTOR 핸들(360) */
  imageDefReactor?: string;
  /** 70: 1 표시, 2 정렬되지 않았을 때 표시, 4 경계 사용, 8 투명 */
  displayFlags: number;
  clipping: boolean;
  brightness: number;
  contrast: number;
  fade: number;
  /** 71: 1 사각형, 2 다각형 */
  clipBoundaryType: number;
  /** 픽셀 좌표 경계(원점은 이미지 왼쪽 위이고 y는 아래로, 모서리가 -0.5) */
  clipBoundary: Vec2[];
  clipInverted?: boolean;
}

export interface ViewportEntity extends EntityBase {
  type: 'VIEWPORT';
  /** 종이 공간 중심 */
  center: Vec3;
  width: number;
  height: number;
  /** 69: 1 = 배치 전체(용지) 뷰포트, 0 = 꺼짐 */
  status: number;
  id: number;
  /** DCS 뷰 중심 */
  viewCenter: Vec2;
  snapBase: Vec2;
  snapSpacing: Vec2;
  gridSpacing: Vec2;
  viewDirection: Vec3;
  viewTarget: Vec3;
  lensLength: number;
  frontClip: number;
  backClip: number;
  /** 모형 단위 뷰 높이 */
  viewHeight: number;
  snapAngle: number;
  twistAngle: number;
  circleSides: number;
  /** 90 상태 플래그 */
  flags: number;
  clipBoundary?: string;
  frozenLayers: string[];
  styleSheet?: string;
  renderMode: number;
  ucsPerViewport: boolean;
  ucsOrigin?: Vec3;
  ucsXAxis?: Vec3;
  ucsYAxis?: Vec3;
  /** 주석 축척 핸들 */
  annotationScale?: string;
  /** 사용자 지정 축척 값(종이/모형) */
  customScale?: number;
  /**
   * 음영 플롯 방식(R2004+, DXF 참조서 VIEWPORT 170 — DWG는 UCS 직교 유형 다음 BS, 228차): 1 와이어프레임, 2 숨김, 3 렌더.
   * 리더는 1~3일 때만 두고(0 화면표시대로·범위 밖은 칸 없음), 쓰기는 없거나 범위 밖이면 0(viewportShadePlotOf)
   */
  shadePlotMode?: number;
  /** 기본 조명(R2007+). 이 앱이 만든 뷰포트와 같으면 없음(793차) */
  lighting?: DefaultLighting;
  /** 주 격자선 사이의 보조 격자 칸 수(R2007+ DXF 61 — 794차). 5(새 뷰포트의 값)면 없음. 이 앱 화면은 쓰지 않고 저장에서만 지킨다 */
  gridMajor?: number;
  /** UCS 직교 유형(DXF 79 — 794차): 1 위·2 아래·3 앞·4 뒤·5 왼쪽·6 오른쪽. 0이면 없음 */
  ucsOrtho?: number;
  /** UCS 고도(DXF 146 — 794차). 0이면 없음 */
  ucsElevation?: number;
}

/**
 * 뷰포트의 기본 조명 묶음(R2007+ DXF 292·282·141·142·63/421, DWG B·RC·BD·BD·CMC — 793차). 이 앱 화면은 쓰지 않고 저장에서만 지킨다.
 * 전에는 두 리더가 버리고 두 쓰기가 상수(켜짐·먼 빛 둘·0·0·333333)를 써서, 고친 것 말고도 값이 바뀌었다. 쓸 값은 `core/finalize.ts` lightingOf
 */
export interface DefaultLighting {
  /** 292: 사용자 빛이 없을 때 기본 조명을 켬 */
  on: boolean;
  /** 282: 0 먼 빛 하나, 1 먼 빛 둘 */
  type: number;
  /** 141 */
  brightness: number;
  /** 142 */
  contrast: number;
  /** 63·421 주변광 색 */
  ambient: CadColor;
}

export interface MLineVertex {
  position: Vec3;
  direction: Vec3;
  miter: Vec3;
  /** 요소마다의 매개변수와 채우기 매개변수 */
  elements: { params: number[]; fillParams: number[] }[];
}

export interface MLineEntity extends EntityBase {
  type: 'MLINE';
  styleName: string;
  styleHandle?: string;
  scale: number;
  /** 70: 0 위, 1 0, 2 아래 */
  justification: number;
  /** 71: 1 정점 있음, 2 닫힘, 4 시작 마구리 없음, 8 끝 마구리 없음 */
  flags: number;
  startPoint: Vec3;
  normal: Vec3;
  vertices: MLineVertex[];
  elementCount: number;
}

export interface ToleranceEntity extends EntityBase {
  type: 'TOLERANCE';
  dimStyle: string;
  insert: Vec3;
  text: string;
  direction: Vec3;
  /**
   * ACAD DSTYLE 확장 데이터 재지정(그룹 코드 → 값 — 치수·지시선과 같음, 694차). AutoCAD DXF 참조 「Dimension Style Overrides」 —
   * 재지정은 치수·지시선·공차에 걸린다. 저장은 확장 데이터를 그대로 쓴다
   */
  overrides?: Record<number, string | number>;
}

export interface ShapeEntity extends EntityBase {
  type: 'SHAPE';
  insert: Vec3;
  size: number;
  name: string;
  /** DWG는 번호만 가진다 */
  shapeNumber?: number;
  styleHandle?: string;
  rotation: number;
  widthFactor: number;
  oblique: number;
}

export interface TableEntity extends EntityBase {
  type: 'ACAD_TABLE';
  /** 표 그림 익명 블록(*T…) */
  block: string;
  insert: Vec3;
  direction: Vec3;
  scale: Vec3;
  rotation: number;
  rows: number;
  columns: number;
  rowHeights: number[];
  columnWidths: number[];
  /**
   * 셀 문자(행 우선) — 읽을 수 있을 때만. lock은 DWG R2010+에서 읽은 셀 잠금 비트(34차 — 1 내용, 4 서식, 잠기지 않았으면 없음),
   * field는 AutoCAD가 셀에 둔 FIELD 객체의 핸들(750차 — DXF 344, DWG 셀 내용의 필드)
   */
  cells?: { text: string; lock?: number; field?: string }[];
  tableStyle?: string;
  /** DXF에서 읽은 AcDbEntity 다음 원본 태그(다시 쓰기용)와 그 파일 버전 */
  raw?: RawTag[];
  rawVersion?: string;
}

export interface MeshEntity extends EntityBase {
  type: 'MESH';
  /** 정점 평탄 좌표 [x0, y0, z0, …](WCS). 큰 도면의 문서 메모리를 줄이려고 수만 이어 두고 형식 배열로 JS 힙 밖에 둔다(풀어 쓰기는 src/core/meshdata.ts) */
  verts: Float64Array;
  /** 면들 [면0의 정점 수, 번호…, 면1의 정점 수, 번호…, …] */
  faceData: number[];
  /** 모서리 [a0, b0, a1, b1, …] */
  edgePairs: number[];
  subdivision: number;
}

export interface UnderlayEntity extends EntityBase {
  type: 'PDFUNDERLAY' | 'DWFUNDERLAY' | 'DGNUNDERLAY';
  definition?: string;
  insert: Vec3;
  scale: Vec3;
  rotation: number;
  flags: number;
  contrast: number;
  fade: number;
  clipBoundary: Vec2[];
  /**
   * 끈 PDF 도면층 식별자(PDFLAYERS·ULAYERS — 참조마다, AutoCAD 특성 「Layer Display Override」; 702차). 없으면 PDF 기본 표시.
   * 파일에는 쓰지 않는다(이 판 쓰기 길에 자리 없음 — 전에도 저장되지 않음)
   */
  layerOff?: string[];
}

export interface Ole2FrameEntity extends EntityBase {
  type: 'OLE2FRAME' | 'OLEFRAME';
  upperLeft: Vec3;
  lowerRight: Vec3;
  /** DXF에서 읽은 AcDbEntity 다음 원본 태그(OLE 자료 310 포함)와 그 파일 버전 */
  raw?: RawTag[];
  rawVersion?: string;
  /**
   * DWG(R2000+)에서 읽은 OLE2FRAME 자료: 앞의 BS 둘(flags, mode — DXF 72), 자료(DXF 310과 같은 바이트, 머리 2바이트 뒤에
   * 네 모서리 x·y·z), 끝 RC(DXF 73). DXF로 옮겨 쓸 때 쓴다(73차 — 같은 도면의 DWG·DXF 짝으로 확인)
   */
  ole?: { flags: number; mode: number; tail: number; data: Uint8Array };
}

/** ACIS 기반 객체 — 2D 캐드는 형상을 풀지 않고 프록시 그림이 있으면 그것을 그린다. */
export interface AcisEntity extends EntityBase {
  type: 'REGION' | '3DSOLID' | 'BODY' | 'SURFACE' | 'PLANESURFACE' | 'EXTRUDEDSURFACE' | 'LOFTEDSURFACE' | 'REVOLVEDSURFACE' | 'SWEPTSURFACE' | 'NURBSURFACE';
  /** 일부 파일이 담는 단순 와이어(분해된 선) */
  wires?: Vec3[][];
  /** DXF에서 읽은 AcDbEntity 다음 원본 태그(ACIS 자료 포함)와 그 파일 버전 */
  raw?: RawTag[];
  rawVersion?: string;
  /** DWG(R2000~)에서 읽은 SAT 자료(감춤을 푼 글, 머리말 포함) — R2000~R2010 DXF로 쓸 때 ACIS 객체로 남긴다 */
  sat?: string;
  /** REGION: 모서리(wires와 같은 차례)의 정확한 곡선(모르면 null) — MASSPROP·AREA·EXPLODE가 쓴다 */
  acisCurves?: (AcisCurve | null)[];
  /** REGION: 면 → 고리 → 모서리 번호(wires 차례). 같은 면의 안쪽 고리가 구멍이다 */
  acisLoops?: number[][][];
}

/**
 * ACIS 모서리의 정확한 곡선(몸체 변환을 적용한 월드 좌표). 매개변수 s0 → s1이 그 모서리 선(wires)의 처음 → 끝이다.
 * - line: 선분 a → b
 * - ell: 타원(원) 호 p(t) = c + u·cos t + v·sin t
 * - nurbs: 넙스(매듭은 표준 꼴, weights가 있으면 유리)
 */
export type AcisCurve =
  | { k: 'line'; a: Vec3; b: Vec3 }
  | { k: 'ell'; c: Vec3; u: Vec3; v: Vec3; s0: number; s1: number }
  | { k: 'nurbs'; degree: number; knots: number[]; ctrl: Vec3[]; weights?: number[]; s0: number; s1: number };

/**
 * 원호 정렬 문자(Express Tools ARCALIGNEDTEXT, AcDbArcAlignedText). 호를 따라 글자마다 놓고 돌린 한 줄 문자.
 * 원호 중심·각도는 OCS(extrusion), 각도는 라디안(반시계 원호). 글자 배치는 src/text/arctext.ts.
 */
export interface ArcTextEntity extends EntityBase {
  type: 'ARCALIGNEDTEXT';
  text: string;
  center: Vec3;
  radius: number;
  startAngle: number;
  endAngle: number;
  /** 따라가는 호 핸들(연관). 없으면 연관 없음 */
  arc?: string;
  style: string;
  /** 글꼴 파일(빈 문자열 = 스타일의 것)과 큰 글꼴 */
  font: string;
  bigFont: string;
  height: number;
  widthFactor: number;
  /** 글자 사이에 더하는 간격 */
  charSpacing: number;
  /** 호에서의 간격띄우기 */
  offset: number;
  /** 읽기 시작(왼쪽)·끝(오른쪽)에서 호를 따라 띄우는 거리 */
  leftOffset: number;
  rightOffset: number;
  /** 1 맞춤, 2 왼쪽, 3 오른쪽, 4 중심 */
  alignment: number;
  /** 1 볼록(호 바깥), 2 오목(호 안) */
  position: number;
  /** 1 바깥쪽(글자 머리가 바깥), 2 안쪽(중심 쪽) */
  direction: number;
  /** 문자 순서 반전 */
  reversed: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** 프록시 그림(AutoCAD가 저장한 그림) */
  graphics?: Uint8Array;
  /** DXF에서 읽은 AcDbEntity 다음 원본 태그와 그 파일 버전, 읽을 때 정의의 지문(바뀌었으면 원본을 쓰지 않는다) */
  raw?: RawTag[];
  rawVersion?: string;
  rawSig?: string;
}

/** 모르는 객체, 프록시 객체. 프록시 그림이 있으면 graphics에 원본 바이트 */
export interface UnknownEntity extends EntityBase {
  type: 'UNKNOWN';
  originalType: string;
  graphics?: Uint8Array;
  raw?: RawTag[];
}

export type Entity =
  | LineEntity
  | PointEntity
  | CircleEntity
  | ArcEntity
  | EllipseEntity
  | LwPolylineEntity
  | PolylineEntity
  | SplineEntity
  | XLineEntity
  | TextEntity
  | AttribEntity
  | MTextEntity
  | InsertEntity
  | DimensionEntity
  | LeaderEntity
  | MLeaderEntity
  | HatchEntity
  | FaceEntity
  | ImageEntity
  | ViewportEntity
  | MLineEntity
  | ToleranceEntity
  | ShapeEntity
  | TableEntity
  | MeshEntity
  | UnderlayEntity
  | Ole2FrameEntity
  | AcisEntity
  | ArcTextEntity
  | UnknownEntity;

export type EntityType = Entity['type'];

// ---------------------------------------------------------------------------
// 표(Table)
// ---------------------------------------------------------------------------

export interface TableRecordBase {
  name: string;
  handle: string;
  /** 70 플래그 */
  flags: number;
  xdata?: XData[];
  xdict?: string;
}

export interface Layer extends TableRecordBase {
  /** 양수 ACI 색(꺼짐은 off로 따로) */
  color: CadColor;
  off: boolean;
  frozen: boolean;
  locked: boolean;
  linetype: string;
  lineweight: number;
  plot: boolean;
  /** 0..255 불투명도, 없으면 255 */
  transparency: number;
  plotStyle?: string;
  /** 재질 핸들(347, R2007+ — 793차). 이 앱 화면은 쓰지 않고 저장에서만 지킨다 */
  material?: string;
  description?: string;
}

export interface LinetypeElement {
  /** 양수 선, 음수 틈, 0 점 */
  length: number;
  /** 74: 1 절대 회전, 2 문자, 4 쉐이프 */
  flags: number;
  shapeNumber?: number;
  styleHandle?: string;
  text?: string;
  scale: number;
  rotation: number;
  offset: Vec2;
}

export interface Linetype extends TableRecordBase {
  description: string;
  patternLength: number;
  elements: LinetypeElement[];
}

export interface TextStyle extends TableRecordBase {
  /** 고정 높이(0 = 가변) */
  height: number;
  widthFactor: number;
  oblique: number;
  /** 71: 2 좌우 반전, 4 상하 반전 */
  generation: number;
  lastHeight: number;
  /** 글꼴 파일(예: "txt", "romans.shx", "arial.ttf") */
  font: string;
  bigFont: string;
  /** 트루타입 글꼴 이름(확장 데이터 ACAD 1000) */
  fontFamily?: string;
  /** 트루타입 굵게·기울임 비트(확장 데이터 1071) */
  fontFlags?: number;
}

/** 치수 스타일: DXF 그룹 코드의 변수 이름(DIMSCALE 등) → 값 */
export interface DimStyle extends TableRecordBase {
  vars: Record<string, number | string>;
}

export interface VPortRecord extends TableRecordBase {
  lowerLeft: Vec2;
  upperRight: Vec2;
  center: Vec2;
  snapBase: Vec2;
  snapSpacing: Vec2;
  gridSpacing: Vec2;
  viewDirection: Vec3;
  viewTarget: Vec3;
  height: number;
  aspect: number;
  lensLength: number;
  twist: number;
  /** 스냅 스타일(SNAPSTYL — DXF 77, DWG VPORT): 0 표준, 1 등각투영. 없으면 0(R12 DXF는 머리말 $SNAPSTYLE) */
  snapStyle?: number;
  /** 등각평면(SNAPISOPAIR — DXF 78, DWG VPORT): 0 왼쪽, 1 위, 2 오른쪽. 없으면 0(R12 DXF는 머리말 $SNAPISOPAIR) */
  snapIsoPair?: number;
  /** 스냅 회전 각도(SNAPANG — DXF 50, DWG VPORT), 라디안. 없으면 0(R12는 머리말 $SNAPANG) */
  snapAngle?: number;
  /** 기본 조명(R2007+). 이 앱이 만든 뷰포트와 같으면 없음(793차) */
  lighting?: DefaultLighting;
  /** 주 격자선 사이의 보조 격자 칸 수(R2007+ DXF 61 — 794차). 5면 없음 */
  gridMajor?: number;
}

export interface ViewRecord extends TableRecordBase {
  center: Vec2;
  width: number;
  height: number;
  viewDirection: Vec3;
  viewTarget: Vec3;
  twist: number;
  /**
   * 렌더 모드(DXF 281·DWG R2000+ RC — 232차): 1 와이어프레임·2 숨은선·3 평면 음영·4 고러드 음영·5 평면 음영 + 와이어프레임·6 고러드 음영 + 와이어프레임.
   * 없으면 0(2D 최적화 — 이 앱이 만든 뷰). 쓸 값은 `core/finalize.ts` viewRenderModeOf
   */
  renderMode?: number;
  /**
   * 보기 모드·렌즈·앞뒤 자르기 묶음(DXF 71·42·43·44, DWG 보기 모드 비트 넷·BD 셋 — 233차). 넷 가운데 하나라도 기본(0·50·0·0)이 아닐 때만 있다
   * (원근·자르기 비트는 렌즈·자르기 면과 함께여야 뜻이 서서 하나로 둔다). 이 앱 화면(VIEW 복원·플롯 뷰 범위)은 쓰지 않고 저장에서만 지킨다.
   * 쓸 값은 `core/finalize.ts` viewProjectionOf
   */
  projection?: ViewProjection;
}

/** 명명된 뷰의 보기 모드·렌즈·앞뒤 자르기(DXF 참조서 VIEW 71·42·43·44 — 233차) */
export interface ViewProjection {
  /** 71 보기 모드(VIEWMODE 비트): 1 원근, 2 앞 자르기, 4 뒤 자르기, 8 UCS 따라감(DWG VIEW에는 자리가 없어 DWG로 쓰면 빠짐), 16 앞 자르기 면이 눈에 있지 않음 */
  viewMode: number;
  /** 42 렌즈 길이(mm) */
  lensLength: number;
  /** 43 앞 자르기 면 — 대상에서 떨어진 거리 */
  frontClip: number;
  /** 44 뒤 자르기 면 — 대상에서 떨어진 거리 */
  backClip: number;
}

export interface UcsRecord extends TableRecordBase {
  origin: Vec3;
  xAxis: Vec3;
  yAxis: Vec3;
  /**
   * 고도(DXF 146·DWG R2000+ Y 축 뒤 BD — 235차). 유한하고 0이 아닐 때만 있다(없으면 0 — 이 앱이 만든 UCS). 이 앱 화면(UCS 복원)·현재 고도는 쓰지 않고
   * 저장에서만 지킨다. 쓸 값은 `core/finalize.ts` ucsElevationOf
   */
  elevation?: number;
}

export interface BlockRecord extends TableRecordBase {
  /** 연결된 LAYOUT 객체 핸들 */
  layout?: string;
  insertUnits: number;
  explodable: boolean;
  scalable: boolean;
}

// ---------------------------------------------------------------------------
// 블록·배치
// ---------------------------------------------------------------------------

export interface BlockDef {
  name: string;
  /** BLOCK 객체 핸들 */
  handle: string;
  /** BLOCK_RECORD 핸들 */
  recordHandle: string;
  basePoint: Vec3;
  /** 70: 1 익명, 2 속성 정의 있음, 4 외부 참조, 8 오버레이, 16 외부 의존, 32 확인됨, 64 참조됨 */
  flags: number;
  xrefPath?: string;
  /**
   * 불러오지 않은(언로드한) 외부 참조. DWG 블록 레코드의 "불러오지 않음" 비트에 해당하고,
   * DXF에서는 70의 32(확인됨)가 없는 외부 참조로 쓴다. flags의 32와 뜻이 반대라 따로 둔다.
   */
  xrefUnloaded?: boolean;
  description?: string;
  layer?: string;
  /** 그리기 순서(파일 순서) */
  entities: Entity[];
  /** 끝 표지(ENDBLK) 핸들 */
  endHandle?: string;
}

export interface PlotSettings {
  pageSetupName: string;
  printerName: string;
  paperName: string;
  /** 용지 크기(mm, 44·45) */
  paperWidth: number;
  paperHeight: number;
  /** 인쇄할 수 없는 여백(mm): 왼쪽·아래·오른쪽·위(40~43) */
  margins: [number, number, number, number];
  plotOrigin: Vec2;
  windowMin: Vec2;
  windowMax: Vec2;
  /** 142·143 축척 분자·분모 */
  scaleNumerator: number;
  scaleDenominator: number;
  /** 70 플롯 배치 플래그 */
  flags: number;
  /** 72: 0 인치, 1 mm, 2 픽셀 */
  paperUnits: number;
  /** 73: 0 회전 없음, 1 90°, 2 180°, 3 270° */
  rotation: number;
  /** 74: 0 표시, 1 범위, 2 한계, 3 뷰, 4 창, 5 배치 */
  plotType: number;
  /**
   * 6 플롯 뷰 이름(229차 — DXF 참조서 PLOTSETTINGS: 74 = 3이면 6이 적은 뷰를 플롯). DXF는 이름, R2000 DWG는 글, R2004+ DWG는 VIEW 레코드 핸들이라
   * 리더가 읽은 이름(R2004+ DWG는 핸들을 푼 VIEW 레코드 이름)을 두고, 쓰기는 쓰는 VIEW 표에 그 이름이 있을 때만 쓴다(plotViewOf — 없으면 전처럼 ''·핸들 0).
   * 창 구석(48·49·140·141)처럼 74가 고르는 칸이라 74가 3이 아니어도 둔다
   */
  plotViewName?: string;
  styleSheet: string;
  standardScaleType: number;
  /**
   * 음영 플롯(R2004+, DXF 참조서 PLOTSETTINGS 76~78 — DWG는 용지 이미지 원점 뒤 BS 셋). 리더가 읽은 값을 두고, 쓰기는 참조서 범위 밖이거나 없으면
   * 0·2·300(shadePlotOf). 76 방식: 0 화면표시대로, 1 와이어프레임, 2 숨김, 3 렌더
   */
  shadePlotMode?: number;
  /** 77 해상도 수준: 0 초안, 1 미리 보기, 2 보통, 3 프레젠테이션, 4 최대, 5 사용자 */
  shadePlotResolution?: number;
  /** 78 사용자 DPI(100~32767 — 해상도 수준이 5일 때만 씀) */
  shadePlotDpi?: number;
}

export interface Layout {
  name: string;
  handle: string;
  tabOrder: number;
  /** 배치의 블록 레코드 핸들 */
  blockRecord: string;
  /** 배치 블록 이름(*Model_Space, *Paper_Space, *Paper_Space0…) */
  blockName: string;
  flags: number;
  limitsMin: Vec2;
  limitsMax: Vec2;
  insertionBase: Vec3;
  extMin: Vec3;
  extMax: Vec3;
  elevation: number;
  ucsOrigin: Vec3;
  ucsXAxis: Vec3;
  ucsYAxis: Vec3;
  /** UCS 직교 유형(AcDbLayout 76 — 793차): 1 위·2 아래·3 앞·4 뒤·5 왼쪽·6 오른쪽. 0이면 없음 */
  ucsOrtho?: number;
  /** 마지막으로 활성화된 뷰포트 핸들(331) */
  viewport?: string;
  plot: PlotSettings;
}

// ---------------------------------------------------------------------------
// 비도형 객체(OBJECTS)
// ---------------------------------------------------------------------------

export interface ObjectBase {
  type: string;
  handle: string;
  owner?: string;
  xdict?: string;
  reactors?: string[];
  xdata?: XData[];
  /** DWG 리더가 남긴 원본 본문(같은 버전으로 다시 쓸 때만 쓴다) */
  dwgRaw?: DwgRawBody;
}

export interface DictionaryObject extends ObjectBase {
  type: 'DICTIONARY' | 'ACDBDICTIONARYWDFLT';
  /** 이름 → 핸들 */
  entries: Map<string, string>;
  hardOwner: boolean;
  cloning: number;
  defaultHandle?: string;
}

export interface MLineStyleElement {
  offset: number;
  color: CadColor;
  linetype: string;
}

export interface MLineStyleObject extends ObjectBase {
  type: 'MLINESTYLE';
  name: string;
  /** 70: 1 채우기, 2 연결부 표시, 16 시작 사각 마구리, 32 시작 내부 호, 64 시작 바깥 호, 256 끝 사각, 512 끝 내부 호, 1024 끝 바깥 호 */
  flags: number;
  description: string;
  fillColor: CadColor;
  startAngle: number;
  endAngle: number;
  elements: MLineStyleElement[];
}

export interface ImageDefObject extends ObjectBase {
  type: 'IMAGEDEF';
  fileName: string;
  imageSize: Vec2;
  pixelSize: Vec2;
  loaded: boolean;
  resolutionUnits: number;
}

export interface UnderlayDefObject extends ObjectBase {
  type: 'PDFDEFINITION' | 'DWFDEFINITION' | 'DGNDEFINITION';
  fileName: string;
  name: string;
}

export interface SortEntsTableObject extends ObjectBase {
  type: 'SORTENTSTABLE';
  blockRecord: string;
  /** 객체 핸들과 정렬 핸들 쌍 */
  entries: { entity: string; sort: string }[];
}

export interface GroupObject extends ObjectBase {
  type: 'GROUP';
  description: string;
  unnamed: boolean;
  selectable: boolean;
  entities: string[];
}

export interface XRecordObject extends ObjectBase {
  type: 'XRECORD';
  cloning: number;
  data: RawTag[];
}

export interface SpatialFilterObject extends ObjectBase {
  type: 'SPATIAL_FILTER';
  /** 경계 점(블록 좌표 또는 클립 좌표) */
  boundary: Vec2[];
  normal: Vec3;
  origin: Vec3;
  displayBoundary: boolean;
  frontClip?: number;
  backClip?: number;
  /** 4x3 행렬(12개, 행 우선) — 블록 → 클립 좌표 역변환과 클립 변환 */
  inverseBlockTransform: number[];
  clipTransform: number[];
  inverted?: boolean;
}

export interface MLeaderStyleObject extends ObjectBase {
  type: 'MLEADERSTYLE';
  name: string;
  contentType: number;
  leaderLineType: number;
  leaderLineColor: CadColor;
  leaderLineWeight: number;
  landing: boolean;
  doglegLength: number;
  arrowHeadHandle?: string;
  arrowSize: number;
  textStyleHandle?: string;
  textHeight: number;
  textColor: CadColor;
  landingGap: number;
  scale: number;
  blockHandle?: string;
  raw?: RawTag[];
}

export interface ScaleObject extends ObjectBase {
  type: 'SCALE';
  name: string;
  paperUnits: number;
  drawingUnits: number;
  unitScale: boolean;
}

export interface LayoutObject extends ObjectBase {
  type: 'LAYOUT';
  layout: Layout;
}

export interface PlotSettingsObject extends ObjectBase {
  type: 'PLOTSETTINGS';
  plot: PlotSettings;
}

export interface GenericObject extends ObjectBase {
  type: string;
  raw?: RawTag[];
  /** DBCOLOR의 색(트루컬러·색상표 이름) */
  color?: CadColor;
  /** FIELD 객체(AcDbField)의 값 — DXF·DWG 리더가 채운다 */
  field?: FieldObject;
}

/** 필드 값(사양 20.4.99 Value, DXF 93·90·91/140/1/330·94·300·302) */
export interface FieldValue {
  /** R2007+ 플래그(93) */
  flags?: number;
  /** 자료 종류(90): 0 모름, 1 정수, 2 실수, 4 문자열, 8 날짜, 16 2D 점, 32 3D 점, 64 객체 ID, 512 일반 */
  type: number;
  /** 값(정수·실수·문자열, 객체 ID는 핸들 16진, 점은 "x,y,z", 날짜·일반은 16진 바이트) */
  value?: string | number;
  /** 단위 종류(94, R2007+) */
  unit?: number;
  /** 형식 문자열(300, R2007+) */
  format?: string;
  /** 값 문자열(302, R2007+) */
  text?: string;
}

/**
 * AutoCAD 필드(FIELD, 사양 20.4.76). 문자 객체의 확장 사전 ACAD_FIELD 항목이 맨 위 필드(평가기 "_text",
 * 코드는 %<\_FldIdx n>% 자리 표시를 담은 문자)를 가리키고, 자식 필드가 실제 필드 코드(%<\AcVar …>%)를 가진다.
 */
export interface FieldObject {
  /** 평가기 ID(1): "_text", "AcVar", "AcObjProp" … */
  evaluator: string;
  /** 필드 코드(2·3) */
  code: string;
  /** 자식 필드 핸들(360) */
  children: string[];
  /** 필드 코드가 쓰는 객체 핸들(331) */
  objects: string[];
  /** R2004 이전 형식 문자열(4) */
  format?: string;
  /** 평가 시점(91) */
  evalOptions: number;
  /** 저장 선택(92) */
  filingOptions: number;
  /** 상태(94) */
  state: number;
  /** 평가 결과(95) */
  evalStatus: number;
  /** 평가 오류 코드(96)·메시지(300) */
  errorCode: number;
  errorMessage: string;
  /** 평가한 값(ACFD_FIELD_VALUE) */
  value?: FieldValue;
  /** 값 문자열(301·9) */
  valueString?: string;
  /** 자료 항목(6 키 + 값) */
  data?: { key: string; value: FieldValue }[];
}

export type CadObject =
  | DictionaryObject
  | MLineStyleObject
  | ImageDefObject
  | UnderlayDefObject
  | SortEntsTableObject
  | GroupObject
  | XRecordObject
  | SpatialFilterObject
  | MLeaderStyleObject
  | ScaleObject
  | LayoutObject
  | PlotSettingsObject
  | GenericObject;

// ---------------------------------------------------------------------------
// 문서
// ---------------------------------------------------------------------------

export type HeaderValue = string | number | Vec3 | Vec2;

export interface CadClass {
  dxfName: string;
  cppName: string;
  appName: string;
  proxyFlags: number;
  instanceCount: number;
  wasProxy: boolean;
  isEntity: boolean;
  /** DWG 클래스 번호(500부터) */
  number?: number;
}

export type SourceFormat = 'dxf' | 'dwg' | 'new';

export interface ReadWarning {
  code: string;
  message: string;
  count?: number;
  detail?: Record<string, unknown>;
}

/** 모델이 해석하지 않는 DXF 구역(THUMBNAILIMAGE, ACDSDATA 등)의 원본 태그(0 SECTION·2 이름·0 ENDSEC 제외) */
export interface RawSection {
  name: string;
  /** 읽은 파일의 $ACADVER */
  version: string;
  tags: RawTag[];
}

/** 표 머리(TABLE) 객체 */
export interface TableHead {
  handle: string;
  xdict?: string;
  reactors?: string[];
  xdata?: XData[];
}

export interface CadDocument {
  format: SourceFormat;
  /** $ACADVER(AC1009 … AC1032) */
  version: string;
  /** DXF가 이진 형식이었는지 */
  binary?: boolean;
  /** $DWGCODEPAGE */
  codepage: string;
  /** $로 시작하는 DXF 헤더 변수 이름 → 값 */
  header: Map<string, HeaderValue>;
  classes: CadClass[];
  /** 표는 대문자 이름을 키로 쓴다 */
  layers: Map<string, Layer>;
  linetypes: Map<string, Linetype>;
  textStyles: Map<string, TextStyle>;
  dimStyles: Map<string, DimStyle>;
  vports: VPortRecord[];
  views: Map<string, ViewRecord>;
  ucs: Map<string, UcsRecord>;
  appIds: Map<string, TableRecordBase>;
  blockRecords: Map<string, BlockRecord>;
  /** 블록 정의(대문자 이름 키). 모형·배치 공간도 블록이다 */
  blocks: Map<string, BlockDef>;
  /** 탭 순서로 정렬된 배치(첫 항목 = 모형) */
  layouts: Layout[];
  objects: Map<string, CadObject>;
  /** 핸들 → 객체(블록 안 객체 포함, 속성 포함) */
  entityIndex: Map<string, Entity>;
  /** 핸들이 없는 객체(R12 등)가 있어 읽을 때 번호를 붙였다. 다른 파일의 같은 번호와는 상관이 없다(785차 — 도면 비교의 바뀐 것 목록) */
  handlesMade?: boolean;
  /** 이름 있는 객체 사전 핸들 */
  rootDictionary?: string;
  warnings: ReadWarning[];
  /** DXF 헤더 변수의 원래 그룹 코드(첫 값) — 쓰기 표에 없는 변수를 다시 쓸 때 쓴다 */
  headerCodes?: Map<string, number>;
  /** 표 이름(VPORT, LTYPE, LAYER …) → 표 머리 */
  tableHeads?: Map<string, TableHead>;
  /** 모델이 해석하지 않는 구역 */
  rawSections?: RawSection[];
  /** DWG R2013+ 자료 저장소(AcDb:AcDsPrototype_1b — ACIS 형상 등) 원본. 같은 버전으로 저장할 때 그대로 쓴다 */
  dwgDataStore?: { version: string; data: Uint8Array; compressed: boolean; pageSize: number };
  /**
   * 파일에 자리가 없는 도면 변수(이름 있는 객체 사전이 없는 도면 — R12 DXF 등의 FIELDEVAL·DIMLAYER·도면 비교 변수, `app/docvars.ts`):
   * 이 문서에만 두고 저장하지 않는다. 편집 작업 `docVar`로 바꿔 명령 취소 한 단계(701차 — 전에는 앱 모듈 표라 U가 앞 명령을 되돌렸다)
   */
  memoVars?: Map<string, string>;
}

export function createDocument(format: SourceFormat = 'new'): CadDocument {
  return {
    format,
    version: 'AC1032',
    codepage: 'ANSI_1252',
    header: new Map(),
    classes: [],
    layers: new Map(),
    linetypes: new Map(),
    textStyles: new Map(),
    dimStyles: new Map(),
    vports: [],
    views: new Map(),
    ucs: new Map(),
    appIds: new Map(),
    blockRecords: new Map(),
    blocks: new Map(),
    layouts: [],
    objects: new Map(),
    entityIndex: new Map(),
    warnings: [],
  };
}

export const MODEL_SPACE = '*MODEL_SPACE';
export const PAPER_SPACE = '*PAPER_SPACE';

export function tableKey(name: string): string {
  return name.toUpperCase();
}

/**
 * 배치의 전체 용지 뷰포트(VIEWPORT id 1 또는 상태 1 — 배치 블록 내용을 보여 주는 창 자체)인가. 그리기는 이것을 장면에 넣지 않고(`render/build.ts`),
 * 「모두」 꼴 고르기 범위도 장면이 없을 때 뺀다(699차 `DocState.allRange` — 범위 = 그려진 객체, 같은 셈 한 곳)
 */
export function isPaperView(e: Entity): boolean {
  return e.type === 'VIEWPORT' && (e.id === 1 || e.status === 1);
}

/**
 * 블록 레코드 핸들 → 블록 정의 지도 — 그리기(build.ts `blockByRecord`)와 같은 차례(554차에 553차 `mleaderBlock`의 지도를 옮김,
 * 555차에 소거 판단도 쓰게 annotate.ts에서 이리로):
 * 블록 정의의 레코드 핸들을 먼저 넣고, 블록 레코드 표 핸들(그 이름의 블록 정의가 있을 때)이 덮는다.
 */
export function recordBlockMap(doc: CadDocument): Map<string, BlockDef> {
  const byRecord = new Map<string, BlockDef>();
  for (const b of doc.blocks.values()) if (b.recordHandle) byRecord.set(b.recordHandle, b);
  for (const r of doc.blockRecords.values()) {
    const b = doc.blocks.get(tableKey(r.name));
    if (b && r.handle) byRecord.set(r.handle, b);
  }
  return byRecord;
}

/**
 * 다중 지시선(내용 블록 핸들 344·341, 화살촉 블록 핸들)과 다중 지시선 스타일(블록·화살촉 핸들)이 가리키는 블록의 열쇠(555차 — 소거 판단).
 * 그리기·MLEADER 명령과 같은 지도(`recordBlockMap`)로 풀어, 블록 정의의 레코드 핸들로 가리켜도 표 핸들로 가리켜도 그 블록을 쓰는 것으로 본다.
 */
export function mleaderBlockRefs(doc: CadDocument): Set<string> {
  const byRecord = recordBlockMap(doc);
  const used = new Set<string>();
  const add = (h: string | undefined) => {
    const b = h ? byRecord.get(h) : undefined;
    if (b) used.add(tableKey(b.name));
  };
  for (const blk of doc.blocks.values())
    for (const e of blk.entities)
      if (e.type === 'MULTILEADER') {
        add(e.blockHandle);
        add(e.arrowHeadHandle);
        add(e.context?.block?.blockHandle);
      }
  for (const o of doc.objects.values())
    if (o.type === 'MLEADERSTYLE') {
      const s = o as MLeaderStyleObject;
      add(s.blockHandle);
      add(s.arrowHeadHandle);
    }
  return used;
}

export function v3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function v2(x = 0, y = 0): Vec2 {
  return { x, y };
}

export const Z_AXIS: Readonly<Vec3> = Object.freeze({ x: 0, y: 0, z: 1 });

/**
 * 리더가 객체 색으로 함께 쓰는 색 번호 색(735차 — 0 ByBlock ~ 256 ByLayer, 257 ByEntity. 트루컬러·색상표 이름이 없는 색).
 * 수백만 객체마다 같은 { aci: n }을 만들지 않는다(96차의 ByLayer 색을 모든 색 번호로 넓힘 — 블록 안 ByBlock 색, 객체마다 색 번호를 준 도면).
 * 색을 바꿀 때는 언제나 새 객체를 넣는다(이 객체를 고치면 오류가 난다).
 */
const SHARED_ACI_COLORS: readonly CadColor[] = Array.from({ length: 258 }, (_, aci) => Object.freeze({ aci }) as CadColor);

/** 리더가 객체 색으로 함께 쓰는 ByLayer 색(얼려 둔 객체 하나 — SHARED_ACI_COLORS의 256) */
export const SHARED_BYLAYER_COLOR: CadColor = SHARED_ACI_COLORS[BYLAYER]!;

/** 색 번호만 있는 색(트루컬러·이름 없음): 0~257 정수면 함께 쓰는 얼린 색, 아니면 새 { aci }(735차) */
export function aciColor(aci: number): CadColor {
  return aci >= 0 && aci <= 257 && (aci | 0) === aci && !Object.is(aci, -0) ? SHARED_ACI_COLORS[aci]! : { aci };
}

/** 리더가 만든 색: 트루컬러·이름 칸이 없으면(undefined 값 칸도 없음) 함께 쓰는 얼린 색, 아니면 받은 색 그대로(735차) */
export function shareColor(c: CadColor): CadColor {
  return !('rgb' in c) && !('name' in c) ? aciColor(c.aci) : c;
}

/**
 * 리더가 빈 목록으로 함께 쓰는 얼린 빈 배열 하나(735차 — 속성 없는 블록 참조의 attribs, 단색 해치의 무늬 선, 씨앗점 없는 해치, 매듭 없는 스플라인).
 * 큰 도면은 블록 참조가 수십만 개이고 거의 모두 속성이 없어 객체마다 빈 배열을 만들지 않는다(SKP 530차 — 함께 쓰는 빈 배열).
 * 목록을 바꿀 때는 언제나 새 배열을 넣는다(이 배열에 넣으려 하면 오류가 난다 — 편집은 늘 사본을 고친다).
 */
export const SHARED_EMPTY_LIST: readonly never[] = Object.freeze([]);

/** 함께 쓰는 얼린 빈 배열(735차 — 리더가 객체를 만들 때. 넣을 것이 생기면 새 배열로 바꾼다) */
export function emptyList<T>(): T[] {
  return SHARED_EMPTY_LIST as unknown as T[];
}

/** 비었으면 함께 쓰는 얼린 빈 배열, 아니면 받은 배열 그대로(735차) */
export function shareEmpty<T>(a: T[]): T[] {
  return a.length ? a : (SHARED_EMPTY_LIST as unknown as T[]);
}

/** 리더가 원점 (0, 0, 0)으로 함께 쓰는 얼린 점 하나(735차 — DWG 지시선의 블록·주석 오프셋) */
export const SHARED_ORIGIN: Vec3 = Object.freeze({ x: 0, y: 0, z: 0 }) as Vec3;

/** 점이 꼭 (+0, +0, +0)이면 함께 쓰는 얼린 점, 아니면 받은 점 그대로(-0은 다시 쓸 때 바이트가 달라질 수 있어 그대로 둔다 — 735차) */
export function shareOrigin(p: Vec3): Vec3 {
  return Object.is(p.x, 0) && Object.is(p.y, 0) && Object.is(p.z, 0) ? SHARED_ORIGIN : p;
}

/** 방향이 꼭 (+0, +0, 1)이면 함께 쓰는 얼린 Z축(Z_AXIS), 아니면 받은 점 그대로(735차 — 스플라인 법선) */
export function shareZAxis(d: Vec3): Vec3 {
  return Object.is(d.x, 0) && Object.is(d.y, 0) && d.z === 1 ? (Z_AXIS as Vec3) : d;
}

/**
 * 리더가 블록 참조 축척 (1, 1, 1)으로 함께 쓰는 얼린 점 하나(96차). 큰 지도 도면은 블록 참조가 수십만 개이고 거의 모두 축척 1이라
 * 객체마다 같은 점을 만들지 않는다. 축척을 바꿀 때는 언제나 새 객체를 넣는다(이 객체를 고치면 오류가 난다).
 */
export const SHARED_UNIT_SCALE: Vec3 = Object.freeze({ x: 1, y: 1, z: 1 }) as Vec3;

/** 리더가 여러 줄 문자 방향 (1, 0, 0)으로 함께 쓰는 얼린 점 하나(96차). 방향을 바꿀 때는 새 객체를 넣는다 */
export const SHARED_X_DIRECTION: Vec3 = Object.freeze({ x: 1, y: 0, z: 0 }) as Vec3;

/** 축척이 꼭 (1, 1, 1)이면 함께 쓰는 얼린 점, 아니면 받은 점 그대로 */
export function shareUnitScale(s: Vec3): Vec3 {
  return s.x === 1 && s.y === 1 && s.z === 1 ? SHARED_UNIT_SCALE : s;
}

/** 방향이 꼭 (1, +0, +0)이면 함께 쓰는 얼린 점, 아니면 받은 점 그대로(-0은 다시 쓸 때 바이트가 달라질 수 있어 그대로 둔다) */
export function shareXDirection(d: Vec3): Vec3 {
  return d.x === 1 && Object.is(d.y, 0) && Object.is(d.z, 0) ? SHARED_X_DIRECTION : d;
}

/** 객체 공통 기본값 */
export function entityDefaults(): Omit<EntityBase, 'type'> {
  return {
    handle: '',
    layer: '0',
    linetype: 'ByLayer',
    color: { aci: BYLAYER },
    lineweight: LW_BYLAYER,
    ltscale: 1,
    transparency: TRANSPARENCY_BYLAYER,
  };
}

export function normalizeHandle(h: string | number | bigint): string {
  if (typeof h === 'string') {
    // 이미 정규화한 핸들(대문자 16진, 앞 0 없음)은 그대로 — 편집 고리가 객체마다 불러 연관 도면 MOVE 한 번에 약 10ms였다(87차)
    if (isNormalHandle(h)) return h;
    const t = h.trim().replace(/^0+(?=.)/, '');
    return t.toUpperCase();
  }
  return h.toString(16).toUpperCase();
}

/** 정규화한 꼴(0~9·A~F만, 두 자 이상이면 0으로 시작하지 않는다)인지 */
export function isNormalHandle(h: string): boolean {
  const n = h.length;
  if (!n || (n > 1 && h.charCodeAt(0) === 48)) return false;
  for (let i = 0; i < n; i++) {
    const c = h.charCodeAt(i);
    if (c < 48 || (c > 57 && c < 65) || c > 70) return false;
  }
  return true;
}
