/**
 * 철골의 규격 이름 읽기와, 이름의 치수에서 셈한 단면적 · 1 m의 무게 · 칠하는 둘레(STEELQTY — 831차). 화면을 모른다. mm. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - H · I · T(CT) · ㄷ(C) · 립 ㄷ(C-150×50×20×3.2) · L · 네모관 · 원형관 · 판. 차례는 춤 × 폭 × 웨브 × 플랜지, 립 ㄷ은 춤 × 폭 × 립 × 두께다. 넷째가 셋째보다 얇으면 립 ㄷ이다
 *  - 미국의 W · S · HP · M · WT · C · MC는 이름의 뒤의 수가 1 ft의 무게(lb)다(W16×36 = 춤 16 in, 36 lb/ft). 앞의 수가 100이 넘으면 미터의 이름이고 뒤의 수가 1 m의 무게(kg)다. 단면의 치수가 이름에 없어 칠하는 둘레는 모른다
 *  - 무게 = 단면적 × 7,850 kg/m³. 이름에는 모서리의 둥근 데(필렛)가 없다: 압연한 H · I · T · ㄷ · L은 둥근 데의 살이 빠져 표준의 무게보다 적다(short). 반지름을 넣으면 H · I는 (4 − π)r², T와 ㄷ과 L은 그 몫만큼 더한다
 *  - 네모관과 립 ㄷ은 귀를 둥글게 접어 만들어 직각으로 본 것이 표준보다 조금 무겁다. 모자라게 말하지 않는 쪽이라 그대로 둔다
 */
import { flat } from '../frame/words';

export type Shape = 'H' | 'T' | 'C' | 'lip' | 'L' | 'box' | 'pipe' | 'plate' | 'named';
export interface Section {
  /** 견주고 적는 이름: 부호와 빈칸을 한 꼴로 맞춘 것 */
  key: string;
  shape: Shape;
  /** 춤 · 폭 · 웨브나 살 · 플랜지나 립(mm). 이름에 없는 것은 0. 원형관은 지름 · 지름 · 살 */
  h: number;
  b: number;
  t: number;
  f: number;
  /** 이름에 적힌 1 m의 무게(kg). 미국과 캐나다의 W 따위 */
  given: number | null;
  /** 짜 맞춘 것(BH)은 둥근 데가 없다 */
  built: boolean;
  /** 치수가 모자라 무게를 모른다(H-400×200) */
  thin: boolean;
}
/** 강재 1 m³의 무게(kg) */
export const DENSITY = 7850;
const LB_FT = 0.45359237 / 0.3048;
/** 사람이 넣은 것: 표준의 1 m의 무게, 둥근 데의 반지름, 1 m에 칠하는 넓이(m²) */
export interface Given {
  kg?: number;
  r?: number;
  skin?: number;
}
export type Skin = 'all' | 'top' | 'wrap' | 'wrapTop';

const N = '(\\d{1,4}(?:\\.\\d{1,3})?)';
/** 인치의 수: 3-1/2 · 5/16 · .25 · 6 */
const I = '(\\d{1,2}[- ]\\d{1,2}\\/\\d{1,2}|\\d{1,2}\\/\\d{1,2}|\\d{0,2}\\.\\d{1,3}|\\d{1,2})';
const START = '(?:^|[^A-Z0-9.])';
const END = '(?![\\d.]|X\\d)';
const J = '[- ]?';
const re = (s: string): RegExp => new RegExp(START + s + END);
/** 차례가 있다: 뒤의 수가 무게인 이름은 치수의 이름보다 뒤에 본다 */
const METRIC = {
  H4: re(`((?:[BRCS]|W)?H[WNM]?|I)${J}${N}X${N}X${N}[X/]${N}`),
  H2: re(`((?:[BRCS]|W)?H|I)${J}${N}X${N}`),
  T4: re(`C?T${J}${N}X${N}X${N}[X/]${N}`),
  C4: re(`(?:PFC|CH|C|\\[)${J}${N}X${N}X${N}[X/]${N}`),
  C3: re(`(?:PFC|CH|C|\\[)${J}${N}X${N}X${N}`),
  L3: re(`(?:LA|L|<)${J}${N}X${N}X${N}`),
  L2: re(`(?:LA|L|<)${J}${N}X${N}`),
  B3: re(`(?:SHS|RHS|HSS|STKR|TS|SQ|#)${J}${N}X${N}X${N}`),
  B2: re(`(?:SHS|#)${J}${N}X${N}`),
  P2: re(`(?:CHS|HSS|STK|PIPE|P|\u00d8)${J}${N}X${N}`),
  F2: re(`(?:ST\\.?PL|PL|FB)${J}${N}X${N}`),
};
const INCH = {
  box: re(`(?:HSS|TS)${J}${I}X${I}X${I}`),
  pipe: re(`HSS${J}${I}X${I}`),
  L: re(`L${J}${I}X${I}X${I}`),
};
const WEIGHT = re(`(WT|MC|HP|W|S|M|C)${J}(\\d{1,4}(?:\\.\\d)?)X(\\d{1,3}(?:\\.\\d{1,2})?)`);
const num = (s: string | undefined): number => (s ? s.split(/[- ]/).reduce((n, p) => n + ((q) => Number(q[0]) / Number(q[1] ?? 1))(p.split('/')), 0) : 0);

/** 이름에 적는 인치의 꼴: 3 1/2 → 3-1/2, .25 → 0.25 */
const wrote = (s: string): string => s.replace(' ', '-').replace(/^\./, '0.');
/** 글자와 부호를 한 꼴로: 네모 기호는 #, ㄷ은 [, ㄱ과 ㄴ은 <, 지름은 Ø, 곱하기는 X */
const plain = (text: string): string => flat(text.replace(/[\u3141\u25a1\u25a2\u25fb\u2b1c]/g, '#').replace(/[\u3137\u2acd\u228f]/g, '[').replace(/[\u3131\u3134\u2220\u221f]/g, '<').replace(/%%[cC]|[\u03c6\u03a6\u2300\u2205\u00f8]/g, '\u00d8')).toUpperCase().replace(/\u00d8/gi, '\u00d8').replace(/[\u00d7*\u2715]/g, 'X').replace(/(\d)\s*X\s*(?=[\d.])/g, '$1X').replace(/(\d)\s*\/\s*(?=\d)/g, '$1/').replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1').replace(/\s{2,}/g, ' ').replace(/\s?-\s?/g, '-');
/** 규격 앞의 개수: 2L-75×75×9 · 2-L75×75×9 */
const TIMES = /(?:^|[^\d.X-])([2-4])\s?-?\s?(?=(?:LA?|C|H|\[|<|PL)[- ]?\d)/;

/** 글에 든 규격 하나와 그 앞에 적은 개수, 그 앞의 글. 규격이 없으면 null */
export function readSection(text: string): { section: Section; n: number; head: string } | null {
  const s = plain(text);
  const many = TIMES.exec(s);
  const t = many ? s.slice(0, many.index) + ' '.repeat(many[0].length) + s.slice(many.index + many[0].length) : s;
  const got = sectionIn(t);
  const own = !!many && !!got && many.index <= got.at;
  return got && { section: got.section, n: own ? Number(many[1]) : 1, head: t.slice(0, own ? many.index : got.at).trim() };
}
function sectionIn(t: string): { section: Section; at: number } | null {
  const make = (m: RegExpExecArray, head: string, shape: Shape, [h, b, w, f]: readonly [number, number, number, number], to: Partial<Section> = {}, say: readonly (string | number)[] = [h, b, w, f].filter((v) => v)): { section: Section; at: number } | null => ({ section: { key: `${head}-${say.join('\u00d7')}`, shape, h, b, t: w, f, given: null, built: false, thin: false, ...to }, at: m.index });
  let m: RegExpExecArray | null;
  const of = (r: RegExp): RegExpExecArray | null => (m = r.exec(t));
  // 얇은 쪽이 살이고, 살은 폭의 반보다 얇다
  if (of(METRIC.H4)) {
    const [h, b, w, f] = [2, 3, 4, 5].map((i) => Number(m![i])) as [number, number, number, number];
    if (h >= 50 && b >= 40 && w < b / 2 && 2 * f < h) return make(m!, m![1]!.startsWith('B') ? 'BH' : m![1] === 'I' ? 'I' : 'H', 'H', [h, b, w, f], { built: m![1]!.startsWith('B') });
  }
  if (of(METRIC.T4)) {
    const [h, b, w, f] = [1, 2, 3, 4].map((i) => Number(m![i])) as [number, number, number, number];
    if (h >= 40 && b >= 40 && w < b / 2 && f < h) return make(m!, 'T', 'T', [h, b, w, f]);
  }
  if (of(METRIC.C4)) {
    const [h, b, w, f] = [1, 2, 3, 4].map((i) => Number(m![i])) as [number, number, number, number];
    if (h >= 40 && b >= 20 && f < b / 2 && w < h / 2) return f < w ? make(m!, 'C', 'lip', [h, b, f, w], {}, [h, b, w, f]) : make(m!, 'C', 'C', [h, b, w, f]);
  }
  for (const [r, head, shape] of [[INCH.box, 'HSS', 'box'], [INCH.L, 'L', 'L']] as const)
    if (of(r)) {
      const [a, b, w] = [num(m![1]), num(m![2]), num(m![3])];
      // 미터의 이름은 가장 작은 것도 한 변이 20 mm다
      if (a <= 24 && b <= 24 && (shape === 'box' || a <= 12) && w < Math.min(a, b) / 2 && w > 0) return make(m!, head, shape, [a * 25.4, b * 25.4, w * 25.4, 0], {}, [1, 2, 3].map((i) => wrote(m![i]!)));
    }
  if (of(METRIC.B3)) {
    const [a, b, w] = [1, 2, 3].map((i) => Number(m![i])) as [number, number, number];
    if (Math.min(a, b) >= 15 && w < Math.min(a, b) / 2) return make(m!, '\u25a1', 'box', [a, b, w, 0]);
  }
  if (of(METRIC.L3)) {
    const [a, b, w] = [1, 2, 3].map((i) => Number(m![i])) as [number, number, number];
    if (Math.min(a, b) >= 15 && w < Math.min(a, b) / 2) return make(m!, 'L', 'L', [a, b, w, 0]);
  }
  if (of(METRIC.C3)) {
    const [h, b, w] = [1, 2, 3].map((i) => Number(m![i])) as [number, number, number];
    if (h >= 40 && b >= 15 && w < b / 2) return make(m!, 'C', 'C', [h, b, w, w], { built: true }, [h, b, w]);
  }
  if (of(INCH.pipe)) {
    const [d, w] = [num(m![1]), num(m![2])];
    if (d <= 24 && w < 1 && w > 0) return make(m!, 'HSS', 'pipe', [d * 25.4, d * 25.4, w * 25.4, 0], {}, [1, 2].map((i) => wrote(m![i]!)));
  }
  if (of(METRIC.P2)) {
    const [d, w] = [Number(m![1]), Number(m![2])];
    if (d >= 15 && w < d / 2) return make(m!, '\u03c6', 'pipe', [d, d, w, 0], {}, [d, w]);
  }
  if (of(METRIC.B2)) {
    const [a, w] = [Number(m![1]), Number(m![2])];
    if (a >= 15) return w < a / 4 ? make(m!, '\u25a1', 'box', [a, a, w, 0]) : make(m!, '\u25a1', 'box', [a, w, 0, 0], { thin: true });
  }
  if (of(METRIC.F2)) {
    const [a, b] = [Number(m![1]), Number(m![2])];
    return make(m!, 'PL', 'plate', [Math.max(a, b), Math.min(a, b), Math.min(a, b), 0], {}, [Math.min(a, b), Math.max(a, b)]);
  }
  if (of(WEIGHT) && !(m![1] === 'M' && Number(m![2]) < 3)) {
    const [d, w] = [Number(m![2]), Number(m![3])];
    const metric = d >= 100;
    // ㄷ은 앞의 수가 18 in까지다. C-150×50은 두께가 빠진 것이다
    if (metric ? m![1] !== 'C' && m![1] !== 'S' : d >= 3 && d <= 44) return make(m!, m![1]!, 'named', [metric ? d : d * 25.4, 0, 0, 0], { given: metric ? w : w * LB_FT }, [d, w]);
  }
  if (of(METRIC.L2)) {
    const [a, w] = [Number(m![1]), Number(m![2])];
    if (a >= 15) return w < a / 4 ? make(m!, 'L', 'L', [a, a, w, 0]) : make(m!, 'L', 'L', [a, w, 0, 0], { thin: true });
  }
  if (of(METRIC.H2)) {
    const [h, b] = [Number(m![2]), Number(m![3])];
    if (h >= 50 && b >= 40) return make(m!, 'H', 'H', [h, b, 0, 0], { thin: true });
  }
  if (of(re(`(?:C|\\[)${J}${N}X${N}`))) {
    const [h, b] = [Number(m![1]), Number(m![2])];
    if (h >= 40 && b >= 20) return make(m!, 'C', 'C', [h, b, 0, 0], { thin: true });
  }
  return null;
}

/** 단면적(mm²). 이름에 없으면 null */
export function areaOf(s: Section, r = 0): number | null {
  if (s.thin || s.given !== null) return null;
  const { h, b, t, f } = s;
  const arc = (4 - Math.PI) * r * r;
  switch (s.shape) {
    case 'H': return 2 * b * f + (h - 2 * f) * t + (s.built ? 0 : arc);
    case 'T': return b * f + (h - f) * t + arc / 2;
    case 'C': return 2 * b * f + (h - 2 * f) * t + (s.built ? 0 : arc / 2);
    case 'L': return t * (h + b - t) + arc / 4;
    // 살의 가운데를 따라 편 것이 아니라 직각으로 접은 것
    case 'lip': return t * (h + 2 * b + 2 * f - 4 * t);
    case 'box': return 2 * t * (h + b - 2 * t);
    case 'pipe': return Math.PI * t * (h - t);
    case 'plate': return h * t;
    default: return null;
  }
}
/** 1 m의 무게(kg). 표준의 것을 넣었으면 그것. 모르면 null */
export function kgOf(s: Section, g: Given = {}): number | null {
  if (g.kg !== undefined) return g.kg;
  if (s.given !== null) return s.given;
  const a = areaOf(s, g.r);
  return a === null ? null : (a * DENSITY) / 1e6;
}
/** 둥근 데의 살이 빠져 표준보다 적은지: 압연한 것이고 표준의 무게도 반지름도 넣지 않았다 */
export const isShort = (s: Section, g: Given = {}): boolean => g.kg === undefined && g.r === undefined && s.given === null && !s.built && !s.thin && ['H', 'T', 'C', 'L'].includes(s.shape);
/** 넣은 표준의 무게가 이름의 치수에서 셈한 것과 얼마나 다른지(몫). 견줄 것이 없으면 null */
export function offBy(s: Section, g: Given): number | null {
  const own = s.given ?? kgOf(s, g.r === undefined ? {} : { r: g.r });
  return g.kg === undefined || own === null || !own ? null : g.kg / own - 1;
}
/**
 * 1 m에 칠하는 넓이(m²). all = 겉을 모두, top = 윗면을 뺌, wrap = 네모로 두름, wrapTop = 네모로 두르고 윗면을 뺌. 관은 바깥만이다. 이름에 치수가 없으면 null
 * 직각으로 본 둘레라 둥근 데가 있는 것보다 조금 넓다. 원형관에는 윗면이 없다
 */
export function skinOf(s: Section, how: Skin, g: Given = {}): number | null {
  if (g.skin !== undefined) return g.skin;
  if (s.given !== null || !s.b) return null;
  const { h, b, t, f } = s;
  if (how === 'wrap' || how === 'wrapTop') return (2 * h + (how === 'wrap' ? 2 : 1) * b) / 1000;
  if (!t) return null;
  const all = ((): number => {
    switch (s.shape) {
      case 'H': case 'C': return 2 * h + 4 * b - 2 * t;
      case 'T': case 'L': return 2 * (h + b);
      case 'lip': return 2 * h + 4 * b + 4 * f - 6 * t;
      case 'pipe': return Math.PI * h;
      case 'plate': return 2 * (h + t);
      default: return 2 * (h + b);
    }
  })();
  return (all - (how === 'top' && s.shape !== 'pipe' && s.shape !== 'plate' ? b : 0)) / 1000;
}
/** 평면에 두 줄로 그렸을 때의 사이(mm): 플랜지의 폭. 모르면 null. 네모관과 L은 놓인 쪽을 몰라 둘 다 */
export const wideOf = (s: Section): number[] => (s.b ? [...new Set(['box', 'L'].includes(s.shape) ? [s.b, s.h] : [s.b])] : []);
