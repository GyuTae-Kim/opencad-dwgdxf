/**
 * 면적 산출 근거(AREABASIS)에서 고른 닫힌 도형들의 사이를 가른다(821차): 저를 가로지르는 것, 같은 것을 두 번 그린 것, 안에 들어 빼는 것, 서로 겹쳐 셈할 수 없는 것, 조금 벌어진 이웃. 화면을 모른다. 규칙은 모두 정한 것이다
 *  - 안에 들었는지는 귀의 자리가 아니라 겹친 넓이로 안다: 샤프트와 계단은 대개 바깥 도형의 변에 붙어 있다
 *  - 넓이의 차이가 least(적는 넓이의 끝자리의 반)보다 작은 것은 같은 것으로 본다: 1 mm쯤 삐져나온 샤프트도 안에 든 것이다. 꼭 반이면 다른 것이다(827차: 좌표의 끝자리에 따라 갈리던 것)
 *  - 일부만 겹친 둘은 어느 쪽의 것인지 도면이 말하지 않는다: 둘 다 셈하지 않는다. 빼는 도형끼리 겹치면 그것들을 품은 도형을 셈하지 않는다
 * 일의 양: 두른 상자가 겹치는 쌍마다 두 도형의 귀의 수의 곱
 */
import { pieceToCurve } from '../hatch/curves';
import { buildGraph } from '../hatch/graph';
import { areaOf, meetOf } from '../wallqty/poly';
import { facesOf } from '../wallqty/faces';
import type { Pt } from './split';

export interface Outline {
  /** 편 고리. 첫 점을 되풀이하지 않는다 */
  ring: readonly Pt[];
  /** 둥근 변을 펴며 넓이가 어긋났을 수 있는 만큼(도면 단위의 제곱) */
  off: number;
}
export type Clash = 'self' | 'over' | 'isle';
export interface Related {
  /** 더하는 것마다: 도형과 거기서 빼는 것들. why가 있으면 셈하지 않는다. by = 겹친 상대 */
  tops: { i: number; isles: number[]; why?: Clash; by: number[] }[];
  /** 다른 것과 꼭 같아 뺀 것 */
  twins: number[];
}

type Box = [number, number, number, number];
const boxOf = (r: readonly Pt[]): Box => r.reduce<Box>((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
const turned = (r: readonly Pt[]): Pt[] => (areaOf(r) < 0 ? [...r].reverse() : [...r]);
const side = (a: Pt, b: Pt, c: Pt): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** 두 도형이 겹친 넓이. 귀가 적은 쪽을 한 점에서 부챗살로 편 세모들로 자른다(파인 데의 세모는 뺀다) */
export function shared(p: readonly Pt[], q: readonly Pt[]): number {
  const [a, b] = p.length >= q.length ? [p, q] : [q, p];
  const o = b[0]!;
  const near = (r: readonly Pt[]): Pt[] => turned(r.map((v) => ({ x: v.x - o.x, y: v.y - o.y })));
  const [x, y] = [near(a), near(b)];
  let sum = 0;
  for (let i = 1; i + 1 < y.length; i++) {
    const tri = [y[0]!, y[i]!, y[i + 1]!];
    const s = areaOf(tri);
    if (s) sum += Math.sign(s) * areaOf(meetOf(x, s < 0 ? tri.reverse() : tri));
  }
  return sum;
}

/** 고리가 저를 가로지르는지: 돈 수가 두 번이거나, 거꾸로 돈 데와 바로 돈 데가 함께 있다. 한 점이나 한 줄에서 닿기만 한 것은 아니다 */
export function crossesItself(ring: readonly Pt[]): boolean {
  const n = ring.length;
  if (n < 4) return false;
  const b = boxOf(ring);
  // 어떤 단위와 자리에서도 같은 셈이 되게
  const k = 1e4 / (Math.max(b[2] - b[0], b[3] - b[1]) || 1);
  const r = ring.map((p) => ({ x: (p.x - b[0]) * k, y: (p.y - b[1]) * k }));
  const slack = 1e-3;
  const edges = r.map((a, i) => ((c) => ({ a, b: c, i, x0: Math.min(a.x, c.x) - slack, x1: Math.max(a.x, c.x) + slack, y0: Math.min(a.y, c.y) - slack, y1: Math.max(a.y, c.y) + slack }))(r[(i + 1) % n]!)).sort((p, q) => p.x0 - q.x0);
  const meet = (p: (typeof edges)[number], q: (typeof edges)[number]): boolean => {
    const apart = (a: Pt, c: Pt, u: Pt, v: Pt): boolean => ((s, t, l) => (s > l && t > l) || (s < -l && t < -l))(side(a, c, u), side(a, c, v), slack * Math.hypot(c.x - a.x, c.y - a.y));
    return !apart(p.a, p.b, q.a, q.b) && !apart(q.a, q.b, p.a, p.b);
  };
  let touched = false;
  for (let i = 0; i < n && !touched; i++) for (let j = i + 1; j < n && edges[j]!.x0 <= edges[i]!.x1 && !touched; j++) ((p, q) => (touched = Math.abs(p.i - q.i) > 1 && Math.abs(p.i - q.i) < n - 1 && p.y0 <= q.y1 && q.y0 <= p.y1 && meet(p, q)))(edges[i]!, edges[j]!);
  if (!touched) return false;
  const curves = r.flatMap((a, i) => ((c) => (Math.hypot(c.x - a.x, c.y - a.y) > slack ? [pieceToCurve({ k: 'line', a, b: c })!] : []))(r[(i + 1) % n]!));
  const { faces } = facesOf(buildGraph(curves, { mergeTol: slack, sampleTol: 1, gapTol: 0 }));
  const turns = faces.slice(1).filter((f) => f.area > 1).map(({ at: p }) => r.reduce((m, a, i) => ((c) => (a.y > p.y !== c.y > p.y && p.x < ((c.x - a.x) * (p.y - a.y)) / (c.y - a.y) + a.x ? m + (c.y > a.y ? 1 : -1) : m))(r[(i + 1) % n]!), 0));
  return turns.some((w) => Math.abs(w) > 1) || (turns.some((w) => w > 0) && turns.some((w) => w < 0));
}

export function relate(list: readonly Outline[], least: number): Related {
  const wild = list.map((s) => crossesItself(s.ring));
  const boxes = list.map((s) => boxOf(s.ring));
  const areas = list.map((s) => Math.abs(areaOf(((o) => s.ring.map((p) => ({ x: p.x - o.x, y: p.y - o.y })))(s.ring[0]!))));
  /** 저마다를 품은 것들과, 일부만 겹친 것들 */
  const [over, clash] = [list.map((): number[] => []), list.map((): number[] => [])];
  const twins = new Set<number>();
  const order = list.map((_, i) => i).filter((i) => !wild[i]).sort((a, b) => boxes[a]![0] - boxes[b]![0]);
  order.forEach((i, at) => {
    for (let k = at + 1; k < order.length && boxes[order[k]!]![0] < boxes[i]![2]; k++) {
      const j = order[k]!;
      const [p, q] = [boxes[i]!, boxes[j]!];
      if (p[1] >= q[3] || q[1] >= p[3]) continue;
      // 큰 것과 작은 것. 같으면 앞의 것이 크다
      const [big, small] = areas[i]! > areas[j]! || (areas[i] === areas[j] && i < j) ? [i, j] : [j, i];
      const [A, a] = [areas[big]!, areas[small]!];
      const o = shared(list[big]!.ring, list[small]!.ring);
      const noise = 1e-9 * A;
      const slack = Math.max(least - noise, noise) + list[i]!.off + list[j]!.off;
      if (o <= Math.min(slack, a / 2)) continue;
      if (a - o > slack) (clash[big]!.push(small), clash[small]!.push(big));
      else if (A - o <= slack && a > 2 * slack) twins.add(Math.max(big, small));
      else over[small]!.push(big);
    }
  });
  const own = (l: readonly number[]): number[] => l.filter((x) => !twins.has(x));
  const tops = list.flatMap((_, i): Related['tops'] => {
    if (wild[i]) return [{ i, isles: [], why: 'self', by: [] }];
    if (twins.has(i) || own(over[i]!).length % 2) return [];
    const deep = own(over[i]!).length;
    const isles = list.flatMap((_x, k) => (!twins.has(k) && !wild[k] && own(over[k]!).length === deep + 1 && over[k]!.includes(i) ? [k] : []));
    const by = own(clash[i]!);
    if (by.length) return [{ i, isles, why: 'over', by }];
    return [{ i, isles, by: [], ...(isles.some((k) => own(clash[k]!).length) ? { why: 'isle' as const } : {}) }];
  });
  return { tops, twins: [...twins].sort((a, b) => a - b) };
}

/** 나란히 마주 본 변 사이가 조금 벌어진 두 도형: [a, b, 틈]. from ~ to의 틈만 본다 */
export function slits(rings: readonly (readonly Pt[])[], from: number, to: number): [number, number, number][] {
  const boxes = rings.map(boxOf);
  const out: [number, number, number][] = [];
  const all = rings.map((r) => ((q) => q.map((a, i) => ((b) => ({ a, b, l: Math.hypot(b.x - a.x, b.y - a.y) }))(q[(i + 1) % q.length]!)).filter((e) => e.l > 10 * to))(turned(r)));
  const order = rings.map((_, i) => i).sort((a, b) => boxes[a]![0] - boxes[b]![0]);
  order.forEach((i, at) => {
    for (let k = at + 1; k < order.length && boxes[order[k]!]![0] <= boxes[i]![2] + to; k++) {
      const j = order[k]!;
      const [p, q] = [boxes[i]!, boxes[j]!];
      if (p[1] > q[3] + to || q[1] > p[3] + to) continue;
      let best = Infinity;
      for (const e of all[i]!)
        for (const f of all[j]!) {
          const [ux, uy] = [(e.b.x - e.a.x) / e.l, (e.b.y - e.a.y) / e.l];
          // 맞은편을 보는 나란한 변만
          if (Math.abs((f.b.x - f.a.x) * uy - (f.b.y - f.a.y) * ux) > 0.002 * f.l || (f.b.x - f.a.x) * ux + (f.b.y - f.a.y) * uy >= 0) continue;
          const [s, t] = [f.a, f.b].map((v) => (v.x - e.a.x) * ux + (v.y - e.a.y) * uy) as [number, number];
          if (Math.min(e.l, Math.max(s, t)) - Math.max(0, Math.min(s, t)) < 0.3 * Math.min(e.l, f.l)) continue;
          const gap = (f.a.x - e.a.x) * uy - (f.a.y - e.a.y) * ux;
          if (gap >= from && gap <= to) best = Math.min(best, gap);
        }
      if (best < Infinity) out.push(i < j ? [i, j, best] : [j, i, best]);
    }
  });
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
