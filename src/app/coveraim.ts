/**
 * 카메라의 더할 자리와 보는 쪽(COVERAGE — 827차)의 차례: 덮는 범위의 답에서 방들과 먼저 볼 줄을 모아 edit/cover/aims.ts에 묻는다. 넣는 것은 covermore.ts의 putAdd
 *  - 본뜨는 것은 보는 쪽을 아는 카메라 하나다: 각 · 거리 · 높이는 그 종류에 넣은 값을 그대로 쓴다
 *  - 먼저 보는 것: 「보이는지 볼 선」으로 고른 선과, 고르면 방의 문과 트인 데. 이미 다 보이는 것은 뺀다
 *  - 벽에 붙이므로 벽에서의 거리 조건은 보지 않는다. 기호 사이의 가까운 거리는 지키고, 먼 거리와 넓이로 드는 개수는 지키지 못하면 말한다
 */
import type { Vec2 } from '../core/model';
import { type AimRoom, type Aimed, findAims } from '../edit/cover/aims';
import type { Gaze } from '../edit/cover/sight';
import { cellAt } from '../edit/cover/space';
import { far } from '../edit/runs/plane';
import { AWAY, type Covers, LARGE, type Result, type RoomCover, wide } from './cover';
import { type Adding, addKey, addKind, groupsOf, likeOf } from './covermore';
import { aim, degOf, eyeOf, lookOf, partOf, unseen, watch } from './coversee';
import { centreOf } from './devices';
import { type RoomAt, pulled } from './lightrooms';

type Row = readonly [Vec2, Vec2];
/** 더할 카메라를 찾는다. 셈할 수 없으면 null */
export function* planAims(set: Covers, got: Result, only = 0): Generator<number, Adding | null> {
  const { job, reach } = got;
  const { see } = job;
  const kind = addKind(set, job);
  const like = kind && likeOf(set, got, kind.key, (d) => lookOf(see, d) !== null);
  if (!reach || !kind || !like || got.lacks.length) return null;
  const { rooms } = set.read;
  const { space } = reach;
  const list = got.rooms.filter((r) => !r.off && r.cover && (!only || r.room.no === only));
  const c = centreOf(like.d);
  const large = wide(like.d.hull) > LARGE;
  const back = -lookOf(see, like.d)!;
  const spun = (q: Vec2, t: number): Vec2 => ({ x: q.x * Math.cos(t) - q.y * Math.sin(t), y: q.x * Math.sin(t) + q.y * Math.cos(t) });
  const body = like.d.hull.map((p) => spun({ x: p.x - c.x, y: p.y - c.y }, back));
  const eyes = got.signs.map((s) => s.gaze);
  const { p: _p, dir: _dir, ...eye } = eyeOf(see, kind.key, c, 0, job.kinds[kind.key] ?? job.r!);
  // --- 먼저 볼 줄들 ---------------------------------------------------------------------------
  const at = (i: number): RoomAt => rooms[i]!;
  const on = new Set(list.map((r) => rooms.indexOf(r.room)));
  const doors: Row[][] = job.add.doors ? set.read.ways.flatMap((w) => (w.kind === 'door' || w.kind === 'open' || w.lent ? [...on].map((i) => w.sides.flatMap((s): Row[] => (s.room === i ? [[s.a, s.b]] : []))) : [])).filter((l) => l.length) : [];
  const lines = set.asked().list.map((l) => l.segs);
  const first = [...doors.map((l) => ({ l, at: null, pts: unseen(eyes, l) })), ...lines.map((l) => ({ l, at: space, pts: unseen(eyes, l, space) }))].map((x) => ({ ...x, pts: x.pts.filter((q) => ((k) => k >= 0 && on.has(space.cells[k]!.room))(cellAt(space, q.p))) })).filter((x) => x.pts.length);
  const inRooms = (g: readonly RoomCover[], p: Vec2): boolean => ((k) => k >= 0 && g.some((r) => r.room === rooms[space.cells[k]!.room]))(cellAt(space, p));
  // --- 벌마다 ---------------------------------------------------------------------------------
  const mm = (v: number | null): number => (v ?? 0) * 1000;
  const size = (hull: readonly Vec2[], o: Vec2): number => (wide(hull) > LARGE ? 0 : hull.reduce((m, p) => Math.max(m, far(p, o)), 0));
  const ask = (r: RoomCover): AimRoom => ({
    room: rooms.indexOf(r.room), shape: r.room.shape, turn: r.room.turn, gaps: r.sight!.gaps,
    doors: set.read.ways.flatMap((w) => w.sides.flatMap((s) => (rooms[s.room] === r.room ? [[s.a, s.b] as const] : []))),
    signs: r.signs.map((s) => ({ p: centreOf(s.d), r: size(s.d.hull, centreOf(s.d)) })),
  });
  const done: { group: RoomCover[]; got: Aimed }[] = [];
  const count = (): number => done.reduce((n, d) => n + d.got.put.length, 0);
  const lost = (g: readonly RoomCover[]): number => g.reduce((n, r) => n + r.lost!, 0);
  const wants = (g: readonly RoomCover[]): boolean => lost(g) > 0 || first.some((x) => x.pts.some((q) => inRooms(g, q.p)));
  for (const group of groupsOf(list, false, set.ways(job).map((w) => w.rooms.map(at))).filter(wants).sort((a, b) => lost(b) - lost(a))) {
    const run = findAims({
      space, eye, body: large ? null : body, lens: see.from === 'base' ? spun({ x: like.d.at.x - c.x, y: like.d.at.y - c.y }, back) : { x: 0, y: 0 },
      look: (i, p) => ((q) => (far(q, p) <= AWAY ? q : null))(pulled(at(i), p)),
      gap: mm(job.gap[0]), most: job.add.most - count(), rooms: group.map(ask), eyes, first: first.flatMap((x) => x.pts.filter((q) => inRooms(group, q.p))),
    });
    for (let x = run.next(); ; x = run.next()) {
      if (x.done) {
        done.push({ group, got: x.value });
        break;
      }
      yield count() + x.value;
    }
  }
  // --- 답 -----------------------------------------------------------------------------------
  const out: Adding = { key: addKey(set, got, only), only, kind, put: [], first: null, least: 0, rooms: new Map(), left: 0, stuck: [], unknown: got.rooms.filter((r) => !r.off && !r.cover && (!only || r.room.no === only)).length, large };
  const added: Gaze[] = [];
  for (const { got: g } of done) {
    for (const { p, dir, room, gaze } of g.put) (added.push(gaze), out.put.push({ p, dir, room: at(room), hull: body.map((q) => ((v) => ({ x: p.x + v.x, y: p.y + v.y }))(spun(q, dir))) }));
    for (const { room, sight } of g.sights) out.rooms.set(at(room), { area: sight.area, met: sight.met, gaps: sight.gaps.map((x) => ({ ...x, over: null, path: [], root: -1 })) });
    for (const s of g.stuck) out.stuck.push({ at: s.at, room: at(s.room), why: s.why, what: 'gap' });
    out.least += g.least;
  }
  if (first.length) out.first = { n: first.length, all: first.filter((x) => partOf(watch([...eyes, ...added], x.l, x.at)) === 'all').length };
  // 지키지 못한 먼 거리와 넓이로 드는 개수
  for (const r of list) {
    const mine = out.put.filter((x) => x.room === r.room).map((x) => x.p);
    const all = [...r.signs.map((s) => s.at), ...mine];
    if (job.gap[1] !== null && all.length > 1) for (const p of mine) if (all.every((q) => q === p || far(p, q) > mm(job.gap[1]) * (1 + 1e-9))) out.stuck.push({ at: p, room: r.room, why: 'where', what: 'sign' });
    if (r.need !== null && all.length < r.need) out.stuck.push({ at: r.room.at, room: r.room, why: 'most', what: 'count' });
  }
  out.left = [...out.rooms.values()].reduce((n, x) => n + x.gaps.reduce((m, g) => m + g.area, 0), 0);
  return out;
}

/** 넣은 카메라의 보는 쪽이 정한 쪽과 다르면(동적 블록 · 돌려도 같은 그림 · 하나만 고쳐 둔 것을 본뜬 것) 그 기호의 쪽을 정한다 */
export function aimNew(set: Covers, made: readonly { tops: readonly string[]; dir: number | null }[]): void {
  for (const { tops, dir } of made) {
    const d = dir === null ? undefined : set.found.list.find((x) => x.tops.some((t) => tops.includes(t)));
    const { see } = set.job;
    const now = d && lookOf(see, d);
    if (!d || dir === null || (now !== null && Math.abs(Math.sin((now! - dir) / 2)) < 1e-3)) continue;
    set.put({ see: { ...see, turned: aim(see, d, degOf(dir)) } });
  }
}
