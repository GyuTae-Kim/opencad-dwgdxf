/**
 * 빠진 데를 없앨 더할 자리(COVERAGE — 826차). 화면을 모른다. 길이는 mm. AutoCAD에 같은 명령이 없어 모두 정한 것이고, 덮는 거리와 거리 조건은 앱이 정하지 않는다
 *  - 지금의 기호는 그대로 둔다. 빠진 데에서 고른 점들을 가장 넓게 덮는 자리와, 덮을 자리가 가장 적은 점부터 덮는 자리로 하나씩 골라 적은 쪽을 쓰고, 하나를 빼고 나머지를 옮겨 그래도 다 덮으면 줄인다
 *  - 점에서만 보고 끝내지 않는다: 고른 뒤마다 calc.ts의 셈(점을 찍지 않는 것)으로 처음부터 다시 재어, 남은 빠진 데의 점을 더해 이어 간다. 빠진 데가 하나도 없을 때만 모두 덮은 것이다
 *  - 적어도 드는 수: 걸어서(벽을 넘기는 반경이면 곧게) 덮는 거리의 두 배보다 먼 점들은 하나로 함께 덮을 수 없다. 그런 점들의 수와, 빠진 넓이 ÷ 동그라미의 넓이와, 넓이로 모자라는 개수 가운데 큰 것. 가장 적은 수라고는 하지 않는다
 *  - 어느 자리에서도 덮지 못하는 점은 왜인지 말한다: 그림이 들 데가 없음 · 놓을 데로 고른 곳에서 닿지 않음 · 벽이나 기호와의 가까운 거리 · 정한 수
 * 일의 양: (살필 자리의 수 + 옮겨 본 수) × 점의 수, 다시 잴 때마다 calc.ts의 것
 */
import type { Vec2 } from '../../core/model';
import { inRing } from '../light/calc';
import { cross, far, mid, sub, toSeg, unit } from '../runs/plane';
import { type Cover, type Gap, SLACK, coverOf, offLines, reach, shows } from './calc';
import { type Edge, type Hall, IN, type Seat, type SeatOpt, Seats, crossings, footOn } from './seats';
import { type Node, type Source, type Space, type View, type Wedge, cellAt, sourcesOf } from './space';

export interface RoomAsk extends Hall {
  /** 지금의 빠진 데 */
  gaps: readonly Gap[];
  /** 「벽에서 첫 기호까지」를 볼 벽들. 기호가 하나라도 놓인 방에서만 본다 */
  walls: readonly (readonly [Vec2, Vec2])[];
}
export interface Ask {
  space: Space;
  how: 'line' | 'over' | 'walk';
  /** 덮는 거리 */
  r: number;
  /** 더할 수 있는 가장 많은 수 */
  most: number;
  /** 서로 이어진 방들 */
  rooms: readonly RoomAsk[];
  /** 지금의 기호에서 닿는 자리들 */
  sources: readonly Source[];
  seat: Omit<SeatOpt, 'step'>;
  /** 벽에서 첫 기호까지와 옆 기호까지의 가장 먼 거리. 없으면 null */
  wallFar: number | null;
  gapFar: number | null;
  /** 넓이로 모자라는 개수: 그 방들에 더해야 하는 수 */
  quotas: readonly { rooms: readonly number[]; n: number }[];
}
/** fit = 그림이 들 데가 없음, where = 놓을 데로 고른 곳에서 닿지 않음, most = 정한 수를 다 씀, tiny = 어차피 남는 데의 가장자리라, 하나를 더해도 조금밖에 줄지 않아 두었음 */
export type Why = 'fit' | 'where' | 'wallNear' | 'gapNear' | 'most' | 'tiny';
export interface Stuck {
  at: Vec2;
  room: number;
  why: Why;
  /** 빠진 데 · 기호가 먼 벽 · 홀로 먼 기호 · 넓이로 드는 개수 */
  what: 'gap' | 'wall' | 'sign' | 'count';
}
export interface More {
  put: { p: Vec2; room: number }[];
  least: number;
  /** 처음부터 다시 잰 것 */
  covers: { room: number; cover: Cover }[];
  stuck: Stuck[];
}
/** 덮을 것 하나. d = 그 자리에서 덮는 거리와 견줄 거리. 빠진 데의 점이 아니면(먼 벽 · 먼 기호) 저마다 재어 덮는 거리에 맞춘 수 */
interface Want {
  p: Vec2;
  cell: number;
  room: number;
  w: number;
  what: Stuck['what'];
  /** 꼭 덮어야 하는 것은 아니고, 고르게 놓는 데만 쓴다 */
  soft: boolean;
  d: ((p: Vec2, room: number) => number) | null;
  /** d가 있으면 그 거리를 재는 점이나 줄의 두 끝 */
  ends: readonly Vec2[];
}
/** 점에서 잴 때 이만큼은 넘어도 덮은 것이다(mm): 다시 잴 때의 1 mm보다 적다 */
const LOOSE = 0.5;
/** 살필 점과 자리의 수의 어림 */
const [WANTS, SEATS] = [1000, 1200];

/** 살피고 있는 자리 하나: 덮을 것까지의 거리를 물을 때 재고 기억한다 */
class Spot {
  private readonly d: number[] = [];
  private gauge: ((q: Want) => number) | null = null;
  constructor(
    readonly p: Vec2,
    readonly room: number,
    private readonly wants: readonly Want[],
    private readonly make: (p: Vec2, room: number) => (q: Want) => number,
  ) {}
  /** j째 덮을 것까지 */
  to(j: number): number {
    return (this.d[j] ??= (this.gauge ??= this.make(this.p, this.room))(this.wants[j]!));
  }
}

/** 이어진 방들 한 벌에서 더할 자리. 하나를 정할 때마다 그 수를 내어 부르는 쪽이 화면을 쉬게 한다 */
export function* findMore(a: Ask): Generator<number, More> {
  const s = new Solver(a);
  yield 0;
  let set = yield* s.grow([], false);
  const other = yield* s.grow([], true);
  if (s.better(other, set)) set = other;
  yield set.length;
  set = yield* s.settle(set);
  set = yield* s.redo(set);
  set = yield* s.squeeze(set);
  set = yield* s.fill(set);
  set = yield* s.revive(set);
  set = yield* s.polish(set);
  return yield* s.answer(set);
}

class Solver {
  private readonly wants: Want[] = [];
  private readonly seats: Spot[] = [];
  private readonly halls = new Map<number, Seats>();
  private readonly raw: Seat[] = [];
  private readonly views = new Map<Node, View>();
  private readonly stuck = new Set<number>();
  private readonly walled = new Set<number>();
  private readonly mated = new Set<number>();
  private readonly evened = new Set<number>();
  /** 볼록하고 안이 빈 칸들 */
  private readonly clear: ReadonlySet<number>;
  private readonly step: number;
  private readonly R: number;

  constructor(private readonly a: Ask) {
    this.R = a.r + LOOSE;
    this.clear = new Set(a.space.cells.flatMap((c, i) => ((after) => (c.edges.every((e) => ((n) => !!n && cross(sub(e.b, e.a), sub(n.b, n.a)) >= 0)(after.get(e.vb))) ? [i] : []))(new Map(c.edges.map((e) => [e.va, e])))));
    const size = a.rooms.reduce((n, r) => n + Math.abs(areaOfRing(r.shape.ring)), 0);
    this.step = Math.max(100, a.r / 6, Math.sqrt(size / SEATS));
    for (const r of a.rooms) this.halls.set(r.room, new Seats(r, { ...a.seat, step: this.step }));
    const lost = a.rooms.reduce((n, r) => n + r.gaps.reduce((m, g) => m + g.area * 1e6, 0), 0);
    const fine = Math.max(50, a.r / 7, Math.sqrt(lost / WANTS));
    for (const r of a.rooms) {
      for (const g of r.gaps) this.ask(r.room, g, fine);
      if (r.signs.length) this.askWalls(r.room, fine);
      if (r.signs.length > 1) this.askMates(r.room, fine);
    }
    // 넓이로만 모자라는 방은 온 방의 점들로 자리를 고른다
    for (const r of a.rooms) if (a.quotas.some((q) => q.rooms.includes(r.room) && q.n > 0)) this.spread(r);
    for (const h of this.halls.values()) for (const x of h.list()) this.raw.push(x);
    for (const x of this.raw) if (x.bar === null && this.wants.some((q) => q.soft || q.d || far(q.p, x.p) <= this.R)) this.seats.push(this.spot(x.p, x.room));
  }

  /** 온 방의 고른 점들: 꼭 덮을 것은 아니고, 기호끼리와 벽까지의 사이를 고르게 하는 데 쓴다 */
  private spread(r: RoomAsk): void {
    if (this.evened.has(r.room)) return;
    this.evened.add(r.room);
    const size = Math.abs(areaOfRing(r.shape.ring));
    for (const p of latticeIn([r.shape.ring, ...r.shape.inner], Math.max(100, this.step / 2, Math.sqrt(size / 400)))) this.want({ p, cell: cellAt(this.a.space, p), room: r.room, w: 0, what: 'gap', soft: true, d: null, ends: [] });
  }

  // --- 재기 -------------------------------------------------------------------------------

  /** 그 자리에서 덮을 것까지의 거리. 보이지 않거나 걸어서 닿지 않으면 무한. 곧게 재어도 덮는 거리보다 멀면 그 거리 그대로다: 덮지 못하는 것은 같다 */
  private gauge = (p: Vec2, room: number): ((q: Want) => number) => {
    const { a, R } = this;
    let to: ((q: Want) => number) | null = null;
    // 볼록하고 안이 빈 칸에서는 모두 곧게 보인다: 굽은 벽의 방은 변이 많아 보이는 데를 내는 값이 크다
    const own = a.how === 'over' ? -1 : ((c) => (this.clear.has(c) ? c : -1))(cellAt(a.space, p));
    return (q) => {
      if (q.d) return q.d(p, room);
      const d = far(p, q.p);
      return a.how === 'over' || d > R || (own >= 0 && q.cell === own) ? d : (to ??= rangeFrom(a.space, p, a.how === 'walk', this.views, 1.6 * a.r))(q);
    };
  };
  private spot = (p: Vec2, room: number): Spot => new Spot(p, room, this.wants, this.gauge);
  /** 다른 한계로 잰 거리를 덮는 거리에 맞춘다: 그 한계까지가 꼭 덮는 거리까지다 */
  private scaled = (d: number, most: number): number => (d / most) * this.R * (1 - 5e-10);
  /** 그 방의 벽마다 첫 기호까지의 거리를 지키게 한다. 이미 놓인 것이 지키는 벽은 뺀다. 더한 수 */
  private askWalls(room: number, fine: number): number {
    const { a } = this;
    if (a.wallFar === null || this.walled.has(room)) return 0;
    this.walled.add(room);
    const r = a.rooms.find((x) => x.room === room)!;
    const list = r.walls.filter(([p, q]) => r.signs.every((s) => toSeg(s.p, p, q).d > a.wallFar! * (1 + 1e-9)));
    for (const [p, q] of list) this.want({ p: mid(p, q), cell: -1, room, w: fine * fine, what: 'wall', soft: false, d: (x, at) => (at === room ? this.scaled(toSeg(x, p, q).d, a.wallFar!) : Infinity), ends: [p, q] });
    return list.length;
  }
  /** 이미 놓인 기호마다 옆 기호까지의 거리를 지키게 한다: 홀로 있던 기호도 곁에 하나를 더하면 보아야 한다. 더한 수 */
  private askMates(room: number, fine: number): number {
    const { a } = this;
    if (a.gapFar === null || this.mated.has(room)) return 0;
    this.mated.add(room);
    const { signs } = a.rooms.find((x) => x.room === room)!;
    const list = signs.filter((s) => signs.every((o) => o === s || far(o.p, s.p) > a.gapFar! * (1 + 1e-9)));
    for (const { p } of list) this.want({ p, cell: -1, room, w: fine * fine, what: 'sign', soft: false, d: (x, at) => (at === room ? this.scaled(far(x, p), a.gapFar!) : Infinity), ends: [p] });
    return list.length;
  }
  private want(q: Want): boolean {
    if (!q.d && !q.soft && this.wants.some((x) => !x.d && !x.soft && x.room === q.room && far(x.p, q.p) < 5)) return false;
    this.wants.push(q);
    return true;
  }
  /** 빠진 데 하나에서 덮을 점들: 가장 먼 점, 둘레의 꺾인 데와 그 사이, 안의 고른 점. 더한 수 */
  private ask(room: number, g: Gap, fine: number): number {
    const { space } = this.a;
    const inGap = (p: Vec2): boolean => g.loops.reduce((n, l) => (inRing(l, p) ? !n : n), false);
    let n = 0;
    const put = (p: Vec2, w: number): void => {
      const cell = cellAt(space, p);
      if (cell >= 0 && space.cells[cell]!.room === room && this.want({ p, cell, room, w, what: 'gap', soft: false, d: null, ends: [] })) n++;
    };
    put(g.at, fine * fine);
    for (const l of g.loops) {
      let run = 0;
      l.forEach((p, i) => {
        const [o, q] = [l[(i + l.length - 1) % l.length]!, l[(i + 1) % l.length]!];
        const [u, v] = [sub(p, o), sub(q, p)];
        const [lu, lv] = [Math.hypot(u.x, u.y), Math.hypot(v.x, v.y)];
        run += lu;
        const bent = lu > 0 && lv > 0 && (Math.abs(cross(u, v)) > 0.2 * lu * lv || u.x * v.x + u.y * v.y < 0);
        if (bent || run >= fine) {
          run = 0;
          // 둘레의 점은 빠진 데의 안으로 조금 들인다
          const t = Math.atan2(v.y, v.x);
          const at = [1, 2, 3, 0, 4, 5, 6, 7].map((k) => ({ x: p.x + 1.5 * Math.cos(t + (k * Math.PI) / 4), y: p.y + 1.5 * Math.sin(t + (k * Math.PI) / 4) })).find(inGap);
          if (at) put(at, (fine * fine) / 50);
        }
        // 긴 변의 가운데들
        for (let k = 1; k * fine < lv; k++) ((x) => ((t) => [1, -1].some((d) => ((y) => inGap(y) && (put(y, (fine * fine) / 50), true))({ x: x.x - 1.5 * d * Math.sin(t), y: x.y + 1.5 * d * Math.cos(t) })))(Math.atan2(v.y, v.x)))({ x: p.x + (v.x * k * fine) / lv, y: p.y + (v.y * k * fine) / lv });
      });
    }
    for (const p of latticeIn(g.loops, fine)) put(p, fine * fine);
    return n;
  }
  /** 덮이지 않은, 덮을 수 있는 것들 */
  private missing(set: readonly Spot[]): number[] {
    return this.wants.flatMap((q, j) => (q.soft || this.stuck.has(j) || set.some((s) => s.to(j) <= this.R) ? [] : [j]));
  }
  /** 이 자리가 다른 더한 것들과 가까운 거리를 지키는지 */
  private apart(p: Vec2, room: number, set: readonly Spot[], but = -1): boolean {
    const least = Math.max(this.a.seat.gap * (1 - 1e-9), 2 * this.halls.get(room)!.size, 1);
    return set.every((s, i) => i === but || s.room !== room || far(s.p, p) >= least);
  }
  /** 그 방의 다른 기호(놓인 것과 더한 것)까지의 가장 가까운 거리. 없으면 null */
  private beside(p: Vec2, room: number, set: readonly Spot[], but = -1): number | null {
    const all = [...this.a.rooms.find((r) => r.room === room)!.signs.map((s) => s.p), ...set.flatMap((s, i) => (i !== but && s.room === room ? [s.p] : []))];
    return all.length ? all.reduce((m, q) => Math.min(m, far(q, p)), Infinity) : null;
  }
  /** 「옆 기호까지 가장 먼 거리」를 지키는지 */
  private linked(p: Vec2, room: number, set: readonly Spot[], but = -1): boolean {
    const { gapFar } = this.a;
    return gapFar === null || ((d) => d === null || d <= gapFar * (1 + 1e-9))(this.beside(p, room, set, but));
  }
  /** 더한 것들이 어긴 거리 조건의 수와, 기호가 놓인 방에서 기호가 먼 벽과 홀로 먼 놓인 기호의 수: 다른 방으로 옮기면 그 방의 것도 지켜야 한다 */
  private faults(set: readonly Spot[]): number {
    const { wallFar, gapFar } = this.a;
    const far2 = wallFar === null && gapFar === null ? 0 : this.a.rooms.reduce((n, r) => {
      const pts = [...r.signs.map((s) => s.p), ...set.flatMap((s) => (s.room === r.room ? [s.p] : []))];
      if (!pts.length) return n;
      const walls = wallFar === null ? 0 : r.walls.filter(([a, b]) => pts.every((p) => toSeg(p, a, b).d > wallFar * (1 + 1e-9))).length;
      return n + walls + (gapFar === null || pts.length < 2 ? 0 : r.signs.filter((s) => pts.every((p) => p === s.p || far(p, s.p) > gapFar * (1 + 1e-9))).length);
    }, 0);
    return far2 + set.reduce((n, s, i) => n + Number(this.halls.get(s.room)!.bar(s.p) !== null) + Number(!this.apart(s.p, s.room, set, i)) + Number(!this.linked(s.p, s.room, set, i)), 0);
  }
  private owed(set: readonly Spot[]): { rooms: readonly number[]; n: number }[] {
    return this.a.quotas.map((q) => ({ rooms: q.rooms, n: q.n - set.filter((s) => q.rooms.includes(s.room)).length })).filter((q) => q.n > 0);
  }

  // --- 고르기 -----------------------------------------------------------------------------

  /** 덮이지 않은 것이 없을 때까지 하나씩 더한다. hard = 덮을 자리가 가장 적은 것부터, 아니면 가장 넓게 덮는 자리부터 */
  *grow(from: readonly Spot[], hard: boolean): Generator<number, Spot[]> {
    const set = [...from];
    for (;;) {
      yield set.length;
      const left = this.missing(set);
      const alone = this.lonely(set);
      if ((!left.length && alone < 0) || set.length >= this.a.most) return set;
      const open = this.seats.filter((s) => this.apart(s.p, s.room, set));
      if (!left.length) {
        // 홀로 먼 것이 있다: 그 곁에, 다른 기호와 가까운 쪽으로 하나
        const me = set[alone]!;
        const near = open.filter((s) => s.room === me.room && far(s.p, me.p) <= this.a.gapFar!);
        if (!near.length) return set;
        set.push(near.reduce((m, s) => (this.beside(s.p, s.room, set, alone)! < this.beside(m.p, m.room, set, alone)! ? s : m)));
        continue;
      }
      let only: number[] = left;
      if (hard) {
        let few = Infinity;
        for (const j of left) ((n) => n < few && ([few, only] = [n, [j]]))(open.reduce((n, s) => n + Number(s.to(j) <= this.R), 0));
      }
      let best: { s: Spot; w: number; d: number } | null = null;
      for (const linked of [true, false]) {
        for (const s of open) {
          if (hard && !(s.to(only[0]!) <= this.R)) continue;
          if (linked && !this.linked(s.p, s.room, set)) continue;
          let [w, d] = [0, 0];
          for (const j of left) if (s.to(j) <= this.R) ((w += this.wants[j]!.w), (d += s.to(j)));
          if (w > 0 && (!best || w > best.w * (1 + 1e-9) || (w > best.w * (1 - 1e-9) && d < best.d))) best = { s, w, d };
        }
        if (best || this.a.gapFar === null) break;
      }
      if (!best) {
        // 살핀 자리에서는 닿지 않는다: 놓을 수 있는 데의 둘레에서 찾는다
        const j = only[0]!;
        const at = this.hunt(j, set);
        if (!at) {
          this.stuck.add(j);
          continue;
        }
        this.seats.push(at);
        best = { s: at, w: 1, d: 0 };
      }
      set.push(best.s);
    }
  }
  /**
   * 살핀 자리들 사이에서 그것을 덮는 자리. 못 덮는다고 말하기 전에 본다.
   * 놓을 수 있고 그 점에서 보이는 데가 있으면, 그 가운데 그 점에서 가장 가까운 자리는 둘레의 발이거나, 둘레끼리 만나는 점이거나, 둘레와 그늘의 줄이 만나는 점이다: 그것들만 보면 몇 cm뿐인 데도 놓치지 않는다
   */
  private hunt(j: number, set: readonly Spot[], any = false): Spot | null {
    const { a, R } = this;
    const q = this.wants[j]!;
    const sides = q.d || a.how === 'over' ? [] : sourcesOf(a.space, [{ p: q.p, off: 0, r: 0, root: 0 }], a.how === 'walk', this.views, R);
    /** 거리를 재는 데: 그 점이거나, 걸어서면 돌아가는 귀들 */
    const all0 = q.d ? q.ends.map((p) => ({ p, most: Infinity })) : a.how === 'over' ? [{ p: q.p, most: R }] : sides.map((s) => ({ p: s.p, most: R - s.cost }));
    const rays = new Map(sides.map((s) => [s.p, shadesOf(s.p, s.view.wedges).map((t): Edge => [s.p, { x: s.p.x + (R - s.cost) * Math.cos(t), y: s.p.y + (R - s.cost) * Math.sin(t) }])]));
    const to = sides.length ? rangeIn(sides) : null;
    const found: Spot[] = [];
    for (const [room, h] of this.halls) {
      const rim = q.d && room !== q.room ? null : h.rim;
      if (!rim) continue;
      const [x0, y0, x1, y1] = rim.box;
      const gap = ({ p }: { p: Vec2 }): number => Math.hypot(Math.max(x0 - p.x, 0, p.x - x1), Math.max(y0 - p.y, 0, p.y - y1));
      const from = all0.filter((o) => gap(o) <= o.most);
      if (!from.length) continue;
      const near = (e: Edge): boolean => from.some((o) => far(footOn(e, o.p), o.p) <= o.most);
      const edges = rim.edges.filter(near);
      const own = set.flatMap((s): Edge[] => (s.room === room ? [{ c: s.p, r: Math.max(a.seat.gap, 2 * h.size, 1) + IN }] : [])).filter(near);
      const all = [...edges, ...own];
      const free = a.seat.where === 'any';
      const pts = [
        ...rim.joints,
        ...crossings(own, edges),
        ...(free ? crossings(own, own) : []),
        ...from.flatMap((o) => [...(free ? [o.p] : []), ...(free ? all : edges).map((e) => footOn(e, o.p))]),
        ...from.flatMap((o) => crossings(rays.get(o.p) ?? [], free ? all : edges)),
        // 줄까지의 거리면 동그라미에서 그 줄에 가장 가까운 데
        ...(q.d && q.ends.length > 1 && free ? ((u) => all.flatMap((e) => ('c' in e ? [e.r, -e.r].map((r) => ({ x: e.c.x - u.y * r, y: e.c.y + u.x * r })) : [])))(unit(sub(q.ends[1]!, q.ends[0]!))) : []),
      ];
      const at = pts.filter((p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 && (q.d ? q.d(p, room) <= R : from.some((o) => far(o.p, p) <= o.most)) && this.apart(p, room, set) && h.bar(p) === null);
      for (const p of at.map((p) => ({ p, d: far(p, q.p) })).sort((x, y) => x.d - y.d)) {
        if (found.some((s) => far(s.p, p.p) < 50) || (to && !(to({ p: p.p, cell: cellAt(a.space, p.p) }) <= R))) continue;
        const s = this.spot(p.p, room);
        if (!(s.to(j) <= R)) continue;
        if (any) return s;
        found.push(s);
        if (found.length >= 12) break;
      }
    }
    // 여럿이면 가장 많이 덮는 것
    return found.map((s) => ({ s, lack: this.lack([...set, s]) })).reduce<{ s: Spot; lack: number } | null>((m, x) => (m && m.lack <= x.lack ? m : x), null)?.s ?? null;
  }
  private lonely = (set: readonly Spot[]): number => set.findIndex((s, i) => !this.linked(s.p, s.room, set, i));
  /** 덮이지 않은 것의 무게: 넓이에 따른 것이고, 둘레의 점도 조금은 센다 */
  private lack = (set: readonly Spot[]): number => this.missing(set).reduce((n, j) => n + this.wants[j]!.w, 0);
  /** 덜 남기거나, 같으면 적은 쪽 */
  better(p: readonly Spot[], q: readonly Spot[]): boolean {
    const [a, b] = [this.lack(p), this.lack(q)];
    return a < b || (a === b && p.length < q.length);
  }
  /** 저마다 제게 가까운 것들의 가운데로 옮기기를 되풀이한다. 맡은 것과 자리가 앞과 같은 것은 다시 보지 않는다. even = 덮을 것을 다 덮는 한, 온 방의 점들까지의 가장 먼 거리를 줄여 사이를 고르게 한다 */
  private *relax(from: readonly Spot[], rounds: number, even = false): Generator<number, Spot[]> {
    const set = [...from];
    const { wants } = this;
    const signs = new Map(this.a.rooms.map((r) => [r.room, r.signs]));
    const was: { s: Spot; mine: number[] }[] = [];
    for (let k = 0; k < rounds; k++) {
      yield set.length;
      const own: number[][] = set.map(() => []);
      wants.forEach((q, j) => {
        if (this.stuck.has(j)) return;
        let [best, d] = [-1, Infinity];
        set.forEach((s, i) => ((e) => e < d && ([best, d] = [i, e]))(s.to(j)));
        if (best < 0 && !q.soft) set.forEach((s, i) => ((e) => (best < 0 || e < d) && ([best, d] = [i, e]))(far(s.p, q.p)));
        if (best < 0 || (q.soft && signs.get(q.room)!.some((o) => far(o.p, q.p) < d))) return;
        own[best]!.push(j);
      });
      let moved = false;
      set.forEach((s, i) => {
        const mine = own[i]!;
        const old = was[i];
        if (old && old.s === s && old.mine.length === mine.length && old.mine.every((j, n) => j === mine[n])) return;
        /** 맡은 것까지의 가장 먼 거리. most를 넘으면 그만 잰다 */
        const worst = (x: Spot, most: number): number => {
          let m = 0;
          for (const j of mine) {
            const d = x.to(j);
            const { soft, p } = wants[j]!;
            const v = d === Infinity ? (even && soft ? 0 : 1e7 + far(x.p, p)) : even ? (soft || d <= this.R ? d : 1e6 + d) : d * (soft ? 0.5 : 1);
            if (v > m && (m = v) >= most) break;
          }
          return m;
        };
        const can = (p: Vec2, room: number): boolean => this.apart(p, room, set, i) && this.linked(p, room, set, i);
        if (!mine.length) {
          // 맡은 것이 없는 것은 남은 것 가운데 하나로
          const miss = this.missing(set);
          if (!miss.length) return;
          const to = this.seats.filter((x) => x.to(miss[0]!) <= this.R && can(x.p, x.room)).map((x) => ({ x, n: miss.reduce((n, j) => n + Number(x.to(j) <= this.R), 0) }));
          if (to.length) ((set[i] = to.reduce((m, x) => (x.n > m.n ? x : m)).x), (moved = true));
          return;
        }
        let [best, cost] = [s, worst(s, Infinity)];
        const look = (x: Spot): void => ((c) => void (c < cost - 0.5 && can(x.p, x.room) && ([best, cost] = [x, c])))(worst(x, cost - 0.5));
        for (const x of this.seats) if (far(x.p, s.p) < 0.7 * this.a.r) look(x);
        const pts = mine.filter((j) => !wants[j]!.d).map((j) => wants[j]!.p);
        if (pts.length) for (const h of this.halls.values()) if (h.hall.room === best.room || this.halls.size < 4) ((p) => p && look(this.spot(p, h.hall.room)))(h.snap(roundOf(pts)));
        if (best === s) was[i] = { s, mine };
        else ((set[i] = best), (moved = true));
      });
      if (!moved) break;
    }
    return set;
  }
  /** 조금 모자랄 때: 덮이지 않은 것에 가장 가까운 두 자리를 조금씩 옮겨 본다. 다른 것들이 덮지 못하는 것만 잰다 */
  private *tune(from: readonly Spot[]): Generator<number, Spot[]> {
    const set = [...from];
    const { wants, R } = this;
    for (let k = 0; k < 24; k++) {
      yield set.length;
      const miss = this.missing(set);
      // 많이 모자라면 조금씩 옮겨서는 되지 않는다
      if (!miss.length || miss.length > 40) return set;
      const j = miss[0]!;
      const near = set.map((s, i) => ({ i, d: Math.min(s.to(j), far(s.p, wants[j]!.p)) })).sort((x, y) => x.d - y.d).slice(0, 2);
      let best: { i: number; s: Spot; gain: number } | null = null;
      for (const { i } of near) {
        const s = set[i]!;
        const need = wants.flatMap((q, n) => (q.soft || this.stuck.has(n) ? [] : ((d) => (d <= R ? [] : [{ n, d: Math.min(d, 1e7) }]))(set.reduce((m, x, y) => (y === i || m <= R ? m : Math.min(m, x.to(n))), Infinity))));
        const over = (x: Spot, most: number): number => {
          let t = 0;
          for (const { n, d } of need) if ((t += Math.max(0, Math.min(d, x.to(n)) - R)) > most) break;
          return t;
        };
        const now = over(s, Infinity);
        for (const d of [0.5, 0.2, 0.05].map((v) => v * this.step))
          for (let t = 0; t < 8; t++) {
            const p = this.halls.get(s.room)!.snap({ x: s.p.x + d * Math.cos((t * Math.PI) / 4), y: s.p.y + d * Math.sin((t * Math.PI) / 4) });
            if (!p || far(p, s.p) < 0.1 || !this.apart(p, s.room, set, i) || !this.linked(p, s.room, set, i)) continue;
            const x = this.spot(p, s.room);
            const had: number = best?.gain ?? 0;
            const gain: number = now - over(x, now - had);
            if (gain > had + 0.01) best = { i, s: x, gain };
          }
      }
      if (!best) return set;
      set[best.i] = best.s;
    }
    return set;
  }

  // --- 처음부터 다시 재기 -------------------------------------------------------------------

  private cover(set: readonly Spot[]): { room: number; cover: Cover }[] {
    const { a } = this;
    const list = set.map((s, i) => ({ p: s.p, off: 0, r: a.r, root: -2 - i }));
    const own: Source[] = a.how === 'over' ? list.map(({ p, r, root }) => ({ p, cost: -r, root, prev: null, view: { wedges: [], sees: new Map() } })) : sourcesOf(a.space, list, a.how === 'walk', this.views);
    return a.rooms.map((r) => ({ room: r.room, cover: coverOf(a.space, r.room, [...a.sources, ...own], a.how === 'over') }));
  }
  /** 더한 방에서는 먼 벽과 먼 기호도 본다. 더한 수 */
  private askFar = (set: readonly Spot[]): number => [...new Set(set.map((s) => s.room))].reduce((n, room) => n + this.askWalls(room, this.a.r / 7) + this.askMates(room, this.a.r / 7), 0);
  /** 다시 재어 남은 빠진 데의 점을 덮을 것에 더한다. open = 어디에서도 덮지 못하는 점이 든 데(어차피 남는 데)도 본다. 더한 수 */
  private learn(set: readonly Spot[], open = true): number {
    const held = open ? [] : [...this.stuck].map((j) => this.wants[j]!);
    const fine = Math.max(50, this.a.r / 7);
    return this.askFar(set) + this.cover(set).reduce((n, { room, cover }) => n + cover.gaps.reduce((m, g) => m + (held.some((q) => q.room === room && g.loops.reduce((on, l) => (inRing(l, q.p) ? !on : on), false)) ? 0 : this.ask(room, g, Math.max(fine, Math.sqrt((g.area * 1e6) / 100)))), 0), 0);
  }
  /** 다시 재어도 새로 덮을 것이 없을 때까지 옮기고 더한다 */
  *settle(from: Spot[]): Generator<number, Spot[]> {
    let set = from;
    for (let k = 0; k < 60; k++) {
      yield set.length;
      // 수를 다 썼으면 그만둔다: 남은 데의 점만 더하면 이미 잘 덮은 자리에서 그리로 끌려간다
      if (set.length >= this.a.most && this.missing(set).length) {
        this.askFar(set);
        break;
      }
      // 어차피 남는 데의 가장자리는 두 번만 쫓는다: 조금씩 줄이며 끝없이 늘어난다
      if (!this.learn(set, k < 2) && !this.missing(set).length) break;
      if (!this.missing(set).length) continue;
      const moved = yield* this.tune(yield* this.relax(set, 12));
      const next = this.better(moved, set) ? moved : set;
      set = this.missing(next).length && next.length < this.a.most ? yield* this.grow(next, false) : next;
    }
    return this.drop(set);
  }
  /** 없어도 되는 것을 뺀다 */
  private drop(from: readonly Spot[]): Spot[] {
    let set = [...from];
    for (let i = set.length - 1; i >= 0; i--) {
      const rest = set.filter((_, k) => k !== i);
      if (this.missing(rest).length <= this.missing(set).length && this.faults(rest) <= this.faults(set)) set = rest;
    }
    return set;
  }
  /** 하나 적게: 하나를 빼거나, 줄과 칸으로 늘어놓거나, 흩어 놓고 옮겨 본다. 다시 재어 다 덮을 때만 받아들인다 */
  *squeeze(from: Spot[]): Generator<number, Spot[]> {
    let set = from;
    const floor = Math.max(1, this.least());
    while (set.length > floor && !this.missing(set).length) {
      yield set.length;
      let got: Spot[] | null = null;
      for (const start of this.starts(set)) {
        let next = yield* this.tune(yield* this.relax(start, 25));
        for (let k = 0; k < 6 && !this.missing(next).length && this.faults(next) <= this.faults(set); k++) {
          if (!this.learn(next) && !this.missing(next).length) {
            got = next;
            break;
          }
          next = yield* this.tune(yield* this.relax(next, 12));
        }
        if (got) break;
        yield set.length;
      }
      if (!got) break;
      set = got;
    }
    return set;
  }
  private *starts(set: readonly Spot[]): Generator<Spot[]> {
    const k = set.length - 1;
    const need = this.missing([]).filter((j) => !this.wants[j]!.d);
    if (!need.length) return;
    yield* this.layouts(k, true);
    // 저만 덮는 것이 적은 것부터 빼 본다
    const lone = set.map((s, i) => ({ i, n: need.reduce((m, j) => m + (s.to(j) <= this.R && !set.some((x, y) => y !== i && x.to(j) <= this.R) ? this.wants[j]!.w : 0), 0) })).sort((a, b) => a.n - b.n);
    for (const { i } of lone.slice(0, k > 20 ? 2 : 6)) yield set.filter((_, j) => j !== i);
    yield* this.layouts(k, false);
  }
  /** k개를 늘어놓는 꼴들. rows = 방이 하나일 때의 줄과 칸, 아니면 멀리서부터 흩어 놓은 것 */
  private *layouts(k: number, rows: boolean): Generator<Spot[]> {
    const must = this.wants.filter((q, j) => !q.d && !q.soft && !this.stuck.has(j));
    const pts = must.length ? must : this.wants.filter((q) => !q.d);
    if (!pts.length || k < 1) return;
    if (rows && this.a.rooms.length === 1) {
      const h = this.a.rooms[0]!;
      const [c, s] = [Math.cos(h.turn), Math.sin(h.turn)];
      const q = pts.map(({ p }) => ({ x: p.x * c + p.y * s, y: p.y * c - p.x * s }));
      const [x0, y0, x1, y1] = q.reduce((b, p) => [Math.min(b[0]!, p.x), Math.min(b[1]!, p.y), Math.max(b[2]!, p.x), Math.max(b[3]!, p.y)], [Infinity, Infinity, -Infinity, -Infinity]) as [number, number, number, number];
      // 칸이 네모에 가까운 것부터
      const lean = (n: number): number => Math.abs(Math.log(((x1 - x0) / n / ((y1 - y0) / (k / n))) || 1));
      for (const n of Array.from({ length: k }, (_, i) => i + 1).filter((v) => k % v === 0).sort((a, b) => lean(a) - lean(b))) {
        const m = k / n;
        const got = this.seated(Array.from({ length: k }, (_, i) => ((x, y) => ({ p: { x: x * c - y * s, y: x * s + y * c }, room: h.room }))(x0 + ((x1 - x0) * ((i % n) + 0.5)) / n, y0 + ((y1 - y0) * (Math.floor(i / n) + 0.5)) / m)));
        if (got) yield got;
      }
    }
    if (rows) return;
    for (const seed of k > 20 ? [0] : [0, 0.5]) {
      const row = [pts[Math.floor(seed * (pts.length - 1))]!];
      while (row.length < k) row.push(pts.reduce((m, q) => ((d) => (d > m.d ? { q, d } : m))(row.reduce((n, x) => Math.min(n, far(x.p, q.p)), Infinity)), { q: pts[0]!, d: -1 }).q);
      const got = this.seated(row);
      if (got) yield got;
    }
  }
  /** 바라는 자리들을 놓을 수 있는 데로 옮기고, 가까운 것끼리는 서로 민다. 밀 데가 없으면 null */
  private seated(list: readonly { p: Vec2; room: number }[]): Spot[] | null {
    const least = Math.max(this.a.seat.gap, 1);
    // 한 줄에 놓인 것도 옆으로 비켜날 수 있게 조금씩 어긋나게 둔다
    const at = list.map(({ p, room }, i) => ({ p: this.halls.get(room)!.snap({ x: p.x + (i % 2 ? 7 : -7), y: p.y + (i % 3) * 5 - 5 }), room }));
    for (let k = 0; k < 80; k++) {
      let moved = false;
      for (let i = 0; i < at.length; i++)
        for (let j = 0; j < i; j++) {
          const [a, b] = [at[i]!, at[j]!];
          if (!a.p || !b.p || a.room !== b.room) continue;
          const need = Math.max(least, 2 * this.halls.get(a.room)!.size) + 1;
          const d = far(a.p, b.p);
          if (d >= need) continue;
          const [x, y] = d > 1e-3 ? [(a.p.x - b.p.x) / d, (a.p.y - b.p.y) / d] : [Math.cos(i), Math.sin(i)];
          const by = (need - d) / 2 + 2;
          const hall = this.halls.get(a.room)!;
          [a.p, b.p] = [hall.snap({ x: a.p.x + x * by, y: a.p.y + y * by }) ?? a.p, hall.snap({ x: b.p.x - x * by, y: b.p.y - y * by }) ?? b.p];
          moved = true;
        }
      if (!moved) break;
    }
    const out: Spot[] = [];
    for (const { p, room } of at) if (p && this.apart(p, room, out)) out.push(this.spot(p, room));
    return out.length === list.length ? out : null;
  }
  /** 더한 것끼리의 가까운 거리에 막혀 못 한 것이나 넓이로 모자란 수가 있으면, 처음부터 흩어 놓고 서로 밀어 내어 다시 해 본다 */
  *redo(set: Spot[]): Generator<number, Spot[]> {
    // 그림끼리 닿아 막힌 것은 이미 바로 곁에 하나가 있는 것이라 다시 해 보지 않는다
    const held = this.a.seat.gap > 0 ? [...this.stuck].filter((j) => this.seats.some((s) => s.to(j) <= this.R)) : [];
    const owed = this.owed(set).reduce((n, q) => n + q.n, 0);
    if (!held.length && !owed) return set;
    for (const j of held) this.stuck.delete(j);
    const score = (l: readonly Spot[]): number => this.faults(l) * 1000 + this.owed(l).reduce((n, q) => n + q.n, 0) * 100 + this.missing(l).length;
    let best = set;
    const from = Math.max(1, set.length + owed - 1);
    for (let k = from; k <= Math.min(this.a.most, from + 3) && score(best) > 0; k++)
      for (const rows of [true, false])
        for (const start of this.layouts(k, rows)) {
          yield k;
          let next = yield* this.tune(yield* this.relax(start, 25));
          for (let i = 0; i < 4 && this.learn(next, !i); i++) next = yield* this.tune(yield* this.relax(next, 12));
          if (score(next) < score(best)) best = next;
          if (!score(best)) break;
        }
    const left = new Set(this.missing(best));
    for (const j of held) if (left.has(j)) this.stuck.add(j);
    return best;
  }
  /** 고르는 동안 다른 더한 것에 막혀 못 덮는다고 둔 것 가운데, 그것이 옮겨 가 이제 놓을 데가 있는 것을 다시 덮는다 */
  *revive(from: Spot[]): Generator<number, Spot[]> {
    let set = from;
    for (let k = 0; k < 3 && set.length < this.a.most; k++) {
      const open = this.seats.filter((s) => this.apart(s.p, s.room, set));
      const back: number[] = [];
      for (const j of this.stuck) {
        if (set.some((s) => s.to(j) <= this.R)) continue;
        if (open.some((s) => s.to(j) <= this.R) || this.hunt(j, set, true)) back.push(j);
        yield set.length;
      }
      if (!back.length) break;
      for (const j of back) this.stuck.delete(j);
      set = yield* this.grow(set, false);
    }
    return set;
  }
  /** 넓이로 드는 수에 모자라면 다른 기호에서 가장 먼 자리에 더한다 */
  *fill(from: Spot[]): Generator<number, Spot[]> {
    const set = [...from];
    for (let q = this.owed(set)[0]; q && set.length < this.a.most; q = this.owed(set)[0]) {
      const open = this.seats.filter((s) => q!.rooms.includes(s.room) && this.apart(s.p, s.room, set) && this.linked(s.p, s.room, set));
      const off = (s: Spot): number => this.beside(s.p, s.room, set) ?? Infinity;
      if (!open.length) break;
      set.push(open.reduce((m, s) => (off(s) > off(m) ? s : m)));
      yield set.length;
    }
    // 기호가 처음 놓인 방에서는 먼 벽과 먼 기호도 본다
    return this.askFar(set) && this.missing(set).length ? yield* this.grow(set, false) : set;
  }
  /** 온 방의 점들에서 가장 가까운 기호(놓인 것과 더한 것)까지의 가장 먼 거리: 작을수록 고르다 */
  private gapped(set: readonly Spot[]): number {
    const signs = new Map(this.a.rooms.map((r) => [r.room, r.signs]));
    return this.wants.reduce((m, q, j) => (q.soft ? Math.max(m, Math.min(signs.get(q.room)!.reduce((n, o) => Math.min(n, far(o.p, q.p)), Infinity), set.reduce((n, s) => Math.min(n, s.to(j)), 1e7))) : m), 0);
  }
  /**
   * 모두 덮지는 못할 때: 어차피 남는 데의 가장자리를 조금씩만 줄이는 것은 뺀다(벽에만 붙이는데 가운데가 닿지 않으면 끝없이 늘어난다). 빼면 새 빠진 데가 생기는 것은 둔다.
   * 조금 = 기호 하나가 덮는 동그라미의 1/20까지
   */
  private *thin(from: Spot[]): Generator<number, Spot[]> {
    let set = from;
    const loss = (l: readonly Spot[]): { room: number; g: Gap }[] => this.cover(l).flatMap(({ room, cover }) => cover.gaps.map((g) => ({ room, g })));
    let was = loss(set);
    if (!was.length || set.length >= this.a.most) return set;
    const some = (Math.PI * this.a.r * this.a.r) / 2e7;
    /** 하나를 뺐을 때 남는 데의 가장자리가 넓어진 만큼(m²). 새 빠진 데가 생기거나 조건을 어기면 무한 */
    const grown = (now: readonly { room: number; g: Gap }[]): number => now.reduce((n, { room, g }) => {
      // 가장 먼 점은 흔히 방의 구석이라 둘레에 놓인다
      const old = was.filter((x) => x.room === room && (offLines(g.loops, x.g.at) < 1 || g.loops.reduce((on, l) => (inRing(l, x.g.at) ? !on : on), false)));
      return n + (old.length ? g.area - old.reduce((m, x) => m + x.g.area, 0) : g.area < 0.01 ? g.area : Infinity);
    }, 0);
    const order: { s: Spot; by: number }[] = [];
    for (const s of set) {
      order.push({ s, by: grown(loss(set.filter((x) => x !== s))) });
      yield set.length;
    }
    for (const { s } of order.sort((x, y) => x.by - y.by)) {
      const rest = set.filter((x) => x !== s);
      if (this.faults(rest) > this.faults(set) || this.owed(rest).length || this.missing(rest).some((j) => this.wants[j]!.d)) continue;
      const now = loss(rest);
      if (grown(now) < some) [set, was] = [rest, now];
      yield set.length;
    }
    return set;
  }
  /** 같은 수로 더 고르게 놓고, 자리를 방의 구석에서 잰 50 · 10 · 1 mm의 눈금에 맞춘다. 다시 재어 더 빠지지 않을 때만 */
  *polish(from: Spot[]): Generator<number, Spot[]> {
    let set = from;
    const lost = (l: readonly Spot[]): number => this.cover(l).reduce((n, { cover }) => n + cover.gaps.reduce((m, g) => m + g.area, 0), 0);
    set = yield* this.thin(set);
    const before = lost(set);
    if (!set.length) return set;
    for (const r of this.a.rooms) if (set.some((s) => s.room === r.room)) this.spread(r);
    const left = this.missing(set).length;
    const fine = (l: readonly Spot[]): boolean => this.faults(l) <= this.faults(set) && this.missing(l).length <= left && !this.owed(l).length && lost(l) <= before + 1e-9;
    /** 처음부터 다르게 늘어놓은 것도 본다: 옮기기만으로는 놓인 기호의 위아래에서 양옆으로 가지 못한다 */
    const tries: Spot[][] = [set];
    if (set.length <= 12) for (const rows of [true, false]) for (const l of this.layouts(set.length, rows)) if (tries.length < 6) tries.push(l);
    let [best, cost] = [set, this.gapped(set)];
    for (const l of tries) {
      const next = yield* this.relax(l, 25, true);
      const c = this.gapped(next);
      if (next.length === set.length && c < cost - 1 && fine(next)) [best, cost] = [next, c];
      yield set.length;
    }
    set = best;
    for (const to of this.a.seat.where === 'grid' ? [] : [50, 10, 1]) {
      const round = set.map((s) => ((p) => (p ? this.spot(p, s.room) : null))(this.halls.get(s.room)!.snap(s.p, to)));
      if (round.every((s): s is Spot => !!s) && fine(round)) {
        set = round;
        break;
      }
      yield set.length;
    }
    return set;
  }

  // --- 답 ---------------------------------------------------------------------------------

  /** 적어도 드는 수. 어느 자리에서도 덮지 못하는 데는 세지 않는다 */
  private least(): number {
    const { a } = this;
    const owed = a.quotas.reduce((n, q) => n + Math.max(0, q.n), 0);
    // 지금의 기호가 1 mm보다 적게 모자란 점은 세지 않는다
    const now = a.how === 'over' ? (q: Want): number => a.sources.reduce((m, s) => Math.min(m, s.cost + far(s.p, q.p)), Infinity) : rangeIn(a.sources);
    const list = this.wants.filter((q, j) => q.what === 'gap' && !q.soft && !this.stuck.has(j) && now(q) > SLACK);
    if (!list.length) return owed;
    // 멀리 떨어진 것부터 백스무 개
    const some = [list[0]!];
    const d = list.map((q) => far(q.p, some[0]!.p));
    while (some.length < Math.min(120, list.length)) {
      const i = d.reduce((m, v, k) => (v > d[m]! ? k : m), 0);
      if (d[i]! <= 0) break;
      some.push(list[i]!);
      list.forEach((q, k) => (d[k] = Math.min(d[k]!, far(q.p, list[i]!.p))));
    }
    const most = 2 * (a.r + SLACK) + 1;
    const near = some.map((q) => {
      const to = a.how === 'over' ? (x: Want): number => far(q.p, x.p) : rangeFrom(a.space, q.p, true, this.views, most);
      return some.map((x) => far(q.p, x.p) <= most && to(x) <= most);
    });
    // 함께 덮일 수 있는 것이 가장 적은 점부터 하나씩
    const left = new Set(some.map((_, i) => i));
    let n = 0;
    while (left.size) {
      const i = [...left].reduce((m, k) => ((c) => (c < m.c ? { k, c } : m))([...left].filter((x) => near[k]![x] || near[x]![k]).length), { k: -1, c: Infinity }).k;
      n++;
      for (const k of [...left]) if (k === i || near[i]![k] || near[k]![i]) left.delete(k);
    }
    const stuck = [...this.stuck].map((j) => this.wants[j]!);
    // 1 mm보다 적게 모자란 둘레의 띠는 뺀다
    const area = a.rooms.reduce((m, r) => m + r.gaps.reduce((k, g) => k + (stuck.some((q) => q.room === r.room && g.loops.reduce((on, l) => (inRing(l, q.p) ? !on : on), false)) ? 0 : Math.max(0, g.area * 1e6 - SLACK * g.loops.reduce((t, l) => t + l.reduce((u, p, i) => u + far(p, l[(i + 1) % l.length]!), 0), 0))), 0), 0);
    return Math.max(n, owed, Math.ceil((area / (Math.PI * (a.r + SLACK) ** 2)) * (1 - 1e-9)));
  }
  *answer(set: Spot[]): Generator<number, More> {
    this.askFar(set);
    const covers = this.cover(set);
    const full = set.length >= this.a.most;
    const rest: Why = full ? 'most' : 'tiny';
    const all: { j: number; why: Why }[] = this.missing(set).map((j) => ({ j, why: rest }));
    for (const j of this.stuck) {
      if (set.some((s) => s.to(j) <= this.R)) continue;
      all.push({ j, why: this.whyNot(j, set, rest) });
      yield set.length;
    }
    const stuck = all.map(({ j, why }): Stuck => ((q) => ({ at: q.p, room: q.room, why, what: q.what }))(this.wants[j]!));
    // 한 빠진 데에서 까닭마다 하나씩만: 그 자리로 가 보는 것이다
    const seen: { g: Gap; why: Why }[] = [];
    const few = stuck.filter((p) => {
      if (p.what !== 'gap') return true;
      const g = covers.find((c) => c.room === p.room)?.cover.gaps.find((x) => x.loops.reduce((n, l) => (inRing(l, p.at) ? !n : n), false));
      return !!g && !seen.some((x) => x.g === g && x.why === p.why) && !!seen.push({ g, why: p.why });
    });
    // 점을 두지 못할 만큼 가는 데
    for (const { room, cover } of covers) for (const g of cover.gaps) if (!seen.some((x) => x.g === g)) few.push({ at: g.at, room, why: rest, what: 'gap' });
    // 옆 기호가 멀어 거리를 지키지 못한 것
    set.forEach((s, i) => !this.linked(s.p, s.room, set, i) && few.push({ at: s.p, room: s.room, why: full ? 'most' : 'where', what: 'sign' }));
    const owed = this.owed(set);
    for (const q of owed) few.push({ at: this.a.rooms.find((r) => r.room === q.rooms[0])!.shape.ring[0]!, room: q.rooms[0]!, why: full ? 'most' : 'gapNear', what: 'count' });
    const least = this.least();
    return { put: set.map(({ p, room }) => ({ p, room })), least, covers, stuck: few };
  }
  /** 그 점을 왜 덮지 못하는지: 조건을 하나씩 풀어 본다 */
  private whyNot(j: number, set: readonly Spot[], rest: Why): Why {
    const q = this.wants[j]!;
    const sees = (x: Seat): boolean => (q.d ? q.d(x.p, x.room) : far(x.p, q.p) <= this.R ? this.spot(x.p, x.room).to(j) : Infinity) <= this.R;
    const own = this.raw.filter((x) => (q.d ? x.room === q.room : far(x.p, q.p) <= this.R));
    if (own.some((x) => x.bar === null && this.apart(x.p, x.room, set) && sees(x)) || this.hunt(j, set, true)) return rest;
    if (own.some((x) => x.bar === null && !this.apart(x.p, x.room, set) && sees(x)) || own.some((x) => x.bar === 'gapNear' && sees(x))) return 'gapNear';
    if (own.some((x) => x.bar === 'wallNear' && sees(x))) return 'wallNear';
    if (this.a.seat.where === 'any') return 'fit';
    return 'where';
  }
}

const areaOfRing = (r: readonly Vec2[]): number => r.reduce((n, p, i) => n + cross(p, r[(i + 1) % r.length]!), 0) / 2;
/** 고리들(홀짝) 안의 고른 점들 */
export function latticeIn(loops: readonly (readonly Vec2[])[], step: number): Vec2[] {
  const [x0, y0, x1, y1] = loops[0]!.reduce((b, p) => [Math.min(b[0]!, p.x), Math.min(b[1]!, p.y), Math.max(b[2]!, p.x), Math.max(b[3]!, p.y)], [Infinity, Infinity, -Infinity, -Infinity]) as [number, number, number, number];
  const [n, m] = [Math.max(1, Math.round((x1 - x0) / step)), Math.max(1, Math.round((y1 - y0) / step))];
  return Array.from({ length: n * m }, (_, i) => ({ x: x0 + ((x1 - x0) * ((i % n) + 0.5)) / n, y: y0 + ((y1 - y0) * (Math.floor(i / n) + 0.5)) / m })).filter((p) => loops.reduce((on, l) => (inRing(l, p) ? !on : on), false));
}
type Spotted = Pick<Want, 'p' | 'cell'>;
/** 닿는 자리들에서 그 점까지의 거리: 점이 든 칸을 보는 부채꼴 가운데 그 각에 걸친 것만 본다 */
function rangeIn(list: readonly Source[]): (q: Spotted) => number {
  const by = new Map<number, { s: Source; ws: Wedge[]; wide: number }[]>();
  for (const s of [...list].sort((x, y) => x.cost - y.cost)) {
    const own = new Map<number, Wedge[]>();
    for (const w of s.view.wedges) ((l) => (l ? void l.push(w) : void own.set(w.cell, [w])))(own.get(w.cell));
    for (const [cell, ws] of own) ((x) => ((l) => (l ? void l.push(x) : void by.set(cell, [x])))(by.get(cell)))({ s, ws: ws.sort((x, y) => x.a - y.a), wide: ws.reduce((m, w) => Math.max(m, w.b - w.a), 0) });
  }
  const seen = (p: Vec2, ws: readonly Wedge[], wide: number, d: number, t: number): boolean => {
    for (const x of [t, t + 2 * Math.PI, t - 2 * Math.PI]) {
      let [lo, hi] = [0, ws.length];
      while (lo < hi) ((m) => (ws[m]!.a <= x + 1e-8 ? (lo = m + 1) : (hi = m)))((lo + hi) >> 1);
      for (let k = lo - 1; k >= 0 && ws[k]!.a >= x - wide - 1e-8; k--) if (shows(p, ws[k]!, d, t)) return true;
    }
    return false;
  };
  return (q) => {
    let best = Infinity;
    for (const { s, ws, wide } of by.get(q.cell) ?? []) {
      if (s.cost >= best) break;
      const d = far(s.p, q.p);
      if (s.cost + d < best && (d < 1e-6 || seen(s.p, ws, wide, d, Math.atan2(q.p.y - s.p.y, q.p.x - s.p.x)))) best = s.cost + d;
    }
    return best;
  };
}
const rangeFrom = (space: Space, p: Vec2, walk: boolean, views: Map<Node, View>, most: number): ((q: Spotted) => number) => rangeIn(sourcesOf(space, [{ p, off: 0, r: 0, root: 0 }], walk, views, most));

/** 그 점에서 보이는 거리가 갑자기 바뀌는 쪽들(그늘의 가장자리). 보이는 데 쪽으로 조금 들인다 */
function shadesOf(p: Vec2, wedges: readonly Wedge[]): number[] {
  const far1 = (t: number): number => wedges.reduce((m, w) => ((x) => (x >= w.a && x <= w.b ? Math.max(m, reach(p, w, x)[1]) : m))(t < w.a ? t + 2 * Math.PI : t > w.b ? t - 2 * Math.PI : t), 0);
  const ends = [...new Set(wedges.flatMap((w) => [w.a, w.b]).map((t) => Math.round(t * 1e9) / 1e9))];
  return ends.flatMap((t) => (([d, e]) => (Math.abs(d! - e!) < 1 ? [] : [d! > e! ? t - 1e-6 : t + 1e-6]))([far1(t - 1e-6), far1(t + 1e-6)]));
}

/** 점들을 모두 담는 가장 작은 동그라미의 가운데 */
export function roundOf(all: readonly Vec2[]): Vec2 {
  const pts = all.map((p, i) => ({ p, k: (i * 7919) % 1009 })).sort((a, b) => a.k - b.k).map((x) => x.p);
  const two = (a: Vec2, b: Vec2): { c: Vec2; r: number } => ({ c: mid(a, b), r: far(a, b) / 2 });
  const three = (a: Vec2, b: Vec2, c: Vec2): { c: Vec2; r: number } => {
    const [u, v] = [sub(b, a), sub(c, a)];
    const k = 2 * cross(u, v);
    if (Math.abs(k) < 1e-9) return [two(a, b), two(a, c), two(b, c)].reduce((m, x) => (x.r > m.r ? x : m));
    const [s, t] = [u.x * u.x + u.y * u.y, v.x * v.x + v.y * v.y];
    const o = { x: (v.y * s - u.y * t) / k, y: (u.x * t - v.x * s) / k };
    return { c: { x: a.x + o.x, y: a.y + o.y }, r: Math.hypot(o.x, o.y) };
  };
  const out = (x: { c: Vec2; r: number }, p: Vec2): boolean => far(x.c, p) > x.r + 1e-6;
  let b = { c: pts[0]!, r: 0 };
  pts.forEach((p, i) => {
    if (!out(b, p)) return;
    b = { c: p, r: 0 };
    for (let j = 0; j < i; j++) {
      if (!out(b, pts[j]!)) continue;
      b = two(p, pts[j]!);
      for (let k = 0; k < j; k++) if (out(b, pts[k]!)) b = three(p, pts[j]!, pts[k]!);
    }
  });
  return b.c;
}
