/** 813차: 철근 일람표(REBAR)의 글 읽기 · 셈 · 모양과, 배근도에서 찾아 번호와 일람표를 넣고 고치기. 답은 손셈이다 */
import { beforeEach, expect, it } from 'vitest';
import { Rebar } from '../src/app/rebar';
import { RebarDraw } from '../src/app/rebar-draw';
import { packLw } from '../src/core/lwpoly';
import { type Entity, MODEL_SPACE, type TextEntity } from '../src/core/model';
import { countOf, joinRanges, packOf, piecesOf, unitOf } from '../src/edit/rebar/calc';
import { isRebarMark, readBarMark, sheetOf } from '../src/edit/rebar/mark';
import { type Shape, dimsText, sameShape, shapeOf } from '../src/edit/rebar/shape';
import { readBar, rewrite } from '../src/edit/rebar/words';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => globalThis.localStorage?.clear());
const said = (t: string): unknown => ((r) => (r.said ? [r.said.grade, r.said.d, r.said.gap, r.said.n, r.said.each, r.said.faces] : r.mixed ? 'mixed' : null))(readBar(t));

it('배근의 글에서 지름 · 간격 · 개수 · 가닥 · 겹을 읽고, 둘이 섞였거나 배근이 아니면 읽지 않는다', () => {
  const list: [string, unknown][] = [
    ['HD16@150', ['HD', 16, 150, null, 1, 1]],
    ['4-D22', ['D', 22, null, 4, 1, 1]],
    ['2-D10 @ 200 (T&B)', ['D', 10, 200, null, 2, 2]],
    ['상·하부 13φ@200', ['φ', 13, 200, null, 1, 2]],
    ['Ｄ１３＠１,０００', ['D', 13, 1000, null, 1, 1]],
    ['B2-D13@200', ['D', 13, 200, null, 1, 1]],
    // 814차부터 번갈아 놓이는 것의 첫째로 읽는다(tests/rebar814.test.ts)
    ['D13+D10@200', ['D', 13, 200, null, 1, 1]],
    ['D10@100/200', 'mixed'],
    ...['D25', 'Ø300 L=25.0', 'SD400', 'D12@200', 'D13@0.2', 'F2-D13'].map((t): [string, unknown] => [t, null]),
  ];
  expect(list.map(([t]) => [t, said(t)])).toEqual(list);
  expect([readBar('D13@200 L=3,500 E.W').said, readBar('상부근 D13@150').said!.faces]).toMatchObject([{ long: 3500, ways: true }, 1]);
  // 고친 값은 그 수만 바꾼다. 꼴이 다르면 바꾸지 않는다
  expect([rewrite('{\\fArial|b0;HD13@1,000 (T&B)}', { d: 16, grade: 'HD', gap: 150, n: null }), rewrite('4-D22', { d: 22, grade: 'D', gap: null, n: 12 }), rewrite('4-D22', { d: 22, grade: 'D', gap: 200, n: null })]).toEqual(['{\\fArial|b0;HD16@150 (T&B)}', '12-D22', null]);
});

it('범위 ÷ 간격 + 1, 이음은 토막보다 하나 적고, 정척은 긴 것부터 채운다', () => {
  expect([countOf(3000, 200, 'both', true, 0), countOf(3000, 200, 'one', true, 0), countOf(3000, 200, 'none', true, 0), countOf(3100, 200, 'both', true, 0), countOf(3100, 200, 'both', false, 0), countOf(3100, 200, 'both', true, 50), countOf(2999.9999, 200, 'both', true, 0), countOf(80, 200, 'both', true, 50)]).toEqual([16, 15, 14, 17, 16, 16, 16, null]);
  // 8000 + 8000 + 5200 − 이음 2 × 600 = 20000
  expect([piecesOf(20000, 8000, 600), piecesOf(8000, 8000, null), piecesOf(8100, 8000, null)]).toEqual([[8000, 8000, 5200], [8000], null]);
  // 3.5 m 다섯은 8 m에 둘씩. 3 × 8 − 17.5 = 6.5
  expect([packOf([{ long: 3500, n: 5 }], 8000), packOf([{ long: 2700, n: 100_000 }], 8000)]).toMatchObject([{ sticks: 3, least: 3, left: 6500 }, { sticks: 50_000, plans: [{ n: 50_000 }] }]);
  expect([joinRanges([[2000, 5000], [0, 3000]]), joinRanges([[0, 3000], [3000, 5000], [6000, 7000]])]).toEqual([{ ranges: [[0, 5000]], lapped: true, met: false }, { ranges: [[0, 5000], [6000, 7000]], lapped: false, met: true }]);
  expect([unitOf('HD', 13), unitOf('D', 25), unitOf('φ', 9)]).toEqual([0.995, 3.98, 0.499]);
});

it('선들을 이어 한 가닥으로 보고, 뒤집거나 다른 귀에서 시작한 것도 같은 모양이다', () => {
  const run = (...p: [number, number][]) => p.slice(1).map((q, i) => ({ k: 'line' as const, a: { x: p[i]![0], y: p[i]![1] }, b: { x: q[0], y: q[1] } }));
  const of = (...parts: Parameters<typeof shapeOf>[0][number][]): Shape => shapeOf(parts, 1) as Shape;
  const u = of(run([0, 300], [0, 0], [4000, 0], [4000, 300]));
  // 갈고리를 따로, 거꾸로 그린 것
  expect([dimsText(u), u.long, sameShape(u, of(run([4000, 0], [0, 0]), run([4000, 300], [4000, 0]), run([0, 0], [0, 300]))), sameShape(u, of(run([0, -300], [0, 0], [4000, 0], [4000, 300])))]).toEqual(['300 + 4000 + 300', 4600, true, false]);
  const tie = of(run([0, 0], [300, 0], [300, 500], [0, 500], [0, 0]));
  expect([tie.shut, tie.long, sameShape(tie, of(run([150, 0], [300, 0], [300, 500], [0, 500], [0, 0], [150, 0])))]).toEqual([true, 1600, true]);
  expect([shapeOf([run([0, 0], [1000, 0]), run([1000, 0], [2000, 0]), run([1000, 0], [1000, 500])], 1), shapeOf([run([0, 0], [1000, 0]), run([1100, 0], [2000, 0])], 1)]).toEqual(['split', 'split']);
});

function desk(plan: (d: PlanDoc, bar: (...p: [number, number][]) => string, word: (t: string, x: number, y: number) => string, span: (x: number, y0: number, y1: number) => string) => void) {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  d.layer('범위').layer('철근');
  const bar = (...p: [number, number][]): string => d.add({ type: 'LWPOLYLINE', ...packLw(p.map(([x, y]) => ({ x, y, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: false, plinegen: false, constantWidth: 0, elevation: 0 });
  const word = (t: string, x: number, y: number): string => d.text(t, x, y, { h: 100, align: 1, layer: '철근' });
  // 두 끝에 점이 있는 범위의 선
  const span = (x: number, y0: number, y1: number): string => {
    for (const y of [y0, y1]) d.add({ type: 'CIRCLE', layer: '범위', center: { x, y, z: 0 }, radius: 30 });
    return d.add({ type: 'LINE', layer: '범위', start: { x, y: y0, z: 0 }, end: { x, y: y1, z: 0 } });
  };
  plan(d, bar, word, span);
  const { st, app } = planApp(d);
  Object.assign(app, { fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  const s = new Rebar(app, st);
  s.load();
  const draw = new RebarDraw(s);
  const rows = () => s.rows(s.mine!, (w) => w).map((r) => [r.name, r.bar, r.long, r.count, r.kg]);
  const model = (): Entity[] => st.doc.blocks.get(MODEL_SPACE)!.entities;
  const faults = () => s.mine!.bars.map((o) => [...o.faults].sort().join(' '));
  const swap = (h: string, to: object): void => ((e) => void st.session.commit({ label: 'X', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, ...to } as Entity }] }))(st.doc.entityIndex.get(h)!);
  return { st, s, draw, rows, model, faults, swap };
}

it('글이 가리키는 철근과 직각으로 지나는 범위를 이어 세고, 같은 철근은 같은 번호다. 글이나 선을 고치면 함께 바뀌고 한 번에 되돌아간다', async () => {
  let [word, line] = ['', ''];
  const { st, s, draw, rows, model, faults, swap } = desk((_, bar, text, span) => {
    bar([0, 300], [0, 0], [4000, 0], [4000, 300]);
    word = text('HD13@200 (T&B)', 2000, 100);
    span(600, -1000, 2000);
    // 같은 모양을 뒤집은 것. 범위는 3100이라 올려 세고, 맞닿은 데서 이어진 1000은 어느 글의 것인지 모른다
    bar([10000, -300], [10000, 0], [14000, 0], [14000, -300]);
    text('HD13@200', 12000, 100);
    span(10600, -1000, 2100);
    span(10600, 2100, 3100);
    line = bar([0, 9000], [6000, 9000]);
    text('4-D22', 3000, 9100);
    // 두 선 사이의 글과 섞인 글
    bar([10000, 9000], [16000, 9000]);
    bar([10000, 9220], [16000, 9220]);
    text('D16@100', 13000, 9110);
    text('D13@100/200', 3000, 12000);
  });
  const got = await draw.create(null, ctx(), false);
  expect(got).toMatchObject({ made: 4, bars: 3, spans: 3, mixed: [{ text: 'D13@100/200' }], beyond: [{ x: 10600 }], locked: 0 });
  // 16 × 2겹 + 17 = 49가닥 × 4.6 m × 0.995 = 224.27. 4 × 6 m × 3.04 = 72.96
  expect([rows(), faults()]).toEqual([[['1', 'HD13', 4600, 49, 224.27], ['2', 'D22', 6000, 4, 72.96], ['3', 'D16', null, null, null]], ['', '', '', 'range shape']]);
  expect(await draw.stale()).toBe(false);
  expect(await draw.insertSheet(s.mine!, { x: 0, y: -9000 }, ctx())).toBe(true);
  const sheet = (): string[] => ((e) => st.doc.blocks.get((e as { block: string }).block)!.entities.flatMap((x) => (x.type === 'TEXT' ? [x.text] : [])))(model().find((e) => e.xdata && sheetOf(e))!);
  expect(sheet()).toEqual(expect.arrayContaining(['HD13', '4000', '300', '224.27', '297.23', '셈할 수 없어 합계에서 뺀 번호: 3']));
  // 도면에서 글과 선을 고치면 옛것임을 안다. 3000 ÷ 100 + 1 = 31, 두 겹 62 + 17 = 79
  swap(word, { text: 'HD13@100 (T&B)' });
  swap(line, { verts: Float64Array.from([0, 9000, 0, 7000, 9000, 0]) });
  s.load();
  expect([rows().slice(0, 2), await draw.stale()]).toEqual([[['1', 'HD13', 4600, 79, 361.58], ['2', 'D22', 7000, 4, 85.12]], true]);
  await draw.apply(ctx());
  expect([sheet().includes('446.70'), await draw.stale()]).toEqual([true, false]);
  // 판에서 고친 간격은 글에도. 한 번에 되돌아간다
  await draw.apply(ctx(), (r) => Object.assign(r.mine!.bars[0]!.v, { gap: 150, hookA: 100, hookB: 100 }));
  expect([(st.doc.entityIndex.get(word) as TextEntity).text, rows().slice(0, 2).map((r) => r[3]), faults()[0], sheet().includes('446.70')]).toEqual(['HD13@150 (T&B)', [42, 17], 'name', false]);
  st.session.undo();
  s.load();
  expect([(st.doc.entityIndex.get(word) as TextEntity).text, sheet().includes('446.70'), await draw.stale()]).toEqual(['HD13@100 (T&B)', true, false]);
  // 뺀 철근의 번호와 표지는 사라지고 선은 남는다
  const n = model().length;
  await draw.apply(ctx(), undefined, { drop: new Set([s.mine!.bars[2]!]) });
  expect([rows().map((r) => r[0]), model().length, model().some((e) => e.handle === line && isRebarMark(e))]).toEqual([['1', '3'], n - 2, false]);
});

it('범위에 붙은 글은 모양을 모른다고 하고, 사람이 이은 뒤 센다. 맞닿은 다른 번호 · 정척과 이음 · 같은 부재의 수 · 베낀 것도', async () => {
  let tie = '';
  const { st, s, draw, rows, model, faults } = desk((d, bar, text, span) => {
    // 보의 늑근: 글이 범위의 선에 붙어 있고 모양은 단면에 있다
    d.add({ type: 'LINE', layer: '범위', start: { x: 0, y: 0, z: 0 }, end: { x: 1500, y: 0, z: 0 } });
    d.add({ type: 'LINE', layer: '범위', start: { x: 1500, y: 0, z: 0 }, end: { x: 4500, y: 0, z: 0 } });
    for (const x of [0, 1500, 4500]) d.add({ type: 'CIRCLE', layer: '범위', center: { x, y: 0, z: 0 }, radius: 30 });
    text('D10@150', 750, 100);
    text('D10@300', 3000, 100);
    tie = bar([8000, 0], [8300, 0], [8300, 500], [8000, 500], [8000, 0]);
    bar([0, 5000], [18000, 5000]);
    text('2-D25', 9000, 5100);
    void span;
  });
  await draw.create(null, ctx(), false);
  expect(faults()).toEqual(['edge shape', 'edge shape', '']);
  // 1500 ÷ 150 + 1 = 11, 3000 ÷ 300 + 1 = 11인데 경계의 하나를 두 번 셌다: 둘째는 한쪽만
  await draw.apply(ctx(), (r) => {
    for (const o of r.mine!.bars.slice(0, 2)) o.links.bar = [st.doc.entityIndex.get(tie)!];
    r.mine!.bars[1]!.v.ends = 'one';
    Object.assign(r.mine!.opts, { stock: 8000, times: 3, title: 'B1' });
  });
  expect([rows().map((r) => [r[0], r[2], r[3]]), faults()]).toEqual([[['1', 1600, 11], ['2', 1600, 10], ['3', 18000, 2]], ['twin', 'twin', 'lap']]);
  await draw.apply(ctx(), (r) => (r.mine!.bars[2]!.v.lap = 1000));
  // 18 m = 8 + 8 + 4, 이음 둘. 3부재 × 2 × 20 m × 3.98 = 477.6
  expect([rows()[2], s.sums(s.groups).map((x) => [x.bar, x.kg, x.sticks, x.least])]).toEqual([['3', 'D25', 18000, 2, 477.6], [['D10', 56.45, 13, 13], ['D25', 477.6, 15, 15]]]);
  // 번호와 선을 함께 베끼면 따로 센다
  const heads = model().filter((e) => e.xdata && (e.type === 'TEXT' || e.type === 'LWPOLYLINE') && (e.type === 'LWPOLYLINE' ? e.verts[1] === 5000 : readBarMark(e)?.v.name === '3'));
  st.session.commit({ label: 'COPY', ops: heads.map((e) => ({ kind: 'add', block: MODEL_SPACE, entity: { ...e, handle: st.session.newHandle(), ...(e.type === 'TEXT' ? { alignPoint: { ...e.alignPoint!, y: e.alignPoint!.y + 9000 } } : { verts: Float64Array.from([0, 14000, 0, 18000, 14000, 0]) }) } as Entity })) });
  s.load();
  expect([s.mine!.bars.filter((o) => o.copy).length, rows()[2]!.slice(2)]).toEqual([1, [18000, 4, 955.2]]);
});
