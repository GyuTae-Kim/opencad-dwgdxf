/** 835차: 바닥판과 여러 층의 IFC(IFCEXPORT). 답은 손셈이고, 지은 글은 readStep으로 풀어 자리를 본다. 무작위는 저장소 밖의 자(표에서 지은 두 ~ 네 층을 파이썬이 따로 풂)에 있다 */
import { describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app/app';
import { type BimCfg, floorWord } from '../src/app/bim';
import { House, bimOf } from '../src/app/bimhouse';
import type { DocState } from '../src/app/docstate';
import { MODEL_SPACE } from '../src/core/model';
import { ifcText } from '../src/edit/bim/build';
import { faultsIn } from '../src/edit/bim/check';
import { type Row, type Value, readStep } from '../src/edit/bim/step';
import * as read from '../src/edit/wallqty/read';
import { pickerOf } from './app/nestmodel';
import { PlanDoc, planApp } from './plansheet';

type Room = [string, number, number, number, number];
/** 도면 하나: 바깥 네모와 방들. 그 사이가 벽이다. at = 도면의 어디에, 어떤 배율로 */
function shell(box: number[], rooms: readonly Room[], at = { x: 0, y: 0, s: 1 }, unit = 4): PlanDoc {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', unit);
  d.at = { ...d.at, ...at };
  d.layer('벽체').rect(box as [number, number, number, number]);
  for (const [, a, b, c, e] of rooms) d.rect([a, b, c, e]);
  d.layer('글');
  for (const [name, a, b, c, e] of rooms) if (name) d.text(name, (a + c) / 2, (b + e) / 2, { h: 150, align: 1 });
  return d;
}
function appOf(...list: [PlanDoc, string][]): { app: App; docs: DocState[] } {
  const docs = list.map(([d, name]) => ((st) => ((st.saveName = name), st))(planApp(d).st));
  return { docs, app: { active: docs[0], docs, cmd: { print() {} }, view: { overlay: {} }, commitHooks: [], pickerFor: (st: DocState) => pickerOf(st.doc), ensureScene: async () => {} } as never };
}
const HIGH = { tall: 2400, door: 2100, window: 1200, sill: 900, open: 2100 };
/** 1층(0, 바닥판 150)을 넣고 그 위에 층을 더한다 */
function stack(list: [PlanDoc, string][], ups: [number, Partial<BimCfg>][], first: Partial<BimCfg> = {}): House {
  const { app, docs } = appOf(...list);
  const h = new House(app, docs[0]!);
  h.load();
  h.first.set({ name: '1층', z: 0, high: 2700, post: 2700, slab: 150, origin: true, ...first, plan: { ...h.first.cfg.plan, ...HIGH } });
  for (const [i, to] of ups) {
    h.add(docs[i]!);
    h.load();
    h.set!.set({ name: '2층', z: 2850, slab: 150, origin: true, ...to });
  }
  h.load();
  return h;
}
/** 바닥판: 수 · 넓이 · 저마다의 구멍 수. 없으면 까닭 */
const slab = (s: House['set']): unknown => ((l) => (l ? [l.n, +l.area!.toFixed(3), ...s!.model!.storeys[0]!.slabs!.map((p) => p.holes.length)] : s!.noSlab))(s!.lines.find((q) => q.kind === 'slab'));
const textOf = (h: House): string => ((g) => ('text' in g ? g.text : JSON.stringify(g.faults)))(h.make(new Date(0)));
// 온 네모 12 × 4.4 = 52.8 m², 계단실 2.5 × 4 = 10, 샤프트 1.2 × 1.8 = 2.16
const ROOMS: Room[] = [['거실', 200, 200, 5200, 4200], ['계단실', 5400, 200, 7900, 4200], ['샤프트', 8100, 200, 9300, 2000], ['안방', 8100, 2200, 11800, 4200]];
const PLAN = (): PlanDoc => shell([0, 0, 12000, 4400], ROOMS);

describe('바닥판', () => {
  it('계단실은 위층에서만 뚫고, 샤프트는 정할 때까지 만들지 않으며, 두른 구멍은 겹치거나 둘레에 걸쳐도 하나로 뺀다', () => {
    const h = stack([[PLAN(), 'a.dwg']], [[0, {}]]);
    const s = h.set!;
    expect([slab(h.first), slab(s), s.wells.map((w) => [w.name, w.open]), h.ready]).toEqual([[1, 52.8, 0], 'ask', [['계단실', true], ['샤프트', null]], true]);
    s.wellsTo('open');
    expect(slab(s)).toEqual([1, 40.64, 2]);
    expect([s.well({ x: 8500, y: 1000 }), slab(s), s.well({ x: 8000, y: 1000 })]).toEqual([true, [1, 42.8, 1], false]);
    const cut = (...l: [number, number, number, number][]): unknown => (s.set({ cuts: l.map(([a, b, c, e]) => [a, b, c, b, c, e, a, e]) }), slab(s));
    expect([cut([1000, 1000, 2000, 2000], [1500, 1500, 2500, 2500]), cut([-500, 1000, 1000, 2000]), cut([5000, 3000, 6000, 3500]), cut([4400, 4200, 5400, 4300])]).toEqual([[1, 41.05, 2], [1, 41.8, 1], [1, 42.6, 1], 'touch']);
    // 한 층만 만들면 아래에 층이 있는지 모른다
    h.drop(1);
    h.load();
    expect([slab(h.first), h.first.wells.map((w) => w.open)]).toEqual(['ask', [null, null]]);
  });
  it('둘레를 그린 도면층: 겹겹이면 바닥 · 구멍 · 바닥이고, 벽이 없는 지붕층의 둥근 귀와 둥근 구멍도 잰다', () => {
    const roof = new PlanDoc();
    roof.doc.header.set('$INSUNITS', 4);
    roof.layer('SLAB').path([0, 1000], [0, 5000], [8000, 5000], [8000, 0], [1000, 0]);
    roof.arc(1000, 1000, 1000, 180, 270);
    roof.add({ type: 'CIRCLE', center: { x: 4000, y: 2500, z: 0 }, radius: 400 });
    roof.rect([6000, 1000, 7000, 2000]);
    roof.rect([6300, 1300, 6700, 1700]);
    const h = stack([[PLAN(), 'a.dwg'], [roof, 'r.dwg']], [[1, { rim: 'SLAB' }]]);
    const l = h.set!.lines.find((q) => q.kind === 'slab')!;
    // 40 − 귀에서 빠진 (1 − π/4) − 둥근 구멍 0.16π − 네모 구멍 1. 구멍 속의 네모(0.16)는 1 m²보다 작아 바닥으로 보지 않는다
    expect([l.n, Math.abs(l.area! - (39 - (1 - Math.PI / 4) - Math.PI * 0.16)) < 2e-4, h.set!.model!.storeys[0]!.slabs![0]!.holes.length, h.ready]).toEqual([1, true, 2, true]);
  });
  it('바깥벽이 넓게 트이면 새어 든 둘레로 만들지 않고, 두 동은 저마다, 중정 안의 건물은 남기고, 그린 계단과 벽 없는 발코니는 말한다', () => {
    const open = new PlanDoc();
    open.doc.header.set('$INSUNITS', 4);
    open.layer('벽체').path([0, 4400], [0, 0], [2000, 0], [2000, 200], [200, 200], [200, 4200], [9800, 4200], [9800, 200], [8000, 200], [8000, 0], [14000, 0], [14000, 4400], [0, 4400]);
    open.rect([10000, 200, 13800, 4200]);
    const leak = stack([[PLAN(), 'a.dwg'], [open, 'b.dwg']], [[1, {}]]).set!;
    expect([leak.noSlab, leak.leaks.length]).toEqual(['leak', 1]);
    // 두 동(23.76 + 14.96)과 외딴 담 하나. 발코니에는 벽이 없고, 거실에는 계단이 그려져 있다
    const two = shell([0, 0, 5400, 4400], [['거실', 200, 200, 5200, 4200]]);
    two.layer('벽체').rect([9000, 0, 13400, 3400]);
    two.rect([9200, 200, 13200, 3200]);
    two.rect([0, -5000, 6000, -4800]);
    two.text('발코니', 2500, -700, { h: 150, align: 1 });
    two.layer('계단');
    for (let i = 0; i <= 10; i++) two.line(1500 + 280 * i, 1000, 1500 + 280 * i, 2200);
    const s = stack([[PLAN(), 'a.dwg'], [two, 'b.dwg']], [[1, {}]]).set!;
    expect([slab(s), s.bare, s.outside.map((o) => o.text), s.steps.length]).toEqual([[2, 38.72, 0, 0], 1, ['발코니'], 1]);
    // 20 m 네모의 중정 13.2 m 안에 4.4 m 건물. 중정의 이름은 그 안에 선 건물의 것이 아니다
    const court = shell([0, 0, 20000, 20000], [['', 200, 200, 19800, 3200], ['', 200, 3400, 3200, 19800], ['', 16800, 3400, 19800, 19800], ['', 3400, 16800, 16600, 19800], ['', 3400, 3400, 16600, 16600], ['', 8000, 8000, 12400, 12400], ['정자', 8200, 8200, 12200, 12200]]);
    court.text('중정', 5500, 5500, { h: 200, align: 1 });
    const c = stack([[PLAN(), 'a.dwg'], [court, 'b.dwg']], [[1, {}]]).set!;
    expect(c.wells.map((w) => [w.name, w.open])).toEqual([['중정', null]]);
    c.wellsTo('open');
    expect(slab(c)).toEqual([2, 245.12, 1, 0]);
  });
  it('이름이 말하는 바닥: 승강기 앞의 홀과 계단 밑의 창고에는 바닥이 있다', () => {
    const say = (w: string): string[] => ['계단실', '피난계단2', 'E/V', 'EV-1', '승강로', 'STAIR 1', '階段室', '吹抜', '楼梯间', 'VOID', 'Treppenhaus', '엘리베이터 홀', 'ELEV. HALL', '계단 밑 창고', '상부 VOID', 'REVIEW ROOM', 'LEVEL', '승강기계실', 'Aufzugsvorraum', '오픈 키친', 'EPS', 'PD-1', '샤프트', '중정', 'STEPS', '거실'].filter((n) => String(floorWord(n)) === w);
    expect([say('stair').length, say('stair').at(-1), say('ask'), say('null').length]).toEqual([11, 'Treppenhaus', ['EPS', 'PD-1', '샤프트', '중정'], 11]);
  });
});

describe('층을 쌓기', () => {
  const num = (v: Value | undefined): number => (v?.k === 'num' ? v.v : NaN);
  /** 글에서: 층의 이름과 높이, 층마다 담긴 것의 수, 바닥판의 두께와 놓인 높이 */
  const floorsIn = (src: string): unknown[] => {
    const { rows } = readStep(src);
    const at = (v: Value | undefined): Row => rows.get((v as { v: number }).v)!;
    const z = (r: Row): number => num((at(at(at(r.args[5]).args[1]).args[0]).args[0] as { v: Value[] }).v[2]);
    const held = [...rows.values()].filter((r) => r.name === 'IFCRELCONTAINEDINSPATIALSTRUCTURE');
    return [...rows].filter(([, r]) => r.name === 'IFCBUILDINGSTOREY').map(([id, r]) => {
      const own = held.filter((q) => (q.args[5] as { v: number }).v === id).flatMap((q) => (q.args[4] as { v: Value[] }).v.map(at));
      const deep = (s: Row): number => num(at((at((at(s.args[6]).args[2] as { v: Value[] }).v.at(-1)).args[3] as { v: Value[] }).v[0]).args[3]);
      return [(r.args[2] as { v: string }).v, num(r.args[9]), own.filter((q) => q.name === 'IFCWALL').length, ...own.filter((q) => q.name === 'IFCSLAB').map((s) => [deep(s), z(s)])];
    });
  };
  it('원점과 단위가 다른 도면을 맞출 점으로 모아, 넣은 차례와 상관없이 낮은 층부터 쌓는다. 층고에 두께를 더하지 않는다', () => {
    const up = shell([0, 0, 12000, 4400], ROOMS, { x: 500, y: -300, s: 1 / 25.4 }, 1);
    const h = stack([[PLAN(), 'a.dwg'], [up, 'b.dwg']], [[1, { name: '3층', z: 5700, slab: 180, storey: 3000, origin: false, base: [500, -300] }], [0, { name: '2층', storey: 2850 }]], { storey: 2850 });
    for (const f of h.floors) f.set!.wellsTo('shut');
    h.join();
    expect([h.ready, h.order, floorsIn(textOf(h))]).toEqual([true, [0, 2, 1], [['1층', 0, 7, [150, -150]], ['2층', 2850, 7, [150, -150]], ['3층', 5700, 7, [180, -180]]]]);
    // 2층 벽(2,700)의 위는 3층 바닥판의 밑(5,520)을 30 넘는다. 나머지는 꼭 맞는다
    expect(h.joints.map((j) => [j.low, j.high, j.rise, j.told, j.tops.map((t) => [t.what, t.by, t.n]), j.walls.length, j.apart])).toEqual([[0, 2, 2850, null, [], 0, false], [2, 1, 2850, null, [['wall', -30, 7]], 0, false]]);
    // 셋을 다시 읽어도 같은 글이다
    const again = new House(h.app, h.st);
    again.load();
    expect([again.floors.length, textOf(again) === textOf(h)]).toEqual([3, true]);
  });
  it('비운 것과 겹친 것, 닫은 도면을 말하고 내지 않는다. 층이 하나면 앞과 같은 글이다', () => {
    const h = stack([[PLAN(), 'a.dwg'], [PLAN(), 'b.dwg']], []);
    const one = textOf(h);
    expect(one).toBe(((g) => ('text' in g ? g.text : ''))(bimOf(h.app, h.st).make(new Date(0))));
    h.add(h.app.docs[1]!);
    h.load();
    expect([h.shorts().map((x) => x.why), h.set!.cfg.slab, h.set!.cfg.high, h.ready, textOf(h)]).toEqual([['name', 'z', 'base'], null, 2700, false, '[]']);
    h.set!.set({ name: ' 1층', z: 0, origin: true });
    expect([h.shorts().map((x) => `${x.i} ${x.why}`), h.joints]).toEqual([['0 same', '0 level', '1 same', '1 level'], []]);
    h.set!.set({ name: '2층', z: 2850 });
    expect(h.ready).toBe(true);
    const { st } = h.set!;
    st.session.commit({ label: 'E', ops: st.doc.blocks.get(MODEL_SPACE)!.entities.slice(0, 1).map((entity) => ({ kind: 'remove', block: MODEL_SPACE, entity })) as never });
    expect(h.late).toBe(true);
    (h.app.docs as DocState[]).pop();
    h.load();
    expect([h.shorts().map((x) => x.why), h.ready, h.set]).toEqual([['closed'], false, null]);
    h.drop(1);
    h.load();
    expect(textOf(h)).toBe(one);
  });
  it('뜨고 겹친 만큼, 다른 층고, 어긋난 통심, 돌아간 평면, 아래에 받칠 것이 없는 벽을 말한다', () => {
    const grid = (d: PlanDoc, x: number): PlanDoc => (d.layer('중심선'), d.axis('X1', 100, false, -3000, 6000), d.axis('X2', x, false, -3000, 6000), d.axis('Y1', 100, true, -3000, 14000), d);
    // 2층의 칸막이가 1.5 m 비켰고 X2가 12 mm 어긋났다. 바깥 네모는 같다
    const low = grid(shell([0, 0, 12000, 4400], [['거실', 200, 200, 5900, 4200], ['안방', 6100, 200, 11800, 4200]]), 6000);
    low.layer('기둥').rect([2000, 2000, 2400, 2400]);
    const up = grid(shell([0, 0, 12000, 4400], [['거실', 200, 200, 7400, 4200], ['안방', 7600, 200, 11800, 4200]]), 6012);
    const h = stack([[low, 'a.dwg'], [up, 'b.dwg']], [[1, { z: 2900 }]], { high: 2600, post: 2750, storey: 3000 });
    h.first.setPlan({ tall: 2800 });
    h.join();
    const [j] = h.joints;
    // 위층 바닥판의 밑은 2,750: 벽 2,600은 150 뜨고 기둥은 꼭 맞고 방 2,800은 50 넘는다
    expect([j!.tops.map((t) => [t.what, t.by, t.n]), j!.told, j!.rise, j!.axes.map((x) => [x.name, +x.by.toFixed(3)]), j!.walls.map((w) => [w.long, Math.round(w.at.x)]), j!.turn]).toEqual([[['wall', 150, 5], ['room', -50, 2]], 3000, 2900, [['X2', 12]], [[4000, 7500]], 0]);
    // 위층 바닥판의 두께를 모르면 뜬 것은 모르고, 위층의 바닥을 넘은 것만 말한다
    h.floors[1]!.set!.set({ slab: null });
    h.join();
    expect(h.joints[0]!.tops).toEqual([]);
    h.first.set({ high: 3000 });
    h.join();
    expect(h.joints[0]!.tops.map((t) => [t.what, t.by])).toEqual([['wall', -100]]);
    // 맞출 점이 틀리면 거의 겹치지 않는다
    h.floors[1]!.set!.set({ origin: false, base: [50000, 0] });
    h.join();
    expect([h.joints[0]!.apart, h.joints[0]!.walls.length]).toEqual([true, 5]);
  });
  it('기준층처럼 한 평면을 여러 층에 쓰면 벽은 한 번만 읽고, 이름표는 겹치지 않는다', () => {
    const h = stack([[PLAN(), 'a.dwg']], [[0, { z: 2850 }], [0, { name: '3층', z: 5700 }], [0, { name: '4층', z: 8550 }]]);
    for (const f of h.floors) f.set!.wellsTo('open');
    h.join();
    const walls = vi.spyOn(read, 'readWalls');
    const { st } = h;
    st.session.commit({ label: 'E', ops: st.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'TEXT').slice(0, 1).map((entity) => ({ kind: 'remove', block: MODEL_SPACE, entity })) as never });
    h.load();
    expect([walls.mock.calls.length, h.ready, floorsIn(textOf(h)).length]).toEqual([1, true, 4]);
    const ids = textOf(h).match(/=IFC(?:WALL|SLAB|SPACE|BUILDINGSTOREY)\('[^']{22}'/g)!;
    expect([ids.length, new Set(ids).size]).toEqual([4 * (7 + 1 + 4 + 1), 4 * (7 + 1 + 4 + 1)]);
    walls.mockRestore();
  });
  it('지은 글이 어긋나면 알아본다: 바닥판의 두께 · 높이 · 옮겨진 구멍 · 빠진 바닥판', () => {
    const h = stack([[PLAN(), 'a.dwg']], [[0, {}]]);
    h.set!.wellsTo('open');
    const m = h.model!;
    const text = ifcText(m, '', '');
    expect(faultsIn(text, m)).toEqual([]);
    const up = m.storeys[1]!;
    const plate = up.slabs![0]!;
    const wrong = (to: Partial<typeof plate> | null): number => faultsIn(text, { ...m, storeys: [m.storeys[0]!, { ...up, slabs: to ? [{ ...plate, ...to }] : [] }] }).length;
    const moved = plate.holes.map((l, i) => (i ? l : l.map((p) => ({ x: p.x + 5, y: p.y }))));
    expect([wrong({}), wrong({ t: 160 }) > 0, wrong({ holes: moved }), wrong({ holes: plate.holes.slice(1) }) > 0, wrong(null) > 0]).toEqual([0, true, 1, true, true]);
  });
});
