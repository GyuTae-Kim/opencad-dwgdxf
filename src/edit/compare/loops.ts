/**
 * 시작점과 방향이 달라도 같은 정점 줄·고리를 맞추기(도면 비교).
 *
 * 닫힌 폴리선은 어느 정점에서 어느 쪽으로 돌며 그려도, 열린 폴리선은 어느 끝에서 그려도 같은 그림이다. 거꾸로 돌면 구간의 볼록은 부호가
 * 바뀌고 시작 폭과 끝 폭이 바뀐다. 열린 줄의 마지막 정점에 남은 볼록과 폭은 그려지지 않으므로 보지 않는다.
 */
import { ToleranceGrid } from './grid';

/** 정점 하나의 칸 수: x, y, 볼록, 시작 폭, 끝 폭(볼록·폭은 그 정점에서 다음 정점까지의 구간) */
export const LOOP_STRIDE = 5;

export interface Loop {
  closed: boolean;
  /** [x, y, 볼록, 시작 폭, 끝 폭, …] */
  v: number[];
}

/** 두 수가 허용 오차 안인지(부동소수점 반올림 몇 단계는 봐준다) */
export function near(a: number, b: number, tol: number): boolean {
  if (a === b) return true;
  if (a !== a) return b !== b;
  return Math.abs(a - b) <= tol + 4 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b));
}

/** a의 정점 i0이 b의 정점 j0과 만나게 놓고 dir(1 같은 방향, -1 거꾸로)로 모두 맞는지 */
function fits(a: Loop, b: Loop, n: number, i0: number, j0: number, dir: 1 | -1, tol: number): boolean {
  const A = a.v;
  const B = b.v;
  const S = LOOP_STRIDE;
  const segs = a.closed ? n : n - 1;
  for (let k = 0; k < n; k++) {
    const i = ((i0 + k) % n) * S;
    const jv = (j0 + dir * k + n) % n;
    const j = jv * S;
    if (!near(A[i]!, B[j]!, tol) || !near(A[i + 1]!, B[j + 1]!, tol)) return false;
    if (k >= segs) continue;
    if (dir > 0) {
      if (!near(A[i + 2]!, B[j + 2]!, tol) || !near(A[i + 3]!, B[j + 3]!, tol) || !near(A[i + 4]!, B[j + 4]!, tol)) return false;
    } else {
      // 거꾸로: a의 이 구간은 b에서 앞 정점이 가진 구간을 거슬러 간 것
      const p = ((jv - 1 + n) % n) * S;
      if (!near(A[i + 2]!, -B[p + 2]!, tol) || !near(A[i + 3]!, B[p + 4]!, tol) || !near(A[i + 4]!, B[p + 3]!, tol)) return false;
    }
  }
  return true;
}

/** 두 정점 줄이 허용 오차 안에서 같은 그림인지 */
export function nearLoop(a: Loop, b: Loop, tol: number): boolean {
  const n = a.v.length / LOOP_STRIDE;
  if (a.closed !== b.closed || a.v.length !== b.v.length) return false;
  if (!n) return true;
  if (fits(a, b, n, 0, 0, 1, tol)) return true;
  if (!a.closed) return fits(a, b, n, 0, n - 1, -1, tol);
  const i0 = rarest(a, b, n, tol);
  if (i0 < 0) return false;
  const x = a.v[i0 * LOOP_STRIDE]!;
  const y = a.v[i0 * LOOP_STRIDE + 1]!;
  for (let j = 0; j < n; j++) {
    if (!near(x, b.v[j * LOOP_STRIDE]!, tol) || !near(y, b.v[j * LOOP_STRIDE + 1]!, tol)) continue;
    if (fits(a, b, n, i0, j, 1, tol) || fits(a, b, n, i0, j, -1, tol)) return true;
  }
  return false;
}

/**
 * a의 정점 가운데 b에서 만날 자리가 가장 적은 것(없으면 -1 — 그 정점이 b에 없으니 다른 고리).
 * 같은 점이 잇달아 많이 든 고리에서도 맞춰 볼 시작점이 적게 남아 정점 수의 제곱으로 늘지 않게 한다.
 */
function rarest(a: Loop, b: Loop, n: number, tol: number): number {
  let scale = 0;
  for (const l of [a, b])
    for (let i = 0; i < n * LOOP_STRIDE; i += LOOP_STRIDE) {
      const m = Math.max(Math.abs(l.v[i]!), Math.abs(l.v[i + 1]!));
      if (m > scale && m < Infinity) scale = m;
    }
  const grid = new ToleranceGrid(tol, scale);
  const count = new Map<string, number>();
  for (let j = 0; j < n; j++) {
    const k = `${grid.cellOf(b.v[j * LOOP_STRIDE]!)},${grid.cellOf(b.v[j * LOOP_STRIDE + 1]!)}`;
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  let best = -1;
  let least = Infinity;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (const cx of grid.cellsNear(a.v[i * LOOP_STRIDE]!)) for (const cy of grid.cellsNear(a.v[i * LOOP_STRIDE + 1]!)) c += count.get(`${cx},${cy}`) ?? 0;
    if (!c) return -1;
    if (c < least) {
      least = c;
      best = i;
    }
  }
  return best;
}
