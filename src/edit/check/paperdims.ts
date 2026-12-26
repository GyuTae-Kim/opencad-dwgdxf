/**
 * 배치에 놓은 치수가 뷰포트 너머의 모형을 쟀는데 보이는 값이 모형의 길이가 아닌 것과, 맞출 DIMLFAC(여러 도면 점검 CHECKSET — 803차). 읽기(facts.ts)와 고치기(fix.ts)가 함께 쓴다.
 *
 * AutoCAD 도움말 「About Setting the Scale for Dimensions」: 배치에서 모형의 객체에 이은(연관) 치수는 뷰포트의 축척만큼 값이 저절로 맞고, 잇지 않은 것은 DIMLFAC를 직접 정해야 한다.
 * DIMLFAC의 음수는 배치의 치수에만 쓴다. 틀린 것을 찾아 주는 기능은 없어 아래는 정한 것이다.
 *  - 재는 점이 모두 한 뷰포트 안에 있고, 그 아래에 모형의 선이나 스냅할 점(원의 가운데 · 블록의 자리)이 있어야 모형을 잰 것이다. 종이에 그린 것에 모두 닿으면 종이의 길이를 잰 것으로 본다
 *  - 보여야 할 값: 모형의 길이 × 그 뷰포트에 보이는 모형 치수들의 배율(없으면 모형 치수 전체의 것, 그것도 없으면 1). 두 배로 그린 상세도의 0.5나 m 도면을 mm로 적는 1000을 지킨다
 *  - 글을 손으로 적은 치수는 점검의 다른 갈래(dimtext.ts)가 본다. 각도와 세로좌표는 보지 않는다
 */
import { tableKey } from '../../core/model';
import type { CadDocument, DimensionEntity, Entity, ViewportEntity } from '../../core/model';
import { MODEL_SPACE } from '../../core/model';
import { INSUNITS_NAMES, unitSettings } from '../../core/units';
import { dimDisplayText } from '../../app/inquiry';
import { applyOverrides } from '../annot/override';
import { dimKindName, showsMeasure } from '../dim/format';
import { lfacOf, measureScaleOf, withDimVarsCache } from '../dim/vars';
import { planView } from '../dim/viewlink';
import { isShown } from '../nested';
import { oneLine } from '../util/oneline';
import { insideViewport, modelToPaper, vpScale } from '../viewtools/vpsync';
import { actualOf } from './facts';
import { judge } from './dimtext';
import type { ModelViews } from './viewed';

export interface PaperGap {
  d: DimensionEntity;
  /** 맞출 DIMLFAC. 음수(배치의 치수에만 쓰는 것) */
  to: number;
  /** 지금 보이는 글과 맞춘 뒤 보일 글 */
  was: string;
  shows: string;
}

const same = (a: number, b: number): boolean => Math.abs(a / b - 1) < 1e-6;
/** 치수가 재는 점들. 보지 않는 종류면 null */
function pointsOf(d: DimensionEntity): { x: number; y: number }[] | null {
  const kind = dimKindName(d);
  return kind === 'linear' ? [d.defPoint2, d.defPoint3] : kind === 'radius' ? [d.defPoint4] : kind === 'diameter' ? [d.defPoint, d.defPoint4] : null;
}

/** 모형에 놓인 치수들의 배율과 자리 */
export function modelUnits(doc: CadDocument): { u: number; p: { x: number; y: number } }[] {
  return (doc.blocks.get(MODEL_SPACE)?.entities ?? []).flatMap((e) => (e.type === 'DIMENSION' && pointsOf(e) && isShown(doc, e) ? [{ u: measureScaleOf(doc, e), p: dimKindName(e) === 'linear' ? e.defPoint2 : e.defPoint4 }] : []));
}
/** 많이 쓴 것부터 */
function ranked(list: readonly number[]): number[] {
  const n = new Map<number, number>();
  for (const u of list) n.set(+u.toPrecision(9), (n.get(+u.toPrecision(9)) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([u]) => u);
}

/** 일의 양: 치수의 수 × 그 점에 걸리는 모형 객체. vps = 그 배치의 뷰포트들, paper = 그 배치에 보이는 객체들 */
export function paperGaps(doc: CadDocument, vps: readonly ViewportEntity[], dims: readonly DimensionEntity[], model: ModelViews, paper: readonly Entity[], units: readonly ReturnType<typeof modelUnits>[number][]): PaperGap[] {
  const views = vps.filter((v) => planView(v) && vpScale(v) > 0).sort((a, b) => a.width * a.height - b.width * b.height);
  if (!views.length) return [];
  const mm = INSUNITS_NAMES[unitSettings(doc).insunits]?.mm ?? 1;
  const known = new Map<ViewportEntity, number[]>();
  const unitsIn = (v: ViewportEntity): number[] => {
    let l = known.get(v);
    if (!l) {
      l = ranked(units.filter(({ p }) => insideViewport(v, modelToPaper(v, p))).map((x) => x.u));
      if (!l.length) l = ranked(units.map((x) => x.u)).slice(0, 1);
      known.set(v, l.length ? l : (l = [1]));
    }
    return l;
  };
  const gapOf = (d: DimensionEntity): PaperGap[] => {
    const pts = (d.text && !showsMeasure(d.text)) || d.invisible ? null : pointsOf(d);
    const v = pts && views.find((x) => pts.every((p) => insideViewport(x, p)));
    if (!v) return [];
    const k = vpScale(v);
    const { now, style } = lfacOf(doc, d);
    const own = Math.abs(now) * k;
    const list = unitsIn(v);
    // 도면 단위 그대로와 mm로 적은 것은 단위가 다를 뿐 맞는 값이다. 스타일에 따로 정한 배율까지 곱한 것도 맞다(도움말: 지금 DIMLFAC와 합쳐진다)
    const plain = [1, mm];
    if (list.some((u) => same(own, u)) || (plain.some((u) => same(own, u)) && plain.some((u) => list.some((w) => same(u, w)))) || (now < 0 && !same(style, 1) && !same(style, -1) && same(own, Math.abs(style)))) return [];
    const tol = 1e-4 * Math.max(v.width, v.height);
    const under = pts!.map((p) => model.touches(v, p, tol));
    if (under.includes(false)) return [];
    // 모형 쪽을 알 수 없으면(찾지 못한 참조) 종이에 그린 것에 닿지 않을 때만 말한다
    if (pts!.every((p) => model.drawnAt(paper, p, tol))) return [];
    const to = -list[0]! / k;
    const after = applyOverrides({ ...d, block: '', measurement: NaN }, { 144: to });
    const real = actualOf(doc, after, vps);
    if (!real) return [];
    const was = oneLine(dimDisplayText(doc, d).text).trim();
    const { value } = real;
    if (judge(was, { ...real.actual, values: [value], mm: [value * mm] }) !== 'off') return [];
    return [{ d, to, was, shows: oneLine(dimDisplayText(doc, after).text).trim() }];
  };
  return withDimVarsCache(() => dims.flatMap(gapOf));
}
/** 그 배치에 보이는 객체 가운데 종이에 그린 것들 */
export const paperInk = (doc: CadDocument, space: string): Entity[] => (doc.blocks.get(tableKey(space))?.entities ?? []).filter((e) => e.type !== 'VIEWPORT' && e.type !== 'DIMENSION' && isShown(doc, e));
