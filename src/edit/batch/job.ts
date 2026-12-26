/**
 * 여러 도면을 한꺼번에 바꾸는 일(DWGCONVERT — 790차 · TITLESET — 792차)의 할 일과 결과. 화면과 워커가 함께 쓰는 꼴만 둔다.
 * 파일 하나마다 읽기 → 속성 값 바꾸기 → 글 찾아 바꾸기(적은 차례대로) → 쓰기로 한다. 앞 규칙이 바꾼 글을 다음 규칙이 본다
 */
import type { WriteWarning } from '../../worker/protocol';
import type { FindKind } from '../annot/textslots';
import type { FixJob } from '../check/looks';
import type { WordJob } from './words';
import type { RowFacts } from '../compare/rows';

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
  /** 속성 하나하나의 새 값(표제란 표에서 고친 칸 — 792차). 여기에 든 속성은 다른 규칙이 보지 않는다 */
  cells?: CellEdit[];
  /** 고른 자리만 찾아 바꾼다(792차). 없으면 모두, 빈 목록이면 하나도 바꾸지 않는다 */
  only?: string[];
  /** 점검에서 고른 것을 고친다(여러 도면 점검 — 799차) */
  fix?: FixJob;
  /** 옮긴 글을 넣는다(두 말 도면 — 800차). 다른 규칙과 함께 쓰지 않는다 */
  words?: WordJob;
}

/** 글로 적은 표제란(drawntitle.ts — 796차)의 블록 이름. 블록의 이름에 쓸 수 없는 글자라 실제 블록과 겹치지 않는다. 화면에는 blockText로 보인다 */
export const DRAWN = '*TITLE*';
export const blockText = (name: string, tr: (s: string) => string): string => (name === DRAWN ? tr('글로 적은 표제란') : name);

/** 속성 하나에 넣을 값. 여러 줄 속성의 줄바꿈은 \n이다 */
export interface CellEdit {
  at: string;
  value: string;
  /** 서식 코드까지 든, 그 자리에 그대로 쓸 글(두 말 도면 — 800차). value보다 이것이 먼저다 */
  raw?: string;
}

/**
 * 글로 적은 표제란의 칸(drawntitle.ts — 796차)에 넣을 값을 글 자리마다로 푼다. 칸의 자리는 줄을 /로, 한 줄에 나란한 글을 &로, 똑같이 겹친 글을 =로 잇고, 글 하나에 줄이 여럿이면 *줄 수,
 * 값이 글의 일부면 뒤에 #처음-끝을 붙인 것이다. 나란한 글은 첫 글에 다 적고 나머지를 비운다. 줄이 남으면 마지막 글에 잇는다
 */
export function expandCell({ at, value, raw }: CellEdit): (CellEdit & { range?: [number, number] })[] {
  if (raw !== undefined) return [{ at, value, raw }];
  const [places, range] = at.split('#') as [string, string?];
  if (range) return [{ at: places, value, range: range.split('-').map(Number) as [number, number] }];
  const lines = value.split('\n');
  const rows = places.split('/');
  return rows.flatMap((row, i) => {
    const groups = row.split('&').map((g) => g.split('*'));
    const n = groups.length > 1 ? 1 : Number(groups[0]![1] ?? 1);
    const text = lines.splice(0, i === rows.length - 1 ? lines.length : n).join('\n');
    return groups.flatMap(([twins], k) => twins!.split('=').map((t) => ({ at: t, value: k ? '' : text })));
  });
}

/** 도면 안의 글 자리 하나: 객체의 핸들과, 그 안의 몇째 속성이나 셀인지. 같은 파일을 다시 읽으면 같다 */
export const placeKey = (handle: string, s: { attrib?: number; cell?: { r: number; c: number } }): string => (s.cell ? `${handle}:${s.cell.r},${s.cell.c}` : s.attrib === undefined ? handle : `${handle}:${s.attrib}`);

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
  /** 글 자리(placeKey) */
  at: string;
  /** 서식 코드를 뺀 앞뒤 글. 바꾸지 않는 것(why)은 바꿨을 때의 글이다 */
  before: string;
  after: string;
  /** 바꾼 자리의 수. 속성 값 바꾸기는 하나로 센다 */
  n: number;
  /** 바꾸지 않은 까닭: 필드나 식이 정하는 글, 잠긴 도면층, 내용이 잠긴 셀 */
  why?: 'field' | 'locked' | 'cell';
}

/** 할 일이 없는지: 고친 칸도 찾을 글도 태그도 없다 */
export const nothingToEdit = (e: DrawingEdits): boolean => !e.cells?.length && !e.attribs.some((r) => r.tag.trim()) && !e.finds.some((r) => r.find);
/** 바꾼 자리의 수 */
export const changedCount = (list: readonly DrawingChange[]): number => list.reduce((n, c) => n + (c.why ? 0 : c.n), 0);
/** 바꾸지 않고 둔 자리의 수 */
export const leftCount = (list: readonly DrawingChange[]): number => list.reduce((n, c) => n + (c.why ? c.n : 0), 0);

/** 내지 않은 까닭(TITLESET — 고친 것 말고는 그대로인 파일만 낸다) */
export type Refusal =
  /** 읽다가 잃은 것이 있다 */
  | { why: 'lost'; lost: WriteWarning[] }
  /** 같은 판으로 쓸 수 없는 형식이다 */
  | { why: 'version' }
  /** 쓰면 빠지는 것이 있다(결과의 warnings) */
  | { why: 'loss' }
  /** 다시 읽어 견주니 다르다: 고친 것 말고 바뀐 곳들과, 고친 글이 제대로 들지 않은 자리들 */
  | { why: 'differs'; extra: { space: string; row: RowFacts }[]; other: number; missed: DrawingChange[] };
