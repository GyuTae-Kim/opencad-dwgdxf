/**
 * 선이 나눈 면(벽 물량 816차에서 떼어 냄 — 기초 · 슬래브 물량과 함께 쓴다): 면마다 바깥 고리와 구멍, 그 안의 한 점, 두께. 모두 곧은 선이고 mm다
 * 일의 양: 면의 수 × 떨어진 묶음의 수
 */
import type { Vec2 } from '../../core/model';
import { type Graph, pointInRing, signedArea } from '../hatch/graph';
import { far } from '../runs/plane';

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }
export const boundsOf = (p: readonly Vec2[]): Bounds => p.reduce((b, q) => ({ minX: Math.min(b.minX, q.x), minY: Math.min(b.minY, q.y), maxX: Math.max(b.maxX, q.x), maxY: Math.max(b.maxY, q.y) }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });

export interface Loop {
  walk: number[];
  xs: number[];
  ys: number[];
  area: number;
}
export function loopsOf(g: Graph): Loop[] {
  const seen = new Uint8Array(g.pieces.length * 2);
  const out: Loop[] = [];
  for (let h = 0; h < seen.length; h++) {
    if (seen[h] || !g.pieces[h >> 1]!.alive) continue;
    const walk = g.walk(h);
    if (!walk.length) seen[h] = 1;
    for (const x of walk) seen[x] = 1;
    if (walk.length < 2) continue;
    const [xs, ys] = [walk.map((x) => g.vx[g.start(x)]!), walk.map((x) => g.vy[g.start(x)]!)];
    out.push({ walk, xs, ys, area: signedArea(xs, ys) });
  }
  return out;
}

/** 면 하나: 첫째가 바깥 고리, 나머지는 안에 든 구멍들 */
export interface Face {
  loops: Loop[];
  /** 그 안의 한 점 */
  at: Vec2;
  /** 넓이의 두 배를 둘레로 나눈 것: 긴 띠면 두께 */
  wide: number;
  area: number;
}
/** 면에 드는 가장 큰 네모의 가운데와 짧은 변(s): 가장 높은 가로띠들에서 가장 넓은 구간 */
export function widest(loops: readonly Pick<Loop, 'xs' | 'ys'>[]): Vec2 & { s: number } {
  const ys = [...new Set(loops.flatMap((l) => l.ys))].sort((a, b) => a - b);
  const bands = ys.slice(1).map((y, i) => ({ y: (y + ys[i]!) / 2, h: y - ys[i]! })).sort((a, b) => b.h - a.h).slice(0, 12);
  let best = { x: loops[0]!.xs[0]!, y: loops[0]!.ys[0]!, s: -1 };
  for (const { y, h } of bands) {
    const xs = loops.flatMap((l) => l.xs.flatMap((x, i) => ((k) => (l.ys[i]! > y !== l.ys[k]! > y ? [x + ((y - l.ys[i]!) / (l.ys[k]! - l.ys[i]!)) * (l.xs[k]! - x)] : []))((i + 1) % l.xs.length))).sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) ((s) => s > best.s && (best = { x: (xs[i]! + xs[i + 1]!) / 2, y, s }))(Math.min(h, xs[i + 1]! - xs[i]!));
  }
  return best;
}
/** 면 안의 한 점 */
const insideOf = (loops: readonly Loop[]): Vec2 => ((b) => ({ x: b.x, y: b.y }))(widest(loops));
export const edgesOf = (loops: readonly Loop[]): { a: Vec2; b: Vec2 }[] => loops.flatMap((l) => l.xs.map((x, i) => ((k) => ({ a: { x, y: l.ys[i]! }, b: { x: l.xs[k]!, y: l.ys[k]! } }))((i + 1) % l.xs.length)));
/** loops = 굽은 변까지 잰 고리들(828차 — edit/pave/net.ts). 없으면 곧은 선의 것 */
export function facesOf(g: Graph, loops: readonly Loop[] = loopsOf(g)): { faces: Face[]; face: Int32Array } {
  const face = new Int32Array(g.pieces.length * 2);
  const some = loops.filter((l) => l.area > 0).sort((p, q) => p.area - q.area);
  const boxes = some.map((l) => boundsOf(l.xs.map((x, i) => ({ x, y: l.ys[i]! }))));
  const holes = some.map((): Loop[] => []);
  for (const l of loops) {
    if (l.area > 0) continue;
    const [x, y, comp] = [l.xs[0]!, l.ys[0]!, g.comp[g.start(l.walk[0]!)]];
    const i = some.findIndex((s, k) => g.comp[g.start(s.walk[0]!)] !== comp && x > boxes[k]!.minX && x < boxes[k]!.maxX && y > boxes[k]!.minY && y < boxes[k]!.maxY && pointInRing(x, y, s.xs, s.ys));
    if (i >= 0) {
      holes[i]!.push(l);
      for (const h of l.walk) face[h] = i + 1;
    }
  }
  const faces: Face[] = [{ loops: [], at: { x: Infinity, y: Infinity }, wide: Infinity, area: Infinity }];
  some.forEach((l, i) => {
    for (const h of l.walk) face[h] = i + 1;
    const own = [l, ...holes[i]!];
    const area = own.reduce((n, x) => n + x.area, 0);
    const per = edgesOf(own).reduce((n, e) => n + far(e.a, e.b), 0);
    faces.push({ loops: own, at: insideOf(own), wide: (2 * area) / per, area });
  });
  return { faces, face };
}
