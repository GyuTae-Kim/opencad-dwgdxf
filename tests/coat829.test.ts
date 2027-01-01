/** 829차: 방수 · 단열 · 미장의 물량(COATQTY) — 벽을 타고 오르는 높이, 문과 창, 문턱, 구석과 드레인의 덧바름, 기둥, 굽은 벽, 바깥에 닿는 벽, 켜와 버림, 모르는 것, 표와 내역서. 답은 손셈이다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { partsOf } from '../src/app/bill';
import { type CoatQty, coatFor, keyOf } from '../src/app/coat';
import { MODEL_SPACE } from '../src/core/model';
import { type Coat, type Got, type Put, lacksOf, upTo } from '../src/edit/coat/calc';
import { BLANK, cfgOf } from '../src/edit/coat/mark';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => void globalThis.localStorage?.clear?.());

/** 안이 3.0 × 2.0 m인 화장실과 2.9 × 2.0 m인 옆방. 바깥벽 200, 사이 벽 100에 문(폭 800), 왼쪽 벽에 창(폭 600) */
class Bath extends PlanDoc {
  constructor(next = '복도', unit = 4) {
    super();
    this.doc.header.set('$INSUNITS', unit);
    this.layer('벽체');
    this.path([0, 900], [0, 0], [6400, 0], [6400, 2400], [0, 2400], [0, 1500], [200, 1500], [200, 2200], [3200, 2200], [3200, 1200], [3300, 1200], [3300, 2200], [6200, 2200], [6200, 200], [3300, 200], [3300, 400], [3200, 400], [3200, 200], [200, 200], [200, 900], [0, 900]);
    this.layer('창문');
    for (const x of [0, 80, 120, 200]) this.line(x, 900, x, 1500);
    this.layer('문');
    this.line(3300, 400, 4100, 400);
    this.arc(3300, 400, 800, 0, 90);
    this.layer('글');
    this.text('화장실 1', 1700, 1900, { h: 200 });
    this.text(next, 5000, 1900, { h: 200 });
    this.text('F.D', 800, 600, { h: 100 });
  }
  app(): ReturnType<typeof planApp> {
    const got = planApp(this);
    Object.assign(got.app, { ensureScene: async () => {}, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
    return got;
  }
  open(coat: Partial<Coat>, put: Partial<Put>, plan: object = HIGH): CoatQty {
    const { st, app } = this.app();
    const q = coatFor(app, st);
    q.plan.set(plan);
    const c = q.add('도막방수', { plies: 2, per: 1.5, unit: 'kg', waste: 10, ...coat });
    q.setPut(c.id, '화장실', { floor: true, wall: 'high', h: 1500, sill: 50, ...put });
    return q;
  }
}
const HIGH = { door: 2000, window: 600, sill: 1200, tall: 2400 };
const WET = { laps: true, lap: 200, drain: 300, more: 1, sills: true };
const r3 = (v: number): number => Math.round(v * 1000) / 1000 + 0;
const m2 = (v: number): number => r3(v / 1e6);
const m = (v: number): number => r3(v / 1000);
const told = (g: Got | null | undefined): unknown => g && { m2: [g.floor, g.wall, g.ceil, g.jamb].map(m2), m: [g.foot, g.inner, g.outer, g.head].map(m), drains: g.drains, dark: [g.dark.holes.length, m2(g.dark.most)], unsure: g.unsure.walls.length };
const first = (q: CoatQty): unknown => told(q.sums[0]!.rows[0]?.got);

describe('바른 넓이와 구석', () => {
  it('벽은 바르는 높이까지만, 문은 문턱 위만, 창은 걸친 만큼만 빼고 켜와 덧바름과 버림을 더한다', () => {
    const q = new Bath().open(WET, {});
    const [s] = q.sums;
    // 둘레 10 m × 1.5 − 문 0.8 × 1.45 − 창 0.6 × 0.3
    expect([s!.rows.length, first(q), s!.least]).toEqual([1, { m2: [6, 13.66, 0, 0], m: [10, 6, 0, 0], drains: 1, dark: [0, 0], unsure: 0 }, false]);
    const lap = 16 * 0.2 + 0.09;
    expect([m2(s!.sum.lap), upTo(s!.sum.qty!)]).toEqual([r3(lap), Math.ceil((19.66 * 2 + lap) * 1.1 * 1.5 * 100) / 100]);
    // 문턱을 타지 않으면 문의 자리에는 오르지 않고, 창대보다 낮으면 창은 빼지 않는다
    q.edit('c1', { sills: false });
    q.setPut('c1', '화장실', { h: 1200 });
    expect(first(q)).toEqual({ m2: [6, 12 - 0.96, 0, 0], m: [9.2, 4.8, 0, 0], drains: 1, dark: [0, 0], unsure: 0 });
  });
  it('천장까지 바르면 문과 창의 위의 벽이 들고, 안쪽 면은 깊이를 넣고 켤 때만 든다', () => {
    const q = new Bath().open({ how: 'vol', plies: 1, t: 20, waste: 0, jamb: true }, { wall: 'full', floor: false, ceil: true });
    expect([lacksOf(q.cfg.coats[0]!), q.sums[0]!.sum.qty]).toEqual([['deep'], null]);
    q.edit('c1', { deep: 100 });
    // 24 − 문 1.6 − 창 0.36. 안쪽 면: 문은 옆 2 × 2.0과 위 0.8, 창은 옆 2 × 0.6과 위아래 2 × 0.6
    expect(first(q)).toEqual({ m2: [0, 22.04, 6, r3(0.1 * (4.8 + 2.4))], m: [0, 9.6, 0, 10], drains: 0, dark: [0, 0], unsure: 0 });
    expect(r3(q.sums[0]!.sum.qty!)).toBe(r3((22.04 + 6 + 0.72) * 0.02));
    // 바닥도 바르면 문간의 바닥이 든다
    q.setPut('c1', '화장실', { floor: true });
    expect(m2(q.sums[0]!.rows[0]!.got!.jamb)).toBe(0.8);
  });
  it('벽에서 나온 기둥의 옆면과 방 안에 선 기둥의 둘레, 굽은 벽의 호의 길이가 든다', () => {
    // 6 × 4 m. 아래 벽에서 400 × 300이 나오고, 가운데에 500 × 500과 φ400, 위 벽은 반지름 5 m의 호
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    d.layer('벽체').path([6000, 4000], [6000, 0], [3400, 0], [3400, 300], [3000, 300], [3000, 0], [0, 0], [0, 4000]);
    const half = Math.asin(3 / 5);
    const deg = (half * 180) / Math.PI;
    d.arc(3000, 0, 5000, 90 - deg, 90 + deg);
    // 바깥: 벽 두께 200
    const top = Math.sqrt(5200 ** 2 - 3200 ** 2);
    d.path([6200, top], [6200, -200], [-200, -200], [-200, top]);
    const wide = (Math.asin(3200 / 5200) * 180) / Math.PI;
    d.arc(3000, 0, 5200, 90 - wide, 90 + wide);
    d.layer('기둥').rect([1000, 1500, 1500, 2000]);
    d.add({ type: 'CIRCLE', center: { x: 4500, y: 2500, z: 0 }, radius: 200 });
    d.layer('글').text('기계실', 3000, 3300, { h: 200 });
    const { st, app } = planApp(d);
    const q = coatFor(app, st);
    q.add('미장', { how: 'area', plies: 1, waste: 0 });
    q.setPut('c1', '기계실', { floor: true, wall: 'high', h: 1000 });
    const arc = 2 * half * 5;
    const floor = 24 + (25 * (2 * half - Math.sin(2 * half))) / 2 - 0.12 - 0.25 - Math.PI * 0.04;
    const rim = 4 + 4 + 6 + 0.6 + arc;
    expect(first(q)).toEqual({ m2: [r3(floor), r3(rim + 2 + Math.PI * 0.4), 0, 0], m: [r3(rim + 2 + Math.PI * 0.4), 6, 6, 0], drains: 0, dark: [0, 0], unsure: 0 });
  });
});

describe('바깥에 닿는 벽과 벽마다 다르게', () => {
  const OUT = { how: 'area' as const, plies: 1, waste: 0 };
  it('뒤가 건물의 바깥인 벽만 더하고, 뒤가 발코니면 모른다고 한다. 사람이 벽 하나에 정하면 그것을 따른다', () => {
    const q = new Bath().open(OUT, { floor: false, h: 1000, out: true });
    // 왼쪽 2 + 위아래 3 + 3. 구석은 왼쪽의 둘
    expect(first(q)).toEqual({ m2: [0, 8, 0, 0], m: [0, 2, 0, 0], drains: 0, dark: [0, 0], unsure: 0 });
    const b = new Bath('발코니').open(OUT, { floor: false, h: 1000, out: true });
    expect([first(b), b.sums[0]!.least]).toEqual([{ m2: [0, 8, 0, 0], m: [0, 2, 0, 0], drains: 0, dark: [0, 0], unsure: 1 }, true]);
    const room = b.rooms.find((r) => r.r.name === '화장실 1')!;
    const east = room.r.walls.findIndex((w) => w.look.x > 0.9);
    b.setWall(room, east, 'c1', 'on');
    expect([m2(b.sums[0]!.rows[0]!.got!.wall), b.sums[0]!.least]).toEqual([8 + 2 - 0.8, false]);
    // 샤워 쪽 벽만 2 m까지
    b.setWall(b.rooms.find((r) => r.r.name === '화장실 1')!, east, 'c1', 2000);
    expect([m2(b.sums[0]!.rows[0]!.got!.wall), m(b.sums[0]!.rows[0]!.got!.inner)]).toEqual([8 + 4 - 1.6, 4]);
    b.setWall(b.rooms.find((r) => r.r.name === '화장실 1')!, east, 'c1', null);
    expect(b.cfg.walls).toEqual([]);
  });
  it('사이 벽의 가운데에서 옆방이 끝나면 그 위만 바깥이다', () => {
    // 왼쪽 방 3 × 4 m, 오른쪽 방 3 × 2 m. 벽은 모두 200
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    d.layer('벽체').path([-200, -200], [6400, -200], [6400, 2200], [3200, 2200], [3200, 4200], [-200, 4200], [-200, -200]);
    d.rect([0, 0, 3000, 4000]);
    d.rect([3200, 0, 6200, 2000]);
    d.layer('글').text('침실 1', 1500, 2000, { h: 200 });
    d.text('침실 2', 4700, 1000, { h: 200 });
    const { st, app } = planApp(d);
    const q = coatFor(app, st);
    q.add('단열', OUT);
    q.setPut('c1', '침실', { wall: 'high', h: 1000, out: true });
    // 왼쪽 방: 3 + 4 + 3 + 오른쪽 벽의 위 2 m. 오른쪽 방: 3 + 2 + 3
    expect(q.sums[0]!.rows.map((r) => [r.room.r.name, m2(r.got!.wall)])).toEqual([['침실 1', 12], ['침실 2', 8]]);
  });
});

describe('둥근 기둥을 읽는 법', () => {
  const room = (draw: (d: PlanDoc) => void): CoatQty => {
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    d.layer('벽체');
    draw(d);
    d.layer('글').text('기계실', 2600, 3300, { h: 200 });
    const { st, app } = planApp(d);
    const q = coatFor(app, st);
    q.add('미장', { how: 'area', plies: 1, waste: 0 });
    q.setPut('c1', '기계실', { wall: 'high', h: 1000 });
    return q;
  };
  it('어느 자리에 서 있어도 하나로 세고, 열린 문짝의 끝이 닿아도 사라지지 않는다', () => {
    const post = (d: PlanDoc, x: number, y: number): void => void d.layer('기둥').add({ type: 'CIRCLE', center: { x, y, z: 0 }, radius: 150 });
    // 마주 본 현들을 벽 끝으로 보아 기둥 속에 그은 줄의 부스러기를 기둥 하나로 더 세던 자리
    const far = room((d) => (d.rect([-150, -150, 3650, 4150]), d.rect([0, 0, 3500, 4000]), post(d, 1070.74, 1756.86)));
    expect([far.rooms[0]!.r.isles, first(far)]).toEqual([1, { m2: [0, r3(15 + 0.3 * Math.PI), 0, 0], m: [0, 4, 0, 0], drains: 0, dark: [0, 0], unsure: 0 }]);
    // 왼쪽 벽의 문(폭 900)을 직각으로 열면 문짝의 끝이 기둥에 닿는다
    const door = room((d) => {
      d.path([-150, 700], [-150, -150], [3650, -150], [3650, 4150], [-150, 4150], [-150, 1600]);
      d.path([0, 700], [0, 0], [3500, 0], [3500, 4000], [0, 4000], [0, 1600]);
      for (const y of [700, 1600]) d.line(-150, y, 0, y);
      d.layer('문').line(0, 1600, 900, 1600);
      d.arc(0, 1600, 900, -90, 0);
      post(d, 1050, 1600);
    });
    expect([door.rooms[0]!.r.isles, r3(door.rooms[0]!.faces.floor / 1e6)]).toEqual([1, r3(14 - Math.PI * 0.0225)]);
  });
});

describe('모르는 것과 묶음', () => {
  it('높이를 모르는 문과 창은 바르는 높이를 모두 빼고 얼마까지 더 드는지 말한다. 천장과 문턱이 비었으면 그 방은 셈하지 않는다', () => {
    const q = new Bath().open(WET, {}, { door: null, window: null, sill: 1200, tall: null });
    // 창대는 알아 그 아래는 든다: 15 − 문 0.8 × 1.45 − 창 0.6 × 0.3
    expect([first(q), q.sums[0]!.least]).toEqual([{ m2: [6, 13.66, 0, 0], m: [10, 6, 0, 0], drains: 1, dark: [2, r3(0.8 * 1.45 + 0.18)], unsure: 0 }, true]);
    q.setPut('c1', '화장실', { wall: 'full', sill: null });
    expect([q.sums[0]!.rows[0]!.lacks, q.sums[0]!.sum.net]).toEqual([['tall', 'sill'], 0]);
    q.setPut('c1', '화장실', { wall: 'high', h: null, sill: 0 });
    expect(q.sums[0]!.rows[0]!.lacks).toEqual(['h']);
    expect(lacksOf({ ...BLANK, id: 'c1', name: '', laps: true })).toEqual(['plies', 'per', 'unit', 'waste', 'lap', 'drain', 'more']);
  });
  it('드레인을 찾지 못하면 수를 묻고, 세지 않기로 한 방은 빠지고, 방으로 읽지 못한 이름을 말한다', () => {
    const d = new Bath('화장실(남)');
    d.text('화장실 3', 30000, 0, { h: 200 });
    d.text('1층 평면도', 30000, -5000, { h: 400 });
    const q = d.open(WET, {});
    const s = (): (typeof q.sums)[number] => q.sums[0]!;
    expect([s().rows.map((r) => [r.room.label, r.got!.drains]), s().lost, q.strays.map((x) => x.name), s().least]).toEqual([[['화장실 1', 1], ['화장실(남)', null]], 1, ['화장실 3'], true]);
    q.setRoom(q.rooms.find((r) => r.r.name === '화장실(남)')!, { drains: 0 });
    expect(s().rows.map((r) => r.got!.drains)).toEqual([1, 0]);
    q.setRoom(q.rooms.find((r) => r.r.name === '화장실(남)')!, { off: true });
    expect(s().rows.map((r) => r.room.label)).toEqual(['화장실 1']);
    expect(['화장실 1', '화장실(남)', '화장실-2', 'Bath B', 'EPS', '101', '침실A', ''].map(keyOf)).toEqual(['화장실', '화장실', '화장실', 'BATH', 'EPS', '101', '침실', '']);
  });
  it('앞뒤가 모두 이 방인 칸막이 사이는 그 사이의 바닥과 칸막이의 끝의 면까지 든다', () => {
    // 4 × 4 m. 위 벽에서 1 m 나온 칸막이(두께 100)와 한 줄에 0.8 m 떨어진 홀로 선 칸막이 0.6 m. 그 아래는 1.6 m가 비었다
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    d.layer('벽체').rect([-200, -200, 4200, 4200]);
    d.path([2000, 4000], [0, 4000], [0, 0], [4000, 0], [4000, 4000], [2100, 4000], [2100, 3000], [2000, 3000], [2000, 4000]);
    d.rect([2000, 1600, 2100, 2200]);
    d.layer('글').text('샤워실', 1000, 1000, { h: 200 });
    const { st, app } = planApp(d);
    const q = coatFor(app, st);
    q.plan.set({ open: 2100, tall: 2400 });
    q.add('방수', { how: 'area', plies: 1, waste: 0, sills: true });
    q.setPut('c1', '샤워실', { floor: true, wall: 'high', h: 1000, sill: 50 });
    // 둘레 16 − 0.1 + 칸막이 2.1과 홀로 선 것 1.4. 구석은 여섯, 모서리는 여섯
    expect([q.rooms.length, first(q)]).toEqual([1, { m2: [16 - 0.1 - 0.06, 19.4, 0, 0], m: [19.4, 6, 6, 0], drains: 0, dark: [0, 0], unsure: 0 }]);
    // 트인 높이 2.1 m보다 높게 바르면 그 위는 이어진 벽이다: 끝의 두 면 대신 앞뒤가 0.3 m씩
    q.setPut('c1', '샤워실', { h: 2400 });
    expect(m2(q.sums[0]!.rows[0]!.got!.wall)).toBe(r3(19.4 * 2.4 + 2 * (0.8 - 0.1) * 0.3));
  });
  it('칸막이 너머로 나뉜 이름 없는 방은 넣지 않았다고 말하고, 그 방으로 보면 함께 센다', () => {
    // 안이 4 × 2 m인 샤워실. 위와 아래에서 나온 벽(두께 100, 길이 500) 사이 1 m가 트였다
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    d.layer('벽체').rect([-200, -200, 4200, 2200]);
    d.path([2500, 0], [2500, 500], [2400, 500], [2400, 0], [0, 0], [0, 2000], [2400, 2000], [2400, 1500], [2500, 1500], [2500, 2000], [4000, 2000], [4000, 0], [2500, 0]);
    d.layer('글').text('샤워실', 1000, 1000, { h: 200 });
    d.text('FD', 3300, 1000, { h: 100 });
    const { st, app } = planApp(d);
    const q = coatFor(app, st);
    q.plan.set({ open: 2100 });
    q.add('방수', { how: 'area', plies: 1, waste: 0 });
    q.setPut('c1', '샤워실', { floor: true, wall: 'high', h: 1000 });
    const s = (): (typeof q.sums)[number] => q.sums[0]!;
    // 둘레 2.4 + 2.4 + 2 + 0.5 + 0.5, 너머는 1.5 + 1.5 + 2 + 0.5 + 0.5
    expect([s().rows.map((r) => m2(r.got!.wall)), s().loose.map((r) => r.label), s().least]).toEqual([[7.8], ['방 2'], true]);
    q.setRoom(s().loose[0]!, { as: '샤워실' });
    expect([s().rows.map((r) => [m2(r.got!.floor), m2(r.got!.wall)]), s().loose, s().least]).toEqual([[[4.8, 7.8], [3, 6]], [], false]);
  });
  it('값은 바른 것만 읽는다', () => {
    const c = cfgOf({ coats: [{ id: 'c1', name: '가', plies: 0, per: -1, waste: 300, how: 'x' }, { id: 'c1' }], puts: [{ coat: 'c1', key: '화장실', wall: '?', h: 0 }, { coat: 'c9', key: '가' }], walls: [{ x: 0, y: 0, coat: 'c1', as: 'up' }, { x: 1, y: 2, coat: 'c2', as: 500 }], rooms: [{ x: 0 }] });
    expect([c.coats.map((x) => x.id), c.coats[0], c.puts, c.walls, c.rooms]).toEqual([['c1', 'c2'], { ...BLANK, id: 'c1', name: '가' }, [{ coat: 'c1', key: '화장실', floor: false, ceil: false, wall: '', h: null, out: false, sill: null }], [{ x: 1, y: 2, coat: 'c2', as: 500 }], []]);
  });
});

it('표와 내역서: 방마다의 줄과 합계를 적고, 평면이 바뀌면 옛것이라고 하고 맞춘다. 표에 적힌 값으로 다시 연다', async () => {
  const d = new Bath();
  const q = d.open(WET, {});
  const word = (s: string): string => s;
  expect(q.sheet(word).slice(1)).toEqual([['도막방수', '화장실 1', '6.00', '13.66', '0.00', '16.00', '3.29', ''], ['도막방수', '합계', '6.00', '13.66', '0.00', '16.00', '3.29', '70.31 kg']]);
  expect(q.csv(word).rows[1]!.slice(-4)).toEqual(['3.290', '70.31', 'kg', '2켜 \u00b7 1.5 kg/m² \u00b7 +10%']);
  const [part] = (await partsOf(q.app, q.st, 0)).filter((p) => p.src === 'coat');
  expect(part!.takes.map((t) => [t.trade, t.name, t.spec, t.unit, t.qty, t.had])).toEqual([['coat', '도막방수', '2켜', 'kg', 70.31, 10]]);
  const go = { ...ctx(), getPoint: async () => ({ point: { x: 0, y: -4000 } }) } as never;
  expect([await q.insertTable(go), await q.tableLate()]).toEqual([true, false]);
  // 표만 남은 도면을 다시 연다
  globalThis.localStorage?.clear?.();
  const again = coatFor({ ...d.app().app, active: q.st } as never, q.st);
  expect(again.cfg.puts).toEqual(q.cfg.puts);
  // 방의 이름을 지우면 바를 방이 없다
  const model = d.doc.blocks.get(MODEL_SPACE)!.entities;
  const gone = model.filter((e) => e.type === 'TEXT' && e.text === '화장실 1');
  q.st.session.commit({ label: 'X', ops: gone.map((e) => ({ kind: 'remove', block: MODEL_SPACE, entity: e, index: model.indexOf(e) })) });
  q.load();
  expect([q.sums[0]!.rows.length, await q.tableLate()]).toEqual([0, true]);
});
