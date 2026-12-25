/**
 * 점검한 도면을 종이에 놓을 그림으로(793차 — 여러 도면 점검의 PDF). 워커에서 돈다. 도면을 바탕에 두고 찾은 자리에 구름과 번호를 놓는다. 구름과 번호를 놓는 셈은
 * 여러 도면 비교의 것(edit/compare/diffsheet.ts)이다. 배치는 종이에 그린 것만 그린다: 뷰포트 너머의 모형은 모형의 쪽에 있다
 */
import type { CadDocument } from '../../core/model';
import { MODEL_SPACE } from '../../core/model';
import { type DiffSheet, type Draw, drawn, markSheet, wordBoxes } from '../compare/diffsheet';
import { type Figure, figureOf } from '../compare/figures';
import { type Box, changeSets, compareMargin, diagonal, unionBox } from '../compare/sets';

/** 한 공간에 놓을 번호들 */
export interface SheetMarks {
  space: string;
  /** 배치 이름. 모형은 빈 글 */
  place: string;
  items: { no: number; boxes: Box[] }[];
}
export type CheckSheet = Pick<DiffSheet, 'name' | 'aside' | 'rect' | 'layers'>;

/** 구름의 여백과 꼴: 도면 비교의 처음 값(COMPARERCMARGIN 5 · 네모) */
const CLOUD = { rcMargin: 5, rcShape: 0 };

export function checkSheets(doc: CadDocument, marks: readonly SheetMarks[], spec: { area: { w: number; h: number }; tag: number }, draw: Draw): CheckSheet[] {
  return marks.map(({ space, place, items }) => {
    const now = drawn(doc, space, draw);
    const list = items.flatMap(({ no, boxes }) => boxes.map((box) => ({ no, box })));
    const boxes = list.map((x) => x.box);
    const extent = unionBox([now.bounds, ...boxes]);
    if (!extent) return { name: place, aside: 0, rect: null, layers: [] };
    const sets = changeSets(boxes, extent, compareMargin(diagonal(extent), CLOUD.rcMargin));
    // 한 구름 안의 같은 번호는 한 번만 적는다
    const spots = new Map<string, { no: number; figs: Figure[] }>();
    sets.forEach((x, k) =>
      x.items.forEach((i) => {
        const { no, box } = list[i]!;
        const had = spots.get(`${no} ${k}`);
        if (had) had.figs.push(figureOf(undefined, box));
        else spots.set(`${no} ${k}`, { no, figs: [figureOf(undefined, box)] });
      }),
    );
    const { rect, aside, doc: over } = markSheet({ sets, boxes, extent, spots: [...spots.values()], words: wordBoxes(now, doc, space, new Set()) }, { ...CLOUD, ...spec });
    return { name: place, aside, rect, layers: [{ role: 'base', scene: now.scene }, { role: 'mark', scene: draw(over, MODEL_SPACE) }] };
  });
}
