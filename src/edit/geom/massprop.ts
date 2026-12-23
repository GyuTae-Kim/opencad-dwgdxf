/**
 * MASSPROP(2D 영역의 질량 특성): 면적·둘레·범위·도심·관성 모멘트(원점 기준)·관성 곱·회전 반경·도심 기준 주 모멘트와 방향.
 * 영역은 닫힌 고리들(평면 [x, y, …])로 받는다. 다른 고리 안에 홀수 번 든 고리는 구멍이다(REGION의 섬).
 *
 * REGION은 ACIS 모서리의 정확한 곡선(선·원/타원 호·넙스)을 그린 정리로 적분한다(화면용 다각형이 아니다 — r = 10 원 영역의 면적이
 * 313.9350이 아니라 314.1593). 같은 면(face)의 안쪽 고리만 구멍이고, 서로 다른 면·서로 다른 REGION은 더한다(AutoCAD와 같다).
 *
 * 737차: 적분은 고리마다 그 고리의 기준점(첫 꼭짓점)에서 잰 좌표로 하고, 묶음을 더할 때 첫 고리의 기준점으로 옮긴 뒤 도심 기준 값을 먼저 구해
 * 원점 기준 값은 평행축 정리로 낸다. 전에는 절대 좌표로 적분해 측량 좌표(UTM 등 원점에서 수백만 떨어진 곳)의 12.34 × 5.67 사각형이
 * 면적 69.9680(맞는 값 69.9678)·도심 Y 4.27 어긋남·주 모멘트 I −225.7765(맞는 값 187.4490)였다 — x·y 곱(10¹²)과 ∫y²(10¹⁵)의 끝자리 오차.
 */
import type { AcisCurve } from '../../core/model';
import { pushAll } from '../../core/arrays';

export interface MassProps {
  area: number;
  perimeter: number;
  box: [number, number, number, number];
  centroid: [number, number];
  /** 원점 기준 ∫y² dA, ∫x² dA */
  ix: number;
  iy: number;
  /** 원점 기준 ∫xy dA */
  ixy: number;
  /** 회전 반경 √(I/A) */
  rx: number;
  ry: number;
  /** 도심 기준 주 모멘트와 축 방향(단위 벡터) */
  principal: { i: number; dir: [number, number] }[];
}

/** 고리 하나의 (부호 면적, ∫x dA, ∫y dA, ∫x² dA, ∫y² dA, ∫xy dA, 둘레) — 반시계 +. 그린 정리. 좌표는 기준점 (ox, oy)에서 잰다 */
function ringIntegrals(r: readonly number[], ox: number, oy: number): number[] {
  let a = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  let per = 0;
  const n = r.length / 2;
  for (let i = 0; i < n; i++) {
    const x0 = r[i * 2]! - ox;
    const y0 = r[i * 2 + 1]! - oy;
    const j = (i + 1) % n;
    const x1 = r[j * 2]! - ox;
    const y1 = r[j * 2 + 1]! - oy;
    const c = x0 * y1 - x1 * y0;
    a += c;
    sx += (x0 + x1) * c;
    sy += (y0 + y1) * c;
    sxx += (x0 * x0 + x0 * x1 + x1 * x1) * c;
    syy += (y0 * y0 + y0 * y1 + y1 * y1) * c;
    sxy += (x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0) * c;
    per += Math.hypot(x1 - x0, y1 - y0);
  }
  return [a / 2, sx / 6, sy / 6, sxx / 12, syy / 12, sxy / 24, per];
}

/** 점이 고리의 변 위(거리 tol 안)인가 */
function onRing(px: number, py: number, r: readonly number[], tol: number): boolean {
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const x = r[j * 2]!;
    const y = r[j * 2 + 1]!;
    const dx = r[i * 2]! - x;
    const dy = r[i * 2 + 1]! - y;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - x) * dx + (py - y) * dy) / l2)) : 0;
    if (Math.hypot(x + dx * t - px, y + dy * t - py) <= tol) return true;
  }
  return false;
}

/**
 * 고리 a가 고리 b를 통째로 품는가(751차 — 전에는 b의 첫 꼭짓점 하나만 보아, 조금 걸친 두 사각형 10×10·6×6이 136이 아니라 64로, 원에 내접한 사각형은 구멍인데도 더해졌다).
 * b의 꼭짓점·변의 가운데가 모두 a의 안이나 변 위이고, a의 꼭짓점이 b 안에 들지 않아야 한다. 변 위로 보는 거리는 a 크기의 1/1000(원의 고리는 꺾은선이라 내접한 꼭짓점이
 * 조금 밖에 있다)
 */
function holds(a: RegionLoop, b: RegionLoop): boolean {
  const tol = 1e-3 * Math.hypot(a.box[2] - a.box[0], a.box[3] - a.box[1]);
  if (Math.abs(a.v[0]!) <= Math.abs(b.v[0]!) * (1 + 1e-9)) return false;
  if (b.box[0] < a.box[0] - tol || b.box[1] < a.box[1] - tol || b.box[2] > a.box[2] + tol || b.box[3] > a.box[3] + tol) return false;
  const r = b.ring;
  const at = (x: number, y: number) => inside(x, y, a.ring) || onRing(x, y, a.ring, tol);
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    if (!at(r[i]!, r[i + 1]!) || !at((r[i]! + r[j]!) / 2, (r[i + 1]! + r[j + 1]!) / 2)) return false;
  }
  for (let i = 0; i < a.ring.length; i += 2) if (inside(a.ring[i]!, a.ring[i + 1]!, r) && !onRing(a.ring[i]!, a.ring[i + 1]!, r, tol)) return false;
  return true;
}

function inside(px: number, py: number, r: readonly number[]): boolean {
  let c = false;
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2]!;
    const yi = r[i * 2 + 1]!;
    const xj = r[j * 2]!;
    const yj = r[j * 2 + 1]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** 고리 하나: 안팎 판정용 다각형, 적분값(ringIntegrals와 같은 차례, 고리 방향의 부호 — 기준점 o에서 잰 좌표로), 범위 */
export interface RegionLoop {
  ring: number[];
  v: number[];
  o: [number, number];
  box: [number, number, number, number];
}

function ringBox(r: readonly number[]): [number, number, number, number] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < r.length; i += 2) {
    minX = Math.min(minX, r[i]!);
    maxX = Math.max(maxX, r[i]!);
    minY = Math.min(minY, r[i + 1]!);
    maxY = Math.max(maxY, r[i + 1]!);
  }
  return [minX, minY, maxX, maxY];
}

/** 다각형 고리(기준점은 첫 꼭짓점) */
export function ringLoop(r: readonly number[]): RegionLoop {
  const o: [number, number] = [r[0] ?? 0, r[1] ?? 0];
  return { ring: [...r], v: ringIntegrals(r, o[0], o[1]), o, box: ringBox(r) };
}

/**
 * 닫힌 곡선 객체 하나의 고리(748차): 적분·범위는 조각의 정확한 곡선(REGION의 모서리와 같은 식)으로, ring은 안팎 판정에만 쓴다.
 * 전에는 꺾은선 고리로 적분해 원 r = 10의 면적·둘레가 314.1591·62.8318로 AREA(314.1593·62.8319)와 끝자리가 달랐다
 */
export function curveLoop(curves: readonly AcisCurve[], ring: readonly number[]): RegionLoop {
  const o: [number, number] = [ring[0] ?? 0, ring[1] ?? 0];
  const v = [0, 0, 0, 0, 0, 0, 0];
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const c of curves) addEdge(v, box, c, [], false, o);
  return { ring: [...ring], v, o, box };
}

/** 닫힌 고리들의 질량 특성(구멍은 빼고). 고리가 없으면 null */
export function massProps(rings: readonly number[][]): MassProps | null {
  return massPropsOfGroups([rings.filter((r) => r.length >= 6).map(ringLoop)]);
}

/**
 * 묶음마다(한 면, 또는 함께 재는 닫힌 객체들) 다른 고리 안에 홀수 번 든 고리는 구멍으로 빼고, 묶음끼리는 더한다.
 * 고리가 없으면 null
 */
export function massPropsOfGroups(groups: readonly (readonly RegionLoop[])[]): MassProps | null {
  const all = groups.flat();
  if (!all.length) return null;
  // 함께 쓰는 기준점: 첫 고리의 기준점(고리마다 잰 적분을 이 점으로 옮겨 더한다)
  const [ox, oy] = all[0]!.o;
  let A = 0;
  let SX = 0;
  let SY = 0;
  let SXX = 0;
  let SYY = 0;
  let SXY = 0;
  let P = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const list of groups)
    list.forEach((lp, k) => {
      // 구멍인가: 같은 묶음에서 이 고리를 통째로 품는 고리의 수
      let depth = 0;
      for (let m = 0; m < list.length; m++) if (m !== k && holds(list[m]!, lp)) depth++;
      const [a, sx, sy, sxx, syy, sxy, per] = lp.v as [number, number, number, number, number, number, number];
      // 고리 방향과 관계없이 바깥 = +, 구멍 = −
      const s = (a >= 0 ? 1 : -1) * (depth % 2 ? -1 : 1);
      // 고리의 기준점 → 함께 쓰는 기준점(x = x′ + dx): ∫x = ∫x′ + dx·a, ∫x² = ∫x′² + 2dx∫x′ + dx²·a, ∫xy = ∫x′y′ + dx∫y′ + dy∫x′ + dx·dy·a
      const dx = lp.o[0] - ox;
      const dy = lp.o[1] - oy;
      A += s * a;
      SX += s * (sx + dx * a);
      SY += s * (sy + dy * a);
      SXX += s * (sxx + 2 * dx * sx + dx * dx * a);
      SYY += s * (syy + 2 * dy * sy + dy * dy * a);
      SXY += s * (sxy + dx * sy + dy * sx + dx * dy * a);
      P += per;
      minX = Math.min(minX, lp.box[0]);
      minY = Math.min(minY, lp.box[1]);
      maxX = Math.max(maxX, lp.box[2]);
      maxY = Math.max(maxY, lp.box[3]);
    });
  if (!(Math.abs(A) > 0)) return null;
  // 기준점에서 본 도심
  const lx = SX / A;
  const ly = SY / A;
  const cx = ox + lx;
  const cy = oy + ly;
  // 도심 기준(평행축 정리 — 기준점 가까이의 작은 값끼리 빼서 측량 좌표에서도 끝자리를 잃지 않는다)
  const icx = SYY - A * ly * ly;
  const icy = SXX - A * lx * lx;
  const icxy = SXY - A * lx * ly;
  // 원점 기준(AutoCAD 보고의 관성 모멘트·관성 곱·회전 반경): 도심 기준 값 + 면적 × 도심 거리
  const ix = icx + A * cy * cy;
  const iy = icy + A * cx * cx;
  const pxy = icxy + A * cx * cy;
  // 원점에 대칭인 모양의 계산 끝자리(3.3004E-12)는 0(751차)
  const ixy = Math.abs(pxy) <= 1e-13 * Math.max(Math.abs(ix), Math.abs(iy)) ? 0 : pxy;
  // 축 방향 d(단위)에 대한 모멘트 = Qd·d, Q = [[icx, −icxy], [−icxy, icy]] — 주 모멘트는 Q의 고윳값(작은 것 I, 큰 것 J)
  const avg = (icx + icy) / 2;
  const rad = Math.hypot((icx - icy) / 2, icxy);
  const dirOf = (lam: number): [number, number] => {
    if (Math.abs(icxy) > 1e-12 * Math.max(1, Math.abs(icx), Math.abs(icy))) {
      // 고유 벡터는 (icx − λ)·d₀ = icxy·d₁ 또는 icxy·d₀ = (icy − λ)·d₁ — 대각 차가 큰 식으로 낸다(737차: 축에 거의 나란하면 한쪽 식은 작은 두 수의 비라
      // 돌린 UCS·측량 좌표의 끝자리 잡음이 방향 「[-1.0000 -0.0001]」이 됐다)
      const a = icx - lam;
      const b = icy - lam;
      const d: [number, number] = Math.abs(b) > Math.abs(a) ? [b, icxy] : [icxy, a];
      // 부호: 큰 성분이 +(축에 나란한 모양의 [1 0]·[0 1]과 같은 꼴 — 같은 모양은 어디에 두어도 같은 방향 글, 737차)
      const big = Math.abs(d[0]) >= Math.abs(d[1]) ? d[0] : d[1];
      const l = Math.hypot(d[0], d[1]) * Math.sign(big);
      return [d[0] / l, d[1] / l];
    }
    return Math.abs(lam - icx) <= Math.abs(lam - icy) ? [1, 0] : [0, 1];
  };
  // 원처럼 두 주 모멘트가 같으면(방향이 정해지지 않는다) X·Y 축 — 같은 방향 둘이 되지 않게
  const iso = rad <= 1e-10 * Math.max(1, Math.abs(icx), Math.abs(icy));
  const principal: MassProps['principal'] = iso
    ? [
        { i: avg, dir: [1, 0] },
        { i: avg, dir: [0, 1] },
      ]
    : [avg - rad, avg + rad].map((lam) => ({ i: lam, dir: dirOf(lam) }));
  return {
    area: A,
    perimeter: P,
    box: [minX, minY, maxX, maxY],
    centroid: [cx, cy],
    ix,
    iy,
    ixy,
    rx: Math.sqrt(Math.abs(ix / A)),
    ry: Math.sqrt(Math.abs(iy / A)),
    principal,
  };
}

/**
 * 모서리의 끝점을 같은 점으로 보는 거리: 고리의 크기와 좌표의 반올림만큼(774차 — 전에는 좌표의 백만분의 1이라, 좌표가 4,000,000인 측량 도면에서는
 * 4만큼 떨어진 끝도 같은 점이어서 그보다 작은 영역을 잴 수 없었다)
 */
function joinTol(wires: readonly (readonly { x: number; y: number }[])[], rel = 1e-6): number {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const w of wires)
    for (const p of w) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
  return rel * Math.max(1, x1 - x0, y1 - y0) + 1e-13 * Math.max(Math.abs(x0), Math.abs(x1), Math.abs(y0), Math.abs(y1));
}

/** 남은 모서리 list 가운데 한 끝이 end에 가장 가까운 것의 번호와 뒤집어야 하는지. tol 안에 없으면 null. 꼭 만나는 것이 나오면 더 보지 않는다 */
function nextEdge<T, P>(list: readonly T[], ends: (t: T) => readonly [P, P], end: P, gap: (a: P, b: P) => number, tol: number): { k: number; rev: boolean } | null {
  let best: { k: number; rev: boolean } | null = null;
  let bd = Infinity;
  for (let k = 0; k < list.length && bd > tol * 1e-3; k++) {
    const [a, b] = ends(list[k]!);
    const [da, db] = [gap(a, end), gap(b, end)];
    if (Math.min(da, db) < bd) [best, bd] = [{ k, rev: db < da }, Math.min(da, db)];
  }
  return bd <= tol ? best : null;
}

/** REGION의 모서리 선(순서 없는 열린 선들)을 끝점끼리 이어 닫힌 고리들로 */
export function wiresToRings(wires: readonly { x: number; y: number }[][], tol = 1e-6): number[][] {
  const left = wires.filter((w) => w.length >= 2).map((w) => w.map((p) => [p.x, p.y] as [number, number]));
  const rings: number[][] = [];
  const reach = joinTol(wires, tol);
  const gap = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const near = (a: [number, number], b: [number, number]) => gap(a, b) <= reach;
  while (left.length) {
    const chain = left.shift()!;
    for (let guard = 0; guard < 100000 && !near(chain[0]!, chain[chain.length - 1]!); guard++) {
      const next = nextEdge(left, (w) => [w[0]!, w[w.length - 1]!], chain[chain.length - 1]!, gap, reach);
      if (!next) break;
      const w = left.splice(next.k, 1)[0]!;
      const seg = next.rev ? [...w].reverse() : w;
      pushAll(chain, seg.slice(1));
    }
    if (chain.length >= 4 && near(chain[0]!, chain[chain.length - 1]!)) rings.push(chain.slice(0, -1).flat());
  }
  return rings;
}

// ---------------------------------------------------------------------------
// REGION: ACIS 모서리의 정확한 곡선
// ---------------------------------------------------------------------------

/** 8점 가우스-르장드르 마디·가중치([-1, 1]) */
const GX = [-0.9602898564975363, -0.7966664774136267, -0.525532409916329, -0.1834346424956498, 0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363];
const GW = [0.1012285362903763, 0.2223810344533745, 0.3137066458778873, 0.362683783378362, 0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];

/** 넙스 점과 미분 [x, y, dx/du, dy/du](de Boor — 마지막 단계의 두 점으로 미분, 유리면 몫의 미분) */
function nurbsEval(c: Extract<AcisCurve, { k: 'nurbs' }>, u: number): [number, number, number, number] {
  const p = c.degree;
  const U = c.knots;
  const n = c.ctrl.length - 1;
  let k = p;
  while (k < n && u >= U[k + 1]!) k++;
  const d: number[][] = [];
  for (let j = 0; j <= p; j++) {
    const P = c.ctrl[k - p + j]!;
    const w = c.weights ? c.weights[k - p + j]! : 1;
    d.push([P.x * w, P.y * w, w]);
  }
  for (let r = 1; r < p; r++)
    for (let j = p; j >= r; j--) {
      const i = k - p + j;
      const den = U[i + p - r + 1]! - U[i]!;
      const a = den === 0 ? 0 : (u - U[i]!) / den;
      for (let q = 0; q < 3; q++) d[j]![q] = (1 - a) * d[j - 1]![q]! + a * d[j]![q]!;
    }
  const den = U[k + 1]! - U[k]!;
  const a = den === 0 ? 0 : (u - U[k]!) / den;
  const d0 = d[p - 1]!;
  const d1 = d[p]!;
  const H = [0, 1, 2].map((q) => (1 - a) * d0[q]! + a * d1[q]!);
  const D = [0, 1, 2].map((q) => (den === 0 ? 0 : (p * (d1[q]! - d0[q]!)) / den));
  const x = H[0]! / H[2]!;
  const y = H[1]! / H[2]!;
  return [x, y, (D[0]! - D[2]! * x) / H[2]!, (D[1]! - D[2]! * y) / H[2]!];
}

function nurbsPoint(c: Extract<AcisCurve, { k: 'nurbs' }>, u: number): [number, number] {
  const r = nurbsEval(c, u);
  return [r[0], r[1]];
}

/**
 * 곡선 하나를 s0 → s1(rev면 반대)으로 따라간 그린 정리 적분 [면적, ∫x, ∫y, ∫x², ∫y², ∫xy, 길이]과 범위를 더한다.
 * 면적 = ½∮(x dy − y dx), ∫x = ½∮x² dy, ∫y = −½∮y² dx, ∫x² = ⅓∮x³ dy, ∫y² = −⅓∮y³ dx, ∫xy = ½∮x²y dy
 * (닫힌 고리 전체로는 ringIntegrals와 같은 값 — 모서리마다 같은 식을 써야 한다)
 */
function addCurve(acc: number[], box: number[], f: (t: number) => [number, number, number, number], a: number, b: number, pieces: number, o: readonly [number, number]): void {
  const h = (b - a) / pieces;
  for (let i = 0; i < pieces; i++) {
    const m = a + h * (i + 0.5);
    for (let g = 0; g < 8; g++) {
      const [X, Y, dx, dy] = f(m + (h / 2) * GX[g]!);
      // 적분은 고리의 기준점 o에서 잰 좌표로(737차), 범위는 절대 좌표로
      const x = X - o[0];
      const y = Y - o[1];
      const w = (GW[g]! * h) / 2;
      acc[0]! += w * 0.5 * (x * dy - y * dx);
      acc[1]! += w * 0.5 * x * x * dy;
      acc[2]! += w * -0.5 * y * y * dx;
      acc[3]! += (w * x * x * x * dy) / 3;
      acc[4]! += (w * -y * y * y * dx) / 3;
      acc[5]! += w * 0.5 * x * x * y * dy;
      acc[6]! += Math.abs(w) * Math.hypot(dx, dy);
      box[0] = Math.min(box[0]!, X);
      box[1] = Math.min(box[1]!, Y);
      box[2] = Math.max(box[2]!, X);
      box[3] = Math.max(box[3]!, Y);
    }
  }
}

function addPoint(box: number[], x: number, y: number): void {
  box[0] = Math.min(box[0]!, x);
  box[1] = Math.min(box[1]!, y);
  box[2] = Math.max(box[2]!, x);
  box[3] = Math.max(box[3]!, y);
}

/** 모서리 하나(정확한 곡선, 없으면 그 선을 이은 선분들)를 고리 방향으로 적분한다(좌표는 고리의 기준점 o에서) */
function addEdge(acc: number[], box: number[], curve: AcisCurve | null, pts: readonly { x: number; y: number }[], rev: boolean, o: readonly [number, number]): void {
  const seg = (p: { x: number; y: number }, q: { x: number; y: number }) =>
    addCurve(acc, box, (t) => [p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, q.x - p.x, q.y - p.y], 0, 1, 1, o);
  if (curve?.k === 'line') {
    const [p, q] = rev ? [curve.b, curve.a] : [curve.a, curve.b];
    seg(p, q);
    addPoint(box, p.x, p.y);
    addPoint(box, q.x, q.y);
    return;
  }
  if (curve?.k === 'ell') {
    const { c, u, v } = curve;
    const f = (t: number): [number, number, number, number] => {
      const ct = Math.cos(t);
      const st = Math.sin(t);
      return [c.x + u.x * ct + v.x * st, c.y + u.y * ct + v.y * st, -u.x * st + v.x * ct, -u.y * st + v.y * ct];
    };
    const [a, b] = rev ? [curve.s1, curve.s0] : [curve.s0, curve.s1];
    addCurve(acc, box, f, a, b, Math.max(4, Math.ceil(Math.abs(b - a) / (Math.PI / 16))), o);
    // 범위: 끝점과 축 방향의 극점(구간 안에 있으면)
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const cands = [lo, hi];
    for (const base of [Math.atan2(v.x, u.x), Math.atan2(v.y, u.y)])
      for (let k = Math.floor((lo - base) / Math.PI) - 1; k <= Math.ceil((hi - base) / Math.PI) + 1; k++) {
        const t = base + k * Math.PI;
        if (t >= lo && t <= hi) cands.push(t);
      }
    for (const t of cands) {
      const [x, y] = f(t);
      addPoint(box, x, y);
    }
    return;
  }
  if (curve?.k === 'nurbs') {
    const [a, b] = rev ? [curve.s1, curve.s0] : [curve.s0, curve.s1];
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    // 매듭 구간마다(구간 안에서는 매끄럽다)
    const breaks = [lo, ...[...new Set(curve.knots)].filter((k) => k > lo && k < hi), hi];
    if (rev) breaks.reverse();
    const f = (t: number) => nurbsEval(curve, t);
    for (let i = 0; i + 1 < breaks.length; i++) addCurve(acc, box, f, breaks[i]!, breaks[i + 1]!, 4, o);
    for (const t of [a, b]) {
      const [x, y] = nurbsPoint(curve, t);
      addPoint(box, x, y);
    }
    // 범위: 구간마다 촘촘히 보고 가장 바깥 표본 둘레를 삼분 탐색으로 다듬는다
    for (let i = 0; i + 1 < breaks.length; i++) {
      const t0 = Math.min(breaks[i]!, breaks[i + 1]!);
      const t1 = Math.max(breaks[i]!, breaks[i + 1]!);
      const n = 32;
      const h = (t1 - t0) / n;
      for (let axis = 0; axis < 2; axis++)
        for (const sign of [1, -1]) {
          let best = t0;
          let bv = -Infinity;
          for (let k = 0; k <= n; k++) {
            const t = t0 + h * k;
            const val = sign * nurbsPoint(curve, t)[axis]!;
            if (val > bv) [bv, best] = [val, t];
          }
          let lo = Math.max(t0, best - h);
          let hi = Math.min(t1, best + h);
          for (let it = 0; it < 60; it++) {
            const m1 = lo + (hi - lo) / 3;
            const m2 = hi - (hi - lo) / 3;
            if (sign * nurbsPoint(curve, m1)[axis]! < sign * nurbsPoint(curve, m2)[axis]!) lo = m1;
            else hi = m2;
          }
          const [x, y] = nurbsPoint(curve, (lo + hi) / 2);
          addPoint(box, x, y);
        }
    }
    return;
  }
  const list = rev ? [...pts].reverse() : pts;
  for (let i = 0; i + 1 < list.length; i++) seg(list[i]!, list[i + 1]!);
  for (const p of list) addPoint(box, p.x, p.y);
}

/**
 * REGION 하나의 묶음(면마다 고리들). 면 구성(acisLoops)과 정확한 곡선이 있으면 그것으로, 없으면 모서리 선을 이은 고리 하나의 묶음.
 * 고리를 만들 수 없으면 빈 목록
 */
export function regionGroups(e: { wires?: readonly { x: number; y: number }[][]; acisCurves?: readonly (AcisCurve | null)[]; acisLoops?: readonly (readonly (readonly number[])[])[] }): RegionLoop[][] {
  const wires = e.wires ?? [];
  if (e.acisLoops?.length && e.acisCurves && e.acisCurves.length === wires.length) {
    const groups: RegionLoop[][] = [];
    let ok = true;
    for (const face of e.acisLoops) {
      const loops: RegionLoop[] = [];
      for (const edges of face) {
        const lp = chainLoop(edges, wires, e.acisCurves);
        if (lp) loops.push(lp);
        else ok = false;
      }
      if (loops.length) groups.push(loops);
    }
    if (ok && groups.length) return groups;
  }
  const rings = wiresToRings(wires);
  return rings.length ? [rings.map(ringLoop)] : [];
}

/** 고리 하나의 모서리들을 끝점끼리 이어(방향을 맞춰) 적분한다. 닫히지 않으면 null */
function chainLoop(edges: readonly number[], wires: readonly { x: number; y: number }[][], curves: readonly (AcisCurve | null)[]): RegionLoop | null {
  const items = edges.map((i) => ({ i, w: wires[i]! })).filter((x) => x.w && x.w.length >= 2);
  if (!items.length) return null;
  const tol = joinTol(items.map((x) => x.w));
  const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
  const acc = [0, 0, 0, 0, 0, 0, 0];
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const ring: number[] = [];
  const first = items.shift()!;
  const start = first.w[0]!;
  // 적분의 기준점: 고리의 시작점(측량 좌표에서 절대 좌표 곱의 끝자리 오차를 피한다 — 737차)
  const o: [number, number] = [start.x, start.y];
  let end = first.w[first.w.length - 1]!;
  addEdge(acc, box, curves[first.i] ?? null, first.w, false, o);
  for (const p of first.w.slice(0, -1)) ring.push(p.x, p.y);
  while (items.length) {
    const next = nextEdge(items, (x) => [x.w[0]!, x.w[x.w.length - 1]!], end, gap, tol);
    if (!next) return null;
    const { rev } = next;
    const x = items.splice(next.k, 1)[0]!;
    const pts = rev ? [...x.w].reverse() : x.w;
    addEdge(acc, box, curves[x.i] ?? null, x.w, rev, o);
    for (const p of pts.slice(0, -1)) ring.push(p.x, p.y);
    end = pts[pts.length - 1]!;
  }
  if (gap(start, end) > tol || ring.length < 6) return null;
  return { ring, v: acc, o, box: box as [number, number, number, number] };
}
