/** 808차: 블록이 아닌 기호 세기(SYMBOLCOUNT)의 셈 — 같은 모양 찾기, 비슷하지만 다른 것 가르기, 방과 도면층마다 세기, 다른 도면에서 찾기, 블록으로 바꾸기. 도면은 손으로 짓고 답은 손셈이다 */
import { beforeEach, expect, it } from 'vitest';
import { toBlocks } from '../src/app/symbolblock';
import { inkOf } from '../src/app/planink';
import { SymbolCount, groupsOf, marksOf, readKept } from '../src/app/symbolcount';
import { packLw } from '../src/core/lwpoly';
import { type Entity, type InsertEntity, MODEL_SPACE, entityDefaults, tableKey } from '../src/core/model';
import { FIRST_FIND, type FindOpt, findSymbols, finderOf, symbolOf } from '../src/edit/symbol/find';
import { type Mark, TAU } from '../src/edit/symbol/ink';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => globalThis.localStorage?.clear());

const base = { on: ['1'], layer: 'E', look: '' };
const L = (x0: number, y0: number, x1: number, y1: number): Mark => ({ ...base, k: 'l', a: { x: x0, y: y0 }, b: { x: x1, y: y1 } });
const C = (x: number, y: number, r: number, a0 = 0, sw = TAU): Mark => ({ ...base, k: 'a', c: { x, y }, r, a0, sw });
const T = (x: number, y: number, text: string): Mark => ({ ...base, k: 't', c: { x, y }, h: 60, text });
/** 옮기고 돌리고 뒤집고 키운 것 */
const at = (l: readonly Mark[], dx: number, dy = 0, a = 0, flip = false, s = 1): Mark[] => {
  const p = (q: { x: number; y: number }) => ((x, y) => ({ x: dx + x * Math.cos(a) - y * Math.sin(a), y: dy + x * Math.sin(a) + y * Math.cos(a) }))(q.x * s, (flip ? -q.y : q.y) * s);
  return l.map((m): Mark => (m.k === 'l' ? { ...m, a: p(m.a), b: p(m.b) } : m.k === 'a' ? { ...m, c: p(m.c), r: m.r * s, a0: flip ? a - m.a0 - m.sw : m.a0 + a } : { ...m, c: p(m.c) }));
};
const outlet = [C(0, 0, 100), L(-100, 0, 100, 0), L(-100, 60, -100, -60)];
const head = [C(0, 0, 100), T(0, 0, 'S')];
const hook = [C(0, 0, 40), L(28.3, 28.3, 200, 200), L(200, 200, 240, 160)];
const desk = [L(0, 0, 1200, 0), L(1200, 0, 1200, 600), L(1200, 600, 0, 600), L(0, 600, 0, 0)];
const see = async (sym: Mark[], rest: Mark[], opt: Partial<FindOpt> = {}): Promise<string> => {
  const s = symbolOf(sym)!;
  const { hits, near } = await findSymbols(finderOf([...sym, ...rest], s.r), s, { ...FIRST_FIND, ...opt });
  return [hits.length, ...near.map((h) => h.why.join('+') + (h.said && `:${h.said}`)).sort(), ...((n) => (n ? [`겹침 ${n}`] : []))(hits.reduce((n, h) => n + h.twins, 0))].join(' ');
};

it('돌리고 뒤집고 나눠 그리고 배선이 지나는 것까지 같은 기호로 세고, 다른 기호와 격자는 세지 않는다', async () => {
  const cut = [C(3000, 0, 100, 0, 2), C(3000, 0, 100, 2, TAU - 2), L(2900, 0, 3020, 0), L(3100, 0, 3020, 0), L(2900, -60, 2900, 60)];
  // 큰 책상을 줄눈이 가른 자리는 작은 책상이 아니고, 벽의 선이 한 변을 겸한 것은 책상이다
  const wide = [...at(desk, 30000, 0, 0, false, 2), L(31200, -9000, 31200, 9000), L(40000, 0, 50000, 0), L(42000, 0, 42000, 600), L(42000, 600, 43200, 600), L(43200, 600, 43200, 0)];
  const grid = Array.from({ length: 12 }, (_, i) => [L(3000, 600 * i, 20000, 600 * i), L(3000 + 1200 * i, 0, 3000 + 1200 * i, 7000)]).flat();
  expect(await Promise.all([
    see(outlet, [...at(outlet, 1000, 0, 0.7), ...at(outlet, 2000, 0, 2, true), ...cut, L(3100, 0, 9000, 0), L(1000, 0, 1000, 5000), ...at(head, 5000)]),
    // 배선은 기호의 것이 아니다. 두 기호를 잇는 짧은 선도
    see(head, [...at(head, 320), L(100, 0, 220, 0), L(420, 0, 5000, 0), ...at(head, 6000), L(6000, 0, 6000, 4000)]),
    // 벽과 격자가 만난 네모는 책상이 아니다. 벽에 붙인 책상은 책상이다
    see(desk, [...grid, ...wide, ...at(desk, 0, 9000), L(-3000, 9000, 9000, 9000), L(0, 7500, 0, 14000)]),
    // 측량 좌표
    see(at(outlet, 200123.4567, 551234.5678), at(outlet, 200900.1, 551234.5, 1.1)),
  ])).toEqual(['4', '3', '3 size', '2']);
});

it('비슷하지만 다른 것은 세지 않고 까닭을 말한다: 글 · 더 있는 선 · 끊긴 것 · 크기 · 뒤집힘', async () => {
  const waste = at([...hook, L(150, 150, 190, 110)], 2000, 0, 0.6);
  expect(await Promise.all([
    see(head, [C(1000, 0, 100), T(1000, 0, 'WP'), C(2000, 0, 100), ...at(head, 3000), ...at(head, 3000)]),
    see(outlet, [...at(outlet, 1000), L(1000, 20, 1000, 90), C(2000, 0, 100, 0, 3), L(1900, 0, 2100, 0), L(1900, 60, 1900, 0)]),
    // 눈금이 하나 더 있는 스위치는 다른 스위치다
    see(hook, [...at(hook, 1000), ...waste]),
    see(hook, [...at(hook, 1000, 0, 1, true), ...at(hook, 2000, 0, 0, false, 1.5)], { flip: false }),
    see(hook, [...at(hook, 1000, 0, 1, true), ...at(hook, 2000, 0, 0, false, 1.5)], { scale: true }),
    // 뒤집어도 돌린 것과 같은 기호는 뒤집힌 것이 아니다
    see(outlet, at(outlet, 1000, 0, 0.7, true), { flip: false }),
  ])).toEqual(['2 text text:WP 겹침 1', '1 more part', '2 more', '1 flip size', '3', '2']);
});

/** 콘센트 하나: 원과 선 둘. how = 선 · 폴리선 · 블록 */
function put(d: PlanDoc, x: number, y: number, how: 'line' | 'poly' | 'block' = 'line', a = 0, k = 1): string[] {
  const p = (u: number, v: number) => ({ x: x + k * (u * Math.cos(a) - v * Math.sin(a)), y: y + k * (u * Math.sin(a) + v * Math.cos(a)), z: 0 });
  if (how === 'block') {
    if (!d.doc.blocks.has('콘'))
      d.doc.blocks.set('콘', { name: '콘', handle: d.session.newHandle(), recordHandle: d.session.newHandle(), basePoint: p(0, 0), flags: 0, endHandle: d.session.newHandle(), entities: [{ type: 'CIRCLE', center: p(0, 0), radius: 100 * k }, { type: 'LINE', start: p(-100, 0), end: p(100, 0) }, { type: 'LINE', start: p(-100, 60), end: p(-100, -60) }].map((e) => ({ ...entityDefaults(), handle: d.session.newHandle(), ...e })) as Entity[] });
    return [d.add({ type: 'INSERT', block: '콘', insert: p(0, 0), scale: { x: 1, y: 1, z: 1 }, rotation: a, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] })];
  }
  const line = (u: ReturnType<typeof p>, v: ReturnType<typeof p>): string => (how === 'poly' ? d.add({ type: 'LWPOLYLINE', ...packLw([v, u].map((q) => ({ ...q, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: false, plinegen: false, constantWidth: 0, elevation: 0 }) : d.add({ type: 'LINE', start: u, end: v }));
  return [line(p(-100, 60), p(-100, -60)), d.add({ type: 'CIRCLE', center: p(0, 0), radius: 100 * k }), line(p(-100, 0), p(100, 0))];
}

it('크게 그린 기호를 꿰뚫고 두 끝이 멀리 나간 배선은, 끝이 아무 데도 닿지 않아도 기호의 것이 아니다. 조금 삐져나온 줄은 다른 기호다(830차)', async () => {
  const big = at(desk, 5000, 0, 0, false, 2);
  const wire = (out: number): Mark[] => [...big, L(6200, -out, 6200, 1200 + out)];
  // 두 배로 그린 책상(반지름 1,342)을 세로로 지나는 선: 위아래로 2,000은 배선, 500은 그 책상의 것
  expect([await see(desk, wire(2000)), await see(desk, wire(500))]).toEqual([await see(desk, big), await see(desk, [])]);
  expect(await see(desk, big)).toContain('size');
});
it('구역과 도면층마다 세고, 범례의 이름을 읽고, 세기로 한 것과 뺀 것을 기억하고, 단위가 다른 도면에서도 찾는다', async () => {
  const d = new PlanDoc().layer('전열');
  const own = put(d, 1000, 1000);
  const twin = put(d, 3000, 1000, 'poly', 1);
  put(d, 12000, 1000, 'block');
  d.layer('비상');
  // 가운데가 구역의 금(10,000)에 걸렸다: 짧은 선이 왼쪽에 있어 왼쪽의 것이다
  put(d, 10000, 3000);
  put(d, 5000, 5000, 'line', 0, 1.5);
  d.layer('0').text('범례', 21500, 4000, { h: 300, align: 1 });
  d.rect([20000, 0, 23000, 4500]);
  put(d, 20600, 1000);
  d.text('콘센트', 21200, 900, { h: 200 });
  d.line(20200, 2000, 22000, 2000);
  const { st, app } = planApp(d);
  const q = new SymbolCount(app, st);
  const { kept } = (await q.add(own, '기호 1'))!;
  q.set({ zones: [{ name: '사무실', rect: [0, 0, 10000, 9000] }, { name: '복도', rect: [10000, 0, 19000, 9000] }], layer: true });
  await q.run();
  const sheet = (): string[] => q.sheet((s) => s).map((r) => r.join('|'));
  expect([sheet(), q.seen[0]!.legend, q.legendName(kept.id), groupsOf(q.seen[0]!.near).map((g) => [g.why, g.hits.length])]).toEqual([['기호|구역|도면층|개수', '기호 1|사무실|비상|1', '기호 1|사무실|전열|2', '기호 1|복도|전열|1', '기호 1|합계||4'], 1, '콘센트', [[['size'], 1]]]);
  // 같은 모양을 다시 고르면 간직한 것을 쓴다
  expect([(await q.add(twin, '기호 2'))!.had, q.all.length]).toEqual([true, 1]);
  q.rename(kept.id, '콘센트');
  q.decide(kept.id, q.seen[0]!.near, true);
  q.decide(kept.id, [q.seen[0]!.hits[0]!], false);
  q.set({ layer: false });
  expect([sheet(), q.seen[0]!.out.length]).toEqual([['기호|구역|개수', '콘센트|사무실|3', '콘센트|복도|1', '콘센트|합계|4'], 1]);
  // cm로 그린 다른 도면: 간직한 기호를 골라 센다. 파일로 주고받은 것도 같다
  const other = new PlanDoc();
  other.doc.header.set('$INSUNITS', 5);
  put(other, 100, 100, 'poly', 0.3, 0.1);
  put(other, 300, 100, 'line', 0, 1);
  const two = planApp(other);
  const o = new SymbolCount(two.app, two.st);
  o.all = [];
  expect([o.take(JSON.parse(q.file())), o.take(JSON.parse(q.file())), o.take({ symbols: [{ name: '빈 것', marks: [] }] })]).toEqual([{ added: 1, same: 0, bad: 0 }, { added: 0, same: 1, bad: 0 }, { added: 0, same: 0, bad: 1 }]);
  o.use(o.all[0]!.id, true);
  await o.run();
  expect([o.all[0]!.name, o.seen[0]!.hits.length, o.seen[0]!.near.map((h) => [h.why, Math.round(h.s)])]).toEqual(['콘센트', 1, []]);
  expect(readKept({ name: '콘', marks: [{ k: 't', c: { x: 0, y: 0 }, h: 1, text: 'S' }] })).toBeNull();
});

it('찾은 것을 블록 하나와 그 삽입으로 한 번에 바꾸고, 모습이 달라질 것은 그대로 두고 말한다', async () => {
  const d = new PlanDoc();
  const own = put(d, 1000, 1000);
  put(d, 3000, 1000, 'poly', 1);
  put(d, 5000, 1000, 'block');
  // 짧은 선의 몫을 벽이 겸했다
  const wall = d.line(6900, -3000, 6900, 4000);
  d.add({ type: 'CIRCLE', center: { x: 7000, y: 1000, z: 0 }, radius: 100 });
  d.line(6900, 1000, 7100, 1000);
  d.layer('딴');
  put(d, 9000, 1000);
  const { st, app } = planApp(d);
  const list = (): string[] => st.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle);
  const was = list();
  const q = new SymbolCount(app, st);
  // 앞 시험에서 간직한 기호가 없는 브라우저다
  q.all = [];
  await q.add(own, '콘센트*1');
  await q.run();
  const got = await toBlocks(q, q.seen[0]!, ctx());
  const inserts = st.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is InsertEntity => e.type === 'INSERT' && e.block !== '콘');
  expect([got, inserts.map((e) => [e.block, Math.round(e.insert.x), +e.rotation.toFixed(6), e.layer]), st.doc.blocks.get(tableKey('콘센트_1'))!.entities.length, list().includes(wall)]).toEqual([{ name: '콘센트_1', done: 2, left: { block: 1, wire: 1, other: 1 } }, [['콘센트_1', 1000, 0, '0'], ['콘센트_1', 3000, 1, '0']], 3, true]);
  // 첫 객체가 있던 자리에 들어가 위아래가 그대로다
  expect(list().slice(0, 2)).toEqual(inserts.map((e) => e.handle));
  await q.run();
  expect(q.seen[0]!.hits.length).toBe(5);
  st.session.undo();
  expect(list()).toEqual(was);
});

it('측량 좌표에 둔 블록을 돌려 놓아도 그 안의 채운 해치는 제자리에서 읽는다', () => {
  // 정의의 좌표가 2억이 넘는다. 전에는 해치만 몇 단위 비켜났다
  const [x, y, a] = [206_314_321.7, 327_360_555.3, 0.763];
  const d = new PlanDoc();
  const verts = Float64Array.from([x - 60, y, 0, x + 60, y, 0, x, y + 60, 0]);
  const hatch = { type: 'HATCH', patternName: 'SOLID', solid: true, associative: false, hatchStyle: 0, patternType: 1, patternAngle: 0, patternScale: 1, patternDouble: false, elevation: 0, paths: [{ flags: 2, polyline: { closed: true, verts } }], patternLines: [], pixelSize: 0, seedPoints: [] };
  d.doc.blocks.set('등', { name: '등', handle: d.session.newHandle(), recordHandle: d.session.newHandle(), basePoint: { x, y, z: 0 }, flags: 0, endHandle: d.session.newHandle(), entities: [{ ...entityDefaults(), handle: d.session.newHandle(), ...hatch } as unknown as Entity] });
  d.add({ type: 'INSERT', block: '등', insert: { x: x + 1000, y, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: a, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] });
  const { st, app } = planApp(d);
  const [fill] = marksOf(inkOf(st.doc, app.pickerFor(st, MODEL_SPACE)!, [-1e12, -1e12, 1e12, 1e12], 1, () => false, true)).filter((m) => m.k === 'f');
  // 세모의 가운데는 밑변에서 20 위다
  expect(fill && 'c' in fill && [fill.c.x - x - 1000, fill.c.y - y].map((v) => +v.toFixed(3))).toEqual([-20 * Math.sin(a), 20 * Math.cos(a)].map((v) => +v.toFixed(3)));
});
