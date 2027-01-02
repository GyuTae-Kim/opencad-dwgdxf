/**
 * 바닥판의 둘레와 뚫린 데(IFCEXPORT — 835차). 모두 mm다. 둘레는 벽의 바깥을 이은 고리이거나 도면층 하나의 선이 두른 것이고, 계단과 승강로의 둘레를 뺀다
 *  - 고리들을 한 평면에 놓고 선이 나눈 면마다 바닥인지 물은 뒤, 바닥인 면들의 가장자리를 다시 잇는다: 뚫을 데가 겹치거나 이웃하거나 둘레에 걸쳐도 입체 하나가 된다
 *  - 명세(IfcArbitraryProfileDefWithVoids)는 안쪽 둘레끼리도, 바깥 둘레와도 닿지 않아야 한다고 한다. 한 점에서 닿은 것은 답하지 않는다
 * 일의 양: 면을 나누는 셈 한 번, 면마다 고리의 점의 수
 */
import type { Vec2 } from '../../core/model';
import { type Curve, pieceToCurve } from '../hatch/curves';
import { type Graph, buildGraph, pointInRing } from '../hatch/graph';
import { far } from '../runs/plane';
import { facesOf, loopsOf } from '../wallqty/faces';
import { signedOf } from './model';

export interface Plate {
  /** 반시계로 도는 바깥 둘레 */
  ring: Vec2[];
  holes: Vec2[][];
}
type Seg = readonly [Vec2, Vec2];
/** 이보다 좁은 바닥과 뚫린 데는 버린다(mm²) */
const CRUMB = 100;
/** 도면층의 선에서 바닥으로 볼 가장 작은 둘레(mm²) */
const LEAST = 1e6;
/** 벽의 바깥에서 온 고리의 점은 이미 한 점으로 모인 것이라 좁게, 그린 선의 끝은 벽을 읽을 때와 같이 3 mm까지 잇는다 */
const [FINE, DRAWN] = [0.05, 3];

const within = (l: readonly Vec2[], p: Vec2): boolean => pointInRing(p.x, p.y, l.map((q) => q.x), l.map((q) => q.y));
const graphOf = (segs: readonly Seg[], tol: number): Graph => buildGraph(segs.flatMap(([a, b]): Curve[] => ((c) => (c ? [c] : []))(far(a, b) > tol / 10 ? pieceToCurve({ k: 'line', a, b }) : null)), { mergeTol: tol, sampleTol: 2, gapTol: 0 });
const sides = (l: readonly Vec2[]): Seg[] => l.map((p, i) => [p, l[(i + 1) % l.length]!]);
/** 곧은 변 위의 점을 뺀다 */
const straight = (l: readonly Vec2[]): Vec2[] => l.filter((p, i) => ((a, b) => Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 0.01 * far(a, b) || (p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y) < 0)(l[(i + l.length - 1) % l.length]!, l[(i + 1) % l.length]!));

/** 도면층의 선들이 두른 둘레: 겹겹이면 바깥 것은 바닥이고 그 안의 것은 뚫린 데다. 칸을 나눈 선은 바닥의 안이다 */
export function outlinesOf(segs: readonly Seg[]): { outer: Vec2[][]; holes: Vec2[][] } {
  const g = graphOf(segs, DRAWN);
  const loops = loopsOf(g);
  const { face } = facesOf(g, loops);
  const out = loops.filter((l) => l.area < -LEAST / 100).map((l) => ({ l, ring: l.xs.map((x, i): Vec2 => ({ x, y: l.ys[i]! })) }));
  /** 겹겹의 깊이: 다른 것의 속에 든 만큼. 바깥의 면에 닿은 것은 0 */
  const deep = out.map(({ l }) => (face[l.walk[0]!] === 0 ? 0 : out.filter((o) => o.l !== l && g.comp[g.start(o.l.walk[0]!)] !== g.comp[g.start(l.walk[0]!)] && o.l.area < l.area && pointInRing(l.xs[0]!, l.ys[0]!, o.l.xs, o.l.ys)).length));
  return { outer: out.flatMap(({ l, ring }, i) => (deep[i]! % 2 === 0 && -l.area >= LEAST ? [ring] : [])), holes: out.flatMap(({ ring }, i) => (deep[i]! % 2 ? [ring] : [])) };
}

/** 둘레들에서 뚫을 데를 뺀 바닥판들. keep = 뚫은 데(중정)의 안에 따로 선 건물의 둘레. 한 점에서 맞닿은 둘레가 남으면 null */
export function platesOf(outer: readonly (readonly Vec2[])[], holes: readonly (readonly Vec2[])[], keep: readonly (readonly Vec2[])[] = []): Plate[] | null {
  const g = graphOf([...outer, ...holes, ...keep].flatMap(sides), FINE);
  const { faces, face } = facesOf(g);
  const solid = faces.map((f, i) => i > 0 && outer.some((l) => within(l, f.at)) && (!holes.some((l) => within(l, f.at)) || keep.some((l) => within(l, f.at))));
  // 바닥이 왼쪽에 놓이게 도는 가장자리들
  const from = new Map<number, number[]>();
  const rims: number[] = [];
  g.pieces.forEach((p, i) => {
    if (!p.alive || solid[face[2 * i]!] === solid[face[2 * i + 1]!]) return;
    const h = solid[face[2 * i]!] ? 2 * i : 2 * i + 1;
    rims.push(h);
    from.set(g.start(h), [...(from.get(g.start(h)) ?? []), h]);
  });
  // 한 점에서 두 가장자리가 나가면 거기서 맞닿았다
  if ([...from.values()].some((l) => l.length > 1)) return null;
  const seen = new Set<number>();
  const rings: Vec2[][] = [];
  for (const h0 of rims) {
    if (seen.has(h0)) continue;
    const ring: Vec2[] = [];
    for (let h: number | undefined = h0; h !== undefined && !seen.has(h); h = from.get(g.end(h))?.[0]) {
      seen.add(h);
      ring.push({ x: g.vx[g.start(h)]!, y: g.vy[g.start(h)]! });
    }
    rings.push(straight(ring));
  }
  const plates = rings.filter((l) => signedOf(l) > CRUMB).map((ring): Plate => ({ ring, holes: [] }));
  for (const l of rings) {
    if (signedOf(l) >= -CRUMB) continue;
    const home = plates.filter((p) => within(p.ring, l[0]!)).sort((a, b) => signedOf(a.ring) - signedOf(b.ring))[0];
    home?.holes.push(l);
  }
  return plates.sort((a, b) => a.ring[0]!.x - b.ring[0]!.x || a.ring[0]!.y - b.ring[0]!.y);
}
export const flatOf = (p: Plate): number => Math.abs(signedOf(p.ring)) - p.holes.reduce((n, l) => n + Math.abs(signedOf(l)), 0);
