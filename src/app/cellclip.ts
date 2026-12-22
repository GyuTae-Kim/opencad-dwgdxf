/** 복사해 둔 표 셀 내용(750차). 객체를 복사하면 비운다 — 셀을 고른 채 붙여넣을 때 마지막에 복사한 것이 들어가게 */
import type { CellBlock } from '../edit/table/model';

let clip: CellBlock | null = null;

export const cellClip = (): CellBlock | null => clip;

export function setCellClip(b: CellBlock | null): void {
  clip = b;
}
