/**
 * 객체 하나에 든 글들: 문자 · 블록 속성 값 · 치수의 덮어쓴 글 · 다중 지시선 · 표의 셀. FIND(app/textedit/findreplace.ts)와 여러 도면을 한꺼번에 바꾸는 일
 * (edit/batch/apply.ts)이 같은 자리를 읽고 쓴다(790차에 FIND에서 나눴다)
 */
import type { CadDocument, Entity } from '../../core/model';
import { hasAcadField } from '../../io/fields';
import { parseRich, plainText } from '../../text/mtextedit';
import { fieldTemplate } from '../field/store';
import { isEditableTable } from '../table/entity';
import { LOCK_CONTENT, cellLock } from '../table/model';
import { readTable } from '../table/read';
import type { TextMode } from './findreplace';

export type FindKind = 'text' | 'attrib' | 'dim' | 'table' | 'mleader';

export interface TextSlot {
  kind: FindKind;
  mode: TextMode;
  /** 서식 코드가 든 글 그대로 */
  src: string;
  /** 속성의 차례와 태그 */
  attrib?: number;
  tag?: string;
  /** 숨긴 속성 */
  hidden?: boolean;
  cell?: { r: number; c: number };
  /** 필드나 식이 정하는 글: 바꾸면 필드가 사라진다 */
  field?: boolean;
  /** 내용이 잠긴 셀 */
  shut?: boolean;
}

/** 서식 코드를 뺀 보이는 글. 줄바꿈은 \n, 치수의 측정값 자리는 <> */
export const slotLines = (src: string, mode: TextMode): string => plainText(parseRich(src, { mode: mode === 'text' ? 'text' : 'mtext', measure: mode === 'dim' }), () => '', '<>');
/** 보이는 글을 한 줄로 */
export const slotText = (src: string, mode: TextMode): string => slotLines(src, mode).replace(/\n/g, ' ');

/** 필드가 정하는 글: 이 앱의 기록이나, AutoCAD가 확장 사전에 둔 필드(792차 — 전에는 보통 글로 보고 바꿔, AutoCAD가 도면을 다시 그리면 앞의 값으로 되돌아갔다) */
const fielded = (e: { xdata?: Entity['xdata']; xdict?: string }, doc: CadDocument): boolean => fieldTemplate(e) !== null || hasAcadField(doc, e);

/** 객체에 든 글들. 표는 셀마다 하나 */
export function textSlots(e: Entity, doc: CadDocument, kinds: ReadonlySet<FindKind>): TextSlot[] {
  switch (e.type) {
    case 'TEXT':
    case 'MTEXT':
      return kinds.has('text') ? [{ kind: 'text', mode: e.type === 'TEXT' ? 'text' : 'mtext', src: e.text, field: fielded(e, doc) }] : [];
    case 'INSERT':
      return [
        ...(kinds.has('attrib')
          ? e.attribs.map((a, i): TextSlot => ({ kind: 'attrib', mode: a.mtext ? 'mtext' : 'text', src: a.mtext ? a.mtext.text : a.text, attrib: i, tag: a.tag, hidden: !!(a.attFlags & 1), field: fielded(a, doc) }))
          : []),
        ...(kinds.has('table') ? tableSlots(e, doc) : []),
      ];
    case 'DIMENSION':
      return kinds.has('dim') && e.text && e.text !== ' ' ? [{ kind: 'dim', mode: 'dim', src: e.text }] : [];
    case 'MULTILEADER':
      return kinds.has('mleader') && e.contentType === 2 && e.context.text ? [{ kind: 'mleader', mode: 'mtext', src: e.context.text.text }] : [];
    case 'ACAD_TABLE':
      return kinds.has('table') ? tableSlots(e, doc) : [];
    default:
      return [];
  }
}

function tableSlots(e: Entity, doc: CadDocument): TextSlot[] {
  const t = isEditableTable(e) ? readTable(e, doc) : null;
  if (!t) return [];
  const out: TextSlot[] = [];
  for (let r = 0; r < t.data.rows; r++)
    for (let c = 0; c < t.data.cols; c++) {
      const cell = t.data.cells[r * t.data.cols + c];
      // 750차: 식이 든 셀은 값으로 찾고, 바꾸기는 필드처럼 건너뛴다(값은 식이 정한다)
      if (cell?.text) out.push({ kind: 'table', mode: 'mtext', src: cell.text, cell: { r, c }, field: cell.formula !== undefined, shut: !!(cellLock(t.data, r, c) & LOCK_CONTENT) });
    }
  return out;
}

/** 베낀 객체 e의 그 자리에 글을 쓴다. 표의 셀은 표를 다시 지어야 하므로 받지 않는다(table/model.ts setTexts) */
export function writeSlot(e: Entity, s: TextSlot, text: string): void {
  if (s.kind === 'text' && (e.type === 'TEXT' || e.type === 'MTEXT')) e.text = text;
  else if (s.kind === 'attrib' && e.type === 'INSERT') {
    const a = e.attribs[s.attrib!];
    if (a?.mtext) {
      a.mtext.text = text;
      a.text = slotText(text, 'mtext');
    } else if (a) a.text = text;
  } else if (s.kind === 'dim' && e.type === 'DIMENSION') e.text = text;
  else if (s.kind === 'mleader' && e.type === 'MULTILEADER' && e.context.text) e.context.text.text = text;
}
