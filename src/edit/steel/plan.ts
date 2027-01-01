/**
 * 철골 평면과 입면에서 부재 읽기(STEELQTY — 831차). mm로만 본다. 화면을 모른다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 부재 = 철골의 도면층에 그린 선. 한 줄로 그렸으면 그 선이 가운데 줄이고, 두 줄로 그렸으면 사이가 적힌 규격의 플랜지 폭과 같은 두 줄의 가운데 줄이다(사이의 웨브와 가운데 줄은 그 부재의 것이다). 겹쳐 그린 것은 한 번만
 *  - 한 부재는 기둥에서 기둥까지다(cut). 기둥을 지나 이어진 것으로 볼 수도 있다(run). 다른 부재를 지나간 줄은 끊지 않는다: 가로지르기만 한 가새와, 큰 보 위를 지나는 작은 보는 하나다
 *  - 끝: 앞의 reach 안에 기둥이나 다른 부재가 있으면 거기 닿은 것이다. 도면은 보기 좋게 조금 떼어 그린다. heart = 받치는 것의 심까지, face = 기둥의 겉과 받치는 보의 웨브까지. 아무것도 없으면 그린 데까지이고, 한 줄에 놓인 다음 부재가 가까우면 그 사이의 가운데까지다
 *  - 글을 줄의 가운데에 적느라 끊은 선은 이어진 것이다
 *  - 부호와 부재: 지시선이 있으면 그 끝, 없으면 글과 나란한 가장 가까운 것. 나란하지 않은 것은 글자 높이의 1.5배만큼 더 멀다. 둘이 비슷하게 가까우면 고르지 않는다. 한 부재에 다른 부호가 둘이면 그 사이에서 만나는 부재가 하나일 때만 거기서 나눈다
 *  - 부호가 없는 부재와 부재를 찾지 못한 부호는 세지 않고 자리를 준다
 * 일의 양: 선마다 둘레의 칸에 든 선, 부재마다 그 줄에 걸친 기둥
 */
import type { Vec2 } from '../../core/model';
import { within } from '../frame/plan';
import { Grid, add, boxGap, cross, dot, far, mid, sub, toSeg, unit } from '../runs/plane';

export interface Stroke {
  a: Vec2;
  b: Vec2;
  layer: string;
  on: string;
}
export interface Bow {
  pts: Vec2[];
  c: Vec2;
  r: number;
  /** 호의 길이 */
  long: number;
  layer: string;
  on: string;
}
export interface Shape {
  /** 겉을 따라 도는 점들. 묶어 그린 것이면 볼록한 겉 */
  ring: Vec2[];
  c: Vec2;
  /** 도면층이나 블록의 이름이 기둥이라고 말한다 */
  sure: boolean;
  layer: string;
  on: string[];
}
export interface Sign {
  /** 부른 쪽의 차례 */
  id: number;
  name: string;
  c: Vec2;
  h: number;
  ring: readonly Vec2[];
  dir: number;
  tips: readonly Vec2[];
  /** 기둥의 부호 */
  post: boolean;
  /** 두 줄로 그렸을 때의 사이들 */
  wide: readonly number[];
  /** 웨브의 두께(mm). 모르면 0 */
  web: number;
}
export interface Opts {
  joint: 'heart' | 'face';
  through: 'cut' | 'run';
  pair: boolean;
  reach: number;
  /** 일람표에 있는 규격들의 플랜지 폭: 부호가 없는 두 줄도 하나로 본다 */
  wide: readonly number[];
}
export type Stop = 'post' | 'beam' | 'free';
export interface Member {
  /** 가운데 줄의 두 끝(셈한 자리)과, 굽은 것이면 점들 */
  a: Vec2;
  b: Vec2;
  pts: Vec2[] | null;
  /** 평면의 길이(mm) */
  long: number;
  ends: [Stop, Stop];
  /** 부호의 차례들. 비었으면 부호가 없다 */
  signs: number[];
  name: string;
  /** 두 줄로 그렸으면 그 사이의 반 */
  half: number;
  on: string[];
}
export interface Post {
  /** 부호의 차례. 없으면 -1 */
  sign: number;
  name: string;
  c: Vec2;
  ring: Vec2[];
  on: string[];
}
export type Bad = 'none' | 'many' | 'twin';
export interface SteelRead {
  members: Member[];
  posts: Post[];
  bad: { sign: number; why: Bad; at: Vec2 }[];
  /** 두 줄을 하나로 본 부재의 수, 겹쳐 그려 한 번만 센 길이(mm), 받치는 데까지 늘인 끝의 수 */
  folded: number;
  twice: number;
  grown: number;
}

/** 한 줄 · 이어진 것으로 보는 거리, 이보다 짧은 것은 부재가 아님, 한 줄에 놓인 것끼리 묶는 틈(mm) */
const [SAME, TOUCH, LEAST, CHAIN] = [3, 6, 150, 3000];
/** 두 줄로 그린 보의 옆에 다른 보가 붙어 끊긴 입 */
const MOUTH = 700;
type Runs = [number, number][];
const joined = (l: readonly (readonly [number, number])[], tol = TOUCH): Runs => {
  const out: Runs = [];
  for (const [a, b] of [...l].sort((p, q) => p[0] - q[0])) ((last) => (last && a <= last[1] + tol ? void (last[1] = Math.max(last[1], b)) : void out.push([a, b])))(out.at(-1));
  return out;
};
const minus = (l: Runs, cut: readonly (readonly [number, number])[]): Runs => cut.reduce<Runs>((m, [x, y]) => m.flatMap(([a, b]): Runs => (y <= a || x >= b ? [[a, b]] : ([[a, x], [y, b]] as Runs).filter(([p, q]) => q - p > 1e-6))), l);
const total = (l: Runs): number => l.reduce((n, [a, b]) => n + b - a, 0);

/** 한 줄에 놓인 것들 */
interface Strip {
  o: Vec2;
  u: Vec2;
  half: number;
  bits: Runs;
  from: { a: number; b: number; on: string }[];
}
const at = (s: Pick<Strip, 'o' | 'u'>, t: number): Vec2 => add(s.o, s.u, t);
const alongOf = (s: Pick<Strip, 'o' | 'u'>, p: Vec2): number => dot(s.u, sub(p, s.o));

function stripsOf(list: readonly Stroke[], tell: (twice: number) => void): Strip[] {
  const grid = new Grid<number>(2000);
  const lines = list.filter((l) => far(l.a, l.b) > 1);
  lines.forEach((l, i) => grid.put(i, l.a, l.b));
  const up = lines.map((_, i) => i);
  const top = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  lines.forEach((l, i) => {
    const u = unit(sub(l.b, l.a));
    const long = far(l.a, l.b);
    // 기둥에서 끊긴 다음 칸까지
    for (const j of grid.near(add(l.a, u, -CHAIN), add(l.b, u, CHAIN))) {
      if (j <= i || top(i) === top(j)) continue;
      const m = lines[j]!;
      const [x, y] = [sub(m.a, l.a), sub(m.b, l.a)];
      const own = far(m.a, m.b);
      // 짧은 것의 방향은 못 믿으니 긴 것의 줄에서 잰다
      const [v, p, q] = own > long ? [unit(sub(m.b, m.a)), sub(l.a, m.a), sub(l.b, m.a)] : [u, x, y];
      if (Math.abs(cross(v, p)) > SAME || Math.abs(cross(v, q)) > SAME) continue;
      const [s, t] = [dot(u, x), dot(u, y)];
      if (Math.max(0, Math.min(s, t)) - Math.min(long, Math.max(s, t)) <= CHAIN) up[top(j)] = top(i);
    }
  });
  const groups = new Map<number, Stroke[]>();
  lines.forEach((l, i) => ((k) => ((g) => (g ? void g.push(l) : void groups.set(k, [l])))(groups.get(k)))(top(i)));
  return [...groups.values()].map((g): Strip => {
    const base = g.reduce((m, l) => (far(l.a, l.b) > far(m.a, m.b) ? l : m));
    // 줄의 방향은 맨 양 끝에서 잰다: 선 하나의 끝이 0.5 mm 어긋난 것이 여러 칸 너머에서는 몇 mm가 된다
    const along = ((v) => g.flatMap((l) => [l.a, l.b]).map((p) => ({ p, t: dot(v, sub(p, base.a)) })))(unit(sub(base.b, base.a)));
    const [lo, hi] = [along.reduce((m, x) => (x.t < m.t ? x : m)).p, along.reduce((m, x) => (x.t > m.t ? x : m)).p];
    const s = { o: lo, u: unit(sub(hi, lo)) };
    const from = g.map((l) => ((p, q) => ({ a: Math.min(p, q), b: Math.max(p, q), on: l.on }))(alongOf(s, l.a), alongOf(s, l.b)));
    const bits = joined(from.map((f) => [f.a, f.b] as const));
    tell(Math.max(0, from.reduce((n, f) => n + f.b - f.a, 0) - total(bits)));
    return { ...s, half: 0, bits, from };
  });
}

/** 두 줄의 끝을 이은 마구리를 뺀다: 길이가 플랜지의 폭이고 두 끝에서 더 긴 선이 직각으로 시작한다. 두면 옆에 선 부재의 변과 한 줄로 이어져 그 끝을 늘인다 */
function uncapped(list: readonly Stroke[], wide: readonly number[]): Stroke[] {
  if (!wide.length) return [...list];
  const ends = new Grid<Stroke>(200);
  for (const l of list) (ends.put(l, l.a, l.a), ends.put(l, l.b, l.b));
  return list.filter((l) => {
    const long = far(l.a, l.b);
    if (!wide.some((w) => Math.abs(w - long) <= Math.max(3, 0.01 * w))) return true;
    const u = unit(sub(l.b, l.a));
    return ![l.a, l.b].every((p) => [...ends.near(p, p)].some((o) => o !== l && far(o.a, o.b) > long && Math.min(far(o.a, p), far(o.b, p)) <= TOUCH && Math.abs(dot(u, unit(sub(o.b, o.a)))) < 0.1));
  });
}
/** 두 줄로 그린 것을 가운데 줄 하나로. wide = 도면에 적힌 규격들의 플랜지 폭 */
function folded(strips: Strip[], wide: readonly number[]): { strips: Strip[]; n: number } {
  const most = wide.reduce((m, w) => Math.max(m, w), 0);
  if (!most) return { strips, n: 0 };
  const grid = new Grid<number>(Math.max(500, 1.2 * most));
  strips.forEach((s, i) => s.bits.forEach(([a, b]) => grid.put(i, at(s, a), at(s, b))));
  interface Pair { i: number; j: number; d: number; off: number; way: number; over: Runs; near: { k: number; v: number }[] }
  const pairs: Pair[] = [];
  /** j의 구간을 i의 줄에서 */
  const shown = (i: number, j: number, bits: Runs): Runs => bits.map(([a, b]) => ((p, q): [number, number] => [Math.min(p, q), Math.max(p, q)])(alongOf(strips[i]!, at(strips[j]!, a)), alongOf(strips[i]!, at(strips[j]!, b))));
  strips.forEach((s, i) => {
    const seen = new Set(s.bits.flatMap(([a, b]) => [...grid.near(at(s, a), at(s, b))]));
    for (const j of seen) {
      const t = strips[j]!;
      if (j <= i || Math.abs(cross(s.u, t.u)) > 0.004) continue;
      const v = cross(s.u, sub(at(t, t.bits[0]![0]), s.o));
      const d = Math.abs(v);
      const off = wide.reduce((m, w) => Math.min(m, Math.abs(w - d) / Math.max(3, 0.01 * w)), Infinity);
      if (off > 1) continue;
      const [x, y] = [joined(s.bits, MOUTH), joined(shown(i, j, t.bits), MOUTH)];
      const over = x.flatMap(([a, b]) => y.flatMap(([p, q]): Runs => ((m, n) => (n - m > Math.max(LEAST, 2 * d) ? [[m, n]] : []))(Math.max(a, p), Math.min(b, q))));
      if (over.length) pairs.push({ i, j, d, off, way: Math.sign(v), over, near: [...seen].filter((k) => k !== i && k !== j && Math.abs(cross(s.u, strips[k]!.u)) < 0.004).map((k) => ({ k, v: cross(s.u, sub(at(strips[k]!, strips[k]!.bits[0]![0]), s.o)) * Math.sign(v) })).filter((x) => x.v > SAME && x.v < d - SAME) });
    }
  });
  const used = strips.map((): Runs => []);
  const out: Strip[] = [];
  let n = 0;
  const central = (p: Pair): Pair['near'] => p.near.filter((x) => Math.abs(x.v - p.d / 2) < 0.2 * p.d);
  /** 그 구간의 반 넘게 놓였는지: 한 줄에 놓인 다른 칸의 것은 아니다 */
  const spans = (p: Pair, k: number, over: Runs): boolean => total(minus(over, shown(p.i, k, strips[k]!.bits))) < 0.5 * total(over);
  /** 가운데 줄이 한 칸에라도 온전히 그려졌으면(여러 칸이 이어진 줄에서 한 칸에만 그리기도 한다) 2, 이웃 칸까지 이어진 줄이 가운데를 지나면 1 */
  const marked = new Map(pairs.map((p) => [p, central(p).some((x) => shown(p.i, x.k, strips[x.k]!.bits).some(([a, b]) => b - a > 2 * p.d && p.over.some(([x0, x1]) => a > x0 - p.d && b < x1 + p.d))) ? 2 : +central(p).some((x) => p.over.some((o) => spans(p, x.k, [o])))]));
  // 가운데 줄이 그려진 둘이 먼저다: 변과 가운데 줄의 사이가 다른 규격의 폭일 수 있다
  for (const p of pairs.sort((a, b) => marked.get(b)! - marked.get(a)! || Math.round(a.off * 4) - Math.round(b.off * 4) || total(b.over) - total(a.over))) {
    const [s, t] = [strips[p.i]!, strips[p.j]!];
    const { near } = p;
    const centre = central(p);
    const bits: Runs = [];
    for (const [a, b] of p.over) {
      const hit = (l: Runs): boolean => total(minus([[a, b]], l)) < 0.5 * (b - a);
      if (hit(used[p.i]!) || hit(shown(p.i, p.j, used[p.j]!))) continue;
      // 사이에 가운데 줄이 아닌 나란한 것이 지나면 두 줄은 짝이 아니다
      if (near.some((x) => !centre.includes(x) && spans(p, x.k, [[a, b]]))) continue;
      // 비스듬히 만난 끝은 한 줄이 조금 더 길다
      const ends = [...s.bits, ...shown(p.i, p.j, t.bits)];
      const lo = ends.reduce((m, [x, y]) => (x < m && y > a && x >= a - 1.5 * p.d ? x : m), a);
      const hi = ends.reduce((m, [x, y]) => (y > m && x < b && y <= b + 1.5 * p.d ? y : m), b);
      bits.push([lo, hi]);
    }
    if (!bits.length) continue;
    const away = { x: -s.u.y * p.way, y: s.u.x * p.way };
    const from = [p.i, p.j, ...centre.map((x) => x.k)].flatMap((k) => strips[k]!.from.flatMap((f) => shown(p.i, k, [[f.a, f.b]]).map(([a, b]) => ({ a, b, on: f.on }))).filter((f) => bits.some(([a, b]) => f.b > a && f.a < b)));
    // 두 줄이 모두 끊긴 데는 다음 부재와의 사이다
    const both = joined([...s.bits, ...shown(p.i, p.j, t.bits)]).flatMap(([x, y]) => bits.flatMap(([a, b]): Runs => (Math.min(y, b) - Math.max(x, a) > TOUCH ? [[Math.max(x, a), Math.min(y, b)]] : [])));
    n += both.length;
    out.push({ o: add(s.o, away, p.d / 2), u: s.u, half: p.d / 2, bits: joined(both), from });
    used[p.i]!.push(...bits);
    for (const k of [p.j, ...centre.map((x) => x.k)]) used[k]!.push(...bits.map(([a, b]): [number, number] => ((x, y) => [Math.min(x, y), Math.max(x, y)] as [number, number])(alongOf(strips[k]!, at(s, a)), alongOf(strips[k]!, at(s, b)))));
  }
  // 나란히 놓인 두 부재의 마구리끼리도 폭만큼 떨어졌으면 짝으로 보인다: 더 긴 것의 폭 안이나 그 끝과 끝 사이에 든 짧은 것은 부재가 아니다
  const inside = (f: Strip, p: Vec2, slack: number): boolean => Math.abs(cross(f.u, sub(p, f.o))) <= f.half + TOUCH && f.bits.some(([x, y]) => alongOf(f, p) >= x - slack && alongOf(f, p) <= y + slack);
  const real = out.flatMap((s): Strip[] => {
    const bits = s.bits.filter(([a, b]) => b - a > 1.1 * most + TOUCH || !out.some((f) => f !== s && Math.abs(cross(f.u, s.u)) > 0.9 && [a, b].every((t) => inside(f, at(s, t), s.half + TOUCH))));
    return bits.length ? [{ ...s, bits }] : [];
  });
  // 남은 토막: 접은 것의 마구리는 부재가 아니다
  const rest = strips.flatMap((s, i): Strip[] => {
    const bits = used[i]!.length ? minus(s.bits, used[i]!).filter(([a, b]) => b - a > Math.max(LEAST, 2 * TOUCH)) : s.bits;
    const own = bits.filter(([a, b]) => b - a > 1.1 * most + TOUCH || !real.some((f) => [a, b].every((t) => inside(f, at(s, t), TOUCH))));
    return own.length ? [{ ...s, bits: own }] : [];
  });
  return { strips: [...real, ...rest], n };
}

/** 줄이 겉의 안을 지나는 구간. 지나지 않으면 null */
function through(s: Strip, ring: readonly Vec2[]): [number, number] | null {
  const ts: number[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const [p, q] = [cross(s.u, sub(a, s.o)), cross(s.u, sub(b, s.o))];
    if (p > 0 !== q > 0) ts.push(alongOf(s, a) + ((alongOf(s, b) - alongOf(s, a)) * p) / (p - q));
  });
  return ts.length ? [ts.reduce((m, v) => Math.min(m, v)), ts.reduce((m, v) => Math.max(m, v))] : null;
}
interface Hold {
  post: number;
  p: number;
  q: number;
  s: number;
}
interface Span {
  strip: number;
  /** 그린 구간과 두 끝의 받침: 심의 자리, 기둥의 겉이나 받치는 줄 */
  a: number;
  b: number;
  ends: [End, End];
  bow: Bow | null;
}
interface End {
  stop: Stop;
  heart: number;
  /** 기둥의 겉. 부재가 받치면 그 줄과 만나는 각(사인) */
  face: number;
  by: number;
  sin: number;
}

export function readSteel(strokes: readonly Stroke[], bows: readonly Bow[], shapes: readonly Shape[], signs: readonly Sign[], opt: Opts): SteelRead {
  const out: SteelRead = { members: [], posts: [], bad: [], folded: 0, twice: 0, grown: 0 };
  // --- 기둥 -----------------------------------------------------------------------------
  const spots = new Grid<number>(2000);
  shapes.forEach((x, i) => spots.put(i, x.c, x.c));
  const gapTo = (s: Sign, ring: readonly Vec2[], from: Vec2): number => (within(from, ring) ? 0 : ring.reduce((m, p, i) => ((q) => Math.min(m, s.tips.length || !s.ring.length ? toSeg(from, p, q).d : boxGap(s.ring, p, q)))(ring[(i + 1) % ring.length]!), Infinity));
  const owner = new Map<number, Sign>();
  const lineSigns: Sign[] = [];
  for (const s of signs) {
    if (!s.post) {
      lineSigns.push(s);
      continue;
    }
    let hit = false;
    for (const p of s.tips.length ? s.tips : [s.c]) {
      const r = 3 * s.h + 300;
      const near = [...spots.near(p, p)].map((i) => ({ i, d: gapTo(s, shapes[i]!.ring, p) })).filter((x) => x.d <= r).sort((x, y) => x.d - y.d);
      const [one, two] = near;
      if (!one) continue;
      hit = true;
      if (two && two.d < 1.5 * one.d + 0.3 * s.h && far(shapes[one.i]!.c, shapes[two.i]!.c) > 50) out.bad.push({ sign: s.id, why: 'many', at: s.c });
      else if (owner.has(one.i) && owner.get(one.i)!.name !== s.name) out.bad.push({ sign: s.id, why: 'twin', at: s.c });
      else owner.set(one.i, s);
    }
    // 입면에서는 기둥도 선이다
    if (!hit) lineSigns.push(s);
  }
  const like = [...owner.keys()].map((i) => shapes[i]!);
  const size = (x: Shape): number => x.ring.reduce((n, p, i) => n + far(p, x.ring[(i + 1) % x.ring.length]!), 0);
  for (const i of shapes.map((_, k) => k).sort((a, b) => +owner.has(b) - +owner.has(a) || size(shapes[b]!) - size(shapes[a]!))) {
    const x = shapes[i]!;
    const own = owner.get(i);
    if (!own && !x.sure && !like.some((l) => l.layer === x.layer && Math.abs(size(l) - size(x)) < 0.02 * size(l))) continue;
    // 겹쳐 그린 꼴은 하나다
    const had = out.posts.find((p) => far(p.c, x.c) < 50);
    if (had) had.on.push(...x.on);
    else out.posts.push({ sign: own?.id ?? -1, name: own?.name ?? '', c: x.c, ring: x.ring, on: [...x.on] });
  }
  const taken = new Set(out.posts.flatMap((p) => p.on));

  // --- 줄 ------------------------------------------------------------------------------
  const widths = opt.pair ? [...new Set([...lineSigns.flatMap((s) => s.wide), ...opt.wide])] : [];
  const raw = stripsOf(uncapped(strokes.filter((l) => !taken.has(l.on)), widths), (n) => (out.twice += n));
  const { strips, n } = folded(raw, widths);
  out.folded = n;
  const reach = Math.max(TOUCH, opt.reach);
  // 글을 줄의 가운데에 적느라 선을 끊은 것은 이어진 것이다
  for (const s of lineSigns) {
    if (s.tips.length || s.ring.length < 4) continue;
    const wide = far(s.ring[0]!, s.ring[1]!);
    for (const t of strips) {
      if (t.half || Math.abs(cross(t.u, sub(s.c, t.o))) > 0.7 * s.h || Math.abs(cross(t.u, { x: Math.cos(s.dir), y: Math.sin(s.dir) })) > 0.05) continue;
      const c = alongOf(t, s.c);
      const k = t.bits.findIndex(([, b], i) => b <= c && !!t.bits[i + 1] && t.bits[i + 1]![0] >= c);
      if (k >= 0 && t.bits[k + 1]![0] - t.bits[k]![1] <= wide + 6 * s.h) t.bits.splice(k, 2, [t.bits[k]![0], t.bits[k + 1]![1]]);
    }
  }
  const halves = strips.reduce((m, s) => Math.max(m, s.half), 0);
  const grid = new Grid<number>(Math.max(1000, reach + halves + TOUCH));
  strips.forEach((s, i) => s.bits.forEach(([a, b]) => grid.put(i, at(s, a), at(s, b))));
  const postGrid = new Grid<number>(2000);
  out.posts.forEach((p, i) => p.ring.forEach((q, k) => postGrid.put(i, q, p.ring[(k + 1) % p.ring.length]!)));
  const holds = strips.map((s): Hold[] => {
    const near = new Set(s.bits.flatMap(([a, b]) => [...postGrid.near(at(s, a - reach), at(s, b + reach))]));
    return [...near].flatMap((i): Hold[] => ((p, r) => (r ? [{ post: i, p: r[0], q: r[1], s: Math.min(r[1], Math.max(r[0], alongOf(s, p.c))) }] : []))(out.posts[i]!, through(s, out.posts[i]!.ring))).sort((x, y) => x.p - y.p);
  });

  // --- 부재 하나하나 -----------------------------------------------------------------------
  const endOf = (i: number, t: number, way: 1 | -1): End => {
    const s = strips[i]!;
    const free: End = { stop: 'free', heart: t, face: t, by: -1, sin: 1 };
    const ahead = (v: number): number => way * (v - t);
    const post = holds[i]!.filter((h) => ahead(way > 0 ? h.p : h.q) <= reach && ahead(way > 0 ? h.q : h.p) >= -TOUCH).sort((x, y) => Math.abs(ahead(x.s)) - Math.abs(ahead(y.s)))[0];
    const p = at(s, t);
    let best: End = post ? { stop: 'post', heart: post.s, face: way > 0 ? post.p : post.q, by: post.post, sin: 1 } : free;
    if (post && ahead(best.face) <= TOUCH) return best;
    for (const j of grid.near(p, p)) {
      const o = strips[j]!;
      const sin = cross(s.u, o.u);
      if (j === i || Math.abs(sin) < 0.1) continue;
      const v = cross(sub(o.o, s.o), o.u) / sin;
      const d = ahead(v);
      const w = o.half / Math.abs(sin) + TOUCH;
      // 떼어 그린 거리는 받치는 것의 변에서 잰다
      if (d > reach + w - TOUCH || d < -w) continue;
      const on = alongOf(o, at(s, v));
      if (!o.bits.some(([a, b]) => on >= a - reach && on <= b + reach)) continue;
      // 가장 먼저 만나는 것. 기둥에서 함께 만나는 다른 부재는 받침이 아니다
      if (best.stop === 'post' ? d < ahead(best.face) - w : best.stop === 'free' || Math.abs(d) < Math.abs(ahead(best.heart))) best = { stop: 'beam', heart: v, face: v, by: j, sin: Math.abs(sin) };
    }
    if (best.stop !== 'free') return best;
    // 받치는 것이 그려지지 않았어도 한 줄에 놓인 다음 부재가 가까우면 그 가운데에서 만난다
    const next = s.bits.reduce((m, [a, b]) => ((v) => (v > TOUCH && v < m ? v : m))(ahead(way > 0 ? a : b)), Infinity);
    if (next <= 2 * (reach + s.half)) best = { ...best, heart: t + (way * next) / 2, face: t + (way * next) / 2 };
    return best;
  };
  /** 이어진 구간이라도 다른 부재와 만나는 자리에서 그린 선이 모두 끊겼으면 거기서 맞댄 둘이다. 그 밖에서 나눠 그린 것은 하나다 */
  const broken = (i: number, a: number, b: number): Runs => {
    const s = strips[i]!;
    const cuts = [...new Set(s.from.flatMap((f) => [f.a, f.b]))].filter((t) => t > a + LEAST && t < b - LEAST && !(opt.through === 'run' && holds[i]!.some((h) => t >= h.p - reach && t <= h.q + reach)) && !s.from.some((f) => f.a < t - TOUCH && f.b > t + TOUCH)).flatMap((t) => ((p) => [...grid.near(p, p)].flatMap((j) => ((o, sin) => (j === i || Math.abs(sin) < 0.1 ? [] : ((v) => (Math.abs(v - t) <= TOUCH && ((q) => o.bits.some(([x, y]) => q >= x - TOUCH && q <= y + TOUCH))(alongOf(o, at(s, v))) ? [v] : []))(cross(sub(o.o, s.o), o.u) / sin)))(strips[j]!, cross(s.u, strips[j]!.u))))(at(s, t))).sort((x, y) => x - y).filter((v, k, l) => !k || v - l[k - 1]! > TOUCH);
    return [a, ...cuts].map((x, k): [number, number] => [x, cuts[k] ?? b]);
  };
  const spans: Span[] = [];
  strips.forEach((s, i) => {
    const cuts = holds[i]!;
    let bits = s.bits;
    if (opt.through === 'run') {
      // 기둥의 양쪽에서 거기 닿은 줄은 이어진 것이다
      const fill = cuts.filter((h) => bits.some(([, b]) => b >= h.p - reach && b <= h.q + TOUCH) && bits.some(([a]) => a <= h.q + reach && a >= h.p - TOUCH));
      bits = joined([...bits, ...fill.map((h): [number, number] => ((l, r) => [l, r])(h.p - reach, h.q + reach)).map(([l, r]): [number, number] => ((x, y) => [Math.min(x, y), Math.max(x, y)])(Math.max(l, bits.reduce((m, [, b]) => (b <= r && b > m ? b : m), l)), Math.min(r, bits.reduce((m, [a]) => (a >= l && a < m ? a : m), r))))]);
    } else bits = minus(bits, cuts.map((h) => [h.p, h.q] as const));
    for (const [a, b] of bits) {
      if (b - a < LEAST) continue;
      spans.push({ strip: i, a, b, ends: [endOf(i, a, -1), endOf(i, b, 1)], bow: null });
    }
  });
  // 굽은 부재. 같은 가운데의 두 호가 플랜지의 폭만큼 떨어졌으면 하나다
  const rest = [...bows].filter((b) => b.long >= LEAST).sort((x, y) => y.r - x.r);
  while (rest.length) {
    const b = rest.shift()!;
    const k = rest.findIndex((o) => b.r > 0 && far(o.c, b.c) <= SAME && widths.some((w) => Math.abs(b.r - o.r - w) <= Math.max(3, 0.01 * w)) && Math.abs(o.long / o.r - b.long / b.r) < 0.05 * (b.long / b.r) + 0.02);
    const twin = rest.findIndex((o) => far(o.c, b.c) <= SAME && Math.abs(o.r - b.r) <= SAME && Math.abs(o.long - b.long) <= TOUCH && Math.min(far(o.pts[0]!, b.pts[0]!), far(o.pts[0]!, b.pts.at(-1)!)) <= TOUCH);
    if (twin >= 0) (out.twice += b.long), rest.splice(twin, 1);
    const o = twin < 0 && k >= 0 ? rest.splice(k, 1)[0]! : null;
    if (o) out.folded++;
    const r = o ? (b.r + o.r) / 2 : b.r;
    const pts = o ? b.pts.map((p) => add(b.c, sub(p, b.c), r / b.r)) : b.pts;
    spans.push({ strip: -1, a: 0, b: o ? (b.long * r) / b.r : b.long, ends: [0, 1].map((): End => ({ stop: 'free', heart: 0, face: 0, by: -1, sin: 1 })) as [End, End], bow: { ...b, pts, on: o ? `${b.on}\n${o.on}` : b.on } });
  }

  // --- 부호를 부재에 -----------------------------------------------------------------------
  const segsOf = (x: Span): [Vec2, Vec2][] => (x.bow ? x.bow.pts.slice(1).map((q, i) => [x.bow!.pts[i]!, q]) : [[at(strips[x.strip]!, x.a), at(strips[x.strip]!, x.b)]]);
  const spanGrid = new Grid<number>(2000);
  spans.forEach((x, i) => segsOf(x).forEach(([a, b]) => spanGrid.put(i, a, b)));
  const own = spans.map((): { s: Sign; t: number }[] => []);
  for (const s of lineSigns) {
    const miss: Bad[] = [];
    for (const p of s.tips.length ? s.tips : [s.c]) {
      const half = (i: number): number => ((x) => (x.bow ? 0 : strips[x.strip]!.half))(spans[i]!);
      const r = s.tips.length ? Math.max(100, 0.5 * s.h) : 3 * s.h;
      const u = { x: Math.cos(s.dir), y: Math.sin(s.dir) };
      const got = [...spanGrid.near(add(p, u, -r), add(p, u, r))].map((i) => {
        const x = spans[i]!;
        const segs = segsOf(x);
        const d = Math.max(0, segs.reduce((m, [a, b]) => Math.min(m, s.tips.length || !s.ring.length ? toSeg(p, a, b).d : boxGap(s.ring, a, b)), Infinity) - half(i));
        // 글과 나란하지 않은 것은 그만큼 멀다. 줄의 끝을 벗어난 글도
        const near = segs.reduce((m, e) => (toSeg(p, ...e).d < toSeg(p, ...m).d ? e : m));
        const askew = !s.tips.length && Math.abs(cross(u, unit(sub(near[1], near[0])))) > 0.09;
        const beyond = s.tips.length || x.bow ? 0 : ((t) => Math.max(0, x.a - t, t - x.b))(alongOf(strips[x.strip]!, p));
        return { i, d: d + (askew ? 1.5 * s.h : 0) + 0.2 * beyond, c: toSeg(p, ...near).d, past: !askew && beyond > 0 };
      }).filter((x) => x.d <= r).sort((x, y) => x.d - y.d || x.c - y.c);
      const [one, two] = got;
      if (!one) miss.push('none');
      // 지시선의 끝이 두 부재가 만나는 자리면 어느 것인지 모른다. 한 줄에 놓인 옆 칸은 글의 가운데가 놓인 칸과 헷갈리지 않는다
      else if (two && two.d < 1.5 * one.d + (s.tips.length ? TOUCH : 0.3 * s.h) && !(one.d === 0 && two.d === 0 && !s.tips.length && one.c < 0.5 * two.c) && !(two.past && !one.past)) miss.push('many');
      else own[one.i]!.push({ s, t: spans[one.i]!.bow ? 0 : alongOf(strips[spans[one.i]!.strip]!, p) });
    }
    for (const why of new Set(miss)) out.bad.push({ sign: s.id, why, at: s.c });
  }
  // --- 다른 부호가 둘인 부재는 그 사이에서 만나는 부재에서 나눈다 --------------------------------------
  /** 맞댄 자리에서 나눈다. 부호가 없는 토막은 곁의 것과 하나다: 부호를 하나만 적은 것을 둘로 나누면 한쪽을 세지 않는다 */
  const apart = spans.flatMap((x, i): { x: Span; l: { s: Sign; t: number }[] }[] => {
    const l = own[i]!;
    const parts = x.bow ? [] : broken(x.strip, x.a, x.b);
    if (parts.length < 2 || l.length < 2) return [{ x, l }];
    const out2: { a: number; b: number; l: { s: Sign; t: number }[] }[] = [];
    parts.forEach(([a, b], k) => {
      const mine = l.filter((y) => (k === 0 || y.t >= a) && (k === parts.length - 1 || y.t < b));
      const last = out2.at(-1);
      if (last && (!mine.length || !last.l.length)) [last.b, last.l] = [b, [...last.l, ...mine]];
      else out2.push({ a, b, l: mine });
    });
    return out2.map((p, k) => ({ x: { ...x, a: p.a, b: p.b, ends: [k ? endOf(x.strip, p.a, -1) : x.ends[0], k < out2.length - 1 ? endOf(x.strip, p.b, 1) : x.ends[1]] }, l: p.l }));
  });
  const done = apart.flatMap(({ x, l: l0 }): { x: Span; signs: { s: Sign; t: number }[] }[] => {
    const l = [...l0].sort((p, q) => p.t - q.t);
    if (new Set(l.map((y) => y.s.name)).size < 2) return [{ x, signs: l }];
    const bad = (): { x: Span; signs: { s: Sign; t: number }[] }[] => (l.forEach((y) => out.bad.push({ sign: y.s.id, why: 'twin', at: y.s.c })), [{ x, signs: [] }]);
    if (x.bow) return bad();
    const s = strips[x.strip]!;
    const meets = [...grid.near(at(s, x.a), at(s, x.b))].flatMap((j) => ((o, sin) => (j === x.strip || Math.abs(sin) < 0.1 ? [] : ((v) => (v > x.a + TOUCH && v < x.b - TOUCH && ((t) => o.bits.some(([a, b]) => t >= a - reach && t <= b + reach))(alongOf(o, at(s, v))) ? [{ v, j, sin: Math.abs(sin) }] : []))(cross(sub(o.o, s.o), o.u) / sin)))(strips[j]!, cross(s.u, strips[j]!.u))).sort((p, q) => p.v - q.v);
    const parts: { x: Span; signs: { s: Sign; t: number }[] }[] = [{ x: { ...x }, signs: [l[0]!] }];
    for (const y of l.slice(1)) {
      const last = parts.at(-1)!;
      const was = last.signs.at(-1)!;
      if (was.s.name === y.s.name) {
        last.signs.push(y);
        continue;
      }
      const cut = meets.filter((m) => m.v > was.t && m.v < y.t);
      if (cut.length !== 1) return bad();
      const end: End = { stop: 'beam', heart: cut[0]!.v, face: cut[0]!.v, by: cut[0]!.j, sin: cut[0]!.sin };
      parts.push({ x: { ...last.x, a: end.heart, ends: [end, last.x.ends[1]] }, signs: [y] });
      last.x = { ...last.x, b: end.heart, ends: [last.x.ends[0], end] };
    }
    return parts;
  });
  // --- 길이 ------------------------------------------------------------------------------
  /** 받치는 줄의 그 자리를 지나는 부재의 웨브의 반 */
  const webAt = (j: number, p: Vec2): number => {
    const t = alongOf(strips[j]!, p);
    const x = done.find((d) => !d.x.bow && d.x.strip === j && t >= d.x.a - reach && t <= d.x.b + reach && d.signs.length);
    return (x?.signs[0]!.s.web ?? 0) / 2;
  };
  for (const { x, signs: l } of done) {
    const base = { signs: [...new Set(l.map((y) => y.s.id))], name: l[0]?.s.name ?? '' };
    if (x.bow) {
      out.members.push({ ...base, a: x.bow.pts[0]!, b: x.bow.pts.at(-1)!, pts: x.bow.pts, long: x.b, ends: ['free', 'free'], half: 0, on: x.bow.on.split('\n') });
      continue;
    }
    const s = strips[x.strip]!;
    const [p, q] = x.ends.map((e, k) => {
      const way = k ? 1 : -1;
      if (way * (e.heart - (k ? x.b : x.a)) > TOUCH) out.grown++;
      if (opt.joint === 'heart' || e.stop === 'free') return e.heart;
      return e.stop === 'post' ? e.face : e.heart - (way * webAt(e.by, at(s, e.heart))) / e.sin;
    }) as [number, number];
    out.members.push({ ...base, a: at(s, p), b: at(s, q), pts: null, long: Math.max(0, q - p), ends: [x.ends[0].stop, x.ends[1].stop], half: s.half, on: [...new Set(s.from.filter((f) => f.b > x.a + 1 && f.a < x.b - 1).map((f) => f.on))] });
  }
  return out;
}
/** 부재의 가운데 점 */
export const middleOf = (m: Member): Vec2 => (m.pts ? m.pts[m.pts.length >> 1]! : mid(m.a, m.b));
/** 부재 하나를 가리키는 점: 왼쪽(같으면 아래) 끝에서 열에 넷. 엇갈린 가새 둘은 가운데가 같은 점이다 */
export const spotOf = (m: Member): Vec2 => (m.pts ? middleOf(m) : ((p, q) => add(p, sub(q, p), 0.4))(...((m.a.x < m.b.x - 1 || (m.a.x < m.b.x + 1 && m.a.y < m.b.y) ? [m.a, m.b] : [m.b, m.a]) as [Vec2, Vec2])));
