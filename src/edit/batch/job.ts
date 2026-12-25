/**
 * 여러 도면을 한꺼번에 바꾸는 일(DWGCONVERT — 790차)의 할 일과 결과. 화면과 워커가 함께 쓰는 꼴만 둔다.
 * 파일 하나마다 읽기 → 속성 값 바꾸기 → 글 찾아 바꾸기(적은 차례대로) → 쓰기로 한다. 앞 규칙이 바꾼 글을 다음 규칙이 본다
 */
import type { FindKind } from '../annot/textslots';

export interface FindRule {
  find: string;
  to: string;
  matchCase: boolean;
  wholeWord: boolean;
}

/** 블록 이름(비우면 모든 블록 — 와일드카드 * ? 도 된다)과 태그로 고른 속성의 값을 통째로 바꾼다 */
export interface AttribRule {
  block: string;
  tag: string;
  value: string;
}

export interface DrawingEdits {
  attribs: AttribRule[];
  finds: FindRule[];
  /** 찾을 글의 갈래 */
  kinds: FindKind[];
  /** 블록 정의 안의 글까지(표제란에 글로 적은 회사 이름) */
  blocks: boolean;
  /** 잠긴 도면층의 글까지 */
  locked: boolean;
}

/** 바뀌는 글 하나. 블록 정의 안의 글은 놓인 수와 상관없이 하나다 */
export interface DrawingChange {
  kind: FindKind;
  /** 여러 줄 문자인지(kind가 text일 때) · 블록 정의의 상수 속성인지 */
  form?: 'mtext' | 'constant';
  /** 글이 든 공간이나 블록의 이름. 모형은 빈 글 */
  place: string;
  /** 블록 정의 안인지 */
  inBlock: boolean;
  /** 속성이 달린 블록 이름과 태그 */
  block?: string;
  tag?: string;
  cell?: { r: number; c: number };
  /** 서식 코드를 뺀 앞뒤 글. 바꾸지 않는 것(why)은 바꿨을 때의 글이다 */
  before: string;
  after: string;
  /** 바꾼 자리의 수. 속성 값 바꾸기는 하나로 센다 */
  n: number;
  /** 바꾸지 않은 까닭: 필드나 식이 정하는 글, 잠긴 도면층, 내용이 잠긴 셀 */
  why?: 'field' | 'locked' | 'cell';
}

/** 할 일이 없는지: 찾을 글도 태그도 없다 */
export const nothingToEdit = (e: DrawingEdits): boolean => !e.attribs.some((r) => r.tag.trim()) && !e.finds.some((r) => r.find);
/** 바꾼 자리의 수 */
export const changedCount = (list: readonly DrawingChange[]): number => list.reduce((n, c) => n + (c.why ? 0 : c.n), 0);
/** 바꾸지 않고 둔 자리의 수 */
export const leftCount = (list: readonly DrawingChange[]): number => list.reduce((n, c) => n + (c.why ? c.n : 0), 0);
