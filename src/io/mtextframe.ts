/**
 * R2018 전 판의 여러 줄 문자 틀(Text Frame, DXF 90의 16 — 716차). DXF·DWG의 읽기(읽은 직후 한 번)와 쓰기가 함께 쓴다.
 *
 * 틀은 R2018부터 MTEXT의 칸이고, 그 전 판은 AutoCAD가 닫힌 LWPOLYLINE을 따로 만들어 MTEXT의 ACAD 확장 자료가 그 핸들을 가리킨다:
 *
 *   1000 ACAD_MTEXT_TEXT_BORDERS_BEGIN  1070 80 1070 16(틀)  1070 46 1040 배율  1070 81 1070 1  1070 5 1005 폴리선 핸들
 *   1000 ACAD_MTEXT_TEXT_BORDERS_END
 *
 * 근거: ezdxf 「MTEXT Internals」(Text Frame), 공개된 R2013 DXF(ezdxf mtext_text_frame.dxf)·R2010 DXF(dxfio acad/mtexts-r2010.dxf)의 글 — MTEXT와 폴리선 짝 셋.
 * - 폴리선은 MTEXT 바로 뒤, 같은 도면층·색, 정점 넷(왼쪽 위 → 왼쪽 아래 → 오른쪽 아래 → 오른쪽 위), 확장 자료·반응자 없음.
 * - 자리는 글 상자에서 (배율 − 1) × 문자 높이만큼 사방으로 나간 사각형(높이 1 배율 1.5 → 0.5, 높이 1.5 → 0.75 — text/layout.ts와 같은 셈).
 * - 90의 16은 R2013 DXF에만 함께 있고, R2010 이하는 배경 비트만 쓴다(틀만이면 90이 없다).
 * 여러 단 문자의 틀은 단마다 어떻게 남기는지 확인하지 못해 확장 자료 없이 폴리선만 그리고 알린다(FRAME_AS_POLYLINE).
 */
import type { CadDocument, Entity, LwPolylineEntity, MTextEntity, TextStyle, Vec3, XData, XDataItem } from '../core/model';
import { normalizeHandle } from '../core/model';
import { packLw } from '../core/lwpoly';
import { wcsToOcs } from '../edit/geom/ocs';
import { columnXDataOf, hasDefinedHeight, mtextColumnSets, readColumnXData, withColumnXData } from '../edit/util/mtextcols';
import { TextEngine } from '../text/layout';
import { withoutRoundTripXData } from './dwg/xdata';

const BEGIN = 'ACAD_MTEXT_TEXT_BORDERS_BEGIN';
const END = 'ACAD_MTEXT_TEXT_BORDERS_END';

/** 여러 단 문자의 틀을 이어지지 않은 폴리선으로 쓴 경고(저장 전 확인에 나온다) */
export const FRAME_AS_POLYLINE = 'R2018 이전 버전에는 여러 단 문자의 문자 틀을 문자와 이어지지 않은 폴리선으로 썼습니다.';

interface FrameGroup {
  /** ACAD 자료 안의 자리와 길이 */
  at: number;
  len: number;
  scale: number;
  handles: string[];
}

const acadOf = (xdata: readonly XData[] | undefined): XData | undefined => xdata?.find((x) => x.app.toUpperCase() === 'ACAD');

function frameGroupOf(xdata: readonly XData[] | undefined): FrameGroup | null {
  const items = acadOf(xdata)?.items;
  if (!items) return null;
  const at = items.findIndex((i) => i.code === 1000 && i.value === BEGIN);
  const end = at < 0 ? -1 : items.findIndex((i, k) => k > at && i.code === 1000 && i.value === END);
  if (end < 0) return null;
  const g: FrameGroup = { at, len: end - at + 1, scale: 1.5, handles: [] };
  for (let i = at + 1; i + 1 < end; i += 2) {
    const v = items[i + 1]!;
    if (items[i]!.code !== 1070) return null;
    if (items[i]!.value === 46 && v.code === 1040 && Number(v.value) > 0) g.scale = Number(v.value);
    else if (items[i]!.value === 5 && v.code === 1005) g.handles.push(normalizeHandle(String(v.value)));
  }
  return g;
}

/** 틀 묶음을 뺀(handle이 없을 때) 또는 다시 만든 확장 자료. 다른 앱·다른 ACAD 항목은 그대로 */
function withFrameXData(xdata: readonly XData[] | undefined, frame?: { scale: number; handle: string }): XData[] | undefined {
  const x = acadOf(xdata);
  const g = frameGroupOf(xdata);
  const items: XDataItem[] = !x ? [] : g ? [...x.items.slice(0, g.at), ...x.items.slice(g.at + g.len)] : [...x.items];
  if (frame) {
    const i16 = (value: number): XDataItem => ({ code: 1070, value });
    items.push({ code: 1000, value: BEGIN }, i16(80), i16(16), i16(46), { code: 1040, value: frame.scale }, i16(81), i16(1), i16(5), { code: 1005, value: frame.handle }, { code: 1000, value: END });
  }
  const out = (xdata ?? []).flatMap((d) => (d !== x ? [d] : items.length ? [{ ...d, items }] : []));
  if (!x && items.length) out.push({ app: 'ACAD', items });
  return out.length ? out : undefined;
}

/** 문자 평면의 축(WCS 단위 벡터): 가로 = 방향, 법선 = extrusion */
function axes(e: MTextEntity): { x: Vec3; y: Vec3 } {
  const n = e.extrusion ?? { x: 0, y: 0, z: 1 };
  const d = e.direction ?? { x: Math.cos(e.rotation), y: Math.sin(e.rotation), z: 0 };
  const l = Math.hypot(d.x, d.y, d.z ?? 0) || 1;
  const x = { x: d.x / l, y: d.y / l, z: (d.z ?? 0) / l };
  const k = Math.hypot(n.x, n.y, n.z) || 1;
  return { x, y: { x: (n.y * x.z - n.z * x.y) / k, y: (n.z * x.x - n.x * x.z) / k, z: (n.x * x.y - n.y * x.x) / k } };
}

let fallback: TextEngine | null = null;

/** 틀을 그리는 폴리선(핸들 없음). 같은 도면층·색·선 특성 */
export function framePolyline(e: MTextEntity, style: TextStyle | undefined, text: TextEngine = (fallback ??= new TextEngine(null))): LwPolylineEntity | null {
  const lay = text.layoutMText({
    text: e.text,
    height: e.height,
    width: e.width,
    attachment: e.attachment,
    lineSpacingStyle: e.lineSpacingStyle,
    lineSpacingFactor: e.lineSpacingFactor,
    style,
    columns: e.columns && e.columns.count > 1 ? e.columns : undefined,
    rectHeight: e.rectHeight,
    background: { scale: e.backgroundScale },
    frame: true,
  });
  const box = lay.background;
  if (!box || !box.every(Number.isFinite)) return null;
  const [x0, y0, x1, y1] = box;
  const ax = axes(e);
  const at = (x: number, y: number): Vec3 =>
    wcsToOcs({ x: e.insert.x + ax.x.x * x + ax.y.x * y, y: e.insert.y + ax.x.y * x + ax.y.y * y, z: (e.insert.z ?? 0) + ax.x.z * x + ax.y.z * y }, e.extrusion);
  const ps = [at(x0, y1), at(x0, y0), at(x1, y0), at(x1, y1)];
  const pl: LwPolylineEntity = {
    type: 'LWPOLYLINE',
    handle: '',
    layer: e.layer,
    linetype: e.linetype,
    color: e.color,
    lineweight: e.lineweight,
    ltscale: e.ltscale,
    transparency: e.transparency,
    ...packLw(ps.map((p) => ({ x: p.x, y: p.y, bulge: 0, startWidth: 0, endWidth: 0 }))),
    closed: true,
    plinegen: false,
    constantWidth: 0,
    elevation: ps[0]!.z,
  };
  if (e.owner) pl.owner = e.owner;
  if (e.extrusion) pl.extrusion = e.extrusion;
  if (e.invisible) pl.invisible = true;
  if (e.paperSpace) pl.paperSpace = true;
  return pl;
}

/** 틀이 있는 MTEXT를 R2018 전 판의 짝으로: 폴리선 핸들을 이은 문자. linked가 거짓이면(여러 단) 잇지 않는다 */
export function withFrameLink(e: MTextEntity, handle: string | null): MTextEntity {
  const xdata = withFrameXData(e.xdata, handle ? { scale: e.backgroundScale || 1.5, handle } : undefined);
  const out: MTextEntity = { ...e };
  if (xdata) out.xdata = xdata;
  else delete out.xdata;
  return out;
}

/**
 * 폴리선이 이 문자의 틀 그대로인지: 같은 도면층·색의 닫힌 네모이고 더해진 것(확장 자료·사전·폭·두께)이 없으며, 부착점 쪽 변이 틀이 있을 자리에 있다.
 * 글자 폭은 글꼴마다 다르므로 삽입점이 정하는 변(가운데 부착이면 가운데)만 문자 높이의 반 안에서 견준다. 옛 판에서 사용자가 옮기거나 고친 틀은 따로 둔다
 */
function isFrameOf(e: MTextEntity, scale: number, p: LwPolylineEntity): boolean {
  // 트루컬러를 남기는 왕복 묶음(R2000 DWG의 RTTcAl)은 더해진 것이 아니다
  if (withoutRoundTripXData(p.xdata, false)?.length || p.xdict || p.widths || p.constantWidth || p.thickness || !p.closed || p.verts.length !== 12) return false;
  if (p.layer !== e.layer || p.color.aci !== e.color.aci || p.color.rgb !== e.color.rgb) return false;
  const ax = axes(e);
  const o = wcsToOcs(e.insert, e.extrusion);
  const dx = wcsToOcs(ax.x, e.extrusion);
  const dy = wcsToOcs(ax.y, e.extrusion);
  const us: number[] = [];
  const vs: number[] = [];
  for (let i = 0; i < 12; i += 3) {
    if (p.verts[i + 2]) return false;
    const x = p.verts[i]! - o.x;
    const y = p.verts[i + 1]! - o.y;
    us.push(x * dx.x + y * dx.y);
    vs.push(x * dy.x + y * dy.y);
  }
  const tol = e.height / 2;
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  // 네 정점이 모두 그 상자의 모서리(문자 방향과 나란한 네모)
  const eps = 1e-6 * Math.max(1, u1 - u0, v1 - v0);
  const corner = (a: number, lo: number, hi: number): boolean => a - lo < eps || hi - a < eps;
  if (!us.every((u) => corner(u, u0, u1)) || !vs.every((v) => corner(v, v0, v1))) return false;
  const gap = (scale - 1) * e.height;
  const a = (e.attachment >= 1 && e.attachment <= 9 ? e.attachment : 1) - 1;
  const u = a % 3 === 0 ? u0 + gap : a % 3 === 1 ? (u0 + u1) / 2 : u1 - gap;
  const v = a < 3 ? v1 - gap : a < 6 ? (v0 + v1) / 2 : v0 + gap;
  return Math.abs(u) <= tol && Math.abs(v) <= tol;
}

/**
 * 읽은 직후 한 번(R2018 전 판 — 묶음이 있는 문자만): 틀 폴리선을 문자에 합쳐 한 객체로(AutoCAD R2018과 같은 모양), 폴리선은 문서에서 뺀다.
 * 합칠 수 없는 틀(고친 폴리선·여러 단)은 폴리선이 그리므로 문자의 틀 비트만 꺼 둘로 그리지 않게 한다. 폴리선이 없으면 파일의 비트 그대로 둔다
 */
export function restoreMTextFrames(doc: CadDocument): void {
  for (const b of doc.blocks.values()) {
    let byHandle: Map<string, Entity> | null = null;
    const gone = new Set<Entity>();
    for (const e of b.entities) {
      if (e.type !== 'MTEXT' || !e.xdata) continue;
      const g = frameGroupOf(e.xdata);
      if (!g) continue;
      byHandle ??= new Map(b.entities.map((x) => [normalizeHandle(x.handle), x]));
      const found = g.handles.map((h) => byHandle!.get(h)).filter((x): x is LwPolylineEntity => x?.type === 'LWPOLYLINE');
      if (!found.length) continue;
      const c = readColumnXData(e);
      const single = !c?.links && !((c?.info?.count ?? 0) > 1);
      const p = found[0]!;
      if (!single || g.handles.length !== 1 || gone.has(p) || !isFrameOf(e, g.scale, p)) {
        e.backgroundFlags &= ~16;
        continue;
      }
      e.backgroundFlags |= 16;
      e.backgroundScale = g.scale;
      const xdata = withFrameXData(e.xdata);
      if (xdata) e.xdata = xdata;
      else delete e.xdata;
      gone.add(p);
      doc.entityIndex.delete(p.handle);
    }
    if (gone.size) b.entities = b.entities.filter((x) => !gone.has(x));
  }
}

/** 읽은 직후 한 번(R2007 전 판): 확장 자료의 정한 높이 → 칸(여러 단 묶음의 단은 그대로 — 단 객체의 자료다) */
export function restoreDefinedHeights(doc: CadDocument): void {
  if (!(doc.version < 'AC1021')) return;
  let sets: Map<string, string[]> | null = null;
  for (const b of doc.blocks.values()) {
    for (const e of b.entities) {
      if (e.type !== 'MTEXT' || !e.xdata || e.rectHeight) continue;
      const c = columnXDataOf(e.xdata);
      if (!c || c.info || c.links || !hasDefinedHeight(c.definedHeight)) continue;
      sets ??= mtextColumnSets(doc);
      if (sets.has(e.handle)) continue;
      e.rectHeight = c.definedHeight;
      const x = withColumnXData(e.xdata, null);
      if (x) e.xdata = x;
      else delete e.xdata;
    }
  }
}
