/**
 * 다른 도면에서 붙여 넣기(PASTECLIP·PASTEORIG·PASTEBLOCK)의 의존 정의 가져오기.
 *
 * 디자인센터와 같은 정의 복사기(src/edit/layertools/clone.ts DefinitionCopier)로 도면층·선종류·문자/치수 스타일·블록·
 * 다중 지시선 스타일·테이블 스타일·여러 줄 스타일(MLINESTYLE)을 가져온다(615차 — 여러 줄 스타일도 정의 복사기가 가져와 블록 안 여러 줄까지 같은 셈).
 * - 이 도면에 같은 이름의 정의가 있으면 이 도면의 것을 쓴다(AutoCAD와 같다).
 * - 익명 블록(*D·*U·*T …)은 이름이 겹치면 이 도면의 다른 블록으로 그려지므로 늘 새 번호로 옮기고 참조를 다시 잇는다.
 * 붙여 넣을 객체(list)는 그 자리에서 이 도면의 이름·핸들을 가리키게 바꾼다. 객체 핸들과 서로 가리키는 연결(연관 해치 경계 등)은
 * 붙여넣기 명령이 새로 붙이므로 원래대로 둔다. 함께 붙여 넣는 지시선이 가리키는 주석은 원래 반응자도 남긴다 — 붙여넣기 명령이 새 핸들을 주기 전에
 * 적어 복사본끼리 잇고 반응자를 지운다(edit/util/leadercopy.ts, 162차).
 */
import type { CadDocument, Entity } from '../core/model';
import { normalizeHandle } from '../core/model';
import type { EditOp } from '../edit/session';
import { type CopierNaming, DefinitionCopier } from '../edit/layertools/clone';
import { leaderAnnotations } from '../edit/util/leadercopy';
import type { DocState } from './docstate';

/** 의존 정의를 가져오는 작업. list의 객체는 이 도면의 정의를 가리키게 바뀐다(같은 배열 자리에 바꿔 넣는다) */
export function pasteDependencies(st: DocState, src: CadDocument, list: Entity[], naming?: CopierNaming): EditOp[] {
  // 목록의 객체는 붙여넣기 명령이 한 번 더 복사하므로 그 자르기는 확정 고리(app/carry.ts)가 옮긴다 — 여기서 만들면 주인 없는 필터가 남았다(764차)
  return copyDependencies(src, st.doc, list, st.doc.blocks.get(st.space)?.recordHandle ?? '', () => st.session.newHandle(), naming, false);
}

/**
 * pasteDependencies의 문서 단위 몸(편집 세션 없이): owner는 객체를 넣을 공간의 블록 기록 핸들, newHandle은 dst의 새 핸들.
 * 비교 스냅샷 도면(edit/compare/transfer.ts buildSnapshot)도 이 작업을 문서에 바로 넣는다(613차 — 같은 셈 한 곳).
 * clips = 목록에 바로 든 블록 참조의 자르기도 여기서 만들지(블록 안의 것은 늘 만든다).
 * naming = 이름 규칙(비교 가져오기 — 같은 이름의 다른 블록에 `_$0$_`를 붙인다, 762차). 붙여넣기는 주지 않는다(이 도면의 것을 쓴다).
 */
export function copyDependencies(src: CadDocument, dst: CadDocument, list: Entity[], owner: string, newHandle: () => string, naming?: CopierNaming, clips = true): EditOp[] {
  if (src === dst) return [];
  const copier = new DefinitionCopier(src, dst, newHandle, naming);
  // 함께 붙여 넣는 지시선이 가리키는 주석(162차)
  const annotated = leaderAnnotations(list);
  for (let i = 0; i < list.length; i++) {
    const e = list[i]!;
    const c = copier.entity(e, owner, clips);
    // 옮길 수 없는 객체(파일을 가리키는 이미지·언더레이, 외부 참조 블록 참조)는 원래대로 둔다
    if (!c) continue;
    // 핸들·소유자·속성 핸들은 붙여넣기 명령이 새로 붙인다
    c.handle = e.handle;
    if (e.owner) c.owner = e.owner;
    else delete c.owner;
    if (c.type === 'INSERT' && e.type === 'INSERT') c.attribs.forEach((a, j) => (a.handle = e.attribs[j]?.handle ?? a.handle));
    // 지시선 주석: 정의 복사가 지운 반응자를 되살려 붙여넣기 명령(noteLeaderCopy)이 주석을 적게 한다 — 같은 도면에서 붙여넣기처럼 함께 붙여 넣으면
    // 복사본끼리 잇는다(Autodesk "Leader Associativity", 162차 — 전에는 연결이 떼어졌다). 반응자는 붙여넣기 명령이 새 핸들을 줄 때 지운다
    if (annotated && e.handle && e.reactors?.length && annotated.has(normalizeHandle(e.handle))) c.reactors = [...e.reactors];
    if (e.paperSpace) c.paperSpace = true;
    else delete c.paperSpace;
    list[i] = c;
  }
  return copier.finish();
}
