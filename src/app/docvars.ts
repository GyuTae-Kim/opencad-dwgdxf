/**
 * 도면 변수 읽기·쓰기 — AutoCAD 도움말 「Saved in: Drawing」인데 DXF 머리말에 자리가 없는 시스템 변수는 도면 변수 사전의
 * DICTIONARYVAR로 둔다(639차 FIELDEVAL·CANNOSCALE과 같은 길, `edit/annoscale/vars.ts`). 저장하면 파일에 남고 다른 도면으로 새지 않는다.
 * 이름 있는 객체 사전이 없는 도면(OBJECTS 절 없는 R12 DXF 등 — 사전 자리가 없음)은 그 도면에만 기억한다(파일에는 자리가 없어 남지 않음).
 * DIMLAYER(640차)·도면 비교 변수(641차)가 함께 쓴다.
 */
import type { CadDocument } from '../core/model';
import { dictVarOps, readDictVar } from '../edit/annoscale/vars';
import type { DocState } from './docstate';

/** 사전 없는 도면의 변수(도면마다) */
const noDict = new WeakMap<CadDocument, Map<string, string>>();

/** 그 도면의 변수 값(없으면 undefined) */
export function docVar(doc: CadDocument, name: string): string | undefined {
  return readDictVar(doc, name) ?? noDict.get(doc)?.get(name);
}

/**
 * 그 도면의 변수를 바꾼다 — 명령 취소 한 단계(`group`을 주면 그 명령 묶음에 합침), 같은 값이면 확정하지 않음.
 * 확정한 작업 수(사전 없는 도면은 0 — 그 도면에만 기억).
 */
export function setDocVar(st: DocState, name: string, value: string, group?: number): number {
  const ops = dictVarOps(st.doc, name, value, () => st.session.newHandle());
  if (ops.length) st.session.commit({ label: name, ops, group });
  else if (readDictVar(st.doc, name) !== value) {
    let m = noDict.get(st.doc);
    if (!m) noDict.set(st.doc, (m = new Map()));
    m.set(name, value);
  }
  return ops.length;
}
