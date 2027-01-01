/**
 * 카메라의 더할 자리와 보는 쪽(COVERAGE — 827차). 화면을 모른다. 길이는 mm, 각은 라디안. AutoCAD에 같은 명령이 없어 모두 정한 것이고, 보는 각 · 거리 · 높이는 지금 기호의 값을 그대로 받는다
 *  - 놓는 데는 벽과 기둥의 면과, 두 벽이 만나는 구석이다. 그림이 면에 닿게 붙이고 문과 창과 트인 데의 앞은 비운다. 보는 쪽은 벽에 직각인 쪽(구석이면 두 벽의 가운데)에서 15°마다이고, 벽 너머로는 돌리지 않는다
 *  - 먼저 볼 줄(문 · 고른 선)이 있으면 그것을 가장 길게 보는 자리부터 고르고, 그다음에 빠진 데를 가장 넓게 덮는 자리를 고른다. 덮을 자리가 가장 적은 점부터 고른 것과 견주어 적은 쪽을 쓰고, 둘을 하나로, 셋을 둘로 바꿔도 다 보이면 줄인다
 *  - 바로 밑의 못 보는 데와 기둥의 그늘은 눈마다의 셈(sight.ts)에 들어 있다. 점에서만 보고 끝내지 않고, 고른 뒤마다 방을 처음부터 다시 재어 남은 데의 점을 더해 이어 간다. 빠진 데가 하나도 없을 때만 모두 덮은 것이다
 *  - 살핀 자리에서 보이지 않는 점은, 거기서 거꾸로 보이는 벽의 면을 훑어 본 뒤에야 못 덮는다고 한다
 * 일의 양: 벽의 자리(묶음마다 200곳쯤) × 보는 쪽(열셋까지)마다 보이는 데 한 번, 고를 때마다 그 수 × 점의 수
 */
import type { Vec2 } from '../../core/model';
import { inRing, inside } from '../light/calc';
import { cross, dot, far, sub, toSeg, unit } from '../runs/plane';
import { at } from './calc';
import { latticeIn } from './more';
import { type Hall, Seats, facing, reachOfBody, wallsOf } from './seats';
import { type Eye, type Gaze, type Patch, type Sight, gaze, sees, sightOf } from './sight';
import { type Space, cellAt, lookFrom } from './space';

const DEG = Math.PI / 180;
/** 보는 쪽을 살피는 걸음 */
const TURN = 15 * DEG;
/** 살필 벽의 자리와, 덮을 점의 수의 어림 */
const [SEATS, WANTS] = [200, 600];
/** 하나를 더해도 이보다 적게 줄면(mm²) 더하지 않고 남긴다 */
const TINY = 1e4;

export interface AimRoom extends Hall {
  /** 지금 보이지 않는 데 */
  gaps: readonly Patch[];
}
export interface AimAsk {
  space: Space;
  eye: Omit<Eye, 'p' | 'dir'>;
  /** 보는 쪽이 0일 때, 가운데에서 잰 그림의 둘레. 모르거나 1 m보다 크면 null */
  body: readonly Vec2[] | null;
  /** 보는 쪽이 0일 때, 가운데에서 잰 카메라의 자리 */
  lens: Vec2;
  /** 그 자리의 카메라가 실제로 보는 자리(벽에 걸친 것은 방 안쪽의 벽 앞). 볼 수 없으면 null */
  look: (room: number, p: Vec2) => Vec2 | null;
  /** 기호 사이의 가장 가까운 거리. 없으면 0 */
  gap: number;
  most: number;
  rooms: readonly AimRoom[];
  /** 지금의 눈들 */
  eyes: readonly (Gaze | null)[];
  /** 먼저 볼 줄들에서 고른 점과 그 점이 맡는 길이 */
  first: readonly { p: Vec2; w: number }[];
}
/** where = 벽과 구석의 어디에서도 보이지 않음, gapNear = 기호 사이의 거리 때문에 놓지 못함, most = 정한 수를 다 씀, tiny = 하나를 더해도 0.01 m²가 줄지 않아 두었음 */
export type AimWhy = 'where' | 'gapNear' | 'most' | 'tiny';
export interface Aimed {
  put: { p: Vec2; dir: number; room: number; gaze: Gaze }[];
  least: number;
  /** 처음부터 다시 잰 것 */
  sights: { room: number; sight: Sight }[];
  stuck: { at: Vec2; room: number; why: AimWhy }[];
}
interface Want {
  p: Vec2;
  room: number;
  cell: number;
  /** 맡은 넓이(mm²)나 길이(mm) */
  w: number;
  first: boolean;
}

/** 살피는 자리와 쪽 하나 */
class Pose {
  private readonly on: boolean[] = [];
  private readonly cells: ReadonlySet<number>;
  private whole: Gaze | null = null;
  constructor(
    readonly p: Vec2,
    readonly dir: number,
    readonly room: number,
    /** 어림한 것. 고른 것만 온전히 본다 */
    private readonly rough: Gaze,
    private readonly space: Space,
    private readonly wants: readonly Want[],
  ) {
    this.cells = new Set(rough.wedges.map((w) => w.cell));
  }
  sees(j: number): boolean {
    return (this.on[j] ??= ((q) => this.cells.has(q.cell) && sees(this.rough, q.p))(this.wants[j]!));
  }
  get gaze(): Gaze {
    return (this.whole ??= gaze(this.space, this.rough.eye) ?? this.rough);
  }
}
/** 벽의 면 하나. u = 벽의 방향, n = 방 쪽 */
interface Wall {
  a: Vec2;
  u: Vec2;
  n: Vec2;
  long: number;
  room: AimRoom;
  /** 문과 창과 트인 데가 놓인 구간들 */
  shut: [number, number][];
}

/** 이어진 방들 한 벌에서 더할 카메라. 하나를 정할 때마다 그 수를 내어 부르는 쪽이 화면을 쉬게 한다 */
export function* findAims(a: AimAsk): Generator<number, Aimed> {
  const s = new Solver(a);
  yield 0;
  yield* s.survey();
  let set = yield* s.grow([], false);
  const other = yield* s.grow([], true);
  if (s.better(other, set)) set = other;
  for (let k = 0; k < 12; k++) {
    set = yield* s.shrink(set);
    if (!s.learn(set)) break;
    set = yield* s.grow(set, false);
  }
  return s.answer(set);
}

class Solver {
  private readonly wants: Want[] = [];
  private readonly poses: Pose[] = [];
  /** 기호 사이의 거리 때문에 놓지 못하는 것 */
  private readonly barred: Pose[] = [];
  private readonly stuck = new Map<number, AimWhy>();
  private readonly seats = new Map<string, Seats>();
  private readonly walls: Wall[];
  private readonly size: number;
  private readonly fine: number;
  private sights: { of: readonly Pose[]; got: Sight[] } | null = null;

  constructor(private readonly a: AimAsk) {
    this.size = reachOfBody(a.body);
    this.walls = a.rooms.flatMap((room) => [room.shape.ring, ...room.shape.inner].flatMap((r) => wallsOf(r).flatMap(([p, q]): Wall[] => {
      const n = facing(p, q, (x) => inside(room.shape, x));
      const [u, long] = [unit(sub(q, p)), far(p, q)];
      if (!n || long < 1) return [];
      const shut = room.doors.flatMap(([x, y]): [number, number][] => (Math.abs(cross(u, sub(x, p))) > 60 || Math.abs(cross(u, sub(y, p))) > 60 ? [] : [[dot(sub(x, p), u), dot(sub(y, p), u)].sort((s, t) => s - t) as [number, number]])).filter(([s, t]) => t > 1 && s < long - 1);
      return [{ a: p, u, n, long, room, shut }];
    })));
    const lost = a.rooms.reduce((n, r) => n + r.gaps.reduce((m, g) => m + g.area * 1e6, 0), 0);
    this.fine = Math.max(50, Math.sqrt(lost / WANTS));
    for (const { p, w } of a.first) ((cell) => cell >= 0 && this.wants.push({ p, w, cell, room: a.space.cells[cell]!.room, first: true }))(cellAt(a.space, p));
    for (const r of a.rooms) for (const g of r.gaps) this.ask(r.room, g);
  }

  /** 빠진 데 하나에서 덮을 점들: 가장 깊은 점, 꺾인 귀의 바로 안, 안의 고른 점. 그 넓이를 나눠 맡는다. 더한 수 */
  private ask(room: number, g: Patch): number {
    const { space } = this.a;
    const inGap = (p: Vec2): boolean => g.loops.reduce((n, l) => (inRing(l, p) ? !n : n), false);
    const fine = Math.min(this.fine, Math.max(20, Math.sqrt(g.area * 1e6) / 3));
    const edge = g.loops.flatMap((l) => {
      let run = 0;
      return l.flatMap((p, i) => {
        const [o, q] = [l[(i + l.length - 1) % l.length]!, l[(i + 1) % l.length]!];
        const [u, v] = [unit(sub(p, o)), unit(sub(q, p))];
        run += far(o, p);
        if (Math.abs(cross(u, v)) < 0.2 && dot(u, v) > 0 && run < fine) return [];
        run = 0;
        const t = Math.atan2(v.y, v.x);
        const x = [1, 2, 3, 0, 4, 5, 6, 7].map((k) => at(p, t + (k * Math.PI) / 4, 1.5)).find(inGap);
        return x ? [x] : [];
      });
    });
    const all = [{ p: g.at, k: 1 }, ...latticeIn(g.loops, fine).map((p) => ({ p, k: 1 })), ...edge.map((p) => ({ p, k: 0.1 }))];
    const sum = all.reduce((n, x) => n + x.k, 0);
    let n = 0;
    for (const { p, k } of all) {
      const cell = cellAt(space, p);
      if (cell < 0 || space.cells[cell]!.room !== room || this.wants.some((q) => !q.first && q.room === room && Math.abs(q.p.x - p.x) < 1 && Math.abs(q.p.y - p.y) < 1)) continue;
      this.wants.push({ p, room, cell, w: (g.area * 1e6 * k) / sum, first: false });
      n++;
    }
    return n;
  }

  // --- 자리와 쪽 ---------------------------------------------------------------------------

  /** 벽이나 구석에 붙인 카메라 하나. 걸리거나 볼 수 없으면 null */
  private pose(room: AimRoom, base: Vec2, ns: readonly Vec2[], dir: number): Pose | null {
    const { a } = this;
    const [c, s] = [Math.cos(dir), Math.sin(dir)];
    const turn = (q: Vec2): Vec2 => ({ x: q.x * c - q.y * s, y: q.x * s + q.y * c });
    const body = a.body?.map(turn) ?? null;
    const lean = (n: Vec2): number => Math.max(1, (body ?? []).reduce((m, q) => Math.max(m, -dot(q, n)), 0));
    const [n, m] = ns as [Vec2, Vec2?];
    const off = m ? ((x, y, k) => ({ x: (x * m.y - y * n.y) / k, y: (n.x * y - m.x * x) / k }))(lean(n), lean(m), cross(n, m)) : { x: n.x * lean(n), y: n.y * lean(n) };
    const p = { x: base.x + off.x, y: base.y + off.y };
    const key = `${room.room} ${Math.round(dir * 1e6)}`;
    const seats = this.seats.get(key) ?? new Seats(room, { where: 'any', body, grid: [0, 0], centred: false, wall: 0, gap: a.gap, step: 1000 });
    this.seats.set(key, seats);
    const bar = seats.bar(p);
    if (bar === false) return null;
    const lens = turn(a.lens);
    const eye = a.look(room.room, { x: p.x + lens.x, y: p.y + lens.y });
    const g = eye && gaze(a.space, { ...a.eye, p: eye, dir }, true);
    if (!g) return null;
    const made = new Pose(p, dir, room.room, g, a.space, this.wants);
    if (bar === null) return made;
    this.barred.push(made);
    return null;
  }
  /** 벽의 그 자리에 붙인 그림이 문이나 창의 앞에 걸리는지 */
  private blocked = (w: Wall, s: number, half: number): boolean => w.shut.some(([x, y]) => s + half > x && s - half < y);
  /** 가운데 쪽에서 양쪽으로 half까지의 쪽들 */
  private turns(mid: number, half: number): number[] {
    const { fov } = this.a.eye;
    if (fov >= 2 * Math.PI - 1e-6) return [mid];
    const step = Math.min(TURN, Math.max(5 * DEG, fov / 2));
    const n = Math.floor(half / step + 1e-6);
    return Array.from({ length: 2 * n + 1 }, (_, i) => mid + (i - n) * step);
  }
  /** 구석과 벽의 자리마다 */
  *survey(): Generator<number, void> {
    const { walls, size } = this;
    const step = Math.max(500, walls.reduce((n, w) => n + w.long, 0) / SEATS);
    let n = 0;
    const take = (p: Pose | null): void => void (p && this.poses.push(p));
    for (const w of walls) {
      const facingTo = Math.atan2(w.n.y, w.n.x);
      const half = Math.min(Math.max(size, 1), w.long / 2);
      const many = Math.max(1, Math.ceil((w.long - 2 * half) / step));
      for (let i = 0; i <= many; i++) {
        const s = half + ((w.long - 2 * half) * i) / many;
        if (this.blocked(w, s, half)) continue;
        for (const d of this.turns(facingTo, Math.PI / 2)) take(this.pose(w.room, { x: w.a.x + w.u.x * s, y: w.a.y + w.u.y * s }, [w.n], d));
        if (++n % 8 === 0) yield 0;
      }
      // 이 벽의 끝에서 시작하는 벽과 이루는, 방 쪽이 오목한 구석
      const end = { x: w.a.x + w.u.x * w.long, y: w.a.y + w.u.y * w.long };
      const next = walls.find((x) => x !== w && x.room === w.room && far(x.a, end) < 1);
      const back = { x: -w.u.x, y: -w.u.y };
      if (!next || dot(back, next.n) < 0.08 || this.blocked(w, w.long - half, half) || this.blocked(next, half, half)) continue;
      const wide = Math.acos(Math.max(-1, Math.min(1, dot(back, next.u))));
      const mid = unit({ x: back.x + next.u.x, y: back.y + next.u.y });
      for (const d of this.turns(Math.atan2(mid.y, mid.x), wide / 2)) take(this.pose(w.room, end, [w.n, next.n], d));
    }
  }
  /** 살핀 자리에서 보이지 않는 점: 거기서 보이는 벽의 면을 훑어, 그쪽으로 향한 카메라가 보는지 본다 */
  private hunt(j: number, set: readonly Pose[]): Pose | null {
    const { a } = this;
    const q = this.wants[j]!;
    const from = lookFrom(a.space, q.p);
    let best: { p: Pose; w: number } | null = null;
    const left = this.missing(set);
    for (const w of from?.view.wedges ?? []) {
      const ends = [w.a, w.b].map((t) => ((d, e, v) => at(from!.p, t, cross(sub(e.a, from!.p), v) / (cross(d, v) || 1e-12)))({ x: Math.cos(t), y: Math.sin(t) }, w.far, sub(w.far.b, w.far.a))) as [Vec2, Vec2];
      const [x, y] = ends;
      const wall = this.walls.find((l) => [x, y].every((p) => toSeg(p, l.a, { x: l.a.x + l.u.x * l.long, y: l.a.y + l.u.y * l.long }).d < 3));
      if (!wall || toSeg(q.p, x, y).d > a.eye.r) continue;
      const n = Math.min(40, Math.max(3, Math.ceil(far(x, y) / 200)));
      for (let i = 0; i <= n; i++) {
        const t = (i + 0.02 * (i ? (i === n ? -1 : 0) : 1)) / n;
        const p = { x: x.x + (y.x - x.x) * t, y: x.y + (y.y - x.y) * t };
        const d = far(p, q.p);
        if (d > a.eye.r || d < (a.eye.near ?? 0) || this.blocked(wall, dot(sub(p, wall.a), wall.u), Math.min(this.size, wall.long / 2))) continue;
        const to = Math.atan2(q.p.y - p.y, q.p.x - p.x);
        for (const dir of [to, to + 0.4 * Math.min(a.eye.fov, Math.PI), to - 0.4 * Math.min(a.eye.fov, Math.PI)]) {
          const round = Math.round(dir / DEG) * DEG;
          if (dot({ x: Math.cos(round), y: Math.sin(round) }, wall.n) < -1e-6) continue;
          const got = this.pose(wall.room, p, [wall.n], round);
          if (!got?.sees(j) || !this.apart(got, set)) continue;
          const sum = left.reduce((m, k) => m + (got.sees(k) ? this.wants[k]!.w : 0), 0);
          if (!best || sum > best.w) best = { p: got, w: sum };
        }
      }
    }
    return best?.p ?? null;
  }

  // --- 고르기 -----------------------------------------------------------------------------

  private apart(p: Pose, set: readonly Pose[], but: readonly Pose[] = []): boolean {
    const least = Math.max(this.a.gap * (1 - 1e-9), 2 * this.size, 1);
    return set.every((s) => but.includes(s) || s.room !== p.room || far(s.p, p.p) >= least);
  }
  private missing(set: readonly Pose[]): number[] {
    return this.wants.flatMap((_, j) => (this.stuck.has(j) || set.some((s) => s.sees(j)) ? [] : [j]));
  }
  better(p: readonly Pose[], q: readonly Pose[]): boolean {
    const lack = (set: readonly Pose[]): number => this.missing(set).reduce((n, j) => n + this.wants[j]!.w * (this.wants[j]!.first ? 1e6 : 1), 0);
    const [a, b] = [lack(p), lack(q)];
    return Math.abs(a - b) > TINY ? a < b : p.length < q.length || (p.length === q.length && a < b);
  }
  /** 하나씩 더한다. 먼저 볼 줄이 남았으면 그것을 가장 길게 보는 것부터. hard = 덮을 자리가 가장 적은 점부터 */
  *grow(from: readonly Pose[], hard: boolean): Generator<number, Pose[]> {
    const set = [...from];
    for (;;) {
      yield set.length;
      const left = this.missing(set);
      if (!left.length || set.length >= this.a.most) return set;
      const lead = left.filter((j) => this.wants[j]!.first);
      const must = lead.length ? lead : left;
      const open = this.poses.filter((p) => this.apart(p, set));
      let only = -1;
      if (hard) {
        let few = Infinity;
        for (const j of must) ((n) => n < few && ([few, only] = [n, j]))(open.reduce((n, p) => n + Number(p.sees(j)), 0));
      }
      let best: { p: Pose; w: number; all: number } | null = null;
      for (const p of open) {
        if (only >= 0 && !p.sees(only)) continue;
        const w = must.reduce((n, j) => n + (p.sees(j) ? this.wants[j]!.w : 0), 0);
        if (!w || (best && w < best.w * (1 - 1e-9))) continue;
        const all = left.reduce((n, j) => n + (p.sees(j) ? this.wants[j]!.w : 0), 0);
        if (!best || w > best.w * (1 + 1e-9) || all > best.all) best = { p, w, all };
      }
      if (!best) {
        const j = only >= 0 ? only : must[0]!;
        const got = this.hunt(j, set);
        if (!got) {
          this.stuck.set(j, this.barred.some((p) => p.sees(j)) || this.poses.some((p) => p.sees(j)) ? 'gapNear' : 'where');
          continue;
        }
        this.poses.push(got);
        continue;
      }
      // 조금밖에 줄지 않으면 그 점들은 남긴다
      if (!lead.length && best.all < TINY) {
        for (const j of left) if (best.p.sees(j)) this.stuck.set(j, 'tiny');
        continue;
      }
      set.push(best.p);
    }
  }
  /** 점들을 모두 보는 하나나 둘. but = 대신 빠질 것들 */
  private cover(own: readonly number[], n: number, set: readonly Pose[], but: readonly Pose[]): Pose[] | null {
    if (!own.length) return [];
    // 볼 수 있는 자리가 가장 적은 점부터: 그것을 보는 자리만 대어 본다
    const on = (j: number): Pose[] => this.poses.filter((p) => p.sees(j) && this.apart(p, set, but));
    const first = own.reduce<{ l: Pose[] } | null>((m, j, i) => (i % Math.ceil(own.length / 30) || (m && m.l.length < 2) ? m : ((l) => (!m || l.length < m.l.length ? { l } : m))(on(j))), null)!.l;
    for (const a of first) {
      const rest = own.filter((j) => !a.sees(j));
      if (!rest.length) return [a];
      if (n < 2) continue;
      const b = this.poses.find((p) => p.sees(rest[0]!) && rest.every((j) => p.sees(j)) && this.apart(p, set, but) && this.apart(p, [a]));
      if (b) return [a, b];
    }
    return null;
  }
  /** 없어도 되는 것을 빼고, 둘을 하나로나 셋을 둘로 바꿔도 다 보이면 바꾼다 */
  *shrink(from: readonly Pose[]): Generator<number, Pose[]> {
    let set = [...from];
    for (let again = true; again; ) {
      again = false;
      const now = new Set(this.missing(set));
      const by = this.wants.map((_, j) => (this.stuck.has(j) || now.has(j) ? [] : set.filter((s) => s.sees(j))));
      const idle = set.findIndex((s) => by.every((l) => l.length !== 1 || l[0] !== s));
      if (idle >= 0) {
        set.splice(idle, 1);
        again = true;
        continue;
      }
      const sets = (n: number, from = 0): Pose[][] => (n ? set.flatMap((s, i) => (i < from ? [] : sets(n - 1, i + 1).map((l) => [s, ...l]))) : [[]]);
      for (const old of [...sets(2), ...(set.length <= 12 ? sets(3) : [])]) {
        const own = by.flatMap((l, j) => (l.length && l.every((s) => old.includes(s)) ? [j] : []));
        const less = this.cover(own, old.length - 1, set, old);
        if (!less) continue;
        set = [...set.filter((s) => !old.includes(s)), ...less];
        again = true;
        break;
      }
      yield set.length;
    }
    return set;
  }
  private measure(set: readonly Pose[]): Sight[] {
    if (this.sights?.of !== set) this.sights = { of: set, got: this.a.rooms.map((r) => sightOf(this.a.space, r.room, [...this.a.eyes, ...set.map((s) => s.gaze)])) };
    return this.sights.got;
  }
  /** 방을 처음부터 다시 재어 남은 데의 점을 더한다. 더한 수 */
  learn(set: readonly Pose[]): number {
    const got = this.measure(set);
    const shut = (g: Patch): boolean => [...this.stuck.keys()].some((j) => ((p) => g.loops.reduce((n, l) => (inRing(l, p) ? !n : n), false))(this.wants[j]!.p));
    return this.a.rooms.reduce((n, r, i) => n + got[i]!.gaps.reduce((m, g) => m + (shut(g) && g.area * 1e6 < TINY ? 0 : this.ask(r.room, g)), 0), 0);
  }

  // --- 답 ---------------------------------------------------------------------------------

  answer(set: readonly Pose[]): Aimed {
    const got = this.measure(set);
    const rest: AimWhy = set.length >= this.a.most ? 'most' : 'tiny';
    const stuck = this.a.rooms.flatMap((r, i) => got[i]!.gaps.flatMap((g): Aimed['stuck'] => {
      const inGap = (p: Vec2): boolean => g.loops.reduce((n, l) => (inRing(l, p) ? !n : n), false);
      const why = new Map<AimWhy, Vec2>();
      this.wants.forEach((q, j) => q.room === r.room && !why.has(this.stuck.get(j) ?? rest) && inGap(q.p) && why.set(this.stuck.get(j) ?? rest, q.p));
      return why.size ? [...why].map(([k, p]) => ({ at: p, room: r.room, why: k })) : [{ at: g.at, room: r.room, why: rest }];
    }));
    return { put: set.map(({ p, dir, room, gaze: g }) => ({ p, dir, room, gaze: g })), least: this.least(), sights: this.a.rooms.map((r, i) => ({ room: r.room, sight: got[i]! })), stuck };
  }
  /** 적어도 드는 수: 보이지 않는 데(어디에서도 보이지 않는 것이 든 데는 뺀다)의 넓이 ÷ 하나가 볼 수 있는 가장 넓은 넓이 */
  private least(): number {
    const { r, near, tilt, fov } = this.a.eye;
    const turn = Math.min(fov, 2 * Math.PI) / 2;
    const wide = tilt ? turnArea(gaze(this.a.space, { ...this.a.eye, p: this.a.rooms[0]!.shape.ring[0]!, dir: 0 }), r) : turn * (r * r - (near ?? 0) ** 2);
    const dead = [...this.stuck.keys()].map((j) => this.wants[j]!);
    const area = this.a.rooms.reduce((n, x) => n + x.gaps.reduce((m, g) => m + (dead.some((q) => q.room === x.room && g.loops.reduce((on, l) => (inRing(l, q.p) ? !on : on), false)) ? 0 : g.area * 1e6), 0), 0);
    const some = this.wants.some((_, j) => !this.stuck.has(j));
    return Math.max(Number(some), Math.ceil((area / wide) * (1 - 1e-3)));
  }
}
/** 화면의 변과 가장 먼 거리가 정한 둘레의 넓이. 볼 자리를 찾지 못했으면 동그라미의 것 */
const turnArea = (g: Gaze | null, r: number): number => (g ? Math.abs(g.ring.reduce((n, { p }, i) => n + cross(p, g.ring[(i + 1) % g.ring.length]!.p), 0) / 2) * 1.001 : Math.PI * r * r);
