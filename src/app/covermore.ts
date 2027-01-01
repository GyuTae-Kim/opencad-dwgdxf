/**
 * 빠진 데를 없앨 더할 자리(COVERAGE — 826차)의 차례: 덮는 범위의 답에서 이어진 방들을 묶어 edit/cover/more.ts에 묻고, 찾은 자리에 같은 기호를 넣는다
 *  - 지금의 기호는 옮기거나 지우지 않는다. 덮였는지 모르는 방과 보지 않는 방에는 더하지 않는다
 *  - 넣는 것은 이미 놓인 기호의 복사본이다(COPY와 같은 길): 도면층 · 배율 · 돌림 · 속성이 같다. 놓인 것이 모두 다른 블록 속에 들었으면 그 블록을 같은 배율과 돌림으로 새로 넣는다
 *  - 넣은 뒤에는 여느 기호라, 옮기거나 지우면 덮는 범위가 다시 재고, 기호 세기와 회로도 함께 센다
 *  - 넣는 기호의 번호(829차): 사람이 어느 속성인지 고르면, 넣는 차례대로 도면에 없는 다음 번호를 적는다(edit/blkcmds/attseq.ts). 고르지 않으면 본뜬 것의 번호 그대로다
 *  - 카메라의 더할 자리와 보는 쪽은 coveraim.ts가 찾는다(827차). 넣을 때 본뜬 기호를 그 쪽으로 돌린다
 */
import { type InsertEntity, MODEL_SPACE, type Vec2, entityDefaults, tableKey } from '../core/model';
import type { Cover } from '../edit/cover/calc';
import type { Job } from '../edit/cover/mark';
import { type More, type RoomAsk, type Stuck, findMore } from '../edit/cover/more';
import { wallsOf } from '../edit/cover/seats';
import { type TagChoice, nextOf, numIn, numberOps, runFrom, tagsIn, twinsIn, usedIn, valueOf } from '../edit/blkcmds/attseq';
import { copyEntity } from '../edit/geom/query';
import { far } from '../edit/runs/plane';
import type { App, CommandContext } from './app';
import { type Covers, type Kind, LARGE, type Result, type RoomCover, WALL, wide } from './cover';
import { lookOf } from './coversee';
import { type Device, centreOf } from './devices';
import type { RoomAt } from './lightrooms';
import { commitResults, rotateAbout } from './modify';

/** 비어서 찾지 못하는 것: 더할 기호 · 격자의 칸 */
export type AddLack = 'pick' | 'grid';
export interface Adding {
  /** 이 답을 낸 값들. 도면이나 값이 달라지면 옛것이다. only = 그 방만 물었다(0이면 모두) */
  key: string;
  only: number;
  kind: Kind;
  /** dir = 카메라면 보는 쪽(라디안) */
  put: { p: Vec2; room: RoomAt; hull: Vec2[]; dir: number | null }[];
  /** 카메라: 먼저 볼 문과 선의 수와, 더한 뒤 다 보이는 수 */
  first: { n: number; all: number } | null;
  /** 적어도 드는 수 */
  least: number;
  /** 더한 뒤 처음부터 다시 잰 방들 */
  rooms: Map<RoomAt, Cover>;
  /** 다시 재어도 남은 빠진 데(m²) */
  left: number;
  stuck: (Omit<Stuck, 'room'> & { room: RoomAt })[];
  /** 덮였는지 몰라 더하지 않은 방의 수 */
  unknown: number;
  /** 그림이 커서 벽에 걸리는지 보지 않았다 */
  large: boolean;
}

/** 더할 기호의 종류. 여럿인데 고르지 않았으면 null */
export function addKind(set: Covers, j: Job): Kind | null {
  const on = set.kinds.filter((k) => k.key in j.kinds);
  return on.find((k) => k.key === j.add.kind) ?? (on.length === 1 ? on[0]! : null);
}
export function addLacks(set: Covers, j: Job): AddLack[] {
  return [...(addKind(set, j) ? [] : ['pick' as const]), ...(j.add.where === 'grid' && j.add.grid.some((g) => g === null) ? ['grid' as const] : [])];
}
/** 본뜰 기호: 도면에 바로 놓인 것, 없으면 다른 블록 속의 것 */
export function likeOf(set: Covers, got: Result, kind: string, on: (d: Device) => boolean = () => true): { d: Device; top: boolean } | null {
  const { found } = set;
  const all = [...got.signs.filter((s) => s.d.kind === kind).map((s) => s.d), ...found.list.filter((d) => d.kind === kind), ...[...found.nest.values()].flat().filter((d) => d.kind === kind)].filter(on);
  const top = all.find((d) => !d.inside && found.list.includes(d) && !/[/@]/.test(d.key));
  return top ? { d: top, top: true } : all[0] ? { d: all[0], top: false } : null;
}
/** 그 종류의 기호들의 속성 가운데 번호일 수 있는 것들과, 고른 속성의 다음 번호와 지금 겹친 번호들(829차). 블록 밖에 그린 기호와 속성이 없는 블록이면 빈 것 */
export function serialOf(set: Covers, kind: string, tag: string): { tags: TagChoice[]; next: string | null; twins: { text: string; on: string[] }[] } {
  const { doc } = set.st;
  const own = [...new Set(set.found.list.filter((d) => d.kind === kind && !/[/@]/.test(d.key)).flatMap((d) => d.tops))].flatMap((h): InsertEntity[] => ((e) => (e?.type === 'INSERT' ? [e] : []))(doc.entityIndex.get(h)));
  const tags = tagsIn(own).filter((t) => t.n);
  const like = tags.find((t) => t.tag === tag)?.like[0];
  if (!like) return { tags, next: null, twins: [] };
  const used = usedIn(doc, tag);
  return { tags, next: nextOf(used, like), twins: twinsIn(used) };
}
/** 방금 넣은 기호들에 이어서 번호를 적는다. 넣은 것과 한 번에 되돌아간다. 적은 번호들 */
function numberNew(ctx: CommandContext, set: Covers, kind: string, tag: string, made: readonly string[]): string[] {
  const { doc, session } = set.st;
  const list = made.flatMap((h): InsertEntity[] => ((e) => (e?.type === 'INSERT' && valueOf(e, tag) !== null ? [e] : []))(doc.entityIndex.get(h)));
  const like = serialOf(set, kind, tag).tags.find((t) => t.tag === tag)?.like[0];
  const used = usedIn(doc, tag, new Set(made));
  const first = like && numIn(like) ? nextOf(used, like) : null;
  const run = first && runFrom(used, first, list.length);
  if (!run || !list.length) return [];
  session.commit({ label: 'COVERAGE', ops: numberOps(list.map((e, i) => ({ e, to: run[i]! })), tag, (h) => session.ownerOf(h)), group: ctx.group });
  return run;
}
/** 그 답이 지금의 것인지 볼 열쇠 */
export const addKey = (set: Covers, got: Result, only: number): string => JSON.stringify([set.st.gen, set.by, { ...got.job, add: { ...got.job.add, tag: '' } }, set.cfg.off, set.cfg.mm, only]);

/** 더할 자리를 찾는다. only = 그 방만(0이면 모두). 하나씩 고를 때마다 지금까지의 수를 낸다. 셈할 수 없으면 null */
export function* planAdd(set: Covers, got: Result, only = 0): Generator<number, Adding | null> {
  const { job, reach } = got;
  const kind = addKind(set, job);
  const like = kind && likeOf(set, got, kind.key);
  if (!reach || !kind || !like || addLacks(set, job).length || job.how === 'see') return null;
  const { rooms } = set.read;
  const list = got.rooms.filter((r) => !r.off && r.cover && (!only || r.room.no === only));
  const c = centreOf(like.d);
  const large = wide(like.d.hull) > LARGE;
  const hull = like.d.hull.map((p) => ({ x: p.x - c.x, y: p.y - c.y }));
  const out: Adding = { key: addKey(set, got, only), only, kind, put: [], first: null, least: 0, rooms: new Map(), left: 0, stuck: [], unknown: got.rooms.filter((r) => !r.off && !r.cover && (!only || r.room.no === only)).length, large };
  const ways = set.ways(job);
  const size = (d: Device): number => (wide(d.hull) > LARGE ? 0 : d.hull.reduce((m, p) => Math.max(m, far(p, centreOf(d))), 0));
  const ask = (r: RoomCover): RoomAsk => ({
    room: rooms.indexOf(r.room), shape: r.room.shape, turn: r.room.turn, gaps: r.cover!.gaps,
    doors: set.read.ways.flatMap((w) => w.sides.flatMap((s) => (rooms[s.room] === r.room ? [[s.a, s.b] as const] : []))),
    signs: r.signs.map((s) => ({ p: s.at, r: size(s.d) })),
    walls: wallsOf(r.room.shape.ring).filter(([a, b]) => far(a, b) >= WALL),
  });
  const mm = (v: number | null): number | null => (v === null ? null : v * 1000);
  const solve = function* (group: readonly RoomCover[], most: number, quotas: { rooms: number[]; n: number }[]): Generator<number, More> {
    return yield* findMore({
      space: reach.space, how: job.how as 'line' | 'over' | 'walk', r: (job.kinds[kind.key] ?? job.r!) * 1000, most, rooms: group.map(ask), sources: reach.sources, quotas,
      wallFar: mm(job.wall[1]), gapFar: mm(job.gap[1]),
      seat: { where: job.add.where, body: large ? null : hull, grid: [mm(job.add.grid[0]) ?? 0, mm(job.add.grid[1]) ?? 0], centred: job.add.centred, wall: mm(job.wall[0]) ?? 0, gap: mm(job.gap[0]) ?? 0 },
    });
  };
  const done: { group: RoomCover[]; got: More }[] = [];
  const count = (): number => done.reduce((n, d) => n + d.got.put.length, 0);
  const wants = (r: RoomCover): boolean => r.cover!.gaps.length > 0 || (r.need !== null && r.signs.length < r.need) || r.faults.some((f) => f.why === 'gapFar' || f.why === 'wallFar');
  // 넓게 빠진 데부터: 수를 다 쓰면 뒤의 것은 남는다
  const lost = (g: readonly RoomCover[]): number => g.reduce((n, r) => n + r.lost!, 0);
  for (const group of groupsOf(list, job.how === 'over', ways.map((w) => w.rooms.map((i) => rooms[i]!))).filter((g) => g.some(wants)).sort((a, b) => lost(b) - lost(a))) {
    const quotas = group.flatMap((r) => (r.need !== null && r.need > r.signs.length ? [{ rooms: [rooms.indexOf(r.room)], n: r.need - r.signs.length }] : []));
    const run = solve(group, job.add.most - count(), quotas);
    for (let x = run.next(); ; x = run.next()) {
      if (x.done) {
        done.push({ group, got: x.value });
        break;
      }
      yield count() + x.value;
    }
  }
  // 모든 방을 합쳐 드는 수(걸어가는 거리 · 벽을 넘기는 반경)에 모자라면 가장 넓은 벌에 더한다
  const owed = (got.need ?? 0) - got.placed - count();
  if (!only && got.need !== null && owed > 0 && list.length) {
    const groups = groupsOf(list, job.how === 'over', ways.map((w) => w.rooms.map((i) => rooms[i]!)));
    const area = (g: readonly RoomCover[]): number => g.reduce((n, r) => n + r.room.area, 0);
    const group = groups.reduce((m, g) => (area(g) > area(m) ? g : m));
    const had = done.findIndex((d) => d.group[0] === group[0]);
    const was = had < 0 ? 0 : done.splice(had, 1)[0]!.got.put.length;
    const run = solve(group, job.add.most - count(), [{ rooms: group.map((r) => rooms.indexOf(r.room)), n: was + owed }]);
    for (let x = run.next(); ; x = run.next()) {
      if (x.done) {
        done.push({ group, got: x.value });
        break;
      }
      yield count() + x.value;
    }
  }
  const at = (i: number): RoomAt => rooms[i]!;
  for (const { got: g } of done) {
    for (const { p, room } of g.put) out.put.push({ p, room: at(room), hull: hull.map((q) => ({ x: q.x + p.x, y: q.y + p.y })), dir: null });
    for (const { room, cover } of g.covers) out.rooms.set(at(room), cover);
    for (const s of g.stuck) out.stuck.push({ ...s, room: at(s.room) });
    out.least += g.least;
  }
  out.left = [...out.rooms.values()].reduce((n, x) => n + x.gaps.reduce((m, g) => m + g.area, 0), 0);
  return out;
}
/** 서로 이어져 함께 보아야 하는 방들의 벌 */
export function groupsOf(list: readonly RoomCover[], all: boolean, links: readonly (readonly RoomAt[])[]): RoomCover[][] {
  if (all) return list.length ? [[...list]] : [];
  const lead = new Map<RoomAt, RoomAt>();
  const top = (r: RoomAt): RoomAt => ((up) => (up && up !== r ? top(up) : r))(lead.get(r));
  for (const l of links) for (const r of l.slice(1)) ((a, b) => a !== b && lead.set(a, b))(top(r), top(l[0]!));
  const by = new Map<RoomAt, RoomCover[]>();
  for (const r of list) ((k) => ((g) => (g ? void g.push(r) : void by.set(k, [r])))(by.get(k)))(top(r.room));
  return [...by.values()];
}

/** 찾은 자리에 기호를 넣는다. 명령 취소 한 번으로 되돌아간다. 넣은 것마다 이룬 객체의 핸들과 보는 쪽과, 이어서 매긴 번호 */
export function putAdd(app: App, ctx: CommandContext, set: Covers, got: Result, plan: Adding): { tops: string[]; dir: number | null; no?: string }[] {
  const { see } = got.job;
  const aimed = plan.put.some((x) => x.dir !== null);
  const like = likeOf(set, got, plan.kind.key, (d) => !aimed || lookOf(see, d) !== null);
  if (!like || !plan.put.length) return [];
  const from = aimed ? lookOf(see, like.d)! : 0;
  const spin = (dir: number | null): number => (dir === null ? 0 : dir - from);
  const { doc, session } = set.st;
  const c = centreOf(like.d);
  const by = (p: Vec2): Vec2 => ({ x: (p.x - c.x) / set.k, y: (p.y - c.y) / set.k });
  if (like.top) {
    const own = like.d.tops.flatMap((h) => doc.entityIndex.get(h) ?? []);
    const before = doc.blocks.get(MODEL_SPACE)!.entities.length;
    commitResults(app, ctx, plan.put.flatMap(({ p, dir }) => ((d, [m0, m1, m2, m3, e, f]) => own.map((x) => copyEntity(x, [m0, m1, m2, m3, e + d.x, f + d.y], doc)))(by(p), rotateAbout(set.back(c), spin(dir)))), 'COVERAGE', { quiet: true });
    const made = doc.blocks.get(MODEL_SPACE)!.entities.slice(before).map((e) => e.handle);
    const nos = got.job.add.tag ? numberNew(ctx, set, plan.kind.key, got.job.add.tag, made) : [];
    return made.length ? plan.put.map(({ dir }, i) => ({ tops: made.slice(i * own.length, (i + 1) * own.length), dir, ...(nos[i] ? { no: nos[i] } : {}) })) : [];
  }
  const { d } = like;
  const def = d.kind.startsWith('b:') ? doc.blocks.get(tableKey(d.kind.slice(2))) : undefined;
  if (!def) return [];
  const [u, v] = d.axes ?? [{ x: 1, y: 0 }, { x: 0, y: 1 }];
  const space = doc.blocks.get(MODEL_SPACE)!;
  const scale = { x: Math.hypot(u.x, u.y), y: Math.hypot(v.x, v.y) * (u.x * v.y - u.y * v.x < 0 ? -1 : 1), z: 1 };
  const ops = plan.put.map(({ p, dir }) => {
    const t = spin(dir);
    const o = { x: d.at.x - c.x, y: d.at.y - c.y };
    const at = set.back({ x: p.x + o.x * Math.cos(t) - o.y * Math.sin(t), y: p.y + o.x * Math.sin(t) + o.y * Math.cos(t) });
    return { kind: 'add' as const, block: MODEL_SPACE, entity: { ...entityDefaults(), handle: session.newHandle(), owner: space.recordHandle, layer: d.layer, type: 'INSERT', block: def.name, insert: { ...at, z: 0 }, scale: { ...scale }, rotation: Math.atan2(u.y, u.x) + t, extrusion: { x: 0, y: 0, z: 1 }, attribs: [], columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0 } as InsertEntity };
  });
  session.commit({ label: 'COVERAGE', ops, group: ctx.group });
  return ops.map((o, i) => ({ tops: [o.entity.handle], dir: plan.put[i]!.dir }));
}
