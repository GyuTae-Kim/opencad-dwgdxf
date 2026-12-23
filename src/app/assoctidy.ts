/**
 * 제자리에서 고치거나 지운 뒤 남은 해치 · 치수의 연관을 맞추는 편집 확정 고리(769차 — 셈은 edit/util/assoctidy.ts).
 *
 * 다른 고리가 다 돈 뒤(settle) 본다: 함께 복사한 사본의 연관(carry)이 끝난 다음이고, 명령이 이미 맞춘 것은 건드리지 않는다. 형상이나 치수를 지우면서
 * 연관 기록을 두고 간 편집(도면층 삭제 · 공간 변경 등)은 여기서 ERASE와 같은 따라가기를 한다.
 */
import { pushAll } from '../core/arrays';
import type { Entity } from '../core/model';
import { assocReactors, dimAssocOf } from '../edit/dim/assoc';
import type { EditOp, Transaction } from '../edit/session';
import { tidyHatches } from '../edit/util/assoctidy';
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

function settle(st: DocState, tx: Transaction): Transaction {
  let ops = tx.ops;
  const gone = hasDimAssoc(st) ? leftovers(st, ops) : null;
  if (gone?.size) {
    const more = followOps(st, gone).ops;
    // 같은 확정이 이미 바꾼 객체는 반응자와 사전만 맞춘다
    const at = new Map(ops.flatMap((op, i): [string, number][] => (op.kind === 'modify' ? [[op.before.handle, i]] : [])));
    ops = [...ops];
    pushAll(
      ops,
      more.filter((op) => {
        const i = op.kind === 'modify' ? at.get(op.before.handle) : undefined;
        if (i === undefined || op.kind !== 'modify') return true;
        const was = ops[i] as typeof op;
        const after = { ...was.after, reactors: op.after.reactors, xdict: op.after.xdict } as Entity;
        if (!after.reactors) delete after.reactors;
        if (!after.xdict) delete after.xdict;
        ops[i] = { ...was, after };
        return false;
      }),
    );
  }
  ops = tidyHatches(st.doc, ops, { ownerOf: (h) => st.session.ownerOf(h), hinted: (op) => st.session.hinted(op) });
  return ops === tx.ops ? tx : { ...tx, ops };
}

export function installAssocTidy(app: App): void {
  addHook(app.commitHooks, { name: 'assoctidy', settle });
}
