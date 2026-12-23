/**
 * 도면 변수 읽기·쓰기 — AutoCAD 도움말 「Saved in: Drawing」인데 DXF 머리말에 자리가 없는 시스템 변수는 도면 변수 사전의
 * DICTIONARYVAR로 둔다(639차 FIELDEVAL·CANNOSCALE과 같은 길, `edit/annoscale/vars.ts`). 저장하면 파일에 남고 다른 도면으로 새지 않는다.
 * 이름 있는 객체 사전이 없는 도면(OBJECTS 절 없는 R12 DXF 등 — 사전 자리가 없음)은 그 도면에만 기억한다(파일에는 자리가 없어 남지 않음 —
 * `CadDocument.memoVars`). DIMLAYER(640차)·도면 비교 변수(641차)가 함께 쓴다.
 */
import type { CadDocument } from '../core/model';
import { dictVarOps, readDictVar } from '../edit/annoscale/vars';
import type { DocState } from './docstate';

/** 그 도면의 변수 값(없으면 undefined) */
export function docVar(doc: CadDocument, name: string): string | undefined {
  return readDictVar(doc, name) ?? doc.memoVars?.get(name);
}

/**
 * 그 도면의 변수를 바꾼다 — 명령 취소 한 단계(`group`을 주면 그 명령 묶음에 합침), 같은 값이면 확정하지 않음. 확정한 작업 수.
 * 사전 없는 도면은 파일 밖 칸(`memoVars`)을 편집 작업 `docVar` 하나로 바꾼다(701차 — 642차 결정 거리: AutoCAD 「UNDO」의 되돌리지 않는
 * 것(열기·닫기·저장·정보 표시·그래픽 표시·재생성·내보내기)에 도면 변수 바꿈은 없다. 전에는 앱 모듈 표에만 적어 U가 그 바꿈 대신 앞 명령을 되돌렸다)
 */
export function setDocVar(st: DocState, name: string, value: string, group?: number): number {
  const ops = dictVarOps(st.doc, name, value, () => st.session.newHandle());
  if (ops.length) st.session.commit({ label: name, ops, group });
  else if (docVar(st.doc, name) !== value) {
    st.session.commit({ label: name, ops: [{ kind: 'docVar', name, before: st.doc.memoVars?.get(name), after: value }], group });
    return 1;
  }
  return ops.length;
}

/** 측정(MEASUREGEOM)이 늘 빠른 측정으로 시작하는지(MEASUREMODE 1 — 776차). 처음 값 0은 마지막에 쓴 옵션으로 시작한다 */
export const quickFirst = (doc: CadDocument): boolean => docVar(doc, 'MEASUREMODE')?.trim() === '1';
