/** 개정 번호와 날짜의 꼴(806차): 앞 줄에서 다음 번호와 날짜를 적는 법을 읽는다. 화면을 모른다. 정한 것이다 */

/** 두루 쓰지 않는 글자: 1과 0으로 읽히는 I · O */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const CIRCLED = '\u2460\u2461\u2462\u2463\u2464\u2465\u2466\u2467\u2468\u2469\u246a\u246b\u246c\u246d\u246e\u246f\u2470\u2471\u2472\u2473';
export const blank = (s: string | undefined): boolean => /^[\s\-\u2013\u2014._]*$/.test(s ?? '');

interface Read {
  head: string;
  kind: 'digits' | 'letter' | 'circled';
  n: number;
  /** 자릿수나, 글자의 대소문자 */
  wide: number;
  low: boolean;
  tail: string;
}
const letterAt = (s: string): number => [...s.toUpperCase()].reduce((n, c) => (n < 0 || !LETTERS.includes(c) ? -1 : n * LETTERS.length + LETTERS.indexOf(c) + 1), 0);
function read(no: string): Read | null {
  const s = no.trim();
  const c = [...s].findIndex((x) => CIRCLED.includes(x));
  if (c >= 0) return { head: [...s].slice(0, c).join(''), kind: 'circled', n: CIRCLED.indexOf([...s][c]!) + 1, wide: 1, low: false, tail: [...s].slice(c + 1).join('') };
  const d = /^(\D*)(\d{1,6})(\D*)$/.exec(s);
  if (d) return { head: d[1]!, kind: 'digits', n: Number(d[2]), wide: d[2]!.length, low: false, tail: d[3]! };
  // 「REV.A」 「A」 「AB」. 낱말은 번호가 아니다
  const l = /^((?:REV(?:ISION)?|개정|변경)?[\s.\-:#]*|.*[\s.\-:#(])([A-Za-z]{1,2})(\)?)$/i.exec(s);
  const n = l ? letterAt(l[2]!) : -1;
  return l && n > 0 ? { head: l[1]!, kind: 'letter', n, wide: 1, low: l[2] === l[2]!.toLowerCase(), tail: l[3]! } : null;
}
/** 번호의 크기: 같은 꼴끼리 견준다. 모르면 null */
export const rankOf = (no: string): { kind: string; n: number } | null => ((r) => r && { kind: r.kind, n: r.n })(read(no));
/** 다음 번호. 읽지 못하면 null */
export function nextNo(no: string): string | null {
  const r = read(no);
  if (!r) return null;
  const n = r.n + 1;
  if (r.kind === 'circled') return n > CIRCLED.length ? null : r.head + CIRCLED[n - 1]! + r.tail;
  if (r.kind === 'digits') return r.head + String(n).padStart(r.wide, '0') + r.tail;
  let [k, s] = [n, ''];
  for (; k > 0; k = Math.floor((k - 1) / LETTERS.length)) s = LETTERS[(k - 1) % LETTERS.length]! + s;
  return r.head + (r.low ? s.toLowerCase() : s) + r.tail;
}
/** 같은 번호인지: 「REV.2」와 「2」, 「02」와 「2」 */
export function sameNo(a: string, b: string): boolean {
  const [x, y] = [read(a), read(b)];
  return x && y ? x.n === y.n && (x.kind === y.kind || (x.kind !== 'letter' && y.kind !== 'letter')) : a.trim().toUpperCase() === b.trim().toUpperCase();
}
/** 앞 줄의 꼴로 적은 번호: 앞이 「REV.1」이고 2를 넣으면 「REV.2」, 앞이 「01」이면 「02」. 꼴이 다르면(앞은 수, 넣은 것은 글자) 그대로 */
export function likeNo(no: string, was: string): string {
  const [x, y] = [read(no), read(was)];
  if (!x || !y || no.trim() !== String(x.n) || y.kind === 'letter') return no.trim();
  return y.kind === 'circled' ? y.head + (CIRCLED[x.n - 1] ?? x.n) + y.tail : y.head + String(x.n).padStart(y.wide, '0') + y.tail;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** iso(2026-12-26)를 앞의 날짜들과 같은 꼴로. 알 수 없으면 iso 그대로. us = 달을 앞에 적는 도면으로 본다(둘 다 12 이하라 가를 수 없을 때) */
export function dateLike(iso: string, was: readonly string[], us = false): string {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(iso.trim());
  if (!m) return iso;
  const [year, month, day] = [m[1]!, Number(m[2]), Number(m[3])];
  /** 앞의 것들에서 날과 달의 차례를 안다 */
  const dayFirst = ((l) => (l.some(([a]) => a! > 12) ? true : l.some(([, b]) => b! > 12) ? false : !us))(was.flatMap((w) => ((x) => (x ? [[Number(x[1]), Number(x[2])]] : []))(/^\s*(\d{1,2})\s*[.\-/ ]\s*(\d{1,2})\s*[.\-/ ]\s*(?:\d{4}|\d{2})\b/.exec(w))));
  /** 두 자리로만 적은 날짜에서 해가 앞인지: 올해와 가까운 쪽이 해다 */
  const yy = Number(year.slice(2));
  const far = was.flatMap((w) => ((x) => (x ? [[Number(x[1]), Number(x[2])]] : []))(/^\s*(\d{2})\s*[.\-/ ]\s*\d{1,2}\s*[.\-/ ]\s*(\d{2})\s*\.?\s*$/.exec(w))).reduce((m, [a, b]) => m + Math.abs(a! - yy) - Math.abs(b! - yy), 0);
  for (const w of [...was].reverse()) {
    const s = w.trim();
    const pad = (v: number, like: string): string => (like.length > 1 ? String(v).padStart(2, '0') : String(v));
    const years = (like: string): string => (like.length === 2 ? year.slice(2) : year);
    // 앞 줄의 한 자리 수는 0을 붙이지 않는 도면이라는 뜻이고, 두 자리로는 알 수 없다: 다른 줄까지 본다
    const loose = was.some((x) => /(?:^|\D)[1-9](?=\D|$)/.test(x.replace(/\d{3,}/g, '')));
    const two = (v: number, like: string): string => pad(v, loose ? '1' : like);
    let x = /^(['\u2019]?)(\d{4}|\d{2})(\s*[.\-/]\s*|\s+)(\d{1,2})\3(\d{1,2})(\s*\.?)$/.exec(s);
    if (x && (x[2]!.length === 4 || x[1] || far <= 0)) return `${x[1]}${years(x[2]!)}${x[3]}${two(month, x[4]!)}${x[3]}${two(day, x[5]!)}${x[6]}`;
    x = /^(\d{4}|\d{2})(\s*[\ub144\u5e74]\s*)(\d{1,2})(\s*[\uc6d4\u6708]\s*)(\d{1,2})(\s*[\uc77c\u65e5])$/.exec(s);
    if (x) return `${years(x[1]!)}${x[2]}${two(month, x[3]!)}${x[4]}${two(day, x[5]!)}${x[6]}`;
    x = /^(\d{8}|\d{6})$/.exec(s);
    if (x) return `${s.length === 8 ? year : year.slice(2)}${String(month).padStart(2, '0')}${String(day).padStart(2, '0')}`;
    x = /^(\d{1,2})(\s*[.\-/]\s*|\s+)(\d{1,2})\2(\d{4}|\d{2})$/.exec(s);
    if (x) return ((a, b) => `${a}${x![2]}${b}${x![2]}${years(x![4]!)}`)(two(dayFirst ? day : month, x[1]!), two(dayFirst ? month : day, x[3]!));
    x = /^(\d{1,2})([\s\-./]*)([A-Za-z]{3,9})\.?([\s\-./,']*)(\d{4}|\d{2})$/.exec(s);
    const name = (like: string): string | null => {
      const i = MONTHS.indexOf(like.slice(0, 3).toUpperCase());
      if (i < 0) return null;
      const full = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
      const t = like.length > 3 && like.toUpperCase() === full[i] ? full[month - 1]! : MONTHS[month - 1]!;
      return like === like.toUpperCase() ? t : like === like.toLowerCase() ? t.toLowerCase() : t[0]! + t.slice(1).toLowerCase();
    };
    if (x && name(x[3]!)) return `${two(day, x[1]!)}${x[2]}${name(x[3]!)}${x[4]}${years(x[5]!)}`;
    x = /^([A-Za-z]{3,9})\.?(\s*)(\d{1,2})([\s,.']+)(\d{4}|\d{2})$/.exec(s);
    if (x && name(x[1]!)) return `${name(x[1]!)}${x[2]}${two(day, x[3]!)}${x[4]}${years(x[5]!)}`;
    x = /^(\d{4}|\d{2})([.\-/])(\d{1,2})$/.exec(s);
    if (x && x[1]!.length === 4) return `${year}${x[2]}${two(month, x[3]!)}`;
  }
  return iso;
}
