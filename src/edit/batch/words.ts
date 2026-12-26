/** 두 말 도면(WORDSET — 800차)의 할 일과 결과. 화면과 워커가 함께 쓰는 꼴만 둔다 */
import type { Entity, TextStyle } from '../../core/model';
import type { FindKind } from '../annot/textslots';
import type { InsertHow, MarkNote } from './marks';

/** 글 하나가 있는 자리 */
export interface WordPlace {
  /** 글 자리(job.ts placeKey) */
  at: string;
  kind: FindKind;
  /** 놓인 배치나 블록의 이름. 모형은 빈 글 */
  place: string;
  inBlock: boolean;
  layer: string;
  /** 표시가 든 글(marks.ts) */
  text: string;
  notes: MarkNote[];
  /** 속성의 태그. 태그는 옮기지 않는다 */
  tag?: string;
  /** 이 블록이 화면에 놓인 수: 하나를 고치면 모두 바뀐다 */
  uses?: number;
  /** 잠긴 도면층 */
  locked?: true;
  /** 바꿀 수 없는 까닭: 필드나 식이 정하는 글, 내용이 잠긴 셀 */
  hold?: 'field' | 'cell';
}
export interface WordSheet {
  places: WordPlace[];
  /** 외부 참조의 이름. 그 안의 글은 뽑지 않는다 */
  xrefs: string[];
  /** 놓이지 않은 블록 안에 있어 뽑지 않은 글의 수 */
  idle: number;
}

export interface WordJob {
  /** 원문(표시가 든 글의 열쇠)과 옮긴 글 */
  pairs: [string, string][];
  /** 자리(at)마다 정한 글(801차). 짝보다 이것이 먼저다 */
  spots?: [string, string][];
  how: InsertHow;
  /** 옆에 넣을 때 사이의 글 */
  gap: string;
  /** 넘칠 때 옮긴 글의 폭을 어디까지 줄일지(1이면 줄이지 않는다) */
  limit: number;
  /** 도면의 글꼴에 없는 글자가 있을 때: 빈 글 = 넣지 않는다, '*' = 그대로 넣는다, 그 밖 = 그 트루타입 글꼴로 적는다 */
  font: string;
  locked: boolean;
}

/** 넘친 것. by = 두른 칸 · 이웃 글 · (두른 칸이 없는 글이 새로 걸친) 선 · 표의 칸 · 두 점에 맞춘 글. need와 room은 도면 단위의 폭이나 높이 */
export interface WordOver {
  by: 'cell' | 'text' | 'line' | 'column' | 'fit';
  need: number;
  room: number;
  /** 칸의 위나 아래로 나갔다: need와 room은 높이다 */
  tall?: true;
  /** 겹친 이웃 글 */
  other?: string;
}
/** 넣은 것 하나 */
export interface WordLine {
  at: string;
  kind: FindKind;
  place: string;
  inBlock: boolean;
  tag?: string;
  before: string;
  after: string;
  /** 실제로 넣은 꼴: 한 줄 속성에는 줄을 더할 수 없어 옆에 넣는다 */
  how: InsertHow;
  /** 넣지 않은 까닭. twice = 같은 글이 이미 아래에 있다 */
  why?: 'field' | 'locked' | 'cell' | 'font' | 'twice' | 'marks';
  /** 도면의 글꼴에 없는 글자들 */
  letters?: string;
  /** 줄인 폭(원래의 몇 배) */
  squeeze?: number;
  over?: WordOver;
  /** 표의 행들이 모두 늘어난 만큼(도면 단위). 표마다 첫 줄에만 적는다 */
  grown?: number;
  /** 자리를 재지 못했다(뒤집히거나 기울어진 평면의 글) */
  blind?: true;
}

/** 실제로 한 것: 고친 파일이 이래야 한다는 도면을 지을 때 쓴다(checkEdited) */
export interface WordDid {
  texts: { at: string; src: string }[];
  /** 한 줄 문자의 폭과 스타일 */
  looks: { at: string; widthFactor?: number; style?: string }[];
  adds: { block: string; entity: Entity }[];
  styles: TextStyle[];
}
