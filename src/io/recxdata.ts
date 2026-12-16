/**
 * 모델 칸이 있는데 파일에는 확장 자료로 적는 표 레코드 값(715차 — DXF·DWG 리더와 쓰기가 함께 쓰는 한 곳).
 * - 도면층 투명도: AcCmTransparency 1071(0x02000000 | 불투명도)
 * - 도면층 설명: AcAecLayerStandard 둘째 1000
 * - 문자 스타일의 트루타입 글꼴 이름·플래그: ACAD 첫 1000·1071(DXF 참조서 STYLE)
 * 편집은 모델 칸만 바꾸므로(레코드의 확장 자료는 파일에서 읽은 그대로) 쓸 때 견주어 다르면 새로 만든다. 전에는 DWG 쓰기가 확장 자료가 있으면 그대로 써
 * 바꾼 투명도·글꼴이 저장되지 않고 설명은 아예 쓰지 않았으며, DXF 쓰기도 트루타입에서 SHX로 바꾼 글꼴은 옛 이름을 남겼다.
 */
import { decodeCadEscapes } from '../core/codepage';
import type { Layer, TextStyle, XData } from '../core/model';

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
