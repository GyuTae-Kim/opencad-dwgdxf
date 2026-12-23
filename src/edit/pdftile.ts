/**
 * PDF의 무늬 타일(PatternType 1) 가운데 곧은 선만으로 된 것을 칠한 자리 위의 선들로 되풀이한다(763차).
 *
 * 타일 하나에 든 선을 상자로 자른 뒤 칸마다 옮겨 놓으면 긴 무늬선이 칸 수만큼 토막 난다. 같은 직선 위에서 끝이 닿거나 겹치는 토막은
 * 한 선으로 잇는다. 셈은 무늬의 좌표에서 하고(칸이 축에 나란하다) 끝점만 쪽 좌표로 옮긴다.
 */
import type { PdfSubpath } from './pdfimport';

export interface TileLine {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  rgb: number;
  /** 무늬 좌표의 선 두께 */
  width: number;
  alpha: number;
  cap: number;
}

export interface Tile {
  /** 무늬 좌표 → 쪽 좌표 */
  m: readonly [number, number, number, number, number, number];
  bbox: readonly [number, number, number, number];
  xstep: number;
  ystep: number;
  lines: readonly TileLine[];
}

/** 색 · 두께가 같은 선들 */
export interface TileRun {
  rgb: number;
  width: number;
  alpha: number;
  cap: number;
  subpaths: PdfSubpath[];
}

/** 선을 상자로 자른다(밖이면 null) */
function clipToBox(l: TileLine, b: Tile['bbox']): TileLine | null {
  let t0 = 0;
  let t1 = 1;
  const dx = l.x1 - l.x0;
  const dy = l.y1 - l.y0;
  for (const [p, q] of [
    [-dx, l.x0 - b[0]],
    [dx, b[2] - l.x0],
    [-dy, l.y0 - b[1]],
    [dy, b[3] - l.y0],
  ] as const) {
    if (p === 0) {
      if (q < 0) return null;
    } else if (p < 0) t0 = Math.max(t0, q / p);
    else t1 = Math.min(t1, q / p);
  }
  if (!(t1 > t0)) return null;
  return { ...l, x0: l.x0 + dx * t0, y0: l.y0 + dy * t0, x1: l.x0 + dx * t1, y1: l.y0 + dy * t1 };
}

/** 한 직선 위의 토막들: [t0, t1, …] */
interface Row {
  ux: number;
  uy: number;
  c: number;
  t: number[];
}

/**
 * box(쪽 좌표의 [x0, y0, x1, y1])를 덮는 칸마다 선을 놓고 잇는다. 놓을 선이 budget개를 넘으면 null(그리지 않는다).
 * 돌려주는 수 used는 놓은 토막 수다.
 */
export function repeatTile(tile: Tile, box: readonly number[], budget: number): { runs: TileRun[]; used: number } | null {
  const [a, b, c, d, e, f] = tile.m;
  const det = a * d - b * c;
  const xs = Math.abs(tile.xstep);
  const ys = Math.abs(tile.ystep);
  if (!(Math.abs(det) > 0) || !(xs > 0) || !(ys > 0)) return null;
  const lines = tile.lines.map((l) => clipToBox(l, tile.bbox)).filter((l): l is TileLine => !!l);
  if (!lines.length || !(box[2]! > box[0]!) || !(box[3]! > box[1]!)) return { runs: [], used: 0 };
  // 칠할 자리를 무늬의 좌표로
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [px, py] of [
    [box[0]!, box[1]!],
    [box[2]!, box[1]!],
    [box[2]!, box[3]!],
    [box[0]!, box[3]!],
  ] as const) {
    const x = (d * (px - e) - c * (py - f)) / det;
    const y = (a * (py - f) - b * (px - e)) / det;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const i0 = Math.floor((x0 - tile.bbox[2]) / xs);
  const i1 = Math.ceil((x1 - tile.bbox[0]) / xs);
  const j0 = Math.floor((y0 - tile.bbox[3]) / ys);
  const j1 = Math.ceil((y1 - tile.bbox[1]) / ys);
  const used = (i1 - i0 + 1) * (j1 - j0 + 1) * lines.length;
  if (!(used <= budget)) return null;

  const eps = 1e-4 * Math.max(xs, ys);
  const groups = new Map<string, { run: TileRun; dirs: { ux: number; uy: number; rows: Map<number, Row> }[] }>();
  for (const l of lines) {
    const key = `${l.rgb}|${l.width}|${l.alpha}|${l.cap}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { run: { rgb: l.rgb, width: l.width, alpha: l.alpha, cap: l.cap, subpaths: [] }, dirs: [] }));
    const len = Math.hypot(l.x1 - l.x0, l.y1 - l.y0);
    let ux = (l.x1 - l.x0) / len;
    let uy = (l.y1 - l.y0) / len;
    // 거의 같거나 거꾸로인 방향은 먼저 나온 것으로
    let dir = g.dirs.find((q) => Math.abs(q.ux * uy - q.uy * ux) < 1e-5);
    if (!dir) g.dirs.push((dir = { ux, uy, rows: new Map() }));
    ({ ux, uy } = dir);
    const s0 = ux * l.x0 + uy * l.y0;
    const s1 = ux * l.x1 + uy * l.y1;
    const [lo, hi] = s0 < s1 ? [s0, s1] : [s1, s0];
    const off = ux * l.y0 - uy * l.x0;
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const cc = off + ux * j * ys - uy * i * xs;
        const s = ux * i * xs + uy * j * ys;
        const k = Math.round(cc / eps);
        let row = dir.rows.get(k) ?? dir.rows.get(k - 1) ?? dir.rows.get(k + 1);
        if (!row) dir.rows.set(k, (row = { ux, uy, c: cc, t: [] }));
        row.t.push(lo + s, hi + s);
      }
  }
  const runs: TileRun[] = [];
  for (const g of groups.values()) {
    for (const dir of g.dirs)
      for (const row of dir.rows.values()) {
        const order = Array.from({ length: row.t.length >> 1 }, (_, k) => k).sort((p, q) => row.t[p * 2]! - row.t[q * 2]!);
        let from = NaN;
        let to = NaN;
        const put = () => {
          if (!(to > from)) return;
          const at = (t: number): [number, number] => {
            const x = row.ux * t - row.uy * row.c;
            const y = row.uy * t + row.ux * row.c;
            return [a * x + c * y + e, b * x + d * y + f];
          };
          const [sx, sy] = at(from);
          const [ex, ey] = at(to);
          g.run.subpaths.push({ x0: sx, y0: sy, segs: [{ k: 'L', x: ex, y: ey }], closed: false });
        };
        for (const k of order) {
          const lo = row.t[k * 2]!;
          const hi = row.t[k * 2 + 1]!;
          if (lo <= to + eps) to = Math.max(to, hi);
          else {
            put();
            from = lo;
            to = hi;
          }
        }
        put();
      }
    runs.push(g.run);
  }
  return { runs, used };
}
