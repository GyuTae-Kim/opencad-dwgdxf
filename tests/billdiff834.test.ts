/** 834차: 보 · 기둥 · 기초 · 지붕의 물량도 두 판에서 견주기, 지붕이 아닌 선에 물매를 넣어도 셈이 끝나기. 답은 손셈이다 */
import { beforeEach, expect, it } from 'vitest';
import { billFor } from '../src/app/bill';
import { type BillDiff, diffWith } from '../src/app/billdiff';
import { frameOf } from '../src/app/frame';
import { prefSet } from '../src/app/prefstore';
import { roofOf } from '../src/app/roof';
import { pickerOf } from './app/nestmodel';
import { PlanDoc, planApp } from './plansheet';

beforeEach(() => {
  globalThis.localStorage?.clear?.();
  prefSet('opencad.bill.prices.v1', null);
});
interface Plan {
  /** 심에서 심까지 9 m인 보를 그릴 것들의 y */
  beams: number[];
  /** 기초의 왼쪽 아래 귀의 x와 부호 */
  feet: [number, 'F1' | 'F2'][];
  roof: number;
}
function draw({ beams, feet, roof }: Plan): PlanDoc {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  const table = (rows: string[][], y: number): void => rows.forEach((row, i) => row.forEach((t, k) => (d.rect([k * 3000, y - 700 - i * 700, (k + 1) * 3000, y - i * 700]), d.text(t, (k + 0.5) * 3000, y - 350 - i * 700, { h: 200, align: 1 }))));
  table([['부호', '크기', '두께', '하부근'], ['F1', '2000x2000', '500', 'D16@200'], ['F2', '1000x1000', '300', 'D13@200']], -20000);
  table([['부호', '크기', '주근', '띠철근'], ['C1', '500x500', '4-D22', 'D10@300']], -30000);
  table([['부호', '크기', '상부근', '하부근', '늑근'], ['G1', '400x700', '2-D22', '2-D22', 'D10@200']], -34000);
  for (const [x, f] of feet) ((w) => (d.layer('기초').rect([x, -9000, x + w, -9000 + w]), d.text(f, x + 250, -8750, { h: 200, layer: '부호' })))(f === 'F1' ? 2000 : 1000);
  for (const y of [0, 6000]) for (const x of [0, 9000]) (d.layer('기둥').rect([x - 250, y - 250, x + 250, y + 250]), d.text('C1', x + 620, y + 480, { h: 250, align: 1, layer: '부호' }));
  for (const y of beams) (d.layer('보').line(250, y - 200, 8750, y - 200), d.line(250, y + 200, 8750, y + 200), d.text('G1', 4500, y + 480, { h: 250, align: 1, layer: '부호' }));
  if (roof) d.layer('지붕').rect([0, 60000, roof, 64000]);
  return d;
}
async function pair(was: Plan, now: Plan): Promise<BillDiff> {
  const [a, b] = [planApp(draw(was)), planApp(draw(now))];
  const pickers = new Map([a, b].map(({ st }) => [st.doc, pickerOf(st.doc)]));
  Object.assign(b.app, { docs: [b.st, a.st], edited: new Set(), activated: new Set(), ensureScene: async () => {}, pickerFor: (st: typeof a.st) => pickers.get(st.doc) });
  [a.st.saveName, b.st.saveName] = ['앞.dwg', '지금.dwg'];
  frameOf(b.app, b.st).set({ slab: 0, tall: 3000 });
  if (now.roof) roofOf(b.app, b.st).set({ pitch: '3/4' });
  const bill = billFor(b.app, b.st);
  await bill.load();
  bill.set({ parts: true });
  const d = diffWith(b.app, bill, a.st)!;
  await d.load();
  return d;
}

it('보 하나를 없애고 기초를 바꾸고 지붕을 넓혔다: 자리마다 늘고 준 것', async () => {
  const d = await pair({ beams: [0, 6000], feet: [[0, 'F1'], [4000, 'F1'], [8000, 'F2']], roof: 10000 }, { beams: [0], feet: [[0, 'F1'], [4000, 'F2'], [8000, 'F2']], roof: 12000 });
  const rows = new Map(d.delta!.rows.map((r) => [`${r.name} ${r.spec}`, [r.a, Number(r.up) / 1000, Number(r.down) / 1000, r.b, r.sure]]));
  // 보 0.4 × 0.7 × 8.5, 거푸집 1.8 × 8.5. 기둥은 그대로이고, 보가 닿던 데 0.28 둘의 거푸집이 는다. F1(2.0 m³) → F2(0.3): 겹친 1 × 1 m에서는 두께만 줄었다. 지붕은 2 × 4 × 1.25
  expect(Object.fromEntries(['콘크리트 보', '거푸집 보', '콘크리트 기둥', '거푸집 기둥', '콘크리트 기초', '지붕면 기운 넓이'].map((k) => [k, rows.get(k)]))).toEqual({
    '콘크리트 보': ['4.760', 0, 2.38, '2.380', 'exact'], '거푸집 보': ['30.600', 0, 15.3, '15.300', 'exact'], '콘크리트 기둥': ['3.000', 0, 0, '3.000', 'exact'], '거푸집 기둥': ['22.880', 0.56, 0, '23.440', 'exact'], '콘크리트 기초': ['4.300', 0, 1.7, '2.600', 'exact'], '지붕면 기운 넓이': ['50.000', 10, 0, '60.000', 'exact'],
  });
  // 한 판에서만 정한 설정으로 둘 다 셌다고 말한다
  expect([d.asks, d.lone.map((x) => [x.src, x.from]), d.left]).toEqual([{ set: false, align: false }, [['frame', 'now'], ['slab', 'now'], ['roof', 'now']], []]);
});

it('지붕이 아닌 평면에 물매를 넣어도 셈이 끝난다', () => {
  // 기둥 여섯과 보의 줄들: 낮아지는 쪽을 더하고 버리기를 끝없이 되풀이해 화면이 멈추던 꼴이다
  const d = draw({ beams: [0, 6000], feet: [[0, 'F1']], roof: 0 });
  for (const x of [0, 9000]) (d.layer('보').line(x - 150, 250, x - 150, 5750), d.line(x + 150, 250, x + 150, 5750));
  const { app, st } = planApp(d);
  roofOf(app, st).set({ pitch: '3/4' });
  expect(roofOf(app, st).cfg.pitch).toBe('3/4');
});
