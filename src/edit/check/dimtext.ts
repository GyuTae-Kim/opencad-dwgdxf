/**
 * 손으로 적은 치수 글이 실제 길이와 맞는지(여러 도면 점검 CHECKSET — 793차). 화면과 도면을 모르고 글과 수만 본다.
 *
 * AutoCAD에 이런 검사는 없어 모두 정한 것이다. 글에 적힌 수 가운데 하나라도 실제 값과 맞으면 맞는 것으로 본다: 치수의 글에는 값 말고도 개수 · 재료 · 비고가 함께 적힌다.
 *  - 적은 자리까지 반올림해 견준다: 실제 1200.4에 「1200」은 맞고 「1200.0」은 치수의 소수 자릿수(DIMDEC)가 0일 때만 맞다. DIMRND의 배수로 적은 것도 맞다
 *  - 식(4@300=1200 · 300x4 · 900+300)은 셈한 값도 본다. 「=」 앞에 식이 있으면 그 뒤의 값이 적은 값이다
 *  - ± 뒤의 수와, 부호를 달아 위아래로 쌓은 수는 공차라 값이 아니다. 부호 없이 쌓은 두 수와 「~」의 앞뒤는 그 사이에 들면 맞다
 *  - 이상 · 이하 · MIN · MAX는 그 쪽이면 맞고, 「약」은 20분의 1까지 맞다
 *  - 단위를 적었으면 단위로 바꿔 견준다. 미터법 도면에서 단위 없이 적은 수는 mm로도, 소수로 적은 것은 m로도 본다(+3.500)
 *  - 이름의 번호(W1) · 비(1:2) · 백분율 · 등분 · 층은 길이가 아니다. 그런 것뿐이면 견줄 수 없다고 한다
 */

/** 견줄 실제 값 */
export interface Actual {
  kind: 'length' | 'radius' | 'diameter' | 'angle';
  /** 치수가 보일 값들: 첫째가 실제 값이고 나머지도 맞는 것으로 본다. 길이는 글의 단위, 각은 도 */
  values: number[];
  /** 실제 길이로 볼 수 있는 것들(mm). 첫째가 값의 길이다 */
  mm: number[];
  /** 치수의 소수 자릿수(DIMDEC · DIMADEC). 분수 단위면 분모가 2의 거듭제곱인 자릿수 */
  dec: number;
  /** 분수로 적는 단위(건축 · 분수) */
  fraction: boolean;
  /** 피트 · 인치 단위: 값이 인치다 */
  inches: boolean;
  /** 반올림 단위(DIMRND). 없으면 0 */
  round: number;
  /** 미터법 도면: 단위 없이 적은 수를 mm로도, 소수로 적은 것은 m로도 본다 */
  metric: boolean;
  /** 대체 단위 값. 대괄호 안의 수와 견준다 */
  alt?: { value: number; dec: number };
}

export type Verdict = 'same' | 'off' | 'mute';

interface Token {
  v: number;
  /** 적은 자리의 반 */
  half: number;
  /** 적은 단위의 mm. 없으면 0 */
  unit: number;
  /** 각을 적은 수(° 따위가 붙음) */
  degree: boolean;
  /** 앞에 붙은 기호 */
  mark: 'R' | 'D' | '';
  alt: boolean;
  from: number;
  to: number;
}

const UNIT: Readonly<Record<string, number>> = { mm: 1, cm: 10, m: 1000, km: 1e6, in: 25.4, '"': 25.4, ft: 304.8, "'": 304.8 };
/**
 * 글에서 읽는 수의 꼴: 도 · 분 · 초, 피트 · 인치, 분수, 단위가 붙은 수. 수는 천 단위를 쉼표나 빈칸으로 나눈 것까지 본다
 * (정규식 뒤돌아보기는 Safari 16.4 전에 없어, 앞 글자는 tokens에서 본다)
 */
const TOKEN =
  /(?<deg>\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?|\.\d+)\s*(?:\u00b0|도|度|degrees?|deg|d(?![A-Za-z]))\s*(?:(?<min>\d+(?:\.\d+)?)\s*(?:'|분|分)\s*(?:(?<sec>\d+(?:\.\d+)?)\s*(?:"|초|秒))?)?|(?<ft>\d+(?:\.\d+)?)\s*(?:'|ft(?![A-Za-z]))(?:\s*-?\s*(?=\d))?(?:(?<inch>\d+(?:\.\d+)?)(?![\d/]))?(?:[\s-]*(?<n1>\d+)\/(?<d1>\d+))?\s*"?|(?:(?<whole>\d+)[\s-]+)?(?<n2>\d+)\/(?<d2>\d+)(?<q>\s*")?|(?<num>\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{1,3}(?: \d{3})+(?![\d,.])|\d+(?:[.,]\d+)?|\.\d+)(?:\s*(?<unit>mm|cm|km|m|in|")(?![A-Za-z]))?/gi;
/** 값이 아닌 수의 뒤에 오는 것: 비 · 백분율 · 등분 · 층과 낱개를 세는 말 */
const COUNT = /^\s*(?:%|:|(?:등분|等分|층|층고|차|개소|개|곳|종|호|단|열|번|회|면|장|매|본|공|구|통|EA|EQ|F|FL|층|階|層|层|段|列|枚|本|個|个)(?![A-Za-z가-힣]))/i;
/** 수의 앞에 붙어 있어도 값인 글자들. 그 밖의 글자에 붙은 한두 자리 정수(W1 · A2)는 이름이다 */
const VALUE_LEAD = /(?:^|[^A-Za-z])(?:SR|R|D|T|THK|TH|EL|FL|GL|SL|CL|BL|MIN|MAX|CA|ABT|APPROX|L|W|H|B)$/i;
const NAME_LEAD = /(?:^|[^A-Za-z])(?:L|W|H|B)$/i;
const WORD_LEAD = /(?:폭|너비|높이|길이|두께|깊이|간격|치수|실측|지름|직경|반경|총|전체|합계|유효|최소|최대|약)$/;

/** 전각 글자를 반각으로, 같은 뜻의 기호를 하나로 */
function plain(s: string): string {
  return s
    .replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\u3000|\u00a0/g, ' ')
    .replace(/[\u301c\u223c\u2053]/g, '~')
    .replace(/[\u2212\u2010\u2011\u2013]/g, '-')
    .replace(/[\u2032\u2019]/g, "'")
    .replace(/[\u2033\u201d]|''/g, '"')
    .replace(/[\u2205\u2300\u00d8\u00f8\u03c6\u03a6\u0444\u0424]/g, '\u2205')
    .replace(/\u339c/g, 'mm')
    .replace(/\u339d/g, 'cm')
    .replace(/\u339e/g, 'km')
    .replace(/\u339f|\u33a0|\u33a1|m[\u00b2\u00b3]/g, '%');
}

const digits = (s: string): number => (s.includes('.') ? s.length - s.indexOf('.') - 1 : 0);
/** 쉼표가 천 단위인 수와 소수점인 수. 「1,200」은 둘 다일 수 있다 */
function readings(s: string): { v: number; dec: number }[] {
  // 천 단위를 빈칸으로 나눈 수. 두 수를 나란히 적은 것일 수도 있다
  if (s.includes(' ')) return [s.replace(/ /g, ''), ...s.split(' ')].map((x) => ({ v: Number(x), dec: 0 }));
  if (!s.includes(',')) return [{ v: Number(s), dec: digits(s) }];
  const out: { v: number; dec: number }[] = [];
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(s)) out.push({ v: Number(s.replace(/,/g, '')), dec: digits(s) });
  if (/^\d+,\d+$/.test(s)) out.push({ v: Number(s.replace(',', '.')), dec: s.length - s.indexOf(',') - 1 });
  return out;
}

/** 글에서 수들을 읽는다. 한 자리의 수가 두 가지로 읽히면 둘 다 */
function tokens(s: string, a: Actual): Token[][] {
  const out: Token[][] = [];
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(s); m; m = TOKEN.exec(s)) {
    const g = m.groups!;
    let [from, to] = [m.index, m.index + m[0].length];
    const last = s[from - 1] ?? '';
    // 「MIN.1200」의 점은 소수점이 아니고, 「W1 650」의 빈칸은 천 단위가 아니다
    if (m[0].startsWith('.') && /[A-Za-z가-힣]/.test(last)) {
      TOKEN.lastIndex = from + 1;
      continue;
    }
    if (g.num?.includes(' ') && /[A-Za-z가-힣\d.,]/.test(last)) {
      g.num = g.num.slice(0, g.num.indexOf(' '));
      g.unit = undefined as never;
      TOKEN.lastIndex = to = from + g.num.length;
    }
    const before = s.slice(0, from);
    const after = s.slice(to);
    const alt = before.lastIndexOf('[') > before.lastIndexOf(']') && after.includes(']');
    const mark = /\u2205\s*$|(?:^|[^A-Za-z])D$/i.test(before) ? 'D' : /(?:^|[^A-Za-z])S?R\s*$/i.test(before) ? 'R' : '';
    const token = (v: number, half: number, unit = 0, degree = false): Token => ({ v, half, unit, degree, mark, alt, from, to });
    if (g.deg !== undefined) {
      const { min, sec } = g;
      const step = sec !== undefined ? 0.5 / 3600 / 10 ** digits(sec) : min !== undefined ? 0.5 / 60 / 10 ** digits(min) : 0;
      out.push(readings(g.deg).map((r) => token(r.v + Number(min ?? 0) / 60 + Number(sec ?? 0) / 3600, step || 0.5 / 10 ** r.dec, 0, true)));
      continue;
    }
    if (g.ft !== undefined) {
      const { inch, n1, d1 } = g;
      // 분수는 약분해 적으므로 1/2이 「반 인치까지」라는 뜻은 아니다. 치수의 자릿수로 반올림한 것은 judge가 봐준다
      const v = Number(g.ft) * 12 + Number(inch ?? 0) + (n1 ? Number(n1) / Number(d1) : 0);
      out.push([token(v, d1 ? 0.25 / Number(d1) : inch !== undefined ? 0.5 / 10 ** digits(inch)  : digits(g.ft) ? 6 / 10 ** digits(g.ft) : 0.5, 25.4)]);
      continue;
    }
    if (g.n2 !== undefined) {
      const d = Number(g.d2);
      // 분모가 2의 거듭제곱이고 인치로 적는 데라야 분수다. 1/100 · L/2는 비다
      if (!(g.q || a.fraction) || !d || d & (d - 1)) continue;
      out.push([token(Number(g.whole ?? 0) + Number(g.n2) / d, 0.25 / d, 25.4)]);
      continue;
    }
    if (COUNT.test(after) || /\d\s*:\s*$|[A-Za-z]\s*\/\s*$/.test(before)) continue;
    const text = g.num!;
    const unit = g.unit ? UNIT[g.unit.toLowerCase()]! : 0;
    // 이름의 번호: 글자에 바로 붙은 한두 자리 정수
    if (!unit && /^\d{1,2}$/.test(text) && /[A-Za-z가-힣#]$|[A-Za-z]-$|No\.?\s*$/i.test(before) && !WORD_LEAD.test(before) && !/\d\s*[xX]$/.test(before) && (!VALUE_LEAD.test(before) || NAME_LEAD.test(before))) continue;
    out.push(readings(text).map((r) => token(r.v, 0.5 / 10 ** r.dec, unit)));
  }
  return out.filter((t) => t.length);
}

/** 이어진 식(300x4 · 900+300)의 값들. 틈의 글자로 잇는다 */
function sums(s: string, list: readonly Token[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < list.length; ) {
    let j = i;
    let [sum, slack, term, half, more] = [0, 0, list[i]!.v, list[i]!.half, false];
    for (; j + 1 < list.length; j++) {
      const gap = s.slice(list[j]!.to, list[j + 1]!.from).trim();
      const n = list[j + 1]!;
      if (/^[x\u00d7*@X-]$/.test(gap)) {
        // 작은 쪽이 개수다: 개수는 꼭 맞고 간격만 반올림한 것이다
        half = term <= n.v ? term * n.half : n.v * half;
        term *= n.v;
        // 곱마다의 값도 본다: 「4x300 + 100」의 1200
        out.push({ ...n, v: term, half });
      } else if (gap === '+') {
        [sum, slack, term, half] = [sum + term, slack + half, n.v, n.half];
      } else break;
      more = true;
    }
    if (more) out.push({ ...list[j]!, v: sum + term, half: slack + half });
    i = j + 1;
  }
  return out;
}

/** 앞뒤의 글을 뗀 것: 「R4900mm」 → [R, mm] */
const around = (s: string): [string, string] => [/^[^\d.]*/.exec(s)![0].trim(), /[^\d.]*$/.exec(s)![0].trim()];

/**
 * 손으로 적은 글에서 값을 적은 자리(799차 — 글을 잰 값으로 되돌리기). shown = 치수가 저절로 보이는 글: 그 앞뒤에 붙는 것(R · Ø · 스타일의 접두와 접미)이 적힌 수의 앞뒤에도
 * 있으면 함께 잡아, 바꾼 뒤 두 번 나오지 않게 한다. 수가 여럿이거나 하나도 없으면 null
 */
export function valueSpan(written: string, shown: string, a: Actual): [number, number] | null {
  const s = plain(written);
  const found = tokens(s, a).filter(([t]) => !/\u00b1\s*$/.test(s.slice(0, t!.from)) || !/\d/.test(s.slice(0, t!.from)))
    // 「4-Ø20」 · 「2xR5」의 앞 수는 개수다
    .filter(([t]) => !(Number.isInteger(t!.v) && t!.v < 100 && /^\s*[-x\u00d7]\s*(?:\u2205|[RD]\s*\d)/i.test(s.slice(t!.to))));
  const all = found.filter(([t]) => (a.kind === 'angle' ? !t!.unit : !t!.degree));
  if (found.length !== 1 || all.length !== 1) return null;
  let { from, to } = all[0]![0]!;
  // 식의 한 토막이면(「n x 5000」 · 「5000/2」) 값이 아니다
  if (/^\s*(?:[x\u00d7](?![A-Za-z])|[*@/+])/i.test(s.slice(to)) || /(?:(?:^|[^A-Za-z])[x\u00d7]|[*@/])\s*$/i.test(s.slice(0, from))) return null;
  const [pre, post] = around(plain(shown));
  const letter = (c: string | undefined): boolean => !!c && /[A-Za-z가-힣]/.test(c);
  const before = s.slice(0, from).trimEnd();
  if (pre && before.toUpperCase().endsWith(pre.toUpperCase()) && !(letter(pre[0]) && letter(before[before.length - pre.length - 1]))) from = before.length - pre.length;
  // 반지름과 지름의 기호는 R과 r, Ø와 D처럼 달리 적기도 한다
  else if (a.kind !== 'length' && a.kind !== 'angle' && (before.endsWith('\u2205') || (/[RD]$/i.test(before) && !letter(before.at(-2))))) from = before.length - 1;
  const after = s.slice(to);
  const gap = after.length - after.trimStart().length;
  if (post && after.trimStart().toUpperCase().startsWith(post.toUpperCase()) && !(letter(post.at(-1)) && letter(after[gap + post.length]))) to += gap + post.length;
  // 같은 뜻의 글자로 바꾸며 자리가 밀렸으면 믿지 않는다
  return s.length === written.length && plain(written.slice(from, to)) === s.slice(from, to) ? [from, to] : null;
}

/** 글 한 줄이 실제 값과 맞는지 */
export function judge(written: string, a: Actual): Verdict {
  // 쌓은 두 수: 부호가 있으면 공차라 지우고, 없으면 그 사이를 뜻한다
  const s = plain(written).replace(/\u27e6([^\u00a6\u27e7]*)\u00a6([^\u27e7]*)\u27e7/g, (_, up: string, low: string) => (/^\s*[+-]/.test(up) || /^\s*[+-]/.test(low) || !/\d/.test(up + low) ? ' ' : ` ${low} ~ ${up} `));
  const found = tokens(s, a).filter(([t]) => !/\u00b1\s*$/.test(s.slice(0, t!.from)) || !/\d/.test(s.slice(0, t!.from)));
  const angle = a.kind === 'angle';
  // 각도 치수에 길이의 단위를 적었거나 길이에 °를 적은 것은 값이 아니다
  const all = found.filter(([t]) => (angle ? !t!.unit : !t!.degree));
  if (!all.length) return 'mute';

  /** 적은 값 x가 실제 값 v에서 이만큼 다른 것까지는 맞다. unit = 글의 단위로 적은 것이라 치수의 자릿수를 따른다 */
  const spare = (x: number, half: number, v: number, unit: boolean): number => {
    // 작은 값을 거칠게 적은 것(0.6에 1)은 반올림이 아니다. 치수의 자릿수로 반올림한 것이면 그대로 맞다
    let most = Math.min(half, Math.abs(v) / 10);
    if (unit) {
      const p = a.fraction ? 2 ** a.dec : 10 ** a.dec;
      const whole = (q: number): boolean => Math.abs(q - Math.round(q)) < 1e-6;
      if (whole(x * p)) most = Math.max(most, Math.min(0.5 / p, a.fraction ? 1 : 0.5));
      if (a.round > 0 && whole(x / a.round)) most = Math.max(most, a.round / 2);
    }
    return most * (1 + 1e-6) + Math.abs(v) * 1e-9;
  };
  /** 그 수가 뜻할 수 있는 것마다: 실제 값보다 큰 만큼과 봐줄 만큼. first = 첫째 실제 값과 견준 것 */
  const looks = (t: Token): { d: number; e: number; v: number; first: boolean }[] => {
    const at = (x: number, half: number, list: readonly number[], unit: boolean) => list.map((v, i) => ({ d: Math.abs(x) - Math.abs(v), e: spare(x, half, v, unit), v, first: !i }));
    if (t.alt && a.alt) return at(t.v, Math.max(t.half, 0.5 / 10 ** a.alt.dec), [a.alt.value], false);
    if (angle) return at(t.v, t.half, a.values, true);
    const k = a.kind === 'radius' && t.mark === 'D' ? 2 : a.kind === 'diameter' && t.mark === 'R' ? 0.5 : 1;
    const [values, mm] = [a.values.map((v) => v * k), a.mm.map((v) => v * k)];
    const out = !t.unit || (a.inches && t.unit === 25.4) ? at(t.v, t.half, values, true) : [];
    if (t.unit) out.push(...at(t.v * t.unit, t.half * t.unit, mm, false));
    else if (a.metric) {
      out.push(...at(t.v, t.half, mm, false));
      if (t.half < 0.4) out.push(...at(t.v * 1000, t.half * 1000, mm, false));
    }
    return out;
  };
  const fits = (t: Token, test: (x: { d: number; e: number; v: number }) => boolean): boolean => looks(t).some((x) => x.first && test(x));
  const near = (t: Token): boolean => looks(t).some(({ d, e }) => Math.abs(d) <= e);

  // 대체 단위: 켜져 있고 대괄호에 수를 적었으면 그것도 맞아야 한다
  const alts = a.alt ? all.filter(([t]) => t!.alt) : [];
  if (alts.length && !alts.some((x) => x.some(near))) return 'off';
  const main = alts.length < all.length ? all.filter((x) => !alts.includes(x)) : all;
  const flat = main.map((x) => x[0]!);

  // 범위: 두 수 사이
  for (let i = 0; i + 1 < main.length; i++)
    if (/^\s*~\s*[+-]?\s*$/.test(s.slice(flat[i]!.to, flat[i + 1]!.from)) || (/^\s*-\s*$/.test(s.slice(flat[i]!.to, flat[i + 1]!.from)) && flat[i]!.v >= 100 && flat[i + 1]!.v > flat[i]!.v))
      for (const p of main[i]!)
        for (const q of main[i + 1]!) {
          // 두 끝을 같은 뜻으로 읽는다
          const [low, high] = (p.v < q.v ? [p, q] : [q, p]).map(looks) as [ReturnType<typeof looks>, ReturnType<typeof looks>];
          if (low.some((x, k) => x.first && high[k] && x.d <= x.e && high[k]!.d >= -high[k]!.e)) return 'same';
        }
  const least = /이상|최소|以上|最小|(?:^|[^A-Za-z])min(?:d|destens)?(?![A-Za-z])|\u2265|\u2267|>/i.test(s);
  const most = /이하|이내|최대|以下|以内|最大|(?:^|[^A-Za-z])max(?![A-Za-z])|höchst|\u2264|\u2266|</i.test(s);
  if (least && main.some((x) => x.some((t) => fits(t, ({ d, e }) => d <= e)))) return 'same';
  if (most && main.some((x) => x.some((t) => fits(t, ({ d, e }) => d >= -e)))) return 'same';

  // 식이 앞에 있는 「=」 뒤의 값이 적은 값이다. 앞의 수(간격 하나를 잰 치수)도 그대로 맞을 수 있다
  const eq = s.lastIndexOf('=');
  const told = eq >= 0 && flat.some((t) => t.to <= eq) && flat.some((t) => t.from > eq);
  const list = [...main.flat(), ...(told ? [] : sums(s, flat))];
  if (list.some(near)) return 'same';
  if (list.some((t) => /(?:약|\bca\.?|\bapprox\.?|\babt\.?|\babout|\u2252|\u2248|約|约)\s*$/i.test(s.slice(0, t.from)) && fits(t, ({ d, v }) => Math.abs(d) <= Math.abs(v) / 20))) return 'same';
  return 'off';
}

/**
 * 손으로 적은 글이 말하는 값 하나(810차 — 이어진 치수의 합). 치수가 보이는 값과 같은 단위로 바꾼다. 식이 있으면 셈한 값, 두 가지로 읽히면 실제 값에 가까운 쪽이다.
 * 수가 없거나 여럿이면(900x2100) null
 */
export function saidValue(written: string, a: Actual): number | null {
  const s = plain(written).replace(/\u27e6[^\u27e7]*\u27e7/g, ' ');
  const found = tokens(s, a).filter(([t]) => !t!.degree && !t!.alt && (!/\u00b1\s*$/.test(s.slice(0, t!.from)) || !/\d/.test(s.slice(0, t!.from))));
  const eq = s.lastIndexOf('=');
  const after = found.filter(([t]) => t!.from > eq);
  const list = eq >= 0 && after.length ? after : found;
  const [value = 0, mm = 0] = [a.values[0], a.mm[0]];
  const k = mm ? value / mm : 1;
  /** 그 수가 뜻할 수 있는 값들 */
  const ways = (t: Token): number[] => (t.unit ? [t.v * t.unit * k] : [t.v, ...(a.metric && t.half < 0.4 ? [t.v * 1000 * k] : [])]);
  const near = (l: number[]): number => l.reduce((m, v) => (Math.abs(v - Math.abs(value)) < Math.abs(m - Math.abs(value)) ? v : m));
  if (list.length === 1) return near(list[0]!.flatMap(ways));
  const all = sums(s, list.map((x) => x[0]!)).at(-1);
  // 곱과 합이 글의 수를 모두 이은 것일 때만: 「900x2100」은 두 치수다
  return all && list.length > 1 && /[+@]/.test(s) ? near(ways(all)) : null;
}
