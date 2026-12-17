/**
 * 외부 참조에 종속된 선종류·문자 스타일·치수 스타일(`참조|이름`)을 현재로 만들거나 객체에 쓰는 것을 거절하는 글(721차 — 715차 외부 참조 도면층과 같은 판단).
 * Autodesk 「About Name Conflicts in External References」: 외부 참조 도면층이나 다른 이름 있는 객체를 바로 쓸 수 없다(참조 도면이 바뀌거나 소거되면 정의가
 * 달라지거나 없어진다). 전에는 외부 참조 도면층만 거절하고 선종류·문자 스타일·치수 스타일은 CHPROP·특성 팔레트·SETVAR·AutoLISP 모두 받았다
 * (특성 팔레트의 치수 스타일 목록만 빼 두었다). 결합하면(`참조$0$이름`) 쓸 수 있다.
 */
import { ft } from '../../app/filetext';

export type XrefNameKind = 'linetype' | 'textStyle' | 'dimStyle';

/** 외부 참조에 종속된 표 레코드인지(70의 16 또는 이름의 `|`) */
export function isXrefDependent(r: { name: string; flags?: number }): boolean {
  return ((r.flags ?? 0) & 16) !== 0 || r.name.includes('|');
}

/** 그 레코드를 쓸 수 없으면 거절 글(쓸 수 있거나 없는 이름이면 null) */
export function xrefNameError(kind: XrefNameKind, r: { name: string; flags?: number } | undefined): string | null {
  if (!r || !isXrefDependent(r)) return null;
  switch (kind) {
    case 'linetype':
      return `외부 참조 선종류 "${ft(r.name)}"은(는) 이 도면에서 쓸 수 없습니다.`;
    case 'textStyle':
      return `외부 참조 문자 스타일 "${ft(r.name)}"은(는) 이 도면에서 쓸 수 없습니다.`;
    case 'dimStyle':
      return `외부 참조 치수 스타일 "${ft(r.name)}"은(는) 이 도면에서 쓸 수 없습니다.`;
  }
}

/**
 * 외부 참조에 종속된 문자 스타일·치수 스타일을 스타일 대화상자에서 고치거나 지우려 할 때의 거절 글(722차 — 쓸 수 있는 이름이면 null).
 * Autodesk 「Dimension Style Manager」: 외부 참조 치수 스타일은 바꾸거나 이름을 바꾸거나 현재로 만들 수 없고, 그것을 바탕으로 새 스타일은 만들 수 있다.
 * 문자 스타일도 같은 외부 참조 종속 객체라 같게 둔다(정의는 참조 도면을 다시 읽을 때마다 그 도면에서 온다). 지우기도 정의를 바꾸는 것이라 막는다
 * (외부 참조 도면층을 지우지 못하는 것과 같다 — app/layers.ts)
 */
export function xrefEditError(kind: 'textStyle' | 'dimStyle', r: { name: string; flags?: number } | undefined): string | null {
  if (!r || !isXrefDependent(r)) return null;
  return kind === 'textStyle' ? `외부 참조 문자 스타일 "${ft(r.name)}"은(는) 고치거나 지울 수 없습니다.` : `외부 참조 치수 스타일 "${ft(r.name)}"은(는) 고치거나 지울 수 없습니다.`;
}
