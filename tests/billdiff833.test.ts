/** 833차: 두 판의 도면에서 늘고 준 물량과 금액(BILLQTY의 견주기) — 자리로 겹치는 셈, 설정과 원점과 단위가 다르면 묻기, 읽지 못한 것을 줄었다고 하지 않기, 단가의 차이, 짝짓기, 구역, 엑셀의 장들. 답은 손셈이다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { type BillQty, billFor } from '../src/app/bill';
import { type BillDiff, diffWith } from '../src/app/billdiff';
import { coatFor } from '../src/app/coat';
import { finishesIn } from '../src/app/roomstuff-ui';
import { paveFor } from '../src/app/pave';
import { prefSet } from '../src/app/prefstore';
import { roomsOf } from '../src/app/roomcmd';
import { wallsOf } from '../src/app/wallqty';
import { MODEL_SPACE } from '../src/core/model';
import { agreed, overlay, trustOf } from '../src/edit/bill/overlay';
import type { Piece } from '../src/edit/zone/cut';
import { pickerOf } from './app/nestmodel';
import { PlanDoc, planApp } from './plansheet';

beforeEach(() => {
  globalThis.localStorage?.clear?.();
  prefSet('opencad.bill.prices.v1', null);
});
type XY = [number, number];
const box = (x0: number, y0: number, x1: number, y1: number): { x: number; y: number }[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x: x!, y: y! }));

describe('자리로 겹치는 셈', () => {
  const H = 2.7;
  /** 벽의 네모(mm)와 문(벽을 따라 처음과 끝, 높이 m). v = m² */
  const wall = (x0: number, y0: number, x1: number, y1: number, holes: [number, number, number][] = []): Piece => {
    const flat = x1 - x0 > y1 - y0;
    const less = holes.map(([a, b, h]) => ({ v: ((b - a) / 1000) * h, loop: flat ? box(x0 + a, y0, x0 + b, y1) : box(x0, y0 + a, x1, y0 + b) }));
    return { k: 'wall', id: 'w', v: (Math.max(x1 - x0, y1 - y0) / 1000) * H - less.reduce((n, q) => n + q.v, 0), loops: [box(x0, y0, x1, y1)], less, mid: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, t: Math.min(x1 - x0, y1 - y0) };
  };
  const area = (x0: number, y0: number, x1: number, y1: number): Piece => ({ k: 'area', id: 'a', v: ((x1 - x0) * (y1 - y0)) / 1e6, loops: [box(x0, y0, x1, y1)] });
  const line = (...p: XY[]): Piece => ({ k: 'line', id: 'l', v: p.slice(1).reduce((n, q, i) => n + Math.hypot(q[0] - p[i]![0], q[1] - p[i]![1]) / 1000, 0), pts: p.map(([x, y]) => ({ x, y })) });
  const spot = (x: number, y: number): Piece => ({ k: 'spot', id: 's', v: 1, at: { x, y } });
  /** [없어진 것, 새것, 같은 자리에서 준 것, 같은 자리에서 는 것, 비낀 수] */
  const got = (was: Piece[], now: Piece[], tol = 10): number[] => ((o) => [...([['was', false], ['now', false], ['was', true], ['now', true]] as const).map(([s, same]) => Math.round(o[s].bits.reduce((n, b) => n + (b.same === same ? b.v : 0), 0) * 1e6) / 1e6), o.now.moved.size])(overlay(was, now, tol));

  it('벽: 옮긴 벽은 헌 것과 새것이고, 넣은 거리 안으로 비낀 것과 귀의 임자가 바뀐 것은 그대로다. 문은 놓인 데에서만', () => {
    const w = wall(0, 0, 5000, 200);
    expect({
      그대로: got([w], [w]), 옮김: got([w], [wall(0, 900, 5000, 1100)]), 비낌: got([w], [wall(0, 5, 5000, 205)]), 조금옮김: got([w], [wall(0, 30, 5000, 230)]), 늘임: got([w], [wall(0, 0, 7000, 200)]),
      나눔: got([w], [wall(0, 0, 2000, 200), wall(2000, 0, 5000, 200)]), 귀: got([w, wall(0, 200, 200, 4000)], [wall(200, 0, 5000, 200), wall(0, 0, 200, 4000)]),
      문을냄: got([w], [wall(0, 0, 5000, 200, [[1000, 1900, 2.1]])]), 문을옮김: got([wall(0, 0, 5000, 200, [[1000, 1900, 2.1]])], [wall(0, 0, 5000, 200, [[3000, 3900, 2.1]])]), 두께: got([w], [wall(0, 0, 5000, 250)]),
    }).toEqual({
      그대로: [0, 0, 0, 0, 0], 옮김: [13.5, 13.5, 0, 0, 0], 비낌: [0, 0, 0, 0, 1], 조금옮김: [13.5, 13.5, 0, 0, 0], 늘임: [0, 5.4, 0, 0, 0], 나눔: [0, 0, 0, 0, 0], 귀: [0, 0, 0, 0, 0],
      문을냄: [0, 0, 1.89, 0, 0], 문을옮김: [0, 0, 1.89, 1.89, 0], 두께: [13.5, 13.5, 0, 0, 0],
    });
  });
  it('면 · 선 · 하나씩 세는 것: 칸막이는 그 자리의 바닥만 줄이고, 두 번 그은 것은 하나가 준 것이다', () => {
    const l = line([0, 0], [4000, 0]);
    expect({
      나눈방: got([area(0, 0, 6000, 4000)], [area(0, 0, 3000, 4000), area(3150, 0, 6000, 4000)]), 비낀면: got([area(0, 0, 3000, 4000)], [area(6, -6, 3006, 3994)]), 줄인선: got([l], [line([1000, 0], [4000, 0])]), 거꾸로: got([l], [line([4000, 0], [0, 0])]),
      겹친선: got([l, l], [l]), 점: got([spot(0, 0), spot(1000, 0), spot(2000, 0)], [spot(4, 0), spot(1000, 300)]), 모르는자리: ((o) => [o.was.lost, o.now.lost])(overlay([{ k: 'lost', id: '', v: 3 }], [{ k: 'lost', id: '', v: 1 }], 10)),
    }).toEqual({ 나눈방: [0.6, 0, 0, 0, 0], 비낀면: [0, 0, 0, 0, 1], 줄인선: [1, 0, 0, 0, 0], 거꾸로: [0, 0, 0, 0, 0], 겹친선: [0, 0, 4, 0, 0], 점: [2, 1, 0, 0, 1], 모르는자리: [3, 1] });
  });
});

/** 앞 판과 지금 판을 함께 연 앱 */
function two(was: PlanDoc, now: PlanDoc) {
  const [a, b] = [planApp(was), planApp(now)];
  const pickers = new Map([a, b].map(({ st }) => [st.doc, pickerOf(st.doc)]));
  Object.assign(b.app, { docs: [b.st, a.st], edited: new Set(), activated: new Set(), ensureScene: async () => {}, pickerFor: (st: typeof a.st) => pickers.get(st.doc) });
  [a.st.saveName, b.st.saveName] = ['앞.dwg', '지금.dwg'];
  return { app: b.app, was: a.st, now: b.st };
}
/** 안쪽 6,000 × 3,800에 벽 200인 방. x = 칸막이(200)의 왼쪽 면, s = 단위, at = 원점(mm), open = 아래 벽에서 틔운 구간 */
function plan(x: number | null, { s = 1, at = [0, 0] as XY, open = null as XY | null, name = '화장실' } = {}): PlanDoc {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', s === 1 ? 4 : 1);
  d.at = { x: at[0] * s, y: at[1] * s, s, turn: 0 };
  d.layer('벽체');
  const shut = (x0: number, x1: number, y: number): void => (open && y <= 0 && x0 < open[0] && x1 > open[1] ? (d.line(x0, y, open[0], y), d.line(open[1], y, x1, y)) : d.line(x0, y, x1, y)) as never;
  shut(-200, 6200, -200);
  for (const [a, b] of x === null ? [[0, 6000]] : [[0, x], [x + 200, 6000]]) (shut(a!, b!, 0), d.line(a!, 3800, b!, 3800), d.line(a!, 0, a!, 3800), d.line(b!, 0, b!, 3800));
  if (open) for (const q of open) d.line(q, -200, q, 0);
  d.path([6200, -200], [6200, 4000], [-200, 4000], [-200, -200]);
  d.layer('글').text(name, x === null ? 3000 : x / 2, 1900, { h: 200, align: 1 });
  if (x !== null) d.text('거실', (x + 6200) / 2, 1900, { h: 200, align: 1 });
  return d;
}
/** 벽과 화장실의 바닥 방수를 센 내역서와 견준 것 */
async function walls(was: PlanDoc, now: PlanDoc, tall: [number | null, number] = [null, 2700]) {
  const t = two(was, now);
  const count = (st: typeof t.now, h: number): void => {
    wallsOf(t.app, st).set({ tall: h, door: 2100, window: 1200 });
    const q = coatFor(t.app, st);
    q.plan.set({ tall: h });
    const c = q.add('바닥 방수', { how: 'area', plies: 1, waste: 0, laps: false } as never);
    q.setPut(c.id, '화장실', { floor: true } as never);
  };
  count(t.now, tall[1]);
  if (tall[0]) count(t.was, tall[0]);
  const bill = billFor(t.app, t.now);
  await bill.load();
  const d = diffWith(t.app, bill, t.was)!;
  await d.load();
  return { ...t, bill, d };
}
const told = (d: BillDiff): unknown[] => d.delta!.rows.map((r) => [r.name, r.a, Number(r.up) / 1000, Number(r.down) / 1000, r.b, r.sure]);

describe('두 판', () => {
  it('헐고 다른 데에 세운 벽은 차이가 0이라도 늘어난 것과 줄어든 것이다. 센 적이 없는 앞 판은 지금 설정으로 센다', async () => {
    const { d } = await walls(plan(2000), plan(3500));
    // 겉 6.4 × 4.2의 둘레 벽은 가운데로 20.4 m, 칸막이는 3.8 m. 화장실은 2 × 3.8에서 3.5 × 3.8로
    expect([d.asks, d.lone.map((x) => [x.src, x.from]), told(d)]).toEqual([{ set: false, align: false }, [['wall', 'now'], ['coat', 'now']], [['200 mm \u00b7 벽체', '65.340', 10.26, 10.26, '65.340', 'exact'], ['바닥 방수', '7.600', 5.7, 0, '13.300', 'exact']]]);
    // 그 자리로: 헌 벽은 앞의 자리에, 새 벽은 지금의 자리에
    expect(d.delta!.rows[0]!.spots.map((s) => [s.side, s.same, ((l) => [Math.min(...l), Math.max(...l)])((s.shape as { quads: { x: number }[][] }).quads.flat().map((p) => Math.round(p.x)))])).toEqual([['was', false, [2000, 2200]], ['now', false, [3500, 3700]]]);
  });
  it('벽 높이를 다르게 넣었으면 무엇이 다른지 말하고, 고르기 전에는 답하지 않는다', async () => {
    const { d } = await walls(plan(2000), plan(3500), [2500, 2700]);
    expect([d.delta, d.asks.set, d.diffs.map((x) => [x.src, x.name, x.was, x.now])]).toEqual([null, true, [['wall', '벽 높이(mm)', '2500', '2700'], ['coat', '천장 높이(mm)', '2500', '2700']]]);
    d.put({ side: 'was' });
    await d.load();
    // 둘 다 2.5 m로: 늘어난 벽이 없다
    expect([told(d)[0], d.asks.set]).toEqual([['200 mm \u00b7 벽체', '60.500', 9.5, 9.5, '60.500', 'exact'], false]);
  });
  it('원점과 단위가 다르면 얼마나 다른지 말하고, 맞추면 바뀐 것만 남는다', async () => {
    const { d } = await walls(plan(2000), plan(3500, { s: 1 / 25.4, at: [12000, -700] }));
    expect([d.delta, d.asks, d.units, d.guess && [Math.round(d.guess.x), Math.round(d.guess.y)]]).toEqual([null, { set: false, align: true }, { was: 'mm', now: 'in', same: false }, [12000, -700]]);
    d.put({ align: { on: true, x: 12000, y: -700 } });
    await d.load();
    expect(told(d)).toEqual([['200 mm \u00b7 벽체', '65.340', 10.26, 10.26, '65.340', 'exact'], ['바닥 방수', '7.600', 5.7, 0, '13.300', 'exact']]);
  });
  it('지금 판에서 방을 읽지 못했으면 줄었다고 하지 않는다', async () => {
    // 아래 벽을 3.4 m 틔워 방이 닫히지 않는다: 둘레의 나머지 선은 그대로다
    const { d } = await walls(plan(null), plan(null, { open: [1300, 4700] }));
    const r = d.delta!.rows.find((x) => x.name === '바닥 방수')!;
    expect([r.a, r.down, r.downDark, r.sure, d.diffText(r), d.notes(r).some((t) => /읽지 못한 것/.test(t))]).toEqual(['22.800', 22800n, 22800n, 'least', '\u2265 \u221222.800', true]);
    // 벽은 3.4 m가 줄었다. 3 m보다 넓게 트인 데를 벽으로 보지 않았다고 지금 판에서만 말하므로 「적어도」다
    expect(told(d)[0]).toEqual(['200 mm \u00b7 벽체', '55.080', 0, 9.18, '45.900', 'least']);
  });
  it('작은 방도 같다: 문의 자리는 두 판 모두 선이 없어 셈에 넣지 않는다. 정말 헐린 방은 읽지 못한 것이 아니다', async () => {
    /** 안쪽 3,700 × 1,800, 위 벽에 문 900. open = 아래 벽을 3.2 m 틔움. 오른쪽에 거실 4,000, kind가 헐림이면 화장실이 없다 */
    const draw = (kind: '그대로' | '틔움' | '헐림'): PlanDoc => {
      const d = new PlanDoc();
      d.doc.header.set('$INSUNITS', 4);
      d.layer('벽체');
      const gone = kind === '헐림';
      const x = gone ? 3700 : -200;
      for (const y of [-200, 0]) {
        if (kind === '틔움') (d.line(y ? x : 0, y, 250, y), d.line(3450, y, y ? 7900 : 3700, y));
        else if (y) d.line(x, y, 7900, y);
        else if (!gone) d.line(0, y, 3700, y);
      }
      if (kind === '틔움') for (const q of [250, 3450]) d.line(q, -200, q, 0);
      if (!gone) {
        for (const [y, x0, x1] of [[1800, 0, 3700], [2000, -200, 7900]] as const) (d.line(x0, y, 1000, y), d.line(1900, y, x1, y));
        for (const q of [1000, 1900]) d.line(q, 1800, q, 2000);
        (d.line(0, 0, 0, 1800), d.line(3700, 0, 3700, 1800));
        d.layer('글').text('화장실', 1800, 900, { h: 200, align: 1 });
      } else d.line(3700, 2000, 7900, 2000);
      d.layer('벽체').path([x, 2000], [x, -200]);
      (d.line(7900, -200, 7900, 2000), d.rect([3900, 0, 7700, 1800]));
      d.layer('글').text('거실', 5800, 900, { h: 200, align: 1 });
      return d;
    };
    const wet = async (kind: '틔움' | '헐림'): Promise<unknown> => ((r) => [r.a, r.down, r.downDark, r.sure])((await walls(draw('그대로'), draw(kind))).d.delta!.rows.find((x) => x.name === '바닥 방수')!);
    // 3.7 × 1.8 = 6.66
    expect([await wet('틔움'), await wet('헐림')]).toEqual([['6.660', 6660n, 6660n, 'least'], ['6.660', 6660n, 0n, 'exact']]);
  });
  it('이름을 붙인 벽에 다른 두께가 더해져도 있던 벽은 그대로다', async () => {
    const t = two(plan(2000), plan(2000));
    const k = { t: 200, layer: '벽체', pat: '', mark: '', name: '조적벽', off: false, tall: null };
    wallsOf(t.app, t.now).set({ tall: 2700 });
    const q = wallsOf(t.app, t.now);
    q.setKind(q.groups[0]!, { name: '조적벽' });
    // 지금 판에 100짜리 칸막이 하나(3.8 m)를 더한다
    const { st } = { st: t.now };
    st.session.commit({ label: 'L', ops: [[4000, 4000], [4100, 4100]].map(([x0, x1]) => ({ kind: 'add', block: MODEL_SPACE, entity: { ...(st.doc.blocks.get(MODEL_SPACE)!.entities[0] as object), handle: st.session.newHandle(), type: 'LINE', layer: '벽체', start: { x: x0, y: 0, z: 0 }, end: { x: x1, y: 3800, z: 0 } } }) as never) });
    Object.assign(t.app, { pickerFor: (s: typeof st) => pickerOf(s.doc) });
    q.load();
    q.setKind(q.groups.find((g) => Math.abs(g.t - 100) < 1)!, { ...k, t: 100 });
    const bill = billFor(t.app, t.now);
    await bill.load();
    const d = diffWith(t.app, bill, t.was)!;
    await d.load();
    expect(told(d).concat([d.notes(d.delta!.rows[0]!)[0]])).toEqual([['조적벽', '65.340', 10.26, 0, '75.600', 'exact'], '앞 판의 이름: 조적벽 200 mm']);
  });
});

describe('금액과 이름', () => {
  /** 보도블록 네모(4 m 높이)들. 이름과 폭(m) */
  const yard = (...w: [string, number][]): PlanDoc => {
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    let x = 0;
    for (const [name, wide] of w) {
      d.layer('포장').rect([x, 0, x + wide * 1000, 4000]);
      d.layer('글').text(name, x + wide * 500, 1800, { h: 300, align: 1 });
      x += wide * 1000 + 1000;
    }
    return d;
  };
  const counted = (app: ReturnType<typeof two>['app'], st: ReturnType<typeof two>['now']): void => {
    let n = 0;
    paveFor(app, st).adopt({ slope: null, w: null, h: null, joint: null, waste: null, beds: [] } as never, () => `k${++n}`);
  };
  const priced = (bill: BillQty, by: Record<string, [string, string]>): void => bill.set({ places: 2, own: Object.fromEntries(Object.entries(by).map(([name, [one, waste]]) => [`${name}||m²`, { one, waste, p: [null, null, null] }])) as never });
  it('물량의 차이는 앞의 단가로, 단가의 차이는 지금 물량으로: 더하면 금액의 차이다. 할증이 다르면 묻는다', async () => {
    const t = two(yard(['보도블록', 10]), yard(['보도블록', 12]));
    counted(t.app, t.now);
    const bill = billFor(t.app, t.now);
    await bill.load();
    priced(bill, { 보도블록: ['120', '0'] });
    priced(billFor(t.app, t.was), { 보도블록: ['100', '5'] });
    const d = diffWith(t.app, bill, t.was)!;
    await d.load();
    expect([d.delta, d.diffs.map((x) => [x.src, x.name])]).toEqual([null, [['', '할증 \u00b7 이름 \u00b7 공종']]]);
    d.put({ side: 'now' });
    await d.load();
    const [r] = d.delta!.rows;
    // 40 → 48 m². 앞 4,000, 8 m² × 100 = 800, 단가 48 × 20 = 960, 지금 5,760
    expect([r!.a, r!.up, r!.down, r!.b, r!.p0, r!.p1, r!.cash, d.priced]).toEqual(['40.00', 800n, 0n, '48.00', '100', '120', { a: 4000n, up: 800n, down: 0n, price: 960n, b: 5760n }, true]);
    expect(d.sheet((w) => w).slice(1).map((l) => [l[0], ...l.slice(9, 13)])).toEqual([['보도블록', '800', '0', '960', '1,760'], ['합계', '800', '0', '960', '1,760'], ['앞 판', '', '', '', '4,000'], ['지금 판', '', '', '', '5,760']]);
    const book = d.book((w) => w);
    expect(book.map((s) => s.name)).toEqual(['차이', '앞 판', '지금 판', '늘어난 것', '줄어든 것']);
    expect(book[0]!.rows[1]!.slice(3, 13).map((c) => (typeof c === 'string' ? c : `${c.v}|${c.f ?? ''}`))).toEqual(["40.00|'앞 판'!D2", "8.00|SUM('늘어난 것'!D2:D2)", '0.00|0', '48.00|ROUND(D2+E2-F2,2)', '8.00|ROUND(E2-F2,2)', '100|', '800|ROUND(ROUND(E2*I2,7),0)', '0|ROUND(ROUND(F2*I2,7),0)', "960|'지금 판'!F2-'앞 판'!F2-(J2-K2)", '1760|J2-K2+L2']);
  });
  it('이름이 바뀐 품목은 없어진 것과 새것이고, 사람이 짝지으면 한 품목이다. 한 판에만 있는 재료는 모르는 것이 아니다', async () => {
    const t = two(yard(['보도블록', 10], ['잔디', 3]), yard(['점토블록', 10]));
    counted(t.app, t.now);
    counted(t.app, t.was);
    const bill = billFor(t.app, t.now);
    await bill.load();
    const d = diffWith(t.app, bill, t.was)!;
    await d.load();
    expect([d.asks.set, told(d)]).toEqual([false, [['점토블록', null, 40, 0, '40.000', 'exact'], ['보도블록', '40.000', 0, 40, null, 'exact'], ['잔디', '12.000', 0, 12, null, 'exact']]]);
    d.put({ pairs: [[d.delta!.rows[1]!.was!.ids[0]!, d.delta!.rows[0]!.now!.ids[0]!]] });
    await d.load();
    expect(told(d)).toEqual([['점토블록', '40.000', 0, 0, '40.000', 'exact'], ['잔디', '12.000', 0, 12, null, 'exact']]);
  });
  it('구역마다 나눈 늘고 준 것을 더하면 모두와 같다', async () => {
    const t = two(yard(['보도블록', 10]), yard(['보도블록', 12], ['잔디', 3]));
    counted(t.app, t.now);
    const bill = billFor(t.app, t.now);
    await bill.load();
    priced(bill, { 보도블록: ['100', '0'], 잔디: ['10', '0'] });
    bill.set({ zones: { ...bill.cfg.zones, on: true, list: [{ name: '1공구', h: '', pts: [[-1000, -1000], [11000, -1000], [11000, 9000], [-1000, 9000]] }] } });
    const d = diffWith(t.app, bill, t.was)!;
    await d.load();
    const z = d.zones(d.rows)!;
    // 늘어난 2 m 폭 가운데 1 m가 1공구. 잔디는 모두 밖
    expect([z.names.slice(0, 2), z.by.map((x) => [x.row.name, x.up.slice(0, 2)]), z.cash.slice(0, 2)]).toEqual([['1공구', '구역 밖'], [['보도블록', [400n, 400n]], ['잔디', [0n, 1200n]]], [400n, 520n]]);
  });
});

it('방 면적표: 앞 판에서 연 적이 없으면 지금 판의 방 자리에서 재고, 그렇다고 말한다', async () => {
  const draw = (x: number | null): PlanDoc => {
    const d = plan(x, { name: '안방' });
    const table = [['실명', '바닥', '걸레받이', '벽', '천장'], ['안방', '강마루', 'PVC', '벽지', '텍스'], ['거실', '강마루', 'PVC', '벽지', '텍스']];
    d.layer('표');
    table.forEach((row, i) => row.forEach((w, k) => (d.rect([20000 + k * 3000, -700 - i * 700, 23000 + k * 3000, -i * 700]), d.text(w, 21500 + k * 3000, -350 - i * 700, { h: 200, align: 1 }))));
    return d;
  };
  const t = two(draw(null), draw(2000));
  expect(finishesIn(t.now).length).toBeGreaterThan(0);
  const rooms = roomsOf(t.app);
  const list = rooms.list(t.now);
  [list.looked, list.finish] = [true, { ...list.finish, on: true, tall: 2400 }];
  for (const x of [1000, 4000]) rooms.add(list, { space: MODEL_SPACE, vp: '', p: { x, y: 700 }, px: 20, view: [-4000, -4000, 9000, 8000], to: (v: unknown) => v } as never);
  await rooms.fresh(list);
  const bill = billFor(t.app, t.now);
  await bill.load();
  const d = diffWith(t.app, bill, t.was)!;
  await d.load();
  // 칸막이 200이 바닥 0.2 × 3.8을 덮고, 걸레받이는 벽에 닿은 0.4 m가 줄고 두 면 7.6 m가 는다
  expect([d.sought, told(d)]).toEqual([{ side: 'was', n: 1, lost: 0 }, [['강마루', '22.800', 0, 0.76, '22.040', 'exact'], ['PVC', '19.600', 7.6, 0.4, '26.800', 'exact'], ['벽지', '47.040', 18.24, 0.96, '64.320', 'exact'], ['텍스', '22.800', 0, 0.76, '22.040', 'exact']]]);
  // 다시 잰 방은 목록에도 기록에도 남지 않는다
  expect([rooms.known(t.was), list.rooms.length]).toEqual([undefined, 2]);
});

describe('834차: 두 판의 원점', () => {
  it('근거가 모자라거나 비슷하게 맞는 거리가 둘이면 권하지 않는다', () => {
    const t = (n: number, stay: number, of: number, next = stay): string => trustOf({ x: 0, y: 0, n, stay, of, next });
    expect({
      넷넘게: t(8, 0, 10, 3), 하나뿐: t(1, 0, 9), 셋: t(3, 0, 6), 셋에하나안됨: t(6, 0, 30, 1), 비슷한것이둘: t(10, 0, 12, 9), 겉벽만그대로: t(2, 1, 8), 셋대하나: t(3, 1, 9), 그대로가더많음: t(5, 5, 9), 아무것도안맞음: t(0, 0, 9), 부재셋이모두바뀜: t(0, 0, 3), 그대로인것도많음: t(6, 5, 9), 많이옮김: t(12, 1, 40, 3),
    }).toEqual({ 넷넘게: 'move', 하나뿐: 'ask', 셋: 'ask', 셋에하나안됨: 'ask', 비슷한것이둘: 'ask', 겉벽만그대로: 'keep', 셋대하나: 'keep', 그대로가더많음: 'keep', 아무것도안맞음: 'ask', 부재셋이모두바뀜: 'keep', 그대로인것도많음: 'ask', 많이옮김: 'ask' });
  });
  it('이름은 둘 넘게, 셋에 둘 넘게 한 거리를 말할 때만', () => {
    const m = (...l: number[]): Map<string, number> => new Map(l.map((v, i) => [`X${i + 1}`, v]));
    expect([agreed(m(0, 5000, 9000), m(700, 5700, 9700), 5), agreed(m(0, 5000, 9000, 12000), m(700, 5700, 9700, 12100), 5), agreed(m(0, 5000), m(700, 5900), 5), agreed(m(0), m(700), 5)]).toEqual([{ d: 700, names: ['X1', 'X2', 'X3'] }, { d: 700, names: ['X1', 'X2', 'X3'] }, null, null]);
  });
  // 폭이 600 늘고 칸막이를 옮긴 평면: 왼쪽 벽이 맞는 거리와 오른쪽 벽이 맞는 거리가 하나씩이라 많이 겹친 쪽이 맞는 쪽이 아니다
  const grown = (w: number, x: number, at: XY, axes = false): PlanDoc => {
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    d.at = { x: at[0], y: at[1], s: 1, turn: 0 };
    d.layer('벽체').path([-200, -200], [w + 200, -200], [w + 200, 4000], [-200, 4000], [-200, -200]);
    d.path([0, 0], [x, 0], [x, 3800], [0, 3800], [0, 0]);
    d.path([x + 100, 0], [w, 0], [w, 3800], [x + 100, 3800], [x + 100, 0]);
    d.layer('글').text('화장실', x / 2, 1900, { h: 200, align: 1 });
    if (axes) {
      d.layer('중심선');
      [-100, x + 50, w + 100].forEach((v, i) => d.axis(['X1', 'X1a', 'X2'][i]!, v, false, -2500, 5000));
      [-100, 3900].forEach((v, i) => d.axis(`Y${i + 1}`, v, true, -2500, w + 1500));
    }
    return d;
  };
  it('모르면 답하지도 권하지도 않고, 맞추면 답한다', async () => {
    const { d } = await walls(grown(6000, 2000, [0, 0]), grown(6600, 2400, [12000, -700]));
    expect([d.delta, d.asks.align, d.guess, d.vague?.stay]).toEqual([null, true, null, 0]);
    d.put({ align: { on: true, x: 12000, y: -700, sure: true } });
    await d.load();
    // 둘레 벽의 오른쪽 4.0 m가 옮겨 가고 위아래가 0.6 m씩 늘었다(높이 2.7)
    expect([d.asks.align, told(d).filter((r) => (r as string[])[0] === '200 mm \u00b7 벽체').map((r) => (r as unknown[]).slice(2, 4))]).toEqual([false, [[13.5, 10.26]]]);
  });
  it('원점이 같으면 묻지 않는다', async () => {
    const { d } = await walls(grown(6000, 2000, [0, 0]), grown(6600, 2400, [0, 0]));
    expect([d.asks.align, !!d.delta, d.guess && [d.guess.x, d.guess.y]]).toEqual([false, true, [0, 0]]);
  });
  it('두 판에 같은 이름의 축이 있으면 그것이 먼저다: 옮긴 축 하나는 빼고', async () => {
    const { d } = await walls(grown(6000, 2000, [0, 0], true), grown(6000, 2400, [12000, -700], true));
    expect([d.delta, d.guess && [d.guess.x, d.guess.y, d.guess.by, d.guess.names]]).toEqual([null, [12000, -700, 'axis', ['X1', 'X2', 'Y1', 'Y2']]]);
    d.put({ align: { on: true, x: 12000, y: -700 } });
    await d.load();
    expect([d.asks.align, !!d.delta]).toEqual([false, true]);
  });
  it('축이 없고 이름과 크기가 같은 구역이 있으면 그것이다', async () => {
    const t = await walls(grown(6000, 2000, [0, 0]), grown(6600, 2400, [12000, -700]));
    const zone = (x: number, y: number): { name: string; h: string; pts: [number, number][] } => ({ name: '1공구', h: '', pts: [[x - 200, y - 200], [x + 3000, y - 200], [x + 3000, y + 4000], [x - 200, y + 4000]] });
    const old = billFor(t.app, t.was);
    old.set({ zones: { ...old.cfg.zones, on: true, list: [zone(0, 0)] } });
    t.bill.set({ zones: { ...t.bill.cfg.zones, on: true, list: [zone(12000, -700)] } });
    await t.d.load();
    expect(t.d.guess && [t.d.guess.x, t.d.guess.y, t.d.guess.by, t.d.guess.names]).toEqual([12000, -700, 'zone', ['1공구']]);
  });
});
