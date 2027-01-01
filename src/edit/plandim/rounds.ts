/**
 * 평면 치수(PLANDIM)가 재는 굽은 벽(807차): 벽마다의 반지름과, 벽과 개구부의 끝에서 끝까지의 호의 길이. 화면을 모른다. 규칙은 모두 정한 것이다.
 *  - 가운데가 같은 호들이 벽 두께 안에 나란하면 벽 하나다. 바깥 면을 잰다: 방에 닿지 않은 쪽, 양쪽이 다 방이면 반지름이 큰 쪽
 *  - 한 동그라미 위에서 끊긴 자리는, 벽의 다른 면도 끊겼고 3 m까지이거나 그 사이에 같은 가운데의 유리가 그려져 있으면 개구부다. 더 넓으면 다른 벽이다
 *  - 바깥 면만 끊겼으면 다른 벽이 와서 붙은 것이라 이어서 잰다
 *  - 타원으로 그린 벽(809차)은 반지름이 하나가 아니라 재지 않는다: AutoCAD의 DIMARC는 호와 폴리선의 호 토막만, DIMRADIUS는 호와 원만 잰다. 개구부는 같은 규칙으로 막아 방을 읽는다
 * 일의 양: 굽은 벽의 호끼리만 견준다
 */
import type { Vec2 } from '../../core/model';
import type { Bend } from './axes';

/** 벽이나 개구부 하나. 각도는 도면 좌표에서 반시계(라디안) */
export interface Arc {
  a0: number;
  a1: number;
  open: boolean;
  /** 개구부에 유리가 그려져 있다 */
  glass?: true;
}
export interface Round {
  /** 도면 좌표와 도면 단위 */
  c: Vec2;
  r: number;
  /** 바깥이 가운데의 반대쪽이면 1, 가운데 쪽이면 -1 */
  out: 1 | -1;
  /** 이어진 차례대로. 온 동그라미면 빈 목록 */
  arcs: Arc[];
  /** 이 면을 그린 호들: 치수를 이을 객체(808차) */
  own: readonly Drawn[];
}
/** 면을 그린 호 하나와 그 객체까지의 핸들들(맨 위부터) */
export interface Drawn {
  a0: number;
  a1: number;
  on: readonly string[] | null;
}
const TAU = Math.PI * 2;
/** 벽 두께와 개구부의 한도, 한자리로 보는 거리와 어긋난 면의 거리(mm). walls.ts와 같다 */
const [THIN, THICK, LEAST, LIMIT, SAME, SLIP] = [30, 650, 100, 3000, 3, 5];
const dist = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);
const turn = (a: number): number => ((a % TAU) + TAU) % TAU;

interface Piece {
  c: Vec2;
  r: number;
  a0: number;
  a1: number;
  on: readonly string[] | null;
}
/** 굽은 선이 동그라미의 한 토막이면 반시계의 두 각도. 타원과 스플라인이면 null */
function pieceOf({ c, r, a, b, pts, full, on: of = null }: Bend, mm: number): Piece | null {
  if (!(r > 0) || pts.some((p) => Math.abs(dist(p, c) - r) * mm > 1 + 1e-3 * r * mm)) return null;
  if (full) return { c, r, a0: 0, a1: TAU, on: of };
  const at = (p: Vec2): number => Math.atan2(p.y - c.y, p.x - c.x);
  const [s, e, m] = [at(a), at(b), at(pts[pts.length >> 1]!)];
  // 아주 얕은 호는 두 점으로만 펴진다: 그때는 짧은 쪽이다
  const ccw = pts.length > 2 ? turn(m - s) <= turn(e - s) : turn(e - s) < Math.PI;
  const a0 = turn(ccw ? s : e);
  return { c, r, a0, a1: a0 + turn(ccw ? e - s : s - e), on: of };
}

/**
 * 굽은 벽을 편 꺾은선을 더 잘게(825차). 도면에서 모은 꺾은선은 한 바퀴에 서른둘쯤이라 반지름 4 m의 방이 0.6 % 좁게 나왔다: 가운데가 1 mm, 반지름의 1/5000보다 들지 않게 하면 넓이가 0.03 % 안이고,
 * 나눠 그리지 않은 굽은 벽의 바깥에 와서 붙은 벽의 끝(20 mm쯤 떨어져 있었다)도 한자리에 든다. 스플라인은 그대로 둔다
 */
export function finer(b: Pick<Bend, 'c' | 'r' | 'axes' | 'pts'>, mm: number): readonly Vec2[] {
  const { c, r, axes, pts } = b;
  if (!(r > 0) || pts.length < 2) return pts;
  const [u, v] = axes ?? [{ x: r, y: 0 }, { x: 0, y: r }];
  const k = u.x * v.y - u.y * v.x;
  const big = Math.max(Math.hypot(u.x, u.y), Math.hypot(v.x, v.y));
  if (Math.abs(k) < 1e-12 * big * big) return pts;
  const at = (p: Vec2): number => Math.atan2((u.x * (p.y - c.y) - u.y * (p.x - c.x)) / k, ((p.x - c.x) * v.y - (p.y - c.y) * v.x) / k);
  const step = 2 * Math.acos(1 - Math.min(2e-4, 1 / (big * mm)));
  const out: Vec2[] = [pts[0]!];
  for (let i = 1; i < pts.length; i++) {
    const [a, d] = ((p, q) => [p, turn(q - p + Math.PI) - Math.PI])(at(pts[i - 1]!), at(pts[i]!)) as [number, number];
    const n = Math.max(1, Math.ceil(Math.abs(d) / step - 1e-6));
    for (let j = 1; j < n; j++) ((t) => out.push({ x: c.x + u.x * Math.cos(t) + v.x * Math.sin(t), y: c.y + u.y * Math.cos(t) + v.y * Math.sin(t) }))(a + (d * j) / n);
    out.push(pts[i]!);
  }
  return out;
}

/** 동그라미의 한 토막인지: 타원과 스플라인은 반지름이 하나가 아니다 */
export const isRound = (b: Bend, mm: number): boolean => pieceOf(b, mm) !== null;

/** 겹치거나 닿은 구간들을 잇는다. slack = 이만큼의 틈은 없는 것이다 */
function merged(list: readonly { a0: number; a1: number }[], slack: number): { a0: number; a1: number }[] {
  const all = list.map(({ a0, a1 }) => ((s) => ({ a0: s, a1: s + (a1 - a0) }))(turn(a0))).sort((p, q) => p.a0 - q.a0);
  const out: { a0: number; a1: number }[] = [];
  for (const x of all) {
    const last = out.at(-1);
    if (last && x.a0 <= last.a1 + slack) last.a1 = Math.max(last.a1, x.a1);
    else out.push({ ...x });
  }
  // 0도를 넘은 것은 처음의 것과 잇는다
  while (out.length > 1 && out.at(-1)!.a1 + slack >= out[0]!.a0 + TAU) ((x, l) => (l.a1 = Math.max(l.a1, x.a1 + TAU)))(out.shift()!, out.at(-1)!);
  return out;
}
/** 그 구간을 목록이 덮은 몫 */
function shareOf(list: readonly { a0: number; a1: number }[], lo: number, hi: number): number {
  let sum = 0;
  for (const { a0, a1 } of list) for (const k of [-TAU, 0, TAU]) sum += Math.max(0, Math.min(hi, a1 + k) - Math.max(lo, a0 + k));
  return sum / (hi - lo);
}

/** 가운데가 같은 호들로 그린 벽 하나. faces = 바깥(반지름이 큰 것)부터의 면마다 이어진 벽과 개구부 */
export interface CurvedWall {
  c: Vec2;
  faces: { r: number; long: Arc; chains: Arc[][]; own: readonly Drawn[] }[];
}

/** 굽은 벽들. bends = 벽의 도면층에서 굽은 벽으로 본 것, panes = 그 밖의 굽은 선(창의 유리), mm = 도면 단위 하나의 mm */
export function curvedWalls(bends: readonly Bend[], panes: readonly Bend[], mm: number): CurvedWall[] {
  const pieces = bends.flatMap((b) => pieceOf(b, mm) ?? []);
  const glass = pieces.length ? panes.flatMap((b) => pieceOf(b, mm) ?? []) : [];
  // 가운데와 반지름이 같은 것끼리
  const rings: { c: Vec2; r: number; own: Piece[] }[] = [];
  for (const p of [...pieces].sort((a, b) => b.a1 - b.a0 - (a.a1 - a.a0))) {
    const ring = rings.find((q) => dist(q.c, p.c) * mm <= 2 * SLIP && Math.abs(q.r - p.r) * mm <= SLIP);
    if (ring) ring.own.push(p);
    else rings.push({ c: p.c, r: p.r, own: [p] });
  }
  const faces = rings.map((q) => ({ ...q, list: merged(q.own, SAME / (q.r * mm)) })).sort((p, q) => q.r - p.r);
  const used = new Set<(typeof faces)[number]>();
  return faces.flatMap((big): CurvedWall[] => {
    if (used.has(big)) return [];
    const wall = [big];
    for (const f of faces) if (f !== big && !used.has(f) && dist(f.c, big.c) * mm <= 2 * SLIP && (wall.at(-1)!.r - f.r) * mm >= THIN && (big.r - f.r) * mm <= THICK && f.list.some((x) => shareOf(big.list, x.a0, x.a1) > 0.5)) wall.push(f);
    for (const f of wall) used.add(f);
    const low = wall.at(-1)!.r;
    const own = glass.filter((g) => dist(g.c, big.c) * mm < 50 && g.r * mm > low * mm - 60 && g.r * mm < big.r * mm + 60);
    return [{ c: big.c, faces: wall.map((f) => ({ r: f.r, long: { ...f.list.reduce((m, x) => (x.a1 - x.a0 > m.a1 - m.a0 ? x : m)), open: false }, chains: chainsOf(f, wall.filter((x) => x !== f), own, mm), own: f.own })) }];
  });
}

/** 한 면을 끝이 있는 데마다 끊고, 그 사이의 벽과 개구부를 차례로 */
function chainsOf({ r, list }: { r: number; list: { a0: number; a1: number }[] }, others: readonly { list: { a0: number; a1: number }[] }[], glass: readonly Piece[], mm: number): Arc[][] {
  if (list.length === 1 && list[0]!.a1 - list[0]!.a0 >= TAU - 1e-6) return [[]];
  /** 앞의 벽과 다음 벽 사이: 개구부 · 이어진 벽 · 끝 */
  const between = (lo: number, hi: number): 'open' | 'wall' | null => {
    const w = (hi - lo) * r * mm;
    // 반 바퀴쯤 비었으면 둥근 모서리나 반원의 뒤쪽이다
    if (hi - lo > 0.9 * Math.PI || (list.length === 1 && hi - lo > Math.PI / 2 && list[0]!.a1 - list[0]!.a0 < hi - lo)) return null;
    if (w < LEAST || others.some((f) => shareOf(f.list, lo, hi) > 0.5)) return w <= LIMIT ? 'wall' : null;
    return w <= LIMIT || shareOf(glass, lo, hi) > 0.8 ? 'open' : null;
  };
  const after = (i: number): number => list[(i + 1) % list.length]!.a0 + (i + 1 < list.length ? 0 : TAU);
  const gaps = list.map((x, i) => between(x.a1, after(i)));
  // 끝이 있는 데의 다음부터. 없으면 한 바퀴를 다 돈다
  const first = (gaps.indexOf(null) + 1) % list.length;
  const out: Arc[][] = [];
  let arcs: Arc[] = [];
  for (let k = 0; k < list.length; k++) {
    const i = (first + k) % list.length;
    const lift = first + k >= list.length ? TAU : 0;
    const [a0, a1, to] = [list[i]!.a0 + lift, list[i]!.a1 + lift, after(i) + lift];
    const last = arcs.at(-1);
    if (last && !last.open) last.a1 = a1;
    else arcs.push({ a0, a1, open: false });
    if (gaps[i] === 'open') arcs.push({ a0: a1, a1: to, open: true, ...(shareOf(glass, a1, to) > 0.8 ? { glass: true as const } : {}) });
    else if (!gaps[i]) out.push(arcs.splice(0));
    // 한 바퀴를 돌아 처음의 벽에 이어진다
    else if (k === list.length - 1) arcs.length > 1 ? (arcs[0]!.a0 = arcs.pop()!.a0 - TAU) : (arcs.at(-1)!.a1 = to);
  }
  if (arcs.length) out.push(arcs);
  return out;
}

/** 타원 벽의 면 하나: 가운데와 이차형식(켤레 반지름을 어떻게 적었든 같은 타원이면 같다), 이어진 토막들의 가운데에서 본 각 */
interface Oval {
  c: Vec2;
  q: readonly [number, number, number];
  list: { a0: number; a1: number }[];
}
/** 가운데에서 각 a 쪽으로 그 타원까지의 거리 */
const ovalAt = ({ q: [xx, xy, yy] }: Pick<Oval, 'q'>, a: number): number => ((c, s) => Math.sqrt((xx * yy - xy * xy) / (yy * c * c - 2 * xy * c * s + xx * s * s)))(Math.cos(a), Math.sin(a));
/** 굽은 벽의 개구부 하나를 막는 줄(820차): 벽의 면을 따라 휜 것을 편 점들과 휜 길이(도면 단위), 벽 두께의 가운데에서 본 자리 */
export interface Lid {
  pts: Vec2[];
  long: number;
  at: Vec2;
  glass: boolean;
}
/** 이보다 크게 휘지 않게 편다: 벽의 토막과 같은 줄로 이어진다 */
const FINE = Math.PI / 72;
const lidOf = (c: Vec2, r: (a: number) => number, lo: number, hi: number, at: Vec2, glass: boolean): Lid => {
  const n = Math.max(1, Math.ceil((hi - lo) / FINE));
  const pts = Array.from({ length: n + 1 }, (_, i) => ((a) => on(c, r(a), a))(lo + ((hi - lo) * i) / n));
  // 토막마다 반지름으로 휜 만큼 늘인다
  return { pts, long: pts.slice(1).reduce((l, p, i) => l + dist(p, pts[i]!), 0) * ((h) => h / Math.sin(h))((hi - lo) / n / 2), at, glass };
};
/** 타원 벽의 개구부를 막는 줄들(809차): 면마다 끝에서 끝까지. bends · panes · mm은 curvedWalls와 같다 */
export function ovalLids(bends: readonly Bend[], panes: readonly Bend[], mm: number): Lid[] {
  const read = (list: readonly Bend[]): Oval[] => {
    const out: Oval[] = [];
    for (const b of list) {
      if (!b.axes || isRound(b, mm) || b.full) continue;
      const [u, v] = b.axes;
      const q = [u.x * u.x + v.x * v.x, u.x * u.y + v.x * v.y, u.y * u.y + v.y * v.y] as const;
      const at = (p: Vec2): number => Math.atan2(p.y - b.c.y, p.x - b.c.x);
      const [s, e, m] = [at(b.a), at(b.b), at(b.pts[b.pts.length >> 1]!)];
      const ccw = b.pts.length > 2 ? turn(m - s) <= turn(e - s) : turn(e - s) < Math.PI;
      const a0 = turn(ccw ? s : e);
      const own = { a0, a1: a0 + turn(ccw ? e - s : s - e) };
      const near = 2 * SLIP * Math.sqrt(q[0] + q[2]);
      const had = out.find((o) => dist(o.c, b.c) * mm <= 2 * SLIP && o.q.every((x, i) => Math.abs(x - q[i]!) * mm <= near));
      if (had) had.list.push(own);
      else out.push({ c: b.c, q, list: [own] });
    }
    return out;
  };
  const faces = read(bends);
  const glass = faces.length ? read(panes) : [];
  for (const f of [...faces, ...glass]) f.list = merged(f.list, SAME / (Math.sqrt(f.q[0] + f.q[2]) * mm));
  return faces.flatMap((f) =>
    f.list.flatMap((x, i): Lid[] => {
      const [lo, hi] = [x.a1, i + 1 < f.list.length ? f.list[i + 1]!.a0 : f.list[0]!.a0 + TAU];
      const m = (lo + hi) / 2;
      if (hi - lo > 0.9 * Math.PI) return [];
      const [p, q] = [lo, hi].map((a) => on(f.c, ovalAt(f, a), a)) as [Vec2, Vec2];
      const w = dist(p, q) * mm;
      /** 같은 가운데에 벽 두께 안으로 나란한 것이 그 사이를 덮은 몫 */
      const over = (list: readonly Oval[], most: number): number => list.reduce((n, o) => Math.max(n, o !== f && dist(o.c, f.c) * mm <= 2 * SLIP && Math.abs(ovalAt(o, m) - ovalAt(f, m)) * mm <= most ? shareOf(o.list, lo, hi) : 0), 0);
      const pane = over(glass, THICK) > 0.8;
      const mate = faces.find((o) => o !== f && dist(o.c, f.c) * mm <= 2 * SLIP && Math.abs(ovalAt(o, m) - ovalAt(f, m)) * mm <= THICK);
      return w >= LEAST && over(faces, THICK) <= 0.5 && (w <= LIMIT || pane) ? [lidOf(f.c, (a) => ovalAt(f, a), lo, hi, on(f.c, (ovalAt(f, m) + ovalAt(mate ?? f, m)) / 2, m), pane)] : [];
    }),
  );
}

const on = (c: Vec2, r: number, a: number): Vec2 => ({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
/** 굽은 벽마다 그 가운데쯤의 점(도면 좌표): 가장 바깥 면의 이어진 벽에서 가장 긴 토막 */
export const roundSpots = (walls: readonly CurvedWall[]): Vec2[] => walls.flatMap(({ c, faces }) => faces[0]!.chains.map((l) => ((a) => on(c, faces[0]!.r, (a.a0 + a.a1) / 2))(l.filter((a) => !a.open).reduce((m, a) => (a.a1 - a.a0 > m.a1 - m.a0 ? a : m), l[0] ?? faces[0]!.long))));
/** 굽은 벽의 개구부를 막는 줄들: 면마다 끝에서 끝까지 */
export const roundLids = (walls: readonly CurvedWall[]): Lid[] => walls.flatMap(({ c, faces }) => faces.flatMap(({ r, chains }) => chains.flat().flatMap((a): Lid[] => (a.open ? [lidOf(c, () => r, a.a0, a.a1, on(c, (faces[0]!.r + faces.at(-1)!.r) / 2, (a.a0 + a.a1) / 2), !!a.glass)] : []))));

/** 잴 것: 벽마다 바깥 면. inside = 그 점(도면 좌표)이 방 안인지 */
export function roundsOf(walls: readonly CurvedWall[], inside: (p: Vec2) => boolean, mm: number): Round[] {
  return walls.flatMap(({ c, faces }) => {
    const [big, small] = [faces[0]!, faces.at(-1)!];
    const at = (r: number, a: number): Vec2 => on(c, r, a);
    const m = (big.long.a0 + big.long.a1) / 2;
    const face = inside(at(big.r + 100 / mm, m)) && small.r * mm > 200 && !inside(at(small.r - 100 / mm, m)) ? small : big;
    return face.chains.map((arcs) => ({ c, r: face.r, out: face === big ? (1 as const) : (-1 as const), arcs, own: face.own }));
  });
}
