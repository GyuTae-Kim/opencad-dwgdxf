/**
 * 굽은 선(원호)을 따라 주차 구획을 놓는 셈(PARKING — 811차). mm로만 본다. 경로 배열은 기둥에 걸리는 자리를 모르고 안쪽에서 앞머리가 겹친다. 규칙은 모두 정한 것이다
 *  - 구획은 여전히 네모다. 호에 닿는 자리의 접선을 줄로 보아 앉히고, 네모가 호를 넘지 않게 뒤로 물린다(lift): 호의 바깥에 놓으면 뒤의 변이 호에 닿고, 안에 놓으면 뒤의 두 귀가 닿는다
 *  - 이웃은 맞닿을 때까지 붙인다. 바깥에서는 뒤의 귀끼리, 안에서는 앞의 귀끼리 닿는다
 *  - 줄의 좌표는 곧은 줄과 같다: x는 호를 따라 잰 길이에서 폭의 반을 뺀 것
 *  - 걸리는 자리는 어림하지 않는다(812차): 네모를 호를 따라 돌릴 때 선 하나에 걸리고 풀리는 때는 귀나 선의 끝이 맞은편의 변에 닿는 때뿐이다. 그 때들을 모두 셈해 막힌 구간을 낸다. 열린 호에서는 그 사이를 앞에서부터 채우는 것이 가장 많다
 *  - 온 동그라미에는 처음이 없다: 막힌 구간이 끝나는 데마다 거기서 시작해 놓아 보고 가장 많은 것을 고른다. 같으면 앞의 것
 * 일의 양: 꼴의 수 × 그 높이의 고리에 든 선. 동그라미는 막힌 구간의 수 × 놓은 수만큼 더
 */
import type { Vec2 } from '../../core/model';
import type { Put, Rules, Things } from './fill';
import { edgesOf } from './fill';
import { type Kind, SKIM, type Shape, type Side, aisleOf, shapeOf, stepOf, unite, widened, within } from './row';

/** 줄이 놓인 자리. bend = 도는 가운데까지의 거리(가는 방향의 왼쪽이면 +, 오른쪽이면 -). 없거나 0이면 곧은 줄 */
export interface Seat {
  at: Vec2;
  turn: number;
  side: Side;
  bend?: number;
}
/** 줄의 좌표를 mm 좌표로(곧은 줄) */
export function toWorld({ at, turn, side }: Seat, p: Vec2): Vec2 {
  const [c, s, y] = [Math.cos(turn), Math.sin(turn), side * p.y];
  return { x: at.x + p.x * c - y * s, y: at.y + p.x * s + y * c };
}
const centreOf = ({ at, turn, bend = 0 }: Seat): Vec2 => ({ x: at.x - bend * Math.sin(turn), y: at.y + bend * Math.cos(turn) });
/** 호를 따라 s만큼 간 자리의 접선 줄 */
export function tangentAt(r: Seat, s: number): Seat {
  const { bend = 0, side } = r;
  if (!bend) return { at: toWorld(r, { x: s, y: 0 }), turn: r.turn, side };
  const c = centreOf(r);
  const turn = r.turn + s / bend;
  return { at: { x: c.x + bend * Math.sin(turn), y: c.y - bend * Math.cos(turn) }, turn, side };
}

/** 네모가 호를 넘지 않게 물릴 깊이 */
export function liftOf({ pts, wide }: Shape, bend: number, side: Side): number {
  if (!bend) return 0;
  const r = Math.abs(bend);
  const own = pts.map((p) => ({ x: p.x - wide / 2, y: p.y }));
  // 안쪽: 귀가 모두 호 안에
  if (bend * side > 0) return own.reduce((m, p) => (Math.abs(p.x) < r ? Math.max(m, r - p.y - Math.sqrt(r * r - p.x * p.x)) : m), 0);
  // 바깥: 가장 가까운 점이 호에 닿게
  const near = (lift: number): number => edgesOf(own).reduce((m, { a, b }) => {
    const [ax, ay, dx, dy] = [a.x, a.y + lift + r, b.x - a.x, b.y - a.y];
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)));
    return Math.min(m, Math.hypot(ax + dx * t, ay + dy * t));
  }, Infinity);
  let [lo, hi] = [-r, wide];
  for (let i = 0; i < 50; i++) ((m) => (near(m) < r ? (lo = m) : (hi = m)))((lo + hi) / 2);
  return Math.abs(hi) < 1e-6 ? 0 : hi;
}
const lifts = new WeakMap<Shape, Map<string, number>>();
const lift = (s: Shape, bend: number, side: Side): number => {
  let m = lifts.get(s);
  if (!m) lifts.set(s, (m = new Map()));
  const k = `${bend} ${side}`;
  let v = m.get(k);
  if (v === undefined) m.set(k, (v = liftOf(s, bend, side)));
  return v;
};
/** 줄의 x에 놓은 꼴의 점들(꼴의 좌표)을 mm 좌표로 */
export function seated(r: Seat, { x, s }: { x: number; s: Shape }, pts: readonly Vec2[]): Vec2[] {
  if (!r.bend) return pts.map((p) => toWorld(r, { x: p.x + x, y: p.y }));
  const [t, up] = [tangentAt(r, x + s.wide / 2), lift(s, r.bend, r.side)];
  return pts.map((p) => toWorld(t, { x: p.x - s.wide / 2, y: p.y + up }));
}
/** 구획 하나의 네 귀에서 도로 찾은 줄: base = 블록을 놓은 자리(첫 귀), turn = 그 자리의 줄의 방향 */
export function rowFrom(base: Vec2, turn: number, side: Side, bend: number, x: number, s: Shape): Seat {
  const first = s.pts[0]!;
  if (!bend) return ((p) => ({ at: { x: base.x - p.x, y: base.y - p.y }, turn, side }))(toWorld({ at: { x: 0, y: 0 }, turn, side }, { x: x + first.x, y: first.y }));
  const p = toWorld({ at: { x: 0, y: 0 }, turn, side }, { x: first.x - s.wide / 2, y: first.y + lift(s, bend, side) });
  const c = centreOf({ at: { x: base.x - p.x, y: base.y - p.y }, turn, side, bend });
  const t0 = turn - (x + s.wide / 2) / bend;
  return { at: { x: c.x + bend * Math.sin(t0), y: c.y - bend * Math.cos(t0) }, turn: t0, side, bend };
}

/** 볼록한 두 꼴이 떨어진 거리. 겹치면 음수(가장 얕은 쪽으로 파고든 깊이) */
export function apartBy(p: readonly Vec2[], q: readonly Vec2[]): number {
  let best = -Infinity;
  for (const ring of [p, q])
    for (const { a, b } of edgesOf(ring)) {
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      const [nx, ny] = [(b.y - a.y) / l, (a.x - b.x) / l];
      let [p0, p1, q0, q1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const v of p) ((d) => ((p0 = Math.min(p0, d)), (p1 = Math.max(p1, d))))(v.x * nx + v.y * ny);
      for (const v of q) ((d) => ((q0 = Math.min(q0, d)), (q1 = Math.max(q1, d))))(v.x * nx + v.y * ny);
      best = Math.max(best, q0 - p1, p0 - q1);
    }
  return best;
}
/** 앞의 것(a) 바로 뒤에 b를 붙일 때 두 가운데 사이의 호의 길이 */
export function arcStep(a: Shape, b: Shape, bend: number, side: Side): number {
  if (!bend) return stepOf(a, b) + (b.wide - a.wide) / 2;
  const r: Seat = { at: { x: 0, y: 0 }, turn: 0, side, bend };
  const p = seated(r, { x: -a.wide / 2, s: a }, a.pts);
  const gap = (d: number): number => apartBy(p, seated(r, { x: d - b.wide / 2, s: b }, b.pts));
  const most = Math.PI * Math.abs(bend);
  let hi = Math.min(most, (a.wide + b.wide) / 4);
  while (gap(hi) < 0 && hi < most) hi = Math.min(most, hi * 1.3);
  if (gap(hi) < 0) return Infinity;
  let lo = 0;
  for (let i = 0; i < 50; i++) ((m) => (gap(m) < 0 ? (lo = m) : (hi = m)))((lo + hi) / 2);
  return hi;
}
/** 호의 끝까지 쓸 때 꼴이 가운데에서 앞뒤로 차지하는 호의 길이 */
function reach(s: Shape, bend: number, side: Side): [number, number] {
  const c: Vec2 = { x: 0, y: bend };
  const pts = seated({ at: { x: 0, y: 0 }, turn: 0, side, bend }, { x: -s.wide / 2, s }, s.pts);
  const at = pts.map((p) => Math.atan2(p.x - c.x, (c.y - p.y) * Math.sign(bend)) * Math.abs(bend));
  return [Math.min(...at), Math.max(...at)];
}

/** 선이 볼록한 꼴의 안(SKIM만큼 줄인 것)을 지나는지 */
function cuts(ring: readonly Vec2[], a: Vec2, b: Vec2): boolean {
  let [t0, t1] = [0, 1];
  const turn = turnOf(ring);
  for (const e of edgesOf(ring)) {
    const l = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
    const [nx, ny] = [(-(e.b.y - e.a.y) * turn) / l, ((e.b.x - e.a.x) * turn) / l];
    const [da, db] = [(a.x - e.a.x) * nx + (a.y - e.a.y) * ny - SKIM, (b.x - e.a.x) * nx + (b.y - e.a.y) * ny - SKIM];
    if (da < 0 && db < 0) return false;
    if (da < 0) t0 = Math.max(t0, da / (da - db));
    else if (db < 0) t1 = Math.min(t1, da / (da - db));
  }
  return t1 > t0;
}
const turnOf = (ring: readonly Vec2[]): number => Math.sign(edgesOf(ring).reduce((n, e) => n + e.a.x * e.b.y - e.b.x * e.a.y, 0));
/** 볼록한 꼴을 SKIM만큼 안으로 줄인 것 */
function shrunk(ring: readonly Vec2[]): Vec2[] {
  const turn = turnOf(ring);
  const lines = edgesOf(ring).map(({ a, b }) => ((l) => ((n) => ({ n, d: a.x * n.x + a.y * n.y + SKIM }))({ x: (-(b.y - a.y) * turn) / l, y: ((b.x - a.x) * turn) / l }))(Math.hypot(b.x - a.x, b.y - a.y)));
  return lines.map((q, i) => ((p) => ((det) => ({ x: (p.d * q.n.y - q.d * p.n.y) / det, y: (p.n.x * q.d - q.n.x * p.d) / det }))(p.n.x * q.n.y - q.n.x * p.n.y))(lines[(i || lines.length) - 1]!));
}
const middle = (l: readonly Vec2[]): Vec2 => ({ x: l.reduce((n, p) => n + p.x, 0) / l.length, y: l.reduce((n, p) => n + p.y, 0) / l.length });

/** 가운데(0점)에서 r만큼 떨어진 점이 선분에 놓이는 데들의 각 */
function onRadius(a: Vec2, b: Vec2, r: number): number[] {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const l2 = dx * dx + dy * dy;
  const h = (a.x * dx + a.y * dy) / l2;
  const q = h * h - (a.x * a.x + a.y * a.y - r * r) / l2;
  if (!(q >= 0)) return [];
  return [-h - Math.sqrt(q), -h + Math.sqrt(q)].filter((t) => t >= -1e-9 && t <= 1 + 1e-9).map((t) => Math.atan2(a.y + dy * t, a.x + dx * t));
}
const TURN = 2 * Math.PI;
const lap = (t: number): number => ((t % TURN) + TURN) % TURN;
/**
 * 볼록한 꼴(0점을 가운데로 도는 것)이 선들에 걸리는 각의 열린 구간들. 시작은 한 바퀴 안이고 끝은 넘을 수 있다
 * own = 따라 놓는 호 자신의 선: 네모의 뒤(rear 쪽)에 놓인 것은 걸리는 것이 아니다
 */
function shutBy(ring: readonly Vec2[], segs: readonly { a: Vec2; b: Vec2; own?: boolean }[], rear: Vec2): [number, number][] {
  const small = shrunk(ring);
  const edges = edgesOf(small);
  const far = small.reduce((m, p) => Math.max(m, Math.hypot(p.x, p.y)), 0);
  const near = within([small], { x: 0, y: 0 }) ? 0 : edges.reduce((m, { a, b }) => Math.min(m, gapTo(a, b)), Infinity);
  const out: [number, number][] = [];
  for (const { a, b, own } of segs) {
    if (gapTo(a, b) > far || Math.max(Math.hypot(a.x, a.y), Math.hypot(b.x, b.y)) < near || (a.x === b.x && a.y === b.y)) continue;
    const at: number[] = [];
    for (const p of [a, b]) ((r, t) => edges.forEach((e) => at.push(...onRadius(e.a, e.b, r).map((s) => lap(t - s)))))(Math.hypot(p.x, p.y), Math.atan2(p.y, p.x));
    for (const v of small) at.push(...onRadius(a, b, Math.hypot(v.x, v.y)).map((t) => lap(t - Math.atan2(v.y, v.x))));
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const back = Math.atan2(m.y, m.x) - Math.atan2(rear.y, rear.x);
    if (own) at.push(lap(back - Math.PI / 2), lap(back + Math.PI / 2));
    at.sort((p, q) => p - q);
    /** 꼴을 돌리는 대신 선을 거꾸로 돌려 본다 */
    const hit = (t: number): boolean => {
      if (own && Math.cos(back - t) > 0) return false;
      const [c, s] = [Math.cos(t), Math.sin(t)];
      return cuts(ring, { x: a.x * c + a.y * s, y: a.y * c - a.x * s }, { x: b.x * c + b.y * s, y: b.y * c - b.x * s });
    };
    if (!at.length) {
      if (hit(0)) out.push([-1, TURN + 1]);
      continue;
    }
    // 잇달아 걸리는 토막은 하나다: 사이의 점을 빈 자리로 남기지 않는다. 한 바퀴를 돌아 처음과 이어진 것도(818차)
    const list: [number, number][] = [];
    for (let i = 0; i < at.length; i++) {
      const [p, q] = [at[i]!, at[i + 1] ?? at[0]! + TURN];
      if (q - p <= 1e-12 || !hit((p + q) / 2)) continue;
      const last = list.at(-1);
      if (last && p - last[1] <= 1e-12) last[1] = q;
      else list.push([p, q]);
    }
    const [first, last] = [list[0], list.at(-1)];
    if (first && last && last[1] - TURN >= first[0] - 1e-12) {
      if (first === last) [first[0], first[1]] = [first[0] - 1, first[1] + 1];
      else [last[1], list[0]] = [first[1] + TURN, last];
    }
    for (const x of new Set(list)) out.push(x);
  }
  return out;
}
/** 0점에서 선분까지 */
const gapTo = (a: Vec2, b: Vec2): number => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + dx * t, a.y + dy * t);
};

/** 호를 따라 한 줄. long = 호의 길이. 곧은 줄의 alongLine과 같은 것을 준다. 온 동그라미는 시작한 데가 0점이 되게 돌린 줄이고, moved가 그 만큼이다 */
export function alongArc(row: Seat & { bend: number }, long: number, kinds: (i: number) => Kind, rules: Rules, things: Things): Put & { bend: number; moved: number; missed: { x: number; s: Shape }[] } {
  const { side, bend } = row;
  const c = centreOf(row);
  const [r, dir] = [Math.abs(bend), rules.back ? -1 : 1];
  const home = (p: Vec2): Vec2 => ({ x: p.x - c.x, y: p.y - c.y });
  const round = TURN * r;
  const whole = Math.abs(long - round) < 1;
  // 따라 놓는 호 자신은 걸리는 것이 아니다: 두 끝이 그 호에 놓인 선. 많이 도는 호의 맞은편은 걸린다
  const onArc = (p: Vec2): boolean => Math.abs(Math.hypot(p.x, p.y) - r) < 1;
  const solids = things.solids.map((l) => l.map(home));
  const lanes = (things.lanes ?? []).map((l) => l.map(home));
  const segs = [...things.segs.map((s) => ({ a: home(s.a), b: home(s.b) })), ...solids.flatMap(edgesOf)].map((s) => ({ ...s, own: onArc(s.a) && onArc(s.b) }));
  const laneSegs = lanes.flatMap(edgesOf);
  const seat: Seat = { at: home(row.at), turn: row.turn, side, bend };
  const laid = (at: number, s: Shape): { ring: Vec2[]; lane: Vec2[] | null; wide: Vec2[] } => {
    const x = { x: at - s.wide / 2, s };
    return { ring: seated(seat, x, s.pts), lane: rules.aisle > 0 ? seated(seat, x, aisleOf(s, rules.aisle)) : null, wide: seated(seat, x, widened(s, rules.clear)) };
  };
  /** 꼴마다 막힌 구간들(호의 길이). 한 바퀴 앞뒤의 것까지 */
  const shut = new Map<Shape, [number, number][]>();
  const shutOf = (s: Shape): [number, number][] => {
    let l = shut.get(s);
    if (l) return l;
    const { ring, lane, wide } = laid(0, s);
    const spread = (list: [number, number][]): [number, number][] => unite([-1, 0, 1, 2].flatMap((k) => list.map(([a, b]): [number, number] => [a + k * round, b + k * round])));
    // 오른쪽으로 도는 줄은 각이 거꾸로 간다
    const all = spread([...shutBy(wide, segs, seat.at), ...(lane ? shutBy(lane, segs, seat.at) : []), ...shutBy(ring, laneSegs, seat.at)].map(([a, b]): [number, number] => (bend > 0 ? [a * r, b * r] : [-b * r, -a * r])));
    // 막힌 구간들 사이가 통째로 피할 자리 안이면 거기도 막혔다
    const inside = (t: number): boolean => {
      const [co, si] = [Math.cos(t / bend), Math.sin(t / bend)];
      const at = (l: readonly Vec2[]): Vec2 => ((p) => ({ x: p.x * co - p.y * si, y: p.x * si + p.y * co }))(middle(l));
      return [...solids, ...lanes].some((q) => within([q], at(ring))) || (!!lane && solids.some((q) => within([q], at(lane))));
    };
    const gaps = all.length ? all.slice(1).map(([a], i): [number, number] => [all[i]![1], a]) : [[-round, 3 * round] as [number, number]];
    shut.set(s, (l = unite([...all, ...gaps.filter(([a, b]) => b - a > 1e-6 && inside((a + b) / 2)).map(([a, b]): [number, number] => [a - 1e-4, b + 1e-4])])));
    return l;
  };
  const steps = new Map<Shape, Map<Shape, number>>();
  const step = (a: Shape, b: Shape): number => {
    let m = steps.get(a);
    if (!m) steps.set(a, (m = new Map()));
    let v = m.get(b);
    if (v === undefined) m.set(b, (v = arcStep(a, b, bend, side)));
    return v;
  };
  /** 다음 것과의 거리. 놓는 쪽으로 */
  const after = (a: Shape, b: Shape): number => (dir > 0 ? step(a, b) : step(b, a));
  const made = new Map<Kind, Shape>();
  const shape = (i: number): Shape => ((k) => made.get(k) ?? (made.set(k, shapeOf(k, rules, side)), made.get(k)!))(kinds(i));
  /** 그 자리나, 놓는 쪽으로 막히지 않은 첫 자리 */
  const freeFrom = (at: number, s: Shape): number => {
    for (const [a, b] of dir > 0 ? shutOf(s) : [...shutOf(s)].reverse()) if (at > a + 1e-6 && at < b - 1e-6) at = dir > 0 ? b : a;
    return at;
  };
  const run = (free: boolean, from: number | null): { x: number; s: Shape }[] => {
    const list: { x: number; s: Shape }[] = [];
    const done: { ring: Vec2[]; lane: Vec2[] | null }[] = [];
    const crowd = (at: number, s: Shape): boolean => {
      const { ring, lane } = laid(at, s);
      return done.some((d) => apartBy(ring, d.ring) < -SKIM || (d.lane && apartBy(ring, d.lane) < -SKIM) || (lane && apartBy(lane, d.ring) < -SKIM));
    };
    let [at, last, start]: [number, Shape | null, number] = [0, null, 0];
    for (let i = 0; i < 1e5; i++) {
      const s = shape(i);
      const [lo, hi] = reach(s, bend, side);
      at = last ? at + dir * after(last, s) : (from ?? (dir > 0 ? -lo : long - hi));
      // 온 동그라미에서는 처음 놓은 것에 닿을 때까지
      const out = (v: number): boolean => (last && whole ? (v - start) * dir + after(s, shape(0)) > round + 1e-6 : from !== null ? false : dir > 0 ? v + hi > long + 1e-6 : v + lo < -1e-6);
      if (!Number.isFinite(at) || out(at)) return list;
      if (!free) {
        at = freeFrom(at, s);
        // 앞의 것의 차로에 걸리거나, 많이 도는 호의 안쪽에서 맞은편과 만난다
        while (!out(at) && crowd(at, s)) at = freeFrom(at + 10 * dir, s);
        if (out(at) || (!last && whole && Math.abs(at - (from ?? at)) >= round)) return list;
      }
      if (!last) start = at;
      list.push({ x: at - s.wide / 2, s });
      if (!free) done.push(laid(at, s));
      last = s;
    }
    return list;
  };
  let [from, list]: [number | null, { x: number; s: Shape }[]] = [null, run(false, null)];
  if (whole && list.length) {
    // 어느 하나는 막힌 구간의 끝에 붙어 있다: 그것이 몇째인지에 따라 처음의 자리가 정해진다
    const ends = new Map<number, number>();
    const seen: Shape[] = [];
    let before = 0;
    for (let i = 0; i < list.length; i++) {
      const s = shape(i);
      if (i) before += after(shape(i - 1), s);
      if (seen.includes(s) && shape(i - 1) === s) continue;
      seen.push(s);
      for (const [a, b] of shutOf(s)) ((v) => v >= 0 && v < round && ends.set(Math.round(v * 100), v))((((dir > 0 ? b : a) - dir * before) % round + round) % round);
    }
    for (const v of ends.values()) ((l) => l.length > list.length && ([from, list] = [v, l]))(run(false, v));
  }
  const missed = run(true, from).filter(({ x, s }) => ((v) => shutOf(s).some(([a, b]) => v > a + 1e-6 && v < b - 1e-6))(x + s.wide / 2));
  // 시작을 옮긴 동그라미는 거기를 0점으로
  const moved = from === null ? 0 : ((x) => (dir > 0 ? x : x + list[0]!.s.wide - long))(list[0]!.x);
  const base = from === null ? { at: row.at, turn: row.turn } : tangentAt(row, moved);
  const own = (l: { x: number; s: Shape }[]): { x: number; s: Shape }[] => (moved ? l.map(({ x, s }) => ({ x: x - moved, s })) : l);
  return { at: base.at, turn: base.turn, side, bend, lean: rules.lean, long, list: own(list), missed: own(missed), moved };
}
