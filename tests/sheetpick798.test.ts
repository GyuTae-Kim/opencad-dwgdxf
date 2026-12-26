/** 798차: 모형에 든 도면의 테두리를 직접 집기 — 집은 네모가 도면 한 장이 되고, 겹치는 짐작은 빠지고, 같은 틀을 찾는다. 도면마다의 용지와 축척이 나눈 파일의 페이지 설정에 적힌다 */
import { expect, it } from 'vitest';
import { finalizeDocument } from '../src/core/finalize';
import { MODEL_SPACE, type Vec2, tableKey } from '../src/core/model';
import { cutSheet } from '../src/edit/batch/sheetcut';
import { type HandFrame, findSheets, likeFrames } from '../src/edit/batch/modelsheets';
import { cutOff, fitted, paperText } from '../src/edit/batch/sheetpaper';
import { writeDwg } from '../src/io/dwg/index';
import { readCadFile } from '../src/io/index';
import { SheetDoc } from './titlesheet';

/** 모서리에 표시만 있는 A1 1/100 석 장. 셋째는 90도 돌려 놓였다. 첫 장에만 큰 상세의 네모가 있다 */
function drawing() {
  const d = new SheetDoc();
  const frames: HandFrame[] = [[0, 0, 0], [1e5, 0, 0], [3e5, 0, 90]].map(([x, y, deg], i) => {
    const turn = (deg! * Math.PI) / 180;
    d.at = { x: x!, y: y!, s: 100, turn };
    for (const [cx, cy, a, b] of [[0, 0, 1, 1], [841, 0, -1, 1], [841, 594, -1, -1], [0, 594, 1, -1]] as const) {
      d.line(cx, cy, cx + a * 30, cy);
      d.line(cx, cy, cx, cy + b * 30);
    }
    if (!i) d.rect([50, 80, 450, 363]);
    d.text(`도면 ${i + 1}`, 300, 400, { h: 2.5 });
    const at = (px: number, py: number): Vec2 => ({ x: x! + (px * Math.cos(turn) - py * Math.sin(turn)) * 100, y: y! + (px * Math.sin(turn) + py * Math.cos(turn)) * 100 });
    return { corners: [at(0, 0), at(841, 0), at(841, 594), at(0, 594)], turned: false };
  });
  finalizeDocument(d.doc);
  return { doc: d.doc, frames };
}

it('집은 네모는 용지 · 축척 · 글의 방향까지 갖춘 도면이고, 그 안의 짐작을 갈음한다. 같은 틀은 돌려 놓인 것까지 찾는다', () => {
  const { doc, frames } = drawing();
  const like = likeFrames(doc, [], frames[0]!, []);
  const round = (c: readonly Vec2[]): string[] => c.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).sort();
  expect(like.map((f) => round(f.corners))).toEqual([round(frames[1]!.corners), round(frames[2]!.corners)]);
  const { sheets } = findSheets(doc, [], undefined, [frames[0]!, ...like]);
  expect(sheets.filter((s) => s.hand !== undefined).map((s) => [s.hand, paperText(s), Math.round((s.turn * 180) / Math.PI), s.why.join()])).toEqual([[0, 'A1 · 1/100', 0, 'hand,paper'], [1, 'A1 · 1/100', 0, 'hand,paper'], [2, 'A1 · 1/100', 90, 'hand,paper']]);
  expect(sheets).toHaveLength(3);
});

it('축척만, 용지만, 둘 다 고르면: 용지가 따라가거나 축척이 따라가고, 둘 다면 잘리는지 말한다', () => {
  const { doc, frames } = drawing();
  const s = findSheets(doc, [], undefined, [frames[0]!]).sheets.find((x) => x.hand === 0)!;
  const at = (paper: string, denom: number): string => ((t) => `${paperText(s, t)} ${cutOff(t)} ${+t.per.toFixed(2)}`)(fitted(s, { paper, denom }));
  // A1을 A3로 본 도면도 축척만 키우면 잘리지 않는다
  const small = fitted({ ...s, paper: { key: 'A3', w: 420, h: 297 }, per: 200, denom: 200 }, { paper: '', denom: 50 });
  expect([small.paper, cutOff(small)]).toEqual([{ key: '', w: 1682, h: 1188 }, false]);
  expect([at('', 0), at('A3', 0), at('', 200), at('', 50), at('A3', 150), at('A1', 200)]).toEqual(['A1 · 1/100 false 100', 'A1 1/100 → A3 1/200 false 200.24', 'A1 1/100 → A3 1/200 false 200', 'A1 1/100 → 1682 × 1188 mm 1/50 false 50', 'A1 1/100 → A3 1/150 true 150', 'A1 1/100 → A1 1/200 false 200']);
});

it('나눈 파일을 열면 모형의 페이지 설정이 그 테두리를 고른 용지와 축척으로 뽑는다. 돌려 놓은 도면에는 적지 않는다', () => {
  const { doc, frames } = drawing();
  const { sheets } = findSheets(doc, [], undefined, frames);
  const plot = (hand: number) => {
    const s = sheets.find((x) => x.hand === hand)!;
    const cut = cutSheet(doc, fitted(s, { paper: 'A2', denom: 150 }), new Set(doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle)));
    const made = readCadFile(writeDwg(cut.doc, { version: 'AC1027' }).data, 'a.dwg');
    return { setup: cut.setup, p: made.layouts.find((l) => tableKey(l.blockName) === MODEL_SPACE)!.plot };
  };
  const { setup, p } = plot(1);
  expect([setup, p.plotType, p.windowMin, p.windowMax, p.paperName, p.scaleDenominator / p.scaleNumerator, p.flags & 20]).toEqual([true, 4, { x: 1e5, y: 0 }, { x: 184100, y: 59400 }, 'ISO_full_bleed_A2_(594.00_x_420.00_MM)', 150, 4]);
  expect([plot(2).setup, plot(2).p.plotType === 4]).toEqual([false, false]);
});
