/**
 * 앱이 블록 하나로 넣는 그림(계단 811차 · 전개도 819차)이 함께 쓰는 것: 도면의 치수 스타일과 글자 높이를 따르고, 사람이 블록 안을 고쳤는지 안다
 */
import { type CadDocument, type DimensionEntity, type Entity, MODEL_SPACE, type Vec2, tableKey } from '../core/model';
import { rawDimVars } from '../edit/dim/vars';
import { planView } from '../edit/dim/viewlink';
import { vpScale } from '../edit/viewtools/vpsync';
import { layoutViewports } from './paperinfo';

/** 글과 그림을 거꾸로 서지 않게 */
export const upright = (t: number): number => {
  const a = Math.atan2(Math.sin(t), Math.cos(t));
  return a > Math.PI / 2 + 1e-6 ? a - Math.PI : a <= -Math.PI / 2 + 1e-6 ? a + Math.PI : a;
};
/** 블록 안의 자리들을 더한 값: 넣은 뒤 사람이 고쳤는지 안다. 크기가 다른 그림과도 갈리게 수를 더한다 */
export function sumOf(list: readonly Entity[]): number {
  let s = list.length;
  const add = (p: Vec2 | undefined): void => void (p && (s += p.x + 1.618 * p.y));
  for (const e of list) {
    if (e.type === 'LINE') (add(e.start), add(e.end));
    else if (e.type === 'CIRCLE') (add(e.center), (s += e.radius));
    else if (e.type === 'LWPOLYLINE') for (let i = 0; i + 2 < e.verts.length; i += 3) add({ x: e.verts[i]!, y: e.verts[i + 1]! });
    else if (e.type === 'TEXT') (add(e.halign || e.valign ? (e.alignPoint ?? e.insert) : e.insert), (s += e.text.length));
    else if (e.type === 'DIMENSION') (add(e.defPoint), add(e.defPoint2), add(e.defPoint3), (s += e.text.length));
  }
  return s;
}
/** 도면의 치수에 가장 많이 쓴 스타일과 도면층. 치수가 없으면 지금 것 */
export function dimLookOf(doc: CadDocument): { style?: string; layer?: string } {
  const by = new Map<string, { n: number; style: string; layer: string }>();
  for (const e of doc.blocks.get(MODEL_SPACE)?.entities ?? []) if (e.type === 'DIMENSION') ((k) => ((v) => (v ? void v.n++ : void by.set(k, { n: 1, style: e.dimStyle, layer: e.layer })))(by.get(k)))(`${tableKey(e.dimStyle)}\n${tableKey(e.layer)}`);
  const top = [...by.values()].sort((a, b) => b.n - a.n)[0];
  return top ? { style: top.style, layer: top.layer } : {};
}
/** 배치에서 이 모형을 보이는 가장 작은 축척의 분모(도면이 mm일 때). 없으면 0. k = 도면 단위 하나의 mm */
export const smallestOf = (doc: CadDocument, k: number): number =>
  doc.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).flatMap((l) => layoutViewports(doc, l).flatMap((v) => (planView(v) && vpScale(v) > 0 ? [k / (vpScale(v) * (l.plot.paperUnits === 0 ? 25.4 : 1))] : []))).reduce((m, v) => Math.max(m, v), 0);
/** 치수 스타일의 글자 높이(mm) */
export function styleTallOf(doc: CadDocument, k: number): number {
  const raw = rawDimVars(doc, { dimStyle: dimLookOf(doc).style ?? String(doc.header.get('$DIMSTYLE') ?? 'Standard') } as DimensionEntity);
  return (Number(raw.DIMTXT) || 2.5) * (Number(raw.DIMSCALE) > 0 ? Number(raw.DIMSCALE) : 1) * k;
}
