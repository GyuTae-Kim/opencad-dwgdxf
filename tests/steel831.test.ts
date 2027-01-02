/** 831차: 철골 물량(STEELQTY) — 규격의 이름과 무게, 떼어 그린 끝과 받치는 데, 두 줄로 그린 부재, 기운 부재의 참길이, 부호를 잇는 법과 세지 않은 것, 표와 내역서. 답은 손셈이다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { partsOf } from '../src/app/bill';
import { lateThings } from '../src/app/drawnlate';
import { type SteelQty, steelOf } from '../src/app/steel';
import { packLw } from '../src/core/lwpoly';
import { type SteelCfg, cfgOf } from '../src/edit/steel/mark';
import { areaOf, isShort, kgOf, offBy, readSection, skinOf } from '../src/edit/steel/section';
import { isName, readMark } from '../src/edit/steel/words';
import { stockOf } from '../src/edit/steel/stock';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => void globalThis.localStorage?.clear?.());

const TABLE = [['부호', '규격'], ['SG1', 'H-400×200×8×13'], ['SB1', 'H-200×100×5.5×8'], ['SC1', 'H-300×300×10×15'], ['BR1', '2L-75×75×9']];
/** 손으로 낸 1 m의 무게(kg): 단면적 × 0.00785 */
const KG = { SG1: 64.307, SB1: 20.504, SC1: 91.845, BR1: 9.962 };
class Steel extends PlanDoc {
  constructor(unit = 4) {
    super();
    this.doc.header.set('$INSUNITS', unit);
    this.layer('철골보');
  }
  /** H형강 기둥: 웨브는 세로 */
  post(...at: [number, number][]): this {
    const [h, b, t, f] = [300, 300, 10, 15].map((v) => v / 2) as [number, number, number, number];
    const ring = [[-b, -h], [b, -h], [b, -h + 2 * f], [t, -h + 2 * f], [t, h - 2 * f], [b, h - 2 * f], [b, h], [-b, h], [-b, h - 2 * f], [-t, h - 2 * f], [-t, -h + 2 * f], [-b, -h + 2 * f]];
    for (const [x, y] of at) {
      this.layer('철골기둥').add({ type: 'LWPOLYLINE', ...packLw(ring.map(([u, v]) => ({ x: x + u!, y: y + v!, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true, plinegen: true, constantWidth: 0, elevation: 0 });
      this.say('SC1', x + 450, y + 400);
    }
    return this.layer('철골보');
  }
  say(t: string, x: number, y: number, turn = 0): this {
    const [was, home] = [this.now, this.at];
    this.at = { x: x * home.s, y: y * home.s, s: home.s, turn };
    this.text(t, 0, 0, { h: 250, align: 1, layer: '글' });
    this.at = home;
    return this.layer(was);
  }
  table(rows = TABLE): this {
    this.layer('표');
    rows.forEach((row, i) => row.forEach((c, j) => (this.rect([30000 + j * 4000, -700 * (i + 1), 34000 + j * 4000, -700 * i]), c && this.text(c, 32000 + j * 4000, -700 * i - 350, { h: 200, align: 1 }))));
    return this.layer('철골보');
  }
  open(cfg: Partial<SteelCfg> = {}): SteelQty {
    const { st, app } = planApp(this);
    Object.assign(app, { ensureScene: async () => {}, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
    const q = steelOf(app, st);
    q.set(cfg);
    return q;
  }
}
const rows = (q: SteelQty): unknown[] => q.rows.map((r) => [r.name, r.n, r.plan, r.run, r.kg]);
const faults = (q: SteelQty): string[] => q.faults.map((f) => `${f.name} ${f.why}`).sort();
/** 길이는 0.001 m, 무게는 0.1 kg까지 */
const kg = (m: number, unit: number): number => Math.round(m * unit * 10) / 10;

describe('규격의 이름', () => {
  it('이름의 치수에서 단면적과 무게를 낸다. 미국의 이름은 뒤의 수가 무게다', () => {
    const got = ['H-400×200×8×13', 'H 400*200*8/13', 'BH-500×200×9×16', 'C-150×75×6.5×10', 'C-150×50×20×3.2', 'L-75×9', 'ㅁ-100x100x4.5', '%%c114.3×4.5', 'PL-200×9', 'HSS6×6×1/4', 'W16×36', 'W410x60', 'H-400×200'].map((t) => ((s) => [s.key, areaOf(s)?.toFixed(0) ?? null, kgOf(s)?.toFixed(2) ?? null, isShort(s)])(readSection(t)!.section));
    expect(got).toEqual([
      ['H-400×200×8×13', '8192', '64.31', true], ['H-400×200×8×13', '8192', '64.31', true], ['BH-500×200×9×16', '10612', '83.30', false],
      ['C-150×75×6.5×10', '2345', '18.41', true], ['C-150×50×20×3.2', '887', '6.96', false], ['L-75×75×9', '1269', '9.96', true], ['□-100×100×4.5', '1719', '13.49', false],
      ['φ-114.3×4.5', '1552', '12.19', false], ['PL-9×200', '1800', '14.13', false], ['HSS-6×6×1/4', '3710', '29.12', false], ['W-16×36', null, '53.57', false], ['W-410×60', null, '60.00', false], ['H-400×200', null, null, false],
    ]);
    // 반지름 13을 넣은 H-200×200×8×12는 표의 49.9 kg에 가깝다(넣지 않으면 48.73)
    const h200 = readSection('H-200×200×8×12')!.section;
    expect([kgOf(h200)!.toFixed(2), kgOf(h200, { r: 13 })!.toFixed(2), kgOf(h200, { kg: 49.9 }), (offBy(h200, { kg: 49.9 })! * 100).toFixed(1), isShort(h200, { r: 13 })]).toEqual(['48.73', '49.87', 49.9, '2.4', false]);
    expect((['all', 'top', 'wrap', 'wrapTop'] as const).map((how) => skinOf(h200, how)!.toFixed(3))).toEqual(['1.184', '0.984', '0.800', '0.600']);
  });
  it('부호와 규격을 가르고, 축의 이름과 층과 철근은 부호가 아니다', () => {
    expect(['SB1', '2SG3A', 'BR-1', 'X1', 'A3', 'B1F', 'D13', 'M16'].map(isName)).toEqual([true, true, true, false, false, false, false, false]);
    expect(['SB-1 (TYP.)', 'SB1(2L-75×75×9)', 'H-400×200×8×13 SS275', '일반사항 H-400×200×8×13', 'SB1, SB2', '600x300'].map((t) => ((m) => m && [m.name, m.section?.key ?? null, m.n])(readMark(t)))).toEqual([['SB1', null, 1], ['SB1', 'L-75×75×9', 2], ['H-400×200×8×13', 'H-400×200×8×13', 1], null, null, null]);
  });
});

describe('평면의 부재', () => {
  /** 6 × 8 m의 골조. 가로 보는 기둥의 웨브에서 100 떼어, 작은 보 하나는 큰 보에서 120 떼어 그렸다 */
  const bay = (): Steel => {
    const d = new Steel().post([0, 0], [6000, 0], [0, 8000], [6000, 8000]).table();
    for (const y of [0, 8000]) (d.line(105, y, 5895, y), d.say('SG1', 2000, y + 220));
    for (const x of [0, 6000]) (d.line(x, 150, x, 7850), d.say('SG1', x - 220, 4500, Math.PI / 2));
    (d.line(2000, 120, 2000, 7880), d.say('SB1', 1780, 3000, Math.PI / 2));
    return d.line(4000, 0, 4000, 8000), d;
  };
  it('떼어 그린 끝은 받치는 것의 심까지 세고, 겉까지로 고르면 기둥의 겉과 보의 웨브에서 멈춘다. 부호가 없는 부재는 세지 않고 말한다', () => {
    const q = bay().open({ tall: 4000 });
    expect([rows(q), q.bare.length, q.bareLong(), q.total().least]).toEqual([[['SB1', 1, 8, 8, kg(8, KG.SB1)], ['SG1', 4, 28, 28, kg(28, KG.SG1)], ['SC1', 4, 0, 16, kg(16, KG.SC1)]], 1, 8, true]);
    q.set({ joint: 'face' });
    // 가로 보는 웨브(±5)까지, 세로 보는 플랜지(±150)까지. 작은 보는 큰 보의 웨브(±4)까지
    expect(rows(q).slice(0, 2)).toEqual([['SB1', 1, 7.992, 7.992, kg(7.992, KG.SB1)], ['SG1', 4, 27.38, 27.38, kg(27.38, KG.SG1)]]);
    // 부호를 붙이면 센다. 층의 수와 몫은 곱해진다
    q.set({ joint: 'heart' });
    q.own(q.read.members[q.bare[0]!]!, { name: 'SB1' });
    q.set({ times: 2, extra: 5 });
    const t = q.total();
    expect([rows(q)[0], t.kg, t.all, t.least, t.short]).toEqual([['SB1', 4, 32, 32, kg(32, KG.SB1)], kg(32, KG.SB1) + kg(56, KG.SG1) + kg(32, KG.SC1), +((kg(32, KG.SB1) + kg(56, KG.SG1) + kg(32, KG.SC1)) * 1.05).toFixed(1), false, true]);
    q.own(q.read.members.find((m) => m.name === 'SB1')!, { off: true });
    expect([rows(q)[0], q.off.length]).toEqual([['SB1', 2, 16, 16, kg(16, KG.SB1)], 1]);
  });
  it('플랜지의 폭만큼 떨어진 두 줄은 하나다. 가운데 줄과 마구리와 나눠 그린 토막과 겹친 선은 더 세지 않는다', () => {
    const d = new Steel().post([0, 0], [6000, 0], [12000, 0]).table();
    for (const v of [-100, 0, 100]) (d.line(20, v, 5980, v), d.line(6020, v, 9000, v), d.line(9000, v, 11980, v));
    for (const x of [20, 5980]) d.line(x, -100, x, 100);
    d.line(1000, 100, 3000, 100);
    (d.say('SG1', 3000, 330), d.say('SG1', 9000, 330));
    // 큰 보의 플랜지에서 멈춘 작은 보
    for (const v of [-50, 50]) d.line(3000 + v, -100, 3000 + v, -4000);
    d.say('SB1', 2750, -2000, Math.PI / 2);
    const q = d.open();
    expect([rows(q).slice(0, 2), q.bare.length, q.read.folded]).toEqual([[['SB1', 1, 4, 4, kg(4, KG.SB1)], ['SG1', 2, 12, 12, kg(12, KG.SG1)]], 0, 3]);
    q.set({ through: 'run' });
    expect(rows(q)[1]).toEqual(['SG1', 1, 12, 12, kg(12, KG.SG1)]);
    q.set({ pair: false });
    expect(q.bare.length).toBeGreaterThan(3);
    // 옆 칸까지 이어진 축선이 가운데를 지나는 폭 200인 내민 보: 변과 축선의 사이 100은 일람표에 있는 다른 규격의 폭이다
    const e = new Steel().post([0, 0], [6000, 0]).table();
    (e.line(5, 0, 8300, 0), e.line(6010, 100, 8300, 100), e.line(6010, -100, 8300, -100), e.say('SG1', 7300, 330), e.say('SB1', 3000, 200));
    const r = e.open();
    expect([rows(r).slice(0, 2), r.bare.length]).toEqual([[['SB1', 1, 6, 6, kg(6, KG.SB1)], ['SG1', 1, 2.3, 2.3, kg(2.3, KG.SG1)]], 0]);
  });
  it('기운 부재는 높이 차나 물매로 참길이를 낸다. 넣지 않으면 평면의 길이다. 2L은 둘이다', () => {
    const d = new Steel().post([0, 0], [4000, 0], [4000, 3000], [0, 3000]).table();
    const a = Math.atan2(3, 4);
    (d.line(200, 150, 3800, 2850), d.line(200, 2850, 3800, 150), d.say('BR1', 1000 - 130, 750 + 180, a), d.say('BR1', 1000 + 130, 2250 + 180, -a));
    const q = d.open();
    expect([rows(q)[0], q.sheet((w) => w).at(-1)![0]]).toEqual([['BR1', 4, 20, 20, kg(20, KG.BR1)], '높이 차나 물매를 넣지 않은 부재는 평면의 길이입니다.']);
    q.slope('BR1', { rise: 12000 });
    expect(rows(q)[0]).toEqual(['BR1', 4, 20, 52, kg(52, KG.BR1)]);
    q.slope('BR1', { pitch: '4/10' });
    expect(q.rows[0]!.run).toBe(+(20 * Math.hypot(1, 0.4)).toFixed(3));
    q.own(q.read.members[0]!, { flat: true });
    q.own(q.read.members[1]!, { rise: 12000 });
    expect([q.rows[0]!.run, q.rows[0]!.sloped]).toEqual([10 + 26, 1]);
  });
  it('지시선의 끝, 두 글로 나눠 적은 부호와 규격, 규격만 적은 글을 잇고, 굽은 보는 호로 잰다. 도면층의 이름을 몰라도 부호 곁의 선을 본다', () => {
    const d = new Steel().layer('A1') as Steel;
    for (const y of [0, 900, 1800, 5000]) d.line(0, y, 6000, y);
    d.say('SB7', 2000, 5550).say('(H-200×100×5.5×8)', 2000, 5200).say('SB7', 3000, 1000).say('C-150×50×20×3.2', 3000, 200);
    // 1,800의 것은 멀리 끌어낸 글이다
    d.say('SB7', 8000, 3000);
    d.layer('지시');
    d.path([7700, 2820], [5000, 1800], [5200, 1800 + 60]);
    d.line(5000, 1800, 5150, 1920);
    (d.layer('A1'), d.arc(-10000, 0, 3000, 0, 90));
    d.say('SB7', -10000 + 3200 * Math.SQRT1_2, 3200 * Math.SQRT1_2, -Math.PI / 4);
    const q = d.open();
    expect([q.layers.filter((l) => l.wall).map((l) => l.key), q.rows.map((r) => [r.name, r.n, r.run]), q.bare.length, faults(q)]).toEqual([['A1'], [['C-150×50×20×3.2', 1, 6], ['SB7', 4, +(18 + 1.5 * Math.PI).toFixed(3)]], 0, []]);
  });
  it('모르는 것은 까닭을 말하고 세지 않는다: 일람표에 없음 · 값이 둘 · 층마다 다름 · 평면과 일람표가 다름 · 사이에 낀 부호 · 한 부재에 둘', () => {
    const d = new Steel().table([['부호', '층', '규격'], ['SG1', '1~2F', 'H-400×200×8×13'], ['SG1', '3F', 'H-300×150×6.5×9'], ['SB1', '', 'H-200×100×5.5×8'], ['SB2', '', 'H-200×100×5.5×8'], ['SB2', '', 'H-250×125×6×9']]);
    ['SG1', 'SB1(H-194×150×6×9)', 'SB2', 'SB9'].forEach((t, i) => (d.line(0, 3000 * i, 6000, 3000 * i), d.say(t, 3000, 3000 * i + 200)));
    (d.line(0, 12000, 6000, 12000), d.line(0, 12500, 6000, 12500), d.say('SB1', 3000, 12250));
    (d.line(0, 15000, 6000, 15000), d.say('SB1', 1000, 15200), d.say('SB2', 5000, 15200));
    const q = d.open();
    expect([faults(q), q.bare.length]).toEqual([['SB1 clash', 'SB1 many', 'SB1 twin', 'SB2 twice', 'SB2 twin', 'SB9 name', 'SG1 floor'], 4]);
    q.set({ floor: 3 });
    expect([q.type('SB9', '모름'), q.type('SB9', 'H-250×125×6×9'), q.rows.map((r) => [r.name, r.spec?.section.key ?? null]), faults(q).includes('SB9 name')]).toEqual([false, true, [['SB2', null], ['SB9', 'H-250×125×6×9'], ['SG1', 'H-300×150×6.5×9']], false]);
  });
  it('글을 적느라 끊은 선은 하나이고, 기둥이 없이 조금 떼어 이어 그린 보는 그 사이의 가운데까지다. 부재를 찾은 부호의 규격을 따로 적은 글은 범례다', () => {
    const d = new Steel();
    // 가운데 2 m를 비우고 글을 적은 6 m짜리, 200씩 떼어 세 칸을 이은 것, 범례
    (d.line(0, 0, 2000, 0), d.line(4000, 0, 6000, 0), d.say('H-200×100×5.5×8', 3000, 0));
    for (const x of [0, 6000, 12000]) (d.line(x + 100, 5000, x + 5900, 5000), d.say('SB1', x + 3000, 5200));
    d.say('SB1 : H-250×125×6×9', 3000, -6000);
    const q = d.open();
    // 17.4 + 사이 둘 0.4
    expect([q.rows.map((r) => [r.name, r.spec!.section.key, r.n, r.run]), q.bare.length, faults(q)]).toEqual([[['H-200×100×5.5×8', 'H-200×100×5.5×8', 1, 6], ['SB1', 'H-250×125×6×9', 3, 17.8]], 0, []]);
  });
  it('인치 도면의 W16×36은 1 ft에 36 lb다. 넣은 표준의 무게와 둘레를 쓴다', () => {
    const d = new Steel(1);
    d.at = { ...d.at, s: 1 / 25.4 };
    (d.line(0, 0, 6096, 0), d.say('W16×36', 3000, 200));
    const q = d.open({ skin: 'all' });
    expect([rows(q)[0], q.total().bald, q.total().short]).toEqual([['W-16×36', 1, 6.096, 6.096, 326.6], true, false]);
    q.give('W-16×36', { kg: 55, skin: 1.4 });
    expect([q.rows[0]!.kg, q.rows[0]!.skin, q.odd().map((o) => (o.off * 100).toFixed(1)), q.total().bald]).toEqual([335.3, 8.53, ['2.7'], false]);
    expect(cfgOf(JSON.parse(JSON.stringify(q.cfg)))).toEqual(q.cfg);
  });
});

it('표를 넣고, 평면을 고치면 옛것이라고 하고, 맞추고, 명령 취소 한 번으로 되돌린다. 내역서에는 규격마다 든다', async () => {
  const d = new Steel().post([0, 0], [6000, 0]).table();
  const beam = d.line(5, 0, 5995, 0);
  d.say('SG1', 3000, 200);
  const q = d.open({ tall: 3000, extra: 3, skin: 'top' });
  const { app, st } = q;
  Object.assign(app, { view: { overlay: {}, requestOverlay() {} } });
  const s = q.sheet((w) => w);
  // SG1: 둘레 2 × 400 + 4 × 200 − 2 × 8 − 윗면 200 = 1.384 m. SC1: 600 + 1,200 − 20 − 300 = 1.48 m
  expect(s.slice(0, 5)).toEqual([
    ['부호', '규격', '개수', '평면의 길이(m)', '참길이(m)', '1 m의 무게(kg)', '무게(kg)', '칠하는 넓이(m²): 윗면을 뺌'],
    ['SG1', 'H-400×200×8×13', '1', '6.000', '6.000', '64.307', '\u2265 385.8', '8.30'],
    ['SC1', 'H-300×300×10×15', '2', '', '6.000', '91.845', '\u2265 551.1', '8.88'],
    ['합계', '', '3', '', '', '', '\u2265 936.9', '17.18'],
    ['이음 \u00b7 볼트 \u00b7 거싯의 몫 3 %', '', '', '', '', '', '\u2265 965.0', ''],
  ]);
  const part = (await partsOf(app, st, 0)).find((p) => p.src === 'steel')!;
  expect([part.takes.map((t) => [t.spec, t.unit, t.qty, t.least, t.had]), part.spot('H-400×200×8×13').handles.includes(beam)]).toEqual([[['H-300×300×10×15', 'kg', 567.633, true, 3], ['H-400×200×8×13', 'kg', 397.374, true, 3], ['', 'm²', 17.18, false, undefined]], true]);
  const n = st.doc.blocks.get('*MODEL_SPACE')!.entities.length;
  expect(await q.insertTable({ ...ctx(), getPoint: async () => ({ point: { x: 0, y: -9000 } }) } as never)).toBe(true);
  // 넣은 표는 일람표가 아니다
  expect([(await lateThings(app, st)).length, q.load() && q.rows.length, q.schedule.list.length]).toEqual([0, 2, 4]);
  const e = st.doc.entityIndex.get(beam)!;
  st.session.commit({ label: 'M', ops: [{ kind: 'modify', block: '*MODEL_SPACE', before: e, after: { ...e, end: { x: 5000, y: 0, z: 0 } } as never }] });
  const late = await lateThings(app, st);
  expect(late.map((x) => x.text)).toEqual(['도면과 다른 철골 물량표']);
  await late[0]!.fix!(ctx());
  expect([(await lateThings(app, st)).length, q.rows[0]!.run, q.read.members[0]!.ends]).toEqual([0, 5, ['post', 'free']]);
  st.session.undo();
  expect([(await lateThings(app, st)).length, st.doc.blocks.get('*MODEL_SPACE')!.entities.length]).toEqual([1, n + 1]);
});

describe('정척에서 자르기(832차)', () => {
  const cut = (list: number[], bar: number, saw = 0, trim = 0, splice = false): unknown[] => ((g) => [g.n, g.sure, g.cuts.map((c) => [c.n, c.list.map((p) => p.long).join('+'), c.left]), g.over.map((p) => p.long), g.joints])(stockOf(list.map((long) => ({ name: 'B', long })), bar, saw, trim, splice));
  it('톱날의 폭과 못 쓰는 끝을 빼고 들어가는 만큼 자르고, 더 적을 수 없을 때만 그렇다고 한다', () => {
    // 3 m 넷은 12 m에 꼭 들지만 톱날이 3 mm면 셋만 든다
    expect([cut([3000, 3000, 3000, 3000], 12_000), cut([3000, 3000, 3000, 3000], 12_000, 3)]).toEqual([[1, true, [[1, '3000+3000+3000+3000', 0]], [], 0], [2, true, [[1, '3000+3000+3000', 2991], [1, '3000', 8997]], [], 0]]);
    // 긴 것부터 꼭 맞게 넣은 어림은 세 가락이고, 뒤지면 두 가락이다: 5 + 3 + 2와 4 + 3 + 3
    expect((cut([5000, 4000, 3000, 3000, 3000, 2000], 10_000) as [number, boolean]).slice(0, 2)).toEqual([2, true]);
    expect(cut([5950.2], 6000, 0, 50)).toEqual([0, true, [], [5951], 0]);
  });
  it('토막이 많아 더 적게 드는지 끝까지 뒤지지 못하면 모른다고 한다. 자르는 법은 그래도 맞다', () => {
    const list = Array.from({ length: 90 }, (_, i) => 1900 + ((i * 7919) % 3989));
    const g = stockOf(list.map((long) => ({ name: 'B', long })), 12_000, 3, 0, false);
    const bars = g.cuts.flatMap((c) => Array.from({ length: c.n }, () => c.list.map((p) => p.long)));
    expect([g.sure, bars.flat().sort((a, b) => a - b), bars.filter((l) => l.reduce((n, x) => n + x, 3 * (l.length - 1)) > 12_000)]).toEqual([false, [...list].sort((a, b) => a - b), []]);
  });
  it('정척보다 긴 것은 따로 말하고, 이어 쓰기를 켤 때만 나눈다', () => {
    expect([cut([14_500, 2000], 6000, 3), cut([14_500, 2000], 6000, 3, 0, true)]).toEqual([[1, true, [[1, '2000', 3997]], [14_500], 0], [3, true, [[2, '6000', 0], [1, '2500+2000', 1494]], [], 2]]);
  });
  it('규격마다 시킬 길이로 세고, 짝과 같은 층의 수와 기운 부재의 참길이를 넣고, 표와 CSV에 적는다', () => {
    const d = new Steel().table();
    d.line(0, 0, 4000, 0);
    d.line(0, 3000, 6000, 3000);
    d.say('BR1', 2000, 200).say('SB1', 3000, 3200);
    const q = d.open({ times: 2 });
    q.slope('BR1', { rise: 3000 });
    expect(q.stocks()).toEqual([]);
    q.set({ stock: cfgOf({ stock: { bar: 12_000, each: { 'L-75×75×9': 10_000, x: 7000 }, saw: 0, trim: 0 } }).stock });
    // 2L × 두 층 = 5 m 넷 → 10 m 두 가락. 6 m 둘 → 12 m 한 가락
    expect(q.stocks().map((x) => [x.section.key, x.got!.bar, x.got!.n, x.got!.sure])).toEqual([['H-200×100×5.5×8', 12_000, 1, true], ['L-75×75×9', 10_000, 2, true]]);
    expect(q.compare('L-75×75×9').map((s) => s.n)).toEqual([4, 4, 4, 2, 2]);
    const sheet = q.sheet((w) => w);
    expect(sheet.slice(sheet.findIndex((r) => r[0] === '정척에서 자르기')).slice(0, 3).map((r) => r.filter(Boolean))).toEqual([['정척에서 자르기', '시킬 길이(mm)', '가락의 수', '산 길이(m)', '산 무게(kg)'], ['H-200×100×5.5×8', '12000', '1', '12.000', '246.0'], ['L-75×75×9', '10000', '2', '20.000', '199.2']]);
    expect(q.csv((w) => w).rows.filter((r) => r[5]?.includes(' + ')).map((r) => r.slice(0, 6))).toEqual([['H-200×100×5.5×8', '12000', '1', '0.0', '', 'SB1 6000 + SB1 6000'], ['L-75×75×9', '10000', '2', '0.0', '', 'BR1 5000 + BR1 5000']]);
  });
});
