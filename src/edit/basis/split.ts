/**
 * 면적 산출 근거(AREABASIS — 798차)의 나누기: 닫힌 자리를 네모(가로 × 세로) · 세모(밑변 × 높이 ÷ 2) · 활꼴(반지름과 각) · 원으로 나눈다. 화면과 단위의 글을 모른다.
 * AutoCAD에서 찾지 못한 기능이라 모두 정한 것이다.
 *  - 섬(기둥 · 빈 데)은 따로 나눠 빼는 조각이다: 바깥을 나눌 때는 보지 않는다. 그래서 바깥의 조각은 섬이 없는 방과 같다
 *  - 둥근 변은 현과 활꼴로 가른다. 밖으로 부른 것은 더하고 안으로 파인 것은 뺀다. 현이 다른 변을 지나면 호를 반으로 나눠 다시 본다
 *  - 타원과 스플라인, 곧은 토막으로 이어 그린 둥근 벽은 호들로 어림한다(coarse). 어긋남은 적는 길이의 끝자리의 4분의 1까지다
 *  - 남은 다각형은 꼭짓점에서 그은 선으로 가른다. 선은 벽에 나란하거나 벽을 이은 것이 먼저이고, 조각의 수가 가장 적을 것 같은 쪽을 몇 갈래 앞까지 본다. 꼭 가장 적다는 보장은 없다
 *  - 사다리꼴도 쓰거나 세모로만 나눌 수 있다(821차 — Shapes). 이때는 밑변의 20분의 1보다 낮은 바늘 같은 조각이 덜 생기는 쪽을 먼저 본다
 *  - 끝자리의 20분의 1까지 어긋난 것은 나란하고 직각인 것으로 본다. 그보다 크게 어긋나면 얇은 조각이 따로 생긴다
 *  - 일의 양: 꼭짓점이 n이면 선 하나를 고르는 데 n의 제곱(다각형이 작을 때는 대각선까지 보아 세제곱)이고, 앞을 보는 갈래의 수에는 한도가 있다. 꼭짓점이 많으면 먼저 반씩 가른다
 */
import type { ArcPiece, Piece } from '../geom/curve';
import { pathSignedArea, pieceAt, reversePiece, subPiece } from '../geom/curve';

export interface Pt {
  x: number;
  y: number;
}
export type Seg4 = [number, number, number, number];
/** 사람이 고른 나누기. 자리는 바깥 고리를 두른 상자의 왼쪽 아래에서 잰 것이라 방을 통째로 옮겨도 남는다 */
export interface Plan {
  /** 가로로 먼저 · 세로로 먼저 */
  way: 'auto' | 'h' | 'v';
  /** 나란히 할 벽의 방향(라디안). 없으면 가장 긴 벽들 */
  angle: number | null;
  /** 먼저 가를 선들 */
  cuts: Seg4[];
  /** 쓰지 않을 선들 */
  bans: Seg4[];
}
/** 쓸 조각: 네모와 세모 · 거기에 사다리꼴도 · 세모만 */
export type Shapes = 'parts' | 'trap' | 'tri';
export const plainPlan = (): Plan => ({ way: 'auto', angle: null, cuts: [], bans: [] });
export const isPlainPlan = (p: Plan): boolean => p.way === 'auto' && p.angle === null && !p.cuts.length && !p.bans.length;

/** 조각. sign이 −1이면 뺀다 */
export type Part =
  | { kind: 'rect'; sign: 1 | -1; pts: [Pt, Pt, Pt, Pt] }
  /** 밑변 a → b와 꼭대기, 높이의 발 */
  | { kind: 'tri'; sign: 1 | -1; pts: [Pt, Pt, Pt]; foot: Pt }
  /** 아랫변 a → b, 윗변 c → d. from → foot가 높이다: 윗변의 한 점에서 아랫변에 내린 발 */
  | { kind: 'trap'; sign: 1 | -1; pts: [Pt, Pt, Pt, Pt]; from: Pt; foot: Pt }
  | { kind: 'seg'; sign: 1 | -1; c: Pt; r: number; a0: number; sw: number }
  | { kind: 'disc'; sign: 1 | -1; c: Pt; r: number };

export interface Split {
  parts: Part[];
  /** 가른 선들과 현. own = 사람이 그은 선 */
  cuts: { a: Pt; b: Pt; kind: 'own' | 'auto' | 'chord' }[];
  /** 둥근 변을 현으로 바꾼 바깥 고리와 섬들(반시계): 좌표로 셈할 때의 점들 */
  rings: { sign: 1 | -1; pts: Pt[] }[];
  /** 타원이나 스플라인을 호로 어림했다 */
  coarse: boolean;
  /** 방을 가르지 못한, 사람이 그은 선의 수 */
  unused: number;
  /** 네모와 세모로 나눈 넓이가 방과 같은지. 아니면(선이 스스로 닿는 자리) 좌표로 셈한다 */
  ok: boolean;
}

// --- 고리 ----------------------------------------------------------------------------

interface Edge {
  a: Pt;
  b: Pt;
  arc?: { c: Pt; r: number; a0: number; sw: number };
}
const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const cross = (o: Pt, a: Pt, b: Pt): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const TAU = 2 * Math.PI;
const arcEdge = (c: Pt, r: number, a0: number, sw: number): Edge => ({ a: { x: c.x + r * Math.cos(a0), y: c.y + r * Math.sin(a0) }, b: { x: c.x + r * Math.cos(a0 + sw), y: c.y + r * Math.sin(a0 + sw) }, arc: { c, r, a0, sw } });

/** 세 점을 지나는 호. 한 줄에 놓였으면 null */
function through(a: Pt, m: Pt, b: Pt): ArcPiece | null {
  const [ax, ay, bx, by] = [m.x - a.x, m.y - a.y, b.x - a.x, b.y - a.y];
  const d = 2 * (ax * by - ay * bx);
  if (Math.abs(d) < 1e-9 * (ax * ax + ay * ay + bx * bx + by * by)) return null;
  const [p, q] = [ax * ax + ay * ay, bx * bx + by * by];
  const c = { x: a.x + (by * p - ay * q) / d, y: a.y + (ax * q - bx * p) / d };
  const [a0, a1] = [Math.atan2(a.y - c.y, a.x - c.x), Math.atan2(b.y - c.y, b.x - c.x)];
  const turn = ((a1 - a0) % TAU + TAU) % TAU;
  return { k: 'arc', c, r: dist(a, c), a0, sw: d > 0 ? turn : turn - TAU };
}

/** 타원과 스플라인을 호와 선으로. tol = 어긋나도 되는 만큼 */
function arcsFor(p: Piece, tol: number): Edge[] {
  for (let n = 4; ; n *= 2) {
    const out: Edge[] = [];
    let far = 0;
    for (let i = 0; i < n; i++) {
      const s = subPiece(p, i / n, (i + 1) / n);
      const [a, m, b] = [pieceAt(s, 0), pieceAt(s, 0.5), pieceAt(s, 1)];
      const arc = through(a, m, b);
      for (const t of [0.25, 0.75]) far = Math.max(far, ((q) => (arc ? Math.abs(dist(q, arc.c) - arc.r) : Math.abs(cross(a, b, q)) / (dist(a, b) || 1)))(pieceAt(s, t)));
      out.push(arc ? { a, b, arc } : { a, b });
    }
    if (far <= tol || n >= 256) return out;
  }
}

/** 곧은 토막 여섯 넘게로 이어 그린 둥근 벽을 호 하나로. 모든 점과 토막의 가운데가 호에서 tol 안이고 한쪽으로만 굽을 때만 */
function rounded(edges: readonly Edge[], tol: number): Edge[] {
  const n = edges.length;
  if (n < 6) return [...edges];
  const turn = (i: number): number => ((e, f) => Math.atan2((e.b.x - e.a.x) * (f.b.y - f.a.y) - (e.b.y - e.a.y) * (f.b.x - f.a.x), (e.b.x - e.a.x) * (f.b.x - f.a.x) + (e.b.y - e.a.y) * (f.b.y - f.a.y)))(edges[(i + n - 1) % n]!, edges[i % n]!);
  // 가장 크게 꺾인 귀에서 시작한다: 호의 가운데서 시작하면 둘로 갈린다
  const from = edges.reduce((m, _, i) => (Math.abs(turn(i)) > Math.abs(turn(m)) + 1e-9 ? i : m), 0);
  const at = (i: number): Edge => edges[(from + i) % n]!;
  /** i째부터 k개가 호 하나인지 */
  const fit = (i: number, k: number): Edge | null => {
    const [a, b] = [at(i).a, at(i + k - 1).b];
    const whole = k === n;
    const arc = whole ? through(a, at(Math.floor(n / 3)).a, at(Math.floor((2 * n) / 3)).a) : through(a, at(i + (k >> 1)).a, b);
    if (!arc || arc.r > 1e6 * tol) return null;
    let sum = 0;
    for (let j = i; j < i + k; j++) {
      const e = at(j);
      if (e.arc) return null;
      const m = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
      if (Math.abs(dist(e.a, arc.c) - arc.r) > tol || Math.abs(dist(e.b, arc.c) - arc.r) > tol || Math.abs(dist(m, arc.c) - arc.r) > tol) return null;
      const d = Math.atan2(cross(arc.c, e.a, e.b), (e.a.x - arc.c.x) * (e.b.x - arc.c.x) + (e.a.y - arc.c.y) * (e.b.y - arc.c.y));
      if (d * arc.sw <= 0) return null;
      sum += d;
    }
    return whole ? arcEdge(arc.c, arc.r, arc.a0, Math.sign(arc.sw) * TAU) : { a, b, arc: { c: arc.c, r: arc.r, a0: arc.a0, sw: sum } };
  };
  const all = edges.some((e) => e.arc) ? null : fit(0, n);
  if (all) return [all];
  const out: Edge[] = [];
  for (let i = 0; i < n; ) {
    let [k, best] = [6, i + 6 <= n ? fit(i, 6) : null];
    if (!best) {
      out.push(at(i++));
      continue;
    }
    // 배로 늘려 보고, 안 되면 그 사이를 반씩 좁힌다
    let step = 6;
    for (let next = fit(i, Math.min(n - i, k + step)); k + step <= n - i && next; next = i + k + step <= n ? fit(i, k + step) : null) [best, k, step] = [next, k + step, step * 2];
    for (; step >= 1; step >>= 1) for (let next: Edge | null; i + k + step <= n && (next = fit(i, k + step)); k += step) best = next;
    out.push(best!);
    i += k;
  }
  return out;
}

/** 고리를 변들로: 반시계로, 한 줄에 이어진 선과 한 원에 이어진 호는 하나로 */
function edgesOf(loop: readonly Piece[], o: Pt, fine: number): { edges: Edge[]; coarse: boolean } {
  const turned = pathSignedArea({ pieces: [...loop], closed: true, z: 0 }) < 0 ? [...loop].reverse().map(reversePiece) : loop;
  let coarse = false;
  const at = (p: Pt): Pt => ({ x: p.x - o.x, y: p.y - o.y });
  const raw = turned.flatMap((p): Edge[] => {
    if (p.k === 'line') return [{ a: at(p.a), b: at(p.b) }];
    if (p.k === 'arc') return [arcEdge(at(p.c), p.r, p.a0, p.sw)];
    coarse = true;
    return arcsFor(p, 0.25 * fine).map((e) => (e.arc ? arcEdge(at(e.arc.c), e.arc.r, e.arc.a0, e.arc.sw) : { a: at(e.a), b: at(e.b) }));
  });
  const size = raw.reduce((m, e) => Math.max(m, Math.abs(e.a.x), Math.abs(e.a.y)), 0);
  const tiny = 1e-9 * size;
  const edges = raw.filter((e) => dist(e.a, e.b) > tiny || (e.arc && Math.abs(e.arc.sw) > Math.PI));
  const join = (e: Edge, f: Edge): Edge | null => {
    if (e.arc && f.arc) {
      const { c, r, a0, sw } = e.arc;
      return dist(c, f.arc.c) <= 1e-7 * r && Math.abs(r - f.arc.r) <= 1e-7 * r && sw * f.arc.sw > 0 ? { ...arcEdge(c, r, a0, Math.max(-TAU, Math.min(TAU, sw + f.arc.sw))), b: f.b } : null;
    }
    const l = dist(e.a, f.b);
    return !e.arc && !f.arc && l > tiny && Math.abs(cross(e.a, f.b, e.b)) / l <= 1e-7 * Math.max(dist(e.a, e.b), dist(f.a, f.b)) && (e.b.x - e.a.x) * (f.b.x - f.a.x) + (e.b.y - e.a.y) * (f.b.y - f.a.y) > 0 ? { a: e.a, b: f.b } : null;
  };
  const out: Edge[] = [];
  for (const e of edges) {
    const both = out.length ? join(out.at(-1)!, e) : null;
    if (both) out[out.length - 1] = both;
    else out.push(e);
  }
  for (let both: Edge | null = null; out.length > 1 && (both = join(out.at(-1)!, out[0]!)); ) {
    out.pop();
    out[0] = both;
  }
  const round = rounded(out, 0.25 * fine);
  return { edges: round, coarse: coarse || round.length < out.length };
}

const halved = ({ arc }: Edge): Edge[] => [arcEdge(arc!.c, arc!.r, arc!.a0, arc!.sw / 2), arcEdge(arc!.c, arc!.r, arc!.a0 + arc!.sw / 2, arc!.sw / 2)];
export const areaOf = (p: readonly Pt[]): number => p.reduce((s, a, i) => ((b) => s + a.x * b.y - b.x * a.y)(p[(i + 1) % p.length]!), 0) / 2;

/** 현으로 바꾼 다각형이 스스로 닿거나 뒤집히지 않을 때까지 호를 나눈다 */
function chorded(list: Edge[]): Edge[] {
  let edges = list;
  // 호 하나와 선 하나인 고리는 활꼴 하나다. 그 밖에는 반원보다 큰 호를 나눈다
  if (edges.length > 2 || edges.filter((e) => e.arc).length > 1) while (edges.some((e) => e.arc && Math.abs(e.arc.sw) > Math.PI + 1e-9)) edges = edges.flatMap((e) => (e.arc && Math.abs(e.arc.sw) > Math.PI + 1e-9 ? halved(e) : [e]));
  for (let turn = 0; turn < 12; turn++) {
    const n = edges.length;
    if (n < 3) return edges;
    const hit = new Set<number>();
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const [e, f] = [edges[i]!, edges[j]!];
        if (!e.arc && !f.arc) continue;
        const next = j === i + 1 || (i === 0 && j === n - 1);
        if (next ? foldsBack(i === 0 && j === n - 1 ? f : e, i === 0 && j === n - 1 ? e : f) : meets(e, f)) for (const k of [i, j]) if (edges[k]!.arc) hit.add(k);
      }
    if (!hit.size && areaOf(edges.map((e) => e.a)) <= 0) edges.forEach((e, k) => e.arc && hit.add(k));
    if (!hit.size) return edges;
    edges = edges.flatMap((e, k) => (hit.has(k) ? halved(e) : [e]));
  }
  return edges;
}
/** 이어진 두 변이 겹쳐 되돌아가는지 */
const foldsBack = (e: Edge, f: Edge): boolean => Math.abs(cross(e.a, e.b, f.b)) <= 1e-9 * dist(e.a, e.b) * dist(f.a, f.b) && (e.b.x - e.a.x) * (f.b.x - f.a.x) + (e.b.y - e.a.y) * (f.b.y - f.a.y) < 0;
function meets(e: Edge, f: Edge): boolean {
  // 고리가 한 점에서 스스로 닿은 자리: 그 점에서 한쪽으로 겹쳐 갈 때만 만난 것이다
  const near = 1e-9 * (dist(e.a, e.b) + dist(f.a, f.b));
  for (const [p, q] of [[e.a, e.b], [e.b, e.a]] as const) for (const [r, s] of [[f.a, f.b], [f.b, f.a]] as const) if (dist(p, r) <= near) return Math.abs(cross(p, q, s)) <= 1e-9 * dist(p, q) * dist(r, s) && (q.x - p.x) * (s.x - r.x) + (q.y - p.y) * (s.y - r.y) > 0;
  const slack = 1e-9 * (dist(e.a, e.b) + dist(f.a, f.b)) ** 2;
  const [p, q, r, s] = [cross(e.a, e.b, f.a), cross(e.a, e.b, f.b), cross(f.a, f.b, e.a), cross(f.a, f.b, e.b)];
  const apart = (a: number, b: number): boolean => (a > slack && b > slack) || (a < -slack && b < -slack);
  if (apart(p, q) || apart(r, s)) return false;
  const over = (a: number, b: number, c: number, d: number): boolean => Math.min(Math.max(a, b), Math.max(c, d)) >= Math.max(Math.min(a, b), Math.min(c, d));
  return over(e.a.x, e.b.x, f.a.x, f.b.x) && over(e.a.y, e.b.y, f.a.y, f.b.y);
}

// --- 다각형 가르기 ---------------------------------------------------------------------

/** 고리에서의 자리: k번째 변(k → k+1)의 t. 꼭짓점이면 t가 0 */
interface Spot {
  k: number;
  t: number;
  p: Pt;
}
interface Cut {
  a: Spot;
  b: Spot;
  parts: [Pt[], Pt[]];
  cost: number;
}
interface Work {
  /** 어긋나도 되는 만큼 */
  loose: number;
  size: number;
  way: Plan['way'];
  shapes: Shapes;
  /** 이 자리의 좌표로 옮긴, 쓰지 않을 선 */
  bans: { a: Pt; b: Pt }[];
  /** 앞을 볼 수 있는 갈래의 수 */
  left: number;
  /** 그 뒤로 이만큼 더 가르면 귀와 귀만 잇는다 */
  most: number;
  seen: Map<string, Found>;
}
interface Found {
  cost: number;
  leaves: Pt[][];
  cuts: { a: Pt; b: Pt }[];
}

/** 두 자리를 이은 선으로 가른다 */
function divide(p: readonly Pt[], a: Spot, b: Spot): [Pt[], Pt[]] {
  const walk = (from: Spot, to: Spot): Pt[] => {
    const out = [from.p];
    const n = p.length;
    // from의 다음 꼭짓점부터 to의 앞 꼭짓점까지
    let k = (from.k + 1) % n;
    const end = to.t > 0 ? to.k : (to.k + n - 1) % n;
    const steps = (((end - k) % n) + n) % n;
    if (!(from.k === to.k && from.t < to.t) && !(to.t === 0 && (from.k + 1) % n === to.k)) for (let i = 0; i <= steps; i++, k = (k + 1) % n) out.push(p[k]!);
    out.push(to.p);
    return out;
  };
  return [walk(a, b), walk(b, a)];
}
/** 겹친 점과 한 줄에 놓인 점을 뺀 것 */
function tidy(p: readonly Pt[], tiny: number): Pt[] {
  let out = p.filter((a, i) => dist(a, p[(i + 1) % p.length]!) > tiny);
  out = out.filter((b, i) => {
    const [a, c] = [out[(i + out.length - 1) % out.length]!, out[(i + 1) % out.length]!];
    return Math.abs(cross(a, c, b)) > tiny * dist(a, c) || (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0;
  });
  return out;
}
const isRect = (p: readonly Pt[], loose: number): boolean => {
  if (p.length !== 4) return false;
  const [a, b, c, d] = p as [Pt, Pt, Pt, Pt];
  if (Math.hypot(a.x + c.x - b.x - d.x, a.y + c.y - b.y - d.y) > loose) return false;
  const [w, h] = [dist(a, b), dist(b, c)];
  return Math.abs((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) <= loose * Math.max(w, h);
};
/** 사다리꼴의 아랫변이 시작하는 귀(긴 쪽). 두 변의 나란한 정도는 네모와 같고, 높이를 잴 자리가 두 변에 함께 있을 때만 */
function trapFrom(p: readonly Pt[], loose: number): number | null {
  if (p.length !== 4) return null;
  const all = [0, 1, 2, 3].flatMap((k) => {
    const [a, b, c, d] = [0, 1, 2, 3].map((j) => p[(k + j) % 4]!) as [Pt, Pt, Pt, Pt];
    const l = dist(a, b);
    const high = (q: Pt): number => cross(a, b, q) / l;
    const at = (q: Pt): number => ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / l;
    if (l < dist(c, d) - 1e-9 * l || Math.abs(high(c) - high(d)) > loose || !(Math.min(high(c), high(d)) > loose) || Math.min(l, at(c)) - Math.max(0, at(d)) <= loose) return [];
    return [{ k, l }];
  });
  // 나란한 쌍이 둘이면(평행사변형) 긴 쪽
  return all.sort((x, y) => y.l - x.l)[0]?.k ?? null;
}
/** 한 조각으로 적을 수 있는 네모꼴인지 */
const isLeaf = (p: readonly Pt[], w: Work): boolean => (w.shapes !== 'tri' && isRect(p, w.loose)) || (w.shapes === 'trap' && trapFrom(p, w.loose) !== null);
/** 바늘 같은 조각에 더하는 값: 높이가 가장 긴 변의 20분의 1보다 낮으면 */
const needle = (p: readonly Pt[], long: number, w: Work): number => (w.shapes === 'parts' ? 0 : 0.4 * Math.max(0, 1 - ((p.length === 3 ? 2 : 1) * areaOf(p)) / (long * long * 0.05)));
const isAxial = (a: Pt, b: Pt, loose: number): boolean => Math.min(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) <= loose;

/** 조각이 몇 개쯤 될지 */
function guess(p: readonly Pt[], w: Work): number {
  const n = p.length;
  if (n < 3) return 0;
  const long = p.reduce((m, a, i) => Math.max(m, dist(a, p[(i + 1) % n]!)), 0);
  // 적을 수 없게 얇은 것은 세지 않는다
  if (areaOf(p) < 10 * w.loose * long) return 0.05;
  if (n === 3) return 1.02 + needle(p, long, w);
  if (w.shapes !== 'tri' && isRect(p, w.loose)) return 1 + needle(p, long, w);
  if (isLeaf(p, w)) return 1.01 + needle(p, long, w);
  // 한 조각이 아니면 둘은 든다: 하나로 어림하면 얇은 띠를 끝없이 떼어 낸다
  const fans = (w.shapes === 'trap' ? Math.max(2, Math.ceil((n - 2) / 2)) : n - 2) * 1.02;
  if (w.shapes === 'tri' || !p.every((a, i) => isAxial(a, p[(i + 1) % n]!, w.loose))) return fans;
  const dents = p.filter((b, i) => cross(p[(i + n - 1) % n]!, b, p[(i + 1) % n]!) < 0).length;
  return Math.min(fans, dents + 1);
}

/** 꼭짓점 i에서 d쪽으로 간 선이 처음 닿는 자리. 벽을 따라가거나 밖으로 나가면 null */
function shoot(p: readonly Pt[], i: number, d: Pt, loose: number): Spot | null {
  const n = p.length;
  const v = p[i]!;
  const [e1, e0] = [p[(i + 1) % n]!, p[(i + n - 1) % n]!].map((q) => ({ x: q.x - v.x, y: q.y - v.y })) as [Pt, Pt];
  const c = (a: Pt, b: Pt): number => a.x * b.y - a.y * b.x;
  // 벽에서 이만큼도 벌어지지 않는 선은 벽을 따라가는 것이다
  for (const e of [e1, e0]) if (d.x * e.x + d.y * e.y > 0 && Math.abs(c(d, e)) <= Math.max(loose, 1e-7 * Math.hypot(e.x, e.y))) return null;
  const inside = c(e1, e0) > 0 ? c(e1, d) > 0 && c(d, e0) > 0 : !(c(e0, d) >= 0 && c(d, e1) >= 0);
  return inside ? land(p, v, d, loose, i) : null;
}
/** v에서 d쪽으로 처음 닿는 자리. i = v가 꼭짓점이면 그 번호 */
function land(p: readonly Pt[], v: Pt, d: Pt, loose: number, i = -1): Spot | null {
  const n = p.length;
  let best: Spot | null = null;
  let near = Infinity;
  for (let k = 0; k < n; k++) {
    if (k === i || (k + 1) % n === i) continue;
    const [a, b] = [p[k]!, p[(k + 1) % n]!];
    const [ex, ey] = [b.x - a.x, b.y - a.y];
    const l = Math.hypot(ex, ey);
    const den = d.x * ey - d.y * ex;
    if (Math.abs(den) < 1e-12 * l) continue;
    const s = ((a.x - v.x) * ey - (a.y - v.y) * ex) / den;
    const t = ((a.x - v.x) * d.y - (a.y - v.y) * d.x) / den;
    const slack = Math.min(0.5, loose / l);
    if (s <= loose * 1e-3 || t < -slack || t > 1 + slack || s >= near) continue;
    near = s;
    best = t <= slack ? { k, t: 0, p: a } : t >= 1 - slack ? { k: (k + 1) % n, t: 0, p: b } : { k, t, p: { x: a.x + t * ex, y: a.y + t * ey } };
  }
  return best && best.t === 0 && (best.k === (i + 1) % n || best.k === (i + n - 1) % n) && i >= 0 ? null : best;
}
/** 꼭짓점 i와 j가 서로 보이는지 */
function sees(p: readonly Pt[], i: number, j: number, loose: number): boolean {
  const l = dist(p[i]!, p[j]!);
  const s = shoot(p, i, { x: (p[j]!.x - p[i]!.x) / (l || 1), y: (p[j]!.y - p[i]!.y) / (l || 1) }, loose);
  return !!s && s.t === 0 && s.k === j;
}

function cutsOf(p: readonly Pt[], w: Work): Cut[] {
  const n = p.length;
  const out = new Map<string, Cut>();
  const many = n > 40;
  const add = (i: number, b: Spot, extra: number): void => {
    const a: Spot = { k: i, t: 0, p: p[i]! };
    const key = [a, b].map((s) => (s.t ? `${s.k}+${s.t.toFixed(9)}` : String(s.k))).sort().join(' ');
    const l = dist(a.p, b.p);
    const [dx, dy] = [Math.abs(b.p.x - a.p.x), Math.abs(b.p.y - a.p.y)];
    const against = (w.way === 'h' && dx < dy) || (w.way === 'v' && dy < dx) ? 0.05 : 0;
    const ban = w.bans.some((q) => onLine(q, a.p, b.p, w.loose)) ? 5 : 0;
    const old = out.get(key);
    const fee = extra + 0.002 * (l / w.size) + against + ban;
    if (old && old.cost <= fee) return;
    const parts = divide(p, a, b).map((q) => tidy(q, 1e-9 * w.size)) as [Pt[], Pt[]];
    if (parts.some((q) => q.length < 3 || !(areaOf(q) > 0))) return;
    // 볼록한 귀에서 변의 가운데로 그은 선은 귀의 수를 줄이지 못하면 끝없이 이어진다: 남은 것이 한 조각일 때만
    if (w.shapes !== 'parts' && b.t > 0 && cross(p[(i + n - 1) % n]!, p[i]!, p[(i + 1) % n]!) >= 0 && parts.some((q) => q.length >= n && !isLeaf(q, w))) return;
    out.set(key, { a, b, parts, cost: fee });
  };
  const slants = p.map((a, i) => ({ a, b: p[(i + 1) % n]! })).filter(({ a, b }) => !isAxial(a, b, w.loose)).sort((x, y) => dist(y.a, y.b) - dist(x.a, x.b)).slice(0, 4).map(({ a, b }) => ((l) => ({ x: (b.x - a.x) / l, y: (b.y - a.y) / l }))(dist(a, b)));
  for (let i = 0; i < n; i++) {
    const [u, v, q] = [p[(i + n - 1) % n]!, p[i]!, p[(i + 1) % n]!];
    const dent = cross(u, v, q) < 0;
    if (many && !dent) continue;
    const ways: [Pt, number][] = [[{ x: 1, y: 0 }, 0.003], [{ x: -1, y: 0 }, 0.003], [{ x: 0, y: 1 }, 0.003], [{ x: 0, y: -1 }, 0.003]];
    // 벽을 이은 선이 가장 자연스럽다
    if (dent) for (const [from, to] of [[u, v], [q, v]] as const) ways.push([((l) => ({ x: (to.x - from.x) / l, y: (to.y - from.y) / l }))(dist(from, to)), 0]);
    if (!many) for (const { x, y } of slants) ways.push([{ x: -y, y: x }, 0.004], [{ x: y, y: -x }, 0.004], [{ x, y }, 0.004], [{ x: -x, y: -y }, 0.004]);
    for (const [d, extra] of ways) {
      const b = shoot(p, i, d, w.loose);
      if (b) add(i, b, extra);
    }
    if (n <= 24 || (dent && !many)) for (let j = 0; j < n; j++) if (j !== i && j !== (i + 1) % n && j !== (i + n - 1) % n && (j > i || n > 24) && sees(p, i, j, w.loose)) add(i, { k: j, t: 0, p: p[j]! }, 0.005);
    // 볼록하고 귀가 많으면 몇 귀에서만 맞은편과 그 옆옆 귀를 본다
    if (n > 24 && !dent && i % Math.ceil(n / 12) === 0) for (const j of [(i + (n >> 1)) % n, (i + 2) % n]) if (sees(p, i, j, w.loose)) add(i, { k: j, t: 0, p: p[j]! }, 0.005);
  }
  // 볼록하거나 꼭짓점이 많은 것: 보이는 대각선 하나는 늘 있다
  if (!out.size) for (let step = n >> 1; step > 1 && !out.size; step--) for (let i = 0; i < n && !out.size; i++) if (sees(p, i, (i + step) % n, 0)) add(i, { k: (i + step) % n, t: 0, p: p[(i + step) % n]! }, 0.01);
  if (many) return [[...out.values()].reduce<Cut | null>((m, c) => (!m || Math.max(...c.parts.map((q) => q.length)) < Math.max(...m.parts.map((q) => q.length)) ? c : m), null)].flatMap((c) => c ?? []);
  return [...out.values()];
}
/** 선 a → b가 q와 한 줄에 겹쳐 놓였는지 */
function onLine(q: { a: Pt; b: Pt }, a: Pt, b: Pt, loose: number): boolean {
  const l = dist(q.a, q.b) || 1;
  if ([a, b].some((x) => Math.abs(cross(q.a, q.b, x)) / l > 4 * loose + 1e-6 * l)) return false;
  const at = (x: Pt): number => ((x.x - q.a.x) * (q.b.x - q.a.x) + (x.y - q.a.y) * (q.b.y - q.a.y)) / l;
  const [s, e] = [Math.min(at(a), at(b)), Math.max(at(a), at(b))];
  return Math.min(e, l) - Math.max(s, 0) > 0.5 * Math.min(l, e - s);
}

const keyOf = (p: readonly Pt[], size: number): string => {
  const own = p.map((q) => `${Math.round((q.x / size) * 1e7)},${Math.round((q.y / size) * 1e7)}`);
  const i = own.reduce((m, k, j) => (k < own[m]! ? j : m), 0);
  return [...own.slice(i), ...own.slice(0, i)].join(' ');
};

/** 다각형 하나를 네모와 세모로 */
function solve(p: Pt[], w: Work): Found {
  if (p.length < 3) return { cost: 0, leaves: [], cuts: [] };
  if (p.length === 3) return { cost: guess(p, w), leaves: [p], cuts: [] };
  if (isLeaf(p, w)) return { cost: guess(p, w), leaves: [p], cuts: [] };
  const key = keyOf(p, w.size);
  const had = w.seen.get(key);
  if (had) return had;
  // 얇은 조각은 어떻게 잘라도 얇다: 새 점을 만들지 않고 가른다. 끝없이 잘게 가르지 않게 하는 데도 쓴다
  const all = cutsOf(p, w);
  const long = w.shapes === 'parts' ? 0 : p.reduce((m, a, i) => Math.max(m, dist(a, p[(i + 1) % p.length]!)), 0);
  const plain = guess(p, w) < 1 || w.left < -w.most || areaOf(p) < 0.05 * long * long ? all.filter((c) => c.b.t === 0) : [];
  const list = (plain.length ? plain : all).map((c) => ({ c, g: c.cost + guess(c.parts[0], w) + guess(c.parts[1], w) - 0.004 * Math.max(...c.parts.map((q) => (isRect(q, w.loose) ? areaOf(q) : 0))) / areaOf(p) })).sort((a, b) => a.g - b.g);
  let best: Found | null = null;
  const wide = w.left <= 0 ? 1 : p.length <= 8 ? 6 : p.length <= 16 ? 4 : 2;
  for (const { c, g } of list.slice(0, wide)) {
    if (best && w.left <= 0) break;
    // 어림한 수가 이미 찾은 것보다 하나 넘게 크면 더 볼 것이 없다
    if (best && g > best.cost + 1.2) break;
    w.left--;
    const [x, y] = c.parts.map((q) => solve(q, w)) as [Found, Found];
    const cost = c.cost + x.cost + y.cost - 0.004 * Math.max(...c.parts.map((q) => (isRect(q, w.loose) ? areaOf(q) : 0))) / areaOf(p);
    if (!best || cost < best.cost - 1e-9) best = { cost, leaves: [...x.leaves, ...y.leaves], cuts: [{ a: c.a.p, b: c.b.p }, ...x.cuts, ...y.cuts] };
  }
  best ??= { cost: Infinity, leaves: [], cuts: [] };
  w.seen.set(key, best);
  return best;
}

/** 세모의 밑변: 축에 나란한 변, 없으면 가장 긴 변. 높이의 발이 밑변 안에 들어야 한다 */
function triangle(p: readonly Pt[], loose: number): { pts: [Pt, Pt, Pt]; foot: Pt } {
  const all = [0, 1, 2].map((i) => {
    const [a, b, c] = [p[i]!, p[(i + 1) % 3]!, p[(i + 2) % 3]!];
    const l = dist(a, b);
    const t = ((c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y)) / (l * l);
    const slack = loose / l;
    // 발이 끝에 닿으면(직각) 꼭 그 점으로
    const u = Math.abs(t) <= slack ? 0 : Math.abs(t - 1) <= slack ? 1 : t;
    return { pts: [a, b, c] as [Pt, Pt, Pt], foot: { x: a.x + u * (b.x - a.x), y: a.y + u * (b.y - a.y) }, l, ok: u >= 0 && u <= 1, score: (isAxial(a, b, loose) ? 2 : 0) + (u === 0 || u === 1 ? 1 : 0) };
  });
  return all.filter((x) => x.ok).sort((x, y) => y.score - x.score || y.l - x.l)[0] ?? all.sort((x, y) => y.l - x.l)[0]!;
}

/** 사다리꼴의 높이를 어디서 잴지: 아랫변에 직각인 옆변이 있으면 그 변, 없으면 윗변의 귀 가운데 발이 아랫변에 드는 것, 그것도 없으면 두 변이 함께 있는 데의 가운데 */
function trapezoid(p: readonly Pt[], k: number, loose: number): { pts: [Pt, Pt, Pt, Pt]; from: Pt; foot: Pt } {
  const pts = [0, 1, 2, 3].map((j) => p[(k + j) % 4]!) as [Pt, Pt, Pt, Pt];
  const [a, b, c, d] = pts;
  const l = dist(a, b);
  const at = (q: Pt): number => ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / l;
  const on = (u: number): Pt => ({ x: a.x + (u / l) * (b.x - a.x), y: a.y + (u / l) * (b.y - a.y) });
  const [s, t] = [at(d), at(c)];
  if (Math.abs(s) <= loose) return { pts, from: d, foot: a };
  if (Math.abs(t - l) <= loose) return { pts, from: c, foot: b };
  for (const [q, u] of [[d, s], [c, t]] as const) if (u > 0 && u < l) return { pts, from: q, foot: on(u) };
  const u = (Math.max(0, s) + Math.min(l, t)) / 2;
  return { pts, from: { x: d.x + ((u - s) / (t - s)) * (c.x - d.x), y: d.y + ((u - s) / (t - s)) * (c.y - d.y) }, foot: on(u) };
}

/** 가장 긴 벽들의 방향(0 ~ 90도) */
function mainAngle(edges: readonly Edge[]): number {
  const q = Math.PI / 2;
  const own = edges.filter((e) => !e.arc).map((e) => ({ l: dist(e.a, e.b), a: ((x) => ((x % q) + q) % q)(Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x)) })).map((e) => (q - e.a < 1e-9 ? { ...e, a: 0 } : e));
  const near = (a: number, b: number): boolean => ((d) => Math.min(d, q - d) < 0.002)(Math.abs(a - b));
  const best = own.map((e) => ({ e, sum: own.reduce((s, o) => s + (near(o.a, e.a) ? o.l : 0), 0) })).reduce<{ e: { l: number; a: number }; sum: number } | null>((m, x) => (!m || x.sum > m.sum * (1 + 1e-9) || (x.sum > m.sum * (1 - 1e-9) && x.e.l > m.e.l * (1 + 1e-9)) ? x : m), null);
  // 비스듬한 벽 하나가 조금 더 길어도 가로세로로 선 벽이 있으면 그것을 따른다
  const flat = own.reduce((s, o) => s + (near(o.a, 0) ? o.l : 0), 0);
  return !best || flat > 0.7 * best.sum ? 0 : best.e.a > q / 2 ? best.e.a - q : best.e.a;
}

/**
 * 닫힌 자리 하나를 나눈다. loops = 바깥 고리와 섬들, fine = 적는 길이의 끝자리(도면 단위): 그보다 얇은 조각은 적을 수 없다
 */
export function splitRegion(loops: readonly (readonly Piece[])[], plan: Plan, fine: number, shapes: Shapes = 'parts'): Split {
  const out: Split = { parts: [], cuts: [], rings: [], coarse: false, unused: 0, ok: true };
  const loose = 0.05 * fine;
  loops.forEach((loop, i) => {
    if (!loop.length) return;
    const box = { x: Infinity, y: Infinity };
    for (const p of loop) for (const t of [0, 0.25, 0.5, 0.75, 1]) ((q) => ([box.x, box.y] = [Math.min(box.x, q.x), Math.min(box.y, q.y)]))(pieceAt(p, t));
    const { edges: raw, coarse } = edgesOf(loop, box, fine);
    out.coarse ||= coarse;
    const sign: 1 | -1 = i ? -1 : 1;
    const world = (p: Pt): Pt => ({ x: p.x + box.x, y: p.y + box.y });
    const total = Math.abs(pathSignedArea({ pieces: [...loop], closed: true, z: 0 }));
    const one = raw.length === 1 ? raw[0]!.arc : undefined;
    if (one) {
      out.parts.push({ kind: 'disc', sign, c: world(one.c), r: one.r });
      return;
    }
    const edges = chorded(raw);
    const arcs = edges.flatMap((e) => e.arc ?? []);
    const ring = edges.map((e) => e.a);
    const parts: Part[] = [];
    const cuts: Split['cuts'] = [];
    if (ring.length > 2) {
      out.rings.push({ sign, pts: ring.map(world) });
      const turn = i || plan.angle === null ? mainAngle(raw) : plan.angle;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const to = (p: Pt): Pt => (turn ? { x: p.x * c + p.y * s, y: p.y * c - p.x * s } : p);
      const from = (p: Pt): Pt => (turn ? { x: p.x * c - p.y * s, y: p.y * c + p.x * s } : p);
      const poly = tidy(ring.map(to), 0);
      const size = poly.reduce((m, p) => Math.max(m, dist(p, poly[0]!)), 0) || 1;
      const seg = (l: readonly Seg4[]): { a: Pt; b: Pt }[] => (i ? [] : l.map(([x0, y0, x1, y1]) => ({ a: to({ x: x0, y: y0 }), b: to({ x: x1, y: y1 }) })));
      let list = [tidy(poly, 1e-9 * size)];
      for (const q of seg(plan.cuts)) if (!cutBy(q)) out.unused++;
      function cutBy(q: { a: Pt; b: Pt }): boolean {
        const l = dist(q.a, q.b);
        if (!l) return false;
        const d = { x: (q.b.x - q.a.x) / l, y: (q.b.y - q.a.y) / l };
        // 방 안을 지나는 토막 가운데 가장 긴 것이 가르는 선이다
        const runs = list.flatMap((p, at) => {
          const on = [0, 1, ...p.flatMap((x, i) => {
            const y = p[(i + 1) % p.length]!;
            const den = cross({ x: 0, y: 0 }, { x: q.b.x - q.a.x, y: q.b.y - q.a.y }, { x: y.x - x.x, y: y.y - x.y });
            const t = den ? cross({ x: 0, y: 0 }, { x: x.x - q.a.x, y: x.y - q.a.y }, { x: y.x - x.x, y: y.y - x.y }) / den : 0;
            return t > 0 && t < 1 ? [t] : [];
          })].sort((x, y) => x - y);
          return on.slice(1).map((t, i) => ({ at, len: t - on[i]!, m: ((k) => ({ x: q.a.x + k * (q.b.x - q.a.x), y: q.a.y + k * (q.b.y - q.a.y) }))((t + on[i]!) / 2) }));
        });
        for (const { at, m } of runs.filter((x) => x.len * l > loose && insideOf(list[x.at]!, x.m)).sort((x, y) => y.len - x.len)) {
          const [a, b] = [land(list[at]!, m, { x: -d.x, y: -d.y }, loose), land(list[at]!, m, d, loose)];
          if (!a || !b || (a.k === b.k && a.t === b.t)) continue;
          const two = divide(list[at]!, a, b).map((p) => tidy(p, 1e-9 * size));
          if (two.some((p) => p.length < 3 || !(areaOf(p) > 1e-9 * size * size))) continue;
          list = list.flatMap((p, k) => (k === at ? two : [p]));
          cuts.push({ a: a.p, b: b.p, kind: 'own' });
          return true;
        }
        return false;
      }
      const w: Work = { loose, size, shapes, way: i ? 'auto' : plan.way, bans: seg(plan.bans), left: 400, most: 4 * poly.length, seen: new Map() };
      for (const p of list) {
        const got = solve(p, w);
        if (got.cost === Infinity) out.ok = false;
        cuts.push(...got.cuts.map((x) => ({ ...x, kind: 'auto' as const })));
        for (const leaf of got.leaves) {
          const trap = shapes === 'trap' && leaf.length === 4 && !isRect(leaf, loose) ? trapFrom(leaf, loose) : null;
          if (trap !== null) parts.push({ kind: 'trap', sign, ...trapezoid(leaf, trap, loose) });
          else if (leaf.length === 4) {
            // 왼쪽 아래 귀부터: 가로가 먼저다
            const k = leaf.reduce((m, q, j) => (q.x + q.y < leaf[m]!.x + leaf[m]!.y - loose ? j : m), 0);
            parts.push({ kind: 'rect', sign, pts: [0, 1, 2, 3].map((j) => leaf[(j + k) % 4]!) as [Pt, Pt, Pt, Pt] });
          } else parts.push({ kind: 'tri', sign, ...triangle(leaf, loose) });
        }
      }
      const back = (p: Pt): Pt => world(from(p));
      // 위에서 아래로, 왼쪽에서 오른쪽으로
      const mid = (p: Part): Pt => ('pts' in p ? { x: p.pts.reduce((n, q) => n + q.x, 0) / p.pts.length, y: p.pts.reduce((n, q) => n + q.y, 0) / p.pts.length } : p.c);
      const order = parts.map((p) => ({ p, m: mid(p) })).sort((a, b) => (Math.abs(a.m.y - b.m.y) > 0.05 * size ? b.m.y - a.m.y : a.m.x - b.m.x));
      parts.length = 0;
      for (const { p } of order) parts.push(p.kind === 'trap' ? { ...p, pts: p.pts.map(back) as [Pt, Pt, Pt, Pt], from: back(p.from), foot: back(p.foot) } : 'foot' in p ? { ...p, pts: p.pts.map(back) as [Pt, Pt, Pt], foot: back(p.foot) } : 'pts' in p ? { ...p, pts: p.pts.map(back) as [Pt, Pt, Pt, Pt] } : p);
      for (const x of cuts) [x.a, x.b] = [back(x.a), back(x.b)];
    }
    for (const a of arcs) {
      const own = Math.sign(a.sw) * sign;
      parts.push({ kind: 'seg', sign: own as 1 | -1, c: world(a.c), r: a.r, a0: a.sw > 0 ? a.a0 : a.a0 + a.sw, sw: Math.abs(a.sw) });
      const e = arcEdge(a.c, a.r, a.a0, a.sw);
      cuts.push({ a: world(e.a), b: world(e.b), kind: 'chord' });
    }
    const sum = parts.reduce((n, p) => n + partArea(p), 0) * sign;
    const slack = 1e-7 * total + (coarse ? 0.5 * fine : 2 * loose) * raw.reduce((n, e) => n + (e.arc ? e.arc.r * Math.abs(e.arc.sw) : dist(e.a, e.b)), 0);
    if (Math.abs(sum - total) > slack) out.ok = false;
    out.parts.push(...parts);
    out.cuts.push(...cuts);
  });
  return out;
}
/** 점이 다각형 안인지 */
export function insideOf(p: readonly Pt[], q: Pt): boolean {
  let on = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [a, b] = [p[i]!, p[j]!];
    if (a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) on = !on;
  }
  return on;
}

/** 조각의 넓이. 빼는 것은 음수 */
export function partArea(p: Part): number {
  if (p.kind === 'disc') return p.sign * Math.PI * p.r * p.r;
  if (p.kind === 'seg') return (p.sign * p.r * p.r * (p.sw - Math.sin(p.sw))) / 2;
  return p.sign * Math.abs(areaOf(((o) => p.pts.map((q) => ({ x: q.x - o.x, y: q.y - o.y })))(p.pts[0])));
}
/** 적을 두 수(도면 단위): 네모는 가로와 세로, 세모는 밑변과 높이, 사다리꼴은 아랫변과 높이(윗변은 topOf), 활꼴은 반지름과 각(라디안) */
export function partSize(p: Part): [number, number] {
  if (p.kind === 'disc') return [p.r, TAU];
  if (p.kind === 'seg') return [p.r, p.sw];
  if (p.kind === 'tri') return [dist(p.pts[0], p.pts[1]), dist(p.pts[2], p.foot)];
  if (p.kind === 'trap') return [dist(p.pts[0], p.pts[1]), dist(p.from, p.foot)];
  return [dist(p.pts[0], p.pts[1]), dist(p.pts[1], p.pts[2])];
}
/** 사다리꼴의 윗변. 다른 조각이면 0 */
export const topOf = (p: Part): number => (p.kind === 'trap' ? dist(p.pts[2], p.pts[3]) : 0);
