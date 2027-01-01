/** 824차: 기호가 덮는 범위와 빠진 데(COVERAGE) — 벽을 넘지 않는 반경, 걸어가는 거리, 벽을 넘기는 반경, 가장 먼 점과 길, 거리와 넓이의 조건, 도면에 넣고 맞추기. 답은 손셈이다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { type Covers, coversOf, lateCovers } from '../src/app/cover';
import { coverCells, coverCsv } from '../src/app/coverfile';
import { wallsOf } from '../src/app/wallqty';
import { lwPoints } from '../src/core/lwpoly';
import { type LwPolylineEntity, MODEL_SPACE } from '../src/core/model';
import { type Cover, coverOf } from '../src/edit/cover/calc';
import { type Job, cfgOf, isCoverMark, readMark } from '../src/edit/cover/mark';
import { sourcesOf, spaceOf } from '../src/edit/cover/space';
import { readTable as readDrawn } from '../src/edit/table/read';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

type P = [number, number];
const pts = (...l: P[]) => l.map(([x, y]) => ({ x, y }));
const box = (x0: number, y0: number, x1: number, y1: number) => pts([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
const lost = (c: Cover): number => c.gaps.reduce((n, g) => n + g.area, 0);
const r2 = (v: number): number => Math.round(v * 100) / 100;

describe('덮는 데', () => {
  const room = (ring: ReturnType<typeof pts>, ...inner: ReturnType<typeof pts>[]) => spaceOf([{ ring, inner }], []);
  const reach = (r: number, ...at: P[]) => at.map(([x, y], root) => ({ p: { x, y }, off: 0, r, root }));
  it('동그라미 밖의 귀 넷이 저마다 빠진 데이고, 가장 먼 점은 방의 귀다. 꼭 맞게 덮은 방에는 빠진 데가 없다', () => {
    const s = room(box(0, 0, 10000, 10000));
    const c = coverOf(s, 0, sourcesOf(s, reach(5000, [5000, 5000]), false));
    // (100 − 25π) ÷ 4 = 5.36505. 둘레는 꺾은선이지만 넓이는 둥근 대로다
    expect([r2(c.area), c.gaps.map((g) => g.area.toFixed(5)), c.gaps.map((g) => r2(g.over!))]).toEqual([100, Array(4).fill((25 - 6.25 * Math.PI).toFixed(5)), Array(4).fill(r2(5000 * Math.SQRT2 - 5000))]);
    // 한 변이 5 m인 칸 넷: 반지름이 칸의 귀까지
    expect(coverOf(s, 0, sourcesOf(s, reach(2500 * Math.SQRT2, [2500, 2500], [7500, 2500], [2500, 7500], [7500, 7500]), false)).gaps).toEqual([]);
    // 3 mm 모자라면 가운데와 네 변과 네 귀가 빠진다
    expect(coverOf(s, 0, sourcesOf(s, reach(2500 * Math.SQRT2 - 3, [2500, 2500], [7500, 2500], [2500, 7500], [7500, 7500]), false)).gaps.length).toBe(9);
  });
  it('기둥의 변을 스친 두 선 사이의 1 mm보다 좁은 그늘 때문에 가장 먼 점을 잃지 않는다(831차)', () => {
    const s = room(box(0, 0, 12000, 6000), box(5000, 2000, 6000, 3000));
    // 기둥의 윗변에서 4 mm 낮은 두 눈: 변 위에 0.7 mm짜리 세모가 남는다. 가장 먼 점은 오른쪽 위 귀
    const c = coverOf(s, 0, sourcesOf(s, reach(1500, [2000, 2996], [9000, 2996], [5500, 500]), false));
    expect(c.gaps.map((g) => g.over && r2(g.over))).toEqual([r2(Math.hypot(3000, 3004) - 1500)]);
  });
  it('기둥 뒤의 그늘과 꺾인 모퉁이 너머는 가까워도 덮이지 않는다. 벽을 넘기는 반경이면 덮인다', () => {
    const s = room(box(0, 0, 10000, 6000), box(4000, 2500, 5000, 3500));
    const from = (walk: boolean, r = 20000) => sourcesOf(s, reach(r, [1000, 3000]), walk);
    // 그늘은 기울기 1/6인 두 선 사이: (9² − 3²) ÷ 6 = 12에서 기둥 1을 뺌
    const c = coverOf(s, 0, from(false));
    expect([r2(lost(c)), c.gaps.length, c.gaps[0]!.over]).toEqual([11, 1, null]);
    expect([coverOf(s, 0, from(true)).gaps.length, coverOf(s, 0, from(false), true).gaps.length]).toEqual([0, 0]);
    // 걸어서는 기둥의 귀를 돈다: (1,000, 3,000) → (4,000, 3,500) → (5,000, 3,500) → 기둥 뒤의 면의 가운데가 가장 먼 점
    const near = coverOf(s, 0, from(true, 4000)).gaps[0]!;
    expect([near.at.x, near.at.y % 6000, r2(near.over! + 4000)]).toEqual([10000, 0, r2(Math.hypot(9000, 3000))]);
    const ell = room(pts([0, 0], [8000, 0], [8000, 3000], [3000, 3000], [3000, 8000], [0, 8000]));
    // 오른쪽 끝에서 보면 (3,000, 3,000)의 귀 너머가 가린다: 기울기 2/4.5인 선 위
    const d = coverOf(ell, 0, sourcesOf(ell, reach(20000, [7500, 1000]), false));
    expect(r2(lost(d))).toBe(r2((3 * (8 - 3) + 3 * (8 - 3 - 4 / 3)) / 2));
  });
  it('두 기호가 기둥의 윗면보다 1 mm 아래에 있어 생기는 0.1 mm의 그늘은 세지 않고, 20 mm 아래면 2.5 mm의 그늘을 센다(826차)', () => {
    const s = room(box(0, 0, 10000, 6000), box(3000, 2000, 3500, 3000));
    // 윗면의 가운데에서 250 × 1/2,000 = 0.125 mm, 250 × 20/2,000 = 2.5 mm. 아랫면의 큰 그늘은 둘 다 있다
    expect([2999, 2980].map((y) => coverOf(s, 0, sourcesOf(s, reach(20000, [1000, y], [5500, y]), false)).gaps.map((g) => g.at.y > 3000))).toEqual([[false], [false, true]]);
  });
  it('걸어가는 거리는 문으로만 다음 방에 이어지고, 문이 없으면 닿지 않는다', () => {
    const rooms = [{ ring: box(0, 0, 5000, 5000), inner: [] }, { ring: box(5200, 0, 10200, 5000), inner: [] }];
    const s = spaceOf(rooms, [box(5000, 0, 5200, 900)]);
    const src = sourcesOf(s, reach(8000, [1000, 4000]), true);
    const g = coverOf(s, 1, src).gaps;
    // 문의 두 귀에서 꺾인다
    expect([coverOf(s, 0, src).gaps.length, g.length, r2(g[0]!.over! + 8000), g[0]!.path.map((p) => `${p.x},${p.y}`)]).toEqual([0, 1, r2(Math.hypot(4000, 3100) + 200 + Math.hypot(5000, 4100)), ['10200,5000', '5200,900', '5000,900', '1000,4000']]);
    const shut = spaceOf(rooms, []);
    expect(coverOf(shut, 1, sourcesOf(shut, reach(8000, [1000, 4000]), true)).met).toBe(false);
    // 벽을 함께 쓰는(둘레가 맞붙은) 두 방도 문 자리로만 지난다
    const twin = spaceOf([rooms[0]!, { ring: box(5000, 0, 10000, 5000), inner: [] }], [box(4900, 0, 5100, 900)]);
    expect(coverOf(twin, 1, sourcesOf(twin, reach(30000, [1000, 4000]), true)).gaps).toEqual([]);
    expect(coverOf(twin, 1, sourcesOf(twin, reach(30000, [4000, 4000]), false)).gaps.length).toBe(1);
  });
});

/** 안이 5,200 × 6,000인 사무실과 창고. 사이 벽 200에 문(y 300 ~ 1,200). 소화기는 사무실의 (1,200, 5,200) */
class Office extends PlanDoc {
  readonly put: (x: number, y: number) => string;
  constructor(unit = 4, s = 1, turn = 0, mid: 'door' | 'open' | 'unsure' | 'none' = 'door') {
    super();
    this.doc.header.set('$INSUNITS', unit);
    this.at = { x: 0, y: 0, s, turn };
    const b = this.block('소화기', () => void this.rect([-100, -100, 100, 100]));
    this.put = (x, y) => (this.layer('소방'), b({ insert: { x: (x * Math.cos(turn) - y * Math.sin(turn)) * s, y: (x * Math.sin(turn) + y * Math.cos(turn)) * s, z: 0 } }));
    this.layer('벽체').rect([0, 0, 11000, 6400]);
    if (mid === 'none') this.rect([200, 200, 5400, 6200]), this.rect([5600, 200, 10800, 6200]);
    else this.path([5400, 300], [5400, 200], [200, 200], [200, 6200], [5400, 6200], [5400, 1200], [5600, 1200], [5600, 6200], [10800, 6200], [10800, 200], [5600, 200], [5600, 300], [5400, 300]);
    if (mid === 'door') this.layer('문').line(5400, 300, 4500, 300), this.arc(5400, 300, 900, 90, 180);
    if (mid === 'unsure') for (const x of [5480, 5520]) this.layer('창호').line(x, 300, x, 1200);
    this.text('사무실', 1500, 3000, { h: 200 });
    this.text('창고', 8000, 3000, { h: 200 });
  }
  async read(job: Partial<Job> = {}) {
    const { st, app } = planApp(this);
    Object.assign(app, { ensureScene: async () => {}, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
    Object.assign(this, { session: st.session });
    const set = await coversOf(app, st);
    set.put({ kinds: { 'b:소화기': null }, ...job });
    await set.load();
    return { set, st, app };
  }
}
/** 방마다: 상태, 빠진 넓이(m²), 가장 먼 점(m) */
const told = (set: Covers): string[] => set.run().rooms.map((r) => `${r.room.name} ${r.state} ${r.lost === null ? '?' : r.lost.toFixed(1)} ${r.d === null ? '-' : r.d.toFixed(2)}`).sort();
const lines = (d: PlanDoc): LwPolylineEntity[] => d.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is LwPolylineEntity => e.type === 'LWPOLYLINE' && isCoverMark(e));

describe('도면에서', () => {
  beforeEach(() => void globalThis.localStorage?.clear?.());

  it('덮는 거리가 비었거나 도면의 단위를 모르면 셈하지 않는다. 덮는 법마다의 답이 mm와 돌린 m와 인치에서 같다', async () => {
    const d = new Office();
    d.put(1200, 5200);
    const { set } = await d.read();
    expect([set.run().lacks, told(set)[0], set.kinds.map((k) => [k.name, k.n])]).toEqual([['r'], '사무실 null ? -', [['소화기', 1]]]);
    const far = Math.hypot(4200, 4000) + 200 + Math.hypot(5200, 5000);
    for (const [unit, s, turn] of [[4, 1, 0], [6, 0.001, 0.4], [1, 1 / 25.4, 0]] as const) {
      const e = new Office(unit, s, turn);
      e.put(1200, 5200);
      const { set: got } = await e.read({ r: 7 });
      expect(told(got)).toEqual(['사무실 ok 0.0 -', '창고 gap 31.2 -']);
      expect(got.run().rooms.find((r) => r.room.name === '창고')!.far!.over).toBeNull();
      got.put({ how: 'walk' });
      expect(told(got)).toEqual(['사무실 ok 0.0 -', `창고 gap 29.6 ${(far / 1000).toFixed(2)}`]);
      got.put({ how: 'over' });
      // 벽을 넘겨 곧게: 창고의 오른쪽 아래 귀까지
      expect(told(got)).toEqual(['사무실 ok 0.0 -', `창고 gap 18.9 ${(Math.hypot(9600, 5000) / 1000).toFixed(2)}`]);
    }
    const e = new Office(0);
    e.put(1200, 5200);
    const { set: none } = await e.read({ r: 7 });
    expect(none.run().lacks).toEqual(['mm']);
    none.set({ mm: 1 });
    await none.load();
    expect(told(none)[0]).toBe('사무실 ok 0.0 -');
  });
  it('벽의 도면층에 그린 기둥은 가리고, 다른 도면층의 가구는 가리지 않는다. 겹친 기호는 하나이고 방 밖의 것은 말한다', async () => {
    const d = new Office();
    d.layer('벽체').rect([2500, 3000, 2900, 3400]);
    d.layer('가구').rect([4000, 1000, 4500, 1500]);
    for (const [x, y] of [[700, 3200], [704, 3200], [700, -3000]]) d.put(x!, y!);
    const { set } = await d.read({ r: 30 });
    const g = set.run();
    // 그늘: 기울기 200/1,800인 두 선 사이에서 기둥을 뺌
    expect([g.rooms[0]!.lost!.toFixed(2), g.rooms[0]!.far!.over, g.twins.length, g.outside.length, set.read.lone.length, set.read.loose.length]).toEqual([(((4.7 ** 2 - 1.8 ** 2) * 200) / 1800 - 0.16).toFixed(2), null, 1, 1, 1, 1]);
  });
  it('걸어갈 문이 없는 방과, 문인지 창인지 모르는 자리뿐인 방은 빠진 것이 아니라 모르는 것이다. 트인 데는 고르면 곧게도 지난다', async () => {
    const at = async (mid: 'door' | 'open' | 'unsure' | 'none', job: Partial<Job>) => {
      const d = new Office(4, 1, 0, mid);
      d.put(1200, 750);
      const { set } = await d.read({ r: 30, ...job });
      const g = set.run();
      return { by: told(set), rest: [g.unknown, g.unsure.length, set.sheet(g, (w) => w)[2]!.join('|')] };
    };
    expect(await at('none', { how: 'walk' })).toEqual({ by: ['사무실 ok 0.0 -', '창고 door ? -'], rest: [1, 0, '창고|31.20|0|?|?|걸어갈 문을 찾지 못해 모름'] });
    expect(await at('unsure', { how: 'walk' })).toEqual({ by: ['사무실 ok 0.0 -', '창고 beyond ? -'], rest: [1, 1, '창고|31.20|0|?|?|문 너머를 읽지 못해 모름'] });
    expect((await at('open', { how: 'walk' })).by).toEqual(['사무실 ok 0.0 -', '창고 ok 0.0 -']);
    expect((await at('open', {})).by[1]).toBe('창고 gap 31.2 -');
    // 자리의 먼 쪽 두 귀(4.4 m 앞에서 위아래로 0.45)를 지나는 두 선 사이를 뒤의 벽(9.6 m)까지. 아래 선은 0.55 아래의 벽에서 멎는다
    const [k, x] = [0.45 / 4.4, (0.55 * 4.4) / 0.45];
    const seen = (k * (9.6 ** 2 - 4.4 ** 2)) / 2 + (k * (x ** 2 - 4.4 ** 2)) / 2 + 0.55 * (9.6 - x);
    expect((await at('open', { open: true })).by[1]).toBe(`창고 gap ${(31.2 - seen).toFixed(1)} -`);
    expect((await at('door', { open: true })).by[1]).toBe('창고 gap 31.2 -');
  });
  it('안쪽으로 물려 고른 둘레도 벽의 문으로 이어지고, 곁의 문의 문짝이 메운 자리로는 걸어 지난다', async () => {
    const d = new Office();
    d.put(1200, 5200);
    d.layer('둘레');
    const own = [d.rect([240, 240, 5360, 6160]), d.rect([5640, 240, 10760, 6160])];
    const { set } = await d.read({ r: 5, how: 'walk' });
    expect(await set.pick(own)).toBe(2);
    expect([set.read.from, set.run().rooms.map((r) => r.d!.toFixed(3))]).toEqual(['pick', [(Math.hypot(4160, 4960) / 1000).toFixed(3), ((Math.hypot(4160, 4000) + 280 + Math.hypot(5120, 4960)) / 1000).toFixed(3)]]);
    // 복도(폭 855)에 붙은 두 짝 문의 문짝이 복도를 가로막은 꼴: 셋으로 읽히지만 모두 걸어서 닿는다
    const e = new PlanDoc();
    e.doc.header.set('$INSUNITS', 4);
    e.layer('벽체').rect([0, 0, 6000, 6000]);
    e.rect([200, 200, 5800, 5800]);
    e.path([2000, 200], [2000, 4945], [2100, 4945], [2100, 200]);
    e.path([5800, 4945], [3800, 4945], [3800, 4845], [5800, 4845]);
    e.layer('문');
    for (const [x, from] of [[2100, 0], [3800, 90]] as const) e.line(x, 4945, x, 5795), e.arc(x, 4945, 850, from, from + 90);
    e.block('소화기', () => void e.rect([-100, -100, 100, 100]))({ insert: { x: 1000, y: 1000, z: 0 } });
    const { st, app } = planApp(e);
    Object.assign(app, { ensureScene: async () => {}, text: new TextEngine(null) });
    const got = await coversOf(app, st);
    got.put({ kinds: { 'b:소화기': 30 }, how: 'walk' });
    await got.load();
    expect([got.read.ways.map((w) => `${w.kind}${w.lent ? ' 빌림' : ''}`).sort(), got.run().rooms.map((r) => r.state), got.run().unsure.length]).toEqual([['door', 'unsure 빌림'], ['ok', 'ok', 'ok'], 0]);
  });
  it('벽 물량에서 문인지 창인지 모르는 자리를 문으로 정하면, 다시 열 때 그 문으로 걸어간다', async () => {
    const d = new Office(4, 1, 0, 'unsure');
    d.put(1200, 750);
    const { set, st, app } = await d.read({ r: 30, how: 'walk' });
    expect(told(set)[1]).toBe('창고 beyond ? -');
    const walls = wallsOf(app, st);
    walls.load();
    walls.settle(walls.holes('unsure')[0]!.at, 'door');
    expect([told(await coversOf(app, st))[1], set.run().unsure.length]).toEqual(['창고 ok 0.0 -', 0]);
  });
  it('둘레가 다른 방과 겹친 방은 다 나누지 못해, 덮였다고 하지 않고 모른다고 한다', async () => {
    const d = new Office();
    d.put(1200, 5200);
    const { set } = await d.read({ r: 50, how: 'over' });
    Object.assign(set.read.rooms.find((r) => r.name === '창고')!, { shape: { ring: box(3000, 200, 8000, 6200), inner: [] }, area: 30 });
    expect([told(set), set.run().unknown]).toEqual([['사무실 odd ? -', '창고 ok 0.0 -'], 1]);
  });
  it('종류마다 다른 거리와 천장판 속의 기호를 읽고, 벽에 걸친 기호는 벽 앞에서 잰다', async () => {
    const d = new Office();
    const plate = d.block('천장판', () => d.put(500, 0));
    d.layer('천장');
    plate({ insert: { x: 2300, y: 3200, z: 0 } });
    const big = d.block('대형', () => void d.rect([-60, -60, 60, 60]));
    // 왼쪽 벽의 면에서 40 mm 속
    big({ insert: { x: 160, y: 3200, z: 0 } });
    const { set } = await d.read({ r: 1, kinds: { 'b:소화기': null, 'b:대형': 5.5 } });
    const g = set.run();
    expect([g.opened, g.signs.map((s) => [s.kind.name, s.r, s.room?.name]), told(set)[0]]).toEqual([['천장판'], [['소화기', 1, '사무실'], ['대형', 5.5, '사무실']], `사무실 gap ${g.rooms[0]!.lost!.toFixed(1)} ${((Math.hypot(5180, 3000) + 60) / 1000).toFixed(2)}`]);
  });
  it('넓이로 드는 개수와, 벽과 기호 사이의 거리를 어긴 것을 말한다', async () => {
    const d = new Office();
    for (const [x, y] of [[500, 5200], [1300, 5200], [5000, 700]]) d.put(x!, y!);
    const { set } = await d.read({ r: 9, most: 10, wall: [0.4, 2.5], gap: [1, 4] });
    const r = set.run().rooms[0]!;
    const by = (w: string): number[] => r.faults.filter((f) => f.why === w).map((f) => r2(f.d));
    // 벽까지 0.3 m인 하나, 0.8 m 사이의 둘, 혼자 떨어진 하나. 어느 벽에서나 2.5 m 안에 기호가 있다
    expect([r.need, by('wallNear'), by('wallFar'), by('gapNear'), by('gapFar')]).toEqual([4, [0.3], [], [0.8, 0.8], [r2(Math.hypot(3700, 4500) / 1000)]]);
    set.put({ wall: [null, 0.6], gap: [null, null], how: 'walk' });
    const g = set.run();
    // 아래 벽까지 0.5, 오른쪽 0.4, 위 1.0, 왼쪽 0.3. 걸어가는 거리의 넓이는 방을 모두 합쳐 본다
    expect([g.rooms[0]!.faults.map((f) => [f.why, r2(f.d)]), g.rooms[0]!.need, g.need]).toEqual([[['wallFar', 1]], null, 7]);
  });
  it('빠진 데의 둘레와 길을 넣고, 기호를 옮기면 옛것이라고 말하고 맞춘다. 명령 취소 한 번에 되돌아가고 표지에서 값을 되읽는다', async () => {
    const d = new Office();
    const own = d.put(1200, 5200);
    const { set, st, app } = await d.read({ r: 8, how: 'walk' });
    expect([set.draw(ctx()), lines(d).map((e) => e.layer), await lateCovers(app, st)]).toEqual([2, ['덮는범위-빠진데', '덮는범위-먼길'], []]);
    // 길: 창고의 먼 귀 → 문의 두 귀 → 소화기
    expect(lwPoints(lines(d)[1]!).map(({ x, y }) => `${Math.round(x)},${Math.round(y)}`)).toEqual(['10800,6200', '5600,1200', '5400,1200', '1200,5200']);
    // 넣은 둘레는 기둥이나 벽으로 읽지 않는다
    await set.load();
    expect([set.read.loose.length, told(set)[0]]).toEqual([0, '사무실 ok 0.0 -']);
    expect(await set.insertTable({ ...ctx(), getPoint: async () => ({ point: { x: 20000, y: 0 } }) } as never)).toBe(true);
    const e = d.doc.blocks.get(MODEL_SPACE)!.entities.at(-1)!;
    const rows = (): string[] => ((x) => Array.from({ length: x.rows }, (_, i) => x.cells.slice(i * x.cols, (i + 1) * x.cols).map((c) => c.text).join('|')))(readDrawn(d.doc.entityIndex.get(e.handle) as never, d.doc)!.data);
    expect(rows()).toEqual(['덮는 범위: 볼 것 1 · 걸어가는 거리 8 m||||||', '방|넓이(m²)|놓인 기호|빠진 데(m²)|빠진 몫(%)|가장 먼 점(m)|넘은 거리(m)', '사무실|31.20|1|0.00|0.0||', `창고|31.20|0|${set.run().rooms[1]!.lost!.toFixed(2)}|${((100 * set.run().rooms[1]!.lost!) / 31.2).toFixed(1)}|13.21|5.21`, `합계|62.40|1|${set.run().lost.toFixed(2)}|${((100 * set.run().lost) / 62.4).toFixed(1)}||`]);
    const at = d.doc.entityIndex.get(own)! as never as { insert: object };
    st.session.commit({ label: 'T', ops: [{ kind: 'modify', block: MODEL_SPACE, index: d.doc.blocks.get(MODEL_SPACE)!.entities.indexOf(at as never), before: at, after: { ...at, insert: { x: 8000, y: 3000, z: 0 } } } as never] });
    const late = await lateCovers(app, st);
    expect(late.map((t) => t.text)).toEqual(['지금과 다른 덮는 범위의 표 1개', '지금과 다른 빠진 데의 둘레 1벌']);
    await set.refit(ctx());
    expect([await lateCovers(app, st), rows()[3]!.split('|').slice(0, 4), told(set)]).toEqual([[], ['창고', '31.20', '1', '0.00'], [expect.stringContaining('사무실 gap'), '창고 ok 0.0 -']]);
    const n = lines(d).length;
    expect([set.draw(ctx(), set.job, true), lines(d).length, set.hasDrawn]).toEqual([0, 0, false]);
    st.session.undo();
    expect(lines(d).length).toBe(n);
    // 이 브라우저에 간직한 값이 없어도 도면의 표지에서 읽는다
    globalThis.localStorage?.clear?.();
    const other = await coversOf(app, Object.assign(Object.create(Object.getPrototypeOf(st)), st, { saveName: '다른.dwg' }));
    expect([other.job.how, other.job.r, readMark(lines(d)[0])!.what]).toEqual(['walk', 8, 'gap']);
  });
  it('볼 것을 여럿 두고, 뺀 방은 셈하지 않는다. 엑셀에는 식이 살아 있고, 간직한 값에서 바른 것만 읽는다', async () => {
    const d = new Office();
    d.put(1200, 5200);
    const { set } = await d.read({ r: 3, most: 10, name: '소화기' });
    const g = set.run();
    const f = (r: number, c: number): string => ((x) => (typeof x === 'string' ? x : `${x.v}${x.f ? ` =${x.f}` : ''}`))(coverCells(set, g, (w) => w)[r]![c]!);
    expect([f(1, 1), f(1, 4), f(1, 6), f(3, 5), f(3, 4), f(4, 0)]).toEqual(['31.2000', '4 =MAX(1,ROUNDUP(B2/D2*(1-1E-6),0))', `${((100 * g.rooms[0]!.lost!) / 31.2).toFixed(2)} =100*F2/B2`, `${g.lost.toFixed(4)} =SUM(F2:F3)`, '8 =SUM(E2:E3)', '덮는 범위: 소화기 · 곧게 잰 반경(벽을 넘지 않음) 3 m']);
    expect(coverCsv(set, g, (w) => w).rows[1]!.slice(0, 3)).toEqual(['창고', '31.2000', '0']);
    set.rooms([g.rooms[1]!.room], true);
    expect([set.run().area.toFixed(1), set.run().rooms[1]!.state, set.used(set.run()).length]).toEqual(['31.2', null, 1]);
    set.addJob();
    expect([set.job.id, set.run().lacks, set.cfg.jobs.length]).toEqual(['j2', ['kind', 'r'], 2]);
    set.dropJob();
    set.dropJob();
    expect([set.job.name, set.cfg.jobs.length]).toEqual(['소화기', 1]);
    const c = cfgOf({ jobs: [{ id: 'j3', r: -1, how: 'fly', kinds: { a: 0, b: 2 }, wall: ['x', 1] }, { id: 'j3' }], at: 'zz', off: [{ x: 1 }, { x: 1, y: 2 }], picks: [[], ['1']] });
    expect([c.jobs.map((j) => j.id), c.at, c.jobs[0]!.how, c.jobs[0]!.r, c.jobs[0]!.kinds, c.jobs[0]!.wall, c.off, c.picks]).toEqual([['j3', 'j4'], 'j3', 'line', null, { a: null, b: 2 }, [null, 1], [{ x: 1, y: 2, name: '' }], [['1']]]);
  });
});
