/**
 * 배근의 글 읽기(REBAR — 813차): 「D13@200」 · 「HD16@150」 · 「4-D22」 · 「2-D10@200」 · 「D10@150(T&B)」 · 「φ9@200」 · 「13φ@200」 · 「L=3500」. 간격은 늘 mm다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 지름은 이형철근의 부르는 지름만. 개수나 간격이 없는 「D25」는 관의 지름일 수 있어 읽지 않는다
 *  - 앞의 수는 간격이 있으면 한 자리에 놓이는 가닥이고, 없으면 모두의 개수다
 *  - 「D13+D10@200」 · 「HD10+13@200」은 적힌 간격마다 두 지름이 번갈아 놓인다(814차): 저마다 간격의 두 배다. 철근 둘로 읽고, turn이 그 가운데 몇째인지다. +가 아닌 부호로 이었으면 「교대」 · 「ALT」가 있을 때만
 *  - 그 밖에 지름이나 간격이 둘 이상이면(「D10@100/200」 · 「D13@200+D10@200」) 어느 것이 몇 가닥인지 글만으로 모른다. 고르지 않고 그렇다고 말한다
 */

/** 이형철근의 부르는 지름 */
export const SIZES = [6, 8, 10, 13, 16, 19, 22, 25, 29, 32, 35, 38, 41, 51] as const;

export interface Said {
  /** 지름 앞의 글(D · HD · SHD …). 원형철근은 φ */
  grade: string;
  d: number;
  gap: number | null;
  n: number | null;
  each: number;
  faces: number;
  long: number | null;
  /** 두 방향의 철근을 한 글로 적었다(E.W) */
  ways: boolean;
  /** 한 간격에 번갈아 놓이는 가짓수(하나면 1)와, 이것이 그 가운데 몇째인지(0부터) */
  of: number;
  turn: number;
}
export interface Read {
  said: Said | null;
  /** 배근의 글이지만 읽지 않은 까닭 */
  mixed?: boolean;
  /** 글에서 고칠 수 있는 자리: 시작과 길이 */
  at?: Partial<Record<'d' | 'gap' | 'n' | 'grade', [number, number]>>;
}
const NONE: Read = { said: null };
// 뒤돌아보기는 Safari 16.4 전에서 문법 오류다: 앞의 글자는 찾은 뒤에 본다
const BAR = /((?:(?:S|U|UL|E)?H)?D|\u03c6|\u03a6|\u00d8|\u00f8|\u2205|\u2300|\u03d5|%%[cC])\s?(\d{1,2})(?![\d.])|(\d{1,2})\s?(\u03c6|\u03a6|\u00d8|\u00f8|\u2205|\u2300|\u03d5|%%[cC])/gi;
const GAP = /(?:@|C\.?T\.?C\.?|C\/C)\s{0,2}=?\s?(\d{1,2},\d{3}|\d{1,4})(?:\.0+)?(?![\d.])/gi;
const ROUND = 'φ';
const TAKES_TURNS = /(?:^|[^A-Z])ALT(?![A-Z])|교\s?대|번갈아|엇갈|交互|交错/i;

/** turn = 번갈아 놓이는 것 가운데 몇째를 읽는지(0부터) */
export function readBar(raw: string, turn = 0): Read {
  // 전각을 반각으로. 자리가 밀리지 않게 한 글자씩
  // 줄바꿈 같은 서식의 부호(\P · \X)는 글자가 아니다: 뒤의 「D13」이 그 글자에 붙은 것으로 보이지 않게
  const text = raw.replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\\[PXLlOoKkNn]/g, '  ');
  if (text.length > 400) return NONE;
  const bars = [...text.matchAll(BAR)].flatMap((m) => {
    const plain = m[2] !== undefined;
    if ((plain ? /[A-Z\d.]/i : /[\d.]/).test(text[m.index - 1] ?? '')) return [];
    const d = Number(plain ? m[2] : m[3]);
    const round = !/D$/i.test(plain ? m[1]! : m[4]!);
    if (round ? d < 6 || d > 50 : !(SIZES as readonly number[]).includes(d)) return [];
    const head = m.index;
    return [{ d, round, grade: round ? ROUND : m[1]!.toUpperCase(), head, end: head + m[0].length, dAt: [plain ? m.index + m[0].length - m[2]!.length : head, String(plain ? m[2] : m[3]).length] as [number, number], gAt: [head, plain ? m[1]!.length : 0] as [number, number] }];
  });
  const first = bars[0];
  if (!first) return NONE;
  // 「HD10+13@200」: 뒤의 지름은 수만 적는다
  if (bars.length === 1) {
    const m = /^\s?\+\s?(\d{1,2})(?=\s?@)/.exec(text.slice(first.end));
    if (m && !first.round && (SIZES as readonly number[]).includes(Number(m[1]))) ((end, n) => bars.push({ ...first, d: Number(m[1]), head: end - n, end, dAt: [end - n, n], gAt: [end - n, 0] }))(first.end + m[0].length, m[1]!.length);
  }
  const gaps = [...text.matchAll(GAP)].map((m) => ({ v: Number(m[1]!.replace(',', '')), at: [m.index + m[0].indexOf(m[1]!, 1), m[1]!.length] as [number, number], end: m.index + m[0].length }));
  // 「4-D22」 · 「4 x D22」의 앞의 수
  // 부재의 이름에 붙은 수(「B2-D13」)는 가닥이 아니다
  const lead = text.slice(0, first.head);
  const front = /(?:^|[^A-Za-z가-힣\d.\-])(\d{1,4})\s?[-\u2013\u00d7xX]\s?$/.exec(lead);
  if (!front && /\d\s?-\s?\d{1,4}\s?-\s?$/.test(lead)) return { said: null, mixed: true };
  const back = /^[^\d]{0,8}?(?:N\s?=\s?)?(\d{1,4})\s?(?:EA\b|개|가닥|본)/i.exec(text.slice(gaps[0]?.end ?? first.end));
  const long = /(?:^|[^A-Z])L\s?=\s?(\d{1,3}(?:,\d{3})+|\d{1,6}(?:\.\d{1,3})?)\s?(mm|m\b)?/i.exec(text);
  if (!gaps.length && !front && !back) return NONE;
  const link = TAKES_TURNS.test(text) ? /^\s?[+,&/\u00b7\u318d]\s?$/ : /^\s?\+\s?$/;
  const turns = bars.length > 1 && gaps.length === 1 && !front && !back && gaps[0]!.at[0] >= bars.at(-1)!.end && bars.every((b, i) => !i || link.test(text.slice(bars[i - 1]!.end, b.head))) && new Set(bars.map((b) => b.grade + b.d)).size === bars.length;
  if ((bars.length > 1 && !turns) || gaps.length > 1 || /^\s?\/\s?\d/.test(text.slice(gaps[0]?.end ?? text.length))) return { said: null, mixed: true };
  const bar = bars[turn];
  if (!bar) return { said: null, mixed: true };
  const gap = gaps[0];
  if (gap && !(gap.v >= 10 && gap.v <= 3000)) return NONE;
  const f = front ? Number(front[1]) : null;
  const count = back ? Number(back[1]) : gap ? null : f;
  if (count === 0 || f === 0) return NONE;
  const ways = /(?:^|[^A-Z])E\.?\s?W\b|양\s?방향|BOTH\s?WAYS?/i.test(text);
  const faces = /(?:^|[^A-Z])(?:T\s?(?:&|\/|,|\.|\+)\s?B|B\s?(?:&|\/|\+)\s?T)(?![A-Z])|상\s?[·ㆍ.,&/+]?\s?하|(?:^|[^A-Z])E\.?\s?F\b|복\s?배근|양면/i.test(text) ? 2 : 1;
  const l = long ? Number(long[1]!.replace(/,/g, '')) * (long[2]?.toLowerCase() === 'm' ? 1000 : 1) : null;
  return {
    said: { grade: bar.grade, d: bar.d, gap: gap?.v ?? null, n: count, each: gap && f ? f : 1, faces, long: l && l > 0 ? l : null, ways, of: bars.length, turn },
    at: { d: bar.dAt, ...(bar.gAt[1] ? { grade: bar.gAt } : {}), ...(gap ? { gap: gap.at } : {}), ...(!gap && front && !back ? { n: [front.index + front[0].indexOf(front[1]!), front[1]!.length] as [number, number] } : {}) },
  };
}
/** 글의 지름 · 간격 · 개수만 새 값으로 바꾼다. 바꿀 자리를 모르면 null. turn = 번갈아 놓이는 것 가운데 몇째의 값인지 */
export function rewrite(raw: string, to: { d: number; grade: string; gap: number | null; n: number | null; turn?: number }): string | null {
  const { said, at } = readBar(raw, to.turn);
  if (!said || !at || (said.gap === null) !== (to.gap === null) || (said.grade === ROUND) !== (to.grade === ROUND)) return null;
  const cuts: { at: [number, number]; to: string }[] = [];
  const put = (key: 'd' | 'gap' | 'n' | 'grade', now: string | number | null, next: string | number | null): boolean => {
    if (now === next) return true;
    const spot = at[key];
    if (!spot || next === null) return false;
    cuts.push({ at: spot, to: String(next) });
    return true;
  };
  if (!put('d', said.d, to.d) || !put('grade', said.grade, to.grade) || !put('gap', said.gap, to.gap) || !put('n', said.n, to.n)) return null;
  const out = cuts.sort((a, b) => b.at[0] - a.at[0]).reduce((t, c) => t.slice(0, c.at[0]) + c.to + t.slice(c.at[0] + c.at[1]), raw);
  const back = readBar(out, to.turn).said;
  return back && back.d === to.d && back.gap === to.gap && back.n === to.n && back.grade === to.grade ? out : null;
}
export const nameOf = (grade: string, d: number): string => `${grade}${d}`;
