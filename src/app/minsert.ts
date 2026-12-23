/**
 * 다중 삽입(MINSERT)의 모든 칸에 거는 객체 스냅(766차). 전에는 끝점 · 중간점 · 중심 · 삽입점처럼 블록 안에서 셈하는 점이 첫 칸에만 있었고, 다른 칸의
 * 교차점 · 근처점은 곡선이 아니라 화면의 꺾은선 위였다.
 *
 * 칸을 하나씩 펼치지 않는다: 첫 칸의 것(점 · 곡선 조각 · 밑그림)만 모아 두고(Cells), 그것이 커서 둘레에 오는 칸 번호를 식으로 푼다.
 * 칸 (c, r)의 그림은 첫 칸의 그림을 c·열 걸음 + r·행 걸음만큼 옮긴 것이다. 회전 · 기운 평면 · 자르기도 함께 옮겨진다
 */
import { minsertGrid } from '../core/limits';
import type { InsertEntity } from '../core/model';
import type { Box } from '../edit/geom/math';
import type { Mat } from '../geom/matrix';
import type { Pt } from './view';

/** 도면 좌표의 걸음 */
export interface Step {
  x: number;
  y: number;
  z: number;
}

/** 다중 삽입 하나의 칸 나눔 */
export interface Lattice {
  cols: number;
  rows: number;
  col: Step;
  row: Step;
}

/** 자르기 경계 안에 보이는 자리인지 */
export type Shows = (x: number, y: number) => boolean;

/** 첫 칸에 든 것과, 그 안에 든 다중 삽입들 */
export interface Cells<T> {
  grid: Lattice;
  items: T[];
  inner: Cells<T>[];
  /** 이 다중 삽입을 담은 블록들의 자르기(이 다중 삽입이 놓인 좌표) */
  shows?: Shows;
  /** 첫 칸에 든 것(items)의 범위와, 안쪽까지 모든 칸의 범위(셈한 뒤 둔다). 끝없는 선은 넣지 않고 endless로만 안다 */
  own?: Box;
  box?: Box;
  endless?: boolean;
}

/** 첫 칸에 있는 것 하나의 범위. 곧은 선이면 두 점도 준다(비스듬한 선의 네모에는 지나지 않는 칸이 많이 든다). 끝없는 선의 네모는 ENDLESS */
export interface Extent {
  box: Box;
  line?: readonly [Pt, Pt];
}

/** 끝없는 선(구성선 · 반직선)의 네모 */
export const ENDLESS: Box = { minX: -Infinity, minY: -Infinity, maxX: Infinity, maxY: Infinity };
const isEndless = (x: Extent): boolean => x.box.minX === -Infinity;

const HERE: Step = { x: 0, y: 0, z: 0 };

/** 하나가 한 번에 내는 칸 수. 넘으면 커서 쪽으로 좁힌다 */
const LIMIT = 256;

/** 다중 삽입의 칸 나눔. om = 담은 좌표와 돌출까지의 변환. 한 칸이면 null */
export function latticeOf(e: InsertEntity, om: Mat): Lattice | null {
  // 그리기(render/build.ts insert)와 같은 칸 수
  const { rows, cols } = minsertGrid(e);
  if (rows * cols <= 1) return null;
  const [c, s] = [Math.cos(e.rotation), Math.sin(e.rotation)];
  const step = (x: number, y: number): Step => ({ x: om[0]! * x + om[1]! * y, y: om[4]! * x + om[5]! * y, z: om[8]! * x + om[9]! * y });
  const col = cols > 1 ? step(c * e.columnSpacing, s * e.columnSpacing) : HERE;
  const row = rows > 1 ? step(-s * e.rowSpacing, c * e.rowSpacing) : HERE;
  return [col, row].every((v) => Number.isFinite(v.x + v.y + v.z)) ? { cols, rows, col, row } : null;
}

export const bothShow = (a: Shows | undefined, b: Shows | null | undefined): Shows | undefined => (a && b ? (x, y) => a(x, y) && b(x, y) : (b ?? a));

/** 자르기를 걸음만큼 옮긴다 */
const movedShows = (f: Shows, by: Step): Shows => (by.x || by.y ? (x, y) => f(x - by.x, y - by.y) : f);

/** 첫 칸에서 shows로 가리던 것이 그 칸(걸음 by, 바깥 자르기 outer)에서 보이는 자리 */
export const showsAt = (shows: Shows | undefined, by: Step, outer: Shows | undefined): Shows | undefined => bothShow(outer, shows && movedShows(shows, by));

/** lo ≤ a·c + b·r ≤ hi */
type Bound = readonly [a: number, b: number, lo: number, hi: number];

/** p에서 reach 안의 네모에 x가 닿는 칸들의 조건 */
function boundsOf(g: Lattice, x: Extent, p: Pt, reach: number): Bound[] {
  const { box, line } = x;
  const out: Bound[] = [];
  const add = (nx: number, ny: number, lo: number, hi: number): void => {
    // 좌표가 큰 도면의 반올림
    const pad = 1e-12 * (Math.abs(nx * p.x) + Math.abs(ny * p.y));
    out.push([nx * g.col.x + ny * g.col.y, nx * g.row.x + ny * g.row.y, lo - pad, hi + pad]);
  };
  if (box.minX > -Infinity || box.maxX < Infinity) add(1, 0, p.x - reach - box.maxX, p.x + reach - box.minX);
  if (box.minY > -Infinity || box.maxY < Infinity) add(0, 1, p.y - reach - box.maxY, p.y + reach - box.minY);
  if (line) {
    const [a, b] = line;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l > 0) {
      const [nx, ny] = [-(b.y - a.y) / l, (b.x - a.x) / l];
      const d = nx * (p.x - a.x) + ny * (p.y - a.y);
      const h = reach * (Math.abs(nx) + Math.abs(ny));
      add(nx, ny, d - h, d + h);
    }
  }
  return out;
}

/** 바깥 번호 하나에서 안쪽 번호 [처음, 끝] */
type Span = readonly [outer: number, from: number, to: number];

/** 바깥 번호 r마다 조건을 모두 채우는 안쪽 번호 [처음, 끝]. swap이면 안쪽이 행이다 */
function spans(g: Lattice, bounds: readonly Bound[], swap: boolean): Span[] {
  const [n, m] = swap ? [g.rows, g.cols] : [g.cols, g.rows];
  const at = bounds.map(([a, b, lo, hi]): Bound => (swap ? [b, a, lo, hi] : [a, b, lo, hi]));
  let [r0, r1] = [0, m - 1];
  // 바깥 번호의 범위: 두 조건이 평행사변형을 이루면 그 꼭짓점에서
  for (let i = 0; i < at.length; i++)
    for (let j = i + 1; j < at.length; j++) {
      const [a, b, lo, hi] = at[i]!;
      const [c, d, lo2, hi2] = at[j]!;
      const det = a * d - b * c;
      if (Math.abs(det) <= 1e-12 * Math.hypot(a, b) * Math.hypot(c, d)) continue;
      const [u0, u1, w0, w1] = [(-c * lo) / det, (-c * hi) / det, (a * lo2) / det, (a * hi2) / det];
      r0 = Math.max(r0, Math.ceil(Math.min(u0, u1) + Math.min(w0, w1) - 1e-9));
      r1 = Math.min(r1, Math.floor(Math.max(u0, u1) + Math.max(w0, w1) + 1e-9));
    }
  // 어느 조건도 번호를 가르지 않으면 모두 같은 자리다: 하나만. 조건이 없으면(끝없는 것) 모든 칸이다
  if (at.length && at.every(([, b]) => !b)) r1 = Math.min(r1, r0);
  const out: Span[] = [];
  for (let r = r0; r <= r1; r++) {
    let [from, to] = [0, n - 1];
    let same = at.length > 0;
    for (const [a, b, lo, hi] of at) {
      const [u, v] = [lo - b * r, hi - b * r];
      if (!a) {
        if (u > 0 || v < 0) to = -1;
        continue;
      }
      same = false;
      from = Math.max(from, Math.ceil(Math.min(u / a, v / a) - 1e-9));
      to = Math.min(to, Math.floor(Math.max(u / a, v / a) + 1e-9));
    }
    if (same) to = Math.min(to, from);
    if (from <= to) out.push([r, from, to]);
  }
  return out;
}

const count = (list: readonly Span[]): number => list.reduce((n, [, a, b]) => n + b - a + 1, 0);
// 바깥 고리는 적은 쪽으로 돈다: 칸이 백만 개여도 천 번 안쪽
const spansNear = (g: Lattice, x: Extent, p: Pt, reach: number): Span[] => (x.box.minX <= x.box.maxX ? spans(g, boundsOf(g, x, p, reach), g.cols < g.rows) : []);

function stepsOf(g: Lattice, list: readonly Span[]): Step[] {
  const swap = g.cols < g.rows;
  const out: Step[] = [];
  for (const [r, from, to] of list)
    for (let i = from; i <= to && out.length < LIMIT; i++) {
      const [c, w] = swap ? [r, i] : [i, r];
      out.push({ x: c * g.col.x + w * g.row.x, y: c * g.col.y + w * g.row.y, z: c * g.col.z + w * g.row.z });
    }
  return out;
}

/** 첫 칸의 x가 점 p에서 reach 안에 오는 칸들의 걸음. 많으면 p에 가까운 것부터 LIMIT개까지 */
export function cellsNear(g: Lattice, x: Extent, p: Pt, reach: number): Step[] {
  let list = spansNear(g, x, p, reach);
  for (let k = 0, r = reach / 2; k < 20 && count(list) > LIMIT; k++, r /= 2) {
    const less = spansNear(g, x, p, r);
    if (!less.length) break;
    list = less;
  }
  return stepsOf(g, list);
}

/** 첫 칸의 네모가 점 p에서 reach 안에 오는 칸이 있는지 */
export const reaches = (g: Lattice, box: Box, p: Pt, reach: number): boolean => spansNear(g, { box }, p, reach).length > 0;

/** 첫 칸의 네모가 점 p에서 reach 안에 오는 모든 칸의 걸음. LIMIT개를 넘으면 null */
export function everyCell(g: Lattice, box: Box, p: Pt, reach: number): Step[] | null {
  const list = spansNear(g, { box }, p, reach);
  return count(list) > LIMIT ? null : stepsOf(g, list);
}

function join(b: Box, o: Box): void {
  b.minX = Math.min(b.minX, o.minX);
  b.minY = Math.min(b.minY, o.minY);
  b.maxX = Math.max(b.maxX, o.maxX);
  b.maxY = Math.max(b.maxY, o.maxY);
}

function ownBox<T>(g: Cells<T>, extent: (t: T) => Extent): Box {
  if (g.own) return g.own;
  const b: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const t of g.items) if (!isEndless(extent(t))) join(b, extent(t).box);
  return (g.own = b);
}

function wholeBox<T>(g: Cells<T>, extent: (t: T) => Extent): Box {
  if (g.box) return g.box;
  const b = { ...ownBox(g, extent) };
  for (const i of g.inner) join(b, wholeBox(i, extent));
  const { cols, rows, col, row } = g.grid;
  for (const [n, s] of [[cols - 1, col], [rows - 1, row]] as const) {
    b.minX += Math.min(0, n * s.x);
    b.maxX += Math.max(0, n * s.x);
    b.minY += Math.min(0, n * s.y);
    b.maxY += Math.max(0, n * s.y);
  }
  return (g.box = b);
}

/** 끝없는 선이 안쪽 어디든 들었는지 */
const hasEndless = <T>(g: Cells<T>, extent: (t: T) => Extent): boolean => (g.endless ??= g.items.some((t) => isEndless(extent(t))) || g.inner.some((i) => hasEndless(i, extent)));

/** 한 번에 보는 칸과 것의 수. 여러 겹의 칸이 한 자리에 겹친 도면에서 커서를 움직일 때마다 멈추지 않게 한다 */
const VISITS = 20_000;

/** 둘레에 오는 칸이 이만큼이면 칸마다 것의 네모를 훑는다. 것마다 칸을 푸는 것보다 빠르다(꼭짓점이 많은 폴리선이 든 블록) */
const FEW = 8;

/** 다중 삽입들에 든 것 가운데 점 p에서 reach 안에 오는 것마다 visit(첫 칸의 것, 그 칸까지의 걸음, 담은 블록들의 자르기) */
export function eachNear<T>(cells: readonly Cells<T>[], p: Pt, reach: number, extent: (t: T) => Extent, visit: (t: T, by: Step, shows: Shows | undefined) => void): void {
  let left = VISITS;
  const walk = (list: readonly Cells<T>[], at: Step, outer: Shows | undefined, endless: boolean): void => {
    const q = { x: p.x - at.x, y: p.y - at.y };
    const near = (g: Cells<T>, x: Extent, go: (by: Step) => void): void => {
      for (const s of cellsNear(g.grid, x, q, reach)) {
        if (--left < 0) return;
        go({ x: at.x + s.x, y: at.y + s.y, z: at.z + s.z });
      }
    };
    for (const g of list) {
      const shows = showsAt(g.shows, at, outer);
      if (endless) {
        // 끝없는 선은 네모로 칸을 가를 수 없어 선마다 지나는 칸을 푼다. 네모가 있는 것과 섞으면 그 옆의 것까지 칸을 잃는다
        for (const t of g.items) if (isEndless(extent(t))) near(g, extent(t), (by) => visit(t, by, shows));
        for (const i of g.inner) if (hasEndless(i, extent)) near(g, { box: ENDLESS }, (by) => walk([i], by, shows, true));
        continue;
      }
      const cells = spansNear(g.grid, { box: ownBox(g, extent) }, q, reach);
      if (count(cells) > FEW) {
        for (const t of g.items) if (!isEndless(extent(t))) near(g, extent(t), (by) => visit(t, by, shows));
      } else
        for (const s of stepsOf(g.grid, cells)) {
          const by = { x: at.x + s.x, y: at.y + s.y, z: at.z + s.z };
          const [x, y] = [p.x - by.x, p.y - by.y];
          const pad = reach + 1e-12 * (Math.abs(p.x) + Math.abs(p.y));
          for (const t of g.items) {
            const { box } = extent(t);
            if (box.minX === -Infinity || box.minX > x + pad || box.maxX < x - pad || box.minY > y + pad || box.maxY < y - pad) continue;
            if (--left < 0) return;
            visit(t, by, shows);
          }
        }
      for (const i of g.inner) near(g, { box: wholeBox(i, extent) }, (by) => walk([i], by, shows, false));
    }
  };
  walk(cells, HERE, undefined, false);
  if (cells.some((g) => hasEndless(g, extent))) walk(cells, HERE, undefined, true);
}
