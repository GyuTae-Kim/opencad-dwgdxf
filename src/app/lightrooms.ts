/**
 * 조도 계산이 볼 방들(ROOMLIGHT — 823차). 방을 읽는 셈은 이미 있는 것을 부른다
 *  - 차례: 도면에서 고른 둘레, 없으면 이 창에서 연 방 면적표의 방(roomcmd.ts), 그것도 없으면 벽에서 읽은 방(벽 물량과 같은 읽기 — wallqty.ts)
 *  - 방 안에 선 기둥과 벽은 넓이에서 빼고 빛을 막는다. 모두 mm이고, 원점을 가까운 데로 옮긴 자리다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { relate } from '../edit/basis/relate';
import { chainsOf } from '../edit/express/exoffset';
import { flattenPiece, pieceAt } from '../edit/geom/curve';
import { entityPath } from '../edit/geom/path';
import { type Shape, areaOf, leanOf, sizeOf } from '../edit/light/calc';
import type { Ink } from '../edit/plandim/axes';
import { toDrawing } from '../edit/plandim/walls';
import { widest } from '../edit/wallqty/faces';
import type { App } from './app';
import type { DocState } from './docstate';
import { uiFill } from './i18n-text';
import { nameIn, roomTexts } from './planrooms';
import { openedRooms } from './roomcmd';
import { WallQty } from './wallqty';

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
}
type Raw = { ring: Vec2[]; inner: Vec2[][]; name?: string };

/** 이룬 객체들을 닫힌 둘레들로. 끝이 1 mm 안에서 이어진 선과 호도 한 둘레다. 다른 둘레 안의 것은 기둥이나 벽이다 */
function picked(st: DocState, handles: readonly string[], k: number, bad: RoomsRead['bad']): Raw[] {
  const miss = (why: keyof RoomsRead['bad'], n = 1): void => void (n && (bad[why] = (bad[why] ?? 0) + n));
  const list = handles.flatMap((h) => ((e) => (e ? [e] : []))(st.doc.entityIndex.get(h)));
  miss('gone', handles.length - list.length);
  const paths = list.filter((e) => entityPath(e)?.pieces.length);
  miss('open', list.length - paths.length);
  const loose = paths.filter((e) => !entityPath(e)!.closed);
  const rings = [...paths.filter((e) => !loose.includes(e)), ...(loose.length ? chainsOf(loose, 1 / k).map((c) => c.entity) : [])].flatMap((e): Vec2[][] => {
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

/** to = 도면의 자리를 mm로. 모형의 그림이 없으면 null */
export function roomsFor(app: App, st: DocState, ink: Ink, picks: readonly (readonly string[])[], mm: number | null, to: (p: Vec2) => Vec2): RoomsRead | null {
  const k = mm ?? 1;
  const bad: RoomsRead['bad'] = {};
  const texts = roomTexts(ink.labels);
  const read = ((): { from: From; list: Raw[] } | null => {
    if (picks.length) return { from: 'pick', list: picked(st, [...new Set(picks.flat())], k, bad) };
    const l = openedRooms(app, st)?.list;
    if (l && l.space === MODEL_SPACE) return { from: 'list', list: l.rooms.flatMap((r) => (r.state === 'ok' && r.rings[0] ? [{ ring: [...r.rings[0]], inner: r.out ? r.rings.slice(1).map((x) => [...x]) : [], name: r.name }] : [])) };
    const q = new WallQty(app, st);
    // 벽 물량에서 고른 벽의 도면층과 정한 문 · 창을 따른다
    q.cfg = { ...q.cfg, cut: true, area: null, mm: mm ?? q.cfg.mm };
    if (!q.load()) return null;
    const { read: got } = q;
    return { from: 'wall', list: (got?.rooms ?? []).map((r) => ({ ring: r.rim.map((e) => toDrawing(got!.frame, e.a)), inner: r.inner.map((x) => x.map((p) => toDrawing(got!.frame, p))) })) };
  })();
  if (!read) return null;
  const rooms = read.list.flatMap((r) => {
    const ring = r.ring.map(to).filter((p, i, l) => ((q) => Math.hypot(p.x - q.x, p.y - q.y) > 0.01)(l[(i + 1) % l.length]!));
    const inner = r.inner.map((x) => x.map(to)).filter((x) => x.length > 2 && areaOf(x) > 100);
    if (ring.length < 3 || areaOf(ring) < 1e4) return [];
    const shape = { ring, inner };
    const deep = widest([ring, ...inner].map((x) => ({ xs: x.map((p) => p.x), ys: x.map((p) => p.y) })));
    return [{ name: r.name ?? nameIn(texts, r.ring).name, shape, at: { x: deep.x, y: deep.y }, ...sizeOf(shape), turn: leanOf(ring) }];
  });
  // 위에서 아래로, 왼쪽에서 오른쪽으로. 방 면적표의 방은 그 차례대로
  if (read.from !== 'list') rooms.sort((a, b) => (Math.abs(a.at.y - b.at.y) > 600 ? b.at.y - a.at.y : a.at.x - b.at.x));
  const same = (n: string): number => rooms.filter((r) => r.name === n).length;
  return { rooms: rooms.map((r, i) => ({ ...r, no: i + 1, label: !r.name ? uiFill('방 {0}', String(i + 1)) : same(r.name) > 1 ? `${r.name} (${i + 1})` : r.name })), from: read.from, bad };
}
