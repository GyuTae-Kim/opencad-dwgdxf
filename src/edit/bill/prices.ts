/**
 * 붙여 넣은 단가표 읽기(BILLQTY — 818차): 스프레드시트에서 옮긴 줄들(탭)이나 CSV. 정한 것이다
 *  - 머리글이 있으면 그 낱말로 열을 안다: 품명 · 규격 · 단위 · 재료비 · 노무비 · 경비 · 단가 · 할증. 「재료비」 밑에 「단가 · 금액」이 있는 두 줄 머리글이면 단가의 열만 쓴다
 *  - 머리글이 없으면 품명 · 규격 · 단위의 차례이고, 뒤의 수가 하나면 단가, 셋이면 재료 · 노무 · 경비다. 둘이면 어느 것인지 몰라 읽지 않는다
 *  - 「85.000」이 팔만 오천인지 여든다섯인지는 같은 표의 다른 수가 말해 줄 때만 안다. 모르면 읽지 않고 그렇게 답한다
 *  - 읽지 못한 줄은 버리지 않고 답한다
 */
import type { Price } from './calc';

type Col = 'name' | 'spec' | 'unit' | 'mat' | 'lab' | 'exp' | 'one' | 'waste' | 'skip';
const HEADS: readonly (readonly [Col, RegExp])[] = [
  ['skip', /금\s?액|수\s?량|비\s?고|번\s?호|코\s?드|^NO\.?$|AMOUNT|QTY|QUANTIT|REMARK|NOTE|金\s?额|金\s?額|数\s?量|備\s?考|备\s?注|BETRAG|MENGE|BEMERKUNG/],
  ['waste', /할\s?증|손\s?율|로\s?스|WASTE|LOSS|ALLOWANCE|割\s?増|損\s?耗|损\s?耗|VERSCHNITT|ZUSCHLAG/],
  ['mat', /재\s?료|자\s?재\s?비|MATERIAL|材\s?料/],
  ['lab', /노\s?무|인\s?건|LABOU?R|労\s?務|人\s?工|LOHN/],
  ['exp', /경\s?비|EXPENSE|EQUIPMENT|SONSTIGE|経\s?費|机\s?械|机\s?具|GERÄT/],
  ['one', /단\s?가|PRICE|RATE|UNIT\s?COST|単\s?価|单\s?价|EINHEITSPREIS|PREIS/],
  ['unit', /단\s?위|^UNIT$|単\s?位|单\s?位|EINHEIT/],
  ['spec', /규\s?격|사\s?양|SPEC|SIZE|GR(?:Ö|OE|O)(?:SS|\u1e9e)E|規\s?格|规\s?格|仕\s?様|型\s?号|ABMESSUNG|SPEZIFIKATION/],
  ['name', /품\s?명|품\s?목|명\s?칭|항\s?목|자\s?재|공\s?종|ITEM|DESCRIPTION|NAME|名\s?称|品\s?名|項\s?目|项\s?目|BEZEICHNUNG|POSITION/],
];
const headOf = (s: string): Col | null => ((t) => (t && !/\d{2}/.test(t) ? (HEADS.find(([, re]) => re.test(t))?.[0] ?? null) : null))(s.normalize('NFKC').toUpperCase().trim());

/** 돈의 글에서 통화의 표를 뺀 것 */
const bare = (s: string): string => s.normalize('NFKC').replace(/[\s'\u2019]|원|KRW|USD|EUR|JPY|CNY|RMB|円|元|[\u20a9$\u20ac\u00a5\uffe5\uffe6%]/gi, '');
/** 「85.000」: 점이 소수점인지 세 자리마다 찍은 것인지 이것만으로는 모른다 */
const TRIO = /^[1-9]\d{0,2}\.\d{3}$/;
/** 그 표의 소수점. 「85.000」은 나라마다 뜻이 달라 다른 수가 말해 주는 쪽을 따른다. 말해 주지 않거나 서로 다르면 null */
function pointOf(rows: readonly (readonly string[])[]): '.' | ',' | null {
  const l = rows.flat().map(bare).filter((t) => /^\d[\d.,]*$/.test(t));
  const comma = l.some((t) => /,\d{1,2}$|^0,\d+$|^\d{1,3}(?:\.\d{3}){2}|\.\d{3},\d/.test(t));
  const dot = l.some((t) => /\.\d{1,2}$|^0\.\d+$|,\d{3}\.\d/.test(t) || (!comma && /^\d{1,3}(?:,\d{3})+$/.test(t)));
  return comma === dot ? null : comma ? ',' : '.';
}
/**
 * 돈의 글을 십진수의 글로: 통화의 표와 세 자리 쉼표를 뺀다. 점과 쉼표가 함께 있으면 뒤의 것이 소수점이다. 쉼표 하나 뒤가 세 자리가 아니거나 앞이 0이면 소수점이다
 * point = 그 표의 소수점. null이면 「85.000」을 읽지 않는다. 한 칸에 바로 친 것(undefined)은 점이 소수점이다: 판에 보이는 수와 같게
 */
export function moneyOf(s: string, point?: '.' | ',' | null): string | null {
  let t = bare(s);
  if (!t || t.length > 30 || !/^[\d.,]+$/.test(t)) return null;
  // 점이 여럿이면 세 자리마다 찍은 것(1.234.567)일 때만
  if (/\..*\./.test(t) && !/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(t)) return null;
  const [dot, comma] = [t.lastIndexOf('.'), t.lastIndexOf(',')];
  let at = '';
  if (dot >= 0 && comma >= 0) at = dot > comma ? '.' : ',';
  else if (comma >= 0) at = point !== ',' && /^[1-9]\d{0,2}(?:,\d{3})+$/.test(t) ? '' : ',';
  else if (dot >= 0 && t.indexOf('.') === dot) {
    if (point === null && TRIO.test(t)) return null;
    at = point === ',' && TRIO.test(t) ? '' : '.';
  }
  if (at && t.split(at).length > 2) return null;
  t = [...t].map((c) => (c === at ? '.' : /\d/.test(c) ? c : '')).join('');
  const m = /^(\d{1,15})(?:\.(\d{0,6})\d*)?$/.exec(t.startsWith('.') ? `0${t}` : t);
  return m ? m[1]!.replace(/^0+(?=\d)/, '') + (m[2] && /[1-9]/.test(m[2]) ? `.${m[2].replace(/0+$/, '')}` : '') : null;
}
/** 머리글의 열들. 「재료명 · 자재 · Material」이 규격이나 단위보다 앞에 있고 품명이 따로 없으면 그것이 품명이다. 규격의 열이 없으면 품명과 단위 사이의 모르는 열이 규격이다: 버리면 한 단가가 모든 규격에 곱해진다 */
function headsOf(r: readonly string[]): (Col | null)[] {
  const c = r.map(headOf);
  const i = c.indexOf('mat');
  if (i >= 0 && !c.includes('name') && c.slice(i + 1).some((x) => x === 'unit' || x === 'spec')) c[i] = 'name';
  const k = c.findIndex((x, at) => x === null && at > c.indexOf('name') && !!r[at]?.trim());
  if (c.includes('name') && !c.includes('spec') && k >= 0 && k < c.indexOf('unit')) c[k] = 'spec';
  return c;
}

export function readPrices(rows: readonly (readonly string[])[]): { list: Price[]; bad: string[]; vague: boolean; unused: string[] } {
  const list: Price[] = [];
  const bad: string[] = [];
  const point = pointOf(rows);
  /** 점이 소수점인지 몰라 읽지 못한 줄이 있다 */
  const vague = point === null && rows.some((r) => r.some((s) => TRIO.test(bare(s))));
  const at = rows.findIndex((r) => ((c) => c.includes('name') && c.some((x) => x && ['mat', 'lab', 'exp', 'one'].includes(x)))(headsOf(r)));
  /** 무엇인지 몰라 쓰지 않은 열의 머리글 */
  let unused: string[] = [];
  let cols: (Col | null)[] = [];
  let from = 0;
  if (at >= 0) {
    cols = headsOf(rows[at]!);
    from = at + 1;
    const next = rows[from]?.map(headOf);
    // 「재료비 | 단가 | 금액」이 두 줄로 나뉜 머리글: 윗줄의 이름을 옆으로 잇고, 아랫줄이 「단가」인 열만
    if (next && next.some((c) => c === 'one') && rows[from]!.every((c, i) => !c || next[i])) {
      let last: Col | null = null;
      cols = Array.from({ length: Math.max(cols.length, next.length) }, (_, i) => {
        last = cols[i] ?? (rows[at]![i] ? null : last);
        return next[i] === 'skip' ? 'skip' : next[i] === 'one' && last && ['mat', 'lab', 'exp'].includes(last) ? last : (cols[i] ?? next[i] ?? null);
      });
      from++;
    }
    unused = rows[at]!.filter((s, i) => s && cols[i] === null);
    // 「합계 단가」 하나와 나눈 단가가 함께 있으면 나눈 것을 쓴다
    if (cols.some((c) => c === 'mat' || c === 'lab' || c === 'exp')) cols = cols.map((c) => (c === 'one' ? 'skip' : c));
  }
  for (const r of rows.slice(from)) {
    const get = (c: Col): string => ((i) => (i < 0 ? '' : (r[i] ?? '')))(cols.indexOf(c));
    let row: Price | null = null;
    if (at >= 0) {
      const money = (c: Col): string | null => ((s) => (s ? (moneyOf(s, point) ?? NaN) : null))(get(c)) as string | null;
      const [mat, lab, exp, one, waste] = (['mat', 'lab', 'exp', 'one', 'waste'] as const).map(money);
      if (get('name') && ![mat, lab, exp, one, waste].some((v) => typeof v === 'number') && [mat, lab, exp, one, waste].some((v) => v !== null)) row = { name: get('name'), spec: get('spec'), unit: get('unit'), p: [mat!, lab!, exp!], one: one!, waste: waste! };
      // 공종의 제목 줄처럼 값이 없는 줄은 지나간다
      else if ([mat, lab, exp, one, waste].every((v) => v === null)) continue;
    } else {
      const rest = r.slice(3).filter((s) => s);
      const v = rest.map((x) => moneyOf(x, point));
      if (r[0] && !v.includes(null) && (v.length === 1 || v.length === 3)) row = { name: r[0], spec: r[1] ?? '', unit: r[2] ?? '', p: v.length === 3 ? [v[0]!, v[1]!, v[2]!] : [null, null, null], one: v.length === 1 ? v[0]! : null, waste: null };
    }
    if (row) list.push(row);
    else bad.push(r.filter((s) => s).join(' | '));
  }
  return { list, bad, vague: vague && bad.length > 0, unused };
}
