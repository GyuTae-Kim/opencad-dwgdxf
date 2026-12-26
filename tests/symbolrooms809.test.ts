/** 809차: 기호 세기를 방 면적표 없이 방마다, 잘게 나눈 동그라미, 있는 블록으로 바꾸기, 타원으로 그린 벽. 평면은 손으로 짓고 답은 손셈이다 */
import { beforeEach, expect, it } from 'vitest';
import { PlanDims } from '../src/app/plandim';
import { fitBlock, toBlocks } from '../src/app/symbolblock';
import { SymbolCount, lettered } from '../src/app/symbolcount';
import { packLw } from '../src/core/lwpoly';
import { type InsertEntity, MODEL_SPACE, entityDefaults } from '../src/core/model';
import { enclosed } from '../src/edit/hatch/openings';
import { pieceToCurve } from '../src/edit/hatch/curves';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => globalThis.localStorage?.clear());

/** 콘센트: 동그라미와 선 둘. chop = 동그라미를 나눈 토막의 수, lines면 낱낱의 선으로 */
function outlet(d: PlanDoc, x: number, y: number, { a = 0, chop = 0, lines = false } = {}): string[] {
  const p = (u: number, v: number) => ({ x: x + u * Math.cos(a) - v * Math.sin(a), y: y + u * Math.sin(a) + v * Math.cos(a), z: 0 });
  const line = (u: ReturnType<typeof p>, v: ReturnType<typeof p>): string => d.add({ type: 'LINE', start: u, end: v });
  const ring = Array.from({ length: chop }, (_, i) => p(100 * Math.cos((2 * Math.PI * i) / chop), 100 * Math.sin((2 * Math.PI * i) / chop)));
  const round = !chop ? [d.add({ type: 'CIRCLE', center: p(0, 0), radius: 100 })] : lines ? ring.map((q, i) => line(q, ring[(i + 1) % chop]!)) : [d.add({ type: 'LWPOLYLINE', ...packLw(ring.map((q) => ({ ...q, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true, plinegen: false, constantWidth: 0, elevation: 0 })];
  return [...round, line(p(-100, 0), p(100, 0)), line(p(-100, 60), p(-100, -60))];
}
async function count(d: PlanDoc, own: string[]): Promise<{ q: SymbolCount; st: ReturnType<typeof planApp>['st'] }> {
  const { st, app } = planApp(d);
  const q = new SymbolCount(app, st);
  q.all = [];
  await q.add(own, '콘센트');
  await q.run();
  return { q, st };
}

it('방 면적표를 열지 않아도 벽을 읽어 방마다 세고, 이름은 안에 적힌 글이다', async () => {
  const d = new PlanDoc().house();
  d.text('거실', 2500, 3000, { h: 250, align: 1 });
  d.text('침실', 6500, 2500, { h: 250, align: 1 });
  d.layer('전열');
  const own = outlet(d, 1000, 1000);
  for (const [x, y] of [[3000, 1000], [6500, 1500], [6500, 9000]] as const) outlet(d, x, y);
  const { q } = await count(d, own);
  expect([q.rows().map((r) => [r.zone, r.hits.length]), q.guessedWalls]).toEqual([[['거실', 2], ['침실', 1], ['', 1]], ['벽체']]);
  q.set({ room: false });
  expect(q.rows().map((r) => [r.zone, r.hits.length])).toEqual([['', 4]]);
});

it('잘게 나눈 폴리선이나 낱낱의 선으로 풀린 동그라미는 같은 기호이고, 팔각형은 아니다', async () => {
  const d = new PlanDoc();
  const own = outlet(d, 0, 0);
  outlet(d, 1000, 0, { chop: 72, a: 0.3 });
  outlet(d, 2000, 0, { chop: 24, lines: true });
  outlet(d, 3000, 0, { chop: 8 });
  const { q, st } = await count(d, own);
  expect(q.seen[0]!.hits.map((h) => Math.round(h.to.x / 1000)).sort()).toEqual([0, 1, 2]);
  // 셋이 겉모습은 조금씩 다르다: 하나로 만든 블록으로 나머지를 바꾸지 않는다
  expect(await toBlocks(q, q.seen[0]!, ctx())).toMatchObject({ done: 1, left: { other: 2 } });
  expect(st.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'INSERT')).toHaveLength(1);
});

it('도면에 있는 블록으로 바꾼다: 크기와 방향이 다르면 말하고 꼭 겹치게, 모양이 다르면 가운데를 맞춰 놓는다', async () => {
  const d = new PlanDoc().layer('전열');
  const own = outlet(d, 0, 0);
  outlet(d, 2000, 500, { a: Math.PI / 2 });
  const nh = (): string => d.session.newHandle();
  const block = (name: string, list: object[]): void => void d.doc.blocks.set(name, { name, handle: nh(), recordHandle: nh(), basePoint: { x: 50, y: 0, z: 0 }, flags: 0, endHandle: nh(), entities: list.map((e) => ({ ...entityDefaults(), handle: nh(), ...e })) as never });
  const P = (x: number, y: number) => ({ x, y, z: 0 });
  // 반으로 줄이고 90도 돌려 그린 콘센트. 기준점은 동그라미의 오른쪽 끝이다
  block('콘', [{ type: 'CIRCLE', center: P(0, 0), radius: 50 }, { type: 'LINE', start: P(0, -50), end: P(0, 50) }, { type: 'LINE', start: P(-30, -50), end: P(30, -50) }]);
  block('네모', [{ type: 'LINE', start: P(0, 0), end: P(300, 0) }, { type: 'LINE', start: P(300, 0), end: P(300, 100) }]);
  const { q, st } = await count(d, own);
  const { sym } = q.seen[0]!;
  const [fit, other] = [(await fitBlock(st.doc, sym, '콘'))!, (await fitBlock(st.doc, sym, '네모'))!];
  expect([[fit.same, fit.scale, Math.round((fit.turn * 180) / Math.PI), fit.flip], [other.same, other.sizes]]).toEqual([[true, 2, 270, false], [false, [[200, 200], [300, 100]]]]);
  const done = await toBlocks(q, q.seen[0]!, ctx(), fit);
  const inserts = st.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is InsertEntity => e.type === 'INSERT');
  // 돌리기 전의 (50, 0)은 기호에서 (0, -100)에 놓인다
  expect([done?.done, inserts.map((e) => [e.block, e.layer, e.scale.x, Math.round((e.rotation * 180) / Math.PI) % 360, Math.round(e.insert.x) + 0, Math.round(e.insert.y)])]).toEqual([2, [['콘', '전열', 2, 270, 0, -100], ['콘', '전열', 2, 0, 2100, 500]]]);
  await q.run();
  expect(q.seen[0]!.hits.length).toBe(2);
  st.session.undo();
  expect(st.doc.blocks.get(MODEL_SPACE)!.entities.some((e) => e.type === 'INSERT')).toBe(false);
});

it('타원으로 그린 벽에 창이 있어도 방을 읽고, 그 벽은 재지 않는다고 한 곳으로 말한다. 방 면적에서도 그 자리를 막는다', () => {
  const d = new PlanDoc().layer('벽체');
  const [W, H, A, t] = [6000, 5000, 4000, 200];
  d.path([W, 0], [0, 0], [0, H], [W, H]);
  d.path([W, t], [t, t], [t, H - t], [W, H - t]);
  const g = Math.PI / 12;
  const half = (a: number, b: number, s: number, e: number): string => d.add({ type: 'ELLIPSE', center: { x: W, y: H / 2, z: 0 }, majorAxis: { x: a, y: 0, z: 0 }, ratio: b / a, startParam: s, endParam: e, extrusion: { x: 0, y: 0, z: 1 } });
  for (const k of [0, t]) for (const [s, e] of [[-Math.PI / 2, -g], [g, Math.PI / 2]] as const) half(A - k, H / 2 - k, s, e);
  for (const s of [-g, g]) d.line(W + A * Math.cos(s), H / 2 + (H / 2) * Math.sin(s), W + (A - t) * Math.cos(s), H / 2 + (H / 2 - t) * Math.sin(s));
  const { st, app } = planApp(d);
  const p = new PlanDims(app, st, [-9000, -9000, 20000, 15000]);
  Object.assign(p.set, { denom: 100 });
  expect(p.load()).toBe(true);
  expect([p.view!.read.rooms.length, p.view!.read.doubts.map((x) => x.why), p.view!.rounds.walls]).toEqual([1, ['oval'], 0]);
  // 안쪽 면만: 타원의 끝에서 15도씩 돌아선 두 끝을 잇는다
  const [a, b] = [A - t, H / 2 - t];
  const arc = (s: number, e: number) => pieceToCurve({ k: 'ell', c: { x: 0, y: 0 }, u: { x: a, y: 0 }, v: { x: 0, y: b }, t0: s, dt: e - s })!;
  const curves = [arc(-Math.PI / 2, -g), arc(g, Math.PI / 2), pieceToCurve({ k: 'line', a: { x: 0, y: b }, b: { x: 0, y: -b } })!];
  const got = enclosed(curves, { x: 1000, y: 0 }, { limit: 1500, cap: 400, reach: 20000 });
  expect(got.openings.map((o) => o.map((q) => Math.round(Math.hypot(q.x / a, q.y / b) * 1000)))).toEqual([[1000, 1000]]);
});

it('글만 다른 기호를 속성이 든 블록 하나로 바꾼다: 글은 제자리와 제 각 그대로이고, 여러 줄 문자와 글이 없는 것은 남긴다. 한 번에 되돌아간다(810차)', async () => {
  const d = new PlanDoc().layer('전열');
  const head = (x: number, y: number, text: string, a = 0, turned = a): string[] => {
    const p = (u: number, v: number) => ({ x: x + u * Math.cos(a) - v * Math.sin(a), y: y + u * Math.sin(a) + v * Math.cos(a), z: 0 });
    return [d.add({ type: 'CIRCLE', center: p(0, 0), radius: 100 }), d.add({ type: 'LINE', start: p(100, 0), end: p(200, 0) }), ...(text ? [d.add({ type: 'TEXT', insert: p(0, 0), alignPoint: p(0, 0), halign: 1, valign: 2, height: 80, text, rotation: turned, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0 })] : [])];
  };
  const own = head(0, 0, 'S');
  head(1000, 0, 'WP', Math.PI / 2, 0);
  head(2000, 0, 'S', Math.PI / 2);
  head(3000, 0, '');
  const m = head(4000, 0, '');
  d.mtext('G', 4000, 0, { h: 80, attachment: 5 });
  const { q, st } = await count(d, own);
  expect([m.length, q.seen[0]!.hits.length, lettered(q.seen[0]!).length]).toEqual([2, 2, 3]);
  // 고르지 않으면 글이 돌아간 각까지 같은 것만이다
  const before = st.doc.blocks.get(MODEL_SPACE)!.entities.length;
  const got = await toBlocks(q, q.seen[0]!, ctx(), undefined, true);
  const inserts = st.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is InsertEntity => e.type === 'INSERT');
  const deg = (v: number): number => Math.round((v * 180) / Math.PI) % 360;
  expect([got, inserts.map((e) => [e.attribs.map((a) => `${a.tag}=${a.text}`).join(), deg(e.rotation), deg(e.attribs[0]!.rotation), e.attribs[0]!.alignPoint!.x])]).toEqual([{ name: '콘센트', done: 3, left: { mtext: 1, other: 1 } }, [['TEXT=S', 0, 0, 0], ['TEXT=WP', 90, 0, 1000], ['TEXT=S', 90, 90, 2000]]]);
  expect(st.doc.blocks.get('콘센트')!.entities.map((e) => e.type)).toEqual(['CIRCLE', 'LINE', 'ATTDEF']);
  st.session.undo();
  expect([st.doc.blocks.get(MODEL_SPACE)!.entities.length, st.doc.blocks.has('콘센트')]).toEqual([before, false]);
});

it('위아래의 글이 뒤바뀐 기호는 글이 다른 것이고, 배선이 획 위를 지나도 뒤집힌 것을 뒤집히지 않았다고 하지 않는다(810차)', async () => {
  const d = new PlanDoc();
  const two = (x: number, up: string, low: string): string[] => [d.add({ type: 'CIRCLE', center: { x, y: 0, z: 0 }, radius: 150 }), d.line(x - 150, 0, x + 150, 0), d.text(up, x, 60, { h: 60, align: 1 }), d.text(low, x, -60, { h: 60, align: 1 })];
  const own = two(0, '1', 'SD');
  two(1000, '1', 'SD');
  two(2000, 'SD', '1');
  const { q } = await count(d, own);
  expect([q.seen[0]!.hits.map((h) => h.to.x), q.seen[0]!.near.map((h) => [Math.round(h.to.x), h.why])]).toEqual([[0, 1000], [[2000, ['text']]]]);
  // 왼쪽이 길고 오른쪽이 짧은 받침. 둘째는 거울에 비친 것이고, 그 짧은 쪽 위로 배선이 지나간다
  const e = new PlanDoc();
  const seat = (x: number, k: 1 | -1): string[] => [e.add({ type: 'CIRCLE', center: { x, y: 250, z: 0 }, radius: 180 }), e.line(x - 220, -200, x + 220, -200), e.line(x + k * 220, -200, x + k * 220, 0), e.line(x - k * 220, -200, x - k * 220, 60)];
  const first = seat(0, 1);
  seat(3000, -1);
  e.line(3000 - 220, -200, 3000 - 220, 4000);
  const r = await count(e, first);
  r.q.change(r.q.seen[0]!.kept.id, { opt: { ...r.q.seen[0]!.kept.opt, flip: false } });
  await r.q.run();
  expect([r.q.seen[0]!.hits.length, r.q.seen[0]!.near.map((h) => h.why)]).toEqual([1, [['flip']]]);
});

it('배선이 동그라미의 한가운데를 지나는 것을 가로획이 든 기호로 세지 않고, 벽이 가장자리의 획을 겸한 것은 센다(810차)', async () => {
  const d = new PlanDoc();
  const ring = (x: number): string => d.add({ type: 'CIRCLE', center: { x, y: 0, z: 0 }, radius: 100 });
  // 가로획이 든 동그라미, 배선이 지나가는 빈 동그라미
  const own = [ring(0), d.line(-100, 0, 100, 0)];
  ring(3000);
  d.line(1000, 0, 5000, 0);
  const { q } = await count(d, own);
  expect([q.seen[0]!.hits.map((h) => h.to.x), q.seen[0]!.near.map((h) => [h.to.x, h.why])]).toEqual([[0], [[3000, ['run']]]]);
});
