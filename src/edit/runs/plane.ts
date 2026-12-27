/** 배관과 배선의 길(net.ts)과 지시선(lead.ts)이 함께 쓰는 평면의 셈(804차, 805차에 떼어 냄) */
import type { Vec2 } from '../../core/model';

export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a: Vec2, d: Vec2, k = 1): Vec2 => ({ x: a.x + d.x * k, y: a.y + d.y * k });
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const far = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
export const unit = (d: Vec2): Vec2 => ((l) => ({ x: d.x / l, y: d.y / l }))(Math.hypot(d.x, d.y) || 1);
export const mid = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/** 점에서 선분까지 */
export function toSeg(c: Vec2, p: Vec2, q: Vec2): { d: number; t: number } {
  const u = sub(q, p);
  const l = dot(u, u);
  const t = l ? Math.max(0, Math.min(1, dot(sub(c, p), u) / l)) : 0;
  return { d: far(c, add(p, u, t)), t };
}

const clear = (a: number, b: number, c: number, d: number): boolean => Math.max(a, b) < Math.min(c, d) || Math.max(c, d) < Math.min(a, b);
/** 두 선분이 가로지르거나 닿는지. 한 줄에 놓였지만 떨어진 둘은 아니다(815차): 글 상자의 변이 멀리 있는 선과 꼭 한 줄이면 닿은 것으로 보았다 */
export const meets = (a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean => !clear(a.x, b.x, c.x, d.x) && !clear(a.y, b.y, c.y, d.y) && cross(sub(b, a), sub(c, a)) * cross(sub(b, a), sub(d, a)) <= 0 && cross(sub(d, c), sub(a, c)) * cross(sub(d, c), sub(b, c)) <= 0;
/** 글 상자에서 선분까지. 선이 상자를 지나면 0 */
export function boxGap(ring: readonly Vec2[], p: Vec2, q: Vec2): number {
  let best = Infinity;
  ring.forEach((c, i) => {
    const d = ring[(i + 1) % ring.length]!;
    best = meets(c, d, p, q) ? 0 : Math.min(best, toSeg(c, p, q).d, toSeg(p, c, d).d, toSeg(q, c, d).d);
  });
  return best;
}

/** 선을 지나는 칸에 넣어 두고 둘레의 것만 찾는다 */
export class Grid<T> {
  private readonly cells = new Map<string, T[]>();
  constructor(private readonly size: number) {}
  private *along(p: Vec2, q: Vec2): Generator<[number, number]> {
    const n = Math.ceil((2 * far(p, q)) / this.size) + 1;
    let was = '';
    for (let i = 0; i <= n; i++) {
      const c: [number, number] = [Math.floor((p.x + ((q.x - p.x) * i) / n) / this.size), Math.floor((p.y + ((q.y - p.y) * i) / n) / this.size)];
      if (c.join() !== was) yield c;
      was = c.join();
    }
  }
  put(x: T, p: Vec2, q: Vec2): void {
    for (const c of this.along(p, q)) ((l) => (l ? void l.push(x) : void this.cells.set(c.join(), [x])))(this.cells.get(c.join()));
  }
  /** 선분의 둘레 한 칸 안에 든 것들 */
  near(p: Vec2, q: Vec2): Set<T> {
    const out = new Set<T>();
    const seen = new Set<string>();
    for (const [x, y] of this.along(p, q))
      for (let i = x - 1; i <= x + 1; i++)
        for (let j = y - 1; j <= y + 1; j++) {
          const k = `${i},${j}`;
          if (seen.has(k)) continue;
          seen.add(k);
          for (const v of this.cells.get(k) ?? []) out.add(v);
        }
    return out;
  }
}
