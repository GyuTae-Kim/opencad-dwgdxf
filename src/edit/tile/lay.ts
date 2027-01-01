/**
 * 면마다의 타일 나누기(TILELAYOUT — 820차): 시작하는 법과 붙이는 꼴로 칸을 정하고, 온 장과 자른 장, 조각의 치수마다의 수, 좁은 조각의 자리와 얼마나 옮기면 없어지는지를 낸다. 화면을 모른다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 면의 좌표는 mm이고 가로가 x, 세로가 y다. 45°로 붙이면 타일의 축으로 돌려서 자른다
 *  - 구석에서 시작하면 타일의 변이 구석에 닿는다: 구석의 줄눈은 두지 않는다
 *  - 한 칸은 타일 한 장이다. 모서리 줄에서 꺾이는 벽은 면마다 따로 자르므로 거기 걸린 칸은 면마다 한 장이다
 *  - 구석을 돌아 이어 붙이면(822차) 앞 벽의 끝에서 자르고 남은 쪽이 다음 벽의 처음에 온다. 톱날의 폭만큼 없어진다. 앞 벽이 온 장으로 끝났거나 남은 것이 없으면 다음 벽은 온 장에서 시작한다
 */
import type { Vec2 } from '../../core/model';
import { type Cell, type Grid, type Loops, type Piece, CRUMB, areaOf, boxOf, jointsOf, layOut, wound } from './cut';

export type Bond = 'stack' | 'half' | 'third' | 'diag';
/** 타일이 가운데 · 줄눈이 가운데 · 왼쪽(아래) · 오른쪽(위) · 찍은 점 */
export type Start = 'tile' | 'joint' | 'lo' | 'hi' | 'point';
export interface Tile {
  w: number;
  h: number;
  g: number;
  /** 어긋난 것으로 보지 않는 폭(cut.ts의 Grid) */
  slack?: number;
}
export interface Lay {
  bond: Bond;
  sx: Start;
  sy: Start;
  /** 찍은 점(면의 좌표): 거기가 타일의 왼쪽 아래 귀 */
  p: Vec2;
  /** 시작을 옮긴 만큼 */
  dx: number;
  dy: number;
}
/** 면 하나. parts = 한 면에 놓인 것들(벽은 모서리 줄마다 나뉜다), sides = 그림에 보이지 않는 옆면(튀어나온 기둥 · 벽감)의 폭과 아래 · 위 */
export interface Face {
  parts: Loops[];
  sides: { w: number; y0: number; y1: number }[];
}
const COS = Math.SQRT1_2;
/** 면의 좌표 ↔ 45°로 돌린 타일의 축 */
const into = (p: Vec2): Vec2 => ({ x: (p.x + p.y) * COS, y: (p.y - p.x) * COS });
export const outOf = (bond: Bond, p: Vec2): Vec2 => (bond === 'diag' ? { x: (p.x - p.y) * COS, y: (p.x + p.y) * COS } : p);

/** 시작하는 점(면의 좌표). 옮긴 만큼까지 */
export function anchorOf(face: Face, lay: Lay): Vec2 {
  const b = boxOf(face.parts.flat());
  const at = (s: Start, lo: number, hi: number, p: number): number => (s === 'lo' ? lo : s === 'hi' ? hi : s === 'point' ? p : (lo + hi) / 2);
  return { x: at(lay.sx, b.x0, b.x1, lay.p.x) + lay.dx, y: at(lay.sy, b.y0, b.y1, lay.p.y) + lay.dy };
}
export function gridOf(face: Face, t: Tile, lay: Lay): Grid {
  const { w, h, g } = t;
  const more = t.slack === undefined ? {} : { slack: t.slack };
  const a = anchorOf(face, lay);
  if (lay.bond === 'diag') {
    const p = into(a);
    // 비스듬한 타일은 시작점에 줄눈의 네거리나 타일의 가운데가 온다
    return lay.sx === 'tile' ? { w, h, g, ox: p.x - w / 2, oy: p.y - h / 2, slip: [0], ...more } : { w, h, g, ox: p.x + g / 2, oy: p.y + g / 2, slip: [0], ...more };
  }
  const from = (s: Start, v: number, size: number): number => (s === 'tile' ? v - size / 2 : s === 'joint' ? v + g / 2 : s === 'hi' ? v - size : v);
  const slip = lay.bond === 'half' ? [0, (w + g) / 2] : lay.bond === 'third' ? [0, (w + g) / 3, (2 * (w + g)) / 3] : [0];
  return { w, h, g, ox: from(lay.sx, a.x, w), oy: from(lay.sy, a.y, h), slip, ...more };
}

/** 벽들의 왼쪽 끝과 오른쪽 끝 */
const endsOf = (face: Face): [number, number] => ((b) => [b.x0, b.x1])(boxOf(face.parts.flat()));
/** 앞 벽의 오른쪽 구석을 돌아 이어지는 다음 벽의 칸(822차). 칸의 차례(i, j)도 앞 벽에서 이어진다. saw = 톱날의 폭 */
export function turnLay(face: Face, tile: Tile, lay: Lay, next: Face, saw: number): Lay {
  const { w, g } = tile;
  const grid = gridOf(face, tile, lay);
  const [end, from] = [endsOf(face)[1], endsOf(next)[0]];
  const on = (p: Vec2): Lay => ({ bond: lay.bond, sx: 'point', sy: 'point', p, dx: 0, dy: 0 });
  if (lay.bond === 'diag') return on(((c) => ({ x: c.x - (end - from) - saw, y: c.y }))(outOf('diag', { x: grid.ox - g / 2, y: grid.oy - g / 2 })));
  const step = w + g;
  const open = grid.ox - (end - from) - saw;
  // 앞 벽이 온 장이나 줄눈에서 끝났거나, 자르고 남는 것이 없는 줄이 있으면 그 줄이 구석에서 온 장으로 시작하게
  const full = grid.slip.find((s) => ((v) => v < CRUMB || v >= w - saw - CRUMB)((((end - grid.ox - s) % step) + step) % step));
  return on({ x: full === undefined ? open : from - full + step * Math.round((open + full - from) / step), y: grid.oy });
}
/** 구석을 돌아 이어진 두 벽에서 한 장을 둘로 자른 칸의 수(822차) */
export function turned(face: Face, tile: Tile, lay: Lay, next: Face, to: Lay, saw: number): number {
  const cells = (f: Face, l: Lay, part: Loops | undefined): Cell[] => (part ? layOut(l.bond === 'diag' ? wound(part).map((r) => r.map(into)) : wound(part), gridOf(f, tile, l)).cells : []);
  const by = new Map(cells(face, lay, face.parts.at(-1)).map((c) => [`${c.i},${c.j}`, c]));
  const wide = (c: Cell, right: boolean): number => ((x) => (right ? Math.max(...x) - c.x : c.x + tile.w - Math.min(...x)))(c.pieces.flatMap((p) => boxOf(p.loops)).flatMap((b) => [b.x0, b.x1]));
  return cells(next, to, next.parts[0]).filter((c) => ((a) => !!a && (lay.bond === 'diag' || wide(a, true) + wide(c, false) + saw <= tile.w + CRUMB))(by.get(`${c.i},${c.j}`))).length;
}

/** 조각의 꼴마다 */
export interface Kind {
  w: number;
  h: number;
  kind: Piece['kind'];
  notch?: Piece['notch'];
  /** 구멍의 수와 넓이: 네모가 아닌 것을 가른다 */
  holes: number;
  area: number;
  thin: number;
  n: number;
}
export interface Spot {
  piece: Piece;
  /** 조각의 가운데쯤(면의 좌표). 옆면의 것이면 null */
  at: Vec2 | null;
}
export interface Laid {
  tile: Tile;
  grid: Grid;
  /** 온 장, 자른 장(칸의 수), 조각의 수 */
  full: number;
  cut: number;
  bits: number;
  /** mm²: 면, 붙인 타일 */
  area: number;
  tiled: number;
  kinds: Kind[];
  /** 자른 조각마다. kind = kinds의 차례 */
  spots: (Spot & { kind: number })[];
  /** 옆면에서 온 것 */
  side: { full: number; cut: number };
}
const SAME = 0.5;
const alike = (a: Kind, p: Piece): boolean => a.kind === p.kind && a.holes === p.loops.length - 1 && Math.abs(a.w - p.w) <= SAME && Math.abs(a.h - p.h) <= SAME && a.notch?.at === p.notch?.at && (!a.notch || (Math.abs(a.notch.w - p.notch!.w) <= SAME && Math.abs(a.notch.h - p.notch!.h) <= SAME)) && Math.abs(a.area - p.area) <= SAME * (a.w + a.h);

/** 조각 속의 한 점: 가장 넓은 가로띠의 가운데 */
function heart(loops: Loops): Vec2 {
  const ys = [...new Set(loops.flatMap((l) => l.map((p) => p.y)))].sort((a, b) => a - b);
  let best = { x: loops[0]![0]!.x, y: loops[0]![0]!.y, s: -1 };
  for (let i = 1; i < ys.length; i++) {
    const m = (ys[i]! + ys[i - 1]!) / 2;
    const at = loops.flatMap((l) => l.flatMap((a, k) => ((b) => (a.y > m !== b.y > m ? [a.x + ((m - a.y) / (b.y - a.y)) * (b.x - a.x)] : []))(l[(k + 1) % l.length]!))).sort((p, q) => p - q);
    for (let k = 1; k < at.length; k += 2) ((s) => s > best.s && (best = { x: (at[k]! + at[k - 1]!) / 2, y: m, s }))(Math.min(at[k]! - at[k - 1]!, ys[i]! - ys[i - 1]!) + 1e-3 * (at[k]! - at[k - 1]!) * (ys[i]! - ys[i - 1]!) ** 0.5);
  }
  return { x: best.x, y: best.y };
}

/** 줄의 자리가 벽과 같은 옆면. 바깥 모서리에서 온 장으로 시작한다 */
const sideGrid = (grid: Grid, bond: Bond): Grid => (bond === 'diag' ? grid : { ...grid, ox: 0 });
const sideLoops = (s: Face['sides'][number], bond: Bond): Loops => [[{ x: 0, y: s.y0 }, { x: s.w, y: s.y0 }, { x: s.w, y: s.y1 }, { x: 0, y: s.y1 }].map((p) => (bond === 'diag' ? into(p) : p))];

export function layFace(face: Face, tile: Tile, lay: Lay): Laid {
  const grid = gridOf(face, tile, lay);
  const parts = face.parts.map(wound);
  const out: Laid = { tile, grid, full: 0, cut: 0, bits: 0, area: 0, tiled: 0, kinds: [], spots: [], side: { full: 0, cut: 0 } };
  const take = (loops: Loops, by: Grid, aside: boolean): void => {
    const got = layOut(loops, by);
    out.area += areaOf(loops);
    out.full += got.full;
    out.cut += got.cells.length;
    out.tiled += got.full * tile.w * tile.h;
    if (aside) [out.side.full, out.side.cut] = [out.side.full + got.full, out.side.cut + got.cells.length];
    for (const c of got.cells)
      for (const p of c.pieces) {
        out.bits++;
        out.tiled += p.area;
        let k = out.kinds.findIndex((x) => alike(x, p));
        if (k < 0) k = out.kinds.push({ w: p.w, h: p.h, kind: p.kind, ...(p.notch ? { notch: p.notch } : {}), holes: p.loops.length - 1, area: p.area, thin: p.thin, n: 0 }) - 1;
        out.kinds[k]!.n++;
        out.kinds[k]!.thin = Math.min(out.kinds[k]!.thin, p.thin);
        out.spots.push({ piece: p, kind: k, at: aside ? null : outOf(lay.bond, heart(p.loops)) });
      }
  };
  for (const loops of parts) take(lay.bond === 'diag' ? loops.map((l) => l.map(into)) : loops, grid, false);
  for (const s of face.sides) if (s.w > CRUMB && s.y1 - s.y0 > CRUMB) take(sideLoops(s, lay.bond), sideGrid(grid, lay.bond), true);
  // 큰 것부터 늘어놓는다
  const order = out.kinds.map((_, i) => i).sort((a, b) => ((p, q) => q.w * q.h - p.w * p.h || q.w - p.w)(out.kinds[a]!, out.kinds[b]!));
  const to = new Map(order.map((k, i) => [k, i]));
  out.kinds = order.map((k) => out.kinds[k]!);
  for (const s of out.spots) s.kind = to.get(s.kind)!;
  return out;
}
/** 줄눈의 줄들(면의 좌표) */
export const linesOf = (face: Face, tile: Tile, lay: Lay): [Vec2, Vec2][] => ((grid) => face.parts.flatMap((p) => jointsOf(lay.bond === 'diag' ? wound(p).map((l) => l.map(into)) : wound(p), grid)).map(([a, b]): [Vec2, Vec2] => [outOf(lay.bond, a), outOf(lay.bond, b)]))(gridOf(face, tile, lay));

/** 가장 좁아도 되는 폭보다 좁은 조각들 */
export const thinIn = (laid: Laid, least: number): Laid['spots'] => laid.spots.filter((s) => s.piece.thin < least - 1e-3);

export interface Shift {
  dx: number;
  dy: number;
  /** 그만큼 옮긴 뒤에 남는 좁은 조각의 수 */
  left: number;
}
/** 시작을 얼마나 옮기면 좁은 조각이 가장 적은지. 이미 없으면 null. 옮긴 거리는 지금 자리에서 잰다. row = 그렇게 시작할 때 구석을 돌아 이어지는 벽들까지(822차) */
export function betterShift(face: Face, tile: Tile, lay: Lay, least: number, row: (lay: Lay) => readonly { face: Face; lay: Lay }[] = (l) => [{ face, lay: l }]): Shift | null {
  const count = (dx: number, dy: number): { w: number; h: number; all: number } => {
    const thin = row({ ...lay, dx: lay.dx + dx, dy: lay.dy + dy }).flatMap((d) => thinIn(layFace(d.face, tile, d.lay), least));
    return { w: thin.filter((s) => s.piece.by !== 'h').length, h: thin.filter((s) => s.piece.by !== 'w').length, all: thin.length };
  };
  const now = count(0, 0);
  if (!now.all) return null;
  const grid = gridOf(face, tile, lay);
  const [pw, ph] = [tile.w + tile.g, tile.h + tile.g];
  const diag = lay.bond === 'diag';
  // 이어진 벽의 변은 그 벽의 칸에서 잰 만큼을 첫 벽의 자리로 옮겨 놓는다
  const all = row(lay);
  const pts = all.flatMap((d) => ((o) => [...d.face.parts.flat(2).map((p) => ({ x: p.x - o.ox + grid.ox, y: p.y - o.oy + grid.oy })), ...d.face.sides.flatMap((s) => [{ x: Infinity, y: s.y0 }, { x: Infinity, y: s.y1 }])])(gridOf(d.face, tile, d.lay)));
  const slant = diag || all.flatMap((d) => d.face.parts).some((l) => l.some((r) => r.some((p, i) => ((q) => Math.abs(p.x - q.x) > SAME && Math.abs(p.y - q.y) > SAME)(r[(i + 1) % r.length]!))));
  /** 변이 줄눈에 놓이거나, 조각이 꼭 가장 좁은 폭이 되는 옮김들. 가까운 것부터 */
  const tries = (vs: readonly number[], o: number, size: number, step: number, slips: readonly number[]): number[] => {
    const out = new Set<number>([0]);
    const near = (d: number): void => void out.add(Math.round((d - step * Math.round(d / step)) * 1000) / 1000);
    for (const v of new Set(vs.filter(Number.isFinite).map((x) => Math.round(x * 1000) / 1000)))
      for (const s of slips) for (const q of [0, size, least, size - least]) near(v - o - s - q);
    // 두 변 사이에 낀 것은 그 사이 어디든 될 수 있다. 기운 변이 있으면 꼭 맞는 자리를 미리 알 수 없다
    const even = slant ? 60 : 24;
    for (let i = 1; i < even; i++) near((step * i) / even);
    return [...out].sort((a, b) => Math.abs(a) - Math.abs(b) || b - a);
  };
  // 45°에서는 칸이 가로와 세로로 저마다 대각선의 길이마다 되풀이된다
  const [sx, sy] = diag ? [pw / COS, ph / COS] : [pw, ph];
  const best = (l: readonly number[], of: (d: number) => number): number => {
    let [at, n] = [0, Infinity];
    for (const d of l) {
      const k = of(d);
      if (k < n) [at, n] = [d, k];
      if (!n) break;
    }
    return at;
  };
  let [dx, dy] = [0, 0];
  if (now.w || diag) dx = best(tries(pts.map((p) => p.x), grid.ox, tile.w, sx, grid.slip), (d) => ((c) => c.w * 1e4 + c.all)(count(d, 0)));
  const mid = count(dx, 0);
  if (mid.h || (diag && mid.all)) dy = best(tries(pts.map((p) => p.y), grid.oy, tile.h, sy, [0]), (d) => count(dx, d).all);
  const left = count(dx, dy).all;
  return left < now.all ? { dx, dy, left } : { dx: 0, dy: 0, left: now.all };
}
/** 드는 장수에 여유를 더한 것 */
export const withSpare = (n: number, spare: number): number => Math.ceil((n * (1000 + Math.round(spare * 10))) / 1000 - 1e-9);
/** 두 줄눈이 어긋난 만큼(mm): 주기로 접어 -반 ~ 반 */
export const phase = (d: number, step: number): number => ((v) => (Math.abs(v) < 0.05 ? 0 : v))(d - step * Math.round(d / step));
export type { Cell, Grid, Loops, Piece };
