/** 811차: 굽은 선을 따라 놓는 주차 구획과, 여러 도면의 주차 대수. 답은 손셈이다 */
import { beforeEach, expect, it } from 'vitest';
import { DocState } from '../src/app/docstate';
import { ParkSet } from '../src/app/parkset';
import { Parking, cornersOf } from '../src/app/parking';
import { MODEL_SPACE } from '../src/core/model';
import { apartBy } from '../src/edit/parking/bend';
import { fillArea } from '../src/edit/parking/fill';
import { findStalls } from '../src/edit/parking/find';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => globalThis.localStorage?.clear());

/** 가운데가 0점인 반지름 R의 호를 t0에서 sw만큼 */
const arc = (R: number, sw: number): { x: number; y: number; arc?: { c: { x: number; y: number }; sw: number } }[] => [{ x: R, y: 0 }, { x: R * Math.cos(sw), y: R * Math.sin(sw), arc: { c: { x: 0, y: 0 }, sw } }];
const lot = (plan?: (d: PlanDoc) => void) => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  d.layer('벽체');
  plan?.(d);
  d.layer('바닥');
  const { st, app } = planApp(d);
  const q = new Parking(app, st);
  Object.assign(q.cfg, { aisle: 0, floor: 'B1' });
  q.load();
  return { q, st, app };
};
const far = (q: Parking): number[] => q.stalls.map((s) => Math.round(Math.min(...s.bay.q.map((p) => ((z) => Math.hypot(z.x, z.y))(q.away(p))))));

it('호의 바깥에서는 뒤의 귀끼리, 안에서는 앞의 귀끼리 맞닿고, 네모가 호를 넘지 않는다', () => {
  const R = 20000;
  const { q } = lot((d) => d.arc(0, 0, R, 0, 90));
  // 바깥: 구획 하나가 2·atan(1,250 / 20,000)씩 돈다. 90도에 12개(7.16도씩)
  const out = q.along(arc(R, Math.PI / 2), -1);
  expect([out.rows[0]!.list.length, Math.floor(Math.PI / 2 / (2 * Math.atan(1250 / R)))]).toEqual([12, 12]);
  // 안: 뒤의 두 귀가 호에 닿으면 앞의 변은 가운데에서 √(R² − 1,250²) − 5,000이다
  const inner = q.along(arc(R, Math.PI / 2), 1);
  expect([inner.rows[0]!.list.length, Math.floor(Math.PI / 2 / (2 * Math.atan(1250 / (Math.sqrt(R * R - 1250 ** 2) - 5000))))]).toEqual([9, 9]);
  q.commit(inner.rows, [], ctx());
  const rings = q.stalls.map((s) => s.bay.q);
  expect(rings.slice(1).map((r, i) => Math.round(apartBy(rings[i]!, r) * 100) / 100 + 0)).toEqual(Array.from({ length: 8 }, () => 0));
  expect(Math.max(...q.stalls.flatMap((s) => s.bay.q.map((p) => ((z) => Math.hypot(z.x, z.y))(q.away(p)))))).toBeCloseTo(R, 3);
});

it('굽은 줄에서도 기둥을 비키고, 폭을 바꾸면 줄 전체를 호를 따라 다시 놓고, 되돌아간다', () => {
  const R = 30000;
  // 호에서 1 ~ 1.6 m 바깥, 0도 근처의 기둥
  const { q, st } = lot((d) => d.path([R + 1000, 6000], [R + 1600, 6000], [R + 1600, 7200], [R + 1000, 7200], [R + 1000, 6000]));
  const { rows, missed } = q.along(arc(R, Math.PI / 3), -1);
  const free = Math.floor(Math.PI / 3 / (2 * Math.atan(1250 / R)));
  expect([free, rows[0]!.list.length, missed.length]).toEqual([12, 11, 1]);
  q.commit(rows, missed, ctx());
  // 뒤의 변의 가운데가 호에 닿고 두 귀는 √(R² + 1,250²)에 있다
  expect(far(q)).toEqual(Array.from({ length: 11 }, () => 30026));
  expect(q.relay((k) => ({ ...k, w: 2300 }), true, true, ctx())).toEqual({ rows: 1, before: 11, after: 12 });
  expect([far(q), q.stalls.map((s) => s.no).join(' ')]).toEqual([Array.from({ length: 12 }, () => 30022), Array.from({ length: 12 }, (_, i) => `B1-${String(i + 1).padStart(2, '0')}`).join(' ')]);
  st.session.undo();
  q.load();
  expect([q.stalls.length, q.stalls[0]!.m!.bend]).toEqual([11, 30000]);
});

it('온 동그라미는 기둥 뒤에서 시작해 가장 많이 놓고, 기둥 사이에 꼭 드는 자리도 놓치지 않는다(812차)', () => {
  const R = 20000;
  /** 각 t(도)의 호 바로 밖에 선 기둥: 호를 따라 폭 w */
  const post = (d: PlanDoc, t: number, w: number): unknown => ((a) => d.path(...([[300, -w / 2], [900, -w / 2], [900, w / 2], [300, w / 2], [300, -w / 2]] as const).map(([x, y]): [number, number] => [(R + x) * Math.cos(a) - y * Math.sin(a), (R + x) * Math.sin(a) + y * Math.cos(a)])))((t * Math.PI) / 180);
  const ring = [{ x: R, y: 0 }, { x: R, y: 0, arc: { c: { x: 0, y: 0 }, sw: 2 * Math.PI } }];
  // 구획 하나가 2·atan(1,250 / 20,000) = 7.153도: 빈 동그라미에 50개이고 2.4도(832 mm)가 남는다. 거기에 폭 300의 기둥이 들므로, 기둥 바로 뒤에서 시작하면 기둥이 있어도 50개다. 0도에서 시작하면 49개다
  const one = (2 * Math.atan(1250 / R) * 180) / Math.PI;
  const { q } = lot((d) => void (d.add({ type: 'CIRCLE', center: { x: 0, y: 0, z: 0 }, radius: R }), post(d, 10, 300)));
  const got = q.along(ring, -1);
  expect([Math.floor(360 / one), got.rows[0]!.list.length]).toEqual([50, 50]);
  q.commit(got.rows, [], ctx());
  // 시작을 옮긴 줄도 폭을 바꾸면 다시 놓이고, 바꿀 것이 없으면 그대로다
  expect(q.relay((k) => k, true, true, ctx()).rows).toBe(0);
  expect(q.relay((k) => ({ ...k, w: 2300 }), true, true, ctx())).toEqual({ rows: 1, before: 50, after: Math.floor(360 / ((2 * Math.atan(1150 / R) * 180) / Math.PI)) });
  // 두 기둥 사이가 구획 둘보다 3 mm 넓은 열린 호: 10 mm씩 밀어 보면 지나친다
  const tight = lot((d) => {
    const half = (150 / (R + 300)) * (180 / Math.PI);
    post(d, 20, 300);
    post(d, 20 + 2 * half + 2 * one + (3 / R) * (180 / Math.PI), 300);
  });
  const arcs = tight.q.along(arc(R, 1.2), -1).rows[0]!.list.map((x) => ((x.x + 1250) / R) * (180 / Math.PI));
  expect(arcs.filter((t) => t > 20 && t < 37).length).toBe(2);
});

it('온 동그라미의 이음매에 걸친 기둥도 비킨다: 막힌 데의 가운데를 빈 자리로 보지 않는다(818차)', () => {
  const R = 22162;
  const a = 0.03048;
  const post = [[16869, -326.6], [17308, -326.6], [17308, 326.6], [16869, 326.6]].map(([x, y]) => ({ x: x! * Math.cos(a) - y! * Math.sin(a), y: x! * Math.sin(a) + y! * Math.cos(a) }));
  const { q } = lot((d) => void d.path(...[...post, post[0]!].map((p): [number, number] => [p.x, p.y])));
  Object.assign(q.cfg, { kinds: [{ name: '일반', w: 2300, l: 5000, n: 0 }] });
  const got = q.along([{ x: R, y: 0 }, { x: R, y: 0, arc: { c: { x: 0, y: 0 }, sw: 2 * Math.PI } }], 1);
  q.commit(got.rows, got.missed, ctx());
  expect([q.stalls.length, q.stalls.filter((s) => apartBy(s.bay.q.map((p) => q.away(p)), post) < -0.75).length]).toEqual([46, 0]);
});

it('여러 도면의 주차 대수를 층과 종류마다 모으고, 두 도면에 있는 층을 말한다', async () => {
  const { q, st, app } = lot();
  Object.assign(q.cfg, { kinds: [{ name: '일반', w: 2500, l: 5000, n: 0 }, { name: '장애인', w: 3300, l: 5000, n: 2 }] });
  q.commit(q.along([{ x: 0, y: 0 }, { x: 20000, y: 0 }], 1).rows, [], ctx());
  // 선으로 그려진 다른 층: 2,500 셋과 3,300 하나
  const other = (name: string, floor?: string): DocState => {
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    d.layer('주차');
    if (!floor) for (const x of [0, 2500, 5000, 7500, 10800]) d.line(x, 0, x, 5000);
    if (!floor) d.line(0, 0, 10800, 0);
    const made = planApp(d);
    made.st.saveName = name;
    if (floor) {
      const p = new Parking(made.app, made.st);
      Object.assign(p.cfg, { aisle: 0, floor });
      p.load();
      p.commit(p.along([{ x: 0, y: 0 }, { x: 5000, y: 0 }], 1).rows, [], ctx());
    }
    pickers.set(made.st, made.app.pickerFor(made.st, MODEL_SPACE));
    return made.st;
  };
  const pickers = new Map<DocState, unknown>([[st, app.pickerFor(st, MODEL_SPACE)]]);
  const docs = [st, other('지하2층.dwg'), other('지하1층 확대.dwg', 'B1')];
  Object.assign(app, { docs, pickerFor: (d: DocState) => pickers.get(d), ensureScene: async () => {} });
  const set = new ParkSet(q, () => ({}) as never);
  set.add([], docs);
  await set.run();
  expect(set.files.map((f) => f.state)).toEqual(['done', 'done']);
  expect(set.sheet((w) => w)).toEqual([
    ['도면', '층', '일반', '장애인', '합계'],
    ['평면', 'B1', '5', '2', '7'],
    ['지하2층', '', '3', '1', '4'],
    ['지하1층 확대', 'B1', '2', '0', '2'],
    ['합계', '', '10', '3', '13'],
  ]);
  expect(set.twice()).toEqual([{ at: 'B1', names: ['평면', '지하1층 확대'] }]);
  // 그 도면을 고치면 다시 센다
  docs[1]!.gen++;
  expect(set.undone().length).toBe(1);
});

it('빗금 친 칸들의 나란한 대각선을 비스듬한 줄의 가름선으로 보지 않는다', () => {
  const line = (x0: number, y0: number, x1: number, y1: number): { a: { x: number; y: number }; b: { x: number; y: number } } => ({ a: { x: x0, y: y0 }, b: { x: x1, y: y1 } });
  const cross = (x: number): ReturnType<typeof line>[] => [line(x, 0, x + 2500, 3600), line(x + 2500, 0, x, 3600)];
  const got = findStalls([...[0, 2500, 5000, 7500, 10000, 12500].map((x) => line(x, 0, x, 3600)), line(0, 0, 12500, 0), line(0, 3600, 12500, 3600), ...cross(0), ...cross(5000), ...cross(10000)]);
  expect([got.stalls, got.hatched].map((l) => l.map((d) => [Math.round((d.q[0].x + d.q[2].x) / 2), Math.round(d.w), Math.round(d.l)]).sort((a, b) => a[0]! - b[0]!))).toEqual([[[3750, 2500, 3600], [8750, 2500, 3600]], [[1250, 2500, 3600], [6250, 2500, 3600], [11250, 2500, 3600]]]);
});

it('맞은편 칸의 빗금과 가로줄, 기둥 자리까지 늘어난 구획을 세지 않는다(815차)', () => {
  type L = [number, number, number, number];
  // 3.6 m 칸을 맞댄 두 줄. 가름선은 두 줄을 한 번에 그었고, 셋째 칸과 넷째 칸 사이에 800 기둥 자리가 있다
  const at = [0, 2500, 5000, 8300, 10800];
  const base: L[] = [...at, ...at.map((x) => x + 2500)].map((x): L => [x, -3600, x, 3600]).concat([[0, 0, 13300, 0], [0, 3600, 13300, 3600], [0, -3600, 13300, -3600]]);
  const slant = (x: number): L[] => [1, 3, 5].map((k): L => [x, -360 * k, x + 2500, -Math.min(3600, 360 * k + 2000)]);
  const bars = (x: number): L[] => [1, 2, 3, 4, 5, 6, 7, 8].map((k): L => [x, -400 * k, x + 2500, -400 * k]);
  const cross = (x: number): L[] => [[x, 0, x + 2500, -3600], [x + 2500, 0, x, -3600]];
  const read = (mark: (x: number) => L[]): unknown[] => {
    const got = findStalls([...base, ...at.slice(1, 4).flatMap(mark)].map(([a, b, c, d]) => ({ a: { x: a, y: b }, b: { x: c, y: d } })));
    return [got.stalls.filter((d) => Math.round(d.w) === 2500 && Math.round(d.l) === 3600).length, got.stalls.length, got.hatched.length];
  };
  // 빗금 친 칸 셋을 뺀 일곱. 가로줄로 채운 칸은 잘게 나뉜 것이라 어느 쪽도 아니다
  expect([read(slant), read(bars), read(cross)]).toEqual([[7, 7, 3], [7, 7, 0], [7, 7, 3]]);
});

it('맞은편 줄이 통째로 가로줄이거나 칸마다 멈춤선을 그어도 제 줄의 길이로 센다(816차)', () => {
  type L = [number, number, number, number];
  const at = [0, 2500, 5000, 7500];
  // 가름선은 맞댄 두 줄을 한 번에 그었다
  const base: L[] = [...at, 10000].map((x): L => [x, -5000, x, 5000]).concat([[0, 0, 10000, 0]]);
  const read = (more: L[]): unknown[] => findStalls([...base, ...more].map(([a, b, c, d]) => ({ a: { x: a, y: b }, b: { x: c, y: d } }))).stalls.map((d) => `${Math.round(d.w)} ${Math.round(d.l)}`);
  const ladder = at.flatMap((x) => Array.from({ length: 12 }, (_, i): L => [x, -400 * (i + 1), x + 2500, -400 * (i + 1)]));
  const stops = at.flatMap((x): L[] => [[x, 600, x + 2500, 600], [x, -600, x + 2500, -600]]);
  expect([read(ladder), read(stops)]).toEqual([Array(4).fill('2500 5000'), Array(8).fill('2500 5000')]);
});

it('넓은 종류를 섞어 채워도 뒤가 빈 줄은 벽에 붙는다', async () => {
  const box = (x: number, y: number, w: number, h: number): { x: number; y: number }[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([p, q]) => ({ x: p!, y: q! }));
  const [usual, wide] = [{ name: '일반', w: 2500, l: 5000 }, { name: '넓은', w: 3300, l: 5000 }];
  const posts = [[4218, 4668], [4218, 12962], [12513, 4162], [12513, 12456], [20807, 5047], [20807, 13342], [29101, 4121], [29101, 12416]].map(([x, y]) => box(x!, y!, 600, 600));
  const { rows } = await fillArea({ rings: [box(0, 0, 29957, 18535)] }, usual, (i) => (i < 3 ? wide : usual), { angle: 90, lean: 1, aisle: 5000, clear: 0, back: false, double: false, cross: 3, turn: null, mixed: [wide] }, { segs: [], solids: posts });
  // 오른쪽 벽에 등을 댄 줄: 뒤가 5,000 비어 있지 않다
  expect(Math.max(...rows.flatMap((r) => r.list.flatMap((x) => cornersOf(r, x).map((p) => Math.round(p.x)))))).toBe(29957);
});
