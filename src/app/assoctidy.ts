/**
 * 제자리에서 고치거나 지운 뒤 남은 해치 · 치수의 연관을 맞추는 편집 확정 고리(769차 — 셈은 edit/util/assoctidy.ts).
 *
 * 다른 고리가 다 돈 뒤(settle) 본다: 함께 복사한 사본의 연관(carry)이 끝난 다음이고, 명령이 이미 맞춘 것은 건드리지 않는다. 형상이나 치수를 지우면서
 * 연관 기록을 두고 간 편집(도면층 삭제 · 공간 변경 · 배치 삭제 등)은 여기서 ERASE와 같은 따라가기를 한다. 뷰포트의 그림을 옮긴 편집(VPSCALE ·
 * VPSYNC · MVSETUP · ZOOM 등)에는 그 너머의 모형을 잰 배치 치수를 맞추고(770차), OOPS로 되살린 객체의 연관을 되돌린다.
 */
import { pushAll } from '../core/arrays';
import type { Entity, ViewportEntity } from '../core/model';
import { assocReactors, dimAssocOf } from '../edit/dim/assoc';
import { noteHandView, viewShifted } from '../edit/dim/viewlink';
import { type EditOp, type Transaction, isLayoutBlock } from '../edit/session';
import { noteErased, relinkErased } from '../edit/util/assocback';
import { type TidyEnv, tidyHatches } from '../edit/util/assoctidy';
import type { App } from './app';
import { followOps, hasDimAssoc } from './dimassoc';
import type { DocState } from './docstate';
import { addHook } from './hooks';

/** 지운 객체 가운데 연관 기록이 이 확정에서 손대지 않은 채 남는 것 */
function leftovers(st: DocState, ops: readonly EditOp[]): Map<string, null> {
  const out = new Map<string, null>();
  const touched = new Set<string>();
  const kept = new Set<string>();
  for (const op of ops) {
    if (op.kind === 'object') touched.add(op.key);
    else if (op.kind === 'remove') {
      const e = op.entity;
      if ((e.reactors && assocReactors(st.doc, e).length) || (e.type === 'DIMENSION' && dimAssocOf(st.doc, e))) out.set(e.handle, null);
    } else if (op.kind === 'blockDef' && !op.after && isLayoutBlock(op.key)) {
      // 배치를 지우면 뷰포트 너머의 모형 객체에 없어진 기록의 반응자가 남았다
      for (const e of op.before?.entities ?? []) if (e.type === 'VIEWPORT' || e.reactors || (e.type === 'DIMENSION' && e.xdict)) out.set(e.handle, null);
    }
  }
  if (!out.size) return out;
  for (const op of ops) {
    if (op.kind === 'add') kept.add(op.entity.handle);
    else if (op.kind === 'blockDef') for (const e of op.after?.entities ?? []) if (out.has(e.handle)) kept.add(e.handle);
  }
  for (const h of [...out.keys()]) {
    const e = st.doc.entityIndex.get(h);
    const own = e?.type === 'DIMENSION' ? dimAssocOf(st.doc, e)?.obj.handle : undefined;
    if (!e || kept.has(h) || (own && touched.has(own)) || assocReactors(st.doc, e).some((r) => touched.has(r))) out.delete(h);
  }
  return out;
}

/** 따라가기 작업을 더한다. 같은 확정이 이미 바꾼 객체는 반응자와 사전만 맞춘다 */
function merged(ops: EditOp[], more: readonly EditOp[]): EditOp[] {
  if (!more.length) return ops;
  const at = new Map(ops.flatMap((op, i): [string, number][] => (op.kind === 'modify' ? [[op.before.handle, i]] : [])));
  const out = [...ops];
  pushAll(
    out,
    more.filter((op) => {
      const i = op.kind === 'modify' ? at.get(op.before.handle) : undefined;
      if (i === undefined || op.kind !== 'modify') return true;
      const was = out[i] as typeof op;
      const after = { ...was.after, reactors: op.after.reactors, xdict: op.after.xdict } as Entity;
      if (!after.reactors) delete after.reactors;
      if (!after.xdict) delete after.xdict;
      out[i] = { ...was, after };
      return false;
    }),
  );
  return out;
}

/** 이 확정이 종이 위에서 그림을 옮긴 뷰포트. 편집 결과로 이미 맞춘 치수는 기록이 함께 바뀌어 있다(skip) */
function shiftedViews(ops: readonly EditOp[]): { views: Map<string, Entity>; skip: string[] } {
  const views = new Map<string, Entity>();
  const skip: string[] = [];
  for (const op of ops) {
    if (op.kind === 'object') skip.push(op.key);
    else if (op.kind === 'modify' && op.before.type === 'VIEWPORT' && op.after.type === 'VIEWPORT' && viewShifted(op.before, op.after)) views.set(op.after.handle, op.after);
  }
  return { views, skip };
}

function settle(st: DocState, tx: Transaction): Transaction {
  let ops = tx.ops;
  const env: TidyEnv = { ownerOf: (h) => st.session.ownerOf(h), hinted: (op) => st.session.hinted(op) };
  if (hasDimAssoc(st)) {
    const gone = leftovers(st, ops);
    if (gone.size) ops = merged(ops, followOps(st, gone).ops);
    const { views, skip } = shiftedViews(ops);
    // 휠이나 손가락으로 옮긴 뷰는 DIMREGEN으로 맞춘다(Autodesk DIMREGEN)
    if (tx.viewByHand) for (const h of views.keys()) noteHandView(st.doc, st.doc.entityIndex.get(h) as ViewportEntity);
    else if (views.size) ops = merged(ops, followOps(st, views, skip).ops);
    noteErased(st.doc, ops);
  }
  ops = tidyHatches(st.doc, ops, env);
  ops = relinkErased(st.doc, ops, env, tx.ops);
  return ops === tx.ops ? tx : { ...tx, ops };
}

export function installAssocTidy(app: App): void {
  addHook(app.commitHooks, { name: 'assoctidy', settle });
}
