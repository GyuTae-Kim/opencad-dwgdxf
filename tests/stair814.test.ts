/** 814차: 돌음계단과 나선(STAIR). 재는 줄에서 디딤판이 모두 같은지, 안쪽 끝의 폭, 평면 세 가지, 편 단면과 머리 위. 답은 손셈이다 */
import { beforeEach, expect, it } from 'vitest';
import { Stairs } from '../src/app/stairs';
import { type LwPolylineEntity, MODEL_SPACE, type TextEntity, type Vec2 } from '../src/core/model';
import { readStairMark, stairMark } from '../src/edit/stair/mark';
import { type Picture, planOf } from '../src/edit/stair/plan';
import { sectionOf } from '../src/edit/stair/section';
import { FIRST_STAIR, type StairSpec, faultsOf, headroom, narrowest, sizeOf, stairOf, tiersOf, treadsOf, woundIn } from '../src/edit/stair/shape';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => globalThis.localStorage?.clear());
const of = (to: Partial<StairSpec>): ReturnType<typeof stairOf> => stairOf({ ...FIRST_STAIR, rail: 0, ...to });
const one = (v: number): number => Math.round(v * 10) / 10;
const edges = (p: Picture): { a: Vec2; b: Vec2 }[] => p.lines.filter((l) => l.pen === 'edge');

it('ㄱ자의 부채꼴 단: 재는 줄에서 곧은 데와 같은 디딤판이고, 안쪽 가장자리를 단의 수로 똑같이 나눈다', () => {
  const s = of({ form: 'wel', width: 900, post: 0, minTread: 260 });
  // 3,000 ÷ 180 → 17단, 디딤판 16. 구석에서 셋, 앞에 일곱, 뒤에 여섯
  const w = s.wind!;
  expect([s.n, treadsOf(s), w.before, w.k, w.after]).toEqual([17, 16, 7, 3, 6]);
  // 셋이면 780, 구석을 도는 호가 471.2: 앞뒤로 154.4씩. 안쪽 308.8을 셋으로 나눠 102.9
  expect([one(w.lead), one(w.x), w.treads().map((t) => one(t.inner))]).toEqual([154.4, 1974.4, [102.9, 72.8, 102.9]]);
  expect(one(narrowest(s))).toBe(72.8);
  // 재는 줄 위의 자리: 둘째 부채꼴의 선은 7 × 260 + 260 = 2,080, 곧은 데가 1,974.4에서 끝나고 호를 105.6 더 감
  const f = (2080 - w.x) / 300;
  expect(w.rule(2080).walk).toMatchObject({ x: expect.closeTo(w.x + 300 * Math.sin(f), 6), y: expect.closeTo(900 - 300 * Math.cos(f), 6) });
  // 선은 챌판마다 하나, 바깥 끝은 가장자리에
  const top = edges(planOf(s, 'top', 100, false)).filter(({ a, b }) => Math.hypot(a.x - b.x, a.y - b.y) > 899);
  expect([top.length, top.filter((l) => Math.abs(l.a.x - l.b.x) < 1e-6).length, top.filter((l) => Math.abs(l.a.y - l.b.y) < 1e-6).length]).toEqual([17, 8, 7]);
  // 오른쪽으로 도는 것은 거울에 비춘 것: 네모와 호의 볼록까지
  const m = of({ form: 'wel', width: 900, post: 0, minTread: 260, hand: -1 });
  expect([sizeOf(s), sizeOf(m)].map((b) => [b.x0, b.x1, b.y0, b.y1].map(one))).toEqual([[0, 2874.4, 0, 2614.4], [0, 2874.4, -2614.4, 0]]);
  const bow = (x: typeof s): number[] => planOf(x, 'top', 100, false).paths.find((p) => p.pen === 'walk')!.bows!.filter(Boolean).map(one);
  expect([bow(s), bow(m)]).toEqual([[0.4], [-0.4]]);
});

it('단을 늘리면 안쪽 끝이 넓어지고, 구석을 다 돌지 못하는 수는 드는 수로 본다. 기둥은 안쪽 끝을 먹는다', () => {
  const at = (to: Partial<StairSpec>): number => one(narrowest(of({ form: 'wel', width: 900, ...to })));
  // 여덟이면 안쪽 1,608.8 ÷ 8 = 201.1이 곧은 데에 놓인다(가운데 두 단은 구석에서 나뉘어 곧은 데와 같다)
  expect([at({ post: 0, wind: 8 }), at({ post: 0, wind: 3 })]).toEqual([201.1, 72.8]);
  // ㄷ자: π × 300 + 100 = 1,042.5 ÷ 260 = 4.01 → 다섯
  const few = of({ form: 'wyu', width: 900, gap: 100, wind: 3 });
  expect([few.wind!.k, faultsOf(few).includes('wind'), faultsOf(of({ form: 'wyu', width: 900, gap: 100, wind: 5 })).includes('wind')]).toEqual([5, true, false]);
  expect([faultsOf(of({ form: 'wel', post: 430 })).includes('post'), faultsOf(of({ form: 'wel', post: 0, narrow: 80 })).includes('narrow'), faultsOf(of({ form: 'wel', post: 0, narrow: 70 })).includes('narrow')]).toEqual([true, true, false]);
  // 층고가 층마다 달라도 꺾이는 구석은 한 줄에
  const tiers = tiersOf(of({ form: 'wyu', width: 900, floors: 2, rises: [3000, 4200] }));
  expect(tiers.map((t) => [t.stair.n, one(t.dx + t.stair.wind!.x)])).toEqual([[17, one(tiers[0]!.stair.wind!.x)], [24, one(tiers[0]!.stair.wind!.x)]]);
});

it('나선: 도는 각을 디딤판의 수로 나누고, 한 바퀴를 넘으면 돌아 올라온 단까지의 머리 위를 재고 가려진 단을 그리지 않는다', () => {
  // 재는 줄의 반지름 100 + 300, 540도를 디딤판 16으로: 33.75도 × 400 = 235.6
  const s = of({ form: 'spi', width: 900, post: 200, sweep: 540, waist: 100 });
  expect([one(s.g), one(narrowest(s)), one(sizeOf(s).y1)]).toEqual([235.6, one(200 * Math.sin((16.875 * Math.PI) / 180)), 2000]);
  // 한 바퀴에 360 ÷ 33.75 = 10.67단을 오른다. 첫 단의 위 = 10.67 × 176.5 − 176.5 − 100 ÷ cos(기운 각)
  const thick = 100 * Math.hypot(1, s.h / s.g);
  expect(headroom(s)).toMatchObject({ by: 'stair', d: expect.closeTo((360 / 33.75) * s.h - s.h - thick, 3) });
  expect(headroom(of({ form: 'spi', width: 900, post: 200, sweep: 300 }))).toBeNull();
  const lines = (k: 'low' | 'mid' | 'top'): number => edges(planOf(s, k, 100, false)).length;
  // 1,200에서 자르면 여섯 단(선 여섯). 맨 위층은 마지막 한 바퀴의 선 열하나
  expect([lines('low'), lines('top')]).toEqual([6, 11]);
  // 편 단면에 한 바퀴 위의 계단판이 가는 선으로
  expect(sectionOf(s, 100).lines.some((l) => l.pen === 'thin')).toBe(true);
  // 위의 바닥이 단보다 낮으면 음수이고, 치수로 적지 않는다(전에는 105로 적혔다)
  const low = of({ form: 'one', risers: 15, rise: 3000, cover: 9000, slab: 305 });
  expect([one(headroom(low)!.d), sectionOf(low, 100).dims.some((d) => d.say === 'head')]).toEqual([-105, false]);
});

it('찍은 자리에 드는 돌음계단은 두 변에 든다', () => {
  const fits = woundIn(2900, 2700, { ...FIRST_STAIR, width: 900, landing: 900 });
  expect([...new Set(fits.map((f) => f.spec.form))]).toEqual(['wel', 'wyu']);
  expect(fits.filter((f) => f.left[0] < -1e-6 || f.left[1] < -1e-6 || f.stair.g < 260 || f.faults.includes('room'))).toEqual([]);
});

it('넣은 돌음계단은 값을 고치면 평면 · 단면이 함께 바뀌고 한 번에 되돌아간다. 재는 줄은 쇄선이다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  const { st, app } = planApp(d);
  Object.assign(app, { fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  const q = new Stairs(app, st);
  q.load();
  q.set({ spec: { ...FIRST_STAIR, form: 'wyu', width: 900 } });
  expect([await q.put('top', { x: 0, y: 0 }, 0, ctx()), await q.put('cut', { x: 9000, y: 0 }, 0, ctx())]).toEqual([true, true]);
  const inside = (view: string) => st.doc.blocks.get((st.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => readStairMark(e)?.view === view) as never as { block: string }).block.toUpperCase())!.entities;
  const walk = (): LwPolylineEntity => inside('top').find((e) => e.linetype === 'CENTER') as LwPolylineEntity;
  // 앞의 곧은 데 다섯(1,300)과 앞으로 도는 길이
  const lead = (k: number): number => (k * 260 - Math.PI * 300 - 100) / 2;
  expect([st.doc.linetypes.has('CENTER'), walk().verts.length / 3, one(walk().verts[3]!)]).toEqual([true, 6, one(1300 + lead(6))]);
  expect(inside('cut').flatMap((e) => (e.type === 'TEXT' ? [(e as TextEntity).text] : []))).toEqual(['재는 줄을 따라 편 단면']);
  expect(await q.change({ wind: 8, post: 150 }, ctx())).toBe(2);
  expect(one(walk().verts[3]!)).toBe(one(1040 + lead(8)));
  // 표: 구간마다의 챌판과, 도는 디딤판마다 안쪽 끝 · 재는 줄 · 바깥 끝
  const rows = q.texts((w) => w);
  expect(rows.filter((r) => /^(?:구간 \d|돌음)$/.test(r[0]!)).map((r) => r.slice(1, 3))).toEqual([['5 × 176.5', '4 × 260'], ['8 × 176.5', '8 × 260'], ['4 × 176.5', '4 × 260']]);
  expect(rows.slice(rows.findIndex((r) => r[0] === '도는 디딤판') + 1).map((r) => r[2])).toEqual(Array(8).fill('260'));
  st.session.undo();
  q.load();
  expect([q.spec.wind, q.spec.post, one(walk().verts[3]!)]).toEqual([0, 100, one(1300 + lead(6))]);
  // 811차에 넣은 계단에는 돌음계단의 값이 없다: 처음 값으로 읽는다
  const old = { id: 'a', name: 'b', view: 'low' as const, spec: { ...FIRST_STAIR }, turn: 0, tall: 100, dims: true, sum: 1 };
  expect([stairMark(old).items.filter((i) => i.code === 1000).length, readStairMark({ type: 'INSERT', xdata: [stairMark(old)] } as never)!.spec]).toEqual([4, FIRST_STAIR]);
});
