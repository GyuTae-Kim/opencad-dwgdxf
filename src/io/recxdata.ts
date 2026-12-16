/**
 * 모델 칸이 있는데 파일에는 확장 자료로 적는 표 레코드 값(715차 — DXF·DWG 리더와 쓰기가 함께 쓰는 한 곳).
 * - R2000·R2004의 R2007 치수 변수(ACAD_DSTYLE_… — core/dimvars.ts DIM_OLD_XDATA)와 블록 단위(ACAD 「DesignCenter Data」 — DXF 참조서 BLOCK_RECORD):
 *   그 판에 칸이 없어 AutoCAD가 확장 자료로 남기는 것(716차). 읽을 때 칸으로 옮기고(restoreOldRecords) 쓸 때 다시 만든다(dimStyleXData·blockUnitsXData)
 * - 도면층 투명도: AcCmTransparency 1071(0x02000000 | 불투명도)
 * - 도면층 설명: AcAecLayerStandard 둘째 1000
 * - 문자 스타일의 트루타입 글꼴 이름·플래그: ACAD 첫 1000·1071(DXF 참조서 STYLE)
 * 편집은 모델 칸만 바꾸므로(레코드의 확장 자료는 파일에서 읽은 그대로) 쓸 때 견주어 다르면 새로 만든다. 전에는 DWG 쓰기가 확장 자료가 있으면 그대로 써
 * 바꾼 투명도·글꼴이 저장되지 않고 설명은 아예 쓰지 않았으며, DXF 쓰기도 트루타입에서 SHX로 바꾼 글꼴은 옛 이름을 남겼다.
 */
import { decodeCadEscapes } from '../core/codepage';
import { DIM_OLD_XDATA, DIM_VAR_DEFAULTS } from '../core/dimvars';
import type { BlockRecord, CadDocument, DimStyle, Layer, TextStyle, XData, XDataItem } from '../core/model';
import { tableKey } from '../core/model';
import { xdataVars } from '../edit/dim/vars';

const TRANSPARENCY = 'AcCmTransparency';
const DESCRIPTION = 'AcAecLayerStandard';

const find = (list: XData[] | undefined, app: string): XData | undefined => list?.find((x) => x.app.toUpperCase() === app.toUpperCase());

/** 그 앱의 자료를 바꾼(items) 또는 지운(null) 목록 — 다른 앱은 그대로, 바꾼 앱은 끝에 */
function withApp(list: XData[] | undefined, app: string, items: XData['items'] | null): XData[] | undefined {
  const out = (list ?? []).filter((x) => x.app.toUpperCase() !== app.toUpperCase());
  if (items?.length) out.push({ app, items });
  return out.length ? out : undefined;
}

/** 확장 자료의 도면층 불투명도 0~255(값이 없거나 「값 있음」 비트가 없으면 undefined) */
function transparencyOf(xdata: XData[] | undefined): number | undefined {
  const v = find(xdata, TRANSPARENCY)?.items.find((i) => i.code === 1071)?.value;
  const n = v === undefined ? 0 : Number(v) >>> 0;
  return n & 0x02000000 ? n & 0xff : undefined;
}

const strings = (x: XData | undefined): string[] => x?.items.filter((i) => i.code === 1000).map((i) => String(i.value)) ?? [];

/** 읽기: 도면층 확장 자료 → 투명도·설명 칸 */
export function readLayerXData(l: Layer): void {
  const t = transparencyOf(l.xdata);
  if (t !== undefined) l.transparency = t;
  const d = strings(find(l.xdata, DESCRIPTION))[1];
  if (d) l.description = decodeCadEscapes(d);
}

/** 쓰기: 투명도·설명 칸과 맞춘 도면층 확장 자료(이미 맞으면 받은 배열 그대로) */
export function layerXData(l: Layer): XData[] | undefined {
  let xdata = l.xdata;
  const t = l.transparency;
  if (t >= 0 && t <= 255 && (transparencyOf(xdata) ?? 255) !== t) xdata = withApp(xdata, TRANSPARENCY, t === 255 ? null : [{ code: 1071, value: (0x02000000 | t) | 0 }]);
  const d = l.description ?? '';
  if (d !== decodeCadEscapes(strings(find(xdata, DESCRIPTION))[1] ?? '')) xdata = withApp(xdata, DESCRIPTION, d ? [{ code: 1000, value: '' }, { code: 1000, value: d }] : null);
  return xdata;
}

/** 읽기: 문자 스타일 확장 자료 → 트루타입 글꼴 이름·플래그 칸 */
export function readStyleXData(s: TextStyle): void {
  const items = find(s.xdata, 'ACAD')?.items;
  const fam = items?.find((i) => i.code === 1000)?.value;
  if (typeof fam === 'string' && fam) s.fontFamily = decodeCadEscapes(fam);
  const fl = items?.find((i) => i.code === 1071)?.value;
  if (typeof fl === 'number') s.fontFlags = fl;
}

/**
 * 쓰기: 트루타입 글꼴 칸과 맞춘 문자 스타일 확장 자료(이미 맞으면 받은 배열 그대로).
 * 글꼴 이름이 없으면(SHX로 바꾼 스타일) 옛 이름·플래그를 뺀다 — 남기면 다시 열 때 그 트루타입이 글꼴 파일(3)을 이긴다.
 */
export function styleXData(s: TextStyle): XData[] | undefined {
  const items = find(s.xdata, 'ACAD')?.items ?? [];
  const fi = items.findIndex((i) => i.code === 1000);
  const li = items.findIndex((i) => i.code === 1071);
  const want = s.fontFamily ?? '';
  const cur = fi >= 0 ? decodeCadEscapes(String(items[fi]!.value)) : '';
  if (cur === want && (!want || s.fontFlags === undefined || (li >= 0 && Number(items[li]!.value) === s.fontFlags))) return s.xdata;
  const rest = items.filter((_, i) => i !== fi && i !== li);
  return withApp(s.xdata, 'ACAD', want ? [{ code: 1000, value: want }, { code: 1071, value: s.fontFlags ?? 34 }, ...rest] : rest);
}

// ---------------------------------------------------------------------------
// R2000·R2004: R2007에 생긴 치수 변수·블록 단위(716차)
// ---------------------------------------------------------------------------

const DIM_OLD_APPS = new Set(Object.values(DIM_OLD_XDATA).map(([app]) => app));

/**
 * R2000·R2004로 쓸 치수 스타일의 확장 자료: 기본값이 아닌 R2007 변수마다 묶음 하나(기본값이면 묶음을 뺀다 — AutoCAD도 두지 않는다).
 * 선종류는 ltype이 준 핸들로 적고, 없는 선종류면 두지 않는다. 바뀔 것이 없으면 받은 배열 그대로
 */
export function dimStyleXData(d: DimStyle, ltype: (name: string) => string | undefined): XData[] | undefined {
  const add: XData[] = [];
  for (const [name, [app, mark, code]] of Object.entries(DIM_OLD_XDATA)) {
    const v = d.vars[name] ?? DIM_VAR_DEFAULTS[name]!;
    // 선종류의 기본값은 빈 이름(ByBlock)
    if (v === DIM_VAR_DEFAULTS[name] || (code === 1005 && tableKey(String(v)) === 'BYBLOCK')) continue;
    const value = code === 1005 ? ltype(String(v)) : Number.isFinite(Number(v)) ? Number(v) : undefined;
    if (value !== undefined) add.push({ app, items: [{ code: 1070, value: mark }, { code, value }] });
  }
  const rest = (d.xdata ?? []).filter((x) => !DIM_OLD_APPS.has(x.app.toUpperCase()));
  if (!add.length && rest.length === (d.xdata?.length ?? 0)) return d.xdata;
  return rest.length || add.length ? [...rest, ...add] : undefined;
}

const DESIGN_CENTER = 'DesignCenter Data';

/** ACAD 자료 안의 DesignCenter 묶음: 1000 이름 · 1002 { · 1070 판 · 1070 삽입 단위 · 1002 } (꼴이 다르면 -1) */
function designCenterAt(items: readonly XDataItem[]): number {
  const i = items.findIndex((x) => x.code === 1000 && x.value === DESIGN_CENTER);
  const ok = i >= 0 && items[i + 1]?.value === '{' && items[i + 2]?.code === 1070 && items[i + 3]?.code === 1070 && items[i + 4]?.value === '}';
  return ok ? i : -1;
}

/** R2000·R2004로 쓸 블록 레코드의 확장 자료: 삽입 단위를 DesignCenter 묶음으로(단위 없음이면 뺀다). 이미 맞으면 받은 배열 그대로 */
export function blockUnitsXData(r: BlockRecord): XData[] | undefined {
  const items = find(r.xdata, 'ACAD')?.items ?? [];
  const at = designCenterAt(items);
  const units = r.insertUnits || 0;
  if (at < 0 ? !units : Number(items[at + 3]!.value) === units) return r.xdata;
  const rest = at < 0 ? items : [...items.slice(0, at), ...items.slice(at + 5)];
  return withApp(r.xdata, 'ACAD', units ? [{ code: 1000, value: DESIGN_CENTER }, { code: 1002, value: '{' }, { code: 1070, value: 1 }, { code: 1070, value: units }, { code: 1002, value: '}' }, ...rest] : rest);
}

/** 읽은 직후 한 번(R2007 전 판): 확장 자료로 남긴 치수 변수·블록 단위 → 모델 칸. 옮긴 묶음은 뺀다(쓸 때 판에 맞게 다시 만든다) */
export function restoreOldRecords(doc: CadDocument): void {
  if (!(doc.version < 'AC1021')) return;
  for (const d of doc.dimStyles.values()) {
    if (!d.xdata?.some((x) => DIM_OLD_APPS.has(x.app.toUpperCase()))) continue;
    const got: Record<string, number | string> = {};
    xdataVars(doc, d.xdata, got, new Set(Object.keys(DIM_OLD_XDATA).filter((k) => d.vars[k] === undefined)));
    const done = new Set(Object.keys(got).map((k) => DIM_OLD_XDATA[k]![0]));
    if (!done.size) continue;
    Object.assign(d.vars, got);
    const rest = d.xdata.filter((x) => !done.has(x.app.toUpperCase()));
    if (rest.length) d.xdata = rest;
    else delete d.xdata;
  }
  for (const r of doc.blockRecords.values()) {
    if (r.insertUnits) continue;
    const items = find(r.xdata, 'ACAD')?.items;
    const at = items ? designCenterAt(items) : -1;
    const units = at < 0 ? 0 : Number(items![at + 3]!.value);
    if (!Number.isInteger(units) || units <= 0) continue;
    r.insertUnits = units;
    const x = withApp(r.xdata, 'ACAD', [...items!.slice(0, at), ...items!.slice(at + 5)]);
    if (x) r.xdata = x;
    else delete r.xdata;
  }
}
