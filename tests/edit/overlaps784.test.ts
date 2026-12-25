/**
 * 784차: 한 줄 위에서 일부만 겹친 선 — 곳의 수와 두 번 든 길이와 겹친 객체들. 답은 손셈이거나 partplan.ts가 지은 표에서 바로 낸 것이다
 */
import { describe, expect, it } from 'vitest';
import type { Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { overkill } from '../../src/edit/geom/overkill';
import { doubled } from '../../src/edit/overlaps';
import { type Quantities, quantities } from '../../src/edit/quantity';
import { partPlan } from './partplan';
import { type Made, type Plan, type V3, arc, circle, docOf, ellipse, insert, line, mline, poly, poly3, rng, sheetOf } from './qtyplan';

const PI = Math.PI;
const P = { layer: '배관' };
const plan = (items: Made[], blocks: Plan['blocks'] = {}): Plan => ({ layers: { '0': {}, 배관: {}, 벽: {} }, blocks, items });
const count = (p: Plan): Promise<Quantities> => {
  const d = docOf(p);
  return quantities({ sheet: sheetOf(d), entities: d.blocks.get(MODEL_SPACE)!.entities });
};
const partsOf = async (items: Made[], blocks?: Plan['blocks']): Promise<[number, number, number[]]> => {
  const p = (await count(plan(items, blocks))).layers.find((l) => l.key === '배관')?.parts ?? { n: 0, len: 0, handles: [] };
  return [p.n, Number(p.len.toPrecision(8)), p.handles.map((h) => items.findIndex((m) => m.e.handle === h))];
};
/** 가로줄 위의 a ~ b */
const L = (a: number, b: number, y = 0): Made => line([a, y, 0], [b, y, 0], P);
const A = (a: number, b: number, r = 1): Made => arc([0, 0, 0], r, a, b, P);
const SQUARE = (x: number): Made => poly([[x, 0, 0], [x + 10, 0, 0], [x + 10, 10, 0], [x, 10, 0]], true, P);
const ROD = { B: { items: [line([0, 0, 0], [5, 0, 0])] } };
type Row = [string, Made[], number, number, number[], Plan['blocks']?];
const near = (v: number): number => Number(v.toPrecision(8));
const wrong = async (rows: Row[]): Promise<string[]> => {
  const out: string[] = [];
  for (const [name, items, n, len, who, blocks] of rows) {
    const got = JSON.stringify(await partsOf(items, blocks));
    const want = JSON.stringify([n, near(len), who]);
    if (got !== want) out.push(`${name}: ${got} (답 ${want})`);
  }
  return out;
};

describe('손셈한 겹친 자리', () => {
  it('곧은 선: 걸침 · 안에 든 것 · 셋이 겹침 · 폴리선의 토막 · 높이', async () => {
    expect(await wrong([
      ['둘이 걸침', [L(0, 10), L(6, 15)], 1, 4, [0, 1]],
      ['짧은 것이 안에', [L(0, 10), L(5, 3), L(20, 30)], 1, 2, [0, 1]],
      // 4~6은 둘, 6~10은 셋, 10~14는 둘
      ['셋이 겹침', [L(0, 10), L(4, 14), L(6, 20)], 2, 2 + 8 + 4, [0, 1, 2]],
      ['한 선 위의 두 곳', [L(0, 10), L(1, 3), L(5, 8)], 2, 5, [0, 1, 2]],
      ['이어 그린 둘 위에 하나', [L(0, 10), L(10, 20), L(5, 15)], 1, 10, [0, 1, 2]],
      ['꼭 같은 것은 빼고 센다', [L(0, 10), L(10, 0), L(6, 15)], 1, 4, [0, 2]],
      ['폴리선의 변 위에 그은 선', [SQUARE(0), line([10, 2, 0], [10, 7, 0], P), line([0, 10, 0], [0, 0, 0], P)], 2, 15, [0, 1, 2]],
      ['저를 되짚은 폴리선', [poly([[0, 0, 0], [10, 0, 0], [4, 0, 0]], false, P)], 1, 6, [0]],
      ['수직 배관', [line([1, 1, 0], [1, 1, 10], P), line([1, 1, 4], [1, 1, 20], P), line([1, 2, 4], [1, 2, 20], P)], 1, 6, [0, 1]],
      ['기울어 올라간 3D 폴리선', [line([0, 0, 0], [10, 20, 20], P), poly3([[5, 10, 10], [20, 40, 40], [20, 40, 0]], false, P)], 1, 15, [0, 1]],
      ['여섯 자리로 적은 비스듬한 선', [line([0, 0, 0], [100, 33.333333, 0], P), line([31.415926, 10.471975, 0], [271.828183, 90.609394, 0], P)], 1, Math.hypot(100 - 31.415926, 33.333333 - 10.471975), [0, 1]],
    ])).toEqual([]);
  });
  it('원과 호: 0도를 지나는 것, 엎은 것, 볼록한 토막, 원으로 적은 타원', async () => {
    expect(await wrong([
      ['반원과 반원', [A(0, PI, 2), A(PI / 2, 1.5 * PI, 2)], 1, PI, [0, 1]],
      ['원 위의 호', [circle([5, 5, 0], 3, P), arc([5, 5, 0], 3, 6, 7, P)], 1, 3, [0, 1]],
      ['두 끝에서 걸친 두 호', [A(0, 4), A(3, 2 * PI + 1)], 2, 2, [0, 1]],
      ['호 셋', [A(0, 3), A(1, 4), A(2, 5)], 2, 1 + 2 + 1, [0, 1, 2]],
      ['엎은 호', [A(0, 2, 2), arc([0, 0, 0], 2, PI - 1.5, PI, { ...P, up: [0, 0, -1] })], 1, 3, [0, 1]],
      ['볼록한 폴리선과 호', [poly([[2, 0, 1], [-2, 0, 0], [-9, 0, 0]], false, P), A(1, 5, 2)], 1, 2 * (PI - 1), [0, 1]],
      ['기운 평면의 호', [arc([3, 4, 5], 2, 0, 2, { ...P, up: [1, 1, 1.2] }), arc([3, 4, 5], 2, 1, 3, { ...P, up: [1, 1, 1.2] }), arc([3, 4, 5], 2, 1, 3, P)], 1, 2, [0, 1]],
      ['원과 원으로 적은 타원의 호', [circle([0, 0, 0], 5, P), ellipse([0, 0, 0], [5, 0, 0], 1, 1, 2, P)], 1, 5, [0, 1]],
    ])).toEqual([]);
  });
  it('겹치지 않은 것: 맞닿은 끝, 0.001 떨어진 나란한 선, 조금 꺾인 선, 높이 · 반지름 · 도면층이 다른 것, 여러 줄', async () => {
    const none = (name: string, ...items: Made[]): Row => [name, items, 0, 0, []];
    expect(await wrong([
      none('맞닿은 끝', L(0, 10), L(10, 15), A(0, 2, 30), A(2, 2 * PI, 30)),
      none('나란한 선', L(0, 10), L(3, 5, 0.001)),
      none('조금 꺾인 선', L(0, 1000), line([500, 0, 0], [1500, 0.01, 0], P)),
      none('높이가 다른 선', L(0, 10), line([3, 0, 1], [5, 0, 1], P)),
      none('반지름이 다른 호', circle([0, 0, 0], 5, P), A(1, 2, 5.001)),
      none('도면층이 다른 선', L(0, 10), line([3, 0, 0], [5, 0, 0], { layer: '벽' })),
      none('여러 줄', mline([[0, 0, 0], [40, 0, 0]], 2, P), mline([[10, 0, 0], [50, 0, 0]], 2, P)),
    ])).toEqual([]);
  });
  it('블록 안의 것은 놓인 자리로 견주고, 담은 맨 위 참조를 말한다', async () => {
    const off: V3 = [215_431_207.25, 451_882_013.5, 0];
    expect(await wrong([
      ['돌려 두 배로 놓은 블록과 밖의 선', [insert('B', { at: [100, 0, 0], rot: PI / 2, scale: [2, 2, 2] }, P), line([100, 4, 0], [100, 30, 0], P)], 1, 6, [0, 1], ROD],
      ['마주 본 거울 블록', [insert('B', {}, P), insert('B', { at: [8, 0, 0], scale: [-1, 1, 1] }, P)], 1, 2, [0, 1], ROD],
      ['다중 삽입의 이웃한 칸', [insert('B', { cols: 3, gap: [4, 0] }, P)], 2, 2, [0], ROD],
      ['블록 안에서 저희끼리', [insert('C', { at: off }, P)], 1, 1, [0], { C: { items: [L(0, 5), L(4, 9)].map((m) => ({ ...m, e: { ...m.e, layer: '0' } })) } }],
      ['가로만 늘린 원은 원이 아니다', [insert('C', { scale: [2, 1, 1] }, P), insert('D', { scale: [2, 1, 1] }, P)], 0, 0, [], { C: { items: [circle([0, 0, 0], 5)] }, D: { items: [arc([0, 0, 0], 5, 0, 1)] } }],
    ])).toEqual([]);
  });
});

it('구간의 겹: 원에서는 한 바퀴를 돌아 이어진 자리가 한 곳이고, 온 바퀴끼리는 겹마다 한 곳이다', () => {
  const of = (spans: [number, number][], ring = 0) => doubled(spans.map(([a, b], shape) => ({ a, b, side: 0, shape })), 0.01, ring);
  expect([
    of([[0, 10], [6, 15], [20, 21]]),
    of([[8, 13], [9, 12]], 10),
    of([[0, 10], [0, 10], [5, 15]], 10),
    of([[0, 6], [5, 11]], 10),
    of([[0, 10], [3, 4], [6, 6.005]], 10),
  ]).toEqual([
    { n: 1, len: 4, twice: [true, true, false] },
    { n: 1, len: 3, twice: [true, true] },
    { n: 2, len: 20, twice: [true, true, true] },
    { n: 2, len: 2, twice: [true, true] },
    { n: 1, len: 1, twice: [true, true, false] },
  ]);
});

it('지은 도면: 곳과 길이와 객체가 눈금으로 센 답과 같다. 나란한 선이 많아 나무에서 찾는 길에서도 같다', async () => {
  const bad: string[] = [];
  const ways = new Map<string, number>();
  let places = 0;
  for (const [seed, crowd] of [[2000, 0], [2003, 0], [2011, 0], [2025, 0], [3001, 60], [3004, 60]] as const) {
    const { plan: p, parts } = partPlan(seed, ways, crowd);
    const q = await count(p);
    for (const [layer, w] of parts) {
      const { parts: g, twins } = q.layers.find((l) => l.key === layer)!;
      places += w.n;
      const same = g.n === w.n && Math.abs(g.len - w.len) <= 1e-6 * Math.max(1, w.len) && twins.n === w.twins && JSON.stringify([...g.handles].sort()) === JSON.stringify([...w.owners].sort());
      if (!same) bad.push(`${seed} ${layer}: ${g.n} ${g.len} ${twins.n} (답 ${w.n} ${w.len} ${w.twins})`);
    }
  }
  expect(bad).toEqual([]);
  expect([places > 60, ways.size > 25]).toEqual([true, true]);
});

it('OVERKILL이 줄이는 길이와 같다: 겹친 만큼만 두 번 들었다고 한다', async () => {
  const r = rng(7);
  const int = (n: number): number => Math.floor(r() * n);
  const items: Made[] = [L(3, 8, 2), L(8, 3, 2)];
  for (let i = 0; i < 40; i++) {
    const [a, b, y] = [int(12), 1 + int(5), int(4)];
    items.push(i % 4 === 3 ? arc([50, 50, 0], 5 + y, a * 0.3, a * 0.3 + b * 0.2, P) : i % 2 ? L(a, a + b, y) : line([y, a, 0], [y, a + b, 0], P));
  }
  const { result } = overkill(items.map((m) => m.e));
  const gone = new Set([...(result.remove ?? []), ...(result.replace ?? []).map((e) => e.handle)]);
  const after = [...items.map((m) => m.e).filter((e) => !gone.has(e.handle)), ...(result.replace ?? []), ...(result.add ?? [])];
  const lengthOf = async (l: Entity[]): Promise<number> => (await count(plan(l.map((e) => ({ e }))))).layers[0]!.groups.reduce((s, g) => s + g.len, 0);
  const { twins, parts } = (await count(plan(items))).layers[0]!;
  expect(twins.len + parts.len).toBeCloseTo((await lengthOf(items.map((m) => m.e))) - (await lengthOf(after)), 6);
  expect([twins.n > 0, parts.n > 5]).toEqual([true, true]);
});

it('한 줄에 겹겹이 쌓여도 견주는 짝이 곱으로 늘지 않고, 쉬는 자리에서 던지면 그만둔다', async () => {
  const d = docOf(plan(Array.from({ length: 1500 }, (_, i) => L(0, 100 + i))));
  const entities = d.blocks.get(MODEL_SPACE)!.entities;
  let rests = 0;
  const q = await quantities({ sheet: sheetOf(d), entities, rest: () => Promise.resolve(rests++) });
  // 짝을 모두 보면 1500 × 1500 ÷ 2 ÷ 4000번을 더 쉰다
  expect([q.layers[0]!.parts.n, rests < 200]).toEqual([1499, true]);
  const stop = rests - 5;
  rests = 0;
  await expect(quantities({ sheet: sheetOf(d), entities, rest: () => (++rests > stop ? Promise.reject(new Error('그만')) : Promise.resolve()) })).rejects.toThrow('그만');
});
