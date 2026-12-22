/**
 * 표 셀 수식의 글(750차): 읽기, 복사·행·열 넣기/지우기에 따른 셀 이름 고치기. 값 셈은 recalc.ts.
 *
 * 근거(AutoCAD 도움말, 우리말 요약):
 * - "About Using Formulas in Table Cells"(2024): 식은 등호로 시작한다. 셀은 열 글자와 행 번호로 부르고 왼쪽 위가 A1, 병합 셀은 왼쪽 위 셀의 번호를 쓴다.
 *   범위는 첫 셀과 끝 셀 사이에 콜론(A5:C10). 식을 다른 셀로 복사하면 셀 이름이 새 자리로 바뀌고, $를 붙인 열·행($A$10)은 그대로다.
 * - "To Manually Enter a Formula in a Table"(2019): 더하기·빼기·곱하기·나누기·거듭제곱(^)·괄호, 범위는 콜론·낱개 셀은 쉼표
 *   (=sum(a1:a25,b1), =average(a100:d100), =count(a1:m500), =(a6+d6)/e1 — 이름의 대소문자를 가리지 않는다).
 * 정한 것(도움말에 없다):
 * - 연산 차례는 QUICKCALC(edit/util/calc.ts)과 같다: -2^2는 -4, 2^3^2는 512
 * - 행·열을 넣으면 식의 셀 이름이 그 셀을 따라 밀리고, 범위 안에 넣으면 범위가 늘어난다. 지우면 범위가 줄고, 가리키던 셀이 없어지면 그 자리는 #REF!가 된다
 */

/** 없어진 셀을 가리키던 자리(식에 그대로 남아 값은 오류) */
export const LOST_REF = '#REF!';

export interface CellRef {
  r: number;
  c: number;
  /** $로 고정한 행·열(복사할 때 밀지 않는다) */
  absR: boolean;
  absC: boolean;
}

export type FormulaFn = 'sum' | 'average' | 'count';

export type FormulaNode =
  | { k: 'num'; v: number }
  | { k: 'cell'; ref: CellRef }
  | { k: 'lost' }
  | { k: 'neg'; a: FormulaNode }
  | { k: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: FormulaNode; b: FormulaNode }
  | { k: 'fn'; name: FormulaFn; args: FormulaArg[] };

export type FormulaArg = { k: 'range'; a: CellRef; b: CellRef } | FormulaNode;

type Tok = { t: 'num'; v: number } | { t: 'ref'; ref: CellRef } | { t: 'lost' } | { t: 'fn'; name: FormulaFn } | { t: 'op'; v: string };
type Placed = Tok & { at: number; end: number };

const FNS: readonly string[] = ['sum', 'average', 'count'];

/** 열 이름(A, B, … Z, AA …) */
export function columnName(c: number): string {
  let s = '';
  let n = c + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const columnIndex = (s: string): number => [...s.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

const refText = (q: CellRef): string => `${q.absC ? '$' : ''}${columnName(q.c)}${q.absR ? '$' : ''}${q.r + 1}`;

/** 낱말로 나눈다. 식에 쓸 수 없는 글자가 있으면 null */
function tokens(src: string): Placed[] | null {
  const out: Placed[] = [];
  const re = /\s+|(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|(\$?)([a-z]{1,3})(\$?)([1-9]\d{0,6})(?![\w$(])|([a-z]+)(?=\s*\()|(#REF!)|([-+*/^(),:])/iy;
  while (re.lastIndex < src.length) {
    const at = re.lastIndex;
    const m = re.exec(src);
    if (!m) return null;
    const end = re.lastIndex;
    if (m[1] !== undefined) out.push({ t: 'num', v: Number(m[1]), at, end });
    else if (m[3] !== undefined) out.push({ t: 'ref', ref: { r: Number(m[5]) - 1, c: columnIndex(m[3]), absC: !!m[2], absR: !!m[4] }, at, end });
    else if (m[6] !== undefined) {
      const name = m[6].toLowerCase();
      if (!FNS.includes(name)) return null;
      out.push({ t: 'fn', name: name as FormulaFn, at, end });
    } else if (m[7] !== undefined) out.push({ t: 'lost', at, end });
    else if (m[8] !== undefined) out.push({ t: 'op', v: m[8], at, end });
  }
  return out;
}

/** 등호 뒤의 식을 읽는다. 식이 아니면 null(글로 둔다) */
export function parseFormula(src: string): FormulaNode | null {
  const toks = tokens(src);
  if (!toks?.length) return null;
  let i = 0;
  const op = (v: string): boolean => {
    const t = toks[i];
    if (t?.t !== 'op' || t.v !== v) return false;
    i++;
    return true;
  };
  const fail = (): never => {
    throw new SyntaxError(src);
  };
  /** 왼쪽부터 묶는 두 항 셈. 긴 식(항 수천 개)도 되풀이로 읽는다 */
  const chain = (ops: readonly ('+' | '-' | '*' | '/')[], item: () => FormulaNode): FormulaNode => {
    let a = item();
    for (;;) {
      const o = ops.find((v) => op(v));
      if (!o) return a;
      a = { k: 'bin', op: o, a, b: item() };
    }
  };
  const expr = (): FormulaNode => chain(['+', '-'], () => chain(['*', '/'], unary));
  const unary = (): FormulaNode => {
    if (op('-')) return { k: 'neg', a: unary() };
    if (op('+')) return unary();
    const a = atom();
    return op('^') ? { k: 'bin', op: '^', a, b: unary() } : a;
  };
  const atom = (): FormulaNode => {
    const t = toks[i++];
    if (!t) return fail();
    if (t.t === 'num') return { k: 'num', v: t.v };
    if (t.t === 'ref') return { k: 'cell', ref: t.ref };
    if (t.t === 'lost') return { k: 'lost' };
    if (t.t === 'fn') {
      if (!op('(')) fail();
      const args = [arg()];
      while (op(',')) args.push(arg());
      if (!op(')')) fail();
      return { k: 'fn', name: t.name, args };
    }
    if (t.v !== '(') fail();
    const n = expr();
    if (!op(')')) fail();
    return n;
  };
  const arg = (): FormulaArg => {
    const a = toks[i];
    const mid = toks[i + 1];
    const b = toks[i + 2];
    if (mid?.t === 'op' && mid.v === ':') {
      i += 3;
      if (a?.t === 'ref' && b?.t === 'ref') return { k: 'range', a: a.ref, b: b.ref };
      if ((a?.t === 'ref' || a?.t === 'lost') && (b?.t === 'ref' || b?.t === 'lost')) return { k: 'lost' };
      fail();
    }
    return expr();
  };
  try {
    const n = expr();
    return i === toks.length ? n : null;
  } catch (e) {
    if (e instanceof SyntaxError || e instanceof RangeError) return null;
    throw e;
  }
}

/** 셀에 친 글이 식이면 등호 뒤의 식, 아니면 null */
export function formulaOf(input: string): string | null {
  const m = /^\s*=([\s\S]+)$/.exec(input);
  const src = m?.[1]!.trim();
  return src && parseFormula(src) ? src : null;
}

/** 식의 셀 이름을 고친다. one은 낱개 셀, span은 범위(둘 다 없어졌으면 null). 다른 글은 친 그대로 */
function mapRefs(src: string, one: (q: CellRef) => CellRef | null, span: (a: CellRef, b: CellRef) => [CellRef, CellRef] | null): string {
  const toks = tokens(src);
  if (!toks) return src;
  let out = '';
  let last = 0;
  const put = (at: number, end: number, text: string) => {
    out += src.slice(last, at) + text;
    last = end;
  };
  const same = (a: CellRef, b: CellRef) => a.r === b.r && a.c === b.c;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]!;
    if (t.t !== 'ref') continue;
    const colon = toks[i + 1];
    const b = toks[i + 2];
    if (colon?.t === 'op' && colon.v === ':' && b?.t === 'ref') {
      const q = span(t.ref, b.ref);
      if (!q) put(t.at, b.end, LOST_REF);
      else {
        if (!same(q[0], t.ref)) put(t.at, t.end, refText(q[0]));
        if (!same(q[1], b.ref)) put(b.at, b.end, refText(q[1]));
      }
      i += 2;
      continue;
    }
    const q = one(t.ref);
    if (!q) put(t.at, t.end, LOST_REF);
    else if (!same(q, t.ref)) put(t.at, t.end, refText(q));
  }
  return out + src.slice(last);
}

/** 식을 dr행 아래·dc열 오른쪽 셀로 복사했을 때의 식($가 붙은 행·열은 그대로, 표 앞으로 나가면 #REF!) */
export function copyFormula(src: string, dr: number, dc: number): string {
  const move = (q: CellRef): CellRef | null => {
    const r = q.absR ? q.r : q.r + dr;
    const c = q.absC ? q.c : q.c + dc;
    return r < 0 || c < 0 ? null : { ...q, r, c };
  };
  return mapRefs(src, move, (a, b) => {
    const x = move(a);
    const y = move(b);
    return x && y ? [x, y] : null;
  });
}

/** 행(axis 'r')·열('c') at 앞에 n개를 넣은 뒤의 식 */
export function insertInFormula(src: string, axis: 'r' | 'c', at: number, n: number): string {
  const move = (q: CellRef): CellRef => (q[axis] >= at ? { ...q, [axis]: q[axis] + n } : q);
  return mapRefs(src, move, (a, b) => [move(a), move(b)]);
}

/** 행·열 from..to를 지운 뒤의 식. moved는 지운 셀의 내용이 옮겨 간 자리(병합의 기준 셀이 빠져 문자를 넘겨받은 셀 — 지우기 전 번호) */
export function deleteInFormula(src: string, axis: 'r' | 'c', from: number, to: number, moved?: (r: number, c: number) => { r: number; c: number } | null): string {
  const n = to - from + 1;
  const after = (v: number): number => (v > to ? v - n : v);
  return mapRefs(
    src,
    (q) => {
      const v = q[axis];
      if (v < from || v > to) return { ...q, [axis]: after(v) };
      const m = moved?.(q.r, q.c);
      return m ? { ...q, r: m.r, c: m.c, [axis]: after(m[axis]) } : null;
    },
    (a, b) => {
      const back = a[axis] > b[axis];
      const [lo, hi] = back ? [b, a] : [a, b];
      const x = lo[axis] < from ? lo[axis] : Math.max(lo[axis], to + 1);
      const y = hi[axis] > to ? hi[axis] : Math.min(hi[axis], from - 1);
      if (x > y) return null;
      const p = { ...lo, [axis]: after(x) };
      const q = { ...hi, [axis]: after(y) };
      return back ? [q, p] : [p, q];
    },
  );
}
