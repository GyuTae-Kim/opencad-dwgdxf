/** 826차: 빠진 데를 없앨 더할 자리(COVERAGE) — 놓을 수 있는 자리, 하나씩 고르고 다시 재기, 거리와 넓이의 조건, 덮지 못하는 까닭, 도면에 넣고 되돌리기. 답은 손셈이다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { type Covers, coversOf } from '../src/app/cover';
import { type Adding, addKey, addKind, addLacks, planAdd, putAdd, serialOf } from '../src/app/covermore';
import { type InsertEntity, MODEL_SPACE, entityDefaults } from '../src/core/model';
import { type AddSet, type Job, cfgOf } from '../src/edit/cover/mark';
import { symbolsOf } from '../src/app/symbolcount';
import { roundOf } from '../src/edit/cover/more';
import { type SeatOpt, Seats } from '../src/edit/cover/seats';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

type P = [number, number];
const pts = (...l: P[]) => l.map(([x, y]) => ({ x, y }));
const box = (x0: number, y0: number, x1: number, y1: number) => pts([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
const at = (l: readonly { x: number; y: number }[]): string[] => l.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`);

describe('놓을 수 있는 자리', () => {
  const opt: SeatOpt = { where: 'any', body: box(-100, -100, 100, 100), grid: [600, 600], centred: false, wall: 0, gap: 0, step: 1000 };
  const seats = (to: Partial<SeatOpt>, ring = box(0, 0, 6000, 4000), more: { inner?: ReturnType<typeof pts>[]; doors?: [{ x: number; y: number }, { x: number; y: number }][]; signs?: { p: { x: number; y: number }; r: number }[] } = {}): Seats => new Seats({ room: 0, shape: { ring, inner: more.inner ?? [] }, turn: 0, doors: more.doors ?? [], signs: more.signs ?? [] }, { ...opt, ...to });
  it('그림이 벽이나 기둥에 걸리는 자리와, 벽과 놓인 기호에서 가까운 자리를 가린다', () => {
    const s = seats({ wall: 500, gap: 1500 }, undefined, { inner: [box(3000, 1000, 3500, 1500)], signs: [{ p: { x: 5000, y: 3000 }, r: 100 }] });
    expect([[50, 2000], [100, 2000], [499, 2000], [500, 2000], [3200, 1200], [2950, 1200], [2600, 1200], [2400, 1200], [4000, 3000], [3500, 3000]].map(([x, y]) => s.bar({ x: x!, y: y! }))).toEqual([false, 'wallNear', 'wallNear', null, false, false, 'wallNear', null, 'gapNear', null]);
    // 벽에 걸린 자리는 벽에서 밀어 낸다
    expect([s.snap({ x: -300, y: 2000 }), s.snap({ x: 200, y: 200 })].map((p) => at([p!]))).toEqual([['500,2000'], ['500,500']]);
  });
  it('놓을 수 있는 폭이 4 cm뿐인 데의 귀를 모두 내고, 놓을 데가 없으면 null이다. 둥근 기둥에서는 그린 동그라미까지의 거리를 지킨다', () => {
    const corners = (s: Seats): string[] => [...new Set(at(s.rim!.joints))].sort();
    // 세로 4,000에서 위아래 1,980씩: y 1,980 ~ 2,020
    expect(corners(seats({ wall: 1980 }))).toEqual(['1980,1980', '1980,2020', '4020,1980', '4020,2020']);
    expect(seats({ wall: 2001 }).rim).toBeNull();
    // 놓인 기호에서 1,000: y = 1,980과 2,020에서 x = 3,000 ± √(1,000² - 20²) = 3,000 ± 999.8
    expect(corners(seats({ wall: 1980, gap: 1000 }, undefined, { signs: [{ p: { x: 3000, y: 2000 }, r: 100 }] }))).toEqual(['1980,1980', '1980,2020', '2000,1980', '2000,2020', '4000,1980', '4000,2020', '4020,1980', '4020,2020']);
    const post = Array.from({ length: 48 }, (_, i) => ({ x: 3000 + 400.57 * Math.cos((i * Math.PI) / 24), y: 2000 + 400.57 * Math.sin((i * Math.PI) / 24) }));
    const s = seats({ wall: 500 }, undefined, { inner: [post] });
    expect(Array.from({ length: 100 }, (_, i) => s.snap({ x: 3000 + 600 * Math.cos(i), y: 2000 + 600 * Math.sin(i) })!).every((p) => Math.hypot(p.x - 3000, p.y - 2000) >= 900)).toBe(true);
  });
  it('벽에 붙이면 그림이 벽과 기둥의 면에 닿고, 문의 앞과 귀에는 걸치지 않는다', () => {
    const s = seats({ where: 'wall' }, undefined, { inner: [box(3000, 1000, 3500, 1500)], doors: [[{ x: 2000, y: 0 }, { x: 2900, y: 0 }]] });
    const near = (x: number, y: number): string => at([s.snap({ x, y })!])[0]!;
    // 아래 벽: 문(2,000 ~ 2,900)의 앞은 그림의 절반을 더 비운다. 귀에서는 두 벽에 닿는 자리까지
    expect([near(1000, 300), near(2300, 0), near(2700, 0), near(0, 0), near(3250, 1700)]).toEqual(['1000,100', '1900,100', '3000,100', '100,100', '3250,1600']);
    expect(s.list().every(({ p }) => s.bar(p) === null && !(p.y < 101 && p.x > 1901 && p.x < 2999))).toBe(true);
  });
  it('격자는 칸의 가운데이고, 가운데 줄은 마주 본 두 벽에서 같은 거리다', () => {
    const [corner, middle] = [seats({ where: 'grid', grid: [1200, 600] }), seats({ where: 'grid', grid: [1200, 600], centred: true })];
    // 가로 6,000은 다섯 칸, 세로 4,000은 여섯 칸 반. 가운데에서 나누면 세로의 칸이 2,000에서 갈린다
    expect([at([corner.snap({ x: 100, y: 3900 })!]), at([middle.snap({ x: 3000, y: 2100 })!]), at([middle.snap({ x: 3300, y: 100 })!])]).toEqual([['600,3300'], ['2400,2300'], ['3600,500']]);
    const ell = seats({ where: 'mid' }, pts([0, 0], [8000, 0], [8000, 2000], [2000, 2000], [2000, 9000], [0, 9000]));
    expect([[6000, 300], [300, 7000], [7990, 1000]].map(([x, y]) => at([ell.snap({ x: x!, y: y! })!])[0])).toEqual(['6000,1000', '1000,7000', '7900,1000']);
  });
  it('점들을 담는 가장 작은 동그라미의 가운데', () => {
    expect(at([roundOf(pts([0, 0], [10, 0], [5, 2])), roundOf([...box(0, 0, 40, 30), { x: 7, y: 7 }]), roundOf(pts([3, 4])), roundOf(pts([0, 0], [0, 0], [6, 0]))])).toEqual(['5,0', '20,15', '3,4', '3,0']);
  });
});

/** 안이 10 × 8 m인 사무실과 6 × 8 m인 창고. 사이 벽 200에 문(y 500 ~ 1,400). 감지기는 지름 200 */
class Plan extends PlanDoc {
  readonly put: (x: number, y: number, more?: object) => string;
  constructor(unit = 4, s = 1, turn = 0) {
    super();
    this.doc.header.set('$INSUNITS', unit);
    this.at = { x: 0, y: 0, s, turn };
    const b = this.block('감지기', () => void this.add({ type: 'CIRCLE', center: { x: 0, y: 0, z: 0 }, radius: 100 * s }));
    this.put = (x, y, more = {}) => (this.layer('소방'), b({ insert: { x: (x * Math.cos(turn) - y * Math.sin(turn)) * s, y: (x * Math.sin(turn) + y * Math.cos(turn)) * s, z: 0 }, ...more }));
    this.layer('벽체').rect([-200, -200, 16400, 8200]);
    this.path([10000, 500], [10000, 0], [0, 0], [0, 8000], [10000, 8000], [10000, 1400], [10200, 1400], [10200, 8000], [16200, 8000], [16200, 0], [10200, 0], [10200, 500], [10000, 500]);
    this.layer('문').line(10000, 500, 9100, 500);
    this.arc(10000, 500, 900, 90, 180);
    this.text('사무실', 4000, 3000, { h: 200 });
    this.text('창고', 13000, 3000, { h: 200 });
  }
  async read(job: Partial<Job> = {}, add: Partial<AddSet> = {}) {
    const { st, app } = planApp(this);
    Object.assign(app, { ensureScene: async () => {}, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
    Object.assign(this, { session: st.session });
    const set = await coversOf(app, st);
    set.put({ kinds: { 'b:감지기': null }, ...job, add: { ...set.job.add, ...add } });
    await set.load();
    /** 찾은 자리들(지은 좌표) */
    const spots = (a: Adding): string[] => a.put.map(({ p, room }) => ((q) => `${room.name} ${Math.round(q[0]!)},${Math.round(q[1]!)}`)(((z) => ((c, s, [x, y]) => [x * c + y * s, y * c - x * s])(Math.cos(this.at.turn), Math.sin(this.at.turn), [z.x / this.at.s, z.y / this.at.s] as P))(set.back(p)))).sort();
    return { set, st, app, spots };
  }
}
const seek = (set: Covers, only = 0): Adding => {
  const run = planAdd(set, set.run(), only);
  for (let x = run.next(); ; x = run.next()) if (x.done) return x.value!;
};
const states = (set: Covers): string[] => set.run().rooms.map((r) => `${r.room.name} ${r.state} ${r.lost!.toFixed(2)}`).sort();

describe('더할 자리', () => {
  beforeEach(() => void globalThis.localStorage?.clear?.());

  it('벽에서의 거리 때문에 놓을 수 있는 폭이 4 cm뿐이어도 찾고, 놓을 데가 없으면 그 거리 때문이라고 한다', async () => {
    const d = new Plan();
    d.put(5000, 4000);
    // 창고의 폭 6,000에서 양쪽 2,980씩: x 13,180 ~ 13,220. 구석까지 √(3.02² + 4²) = 5.0
    const { set, spots } = await d.read({ r: 6.5, wall: [2.98, null] });
    const a = seek(set);
    expect([a.put.length, a.left, a.stuck]).toEqual([1, 0, []]);
    expect(spots(a)[0]).toMatch(/^창고 13(1[89]\d|2[01]\d|220),/);
    set.put({ wall: [3.01, null] });
    expect(((b) => [b.put.length, b.left.toFixed(1), [...new Set(b.stuck.map((z) => z.why))]])(seek(set))).toEqual([0, '48.0', ['wallNear']]);
  });

  it('문이 닫힌 방마다 따로 찾고, 넣은 뒤 다시 읽어도 모두 덮인다. mm와 돌린 m와 인치에서 같고, 명령 취소 한 번으로 되돌아간다', async () => {
    for (const [unit, s, turn] of [[4, 1, 0], [6, 0.001, 0.4], [1, 1 / 25.4, 0]] as const) {
      const d = new Plan(unit, s, turn);
      const own = d.put(5000, 4000, { rotation: 0.3, scale: { x: 2, y: 2, z: 1 } });
      // 사무실의 귀까지 √41 = 6.40: 하나로 덮인다. 창고의 귀까지는 5.0
      const { set, st, app, spots } = await d.read({ r: 6.5 });
      const a = seek(set);
      expect([spots(a).map((x) => x.split(' ')[0]), a.least, a.left, a.stuck, set.run().lost.toFixed(1)]).toEqual([['창고'], 1, 0, [], '48.0']);
      const n = d.doc.blocks.get(MODEL_SPACE)!.entities.length;
      expect(putAdd(app, ctx(), set, set.run(), a).length).toBe(1);
      const [was, put] = [own, d.doc.blocks.get(MODEL_SPACE)!.entities.at(-1)!.handle].map((h) => d.doc.entityIndex.get(h) as InsertEntity) as [InsertEntity, InsertEntity];
      expect([put.block, put.layer, put.scale.x.toFixed(6), put.rotation.toFixed(6), put.handle !== was.handle]).toEqual([was.block, was.layer, '2.000000', was.rotation.toFixed(6), true]);
      await set.load();
      expect([states(set), set.run().signs.length]).toEqual([['사무실 ok 0.00', '창고 ok 0.00'], 2]);
      st.session.undo();
      await set.load();
      expect([d.doc.blocks.get(MODEL_SPACE)!.entities.length, states(set)[1]]).toEqual([n, '창고 gap 48.00']);
    }
  });
  it('걸어가는 거리면 문을 지나 옆방까지 덮고, 벽을 넘기는 반경이면 방을 가리지 않는다', async () => {
    const d = new Plan();
    d.put(1000, 7000);
    const { set } = await d.read({ r: 14, how: 'walk' });
    const a = seek(set);
    expect([set.run().lost > 0, a.put.length, a.least, a.left, a.rooms.size]).toEqual([true, 1, 1, 0, 2]);
    set.put({ how: 'over', r: 9 });
    const b = seek(set);
    expect([b.put.length, b.least, b.left]).toEqual([1, 1, 0]);
  });
  it('꼭 맞는 수까지 줄이고, 적어도 드는 수를 함께 말한다. 고른 방만 물을 수 있다', async () => {
    const d = new Plan();
    d.put(5000, 4000, { rotation: 0 });
    // 반지름 √(2.5² + 2²) = 3.202: 사무실을 2 × 2로 나눈 칸의 귀. 지금 것 하나는 가운데라 넷이 더 든다
    const { set, spots } = await d.read({ r: 3.25 });
    const a = seek(set, set.read.rooms.find((r) => r.name === '사무실')!.no);
    expect([a.put.length, a.left, a.least >= 3 && a.least <= 4, a.rooms.size, spots(a).every((x) => x.startsWith('사무실'))]).toEqual([4, 0, true, 1, true]);
  });
  it('벽에서와 기호 사이의 네 거리와 넓이로 드는 개수를 지킨다. 지킬 수 없어 덮지 못하는 데는 까닭을 말한다', async () => {
    const d = new Plan();
    d.put(5000, 4000);
    const { set } = await d.read({ r: 6.5, wall: [2, 3], gap: [2.5, 5], most: 20 });
    const a = seek(set);
    const near = (q: Covers): string[] => q.run().rooms.flatMap((r) => r.faults.map((f) => f.why));
    // 사무실 80 m²는 넷, 창고 48 m²는 셋
    expect([set.run().rooms.map((r) => r.need! - r.signs.length).sort(), a.put.length >= 6, a.left, a.stuck]).toEqual([[3, 3], true, 0, []]);
    putAdd(set.app, ctx(), set, set.run(), a);
    await set.load();
    expect([near(set), states(set), set.run().rooms.every((r) => r.signs.length >= r.need!)]).toEqual([[], ['사무실 ok 0.00', '창고 ok 0.00'], true]);
    // 벽에서 2 m: 귀까지 2.83이라 반지름 2.5로는 귀 넷이 남는다
    const e = new Plan();
    e.put(5000, 4000);
    const { set: tight } = await e.read({ r: 2.5, wall: [2, null] });
    const b = seek(tight, tight.read.rooms.find((r) => r.name === '창고')!.no);
    expect([b.left > 0, [...new Set(b.stuck.map((s) => s.why))], b.stuck.length]).toEqual([true, ['wallNear'], 4]);
    // 정한 수를 다 쓰면 남은 데가 그 때문이라고 말한다
    tight.put({ wall: [null, null], add: { ...tight.job.add, most: 2 } });
    const c = seek(tight);
    expect([c.put.length, c.stuck.every((s) => s.why === 'most'), c.least > 2]).toEqual([2, true, true]);
  });
  it('벽에 붙이면 벽에 닿고 문 앞은 비우며, 기둥의 뒤도 덮는다', async () => {
    const d = new Plan();
    d.put(1000, 4000);
    d.layer('기둥').rect([5000, 3500, 6000, 4500]);
    const { set } = await d.read({ r: 9 }, { where: 'wall' });
    const a = seek(set);
    const ok = a.put.map(({ p, room }) => ((q, b) => [q.x - b[0], b[2] - q.x, q.y - b[1], b[3] - q.y].some((v) => Math.abs(v - 100) < 1) || [5000 - q.x, q.x - 6000, 3500 - q.y, q.y - 4500].some((v) => Math.abs(v - 100) < 1))(set.back(p), room.name === '사무실' ? [0, 0, 10000, 8000] : [10200, 0, 16200, 8000]) && !((q) => Math.abs(q.x - 10100) < 250 && q.y > 401 && q.y < 1499)(set.back(p)));
    expect([ok.length > 1 && ok.every(Boolean), a.left]).toEqual([true, 0]);
    // 창고(6 × 8 m)에서 벽에 붙인 것의 가운데는 벽에서 0.1 m다: 반지름 2 m로 가운데 1.8 × 3.8 m는 닿지 않는다. 남는 데의 가장자리를 조금씩 줄이려고 늘리지 않고, 까닭을 말한다
    set.put({ r: 2 });
    const b = seek(set, set.read.rooms.find((r) => r.name === '창고')!.no);
    expect([b.put.length <= 10, b.least >= 4, b.left > 1.8 * 3.8 && b.left < 10, b.stuck.some((s) => s.why === 'where')]).toEqual([true, true, true, true]);
  });
  it('비어 있는 것은 묻고, 본뜰 기호가 다른 블록 속에만 있으면 그 블록을 같은 배율과 돌림으로 넣는다', async () => {
    const d = new Plan();
    const plate = d.block('천장판', () => d.put(0, 0, { rotation: 0.2 }));
    d.layer('천장');
    plate({ insert: { x: 5000, y: 4000, z: 0 }, rotation: 0.5, scale: { x: 1.5, y: 1.5, z: 1 } });
    const other = d.block('다른것', () => void d.rect([-60, -60, 60, 60]));
    other({ insert: { x: 1000, y: 1000, z: 0 } });
    const { set, app } = await d.read({ r: 6.5, kinds: { 'b:감지기': null, 'b:다른것': null } }, { where: 'grid', grid: [0.6, null] });
    expect(addLacks(set, set.job)).toEqual(['pick', 'grid']);
    set.put({ add: { ...set.job.add, kind: 'b:감지기', where: 'any' } });
    expect(addLacks(set, set.job)).toEqual([]);
    expect(putAdd(app, ctx(), set, set.run(), seek(set)).length).toBe(1);
    const put = d.doc.blocks.get(MODEL_SPACE)!.entities.at(-1) as InsertEntity;
    expect([put.block, put.layer, put.scale.x.toFixed(4), put.rotation.toFixed(4)]).toEqual(['감지기', '소방', '1.5000', '0.7000']);
    await set.load();
    expect(states(set)[1]).toBe('창고 ok 0.00');
    // 선으로 그려 「기호 세기」에서 두른 기호는 그 선들을 본뜬다
    const e = new Plan();
    const own = [e.add({ type: 'CIRCLE', center: { x: 4000, y: 4000, z: 0 }, radius: 100 }), e.line(3900, 4000, 4100, 4000), e.line(4000, 4000, 4000, 4150)];
    const drawn = await e.read();
    await symbolsOf(drawn.app, drawn.st).add(own, '발신기');
    await drawn.set.load();
    drawn.set.put({ kinds: { [drawn.set.kinds.find((k) => k.name === '발신기')!.key]: 7.3 } });
    await drawn.set.load();
    expect(putAdd(drawn.app, ctx(), drawn.set, drawn.set.run(), seek(drawn.set)).length).toBe(1);
    await drawn.set.load();
    expect([states(drawn.set), drawn.set.run().signs.length, e.doc.blocks.get(MODEL_SPACE)!.entities.filter((x) => x.type === 'CIRCLE').length]).toEqual([['사무실 ok 0.00', '창고 ok 0.00'], 2, 2]);
    // 읽지 못하는 값은 처음의 것으로
    expect(cfgOf({ jobs: [{ add: { where: 'x', most: 0, grid: [0.6, -1], centred: 1 } }] }).jobs[0]!.add).toEqual({ kind: '', where: 'any', grid: [0.6, null], centred: false, doors: false, most: 30, tag: '' });
  });
  it('번호를 매길 속성을 고르면 넣는 차례대로 도면에 없는 다음 번호를 적고, 한 번에 되돌아간다(829차)', async () => {
    const no = (text: string): object => ({ ...entityDefaults(), type: 'ATTRIB', tag: 'NO', text, handle: 'A1', owner: '0', insert: { x: 0, y: 0, z: 0 }, height: 100, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0, attFlags: 0 });
    const make = async (): Promise<{ d: Plan; set: Covers; texts: () => string[] }> => {
      const d = new Plan();
      d.put(1000, 7000, { attribs: [no('S-08')] as never });
      d.put(30000, 30000, { attribs: [no('S-08')] as never });
      const { set } = await d.read({ r: 4.5 });
      return { d, set, texts: () => d.doc.blocks.get(MODEL_SPACE)!.entities.flatMap((e) => (e.type === 'INSERT' ? e.attribs.map((a) => a.text) : [])) };
    };
    const same = await make();
    const n = putAdd(same.set.app, ctx(), same.set, same.set.run(), seek(same.set)).length;
    expect([n > 3, same.texts().every((t) => t === 'S-08')]).toEqual([true, true]);
    const { set, texts } = await make();
    const a = seek(set);
    // 속성을 고르는 것은 찾은 자리를 버리지 않는다
    const key = addKey(set, set.run(), 0);
    set.put({ add: { ...set.job.add, tag: 'NO' } });
    const kind = addKind(set, set.job)!.key;
    expect([addKey(set, set.run(), 0) === key, serialOf(set, kind, 'NO')]).toEqual([true, { tags: [{ tag: 'NO', n: 2, of: 2, like: ['S-08'] }], next: 'S-09', twins: [{ text: 'S-08', on: expect.any(Array) as unknown }] }]);
    const made = putAdd(set.app, { group: 7, print() {} } as never, set, set.run(), a);
    const want = Array.from({ length: made.length }, (_, i) => `S-${String(9 + i).padStart(2, '0')}`);
    expect([made.map((x) => x.no), texts().slice(2)]).toEqual([want, want]);
  });
});
