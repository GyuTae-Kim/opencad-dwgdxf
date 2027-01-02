/**
 * 두른 자리에 주차 구획의 줄을 채우고, 선을 따라 한 줄을 놓는 셈(PARKING — 810차). mm로만 본다. 규칙은 모두 정한 것이다
 *  - 줄과 차로를 한 방향으로 되풀이해 놓는다. 두 줄 맞댐은 [줄 · 차로 · 줄]을 등을 맞대고, 한 줄은 [줄 · 차로]를
 *  - 한 칸 = 네모가 통째로 자리 안에 있고, 걸리는 것이 없고, 그 앞에 넣은 폭의 차로가 비어 있는 것
 *  - 안쪽 줄은 양 끝에서 차로의 폭만큼 떨어뜨릴 수 있다(cross): 그래야 차로끼리 이어진다. 맨 바깥의 두 줄은 끝까지 간다
 *  - 시작하는 자리를 옮겨 보며 가장 많은 것을 고른다: 줄과 차로의 금이 자리와 기둥의 귀에 닿는 때(직각인 자리에 직각으로 놓으면 수가 거기서만 바뀐다)와, 비스듬한 변이나 구획이 있으면 25 mm마다. 그런 때가 1,600을 넘으면 10 mm 안의 것은 하나로 본다. 방향은 고른 것 하나, 고르지 않으면
 *    가장 긴 변과 그 직각 둘
 * 일의 양: 옮겨 본 수 × 줄의 수 × 그 높이의 띠에 든 선
 */
import type { Vec2 } from '../../core/model';
import { Field, type Kind, type Lay, type Shape, type Side, SKIM, aisleOf, around, boxOf, hitSpan, pack, shapeOf, unite, widened, within } from './row';

export interface Put {
  /** 줄의 방향(라디안)과 0점, 차로가 놓인 쪽 */
  at: Vec2;
  turn: number;
  side: Side;
  lean: Lay['lean'];
  /** 쓸 수 있는 길이 */
  long: number;
  /** 놓은 차례대로: 줄을 따라 잰 자리 */
  list: { x: number; s: Shape }[];
  /** 두른 자리를 채운 것이면 그 객체의 핸들 */
  area?: string;
  /** 굽은 줄이면 도는 가운데까지의 거리(bend.ts — 811차) */
  bend?: number;
}
export interface Rules extends Lay {
  aisle: number;
  /** 기둥 · 벽과의 사이 */
  clear: number;
  /** 줄의 끝에서부터 놓는다 */
  back: boolean;
}
export interface Things {
  /** 걸리는 선들 */
  segs: readonly { a: Vec2; b: Vec2 }[];
  /** 피할 자리들: 안도 막혔다 */
  solids: readonly (readonly Vec2[])[];
  /** 두른 자리: 이 안에만 놓는다 */
  rim?: readonly (readonly Vec2[])[];
  /** 앞서 놓은 줄의 차로: 구획은 놓지 않지만 새 줄의 차로와는 겹쳐도 된다 */
  lanes?: readonly (readonly Vec2[])[];
}

const spin = (p: Vec2, c: number, s: number): Vec2 => ({ x: p.x * c + p.y * s, y: p.y * c - p.x * s });
export const edgesOf = (ring: readonly Vec2[]): { a: Vec2; b: Vec2 }[] => ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length]! })).filter(({ a, b }) => a.x !== b.x || a.y !== b.y);
/** 줄의 좌표로 놓은 꼴을 그 높이의 판 좌표로 */
const raise = (pts: readonly Vec2[], y: number, side: Side): Vec2[] => pts.map((p) => ({ x: p.x, y: y + side * p.y }));

/** 꼴이 그 띠에서 놓일 수 없는 구간들. low ~ high는 뒤에서 잰 높이 */
function spans(field: Field, pts: readonly Vec2[], y: number, side: Side, low: number, high: number): [number, number][] {
  const at = raise(pts, y, side);
  const [y0, y1] = side > 0 ? [y + low + SKIM, y + high - SKIM] : [y - high + SKIM, y - low - SKIM];
  const out: [number, number][] = [];
  const box = boxOf(at);
  for (const { a, b } of field.near(y0, y1)) ((h) => h && out.push(h))(hitSpan(at, a, b, y0, y1, box));
  return out;
}
/** 막힌 구간들 사이에서, 가운데가 맞지 않는 데(자리 밖, 피할 자리 안)도 막는다 */
function shut(list: [number, number][], ok: (x: number) => boolean): [number, number][] {
  const own = unite(list);
  const out: [number, number][] = [...own];
  for (let i = 0; i <= own.length; i++) {
    const [a, b] = [own[i - 1]?.[1] ?? -1e15, own[i]?.[0] ?? 1e15];
    const mid = a < -1e14 ? b - 1 : b > 1e14 ? a + 1 : (a + b) / 2;
    // 막힌 데의 두 끝도 막혔다: 양옆의 구간과 맞닿은 점을 남기지 않는다
    if (!ok(mid)) out.push([a - 1e-4, b + 1e-4]);
  }
  return unite(out);
}
const middle = (pts: readonly Vec2[]): Vec2 => ({ x: pts.reduce((n, p) => n + p.x, 0) / pts.length, y: pts.reduce((n, p) => n + p.y, 0) / pts.length });

// --- 선을 따라 -------------------------------------------------------------------------

/** 선분 하나를 따라 한 줄. kinds = 차례마다의 종류. aisle이 0이면 앞이 비었는지 보지 않는다. missed = 걸리는 것이 없었다면 놓였을 자리 가운데 걸린 것 */
export function alongLine(a: Vec2, b: Vec2, side: Side, kinds: (i: number) => Kind, rules: Rules, things: Things): Put & { missed: { x: number; s: Shape }[] } {
  const turn = Math.atan2(b.y - a.y, b.x - a.x);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const home = (p: Vec2): Vec2 => spin({ x: p.x - a.x, y: p.y - a.y }, c, s);
  const solids = things.solids.map((r) => r.map(home));
  const lanes = (things.lanes ?? []).map((r) => r.map(home));
  const rim = things.rim?.map((r) => r.map(home));
  const bounds = new Field((rim ?? []).flatMap(edgesOf));
  const field = new Field([...things.segs.map((q) => ({ a: home(q.a), b: home(q.b) })), ...solids.flatMap(edgesOf)]);
  const kept = new Field(lanes.flatMap(edgesOf));
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  const cache = new Map<Shape, [number, number][]>();
  const blocked = (q: Shape): [number, number][] => {
    let l = cache.get(q);
    if (l) return l;
    const wide = widened(q, rules.clear);
    const front = aisleOf(q, rules.aisle);
    // 막힌 데의 변이 구획과 차로의 금에 꼭 놓이면 걸리는 선이 없다: 둘의 가운데도 본다
    const mids = [q.pts, ...(rules.aisle > 0 ? [front] : [])].map((p) => middle(raise(p, 0, side)));
    l = shut([...spans(bounds, q.pts, 0, side, 0, q.deep), ...(rules.aisle > 0 ? spans(bounds, front, 0, side, q.deep, q.deep + rules.aisle) : []), ...spans(field, wide, 0, side, 0, q.deep), ...spans(kept, q.pts, 0, side, 0, q.deep), ...(rules.aisle > 0 ? spans(field, front, 0, side, q.deep, q.deep + rules.aisle) : [])], (x) => mids.every((m, i) => (!rim || within(rim, { x: m.x + x, y: m.y })) && ![...solids, ...(i ? [] : lanes)].some((r) => within([r], { x: m.x + x, y: m.y }))));
    cache.set(q, l);
    return l;
  };
  const shape = shaper(kinds, rules, side);
  const list = pack(0, long, { shape, blocked }, rules.back);
  const free = pack(0, long, { shape, blocked: () => [] }, rules.back);
  return { at: a, turn, side, lean: rules.lean, long, list, missed: free.filter(({ x, s: q }) => blocked(q).some(([p, r]) => x > p + 1e-6 && x < r - 1e-6)) };
}
/** 차례마다의 꼴. 종류가 같으면 같은 것을 준다 */
export function shaper(kinds: (i: number) => Kind, lay: Lay, side: Side): (i: number) => Shape {
  const made = new Map<Kind, Shape>();
  return (i) => {
    const k = kinds(i);
    let s = made.get(k);
    if (!s) made.set(k, (s = shapeOf(k, lay, side)));
    return s;
  };
}

// --- 자리를 채우기 ----------------------------------------------------------------------

export interface Area {
  /** 바깥 고리와 구멍들 */
  rings: readonly (readonly Vec2[])[];
}
export interface FillRules extends Rules {
  double: boolean;
  /** 안쪽 줄을 차로의 폭만큼 떨어뜨릴 끝: 0 없음 · 1 줄의 앞 · 2 줄의 뒤 · 3 양쪽 */
  cross: 0 | 1 | 2 | 3;
  /** 함께 놓을 다른 종류들: 가장 깊은 것에 맞춰 줄 사이를 벌린다. 비스듬한 줄은 폭만 넓어도 깊어진다 */
  mixed?: readonly Kind[];
  /** 줄의 방향(라디안). null이면 가장 긴 변과 기둥의 줄, 그 직각을, 비스듬하면 기우는 두 쪽까지 견준다 */
  turn: number | null;
}
interface Band {
  y: number;
  side: Side;
}
/** 자리 안의 기둥과 벽이 놓인 방향(길이로 견줘 가장 많은 것). 땅의 모양이 기울어도 기둥은 저희끼리 나란하다. 가장 긴 변과 같으면 빈 목록 */
function postsTurn(area: Area, { segs, solids }: Things, first: number): number[] {
  const right = Math.PI / 2;
  const fold = (t: number): number => ((t % right) + right) % right;
  const by = new Map<number, { long: number; t: number }>();
  for (const { a, b } of [...segs, ...solids.flatMap(edgesOf)]) {
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    if (long < 100 || !within(area.rings, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })) continue;
    const t = fold(Math.atan2(b.y - a.y, b.x - a.x) + 1e-6);
    const k = Math.round(t / 0.002);
    const had = by.get(k);
    if (had) had.long += long;
    else by.set(k, { long, t: t - 1e-6 });
  }
  const most = [...by.values()].reduce<{ long: number; t: number } | null>((m, x) => (m && m.long >= x.long ? m : x), null);
  const off = most ? fold(most.t - first + right / 2) - right / 2 : 0;
  return Math.abs(off) > 2e-4 ? [first + off] : [];
}
/** 자리에 가장 많이. kinds = 차례마다의 종류(수를 견줄 때는 base만으로 센다). rest = 오래 걸리면 쉬는 자리 */
export async function fillArea(area: Area, base: Kind, kinds: (i: number) => Kind, rules: FillRules, things: Things, rest: () => Promise<unknown> = async () => {}, tell: (done: number) => void = () => {}): Promise<{ rows: Put[]; /** 걸리는 것이 없었다면 놓였을 자리의 가운데 */ missed: Vec2[]; tried: number; turn: number }> {
  const edges = area.rings.flatMap(edgesOf);
  const long = edges.reduce((m, e) => (Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) > Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y) + 1e-6 ? e : m), edges[0]!);
  const first = Math.atan2(long.b.y - long.a.y, long.b.x - long.a.x);
  const upright = (t: number): number => ((x) => (x > Math.PI / 2 + 1e-9 ? x - Math.PI : x <= -Math.PI / 2 + 1e-9 ? x + Math.PI : x))(Math.atan2(Math.sin(t), Math.cos(t)));
  const slanted = rules.angle > 0 && rules.angle < 90;
  // 읽는 쪽으로 반 바퀴 돌려 보므로 앞머리가 기우는 쪽도 함께 뒤집는다(832차): 오른쪽에서 왼쪽으로 방향을 찍으면 「그은 쪽」이 반대로 기울었다
  const turns = (rules.turn === null ? [first, ...postsTurn(area, things, first)].flatMap((t) => [t, t + Math.PI / 2]) : [rules.turn]).flatMap((t) => (rules.turn === null && slanted ? ([rules.lean, -rules.lean] as Lay['lean'][]) : [rules.lean]).map((lean) => ({ turn: upright(t), lean: (Math.cos(upright(t) - t) < 0 ? -lean : lean) as Lay['lean'] })));
  type Try = { n: number; plate: Plate; y: number; way: Side };
  const tops: Try[] = [];
  let tried = 0;
  for (const [i, { turn, lean }] of turns.entries()) {
    const plate = new Plate(area, things, base, { ...rules, lean }, turn);
    let best: Try | null = null;
    const starts = plate.starts();
    const ways: Side[] = rules.double ? [1] : [1, -1];
    for (const way of ways)
      for (const [k, y] of starts.entries()) {
        const n = plate.count(y, way);
        tried++;
        if (!best || n > best.n) best = { n, plate, y, way };
        if (!(k & 15)) (tell((i + k / starts.length) / turns.length), await rest());
      }
    if (best?.n) tops.push(best);
  }
  // 줄을 벽에 붙이고 나면 센 수보다 더 놓이기도 한다(831차): 방향끼리는 놓은 수로 견준다
  const most = tops.reduce((m, x) => Math.max(m, x.n), 0);
  const laid = tops.filter((x) => x.n >= most - 1).map((x) => ((rows) => ({ x, rows, n: rows.reduce((n, r) => n + r.list.length, 0) }))(x.plate.lay(x.y, x.way, kinds)));
  const won = laid.reduce<(typeof laid)[number] | null>((m, x) => (!m || x.n > m.n ? x : m), null);
  if (!won) return { rows: [], missed: [], tried, turn: turns[0]!.turn };
  return { rows: won.rows, missed: won.x.plate.missed(won.x.y, won.x.way, kinds), tried, turn: won.x.plate.turn };
}

/** 한 방향으로 돌려 놓은 자리 */
class Plate {
  private readonly c: number;
  private readonly s: number;
  private readonly o: Vec2;
  private readonly rings: Vec2[][];
  private readonly solids: Vec2[][];
  private readonly rim: Field;
  private readonly all: Field;
  private readonly low: number;
  private readonly high: number;
  private readonly x0: number;
  private readonly x1: number;
  private readonly shapes: Record<Side, Shape>;
  /** 가장 깊은 종류의 줄의 깊이와, 줄과 차로가 되풀이되는 만큼 */
  private readonly deep: number;
  private readonly pitch: number;
  private last: { y: number; side: Side; q: Shape; list: readonly (readonly [number, number])[] } | null = null;

  constructor(area: Area, things: Things, base: Kind, private readonly rules: FillRules, readonly turn: number) {
    [this.c, this.s] = [Math.cos(turn), Math.sin(turn)];
    this.o = area.rings[0]![0]!;
    this.rings = area.rings.map((r) => r.map(this.home));
    this.solids = things.solids.map((r) => r.map(this.home));
    this.rim = new Field(this.rings.flatMap(edgesOf));
    this.all = new Field([...things.segs.map(({ a, b }) => ({ a: this.home(a), b: this.home(b) })), ...this.solids.flatMap(edgesOf)]);
    [this.x0, this.low, this.x1, this.high] = around(this.rings.flat());
    this.shapes = { 1: shapeOf(base, rules, 1), [-1]: shapeOf(base, rules, -1) } as Record<Side, Shape>;
    this.deep = (rules.mixed ?? []).reduce((m, k) => Math.max(m, shapeOf(k, rules, 1).deep), this.shapes[1].deep);
    this.pitch = (rules.double ? 2 : 1) * this.deep + rules.aisle;
  }
  private home = (p: Vec2): Vec2 => spin({ x: p.x - this.o.x, y: p.y - this.o.y }, this.c, this.s);
  private away = (p: Vec2): Vec2 => ({ x: this.o.x + p.x * this.c - p.y * this.s, y: this.o.y + p.x * this.s + p.y * this.c });

  /** 옮겨 볼 시작들: 금이 귀에 닿는 때와 25 mm마다. 자리의 맨 아래에서 시작하는 것이 먼저다 */
  starts(): number[] {
    const { deep } = this;
    const { aisle } = this.rules;
    const marks = this.rules.double ? [0, deep, deep + aisle, 2 * deep + aisle] : [0, deep, deep + aisle];
    const levels = [...this.rings.flat(), ...this.solids.flat()].map((p) => p.y);
    for (const { a, b } of this.all.segs) levels.push(a.y, b.y);
    const every = levels.filter((y) => y >= this.low - this.pitch && y <= this.high + this.pitch).flatMap((y) => marks.flatMap((m) => [y - m, y + m])).map((y) => (((y - this.low) % this.pitch) + this.pitch) % this.pitch);
    if ((this.rules.angle > 0 && this.rules.angle < 90) || edgesSlant(this.rings) || edgesSlant(this.solids)) for (let t = 0; t < this.pitch; t += 25) every.push(t);
    // 되풀이되는 만큼 접으면 겹친다: 0.5 mm까지 같은 것으로. 줄과 나란하지 않은 기둥이 많아 서로 다른 것이 1,600을 넘으면 10 mm까지
    const pick = (step: number): number[] => [...new Map([0, ...every].reverse().map((t) => [Math.round(t / step), t])).values()].reverse();
    const fine = pick(0.5);
    return (fine.length > 1600 ? pick(10) : fine).map((t) => this.low + t);
  }
  private *bands(y: number, way: Side): Generator<Band> {
    const { deep } = this;
    const { double, aisle } = this.rules;
    for (let b = y - this.pitch * (Math.floor((y - this.low) / this.pitch) + 1); b < this.high; b += this.pitch) {
      if (double) yield* [{ y: b, side: 1 as const }, { y: b + this.pitch, side: -1 as const }];
      else yield way > 0 ? { y: b, side: 1 } : { y: b + deep + aisle, side: -1 };
    }
  }
  /** 두 끝에 비울 만큼 */
  private ends(cut: boolean): [number, number] {
    const { aisle, cross } = this.rules;
    return cut ? [cross & 1 ? aisle : 0, cross & 2 ? aisle : 0] : [0, 0];
  }
  /** 그 줄에서 구획이 놓일 수 없는 구간들. cut = 양 끝을 비운다 */
  private blocked({ y, side }: Band, q: Shape, cut: boolean, bare = false): [number, number][] {
    const { aisle, clear } = this.rules;
    const at = raise(q.pts, y, side);
    const [left, right] = this.ends(cut);
    // 자리의 테두리에는 옆으로 늘인 꼴로: 볼록한 꼴을 가로로 민 자취도 볼록하다
    const rim = spans(this.rim, q.pts, y, side, 0, q.deep).map(([a, b]): [number, number] => [a - right, b + left]);
    const front = aisleOf(q, aisle);
    const mids = [middle(at), middle(raise(front, y, side))];
    // 걸리는 것은 끝을 비우든 말든 같다: 바로 앞에 본 줄의 것을 다시 쓴다
    if (!bare && !(this.last && this.last.y === y && this.last.side === side && this.last.q === q)) this.last = { y, side, q, list: [...spans(this.all, widened(q, clear), y, side, 0, q.deep), ...spans(this.all, front, y, side, q.deep, q.deep + aisle)] };
    const things = bare ? [] : this.last!.list.map(([a, b]): [number, number] => [a, b]);
    return shut([...rim, ...spans(this.rim, front, y, side, q.deep, q.deep + aisle), ...things], (x) => mids.map((m) => ({ x: m.x + x, y: m.y })).every((p) => within(this.rings, p) && (bare || !this.solids.some((r) => within([r], p)))));
  }
  private row(band: Band, cut: boolean): number {
    const s = this.shapes[band.side];
    return pack(this.x0, this.x1, { shape: () => s, blocked: () => this.blocked(band, s, cut) }, this.rules.back).length;
  }
  /** 줄마다의 자리와, 안쪽 줄인지 */
  private plan(y: number, way: Side): { band: Band; cut: boolean; n: number }[] {
    const { cross } = this.rules;
    const own = [...this.bands(y, way)].flatMap((band) => ((n) => (n ? [{ band, n, less: cross ? this.row(band, true) : n }] : []))(this.row(band, false)));
    return own.flatMap(({ band, n, less }, i): { band: Band; cut: boolean; n: number }[] => (!cross || !i || i === own.length - 1 ? [{ band, cut: false, n }] : less ? [{ band, cut: true, n: less }] : []));
  }
  count(y: number, way: Side): number {
    return this.plan(y, way).reduce((n, r) => n + r.n, 0);
  }
  /**
   * 놓을 줄들. 줄은 모두 한 간격으로 움직이므로, 다른 줄의 수를 따라가느라 바깥의 줄이 벽에서 조금 떠 있기도 한다.
   * 뒤가 빈 만큼, 수가 줄지 않는 한 자리의 귀가 있는 데까지 물러나 벽에 붙는다. 차로는 그만큼 넓어질 뿐이다. 수는 놓을 종류들로 센다(811차): 넓은 것을 섞으면 첫 종류로 센 수와 다르다
   */
  private settled(y: number, way: Side, kinds: (i: number) => Kind): { band: Band; cut: boolean; n: number }[] {
    const plan = this.plan(y, way);
    const count = (band: Band, cut: boolean, from: number): number => pack(this.x0, this.x1, { shape: shaper((i) => kinds(from + i), this.rules, band.side), blocked: (s) => this.blocked(band, s, cut) }, this.rules.back).length;
    let from = 0;
    /** 앞의 줄들까지 놓은 수와, 이 줄의 수 */
    const own = plan.map((r) => ((n) => ((from += n), { from: from - n, n }))(count(r.band, r.cut, from)));
    const levels = this.rings.flat().map((p) => p.y);
    const moved = new Map<number, number>();
    /** 그 줄의 뒤에 빈 만큼: 등을 맞댄 짝이 없으면 그 깊이만큼, 한 줄씩이면 뒤의 줄이 물러난 만큼 */
    const spare = ({ y: at, side }: Band): number => {
      const on = (side: Side, at: number): number => plan.findIndex((o) => o.band.side === side && Math.abs(o.band.y - at) < 1);
      if (this.rules.double && on(-side as Side, at) >= 0) return 0;
      if (!plan.some((o) => (at - o.band.y) * side > 1)) return this.pitch;
      if (this.rules.double) return this.deep;
      const back = on(side, at - side * this.pitch);
      return back < 0 ? this.pitch : moved.get(back)!;
    };
    const order = plan.map((_, i) => i);
    if (way < 0 && !this.rules.double) order.reverse();
    for (const i of order) {
      const { band, cut } = plan[i]!;
      const { from: at0, n } = own[i]!;
      const most = spare(band);
      // 귀까지 가지 못하면 뒤의 줄의 차로가 끝나는 데까지
      const to = [...levels, ...(most > 1e-6 && most < this.deep ? [band.y - band.side * most] : [])].filter((v) => (band.y - v) * band.side > 1e-6 && (band.y - v) * band.side <= most + 1e-6).sort((a, b) => (a - b) * band.side);
      const at = to.find((v) => count({ y: v, side: band.side }, cut, at0) >= n) ?? band.y;
      moved.set(i, (band.y - at) * band.side);
    }
    return plan.map((r, i) => ({ ...r, band: { y: r.band.y - r.band.side * moved.get(i)!, side: r.band.side } }));
  }
  /** 놓은 줄들에서, 걸리는 것이 없었다면 놓였을 자리 가운데 걸린 것 */
  missed(y: number, way: Side, kinds: (i: number) => Kind): Vec2[] {
    return this.settled(y, way, kinds).flatMap(({ band, cut }) => {
      const s = this.shapes[band.side];
      const real = this.blocked(band, s, cut);
      const m = middle(raise(s.pts, band.y, band.side));
      return pack(this.x0, this.x1, { shape: () => s, blocked: () => this.blocked(band, s, cut, true) }, this.rules.back).flatMap(({ x }) => (real.some(([p, r]) => x > p + 1e-6 && x < r - 1e-6) ? [this.away({ x: m.x + x, y: m.y })] : []));
    });
  }
  /** 고른 시작으로 놓는다. 끊긴 데마다 줄을 나눈다 */
  lay(y: number, way: Side, kinds: (i: number) => Kind): Put[] {
    const out: Put[] = [];
    let n = 0;
    for (const { band, cut } of this.settled(y, way, kinds)) {
      const shape = shaper((i) => kinds(n + i), this.rules, band.side);
      const list = pack(this.x0, this.x1, { shape, blocked: (s) => this.blocked(band, s, cut) }, this.rules.back);
      n += list.length;
      // 자리의 테두리가 끊은 데: 그 사이로 줄을 이으면 폭을 바꿀 때 자리 밖에 놓인다
      const base = this.shapes[band.side];
      const [left, right] = this.ends(cut);
      const rim = shut(spans(this.rim, base.pts, band.y, band.side, 0, base.deep).map(([a, b]): [number, number] => [a - right, b + left]), (x) => ((m) => within(this.rings, { x: m.x + x, y: m.y }))(middle(raise(base.pts, band.y, band.side))));
      const parts = rim.slice(1).map((r, i) => ({ from: rim[i]![1], to: r[0] + base.wide }));
      for (const p of parts) {
        const own = list.filter(({ x, s }) => x >= p.from - 1 && x + s.wide <= p.to + 1);
        if (own.length) out.push({ at: this.away({ x: p.from, y: band.y }), turn: this.turn, side: band.side, lean: this.rules.lean, long: p.to - p.from, list: own.map(({ x, s }) => ({ x: x - p.from, s })) });
      }
    }
    return out;
  }
}
/** 가로세로가 아닌 변이 있는지(그 방향으로 돌린 좌표에서) */
const edgesSlant = (rings: readonly (readonly Vec2[])[]): boolean => rings.some((r) => edgesOf(r).some(({ a, b }) => Math.min(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) > 1));
