/**
 * 784차 검토: 이웃한 닫힌 도형이 맞댄 변은 두 번 든 것이 아니다. 안쪽이 왼쪽인 도형과 오른쪽인 도형이 한 자리에 다 있으면 그 둘은 이웃이라 하나를 봐준다.
 * 답은 손셈이거나 tileplan.ts가 모눈의 칸에서 바로 낸 것이다
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE } from '../../src/core/model';
import { type Quantities, quantities } from '../../src/edit/quantity';
import { type Made, type Plan, type V3, arc, circle, docOf, insert, line, poly, poly3, sheetOf } from './qtyplan';
import { tilePlan } from './tileplan';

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

describe('이웃한 닫힌 도형(784차 검토)', () => {
  /** 네모 [x, x + w] × [y, y + h] */
  const rect = (x: number, y: number, w: number, h: number, l = P): Made => poly([[x, y, 0], [x + w, y, 0], [x + w, y + h, 0], [x, y + h, 0]], true, l);
  const shapes = (...vs: [number, number, number?][]): Made => poly(vs.map(([x, y, b]): V3 => [x, y, b ?? 0]), true, P);
  it('맞댄 변은 두 번 든 것이 아니고, 그 위에 덧그은 선과 같은 쪽에서 겹친 도형만 센다', async () => {
    const back = shapes([10, 0], [10, 10], [20, 10], [20, 0]);
    expect(await wrong([
      ['나란한 두 방', [rect(0, 0, 10, 10), rect(10, 0, 10, 10)], 0, 0, []],
      ['시계 방향으로 그린 옆방', [rect(0, 0, 10, 10), back], 0, 0, []],
      ['끝이 처음으로 돌아온 폴리선', [rect(0, 0, 10, 10), poly([[10, 0, 0], [20, 0, 0], [20, 10, 0], [10, 10, 0], [10, 0, 0]], false, P)], 0, 0, []],
      ['두 방과 그 위의 선', [rect(0, 0, 10, 10), rect(10, 0, 10, 10), line([10, 2, 0], [10, 7, 0], P)], 1, 5, [0, 1, 2]],
      ['높이가 다른 옆방', [rect(0, 0, 10, 10), rect(10, 3, 10, 20)], 0, 0, []],
      // 아랫변 8, 왼변 10
      ['같은 쪽에서 겹쳐 그린 두 방', [rect(0, 0, 10, 10), rect(0, 0, 8, 15)], 2, 8 + 10, [0, 1]],
      // 왼쪽 둘 가운데 하나만 이웃이다
      ['겹쳐 그린 두 방과 옆방', [rect(0, 0, 10, 10), rect(5, 0, 5, 5), rect(10, 0, 10, 10)], 2, 5 + 5, [0, 1, 2]],
      ['책상 셋과 멀리 있는 선', [rect(0, 0, 10, 10), rect(10, 0, 10, 10), rect(20, 0, 10, 10), L(-5, 5)], 1, 5, [0, 3]],
      ['거울로 뒤집은 블록 · 그대로 놓은 블록 · 돌려 놓은 블록', [insert('B', { at: [10, 0, 0], scale: [-1, 1, 1] }, P), insert('B', { at: [10, 0, 0] }, P), insert('B', { at: [30, 10, 0], rot: PI }, P)], 0, 0, [], { B: { items: [rect(0, 0, 10, 10, { layer: '0' })] } }],
      ['엎어 적은 옆방', [rect(0, 0, 10, 10), poly([[-10, 0, 0], [-20, 0, 0], [-20, 10, 0], [-10, 10, 0]], true, { ...P, up: [0, 0, -1] })], 0, 0, []],
      ['세워 그린 두 벽면', [poly3([[0, 0, 0], [10, 0, 0], [10, 0, 5], [0, 0, 5]], true, P), poly3([[10, 0, 0], [20, 0, 0], [20, 0, 5], [10, 0, 5]], true, P)], 0, 0, []],
    ])).toEqual([]);
  });
  it('호와 원: 원의 안과 밖이 이웃이다', async () => {
    // 원점의 반원판(오른쪽)과, 그것을 도려낸 판
    const half = shapes([0, -2, 1], [0, 2]);
    const cut = shapes([0, -2, 1], [0, 2], [0, 5], [9, 5], [9, -5], [0, -5]);
    expect(await wrong([
      ['반원판과 도려낸 판', [half, cut], 0, 0, []],
      ['원과 도려낸 판', [circle([0, 0, 0], 2, P), cut], 0, 0, []],
      ['원과 반원판은 같은 쪽이다', [circle([0, 0, 0], 2, P), half], 1, 2 * PI, [0, 1]],
      ['원과 도려낸 판과 덧그은 호', [circle([0, 0, 0], 2, P), cut, A(0, 1, 2)], 1, 2, [0, 1, 2]],
      ['블록에서 뒤집은 반원판', [insert('H', { scale: [-1, 1, 1] }, P), shapes([0, 2, 1], [0, -2], [0, -5], [-9, -5], [-9, 5], [0, 5])], 0, 0, [], { H: { items: [poly([[0, -2, 1], [0, 2, 0]], true)] } }],
    ])).toEqual([]);
  });
  it('안쪽을 한쪽으로 말할 수 없는 도형은 열린 선과 같고, 저를 건드리기만 한 것은 닫힌 도형이다', async () => {
    const right = rect(10, 0, 10, 10);
    expect(await wrong([
      ['나비넥타이와 이웃', [shapes([10, 0], [10, 10], [0, 0], [0, 10]), right], 1, 10, [0, 1]],
      ['꼭짓점에서 엇갈린 8자와 이웃', [shapes([5, 5], [0, 5], [0, 0], [5, 0], [5, 5], [5, 10], [10, 10], [10, 5]), rect(10, 5, 5, 5)], 1, 5, [0, 1]],
      ['같은 두 네모를 엇갈리지 않게 이은 것', [shapes([5, 5], [10, 5], [10, 10], [5, 10], [5, 5], [0, 5], [0, 0], [5, 0]), rect(10, 5, 5, 5)], 0, 0, []],
      ['두 번 돈 네모', [shapes([10, 0], [20, 0], [20, 10], [10, 10], [10, 0], [20, 0], [20, 10], [10, 10])], 4, 40, [0]],
      ['넓이가 없는 것과 이웃', [shapes([10, 0], [10, 10]), right], 2, 20, [0, 1]],
      // 구멍으로 이은 변(3)만 두 번 든다. 바깥 변은 이웃과 맞댄다
      ['구멍을 이은 판과 이웃', [shapes([0, 0], [3, 0], [3, 3], [3, 6], [6, 6], [6, 3], [3, 3], [3, 0], [10, 0], [10, 10], [0, 10]), right], 1, 3, [0]],
      // 삐져나간 4를 갔다 오고, 이웃의 아랫변도 거기를 지난다
      ['삐져나갔다 되돌아온 네모와 이웃', [shapes([0, 0], [14, 0], [10, 0], [10, 10], [0, 10]), right], 2, 2 * 4, [0, 1]],
    ])).toEqual([]);
  });
});

it('지은 도면: 닫힌 도형이 변을 맞댄 모눈에서도 칸의 양옆으로 센 답과 같다(784차 검토)', async () => {
  const bad: string[] = [];
  const ways = new Map<string, number>();
  for (const seed of [8000, 8003, 8007, 8012]) {
    const { plan: p, parts } = tilePlan(seed, ways);
    const q = await count(p);
    for (const [layer, w] of parts) {
      const { parts: g, twins } = q.layers.find((l) => l.key === layer)!;
      const same = g.n === w.n && Math.abs(g.len - w.len) <= 1e-6 * Math.max(1, w.len) && twins.n === w.twins && JSON.stringify([...g.handles].sort()) === JSON.stringify([...w.owners].sort());
      if (!same) bad.push(`${seed} ${layer}: ${g.n} ${g.len} ${twins.n} (답 ${w.n} ${w.len} ${w.twins})`);
    }
  }
  expect(bad).toEqual([]);
  expect([(ways.get('맞댄 변(겹 2)') ?? 0) > 30, (ways.get('맞댄 변(겹 3)') ?? 0) > 12, ways.size > 25]).toEqual([true, true, true]);
});
