/**
 * 측량한 점과 꺾이는 선에서 지반을 짓는다(TERRAIN — 805차). 길이는 m. 정한 것
 *  - 1 mm 안에 놓인 점은 한자리다. 높이가 다르면 말하고, 둘레의 높이에 가까운 것을 쓴다
 *  - 꺾이는 선의 귀 가운데 높이가 없는 것은 1 cm 안의 점에서, 없으면 같은 선의 앞뒤 귀 사이에서 고르게. 두 귀의 높이도 알 수 없는 선은 쓰지 않고 말한다
 *  - 꺾이는 선끼리 만나면 거기에 점을 둔다. 두 선의 높이가 다르면 말하고 가운데로
 *  - 길쭉한 바깥 세모: 바깥 변이 한계보다 길면 바깥에서부터 벗긴다. 꺾이는 선에서 멈춘다
 *  - 튀는 점: 둘레 점들의 가운뎃값과의 차가, 온 지반의 보통 차보다 훨씬 크고 둘레의 모든 점보다 높거나 낮은 것. 가파른 땅에서는 둘레 너머의 면을 이은 높이에서 멀리 떨어진 것(808차). 0이거나, 10 · 100 · 1000으로 나누면 맞는 정수는(소수점을 빠뜨린 것) 둘레의 모든 점보다 높지 않아도 말한다. 저절로 빼지 않는다
 *    둘레 너머의 면들을 그대로 이으면 그 높이가 되는 것(능선 · 봉우리 · 골, 정말 높이가 0인 땅)은 튀는 점이 아니다(807차)
 */
import { type Facet, type P2, planeOf, zAt } from './soup';
import { Mesh, type Tin } from './tin';

export interface Shot extends P2 {
  z: number;
  /** 어느 객체의 것인지 */
  src: string;
}
export interface Ridge {
  pts: readonly (P2 & { z: number | null })[];
  closed: boolean;
  src: string;
}
export interface Odd {
  at: P2;
  z: number;
  src: string;
  /** 둘레의 높이 */
  near: number;
  /** 이만큼 나누면 둘레와 맞는다. 0이면 높이를 적지 않은 것 */
  by: number | null;
}
export interface Ground {
  tin: Tin;
  dead: Uint8Array;
  /** 살아 있는 세모 */
  faces: Facet[];
  odd: Odd[];
  /** 한자리의 다른 높이 */
  same: { at: P2; src: string[]; z: number[]; used: number }[];
  /** 높이가 다른 채 만나는 꺾이는 선 */
  crossing: { at: P2; z: [number, number] }[];
  /** 높이를 몰라 쓰지 않은 선과, 넣지 못한 선 */
  bare: string[];
  lost: string[];
  /** 가장 긴 바깥 변과 보통의 변 */
  rim: { longest: number; usual: number; count: number };
}
type Spot3 = P2 & { z: number };
const SAME = 1e-3;
const NEAR = 1e-2;
const next = (e: number): number => (e % 3 === 2 ? e - 2 : e + 1);
const middle = (l: number[]): number => l.sort((a, b) => a - b)[l.length >> 1] ?? 0;

class Spots {
  private readonly cells = new Map<string, number[]>();
  readonly at: P2[] = [];
  constructor(private readonly w: number) {}
  find(p: P2, r: number): number {
    const [i, j] = [Math.floor(p.x / this.w), Math.floor(p.y / this.w)];
    let best = -1;
    let d = r;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const k of this.cells.get(`${a},${b}`) ?? []) ((e) => e <= d && ([best, d] = [k, e]))(Math.hypot(this.at[k]!.x - p.x, this.at[k]!.y - p.y));
    return best;
  }
  add(p: P2): number {
    const k = `${Math.floor(p.x / this.w)},${Math.floor(p.y / this.w)}`;
    const n = this.at.push(p) - 1;
    ((l) => (l ? void l.push(n) : void this.cells.set(k, [n])))(this.cells.get(k));
    return n;
  }
}

/** 일의 양: 점은 n log n쯤, 꺾이는 선은 지나는 칸의 선끼리만 */
export function buildGround(shots: readonly Shot[], ridges: readonly Ridge[], trim = 0): Ground | null {
  const spots = new Spots(NEAR);
  const has: { z: number; src: string }[][] = [];
  const put = (p: P2, z: number, src: string): number => {
    let i = spots.find(p, SAME);
    if (i < 0) (i = spots.add({ x: p.x, y: p.y })), has.push([]);
    if (!has[i]!.some((h) => Math.abs(h.z - z) <= SAME)) has[i]!.push({ z, src });
    return i;
  };
  for (const s of shots) put(s, s.z, s.src);
  const bare: string[] = [];
  const segs: { a: number; b: number; src: string }[] = [];
  for (const r of ridges) {
    const pts = r.pts.map((p) => ((i) => ({ x: p.x, y: p.y, z: p.z ?? (i >= 0 ? has[i]![0]!.z : null) }))(p.z === null ? spots.find(p, NEAR) : -1));
    const known = pts.flatMap((p, i) => (p.z === null ? [] : [i]));
    if (known.length < 2) {
      bare.push(r.src);
      continue;
    }
    const long = pts.map((p, i) => (i ? Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y) : 0));
    known.slice(1).forEach((b, k) => {
      const a = known[k]!;
      const all = long.slice(a + 1, b + 1).reduce((m, l) => m + l, 0);
      for (let i = a + 1, l = 0; i < b; i++) pts[i]!.z = pts[a]!.z! + ((pts[b]!.z! - pts[a]!.z!) * (l += long[i]!)) / all;
    });
    const own = pts.slice(known[0], known.at(-1)! + 1).map((p) => put(p, p.z!, r.src));
    if (r.closed && own.length === pts.length) own.push(own[0]!);
    own.slice(1).forEach((b, i) => own[i] !== b && segs.push({ a: own[i]!, b, src: r.src }));
  }
  if (spots.at.length < 3) return null;
  // 한자리의 높이: 둘레의 점들과 가까운 것은 망을 지은 뒤에 안다. 처음에는 첫 것으로
  const z = has.map((h) => h[0]!.z);
  const crossing: Ground['crossing'] = [];
  const cut = splitCrossings(spots.at, z, segs, crossing);
  const mesh = new Mesh(spots.at.map((p) => p.x), spots.at.map((p) => p.y));
  if (!mesh.tri.length) return null;
  const lost = new Set<string>();
  for (const s of cut) if (!mesh.force(s.a, s.b)) lost.add(s.src);
  const tin = mesh.done(z);
  // 셈에는 적힌 자리를 쓴다
  spots.at.forEach((p, i) => ([tin.x[i], tin.y[i]] = [p.x, p.y]));
  const around = neighbours(tin);
  const same: Ground['same'] = [];
  has.forEach((h, i) => {
    if (h.length < 2) return;
    const m = middle([...around[i]!].map((j) => z[j]!));
    const best = h.reduce((a, b) => (Math.abs(b.z - m) < Math.abs(a.z - m) ? b : a));
    tin.z[i] = z[i] = best.z;
    same.push({ at: spots.at[i]!, src: h.map((x) => x.src), z: h.map((x) => x.z), used: best.z });
  });
  const dead = new Uint8Array(tin.tri.length / 3);
  if (trim > 0) peel(tin, dead, trim);
  const lengths: number[] = [];
  const rims: number[] = [];
  for (let e = 0; e < tin.tri.length; e++) {
    if (dead[Math.floor(e / 3)]) continue;
    const l = Math.hypot(tin.x[tin.tri[e]!]! - tin.x[tin.tri[next(e)]!]!, tin.y[tin.tri[e]!]! - tin.y[tin.tri[next(e)]!]!);
    lengths.push(l);
    if (tin.twin[e]! < 0 || dead[Math.floor(tin.twin[e]! / 3)]) rims.push(l);
  }
  const usual = middle(lengths);
  const src = has.map((h, i) => (h.find((x) => x.z === z[i]) ?? h[0]!).src);
  return { tin, dead, faces: facesOf(tin, dead), odd: oddOnes(tin, around, src), same, crossing, bare, lost: [...lost], rim: { longest: rims.reduce((m, l) => Math.max(m, l), 0), usual, count: rims.filter((l) => l > 5 * usual).length } };
}

export function facesOf(tin: Tin, dead?: Uint8Array): Facet[] {
  const out: Facet[] = [];
  for (let t = 0; t < tin.tri.length / 3; t++) {
    if (dead?.[t]) continue;
    const c = [0, 1, 2].map((k) => ((i) => ({ x: tin.x[i]!, y: tin.y[i]!, z: tin.z[i]! }))(tin.tri[3 * t + k]!)) as [Shot, Shot, Shot];
    const f = planeOf(...c);
    // 격자에 맞추며 납작해진 세모는 넓이가 없다
    if (Number.isFinite(f.a) && Number.isFinite(f.b) && (c[1].x - c[0].x) * (c[2].y - c[0].y) - (c[1].y - c[0].y) * (c[2].x - c[0].x) > 1e-10) out.push({ ...f, ring: c.map(({ x, y }) => ({ x, y })) });
  }
  return out;
}

function neighbours(tin: Tin): Set<number>[] {
  const out = Array.from(tin.x, () => new Set<number>());
  for (let e = 0; e < tin.tri.length; e++) ((a, b) => (out[a]!.add(b), out[b]!.add(a)))(tin.tri[e]!, tin.tri[next(e)]!);
  return out;
}

function peel(tin: Tin, dead: Uint8Array, most: number): void {
  const long = (e: number): boolean => ((a, b) => Math.hypot(tin.x[a]! - tin.x[b]!, tin.y[a]! - tin.y[b]!) > most)(tin.tri[e]!, tin.tri[next(e)]!);
  const queue: number[] = [];
  for (let e = 0; e < tin.tri.length; e++) if (tin.twin[e]! < 0) queue.push(e);
  while (queue.length) {
    const e = queue.pop()!;
    const t = Math.floor(e / 3);
    if (dead[t] || tin.hard[e] || !long(e)) continue;
    dead[t] = 1;
    for (let k = 3 * t; k < 3 * t + 3; k++) if (k !== e && tin.twin[k]! >= 0 && !tin.hard[k]) queue.push(tin.twin[k]!);
  }
}

/** 둘레와 동떨어진 높이. 둘레에 동떨어진 것이 또 있으면 그것을 빼고 다시 본다 */
function oddOnes(tin: Tin, around: readonly Set<number>[], src: readonly string[]): Odd[] {
  const { x, y, z } = tin;
  const flagged = new Set<number>();
  /** near = 둘레의 가운뎃값, all = 모든 이웃보다 높거나 낮음, least = 이웃까지의 가장 작은 기울기, half = 가까운 이웃 셋까지의 가운뎃값(가장자리의 점에는 먼 이웃이 있어 가장 작은 것만으로는 모른다) */
  const off = (i: number): { near: number; d: number; all: boolean; least: number; half: number } | null => {
    const l = [...around[i]!].filter((j) => !flagged.has(j)).sort((a, b) => Math.hypot(x[a]! - x[i]!, y[a]! - y[i]!) - Math.hypot(x[b]! - x[i]!, y[b]! - y[i]!));
    if (l.length < 2) return null;
    const s = l.map((j) => z[i]! - z[j]!);
    const steep = l.map((j) => Math.abs(z[i]! - z[j]!) / Math.max(1e-6, Math.hypot(x[i]! - x[j]!, y[i]! - y[j]!)));
    const least = steep.reduce((m, v) => Math.min(m, v), Infinity);
    // 성한 이웃이 둘뿐이면 가운뎃값이 없다(835차): 둘 가운데 높은 것과 견주면, 꺾이는 선을 사이에 둔 땅의 귀가 옆의 점과 0.14 m 다른데도 5 m 튄 것이 된다. 가까운 높이와 견준다
    const near = l.length === 2 ? z[Math.abs(s[0]!) <= Math.abs(s[1]!) ? l[0]! : l[1]!]! : middle(l.map((j) => z[j]!));
    return { near, d: Math.abs(z[i]! - near), all: s.every((v) => v > 0) || s.every((v) => v < 0), least, half: l.length === 2 ? least : middle(steep.slice(0, 3)) };
  };
  const usual = middle(Array.from(z, (_, i) => off(i)?.d ?? 0)) || 0.05;
  /** 둘레의 성한 점 둘이 0 곁이면 정말 높이가 0인 땅이다(옹벽 아래가 0을 지나는 데 — 815차). 저도 0인 이웃은 함께 적지 않은 것일 수 있어 세지 않는다 */
  const level = (i: number): boolean => [...around[i]!].filter((j) => !flagged.has(j) && z[j] !== 0 && Math.abs(z[j]!) <= Math.min(usual, 0.5)).length > 1;
  // 나누어 맞는다는 말은 둘레의 높이가 보통의 차보다 훨씬 클 때만: 0에 가까운 땅에서는 무엇이든 나누면 맞는다
  const why = (i: number, near: number): number | null => (z[i] === 0 ? 0 : Math.abs(near) > 4 * usual ? ([10, 100, 1000].find((k) => Math.abs(z[i]! / k - near) <= Math.max(3 * usual, 0.3 * Math.abs(near))) ?? null) : null);
  /** 소수점을 빠뜨린 것은 정수다 */
  const whole = (i: number): boolean => Math.abs(z[i]! - Math.round(z[i]!)) < 1e-6;
  const fans = Array.from(z, (): number[] => []);
  tin.tri.forEach((i, e) => fans[i]!.push(e));
  /**
   * 둘레의 변 너머에 있는 세모의 면을 점 i까지 이은 높이가 적힌 높이와 맞는지: 그런 면이 반을 넘으면 땅이 그렇게 생긴 것이다. 저도 동떨어진 점이 든 세모로는 보지 않는다.
   * 가장자리에는 잔잔한 세모가 없을 수 있어, 그때는 함께 튀는 점(rest)이 든 것만 뺀다
   */
  const shaped = (i: number, d: number, rest: ReadonlySet<number>): boolean => {
    const own = strides(i, rest);
    return own.length > 0 && 2 * own.filter((v) => Math.abs(v) <= 0.3 * d).length >= own.length;
  };
  /** 그 면들을 이은 높이보다 적힌 높이가 얼마나 높은지 */
  const strides = (i: number, rest: ReadonlySet<number>): number[] => {
    const beyond = fans[i]!.flatMap((e) => ((f) => (f < 0 ? [] : [[f, next(f), next(next(f))].map((k) => tin.tri[k]!)]))(tin.twin[next(e)]!));
    const calm = beyond.filter((t) => t.every((j) => !flagged.has(j) && (off(j)?.d ?? Infinity) <= Math.max(8 * usual, 1)));
    const seen = calm.length ? calm : beyond.filter((t) => !t.some((j) => flagged.has(j) || rest.has(j)));
    return seen.flatMap((t) => ((v) => (Number.isFinite(v) ? [v] : []))(z[i]! - zAt(planeOf(...(t.map((k) => ({ x: x[k]!, y: y[k]!, z: z[k]! })) as [Spot3, Spot3, Spot3])), { x: x[i]!, y: y[i]! })));
  };
  const none: ReadonlySet<number> = new Set();
  /** 이은 높이들의 넷 가운데 셋이 이만큼 넘게 한쪽으로 떨어져 있다. 꺾인 땅에서는 한두 면이 엉뚱한 데를 가리킨다 */
  const leap = (i: number): number => ((l) => (l.length > 1 ? Math.max(l[l.length >> 2]!, -l[l.length - 1 - (l.length >> 2)]!, 0) : 0))(strides(i, none).sort((a, b) => a - b));
  /** 둘레를 따라 잇달은 세 이웃의 면이 이 점을 지난다(835차): 한 비탈에 점이 몇 개뿐이면 둘레 너머의 면은 모두 꺾인 선 저편의 것이라, 비탈의 귀가 27 m 튄 것처럼 보였다 */
  const along = (i: number, d: number): boolean => {
    const ring = fans[i]!.map((e): [number, number] => [tin.tri[next(e)]!, tin.tri[next(next(e))]!]);
    return ring.some(([a, b]) => ring.some(([p, c]) => p === b && c !== a && ![a, b, c].some((j) => flagged.has(j)) && ((v) => Number.isFinite(v) && Math.abs(v - z[i]!) <= 0.05 * d)(zAt(planeOf(...([a, b, c].map((k) => ({ x: x[k]!, y: y[k]!, z: z[k]! })) as [Spot3, Spot3, Spot3])), { x: x[i]!, y: y[i]! }))));
  };
  /** 볼록하거나 우묵한 땅에서는 제 높이가 둘레의 가운뎃값과 멀다: 까닭을 적을 때는 둘레 너머의 면을 이은 높이로도 본다. 튀는 점인지는 이것으로 정하지 않는다(810차) */
  const cause = (i: number, near: number): number | null => why(i, near) ?? ((l) => (l.length ? why(i, z[i]! - middle(l)) : null))(strides(i, none));
  /** 온 지반에서 면이 꺾이는 보통의 크기. 점이 많으면 고르게 4천 곳에서만 잰다 */
  const step = Math.ceil(z.length / 4000);
  const bend = middle(Array.from({ length: Math.ceil(z.length / step) }, (_, i) => leap(i * step)));
  /** 둘레에 튀지 않는 점이 하나나 없으면 그 너머의 이웃까지로: 0이거나 나누어 맞는 까닭이 있을 때만(814차 — 가장자리에서 잘못 셋이 나란하면 가운데의 것을 말하지 않았다) */
  const past = (i: number): { near: number; by: number } | null => {
    const l = [...new Set([...around[i]!].flatMap((j) => [j, ...around[j]!]))].filter((j) => j !== i && !flagged.has(j)).map((j) => z[j]!);
    const by = l.length ? why(i, middle(l)) : null;
    return by === null ? null : { near: middle(l), by };
  };
  const list = (): { i: number; near: number; d: number; by: number | null }[] => {
    const all = Array.from(z, (_, i) => i).flatMap((i) => {
      if (flagged.has(i)) return [];
      const o = off(i);
      // 땅의 귀에서 이웃한 잘못 하나가 걸리면 성한 이웃이 하나만 남는다(815차): 전에는 그 귀의 잘못을 말하지 않았다
      if (!o) return ((p) => (p && (p.by === 0 ? !level(i) : whole(i)) && Math.abs(z[i]! - p.near) > Math.max(8 * usual, 1) ? [{ i, near: p.near, d: Math.abs(z[i]! - p.near), by: p.by, told: true }] : []))(past(i));
      // 가파른 땅에서는 이웃과의 차가 본디 크다(808차): 둘레의 모든 점보다 높거나 낮고, 둘레 너머의 면을 이어도 그 높이의 곁에 오지 않으면 튀는 점이다
      const lone = !(o.d > Math.max(20 * usual, 3) && o.least > 0.7) && o.all && o.half > 0.4 && o.d > Math.max(2 * usual, 3) && leap(i) > Math.max(10 * bend, 3, 0.4 * o.d) && !along(i, o.d);
      if (lone) return [{ i, near: o.near, d: o.d, by: why(i, o.near), told: true }];
      if (!(o.d > Math.max(8 * usual, 1))) return [];
      const by = why(i, o.near);
      const told = by !== null && by > 0 && whole(i);
      return told || (by === 0 && !level(i)) || (o.all && (o.least > 0.7 || (o.half > 0.4 && o.d > Math.max(20 * usual, 3)))) ? [{ i, near: o.near, d: o.d, by, told }] : [];
    });
    const rest = new Set(all.map((o) => o.i));
    return all.filter((o) => o.told || !shaped(o.i, o.d, rest));
  };
  // 가장 많이 튀는 것부터: 그 이웃이 덩달아 튀어 보이지 않게
  const out = new Map<number, Odd>();
  for (let l = list(); l.length; l = list()) {
    const most = l.reduce((m, o) => Math.max(m, o.d), 0);
    for (const o of l.filter((v) => v.d >= most / 2)) {
      flagged.add(o.i);
      out.set(o.i, { at: { x: x[o.i]!, y: y[o.i]! }, z: z[o.i]!, src: src[o.i]!, near: o.near, by: o.by });
    }
  }
  /**
   * 걸린 점 셋 넘게가 이웃끼리 높이도 서로 맞으면 튀는 점이 아니라 거기가 그렇게 생긴 땅이다(815차): 평평한 둑의 한쪽 비탈에 점이 몇 개뿐이면, 가장 낮은 것이 걸린 뒤 그 옆의 것이 차례로 걸렸다.
   * 잘못 둘이 이웃해 비슷하게 적힌 것과, 0이거나 나누어 맞는 까닭이 있는 것은 그대로 말한다
   */
  const alike = (i: number, j: number): boolean => ((a, b) => !!a && !!b && a.by === null && b.by === null && (a.z - a.near) * (b.z - b.near) > 0 && Math.abs(a.z - b.z) <= 0.3 * Math.max(Math.abs(a.z - a.near), Math.abs(b.z - b.near)))(out.get(i), out.get(j));
  const met = new Set<number>();
  for (const i of [...out.keys()]) {
    if (met.has(i)) continue;
    const slope = [i];
    met.add(i);
    for (const k of slope) for (const j of around[k]!) if (!met.has(j) && alike(k, j)) (met.add(j), slope.push(j));
    if (slope.length > 2) for (const k of slope) (out.delete(k), flagged.delete(k));
  }
  // 튀는 것끼리 이웃이었으면 둘레를 다시 본 뒤의 값으로. 둘레가 모두 튀는 점이라 견줄 것이 없으면 말하지 않는다
  return [...out].flatMap(([i, o]) => ((v) => (v ? (v.d <= Math.max(8 * usual, 1) || (o.by === null && along(i, v.d)) ? [] : [{ ...o, near: v.near, by: cause(i, v.near) }]) : ((p) => (p ? [{ ...o, ...p }] : o.by === null ? [] : [o]))(o.by === null ? past(i) : null)))(off(i))).sort((a, b) => Math.abs(b.z - b.near) - Math.abs(a.z - a.near));
}

/** 선끼리 가로지르거나 다른 선의 끝이 닿은 데에서 나눈다 */
function splitCrossings(at: P2[], z: number[], segs: readonly { a: number; b: number; src: string }[], crossing: Ground['crossing']): { a: number; b: number; src: string }[] {
  if (segs.length < 2) return [...segs];
  const w = Math.max(1e-3, middle(segs.map((s) => Math.hypot(at[s.a]!.x - at[s.b]!.x, at[s.a]!.y - at[s.b]!.y))) * 2);
  const cells = new Map<string, number[]>();
  const cuts = segs.map((): { t: number; v: number }[] => []);
  const done = new Set<string>();
  const each = (s: { a: number; b: number }, f: (k: string) => void): void => {
    const [p, q] = [at[s.a]!, at[s.b]!];
    const n = Math.ceil((2 * Math.hypot(q.x - p.x, q.y - p.y)) / w) + 1;
    const own = new Set<string>();
    for (let i = 0; i <= n; i++) {
      const [x, y] = [Math.floor((p.x + ((q.x - p.x) * i) / n) / w), Math.floor((p.y + ((q.y - p.y) * i) / n) / w)];
      for (let a = x - 1; a <= x + 1; a++) for (let b = y - 1; b <= y + 1; b++) own.add(`${a},${b}`);
    }
    own.forEach(f);
  };
  segs.forEach((s, i) => each(s, (k) => ((l) => (l ? void l.push(i) : void cells.set(k, [i])))(cells.get(k))));
  for (const list of cells.values())
    for (let m = 0; m < list.length; m++)
      for (let n = m + 1; n < list.length; n++) {
        const [i, j] = [list[m]!, list[n]!];
        const key = `${i},${j}`;
        if (done.has(key)) continue;
        done.add(key);
        const [s, o] = [segs[i]!, segs[j]!];
        const [p, q, r, v] = [at[s.a]!, at[s.b]!, at[o.a]!, at[o.b]!];
        const [ux, uy, vx, vy] = [q.x - p.x, q.y - p.y, v.x - r.x, v.y - r.y];
        const [lu, lv] = [Math.hypot(ux, uy), Math.hypot(vx, vy)];
        // 끝이 다른 선의 가운데에 닿은 것
        let touched = false;
        for (const [c, k, a, dx, dy, l] of [[o.a, i, p, ux, uy, lu], [o.b, i, p, ux, uy, lu], [s.a, j, r, vx, vy, lv], [s.b, j, r, vx, vy, lv]] as const) {
          const host = segs[k]!;
          if (c === host.a || c === host.b) {
            touched = true;
            continue;
          }
          const t = ((at[c]!.x - a.x) * dx + (at[c]!.y - a.y) * dy) / l;
          if (t > SAME && t < l - SAME && Math.abs((at[c]!.x - a.x) * dy - (at[c]!.y - a.y) * dx) / l <= SAME) {
            const own = z[host.a]! + ((z[host.b]! - z[host.a]!) * t) / l;
            if (Math.abs(own - z[c]!) > 0.01) crossing.push({ at: { ...at[c]! }, z: [own, z[c]!] });
            cuts[k]!.push({ t: t / l, v: c });
            touched = true;
          }
        }
        const d = ux * vy - uy * vx;
        if (touched || Math.abs(d) < 1e-12 * lu * lv) continue;
        const t = ((r.x - p.x) * vy - (r.y - p.y) * vx) / d;
        const g = ((r.x - p.x) * uy - (r.y - p.y) * ux) / d;
        if (!(t > 0 && t < 1 && g > 0 && g < 1)) continue;
        const [za, zb] = [z[s.a]! + (z[s.b]! - z[s.a]!) * t, z[o.a]! + (z[o.b]! - z[o.a]!) * g];
        const c = { x: p.x + ux * t, y: p.y + uy * t };
        if (Math.abs(za - zb) > 0.01) crossing.push({ at: c, z: [za, zb] });
        const k = at.push(c) - 1;
        z.push((za + zb) / 2);
        cuts[i]!.push({ t, v: k });
        cuts[j]!.push({ t: g, v: k });
      }
  return segs.flatMap((s, i) => {
    const l = [s.a, ...cuts[i]!.sort((a, b) => a.t - b.t).map((c) => c.v), s.b].filter((v, k, all) => !k || v !== all[k - 1]);
    return l.slice(1).map((b, k) => ({ a: l[k]!, b, src: s.src }));
  });
}
