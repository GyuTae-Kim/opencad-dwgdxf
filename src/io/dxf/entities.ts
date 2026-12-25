/** DXF 객체(ENTITIES·BLOCKS 구역) 해석 */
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
  HatchGradient,
  HatchPath,
  HatchPatternLine,
  ImageEntity,
  InsertEntity,
  LeaderEntity,
  LineEntity,
  LwPolylineEntity,
  MLeaderEntity,
  MLeaderLeader,
  MLeaderLine,
  MLineEntity,
  MLineVertex,
  MTextColumns,
  MTextEntity,
  MeshEntity,
  Ole2FrameEntity,
  PointEntity,
  RawTag,
  PolylineEntity,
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
  XLineEntity,
} from '../../core/model';
import { BYLAYER, LW_BYLAYER, SHARED_BYLAYER_COLOR, TRANSPARENCY_BYLAYER, aciColor, emptyList, shareEmpty, shareOrigin, shareUnitScale, shareXDirection, shareZAxis } from '../../core/model';
import type { PolyAccum } from '../../core/polyverts';
import { EDGE_ARC, EDGE_ELLIPSE, EDGE_LINE, packEdge } from '../../core/hatchedges';
import { EMPTY_F64, f64Of } from '../../core/f64pool';
import { ACI_RGB, nearestAci, rawColorToCad } from '../../core/color';
import { gridMajorRead, ucsElevationOf, ucsOrthoRead, viewportShadePlotOf } from '../../core/finalize';
import { decodeCadEscapes } from '../../core/codepage';
import type { DxfRecord, TagValue } from './records';
import { DEG, Tags, handle, hexToBytes, int, name, num, parseColor, parseDimOverrides, parseXData, plain, readLighting, str } from './tagutil';
import { parseArcAlignedText } from './arctext';
import { applyMviewXData } from '../mview';
import { applyMTextSaveXData } from '../dwg/xdata';
import { NEWER_KINDS } from './rawkeep';

export interface EntityContext {
  version: string;
  unsupported: Map<string, number>;
  /** 점 좌표 칸(10~39)을 수로 읽지 못한 객체 수(종류별) — 그 칸은 0으로 읽는다(510차, 리더가 경고로 알림) */
  badCoords?: Map<string, number>;
  /** 크기·각도 칸(40~59 — 반지름·높이·축척·각도 등)을 수로 읽지 못한 객체 수(종류별) — 그 칸은 0으로 읽는다(511차, 리더가 경고로 알림) */
  badSizes?: Map<string, number>;
  /** 정수 칸(60~79·90~99 — 플래그·정렬·개수 등)을 정수로 읽지 못한 객체 수(종류별) — 그 칸은 0으로 읽는다(512차, 리더가 경고로 알림) */
  badInts?: Map<string, number>;
  /** 그 판보다 새 종류라 원본 태그를 남긴 도형(727차 — 리더가 읽기를 마친 뒤 지문을 단다, io/dxf/rawkeep.ts) */
  rawKept?: Entity[];
}

interface Common {
  base: EntityBase;
  tags: Tags;
  graphics?: Uint8Array;
  /** AcDbEntity 다음의 원본 태그(하위 클래스 표지 포함, 확장 자료 제외) — keepRaw일 때만 */
  raw?: RawTag[];
  /** 점 좌표 칸(10~39) 글이 수가 아니어서(「abc」·「1e999」·빈 값) 0으로 읽힌 칸이 있다(510차) */
  badCoord?: true;
  /** 크기·각도 칸(40~59) 글이 수가 아니어서 0으로 읽힌 칸이 있다(511차) */
  badSize?: true;
  /** 정수 칸(60~79·90~99) 글이 정수가 아니어서(「abc」·빈 값) 0으로 읽힌 칸이 있다(512차) */
  badInt?: true;
}

/**
 * `{ type, ...entityDefaults() }`와 같은 키 차례·값의 공통 속성(색은 splitCommon 끝에서 늘 다시 정한다).
 * 앞에 키가 있는 펼치기는 V8이 빠른 복제를 쓰지 못해, 객체 92만 7천 개 R12 도면 읽기에서 이 줄이 11.9%였다(128차)
 */
export function newEntityBase(type: string): EntityBase {
  return {
    type,
    handle: '',
    layer: '0',
    linetype: 'ByLayer',
    color: SHARED_BYLAYER_COLOR,
    lineweight: LW_BYLAYER,
    ltscale: 1,
    transparency: TRANSPARENCY_BYLAYER,
  };
}

/**
 * 정수 칸 글이 정수로 읽히는지(`int()`가 0으로 바꾸지 않는지 — 512차). 빠른 ASCII 읽기는 정수 칸을 늘 글로 두므로 칸마다 parseInt를
 * 부르지 않게 흔한 꼴(숫자·부호·앞 빈칸으로 시작해 숫자로 끝남 — AutoCAD의 「     1」)은 글자 둘만 보고, 그 밖(뒤 빈칸·빈 값·「abc」)만 parseInt로 본다.
 */
function intText(v: string): boolean {
  const a = v.charCodeAt(0);
  const z = v.charCodeAt(v.length - 1);
  if (z >= 48 && z <= 57 && ((a >= 48 && a <= 57) || a === 32 || a === 45 || a === 43)) return true;
  return !Number.isNaN(parseInt(v, 10));
}

/** 공통 속성(AcDbEntity까지)과 객체 고유 태그를 나눈다. */
function splitCommon(rec: DxfRecord, keepRaw = false): Common {
  const codes = rec.codes;
  const values = rec.values;
  const base = newEntityBase(rec.type);
  const sc: number[] = [];
  const sv: TagValue[] = [];
  const ss: string[] = [];
  const raw: RawTag[] | undefined = keepRaw ? [] : undefined;
  let sub = '';
  let aci: number | undefined;
  let rgb: number | undefined;
  let colorName: string | undefined;
  let gfx: string[] | null = null;
  let badCoord = false;
  let badSize = false;
  let badInt = false;
  let i = 0;
  for (; i < codes.length; i++) {
    const c = codes[i]!;
    const v = values[i]!;
    if (c >= 1000) break;
    if (c === 100) {
      sub = str(v).trim();
      if (raw && sub !== 'AcDbEntity') raw.push({ code: c, value: v });
      continue;
    }
    if (c === 101) {
      sub = 'Embedded:' + str(v).trim();
      if (raw) raw.push({ code: c, value: v });
      continue;
    }
    if (c === 102) {
      const s = str(v).trim();
      if (s.startsWith('{')) {
        const app = s.slice(1).toUpperCase();
        let j = i + 1;
        for (; j < codes.length; j++) {
          if (codes[j] === 102) break;
          if (app === 'ACAD_REACTORS' && codes[j] === 330) (base.reactors ??= []).push(handle(values[j]));
          else if (app === 'ACAD_XDICTIONARY' && codes[j] === 360) base.xdict = handle(values[j]);
        }
        i = j;
      }
      continue;
    }
    if (sub === '' || sub === 'AcDbEntity') {
      switch (c) {
        case 5:
          base.handle = handle(v);
          continue;
        case 330:
          if (base.owner === undefined) base.owner = handle(v);
          continue;
        case 8:
          base.layer = name(v);
          continue;
        case 6:
          base.linetype = name(v);
          continue;
        case 62:
          aci = int(v);
          continue;
        case 420:
          rgb = int(v);
          continue;
        case 430:
          colorName = str(v);
          continue;
        case 370:
          base.lineweight = int(v);
          continue;
        case 48:
          base.ltscale = num(v);
          continue;
        case 60:
          if (int(v) === 1) base.invisible = true;
          continue;
        case 67:
          if (int(v) === 1) base.paperSpace = true;
          continue;
        case 440: {
          const t = int(v) >>> 0;
          base.transparency = t & 0x01000000 ? -2 : t & 0x02000000 ? t & 0xff : -1;
          continue;
        }
        case 390:
          base.plotStyle = handle(v);
          continue;
        case 410:
        case 347:
        case 348:
        case 284:
          continue;
        case 92:
        case 160:
          if (sub === 'AcDbEntity') {
            gfx = [];
            continue;
          }
          break;
        case 310:
          if (sub === 'AcDbEntity' && gfx) {
            gfx.push(str(v));
            continue;
          }
          break;
      }
    }
    // 점 좌표 칸(10~39)·크기·각도 칸(40~59 — 반지름·높이·축척·각도, 511차) — DXF 규약상 늘 실수: 바로 풀리지 않은 글(지수 꼴·앞뒤 빈칸 등)만
    // 문자열로 남으므로 그것만 parseFloat로 본다(510차). 정수 칸(60~79·90~99 — 플래그·정렬·개수, 512차)은 늘 글이라 intText로 본다
    if (c >= 10 && c < 100 && typeof v === 'string') {
      if (c < 60) {
        if (!Number.isFinite(parseFloat(v))) {
          if (c < 40) badCoord = true;
          else badSize = true;
        }
      } else if ((c < 80 || c >= 90) && !intText(v)) badInt = true;
    }
    sc.push(c);
    sv.push(v);
    ss.push(sub);
    // 원본 태그의 글은 \U+XXXX를 풀어 둔다(719차 — 표 셀의 문자 스타일 재지정(7)이 R2004 이하 DXF에서 도면의 이름과 맞지 않았다. objects.ts split과 같다)
    if (raw) raw.push({ code: c, value: plain(v) });
  }
  if (i < codes.length) base.xdata = parseXData(codes, values, i);
  if (aci !== undefined && aci < 0) aci = -aci; // 일부 프로그램이 음수 색을 쓴다
  // 색 번호만 있는 색(대부분의 객체 — ByLayer·ByBlock·색 번호)은 얼려 둔 객체를 함께 쓴다(735차 — 전에는 ByLayer만)
  base.color = rgb === undefined && !colorName ? aciColor(aci ?? BYLAYER) : parseColor(aci, rgb, colorName);
  const tags = new Tags(sc, sv, ss);
  const out: Common = { base, tags };
  if (raw) out.raw = raw;
  if (badCoord) out.badCoord = true;
  if (badSize) out.badSize = true;
  if (badInt) out.badInt = true;
  if (gfx && gfx.length) out.graphics = hexToBytes(gfx.join(''));
  if (base.xdata) {
    const url = base.xdata.find((x) => x.app.toUpperCase() === 'PE_URL');
    if (url) {
      const strs = url.items.filter((it) => it.code === 1000).map((it) => String(it.value));
      if (strs[0]) base.hyperlink = { url: strs[0], description: strs[1], location: strs[2] };
    }
  }
  return out;
}

const Z = (): Vec3 => ({ x: 0, y: 0, z: 1 });

function ocs(t: Tags, e: EntityBase): void {
  if (t.has(210)) {
    const x = t.point(210);
    if (Math.abs(x.x) > 1e-12 || Math.abs(x.y) > 1e-12 || Math.abs(x.z - 1) > 1e-12) e.extrusion = x;
  }
  const th = t.num(39, 0);
  if (th) e.thickness = th;
}

function p2(p: Vec3): Vec2 {
  return { x: p.x, y: p.y };
}

// ---------------------------------------------------------------------------

function line(c: Common): LineEntity {
  const t = c.tags;
  const e = { ...c.base, type: 'LINE', start: t.point(10), end: t.point(11) } as LineEntity;
  ocs(t, e);
  return e;
}

function point(c: Common): PointEntity {
  const t = c.tags;
  const e = { ...c.base, type: 'POINT', position: t.point(10), angle: t.num(50) * DEG } as PointEntity;
  ocs(t, e);
  return e;
}

function circle(c: Common): CircleEntity {
  const t = c.tags;
  const e = { ...c.base, type: 'CIRCLE', center: t.point(10), radius: t.num(40) } as CircleEntity;
  ocs(t, e);
  return e;
}

function arc(c: Common): ArcEntity {
  const t = c.tags;
  const e = {
    ...c.base,
    type: 'ARC',
    center: t.point(10),
    radius: t.num(40),
    startAngle: t.num(50) * DEG,
    endAngle: t.num(51) * DEG,
  } as ArcEntity;
  ocs(t, e);
  return e;
}

function ellipse(c: Common): EllipseEntity {
  const t = c.tags;
  const e = {
    ...c.base,
    type: 'ELLIPSE',
    center: t.point(10),
    majorAxis: t.point(11),
    ratio: t.num(40, 1),
    startParam: t.num(41, 0),
    endParam: t.num(42, Math.PI * 2),
  } as EllipseEntity;
  ocs(t, e);
  return e;
}

function lwpolyline(c: Common): LwPolylineEntity {
  const t = c.tags;
  // 정점 평탄 좌표(x, y, 볼록)와 정점별 폭(시작, 끝 — 0이 아닌 값이 나올 때만 만든다)
  const verts: number[] = [];
  let widths: number[] | undefined;
  /** 지금 정점의 verts 시작 자리(-1 = 아직 정점 없음) */
  let cur = -1;
  let flags = 0;
  let constantWidth = 0;
  let elevation = 0;
  const width = (k: 0 | 1, x: number): void => {
    if (!widths) {
      if (x === 0 && 1 / x > 0) return;
      widths = [];
    }
    const at = (cur / 3) * 2;
    while (widths.length < at + 2) widths.push(0);
    widths[at + k] = x;
  };
  for (let i = 0; i < t.length; i++) {
    const code = t.codes[i]!;
    const v = t.values[i];
    switch (code) {
      case 10:
        cur = verts.length;
        verts.push(num(v), 0, 0);
        break;
      case 20:
        if (cur >= 0) verts[cur + 1] = num(v);
        break;
      case 40:
        if (cur >= 0) width(0, num(v));
        break;
      case 41:
        if (cur >= 0) width(1, num(v));
        break;
      case 42:
        if (cur >= 0) verts[cur + 2] = num(v);
        break;
      case 70:
        flags = int(v);
        break;
      case 43:
        constantWidth = num(v);
        break;
      case 38:
        elevation = num(v);
        break;
    }
  }
  if (widths) while (widths.length < (verts.length / 3) * 2) widths.push(0);
  const e = {
    ...c.base,
    type: 'LWPOLYLINE',
    verts: f64Of(verts),
    widths: widths ? f64Of(widths) : undefined,
    closed: (flags & 1) !== 0,
    plinegen: (flags & 128) !== 0,
    constantWidth,
    elevation,
  } as LwPolylineEntity;
  ocs(t, e);
  return e;
}

function polylineHead(c: Common): PolylineEntity {
  const t = c.tags;
  const flags = t.int(70);
  const kind = flags & 64 ? 'polyface' : flags & 16 ? 'mesh' : flags & 8 ? '3d' : '2d';
  const e = {
    ...c.base,
    type: 'POLYLINE',
    kind,
    flags,
    verts: EMPTY_F64,
    bulges: undefined,
    widths: undefined,
    vflags: undefined,
    tangents: undefined,
    faceRecs: undefined,
    elevation: t.point(10).z,
    defaultStartWidth: t.num(40),
    defaultEndWidth: t.num(41),
    mCount: t.int(71),
    nCount: t.int(72),
    mDensity: t.int(73),
    nDensity: t.int(74),
    smoothType: t.int(75),
  } as PolylineEntity;
  ocs(t, e);
  return e;
}

function spline(c: Common): SplineEntity {
  const t = c.tags;
  const knots: number[] = [];
  const weights: number[] = [];
  // 조정점·맞춤점은 평탄 좌표로(src/core/flat3.ts)
  const controlVerts: number[] = [];
  const fitVerts: number[] = [];
  let helix: SplineEntity['helix'];
  for (let i = 0; i < t.length; i++) {
    const code = t.codes[i]!;
    const sub = t.subs[i];
    if (sub === 'AcDbHelix') continue;
    if (code === 40) knots.push(num(t.values[i]));
    else if (code === 41) weights.push(num(t.values[i]));
    else if (code === 10) {
      const p = t.pointAt(i);
      controlVerts.push(p.x, p.y, p.z);
    } else if (code === 11) {
      const p = t.pointAt(i);
      fitVerts.push(p.x, p.y, p.z);
    }
  }
  if (t.find(10, 'AcDbHelix') >= 0) {
    helix = {
      axisBase: t.point(10, undefined, 'AcDbHelix'),
      start: t.point(11, undefined, 'AcDbHelix'),
      axis: t.point(12, Z(), 'AcDbHelix'),
      radius: t.num(40, 0, 'AcDbHelix'),
      turns: t.num(41, 1, 'AcDbHelix'),
      turnHeight: t.num(42, 0, 'AcDbHelix'),
      ccw: t.int(290, 1, 'AcDbHelix') === 1,
      constrain: t.int(280, 0, 'AcDbHelix'),
    };
  }
  const flags = t.int(70);
  const e = {
    ...c.base,
    type: 'SPLINE',
    flags,
    degree: t.int(71, 3),
    // 맞춤점만 있는 스플라인의 매듭은 함께 쓰는 얼린 빈 배열(735차)
    knots: shareEmpty(knots),
    controlVerts: f64Of(controlVerts),
    fitVerts: f64Of(fitVerts),
    knotTolerance: t.num(42, 1e-10),
    controlTolerance: t.num(43, 1e-10),
    fitTolerance: t.num(44, 1e-10),
  } as SplineEntity;
  if (weights.length && weights.length * 3 === controlVerts.length && weights.some((w) => w !== 1)) e.weights = weights;
  // 접선은 AcDbSpline 안에서만(나선의 12는 축 벡터다)
  const sp = t.subs.includes('AcDbSpline') ? 'AcDbSpline' : undefined;
  if (t.find(12, sp) >= 0) e.startTangent = t.point(12, undefined, sp);
  if (t.find(13, sp) >= 0) e.endTangent = t.point(13, undefined, sp);
  // 평면 스플라인의 법선 (0, 0, 1)은 얼린 Z축 하나를 함께 쓴다(735차)
  if (t.has(210)) e.normal = shareZAxis(t.point(210));
  if (helix) e.helix = helix;
  return e;
}

function xline(c: Common, type: 'XLINE' | 'RAY'): XLineEntity {
  const t = c.tags;
  return { ...c.base, type, base: t.point(10), direction: t.point(11, { x: 1, y: 0, z: 0 }) } as XLineEntity;
}

function textCommon(c: Common, type: TextEntity['type']): TextEntity {
  const t = c.tags;
  const halign = t.int(72) as TextHAlign;
  // TEXT의 세로 정렬은 73, ATTRIB·ATTDEF는 74
  const valign = (type === 'TEXT' ? t.int(73) : t.int(74)) as TextVAlign;
  const e = {
    ...c.base,
    type,
    insert: t.point(10),
    height: t.num(40),
    text: t.str(1),
    rotation: t.num(50) * DEG,
    widthFactor: t.num(41, 1) || 1,
    oblique: t.num(51) * DEG,
    style: name(t.str(7, 'Standard')),
    // ATTRIB·ATTDEF의 AcDbAttribute에도 71이 있어 AcDbText 부분에서만 읽는다
    generation: t.int(71, 0, t.subs.includes('AcDbText') ? 'AcDbText' : undefined),
    halign,
    valign,
  } as TextEntity;
  if ((halign !== 0 || valign !== 0) && t.hasPoint(11)) e.alignPoint = t.point(11);
  ocs(t, e);
  return e;
}

function attrib(c: Common, type: 'ATTRIB' | 'ATTDEF'): AttribEntity {
  // 여러 줄 속성(R2018)의 MTEXT 부분은 따로 떼어 낸다.
  const t = c.tags;
  const embedIdx = t.subs.findIndex((s) => s.startsWith('Embedded:'));
  let mainTags = t;
  let mtext: MTextEntity | undefined;
  if (embedIdx >= 0) {
    mainTags = new Tags(t.codes.slice(0, embedIdx), t.values.slice(0, embedIdx), t.subs.slice(0, embedIdx));
    const mt = new Tags(t.codes.slice(embedIdx), t.values.slice(embedIdx), t.subs.slice(embedIdx).map(() => 'AcDbMText'));
    mtext = mtextFrom({ base: { ...c.base, type: 'MTEXT' }, tags: mt });
  }
  const base = textCommon({ base: c.base, tags: mainTags }, type) as unknown as AttribEntity;
  const tagSub = type === 'ATTRIB' ? 'AcDbAttribute' : 'AcDbAttributeDefinition';
  const hasSub = mainTags.subs.includes(tagSub);
  base.type = type;
  base.tag = name(mainTags.str(2, '', hasSub ? tagSub : undefined));
  base.attFlags = mainTags.int(70, 0, hasSub ? tagSub : undefined);
  // 값과 물음은 표·목록·명령행에 그대로 보이는 한 줄 글이라 태그처럼 \U+XXXX를 푼다(759차 — 전에는 R2004 이하로 저장한 한글 속성이 다시 열면
  // 속성 편집기에 \U+D55C로 보였다). 쓸 때는 그 판의 꼴로 다시 적는다
  base.text = decodeCadEscapes(base.text);
  if (type === 'ATTDEF') base.prompt = decodeCadEscapes(mainTags.str(3, '', hasSub ? tagSub : undefined));
  // R2010+는 하위 클래스 표지 바로 뒤에 280(버전)이 하나 더 있다. 잠금은 마지막 280이다.
  if (hasSub) {
    let lock: number | undefined;
    for (let i = 0; i < mainTags.codes.length; i++) if (mainTags.codes[i] === 280 && mainTags.subs[i] === tagSub) lock = int(mainTags.values[i]);
    if (lock === 1) base.lockPosition = true;
  }
  if (mtext) base.mtext = mtext;
  return base;
}

function mtextFrom(c: Common): MTextEntity {
  const t = c.tags;
  let text = '';
  const embedStart = t.subs.findIndex((s) => s.startsWith('Embedded:'));
  const end = embedStart >= 0 ? embedStart : t.length;
  let rotation = 0;
  let direction: Vec3 | undefined;
  let bgFlags = 0;
  let bgAci: number | undefined;
  let bgRgb: number | undefined;
  let bgName: string | undefined;
  const e = {
    ...c.base,
    type: 'MTEXT',
    insert: { x: 0, y: 0, z: 0 },
    height: 0,
    width: 0,
    attachment: 1,
    drawingDirection: 1,
    text: '',
    style: 'Standard',
    rotation: 0,
    lineSpacingStyle: 1,
    lineSpacingFactor: 1,
    backgroundFlags: 0,
    backgroundScale: 1.5,
  } as MTextEntity;
  for (let i = 0; i < end; i++) {
    const code = t.codes[i]!;
    const v = t.values[i];
    switch (code) {
      case 1:
      case 3:
        text += str(v);
        break;
      case 10:
        e.insert = t.pointAt(i);
        break;
      case 11:
        direction = t.pointAt(i);
        break;
      case 40:
        e.height = num(v);
        break;
      case 41:
        e.width = num(v);
        break;
      case 46:
        e.rectHeight = num(v);
        break;
      case 71:
        e.attachment = int(v) || 1;
        break;
      case 72:
        e.drawingDirection = int(v) || 1;
        break;
      case 7:
        e.style = name(v);
        break;
      case 50:
        rotation = num(v) * DEG;
        break;
      case 73:
        e.lineSpacingStyle = int(v) || 1;
        break;
      case 44:
        e.lineSpacingFactor = num(v) || 1;
        break;
      case 90:
        bgFlags = int(v);
        break;
      case 63:
        bgAci = int(v);
        break;
      case 421:
        bgRgb = int(v);
        break;
      // 배경 색의 색상표 이름("책$이름" — DXF 참조서 MTEXT 430~439, 쓰기도 431). 전에는 읽지 않아 DXF로 저장하고 다시 열면 이름이 빠졌다(152차)
      case 431:
        bgName = str(v);
        break;
      case 45:
        e.backgroundScale = num(v) || 1.5;
        break;
      case 210: {
        const x = t.pointAt(i);
        if (Math.abs(x.x) > 1e-12 || Math.abs(x.y) > 1e-12 || Math.abs(x.z - 1) > 1e-12) e.extrusion = x;
        break;
      }
    }
  }
  e.text = text;
  e.rotation = rotation;
  if (direction && (direction.x !== 0 || direction.y !== 0)) e.direction = shareXDirection(direction);
  e.backgroundFlags = bgFlags;
  if (bgFlags & 1) e.backgroundColor = parseColor(bgAci, bgRgb, bgName);
  if (embedStart >= 0) {
    const cols: MTextColumns = { type: 0, count: 0, width: 0, gutter: 0, autoHeight: false, flowReversed: false, heights: [] };
    let totalWidth = 0;
    for (let i = embedStart; i < t.length; i++) {
      const code = t.codes[i]!;
      const v = t.values[i];
      switch (code) {
        case 41:
          if (!e.rectHeight) e.rectHeight = num(v);
          break;
        case 42:
          totalWidth = num(v);
          break;
        case 44:
          cols.width = num(v);
          break;
        case 45:
          cols.gutter = num(v);
          break;
        case 71:
          cols.type = int(v);
          break;
        case 72:
          cols.count = int(v);
          break;
        case 73:
          cols.autoHeight = int(v) === 1;
          break;
        case 74:
          cols.flowReversed = int(v) === 1;
          break;
        case 46:
          cols.heights.push(num(v));
          break;
      }
    }
    if (cols.count === 0 && cols.width > 0 && totalWidth > 0) {
      cols.count = Math.round((totalWidth + cols.gutter) / (cols.width + cols.gutter));
    }
    if (cols.type > 0) e.columns = cols;
  }
  return e;
}

function insert(c: Common): InsertEntity {
  const t = c.tags;
  const e = {
    ...c.base,
    type: 'INSERT',
    block: name(t.str(2)),
    insert: t.point(10),
    // 축척 1은 얼린 점 하나를 함께 쓴다(96차)
    scale: shareUnitScale({ x: t.num(41, 1), y: t.num(42, 1), z: t.num(43, 1) }),
    rotation: t.num(50) * DEG,
    columnCount: Math.max(1, t.int(70, 1)),
    rowCount: Math.max(1, t.int(71, 1)),
    columnSpacing: t.num(44),
    rowSpacing: t.num(45),
    // 속성은 io/dxf/reader.ts takeEntity가 붙인다 — 없으면 함께 쓰는 얼린 빈 배열(735차)
    attribs: emptyList(),
  } as InsertEntity;
  ocs(t, e);
  return e;
}

function dimension(c: Common, subtype?: DimensionEntity['subtype']): DimensionEntity {
  const t = c.tags;
  const d = 'AcDbDimension';
  const hasSubs = t.subs.includes(d);
  const s = hasSubs ? d : undefined;
  const e = {
    ...c.base,
    type: 'DIMENSION',
    block: name(t.str(2, '', s)),
    dimStyle: name(t.str(3, 'Standard', s)),
    dimType: t.int(70, 0, s),
    defPoint: t.point(10, undefined, s),
    textMid: t.point(11, undefined, s),
    defPoint2: t.point(13),
    defPoint3: t.point(14),
    defPoint4: t.point(15),
    defPoint5: t.point(16),
    text: t.str(1, '', s),
    measurement: t.has(42) ? t.num(42, NaN, s) : NaN,
    rotation: t.num(50) * DEG,
    obliqueAngle: t.num(52) * DEG,
    textRotation: t.num(53, 0, s) * DEG,
    horizontalDirection: t.num(51, 0, s) * DEG,
    attachment: t.int(71, 5, s),
    leaderLength: t.num(40, 0),
    lineSpacingStyle: t.int(72, 1, s),
    lineSpacingFactor: t.num(41, 1, s),
  } as DimensionEntity;
  if (t.hasPoint(12, s)) e.insertPoint = t.point(12, undefined, s);
  // 화살표 반전(AcDbDimension 74·75 — AutoCAD R2007+ DXF가 적는다, 130차)
  if (hasSubs) {
    if (t.int(74, 0, d)) e.flipArrow1 = true;
    if (t.int(75, 0, d)) e.flipArrow2 = true;
  }
  if (subtype) e.subtype = subtype;
  // 호 길이·꺾기 반지름 치수의 종류 값: 파일에는 5·9(AutoCAD) 또는 8(다른 프로그램의 R2018 호 길이)이 온다.
  // 모델은 DWG 리더·새로 만든 치수와 같게 하위 비트가 & 7로 가려지는 값(호 길이 5, 꺾기 반지름 4)을 쓴다
  if (subtype === 'ARC_DIMENSION') e.dimType = (e.dimType & ~0x0f) | 5;
  else if (subtype === 'LARGE_RADIAL_DIMENSION') e.dimType = (e.dimType & ~0x0f) | 4;
  if (subtype === 'ARC_DIMENSION') {
    const a = 'AcDbArcDimension';
    e.arc = {
      center: t.point(15, undefined, a),
      start: t.point(13, undefined, a),
      end: t.point(14, undefined, a),
      startAngle: t.num(40, 0, a),
      endAngle: t.num(41, 0, a),
      partial: t.int(70, 0, a) === 1,
    };
    // 16·17(지시선 점)은 71(지시선 있음)이 1일 때만 쓴다(134차). AutoCAD는 지시선이 없어도 16·17에 두 보조선 끝(13·14)을 적는다 —
    // 같은 도면을 AutoCAD가 쓴 DWG는 같은 자리 비트가 0이고(DWG 리더도 그 비트로 가른다) 치수 블록에 지시선이 없다
    if (t.int(71, 0, a) === 1) {
      if (t.hasPoint(16, a)) e.arc.leader1 = t.point(16, undefined, a);
      if (t.hasPoint(17, a)) e.arc.leader2 = t.point(17, undefined, a);
    }
    // 이 하위 클래스의 16(지시선 점)·40(호 시작 매개변수)은 다른 치수의 호 위치·지시선 길이가 아니다(DWG 리더와 같게 0)
    e.defPoint5 = { x: 0, y: 0, z: 0 };
    e.leaderLength = 0;
  }
  ocs(t, e);
  const ov = parseDimOverrides(c.base.xdata);
  if (ov) e.overrides = ov;
  return e;
}

function leader(c: Common): LeaderEntity {
  const t = c.tags;
  // 정점은 평탄 좌표로(src/core/flat3.ts)
  const verts: number[] = [];
  for (let i = 0; i < t.length; i++)
    if (t.codes[i] === 10) {
      const p = t.pointAt(i);
      verts.push(p.x, p.y, p.z);
    }
  const e = {
    ...c.base,
    type: 'LEADER',
    dimStyle: name(t.str(3, 'Standard')),
    verts: f64Of(verts),
    arrowHead: t.int(71, 1) === 1,
    pathType: t.int(72),
    creation: t.int(73, 3),
    hooklineDirection: t.int(74),
    hookline: t.int(75) === 1,
    textHeight: t.num(40),
    textWidth: t.num(41),
  } as LeaderEntity;
  if (t.has(340)) e.annotation = handle(t.str(340));
  // 흔한 값(법선 Z축·가로 방향 X축·오프셋 원점)은 얼린 점을 함께 쓴다(735차 — DWG 리더와 같게)
  if (t.has(210)) e.normal = shareZAxis(t.point(210));
  if (t.has(211)) e.horizontalDirection = shareXDirection(t.point(211));
  if (t.has(212)) e.blockOffset = shareOrigin(t.point(212));
  if (t.has(213)) e.annotationOffset = shareOrigin(t.point(213));
  const ov = parseDimOverrides(c.base.xdata);
  if (ov) e.overrides = ov;
  return e;
}

function mleader(c: Common): MLeaderEntity {
  const t = c.tags;
  const v3 = (i: number) => t.pointAt(i);
  const e = {
    ...c.base,
    type: 'MULTILEADER',
    leaderLineType: 1,
    leaderLineColor: { aci: 0 },
    leaderLineWeight: -2,
    landing: true,
    dogleg: true,
    doglegLength: 8,
    arrowSize: 4,
    contentType: 2,
    textColor: { aci: 0 },
    textFrame: false,
    blockColor: { aci: 0 },
    blockScale: { x: 1, y: 1, z: 1 },
    blockRotation: 0,
    blockConnection: 0,
    scale: 1,
    context: {
      scale: 1,
      contentBase: { x: 0, y: 0, z: 0 },
      textHeight: 4,
      arrowSize: 4,
      landingGap: 2,
      leaders: [],
      basePoint: { x: 0, y: 0, z: 0 },
      baseDirection: { x: 1, y: 0, z: 0 },
      baseVertical: { x: 0, y: 1, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
    },
  } as MLeaderEntity;
  const ctx = e.context;
  type State = 'main' | 'context' | 'leader' | 'line';
  let state: State = 'main';
  let content: 'none' | 'text' | 'block' = 'none';
  let ld: MLeaderLeader | null = null;
  let ln: MLeaderLine | null = null;
  let breakStart: Vec3 | null = null;
  const attrs: NonNullable<MLeaderEntity['blockAttributes']> = [];
  let curAttr: (typeof attrs)[number] | null = null;
  for (let i = 0; i < t.length; i++) {
    const code = t.codes[i]!;
    // 점의 Y·Z(20~39)는 pointAt이 함께 읽는다.
    if ((code >= 20 && code <= 39) || (code >= 120 && code <= 139)) continue;
    const v = t.values[i];
    const s = typeof v === 'string' ? v.trim() : '';
    if (code === 300 && s === 'CONTEXT_DATA{') {
      state = 'context';
      continue;
    }
    if (state === 'context') {
      if (code === 301) {
        state = 'main';
        continue;
      }
      if (code === 302 && s === 'LEADER{') {
        ld = { doglegLength: 0, hasLastPoint: false, hasDogleg: false, lines: [], index: 0, attachmentDirection: 0 };
        ctx.leaders.push(ld);
        state = 'leader';
        content = 'none';
        continue;
      }
      if (content === 'text' && ctx.text) {
        const x = ctx.text;
        switch (code) {
          case 304:
            x.text = str(v);
            continue;
          case 11:
            x.normal = v3(i);
            continue;
          case 340:
            x.styleHandle = handle(v);
            continue;
          case 12:
            x.location = v3(i);
            continue;
          case 13:
            x.direction = v3(i);
            continue;
          case 42:
            x.rotation = num(v);
            continue;
          case 43:
            x.width = num(v);
            continue;
          case 44:
            x.height = num(v);
            continue;
          case 45:
            x.lineSpacingFactor = num(v) || 1;
            continue;
          case 170:
            x.lineSpacingStyle = int(v);
            continue;
          case 90:
            x.color = rawColorToCad(int(v));
            continue;
          case 171:
            x.attachment = int(v);
            continue;
          case 172:
            x.flowDirection = int(v);
            continue;
          case 91:
            x.backgroundColor = rawColorToCad(int(v));
            continue;
          case 141:
            x.backgroundScale = num(v);
            continue;
          case 292:
            x.backgroundFill = int(v) === 1;
            continue;
          case 92:
          case 291:
          case 173:
          case 293:
          case 142:
          case 143:
          case 294:
          case 295:
            (x.props ??= {})[code] = num(v);
            continue;
          case 144:
            continue;
          default:
            content = 'none';
        }
      } else if (content === 'block' && ctx.block) {
        const b = ctx.block;
        switch (code) {
          case 341:
            b.blockHandle = handle(v);
            continue;
          case 14:
            b.normal = v3(i);
            continue;
          case 15:
            b.location = v3(i);
            continue;
          case 16:
            b.scale = v3(i);
            continue;
          case 46:
            b.rotation = num(v);
            continue;
          case 93:
            b.color = rawColorToCad(int(v));
            continue;
          case 47:
            (b.matrix ??= []).push(num(v));
            continue;
          default:
            content = 'none';
        }
      }
      switch (code) {
        case 40:
          ctx.scale = num(v) || 1;
          break;
        case 10:
          ctx.contentBase = v3(i);
          break;
        case 41:
          ctx.textHeight = num(v);
          break;
        case 140:
          ctx.arrowSize = num(v);
          break;
        case 145:
          ctx.landingGap = num(v);
          break;
        case 110:
          ctx.basePoint = v3(i);
          break;
        case 111:
          ctx.baseDirection = v3(i);
          break;
        case 112:
          ctx.baseVertical = v3(i);
          break;
        case 174:
        case 175:
        case 176:
        case 177:
        case 297:
        case 272:
        case 273:
          (ctx.props ??= {})[code] = num(v);
          break;
        case 290:
          if (int(v) === 1) {
            content = 'text';
            ctx.text = {
              text: '',
              location: { x: 0, y: 0, z: 0 },
              direction: { x: 1, y: 0, z: 0 },
              normal: { x: 0, y: 0, z: 1 },
              rotation: 0,
              width: 0,
              height: 0,
              lineSpacingFactor: 1,
              lineSpacingStyle: 1,
              color: { aci: 0 },
              attachment: 1,
              flowDirection: 1,
              backgroundFill: false,
              backgroundScale: 1.5,
            };
          }
          break;
        case 296:
          if (int(v) === 1) {
            content = 'block';
            ctx.block = {
              location: { x: 0, y: 0, z: 0 },
              normal: { x: 0, y: 0, z: 1 },
              scale: { x: 1, y: 1, z: 1 },
              rotation: 0,
              color: { aci: 0 },
            };
          }
          break;
      }
      continue;
    }
    if (state === 'leader' && ld) {
      if (code === 303) {
        state = 'context';
        ld = null;
        continue;
      }
      if (code === 304 && s === 'LEADER_LINE{') {
        ln = { vertices: [], index: 0 };
        ld.lines.push(ln);
        state = 'line';
        breakStart = null;
        continue;
      }
      switch (code) {
        case 290:
          ld.hasLastPoint = int(v) === 1;
          break;
        case 291:
          ld.hasDogleg = int(v) === 1;
          break;
        case 10:
          ld.lastLeaderPoint = v3(i);
          break;
        case 11:
          ld.doglegVector = v3(i);
          break;
        case 40:
          ld.doglegLength = num(v);
          break;
        case 90:
          ld.index = int(v);
          break;
        case 271:
          ld.attachmentDirection = int(v);
          break;
      }
      continue;
    }
    if (state === 'line' && ln) {
      if (code === 305) {
        state = 'leader';
        ln = null;
        continue;
      }
      switch (code) {
        case 10:
          ln.vertices.push(v3(i));
          break;
        case 11:
          breakStart = v3(i);
          break;
        case 12:
          if (breakStart) (ln.breaks ??= []).push({ start: breakStart, end: v3(i) });
          breakStart = null;
          break;
        case 91:
          ln.index = int(v);
          break;
        case 92:
          ln.color = rawColorToCad(int(v));
          break;
      }
      continue;
    }
    // 객체 본문
    switch (code) {
      case 340:
        e.styleHandle = handle(v);
        break;
      case 170:
        e.leaderLineType = int(v);
        break;
      case 91:
        e.leaderLineColor = rawColorToCad(int(v));
        break;
      case 341:
        e.leaderLineTypeHandle = handle(v);
        break;
      case 171:
        e.leaderLineWeight = int(v);
        break;
      case 290:
        e.landing = int(v) === 1;
        break;
      case 291:
        e.dogleg = int(v) === 1;
        break;
      case 41:
        e.doglegLength = num(v);
        break;
      case 342:
        e.arrowHeadHandle = handle(v);
        break;
      case 42:
        e.arrowSize = num(v);
        break;
      case 172:
        e.contentType = int(v);
        break;
      case 343:
        e.textStyleHandle = handle(v);
        break;
      case 92:
        e.textColor = rawColorToCad(int(v));
        break;
      case 292:
        e.textFrame = int(v) === 1;
        break;
      case 344:
        e.blockHandle = handle(v);
        break;
      case 93:
        e.blockColor = rawColorToCad(int(v));
        break;
      case 10:
        e.blockScale = v3(i);
        break;
      case 43:
        e.blockRotation = num(v);
        break;
      case 176:
        e.blockConnection = int(v);
        break;
      case 45:
        e.scale = num(v) || 1;
        break;
      case 330:
        curAttr = { attdefHandle: handle(v), index: 0, width: 0, text: '' };
        attrs.push(curAttr);
        break;
      case 177:
        if (curAttr) curAttr.index = int(v);
        break;
      case 44:
        if (curAttr) curAttr.width = num(v);
        break;
      case 302:
        if (curAttr) curAttr.text = str(v);
        break;
      case 270:
      case 90:
      case 173:
      case 95:
      case 174:
      case 175:
      case 293:
      case 294:
      case 178:
      case 179:
      case 271:
      case 272:
      case 273:
      case 295:
        (e.props ??= {})[code] = num(v);
        break;
    }
  }
  if (attrs.length) e.blockAttributes = attrs;
  return e;
}

/** HATCH·MPOLYGON 경계와 무늬 */
function hatch(c: Common, type: 'HATCH' | 'MPOLYGON', version: string): HatchEntity {
  // R2010부터 스플라인 경계에 맞춤점(97)이 붙는다. 그 전의 97은 경로의 원본 경계 수다.
  const splineFit = version >= 'AC1024';
  const t = c.tags;
  const codes = t.codes;
  const values = t.values;
  const n = codes.length;
  const e = {
    ...c.base,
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
  } as HatchEntity;
  let i = 0;
  const at = (k: number) => values[k];
  const p2At = (k: number): Vec2 => ({ x: num(values[k]), y: codes[k + 1] === codes[k]! + 10 ? num(values[k + 1]) : 0 });
  // 경로 이전 머리 태그
  for (; i < n; i++) {
    const code = codes[i]!;
    if (code === 91) break;
    switch (code) {
      case 10:
        e.elevation = t.pointAt(i).z;
        break;
      case 2:
        e.patternName = str(at(i)).trim();
        break;
      case 70:
        // MPOLYGON의 70은 판이다(DXF 참조서 HATCH 그룹 코드 "for MPolygon, the version of MPolygon" — 쓰기는 1). 채우기는 71
        if (type === 'HATCH') e.solid = int(at(i)) === 1;
        break;
      case 71:
        // MPOLYGON의 71은 채우기 플래그다(참조서 "for MPolygon, solid-fill flag") — MPOLYGON에는 연관 플래그가 없다
        if (type === 'MPOLYGON') e.solid = int(at(i)) === 1;
        else e.associative = int(at(i)) === 1;
        break;
      case 63:
        if (type === 'MPOLYGON') e.fillColor = { aci: int(at(i)) };
        break;
      case 210: {
        const x = t.pointAt(i);
        if (Math.abs(x.x) > 1e-12 || Math.abs(x.y) > 1e-12 || Math.abs(x.z - 1) > 1e-12) e.extrusion = x;
        break;
      }
    }
  }
  if (i < n && codes[i] === 91) {
    const count = int(at(i));
    i++;
    for (let p = 0; p < count && i < n; p++) {
      while (i < n && codes[i] !== 92) i++;
      if (i >= n) break;
      const flags = int(at(i));
      i++;
      const path: HatchPath = { flags };
      if (flags & 2) {
        let hasBulge = false;
        let closed = true;
        let nv = 0;
        for (; i < n && codes[i] !== 10; i++) {
          if (codes[i] === 72) hasBulge = int(at(i)) === 1;
          else if (codes[i] === 73) closed = int(at(i)) === 1;
          else if (codes[i] === 93) nv = int(at(i));
          else break;
        }
        // 정점 평탄 좌표 [x, y, 볼록, …]
        const vs: number[] = [];
        for (let k = 0; k < nv && i < n; k++) {
          if (codes[i] !== 10) break;
          const q = p2At(i);
          i += codes[i + 1] === 20 ? 2 : 1;
          let bulge = 0;
          if (hasBulge && codes[i] === 42) {
            bulge = num(at(i));
            i++;
          }
          vs.push(q.x, q.y, bulge);
        }
        path.polyline = { closed, verts: f64Of(vs) };
      } else {
        let ne = 0;
        if (codes[i] === 93) {
          ne = int(at(i));
          i++;
        }
        // 모서리는 객체 없이 수 배열 기록으로(src/core/hatchedges.ts)
        const edges: number[] = [];
        for (let k = 0; k < ne && i < n; k++) {
          if (codes[i] !== 72) break;
          const et = int(at(i));
          i++;
          if (et === 1) {
            const s = codes[i] === 10 ? p2At(i) : { x: 0, y: 0 };
            i += 2;
            const en = codes[i] === 11 ? p2At(i) : { x: 0, y: 0 };
            i += 2;
            edges.push(EDGE_LINE, s.x, s.y, en.x, en.y);
          } else if (et === 2) {
            let center = { x: 0, y: 0 };
            let radius = 0;
            let sa = 0;
            let ea = 360;
            let ccw = true;
            for (; i < n; i++) {
              const cc = codes[i]!;
              if (cc === 10) {
                center = p2At(i);
                i++;
              } else if (cc === 40) radius = num(at(i));
              else if (cc === 50) sa = num(at(i));
              else if (cc === 51) ea = num(at(i));
              else if (cc === 73) {
                ccw = int(at(i)) === 1;
                i++;
                break;
              } else break;
            }
            const [s0, e0] = ccw ? [sa, ea] : [360 - ea, 360 - sa];
            edges.push(EDGE_ARC, center.x, center.y, radius, s0 * DEG, e0 * DEG, ccw ? 1 : 0);
          } else if (et === 3) {
            let center = { x: 0, y: 0 };
            let major = { x: 1, y: 0 };
            let ratio = 1;
            let sa = 0;
            let ea = 360;
            let ccw = true;
            for (; i < n; i++) {
              const cc = codes[i]!;
              if (cc === 10) {
                center = p2At(i);
                i++;
              } else if (cc === 11) {
                major = p2At(i);
                i++;
              } else if (cc === 40) ratio = num(at(i));
              else if (cc === 50) sa = num(at(i));
              else if (cc === 51) ea = num(at(i));
              else if (cc === 73) {
                ccw = int(at(i)) === 1;
                i++;
                break;
              } else break;
            }
            const [s0, e0] = ccw ? [sa, ea] : [360 - ea, 360 - sa];
            edges.push(EDGE_ELLIPSE, center.x, center.y, major.x, major.y, ratio, s0 * DEG, e0 * DEG, ccw ? 1 : 0);
          } else if (et === 4) {
            const sp = {
              type: 'spline' as const,
              degree: 3,
              rational: false,
              periodic: false,
              knots: [] as number[],
              controlPoints: [] as Vec2[],
              weights: [] as number[],
              fitPoints: [] as Vec2[],
            } as Extract<HatchEdge, { type: 'spline' }>;
            let nk = 0;
            let nc = 0;
            let nf = 0;
            let fitSeen = false;
            for (; i < n; i++) {
              const cc = codes[i]!;
              if (cc === 94) sp.degree = int(at(i));
              else if (cc === 73) sp.rational = int(at(i)) === 1;
              else if (cc === 74) sp.periodic = int(at(i)) === 1;
              else if (cc === 95) nk = int(at(i));
              else if (cc === 96) nc = int(at(i));
              else if (cc === 40 && sp.knots.length < nk) sp.knots.push(num(at(i)));
              else if (cc === 10 && sp.controlPoints.length < nc) {
                sp.controlPoints.push(p2At(i));
                i++;
              } else if (cc === 42) sp.weights!.push(num(at(i)));
              else if (cc === 97 && splineFit && !fitSeen) {
                nf = int(at(i));
                fitSeen = true;
              }
              else if (cc === 11 && sp.fitPoints!.length < nf) {
                sp.fitPoints!.push(p2At(i));
                i++;
              } else if (cc === 12) {
                sp.startTangent = p2At(i);
                i++;
              } else if (cc === 13) {
                sp.endTangent = p2At(i);
                i++;
              } else break;
            }
            if (!sp.weights!.length) delete sp.weights;
            if (!sp.fitPoints!.length) delete sp.fitPoints;
            packEdge(sp, edges);
          } else {
            break;
          }
        }
        path.edgeData = edges.slice();
      }
      // 연관 경계 객체
      if (codes[i] === 97) {
        const ns = int(at(i));
        i++;
        const src: string[] = [];
        for (let k = 0; k < ns && i < n && codes[i] === 330; k++, i++) src.push(handle(at(i)));
        if (src.length) path.sources = src;
      }
      e.paths.push(path);
    }
  }
  // 무늬·씨앗점·그라데이션
  let lineCur: HatchPatternLine | null = null;
  let gradient: HatchGradient | undefined;
  let gradColorIdx = 0;
  /** 지금 색의 63(색 번호) — 421에서 쓴다 */
  let gradAci: number | undefined;
  let seedCount = 0;
  for (; i < n; i++) {
    const code = codes[i]!;
    const v = at(i);
    switch (code) {
      case 75:
        e.hatchStyle = int(v);
        break;
      case 76:
        e.patternType = int(v);
        break;
      case 52:
        e.patternAngle = num(v) * DEG;
        break;
      case 41:
        e.patternScale = num(v) || 1;
        break;
      case 77:
        e.patternDouble = int(v) === 1;
        break;
      case 53:
        lineCur = { angle: num(v) * DEG, base: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, dashes: [] };
        e.patternLines.push(lineCur);
        break;
      case 43:
        if (lineCur) lineCur.base.x = num(v);
        break;
      case 44:
        if (lineCur) lineCur.base.y = num(v);
        break;
      case 45:
        if (lineCur) lineCur.offset.x = num(v);
        break;
      case 46:
        if (lineCur) lineCur.offset.y = num(v);
        break;
      case 49:
        if (lineCur) lineCur.dashes.push(num(v));
        break;
      case 47:
        e.pixelSize = num(v);
        break;
      case 98:
        seedCount = int(v);
        break;
      case 10:
        if (e.seedPoints.length < seedCount) {
          e.seedPoints.push(p2At(i));
          i++;
        }
        break;
      case 450:
        gradient = {
          enabled: int(v) === 1,
          name: '',
          color1: { aci: 5 },
          color2: { aci: 7 },
          singleColor: false,
          tint: 0,
          angle: 0,
          shift: 0,
        };
        break;
      case 452:
        if (gradient) gradient.singleColor = int(v) === 1;
        break;
      case 460:
        if (gradient) gradient.angle = num(v);
        break;
      case 461:
        if (gradient) gradient.shift = num(v);
        break;
      case 462:
        if (gradient) gradient.tint = num(v);
        break;
      case 470:
        if (gradient) gradient.name = str(v).trim();
        break;
      case 63:
        if (gradient) {
          gradAci = int(v);
          const col = { aci: gradAci };
          if (gradColorIdx === 0) gradient.color1 = col;
          else gradient.color2 = col;
        }
        break;
      case 421:
        if (gradient) {
          // 720차: 421(RGB)은 늘 있고 63(색 번호)은 덧붙는다(ezdxf gradient.py) — 63이 있고 421이 그 색 번호의 RGB면 색 번호로 고른 색이다
          // (DWG는 색(CMC)이 색 번호·트루컬러를 가른다). 전에는 색 번호 색이 그 RGB의 트루컬러로 돌아왔다. 63이 없으면 가장 가까운 색 번호(앱의 트루컬러 꼴)
          const rgb = int(v) & 0xffffff;
          const idx = gradAci !== undefined && gradAci > 0 && gradAci < 256 ? gradAci : undefined;
          const col: CadColor = idx !== undefined && ACI_RGB[idx] === rgb ? { aci: idx } : { aci: idx ?? nearestAci(rgb), rgb };
          if (gradColorIdx === 0) gradient.color1 = col;
          else gradient.color2 = col;
          gradAci = undefined;
          gradColorIdx++;
        }
        break;
    }
  }
  if (gradient && gradient.enabled) e.gradient = gradient;
  if (!e.patternName && e.solid) e.patternName = 'SOLID';
  // 단색 해치의 무늬 선·씨앗점 없는 해치는 함께 쓰는 얼린 빈 배열(735차)
  e.patternLines = shareEmpty(e.patternLines);
  e.seedPoints = shareEmpty(e.seedPoints);
  // 대시 없는(실선) 무늬 선의 대시도(736차 — ANSI31 해치마다 하나)
  for (const l of e.patternLines) l.dashes = shareEmpty(l.dashes);
  return e;
}

function face(c: Common, type: FaceEntity['type']): FaceEntity {
  const t = c.tags;
  const p0 = t.point(10);
  const p1 = t.point(11);
  const p2v = t.point(12);
  const p3v = t.hasPoint(13) ? t.point(13) : { ...p2v };
  const e = { ...c.base, type, points: [p0, p1, p2v, p3v], invisibleEdges: type === '3DFACE' ? t.int(70) : 0 } as FaceEntity;
  ocs(t, e);
  return e;
}

function image(c: Common, type: 'IMAGE' | 'WIPEOUT'): ImageEntity {
  const t = c.tags;
  const clip: Vec2[] = [];
  for (let i = 0; i < t.length; i++) if (t.codes[i] === 14) clip.push(t.point2At(i));
  const e = {
    ...c.base,
    type,
    insert: t.point(10),
    uVector: t.point(11, { x: 1, y: 0, z: 0 }),
    vVector: t.point(12, { x: 0, y: 1, z: 0 }),
    imageSize: p2(t.point(13, { x: 1, y: 1, z: 0 })),
    displayFlags: t.int(70, 7),
    clipping: t.int(280) === 1,
    brightness: t.int(281, 50),
    contrast: t.int(282, 50),
    fade: t.int(283, 0),
    clipBoundaryType: t.int(71, 1),
    clipBoundary: clip,
  } as ImageEntity;
  if (t.has(340)) {
    const d = handle(t.str(340));
    if (d && d !== '0') e.imageDef = d;
  }
  if (t.has(360)) {
    const r = handle(t.str(360));
    if (r && r !== '0') e.imageDefReactor = r;
  }
  if (t.int(290) === 1) e.clipInverted = true;
  return e;
}

function viewport(c: Common): ViewportEntity {
  const t = c.tags;
  const frozen: string[] = [];
  for (let i = 0; i < t.length; i++) if (t.codes[i] === 331 || t.codes[i] === 341) frozen.push(handle(t.values[i]));
  const e = {
    ...c.base,
    type: 'VIEWPORT',
    center: t.point(10),
    width: t.num(40),
    height: t.num(41),
    status: t.int(68),
    id: t.int(69),
    viewCenter: p2(t.point(12)),
    snapBase: p2(t.point(13)),
    snapSpacing: p2(t.point(14)),
    gridSpacing: p2(t.point(15)),
    viewDirection: t.point(16, Z()),
    viewTarget: t.point(17),
    lensLength: t.num(42, 50),
    frontClip: t.num(43),
    backClip: t.num(44),
    viewHeight: t.num(45),
    snapAngle: t.num(50) * DEG,
    twistAngle: t.num(51) * DEG,
    circleSides: t.int(72, 1000),
    flags: t.int(90),
    frozenLayers: frozen,
    renderMode: t.int(281),
    ucsPerViewport: t.int(71) === 1,
  } as ViewportEntity;
  if (t.has(340)) e.clipBoundary = handle(t.str(340));
  if (t.has(1)) e.styleSheet = t.str(1);
  if (t.has(110)) {
    e.ucsOrigin = t.point(110);
    e.ucsXAxis = t.point(111);
    e.ucsYAxis = t.point(112);
  }
  // 음영 플롯 방식 170(228차): 1~3만 둔다(0·범위 밖은 쓰기가 0으로 써서 칸이 없어도 같다)
  const shade = viewportShadePlotOf(t.int(170));
  if (shade) e.shadePlotMode = shade;
  const lighting = readLighting(t);
  if (lighting) e.lighting = lighting;
  const major = t.has(61) ? gridMajorRead(t.int(61)) : undefined;
  if (major) e.gridMajor = major;
  const ortho = ucsOrthoRead(t.int(79));
  if (ortho) e.ucsOrtho = ortho;
  const elevation = ucsElevationOf(t.num(146));
  if (elevation) e.ucsElevation = elevation;
  // R12는 보기 정보(12·45 등)를 쓰지 않고 ACAD 확장 자료 "MVIEW"에 둔다. 동결 도면층은 이름이다
  if (!t.has(12) && !t.has(45)) applyMviewXData(e, (v) => v);
  return e;
}

function mline(c: Common): MLineEntity {
  const t = c.tags;
  const codes = t.codes;
  const e = {
    ...c.base,
    type: 'MLINE',
    styleName: name(t.str(2, 'Standard')),
    scale: t.num(40, 1),
    justification: t.int(70),
    flags: t.int(71),
    startPoint: t.point(10),
    normal: t.point(210, Z()),
    vertices: [],
    elementCount: t.int(73),
  } as MLineEntity;
  if (t.has(340)) e.styleHandle = handle(t.str(340));
  let cur: MLineVertex | null = null;
  let elem: { params: number[]; fillParams: number[] } | null = null;
  let mode: 'p' | 'f' | null = null;
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i]!;
    if (code === 11) {
      cur = { position: t.pointAt(i), direction: { x: 1, y: 0, z: 0 }, miter: { x: 0, y: 1, z: 0 }, elements: [] };
      e.vertices.push(cur);
    } else if (!cur) continue;
    else if (code === 12) cur.direction = t.pointAt(i);
    else if (code === 13) cur.miter = t.pointAt(i);
    else if (code === 74) {
      elem = { params: [], fillParams: [] };
      cur.elements.push(elem);
      mode = 'p';
    } else if (code === 41 && elem && mode === 'p') elem.params.push(num(t.values[i]));
    else if (code === 75) mode = 'f';
    else if (code === 42 && elem && mode === 'f') elem.fillParams.push(num(t.values[i]));
  }
  return e;
}

function tolerance(c: Common): ToleranceEntity {
  const t = c.tags;
  // 694차: 공차의 DSTYLE 재지정도 치수·지시선처럼 푼다(AutoCAD DXF 참조 「Dimension Style Overrides」 — 치수·지시선·공차)
  const ov = parseDimOverrides(c.base.xdata);
  return {
    ...c.base,
    type: 'TOLERANCE',
    dimStyle: name(t.str(3, 'Standard')),
    insert: t.point(10),
    text: t.str(1),
    direction: t.point(11, { x: 1, y: 0, z: 0 }),
    ...(t.has(210) ? { extrusion: t.point(210) } : {}),
    ...(ov ? { overrides: ov } : {}),
  } as ToleranceEntity;
}

function shape(c: Common): ShapeEntity {
  const t = c.tags;
  const e = {
    ...c.base,
    type: 'SHAPE',
    insert: t.point(10),
    size: t.num(40, 1),
    name: name(t.str(2)),
    rotation: t.num(50) * DEG,
    widthFactor: t.num(41, 1) || 1,
    oblique: t.num(51) * DEG,
  } as ShapeEntity;
  // 쉐이프 파일을 찾지 못한 AutoCAD는 이름(2) 대신 쉐이프 번호를 70에 쓴다
  if (t.has(70) && t.int(70) > 0) e.shapeNumber = t.int(70);
  ocs(t, e);
  return e;
}

function table(c: Common, version: string): TableEntity {
  const t = c.tags;
  // 축척·회전은 AcDbBlockReference 부분에만 있다(AcDbTable의 40번대는 셀 여백 등).
  const br = t.subs.includes('AcDbBlockReference') ? 'AcDbBlockReference' : undefined;
  const rowHeights = t.all(141).map(num);
  const columnWidths = t.all(142).map(num);
  const e = {
    ...c.base,
    type: 'ACAD_TABLE',
    block: name(t.str(2)),
    insert: t.point(10),
    direction: t.point(11, { x: 1, y: 0, z: 0 }),
    scale: { x: t.num(41, 1, br), y: t.num(42, 1, br), z: t.num(43, 1, br) },
    rotation: t.num(50, 0, br) * DEG,
    rows: t.int(91),
    columns: t.int(92),
    rowHeights,
    columnWidths,
  } as TableEntity;
  if (t.has(342)) e.tableStyle = handle(t.str(342));
  // 셀: 171(셀 종류)마다 하나. R2007+는 302에 문자 전체, 그 전은 2·3 조각 + 1.
  // 344는 셀 글을 만드는 FIELD 객체(750차)
  const cells: { text: string; field?: string }[] = [];
  let parts: string[] | null = null;
  let full: string | undefined;
  let field = '';
  const flush = () => {
    if (parts) cells.push({ text: full ?? parts.join(''), ...(field && field !== '0' ? { field } : {}) });
  };
  for (let i = 0; i < t.codes.length; i++) {
    if (t.subs[i] !== 'AcDbTable') continue;
    const code = t.codes[i]!;
    if (code === 171) {
      flush();
      parts = [];
      full = undefined;
      field = '';
    } else if (parts) {
      if (code === 344) field = handle(str(t.values[i]));
      else if (code === 302 && full === undefined) full = str(t.values[i]);
      else if (code >= 1 && code <= 3) parts.push(str(t.values[i]));
    }
  }
  flush();
  if (cells.length) e.cells = cells;
  ocs(t, e);
  if (c.raw) {
    e.raw = c.raw;
    e.rawVersion = version;
  }
  return e;
}

function mesh(c: Common): MeshEntity {
  const t = c.tags;
  const codes = t.codes;
  // 정점·면·모서리는 수 배열로(src/core/meshdata.ts)
  const verts: number[] = [];
  const faceData: number[] = [];
  const edgePairs: number[] = [];
  let i = 0;
  const n = codes.length;
  let subdivision = 0;
  // 세분 단계는 첫 91이다. DXF 참조서 MESH는 모서리 주름 값(140) 뒤 재지정 묶음에서 91을 "Sub-entity marker"로 다시 쓴다
  // (전에는 마지막 91을 읽어 하위 객체를 재지정한 MESH의 세분 단계가 표지 값이 됐고 저장하면 그 값을 썼다 — 156차). DWG 리더도 세분 단계를 본문 맨 앞에서 읽는다
  let level = false;
  for (; i < n; i++) {
    const code = codes[i]!;
    if (code === 91) {
      if (!level) subdivision = int(t.values[i]);
      level = true;
    } else if (code === 92) {
      const nv = int(t.values[i]);
      i++;
      for (let k = 0; k < nv && i < n; k++) {
        if (codes[i] !== 10) break;
        const p = t.pointAt(i);
        verts.push(p.x, p.y, p.z);
        i += 3;
      }
      i--;
    } else if (code === 93) {
      const size = int(t.values[i]);
      const list: number[] = [];
      i++;
      for (let k = 0; k < size && i < n && codes[i] === 90; k++, i++) list.push(int(t.values[i]));
      i--;
      for (let k = 0; k < list.length; ) {
        const cnt = list[k]!;
        const f = list.slice(k + 1, k + 1 + cnt);
        faceData.push(f.length, ...f);
        k += cnt + 1;
      }
    } else if (code === 94) {
      const ne = int(t.values[i]);
      i++;
      for (let k = 0; k < ne && i + 1 < n && codes[i] === 90; k++, i += 2) edgePairs.push(int(t.values[i]), int(t.values[i + 1]));
      i--;
    }
  }
  return { ...c.base, type: 'MESH', verts: f64Of(verts), faceData: faceData.slice(), edgePairs: edgePairs.slice(), subdivision } as MeshEntity;
}

function underlay(c: Common, type: UnderlayEntity['type']): UnderlayEntity {
  const t = c.tags;
  const clip: Vec2[] = [];
  for (let i = 0; i < t.length; i++) if (t.codes[i] === 11) clip.push(t.point2At(i));
  const e = {
    ...c.base,
    type,
    insert: t.point(10),
    scale: { x: t.num(41, 1), y: t.num(42, 1), z: t.num(43, 1) },
    rotation: t.num(50) * DEG,
    flags: t.int(280, 2),
    contrast: t.int(281, 100),
    fade: t.int(282, 0),
    clipBoundary: clip,
  } as UnderlayEntity;
  if (t.has(340)) e.definition = handle(t.str(340));
  ocs(t, e);
  return e;
}

function ole(c: Common, type: 'OLE2FRAME' | 'OLEFRAME', version: string): Ole2FrameEntity {
  const t = c.tags;
  const e = { ...c.base, type, upperLeft: t.point(10), lowerRight: t.point(11) } as Ole2FrameEntity;
  // OLE 자료(310 묶음)를 포함한 원본 태그: 같은 DXF 계열로 다시 쓸 때 그대로 쓴다
  if (c.raw) {
    e.raw = c.raw;
    e.rawVersion = version;
  }
  return e;
}

function proxy(c: Common): UnknownEntity {
  const t = c.tags;
  // AcDbProxyEntity: 92 그림 크기 뒤의 310 묶음이 프록시 그림이다.
  let gfx: string[] | null = null;
  for (let i = 0; i < t.length; i++) {
    const code = t.codes[i]!;
    if (code === 92 || code === 160) gfx = [];
    else if (code === 93) break;
    else if (code === 310 && gfx) gfx.push(str(t.values[i]));
  }
  const e = { ...c.base, type: 'UNKNOWN', originalType: 'ACAD_PROXY_ENTITY' } as UnknownEntity;
  if (gfx && gfx.length) e.graphics = hexToBytes(gfx.join(''));
  else if (c.graphics) e.graphics = c.graphics;
  if (c.raw) e.raw = c.raw;
  return e;
}

const ACIS_TYPES = new Set([
  'REGION',
  '3DSOLID',
  'BODY',
  'SURFACE',
  'PLANESURFACE',
  'EXTRUDEDSURFACE',
  'LOFTEDSURFACE',
  'REVOLVEDSURFACE',
  'SWEPTSURFACE',
  'NURBSURFACE',
]);

/** 레코드 하나를 객체로. POLYLINE의 정점·INSERT의 속성은 호출한 쪽이 붙인다. */
/** 원본 태그를 남길 객체 종류(모르는 종류도 남긴다) */
const RAW_TYPES = new Set(['ACAD_TABLE', 'ACAD_PROXY_ENTITY', 'OLE2FRAME', 'OLEFRAME']);
const MODELED_TYPES = new Set([
  'LINE', '3DLINE', 'POINT', 'CIRCLE', 'ARC', 'ELLIPSE', 'LWPOLYLINE', 'POLYLINE', 'SPLINE', 'HELIX', 'XLINE', 'RAY', 'TEXT', 'ATTRIB',
  'ATTDEF', 'MTEXT', 'INSERT', 'DIMENSION', 'ARC_DIMENSION', 'LARGE_RADIAL_DIMENSION', 'LEADER', 'MULTILEADER', 'MLEADER',
  'HATCH', 'MPOLYGON', 'SOLID', 'TRACE', '3DFACE', 'IMAGE', 'WIPEOUT', 'VIEWPORT', 'MLINE', 'TOLERANCE', 'SHAPE', 'MESH',
  'PDFUNDERLAY', 'DWFUNDERLAY', 'DGNUNDERLAY', 'OLE2FRAME', 'OLEFRAME', 'VERTEX', 'SEQEND',
]);

export function parseEntity(rec: DxfRecord, ctx: EntityContext): Entity | null {
  // 727차: 그 판보다 새 종류(R13 뒤 옛 판 DXF — AutoCAD가 프록시 그림과 함께 그대로 쓴다)는 원본 태그와 그림을 남긴다(같은 판 DXF로 고치지 않고 쓸 때 그대로 — io/dxf/rawkeep.ts)
  const since = NEWER_KINDS[rec.type];
  const ver = since ? Number(ctx.version.slice(2)) : 0;
  const old = since !== undefined && ver > 1009 && ver < since;
  const keepRaw = old || RAW_TYPES.has(rec.type) || ACIS_TYPES.has(rec.type) || !MODELED_TYPES.has(rec.type);
  const c = splitCommon(rec, keepRaw);
  const e = entityOf(rec, ctx, c);
  if (old && e && c.raw) {
    e.dxfRaw = { version: ctx.version, type: rec.type, tags: c.raw, fingerprint: '' };
    if (c.graphics) e.dxfRaw.graphics = c.graphics;
    (ctx.rawKept ??= []).push(e);
  }
  return e;
}

function entityOf(rec: DxfRecord, ctx: EntityContext, c: Common): Entity | null {
  if (c.badCoord) {
    const bad = (ctx.badCoords ??= new Map());
    bad.set(rec.type, (bad.get(rec.type) ?? 0) + 1);
  }
  if (c.badSize) {
    const bad = (ctx.badSizes ??= new Map());
    bad.set(rec.type, (bad.get(rec.type) ?? 0) + 1);
  }
  if (c.badInt) {
    const bad = (ctx.badInts ??= new Map());
    bad.set(rec.type, (bad.get(rec.type) ?? 0) + 1);
  }
  if (rec.type === 'ARCALIGNEDTEXT') {
    const a = parseArcAlignedText(c.base, c.tags, c.raw, c.graphics, ctx.version);
    if (a) return a;
  }
  switch (rec.type) {
    case 'LINE':
    // R11 이전 AutoCAD가 쓴 DXF의 3D 선(R2.6~R10 — 칸이 LINE과 같다, 83차)
    case '3DLINE':
      return line(c);
    case 'POINT':
      return point(c);
    case 'CIRCLE':
      return circle(c);
    case 'ARC':
      return arc(c);
    case 'ELLIPSE':
      return ellipse(c);
    case 'LWPOLYLINE':
      return lwpolyline(c);
    case 'POLYLINE':
      return polylineHead(c);
    case 'SPLINE':
    case 'HELIX':
      return spline(c);
    case 'XLINE':
    case 'RAY':
      return xline(c, rec.type);
    case 'TEXT':
      return textCommon(c, 'TEXT');
    case 'ATTRIB':
    case 'ATTDEF':
      return attrib(c, rec.type);
    case 'MTEXT': {
      const m = mtextFrom(c);
      // R2000 이하: 배경 칸이 없어 AutoCAD는 배경을 여러 줄 문자 저장 묶음(ACAD_MTEXT_BBRT)으로 남긴다(140차 — 줄 간격은 DXF 73·44에 있다)
      if (m.xdata && ctx.version <= 'AC1015') applyMTextSaveXData(m, false, true);
      return m;
    }
    case 'INSERT':
      return insert(c);
    case 'DIMENSION':
      return dimension(c);
    case 'ARC_DIMENSION':
    case 'LARGE_RADIAL_DIMENSION':
      return dimension(c, rec.type);
    case 'LEADER':
      return leader(c);
    case 'MULTILEADER':
    case 'MLEADER':
      return mleader(c);
    case 'HATCH':
    case 'MPOLYGON':
      return hatch(c, rec.type, ctx.version);
    case 'SOLID':
    case 'TRACE':
    case '3DFACE':
      return face(c, rec.type);
    case 'IMAGE':
    case 'WIPEOUT':
      return image(c, rec.type);
    case 'VIEWPORT':
      return viewport(c);
    case 'MLINE':
      return mline(c);
    case 'TOLERANCE':
      return tolerance(c);
    case 'SHAPE':
      return shape(c);
    case 'ACAD_TABLE':
      return table(c, ctx.version);
    case 'MESH':
      return mesh(c);
    case 'PDFUNDERLAY':
    case 'DWFUNDERLAY':
    case 'DGNUNDERLAY':
      return underlay(c, rec.type);
    case 'OLE2FRAME':
    case 'OLEFRAME':
      return ole(c, rec.type, ctx.version);
    case 'ACAD_PROXY_ENTITY':
      return proxy(c);
    default:
      if (ACIS_TYPES.has(rec.type)) {
        const a = { ...c.base, type: rec.type } as AcisEntity;
        if (c.raw) {
          a.raw = c.raw;
          a.rawVersion = ctx.version;
        }
        return a;
      }
      ctx.unsupported.set(rec.type, (ctx.unsupported.get(rec.type) ?? 0) + 1);
      return {
        ...c.base,
        type: 'UNKNOWN',
        originalType: rec.type,
        ...(c.graphics ? { graphics: c.graphics } : {}),
        ...(c.raw ? { raw: c.raw } : {}),
      } as UnknownEntity;
  }
}

/**
 * VERTEX 레코드 → 평탄 정점 자료에 더하기(정점 객체를 만들지 않는다).
 * splitCommon으로 나눈 객체 고유 태그(공통 속성·하위 클래스 표지·102 묶음·확장 자료를 뺀 차례)에서 코드마다 첫 값을 읽는 것과 같은 값이다.
 * 정점에는 공통 속성이 남지 않으므로 공통 속성 객체·태그 배열을 만들지 않고 한 번 훑으며 쓸 태그의 자리만 적는다
 * (10은 뒤따르는 남긴 태그 둘이 20·30인지 — Tags.pointAt과 같다). 객체 92만 7천 개 R12 도면 읽기 프로필에서 정점 읽기가 39.5%였다(128차)
 */
export function parseVertex(rec: DxfRecord, acc: PolyAccum, defaults?: { startWidth: number; endWidth: number }): void {
  const codes = rec.codes;
  const values = rec.values;
  let sub = '';
  let gfx = false;
  // 남긴 태그 수, 첫 10의 남긴 차례와 그 뒤 남긴 태그 둘의 자리(원래 배열 자리)
  let kept = 0;
  let k10 = -1;
  let a1 = -1;
  let a2 = -1;
  let f10 = -1;
  let f70 = -1;
  let f40 = -1;
  let f41 = -1;
  let f42 = -1;
  let f50 = -1;
  let f71 = -1;
  let f72 = -1;
  let f73 = -1;
  let f74 = -1;
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i]!;
    if (c >= 1000) break;
    if (c === 100) {
      sub = str(values[i]).trim();
      continue;
    }
    if (c === 101) {
      sub = 'Embedded:' + str(values[i]).trim();
      continue;
    }
    if (c === 102) {
      if (str(values[i]).trim().startsWith('{')) {
        let j = i + 1;
        while (j < codes.length && codes[j] !== 102) j++;
        i = j;
      }
      continue;
    }
    if (sub === '' || sub === 'AcDbEntity') {
      switch (c) {
        case 5:
        case 330:
        case 8:
        case 6:
        case 62:
        case 420:
        case 430:
        case 370:
        case 48:
        case 60:
        case 67:
        case 440:
        case 390:
        case 410:
        case 347:
        case 348:
        case 284:
          continue;
        case 92:
        case 160:
          if (sub === 'AcDbEntity') {
            gfx = true;
            continue;
          }
          break;
        case 310:
          if (sub === 'AcDbEntity' && gfx) continue;
          break;
      }
    }
    if (k10 >= 0) {
      if (kept === k10 + 1) a1 = i;
      else if (kept === k10 + 2) a2 = i;
    }
    switch (c) {
      case 10:
        if (f10 < 0) {
          f10 = i;
          k10 = kept;
        }
        break;
      case 70:
        if (f70 < 0) f70 = i;
        break;
      case 40:
        if (f40 < 0) f40 = i;
        break;
      case 41:
        if (f41 < 0) f41 = i;
        break;
      case 42:
        if (f42 < 0) f42 = i;
        break;
      case 50:
        if (f50 < 0) f50 = i;
        break;
      case 71:
        if (f71 < 0) f71 = i;
        break;
      case 72:
        if (f72 < 0) f72 = i;
        break;
      case 73:
        if (f73 < 0) f73 = i;
        break;
      case 74:
        if (f74 < 0) f74 = i;
        break;
    }
    kept++;
  }
  const flags = f70 < 0 ? 0 : int(values[f70]);
  let x = 0;
  let y = 0;
  let z = 0;
  if (f10 >= 0) {
    x = num(values[f10]);
    if (a1 >= 0 && codes[a1] === 20) {
      y = num(values[a1]);
      if (a2 >= 0 && codes[a2] === 30) z = num(values[a2]);
    }
  }
  // 폭이 적히지 않은 정점은 POLYLINE의 기본 폭을 쓴다
  const startWidth = f40 >= 0 ? num(values[f40]) : (defaults?.startWidth ?? 0);
  const endWidth = f41 >= 0 ? num(values[f41]) : (defaults?.endWidth ?? 0);
  const tangent = flags & 2 && f50 >= 0 ? num(values[f50]) * DEG : undefined;
  let face: number[] | undefined;
  if (f71 >= 0) {
    face = [int(values[f71]), f72 < 0 ? 0 : int(values[f72]), f73 < 0 ? 0 : int(values[f73]), f74 < 0 ? 0 : int(values[f74])];
    while (face.length && face[face.length - 1] === 0) face.pop();
  }
  acc.add(x, y, z, f42 < 0 ? 0 : num(values[f42]), startWidth, endWidth, flags, tangent, face);
}
