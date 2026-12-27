/** 817차: 문과 창의 높이를 창호표에서 읽기 — 벽 물량(WALLQTY)과 마감 물량. 답은 손셈이다 */
import { expect, it } from 'vitest';
import { WallQty } from '../src/app/wallqty';
import { type Walls, quantityOf } from '../src/app/roomfinish';
import { type OpeningSize, heightsAt, sizesIn } from '../src/edit/finish/openings';
import { cfgOf } from '../src/edit/wallqty/mark';
import { PlanDoc, planApp } from './plansheet';

const table = (heads: string[], rows: string[][]) => [{ space: '', on: [], tops: [], name: '', box: {} as never, heads: heads.map((text) => ({ text, role: text === '부호' ? ('mark' as const) : ('other' as const) })), rows: rows.map((r) => r.map((text) => ({ text, box: {} as never }))) }];
const sizes = (heads: string[], rows: string[][], inch = false): unknown => [...sizesIn(table(heads, rows), inch)].map(([m, s]) => [m, s && [s.w === null ? null : Math.round(s.w), Math.round(s.h)]]);

it('창호표에서 크기를 읽는다: 한 칸과 두 칸, mm · cm · m · 피트, 개구부의 크기를 먼저', () => {
  expect(sizes(['부호', '규격', '수량'], [['SD1', '900 x 2,100', '3'], ['AW1, AW2', 'W1500×H1200', '1'], ['SD1', '900x2100', '1']])).toEqual([['SD1', [900, 2100]], ['AW1', [1500, 1200]], ['AW2', [1500, 1200]]]);
  expect([sizes(['부호', '폭', '높이', '창대높이'], [['WD1', '90', '210', '80']]), sizes(['부호', '크기(HxW)'], [['WD1', '2.1x0.9']]), sizes(['부호', 'SIZE'], [['SD1', "3'-0\"x7'-0\""]], true), sizes(['부호', '문짝 크기', '개구부 크기'], [['SD1', '800x2000', '900x2100']])]).toEqual([[['WD1', [900, 2100]]], [['WD1', [900, 2100]]], [['SD1', [914, 2134]]], [['SD1', [900, 2100]]]]);
  // 두 수가 모두 100보다 작아도 mm일 수는 없다. 300 × 300은 어느 쪽인지 모른다
  expect([sizes(['부호', '규격'], [['AW1', '90x70']]), sizes(['부호', '규격'], [['AW1', '300x300']])]).toEqual([[['AW1', [900, 700]]], [['AW1', null]]]);
  // 같은 부호의 크기가 둘이면 쓰지 않고, 창대의 높이만 있는 표는 창호표가 아니다
  expect([sizes(['부호', '규격'], [['SD1', '900x2100'], ['SD1', '900x2400']]), sizes(['부호', '창대높이'], [['AW1', '900']])]).toEqual([[['SD1', null]], []]);
});
it('부호는 폭이 맞는 가장 가까운 자리의 것이고, 둘 사이에서 정해지지 않으면 쓰지 않는다', () => {
  const two = new Map<string, OpeningSize | null>([['SD1', { w: 900, h: 2100 }], ['AW1', { w: 1500, h: 1200 }]]);
  const at = (x: number, w: number) => ({ a: { x, y: 0 }, b: { x: x + w, y: 0 }, w });
  const tag = (key: string, x: number, y = 700) => ({ space: '', c: { x, y }, r: 400, keys: [key] });
  const got = (spots: ReturnType<typeof at>[], ...tags: ReturnType<typeof tag>[]) => heightsAt(spots, { sizes: two, tags }, '', 1).map((t) => t && [t.mark, t.h, t.says]);
  expect([
    got([at(0, 900), at(3000, 1500)], tag('SD1', 450), tag('AW1', 3700)),
    // 벽의 두 면에서 저마다 찾은 같은 문
    got([at(0, 900), { ...at(0, 900), a: { x: 900, y: 200 }, b: { x: 0, y: 200 } }], tag('SD1', 450)),
    got([at(0, 1200)], tag('SD1', 600)),
    got([at(0, 900), at(1100, 900)], tag('SD1', 1000)),
    got([at(0, 900)], tag('SD1', 450, 2500)),
  ]).toEqual([[['SD1', 2100, 'door'], ['AW1', 1200, 'window']], [['SD1', 2100, 'door'], ['SD1', 2100, 'door']], [null], [null, null], [null]]);
});
it('벽 물량은 부호가 있는 자리만 창호표의 높이로 빼고, 앞 차수에 넣은 표의 값은 그대로다', () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  d.layer('벽체').rect([0, 0, 3000, 200]);
  d.rect([4500, 0, 7000, 200]);
  d.rect([8500, 0, 10000, 200]);
  d.layer('창문');
  for (const x of [3000, 7000]) for (const v of [80, 120]) d.line(x, v, x + 1500, v);
  d.layer('부호').text('AW1', 3750, -500, { h: 200, align: 1 });
  [['부호', '규격'], ['AW1', '1500x1800']].forEach((row, i) => row.forEach((t, k) => (d.rect([k * 3000, -5700 - i * 700, (k + 1) * 3000, -5000 - i * 700]), d.text(t, (k + 0.5) * 3000, -5350 - i * 700, { h: 200, align: 1 }))));
  const { st, app } = planApp(d);
  const q = new WallQty(app, st);
  q.set({ tall: 3000, window: 1200 });
  // 10 × 3 - 1.5 × 1.8 - 1.5 × 1.2
  expect([q.rows[0]!.sum.area!.toFixed(2), q.scheduled, q.typed.length, q.csv((w) => w).rows.flat().find((t) => t.startsWith('창문'))]).toEqual(['25.50', 1, 1, '창문: 1500\u00d71800(AW1) + 1500']);
  q.set({ window: null });
  expect([q.rows[0]!.sum.area, q.rows[0]!.sum.lack]).toEqual([null, ['window']]);
  q.set({ window: 1200, sched: false });
  expect([q.rows[0]!.sum.area!.toFixed(2), cfgOf({ tall: 3000 }).sched, cfgOf(null).sched]).toEqual(['26.40', false, true]);
});
it('마감 물량의 벽면적도 읽은 높이가 있는 자리만 그 높이로 뺀다', () => {
  const way = (kind: 'door' | 'window', w: number) => ({ kind, a: { x: 0, y: 0 }, b: { x: w, y: 0 }, w, run: w });
  const [a, b, c] = [way('door', 900), way('door', 800), way('window', 1500)];
  const w = { slop: 1, rim: 20000, ways: [a, b, c], loose: { n: 0, per: 0 }, odd: [] } as unknown as Walls;
  const told = (q: unknown): number | undefined => (q === a ? 2400 : q === c ? 1800 : undefined);
  // 둘레 20 × 2.7 - 0.9 × 2.4 - 0.8 × 2.1 - 1.5 × 1.8
  expect([quantityOf(w, 2700, { door: 2100, window: null }, told), quantityOf(w, 2700, { door: null, window: null }, told).lack, quantityOf(w, 2700, { door: 2100, window: null }).lack]).toEqual([{ skirt: 18300, wall: 54e6 - 2.16e6 - 1.68e6 - 2.7e6, lack: [] }, ['door'], ['window']]);
});
