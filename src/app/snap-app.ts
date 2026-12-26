/**
 * 가상 교차점(APP) 스냅: 커서 근처 객체의 곡선을 자연스럽게 늘린 것(선 → 무한선, 호 → 원, 타원호 → 타원, 스플라인은 그대로)끼리의
 * 교점을 객체의 정확한 형상으로 구한다(src/edit/geom/intersect.ts intersectPieces — 선·원·타원은 해석적, 그 밖은 뉴턴).
 * 평면도에 투영해 만나 보이면 Z가 달라도 잡힌다(가상). AutoCAD 도움말처럼 선·폴리선(2D·3D)·광선·구성선·호·원·타원·타원호·스플라인에
 * 잡히고, 블록 안의 그런 객체도 블록 변환대로 본다.
 *
 * 전에는 화면 장면의 선분(곡선을 꺾은선으로 그린 Float32 선분)을 무한히 늘려 만난 점이었다. 그래서
 *  - 원·호·타원·스플라인 위에서는 이웃한 두 현이 꺾인 자리마다 가짜 가상 교차점이 생겼고(근처점보다 먼저 잡혀 근처점을 가렸다),
 *  - 호의 연장이 원이 아니라 끝 현의 직선이었고, 교점도 꺾은선 오차·Float32 반올림만큼 어긋났으며,
 *  - 해치 무늬·문자 획·치수 화살촉 선분끼리도 가상 교차점이 되었다.
 */
import type { CadDocument, Entity, Vec3 } from '../core/model';
import { type ExpandBudget, spendExpand } from '../core/limits';
import { tableKey } from '../core/model';
import { type Mat, identity, withOcs } from '../geom/matrix';
import { type Piece, pieceBox, pieceNearest, pieceSize } from '../edit/geom/curve';
import { intersectPieces } from '../edit/geom/intersect';
import type { Box } from '../edit/geom/math';
import { entityPath } from '../edit/geom/path';
import { affinePiece, placedPieces } from '../edit/geom/placed';
import { type BoxTree, boxTree } from '../edit/pdfsnap';
import { xclipShows } from '../edit/xclip';
import { type Cells, ENDLESS, type Extent, type Shows, type Step, bothShow, eachNear, latticeOf, showsAt } from './minsert';
import { type LayersNow, type Picker, type XrefPart, seenLayer } from './pick';
import { type Look, blockMatrix, climb, kidsNear } from './snap-block';
import type { RawSnap } from './snap';
import type { Pt } from './view';

export { affinePiece };

/** 가상 교차점 후보 하나 */
export interface AppPoint {
  x: number;
  y: number;
  handle: string;
  handle2: string;
}

/** 블록 안 객체의 조각(그 블록 참조의 핸들) */
interface OwnedPiece extends EntityPiece {
  /** 늘린 곡선에서 커서까지 거리 */
  d: number;
}

/** 늘린 곡선(선 → 무한선, 호 → 원, 타원호 → 타원, 스플라인 그대로)에서 q까지 거리 */
function carrierDist(pc: Piece, q: Pt): number {
  switch (pc.k) {
    case 'line': {
      const dx = pc.b.x - pc.a.x;
      const dy = pc.b.y - pc.a.y;
      const l = Math.hypot(dx, dy);
      return l > 0 ? Math.abs(dx * (q.y - pc.a.y) - dy * (q.x - pc.a.x)) / l : Math.hypot(q.x - pc.a.x, q.y - pc.a.y);
    }
    case 'arc':
      return Math.abs(Math.hypot(q.x - pc.c.x, q.y - pc.c.y) - pc.r);
    case 'ell':
      return pieceNearest(pc, q, false).d;
    case 'nurbs':
      return pieceNearest(pc, q).d;
  }
}

/** 블록 참조 안의 객체: 안쪽 객체의 핸들과 그것을 담은 (맨 바깥이 아닌) 블록 참조 */
export interface Trail {
  h: string;
  up?: Trail;
}

/** 맨 바깥 객체부터 안쪽 객체까지의 핸들. 이을 수 없는 것(외부 참조의 것, 다중 삽입의 첫 칸이 아닌 것 — trail이 null)과 객체를 모르는 것은 null */
export function trailPath(handle: string | undefined, trail: Trail | null | undefined): string[] | null {
  if (!handle || trail === null) return null;
  const out: string[] = [];
  for (let t = trail; t; t = t.up) out.push(t.h);
  out.push(handle);
  return out.reverse();
}

/** 블록 참조 안의 객체와 그것을 도면에 놓는 변환(돌출 앞까지). 그 객체의 조각들이 함께 쓴다(772차) */
export interface Inside {
  e: Entity;
  m: Mat;
  /** Z를 모르는 참조 도면의 것 */
  flat?: boolean;
  /** 닫힌 폴리선의 기하학적 중심(처음 물을 때 셈한다 — snap.ts) */
  gcen?: Vec3 | null;
  /** 폴리선의 호 구간의 중심들(처음 물을 때 셈한다 — snap-inner.ts) */
  bulges?: RawSnap[];
}

/** 객체의 조각 하나. 자른(XCLIP) 블록 · 참조의 것이면 shows가 보이는 자리를 가린다 */
export interface EntityPiece {
  pc: Piece;
  handle: string;
  /** 블록 참조 안의 어느 객체의 것인지와, 다중 삽입의 칸이면 첫 칸에서의 걸음 */
  of?: Inside;
  by?: Step;
  /** 블록 참조 안의 어느 객체인지(없으면 handle 자신, null이면 이을 수 없는 것 — trailPath) */
  trail?: Trail | null;
  shows?: Shows;
  extent?: Extent;
  /** 벽을 가려 모을 때(WallTest): 이 조각이 따르는 도면층 */
  on?: string;
  /** 끊긴 선종류인지(WallTest.tell일 때) */
  dashed?: true;
  /** 보이는 색과 선종류(WallTest.look일 때 — lookOf) */
  look?: string;
}

/** 방의 벽으로 볼 객체(778차 — roomrule.ts). 도면층은 이 도면의 이름(표 열쇠)이고, 이은 외부 참조의 것은 `참조|도면층`이다 */
export interface WallTest {
  layer(key: string): boolean;
  /** 끊긴 선종류(중심선 · 숨은선)의 것도 벽으로 보는지 */
  broken: boolean;
  /** 끊긴 선종류를 빼더라도 호는 모은다: 문이 도는 자리는 숨은선으로도 그린다(787차) */
  arcs?: boolean;
  /** 조각마다 끊긴 선인지 적는다: 축선을 찾는 데 쓴다(802차) */
  tell?: true;
  /** 조각마다 보이는 색과 선종류를 적는다: 배관의 계통을 나누는 데 쓴다(805차) */
  look?: true;
}

/** 조각이 이만큼 넘는 객체는 놓은 조각을 두고 쓴다: 꼭짓점이 만 개인 폴리선을 커서를 움직일 때마다 다시 놓지 않게 */
const MANY = 64;
/** 두고 쓰는 조각의 최대 개수. 넘으면 비우고 다시 모은다 */
const KEPT = 200_000;

/** 놓은 조각과 그 상자 나무(객체와 놓은 변환마다). 부르는 쪽이 형상 캐시와 수명을 같이한다 */
export class PlacedLong {
  private readonly of = new Map<Entity, Map<string, { pcs: Piece[]; tree: BoxTree }>>();
  private size = 0;

  /** 커서 둘레의 조각. 짧은 객체는 모두 */
  near(e: Entity, m: Mat, look: Look): Piece[] {
    const key = m.join();
    let known = this.of.get(e)?.get(key);
    if (!known) {
      const pcs = placedPieces(e, m);
      if (pcs.length <= MANY) return pcs;
      if ((this.size += pcs.length) > KEPT) {
        this.of.clear();
        this.size = pcs.length;
      }
      known = { pcs, tree: boxTree(pcs.length, (i) => coverOf(pcs[i]!)) };
      const at = this.of.get(e);
      if (at) at.set(key, known);
      else this.of.set(e, new Map([[key, known]]));
    }
    const { at, reach, work } = look;
    if (!at) return known.pcs;
    const { pcs, tree } = known;
    const ids = climb(
      tree,
      (x0, y0, x1, y1) => {
        if (work) work.boxes++;
        return at.some((p) => x0 <= p.x + reach && x1 >= p.x - reach && y0 <= p.y + reach && y1 >= p.y - reach);
      },
      Infinity,
    )!;
    return ids.sort((a, b) => a - b).map((i) => pcs[i]!);
  }
}

/** 조각을 모으며 안쪽으로 들고 가는 것 */
interface Within {
  look: Look;
  budget: ExpandBudget;
  long: PlacedLong;
  /** 담은 참조의 도면층(맨 위면 '0') */
  layer: string;
  layers: LayersNow;
  shows?: Shows;
  trail?: Trail | null;
  flat?: boolean;
  walls?: WallTest;
  /** 벽을 가릴 때: 참조 도면의 도면층을 이 도면의 이름으로 */
  named?: (key: string) => string;
  /** 벽을 가릴 때: 연 도면 */
  home?: CadDocument;
  /** 벽을 가릴 때: 담은 참조의 선이 끊긴 것인지(ByBlock 객체가 따른다) */
  dashed?: boolean;
  /** 담은 참조의 색과 선종류(ByBlock 객체가 따른다) */
  skin?: string;
}

/** 보이는 색과 선종류(805차): 색 번호나 r,g,b와, 선종류의 표 열쇠를 줄로 나눈 것. ByLayer와 ByBlock을 따라간다 */
function lookOf(doc: CadDocument, e: Entity, { layer, named, skin, home }: Pick<Within, 'layer' | 'named' | 'skin' | 'home'>): string {
  const l = named && home ? home.layers.get(named(layer)) ?? doc.layers.get(layer) : doc.layers.get(layer);
  const [c0, t0] = (skin ?? '7\nCONTINUOUS').split('\n') as [string, string];
  const tone = (c: { aci: number; rgb?: number } | undefined): string => (!c ? '7' : c.rgb !== undefined ? [c.rgb >> 16, c.rgb >> 8, c.rgb].map((v) => v & 255).join() : String(Math.abs(c.aci)));
  const lt = tableKey(e.linetype || 'ByLayer');
  return `${e.color.rgb === undefined && e.color.aci === 0 ? c0 : e.color.rgb === undefined && e.color.aci === 256 ? tone(l?.color) : tone(e.color)}\n${lt === 'BYBLOCK' ? t0 : lt === 'BYLAYER' ? tableKey(l?.linetype || 'Continuous') : lt}`;
}

/** 무늬에 빈틈이 있는 선종류인지 */
const gapped = (doc: CadDocument, name: string | undefined): boolean => {
  const lt = name ? doc.linetypes.get(tableKey(name)) : undefined;
  return !!lt && lt.patternLength > 0 && lt.elements.some((x) => x.length < 0);
};
/** 도면층 layer에 놓인 객체의 선이 끊긴 것인지. 외부 참조의 도면층 0은 참조가 놓인 도면층을 따른다 */
function brokenLine(doc: CadDocument, e: Entity, { layer, named, dashed, home }: Pick<Within, 'layer' | 'named' | 'dashed' | 'home'>): boolean {
  const lt = tableKey(e.linetype || 'ByLayer');
  if (lt === 'BYBLOCK') return !!dashed;
  if (lt !== 'BYLAYER') return gapped(doc, lt);
  return named && layer === '0' && home ? gapped(home, home.layers.get(named(layer))?.linetype) : gapped(doc, doc.layers.get(layer)?.linetype);
}

/** 모은 조각. 다중 삽입의 것은 첫 칸만 cells에 있다(minsert.ts) */
export interface Pieces {
  items: EntityPiece[];
  cells: Cells<EntityPiece>[];
}

/** 조각 하나의 범위. 무한한 선은 네모가 없다 */
export function extentOfPiece(pc: Piece): Extent {
  if (pc.k !== 'line') return { box: pieceBox(pc) };
  return { box: pc.inf0 || pc.inf1 ? ENDLESS : pieceBox(pc), line: [pc.a, pc.b] };
}

/** 조각을 모두 덮는 상자(타원 · 스플라인의 pieceBox는 꺾은선의 것이라 곡선이 크기의 1/10,000까지 나간다) */
export function coverOf(pc: Piece, box: Box = extentOfPiece(pc).box): Box {
  const pad = pc.k === 'ell' || pc.k === 'nurbs' ? pieceSize(pc) * 1.1e-4 : 0;
  return pad ? { minX: box.minX - pad, minY: box.minY - pad, maxX: box.maxX + pad, maxY: box.maxY + pad } : box;
}

/** 점 p에서 reach 안의 네모에 닿는 다중 삽입 칸의 조각을 visit에 */
export function cellPieces(cells: readonly Cells<EntityPiece>[], p: Pt, reach: number, visit: (x: EntityPiece) => void): void {
  eachNear(
    cells,
    p,
    reach,
    (x) => (x.extent ??= extentOfPiece(x.pc)),
    (x, by, outer) => {
      const shows = showsAt(x.shows, by, outer);
      visit({ pc: affinePiece(x.pc, [1, 0, 0, 1, by.x, by.y]), handle: x.handle, trail: by.x || by.y ? null : x.trail, ...(x.of ? { of: x.of, by } : {}), ...(shows ? { shows } : {}), ...(x.on ? { on: x.on } : {}), ...(x.dashed ? { dashed: x.dashed } : {}) });
    },
  );
}

/**
 * 조각을 모은다(블록 참조는 커서 둘레에 닿을 수 있는 안쪽 객체까지, 깊이 제한 — entitySnaps와 같다). 교차점·수직·근처점(snap-exact.ts)도 쓴다.
 * 끄거나 동결한 도면층의 것과 숨긴 것은 뺀다(761차)
 */
function collectPieces(doc: CadDocument, e: Entity, m: Mat | null, handle: string, depth: number, w: Within, out: Pieces): void {
  if (e.type === 'INSERT') {
    if (depth >= 3) return;
    const blk = doc.blocks.get(tableKey(e.block));
    if (!blk) return;
    const om = withOcs(m ?? identity(), e.extrusion);
    const bm = blockMatrix(e, om, blk);
    const grid = latticeOf(e, om);
    const near = kidsNear(doc, blk, bm, grid, w.look, w.budget.left);
    if (near.cut) w.budget.cut = true;
    if (!spendExpand(w.budget, near.ids.length)) return;
    const own = near.ids.length ? xclipShows(doc, e, m ?? undefined) : null;
    const shows = grid ? (own ?? undefined) : bothShow(w.shows, own);
    const into: Pieces = grid ? { items: [], cells: [] } : out;
    const { walls, named, home } = w;
    const wall = walls ? { walls, ...(named ? { named } : {}), ...(home ? { home } : {}), dashed: (!walls.broken || !!walls.tell) && brokenLine(doc, e, w), ...(walls.look ? { skin: lookOf(doc, e, w) } : {}) } : {};
    for (const i of near.ids) {
      const c = blk.entities[i]!;
      const layer = c.type === 'ATTDEF' ? null : seenLayer(c, w.layer, w.layers);
      if (layer !== null) collectPieces(doc, c, bm, handle, depth + 1, { look: near.look, budget: w.budget, long: w.long, layer, layers: w.layers, trail: w.trail === null ? null : { h: c.handle, up: w.trail }, ...(shows ? { shows } : {}), ...(w.flat ? { flat: true } : {}), ...wall }, into);
    }
    if (grid) out.cells.push({ grid, items: into.items, inner: into.cells, ...(w.shows ? { shows: w.shows } : {}) });
    return;
  }
  const on = w.walls && (w.named?.(w.layer) ?? w.layer);
  if (w.walls && (!w.walls.layer(on!) || (!w.walls.broken && !(w.walls.arcs && e.type === 'ARC') && brokenLine(doc, e, w)))) return;
  const of: Inside | undefined = m ? { e, m, ...(w.flat ? { flat: true } : {}) } : undefined;
  const dashed = { ...(w.walls?.tell && brokenLine(doc, e, w) ? { dashed: true as const } : {}), ...(w.walls?.look ? { look: lookOf(doc, e, w) } : {}) };
  for (const pc of m ? w.long.near(e, m, w.look) : (entityPath(e)?.pieces ?? [])) out.items.push({ pc, handle, ...(of ? { of } : {}), ...(w.trail !== undefined ? { trail: w.trail } : {}), ...(w.shows ? { shows: w.shows } : {}), ...(on ? { on } : {}), ...dashed });
}

/** 조각 위의 점이 보이는 자리인지(자르지 않은 것은 늘 보인다) */
export const seenOn = (p: { shows?: Shows }, q: Pt): boolean => !p.shows || p.shows(q.x, q.y);

/** 커서를 한 번 움직일 때 객체 하나에서 펼치는 안쪽 객체의 수. 넘으면 커서 쪽으로 좁힌다 */
const PARTS = 20_000;

/**
 * 고를 수 있는 객체의 조각: 블록 참조는 점 p에서 reach 안의 네모에 닿을 수 있는 것만, 이은 외부 참조는 네모 r에 닿는 참조 도면의 객체까지(760차).
 * 둘레에 PARTS개보다 많으면 네모를 좁혀 다시 모은다: 겹친 블록이 한자리에 수백만 개를 그려도 커서가 멎지 않고, 커서에 가까운 것은 남는다
 */
export function pickPieces(doc: CadDocument, picker: Picker, e: Entity, p: Pt, reach: number, r: readonly [number, number, number, number], long = new PlacedLong(), work?: { boxes: number }): Pieces {
  const parts = e.type === 'INSERT' ? (picker.xrefs?.parts(e.handle, r) ?? []) : [];
  for (let k = 0; ; k++) {
    const out: Pieces = { items: [], cells: [] };
    const budget: ExpandBudget = { left: PARTS, cut: false };
    collectFrom(doc, picker, e, parts, { look: { at: [p], reach: reach / 2 ** k, ...(work ? { work } : {}) }, budget, long }, out);
    if (!budget.cut || k === 6) return out;
  }
}

/**
 * 객체의 조각 가운데 점들(look.at)에서 저마다 look.reach 안의 네모에 닿을 수 있는 것(776차 — 빠른 측정의 반직선과 닫힌 자리). r은 그 네모들을 모두 덮는
 * 네모다(이은 외부 참조). 몫(budget)을 넘으면 budget.cut이 켜지고 점에 가까운 것만 남는다. walls를 주면 벽으로 볼 것만 모으고 그 도면층을 싣는다(778차)
 */
export function lookPieces(doc: CadDocument, picker: Picker, e: Entity, look: Look, r: readonly [number, number, number, number], budget: ExpandBudget, long: PlacedLong, walls?: WallTest): Pieces {
  const out: Pieces = { items: [], cells: [] };
  if (e.type === 'INSERT') {
    // 스냅의 몫(200개)으로 자르면 큰 참조 도면의 벽이 말없이 빠진다(778차)
    const most = Math.max(1, budget.left);
    const parts = picker.xrefs?.parts(e.handle, r, most) ?? [];
    if (parts.length >= most) budget.cut = true;
    collectFrom(doc, picker, e, parts, { look, budget, long, ...(walls ? { walls, home: doc } : {}) }, out);
    return out;
  }
  const layer = tableKey(e.layer);
  if (walls && (!walls.layer(layer) || (!walls.broken && !(walls.arcs && e.type === 'ARC') && brokenLine(doc, e, { layer })))) return out;
  const dashed = { ...(walls?.tell && brokenLine(doc, e, { layer }) ? { dashed: true as const } : {}), ...(walls?.look ? { look: lookOf(doc, e, { layer }) } : {}) };
  for (const pc of long.near(e, HERE, look)) out.items.push({ pc, handle: e.handle, ...(walls ? { on: layer } : {}), ...dashed });
  return out;
}

/** 맨 위에 놓인 객체의 변환 */
const HERE = identity();

function collectFrom(doc: CadDocument, picker: Picker, e: Entity, parts: readonly XrefPart[], look: Pick<Within, 'look' | 'budget' | 'long' | 'walls' | 'home'>, out: Pieces): void {
  collectPieces(doc, e, null, e.handle, 0, { ...look, layer: tableKey(e.layer), layers: picker.layers }, out);
  const dashed = !!look.walls && (!look.walls.broken || !!look.walls.tell) && brokenLine(doc, e, { layer: tableKey(e.layer) });
  const skin = look.walls?.look ? { skin: lookOf(doc, e, { layer: tableKey(e.layer) }) } : {};
  for (const x of parts) collectPieces(x.doc, x.e, x.m, e.handle, 1, { ...look, ...(look.walls ? { dashed, ...skin, ...(x.named ? { named: x.named } : {}) } : {}), layer: tableKey(x.e.layer), layers: x.layers, shows: x.shows, trail: null, ...(x.flat ? { flat: true } : {}) }, out);
}

/** 화면의 꺾은선이 곡선에서 벗어날 수 있는 거리. 조준창에 견주어 하찮으면 0(보통 축척 — 전과 같은 길) */
export function curveSlack(picker: Picker, aperture: number): number {
  // 스플라인은 나눔 공차를 가운데 점으로만 재므로 두 배로
  const s = 2 * (picker.curveTol || 0);
  return s > aperture * 0.1 ? s : 0;
}

/**
 * 커서 p 근처의 가상 교차점: 조준창 4배 안에 있는 객체의 조각 중 늘린 곡선이 조준창 안을 지나는 것끼리의 교점(조준창 안).
 * 같은 조각끼리는 보지 않는다(서로 다른 객체·같은 폴리선의 다른 구간)
 */
export function apparentSnaps(doc: CadDocument, picker: Picker, p: Pt, aperture: number): AppPoint[] {
  const reach = aperture * 4;
  const all: EntityPiece[] = [];
  const add = (x: EntityPiece) => void all.push(x);
  // 크게 확대하면 화면의 꺾은선이 곡선에서 벗어난 만큼 넓게 고르고 곡선으로 거른다(756차)
  const wide = reach + curveSlack(picker, aperture);
  for (const c of picker.candidates(p.x, p.y, wide).slice(0, 200)) {
    const e = picker.entity(c.handle);
    // 화면 형상(캐시)으로 먼저 거른다: 조준창 4배 밖의 객체는 조각을 만들지 않는다
    if (!e || picker.distance(c.handle, p.x, p.y, wide) > wide) continue;
    const own = pickPieces(doc, picker, e, p, wide, [p.x - wide, p.y - wide, p.x + wide, p.y + wide]);
    own.items.forEach(add);
    cellPieces(own.cells, p, wide, add);
    if (all.length > 4000) break;
  }
  const near: OwnedPiece[] = [];
  for (const { pc, handle, shows } of all) {
    // 범위 상자(무한선은 상자가 없다)로 먼저 거르고, 조각 자체가 조준창 4배 안 + 늘린 곡선이 조준창 안
    if (pc.k !== 'line' || (!pc.inf0 && !pc.inf1)) {
      const b = pieceBox(pc);
      if (b.minX - reach > p.x || b.maxX + reach < p.x || b.minY - reach > p.y || b.maxY + reach < p.y) continue;
    }
    const d = carrierDist(pc, p);
    if (d > aperture) continue;
    if (pieceNearest(pc, p).d > reach) continue;
    near.push({ pc, handle, d, ...(shows ? { shows } : {}) });
  }
  near.sort((a, b) => a.d - b.d);
  const list = near.slice(0, 40);
  const out: AppPoint[] = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const A = list[i]!;
      const B = list[j]!;
      for (const h of intersectPieces(A.pc, B.pc, true, true))
        // 잘려 보이지 않는 자리는 잡지 않는다(761차)
        if (Math.hypot(h.p.x - p.x, h.p.y - p.y) <= aperture && seenOn(A, h.p) && seenOn(B, h.p)) out.push({ x: h.p.x, y: h.p.y, handle: A.handle, handle2: B.handle });
    }
  return out;
}
