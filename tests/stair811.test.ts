/** 811차: 계단(STAIR)의 셈과 그림, 그려진 계단의 단 세기, 도면에 넣고 고치기. 답은 손셈이다 */
import { beforeEach, expect, it } from 'vitest';
import { Stairs, saidRisers } from '../src/app/stairs';
import { MODEL_SPACE, type DimensionEntity, type InsertEntity, type TextEntity } from '../src/core/model';
import { findStairs } from '../src/edit/stair/find';
import { readStairMark, stairMark } from '../src/edit/stair/mark';
import { type Picture, type PlanKind, planOf } from '../src/edit/stair/plan';
import { sectionOf } from '../src/edit/stair/section';
import { FIRST_STAIR, type StairSpec, faultsOf, fitsIn, headroom, paceOf, stairOf, treadsOf } from '../src/edit/stair/shape';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => globalThis.localStorage?.clear());
const of = (to: Partial<StairSpec>): ReturnType<typeof stairOf> => stairOf({ ...FIRST_STAIR, ...to });
/** x가 같은 가장자리 선들의 x(참의 끝은 빼고). 폭 안(y0 ~ y1)에 온전히 놓인 것 */
const steps = (p: Picture, y0: number, y1: number): number[] => [...new Set(p.lines.flatMap(({ a, b, pen }) => (pen === 'edge' && a.x < 2100 && Math.abs(a.x - b.x) < 1e-6 && Math.min(a.y, b.y) < y0 + 1 && Math.max(a.y, b.y) > y1 - 1 ? [Math.round(a.x)] : [])))].sort((a, b) => a - b);

it('챌판은 층고를 꼭 채우고, 디딤판은 구간마다 챌판보다 하나 적다', () => {
  // 3,000 ÷ 180 = 16.7: 17단. 곧은 것은 디딤판 16, 참에서 꺾는 것은 9 + 8단에 8 + 7
  const [one, you] = [of({ form: 'one' }), of({ form: 'you' })];
  expect([one.n, one.h * one.n, treadsOf(one), you.runs.map((r) => r.n), treadsOf(you), Math.round(paceOf(you) * 10) / 10]).toEqual([17, 3000, 16, [9, 8], 15, 612.9]);
  // 꼭 나누어지면 하나 더 세지 않는다
  expect([of({ rise: 3600, maxRiser: 180, form: 'one' }).n, of({ rise: 3600, maxRiser: 179.9, form: 'one' }).n]).toEqual([20, 21]);
  // 사람이 정한 수가 넣은 가장 높은 값을 넘으면 말한다
  expect([faultsOf(of({ risers: 16 })), faultsOf(of({ tread: 250 })), faultsOf(of({ tread: 320 }))]).toEqual([['riser'], ['tread'], ['pace']]);
});

it('평면은 층마다 다르다: 맨 아래층은 자른 선까지, 가운데층은 모두와 자른 선, 맨 위층은 자른 선 없이 모두', () => {
  // 챌판 176.5: 1,200에서 자르면 여섯 단 위, 여섯째 디딤판의 가운데(5.5 × 260 = 1,430)
  const s = of({});
  const plan = (k: PlanKind): Picture => planOf(s, k, 100);
  const all = Array.from({ length: 9 }, (_, i) => i * 260);
  expect([steps(plan('mid'), 0, 1200), steps(plan('mid'), 1300, 2500), steps(plan('top'), 0, 1200)]).toEqual([all, all.slice(1), all]);
  // 비스듬히 자르므로 1,430에서 0.6 × 260 안쪽의 것은 잘린다
  expect([steps(plan('low'), 0, 1200), steps(plan('low'), 1300, 2500)]).toEqual([all.slice(0, 5), []]);
  expect((['low', 'mid', 'top'] as const).map((k) => [plan(k).words.map((w) => w.text).join(), plan(k).paths.filter((p) => p.pen === 'thin').length, plan(k).paths.filter((p) => p.head).length])).toEqual([['UP 17R', 1, 1], ['UP 17R,DN 17R', 1, 2], ['DN 17R', 0, 1]]);
  // 내려가는 화살표는 마지막 단에서 시작해 첫 단에서 끝난다
  const down = plan('top').paths.find((p) => p.head)!.pts;
  expect([down[0], down.at(-1)].map((p) => [Math.round(p!.x), Math.round(p!.y)])).toEqual([[260, 1900], [0, 600]]);
});

it('단면의 계단판은 직각으로 잰 두께이고, 디딤판은 평면과 같고, 머리 위는 코끝에서 위의 아랫면까지다', () => {
  const s = of({ form: 'one', floors: 2, rail: 0 });
  const rings = sectionOf(s, 100).paths.map((p) => p.pts);
  // 첫 층의 윗면: 260마다 176.5씩
  const top = rings[1]!.filter((p, i, l) => l[i + 1] && Math.abs(l[i + 1]!.y - p.y) < 1e-6 && l[i + 1]!.x > p.x).map((p) => [Math.round(p.x), Math.round(p.y * 10) / 10]);
  expect(top.slice(0, 3)).toEqual([[0, 176.5], [260, 352.9], [520, 529.4]]);
  // 위층의 같은 계단까지: 층고 − 챌판 하나 − 150 ÷ cos(기운 각)
  const slope = Math.atan(3000 / 17 / 260);
  expect(headroom(s)!.d).toBeCloseTo(3000 - 3000 / 17 - 150 / Math.cos(slope), 4);
  expect([headroom(of({ form: 'one' })), faultsOf(of({ form: 'one', rise: 2400, floors: 2 }))]).toEqual([null, ['head']]);
  // 맨 위층의 바닥이 1,000 덮으면 넷째 단(3 × 260 = 780)의 코끝에서 걸린다
  expect(headroom(of({ form: 'one', cover: 1000 }))).toMatchObject({ by: 'slab', d: expect.closeTo(3000 - 200 - (4 * 3000) / 17, 4) });
  // 치수의 글: 17 × 176.5와 16 × 260
  expect(sectionOf(s, 100).dims.flatMap((d) => (d.each ? [`${d.each.n} ${Math.round(d.each.v * 10) / 10}`] : []))).toEqual(['17 176.5', '17 176.5', '16 260']);
});

it('찍은 자리에 드는 꼴: 네모를 넘지 않고, 드는 가장 넓은 디딤판을 고른다', () => {
  const fits = fitsIn(3600, 2600, { ...FIRST_STAIR });
  // ㄷ자: (3,600 − 1,200) ÷ 8 = 300, 걸음 650을 넘지 않게 650 − 2 × 176.5 = 297 → 295. 폭은 (2,600 − 100) ÷ 2
  expect(fits.filter((f) => f.spec.form === 'you').map((f) => [f.stair.n, f.stair.g, f.spec.width, f.left.map(Math.round)])).toEqual([[17, 295, 1250, [40, 0]], [18, 300, 1250, [0, 0]], [19, 265, 1250, [15, 0]], [20, 265, 1250, [15, 0]]]);
  // 곧은 것은 16 × 260 = 4,160이라 들지 않는다
  expect(fits.some((f) => f.spec.form === 'one')).toBe(false);
});

it('그려진 계단의 단을 센다: 두 구간에 걸친 선도 세고, 타일과 표는 세지 않고, 자른 것은 모두인지 모른다고 한다', () => {
  const lines = (p: Picture): { a: { x: number; y: number }; b: { x: number; y: number } }[] => [...p.lines, ...p.paths.flatMap((x) => x.pts.slice(1).map((b, i) => ({ a: x.pts[i]!, b })))];
  const told = (l: ReturnType<typeof lines>): (number | string)[][] => findStairs(l).map((f) => [f.n, f.part ? '일부' : '모두', ...f.runs.map((r) => r.lines.length).sort((a, b) => b - a)]);
  expect((['mid', 'top', 'low'] as const).map((k) => told(lines(planOf(of({}), k, 100))))).toEqual([[[17, '모두', 9, 8]], [[17, '모두', 9, 8]], [[7, '일부', 7]]]);
  expect([told(lines(planOf(of({ gap: 0 }), 'top', 100))), told(lines(planOf(of({ form: 'ell' }), 'top', 100)))]).toEqual([[[17, '모두', 9, 8]], [[17, '모두', 9, 8]]]);
  const grid = (dx: number, nx: number, dy: number, ny: number) => [...Array.from({ length: nx + 1 }, (_, i) => ({ a: { x: i * dx, y: 0 }, b: { x: i * dx, y: ny * dy } })), ...Array.from({ length: ny + 1 }, (_, i) => ({ a: { x: 0, y: i * dy }, b: { x: nx * dx, y: i * dy } }))];
  // 300 타일, 줄 높이 300의 표, 150마다의 루버
  expect([told(grid(300, 8, 300, 6)), told(grid(1100, 4, 300, 9)), told(grid(150, 30, 1200, 1).slice(0, 31))]).toEqual([[], [], []]);
  expect(['UP 18R', 'DN 17', '18단', '단면 2', '단높이 170', 'R 500', 'UP'].map(saidRisers)).toEqual([18, 17, 18, 0, 0, 0, 0]);
});

const drawing = (code = 4) => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', code);
  d.layer('A-계단');
  d.layer('0');
  const { st, app } = planApp(d);
  Object.assign(app, { fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  const q = new Stairs(app, st);
  q.load();
  return { q, st, app };
};

it('층고를 고치면 평면과 단면이 함께 바뀌고 한 번에 되돌아간다. 사람이 고친 그림은 두고, 돌린 도면에서도 글이 바로 선다', async () => {
  const { q, st } = drawing(6);
  // m 도면에서 왼쪽으로 오르는 계단. 수의 소수점은 치수 스타일의 것(쉼표)이고, 한 줄로 들지 않는 글은 두 줄이다
  await q.put('mid', { x: 10, y: 5 }, Math.PI, ctx());
  await q.put('cut', { x: 30, y: 5 }, 0, ctx());
  const of2 = (view: string) => st.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => readStairMark(e)?.view === view) as InsertEntity;
  const inside = (view: string) => st.doc.blocks.get(of2(view).block.toUpperCase())!.entities;
  const texts = (): string[] => inside('mid').flatMap((e) => (e.type === 'TEXT' ? [e.text] : []));
  const tall = (): number => Math.round(Math.max(...inside('cut').flatMap((e) => (e.type === 'LWPOLYLINE' && e.closed ? Array.from({ length: e.verts.length / 3 }, (_, i) => e.verts[3 * i + 1]!) : []))) * 1000);
  const dims = (): string[] => inside('cut').flatMap((e) => (e.type === 'DIMENSION' ? [(e as DimensionEntity).text] : []));
  expect([texts(), tall(), of2('mid').layer, dims().slice(0, 2)]).toEqual([['UP 17R', 'DN 17R'], 3000, 'A-계단', ['9 × 0,1765 =\\P<>', '8 × 0,1765 =\\P<>']]);
  expect(inside('mid').flatMap((e) => (e.type === 'TEXT' ? [Math.round((e as TextEntity).rotation * 1000) / 1000 + 0] : []))).toEqual([0, 0]);
  const users = (): number => new Set([...st.doc.blocks.values()].flatMap((b) => b.entities.flatMap((e) => (e.type === 'DIMENSION' ? [(e as DimensionEntity).block] : [])))).size;
  const had = users();
  expect(await q.change({ rise: 3010 }, ctx())).toBe(2);
  expect([tall(), q.spec.rise, users()]).toEqual([3010, 3010, had]);
  expect(await q.change({ rise: 3300 }, ctx())).toBe(2);
  expect([texts(), tall()]).toEqual([['UP 19R', 'DN 19R'], 3300]);
  st.session.undo();
  st.session.undo();
  q.load();
  expect([texts(), tall(), q.spec.rise]).toEqual([['UP 17R', 'DN 17R'], 3000, 3000]);
  // 표지는 그대로 되읽힌다
  const m = readStairMark(of2('cut'))!;
  expect(readStairMark({ ...of2('cut'), xdata: [stairMark(m)] })).toEqual(m);
  // 단면의 블록 안을 사람이 고쳤다
  const def = st.doc.blocks.get(of2('cut').block.toUpperCase())!;
  st.session.commit({ label: 'H', ops: [{ kind: 'remove', block: def.name.toUpperCase(), entity: def.entities[0]!, index: 0 }] });
  q.load();
  expect([await q.change({ width: 1300 }, ctx()), q.kept.hand, q.own[0]!.uneven]).toEqual([1, 1, true]);
  expect([await q.change({}, ctx(), { force: true }), q.own[0]!.uneven]).toEqual([2, false]);
});
