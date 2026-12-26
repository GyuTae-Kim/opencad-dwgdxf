/**
 * 배치에 앉힐 자리를 도면에서 고르기(LAYOUTSET — 801차): 모형에서 네모를 이어 그리거나, 고른 객체(닫힌 네모 · 블록)의 둘레, 이름 있는 뷰로. 네모는 지금 UCS에 나란하고, 돌려 그린 평면은
 * 세 귀로도 집는다. 축선 네 개의 이름으로도 고른다(802차). 도면은 바꾸지 않는다
 */
import { MODEL_SPACE, type Entity } from '../core/model';
import { lwVertices } from '../core/lwpoly';
import { polyVertices } from '../core/polyverts';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { type Corners, objectRegion, rectangle, viewRegions } from '../edit/layoutset/regions';
import type { App, CommandContext } from './app';
import { type AxisPlan, axesOf, axisPlans, axisRegion, axisUnit, headRoom } from '../edit/plandim/axes';
import type { DocState } from './docstate';
import { uiFill } from './i18n-text';
import { type LayoutPlan, titleIn } from './layoutset';
import { inkOf } from './planink';
import { frameOf, plainBox, turnedBox } from './sheetpick';
import { currentUcs } from './ucs';
import type { Pt } from './view';

const flat = (c: Corners): number[] => c.flatMap((p) => [p.x, p.y]);
const outline = (c: readonly number[], dashed = true): { pts: number[]; closed: boolean; dashed: boolean } => ({ pts: [...c], closed: true, dashed });

/** 모형에서 네모를 이어 그린다. 더한 자리의 수. Enter로 끝낸다 */
export async function pickRegions(app: App, ctx: CommandContext, plan: LayoutPlan): Promise<number> {
  const { st } = plan;
  if (st.space !== MODEL_SPACE) await app.setSpace(MODEL_SPACE);
  if (app.active !== st || st.space !== MODEL_SPACE) return 0;
  let n = 0;
  const put = (corners: Corners): void => {
    n++;
    const name = titleIn(st, corners);
    const [row] = plan.add([{ corners, name: name || uiFill('도면 {0}', String(plan.rows.length + 1)) }]);
    ctx.print(uiFill('자리 {0}: {1}', String(plan.rows.length), row!.name));
  };
  /** 이미 고른 자리들도 함께 보인다 */
  const all = (): ReturnType<typeof outline>[] => plan.rows.map((r) => outline(flat(r.corners), false));
  for (let three = false; ; ) {
    if (!three) {
      const a = await ctx.getPoint('자리의 첫 번째 구석 지정 또는 [돌려 놓은 도면은 세 귀로(T)] <끝내기>:', { keywords: [{ key: 'T', label: '세 귀로' }], rubber: all, drawn: all() });
      if ('keyword' in a) {
        three = true;
        continue;
      }
      if (!('point' in a)) return n;
      const box = (q: Pt): number[] => plainBox(currentUcs(st), a.point, q);
      const b = await ctx.getPoint('반대 구석 지정:', { base: a.point, rubber: (q) => [...all(), outline(box(q))] });
      if (!('point' in b)) return n;
      const c = frameOf(box(b.point));
      if (c) put(c);
      else ctx.print('넓이가 있는 네모가 되게 집으십시오.', 'err');
      continue;
    }
    const a = await ctx.getPoint('바로 볼 때의 왼쪽 아래 귀 지정 <끝내기>:', { rubber: all, drawn: all() });
    if (!('point' in a)) return n;
    const b = await ctx.getPoint('오른쪽 아래 귀 지정:', { base: a.point, rubber: (q) => [...all(), { pts: [a.point.x, a.point.y, q.x, q.y], dashed: true }] });
    if (!('point' in b)) return n;
    const c = await ctx.getPoint('위쪽 귀 지정:', { base: b.point, rubber: (q) => [...all(), outline(turnedBox(a.point, b.point, q))] });
    if (!('point' in c)) return n;
    const f = frameOf(turnedBox(a.point, b.point, c.point));
    if (f) put(f);
    else ctx.print('넓이가 있는 네모가 되게 집으십시오.', 'err');
  }
}

/** 닫힌 네모 폴리선의 네 귀 */
function boxOf(e: Entity): Corners | null {
  const pts = e.type === 'LWPOLYLINE' ? lwVertices(e) : e.type === 'POLYLINE' ? polyVertices(e).map((v) => ({ ...v.location, bulge: v.bulge })) : [];
  if (pts.some((p) => p.bulge)) return null;
  const last = pts.at(-1);
  const ring = pts.length === 5 && last && Math.hypot(last.x - pts[0]!.x, last.y - pts[0]!.y) < 1e-9 * (Math.abs(last.x) + Math.abs(last.y) + 1) ? pts.slice(0, 4) : pts;
  return rectangle(ring);
}
/** 모형에서 고른 객체마다의 둘레. 닫힌 네모는 그 네모, 블록 참조는 그 둘레다. 그 밖의 객체는 모두를 두른 하나 */
export function selectedRegions(st: DocState): { corners: Corners; name: string }[] {
  const list = (st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => st.selection.has(e.handle));
  return list.flatMap((e) => {
    const c = e.type === 'INSERT' || boxOf(e) ? objectRegion(st.doc, e, boxOf) : null;
    return c ? [{ corners: c, name: titleIn(st, c) || (e.type === 'INSERT' && !e.block.startsWith('*') ? e.block : '') }] : [];
  });
}
export const namedRegions = (st: DocState): { corners: Corners; name: string }[] => viewRegions(st.doc);

/** 모형에 그린 평면마다의 축선. title = 그 자리의 이름으로 짐작한 글 */
export function axesIn(app: Pick<App, 'pickerFor'>, st: DocState): { plan: AxisPlan; title: string }[] {
  const [b, picker] = [st.scenes.get(MODEL_SPACE)?.bounds, app.pickerFor(st, MODEL_SPACE)];
  if (!b || !picker) return [];
  const { insunits, measurement } = unitSettings(st.doc);
  const ink = inkOf(st.doc, picker, [b.minX, b.minY, b.maxX, b.maxY], 1);
  const mm = INSUNITS_NAMES[insunits]?.mm ?? axisUnit(ink, measurement !== 0);
  return axisPlans(axesOf({ ...ink, mm }), mm).map((plan) => {
    const all = axisRegion(plan, [plan.x[0]!.axis.name, plan.x.at(-1)!.axis.name, plan.y[0]!.axis.name, plan.y.at(-1)!.axis.name], headRoom(plan));
    return { plan, title: all ? titleIn(st, all) : '' };
  });
}
