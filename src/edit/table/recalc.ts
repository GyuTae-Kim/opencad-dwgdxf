/**
 * 표 셀 수식의 값(750차): 식이 든 셀을 의존 차례대로 셈해 셀 문자에 둔다.
 *
 * 근거(AutoCAD 도움말 "About Using Formulas in Table Cells" 2024, 우리말 요약): 합계·평균·개수는 빈 셀과 숫자로 풀리지 않는 셀을 건너뛰고,
 * 그 밖의 식은 가리키는 셀이 하나라도 비었거나 숫자가 아니면 오류(#)를 보인다.
 * 정한 것(도움말에 없다):
 * - 오류 글은 필드 오류와 같은 ####. 0으로 나누기·수가 아닌 결과, 제 셀로 돌아오는 식(고리에 든 셀 모두), 표에 없는 셀(병합에 덮인 셀 포함)을 가리킨 식,
 *   숫자가 하나도 없는 범위의 평균도 ####
 * - 식끼리는 보이는 글이 아니라 반올림하기 전 값으로 이어 셈한다. 표보다 큰 범위(=count(a1:m500))는 표 안의 셀만 본다
 * - 숫자로 읽는 글: 소수·지수, 세 자리마다 쉼표를 넣은 수(1,200). 건축·공학·분수 단위 도면이면 피트-인치·분수(8'-4 1/2")도 — 다른 단위에서는 6"을 관 지름 같은
 *   글로 본다
 * - 보이는 꼴: 셀의 표시 형식(필드 형식 코드 %lu·%pr …), 없으면 도면 단위와 정밀도(LUNITS·LUPREC). 개수만 셈한 식은 정수
 */
import { parseLength } from '../../core/units';
import { mtextPlainLines } from '../../io/mtextplain';
import { replaceStacks } from '../../text/stack';
import { FIELD_ERROR, escapeMText } from '../field/evaluate';
import { type NumberFormatContext, formatNumber } from '../field/format';
import { type CellRef, type FormulaArg, type FormulaNode, formulaOf, parseFormula } from './formula';
import { type TableData, anchorOf, cellIndex, cloneTable } from './model';

/** 셀 글을 숫자로 읽는다. 숫자가 아니면 null */
export function cellNumber(text: string, nc: NumberFormatContext): number | null {
  const s = mtextPlainLines(replaceStacks(text, (top, bot, sep) => ` ${top}${sep ? '/' : ''}${bot} `))
    .join(' ')
    .trim();
  if (/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(s)) return Number(s);
  if (/^[-+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(s)) return Number(s.replace(/,/g, ''));
  return nc.lunits >= 3 && nc.lunits <= 5 && /^[-+]?[\d\s.'"/-]+$/.test(s) ? parseLength(s) : null;
}

/** 식의 값을 셀에 보일 글로 */
export function formulaText(v: number | null, root: FormulaNode, fmt: string | undefined, nc: NumberFormatContext): string {
  if (v === null) return FIELD_ERROR;
  if (!fmt && root.k === 'fn' && root.name === 'count') return String(v);
  return escapeMText(formatNumber(v === 0 ? 0 : v, fmt ?? '', nc, 'length'));
}

/** 범위의 처음·끝 행과 열(표 안으로 자른다) */
function box(a: CellRef, b: CellRef, t: TableData): [number, number, number, number] {
  return [Math.min(a.r, b.r), Math.min(t.rows - 1, Math.max(a.r, b.r)), Math.min(a.c, b.c), Math.min(t.cols - 1, Math.max(a.c, b.c))];
}

/** 병합에 덮인 셀(기준 셀 말고) 번호 */
function coveredCells(t: TableData): Set<number> {
  const out = new Set<number>();
  for (const m of t.merges)
    for (let r = m.row; r < m.row + m.rows; r++) for (let c = m.col; c < m.col + m.cols; c++) if (r !== m.row || c !== m.col) out.add(cellIndex(t, r, c));
  return out;
}

export interface Calculated {
  /** 셀 번호 → 셈한 글 */
  texts: Map<number, string>;
}

/** 식이 든 셀을 모두 셈한다(표는 바꾸지 않는다) */
export function calculate(t: TableData, nc: NumberFormatContext): Calculated {
  const roots = new Map<number, FormulaNode>();
  t.cells.forEach((c, i) => {
    if (c.formula === undefined) return;
    roots.set(i, parseFormula(c.formula) ?? { k: 'lost' });
  });
  const texts = new Map<number, string>();
  if (!roots.size) return { texts };
  const covered = coveredCells(t);
  const at = (q: CellRef): number | null => {
    if (q.r >= t.rows || q.c >= t.cols) return null;
    const i = cellIndex(t, q.r, q.c);
    return covered.has(i) ? null : i;
  };
  const values = new Map<number, number | null>();
  const valueOf = (i: number): number | null => {
    let v = values.get(i);
    if (v === undefined) values.set(i, (v = cellNumber(t.cells[i]!.text, nc)));
    return v;
  };
  /** 식이 가리키는 셀 가운데 식이 든 셀 */
  const deps = (root: FormulaNode): number[] => {
    const out: number[] = [];
    const see = (i: number | null) => {
      if (i !== null && roots.has(i)) out.push(i);
    };
    const todo: FormulaArg[] = [root];
    for (let n = todo.pop(); n; n = todo.pop()) {
      if (n.k === 'cell') see(at(n.ref));
      else if (n.k === 'range') {
        const [r0, r1, c0, c1] = box(n.a, n.b, t);
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) see(at({ r, c, absR: false, absC: false }));
      } else if (n.k === 'neg') todo.push(n.a);
      else if (n.k === 'bin') todo.push(n.a, n.b);
      else if (n.k === 'fn') todo.push(...n.args);
    }
    return out;
  };
  const total = (n: Extract<FormulaNode, { k: 'fn' }>): number | null => {
    let sum = 0;
    let count = 0;
    const add = (v: number | null) => {
      if (v === null) return;
      sum += v;
      count++;
    };
    for (const a of n.args) {
      if (a.k === 'range') {
        const [r0, r1, c0, c1] = box(a.a, a.b, t);
        if (r0 > r1 || c0 > c1) return null;
        for (let r = r0; r <= r1; r++)
          for (let c = c0; c <= c1; c++) {
            const i = at({ r, c, absR: false, absC: false });
            if (i !== null) add(valueOf(i));
          }
      } else if (a.k === 'cell') {
        const i = at(a.ref);
        if (i === null) return null;
        add(valueOf(i));
      } else {
        const v = evaluate(a);
        if (v === null) return null;
        add(v);
      }
    }
    return n.name === 'count' ? count : n.name === 'sum' ? sum : count ? sum / count : null;
  };
  const evaluate = (n: FormulaNode): number | null => {
    // 왼쪽으로 길게 이어진 셈(a+b+c+…)은 되풀이로 푼다
    const chain: Extract<FormulaNode, { k: 'bin' }>[] = [];
    let q = n;
    for (; q.k === 'bin'; q = q.a) chain.push(q);
    let v: number | null;
    if (q.k === 'num') v = q.v;
    else if (q.k === 'cell') {
      const i = at(q.ref);
      v = i === null ? null : valueOf(i);
    } else if (q.k === 'neg') {
      const a = evaluate(q.a);
      v = a === null ? null : -a;
    } else v = q.k === 'fn' ? total(q) : null;
    for (let k = chain.length - 1; k >= 0 && v !== null; k--) {
      const b = evaluate(chain[k]!.b);
      if (b === null) return null;
      const o = chain[k]!.op;
      v = o === '+' ? v + b : o === '-' ? v - b : o === '*' ? v * b : o === '/' ? v / b : v ** b;
      if (!Number.isFinite(v)) return null;
    }
    return v;
  };
  // 서로 가리키는 셀 묶음(Tarjan — 되풀이로, 길게 이어진 식도 스택을 넘지 않게)을 가리키는 쪽보다 가리켜지는 쪽 먼저 셈한다
  const order = new Map<number, number>();
  const low = new Map<number, number>();
  const stack: number[] = [];
  const held = new Set<number>();
  for (const start of roots.keys()) {
    if (order.has(start)) continue;
    const work: { i: number; d: number[]; k: number }[] = [];
    const enter = (i: number) => {
      order.set(i, order.size);
      low.set(i, order.get(i)!);
      stack.push(i);
      held.add(i);
      work.push({ i, d: deps(roots.get(i)!), k: 0 });
    };
    enter(start);
    while (work.length) {
      const w = work[work.length - 1]!;
      if (w.k < w.d.length) {
        const j = w.d[w.k++]!;
        if (!order.has(j)) enter(j);
        else if (held.has(j)) low.set(w.i, Math.min(low.get(w.i)!, order.get(j)!));
        continue;
      }
      work.pop();
      const up = work[work.length - 1];
      if (up) low.set(up.i, Math.min(low.get(up.i)!, low.get(w.i)!));
      if (low.get(w.i) !== order.get(w.i)) continue;
      const group = stack.splice(stack.lastIndexOf(w.i));
      for (const j of group) held.delete(j);
      const loop = group.length > 1 || w.d.includes(w.i);
      for (const j of group) {
        const root = roots.get(j)!;
        const v = loop ? null : evaluate(root);
        values.set(j, v);
        texts.set(j, formulaText(v, root, t.cells[j]!.fmt, nc));
      }
    }
  }
  return { texts };
}

/** 식을 다시 셈해 셀 문자에 둔 표 정의. 바뀐 글이 없으면 받은 표 그대로 */
export function recalcTable(t: TableData, nc: NumberFormatContext): TableData {
  let out = t;
  for (const [i, text] of calculate(t, nc).texts) {
    if (t.cells[i]!.text === text) continue;
    if (out === t) out = cloneTable(t);
    out.cells[i]!.text = text;
  }
  return out;
}

/** 셀(병합 셀은 기준 셀)을 고칠 때 보일 글: 식이면 등호와 식, 아니면 셀 문자 */
export function getInput(t: TableData, r: number, c: number): string {
  const a = anchorOf(t, r, c);
  const cell = t.cells[cellIndex(t, a.r, a.c)];
  return cell?.formula !== undefined ? `=${cell.formula}` : (cell?.text ?? '');
}

/** 셀에 친 글(MTEXT 표기)을 넣는다: 등호로 시작해 식으로 읽히면 식(값은 recalcTable이 채운다), 아니면 글 */
export function setInput(t: TableData, r: number, c: number, input: string): TableData {
  const out = cloneTable(t);
  const a = anchorOf(out, r, c);
  const cell = out.cells[cellIndex(out, a.r, a.c)]!;
  const src = formulaOf(mtextPlainLines(input).join(' '));
  if (src) cell.formula = src;
  else {
    cell.text = input;
    delete cell.formula;
    delete cell.fmt;
  }
  return out;
}

/** 등호로 시작하지만 식으로 읽지 못해 글로 두는 입력인지(알림용) */
export function badFormula(input: string): boolean {
  const s = mtextPlainLines(input).join(' ').trim();
  return s.length > 1 && s.startsWith('=') && !formulaOf(s);
}
