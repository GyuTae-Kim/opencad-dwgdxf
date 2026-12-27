/**
 * 철근의 개수 · 길이 · 무게 · 정척(REBAR — 813차). 길이는 모두 mm. 규칙은 정한 것이다
 *  - 범위를 간격으로 나눈 칸에 끝을 더한다: 양 끝에 모두 놓이면 칸 + 1, 한쪽이면 칸, 양 끝을 비우면 칸 − 1. 나누어떨어지지 않으면 올린다(간격이 넣은 것보다 넓어지지 않게). 버리는 것도 고를 수 있다
 *  - 정척보다 긴 철근은 이음 길이만큼 겹쳐 잇는다: 토막마다 정척이고 마지막이 나머지다. 이음의 수는 토막의 수보다 하나 적다
 *  - 정척에서 자르기는 긴 것부터 남은 자리에 채운 답이다. 더 적게 드는 자르기가 있을 수 있어 가장 적어도 드는 수를 함께 낸다. 톱날의 폭은 셈하지 않는다
 *  - 구부리며 늘어나는 만큼(벤딩 디덕션)은 빼지 않는다
 */

/** 단위 무게(kg/m). D10 ~ D41은 KS D 3504의 값으로 적힌 표를 읽은 것이고, D6 · D8 · D51은 읽지 못해 공칭 지름(6.35 · 7.94 · 50.8 mm)에서 셈했다 */
const UNIT: Record<number, number> = { 6: 0.249, 8: 0.389, 10: 0.56, 13: 0.995, 16: 1.56, 19: 2.25, 22: 3.04, 25: 3.98, 29: 5.04, 32: 6.23, 35: 7.51, 38: 8.95, 41: 10.5, 51: 15.9 };
/** 원형철근은 지름에서 셈한다(7,850 kg/m³) */
export const unitOf = (grade: string, d: number): number => (grade !== '\u03c6' && UNIT[d]) || Math.round(((Math.PI * d * d) / 4) * 7.85) / 1000;

export type Ends = 'both' | 'one' | 'none';
/** 이만큼(mm) 모자라거나 넘는 것은 나누어떨어진 것으로 본다 */
const SLACK = 0.5;

/** 범위 하나에 놓이는 자리의 수. inset = 양 끝에서 저마다 빼는 길이. 빼고 남는 것이 없으면 null */
export function countOf(range: number, gap: number, ends: Ends, up: boolean, inset: number): number | null {
  const r = range - 2 * inset;
  if (!(r > -SLACK) || !(gap > 0)) return null;
  const bays = Math.max(0, up ? Math.ceil((r - SLACK) / gap) : Math.floor((r + SLACK) / gap));
  return Math.max(0, bays + (ends === 'both' ? 1 : ends === 'one' ? 0 : -1));
}

/** 한 가닥을 이루는 토막들. 정척을 정하지 않았거나 넘지 않으면 하나. 이음 길이를 몰라 나눌 수 없으면 null */
export function piecesOf(long: number, stock: number, lap: number | null): number[] | null {
  if (!(stock > 0) || long <= stock + SLACK) return [long];
  if (lap === null || lap < 0 || lap >= stock) return null;
  const p = Math.ceil((long - lap - SLACK) / (stock - lap));
  return [...Array.from({ length: p - 1 }, () => stock), long + (p - 1) * lap - (p - 1) * stock];
}

export interface Cut {
  /** 같은 꼴로 자르는 정척의 수, 자르는 토막들, 남는 길이 */
  n: number;
  cuts: { long: number; n: number }[];
  left: number;
}
export interface Stock {
  sticks: number;
  /** 가장 적어도 이만큼은 든다 */
  least: number;
  left: number;
  plans: Cut[];
}
/** 정척에서 자르기. 일의 양: 길이의 가짓수의 제곱 × 자르는 꼴의 수(개수와 상관없다) */
export function packOf(list: readonly { long: number; n: number }[], stock: number): Stock | null {
  const by = new Map<number, number>();
  for (const { long, n } of list) if (n > 0 && long > 0) ((k) => by.set(k, (by.get(k) ?? 0) + n))(Math.round(long * 10) / 10);
  const left = [...by].map(([long, n]) => ({ long, n })).sort((a, b) => b.long - a.long);
  if (!(stock > 0) || !left.length || left[0]!.long > stock + SLACK) return null;
  const all = left.reduce((s, x) => s + x.long * x.n, 0);
  const plans: Cut[] = [];
  let sticks = 0;
  for (let first = 0; first < left.length; ) {
    let room = stock + SLACK;
    const cuts: Cut['cuts'] = [];
    let times = Infinity;
    for (let i = first; i < left.length; i++) {
      const x = left[i]!;
      const n = Math.min(x.n, Math.floor(room / x.long));
      if (n < 1) continue;
      cuts.push({ long: x.long, n });
      room -= n * x.long;
      times = Math.min(times, Math.floor(x.n / n));
    }
    for (const c of cuts) left.find((x) => x.long === c.long)!.n -= c.n * times;
    plans.push({ n: times, cuts, left: Math.max(0, room - SLACK) });
    sticks += times;
    while (first < left.length && !left[first]!.n) first++;
  }
  // 두 토막이 한 정척에 들 수 없는 것의 수로도 견준다
  const half = [...by].reduce((s, [long, n]) => s + (2 * long > stock + SLACK ? n : 0), 0);
  return { sticks, least: Math.max(half, Math.ceil(all / (stock + SLACK) - 1e-9)), left: Math.max(0, sticks * stock - all), plans };
}

/** 한 줄 위의 범위들에서 겹치거나 맞닿은 것을 합친다. 맞닿은 데의 한 가닥을 두 번 세지 않는다 */
export function joinRanges(list: readonly (readonly [number, number])[], tol = 1): { ranges: [number, number][]; lapped: boolean; met: boolean } {
  const out: [number, number][] = [];
  let [lapped, met] = [false, false];
  for (const [a, b] of [...list].sort((p, q) => p[0] - q[0])) {
    const last = out.at(-1);
    if (!last || a > last[1] + tol) out.push([a, b]);
    else {
      if (a < last[1] - tol) lapped = true;
      else met = true;
      last[1] = Math.max(last[1], b);
    }
  }
  return { ranges: out, lapped, met };
}
