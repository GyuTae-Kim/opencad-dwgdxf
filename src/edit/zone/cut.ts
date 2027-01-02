/**
 * 물량 하나하나가 어느 구역에 얼마나 드는지(BILLQTY의 구역 — 832차). 화면을 모른다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 몫은 늘 더해 1이다: 구역마다의 몫, 어느 구역에도 들지 않은 몫, 구역이 겹친 데의 몫
 *  - 면의 것은 구역의 선에서 자른다. 선의 것은 선에서 자르거나 가운데가 든 데로, 방의 것은 가장 많이 든 데로 하거나 선에서 자른다. 하나씩 세는 것은 자르지 않고 한 구역에만
 *  - 구역의 선을 따라 놓인 선은 두 쪽에 반씩이다: 폭이 있는 벽은 선이 지나는 대로, 폭이 없는 선은 아주 좁은 띠로 본다
 * 자르는 법: 물량의 둘레와 구역의 둘레가 만나는 모든 x에서 세로로 끊으면 그 사이에서는 선이 서로 지나지 않아, 선과 선 사이의 사다리꼴마다 어느 구역인지가 하나로 정해진다
 * 일의 양: 물량마다 구역의 둘레가 그 상자를 지나지 않으면 점 하나만 본다. 지나면 그 상자에 닿은 변의 수 × 한 세로줄에 놓인 변의 수다
 */
import type { Vec2 } from '../../core/model';

export interface Zone {
  /** 둘레와 구멍(짝수 번 두르면 밖이다) */
  loops: readonly (readonly Vec2[])[];
  /** 몇째 구역의 것인지: 둘레가 여럿인 구역이 있다 */
  of: number;
}
/** 물량 하나. v = 그 양. id는 걸친 것을 셀 때 같은 것을 한 번만 세게 */
export type Piece =
  | { k: 'area' | 'room'; id: string; v: number; loops: readonly (readonly Vec2[])[]; /** 방을 자를 때 넓이가 아니라 이 줄들의 길이로 나눈다(걸레받이 · 벽) */ rim?: readonly (readonly Vec2[])[]; /** 둘레의 토막마다 든 양: 문과 창이 난 데는 적다. 두 판을 견줄 때 쓴다(833차) */ bars?: readonly { pts: readonly Vec2[]; v: number }[] }
  /** 벽: 두께가 있는 조각들과, 거기서 뺀 문과 창 */
  | { k: 'wall'; id: string; v: number; loops: readonly (readonly Vec2[])[]; less: readonly { v: number; loop: readonly Vec2[] }[]; mid: Vec2; /** 벽의 두께(도면 단위): 두 판을 견줄 때 벽이 어느 쪽으로 뻗는지 안다(833차) */ t?: number }
  | { k: 'line'; id: string; v: number; pts: readonly Vec2[] }
  | { k: 'spot'; id: string; v: number; at: Vec2 }
  /** 자리를 모르는 것 */
  | { k: 'lost'; id: string; v: number };
export interface Rule {
  room: 'whole' | 'cut';
  line: 'cut' | 'mid';
  /** 겹친 데: 따로 둠 · 앞의 구역의 것 */
  over: 'apart' | 'first';
}
interface Edge {
  a: Vec2;
  b: Vec2;
  /** 구역의 차례. 물량의 것은 -1 */
  z: number;
}
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const boxOf = (pts: readonly Vec2[]): Box => pts.reduce((b, p) => ({ x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
const meets = (a: Box, b: Box): boolean => a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;
const inLoops = (loops: readonly (readonly Vec2[])[], p: Vec2): boolean => {
  let on = false;
  for (const l of loops) for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i]!.y > p.y !== l[j]!.y > p.y && p.x < ((l[j]!.x - l[i]!.x) * (p.y - l[i]!.y)) / (l[j]!.y - l[i]!.y) + l[i]!.x) on = !on;
  return on;
};
/** 폭이 없는 선과 점을 볼 때의 띠의 반폭(mm) */
const HALF = 2;
/** 묶음 하나에 드는 변의 수 */
const CHAIN = 32;

export class Splitter {
  private crossed = new Map<Piece['k'], Set<string>>();
  private readonly boxes: Box[];
  /** 둘레의 변들을 차례로 묶은 것과 그 상자: 굽은 둘레는 변이 수천이라 먼 묶음은 통째로 건너뛴다 */
  private readonly chains: { box: Box; pts: Vec2[] }[][];
  /** n = 구역의 수, k = 도면 단위 하나의 mm */
  constructor(
    private readonly zones: readonly Zone[],
    private readonly n: number,
    private readonly rule: Rule,
    private readonly k: number,
  ) {
    this.boxes = zones.map((z) => boxOf(z.loops.flat()));
    this.chains = zones.map((z) => z.loops.flatMap((l) => Array.from({ length: Math.ceil(l.length / CHAIN) }, (_, i) => ((pts) => ({ box: boxOf(pts), pts }))(Array.from({ length: Math.min(CHAIN, l.length - i * CHAIN) + 1 }, (_x, j) => l[(i * CHAIN + j) % l.length]!)))));
  }
  /** 물량들을 나눈 양(by): 구역마다, 그 뒤에 구역 밖 · 겹친 데 · 자리를 모르는 것. 더하면 v의 합이다. crossed = 구역의 선에 걸친 것들 */
  sums(list: readonly Piece[]): { by: number[]; crossed: ReadonlyMap<Piece['k'], ReadonlySet<string>> } {
    this.crossed = new Map();
    const out = Array.from({ length: this.n + 3 }, () => 0);
    for (const p of list) if (p.k === 'lost') out[this.n + 2]! += p.v;
    else this.share(p).forEach((s, i) => (out[i]! += s));
    return { by: out, crossed: this.crossed };
  }
  /** 그 자리가 구역마다 얼마나 드는지(도면 단위²). 겹친 데는 저마다 다 센다 */
  raws = (loops: readonly (readonly Vec2[])[]): number[] => this.cells(loops).raw;
  /** 그 자리를 덮은 구역들이 같은 조각마다: 넓이, 덮은 것들의 차례, 그 사다리꼴(온 자리가 한 조각이면 null). 두 판을 견줄 때 쓴다(833차) */
  cover(loops: readonly (readonly Vec2[])[], see: (v: number, own: readonly number[], quad: Vec2[] | null) => void): void {
    this.cells(loops, see);
  }
  private share(p: Exclude<Piece, { k: 'lost' }>): number[] {
    const { rule } = this;
    const all = (w: readonly number[], v: number): number[] => ((t) => (t > 0 ? w.map((x) => (v * x) / t) : this.only(this.n, v)))(w.reduce((a, b) => a + b, 0));
    const cross = (w: readonly number[]): void => ((t) => void (w.filter((x) => x > 1e-3 * t).length > 1 && ((s) => (s ? void s.add(p.id) : void this.crossed.set(p.k, new Set([p.id]))))(this.crossed.get(p.k))))(w.reduce((a, b) => a + b, 0));
    if (p.k === 'spot') {
      const c = this.cells([this.dot(p.at)]);
      cross(c.by);
      return this.only(this.home(c), p.v);
    }
    if (p.k === 'line') {
      const long = p.pts.slice(1).map((q, i) => Math.hypot(q.x - p.pts[i]!.x, q.y - p.pts[i]!.y));
      const sum = long.reduce((a, b) => a + b, 0);
      if (!(sum > 0)) return this.only(this.home(this.cells([this.dot(p.pts[0]!)])), p.v);
      const by = this.along(p.pts);
      cross(by);
      if (rule.line === 'cut') return all(by, p.v);
      let left = sum / 2;
      const i = long.findIndex((l) => (left -= l) <= 0);
      const [a, b] = [p.pts[i]!, p.pts[i + 1]!];
      const t = 1 + left / long[i]!;
      return this.only(this.home(this.cells([this.dot({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })])), p.v);
    }
    const c = this.cells(p.loops);
    cross(c.by);
    if (p.k === 'wall') {
      if (rule.line === 'mid') return this.only(this.home(this.cells([this.dot(p.mid)])), p.v);
      const gross = all(c.by, p.v + p.less.reduce((n, l) => n + l.v, 0));
      for (const l of p.less) all(this.cells([l.loop]).by, l.v).forEach((x, i) => (gross[i]! -= x));
      // 셈의 끝자리로 0보다 조금 작은 것
      return gross.map((x) => Math.max(0, x));
    }
    if (p.k === 'room') {
      if (rule.room === 'whole') return this.only(this.home(c), p.v);
      if (p.rim?.length) {
        const by = Array.from({ length: this.n + 2 }, () => 0);
        for (const l of p.rim) this.along(l).forEach((x, i) => (by[i]! += x));
        return all(by, p.v);
      }
    }
    return all(c.by, p.v);
  }
  private only = (i: number, v: number): number[] => Array.from({ length: this.n + 2 }, (_, j) => (i === j ? v : 0));
  private dot = ({ x, y }: Vec2): Vec2[] => ((h) => [{ x: x - h, y: y - h }, { x: x + h, y: y - h }, { x: x + h, y: y + h }, { x: x - h, y: y + h }])(HALF / this.k);
  /** 선을 따라 간 좁은 띠로 나눈 길이들 */
  private along(pts: readonly Vec2[]): number[] {
    const out = Array.from({ length: this.n + 2 }, () => 0);
    const box = boxOf(pts);
    // 온 줄이 한 구역이면 토막마다 보지 않는다
    const h = HALF / this.k;
    const near = this.boxes.some((b, z) => meets(b, { x0: box.x0 - h, y0: box.y0 - h, x1: box.x1 + h, y1: box.y1 + h }) && this.zones[z]!.loops.some((l) => l.length > 0));
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1]!, pts[i]!];
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      if (!(l > 0)) continue;
      if (!near) {
        out[this.n]! += l;
        continue;
      }
      const [u, v] = [(-(b.y - a.y) * h) / l, ((b.x - a.x) * h) / l];
      const { by } = this.cells([[{ x: a.x + u, y: a.y + v }, { x: a.x - u, y: a.y - v }, { x: b.x - u, y: b.y - v }, { x: b.x + u, y: b.y + v }]]);
      const t = by.reduce((p, q) => p + q, 0);
      if (t > 0) by.forEach((x, j) => (out[j]! += (l * x) / t));
      else out[this.n]! += l;
    }
    return out;
  }
  /** 통째로 넣을 자리: 가장 많이 든 구역. 밖에 더 많으면 밖, 두 구역에 똑같이 다 들었으면 겹친 데의 규칙 */
  private home({ raw, out, area }: { raw: number[]; out: number; area: number }): number {
    let best = -1;
    raw.forEach((v, i) => v > 0 && (best < 0 || v > raw[best]! + 1e-9 * area) && (best = i));
    if (best < 0 || out > raw[best]! + 1e-9 * area) return this.n;
    const twins = raw.filter((v) => v >= raw[best]! - 1e-9 * area).length > 1 && raw.reduce((a, b) => a + b, 0) + out > area * (1 + 1e-9) + 1e-9 * area;
    return twins && this.rule.over === 'apart' ? this.n + 1 : best;
  }
  /** 자리(고리들)의 넓이를 구역마다: by = 규칙대로 나눈 것(밖과 겹친 데까지), raw = 겹친 데를 저마다 다 센 것 */
  private cells(loops: readonly (readonly Vec2[])[], see?: (v: number, own: readonly number[], quad: Vec2[] | null) => void): { by: number[]; raw: number[]; out: number; area: number } {
    const { n, zones, boxes } = this;
    const by = Array.from({ length: n + 2 }, () => 0);
    const raw = Array.from({ length: n }, () => 0);
    const box = boxOf(loops.flat());
    const o = { x: box.x0, y: box.y0 };
    const edges: Edge[] = [];
    const edge = (a: Vec2, b: Vec2, z: number): void => void ((a.x !== b.x || a.y !== b.y) && edges.push({ a: { x: a.x - o.x, y: a.y - o.y }, b: { x: b.x - o.x, y: b.y - o.y }, z }));
    /** 상자를 지나지 않는 구역: 온 자리가 안이거나 밖이다 */
    const held: number[] = [];
    const mid = { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
    zones.forEach((z, i) => {
      if (!meets(boxes[i]!, box)) return;
      const near = this.chains[i]!.filter((c) => c.box.x1 >= box.x0 && c.box.x0 <= box.x1 && c.box.y0 <= box.y1);
      const cuts = near.some((c) => c.box.y1 >= box.y0 && c.pts.some((a, j) => j > 0 && crossesBox(c.pts[j - 1]!, a, box)));
      if (!cuts) return void (inLoops(z.loops, mid) && held.push(i));
      for (const c of near) for (let j = 1; j < c.pts.length; j++) edge(c.pts[j - 1]!, c.pts[j]!, i);
    });
    const give = (v: number, own: readonly number[]): void => {
      // 이름이 같은 둘레 둘이 겹친 데는 겹친 것이 아니다
      const ins = own.length > 1 ? [...new Set(own.map((i) => zones[i]!.of))].sort((a, b) => a - b) : own.map((i) => zones[i]!.of);
      for (const i of ins) raw[i]! += v;
      by[!ins.length ? n : ins.length > 1 && this.rule.over === 'apart' ? n + 1 : ins[0]!]! += v;
    };
    if (!edges.length) {
      const area = Math.abs(loops.reduce((m, l) => m + Math.abs(ringArea(l, o)) * (loops.length > 1 && inside(l, loops) ? -1 : 1), 0));
      give(area, held);
      see?.(area, held, null);
      return { by, raw, out: held.length ? 0 : area, area };
    }
    for (const l of loops) l.forEach((a, i) => edge(a, l[(i + 1) % l.length]!, -1));
    const wide = { x0: 0, x1: box.x1 - box.x0 };
    const tall = box.y1 - box.y0;
    const xs = [wide.x0, wide.x1];
    // 상자의 폭에 걸친 변만 본다. 위에 있는 것은 아무 일도 하지 않고, 아래에 있는 것은 그 위의 안팎만 뒤집는다: 아래의 변들은 이어진 데에서 서로 지워지므로 꺾여 되돌아가는 데에서만 끊는다
    const live: Edge[] = [];
    const under = new Map<number, Map<number, number>>();
    for (const e of edges) {
      const [x0, x1] = e.a.x < e.b.x ? [e.a.x, e.b.x] : [e.b.x, e.a.x];
      if (x1 <= wide.x0 || x0 >= wide.x1 || x0 === x1 || (e.a.y > tall && e.b.y > tall)) continue;
      if (e.a.y >= 0 || e.b.y >= 0) {
        live.push(e);
        for (const p of [e.a, e.b]) if (p.x > wide.x0 && p.x < wide.x1) xs.push(p.x);
        continue;
      }
      let m = under.get(e.z);
      if (!m) under.set(e.z, (m = new Map()));
      m.set(x0, (m.get(x0) ?? 0) + 1);
      m.set(x1, (m.get(x1) ?? 0) - 1);
    }
    /** 구역마다 아래에서 뒤집히는 자리들 */
    const flips = [...under].map(([z, m]) => ({ z, at: [...m].filter(([, n]) => n).sort((a, b) => a[0] - b[0]) }));
    for (const { at } of flips) for (const [x] of at) if (x > wide.x0 && x < wide.x1) xs.push(x);
    // 왼쪽 끝의 차례로: 저마다 x가 겹치는 것만 견준다
    const [left, right] = [(e: Edge): number => Math.min(e.a.x, e.b.x), (e: Edge): number => Math.max(e.a.x, e.b.x)];
    live.sort((p, q) => left(p) - left(q));
    for (let i = 0; i < live.length; i++)
      for (let j = i + 1; j < live.length && left(live[j]!) < right(live[i]!); j++) {
        const [p, q] = [live[i]!, live[j]!];
        if (p.z === q.z) continue;
        const x = crossX(p, q);
        if (x !== null && x > wide.x0 && x < wide.x1) xs.push(x);
      }
    xs.sort((a, b) => a - b);
    let now: Edge[] = [];
    let next = 0;
    for (let i = 1; i < xs.length; i++) {
      const [x0, x1] = [xs[i - 1]!, xs[i]!];
      if (!(x1 - x0 > 0)) continue;
      const m = (x0 + x1) / 2;
      while (next < live.length && left(live[next]!) < m) now.push(live[next++]!);
      now = now.filter((e) => right(e) > m);
      const rows = now.map((e) => ({ y: yAt(e, m), z: e.z, e })).sort((a, b) => a.y - b.y);
      let on = false;
      const ins = new Set(held);
      for (const { z, at } of flips) if (at.reduce((n, [x, k]) => (x < m ? n + k : n), 0) % 2) ins.add(z);
      rows.forEach((r, j) => {
        if (r.z < 0) on = !on;
        else if (!ins.delete(r.z)) ins.add(r.z);
        const above = rows[j + 1];
        if (on && above && above.y > r.y) {
          const v = (x1 - x0) * (above.y - r.y);
          give(v, [...ins]);
          see?.(v, [...ins], [[r.e, x0], [r.e, x1], [above.e, x1], [above.e, x0]].map(([e, x]) => ({ x: (x as number) + o.x, y: yAt(e as Edge, x as number) + o.y })));
        }
      });
    }
    const out = by[n]!;
    return { by, raw, out, area: by.reduce((a, b) => a + b, 0) };
  }
}
const yAt = ({ a, b }: Edge, x: number): number => a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y);
function crossX(p: Edge, q: Edge): number | null {
  const [x0, x1] = [Math.max(Math.min(p.a.x, p.b.x), Math.min(q.a.x, q.b.x)), Math.min(Math.max(p.a.x, p.b.x), Math.max(q.a.x, q.b.x))];
  if (!(x1 > x0)) return null;
  const [d0, d1] = [yAt(p, x0) - yAt(q, x0), yAt(p, x1) - yAt(q, x1)];
  return d0 * d1 < 0 ? x0 + ((x1 - x0) * d0) / (d0 - d1) : null;
}
/** 선분이 상자에 닿는지 */
function crossesBox(a: Vec2, b: Vec2, { x0, y0, x1, y1 }: Box): boolean {
  let [t0, t1] = [0, 1];
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, x0, x1], [a.y, b.y - a.y, y0, y1]] as const) {
    if (d === 0) {
      if (p < lo || p > hi) return false;
      continue;
    }
    const [s, e] = [(lo - p) / d, (hi - p) / d];
    t0 = Math.max(t0, Math.min(s, e));
    t1 = Math.min(t1, Math.max(s, e));
  }
  return t0 <= t1;
}
const ringArea = (l: readonly Vec2[], o: Vec2): number => l.reduce((n, p, i) => ((q) => n + (p.x - o.x) * (q.y - o.y) - (q.x - o.x) * (p.y - o.y))(l[(i + 1) % l.length]!), 0) / 2;
/** 다른 고리 안에 든 고리(구멍)인지 */
const inside = (l: readonly Vec2[], all: readonly (readonly Vec2[])[]): boolean => l.length > 1 && ((p) => inLoops(all.filter((o) => o !== l), p))({ x: (l[0]!.x + l[1]!.x) / 2, y: (l[0]!.y + l[1]!.y) / 2 });

/**
 * 정수 n을 몫대로 나눈다: 더하면 꼭 n이다. 저마다 제 몫에서 끝수를 버리고, 남은 것을 버린 끝수가 큰 데부터 하나씩(같으면 앞의 것부터)
 * step = 쪼갤 수 없는 낱개 하나(개수의 물량은 1,000이 한 개다)
 */
export function apportion(n: bigint, by: readonly number[], step = 1n): bigint[] {
  const all = by.reduce((a, b) => a + b, 0);
  const lots = n / step;
  const out = by.map((w) => (all > 0 ? BigInt(Math.floor((Number(lots) * w) / all + 1e-9)) : 0n));
  const rest = by.map((w, i) => ({ i, f: all > 0 ? (Number(lots) * w) / all - Number(out[i]!) : 0 })).sort((a, b) => b.f - a.f || a.i - b.i);
  let left = lots - out.reduce((a, b) => a + b, 0n);
  for (let k = 0; left > 0n && rest.length; k++, left--) out[rest[k % rest.length]!.i]!++;
  // 셈의 끝자리로 하나를 더 준 것
  for (let k = rest.length - 1; left < 0n && k >= 0; k--) if (out[rest[k]!.i]! > 0n) (out[rest[k]!.i]!--, left++);
  return out.map((v, i) => v * step + (i === rest[0]?.i ? n % step : 0n));
}
