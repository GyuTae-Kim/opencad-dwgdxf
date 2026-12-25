/**
 * 바뀐 자리 곁에 놓는 번호의 자리(786차). 화면과 앱을 모른다. AutoCAD의 도면 비교에는 번호가 없어 모두 정한 것이다.
 * 번호는 세모 안에 적는다(개정 표시의 흔한 꼴). 가리키는 상자의 네 귀와 네 변 밖에서, 다른 번호와 겹치지 않고 도면의 것을 가장 적게 가리는 자리에 놓는다.
 * 곁이 모두 찼으면 멀어지는데, 그러면 남의 것 곁에 놓여 틀린 짝으로 읽힌다. 그런 번호는 제 것까지 줄을 긋는다.
 * 바뀐 것은 하나도 가리지 않는다(788차): 비스듬한 선의 상자처럼 빈 자리는 써도 되고, 그래서 상자의 귀가 제 것에서 멀면 곁에 놓았어도 줄을 긋는다.
 * 찾아보는 만큼 멀어져도 자리가 없으면 바뀐 것들의 바깥에 한 줄로 늘어놓는다.
 *
 * 일의 양: 번호의 수에 비례한다. 겹치는지는 격자에서 이웃만 보고, 한자리에 몰리면 멀어지며 정해진 만큼만 찾는다.
 */
import type { Vec2 } from '../../core/model';
import { boxTree, climb } from '../pdfsnap';
import { type Figure, crosses, nearestOn, rimOf } from './figures';
import { type Box, unionBox } from './sets';

export interface Spot {
  no: number;
  /** 가리키는 것의 상자 */
  box: Box;
  /** 가리키는 것이 차지한 자리들. 없으면 상자다 */
  figs?: readonly Figure[];
}
export interface Tag extends Spot {
  /** 번호 글의 가운데 */
  x: number;
  y: number;
  /** 곁에 놓지 못했으면 세모에서 가리키는 상자까지 긋는 줄 */
  link?: [Vec2, Vec2];
}

/** 세모(글자 높이가 1일 때, 글의 가운데가 원점) */
export const TRIANGLE: readonly (readonly [number, number])[] = [[-1.55, -0.8], [1.55, -0.8], [0, 1.885]];
/** 번호가 길면 세모 안에 들게 줄인다 */
export const digitScale = (no: number): number => Math.min(1, 1.8 / String(no).length);
/** 상자와 번호의 사이, 번호끼리의 사이 */
const GAP = 0.35;
/** 한자리에 몰렸을 때 멀어지는 걸음 */
const RINGS = 48;

/** 바뀐 것들이 네모 안에 드는지. 큰 상자는 속에 다른 것이 있으므로 테두리만 본다 */
export function takenBy(figs: readonly Figure[]): (b: Box) => boolean {
  const all = unionBox(figs.map((f) => f.box));
  const wide = all ? ((all.maxX - all.minX) * (all.maxY - all.minY)) / 4 : 0;
  const list: (readonly [number, number, number, number] | Box)[] = [];
  for (const { box, line } of figs) {
    const path = line ?? ((box.maxX - box.minX) * (box.maxY - box.minY) > wide ? rimOf(box) : null);
    if (!path) list.push(box);
    else for (let i = 0; i + 3 < path.length; i += 2) list.push([path[i]!, path[i + 1]!, path[i + 2]!, path[i + 3]!]);
  }
  const boxOf = (x: (typeof list)[number]): Box => ('minX' in x ? x : { minX: Math.min(x[0], x[2]), minY: Math.min(x[1], x[3]), maxX: Math.max(x[0], x[2]), maxY: Math.max(x[1], x[3]) });
  const tree = boxTree(list.length, (i) => boxOf(list[i]!));
  return (b) =>
    climb(tree, (x0, y0, x1, y1) => x0 < b.maxX && x1 > b.minX && y0 < b.maxY && y1 > b.minY, Infinity)!.some((i) => {
      const x = list[i]!;
      return 'minX' in x || crosses(...x, b);
    });
}

/** h = 글자 높이, angle = 글이 놓인 각. busy = 네모가 가리는 도면 객체의 수, taken = 네모가 바뀐 것을 가리는지 */
export async function placeTags(spots: readonly Spot[], h: number, angle: number, busy: (b: Box) => number, rest: () => Promise<unknown> = () => Promise.resolve(), taken: (b: Box) => boolean = () => false): Promise<Tag[]> {
  const [c, s] = [Math.cos(angle) * h, Math.sin(angle) * h];
  const xs = TRIANGLE.map(([x, y]) => x * c - y * s);
  const ys = TRIANGLE.map(([x, y]) => x * s + y * c);
  // 글의 가운데에서 본 세모의 상자
  const own: Box = { minX: Math.min(xs[0]!, xs[1]!, xs[2]!), minY: Math.min(ys[0]!, ys[1]!, ys[2]!), maxX: Math.max(xs[0]!, xs[1]!, xs[2]!), maxY: Math.max(ys[0]!, ys[1]!, ys[2]!) };
  const [w, t, gap] = [own.maxX - own.minX, own.maxY - own.minY, GAP * h];
  const cell = Math.max(w, t) + gap;
  const grid = new Map<string, Box[]>();
  const cells = (b: Box): string[] => {
    const out: string[] = [];
    for (let i = Math.floor(b.minX / cell); i <= Math.floor(b.maxX / cell); i++) for (let j = Math.floor(b.minY / cell); j <= Math.floor(b.maxY / cell); j++) out.push(`${i} ${j}`);
    return out;
  };
  const hit = (b: Box): boolean => taken(b) || cells(b).some((k) => grid.get(k)?.some((o) => b.minX < o.maxX && b.maxX > o.minX && b.minY < o.maxY && b.maxY > o.minY));
  const at = (x: number, y: number): Box => ({ minX: x, minY: y, maxX: x + w, maxY: y + t });
  const out: Tag[] = [];
  /** 바깥에 늘어놓는 줄의 다음 자리 */
  const all = unionBox(spots.map((q) => q.box));
  const rim = { x: (all?.maxX ?? 0) + 2 * w, y: (all?.maxY ?? 0) - t };
  for (const spot of spots) {
    const { box } = spot;
    const [left, right, low, high] = [box.minX - gap - w, box.maxX + gap, box.minY - gap - t, box.maxY + gap];
    const [midX, midY] = [(box.minX + box.maxX - w) / 2, (box.minY + box.maxY - t) / 2];
    const near = [at(right, high), at(left, high), at(right, low), at(left, low), at(midX, high), at(right, midY), at(midX, low), at(left, midY)];
    let best: Box | null = null;
    let least = Infinity;
    for (const b of near) {
      if (hit(b)) continue;
      const n = busy(b);
      if (n < least) [best, least] = [b, n];
      if (!n) break;
    }
    const far = !best;
    for (let k = 1; !best && k <= RINGS; k++) {
      const [dx, dy] = [k * (w + gap), k * (t + gap)];
      best = [at(right + dx, high), at(right, high + dy), at(left - dx, high), at(left, high + dy), at(right + dx, low), at(right, low - dy), at(left - dx, low), at(left, low - dy)].find((b) => !hit(b)) ?? null;
    }
    while (!best) {
      const b = at(rim.x, rim.y);
      rim.y -= t + gap;
      if (rim.y < (all?.minY ?? 0)) [rim.x, rim.y] = [rim.x + w + gap, (all?.maxY ?? 0) - t];
      if (!hit(b)) best = b;
    }
    for (const k of cells(best)) {
      const l = grid.get(k);
      if (l) l.push(best);
      else grid.set(k, [best]);
    }
    const tag: Tag = { ...spot, x: best.minX - own.minX, y: best.minY - own.minY };
    const link = linkOf(tag, xs, ys);
    if (far || (spot.figs && Math.hypot(link[1].x - link[0].x, link[1].y - link[0].y) > 1.5 * h)) tag.link = link;
    out.push(tag);
    await rest();
  }
  return out;
}

/** 세모의 세 귀와 밑변의 중점 가운데 제 것에 가장 가까운 점에서, 제 것의 가장 가까운 점까지 */
function linkOf({ x, y, box, figs = [{ box, line: null }] }: Tag, xs: readonly number[], ys: readonly number[]): [Vec2, Vec2] {
  const from = [0, 1, 2].map((i) => ({ x: x + xs[i]!, y: y + ys[i]! }));
  from.push({ x: (from[0]!.x + from[1]!.x) / 2, y: (from[0]!.y + from[1]!.y) / 2 });
  const lines = figs.flatMap((f) => from.map((a): [Vec2, Vec2] => [a, (({ x: u, y: v }) => ({ x: u, y: v }))(nearestOn(f, a.x, a.y))]));
  const long = ([a, b]: [Vec2, Vec2]): number => Math.hypot(b.x - a.x, b.y - a.y);
  return lines.reduce((m, l) => (long(l) < long(m) ? l : m));
}
