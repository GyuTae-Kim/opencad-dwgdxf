/**
 * 좌표를 파일로 주고받기와 잰 좌표 견주기(POINTSET — 803차).
 * Autodesk 도움말 「About Point File Formats」(Civil 3D 2023): 점 파일은 한 줄에 한 점이고, 열의 차례와 나눈 글자는 파일마다 정한다. 그래서 열의 차례를 고르게 한다. 나머지는 정한 것이다.
 *  - 열은 P 번호 · N 북쪽 · E 동쪽 · Z 높이 · D 설명. 처음 값은 PNEZD(번호, N, E, Z, 설명)
 *  - 번호의 짝: 대소문자 · 빈칸 · 전각을 가리지 않는다. 그래도 없으면 앞에 채운 0과 이음표를 빼고 찾되, 양쪽에 하나씩일 때만
 *  - 들인 좌표가 통째로 어긋나면 N과 E를 바꿨거나 mm와 m를 섞은 것인지 보고 말한다. 고쳐 읽을지는 사람이 고른다
 */
import { csvSafe } from '../util/csv';
import { type Pt, fixed } from './frame';
import { looseName, plainName } from './names';

export type Col = 'P' | 'N' | 'E' | 'Z' | 'D';
/** 열의 차례로 쓸 수 있는 글인지: P · N · E가 한 번씩, Z와 D는 있거나 없거나 */
export const columnsOf = (s: string): Col[] | null => ((t) => (/^[PNEZD]{3,5}$/.test(t) && new Set(t).size === t.length && [...'PNE'].every((c) => t.includes(c)) ? ([...t] as Col[]) : null))(s.trim().toUpperCase());

export interface Row {
  no: string;
  /** x = E, y = N */
  p: Pt;
  z: number | null;
  note: string;
}

export function rowsOf(list: readonly Row[], cols: readonly Col[], digits: number, head?: Readonly<Record<Col, string>>): string[][] {
  const cell = (r: Row): Record<Col, string> => ({ P: r.no, N: fixed(r.p.y, digits), E: fixed(r.p.x, digits), Z: r.z === null ? '' : fixed(r.z, digits), D: r.note });
  return [...(head ? [cols.map((c) => head[c])] : []), ...list.map((r) => ((v) => cols.map((c) => v[c]))(cell(r)))];
}
/** 쉼표로 나눈 글. sheet = 엑셀에서 열 파일(수식으로 읽힐 칸을 막고 BOM을 단다). 측량기에 넣을 파일은 글자를 더하지 않는다 */
export function commaText(rows: readonly (readonly string[])[], sheet: boolean): string {
  const cell = (s: string): string => ((t) => (/[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t))(sheet ? csvSafe(s) : s.replace(/[\r\n]+/g, ' '));
  return (sheet ? '\ufeff' : '') + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

const NAMES: readonly [Col, RegExp][] = [
  ['P', /^(?:(?:점|측점|측량점|point|punkt|點|点|測点|测点)(?:번호|명|이름|no\.?|nr\.?|name|id|num(?:ber)?|nummer|号|名|番号|編號)?|번호|points|pts?|p|nummer|nr\.?|no\.?|name|id|station|番号|编号|編號)$/i],
  ['N', /^(?:n|north(?:ing)?|북(?:쪽|거)?|nord(?:wert)?|hochwert|北(?:坐标|座標)?|y(?:좌표)?)$/i],
  ['E', /^(?:e|east(?:ing)?|동(?:쪽|거)?|ost(?:wert)?|rechtswert|东(?:坐标)?|東(?:座標)?|x(?:좌표)?)$/i],
  ['Z', /^(?:z(?:좌표)?|h|el(?:ev(?:ation)?)?\.?|level|높이|표고|지반고|höhe|标高|標高|高程|高さ)$/i],
  ['D', /^(?:d|desc(?:ription)?\.?|설명|비고|코드|code|remarks?|note|beschreibung|bemerkung|说明|備考|备注)$/i],
];
/** 머리글의 칸에서 단위와 꾸밈을 뗀 것: 「N (m)」 → N */
const bare = (s: string): string => s.normalize('NFKC').replace(/[([][^)\]\r\n\u2028\u2029]*[)\]]?/g, (m) => (/^[)\]]$/.test(m.at(-1)!) ? '' : m)).replace(/\s+/g, '').replace(/[:：]$/, '');
const GROUPED = /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
/** 수. 천 단위 쉼표와 뒤에 붙은 단위를 봐준다. comma = 쉼표가 소수점인 파일. 읽지 못하면 null */
export function readNumber(s: string, comma = false): number | null {
  const t = s.normalize('NFKC').trim().replace(/^'/, '').replace(/(?:m|mm|cm)$/i, '').trimEnd();
  const v = !comma && GROUPED.test(t) ? t.replace(/,/g, '') : /^[+-]?\d+,\d+$/.test(t) ? t.replace(',', '.') : t;
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v) ? Number(v) : null;
}

export interface Read {
  rows: Row[];
  /** 읽은 열의 차례와, 머리글에서 안 것인지 */
  cols: Col[];
  head: boolean;
  /** 번호나 좌표를 읽지 못한 줄의 번호(1부터) */
  bad: number[];
}
/** 칸으로 나눈 줄들을 점으로. 머리글이 있으면 그 이름을 따르고, 없으면 고른 차례로 읽는다 */
export function readRows(table: readonly (readonly string[])[], pick: readonly Col[]): Read {
  // 빈칸으로 나눈 파일은 한 칸으로 온다
  const lines = table.map((r) => (r.length === 1 ? r[0]!.trim().split(/\s+/) : r));
  // 머리글은 앞의 열 줄 안에서 번호와 두 좌표의 이름이 모두 있는 줄이다
  const at = lines.slice(0, 10).findIndex((r) => ((c) => c.has('N') && c.has('E') && c.has('P'))(new Set(r.map((s) => NAMES.find(([, re]) => re.test(bare(s)))?.[0]))));
  const cols: (Col | null)[] = [];
  if (at >= 0) for (const s of lines[at]!) ((c) => cols.push(c && !cols.includes(c) ? c : null))(NAMES.find(([, re]) => re.test(bare(s)))?.[0] ?? null);
  else cols.push(...pick);
  // 「1234,567」이 하나라도 있으면 쉼표는 소수점이다: 「22,100」도 22.1로 읽는다
  const all = lines.slice(at + 1).flatMap((r) => (['N', 'E', 'Z'] as const).map((c) => (r[cols.indexOf(c)] ?? '').trim()));
  const comma = all.some((s) => /^[+-]?\d+,\d+$/.test(s) && !GROUPED.test(s)) && !all.some((s) => s.includes('.'));
  const bad: number[] = [];
  const rows = lines.flatMap((r, i): Row[] => {
    if (i <= at) return [];
    const get = (c: Col): string => ((k) => (k < 0 ? '' : (r[k] ?? '').trim()))(cols.indexOf(c));
    const [n, e] = [readNumber(get('N'), comma), readNumber(get('E'), comma)];
    const no = get('P').replace(/^'/, '');
    if (!no || n === null || e === null) {
      bad.push(i + 1);
      return [];
    }
    // 설명이 끝 열이면 나눈 글자가 든 설명도 이어 읽는다
    const d = cols.indexOf('D');
    return [{ no, p: { x: e, y: n }, z: get('Z') ? readNumber(get('Z'), comma) : null, note: d < 0 ? '' : (d === cols.length - 1 ? r.slice(d).join(' ') : (r[d] ?? '')).trim() }];
  });
  return { rows, cols: cols.filter((c): c is Col => !!c), head: at >= 0, bad };
}

export interface Pair {
  /** 도면의 점의 자리(목록의 차례) */
  i: number;
  got: Row;
  /** 잰 것 − 도면. x = E, y = N */
  d: Pt;
  dist: number;
  dz: number | null;
  /** 앞의 0이나 이음표를 봐주고 지은 짝 */
  loose: boolean;
}
export interface Matched {
  pairs: Pair[];
  /** 도면에 없는 번호와, 재지 않은 도면의 점 */
  strange: Row[];
  missing: number[];
  /** 파일에 두 번 넘게 나온 번호. 첫 줄만 쓴다 */
  twice: string[];
}
/** 번호로 짝짓는다 */
export function matched(list: readonly Row[], got: readonly Row[]): Matched {
  const out: Matched = { pairs: [], strange: [], missing: [], twice: [] };
  const by = new Map<string, number>();
  list.forEach((r, i) => by.has(plainName(r.no)) || by.set(plainName(r.no), i));
  const seen = new Set<string>();
  const left: Row[] = [];
  const done = new Set<number>();
  const pair = (i: number, r: Row, loose: boolean): void => {
    const [a, b] = [list[i]!, r];
    const d = { x: b.p.x - a.p.x, y: b.p.y - a.p.y };
    out.pairs.push({ i, got: r, d, dist: Math.hypot(d.x, d.y), dz: a.z === null || b.z === null ? null : b.z - a.z, loose });
    done.add(i);
  };
  for (const r of got) {
    const k = plainName(r.no);
    if (seen.has(k)) {
      if (!out.twice.includes(r.no)) out.twice.push(r.no);
      continue;
    }
    seen.add(k);
    const i = by.get(k);
    if (i === undefined) left.push(r);
    else pair(i, r, false);
  }
  const count = <T>(l: readonly T[], key: (x: T) => string): Map<string, T[]> => l.reduce((m, x) => m.set(key(x), [...(m.get(key(x)) ?? []), x]), new Map<string, T[]>());
  const [mine, theirs] = [count([...by.values()].filter((i) => !done.has(i)), (i) => looseName(list[i]!.no)), count(left, (r) => looseName(r.no))];
  for (const r of left) {
    const [a, b] = [mine.get(looseName(r.no)), theirs.get(looseName(r.no))!];
    if (a?.length === 1 && b.length === 1) pair(a[0]!, r, true);
    else out.strange.push(r);
  }
  out.missing = list.flatMap((_, i) => (done.has(i) ? [] : [i]));
  return out;
}

/** 파일을 달리 읽는 법: N과 E를 바꾸고, k배 한다 */
export interface Twist {
  swap: boolean;
  k: number;
}
export const twisted = (rows: readonly Row[], { swap, k }: Twist): Row[] => rows.map((r) => ({ ...r, p: swap ? { x: r.p.y * k, y: r.p.x * k } : { x: r.p.x * k, y: r.p.y * k }, z: r.z === null ? null : r.z * k }));
const middle = (l: number[]): number => l.sort((a, b) => a - b)[l.length >> 1] ?? 0;
/** 통째로 어긋났을 때, 달리 읽으면 백 배 넘게 가까워지는 법. 없으면 null */
export function twistOf(list: readonly Row[], got: readonly Row[]): Twist | null {
  const far = (t: Twist): number => middle(matched(list, twisted(got, t)).pairs.map((p) => p.dist));
  const now = far({ swap: false, k: 1 });
  if (!(now > 0)) return null;
  let best: { t: Twist; d: number } | null = null;
  for (const swap of [false, true]) for (const k of [1, 1000, 0.001, 100, 0.01]) ((d) => d * 100 < now && (!best || d < best.d) && (best = { t: { swap, k }, d }))(far({ swap, k }));
  return (best as { t: Twist } | null)?.t ?? null;
}
