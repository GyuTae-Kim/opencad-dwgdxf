/**
 * 자른 조각을 잘라 낸 나머지에서 다시 얻을 때 드는 장수(TILELAYOUT — 820차). 화면을 모른다
 *  - 톱은 곧게 끝까지 지나간다: 조각 하나를 한 귀에서 떼면 나머지는 네모 둘이고, 톱이 지나간 줄마다 날의 폭이 없어진다. ㄱ자 조각의 따낸 귀도 네모 하나로 남는다
 *  - 조각은 돌리지 않는다(무늬의 쪽). 돌려도 된다고 하면 90°만
 *  - 큰 것부터 넣어 보는 어림이라 가장 적은 것이 아닐 수 있다. 어떻게 잘라도 이보다 적을 수 없는 수를 따로 셈해, 둘이 같을 때만 가장 적다고 말한다
 * 일의 양: 조각의 수 × 남은 네모의 수
 */
export interface Bit {
  w: number;
  h: number;
  area: number;
  /** ㄱ자에서 따낸 귀 */
  notch?: { w: number; h: number };
}
export interface Reuse {
  n: number;
  /** 어떻게 잘라도 이보다 적지 않다 */
  least: number;
}
const EPS = 1e-6;
interface Free {
  w: number;
  h: number;
}

/** 폭이 cap인 줄에 담을 때 적어도 드는 줄의 수(마르텔로 · 토트의 L2). 크기마다 날의 폭을 더해 준다 */
export function lineLeast(sizes: readonly number[], cap: number): number {
  const s = [...sizes].sort((a, b) => b - a);
  const sum = [0];
  for (const v of s) sum.push(sum.at(-1)! + v);
  /** v보다 큰 것의 수 */
  const over = (v: number): number => {
    let [a, b] = [0, s.length];
    while (a < b) ((m) => (s[m]! > v + EPS ? (a = m + 1) : (b = m)))((a + b) >> 1);
    return a;
  };
  let best = Math.ceil(sum.at(-1)! / cap - EPS);
  const half = over(cap / 2);
  for (const v of new Set([0, ...s.slice(half)])) {
    const [n1, n3] = [over(cap - v), over(v - 2 * EPS)];
    const n2 = half - Math.min(half, n1);
    const rest = sum[Math.max(n3, half)]! - sum[half]!;
    const room = n2 * cap - (sum[half]! - sum[Math.min(half, n1)]!);
    best = Math.max(best, Math.min(half, n1) + n2 + Math.max(0, Math.ceil((rest - room) / cap - EPS)));
  }
  return best;
}
/** 적어도 드는 장수 */
function leastOf(bits: readonly Bit[], W: number, H: number, kerf: number, turn: boolean): number {
  const area = Math.ceil(bits.reduce((n, b) => n + b.area, 0) / (W * H) - EPS);
  // 따낸 귀에 다른 조각이 들 수 있는 ㄱ자는 네모로 보지 않는다
  const solid = bits.filter((b) => !b.notch);
  if (turn) return Math.max(area, solid.filter((b) => 2 * Math.min(b.w, b.h) + kerf > Math.max(W, H) + EPS).length);
  // 세로로 둘이 들지 못하는 것들은 가로 한 줄에 담는 것과 같다. 그 반대도
  const tall = solid.filter((b) => 2 * b.h + kerf > H + EPS).map((b) => b.w + kerf);
  const wide = solid.filter((b) => 2 * b.w + kerf > W + EPS).map((b) => b.h + kerf);
  return Math.max(area, tall.length ? lineLeast(tall, W + kerf) : 0, wide.length ? lineLeast(wide, H + kerf) : 0);
}
/** 큰 것부터 처음 드는 네모에 */
function packed(bits: readonly Bit[], W: number, H: number, kerf: number, turn: boolean, order: (b: Bit) => number, across: boolean): number {
  const list = [...bits].sort((a, b) => order(b) - order(a) || b.w - a.w || b.h - a.h);
  const least = { w: list.reduce((m, b) => Math.min(m, turn ? Math.min(b.w, b.h) : b.w), Infinity), h: list.reduce((m, b) => Math.min(m, turn ? Math.min(b.w, b.h) : b.h), Infinity) };
  let free: Free[] = [];
  let n = 0;
  const keep = (w: number, h: number, out: Free[]): void => void (w >= least.w - EPS && h >= least.h - EPS && out.push({ w, h }));
  for (const b of list) {
    let best = -1;
    let as: Free = b;
    let waste = Infinity;
    for (const [i, f] of free.entries())
      for (const s of turn ? [b, { w: b.h, h: b.w }] : [b]) {
        if (s.w > f.w + EPS || s.h > f.h + EPS) continue;
        // 짧은 쪽이 꼭 맞는 데부터
        const left = Math.min(f.w - s.w, f.h - s.h);
        if (left < waste - EPS) [best, as, waste] = [i, s, left];
      }
    let f: Free;
    if (best < 0) (n++, (f = { w: W, h: H }), (as = turn && (b.w > W + EPS || b.h > H + EPS) ? { w: b.h, h: b.w } : b));
    else [f] = free.splice(best, 1) as [Free];
    const [rw, rh] = [f.w - as.w - kerf, f.h - as.h - kerf];
    const out: Free[] = [];
    // 먼저 가로로 끝까지 켜면 위의 나머지가 온 폭이고, 세로로 켜면 옆의 나머지가 온 높이다
    if (across) (keep(f.w, rh, out), keep(rw, as.h, out));
    else (keep(rw, f.h, out), keep(as.w, rh, out));
    if (b.notch) ((q) => keep(q.w - kerf, q.h - kerf, out))(as === b ? b.notch : { w: b.notch.h, h: b.notch.w });
    free = free.concat(out);
  }
  return n;
}
/** 조각들에 드는 타일의 장수 */
export function reuseOf(bits: readonly Bit[], W: number, H: number, kerf: number, turn: boolean): Reuse {
  if (!bits.length) return { n: 0, least: 0 };
  const least = leastOf(bits, W, H, kerf, turn);
  let n = Infinity;
  const orders: ((b: Bit) => number)[] = [(b) => b.area, (b) => b.w, (b) => b.h, (b) => Math.max(b.w / W, b.h / H)];
  // 조각이 아주 많으면 넣어 보는 법을 줄인다: 답은 조금 클 수 있고, 가장 적다고 말하지 않을 뿐이다
  for (const order of bits.length > 2000 ? orders.slice(0, 1) : orders)
    for (const across of [true, false]) if (n > least) n = Math.min(n, packed(bits, W, H, kerf, turn, order, across));
  return { n: Math.min(n, bits.length), least };
}
