/** 이어진 선 위에 값을 적는 자리(등고선 805차에서 옮김 — 같은 밝기의 선 826차와 함께 쓴다) */
import type { P2 } from '../edit/ground/soup';

/** 등고선의 높이 글을 놓을 자리: 굵은 선마다 every(m)에 하나쯤, 곧은 데에. 다른 글과 겹치지 않게 */
export function labelSpots(lines: readonly { pts: readonly P2[]; z: number; closed: boolean }[], h: number, width: (z: number) => number, every: number): { at: P2; turn: number; z: number }[] {
  const out: { at: P2; turn: number; z: number; r: number }[] = [];
  for (const { pts, z, closed } of [...lines].sort((a, b) => b.pts.length - a.pts.length)) {
    const line = closed ? [...pts, pts[0]!] : pts;
    const s = [0];
    for (let i = 1; i < line.length; i++) s.push(s[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y));
    const long = s.at(-1)!;
    const w = width(z);
    if (long < 2.5 * w) continue;
    const at = (d: number): P2 => {
      let [lo, hi] = [0, line.length - 1];
      while (hi - lo > 1) ((m) => (s[m]! <= d ? (lo = m) : (hi = m)))((lo + hi) >> 1);
      const t = (d - s[lo]!) / (s[hi]! - s[lo]! || 1);
      return { x: line[lo]!.x + (line[hi]!.x - line[lo]!.x) * t, y: line[lo]!.y + (line[hi]!.y - line[lo]!.y) * t };
    };
    const n = Math.max(1, Math.round(long / every));
    for (let k = 0; k < n; k++) {
      // 제 몫의 구간에서 가장 곧은 데
      let best: { p: P2; turn: number; bend: number } | null = null;
      for (let j = 1; j < 8; j++) {
        const d = (long * (k + j / 8)) / n;
        if (d < 0.7 * w || d > long - 0.7 * w) continue;
        const [a, m, b] = [at(d - w / 2), at(d), at(d + w / 2)];
        const chord = Math.hypot(b.x - a.x, b.y - a.y);
        const bend = 1 - chord / w + Math.abs((b.x - a.x) * (m.y - a.y) - (b.y - a.y) * (m.x - a.x)) / Math.max(1e-9, chord * w);
        if (out.some((o) => Math.hypot(o.at.x - m.x, o.at.y - m.y) < o.r + w / 2 + h)) continue;
        if (!best || bend < best.bend - 1e-6) best = { p: m, turn: Math.atan2(b.y - a.y, b.x - a.x), bend };
      }
      if (best) out.push({ at: best.p, turn: best.turn, z, r: w / 2 });
    }
  }
  return out.map(({ at, turn, z }) => ({ at, turn, z }));
}

/** 글을 거꾸로 읽지 않게: 가로축에서 잰 각을 -90° ~ 90°로 */
export const upright = (a: number, axis: number): number => {
  let d = a - axis;
  while (d > Math.PI / 2 + 1e-9) d -= Math.PI;
  while (d <= -Math.PI / 2 + 1e-9) d += Math.PI;
  return axis + d;
};
