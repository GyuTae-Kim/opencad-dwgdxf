/**
 * 방 면적표의 마감 물량(787차): 걸레받이 길이와 벽면적의 셈. 화면과 앱을 모른다. 문과 창을 찾는 규칙은 edit/hatch/doorways.ts에 있다.
 * AutoCAD에 같은 기능이 없어 모두 정한 것이다.
 *
 *  - 걸레받이 = 둘레에서 문과 트인 데의 폭을 뺀 길이. 창 아래에는 벽이 있으므로 창은 빼지 않는다. 문짝과 문이 도는 호, 문간의 옆면은 벽이 아니라 들지 않는다
 *  - 벽면적 = (걸레받이 + 문과 트인 데의 폭) × 천장 높이 - 문의 폭 × 문 높이 - 창의 폭 × 창 높이. 트인 데는 문 높이까지 트인 것으로 본다
 *  - 창호표가 있으면 부호가 있는 문과 창의 높이는 거기서 읽는다(817차 — edit/finish/openings.ts). 나머지는 넣은 높이다
 *  - 높이는 도면이 말하지 않으므로 사용자가 넣는다. 드는 높이가 하나라도 없으면 벽면적을 적지 않는다. 문이 천장보다 높으면 천장까지만 뺀다
 *  - 문인지 창인지 가르지 못한 자리는 빼지 않고 곧은 벽으로 두고, 몇 곳이고 얼마나 넓은지 함께 답한다. 사용자가 문 · 창 · 트인 데 · 벽 가운데 하나로 정할 수 있다.
 *    정한 것은 그 자리의 두 끝과 거기 그려진 것이 그대로인 동안만 따른다. 달라졌으면 다시 모르는 자리다
 *    사용자가 정하지 않은 자리의 부호가 창호표에 있고 문이나 창이라고 말하면(SD1 · AW1) 그것으로 정한다(818차). 벽 물량(816차)과 같은 규칙이다
 *  - 둘레가 문짝이나 벽 속을 따라간 자리가 있으면 셈은 하되 확실하지 않다고 한다
 *  - 벽에서 나온 덧기둥은 둘레 그대로 든다. 방 안에 따로 선 도형은 도면층이나 블록의 이름이 벽이나 기둥일 때만 넣는다. 나머지는 가구일 수 있어 넣지 않고 수와 둘레를 답한다
 *  - 벽에 붙은 가구가 둘레에 들었으면 가구의 앞을 따라 잰다. 가구의 도면층을 벽에서 빼면 그 뒤의 벽을 잰다
 *
 * 높이와 길이는 모두 도면 단위다
 */
import { type Piece, pathLength, pieceAt, pieceNearest } from '../edit/geom/curve';
import type { CadDocument, Vec2 } from '../core/model';
import { type Mark, type Says, type Way, type WayKind, isWallName, saysOf, waysOf } from '../edit/hatch/doorways';
import { boxTree, climb } from '../edit/pdfsnap';
import type { Given } from './openread';
import type { Region } from './quickmeasure';
import { type EntityPiece, coverOf } from './snap-app';

/** 목록의 고르기: 마감 물량을 적는지와 넣은 높이들 */
export interface Finish {
  on: boolean;
  /** 천장 · 문 · 창의 높이. 넣지 않았으면 null */
  tall: number | null;
  door: number | null;
  window: number | null;
  /** 문과 창의 높이를 창호표에서 읽는다(817차)와, 다른 도면의 창호표에서 읽어 둔 것(mm) */
  sched: boolean;
  given: Given;
}
export const isNoFinish = (f: Finish): boolean => !f.on && f.tall === null && f.door === null && f.window === null;
export const noFinish = (): Finish => ({ on: false, tall: null, door: null, window: null, sched: true, given: [] });
/** 도면의 크기가 바뀐 판으로 옮긴 높이들 */
export const scaledFinish = (f: Finish, s: number): Finish => ({ ...f, tall: scaled(f.tall, s), door: scaled(f.door, s), window: scaled(f.window, s) });
export const scaled = (v: number | null, s: number): number | null => (v === null ? null : Number((v * s).toPrecision(9)));

/** 방 하나의 벽에서 찾은 것 */
export interface Walls {
  /** 두 자리를 한 자리로 보는 거리 */
  slop: number;
  /** 벽으로 본 고리들의 둘레 */
  rim: number;
  ways: Way[];
  /** 기둥인지 가구인지 몰라 넣지 않은 안쪽 도형의 수와 둘레 */
  loose: { n: number; per: number };
  /** 둘레가 벽도 문도 창도 아닌 데를 지나는 자리들. 있으면 이 방의 물량은 확실하지 않다 */
  odd: Vec2[][];
}

/** 조각이 놓인 도면층과 블록의 이름들. 안쪽 블록부터 */
function namesOf(doc: CadDocument, x: EntityPiece): string[] {
  const block = (h: string): string[] => ((e) => (e?.type === 'INSERT' ? [e.block] : []))(doc.entityIndex.get(h));
  const out: string[] = [];
  for (let t = x.trail; t; t = t.up) out.push(...block(t.h));
  return [...out, ...block(x.handle), ...(x.on ? [x.on] : [])];
}

/** 닫힌 자리의 벽에서 문과 창을 찾는다. near = 그 둘레에 보이는 조각들(끊긴 선은 뺀 것), cap = 가장 두꺼운 벽 */
export function wallsOf(doc: CadDocument, region: Region, near: readonly EntityPiece[], cap: number): Walls {
  const told = new Map<string, Says>();
  const tell = (name: string): Says => {
    let s = told.get(name);
    if (s === undefined) told.set(name, (s = saysOf(name)));
    return s;
  };
  const marks = near.map((x): Mark => ({ pc: x.pc, says: namesOf(doc, x).reduce<Says>((s, name) => s ?? tell(name), null) }));
  const closed = { cuts: region.openings, bars: region.jambs };
  const [outer, ...isles] = region.loops;
  const per = (pieces: Piece[]): number => pathLength({ pieces, closed: true, z: 0 });
  const out: Walls = { slop: cap / 40, rim: per(outer!), ...waysOf(outer!, marks, closed, cap), loose: { n: 0, per: 0 } };
  if (!isles.length) return out;
  const walls = near.filter((x) => namesOf(doc, x).some(isWallName));
  const tree = boxTree(walls.length, (i) => coverOf(walls[i]!.pc));
  const slop = cap / 1000;
  const onWall = (pc: Piece): boolean => {
    const p = pieceAt(pc, 0.5);
    return climb(tree, (x0, y0, x1, y1) => x0 <= p.x + slop && x1 >= p.x - slop && y0 <= p.y + slop && y1 >= p.y - slop, Infinity)!.some((i) => pieceNearest(walls[i]!.pc, p).d <= slop);
  };
  for (const loop of isles) {
    const l = per(loop);
    if (walls.length && loop.every(onWall)) {
      out.rim += l;
      const { ways, odd } = waysOf(loop, marks, closed, cap, true);
      out.ways.push(...ways);
      out.odd.push(...odd);
    } else out.loose = { n: out.loose.n + 1, per: out.loose.per + l };
  }
  return out;
}

/** 모르는 자리를 사용자가 정한 것 */
export type Choice = 'door' | 'window' | 'open' | 'wall';
/** 정한 자리: 두 끝과 정한 것, 그때 거기 그려져 있던 것의 자 */
export interface Settled {
  a: Vec2;
  b: Vec2;
  as: Choice;
  ink: number[];
}
type Spot = Pick<Settled, 'a' | 'b'>;
const gap = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);
export const sameSpot = (p: Spot, q: Spot, slop: number): boolean => Math.min(Math.max(gap(p.a, q.a), gap(p.b, q.b)), Math.max(gap(p.a, q.b), gap(p.b, q.a))) <= slop;
const sameInk = (p: readonly number[], q: readonly number[]): boolean => p.length === q.length && p.every((v, i) => Math.abs(v - q[i]!) <= 2e-3 * Math.max(1, Math.abs(v)));
/** 정한 것을 모르는 자리에 입힌다. 자리를 옮겼거나 그 자리의 그림이 달라졌으면 입히지 않는다 */
export function settle(w: Walls, list: readonly Settled[]): Walls {
  const as = (q: Way): WayKind => list.find((s) => sameSpot(s, q, w.slop) && sameInk(s.ink, q.ink!))?.as ?? 'unsure';
  return { ...w, ways: w.ways.map((q) => (q.ink ? { ...q, kind: as(q), mark: undefined } : q)) };
}
/** 모르는 자리를 창호표의 부호가 말하는 것으로. 정한 것이 없으면 그대로 답한다 */
export function settleBy(w: Walls, by: (q: Way) => { mark: string; as: 'door' | 'window' } | null): Walls {
  let any = false;
  const ways = w.ways.map((q) => ((t) => (t ? ((any = true), { ...q, kind: t.as, mark: t.mark }) : q))(q.kind === 'unsure' ? by(q) : null));
  return any ? { ...w, ways } : w;
}
/** 모르거나 사용자가 정한 자리들 */
export const spotsIn = (w: Pick<Walls, 'ways'>): Way[] => w.ways.filter((q) => q.ink);
export const saidIn = (w: Pick<Walls, 'ways'>): Way[] => w.ways.filter((q) => q.ink && !q.mark && q.kind !== 'unsure');
/** 창호표의 부호로 정한 자리들 */
export const markedIn = (w: Pick<Walls, 'ways'>): Way[] => w.ways.filter((q) => q.mark);

export interface Quantity {
  /** 걸레받이 길이 */
  skirt: number;
  /** 벽면적. 높이가 모자라면 null이고 lack에 넣을 것이 있다 */
  wall: number | null;
  lack: ('tall' | 'door' | 'window')[];
}
export const waysIn = (w: Pick<Walls, 'ways'>, kind: WayKind): Way[] => w.ways.filter((q) => q.kind === kind);
export const widthOf = (list: readonly Way[]): number => list.reduce((s, q) => s + q.w, 0);

/** 찾은 것과 넣은 높이로 셈한 물량. tall = 이 방의 천장 높이, told = 창호표에서 읽은 그 자리의 높이 */
export function quantityOf(w: Walls, tall: number | null, f: Pick<Finish, 'door' | 'window'>, told: (q: Way) => number | undefined = () => undefined): Quantity {
  const [holes, panes, kept] = [widthOf([...waysIn(w, 'door'), ...waysIn(w, 'open')]), widthOf(waysIn(w, 'window')), widthOf([...waysIn(w, 'unsure'), ...waysIn(w, 'wall')])];
  // 둘레가 문짝과 유리를 따라 돌아간 길이 대신, 벽이 남는 자리는 곧은 폭을 센다
  const skirt = Math.max(0, w.rim - w.ways.reduce((s, q) => s + q.run, 0) + panes + kept);
  const lack = [...(tall === null ? ['tall' as const] : []), ...(f.door === null && widthOf([...waysIn(w, 'door'), ...waysIn(w, 'open')].filter((q) => told(q) === undefined)) ? ['door' as const] : []), ...(f.window === null && widthOf(waysIn(w, 'window').filter((q) => told(q) === undefined)) ? ['window' as const] : [])];
  if (tall === null || lack.length) return { skirt, wall: null, lack };
  /** 그 갈래에서 뺄 넓이. 높이가 하나면 폭의 합에 한 번 곱한다 */
  const cut = (list: readonly Way[], h: number | null): number => ((own) => widthOf(list.filter((q) => !own.includes(q))) * Math.min(h ?? 0, tall) + own.reduce((n, q) => n + q.w * Math.min(told(q)!, tall), 0))(list.filter((q) => told(q) !== undefined));
  return { skirt, wall: Math.max(0, (skirt + holes) * tall - cut([...waysIn(w, 'door'), ...waysIn(w, 'open')], f.door) - cut(waysIn(w, 'window'), f.window)), lack };
}
