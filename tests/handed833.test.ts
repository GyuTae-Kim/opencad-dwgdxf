/** 833차: 앞 차수의 자들이 찾은 것 — 중심이 몇 mm 비킨 두 호가 만나는 데, 두 문 사이의 짧은 벽, 한 줄에만 놓인 등의 사이, 긴 선이 곁을 지나는 화살표와, 보 · 기둥 · 기초 · 슬래브 · 지붕의 물량을 구역마다 나누기. 답은 손셈이다 */
import { beforeEach, expect, it } from 'vitest';
import { BillQty } from '../src/app/bill';
import { frameOf } from '../src/app/frame';
import { prefSet } from '../src/app/prefstore';
import { roofOf } from '../src/app/roof';
import { slabOf } from '../src/app/slab';
import { pieceToCurve } from '../src/edit/hatch/curves';
import { arrange } from '../src/edit/hatch/graph';
import { arrange as lay } from '../src/edit/light/lay';
import { arrowsIn } from '../src/edit/roof/arrow';
import { readWalls } from '../src/edit/wallqty/read';
import { PlanDoc, planApp } from './plansheet';

beforeEach(() => {
  globalThis.localStorage?.clear?.();
  prefSet('opencad.bill.prices.v1', null);
});

it('반지름이 거의 같고 중심이 4 mm 비킨 두 호는 정말 만나는 데에서 나눈다', () => {
  // 면마다 닫힌 폴리선으로 그린 배치도의 둥근 귀: 같은 귀를 두 번 그린 것이 1 mm씩 어긋났다. 전에는 중심을 이은 줄 위, 호에서 1.2 m 떨어진 데에 점을 찍어 잔디 0.57 m²가 보도로 넘어갔다
  const arc = (x: number, y: number, r: number, a0 = 0, sw = Math.PI / 2) => pieceToCurve({ k: 'arc', c: { x, y }, r, a0, sw } as never)!;
  const off = (c: { x: number; y: number; r: number }[], list: Parameters<typeof arrange>[0]): number => ((g) => g.vx.reduce((m, x, i) => Math.max(m, c.reduce((n, q) => Math.min(n, Math.abs(Math.hypot(x - q.x, g.vy[i]! - q.y) - q.r)), Infinity)), 0))(arrange(list, { mergeTol: 3, sampleTol: 0.5, gapTol: 0 }));
  const at = (x: number, y: number, r: number): { x: number; y: number; r: number } => ({ x, y, r });
  // 안에서 1 mm 작은 호가 4 mm 비켜 놓여 이 구간에서는 만나지 않는 둘 · 서로 지나는 둘 · 안에서 2 mm까지 다가가기만 하는 둘 · 밖에서 맞닿은 두 동그라미
  const pair = (x: number, y: number, r: number, a0 = 0, sw = Math.PI / 2): number => off([at(0, 0, 1600), at(x, y, r)], [arc(0, 0, 1600, a0, sw), arc(x, y, r, a0, sw)]);
  expect([pair(3, 2.6, 1599) < 2, pair(3, 2.6, 1601, 1, 3) < 2, pair(3, 2.6, 1606) < 7, off([at(0, 0, 1000), at(1999, 0, 1000)], [arc(0, 0, 1000, -1, 2), arc(1999, 0, 1000, 2, 2)]) < 1]).toEqual([true, true, true, true]);
});

it('두 문 사이에 남은 짧은 벽은 옆면이 1 mm쯤 비껴도 벽이다', () => {
  // 고치기 전에 틀리던 꼴(자 r829/coat의 씨 549133)은 문짝과 이웃한 벽까지 있어야 나온다. 여기서는 고친 뒤에도 전에 맞던 것이 그대로인지 본다
  type Seg = [number, number, number, number];
  /** 4 m 폭의 방 둘 사이의 두께 100인 벽에 문 둘(900), 그 사이에 550. stub = 그 550의 네 선: 아래 면 · 위 면 · 왼쪽 옆면 · 오른쪽 옆면 */
  const plan = (stub: Seg[]): Seg[] => [
    [0, 0, 4000, 0], [-200, -200, 4200, -200], [4200, -200, 4200, 6200], [4200, 6200, -200, 6200], [-200, 6200, -200, -200], [0, 6000, 4000, 6000], [0, 0, 0, 3000], [4000, 0, 4000, 3000], [0, 3100, 0, 6000], [4000, 3100, 4000, 6000],
    [0, 3000, 800, 3000], [0, 3100, 800, 3100], [800, 3000, 800, 3100], [3150, 3000, 3150, 3100], [3150, 3000, 4000, 3000], [3150, 3100, 4000, 3100], ...stub,
  ];
  const TRUE: Seg[] = [[1700, 3000, 2250, 3000], [1700, 3100, 2250, 3100], [1700, 3000, 1700, 3100], [2250, 3000, 2250, 3100]];
  // 끝마다 0.5 mm 안으로 흔든 것: 오른쪽 옆면이 1 mm 비껴 가로로 본 벽의 방향이 0.6° 기운다
  const SHAKEN: Seg[] = [[2250.1, 2999.6, 1700.3, 3000.5], [1700.5, 3100.5, 2250.5, 3100], [1700, 3100.2, 1700.5, 3000.3], [2250.9, 3000.3, 2249.9, 3100.6]];
  const walls = (l: readonly Seg[]) => ((w) => [w.rooms.map((r) => Math.round(r.area / 1e3) / 1e3).sort((a, b) => a - b), w.faults.map((f) => f.why), w.spans.filter((s) => Math.round(s.look.t) === 100).map((s) => Math.round(s.long / 10) * 10)])(readWalls({ mm: 1, strokes: l.map(([a, b, c, e]) => ({ a: { x: a, y: b }, b: { x: c, y: e }, layer: '벽체', names: [], dashed: false, on: null })), bends: [], fills: [], labels: [] }, () => true, () => false, new Set(), false, { cut: true, plies: 'ask', own: [] })!);
  expect([walls(plan(TRUE)), walls(plan(SHAKEN))]).toEqual([[[11.6, 12], [], [4000]], [[11.6, 12], [], [4000]]]);
  // 두 면이 2 mm 어긋나게 끝난 긴 벽은 전과 같이 읽는다: 바깥벽의 문 900의 왼쪽 끝
  const skew = (d: number): Seg[] => [[0, 0, 1000, 0], [1900, 0, 4000, 0], [-200, -200, 1000 + d, -200], [1900, -200, 4200, -200], [1000, 0, 1000 + d, -200], [1900, 0, 1900, -200], [4200, -200, 4200, 3200], [4200, 3200, -200, 3200], [-200, 3200, -200, -200], [4000, 0, 4000, 3000], [4000, 3000, 0, 3000], [0, 3000, 0, 0]];
  expect([0, 2.2].map((d) => walls(skew(d)))).toEqual(Array(2).fill([[12], [], []]));
});

it('바깥 줄이 모두 벽에 걸려 한 줄에만 놓인 등은 한 줄로 본다', () => {
  const box = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x: x!, y: y! }));
  // 폭 2,790의 방에서 오른쪽 줄은 모두 보에 걸린다. 두 줄의 사이 990으로 「가장 먼 사이 2,500」을 지켰다고 하지 않는다
  const got = lay({ ring: [[840, 0], [2790, 0], [2790, 3280], [1950, 4120], [0, 4120], [0, 840]].map(([x, y]) => ({ x: x!, y: y! })), inner: [] } as never, 0, { n: 2, w: 600, d: 600, wall: 900, most: 2500, lines: [], blocks: [box(1520, -100, 1920, 5120)] })!;
  expect([new Set(got.pts.map((p) => p.x)).size, got.su, got.wide]).toEqual([1, 2790, true]);
});

it('화살표의 촉 끝에서 6 mm 곁을 지나는 긴 선은 화살표를 지우지 않는다. 마루와 추녀 둘은 화살표가 아니다', () => {
  const at = (...l: [number, number, number, number][]) => arrowsIn(l.map(([a, b, c, d]) => ({ a: { x: a, y: b }, b: { x: c, y: d } })), []).length;
  const arrow: [number, number, number, number][] = [[0, 0, 900, 0], [900, 0, 720, 72], [900, 0, 720, -72]];
  expect([at(...arrow), at(...arrow, [-3000, -78, 5000, -78]), at(...arrow, [-3000, -73, 5000, -73])]).toEqual([1, 1, 0]);
  // 6 × 4 m 모임지붕: 마루 2 m와 추녀, 처마
  expect(at([2000, 2000, 4000, 2000], [4000, 2000, 6000, 0], [4000, 2000, 6000, 4000], [0, 0, 6000, 0], [6000, 0, 6000, 4000], [6000, 4000, 0, 4000])).toBe(0);
});

it('보와 기둥, 기초와 슬래브, 지붕의 물량도 구역마다 나눈다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  const table = (rows: string[][], y: number): void => rows.forEach((row, i) => row.forEach((t, k) => (d.rect([k * 3000, y - 700 - i * 700, (k + 1) * 3000, y - i * 700]), d.text(t, (k + 0.5) * 3000, y - 350 - i * 700, { h: 200, align: 1 }))));
  table([['부호', '크기', '두께', '하부근'], ['F1', '2000x2000', '500', 'D16@200'], ['F2', '1000x1000', '300', 'D13@200']], -20000);
  d.layer('기초').rect([0, 0, 2000, 2000]);
  d.rect([6000, 0, 8000, 2000]);
  d.rect([10000, 0, 11000, 1000]);
  d.layer('부호').text('F1', 300, 300, { h: 250 });
  d.text('F1', 6300, 300, { h: 250 });
  d.text('F2', 10200, 300, { h: 250 });
  // 심에서 심까지 9 m인 보 하나와 기둥 둘. 안목 8.5 m 가운데 6.75 m가 왼쪽
  table([['부호', '크기', '주근', '띠철근'], ['C1', '500x500', '4-D22', 'D10@300']], -30000);
  table([['부호', '크기', '상부근', '하부근', '늑근'], ['G1', '400x700', '2-D22', '2-D22', 'D10@200']], -34000);
  d.layer('기둥');
  for (const x of [0, 9000]) (d.rect([x - 250, 15750, x + 250, 16250]), d.text('C1', x + 520, 16480, { h: 250, align: 1, layer: '부호' }));
  d.layer('보').line(250, 15800, 8750, 15800);
  d.line(250, 16200, 8750, 16200);
  d.text('G1', 4500, 16500, { h: 250, align: 1, layer: '부호' });
  // 10 × 4 m 외쪽 지붕(물매 3/4): 기운 넓이 50
  d.layer('지붕').rect([0, 10000, 10000, 14000]);
  const { st, app } = planApp(d);
  Object.assign(app, { ensureScene: async () => {} });
  frameOf(app, st).set({ slab: 0, tall: 3300 } as never);
  slabOf(app, st);
  roofOf(app, st).set({ pitch: '3/4', eave: 'low' } as never);
  const bill = new BillQty(app, st);
  await bill.load();
  const at = (x0: number, x1: number): [number, number][] => [[x0, -5000], [x1, -5000], [x1, 20000], [x0, 20000]];
  bill.set({ parts: true, zones: { ...bill.cfg.zones, on: true, list: [{ name: '가', h: '', pts: at(-1000, 7000) }, { name: '나', h: '', pts: at(7000, 30000) }] } });
  const rows = bill.zoned!.items.map((z) => [z.item.name, z.item.spec, z.by[0] ?? '', z.by[1] ?? '', z.rough]);
  // 보 0.4 × 0.7 × 8.5, 거푸집 1.8 × 8.5. 기둥 0.25 × 3.3, 거푸집 2 × 3.3 − 보가 닿은 0.28. 기초 F1 2 + 1, F2는 오른쪽에만. 지붕 50은 7 : 3
  expect([rows.filter((r) => r[0] !== '철근'), bill.zoned!.whole]).toEqual([[
    ['콘크리트', '기둥', '0.825', '0.825', false], ['콘크리트', '기초', '3.000', '1.300', false], ['콘크리트', '보', '1.890', '0.490', false],
    ['거푸집', '기둥', '6.320', '6.320', false], ['거푸집', '기초', '6.000', '3.200', false], ['거푸집', '보', '12.150', '3.150', false], ['지붕면', '기운 넓이', '35.000', '15.000', false],
  ], []]);
  // 철근은 길이와 넓이의 몫으로 나눈 어림이라고 말한다: F1의 D16은 3 : 1
  expect(rows.filter((r) => r[0] === '철근').map((r) => [r[1], r[4]])).toEqual([['D10', true], ['D13', true], ['D16', true], ['D22', true]]);
  expect(((r) => Number(r[2]) / Number(r[3]))(rows.find((r) => r[1] === 'D16')!)).toBeCloseTo(3, 3);
});
