/**
 * 방 면적표의 마감 물량(787차): 걸레받이 길이와 벽면적의 셈. 화면과 앱을 모른다. 문과 창을 찾는 규칙은 edit/hatch/doorways.ts에 있다.
 * AutoCAD에 같은 기능이 없어 모두 정한 것이다.
 *
 *  - 걸레받이 = 둘레에서 문과 트인 데의 폭을 뺀 길이. 창 아래에는 벽이 있으므로 창은 빼지 않는다. 문짝과 문이 도는 호, 문간의 옆면은 벽이 아니라 들지 않는다
 *  - 벽면적 = (걸레받이 + 문과 트인 데의 폭) × 천장 높이 - 문의 폭 × 문 높이 - 창의 폭 × 창 높이. 트인 데는 문 높이까지 트인 것으로 본다
 *  - 높이는 도면이 말하지 않으므로 사용자가 넣는다. 드는 높이가 하나라도 없으면 벽면적을 적지 않는다. 문이 천장보다 높으면 천장까지만 뺀다
 *  - 문인지 창인지 가르지 못한 자리는 빼지 않고 곧은 벽으로 두고, 몇 곳이고 얼마나 넓은지 함께 답한다
 *  - 벽에서 나온 덧기둥은 둘레 그대로 든다. 방 안에 따로 선 도형은 도면층이나 블록의 이름이 벽이나 기둥일 때만 넣는다. 나머지는 가구일 수 있어 넣지 않고 수와 둘레를 답한다
 *  - 벽에 붙은 가구가 둘레에 들었으면 가구의 앞을 따라 잰다. 가구의 도면층을 벽에서 빼면 그 뒤의 벽을 잰다
 *
 * 높이와 길이는 모두 도면 단위다
 */
import { type Piece, pathLength, pieceAt, pieceNearest } from '../edit/geom/curve';
import type { CadDocument } from '../core/model';
import { type Mark, type Says, type Way, type WayKind, isWallName, saysOf, waysOf } from '../edit/hatch/doorways';
import { boxTree, climb } from '../edit/pdfsnap';
import type { Region } from './quickmeasure';
import { type EntityPiece, coverOf } from './snap-app';

/** 목록의 고르기: 마감 물량을 적는지와 넣은 높이들 */
export interface Finish {
  on: boolean;
  /** 천장 · 문 · 창의 높이. 넣지 않았으면 null */
  tall: number | null;
  door: number | null;
  window: number | null;
}
export const isNoFinish = (f: Finish): boolean => !f.on && f.tall === null && f.door === null && f.window === null;
export const noFinish = (): Finish => ({ on: false, tall: null, door: null, window: null });
/** 도면의 크기가 바뀐 판으로 옮긴 높이들 */
export const scaledFinish = (f: Finish, s: number): Finish => ({ on: f.on, tall: scaled(f.tall, s), door: scaled(f.door, s), window: scaled(f.window, s) });
export const scaled = (v: number | null, s: number): number | null => (v === null ? null : Number((v * s).toPrecision(9)));

/** 방 하나의 벽에서 찾은 것 */
export interface Walls {
  /** 벽으로 본 고리들의 둘레 */
  rim: number;
  ways: Way[];
  /** 기둥인지 가구인지 몰라 넣지 않은 안쪽 도형의 수와 둘레 */
  loose: { n: number; per: number };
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
  // 벽 끝을 막은 선도 벽의 마구리다
  const bars = (region.jambs ?? []).flatMap((q) => q.slice(1).map((b, i): Mark => ({ pc: { k: 'line', a: q[i]!, b }, says: null })));
  const marks: Mark[] = [...near.map((x): Mark => ({ pc: x.pc, says: namesOf(doc, x).reduce<Says>((s, name) => s ?? tell(name), null) })), ...bars];
  const cuts = region.openings ?? [];
  const [outer, ...isles] = region.loops;
  const per = (pieces: Piece[]): number => pathLength({ pieces, closed: true, z: 0 });
  const out: Walls = { rim: per(outer!), ways: waysOf(outer!, marks, cuts, cap), loose: { n: 0, per: 0 } };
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
      out.ways.push(...waysOf(loop, marks, cuts, cap, true));
    } else out.loose = { n: out.loose.n + 1, per: out.loose.per + l };
  }
  return out;
}

export interface Quantity {
  /** 걸레받이 길이 */
  skirt: number;
  /** 벽면적. 높이가 모자라면 null이고 lack에 넣을 것이 있다 */
  wall: number | null;
  lack: ('tall' | 'door' | 'window')[];
}
export const waysIn = (w: Pick<Walls, 'ways'>, kind: WayKind): Way[] => w.ways.filter((q) => q.kind === kind);
export const widthOf = (list: readonly Way[]): number => list.reduce((s, q) => s + q.w, 0);

/** 찾은 것과 넣은 높이로 셈한 물량. tall = 이 방의 천장 높이 */
export function quantityOf(w: Walls, tall: number | null, f: Pick<Finish, 'door' | 'window'>): Quantity {
  const [holes, panes, unsure] = [widthOf([...waysIn(w, 'door'), ...waysIn(w, 'open')]), widthOf(waysIn(w, 'window')), widthOf(waysIn(w, 'unsure'))];
  // 둘레가 문짝과 유리를 따라 돌아간 길이 대신, 벽이 남는 자리는 곧은 폭을 센다
  const skirt = Math.max(0, w.rim - w.ways.reduce((s, q) => s + q.run, 0) + panes + unsure);
  const lack = [...(tall === null ? ['tall' as const] : []), ...(holes && f.door === null ? ['door' as const] : []), ...(panes && f.window === null ? ['window' as const] : [])];
  if (tall === null || lack.length) return { skirt, wall: null, lack };
  const under = (h: number | null): number => Math.min(h ?? 0, tall);
  return { skirt, wall: Math.max(0, (skirt + holes) * tall - holes * under(f.door) - panes * under(f.window)), lack };
}
