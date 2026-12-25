/**
 * 784차: 눈금을 그은 한 줄(직선이나 원) 위에 그린 토막들의 손셈. 칸마다 덮은 것을 하나씩 세어 두 번 든 겹을 낸다. 앱의 셈(끝을 훑는 길)을 쓰지 않는다
 */
import type { V3 } from './qtyplan';

/** 줄에 그린 토막 하나: 눈금 a에서 b까지 */
export interface Drawn {
  a: number;
  b: number;
  /** 이 토막 하나뿐인 객체: 앞의 것과 꼭 같으면 겹친 것(twins)이다 */
  solo: boolean;
  /** 담은 맨 위 객체와 그린 차례 */
  owner: string;
  /** 닫힌 도형이면 그 이름과, 칸마다 안쪽이 있는 쪽(1 · −1. 변이 아니거나 정할 수 없으면 0) */
  shape?: string;
  side?: (cell: number) => number;
}
/** 곳, 두 번 든 길이, 꼭 같은 것의 수, 그 길이, 두 번 든 것을 담은 객체들 */
export interface Count { n: number; len: number; twins: number; same: number; owners: Set<string> }
export const blank = (): Count => ({ n: 0, len: 0, twins: 0, same: 0, owners: new Set() });

/** 칸 하나를 덮은 것들에서 두 번 든 겹: 안쪽이 왼쪽인 도형과 오른쪽인 도형이 다 있으면 그 둘은 이웃이다 */
export function twiceIn(l: readonly Drawn[], cell: number): number {
  const sides = new Set<number>();
  for (const s of l) if (s.shape && l.filter((x) => x.shape === s.shape).length === 1) sides.add(s.side!(cell));
  return Math.max(0, l.length - (sides.has(1) && sides.has(-1) ? 2 : 1));
}

/** 한 줄의 답을 out에 더하고 가장 많은 겹을 돌려준다. widths = 칸마다의 길이 */
export function tally(out: Count, widths: readonly number[], ring: boolean, all: readonly Drawn[], rank: ReadonlyMap<string, number>): number {
  const kept: Drawn[] = [];
  const cells = widths.length;
  const width = (s: Drawn): number => Array.from({ length: s.b - s.a }, (_, i) => widths[(s.a + i) % cells]!).reduce((a, b) => a + b, 0);
  for (const s of [...all].sort((x, y) => rank.get(x.owner)! - rank.get(y.owner)!)) {
    const same = (x: Drawn): boolean => x.solo && s.solo && ((x.a === s.a && x.b === s.b) || (ring && x.b - x.a === cells && s.b - s.a === cells));
    if (kept.some(same)) [out.twins, out.same] = [out.twins + 1, out.same + width(s)];
    else kept.push(s);
  }
  const on = (list: readonly Drawn[]): Drawn[][] => widths.map((_, c) => list.filter((s) => (c >= s.a && c < s.b) || (ring && c + cells < s.b)));
  // 한 칸이라도 함께 덮은 것끼리 한 묶음이다. 끝이 맞닿기만 한 두 묶음은 따로 센다
  const groups: Drawn[][] = [];
  const full = on(kept);
  for (const s of kept) {
    const mine = groups.filter((g) => full.some((l) => l.includes(s) && g.some((x) => l.includes(x))));
    for (const g of mine) groups.splice(groups.indexOf(g), 1);
    groups.push([s, ...mine.flat()]);
  }
  let most = 0;
  for (const g of groups) {
    const lists = on(g);
    const twice = lists.map((l, c) => twiceIn(l, c));
    const deep = Math.max(...twice);
    most = Math.max(most, deep);
    twice.forEach((t, c) => {
      out.len += t * widths[c]!;
      if (t) for (const s of lists[c]!) out.owners.add(s.owner);
    });
    // 겹마다 이어진 칸의 묶음을 센다
    for (let k = 1; k <= deep; k++) out.n += twice.filter((t, c) => t >= k && (ring || c ? twice.at(c - 1)! < k : true)).length || 1;
  }
  return most;
}

/** 다각형(평면)의 변 p → q의 왼쪽(1)과 오른쪽(−1) 가운데 안쪽인 쪽. 저를 가로지르면 0. 홀짝으로 센다 */
export function insideBeside(poly: readonly V3[], p: V3, q: V3): number {
  const [o, n] = [poly[0]!, poly.length];
  const at = (v: V3): [number, number] => [v[0] - o[0], v[1] - o[1]];
  const edges = poly.map((v, i) => [at(v), at(poly[(i + 1) % n]!)] as const);
  const turn = (a: [number, number], b: [number, number], c: [number, number]): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (!i && j === n - 1) continue;
      const [[a, b], [c, d]] = [edges[i]!, edges[j]!];
      if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) return 0;
    }
  const [a, b] = [at(p), at(q)];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const inside = (s: number): boolean => {
    const [x, y] = [(a[0] + b[0]) / 2 - (s * 1e-3 * (b[1] - a[1])) / l, (a[1] + b[1]) / 2 + (s * 1e-3 * (b[0] - a[0])) / l];
    return edges.reduce((odd, [[x0, y0], [x1, y1]]) => (y0 > y !== y1 > y && x < ((x1 - x0) * (y - y0)) / (y1 - y0) + x0 ? !odd : odd), false);
  };
  return inside(1) === inside(-1) ? 0 : inside(1) ? 1 : -1;
}
