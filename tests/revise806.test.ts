/** 806차: 개정 표시(REVISIONSET)의 셈 — 달라진 자리에 구름과 번호, 개정 표의 새 줄, 앞 개정의 구름, 배치의 축척. 도면은 손으로 짓고 답은 손셈이다 */
import { expect, it } from 'vitest';
import { type CadDocument, type Entity, type InsertEntity, type LwPolylineEntity, MODEL_SPACE, entityDefaults, tableKey } from '../src/core/model';
import { finalizeDocument } from '../src/core/finalize';
import { checkEdited } from '../src/edit/batch/check';
import { compareSpaces } from '../src/edit/compare/diff';
import { newViewport } from '../src/edit/filecmds/layoutgeom';
import { FIRST_JOB, type ReviseJob } from '../src/edit/revise/job';
import { readReviseMark } from '../src/edit/revise/mark';
import { dateLike, likeNo, nextNo, sameNo } from '../src/edit/revise/number';
import { picturesOf } from '../src/edit/revise/picture';
import { type Revised, revise } from '../src/edit/revise/revise';
import { findRevTables } from '../src/edit/revise/revtable';
import { type EditOp, EditSession } from '../src/edit/session';
import { createTable, getText, setTexts } from '../src/edit/table/model';
import { addTableOps } from '../src/edit/table/ops';
import { readTable } from '../src/edit/table/read';
import { defaultTableStyle } from '../src/edit/table/style';
import { buildSpace } from '../src/render/build';
import { TextEngine } from '../src/text/layout';
import { SheetDoc } from './titlesheet';

const text = new TextEngine(null);
const pt = (x: number, y: number) => ({ x, y, z: 0 });
const model = (d: CadDocument): Entity[] => d.blocks.get(MODEL_SPACE)!.entities;
const change = (d: CadDocument, h: string, to: object, block = MODEL_SPACE): void => ((s, e) => s.commit({ label: 'E', ops: [{ kind: 'modify', block, before: e, after: { ...e, ...to } as Entity }] }))(new EditSession(d, () => {}), d.entityIndex.get(h)!);
const drop = (d: CadDocument, h: string): void => ((s, l, e) => s.commit({ label: 'R', ops: [{ kind: 'remove', block: MODEL_SPACE, entity: e, index: l.indexOf(e) }] }))(new EditSession(d, () => {}), model(d), d.entityIndex.get(h)!);
/** 고친 도면에 개정을 표시한다. ops = 한 고침들 */
async function mark(before: CadDocument, after: CadDocument, job: Partial<ReviseJob> = {}): Promise<Revised & { doc: CadDocument; ops: EditOp[] }> {
  const ops: EditOp[] = [];
  const session = new EditSession(after, (tx) => void ops.push(...tx.ops));
  const r = await revise(before, after, { ...FIRST_JOB, date: '2026-12-26', text: '벽 이동', by: '김', ...job }, { text, tolerance: 6, sides: null, sheets: [], word: (s) => s }, session);
  return { ...r, doc: after, ops };
}
const boxes = (d: CadDocument, space = MODEL_SPACE): number[][] =>
  d.blocks.get(tableKey(space))!.entities.flatMap((e) => {
    if (readReviseMark(e)?.kind !== 'cloud') return [];
    const v = (e as LwPolylineEntity).verts;
    const [xs, ys] = [0, 1].map((k) => Array.from({ length: v.length / 3 }, (_, i) => v[3 * i + k]!)) as [number[], number[]];
    return [[Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((n) => +n.toFixed(3))];
  });
const tags = (d: CadDocument, space = MODEL_SPACE): string[] => d.blocks.get(tableKey(space))!.entities.flatMap((e) => (readReviseMark(e)?.kind === 'tag' ? [(e as InsertEntity).attribs[0]!.text] : []));

it('다음 번호와 날짜는 앞 줄의 꼴을 따른다', () => {
  expect(['1', '09', 'A', 'H', 'Z', 'REV.B', 'P01', '\u2461', '1차', '최초'].map(nextNo)).toEqual(['2', '10', 'B', 'J', 'AA', 'REV.C', 'P02', '\u2462', '2차', null]);
  expect([sameNo('REV.2', '02'), sameNo('A', '1'), likeNo('2', '01'), likeNo('B', '1')]).toEqual([true, false, '02', 'B']);
  const day = (...was: string[]): string => dateLike('2026-03-05', was);
  expect([day('2025.01.07'), day('25/1/7', '25/11/12'), day('2025년 1월 7일'), day('31/01/25'), day('01/31/2025'), day('07.01.2025'), day('7-JAN-25'), day('January 7, 2025'), day('250107'), day('-')]).toEqual(['2026.03.05', '26/3/5', '2026년 3월 5일', '05/03/26', '03/05/2026', '05.03.2026', '5-MAR-26', 'March 5, 2026', '260305', '2026-03-05']);
});

/** 글 250이 종이의 2.5 mm인 평면: 1 mm = 100 */
function plan(): { d: SheetDoc; h: Record<string, string> } {
  const d = new SheetDoc();
  const h = { wall: d.line(0, 0, 4000, 0), gone: d.line(20000, 0, 22000, 0), room: d.rect([0, 20000, 5000, 24000]), text: d.text('방', 40000, 0, { h: 250 }), same: d.line(40000, 20000, 42000, 20000) };
  finalizeDocument(d.doc);
  return { d, h };
}

it('지워진 것과 늘어난 몫과 바뀐 토막을 두르고, 값이 같은 것 · 도면층만 바뀐 것은 말한다. 다시 돌리면 새로 넣고, 다음 개정은 앞 구름만 지운다', async () => {
  const { d, h } = plan();
  const [a, b] = [structuredClone(d.doc), d.doc];
  b.layers.set('딴', { ...b.layers.get('0')!, name: '딴', handle: 'F1' });
  change(b, h.wall!, { end: pt(6000, 0) });
  drop(b, h.gone!);
  // 네모의 오른쪽 위 귀만 옮겼다: 오른쪽 변과 윗변의 옛것과 새것. 왼쪽 아래는 두르지 않는다
  change(b, h.room!, { verts: Float64Array.from([0, 20000, 0, 5000, 20000, 0, 5000, 24500, 0, 0, 24000, 0]) });
  change(b, h.same!, { layer: '딴' });
  const [first, sent] = [structuredClone(b), structuredClone(b)];
  const r = await mark(a, b);
  expect([r.skipped, r.unseen, r.clouds.map((c) => [c.n, c.rows[0]!.kinds[0]]), r.behind, r.tables]).toEqual([{ layer: 1 }, 0, [[1, 'shape'], [1, 'shape'], [1, 'del']], false, []]);
  // 여유 3 mm(300). 한쪽이 얇으면 호 하나 반(900)은 되게
  expect(boxes(b)).toEqual([[-300, 23700, 5300, 24800], [3550, -450, 6450, 450], [19550, -450, 22450, 450]]);
  expect(tags(b)).toEqual(['1', '1', '1']);
  // 쓴 파일을 다시 읽어 확인하는 셈: 한 것 그대로면 같고, 하나라도 더 달라지면 말한다
  const checked = await checkEdited(first, structuredClone(b), [], { ops: r.ops });
  change(b, h.text!, { text: '서재' });
  const wrong = await checkEdited(sent, structuredClone(b), [], { ops: r.ops });
  change(b, h.text!, { text: '방' });
  expect([checked, wrong.extra.map((x) => x.row.kinds)]).toEqual([{ extra: [], other: 0, missed: [] }, [['text']]]);
  // 하나를 빼고 둘을 합친다
  const ids = r.clouds.map((c) => c.id);
  const again = await mark(a, structuredClone(b), { no: '1', drop: [ids[0]!], merge: [] });
  const both = await mark(a, structuredClone(b), { no: '1', merge: [[ids[1]!, ids[2]!]] });
  expect([boxes(again.doc), tags(again.doc), boxes(both.doc)]).toEqual([[[3550, -450, 6450, 450], [19550, -450, 22450, 450]], ['1', '1'], [[-300, 23700, 5300, 24800], [3550, -450, 22450, 450]]]);
  // 다음 개정: 앞 구름은 지우고, 앞 번호는 기록으로 남긴다. 넣은 구름은 바뀐 것이 아니다
  const next = structuredClone(b);
  change(next, h.text!, { text: '서재' });
  const n = await mark(structuredClone(b), next, { no: '2', past: 'erase' });
  expect([n.past, n.clouds.length, boxes(next).length, tags(next)]).toEqual([{ clouds: 3, tags: 0, held: 0 }, 1, 1, ['1', '1', '1', '2']]);
  const quiet = structuredClone(b);
  change(quiet, h.text!, { text: '서재' });
  const q = await mark(structuredClone(b), quiet, { no: '2', past: 'hide', pastTags: true });
  expect([q.past, quiet.layers.get('개정-이전')!.off, model(quiet).filter((e) => e.layer === '개정-이전').length]).toEqual([{ clouds: 3, tags: 3, held: 0 }, true, 6]);
});

it('블록의 정의를 고치면 놓인 곳마다 그 안의 자리를 두르고, 옮긴 것은 옛 자리와 새 자리를, 속성은 바뀐 칸만 두른다', async () => {
  const d = new SheetDoc();
  const def = (name: string, list: object[]): void => void d.doc.blocks.set(tableKey(name), { name, handle: d.session.newHandle(), recordHandle: d.session.newHandle(), basePoint: pt(0, 0), flags: 0, endHandle: d.session.newHandle(), entities: list.map((e) => ({ ...entityDefaults(), handle: d.session.newHandle(), ...e })) as Entity[] });
  def('책상', [{ type: 'LINE', start: pt(0, 0), end: pt(1000, 0) }, { type: 'LINE', start: pt(0, 5000), end: pt(1000, 5000) }]);
  const put = (x: number, y: number, more = {}): string => d.add({ type: 'INSERT', block: '책상', insert: pt(x, y), scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], ...more });
  put(0, 0);
  put(30000, 0, { rotation: Math.PI / 2 });
  const wall = d.line(0, 40000, 2000, 40000);
  d.text('글', 60000, 60000, { h: 250 });
  finalizeDocument(d.doc);
  const [a, b] = [structuredClone(d.doc), d.doc];
  const inner = b.blocks.get('책상')!.entities[1]!;
  change(b, inner.handle, { end: pt(3000, 5000) }, '책상');
  change(b, wall, { start: pt(0, 46000), end: pt(2000, 46000) });
  const r = await mark(a, b, { tags: false });
  // 늘어난 몫 (1000, 5000) ~ (3000, 5000): 처음 놓인 것과, 90도 돌려 놓은 것
  expect(boxes(b)).toEqual([[-450, 45550, 2450, 46450], [-450, 39550, 2450, 40450], [550, 4550, 3450, 5450], [24550, 550, 25450, 3450]]);
  expect([r.clouds.length, tags(b)]).toEqual([4, []]);
});

it('그리는 차례만 뒤집혀 가리는 것이 달라진 것을 말하고, 겹치지 않은 것은 말하지 않는다. 구름은 고를 때만 두른다(808차)', async () => {
  const d = new SheetDoc();
  const solid = (x: number): string => d.add({ type: 'SOLID', points: [pt(x, 0), pt(x + 1000, 0), pt(x, 1000), pt(x + 1000, 1000)], thickness: 0 });
  // 채운 것이 글 뒤에 있다가 글을 덮는다. 떨어진 선과의 차례는 바뀌어도 같은 그림이다
  const [fill, , line, text] = [solid(0), solid(30000), d.line(10000, 0, 12000, 0), d.text('방', 200, 200, { h: 250 })];
  finalizeDocument(d.doc);
  const [a, b] = [structuredClone(d.doc), d.doc];
  const list = model(b);
  const at = (h: string): Entity => list.find((e) => e.handle === h)!;
  list.splice(0, list.length, at(line), ...list.filter((e) => ![fill, line].includes(e.handle)), at(fill));
  const { spaces } = await compareSpaces(a, b, { tolerance: 6, text: true, hatch: true, props: 127 }, null, true);
  expect(spaces.flatMap((s) => s.list.map((c) => [c.kinds, c.details[0]!.label, c.after!.handle]))).toEqual([[['order'], '앞으로 옴', fill]]);
  const r = await mark(a, structuredClone(b));
  const o = await mark(a, structuredClone(b), { also: ['order'] });
  expect([r.skipped, r.clouds.length, o.clouds.map((c) => c.at)]).toEqual([{ order: 1 }, 0, [[[-300, -300], [1300, -300], [1300, 1300], [-300, 1300]]]]);
  expect(text).toBeTruthy();
  // 표가 차례를 정하는 도면도 같다: 목록은 그대로이고 표만 바뀌었다
  expect((await compareSpaces(a, structuredClone(a), { tolerance: 6, text: true, hatch: true, props: 127 }, null, true)).spaces[0]!.list).toEqual([]);
});

/** 배치에 뷰포트를 놓는다: 종이의 네모에 모형의 at을 가운데로, 1/per로 */
const view = (d: SheetDoc, rect: number[], per: number, at: { x: number; y: number }, more = {}): void => {
  const v = { ...newViewport(rect as never, { handle: d.session.newHandle(), id: 2, scale: 1 / per } as never), viewCenter: at, layer: '0', paperSpace: true, ...more };
  d.session.commit({ label: 'V', ops: [{ kind: 'add', block: d.layout, entity: v as Entity }] });
};

it('배치에서는 뷰포트에 보이는 것만 종이에 종이의 크기로 두르고, 보이지 않는 것은 모형에 두르고 말한다. 줄은 표제란의 속성에 넣는다', async () => {
  const { d, h } = plan();
  const plot = d.doc.layouts.find((l) => tableKey(l.blockName) === d.layout)!;
  Object.assign(plot.plot, { paperWidth: 420, paperHeight: 297, rotation: 0, paperUnits: 1, scaleNumerator: 1, scaleDenominator: 1, standardScaleType: 16 });
  const main = { ...newViewport([0, 0, 420, 297] as never, { handle: d.session.newHandle(), id: 1 } as never), layer: '0', paperSpace: true };
  d.session.commit({ label: 'V', ops: [{ kind: 'add', block: d.layout, entity: main as Entity }] });
  // 가운데 (0, 0)이 종이의 (100, 100)에, 1/50, 90도 비틀어
  view(d, [50, 50, 150, 150], 50, pt(0, 0), { twistAngle: Math.PI / 2 });
  d.into = d.layout;
  const A = (tag: string, value: string, x: number, y: number) => ({ ...entityDefaults(), type: 'ATTRIB', handle: d.session.newHandle(), insert: pt(x, y), halign: 0, valign: 0, height: 3, text: value, tag, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, attFlags: 0 });
  d.doc.blocks.set('도곽', { name: '도곽', handle: d.session.newHandle(), recordHandle: d.session.newHandle(), basePoint: pt(0, 0), flags: 0, endHandle: d.session.newHandle(), entities: [] });
  const title = d.add({ type: 'INSERT', block: '도곽', insert: pt(300, 0), scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, paperSpace: true, attribs: [A('도면번호', 'A-1', 300, 10), A('개정', '1', 330, 10), ...[1, 2].flatMap((i) => [A(`REV${i}`, i < 2 ? '1' : '', 300, 50 - 8 * i), A(`DATE${i}`, i < 2 ? '26.01.05' : '', 320, 50 - 8 * i), A(`DESC${i}`, i < 2 ? '최초' : '', 350, 50 - 8 * i)])] });
  finalizeDocument(d.doc);
  const [a, b] = [structuredClone(d.doc), d.doc];
  change(b, h.wall!, { end: pt(2000, 0) });
  drop(b, h.gone!);
  const r = await mark(a, b);
  // 줄어든 몫 (2000 ~ 4000, 0) → 비튼 종이의 (100, 140 ~ 150에서 잘림)
  expect([boxes(b, d.layout), boxes(b), r.unseen, tags(b, d.layout)]).toEqual([[[95.5, 135.5, 104.5, 154.5]], [[19550, -450, 22450, 450]], 1, ['2']]);
  const e = b.entityIndex.get(title) as InsertEntity;
  expect([e.attribs.map((x) => x.text).join('|'), r.tables, r.titles]).toEqual(['A-1|2|1|26.01.05|최초|2|26.12.26|벽 이동', [{ place: '배치 1', form: 'attrib', no: '2', date: '26.12.26', lost: ['by'] }], [{ place: '배치 1', before: '1', after: '2' }]]);
  // 두를 자리의 그림(808차): 종이의 선과, 뷰포트로 보이는 모형의 선을 비튼 채로 준다. 구름의 네모는 두른 것과 같다
  const [paper, whole] = picturesOf(a, ['배치 1', ''], (doc, space) => ((s) => ({ list: s.list, styles: s.styles.specs, layers: s.layers }))(buildSpace(doc, space, { text })));
  const put = (p: typeof paper, i: number): number[][] => ((x) => Array.from({ length: x.lines.length / 4 }, (_, n) => [0, 2].flatMap((k) => ((u, v) => [x.to[0] * u + x.to[2] * v + x.to[4], x.to[1] * u + x.to[3] * v + x.to[5]].map((q) => Math.round(q)))(x.lines[4 * n + k]!, x.lines[4 * n + k + 1]!))))(p!.parts[i]!);
  expect([paper!.parts.map((x) => x.clip), put(paper, 1).slice(0, 1), put(whole, 0).slice(0, 1), r.clouds.map((c) => c.at[0])]).toEqual([[null, [50, 50, 150, 150]], [[100, 100, 100, 180]], [[0, 0, 4000, 0]], [[95.5, 135.5], [19550, -450]]]);
  // 표가 찼으면 넣지 않고 말한다. 고르면 가장 오래된 줄을 밀어낸다. 배치에만 두기로 하면 보이지 않는 것은 두르지 않는다
  const [c, full, rolled] = [structuredClone(b), structuredClone(b), structuredClone(b)];
  for (const x of [full, rolled]) change(x, h.wall!, { end: pt(1000, 0) });
  const f = await mark(c, full, { where: 'paper' });
  const o = await mark(structuredClone(c), rolled, { roll: true });
  expect([f.tables[0]!.why, o.tables[0]!.how, (rolled.entityIndex.get(title) as InsertEntity).attribs.slice(2).map((x) => x.text).join('|')]).toEqual(['full', 'roll', '2|26.12.26|벽 이동|3|26.12.26|벽 이동']);
});

/** 선과 글로 그린 표: 줄 700, 머리글이 위거나 아래. rows = 머리글에서 가까운 것부터 */
function drawnTable(d: SheetDoc, heads: string[], rows: string[][], total: number, up = false): void {
  const xs = [60000, 61500, 64500, 70000];
  const ys = Array.from({ length: total + 2 }, (_, i) => (up ? 700 * i : -700 * i));
  for (const y of ys) d.line(60000, y, 70000, y);
  for (const x of xs) d.line(x, ys[0]!, x, ys.at(-1)!);
  [heads, ...rows].forEach((row, r) => row.forEach((t, c) => t && d.text(t, xs[c]! + 100, (up ? 700 * r : -700 * (r + 1)) + 200, { h: 250 })));
}

it('그린 표는 머리글로 알아보고, 빈 줄에 앞 줄의 글을 본떠 적는다. 일람표에는 적지 않고, 찼으면 너머가 비었을 때 한 줄 늘린다', async () => {
  const at = async (heads: string[], rows: string[][], total: number, up = false, job: Partial<ReviseJob> = {}, more?: (d: SheetDoc) => void) => {
    const { d, h } = plan();
    drawnTable(d, heads, rows, total, up);
    more?.(d);
    finalizeDocument(d.doc);
    const [a, b] = [structuredClone(d.doc), d.doc];
    const old = new Set(a.entityIndex.keys());
    change(b, h.wall!, { end: pt(6000, 0) });
    const r = await mark(a, b, job);
    return { r, put: model(b).flatMap((e) => (e.type === 'TEXT' && !old.has(e.handle) ? [`${e.text} ${e.insert.x} ${e.insert.y}`] : [])), lines: model(b).filter((e) => e.type === 'LINE' && !old.has(e.handle)).length, b };
  };
  const H = ['REV', 'DATE', 'DESCRIPTION'];
  const down = await at(H, [['A', '2026-01-05', 'ISSUED']], 3);
  expect([down.put, tags(down.b)]).toEqual([['B 60100 -1900', '2026-12-26 61600 -1900', '벽 이동 64600 -1900'], ['B']]);
  // 머리글이 아래면 위로 쌓는다. 번호를 정해 주면 그 꼴로
  const up = await at(['번호', '날짜', '내용'], [['01', '2026.01.05', '최초']], 2, true, { no: '2' });
  expect(up.put).toEqual(['02 60100 1600', '2026.12.26 61600 1600', '벽 이동 64600 1600']);
  // 먼 쪽에서 머리글 쪽으로 쌓는 표
  const far = await at(['번호', '날짜', '내용'], [['', '', ''], ['', '', ''], ['1', '2026.01.05', '최초']], 3);
  expect(far.put[0]).toBe('2 60100 -1900');
  const same = await at(['번호', '날짜', '내용'], [['1', '2026.01.05', '최초']], 2, false, { no: '1', text: '고침' });
  expect([same.put, same.r.tables[0]!.how, model(same.b).some((e) => e.type === 'TEXT' && e.text === '고침')]).toEqual([[], 'same', true]);
  // 내용 없이 적으면 말한다. 칸보다 긴 내용도
  const [bare, long] = [await at(['번호', '날짜', '내용'], [['1', '2026.01.05', '최초']], 2, false, { text: '' }), await at(['번호', '날짜', '내용'], [['1', '2026.01.05', '최초']], 2, false, { no: '1', text: '긴 내용 '.repeat(20) })];
  expect([bare.r.tables[0]!.bare, down.r.tables[0]!.bare, long.r.tables[0]!.long, down.r.tables[0]!.long]).toEqual([true, undefined, true, undefined]);
  const grown = await at(['번호', '날짜', '내용'], [['1', '2026.01.05', '최초']], 1);
  expect([grown.r.tables[0]!.how, grown.put[0], grown.lines]).toEqual(['grow', '2 60100 -1900', 5]);
  const shut = await at(['번호', '날짜', '내용'], [['1', '2026.01.05', '최초']], 1, false, {}, (d) => void d.text('비고', 61000, -1900, { h: 250 }));
  expect([shut.r.tables[0]!.why, shut.put]).toEqual(['full', []]);
  for (const heads of [['번호', '품명', '비고'], ['NO', 'QTY', 'REMARKS'], ['번호', '이름', '전화']]) {
    const list = await at(heads, [['1', '문', '']], 3);
    expect([heads, list.r.tables, list.put]).toEqual([heads, [], []]);
  }
});

it('표 객체에는 빈 셀에 넣고, 찼으면 머리글의 자리를 지키며 줄을 더한다. 줄마다 놓은 블록은 하나 더 놓는다', async () => {
  const { d, h } = plan();
  const st = defaultTableStyle(true);
  const fresh = createTable({ dataRows: 2, cols: 3, colWidth: 3000, rowLines: 1, first: 'data', second: 'data' }, st);
  // 머리글이 아래인 표
  const data = setTexts(fresh, [['1', '2026.01.05', '최초'], ['번호', '날짜', '내용']].flatMap((l, r) => l.map((t, c) => ({ r, c, text: t }))));
  const made = addTableOps(d.doc, () => d.session.newHandle(), { space: MODEL_SPACE, data, style: st, insert: pt(60000, 0), props: entityDefaults() });
  d.session.commit({ label: 'T', ops: made.ops });
  finalizeDocument(d.doc);
  const [a, b] = [structuredClone(d.doc), d.doc];
  change(b, h.wall!, { end: pt(6000, 0) });
  const r = await mark(a, b);
  const e = b.entityIndex.get(made.table.handle) as never;
  const t = readTable(e, b)!.data;
  expect([r.tables[0]!.how, t.rows, [0, 1, 2].map((c) => [0, 1, 2].map((x) => getText(t, x, c))[0])]).toEqual(['grow', 3, ['2', '2026.12.26', '벽 이동']]);
  expect((e as { insert: { y: number } }).insert.y).toBeCloseTo(t.rowHeights[0]!, 6);
  expect(r.changes.map((c) => c.after)).toEqual(['2', '2026.12.26', '벽 이동']);

  const s = new SheetDoc();
  const wall = s.line(0, 0, 4000, 0);
  s.doc.blocks.set('개정줄', { name: '개정줄', handle: s.session.newHandle(), recordHandle: s.session.newHandle(), basePoint: pt(0, 0), flags: 0, endHandle: s.session.newHandle(), entities: [{ ...entityDefaults(), type: 'LINE', handle: s.session.newHandle(), start: pt(0, 0), end: pt(9000, 700) }] as Entity[] });
  const row = (y: number, v: string[]): string => s.add({ type: 'INSERT', block: '개정줄', insert: pt(60000, y), scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: ['NO', 'DATE', 'DESC'].map((tag, i) => ({ ...entityDefaults(), type: 'ATTRIB', handle: s.session.newHandle(), insert: pt(60100 + 2000 * i, y + 200), halign: 0, valign: 0, height: 250, text: v[i]!, tag, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, attFlags: 0 })) });
  row(0, ['A', '26-01-05', '가']);
  row(-700, ['B', '26-02-05', '나']);
  finalizeDocument(s.doc);
  const [p, q] = [structuredClone(s.doc), s.doc];
  change(q, wall, { end: pt(6000, 0) });
  await mark(p, q, { denom: 100 });
  const last = model(q).filter((x): x is InsertEntity => x.type === 'INSERT' && x.block === '개정줄').at(-1)!;
  expect([last.insert.y, last.attribs.map((x) => `${x.text} ${x.insert.y}`)]).toEqual([-1400, ['C -1200', '26-12-26 -1200', '벽 이동 -1200']]);
  expect(findRevTables(q).tables.map((x) => [x.form, x.lines.length])).toEqual([['rows', 3]]);
});
