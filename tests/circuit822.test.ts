/** 822차: 전등과 콘센트의 회로와 분전반 부하표(CIRCUITS) — 배선을 따라가 회로 가르기, 이어지지 않은 기구, 부하와 전류와 상과 전압 강하, 번호와 화살표와 표를 넣고 맞추기, 방마다 나누기, 엑셀의 식. 답은 손셈이다 */
import { describe, expect, it } from 'vitest';
import { type Circuits, circuitsOf, lateCircuits, va } from '../src/app/circuit';
import { circuitCells, circuitCsv } from '../src/app/circuitfile';
import { MODEL_SPACE, type TextEntity } from '../src/core/model';
import { type Kind, type Rule, ampsOf, dropOf, groupsOf, loadOf, numbersFor, phasesFor, phasesUp, phaseSums, splitRooms, tenthsOf, treeOf, unevenOf } from '../src/edit/circuit/calc';
import { cfgOf, readNote, readTableMark, tableMark } from '../src/edit/circuit/mark';
import { type Line, type Thing, hullOf, readNet } from '../src/edit/circuit/net';
import { countRows } from '../src/edit/count';
import { readTable } from '../src/edit/table/read';
import { symbolsOf } from '../src/app/symbolcount';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

type P = [number, number];
/** 전기 평면: 다운라이트 = 반지름 100의 동그라미, 콘센트 = 반지름 80, 스위치 = 100 × 100, 분전반 = 600 × 200. 자리는 모두 가운데 */
class Elec extends PlanDoc {
  private readonly made: Record<string, ReturnType<PlanDoc['block']>>;
  constructor(unit = 4, s = 1) {
    super();
    this.doc.header.set('$INSUNITS', unit);
    const ring = (r: number) => () => void super.add({ type: 'CIRCLE', center: { x: 0, y: 0, z: 0 }, radius: r * s });
    const box = (w: number, h: number) => () => void this.rect([(-w / 2) * s, (-h / 2) * s, (w / 2) * s, (h / 2) * s]);
    this.made = { 다운라이트: this.block('다운라이트', ring(100)), 콘센트: this.block('콘센트', ring(80)), 스위치: this.block('스위치', box(100, 100)), 분전반: this.block('분전반', box(600, 200)), 의자: this.block('의자', box(500, 500)) };
    this.at = { x: 0, y: 0, s, turn: 0 };
  }
  dev(name: string, x: number, y: number, layer = '전기기구'): string {
    const { s, turn, x: ox, y: oy } = this.at;
    this.layer(layer);
    return this.made[name]!({ insert: { x: ox + (x * Math.cos(turn) - y * Math.sin(turn)) * s, y: oy + (x * Math.sin(turn) + y * Math.cos(turn)) * s, z: 0 }, scale: { x: 1, y: 1, z: 1 } });
  }
  wire(...pts: P[]): string[] {
    this.layer('배선');
    return this.path(...pts);
  }
  /** 도면을 읽은 회로들 */
  async read(cfg: object = {}): Promise<{ set: Circuits; st: ReturnType<typeof planApp>['st']; app: ReturnType<typeof planApp>['app'] }> {
    const { st, app } = planApp(this);
    Object.assign(app, { ensureScene: async () => {}, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
    // 뒤에 그리는 것도 이 도면의 일이다
    Object.assign(this, { session: st.session });
    const set = await circuitsOf(app, st);
    set.set({ kinds: { 'b:다운라이트': { size: 20 }, 'b:콘센트': { size: 180 } }, ...cfg });
    return { set, st, app };
  }
}
/** 회로마다 「번호 종류 수… 먼 길이 m」 */
const told = (set: Circuits): string[] => set.circuits.map((c) => `${c.no} ${set.itemsText(c.load)}${c.far === null ? '' : ` ${Math.round(c.far * 100) / 100}m`}`);
const texts = (e: { doc: PlanDoc['doc'] }): string[] => e.doc.blocks.get(MODEL_SPACE)!.entities.flatMap((x) => (x.type === 'TEXT' && readNote(x)?.kind === 'no' ? [(x as TextEntity).text] : [])).sort();

/** 분전반(0, 0)에서 전등 둘(위)과 콘센트 셋(오른쪽)으로. 두 회로의 선이 (2,000, 1,000)에서 엇갈린다 */
function plan(d: Elec, more = (): void => {}): void {
  d.dev('분전반', 0, 0);
  d.dev('다운라이트', 1000, 1000);
  d.dev('다운라이트', 4000, 1000);
  d.wire([200, 100], [200, 1000], [900, 1000]);
  d.wire([1100, 1000], [3900, 1000]);
  d.dev('콘센트', 2000, 3000);
  d.dev('콘센트', 5000, 3000);
  d.wire([300, 0], [2000, 0], [2000, 2920]);
  d.wire([2080, 3000], [4920, 3000]);
  more();
}

describe('배선을 따라가 회로를 가르기', () => {
  it('분전반에서 나간 선마다 한 회로이고, 엇갈리기만 한 선은 이어지지 않는다. 길이는 선을 따라 잰다', async () => {
    const d = new Elec();
    plan(d);
    const { set } = await d.read();
    // 전등: 가운데까지 100 + 가로 200 → 224, 위로 900, 700, 기구의 가운데로 100 … = 1,924 + 3,000. 콘센트: 300 + 1,700 + 2,920 + 80 + 3,000
    expect(told(set)).toEqual([`L1 다운라이트 2 ${Math.round((Math.hypot(200, 100) + 900 + 700 + 100 + 3000) / 10) / 100}m`, 'R1 콘센트 2 8m']);
    expect([set.sums[0]!.n, set.sums[0]!.sum, set.sums[0]!.least, set.lone.length, set.loose.length]).toEqual([4, 4000, false, 0, 0]);
    expect(set.layers.filter((l) => l.on).map((l) => l.key)).toEqual(['배선']);
  });
  it('엇갈린 데에 칠한 점이 있으면 이어진 것이고, 분전반에 두 선으로 이어졌다고 말한다', async () => {
    const d = new Elec();
    plan(d, () => void d.layer('배선').add({ type: 'LWPOLYLINE', verts: Float64Array.of(1975, 1000, 1, 2025, 1000, 1), closed: true, plinegen: false, constantWidth: 50, elevation: 0 }));
    const { set } = await d.read();
    expect([set.circuits.length, set.circuits[0]!.load.n, set.circuits[0]!.feed.length, set.remarks(set.circuits[0]!, (w) => w)]).toEqual([1, 4, 2, ['분전반에 두 선으로 이어짐', '용도가 섞임']]);
  });
  it('이어지지 않은 기구와 분전반까지 닿지 않은 묶음을 늘어놓고 합 앞에 ≥를 단다. 기구 곁의 의자는 기구가 아니다', async () => {
    const d = new Elec();
    plan(d, () => {
      d.dev('다운라이트', 7000, 7000);
      // 60 떨어져 끝난 선: 닿은 것으로 보는 50보다 멀다
      d.dev('콘센트', 9000, 3000);
      d.wire([5080, 3000], [8860, 3000]);
      d.dev('콘센트', 9000, 6000);
      d.dev('콘센트', 9000, 8000);
      d.wire([9000, 6080], [9000, 7920]);
      d.dev('의자', 6000, 6000, '가구');
    });
    const { set } = await d.read();
    expect([set.lone.map((x) => x.d.at.y + set.lone[0]!.d.at.y * 0).length, set.loose.map((l) => [l.why, l.devices.length]), set.sums[0]!.least, set.kinds.map((k) => `${k.name} ${k.role}`)]).toEqual([2, [['none', 2]], true, ['다운라이트 load', '분전반 panel', '콘센트 load', '의자 off']]);
    expect(set.sheet(set.sums[0]!, (w) => w).find((r) => r[0] === '합계')!.slice(3, 5)).toEqual(['4', '≥ 400']);
    set.set({ reach: 70 });
    expect([told(set)[1], set.lone.length]).toEqual(['R1 콘센트 3 12m', 1]);
  });
  it('두 분전반에 이어진 묶음은 어느 쪽에도 더하지 않고, 분전반끼리 이은 간선은 회로가 아니다', async () => {
    const d = new Elec();
    d.dev('분전반', 0, 0);
    d.dev('분전반', 10000, 0);
    d.dev('콘센트', 5000, 0);
    d.wire([300, 0], [4920, 0]);
    d.wire([5080, 0], [9700, 0]);
    d.wire([0, 100], [0, 2000], [10000, 2000], [10000, 100]);
    const { set } = await d.read();
    expect([set.circuits.length, set.loose.map((l) => [l.why, l.panels.length]), set.sums.map((s) => s.least)]).toEqual([0, [['two', 2]], [true, true]]);
    // 사람이 한쪽으로 묶으면 그쪽의 회로가 되고 길도 안다
    set.group(set.loose[0]!.devices.flatMap((x) => x.tops), set.panels[0]!.key);
    // 두 분전반이 간선으로 이어졌으나 어느 쪽이 위인지 모른다(823차): 합이 이보다 클 수 있다
    expect([told(set), set.loose.length, set.sums.map((s) => s.least), set.stuck.map((x) => [x.why, x.of.length])]).toEqual([['R1 콘센트 1 5m'], 0, [true, true], [['top', 2]]]);
    set.top(set.fed[0]!, set.panels[0]!.key);
    expect(set.sums.map((s) => [s.sum, s.least, s.subs.length])).toEqual([[1800, false, 1], [0, false, 0]]);
    set.free(set.circuits[0]!);
    expect(set.circuits.length).toBe(0);
  });
  it('한 줄에 놓인 두 회로의 끝은 기구에서 끝난 것이라 잇지 않고, 다른 선을 건너뛴 틈은 잇는다', async () => {
    const d = new Elec();
    d.dev('분전반', 0, 0);
    // 두 콘센트의 사이가 400이고 그 사이로 벽이 지난다
    d.dev('콘센트', 3000, 0);
    d.dev('콘센트', 3400, 0);
    d.wire([300, 0], [2920, 0]);
    d.wire([100, 100], [100, 1000], [6000, 1000], [6000, 0], [3480, 0]);
    d.layer('벽').line(3200, -500, 3200, 500);
    // 전등으로 가는 선이 위의 선을 200 건너뛴다
    d.dev('다운라이트', -200, 3000);
    d.wire([-200, 100], [-200, 1000]);
    d.wire([-200, 1200], [-200, 2900]);
    d.wire([-1000, 1100], [0, 1100]);
    const { set } = await d.read();
    expect(told(set).map((t) => t.replace(/ [\d.]+m$/, ''))).toEqual(['L1 다운라이트 1', 'R1 콘센트 1', 'R2 콘센트 1']);
  });
  it('기구의 한가운데를 지나는 선은 닿은 것이고, 가장자리를 스치거나 이미 제 선이 있는 기구를 지나는 선은 아니다', async () => {
    const d = new Elec();
    d.dev('분전반', 0, 0);
    // 한 선이 전등 셋을 꿰고 지난다. 넷째는 가장자리만
    for (const x of [1000, 2000, 3000]) d.dev('다운라이트', x, 0);
    d.dev('다운라이트', 3500, 80);
    d.wire([300, 0], [4000, 0]);
    // 제 선이 있는 콘센트의 가운데를 첫 선이 지난다
    d.dev('콘센트', 3800, 0);
    d.wire([0, 100], [0, 2000], [3800, 2000], [3800, 80]);
    const { set } = await d.read();
    expect([told(set), set.lone.map((x) => x.near), set.crossed.length]).toEqual([['L1 다운라이트 3 3m', `R1 콘센트 1 ${Math.round((100 + 1900 + 3800 + 2000) / 10) / 100}m`], [true], 1]);
  });
  it('스위치를 지나 이어지고, 두 도면층에 나눠 그린 선과 굽은 선의 가운데에 닿은 끝도 이어진다', async () => {
    const d = new Elec();
    d.dev('분전반', 0, 0);
    d.dev('스위치', 1000, 0);
    d.dev('다운라이트', 2000, 0);
    d.wire([300, 0], [950, 0]);
    d.layer('조명배선').line(1050, 0, 1900, 0);
    // 반원(가운데 3,100, 반지름 1,000)의 꼭대기에서 위로
    d.dev('다운라이트', 4200, 0);
    d.layer('배선').arc(3100, 0, 1000, 0, 180);
    d.dev('다운라이트', 3100, 2000);
    d.wire([3100, 1000], [3100, 1900]);
    const { set } = await d.read();
    expect([told(set), set.lone.length]).toEqual([[`L1 다운라이트 3 ${Math.round((2000 + 100 + Math.PI * 1000 + 100) / 10) / 100}m`], 0]);
  });
  it('배선이 없는 평면은 방과 용도마다 한도를 넘지 않게 나누고, 선으로 그린 기호도 센다', async () => {
    const d = new Elec();
    // 방 둘: 안쪽이 4,000 × 3,000씩. 왼쪽에 등 셋과 선으로 그린 콘센트 둘, 오른쪽에 등 하나
    d.layer('벽체').rect([0, 0, 4000, 3000]);
    d.rect([4200, 0, 8200, 3000]);
    d.rect([-200, -200, 8400, 3200]);
    d.text('침실', 2000, 800, { h: 150 });
    d.text('서재', 6200, 800, { h: 150 });
    d.dev('분전반', 3500, 2800);
    for (const [x, y] of [[1000, 1500], [2000, 1500], [3000, 1500], [6200, 1500]]) d.dev('다운라이트', x!, y!);
    d.layer('기호');
    const mark = (x: number, y: number): string[] => [d.add({ type: 'CIRCLE', center: { x, y, z: 0 }, radius: 80 }), d.line(x - 80, y, x + 80, y), d.line(x, y, x, y + 80)];
    const first = mark(500, 2700);
    mark(500, 300);
    const { st, app } = planApp(d);
    Object.assign(app, { ensureScene: async () => {}, text: new TextEngine(null) });
    await symbolsOf(app, st).add(first, '콘센트');
    const set = await circuitsOf(app, st);
    const off = set.kinds.filter((k) => k.role === 'off').map((k) => k.name);
    // 배선이 없으면 어느 블록이 기구인지 이름으로만 안다: 사람이 정한다
    expect([off, set.kinds.filter((k) => k.role === 'load').map((k) => [k.name, k.cls, k.n])]).toEqual([['다운라이트'], [['콘센트', 'outlet', 2]]]);
    // 분전반에서 가까운 셋째와 둘째가 한 회로고 남은 첫째가 하나다. 번호는 왼쪽부터
    set.kind('b:다운라이트', { role: 'load', size: 20 });
    set.kind(set.kinds.find((k) => k.name === '콘센트')!.key, { size: 180 });
    set.set({ how: 'room', rules: { ...set.cfg.rules, light: { ...set.cfg.rules.light, n: 2 } } });
    await set.load();
    expect([told(set), set.roomless, set.sums[0]!.sum, set.sums[0]!.least]).toEqual([['L1 다운라이트 1', 'L2 다운라이트 2', 'L3 다운라이트 1', 'R1 콘센트 2'], false, 4400, false]);
  });
  it('같은 모양을 블록과 선으로 함께 그렸으면 블록은 블록으로만 세고, 여러 벌로 삽입한 등은 칸마다 센다', async () => {
    const d = new Elec();
    d.dev('분전반', 0, 0);
    d.wire([300, 0], [920, 0]);
    d.dev('콘센트', 1000, 0);
    d.wire([1080, 0], [1920, 0]);
    const ring = d.layer('기호').add({ type: 'CIRCLE', center: { x: 2000, y: 0, z: 0 }, radius: 80 });
    d.block('등틀', () => void d.dev('다운라이트', 0, 0))({ insert: { x: 0, y: 5000, z: 0 }, columnCount: 3, columnSpacing: 1500 });
    const { st, app } = planApp(d);
    Object.assign(app, { ensureScene: async () => {}, text: new TextEngine(null) });
    await symbolsOf(app, st).add([ring], '둥근 콘센트');
    const set = await circuitsOf(app, st);
    set.kind('b:등틀', { role: 'load' });
    expect([set.kinds.map((k) => [k.name, k.n]).sort(), set.circuits.map((c) => c.load.n), set.lone.length]).toEqual([[['둥근 콘센트', 1], ['등틀', 3], ['분전반', 1], ['콘센트', 1]], [2], 3]);
  });
  it('m로 그려 돌려 놓은 도면도 같다', async () => {
    const d = new Elec(6, 0.001);
    d.at = { x: 200, y: 500, s: 0.001, turn: Math.PI / 6 };
    plan(d);
    const { set } = await d.read();
    expect(told(set).map((t) => t.replace(/ [\d.]+m$/, ''))).toEqual(['L1 다운라이트 2', 'R1 콘센트 2']);
    expect(set.circuits[1]!.far!).toBeCloseTo(8, 1);
  });
});

describe('부하와 상과 전압 강하', () => {
  const kind = (more: Partial<Kind>): Kind => ({ role: 'load', cls: 'light', size: null, unit: 'VA', pf: null, every: false, rise: 0, ...more });
  it('W는 넣은 역률로 나누고, 모르는 용량은 더하지 않고 센다. 모든 상을 쓰는 기구는 상마다 나뉜다', () => {
    expect([tenthsOf(kind({ size: 36, unit: 'W', pf: 0.9 })), tenthsOf(kind({ size: 36, unit: 'W' })), tenthsOf(kind({}))]).toEqual([400, 360, null]);
    const kinds = { a: kind({ size: 100 }), b: kind({}), c: kind({ size: 3000, every: true, cls: 'other' }) };
    const l = loadOf(kinds, ['a', 'a', 'b', 'c']);
    expect([l.n, l.sum, l.every, l.dark]).toEqual([4, 32000, 30000, 1]);
    // 220 V 삼상 사선: 한 상에 200 + 1,000
    expect([ampsOf(l, 3, 220), ampsOf(l, 1, 220)].map((v) => Math.round(v * 1000) / 1000)).toEqual([5.455, 14.545]);
    const sums = phaseSums([{ load: l, ph: 1 }, { load: { sum: 5000, every: 0 }, ph: 0 }], 3);
    // 1,500 · 1,200 · 1,000: (1,500 − 1,000) ÷ 1,233.3
    expect([sums, Math.round(unevenOf(sums) * 10) / 10]).toEqual([[15000, 12000, 10000], 40.5]);
  });
  it('상은 번호의 차례로 돌아가거나 큰 것부터 덜 찬 상에 가고, 정한 상은 그대로다', () => {
    const list = [30, 10, 20, 25].map((v) => ({ load: { sum: v, every: 0 }, own: null as number | null }));
    expect([phasesFor(list, 3, 'turn'), phasesFor(list, 3, 'even'), phasesFor(list.map((x, i) => (i ? x : { ...x, own: 2 })), 3, 'even')]).toEqual([[0, 1, 2, 0], [0, 2, 2, 1], [2, 1, 1, 0]]);
  });
  it('전압 강하는 굵기마다의 길이에 저항을 곱해 오가는 두 선으로 셈하고, 저항을 모르는 굵기가 있으면 비운다', () => {
    const way = { len: 30000, legs: [{ size: '2.5SQ', len: 10000 }, { size: '4SQ', len: 20000 }] };
    // 2 × 10 A × (8 × (10 + 3) + 5 × 20) ÷ 1,000 = 4.08 V
    const d = dropOf(way, 3, 10, 220, false, { '2.5SQ': 8, '4SQ': 5 });
    expect([d.v!.toFixed(3), d.rate!.toFixed(3), d.k]).toEqual(['4.080', '1.855', 2]);
    expect([dropOf(way, 0, 10, 220, true, { '2.5SQ': 8, '4SQ': 5 }).v!.toFixed(2), dropOf(way, 0, 10, 220, false, { '2.5SQ': 8 }).lack, dropOf(way, 0, 10, 220, false, { '2.5SQ': 8 }).v]).toEqual(['1.80', ['4SQ'], null]);
  });
  it('번호는 받은 것을 그대로 두고 빈 번호를 채운다. 갈래마다 1부터이거나 이어서 매긴다', () => {
    const rules = { light: { pre: 'L' }, outlet: { pre: 'R' }, other: { pre: '전용 ' } } as unknown as Record<'light' | 'outlet' | 'other', Rule>;
    const list = [['light', ''], ['light', 'L1'], ['light', 'L1'], ['outlet', ''], ['other', '']].map(([cls, was]) => ({ cls: cls as 'light', was: was! }));
    expect([numbersFor(list, rules, true), numbersFor(list, rules, false)]).toEqual([['L2', 'L1', 'L3', 'R1', '전용 1'], ['L2', 'L1', 'L3', 'R4', '전용 5']]);
  });
  it('방과 갈래마다 가까운 것부터 이어 가다 한도를 넘기 전에 끊는다', () => {
    const rules = { light: { n: 2, va: null }, outlet: { n: null, va: 500 }, other: { n: null, va: null } } as unknown as Record<'light' | 'outlet' | 'other', Rule>;
    const at = (x: number, cls: 'light' | 'outlet', room: number, each: number | null = 2000) => ({ at: { x, y: 0 }, cls, room, each });
    expect(splitRooms([at(3000, 'light', 0), at(1000, 'light', 0), at(2000, 'light', 0), at(1000, 'outlet', 0), at(2000, 'outlet', 0), at(3000, 'outlet', 0), at(9000, 'light', 1), at(8000, 'light', -1)], { x: 0, y: 0 }, rules)).toEqual([[1, 2], [0], [3, 4], [5], [6], [7]]);
  });
  it('기구를 빼면 두 선이 갈라지는 기구를 찾고, 고리로 이은 기구는 아니라고 한다', () => {
    const box = (x: number, y: number, panel = false): Thing => ({ at: { x, y }, hull: hullOf([[-50, -50], [50, -50], [50, 50], [-50, 50]].map(([a, b]) => ({ x: x + a!, y: y + b! }))), panel });
    let n = 0;
    const line = (...p: P[]): Line => ({ ends: [n++, n++], pts: p.map(([x, y]) => ({ x, y })), len: p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i]![0], q[1] - p[i]![1]), 0), size: '', bridge: false });
    // 분전반 — 1 — 2 — 분전반의 다른 쪽: 둘 다 사이에 끼었다
    const r = readNet([box(0, 0, true), box(1000, 0), box(1000, 1000)], [line([50, 0], [950, 0]), line([1000, 50], [1000, 950]), line([950, 1000], [0, 1000], [0, 50])], { reach: 10 });
    expect([r.bunches[0]!.links, r.bunches[0]!.panels[0]!.at.length]).toEqual([[1, 2], 2]);
    // 1과 2가 두 길로 이어지면 어느 것도 하나만 빼서는 갈라지지 않는다
    n = 0;
    const ring = readNet([box(0, 0, true), box(1000, 0), box(1000, 1000), box(2000, 500)], [line([50, 0], [950, 0]), line([1000, 50], [1000, 950]), line([1050, 0], [2000, 450]), line([2000, 550], [1050, 1000]), line([950, 0], [950, -500], [0, -500], [0, -50])], { reach: 10 });
    expect(ring.bunches[0]!.links).toEqual([1]);
  });
});

describe('블록 속에 든 기구(823차)', () => {
  /** 책상(1,600 × 700) 속에 콘센트 둘. 하나는 왼쪽 위 귀 가까이, 하나는 오른쪽 아래 */
  const desks = (d: Elec, name = '책상', inside = '콘센트', at: readonly P[] = [[3000, 0], [6000, 0]]): void => {
    const desk = d.block(name, () => {
      d.rect([-800, -350, 800, 350]);
      for (const [x, y] of [[-600, 200], [600, -200]] as P[]) d.dev(inside, x, y);
    });
    d.dev('분전반', 0, 0);
    d.layer('가구');
    for (const [x, y] of at) desk({ insert: { x, y, z: 0 } });
    d.layer('배선');
  };
  it('콘센트 둘을 넣은 책상 블록은 콘센트 둘이고, 겉에 닿은 배선은 속의 것에 닿은 것이다. 수는 기호 수량과 같다', async () => {
    const d = new Elec();
    desks(d);
    d.wire([300, 0], [2200, 0]);
    d.wire([3800, 0], [5200, 0]);
    const { set } = await d.read();
    // 겉에서 콘센트까지는 곧게: 1,900 + 300 → (2,200, 0)에서 (3,600, −200)까지 …, 둘째 책상은 첫째의 콘센트를 지나간다
    expect([told(set).map((t) => t.replace(/ [\d.]+m$/, '')), set.lone.length, set.kinds.map((k) => `${k.name} ${k.role} ${k.n}`)]).toEqual([['R1 콘센트 4'], 0, ['분전반 panel 1', '콘센트 load 4', '책상 open 2']]);
    const far = 300 + 1900 + Math.hypot(1400, 200) + Math.hypot(200, 200) + 1400 + Math.hypot(1400, 200);
    expect(set.circuits[0]!.far!).toBeCloseTo(far / 1000, 6);
    expect(countRows(d.doc, d.doc.blocks.get(MODEL_SPACE)!.entities).find((r) => r.name === '콘센트')!.count).toBe(4);
    // 하나로 세겠다고 하면 하나다
    set.kind('b:책상', { role: 'load', size: 500 });
    expect(told(set).map((t) => t.replace(/ [\d.]+m$/, ''))).toEqual(['P1 책상 2']);
  });
  it('속의 콘센트 하나에만 닿은 배선은 그것만의 것이고, 겉을 스치는 남의 선은 잇지 않는다', async () => {
    const d = new Elec();
    desks(d, '책상', '콘센트', [[3000, 0]]);
    // 왼쪽 위 콘센트의 왼쪽 겉까지, 오른쪽 아래 콘센트의 오른쪽 겉까지: 두 회로다
    d.wire([300, 0], [1500, 0], [1500, 200], [2320, 200]);
    d.wire([0, -100], [0, -2000], [5000, -2000], [5000, -200], [3680, -200]);
    // 책상 위로 지나가는 전등의 선
    d.dev('다운라이트', 9000, 300);
    d.wire([0, 100], [0, 300], [8900, 300]);
    const { set } = await d.read();
    expect([told(set).map((t) => t.replace(/ [\d.]+m$/, '')), set.lone.length]).toEqual([['L1 다운라이트 1', 'R1 콘센트 1', 'R2 콘센트 1'], 0]);
  });
  it('이름만 전등인 것이 든 블록은 등 기구일 수 있어 하나로 세고 말한다. 그 등이 따로도 놓였으면 속의 것을 센다', async () => {
    const d = new Elec();
    desks(d, 'FX-7', '다운라이트', [[3000, 0]]);
    d.wire([300, 0], [2200, 0]);
    const one = (await d.read()).set;
    expect([one.kinds.map((k) => `${k.name} ${k.role} ${k.n}`), one.lit]).toEqual([['분전반 panel 1', 'FX-7 load 1'], [{ name: 'FX-7', n: 1, of: '다운라이트' }]]);
    d.dev('다운라이트', 6000, 0);
    d.wire([3800, 0], [5900, 0]);
    const two = (await d.read()).set;
    expect([two.kinds.map((k) => `${k.name} ${k.role} ${k.n}`), two.lit, two.circuits.map((c) => c.load.n)]).toEqual([['다운라이트 load 3', '분전반 panel 1', 'FX-7 open 1'], [], [3]]);
  });
  it('선으로 그려 넣은 기호도 속에서 센다', async () => {
    const d = new Elec();
    const ring = (x: number, y: number): string => d.add({ type: 'CIRCLE', center: { x, y, z: 0 }, radius: 80 });
    const desk = d.block('T-1', () => (d.rect([-800, -350, 800, 350]), ring(-600, 200), ring(600, -200)));
    d.dev('분전반', 0, 0);
    d.layer('가구');
    desk({ insert: { x: 3000, y: 0, z: 0 } });
    const lone = d.layer('기호') && ring(0, 3000);
    d.wire([300, 0], [2200, 0]);
    d.wire([0, 100], [0, 2920]);
    const { st, app } = planApp(d);
    Object.assign(app, { ensureScene: async () => {}, text: new TextEngine(null) });
    const sym = symbolsOf(app, st);
    await sym.add([lone], '둥근 콘센트');
    const set = await circuitsOf(app, st);
    expect([set.kinds.map((k) => `${k.name} ${k.role} ${k.n}`), sym.rows().reduce((n, r) => n + r.hits.length, 0), set.circuits.map((c) => c.load.n).sort()]).toEqual([['둥근 콘센트 load 3', '분전반 panel 1', 'T-1 open 1'], 3, [1, 2]]);
  });
});

describe('분전반마다의 전압과 하위 분전반(823차)', () => {
  /** 분전반 셋: (0, 0) — (10,000, 0) — (20,000, 0)이 간선으로 이어지고, 저마다 콘센트 1 · 2 · 3개 */
  const three = (d: Elec, more = (): void => {}): void => {
    [0, 10000, 20000].forEach((x, i) => {
      d.dev('분전반', x, 0);
      d.text(['MDB', 'LP-1', 'LP-2'][i]!, x, 300, { h: 100, align: 1 });
      for (let k = 0; k <= i; k++) (d.dev('콘센트', x + k * 1000, 3000), d.wire(...((k ? [[x + (k - 1) * 1000 + 80, 3000], [x + k * 1000 - 80, 3000]] : [[x, 100], [x, 2920]]) as P[])));
    });
    d.wire([300, 0], [9700, 0]);
    d.wire([10300, 0], [19700, 0]);
    more();
  };
  const sums = (set: Circuits): unknown[] => set.sums.map((s) => [s.panel.name, s.n, s.sum / 10, s.phases.map((v) => v / 10), s.subs.map((x) => x.s.panel.name), s.up?.name ?? '', s.least]);
  it('이름이 맨 위인 분전반에서 아래로 내려가며 한 줄씩 더한다. 단상인 아래 분전반은 위의 한 상에 놓이고 전류는 저마다의 전압으로 낸다', async () => {
    const d = new Elec();
    three(d);
    const { set } = await d.read({ sys: 'three', volt: 220 });
    const lp2 = set.panels.find((p) => p.name === 'LP-2')!;
    set.feed(lp2.key, { sys: 'one', volt: 110 });
    // LP-2: 콘센트 셋 540 VA, 110 V → 4.91 A. LP-1: 제 회로 360은 R, 아래 540은 다음 차례인 S. MDB: 제 회로 180은 R, LP-1은 상마다
    expect([sums(set), set.sums.map((s) => s.amps!.toFixed(3)), set.stuck]).toEqual([[['LP-1', 5, 900, [360, 540, 0], ['LP-2'], 'MDB', false], ['LP-2', 3, 540, [540], [], 'LP-1', false], ['MDB', 6, 1080, [540, 540, 0], ['LP-1'], '', false]], [(540 / 220).toFixed(3), (540 / 110).toFixed(3), (540 / 220).toFixed(3)], []]);
    set.pinSub(lp2.key, 2);
    expect(set.sums.map((s) => s.phases.map((v) => v / 10))).toEqual([[360, 0, 540], [540], [540, 0, 540]]);
    // 표의 줄과, 아래 분전반의 합계 칸을 가리키는 엑셀의 식
    expect(set.sheet(set.sums[2]!, (w) => w).slice(1, 4).map((r) => r.join('|'))).toEqual(['R1|전열|콘센트 1|1|180|180|||0.82|3.0|', 'LP-1|하위 분전반||5|900|360||540|2.45||', '합계|||6|1080|540|0|540|||상마다의 치우친 몫 150.0%']);
    const cells = circuitCells(set, (w) => w);
    const row = (name: string): number => cells.findIndex((r) => r[0] === name && r[1] === '하위 분전반');
    const f = (r: number, c: number): string => ((x) => (typeof x === 'string' ? x : `${x.v} =${x.f ?? ''}`))(cells[r]![c]!);
    const all = cells.flatMap((r, i) => (r[0] === '합계' ? [i + 1] : []));
    expect([f(row('LP-1'), 5), f(row('LP-1'), 8), f(row('LP-2'), 5), f(row('LP-2'), 6), f(row('LP-2'), 8)]).toEqual([`900.0 =F${all[0]}`, `540.0 =I${all[0]}`, `540.0 =F${all[1]}`, '0.0 =0', `540.0 =G${all[1]}`]);
    set.set({ rules: { ...set.cfg.rules, outlet: { ...set.cfg.rules.outlet, use: 50 } } });
    expect(set.sums.map((s) => s.used)).toEqual([4500, 2700, 5400]);
  });
  it('고리로 이어졌거나 맨 위를 모르거나 상이 맞지 않으면 더하지 않고 그렇게 말한다', async () => {
    const d = new Elec();
    three(d, () => d.wire([0, -100], [0, -2000], [20000, -2000], [20000, -100]));
    const ring = (await d.read()).set;
    expect([sums(ring).map((s) => (s as unknown[])[2]), ring.stuck.map((x) => [x.why, x.of.map((p) => p.name)]), ring.sums.map((s) => s.least)]).toEqual([[360, 540, 180], [['ring', ['LP-1', 'LP-2', 'MDB']]], [true, true, true]]);
    const e = new Elec();
    three(e);
    const odd = (await e.read({ sys: 'split', volt: 110 })).set;
    odd.feed(odd.panels.find((p) => p.name === 'LP-1')!.key, { sys: 'three' });
    // 단상 3선 아래에 삼상은 놓을 수 없고, 단상 3선인 LP-2도 삼상 아래에서 어느 상인지 모른다
    expect([sums(odd).map((s) => (s as unknown[]).slice(2, 5)), odd.sums.map((s) => [s.odd.map((p) => p.name), s.least])]).toEqual([[[360, [360, 0, 0], []], [540, [540, 0], []], [180, [180, 0], []]], [[['LP-2'], true], [[], false], [['LP-1'], true]]]);
  });
  it('나무와 무리: 한 간선에서 갈라진 셋, 같은 둘을 이은 두 간선, 맨 위가 둘', () => {
    const t = (links: number[][], tops: number[] = [], like: number[] = []) => ((r) => [r.kids, r.order, r.stuck])(treeOf(4, links, new Set(tops), new Set(like)));
    expect(t([[0, 1, 2]], [1])).toEqual([[[], [0, 2], [], []], [2, 0, 1, 3], []]);
    expect(t([[0, 1], [1, 0], [1, 2]], [], [0])).toEqual([[[1], [2], [], []], [2, 1, 0, 3], []]);
    expect(t([[0, 1], [1, 2]], [], [0, 2])[2]).toEqual([{ why: 'top', of: [0, 1, 2] }]);
    expect(t([[0, 1], [1, 2]], [2], [0, 1])[1]).toEqual([0, 1, 2, 3]);
    expect([phasesUp([1, 2, 3], 3, 0), phasesUp([5], 3, 1), phasesUp([1, 2], 3, 0), groupsOf(4, [[0, 1], [1, 3]])]).toEqual([[1, 2, 3], [0, 5, 0], null, [[0, 1, 3]]]);
  });
});

describe('도면에 넣고 맞추기', () => {
  const V = { sys: 'three', volt: 220, ohm: { '': 8.92 }, spare: 1 };
  it('번호의 글과 화살표를 저마다의 도면층에 넣고, 기구를 더하면 옛것이라고 말하고 다른 번호는 그대로 맞춘다', async () => {
    const d = new Elec();
    plan(d);
    const { set, st, app } = await d.read(V);
    expect(set.draw(ctx())).toBe(4);
    expect([texts(d), [...new Set(d.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => readNote(e)).map((e) => e.layer))].sort(), await lateCircuits(app, st)]).toEqual([['L1', 'L1', 'R1', 'R1'], ['전기-회로번호', '전기-회로화살표'], []]);
    // 넣은 글과 화살표는 배선이 아니다
    await set.load();
    expect(told(set).length).toBe(2);
    // 전등 회로보다 위에 새 전등 회로를 더해도 L1은 그대로고 새것이 L2다
    d.dev('다운라이트', -3000, 5000);
    d.wire([-200, 100], [-200, 5000], [-2900, 5000]);
    expect((await lateCircuits(app, st)).map((t) => t.text)).toEqual(['기구나 배선과 다른 회로 번호와 화살표 2개']);
    const now = await circuitsOf(app, st);
    // 사람이 옮긴 글의 자리는 따른다
    const own = d.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'TEXT' && readNote(e)?.kind === 'no') as TextEntity;
    st.session.commit({ label: 'T', ops: [{ kind: 'modify', block: MODEL_SPACE, before: own, after: { ...own, insert: { ...own.insert, x: own.insert.x + 77 }, alignPoint: { ...own.alignPoint!, x: own.alignPoint!.x + 77 } } }] });
    await now.refit(ctx());
    expect([texts(d), (d.doc.entityIndex.get(own.handle) as TextEntity).insert.x - own.insert.x, await lateCircuits(app, st)]).toEqual([['L1', 'L1', 'L2', 'R1', 'R1'], 77, []]);
    // 명령 취소 한 번에 맞추기 전으로
    st.session.undo();
    expect(texts(d)).toEqual(['L1', 'L1', 'R1', 'R1']);
  });
  it('기구를 옮기면 글도 옮기고, 지우면 뺀다. 도면에서 고친 번호는 회로가 따른다', async () => {
    const d = new Elec();
    plan(d);
    const { set, st, app } = await d.read();
    set.draw(ctx());
    const all = (): readonly { handle: string }[] => d.doc.blocks.get(MODEL_SPACE)!.entities;
    const labels = (): TextEntity[] => all().filter((e) => readNote(e as never)?.kind === 'no') as TextEntity[];
    for (const e of labels().filter((x) => x.text === 'R1')) st.session.commit({ label: 'T', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, text: 'R7' } }] });
    const light = all().find((e) => (e as { block?: string }).block === '다운라이트') as never as { handle: string; insert: { x: number; y: number; z: number } };
    const was = labels().find((e) => readNote(e)!.key === light.handle)!;
    // 스위치의 줄을 따라 10 옮겨도 선은 닿아 있다
    st.session.commit({ label: 'T', ops: [{ kind: 'modify', block: MODEL_SPACE, before: light as never, after: { ...light, insert: { ...light.insert, y: light.insert.y + 10 } } as never }] });
    const now = await circuitsOf(app, st);
    expect(told(now).map((t) => t.split(' ')[0])).toEqual(['L1', 'R7']);
    await now.refit(ctx());
    expect((d.doc.entityIndex.get(was.handle) as TextEntity).alignPoint!.y - was.alignPoint!.y).toBeCloseTo(10, 6);
    now.renumber();
    expect(told(now).map((t) => t.split(' ')[0])).toEqual(['L1', 'R1']);
    // 다시 매긴 번호를 넣으면 도면의 글이 그것이고, 다시 읽어도 같다
    now.draw(ctx());
    await now.load();
    expect([texts(d), told(now).map((t) => t.split(' ')[0]), now.notesLate()]).toEqual([['L1', 'L1', 'R1', 'R1'], ['L1', 'R1'], 0]);
    // 사람이 적은 번호는 겹칠 수 없다
    expect([now.pin(now.circuits[1]!, { no: 'L1' }), now.pin(now.circuits[1]!, { no: '전열 9', ph: 0 }), now.circuits[1]!.no]).toEqual([false, true, '전열 9']);
  });
  it('부하표: 회로의 줄과 예비, 상마다의 합, 간선 전류. 값을 바꾸면 옛것이라고 말하고 맞춘다. 표에 넣은 값이 적혀 있다', async () => {
    const d = new Elec();
    plan(d);
    const { set, st, app } = await d.read(V);
    const at = { ...ctx(), getPoint: async () => ({ point: { x: 20000, y: 0 } }) } as never;
    expect(await set.insertTable(at, set.panels[0]!.key)).toBe(true);
    const e = d.doc.blocks.get(MODEL_SPACE)!.entities.at(-1)! as never;
    const rows = (): string[] => ((x) => Array.from({ length: x.rows }, (_, i) => x.cells.slice(i * x.cols, (i + 1) * x.cols).map((c) => c.text).join('|')))(readTable(d.doc.entityIndex.get((e as { handle: string }).handle) as never, d.doc)!.data);
    // 전등 40 VA ÷ 220 = 0.18 A, 콘센트 360 ÷ 220 = 1.64 A. 2 × 1.6364 × 8.92 × 8 ÷ 1,000 = 0.23 V
    expect(rows()).toEqual([
      '분전반 1 부하표||||||||||||', '회로|용도|기구|개수|부하(VA)|R (VA)|S (VA)|T (VA)|전류(A)|가장 먼 기구(m)|전압 강하(V)|전압 강하(%)|비고',
      'L1|전등|다운라이트 2|2|40|40|||0.18|4.9|0.02|0.01|', 'R1|전열|콘센트 2|2|360||360||1.64|8.0|0.23|0.11|', '예비 1|예비|||||||||||', '합계|||4|400|40|360|0|||||상마다의 치우친 몫 270.0%', '간선 전류||가장 큰 상의 부하 ÷ 상 전압 (220 V)||||||1.64||||',
    ]);
    expect([set.formula(set.circuits[1]!), readTableMark(e)!.cfg!.kinds['b:콘센트'], await lateCircuits(app, st)]).toEqual(['2 × 1.64 A × 8.92 Ω/km × 8.0 m ÷ 1000', { size: 180 }, []]);
    set.kind('b:콘센트', { size: 200 });
    set.set({ rules: { ...set.cfg.rules, outlet: { ...set.cfg.rules.outlet, use: 50 } } });
    expect((await lateCircuits(app, st)).map((t) => t.text)).toEqual(['지금과 다른 분전반 부하표 1개']);
    await set.refit(ctx());
    // 수용률: 40 + 400 × 50% = 240, 가장 큰 상은 200
    expect([rows().slice(-3), await lateCircuits(app, st)]).toEqual([['합계|||4|440|40|400|0|||||상마다의 치우친 몫 272.7%', '수용률을 곱한 부하||전열 50%||240||||||||', '간선 전류||가장 큰 상의 부하 ÷ 상 전압 (220 V)||||||0.91||||'], []]);
  });
  it('엑셀에는 식이 살아 있고 CSV에는 같은 값이 있다. 용량을 모르면 비우고 이보다 크다고 적는다', async () => {
    const d = new Elec();
    plan(d);
    const { set } = await d.read({ ...V, kinds: { 'b:다운라이트': { size: 20 } } });
    const cells = circuitCells(set, (w) => w);
    const f = (r: number, c: number): string => ((x) => (typeof x === 'string' ? x : `${x.v}${x.f ? ` =${x.f}` : ''}`))(cells[r]![c]!);
    expect([f(4, 5), f(5, 4), f(7, 5), f(7, 6), f(7, 9), f(8, 5), f(8, 9)]).toEqual(['40.0 =D5*E5', '?', '40.0 =SUMIF(A5:A6,A8,F5:F6)', '40.0 =F8', '0.18 =MAX(G8:I8)/$B$3', '0.0 =SUMIF(A5:A6,A9,F5:F6)', '']);
    expect([cells.find((r) => r[0] === '합계')!.slice(2, 4), circuitCsv(set, (w) => w).rows[3]!.slice(0, 6)]).toEqual([['넣지 못한 부하가 있어 이보다 큼', { v: '4', places: 0, f: 'SUM(D8:D9)' }], ['L1', '전등', '다운라이트', '2', '20.0', '40.0']]);
    expect([va(12345), va(12340)]).toEqual(['1234.5', '1234']);
  });
  it('간직한 값에서 바른 것만 읽는다', () => {
    const c = cfgOf({ reach: -1, sys: 'x', volt: 0, rules: { light: { n: 3.4, va: 'a' } }, kinds: { a: { role: 'x', size: -1, pf: 2, unit: 'W' }, b: { role: 'pass', size: 5 } }, ohm: { x: 'y', z: 3 }, hand: [{ panel: 1, keys: ['1'] }, { keys: [] }], pins: { a: { ph: 9, no: 'L1' } }, boxes: [{ id: 'p', of: [] }] });
    expect([c.reach, c.sys, c.volt, c.rules.light, c.kinds, c.ohm, c.hand, c.pins, c.boxes]).toEqual([50, 'one', null, { pre: 'L', n: 3, va: null, use: null }, { a: { unit: 'W' }, b: { role: 'pass', size: 5 } }, { z: 3 }, [{ panel: '', keys: ['1'] }], { a: { no: 'L1' } }, []]);
    expect(readTableMark({ xdata: [tableMark('1A', c)] } as never)!.cfg).toEqual(c);
  });
});
