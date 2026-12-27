/** 814차: 번갈아 놓이는 두 지름과 치수에 적힌 배근의 글(REBAR), 여러 도면의 철근을 한 표로. 답은 손셈이다 */
import { beforeEach, expect, it } from 'vitest';
import { DocState } from '../src/app/docstate';
import { Rebar } from '../src/app/rebar';
import { RebarDraw } from '../src/app/rebar-draw';
import { BarSet } from '../src/app/rebarset';
import { MODEL_SPACE, type TextEntity } from '../src/core/model';
import { readBar, rewrite } from '../src/edit/rebar/words';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => globalThis.localStorage?.clear());
const both = (t: string): unknown => ((r) => (r.said ? Array.from({ length: r.said.of }, (_, i) => ((s) => `${s.grade}${s.d}@${s.gap}`)(readBar(t, i).said!)).join(' ') : r.mixed ? 'mixed' : null))(readBar(t));

it('+로 이은 두 지름은 번갈아 놓이는 것으로 읽고, 다른 부호는 「교대」가 있을 때만. 고치면 그 지름만 바뀐다', () => {
  const list: [string, unknown][] = [
    ['HD13+HD10@200', 'HD13@200 HD10@200'],
    ['HD10+13@200(T&B)', 'HD10@200 HD13@200'],
    ['D10 + D13 + D16 @ 150', 'D10@150 D13@150 D16@150'],
    ['D13,D10@200 ALT.', 'D13@200 D10@200'],
    ['D13/D10@200', 'mixed'],
    ['D13@200+D10@200', 'mixed'],
    ['3-D22+2-D19', 'mixed'],
    ['D13+D13@200', 'mixed'],
  ];
  expect(list.map(([t]) => [t, both(t)])).toEqual(list);
  const to = { grade: 'HD', gap: 150, n: null };
  expect([rewrite('<>\\PHD10+13@200', { ...to, d: 16, turn: 1 }), rewrite('HD13+HD10@200', { ...to, d: 13, turn: 0 }), rewrite('HD13+HD10@200', { ...to, d: 13, turn: 1 })]).toEqual(['<>\\PHD10+16@150', 'HD13+HD10@150', null]);
});

function desk(plan: (d: PlanDoc, dim: (x: number, y0: number, y1: number, t: string) => string) => void) {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  d.layer('A1').layer('S-REBAR');
  const at = (x: number, y: number) => ({ x, y, z: 0 });
  const dim = (x: number, y0: number, y1: number, text: string): string => d.add({ type: 'DIMENSION', layer: 'A1', block: '', dimStyle: 'Standard', dimType: 0, defPoint: at(x, y1), textMid: at(x, (y0 + y1) / 2), defPoint2: at(x - 300, y0), defPoint3: at(x - 300, y1), defPoint4: at(0, 0), defPoint5: at(0, 0), text, measurement: y1 - y0, rotation: Math.PI / 2, obliqueAngle: 0, textRotation: 0, horizontalDirection: 0, attachment: 5, leaderLength: 0, lineSpacingStyle: 1, lineSpacingFactor: 1 });
  plan(d, dim);
  const { st, app } = planApp(d);
  Object.assign(app, { fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  const s = new Rebar(app, st);
  s.load();
  const draw = new RebarDraw(s);
  return { st, app, s, draw, rows: () => s.rows(s.mine!, (w) => w).map((r) => [r.bar, r.long, r.count, r.kg]), faults: () => s.mine!.bars.map((o) => [...o.faults].sort().join(' ')) };
}

it('번갈아 놓이는 것은 첫 자리부터 하나씩 돌아가며 센다. 간격을 고치면 글과 짝이 함께 바뀌고, 저마다 적힌 간격으로도 셀 수 있다', async () => {
  let word = '';
  const { st, s, draw, rows, faults } = desk((d, dim) => {
    d.line(0, 0, 6000, 0);
    word = d.text('HD13+HD10@200', 3000, 100, { h: 100, align: 1, layer: 'A1' });
    dim(500, -1000, 2000, '');
  });
  expect(await draw.create(null, ctx(), false)).toMatchObject({ made: 1, bars: 1, spans: 1, mixed: [] });
  // 3,000 ÷ 200 + 1 = 16자리: 여덟씩. 8 × 6 m × 0.995, 8 × 6 m × 0.56
  expect([rows(), faults(), await draw.stale()]).toEqual([[['HD13', 6000, 8, 47.76], ['HD10', 6000, 8, 26.88]], ['', ''], false]);
  await draw.apply(ctx(), (r) => (r.mine!.bars[1]!.v.gap = 250));
  // 3,000 ÷ 250 + 1 = 13: 첫째가 하나 더
  expect([(st.doc.entityIndex.get(word) as TextEntity).text, rows().map((r) => r[2]), await draw.stale()]).toEqual(['HD13+HD10@250', [7, 6], false]);
  await draw.apply(ctx(), (r) => r.mates(r.mine!, r.mine!.bars[0]!).forEach((o) => (o.v.full = true)));
  s.load();
  expect(rows().map((r) => r[2])).toEqual([13, 13]);
});

it('치수에 적히거나 치수선 옆에 적은 글은 그 치수를 직각으로 지나는 철근에 잇는다. 근거가 없거나 여럿이거나 늑근일 수 있으면 모른다', async () => {
  const { draw, rows, faults } = desk((d, dim) => {
    // 양 끝의 겉선은 철근이 아니다. 벽선이 함께 지나도 철근의 도면층의 것을 고른다
    d.line(0, 0, 4000, 0);
    for (const y of [-1000, 500, 2000]) d.add({ type: 'LINE', layer: 'A1', start: { x: 0, y, z: 0 }, end: { x: 4000, y, z: 0 } });
    dim(1500, -1000, 2000, 'D13@200\\P<>');
    // 치수선의 옆
    d.line(20000, 0, 23000, 0);
    dim(21000, -1000, 1000, '');
    const seat = { x: 20910, y: 500, z: 0 };
    d.add({ type: 'TEXT', layer: 'A1', text: 'D16@100', insert: seat, alignPoint: seat, halign: 1, valign: 2, height: 100, rotation: Math.PI / 2, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0 });
    // 철근 둘이 지남 · 벽선만 지남 · 짧고 곧은 것
    for (const y of [0, 300]) d.line(40000, y, 44000, y);
    dim(41000, -1000, 1000, 'D10@200');
    d.add({ type: 'LINE', layer: 'A1', start: { x: 60000, y: 0, z: 0 }, end: { x: 64000, y: 0, z: 0 } });
    dim(61000, -1000, 1000, 'D10@200');
    d.line(80000, 0, 80600, 0);
    dim(80300, -1500, 1500, 'D10@150');
  });
  await draw.create(null, ctx(), false);
  expect([rows().slice(0, 2), faults()]).toEqual([[['D13', 4000, 16, 63.68], ['D16', 3000, 21, 98.28]], ['', '', 'shape', 'shape', 'shape']]);
});

it('여러 도면의 철근을 도면 · 번호마다의 줄과 지름마다의 합계로 모은다. 번호를 달지 않은 도면과 겹친 부재와 다른 단위 무게를 말한다', async () => {
  const bar = (len: number, text: string) => (d: PlanDoc): void => {
    d.line(0, 0, len, 0);
    d.text(text, len / 2, 100, { h: 100, align: 1, layer: 'A1' });
  };
  const made = async (plan: (d: PlanDoc) => void, title: string, read = true) => {
    const x = desk(plan);
    if (read) (await x.draw.create(null, ctx(), false), await x.draw.apply(ctx(), (r) => Object.assign(r.mine!.opts, { title })));
    return x;
  };
  const [a, b, c] = [await made(bar(6000, '4-D22'), 'F1'), await made((d): void => void (bar(5000, '10-D22')(d), d.line(0, 9000, 3000, 9000), d.text('6-D13', 1500, 9100, { h: 100, align: 1, layer: 'A1' })), 'F1'), await made(bar(4000, 'D13@200'), '', false)];
  const docs = [a!.st, b!.st, c!.st] as DocState[];
  Object.assign(b!.st, { saveName: '기초2.dwg' });
  Object.assign(c!.st, { saveName: '슬래브.dwg' });
  const pick = new Map([a, b, c].map((x) => [x!.st, x!.app.pickerFor(x!.st, MODEL_SPACE)] as const));
  Object.assign(a!.app, { docs, pickerFor: (d: DocState) => pick.get(d as never), ensureScene: async () => {} });
  await b!.draw.apply(ctx(), (r) => r.mine!.bars.forEach((o) => o.v.d === 22 && (o.v.unit = 3)));
  const set = new BarSet(a!.s, () => ({}) as never);
  set.add([], docs);
  await set.run();
  expect(set.files.map((f) => [f.state, f.lines.length, f.unread])).toEqual([['done', 2, 0], ['done', 0, 1]]);
  // 4 × 6 × 3.04 = 72.96, 10 × 5 × 3 = 150, 6 × 3 × 0.995 = 17.91
  expect(set.sheet((w) => w).map((r) => r.join(' | '))).toEqual([
    '도면 | 부재 | 철근 번호 | 철근 지름 | 모양과 치수(mm) | 한 가닥의 길이(mm) | 모두의 개수 | 모두의 길이(m) | 무게(kg)',
    '평면 | F1 | 1 | D22 | 6000 | 6000 | 4 | 24.00 | 72.96',
    '기초2 | F1 | 1 | D22 | 5000 | 5000 | 10 | 50.00 | 150.00',
    '기초2 | F1 | 2 | D13 | 3000 | 3000 | 6 | 18.00 | 17.91',
    '합계 |  |  | D13 |  |  |  | 18.00 | 17.91',
    '합계 |  |  | D22 |  |  |  | 74.00 | 222.96',
    '합계 |  |  |  |  |  |  | 92.00 | 240.87',
  ]);
  // 셈할 수 없는 것이 있으면 합계에서 뺐다고 표에도 적는다
  await b!.draw.apply(ctx(), (r) => r.mine!.bars.forEach((o) => o.v.d === 13 && (o.links.bar = [])));
  await set.run();
  expect(set.sheet((w) => w).slice(-2).map((r) => r.filter(Boolean).join(' | '))).toEqual(['합계 | 74.00 | 222.96', '셈할 수 없어 합계에서 뺀 번호 | 1']);
  expect([set.twice(), set.uneven(), set.dark()]).toEqual([[{ at: 'F1', names: ['평면', '기초2'] }], [{ bar: 'D22', units: [3.04, 3] }], ['기초2 F1 2']]);
});

it('배근이 적힌 치수는 그 글의 범위다: 긴 철근을 함께 지나도 옆의 글은 제 치수에 잇고, 한 배근을 글과 치수에 두 번 적었으면 한 번만 센다', async () => {
  const slab = (second: (d: PlanDoc, dim: (x: number, y0: number, y1: number, t: string) => string) => void) =>
    desk((d, dim) => {
      d.line(0, 0, 6000, 0);
      d.text('D13@200', 3000, 100, { h: 100, align: 1, layer: 'A1' });
      second(d, dim);
    });
  const two = slab((d, dim) => {
    dim(500, -1000, 3000, '');
    d.line(4000, 1500, 6000, 1500);
    dim(5000, -1000, 3000, 'D10@100');
  });
  await two.draw.create(null, ctx(), false);
  expect([two.rows().map((r) => r.slice(0, 3)), two.faults()]).toEqual([[['D13', 6000, 21], ['D10', 2000, 41]], ['', '']]);
  // 모두 0 도면층에 그렸으면 벽선인지 철근인지 모른다
  const flat = desk((d, dim) => {
    const on = (y: number): string => d.add({ type: 'LINE', layer: '0', start: { x: 0, y, z: 0 }, end: { x: 6000, y, z: 0 } });
    on(0);
    d.text('D13@200', 3000, 100, { h: 100, align: 1, layer: '0' });
    on(9000);
    dim(500, 8000, 10000, 'D10@100');
  });
  await flat.draw.create(null, ctx(), false);
  expect(flat.faults()[1]).toBe('shape');
  const twice = slab((_, dim) => void dim(500, -1000, 3000, 'D13@200'));
  await twice.draw.create(null, ctx(), false);
  expect([twice.rows().map((r) => r[2]), twice.faults()]).toEqual([[21, 21], ['', 'shape']]);
});
