/**
 * 끝없는 선(구성선 XLINE · 광선 RAY)의 셈(767차). 도면의 범위에 들지 않아 객체 상자가 없으므로, 고르기 · 스냅 · 강조는 지금 보는 네모로 잘라 쓴다.
 * 선 하나 = [x, y, dx, dy, 광선이면 1]. 방향의 길이는 1이 아니어도 된다
 */
import type { DisplayList } from '../render/displaylist';

/** 선 하나의 수 */
export const ENDLESS = 5;

/** [minX, minY, maxX, maxY] */
export type Rect = readonly [number, number, number, number];

/** 장면(표시 목록)의 끝없는 선과 그 객체 */
export type EndlessLines = Pick<DisplayList, 'xlines' | 'xlineHandles' | 'xlineOrd'>;

/** 표시 목록의 끝없는 선. shown을 주면 그 스타일이 보이는 것만, handle을 주면 그 객체의 것만 */
export function endlessOf(dl: EndlessLines, shown?: (style: number) => boolean, handle?: string): number[] {
  const out: number[] = [];
  const x = dl.xlines;
  for (let i = 0, k = 0; k + 6 < x.length; i++, k += 7) if ((handle === undefined || dl.xlineHandles[i] === handle) && (!shown || shown(x[k + 6]!))) out.push(x[k]!, x[k + 1]!, x[k + 2]!, x[k + 3]!, x[k + 4]!);
  return out;
}

/** l의 o번째 수부터 적힌 선이 네모를 지나는 토막 [x0, y0, x1, y1]. 지나지 않으면 null */
export function cutEndless(l: ArrayLike<number>, o: number, r: Rect): [number, number, number, number] | null {
  const x = l[o]!;
  const y = l[o + 1]!;
  const dx = l[o + 2]!;
  const dy = l[o + 3]!;
  let t0 = l[o + 4] ? 0 : -Infinity;
  let t1 = Infinity;
  for (const [p, d, lo, hi] of [
    [x, dx, r[0], r[2]],
    [y, dy, r[1], r[3]],
  ] as const) {
    if (!d) {
      if (!(p >= lo && p <= hi)) return null;
      continue;
    }
    const a = (lo - p) / d;
    const b = (hi - p) / d;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  return t0 <= t1 && Number.isFinite(t0) && Number.isFinite(t1) ? [x + dx * t0, y + dy * t0, x + dx * t1, y + dy * t1] : null;
}

/** 네모를 지나는 토막들. 가장자리에 걸친 선도 놓치지 않게 둘레를 반만큼 넓혀 자른다 */
export function endlessIn(l: readonly number[], r: Rect): number[] {
  const m = Math.max(r[2] - r[0], r[3] - r[1]) / 2;
  const wide: Rect = [r[0] - m, r[1] - m, r[2] + m, r[3] + m];
  const out: number[] = [];
  for (let o = 0; o < l.length; o += ENDLESS) {
    const s = cutEndless(l, o, wide);
    if (s) out.push(s[0], s[1], s[2], s[3]);
  }
  return out;
}

/** 점에서 가장 가까운 끝없는 선까지 */
export function endlessDistance(l: readonly number[], x: number, y: number): number {
  let best = Infinity;
  for (let o = 0; o < l.length; o += ENDLESS) {
    const dx = l[o + 2]!;
    const dy = l[o + 3]!;
    const vx = x - l[o]!;
    const vy = y - l[o + 1]!;
    const n = Math.hypot(dx, dy);
    const behind = l[o + 4] && vx * dx + vy * dy < 0;
    best = Math.min(best, behind || !n ? Math.hypot(vx, vy) : Math.abs(vx * dy - vy * dx) / n);
  }
  return best;
}

/** 2D 아핀 [a, b, c, d, e, f]로 옮긴 끝없는 선 */
export function moveEndless(l: readonly number[], m: readonly number[]): number[] {
  const out = l.slice();
  for (let o = 0; o < l.length; o += ENDLESS) {
    const [x, y, dx, dy] = [l[o]!, l[o + 1]!, l[o + 2]!, l[o + 3]!];
    out[o] = m[0]! * x + m[2]! * y + m[4]!;
    out[o + 1] = m[1]! * x + m[3]! * y + m[5]!;
    out[o + 2] = m[0]! * dx + m[2]! * dy;
    out[o + 3] = m[1]! * dx + m[3]! * dy;
  }
  return out;
}
