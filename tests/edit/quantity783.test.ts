/**
 * 783차: 도면층마다의 물량 — 도면층 · 색 · 선종류마다의 선 길이와 해치 넓이, 블록의 개수, 꼭 같은 자리에 두 번 그린 것.
 * 답은 손셈이거나 qtyplan.ts가 하나하나 펼쳐 잰 것이다(앱의 길이 셈을 쓰지 않는다)
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, Entity, MLineEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { type Quantities, quantities } from '../../src/edit/quantity';
import { type Made, type Plan, type V3, answer, arc, circle, differ, docOf, ellipse, hatch, insert, line, mline, poly, poly3, randomPlan, sheetOf, spline, told, twinPlan, word } from './qtyplan';

const PI = Math.PI;
const count = (d: CadDocument, twinsMax?: number): Promise<Quantities> => quantities({ sheet: sheetOf(d), entities: d.blocks.get(MODEL_SPACE)!.entities, ...(twinsMax === undefined ? {} : { twinsMax }) });
const plan = (items: Made[], blocks: Plan['blocks'] = {}, layers: Plan['layers'] = {}): Plan => ({ layers: { '0': {}, 배관: { color: { aci: 1 } }, 벽: { color: { aci: 3 }, linetype: 'HIDDEN' }, 꺼짐: { off: true }, 동결: { frozen: true }, ...layers }, blocks, items });
const near = (v: number): number => Number(v.toPrecision(10));
const sums = async (items: Made[], blocks?: Plan['blocks']) => {
  const q = await count(docOf(plan(items, blocks)));
  return Object.fromEntries(q.layers.map((l) => [l.key, [l.groups.reduce((s, g) => s + g.n, 0), near(l.groups.reduce((s, g) => s + g.len, 0)), l.groups.reduce((s, g) => s + g.hn, 0), near(l.groups.reduce((s, g) => s + g.area, 0))]]));
};
const P = { layer: '배관' };
const DOWN: V3 = [0, 0, -1];

describe('손셈한 길이와 넓이', () => {
  const ways: [string, Made[], Plan['blocks'], number][] = [
    ['선 3-4-5', [line([0, 0, 0], [3, 4, 0], P)], {}, 5],
    ['높이가 다른 선', [line([0, 0, 0], [2, 3, 6], P)], {}, 7],
    ['원과 반원', [circle([5, 5, 0], 2, P), arc([0, 0, 0], 2, 0, PI, P)], {}, 6 * PI],
    ['0도를 지나는 호', [arc([0, 0, 0], 3, 1.5 * PI, PI / 2, P)], {}, 3 * PI],
    ['돌출 −Z의 호', [arc([0, 0, 0], 3, 0, PI / 2, { ...P, up: DOWN })], {}, 1.5 * PI],
    ['볼록도 1은 반원', [poly([[0, 0, 1], [10, 0, 0], [10, 7, 0]], false, P)], {}, 5 * PI + 7],
    ['닫힌 폴리선은 닫는 변까지', [poly([[0, 0, 0], [3, 0, 0], [3, 4, 0]], true, P)], {}, 12],
    ['폭이 있는 폴리선은 가운데 줄', [poly([[0, 0, 0], [30, 0, 0]], false, { ...P, width: 4 })], {}, 30],
    ['닫힌 3D 폴리선', [poly3([[0, 0, 0], [0, 0, 5], [0, 12, 0]], true, P)], {}, 5 + 13 + 12],
    ['온 타원으로 적은 원', [ellipse([0, 0, 0], [0, 4, 0], 1, 0, 2 * PI, P)], {}, 8 * PI],
    ['곧은 스플라인', [spline([[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0]], P)], {}, 3],
    ['여러 줄은 지나간 길 하나', [mline([[0, 0, 0], [40, 0, 0], [40, 30, 0]], 2, P)], {}, 70],
    ['두 배 블록', [insert('B', { scale: [2, 2, 2] }, P)], { B: { items: [line([0, 0, 0], [5, 0, 0]), circle([0, 0, 0], 1)] } }, 10 + 4 * PI],
    ['거울 블록', [insert('B', { scale: [-1, 1, 1], rot: 1 }, P)], { B: { items: [line([0, 0, 0], [5, 0, 0])] } }, 5],
    ['가로만 세 배', [insert('B', { scale: [3, 1, 1] }, P)], { B: { items: [line([0, 0, 0], [1, 4, 0]), line([0, 0, 0], [0, 2, 0])] } }, 7],
    ['세 배 블록 안의 두 배 블록', [insert('A', { scale: [3, 3, 3] }, P)], { A: { items: [insert('B', { scale: [2, 2, 2] })] }, B: { items: [line([0, 0, 0], [1, 0, 0])] } }, 6],
    ['돌려 놓은 뒤 가로만 두 배', [insert('A', { scale: [2, 1, 1] }, P)], { A: { items: [insert('B', { rot: PI / 2 })] }, B: { items: [line([0, 0, 0], [5, 0, 0]), line([0, 0, 0], [0, 5, 0])] } }, 15],
    ['다중 삽입 2 × 3', [insert('B', { rows: 2, cols: 3, gap: [10, 10] }, P)], { B: { items: [line([0, 0, 0], [5, 0, 0])] } }, 30],
    ['배열(이름 없는 블록)', [insert('*U1', {}, P)], { '*U1': { items: [0, 1, 2, 3].map((i) => insert('B', { at: [i * 9, 0, 0] })) }, B: { items: [line([0, 0, 0], [5, 0, 0])] } }, 20],
    ['엎은 참조', [insert('B', { at: [7, 0, 0] }, { ...P, up: DOWN })], { B: { items: [line([0, 0, 0], [5, 0, 0])] } }, 5],
  ];
  it('선 스무 가지', async () => {
    const got: [string, number][] = [];
    for (const [name, items, blocks] of ways) got.push([name, (await sums(items, blocks)).배관?.[1] ?? 0]);
    expect(got).toEqual(ways.map(([name, , , v]) => [name, near(v)]));
  });
  it('해치: 구멍은 빼고, 놓인 배율만큼 늘어난다', async () => {
    const ring = (w: number, h: number, o = 0): V3[] => [[o, o, 0], [o + w, o, 0], [o + w, o + h, 0], [o, o + h, 0]];
    const B = { B: { items: [hatch([ring(4, 5)], 20)] } };
    const all = [
      await sums([hatch([ring(30, 20), ring(10, 5, 5)], 550, P)]),
      await sums([hatch([[[-3, 0, 1], [3, 0, 1]]], 9 * PI, { ...P, up: DOWN })]),
      await sums([insert('B', { scale: [3, 3, 3] }, P)], B),
      await sums([insert('B', { scale: [-3, 0.5, 1], rot: 2 }, P)], B),
    ];
    expect(all.map((s) => s.배관!.slice(2))).toEqual([[1, 550], [1, near(9 * PI)], [1, 180], [1, 30]]);
  });
  it('여러 줄에서 모든 선이 함께 끊긴 곳만 뺀다', async () => {
    const cut = (both: boolean): Made => {
      const m = mline([[0, 0, 0], [40, 0, 0]], 2, P);
      const v = (m.e as MLineEntity).vertices[0]!;
      // 10에서 15까지 끊김
      v.elements.forEach((el, k) => (el.params = [el.params[0]!, 0, ...(both || !k ? [10, 15] : [])]));
      return m;
    };
    expect([(await sums([cut(true)])).배관![1], (await sums([cut(false)])).배관![1]]).toEqual([35, 40]);
  });
});

describe('도면층 · 색 · 선종류', () => {
  it('블록 안의 도면층 0과 ByBlock은 참조를 따르고, 다른 도면층은 제 것을 지킨다', async () => {
    const B = { B: { items: [line([0, 0, 0], [1, 0, 0]), line([0, 0, 0], [2, 0, 0], { color: { aci: 0 }, linetype: 'ByBlock' }), line([0, 0, 0], [3, 0, 0], { layer: '벽' }), line([0, 0, 0], [4, 0, 0], { layer: '벽', color: { aci: 0 } })] } };
    const q = await count(docOf(plan([insert('B', {}, { ...P, color: { aci: 5 }, linetype: 'CENTER' }), line([0, 0, 0], [9, 0, 0], { ...P, color: { aci: 0 } })], B)));
    expect(q.layers.map((l) => [l.key, l.groups.map((g) => [g.color, g.ltype, g.len, g.inLen]), l.blocks.map((b) => [b.name, b.n])])).toEqual([
      ['배관', [['aci:7', 'CONTINUOUS', 9, 0], ['aci:5', 'CENTER', 2, 2], ['aci:1', 'CONTINUOUS', 1, 1]], [['B', 1]]],
      ['벽', [['aci:5', 'HIDDEN', 4, 4], ['aci:3', 'HIDDEN', 3, 3]], []],
    ]);
  });
  it('꺼진 도면층의 참조는 도면층 0만, 동결한 참조는 통째로 빠지고 그 수를 말한다', async () => {
    const B = { B: { items: [line([0, 0, 0], [1, 0, 0]), line([0, 0, 0], [3, 0, 0], P)] } };
    const q = await count(docOf(plan([insert('B', {}, { layer: '꺼짐' }), insert('B', {}, { layer: '동결' }), line([0, 0, 0], [1, 0, 0], { layer: '동결' }), word(), word(P)], B)));
    expect([q.layers.map((l) => [l.key, l.groups[0]!.len, l.blocks.length]), [...q.off], [...q.skipped]]).toEqual([[['배관', 3, 0]], [['꺼짐', 2], ['동결', 2]], [['TEXT', 2]]]);
  });
  it('저를 품은 블록에서도 끝나고, 겹겹이 든 블록은 펼치지 않고 곱한다', async () => {
    const blocks: Plan['blocks'] = { L0: { items: [line([0, 0, 0], [1, 0, 0])] } };
    for (let i = 1; i < 12; i++) blocks[`L${i}`] = { items: Array.from({ length: 10 }, () => insert(`L${i - 1}`)) };
    blocks.저 = { items: [line([0, 0, 0], [1, 0, 0], P), insert('저')] };
    const q = await count(docOf(plan([insert('L11'), insert('저')], blocks)));
    expect([q.deep, q.layers.map((l) => [l.key, l.groups[0]!.n, l.groups[0]!.len])]).toEqual([false, [['0', 1e11, 1e11], ['배관', 1, 1]]]);
  });
});

describe('겹친 것', () => {
  const twins = async (items: Made[], blocks?: Plan['blocks'], max?: number) => {
    const q = await count(docOf(plan(items, blocks)), max);
    return q.layers.filter((l) => l.twins.n || l.twins.hn || l.twins.bn).map(({ key, twins: t }) => [key, t.n, near(t.len), t.hn, near(t.area), t.bn, t.handles.length]);
  };
  const box: V3[] = [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0]];
  it('거꾸로 그은 선, 시작점이 다른 닫힌 폴리선, 엎어 적은 원, 마디 하나인 폴리선', async () => {
    const got = [
      await twins([line([0, 0, 0], [3, 4, 0], P), line([3, 4, 0], [0, 0, 0], P)]),
      await twins([poly(box, true, P), poly([box[2]!, box[1]!, box[0]!, box[3]!], true, P)]),
      await twins([circle([5, 0, 0], 2, P), circle([-5, 0, 0], 2, { ...P, up: DOWN }), ellipse([5, 0, 0], [0, 2, 0], 1, 0, 2 * PI, P)]),
      await twins([line([0, 0, 0], [3, 4, 0], P), poly([[3, 4, 0], [0, 0, 0]], false, P)]),
      await twins([arc([0, 0, 0], 2, 0, PI, P), poly([[2, 0, 1], [-2, 0, 0]], false, P)]),
    ];
    expect(got).toEqual([[['배관', 1, 5, 0, 0, 0, 1]], [['배관', 1, 14, 0, 0, 0, 1]], [['배관', 2, near(8 * PI), 0, 0, 0, 2]], [['배관', 1, 5, 0, 0, 0, 1]], [['배관', 1, near(2 * PI), 0, 0, 0, 1]]]);
  });
  it('조금이라도 다르거나 도면층이 다르면 겹친 것이 아니다', async () => {
    const a: V3 = [1000, 0, 0];
    const b: V3 = [3000, 40, 0];
    expect(await twins([line(a, b, P), line(a, [3000, 40.001, 0], P), line(a, [2999, 39.98, 0], P), line(a, b, { layer: '벽' }), line([1000, 0, 5], [3000, 40, 5], P), circle(a, 5, P), circle(a, 5.001, P), arc(a, 5, 0, PI, P), arc(a, 5, PI, 0, P), ellipse(a, [9, 3, 0], 0.5, 0, 2 * PI, P), ellipse(a, [9, -3, 0], 0.5, 0, 2 * PI, P)])).toEqual([]);
  });
  it('블록을 두 번 놓은 것과, 블록을 분해해 그 위에 둔 것. 펼칠 것이 많으면 맨 위에서만 찾고 그렇다고 한다', async () => {
    const B = { B: { items: [line([0, 0, 0], [5, 0, 0]), hatch([box], 12)] } };
    const items = [insert('B', { at: [100, 7, 0], rot: 0.3, scale: [2, 2, 2] }, P), insert('B', { at: [100, 7, 0], rot: 0.3, scale: [2, 2, 2] }, P), line([100, 7, 0], [100 + 10 * Math.cos(0.3), 7 + 10 * Math.sin(0.3), 0], P)];
    expect([await twins(items, B), await twins(items, B, 2)]).toEqual([[['배관', 2, 20, 1, 48, 1, 2]], [['배관', 0, 0, 0, 0, 1, 1]]]);
  });
  it('다른 길로 같은 자리에 온 것도 찾는다: 원점에서 먼 데에 그린 블록, 안에서 돌려 늘리고 밖에서 되돌린 블록, 꼭짓점이 많은 폴리선', async () => {
    const wave = Array.from({ length: 40 }, (_, i): V3 => [i * 1.37, 9 * Math.sin(i), i % 3 ? 0 : 0.2]);
    const [c, s] = [Math.cos(0.7), Math.sin(0.7)];
    const FAR: V3 = [5e6, 3e6, 0];
    const there = wave.map(([x, y, b]): V3 => [40 + 25.4 * (x * c - y * s), 60 + 25.4 * (x * s + y * c), b]);
    const blocks: Plan['blocks'] = { W: { items: [poly(wave, true)] }, M: { base: FAR, items: [poly(wave.map(([x, y, b]): V3 => [x + FAR[0], y + FAR[1], b]), true)] }, N: { items: [insert('W', { scale: [3, 3, 3], rot: 2 })] } };
    const at: V3 = [40, 60, 0];
    const out = await twins([poly(there, true, P), insert('W', { at, rot: 0.7, scale: [25.4, 25.4, 25.4] }, P), insert('M', { at, rot: 0.7, scale: [25.4, 25.4, 25.4] }, P), insert('N', { at, rot: 0.7 - 2, scale: [25.4 / 3, 25.4 / 3, 25.4 / 3] }, P)], blocks);
    // 겹친 블록은 W 하나(N 안의 것)
    expect(out.map(([k, n, , , , b]) => [k, n, b])).toEqual([['배관', 3, 1]]);
  });
  it('원점에서 먼 데서도 0.001 비킨 것, 엇갈려 기운 원, 끝과 가운데만 같은 타원호, 폭이 다른 여러 줄은 겹친 것이 아니다', async () => {
    const [x, y] = [215_431_207.25, 451_882_013.5];
    const line2 = (dy: number): Made => line([x, y + dy, 0], [x + 900, y + dy + 40, 0], P);
    expect(await twins([line2(0), line2(0.001), insert('B', { at: [x, y, 0] }, P), insert('B', { at: [x + 0.001, y, 0] }, P)], { B: { items: [line([0, 0, 0], [5, 0, 0]), hatch([box], 12)] } })).toEqual([]);
    expect(await twins([circle([0, 0, 0], 5, { ...P, up: [0, 0.6, 0.8] }), circle([0, 0, 0], 5, { ...P, up: [0, -0.6, 0.8] })])).toEqual([]);
    // 반지름 5인 반원과 같은 끝 · 같은 꼭대기를 지나는, 폭이 다른 타원의 호
    const wide = Math.acos(0.5);
    const [a, b] = [5 / Math.sin(wide), 5 / (1 - Math.cos(wide))];
    expect(await twins([arc([0, 0, 0], 5, 0, PI, P), ellipse([0, 5 - b, 0], [0, b, 0], a / b, 2 * PI - wide, wide, P)])).toEqual([]);
    expect(await twins([mline([[0, 0, 0], [40, 0, 0]], 2, P), mline([[0, 0, 0], [40, 0, 0]], 3, P)])).toEqual([]);
    // 원으로 적은 타원의 호는 그 호와 같다
    expect(await twins([arc([0, 0, 0], 5, 0.3, 2, P), ellipse([0, 0, 0], [5, 0, 0], 1, 0.3, 2, P)])).toEqual([['배관', 1, 8.5, 0, 0, 0, 1]]);
  });
  it('측량 좌표의 돌려 놓은 블록에서도 찾고, 이웃한 것은 가린다', async () => {
    const at: V3 = [215_431_207.25, 451_882_013.5, 0];
    const B = { B: { base: [3, 1, 0] as V3, items: [poly([[0, 0, 0.3], [700, 10, 0], [650, 400, -0.2]], true)] } };
    expect(await twins([insert('B', { at, rot: 1.1 }, P), insert('B', { at, rot: 1.1 + 2 * PI }, P), insert('B', { at: [at[0] + 1, at[1], 0], rot: 1.1 }, P)], B)).toMatchObject([['배관', 1, expect.any(Number), 0, 0, 1, 1]]);
  });
});

it('무작위 도면: 펼쳐 잰 답과 줄마다 같고, 정의를 한 번만 셈한 것이 펼친 것과 같다', async () => {
  const bad: string[] = [];
  let seen = 0;
  const ways = new Map<string, number>();
  for (const seed of [3, 7, 162, 170, 176, 196]) {
    const p = randomPlan(seed, ways);
    const a = answer(p);
    seen += a.seen;
    for (const d of differ(a, told(await count(docOf(p))))) bad.push(`${seed}: ${d}`);
  }
  expect(bad).toEqual([]);
  expect([seen > 200, ways.size > 25]).toEqual([true, true]);
});

it('무작위로 겹친 것: 분해한 사본 · 되돌려 놓은 블록은 모두 찾고, 0.0001만 비킨 것은 하나도 겹쳤다고 하지 않는다', async () => {
  const bad: string[] = [];
  let [found, close, vague] = [0, 0, 0];
  for (const seed of [80005, 80028, 80033, 80049, 80070, 80082, 80148, 80267]) {
    const p = twinPlan(seed, new Map());
    const a = answer(p);
    found += [...a.twins.values()].reduce((n, t) => n + t[0] + t[2], 0);
    close += a.close;
    vague += a.vague;
    for (const d of differ(a, told(await count(docOf(p))))) bad.push(`${seed}: ${d}`);
  }
  expect(bad).toEqual([]);
  // 가까이 비킨 짝도 넉넉히 보았고, 자가 가릴 수 없는 짝은 없다
  expect([found > 40, close > 20, vague]).toEqual([true, true, 0]);
});

it('쉬는 자리에서 던지면 그만두고, 객체를 고치지 않는다', async () => {
  const d = docOf(plan(Array.from({ length: 200 }, (_, i): Made => line([0, i, 0], [9, i, 0]))));
  const before = JSON.stringify(d.blocks.get(MODEL_SPACE)!.entities as Entity[]);
  await expect(quantities({ sheet: sheetOf(d), entities: d.blocks.get(MODEL_SPACE)!.entities, rest: () => Promise.reject(new Error('그만')) })).rejects.toThrow('그만');
  expect(JSON.stringify(d.blocks.get(MODEL_SPACE)!.entities)).toBe(before);
});
