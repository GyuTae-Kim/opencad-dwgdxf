/**
 * 마구리 없이 끝난 두 줄 벽의 끝을 찾는 길(방 면적표 — 780차). AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다.
 * 문이나 창 자리에서 벽의 두 줄이 짧은 선으로 막히지 않고 끝난 평면도에서는 벽 속이 그 자리로 이어져, 방의 넓이에 벽 속이 말없이 든다.
 * 여기서는 그런 벽 끝을 찾아 막을 선을 답한다. 방과 방 사이를 막는 것이 아니라 벽의 두 줄 사이만 막는다(열린 자리를 막는 것은 openings.ts)
 *
 *  - 벽 끝: 나란한 줄들이 한자리에서 같은 쪽을 보고 끝난 것. 두 줄이 다 건너편에서 다시 시작하면 끝이 벽 두께까지 어긋나도 된다. 가장 먼 두 줄의 사이가 cap까지. 한 줄만 끝나고 다른 줄은 창의 바깥 줄처럼 그 자리를 지나가도 된다
 *  - 확실한 것(sure): 벽이 끝났다는 다른 표시가 있다 — 건너편에서 같은 줄이 다시 시작한다, 유리나 문턱의 줄이 건너편에서 와 그 사이에 닿는다,
 *    문짝이나 문이 도는 호가 달렸다, 얇은 벽(cap의 0.6배까지)이 문의 폭 안에서 옆벽을 마주 본다
 *  - 표시가 없으면 벽인지 알 수 없다: 두 단의 디딤판, 홑줄로 그린 벽감, 관의 두 줄도 그림이 같다. 양쪽이 다 떠 있는 두 줄은 답하지 않는다
 *  - 벽이 아닌 것: 같은 간격으로 셋 넘게 늘어선 줄(계단의 디딤판), 두 줄이 저마다 바깥으로 꺾인 자리(T자로 이어 그린 벽, 벽감의 입구)
 */
import type { Vec2 } from '../../core/model';
import { boxTree, climb } from '../pdfsnap';
import { toleranceOf } from './boundary';
import { type Curve, derivAt, pointAt } from './curves';
import { type Graph, arrange } from './graph';

export interface Jamb {
  /** 막을 선: 벽의 줄들을 차례로 잇는다 */
  pts: Vec2[];
  sure: boolean;
  /** 막을 선이 닿은 도형을 다 받지 못했다: 더 넓게 보면 벽이 아니라 가구일 수 있다 */
  part?: boolean;
}

export const COS15 = Math.cos(Math.PI / 12);
const COS30 = Math.cos(Math.PI / 6);
/** 휜 벽의 두 끝 사이에서 줄이 돌 수 있는 각(약 31°). 두 줄의 길이는 벽 두께의 이 배만큼 다를 수 있다 */
const BEND = 0.54;
/** 좁은 쪽이 벽 두께의 이 배(2.4 m)를 넘는 닫힌 도형은 가구로 보지 않는다 */
const ROOMY = 6;
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const minus = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const unit = (v: Vec2): Vec2 | null => {
  const l = Math.hypot(v.x, v.y);
  return l > 0 ? { x: v.x / l, y: v.y / l } : null;
};
const back = (u: Vec2): Vec2 => ({ x: -u.x, y: -u.y });

/** 배치의 꼭짓점마다 닿은 조각과, 조각을 곧게 따라가는 길. 짧게 삐져나온 꼬리(tail보다 짧다)는 없는 것으로 본다 */
export function threadsOf(g: Graph, tail: number) {
  const at = (v: number): Vec2 => ({ x: g.vx[v]!, y: g.vy[v]! });
  const ends: number[][] = Array.from({ length: g.vx.length }, () => []);
  g.pieces.forEach((p, i) => {
    ends[p.va]!.push(i);
    ends[p.vb]!.push(i);
  });
  const other = (i: number, v: number): number => (g.pieces[i]!.va === v ? g.pieces[i]!.vb : g.pieces[i]!.va);
  const tails = new Set<number>();
  g.pieces.forEach((p, i) => {
    if (p.len < tail && [[p.va, p.vb], [p.vb, p.va]].some(([a, b]) => ends[a!]!.length === 1 && ends[b!]!.length !== 2)) tails.add(i);
  });
  const of = (v: number): number[] => ends[v]!.filter((i) => !tails.has(i));
  /** 조각 i를 따라 꼭짓점 v로 와서 지나쳐 나가는 방향 */
  const past = (i: number, v: number): Vec2 | null => {
    const p = g.pieces[i]!;
    const d = derivAt(g.curves[p.curve]!, p.vb === v ? p.tb : p.ta);
    return unit(p.vb === v ? d : back(d));
  };
  /** v로 온 조각 i를 곧게 잇는 조각 */
  const straight = (i: number, v: number): number | undefined => {
    const u = past(i, v);
    return u ? of(v).find((k) => k !== i && ((q) => !!q && -dot(q, u) > 1 - 1e-9)(past(k, v))) : undefined;
  };
  return { at, ends, tails, other, of, past, straight };
}

interface End {
  v: number;
  /** 벽의 줄에서 이 끝에 닿은 조각 */
  i: number;
  p: Vec2;
  /** 줄이 뻗던 방향(길이 1) */
  u: Vec2;
  /** 이 끝에 닿은 조각의 곡선 */
  c: Curve;
}

/** 두 줄이 한 벽의 두 면일 수 있는지: 직선끼리, 같은 중심을 도는 호끼리. 문이 도는 호의 끝은 벽의 줄과 짝이 되지 않는다 */
const pairs = (a: Curve, b: Curve, tol: number): boolean =>
  a.kind === b.kind && (a.kind !== 'conic' || b.kind !== 'conic' || Math.hypot(a.c.x - b.c.x, a.c.y - b.c.y) <= tol);

/** 곡선들에서 막히지 않은 벽 끝들. far = 건너편에서 다시 시작하는 줄을 찾을 거리, seen = 원점에서 가로세로로 이만큼까지의 곡선만 받았다(그 밖의 끝은 떠 있는지 모른다). cap보다 두꺼운(두 배까지) 벽처럼 보이는 것은 확실하지 않은 것으로 답한다 */
export function jambsOf(curves: Curve[], cap: number, far: number, seen = Infinity): Jamb[] {
  if (!curves.length) return [];
  const { size, eps } = toleranceOf(curves, { x: 0, y: 0 });
  const g = arrange(curves, { mergeTol: eps, sampleTol: size * 1e-4, gapTol: 0 });
  const long = ({ pts }: Jamb): boolean => Math.hypot(pts.at(-1)!.x - pts[0]!.x, pts.at(-1)!.y - pts[0]!.y) > cap * (1 + 1e-9);
  return [...jambsIn(g, eps, cap, far, seen), ...jambsIn(g, eps, 2 * cap, far, seen).flatMap((j) => (j.sure && long(j) ? [{ ...j, sure: false }] : []))];
}

function jambsIn(g: Graph, eps: number, cap: number, far: number, seen: number): Jamb[] {
  const thin = cap / 8;
  /** 한자리로 보는 어긋남 */
  const slack = cap / 40;
  const { at, ends: touch, other, of, past, straight } = threadsOf(g, slack);
  const curveOf = (i: number): Curve => g.curves[g.pieces[i]!.curve]!;
  /** 아무것도 닿지 않고 떠 있는 끝 */
  const alone = (v: number): boolean => of(v).length === 1 && Math.abs(g.vx[v]!) <= seen && Math.abs(g.vy[v]!) <= seen;
  const arcAt = (i: number): { c: Vec2; r: number } | null => ((c) => (c.kind === 'conic' && c.ratio > 0.999 ? { c: c.c, r: Math.hypot(c.u.x, c.u.y) } : null))(curveOf(i));
  /** u 쪽으로 가 닿은 끝 v가 열린 문짝의 끝이면 그 경첩: 거기서 시작하는 호가 지나온 쪽을 중심으로 돈다 */
  const hingeOf = (v: number, u: Vec2): Vec2 | undefined => {
    for (const q of of(v)) {
      const c = arcAt(q)?.c;
      const w = c && unit(minus(c, at(v)));
      if (w && dot(w, u) < -COS15) return c;
    }
    return undefined;
  };
  const list: End[] = [];
  /** 가로지르는 줄에 맞닿은 끝: 벽 끝은 아니지만, 건너편의 옆벽에 닿아 다시 시작하는 줄일 수 있다 */
  const met: End[] = [];
  /** v에서 w 쪽으로 나가는 조각들 */
  const leaving = (v: number, w: Vec2, cos: number): number[] => of(v).filter((k) => ((q) => !!q && -dot(q, w) > cos)(past(k, v)));
  for (let v = 0; v < touch.length; v++)
    for (const i of of(v)) {
      const u = straight(i, v) === undefined ? past(i, v) : null;
      // 가로지르는 줄에 맞닿은 끝은 거기서 막혀 있다
      if (u && !hingeOf(v, u)) ([1, -1].every((s) => leaving(v, { x: -s * u.y, y: s * u.x }, COS30).length) ? met : list).push({ v, i, p: at(v), u, c: curveOf(i) });
    }
  if (!list.length) return [];
  const byVertex = new Map(list.map((e) => [e.v, e]));
  const all = [...list, ...met];
  const spots = boxTree(all.length, (k) => ({ minX: all[k]!.p.x, minY: all[k]!.p.y, maxX: all[k]!.p.x, maxY: all[k]!.p.y }));
  const pieces = boxTree(g.pieces.length, (k) => g.pieces[k]!);
  /** p에서 u로 길이 d, 양옆으로 w인 띠에 닿는 네모 */
  const strip = (p: Vec2, u: Vec2, d: number, w: number) => (x0: number, y0: number, x1: number, y1: number): boolean => {
    const c = { x: (x0 + x1) / 2 - p.x, y: (y0 + y1) / 2 - p.y };
    const [hx, hy] = [(x1 - x0) / 2, (y1 - y0) / 2];
    const [r, s] = [Math.abs(u.x) * hx + Math.abs(u.y) * hy, Math.abs(u.y) * hx + Math.abs(u.x) * hy];
    return Math.abs(cross(u, c)) <= w + s && dot(u, c) >= -w - r && dot(u, c) <= d + w + r;
  };
  const near = (p: Vec2, u: Vec2, d: number, w: number): number[] => climb(spots, strip(p, u, d, w), Infinity)!;
  const endsIn = (p: Vec2, u: Vec2, d: number, w: number): End[] => near(p, u, d, w).flatMap((k) => list[k] ?? []);

  // --- 줄을 따라가기와 건너편 보기 --------------------------------------------------
  const apart = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
  /** v에서 조각 k를 따라 곧게 간 끝 */
  const follow = (k: number, v: number): number => {
    let [i, z] = [k, other(k, v)];
    for (let q = straight(i, z), n = 0; q !== undefined && n < g.pieces.length; q = straight(i, z), n++) [i, z] = [q, other(q, z)];
    return z;
  };
  /** p에서 w로 d 안에서 처음 만나는 조각과 그 자리 q. want가 받는 것만 */
  const cast = (p: Vec2, w: Vec2, d: number, want: (dir: Vec2, piece: number, d: number) => boolean): { d: number; piece: number; q: Vec2 } | null => {
    let best: { d: number; piece: number; t: number } | null = null;
    for (const i of climb(pieces, strip(p, w, d, 4 * eps), Infinity)!) {
      const { xs, ys, ts } = g.pieces[i]!;
      for (let k = 1; k < xs.length; k++) {
        const a = { x: xs[k - 1]! - p.x, y: ys[k - 1]! - p.y };
        const e = { x: xs[k]! - xs[k - 1]!, y: ys[k]! - ys[k - 1]! };
        const dir = unit(e);
        const den = cross(w, e);
        if (!dir || Math.abs(den) <= 1e-9 * Math.hypot(e.x, e.y)) continue;
        const [s, t] = [cross(a, e) / den, cross(a, w) / den];
        const over = (4 * eps) / Math.hypot(e.x, e.y);
        if (s > slack / 10 && s <= d * (1 + 1e-9) && t >= -over && t <= 1 + over && (!best || s < best.d) && want(dir, i, s)) best = { d: s, piece: i, t: ts[k - 1]! + t * (ts[k]! - ts[k - 1]!) };
      }
    }
    if (!best) return null;
    let q = { x: p.x + w.x * best.d, y: p.y + w.y * best.d };
    const c = curveOf(best.piece);
    // 굽은 줄은 꺾은선으로 만났다: 막을 선이 줄에 닿게 곡선 위의 자리로 옮긴다
    if (c.kind !== 'line') for (let { t } = best, n = 0; n < 4; n++) {
      q = pointAt(c, t);
      const e = derivAt(c, t);
      const den = cross(w, e);
      if (den) t -= cross(w, minus(q, p)) / den;
    }
    return { ...best, q };
  };
  /** 건너편에서 같은 줄이 다시 시작하는 자리까지의 거리. 그 사이를 가로막는 줄이 있거나 없으면 Infinity */
  const facing = (e: End): number => {
    let best = Infinity;
    const curved = e.c.kind !== 'line';
    for (const k of near(e.p, e.u, far, curved ? far / 3 : slack)) {
      const q = all[k]!;
      if (!pairs(e.c, q.c, slack)) continue;
      const d = minus(q.p, e.p);
      const l = dot(d, e.u);
      const off = Math.abs(cross(d, e.u));
      if (l > slack && l < best && (curved ? off <= (BEND / 2) * l && dot(q.u, e.u) < -0.7 : off <= slack && dot(q.u, e.u) < -0.9998)) best = l;
    }
    return best < Infinity && !curved && cast(e.p, e.u, best - slack, (w) => Math.abs(dot(w, e.u)) < COS15) ? Infinity : best;
  };

  // --- 벽 곁에 놓은 것(784차) ------------------------------------------------------
  /** 이어진 줄들의 묶음. closed = 떠 있는 끝이 없다, cut = 받은 곡선 밖으로 이어진다 */
  interface Cluster {
    pieces: number[];
    closed: boolean;
    cut: boolean;
  }
  let clusters: Cluster[] | null = null;
  /** 꼭짓점마다의 묶음을 한 번에 만든다 */
  const makeClusters = (): Cluster[] => {
    const r = Array.from(touch, (_, k) => k);
    const top = (k: number): number => {
      while (r[k] !== k) k = r[k] = r[r[k]!]!;
      return k;
    };
    for (const q of g.pieces) r[top(q.va)] = top(q.vb);
    const made = new Map<number, Cluster>();
    const all = r.map((_, k) => {
      const t = top(k);
      let c = made.get(t);
      if (!c) made.set(t, (c = { pieces: [], closed: true, cut: false }));
      if (touch[k]!.length === 1) c[alone(k) ? 'closed' : 'cut'] = !alone(k);
      return c;
    });
    g.pieces.forEach((q, i) => all[q.va]!.pieces.push(i));
    return all;
  };
  const clusterOf = (v: number): Cluster => (clusters ??= makeClusters())[v]!;
  /** 닫힌 도형(묶음)을 p에서 u와 w로 본 네모와, 그 네 변의 바깥으로 벽 두께 안에 가로놓인 줄이 있는지(u 쪽 · 등 쪽 · w 쪽 · 그 반대쪽) */
  const around = (c: Cluster, p: Vec2, u: Vec2, w: Vec2): { box: [number, number, number, number]; beside: (k: number) => boolean } => {
    let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const i of c.pieces) {
      const { xs, ys } = g.pieces[i]!;
      for (let k = 0; k < xs.length; k++) {
        const q = { x: xs[k]! - p.x, y: ys[k]! - p.y };
        const [a, b] = [dot(q, u), dot(q, w)];
        [a0, a1, b0, b1] = [Math.min(a0, a), Math.max(a1, a), Math.min(b0, b), Math.max(b1, b)];
      }
    }
    const spot = (a: number, b: number): Vec2 => ({ x: p.x + u.x * a + w.x * b, y: p.y + u.y * a + w.y * b });
    const rows: [(t: number) => Vec2, Vec2][] = [
      [(t) => spot(a1, b0 + (b1 - b0) * t), u],
      [(t) => spot(a0, b0 + (b1 - b0) * t), back(u)],
      [(t) => spot(a0 + (a1 - a0) * t, b1), w],
      [(t) => spot(a0 + (a1 - a0) * t, b0), back(w)],
    ];
    return { box: [a0, a1, b0, b1], beside: (k) => [1 / 6, 1 / 2, 5 / 6].some((t) => cast(rows[k]![0](t), rows[k]![1], cap, (dir, i) => Math.abs(dot(dir, rows[k]![1])) < 0.26 && clusterOf(g.pieces[i]!.va) !== c)) };
  };
  /**
   * 끝 e에서 w 쪽을 지나가는 줄(piece)이 벽의 면이 아니라 벽 곁에 놓은 가구의 변인지: 저희끼리 닫힌 도형이고, 벽에서 돌아선 세 쪽 가운데 벽 두께 안에 아무 줄도 없는 쪽이 있다.
   * 벽으로 두른 방의 안쪽 면도 저희끼리 닫힌 도형이지만 그 바깥에는 어느 쪽에나 벽의 다른 면이 있다. 다 받지 못한 도형이면 null
   */
  const furniture = (piece: number, e: End, w: Vec2): boolean | null => {
    const c = clusterOf(g.pieces[piece]!.va);
    if (!c.closed || clusterOf(e.v) === c) return false;
    const { box, beside } = around(c, e.p, e.u, w);
    // 끝이 그 도형의 안에 있으면 둘러싼 벽이다
    if (box[2] < 0 || Math.min(box[1] - box[0], box[3] - box[2]) > ROOMY * cap) return false;
    return c.cut ? null : ![0, 1, 2].every(beside);
  };
  const corners = new Map<Cluster, { u: Vec2; is: boolean }[]>();
  /** 끝 e가 저 자신이 가구의 구석인지: 저희끼리 닫힌 도형이고 두 쪽 넘게 트여 있다. 나란하거나 직각인 변의 구석들은 답이 같아 한 번만 셈한다 */
  const corner = (e: End): boolean => {
    const c = clusterOf(e.v);
    if (!c.closed || c.cut) return false;
    let l = corners.get(c);
    if (!l) corners.set(c, (l = []));
    const old = l.find(({ u }) => Math.min(Math.abs(dot(u, e.u)), Math.abs(cross(u, e.u))) < 1e-6);
    if (old) return old.is;
    const { box, beside } = around(c, e.p, e.u, { x: -e.u.y, y: e.u.x });
    const is = Math.min(box[1] - box[0], box[3] - box[2]) <= ROOMY * cap && [0, 1, 2, 3].filter(beside).length <= 2;
    l.push({ u: e.u, is });
    return is;
  };

  /**
   * 호 없이 옆벽과 나란히 열린 문짝의 끝인지(790차): 떠 있는 줄이 벽 끝에서 나왔고, 거기서 옆벽 쪽으로는 벽의 면이 이어지고 반대쪽은 그 길이만큼(두 짝이면 두 배) 열렸다가 같은 줄로 다시 시작한다.
   * 문짝과 옆벽의 두 줄은 벽과 그림이 같다. 벽의 면이 끊긴 자리의 폭이 문짝과 맞는 것으로만 가르고, 가장 두꺼운 벽보다 짧은 것은 구석의 벽 토막이다
   */
  const ajar = (e: End): boolean => {
    if (e.c.kind !== 'line' || !alone(e.v)) return false;
    const n = { x: -e.u.y, y: e.u.x };
    for (let [i, z, l, k] = [e.i, other(e.i, e.v), g.pieces[e.i]!.len, 0] as [number | undefined, number, number, number]; i !== undefined && l <= far && k < g.pieces.length; k++) {
      for (const w of [n, back(n)]) {
        if (l <= cap || !leaving(z, w, 1 - 1e-6).length || leaving(z, back(w), COS15).length) continue;
        const open = facing({ v: z, i, p: at(z), u: back(w), c: e.c });
        if ([1, 2].some((m) => Math.abs(Math.log((m * l) / open)) <= Math.log(1.15))) return true;
      }
      i = straight(i, z);
      if (i !== undefined) [l, z] = [l + g.pieces[i]!.len, other(i, z)];
    }
    return false;
  };

  // --- 한자리에서 같은 쪽을 보고 끝난 줄들 -----------------------------------------
  /** 꺾이거나 가지를 치지 않고 끝났고, 건너편에서 같은 줄이 다시 시작한다 */
  const resumed = (e: End): boolean => of(e.v).length === 1 && facing(e) < Infinity;
  /** 왼쪽(u에서 반시계)으로 가장 가까운 나란한 끝. 끝이 어긋난 것은 다른 짝이 없고, 어긋난 길이가 두 줄의 사이를 넘지 않고, 둘 다 건너편에서 다시 시작할 때만 */
  const next = new Map<End, { to: End; d: number }>();
  const led = new Set<End>();
  for (const a of list) {
    const n = { x: -a.u.y, y: a.u.x };
    let best: { to: End; d: number } | null = null;
    for (const far of [slack, cap]) {
      if (best || (far > slack && !(a.c.kind === 'line' && resumed(a)))) break;
      for (const b of endsIn(a.p, n, cap, far)) {
        const e = minus(b.p, a.p);
        const d = dot(e, n);
        if (b.v === a.v || !(d > slack / 10) || d > cap * (1 + 1e-9) || Math.abs(dot(e, a.u)) > Math.max(slack, Math.min(far, d)) || dot(a.u, b.u) < COS15 || (best && d >= best.d) || !pairs(a.c, b.c, slack) || (far > slack && !resumed(b)) || corner(b)) continue;
        best = { to: b, d };
      }
    }
    if (best && !corner(a)) {
      next.set(a, best);
      led.add(best.to);
    }
  }
  const rows: { ends: End[]; gaps: number[] }[] = [];
  for (const a of list) {
    if (led.has(a)) continue;
    const row = { ends: [a], gaps: [] as number[] };
    for (let q = next.get(a); q && row.ends.length <= list.length; q = next.get(q.to)) {
      row.ends.push(q.to);
      row.gaps.push(q.d);
    }
    rows.push(row);
  }
  const groups: End[][] = [];
  const cutUp = ({ ends, gaps }: { ends: End[]; gaps: number[] }): void => {
    if (!ends.length) return;
    if (gaps.reduce((s, d) => s + d, 0) <= cap * (1 + 1e-9)) {
      groups.push(ends);
      return;
    }
    const part = (from: number, to: number): void => cutUp({ ends: ends.slice(from, to), gaps: gaps.slice(from, Math.max(from, to - 1)) });
    // 디딤판처럼 같은 간격으로 늘어선 줄은 버리고 그 양쪽만 본다
    for (let i = 0; i + 1 < gaps.length; i++) {
      let [j, sum] = [i, gaps[i]!];
      while (j + 1 < gaps.length && Math.abs(gaps[j + 1]! - gaps[i]!) <= 0.1 * gaps[i]!) sum += gaps[++j]!;
      if (j === i || sum <= cap) continue;
      part(0, i);
      part(j + 2, ends.length);
      return;
    }
    // 두 벽이 나란히 끝났다: 가장 넓은 사이에서 가른다
    const k = gaps.indexOf(gaps.reduce((m, d) => Math.max(m, d), 0));
    part(0, k + 1);
    part(k + 1, ends.length);
  };
  rows.forEach(cutUp);

  // --- 벽이 끝났다는 표시 -----------------------------------------------------------
  /** v에 달린 조각 k가 열린 문짝인지. 호가 없으면 다른 끝이 떠 있는 것만: 건너편에서 다시 시작하거나 나란한 짝이 있으면 벽의 줄이다 */
  const leaf = (k: number, v: number, free: boolean): boolean => {
    const z = follow(k, v);
    if (z === v) return false;
    if (of(z).some((q) => ((c) => !!c && apart(c.c, at(v)) <= thin)(arcAt(q)))) return true;
    const tip = free && alone(z) ? byVertex.get(z) : undefined;
    return !!tip && !next.has(tip) && !led.has(tip) && facing(tip) === Infinity;
  };
  /** 문의 표시: 문짝이 달렸거나, 건너편 경첩을 중심으로 도는 호가 와 닿았다 */
  const hinged = (e: End, free: boolean): boolean =>
    of(e.v).some((k) => k !== e.i && ((c) => !!c && ((q) => !!q && dot(q, e.u) > COS15)(unit(minus(c.c, e.p))))(arcAt(k))) ||
    [1, -1].some((s) => leaving(e.v, { x: -s * e.u.y, y: s * e.u.x }, COS30).some((k) => leaf(k, e.v, free)));
  /** 두 점 사이에 건너편에서 온 줄이 닿았는지: 유리 · 문턱 · 문틀. rim = 두 점의 자리에 닿은 것도 센다 */
  const glazed = (a: Vec2, b: Vec2, { u, c }: End, rim: number): boolean => {
    const n = unit(minus(b, a));
    const l = apart(a, b);
    return !!n && endsIn(a, n, l, slack).some((q) => pairs(q.c, c, slack) && ((d) => dot(q.u, u) < -COS15 && Math.abs(cross(n, d)) <= slack && dot(n, d) > -rim && dot(n, d) < l + rim)(minus(q.p, a)));
  };
  /** 곧게 앞에 선 옆벽까지의 거리 */
  const wallAhead = (e: End): number => cast(e.p, e.u, 3 * cap, (w) => Math.abs(dot(w, e.u)) < 0.26)?.d ?? Infinity;
  /** 자리 q를 지나는 조각이 u 쪽으로 곧게 가 닿는 끝과 거기까지의 거리 */
  const goes = (piece: number, q: Vec2, u: Vec2): { v: number; d: number } => {
    const p = g.pieces[piece]!;
    const w = dot(minus(at(p.vb), at(p.va)), u) > 0 ? p.vb : p.va;
    const k = straight(piece, w);
    const v = k === undefined ? w : follow(k, w);
    return { v, d: dot(minus(at(v), q), u) };
  };
  /** a에서 b까지 이미 선이 놓여 있는지 */
  const drawn = (a: End, b: Vec2): boolean => {
    const w = unit(minus(b, a.p));
    return !!w && leaving(a.v, w, 1 - 1e-6).some((k) => dot(minus(at(follow(k, a.v)), a.p), w) >= apart(a.p, b) - slack / 10);
  };

  /** 다른 끝이 떠 있는 줄 */
  const floats = (e: End): boolean => alone(follow(e.i, e.v));
  /** 창짝처럼 벽의 줄이 아닌 것: 다른 끝이 떠 있거나, 벽 두께만 한 짧은 줄의 가운데에 닿았고 나란한 줄은 뒤로 더 뻗어 있다(behind까지) */
  const sash = (e: End, behind: number): boolean => {
    if (floats(e)) return true;
    const z = follow(e.i, e.v);
    if (behind <= apart(e.p, at(z)) + slack) return false;
    const n = { x: -e.u.y, y: e.u.x };
    const [l, r] = [n, back(n)].map((w) => leaving(z, w, COS15)[0]);
    if (l === undefined || r === undefined) return false;
    const [p, q] = [follow(l, z), follow(r, z)];
    return apart(at(p), at(q)) <= cap * (1 + 1e-9) && [p, q].every((v) => leaving(v, back(e.u), COS15).length > 0);
  };

  const out: Jamb[] = [];
  /** 확실한 벽 끝에 닿은 꼭짓점 */
  const known = new Set<number>();
  const add = (pts: Vec2[], sure: boolean, ends: readonly End[], part = false): void => {
    out.push({ pts, sure, ...(part ? { part } : {}) });
    if (sure) for (const e of ends) known.add(e.v);
  };
  /** 떠 있는 줄에 유리가 닿은 것: 줄의 다른 끝(z)이 벽 끝이면 벽이다(두 창 사이의 벽 조각). 다른 표시만 있으면(signs) 확실하지 않다 */
  const later: { pts: Vec2[]; z: number; signs: boolean }[] = [];
  for (const ends of groups) {
    const [a, z] = [ends[0]!, ends.at(-1)!];
    const wide = apart(a.p, z.p);
    const { u } = a;
    const n = { x: -u.y, y: u.x };
    /** 막을 자리의 바깥으로 꺾여 나가는, 문짝이 아닌 줄 */
    const turns = (e: End, w: Vec2): boolean => leaving(e.v, w, COS30).some((k) => !leaf(k, e.v, true));
    const two = wide >= thin * (1 - 1e-6);
    // 두 줄이면 둘 다 비슷한 자리에서 다시 시작해야 한다: 한 줄은 남의 줄과 우연히 맞을 수 있다. 두 줄의 끝은 벽 두께까지 어긋날 수 있고, 휜 벽은 바깥 줄이 그만큼 더 간다
    const even = slack + (a.c.kind === 'line' ? 1 : BEND) * wide;
    let gap: number | undefined;
    /** 건너편에서 다시 시작하는 자리까지. 도면의 모서리마다 묻게 되므로 쓸 때만 찾는다 */
    const across = (): number => {
      const face = gap === undefined ? ends.map(facing) : [];
      return (gap ??= Math.min(...(two ? face.filter((d, k) => face.some((x, j) => j !== k && Math.abs(x - d) <= even)) : face)));
    };
    /** 두 줄만으로 벽 끝이다 */
    let firm = false;
    if (two) {
      const side = [a, z].map(wallAhead);
      const beside = wide <= 0.6 * cap * (1 + 1e-9) && Math.abs(side[0]! - side[1]!) <= slack;
      // 이미 선이 놓인 사이는 두고, 이어진 빈 사이마다 하나
      for (let i = 0; i + 1 < ends.length; i++) {
        if (drawn(ends[i]!, ends[i + 1]!.p)) continue;
        let j = i + 1;
        while (j + 1 < ends.length && !drawn(ends[j]!, ends[j + 1]!.p)) j++;
        const [p, q] = [ends[i]!, ends[j]!];
        const glass = glazed(p.p, q.p, p, slack);
        const sure = glass || beside || across() < Infinity || ends.some((e) => hinged(e, two));
        if (!(turns(p, back(n)) && turns(q, n)) && (sure || !ends.every(floats))) {
          firm ||= sure;
          add(ends.slice(i, j + 1).map((e) => e.p), sure, ends.slice(i, j + 1));
        }
        i = j;
      }
    }
    // 다른 줄은 이 자리를 지나간다
    const strips: { e: End; q: Vec2; d: number; ahead: number; glass: boolean; loose: boolean; part: boolean }[] = [];
    for (const [e, w] of [[a, back(n)], [z, n]] as const) {
      const to = (d: number): Vec2 => ({ x: e.p.x + w.x * d, y: e.p.y + w.y * d });
      // 유리나 마감선처럼 여기서 끝나는 줄은 지나가는 줄이 아니다: 앞뒤로 다 뻗어 있어야 한다
      const hit = cast(e.p, w, cap - wide, (dir, k, d) => Math.abs(dot(dir, u)) > COS15 && pairs(curveOf(k), e.c, slack) && [u, back(u)].every((t) => goes(k, to(d), t).d > slack) && furniture(k, e, w) !== true);
      if (!hit || (ends.length < 2 && (corner(e) || ajar(e)))) continue;
      if (hit.d + wide < thin * (1 - 1e-6)) {
        // 바짝 붙어 지나가는 짝이 있는 줄은 겹쳐 닫는 창짝이다
        strips.length = 0;
        break;
      }
      const { q } = hit;
      const [on, off] = [goes(hit.piece, q, u), goes(hit.piece, q, back(u))];
      /** 지나가는 줄이 열린 문짝 자신인지: 그 끝의 경첩이 이 자리보다 뒤에 있다 */
      const leaves = e.c.kind === 'line' && ([[on.v, u], [off.v, back(u)]] as const).some(([v, t]) => ((c) => !!c && dot(minus(c, q), t) <= slack)(hingeOf(v, t)));
      /** 두 끝이 다 떠 있는 줄(난간)은 벽의 면이 아니다 */
      const rail = [on, off].every(({ v }) => ((x) => alone(v) && !!x && !next.has(x) && !led.has(x) && facing(x) === Infinity)(byVertex.get(v)));
      if (drawn(e, q) || leaves || rail) continue;
      const glass = glazed(e.p, q, e, -slack);
      if (glass || !turns(e, back(w))) strips.push({ e, q, d: hit.d, ahead: on.d, glass, loose: (two ? [e] : ends).every((x) => sash(x, off.d)), part: furniture(hit.piece, e, w) === null });
    }
    // 유리가 닿은 쪽이 벽이고 다른 쪽은 벽 곁의 선반이나 커튼 자리다. 두 줄이 이미 벽이면 바짝 붙은 줄만 같은 벽의 줄로 본다
    const lit = strips.filter((s) => s.glass);
    for (const { e, q, d, ahead, glass, loose, part } of !two && lit.length === 1 ? lit : strips) {
      // 바짝 붙은 줄들(마감선)은 함께 막는다
      const pts = two ? [e.p, q] : [...(e === a ? [...ends].reverse() : ends).map((x) => x.p), q];
      const signs = firm || ahead >= across() - slack;
      const sure = (glass && !loose) || (signs && (two ? d <= cap / 4 : strips.length === 1 || lit.length === 1));
      if (!sure && glass && loose) later.push({ pts, z: follow(e.i, e.v), signs });
      else if (sure || signs || (!two && !loose && ahead >= wallAhead(e) - slack)) add(pts, sure, [e], part);
    }
  }
  return [...out, ...later.filter(({ z, signs }) => signs || known.has(z)).map(({ pts, z }) => ({ pts, sure: known.has(z) }))];
}
