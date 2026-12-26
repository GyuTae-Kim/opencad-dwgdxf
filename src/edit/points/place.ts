/**
 * 번호의 글을 놓을 자리(POINTSET — 803차). 정한 것이다: 글끼리, 글과 점과 지시선이 겹치지 않는 가장 가까운 자리. 도면에 있던 글은 되도록 피한다(가까이에 빈 데가 없으면 덮을 수 있다).
 * 일의 양: 점마다 자리 여덟 방향 × 거리. 부딪힘은 칸에 나눠 이웃한 것만 보고, 지시선이 빽빽한 칸은 세지 않고 막힌 것으로 본다
 */
import type { Pt } from './frame';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface Spot {
  /** 지시선이 닿는 자리. 글은 여기서 바깥쪽으로 놓인다 */
  land: Pt;
  right: boolean;
  box: Box;
}
type Shape = { box: Box; seg?: [Pt, Pt] };

const hits = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const side = (a: Pt, b: Pt, c: Pt): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const cross = (a: Pt, b: Pt, c: Pt, d: Pt): boolean => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
const within = (b: Box, p: Pt): boolean => p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1;
const cuts = (b: Box, p: Pt, q: Pt): boolean => within(b, p) || within(b, q) || cross(p, q, { x: b.x0, y: b.y0 }, { x: b.x1, y: b.y1 }) || cross(p, q, { x: b.x0, y: b.y1 }, { x: b.x1, y: b.y0 });
export const boxOf = (l: readonly Pt[]): Box => l.reduce((b, p) => ({ x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });

/** 한 칸에 이보다 많은 지시선이 지나면 빈 데가 없다고 본다 */
const CROWD = 48;
/** 이미 놓인 것들. 상자를 칸에 나눠 담는다 */
class Taken {
  private readonly cells = new Map<string, Shape[]>();
  constructor(
    private readonly size: number,
    private readonly most = Infinity,
  ) {}
  private each(b: Box, f: (k: string) => boolean | void): void {
    for (let x = Math.floor(b.x0 / this.size); x <= Math.floor(b.x1 / this.size); x++) for (let y = Math.floor(b.y0 / this.size); y <= Math.floor(b.y1 / this.size); y++) if (f(`${x} ${y}`)) return;
  }
  add(s: Shape): void {
    this.each(s.box, (k) => void (this.cells.get(k)?.push(s) ?? this.cells.set(k, [s])));
  }
  some(b: Box, test: (s: Shape) => boolean): boolean {
    let found = false;
    this.each(b, (k) => ((l) => (found = l.length > this.most || l.some((s) => hits(s.box, b) && test(s))))(this.cells.get(k) ?? []));
    return found;
  }
}

/** 가로와 세로 방향. 오른쪽 위가 먼저다 */
const WAYS: readonly Pt[] = [{ x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: -1, y: -1 }, { x: 1, y: 0.35 }, { x: -1, y: 0.35 }, { x: 0.35, y: 1 }, { x: 0.35, y: -1 }];

/**
 * pins = 번호를 달 점과 글의 폭, h = 글자 높이, all = 피해야 할 점 모두, had = 이미 놓인 번호(글의 상자와 지시선), texts = 도면에 있던 글
 */
export function placeNumbers(pins: readonly { p: Pt; w: number }[], h: number, all: readonly Pt[], had: readonly Shape[] = [], texts: readonly Box[] = []): Spot[] {
  const size = 6 * h;
  const [marks, own, old, lines] = [new Taken(size), new Taken(size), new Taken(size), new Taken(size, CROWD)];
  const dot = 0.3 * h;
  for (const p of all) marks.add({ box: { x0: p.x - dot, y0: p.y - dot, x1: p.x + dot, y1: p.y + dot } });
  for (const s of had) (s.seg ? lines : own).add(s);
  for (const b of texts) old.add({ box: b });
  const pad = 0.15 * h;
  return pins.map(({ p, w }) => {
    const at = (r: number, d: Pt): Spot => {
      const land = { x: p.x + r * d.x, y: p.y + r * d.y };
      const right = d.x > 0;
      const x = land.x + (right ? 0.25 : -0.25) * h;
      return { land, right, box: { x0: (right ? x : x - w) - pad, x1: (right ? x + w : x) + pad, y0: land.y - 0.6 * h - pad, y1: land.y + 0.6 * h + pad } };
    };
    // 점에서 나가는 지시선이 제 점을 지나는 것은 부딪힘이 아니다
    const free = ({ land, box }: Spot, ease: number): boolean => {
      if (marks.some(box, () => true) || own.some(box, () => true)) return false;
      if (ease === 2) return true;
      if (lines.some(box, (s) => cuts(box, ...s.seg!))) return false;
      const line = boxOf([p, land]);
      if (own.some(line, (s) => cuts(s.box, p, land))) return false;
      return !!ease || !(lines.some(line, (s) => cross(p, land, ...s.seg!)) || old.some(box, () => true) || marks.some(line, (s) => !within(s.box, p) && cuts(s.box, p, land)));
    };
    // 느슨하게 하는 차례: 도면의 글과 지시선끼리의 엇갈림, 그다음 지시선이 글을 지나는 것. 글끼리와, 글이 점을 덮는 것은 끝까지 피한다
    const seek = (ease: number, most: number): Spot | null => {
      for (let r = 1.4 * h, k = 0; k < most; k++, r *= 1.22)
        for (const d of WAYS) {
          const s = at(r, d);
          if (free(s, ease)) return s;
        }
      return null;
    };
    const best = seek(0, 11) ?? seek(1, 16) ?? seek(2, 80) ?? at(1.4 * h, WAYS[0]!);
    own.add({ box: best.box });
    lines.add({ box: boxOf([p, best.land]), seg: [p, best.land] });
    return best;
  });
}
