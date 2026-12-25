/**
 * FIND(찾기 및 대치): 찾을 위치(전체 도면·현재 공간·선택한 객체)와 찾을 객체 종류(문자·블록 속성 값·치수 문자 재지정·
 * 표 문자·다중 지시선 문자)에서 일치를 찾고 바꾼다. 대치 한 번(모두 대치 포함)은 명령 취소 한 단계다.
 * 필드가 있는 문자(바꾸면 필드가 사라진다)와 잠긴 도면층의 객체는 바꾸지 않고 센다.
 */
import type { Entity } from '../../core/model';
import { tableKey } from '../../core/model';
import { type FindOptions, countMatches, replaceMatches } from '../../edit/annot/findreplace';
import { type FindKind, type TextSlot, slotText, textSlots, writeSlot } from '../../edit/annot/textslots';
import type { EditOp } from '../../edit/session';
import { cloneEntity, isLayoutBlock } from '../../edit/session';
import { setTexts } from '../../edit/table/model';
import { isEditableTable } from '../../edit/table/entity';
import { readTable } from '../../edit/table/read';
import { columnName } from '../../edit/table/model';
import type { App, CommandContext } from '../app';
import { commitResults } from '../modify';
import { commitTable } from '../tablecmds';
import { detachedContext } from './entity';
import { ft } from '../filetext';

export type { FindKind };

export const FIND_KINDS: { key: FindKind; label: string }[] = [
  { key: 'text', label: '문자(단일 행·여러 줄)' },
  { key: 'attrib', label: '블록 속성 값' },
  { key: 'dim', label: '치수 문자 재지정' },
  { key: 'table', label: '표 문자' },
  { key: 'mleader', label: '다중 지시선 문자' },
];

export type FindScope = 'all' | 'space' | 'selection';

export interface FindQuery extends FindOptions {
  query: string;
  scope: FindScope;
  kinds: ReadonlySet<FindKind>;
}

export interface FindTarget extends TextSlot {
  /** 문자를 가진 객체(속성이면 블록 참조) */
  handle: string;
  space: string;
  label: string;
  /** 보이는 글자 */
  preview: string;
  count: number;
  locked?: boolean;
}

function labelOf(e: Entity, s: TextSlot): string {
  if (s.kind === 'text') return e.type === 'TEXT' ? '문자' : '여러 줄 문자';
  if (s.kind === 'attrib') return `속성 ${ft(s.tag ?? '')}`;
  if (s.kind === 'table') return `표 ${columnName(s.cell!.c)}${s.cell!.r + 1}`;
  return s.kind === 'dim' ? '치수' : '다중 지시선';
}

/** 찾을 객체들(공간 블록 이름과 함께) */
function scopeEntities(app: App, scope: FindScope): { e: Entity; space: string }[] {
  const st = app.active!;
  const out: { e: Entity; space: string }[] = [];
  if (scope === 'selection') {
    for (const h of st.selection) {
      const e = st.doc.entityIndex.get(h);
      const space = st.session.ownerOf(h);
      if (e && space) out.push({ e, space });
    }
    return out;
  }
  const keys = scope === 'all' ? [...st.doc.blocks.keys()].filter(isLayoutBlock) : [st.space];
  for (const k of keys) for (const e of st.doc.blocks.get(k)?.entities ?? []) out.push({ e, space: k });
  return out;
}

/** 일치가 있는 문자들. 숨긴 속성은 보지 않는다 */
export function findTargets(app: App, q: FindQuery): FindTarget[] {
  const { doc } = app.active!;
  const out: FindTarget[] = [];
  if (!q.query) return out;
  // 찾은 수로 멈추지 않는다(460차 — 전에는 객체 2,001개에서 멈춰 셈 글이 틀리고 「모두 대치」가 그 뒤 일치를 조용히 남겼다; 2026-11-02 「자르지 말 것」)
  for (const { e, space } of scopeEntities(app, q.scope))
    for (const s of textSlots(e, doc, q.kinds)) {
      const count = s.hidden ? 0 : countMatches(s.src, s.mode, q.query, q);
      if (count) out.push({ ...s, handle: e.handle, space, label: labelOf(e, s), locked: !!doc.layers.get(tableKey(e.layer))?.locked, count, preview: slotText(s.src, s.mode) });
    }
  return out;
}

export interface ReplaceSummary {
  /** 바꾼 일치 수 */
  replaced: number;
  /** 바꾼 객체 수 */
  objects: number;
  skippedField: number;
  skippedLocked: number;
}

/** 찾은 문자들의 일치를 모두 바꾼다(한 번의 명령 취소) */
export function replaceTargets(app: App, targets: readonly FindTarget[], q: FindQuery, replacement: string, ctx?: CommandContext): ReplaceSummary {
  const st = app.active!;
  const sum: ReplaceSummary = { replaced: 0, objects: 0, skippedField: 0, skippedLocked: 0 };
  const c = ctx ?? detachedContext(app);
  const group = c.group;
  // 객체마다 고친 사본(같은 객체의 여러 대상 — 속성·셀 — 을 한 사본에)
  const edited = new Map<string, Entity>();
  const tables = new Map<string, FindTarget[]>();
  for (const t of targets) {
    if (t.locked) {
      sum.skippedLocked++;
      continue;
    }
    if (t.field) {
      sum.skippedField++;
      continue;
    }
    if (t.kind === 'table') {
      const l = tables.get(t.handle) ?? [];
      l.push(t);
      tables.set(t.handle, l);
      continue;
    }
    const orig = st.doc.entityIndex.get(t.handle);
    if (!orig) continue;
    const e = edited.get(t.handle) ?? cloneEntity(orig);
    // 찾은 뒤 바뀌었을 수 있으니 지금 글에서 바꾼다
    const now = textSlots(e, st.doc, new Set([t.kind])).find((s) => s.attrib === t.attrib);
    const r = now && replaceMatches(now.src, now.mode, q.query, replacement, q);
    if (!r?.count) continue;
    writeSlot(e, now!, r.text);
    sum.replaced += r.count;
    edited.set(t.handle, e);
  }
  // 문자·속성·다중 지시선: 한 번에. 치수는 블록을 다시 만든다
  const ops: EditOp[] = [];
  const dims: Entity[] = [];
  for (const [hd, e] of edited) {
    const before = st.doc.entityIndex.get(hd)!;
    const block = st.session.ownerOf(hd);
    if (!block || JSON.stringify(before) === JSON.stringify(e)) continue;
    if (e.type === 'DIMENSION') dims.push(e);
    // 자리 짐작(108차 — 많은 문자를 바꿀 때 적용이 블록 전체의 자리 표를 만들지 않게)
    else ops.push(st.session.hinted({ kind: 'modify', block, before, after: e }));
    sum.objects++;
  }
  if (ops.length) st.session.commit({ label: 'FIND', ops, group });
  if (dims.length) commitResults(app, c, [{ replace: dims }], 'FIND', { quiet: true });
  // 표: 셀 문자를 바꿔 표마다 확정(같은 묶음 번호라 한 단계)
  for (const [hd, cells] of tables) {
    const e = st.doc.entityIndex.get(hd);
    if (!isEditableTable(e)) continue;
    const t = readTable(e, st.doc);
    if (!t) continue;
    // 34차: 내용이 잠긴 셀은 바꾸지 않는다
    const now = new Map(textSlots(e, st.doc, new Set(['table'])).map((s) => [`${s.cell!.r},${s.cell!.c}`, s]));
    let n = 0;
    const texts = cells.flatMap(({ cell }) => {
      const s = now.get(`${cell!.r},${cell!.c}`);
      const r = s && !s.shut ? replaceMatches(s.src, 'mtext', q.query, replacement, q) : null;
      n += r?.count ?? 0;
      return r?.count ? [{ ...cell!, text: r.text }] : [];
    });
    if (!n) continue;
    sum.replaced += n;
    sum.objects++;
    commitTable(app, { entity: e, space: st.session.ownerOf(hd) ?? st.space, style: t.style, styleHandle: t.styleEntry?.handle }, setTexts(t.data, texts), 'FIND', group);
  }
  return sum;
}
