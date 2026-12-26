/**
 * 도면 하나의 글을 규칙대로 바꾼다(여러 도면을 한꺼번에 바꾸기 — 790차). 엔진 워커가 읽은 문서에 바로 하고, 화면 · 열린 도면 · 되돌리기와 상관없다.
 * 글 자리와 바꾸는 셈은 FIND와 같고(annot/textslots.ts · findreplace.ts), 치수의 그림과 표의 그림도 같은 함수로 다시 짓는다.
 * FIND와 다른 것: 블록 정의 안의 글(보이는 것만 — 상수 속성은 들고, 값을 묻는 속성의 기본값은 보이지 않아 두고 말하지도 않는다)과 잠긴 도면층의 글을 고를 수 있다.
 * 외부 참조에서 온 블록과, 치수 · 표의 그림 블록(*D · *T)은 보지 않는다: 앞의 것은 그 파일에 있고 뒤의 것은 다시 짓는다.
 * 일의 양: 모든 객체를 한 번 보고, 바뀌는 객체만 베낀다
 */
import type { AttribEntity, BlockDef, CadDocument, Entity } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import type { TextEngine } from '../../text/layout';
import { type RichDoc, decodeStack, deleteRange, docLength, fmtAt, insertText, parseRich, serializeRich } from '../../text/mtextedit';
import { type TextMode, replaceMatches } from '../annot/findreplace';
import { type FindKind, type TextSlot, slotLines, slotText, textSlots, writeSlot } from '../annot/textslots';
import { dimensionBlockOps } from '../dim/blockops';
import { withDimVarsCache } from '../dim/vars';
import { blockDisplayName } from '../extract';
import { numberContext } from '../field/evaluate';
import { type EditOp, EditSession, cloneEntity, isLayoutBlock } from '../session';
import { isEditableTable } from '../table/entity';
import { rowMeasurer } from '../table/measure';
import { fitRowHeights, setTexts } from '../table/model';
import { updateTableOps } from '../table/ops';
import { readTable } from '../table/read';
import { recalcTable } from '../table/recalc';
import { oneLine } from '../util/oneline';
import { wcmatch } from '../util/wildcard';
import { type AttribRule, type DrawingChange, type DrawingEdits, expandCell, placeKey } from './job';

/** 외부 참조(4) · 겹침(8)과 거기서 온 블록(16 · 이름의 |), 다시 짓는 그림 블록 */
export const skipped = (b: BlockDef): boolean => !!(b.flags & 0x1c) || b.name.includes('|') || /^\*[DTEX]\d*$/i.test(b.name);

/** 블록 정의의 상수 속성(2). 참조에는 값이 없고 정의의 글 그대로 보인다. 숨긴 것(1)은 아니다 */
export const constantOf = (e: Entity): AttribEntity | null => (e.type === 'ATTDEF' && 'tag' in e && (e.attFlags & 3) === 2 ? e : null);

/** 보이는 글의 n번째 글자가 문서의 몇째 조각인지 */
function offsetOf(doc: RichDoc, n: number): number {
  let [off, seen] = [0, 0];
  for (const p of doc.paras) {
    for (const it of p.items) {
      if (seen >= n) return off;
      seen += it.k === 'ch' ? it.c.length : it.k === 'tab' ? 1 : it.k === 'stack' ? decodeStack(it.top).length + decodeStack(it.bot).length + 1 : 0;
      off++;
    }
    if (seen >= n) return off;
    [off, seen] = [off + 1, seen + 1];
  }
  return docLength(doc);
}

/** 보이는 글을 통째로(range를 주면 그 글자들만) 바꾼 서식 문자열. 첫 글자의 서식을 받는다 */
function withValue(src: string, mode: TextMode, value: string, range?: readonly [number, number]): string {
  const doc = parseRich(src, { mode: mode === 'text' ? 'text' : 'mtext' });
  const [from, to] = range ? [offsetOf(doc, range[0]), offsetOf(doc, range[1])] : [0, docLength(doc)];
  const f = fmtAt(doc, range ? from + 1 : 0);
  deleteRange(doc, from, to);
  insertText(doc, from, value, f);
  return serializeRich(doc, { mode: mode === 'text' ? 'text' : 'mtext' });
}

/** 글 하나에 넣을 값: 통째로이거나 그 일부들이거나, 서식 코드까지 든 글 */
interface Own {
  value?: string;
  raw?: string;
  parts: { value: string; range: [number, number] }[];
}
/** 규칙들을 차례로 지난 글과 바꾼 자리의 수. 바뀌지 않으면 null */
function rewrite(s: TextSlot, edits: DrawingEdits, block: string, kinds: ReadonlySet<FindKind>, rules: readonly AttribRule[], own: Own | undefined): { text: string; n: number } | null {
  let [text, n] = [s.src, 0];
  if (own?.raw !== undefined) return own.raw === s.src ? null : { text: own.raw, n: 1 };
  if (own !== undefined) {
    // 한 줄 속성에는 줄바꿈을 넣을 수 없다
    const line = (v: string): string => (s.mode === 'text' ? oneLine(v) : v);
    if (own.value !== undefined) text = withValue(text, s.mode, line(own.value));
    // 뒤의 것부터: 앞의 자리가 밀리지 않는다
    else for (const p of [...own.parts].sort((a, b) => b.range[0] - a.range[0])) text = withValue(text, s.mode, line(p.value), p.range);
    return slotLines(text, s.mode) === slotLines(s.src, s.mode) ? null : { text, n: 1 };
  }
  if (s.kind === 'attrib')
    for (const r of rules) {
      if (tableKey(r.tag.trim()) !== tableKey(s.tag ?? '') || (r.block.trim() && !wcmatch(block, r.block.trim()))) continue;
      const next = withValue(text, s.mode, r.value);
      // 서식만 다른 것은 값이 같은 것이다
      if (slotText(next, s.mode) !== slotText(text, s.mode)) [text, n] = [next, 1];
    }
  if (!s.hidden && kinds.has(s.kind))
    for (const r of edits.finds) {
      const got = replaceMatches(text, s.mode, r.find, r.to, r);
      if (got.count && got.text !== text) [text, n] = [got.text, n + got.count];
    }
  return n && text !== s.src ? { text, n } : null;
}

/**
 * 문서를 바꾸고 바뀐 글들을 답한다. dry면 문서는 그대로 두고 바뀔 글만 답한다(바꾸기 전에 보이기 — 같은 셈이라 실제로 바꾼 것과 같다).
 * text = 표의 행 높이를 재는 문자 엔진. 표의 글을 바꾸기 전에 글꼴을 받아 두어야 한다. live = 열린 도면의 편집 세션과 한 번에 되돌릴 묶음(799차)
 */
export function editDrawing(doc: CadDocument, edits: DrawingEdits, text: TextEngine, dry = false, live?: { session: EditSession; label: string; group?: number }): DrawingChange[] {
  const out: DrawingChange[] = [];
  const kinds = new Set(edits.kinds);
  const rules = edits.attribs.filter((r) => r.tag.trim());
  const cells = new Map<string, Own>();
  for (const { at, value, range, raw } of (edits.cells ?? []).flatMap(expandCell)) {
    const had = cells.get(at) ?? { parts: [] };
    if (raw !== undefined) had.raw = raw;
    else if (range) had.parts.push({ value, range });
    else had.value = value;
    cells.set(at, had);
  }
  const only = edits.only && new Set(edits.only);
  // 속성 값 바꾸기는 갈래를 고르지 않아도 한다
  const looked = new Set<FindKind>([...(edits.finds.some((r) => r.find) ? kinds : []), ...(rules.length || cells.size ? (['attrib'] as const) : []), ...[...cells.keys()].flatMap((at): FindKind[] => (at.includes(',') ? ['table'] : at.includes(':') ? [] : ['text', 'dim', 'mleader']))]);
  if (!looked.size) return out;
  const layoutOf = new Map(doc.layouts.map((l) => [tableKey(l.blockName), l.name]));
  const session = live?.session ?? new EditSession(doc, () => {});
  const step = live ? { label: live.label, ...(live.group === undefined ? {} : { group: live.group }) } : { label: 'DWGCONVERT' };
  const ops: EditOp[] = [];
  const dims: { block: string; before: Entity; after: Entity; index: number }[] = [];
  const tables: { space: string; handle: string; texts: { r: number; c: number; text: string }[] }[] = [];

  for (const [key, b] of doc.blocks) {
    const inBlock = !isLayoutBlock(key);
    if (inBlock && ((!edits.blocks && !cells.size) || skipped(b))) continue;
    const place = inBlock ? b.name : key === MODEL_SPACE ? '' : (layoutOf.get(key) ?? b.name);
    b.entities.forEach((e, index) => {
      const fixed = inBlock ? constantOf(e) : null;
      const slots: TextSlot[] = fixed ? (looked.has('attrib') ? [{ kind: 'attrib', mode: fixed.mtext ? 'mtext' : 'text', src: fixed.mtext ? fixed.mtext.text : fixed.text, tag: fixed.tag }] : []) : textSlots(e, doc, looked);
      if (!slots.length) return;
      const block = fixed ? b.name : e.type === 'INSERT' ? blockDisplayName(doc, e) : '';
      const locked = !edits.locked && !!doc.layers.get(tableKey(e.layer))?.locked;
      let after: Entity | null = null;
      const boxes: { r: number; c: number; text: string }[] = [];
      for (const s of slots) {
        const at = placeKey(e.handle, s);
        const own = cells.get(at);
        // 표에서 고친 칸은 고른 것과 상관없이 넣는다
        if (own === undefined && ((only && !only.has(at)) || (inBlock && !edits.blocks))) continue;
        const r = rewrite(s, edits, block, kinds, rules, own);
        if (!r) continue;
        const why = s.field ? 'field' : locked ? 'locked' : s.shut ? 'cell' : undefined;
        out.push({
          kind: s.kind,
          ...(fixed ? { form: 'constant' as const } : e.type === 'MTEXT' ? { form: 'mtext' as const } : {}),
          place,
          inBlock,
          ...(s.kind === 'attrib' ? { block, tag: s.tag ?? '' } : {}),
          ...(s.cell ? { cell: s.cell } : {}),
          at,
          before: slotText(s.src, s.mode),
          after: slotText(r.text, s.mode),
          n: r.n,
          ...(why ? { why } : {}),
        });
        if (why || dry) continue;
        if (s.cell) boxes.push({ ...s.cell, text: r.text });
        else {
          after ??= cloneEntity(e);
          const own = fixed && constantOf(after);
          if (own) {
            if (own.mtext) own.mtext.text = r.text;
            own.text = own.mtext ? slotText(r.text, 'mtext') : r.text;
          } else writeSlot(after, s, r.text);
        }
      }
      if (boxes.length) tables.push({ space: key, handle: e.handle, texts: boxes });
      if (after?.type === 'DIMENSION') dims.push({ block: key, before: e, after, index });
      else if (after) ops.push({ kind: 'modify', block: key, before: e, after, index });
    });
  }

  if (dims.length) {
    // 이 묶음이 만들 블록 이름을 함께 센다
    const names = new Set<string>();
    withDimVarsCache(() => {
      for (const d of dims) {
        const { block } = d.before as { block?: string };
        try {
          if (d.after.type === 'DIMENSION') ops.push(...dimensionBlockOps({ doc, session }, d.after, true, names));
        } catch {
          // 생성기가 못 다루는 치수는 글만 바꾸고 그림 블록은 둔다(modify.ts commitResults와 같다)
          Object.assign(d.after, { block });
        }
        ops.push({ kind: 'modify', ...d });
      }
    });
  }
  if (ops.length) session.commit({ ...step, ops });
  for (const { space, handle, texts } of tables) {
    const e = doc.entityIndex.get(handle);
    const t = isEditableTable(e) ? readTable(e, doc) : null;
    if (!t || !isEditableTable(e)) continue;
    const data = fitRowHeights(recalcTable(setTexts(t.data, texts), numberContext(doc)), t.style, rowMeasurer(text, doc));
    session.commit({ ...step, ops: updateTableOps(doc, () => session.newHandle(), e, space, data, t.style, t.styleEntry?.handle).ops });
  }
  return out;
}

/** 바꾼 글이 새로 쓰는 글자들: 표의 행 높이를 재기 전에 글꼴을 받는다 */
export const newLetters = (edits: DrawingEdits): string => [...edits.finds.map((r) => r.to), ...edits.attribs.map((r) => r.value), ...(edits.cells ?? []).map((c) => c.value)].join('');
