/**
 * 천장 나누기의 셈(CEILLAYOUT — 830차): 등과 디퓨저 같은 기구가 칸에 맞는지, 얼마나 옮기면 맞는지, 틀을 몇 줄 끊는지, 기구가 통째로 차지한 칸, 벽을 두르는 몰딩의 길이. 화면을 모른다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 판을 자르는 셈은 타일 나누기(edit/tile)의 것이다. 줄눈의 가운데가 틀의 줄이다
 *  - 기구는 그 폭을 담는 가장 적은 칸의 가운데가 제자리다: 600까지는 한 칸의 가운데, 1200이면 두 칸의 사이
 *  - 1 mm까지 비킨 것은 맞은 것이다
 *  - 틀은 기구의 속을 지나는 줄마다 한 줄을 끊는다. 큰 기구는 제자리에 놓아도 끊는 줄이 있다
 * 일의 양: 기구마다 방의 변의 수와, 기구가 덮은 칸의 수
 */
import type { Vec2 } from '../../core/model';
import type { Edge, Faces } from '../coat/calc';
import { type Grid, type Loops, slipAt, within } from '../tile/cut';

/** 이만큼 비킨 것까지는 맞은 것이다(mm) */
export const TRUE = 1;
/** 그 방향(과 그 직각)에 가까운 벽들의 방향을 긴 것에 무겁게 모은 것. 짧은 벽 하나의 끝이 1 mm 비틀린 것이 온 방의 줄을 돌리지 않게 한다. 꼭 나란하면 그대로다 */
export function levelled(ring: readonly Vec2[], base: number): number {
  const quarter = Math.PI / 2;
  let [sum, all] = [0, 0];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const off = ((t) => t - quarter * Math.round(t / quarter))(Math.atan2(dy, dx) - base);
    const w = dx * dx + dy * dy;
    if (Math.abs(off) < 0.01) [sum, all] = [sum + off * w, all + w];
  });
  const turn = all ? sum / all : 0;
  return Math.abs(turn) < 1e-9 ? base : base + turn;
}
/** 한 줄로 펴는 어긋남(mm). 판을 자를 때도 이만큼 모자라거나 남는 것은 맞은 것이다: 벽을 두른 몰딩이 덮는다 */
export const WAVY = 2;
/**
 * 판의 축과 나란한 벽들이 2 mm까지 어긋난 것을 한 줄로 편다. 그대로 나누면 벽에 붙여 시작한 온 장이 1 mm 모자란 자른 장이 된다: 몰딩이 덮는 만큼이라 자르지 않는다.
 * 굽은 벽(straight가 거짓)과 100 mm까지의 짧은 변은 펴지 않는다. 꼭 맞게 그린 것은 그대로다
 */
export function trued(loops: readonly { pts: readonly Vec2[]; straight: (i: number) => boolean }[], turn: number, k: number): Vec2[][] {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const o = loops[0]!.pts[0]!;
  const into = (p: Vec2): Vec2 => ((x, y) => ({ x: (c * x + s * y) * k, y: (c * y - s * x) * k }))(p.x - o.x, p.y - o.y);
  const out = loops.map((l) => l.pts.map(into));
  let moved = false;
  for (const ax of ['x', 'y'] as const) {
    const along = ax === 'x' ? 'y' : 'x';
    const ends = loops.flatMap((l, n) => l.pts.flatMap((_, i) => {
      const [a, b] = [out[n]![i]!, out[n]![(i + 1) % l.pts.length]!];
      const long = Math.abs(a[along] - b[along]);
      return long > 100 && Math.abs(a[ax] - b[ax]) <= WAVY && l.straight(i) ? [{ p: a, v: a[ax], w: long }, { p: b, v: b[ax], w: long }] : [];
    })).sort((p, q) => p.v - q.v);
    for (let i = 0; i < ends.length; ) {
      const row = [ends[i++]!];
      while (i < ends.length && ends[i]!.v - row[0]!.v <= WAVY) row.push(ends[i++]!);
      if (row.at(-1)!.v - row[0]!.v < 1e-6) continue;
      const mean = row.reduce((n, e) => n + e.v * e.w, 0) / row.reduce((n, e) => n + e.w, 0);
      for (const e of row) e.p[ax] = mean;
      moved = true;
    }
  }
  return moved ? out.map((l) => l.map((p) => ({ x: o.x + (c * p.x - s * p.y) / k, y: o.y + (s * p.x + c * p.y) / k }))) : loops.map((l) => [...l.pts]);
}
/** 기구 하나. 자리와 크기는 방의 면의 좌표(mm, 판의 가로가 x) */
export interface Fixture {
  c: Vec2;
  /** 제 축으로 잰 크기와, 판의 가로에서 돌아간 각 */
  w: number;
  h: number;
  turn: number;
}
export interface Fit {
  /** 이만큼 옮기면 제자리다 */
  dx: number;
  dy: number;
  /** 지금 끊는 틀의 줄과, 제자리에 놓아도 끊는 줄 */
  cuts: number;
  least: number;
  /** ok = 제자리, off = 가운데에서 비킴, cut = 제자리보다 틀을 더 끊음 */
  state: 'ok' | 'off' | 'cut';
}
/** 판의 축으로 잰 반폭. 비스듬히 놓은 것은 두른 네모로 */
export function halfOf({ w, h, turn }: Pick<Fixture, 'w' | 'h' | 'turn'>): Vec2 {
  const [c, s] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  // 0.3°까지는 나란한 것이다: 끝자리 때문에 600이 600.01이 되어 한 칸을 넘지 않게
  const [a, b] = s < 0.005 ? [1, 0] : c < 0.005 ? [0, 1] : [c, s];
  return { x: (w * a + h * b) / 2, y: (w * b + h * a) / 2 };
}
const spans = (size: number, step: number): number => Math.max(1, Math.ceil((size - TRUE) / step));
/** v를 담은 칸(n이 홀수)이나 줄(짝수)에서 가장 가까운 제자리 */
const homeOf = (v: number, from: number, size: number, step: number, n: number): number => ((o) => o + step * Math.round((v - o) / step - 1e-9))(n % 2 ? from + size / 2 : from + size + (step - size) / 2);

/** lo ~ hi의 속에 든 줄의 수. 가장자리에서 1 mm 안의 줄은 기구의 변이 얹힌 것이다 */
function linesIn(lo: number, hi: number, at: number, step: number, out: Set<string> | null = null, key = ''): number {
  const [a, b] = [Math.ceil((lo + TRUE - at) / step - 1e-9), Math.floor((hi - TRUE - at) / step + 1e-9)];
  if (out) for (let i = a; i <= b; i++) out.add(key + Math.round(at + i * step));
  return Math.max(0, b - a + 1);
}
/** 그 자리에서 끊는 줄: 가로줄과, 걸친 줄마다의 세로줄(엇갈린 줄에서는 저마다 다른 줄이다) */
function cutsAt(grid: Grid, c: Vec2, half: Vec2): number {
  const { w, h, g, ox, oy } = grid;
  const [px, py] = [w + g, h + g];
  const flat = linesIn(c.y - half.y, c.y + half.y, oy - g / 2, py);
  const up = new Set<string>();
  for (let j = Math.floor((c.y - half.y + TRUE - oy + g / 2) / py); oy - g / 2 + j * py < c.y + half.y - TRUE; j++) linesIn(c.x - half.x, c.x + half.x, ox + slipAt(grid, j) - g / 2, px, up, '');
  return flat + up.size;
}
export function fitOf(grid: Grid, f: Fixture): Fit {
  const { w, h, g, ox, oy } = grid;
  const [px, py] = [w + g, h + g];
  const half = halfOf(f);
  const [nx, ny] = [spans(2 * half.x, px), spans(2 * half.y, py)];
  const y = homeOf(f.c.y, oy, h, py, ny);
  // 두 줄 사이에 걸치는 큰 기구는, 엇갈린 두 줄 가운데 가까운 쪽의 칸에 맞춘다
  const j = Math.floor((y - oy + g / 2) / py + 1e-9);
  const x = (ny % 2 ? [j] : [j, j - 1]).map((q) => homeOf(f.c.x, ox + slipAt(grid, q), w, px, nx)).reduce((m, v) => (Math.abs(v - f.c.x) < Math.abs(m - f.c.x) - 1e-6 ? v : m));
  const [dx, dy] = [x - f.c.x, y - f.c.y];
  const [cuts, least] = [cutsAt(grid, f.c, half), cutsAt(grid, { x, y }, half)];
  return { dx, dy, cuts, least, state: Math.abs(dx) <= TRUE && Math.abs(dy) <= TRUE ? 'ok' : cuts > least ? 'cut' : 'off' };
}

/** 나란히 놓은 기구가 통째로 차지한 칸들(온 장만). 비스듬한 것은 아무 칸도 통째로 차지하지 않은 것으로 본다 */
export function heldBy(grid: Grid, f: Fixture, loops: Loops): string[] {
  if (Math.min(Math.abs(Math.sin(f.turn)), Math.abs(Math.cos(f.turn))) > 0.005) return [];
  const { w, h, g, ox, oy } = grid;
  const [px, py] = [w + g, h + g];
  const half = halfOf(f);
  const [x0, x1, y0, y1] = [f.c.x - half.x - TRUE, f.c.x + half.x + TRUE, f.c.y - half.y - TRUE, f.c.y + half.y + TRUE];
  const out: string[] = [];
  for (let j = Math.ceil((y0 - oy) / py); oy + j * py + h <= y1; j++) {
    const from = ox + slipAt(grid, j);
    for (let i = Math.ceil((x0 - from) / px); from + i * px + w <= x1; i++) if (wholeIn(loops, from + i * px, oy + j * py, w, h)) out.push(`${i},${j}`);
  }
  return out;
}
/** 칸 하나가 통째로 방 안에 드는지: 방의 변이 칸의 속을 지나지 않는다 */
function wholeIn(loops: Loops, x: number, y: number, w: number, h: number): boolean {
  const [x0, x1, y0, y1] = [x + WAVY, x + w - WAVY, y + WAVY, y + h - WAVY];
  if (!within(loops, (x0 + x1) / 2, (y0 + y1) / 2)) return false;
  return !loops.some((l) => l.some((a, i) => {
    const b = l[(i + 1) % l.length]!;
    let [t0, t1] = [0, 1];
    for (const [p, d, lo, hi] of [[a.x, b.x - a.x, x0, x1], [a.y, b.y - a.y, y0, y1]] as const) {
      if (!d) {
        if (p <= lo || p >= hi) return false;
      } else ((m, n) => ([t0, t1] = [Math.max(t0, Math.min(m, n)), Math.min(t1, Math.max(m, n))]))((lo - p) / d, (hi - p) / d);
    }
    return t0 < t1;
  }));
}

export interface Mold {
  /** 벽과 문과 창을 따라 두른 길이, 트인 데를 지나는 길이, 방 안에 선 기둥과 벽의 둘레(mm) */
  wall: number;
  open: number;
  post: number;
  /** 앞뒤가 모두 이 방인 트인 데(칸막이와 칸막이 사이)의 넓이(mm²). 위에 벽이 있는 것으로 보아 천장에서 뺐다 */
  gap: number;
}
/** 몰딩: 천장이 벽에 닿는 둘레. 굽은 벽은 호의 길이다. 문과 창 위에는 벽이 있어 이어진다 */
export function moldOf({ loops }: Pick<Faces, 'loops'>): Mold {
  const sum = (l: readonly Edge[]): number => l.reduce((n, e) => n + e.long, 0);
  const rim = loops[0]?.edges ?? [];
  const open = sum(rim.filter((e) => e.hole?.kind === 'open'));
  return { wall: sum(rim) - open, open, post: loops.slice(1).reduce((n, l) => n + sum(l.edges), 0), gap: rim.reduce((n, e) => n + (e.thru ? e.thru * e.long : 0), 0) };
}
/** 시킬 길이(m): 버리는 몫을 더해 0.1까지 올림 */
export const orderM = (mm: number, waste: number): number => Math.ceil((mm * (1000 + Math.round(waste * 10))) / 100_000 - 1e-9) / 10;
