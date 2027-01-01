/**
 * 조도 계산(ROOMLIGHT — 823차)과 덮는 범위(COVERAGE — 824차)가 볼 방들. 방을 읽는 셈은 이미 있는 것을 부른다
 *  - 차례: 도면에서 고른 둘레, 없으면 이 창에서 연 방 면적표의 방(roomcmd.ts), 그것도 없으면 벽에서 읽은 방(벽 물량과 같은 읽기 — wallqty.ts)
 *  - 방 안에 선 기둥과 벽은 넓이에서 빼고 빛을 막는다: 기둥의 도면층의 것, 벽의 도면층에 홀로 선 네모와 동그라미(edit/wallqty/read.ts의 standIn), 방 안에 따로 선 벽, 사람이 둘레와 함께 고른 것. 어느 차례로 받은 방이든 같다
 *  - 방 면적표가 뺀 안쪽 도형에는 가구와 등의 네모도 들어 있어, 위의 것이 아니면 기둥으로 보지 않는다. 그 밖의 도면층에 홀로 선 네모도 그렇다. 그런 것의 자리를 함께 답한다
 *  - 문과 트인 데(ways)는 벽 물량이 읽은 것이다. 고른 둘레나 면적표의 방이면 그 둘레까지 조금 늘인다. 너머의 방을 읽지 못한 것은 닿는 방이 하나다
 *  - 모두 mm이고, 원점을 가까운 데로 옮긴 자리다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { relate } from '../edit/basis/relate';
import { chainsOf } from '../edit/express/exoffset';
import { type Piece, flattenPiece, pieceAt, pieceSize } from '../edit/geom/curve';
import { entityPath } from '../edit/geom/path';
import { isWallName } from '../edit/hatch/doorways';
import { type Shape, areaOf, boxOf, inRing, inside, leanOf, offRing, sizeOf } from '../edit/light/calc';
import type { Ink } from '../edit/plandim/axes';
import { toDrawing } from '../edit/plandim/walls';
import { widest } from '../edit/wallqty/faces';
import { evenRound, hullOf, meetOf } from '../edit/wallqty/poly';
import { far, mid, sub, unit } from '../edit/runs/plane';
import type { Device } from './devices';
import { type HoleKind, type WallRead, standIn, stocky } from '../edit/wallqty/read';
import type { App } from './app';
import type { DocState } from './docstate';
import { uiFill } from './i18n-text';
import { nameIn, roomTexts } from './planrooms';
import { openedRooms } from './roomcmd';
import { symbolsKept } from './symbolcount';
import { WallQty, isPost, wallsKept } from './wallqty';

export interface RoomAt {
  no: number;
  name: string;
  /** 이름이 없으면 「방 3」 */
  label: string;
  shape: Shape;
  /** 깊은 안쪽의 한 점(mm) */
  at: Vec2;
  /** m²와 m */
  area: number;
  per: number;
  /** 방의 방향(라디안) */
  turn: number;
}
export type From = 'pick' | 'list' | 'wall';
export interface RoomsRead {
  rooms: RoomAt[];
  from: From;
  /** 고른 둘레 가운데 방이 되지 못한 것의 까닭마다의 수: open = 닫히지 않음, self = 저를 가로지름, over = 일부만 겹침, gone = 지워짐 */
  bad: Partial<Record<'open' | 'self' | 'over' | 'gone', number>>;
  /** 방 안의 것 가운데 벽의 도면층에 홀로 서 기둥으로 본 것과, 기둥으로 보지 않은 것의 둘레들(mm) */
  lone: Vec2[][];
  loose: Vec2[][];
  ways: Way[];
}
/** 벽의 개구부 하나 */
export interface Way {
  kind: HoleKind;
  /** 곁의 문의 문짝이 메운 자리: 문이거나 트인 데다(wallqty/read.ts) */
  lent: boolean;
  /** 벽을 가로지르는 네모. 너머를 읽지 못했으면 이 방 쪽의 두 끝뿐이다 */
  quad: Vec2[];
  at: Vec2;
  /** 닿는 방들의 차례 */
  rooms: number[];
  /** 방의 둘레에 놓인 줄: 방은 a에서 b로 가는 왼쪽에 있다(825차). 굽은 벽이면 여럿이다 */
  sides: { room: number; a: Vec2; b: Vec2 }[];
}
/** isles = 방 면적표가 뺀 안쪽 도형들: 기둥인지 모른다 */
type Raw = { ring: Vec2[]; inner: Vec2[][]; name?: string; isles?: Vec2[][] };

/** 조각들을 꺾은선으로(825차): 가운데가 1 mm, 반지름의 1/5000보다 들지 않게 꺾어 굽은 방의 넓이가 0.03 % 안이다. 벽에서 읽은 방과 같은 잘기(edit/plandim/rounds.ts의 finer). end = 끝점까지 */
export const bentTo = (pieces: readonly Piece[], k: number, end = false): Vec2[] => pieces.flatMap((q, i) => flattenPiece(q, Math.min(1 / k, 2e-4 * pieceSize(q))).slice(0, end && i === pieces.length - 1 ? undefined : -1).map(({ x, y }) => ({ x, y })));

/** 이룬 객체들을 닫힌 둘레들로. 끝이 1 mm 안에서 이어진 선과 호도 한 둘레다. 다른 둘레 안의 것은 기둥이나 벽이다 */
function picked(st: DocState, handles: readonly string[], k: number, bad: RoomsRead['bad']): Raw[] {
  const miss = (why: keyof RoomsRead['bad'], n = 1): void => void (n && (bad[why] = (bad[why] ?? 0) + n));
  const list = handles.flatMap((h) => ((e) => (e ? [e] : []))(st.doc.entityIndex.get(h)));
  miss('gone', handles.length - list.length);
  const paths = list.filter((e) => entityPath(e)?.pieces.length);
  miss('open', list.length - paths.length);
  const loose = paths.filter((e) => !entityPath(e)!.closed);
  const rings = [...paths.filter((e) => !loose.includes(e)), ...(loose.length ? chainsOf(loose, 1 / k).map((c) => c.entity) : [])].flatMap((e): Vec2[][] => {
    if (e.type === 'CIRCLE') return [evenRound({ x: e.center.x, y: e.center.y }, e.radius, Math.max(48, Math.ceil(Math.PI / Math.acos(1 - Math.min(0.5, 2 / (e.radius * k))))))];
    const p = entityPath(e)!;
    const [a, b] = [pieceAt(p.pieces[0]!, 0), pieceAt(p.pieces.at(-1)!, 1)];
    const ring = bentTo(p.pieces, k);
    if ((p.closed || Math.hypot(a.x - b.x, a.y - b.y) * k <= 1.001) && ring.length > 2) return [ring];
    miss('open');
    return [];
  });
  const { tops } = relate(rings.map((ring) => ({ ring, off: 0 })), 100 / k ** 2);
  return tops.flatMap((t) => (t.why ? (miss(t.why === 'self' ? 'self' : 'over'), []) : [{ ring: rings[t.i]!, inner: t.isles.map((i) => rings[i]!) }]));
}

/** 두른 네모의 가운데 */
export const middleOf = (p: readonly Vec2[]): Vec2 => ((b) => ({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 }))(boxOf(p));
const twin = (a: readonly Vec2[], b: readonly Vec2[]): boolean => ((p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 10 && Math.abs(areaOf(a) / areaOf(b) - 1) < 0.1)(middleOf(a), middleOf(b));
/** 겉이 x의 속이나 선 위에 온전히 드는지 */
const within = (p: readonly Vec2[], x: readonly Vec2[]): boolean => p.every((v) => inRing(x, v) || offRing(x, v) <= 1);
const ccw = (p: readonly Vec2[]): Vec2[] => (p.reduce((n, a, i) => ((b) => n + a.x * b.y - a.y * b.x)(p[(i + 1) % p.length]!), 0) < 0 ? [...p].reverse() : [...p]);

/** to = 도면의 자리를 mm로. lamp = 그 둘레가 등의 그림인지: 등은 기둥이 아니다. 모형의 그림이 없으면 null */
export function roomsFor(app: App, st: DocState, ink: Ink, picks: readonly (readonly string[])[], mm: number | null, to: (p: Vec2) => Vec2, lamp: (ring: readonly Vec2[]) => boolean): RoomsRead | null {
  const k = mm ?? 1;
  const bad: RoomsRead['bad'] = {};
  const texts = roomTexts(ink.labels);
  const l = openedRooms(app, st)?.list;
  const from: From = picks.length ? 'pick' : l && l.space === MODEL_SPACE ? 'list' : 'wall';
  const q = new WallQty(app, st);
  // 벽 물량에서 고른 벽의 도면층과 정한 문 · 창을 따른다
  q.cfg = { ...q.cfg, cut: true, area: null, mm: mm ?? q.cfg.mm };
  if (!q.load()) return null;
  const { read: got } = q;
  const plan: Raw[] = (got?.rooms ?? []).map((r) => ({ ring: r.rim.map((e) => toDrawing(got!.frame, e.a)), inner: r.inner.map((x) => x.map((p) => toDrawing(got!.frame, p))) }));
  const list: Raw[] = from === 'pick' ? picked(st, [...new Set(picks.flat())], k, bad) : from === 'list' ? l!.rooms.flatMap((r) => (r.state === 'ok' && r.rings[0] ? [{ ring: r.loops[0]?.length ? bentTo(r.loops[0], k) : [...r.rings[0]], inner: [], name: r.name, isles: r.rings.slice(1).map((x) => [...x]) }] : [])) : plan;
  // --- 방 안에 선 것 -------------------------------------------------------------------------
  // 이름이 벽도 아니고 고른 것도 아니면 짐작한 벽이다: 벽에서 읽은 방이 아니면 그것은 믿지 않는다
  const walls = new Set(q.layers.filter((x) => x.wall).map((x) => x.key));
  if (from !== 'wall' && !q.cfg.walls?.some((x) => walls.has(x)) && ![...walls].some(isWallName)) walls.clear();
  const stand = standIn(ink, (x) => walls.has(x), isPost);
  const real = (x: readonly Vec2[]): boolean => !lamp(x.map(to));
  const rounds = stand.rounds.map((x) => x.map(to));
  const trued = (p: Vec2[]): Vec2[] => rounds.find((x) => twin(x, p)) ?? p;
  const [lone, other] = [stand.lone.filter(real), stand.other.filter(real)];
  // 등의 모서리가 기둥의 면에 꼭 닿으면 개구부 옆의 짧은 벽으로 읽힌다: 막는 것은 같고, 말하는 것도 같게 한다(826차)
  const squat = [...lone, ...stand.walls.filter((p) => real(p) && ((a, b) => Math.min(a, b) >= 200 && stocky(Math.min(a, b), Math.max(a, b)))(far(p[0]!, p[1]!) * k, far(p[1]!, p[2]!) * k))];
  // 벽에서 읽은 방의 둘레에는 벽에 붙은 기둥이, 안쪽 고리에는 기둥의 도면층의 것이 이미 들어 있다. 큰 것부터: 그 속에 든 것은 다시 빼지 않는다
  const solids = [...(from === 'wall' ? [] : stand.posts), ...lone, ...stand.walls].filter(real).map(ccw).sort((a, b) => areaOf(b) - areaOf(a));
  /** 고른 둘레나 면적표의 방: 떨어져 선 벽 덩이 가운데 그 안에 온전히 든 것(꺾인 것과 방을 두른 것도) */
  const isles = from === 'wall' || !walls.size ? [] : (got?.isles ?? []).filter(real).map((x) => x.map(to));
  const [seen, loose]: [Vec2[][], Vec2[][]] = [[], []];
  const rooms = list.flatMap((r) => {
    const ring = r.ring.map(to).filter((p, i, a) => ((n) => Math.hypot(p.x - n.x, p.y - n.y) > 0.01)(a[(i + 1) % a.length]!));
    if (ring.length < 3 || areaOf(ring) < 1e4) return [];
    const inner = r.inner.filter(real).map((x) => trued(x.map(to))).filter((x) => x.length > 2 && areaOf(x) > 100);
    const [x0, y0, x1, y1] = boxOf(ring);
    for (const p of isles) if (!inner.some((x) => within(p, x)) && p.every((v) => inRing(ring, v) && offRing(ring, v) > 1)) (inner.push(trued(p)), squat.some((x) => twin(x.map(to), p)) && seen.push(p));
    for (const s of solids) {
      const p = trued(s.map(to));
      const b = boxOf(p);
      if (b[0] > x1 || b[2] < x0 || b[1] > y1 || b[3] < y0 || inner.some((x) => within(p, x))) continue;
      // 벽에 걸친 기둥은 방에 나온 데만
      const own = p.every((v) => inRing(ring, v)) ? p : meetOf(ring, p);
      if (own.length > 2 && areaOf(own) > 1e4) (inner.push(own), squat.some((x) => twin(x.map(to), p)) && seen.push(p));
    }
    for (const s of [...(r.isles ?? []), ...other]) ((p) => real(s) && areaOf(p) > 1e4 && inRing(ring, middleOf(p)) && !inner.some((x) => inRing(x, middleOf(p))) && !loose.some((x) => twin(x, p)) && loose.push(p))(s.map(to));
    const shape = { ring, inner };
    const deep = widest([ring, ...inner].map((x) => ({ xs: x.map((p) => p.x), ys: x.map((p) => p.y) })));
    return [{ name: r.name ?? nameIn(texts, r.ring).name, shape, at: { x: deep.x, y: deep.y }, ...sizeOf(shape), turn: leanOf(ring) }];
  });
  // 위에서 아래로, 왼쪽에서 오른쪽으로. 방 면적표의 방은 그 차례대로
  if (from !== 'list') rooms.sort((a, b) => (Math.abs(a.at.y - b.at.y) > 600 ? b.at.y - a.at.y : a.at.x - b.at.x));
  const same = (n: string): number => rooms.filter((r) => r.name === n).length;
  return { ways: got ? waysIn(got, rooms.map((r) => r.shape.ring), from === 'wall' ? [0] : [0, 30, 60, 120], to) : [], rooms: rooms.map((r, i) => ({ ...r, no: i + 1, label: !r.name ? uiFill('방 {0}', String(i + 1)) : same(r.name) > 1 ? `${r.name} (${i + 1})` : r.name })), from, bad, lone: seen, loose };
}
/** 방의 둘레에 놓인 개구부들. 한 개구부의 두 쪽은 같은 자리표를 나눠 갖는다. out = 둘레가 벽의 면과 조금 떨어져 있을 때 늘여 볼 거리들 */
function waysIn(got: WallRead, rings: readonly (readonly Vec2[])[], out: readonly number[], to: (p: Vec2) => Vec2): Way[] {
  const sides = new Map<NonNullable<WallRead['rooms'][number]['rim'][number]['hole']>, [Vec2, Vec2][]>();
  for (const r of got.rooms) for (const e of r.rim) if (e.hole) ((l) => (l ? void l.push([e.a, e.b]) : void sides.set(e.hole!, [[e.a, e.b]])))(sides.get(e.hole));
  const boxes = rings.map(boxOf);
  const homes = (p: Vec2): number[] => rings.flatMap((r, i) => ((b) => (p.x >= b[0] && p.x <= b[2] && p.y >= b[1] && p.y <= b[3] && inRing(r, p) ? [i] : []))(boxes[i]!));
  return [...sides].map(([hole, list]) => {
    const rooms = new Set<number>();
    const faces: Way['sides'] = [];
    // 방은 변의 왼쪽에 있다
    const pts = list.flatMap(([p, q]) => {
      const [a, b] = [to(toDrawing(got.frame, p)), to(toDrawing(got.frame, q))];
      const u = unit(sub(b, a));
      const at = (c: Vec2, d: number): Vec2 => ({ x: c.x - u.y * d, y: c.y + u.x * d });
      for (const d of out) {
        const near = homes(at(mid(a, b), d + 3));
        if (!near.length) continue;
        for (const i of near) (rooms.add(i), faces.push({ room: i, a: at(a, d), b: at(b, d) }));
        return [at(a, d), at(b, d)];
      }
      return [a, b];
    });
    const quad = hullOf(pts);
    return { kind: hole.kind, lent: !!hole.lent, quad: quad.length > 2 && areaOf(quad) > 1000 ? quad : pts.slice(0, 2), at: to(hole.at), rooms: [...rooms], sides: faces };
  });
}

/** 벽에 걸친 것은 방 안쪽으로 조금 당긴 자리에서 본다: 벽 속에서는 방이 보이지 않는다 */
export function pulled({ shape }: Pick<RoomAt, 'shape'>, at: Vec2): Vec2 {
  if (inside(shape, at) || !shape.ring.length) return at;
  const edges = [shape.ring, ...shape.inner].flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]!] as const));
  let best = { d: Infinity, p: at };
  for (const [a, b] of edges) {
    const [ux, uy] = [b.x - a.x, b.y - a.y];
    const l = ux * ux + uy * uy;
    const t = l ? Math.max(0, Math.min(1, ((at.x - a.x) * ux + (at.y - a.y) * uy) / l)) : 0;
    const q = { x: a.x + ux * t, y: a.y + uy * t };
    const d = far(q, at);
    if (d >= best.d) continue;
    const n = Math.sqrt(l) || 1;
    const p = [1, -1].map((s) => ({ x: q.x - (uy / n) * 20 * s, y: q.y + (ux / n) * 20 * s })).find((x) => inside(shape, x));
    if (p) best = { d, p };
  }
  return best.p;
}

/** 방과 기호를 읽을 때 따르는 다른 판의 값: 벽 물량에서 정한 벽과 문과 창, 기호 세기에서 두른 기호. 판을 열 때와 인쇄하기 전에 달라졌는지 본다(824차) */
export const readBy = (st: DocState): string => `${wallsKept(st)}\n${symbolsKept(st)}`;

/** 도면에 놓인 기호나 등 하나 */
export interface Put {
  d: Device;
  kind: { key: string };
  at: Vec2;
}
/** 놓인 것들을 방마다 나눈다. 같은 자리에 겹친 같은 것은 하나로 보고(twins), 벽 속에 걸친 것은 둘레가 가장 많이 든 방의 것이다 */
export function seatIn<T extends Put>(rooms: readonly RoomAt[], all: readonly T[]): { own: Map<RoomAt, T[]>; outside: T[]; twins: T[] } {
  const seen = new Map<string, T[]>();
  const [list, twins, outside]: [T[], T[], T[]] = [[], [], []];
  for (const l of all) {
    const [x, y] = [Math.round(l.at.x / 10), Math.round(l.at.y / 10)];
    const near = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => seen.get(`${l.kind.key} ${x + i} ${y + j}`) ?? []));
    if (near.some((q) => far(q.at, l.at) < 10)) {
      twins.push(l);
      continue;
    }
    ((key) => ((q) => (q ? void q.push(l) : void seen.set(key, [l])))(seen.get(key)))(`${l.kind.key} ${x} ${y}`);
    list.push(l);
  }
  const boxes = rooms.map((r) => ({ r, b: boxOf(r.shape.ring) }));
  const own = new Map<RoomAt, T[]>(rooms.map((r) => [r, []]));
  for (const l of list) {
    const reach = l.d.hull.reduce((m, p) => Math.max(m, far(p, l.at)), 0) + 1;
    const near = boxes.filter(({ b }) => l.at.x >= b[0] - reach && l.at.x <= b[2] + reach && l.at.y >= b[1] - reach && l.at.y <= b[3] + reach);
    const at = near.filter(({ r }) => inRing(r.shape.ring, l.at)).sort((a, b) => a.r.area - b.r.area)[0] ?? near.map((x) => ({ ...x, n: l.d.hull.filter((p) => inRing(x.r.shape.ring, p)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n)[0];
    if (at) own.get(at.r)!.push(l);
    else outside.push(l);
  }
  return { own, outside, twins };
}
