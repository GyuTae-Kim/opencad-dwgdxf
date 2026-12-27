/** 812차: 관로(SEWER)의 짜임과 관 바닥의 높이, 종단도, 도면에 넣고 고치기, 적힌 글과 견주기. 답은 손셈이다 */
import { beforeEach, expect, it } from 'vitest';
import { Sewer } from '../src/app/sewer';
import { SewerDraw, spread, withPoints } from '../src/app/sewer-draw';
import { cellMeasure } from '../src/app/tablefit';
import { lwVertices, packLw } from '../src/core/lwpoly';
import { type CircleEntity, type Entity, type LwPolylineEntity, MODEL_SPACE, type MTextEntity } from '../src/core/model';
import { type Leg, levelsOf, passes } from '../src/edit/sewer/levels';
import { FIRST_OPTS, holeMark, kindOf, readHole, readNote } from '../src/edit/sewer/mark';
import { flowOf, netOf } from '../src/edit/sewer/net';
import { readLevels, readSlope, readSpan, slopeText } from '../src/edit/sewer/words';
import { readTable } from '../src/edit/table/read';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => globalThis.localStorage?.clear());
type XY = [number, number];
const way = (id: string, ...pts: XY[]) => ({ id, pts: pts.map(([x, y]) => ({ x, y })), s: pts.map((_, i) => pts.slice(1, i + 1).reduce((n, p, k) => n + Math.hypot(p[0] - pts[k]![0], p[1] - pts[k]![1]), 0)), stops: pts.map((_, i) => i) });
const round = (v: number | null | undefined): number | null => (v === null || v === undefined ? null : Math.round(v * 1000) / 1000);
const poly = (...pts: XY[]) => packLw(pts.map(([x, y]) => ({ x, y, bulge: 0, startWidth: 0, endWidth: 0 })));

const desk = async (plan: (d: PlanDoc) => string[], out: XY, code = 6) => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', code);
  d.layer('오수관');
  const handles = plan(d);
  const { st, app } = planApp(d);
  Object.assign(app, { fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  const s = new Sewer(app, st);
  s.load();
  const draw = new SewerDraw(s);
  const got = await draw.create(handles, { x: out[0], y: out[1] }, ctx());
  const model = (): Entity[] => st.doc.blocks.get(MODEL_SPACE)!.entities;
  const by = (name: string): number => s.mine!.nodes.findIndex((n) => n.v.name === name);
  const leg = (name: string): Leg => s.mine!.levels.legs.get(by(name))!;
  const swap = (e: Entity, to: object): void => (st.session.commit({ label: 'E', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, ...to } as Entity }] }), s.load());
  const labels = (): string[] => model().flatMap((e) => (readNote(e)?.kind === 'pipe' ? [(e as MTextEntity).text.replace(/\{\\f[^;]*;(.)\}/g, '$1')] : [])).sort();
  return { app, s, st, draw, got, model, by, leg, swap, labels };
};
const pl = (d: PlanDoc, ...pts: XY[]): string => d.add({ type: 'LWPOLYLINE', ...poly(...pts), closed: false, plinegen: false, constantWidth: 0, elevation: 0 });

it('선을 그린 쪽과 상관없이 나가는 끝으로 흐른다. 가운데에 닿은 갈래는 이어지고, 가로지르기만 한 것은 이어지지 않는다', () => {
  // 0 → 40 → 80이고 (20, 0)에 갈래가 닿는다. (60, 0)은 다른 관이 위로 지나간다
  const net = netOf([way('a', [80, 0], [40, 0], [0, 0]), way('b', [20, 0], [20, -30]), way('c', [40, 0], [40, 20], [60, 20], [60, -20])]);
  const end = net.nodes.findIndex((p) => p.x === 80);
  const flow = flowOf(net, end);
  expect([net.nodes.length, net.spans.length, flow.loops.length]).toEqual([8, 7, 0]);
  // 줄기: 가장 긴 (60, -20)에서, 나머지는 저마다의 처음에서 앞의 줄기까지
  expect(flow.lines.map((l) => l.map((i) => `${net.nodes[i]!.x},${net.nodes[i]!.y}`).join(' '))).toEqual(['60,-20 60,20 40,20 40,0 80,0', '20,-30 20,0 40,0', '0,0 20,0']);
  // 고리는 흐르는 쪽을 정할 수 없고, 겹쳐 그린 선은 하나다
  expect(flowOf(netOf([way('a', [0, 0], [30, 0], [30, 30], [0, 0])]), 0).loops.length).toBe(1);
  expect(netOf([way('a', [0, 0], [30, 0]), way('b', [30, 0], [0, 0])])).toMatchObject({ twins: 1, spans: [{ long: 30 }] });
  // 틈: 위의 관의 바깥 아랫면에서 아래 관의 바깥 윗면까지
  const levels = levelsOf(flow, { ...FIRST_OPTS, slope: 0.01, drop: 0, cover: 1 }, (n) => ({ ground: net.nodes[n]!.x === 0 ? 20 : 10, drop: null }), () => ({ d: 300, t: 50, slope: null, up: null, down: null }), () => null);
  const [x] = passes([...levels.legs.values()]);
  // (60, -20)의 처음 바닥 10 − 1 − 0.35 = 8.65에서 80 m를 내려오면 7.85. 20 m 아래의 8.45와 (40, 0)에서 20 m 간 7.65: 8.45 − 0.05 − (7.65 + 0.35)
  const main = levels.legs.get(net.nodes.findIndex((p) => p.x === 40 && p.y === 0))!;
  expect([main.up, x!.gap].map(round)).toEqual([7.85, 0.4]);
});

it('관 바닥은 가장 낮은 것에서 이어 가고, 지름이 커지면 관의 위를 맞춘다. 흙덮기는 관의 바깥 윗면까지이고 사이의 땅도 본다', () => {
  const net = netOf([way('a', [0, 0], [30, 0], [60, 0]), way('b', [30, 0], [30, 30])]);
  const at = (x: number, y: number): number => net.nodes.findIndex((p) => p.x === x && p.y === y);
  const flow = flowOf(net, at(60, 0));
  const pipes = new Map([[at(0, 0), { d: 300, t: 0 }], [at(30, 30), { d: 200, t: 0 }], [at(30, 0), { d: 400, t: 50 }]]);
  const of = (match: 'top' | 'low', more: object = {}) => levelsOf(flow, { ...FIRST_OPTS, slope: 0.01, drop: 0.05, cover: 1, match, wide: 1, side: 0.5, bed: 0.1 }, (n) => ({ ground: n === at(30, 30) ? 9.5 : 10, drop: null }), (n) => ({ slope: null, up: null, down: null, ...pipes.get(n)!, ...(n === at(30, 0) ? more : {}) }), (s) => (s.a === at(30, 0) ? [{ s: 0, z: 10 }, { s: 15, z: 8.7 }, { s: 30, z: 10 }] : [{ s: 0, z: 10 }, { s: s.long, z: 10 }]));
  // 처음 바닥: 10 − 1 − 0.3 = 8.7 → 8.4, 9.5 − 1 − 0.2 = 8.3 → 8.0. 관의 위는 8.7과 8.2: 8.2 − 0.4 − 0.05 = 7.75
  const top = of('top').legs.get(at(30, 0))!;
  expect([top.up, top.down, top.coverUp, top.least!.v, top.least!.s].map(round)).toEqual([7.75, 7.45, 1.8, round(8.7 - (7.75 - 0.15) - 0.45), 15]);
  expect([round(of('low').legs.get(at(30, 0))!.up), top.faults]).toEqual([7.95, ['shallow']]);
  // 파는 흙: 바닥은 관 바닥에서 0.15 아래. 깊이 2.4 → 1.25 → 2.7, 폭 1에 양옆 0.5씩
  const dug = (a: number, b: number): number => 15 * ((a + b) / 2 + (0.5 * (a * a + a * b + b * b)) / 3);
  expect(top.dig).toBeCloseTo(dug(2.4, 1.25) + dug(1.25, 2.7), 6);
  // 사람이 넣은 바닥으로 거꾸로 기울면 말한다. 들어오는 것보다 높은 것도
  expect(of('top', { up: 8.1, down: 8.4 }).legs.get(at(30, 0))!.faults).toEqual(['shallow', 'back', 'rise']);
});

it('지름을 바꾸거나 맨홀을 옮기면 글과 종단도가 함께 바뀌고 한 번에 되돌아간다. 사람이 옮기고 고친 글은 둔다', async () => {
  const q = await desk((d) => [pl(d, [90, 0], [60, 0], [30, 0], [0, 0])], [90, 0]);
  const o = q.s.mine!;
  Object.assign(o.opts, { slope: 0.01, drop: 0.05, cover: 1 });
  [10, 9.5, 9.2, 9].forEach((g, i) => (o.nodes[q.by(`MH-${i + 1}`)]!.v.ground = g));
  spread(o, q.by('MH-2'), 'down', { d: 400 });
  await q.draw.apply(o, ctx());
  // 8.7 → 8.4, 관의 위 8.7에 맞춰 8.3 − 0.05 = 8.25 → 7.95, 7.9 → 7.6
  expect(['MH-1', 'MH-2', 'MH-3'].map((m) => [round(q.leg(m).up), round(q.leg(m).down), round(q.leg(m).coverDown)])).toEqual([[8.7, 8.4, 0.8], [8.25, 7.95, 0.85], [7.9, 7.6, 1]]);
  expect([q.labels(), round(q.s.lower(q.s.mine!))]).toEqual([['Ø300 L=30.0 S=10‰', 'Ø400 L=30.0 S=10‰', 'Ø400 L=30.0 S=10‰'], 0.2]);
  await q.draw.insertCharts(q.s.mine!, q.s.mine!.flow!.lines, { x: 0, y: -100 }, ctx());
  const chart = (): Entity[] => [...q.st.doc.blocks].find(([k]) => /^SEWER_/.test(k))![1].entities;
  /** 종단도의 관의 선을 눈금으로 되읽은 두 끝의 높이. 가로는 그대로, 세로는 500 / 100배 */
  const read = (): number[][] => {
    const ticks = chart().flatMap((e) => (e.type === 'TEXT' && e.halign === 2 ? [{ z: Number(e.text), y: e.insert.y }] : [])).slice(1);
    return chart().flatMap((e) => (e.type === 'LWPOLYLINE' && !e.closed && (e.color as { aci?: number }).aci === 5 ? [[1, 4].map((i) => Math.round((ticks[0]!.z + (e.verts[i]! - ticks[0]!.y) / 5) * 1000) / 1000)] : []));
  };
  // 맨홀의 벽에서 벽까지: 가운데에서 0.625씩 안쪽
  const wall = (up: number, down: number, d: number): number[][] => [0, d].map((v) => [up - 0.00625 + v, down + 0.00625 + v].map((z) => Math.round(z * 1000) / 1000));
  expect(read()).toEqual([...wall(8.7, 8.4, 0.3), ...wall(8.25, 7.95, 0.4), ...wall(7.9, 7.6, 0.4)]);
  expect(await q.draw.stale(q.s.mine!)).toBe(false);
  const was = JSON.stringify([q.labels(), read()]);
  await q.draw.move(q.s.mine!, q.by('MH-2'), { x: 30, y: 40 }, ctx());
  const w = q.model().find((e) => kindOf(e) === 'way') as LwPolylineEntity;
  expect([lwVertices(w).map((v) => [v.x, v.y]), q.leg('MH-1').span.long, round(q.leg('MH-1').down), q.labels()[0]]).toEqual([[[90, 0], [60, 0], [30, 40], [0, 0]], 50, 8.2, 'Ø300 L=50.0 S=10‰']);
  expect(read()[0]![1]).toBe(round(8.2 + 0.00625));
  q.st.session.undo();
  q.s.load();
  expect(JSON.stringify([q.labels(), read()])).toBe(was);
  // 사람이 비켜 놓은 글과 고친 글
  const [a, b] = q.model().filter((e) => readNote(e)?.kind === 'pipe') as MTextEntity[];
  q.swap(a!, { insert: { ...a!.insert, y: a!.insert.y + 7 } });
  q.swap(b!, { text: '별도' });
  const own = q.s.mine!;
  spread(own, q.by('MH-1'), 'all', { slope: 0.02 });
  expect((await q.draw.apply(own, ctx()))!.kept).toEqual({ hand: 1, gone: 0, locked: 0, lost: 0 });
  const now = (h: string): MTextEntity => q.model().find((e) => e.handle === h) as MTextEntity;
  expect([round(now(a!.handle).insert.y - a!.insert.y), now(b!.handle).text, q.labels().length]).toEqual([7, '별도', 3]);
  // 표시만 옮긴 맨홀은 꼭짓점과 다르다고 안다
  const c = q.model().find((e) => kindOf(e) === 'hole' && (e as CircleEntity).center.x === 60) as CircleEntity;
  q.swap(c, { center: { ...c.center, y: 9 } });
  expect(q.s.mine!.strayed.map((x) => [q.s.mine!.nodes[x.i]!.v.name, x.to.y])).toEqual([['MH-3', 9]]);
  expect(readHole({ ...c, xdata: [holeMark(readHole(c)!)] } as Entity)).toEqual(readHole(c));
});

it('m 도면에 넣은 표의 열은 글과 표 유형의 여백이 드는 폭이다', async () => {
  const q = await desk((d) => [pl(d, [0, 0], [30, 0], [60, 0])], [60, 0]);
  await q.draw.insertTable('pipes', { ...ctx(), getPoint: async () => ({ point: { x: 0, y: -20 } }) } as never);
  const e = q.model().find((x) => kindOf(x) === 'pipes')!;
  const { data, style } = readTable(e as never, q.st.doc)!;
  // 표 유형의 글자 4.5를 1.25로 줄여도 여백 1.5는 줄지 않는다
  const k = 1.25 / style.cells.data.height;
  expect([k < 1 / 3, style.hMargin]).toEqual([true, 1.5]);
  expect(data.colWidths[0]).toBeGreaterThanOrEqual(cellMeasure(q.app, q.st.doc, style)('MH-1 ~ MH-2', false) * k + 3 - 1e-6);
});

it('적힌 관경 · 거리 · 기울기와 지반고 · 관저고를 읽어 다른 것만 말하고, 읽을 수 없는 것은 읽지 않는다', async () => {
  const q = await desk((d) => {
    const h = pl(d, [0, 0], [25, 0], [65, 0]);
    d.layer('글');
    d.text('%%c300 L=25.0 S=5\u2030', 12, 1.5, { h: 1, align: 1 });
    d.text('Ø400 L=41.0 S=0.5%', 45, 1.5, { h: 1, align: 1 });
    d.text('GL 12.35 / IL 10.90', 0, -3, { h: 1, align: 1 });
    d.text('IL 10.60', 25, 4, { h: 1, align: 1 });
    return [h];
  }, [65, 0]);
  const o = q.s.mine!;
  for (const [n, v] of q.s.written().fill) Object.assign(n.v, v);
  await q.draw.apply(o, ctx());
  const { differs, unsure, seen } = q.s.written();
  // 10.90 − 0.125 = 10.775, 관의 위를 맞춰 11.075 − 0.4 − 0.02 = 10.655
  expect([differs.map((x) => [x.what, x.said, x.now]), unsure.length, seen]).toEqual([[['long', 'L=41', 'L=40'], ['low', '10.60', '10.78 / 10.66']], 0, 9]);
  expect(['Ø300 L=25.0 S=5\u2030', '%%C450 S=1/200', 'Ø300', 'S=5 L=20', 'HP D=600 L=40.5 S=3.0/1000'].map((t) => ((z) => z && [z.d?.v ?? null, z.slope ? Math.round(z.slope.v * 1e6) / 1e6 : null])(readSpan(t)))).toEqual([[300, 0.005], [450, 0.005], null, null, [600, 0.003]]);
  expect(['G.L.=12.35', '지반고 12.35 관저고 10.9', 'GL 12', 'ANGLE 12.5'].map((t) => ((z) => z && [z.ground?.v ?? null, z.low?.map((x) => x.v) ?? null])(readLevels(t)))).toEqual([[12.35, null], [12.35, [10.9]], null, null]);
  expect([readSlope('1:200', 'mille'), readSlope('0.5', 'cent'), readSlope('x', 'mille'), slopeText(-0.005, 'ratio')]).toEqual([0.005, 0.005, null, '-1:200']);
});

it('813차: 긴 구간을 간격마다 나눠 맨홀을 넣는다. 관을 이어받고, 정한 바닥은 맨 아래에 남고, 한 번에 되돌아간다', async () => {
  const { s, draw, st } = await desk((d) => [pl(d, [0, 0], [100, 0]), d.line(100, 0, 130, 0)], [130, 0]);
  const o = s.mine!;
  Object.assign(o.nodes[o.flow!.lines[0]![0]!]!.v, { up: 10, down: 9, d: 400 });
  await draw.apply(o, ctx());
  const read = () => s.legs(s.mine!).map(({ leg: l }) => [round(l.span.long), l.pipe.d, round(l.up), round(l.down)]);
  const was = read();
  // 100 ÷ 30 → 넷. 정한 1 m를 곧게 나누고 사이의 단차는 없다. 30은 넘지 않는다
  const legs = s.legs(s.mine!).map((x) => x.leg);
  expect(await draw.divide(s.mine!, legs, 30, { even: true, rename: true }, ctx())).toMatchObject({ n: 3, fixed: 0 });
  expect([read(), s.holes(s.mine!).map((i) => s.mine!.nodes[i]!.v.name)]).toEqual([[[25, 400, 10, 9.75], [25, 400, 9.75, 9.5], [25, 400, 9.5, 9.25], [25, 400, 9.25, 9], was[1]], ['MH-1', 'MH-2', 'MH-3', 'MH-4', 'MH-5', 'MH-6']]);
  st.session.undo();
  s.load();
  expect(read()).toEqual(was);
  // 위에서부터 30마다. 선은 나뉜다
  const again = s.legs(s.mine!).map((x) => x.leg);
  await draw.divide(s.mine!, again, 40, { even: false, rename: false }, ctx());
  expect(read().map((x) => x[0])).toEqual([40, 40, 20, 30]);
  // 굽은 변은 같은 원의 두 호로
  const half = withPoints([{ x: 0, y: 0, bulge: 1, startWidth: 0, endWidth: 0 }, { x: 20, y: 0, bulge: 0, startWidth: 0, endWidth: 0 }], false, [{ x: 10, y: -10 }]);
  expect(half.map((v) => [round(v.x), round(v.y), round(v.bulge)])).toEqual([[0, 0, 0.414], [10, -10, 0.414], [20, 0, 0]]);
});
