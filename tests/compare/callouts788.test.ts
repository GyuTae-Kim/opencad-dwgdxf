/** 788차: 비교 화면의 번호 — 바뀐 것을 가리지 않고 바깥에 놓여 줄로 제 것을 가리키고, 자리가 없으면 묶고, 확대하면 갈라진다. 답은 놓은 자리에서 손으로 안다 */
import { describe, expect, it } from 'vitest';
import type { Entity } from '../../src/core/model';
import { type Item, covers, layoutCallouts, rangeText } from '../../src/edit/compare/callouts';
import { type Figure, figureOf } from '../../src/edit/compare/figures';
import type { Box } from '../../src/edit/compare/sets';
import { TRIANGLE, placeTags, takenBy } from '../../src/edit/compare/tags';
import { line } from './make';

const VIEW: Box = { minX: 0, minY: 0, maxX: 800, maxY: 500 };
const size = (t: string) => ({ w: t.length * 6 + 10, h: 18 });
const solid = (x: number, y: number, w = 20, h = 14): Figure => ({ box: { minX: x, minY: y, maxX: x + w, maxY: y + h }, line: null });
const stroke = (...line: number[]): Figure => ({ box: { minX: Math.min(line[0]!, line[2]!), minY: Math.min(line[1]!, line[3]!), maxX: Math.max(line[0]!, line[2]!), maxY: Math.max(line[1]!, line[3]!) }, line });
const meet = (a: Box, b: Box): boolean => a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
/** 지킬 것을 어긴 번호들 */
const broken = (items: Item[], got: ReturnType<typeof layoutCallouts>, avoid: Box[] = []): string[] =>
  got.list.flatMap((c, i) => {
    const e = c.link[1];
    const own = items.filter((x) => c.nos.includes(x.no)).flatMap((x) => x.figs);
    const dot = { minX: e.x - 0.01, minY: e.y - 0.01, maxX: e.x + 0.01, maxY: e.y + 0.01 };
    const why = [items.some((x) => x.figs.some((f) => covers(c.box, f))) && '바뀐 것을 가림', avoid.some((b) => meet(b, c.box)) && '판과 겹침', got.list.slice(i + 1).some((q) => meet(q.box, c.box)) && '번호끼리 겹침', !own.some((f) => covers(dot, f)) && '줄이 닿지 않음', !(c.box.minX >= 0 && c.box.minY >= 0 && c.box.maxX <= 800 && c.box.maxY <= 500) && '화면 밖'].filter(Boolean);
    const [a, b] = c.link;
    const side = (p: typeof a, q: typeof a, r: typeof a): number => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    if (got.list.slice(i + 1).some(({ link: [p, q] }) => side(a, b, p) * side(a, b, q) < 0 && side(p, q, a) * side(p, q, b) < 0)) why.push('줄이 엇갈림');
    return why.map((w) => `${c.text} ${w}`);
  });
/** 열씩 줄지은 의자 서른. k배로 확대하면 사이가 벌어진다 */
const chairs = (k: number, on = 0): Item[] => Array.from({ length: 30 }, (_, i) => ({ no: i + 1, on: i + 1 === on, figs: [solid(60 + (i % 10) * 7 * k, 60 + Math.floor(i / 10) * 7 * k, 3 * k, 3 * k)] }));

describe('788차: 화면의 번호', () => {
  it('이어진 번호는 줄여 적고, 여러 군데서 끊기면 처음과 끝과 수를 적는다', () => {
    expect([[7], [12, 13, 14, 15, 16, 17], [3, 4], [1, 2, 3, 9], [1, 3, 5, 7, 20]].map(rangeText)).toEqual(['7', '12 ~ 17', '3 · 4', '1 ~ 3 · 9', '1 ~ 20 (5)']);
  });

  it('비스듬한 선의 빈 귀는 쓰고 선은 가리지 않는다. 판을 비키고 판에 가린 것에는 붙지 않는다', () => {
    const panel: Box = { minX: 520, minY: 0, maxX: 800, maxY: 500 };
    const items: Item[] = [{ no: 1, figs: [stroke(100, 100, 400, 300)] }, { no: 2, figs: [solid(480, 200, 38, 30)] }, { no: 3, figs: [solid(600, 200)] }, { no: 4, figs: [stroke(300, 400, 790, 400)] }];
    const got = layoutCallouts(items, VIEW, [panel], size);
    expect([broken(items, got, [panel]), got.list.map((c) => c.text).sort(), got.aside]).toEqual([[], ['1', '2', '4'], []]);
    const one = got.list.find((c) => c.text === '1')!;
    expect([meet(one.box, items[0]!.figs[0]!.box), one.round]).toEqual([true, null]);
  });

  it('바뀐 것이 몰리면 묶어 적고 확대하면 갈라진다. 모두 꼭 한 번씩 들고, 고른 것은 묶지 않는다', () => {
    const at = (k: number, on = 0) => {
      const items = chairs(k, on);
      const got = layoutCallouts(items, VIEW, [], size);
      return { bad: broken(items, got), nos: got.list.flatMap((c) => c.nos).sort((a, b) => a - b).join(), many: got.list.filter((c) => c.nos.length > 1).length, aside: got.aside, own: got.list.filter((c) => c.on).map((c) => c.text) };
    };
    const [far, near] = [at(1, 15), at(10)];
    const all = Array.from({ length: 30 }, (_, i) => i + 1).join();
    expect([far.bad, far.nos, far.aside, far.own, far.many > 0]).toEqual([[], all, [], ['15'], true]);
    expect([near.bad, near.nos, near.aside, near.many]).toEqual([[], all, [], 0]);
  });

  it('바뀐 것이 화면을 채웠으면 비켜서고, 화면을 통째로 품은 상자는 세지 않는다', () => {
    const wall = Array.from({ length: 40 }, (_, i): Item => ({ no: i + 1, figs: [solid((i % 8) * 100, Math.floor(i / 8) * 100, 100, 100)] }));
    const got = layoutCallouts(wall, VIEW, [], size);
    expect([got.list, got.aside.length]).toEqual([[], 40]);
    const items: Item[] = [{ no: 1, figs: [solid(-500, -500, 2000, 2000)] }, { no: 2, figs: [solid(300, 200)] }];
    const inside = layoutCallouts(items, VIEW, [], size);
    expect([inside.list.map((c) => c.text), inside.aside, broken(items.slice(1), inside)]).toEqual([['2'], [], []]);
  });
});

describe('788차: 도면에 넣는 번호', () => {
  const H = 10;
  const tag = (t: { x: number; y: number }): Box => ({ minX: t.x + TRIANGLE[0]![0] * H, maxX: t.x + TRIANGLE[1]![0] * H, minY: t.y - 0.8 * H, maxY: t.y + 1.885 * H });
  it('곁에 다른 바뀐 것이 있으면 비키고, 상자의 귀가 제 것에서 멀면 줄로 잇는다. 둘러싸였으면 바깥으로 나간다', async () => {
    const own = (e: Entity, minX: number, minY: number, maxX: number, maxY: number) => figureOf(e, { minX, minY, maxX, maxY });
    const slant = own(line(0, 200, 400, 0), 0, 0, 400, 200);
    const inner: Figure = solid(1000, 0, 40, 20);
    // 가운데의 것을 두른 벽돌들: 곁의 여덟 자리가 모두 바뀐 것이다
    const ring = Array.from({ length: 81 }, (_, i) => solid(1000 + ((i % 9) - 4) * 40, (Math.floor(i / 9) - 4) * 20, 40, 20)).filter((_, i) => i !== 40);
    const spots = [{ no: 1, box: slant.box, figs: [slant] }, { no: 2, box: inner.box, figs: [inner] }];
    const all = [slant, inner, ...ring];
    const tags = await placeTags(spots, H, 0, () => 0, undefined, takenBy(all));
    expect(tags.filter((t) => all.some((f) => covers(tag(t), f))).map((t) => t.no)).toEqual([]);
    const ends = tags.map((t) => t.link![1]);
    // 1의 줄은 비스듬한 선 위에서, 2의 줄은 제 상자의 가장자리에서 끝난다
    expect([Math.abs(ends[0]!.y - 200 + ends[0]!.x / 2) < 1e-6, ends[1]!.x >= 1000 && ends[1]!.x <= 1040 && ends[1]!.y >= 0 && ends[1]!.y <= 20]).toEqual([true, true]);
  });
});
