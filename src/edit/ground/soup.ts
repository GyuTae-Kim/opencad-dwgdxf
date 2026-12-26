/**
 * 기운 면의 조각들을 겹쳐 셈한다(TERRAIN — 805차). 지반도 계획면도 볼록한 조각의 모음이고, 조각마다 높이는 한 식(z = z0 + a·dx + b·dy)이다. 두 모음을 겹친 토막 안에서는 높이의 차도 한 식이라, 깎기와
 * 쌓기의 양이 어림 없이 나온다. 길이는 m
 */
export interface P2 {
  x: number;
  y: number;
}
/** 높이의 식. 먼 자리에서 자릿수를 잃지 않게 제 점에서 잰다 */
export interface Plane {
  x: number;
  y: number;
  z: number;
  a: number;
  b: number;
}
export interface Facet extends Plane {
  /** 볼록한 고리. 반시계 */
  ring: P2[];
}
export const zAt = (f: Plane, p: P2): number => f.z + f.a * (p.x - f.x) + f.b * (p.y - f.y);
export const flat = (z: number, x = 0, y = 0): Plane => ({ x, y, z, a: 0, b: 0 });

/** 세 점을 지나는 면 */
export function planeOf(p: P2 & { z: number }, q: P2 & { z: number }, r: P2 & { z: number }): Plane {
  const [ux, uy, uz, vx, vy, vz] = [q.x - p.x, q.y - p.y, q.z - p.z, r.x - p.x, r.y - p.y, r.z - p.z];
  const d = ux * vy - uy * vx;
  return { x: p.x, y: p.y, z: p.z, a: (uz * vy - vz * uy) / d, b: (ux * vz - vx * uz) / d };
}
export function area(ring: readonly P2[]): number {
  let s = 0;
  const o = ring[0]!;
  for (let i = 2; i < ring.length; i++) s += (ring[i - 1]!.x - o.x) * (ring[i]!.y - o.y) - (ring[i]!.x - o.x) * (ring[i - 1]!.y - o.y);
  return s / 2;
}
/** 이만큼(m) 안의 두 귀는 하나다 */
const TWIN = 1e-7;
/** 볼록한 고리에서 f가 0보다 큰 쪽. f는 한 식(직선)이다. 남는 것이 없으면 빈 목록 */
export function keep(ring: readonly P2[], f: (p: P2) => number): P2[] {
  const v = ring.map(f);
  if (v.every((x) => x >= 0)) return [...ring];
  const out: P2[] = [];
  ring.forEach((p, i) => {
    const j = (i + 1) % ring.length;
    const [a, b, q] = [v[i]!, v[j]!, ring[j]!];
    if (a >= 0) out.push(p);
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) ((t) => out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }))(a / (a - b));
  });
  // 거의 겹친 귀는 하나로: 그 사이의 변은 방향이 잡음이라, 그 변으로 가르면 조각이 통째로 사라진다
  const neat = out.filter((p, i) => ((q) => Math.abs(p.x - q.x) > TWIN || Math.abs(p.y - q.y) > TWIN)(out[(i + out.length - 1) % out.length]!));
  return neat.length > 2 ? neat : [];
}
/** 변 p → q의 왼쪽이면 양수(변의 길이를 곱하지 않은 거리) */
export const left = (p: P2, q: P2): ((c: P2) => number) => ((l) => (c: P2) => ((q.x - p.x) * (c.y - p.y) - (q.y - p.y) * (c.x - p.x)) / l)(Math.hypot(q.x - p.x, q.y - p.y) || 1);
/** 두 볼록한 고리가 겹친 데 */
export function common(a: readonly P2[], b: readonly P2[]): P2[] {
  let r: P2[] = [...a];
  for (let i = 0; i < b.length && r.length; i++) r = keep(r, left(b[i]!, b[(i + 1) % b.length]!));
  return r;
}

const boxOf = (ring: readonly P2[]): [number, number, number, number] => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of ring) [x0, y0, x1, y1] = [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x1, p.x), Math.max(y1, p.y)];
  return [x0, y0, x1, y1];
};
/** 조각을 자리로 찾는다. 칸의 크기는 조각 하나쯤 */
export class Finder<T extends { ring: readonly P2[] }> {
  private readonly cells = new Map<number, number[]>();
  private readonly box: [number, number, number, number];
  private readonly w: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly boxes: [number, number, number, number][];
  private readonly seen: Int32Array;
  private turn = 0;
  constructor(readonly list: readonly T[]) {
    this.boxes = list.map((f) => boxOf(f.ring));
    this.box = this.boxes.reduce((m, b) => [Math.min(m[0], b[0]), Math.min(m[1], b[1]), Math.max(m[2], b[2]), Math.max(m[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity]);
    const [wide, tall] = [this.box[2] - this.box[0], this.box[3] - this.box[1]];
    this.w = Math.max(Math.sqrt((wide * tall) / Math.max(1, list.length)), Math.max(wide, tall) / 2000) || 1;
    [this.cols, this.rows] = [Math.floor(wide / this.w) + 1, Math.floor(tall / this.w) + 1];
    this.seen = new Int32Array(list.length);
    this.boxes.forEach((b, i) => this.each(b, (k) => ((l) => (l ? void l.push(i) : void this.cells.set(k, [i])))(this.cells.get(k))));
  }
  private each([x0, y0, x1, y1]: readonly [number, number, number, number], f: (k: number) => void): void {
    const [bx, by] = this.box;
    const at = (v: number, most: number): number => Math.max(0, Math.min(most - 1, Math.floor(v / this.w)));
    for (let i = at(x0 - bx, this.cols), i1 = at(x1 - bx, this.cols); i <= i1; i++) for (let j = at(y0 - by, this.rows), j1 = at(y1 - by, this.rows); j <= j1; j++) f(i * this.rows + j);
  }
  /** 네모에 닿는 것마다 한 번씩 */
  near(b: readonly [number, number, number, number], f: (x: T, i: number) => void): void {
    if (!(b[0] <= this.box[2] && b[2] >= this.box[0] && b[1] <= this.box[3] && b[3] >= this.box[1])) return;
    this.turn++;
    this.each(b, (k) => {
      for (const i of this.cells.get(k) ?? []) {
        if (this.seen[i] === this.turn) continue;
        this.seen[i] = this.turn;
        const o = this.boxes[i]!;
        if (b[0] <= o[2] && b[2] >= o[0] && b[1] <= o[3] && b[3] >= o[1]) f(this.list[i]!, i);
      }
    });
  }
  /** 그 자리를 덮는 것 */
  at(p: P2): T | null {
    let out: T | null = null;
    this.near([p.x, p.y, p.x, p.y], (f) => void (out ??= f.ring.every((c, i) => left(c, f.ring[(i + 1) % f.ring.length]!)(p) >= -1e-9) ? f : null));
    return out;
  }
}

/** 하찮은 토막(m²) */
const SPECK = 1e-10;
/** 두 모음이 겹친 토막마다 */
export function overlay<A extends { ring: readonly P2[] }, B extends { ring: readonly P2[] }>(a: readonly A[], b: Finder<B>, f: (ring: P2[], x: A, y: B) => void): void {
  for (const x of a)
    b.near(boxOf(x.ring), (y) => {
      const r = common(x.ring, y.ring);
      if (r.length > 2 && area(r) > SPECK) f(r, x, y);
    });
}
/** 볼록한 조각에서 볼록한 자리를 뺀 나머지 조각들 */
export function without(ring: readonly P2[], hole: readonly P2[]): P2[][] {
  const out: P2[][] = [];
  let rest: P2[] = [...ring];
  for (let i = 0; i < hole.length && rest.length; i++) {
    const f = left(hole[i]!, hole[(i + 1) % hole.length]!);
    const off = keep(rest, (p) => -f(p));
    if (off.length > 2 && area(off) > SPECK) out.push(off);
    rest = keep(rest, f);
  }
  return out;
}

export interface Piece {
  ring: P2[];
  /** 지반과 계획의 높이 */
  g: Plane;
  p: Plane;
  cut: boolean;
  /** 넓이와 부피 */
  area: number;
  sum: number;
}
/** 겹친 토막을 깎는 데와 쌓는 데로 가른다. 높이가 같은 데는 빠진다 */
export function cutFill(ring: readonly P2[], g: Plane, p: Plane): Piece[] {
  const d = (c: P2): number => zAt(p, c) - zAt(g, c);
  return [true, false].flatMap((cut): Piece[] => {
    const r = keep(ring, cut ? (c) => -d(c) : d);
    if (r.length < 3) return [];
    let [all, sum] = [0, 0];
    const [o, d0] = [r[0]!, d(r[0]!)];
    for (let i = 2; i < r.length; i++) {
      const [q, s] = [r[i - 1]!, r[i]!];
      const m = ((q.x - o.x) * (s.y - o.y) - (s.x - o.x) * (q.y - o.y)) / 2;
      all += m;
      sum += (m * (d0 + d(q) + d(s))) / 3;
    }
    return Math.abs(sum) > 1e-12 ? [{ ring: r, g, p, cut, area: all, sum: Math.abs(sum) }] : [];
  });
}
