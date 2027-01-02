/** 817차: 기초 · 슬래브 물량의 셈(SLABQTY) — 일람표와 평면 읽기, 콘크리트 · 거푸집 · 철근 · 버림콘크리트. 답은 손셈이다 */
import { describe, expect, it } from 'vitest';
import { partsOf } from '../src/app/bill';
import { type SlabQty as Slabs, SlabQty } from '../src/app/slab';
import { cfgOf, readTableMark, tableMark } from '../src/edit/slab/mark';
import { axesOf, barsIn, cageIn, cageText, familyOf, markKey, numbersIn, pileIn, planBase, roundIn, saysOf } from '../src/edit/slab/words';
import { PlanDoc, planApp } from './plansheet';

/** 글은 칸의 가운데. 「|2」로 끝나면 두 칸을 합친 것 */
function cells(d: PlanDoc, rows: string[][], y: number): void {
  const [w, h] = [3000, 700];
  rows.forEach((row, i) => {
    let at = 0;
    for (const c of row) {
      const [t, n] = c.split('|') as [string, string?];
      const wide = w * Number(n ?? 1);
      d.rect([at, y - (i + 1) * h, at + wide, y - i * h]);
      if (t) d.text(t, at + wide / 2, y - (i + 0.5) * h, { h: 200, align: 1 });
      at += wide;
    }
  });
}
const FOOT = [['부호', '크기(BxL)', '두께', '하부근|2'], ['', '', '', '단변', '장변'], ['F1', '2000x2000', '500', 'D16@200', 'D16@200'], ['F2', '1500x2400', '400', '9-D16', 'D16@200'], ['WF1', '600', '300', 'D13@200', '3-D13'], ['MF1', '', '600', 'D19@200', 'D19@200'], ['MF2', '', '900', 'D19@200', 'D19@200']];
const SLAB = [['부호', '두께', '방향', '상부근|2', '하부근'], ['', '', '', '단부', '중앙', ''], ['S1', '150', '단변', 'D10@150', 'D10@300', 'D10@200'], ['', '', '장변', 'D10@200', 'D10@200', 'D10@200'], ['S2', '200', '양방향', 'D13@200|2', 'D13@200']];
function plan(table: string[][], draw: (d: PlanDoc) => void, cfg: object = {}): Slabs {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  cells(d, table, -20000);
  draw(d);
  const { st, app } = planApp(d);
  const q = new SlabQty(app, st);
  Object.assign(q.cfg, cfg);
  q.load();
  return q;
}
const rows = (q: Slabs): unknown[] => q.rows.map((r) => [r.name || r.kind, r.size, r.n, r.area, r.concrete, r.form]);
const why = (q: Slabs): string[] => q.faults.map((f) => `${f.name} ${f.why} ${f.was}`.trim()).sort();
const mark = (d: PlanDoc, ...l: [string, number, number][]): void => {
  d.layer('부호');
  for (const [t, x, y] of l) d.text(t, x, y, { h: 250 });
};
/** 바깥이 10,600 × 6,400이고 폭 400인 보로 두른 두 칸: 4,600 × 5,600과 4,800 × 5,600 */
const beams = (d: PlanDoc): void => {
  d.layer('보');
  for (const b of [[-200, -200, 10400, 6200], [200, 200, 4800, 5800], [5200, 200, 10000, 5800]] as [number, number, number, number][]) d.rect(b);
};

describe('글', () => {
  it('부호 · 두께 · 크기 · 배근 · 머리글을 읽고, 모르는 글이 섞이면 읽지 않는다', () => {
    expect(['F1', 'WF2A', 'MF1', 'FS1', 'MAT1', 'S1', '2S1', 'CS3', '1F', 'B1F', 'FB1', 'D16', 'SUS304'].map(familyOf)).toEqual(['foot', 'foot', 'foot', 'foot', 'foot', 'slab', 'slab', 'slab', null, null, null, null, null]);
    expect([markKey('F - 1'), planBase('S-1 (T=180)'), planBase('S2\nTHK.200'), planBase('MF1 600T'), planBase('S1 상세')?.t, planBase('G1')]).toEqual(['F1', { name: 'S1', family: 'slab', t: 180 }, { name: 'S2', family: 'slab', t: 200 }, { name: 'MF1', family: 'foot', t: 600 }, null, null]);
    expect([axesOf('크기(BxLxH)'), axesOf('폭 × 두께'), axesOf('크기'), numbersIn('B2,000×L2,400×H500')?.v, numbersIn("6'-0\" x 1'-6\"")?.v.map(Math.round), numbersIn('참조')]).toEqual([['b', 'l', 't'], ['b', 't'], null, [2000, 2400, 500], [1829, 457], null]);
    expect(['HD13@200', '12-D16', 'D13+D10@200', 'D10@100/200', 'D16'].map((t) => barsIn(t)?.bars.map((b) => [b.d, b.gap, b.n]) ?? null)).toEqual([[[13, 200, 1]], [[16, null, 12]], [[13, 400, 1], [10, 400, 1]], null, null]);
    expect(['단변 상부근(단부)', '상하부근', '비고', '150', 'T(mm)', 'X방향'].map((t) => [...saysOf(t)].sort().join())).toEqual(['bar,end,short,top', 'bar,bottom,top', 'skip', '', 't', 'x'].map((x) => x.replace('bar,', '')));
  });
  it('넣은 표에 적은 값은 읽을 때 한계 안의 것만 남는다', () => {
    const c = cfgOf({ lean: 100, times: 2.5, zone: 80, bare: 'one', layers: ['보', 3], area: [0, 0, 1] });
    expect([c.lean, c.times, c.zone, c.bare, c.layers, c.area]).toEqual([100, 1, 25, 'one', ['보'], null]);
    expect(readTableMark({ xdata: [tableMark(c)] } as never)).toEqual(c);
  });
});

describe('둥근 기초와 말뚝(819차)', () => {
  const disc = (d: PlanDoc, layer: string, ...l: [number, number, number][]): void => void (d.layer(layer), l.forEach(([x, y, r]) => d.add({ type: 'CIRCLE', center: { x, y, z: 0 }, radius: r })));
  const PILES = [['부호', '말뚝 지름', '두께', '길이', '비고'], ['P1', '\u00d8500', '80', '15m', 'PHC A종'], ['P2', '\u00d81000', '', '18000', '현장타설'], ['P3', '\u00d8800', '', '', '현장타설'], ['P4', '\u00d8400', '', '12', '']];
  it('일람표의 칸: 배근의 지름과 가르고, 지름 · 두께 · 길이 · 만드는 법을 읽는다', () => {
    expect(['\u00d81500', '\u03c61500x600', 'D=1200', "\u00d85'-0\"", '\u03c613', 'D16', '\u03c613@200'].map((t) => roundIn(t)?.v.map(Math.round) ?? null)).toEqual([[1500], [1500, 600], [1200], [1524], null, null, null]);
    const [size, long] = [new Set(['size'] as const), new Set(['l'] as const)];
    expect([pileIn('PHC-A \u00d8500x80tx15m', size, []), pileIn('RCD \u00d81200', size, []), pileIn('D600 L=21000', size, []), pileIn('15', long, ['길이(m)']), pileIn('450', long, ['길이'])]).toEqual([{ cast: false, dia: 500, wall: 80, long: 15000 }, { cast: true, dia: 1200 }, { dia: 600, long: 21000 }, { long: 15000 }, 'unread']);
  });
  it('둥근 기초는 참 동그라미의 넓이와 둘레로 세고, 크기가 다른 동그라미의 부호는 세지 않는다', () => {
    const q = plan([['부호', '크기', '두께', '하부근'], ['F1', '\u00d81500', '600', 'D16@200'], ['F2', '\u00d82000', '700', 'D16@200']], (d) => (disc(d, '기초', [0, 0, 750], [5000, 0, 750], [9000, 0, 1000], [14000, 0, 900], [0, 0, 250]), mark(d, ['F1', -200, 400], ['F1', 4800, 400], ['F2', 8800, 400], ['F2', 13800, 400])));
    // 1.5²π/4 × 0.6 둘, 1.5π × 0.6 둘
    expect([rows(q), why(q)]).toEqual([[['F1', '\u03c61500\u00d7600', 2, 3.534, 2.121, 5.65], ['F2', '\u03c62000\u00d7700', 1, 3.142, 2.199, 4.4]], ['F2 sizes \u03c61800']]);
    // 1340을 200으로 7칸, 여덟 가닥: 현의 합 9.405 m에서 피복 1.28 m, 두 방향, 1.56 kg/m, 기초 둘
    expect(Math.abs(q.rows[0]!.kg! - 2 * 2 * 8.1249 * 1.56)).toBeLessThan(0.05);
  });
  it('말뚝은 개수와 길이로, 현장타설만 콘크리트로 센다. 길이를 모르면 비우고, 어느 말뚝인지 모르는 동그라미는 말한다', () => {
    const q = plan(PILES, (d) => {
      disc(d, '말뚝', [0, 0, 250], [0, 0, 170], [2000, 0, 250], [4000, 0, 250], [0, 4000, 500], [4000, 4000, 400]);
      disc(d, '가구', [8000, 0, 250], [8000, 4000, 200]);
      disc(d, '기둥', [12000, 0, 250]);
      mark(d, ['P1', 100, 300], ['P2', 100, 4600], ['P3', 4100, 4500], ['P9', 2000, 300]);
    });
    expect([rows(q), why(q), q.loose.length, q.unused]).toEqual([[['P1', '\u03c6500\u00d780 L=15000', 3, 0, 0, 0], ['P2', '\u03c61000 L=18000', 1, 0, 14.137, 0], ['P3', '\u03c6800', 1, 0, 0, 0]], ['P9 none'], 2, ['P4']]);
    const s = q.sheet((w) => w);
    expect([s[1], s[3]!.slice(4), s.find((r) => r[0]!.startsWith('합계'))![4], s.filter((r) => r[0]!.startsWith('말뚝')).map((r) => r[1])]).toEqual([['P1', '\u03c6500\u00d780 L=15000', '3', '', '', '', ''], ['?', '', '?'], '\u2265 14.137', ['45.00', '18.00', '?']]);
  });
  it('내역서에는 말뚝의 길이가 한 품목으로, 콘크리트는 현장타설만 들어간다. 길이를 모르면 비운다', async () => {
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    cells(d, PILES, -20000);
    disc(d, '말뚝', [0, 0, 250], [0, 4000, 500], [4000, 4000, 400]);
    mark(d, ['P1', 100, 300], ['P2', 100, 4600], ['P3', 4100, 4500]);
    const { st, app } = planApp(d);
    Object.assign(app, { ensureScene: async () => {} });
    const parts = await partsOf(app, st, 0);
    expect(parts.find((p) => p.src === 'slab')!.takes.map((t) => [t.name, t.spec, t.unit, t.qty])).toEqual([['말뚝', '\u03c6500\u00d780 L=15000', 'm', 15], ['말뚝', '\u03c61000 L=18000', 'm', 18], ['콘크리트', '말뚝', 'm³', 14.137], ['철근', '?', 'kg', null], ['말뚝', '\u03c6800', 'm', null], ['콘크리트', '말뚝', 'm³', null], ['철근', '?', 'kg', null]]);
  });
  it('말뚝의 철근: 주근은 정착까지, 띠철근과 나선은 두 피복 사이를 감는다. 길이나 한쪽 배근이 없으면 까닭과 함께 비운다(821차)', () => {
    const said = (t: string, ...heads: string[]): string | null => ((c) => (c && c !== 'unread' ? cageText(c) : c))(cageIn(t, heads));
    expect([said('16-HD25', '주근'), said('D13@150', '나선철근'), said('주근 8-D22+4-D19 / HOOP D10@200'), said('MAIN 8-D22\nSPIRAL D10@100', '배근'), said('16-D25 (상부 10m)'), said('8-D19', '두부보강'), said('D13@200', '띠철근/나선'), said('PHC-A \u00d8500x80t'), said('D600'), said('@2000')]).toEqual(['16-HD25', 'D13@150 S', '8-D22 4-D19 D10@200', '8-D22 D10@100 S', 'unread', 'unread', 'unread', null, null, null]);
    // 두께의 칸이 없는 표
    const table = [['부호', '말뚝 지름', '길이', '주근', '띠철근', '비고'], ['P1', '\u00d81000', '18000', '12-D25', 'D13@200', '현장타설'], ['P2', '\u00d8800', '12000', '10-D22', 'SPIRAL D10@150', '현장타설'], ['P3', '\u00d8600', '', '8-D19', 'D10@200', '현장타설'], ['P4', '\u00d8500', '15000', '8-D19', '', 'PHC'], ['P5', '\u00d8400', '9000', '8-D19', '', '현장타설']];
    const q = plan(table, (d) => table.slice(1).forEach(([name, dia], i) => (disc(d, '말뚝', [5000 * i, 0, Number(dia!.slice(1)) / 2]), mark(d, [name!, 5000 * i + 100, 700]))));
    // P1: 18.92 m를 한 번 이은 20.17 m 열둘, 2.8989 m 띠철근 91. P2: 13.9 m 열, 165.18 m를 열네 번 이은 172.18 m 한 가닥
    expect(q.rows.map((r) => [r.name, r.kg === null ? r.why : Math.round(r.kg)])).toEqual([['P1', Math.round(12 * 20.17 * 3.98 + 91 * 2.89894 * 0.995)], ['P2', Math.round(139 * 3.04 + 172.178 * 0.56)], ['P3', 'long'], ['P4', 'made'], ['P5', 'half']]);
    expect(q.csv((w) => w).rows.filter((r) => /주근|띠철근|나선/.test(r[1]!)).map((r) => [r[0], r[1], r[3], r[4]])).toEqual([['P1', '주근 D25', '12', '18920'], ['P1', '띠철근 D13', '91', '2899'], ['P2', '주근 D22', '10', '12800'], ['P2', '나선철근 D10', '1', '165178']]);
  });
  it('말뚝의 일람표가 없으면 P1은 다른 것의 부호다', () => {
    expect(why(plan(FOOT, (d) => (d.layer('기초'), d.rect([0, 0, 2000, 2000]), mark(d, ['F1', 300, 300], ['P1', 300, 900]))))).toEqual([]);
  });
});

describe('기초', () => {
  it('독립기초의 콘크리트와 옆의 거푸집과 철근, 내민 버림콘크리트. 속의 기둥은 기초가 아니다', () => {
    const q = plan(FOOT, (d) => (d.layer('기초'), d.rect([0, 0, 2000, 2000]), d.rect([5000, 0, 6500, 2400]), d.rect([750, 750, 1250, 1250]), mark(d, ['F1', 300, 300], ['F2', 5200, 300])), { lean: 60 });
    // 버림: 2.2 × 2.2 + 1.7 × 2.6
    expect(rows(q)).toEqual([['F1', '2000\u00d72000\u00d7500', 1, 4, 2, 4], ['F2', '1500\u00d72400\u00d7400', 1, 3.6, 1.44, 3.12], ['lean', '60', 2, 9.26, 0.556, 0]]);
    // 합계는 버림콘크리트를 뺀 것이고 그렇게 적는다
    expect(q.sheet((w) => w).find((r) => r[0]!.startsWith('합계'))).toEqual(['합계 (버림콘크리트와 잡석 제외)', '', '', '', '3.440', '7.12', '109.92']);
    // F1: 1840을 200으로 10칸, 11가닥 × 두 방향 × 1.84 m × 1.56. F2: 9 × 1.34 + 8 × 2.24
    expect([q.rows[0]!.kg, q.rows[1]!.kg, why(q), q.unused, +q.total().concrete.toFixed(3)]).toEqual([63.15, 46.77, [], ['MF1', 'MF2', 'WF1'], 3.44]);
  });
  it('겹친 데는 두꺼운 기초가, 줄기초가 만나는 귀는 하나가 갖는다', () => {
    const two = plan(FOOT, (d) => (d.layer('기초'), d.rect([0, 0, 2000, 2000]), d.rect([1500, 0, 3000, 2400]), mark(d, ['F1', 300, 300], ['F2', 2300, 300])));
    expect(rows(two)).toEqual([['F1', '2000\u00d72000\u00d7500', 1, 4, 2, 3], ['F2', '1500\u00d72400\u00d7400', 1, 2.6, 1.04, 2.12]]);
    // 귀 넷과 T 둘이 있는 줄기초: 겉 9 × 6에서 두 칸 3.6 × 4.8을 뺀 넓이, 둘레 30 + 33.6에 0.3을 곱한 옆
    const net = plan(FOOT, (d) => (d.layer('기초'), d.rect([0, 0, 9000, 6000]), d.rect([600, 600, 4200, 5400]), d.rect([4800, 600, 8400, 5400]), mark(d, ['WF1', 2000, 800], ['WF1', 2000, 5000], ['WF1', 200, 3000], ['WF1', 4600, 3000], ['WF1', 8600, 3000])));
    expect([rows(net), why(net)]).toEqual([[['WF1', '600\u00d7300', 5, 19.44, 5.832, 19.08]], []]);
  });
  it('부호가 한 기초의 안에만 있으면 글의 끝이 옆 기초의 테두리에 닿아도 그 기초의 것이다(835차)', () => {
    // 맞닿은 F1(2,000 × 2,000) 둘. 왼쪽 것의 부호는 오른쪽 끝에 붙어 글의 상자가 경계에 닿는다: 전에는 둘 다 어느 기초의 부호인지 모른다고 하고 세지 않았다
    const q = plan(FOOT, (d) => {
      d.layer('S-FOOT').rect([0, 0, 2000, 2000]);
      d.rect([2000, 0, 4000, 2000]);
      mark(d, ['F1', 1700, 300], ['F1', 3000, 300]);
    });
    expect([rows(q).filter((r) => (r as string[])[0] === 'F1').map((r) => (r as number[]).slice(2, 5)), why(q)]).toEqual([[[2, 8, 4]], []]);
  });
  it('독립기초의 옆이 줄기초의 변과 꼭 한 줄이어도 줄기초를 끝까지 읽고, 맞닿은 옆에는 거푸집이 없다(825차)', () => {
    // WF1은 x 0 ~ 6,000의 가로 줄. F1(2,000 × 2,000)이 그 위에 맞닿아 있고 줄기초의 왼쪽 끝보다 500 튀어나온다: 함께 쓰는 변은 기초의 것 하나뿐이다
    const beside = (from: number, at: number) => plan(FOOT, (d) => (d.layer('기초'), d.rect([from, 600, from + 2000, 2600]), d.path([Math.max(0, from), 600], [0, 600], [0, 0], [6000, 0], [6000, 600], [from + 2000, 600]), mark(d, ['F1', from + 300, 2300], ['WF1', at, -250])));
    // 옆과 끝 13.2 m에서 맞닿은 만큼(1.5 m · 2 m)을 뺀 것에 0.3을 곱한다. F1은 8 m × 0.5에서 같은 만큼 × 0.3을 뺀다
    for (const [from, met] of [[-500, 1.5], [2000, 2]] as const) for (const at of [4500, 3000]) expect([from, at, rows(beside(from, at)), why(beside(from, at))]).toEqual([from, at, [['F1', '2000\u00d72000\u00d7500', 1, 4, 2, +(4 - met * 0.3).toFixed(2)], ['WF1', '600\u00d7300', 1, 3.6, 1.08, +((13.2 - met) * 0.3).toFixed(2)]], []]);
  });
  it('독립기초가 줄기초의 끝을 일부만 막으면 거기 닿은 주근만 정착한다(834차)', () => {
    // WF1(폭 600, 길이 방향 3-D13)은 x 0 ~ 6,000. 가닥은 y 80 · 300 · 520. F1이 오른쪽 끝의 y 200부터를 막으면 맨 아래 가닥의 끝은 드러난다: 정착 40 × 13 대신 피복 80을 뺀다
    const run = (y: number): number => plan(FOOT, (d) => (d.layer('기초'), d.rect([6000, y, 8000, y + 2000]), d.path([6000, 0], [0, 0], [0, 600], [6000, 600]), d.path([6000, 0], [6000, Math.min(600, Math.max(0, y))]), mark(d, ['F1', 6300, y + 1700], ['WF1', 2000, 800]))).rows.find((r) => r.name === 'WF1')!.steel.find((x) => x.d === 13)!.run;
    expect(+(run(-700) - run(200)).toFixed(3)).toBe(0.6);
  });
  it('독립기초에 맞닿은 줄기초를, 폭이 같은 기둥 · 기초가 일부만 막은 끝 · 기초를 지나 이어지는 귀에서도 한 번만 센다(828차)', () => {
    const more = [...FOOT, ['WF2', '1000', '300', 'D13@200', '3-D13'], ['WF3', '600', '400', 'D13@200', '3-D13']];
    const at = (turn: number, draw: (d: PlanDoc) => void) => plan(more, (d) => ((d.at = { ...d.at, turn }), d.layer('기초'), draw(d)));
    const short = (q: Slabs): unknown[] => q.rows.map((r) => [r.name, r.n, r.area, r.form]);
    // WF1(폭 600)이 WF2(폭 1,000)의 위로 3 m. 왼쪽 변은 F1의 옆과 한 줄이고, WF2 안에 폭이 WF1과 같은 기둥이 있다
    const post = at(0, (d) => (d.rect([-2000, -500, 0, 1500]), d.path([0, 1500], [0, 4000], [600, 4000], [600, 1000], [5000, 1000], [5000, 0], [0, 0]), d.layer('기둥').rect([0, 200, 600, 800]), mark(d, ['F1', -1700, 1200], ['WF1', 900, 2600], ['WF2', 2800, 1250])));
    expect([short(post), why(post)]).toEqual([[['F1', 1, 4, 3.55], ['WF1', 1, 1.8, 1.83], ['WF2', 1, 5, 3.12]], []]);
    // 줄기초의 왼쪽 끝 600 가운데 300만 F1이 막는다: 나머지 300에는 거푸집이 든다. 돌려도 넓이가 같다
    for (const turn of [0, 0.3, -0.56, Math.PI / 2]) expect([turn, short(at(turn, (d) => (d.rect([-2000, 300, 0, 2300]), d.path([0, 300], [0, 0], [4000, 0], [4000, 600], [0, 600]), mark(d, ['F1', -1700, 2000], ['WF1', 1800, -250]))))]).toEqual([turn, [['F1', 1, 4, 3.91], ['WF1', 1, 2.4, 2.67]]]);
    // WF1은 F1을 지나 오른쪽으로 이어진다. 위에서 내려온 WF3이 더 두꺼워도 귀는 지나가는 WF1의 것이다
    const pass = at(0, (d) => (d.rect([4000, -700, 6000, 1300]), d.path([4000, 0], [0, 0], [0, 600], [3400, 600], [3400, 3600], [4000, 3600], [4000, 1300]), d.path([6000, 0], [9000, 0], [9000, 600], [6000, 600]), mark(d, ['F1', 5000, 1000], ['WF1', 1500, -250], ['WF1', 7400, -250], ['WF3', 2950, 2200])));
    expect([short(pass).map((r) => (r as unknown[]).slice(0, 3)), why(pass)]).toEqual([[['F1', 1, 4], ['WF1', 2, 4.2], ['WF3', 1, 1.8]], []]);
  });
  it('줄기초의 한쪽 변이 거의 온전히 독립기초의 옆뿐이어도 읽고, 끝과 한 줄인 기초의 변을 받침으로 보지 않는다(830차)', () => {
    // 길이 2,100(사이 100)이나 2,000(사이 없음)인 줄기초의 위는 F1의 밑변이고, 오른쪽 끝은 다른 F1이 막는다. 왼쪽 끝은 드러나 있다
    const q = (gap: number): Slabs => plan(FOOT, (d) => {
      const end = 2000 + gap;
      d.layer('기초').path([0, 600], [0, 0], [end, 0]);
      if (gap) d.line(2000, 600, end, 600);
      d.rect([0, 600, 2000, 2600]);
      d.rect([end, -700, end + 2000, 1300]);
      mark(d, ['F1', 300, 2300], ['F1', end + 400, 1000], ['WF1', 900, 830]);
    });
    const short = (s: Slabs): unknown[] => s.rows.map((r) => [r.name, r.n, r.area, r.form]);
    expect([100, 0].map((g) => ((s) => [short(s), why(s)])(q(g)))).toEqual([[[['F1', 2, 8, 7.22], ['WF1', 1, 1.26, 0.84]], []], [[['F1', 2, 8, 6.52], ['WF1', 1, 1.2, 0.78]], []]]);
  });
  it('온통기초의 두꺼운 데는 제 두께로, 집수정(X)은 빼고 그 옆을 더한다. 터파기의 바닥은 합친 테두리다', () => {
    const q = plan(FOOT, (d) => {
      d.layer('기초').rect([0, 0, 12000, 8000]);
      d.rect([3000, 2000, 6000, 5000]);
      d.rect([9000, 1000, 10500, 2500]);
      d.line(9000, 1000, 10500, 2500);
      d.line(9000, 2500, 10500, 1000);
      mark(d, ['MF1', 1000, 1000], ['MF2', 3300, 2300]);
    }, { room: 500 });
    expect(rows(q)).toEqual([['MF1', '600', 1, 84.75, 50.85, 27.6], ['MF2', '900', 1, 9, 8.1, 3.6]]);
    expect([q.pit().rings.map((r) => r.length), +q.pit().area.toFixed(3), q.drawPit({ group: 1 } as never)]).toEqual([[4], 117, 1]);
  });
  it('크기가 다르거나 두께를 모르거나 일람표에 없는 부호는 까닭을 말하고 세지 않는다', () => {
    const q = plan([['부호', '크기', '두께', '배근'], ['F1', '2000x2000', '500', 'D16@200'], ['F2', '1500x1500', '-', 'D16@200'], ['F3', '1200x1200', '400', 'D16@200']], (d) => (d.layer('기초'), d.rect([0, 0, 2200, 2000]), d.rect([4000, 0, 5500, 1500]), d.rect([8000, 0, 9200, 1200]), mark(d, ['F1', 300, 300], ['F2', 4200, 300], ['F3', 8100, 300], ['F9', 12000, 300])));
    expect([why(q), rows(q).length, q.rows[0]!.why]).toEqual([['F1 sizes 2200\u00d72000', 'F2 thick', 'F9 none'], 1, 'layer']);
  });
});

describe('슬래브', () => {
  it('보의 안쪽 면까지의 넓이에서 뚫린 데를 빼고 그 옆을 거푸집에 더한다. 철근은 놓인 자리마다 잰다', () => {
    const q = plan(SLAB, (d) => {
      beams(d);
      // 고르지 않은 도면층에 X만 그린 것
      d.layer('A-ETC');
      d.line(5200, 200, 6200, 1400);
      d.line(5200, 1400, 6200, 200);
      mark(d, ['S1', 2000, 3000], ['S2', 8000, 3000]);
    });
    expect([rows(q), why(q), q.bare, q.opens.map((o) => o.area)]).toEqual([[['S1', '150', 1, 25.76, 3.864, 25.76], ['S2', '200', 1, 25.68, 5.136, 26.12]], [], [], [1.2]]);
    // S1의 하부근: 단변 5500 / 200 → 29가닥 × (4600 + 800), 상부근: 지나가는 20가닥과 단부에만 더 있는 18가닥의 두 끝(1150 + 550)
    expect(q.rows[0]!.runs.filter((r) => r.dir === 'short').map((r) => [r.layer, r.n, Math.round(r.long)])).toEqual([['bottom', 29, 5400], ['top', 20, 5400], ['top', 36, 1700]]);
  });
  it('발코니의 드러난 끝을 더하고, 부호가 없는 칸 · 닫히지 않은 칸 · 한 칸의 두 부호는 세지 않고 말한다', () => {
    const q = plan(SLAB, (d) => {
      beams(d);
      d.layer('슬래브').path([0, 6200], [0, 7400], [10000, 7400], [10000, 6200]);
      mark(d, ['S1', 1000, 3000], ['S2', 3000, 3000], ['S2', 5000, 6800], ['S1', 20000, 3000]);
    });
    expect([rows(q), why(q), q.bare.map((b) => b.area)]).toEqual([[['S2', '200', 1, 12, 2.4, 14.48]], ['S1 leak', 'S1 twin', 'S2 twin'], [26.88]]);
  });
  it('겹친 두께를 보가 갖든 슬래브가 갖든 한 층의 콘크리트와 거푸집의 합이 같다', () => {
    const got = (['beam', 'slab'] as const).map((first) => {
      const q = plan(SLAB, (d) => {
        cells(d, [['부호', '크기', '상부근', '하부근', '늑근'], ['G1', '400x700', '4-D22', '4-D22', 'D10@200']], -30000);
        cells(d, [['부호', '크기', '주근', '띠철근'], ['C1', '500x500', '12-D22', 'D10@300']], -40000);
        for (const [x, y] of [[0, 0], [6000, 0], [6000, 5000], [0, 5000]] as const) (d.layer('기둥').rect([x - 250, y - 250, x + 250, y + 250]), mark(d, ['C1', x + 400, y + 350]));
        d.layer('보');
        for (const y of [0, 5000]) for (const k of [-200, 200]) d.line(250, y + k, 5750, y + k);
        for (const x of [0, 6000]) for (const k of [-200, 200]) d.line(x + k, 250, x + k, 4750);
        mark(d, ['G1', 2000, 300], ['G1', 2000, 4450], ['S1', 3000, 2500]);
        for (const x of [500, 5500]) d.add({ type: 'TEXT', insert: { x, y: 1500, z: 0 }, halign: 0, valign: 0, height: 250, text: 'G1', rotation: Math.PI / 2, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0 });
      });
      q.frame.set({ tall: 3000, slab: 150, first });
      if (q.late) q.load();
      const { concrete, form } = q.floor()!.all;
      return [concrete.toFixed(2), form.toFixed(1), q.rows.map((r) => r.kind).join(), q.apart.slab];
    });
    expect(got).toEqual([['12.46', '80.5', 'slab', null], ['12.46', '80.5', 'slab,over', null]]);
  });
});
