/**
 * 굽은 선(원호)을 따라 주차 구획을 놓는 셈(PARKING — 811차). mm로만 본다. 경로 배열은 기둥에 걸리는 자리를 모르고 안쪽에서 앞머리가 겹친다. 규칙은 모두 정한 것이다
 *  - 구획은 여전히 네모다. 호에 닿는 자리의 접선을 줄로 보아 앉히고, 네모가 호를 넘지 않게 뒤로 물린다(lift): 호의 바깥에 놓으면 뒤의 변이 호에 닿고, 안에 놓으면 뒤의 두 귀가 닿는다
 *  - 이웃은 맞닿을 때까지 붙인다. 바깥에서는 뒤의 귀끼리, 안에서는 앞의 귀끼리 닿는다
 *  - 줄의 좌표는 곧은 줄과 같다: x는 호를 따라 잰 길이에서 폭의 반을 뺀 것. 걸리는 자리는 10 mm씩 밀어 보고, 풀린 데를 반씩 좁혀 찾는다
 * 일의 양: 놓은 수 × 곁에 든 선, 걸린 데에서는 밀어 본 수만큼 더
 */
import type { Vec2 } from '../../core/model';
import type { Put, Rules, Things } from './fill';
import { edgesOf } from './fill';
import { Cells } from './find';
import { type Kind, SKIM, type Shape, type Side, aisleOf, around, shapeOf, stepOf, widened, within } from './row';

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
  const turn = Math.sign(edgesOf(ring).reduce((n, e) => n + e.a.x * e.b.y - e.b.x * e.a.y, 0));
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
const middle = (l: readonly Vec2[]): Vec2 => ({ x: l.reduce((n, p) => n + p.x, 0) / l.length, y: l.reduce((n, p) => n + p.y, 0) / l.length });

/** 호를 따라 한 줄. long = 호의 길이. 곧은 줄의 alongLine과 같은 것을 준다 */
export function alongArc(row: Seat & { bend: number }, long: number, kinds: (i: number) => Kind, rules: Rules, things: Things): Put & { bend: number; missed: { x: number; s: Shape }[] } {
  const { side, bend } = row;
  const c = centreOf(row);
  const [r, dir] = [Math.abs(bend), rules.back ? -1 : 1];
  // 따라 놓는 호 자신은 걸리는 것이 아니다: 두 끝이 그 호에 놓인 선. 많이 도는 호의 맞은편은 걸린다
  const onArc = (p: Vec2): boolean => Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - r) < 1;
  const segs = [...things.segs, ...things.solids.flatMap(edgesOf)];
  const base = segs.map((s) => onArc(s.a) && onArc(s.b));
  const cells = new Cells(3000);
  segs.forEach((s, i) => cells.put(i, s.a, s.b));
  const lanes = things.lanes ?? [];
  const done: { ring: Vec2[]; lane: Vec2[] | null }[] = [];
  const hits = (ring: readonly Vec2[], back: Vec2): boolean => {
    const near = ({ a, b }: { a: Vec2; b: Vec2 }): boolean => ((a.x + b.x) / 2 - c.x) * (back.x - c.x) + ((a.y + b.y) / 2 - c.y) * (back.y - c.y) > 0;
    for (const i of cells.near(...around(ring))) if (!(base[i] && near(segs[i]!)) && cuts(ring, segs[i]!.a, segs[i]!.b)) return true;
    const m = middle(ring);
    return things.solids.some((s) => within([s], m));
  };
  const laid = (at: number, s: Shape): { ring: Vec2[]; lane: Vec2[] | null; wide: Vec2[] } => {
    const x = { x: at - s.wide / 2, s };
    return { ring: seated(row, x, s.pts), lane: rules.aisle > 0 ? seated(row, x, aisleOf(s, rules.aisle)) : null, wide: seated(row, x, widened(s, rules.clear)) };
  };
  const blocked = (at: number, s: Shape, own: boolean): boolean => {
    const { ring, lane, wide } = laid(at, s);
    const back = tangentAt(row, at).at;
    if (hits(wide, back) || (lane && hits(lane, back)) || lanes.some((l) => apartBy(ring, l) < -SKIM)) return true;
    // 많이 도는 호의 안쪽에서는 맞은편과도 만난다
    return own && done.some((d) => apartBy(ring, d.ring) < -SKIM || (d.lane && apartBy(ring, d.lane) < -SKIM) || (lane && apartBy(lane, d.ring) < -SKIM));
  };
  const made = new Map<Kind, Shape>();
  const shape = (i: number): Shape => ((k) => made.get(k) ?? (made.set(k, shapeOf(k, rules, side)), made.get(k)!))(kinds(i));
  const run = (free: boolean): { x: number; s: Shape }[] => {
    const list: { x: number; s: Shape }[] = [];
    done.length = 0;
    let [at, last]: [number, Shape | null] = [0, null];
    for (let i = 0; i < 1e5; i++) {
      const s = shape(i);
      const [lo, hi] = reach(s, bend, side);
      at = last ? at + dir * (dir > 0 ? arcStep(last, s, bend, side) : arcStep(s, last, bend, side)) : dir > 0 ? -lo : long - hi;
      const out = (v: number): boolean => (dir > 0 ? v + hi > long + 1e-6 : v + lo < -1e-6);
      if (!Number.isFinite(at) || out(at)) return list;
      if (!free && blocked(at, s, true)) {
        let bad = at;
        for (at += 10 * dir; !out(at) && blocked(at, s, true); at += 10 * dir) bad = at;
        // 호의 끝에 꼭 맞는 자리까지 본다
        if (out(at)) at = dir > 0 ? long - hi : -lo;
        if (blocked(at, s, true) || (at - bad) * dir < 0) return list;
        for (let k = 0; k < 24; k++) ((m) => (blocked(m, s, true) ? (bad = m) : (at = m)))((bad + at) / 2);
      }
      list.push({ x: at - s.wide / 2, s });
      if (!free) done.push(laid(at, s));
      last = s;
    }
    return list;
  };
  const list = run(false);
  return { at: row.at, turn: row.turn, side, bend, lean: rules.lean, long, list, missed: run(true).filter(({ x, s }) => blocked(x + s.wide / 2, s, false)) };
}
