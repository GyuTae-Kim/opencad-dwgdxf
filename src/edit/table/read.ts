/**
 * 앱이 고치는 표 읽기(750차): tableFromEntity + AutoCAD가 셀에 둔 수식 필드(\AcExpr).
 * AutoCAD의 수식은 저장·재생성에서 바꾸지 않는다. 이 앱에서 그 표의 셀을 고치면(표를 새로 만든다) 셈이 지금 보이는 값과 같은 수식만 이 앱의 식으로 옮기고,
 * 풀지 못하거나(다른 표의 셀·모르는 형식) 값이 다른 것은 보이던 값을 글로 남긴다
 */
import type { CadDocument, InsertEntity, TableEntity } from '../../core/model';
import { fieldCodesAt } from '../../io/fields';
import { mtextPlainLines } from '../../io/mtextplain';
import { splitFields } from '../field/code';
import { numberContext } from '../field/evaluate';
import { knownFormat } from '../field/format';
import { type ReadTable, tableFromEntity } from './entity';
import { formulaOf } from './formula';
import { calculate } from './recalc';

/** 표를 읽는다. lost는 이 앱의 식으로 옮기지 못한 AutoCAD 필드 셀의 수. stale이면 지금 값과 다르게 셈되는 수식도 옮긴다(UPDATEFIELD) */
export function readTable(e: TableEntity | InsertEntity, doc: CadDocument, stale = false): (ReadTable & { lost: number }) | null {
  const rt = tableFromEntity(e, doc);
  if (!rt) return null;
  const cells = rt.data.cells;
  const fields = e.type === 'ACAD_TABLE' ? (e.cells ?? []).flatMap((c, i) => (c.field && cells[i] && cells[i]!.formula === undefined ? [[i, c.field] as const] : [])) : [];
  const taken = new Set<number>();
  for (const [i, h] of fields) {
    const parts = splitFields(fieldCodesAt(doc, h)?.template.trim() ?? '');
    const f = parts[0];
    if (parts.length !== 1 || f?.kind !== 'field' || f.evaluator !== 'AcExpr' || !knownFormat(f.format, false)) continue;
    const inner = /^\(([\s\S]*)\)$/.exec(f.body)?.[1];
    const src = (inner && formulaOf(`=${inner}`)) || formulaOf(`=${f.body}`);
    if (!src) continue;
    cells[i]!.formula = src;
    if (f.format) cells[i]!.fmt = f.format;
    taken.add(i);
  }
  const nc = numberContext(doc);
  const shown = (s: string) => mtextPlainLines(s).join(' ').trim();
  // 하나를 글로 되돌리면 그 셀을 가리키던 식의 값이 달라질 수 있어 더 뺄 것이 없을 때까지
  for (let again = !stale && taken.size > 0; again; ) {
    again = false;
    for (const [i, text] of calculate(rt.data, nc).texts) {
      if (!taken.has(i) || shown(cells[i]!.text) === shown(text)) continue;
      delete cells[i]!.formula;
      delete cells[i]!.fmt;
      taken.delete(i);
      again = true;
    }
  }
  return { ...rt, lost: fields.length - taken.size };
}
