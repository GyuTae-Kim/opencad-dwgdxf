/**
 * 한 줄 위에서 일부만 겹친 선 찾기(도면층 물량표 — 784차). 화면과 앱을 모른다. 꼭 같은 것은 twins.ts가 먼저 골라낸다.
 *
 *  - 곧은 토막은 짧은 쪽의 두 끝이 긴 쪽의 직선에서 공차 안이고 함께 놓인 길이가 있으면 겹친 것이다. 원 · 호는 짧은 쪽의 다섯 점이 긴 쪽의 원에서 공차 안일 때.
 *    이 앱의 OVERKILL이 살짝 돌아간 선을 보는 규칙과 같다. 공차는 twins.ts의 두 배(처음 값 100만분의 2)다: 여섯 자리로 적은 좌표는 두 선의 끝에서 저마다
 *    100만분의 0.7까지 어긋난다. 함께 놓인 길이가 공차의 천 배(0.002)도 안 되면 끝이 맞닿은 것이다
 *  - 겹친 길이는 덮은 겹의 수에서 하나를 뺀 만큼이다: 셋이 겹친 자리는 두 번 센다. 서로 걸친 선들의 이어진 겹친 자리 하나가 한 곳이고,
 *    셋이 겹친 자리는 두 곳이다
 *  - 짝은 방향으로 찾는다: 겹치려면 방향이 공차 ÷ 짧은 길이만큼만 달라야 한다. 방향이 가까운 토막이 많으면(가로 · 세로) 그 방향을 가로축으로 눕힌 상자 나무에서
 *    찾는다. 나란한 토막의 상자는 눕히면 실처럼 가늘어, 길거나 기울었어도 같은 줄에 놓인 것끼리만 만난다
 *  - 일의 양: 토막의 수 n에 대해 n log n(호는 실제로 겹친 짝의 수를 더한 것). 간직하는 것은 토막마다 두 끝(수 여섯)과 번호 둘
 */
import { type BoxTree, FAN, boxTree } from './pdfsnap';
import { STRAIGHT, type Trace } from './twins';

/** 같은 도면층의 토막들. 곧은 것은 두 끝(6), 굽은 것은 가운데 · 켤레 반지름 둘 · 시작 각 · 도는 각(11) */
class Store {
  n = 0;
  private data: Float64Array;
  private tols = new Float32Array(64);
  private who = new Int32Array(64);
  constructor(private readonly wide: number) {
    this.data = new Float64Array(64 * wide);
  }
  add(v: readonly number[], from: number, tol: number, owner: number): void {
    if (this.n === this.who.length) {
      const grow = <T extends Float64Array | Float32Array | Int32Array>(old: T, to: T): T => (to.set(old as never), to);
      this.data = grow(this.data, new Float64Array(this.data.length * 2));
      this.tols = grow(this.tols, new Float32Array(this.n * 2));
      this.who = grow(this.who, new Int32Array(this.n * 2));
    }
    const o = this.n * this.wide;
    for (let i = 0; i < this.wide; i++) this.data[o + i] = v[from + i]!;
    this.tols[this.n] = tol;
    this.who[this.n++] = owner;
  }
  get v(): Float64Array {
    return this.data;
  }
  tol(i: number): number {
    return this.tols[i]!;
  }
  owner(i: number): number {
    return this.who[i]!;
  }
}

/** 한 도면층의 겹친 자리: 곳의 수, 두 번 넘게 든 길이, 겹친 것을 담은 객체들의 번호 */
export interface Shared {
  n: number;
  len: number;
  owners: Set<number>;
}

/** 함께 놓인 길이가 공차의 이만큼은 되어야 겹친 것이다 */
const APART = 1024;
/** 방향의 창에 든 것이 이보다 적으면 하나씩 견준다 */
const FEW = 48;
/** 방향을 이만큼씩 갈라 나무를 짓는다 */
const FANS = 1024;
/** 갈래의 바깥으로 함께 담는 각: 가장 짧은 토막의 창 */
const EDGE = 20 / APART;
/** 한 갈래에서 눕히는 방향의 수 */
const FRAMES = 8;
/** 가로와 세로처럼 흔한 방향이 갈래의 금에 놓이지 않게 돌린 각 */
const TURN = 0.1234;
/** 수직에 가까운 토막은 평면도에서 방향을 알 수 없어 옆에서 본다: 평면의 길이가 높이의 이 비율이 안 되는 것(금에 가까운 것은 둘 다) */
const STEEP = 0.01;

/** 두 토막의 공차가 다르면(원점에서 먼 데를 거쳐 온 것) 짧은 쪽의 이만큼 배까지만 큰 쪽을 따른다: 아득히 먼 점까지 그은 선이 그 곁의 것을 모두 겹쳤다고 하지 않게 */
const LOOSE = 8;
const slackOf = (i: number, j: number, b: Store): number => 2 * Math.min(Math.max(b.tol(i), b.tol(j)), (LOOSE / 2) * b.tol(i));

type Rest = () => Promise<unknown>;
type Box = { minX: number; minY: number; maxX: number; maxY: number };

/** 나무 하나에 담는 상자의 수: 짓는 동안 쉬지 못하므로 많으면 나눠 짓는다 */
const LUMP = 8192;
interface Lump {
  tree: BoxTree;
  ids: ArrayLike<number>;
  /** 마디마다 그 아래에서 가장 긴 것의 길이 */
  most: Float64Array;
}
/** 상자들의 나무. 세로의 차례로 나눠 담아, 가늘게 누운 상자를 찾을 때 한두 나무만 내려간다 */
async function plant(ids: ArrayLike<number>, boxOf: (id: number) => Box, longOf: (id: number) => number, rest: Rest): Promise<Lump[]> {
  const n = ids.length;
  let order: ArrayLike<number> = ids;
  if (n > LUMP) {
    const mid = new Float64Array(n);
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      if (!(i & 1023)) await rest();
      const b = boxOf(ids[i]!);
      mid[i] = (b.minY + b.maxY) / 2;
      lo = Math.min(lo, mid[i]!);
      hi = Math.max(hi, mid[i]!);
    }
    const rows = 4 * Math.ceil(n / LUMP) * 64;
    const rowOf = (i: number): number => (hi > lo ? Math.min(rows - 1, Math.floor(((mid[i]! - lo) / (hi - lo)) * rows)) : 0);
    const at = new Int32Array(rows + 1);
    for (let i = 0; i < n; i++) at[rowOf(i) + 1]!++;
    for (let k = 0; k < rows; k++) at[k + 1]! += at[k]!;
    const put = new Int32Array(n);
    for (let i = 0; i < n; i++) put[at[rowOf(i)]!++] = ids[i]!;
    order = put;
  }
  const out: Lump[] = [];
  for (let k = 0; k < n; k += LUMP) {
    await rest();
    const own = Array.prototype.slice.call(order, k, k + LUMP) as number[];
    const tree = boxTree(own.length, (z) => boxOf(own[z]!));
    const { levels, order: leaf } = tree;
    const most = new Float64Array(levels.at(-1)!);
    leaf.forEach((z, i) => (most[i] = longOf(own[z]!)));
    for (let l = 1; l + 1 < levels.length; l++) for (let i = levels[l - 1]!; i < levels[l]!; i++) {
      const up = levels[l]! + Math.floor((i - levels[l - 1]!) / FAN);
      most[up] = Math.max(most[up]!, most[i]!);
    }
    out.push({ ids: own, tree, most });
  }
  return out;
}
const stack = new Int32Array(FAN * 32);
/** 네모에 닿는, 길이가 least 이상인 것마다 부른다. on이 참을 돌려주면 그친다(pdfsnap.ts climb과 같은 길. 토막마다 물으므로 배열을 만들지 않는다) */
function visit(lumps: readonly Lump[], x0: number, y0: number, x1: number, y1: number, least: number, on: (id: number) => boolean): void {
  for (const { tree, ids, most } of lumps) {
    const { levels, boxes, order } = tree;
    let [top, l] = [0, levels.length - 2];
    if (l < 0) continue;
    stack[top++] = levels[l]!;
    stack[top++] = l;
    while (top) {
      l = stack[--top]!;
      const i = stack[--top]!;
      const o = i * 4;
      if (boxes[o]! > x1 || boxes[o + 2]! < x0 || boxes[o + 1]! > y1 || boxes[o + 3]! < y0 || most[i]! < least) continue;
      if (!l) {
        if (on(ids[order[i]!]!)) return;
        continue;
      }
      const from = levels[l - 1]! + (i - levels[l]!) * FAN;
      for (let j = Math.min(from + FAN, levels[l]!) - 1; j >= from; j--) {
        stack[top++] = j;
        stack[top++] = l - 1;
      }
    }
  }
}

/** 길이가 같은 것들의 차례. 번호를 뒤섞은 것이라 같은 길이가 줄지어 있어도 뒤에 오는 것을 금세 만난다 */
const rankOf = (i: number): number => Math.imul(i + 1, 0x9e3779b1) >>> 0;

/** 이어진 것끼리 묶기 */
class Links {
  private readonly up: Int32Array;
  constructor(n: number) {
    this.up = Int32Array.from({ length: n }, (_, i) => i);
  }
  root(i: number): number {
    const { up } = this;
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  }
  join(i: number, j: number): void {
    this.up[this.root(i)] = this.root(j);
  }
  /** 둘 넘게 묶인 것들 */
  groups(): number[][] {
    const by = new Map<number, number[]>();
    for (let i = 0; i < this.up.length; i++) {
      const r = this.root(i);
      if (r === i && !by.has(i)) continue;
      const l = by.get(r);
      if (l) l.push(i);
      else by.set(r, [r, i]);
    }
    return [...by.values()].map((l) => [...new Set(l)]);
  }
}

/** 구간들이 두 겹 넘게 덮은 길이와 곳의 수. 끝이 slack 안에서 만나면 한자리로 본다. ring = 한 바퀴의 길이(원이면) */
export function doubled(spans: readonly (readonly [number, number])[], slack: number, ring = 0): { n: number; len: number } {
  const marks: { x: number; d: number }[] = [];
  let [whole, total] = [0, 0];
  const on = (x: number): number => (ring ? ((x % ring) + ring) % ring : x);
  for (const [a, b] of spans) {
    if (ring && b - a >= ring - slack) {
      whole++;
      continue;
    }
    marks.push({ x: on(a), d: 1 }, { x: on(b), d: -1 });
    total += b - a;
  }
  if (!marks.length) return { n: Math.max(0, whole - 1), len: Math.max(0, whole - 1) * ring };
  marks.sort((p, q) => p.x - q.x);
  const spots: { x: number; d: number }[] = [];
  for (const { x, d } of marks) {
    const last = spots.at(-1);
    if (last && x - last.x <= slack) last.d += d;
    else spots.push({ x, d });
  }
  if (ring && spots.length > 1 && spots[0]!.x + ring - spots.at(-1)!.x <= slack) spots[0]!.d += spots.pop()!.d;
  // 자리마다 거기서 다음 자리까지 덮은 겹의 수
  let c = 0;
  const steps = spots.map(({ x, d }, i) => ({ c: (c += d), gap: i + 1 < spots.length ? spots[i + 1]!.x - x : ring ? spots[0]!.x + ring - x : 0 }));
  // 원에서는 어디서 세기 시작했는지에 따라 겹의 수가 한꺼번에 어긋난다: 길이의 합으로 맞춘다
  const base = ring ? whole + Math.round((total - steps.reduce((t, q) => t + q.c * q.gap, 0)) / ring) : 0;
  let [n, len, low] = [0, 0, Infinity];
  steps.forEach((q, i) => {
    const now = base + q.c;
    const was = i || ring ? base + steps.at(i - 1)!.c : 0;
    if (now > was) n += Math.max(0, now - Math.max(1, was));
    len += Math.max(0, now - 1) * q.gap;
    low = Math.min(low, now);
  });
  // 한 바퀴를 모두 덮은 겹은 시작한 자리가 없다
  return { n: n + (ring ? Math.max(0, low - 1) : 0), len };
}

/** 곧은 토막들 */
async function lines(b: Store, out: Shared, rest: Rest): Promise<void> {
  const { n, v } = b;
  const long = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 6;
    long[i] = Math.hypot(v[o + 3]! - v[o]!, v[o + 4]! - v[o + 1]!, v[o + 5]! - v[o + 2]!);
  }
  let links: Links | null = null;
  /** 쉰 뒤로 견준 짝의 수 */
  let work = 0;
  /** 짧은 i가 긴 j와 겹쳤는지: i의 두 끝이 j의 직선에서 공차 안이고 함께 놓인 길이가 있다. j가 덮은 i의 끝(첫 끝 1 · 둘째 끝 2)의 합이고, 겹치지 않았으면 0 */
  const meet = (i: number, j: number): number => {
    const [p, q, l] = [i * 6, j * 6, long[j]!];
    const tol = slackOf(i, j, b);
    const [dx, dy, dz] = [(v[q + 3]! - v[q]!) / l, (v[q + 4]! - v[q + 1]!) / l, (v[q + 5]! - v[q + 2]!) / l];
    let [lo, hi, ends] = [Infinity, -Infinity, 0];
    for (let k = 0; k < 6; k += 3) {
      const [x, y, z] = [v[p + k]! - v[q]!, v[p + k + 1]! - v[q + 1]!, v[p + k + 2]! - v[q + 2]!];
      if (Math.abs(x * dy - y * dx) > tol || Math.abs(x * dz - z * dx) > tol || Math.abs(y * dz - z * dy) > tol) return 0;
      const t = x * dx + y * dy + z * dz;
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
      if (t >= -tol && t <= l + tol) ends |= k ? 2 : 1;
    }
    return Math.min(hi, l) - Math.max(lo, 0) > APART * tol ? ends : 0;
  };
  const pair = (i: number, j: number): number => {
    work++;
    const ends = long[i]! < long[j]! || (long[i] === long[j] && rankOf(i) < rankOf(j)) ? meet(i, j) : 0;
    if (ends) (links ??= new Links(n)).join(i, j);
    return ends;
  };

  /** 두 축(ix, iy)의 평면에서 본 방향으로 짝을 찾는다 */
  const look = async (ids: Int32Array, ix: number, iy: number): Promise<void> => {
    const m = ids.length;
    if (m < 2) return;
    const turn = new Float64Array(m);
    /** 방향이 이만큼까지 다른 것과 겹칠 수 있다 */
    const wide = new Float64Array(m);
    for (let k = 0; k < m; k++) {
      const o = ids[k]! * 6;
      const [dx, dy] = [v[o + 3 + ix]! - v[o + ix]!, v[o + 3 + iy]! - v[o + iy]!];
      const t = (Math.atan2(dy, dx) + TURN + 2 * Math.PI) % Math.PI;
      turn[k] = t;
      wide[k] = (2.1 * LOOSE * b.tol(ids[k]!)) / Math.sqrt(dx * dx + dy * dy) + 1e-15;
    }
    // 방향의 칸마다 차례로 늘어놓는다
    const bins = Math.min(1 << 21, 2 * m);
    const binOf = (t: number): number => Math.max(0, Math.min(bins - 1, Math.floor((t / Math.PI) * bins)));
    const start = new Int32Array(bins + 1);
    for (let k = 0; k < m; k++) start[binOf(turn[k]!) + 1]!++;
    for (let k = 0; k < bins; k++) start[k + 1]! += start[k]!;
    const row = new Int32Array(m);
    const at = start.slice();
    for (let k = 0; k < m; k++) row[at[binOf(turn[k]!)]!++] = k;
    /** 방향이 [from, to]인 칸들의 구간(π에서 0으로 이어진다) */
    const spansOf = (from: number, to: number): [number, number][] => {
      const l: [number, number][] = [[start[binOf(Math.max(0, from))]!, start[binOf(Math.min(Math.PI, to)) + 1]!]];
      if (from < 0) l.push([start[binOf(from + Math.PI)]!, m]);
      if (to >= Math.PI) l.push([0, start[binOf(to - Math.PI) + 1]!]);
      return l;
    };
    interface Frame {
      t: number;
      c: number;
      s: number;
      lumps: Lump[];
    }
    const fans = new Map<number, Frame[]>();
    const boxIn = (k: number, c: number, s: number): Box => {
      const o = ids[k]! * 6;
      const [x0, y0, x1, y1] = [v[o + ix]!, v[o + iy]!, v[o + 3 + ix]!, v[o + 3 + iy]!];
      const [a, d, e, f] = [x0 * c + y0 * s, y0 * c - x0 * s, x1 * c + y1 * s, y1 * c - x1 * s];
      return { minX: Math.min(a, e), minY: Math.min(d, f), maxX: Math.max(a, e), maxY: Math.max(d, f) };
    };
    const step = Math.PI / FANS;
    for (let k = 0; k < m; k++) {
      if (!(k & 63) || work > 4000) {
        work = 0;
        await rest();
      }
      const [t, w] = [turn[k]!, wide[k]!];
      const plain = t >= w && t + w < Math.PI;
      if (plain && start[binOf(t + w) + 1]! - start[binOf(t - w)]! < 2) continue;
      const spans = spansOf(t - w, t + w);
      const some = spans.reduce((c, [p, q]) => c + q - p, 0);
      if (some < 2) continue;
      const i = ids[k]!;
      if (some <= FEW) {
        for (const [p, q] of spans)
          for (let r = p; r < q; r++) {
            const g = row[r]!;
            const d = Math.abs(turn[g]! - t);
            if (Math.min(d, Math.PI - d) <= w) pair(i, ids[g]!);
          }
        continue;
      }
      const fan = Math.floor(t / step);
      let frames = fans.get(fan);
      if (!frames) fans.set(fan, (frames = []));
      let f = frames.length < FRAMES ? frames.find((q) => Math.abs(q.t - t) < 1e-9) : frames.reduce((p, q) => (Math.abs(q.t - t) < Math.abs(p.t - t) ? q : p));
      if (!f) {
        const own = spansOf(fan * step - EDGE, (fan + 1) * step + EDGE).flatMap(([p, q]) => Array.from(row.subarray(p, q)));
        const [c, s] = [Math.cos(t - TURN), Math.sin(t - TURN)];
        frames.push((f = { t, c, s, lumps: await plant(own, (z) => boxIn(z, c, s), (z) => long[ids[z]!]!, rest) }));
      }
      // 겹친 둘 가운데 긴 것은 짧은 것의 한 끝을 덮는다. 한 점을 덮은 것들은 서로 겹쳤으니 끝마다 하나만 찾아 이으면 묶음이 다 이어진다: 한 줄에 수만 개가 쌓여도 짝을 모두 보지 않는다(나무에서도 더 긴 것이 든 가지로만 내려간다)
      const pad = 2 * LOOSE * b.tol(i);
      const box = boxIn(k, f.c, f.s);
      let ends = 0;
      visit(f.lumps, box.minX, box.minY - pad, box.maxX, box.maxY + pad, long[i]!, (z) => (ends |= pair(i, ids[z]!)) === 3);
    }
  };
  const plan: number[] = [];
  const side: number[] = [];
  for (let i = 0; i < n; i++) {
    const o = i * 6;
    const [flat, tall] = [Math.hypot(v[o + 3]! - v[o]!, v[o + 4]! - v[o + 1]!), Math.abs(v[o + 5]! - v[o + 2]!)];
    if (flat > 0.9 * STEEP * tall) plan.push(i);
    if (flat < 1.1 * STEEP * tall) side.push(i);
  }
  await look(Int32Array.from(plan), 0, 1);
  await look(Int32Array.from(side), 2, 0);

  for (const group of (links as Links | null)?.groups() ?? []) {
    await rest();
    const top = group.reduce((p, q) => (long[q]! > long[p]! ? q : p));
    const [q, l] = [top * 6, long[top]!];
    const [dx, dy, dz] = [(v[q + 3]! - v[q]!) / l, (v[q + 4]! - v[q + 1]!) / l, (v[q + 5]! - v[q + 2]!) / l];
    let tol = 0;
    const spans = group.map((i): [number, number] => {
      const p = i * 6;
      const [a, c] = [0, 3].map((k) => (v[p + k]! - v[q]!) * dx + (v[p + k + 1]! - v[q + 1]!) * dy + (v[p + k + 2]! - v[q + 2]!) * dz) as [number, number];
      out.owners.add(b.owner(i));
      tol = Math.max(tol, b.tol(i));
      return a < c ? [a, c] : [c, a];
    });
    const got = doubled(spans, APART * tol);
    out.n += got.n;
    out.len += got.len;
  }
}

/** 원과 호들 */
async function rounds(b: Store, out: Shared, rest: Rest): Promise<void> {
  const { n, v } = b;
  if (n < 2) return;
  const len3 = (o: number): number => Math.hypot(v[o]!, v[o + 1]!, v[o + 2]!);
  const r = Float64Array.from({ length: n }, (_, i) => len3(i * 11 + 3));
  const long = r.map((q, i) => q * Math.min(2 * Math.PI, Math.abs(v[i * 11 + 10]!)));
  const at = (i: number, k: number): [number, number, number] => {
    const o = i * 11;
    const a = v[o + 9]! + v[o + 10]! * k;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return [0, 1, 2].map((d) => v[o + d]! + v[o + 3 + d]! * c + v[o + 6 + d]! * s) as [number, number, number];
  };
  /** 원 j의 평면에서 본 점 p: 두 축의 좌표와 높이 */
  const into = (j: number, [x, y, z]: readonly [number, number, number]): [number, number, number] => {
    const o = j * 11;
    const q = [x - v[o]!, y - v[o + 1]!, z - v[o + 2]!];
    const dotAt = (k: number): number => (q[0]! * v[o + k]! + q[1]! * v[o + k + 1]! + q[2]! * v[o + k + 2]!) / r[j]!;
    const [a, c] = [dotAt(3), dotAt(6)];
    const off = [0, 1, 2].map((d) => q[d]! - (a * v[o + 3 + d]! + c * v[o + 6 + d]!) / r[j]!);
    return [a, c, Math.hypot(off[0]!, off[1]!, off[2]!)];
  };
  /** 호 i가 원 j 위에서 차지하는 구간(호의 길이로) */
  const spanOn = (i: number, j: number): [number, number] => {
    const angle = (k: number): number => ((p) => Math.atan2(p[1], p[0]))(into(j, at(i, k)));
    const sweep = Math.min(2 * Math.PI, Math.abs(v[i * 11 + 10]!));
    const [from, near] = [angle(0), angle(Math.min(1, 1 / Math.max(1, sweep)))];
    // 조금 간 자리로 도는 쪽을 안다
    const ahead = (near - from + 4 * Math.PI) % (2 * Math.PI) < Math.PI;
    return ahead ? [from * r[j]!, (from + sweep) * r[j]!] : [(from - sweep) * r[j]!, from * r[j]!];
  };
  const five = (i: number): [number, number, number][] => [0, 0.25, 0.5, 0.75, 1].map((k) => at(i, k));
  /** 다섯 점의 네모를 점 사이의 부푼 만큼 넓힌 것 */
  const boxOf = (i: number): Box => {
    const pts = five(i);
    const by = r[i]! * (1 - Math.cos(long[i]! / r[i]! / 8)) + 2 * LOOSE * b.tol(i);
    const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const [x, y] of pts) [box.minX, box.minY, box.maxX, box.maxY] = [Math.min(box.minX, x - by), Math.min(box.minY, y - by), Math.max(box.maxX, x + by), Math.max(box.maxY, y + by)];
    return box;
  };
  const lumps = await plant(Int32Array.from({ length: n }, (_, i) => i), boxOf, (i) => long[i]!, rest);
  const links = new Links(n);
  /** 같은 원일 수 있는 것들 */
  const near: number[] = [];
  let any = false;
  let work = 0;
  for (let i = 0; i < n; i++) {
    if (!(i & 63)) await rest();
    // 짧은 호의 점들이 공차 안이면 두 가운데는 이만큼까지 떨어질 수 있다
    const reach = (4 * LOOSE * b.tol(i)) / (1 - Math.cos(Math.min(Math.PI, long[i]! / r[i]!) / 2));
    const [x, y] = [v[i * 11]!, v[i * 11 + 1]!];
    const box = boxOf(i);
    near.length = 0;
    visit(lumps, box.minX, box.minY, box.maxX, box.maxY, long[i]!, (j) => {
      if (j !== i && Math.abs(r[i]! - r[j]!) <= reach && Math.abs(v[j * 11]! - x) <= reach && Math.abs(v[j * 11 + 1]! - y) <= reach && (long[i]! < long[j]! || i < j)) near.push(j);
      return false;
    });
    if (!near.length) continue;
    const pts = five(i);
    for (const j of near) {
      if (!(++work & 63)) await rest();
      const tol = slackOf(i, j, b);
      if (pts.some((p) => ((q) => q[2] > tol || Math.abs(Math.hypot(q[0], q[1]) - r[j]!) > tol)(into(j, p)))) continue;
      const ring = 2 * Math.PI * r[j]!;
      const [own, his] = [spanOn(i, j), spanOn(j, j)];
      const shared = [-1, 0, 1].reduce((s, t) => s + Math.max(0, Math.min(own[1] + t * ring, his[1]) - Math.max(own[0] + t * ring, his[0])), 0);
      if (shared <= APART * tol) continue;
      links.join(i, j);
      any = true;
    }
  }
  if (!any) return;
  for (const group of links.groups()) {
    await rest();
    const top = group.reduce((p, q) => (long[q]! > long[p]! ? q : p));
    for (const i of group) out.owners.add(b.owner(i));
    const got = doubled(group.map((i) => spanOn(i, top)), APART * group.reduce((t, i) => Math.max(t, b.tol(i)), 0), 2 * Math.PI * r[top]!);
    out.n += got.n;
    out.len += got.len;
  }
}

/** 도면층마다 토막을 모았다가 겹친 자리를 찾는다 */
export class Overlaps {
  private readonly by = new Map<string, { straight: Store; round: Store }>();

  /** 도면층 layer의 곡선 하나(twins.ts의 모양) */
  add(layer: string, { kinds, at, v, rings }: Trace, tol: number, owner: number): void {
    let l = this.by.get(layer);
    if (!l) this.by.set(layer, (l = { straight: new Store(6), round: new Store(11) }));
    const least = APART * tol;
    const real = (long: number): boolean => long > least && long < Infinity;
    kinds.forEach((kind, i) => {
      const o = at[i]!;
      if (kind === STRAIGHT && real(Math.hypot(v[o + 3]! - v[o]!, v[o + 4]! - v[o + 1]!, v[o + 5]! - v[o + 2]!))) l.straight.add(v, o, tol, owner);
    });
    for (let o = 0; o < rings.length; o += 11) if (real(Math.hypot(rings[o + 3]!, rings[o + 4]!, rings[o + 5]!) * Math.abs(rings[o + 10]!))) l.round.add(rings, o, tol, owner);
  }

  /** 도면층마다의 겹친 자리. 본 도면층의 토막은 바로 버린다 */
  async *shared(rest: Rest): AsyncGenerator<[string, Shared]> {
    for (const [layer, { straight, round }] of this.by) {
      this.by.delete(layer);
      const out: Shared = { n: 0, len: 0, owners: new Set() };
      await lines(straight, out, rest);
      await rounds(round, out, rest);
      if (out.n) yield [layer, out];
    }
  }
}
