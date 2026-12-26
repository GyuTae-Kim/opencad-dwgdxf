/**
 * 점에서 삼각망을 짓는다(TERRAIN — 805차): 들로네 세모에 꺾이는 선을 변으로 넣는다. 화면과 도면을 모른다. 길이는 모두 m이고 원점은 가까운 데로 옮긴 것이다.
 *  - 자리를 2^26칸의 격자에 맞춘다(1 km에서 0.015 mm): 도는 방향의 셈이 배정밀도에 꼭 들어가 어긋나지 않는다. 동그라미 안인지는 어림이 아슬아슬할 때만 큰 정수로 다시 셈한다
 *  - 점을 왼쪽부터 하나씩 붙이고 변을 뒤집는다. 겹친 점은 하나로 본다(부르는 쪽이 높이를 정한다)
 *  - 꺾이는 선은 가로지르는 변을 뒤집어 넣는다(Sloan 1993의 길). 이미 넣은 선과 만나면 넣지 않고 거짓을 준다: 만나는 자리는 부르는 쪽이 먼저 점으로 나눈다
 */
export interface Tin {
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  /** 세모마다 세 점의 번호. 반시계 */
  tri: Int32Array;
  /** 변마다 맞은편 세모의 같은 변. 없으면 -1 */
  twin: Int32Array;
  /** 꺾이는 선의 변이면 1 */
  hard: Uint8Array;
}
const SIDE = 2 ** 26;
const next = (e: number): number => (e % 3 === 2 ? e - 2 : e + 1);
const prev = (e: number): number => (e % 3 === 0 ? e + 2 : e - 1);

export class Mesh {
  /** 격자에 맞춘 자리 */
  readonly X: Float64Array;
  readonly Y: Float64Array;
  /** 겹쳐서 쓰지 않은 점이 어느 점과 같은지. 제 것이면 그 번호 */
  readonly as: Int32Array;
  readonly tri: number[] = [];
  readonly twin: number[] = [];
  readonly hard: number[] = [];
  /** 점마다 거기서 나가는 변 하나 */
  private readonly out: Int32Array;
  readonly unit: number;
  private readonly x0: number;
  private readonly y0: number;

  constructor(x: ArrayLike<number>, y: ArrayLike<number>) {
    const n = x.length;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) [x0, y0, x1, y1] = [Math.min(x0, x[i]!), Math.min(y0, y[i]!), Math.max(x1, x[i]!), Math.max(y1, y[i]!)];
    this.unit = Math.max(x1 - x0, y1 - y0) / SIDE || 1;
    [this.x0, this.y0] = [x0, y0];
    this.X = Float64Array.from({ length: n }, (_, i) => Math.round((x[i]! - x0) / this.unit));
    this.Y = Float64Array.from({ length: n }, (_, i) => Math.round((y[i]! - y0) / this.unit));
    this.as = Int32Array.from({ length: n }, (_, i) => i);
    this.out = new Int32Array(n).fill(-1);
    this.sweep();
  }
  /** 격자의 자리를 m로 */
  place = (i: number): [number, number] => [this.x0 + this.X[i]! * this.unit, this.y0 + this.Y[i]! * this.unit];

  /** 반시계면 양수. 꼭 맞는 셈이다 */
  turn(a: number, b: number, c: number): number {
    const { X, Y } = this;
    return (X[b]! - X[a]!) * (Y[c]! - Y[a]!) - (Y[b]! - Y[a]!) * (X[c]! - X[a]!);
  }
  /** d가 반시계인 a b c의 동그라미 안이면 양수 */
  private within(a: number, b: number, c: number, d: number): number {
    const { X, Y } = this;
    const [ax, ay, bx, by, cx, cy] = [X[a]! - X[d]!, Y[a]! - Y[d]!, X[b]! - X[d]!, Y[b]! - Y[d]!, X[c]! - X[d]!, Y[c]! - Y[d]!];
    const [p, q, r] = [bx * cy - by * cx, cx * ay - cy * ax, ax * by - ay * bx];
    const [la, lb, lc] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
    const v = la * p + lb * q + lc * r;
    if (Math.abs(v) > 1e-14 * (la * Math.abs(p) + lb * Math.abs(q) + lc * Math.abs(r))) return v;
    const [Ax, Ay, Bx, By, Cx, Cy] = [ax, ay, bx, by, cx, cy].map(BigInt) as [bigint, bigint, bigint, bigint, bigint, bigint];
    const w = (Ax * Ax + Ay * Ay) * (Bx * Cy - By * Cx) + (Bx * Bx + By * By) * (Cx * Ay - Cy * Ax) + (Cx * Cx + Cy * Cy) * (Ax * By - Ay * Bx);
    return w > 0n ? 1 : w < 0n ? -1 : 0;
  }
  private link(a: number, b: number): void {
    this.twin[a] = b;
    if (b >= 0) this.twin[b] = a;
  }
  private add(a: number, b: number, c: number): number {
    const t = this.tri.length;
    this.tri.push(a, b, c);
    this.twin.push(-1, -1, -1);
    this.hard.push(0, 0, 0);
    [this.out[a], this.out[b], this.out[c]] = [t, t + 1, t + 2];
    return t;
  }
  /** 변 a를 뒤집는다. 두 세모의 다른 두 꼭짓점을 잇는 변이 된다 */
  private flip(a: number): void {
    const { tri, twin, hard, out } = this;
    const b = twin[a]!;
    const [al, ar, bl, br] = [next(a), prev(a), prev(b), next(b)];
    const [p0, p1] = [tri[ar]!, tri[bl]!];
    const [hb, ha] = [twin[bl]!, twin[ar]!];
    const [fb, fa] = [hard[bl]!, hard[ar]!];
    tri[a] = p1;
    tri[b] = p0;
    this.link(a, hb);
    this.link(b, ha);
    this.link(ar, bl);
    [hard[a], hard[b], hard[ar], hard[bl]] = [fb, fa, 0, 0];
    out[p1] = a;
    out[p0] = b;
    out[tri[al]!] = al;
    out[tri[br]!] = br;
  }

  private sweep(): void {
    const { X, Y, as } = this;
    const all = Array.from(X, (_, i) => i).sort((a, b) => X[a]! - X[b]! || Y[a]! - Y[b]! || a - b);
    const order: number[] = [];
    for (const i of all) ((l) => (l !== undefined && X[l] === X[i] && Y[l] === Y[i] ? void (as[i] = l) : void order.push(i)))(order.at(-1));
    let k = 2;
    while (k < order.length && this.turn(order[0]!, order[1]!, order[k]!) === 0) k++;
    if (k >= order.length) return;
    // 한 줄에 놓인 앞의 점들과 그 밖의 첫 점으로 부채
    const [apex, line] = [order[k]!, order.slice(0, k)];
    if (this.turn(line[0]!, line[1]!, apex) < 0) line.reverse();
    const hull = { next: new Int32Array(X.length), prev: new Int32Array(X.length) };
    const chain = [...line, apex];
    chain.forEach((v, i) => ((w) => ([hull.next[v], hull.prev[w]] = [w, v]))(chain[(i + 1) % chain.length]!));
    // 바깥 변마다의 반쪽 변은 뒤집어도 따라간다: 점에서 나가는 바깥 변
    const rim = new Int32Array(X.length).fill(-1);
    for (let i = 1; i < line.length; i++) {
      const t = this.add(line[i - 1]!, line[i]!, apex);
      if (i > 1) this.link(t + 2, t - 3 + 1);
      rim[line[i - 1]!] = t;
      if (i === 1) rim[apex] = t + 2;
      if (i === line.length - 1) rim[line[i]!] = t + 1;
    }
    const stack: number[] = [];
    for (let i = 0; i < this.tri.length; i++) stack.push(i);
    this.settle(stack, rim);
    for (let i = k + 1, last = apex; i < order.length; i++) {
      const p = order[i]!;
      // 앞에 붙인 점은 바깥에 있다. 거기서 두 쪽으로 보이는 바깥 변마다 세모를 붙인다
      let [lo, hi] = [last === apex && i === k + 1 ? this.seen(hull.next, p, order[i - 1]!) : last, 0];
      hi = lo;
      const made: number[] = [];
      while (this.turn(hi, hull.next[hi]!, p) < 0) {
        const w = hull.next[hi]!;
        const t = this.add(w, hi, p);
        this.link(t, rim[hi]!);
        if (made.length) this.link(t + 1, made.at(-1)! + 2);
        made.push(t);
        hi = w;
      }
      const first = made[0];
      const lastUp = made.at(-1);
      let down: number | undefined;
      while (this.turn(hull.prev[lo]!, lo, p) < 0) {
        const w = hull.prev[lo]!;
        const t = this.add(lo, w, p);
        this.link(t, rim[w]!);
        const before = down ?? first;
        if (before !== undefined) this.link(t + 2, down === undefined ? before + 1 : before + 1);
        made.push(t);
        down = t;
        lo = w;
      }
      [hull.next[lo], hull.prev[p], hull.next[p], hull.prev[hi]] = [p, lo, p === hi ? p : hi, p];
      rim[lo] = (down ?? first!) + 1;
      rim[p] = (lastUp ?? made[0]!) + 2;
      this.settle([...made], rim);
      last = p;
    }
  }
  /** 바깥에서 p가 보이는 점: 앞서 붙인 점 가운데 맨 오른쪽 */
  private seen(nextOf: Int32Array, p: number, from: number): number {
    let v = from;
    for (let i = 0; i <= this.X.length; i++) {
      if (this.turn(v, nextOf[v]!, p) < 0) return v;
      v = nextOf[v]!;
    }
    return from;
  }
  /** 동그라미 안에 맞은편 점이 든 변을 뒤집는다 */
  private settle(stack: number[], rim: Int32Array | null): void {
    const { tri, twin, hard } = this;
    while (stack.length) {
      const a = stack.pop()!;
      const b = twin[a]!;
      if (b < 0 || hard[a]) continue;
      const [ar, bl] = [prev(a), prev(b)];
      const [p0, p1] = [tri[ar]!, tri[bl]!];
      if (this.within(tri[a]!, tri[next(a)]!, p0, p1) <= 0) continue;
      const [hb, ha] = [twin[bl]!, twin[ar]!];
      this.flip(a);
      if (rim && hb < 0) rim[p1] = a;
      if (rim && ha < 0) rim[p0] = b;
      stack.push(a, b, next(a), next(b), prev(a), prev(b));
    }
  }

  // --- 꺾이는 선 -------------------------------------------------------------------------

  /** 점 v에서 나가는 변들을 돈다. f가 참을 주면 멈추고 그 변을 준다 */
  private around(v: number, f: (e: number) => boolean): number {
    const { twin } = this;
    const from = this.out[v]!;
    if (from < 0) return -1;
    let e = from;
    do {
      if (f(e)) return e;
      e = twin[prev(e)]!;
    } while (e >= 0 && e !== from);
    if (e === from) return -1;
    for (e = twin[from]!; e >= 0; e = twin[e]!) {
      e = next(e);
      if (e === from) return -1;
      if (f(e)) return e;
    }
    return -1;
  }
  /** 두 점을 잇는 변. 어느 쪽 반쪽이든. 없으면 -1 */
  edge(u: number, w: number): number {
    const { tri } = this;
    const e = this.around(u, (x) => tri[next(x)] === w || tri[prev(x)] === w);
    return e < 0 ? -1 : tri[next(e)] === w ? e : prev(e);
  }
  private fix(e: number): void {
    this.hard[e] = 1;
    if (this.twin[e]! >= 0) this.hard[this.twin[e]!] = 1;
  }
  /** a와 b를 잇는 변을 넣는다. 그 사이의 점을 지나면 나누어 넣는다. 먼저 넣은 선을 가로질러야 하면 거짓 */
  force(from: number, to: number): boolean {
    const { tri, twin, hard, X, Y } = this;
    let [a, b] = [this.as[from]!, this.as[to]!];
    while (a !== b) {
      const ahead = (v: number): boolean => (X[v]! - X[a]!) * (X[b]! - X[a]!) + (Y[v]! - Y[a]!) * (Y[b]! - Y[a]!) > 0;
      let onto = -1;
      const e = this.around(a, (x) => {
        const [u, w] = [tri[next(x)]!, tri[prev(x)]!];
        for (const v of [u, w]) if (v === b || (this.turn(a, b, v) === 0 && ahead(v))) return (onto = v) >= 0;
        return this.turn(a, b, u) < 0 && this.turn(a, b, w) > 0;
      });
      if (e < 0) return false;
      if (onto >= 0) {
        this.fix(this.edge(a, onto));
        a = onto;
        continue;
      }
      // 가로지르는 변들
      const across: [number, number][] = [];
      let h = next(e);
      let end = b;
      for (;;) {
        if (hard[h] || twin[h]! < 0) return false;
        across.push([tri[h]!, tri[next(h)]!]);
        const t = twin[h]!;
        const d = tri[prev(t)]!;
        if (d === b) break;
        const side = this.turn(a, b, d);
        if (side === 0) {
          end = d;
          break;
        }
        h = side > 0 ? next(t) : prev(t);
      }
      const fresh: [number, number][] = [];
      for (let left = 100 * across.length ** 2 + 1000; across.length; left--) {
        if (left < 0) return false;
        const [u, w] = across.shift()!;
        const x = this.edge(u, w);
        const [p, q] = [tri[prev(x)]!, tri[prev(twin[x]!)]!];
        // 두 세모가 이루는 네모가 볼록해야 뒤집힌다
        if (!(this.turn(p, q, u) * this.turn(p, q, w) < 0)) {
          across.push([u, w]);
          continue;
        }
        this.flip(x);
        if (p !== a && p !== end && q !== a && q !== end && this.turn(a, end, p) * this.turn(a, end, q) < 0) across.push([p, q]);
        else fresh.push([p, q]);
      }
      this.fix(this.edge(a, end));
      this.settle(fresh.map(([u, w]) => this.edge(u, w)).filter((x) => x >= 0), null);
      a = end;
    }
    return true;
  }

  done(z: ArrayLike<number>): Tin {
    const n = this.X.length;
    const at = Array.from({ length: n }, (_, i) => this.place(i));
    return { x: Float64Array.from(at, (p) => p[0]), y: Float64Array.from(at, (p) => p[1]), z: Float64Array.from({ length: n }, (_, i) => z[i]!), tri: Int32Array.from(this.tri), twin: Int32Array.from(this.twin), hard: Uint8Array.from(this.hard) };
  }
}

/** 닫힌 고리들의 안(홀짝)을 세모로. 고리가 저를 가로지르면 null */
export function fillLoops(loops: readonly (readonly { x: number; y: number }[])[]): { x: number; y: number }[][] | null {
  const pts = loops.flat();
  if (pts.length < 3) return [];
  const m = new Mesh(pts.map((p) => p.x), pts.map((p) => p.y));
  let from = 0;
  let ok = true;
  for (const l of loops) {
    l.forEach((_, i) => (ok &&= m.force(from + i, from + ((i + 1) % l.length))));
    from += l.length;
  }
  if (!ok) return null;
  const inside = insideOf(loops);
  const out: { x: number; y: number }[][] = [];
  for (let t = 0; t < m.tri.length; t += 3) {
    const c = [0, 1, 2].map((i) => pts[m.tri[t + i]!]!);
    if (inside({ x: (c[0]!.x + c[1]!.x + c[2]!.x) / 3, y: (c[0]!.y + c[1]!.y + c[2]!.y) / 3 })) out.push(c.map((p) => ({ x: p.x, y: p.y })));
  }
  return out;
}
/** 고리들의 안인지(홀짝) */
export const insideOf = (loops: readonly (readonly { x: number; y: number }[])[]) => ({ x, y }: { x: number; y: number }): boolean => {
  let inside = false;
  for (const l of loops) for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i]!.y > y !== l[j]!.y > y && x < ((l[j]!.x - l[i]!.x) * (y - l[i]!.y)) / (l[j]!.y - l[i]!.y) + l[i]!.x) inside = !inside;
  return inside;
};
