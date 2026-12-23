/**
 * 평면도(WCS XY) 곡선 조각과 경로.
 * 조각의 매개변수 t는 [0, 1]이다(선: a→b, 호: a0 + t·sw, 타원호: t0 + t·dt, NURBS: u0 + t·(u1 − u0)).
 * 경로의 전역 매개변수 s는 조각 i에서 i + t다.
 */
import type { Vec2 } from '../../core/model';
import { type Box, TAU, ccwFrom, dist, emptyBox, growBox } from './math';
import { type Nurbs, nurbsDeriv, nurbsPoint, sampleNurbs } from './nurbs';

export interface PieceExtra {
  /** 폴리선 폭(시작·끝) */
  w0?: number;
  w1?: number;
  /** 3D 선분의 양 끝 Z */
  za?: number;
  zb?: number;
}

export interface LinePiece extends PieceExtra {
  k: 'line';
  a: Vec2;
  b: Vec2;
  /** 무한(XLINE·RAY): a 쪽·b 쪽으로 끝이 없음 */
  inf0?: boolean;
  inf1?: boolean;
}

export interface ArcPiece extends PieceExtra {
  k: 'arc';
  c: Vec2;
  r: number;
  a0: number;
  /** 부호 있는 중심각(+ 반시계) */
  sw: number;
}

export interface EllPiece extends PieceExtra {
  k: 'ell';
  c: Vec2;
  /** 켤레 반지름 벡터(θ = 0, θ = π/2의 점) */
  u: Vec2;
  v: Vec2;
  t0: number;
  dt: number;
}

export interface NurbsPiece extends PieceExtra {
  k: 'nurbs';
  n: Nurbs;
  u0: number;
  u1: number;
}

export type Piece = LinePiece | ArcPiece | EllPiece | NurbsPiece;

export interface Path {
  pieces: Piece[];
  closed: boolean;
  /** 평면 객체의 WCS Z(고도) */
  z: number;
}

// ---------------------------------------------------------------------------
// 조각
// ---------------------------------------------------------------------------

export function pieceAt(p: Piece, t: number): Vec2 {
  switch (p.k) {
    case 'line':
      return { x: p.a.x + (p.b.x - p.a.x) * t, y: p.a.y + (p.b.y - p.a.y) * t };
    case 'arc': {
      const a = p.a0 + p.sw * t;
      return { x: p.c.x + p.r * Math.cos(a), y: p.c.y + p.r * Math.sin(a) };
    }
    case 'ell': {
      const th = p.t0 + p.dt * t;
      const c = Math.cos(th);
      const s = Math.sin(th);
      return { x: p.c.x + p.u.x * c + p.v.x * s, y: p.c.y + p.u.y * c + p.v.y * s };
    }
    case 'nurbs': {
      const q = nurbsPoint(p.n, p.u0 + (p.u1 - p.u0) * t);
      return { x: q.x, y: q.y };
    }
  }
}

/** dP/dt */
export function pieceD1(p: Piece, t: number): Vec2 {
  switch (p.k) {
    case 'line':
      return { x: p.b.x - p.a.x, y: p.b.y - p.a.y };
    case 'arc': {
      const a = p.a0 + p.sw * t;
      return { x: -p.r * Math.sin(a) * p.sw, y: p.r * Math.cos(a) * p.sw };
    }
    case 'ell': {
      const th = p.t0 + p.dt * t;
      const c = Math.cos(th);
      const s = Math.sin(th);
      return { x: (-p.u.x * s + p.v.x * c) * p.dt, y: (-p.u.y * s + p.v.y * c) * p.dt };
    }
    case 'nurbs': {
      const d = nurbsDeriv(p.n, p.u0 + (p.u1 - p.u0) * t);
      const k = p.u1 - p.u0;
      return { x: d.x * k, y: d.y * k };
    }
  }
}

/** 단위 접선(진행 방향) */
export function pieceTangent(p: Piece, t: number): Vec2 {
  let d = pieceD1(p, t);
  let l = Math.hypot(d.x, d.y);
  if (!(l > 1e-300)) {
    // 끝에서 도함수가 0이면 조금 안쪽
    const tt = t < 0.5 ? t + 1e-6 : t - 1e-6;
    d = pieceD1(p, tt);
    l = Math.hypot(d.x, d.y);
    if (!(l > 1e-300)) return { x: 1, y: 0 };
  }
  return { x: d.x / l, y: d.y / l };
}

/** 5점 가우스 적분의 자리와 무게 */
export const GL5 = [
  [-0.906179845938664, 0.236926885056189],
  [-0.538469310105683, 0.478628670499366],
  [0, 0.568888888888889],
  [0.538469310105683, 0.478628670499366],
  [0.906179845938664, 0.236926885056189],
] as const;

/** 빠르기 v의 a ~ b 적분(5점 가우스, 고른 칸 m개) */
function gauss(v: (t: number) => number, a: number, b: number, m = 1): number {
  let L = 0;
  const h = (b - a) / m;
  for (let i = 0; i < m; i++) for (const [x, w] of GL5) L += w * v(a + h * (i + (x + 1) / 2)) * (h / 2);
  return L;
}

/**
 * 빠르기가 급히 바뀌는 곳(가는 타원의 장축 끝, 스플라인이 급히 꺾이는 곳)은 고른 칸으로는 끝자리가 틀린다(747차 타원 — 장축 반지름 100, 단축 5의 둘레가
 * 401.9427, 맞는 값 401.9426. 774차 스플라인 — 16.3639가 16.3641). 칸을 둘로 나눈 값과 같아질 때까지 그 칸만 나눈다
 */
function fine(v: (t: number) => number, a: number, b: number, tol: number, depth = 24, whole = gauss(v, a, b)): number {
  const m = (a + b) / 2;
  const l = gauss(v, a, m);
  const r = gauss(v, m, b);
  if (depth <= 0 || Math.abs(l + r - whole) <= tol) return l + r;
  return fine(v, a, m, tol, depth - 1, l) + fine(v, m, b, tol, depth - 1, r);
}

/** 넙스 n의 매개변수 a ~ b 길이. 매듭 구간마다 나눠 적분한다. tall이면 Z까지 */
function nurbsLen(n: Nurbs, a: number, b: number, tall: boolean): number {
  let [size, far] = [0, 0];
  const o = n.ctrl[0]!;
  for (const c of n.ctrl) {
    size = Math.max(size, Math.abs(c.x - o.x), Math.abs(c.y - o.y), Math.abs(c.z - o.z));
    far = Math.max(far, Math.abs(c.x), Math.abs(c.y));
  }
  // 큰 좌표에서는 빠르기의 반올림이 이만큼이라 더 나눠도 같아지지 않는다
  const tol = 1e-11 * size + 1e-14 * far;
  const v = (u: number): number => {
    const d = nurbsDeriv(n, u);
    return tall ? Math.hypot(d.x, d.y, d.z) : Math.hypot(d.x, d.y);
  };
  let L = 0;
  let from = a;
  for (const k of [...n.knots.filter((u) => u > a && u < b), b]) {
    const m = (from + k) / 2;
    if (k > from) L += fine(v, from, m, tol, 12) + fine(v, m, k, tol, 12);
    from = k;
  }
  return L;
}

/** t0 → t1 길이(t0 > t1이면 양수 그대로) */
export function pieceLength(p: Piece, t0 = 0, t1 = 1): number {
  const lo = Math.min(t0, t1);
  const hi = Math.max(t0, t1);
  switch (p.k) {
    case 'line':
      return dist(p.a, p.b) * (hi - lo);
    case 'arc':
      return p.r * Math.abs(p.sw) * (hi - lo);
    case 'ell': {
      const m = Math.max(2, Math.ceil((Math.abs(p.dt) * (hi - lo)) / (Math.PI / 16)));
      const v = (t: number): number => {
        const d = pieceD1(p, t);
        return Math.hypot(d.x, d.y);
      };
      if (Math.abs(p.u.x * p.v.y - p.u.y * p.v.x) >= 0.3 * (p.u.x ** 2 + p.u.y ** 2 + p.v.x ** 2 + p.v.y ** 2)) return gauss(v, lo, hi, m);
      let L = 0;
      const h = (hi - lo) / m;
      for (let i = 0; i < m; i++) L += fine(v, lo + h * i, lo + h * (i + 1), 1e-13 * pieceSize(p));
      return L;
    }
    case 'nurbs': {
      const at = (t: number) => p.u0 + (p.u1 - p.u0) * t;
      return nurbsLen(p.n, Math.min(at(lo), at(hi)), Math.max(at(lo), at(hi)), false);
    }
  }
}

/**
 * 조각의 실제 길이(Z까지, 748차): 선은 두 끝의 Z, 넙스는 조정점의 Z로 잰다. 평면 조각은 pieceLength(평면도 길이)와 같다.
 * LIST·특성 칸이 보이는 길이라 길이를 묻거나 나누는 명령(LENGTHEN·DIVIDE·MEASURE·AREA의 둘레)이 이것을 쓴다
 */
export function pieceLength3(p: Piece, t0 = 0, t1 = 1): number {
  if (p.k === 'line') return Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y, (p.zb ?? 0) - (p.za ?? 0)) * Math.abs(t1 - t0);
  if (p.k !== 'nurbs' || p.n.ctrl.every((c) => c.z === p.n.ctrl[0]!.z)) return pieceLength(p, t0, t1);
  const at = (t: number) => p.u0 + (p.u1 - p.u0) * t;
  return nurbsLen(p.n, Math.min(at(t0), at(t1)), Math.max(at(t0), at(t1)), true);
}

/** 조각 위 t 자리의 Z(선은 두 끝 사이, 넙스는 곡선). 평면 조각은 null — 경로의 z */
function pieceZ(p: Piece, t: number): number | null {
  if (p.k === 'line') return p.za === undefined ? null : p.za + ((p.zb ?? p.za) - p.za) * t;
  return p.k === 'nurbs' ? nurbsPoint(p.n, p.u0 + (p.u1 - p.u0) * t).z : null;
}

/** 시작(t = 0)에서 길이 L인 곳의 t(L이 전체보다 길면 1을 넘긴다 — 선·호만). len은 잴 길이(평면도 pieceLength, Z까지 pieceLength3) */
export function pieceTAtLength(p: Piece, L: number, len: typeof pieceLength = pieceLength): number {
  if (p.k === 'line') {
    const l = len(p);
    return l > 0 ? L / l : 0;
  }
  if (p.k === 'arc') {
    const l = p.r * Math.abs(p.sw);
    return l > 0 ? L / l : 0;
  }
  const total = len(p);
  if (!(total > 0)) return 0;
  if (L >= total) return 1;
  if (L <= 0) return 0;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (len(p, 0, m) < L) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

export interface FlatPt {
  t: number;
  x: number;
  y: number;
}

/** 조각을 꺾은선으로(매개변수 포함) */
export function flattenPiece(p: Piece, tol: number): FlatPt[] {
  const out: FlatPt[] = [];
  switch (p.k) {
    case 'line':
      out.push({ t: 0, ...p.a }, { t: 1, ...p.b });
      return out;
    case 'arc':
    case 'ell': {
      const r = p.k === 'arc' ? p.r : Math.max(Math.hypot(p.u.x, p.u.y), Math.hypot(p.v.x, p.v.y));
      const sweep = Math.abs(p.k === 'arc' ? p.sw : p.dt);
      let step = tol >= r ? Math.PI / 4 : 2 * Math.acos(1 - tol / r);
      if (!(step > 0)) step = Math.PI / 64;
      const n = Math.min(4096, Math.max(Math.ceil(sweep / step), Math.ceil((sweep / TAU) * 16), 1));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        out.push({ t, ...pieceAt(p, t) });
      }
      return out;
    }
    case 'nurbs': {
      const a = Math.min(p.u0, p.u1);
      const b = Math.max(p.u0, p.u1);
      const s = sampleNurbs(p.n, tol, a, b);
      for (const q of s) out.push({ t: (q.u - p.u0) / (p.u1 - p.u0), x: q.x, y: q.y });
      if (p.u0 > p.u1) out.reverse();
      return out;
    }
  }
}

export function pieceBox(p: Piece, b: Box = emptyBox()): Box {
  if (p.k === 'line') {
    growBox(b, p.a.x, p.a.y);
    growBox(b, p.b.x, p.b.y);
    return b;
  }
  if (p.k === 'arc') {
    const s = pieceAt(p, 0);
    const e = pieceAt(p, 1);
    growBox(b, s.x, s.y);
    growBox(b, e.x, e.y);
    const lo = p.sw >= 0 ? p.a0 : p.a0 + p.sw;
    const sw = Math.abs(p.sw);
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      if (sw >= TAU - 1e-12 || ccwFrom(lo, a) <= sw) growBox(b, p.c.x + p.r * Math.cos(a), p.c.y + p.r * Math.sin(a));
    }
    return b;
  }
  for (const q of flattenPiece(p, pieceSize(p) * 1e-4)) growBox(b, q.x, q.y);
  return b;
}

/** 조각 크기(공차 계산용) */
export function pieceSize(p: Piece): number {
  switch (p.k) {
    case 'line':
      return Math.max(dist(p.a, p.b), 1e-9);
    case 'arc':
      return Math.max(p.r, 1e-9);
    case 'ell':
      return Math.max(Math.hypot(p.u.x, p.u.y), Math.hypot(p.v.x, p.v.y), 1e-9);
    case 'nurbs': {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const q of p.n.ctrl) {
        minX = Math.min(minX, q.x);
        minY = Math.min(minY, q.y);
        maxX = Math.max(maxX, q.x);
        maxY = Math.max(maxY, q.y);
      }
      return Math.max(Math.hypot(maxX - minX, maxY - minY), 1e-9);
    }
  }
}

/** 조각의 [t0, t1] 부분(t0 > t1이면 거꾸로). 폭·Z는 비율로 잇는다 */
export function subPiece(p: Piece, t0: number, t1: number): Piece {
  const extra: PieceExtra = {};
  if (p.w0 !== undefined || p.w1 !== undefined) {
    const w0 = p.w0 ?? 0;
    const w1 = p.w1 ?? w0;
    extra.w0 = w0 + (w1 - w0) * t0;
    extra.w1 = w0 + (w1 - w0) * t1;
  }
  if (p.za !== undefined || p.zb !== undefined) {
    const za = p.za ?? 0;
    const zb = p.zb ?? za;
    extra.za = za + (zb - za) * t0;
    extra.zb = za + (zb - za) * t1;
  }
  switch (p.k) {
    case 'line':
      return { k: 'line', a: pieceAt(p, t0), b: pieceAt(p, t1), ...extra };
    case 'arc':
      return { k: 'arc', c: { ...p.c }, r: p.r, a0: p.a0 + p.sw * t0, sw: p.sw * (t1 - t0), ...extra };
    case 'ell':
      return { k: 'ell', c: { ...p.c }, u: { ...p.u }, v: { ...p.v }, t0: p.t0 + p.dt * t0, dt: p.dt * (t1 - t0), ...extra };
    case 'nurbs':
      return { k: 'nurbs', n: p.n, u0: p.u0 + (p.u1 - p.u0) * t0, u1: p.u0 + (p.u1 - p.u0) * t1, ...extra };
  }
}

export function reversePiece(p: Piece): Piece {
  return subPiece(p, 1, 0);
}

export interface Nearest {
  t: number;
  p: Vec2;
  d: number;
}

function golden(f: (t: number) => number, lo: number, hi: number, iters = 60): number {
  const g = (Math.sqrt(5) - 1) / 2;
  let a = lo;
  let b = hi;
  let c = b - g * (b - a);
  let d = a + g * (b - a);
  let fc = f(c);
  let fd = f(d);
  for (let i = 0; i < iters; i++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - g * (b - a);
      fc = f(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + g * (b - a);
      fd = f(d);
    }
  }
  return (a + b) / 2;
}

/**
 * 표본 꺾은선에서 q에 가까운 구간을 골라 곡선 위에서 좁힌 매개변수. 표본 점이 아니라 선분까지의 거리로 고르고, 곡선이 제 옆을 지나면(고리 꼴 스플라인·납작한 타원)
 * 떨어진 구간을 모두 좁혀 견준다(755차 — 전에는 가장 가까운 표본 점 하나만 좁혀 옆 가지의 점을 골랐다).
 * tol: 표본 선분이 곡선에서 벗어난 거리, over: 양 끝 밖으로 더 찾는 매개변수(닫힌 곡선)
 */
function refineNearest(p: Piece, s: readonly { t: number; x: number; y: number }[], q: Vec2, tol: number, over = 0): number {
  const n = s.length - 1;
  if (n < 1) return s[0]?.t ?? 0;
  const ds = new Float64Array(n);
  let least = Infinity;
  for (let i = 0; i < n; i++) {
    const a = s[i]!;
    const dx = s[i + 1]!.x - a.x;
    const dy = s[i + 1]!.y - a.y;
    const l2 = dx * dx + dy * dy;
    const k = l2 > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0;
    ds[i] = Math.hypot(q.x - a.x - dx * k, q.y - a.y - dy * k);
    least = Math.min(least, ds[i]!);
  }
  let t = s[0]!.t;
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    if (ds[i]! > least + 2 * tol || (i > 0 && ds[i]! > ds[i - 1]!) || (i + 1 < n && ds[i]! >= ds[i + 1]!)) continue;
    const a = i > 0 ? s[i - 1]!.t : s[0]!.t - over;
    const b = i + 2 <= n ? s[i + 2]!.t : s[n]!.t + over;
    const tt = golden((x) => dist(pieceAt(p, x), q), Math.min(a, b), Math.max(a, b));
    const d = dist(pieceAt(p, tt), q);
    if (d < best) {
      best = d;
      t = tt;
    }
  }
  return t;
}

/**
 * q에 가장 가까운 점. clamp가 거짓이면 연장한 곡선(선 → 무한선, 호 → 원, 타원호 → 타원)에서 찾는다
 * (호·타원호는 정의역 [0, 1]에 가까운 쪽 매개변수: 음수 또는 1보다 큼).
 */
export function pieceNearest(p: Piece, q: Vec2, clamp = true): Nearest {
  switch (p.k) {
    case 'line': {
      const dx = p.b.x - p.a.x;
      const dy = p.b.y - p.a.y;
      const l2 = dx * dx + dy * dy;
      let t = l2 > 0 ? ((q.x - p.a.x) * dx + (q.y - p.a.y) * dy) / l2 : 0;
      if (clamp) {
        if (!p.inf0 && t < 0) t = 0;
        if (!p.inf1 && t > 1) t = 1;
      }
      const pt = pieceAt(p, t);
      return { t, p: pt, d: dist(pt, q) };
    }
    case 'arc': {
      const phi = Math.atan2(q.y - p.c.y, q.x - p.c.x);
      const sw = Math.abs(p.sw);
      if (!(sw > 0)) return { t: 0, p: pieceAt(p, 0), d: dist(pieceAt(p, 0), q) };
      const dd = p.sw > 0 ? ccwFrom(p.a0, phi) : ccwFrom(phi, p.a0);
      let t: number;
      if (dd <= sw + 1e-15) t = dd / sw;
      else if (clamp) {
        const p0 = pieceAt(p, 0);
        const p1 = pieceAt(p, 1);
        t = dist(p0, q) <= dist(p1, q) ? 0 : 1;
      } else t = dd - sw < TAU - dd ? dd / sw : -(TAU - dd) / sw;
      const pt = pieceAt(p, t);
      return { t, p: pt, d: dist(pt, q) };
    }
    case 'ell': {
      // 타원 전체 또는 정의역에서 표본 → 황금 분할
      const full = !clamp;
      const span = full ? TAU / Math.abs(p.dt || 1) : 1;
      const N = 128;
      const lo = full ? -span / 2 + 0.5 : 0;
      const h = span / N;
      // 완전한 타원은 이음매를 넘어 찾는다(주기)
      const periodic = full || Math.abs(p.dt) >= TAU - 1e-9;
      const s: { t: number; x: number; y: number }[] = [];
      for (let i = 0; i <= N; i++) {
        const at = lo + h * i;
        const c = pieceAt(p, at);
        s.push({ t: at, x: c.x, y: c.y });
      }
      // 현이 벗어난 거리: 반지름 × (사이각)² / 8
      const tol = (Math.max(Math.hypot(p.u.x, p.u.y), Math.hypot(p.v.x, p.v.y)) * (h * p.dt) ** 2) / 8;
      let t = refineNearest(p, s, q, tol, periodic ? h : 0);
      if (periodic && !full) t = ((t % 1) + 1) % 1;
      const pt = pieceAt(p, t);
      return { t, p: pt, d: dist(pt, q) };
    }
    case 'nurbs': {
      const tol = pieceSize(p) * 1e-3;
      const t = refineNearest(p, flattenPiece(p, tol), q, tol);
      const pt = pieceAt(p, t);
      return { t, p: pt, d: dist(pt, q) };
    }
  }
}

// ---------------------------------------------------------------------------
// 경로
// ---------------------------------------------------------------------------

export function pathStart(path: Path): Vec2 {
  return pieceAt(path.pieces[0]!, 0);
}

export function pathEnd(path: Path): Vec2 {
  return pieceAt(path.pieces[path.pieces.length - 1]!, 1);
}

export function pathAt(path: Path, s: number): Vec2 {
  const n = path.pieces.length;
  let i = Math.floor(s);
  if (i >= n) i = n - 1;
  if (i < 0) i = 0;
  return pieceAt(path.pieces[i]!, s - i);
}

export function pathTangent(path: Path, s: number): Vec2 {
  const n = path.pieces.length;
  let i = Math.floor(s);
  if (i >= n) i = n - 1;
  if (i < 0) i = 0;
  return pieceTangent(path.pieces[i]!, s - i);
}

export interface PathNearest extends Nearest {
  s: number;
  i: number;
}

export function pathNearest(path: Path, q: Vec2): PathNearest {
  let best: PathNearest = { s: 0, i: 0, t: 0, p: pathStart(path), d: Infinity };
  path.pieces.forEach((pc, i) => {
    const r = pieceNearest(pc, q, true);
    if (r.d < best.d - 1e-12) best = { ...r, s: i + r.t, i };
  });
  return best;
}

export function pathLength(path: Path, s0 = 0, s1 = path.pieces.length): number {
  let L = 0;
  const n = path.pieces.length;
  for (let i = Math.max(0, Math.floor(s0)); i < Math.min(n, Math.ceil(s1)); i++) {
    const a = Math.max(0, s0 - i);
    const b = Math.min(1, s1 - i);
    if (b > a) L += pieceLength(path.pieces[i]!, a, b);
  }
  return L;
}

/** 경로의 실제 길이(Z까지 — pieceLength3) */
export function pathLength3(path: Path): number {
  return path.pieces.reduce((L, p) => L + pieceLength3(p), 0);
}

/** 경로 위 s 자리의 Z */
export function pathZAt(path: Path, s: number): number {
  const i = Math.max(0, Math.min(path.pieces.length - 1, Math.floor(s)));
  return pieceZ(path.pieces[i]!, s - i) ?? path.z;
}

/** 넓이 적분의 기본 원점 */
const ORIGIN2: Vec2 = { x: 0, y: 0 };

/** 조각의 ∫((x − o.x) dy − (y − o.y) dx)(o 기본 원점). 선·호·타원은 닫힌 식, 넙스는 64칸보다 적지 않은 가우스 적분 */
export function pieceAreaTerm(p: Piece, o: Vec2 = ORIGIN2): number {
  switch (p.k) {
    case 'line':
      return (p.a.x - o.x) * (p.b.y - o.y) - (p.b.x - o.x) * (p.a.y - o.y);
    case 'arc': {
      const a1 = p.a0 + p.sw;
      return p.r * p.r * p.sw + (p.c.x - o.x) * p.r * (Math.sin(a1) - Math.sin(p.a0)) - (p.c.y - o.y) * p.r * (Math.cos(a1) - Math.cos(p.a0));
    }
    case 'ell': {
      const q0 = pieceAt(p, 0);
      const q1 = pieceAt(p, 1);
      return (p.c.x - o.x) * (q1.y - q0.y) - (p.c.y - o.y) * (q1.x - q0.x) + (p.u.x * p.v.y - p.u.y * p.v.x) * p.dt;
    }
    case 'nurbs': {
      // 매듭에서 곡선의 식이 바뀌므로 매듭 구간마다 나눈다(774차 — 전에는 매듭과 상관없이 64칸이라 점이 많은 스플라인의 넓이가 틀렸다)
      const cuts = [...new Set([0, ...p.n.knots.map((k) => (k - p.u0) / (p.u1 - p.u0)).filter((t) => t > 0 && t < 1), 1])].sort((a, b) => a - b);
      const N = Math.ceil(64 / (cuts.length - 1));
      const v = (t: number): number => {
        const q = pieceAt(p, t);
        const d = pieceD1(p, t);
        return (q.x - o.x) * d.y - (q.y - o.y) * d.x;
      };
      let s = 0;
      for (let i = 0; i + 1 < cuts.length; i++) s += gauss(v, cuts[i]!, cuts[i + 1]!, N);
      return s;
    }
  }
}

/** 경로가 둘러싼 부호 면적(반시계 +). 열린 경로는 끝에서 시작으로 잇는 현으로 닫는다(AutoCAD AREA와 같다) */
export function pathSignedArea(path: Path): number {
  if (!path.pieces.length) return 0;
  // 경로 시작점을 원점으로 옮겨 적분한다(736차 — 넓이는 옮겨도 같다. 절대 좌표를 곱하면 측량 좌표에서 끝자리 오차가 넓이의 넷째 자리까지 왔다).
  // 열린 경로를 닫는 현(끝점 → 시작점)의 항은 시작점이 원점이라 0이다
  const o = pathStart(path);
  let s = 0;
  for (const p of path.pieces) s += pieceAreaTerm(p, o);
  return s / 2;
}

/** 경로 시작에서 길이 L인 곳의 s(len — pieceTAtLength와 같다) */
export function pathSAtLength(path: Path, L: number, len: typeof pieceLength = pieceLength): number {
  let acc = 0;
  const n = path.pieces.length;
  for (let i = 0; i < n; i++) {
    const l = len(path.pieces[i]!);
    if (acc + l >= L || i === n - 1) return i + Math.min(1, pieceTAtLength(path.pieces[i]!, L - acc, len));
    acc += l;
  }
  return n;
}

/** [s0, s1] 부분 조각들(s0 < s1). 닫힌 경로에서 s0 > s1이면 끝을 넘어 돈다 */
export function pathSub(path: Path, s0: number, s1: number): Piece[] {
  const n = path.pieces.length;
  if (s0 > s1) {
    if (!path.closed) return pathSub(path, s1, s0);
    return [...pathSub(path, s0, n), ...pathSub(path, 0, s1)];
  }
  const out: Piece[] = [];
  const tiny = 1e-12;
  for (let i = Math.max(0, Math.floor(s0)); i < Math.min(n, Math.ceil(s1)); i++) {
    const a = Math.max(0, s0 - i);
    const b = Math.min(1, s1 - i);
    if (b - a <= tiny) continue;
    const pc = path.pieces[i]!;
    out.push(a <= 0 && b >= 1 ? pc : subPiece(pc, a, b));
  }
  return out.filter((pc) => pieceLength3(pc) > 1e-12 * Math.max(1, pieceSize(pc)));
}

export function pathBox(path: Path): Box {
  const b = emptyBox();
  for (const p of path.pieces) pieceBox(p, b);
  return b;
}

export function pathSize(path: Path): number {
  const b = pathBox(path);
  return Math.max(Math.hypot(b.maxX - b.minX, b.maxY - b.minY), 1e-9);
}

/** 경로를 꺾은선으로 */
export function flattenPath(path: Path, tol: number): FlatPt[] {
  const out: FlatPt[] = [];
  path.pieces.forEach((p, i) => {
    const f = flattenPiece(p, tol);
    for (let k = out.length ? 1 : 0; k < f.length; k++) out.push({ t: i + f[k]!.t, x: f[k]!.x, y: f[k]!.y });
  });
  return out;
}
