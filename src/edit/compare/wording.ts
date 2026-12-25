/**
 * 두 글이 같은 글을 고친 것으로 볼 만한지(도면 비교의 바뀐 것 목록 — 795차). 자리도 글도 달라진 문자를 짝지을 때 쓴다. 규칙은 모두 정한 것이다
 */

/** 이만큼 넘게 같아야 같은 글을 고친 것이다: 고친 글자의 수를 긴 쪽의 길이로 나눈 것 */
const ALIKE = 0.6;
/** 이보다 긴 글은 낱말끼리 견준다. 글자의 수의 제곱으로 느는 일을 막는다 */
const LONG = 200;

const tidy = (s: string): string => s.replace(/\s+/g, ' ').trim().toUpperCase();
/** 수를 가린 글: 방 번호나 두께처럼 수만 다른 글끼리 같다 */
export const maskOf = (s: string): string => tidy(s).replace(/\d+/g, '#');
/** 글에 적힌 수들 */
export const numbersIn = (s: string): string => (s.match(/\d+/g) ?? []).join();

/** 바꾸고 넣고 뺀 것의 수. most를 넘으면 Infinity. 일의 양은 두 길이의 곱 */
function edits<T>(x: readonly T[], y: readonly T[], most: number): number {
  if (Math.abs(x.length - y.length) > most) return Infinity;
  let row = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    let low = i;
    for (let j = 1; j <= y.length; j++) {
      const v = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1));
      next.push(v);
      if (v < low) low = v;
    }
    if (low > most) return Infinity;
    row = next;
  }
  return row[y.length]!;
}

/** 같은 글을 고친 것으로 볼 만한지: 거의 같거나, 한쪽이 다른 쪽에 덧붙인 것(「거실」 → 「거실 (확장)」) */
export function alike(a: string, b: string): boolean {
  const [x, y] = [tidy(a), tidy(b)];
  if (!x || !y) return false;
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  if (short.length > 1 && (long.startsWith(`${short} `) || long.startsWith(`${short}(`) || long.endsWith(` ${short}`))) return true;
  const [p, q] = long.length > LONG ? [x.split(' '), y.split(' ')] : [[...x], [...y]];
  const n = Math.max(p.length, q.length);
  return edits(p, q, Math.floor(n * (1 - ALIKE))) <= n * (1 - ALIKE);
}
