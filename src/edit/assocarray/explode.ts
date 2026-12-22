/**
 * 연관 배열 분해(753차). EXPLODE 도움말: 연관 배열은 원본 객체의 사본으로 풀린다. 배열 블록 안에는 원본을 담은 익명 블록의 참조(항목)만 있어
 * 한 단계만 풀면 항목마다 익명 블록 참조가 남는다(752차까지 — 한 번 더 분해해야 원본이 나왔다) → 그 항목 참조를 한 단계 더 푼다.
 */
import type { CadDocument, Entity, InsertEntity } from '../../core/model';
import { blockDisplayName } from '../extract';
import { explodeEntity } from '../geom/explode';
import type { EditResult } from '../geom/types';
import { looksLikeArray } from './read';

/**
 * 배열 참조 e를 한 단계 분해한 결과 r에서 항목 참조를 원본 사본으로 바꾼다(배열이 아니면 [r]).
 * explode = 항목 하나를 푸는 법(BURST는 속성 값을 글로 남긴다 — 754차).
 * 항목마다 결과 하나 — 한 원본의 사본끼리 잇는 것(여러 단 문자의 묶음, 연관 해치의 경계)이 다른 항목의 사본과 섞이지 않게
 */
export function explodeArrayItems(doc: CadDocument, e: Entity, r: EditResult, explode: (item: InsertEntity) => EditResult = (it) => explodeEntity(it, doc, false, 'definitions')): EditResult[] {
  if (!r.add?.length || !looksLikeArray(doc, e)) return [r];
  const { add: items, ...head } = r;
  const kept: Entity[] = [];
  const out: EditResult[] = [];
  for (const it of items) {
    // 이름 있는 블록(항목을 블록으로 바꾼 배열)·동적 블록의 표현은 참조 그대로가 원본이다
    const x = it.type === 'INSERT' && blockDisplayName(doc, it).startsWith('*') ? explode({ ...it, handle: '' }) : null;
    if (x?.add?.length) out.push(x);
    else {
      // 풀 수 없는 내용(원본 ACIS 본문 등)은 항목 참조로 남겨 잃지 않는다
      kept.push(it);
      if (x?.message) head.message ??= x.message;
    }
  }
  return [{ ...head, add: kept }, ...out];
}
