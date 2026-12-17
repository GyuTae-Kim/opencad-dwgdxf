/**
 * 모델 칸이 있는데 파일에는 확장 자료로 적는 표 레코드 값(715차 — DXF·DWG 리더와 쓰기가 함께 쓰는 한 곳).
 * - R2000·R2004의 R2007 치수 변수(ACAD_DSTYLE_… — core/dimvars.ts DIM_OLD_XDATA)와 블록 단위(ACAD 「DesignCenter Data」 — DXF 참조서 BLOCK_RECORD):
 *   그 판에 칸이 없어 AutoCAD가 확장 자료로 남기는 것(716차). 읽을 때 칸으로 옮기고(restoreOldRecords) 쓸 때 다시 만든다(dimStyleXData·blockUnitsXData)
 * - 치수·지시선·공차 재지정(DSTYLE)의 새 변수(718차): 그 판에 없는 코드는 DSTYLE에 쓰지 않고, R2000·R2004의 R2007 변수는 치수에 같은 묶음으로(oldDimOverrides)
 * - 도면층 투명도: AcCmTransparency 1071(0x02000000 | 불투명도)
 * - 도면층 설명: AcAecLayerStandard 둘째 1000
 * - 문자 스타일의 트루타입 글꼴 이름·플래그: ACAD 첫 1000·1071(DXF 참조서 STYLE)
 * 편집은 모델 칸만 바꾸므로(레코드의 확장 자료는 파일에서 읽은 그대로) 쓸 때 견주어 다르면 새로 만든다. 전에는 DWG 쓰기가 확장 자료가 있으면 그대로 써
 * 바꾼 투명도·글꼴이 저장되지 않고 설명은 아예 쓰지 않았으며, DXF 쓰기도 트루타입에서 SHX로 바꾼 글꼴은 옛 이름을 남겼다.
 */
import { decodeCadEscapes } from '../core/codepage';
import { DIM_OLD_XDATA, DIM_VAR_CODES, DIM_VAR_DEFAULTS, dimCodeMinVersion } from '../core/dimvars';
import type { BlockRecord, CadDocument, DimStyle, Layer, TextStyle, XData, XDataItem } from '../core/model';
import { tableKey } from '../core/model';
import { type Overrides, dstyleXData } from '../edit/annot/override';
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

// ---------------------------------------------------------------------------
// R12·R2000·R2004·R2007: 치수·지시선·공차 재지정(DSTYLE)의 새 변수(718차)
// ---------------------------------------------------------------------------

/** 재지정 그룹 코드 → R2007 변수의 묶음(앱 · 1070 표지 · 값 코드) */
const OLD_BY_CODE = new Map(
  Object.entries(DIM_VAR_CODES).flatMap(([code, name]) => {
    const x = DIM_OLD_XDATA[name];
    return x ? [[Number(code), { app: x[0], mark: x[1], vc: x[2] }] as const] : [];
  }),
);
const OLD_BY_APP = new Map([...OLD_BY_CODE].map(([code, x]) => [x.app, { code, ...x }] as const));

const handleText = (v: unknown): string => (typeof v === 'number' ? v.toString(16) : String(v)).trim().toUpperCase().replace(/^0+(?=.)/, '');
const isLinetype = (doc: CadDocument, h: string): boolean => [...doc.linetypes.values()].some((l) => l.handle === h);

/** 옛 판으로 쓸 재지정: DSTYLE에 남길 값(keep)·치수에 둘 ACAD_DSTYLE_… 묶음(groups)·꼴이 없어 빠지는 수(dropped). 그 판에 다 있으면 null */
export interface OldOverrides {
  keep: Overrides;
  groups: XData[];
  dropped: number;
}

/**
 * 재지정(그룹 코드 → 값)을 ver(1009 …)로 쓸 꼴(718차). 결정(2026-12-17 — 원칙: 재지정도 치수 스타일 표와 같은 판 문턱을 따른다):
 * 그 판에 없는 코드는 DSTYLE에 쓰지 않는다(ezdxf `set_acad_dstyle`도 문서 판보다 새 변수를 넘긴다 — ObjectARX 「Dimension Style Overrides」는
 * 표의 꼴·범위를 지키지 않는 재지정이 AutoCAD를 멈출 수 있다고 적는다). R2000·R2004에서 R2007 변수 여덟은 치수 스타일과 같은 ACAD_DSTYLE_… 묶음으로
 * 치수에 둔다(아래 restoreOldRecords와 그리기 `rawDimVars`가 치수의 묶음을 읽는다 — AutoCAD가 치수에 그렇게 남기는지는 공개 근거를 찾지 못했다).
 * R12의 화살 블록(342~344)은 R12 치수 스타일처럼 이름(5~7)으로. 나머지(문자 채우기 색·R2010 문자 방향·R12의 R13 뒤 변수)는 뺀다
 */
export function oldDimOverrides(doc: CadDocument, ov: Overrides, ver: number): OldOverrides | null {
  let out: OldOverrides | null = null;
  for (const [k, v] of Object.entries(ov)) {
    const code = Number(k);
    if (ver >= dimCodeMinVersion(code)) continue;
    out ??= { keep: { ...ov }, groups: [], dropped: 0 };
    delete out.keep[code];
    const old = ver >= 1015 ? OLD_BY_CODE.get(code) : undefined;
    if (old) {
      // 선종류 핸들이 가리키는 것이 없으면 쓰지 않는다(새 판의 DSTYLE 쓰기도 그렇다 — 값이 아니라 끊긴 참조)
      const h = old.vc === 1005 ? handleText(v) : '';
      if (old.vc === 1005 && !isLinetype(doc, h)) continue;
      const value = old.vc === 1005 ? h : Number(v);
      if (typeof value === 'string' || Number.isFinite(value)) {
        out.groups.push({ app: old.app, items: [{ code: 1070, value: old.mark }, { code: old.vc, value }] });
        continue;
      }
    }
    if (ver <= 1009 && code >= 342 && code <= 344) {
      const h = handleText(v);
      const name = [...doc.blockRecords.values()].find((r) => r.handle === h)?.name ?? [...doc.blocks.values()].find((b) => b.recordHandle === h)?.name;
      if (name) {
        out.keep[code - 337] = name;
        continue;
      }
    }
    out.dropped++;
  }
  return out;
}

/** 옛 판으로 쓸 재지정의 확장 자료: DSTYLE은 keep으로, 같은 앱의 옛 묶음 대신 새 묶음 */
export function oldDimXData(xdata: XData[] | undefined, o: OldOverrides): XData[] | undefined {
  const apps = new Set(o.groups.map((g) => g.app));
  const own = (dstyleXData(xdata, Object.keys(o.keep).length ? o.keep : undefined) ?? []).filter((x) => !apps.has(x.app.toUpperCase()));
  const out = [...own, ...o.groups];
  return out.length ? out : undefined;
}

/**
 * 재지정을 담은 DSTYLE 묶음을 ACAD 자료 안 제자리에서 바꾼 목록(같은 앱의 다른 기록 차례를 지킨다). 묶음이 없으면 ACAD 자료 맨 앞에 — R2000 DWG 쓰기가
 * ACAD 자료 끝에 더하는 트루컬러 왕복 묶음(RTTcAl)보다 앞, 쓰기 전과 같은 자리
 */
function dstyleInPlace(list: XData[], ov: Overrides): XData[] {
  const group = dstyleXData(undefined, ov)![0]!;
  const acad = list.find((x) => x.app.toUpperCase() === 'ACAD');
  if (!acad) return [group, ...list];
  const at = acad.items.findIndex((it) => it.code === 1000 && String(it.value).toUpperCase() === 'DSTYLE');
  let end = at;
  if (at >= 0) while (end < acad.items.length && !(acad.items[end]!.code === 1002 && acad.items[end]!.value === '}')) end++;
  const items = at < 0 ? [...group.items, ...acad.items] : [...acad.items.slice(0, at), ...group.items, ...acad.items.slice(end + 1)];
  return list.map((x) => (x === acad ? { app: x.app, items } : x));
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

/** 읽은 직후 한 번(R2007 전 판): 확장 자료로 남긴 치수 변수·재지정(718차)·블록 단위 → 모델 칸. 옮긴 묶음은 뺀다(쓸 때 판에 맞게 다시 만든다) */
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
  // 718차: 치수·지시선·공차에 둔 R2007 변수 묶음 → 재지정(DSTYLE에 같은 코드가 있으면 그것이 이긴다 — 그리기 `rawDimVars`의 차례)
  for (const b of doc.blocks.values())
    for (const e of b.entities) {
      if ((e.type !== 'DIMENSION' && e.type !== 'LEADER' && e.type !== 'TOLERANCE') || !e.xdata?.some((x) => OLD_BY_APP.has(x.app.toUpperCase()))) continue;
      const ov: Overrides = { ...(e.overrides ?? {}) };
      const done = new Set<string>();
      for (const x of e.xdata) {
        const old = OLD_BY_APP.get(x.app.toUpperCase());
        if (!old) continue;
        const i = x.items.findIndex((it) => it.code === 1070 && it.value === old.mark);
        const v = x.items[i + 1];
        if (i < 0 || v?.code !== old.vc) continue;
        const value = old.vc === 1005 ? handleText(v.value) : v.value;
        if (old.vc === 1005 ? !isLinetype(doc, value as string) : typeof value !== 'number') continue;
        ov[old.code] ??= value as string | number;
        done.add(x.app.toUpperCase());
      }
      if (!done.size) continue;
      e.overrides = ov;
      e.xdata = dstyleInPlace(e.xdata.filter((x) => !done.has(x.app.toUpperCase())), ov);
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
