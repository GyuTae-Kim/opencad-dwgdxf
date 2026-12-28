/**
 * 보와 기둥의 겉에 닿은 슬래브를 칸마다의 두께로(보 · 기둥 물량 FRAMEQTY — 818차). 길이는 mm. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 보의 옆과 기둥의 둘레를 거기 닿은 칸의 변으로 나눠, 토막마다 그 칸의 두께를 단다. 뚫린 데와 바깥에 닿은 토막은 두께가 0이다
 *  - 부호가 없거나 두께를 모르는 칸에 닿은 토막은 넣은 두께로 셈하고 몇 곳인지 말한다(guess)
 *  - 어느 칸에도 닿지 않은 좁은 토막(벽이 붙은 데)은 곁의 얇은 쪽을 따른다: 슬래브는 벽 위로 이어진다
 *  - 보의 위는 두 옆의 두께가 반씩 갖는다. 한 옆에만 있으면 그 두께다. 기둥의 위는 닿은 것 가운데 가장 두꺼운 것이다
 * 일의 양: 보의 옆과 기둥의 변마다 곁에 놓인 칸의 변들
 */
import type { Vec2 } from '../../core/model';
import type { SideHow } from '../frame/calc';
import type { Beam, PlanRead } from '../frame/plan';
import { Grid, cross, dot, far, sub, unit } from '../runs/plane';
import type { CellRead } from './cells';

/** 한 줄에 놓인 것으로 보는 거리와, 벽이 붙은 데로 보는 폭 */
const [ON, GAP] = [5, 700];

export interface Top {
  /** 보의 줄이나 기둥의 변에서의 자리 */
  from: number;
  to: number;
  /** 슬래브의 두께. 0이면 없다 */
  t: number;
  /** 두께를 몰라 넣은 것으로 셈했다 */
  guess: boolean;
}
export interface Tops {
  /** 보마다 두 옆(t = −, +) */
  beams: [Top[], Top[]][];
  /** 기둥마다 */
  columns: Top[][];
  /** 넣은 두께로 셈한 보의 옆의 가운데 */
  guessed: Vec2[];
}
interface Edge {
  a: Vec2;
  b: Vec2;
  t: number;
  guess: boolean;
}

/** 칸의 변들을 두께와 함께. thick = 칸마다의 두께, entered = 넣은 두께 */
function edgesOf(read: CellRead, thick: (cell: number) => number, entered: number): Grid<Edge> {
  const out = new Grid<Edge>(2000);
  const put = (a: Vec2, b: Vec2, t: number, guess: boolean): void => out.put({ a, b, t, guess }, a, b);
  read.cells.forEach((c, i) => c.loops.forEach((l) => l.forEach((r) => put(r.a, r.b, thick(i), false))));
  for (const f of read.others) for (const l of f.loops) l.forEach((p, i) => put(p, l[(i + 1) % l.length]!, f.open ? 0 : entered, !f.open));
  return out;
}
/** a에서 b까지의 줄에 닿은 토막들(a에서의 자리). 닿은 것이 없으면 빈 것 */
function along(edges: Grid<Edge>, a: Vec2, b: Vec2): Top[] {
  const long = far(a, b);
  const u = unit(sub(b, a));
  const hits: Top[] = [];
  for (const e of edges.near(a, b)) {
    const [p, q] = [sub(e.a, a), sub(e.b, a)];
    if (Math.abs(cross(u, p)) > ON || Math.abs(cross(u, q)) > ON || Math.abs(cross(u, unit(sub(e.b, e.a)))) > 0.02) continue;
    const [x, y] = [Math.max(0, Math.min(dot(u, p), dot(u, q))), Math.min(long, Math.max(dot(u, p), dot(u, q)))];
    if (y - x > 1e-3) hits.push({ from: x, to: y, t: e.t, guess: e.guess });
  }
  hits.sort((x, y) => x.from - y.from || y.to - x.to);
  // 겹쳐 읽힌 데는 앞의 것이 갖는다
  const out: Top[] = [];
  for (const h of hits) ((from) => h.to - from > 1e-3 && out.push({ ...h, from }))(Math.max(h.from, out.at(-1)?.to ?? 0));
  return out;
}
/** 닿은 것이 없는 토막을 채운다. held = 네 쪽이 막힌 데로 읽힌 곳(plan.ts) */
function filled(list: readonly Top[], long: number, held: boolean, entered: number): Top[] {
  if (!list.length) return long > 1e-3 ? [{ from: 0, to: long, t: held ? entered : 0, guess: held }] : [];
  const out: Top[] = [];
  let at = 0;
  list.concat({ from: long, to: long, t: 0, guess: false }).forEach((x, i) => {
    const near = [list[i - 1], list[i]].filter((y): y is Top => !!y);
    if (x.from - at > 1e-3) {
      const thin = near.filter((y) => y.t > 0).reduce<Top | null>((m, y) => (!m || y.t < m.t ? y : m), null);
      const narrow = x.from - at <= GAP;
      out.push({ from: at, to: x.from, t: narrow ? (thin?.t ?? 0) : held ? entered : 0, guess: narrow ? !!thin?.guess : held });
    }
    if (i < list.length) out.push(x);
    at = x.to;
  });
  return out;
}

/** 읽은 평면의 보와 기둥마다. how = 사람이 정한 그 보의 슬래브가 닿는 옆 */
export function topsOf(plan: PlanRead, read: CellRead, thick: (cell: number) => number, entered: number, how: (beam: Beam) => SideHow): Tops {
  const edges = edgesOf(read, thick, entered);
  const guessed: Vec2[] = [];
  const beams = plan.beams.map((b): [Top[], Top[]] => {
    const sides = b.sides.map((side, k): Top[] => {
      const t = (k ? 1 : -1) * (b.b / 2);
      const on = (s: number): Vec2 => ({ x: b.o.x + b.u.x * s - b.u.y * t, y: b.o.y + b.u.y * s + b.u.x * t });
      return side.spans.flatMap(({ from, to, slab }) => filled(along(edges, on(from), on(to)), to - from, slab, entered).map((x) => ({ ...x, from: x.from + from, to: x.to + from })));
    }) as [Top[], Top[]];
    const way = how(b);
    if (way !== 'auto') {
      const sum = sides.map((l) => l.reduce((n, x) => n + (x.t > 0 ? x.to - x.from : 0), 0));
      const more = sum[1]! > sum[0]! ? 1 : 0;
      sides.forEach((l, k) => (sides[k] = l.map((x) => (way === 'both' || (way === 'one' && k === more) ? (x.t > 0 ? x : { ...x, t: entered, guess: true }) : { ...x, t: 0, guess: false }))));
    }
    sides.forEach((l, k) => {
      const w = (k ? 1 : -1) * (b.b / 2 + 300);
      for (const x of l) if (x.guess && x.t > 0 && x.to - x.from > GAP / 2) ((s) => guessed.push({ x: b.o.x + b.u.x * s - b.u.y * w, y: b.o.y + b.u.y * s + b.u.x * w }))((x.from + x.to) / 2);
    });
    return sides;
  });
  const columns = plan.columns.map((c) => {
    const parts = c.faces.map((f) => ({ f, long: far(f.a, f.b), got: along(edges, f.a, f.b) }));
    const thin = parts.flatMap((p) => p.got).filter((x) => x.t > 0).reduce<number | null>((m, x) => (m === null || x.t < m ? x.t : m), null);
    return parts.flatMap(({ f, long, got }) => {
      const rest = long - got.reduce((n, x) => n + x.to - x.from, 0);
      // 벽이 덮은 데: 이 기둥에 닿은 다른 칸의 얇은 쪽
      return [...got, ...(rest > 1e-3 && f.slab ? [{ from: 0, to: rest, t: thin ?? entered, guess: thin === null }] : [])];
    });
  });
  return { beams, columns, guessed };
}
