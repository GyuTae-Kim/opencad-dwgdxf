/**
 * PDF 가져오기의 셈(761차, UI·문서 없음): 이어진 경로를 선·호·곡선 조각으로 읽기(원·호로 그린 베지어와 잘게 나눈 선분을 호로 되살림),
 * 자르기 경로로 조각과 채움을 자르기, 감김 규칙의 채움을 해치의 홀짝 규칙으로 바꾸기.
 * 좌표와 허용값은 모두 PDF 단위(1/72인치, 종이 크기)다.
 */
import { clipLoopsToRect, triangulateLoops } from '../render/hatch';
import type { PdfSubpath } from './pdfimport';

const TAU = Math.PI * 2;
/** 종이에서 이보다 작은 어긋남은 같은 자리로 본다(0.007 mm — PDF가 소수 둘째 자리까지 적은 좌표의 반올림과 그 몇 배) */
export const PAPER_TOL = 0.02;
/** 이어진 끝점으로 보는 거리 */
const JOIN_TOL = 1e-3;
/** 잘게 나눈 호로 보는 한 조각의 꺾임(라디안 — 원 하나를 열둘 이상으로 나눈 것)과 현의 높이(0.035 mm) 상한 */
const CHORD_TURN = (30.5 * Math.PI) / 180;
const CHORD_SAG = 0.1;
/** 잘게 나눈 호로 보는 조각 수의 하한 */
const CHORD_MIN = 5;

/** 조각: 직선 · 원호(중심·반지름·시작각·부호 있는 중심각) · 3차 베지어. 시작점은 앞 조각의 끝 */
export type Prim =
  | { k: 'L'; x: number; y: number }
  | { k: 'A'; x: number; y: number; cx: number; cy: number; r: number; a0: number; sweep: number }
  | { k: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number };

export interface Chain {
  x0: number;
  y0: number;
  prims: Prim[];
  closed: boolean;
}

// ---------------------------------------------------------------------------
// 원 맞춤
// ---------------------------------------------------------------------------

/** 점을 더해 가며 최소제곱 원(대수 맞춤)을 구한다. 첫 점을 원점으로 둬 큰 좌표에서도 자릿수를 잃지 않는다 */
class CircleFit {
  private n = 0;
  private ox = 0;
  private oy = 0;
  private readonly s = new Float64Array(8);

  add(x: number, y: number): void {
    if (!this.n) {
      this.ox = x;
      this.oy = y;
    }
    const u = x - this.ox;
    const v = y - this.oy;
    const z = u * u + v * v;
    const s = this.s;
    this.n++;
    s[0]! += u;
    s[1]! += v;
    s[2]! += u * u;
    s[3]! += u * v;
    s[4]! += v * v;
    s[5]! += u * z;
    s[6]! += v * z;
    s[7]! += z;
  }

  solve(): { cx: number; cy: number; r: number } | null {
    const n = this.n;
    if (n < 3) return null;
    const [su, sv, suu, suv, svv, suz, svz, sz] = this.s as unknown as [number, number, number, number, number, number, number, number];
    const a = suu - (su * su) / n;
    const b = suv - (su * sv) / n;
    const c = svv - (sv * sv) / n;
    const p = (suz - (su * sz) / n) / 2;
    const q = (svz - (sv * sz) / n) / 2;
    const det = a * c - b * b;
    if (!(Math.abs(det) > 1e-12 * (a + c) * (a + c))) return null;
    const cx = (p * c - q * b) / det;
    const cy = (a * q - b * p) / det;
    const r = Math.sqrt(Math.max(0, (sz - 2 * cx * su - 2 * cy * sv) / n + cx * cx + cy * cy));
    return Number.isFinite(r) && r > 0 ? { cx: cx + this.ox, cy: cy + this.oy, r } : null;
  }
}

/** 시작점에서 끝점까지 dir 방향으로 도는 각(0 초과 2π 이하, 부호 = dir). 두 점이 같으면 한 바퀴 */
function turnTo(cx: number, cy: number, x0: number, y0: number, x1: number, y1: number, dir: number): number {
  const a = Math.atan2(y0 - cy, x0 - cx);
  let s = (Math.atan2(y1 - cy, x1 - cx) - a) * dir;
  s %= TAU;
  if (s <= 1e-9) s += TAU;
  return s * dir;
}

export function cubicAt(x0: number, y0: number, s: { x1: number; y1: number; x2: number; y2: number; x: number; y: number }, t: number): [number, number] {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return [a * x0 + b * s.x1 + c * s.x2 + d * s.x, a * y0 + b * s.y1 + c * s.y2 + d * s.y];
}

type Cubic = Extract<Prim, { k: 'C' }>;

/** 곧은 베지어인지(조절점이 현 위에 차례로 놓임) */
function straightCubic(x0: number, y0: number, s: Cubic): boolean {
  const dx = s.x - x0;
  const dy = s.y - y0;
  const L = Math.hypot(dx, dy);
  if (!(L > 0)) return false;
  let last = -1e-6;
  for (const [x, y] of [
    [s.x1, s.y1],
    [s.x2, s.y2],
  ] as const) {
    if (Math.abs((x - x0) * dy - (y - y0) * dx) > 1e-3 * L) return false;
    const t = ((x - x0) * dx + (y - y0) * dy) / (L * L);
    if (t < last || t > 1 + 1e-6) return false;
    last = t;
  }
  return true;
}

/**
 * 원호로 그린 베지어인지. 중심각이 θ인 호를 베지어 하나로 그리면 두 끝과 가운데는 원 위에 있고 그 사이는 반지름의
 * 2.73e-4 × (θ/90°)^6까지 벗어난다. 그만큼과 종이 허용값만 봐주므로 타원이나 다른 곡선은 호가 되지 않는다
 */
function arcOfCubic(x0: number, y0: number, s: Cubic): { cx: number; cy: number; r: number; dir: 1 | -1; mx: number; my: number } | null {
  const [mx, my] = cubicAt(x0, y0, s, 0.5);
  const ax = mx - x0;
  const ay = my - y0;
  const bx = s.x - x0;
  const by = s.y - y0;
  const d = 2 * (ax * by - ay * bx);
  const chord = Math.hypot(bx, by);
  if (!(chord > 0) || Math.abs(d) < 1e-9 * chord * chord) return null;
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const cx = x0 + (by * a2 - ay * b2) / d;
  const cy = y0 + (ax * b2 - bx * a2) / d;
  const r = Math.hypot(x0 - cx, y0 - cy);
  const dir = d > 0 ? 1 : -1;
  const sweep = Math.abs(turnTo(cx, cy, x0, y0, s.x, s.y, dir));
  // 베지어 하나로 그린 호는 반 바퀴까지만(그보다 크면 원에서 눈에 띄게 벗어난다)
  if (sweep > Math.PI * 1.01) return null;
  const tol = PAPER_TOL + 2.8e-4 * r * (sweep / (Math.PI / 2)) ** 6;
  for (const t of [0.125, 0.25, 0.375, 0.625, 0.75, 0.875]) {
    const [x, y] = cubicAt(x0, y0, s, t);
    if (Math.abs(Math.hypot(x - cx, y - cy) - r) > tol) return null;
  }
  return { cx, cy, r, dir, mx, my };
}

// ---------------------------------------------------------------------------
// 경로 → 조각
// ---------------------------------------------------------------------------

/** 이어지는(앞 끝 = 다음 시작) 부분 경로를 그려진 차례로 하나로 잇는다. 닫힌 것은 잇지 않는다 */
export function linkSubpaths(subs: readonly PdfSubpath[]): PdfSubpath[] {
  const out: PdfSubpath[] = [];
  let own = false;
  let ex = 0;
  let ey = 0;
  for (const s of subs) {
    const last = s.segs[s.segs.length - 1];
    const cur = out[out.length - 1];
    if (cur && !cur.closed && !s.closed && Math.abs(s.x0 - ex) <= JOIN_TOL && Math.abs(s.y0 - ey) <= JOIN_TOL && last) {
      if (!own) out[out.length - 1] = { ...cur, segs: cur.segs.slice() };
      own = true;
      for (const g of s.segs) out[out.length - 1]!.segs.push(g);
    } else {
      own = false;
      out.push(s);
    }
    ex = last ? last.x : s.x0;
    ey = last ? last.y : s.y0;
  }
  return out;
}

/** 직선 꼭짓점들(pts, 짝수 자리 x)에서 잘게 나눈 호를 찾아 조각으로 넣는다. pts[0]은 앞 조각의 끝 */
function pushLines(out: Prim[], pts: readonly number[]): void {
  const n = pts.length >> 1;
  const X = (i: number) => pts[i * 2]!;
  const Y = (i: number) => pts[i * 2 + 1]!;
  let i = 0;
  const line = (j: number) => out.push({ k: 'L', x: X(j), y: Y(j) });
  while (i < n - 1) {
    const run = chordRun(pts, i, n);
    if (!run) {
      line(++i);
      continue;
    }
    out.push({ k: 'A', x: X(run.end), y: Y(run.end), cx: run.cx, cy: run.cy, r: run.r, a0: Math.atan2(Y(i) - run.cy, X(i) - run.cx), sweep: run.sweep });
    i = run.end;
  }
}

/** i번째 꼭짓점에서 시작하는 잘게 나눈 호(가장 긴 것). 꼭짓점마다 드는 일이 고르게 정해져 있어 전체는 꼭짓점 수에 비례한다 */
function chordRun(pts: readonly number[], i: number, n: number): { end: number; cx: number; cy: number; r: number; sweep: number } | null {
  if (n - 1 - i < CHORD_MIN) return null;
  const X = (k: number) => pts[k * 2]!;
  const Y = (k: number) => pts[k * 2 + 1]!;
  // 도는 방향: 짧은 조각의 꺾임 하나는 좌표 반올림에 묻히므로, 가운데 점이 현에서 반올림보다 크게 떨어지는 데까지 본다
  let dir = 0;
  for (let k = i + 2; !dir && k < n && k <= i + 64; k++) {
    const m = (i + k) >> 1;
    const ux = X(k) - X(i);
    const uy = Y(k) - Y(i);
    const h = (X(m) - X(i)) * uy - (Y(m) - Y(i)) * ux;
    if (Math.abs(h) > 1.5 * PAPER_TOL * Math.hypot(ux, uy)) dir = Math.sign(h);
  }
  if (!dir) return null;
  const fit = new CircleFit();
  fit.add(X(i), Y(i));
  fit.add(X(i + 1), Y(i + 1));
  let end = i + 1;
  let total = 0;
  let len0 = Math.hypot(X(i + 1) - X(i), Y(i + 1) - Y(i));
  for (let k = i + 2; k < n; k++) {
    const ux = X(k - 1) - X(k - 2);
    const uy = Y(k - 1) - Y(k - 2);
    const vx = X(k) - X(k - 1);
    const vy = Y(k) - Y(k - 1);
    const len = Math.hypot(vx, vy);
    const turn = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * dir;
    // 좌표의 반올림으로 짧은 조각의 꺾임이 조금 거꾸로일 수 있다
    if (!(len > 0) || turn > CHORD_TURN || turn < -(2 * JOIN_TOL + PAPER_TOL) / Math.min(len, len0)) break;
    // 현의 높이 = 길이 × tan(꺾임/4)/2. 긴 직선은 앞뒤 꺾임이 작아도 여기서 걸린다
    const mean = (total + Math.max(0, turn)) / (k - i - 1);
    if (Math.max(len, len0) * Math.tan(mean / 4) * 0.5 > CHORD_SAG || len > len0 * 4 || len0 > len * 4) break;
    if (k - i >= 4) {
      const c = fit.solve();
      if (!c || Math.abs(Math.hypot(X(k) - c.cx, Y(k) - c.cy) - c.r) > PAPER_TOL * (1 + 8 / (k - i))) break;
    }
    if (total + turn > TAU + CHORD_TURN / 2) break;
    total += turn;
    fit.add(X(k), Y(k));
    end = k;
    len0 = len;
    if (Math.abs(X(k) - X(i)) <= JOIN_TOL && Math.abs(Y(k) - Y(i)) <= JOIN_TOL) break;
  }
  // 고른 꼭짓점이 모두 한 원 위에 있는 가장 긴 앞부분(어긋나면 반씩 줄인다)
  for (; end - i >= CHORD_MIN; end = i + ((end - i) >> 1)) {
    const f = new CircleFit();
    for (let k = i; k <= end; k++) f.add(X(k), Y(k));
    const c = f.solve();
    if (!c) return null;
    let ok = true;
    for (let k = i; ok && k <= end; k++) ok = Math.abs(Math.hypot(X(k) - c.cx, Y(k) - c.cy) - c.r) <= PAPER_TOL;
    // 조각마다 현이 원에서 떨어진 높이와 도는 각
    let sweep = 0;
    for (let k = i; ok && k < end; k++) {
      const half = Math.hypot(X(k + 1) - X(k), Y(k + 1) - Y(k)) / 2;
      if (half >= c.r || c.r - Math.sqrt(c.r * c.r - half * half) > CHORD_SAG) ok = false;
      else {
        const a = 2 * Math.asin(half / c.r);
        if (a > CHORD_TURN) ok = false;
        sweep += a;
      }
    }
    if (!ok) continue;
    const full = Math.abs(X(end) - X(i)) <= JOIN_TOL && Math.abs(Y(end) - Y(i)) <= JOIN_TOL;
    if (sweep > TAU * 1.001) continue;
    // 거의 곧은 것(호의 높이가 허용값 안)은 호로 만들지 않는다
    if (c.r * (1 - Math.cos(Math.min(sweep, Math.PI) / 2)) < 2 * PAPER_TOL) return null;
    return { end, ...c, sweep: full ? TAU * dir : turnTo(c.cx, c.cy, X(i), Y(i), X(end), Y(end), dir) };
  }
  return null;
}

/** 이어진 베지어들에서 같은 원의 호를 하나로 모아 넣는다 */
function pushCubics(out: Prim[], x0: number, y0: number, cs: readonly Cubic[]): void {
  let px = x0;
  let py = y0;
  for (let i = 0; i < cs.length; ) {
    const s = cs[i]!;
    if (straightCubic(px, py, s)) {
      out.push({ k: 'L', x: s.x, y: s.y });
      px = s.x;
      py = s.y;
      i++;
      continue;
    }
    const a = arcOfCubic(px, py, s);
    if (!a) {
      out.push(s);
      px = s.x;
      py = s.y;
      i++;
      continue;
    }
    // 끝점과 가운데는 원 위에 있다: 같은 원에 드는 다음 베지어를 이어 붙인다
    const ends: number[] = [px, py, s.x, s.y];
    const mids: number[] = [a.mx, a.my];
    const fit = new CircleFit();
    for (const [x, y] of [
      [px, py],
      [a.mx, a.my],
      [s.x, s.y],
    ] as const)
      fit.add(x, y);
    let c = { cx: a.cx, cy: a.cy, r: a.r };
    let total = Math.abs(turnTo(c.cx, c.cy, px, py, s.x, s.y, a.dir));
    let qx = s.x;
    let qy = s.y;
    let j = i + 1;
    while (j < cs.length && total < TAU - 1e-3) {
      const g = cs[j]!;
      const b = arcOfCubic(qx, qy, g);
      if (!b || b.dir !== a.dir) break;
      const off = (x: number, y: number) => Math.abs(Math.hypot(x - c.cx, y - c.cy) - c.r);
      const add = Math.abs(turnTo(c.cx, c.cy, qx, qy, g.x, g.y, a.dir));
      // 앞의 원에서 새 점까지는 맞춤 오차가 커진다(짧은 호일수록) — 다시 맞춘 원에서 허용값을 본다
      const loose = PAPER_TOL * (2 + 4 * (add / Math.max(total, 1e-6)) ** 2);
      if (off(b.mx, b.my) > loose || off(g.x, g.y) > loose || total + add > TAU * 1.001) break;
      fit.add(b.mx, b.my);
      fit.add(g.x, g.y);
      const next = fit.solve();
      if (!next || [b.mx, g.x].some((x, k) => Math.abs(Math.hypot(x - next.cx, (k ? g.y : b.my) - next.cy) - next.r) > PAPER_TOL)) break;
      c = next;
      ends.push(g.x, g.y);
      mids.push(b.mx, b.my);
      total += add;
      qx = g.x;
      qy = g.y;
      j++;
    }
    // 반 바퀴 이상이면 끝점만으로 맞춘다(가운데 점은 kappa를 0.5519로 쓴 PDF에서 반지름의 2e-4만큼 안쪽이다)
    if (total >= Math.PI && ends.length >= 8) {
      const f = new CircleFit();
      for (let k = 0; k < ends.length; k += 2) f.add(ends[k]!, ends[k + 1]!);
      c = f.solve() ?? c;
    }
    const full = Math.abs(qx - px) <= JOIN_TOL && Math.abs(qy - py) <= JOIN_TOL && total > Math.PI;
    out.push({ k: 'A', x: qx, y: qy, ...c, a0: Math.atan2(py - c.cy, px - c.cx), sweep: full ? TAU * a.dir : turnTo(c.cx, c.cy, px, py, qx, qy, a.dir) });
    px = qx;
    py = qy;
    i = j;
  }
}

/** 부분 경로 하나 → 조각 사슬 */
export function chainOf(s: PdfSubpath): Chain {
  const prims: Prim[] = [];
  let lines: number[] = [s.x0, s.y0];
  let cubics: Cubic[] = [];
  let cx0 = s.x0;
  let cy0 = s.y0;
  let x = s.x0;
  let y = s.y0;
  const flush = () => {
    if (lines.length > 2) pushLines(prims, lines);
    if (cubics.length) pushCubics(prims, cx0, cy0, cubics);
    cubics = [];
    lines = [x, y];
    cx0 = x;
    cy0 = y;
  };
  for (const g of s.segs) {
    if (g.k === 'L') {
      if (cubics.length) flush();
      if (g.x !== x || g.y !== y) lines.push(g.x, g.y);
    } else {
      if (lines.length > 2) flush();
      cubics.push(g);
    }
    x = g.x;
    y = g.y;
  }
  const back = Math.abs(x - s.x0) <= JOIN_TOL && Math.abs(y - s.y0) <= JOIN_TOL;
  if (s.closed && !back) {
    if (cubics.length) flush();
    lines.push(s.x0, s.y0);
    x = s.x0;
    y = s.y0;
  }
  flush();
  return { x0: s.x0, y0: s.y0, prims, closed: s.closed || (back && s.segs.length > 1) };
}

// ---------------------------------------------------------------------------
// 자르기
// ---------------------------------------------------------------------------

/** 자르기 영역 하나(고리들과 채움 규칙). 변을 y 띠로 나눠 두어 점 판정과 교차가 띠에 걸친 변만 본다 */
export class Region {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  /** 축에 나란한 네모 하나 */
  readonly rect: boolean;
  private readonly bands: number[][];
  private readonly step: number;
  private readonly edges: Float64Array;
  /** 띠에 든 변의 수(여러 띠에 걸친 변은 여러 번) */
  private readonly held: number;
  /** 자르기에 쓰는 삼각형들(clipLoops가 한 번만 셈한다) */
  tris: number[] | null = null;

  constructor(
    readonly loops: readonly (readonly number[])[],
    readonly evenOdd: boolean,
  ) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    let n = 0;
    for (const l of loops) {
      n += l.length >> 1;
      for (let i = 0; i + 1 < l.length; i += 2) {
        x0 = Math.min(x0, l[i]!);
        x1 = Math.max(x1, l[i]!);
        y0 = Math.min(y0, l[i + 1]!);
        y1 = Math.max(y1, l[i + 1]!);
      }
    }
    this.minX = x0;
    this.minY = y0;
    this.maxX = x1;
    this.maxY = y1;
    const e = new Float64Array(n * 4);
    let k = 0;
    for (const l of loops)
      for (let i = 0, m = l.length >> 1; i < m; i++) {
        const j = (i + 1) % m;
        e[k++] = l[i * 2]!;
        e[k++] = l[i * 2 + 1]!;
        e[k++] = l[j * 2]!;
        e[k++] = l[j * 2 + 1]!;
      }
    this.edges = e;
    this.rect = loops.length === 1 && n === 4 && [0, 4, 8, 12].every((i) => e[i] === e[i + 2] || e[i + 1] === e[i + 3]) && (x1 - x0) * (y1 - y0) > 0 && Math.abs(Math.abs(area(loops[0]!)) - (x1 - x0) * (y1 - y0)) < 1e-9 * (x1 - x0) * (y1 - y0);
    const B = Math.max(1, Math.ceil(Math.sqrt(n)));
    this.step = (y1 - y0) / B || 1;
    this.bands = Array.from({ length: B }, () => []);
    let held = 0;
    for (let i = 0; i < n; i++) {
      const a = this.band(Math.min(e[i * 4 + 1]!, e[i * 4 + 3]!) - PAPER_TOL);
      const b = this.band(Math.max(e[i * 4 + 1]!, e[i * 4 + 3]!) + PAPER_TOL);
      for (let j = a; j <= b; j++) this.bands[j]!.push(i);
      held += b - a + 1;
    }
    this.held = held;
  }

  private band(y: number): number {
    return Math.min(this.bands.length - 1, Math.max(0, Math.floor((y - this.minY) / this.step)));
  }

  /** 안(경계 위 포함) */
  inside(x: number, y: number, eps = PAPER_TOL / 2): boolean {
    if (x < this.minX - eps || x > this.maxX + eps || y < this.minY - eps || y > this.maxY + eps) return false;
    if (this.rect) return true;
    const e = this.edges;
    let w = 0;
    for (const i of this.bands[this.band(y)]!) {
      const ax = e[i * 4]!;
      const ay = e[i * 4 + 1]!;
      const bx = e[i * 4 + 2]!;
      const by = e[i * 4 + 3]!;
      if (eps > 0) {
        const dx = bx - ax;
        const dy = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(ax + dx * t - x, ay + dy * t - y) <= eps) return true;
      }
      if (ay <= y === by <= y) continue;
      if (ax + ((bx - ax) * (y - ay)) / (by - ay) > x) w += by > ay ? 1 : -1;
    }
    return this.evenOdd ? (w & 1) !== 0 : w !== 0;
  }

  /** 상자가 걸치는 변마다 한 번씩 부른다 */
  near(x0: number, y0: number, x1: number, y1: number, fn: (ax: number, ay: number, bx: number, by: number) => void): void {
    if (x1 < this.minX || x0 > this.maxX || y1 < this.minY || y0 > this.maxY) return;
    const e = this.edges;
    const lo = this.band(y0);
    const hi = this.band(y1);
    const see = (i: number, b: number) => {
      const ax = e[i * 4]!;
      const ay = e[i * 4 + 1]!;
      const bx = e[i * 4 + 2]!;
      const by = e[i * 4 + 3]!;
      if (b > lo && this.band(Math.min(ay, by) - PAPER_TOL) < b) return;
      if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) return;
      fn(ax, ay, bx, by);
    };
    const n = e.length / 4;
    // 띠마다 같은 긴 변을 거듭 보느니 변을 한 번씩 본다
    if ((hi - lo + 1) * this.held > n * this.bands.length) for (let i = 0; i < n; i++) see(i, lo);
    else for (let b = lo; b <= hi; b++) for (const i of this.bands[b]!) see(i, b);
  }
}

/** 조각의 점(t 0~1) */
export function primAt(x0: number, y0: number, p: Prim, t: number): [number, number] {
  if (p.k === 'L') return [x0 + (p.x - x0) * t, y0 + (p.y - y0) * t];
  if (p.k === 'C') return cubicAt(x0, y0, p, t);
  const a = p.a0 + p.sweep * t;
  return [p.cx + p.r * Math.cos(a), p.cy + p.r * Math.sin(a)];
}

function primBox(x0: number, y0: number, p: Prim): [number, number, number, number] {
  if (p.k === 'L') return [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x0, p.x), Math.max(y0, p.y)];
  if (p.k === 'C') return [Math.min(x0, p.x1, p.x2, p.x), Math.min(y0, p.y1, p.y2, p.y), Math.max(x0, p.x1, p.x2, p.x), Math.max(y0, p.y1, p.y2, p.y)];
  // 호: 끝점과 그 안에 드는 사분점
  const b: [number, number, number, number] = [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x0, p.x), Math.max(y0, p.y)];
  for (let q = 0; q < 4; q++) {
    let d = ((q * Math.PI) / 2 - p.a0) * Math.sign(p.sweep);
    d = ((d % TAU) + TAU) % TAU;
    if (d > Math.abs(p.sweep)) continue;
    const x = p.cx + p.r * [1, 0, -1, 0][q]!;
    const y = p.cy + p.r * [0, 1, 0, -1][q]!;
    b[0] = Math.min(b[0], x);
    b[1] = Math.min(b[1], y);
    b[2] = Math.max(b[2], x);
    b[3] = Math.max(b[3], y);
  }
  return b;
}

/** 3차식 a t³ + b t² + c t + d의 0~1 안의 근(극값 사이마다 이분) */
function cubicRoots(a: number, b: number, c: number, d: number): number[] {
  const f = (t: number) => ((a * t + b) * t + c) * t + d;
  const cut = [0, 1];
  const A = 3 * a;
  const B = 2 * b;
  if (Math.abs(A) > 1e-12) {
    const D = B * B - 4 * A * c;
    if (D > 0) for (const s of [-1, 1]) cut.push((-B + s * Math.sqrt(D)) / (2 * A));
  } else if (Math.abs(B) > 1e-12) cut.push(-c / B);
  const ts = cut.filter((t) => t >= 0 && t <= 1).sort((p, q) => p - q);
  const out: number[] = [];
  for (let i = 0; i + 1 < ts.length; i++) {
    let lo = ts[i]!;
    let hi = ts[i + 1]!;
    const f0 = f(lo);
    if (f0 === 0) out.push(lo);
    if (f0 * f(hi) >= 0) continue;
    for (let k = 0; k < 60 && hi - lo > 1e-15; k++) {
      const m = (lo + hi) / 2;
      if (f0 * f(m) > 0) lo = m;
      else hi = m;
    }
    out.push((lo + hi) / 2);
  }
  if (f(1) === 0) out.push(1);
  return out;
}

/** 조각이 변 (a → b)를 지나는 t들 */
function crossPrim(x0: number, y0: number, p: Prim, ax: number, ay: number, bx: number, by: number, out: number[]): void {
  const dx = bx - ax;
  const dy = by - ay;
  const L2 = dx * dx + dy * dy;
  if (!(L2 > 0)) return;
  // 변의 직선까지의 부호 거리(× 길이)와 변 위의 자리
  const side = (x: number, y: number) => (x - ax) * dy - (y - ay) * dx;
  const on = (t: number) => {
    const [x, y] = primAt(x0, y0, p, t);
    const u = ((x - ax) * dx + (y - ay) * dy) / L2;
    if (u >= -1e-9 && u <= 1 + 1e-9) out.push(t);
  };
  if (p.k === 'L') {
    const a = side(x0, y0);
    const b = side(p.x, p.y);
    if (a * b < 0) on(a / (a - b));
    return;
  }
  if (p.k === 'C') {
    const s0 = side(x0, y0);
    const s1 = side(p.x1, p.y1);
    const s2 = side(p.x2, p.y2);
    const s3 = side(p.x, p.y);
    for (const t of cubicRoots(s3 - 3 * s2 + 3 * s1 - s0, 3 * s2 - 6 * s1 + 3 * s0, 3 * s1 - 3 * s0, s0)) on(t);
    return;
  }
  // 원과 직선
  const L = Math.sqrt(L2);
  const h = side(p.cx, p.cy) / L;
  if (Math.abs(h) >= p.r) return;
  const base = Math.atan2(-dx, dy);
  const w = Math.acos(-h / p.r);
  for (const a of [base + w, base - w]) {
    let d = (a - p.a0) * Math.sign(p.sweep);
    d = ((d % TAU) + TAU) % TAU;
    if (d <= Math.abs(p.sweep)) on(d / Math.abs(p.sweep));
  }
}

/** 조각의 t0~t1 부분(시작점은 부르는 쪽이 안다) */
function cutPrim(x0: number, y0: number, p: Prim, t0: number, t1: number): Prim {
  if (t0 <= 0 && t1 >= 1) return p;
  const [x, y] = t1 >= 1 ? [p.x, p.y] : primAt(x0, y0, p, t1);
  if (p.k === 'L') return { k: 'L', x, y };
  if (p.k === 'A') return { ...p, x, y, a0: p.a0 + p.sweep * t0, sweep: p.sweep * (t1 - t0) };
  // 베지어 부분: 꽃말(blossom)로 조절점을 구한다
  const bl = (a: number, b: number, c: number): [number, number] => {
    const mix = (p0: number, p1: number, p2: number, p3: number) => {
      const l = (u: number, v: number, t: number) => u + (v - u) * t;
      const q0 = l(p0, p1, a);
      const q1 = l(p1, p2, a);
      const q2 = l(p2, p3, a);
      return l(l(q0, q1, b), l(q1, q2, b), c);
    };
    return [mix(x0, p.x1, p.x2, p.x), mix(y0, p.y1, p.y2, p.y)];
  };
  const [x1, y1] = bl(t0, t0, t1);
  const [x2, y2] = bl(t0, t1, t1);
  return { k: 'C', x1, y1, x2, y2, x, y };
}

/** 사슬을 영역 안쪽만 남긴다(여러 토막이 될 수 있다). 모두 안이면 받은 것 그대로 */
export function clipChain(c: Chain, region: Region): Chain[] {
  const out: Chain[] = [];
  let cur: Chain | null = null;
  let x = c.x0;
  let y = c.y0;
  let whole = true;
  for (const p of c.prims) {
    const [bx0, by0, bx1, by1] = primBox(x, y, p);
    const e = PAPER_TOL / 2;
    if (region.rect && bx0 >= region.minX - e && bx1 <= region.maxX + e && by0 >= region.minY - e && by1 <= region.maxY + e) {
      if (!cur) out.push((cur = { x0: x, y0: y, prims: [], closed: false }));
      cur.prims.push(p);
    } else {
      const ts: number[] = [];
      region.near(bx0, by0, bx1, by1, (ax, ay, bx, by) => crossPrim(x, y, p, ax, ay, bx, by, ts));
      ts.sort((a, b) => a - b);
      ts.push(1);
      let t0 = 0;
      let from = -1;
      for (const t of ts) {
        if (t - t0 < 1e-9) continue;
        const mid = primAt(x, y, p, (t0 + t) / 2);
        if (region.inside(mid[0], mid[1])) {
          if (from < 0) from = t0;
        } else {
          if (from >= 0) add(p, from, t0);
          from = -1;
          whole = false;
          cur = null;
        }
        t0 = t;
      }
      if (from >= 0) add(p, from, 1);
    }
    x = p.x;
    y = p.y;
  }
  function add(p: Prim, a: number, b: number): void {
    if (!cur || a > 0) {
      const [sx, sy] = a > 0 ? primAt(x, y, p, a) : [x, y];
      out.push((cur = { x0: sx, y0: sy, prims: [], closed: false }));
    }
    cur.prims.push(cutPrim(x, y, p, a, b));
  }
  if (whole) return [c];
  // 닫힌 사슬의 시작점이 안에 있으면 끝 토막과 첫 토막은 이어진 것이다
  if (c.closed && out.length > 1) {
    const a = out[0]!;
    const z = out[out.length - 1]!;
    const e = z.prims[z.prims.length - 1]!;
    if (a.x0 === c.x0 && a.y0 === c.y0 && Math.abs(e.x - c.x0) <= JOIN_TOL && Math.abs(e.y - c.y0) <= JOIN_TOL) {
      const [f, ...rest] = a.prims;
      // 원을 자른 것이면 두 토막은 한 호다. 원의 그리기 시작점은 도면에 있는 점이 아니다(765차)
      if (e.k === 'A' && f!.k === 'A' && e.cx === f!.cx && e.cy === f!.cy && e.r === f!.r && e.sweep * f!.sweep > 0) z.prims[z.prims.length - 1] = { ...e, x: f!.x, y: f!.y, sweep: e.sweep + f!.sweep };
      else z.prims.push(f!);
      for (const p of rest) z.prims.push(p);
      out.shift();
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 채움
// ---------------------------------------------------------------------------

export function area(l: readonly number[]): number {
  let s = 0;
  const n = l.length >> 1;
  if (!n) return 0;
  const ox = l[0]!;
  const oy = l[1]!;
  for (let i = 1; i + 1 < n; i++) s += (l[i * 2]! - ox) * (l[i * 2 + 3]! - oy) - (l[i * 2 + 2]! - ox) * (l[i * 2 + 1]! - oy);
  return s / 2;
}

/** 사슬 → 꺾은선 고리(곡선은 종이에서 0.005 PDF 단위 안) */
export function flatten(c: Chain, tol = 0.005): number[] {
  const out = [c.x0, c.y0];
  let x = c.x0;
  let y = c.y0;
  for (const p of c.prims) {
    if (p.k !== 'L') {
      let n: number;
      if (p.k === 'A') n = Math.ceil(Math.abs(p.sweep) / Math.min(CHORD_TURN * 0.95, 2 * Math.acos(Math.max(0, 1 - tol / p.r))));
      else {
        // 두 번 미분의 상한으로 정한 조각 수
        const d = Math.max(Math.hypot(x - 2 * p.x1 + p.x2, y - 2 * p.y1 + p.y2), Math.hypot(p.x1 - 2 * p.x2 + p.x, p.y1 - 2 * p.y2 + p.y));
        n = Math.ceil(Math.sqrt((0.75 * d) / tol));
      }
      for (let i = 1; i < n; i++) {
        const q = primAt(x, y, p, i / n);
        out.push(q[0], q[1]);
      }
    }
    out.push(p.x, p.y);
    x = p.x;
    y = p.y;
  }
  const n = out.length;
  if (n >= 4 && Math.abs(out[0]! - out[n - 2]!) <= JOIN_TOL && Math.abs(out[1]! - out[n - 1]!) <= JOIN_TOL) out.length = n - 2;
  return out;
}

/** 점마다 번호를 매긴다(0.001 PDF 단위 격자. 큰 쪽은 열쇠가 넘치지 않게 넓힌다) */
class Points {
  private readonly ids = new Map<number, number>();
  private readonly grid: number;
  readonly xy: number[] = [];
  constructor(loops: readonly (readonly number[])[]) {
    let far = 0;
    for (const l of loops) for (const v of l) far = Math.max(far, Math.abs(v));
    this.grid = Math.min(1e3, 2 ** 25 / (far + 1));
  }
  id(x: number, y: number): number {
    const gx = x * this.grid;
    const gy = y * this.grid;
    const rx = Math.round(gx);
    const ry = Math.round(gy);
    const key = (a: number, b: number) => (a + 2 ** 25) * 2 ** 26 + b + 2 ** 25;
    let i = this.ids.get(key(rx, ry));
    // 칸의 가장자리에 놓인 점은 반올림 한 끗에 옆 칸으로 갈리므로 옆 칸도 본다
    const nx = Math.abs(gx - rx) > 0.4 ? rx + Math.sign(gx - rx) : rx;
    const ny = Math.abs(gy - ry) > 0.4 ? ry + Math.sign(gy - ry) : ry;
    if (i === undefined && nx !== rx) i = this.ids.get(key(nx, ry));
    if (i === undefined && ny !== ry) i = this.ids.get(key(rx, ny));
    if (i === undefined && nx !== rx && ny !== ry) i = this.ids.get(key(nx, ny));
    if (i === undefined) {
      this.ids.set(key(rx, ry), (i = this.xy.length / 2));
      this.xy.push(x, y);
    }
    return i;
  }
}

/** 방향 있는 변들(시작 → 끝들)을 고리로 잇는다. 끝이 이어지지 않는 변이 있으면 lost */
function ringsOf(next: Map<number, number[]>, X: readonly number[]): { loops: number[][]; lost: boolean } {
  const loops: number[][] = [];
  let lost = false;
  for (const start of next.keys()) {
    while (next.get(start)?.length) {
      const path = [start];
      const at = new Map<number, number>([[start, 0]]);
      for (let v = start; ; ) {
        const to = next.get(v);
        if (!to?.length) {
          lost = true;
          break;
        }
        const w = to.pop()!;
        const seen = at.get(w);
        if (seen === undefined) {
          at.set(w, path.length);
          path.push(w);
          v = w;
          continue;
        }
        // 고리 하나를 뗀다(한 점에서 만나는 두 고리는 나뉜다)
        const ring = path.splice(seen);
        for (const q of ring) at.delete(q);
        path.push(w);
        at.set(w, seen);
        v = w;
        const l: number[] = [];
        for (const q of tidy(ring, X)) l.push(X[q * 2]!, X[q * 2 + 1]!);
        if (l.length >= 6) loops.push(l);
        if (seen === 0) break;
      }
    }
  }
  return { loops, lost };
}

/**
 * 맞댄 고리들의 함께 쓰는 변(서로 반대로 지나는 변)을 지워 바깥 고리로 잇는다. 지우는 변마다 양쪽이 상쇄되어 어느 점의 감김 수도
 * 달라지지 않는다. 방향이 고른 고리들에만 쓴다
 */
export function mergeLoops(loops: readonly (readonly number[])[]): number[][] {
  const P = new Points(loops);
  const net = new Map<number, number>();
  const K = 2 ** 26;
  for (const l of loops) {
    const n = l.length >> 1;
    let a = P.id(l[n * 2 - 2]!, l[n * 2 - 1]!);
    for (let i = 0; i < n; i++) {
      const b = P.id(l[i * 2]!, l[i * 2 + 1]!);
      if (a !== b) {
        const back = net.get(b * K + a);
        if (back) {
          if (back === 1) net.delete(b * K + a);
          else net.set(b * K + a, back - 1);
        } else net.set(a * K + b, (net.get(a * K + b) ?? 0) + 1);
      }
      a = b;
    }
  }
  const next = new Map<number, number[]>();
  for (const [key, n] of net) {
    const a = Math.floor(key / K);
    const b = key - a * K;
    let to = next.get(a);
    if (!to) next.set(a, (to = []));
    for (let i = 0; i < n; i++) to.push(b);
  }
  return ringsOf(next, P.xy).loops;
}

/** 곧게 지나는 점을 뺀다 */
function tidy(ring: readonly number[], X: readonly number[]): number[] {
  const n = ring.length;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = ring[(i + n - 1) % n]!;
    const b = ring[i]!;
    const c = ring[(i + 1) % n]!;
    const ux = X[b * 2]! - X[a * 2]!;
    const uy = X[b * 2 + 1]! - X[a * 2 + 1]!;
    const vx = X[c * 2]! - X[b * 2]!;
    const vy = X[c * 2 + 1]! - X[b * 2 + 1]!;
    if (Math.abs(ux * vy - uy * vx) > 1e-9 * (Math.hypot(ux, uy) * Math.hypot(vx, vy)) || ux * vx + uy * vy < 0) out.push(b);
  }
  return out;
}

/**
 * 삼각형으로 나눠 칠한 경로를 덩어리마다 윤곽 고리로 되돌린다. 변을 함께 쓰는 삼각형이 하나도 없으면(삼각형 구멍 같은 것) null.
 * 변을 함께 쓰는 두 삼각형이 서로 반대쪽에 있을 때만 잇는다(겹친 삼각형은 그대로)
 */
export function mergeTriangles(loops: readonly (readonly number[])[]): number[][][] | null {
  if (loops.length < 2 || !loops.every((l) => l.length === 6)) return null;
  const P = new Points(loops);
  const K = 2 ** 26;
  const n = loops.length;
  const up = new Int32Array(n);
  for (let i = 0; i < n; i++) up[i] = i;
  const find = (i: number) => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  const edge = new Map<number, number>();
  let joined = false;
  const third = (t: number, a: number, b: number) => {
    const l = loops[t]!;
    for (let i = 0; i < 3; i++) {
      const q = P.id(l[i * 2]!, l[i * 2 + 1]!);
      if (q !== a && q !== b) return q;
    }
    return -1;
  };
  for (let t = 0; t < n; t++) {
    const l = loops[t]!;
    if (!area(l)) continue;
    const v = [P.id(l[0]!, l[1]!), P.id(l[2]!, l[3]!), P.id(l[4]!, l[5]!)];
    for (let i = 0; i < 3; i++) {
      const a = Math.min(v[i]!, v[(i + 1) % 3]!);
      const b = Math.max(v[i]!, v[(i + 1) % 3]!);
      if (a === b) continue;
      const other = edge.get(a * K + b);
      if (other === undefined) {
        edge.set(a * K + b, t);
        continue;
      }
      const X = P.xy;
      const side = (q: number) => (X[b * 2]! - X[a * 2]!) * (X[q * 2 + 1]! - X[a * 2 + 1]!) - (X[b * 2 + 1]! - X[a * 2 + 1]!) * (X[q * 2]! - X[a * 2]!);
      const p = third(other, a, b);
      if (p < 0 || side(p) * side(v[(i + 2) % 3]!) >= 0) continue;
      const r0 = find(t);
      const r1 = find(other);
      if (r0 !== r1) up[Math.max(r0, r1)] = Math.min(r0, r1);
      joined = true;
    }
  }
  if (!joined) return null;
  const parts = new Map<number, (readonly number[])[]>();
  const alone: (readonly number[])[] = [];
  for (let t = 0; t < n; t++) {
    if (!area(loops[t]!)) continue;
    const r = find(t);
    let g = parts.get(r);
    if (!g) parts.set(r, (g = []));
    g.push(loops[t]!);
  }
  const out: number[][][] = [];
  for (const g of parts.values()) {
    if (g.length === 1) {
      alone.push(g[0]!);
      continue;
    }
    // 방향을 반시계로 고르게 한 뒤 함께 쓰는 변을 지운다
    out.push(fillRings(mergeLoops(g.map((l) => (area(l) > 0 ? l : [l[0]!, l[1]!, l[4]!, l[5]!, l[2]!, l[3]!]))), false));
  }
  if (alone.length) out.push(fillRings(alone, false));
  return out.filter((g) => g.length);
}

/** 겹치는 상자 쌍마다 부른다. 상자들이 덜 퍼진 축으로 쓸어 가므로 한 줄로 늘어선 띠들도 이웃만 본다 */
function overlaps(box: Float64Array, fn: (i: number, j: number) => void): void {
  const n = box.length / 4;
  let sx = 0;
  let sy = 0;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    sx += box[i * 4 + 2]! - box[i * 4]!;
    sy += box[i * 4 + 3]! - box[i * 4 + 1]!;
    x0 = Math.min(x0, box[i * 4]!);
    y0 = Math.min(y0, box[i * 4 + 1]!);
    x1 = Math.max(x1, box[i * 4 + 2]!);
    y1 = Math.max(y1, box[i * 4 + 3]!);
  }
  const k = sx * (y1 - y0) <= sy * (x1 - x0) ? 0 : 1;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => box[a * 4 + k]! - box[b * 4 + k]!);
  let active: number[] = [];
  for (const i of order) {
    let m = 0;
    for (const j of active) {
      if (box[j * 4 + 2 + k]! < box[i * 4 + k]!) continue;
      active[m++] = j;
      if (box[j * 4 + 3 - k]! >= box[i * 4 + 1 - k]! && box[j * 4 + 1 - k]! <= box[i * 4 + 3 - k]!) fn(i, j);
    }
    active.length = m;
    active.push(i);
  }
}

/** 닿았다고 보는 거리(PDF 단위) */
const TOUCH = 1e-4;

/** 고리들의 변을 서로 만나는 자리에서 나눈다. 만나는 곳(이웃한 변의 함께 쓰는 끝은 빼고)이 하나도 없으면 null */
function splitEdges(loops: readonly (readonly number[])[], P: Points): { a: number; b: number; e: number[]; t: number }[] | null {
  let n = 0;
  for (const l of loops) n += l.length >> 1;
  const e = new Float64Array(n * 4);
  const box = new Float64Array(n * 4);
  const ids = new Int32Array(n * 2);
  let k = 0;
  for (const l of loops)
    for (let i = 0, m = l.length >> 1; i < m; i++, k++) {
      const j = (i + 1) % m;
      const [ax, ay, bx, by] = [l[i * 2]!, l[i * 2 + 1]!, l[j * 2]!, l[j * 2 + 1]!];
      e.set([ax, ay, bx, by], k * 4);
      box.set([Math.min(ax, bx) - TOUCH, Math.min(ay, by) - TOUCH, Math.max(ax, bx) + TOUCH, Math.max(ay, by) + TOUCH], k * 4);
      ids[k * 2] = P.id(ax, ay);
      ids[k * 2 + 1] = P.id(bx, by);
    }
  const cuts = new Map<number, [number, number][]>();
  const cut = (i: number, t: number, id: number) => {
    if (id === ids[i * 2] || id === ids[i * 2 + 1]) return;
    const c = cuts.get(i);
    if (c) c.push([t, id]);
    else cuts.set(i, [[t, id]]);
  };
  // 변 i의 직선에서 점까지의 부호 거리와 변 위의 자리
  const at = (i: number, x: number, y: number): [number, number] => {
    const dx = e[i * 4 + 2]! - e[i * 4]!;
    const dy = e[i * 4 + 3]! - e[i * 4 + 1]!;
    const L = Math.hypot(dx, dy) || 1;
    return [((x - e[i * 4]!) * dy - (y - e[i * 4 + 1]!) * dx) / L, ((x - e[i * 4]!) * dx + (y - e[i * 4 + 1]!) * dy) / (L * L)];
  };
  overlaps(box, (i, j) => {
    const [a, ta] = at(i, e[j * 4]!, e[j * 4 + 1]!);
    const [b, tb] = at(i, e[j * 4 + 2]!, e[j * 4 + 3]!);
    const [c, tc] = at(j, e[i * 4]!, e[i * 4 + 1]!);
    const [d, td] = at(j, e[i * 4 + 2]!, e[i * 4 + 3]!);
    let touch = false;
    const end = (h: number, t: number, on: number, id: number) => {
      if (Math.abs(h) > TOUCH || t < 0 || t > 1) return;
      touch = true;
      cut(on, t, id);
    };
    end(a, ta, i, ids[j * 2]!);
    end(b, tb, i, ids[j * 2 + 1]!);
    end(c, tc, j, ids[i * 2]!);
    end(d, td, j, ids[i * 2 + 1]!);
    if (touch || a * b >= 0 || c * d >= 0) return;
    const t = c / (c - d);
    const id = P.id(e[i * 4]! + (e[i * 4 + 2]! - e[i * 4]!) * t, e[i * 4 + 1]! + (e[i * 4 + 3]! - e[i * 4 + 1]!) * t);
    cut(i, t, id);
    cut(j, a / (a - b), id);
  });
  if (!cuts.size) return null;
  const out: { a: number; b: number; e: number[]; t: number }[] = [];
  for (let i = 0; i < n; i++) {
    const c = (cuts.get(i) ?? []).sort((p, q) => p[0] - q[0]);
    c.push([1, ids[i * 2 + 1]!]);
    let a = ids[i * 2]!;
    let t0 = 0;
    for (const [t, b] of c) {
      // 나눈 조각의 가운데는 원래 변 위에서 잰다
      if (a !== b) out.push({ a, b, e: [e[i * 4]!, e[i * 4 + 1]!, e[i * 4 + 2]!, e[i * 4 + 3]!], t: (t0 + t) / 2 });
      a = b;
      t0 = t;
    }
  }
  return out;
}

/** 서로(또는 스스로) 걸친 고리들 → 걸치지 않는 고리들. 나눈 변 가운데 양쪽의 안팎이 다른 것만 잇는다 */
function uncross(loops: readonly (readonly number[])[], evenOdd: boolean): number[][] | null {
  const P = new Points(loops);
  const parts = splitEdges(loops, P);
  if (!parts) return null;
  const R = new Region(loops, evenOdd);
  const done = new Set<number>();
  const next = new Map<number, number[]>();
  for (const { a, b, e, t } of parts) {
    const key = Math.min(a, b) * 2 ** 26 + Math.max(a, b);
    if (done.has(key)) continue;
    done.add(key);
    const dx = e[2]! - e[0]!;
    const dy = e[3]! - e[1]!;
    const L = Math.hypot(dx, dy);
    const w = Math.min(3e-3, Math.hypot(P.xy[a * 2]! - P.xy[b * 2]!, P.xy[a * 2 + 1]! - P.xy[b * 2 + 1]!) / 4) / L;
    const x = e[0]! + dx * t;
    const y = e[1]! + dy * t;
    const left = R.inside(x - dy * w, y + dx * w, 0);
    if (left === R.inside(x + dy * w, y - dx * w, 0)) continue;
    // 칠한 쪽이 왼쪽에 오게 잇는다
    const [p, q] = left ? [a, b] : [b, a];
    const to = next.get(p);
    if (to) to.push(q);
    else next.set(p, [q]);
  }
  const r = ringsOf(next, P.xy);
  return r.lost ? null : r.loops.filter((l) => Math.abs(area(l)) > 1e-6);
}

/** 잇달아 되풀이된 점을 뺀 고리(길이 0인 변은 방향이 없어 걸친 자리를 셈할 수 없다) */
function distinct(l: readonly number[]): number[] {
  const n = l.length >> 1;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = ((i + n - 1) % n) * 2;
    if (l[i * 2] !== l[k] || l[i * 2 + 1] !== l[k + 1]) out.push(l[i * 2]!, l[i * 2 + 1]!);
  }
  return out;
}

/**
 * 채움 규칙(감김 · 짝홀)으로 칠한 고리들 → 짝홀로 칠해 같은 모양이 되는, 서로 걸치지 않는 고리들. 해치는 겹치지 않는 고리만 옳게 그린다.
 * 서로 닿지 않는 고리들은 덩어리로 나눠 따로 셈하고, 걸친 곳이 없는 덩어리는 고리를 그대로 둔다(감김 규칙에서 건너도 칠이 바뀌지 않는 고리는 뺀다)
 */
export function fillRings(loops: readonly (readonly number[])[], evenOdd: boolean): number[][] {
  const L = loops.map(distinct).filter((l) => l.length >= 6);
  const n = L.length;
  if (!n) return [];
  const reg = L.map((l) => new Region([l], true));
  const sign = L.map((l) => Math.sign(area(l)));
  // 고리마다 자기를 품은 고리들의 감김
  const wOut = new Float64Array(n);
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number) => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  const crossed = new Uint8Array(n);
  if (n > 1)
    overlaps(Float64Array.from(reg.flatMap((r) => [r.minX, r.minY, r.maxX, r.maxY])), (i, j) => {
      const rel = relate(L[i]!, reg[i]!, L[j]!, reg[j]!);
      if (rel === 'apart') return;
      if (rel === 'in') wOut[i]! += sign[j]!;
      else if (rel === 'out') wOut[j]! += sign[i]!;
      else crossed[i] = crossed[j] = 1;
      // 짝홀 규칙에서 품고 품긴 고리는 서로 셈을 바꾸지 않는다
      if (evenOdd && rel !== 'cross') return;
      const a = find(i);
      const b = find(j);
      if (a !== b) up[Math.max(a, b)] = Math.min(a, b);
    });
  const parts = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    const g = parts.get(r);
    if (g) g.push(i);
    else parts.set(r, [i]);
  }
  const out: number[][] = [];
  for (const g of parts.values()) {
    // 세모는 스스로 걸치지 않는다
    if (g.some((i) => crossed[i]) || g.some((i) => L[i]!.length > 6 && splitEdges([L[i]!], new Points([L[i]!])))) {
      const r = uncross(g.map((i) => L[i]!), evenOdd);
      if (r) {
        for (const l of r) out.push(l);
        continue;
      }
    }
    for (const i of g) if (sign[i] && (evenOdd || (wOut[i] !== 0) !== (wOut[i]! + sign[i]! !== 0))) out.push(L[i]!);
  }
  return out;
}

/** a가 b 안(in) · b가 a 안(out) · 떨어짐(apart) · 걸침(cross) */
function relate(a: readonly number[], ra: Region, b: readonly number[], rb: Region): 'in' | 'out' | 'apart' | 'cross' {
  let cross = false;
  const [s, r] = a.length <= b.length ? [a, rb] : [b, ra];
  for (let i = 0, m = s.length >> 1; !cross && i < m; i++) {
    const j = (i + 1) % m;
    const p: Prim = { k: 'L', x: s[j * 2]!, y: s[j * 2 + 1]! };
    const x = s[i * 2]!;
    const y = s[i * 2 + 1]!;
    const ts: number[] = [];
    r.near(Math.min(x, p.x), Math.min(y, p.y), Math.max(x, p.x), Math.max(y, p.y), (ax, ay, bx, by) => crossPrim(x, y, p, ax, ay, bx, by, ts));
    cross = ts.some((t) => t > 1e-6 && t < 1 - 1e-6);
  }
  if (cross) return 'cross';
  // 걸치지 않으면 한 꼭짓점의 안팎이 고리 전체의 안팎이다. 경계 위의 꼭짓점은 건너뛴다
  const all = (l: readonly number[], g: Region) => {
    for (let i = 0; i + 1 < l.length; i += 2) if (g.inside(l[i]!, l[i + 1]!, 0) === g.inside(l[i]!, l[i + 1]!, 1e-6)) return g.inside(l[i]!, l[i + 1]!, 0);
    return Math.abs(area(l)) < Math.abs(area(g.loops[0]!));
  };
  if (all(a, rb)) return 'in';
  return all(b, ra) ? 'out' : 'apart';
}

/** 채움 고리들을 영역으로 자른다 */
export function clipLoops(loops: number[][], region: Region): number[][] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const l of loops)
    for (let i = 0; i + 1 < l.length; i += 2) {
      x0 = Math.min(x0, l[i]!);
      x1 = Math.max(x1, l[i]!);
      y0 = Math.min(y0, l[i + 1]!);
      y1 = Math.max(y1, l[i + 1]!);
    }
  if (x1 < region.minX || x0 > region.maxX || y1 < region.minY || y0 > region.maxY) return [];
  if (region.rect && x0 >= region.minX - PAPER_TOL && x1 <= region.maxX + PAPER_TOL && y0 >= region.minY - PAPER_TOL && y1 <= region.maxY + PAPER_TOL) return loops;
  const cut = clipLoopsToRect(loops, [region.minX, region.minY, region.maxX, region.maxY]).filter((l) => Math.abs(area(l)) > 1e-6);
  if (region.rect || !cut.length) return cut;
  // 네모가 아닌 영역: 영역을 삼각형으로 나눠 조각마다 자르고 맞댄 변을 지운다
  const tris = (region.tris ??= triangulateLoops(fillRings(region.loops, region.evenOdd)));
  const out: number[][] = [];
  const box = cut.map((l) => {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i + 1 < l.length; i += 2) {
      b[0] = Math.min(b[0]!, l[i]!);
      b[1] = Math.min(b[1]!, l[i + 1]!);
      b[2] = Math.max(b[2]!, l[i]!);
      b[3] = Math.max(b[3]!, l[i + 1]!);
    }
    return b;
  });
  for (let i = 0; i + 5 < tris.length; i += 6) {
    const t = tris.slice(i, i + 6);
    const s = Math.sign(area(t));
    if (!s) continue;
    for (const [k, loop] of cut.entries()) {
      const b = box[k]!;
      if (Math.max(t[0]!, t[2]!, t[4]!) < b[0]! || Math.min(t[0]!, t[2]!, t[4]!) > b[2]! || Math.max(t[1]!, t[3]!, t[5]!) < b[1]! || Math.min(t[1]!, t[3]!, t[5]!) > b[3]!) continue;
      let l: number[] = loop;
      for (let e = 0; e < 3 && l.length >= 6; e++) l = halfPlane(l, t[e * 2]!, t[e * 2 + 1]!, t[((e + 1) % 3) * 2]!, t[((e + 1) % 3) * 2 + 1]!, s);
      if (l.length >= 6 && Math.abs(area(l)) > 1e-6) out.push(l);
    }
  }
  // 오목한 고리를 자르면 자른 선을 오가는 폭 0의 다리가 남는다 — 양쪽의 안팎이 같은 변이라 여기서 없어진다
  return fillRings(mergeLoops(out), true);
}

function halfPlane(l: readonly number[], ax: number, ay: number, bx: number, by: number, s: number): number[] {
  const out: number[] = [];
  const n = l.length >> 1;
  const d = (i: number) => ((bx - ax) * (l[i * 2 + 1]! - ay) - (by - ay) * (l[i * 2]! - ax)) * s;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const p = d(i);
    const q = d(j);
    if (p >= 0 !== q >= 0) {
      const t = p / (p - q);
      out.push(l[i * 2]! + (l[j * 2]! - l[i * 2]!) * t, l[i * 2 + 1]! + (l[j * 2 + 1]! - l[i * 2 + 1]!) * t);
    }
    if (q >= 0) out.push(l[j * 2]!, l[j * 2 + 1]!);
  }
  return out;
}

/** 꺾은선 고리 → 볼록 꼭짓점(잘게 나눈 호는 볼록도로). 고리 전체가 한 원이면 반원 둘 */
export function bulgeRing(l: readonly number[]): { x: number; y: number; bulge: number }[] {
  const prims: Prim[] = [];
  const pts = l.slice();
  // 호 가운데서 시작하는 고리: 가장 크게 꺾인 꼭짓점에서 시작하게 돌린다
  const n = pts.length >> 1;
  let best = 0;
  let sharp = -1;
  for (let i = 0; i < n; i++) {
    const a = ((i + n - 1) % n) * 2;
    const b = i * 2;
    const c = ((i + 1) % n) * 2;
    const ux = pts[b]! - pts[a]!;
    const uy = pts[b + 1]! - pts[a + 1]!;
    const vx = pts[c]! - pts[b]!;
    const vy = pts[c + 1]! - pts[b + 1]!;
    const t = Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
    if (t > sharp + 1e-9) {
      sharp = t;
      best = i;
    }
  }
  const ring: number[] = [];
  for (let i = 0; i <= n; i++) ring.push(pts[((best + i) % n) * 2]!, pts[((best + i) % n) * 2 + 1]!);
  pushLines(prims, ring);
  return bulgeVerts({ x0: ring[0]!, y0: ring[1]!, prims, closed: true });
}

/** 선·호 사슬 → 볼록도 있는 꼭짓점. 반 바퀴가 넘는 호는 가운데에서 나눈다. 닫힌 사슬은 끝점을 되풀이하지 않는다 */
export function bulgeVerts(c: Chain): { x: number; y: number; bulge: number }[] {
  const out: { x: number; y: number; bulge: number }[] = [];
  let x = c.x0;
  let y = c.y0;
  for (const p of c.prims) {
    if (p.k === 'A') {
      const parts = Math.abs(p.sweep) > Math.PI * 1.001 ? 2 : 1;
      const b = Math.tan(p.sweep / parts / 4);
      out.push({ x, y, bulge: b });
      if (parts === 2) {
        const m = primAt(x, y, p, 0.5);
        out.push({ x: m[0], y: m[1], bulge: b });
      }
    } else out.push({ x, y, bulge: 0 });
    x = p.x;
    y = p.y;
  }
  if (!(c.closed && Math.abs(x - c.x0) <= JOIN_TOL && Math.abs(y - c.y0) <= JOIN_TOL)) out.push({ x, y, bulge: 0 });
  return out;
}

/** 닫힌 베지어 넷이 타원 하나인지(원을 늘이거나 기울인 것). 켤레 반지름에서 장축과 비를 구한다 */
export function ellipseOf(c: Chain): { cx: number; cy: number; mx: number; my: number; ratio: number } | null {
  if (c.prims.length !== 4 || !c.prims.every((p) => p.k === 'C')) return null;
  const e = c.prims;
  if (Math.abs(e[3]!.x - c.x0) > JOIN_TOL || Math.abs(e[3]!.y - c.y0) > JOIN_TOL) return null;
  const cx = (c.x0 + e[1]!.x) / 2;
  const cy = (c.y0 + e[1]!.y) / 2;
  if (Math.hypot((e[0]!.x + e[2]!.x) / 2 - cx, (e[0]!.y + e[2]!.y) / 2 - cy) > PAPER_TOL) return null;
  const px = (c.x0 - e[1]!.x) / 2;
  const py = (c.y0 - e[1]!.y) / 2;
  const qx = (e[0]!.x - e[2]!.x) / 2;
  const qy = (e[0]!.y - e[2]!.y) / 2;
  const det = px * qy - py * qx;
  const big = Math.max(Math.hypot(px, py), Math.hypot(qx, qy));
  if (!(Math.abs(det) > 1e-6 * big * big)) return null;
  let x = c.x0;
  let y = c.y0;
  for (const p of e) {
    for (const t of [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
      const [sx, sy] = primAt(x, y, p, t);
      const a = ((sx - cx) * qy - (sy - cy) * qx) / det;
      const b = (px * (sy - cy) - py * (sx - cx)) / det;
      if (Math.abs(Math.hypot(a, b) - 1) * big > PAPER_TOL + 2.8e-4 * big) return null;
    }
    x = p.x;
    y = p.y;
  }
  // 켤레 반지름 p, q: 각 t의 점 p cos t + q sin t가 가장 먼 t
  const t = Math.atan2(2 * (px * qx + py * qy), px * px + py * py - qx * qx - qy * qy) / 2;
  const at = (a: number): [number, number] => [px * Math.cos(a) + qx * Math.sin(a), py * Math.cos(a) + qy * Math.sin(a)];
  let m = at(t);
  let s = at(t + Math.PI / 2);
  if (Math.hypot(s[0], s[1]) > Math.hypot(m[0], m[1])) [m, s] = [s, m];
  return { cx, cy, mx: m[0], my: m[1], ratio: Math.min(1, Math.hypot(s[0], s[1]) / Math.hypot(m[0], m[1])) };
}
