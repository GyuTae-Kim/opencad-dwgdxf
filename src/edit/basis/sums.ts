/**
 * 면적 산출 근거(AREABASIS — 798차)의 셈과 표: 조각의 길이를 고른 자릿수로 적고, 적은 수로만 곱하고 더한다. 그래서 표를 받은 사람이 다시 셈해도 같다.
 *  - 적은 수는 정수로 셈한다(끝자리 하나가 1): 소수를 이진수로 더하면 끝자리가 어긋난다. 원주율과 사인이 드는 활꼴과 원만 적은 반지름과 각으로 셈해 넓이의 자릿수로 적는다
 *  - 길이도 넓이도 반올림이나 버림을 고른다. 좌표와 잰 넓이는 늘 반올림이다. 어느 나라의 규칙인지는 말하지 않는다
 *  - 잰 넓이와 적은 합이 다르면 얼마나 다른지 방마다 적는다. 적으면 0이 되는 얇은 조각은 표에 넣지 않고 수와 넓이를 적는다
 *  - AutoCAD에서 찾지 못한 기능이라 모두 정한 것이다
 */
import type { ExtractResult } from '../extract';
import type { XCell } from '../util/xlsx';
import { type Part, type Pt, type Shapes, type Split, partArea, partSize, topOf } from './split';

export type Ending = 'round' | 'floor';
export interface Digits {
  len: number;
  area: number;
  cutLen: Ending;
  cutArea: Ending;
}
/** 각의 자릿수: 0.01° */
const DEG = 2;

const ten = (n: number): bigint => 10n ** BigInt(n);
/** 좌표의 끝자리 때문에 3.605가 3.6049999로 읽혀 한 자리 내려가지 않게 */
const HAIR = 1e-5;
/** 0 이상인 수를 자릿수 d의 정수로 */
const whole = (v: number, d: number, how: Ending): bigint => BigInt(Math.floor(v * 10 ** d + (how === 'round' ? 0.5 : 0) + HAIR));
const signed = (v: number, d: number): bigint => (v < 0 ? -whole(-v, d, 'round') : whole(v, d, 'round'));
/** 자릿수 from의 정수를 to로 줄이거나 늘린다(0 이상) */
function fitTo(n: bigint, from: number, to: number, how: Ending): bigint {
  if (from <= to) return n * ten(to - from);
  const by = ten(from - to);
  return (n + (how === 'round' ? by / 2n : 0n)) / by;
}
/** 적는 글: 자릿수만큼 0을 채운다 */
export function told(n: bigint, d: number): string {
  const s = String(n < 0n ? -n : n).padStart(d + 1, '0');
  return (n < 0n ? '−' : '') + (d ? `${s.slice(0, -d)}.${s.slice(-d)}` : s);
}

/** 조각 한 줄 */
export interface Line {
  part: Part;
  /** 적은 두 수: 가로와 세로, 밑변과 높이, 반지름과 각(0.01°). 원은 둘째가 0이다 */
  a: bigint;
  b: bigint;
  /** 사다리꼴의 윗변 */
  c?: bigint;
  /** 적은 넓이. 빼는 것은 음수 */
  area: bigint;
  /** 산출식 */
  text: string;
}
/** 좌표로 셈한 고리 하나 */
export interface Ring {
  sign: 1 | -1;
  /** 점마다 X · Y · (다음 Y − 앞 Y) · X에 그것을 곱한 것 */
  rows: { x: bigint; y: bigint; dy: bigint; twice: bigint }[];
  twice: bigint;
  area: bigint;
}
export interface Basis {
  lines: Line[];
  rings: Ring[];
  /** 적은 넓이의 합 */
  sum: bigint;
  /** 잰 넓이를 반올림한 것 */
  real: bigint;
  /** 적으면 0이라 뺀 얇은 조각의 수와 넓이(적는 단위의 제곱) */
  thin: { n: number; area: number };
}

function lineOf(part: Part, k: number, d: Digits): Line {
  const [p, q] = partSize(part);
  const a = whole(p * k, d.len, d.cutLen);
  const of = (n: bigint, text: string, b: bigint): Line => ({ part, a, b, area: part.sign < 0 ? -n : n, text });
  const A = told(a, d.len);
  if (part.kind === 'rect' || part.kind === 'tri') {
    const b = whole(q * k, d.len, d.cutLen);
    // 세모는 반으로 나누므로 5를 곱해 한 자리를 늘린다
    const half = part.kind === 'tri';
    return of(fitTo(half ? a * b * 5n : a * b, 2 * d.len + (half ? 1 : 0), d.area, d.cutArea), `${A} × ${told(b, d.len)}${half ? ' ÷ 2' : ''}`, b);
  }
  if (part.kind === 'trap') {
    const [b, c] = [whole(q * k, d.len, d.cutLen), whole(topOf(part) * k, d.len, d.cutLen)];
    return { ...of(fitTo((a + c) * b * 5n, 2 * d.len + 1, d.area, d.cutArea), `(${A} + ${told(c, d.len)}) × ${told(b, d.len)} ÷ 2`, b), c };
  }
  const r = Number(a) / 10 ** d.len;
  if (part.kind === 'disc') return of(whole(Math.PI * r * r, d.area, d.cutArea), `π × ${A}²`, 0n);
  const b = whole((q * 180) / Math.PI, DEG, d.cutLen);
  const t = ((Number(b) / 10 ** DEG) * Math.PI) / 180;
  const D = told(b, DEG);
  return of(whole((r * r * (t - Math.sin(t))) / 2, d.area, d.cutArea), `${A}² ÷ 2 × (π × ${D} ÷ 180 − sin ${D}°)`, b);
}

function ringOf(pts: readonly Pt[], sign: 1 | -1, k: number, d: Digits): Ring {
  const at = pts.map((p) => ({ x: signed(p.x * k, d.len), y: signed(p.y * k, d.len) }));
  // 적으면 같은 점은 하나로
  const own = at.filter((p, i) => ((q) => p.x !== q.x || p.y !== q.y)(at[(i + 1) % at.length]!));
  const rows = own.map(({ x, y }, i) => ((dy) => ({ x, y, dy, twice: x * dy }))(own[(i + 1) % own.length]!.y - own[(i + own.length - 1) % own.length]!.y));
  const twice = rows.reduce((s, r) => s + r.twice, 0n);
  const n = fitTo((twice < 0n ? 0n : twice) * 5n, 2 * d.len + 1, d.area, d.cutArea);
  return { sign, rows, twice, area: sign < 0 ? -n : n };
}

/** 방 하나의 근거. k = 도면 단위 1이 적는 단위로 얼마인지, real = 잰 넓이(도면 단위의 제곱) */
export function basisOf(split: Split, real: number, k: number, d: Digits, method: Shapes | 'xy'): Basis {
  const xy = method === 'xy' || !split.ok;
  const all = split.parts.filter((p) => !xy || p.kind === 'seg' || p.kind === 'disc').map((p) => lineOf(p, k, d));
  const none = (l: Line): boolean => l.a === 0n || (l.b === 0n && l.part.kind !== 'disc');
  const thin = all.filter(none);
  const lines = all.filter((l) => !none(l));
  const rings = xy ? split.rings.map((r) => ringOf(r.pts, r.sign, k, d)) : [];
  const sum = [...lines, ...rings].reduce((s, l) => s + l.area, 0n);
  return { lines, rings, sum, real: whole(real * k * k, d.area, 'round'), thin: { n: thin.length, area: thin.reduce((s, l) => s + Math.abs(partArea(l.part)), 0) * k * k } };
}

/**
 * 이 길이들을 어긋남 없이 적는 가장 적은 자릿수(2 아니면 3). 0.001까지 적어도 남는 것이 많으면 2다
 */
export function digitsFor(sizes: readonly number[]): number {
  const clean = (d: number): number => sizes.filter((v) => Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) < 1e-3).length;
  return clean(2) === sizes.length ? 2 : clean(3) > 0.5 * sizes.length ? 3 : 2;
}

// --- 표 -------------------------------------------------------------------------------

export interface Entry {
  /** 방의 번호 */
  no: number;
  name: string;
  use: string;
  floor: string;
  basis: Basis;
  /** 소계의 비고 */
  notes: string[];
}
type Word = (ko: string) => string;
/** 표에 쓰는 낱말들(도면 글꼴로 그릴 수 있는지 볼 때) */
export const BASIS_WORDS = ['면적 산출 근거', '번호', '이름', '산출식', '면적', '비고', '소계', '합계', '모든 층', '층을 적지 않음', '용도를 적지 않음', '잰 넓이', '차이', '배면적', '네모', '세모', '사다리꼴', '활꼴', '원', '점', '대지의 넓이', '건축 면적({0}) ÷ 대지', '건축 면적 ÷ 대지', '연면적({0}) ÷ 대지', '연면적 ÷ 대지'];
const KIND: Record<Part['kind'], string> = { rect: '네모', tri: '세모', trap: '사다리꼴', seg: '활꼴', disc: '원' };

/** 조각의 번호: 방의 번호와 그 안의 차례. 다른 방을 고쳐도 바뀌지 않는다 */
export const tagOf = (no: number, i: number): string => `${no}-${i + 1}`;
const both = <T>(l: readonly T[], f: (x: T) => string): string[] => [...new Set(l.map(f))];
const sumOf = (l: readonly Entry[]): bigint => l.reduce((s, e) => s + e.basis.sum, 0n);
/** 어느 방들을 더했는지 */
const added = (l: readonly Entry[]): string => (l.length > 1 ? l.map((e) => e.no).join(' + ') : '');

interface Group {
  label: string;
  list: Entry[];
}
/** 층마다, 그 안에서 용도마다. 적힌 차례대로. 모두 비었으면 묶지 않는다 */
function groups(all: readonly Entry[], word: Word): { floors: Group[]; uses: (l: readonly Entry[]) => Group[]; byFloor: boolean; byUse: boolean } {
  const [byFloor, byUse] = [all.some((e) => e.floor), all.some((e) => e.use)];
  const group = (l: readonly Entry[], key: 'floor' | 'use', none: string): Group[] => both(l, (e) => e[key]).map((v) => ({ label: v || word(none), list: l.filter((e) => e[key] === v) }));
  return { floors: byFloor ? group(all, 'floor', '층을 적지 않음') : [{ label: '', list: [...all] }], uses: (l) => (byUse ? group(l, 'use', '용도를 적지 않음') : [{ label: '', list: [...l] }]), byFloor, byUse };
}

const gapText = ({ basis: b, notes }: Entry, d: Digits, word: Word): string[] => [...(b.sum === b.real ? [] : [`${word('잰 넓이')} ${told(b.real, d.area)}, ${word('차이')} ${b.sum > b.real ? '+' : ''}${told(b.sum - b.real, d.area)}`]), ...notes];

/** 대지의 넓이와 견줄 것(821차). 넣었을 때만 적는다. 법의 한도는 말하지 않는다 */
export interface Site {
  /** 적은 그대로의 글(m²) */
  area: string;
  /** 건축 면적으로 볼 층. null이면 적지 않고, ''은 층을 적지 않은 것들 */
  foot: string | null;
  /** 연면적에 넣지 않을 층들 */
  out: readonly string[];
  /** 넓이를 받은 도면의 둘레들의 핸들(822차). 비면 넣은 수다 */
  of?: readonly string[];
}
export const NO_SITE: Site = { area: '', foot: null, out: [] };
/** 비율의 자릿수(%) */
const RATE = 2;
interface Rate {
  name: string;
  /** 산출식과 값(%) */
  text: string;
  value: bigint;
  /** 더한 층들 */
  floors: string[];
}
/** 적은 글을 정수와 자릿수로. 0보다 큰 수가 아니면 null */
export function plainOf(s: string): { n: bigint; p: number } | null {
  const m = /^(\d{1,12})(?:\.(\d{1,4}))?$/.exec(s.trim());
  const n = m ? BigInt(m[1]! + (m[2] ?? '')) : 0n;
  return n > 0n ? { n, p: m![2]?.length ?? 0 } : null;
}
/** 대지에 견준 비율들: 적은 합을 적은 대지의 넓이로 나눈다. 끝맺는 법은 넓이와 같다 */
function ratesOf(all: readonly Entry[], d: Digits, site: Site, word: Word): Rate[] {
  const land = plainOf(site.area);
  if (!land) return [];
  const floors = both(all, (e) => e.floor);
  const label = (f: string): string => f || word('층을 적지 않음');
  const rate = (name: string, on: string[]): Rate => {
    const sum = sumOf(all.filter((e) => on.includes(e.floor)));
    const [n, by] = [(sum < 0n ? 0n : sum) * ten(land.p + 2 + RATE), land.n * ten(d.area)];
    return { name, text: `${told(sum, d.area)} ÷ ${told(land.n, land.p)} × 100`, value: d.cutArea === 'round' ? (2n * n + by) / (2n * by) : n / by, floors: on };
  };
  const kept = floors.filter((f) => !site.out.includes(f));
  return [
    ...(site.foot !== null && floors.includes(site.foot) ? [rate(floors.length === 1 && !site.foot ? word('건축 면적 ÷ 대지') : word('건축 면적({0}) ÷ 대지').replace('{0}', label(site.foot)), [site.foot])] : []),
    ...(kept.length ? [rate(kept.length < floors.length ? word('연면적({0}) ÷ 대지').replace('{0}', kept.map(label).join(' + ')) : word('연면적 ÷ 대지'), kept)] : []),
  ];
}

export interface Sheet extends ExtractResult {
  /** 줄마다의 꼴: 조각 · 소계 · 묶음의 이름 · 합계 */
  kinds: ('part' | 'sub' | 'head' | 'sum')[];
}

/** 도면과 종이에 넣는 표. unit = 적는 단위(m). 좌표로 셈한 방이 하나라도 있으면 점의 칸이 든다 */
export function basisSheet(all: readonly Entry[], d: Digits, unit: string, word: Word, site: Site = NO_SITE): Sheet {
  const xy = all.some((e) => e.basis.rings.length);
  const sq = unit && ` (${unit}²)`;
  const rows: string[][] = [];
  const kinds: Sheet['kinds'] = [];
  const put = (kind: Sheet['kinds'][number], no: string, name: string, text = '', area = '', note = '', pt: [string, string, string] = ['', '', '']): void => {
    kinds.push(kind);
    rows.push([no, name, ...(xy ? pt.slice(0, 2) : []), text, ...(xy ? [pt[2]] : []), area, note]);
  };
  const room = (e: Entry): void => {
    const { lines, rings, sum } = e.basis;
    let i = 0;
    const name = (): string => (i ? '' : e.name);
    for (const r of rings) {
      r.rows.forEach((p, n) => {
        put('part', tagOf(e.no, i), name(), `${told(p.x, d.len)} × (${told(r.rows[(n + 1) % r.rows.length]!.y, d.len)} − ${paren(told(r.rows[(n + r.rows.length - 1) % r.rows.length]!.y, d.len))})`, '', '', [told(p.x, d.len), told(p.y, d.len), told(p.twice, 2 * d.len)]);
        i++;
      });
      put('part', '', '', `${r.sign < 0 ? '−' : ''}${told(r.twice, 2 * d.len)} ÷ 2`, told(r.area, d.area));
    }
    for (const l of lines) {
      put('part', tagOf(e.no, i), name(), (l.area < 0n || l.part.sign < 0 ? '− ' : '') + l.text, told(l.area, d.area));
      i++;
    }
    put('sub', String(e.no), [e.name, word('소계')].filter(Boolean).join(' '), '', told(sum, d.area), gapText(e, d, word).join(' / '));
  };
  const total = (name: string, l: readonly Entry[]): void => put('sum', '', [name, word('합계')].filter(Boolean).join(' '), added(l), told(sumOf(l), d.area));
  const { floors, uses, byFloor, byUse } = groups(all, word);
  for (const f of floors) {
    if (byFloor) put('head', '', f.label);
    for (const u of uses(f.list)) {
      if (byUse) put('head', '', u.label);
      u.list.forEach(room);
      if (byUse) total([f.label, u.label].filter(Boolean).join(' '), u.list);
    }
    if (byFloor) total(f.label, f.list);
  }
  if (byUse && byFloor && floors.length > 1) for (const u of uses(all)) total(`${word('모든 층')} ${u.label}`, u.list);
  total('', all);
  const rates = ratesOf(all, d, site, word);
  if (rates.length) put('sum', '', word('대지의 넓이'), '', ((l) => told(l.n, l.p))(plainOf(site.area)!));
  for (const r of rates) put('sum', '', r.name, r.text, `${told(r.value, RATE)} %`);
  return { columns: [word('번호'), word('이름'), ...(xy ? [`X${unit && ` (${unit})`}`, `Y${unit && ` (${unit})`}`] : []), word('산출식'), ...(xy ? [word('배면적')] : []), word('면적') + sq, word('비고')], rows, kinds };
}
const paren = (s: string): string => (s.startsWith('−') ? `(${s})` : s);

/** CSV: 줄마다 층 · 용도 · 이름이 있고 두 수가 저마다 한 칸이라 표 계산에서 다시 셈할 수 있다. 빼는 것의 부호는 넓이에 있다 */
export function basisCsv(all: readonly Entry[], d: Digits, unit: string, word: Word, site: Site = NO_SITE): ExtractResult {
  /** 사다리꼴이 있으면 윗변의 칸이 하나 더 있다 */
  const trap = all.some((e) => e.basis.lines.some((l) => l.c !== undefined));
  const plain = (n: bigint, s: number): string => told(n, s).replace('−', '-');
  const u = unit && ` (${unit})`;
  const rows: string[][] = [];
  const { floors, uses, byFloor, byUse } = groups(all, word);
  for (const f of floors) {
    for (const g of uses(f.list)) {
      for (const e of g.list) {
        const own = [e.floor, e.use];
        let i = 0;
        for (const r of e.basis.rings) {
          for (const p of r.rows) rows.push([...own, tagOf(e.no, i++), e.name, word('점'), plain(p.x, d.len), plain(p.y, d.len), '', plain(p.twice, 2 * d.len), '', '', '', '']);
          rows.push([...own, '', e.name, word('배면적'), '', '', `${plain(r.twice, 2 * d.len)} ÷ 2`, plain(r.twice, 2 * d.len), plain(r.area, d.area), '', '', '']);
        }
        for (const l of e.basis.lines) rows.push([...own, tagOf(e.no, i++), e.name, word(KIND[l.part.kind]), plain(l.a, d.len), l.part.kind === 'disc' ? '' : plain(l.b, l.part.kind === 'seg' ? DEG : d.len), l.text, '', plain(l.area, d.area), '', '', '']);
        rows.push([...own, String(e.no), e.name, word('소계'), '', '', '', '', plain(e.basis.sum, d.area), plain(e.basis.real, d.area), plain(e.basis.sum - e.basis.real, d.area), e.notes.join(' / ')]);
      }
      if (byUse) rows.push([byFloor ? g.list[0]!.floor : '', g.list[0]!.use, '', '', word('합계'), '', '', added(g.list), '', plain(sumOf(g.list), d.area), '', '', '']);
    }
    if (byFloor) rows.push([f.label, '', '', '', word('합계'), '', '', added(f.list), '', plain(sumOf(f.list), d.area), '', '', '']);
  }
  rows.push(['', '', '', '', word('합계'), '', '', added(all), '', plain(sumOf(all), d.area), '', '', '']);
  const rates = ratesOf(all, d, site, word);
  if (rates.length) rows.push(['', '', '', '', word('대지의 넓이'), '', '', '', '', ((l) => told(l.n, l.p))(plainOf(site.area)!), '', '', '']);
  for (const r of rates) rows.push(['', '', '', '', `${r.name} (%)`, '', '', r.text, '', told(r.value, RATE), '', '', '']);
  if (trap) {
    const tops = new Map(all.flatMap((e) => ((n) => e.basis.lines.map((l, i): [string, string] => [tagOf(e.no, n + i), l.c === undefined ? '' : plain(l.c, d.len)]))(e.basis.rings.reduce((s, r) => s + r.rows.length, 0))));
    for (const r of rows) r.splice(7, 0, tops.get(r[2]!) ?? '');
  }
  return { columns: [word('층'), word('용도'), word('번호'), word('이름'), word('꼴'), word('가로 · 밑변 · 반지름 · X') + u, `${word('세로 · 높이 · 각 · Y')}${unit && ` (${unit}, °)`}`, ...(trap ? [word('윗변') + u] : []), word('산출식'), word('배면적'), word('면적') + (unit && ` (${unit}²)`), word('잰 넓이'), word('차이'), word('비고')], rows };
}

/**
 * 엑셀의 칸들(821차): 조각의 넓이 · 소계 · 합계 · 비율이 모두 식이라, 치수를 고치면 따라 바뀐다. 끝맺는 법도 식에 있다.
 * 스프레드시트의 이진 소수가 꼭 반인 값을 놓치지 않게, 곱은 나올 수 있는 자릿수에서 한 번 끝맺은 뒤 넓이의 자릿수로 끝맺는다
 */
export function basisCells(all: readonly Entry[], d: Digits, unit: string, word: Word, site: Site = NO_SITE): XCell[][] {
  const [trap, xy] = [all.some((e) => e.basis.lines.some((l) => l.c !== undefined)), all.some((e) => e.basis.rings.length)];
  const u = unit && ` (${unit})`;
  const heads = [word('번호'), word('이름'), word('꼴'), word('가로 · 밑변 · 반지름 · X') + u, `${word('세로 · 높이 · 각 · Y')}${unit && ` (${unit}, °)`}`, ...(trap ? [word('윗변') + u] : []), word('산출식'), ...(xy ? [word('배면적')] : []), word('면적') + (unit && ` (${unit}²)`), word('비고')];
  const rows: XCell[][] = [heads];
  const L = (i: number): string => String.fromCharCode(65 + i);
  const [text, twice, area] = [trap ? 6 : 5, trap ? 7 : 6, heads.length - 2];
  const [fn, wide] = [d.cutArea === 'round' ? 'ROUND' : 'ROUNDDOWN', 2 * d.len + 1];
  const num = (n: bigint, places: number, f?: string): XCell => ({ v: told(n, places).replace('−', '-'), places, ...(f ? { f } : {}) });
  /** 다음에 놓일 줄의 번호 */
  const next = (): number => rows.length + 1;
  const put = (cells: Partial<Record<number, XCell>>): void => void rows.push(heads.map((_, i) => cells[i] ?? ''));
  const sub = word('소계');
  const room = (e: Entry): void => {
    const { lines, rings, sum } = e.basis;
    const from = next();
    let i = 0;
    for (const r of rings) {
      const top = next();
      r.rows.forEach((p, n) => {
        const [up, down] = [top + ((n + 1) % r.rows.length), top + ((n + r.rows.length - 1) % r.rows.length)];
        put({ 0: tagOf(e.no, i), 1: i ? '' : e.name, 2: word('점'), 3: num(p.x, d.len), 4: num(p.y, d.len), [twice]: num(p.twice, 2 * d.len, `ROUND(D${next()}*(E${up}-E${down}),${2 * d.len})`) });
        i++;
      });
      const half = `${fn}(ROUND(SUM(${L(twice)}${top}:${L(twice)}${next() - 1})/2,${wide}),${d.area})`;
      put({ 2: word('배면적'), [text]: `${r.sign < 0 ? '−' : ''}${told(r.twice, 2 * d.len)} ÷ 2`, [area]: num(r.area, d.area, (r.sign < 0 ? '-' : '') + half) });
    }
    for (const l of lines) {
      const [k, minus] = [next(), l.part.sign < 0 ? '-' : ''];
      const round = (f: string): string => `${minus}${fn}(ROUND(${f},${wide}),${d.area})`;
      const f = { rect: round(`D${k}*E${k}`), tri: round(`D${k}*E${k}/2`), trap: round(`(D${k}+F${k})*E${k}/2`), disc: `${minus}${fn}(PI()*D${k}^2,${d.area})`, seg: `${minus}${fn}(D${k}^2/2*(PI()*E${k}/180-SIN(PI()*E${k}/180)),${d.area})` }[l.part.kind];
      put({ 0: tagOf(e.no, i), 1: i ? '' : e.name, 2: word(KIND[l.part.kind]), 3: num(l.a, d.len), ...(l.part.kind === 'disc' ? {} : { 4: num(l.b, l.part.kind === 'seg' ? DEG : d.len) }), ...(l.c === undefined ? {} : { 5: num(l.c, d.len) }), [text]: (l.part.sign < 0 ? '− ' : '') + l.text, [area]: num(l.area, d.area, f) });
      i++;
    }
    put({ 0: String(e.no), 1: e.name, 2: sub, [area]: num(sum, d.area, next() > from ? `SUM(${L(area)}${from}:${L(area)}${next() - 1})` : undefined), [area + 1]: gapText(e, d, word).join(' / ') });
  };
  /** 그 줄들 사이의 소계만 더한다 */
  const subs = (from: number, to: number): string => `SUMIF(C${from}:C${to},"${sub}",${L(area)}${from}:${L(area)}${to})`;
  const total = (name: string, l: readonly Entry[], f: string): number => {
    const at = next();
    put({ 1: [name, word('합계')].filter(Boolean).join(' '), [text]: added(l), [area]: num(sumOf(l), d.area, f) });
    return at;
  };
  const { floors, uses, byFloor, byUse } = groups(all, word);
  const [ofUse, ofFloor] = [new Map<string, number[]>(), new Map<string, [number, number]>()];
  for (const f of floors) {
    if (byFloor) put({ 1: f.label });
    const top = next();
    for (const g of uses(f.list)) {
      if (byUse) put({ 1: g.label });
      const from = next();
      g.list.forEach(room);
      if (byUse) ofUse.set(g.label, [...(ofUse.get(g.label) ?? []), total([f.label, g.label].filter(Boolean).join(' '), g.list, subs(from, next() - 1))]);
    }
    ofFloor.set(f.list[0]?.floor ?? '', [top, next() - 1]);
    if (byFloor) total(f.label, f.list, subs(top, next() - 1));
  }
  if (byUse && byFloor && floors.length > 1) for (const g of uses(all)) total(`${word('모든 층')} ${g.label}`, g.list, ofUse.get(g.label)!.map((r) => L(area) + r).join('+'));
  total('', all, subs(2, next() - 1));
  const rates = ratesOf(all, d, site, word);
  if (rates.length) {
    const land = next();
    const { n, p } = plainOf(site.area)!;
    put({ 1: word('대지의 넓이'), [area]: num(n, p) });
    for (const r of rates) put({ 1: `${r.name} (%)`, [text]: r.text, [area]: num(r.value, RATE, `${fn}(ROUND((${r.floors.map((f) => subs(...ofFloor.get(f)!)).join('+')})/${L(area)}${land}*100,9),${RATE})`) });
  }
  return rows;
}

// --- 살필 것 ----------------------------------------------------------------------------

/** 벽 하나를 나눈 치수의 합이 그 벽을 한 번에 적은 길이와 다른 데: [벽의 길이, 나눠 적은 것들] */
export function wallGaps(split: Split, k: number, d: Digits): { wall: string; parts: string[] }[] {
  const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
  // 치수를 적는 변만: 네모의 네 변, 세모의 밑변과 직각인 변
  const sides = split.parts.flatMap((p): [Pt, Pt][] => {
    if (p.kind === 'rect') return p.pts.map((a, i) => [a, p.pts[(i + 1) % 4]!]);
    if (p.kind === 'trap') return [[p.pts[0], p.pts[1]], [p.pts[2], p.pts[3]], ...(([[p.pts[3], p.pts[0]], [p.pts[2], p.pts[1]]] as [Pt, Pt][]).filter(([c, a]) => dist(c, p.from) <= 1e-9 * dist(c, a) && dist(a, p.foot) <= 1e-9 * dist(c, a)))];
    if (p.kind !== 'tri') return [];
    const [a, b, c] = p.pts;
    return [[a, b], ...[a, b].flatMap((q): [Pt, Pt][] => (dist(q, p.foot) <= 1e-9 * dist(a, b) ? [[q, c]] : []))];
  });
  const out: { wall: string; parts: string[] }[] = [];
  for (const { pts } of split.rings) {
    // 한 줄에 이어진 점은 split이 이미 하나로 이었다
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length]!;
      const l = dist(a, b);
      const off = (p: Pt): number => Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l;
      const at = (p: Pt): number => ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l;
      const tol = 1e-6 * l;
      const on = sides.filter(([p, q]) => off(p) <= tol && off(q) <= tol && Math.min(at(p), at(q)) >= -tol && Math.max(at(p), at(q)) <= l + tol);
      if (on.length < 2 || Math.abs(on.reduce((s, [p, q]) => s + dist(p, q), 0) - l) > tol * on.length) return;
      const own = on.sort((m, n) => at(m[0]) + at(m[1]) - at(n[0]) - at(n[1])).map(([p, q]) => whole(dist(p, q) * k, d.len, d.cutLen));
      const wall = whole(l * k, d.len, d.cutLen);
      if (own.reduce((s, n) => s + n, 0n) !== wall) out.push({ wall: told(wall, d.len), parts: own.map((n) => told(n, d.len)) });
    });
  }
  return out;
}

/**
 * 벽 가운데로 잰 방과 벽 안쪽으로 잰 방이 섞였는지: 어떤 두 방은 벽을 사이에 두고 떨어져 있고, 어떤 두 방은 같은 선을 함께 쓴다. thick = 벽으로 볼 가장 두꺼운 것(도면 단위).
 * 섞였으면 선을 함께 쓰는 방들의 차례를 준다. 벽 두께보다 짧은 변은 보지 않는다. 일의 양: 그보다 긴 변의 수를 모두 더한 것의 제곱
 */
export function mixedWalls(rooms: readonly (readonly Pt[])[], thick: number): number[] {
  const all = rooms.flatMap((r, room) => r.map((a, i) => ((b) => ({ room, a, b, l: Math.hypot(b.x - a.x, b.y - a.y) }))(r[(i + 1) % r.length]!))).filter((e) => e.l > thick && thick > 0);
  const shared = new Set<number>();
  let apart = false;
  all.forEach((e, i) => {
    const [ux, uy] = [(e.b.x - e.a.x) / e.l, (e.b.y - e.a.y) / e.l];
    for (let j = i + 1; j < all.length; j++) {
      const f = all[j]!;
      // 맞은편을 보는 나란한 변만
      if (f.room === e.room || Math.abs((f.b.x - f.a.x) * uy - (f.b.y - f.a.y) * ux) > 0.002 * f.l || (f.b.x - f.a.x) * ux + (f.b.y - f.a.y) * uy >= 0) continue;
      const [s, t] = [f.a, f.b].map((p) => (p.x - e.a.x) * ux + (p.y - e.a.y) * uy) as [number, number];
      if (Math.min(e.l, Math.max(s, t)) - Math.max(0, Math.min(s, t)) < 0.3 * Math.min(e.l, f.l)) continue;
      // 방은 변의 왼쪽이고 옆방은 오른쪽이다
      const gap = -((f.a.y - e.a.y) * ux - (f.a.x - e.a.x) * uy);
      if (Math.abs(gap) < 0.02 * thick) for (const r of [e.room, f.room]) shared.add(r);
      else if (gap > 0.1 * thick && gap <= thick) apart = true;
    }
  });
  return apart ? [...shared].sort((a, b) => a - b) : [];
}
