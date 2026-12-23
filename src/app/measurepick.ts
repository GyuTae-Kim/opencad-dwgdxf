/**
 * 재는 명령(MEASUREGEOM · AREA · MEASUREANGLE)이 고른 것(774차): 맨 위의 객체이거나, 블록 참조 안에서 누른 자리에 보이는 객체다.
 *
 * 전에는 맨 위의 객체만 재어, 블록 · 외부 참조 안의 원과 경계나 배치의 뷰포트로 본 모형 객체는 「잴 수 없다」고만 했다. 안쪽 객체와 놓인 변환은
 * 객체 스냅과 같은 길(snap-inner.ts)로 찾고, 스냅할 것이 없는 해치와 영역만 여기서 따로 찾는다. 값은 그 참조를 분해해 맨 위에 놓은 객체의 값이고,
 * 뷰포트로 본 것은 모형 공간의 값이다
 */
import { type CadDocument, type Entity, type HatchEntity, MODEL_SPACE, tableKey } from '../core/model';
import { type ExpandBudget, spendExpand } from '../core/limits';
import { type Piece, flattenPiece, pathNearest, pieceNearest, pieceSize } from '../edit/geom/curve';
import { type Box, emptyBox, growBox } from '../edit/geom/math';
import { massPropsOfGroups, regionGroups } from '../edit/geom/massprop';
import { type TrueShape, laidRegion, planeScale, shapeArea, shapeLength, trueShape } from '../edit/geom/placed';
import { xclipShows } from '../edit/xclip';
import { type Mat, apply, identity, planarScale, withOcs } from '../geom/matrix';
import { pathLoop } from '../render/hatch';
import { coverRule, coveredArea } from '../render/hatchcover';
import type { App, EntityPick } from './app';
import { pickedViewport } from './dimcmds';
import { hatchArea, ringArea } from './inquiry';
import { type Cells, type Shows, type Step, bothShow, eachNear, latticeOf, showsAt } from './minsert';
import { type LayersNow, type Picker, seenLayer } from './pick';
import type { ViewportXf } from './scene';
import { curveSlack, seenOn } from './snap-app';
import { type Look, type Sort, blockMatrix, boxed, grow, kidsNear, none } from './snap-block';
import { innerNear } from './snap-inner';
import type { Pt } from './view';
import { throughViewport } from './vpsnap';

/** 잴 객체와 그것을 놓은 변환 */
export interface Target {
  e: Entity;
  m: Mat;
  /** 누른 자리(m으로 놓은 좌표 — 다중 삽입이면 첫 칸으로 되돌린 자리) */
  at: Pt;
  /** 다중 삽입의 첫 칸에서의 걸음 */
  by?: Step;
}

/** 해치나 영역 하나 */
interface Face {
  e: Entity;
  m: Mat;
  loops: number[][];
  box: Box;
  shows?: Shows;
}
interface Faces {
  items: Face[];
  cells: Cells<Face>[];
}

const isFace = (e: Entity): boolean => e.type === 'HATCH' || e.type === 'MPOLYGON' || e.type === 'REGION';

/** 도면에서 본 고리: 해치는 경계, 영역은 모서리 선 */
function loopsOf(e: Entity, m: Mat): number[][] {
  if (e.type === 'REGION') return (e.wires ?? []).map((w) => w.flatMap((p) => [apply(m, p.x, p.y, p.z)].flatMap((q) => [q.x, q.y])));
  const { M, loops } = hatchLoops(e as HatchEntity, m);
  return loops.map((l) => {
    const out: number[] = [];
    for (let i = 0; i + 1 < l.length; i += 2) {
      const q = apply(M, l[i]!, l[i + 1]!, (e as HatchEntity).elevation);
      out.push(q.x, q.y);
    }
    return out;
  });
}

/** 해치 경계의 고리(해치의 평면 좌표)와 그 평면을 놓는 변환 */
function hatchLoops(h: HatchEntity, m: Mat): { M: Mat; loops: number[][] } {
  const tol = 1e-6 + 0.0005 * Math.max(1, Math.abs(h.patternScale));
  return { M: withOcs(m, h.extrusion), loops: h.paths.map((p) => pathLoop(p, tol)) };
}

/** 블록 안의 해치와 영역을 자리로 찾는 나무(775차 — 전에는 누를 때마다 블록의 해치를 모두 폈다) */
const FACE: Sort = {
  box(e) {
    if (!isFace(e)) return undefined;
    const b = none();
    if (e.type === 'REGION') for (const w of e.wires ?? []) for (const p of w) grow(b, p.x, p.y, p.z);
    else {
      const { M, loops } = hatchLoops(e as HatchEntity, identity());
      const r = emptyBox();
      for (const l of loops) for (let i = 0; i + 1 < l.length; i += 2) growBox(r, l[i]!, l[i + 1]!);
      if (r.minX <= r.maxX)
        for (const x of [r.minX, r.maxX])
          for (const y of [r.minY, r.maxY]) {
            const p = apply(M, x, y, (e as HatchEntity).elevation);
            grow(b, p.x, p.y, p.z);
          }
    }
    return boxed(b);
  },
  known: new WeakMap(),
};

interface Within {
  look: Look;
  layer: string;
  layers: LayersNow;
  budget: ExpandBudget;
  shows?: Shows;
}

/** 블록 참조 안에서 누른 자리에 닿을 수 있는 해치와 영역을 모은다(snap-app.ts collectPieces와 같은 깊이 · 도면층 · 자르기) */
function collectFaces(doc: CadDocument, e: Entity, m: Mat | null, depth: number, w: Within, out: Faces): void {
  if (e.type !== 'INSERT') {
    if (!m || !isFace(e)) return;
    const loops = loopsOf(e, m);
    const box = emptyBox();
    for (const l of loops) for (let i = 0; i + 1 < l.length; i += 2) growBox(box, l[i]!, l[i + 1]!);
    out.items.push({ e, m, loops, box, ...(w.shows ? { shows: w.shows } : {}) });
    return;
  }
  const blk = depth < 3 ? doc.blocks.get(tableKey(e.block)) : undefined;
  if (!blk) return;
  const om = withOcs(m ?? identity(), e.extrusion);
  const bm = blockMatrix(e, om, blk);
  const grid = latticeOf(e, om);
  const { ids, look } = kidsNear(doc, blk, bm, grid, w.look, w.budget.left, FACE);
  if (!ids.length || !spendExpand(w.budget, ids.length)) return;
  const own = xclipShows(doc, e, m ?? undefined);
  const shows = grid ? (own ?? undefined) : bothShow(w.shows, own);
  const into: Faces = grid ? { items: [], cells: [] } : out;
  for (const i of ids) {
    const c = blk.entities[i]!;
    const layer = seenLayer(c, w.layer, w.layers);
    if (layer !== null) collectFaces(doc, c, bm, depth + 1, { ...w, look, layer, shows }, into);
  }
  if (grid) out.cells.push({ grid, items: into.items, inner: into.cells, ...(w.shows ? { shows: w.shows } : {}) });
}

const contains = (l: readonly number[], p: Pt): boolean => {
  let on = false;
  for (let i = 0, j = l.length - 2; i + 1 < l.length; j = i, i += 2)
    if (l[i + 1]! > p.y !== l[j + 1]! > p.y && p.x < ((l[j]! - l[i]!) * (p.y - l[i + 1]!)) / (l[j + 1]! - l[i + 1]!) + l[i]!) on = !on;
  return on;
};

/** 꺾은선(closed면 고리)에서 점까지의 거리 */
function gap(l: readonly number[], p: Pt, closed: boolean): number {
  let d = Infinity;
  for (let i = 0; i + (closed ? 1 : 3) < l.length; i += 2) {
    const j = (i + 2) % l.length;
    d = Math.min(d, pieceNearest({ k: 'line', a: { x: l[i]!, y: l[i + 1]! }, b: { x: l[j]!, y: l[j + 1]! } }, p).d);
  }
  return d;
}

/** 한도: 누른 자리 하나에서 모으는 해치와 영역의 수 */
const FACES = 20_000;

/** 블록 참조 top 안에서 누른 자리 p에 보이는 해치 · 영역 */
export function facesAt(doc: CadDocument, picker: Picker, top: Entity, p: Pt, tol: number, work?: { boxes: number }): { t: Target; d: number }[] {
  const all: Faces = { items: [], cells: [] };
  const budget: ExpandBudget = { left: FACES, cut: false };
  const near: Look = { at: [p], reach: tol, ...(work ? { work } : {}) };
  collectFaces(doc, top, null, 0, { look: near, layer: tableKey(top.layer), layers: picker.layers, budget }, all);
  for (const x of picker.xrefs?.parts(top.handle, [p.x - tol, p.y - tol, p.x + tol, p.y + tol]) ?? []) collectFaces(x.doc, x.e, x.m, 1, { look: near, layer: tableKey(x.e.layer), layers: x.layers, budget, shows: x.shows }, all);
  const out: { t: Target; d: number }[] = [];
  const look = (f: Face, by: Step | undefined, shows: Shows | undefined): void => {
    const at = by ? { x: p.x - by.x, y: p.y - by.y } : p;
    if (at.x < f.box.minX - tol || at.x > f.box.maxX + tol || at.y < f.box.minY - tol || at.y > f.box.maxY + tol || !seenOn(shows ? { shows } : {}, p)) return;
    const region = f.e.type === 'REGION';
    const on = !region && coverRule((f.e as HatchEntity).hatchStyle)(f.loops.reduce((n, l) => n + (contains(l, at) ? 1 : 0), 0));
    const d = on ? 0 : f.loops.reduce((n, l) => Math.min(n, gap(l, at, !region)), Infinity);
    if (d <= tol) out.push({ t: { e: f.e, m: f.m, at, ...(by ? { by } : {}) }, d });
  };
  for (const f of all.items) look(f, undefined, f.shows);
  eachNear(all.cells, p, tol, (f) => ({ box: f.box }), (f, by, outer) => look(f, by, showsAt(f.shows, by, outer)));
  return out;
}

/**
 * 블록 참조 top 안에서 누른 자리 p의 객체: 허용 거리 tol 안에 보이는 선 가운데 want인 것 중 가장 가까운 것, 없으면 p를 덮은 해치,
 * want인 것이 없으면 가장 가까운 것(왜 잴 수 없는지 말하려고). 아무것도 없으면 null
 */
export function insideAt(doc: CadDocument, picker: Picker, top: Entity, p: Pt, tol: number, want: (t: Target) => boolean): Target | null {
  const lines: { t: Target; d: number }[] = innerNear(doc, picker, top.handle, p, tol, curveSlack(picker, tol)).map(({ of, by, d }) => {
    // 겹친 참조 도면의 것은 놓은 Z를 모른다: 높이도 평면과 같은 배율로 놓인 것으로 본다
    const m = of.flat ? Object.assign(of.m.slice(), { 10: planarScale(of.m) }) : of.m;
    return { t: { e: of.e, m, at: by ? { x: p.x - by.x, y: p.y - by.y } : p, ...(by ? { by } : {}) }, d };
  });
  const faces = facesAt(doc, picker, top, p, tol);
  for (const f of faces) if (f.t.e.type === 'REGION') lines.push(f);
  // 같은 거리면 나중에 그린 것
  const best = (list: readonly { t: Target; d: number }[]): Target | undefined => list.reduce<{ t: Target; d: number } | undefined>((a, b) => (a && a.d < b.d - tol * 0.05 ? a : b), undefined)?.t;
  const fills = faces.filter((f) => f.t.e.type !== 'REGION');
  const good = lines.filter((x) => want(x.t));
  return best(good) ?? best(fills.filter((x) => want(x.t))) ?? best(lines) ?? best(fills) ?? null;
}

/** 고른 것과 그 뷰포트(배치에서 모형 객체를 골랐으면). t는 블록 참조에서 잴 것을 찾지 못하면 null */
export function targetOf(app: App, r: EntityPick, want: (t: Target) => boolean): { t: Target | null; vx: ViewportXf | null; at: Pt } {
  const vx = pickedViewport(app, r);
  const at = vx && r.viewport ? r.viewport.model : r.point;
  const e = app.entity(r.handle);
  if (!e) return { t: null, vx, at };
  if (e.type !== 'INSERT') return { t: { e, m: identity(), at }, vx, at };
  const st = app.active!;
  const model = vx && app.pickerFor(st, MODEL_SPACE);
  const picker = model ? throughViewport(vx, model, st.layers) : app.picker();
  return { t: picker && insideAt(st.doc, picker, e, at, app.pickedTolerance() / (vx?.k ?? 1), want), vx, at };
}

/** 넓이와 둘레(해치는 넓이만). 넓이가 없는 객체면 null */
export interface Extents {
  a: number | null;
  per: number | null;
}

/** 변환 m으로 놓은 객체의 넓이와 둘레: 열린 곡선은 끝과 처음을 곧게 이은 넓이와 곡선 길이(AutoCAD AREA와 같다) */
export function areaOf(e: Entity, m: Mat = identity()): Extents | null {
  if (e.type === 'HATCH' || e.type === 'MPOLYGON') return { a: hatchArea(e) * planeScale(e, m), per: null };
  if (e.type === 'REGION') {
    const mp = massPropsOfGroups(regionGroups(laidRegion(e, m)));
    return mp ? { a: Math.abs(mp.area), per: mp.perimeter } : null;
  }
  const s = trueShape(e, m);
  const a = s && shapeArea(s);
  return a === null ? null : { a, per: shapeLength(s!) };
}

/**
 * 고리의 부호 넓이와 칠해지는 넓이가 다르면 스스로 엇갈린 것이다(반대로 도는 쪽이 빠지거나, 두 번 감은 곳이 두 번 세어진다).
 * slack = 곡선을 꺾은선으로 편 탓에 달라질 수 있는 넓이. 일이 많으면 엇갈리지 않은 것으로 본다. 측량 좌표에서도 작은 고리의 넓이가 흔들리지 않게
 * 첫 점에서 잰다. 셈의 반올림은 고리의 크기에, 적힌 점의 반올림은 좌표에 비례하고 둘 다 둘레만큼 쌓이므로 그만큼은 같은 것으로 본다(774차 검토 —
 * 전에는 넓이의 비율만 보아, 길이 10,000에 폭 0.0001인 고리를 엇갈렸다고 했다)
 */
export function crossesItself(ring: readonly number[], slack = 0): boolean {
  if (ring.length < 8) return false;
  const near = ring.map((v, i) => v - ring[i % 2]!);
  let far = 0;
  let round = 0;
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length;
    far = Math.max(far, Math.abs(ring[i]!) + Math.abs(near[i]!), Math.abs(ring[i + 1]!) + Math.abs(near[i + 1]!));
    round += Math.hypot(near[j]! - near[i]!, near[j + 1]! - near[i + 1]!);
  }
  const painted = coveredArea([near], 0, { n: 0, limit: 4_000_000 });
  return Math.abs(painted - Math.abs(ringArea(near))) > 1e-9 * painted + 4 * Number.EPSILON * round * far + slack;
}

/** 넓이가 눈에 보이는 것과 다를 수 있는 까닭 */
export function areaCaution(e: Entity, m: Mat = identity()): 'cross' | 'skew' | null {
  if (e.type !== 'LWPOLYLINE' && e.type !== 'POLYLINE' && e.type !== 'SPLINE') return null;
  const s = trueShape(e, m);
  if (!s?.face) return null;
  if (s.skew) return 'skew';
  const { pieces } = s.face;
  const curved = pieces.some((p) => p.k !== 'line');
  const tol = curved ? pieces.reduce((n, p) => Math.max(n, pieceSize(p)), 0) * 1e-5 : 1;
  const ring: number[] = [];
  pieces.forEach((p, i) => {
    const l = flattenPiece(p, tol);
    for (const q of i === pieces.length - 1 && !s.closed ? l : l.slice(0, -1)) ring.push(q.x, q.y);
  });
  return crossesItself(ring, curved ? tol * shapeLength(s) : 0) ? 'cross' : null;
}

/** 원과 호가 될 수 있는 객체 */
const ROUND = new Set(['CIRCLE', 'ARC', 'LWPOLYLINE', 'POLYLINE']);

/** 누른 자리의 조각: 놓인 평면에서 잰 것과 도면에서 본 것. stretched = 원이나 호인데 가로와 세로의 배율이 달라 타원이 된 것 */
export function sideAt({ e, m, at }: Target): { pc: Piece; plan: Piece; shape: TrueShape; stretched: boolean } | null {
  const shape = trueShape(e, m);
  if (!shape) return null;
  const { i } = pathNearest({ ...shape, pieces: shape.plan }, at);
  const pc = shape.pieces[i]!;
  return { pc, plan: shape.plan[i]!, shape, stretched: pc.k === 'ell' && ROUND.has(e.type) };
}
