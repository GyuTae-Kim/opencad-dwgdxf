/**
 * 숨긴 자르기 테두리($XCLIPFRAME 0)가 놓인 자리의 상자. 화면에는 없어도 커서를 올리면 강조되고 골라지므로(766차), 고르기의 후보를 찾는 데 쓴다.
 * 장면의 상자는 그려진 것만 두른다. 772차에 맨 위의 참조에 걸린 것을, 775차에 블록 안의 참조에 걸린 것을 넣었다. 상자는 넉넉한 쪽이다: 바깥 자르기에
 * 잘린 자리와 도면층은 보지 않고, 골라지는지는 형상까지의 거리가 정한다
 */
import type { CadDocument, InsertEntity } from '../core/model';
import type { Box } from '../edit/geom/math';
import { xclipBoundary3, xclipParts } from '../edit/xclip';
import { ENDLESS } from './minsert';
import { type Sort, grow, insertBox } from './snap-block';

const FRAMES: Sort = {
  box: () => undefined,
  own(b, doc, e) {
    const edge = e.xdict && xclipParts(doc, e).filter?.displayBoundary ? xclipBoundary3(doc, e) : null;
    if (edge && edge.length > 2) for (const p of edge) grow(b, p.x, p.y, p.z);
  },
  known: new WeakMap(),
};

/** 블록 참조 e와 그 안의 참조들에 걸린 자르기 테두리를 모두 두르는 상자(도면 좌표). 없으면 null */
export function clipFrameBox(doc: CadDocument, e: InsertEntity): Box | null {
  const b = insertBox(doc, e, FRAMES);
  // 자기 자신을 담은 블록은 셈할 수 없다: 어디서나 본다
  return b === undefined ? null : b ? { minX: b[0], minY: b[1], maxX: b[3], maxY: b[4] } : ENDLESS;
}
