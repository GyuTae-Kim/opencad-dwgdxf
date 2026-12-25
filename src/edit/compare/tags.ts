/**
 * 바뀐 자리 곁에 놓는 번호의 자리(786차). 화면과 앱을 모른다. AutoCAD의 도면 비교에는 번호가 없어 모두 정한 것이다.
 * 번호는 세모 안에 적는다(개정 표시의 흔한 꼴). 가리키는 상자의 네 귀와 네 변 밖에서, 다른 번호와 겹치지 않고 도면의 것을 가장 적게 가리는 자리에 놓는다.
 * 곁이 모두 찼으면 멀어지는데, 그러면 남의 것 곁에 놓여 틀린 짝으로 읽힌다. 그런 번호는 제 상자까지 줄을 긋는다.
 *
 * 일의 양: 번호의 수에 비례한다. 겹치는지는 격자에서 이웃만 보고, 한자리에 몰리면 멀어지며 정해진 만큼만 찾는다.
 */
import type { Vec2 } from '../../core/model';
import type { Box } from './sets';

export interface Spot {
  no: number;
  /** 가리키는 것의 상자 */
  box: Box;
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

/** h = 글자 높이, angle = 글이 놓인 각. busy = 네모가 가리는 도면 객체의 수 */
export async function placeTags(spots: readonly Spot[], h: number, angle: number, busy: (b: Box) => number, rest: () => Promise<unknown> = () => Promise.resolve()): Promise<Tag[]> {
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
  const hit = (b: Box): boolean => cells(b).some((k) => grid.get(k)?.some((o) => b.minX < o.maxX && b.maxX > o.minX && b.minY < o.maxY && b.maxY > o.minY));
  const at = (x: number, y: number): Box => ({ minX: x, minY: y, maxX: x + w, maxY: y + t });
  const out: Tag[] = [];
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
    best ??= near[0]!;
    for (const k of cells(best)) {
      const l = grid.get(k);
      if (l) l.push(best);
      else grid.set(k, [best]);
    }
    const tag: Tag = { ...spot, x: best.minX - own.minX, y: best.minY - own.minY };
    if (far) tag.link = linkOf(tag, xs, ys);
    out.push(tag);
    await rest();
  }
  return out;
}

/** 세모의 세 귀와 밑변의 중점 가운데 상자에 가장 가까운 점에서, 상자의 가장 가까운 점까지 */
function linkOf({ x, y, box }: Tag, xs: readonly number[], ys: readonly number[]): [Vec2, Vec2] {
  const from = [0, 1, 2].map((i) => ({ x: x + xs[i]!, y: y + ys[i]! }));
  from.push({ x: (from[0]!.x + from[1]!.x) / 2, y: (from[0]!.y + from[1]!.y) / 2 });
  const lines = from.map((a): [Vec2, Vec2] => [a, { x: Math.max(box.minX, Math.min(box.maxX, a.x)), y: Math.max(box.minY, Math.min(box.maxY, a.y)) }]);
  const long = ([a, b]: [Vec2, Vec2]): number => Math.hypot(b.x - a.x, b.y - a.y);
  return lines.reduce((m, l) => (long(l) < long(m) ? l : m));
}
