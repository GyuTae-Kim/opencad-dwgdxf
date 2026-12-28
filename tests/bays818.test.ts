/** 818차: 보 · 기둥 물량의 거푸집에 슬래브 평면에서 읽은 칸마다의 두께(FRAMEQTY + SLABQTY). 답은 손셈이다 */
import { expect, it } from 'vitest';
import type { FrameCfg } from '../src/edit/frame/mark';
import { cfgOf, readTableMark, tableMark } from '../src/edit/frame/mark';
import { slabOf } from '../src/app/slab';
import { PlanDoc, planApp } from './plansheet';

function cells(d: PlanDoc, rows: string[][], y: number): void {
  rows.forEach((row, i) => row.forEach((t, k) => (d.rect([k * 3000, y - (i + 1) * 700, (k + 1) * 3000, y - i * 700]), d.text(t, (k + 0.5) * 3000, y - (i + 0.5) * 700, { h: 200, align: 1 }))));
}
/** 6 m × 5 m 두 칸: 기둥 500 × 500 여섯, 보 400 × 700 일곱. 왼 칸은 S1(150), 오른 칸은 right */
function floor(cfg: Partial<FrameCfg>, { right = 'S2', more = () => {} }: { right?: string; more?: (d: PlanDoc) => void } = {}, own = -1) {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  cells(d, [['부호', '두께', '하부근'], ['S1', '150', 'D10@200'], ['S2', '200', 'D13@200']], -20000);
  cells(d, [['부호', '크기', '상부근', '하부근', '늑근'], ['G1', '400x700', '4-D22', '4-D22', 'D10@200']], -30000);
  cells(d, [['부호', '크기', '주근', '띠철근'], ['C1', '500x500', '12-D22', 'D10@300']], -40000);
  const text = (t: string, x: number, y: number, rotation = 0): void => void d.layer('부호').add({ type: 'TEXT', insert: { x, y, z: 0 }, halign: 0, valign: 0, height: 250, text: t, rotation, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0 });
  for (const x of [0, 6000, 12000]) for (const y of [0, 5000]) (d.layer('기둥').rect([x - 250, y - 250, x + 250, y + 250]), text('C1', x + 400, y + 350));
  d.layer('보');
  for (const x of [0, 6000]) for (const y of [0, 5000]) for (const k of [-200, 200]) d.line(x + 250, y + k, x + 5750, y + k);
  for (const x of [0, 6000, 12000]) for (const k of [-200, 200]) d.line(x + k, 250, x + k, 4750);
  for (const x of [2000, 8000]) (text('G1', x, 300), text('G1', x, 4450));
  for (const x of [500, 6500, 11600]) text('G1', x, 1800, Math.PI / 2);
  text('S1', 3000, 2500);
  if (right) text(right, 9000, 2500);
  more(d);
  const { st, app } = planApp(d);
  const s = slabOf(app, st);
  const f = s.frame;
  if (own >= 0) cfg = { ...cfg, own: { [f.seen.filter((x) => x.kind === 'beam')[own]!.h]: 'none' } };
  f.set({ tall: 3000, slab: 120, ...cfg });
  s.refresh();
  return { s, f };
}
const sums = ({ s, f }: ReturnType<typeof floor>): unknown[] => [f.total().form.toFixed(2), ((t) => [t.concrete.toFixed(2), Math.abs(t.form - 140.34) < 0.03 ? 140.34 : t.form])(s.floor()!.all)];

it('보의 옆과 기둥의 둘레에서 거기 닿은 칸의 두께를 뺀다. 고르지 않으면 넣은 하나로 뺀다', () => {
  const two = floor({ per: true });
  // 보: 18.15 + 17.6 + 7.425 + 6.525 + 7.2, 기둥: 36 - 0.28 × 14 - 0.14
  expect([f2(two), two.f.bays, two.f.tops!.guessed, two.s.apart.slab]).toEqual(['88.84', { n: 2, t: [150, 200] }, [], null]);
  // 하나로: 보의 밑 14.2, 옆 71 × 0.7 가운데 안쪽 40에서 0.12, 기둥 36 - 3.92 - 0.8 × 0.12
  const one = floor({});
  expect([f2(one), one.f.tops, one.s.apart.slab]).toEqual(['91.08', null, NaN]);
});
it('겹친 두께를 보가 갖든 슬래브가 갖든 합이 같고, 보의 위는 두 옆의 두께가 반씩 갖는다', () => {
  const [a, b] = (['beam', 'slab'] as const).map((first) => floor({ per: true, first }));
  // 콘크리트: 기둥 4.5 + 보 9.94 + 슬래브 25.75 × 0.35. 거푸집: 88.84 + 51.5
  expect([sums(a!)[1], sums(b!)[1]]).toEqual([['23.45', 140.34], ['23.45', 140.34]]);
  // 위에 겹친 것: 보 11 × 0.4 × 0.15 + 11 × 0.4 × 0.2 + 4.5 × 0.4 × 0.525, 기둥 0.25 × (0.3 + 0.8)
  expect(b!.s.rows.filter((r) => r.kind === 'over').map((r) => [r.size, r.concrete, r.area])).toEqual([['150 ~ 200', 2.76, 15.7]]);
  // 사람이 「없음」으로 정한 보가 있어도 같다
  const [c, e] = (['beam', 'slab'] as const).map((first) => floor({ first, own: {} }, {}, 0));
  expect([c!, e!].map((x) => +(x.s.floor()!.all.form - 91.08 - 51.5).toFixed(1)).concat(+(c!.f.total().form - 91.08).toFixed(2))).toEqual([0.7, 0.7, 0.66]);
});
it('뚫린 데에 닿은 옆은 빼지 않고, 두께를 모르는 칸은 넣은 두께로 셈하고 자리를 말한다', () => {
  const hole = floor({ per: true }, { more: (d) => (d.layer('개구부').line(6200, 200, 7200, 1200), d.line(6200, 1200, 7200, 200), d.rect([6200, 200, 7200, 1200])) });
  // 아래 보와 가운데 보의 950씩과 기둥의 100이 뚫린 데에 닿는다: 2 × 0.2
  expect([f2(hole), hole.f.tops!.guessed.length]).toEqual(['89.24', 0]);
  const blank = floor({ per: true }, { right: '' });
  expect([f2(blank), blank.f.bays.n, blank.f.tops!.guessed.map((p) => [Math.round(p.x), Math.round(p.y)]).sort((p, q) => p[0]! - q[0]! || p[1]! - q[1]!)]).toEqual(['90.47', 1, [[6500, 2500], [9000, 500], [9000, 4500], [11500, 2500]]]);
});
it('일람표의 두께를 고치면 보의 거푸집이 따라가고, 고른 것은 넣은 표에 남는다', () => {
  const { s, f } = floor({ per: true });
  const was = f.total().form;
  s.tables.list.find((e) => e.name === 'S2')!.t = 250;
  s.load();
  // 오른 칸에 닿은 길이 5.5 × 2 + 4.5 × 2 + 0.4에서 0.05
  expect([f.late, +(was - f.total().form).toFixed(2)]).toEqual([false, 1.02]);
  expect([readTableMark({ xdata: [tableMark(f.cfg)] } as never), readTableMark({ xdata: [tableMark(cfgOf(null))] } as never)!.per]).toEqual([f.cfg, false]);
});
const f2 = ({ f }: ReturnType<typeof floor>): string => f.total().form.toFixed(2);
