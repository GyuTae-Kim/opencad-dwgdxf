/** 편집 결과 형식 */
import type { BlockDef, CadDocument, Entity, Vec2 } from '../../core/model';
import { pushAll } from '../../core/arrays';

export interface EditResult {
  /** 새 객체(핸들 '' — 호출한 쪽이 붙인다) */
  add?: Entity[];
  /** 핸들을 유지한 채 바뀐 객체 */
  replace?: Entity[];
  /** 지울 핸들 */
  remove?: string[];
  /** 새로 만들었거나 바꾼 블록 정의(예: 익명 치수 블록) */
  blocks?: BlockDef[];
  /** 새 객체가 쓰는데 도면에 없는 정의점 도면층 이름 — 호출한 쪽이 치수 명령처럼 만든다(609차 — 블록 없는 치수 분해) */
  defpointsLayer?: string;
  /** 결과가 없거나 근사했을 때의 AutoCAD식 안내 */
  message?: string;
}

export type GripKind = 'end' | 'mid' | 'cen' | 'qua' | 'ins' | 'vertex' | 'ctrl' | 'fit' | 'text';

export interface GripPoint {
  id: string;
  point: Vec2;
  kind: GripKind;
}

export interface TransformOptions {
  /** MIRRTEXT = 1: 문자도 거울상으로(기본 거짓 = 읽을 수 있게) */
  mirrorText?: boolean;
  /** MIRRHATCH = 1: 해치 무늬도 대칭(기본 거짓 = 무늬 방향 유지) */
  mirrorHatch?: boolean;
  /** Z 이동 */
  dz?: number;
  /** 내부용: MTEXT까지 정확한 거울상(분해) */
  exact?: boolean;
  /**
   * 내부용(commitResults로 가는 변환): 치수 블록 내용 옮기기를 미룬다. commitResults가 치수 생성기로 블록을 다시 만들므로
   * 다시 만들지 못한 치수의 블록만 fillDeferredBlock으로 채운다
   */
  deferDimBlocks?: boolean;
  /**
   * 내부용(글자를 읽을 수 있게 두는 대칭): 여러 단 MTEXT 묶음을 통째로 옮길 때 단 핸들 → 묶음 전체 상자(그 단 삽입점 기준 글자 좌표).
   * 있으면 제 상자 대신 이 상자를 거울상 자리에 둬 단 차례가 뒤집히지 않는다(R2018 꼴 객체 하나와 같은 결과)
   */
  columnBoxes?: ReadonlyMap<string, { minX: number; minY: number; maxX: number; maxY: number }>;
}

export const MSG = {
  noIntersect: '객체가 모서리와 교차하지 않습니다.',
  blockEdgesCut: '블록이 너무 커서 펼침 몫을 넘은 블록 참조는 모서리·경계로 쓰지 않았습니다.',
  noEdge: '그 방향에는 모서리가 없습니다.',
  cannotTrim: '이 객체는 자를 수 없습니다.',
  trimMline: '다중선은 이 웹 버전에서 자르거나 연장할 수 없습니다. MLEDIT의 자르기·T자·구석 접합을 쓰거나, 분해한 뒤 자르십시오.',
  trimDimension: '치수는 이 웹 버전에서 자르거나 연장할 수 없습니다. 치수의 정의점 그립을 옮겨 고치십시오.',
  cannotTrimHatch: '해치를 자를 수 없습니다. 해치 칠 안의 점에서 고르고, 해치가 평면도(Z 방향)에 있어야 합니다.',
  cannotExtend: '이 객체는 연장할 수 없습니다.',
  cannotOffset: '해당 객체를 간격띄우기할 수 없습니다.',
  offsetDistance: '해당 거리로 간격띄우기할 수 없습니다.',
  cannotFillet: '이 객체는 모깎기할 수 없습니다.',
  cannotChamfer: '이 객체는 모따기할 수 없습니다.',
  radiusTooLarge: '반지름이 너무 큽니다.',
  distanceTooLarge: '거리가 너무 큽니다.',
  parallel: '선이 평행합니다.',
  cannotBreak: '이 객체는 끊을 수 없습니다.',
  fullCircle: '호는 360도가 될 수 없습니다.',
  cannotJoin: '결합할 수 있는 객체가 없습니다.',
  cannotLengthen: '이 객체는 길이를 조정할 수 없습니다.',
  tooShort: '길이가 너무 짧습니다.',
  arcTooLong: '호의 길이가 원 둘레보다 길 수 없습니다.',
  ellipseTooLong: '타원형 호의 길이가 타원 둘레보다 길 수 없습니다.',
  cannotExplode: '이 객체는 분해할 수 없습니다.',
  cannotTransform: '이 객체는 변환할 수 없습니다.',
  acis: 'ACIS 객체(영역·3D 솔리드·곡면)는 변환할 수 없습니다.',
  solidExplode: '3D 솔리드·바디는 분해할 수 없습니다. AutoCAD는 면을 영역·바디로 나누지만, 그러려면 ACIS 형상을 새로 만들어야 해서 이 웹 버전에서는 할 수 없습니다(원본은 그대로 둡니다).',
  regionExplode: '이 영역은 모서리 곡선을 정확히 알 수 없어 분해하지 않았습니다(원본은 그대로 둡니다). 평면(XY)의 선·원·호·타원·스플라인 모서리만 분해합니다.',
  shear: '블록 참조는 기울이기 변환을 할 수 없어 가장 가까운 축척·회전으로 바꿨습니다.',
  noCurve: '곡선 객체가 아닙니다.',
  cannotReverse: '이 객체는 방향을 바꿀 수 없습니다.',
  differentPlines: '같은 폴리선의 인접한 세그먼트가 아닙니다.',
  notEndSegment: '폴리선의 끝 세그먼트만 모깎기·모따기할 수 있습니다.',
} as const;

/** 결과 합치기 */
export function mergeResults(list: readonly EditResult[]): EditResult {
  const out: EditResult = {};
  for (const r of list) {
    if (r.add?.length) pushAll((out.add ??= []), r.add);
    if (r.replace?.length) pushAll((out.replace ??= []), r.replace);
    if (r.remove?.length) pushAll((out.remove ??= []), r.remove);
    if (r.blocks?.length) pushAll((out.blocks ??= []), r.blocks);
    if (r.message && !out.message) out.message = r.message;
  }
  return out;
}

/** 익명 블록 이름(*D, *T …)을 문서마다 겹치지 않게 고른다 */
const blockCounters = new WeakMap<CadDocument, Map<string, number>>();

export function allocBlockName(doc: CadDocument, prefix: string): string {
  let m = blockCounters.get(doc);
  if (!m) {
    m = new Map();
    blockCounters.set(doc, m);
  }
  let n = m.get(prefix);
  if (n === undefined) {
    n = 0;
    const re = new RegExp('^' + prefix.replace(/[*]/g, '\\*') + '(\\d+)$', 'i');
    for (const k of doc.blocks.keys()) {
      const mm = re.exec(k);
      if (mm) n = Math.max(n, Number(mm[1]));
    }
  }
  let name: string;
  do {
    n++;
    name = `${prefix}${n}`;
  } while (doc.blocks.has(name.toUpperCase()));
  m.set(prefix, n);
  return name;
}
