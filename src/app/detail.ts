/**
 * 깊이 확대: 화면이 멎으면 보이는 영역만 지금 확대에 맞는 정밀도로 다시 나눈 세부 장면을 만든다(AutoCAD의 재생성과 같은 일).
 * 757차부터 배치(종이 공간 객체와 뷰포트마다 모형)도 하고, 곡선이 장치 픽셀 1/4 넘게 벌어지면 만든다(전에는 모형 공간에서 0.6픽셀부터라
 * 큰 도면의 작은 원이 16각형으로 보였다). 758차부터 외부 참조도 같은 한도 안에서 한다.
 */
import type { BlockDef, CadDocument, Entity } from '../core/model';
import { MODEL_SPACE, tableKey } from '../core/model';
import type { App } from './app';
import type { DocState } from './docstate';
import { type VariantSpec, specLt, viewportSpec } from './psltscale';
import type { XrefPlacement } from './refs';
import { cutEndless } from './endless';
import { OverlayScene, type SpaceScene, type ViewportXf, layoutViewports, sceneError, sourceRect, viewportXf } from './scene';

export type Region = [number, number, number, number];

/** 세부 장면 하나. region 안을 scale(픽셀/단위)에 맞게 그렸다. variant는 뷰포트의 선종류 배율 · 주석 축척 */
export interface DetailScene {
  docId: number;
  space: string;
  gen: number;
  region: Region;
  scale: number;
  scene: OverlayScene;
  variant?: string;
  /** 외부 참조의 세부 장면이면 그 참조의 기본 장면(region과 scale은 참조 도면 좌표) */
  xref?: SpaceScene;
}

/** 화면에 그린 외부 참조 하나: vis는 참조 도면 좌표로 보이는 네모, scale은 CSS 픽셀 / 참조 도면 단위 */
export interface ShownXref {
  p: XrefPlacement;
  vis: Region;
  scale: number;
}

/** 외부 참조 세부 장면의 열쇠. ctx는 그린 자리(모형 · 종이 공간 · 뷰포트 핸들) */
export const xrefKey = (ctx: string, p: XrefPlacement): string => `xref|${ctx}|${p.key}|${p.m.join()}`;

/** 자리 vis(목록 좌표)에서 보이는 참조 도면의 네모. 자르기(XCLIP) 경계 밖은 뺀다 */
export function xrefVisible(p: XrefPlacement, vis: Region, clip: readonly number[] | null): Region | null {
  const r: Region = [...vis];
  if (clip) {
    const xs = clip.filter((_, i) => !(i & 1));
    const ys = clip.filter((_, i) => i & 1);
    r[0] = Math.max(r[0], Math.min(...xs));
    r[1] = Math.max(r[1], Math.min(...ys));
    r[2] = Math.min(r[2], Math.max(...xs));
    r[3] = Math.min(r[3], Math.max(...ys));
  }
  return r[2] > r[0] && r[3] > r[1] ? sourceRect(p.m, r) : null;
}

/** 이 세부 장면을 지금 자리의 외부 참조에 써도 되는지 */
export function xrefDetailShows(d: DetailScene | undefined, p: XrefPlacement, vis: Region): d is DetailScene {
  return !!d && d.xref === p.file.scene && covers(d.region, vis);
}

/** 현과 곡선이 장치 픽셀로 이만큼 벌어지면 다시 나누고, 다시 나눌 때는 그 절반까지 */
const SHOW_PX = 0.25;
/** CSS 픽셀로 이만큼 벌어지면(757차 전의 문턱) 보이는 객체가 많아도 만든다 */
const COARSE_PX = 0.6;
/** 한 번에 다시 그릴 객체 수. 이보다 많으면 화면이 멈추므로 기본 장면을 그대로 둔다 */
const MAX_OBJECTS = 30000;
/** 아직 거칠지 않을 때(COARSE_PX 아래) 다시 그릴 객체 수: 매끈하게 하자고 큰 도면의 이동이 무거워지지 않게 */
const LIGHT_OBJECTS = 4000;

/** a가 b를 덮는지(셈의 반올림만큼은 봐 준다) */
function covers(a: Region, b: Region): boolean {
  const ex = (b[2] - b[0]) * 1e-6;
  const ey = (b[3] - b[1]) * 1e-6;
  return a[0] <= b[0] + ex && a[1] <= b[1] + ey && a[2] >= b[2] - ex && a[3] >= b[3] - ey;
}

/** 이 세부 장면을 지금 화면(보이는 영역 vis)에 써도 되는지 */
export function detailShows(d: DetailScene, st: DocState, space: string, vis: Region): boolean {
  return d.docId === st.docId && d.space === space && d.gen === st.gen && covers(d.region, vis);
}

/** 뷰포트에서 보이는 모형 범위(paper = 보이는 종이 범위). 화면 밖이면 null */
export function viewportVisible(vx: ViewportXf, paper: Region): Region | null {
  const { vp, k } = vx;
  const x0 = Math.max(paper[0], vp.center.x - vp.width / 2);
  const y0 = Math.max(paper[1], vp.center.y - vp.height / 2);
  const x1 = Math.min(paper[2], vp.center.x + vp.width / 2);
  const y1 = Math.min(paper[3], vp.center.y + vp.height / 2);
  if (!(x1 > x0 && y1 > y0 && k > 0)) return null;
  const c = Math.cos(vx.twist) / k;
  const s = Math.sin(vx.twist) / k;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const x of [x0 - vp.center.x, x1 - vp.center.x])
    for (const y of [y0 - vp.center.y, y1 - vp.center.y]) {
      xs.push(vx.refX + c * x - s * y);
      ys.push(vx.refY + s * x + c * y);
    }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** 객체를 다시 그리는 일(블록 참조는 든 객체 수만큼). limit를 넘으면 더 세지 않는다 */
function weigh(doc: CadDocument, list: readonly Entity[], limit: number): number {
  const memo = new Map<string, number>();
  const inBlock = (b: BlockDef | undefined, name: string, depth: number): number => {
    const known = memo.get(name);
    if (known !== undefined || !b || depth > 16) return known ?? 0;
    memo.set(name, 0);
    let n = 0;
    for (const e of b.entities) n += one(e, depth);
    memo.set(name, n);
    return n;
  };
  const one = (e: Entity, depth: number): number => {
    if (e.type !== 'INSERT') return 1;
    const name = tableKey(e.block);
    return 1 + inBlock(doc.blocks.get(name), name, depth + 1) * Math.max(1, e.columnCount || 1) * Math.max(1, e.rowCount || 1);
  };
  let n = 0;
  for (const e of list) if ((n += one(e, 0)) > limit) break;
  return n;
}

interface Job {
  space: string;
  vis: Region;
  /** 화면 픽셀 / 도면 단위 */
  scale: number;
  spec?: VariantSpec;
  /** 이 밖은 화면에 나올 일이 없다(뷰포트가 보이는 모형 범위) */
  within?: Region;
}

const variantKey = (s: VariantSpec | undefined): string | undefined => (s ? `${s.f}|${s.anno ?? ''}|${s.vis}` : undefined);

/** 지금 화면에 맞는 세부 장면: 쓰던 것이 맞으면 그것, 아니면 새로 만든다. 만들 까닭이 없거나 일이 많으면 null */
function detailFor(app: App, st: DocState, job: Job, old: DetailScene | null | undefined, budget: { n: number }): DetailScene | null {
  const { space, vis, scale } = job;
  const b = st.scenes.get(space)?.bounds;
  const zoomedIn = !!b && (vis[2] - vis[0]) * (vis[3] - vis[1]) * 16 < (b.maxX - b.minX) * (b.maxY - b.minY);
  // 성기게 그린 촘촘한 해치가 있는 공간을 확대하면 그 무늬도 원래 간격으로
  const dense = st.denseHatch.has(space) && zoomedIn;
  const err = sceneError(st.doc, space, b) * scale;
  const ratio = app.view.pixelRatio;
  if (!dense && err * ratio < SHOW_PX) return null;
  const variant = variantKey(job.spec);
  if (old && detailShows(old, st, space, vis) && old.variant === variant && scale <= old.scale * 1.5 && scale >= old.scale / 4) return old;
  const pk = app.pickerFor(st, space);
  const block = st.doc.blocks.get(space);
  if (!pk || !block) return null;
  const w = (vis[2] - vis[0]) / 2;
  const h = (vis[3] - vis[1]) / 2;
  const region: Region = [vis[0] - w, vis[1] - h, vis[2] + w, vis[3] + h];
  const lim = job.within;
  if (lim) for (const i of [0, 1, 2, 3] as const) region[i] = i < 2 ? Math.max(region[i], lim[i]) : Math.min(region[i], lim[i]);
  const handles = pk.overlapping(region);
  if (handles.length > budget.n) return null;
  const want = new Set(handles);
  const list = block.entities.filter((e) => want.has(e.handle) && !st.hiddenObjects.has(e.handle));
  const coarse = dense || err >= COARSE_PX;
  // 모형 공간을 크게 확대했을 때는 757차 전처럼 최상위 객체 수로만 정한다
  const limit = coarse ? budget.n : Math.min(budget.n, LIGHT_OBJECTS);
  const work = coarse && !job.spec && space === MODEL_SPACE ? list.length : weigh(st.doc, list, limit);
  if (work > limit) return null;
  budget.n -= work;
  const s = job.spec;
  const scene = new OverlayScene(app.view.renderer, st.doc, list, app.text, space, SHOW_PX / 2 / (scale * ratio), app.imageKeys, app.pdfPages, {
    focus: region,
    ...(dense && { hatchRegion: region }),
    ...(s && { ltFactor: specLt(st, s) }),
    ...(s?.anno && { annoScale: s.anno, annoAllVisible: s.vis }),
  });
  return { docId: st.docId, space, gen: st.gen, region, scale, scene, variant };
}

/** 외부 참조 하나의 세부 장면(한도와 문턱은 이 도면의 것과 같다) */
function xrefDetailFor(app: App, st: DocState, { p, vis, scale }: ShownXref, old: DetailScene | undefined, budget: { n: number }): DetailScene | null {
  const { doc, scene: base } = p.file;
  const ratio = app.view.pixelRatio;
  const err = sceneError(doc, MODEL_SPACE, base.bounds) * scale;
  const block = doc.blocks.get(MODEL_SPACE);
  if (!block || !(err * ratio >= SHOW_PX)) return null;
  if (xrefDetailShows(old, p, vis) && scale <= old.scale * 1.5 && scale >= old.scale / 4) return old;
  const w = (vis[2] - vis[0]) / 2;
  const h = (vis[3] - vis[1]) / 2;
  const region: Region = [vis[0] - w, vis[1] - h, vis[2] + w, vis[3] + h];
  const limit = err >= COARSE_PX ? budget.n : Math.min(budget.n, LIGHT_OBJECTS);
  const want = new Set<string>();
  const { bounds, length } = base.entities;
  for (let i = 0; i < length; i++) {
    const k = i * 4;
    if (bounds[k]! > region[2] || bounds[k + 1]! > region[3] || bounds[k + 2]! < region[0] || bounds[k + 3]! < region[1]) continue;
    want.add(base.entities.handle(i));
    if (want.size > limit) return null;
  }
  // 구성선 · 광선은 상자가 없다(767차 — 전에는 크게 확대하면 화면에서 사라졌다)
  const { xlines, xlineHandles } = base.source;
  xlineHandles.forEach((h, i) => void (cutEndless(xlines, i * 7, region) && want.add(h)));
  const list = block.entities.filter((e) => want.has(e.handle));
  const work = weigh(doc, list, limit);
  if (!work || work > limit) return null;
  budget.n -= work;
  const scene = new OverlayScene(app.view.renderer, doc, list, app.text, MODEL_SPACE, SHOW_PX / 2 / (scale * ratio), app.imageKeys, app.pdfPages, { focus: region, ltFactor: p.file.lt ?? 1, byBlock: p.file.dress?.block });
  return { docId: st.docId, space: MODEL_SPACE, gen: st.gen, region, scale, scene, xref: base };
}

/** 세부 장면을 모두 놓는다. keep은 남길 것 */
export function dropDetails(app: App, keep: ReadonlySet<DetailScene> = new Set()): void {
  const v = app.view;
  let dropped = false;
  const drop = (d: DetailScene): boolean => {
    if (keep.has(d)) return false;
    d.scene.dispose(v.renderer);
    return (dropped = true);
  };
  if (v.detail && drop(v.detail)) v.detail = null;
  for (const [k, d] of [...v.layoutDetails]) if (drop(d)) v.layoutDetails.delete(k);
  if (dropped) v.requestRender();
}

/** 화면이 멎은 뒤: 보이는 영역의 세부 장면을 맞춘다. 바뀐 것이 있으면 참 */
export function updateDetails(app: App, st: DocState | null): boolean {
  const v = app.view;
  const before = [v.detail, ...v.layoutDetails.values()];
  let model: DetailScene | null = null;
  const layout = new Map<string, DetailScene>();
  const budget = { n: MAX_OBJECTS };
  if (st && !st.onLayout) {
    model = detailFor(app, st, { space: st.space, vis: v.visibleWorld(), scale: v.camera().scale }, v.detail, budget);
  } else if (st) {
    const { scale, visible } = v.paperView();
    const space = st.displaySpace;
    const put = (key: string, job: Job): void => {
      const d = st.scenes.has(job.space) ? detailFor(app, st, job, v.layoutDetails.get(key), budget) : null;
      if (d) layout.set(key, d);
    };
    put('', { space, vis: visible, scale });
    const lay = st.layoutFor(space);
    for (const vp of lay ? layoutViewports(st.doc, lay) : []) {
      const vx = viewportXf(st.doc, vp);
      const vis = viewportVisible(vx, visible);
      if (vis) put(vp.handle, { space: MODEL_SPACE, vis, scale: scale * vx.k, spec: viewportSpec(st, vx), within: viewportVisible(vx, [-Infinity, -Infinity, Infinity, Infinity])! });
    }
  }
  if (st)
    for (const [key, x] of v.shownXrefs) {
      const d = xrefDetailFor(app, st, x, v.layoutDetails.get(key), budget);
      if (d) layout.set(key, d);
    }
  dropDetails(app, new Set([...(model ? [model] : []), ...layout.values()]));
  v.detail = model;
  for (const [k, d] of layout) v.layoutDetails.set(k, d);
  const after = [v.detail, ...v.layoutDetails.values()];
  if (after.length === before.length && after.every((d) => before.includes(d))) return false;
  v.requestRender();
  return true;
}

/** 지금 고르고 그리는 좌표계의 화면을 덮고 있는 세부 장면 */
export function shownDetail(app: App, st: DocState): DetailScene | null {
  const v = app.view;
  const d = st.msVp ? v.layoutDetails.get(st.msVp.handle) : st.onLayout ? v.layoutDetails.get('') : v.detail;
  if (!d) return null;
  let vis: Region | null = v.visibleWorld();
  if (st.msVp) {
    const m = v.msInfo(st);
    vis = m && viewportVisible(m.vx, v.paperView().visible);
  }
  return vis && detailShows(d, st, st.space, vis) ? d : null;
}
