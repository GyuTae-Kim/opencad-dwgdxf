/**
 * 객체(ENTITIES·BLOCKS 구역) 태그 쓰기.
 * 하위 클래스 표지·그룹 코드 순서는 AutoCAD가 저장한 DXF를 따른다. R12는 하위 클래스 표지·소유자·R2000+ 코드를 쓰지 않는다.
 * entityTags()로 객체 하나(딸린 VERTEX·ATTRIB·SEQEND 포함)의 태그를 따로 꺼낼 수 있다(부분 저장용).
 */
import type {
  AcisEntity,
  AttribEntity,
  DefaultLighting,
  DimensionEntity,
  Entity,
  EntityBase,
  HatchEdge,
  HatchEntity,
  HatchPath,
  ImageEntity,
  InsertEntity,
  LeaderEntity,
  MLeaderEntity,
  MLineEntity,
  MTextEntity,
  Ole2FrameEntity,
  PolylineEntity,
  RawTag,
  SplineEntity,
  TableEntity,
  TextEntity,
  UnderlayEntity,
  Vec2,
  Vec3,
  ViewportEntity,
  XData,
} from '../../core/model';
import { tableKey } from '../../core/model';
import { ACI_RGB, cadColorToRaw, nearestAci } from '../../core/color';
import { PLAIN_LIGHTING, gridMajorOf, ucsElevationOf, viewportShadePlotOf } from '../../core/finalize';
import { lwCount, lwHasWidths, vertCount } from '../../core/lwpoly';
import { polyBulge, polyCount, polyEndWidth, polyFace, polyFlags, polyIsFaceRecord, polyLoc, polyStartWidth, polyTangent, polyX, polyY, polyZ } from '../../core/polyverts';
import { clampedKnots } from '../../geom/curves';
import { mtextBackgroundTags } from '../mlattr-write';
import { ellipseForWrite } from '../mlexplode';
import { CollectSink, kindOf, rawTagValid, rawTagsValid, type TagSink } from './tagwriter';
import type { WriteContext } from './wcontext';
import { mtextPlainLines, textChunks } from '../mtextplain';
import { escapedBytes, savedXData } from '../xdformula';
import { COLUMNS_DROPPED } from '../mtextcols';
import { annoDimWriteOverrides } from '../annoscale';
import { parseDimOverrides } from './tagutil';
import { acdbTableTags, tableCellsOut } from '../tablecells';
import { hatchEdges } from '../../core/hatchedges';
import { meshEdges, meshFaces, meshVertexCount, meshVertices } from '../../core/meshdata';
import { count3, leaderCount, leaderVertices } from '../../core/flat3';
import { oleDataAt } from '../oledata';
import { dimMeasurementOf } from '../../edit/geom/dimmeasure';
import { mtextSaveXDataForR2000, withoutRoundTripXData } from '../dwg/xdata';
import { r12ViewportXData, viewportFlagsR2000, withoutMviewXData } from '../mview';

const RAD2DEG = 180 / Math.PI;
const TAU = Math.PI * 2;

/** DXF가 허용하는 선가중치 */
const LINEWEIGHTS = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];

export function validLineweight(lw: number): number {
  if (lw === -1 || lw === -2 || lw === -3) return lw;
  if (LINEWEIGHTS.includes(lw)) return lw;
  if (!Number.isFinite(lw) || lw < 0) return -3;
  let best = 0;
  for (const v of LINEWEIGHTS) if (Math.abs(v - lw) < Math.abs(best - lw)) best = v;
  return best;
}

// CadColor → MULTILEADER·DWG 원시 색 정수: DWG 리더도 쓰므로 core/color.ts에 둔다(157차)
export { cadColorToRaw };

/** 다른 객체를 가리키는 핸들 코드(5·105 자기 핸들 제외) */
function isRefCode(code: number): boolean {
  return (code >= 320 && code <= 369) || (code >= 390 && code <= 399) || code === 480 || code === 481;
}

function isZ(v: Vec3 | undefined): boolean {
  return !v || (Math.abs(v.x) < 1e-12 && Math.abs(v.y) < 1e-12 && Math.abs(v.z - 1) < 1e-12);
}

function fin(n: number, d = 0): number {
  return Number.isFinite(n) ? n : d;
}

/** 태그 쓰기 도우미 */
export class TagOut {
  readonly r12: boolean;
  constructor(
    readonly s: TagSink,
    readonly ctx: WriteContext,
  ) {
    this.r12 = ctx.ver <= 1009;
  }
  t(code: number, v: string | number): void {
    this.s.tag(code, v);
  }
  sub(name: string): void {
    if (!this.r12) this.s.tag(100, name);
  }
  p3(code: number, p: Vec3 | undefined): void {
    const q = p ?? { x: 0, y: 0, z: 0 };
    this.s.tag(code, fin(q.x));
    this.s.tag(code + 10, fin(q.y));
    this.s.tag(code + 20, fin(q.z));
  }
  /** 평탄 좌표 a의 점 i(src/core/flat3.ts) */
  p3at(code: number, a: ArrayLike<number>, i: number): void {
    this.s.tag(code, fin(a[i * 3]!));
    this.s.tag(code + 10, fin(a[i * 3 + 1]!));
    this.s.tag(code + 20, fin(a[i * 3 + 2]!));
  }
  p2(code: number, p: Vec2 | Vec3 | undefined): void {
    const q = p ?? { x: 0, y: 0 };
    this.s.tag(code, fin(q.x));
    this.s.tag(code + 10, fin(q.y));
  }
  deg(code: number, rad: number): void {
    this.s.tag(code, fin(rad) * RAD2DEG);
  }
  /** 쓸 객체를 가리킬 때만 */
  h(code: number, h: string | undefined): boolean {
    if (h && this.ctx.isLive(h)) {
      this.s.tag(code, h.toUpperCase());
      return true;
    }
    return false;
  }
  /** 원본 태그(점 값이 "x,y,z" 문자열이면 나눠 쓴다). 쓰지 않는 객체를 가리키는 핸들은 0으로, 구조를 깨는 태그는 뺀다. */
  raw(tags: RawTag[], section = false): void {
    for (const t of tags) {
      // 구역(ACDSDATA 등)의 원본 태그에는 레코드를 여는 0번 코드가 있다.
      if (!(section && t.code === 0 && typeof t.value === 'string' && t.value) && !rawTagValid(t.code, t.value)) continue;
      if (isRefCode(t.code)) {
        const h = String(t.value).trim().toUpperCase();
        this.s.tag(t.code, h && h !== '0' && this.ctx.isLive(h) ? h : '0');
        continue;
      }
      if (typeof t.value === 'string' && t.value.includes(',') && kindOf(t.code) === 'dbl') {
        const parts = t.value.split(',').map(Number);
        this.s.tag(t.code, parts[0] ?? 0);
        if (parts.length > 1) this.s.tag(t.code + 10, parts[1] ?? 0);
        if (parts.length > 2) this.s.tag(t.code + 20, parts[2] ?? 0);
        continue;
      }
      this.s.tag(t.code, t.value);
    }
  }
}

// ---------------------------------------------------------------------------
// 공통 부분

/** 102 {ACAD_XDICTIONARY …}, 102 {ACAD_REACTORS …} */
export function appGroups(w: TagOut, xdict: string | undefined, reactors: readonly string[] | undefined): void {
  if (w.r12) return;
  const ctx = w.ctx;
  if (xdict && ctx.isLive(xdict)) {
    const o = ctx.objByH.get(xdict.toUpperCase())?.obj;
    if (o && (o.type === 'DICTIONARY' || o.type === 'ACDBDICTIONARYWDFLT')) {
      w.t(102, '{ACAD_XDICTIONARY');
      w.t(360, xdict.toUpperCase());
      w.t(102, '}');
    }
  }
  if (reactors && reactors.length) {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const r of reactors) {
      const h = r.toUpperCase();
      if (!seen.has(h) && ctx.isLive(h)) {
        seen.add(h);
        list.push(h);
      }
    }
    if (list.length) {
      w.t(102, '{ACAD_REACTORS');
      for (const h of list) w.t(330, h);
      w.t(102, '}');
    }
  }
}

function hexChunks(bytes: Uint8Array, size = 127): string[] {
  const out: string[] = [];
  const HEX = '0123456789ABCDEF';
  for (let i = 0; i < bytes.length; i += size) {
    let s = '';
    const end = Math.min(bytes.length, i + size);
    for (let j = i; j < end; j++) s += HEX[bytes[j]! >> 4]! + HEX[bytes[j]! & 15]!;
    out.push(s);
  }
  return out;
}

function common(w: TagOut, type: string, h: string, owner: string, e: EntityBase, paper: boolean, graphics?: Uint8Array): void {
  const ctx = w.ctx;
  const ver = ctx.ver;
  w.t(0, type);
  w.t(5, h);
  if (!w.r12) {
    const reactors = [...(e.reactors ?? []), ...(ctx.groupReactors.get(h) ?? [])];
    appGroups(w, e.xdict, reactors);
    w.t(330, owner || '0');
    w.t(100, 'AcDbEntity');
  }
  if (paper) w.t(67, 1);
  w.t(8, e.layer || '0');
  if (e.linetype && tableKey(e.linetype) !== 'BYLAYER') w.t(6, e.linetype);
  const aci = e.color?.aci ?? 256;
  if (aci >= 0 && aci <= 255) w.t(62, aci);
  if (ver >= 1018) {
    if (e.color?.rgb !== undefined) w.t(420, e.color.rgb & 0xffffff);
    if (e.color?.name) w.t(430, e.color.name);
    const tr = e.transparency;
    if (tr === -2) w.t(440, 0x01000000);
    else if (tr >= 0 && tr <= 255) w.t(440, 0x02000000 | tr);
  }
  if (ver >= 1015) {
    const lw = validLineweight(e.lineweight);
    if (lw !== e.lineweight) ctx.warn('entity.lineweight_fixed', '허용되지 않는 선가중치를 가까운 값으로 바꿨습니다.', String(e.lineweight));
    if (lw !== -1) w.t(370, lw);
  }
  if (!w.r12) {
    if (e.ltscale !== 1 && Number.isFinite(e.ltscale) && e.ltscale > 0) w.t(48, e.ltscale);
    if (e.invisible) w.t(60, 1);
    if (ver >= 1015) w.h(390, e.plotStyle);
    // 프록시 그림: 모르는 객체의 그림, 727차: 원본 태그 그대로 쓰는 새 종류의 그림(rawkeep.ts)
    const gfx = graphics ?? (e.type === 'UNKNOWN' ? (e as { graphics?: Uint8Array }).graphics : undefined);
    if (gfx && gfx.length) {
      w.t(ver >= 1024 ? 160 : 92, gfx.length);
      for (const c of hexChunks(gfx)) w.t(310, c);
    }
  }
}

/** 쓰기 한 번 동안의 도면층 핸들(대문자) → 이름 */
const layerByHandle = new WeakMap<WriteContext, Map<string, string>>();

/**
 * 확장 자료 1003(도면층)의 DXF 값(134차). DXF의 1003은 도면층 이름인데 R13 이후 DWG는 도면층 핸들로 적고 DWG 리더는 그 핸들을 그대로 둔다
 * (DWG 쓰기는 이름·핸들을 모두 받아 핸들로 쓴다). 그래서 DWG에서 읽은 문서는 그 핸들의 도면층 이름으로 쓴다 — 같은 도면을 AutoCAD가 쓴 DWG·DXF 짝에서
 * DWG의 1003 핸들이 가리키는 도면층 이름이 DXF의 1003 값이다. 그런 도면층이 없거나 다른 문서면 값 그대로
 */
function xdataLayer(ctx: WriteContext, v: string): string {
  const doc = ctx.doc;
  if (doc.format !== 'dwg' || !doc.version.startsWith('AC10') || doc.version < 'AC1012') return v;
  let m = layerByHandle.get(ctx);
  if (!m) {
    m = new Map();
    for (const l of doc.layers.values()) if (l.handle) m.set(l.handle.toUpperCase(), l.name);
    layerByHandle.set(ctx, m);
  }
  return m.get(v.toUpperCase()) ?? v;
}

/** 확장 자료(등록된 APPID만). table은 표 객체의 것인지(한도를 넘을 때 뺄 차례가 다르다 — io/xdformula.ts) */
export function writeXData(w: TagOut, list: XData[] | undefined, table = false): void {
  if (!list) return;
  for (const x of savedXData(list, (c, m) => w.ctx.warn(c, m), w.ctx.ver < 1021 ? escapedBytes : undefined, table)) {
    if (!x.app || !w.ctx.appidSet.has(tableKey(x.app))) continue;
    w.t(1001, x.app);
    for (const it of x.items) {
      const v = it.value;
      if (it.code === 1003 && typeof v === 'string') {
        w.t(1003, xdataLayer(w.ctx, v));
      } else if (it.code >= 1010 && it.code <= 1013 && typeof v === 'object' && !(v instanceof Uint8Array)) {
        w.p3(it.code, v as Vec3);
      } else if (v instanceof Uint8Array) {
        for (const c of hexChunks(v)) w.t(1004, c);
      } else if (typeof v === 'object') {
        w.p3(it.code, v as Vec3);
      } else if (it.code === 1071 && w.r12) {
        // R12에는 32비트 정수(1071)가 없다.
        const n = Number(v);
        if (Number.isInteger(n) && n >= -32768 && n <= 32767) w.t(1070, n);
        else w.t(1040, n);
      } else w.t(it.code, v);
    }
  }
}

/** 치수 재지정 확장 자료(ACAD DSTYLE)를 overrides에서 다시 만든다. */
function sameOverrides(a: Record<number, string | number>, b: Record<number, string | number>, ctx: WriteContext): boolean {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    const x = a[Number(k)];
    const y = b[Number(k)];
    if (y === undefined) return false;
    const code = Number(k);
    if (code >= 340 && code <= 347) {
      if (String(x).toUpperCase() !== String(y).toUpperCase() || !ctx.isLive(String(x))) return false;
    } else if (typeof x === 'number' || typeof y === 'number') {
      if (Math.abs(Number(x) - Number(y)) > 1e-12 * Math.max(1, Math.abs(Number(x)))) return false;
    } else if (x !== y) return false;
  }
  return true;
}

function dimXData(e: DimensionEntity | LeaderEntity, ctx: WriteContext): XData[] | undefined {
  const ov = e.overrides;
  if (!ov) return e.xdata;
  // 확장 자료의 DSTYLE이 재지정 값과 같으면 원래 순서 그대로 둔다.
  const cur = parseDimOverrides(e.xdata);
  if (cur && sameOverrides(cur, ov, ctx)) return e.xdata;
  const list = e.xdata ? e.xdata.map((x) => ({ app: x.app, items: [...x.items] })) : [];
  let acad = list.find((x) => x.app.toUpperCase() === 'ACAD');
  if (acad) {
    // 기존 DSTYLE 묶음 제거
    const i = acad.items.findIndex((it) => it.code === 1000 && String(it.value).toUpperCase() === 'DSTYLE');
    if (i >= 0) {
      let j = i + 1;
      let depth = 0;
      for (; j < acad.items.length; j++) {
        const it = acad.items[j]!;
        if (it.code === 1002 && it.value === '{') depth++;
        else if (it.code === 1002 && it.value === '}') {
          depth--;
          if (depth <= 0) {
            j++;
            break;
          }
        }
      }
      acad.items.splice(i, j - i);
    }
  } else {
    acad = { app: 'ACAD', items: [] };
    list.push(acad);
  }
  const keys = Object.keys(ov)
    .map(Number)
    .sort((a, b) => a - b);
  if (keys.length) {
    acad.items.push({ code: 1000, value: 'DSTYLE' }, { code: 1002, value: '{' });
    for (const k of keys) {
      const v = ov[k]!;
      const kind = kindOf(k);
      if (k >= 340 && k <= 347) {
        if (typeof v !== 'string' || !ctx.isLive(v)) continue;
        acad.items.push({ code: 1070, value: k }, { code: 1005, value: v.toUpperCase() });
      } else if (kind === 'dbl') acad.items.push({ code: 1070, value: k }, { code: 1040, value: Number(v) });
      else if (kind === 'str') acad.items.push({ code: 1070, value: k }, { code: 1000, value: String(v) });
      else acad.items.push({ code: 1070, value: k }, { code: 1070, value: Math.trunc(Number(v)) });
    }
    acad.items.push({ code: 1002, value: '}' });
  }
  return list.filter((x) => x.items.length);
}

function xdataOf(e: Entity, ctx: WriteContext): XData[] | undefined {
  let x = e.xdata;
  if (e.type === 'DIMENSION') {
    // 주석 치수의 DIMSCALE은 AutoCAD 값으로(io/annoscale.ts)
    const ov = annoDimWriteOverrides(ctx.doc, e);
    if (ov) x = dimXData({ ...e, overrides: ov }, ctx);
  } else if (e.type === 'LEADER' && e.overrides) x = dimXData(e, ctx);
  if (e.hyperlink && e.hyperlink.url && !(x ?? []).some((a) => a.app.toUpperCase() === 'PE_URL')) {
    const items: XData['items'] = [{ code: 1000, value: e.hyperlink.url }];
    if (e.hyperlink.description || e.hyperlink.location) {
      items.push({ code: 1002, value: '{' }, { code: 1000, value: e.hyperlink.description ?? '' });
      if (e.hyperlink.location) items.push({ code: 1002, value: '{' }, { code: 1000, value: e.hyperlink.location }, { code: 1002, value: '}' });
      items.push({ code: 1002, value: '}' });
    }
    x = [...(x ?? []), { app: 'PE_URL', items }];
  }
  // MTEXT의 여러 줄 문자 저장 묶음: AutoCAD는 R2000 DXF의 모든 MTEXT에 둔다(없으면 만들고 모델 배경과 다른 배경 묶음은 빼고), 다른 판은 제 칸에(140차 — dwg/xdata.ts)
  if (e.type === 'MTEXT' && ctx.ver === 1015) x = mtextSaveXDataForR2000(x, e);
  // R12~R14 뷰포트의 보기 정보 묶음(MVIEW)은 R2000+에서 제 칸에 쓴다 — AutoCAD가 쓴 R2000+ DXF에 없다(141차). R12는 이것이 보기 정보라 둔다
  if (e.type === 'VIEWPORT' && ctx.ver >= 1015) x = withoutMviewXData(x);
  if (!x?.length) return x;
  // 옛 판 DWG의 왕복 묶음(RTLwPs·RTTcAl)은 AutoCAD가 쓴 DXF에 어느 판이든 없다 — 읽을 때 제 칸으로 옮겼다(139차 — dwg/xdata.ts).
  // RTMaterial도 없다 — 가리키는 재질을 쓰지 않으면(DWG에서 읽은 MATERIAL은 DXF에 쓰지 않는다) 뺀다(141차)
  return withoutRoundTripXData(x, e.type === 'MTEXT' && ctx.ver !== 1015, (m) => ctx.isLive(m));
}

function thickness(w: TagOut, e: EntityBase): void {
  if (e.thickness) w.t(39, e.thickness);
}

function extrusion(w: TagOut, e: { extrusion?: Vec3 }): void {
  if (!isZ(e.extrusion)) w.p3(210, e.extrusion);
}

// ---------------------------------------------------------------------------
// 문자열(250자 조각 textChunks·평문 줄은 ../mtextplain.ts)

export { textChunks };

function writeMTextBody(w: TagOut, text: string): void {
  const chunks = textChunks(text, w.ctx.ver >= 1021);
  for (let i = 0; i < chunks.length - 1; i++) w.t(3, chunks[i]!);
  w.t(1, chunks[chunks.length - 1]!);
}

function plainOneLine(s: string): string {
  return mtextPlainLines(s).join(' ');
}

// ---------------------------------------------------------------------------
// 객체별

function textBody(w: TagOut, e: TextEntity | AttribEntity, isText: boolean): void {
  w.sub('AcDbText');
  thickness(w, e);
  w.p3(10, e.insert);
  w.t(40, fin(e.height, 1) || 1);
  let text = e.text ?? '';
  if (!isText && (e as AttribEntity).mtext && w.ctx.ver < 1032 && !text) text = plainOneLine((e as AttribEntity).mtext!.text);
  w.t(1, text);
  if (e.rotation) w.deg(50, e.rotation);
  if (e.widthFactor !== 1 && e.widthFactor > 0) w.t(41, e.widthFactor);
  if (e.oblique) w.deg(51, e.oblique);
  w.t(7, e.style || 'Standard');
  if (e.generation) w.t(71, e.generation);
  if (e.halign) w.t(72, e.halign);
  if (e.halign || e.valign) w.p3(11, e.alignPoint ?? e.insert);
  extrusion(w, e);
}

function writeText(w: TagOut, e: TextEntity): void {
  textBody(w, e, true);
  w.sub('AcDbText');
  if (e.valign) w.t(73, e.valign);
}

function writeAttrib(w: TagOut, e: AttribEntity): void {
  const ver = w.ctx.ver;
  const def = e.type === 'ATTDEF';
  if (w.r12) {
    // R12: 10, 40, 1, (3), 2, 70, 73, 50, 41, 51, 7, 71, 72, 74, 11, 210
    thickness(w, e);
    w.p3(10, e.insert);
    w.t(40, fin(e.height, 1) || 1);
    w.t(1, e.text || (e.mtext ? plainOneLine(e.mtext.text) : ''));
    if (def) w.t(3, e.prompt ?? '');
    w.t(2, e.tag || 'TAG');
    w.t(70, e.attFlags);
    if (e.rotation) w.deg(50, e.rotation);
    if (e.widthFactor !== 1 && e.widthFactor > 0) w.t(41, e.widthFactor);
    if (e.oblique) w.deg(51, e.oblique);
    w.t(7, e.style || 'Standard');
    if (e.generation) w.t(71, e.generation);
    if (e.halign) w.t(72, e.halign);
    if (e.valign) w.t(74, e.valign);
    if (e.halign || e.valign) w.p3(11, e.alignPoint ?? e.insert);
    extrusion(w, e);
    return;
  }
  textBody(w, e, false);
  w.sub(def ? 'AcDbAttributeDefinition' : 'AcDbAttribute');
  if (ver >= 1024) w.t(280, 0);
  if (def) w.t(3, e.prompt ?? '');
  w.t(2, e.tag || 'TAG');
  w.t(70, e.attFlags);
  if (e.valign) w.t(74, e.valign);
  if (ver >= 1021 && e.lockPosition) w.t(280, 1);
  if (ver >= 1032 && e.mtext) {
    const m = e.mtext;
    w.t(71, def ? 4 : 2);
    w.t(72, 0);
    w.p3(11, e.alignPoint ?? m.insert);
    w.t(101, 'Embedded Object');
    w.p3(10, m.insert);
    w.t(40, fin(m.height, 1) || 1);
    w.t(41, fin(m.width));
    w.t(46, fin(m.rectHeight ?? 0));
    w.t(71, m.attachment || 1);
    w.t(72, m.drawingDirection || 5);
    writeMTextBody(w, m.text);
    if (m.style && tableKey(m.style) !== 'STANDARD' && w.ctx.styleH.has(tableKey(m.style))) w.t(7, m.style);
    extrusion(w, m);
    if (m.direction) w.p3(11, m.direction);
    else if (m.rotation) w.deg(50, m.rotation);
    w.t(73, m.lineSpacingStyle || 1);
    w.t(44, m.lineSpacingFactor || 1);
    // 717차: 배경 채우기·틀도(전에는 쓰지 않아 DXF 2018로 저장하면 사라졌다 — DWG 2018은 남았다)
    for (const t of mtextBackgroundTags(m, ver)) w.t(t.code, t.value);
  }
}

function writeMText(w: TagOut, e: MTextEntity): void {
  const ver = w.ctx.ver;
  w.sub('AcDbMText');
  w.p3(10, e.insert);
  w.t(40, fin(e.height, 1) || 1);
  w.t(41, fin(e.width));
  if (ver >= 1021 && e.rectHeight !== undefined) w.t(46, fin(e.rectHeight));
  w.t(71, e.attachment >= 1 && e.attachment <= 9 ? e.attachment : 1);
  w.t(72, e.drawingDirection || 1);
  writeMTextBody(w, e.text ?? '');
  w.t(7, e.style || 'Standard');
  extrusion(w, e);
  if (e.direction) w.p3(11, e.direction);
  else if (e.rotation) w.deg(50, e.rotation);
  w.t(73, e.lineSpacingStyle || 1);
  w.t(44, e.lineSpacingFactor || 1);
  // 배경 채우기·틀(90·63·421·431·45·441 — 여러 줄 속성과 한 곳, io/mlattr-write.ts)
  for (const t of mtextBackgroundTags(e, ver)) w.t(t.code, t.value);
  const cols = e.columns;
  if (ver >= 1032 && cols && cols.type > 0) {
    const count = cols.count || 1;
    const totalW = count * cols.width + (count - 1) * cols.gutter;
    w.t(101, 'Embedded Object');
    w.t(70, 1);
    w.p3(10, e.direction ?? { x: Math.cos(e.rotation), y: Math.sin(e.rotation), z: 0 });
    w.p3(11, e.insert);
    w.t(40, fin(e.width));
    w.t(41, fin(e.rectHeight ?? 0));
    w.t(42, totalW);
    w.t(43, cols.heights.length ? Math.max(...cols.heights) : fin(e.rectHeight ?? 0));
    w.t(71, cols.type);
    // 단 수: AutoCAD가 쓴 R2018 실물은 자동 높이 동적 단에도 단 수를 쓴다(읽을 때 0이면 전체 폭으로 셈한다)
    w.t(72, count);
    w.t(44, cols.width);
    w.t(45, cols.gutter);
    w.t(73, cols.autoHeight ? 1 : 0);
    w.t(74, cols.flowReversed ? 1 : 0);
    for (const hgt of cols.heights) w.t(46, hgt);
  } else if (cols && cols.type > 0 && ver < 1032) {
    // 단 객체로 나눌 근거가 없는 꼴만 여기 온다(io/mtextcols.ts splitColumnsForLegacy)
    w.ctx.warn('mtext.columns_dropped', COLUMNS_DROPPED);
  }
}

function writeLwPolyline(w: TagOut, e: Extract<Entity, { type: 'LWPOLYLINE' }>): void {
  w.sub('AcDbPolyline');
  const n = lwCount(e);
  const vs = e.verts;
  const ws = e.widths;
  w.t(90, n);
  w.t(70, (e.closed ? 1 : 0) | (e.plinegen ? 128 : 0));
  const widths = lwHasWidths(e);
  if (e.constantWidth || !widths) w.t(43, fin(e.constantWidth));
  if (e.elevation) w.t(38, e.elevation);
  thickness(w, e);
  for (let i = 0; i < n; i++) {
    w.t(10, fin(vs[i * 3]!));
    w.t(20, fin(vs[i * 3 + 1]!));
    if (widths) {
      w.t(40, fin(ws![i * 2]!));
      w.t(41, fin(ws![i * 2 + 1]!));
    }
    const b = vs[i * 3 + 2]!;
    if (b) w.t(42, b);
  }
  extrusion(w, e);
}

function polySub(kind: PolylineEntity['kind']): string {
  return kind === '3d' ? 'AcDb3dPolyline' : kind === 'mesh' ? 'AcDbPolygonMesh' : kind === 'polyface' ? 'AcDbPolyFaceMesh' : 'AcDb2dPolyline';
}

function writePolylineHead(w: TagOut, e: PolylineEntity): void {
  w.sub(polySub(e.kind));
  w.t(66, 1);
  w.p3(10, { x: 0, y: 0, z: e.kind === '2d' ? fin(e.elevation) : 0 });
  thickness(w, e);
  let flags = e.flags;
  if (e.kind === '3d') flags |= 8;
  else if (e.kind === 'mesh') flags |= 16;
  else if (e.kind === 'polyface') flags |= 64;
  w.t(70, flags);
  if (e.defaultStartWidth) w.t(40, e.defaultStartWidth);
  if (e.defaultEndWidth) w.t(41, e.defaultEndWidth);
  if (e.kind === 'mesh' || e.kind === 'polyface') {
    let m = e.mCount;
    let n = e.nCount;
    if (e.kind === 'polyface') {
      const nv = polyCount(e);
      m = 0;
      for (let i = 0; i < nv; i++) if (!polyIsFaceRecord(e, i)) m++;
      n = nv - m;
    }
    w.t(71, m);
    w.t(72, n);
  }
  if (e.kind === 'mesh') {
    if (e.mDensity) w.t(73, e.mDensity);
    if (e.nDensity) w.t(74, e.nDensity);
  }
  if (e.smoothType) w.t(75, e.smoothType);
  extrusion(w, e);
}

function writeVertices(w: TagOut, e: PolylineEntity, h: string, paper: boolean): void {
  const ctx = w.ctx;
  for (let i = 0, nv = polyCount(e); i < nv; i++) {
    const vflags = polyFlags(e, i);
    const faceIndices = polyFace(e, i);
    const vh = ctx.alloc();
    w.t(0, 'VERTEX');
    w.t(5, vh);
    if (!w.r12) {
      w.t(330, h);
      w.t(100, 'AcDbEntity');
    }
    if (paper) w.t(67, 1);
    w.t(8, e.layer || '0');
    let flags = vflags;
    const face = e.kind === 'polyface' && faceIndices && faceIndices.length > 0 && !(vflags & 64);
    if (e.kind === '3d') flags |= 32;
    else if (e.kind === 'mesh') flags |= 64;
    else if (e.kind === 'polyface') flags = face ? 128 : 192;
    if (!w.r12) {
      if (face) w.t(100, 'AcDbFaceRecord');
      else {
        w.t(100, 'AcDbVertex');
        w.t(100, e.kind === '3d' ? 'AcDb3dPolylineVertex' : e.kind === 'mesh' ? 'AcDbPolygonMeshVertex' : e.kind === 'polyface' ? 'AcDbPolyFaceMeshVertex' : 'AcDb2dVertex');
      }
    }
    // 2D 정점의 Z(30)도 모델 값 그대로 — AutoCAD는 고도(POLYLINE 30)와 다른 정점 Z를 그대로 적고, 그릴 때는 고도만 쓴다
    w.p3(10, face ? { x: 0, y: 0, z: 0 } : e.kind === '2d' ? { x: polyX(e, i), y: polyY(e, i), z: fin(polyZ(e, i)) } : polyLoc(e, i));
    if (e.kind === '2d') {
      const sw = polyStartWidth(e, i);
      const ew = polyEndWidth(e, i);
      const bulge = polyBulge(e, i);
      // 40·41이 없는 정점은 폴리선 머리의 기본 폭(40·41)을 따른다 — 기본 폭이 있으면 폭 0도 적는다(715차 — 전에는 가는 구간이 다시 열면 기본 폭으로 굵어졌다)
      if (sw || e.defaultStartWidth) w.t(40, sw);
      if (ew || e.defaultEndWidth) w.t(41, ew);
      if (bulge) w.t(42, bulge);
    }
    w.t(70, flags);
    const tangent = polyTangent(e, i);
    if (e.kind === '2d' && vflags & 2 && tangent !== undefined) w.deg(50, tangent);
    if (face) {
      const idx = faceIndices!;
      for (let k = 0; k < Math.min(4, idx.length); k++) w.t(71 + k, idx[k]!);
    }
  }
  seqend(w, h, e.layer, paper);
}

function seqend(w: TagOut, owner: string, layer: string, paper: boolean): void {
  w.t(0, 'SEQEND');
  w.t(5, w.ctx.alloc());
  if (!w.r12) {
    w.t(330, owner);
    w.t(100, 'AcDbEntity');
  }
  if (paper) w.t(67, 1);
  w.t(8, layer || '0');
}

function writeSpline(w: TagOut, e: SplineEntity): void {
  w.sub('AcDbSpline');
  if (e.normal) w.p3(210, e.normal);
  const n = count3(e.controlVerts);
  const nf = count3(e.fitVerts);
  let knots = e.knots;
  if (n > 0 && knots.length !== n + e.degree + 1) {
    knots = clampedKnots(n, e.degree);
    w.ctx.warn('spline.knots_fixed', '매듭 수가 맞지 않는 스플라인의 매듭을 다시 만들었습니다.');
  }
  w.t(70, e.flags);
  w.t(71, e.degree);
  w.t(72, knots.length);
  w.t(73, n);
  w.t(74, nf);
  w.t(42, e.knotTolerance || 1e-10);
  w.t(43, e.controlTolerance || 1e-10);
  if (nf) w.t(44, e.fitTolerance || 1e-10);
  if (e.startTangent) w.p3(12, e.startTangent);
  if (e.endTangent) w.p3(13, e.endTangent);
  for (const k of knots) w.t(40, k);
  if (e.weights && e.weights.length === n) for (const wt of e.weights) w.t(41, wt);
  for (let i = 0; i < n; i++) w.p3at(10, e.controlVerts, i);
  for (let i = 0; i < nf; i++) w.p3at(11, e.fitVerts, i);
  if (e.helix && w.ctx.ver >= 1021) {
    const hx = e.helix;
    w.sub('AcDbHelix');
    w.t(90, 29);
    w.t(91, 63);
    w.p3(10, hx.axisBase);
    w.p3(11, hx.start);
    w.p3(12, hx.axis);
    w.t(40, hx.radius);
    w.t(41, hx.turns);
    w.t(42, hx.turnHeight);
    w.t(290, hx.ccw ? 1 : 0);
    w.t(280, hx.constrain);
  }
}

function writeInsert(w: TagOut, e: InsertEntity): void {
  const multi = e.columnCount > 1 || e.rowCount > 1;
  w.sub(multi ? 'AcDbMInsertBlock' : 'AcDbBlockReference');
  if (e.attribs.length) w.t(66, 1);
  w.t(2, e.block);
  w.p3(10, e.insert);
  if (e.scale.x !== 1) w.t(41, fin(e.scale.x, 1));
  if (e.scale.y !== 1) w.t(42, fin(e.scale.y, 1));
  if (e.scale.z !== 1) w.t(43, fin(e.scale.z, 1));
  if (e.rotation) w.deg(50, e.rotation);
  if (multi) {
    w.t(70, Math.max(1, e.columnCount));
    w.t(71, Math.max(1, e.rowCount));
    if (e.columnSpacing) w.t(44, e.columnSpacing);
    if (e.rowSpacing) w.t(45, e.rowSpacing);
  }
  extrusion(w, e);
}

const DIM_SUB = ['AcDbAlignedDimension', 'AcDbAlignedDimension', 'AcDb2LineAngularDimension', 'AcDbDiametricDimension', 'AcDbRadialDimension', 'AcDb3PointAngularDimension', 'AcDbOrdinateDimension'];

function writeDimension(w: TagOut, e: DimensionEntity, blockName: string): void {
  const ctx = w.ctx;
  const ver = ctx.ver;
  const kind = e.dimType & 7;
  w.sub('AcDbDimension');
  if (ver >= 1024) w.t(280, 0);
  w.t(2, blockName);
  w.p3(10, e.defPoint);
  w.p3(11, e.textMid);
  if (e.insertPoint && !w.r12) w.p3(12, e.insertPoint);
  w.t(70, e.dimType);
  if (!w.r12) {
    w.t(71, e.attachment || 5);
    if (e.lineSpacingStyle && e.lineSpacingStyle !== 1) w.t(72, e.lineSpacingStyle);
    if (e.lineSpacingFactor && e.lineSpacingFactor !== 1) w.t(41, e.lineSpacingFactor);
    // 실제 측정값: 파일에 없던 치수(R2000 전 DWG·DXF — NaN)는 정의점으로 잰 값(138차 — DWG 쓰기와 같은 셈. AutoCAD는 R2000+ DXF에 42를 늘 적고,
    // 같은 도면을 AutoCAD가 R13·R14와 R2000~R2018 DXF로 쓴 짝에서 R13·R14 치수를 잰 값이 그 42와 같다). 잴 수 없으면 전처럼 뺀다.
    // 길이 치수는 잰 값에 DIMLFAC 몫을 곱한다(AutoCAD 42 — 145차)
    const measured = dimMeasurementOf(e, ctx.doc);
    if (Number.isFinite(measured)) w.t(42, measured);
    // 화살표 반전(130차): AutoCAD는 R2007+ DXF에 42 뒤 73·74·75를 늘 적는다 — 이 앱은 반전한 치수에만 적는다(나머지 출력은 그대로)
    if (ver >= 1021 && (e.flipArrow1 || e.flipArrow2)) {
      w.t(73, 0);
      w.t(74, e.flipArrow1 ? 1 : 0);
      w.t(75, e.flipArrow2 ? 1 : 0);
    }
  }
  if (e.text) w.t(1, e.text);
  if (e.textRotation) w.deg(53, e.textRotation);
  if (e.horizontalDirection) w.deg(51, e.horizontalDirection);
  extrusion(w, e);
  w.t(3, ctx.dimStyleName(e.dimStyle));
  if (e.subtype === 'ARC_DIMENSION') {
    const a = e.arc;
    w.sub('AcDbArcDimension');
    w.p3(13, a?.start ?? e.defPoint2);
    w.p3(14, a?.end ?? e.defPoint3);
    w.p3(15, a?.center ?? e.defPoint4);
    w.t(40, a?.startAngle ?? 0);
    w.t(41, a?.endAngle ?? 0);
    w.t(70, a?.partial ? 1 : 0);
    const lead = !!(a?.leader1 || a?.leader2);
    w.t(71, lead ? 1 : 0);
    if (a?.leader1) w.p3(16, a.leader1);
    if (a?.leader2) w.p3(17, a.leader2);
    return;
  }
  if (e.subtype === 'LARGE_RADIAL_DIMENSION') {
    w.sub('AcDbRadialDimensionLarge');
    w.p3(13, e.defPoint2);
    w.p3(14, e.defPoint3);
    w.p3(15, e.defPoint4);
    w.t(40, e.leaderLength);
    return;
  }
  w.sub(DIM_SUB[kind] ?? 'AcDbAlignedDimension');
  switch (kind) {
    case 0:
    case 1:
      w.p3(13, e.defPoint2);
      w.p3(14, e.defPoint3);
      if (kind === 0) w.deg(50, e.rotation);
      if (e.obliqueAngle) w.deg(52, e.obliqueAngle);
      if (kind === 0) w.sub('AcDbRotatedDimension');
      break;
    case 2:
      w.p3(13, e.defPoint2);
      w.p3(14, e.defPoint3);
      w.p3(15, e.defPoint4);
      w.p3(16, e.defPoint5);
      break;
    case 3:
    case 4:
      w.p3(15, e.defPoint4);
      w.t(40, e.leaderLength);
      break;
    case 5:
      w.p3(13, e.defPoint2);
      w.p3(14, e.defPoint3);
      w.p3(15, e.defPoint4);
      break;
    case 6:
      w.p3(13, e.defPoint2);
      w.p3(14, e.defPoint3);
      break;
  }
}

function writeLeader(w: TagOut, e: LeaderEntity): void {
  w.sub('AcDbLeader');
  w.t(3, w.ctx.dimStyleName(e.dimStyle));
  w.t(71, e.arrowHead ? 1 : 0);
  w.t(72, e.pathType);
  w.t(73, e.creation);
  w.t(74, e.hooklineDirection);
  w.t(75, e.hookline ? 1 : 0);
  w.t(40, fin(e.textHeight));
  w.t(41, fin(e.textWidth));
  w.t(76, leaderCount(e));
  for (const v of leaderVertices(e)) w.p3(10, v);
  w.h(340, e.annotation);
  if (e.normal) w.p3(210, e.normal);
  if (e.horizontalDirection) w.p3(211, e.horizontalDirection);
  if (e.blockOffset) w.p3(212, e.blockOffset);
  if (e.annotationOffset) w.p3(213, e.annotationOffset);
}

function writeMLeader(w: TagOut, e: MLeaderEntity): void {
  const ctx = w.ctx;
  const ver = ctx.ver;
  const P = e.props ?? {};
  const c = e.context;
  const CP = c.props ?? {};
  const stdText = ctx.styleH.get('STANDARD') ?? '';
  w.sub('AcDbMLeader');
  w.t(270, P[270] ?? 2);
  w.t(300, 'CONTEXT_DATA{');
  w.t(40, c.scale || 1);
  w.p3(10, c.contentBase);
  w.t(41, fin(c.textHeight));
  w.t(140, fin(c.arrowSize));
  w.t(145, fin(c.landingGap));
  w.t(174, CP[174] ?? 1);
  w.t(175, CP[175] ?? 1);
  w.t(176, CP[176] ?? 0);
  w.t(177, CP[177] ?? 0);
  const t = c.text;
  if (t) {
    const TP = t.props ?? {};
    w.t(290, 1);
    w.t(304, t.text);
    w.p3(11, t.normal);
    const sh = t.styleHandle && ctx.isLive(t.styleHandle) ? t.styleHandle : stdText;
    w.t(340, sh || '0');
    w.p3(12, t.location);
    w.p3(13, t.direction);
    w.t(42, fin(t.rotation));
    w.t(43, fin(t.width));
    w.t(44, fin(t.height));
    w.t(45, t.lineSpacingFactor || 1);
    w.t(170, t.lineSpacingStyle || 1);
    w.t(90, cadColorToRaw(t.color));
    w.t(171, t.attachment || 1);
    w.t(172, t.flowDirection || 1);
    w.t(91, cadColorToRaw(t.backgroundColor ?? { aci: 256 }) === (0xc0000000 | 0) && !t.backgroundColor ? 0xc0000000 | 0 : cadColorToRaw(t.backgroundColor));
    w.t(141, fin(t.backgroundScale, 1.5));
    w.t(92, TP[92] ?? 0);
    w.t(291, TP[291] ?? 0);
    w.t(292, t.backgroundFill ? 1 : 0);
    w.t(173, TP[173] ?? 0);
    w.t(293, TP[293] ?? 0);
    w.t(142, TP[142] ?? 0);
    w.t(143, TP[143] ?? 0);
    w.t(294, TP[294] ?? 0);
    w.t(295, TP[295] ?? 0);
  } else w.t(290, 0);
  const b = c.block;
  if (b && b.blockHandle && ctx.isLive(b.blockHandle)) {
    w.t(296, 1);
    w.t(341, b.blockHandle.toUpperCase());
    w.p3(14, b.normal);
    w.p3(15, b.location);
    w.p3(16, b.scale);
    w.t(46, fin(b.rotation));
    w.t(93, cadColorToRaw(b.color));
    const m = b.matrix && b.matrix.length === 16 ? b.matrix : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    for (const x of m) w.t(47, x);
  } else w.t(296, 0);
  w.p3(110, c.basePoint);
  w.p3(111, c.baseDirection);
  w.p3(112, c.baseVertical);
  w.t(297, CP[297] ?? 0);
  for (const ld of c.leaders) {
    w.t(302, 'LEADER{');
    w.t(290, ld.hasLastPoint ? 1 : 0);
    w.t(291, ld.hasDogleg ? 1 : 0);
    if (ld.lastLeaderPoint) w.p3(10, ld.lastLeaderPoint);
    if (ld.doglegVector) w.p3(11, ld.doglegVector);
    w.t(90, ld.index);
    w.t(40, fin(ld.doglegLength));
    for (const ln of ld.lines) {
      w.t(304, 'LEADER_LINE{');
      for (const p of ln.vertices) w.p3(10, p);
      if (ln.breaks) {
        for (const br of ln.breaks) {
          w.t(90, 0);
          w.p3(11, br.start);
          w.p3(12, br.end);
        }
      }
      w.t(91, ln.index);
      if (ln.color) w.t(92, cadColorToRaw(ln.color));
      w.t(305, '}');
    }
    if (ver >= 1024) w.t(271, ld.attachmentDirection);
    w.t(303, '}');
  }
  if (ver >= 1024) {
    w.t(272, CP[272] ?? 9);
    w.t(273, CP[273] ?? 9);
  }
  w.t(301, '}');
  w.t(340, e.styleHandle && ctx.isLive(e.styleHandle) ? e.styleHandle.toUpperCase() : ctx.mleaderStandardH || '0');
  w.t(90, P[90] ?? 0);
  w.t(170, e.leaderLineType);
  w.t(91, cadColorToRaw(e.leaderLineColor));
  if (!w.h(341, e.leaderLineTypeHandle)) {
    const bb = ctx.ltypeH.get('BYBLOCK');
    if (bb) w.t(341, bb);
  }
  w.t(171, validLineweight(e.leaderLineWeight));
  w.t(290, e.landing ? 1 : 0);
  w.t(291, e.dogleg ? 1 : 0);
  w.t(41, fin(e.doglegLength));
  w.h(342, e.arrowHeadHandle);
  w.t(42, fin(e.arrowSize));
  w.t(172, e.contentType);
  w.t(343, e.textStyleHandle && ctx.isLive(e.textStyleHandle) ? e.textStyleHandle.toUpperCase() : stdText || '0');
  w.t(173, P[173] ?? 1);
  w.t(95, P[95] ?? 1);
  w.t(174, P[174] ?? 1);
  w.t(175, P[175] ?? 0);
  w.t(92, cadColorToRaw(e.textColor));
  w.t(292, e.textFrame ? 1 : 0);
  w.h(344, e.blockHandle);
  w.t(93, cadColorToRaw(e.blockColor));
  w.p3(10, e.blockScale);
  w.t(43, fin(e.blockRotation));
  w.t(176, e.blockConnection);
  w.t(293, P[293] ?? 0);
  if (e.blockAttributes) {
    for (const a of e.blockAttributes) {
      if (!ctx.isLive(a.attdefHandle)) continue;
      w.t(330, a.attdefHandle.toUpperCase());
      w.t(177, a.index);
      w.t(44, a.width);
      w.t(302, a.text);
    }
  }
  w.t(294, P[294] ?? 0);
  w.t(178, P[178] ?? 0);
  w.t(179, P[179] ?? 1);
  w.t(45, e.scale || 1);
  if (ver >= 1024) {
    w.t(271, P[271] ?? 0);
    w.t(272, P[272] ?? 9);
    w.t(273, P[273] ?? 9);
  }
  if (ver >= 1027) w.t(295, P[295] ?? 0);
}

/** 해치 호·타원 경계: 모델의 반시계 각도 → 파일 각도(시계 방향 경로는 보각) */
function edgeAngles(startAngle: number, endAngle: number, ccw: boolean): [number, number] {
  let s = startAngle * RAD2DEG;
  let e = endAngle * RAD2DEG;
  if (!ccw) {
    const s0 = 360 - e;
    const e0 = 360 - s;
    s = s0;
    e = e0;
  }
  return [s, e];
}

function writeEdge(w: TagOut, edge: HatchEdge): void {
  const ver = w.ctx.ver;
  switch (edge.type) {
    case 'line':
      w.t(72, 1);
      w.p2(10, edge.start);
      w.p2(11, edge.end);
      return;
    case 'arc': {
      w.t(72, 2);
      w.p2(10, edge.center);
      w.t(40, fin(edge.radius));
      const [s, e] = edgeAngles(edge.startAngle, edge.endAngle, edge.ccw);
      w.t(50, s);
      w.t(51, e);
      w.t(73, edge.ccw ? 1 : 0);
      return;
    }
    case 'ellipse': {
      w.t(72, 3);
      w.p2(10, edge.center);
      w.p2(11, edge.majorAxis);
      w.t(40, fin(edge.ratio, 1));
      const [s, e] = edgeAngles(edge.startAngle, edge.endAngle, edge.ccw);
      w.t(50, s);
      w.t(51, e);
      w.t(73, edge.ccw ? 1 : 0);
      return;
    }
    case 'spline': {
      const n = edge.controlPoints.length;
      let knots = edge.knots;
      if (knots.length !== n + edge.degree + 1) knots = clampedKnots(n, edge.degree);
      const rational = !!edge.weights && edge.weights.length === n;
      w.t(72, 4);
      w.t(94, edge.degree);
      w.t(73, rational ? 1 : 0);
      w.t(74, edge.periodic ? 1 : 0);
      w.t(95, knots.length);
      w.t(96, n);
      for (const k of knots) w.t(40, k);
      edge.controlPoints.forEach((p, i) => {
        w.p2(10, p);
        if (rational) w.t(42, edge.weights![i]!);
      });
      if (ver >= 1024) {
        const fit = edge.fitPoints ?? [];
        w.t(97, fit.length);
        for (const p of fit) w.p2(11, p);
        if (fit.length) {
          if (edge.startTangent) w.p2(12, edge.startTangent);
          if (edge.endTangent) w.p2(13, edge.endTangent);
        }
      }
      return;
    }
  }
}

function writePath(w: TagOut, p: HatchPath, mpolygon: boolean): void {
  const ctx = w.ctx;
  if (p.polyline) {
    w.t(92, p.flags | 2);
    const vs = p.polyline.verts;
    const nv = vertCount(vs);
    let bulge = false;
    for (let i = 0; i < nv && !bulge; i++) bulge = !!vs[i * 3 + 2];
    if (mpolygon) {
      w.t(73, p.polyline.closed ? 1 : 0);
      w.t(72, bulge ? 1 : 0);
    } else {
      w.t(72, bulge ? 1 : 0);
      w.t(73, p.polyline.closed ? 1 : 0);
    }
    w.t(93, nv);
    for (let i = 0; i < nv; i++) {
      w.p2(10, { x: vs[i * 3]!, y: vs[i * 3 + 1]! });
      if (bulge) w.t(42, vs[i * 3 + 2]!);
    }
  } else {
    w.t(92, p.flags & ~2);
    const edges = hatchEdges(p).filter((e) => e.type !== 'spline' || e.controlPoints.length > e.degree || (e.fitPoints?.length ?? 0) >= 2);
    w.t(93, edges.length);
    for (const e of edges) writeEdge(w, e);
  }
  if (!mpolygon) {
    const src = (p.sources ?? []).map((h) => h.toUpperCase()).filter((h) => ctx.isLive(h));
    w.t(97, src.length);
    for (const h of src) w.t(330, h);
  }
}

function writePatternLines(w: TagOut, e: HatchEntity): void {
  w.t(78, e.patternLines.length);
  for (const l of e.patternLines) {
    w.deg(53, l.angle);
    w.t(43, fin(l.base.x));
    w.t(44, fin(l.base.y));
    w.t(45, fin(l.offset.x));
    w.t(46, fin(l.offset.y));
    w.t(79, l.dashes.length);
    for (const d of l.dashes) w.t(49, d);
  }
}

function writeGradient(w: TagOut, e: HatchEntity, force: boolean): void {
  const g = e.gradient;
  if (!g && !force) return;
  w.t(450, g?.enabled ? 1 : 0);
  w.t(451, 0);
  w.t(460, g?.angle ?? 0);
  w.t(461, g?.shift ?? 0);
  w.t(452, g?.singleColor ? 1 : 0);
  w.t(462, g?.tint ?? 0);
  if (!g) {
    w.t(453, 0);
    w.t(470, '');
    return;
  }
  w.t(453, 2);
  for (const [i, c] of [g.color1, g.color2].entries()) {
    w.t(463, i);
    // 63 = 색 번호(720차): 색 번호로 고른 색에만 쓰고, 트루컬러는 421만(ezdxf gradient.py — 색 번호가 없으면 63을 뺀다). 트루컬러의 색 번호가
    // 가장 가까운 색 번호(앱의 트루컬러 꼴 — 읽기가 63 없으면 그 값을 준다)가 아니면 63으로 남긴다(DWG에서 연 색 번호 그대로)
    const idx = c.rgb === undefined || c.aci !== nearestAci(c.rgb & 0xffffff) ? c.aci : 0;
    if (idx > 0 && idx < 256) w.t(63, idx);
    // 421 = 그 색의 트루컬러 값(읽기는 rgb로 받음) — ACI만 있는 색은 그 ACI의 RGB(그리기 colorRgb와 같은 표). 0이면 검정이 된다
    w.t(421, (c.rgb ?? ACI_RGB[c.aci & 255] ?? 0) & 0xffffff);
  }
  w.t(470, g.name || 'LINEAR');
}

function writeHatch(w: TagOut, e: HatchEntity): void {
  const ver = w.ctx.ver;
  const mpoly = e.type === 'MPOLYGON';
  const solid = e.solid || e.patternName.toUpperCase() === 'SOLID';
  if (mpoly) {
    w.sub('AcDbMPolygon');
    w.t(70, 1);
    w.p3(10, { x: 0, y: 0, z: fin(e.elevation) });
    w.p3(210, e.extrusion ?? { x: 0, y: 0, z: 1 });
    w.t(2, e.patternName || (solid ? 'SOLID' : ''));
    w.t(71, solid ? 1 : 0);
  } else {
    w.sub('AcDbHatch');
    w.p3(10, { x: 0, y: 0, z: fin(e.elevation) });
    w.p3(210, e.extrusion ?? { x: 0, y: 0, z: 1 });
    w.t(2, e.patternName || (solid ? 'SOLID' : 'ANSI31'));
    w.t(70, solid ? 1 : 0);
    w.t(71, e.associative ? 1 : 0);
  }
  w.t(91, e.paths.length);
  for (const p of e.paths) writePath(w, p, mpoly);
  if (mpoly) {
    w.t(76, e.patternType);
    if (!solid) {
      w.deg(52, e.patternAngle);
      w.t(41, e.patternScale || 1);
      w.t(77, e.patternDouble ? 1 : 0);
    }
    w.t(73, 0);
    if (!solid) writePatternLines(w, e);
    if (ver >= 1018) w.t(63, e.fillColor?.aci ?? 256);
    w.p2(11, { x: 0, y: 0 });
    w.t(99, 0);
    if (ver >= 1018) writeGradient(w, e, true);
    return;
  }
  w.t(75, e.hatchStyle);
  w.t(76, e.patternType);
  if (!solid) {
    w.deg(52, e.patternAngle);
    w.t(41, e.patternScale || 1);
    w.t(77, e.patternDouble ? 1 : 0);
    writePatternLines(w, e);
  }
  if (e.pixelSize) w.t(47, e.pixelSize);
  w.t(98, e.seedPoints.length);
  for (const s of e.seedPoints) w.p2(10, s);
  if (ver >= 1018) writeGradient(w, e, false);
}

function writeFace(w: TagOut, e: Extract<Entity, { type: 'SOLID' | 'TRACE' | '3DFACE' }>): void {
  if (e.type === '3DFACE') {
    w.sub('AcDbFace');
    for (let i = 0; i < 4; i++) w.p3(10 + i, e.points[i]);
    if (e.invisibleEdges) w.t(70, e.invisibleEdges);
    return;
  }
  w.sub('AcDbTrace');
  for (let i = 0; i < 4; i++) w.p3(10 + i, e.points[i]);
  thickness(w, e);
  extrusion(w, e);
}

function writeImage(w: TagOut, e: ImageEntity, h: string): void {
  const ctx = w.ctx;
  const wipe = e.type === 'WIPEOUT';
  w.sub(wipe ? 'AcDbWipeout' : 'AcDbRasterImage');
  w.t(90, 0);
  w.p3(10, e.insert);
  w.p3(11, e.uVector);
  w.p3(12, e.vVector);
  w.p2(13, e.imageSize);
  if (wipe) w.t(340, '0');
  else if (!w.h(340, e.imageDef)) w.t(340, '0');
  w.t(70, e.displayFlags);
  w.t(280, e.clipping ? 1 : 0);
  w.t(281, e.brightness);
  w.t(282, e.contrast);
  w.t(283, e.fade);
  if (wipe) w.t(360, '0');
  else w.t(360, ctx.imageReactor.get(h) ?? '0');
  let clip = e.clipBoundary;
  let type = e.clipBoundaryType;
  if (clip.length < 2) {
    clip = [
      { x: -0.5, y: -0.5 },
      { x: e.imageSize.x - 0.5, y: e.imageSize.y - 0.5 },
    ];
    type = 1;
  }
  w.t(71, type === 2 ? 2 : 1);
  w.t(91, clip.length);
  for (const p of clip) w.p2(14, p);
  if (ctx.ver >= 1024) w.t(290, e.clipInverted ? 1 : 0);
}

function writeViewport(w: TagOut, e: ViewportEntity): void {
  const ctx = w.ctx;
  const ver = ctx.ver;
  if (w.r12) {
    w.p3(10, e.center);
    w.t(40, fin(e.width));
    w.t(41, fin(e.height));
    w.t(68, e.status);
    w.t(69, e.id);
    return;
  }
  w.sub('AcDbViewport');
  w.p3(10, e.center);
  w.t(40, fin(e.width));
  w.t(41, fin(e.height));
  w.t(68, e.status);
  w.t(69, e.id);
  w.p2(12, e.viewCenter);
  w.p2(13, e.snapBase);
  w.p2(14, e.snapSpacing);
  w.p2(15, e.gridSpacing);
  w.p3(16, e.viewDirection);
  w.p3(17, e.viewTarget);
  w.t(42, e.lensLength || 50);
  w.t(43, fin(e.frontClip));
  w.t(44, fin(e.backClip));
  w.t(45, fin(e.viewHeight));
  w.deg(50, e.snapAngle);
  w.deg(51, e.twistAngle);
  w.t(72, e.circleSides || 1000);
  for (const name of e.frozenLayers) {
    const lh = ctx.layerH.get(tableKey(name));
    if (lh) w.t(341, lh);
  }
  // 옛 판(MVIEW)에서 읽은 뷰포트는 AutoCAD처럼 빠른 확대 128을 빼고 0x8000을 더한다(143차)
  w.t(90, viewportFlagsR2000(e));
  w.h(340, e.clipBoundary);
  w.t(1, e.styleSheet ?? '');
  w.t(281, e.renderMode);
  w.t(71, e.ucsPerViewport ? 1 : 0);
  w.t(74, 0);
  w.p3(110, e.ucsOrigin ?? { x: 0, y: 0, z: 0 });
  w.p3(111, e.ucsXAxis ?? { x: 1, y: 0, z: 0 });
  w.p3(112, e.ucsYAxis ?? { x: 0, y: 1, z: 0 });
  w.t(79, e.ucsOrtho ?? 0);
  w.t(146, ucsElevationOf(e.ucsElevation));
  // 음영 플롯 방식(228차 — 읽은 1~3, 없거나 참조서 범위 밖이면 전처럼 0)
  if (ver >= 1018) w.t(170, viewportShadePlotOf(e.shadePlotMode));
  if (ver >= 1021) {
    w.t(61, gridMajorOf(e.gridMajor));
    writeLighting(w, e.lighting);
  }
}

/** 쓰기 한 번 동안 R13+ DWG에서 읽은 문서의 도면층 핸들(수) → 이름 */
const mviewLayers = new WeakMap<WriteContext, Map<number, string>>();

/**
 * R12 뷰포트의 읽은 MVIEW 묶음에서 동결 도면층(1003)을 읽을 때처럼 푼다(142차 — io/mview.ts r12ViewportXData가 모델과 견준다).
 * R13+ DWG에서 읽은 문서는 도면층 핸들이고 못 찾으면 없음(DWG 리더와 같게), 그 밖(R12 DXF·R12 DWG)은 이름 그대로
 */
function mviewLayerName(ctx: WriteContext): (v: string) => string | undefined {
  const doc = ctx.doc;
  if (doc.format !== 'dwg' || !doc.version.startsWith('AC10') || doc.version < 'AC1012') return (v) => v;
  let m = mviewLayers.get(ctx);
  if (!m) {
    m = new Map();
    for (const l of doc.layers.values()) if (l.handle) m.set(parseInt(l.handle, 16), l.name);
    mviewLayers.set(ctx, m);
  }
  const map = m;
  return (v) => map.get(parseInt(v, 16));
}

function writeMLine(w: TagOut, e: MLineEntity): void {
  const ctx = w.ctx;
  let sh = e.styleHandle && ctx.objByH.get(e.styleHandle.toUpperCase())?.obj.type === 'MLINESTYLE' ? e.styleHandle.toUpperCase() : undefined;
  sh ??= ctx.mlineStyleH.get(tableKey(e.styleName)) ?? ctx.mlineStandardH;
  const style = ctx.objByH.get(sh)?.obj as { name?: string; elements?: unknown[] } | undefined;
  w.sub('AcDbMline');
  w.t(2, style?.name ?? e.styleName ?? 'Standard');
  w.t(340, sh || '0');
  w.t(40, e.scale);
  w.t(70, e.justification);
  w.t(71, e.flags);
  w.t(72, e.vertices.length);
  const count = style?.elements?.length ?? e.elementCount;
  w.t(73, count);
  w.p3(10, e.startPoint);
  w.p3(210, e.normal);
  for (const v of e.vertices) {
    w.p3(11, v.position);
    w.p3(12, v.direction);
    w.p3(13, v.miter);
    for (let i = 0; i < count; i++) {
      const el = v.elements[i] ?? { params: [0, 0], fillParams: [] };
      w.t(74, el.params.length);
      for (const p of el.params) w.t(41, p);
      w.t(75, el.fillParams.length);
      for (const p of el.fillParams) w.t(42, p);
    }
  }
}

function writeUnderlay(w: TagOut, e: UnderlayEntity): void {
  w.sub('AcDbUnderlayReference');
  w.h(340, e.definition);
  w.p3(10, e.insert);
  w.t(41, fin(e.scale.x, 1));
  w.t(42, fin(e.scale.y, 1));
  w.t(43, fin(e.scale.z, 1));
  w.deg(50, e.rotation);
  extrusion(w, e);
  w.t(280, e.flags);
  w.t(281, e.contrast);
  w.t(282, e.fade);
  for (const p of e.clipBoundary) w.p2(11, p);
}

/** ACAD_TABLE: 블록 참조 부분은 모델에서, 표 자료는 원본 태그(같은 형식 계열일 때) 또는 모델 값으로 */
function writeTable(w: TagOut, e: TableEntity): void {
  const ctx = w.ctx;
  const ver = ctx.ver;
  w.sub('AcDbBlockReference');
  w.t(2, e.block);
  w.p3(10, e.insert);
  if (e.scale.x !== 1) w.t(41, e.scale.x);
  if (e.scale.y !== 1) w.t(42, e.scale.y);
  if (e.scale.z !== 1) w.t(43, e.scale.z);
  if (e.rotation) w.deg(50, e.rotation);
  extrusion(w, e);
  const style = e.tableStyle && ctx.objByH.get(e.tableStyle.toUpperCase())?.obj.type === 'TABLESTYLE' ? e.tableStyle.toUpperCase() : ctx.tableStyleStandardH;
  const blockRec = ctx.blockByKey.get(tableKey(e.block))?.recH ?? '0';
  const fam = (n: number) => (n >= 1021 ? 2 : 1);
  const rawFam = e.rawVersion ? fam(Number(e.rawVersion.slice(2))) : 0;
  if (e.raw && rawFam === fam(ver) && rawTagsValid(e.raw)) {
    const i = e.raw.findIndex((t) => t.code === 100 && String(t.value).trim() === 'AcDbTable');
    if (i >= 0) {
      let sawStyle = false;
      let sawBlock = false;
      let sawVer = false;
      for (let k = i; k < e.raw.length; k++) {
        const t = e.raw[k]!;
        if (t.code === 342 && !sawStyle) {
          sawStyle = true;
          w.t(342, style || '0');
        } else if (t.code === 343 && !sawBlock) {
          sawBlock = true;
          w.t(343, blockRec);
        } else if (t.code === 280 && k === i + 1) {
          sawVer = true;
          if (ver >= 1024) w.t(280, t.value);
        } else w.raw([t]);
        if (k === i && ver >= 1024 && e.raw[i + 1]?.code !== 280) {
          w.t(280, 0);
          sawVer = true;
        }
      }
      void sawVer;
      return;
    }
  }
  // 원본 태그가 없거나 다른 형식 계열: 셀 배치(병합·정렬·셀 서식)로 만든다(io/tablecells.ts)
  const lay = tableCellsOut(e, ctx.doc);
  w.raw(acdbTableTags(lay, { style: style || '0', blockRec, direction: e.direction, ver, styleOk: (n) => ctx.styleH.has(tableKey(n)) }));
  // 한도를 넘어 셀 없는 표로 둔 표: 같은 형식 계열이면 위의 원본 태그로 셀이 남지만 여기서는 빠진다
  if (!(lay.rows * lay.cols > 0)) ctx.warn('table.cells_dropped', '행과 열이 너무 많은 표(ACAD_TABLE)는 이 버전으로 쓰지 못해 셀 내용 없이 그림만 남겼습니다.');
  // 앱 표(셀 서식을 아는 표)는 잃는 것이 없다. AutoCAD 표를 다른 형식 계열로 옮기면 테두리 재지정 등이 빠지고,
  // 셀 서식을 모르는 표는 기본 셀이 된다.
  if (!lay.style && lay.rows * lay.cols > 0)
    ctx.warn('table.synthesized', lay.known ? '표(ACAD_TABLE)를 다른 형식 계열로 옮기며 병합·정렬·셀 서식만 남겼습니다(테두리 재지정 등은 빠짐, 그림 블록은 그대로).' : '표(ACAD_TABLE) 셀 서식을 알 수 없어 기본 셀로 썼습니다(그림 블록은 그대로).');
}

// ---------------------------------------------------------------------------

/** 객체 하나(딸린 레코드 포함)를 쓴다. */
export function writeEntity(s: TagSink, e: Entity, ctx: WriteContext, owner: string, paper: boolean): void {
  const w = new TagOut(s, ctx);
  const h = ctx.hOf(e);
  const r12 = w.r12;
  let type: string = e.type;
  let xdata = xdataOf(e, ctx);
  // 727차: 그 판보다 새 종류의 같은 판 원본 태그(그림 포함) — 고치지 않았으면 그대로(wconvert.ts가 바꾸지 않았다)
  const kept = e.dxfRaw && ctx.keptRaw(e);
  if (kept) {
    ctx.countType(kept.type);
    common(w, kept.type, h, owner, e, paper, kept.graphics);
    w.raw(kept.tags);
    writeXData(w, xdata, e.type === 'ACAD_TABLE');
    return;
  }
  switch (e.type) {
    case 'DIMENSION':
      type = e.subtype ?? 'DIMENSION';
      break;
    case 'SPLINE':
      if (e.helix && ctx.ver >= 1021) type = 'HELIX';
      break;
    case 'UNKNOWN':
      type = e.originalType;
      break;
    case 'VIEWPORT':
      // R12는 보기 정보를 ACAD MVIEW 묶음에 쓴다: 읽은 묶음은 모델과 다른 칸만 고치고, 없으면 모델로 만든다(142차)
      if (r12) xdata = r12ViewportXData(xdata, e, mviewLayerName(ctx));
      break;
  }
  ctx.countType(type);
  common(w, type, h, owner, e, paper);
  switch (e.type) {
    case 'LINE':
      w.sub('AcDbLine');
      thickness(w, e);
      w.p3(10, e.start);
      w.p3(11, e.end);
      extrusion(w, e);
      break;
    case 'POINT':
      w.sub('AcDbPoint');
      w.p3(10, e.position);
      thickness(w, e);
      extrusion(w, e);
      if (e.angle) w.deg(50, e.angle);
      break;
    case 'CIRCLE':
      w.sub('AcDbCircle');
      thickness(w, e);
      w.p3(10, e.center);
      w.t(40, fin(e.radius));
      extrusion(w, e);
      break;
    case 'ARC':
      w.sub('AcDbCircle');
      thickness(w, e);
      w.p3(10, e.center);
      w.t(40, fin(e.radius));
      extrusion(w, e);
      w.sub('AcDbArc');
      w.deg(50, e.startAngle);
      w.deg(51, e.endAngle);
      break;
    case 'ELLIPSE': {
      // 단축이 더 길면 축을 바꾸고 비는 1E-6~1로(DWG 쓰기와 같은 한 곳 — 731차 io/mlexplode.ts ellipseForWrite)
      const el = ellipseForWrite(e);
      w.sub('AcDbEllipse');
      w.p3(10, e.center);
      w.p3(11, el.majorAxis);
      w.p3(210, e.extrusion ?? { x: 0, y: 0, z: 1 });
      w.t(40, el.ratio);
      w.t(41, fin(el.startParam));
      w.t(42, fin(el.endParam, TAU));
      break;
    }
    case 'LWPOLYLINE':
      writeLwPolyline(w, e);
      break;
    case 'POLYLINE':
      writePolylineHead(w, e);
      writeXData(w, xdata);
      writeVertices(w, e, h, paper);
      return;
    case 'SPLINE':
      writeSpline(w, e);
      break;
    case 'XLINE':
    case 'RAY':
      w.sub(e.type === 'XLINE' ? 'AcDbXline' : 'AcDbRay');
      w.p3(10, e.base);
      w.p3(11, e.direction);
      break;
    case 'TEXT':
      writeText(w, e);
      break;
    case 'ATTRIB':
    case 'ATTDEF':
      writeAttrib(w, e as AttribEntity);
      break;
    case 'MTEXT':
      writeMText(w, e);
      break;
    case 'INSERT': {
      writeInsert(w, e);
      writeXData(w, xdata);
      if (e.attribs.length) {
        for (const a of e.attribs) {
          const ah = ctx.hOf(a);
          const aw = new TagOut(s, ctx);
          ctx.countType('ATTRIB');
          common(aw, 'ATTRIB', ah, h, a, paper);
          writeAttrib(aw, { ...a, type: 'ATTRIB' });
          writeXData(aw, xdataOf(a, ctx));
        }
        seqend(w, h, e.layer, paper);
      }
      return;
    }
    case 'DIMENSION':
      writeDimension(w, e, e.block || '*D');
      break;
    case 'LEADER':
      writeLeader(w, e);
      break;
    case 'MULTILEADER':
      writeMLeader(w, e);
      break;
    case 'HATCH':
    case 'MPOLYGON':
      writeHatch(w, e);
      break;
    case 'SOLID':
    case 'TRACE':
    case '3DFACE':
      writeFace(w, e);
      break;
    case 'IMAGE':
    case 'WIPEOUT':
      writeImage(w, e, h);
      break;
    case 'VIEWPORT':
      writeViewport(w, e);
      break;
    case 'MLINE':
      writeMLine(w, e);
      break;
    case 'TOLERANCE':
      w.sub('AcDbFcf');
      w.t(3, ctx.dimStyleName(e.dimStyle));
      w.p3(10, e.insert);
      w.t(1, e.text);
      extrusion(w, e);
      w.p3(11, e.direction);
      break;
    case 'SHAPE':
      w.sub('AcDbShape');
      thickness(w, e);
      w.p3(10, e.insert);
      w.t(40, e.size || 1);
      if (e.name) w.t(2, e.name);
      else w.t(70, e.shapeNumber ?? 0);
      if (e.rotation) w.deg(50, e.rotation);
      if (e.widthFactor !== 1 && e.widthFactor > 0) w.t(41, e.widthFactor);
      if (e.oblique) w.deg(51, e.oblique);
      extrusion(w, e);
      break;
    case 'ACAD_TABLE':
      writeTable(w, e);
      break;
    case 'MESH': {
      w.sub('AcDbSubDMesh');
      w.t(71, 2);
      w.t(72, 0);
      w.t(91, e.subdivision);
      const faces = meshFaces(e);
      const edges = meshEdges(e);
      w.t(92, meshVertexCount(e));
      for (const v of meshVertices(e)) w.p3(10, v);
      const size = faces.reduce((a, f) => a + f.length + 1, 0);
      w.t(93, size);
      for (const f of faces) {
        w.t(90, f.length);
        for (const i of f) w.t(90, i);
      }
      w.t(94, edges.length);
      for (const [a, b] of edges) {
        w.t(90, a);
        w.t(90, b);
      }
      w.t(95, edges.length);
      for (let i = 0; i < edges.length; i++) w.t(140, 0);
      w.t(90, 0);
      break;
    }
    case 'PDFUNDERLAY':
    case 'DWFUNDERLAY':
    case 'DGNUNDERLAY':
      writeUnderlay(w, e);
      break;
    case 'UNKNOWN':
      if (e.raw) w.raw(e.raw);
      break;
    case 'OLE2FRAME':
    case 'OLEFRAME':
      // 원본 태그의 모서리(10·11)는 옮기거나 늘인 지금 자리로 바꿔 쓴다
      if (e.raw) w.raw(oleRaw(e.raw, e.upperLeft, e.lowerRight));
      else if (e.ole) w.raw(oleTags(e, e.ole));
      break;
    default: {
      const a = e as AcisEntity;
      if (a.raw) w.raw(a.raw);
    }
  }
  writeXData(w, xdata, e.type === 'ACAD_TABLE');
}

/**
 * 객체 하나의 태그(딸린 VERTEX·ATTRIB·SEQEND 포함). 부분 저장용.
 * e는 문서의 객체(쓰기 버전에 맞춰 바꿔야 하면 바꾼 객체들을 차례로 쓴다) 또는 WriteContext가 정한 객체다.
 * owner를 주지 않으면 담은 블록의 블록 레코드 핸들을 찾는다.
 */
export function entityTags(e: Entity, ctx: WriteContext, owner?: string, paper?: boolean): RawTag[] {
  const sink = new CollectSink();
  const list = ctx.converted.get(e) ?? [e];
  for (const x of list) {
    let own = owner;
    let ps = paper;
    if (own === undefined || ps === undefined) {
      const pb = ctx.blocks.find((b) => b.entities.includes(x)) ?? ctx.blocks.find((b) => b.def.entities.includes(e));
      own ??= pb?.recH ?? ctx.model.recH;
      ps ??= pb ? pb.kind === 'active' || pb.kind === 'paper' : false;
    }
    writeEntity(sink, x, ctx, own, ps);
  }
  return sink.tags;
}

/**
 * DWG에서 읽은 OLE2FRAME → DXF 태그(73차). 같은 도면을 AutoCAD가 쓴 DWG·DXF 짝(TS1)에서 자료(310)는 DWG 자료와 같은 바이트이고,
 * DWG의 mode·끝 RC가 72·73, 70·71은 둘 다 2(DWG flags도 2 — 표본 OLE 11개 모두)였다. 모서리는 지금 자리(옮겼으면 옮긴 자리 — 자료 머리도)
 */
function oleTags(e: Ole2FrameEntity, o: NonNullable<Ole2FrameEntity['ole']>): RawTag[] {
  const p = (c: number, v: Vec3): RawTag[] => [
    { code: c, value: v.x },
    { code: c + 10, value: v.y },
    { code: c + 20, value: v.z },
  ];
  const tags: RawTag[] = [
    { code: 100, value: 'AcDbOle2Frame' },
    { code: 70, value: 2 },
    { code: 3, value: 'OLE' },
    ...p(10, e.upperLeft),
    ...p(11, e.lowerRight),
    { code: 71, value: o.flags },
    { code: 72, value: o.mode },
    { code: 73, value: o.tail },
    { code: 90, value: o.data.length },
  ];
  // 자료 머리의 모서리도 지금 자리로(DWG에는 위치가 자료 안에만 있다)
  for (const c of hexChunks(oleDataAt(o.data, e.upperLeft, e.lowerRight))) tags.push({ code: 310, value: c });
  tags.push({ code: 1, value: 'OLE' });
  return tags;
}

/** OLE2FRAME 원본 태그에서 첫 10/20/30·11/21/31(왼쪽 위·오른쪽 아래 모서리)을 지금 값으로 */
function oleRaw(raw: RawTag[], a: Vec3, b: Vec3): RawTag[] {
  const done = new Set<number>();
  return raw.map((t) => {
    const axis = t.code === 10 || t.code === 11 ? 0 : t.code === 20 || t.code === 21 ? 1 : t.code === 30 || t.code === 31 ? 2 : -1;
    if (axis < 0 || done.has(t.code)) return t;
    done.add(t.code);
    const p = t.code % 10 === 0 ? a : b;
    return { code: t.code, value: axis === 0 ? p.x : axis === 1 ? p.y : p.z };
  });
}

/** VIEWPORT·VPORT의 기본 조명(R2007+ — 793차): 읽은 값, 없으면 새 뷰포트의 값 */
export function writeLighting(w: TagOut, l: DefaultLighting = PLAIN_LIGHTING): void {
  w.t(292, l.on ? 1 : 0);
  w.t(282, l.type);
  w.t(141, l.brightness);
  w.t(142, l.contrast);
  w.t(63, l.ambient.aci);
  if (l.ambient.rgb !== undefined) w.t(421, l.ambient.rgb & 0xffffff);
  if (l.ambient.name) w.t(431, l.ambient.name);
}
