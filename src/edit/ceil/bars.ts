/**
 * 천장의 틀과 행거 볼트와 몰딩의 가락 수(CEILLAYOUT — 831차). 화면을 모른다. 자리와 길이는 방의 면의 좌표(mm, 판의 가로가 x). AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이고, 간격과 한 가락의 길이는 사람이 넣는다
 *  - 매다는 틀(행거 볼트가 잡는 줄)과 잇는 틀(거기에 가로질러 붙는 줄) 두 켜다. 줄은 시작하는 벽에서 넣은 거리에 첫 줄, 거기서 간격마다 놓고, 끝의 줄은 끝의 벽에서 그 거리에 놓는다
 *  - 꺾인 방의 안쪽 벽도 그 거리 안에 나란한 줄이 없으면 그 벽의 길이만큼 한 줄을 더 놓는다. 비스듬하거나 굽은 벽과 기둥의 곁에는 더하지 않는다
 *  - 줄눈을 따라 놓으면(T바) 줄이 줄눈에만 놓인다: 넣은 거리 안에서 벽에서 가장 먼 줄눈이 첫 줄이고, 잇는 틀은 남은 줄눈 모두다. 매다는 줄과 만나는 데마다 끊어 하나씩 센다
 *  - 행거 볼트는 줄의 토막마다: 두 끝에서 넣은 거리 안에 하나씩, 그 사이는 간격을 넘지 않는 가장 적은 수
 *  - 가락 수: 토막마다 온 가락을 잇고 모자란 만큼을 잘라 쓴다. 남은 것을 다시 쓰면 긴 것부터 들어가는 첫 가락에서 자른다
 * 일의 양: 줄의 수 × 방의 변의 수
 */
import type { Vec2 } from '../../core/model';
import type { Loop } from '../coat/calc';
import { type Grid, type Loops, boxOf } from '../tile/cut';
import { WAVY } from './calc';

/** 이보다 짧은 토막은 세지 않는다 · 이보다 짧은 안쪽 벽에는 줄을 더하지 않는다(mm) */
const [CRUMB, STEP] = [10, 300];

export interface Bars {
  /** 셈하지 않음 · 줄눈을 따라 · 벽에서 간격마다 */
  how: 'none' | 'joint' | 'rows';
  /** 매다는 틀이 판의 세로와 나란하다 */
  cross: boolean;
  /** 매다는 틀: 간격, 벽에서 첫 줄까지, 한 가락 */
  main: number | null;
  edge: number | null;
  stick: number | null;
  /** 잇는 틀. 줄눈을 따라 놓으면 쓰지 않는다 */
  sub: number | null;
  subEdge: number | null;
  subStick: number | null;
  bolt: number | null;
  /** 틀의 끝에서 첫 볼트까지 */
  boltEdge: number | null;
  /** 가락 수에 더할 몫(%) */
  spare: number | null;
}
export const NO_BARS: Bars = { how: 'none', cross: false, main: null, edge: null, stick: null, sub: null, subEdge: null, subStick: null, bolt: null, boltEdge: null, spare: null };
/** 비어서 셈하지 못하는 것. half = 줄마다 엇갈린 줄눈에는 줄이 이어지지 않는다, step = 간격이 줄눈의 간격으로 나누어지지 않는다 */
export type BarLack = 'main' | 'edge' | 'sub' | 'subEdge' | 'bolt' | 'boltEdge' | 'half' | 'step';
/** 줄 하나의 토막: v = 놓인 자리, a ~ b = 줄을 따라. x = 줄이 x와 나란하다 */
export interface Bar {
  x: boolean;
  v: number;
  a: number;
  b: number;
}
export interface Framing {
  main: Bar[];
  /** 잇는 틀. 줄눈을 따라 놓으면 매다는 틀 사이의 것 */
  sub: Bar[];
  /** 줄눈을 따라 놓을 때, 잇는 틀과 잇는 틀 사이의 것 */
  tie: Bar[];
  bolts: Vec2[];
}
export function barLacks(b: Bars, grid: Pick<Grid, 'w' | 'h' | 'g' | 'slip'> | null): BarLack[] {
  if (b.how === 'none') return [];
  const need: BarLack[] = b.how === 'rows' ? ['main', 'edge', 'sub', 'subEdge', 'bolt', 'boltEdge'] : ['main', 'edge', 'bolt', 'boltEdge'];
  const out = need.filter((k) => b[k as 'main'] === null);
  if (b.how === 'joint' && grid) {
    if (grid.slip.some((s) => s)) out.push('half');
    const step = (b.cross ? grid.w : grid.h) + grid.g;
    if (b.main !== null && (b.main < step - 1 || Math.abs(b.main - step * Math.round(b.main / step)) > 1)) out.push('step');
  }
  return out;
}

const flip = (loops: Loops): Loops => loops.map((l) => l.map((p) => ({ x: p.y, y: p.x })));
/** y = v인 줄이 방 안에 놓인 구간들. 벽에 겹친 데는 방 안이 아니다: 두 옆에서 모두 방인 데만 */
function spansAt(loops: Loops, v: number): [number, number][] {
  const at = (y: number): [number, number][] => {
    const xs = loops.flatMap((l) => l.flatMap((a, i) => ((b) => (a.y > y !== b.y > y ? [a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)] : []))(l[(i + 1) % l.length]!))).sort((p, q) => p - q);
    return xs.flatMap((x, i): [number, number][] => (i % 2 ? [] : [[x, xs[i + 1]!]]));
  };
  const [low, high] = [at(v - WAVY / 2), at(v + WAVY / 2)];
  return low.flatMap(([a, b]) => high.flatMap(([c, d]): [number, number][] => ((p, q) => (q - p >= CRUMB ? [[p, q]] : []))(Math.max(a, c), Math.min(b, d))));
}
/** x와 나란한 줄들의 자리. spots = 놓을 수 있는 자리(줄눈)들, 없으면 어디든 */
function rowsIn(loops: Loops, gap: number, edge: number, spots: readonly number[] | null, back: boolean): { v: number; a: number; b: number }[] {
  const { x0, x1, y0, y1 } = boxOf(loops);
  // 반대쪽 벽에서 시작하면 뒤집어서 본다
  if (back) return rowsIn(loops.map((l) => l.map((p) => ({ x: p.x, y: -p.y }))), gap, edge, spots && spots.map((v) => -v), false).map((r) => ({ ...r, v: -r.v }));
  const free = spots && spots.filter((v) => v > y0 + WAVY && v < y1 - WAVY).sort((p, q) => p - q);
  /** wall에서 dir 쪽으로 edge 안에서 가장 먼 자리. 없으면 가장 가까운 자리 */
  const from = (wall: number, dir: 1 | -1): number | null => {
    if (!free) return wall + dir * edge;
    const l = free.filter((v) => dir * (v - wall) > WAVY);
    const near = l.filter((v) => dir * (v - wall) <= edge + 1);
    const pick = (list: readonly number[], far: boolean): number | null => list.reduce<number | null>((m, v) => (m === null || (dir * (v - m) > 0) === far ? v : m), null);
    return pick(near, true) ?? pick(l, false);
  };
  const vs: number[] = [];
  if (!free && y1 - y0 <= edge + WAVY) vs.push((y0 + y1) / 2);
  else {
    const first = from(y0, 1);
    if (first === null) return [];
    if (free) {
      for (let v = first; v < y1 - WAVY; v += gap) vs.push(free.reduce((m, s) => (Math.abs(s - v) < Math.abs(m - v) ? s : m)));
      if (y1 - vs.at(-1)! > edge + 1) ((v) => v !== null && v > vs.at(-1)! + WAVY && vs.push(v))(from(y1, -1));
    } else for (let v = first; ; v = Math.min(v + gap, y1 - edge)) if ((vs.push(v), y1 - v <= edge + 1)) break;
  }
  const out = vs.map((v) => ({ v, a: x0 - 1, b: x1 + 1 }));
  // 안쪽 벽: 바깥 고리의 변 가운데 줄과 나란한 것
  const rim = loops[0]!;
  const left = rim.reduce((n, p, i) => n + p.x * rim[(i + 1) % rim.length]!.y - p.y * rim[(i + 1) % rim.length]!.x, 0) > 0;
  rim.forEach((p, i) => {
    const q = rim[(i + 1) % rim.length]!;
    if (Math.abs(p.y - q.y) > WAVY || Math.abs(p.x - q.x) < STEP) return;
    const y = (p.y + q.y) / 2;
    if (y < y0 + 2 * WAVY || y > y1 - 2 * WAVY) return;
    const dir = q.x > p.x === left ? 1 : -1;
    const [a, b] = [Math.min(p.x, q.x), Math.max(p.x, q.x)];
    if (out.some((r) => r.a <= a + WAVY && r.b >= b - WAVY && dir * (r.v - y) > WAVY && dir * (r.v - y) <= edge + 1)) return;
    const v = from(y, dir);
    if (v !== null) out.push({ v, a, b });
  });
  return out;
}
const cut = (loops: Loops, rows: readonly { v: number; a: number; b: number }[], x: boolean): Bar[] =>
  rows.flatMap(({ v, a, b }) => spansAt(loops, v).flatMap(([c, d]): Bar[] => ((p, q) => (q - p >= CRUMB ? [{ x, v, a: p, b: q }] : []))(Math.max(a, c), Math.min(b, d))));

/** 방 하나의 틀. back = 면의 y가 왼쪽을 보는 방이라 y는 거꾸로 센다(늘 왼쪽과 아래의 벽에서 시작한다) */
export function framingOf(loops: Loops, b: Bars, grid: Grid | null, back: boolean): Framing | null {
  if (b.how === 'none' || barLacks(b, grid).length || (b.how === 'joint' && !grid)) return null;
  const turned = flip(loops);
  const box = boxOf(loops);
  /** x와 나란한 줄눈들의 y, y와 나란한 줄눈들의 x */
  const joints = (o: number, size: number, g: number, lo: number, hi: number): number[] => {
    const step = size + g;
    const out: number[] = [];
    for (let i = Math.ceil((lo + WAVY - o + g / 2) / step); o + i * step - g / 2 < hi - WAVY; i++) out.push(o + i * step - g / 2);
    return out;
  };
  const along = grid && { x: joints(grid.oy, grid.h, grid.g, box.y0, box.y1), y: joints(grid.ox, grid.w, grid.g, box.x0, box.x1) };
  const lay = (x: boolean, gap: number, edge: number, spots: readonly number[] | null): Bar[] => cut(x ? loops : turned, rowsIn(x ? loops : turned, gap, edge, spots, x && back), x);
  const onX = !b.cross;
  const main = lay(onX, b.main!, b.edge!, b.how === 'joint' ? along![onX ? 'x' : 'y'] : null);
  let [sub, tie]: [Bar[], Bar[]] = [[], []];
  if (b.how === 'rows') sub = lay(!onX, b.sub!, b.subEdge!, null);
  else {
    const all = (x: boolean): Bar[] => cut(x ? loops : turned, along![x ? 'x' : 'y'].map((v) => ({ v, a: -Infinity, b: Infinity })), x);
    const split = (l: readonly Bar[], by: readonly Bar[]): Bar[] => l.flatMap((s) => {
      const at = [...new Set(by.filter((m) => m.v > s.a + 1 && m.v < s.b - 1 && m.a <= s.v + 1 && m.b >= s.v - 1).map((m) => m.v))].sort((p, q) => p - q);
      return [s.a, ...at].map((a, i): Bar => ({ ...s, a, b: at[i] ?? s.b }));
    });
    const cross = all(!onX);
    sub = split(cross, main);
    tie = split(all(onX).flatMap((s) => without(s, main)), cross);
  }
  const bolts = main.flatMap((s) => {
    const long = s.b - s.a;
    const n = Math.max(1, Math.ceil((long - 2 * b.boltEdge!) / b.bolt! - 1e-9) + 1);
    const e = Math.min(b.boltEdge!, long / 2);
    return Array.from({ length: n }, (_, i): Vec2 => ((u) => (s.x ? { x: u, y: s.v } : { x: s.v, y: u }))(n === 1 ? (s.a + s.b) / 2 : s.a + e + ((long - 2 * e) * i) / (n - 1)));
  });
  return { main, sub, tie, bolts };
}
/** 매다는 틀이 놓인 데를 뺀 나머지 */
function without(s: Bar, main: readonly Bar[]): Bar[] {
  return main.filter((m) => Math.abs(m.v - s.v) < 1).reduce<Bar[]>((l, m) => l.flatMap((p) => [{ ...p, b: Math.min(p.b, m.a) }, { ...p, a: Math.max(p.a, m.b) }].filter((q) => q.b - q.a >= CRUMB)), [s]);
}

/** 토막들을 stick 길이의 가락에서 잘라 쓸 때의 가락 수. again이 아니면 남은 것은 버린다 */
export function sticksOf(spans: readonly number[], stick: number, again: boolean, saw = 0): number {
  const rests: number[] = [];
  let n = 0;
  for (const s of spans) {
    const full = Math.floor((s + 0.5) / stick);
    n += full;
    if (s - full * stick > 0.5) rests.push(s - full * stick);
  }
  if (!again) return n + rests.length;
  const open: number[] = [];
  for (const r of rests.sort((a, b) => b - a)) ((i) => (i >= 0 ? void (open[i]! -= r + saw) : void open.push(stick - r - saw)))(open.findIndex((left) => left >= r - 1e-6));
  return n + open.length;
}
/** 몰딩을 구석에서 구석까지 한 줄로 이은 길이들. 굽은 벽은 이어진 한 줄이다. gates = 트인 데도 지난다 */
export function moldRuns(loops: readonly Loop[], gates: boolean): number[] {
  return loops.flatMap(({ edges, turns }) => {
    const n = edges.length;
    const on = (i: number): boolean => gates || edges[i]!.hole?.kind !== 'open';
    const joined = (i: number): boolean => on(i) && on((i + 1) % n) && !turns[i];
    const start = edges.findIndex((_, i) => !joined((i + n - 1) % n));
    if (start < 0) return [edges.reduce((m, e) => m + e.long, 0)];
    const out: number[] = [];
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n;
      if (!on(i)) continue;
      if (k && joined((i + n - 1) % n)) out[out.length - 1]! += edges[i]!.long;
      else out.push(edges[i]!.long);
    }
    return out.filter((s) => s >= CRUMB);
  });
}
