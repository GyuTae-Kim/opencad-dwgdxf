/**
 * 기초와 슬래브의 평면과 일람표에 적힌 글 읽기(SLABQTY — 817차): 부호 · 두께 · 크기 · 머리글 · 배근. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 부호는 수 앞의 글자로 가른다: S는 슬래브(S1 · 2S1 · RS1 · CS1), F와 FS · MAT는 기초(F1 · WF1 · MF1 · FS1). 글자와 수 사이의 줄표는 있으나 없으나 같다(F-1)
 *  - 기초가 독립 · 줄 · 온통 가운데 무엇인지는 이름이 아니라 일람표의 크기로 안다: 폭과 길이가 있으면 독립, 폭만 있으면 줄, 두께만 있으면 온통기초다
 *  - 배근은 「지름@간격」이나 「개수-지름」. 하나라도 모르는 글이 섞이면 읽지 않는다
 */
import { lengthIn } from '../finish/openings';
import { flat } from '../frame/words';
import { readBar } from '../rebar/words';

export type Family = 'foot' | 'slab';
const FOOT = /^(?:[A-Z]{0,3}F\d{1,3}|FS\d{1,3}|MAT\d{0,2})[A-Z]?(?:-\d{1,2}[A-Z]?)?$/;
const SLAB = /^[A-Z0-9]{0,3}?S\d{1,3}[A-Z]?(?:-\d{1,2}[A-Z]?)?$/;
export const markKey = (s: string): string => flat(s).toUpperCase().replace(/\s+/g, '').replace(/^([A-Z0-9]*[A-Z])-(?=\d)/, '$1');
/** 강재의 재질(SS400 · SUS304 · STS304)은 부호가 아니다 */
const STEEL = /^(?:SS|SM|STS|SUS|SHS|HSS)\d{3}[A-Z]?$/;
/** 부호의 갈래. 부호가 아니면 null. 「1F」 「B1F」는 층이다 */
export const familyOf = (name: string): Family | null => (name.length > 9 || STEEL.test(name) ? null : FOOT.test(name) ? 'foot' : SLAB.test(name) ? 'slab' : null);

/** 평면의 글 하나: 부호와, 함께 적은 두께. 부호로 시작하지 않으면 null */
export function planBase(text: string): { name: string; family: Family; t: number | null } | null {
  const m = /^[(<[]?\s*([A-Za-z0-9]{1,6}(?:\s?-\s?\d{1,2}[A-Za-z]?){0,2})\s*[)>\]]?(?:$|[\s(:,[]([\s\S]*)$)/.exec(flat(text));
  const name = m && markKey(m[1]!);
  const family = name ? familyOf(name) : null;
  return family ? { name: name!, family, t: wroteThick(m![2] ?? '') } : null;
}
/** 「T=150」 「THK.150」 「150T」 */
function wroteThick(text: string): number | null {
  const m = /(?:THK|\bT|\bD|\bH|두께)\s?[.=:]{0,2}\s?(\d{2,4})(?!\d|\s?[xX\u00d7@])|(?:^|\D)(\d{2,4})\s?(?:THK|T)\b/i.exec(text);
  return m ? Number(m[1] ?? m[2]) : null;
}
/** 일람표의 부호 칸: 이름들. 부호가 아닌 글이 섞이면 null */
export function markNames(text: string): { name: string; family: Family }[] | null {
  const list = text.replace(/[\n\r]+/g, ',').split(/[,/&\u00b7]+/).map(markKey).map((s) => s.replace(/^[(<[]|[)>\]]$/g, '')).filter(Boolean).map((name) => ({ name, family: familyOf(name) }));
  return list.length && list.every((x) => x.family) ? (list as { name: string; family: Family }[]) : null;
}

/** 머리글이 말하는 것. size는 축의 차례(B · L · T)를 함께 */
export type Say = 'mark' | 't' | 'b' | 'l' | 'size' | 'short' | 'long' | 'x' | 'y' | 'top' | 'bottom' | 'end' | 'mid' | 'edge' | 'bar' | 'skip';
const SAYS: readonly (readonly [Say, RegExp])[] = [
  ['skip', /비\s?고|REMARK|\bNOTE|備\s?考|备\s?注|수\s?량|개\s?수|개\s?소|\bQTY|강\s?도|\bFCK|피\s?복|\bCOVER|버\s?림|잡\s?석|\bLEAN|레\s?벨|\bLEVEL|\bE\.?L\b/i],
  ['mark', /부\s?호|기\s?호|\bMARK|\bSYMBOL|符\s?号|编\s?号|記\s?号|(?:기초|슬래브|슬라브|바닥판?)\s?명/i],
  ['size', /크\s?기|규\s?격|치\s?수|\bSIZE|(?:\b|폭|길이)[ABDWX]\s?[x\u00d7*]\s?[ABDHLWY]\b|폭\s?[x\u00d7*]\s?(?:길이|두께|춤)|尺\s?寸|寸\s?法/i],
  ['t', /두\s?께|\bTHK|\bTHICK|\bDEPTH|^\(?[TDH]\)?(?:\s?\(MM\))?$|춤|높\s?이|厚/i],
  ['b', /^\(?B\)?(?:\s?\(MM\))?$|^폭|너\s?비|가\s?로|\bWIDTH|^幅|^宽/i],
  ['l', /^\(?L\)?(?:\s?\(MM\))?$|^길\s?이|세\s?로|\bLENGTH|^長|^长/i],
  ['short', /단\s?변|\bSHORT|短\s?(?:辺|边|邊|向)/i],
  ['long', /장\s?변|\bLONG|長\s?辺|长\s?(?:边|向)/i],
  ['x', /(?:^|[^A-Z])X\s?-?\s?(?:방\s?향|DIR|方向|$)/i],
  ['y', /(?:^|[^A-Z])Y\s?-?\s?(?:방\s?향|DIR|方向|$)/i],
  ['top', /상\s?부|상\s?단|\bTOP|上\s?(?:部|端|筋|铁|层)/i],
  ['bottom', /하\s?부|하\s?단|\bBOT|下\s?(?:部|端|筋|铁|层)/i],
  ['edge', /외\s?단|내\s?단|\bEXT|\bINT\b|\bINTERIOR/i],
  ['end', /단\s?부|양\s?단|\bENDS?\b|\bSUPPORT|端\s?部|支座/i],
  ['mid', /중\s?앙|\bCEN(?:TER|TRE)?\b|\bMID|中\s?央|跨\s?中/i],
  ['bar', /배\s?근|철\s?근|\bREINF|\bBARS?\b|\bREBAR|配\s?筋|钢\s?筋|鉄\s?筋/i],
];
/** 값이 든 칸의 글은 머리글이 아니다 */
export function saysOf(text: string): Set<Say> {
  const s = flat(text);
  const out = new Set<Say>();
  if (!s || s.length > 60 || /@|\d\s?-\s?[SUEH]{0,3}D\d|\d{3}/i.test(s)) return out;
  for (const [k, re] of SAYS) if (re.test(s)) out.add(k);
  if (out.has('skip')) return new Set(['skip']);
  if (/상\s?[\u00b7\u318d.,&/+]?\s?하|\bT\s?[&/+]\s?B\b|TOP\s?(?:&|AND|\/|\+)\s?BOT|복\s?배\s?근|上\s?下/i.test(s)) (out.add('top'), out.add('bottom'));
  // 「전단면」 · 「양방향」처럼 어디나인 것은 적지 않은 것과 같다
  if (out.has('size')) for (const k of ['b', 'l', 't'] as const) out.delete(k);
  return out;
}
/** 크기 칸의 축: 「B×L×H」는 b l t, 「폭×두께」는 b t. 적지 않았으면 null */
export function axesOf(text: string): ('b' | 'l' | 't')[] | null {
  const m = /[가-힣A-Z]+(?:\s?[x\u00d7*]\s?[가-힣A-Z]+)+/i.exec(flat(text));
  if (!m) return null;
  const one = (w: string, i: number): 'b' | 'l' | 't' | null => (/^(?:H|T|D|두께|춤|높이)$/i.test(w) ? 't' : /^(?:L|Y|길이|세로)$/i.test(w) ? 'l' : /^(?:B|A|X|W|폭|가로|너비)$/i.test(w) ? (i ? 'l' : 'b') : null);
  const got = m[0].split(/\s?[x\u00d7*]\s?/i).map(one);
  return got.every((x) => x) && new Set(got).size === got.length ? (got as ('b' | 'l' | 't')[]) : null;
}
/** 크기의 수들(도면에 적힌 그대로). 피트와 인치로 적은 것은 feet로 알린다 */
export function numbersIn(text: string): { v: number[]; mm: boolean } | null {
  const s = flat(text).replace(/\((?:MM|[BLHTDW])\)/gi, '').trim();
  const parts = s.split(/\s?[xX\u00d7*]\s?/).map((p) => p.trim().replace(/^(?:THK\.?|[BLHTDW])\s?[=:]?\s?(?=\d)/i, '').replace(/(\d)\s?(?:THK|T)$/i, '$1'));
  const v = parts.map(lengthIn);
  return parts.length <= 3 && v.every((x) => x !== null && x > 0) ? { v: v as number[], mm: /['"\u2032\u2033]|\d\s?(?:mm|cm|m)\b/i.test(s) } : null;
}

export interface Bar {
  grade: string;
  d: number;
  /** 간격(mm)과 한 자리의 가닥. 개수로 적은 것이면 gap이 null이고 n이 모두의 수 */
  gap: number | null;
  n: number;
}
/** 배근 한 줄. 여러 지름이 번갈아 놓이면 저마다 간격의 두 배다(814차와 같음). 모르는 글이 섞이면 null */
export function barsIn(text: string): { bars: Bar[]; both: boolean; ways: boolean } | null {
  const first = readBar(flat(text));
  if (!first.said) return null;
  const all = Array.from({ length: first.said.of }, (_, i) => readBar(flat(text), i).said!);
  if (all.some((x) => !x || (x.gap === null && x.n === null) || (x.gap !== null && x.n !== null))) return null;
  // 지름마다 간격의 몇 배인지
  return { bars: all.map((x) => ({ grade: x.grade, d: x.d, gap: x.gap === null ? null : x.gap * x.of, n: x.gap === null ? x.n! : x.each })), both: first.said.faces === 2, ways: first.said.ways };
}
export const barText = (b: Bar): string => (b.gap === null ? `${b.n}-${b.grade}${b.d}` : `${b.n > 1 ? `${b.n}-` : ''}${b.grade}${b.d}@${b.gap}`);
