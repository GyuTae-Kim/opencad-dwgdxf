/**
 * 개정 표시(REVISIONSET — 806차)의 할 일과 결과: 앞 판과 달라진 자리에 구름과 번호를 달고, 개정 표에 줄을 넣고, 표제란의 개정 칸을 고친다. 화면과 워커가 함께 쓰는 꼴만 둔다.
 * AutoCAD에는 구름을 하나씩 그리는 REVCLOUD와, 화면에만 구름을 보이는 도면 비교가 있을 뿐이라 규칙은 모두 정한 것이다
 */
import type { BatchReport } from '../../worker/protocol';
import type { Refusal } from '../batch/job';
import type { NeedRef } from '../batch/pack';
import type { RowFacts } from '../compare/rows';
import type { UnitSettings } from '../../core/units';
import type { RevisePicture } from './picture';

/** 두르지 않는 갈래. dim 값이 그대로인 치수 · layer 도면층만 · prop 색과 선종류 같은 특성만 · order 그리는 차례만 · hatch 해치만 · title 표제란과 개정 표 · mark 앞서 단 구름과 세모 */
export const SKIPS = ['dim', 'layer', 'prop', 'order', 'hatch', 'title', 'mark'] as const;
export type Skip = (typeof SKIPS)[number];
/** 앞 개정의 구름: 그대로 · 끔 · 지움 · 옅게 */
export const PASTS = ['keep', 'hide', 'erase', 'fade'] as const;
export type Past = (typeof PASTS)[number];
export const WHERES = ['auto', 'paper', 'model'] as const;

/** 도면에 적는 이름들. 앱이 화면 언어로 옮겨 준다 */
export const NAMED = ['개정-구름', '개정-번호', '개정-이전', '개정 번호'] as const;

export interface ReviseJob {
  /** 개정 번호. 빈 글이면 도면마다 앞 줄의 다음 번호 */
  no: string;
  /** 날짜(2026-12-26). 앞 줄의 꼴에 맞춰 적는다 */
  date: string;
  text: string;
  by: string;
  clouds: boolean;
  tags: boolean;
  /** 묶는 거리 · 여유 · 호의 크기 · 번호 글자의 높이. 모두 종이의 mm */
  gather: number;
  margin: number;
  arc: number;
  size: number;
  /** auto 배치의 뷰포트에 보이면 배치에, 아니면 모형에 */
  where: (typeof WHERES)[number];
  /** 모형에 그릴 때의 축척의 분모. 0이면 테두리나 글자의 크기에서 */
  denom: number;
  /** 두를 갈래: SKIPS 가운데 고른 것 */
  also: Skip[];
  /** 번호를 다는 블록의 이름. 빈 글이면 도면에 쓰던 것이나 세모 */
  block: string;
  past: Past;
  /** 앞 개정의 세모에도 같은 일을 한다 */
  pastTags: boolean;
  /** 개정 표에 줄 넣기, 꽉 찬 표에서 가장 오래된 줄 밀어내기, 표제란의 개정 칸 */
  row: boolean;
  roll: boolean;
  title: boolean;
  /** 뺄 구름과 합칠 구름들(CloudFacts.id) */
  drop: string[];
  merge: string[][];
  /** 잠긴 도면층의 것도 고친다 */
  locked: boolean;
}
export const FIRST_JOB: ReviseJob = { no: '', date: '', text: '', by: '', clouds: true, tags: true, gather: 10, margin: 3, arc: 6, size: 3, where: 'auto', denom: 0, also: [], block: '', past: 'keep', pastTags: false, row: true, roll: false, title: true, drop: [], merge: [], locked: false };

/** 구름 하나 */
export interface CloudFacts {
  id: string;
  /** 놓인 배치의 이름. 모형은 빈 글 */
  place: string;
  /** 두른 것들. 앞의 몇 줄 */
  rows: RowFacts[];
  n: number;
  /** 두를 네모의 네 귀(그 공간의 좌표) */
  at: [number, number][];
  dropped?: true;
}
/** 개정 표 하나에 한 일. why = 넣지 않은 까닭: 바뀐 것이 없는 도면 · 꽉 참 · 잠긴 도면층 · 필드 */
export interface RowFacts1 {
  place: string;
  form: 'attrib' | 'rows' | 'table' | 'drawn';
  no: string;
  date: string;
  /** 같은 번호의 줄을 고쳤다 · 가장 오래된 줄을 밀어냈다 · 칸을 새로 그렸다 */
  how?: 'same' | 'roll' | 'grow';
  why?: 'still' | 'full' | 'locked' | 'field';
  /** 칸이 없어 적지 못한 것 */
  lost: ('no' | 'date' | 'text' | 'by')[];
  /** 글이 칸보다 길다 */
  long?: true;
  /** 내용 없이 적었다 */
  bare?: true;
}
export interface ReviseReport {
  source: BatchReport['source'];
  wrote: BatchReport['wrote'];
  warnings: BatchReport['warnings'];
  /** 두 파일이 같다 */
  same: boolean;
  clouds: CloudFacts[];
  /** 두르지 않은 것의 수 */
  skipped: Partial<Record<Skip, number>>;
  /** 어느 배치에도 보이지 않아 모형에 두른 것. bare = 배치에만 두기로 해 두르지 않았다 */
  unseen: number;
  bare?: true;
  /** 통째로 옮겨졌다 */
  whole: boolean;
  tables: RowFacts1[];
  /** 외부 참조에 든 개정 표라 고칠 수 없다 */
  behind: boolean;
  /** 고친 표제란의 개정 칸 */
  titles: { place: string; before: string; after: string }[];
  past: { clouds: number; tags: number; held: number };
  units: UnitSettings | null;
  /** 두 도면이 부르는 외부 참조들. 풀지 않고 견주었으면 */
  links?: Record<'before' | 'after', NeedRef[]>;
  /** 구름이 놓인 데마다의 그림. 물었을 때만(808차) */
  pictures?: RevisePicture[];
  refused?: Refusal;
}
