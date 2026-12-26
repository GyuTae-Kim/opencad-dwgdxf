/**
 * 수만 다른 글 옮기기(두 말 도면 WORDSET — 807차): 「두께 100 단열재」를 「100 thk insulation」으로 옮겼으면 「두께 50 단열재」는 「50 thk insulation」이다. 정한 규칙이다
 *  - 옮긴 글의 수가 모두 원문에 있을 때만 쓴다. 원문에 없는 수를 적은 짝(10 mm를 3/8"로)은 셈을 알 수 없다
 *  - 원문에서 옮긴 글로 가지 않은 수(1층 → First floor)는 같을 때만 쓴다. 같은 수가 두 번 있던 짝은 새 글에서도 둘이 같을 때만 쓴다
 *  - 영어의 차례수(3RD → 2ND)는 새 수에 맞춘다
 */
const SPLIT = /(\{\d+>|<\d+\}|\{\d+\})|\d+(?:[.,]\d+)*/g;
interface Cut {
  shape: string;
  nums: string[];
}
/** 수를 뺀 꼴과 수들. 서식의 표시에 든 수는 표시다 */
function cut(s: string): Cut {
  const nums: string[] = [];
  const shape = s.replace(SPLIT, (m, mark?: string) => (mark ? m : (nums.push(m), '\u0000')));
  return { shape, nums };
}
const ordinal = (n: string): string => ((t, u) => (t > 10 && t < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][u] ?? 'th')))(Number(n) % 100, Number(n) % 10);

/** 짝들로 아직 옮기지 않은 글을 옮기는 함수. 쓸 짝이 없거나 짝끼리 답이 다르면 null */
export function numberFill(pairs: readonly (readonly [string, string])[]): (source: string) => string | null {
  const by = new Map<string, { from: string[]; to: Cut }[]>();
  for (const [a, b] of pairs) {
    const [from, to] = [cut(a), cut(b)];
    if (!from.nums.length || !to.nums.every((n) => from.nums.includes(n))) continue;
    const had = by.get(from.shape);
    if (had) had.push({ from: from.nums, to });
    else by.set(from.shape, [{ from: from.nums, to }]);
  }
  return (source) => {
    const { shape, nums } = cut(source);
    const out = new Set<string>();
    for (const { from, to } of by.get(shape) ?? []) {
      const now = new Map<string, string>();
      if (!from.every((n, i) => ((had) => (had === undefined ? (now.set(n, nums[i]!), true) : had === nums[i]))(now.get(n)))) continue;
      if (from.some((n, i) => n !== nums[i] && !to.nums.includes(n))) continue;
      let k = 0;
      const text = to.shape.replace(/\u0000/g, () => now.get(to.nums[k++]!)!);
      out.add(text.replace(/(\d+)([A-Za-z]*)/g, (all, n: string, end: string) => (/^(?:st|nd|rd|th)$/i.test(end) ? n + ((o) => (end === end.toUpperCase() ? o.toUpperCase() : o))(ordinal(n)) : all)));
    }
    return out.size === 1 ? [...out][0]! : null;
  };
}
