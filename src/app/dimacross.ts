/**
 * 배치에서 뷰포트 너머의 모형 객체에 치수를 새로 잇기(771차). 파일에 이어져 있던 것을 따라가는 것은 770차(edit/dim/assoc.ts resolveAcross).
 *
 * 근거(AutoCAD 도움말, 우리말 요약): "About Associative Dimensions" — 배치의 치수를 모형 공간의 객체에 연관할 수 있다(DIMASSOC 2). "About Setting the
 * Scale for Dimensions" — 연관 치수의 값은 뷰포트마다 저절로 맞춰지고 그 맞춤은 지금 DIMLFAC와 합쳐진다. 그래서 이은 치수의 값은 모형의 길이다.
 * 기록은 뷰포트부터 적는다(331 뷰포트, 블록 참조들, 객체 — 770차에 정한 차례. 실제 도면의 기록과는 견주지 못했다).
 *
 * 도움말에 없어 정한 것:
 * - 종이의 점과 모형의 점, 또는 두 뷰포트의 점을 섞어 잰 치수는 뷰포트 너머를 잇지 않는다(한 축척으로 잴 수 없다 — 전과 같이 종이의 길이).
 *   각도는 축척과 무관하므로 아무 객체에도 놓이지 않은 점이 섞인 것은 잇는다.
 * - 겹친 뷰포트 위에서는 스냅이 고른 뷰포트에 잇고 그 축척으로 잰다. 입체 뷰, 외부 참조 안의 객체, 다중 삽입의 첫 칸이 아닌 것은 잇지 않는다.
 */
import type { CadDocument, DimensionEntity, Entity } from '../core/model';
import { applyOverrides } from '../edit/annot/override';
import { DEFAULT_ORDER, OSNAP, type PointRef, dimAssocOf, findRefAt, tolFor } from '../edit/dim/assoc';
import { lfacOf } from '../edit/dim/vars';
import { planView } from '../edit/dim/viewlink';
import { insertToWorld } from '../edit/xclip';
import { type Mat, applyXY, multiply, planInvert } from '../geom/matrix';
import type { DocState } from './docstate';
import type { ViewportXf } from './scene';
import type { Pt } from './view';
import { layoutXfs, modelToPaperVp, paperToModelVp } from './vpsnap';

/** 지금 배치의 뷰포트 변환. 도면 공간이 아니거나 그런 뷰포트가 없으면 null */
export function viewportOn(st: DocState, handle: string | undefined): ViewportXf | null {
  if (!handle || st.isModel || st.msVp) return null;
  return layoutXfs(st.doc, st.layoutFor(st.displaySpace)).find((v) => v.vp.handle === handle && v.k > 0 && Number.isFinite(v.k)) ?? null;
}

/** 모형 공간에서 만든 참조를 배치의 참조로: 경로는 뷰포트부터, 스냅 점은 종이의 자리. vx가 없으면(그 공간의 객체) 그대로 */
export function through(vx: ViewportXf | null, r: PointRef | null): PointRef | null {
  if (!vx || !r) return r;
  if (!planView(vx.vp)) return null;
  const [h, p] = [vx.vp.handle, modelToPaperVp(vx, r.point)];
  return { ...r, ids: [h, ...r.ids], ...(r.ids2 ? { ids2: [h, ...r.ids2] } : {}), point: { x: p.x, y: p.y, z: 0 } };
}

/** 고른 객체의 참조 만들기(make는 객체가 놓인 공간의 점을 받는다)를 치수가 놓인 공간의 점 p로 부른다 */
export function refOn(vx: ViewportXf | null, p: Pt, make: (q: Pt) => PointRef | null): PointRef | null {
  return through(vx, make(vx ? paperToModelVp(vx, p) : p));
}

/** 참조가 거치는 뷰포트(그 공간의 객체를 바로 잰 것이면 undefined) */
export function viewOf(doc: CadDocument, r: PointRef | null | undefined): string | undefined {
  const h = r && r.ids.length > 1 ? r.ids[0] : undefined;
  return h && doc.entityIndex.get(h)?.type === 'VIEWPORT' ? h : undefined;
}

/** 치수의 이어진 점이 모두 거치는 뷰포트 하나(없거나 섞였으면 undefined) */
export function dimView(doc: CadDocument, d: DimensionEntity): string | undefined {
  const on = new Set((dimAssocOf(doc, d)?.data.refs ?? []).flatMap((r) => (r ? [viewOf(doc, r)] : [])));
  return on.size === 1 ? [...on][0] : undefined;
}

/**
 * 스냅이 알린 객체들(경로 — 교차점은 둘)에서 만든 참조. 그 자리를 다시 찾지 않는다. kind = 객체 스냅의 종류(모르면 undefined),
 * loose = 곡선 위의 점과 교차점을 같은 자리로 보는 거리. 블록 참조 안이면 참조의 좌표에서 찾고 경로를 앞에 적는다
 */
export function namedRef(doc: CadDocument, paths: readonly (readonly string[])[], kind: number | undefined, p: Pt, loose: number): PointRef | null {
  const up = paths[0]?.slice(0, -1);
  if (!up || paths.some((x) => x.length !== up.length + 1 || up.some((h, i) => x[i] !== h))) return null;
  let to: Mat | null = null;
  for (const h of up) {
    const e = doc.entityIndex.get(h);
    if (e?.type !== 'INSERT') return null;
    const m = insertToWorld(doc, e);
    to = to ? multiply(to, m) : m;
  }
  const back = to && planInvert(to);
  if (to && !back) return null;
  const q = back ? applyXY(back, p.x, p.y) : p;
  // 참조의 좌표에서 1이 그 공간에서 얼마인지
  const [o, x, y] = back ? [applyXY(back, 0, 0), applyXY(back, 1, 0), applyXY(back, 0, 1)] : [];
  const k = o && x && y ? Math.sqrt(Math.abs((x.x - o.x) * (y.y - o.y) - (x.y - o.y) * (y.x - o.x))) : 1;
  const ents = paths.flatMap((x2): Entity[] => {
    const e = doc.entityIndex.get(x2[x2.length - 1]!);
    return e ? [e] : [];
  });
  const exact = Math.max(tolFor(p) * k, tolFor(q)) * 10;
  const near = Math.max(exact, loose * k);
  const curve = kind === OSNAP.NEAR || kind === OSNAP.PERP || kind === OSNAP.TAN;
  const r =
    (kind === undefined ? null : findRefAt(doc, ents, q, curve ? { tol: near, kinds: [OSNAP.NEAR], nearTol: near } : { tol: kind === OSNAP.INT ? near : exact, kinds: [kind] })) ??
    findRefAt(doc, ents, q, { tol: exact, kinds: DEFAULT_ORDER }) ??
    // 돌아간 블록을 다르게 늘여 보이는 타원의 축 끝은 안쪽 객체의 사분점이 아니다: 곡선 위의 점으로(772차)
    (to && kind === OSNAP.QUAD ? findRefAt(doc, ents, q, { tol: exact, kinds: [OSNAP.NEAR] }) : null);
  if (!r || !to) return r;
  const at = applyXY(to, r.point.x, r.point.y);
  return { ...r, ids: [...up, ...r.ids], ...(r.ids2 ? { ids2: [...up, ...r.ids2] } : {}), point: { x: at.x, y: at.y, z: 0 } };
}

/**
 * 치수가 재는 점들의 연관 가운데 쓸 것과, 점이 모두 그 너머에 있는 뷰포트. views = 점마다 그 점을 잡은 뷰포트(종이의 점이면 undefined).
 * 모두 한 뷰포트 너머의 점이면 refs 그대로, 섞였으면 뷰포트 너머를 이은 것을 뺀다. angular면 아무 객체에도 놓이지 않은 점은 보지 않는다
 */
export function acrossView(st: DocState, refs: readonly (PointRef | null)[], views: readonly (string | undefined)[], angular = false): { refs: (PointRef | null)[]; vx: ViewportXf | null } {
  const on = new Set(views.filter((v, i) => v || !angular || refs[i]));
  const [view] = on;
  if (on.size === 1 && view) return { refs: [...refs], vx: viewportOn(st, view) };
  return { refs: refs.map((r) => (viewOf(st.doc, r) ? null : r)), vx: null };
}

/**
 * 다시 이은 치수의 DIMLFAC(DIMREASSOCIATE). was = 전에 이어져 있던 뷰포트의 축척, k = 이제 재는 뷰포트의 축척(종이의 객체면 null).
 * 이어져 있던 치수는 사용자가 정한 배율의 비율을 지킨다. 끊겨 있던 치수의 배율은 도움말대로 뷰포트의 축척과 합치되, 음수(뷰포트의 축척을 적은 것 —
 * 도움말 DIMLFAC)이거나 그 뷰포트의 축척과 꼭 맞으면 이미 맞춘 것으로 본다(두 번 곱하지 않게 — 정한 것)
 */
export function relinked(doc: CadDocument, d: DimensionEntity, was: number | null, k: number | null): DimensionEntity {
  if (k === null && was === null) return d;
  const { now, style } = lfacOf(doc, d);
  const [n, unit] = [Math.abs(now), Math.abs(style)];
  const same = (a: number, b: number): boolean => Math.abs(a / b - 1) < 1e-6;
  let size = was !== null ? n * was : d.overrides?.[144] !== undefined && (now < 0 || (k !== null && same(n * k, unit))) ? unit : n;
  if (same(size, unit)) size = unit;
  const sign = was === null ? -1 : Math.sign(now);
  if (k !== null) return same(n * k, size) && sign === Math.sign(now) ? d : applyOverrides(d, { 144: (sign * size) / k });
  if (size !== unit) return applyOverrides(d, { 144: size });
  const { 144: _, ...rest } = d.overrides ?? {};
  return applyOverrides(applyOverrides(d, null), rest);
}
