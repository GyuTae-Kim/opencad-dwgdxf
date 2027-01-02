/**
 * 면을 타일의 칸으로 자르기(TILELAYOUT — 820차): 면의 테두리(구멍이 있을 수 있고 오목해도 된다)를 줄마다, 칸마다 잘라 온 장의 수와 자른 조각의 꼴을 낸다. 화면을 모른다. 모두 mm이고 타일의 가로 · 세로가 축이다
 *  - 한 칸에서 떨어진 조각이 둘이면(기둥이나 좁은 창이 가운데를 지남) 저마다 한 조각이고, 이어진 ㄱ자는 한 조각이다
 *  - 칸의 변에서 0.5 mm 안의 것은 그 변에 놓인 것이다: 그보다 얇은 조각은 세지 않고, 그만큼 모자란 타일은 온 장이다(줄눈으로 메운다). 정한 것이다
 * 일의 양: 줄의 수 × 테두리의 변의 수 + 테두리에 걸린 칸의 수. 안쪽의 온 장은 수만 센다
 */
import type { Vec2 } from '../../core/model';
import { hullOf } from '../wallqty/poly';

/** 이만큼은 어긋난 것이 아니다. 꼭 0.5 mm는 어긋난 것이다(827차): 셈의 끝자리에 따라 온 장과 자른 장으로 갈리지 않게 조금 모자라게 둔다 */
export const CRUMB = 0.5 - 1e-6;
const EPS = 1e-7;
/** 고리들: 바깥은 반시계, 구멍은 시계 */
export type Loops = Vec2[][];
type Axis = 'x' | 'y';

export const areaOf = (loops: readonly (readonly Vec2[])[]): number => loops.reduce((n, p) => n + p.reduce((m, a, i) => ((b) => m + (a.x - p[0]!.x) * (b.y - p[0]!.y) - (b.x - p[0]!.x) * (a.y - p[0]!.y))(p[(i + 1) % p.length]!), 0), 0) / 2;
export const boxOf = (loops: readonly (readonly Vec2[])[]): { x0: number; y0: number; x1: number; y1: number } => {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const l of loops) for (const p of l) [b.x0, b.y0, b.x1, b.y1] = [Math.min(b.x0, p.x), Math.min(b.y0, p.y), Math.max(b.x1, p.x), Math.max(b.y1, p.y)];
  return b;
};
export function within(loops: readonly (readonly Vec2[])[], x: number, y: number): boolean {
  let on = false;
  for (const p of loops)
    for (let i = 0, k = p.length - 1; i < p.length; k = i++) {
      const [a, b] = [p[i]!, p[k]!];
      if (a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)) on = !on;
    }
  return on;
}
/** 고리마다 도는 쪽을 맞춘다: 다른 고리 안에 홀수 번 든 것은 구멍이다 */
export function wound(loops: readonly (readonly Vec2[])[]): Loops {
  const some = loops.filter((l) => l.length > 2 && Math.abs(areaOf([l])) > EPS);
  return some.map((l, i) => {
    const [a, b] = [l[0]!, l[1]!];
    const deep = some.filter((o, k) => k !== i && within([o], (a.x + b.x) / 2, (a.y + b.y) / 2)).length;
    return areaOf([l]) > 0 === (deep % 2 === 0) ? [...l] : [...l].reverse();
  });
}

/** 축에 직각인 줄 하나의 한쪽만 남긴다. up = 큰 쪽을 남긴다 */
function side(loops: Loops, ax: Axis, at: number, up: boolean): Loops {
  const other: Axis = ax === 'x' ? 'y' : 'x';
  const out: Loops = [];
  /** 줄에서 들어와 줄에서 나가는 토막들 */
  const chains: { pts: Vec2[]; from: number; to: number }[] = [];
  for (const l of loops) {
    const s = l.map((p) => (up ? p[ax] - at : at - p[ax]));
    const start = s.findIndex((v, i) => v <= EPS && s[(i + 1) % l.length]! > EPS);
    if (start < 0) {
      if (s[0]! > EPS) out.push(l);
      continue;
    }
    let now: Vec2[] = [];
    let from = 0;
    for (let k = 0; k < l.length; k++) {
      const [i, j] = [(start + k) % l.length, (start + k + 1) % l.length];
      const [a, b, p, q] = [l[i]!, l[j]!, s[i]! > EPS, s[j]! > EPS];
      if (p !== q) {
        const t = Math.max(0, Math.min(1, s[i]! / (s[i]! - s[j]!)));
        const v = a[other] + (b[other] - a[other]) * t;
        const x = ax === 'x' ? { x: at, y: v } : { x: v, y: at };
        if (q) [now, from] = [[x], v];
        else chains.push({ pts: [...now, x], from, to: v });
      }
      if (q) now.push(b);
    }
  }
  if (!chains.length) return out;
  // 남긴 쪽을 왼쪽에 두고 줄을 따라간다: 나간 데에서 그 앞의 들어온 데로
  const dir = (ax === 'x') === up ? -1 : 1;
  const ends = chains.flatMap((c, i) => [{ v: c.to * dir, i, out: true }, { v: c.from * dir, i, out: false }]).sort((a, b) => a.v - b.v);
  const next = new Map<number, number>();
  const wait: number[] = [];
  for (let i = 0; i < ends.length; ) {
    let j = i;
    while (j < ends.length && ends[j]!.v - ends[i]!.v <= EPS) j++;
    // 같은 자리에서는, 기다리는 것이 있으면 그것을 먼저 잇는다
    const same = ends.slice(i, j);
    for (const e of same) if (!e.out && wait.length) (next.set(wait.pop()!, e.i), (e.i = -1));
    for (const e of same) if (e.out) wait.push(e.i);
    for (const e of same) if (!e.out && e.i >= 0 && wait.length) next.set(wait.pop()!, e.i);
    i = j;
  }
  const done = new Set<number>();
  chains.forEach((_, i) => {
    const pts: Vec2[] = [];
    for (let k: number | undefined = i; k !== undefined && !done.has(k); k = next.get(k)) (done.add(k), pts.push(...chains[k]!.pts));
    if (pts.length > 2) out.push(pts);
  });
  return out;
}
/** 겹친 점과 한 줄에 놓인 점을 하나씩 뺀다 */
function tidy(l: readonly Vec2[]): Vec2[] {
  const p = [...l];
  for (let i = 0, calm = 0; p.length > 2 && calm < p.length; ) {
    const n = p.length;
    const [a, b, c] = [p[(i + n - 1) % n]!, p[i % n]!, p[(i + 1) % n]!];
    const [ux, uy, vx, vy] = [b.x - a.x, b.y - a.y, c.x - b.x, c.y - b.y];
    if (Math.hypot(ux, uy) > 1e-6 && (Math.abs(ux * vy - uy * vx) > 1e-6 * (Math.hypot(ux, uy) + Math.hypot(vx, vy)) || Math.hypot(vx, vy) <= 1e-6)) (calm++, (i = (i + 1) % n));
    else (p.splice(i % n, 1), (calm = 0), (i = (i + p.length - 1) % p.length));
  }
  return p.length > 2 ? p : [];
}

/** 조각 하나. loops의 첫째가 겉이고 나머지는 속의 구멍. 자리는 면의 것(타일의 축) */
export interface Piece {
  loops: Loops;
  /** 겉의 크기: 타일의 가로와 세로로 */
  w: number;
  h: number;
  area: number;
  /** 가장 좁은 데의 폭 */
  thin: number;
  /** 그 폭이 가로로 잰 것인지 세로로 잰 것인지, 기운 것인지 */
  by: 'w' | 'h' | 'x';
  kind: 'rect' | 'ell' | 'tri' | 'other';
  /** ㄱ자에서 따낸 귀의 크기와 자리(왼쪽이면 l, 위면 t) */
  notch?: { w: number; h: number; at: 'lb' | 'rb' | 'lt' | 'rt' };
}
export interface Cell {
  /** 줄과 칸 */
  j: number;
  i: number;
  /** 칸의 왼쪽 아래 */
  x: number;
  y: number;
  pieces: Piece[];
}
/** 칸의 짜임: 첫 줄의 첫 칸의 왼쪽 아래와, 줄마다 옆으로 밀린 만큼(차례로 되풀이) */
export interface Grid {
  w: number;
  h: number;
  g: number;
  ox: number;
  oy: number;
  slip: readonly number[];
  /** 어긋난 것으로 보지 않는 폭(mm). 없으면 CRUMB. 천장은 몰딩이 벽을 덮어 더 크다(830차) */
  slack?: number;
}
export const slipAt = (g: Grid, j: number): number => g.slip[((j % g.slip.length) + g.slip.length) % g.slip.length]!;

/** 한 줄(가로나 세로)에서 속에 든 가장 짧은 토막 */
function chord(loops: Loops, ax: Axis): number {
  const other: Axis = ax === 'x' ? 'y' : 'x';
  const cuts = [...new Set(loops.flatMap((l) => l.map((p) => p[other])))].sort((a, b) => a - b);
  let best = Infinity;
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i]! - cuts[i - 1]! < CRUMB / 5) continue;
    const m = (cuts[i]! + cuts[i - 1]!) / 2;
    const at = loops.flatMap((l) => l.flatMap((a, k) => ((b) => (a[other] > m !== b[other] > m ? [a[ax] + ((m - a[other]) / (b[other] - a[other])) * (b[ax] - a[ax])] : []))(l[(k + 1) % l.length]!))).sort((a, b) => a - b);
    for (let k = 1; k < at.length; k += 2) best = Math.min(best, at[k]! - at[k - 1]!);
  }
  return best;
}
/** 기운 변이 있는 조각에서 가장 좁은 데: 볼록하게 두른 것의 가장 얇은 두께와, 나란한 듯한 두 변의 끝을 막은 짧은 변 */
function slim(outer: readonly Vec2[]): number {
  const hull = hullOf(outer);
  let best = Infinity;
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length]!;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l > 1e-6) best = Math.min(best, hull.reduce((m, p) => Math.max(m, ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l), 0));
  });
  const turn = (a: Vec2, b: Vec2, c: Vec2): number => Math.atan2((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y));
  outer.forEach((b, i) => {
    const n = outer.length;
    const [a, c, d] = [outer[(i + n - 1) % n]!, outer[(i + 1) % n]!, outer[(i + 2) % n]!];
    if (n > 3 && [turn(a, b, c), turn(b, c, d)].every((t) => t > 1.04 && t < 2.1)) best = Math.min(best, Math.hypot(c.x - b.x, c.y - b.y));
  });
  return best;
}
function pieceOf(loops: Loops, slack: number): Piece | null {
  const outer = loops[0]!;
  const b = boxOf([outer]);
  const [w, h, area] = [b.x1 - b.x0, b.y1 - b.y0, areaOf(loops)];
  const per = outer.reduce((n, p, i) => ((q) => n + Math.hypot(q.x - p.x, q.y - p.y))(outer[(i + 1) % outer.length]!), 0);
  if (w < slack || h < slack || (2 * area) / per < slack / 2) return null;
  const flat = loops.every((l) => l.every((p, i) => ((q) => Math.abs(p.x - q.x) < 1e-4 || Math.abs(p.y - q.y) < 1e-4)(l[(i + 1) % l.length]!)));
  const [cw, ch] = flat ? [chord(loops, 'x'), chord(loops, 'y')] : [Infinity, Infinity];
  const thin = flat ? Math.min(cw, ch) : slim(outer);
  const own: Piece = { loops, w, h, area, thin, by: !flat ? 'x' : cw <= ch ? 'w' : 'h', kind: 'other' };
  if (flat && loops.length === 1 && outer.length === 4) return { ...own, kind: 'rect' };
  if (flat && loops.length === 1 && outer.length === 6) {
    // 겉의 네 귀 가운데 비어 있는 하나가 따낸 귀다
    const [l, bottom] = [!outer.some((p) => near(p.x, b.x0) && near(p.y, b.y0)) || !outer.some((p) => near(p.x, b.x0) && near(p.y, b.y1)), !outer.some((p) => near(p.y, b.y0) && near(p.x, b.x0)) || !outer.some((p) => near(p.y, b.y0) && near(p.x, b.x1))];
    const c = outer.find((p) => p.x > b.x0 + 1e-4 && p.x < b.x1 - 1e-4 && p.y > b.y0 + 1e-4 && p.y < b.y1 - 1e-4);
    if (c) return { ...own, kind: 'ell', notch: { w: l ? c.x - b.x0 : b.x1 - c.x, h: bottom ? c.y - b.y0 : b.y1 - c.y, at: `${l ? 'l' : 'r'}${bottom ? 'b' : 't'}` } };
  }
  return loops.length === 1 && outer.length === 3 ? { ...own, kind: 'tri' } : own;
}
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-4;

/**
 * 칸의 변에 점을 옮기고 나면 창의 옆면이 그 변에 포개져, 위와 아래의 두 조각이 폭이 0인 목으로 이어져 보일 수 있다(834차): 한 장으로 세고 가장 좁은 데를 0이라고 했다.
 * 같은 데를 오가는 변을 지우고 고리로 다시 잇는다. 일의 양: 칸의 변에 놓인 변과 점의 수의 곱(칸 하나에 몇 개다)
 */
function unpinched(rings: readonly Vec2[][], x0: number, y0: number, x1: number, y1: number): Vec2[][] {
  const same = (p: Vec2, q: Vec2): boolean => Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.y - q.y) < 1e-9;
  const rim = (p: Vec2, q: Vec2): Axis | null => ([x0, x1].some((v) => p.x === v && q.x === v) ? 'y' : [y0, y1].some((v) => p.y === v && q.y === v) ? 'x' : null);
  const edges = rings.flatMap((r) => r.map((p, i): [Vec2, Vec2] => [p, r[(i + 1) % r.length]!]));
  const pts = rings.flat();
  // 칸의 변을 거꾸로 가는 것이 있을 때만: 겉은 반시계, 구멍은 시계로 돌아 칸의 아래 변에서는 오른쪽으로, 오른쪽 변에서는 위로 간다
  const back = edges.some(([p, q]) => ((ax) => ax !== null && (ax === 'y' ? (q.y - p.y) * (p.x === x1 ? 1 : -1) : (q.x - p.x) * (p.y === y0 ? 1 : -1)) < -1e-9)(rim(p, q)));
  if (!back) return [...rings];
  let left = edges.flatMap(([p, q]): [Vec2, Vec2][] => {
    const ax = rim(p, q);
    if (!ax) return [[p, q]];
    const way = Math.sign(q[ax] - p[ax]);
    const other: Axis = ax === 'x' ? 'y' : 'x';
    const on = pts.filter((v) => v[other] === p[other] && (v[ax] - p[ax]) * way > 1e-9 && (q[ax] - v[ax]) * way > 1e-9).sort((a, b) => (a[ax] - b[ax]) * way);
    return [p, ...on, q].slice(1).map((v, i, l) => [i ? l[i - 1]! : p, v]);
  });
  left = left.filter(([p, q], i) => !same(p, q) && !left.some(([a, b], k) => k !== i && same(a, q) && same(b, p)));
  const out: Vec2[][] = [];
  while (left.length) {
    const ring = [left[0]![0]];
    let tip = left.shift()![1];
    while (!same(tip, ring[0]!)) {
      const k = left.findIndex(([a]) => same(a, tip));
      if (k < 0) return [...rings];
      ring.push(tip);
      tip = left.splice(k, 1)[0]![1];
    }
    out.push(ring);
  }
  return out;
}

/** 네모 하나로 자른 조각들. 칸의 변에서 slack 안의 점은 그 변으로 */
function cellPieces(loops: Loops, x0: number, y0: number, x1: number, y1: number, slack: number): Piece[] {
  let l = side(side(side(side(loops, 'x', x0, true), 'x', x1, false), 'y', y0, true), 'y', y1, false);
  const to = (v: number, a: number, b: number): number => (Math.abs(v - a) < slack ? a : Math.abs(v - b) < slack ? b : v);
  l = unpinched(l.map((r) => r.map((p) => ({ x: to(p.x, x0, x1), y: to(p.y, y0, y1) }))), x0, y0, x1, y1).map(tidy).filter((r) => r.length > 2 && Math.abs(areaOf([r])) > EPS);
  const [outs, holes] = [l.filter((r) => areaOf([r]) > 0), l.filter((r) => areaOf([r]) < 0)];
  return outs.flatMap((o) => pieceOf([o, ...holes.filter((r) => outs.length === 1 || within([o], r[0]!.x, r[0]!.y))], slack) ?? []);
}

/** 면 하나를 자른다. 온 장은 수만, 걸린 칸은 조각까지 */
export function layOut(loops: Loops, grid: Grid): { full: number; cells: Cell[] } {
  const { w, h, g, ox, oy, slack = CRUMB } = grid;
  const [pw, ph] = [w + g, h + g];
  const b = boxOf(loops);
  let full = 0;
  const cells: Cell[] = [];
  if (!(b.x1 > b.x0)) return { full, cells };
  for (let j = Math.floor((b.y0 - oy - h) / ph); oy + j * ph < b.y1; j++) {
    const y0 = oy + j * ph;
    const y1 = y0 + h;
    if (y1 <= b.y0) continue;
    const row = side(side(loops, 'y', y0, true), 'y', y1, false);
    if (!row.length) continue;
    // 줄의 위아래에 놓인 변이 아닌 것들이 차지한 구간. 그 사이는 다 찼거나 다 비었다
    const busy: [number, number][] = [];
    for (const l of row)
      l.forEach((p, i) => {
        const q = l[(i + 1) % l.length]!;
        const on = (v: number): boolean => Math.abs(p.y - v) < slack && Math.abs(q.y - v) < slack;
        if (!on(y0) && !on(y1)) busy.push([Math.min(p.x, q.x), Math.max(p.x, q.x)]);
      });
    busy.sort((p, q) => p[0] - q[0]);
    const spans: [number, number][] = [];
    for (const [p, q] of busy) ((last) => (last && p <= last[1] ? void (last[1] = Math.max(last[1], q)) : void spans.push([p, q])))(spans.at(-1));
    // 줄의 위나 아래에 0.5 mm 안으로 붙은 것뿐이다
    if (!spans.length) continue;
    const x = ox + slipAt(grid, j);
    for (let i = Math.floor((spans[0]![0] - x - w) / pw), k = 0; ; ) {
      const x0 = x + i * pw;
      while (k < spans.length && spans[k]![1] <= x0) k++;
      const next = spans[k];
      if (!next) break;
      if (next[0] >= x0 + w) {
        // 다음 변의 앞까지는 다 찼거나 다 비었다
        const n = Math.max(i, Math.floor((next[0] - x - w) / pw + 1e-9));
        if (k && within(row, (spans[k - 1]![1] + next[0]) / 2, (y0 + y1) / 2)) full += n - i + 1;
        i = n + 1;
        continue;
      }
      const pieces = cellPieces(row, x0, y0, x0 + w, y1, slack);
      if (pieces.length === 1 && pieces[0]!.kind === 'rect' && near(pieces[0]!.w, w) && near(pieces[0]!.h, h)) full++;
      else if (pieces.length) cells.push({ j, i, x: x0, y: y0, pieces });
      i++;
    }
  }
  return { full, cells };
}

/** 줄눈의 가운데 줄들을 면 안의 것만 */
export function jointsOf(loops: Loops, grid: Grid): [Vec2, Vec2][] {
  const { w, h, g, ox, oy } = grid;
  const [pw, ph] = [w + g, h + g];
  const b = boxOf(loops);
  const out: [Vec2, Vec2][] = [];
  /** ax에 직각인 줄 v에서 lo ~ hi 사이에 든 것 */
  const cut = (ax: Axis, v: number, lo: number, hi: number): void => {
    const other: Axis = ax === 'x' ? 'y' : 'x';
    const at = loops.flatMap((l) => l.flatMap((a, k) => ((q) => [...(a[ax] > v !== q[ax] > v ? [a[other] + ((v - a[ax]) / (q[ax] - a[ax])) * (q[other] - a[other])] : []), ...(Math.abs(a[ax] - v) < CRUMB ? [a[other]] : [])])(l[(k + 1) % l.length]!))).sort((p, q) => p - q);
    let last: [Vec2, Vec2] | null = null;
    for (let k = 1; k < at.length; k++) {
      const [p, q] = [Math.max(lo, at[k - 1]!), Math.min(hi, at[k]!)];
      if (q - p < CRUMB) continue;
      const m = (p + q) / 2;
      // 테두리에 놓인 데는 긋지 않는다: 줄의 두 옆이 모두 면 안이어야 한다
      if (![-CRUMB, CRUMB].every((d) => (ax === 'x' ? within(loops, v + d, m) : within(loops, m, v + d)))) continue;
      if (last && Math.abs(last[1][other] - p) < CRUMB) last[1][other] = q;
      else out.push((last = ax === 'x' ? [{ x: v, y: p }, { x: v, y: q }] : [{ x: p, y: v }, { x: q, y: v }]));
    }
  };
  const same = grid.slip.every((s) => Math.abs(s) < 1e-9);
  const [j0, j1] = [Math.floor((b.y0 - oy) / ph), Math.ceil((b.y1 - oy) / ph)];
  for (let j = j0; j <= j1; j++) {
    const y = oy + j * ph - g / 2;
    cut('y', y, -Infinity, Infinity);
    if (same) continue;
    const x = ox + slipAt(grid, j) - g / 2;
    for (let i = Math.floor((b.x0 - x) / pw); x + i * pw < b.x1; i++) cut('x', x + i * pw, y, y + ph);
  }
  if (same) for (let i = Math.floor((b.x0 - ox) / pw), x = ox - g / 2; x + i * pw < b.x1; i++) cut('x', x + i * pw, -Infinity, Infinity);
  return out;
}
