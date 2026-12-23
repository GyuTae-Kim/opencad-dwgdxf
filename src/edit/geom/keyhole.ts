/**
 * 반전한 자르기 경계(안쪽을 가린다)를 보통 경계 하나로 적는 꼴(763차): 그림을 두르는 네모 → 다리 → 경계를 거꾸로 한 바퀴 → 다리.
 * 도려낸 자리의 넓이가 빠지므로 홀짝으로 세든 감은 수로 세든 같은 답이고, 자르기 반전을 모르는 프로그램도 바르게 자른다.
 * 점은 [x, y, …]
 */

/** 반전한 경계 hole을, 점들 around(그림의 범위)를 두르고 그 안쪽을 도려낸 다각형으로. room = 두른 네모의 여유(범위 크기의 배수) */
export function keyhole(hole: readonly number[], around: readonly number[], room = 0.01): number[] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const pts of [hole, around])
    for (let i = 0; i + 1 < pts.length; i += 2) {
      x0 = Math.min(x0, pts[i]!);
      x1 = Math.max(x1, pts[i]!);
      y0 = Math.min(y0, pts[i + 1]!);
      y1 = Math.max(y1, pts[i + 1]!);
    }
  const d = (x1 - x0 + y1 - y0) * room || 1;
  [x0, y0, x1, y1] = [x0 - d, y0 - d, x1 + d, y1 + d];
  let area = 0;
  const n = hole.length;
  const [hx, hy] = hole as [number, number];
  for (let i = 0; i < n; i += 2) area += (hole[i]! - hx) * (hole[(i + 3) % n]! - hy) - (hole[(i + 2) % n]! - hx) * (hole[i + 1]! - hy);
  const out = [x0, y0, x1, y0, x1, y1, x0, y1, x0, y0];
  for (let i = 0; i <= n; i += 2) {
    const j = area > 0 ? (n - i) % n : i % n;
    out.push(hole[j]!, hole[j + 1]!);
  }
  return out;
}

/** keyhole 꼴이면 도려낸 경계, 아니면 null */
export function keyholeInner(p: readonly number[]): number[] | null {
  const n = p.length;
  // 네모 네 점 + 처음 점 + 경계 셋 이상 + 경계의 처음 점
  if (n < 18 || p[8] !== p[0] || p[9] !== p[1] || p[n - 2] !== p[10] || p[n - 1] !== p[11]) return null;
  const [x0, y0, x1, y1] = [p[0]!, p[1]!, p[4]!, p[5]!];
  if (p[2] !== x1 || p[3] !== y0 || p[6] !== x0 || p[7] !== y1 || !(x0 < x1 && y0 < y1)) return null;
  const hole = p.slice(10, n - 2);
  return hole.every((v, i) => (i & 1 ? v > y0 && v < y1 : v > x0 && v < x1)) ? hole : null;
}
