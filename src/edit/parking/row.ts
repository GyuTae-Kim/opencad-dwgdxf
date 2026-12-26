/**
 * 주차 구획을 줄에 앉히는 셈(PARKING — 810차). 화면과 도면을 모르고 mm로만 본다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 구획은 폭 × 길이의 네모다. 비스듬한 줄에서도 네모가 통째로 들어가야 한 칸이다: 줄 끝에 남는 세모는 자리가 아니다
 *  - 줄의 좌표: x는 줄을 따라, y는 뒤(0)에서 차로 쪽으로. 뒤쪽 귀가 y = 0에 닿는다
 *  - 걸리는 자리는 어림하지 않는다: 볼록한 구획을 줄을 따라 밀 때 선 하나에 닿는 구간은 하나이고, 그 두 끝은 꼭짓점의 높이에서 난다. 그 구간들을 뺀 나머지의 왼쪽부터 놓으면 한 종류의 줄에서는 그것이 가장 많다
 *  - 스치는 것은 걸린 것이 아니다. 벽에 붙인 뒤쪽과 옆 칸은 맞닿는다
 * 일의 양: 줄 하나마다 그 높이의 띠에 든 선의 수
 */
import type { Vec2 } from '../../core/model';

export interface Kind {
  name: string;
  /** 폭과 길이(mm) */
  w: number;
  l: number;
}
export interface Lay {
  /** 줄과 구획이 이루는 각(도). 90 직각, 0 줄을 따라 나란히 */
  angle: number;
  /** 비스듬할 때 앞머리가 기우는 쪽: 1 줄의 앞, -1 줄의 뒤 */
  lean: 1 | -1;
}
export type Side = 1 | -1;

/** 스쳐도 되는 만큼(mm) */
export const SKIM = 0.5;

/** 줄에 놓인 구획 하나의 꼴. x의 가장 작은 값과 y의 가장 작은 값이 0이다 */
export interface Shape {
  kind: Kind;
  /** 뒤 왼쪽 귀(블록의 기준점)부터 폭 쪽으로 도는 네 귀 */
  pts: Vec2[];
  /** 줄을 따라 차지하는 길이와 줄의 깊이 */
  wide: number;
  deep: number;
  /** 폭과 길이의 방향(줄의 좌표) */
  e: Vec2;
  f: Vec2;
  /** 차로에 닿는 변의 x */
  mouth: [number, number];
}

/** 점들을 두른 네모: x0, y0, x1, y1 */
export const around = (pts: readonly Vec2[]): [number, number, number, number] => pts.reduce<[number, number, number, number]>((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);

/** side = 줄의 방향에서 차로가 왼쪽이면 1, 오른쪽이면 -1. 도면에서 뒤집히지 않은 블록이 되게 폭의 방향을 정한다 */
export function shapeOf(kind: Kind, { angle, lean }: Lay, side: Side): Shape {
  const t = (angle * Math.PI) / 180;
  const [c, s] = [angle === 90 ? 0 : Math.cos(t), angle === 0 ? 0 : Math.sin(t)];
  const f = { x: lean * c, y: s };
  const e = side > 0 ? { x: f.y, y: -f.x } : { x: -f.y, y: f.x };
  const { w, l } = kind;
  const raw = [[0, 0], [w, 0], [w, l], [0, l]].map(([p, q]) => ({ x: p! * e.x + q! * f.x, y: p! * e.y + q! * f.y }));
  const [x0, y0] = around(raw);
  const pts = raw.map((p) => ({ x: p.x - x0, y: p.y - y0 }));
  // 눕힌 것(길이가 줄을 따라감)은 긴 변이 차로에 닿는다
  const flat = w * c > l * s;
  const front = flat ? [...pts].sort((a, b) => b.y - a.y).slice(0, 2) : [pts[2]!, pts[3]!];
  const [, , wide, deep] = around(pts);
  const [m0, , m1] = around(front);
  return { kind, pts, wide, deep, e, f, mouth: [m0, m1] };
}

/** 볼록한 꼴이 그 높이에서 차지하는 x의 두 끝. 닿지 않으면 lo가 더 크다 */
function lowAt(pts: readonly Vec2[], y: number, high: boolean): number {
  let v = high ? -Infinity : Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = [pts[i]!, pts[i + 1 < pts.length ? i + 1 : 0]!];
    if ((a.y > y && b.y > y) || (a.y < y && b.y < y)) continue;
    if (a.y === b.y) v = high ? Math.max(v, a.x, b.x) : Math.min(v, a.x, b.x);
    else {
      const x = a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
      v = high ? Math.max(v, x) : Math.min(v, x);
    }
  }
  return v;
}
const spanAt = (pts: readonly Vec2[], y: number): [number, number] | null => ((lo, hi) => (lo <= hi ? ([lo, hi] as [number, number]) : null))(lowAt(pts, y, false), lowAt(pts, y, true));
/** 가로세로로 선 네모면 그 x. 가장 흔한 꼴이라 따로 셈한다 */
export const boxOf = (pts: readonly Vec2[]): [number, number] | null => {
  if (pts.length !== 4) return null;
  const [lo, hi] = [Math.min(pts[0]!.x, pts[2]!.x), Math.max(pts[0]!.x, pts[2]!.x)];
  return pts.every((p) => Math.abs(p.x - lo) < 1e-9 || Math.abs(p.x - hi) < 1e-9) ? [lo, hi] : null;
};

/** 꼴을 x로 밀 때 선 ab에 닿는 만큼들의 구간(두 끝은 스치는 것). 높이는 y0 ~ y1만 본다. box = boxOf(pts) */
export function hitSpan(pts: readonly Vec2[], a: Vec2, b: Vec2, y0: number, y1: number, box = boxOf(pts)): [number, number] | null {
  const lo = Math.max(y0, Math.min(a.y, b.y));
  const hi = Math.min(y1, Math.max(a.y, b.y));
  if (lo > hi) return null;
  const flat = a.y === b.y;
  const slope = flat ? 0 : (b.x - a.x) / (b.y - a.y);
  if (box) {
    const [p, q] = flat ? [a.x, b.x] : [a.x + (lo - a.y) * slope, a.x + (hi - a.y) * slope];
    return [Math.min(p, q) - box[1], Math.max(p, q) - box[0]];
  }
  let [from, to] = [Infinity, -Infinity];
  const look = (y: number): void => {
    const [l, r] = [lowAt(pts, y, false), lowAt(pts, y, true)];
    if (l > r) return;
    const x = a.x + (y - a.y) * slope;
    from = Math.min(from, (flat ? Math.min(a.x, b.x) : x) - r);
    to = Math.max(to, (flat ? Math.max(a.x, b.x) : x) - l);
  };
  look(lo);
  if (hi > lo) look(hi);
  for (const p of pts) if (p.y > lo && p.y < hi) look(p.y);
  return from < to ? [from, to] : null;
}

/** 앞의 것 바로 뒤에 다음 것을 놓을 때 두 시작 사이의 거리 */
export function stepOf(a: Shape, b: Shape): number {
  const top = Math.min(a.deep, b.deep);
  let most = 0;
  for (const y of [0, top, ...[...a.pts, ...b.pts].map((p) => p.y).filter((v) => v > 0 && v < top)]) {
    const [p, q] = [spanAt(a.pts, y), spanAt(b.pts, y)];
    if (p && q) most = Math.max(most, p[1] - q[0]);
  }
  return most;
}

/** 열린 구간들을 합친다. 끝이 맞닿은 둘 사이의 한 점은 남긴다: 꼭 들어가는 자리다 */
export function unite(list: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of list.sort((p, q) => p[0] - q[0])) {
    const last = out.at(-1);
    if (last && a < last[1] - 1e-6) last[1] = Math.max(last[1], b);
    else if (b - a > 1e-9) out.push([a, b]);
  }
  return out;
}

/** 줄 하나에 놓을 것: 차례마다의 꼴과, 그 꼴이 놓일 수 없는 자리(합친 열린 구간) */
export interface Pack {
  shape: (i: number) => Shape;
  blocked: (s: Shape) => readonly (readonly [number, number])[];
}
/** x0 ~ x1에 왼쪽부터 놓는다. back이면 오른쪽부터. 놓은 자리는 놓은 차례대로 */
export function pack(x0: number, x1: number, { shape, blocked }: Pack, back = false): { x: number; s: Shape }[] {
  const out: { x: number; s: Shape }[] = [];
  // 뒤에서부터는 거울에 비춰 앞에서부터로 센다: z = -x
  const lists = new Map<Shape, { list: readonly (readonly [number, number])[]; k: number }>();
  let [z, last]: [number, Shape | null] = [0, null];
  for (let i = 0; ; i++) {
    const s = shape(i);
    z = last ? z + (back ? stepOf(s, last) : stepOf(last, s)) : back ? s.wide - x1 : x0;
    let g = lists.get(s);
    if (!g) lists.set(s, (g = { list: back ? blocked(s).map(([a, b]) => [-b, -a] as const).reverse() : blocked(s), k: 0 }));
    while (g.k < g.list.length && g.list[g.k]![1] <= z + 1e-6) g.k++;
    while (g.k < g.list.length && g.list[g.k]![0] < z - 1e-6) z = g.list[g.k++]![1];
    if (back ? z > 1e-6 - x0 : z + s.wide > x1 + 1e-6) return out;
    out.push({ x: back ? -z || 0 : z, s });
    last = s;
  }
}

/** 선들을 높이의 띠로 나눠 둔 것(줄의 방향으로 돌린 좌표) */
export class Field {
  private readonly bins = new Map<number, number[]>();
  constructor(
    readonly segs: readonly { a: Vec2; b: Vec2 }[],
    private readonly step = 1000,
  ) {
    segs.forEach((s, i) => {
      for (let k = Math.floor(Math.min(s.a.y, s.b.y) / step); k <= Math.floor(Math.max(s.a.y, s.b.y) / step); k++) ((l) => (l ? void l.push(i) : void this.bins.set(k, [i])))(this.bins.get(k));
    });
  }
  /** 그 높이에 걸친 선들. 띠 여럿에 든 것은 한 번만 */
  *near(y0: number, y1: number): Generator<{ a: Vec2; b: Vec2 }> {
    const { step } = this;
    const first = Math.floor(y0 / step);
    for (let k = first; k <= Math.floor(y1 / step); k++)
      for (const i of this.bins.get(k) ?? []) {
        const s = this.segs[i]!;
        const low = Math.min(s.a.y, s.b.y);
        if (k > first && Math.floor(low / step) < k) continue;
        if (low <= y1 && Math.max(s.a.y, s.b.y) >= y0) yield s;
      }
  }
}

/** 점이 고리(들) 안인지: 구멍은 짝수 번 지나 빠진다 */
export function within(rings: readonly (readonly Vec2[])[], p: Vec2): boolean {
  let on = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = [ring[i]!, ring[j]!];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on;
    }
  return on;
}

/** 옆으로 clear만큼 넓힌 꼴(기둥과의 사이). 높이는 그대로 두고 보는 쪽에서 자른다 */
export const widened = ({ pts, e }: Shape, clear: number): Vec2[] => (clear > 0 ? pts.map((p, i) => ((k) => ({ x: p.x + k * e.x, y: p.y + k * e.y }))(i === 1 || i === 2 ? clear : -clear)) : pts);
/** 차로 쪽에 비어 있어야 하는 네모 */
export const aisleOf = ({ mouth: [a, b], deep }: Shape, aisle: number): Vec2[] => [{ x: a, y: deep }, { x: b, y: deep }, { x: b, y: deep + aisle }, { x: a, y: deep + aisle }];
