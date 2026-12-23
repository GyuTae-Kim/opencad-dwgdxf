/**
 * 도면마다 블록 정의의 내용이 바뀐 횟수(773차). 블록에서 한 번 셈해 두고 커서를 움직일 때마다 쓰는 것(app/snap-block.ts의 상자 나무)이 옛것인지 가린다.
 * 문서를 고치는 길은 모두 edit/session.ts applyOps를 지나므로(편집 · 취소 · 다시 · 블록 편집기 · 참조 편집) 거기서만 센다
 */
import type { CadDocument } from './model';

const stamps = new WeakMap<CadDocument, number>();

export const blockStamp = (doc: CadDocument): number => stamps.get(doc) ?? 0;
export const stampBlocks = (doc: CadDocument): void => void stamps.set(doc, blockStamp(doc) + 1);
