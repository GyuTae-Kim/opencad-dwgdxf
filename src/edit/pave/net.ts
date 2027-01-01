/**
 * 배치도의 선이 나눈 면과, 면 사이의 토막(PAVEQTY — 828차). 화면을 모른다. mm. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 면을 나누는 셈은 지붕 · 벽 물량과 같은 것(hatch/graph, wallqty/faces)이다. 거기서는 굽은 선을 꺾은선으로 펴지만, 여기서는 호와 타원을 그대로 두고 넓이와 길이를 식으로 낸다: 굽은 보도의 넓이와 경계석이 현의 길이로 줄지 않는다
 *  - 1 ~ 2 mm 비켜 겹쳐 그린 곧은 선은 하나로 본다(roof/calc의 single)
 *  - 끝이 홀로인 선: 30 cm보다 짧게 지나친 것은 버리고, 나머지는 가장 가까운 선까지 얼마나 떨어졌는지 낸다
 * 일의 양: 면을 나누는 셈 한 번, 홀로인 끝마다 그 둘레의 선
 */
import type { Vec2 } from '../../core/model';
import type { Piece } from '../geom/curve';
import { affinePiece } from '../geom/placed';
import { type Curve, derivAt, pieceToCurve } from '../hatch/curves';
import { type Graph, type Piece as Bit, arrange, buildGraph } from '../hatch/graph';
import { single } from '../roof/calc';
import { Grid, add, cross, dot, far, sub, toSeg, unit } from '../runs/plane';
import { type Loop, facesOf } from '../wallqty/faces';

/** 도면에 그린 것 하나. 자리는 mm. layer와 name(담은 블록)은 안에 든 도형이 무엇인지 말하는 데 쓴다 */
export interface Ink {
  pc: Piece;
  layer: string;
  name: string;
}
/** 면 사이의 토막: a에서 b로 가며 왼쪽이 l, 오른쪽이 r인 면. 0은 바깥 */
export interface Side {
  l: number;
  r: number;
  pts: Vec2[];
  long: number;
  /** 호의 반지름. 곧은 선은 null, 타원과 스플라인은 0 */
  radius: number | null;
  /** a에서 b까지 왼쪽으로 꺾인 각의 합 */
  turn: number;
  /** 두 끝에서의 방향 */
  ta: Vec2;
  tb: Vec2;
  /** 그린 것의 차례. 이은 틈이면 -1 */
  ink: number;
}
export interface Area {
  loops: Vec2[][];
  at: Vec2;
  area: number;
  /** 넓이의 두 배를 둘레로 나눈 것 */
  wide: number;
  /** 바깥 고리의 묶음과, 안에 든 묶음들 */
  comp: number;
  inner: { comp: number; area: number }[];
}
export interface Net {
  /** 첫째는 바깥이다 */
  areas: Area[];
  sides: Side[];
  /** 떨어진 데: 홀로인 끝과 가장 가까운 선의 자리 */
  gaps: { a: Vec2; b: Vec2; gap: number }[];
}
/** 한 점으로 보는 거리 · 지나친 것으로 보는 길이 · 떨어진 데로 말하는 거리(mm) */
const [SAME, STUB, AWAY] = [3, 300, 1000];

/** 꺾은선의 꺾인 각의 합(왼쪽 +) */
function turnOf(pts: readonly Vec2[], ta: Vec2, tb: Vec2): number {
  const d = [ta, ...pts.slice(1).map((p, i) => sub(p, pts[i]!)), tb];
  return d.slice(1).reduce((n, v, i) => n + Math.atan2(cross(d[i]!, v), dot(d[i]!, v)), 0);
}
/** join = 이만큼까지 벌어진 데는 잇는다(mm) */
export function netOf(given: readonly Ink[], join = 0): Net {
  const first = given[0];
  const empty: Net = { areas: [{ loops: [], at: { x: 0, y: 0 }, area: Infinity, wide: Infinity, comp: -1, inner: [] }], sides: [], gaps: [] };
  if (!first) return empty;
  const o = first.pc.k === 'line' ? first.pc.a : first.pc.k === 'nurbs' ? first.pc.n.ctrl[0]! : first.pc.c;
  const home = [1, 0, 0, 1, -o.x, -o.y];
  const local = given.map((x, i) => ({ i, pc: affinePiece(x.pc, home) }));
  const lines = single(local.flatMap(({ i, pc }) => (pc.k === 'line' ? [{ i, a: pc.a, b: pc.b }] : [])));
  const list = [...lines.map(({ i, a, b }) => ({ i, pc: { k: 'line', a, b } as Piece })), ...local.filter((x) => x.pc.k !== 'line')];
  const curves = list.flatMap(({ i, pc }): Curve[] => ((c) => (c ? [Object.assign(c, { src: String(i) })] : []))(pieceToCurve(pc)));
  if (!curves.length) return empty;
  const opt = { mergeTol: SAME, sampleTol: 0.5, gapTol: join > SAME ? join : 0 };
  const raw = arrange(curves, { ...opt, gapTol: 0 });
  const g = buildGraph([...curves], opt);
  const bends = g.pieces.map((p) => bulgeOf(g, p));
  const { faces, face } = facesOf(g, loopsIn(g, bends));
  const back = (p: Vec2): Vec2 => add(p, o);
  const ring = (l: Loop): Vec2[] => l.xs.map((x, i) => ({ x: x + o.x, y: l.ys[i]! + o.y }));
  const compOf = (l: Loop): number => g.comp[g.start(l.walk[0]!)]!;
  const areas = faces.map((f, i): Area => (i ? { loops: f.loops.map(ring), at: back(f.at), area: f.area, wide: f.wide, comp: compOf(f.loops[0]!), inner: f.loops.slice(1).map((l) => ({ comp: compOf(l), area: -l.area })) } : empty.areas[0]!));
  const sides = g.pieces.map((p, i): Side => {
    const c = g.curves[p.curve]!;
    const pts = p.xs.map((x, k) => ({ x: x + o.x, y: p.ys[k]! + o.y }));
    const straight = c.kind === 'line';
    const [ta, tb] = straight ? [unit(sub(pts.at(-1)!, pts[0]!)), unit(sub(pts.at(-1)!, pts[0]!))] : [unit(derivAt(c, p.ta)), unit(derivAt(c, p.tb))];
    const round = c.kind === 'conic' && Math.abs(c.ratio - 1) < 1e-9;
    const r = c.kind === 'conic' ? Math.hypot(c.u.x, c.u.y) : 0;
    return { l: face[2 * i]!, r: face[2 * i + 1]!, pts, long: straight ? far(pts[0]!, pts.at(-1)!) : round ? r * (p.tb - p.ta) : p.len, radius: straight ? null : round ? r : 0, turn: straight ? 0 : round ? p.tb - p.ta : turnOf(pts, ta, tb), ta, tb, ink: c.src ? Number(c.src) : -1 };
  });
  return { areas, sides, gaps: gapsIn(raw, join).map((x) => ({ a: back(x.a), b: back(x.b), gap: x.gap })) };
}
/** 꺾은선과 참 곡선 사이의 넓이: a → b로 갈 때 왼쪽 면에 더할 것 */
function bulgeOf(g: Graph, p: Bit): number {
  const c = g.curves[p.curve]!;
  if (c.kind !== 'conic') return 0;
  const r = Math.hypot(c.u.x, c.u.y);
  const o = { x: p.xs[0]!, y: p.ys[0]! };
  // 현과 곡선 사이에서, 현과 꺾은선 사이를 뺀다
  return ((r * r * c.ratio) / 2) * (p.tb - p.ta - Math.sin(p.tb - p.ta)) - p.xs.slice(1).reduce((n, x, i) => n + ((p.xs[i]! - o.x) * (p.ys[i + 1]! - o.y) - (x - o.x) * (p.ys[i]! - o.y)) / 2, 0);
}
function loopsIn(g: Graph, bends: readonly number[]): Loop[] {
  const seen = new Uint8Array(g.pieces.length * 2);
  const out: Loop[] = [];
  for (let h = 0; h < seen.length; h++) {
    if (seen[h]) continue;
    const walk = g.walk(h);
    seen[h] = 1;
    for (const x of walk) seen[x] = 1;
    if (walk.length < 2) continue;
    const { xs, ys } = g.ring(walk);
    const [ox, oy] = [xs[0]!, ys[0]!];
    let area = 0;
    for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) area += ((xs[j]! - ox) * (ys[i]! - oy) - (xs[i]! - ox) * (ys[j]! - oy)) / 2;
    out.push({ walk, xs, ys, area: walk.reduce((n, x) => n + (x & 1 ? -1 : 1) * bends[x >> 1]!, area) });
  }
  return out;
}
/** 홀로인 끝에서 가장 가까운 선까지 */
function gapsIn(raw: Graph, join: number): { a: Vec2; b: Vec2; gap: number }[] {
  const at = new Map<number, number[]>();
  raw.pieces.forEach((p, i) => [p.va, p.vb].forEach((v) => ((l) => (l ? void l.push(i) : void at.set(v, [i])))(at.get(v))));
  const spot = (v: number): Vec2 => ({ x: raw.vx[v]!, y: raw.vy[v]! });
  const near = new Grid<{ i: number; a: Vec2; b: Vec2 }>(AWAY);
  const ends = [...at].filter(([, l]) => l.length === 1);
  if (!ends.length) return [];
  raw.pieces.forEach((p, i) => p.xs.slice(1).forEach((x, k) => ((a, b) => near.put({ i, a, b }, a, b))({ x: p.xs[k]!, y: p.ys[k]! }, { x, y: p.ys[k + 1]! })));
  const out: { a: Vec2; b: Vec2; gap: number }[] = [];
  for (const [v, [i0]] of ends) {
    // 갈라지는 데까지 짧으면 지나친 것이다
    let [now, here, long] = [i0!, v, 0];
    for (;;) {
      const p = raw.pieces[now]!;
      long += p.len;
      here = p.va === here ? p.vb : p.va;
      const next = at.get(here)!;
      if (next.length !== 2 || long > STUB) break;
      now = next.find((x) => x !== now) ?? now;
    }
    if (long <= STUB && at.get(here)!.length > 2) continue;
    const a = spot(v);
    let best: { b: Vec2; gap: number } | null = null;
    for (const s of near.near({ x: a.x - AWAY, y: a.y - AWAY }, { x: a.x + AWAY, y: a.y + AWAY })) {
      if (s.i === i0) continue;
      const { d, t } = toSeg(a, s.a, s.b);
      if (d > SAME && d <= AWAY && (!best || d < best.gap)) best = { b: add(s.a, sub(s.b, s.a), t), gap: d };
    }
    if (best && best.gap > join && !out.some((x) => far(x.a, best!.b) < SAME && far(x.b, a) < SAME)) out.push({ a, ...best });
  }
  return out;
}
/** 면 안의 점인지 */
export function inArea({ loops }: Pick<Area, 'loops'>, { x, y }: Vec2): boolean {
  let on = false;
  for (const l of loops)
    for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
      const [a, b] = [l[i]!, l[j]!];
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) on = !on;
    }
  return on;
}
/** 토막을 따라 f(0 ~ 1)만큼 간 자리와 거기서의 방향 */
export function along({ pts, long, radius, turn, ta }: Pick<Side, 'pts' | 'long' | 'radius' | 'turn' | 'ta'>, f: number): { p: Vec2; t: Vec2 } {
  const a = pts[0]!;
  if (radius === null) return { p: add(a, ta, long * f), t: ta };
  if (radius > 0) {
    const way = turn > 0 ? 1 : -1;
    const [n, k] = [{ x: -ta.y * way, y: ta.x * way }, turn * f];
    const c = add(a, n, radius);
    const [s, e] = [Math.sin(k), Math.cos(k)];
    const v = sub(a, c);
    return { p: { x: c.x + v.x * e - v.y * s, y: c.y + v.x * s + v.y * e }, t: { x: ta.x * e - ta.y * s, y: ta.x * s + ta.y * e } };
  }
  let left = long * f;
  for (let i = 1; i < pts.length; i++) {
    const d = far(pts[i - 1]!, pts[i]!);
    const t = unit(sub(pts[i]!, pts[i - 1]!));
    if (left <= d || i === pts.length - 1) return { p: add(pts[i - 1]!, t, Math.min(left, d)), t };
    left -= d;
  }
  return { p: a, t: ta };
}
