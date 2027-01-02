/** 832차: 물량을 구역마다 나누기(BILLQTY) — 자르는 셈, 겹침과 구멍과 구역 밖, 끝수까지 더하면 나누기 전과 같음, 도면에서 읽는 둘레와 이름, 나누지 않은 물량, 엑셀의 장들. 답은 손셈이다 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { BillQty } from '../src/app/bill';
import { coatFor } from '../src/app/coat';
import { prefSet } from '../src/app/prefstore';
import { steelOf } from '../src/app/steel';
import { wallsOf } from '../src/app/wallqty';
import { ringsOf, zoneLayers, zonesFrom } from '../src/app/zones';
import { packLw } from '../src/core/lwpoly';
import type { ZoneCfg, ZoneDef } from '../src/edit/bill/mark';
import { NO_ZONES, cfgOf, readTableMark, tableMark } from '../src/edit/bill/mark';
import { offText } from '../src/edit/bill/zones';
import { sheetNames } from '../src/edit/util/xlsx';
import { type Piece, type Rule, Splitter, type Zone, apportion } from '../src/edit/zone/cut';
import { PlanDoc, planApp } from './plansheet';

beforeEach(() => {
  globalThis.localStorage?.clear?.();
  prefSet('opencad.bill.prices.v1', null);
});
const box = (x0: number, y0: number, x1: number, y1: number): { x: number; y: number }[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x: x!, y: y! }));
const RULE: Rule = { room: 'whole', line: 'cut', over: 'apart' };
const cut = (zones: Zone[], p: Piece, rule: Partial<Rule> = {}): number[] => new Splitter(zones, Math.max(...zones.map((z) => z.of)) + 1, { ...RULE, ...rule }, 1).sums([p]).by.map((v) => Math.round(v * 1000) / 1000);
/** 왼쪽 6,000과 오른쪽 4,000 */
const TWO: Zone[] = [{ of: 0, loops: [box(0, 0, 6000, 5000)] }, { of: 1, loops: [box(6000, 0, 10000, 5000)] }];

describe('자르는 셈', () => {
  it('면과 선은 구역의 선에서 자르고, 방은 많이 든 데에 통째로 넣거나 자르고, 하나씩 세는 것은 한 구역에만 넣는다', () => {
    const room: Piece = { k: 'room', id: 'r', v: 100, loops: [box(4000, 1000, 9000, 3000)] };
    expect([cut(TWO, { ...room, k: 'area' } as Piece), cut(TWO, room), cut(TWO, room, { room: 'cut' })]).toEqual([[40, 60, 0, 0, 0], [0, 100, 0, 0, 0], [40, 60, 0, 0, 0]]);
    // 벽과 걸레받이는 둘레의 길이로: 왼쪽 2 + 2 + 2, 오른쪽 3 + 3 + 2
    expect(cut(TWO, { ...room, v: 14, rim: [[...room.loops[0]!, room.loops[0]![0]!]] } as Piece, { room: 'cut' })).toEqual([6, 8, 0, 0, 0]);
    const line: Piece = { k: 'line', id: 'l', v: 10, pts: [{ x: 5000, y: 2000 }, { x: 10000, y: 2000 }] };
    expect([cut(TWO, line), cut(TWO, line, { line: 'mid' })]).toEqual([[2, 8, 0, 0, 0], [0, 10, 0, 0, 0]]);
    // 선 위에 선 기둥은 앞의 구역의 것 하나뿐이다. 선을 따라 놓인 보는 반씩이다
    expect([cut(TWO, { k: 'spot', id: 's', v: 1, at: { x: 6000, y: 2000 } }), cut(TWO, { ...line, pts: [{ x: 6000, y: 500 }, { x: 6000, y: 4500 }] } as Piece), cut(TWO, { k: 'lost', id: 'x', v: 3 })]).toEqual([[1, 0, 0, 0, 0], [5, 5, 0, 0, 0], [0, 0, 0, 0, 3]]);
  });
  it('두 세대 사이의 벽은 가운데 줄에서 반씩이고, 문은 놓인 쪽에서만 뺀다', () => {
    // 길이 4,000 × 두께 200 × 높이 2,500. 문 900 × 2,000은 모두 왼쪽에 있다
    const wall: Piece = { k: 'wall', id: 'w', v: 10e6 - 1.8e6, loops: [box(4000, 1000, 8000, 1200)], less: [{ v: 1.8e6, loop: box(4500, 1000, 5400, 1200) }], mid: { x: 6500, y: 1100 } };
    expect([cut(TWO, wall).map((v) => v / 1e6), cut(TWO, wall, { line: 'mid' }).map((v) => v / 1e6)]).toEqual([[3.2, 5, 0, 0, 0], [0, 8.2, 0, 0, 0]]);
    expect(cut(TWO, { ...wall, v: 10, less: [], loops: [box(5900, 500, 6100, 4500)] } as Piece)).toEqual([5, 5, 0, 0, 0]);
  });
  it('어느 구역에도 들지 않은 몫과 겹친 데의 몫은 따로 두고, 구멍 안은 그 구역이 아니다', () => {
    const over: Zone[] = [{ of: 0, loops: [box(0, 0, 6000, 5000)] }, { of: 1, loops: [box(4000, 0, 8000, 5000)] }];
    const slab: Piece = { k: 'area', id: 'a', v: 100, loops: [box(0, 0, 10000, 1000)] };
    expect([cut(over, slab), cut(over, slab, { over: 'first' })]).toEqual([[40, 20, 20, 20, 0], [60, 20, 20, 0, 0]]);
    expect(cut(over, { k: 'room', id: 'r', v: 9, loops: [box(4500, 0, 5500, 1000)] })).toEqual([0, 0, 0, 9, 0]);
    const hole: Zone[] = [{ of: 0, loops: [box(0, 0, 10000, 1000), box(2000, 200, 4000, 700)] }];
    expect(cut(hole, slab)).toEqual([90, 10, 0, 0]);
    // 이름이 같은 둘레 둘이 겹친 데는 두 번 세지도 따로 두지도 않는다
    expect(cut(over.map((z) => ({ ...z, of: 0 })), slab)).toEqual([80, 20, 0, 0]);
  });
  it('걸친 것을 저마다 한 번씩 센다', () => {
    const s = new Splitter(TWO, 2, RULE, 1).sums([...[1, 2].map((v): Piece => ({ k: 'room', id: 'r', v, loops: [box(5000, 0, 8000, 1000)] })), { k: 'room', id: 'q', v: 1, loops: [box(0, 0, 6000, 1000)] }]);
    expect([...s.crossed].map(([k, ids]) => [k, [...ids]])).toEqual([['room', ['r']]]);
  });
  it('정수로 나눠 더하면 꼭 온 값이다. 낱개는 쪼개지 않는다', () => {
    expect([apportion(100n, [1, 1, 1]), apportion(7000n, [1, 1, 1], 1000n), apportion(1n, [0.2, 0.5, 0.3]), apportion(10n ** 15n, [1, 2, 0])]).toEqual([[34n, 33n, 33n], [3000n, 2000n, 2000n], [0n, 1n, 0n], [333333333333333n, 666666666666667n, 0n]]);
    expect([offText('1001', '1000'), offText('0.99', '1'), offText('5', '5.000')]).toEqual(['+1', '-0.01', '']);
    expect(sheetNames(['모두', 'A/B', 'a b', '', '가'.repeat(40)])).toEqual(['모두', 'A B', 'a b (2)', 'Sheet', '가'.repeat(31)]);
  });
});

/** 방 둘(4,000 × 3,000과 6,000 × 3,000)과 그 사이의 벽 200, 바깥벽 200. 왼쪽 벽의 겉이 x = 0 */
function house(): PlanDoc {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  d.layer('벽체');
  for (const r of [[0, 0, 10600, 3400], [200, 200, 4200, 3200], [4400, 200, 10400, 3200]] as const) d.rect([...r]);
  d.layer('글');
  for (const [t, x] of [['거실', 2200], ['안방', 7400]] as const) d.text(t, x, 1700, { h: 200, align: 1 });
  return d;
}
const zone = (d: PlanDoc, name: string, r: [number, number, number, number]): ZoneDef => ({ name, h: d.layer('구역').rect(r), pts: [] });
async function open(d: PlanDoc, zones: Partial<ZoneCfg>, more: object = {}): Promise<BillQty> {
  const { st, app } = planApp(d);
  Object.assign(app, { ensureScene: async () => {} });
  wallsOf(app, st).set({ tall: 2500, door: 2000, window: 1000 });
  const q = coatFor(app, st);
  const c = q.add('방수', { how: 'area', plies: 1, t: null, per: null, waste: 0, laps: false });
  for (const g of q.groups()) q.setPut(c.id, g.key, { floor: true });
  const b = new BillQty(app, st);
  await b.load();
  b.set({ zones: { ...NO_ZONES, on: true, ...zones }, ...more });
  return b;
}
const by = (b: BillQty): unknown[] => b.zoned!.items.map((z) => [z.item.name, ...z.by]);

describe('내역서', () => {
  it('벽은 선에서, 방은 많이 든 구역으로 나누고, 더하면 나누기 전과 같다. 구역 밖과 걸친 수를 말한다', async () => {
    const d = house();
    // 구역의 선 x = 4,300은 칸막이벽의 가운데다. 오른쪽 구역은 9,300에서 끝난다
    const b = await open(d, { list: [zone(d, '101호', [-1000, -1000, 4300, 5000]), zone(d, '102호', [4300, -1000, 9300, 5000])] }, { own: { '200 mm · 벽체||m²': { one: '333' } } });
    // 벽의 넓이 = 벽 속의 넓이 ÷ 200 × 2.5. 왼쪽: 겉 4,300 × 3,400 − 12 m², 오른쪽: 5,000 × 3,400 − 4,900 × 3,000
    const [l, r, all] = [((4.3 * 3.4 - 12) / 0.2) * 2.5, ((5 * 3.4 - 4.9 * 3) / 0.2) * 2.5, ((10.6 * 3.4 - 30) / 0.2) * 2.5];
    expect(by(b)).toEqual([['200 mm · 벽체', l.toFixed(3), r.toFixed(3), (all - l - r).toFixed(3)], ['방수', '12.000', '18.000', null]]);
    expect([b.crossed, b.zoned!.cols.map((c) => c.name)]).toEqual([{ room: 1, wall: 3, line: 0, area: 0, spot: 0 }, ['101호', '102호', '구역 밖']]);
    // 금액: 75.5 × 333 = 25,141.5 → 25,142. 구역마다 끝맺으면 10,905.75 + 9,573.75 + 4,662
    expect([b.bill!.all, b.zoned!.all]).toEqual(['25142', ['10906', '9574', '4662']]);
    const sheet = b.sheet((w) => w);
    expect([sheet[0]!.slice(4, 9), sheet.slice(-3).map((x) => [x[0], x[1], x.at(-2)])]).toEqual([['101호', '102호', '구역 밖', '물량의 합', '할증(%)'], [['구역마다의 금액', '101호', '10,906'], ['구역마다의 금액', '102호', '9,574'], ['구역마다의 금액', '구역 밖', '4,662']]]);
    // 방도 자르면: 안방의 4,400 ~ 9,300이 102호다
    b.set({ zones: { ...b.cfg.zones, room: 'cut' } });
    expect(by(b)[1]).toEqual(['방수', '12.000', '14.700', '3.300']);
    // 구역 밖의 것을 몫으로 나누면 밖이 없다
    b.set({ zones: { ...b.cfg.zones, rest: 'share' } });
    expect([by(b)[1], b.zoned!.cols.length]).toEqual([['방수', '13.483', '16.517'], 2]);
  });
  it('엑셀은 모두 더한 장과 구역마다의 장이다. 더한 장은 구역의 장들을 더하는 식이고, 끝수를 맞춘 만큼은 식에 적힌다', async () => {
    const d = house();
    const b = await open(d, { list: [zone(d, '가/동', [-1000, -1000, 4300, 5000]), zone(d, "'나'동", [4300, -1000, 12000, 5000])] }, { places: 0, own: { '200 mm · 벽체||m²': { one: '333', waste: '3' } } });
    const book = b.book((w) => w);
    expect(book.map((s) => s.name)).toEqual(['모두', '가 동', "나'동"]);
    const f = (s: number, r: number, c: number): unknown => ((x) => (typeof x === 'string' ? x : [x!.v, x!.f]))(book[s]!.rows[r]![c]);
    // 벽 75.5 m² = 32.75 + 42.75. 수량 77.765 → 78 = 34 + 44(저마다 끝맺으면 33.73 → 34, 44.03 → 44)
    expect([f(0, 1, 4), f(0, 1, 6), f(1, 1, 4), f(1, 1, 6), f(2, 1, 6), f(0, 1, 8)]).toEqual([['75.500', "'가 동'!E2+'나''동'!E2"], ['78', "'가 동'!G2+'나''동'!G2"], ['32.750', undefined], ['34', 'ROUND(ROUND(E2*(100+F2)/100,9),0)'], ['44', 'ROUND(ROUND(E2*(100+F2)/100,9),0)'], [b.bill!.all, "'가 동'!I2+'나''동'!I2"]]);
  });
  it('둘레를 지우거나 이름이 없거나 겹치면 말하고, 구역으로 나누지 않는 물량은 따로 둔다', async () => {
    const d = house();
    d.layer('S-COL').rect([20000, 0, 20400, 400]);
    d.text('C1', 20200, 700, { h: 200, align: 1 });
    const [a, c] = [zone(d, '', [-1000, -1000, 4300, 5000]), zone(d, '나동', [3300, -1000, 12000, 5000])];
    const b = await open(d, { list: [a, c, { name: '다동', h: '', pts: [[0, 9000], [1000, 9000], [0, 9900]] }] });
    expect([b.zones[0]!.names.map((n) => [n.name, n.nameless]), b.overlaps]).toEqual([[['이름 없는 구역 1', true], ['나동', false], ['다동', false]], [{ a: '이름 없는 구역 1', b: '나동', area: 6 }]]);
    expect(b.zoned!.cols.map((x) => x.kind)).toContain('over');
    b.st.session.commit({ label: 'E', ops: [{ kind: 'remove', block: '*MODEL_SPACE', entity: b.st.doc.entityIndex.get(c.h)! } as never] });
    await b.load();
    expect([b.zones[0]!.lost.map((o) => [o.def.name, o.why]), by(b).at(-1)]).toEqual([[['나동', 'gone']], ['방수', '12.000', null, '18.000']]);
    // 벽 물량에 자리가 없는 품목은 「구역으로 나누지 않음」으로: 나눈 합에서 빠지지 않는다
    const coats = b.parts.find((p) => p.src === 'coat')!.takes;
    coats.forEach((t) => (t.on = () => [{ k: 'lost', id: 'x', v: 1 }]));
    b.set({ zones: { ...b.cfg.zones } });
    expect([by(b).at(-1), b.zoned!.whole, b.zoned!.lost]).toEqual([['방수', null, null, null, '30.000'], [], ['coat']]);
    coats.forEach((t) => delete t.on);
    b.set({ zones: { ...b.cfg.zones } });
    expect([by(b).at(-1), b.zoned!.cols.at(-1)!.kind, b.zoned!.whole, b.zoned!.lost]).toEqual([['방수', null, null, null, '30.000'], 'none', ['coat'], []]);
  });
  it('기운 부재는 참길이의 몫으로, 짝과 같은 층의 수와 이음의 몫까지 나눈다', async () => {
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    d.layer('철골').line(0, 0, 8000, 0);
    d.line(0, 3000, 6000, 3000);
    for (const [y, x] of [[200, 4000], [3200, 3000]] as const) d.text('H-400x200x8x13', x, y, { h: 200, align: 1, layer: '글' });
    const z = [zone(d, 'A', [-500, -500, 2000, 5000]), zone(d, 'B', [2000, -500, 9000, 5000])];
    const { st, app } = planApp(d);
    Object.assign(app, { ensureScene: async () => {} });
    const q = steelOf(app, st);
    q.own(q.read.members.find((m) => m.long < 7000)!, { rise: 8000 });
    q.set({ times: 2, extra: 5 });
    const b = new BillQty(app, st);
    b.set({ zones: { ...NO_ZONES, on: true, list: z } });
    await b.load();
    // 6 m가 10 m로: A에 2 + 10 × 2/6 = 5.333 m, B에 6 + 6.667 = 12.667 m. (18 m × 2) × 64.307 × 1.05
    const all = Number(b.zoned!.items[0]!.item.sum);
    expect(all).toBeCloseTo(36 * 64.307 * 1.05, 0);
    expect(b.zoned!.items[0]!.by.map(Number)).toEqual([(all * 16) / 54, (all * 38) / 54].map((v) => expect.closeTo(v, 2)));
  });
});

it('도면층의 닫힌 둘레를 모두 구역으로 넣고, 이름은 같은 도면층에 그 안에만 적힌 글이 하나일 때만 정한다', () => {
  const d = house();
  const poly = (pts: [number, number, number?][], closed: boolean): string => d.add({ type: 'LWPOLYLINE', ...packLw(pts.map(([x, y, bulge = 0]) => ({ x, y, bulge, startWidth: 0, endWidth: 0 }))), closed, plinegen: false, constantWidth: 0, elevation: 0 });
  d.layer('공구');
  const list = [d.rect([0, 0, 4000, 3000]), d.rect([5000, 0, 9000, 3000]), d.rect([20000, 0, 40000, 20000]), d.rect([25000, 5000, 30000, 9000]), poly([[0, 9000], [1000, 9000], [1000, 9900]], false), d.add({ type: 'CIRCLE', center: { x: -9000, y: 0, z: 0 }, radius: 1000 })];
  for (const [t, x, y] of [['1공구', 2000, 300], ['2공구', 7000, 300], ['예비', 7000, 2600], ['대지', 21000, 1000], ['본동', 27000, 7000]] as const) d.text(t, x, y, { h: 200, align: 1, layer: '공구' });
  const { st, app } = planApp(d);
  const own = zoneLayers(st).find((l) => l.layer === '공구')!;
  const got = zonesFrom(app, st, list, []);
  // 거실은 다른 도면층의 글이라 이름이 아니다
  expect([own.handles.length, got.open, got.add.map((z) => z.name)]).toEqual([5, 1, ['1공구', '', '대지', '본동', '']]);
  expect(zonesFrom(app, st, list.slice(0, 2), got.add).add).toEqual([]);
});

it('타원과 해치로 그린 둘레도 구역이 되고, 반만 돈 타원은 열린 것이다', () => {
  const d = new PlanDoc();
  const ellipse = (endParam: number): string => d.add({ type: 'ELLIPSE', center: { x: 5000, y: 3000, z: 0 }, majorAxis: { x: 4000, y: 1000, z: 0 }, ratio: 0.4, startParam: 0, endParam });
  const hatch = d.add({ type: 'HATCH', patternName: 'ANSI31', solid: false, associative: false, hatchStyle: 0, patternType: 1, patternAngle: 0, patternScale: 30, patternDouble: false, elevation: 0, patternLines: [], pixelSize: 0, seedPoints: [], paths: [{ flags: 2, polyline: { closed: true, verts: Float64Array.from([0, 0, 0, 4000, 0, 1, 4000, 2000, 0, 0, 2000, 0]) }, edges: [] }] });
  const areas = [ellipse(2 * Math.PI), hatch, ellipse(Math.PI)].map((h) => ringsOf(d.doc, d.doc.entityIndex.get(h)!, 1)!.map((l) => Math.round(Math.abs(l.reduce((n, p, i) => n + p.x * l[(i + 1) % l.length]!.y - l[(i + 1) % l.length]!.x * p.y, 0)) / 2e4) / 100));
  // π × 4,123.1 × 1,649.2 = 21.36 m², 4 × 2 + 반원 1.57 = 9.57 m²
  expect(areas).toEqual([[21.36], [9.57], []]);
});

it('넣은 표에 구역을 적어 두고 그대로 읽는다. 바르지 않은 값은 버린다', () => {
  const zones: ZoneCfg = { on: true, list: [{ name: '101동', h: '2A', pts: [] }, { name: '', h: '', pts: [[0, 0], [1, 0], [0.5, 1]] }], room: 'cut', line: 'mid', over: 'first', rest: 'share' };
  const read = (v: object): ZoneCfg => readTableMark({ xdata: [tableMark(cfgOf(v))] } as never)!.zones;
  expect([read({ zones }), cfgOf({ zones: { on: 1, list: [{ name: 'x', pts: [[0, 0], [1, 'a']] }, 3], room: 'x' } }).zones]).toEqual([zones, NO_ZONES]);
});

it('판이 남기는 그림은 모두 화면이 부르는 목록에 있다: 818차의 내역서가 빠져, 도면을 고치거나 다른 도면으로 가도 판이 그대로였다', () => {
  const view = readFileSync(new URL('../src/app/view.ts', import.meta.url), 'utf8');
  const all = [...view.matchAll(/^ {2}(\w+): \(\(q: QuickPaint\) => void\) \| null;$/gm)].map((m) => m[1]!);
  const drawn = /const drawn = \[([^\]]+)\]/.exec(view)![1]!.split(',').map((x) => x.trim().slice(2));
  expect([all.length > 20, all.filter((x) => !drawn.includes(x))]).toEqual([true, []]);
});
