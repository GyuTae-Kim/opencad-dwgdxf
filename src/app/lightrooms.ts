/**
 * 조도 계산이 볼 방들(ROOMLIGHT — 823차). 방을 읽는 셈은 이미 있는 것을 부른다
 *  - 차례: 도면에서 고른 둘레, 없으면 이 창에서 연 방 면적표의 방(roomcmd.ts), 그것도 없으면 벽에서 읽은 방(벽 물량과 같은 읽기 — wallqty.ts)
 *  - 방 안에 선 기둥과 벽은 넓이에서 빼고 빛을 막는다: 기둥의 도면층의 것, 벽의 도면층에 홀로 선 네모와 동그라미(edit/wallqty/read.ts의 standIn), 방 안에 따로 선 벽, 사람이 둘레와 함께 고른 것. 어느 차례로 받은 방이든 같다
 *  - 방 면적표가 뺀 안쪽 도형에는 가구와 등의 네모도 들어 있어, 위의 것이 아니면 기둥으로 보지 않는다. 그 밖의 도면층에 홀로 선 네모도 그렇다. 그런 것의 자리를 함께 답한다
 *  - 모두 mm이고, 원점을 가까운 데로 옮긴 자리다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { relate } from '../edit/basis/relate';
import { chainsOf } from '../edit/express/exoffset';
import { flattenPiece, pieceAt } from '../edit/geom/curve';
import { entityPath } from '../edit/geom/path';
import { isWallName } from '../edit/hatch/doorways';
import { type Shape, areaOf, boxOf, inRing, leanOf, offRing, sizeOf } from '../edit/light/calc';
import type { Ink } from '../edit/plandim/axes';
import { toDrawing } from '../edit/plandim/walls';
import { widest } from '../edit/wallqty/faces';
import { evenRound, meetOf } from '../edit/wallqty/poly';
import { standIn } from '../edit/wallqty/read';
import type { App } from './app';
import type { DocState } from './docstate';
import { uiFill } from './i18n-text';
import { nameIn, roomTexts } from './planrooms';
import { openedRooms } from './roomcmd';
import { WallQty, isPost } from './wallqty';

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
}
/** isles = 방 면적표가 뺀 안쪽 도형들: 기둥인지 모른다 */
type Raw = { ring: Vec2[]; inner: Vec2[][]; name?: string; isles?: Vec2[][] };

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
    const ring = p.pieces.flatMap((q) => flattenPiece(q, 2 / k).slice(0, -1).map(({ x, y }) => ({ x, y })));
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
  const list: Raw[] = from === 'pick' ? picked(st, [...new Set(picks.flat())], k, bad) : from === 'list' ? l!.rooms.flatMap((r) => (r.state === 'ok' && r.rings[0] ? [{ ring: [...r.rings[0]], inner: [], name: r.name, isles: r.rings.slice(1).map((x) => [...x]) }] : [])) : plan;
  // --- 방 안에 선 것 -------------------------------------------------------------------------
  // 이름이 벽도 아니고 고른 것도 아니면 짐작한 벽이다: 벽에서 읽은 방이 아니면 그것은 믿지 않는다
  const walls = new Set(q.layers.filter((x) => x.wall).map((x) => x.key));
  if (from !== 'wall' && !q.cfg.walls?.some((x) => walls.has(x)) && ![...walls].some(isWallName)) walls.clear();
  const stand = standIn(ink, (x) => walls.has(x), isPost);
  const real = (x: readonly Vec2[]): boolean => !lamp(x.map(to));
  const rounds = stand.rounds.map((x) => x.map(to));
  const trued = (p: Vec2[]): Vec2[] => rounds.find((x) => twin(x, p)) ?? p;
  const [lone, other] = [stand.lone.filter(real), stand.other.filter(real)];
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
    for (const p of isles) if (!inner.some((x) => within(p, x)) && p.every((v) => inRing(ring, v) && offRing(ring, v) > 1)) inner.push(trued(p));
    for (const s of solids) {
      const p = trued(s.map(to));
      const b = boxOf(p);
      if (b[0] > x1 || b[2] < x0 || b[1] > y1 || b[3] < y0 || inner.some((x) => within(p, x))) continue;
      // 벽에 걸친 기둥은 방에 나온 데만
      const own = p.every((v) => inRing(ring, v)) ? p : meetOf(ring, p);
      if (own.length > 2 && areaOf(own) > 1e4) (inner.push(own), lone.some((x) => twin(x.map(to), p)) && seen.push(p));
    }
    for (const s of [...(r.isles ?? []), ...other]) ((p) => real(s) && areaOf(p) > 1e4 && inRing(ring, middleOf(p)) && !inner.some((x) => inRing(x, middleOf(p))) && !loose.some((x) => twin(x, p)) && loose.push(p))(s.map(to));
    const shape = { ring, inner };
    const deep = widest([ring, ...inner].map((x) => ({ xs: x.map((p) => p.x), ys: x.map((p) => p.y) })));
    return [{ name: r.name ?? nameIn(texts, r.ring).name, shape, at: { x: deep.x, y: deep.y }, ...sizeOf(shape), turn: leanOf(ring) }];
  });
  // 위에서 아래로, 왼쪽에서 오른쪽으로. 방 면적표의 방은 그 차례대로
  if (from !== 'list') rooms.sort((a, b) => (Math.abs(a.at.y - b.at.y) > 600 ? b.at.y - a.at.y : a.at.x - b.at.x));
  const same = (n: string): number => rooms.filter((r) => r.name === n).length;
  return { rooms: rooms.map((r, i) => ({ ...r, no: i + 1, label: !r.name ? uiFill('방 {0}', String(i + 1)) : same(r.name) > 1 ? `${r.name} (${i + 1})` : r.name })), from, bad, lone: seen, loose };
}
