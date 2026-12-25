/**
 * 앞 묶음과 뒤 묶음의 도면을 이름으로 짝짓기(791차). 화면과 파일을 모른다. AutoCAD에 같은 기능이 없어 모두 정한 것이다.
 *  1. 이름이 같은 것(대소문자 무시). 여러 폴더에 같은 이름이 있으면 안쪽 폴더가 많이 같은 것부터
 *  2. 남은 것은 판 번호 · 날짜 · 사본 표시를 뗀 이름이 같은 것(edit/util/filestem.ts). 짐작이다. 여럿이면 저마다 가장 나중 판끼리 짝짓는다
 *  3. 그래도 남은 것은 표제란의 도면 번호가 같은 것(797차). 이것도 짐작이다
 * 짝이 없는 것은 새로 생긴 도면이거나 지워진 도면이다. 짐작한 짝은 그렇다고 말하고 사람이 바꾼다
 */
import { stemsOf } from '../util/filestem';

export interface Named {
  name: string;
  /** 폴더('a/b'). 없으면 빈 글 */
  folder: string;
}

/** 짝을 어떻게 알았는지. stem = 판 표시만 다르다, many = 그런 이름이 여럿이라 가장 나중 것을 골랐다, place = 같은 이름이 여럿인데 폴더로 정할 수 없었다, number = 도면 번호가 같다 */
export type Guess = 'stem' | 'many' | 'place' | 'number';
export interface Paired {
  /** 묶음에서의 번호. 없으면 −1 */
  before: number;
  after: number;
  guess?: Guess;
}

const folders = (f: string): string[] => f.normalize('NFKC').toLowerCase().split('/').filter(Boolean).reverse();
/** 안쪽부터 같은 폴더의 수 */
function near(a: Named, b: Named): number {
  const [x, y] = [folders(a.folder), folders(b.folder)];
  let n = 0;
  while (n < x.length && n < y.length && x[n] === y[n]) n++;
  return n;
}

/** 이름의 숫자를 수로 견준다: R2 < R10 */
const order = new Intl.Collator('en', { numeric: true });

function bucket<T>(list: readonly T[], key: (x: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x);
    const had = out.get(k);
    if (had) had.push(x);
    else out.set(k, [x]);
  }
  return out;
}

/** 뒤 묶음의 차례대로, 그 뒤에 지워진 도면을 앞 묶음의 차례대로 */
export function pairFiles(before: readonly Named[], after: readonly Named[]): Paired[] {
  const mate = new Map<number, { b: number; guess?: Guess }>();
  const used = new Set<number>();
  const join = (b: number, a: number, guess?: Guess): void => {
    mate.set(a, { b, ...(guess ? { guess } : {}) });
    used.add(b);
  };
  const plain = (n: Named): string => n.name.normalize('NFKC').trim().toLowerCase();
  const left = { before: before.map((_, i) => i), after: after.map((_, i) => i) };
  // 같은 이름: 폴더가 많이 같은 짝부터. 일의 양은 같은 이름의 수의 제곱이다
  const names = bucket(left.before, (i) => plain(before[i]!));
  for (const [k, as] of bucket(left.after, (i) => plain(after[i]!))) {
    const bs = names.get(k) ?? [];
    const depth = as.map((a) => bs.map((b) => near(before[b]!, after[a]!)));
    const all = as.flatMap((a, i) => bs.map((b, j) => ({ a, b, i, j, n: depth[i]![j]! }))).sort((x, y) => y.n - x.n || x.i - y.i || x.j - y.j);
    for (const { a, b, i, j, n } of all) {
      if (used.has(b) || mate.has(a)) continue;
      // 똑같이 가까운 다른 짝이 남아 있으면 어느 것인지 모른다
      const torn = bs.some((o, x) => x !== j && depth[i]![x] === n && !used.has(o)) || as.some((o, x) => x !== i && depth[x]![j] === n && !mate.has(o));
      join(b, a, torn ? 'place' : undefined);
    }
  }
  // 날짜처럼 생긴 도면 번호는 함께 온 이름들로 가린다(짝을 찾은 것도 함께 본다)
  const stem = stemsOf([before.map((n) => n.name), after.map((n) => n.name)]);
  const stems = bucket(left.before.filter((i) => !used.has(i) && stem(before[i]!.name)), (i) => stem(before[i]!.name));
  for (const [k, as] of bucket(left.after.filter((i) => !mate.has(i) && stem(after[i]!.name)), (i) => stem(after[i]!.name))) {
    const bs = stems.get(k) ?? [];
    if (bs.length === 1 && as.length === 1) {
      join(bs[0]!, as[0]!, 'stem');
      continue;
    }
    // 폴더마다 하나씩이면 폴더로, 아니면 가장 나중 판끼리
    const late = (list: readonly Named[]) => (x: number, y: number): number => order.compare(list[y]!.name, list[x]!.name) || x - y;
    const [p, q] = [[...bs].sort(late(before)), [...as].sort(late(after))];
    for (const a of q) {
      const free = p.filter((b) => !used.has(b));
      if (!free.length) break;
      const top = free.reduce((m, b) => Math.max(m, near(before[b]!, after[a]!)), 0);
      const same = free.filter((b) => near(before[b]!, after[a]!) === top);
      join(same[0]!, a, same.length > 1 || as.length > 1 ? 'many' : 'stem');
    }
  }
  return [...after.map((_, a): Paired => ({ before: mate.get(a)?.b ?? -1, after: a, ...(mate.get(a)?.guess ? { guess: mate.get(a)!.guess! } : {}) })), ...left.before.filter((b) => !used.has(b)).map((b): Paired => ({ before: b, after: -1 }))];
}

/** 번호를 견주는 글: 빈칸과 대소문자, 전각은 보지 않는다 */
export const numberKey = (no: string): string => no.normalize('NFKC').replace(/\s+/g, '').toUpperCase();

/**
 * 도면 번호가 같은 것끼리 [앞, 뒤]의 차례. 항목마다 번호가 여럿일 수 있다(도면 여러 장이 든 파일): 가장 많이 겹치는 것이 서로에게 하나뿐이고, 적은 쪽의 반 넘게 겹칠 때만
 * 짝이다. 두 파일에 다 있는 번호처럼 어느 것인지 모르면 짝짓지 않는다. 일의 양: 번호마다 그 번호가 든 앞뒤 항목의 수의 곱
 */
export function pairNumbers(before: readonly (readonly string[])[], after: readonly (readonly string[])[]): [number, number][] {
  const [olds, news] = [before, after].map((l) => l.map((n) => new Set(n.map(numberKey).filter(Boolean)))) as [Set<string>[], Set<string>[]];
  const home = new Map<string, number[]>();
  olds.forEach((set, i) => set.forEach((n) => home.set(n, [...(home.get(n) ?? []), i])));
  const shared = new Map<string, number>();
  news.forEach((set, a) => set.forEach((n) => home.get(n)?.forEach((b) => shared.set(`${b} ${a}`, (shared.get(`${b} ${a}`) ?? 0) + 1))));
  const list = [...shared].map(([k, n]) => ((p) => ({ b: p[0]!, a: p[1]!, n }))(k.split(' ').map(Number))).filter(({ b, a, n }) => n * 2 > Math.min(olds[b]!.size, news[a]!.size));
  const top = (side: 'a' | 'b'): Map<number, { n: number; times: number }> => {
    const out = new Map<number, { n: number; times: number }>();
    for (const x of list) {
      const had = out.get(x[side]);
      if (!had || x.n > had.n) out.set(x[side], { n: x.n, times: 1 });
      else if (x.n === had.n) had.times++;
    }
    return out;
  };
  const [ta, tb] = [top('a'), top('b')];
  const only = (t: { n: number; times: number }, n: number): boolean => t.n === n && t.times === 1;
  return list.filter(({ b, a, n }) => only(ta.get(a)!, n) && only(tb.get(b)!, n)).map(({ b, a }) => [b, a]);
}
