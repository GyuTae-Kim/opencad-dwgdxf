/** 825차: 카메라에 보이는 데(COVERAGE) — 부채꼴 · 가장 먼 거리 · 바로 밑의 못 보는 데, 높이에서 셈한 사다리꼴, 겹쳐 보는 데, 문과 고른 선, 블록의 보는 쪽(돌림 · 거울 · 배율 · 속의 블록 · 동적 블록 · 대칭 기호). 답은 손셈이다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { type Covers, coversOf } from '../src/app/cover';
import { aimNew, planAims } from '../src/app/coveraim';
import { coverCells, coverCsv } from '../src/app/coverfile';
import { type Adding, putAdd } from '../src/app/covermore';
import { aim, lookOf } from '../src/app/coversee';
import { symbolsOf } from '../src/app/symbolcount';
import type { InsertEntity } from '../src/core/model';
import { type See, cfgOf } from '../src/edit/cover/mark';
import { type Eye, alongLine, gaze, pixelsAt, sightOf, spanOf } from '../src/edit/cover/sight';
import { spaceOf } from '../src/edit/cover/space';
import { dynSetOps } from '../src/edit/dynblock';
import { turnedInside } from '../src/edit/dynblock/turned';
import { applyOps } from '../src/edit/session';
import { TextEngine } from '../src/text/layout';
import { dynFixture, loadDyn } from './dynblock/fixture';
import { PlanDoc, ctx, planApp } from './plansheet';

const DEG = Math.PI / 180;
const box = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x: x!, y: y! }));
const eye = (x: number, y: number, dir: number, fov: number, r: number, near = 0): Eye => ({ p: { x, y }, dir: dir * DEG, fov: fov * DEG, r, near, tilt: null });
const sum = (l: readonly { area: number }[]): number => l.reduce((n, x) => n + x.area, 0);
/** 보이는 넓이, 둘이 보는 넓이, 빠진 데의 수(m²) */
const look = (s: ReturnType<typeof spaceOf>, ...eyes: Eye[]): [string, string, number] => ((v) => [(v.area - sum(v.gaps)).toFixed(4), sum(v.twice).toFixed(4), v.gaps.length] as [string, string, number])(sightOf(s, 0, eyes.map((e) => gaze(s, e))));

describe('보이는 데', () => {
  const room = spaceOf([{ ring: box(0, 0, 20000, 12000), inner: [] }], []);
  it('부채꼴에서 바로 밑을 뺀 것이다. 180°보다 넓거나 온 둘레를 보는 것과, 각이 ±180°를 넘나드는 것도 같다', () => {
    expect(look(room, eye(10000, 1000, 90, 90, 8000))).toEqual([(16 * Math.PI).toFixed(4), '0.0000', 1]);
    expect(look(room, eye(10000, 1000, 90, 90, 8000, 2000))[0]).toBe((15 * Math.PI).toFixed(4));
    expect(look(room, eye(10000, 6000, 180, 270, 5000, 1000))[0]).toBe((18 * Math.PI).toFixed(4));
    // 바로 밑의 동그라미는 따로 빠진 데다
    expect(look(room, eye(10000, 6000, 77, 360, 5000, 1000))).toEqual([(24 * Math.PI).toFixed(4), '0.0000', 2]);
  });
  it('기둥 뒤는 보이지 않고, 두 눈이 함께 보는 데는 겹친 만큼이다', () => {
    const col = spaceOf([{ ring: box(0, 0, 10000, 6000), inner: [box(4000, 2500, 5000, 3500)] }], []);
    // 그늘은 기울기 1/6인 두 선 사이에서 기둥을 뺀 11, 카메라의 뒤는 1 × 6
    expect(look(col, eye(1000, 3000, 0, 180, 30000))).toEqual(['42.0000', '0.0000', 2]);
    // 오른쪽 벽에서 기둥에 가린 데: 3,000 ± 9,000/6. 눈의 높이에서 10 mm 안쪽의 줄
    expect(alongLine([gaze(col, eye(1000, 3000, 0, 180, 30000))], { x: 10000, y: 0 }, { x: 10000, y: 6000 }).map((x) => `${Math.round(x.s0)}-${Math.round(x.s1)} ${x.by.length}`)).toEqual(['0-1500 1', '1500-4500 0', '4500-6000 1']);
    // 왼쪽 반과 아래 반을 저마다 보는 둘: 겹친 데는 왼쪽 아래의 넷에 하나
    const [l, d] = [eye(10000, 6000, 180, 180, 40000), eye(10000, 6000, -90, 180, 40000)];
    expect(look(room, l, d)).toEqual(['180.0000', '60.0000', 1]);
  });
  it('높이와 각에서 셈하면 화면의 네 변이 닿는 사다리꼴이다. 먼 쪽이 그 높이에 닿지 않으면 가장 먼 거리까지이고, 그 거리는 카메라에서 곧게 잰다', () => {
    const tilt = { h: 2500, down: 30 * DEG, tall: 50 * DEG };
    const e: Eye = { p: { x: 20, y: 0 }, dir: 0, fov: 80 * DEG, r: 60000, near: null, tilt };
    const { from, to } = spanOf(e);
    expect([from.toFixed(3), to.toFixed(3)]).toEqual([(2500 / Math.tan(55 * DEG)).toFixed(3), (2500 / Math.tan(5 * DEG)).toFixed(3)]);
    const big = spaceOf([{ ring: box(0, -60000, 100000, 60000), inner: [] }], []);
    const half = (s: number): number => Math.tan(40 * DEG) * (s * Math.cos(30 * DEG) + 2500 * Math.sin(30 * DEG));
    expect(look(big, e)[0]).toBe((((half(from) + half(to)) * (to - from)) / 1e6).toFixed(4));
    // 곧장 아래를 보면 둘레의 네모
    expect(look(room, { ...e, p: { x: 10000, y: 6000 }, tilt: { ...tilt, down: Math.PI / 2 } })[0]).toBe((25 * Math.tan(40 * DEG) * Math.tan(25 * DEG)).toFixed(4));
    // 수평으로 보면 위의 끝은 닿지 않는다: √(10² − 2.5²)
    expect(spanOf({ ...e, r: 10000, tilt: { ...tilt, down: 0 } }).to.toFixed(3)).toBe(Math.sqrt(1e8 - 2500 ** 2).toFixed(3));
    expect(gaze(room, { ...e, p: { x: 10000, y: 6000 }, r: 2400 })).toBeNull();
  });
  it('1 m에 드는 화소는 정면의 거리에서 낸다. 180°부터는 셈하지 않는다', () => {
    expect([pixelsAt(1920, 90 * DEG, 10)!.toFixed(1), pixelsAt(1920, 60 * DEG, 5)!.toFixed(1), pixelsAt(1920, Math.PI, 5)]).toEqual(['96.0', (192 / Math.tan(30 * DEG)).toFixed(1), null]);
  });
});

/** 안이 10 × 6 m인 로비. 왼쪽 벽에 문(y 4,000 ~ 4,900). CCTV는 그림의 오른쪽을 보고, 그림의 가운데가 삽입점이다 */
class Lobby extends PlanDoc {
  readonly cam: (x: number, y: number, deg: number, more?: object) => string;
  constructor(unit = 4, s = 1, turn = 0) {
    super();
    this.doc.header.set('$INSUNITS', unit);
    this.at = { x: 0, y: 0, s, turn };
    const b = this.block('CCTV', () => (this.rect([-100, -60, 60, 60]), this.path([60, 0], [100, 40], [100, -40], [60, 0])));
    this.cam = (x, y, deg, more = {}) => (this.layer('보안'), b({ insert: { x: (x * Math.cos(turn) - y * Math.sin(turn)) * s, y: (x * Math.sin(turn) + y * Math.cos(turn)) * s, z: 0 }, rotation: deg * DEG + turn, ...more }));
    this.layer('벽체').path([-200, 4000], [-200, -200], [10200, -200], [10200, 6200], [-200, 6200], [-200, 4900], [0, 4900], [0, 6000], [10000, 6000], [10000, 0], [0, 0], [0, 4000], [-200, 4000]);
    this.layer('문').line(0, 4000, 900, 4000);
    this.add({ type: 'ARC', center: { x: -4000 * Math.sin(turn) * s, y: 4000 * Math.cos(turn) * s, z: 0 }, radius: 900 * s, startAngle: turn, endAngle: Math.PI / 2 + turn });
    this.text('로비', 5000, 3000, { h: 250 });
  }
  async read(see: Partial<See> = {}, r: number | null = 15, kinds: Record<string, number | null> = { 'b:CCTV': null }, lines: string[] = []) {
    const { st, app } = planApp(this);
    Object.assign(app, { ensureScene: async () => {}, text: new TextEngine(null) });
    const set = await coversOf(app, st);
    set.put({ how: 'see', r, kinds, see: { ...set.job.see, face: 0, fov: 90, near: 0, ...see } });
    set.set({ lines });
    await set.load();
    return { set, st, app };
  }
}
/** 기호마다 보는 쪽(도면의 도)과 보는 넓이 */
const eyes = (set: Covers): string[] => set.run().signs.map((s) => (s.dir === null ? '?' : `${Math.round((((s.dir / DEG) % 360) + 360) % 360)}\u00b0 ${s.sees.toFixed(2)}`));

describe('도면에서', () => {
  beforeEach(() => void globalThis.localStorage?.clear?.());

  it('비운 값이 있으면 셈하지 않고 무엇이 비었는지 말한다. 다는 높이가 낮거나 각이 너무 넓은 것도', async () => {
    const d = new Lobby();
    d.cam(5000, 100, 90);
    const { set } = await d.read({ face: null, fov: null, near: null }, null);
    expect([set.run().lacks, set.run().rooms[0]!.lost]).toEqual([['far', 'face', 'fov', 'near'], null]);
    set.put({ r: 15, see: { ...set.job.see, face: 0, fov: 90, by: 'tilt' } });
    expect(set.run().lacks).toEqual(['up', 'low', 'down', 'tall']);
    set.put({ see: { ...set.job.see, fov: 200, up: 1, low: 1.5, down: 30, tall: 50 } });
    expect(set.run().lacks).toEqual(['high', 'flat']);
  });

  it('돌린 것 · 거울로 뒤집은 것 · 다른 블록 속의 것도 그림이 가리키는 쪽을 본다. mm와 돌린 m와 인치에서 같다', async () => {
    for (const [unit, s, turn] of [[4, 1, 0], [6, 0.001, 0.4], [1, 1 / 25.4, 0]] as const) {
      const d = new Lobby(unit, s, turn);
      const t = Math.round(turn / DEG);
      d.cam(5000, 100, 90);
      // x를 뒤집고 90° 돌리면 아래를 본다. y를 뒤집으면 그대로 오른쪽
      d.cam(5000, 5900, 90, { scale: { x: -s, y: s, z: s } });
      d.cam(100, 3000, 0, { scale: { x: s, y: -s, z: s } });
      const { set } = await d.read();
      // 벽에서 100 mm 떨어진 세 눈: 위와 아래를 보는 것은 5.9 m까지의 세모, 오른쪽은 벽에 잘린 부채꼴
      const up = ((5.9 * 5.9) - 0.9 * 0.9).toFixed(2);
      expect(eyes(set)).toEqual([`${90 + t}\u00b0 ${up}`, `${270 + t}\u00b0 ${up}`, `${t}\u00b0 ${(9.9 * 6 - 9).toFixed(2)}`]);
    }
    // 90° 돌린 폴대 속에 -30°로 든 카메라: 폴대를 30° 돌리면 도면에서 90°
    const d = new Lobby();
    const pole = d.block('폴대', () => (d.add({ type: 'CIRCLE', center: { x: 0, y: 0, z: 0 }, radius: 200 }), d.add({ type: 'INSERT', block: 'CCTV', insert: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 60 * DEG, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] })));
    d.layer('보안');
    pole({ insert: { x: 5000, y: 1000, z: 0 }, rotation: 30 * DEG });
    const { set } = await d.read({}, 4);
    expect([eyes(set), set.run().opened]).toEqual([[`90\u00b0 ${(4 * Math.PI).toFixed(2)}`], ['폴대']]);
  });

  it('그림에서 보는 쪽이 90°인 블록은 그만큼 더 돈다. 하나만 고치면 그것만 달라지고, 블록을 돌리면 함께 돈다', async () => {
    const d = new Lobby();
    d.cam(3000, 1000, 0);
    d.cam(7000, 1000, 0);
    const { set, st } = await d.read({ face: 90 }, 2);
    expect(eyes(set).map((x) => x.split(' ')[0])).toEqual(['90\u00b0', '90\u00b0']);
    const dev = set.run().signs[1]!.d;
    set.put({ see: { ...set.job.see, turned: aim(set.job.see, dev, 200) } });
    expect(eyes(set).map((x) => x.split(' ')[0])).toEqual(['90\u00b0', '200\u00b0']);
    const e = st.doc.entityIndex.get(dev.tops[0]!) as InsertEntity;
    st.session.commit({ label: 'R', ops: [{ kind: 'modify', block: '*MODEL_SPACE', before: e, after: { ...e, rotation: 30 * DEG } }] });
    await set.load();
    expect(eyes(set).map((x) => x.split(' ')[0])).toEqual(['90\u00b0', '230\u00b0']);
    set.put({ see: { ...set.job.see, turned: aim(set.job.see, dev, null) } });
    expect(eyes(set)[1]!.split(' ')[0]).toBe('120\u00b0');
  });

  it('종류마다 각과 거리를 따로 쓰고, 벽에 걸친 것은 방 안의 벽 앞에서 본다. 벽을 바로 보는 것은 아무 데도 보지 못한다고 말한다', async () => {
    const d = new Lobby();
    d.cam(5000, -30, 90);
    d.cam(5000, 30, 270);
    const dome = d.block('DOME', () => void d.rect([-50, -50, 50, 50]));
    d.layer('보안');
    dome({ insert: { x: 5000, y: 3000, z: 0 } });
    const { set } = await d.read({ kinds: { 'b:DOME': { fov: 360, near: 1 } } }, 3, { 'b:CCTV': null, 'b:DOME': 2 });
    const r = set.run();
    // 벽 앞 20 mm: 90° 부채꼴. 아래를 보는 것은 30 mm 앞이 벽이다
    expect([eyes(set), r.stuck.length, r.blind.length]).toEqual([[`90\u00b0 ${((9 * Math.PI) / 4).toFixed(2)}`, '270\u00b0 0.00', `0\u00b0 ${(3 * Math.PI).toFixed(2)}`], 1, 0]);
  });

  it('문과 고른 선이 얼마나 보이는지와, 표와 엑셀의 칸', async () => {
    const d = new Lobby();
    // 문의 줄(x = 0, y 4,000 ~ 4,900)을 오른쪽에서 본다: 반 각의 탄젠트가 0.1이면 5 m 앞에서 위아래로 0.5
    d.cam(5000, 4000, 180);
    const [a, out] = [d.layer('0').line(1000, 1000, 1000, 5000), d.line(20000, 0, 21000, 0)];
    const fov = (2 * Math.atan(0.1)) / DEG;
    const { set } = await d.read({ fov }, 15, { 'b:CCTV': null }, [a, out, 'DEAD']);
    const r = set.run();
    const w = r.rooms[0]!.doors[0]!;
    expect([w.long, Math.round(w.seen), w.twice, set.remarks(r.rooms[0]!, (x) => x)]).toEqual([900, 499, 0, ['일부만 보이는 문 \u00b7 트인 데 1']]);
    expect([r.lines.map((l) => [Math.round(l.seen), l.out]), r.gone]).toEqual([[[800, false], [0, true]], 1]);
    // 하나를 더 놓아 문을 다 본다
    set.put({ see: { ...set.job.see, fov: 90 } });
    const rows = set.sheet(set.run(), (x) => x);
    expect([rows[0]!.slice(-2), rows[1]!.slice(-2)]).toEqual([['둘 넘게 보는 데(m\u00b2)', '다 보이는 문 \u00b7 트인 데'], ['0.00', '1 / 1']]);
    const cells = coverCells(set, set.run(), (x) => x);
    expect([cells[0]!.length, cells[1]!.length, cells[2]![7]]).toEqual([10, 10, { v: '0.0000', places: 4, f: 'SUM(H2:H2)' }]);
    expect(coverCsv(set, set.run(), (x) => x).rows.at(-1)![0]).toBe('덮는 범위: 볼 것 1 \u00b7 카메라에 보이는 데 90\u00b0 15 m');
  });

  it('돌려 세운 기둥 곁에 문짝이 열려 있어도 기둥과 벽 사이를 문으로 보아 방에서 떼어 내지 않는다', async () => {
    const d = new Lobby();
    d.cam(5000, 3000, 180);
    d.layer('기둥').path([758, 3118], [978, 3522], [1382, 3302], [1162, 2898], [758, 3118]);
    const { set } = await d.read();
    const r = set.run().rooms[0]!;
    // 60에서 460 × 460인 기둥을 뺀 것
    expect([r.room.area.toFixed(3), r.doors.map((w) => w.long)]).toEqual([(60 - (220 ** 2 + 404 ** 2) / 1e6).toFixed(3), [900]]);
  });

  it('돌려도 같은 모양의 기호는 보는 쪽을 모른다고 말하고 셈에 넣지 않는다. 사람이 정하면 본다', async () => {
    const d = new Lobby();
    const own = [d.layer('보안').add({ type: 'CIRCLE', center: { x: 3000, y: 3000, z: 0 }, radius: 100 }), d.line(2900, 3000, 3100, 3000), d.line(3000, 2900, 3000, 3100)];
    const { st, set } = await d.read({}, 2);
    const app = set.app;
    const sym = symbolsOf(app, st);
    const { kept } = (await sym.add(own, '돔'))!;
    set.put({ kinds: { [`s:${kept.id}`]: null } });
    await set.load();
    expect([set.run().lacks, eyes(set), set.run().blind.length]).toEqual([[], ['?'], 1]);
    set.put({ see: { ...set.job.see, turned: aim(set.job.see, set.run().signs[0]!.d, 45) } });
    expect(eyes(set)).toEqual([`45\u00b0 ${Math.PI.toFixed(2)}`]);
  });

  it('동적 블록 안에서 돌리거나 뒤집은 그림은 삽입한 각이 쪽을 말하지 않는다. 늘인 것은 말한다', () => {
    const f = dynFixture();
    let n = 0x9000;
    const turned = (key: string, value: string | number | boolean): boolean => {
      const doc = loadDyn(f.text);
      const ins = (): InsertEntity => doc.entityIndex.get(f.h.insA!) as InsertEntity;
      expect(turnedInside(doc, ins())).toBe(false);
      applyOps(doc, dynSetOps(doc, ins(), { key, value } as never, () => (n++).toString(16).toUpperCase()).ops);
      return turnedInside(doc, ins());
    };
    expect([turned('각도', Math.PI / 2), turned('반전', true), turned('폭', 15)]).toEqual([true, true, false]);
    const d = { key: 'A', kind: 'b:C', at: { x: 0, y: 0 }, hull: [{ x: 0, y: 0 }, { x: 100, y: 0 }], tops: ['A'], layer: '0', axes: [{ x: 1, y: 0 }, { x: 0, y: 1 }] as [{ x: number; y: number }, { x: number; y: number }], turned: true as const };
    const see = { ...cfgOf(null).jobs[0]!.see, face: 0 };
    const set = { ...see, turned: aim(see, d, 30) };
    // 사람이 정한 뒤 그림이 또 돌면 다시 모른다
    expect([lookOf(see, d), (lookOf(set, d)! / DEG).toFixed(1), lookOf(set, { ...d, hull: [{ x: 0, y: 0 }, { x: 0, y: 100 }] })]).toEqual([null, '30.0', null]);
  });

  it('간직한 값에서 바른 것만 읽는다. 앞 차수의 값에는 카메라의 값이 없다', () => {
    const { jobs: [j], lines } = cfgOf({ jobs: [{ id: 'j1', how: 'see', see: { fov: 400, near: 2, by: 'tilt', kinds: { a: { fov: 90, down: 120 } }, turned: [{ k: 'X', a: 30 }, { a: 1 }] } }], lines: ['1F', 3] });
    expect([j!.how, j!.see.fov, j!.see.near, j!.see.by, j!.see.from, j!.see.kinds, j!.see.turned, lines]).toEqual(['see', null, 2, 'tilt', 'middle', { a: { fov: 90 } }, [{ k: 'X', a: 30, sig: '' }], ['1F']]);
    expect(cfgOf({ jobs: [{ id: 'j1', how: 'walk' }] }).jobs[0]!.see).toMatchObject({ face: null, fov: null, near: null, by: 'near', turned: [] });
  });
});

/** 더할 카메라를 찾아 넣고 다시 읽는다. 찾은 것과, 다시 잰 것 */
async function more({ set, app }: Awaited<ReturnType<Lobby['read']>>, edit: (p: Adding) => void = () => {}) {
  const run = planAims(set, set.run());
  let x = run.next();
  while (!x.done) x = run.next();
  const plan = x.value!;
  edit(plan);
  const made = putAdd(app, ctx(), set, set.run(), plan);
  await set.load();
  aimNew(set, made);
  return { plan, now: set.run(), made };
}
const turnOf = (a: number): number => Math.round((((a / DEG) % 360) + 360) % 360) % 360;

describe('더할 카메라(827차)', () => {
  beforeEach(() => void globalThis.localStorage?.clear?.());

  it('구석의 하나는 제 등 뒤의 띠를 보지 못해 둘이 든다. 넣은 뒤 다시 재어도 찾은 자리와 쪽과 남은 데가 같다: 돌린 m · 거울 · 다른 블록 속의 것 · 삽입점이 벽에 놓인 블록', async () => {
    for (const [unit, s, turn, own] of [[4, 1, 0, {}], [6, 0.001, 0.4, {}], [1, 1 / 25.4, 0, { scale: { x: -1 / 25.4, y: 1 / 25.4, z: 1 / 25.4 } }]] as const) {
      const d = new Lobby(unit, s, turn);
      d.cam(5000, 100, 90, own);
      const at = await d.read({}, 20);
      const before = at.set.run().lost;
      const { plan, now } = await more(at);
      expect([before > 10, plan.put.length, plan.left, plan.stuck, now.lost]).toEqual([true, 2, 0, [], 0]);
      expect(now.signs.slice(1).map((x, i) => [turnOf(x.dir!), Math.hypot(x.at.x - plan.put[i]!.p.x, x.at.y - plan.put[i]!.p.y) < 1])).toEqual(plan.put.map((x) => [turnOf(x.dir!), true]));
      // 명령 취소 한 번
      at.st.session.undo();
      await at.set.load();
      expect(at.set.run().signs.length).toBe(1);
    }
    // 폴대 속에만 든 카메라: 같은 배율의 것을 새로 넣는다
    const d = new Lobby();
    const pole = d.block('폴대', () => (d.add({ type: 'CIRCLE', center: { x: 0, y: 0, z: 0 }, radius: 200 }), d.add({ type: 'INSERT', block: 'CCTV', insert: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 60 * DEG, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] })));
    d.layer('보안');
    pole({ insert: { x: 5000, y: 3000, z: 0 }, rotation: 30 * DEG });
    const { plan, now } = await more(await d.read({}, 20));
    // 0.01 m²보다 적게 남는 것에는 카메라를 더하지 않고 남았다고 말한다
    expect([plan.left > 0 && plan.left < 0.01, plan.stuck.every((x) => x.why === 'tiny'), now.lost.toFixed(6), now.signs.slice(1).map((x) => turnOf(x.dir!))]).toEqual([true, true, plan.left.toFixed(6), plan.put.map((x) => turnOf(x.dir!))]);
  });

  it('돌려도 같은 모양의 기호를 본뜨면 넣은 것마다 보는 쪽을 정해 둔다. 보는 쪽을 아는 것이 없으면 찾지 않는다', async () => {
    const d = new Lobby();
    const dome = d.block('DOME', () => void d.add({ type: 'CIRCLE', center: { x: 0, y: 0, z: 0 }, radius: 60 }));
    d.layer('보안');
    dome({ insert: { x: 100, y: 100, z: 0 } });
    const at = await d.read({}, 4, { 'b:DOME': null });
    const { set } = at;
    const own = set.run().signs[0]!.d;
    set.put({ see: { ...set.job.see, turned: [{ ...aim(set.job.see, own, 45)[0]!, sig: '' }] }, add: { ...set.job.add, most: 2 } });
    const { plan, now } = await more(at);
    expect(plan.put.length).toBe(2);
    expect([now.signs.slice(1).map((x) => turnOf(x.dir!)), now.lost.toFixed(3), plan.stuck.some((x) => x.why === 'most')]).toEqual([plan.put.map((x) => turnOf(x.dir!)), plan.left.toFixed(3), true]);
    set.put({ see: { ...set.job.see, face: null, turned: [] } });
    expect(planAims(set, set.run()).next()).toEqual({ done: true, value: null });
  });

  it('하나만 더할 수 있으면 넓은 데보다 문과 고른 선을 먼저 본다. 문의 앞에는 놓지 않는다', async () => {
    const d = new Lobby();
    d.cam(100, 5900, 45);
    const line = d.layer('0').line(200, 200, 1200, 200);
    const at = await d.read({}, 3);
    const { set } = at;
    const one = { ...set.job.add, most: 1 };
    const plan = (): Adding => ((run) => { let x = run.next(); while (!x.done) x = run.next(); return x.value!; })(planAims(set, set.run()));
    set.put({ add: one });
    const wide = plan();
    set.put({ add: { ...one, doors: true } });
    const door = plan();
    set.put({ add: one });
    set.set({ lines: [line] });
    const row = plan();
    // 문을 먼저 보면 남는 데가 더 넓다
    expect([wide.first, door.first, row.first, door.left > wide.left, [wide, door, row].map((x) => x.put.length)]).toEqual([null, { n: 1, all: 1 }, { n: 1, all: 1 }, true, [1, 1, 1]]);
    for (const x of [wide, door, row]) expect(x.put[0]!.hull.every((p) => p.x > 60 || p.y < 4000 || p.y > 4900)).toBe(true);
  });
});
