/**
 * 점의 곁에 적은 높이의 글을 읽고 짝짓는다(TERRAIN — 805차). 정한 것이다
 *  - 높이의 글: 12.34 · EL. 12.34 · EL+12.34 · ±0.00. 미터로 본다. 「GL-1.2」처럼 지반에서 잰 것과 12.34 + 5는 높이가 아니다
 *  - 소수점이 없는 글은 읽지 않는다: 점의 번호(12)와 소수점을 빠뜨린 높이(1234)를 가를 길이 없다. 몇 개인지 말한다. 도면의 높이 글이 거의 모두 정수면 정수도 읽는다
 *  - 짝: 글은 점에서 늘 같은 쪽에 놓인다. 가장 많은 글이 함께 갖는 자리를 먼저 알아내고 그 자리에서 벗어난 만큼으로 하나씩 짝짓는다. 흔한 자리가 없으면 가까운 것끼리, 두 점이 거의 같은 거리거나 빈 점이 더 가까우면 정하지 않는다
 */
import type { P2 } from './soup';

export interface HeightWord {
  z: number;
  /** 소수점 아래 자릿수 */
  digits: number;
}
const SAID = /^(?:(?:E\.?\s?L|G\.?\s?H|H|Z|표고|지반고|높이|标高|標高|高程|H\u00d6HE)\s*\.?\s*[:=]?\s*)?([+\-\u2212\u00b1]?\s?\d{1,5}(?:[.,]\d{1,3})?)\s*M?$/;
export function readHeight(text: string): HeightWord | null {
  const m = SAID.exec(text.normalize('NFKC').trim().toUpperCase());
  if (!m) return null;
  const t = m[1]!.replace(/\s/g, '').replace('\u2212', '-').replace('\u00b1', '').replace(',', '.');
  return { z: Number(t), digits: t.includes('.') ? t.length - t.indexOf('.') - 1 : 0 };
}

export interface HeightText {
  /** 글 상자: 왼쪽 아래에서 반시계 */
  ring: readonly P2[];
  h: number;
}
const middle = (l: number[]): number => l.sort((a, b) => a - b)[l.length >> 1] ?? 0;
/** 점마다 글의 번호. 짝이 없으면 -1. unsure = 어느 점의 것인지 모르는 글 */
export function pairHeights(marks: readonly P2[], texts: readonly HeightText[]): { of: number[]; unsure: number[] } {
  const of = marks.map(() => -1);
  if (!marks.length || !texts.length) return { of, unsure: [] };
  const most = texts.reduce((m, t) => Math.max(m, t.h), 0);
  const w = 4 * most;
  const cells = new Map<string, number[]>();
  marks.forEach((p, i) => ((k) => ((l) => (l ? void l.push(i) : void cells.set(k, [i])))(cells.get(k)))(`${Math.floor(p.x / w)},${Math.floor(p.y / w)}`));
  /** 글마다 가까운 점들: 글 상자까지의 거리와, 글의 세 자리(왼쪽 · 가운데 · 오른쪽 아래)에서 본 점의 자리. 글자 높이로 잰 것 */
  const near = texts.map(({ ring, h }) => {
    const [a, b, c, d] = ring as [P2, P2, P2, P2];
    const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const u = { x: (b.x - a.x) / long, y: (b.y - a.y) / long };
    const tall = Math.hypot(d.x - a.x, d.y - a.y);
    const out: { m: number; d: number; at: P2[] }[] = [];
    const [x0, x1] = [Math.min(a.x, b.x, c.x, d.x) - 3 * h, Math.max(a.x, b.x, c.x, d.x) + 3 * h];
    const [y0, y1] = [Math.min(a.y, b.y, c.y, d.y) - 3 * h, Math.max(a.y, b.y, c.y, d.y) + 3 * h];
    for (let i = Math.floor(x0 / w); i <= Math.floor(x1 / w); i++)
      for (let j = Math.floor(y0 / w); j <= Math.floor(y1 / w); j++)
        for (const m of cells.get(`${i},${j}`) ?? []) {
          const p = marks[m]!;
          const [s, v] = [(p.x - a.x) * u.x + (p.y - a.y) * u.y, (p.y - a.y) * u.x - (p.x - a.x) * u.y];
          const gap = Math.hypot(Math.max(0, -s, s - long), Math.max(0, -v, v - tall)) / h;
          if (gap <= 3) out.push({ m, d: gap, at: [0, long / 2, long].map((o) => ({ x: (s - o) / h, y: v / h })) });
        }
    return out.sort((p, q) => p.d - q.d);
  });
  // 흔한 자리: 글마다 둘레의 점을 모두 놓고, 가장 많은 글이 함께 갖는 자리. 가까운 것으로만 보면 촘촘한 점에서 모든 글이 옆 점의 것이 된다. 세 자리(왼쪽 · 가운데 · 오른쪽) 가운데 가장 고른 것
  const usual = [0, 1, 2].map((k) => {
    const votes = new Map<string, P2[]>();
    for (const l of near) for (const p of l) ((q) => ((key) => ((v) => (v ? void v.push(q) : void votes.set(key, [q])))(votes.get(key)))(`${Math.floor(2 * q.x)},${Math.floor(2 * q.y)}`))(p.at[k]!);
    let best = { k, n: 0, c: { x: 0, y: 0 } };
    for (const [key, own] of votes) {
      const [i, j] = key.split(',').map(Number) as [number, number];
      const c = { x: middle(own.map((q) => q.x)), y: middle(own.map((q) => q.y)) };
      let n = 0;
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const q of votes.get(`${a},${b}`) ?? []) if (Math.hypot(q.x - c.x, q.y - c.y) < 0.4) n++;
      if (n > best.n) best = { k, n, c };
    }
    return best;
  }).reduce((m, x) => (x.n > m.n ? x : m));
  const steady = usual.n > 2 && usual.n > 0.5 * texts.length;
  const all = near.flatMap((l, t) => l.map((p) => ({ t, m: p.m, d: steady ? Math.hypot(p.at[usual.k]!.x - usual.c.x, p.at[usual.k]!.y - usual.c.y) : p.d }))).filter((p) => p.d <= (steady ? 1.5 : 3)).sort((a, b) => a.d - b.d);
  const taken = new Set<number>();
  const unsure = new Set<number>();
  for (const p of all) {
    if (taken.has(p.t) || of[p.m]! >= 0) continue;
    // 다른 빈 점이 거의 같은 거리에 있으면 정하지 않는다
    if (all.some((q) => q.t === p.t && q.m !== p.m && of[q.m]! < 0 && q.d - p.d < 0.3)) {
      unsure.add(p.t);
      taken.add(p.t);
      continue;
    }
    of[p.m] = p.t;
    taken.add(p.t);
  }
  // 글을 점마다 다른 쪽에 적은 도면: 빈 점이 더 가깝거나 비슷하게 가까운 글은 어느 것인지 모른다. 거의 모두 같은 쪽이면 그 자리를 믿는다
  if (!(steady && usual.n >= 0.9 * texts.length))
    for (const [m, t] of [...of.entries()]) {
      const mine = t < 0 ? undefined : near[t]!.find((q) => q.m === m);
      if (!mine || !near[t]!.some((q) => q.m !== m && of[q.m]! < 0 && q.d < mine.d + 0.3)) continue;
      of[m] = -1;
      unsure.add(t);
    }
  return { of, unsure: [...unsure] };
}
