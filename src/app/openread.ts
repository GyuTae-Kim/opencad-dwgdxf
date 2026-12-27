/**
 * 문과 창의 높이를 창호표에서(817차): 도면의 창호표와 평면의 부호를 읽어 두고, 벽 물량(wallqty.ts)과 방 면적표의 마감 물량(roomcmd.ts)이 함께 쓴다. 읽기와 맞추기는 edit/finish/openings.ts
 *  - 이 도면에 창호표가 있으면 그것을, 없으면 열린 다른 도면에서 고른 것을 쓴다. 고른 것은 부호와 크기를 적어 두므로 그 도면을 닫아도 같은 값이다
 */
import { readCross } from '../edit/check/crossread';
import { unitSettings } from '../core/units';
import { type OpeningSize, type Openings, openingsOf } from '../edit/finish/openings';
import type { DocState } from './docstate';

/** 다른 도면에서 읽어 적어 둔 것: 부호 · 폭 · 높이(mm) */
export type Given = [string, number | null, number][];
const kept = new WeakMap<DocState, { gen: number; got: Openings }>();
export function openingsIn(st: DocState): Openings {
  let k = kept.get(st);
  if (k?.gen !== st.gen) kept.set(st, (k = { gen: st.gen, got: openingsOf(readCross(st.doc, []), [1, 2].includes(unitSettings(st.doc).insunits)) }));
  return k.got;
}
/** 그 도면에서 쓸 것. own = 이 도면의 창호표에서 읽었다 */
export function openingsFor(st: DocState, given: Given): { got: Openings; own: boolean } {
  const here = openingsIn(st);
  return here.sizes.size || !given.length ? { got: here, own: here.sizes.size > 0 } : { got: { ...here, sizes: new Map(given.map(([m, w, h]): [string, OpeningSize] => [m, { w, h }])) }, own: false };
}
export const givenFrom = (st: DocState): Given => [...openingsIn(st).sizes].flatMap(([m, s]): Given => (s ? [[m, s.w, s.h]] : []));
