/**
 * 삼각망에서 등고선을 낸다(TERRAIN — 805차). 세모의 변을 따라가 이은 꺾인 선이다. 정한 것
 *  - 등고선의 높이와 꼭 같은 점은 그 위의 것으로 본다: 점을 지나는 선이 갈라지거나 끊기지 않고, 그 높이로 평평한 데는 낮은 쪽 가장자리에만 선이 생긴다
 *  - 매끈하게 = 선을 다듬지 않고 면을 잘게 나눈다(변마다 넘치지 않는 세제곱 곡선). 한 면의 높이는 자리마다 하나라 등고선끼리 지날 수 없다. 꺾이는 선과 가장자리에서는 곧은 그대로다
 */
import type { P2 } from './soup';

export interface Net {
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  z: ArrayLike<number>;
  tri: ArrayLike<number>;
  twin: ArrayLike<number>;
  /** 쓰지 않는 세모 */
  dead?: ArrayLike<number>;
}
export interface Contour {
  z: number;
  /** 간격의 몇 번째인지 */
  k: number;
  pts: P2[];
  closed: boolean;
}
const next = (e: number): number => (e % 3 === 2 ? e - 2 : e + 1);

/** 일의 양: 세모마다 그 안을 지나는 등고선의 수 */
export function contours({ x, y, z, tri, twin, dead }: Net, step: number): Contour[] {
  const by = new Map<number, number[]>();
  for (let t = 0; t < tri.length / 3; t++) {
    if (dead?.[t]) continue;
    const [a, b, c] = [z[tri[3 * t]!]!, z[tri[3 * t + 1]!]!, z[tri[3 * t + 2]!]!];
    const [lo, hi] = [Math.min(a, b, c), Math.max(a, b, c)];
    for (let k = Math.floor(lo / step); k * step <= hi; k++) if (k * step > lo) ((l) => (l ? void l.push(t) : void by.set(k, [t])))(by.get(k));
  }
  const out: Contour[] = [];
  const seen = new Int32Array(tri.length / 3).fill(-1);
  let turn = 0;
  for (const k of [...by.keys()].sort((a, b) => a - b)) {
    const level = k * step;
    const list = by.get(k)!;
    turn++;
    const up = (e: number): boolean => z[tri[e]!]! >= level;
    /** 변이 이 높이를 지나는지 */
    const over = (e: number): boolean => up(e) !== up(next(e));
    const at = (e: number): P2 => {
      const [i, j] = [tri[e]!, tri[next(e)]!].sort((m, n) => m - n) as [number, number];
      const t = (level - z[i]!) / (z[j]! - z[i]!);
      return { x: x[i]! + (x[j]! - x[i]!) * t, y: y[i]! + (y[j]! - y[i]!) * t };
    };
    const open = (e: number): boolean => twin[e]! < 0 || !!dead?.[Math.floor(twin[e]! / 3)];
    /** 변 e로 들어가 끝까지. 높은 쪽이 오른쪽에 놓인다 */
    const follow = (from: number, closed: boolean): void => {
      const pts = [at(from)];
      for (let e = from; ; ) {
        seen[Math.floor(e / 3)] = turn;
        const [f, g] = [next(e), next(next(e))];
        const leave = over(f) ? f : g;
        if (closed && twin[leave] === from) break;
        pts.push(at(leave));
        if (open(leave)) break;
        e = twin[leave]!;
      }
      const neat = pts.filter((p, i) => !i || Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y) > 1e-7);
      if (closed && neat.length > 1 && Math.hypot(neat[0]!.x - neat.at(-1)!.x, neat[0]!.y - neat.at(-1)!.y) <= 1e-7) neat.pop();
      if (neat.length > (closed ? 2 : 1)) out.push({ z: level, k, pts: neat, closed });
    };
    // 들어가는 변: 바깥에서 본 방향으로 높은 데서 낮은 데로 가는 것 하나만 골라 두 번 따라가지 않는다
    for (const t of list) for (let e = 3 * t; e < 3 * t + 3; e++) if (seen[t] !== turn && open(e) && over(e) && !up(e)) follow(e, false);
    for (const t of list) if (seen[t] !== turn) for (let e = 3 * t; e < 3 * t + 3; e++) if (over(e) && !up(e)) {
      follow(e, true);
      break;
    }
  }
  return out;
}

/** 변마다 K칸으로 */
const K = 4;
/** 세모를 잘게 나눈 매끈한 면. hard = 꺾이는 선의 변 */
export function smoothed(net: Net & { hard: ArrayLike<number> }): Net {
  const { x, y, z, tri, twin, dead, hard } = net;
  const n = tri.length / 3;
  // 점마다의 기울기: 둘레 세모의 것을 넓이로 섞는다. 꺾이는 선과 가장자리의 점은 정하지 않는다
  const [gx, gy, w, stiff] = [new Float64Array(x.length), new Float64Array(x.length), new Float64Array(x.length), new Uint8Array(x.length)];
  const off = (e: number): boolean => !!hard[e] || twin[e]! < 0 || !!dead?.[Math.floor(twin[e]! / 3)];
  for (let t = 0; t < n; t++) {
    if (dead?.[t]) continue;
    const [a, b, c] = [tri[3 * t]!, tri[3 * t + 1]!, tri[3 * t + 2]!];
    const [ux, uy, uz, vx, vy, vz] = [x[b]! - x[a]!, y[b]! - y[a]!, z[b]! - z[a]!, x[c]! - x[a]!, y[c]! - y[a]!, z[c]! - z[a]!];
    const d = ux * vy - uy * vx;
    for (const i of [a, b, c]) (gx[i]! += uz * vy - vz * uy), (gy[i]! += ux * vz - vx * uz), (w[i]! += d);
    for (let e = 3 * t; e < 3 * t + 3; e++) if (off(e)) stiff[tri[e]!] = stiff[tri[next(e)]!] = 1;
  }
  for (let i = 0; i < x.length; i++) if (w[i]! > 0) (gx[i]! /= w[i]!), (gy[i]! /= w[i]!);
  /** 점 i에서 j로 가는 변의 처음 기울기(높이의 차로). 넘치지 않게 0 ~ 3배로 */
  const slope = (i: number, j: number): number => {
    const d = z[j]! - z[i]!;
    if (stiff[i]) return d;
    const m = gx[i]! * (x[j]! - x[i]!) + gy[i]! * (y[j]! - y[i]!);
    return d > 0 ? Math.max(0, Math.min(3 * d, m)) : Math.min(0, Math.max(3 * d, m));
  };
  const per = ((K + 1) * (K + 2)) / 2;
  const id = (i: number, j: number): number => j * (K + 1) - (j * (j - 1)) / 2 + i;
  const [X, Y, Z] = [new Float64Array(n * per), new Float64Array(n * per), new Float64Array(n * per)];
  const [T, W] = [new Int32Array(3 * n * K * K), new Int32Array(3 * n * K * K).fill(-1)];
  const D = dead ? new Uint8Array(n * K * K) : undefined;
  // 세모 하나의 잘게 나눈 세모: 위로 선 것 다음에 뒤집힌 것
  const ups = new Map<number, number>();
  const downs = new Map<number, number>();
  let m = 0;
  for (let j = 0; j < K; j++) for (let i = 0; i + j < K; i++) ups.set(j * K + i, m++);
  for (let j = 0; j < K - 1; j++) for (let i = 0; i + j < K - 1; i++) downs.set(j * K + i, m++);
  /** 변 side의 k번째 토막을 가진 세모의 반쪽 변(그 세모 안의 번호) */
  const rim = (side: number, k: number): number => (side === 0 ? 3 * ups.get(k)! : side === 1 ? 3 * ups.get(k * K + (K - 1 - k))! + 1 : 3 * ups.get((K - 1 - k) * K)! + 2);
  for (let t = 0; t < n; t++) {
    const v = [tri[3 * t]!, tri[3 * t + 1]!, tri[3 * t + 2]!] as const;
    const base = t * per;
    if (dead?.[t]) D!.fill(1, t * K * K, (t + 1) * K * K);
    // 변마다의 조절점 높이
    const ctl = [0, 1, 2].map((s) => {
      const [i, j, e] = [v[s]!, v[(s + 1) % 3]!, 3 * t + s];
      const [d, line] = [z[j]! - z[i]!, off(e)];
      return [z[i]! + (line ? d : slope(i, j)) / 3, z[j]! + (line ? -d : slope(j, i)) / 3] as const;
    });
    const mid = ctl.reduce((s, c) => s + c[0] + c[1], 0) / 4 - (z[v[0]]! + z[v[1]]! + z[v[2]]!) / 6;
    /** 변 위의 높이: 두 세모가 같은 글자까지 같은 값을 갖게, 번호가 작은 점에서 */
    const along = (s: number, k: number): number => {
      const [i, j] = [v[s]!, v[(s + 1) % 3]!];
      const [p, q, c, d, u] = i < j ? [z[i]!, z[j]!, ctl[s]![0], ctl[s]![1], k / K] : [z[j]!, z[i]!, ctl[s]![1], ctl[s]![0], (K - k) / K];
      return u === 0 ? p : u === 1 ? q : off(3 * t + s) ? p + (q - p) * u : p * (1 - u) ** 3 + 3 * c * u * (1 - u) ** 2 + 3 * d * u * u * (1 - u) + q * u ** 3;
    };
    for (let j = 0; j <= K; j++)
      for (let i = 0; i + j <= K; i++) {
        const [q, r] = [i / K, j / K];
        const p = 1 - q - r;
        const at = base + id(i, j);
        X[at] = x[v[0]]! * p + x[v[1]]! * q + x[v[2]]! * r;
        Y[at] = y[v[0]]! * p + y[v[1]]! * q + y[v[2]]! * r;
        Z[at] = j === 0 ? along(0, i) : i + j === K ? along(1, j) : i === 0 ? along(2, K - j)
          : z[v[0]]! * p ** 3 + z[v[1]]! * q ** 3 + z[v[2]]! * r ** 3 + 3 * (ctl[0]![0] * p * p * q + ctl[0]![1] * p * q * q + ctl[1]![0] * q * q * r + ctl[1]![1] * q * r * r + ctl[2]![0] * r * r * p + ctl[2]![1] * r * p * p) + 6 * mid * p * q * r;
      }
    const to = 3 * t * K * K;
    for (const [key, u] of ups) {
      const [i, j] = [key % K, Math.floor(key / K)];
      T.set([base + id(i, j), base + id(i + 1, j), base + id(i, j + 1)], to + 3 * u);
      if (j > 0) W[to + 3 * u] = to + 3 * downs.get((j - 1) * K + i)! + 1;
      if (i + j < K - 1) W[to + 3 * u + 1] = to + 3 * downs.get(j * K + i)! + 2;
      if (i > 0) W[to + 3 * u + 2] = to + 3 * downs.get(j * K + i - 1)!;
    }
    for (const [key, d] of downs) {
      const [i, j] = [key % K, Math.floor(key / K)];
      T.set([base + id(i + 1, j), base + id(i + 1, j + 1), base + id(i, j + 1)], to + 3 * d);
      W[to + 3 * d] = to + 3 * ups.get(j * K + i + 1)! + 2;
      W[to + 3 * d + 1] = to + 3 * ups.get((j + 1) * K + i)!;
      W[to + 3 * d + 2] = to + 3 * ups.get(j * K + i)! + 1;
    }
    for (let s = 0; s < 3; s++) {
      const o = twin[3 * t + s]!;
      if (o >= 0) for (let k = 0; k < K; k++) W[to + rim(s, k)] = 3 * Math.floor(o / 3) * K * K + rim(o % 3, K - 1 - k);
    }
  }
  return { x: X, y: Y, z: Z, tri: T, twin: W, ...(D ? { dead: D } : {}) };
}

/** 등고선을 자리(경계의 안, 빼는 자리의 밖) 안의 토막으로. rings = 그 자리의 변들, inside = 그 점이 자리 안인지 */
export function clipContour(c: Contour, rings: readonly (readonly P2[])[], inside: (p: P2) => boolean): Contour[] {
  const line = c.closed ? [...c.pts, c.pts[0]!] : c.pts;
  const edges = rings.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]!] as const));
  const out: P2[][] = [];
  let run: P2[] | null = null;
  let whole = true;
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1]!, line[i]!];
    const [x0, x1, y0, y1] = [Math.min(p.x, q.x), Math.max(p.x, q.x), Math.min(p.y, q.y), Math.max(p.y, q.y)];
    const at = [0, 1];
    for (const [a, b] of edges) {
      if ((a.x < x0 && b.x < x0) || (a.x > x1 && b.x > x1) || (a.y < y0 && b.y < y0) || (a.y > y1 && b.y > y1)) continue;
      const d = (q.x - p.x) * (b.y - a.y) - (q.y - p.y) * (b.x - a.x);
      if (!d) continue;
      const t = ((a.x - p.x) * (b.y - a.y) - (a.y - p.y) * (b.x - a.x)) / d;
      const u = ((a.x - p.x) * (q.y - p.y) - (a.y - p.y) * (q.x - p.x)) / d;
      if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1) at.push(t);
    }
    at.sort((a, b) => a - b);
    const to = (t: number): P2 => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    for (let k = 1; k < at.length; k++) {
      if (at[k]! - at[k - 1]! < 1e-12) continue;
      if (inside(to((at[k]! + at[k - 1]!) / 2))) {
        if (!run) out.push((run = [to(at[k - 1]!)]));
        run.push(to(at[k]!));
      } else [run, whole] = [null, false];
    }
  }
  if (whole) return [c];
  // 닫힌 선의 처음과 끝이 모두 안이면 이어진 한 토막이다
  const [first, last] = [out[0], out.at(-1)];
  if (c.closed && first && last && first !== last && first[0] && Math.hypot(first[0].x - line[0]!.x, first[0].y - line[0]!.y) < 1e-9 && Math.hypot(last.at(-1)!.x - line[0]!.x, last.at(-1)!.y - line[0]!.y) < 1e-9) out[0] = [...out.pop()!, ...first.slice(1)];
  return out.map((pts) => ({ ...c, pts, closed: false }));
}
