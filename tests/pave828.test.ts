/** 828차: 포장 · 경계석 물량(PAVEQTY) — 맞닿은 변을 한 번만, 굽은 데는 가운데 줄의 길이로, 두 줄로 그린 경계석, 맨홀과 나무 둘레, 해치와 글, 모르는 면과 떨어진 데, 장수 · 켜 · 개수, 표와 내역서. 답은 손셈이다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { partsOf } from '../src/app/bill';
import { type PaveQty, paveFor } from '../src/app/pave';
import { MODEL_SPACE } from '../src/core/model';
import { KEEP, type Kerb, type Kind, OUT, kerbLacks, sheetLacks } from '../src/edit/pave/calc';
import { cfgOf } from '../src/edit/pave/mark';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

const kind = (id: string, name: string, role: Kind['role'] = 'pave', more: Partial<Kind> = {}): Kind => ({ id, name, role, slope: null, w: null, h: null, joint: null, waste: null, beds: [], ...more });
const kerb = (more: Partial<Kerb> = {}): Kerb => ({ id: 's1', name: '화강석', long: 1000, wide: 150, joint: 0, short: 500, radius: 0, corner: 0, waste: 0, ...more });
const KINDS = [kind('k1', '보도블록'), kind('k2', '아스팔트'), kind('k3', '맨홀', 'hole')];
const BY = [{ key: 't:보도블록', kind: 'k1' }, { key: 't:아스팔트', kind: 'k2' }, { key: 'il:맨홀', kind: 'k3' }];
class Yard extends PlanDoc {
  constructor(unit = 4) {
    super();
    this.doc.header.set('$INSUNITS', unit);
    this.layer('포장');
  }
  say(...l: [string, number, number][]): this {
    this.layer('글');
    for (const [t, x, y] of l) this.text(t, x, y, { h: 250 });
    return this.layer('포장');
  }
  ring(x: number, y: number, r: number, layer = '맨홀'): this {
    this.layer(layer).add({ type: 'CIRCLE', center: { x, y, z: 0 }, radius: r });
    return this.layer('포장');
  }
  hatch(box: [number, number, number, number], patternName: string, patternScale = 30): this {
    const [a, b, c, e] = box;
    this.layer('무늬').add({ type: 'HATCH', patternName, solid: patternName === 'SOLID', associative: false, hatchStyle: 0, patternType: 1, patternAngle: 0, patternScale, patternDouble: false, elevation: 0, patternLines: [], pixelSize: 0, seedPoints: [], paths: [{ flags: 2, polyline: { closed: true, verts: Float64Array.from([a, b, 0, c, b, 0, c, e, 0, a, e, 0]) }, edges: [] }] });
    return this.layer('포장');
  }
  open(cfg: Partial<PaveQty['cfg']> = {}): PaveQty {
    const { st, app } = planApp(this);
    Object.assign(app, { ensureScene: async () => {}, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
    const q = paveFor(app, st);
    q.set({ kinds: KINDS, by: BY, ...cfg });
    return q;
  }
}
const sums = (q: PaveQty): unknown[] => q.sums().map((s) => [s.kind.name, s.n, s.area, s.least]);
const pairs = (q: PaveQty): string[] => q.pairs().map((p) => `${q.pairName(p, (w) => w)} ${(p.straight / 1000).toFixed(3)} + ${(p.curve / 1000).toFixed(3)}`);
const stones = (q: PaveQty): unknown => q.kerbSums().map((k) => k.stones && [k.stones.long, k.stones.short, k.stones.corner]);
const match = (side = '', b = 'k2') => [{ a: 'k1', b, kerb: 's1', side }];

beforeEach(() => void globalThis.localStorage?.clear?.());

describe('넓이와 경계석의 길이', () => {
  it('맞닿은 변은 두 면이 저마다 그렸어도 한 번만 세고, 둥근 귀는 현이 아니라 가운데 줄의 호로 잰다', () => {
    const twice = new Yard();
    (twice.rect([0, 0, 10000, 6000]), twice.rect([0, 6000, 10000, 10000]), twice.say(['보도블록', 5000, 3000], ['아스팔트', 5000, 8000]));
    const q = twice.open({ kerbs: [kerb()], matches: match() });
    expect([sums(q), pairs(q), stones(q)]).toEqual([[['보도블록', 1, 60, false], ['아스팔트', 1, 40, false]], ['보도블록 | 아스팔트 10.000 + 0.000', '보도블록 | 바깥 22.000 + 0.000', '아스팔트 | 바깥 18.000 + 0.000'], [[10, 0, 0]]]);
    // 10 × 10 m의 오른쪽 위 6 × 6 m가 차도이고 귀는 R3 m다. 경계석이 보도 쪽이면 가운데 줄은 R3.075
    const round = (side: string) => {
      const d = new Yard();
      (d.rect([0, 0, 10000, 10000]), d.line(4000, 10000, 4000, 7000), d.arc(7000, 7000, 3000, 180, 270), d.line(7000, 4000, 10000, 4000), d.say(['보도블록', 1000, 1000], ['아스팔트', 9000, 9000]));
      return d.open({ kerbs: [kerb({ radius: 5000 })], matches: match(side) });
    };
    const lost = (1 - Math.PI / 4) * 9;
    expect([['', 3], ['k1', 3.075], ['k2', 2.925]].map(([side, r]) => ((x) => [x.sums().map((s) => s.area), pairs(x)[0], stones(x)].concat([r]))(round(side as string)))).toEqual([3, 3.075, 2.925].map((r) => [[+(64 + lost).toFixed(2), +(36 - lost).toFixed(2)], `보도블록 | 아스팔트 6.000 + ${((r * Math.PI) / 2).toFixed(3)}`, [[6, Math.ceil(r * Math.PI), 0]], r]));
  });
  it('두 줄로 그린 경계석은 한 줄로 세고 그 띠는 포장이 아니다. 모서리석을 쓰면 두 변에서 그만큼 뺀다', () => {
    const d = new Yard();
    (d.rect([0, 0, 10000, 10000]), d.path([5000, 0], [5000, 4000], [0, 4000]), d.path([5150, 0], [5150, 4150], [0, 4150]), d.say(['보도블록', 1000, 1000], ['아스팔트', 9000, 9000]));
    const q = d.open({ kerbs: [kerb({ corner: 300 })], matches: match() });
    // 가운데 줄은 4.075와 5.075 m. 모서리석 0.3을 빼면 3.775와 4.775 m
    expect([sums(q), pairs(q)[0], stones(q), q.pairs()[0]!.drawn!.map(Math.round), q.unknown.length]).toEqual([[['보도블록', 1, 20, false], ['아스팔트', 1, +(100 - 5.15 * 4.15).toFixed(2), false]], '보도블록 | 아스팔트 9.150 + 0.000', [[9, 0, 1]], [150, 150], 0]);
  });
  it('맨홀은 정한 넓이보다 작으면 빼지 않고, 둘레에 두르는 경계석은 그래도 센다. 정하지 않았거나 모르는 도형이면 「≥」로 말한다', () => {
    const draw = (): Yard => ((d) => (d.rect([0, 0, 10000, 6000]), d.ring(5000, 3000, 450), d.say(['보도블록', 1000, 1000])))(new Yard());
    const cfg = { kerbs: [kerb({ radius: 1000 })], matches: match('k1', 'k3') };
    const net = +(60 - Math.PI * 0.45 ** 2).toFixed(2);
    const got = ([null, 0, 1] as const).map((least) => ((q) => [q.sums()[0]!.area, q.sums()[0]!.least, pairs(q)[0]])(draw().open({ ...cfg, least })));
    expect(got).toEqual([[net, true], [net, false], [60, false]].map((x) => [...x, `보도블록 | 맨홀 0.000 + ${(2 * Math.PI * 0.525).toFixed(3)}`]));
    const un = draw().open({ ...cfg, by: BY.slice(0, 2), least: 0 });
    expect([un.unknown.map((p) => p.isle), sums(un), un.pave.dark.length > 0, un.shortKerb]).toEqual([[true], [['보도블록', 1, net, true]], true, true]);
    un.assign('il:맨홀', KEEP);
    expect(sums(un)).toEqual([['보도블록', 1, 60, false]]);
  });
  it('꺾은선으로 그린 굽은 데는 귀가 아니고, 나무 둘레를 두 동그라미로 그렸으면 그 사이가 경계석이다', () => {
    // R5 m의 사분원을 5°씩 열여덟 토막으로
    const pts = Array.from({ length: 19 }, (_, i): [number, number] => ((t) => [5000 - 5000 * Math.cos(t), 5000 + 5000 * Math.sin(t)])((i * 5 * Math.PI) / 180));
    const d = new Yard();
    (d.path([0, 0], ...pts, [10000, 10000], [10000, 0], [0, 0]), d.say(['보도블록', 8000, 1000]));
    const q = d.open({ kerbs: [kerb({ radius: 6000 })], matches: match('', OUT) });
    const arc = 18 * 2 * 5 * Math.sin((2.5 * Math.PI) / 180);
    expect([pairs(q), q.kerbSums()[0]!.sum.corners.length, stones(q)]).toEqual([[`보도블록 | 바깥 30.000 + ${arc.toFixed(3)}`], 3, [[30, Math.ceil(arc / 0.5), 0]]]);
    const tree = new Yard();
    (tree.rect([0, 0, 10000, 6000]), tree.ring(5000, 3000, 500).ring(5000, 3000, 650), tree.say(['보도블록', 1000, 1000]));
    const t = tree.open({ least: 0, kerbs: [kerb({ radius: 1000, short: 300 })], matches: match('', 'k3') });
    expect([t.sums().map((s) => s.area), pairs(t)[0], stones(t)]).toEqual([[+(60 - Math.PI * 0.65 ** 2).toFixed(2), +(Math.PI / 4).toFixed(2)], `보도블록 | 맨홀 0.000 + ${(2 * Math.PI * 0.575).toFixed(3)}`, [[0, Math.ceil((2 * Math.PI * 575) / 300), 0]]]);
  });
});

describe('읽기와 모르는 것', () => {
  it('해치는 배율이 다르면 다른 것이고, 면 하나에 적은 이름을 같은 해치의 면이 나눠 갖는다. 읽은 이름대로 자재를 만든다', () => {
    const d = new Yard();
    (d.rect([0, 0, 12000, 4000]), [4000, 8000].forEach((x) => d.line(x, 0, x, 4000)));
    d.hatch([0, 0, 4000, 4000], 'AR-HBONE').hatch([4000, 0, 8000, 4000], 'AR-HBONE', 60).hatch([8000, 0, 12000, 4000], 'AR-HBONE').say(['점토벽돌', 1000, 2000]);
    const q = d.open({ kinds: [], by: [] });
    expect([q.groups().map((g) => [g.say, g.plots.length, g.area / 1e6]), q.unknown.length, q.sums()]).toEqual([[['점토벽돌', 2, 32], ['AR-HBONE \u00b7 무늬', 1, 16]], 3, []]);
    expect([q.adopt({ slope: null, w: null, h: null, joint: null, waste: null, beds: [] }, (had) => `k${had.length + 1}`), sums(q)]).toEqual([2, [['점토벽돌', 2, 32, false], ['AR-HBONE \u00b7 무늬', 1, 16, false]]]);
    q.hand(q.pave.plots[2]!, 'k2');
    expect(q.sums().map((s) => s.area)).toEqual([16, 32]);
    // 건물이라고 적은 면은 포장이 아니다
    const house = new Yard();
    (house.rect([0, 0, 4000, 4000]), house.say(['관리동 건물', 2000, 2000]));
    const h = house.open({ kinds: [], by: [] });
    h.adopt({ slope: null, w: null, h: null, joint: null, waste: null, beds: [] }, () => 'k1');
    expect(h.cfg.kinds.map((k) => [k.name, k.role])).toEqual([['관리동 건물', 'wall']]);
  });
  it('해치가 일부만 덮었거나 둘이 겹쳤거나 선이 끝에서 떨어졌으면 넓이에 넣지 않고 말한다. 해치의 테두리를 선으로 보거나 틈을 이으면 센다', () => {
    const half = new Yard();
    (half.rect([0, 0, 10000, 6000]), half.hatch([0, 0, 6000, 6000], 'GRASS').hatch([6000, 0, 10000, 6000], 'AR-HBONE'));
    const q = half.open({ by: [{ key: 'h:무늬|GRASS|30||', kind: 'k1' }, { key: 'h:무늬|AR-HBONE|30||', kind: 'k2' }] });
    expect([q.unknown.map((p) => p.read!.why), q.sums()]).toEqual([['twin'], []]);
    q.set({ rims: true });
    expect([q.sums().map((s) => s.area), pairs(q)[0]]).toEqual([[36, 24], '보도블록 | 아스팔트 6.000 + 0.000']);
    const part = new Yard();
    (part.rect([0, 0, 10000, 6000]), part.hatch([0, 0, 6000, 6000], 'GRASS'));
    expect(part.open().unknown.map((p) => p.read!.why)).toEqual(['part']);
    const gap = new Yard();
    (gap.rect([0, 0, 10000, 6000]), gap.line(5000, 0, 5000, 5960), gap.say(['보도블록', 1000, 1000], ['아스팔트', 9000, 1000]));
    const g = gap.open();
    expect([g.net.gaps.map((x) => Math.round(x.gap)), g.unknown.map((p) => p.read!.why), g.sums()]).toEqual([[40], ['twin'], []]);
    g.set({ join: 50 });
    expect([g.net.gaps, sums(g), pairs(g)[0]]).toEqual([[], [['보도블록', 1, 30, false], ['아스팔트', 1, 30, false]], '보도블록 | 아스팔트 6.000 + 0.000']);
  });
});

describe('시키는 수와 내기', () => {
  const draw = (): Yard => ((d) => (d.rect([0, 0, 10000, 6000]), d.line(6000, 0, 6000, 6000), d.say(['보도블록', 1000, 1000], ['아스팔트', 8000, 1000])))(new Yard());
  const full = { kinds: [kind('k1', '보도블록', 'pave', { slope: 75, w: 200, h: 100, joint: 3, waste: 5, beds: [{ id: 'b1', name: '모래', t: 40, more: 25 }] }), KINDS[1]!, KINDS[2]!], kerbs: [kerb({ joint: 10, waste: 10 })], matches: match() };

  it('줄눈과 버리는 몫과 물매로 장수를, 다져 줄어드는 몫으로 켜의 부피를 낸다. 비었으면 내지 않고 무엇이 비었는지 안다', () => {
    const q = draw().open(full);
    // 36 m² × √(1 + 0.75²) = 45 m². 한 장이 0.203 × 0.103 m를 덮는다
    expect([q.sums()[0]!.area, q.sums()[0]!.count, q.sums()[0]!.beds[0]!.volume, stones(q)]).toEqual([45, Math.ceil((45 / (0.203 * 0.103)) * 1.05), 2.25, [[7, 0, 0]]]);
    const bare = draw().open({ ...full, kinds: [kind('k1', '보도블록', 'pave', { w: 200, h: 100, beds: [{ id: 'b1', name: '모래', t: 40, more: null }] }), KINDS[1]!], kerbs: [kerb({ long: null, wide: null, waste: null })], matches: match('k1') });
    expect([bare.sums()[0]!.count, bare.sums()[0]!.beds[0]!.volume, sheetLacks(bare.cfg.kinds[0]!), stones(bare), kerbLacks(bare.cfg.kerbs[0]!, bare.kerbSums()[0]!.sum), bare.sheet((w) => w).flat().filter((c) => c === '?').length]).toEqual([null, null, ['joint', 'waste'], [null], ['long', 'waste', 'wide'], 7]);
  });
  it('표를 넣고, 평면을 고치면 옛것이라 하고, 맞추고, 명령 취소 한 번에 되돌리고, 다른 데서 열어도 같은 값으로 센다. 내역서는 장수와 m²를 두 번 올리지 않는다', async () => {
    const d = draw();
    const q = d.open(full);
    const { st, app } = q;
    const count = (): number => st.doc.blocks.get(MODEL_SPACE)!.entities.length;
    const n = count();
    expect(await q.insertTable({ ...ctx(), getPoint: async () => ({ point: { x: 0, y: -2000 } }) } as never)).toBe(true);
    expect([count(), await q.tableLate()]).toEqual([n + 1, false]);
    st.session.undo();
    expect(count()).toBe(n);
    st.session.redo();
    q.set({ kerbs: [kerb({ joint: 10, waste: 50 })] });
    expect(await q.tableLate()).toBe(true);
    expect([await q.refit(ctx()), await q.tableLate()]).toEqual([true, false]);
    globalThis.localStorage?.clear?.();
    const again = planApp(d);
    Object.assign(again.app, { ensureScene: async () => {}, text: new TextEngine(null) });
    const other = paveFor(again.app, again.st);
    expect([other.cfg, sums(other)]).toEqual([cfgOf(JSON.parse(JSON.stringify(q.cfg))), sums(q)]);
    const part = (await partsOf(app, st, 0)).find((p) => p.src === 'pave')!;
    expect([part.gaps, part.takes.map((t) => [t.name, t.spec, t.unit, t.qty, t.had])]).toEqual([0, [['보도블록', '200\u00d7100', '장', q.sums()[0]!.count, 5], ['모래', '다지기 전', 'm³', 2.25, undefined], ['아스팔트', '', 'm²', 24, undefined], ['화강석', 'L=1000', '개', 9, 50]]]);
    const csv = q.csv((w) => w);
    expect([csv.columns.length, csv.rows.every((r) => r.length === csv.columns.length), csv.rows.filter((r) => r[1] === '맞닿은 선').map((r) => r[0])]).toEqual([10, true, ['보도블록 | 아스팔트', '보도블록 | 바깥', '아스팔트 | 바깥']]);
  });
});
