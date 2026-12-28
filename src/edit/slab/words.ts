/**
 * 기초와 슬래브의 평면과 일람표에 적힌 글 읽기(SLABQTY — 817차): 부호 · 두께 · 크기 · 머리글 · 배근. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 부호는 수 앞의 글자로 가른다: S는 슬래브(S1 · 2S1 · RS1 · CS1), F와 FS · MAT는 기초(F1 · WF1 · MF1 · FS1). 글자와 수 사이의 줄표는 있으나 없으나 같다(F-1)
 *  - 기초가 독립 · 줄 · 온통 가운데 무엇인지는 이름이 아니라 일람표의 크기로 안다: 폭과 길이가 있으면 독립, 폭만 있으면 줄, 두께만 있으면 온통기초다
 *  - 배근은 「지름@간격」이나 「개수-지름」. 하나라도 모르는 글이 섞이면 읽지 않는다
 */
import { lengthIn } from '../finish/openings';
import { type Bars, barsOf, flat } from '../frame/words';
import { readBar } from '../rebar/words';

export type Family = 'foot' | 'slab' | 'pile';
const FOOT = /^(?:[A-Z]{0,3}F\d{1,3}|FS\d{1,3}|MAT\d{0,2})[A-Z]?(?:-\d{1,2}[A-Z]?)?$/;
const SLAB = /^[A-Z0-9]{0,3}?S\d{1,3}[A-Z]?(?:-\d{1,2}[A-Z]?)?$/;
/** 말뚝(819차): P1 · CP1 · PHC1. 펌프와 배관도 이렇게 적으므로 일람표에 지름이 있는 것만 쓴다 */
const PILE = /^(?:[A-Z]{0,2}P|PHC|RCD|PRD)\d{1,2}[A-Z]?(?:-\d{1,2})?$/;
export const markKey = (s: string): string => flat(s).toUpperCase().replace(/\s+/g, '').replace(/^([A-Z0-9]*[A-Z])-(?=\d)/, '$1');
/** 강재의 재질(SS400 · SUS304 · STS304)은 부호가 아니다 */
const STEEL = /^(?:SS|SM|STS|SUS|SHS|HSS)\d{3}[A-Z]?$/;
/** 부호의 갈래. 부호가 아니면 null. 「1F」 「B1F」는 층이다 */
export const familyOf = (name: string): Family | null => (name.length > 9 || STEEL.test(name) ? null : FOOT.test(name) ? 'foot' : SLAB.test(name) ? 'slab' : PILE.test(name) ? 'pile' : null);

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
export type Say = 'mark' | 'dia' | 't' | 'b' | 'l' | 'size' | 'short' | 'long' | 'x' | 'y' | 'top' | 'bottom' | 'end' | 'mid' | 'edge' | 'bar' | 'skip';
const SAYS: readonly (readonly [Say, RegExp])[] = [
  ['skip', /비\s?고|REMARK|\bNOTE|備\s?考|备\s?注|수\s?량|개\s?수|개\s?소|\bQTY|강\s?도|\bFCK|피\s?복|\bCOVER|버\s?림|잡\s?석|\bLEAN|레\s?벨|\bLEVEL|\bE\.?L\b/i],
  ['mark', /부\s?호|기\s?호|\bMARK|\bSYMBOL|符\s?号|编\s?号|記\s?号|(?:기초|슬래브|슬라브|바닥판?)\s?명/i],
  ['size', /크\s?기|규\s?격|치\s?수|\bSIZE|(?:\b|폭|길이)[ABDWX]\s?[x\u00d7*]\s?[ABDHLWY]\b|폭\s?[x\u00d7*]\s?(?:길이|두께|춤)|尺\s?寸|寸\s?法/i],
  ['dia', /지\s?름|직\s?경|외\s?경|\bDIA|^[\u03c6\u03a6\u00d8\u00f8\u2205\u2300]$|^\(?D\)?(?:\s?\(MM\))?$|直\s?径|直\s?徑|[杭桩]\s?径/i],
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

/** 둥근 기초의 크기 칸(819차): 「\u03c61500」 「\u00d81500\u00d7600」 「D=1500」. 배근의 지름(\u03c613 · D16)이면 null */
export function roundIn(text: string): { v: number[]; mm: boolean } | null {
  const m = /^(?:DIA\.?|D(?=\s?[=:]?\s?\d{3})|[\u03c6\u03a6\u00d8\u00f8\u2205\u2300])\s?[=:]?\s?(\d.*)$/i.exec(flat(text));
  const got = m && !m[1]!.includes('@') ? numbersIn(m[1]!) : null;
  return got && got.v.length < 3 && (got.mm || got.v[0]! < 10 || got.v[0]! >= 100) ? got : null;
}

// --- 말뚝(819차) -------------------------------------------------------------------------------

export interface PileSay {
  dia?: number;
  /** 관의 두께 */
  wall?: number;
  long?: number;
  /** 현장에서 타설하는 속이 찬 말뚝이면 참, 만들어 온 것(PHC · 강관)이면 거짓 */
  cast?: boolean;
}
const [CAST, MADE] = [/현장|타설|\bRCD|\bPRD|\bCAST|\bBORED|場所\s?打|灌注/i, /PHC|\bPC\b|강관|기성|\bSTEEL|\bPRECAST|既製|既成|预制|鋼管|钢管/i];
const PILE_DIA = /(?:(?:^|[^A-Z])D|DIA\.?|[\u03c6\u03a6\u00d8\u00f8\u2205\u2300]|PHC(?:\s?\(?[ABC]\)?(?:종|種)?)?\s?-?)\s?[=:]?\s?(\d{3,4})(?!\d)/i;
/** 말뚝의 일람표 한 칸. heads = 그 칸의 머리글들. 길이의 단위가 분명하지 않으면(100 ~ 999) 읽지 않고 'unread' */
export function pileIn(text: string, says: ReadonlySet<Say>, heads: readonly string[]): PileSay | 'unread' {
  const s = flat(text.replace(/\n/g, ' '));
  const out: PileSay = {};
  if (CAST.test(s)) out.cast = true;
  else if (MADE.test(s)) out.cast = false;
  if (says.has('skip')) return out;
  const metres = heads.some((h) => /\(\s?M\s?\)/i.test(flat(h)));
  /** 말뚝은 3 m보다 짧거나 100 m보다 길지 않다 */
  const long = (v: number, unit: boolean): number | null => ((x) => (x >= 3000 && x <= 100_000 ? x : null))(unit ? v : metres || v < 100 ? v * 1000 : v >= 1000 ? v : NaN);
  const alone = numbersIn(s);
  if (says.has('l')) {
    const v = alone?.v.length === 1 ? long(alone.v[0]!, alone.mm) : null;
    return v !== null ? { ...out, long: v } : /\d/.test(s) ? 'unread' : out;
  }
  // 「두께」의 칸
  if (says.has('t') && !says.has('dia')) return alone?.v.length === 1 ? { ...out, wall: alone.v[0]! } : /\d/.test(s) ? 'unread' : out;
  if (!says.has('dia') && !says.has('size') && !says.has('b')) return out;
  const named = PILE_DIA.exec(s);
  const dia = named ? Number(named[1]) : /^\d/.test(s) ? ((v) => (v === null ? null : alone?.mm ? v : v < 10 ? v * 1000 : v))(alone?.v[0] ?? null) : null;
  if (dia === null) return /\d{2}/.test(s) ? 'unread' : out;
  out.dia = dia;
  const rest = named ? s.slice(named.index + named[0].length) : s.replace(/^[\d.,]+/, '');
  const wall = /(?:[xX\u00d7*]|\bT\s?=?)\s?(\d{1,3})(?:\s?(?:T|THK|mm))?(?![\d.]|\s?m(?!m))/i.exec(rest);
  if (wall && Number(wall[1]) < dia / 2) out.wall = Number(wall[1]);
  const run = /(?:L\s?[=:]?|[xX\u00d7*])\s?(\d{1,2}(?:\.\d+)?)\s?m(?!m)|(?:L\s?[=:]?|[xX\u00d7*])\s?(\d{4,5})(?!\d)/i.exec(rest);
  if (run) ((v) => v !== null && (out.long = v))(long(Number(run[1] ?? run[2]), !run[1] ? true : false));
  return out;
}

// --- 말뚝의 배근(821차) ------------------------------------------------------------------------

/** 철근망: 주근의 합과, 띠철근이나 나선(coil)의 지름과 간격 */
export interface Cage {
  main?: Bars[];
  tie?: { grade: string; d: number; gap: number; coil: boolean };
}
const COIL = /나\s?선|스\s?파\s?이\s?럴|\bSPIRAL|螺\s?旋/i;
const HOOP = /띠\s?철\s?근|띠\s?근|대\s?근|후\s?프|\bHOOPS?\b|\bTIES?\b|帯\s?筋|箍\s?筋/i;
const NAMED = /주\s?(?:철\s?)?근|\bMAIN(?:\s?BARS?)?\b|主\s?筋|纵\s?筋|나\s?선\s?(?:철\s?)?근?|스\s?파\s?이\s?럴(?:\s?철?\s?근)?|\bSPIRAL(?:\s?(?:BARS?|HOOPS?))?\b|螺\s?旋\s?(?:箍?\s?筋)?|띠\s?철?\s?근|대\s?근|후\s?프|\bHOOPS?\b|\bTIES?\b|帯\s?筋|箍\s?筋/i;
/** 어느 높이의 것인지, 두부를 보강하는 것인지 적었다: 온 길이의 배근이 아니다 */
const SOME = /상\s?[부단]|하\s?[부단]|중\s?[앙간]|단\s?부|두\s?부|보\s?강|\bTOP|\bBOT|\bHEAD|\bUPPER|\bLOWER|\bCAP|上|下|頭|头|端/i;
const PILE_BAR = /(?:^|[^A-Z])[SUEH]{0,3}D\s?\d{1,2}(?![\d.])|[\u03c6\u03a6\u00d8\u00f8\u2205\u2300]\s?\d{1,2}(?![\d.])/i;
/** 말뚝의 칸에 적힌 배근. heads = 그 칸의 머리글들. 배근의 글이 아니면 null, 온 길이의 것인지 모르거나 읽지 못하면 'unread' */
export function cageIn(text: string, heads: readonly string[]): Cage | 'unread' | null {
  const all = flat(text);
  if (!PILE_BAR.test(all)) return null;
  const head = heads.map(flat).join(' ');
  if (SOME.test(all) || SOME.test(head)) return 'unread';
  const out: Cage = {};
  // 「주근 16-D25 띠철근 D13@200」처럼 한 칸에 적은 것은 이름의 앞에서 끊는다
  const cuts: number[] = [];
  for (let at = 0, m = NAMED.exec(all); m; m = NAMED.exec(all.slice(at))) (cuts.push(at + m.index), (at += m.index + m[0].length));
  const parts = [0, ...cuts, all.length].flatMap((a, i, l) => (i + 1 < l.length ? [all.slice(a, l[i + 1])] : [])).flatMap((s) => s.split(/[\n;,]/));
  for (const part of parts) {
    const bare = part.replace(NAMED, '').replace(/^[\s:=/().-]+|[\s:=/(.-]+$/g, '').replace(/^\((.*)\)$/, '$1');
    if (!bare || bare === ')') continue;
    if (!bare.includes('@') && !/C\.?T\.?C/i.test(bare)) {
      const main = barsOf(bare);
      if (!main || out.main) return 'unread';
      out.main = main;
      continue;
    }
    const got = /^(?:(?:[SUEH]{0,3}D)\s?\d{1,2}|[\u03c6\u03a6\u00d8\u00f8\u2205\u2300]\s?\d{1,2})\s?(?:@|C\.?T\.?C\.?)\s?[\d,]+\s?(?:mm)?$/i.test(bare) ? (barsIn(bare)?.bars[0] ?? null) : null;
    const named = NAMED.exec(part)?.[0] ?? '';
    const [coil, hoop] = COIL.test(named) || HOOP.test(named) ? [COIL.test(named), HOOP.test(named)] : [COIL.test(head), HOOP.test(head)];
    if (!got || got.gap === null || out.tie || (coil && hoop)) return 'unread';
    out.tie = { grade: got.grade, d: got.d, gap: got.gap, coil };
  }
  return out.main || out.tie ? out : 'unread';
}
export const cageText = (c: Cage): string => [...(c.main ?? []).map((b) => `${b.n}-${b.grade}${b.d}`), ...(c.tie ? [`${c.tie.grade}${c.tie.d}@${c.tie.gap}${c.tie.coil ? ' S' : ''}`] : [])].join(' ');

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
