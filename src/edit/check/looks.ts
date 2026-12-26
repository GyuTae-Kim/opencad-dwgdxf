/**
 * 점검에서 찾은 것을 고치는 일(여러 도면 점검 CHECKSET — 799차)의 할 일 · 결과 · 고치지 않는 까닭. 화면과 워커가 함께 쓰는 꼴과, 두 쪽이 같은 답을 내야 하는 판정만 둔다.
 * 읽기는 facts.ts, 고치기는 fix.ts, 고친 파일의 확인은 batch/check.ts다
 */
import type { CadColor, LinetypeElement } from '../../core/model';

/** 도면층 하나의 정의와, 객체를 옮겨도 되는지 볼 것 */
export interface LayerLook {
  name: string;
  color: CadColor;
  linetype: string;
  /** 선종류의 무늬. 다른 도면에 만들 때 함께 만든다. 글이나 모양이 든 선종류는 담지 않는다 */
  dashes?: { description: string; patternLength: number; elements: LinetypeElement[] };
  lineweight: number;
  transparency: number;
  plot: boolean;
  description?: string;
  off: boolean;
  frozen: boolean;
  locked: boolean;
  /** 이 층을 동결한 뷰포트들의 핸들(차례대로) */
  frozenIn: string[];
  /** 뷰포트마다 따로 정한 색 · 선가중치가 있다 */
  own: boolean;
}

/** 고치지 않는 까닭 */
export type Hold =
  /** 글에 수가 여럿이라 어느 것이 값인지 모른다 */
  | 'many'
  /** 배치의 치수라 잰 값으로 되돌리면 종이 위의 길이가 나온다 */
  | 'paper'
  | 'field'
  | 'locked'
  /** 다른 것(그룹 · 연관 해치 · 연관 치수 · 필드)이 가리키거나 저마다 딸린 자료가 다르다 */
  | 'linked'
  /** 겹친 둘 사이에 채운 것이 있어 지우면 가려진다 */
  | 'covered'
  /** 옮길 도면층이 꺼졌거나 동결됐다 */
  | 'hidden'
  /** 뷰포트마다 동결한 것이나 색이 두 층에서 다르다 */
  | 'viewport'
  /** 뷰포트의 축척이 도면의 축척 목록에 없다 */
  | 'noscale'
  /** 새 축척의 표현이 없는 주석 객체가 뷰포트에서 사라진다 */
  | 'scaleless'
  /** 다른 단위를 적어 둔 도면: 객체를 그 단위로 그렸을 수 있다 */
  | 'drawn'
  /** 새 파일로 낼 수 없는 도면이다 */
  | 'refused'
  /** 다시 보니 고칠 것이 없다: 먼저 고친 것 때문이거나 도면이 바뀌었다 */
  | 'gone';

/** 고칠 수 있는 갈래 */
export type FixKind = 'tag' | 'index' | 'dim' | 'lfac' | 'twin' | 'zero' | 'defp' | 'layer' | 'font' | 'lock' | 'anno' | 'unit' | 'empty';

/** 도면 하나에서 고칠 것 */
export interface FixJob {
  /** 글을 잰 값으로 되돌릴 치수의 핸들 */
  dims: string[];
  /** DIMLFAC를 뷰포트의 축척에 맞출 배치의 치수(803차). to = 적은 값 */
  lfac: { at: string; to?: number }[];
  /** 지울 겹친 객체의 핸들 */
  drop: string[];
  /** 옮길 도면층. space를 주면 그 공간에 바로 그린 것만(도면층 0 · Defpoints), 없으면 블록 안까지 옮기고 빈 층을 지운다 */
  moves: { from: string; to: LayerLook; space?: string }[];
  /** 바꿀 글꼴 파일의 이름(소문자) */
  fonts: { from: string; to: string }[];
  /** 잠글 뷰포트와, 주석 축척을 뷰포트의 축척에 맞출 뷰포트 */
  lock: string[];
  anno: string[];
  /** 적을 도면 단위($INSUNITS) */
  unit?: number;
  /** 새 글을 적을 자리(809차): 일람표의 개수와 도면 목록의 이름 · 개정. at = 글 자리(batch/job.ts) */
  cells: { kind: 'tag' | 'index'; at: string; value: string }[];
  /** 지울 빈 도면층과 쓰지 않는 블록 */
  empty: { layers: string[]; blocks: string[] };
}

/** 고친 것(또는 고치지 않은 것) 하나 */
export interface FixLine {
  kind: FixKind;
  /** 배치 이름. 모형이면 빈 글이고, 도면 전체의 것이면 null */
  place: string | null;
  /** 블록 정의 안의 것이면 그 블록 */
  block?: string;
  /** 무엇의: 도면층 · 글꼴. 없으면 빈 글 */
  name: string;
  before: string;
  after: string;
  /** 객체의 수 */
  n: number;
  why?: Hold;
}
export interface FixDone {
  lines: FixLine[];
  /** 실제로 한 것 */
  did: FixJob;
}

export const noJob = (): FixJob => ({ dims: [], lfac: [], drop: [], moves: [], fonts: [], lock: [], anno: [], cells: [], empty: { layers: [], blocks: [] } });
export const idleJob = (j: FixJob): boolean => ![j.dims, j.lfac, j.drop, j.moves, j.fonts, j.lock, j.anno, j.cells, j.empty.layers, j.empty.blocks].some((l) => l.length) && j.unit === undefined;

/** 객체를 from에서 to로 옮기면 안 되는 까닭. to가 이 도면에 없으면 새로 만드는 것이라 from의 뷰포트 상태를 그대로 받는다 */
export function moveHold(from: LayerLook | undefined, to: LayerLook | undefined, locked: boolean): Hold | null {
  if (from?.locked && !locked) return 'locked';
  if (to?.off || to?.frozen) return 'hidden';
  if (from?.own || to?.own || (from && to && from.frozenIn.join() !== to.frozenIn.join())) return 'viewport';
  return null;
}

/** ByLayer로 그린 객체를 옮기면 달라지는 것: 색 · 선종류 · 선가중치 · 투명도와 인쇄 여부 */
export const sameLook = (a: LayerLook, b: LayerLook): boolean =>
  a.color.aci === b.color.aci && a.color.rgb === b.color.rgb && a.linetype.toUpperCase() === b.linetype.toUpperCase() && a.lineweight === b.lineweight && a.transparency === b.transparency && a.plot === b.plot;
