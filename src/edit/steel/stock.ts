/**
 * 철골을 정척에서 자르는 가락 수와 자르는 차례(STEELQTY — 832차). 화면을 모른다. 길이는 mm. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이고, 시킬 길이 · 톱날의 폭 · 못 쓰는 끝은 사람이 넣는다
 *  - 한 가락에 드는 것: 토막들의 길이와 그 사이마다의 톱날의 폭이 (시킬 길이 − 못 쓰는 끝)을 넘지 않는 만큼. 토막의 길이는 1 mm로 올린다
 *  - 긴 것부터 넣어 본 어림을, 더 적은 가락에 드는지 뒤져 줄인다. 어떻게 잘라도 더 적을 수 없을 때만 sure다
 *  - 정척보다 긴 것은 따로 준다. 잇기를 켜면 온 가락들과 나머지 하나로 나눈다: 어디서 이어야 하는지는 말하지 않는다
 * 일의 양: 토막의 수 × 가락의 수, 뒤지기는 걸음의 수로 그친다
 */
import { lineLeast } from '../tile/reuse';

export const BARS = [6000, 8000, 9000, 10_000, 12_000] as const;
export interface Piece {
  name: string;
  long: number;
}
export interface Cut {
  /** 한 가락에서 자르는 차례 */
  list: Piece[];
  /** 남는 토막 */
  left: number;
  /** 똑같이 자르는 가락의 수 */
  n: number;
}
export interface Stocked {
  bar: number;
  n: number;
  /** 이보다 적은 가락으로는 자를 수 없다 */
  sure: boolean;
  cuts: Cut[];
  /** 정척보다 길어 넣지 못한 것 */
  over: Piece[];
  /** 이어 쓴 부재의 수와 이음의 수 */
  joined: number;
  joints: number;
  /** 자른 것의 길이의 합. 이 밖은 톱밥과 남는 토막과 못 쓰는 끝이다 */
  used: number;
}
/** 뒤지는 걸음의 한도 */
const STEPS = 60_000;

export function stockOf(pieces: readonly Piece[], bar: number, saw: number, trim: number, splice: boolean): Stocked {
  const room = bar - trim;
  const over: Piece[] = [];
  let [joined, joints] = [0, 0];
  const list = pieces.flatMap((p): Piece[] => {
    const long = Math.ceil(p.long - 1e-3);
    if (long <= 0) return [];
    if (long <= room) return [{ name: p.name, long }];
    if (!splice || room < 1) return (over.push({ name: p.name, long }), []);
    const whole = Math.ceil(long / room) - 1;
    joined++;
    joints += whole;
    return [...Array.from({ length: whole }, () => ({ name: p.name, long: room })), { name: p.name, long: long - whole * room }];
  }).sort((a, b) => b.long - a.long || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const sizes = list.map((p) => p.long + saw);
  const cap = room + saw;
  const least = list.length ? lineLeast(sizes, cap) : 0;
  let bins = fitted(sizes, cap);
  let sure = bins.length <= least;
  while (!sure) {
    const got = search(sizes, cap, bins.length - 1);
    if (got === 'none') sure = true;
    else if (got === 'lost') break;
    else (bins = got), (sure = bins.length <= least);
  }
  const same = new Map<string, Cut>();
  for (const b of bins) {
    const own = b.map((i) => list[i]!);
    const left = Math.max(0, room - own.reduce((n, p) => n + p.long + saw, 0));
    const key = own.map((p) => `${p.name}\n${p.long}`).join('\n');
    const had = same.get(key);
    if (had) had.n++;
    else same.set(key, { list: own, left, n: 1 });
  }
  return { bar, n: bins.length, sure, cuts: [...same.values()], over, joined, joints, used: list.reduce((n, p) => n + p.long, 0) };
}
/** 긴 것부터, 들어가는 가락 가운데 가장 꼭 맞는 데에 */
function fitted(sizes: readonly number[], cap: number): number[][] {
  const bins: { free: number; own: number[] }[] = [];
  sizes.forEach((s, i) => {
    let best: (typeof bins)[number] | null = null;
    for (const b of bins) if (b.free >= s && (!best || b.free < best.free)) best = b;
    if (!best) bins.push((best = { free: cap, own: [] }));
    best.free -= s;
    best.own.push(i);
  });
  return bins.map((b) => b.own);
}
/** n가락에 모두 드는지 뒤진다. none = 들 수 없다, lost = 걸음이 다해 모른다 */
function search(sizes: readonly number[], cap: number, n: number): number[][] | 'none' | 'lost' {
  const free = Array.from({ length: n }, () => cap);
  const own: number[][] = free.map(() => []);
  const rest = [...sizes];
  for (let i = rest.length - 2; i >= 0; i--) rest[i]! += rest[i + 1]!;
  let steps = 0;
  /** 가락마다 못 쓰게 된 몫을 빼고 남은 것에 드는지 */
  const go = (i: number, used: number): boolean | null => {
    if (i === sizes.length) return true;
    if (++steps > STEPS) return null;
    const small = sizes.at(-1)!;
    if (free.reduce((m, f) => m + (f >= small ? f : 0), 0) < rest[i]!) return false;
    const s = sizes[i]!;
    const seen = new Set<number>();
    // 같은 길이가 잇달으면 앞의 것보다 앞 가락에는 넣지 않는다: 같은 답을 되풀이하지 않는다
    const from = i && sizes[i - 1] === s ? own.findIndex((l) => l.at(-1) === i - 1) : 0;
    for (let k = from; k < Math.min(n, used + 1); k++) {
      const f = free[k]!;
      if (f < s || seen.has(f)) continue;
      seen.add(f);
      free[k] = f - s;
      own[k]!.push(i);
      const got = go(i + 1, Math.max(used, k + 1));
      if (got !== false) return got;
      own[k]!.pop();
      free[k] = f;
      // 꼭 맞으면 다른 데에 넣어 볼 까닭이 없다
      if (f === s) break;
    }
    return false;
  };
  const got = sizes.length > 4000 ? null : go(0, 0);
  return got === null ? 'lost' : got ? own : 'none';
}
