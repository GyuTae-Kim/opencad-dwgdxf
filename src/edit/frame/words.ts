/**
 * 구조 평면과 보 · 기둥 일람표에 적힌 글 읽기(FRAMEQTY — 815차): 부호 · 단면 · 배근 · 단부와 중앙 · 층. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 부호는 수 앞의 글자로 가른다: G · B는 보, C는 기둥. 앞의 글자(2G1 · RG1 · LB1)와 뒤의 글자(G1A · G1-1)까지 모두 이름이다. 비슷한 이름을 같은 것으로 짐작하지 않는다
 *  - 단면은 폭 × 춤의 차례다. 머리글이 「D×B」면 바꿔 읽는다. 작은 쪽이 100보다 작으면(10 cm보다 얇은 보는 없다) 인치 도면에서는 인치, 아니면 cm다
 *  - 주근은 「개수-지름」의 합이다(4-D22 · 3-D25+2-D22 · 4/2-D22). 하나라도 모르는 글이 섞이면 읽지 않는다
 *  - 늑근 앞의 수는 다리의 수다(2-D10@200은 닫힌 늑근 하나). 「D10@100/200」처럼 간격이 둘이고 어디의 것인지 적지 않았으면 읽지 않는다
 */
import { SIZES, readBar } from '../rebar/words';

export type Kind = 'beam' | 'column';
export interface Bars {
  n: number;
  grade: string;
  d: number;
}
export interface Tie {
  /** 다리의 수. 적지 않았으면 2 */
  legs: number;
  grade: string;
  d: number;
  gap: number;
}
/** mm */
export type Size = { b: number; d: number } | { dia: number };
/** 층의 구간. 지하 1층은 -1, 지붕은 99 */
export type Span = [number, number];
export type Role = 'mark' | 'story' | 'size' | 'top' | 'bottom' | 'main' | 'tie' | 'sub' | 'web';
/** 외단 · 내단은 두 끝의 배근이 다른 것 */
export type Part = 'end' | 'mid' | 'ext' | 'int' | 'all';

export const flat = (s: string): string => s.normalize('NFKC').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u223c\u301c]/g, '~').trim();
const MARK = /^[A-Z0-9]{0,4}?([GBC])\d{1,3}(?:[A-Z]{1,2}|-\d{1,2}[A-Z]?)?$/;
/** 부호의 갈래. 부호가 아니면 null. 「B1F」는 지하 1층이다 */
export function kindOf(name: string): Kind | null {
  const m = name.length <= 10 && !/\dFL?$/.test(name) ? MARK.exec(name) : null;
  return m ? (m[1] === 'C' ? 'column' : 'beam') : null;
}
export const nameKey = (s: string): string => flat(s).toUpperCase().replace(/\s+/g, '');

/** 평면의 글 하나: 부호와, 함께 적은 단면. 부호로 시작하지 않으면 null */
export function planMark(text: string): { name: string; kind: Kind; rest: string } | null {
  const m = /^\(?\s*([A-Za-z0-9]{2,8}(?:-\d{1,2}[A-Za-z]?)?)\s*\)?(?:$|[\s(:,[]([\s\S]*)$)/.exec(flat(text));
  const name = m && m[1]!.toUpperCase();
  const kind = name ? kindOf(name) : null;
  return kind ? { name: name!, kind, rest: (m![2] ?? '').trim() } : null;
}
/** 일람표의 부호 칸: 이름들과 「2~5G1」의 층. 부호가 아닌 글이 섞이면 null */
export function markCell(text: string): { names: { name: string; kind: Kind }[]; span: Span | null } | null {
  let s = nameKey(text.replace(/[\n\r]+/g, ',')).replace(/^[(<[]|[)>\]]$/g, '');
  let span: Span | null = null;
  const lead = /^(B?\d{1,2}|R)F?[~-](B?\d{1,2}|R)F?(?=[A-Z])/.exec(s);
  if (lead && kindOf(s.slice(lead[0].length))) {
    const [a, b] = [floorOf(lead[1]!), floorOf(lead[2]!)];
    [span, s] = [[Math.min(a, b), Math.max(a, b)], s.slice(lead[0].length)];
  }
  const names = s.split(/[,/&\u00b7]+/).filter(Boolean).map((name) => ({ name, kind: kindOf(name) }));
  return names.length && names.every((x) => x.kind) ? { names: names as { name: string; kind: Kind }[], span } : null;
}
const floorOf = (s: string): number => (s === 'R' ? 99 : s.startsWith('B') ? -Number(s.slice(1)) : Number(s));

/** 층의 글: 「1~3F」 「지하1층」 「B2F~B1F」 「RF」 「2,3층」. bare = 층의 칸이라 수만 적어도 층이다. 층이 아니면 null, 모든 층이면 'all' */
export function floorsOf(text: string, bare = false): Span[] | 'all' | null {
  const s = nameKey(text).replace(/지하/g, 'B').replace(/지상/g, '').replace(/(?:옥탑|옥상|지붕|ROOF|PH)(?:층|F(?:L|LOOR)?)?\d?|RF(?:L|LOOR)?/g, 'R').replace(/(\d)(?:층|FL|F|階|层)/g, '$1F').replace(/[()]/g, '');
  if (/^(?:전층|모든층|각층|ALL(?:FLOORS?)?|全階|各階|全层|各层)$/.test(s)) return 'all';
  const out: Span[] = [];
  let sure = bare;
  for (const t of s.split(/[,/&\u00b7]+/)) {
    const m = /^(?:(B?)(\d{1,2})(F?)|(R))(?:[~-](?:(B?)(\d{1,2})(F?)|(R)))?$/.exec(t);
    if (!m) return null;
    const one = (b: string | undefined, n: string | undefined, r: string | undefined): number => (r ? 99 : (b ? -1 : 1) * Number(n));
    const a = one(m[1], m[2], m[4]);
    const z = m[6] === undefined && !m[8] ? a : one(m[5], m[6], m[8]);
    sure ||= !!(m[3] || m[4] || m[7] || m[8]);
    out.push([Math.min(a, z), Math.max(a, z)]);
  }
  return sure && out.length ? out : null;
}

const PAIR = /(\d{1,4}(?:,\d{3})?(?:\.\d{1,3})?)\s?(mm|cm|"|'')?\s?(?:\([A-Za-z]\))?\s?[xX\u00d7*\u2715]\s?[BbDdHh]?\s?=?\s?(\d{1,4}(?:,\d{3})?(?:\.\d{1,3})?)\s?(mm|cm|"|'')?/;
const ROUND = /(?:^|[^A-Za-z\d-])(?:D|%%[cC]|[\u03c6\u03a6\u00d8\u00f8\u2205\u2300\u03d5])\s?=?\s?(\d{3,4})(?![\d@])/;
const num = (s: string): number => Number(s.replace(',', ''));
/** 단면. inch = 인치 도면, swap = 머리글이 춤 × 폭 */
export function sizeOf(text: string, inch = false, swap = false): Size | null {
  const s = flat(text).replace(/[Bb]\s?[xX*]\s?[DdHh]\s?[=:]?/, '');
  const m = PAIR.exec(s);
  if (m) {
    const [a, b] = [num(m[1]!), num(m[3]!)];
    const u = m[4] ?? m[2];
    const k = u === 'mm' ? 1 : u === 'cm' ? 10 : u ? 25.4 : Math.min(a, b) < 100 ? (inch ? 25.4 : 10) : 1;
    // 배근의 「4x2」 같은 것은 단면이 아니다
    if (a * k < 90 || b * k < 90 || a * k > 5000 || b * k > 5000) return null;
    return swap ? { b: b * k, d: a * k } : { b: a * k, d: b * k };
  }
  const r = ROUND.exec(s);
  return r && num(r[1]!) >= 200 ? { dia: num(r[1]!) } : null;
}

const BARS = /(\d{1,3})(?:\s?[/+]\s?(\d{1,2}))?\s?[-xX\u00d7]\s?((?:(?:S|U|UL|E)?H)?D)\s?(\d{1,2})(?![\d.])/gi;
/** 주근의 합. 모르는 글이 섞이면 null */
export function barsOf(text: string): Bars[] | null {
  const s = flat(text);
  if (s.includes('@')) return null;
  const out: Bars[] = [];
  const left = s.replace(BARS, (_, a: string, b: string | undefined, g: string, d: string) => {
    const n = Number(a) + Number(b ?? 0);
    if (!(SIZES as readonly number[]).includes(Number(d)) || !n) return '?';
    const had = out.find((x) => x.d === Number(d) && x.grade === g.toUpperCase());
    if (had) had.n += n;
    else out.push({ n, grade: g.toUpperCase(), d: Number(d) });
    return '';
  });
  return out.length && /^(?:[\s+,/()]|[12]단)*$/.test(left) ? out : null;
}
/** 늑근 · 띠철근 하나 */
export function tieOf(text: string): Tie | null {
  const { said } = readBar(flat(text));
  return said && said.gap && said.n === null && said.of === 1 && said.faces === 1 ? { legs: Math.max(2, said.each === 1 ? 2 : said.each), grade: said.grade, d: said.d, gap: said.gap } : null;
}

const PARTS: [Part, RegExp][] = [
  ['ext', /외\s?단|\bEXT/i],
  ['int', /내\s?단|\bINT/i],
  ['end', /단\s?부|양\s?단|\bENDS?\b|\bSUPPORT|端\s?部|両\s?端|两\s?端|支座/i],
  ['mid', /중\s?앙|\bCEN(?:TER|TRE)?\b|\bMID|中\s?央|跨\s?中|中\s?间/i],
  ['all', /전\s?단면|전\s?체|\bALL\b|\bFULL\b|全\s?断面|全\s?长/i],
];
export const partOf = (text: string): Part | null => PARTS.find(([, re]) => re.test(flat(text)))?.[0] ?? null;
const ROLES: [Role, RegExp][] = [
  ['sub', /보조|\bSUB|副\s?(?:筋|帯筋|箍筋)|拉\s?筋/i],
  ['tie', /늑\s?근|스터럽|스트럽|띠\s?철근|띠\s?근|대\s?근|후\s?프|\bSTIRRUP|\bSTR\b|\bHOOP|\bTIES?\b|箍\s?筋|あばら|肋\s?筋|帯\s?筋/i],
  ['web', /표\s?피|복\s?부|\bSKIN|\bWEB|腹\s?筋|腰\s?筋/i],
  ['top', /상\s?부|상\s?단|\bTOP|上\s?(?:部|端|筋|铁)/i],
  ['bottom', /하\s?부|하\s?단|\bBOT|下\s?(?:部|端|筋|铁)/i],
  ['main', /주\s?근|주\s?철근|\bMAIN|\bVERT|主\s?筋|纵\s?筋/i],
  ['size', /크\s?기|단\s?면|규\s?격|치\s?수|형\s?[태상]|\bSIZE|\bSHAPE|形\s?[状狀]|\bSECTION|\bB\s?[x*\u00d7]\s?[DH]\b|\b[DH]\s?[x*\u00d7]\s?B\b|断\s?面|截\s?面|尺\s?寸/i],
  ['story', /^(?:층|층\s?별|STOR(?:Y|EY)|FLOOR|LEVEL|階|层|楼\s?层)$/i],
  ['mark', /부\s?호|기\s?호|보\s?명|기둥\s?명|\bMARK|\bSYMBOL|符\s?号|编\s?号|記\s?号/i],
];
/** 머리글의 뜻. 「전단면」은 단면이 아니라 어디인지다 */
export const roleOf = (text: string): Role | null => ((t) => ROLES.find(([, re]) => re.test(t))?.[0] ?? null)(flat(text).replace(/전\s?단면|全\s?断面/g, ''));
/** 머리글이 겹치면 좁은 뜻을: 「주근 | 상부」는 상부근 */
export const NARROW: readonly Role[] = ['sub', 'tie', 'web', 'top', 'bottom', 'main', 'size'];
/** 머리글이 춤 × 폭의 차례 */
export const swapped = (text: string): boolean => /\b[DH]\s?[x*\u00d7]\s?B\b|춤\s?[x*\u00d7]\s?폭/i.test(flat(text));
/** 같은 단면인지: 인치에서 옮긴 끝자리의 차이는 같은 것이다 */
export const sameSize = (a: Size, b: Size): boolean => ('dia' in a ? 'dia' in b && Math.abs(a.dia - b.dia) < 0.5 : 'b' in b && Math.abs(a.b - b.b) < 0.5 && Math.abs(a.d - b.d) < 0.5);
export const barsText = (l: readonly Bars[]): string => l.map((b) => `${b.n}-${b.grade}${b.d}`).join('+');
export const tieText = (t: Tie): string => `${t.legs > 2 ? `${t.legs}-` : ''}${t.grade}${t.d}@${t.gap}`;
export const sizeText = (s: Size): string => ('dia' in s ? `\u03c6${round(s.dia)}` : `${round(s.b)}\u00d7${round(s.d)}`);
const round = (v: number): number => Math.round(v * 10) / 10;
