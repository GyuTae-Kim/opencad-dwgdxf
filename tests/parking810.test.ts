/** 810차: 주차 구획(PARKING)의 셈 — 줄에 앉히기, 두른 자리에 채우기, 번호, 줄 다시 놓기, 그려진 구획 찾기, 재기. 도면은 손으로 짓고 답은 손셈이다 */
import { beforeEach, expect, it } from 'vitest';
import { Parking, sizeName } from '../src/app/parking';
import { type InsertEntity, MODEL_SPACE } from '../src/core/model';
import { type Bay, Lot, OPEN, driveAlong } from '../src/edit/parking/check';
import { type FillRules, alongLine, edgesOf, fillArea } from '../src/edit/parking/fill';
import { findStalls } from '../src/edit/parking/find';
import { parkMark, readParkMark } from '../src/edit/parking/mark';
import { newViewport } from '../src/edit/filecmds/layoutgeom';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => globalThis.localStorage?.clear());

type P = [number, number];
const pts = (l: P[]): { x: number; y: number }[] => l.map(([x, y]) => ({ x, y }));
const box = (x: number, y: number, w: number, h: number): { x: number; y: number }[] => pts([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
const KIND = { name: '일반', w: 2500, l: 5000 };
const RULES: FillRules = { angle: 90, lean: 1, aisle: 6000, clear: 0, back: false, double: true, cross: 0, turn: null };

it('줄에는 네모가 통째로 들어가는 것만 앉히고, 기둥 뒤부터 다시 놓고, 걸린 자리를 말한다', () => {
  const row = (long: number, rules: Partial<FillRules>, posts: ReturnType<typeof box>[] = [], solids: ReturnType<typeof box>[] = []) => {
    const got = alongLine({ x: 0, y: 0 }, { x: long, y: 0 }, 1, () => KIND, { ...RULES, aisle: 0, ...rules }, { segs: [...posts.flatMap(edgesOf), { a: { x: -500, y: 0 }, b: { x: long, y: 0 } }], solids });
    return [got.list.map((x) => Math.round(x.x)), got.missed.length];
  };
  // 60도: 한 칸이 줄을 따라 4,665를 차지하고 2,887마다 놓인다. 10 m에는 둘이고, 끝에 남는 세모는 자리가 아니다
  expect([row(10000, {}), row(10000, { angle: 60 }), row(10000, { angle: 0 }), row(12400, { back: true })]).toEqual([[[0, 2500, 5000, 7500], 0], [[0, 2887], 0], [[0, 5000], 0], [[9900, 7400, 4900, 2400], 0]]);
  const post = box(3000, 1000, 600, 600);
  expect([row(10000, {}, [post]), row(10000, { clear: 200 }, [post]), row(10000, { back: true }, [post])]).toEqual([[[0, 3600, 6100], 1], [[0, 3800, 6300], 1], [[7500, 5000, 500], 1]]);
  // 앞의 차로에 든 기둥은 차로를 볼 때만, 통째로 두른 자리는 선에 닿지 않아도
  expect([row(10000, {}, [box(3000, 7000, 600, 600)]), row(10000, { aisle: 6000 }, [box(3000, 7000, 600, 600)]), row(10000, {}, [], [box(2600, -9000, 5000, 30000)])]).toEqual([[[0, 2500, 5000, 7500], 0], [[0, 3600, 6100], 1], [[0], 3]]);
});

it('두른 자리에는 줄과 차로가 드는 만큼 가장 많이 놓고, 안쪽 줄의 끝에는 차로를 남긴다', async () => {
  const fill = async (ring: ReturnType<typeof box>, rules: Partial<FillRules> = {}, posts: ReturnType<typeof box>[] = []) => ((g) => [g.rows.map((r) => r.list.length), g.missed.length])(await fillArea({ rings: [ring] }, KIND, () => KIND, { ...RULES, ...rules }, { segs: posts.flatMap(edgesOf), solids: [] }));
  // 25 × 16 m: 5 + 6 + 5. 한 줄씩이면 짧은 쪽으로 5 + 6 + 5 + 6 = 22에 여섯씩 두 줄이 열 하나보다 많다
  expect(await fill(box(0, 0, 25000, 16000))).toEqual([[10, 10], 0]);
  expect(await fill(box(0, 0, 25000, 16000), { double: false })).toEqual([[6, 6], 0]);
  // 25 × 32 m: 등을 맞댄 안쪽 두 줄은 양 끝에서 6 m씩 떨어진다: 13 m에 다섯
  expect(await fill(box(0, 0, 25000, 32000), { cross: 3, turn: 0 })).toEqual([[10, 5, 5, 10], 0]);
  expect(await fill(box(0, 0, 25000, 16000), { turn: 0 }, [box(10000, 4000, 500, 500)])).toEqual([[9, 10], 1]);
  // 땅의 긴 변이 기울어도 기둥은 저희끼리 나란하다: 줄을 기둥에 맞추면 기둥 사이 7.5 m에 셋씩 든다
  const posts = [0, 8100, 16200, 24300, 32400].map((x) => box(x, 4000, 600, 600));
  const lots = async (ring: ReturnType<typeof box>, turn: number | null): Promise<number> => (await fillArea({ rings: [ring] }, KIND, () => KIND, { ...RULES, double: false, turn }, { segs: posts.flatMap(edgesOf), solids: [] })).rows.reduce((n, r) => n + r.list.length, 0);
  const land = pts([[-100, -900], [33100, 0], [33100, 11500], [-100, 11500]]);
  expect([await lots(land, null), await lots(land, 0), await lots(land, Math.atan2(900, 33200))]).toEqual([12, 12, 8]);
  // 방향끼리는 센 수가 아니라 놓은 수로 견준다(831차): 줄을 벽에 붙이고 나면 하나가 더 놓이는 방향이 있다
  const slant = pts([[0, 0], [23000, 1600], [23000, 21600], [0, 21600]]);
  const four = [0, 1].flatMap((i) => [0, 1].map((j) => box(4900 + 8800 * i, 5400 + 8800 * j, 600, 600)));
  const laid = async (turn: number | null, lean: 1 | -1 = 1): Promise<number> => (await fillArea({ rings: [slant] }, KIND, () => KIND, { ...RULES, angle: 60, lean, aisle: 5000, cross: 3, turn }, { segs: four.flatMap(edgesOf), solids: [] })).rows.reduce((n, r) => n + r.list.length, 0);
  const each = await Promise.all([0, 1].flatMap((q) => ([1, -1] as const).flatMap((lean) => [laid((q * Math.PI) / 2, lean), laid(Math.atan2(1600, 23000) + (q * Math.PI) / 2, lean)])));
  expect([await laid(null), Math.max(...each)]).toEqual([13, 13]);
  // 남는 폭은 차로에 준다: 두 줄이 모두 벽에 붙는다. 한 줄씩일 때 뒤의 줄은 앞 줄의 차로가 끝나는 데까지 물러난다
  const backs = async (h: number, rules: Partial<FillRules>): Promise<number[]> => (await fillArea({ rings: [box(0, 0, 25000, h)] }, KIND, () => KIND, { ...RULES, turn: 0, ...rules }, { segs: [], solids: [] })).rows.map((r) => Math.round(r.at.y));
  expect([await backs(16400, {}), await backs(22000, { double: false })]).toEqual([[0, 16400], [0, 11000]]);
  // 차로의 폭이 모자라면 앞이 막힌 줄을 놓지 않는다
  expect(await fill(box(0, 0, 25000, 10900), { turn: 0 })).toEqual([[], 0]);
});

/** 앱에 놓은 것: 줄마다 [번호, 가운데의 x] */
const told = (q: Parking): string[] => q.stalls.map((s) => `${s.no}@${Math.round(s.c.x)}`);
const lot = (more: (d: PlanDoc) => void = () => {}) => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  d.layer('기둥');
  more(d);
  d.layer('바닥');
  const { st, app } = planApp(d);
  const q = new Parking(app, st);
  Object.assign(q.cfg, { aisle: 0, floor: 'B1' });
  q.load();
  return { q, st, d };
};
const inserts = (st: ReturnType<typeof lot>['st']): InsertEntity[] => st.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is InsertEntity => e.type === 'INSERT');

it('꺾인 선의 귀에서 두 줄이 겹치지 않고, 앞의 줄의 차로를 막지 않는다', () => {
  const { q } = lot();
  const n = (aisle: number): number[] => (Object.assign(q.cfg, { aisle }), q.along(pts([[0, 0], [10000, 0], [10000, 12000]]), 1).rows.map((r) => r.list.length));
  expect([n(0), n(6000)]).toEqual([[4, 2], [4]]);
});

it('종류를 섞어 놓고 번호를 매긴다. 지운 뒤 다시 매기면 이어지고, 사람이 고친 번호는 지킨다', () => {
  const { q, st } = lot((d) => d.path([5000, 4000], [5600, 4000], [5600, 4600], [5000, 4600], [5000, 4000]));
  Object.assign(q.cfg, { kinds: [{ ...KIND, n: 0 }, { name: '넓은', w: 3300, l: 5000, n: 1 }] });
  const { rows, missed } = q.along(pts([[0, 0], [16000, 0]]), 1);
  expect(q.commit(rows, missed, ctx())).toBe(5);
  // 넓은 것 하나가 먼저고, 기둥(5,000 ~ 5,600) 뒤에서 다시 시작한다
  expect([told(q), missed.map((p) => Math.round(p.x)), q.kindNames(), q.sheet((w) => w)]).toEqual([['B1-01@1650', 'B1-02@6850', 'B1-03@9350', 'B1-04@11850', 'B1-05@14350'], [4550], ['일반', '넓은'], [['층', '일반', '넓은', '합계'], ['B1', '4', '1', '5'], ['합계', '4', '1', '5']]]);
  const [, two, , four] = inserts(st);
  const at = (e: InsertEntity): number => st.doc.blocks.get(MODEL_SPACE)!.entities.indexOf(e);
  st.session.commit({ label: 'E', ops: [{ kind: 'modify', block: MODEL_SPACE, before: four!, after: { ...four!, attribs: four!.attribs.map((a) => (a.tag === 'NO' ? { ...a, text: 'B1-02' } : a)) } }, { kind: 'remove', block: MODEL_SPACE, entity: two!, index: at(two!) }] });
  q.load();
  expect([q.hands, q.renumber(true, ctx()), told(q)]).toEqual([1, 1, ['B1-01@1650', 'B1-03@9350', 'B1-02@11850', 'B1-04@14350']]);
  expect([q.renumber(false, ctx()), told(q).map((t) => t.slice(0, 5)), q.hands]).toEqual([2, ['B1-01', 'B1-02', 'B1-03', 'B1-04'], 0]);
  // 갈 지자: 둘째 줄은 거꾸로
  Object.assign(q.cfg, { zigzag: true, kinds: [{ ...KIND, n: 0 }], zone: 'A' });
  const two2 = [20000, 40000].flatMap((y) => q.along(pts([[0, y], [7500, y]]), 1).rows);
  q.commit(two2, [], ctx());
  expect(told(q).slice(4)).toEqual(['B1-A-01@1250', 'B1-A-02@3750', 'B1-A-03@6250', 'B1-A-06@1250', 'B1-A-05@3750', 'B1-A-04@6250']);
});

it('종류의 크기를 바꾸면 줄 전체를 다시 놓는다: 지운 자리는 비우고 고친 번호는 이어받고, 한 번에 되돌아간다. 저장하는 표지도 되읽는다', () => {
  const { q, st } = lot();
  const { rows } = q.along(pts([[0, 0], [15000, 0]]), 1);
  q.commit(rows, [], ctx());
  const [e] = inserts(st);
  const m = readParkMark(e!)!;
  expect([m.long, m.i, m.n, readParkMark({ ...e!, xdata: [parkMark(m)] })]).toEqual([15000, 0, 6, m]);
  const second = inserts(st)[1]!;
  const last = inserts(st)[5]!;
  st.session.commit({ label: 'E', ops: [{ kind: 'modify', block: MODEL_SPACE, before: last, after: { ...last, attribs: last.attribs.map((a) => (a.tag === 'NO' ? { ...a, text: 'VIP' } : a)) } }, { kind: 'remove', block: MODEL_SPACE, entity: second, index: st.doc.blocks.get(MODEL_SPACE)!.entities.indexOf(second) }] });
  q.load();
  q.set({ kinds: [{ name: '일반', w: 3000, l: 5000, n: 0 }] });
  expect(q.outsized(q.cfg.kinds[0]!)).toBe(5);
  // 15 m에 3 m는 다섯: 둘째 자리(1,500 + 3,000)를 비워 넷
  expect(q.relay((k) => ({ ...k, w: 3000 }), true, true, ctx())).toEqual({ rows: 1, before: 5, after: 4 });
  expect([told(q), q.stalls[0]!.bay.w, q.outsized(q.cfg.kinds[0]!)]).toEqual([['B1-01@1500', 'B1-02@7500', 'B1-03@10500', 'VIP@13500'], 3000, 0]);
  st.session.undo();
  q.load();
  expect(told(q)).toEqual(['B1-01@1250', 'B1-03@6250', 'B1-04@8750', 'B1-05@11250', 'VIP@13750']);
});

it('기둥 바로 앞의 구획을 지웠으면 크기를 바꿔 다시 놓아도 그 자리가 빈다', () => {
  const { q, st } = lot((d) => d.path([5000, 1000], [8400, 1000], [8400, 1600], [5000, 1600], [5000, 1000]));
  q.commit(q.along(pts([[0, 0], [16000, 0]]), 1).rows, [], ctx());
  const all = inserts(st);
  st.session.commit({ label: 'E', ops: [{ kind: 'remove', block: MODEL_SPACE, entity: all[1]!, index: st.doc.blocks.get(MODEL_SPACE)!.entities.indexOf(all[1]!) }] });
  q.load();
  q.relay((k) => ({ ...k, w: 2400 }), true, true, ctx());
  // 0 ~ 5,000에 둘, 8,400부터 셋이던 것에서 둘째가 없다
  expect(told(q).map((t) => t.split('@')[1])).toEqual(['1200', '9600', '12000', '14400']);
});

it('기둥 뒤에 홀로 선 줄의 마지막 구획을 지웠으면 크기를 바꿔 다시 놓아도 그 자리가 빈다(820차)', () => {
  const { q, st } = lot((d) => d.path([9500, 1000], [10100, 1000], [10100, 1600], [9500, 1600], [9500, 1000]));
  // 13,000에: 0 · 2,500 · 5,000, 기둥을 지나 10,100
  q.commit(q.along(pts([[0, 0], [13000, 0]]), 1).rows, [], ctx());
  expect(told(q).map((t) => t.split('@')[1])).toEqual(['1250', '3750', '6250', '11350']);
  const last = inserts(st)[3]!;
  st.session.commit({ label: 'E', ops: [{ kind: 'remove', block: MODEL_SPACE, entity: last, index: st.doc.blocks.get(MODEL_SPACE)!.entities.indexOf(last) }] });
  q.load();
  // 2,400으로 줄여도 기둥 뒤(10,100)는 빈다
  expect([q.relay((k) => ({ ...k, w: 2400 }), true, true, ctx()).after, told(q).map((t) => t.split('@')[1])]).toEqual([3, ['1200', '3600', '6000']]);
});

it('인치로 그린 도면에서도 크기는 mm이고, 번호는 바로 서고, 배치의 축척에서 읽히는 크기다', () => {
  const { q, st, d } = lot();
  d.doc.header.set('$INSUNITS', 1);
  const lay = d.doc.layouts.find((l) => l.blockName.toUpperCase() !== MODEL_SPACE)!;
  // 1인치가 종이의 1 mm: 1/25.4가 아니라 1/200이 되게
  d.doc.blocks.get(lay.blockName.toUpperCase())!.entities.push({ ...newViewport([0, 0, 420, 297], { handle: '', id: 1 } as never), status: 1, handle: 'FE01' } as never, { ...newViewport([10, 10, 400, 280], { handle: '', id: 2, scale: 25.4 / 200 } as never), handle: 'FE02' } as never);
  q.load();
  // 위에서 아래로, 차로가 왼쪽인 줄: 블록은 180도 돈다
  q.commit(q.along(pts([[0, 0], [-300, 0]]), 1).rows, [], ctx());
  const [e] = inserts(st);
  expect([q.scales(), q.tall(), q.stalls.length, Math.round(q.stalls[0]!.bay.w), +e!.attribs[0]!.height.toFixed(3), Math.round((e!.rotation * 180) / Math.PI), Math.round((e!.attribs[0]!.rotation * 180) / Math.PI) + 0]).toEqual([[200], 400, 3, 2500, 15.748, 180, 0]);
});

it('그려진 구획을 선에서 찾는다: 이웃과 나눠 쓴 선, 네모, 두 줄 가름선, 벽이 겸한 선. 빗금 친 자리와 남은 자리는 따로다', () => {
  const s: { a: { x: number; y: number }; b: { x: number; y: number } }[] = [];
  const line = (...l: P[]): void => l.slice(1).forEach((q, i) => s.push({ a: { x: l[i]![0], y: l[i]![1] }, b: { x: q[0], y: q[1] } }));
  const ribs = (x: number, y: number, n: number, w = 2500, l = 5000): void => Array.from({ length: n + 1 }).forEach((_, i) => line([x + i * w, y], [x + i * w, y + l]));
  // 뒤의 선과 가름선, 셋째는 X, 끝에 남은 1.9 m
  ribs(0, 0, 5);
  line([0, 0], [14400, 0], [14400, 9000]);
  line([5000, 0], [7500, 5000]);
  line([7500, 0], [5000, 5000]);
  // 등을 맞댄 두 줄을 한 선으로 가름
  ribs(0, 20000, 3, 2300, 10000);
  line([0, 25000], [6900, 25000]);
  // 따로 그린 네모 둘과 겹쳐 그린 하나, 안에 그린 차
  for (const x of [20000, 22600, 22600]) line([x, 0], [x + 2600, 0], [x + 2600, 5200], [x, 5200], [x, 0]);
  line([20400, 300], [22200, 300], [22200, 4800], [20400, 4800], [20400, 300]);
  // 벽이 마지막 선을 겸함
  ribs(20000, 20000, 2);
  line([20000, 20000], [27500, 20000]);
  line([27500, 19000], [27500, 30000]);
  // 나란히 세우는 줄
  line([0, 40000], [18000, 40000]);
  line([0, 42000], [18000, 42000]);
  for (const x of [0, 6000, 12000, 18000]) line([x, 40000], [x, 42000]);
  // 구획이 아닌 나란한 보
  for (const x of [0, 2700, 5400]) line([40000 + x, 0], [40000 + x, 6000]);
  const got = findStalls(s);
  const by = new Map<string, number>();
  for (const d of got.stalls) ((k) => by.set(k, (by.get(k) ?? 0) + 1))(`${sizeName(d.w, d.l)}${d.wall ? ' 벽' : ''}${d.flat ? ' 나란히' : ''}`);
  expect([...by].sort()).toEqual([['2000 × 6000 나란히', 3], ['2300 × 5000', 6], ['2500 × 5000 벽', 1], ['2500 × 5000', 6], ['2600 × 5200', 2]]);
  expect([got.hatched, got.rest].map((l) => l.map((d) => Math.round(d.w)))).toEqual([[2500], [1900]]);
});

it('차로는 튀어나온 기둥까지, 비스듬한 줄에서도 줄에 직각으로 잰다. 기둥과의 사이와 도는 길을 넣은 값과 견준다', () => {
  const bay = (q: P[], out: { x: number; y: number } | null = { x: 0, y: 1 }): Bay => ({ q: pts(q), w: 2500, l: 5000, e: { x: 1, y: 0 }, out });
  const upright = bay([[0, 0], [2500, 0], [2500, 5000], [0, 5000]]);
  // 45도로 누운 구획: 앞머리의 가장 먼 귀에서부터
  const k = Math.SQRT1_2;
  const slant = bay([[0, 2500 * k], [2500 * k, 0], [7500 * k, 5000 * k], [5000 * k, 7500 * k]]);
  const wall = { a: { x: -9000, y: 12000 }, b: { x: 30000, y: 12000 } };
  const post = edgesOf(box(2000, 11000, 600, 600));
  const of = (b: Bay, walls: { a: { x: number; y: number }; b: { x: number; y: number } }[]): number => Math.round(new Lot([b], walls).aisle(0).d);
  expect([of(upright, [wall]), of(upright, [wall, ...post]), of(slant, [wall]), of({ ...upright, out: null }, [{ a: { x: -100, y: 0 }, b: { x: 9000, y: 0 } }, wall]), of(upright, [])]).toEqual([7000, 6000, Math.round(12000 - 7500 * k), 7000, OPEN]);
  const beside = (x: number, clear: number): number | undefined => ((r) => r && Math.round(r.d))(new Lot([upright], edgesOf(box(x, 1000, 600, 600))).beside(0, clear) ?? undefined);
  expect([beside(2700, 300), beside(2900, 300), beside(2300, 0), beside(2500, 0)]).toEqual([200, undefined, -200, undefined]);
  // 직각으로 꺾는 길: 안쪽 귀의 기둥이 반지름 6 m의 호에 걸린다. 안쪽 귀까지 6,000·√2 − 6,000 − 1,000
  const path = pts([[0, 0], [10000, 0], [10000, 10000]]);
  const corner = edgesOf(box(3000, 2000, 4600, 4000));
  const [free, hit, short] = [driveAlong(path, 6000, 2000, []), driveAlong(path, 6000, 2000, corner), driveAlong(path, 12000, 2000, [])];
  // 기둥의 귀(7,600, 2,000)는 호의 가운데(4,000, 6,000)에서 5,381: 폭의 반에 381이 모자란다
  expect([free.notes, hit.notes.map((n) => [n.no, n.why, Math.round(n.by / 5) * 5]), short.notes.map((n) => [n.why, Math.round(n.by)])]).toEqual([[], [[1, 'hit', 380]], [['short', 10000]]]);
});

it('선이나 글로 그려진 도면을 센다: 되풀이해 적은 말은 종류이고, 구역마다 나누고, 겹친 번호와 범례를 가린다', () => {
  const { q } = lot((d) => {
    for (let i = 0; i <= 4; i++) d.line(i * 3300, 0, i * 3300, 5000);
    d.line(0, 0, 13200, 0);
    for (const [i, t] of ['장애인', '장애인', '1', '1'].entries()) d.text(t, i * 3300 + 1650, 2500, { h: 300, align: 1 });
  });
  expect([q.stalls.map((s) => [s.kind, s.no]), q.twins().map((t) => t.no)]).toEqual([[['장애인', ''], ['장애인', ''], ['3300 × 5000', '1'], ['3300 × 5000', '1']], ['1']]);
  q.set({ zones: [{ name: '가', rect: [0, 0, 6600, 5000] }], names: { '3300 × 5000': '넓은' } });
  expect(q.sheet((w) => w)).toEqual([['구역', '넓은', '장애인', '합계'], ['그 밖', '2', '0', '2'], ['가', '0', '2', '2'], ['합계', '2', '2', '4']]);
  expect(q.list((w) => w)[1]!.slice(3)).toEqual(['넓은', '3300', '5000', '그려진 것']);
});
