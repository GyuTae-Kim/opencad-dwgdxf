/** 815차: 보 · 기둥 물량의 셈(FRAMEQTY) — 일람표와 구조 평면 읽기, 콘크리트 · 거푸집 · 철근. 답은 손셈이다 */
import { describe, expect, it } from 'vitest';
import { FrameQty } from '../src/app/frame';
import { FIRST_OPTS, beamBars, columnBars } from '../src/edit/frame/calc';
import type { Entry } from '../src/edit/frame/schedule';
import { barsOf, barsText, floorsOf, kindOf, markCell, partOf, planMark, roleOf, sizeOf, tieOf } from '../src/edit/frame/words';
import { boxGap } from '../src/edit/runs/plane';
import { PlanDoc, planApp } from './plansheet';

/** 글은 칸의 가운데. 「|2」로 끝나면 두 칸을 합친 것 */
function cells(d: PlanDoc, rows: string[][], x: number, y: number): void {
  const [w, h] = [3000, 700];
  rows.forEach((row, i) => {
    let at = x;
    for (const c of row) {
      const [t, n] = c.split('|') as [string, string?];
      const wide = w * Number(n ?? 1);
      d.rect([at, y - (i + 1) * h, at + wide, y - i * h]);
      if (t) d.text(t, at + wide / 2, y - (i + 0.5) * h, { h: 200, align: 1 });
      at += wide;
    }
  });
}
const BEAMS = [['부호', 'G1|2', 'B1|2'], ['위치', '단부', '중앙', '단부', '중앙'], ['크기', '400x700|2', '300x500|2'], ['상부근', '5-D22', '3-D22', '3-D19', '2-D19'], ['하부근', '3-D22', '5-D22', '2-D19', '4-D19'], ['늑근', 'D10@150', 'D10@250', 'D10@200|2']];
const COLUMNS = [['부호', '크기', '주근', '띠철근'], ['C1', '500x500', '12-D22', 'D10@300']];
function plan(fill: (d: PlanDoc) => void, beams = BEAMS): FrameQty {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  fill(d);
  cells(d, beams, 0, -20000);
  cells(d, COLUMNS, 0, -30000);
  const { st, app } = planApp(d);
  const q = new FrameQty(app, st);
  Object.assign(q.cfg, { tall: 3300, slab: 150 });
  q.load();
  return q;
}
const column = (d: PlanDoc, x: number, y: number): void => {
  d.rect([x - 250, y - 250, x + 250, y + 250]);
  d.text('C1', x + 520, y + 480, { h: 250, align: 1 });
};
/** 두 줄과, 가운데에서 k만큼의 자리 위에 적은 부호 */
const beam = (d: PlanDoc, x0: number, y0: number, x1: number, y1: number, b: number, name = '', k = 0.3): void => {
  const l = Math.hypot(x1 - x0, y1 - y0);
  const [ux, uy] = [(x1 - x0) / l, (y1 - y0) / l];
  for (const s of [-b / 2, b / 2]) d.line(x0 - uy * s, y0 + ux * s, x1 - uy * s, y1 + ux * s);
  const was = d.at;
  d.at = { x: x0 + (x1 - x0) * k - uy * (b / 2 + 200), y: y0 + (y1 - y0) * k + ux * (b / 2 + 200), s: 1, turn: Math.atan2(uy, ux) };
  if (name) d.text(name, 0, 0, { h: 250, align: 1 });
  d.at = was;
};
const why = (q: FrameQty): string[] => q.faults.map((f) => `${f.name} ${f.why} ${f.was}`.trim()).sort();

describe('글', () => {
  it('부호 · 단면 · 주근 · 늑근 · 층을 읽고, 모르는 글이 섞이면 읽지 않는다', () => {
    expect(['G1', '2G1', 'RB3A', 'C12', 'G1-1', 'B1F', 'X1', 'D13', 'G'].map(kindOf)).toEqual(['beam', 'beam', 'beam', 'column', 'beam', null, null, null, null]);
    expect(planMark('G1 (400x700)')).toEqual({ name: 'G1', kind: 'beam', rest: '400x700)' });
    expect([markCell('2~5G1'), markCell('B1, B2'), markCell('비고')].map((m) => m && [m.names.map((x) => x.name), m.span])).toEqual([[['G1'], [2, 5]], [['B1', 'B2'], null], null]);
    expect([sizeOf('400 X 700'), sizeOf('45x100'), sizeOf('16x24', true), sizeOf('700x400', false, true), sizeOf('D600'), sizeOf('4-D22')]).toEqual([{ b: 400, d: 700 }, { b: 450, d: 1000 }, { b: 16 * 25.4, d: 24 * 25.4 }, { b: 400, d: 700 }, { dia: 600 }, null]);
    expect(['4-D22', '4/2-HD25', '3-D25+2-D22', '3-D25\n2-D25', '4-D22 외 2', 'D22'].map((t) => ((b) => b && barsText(b))(barsOf(t)))).toEqual(['4-D22', '6-HD25', '3-D25+2-D22', '5-D25', null, null]);
    expect(['D10@200', '3-D10@150', 'D10@100/200'].map((t) => ((x) => x && [x.legs, x.d, x.gap])(tieOf(t)))).toEqual([[2, 10, 200], [3, 10, 150], null]);
    expect([floorsOf('1~3F'), floorsOf('지하2층'), floorsOf('4~RF'), floorsOf('전층'), floorsOf('12'), floorsOf('12', true)]).toEqual([[[1, 3]], [[-2, -2]], [[4, 99]], 'all', null, [[12, 12]]]);
    // 「전단면」은 단면이 아니라 어디인지다
    expect([roleOf('전단면'), partOf('전단면'), roleOf('상부근(단부)'), partOf('상부근(단부)')]).toEqual([null, 'all', 'top', 'end']);
  });
  it('글 상자의 변과 꼭 한 줄에 놓였지만 떨어진 선은 닿은 것이 아니다', () => {
    const ring = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 0, y: 2 }];
    expect([boxGap(ring, { x: 4, y: 10 }, { x: 4, y: 20 }), boxGap(ring, { x: 9, y: 2 }, { x: 9, y: 2 }), boxGap(ring, { x: 4, y: 1 }, { x: 4, y: 9 })]).toEqual([8, 5, 0]);
  });
});

describe('평면과 일람표', () => {
  it('단부와 중앙이 갈린 일람표와 평면에서 개수 · 길이 · 콘크리트 · 거푸집 · 철근을 낸다', () => {
    // 7 m × 6 m 한 칸. 큰 보 넷 가운데 위아래 둘만 부호가 있고, 가운데에 작은 보 하나
    const q = plan((d) => {
      for (const x of [0, 7000]) for (const y of [0, 6000]) column(d, x, y);
      for (const y of [0, 6000]) beam(d, 250, y, 6750, y, 400, 'G1');
      for (const x of [0, 7000]) beam(d, x, 250, x, 5750, 400);
      beam(d, 3500, 200, 3500, 5800, 300, 'B1');
    });
    expect([why(q), q.plan!.gaps.length]).toEqual([[], 2]);
    // G1: 6.5 × 0.4 × 0.7 둘. 거푸집 하나 = 밑 2.6 + 바깥 옆 6.5 × 0.7 + 안쪽 옆 (6.5 − 0.3) × 0.55 + 작은 보 밑에 남은 0.3 × 0.2
    const g = 2.6 + 4.55 + 6.2 * 0.55 + 0.06;
    // 기둥: 층고 3.3 × 0.25. 둘레 2.0 × 3.3에서 큰 보가 닿은 0.4 × 0.7과, 칸 안쪽의 모서리 0.05 + 0.25에 닿은 슬래브 0.15
    expect(q.rows.map((r) => [r.name, r.n, r.run, r.concrete])).toEqual([['B1', 1, 5.6, 0.84], ['G1', 2, 13, 3.64], ['C1', 4, 13.2, 3.3]]);
    expect(q.rows[1]!.form).toBeCloseTo(2 * g, 2);
    expect(q.rows[0]!.form).toBeCloseTo(5.6 * 0.3 + 2 * 5.6 * 0.35, 2);
    // G1의 철근: 지나는 것 여섯 × (6.5 + 2 × 0.88), 위의 끝 넷 × (1.625 + 0.88 + 0.33), 아래의 가운데 둘 × (3.25 + 0.66). 늑근 (12 + 12 + 12) × 2.08
    const [d22, d10] = [6 * 8.26 + 4 * 2.835 + 2 * 3.91, 36 * 2.08];
    expect(q.rows[1]!.steel.map((s) => [s.bar, s.pieces, +s.run.toFixed(3)])).toEqual([['D10', 72, +(2 * d10).toFixed(3)], ['D22', 24, +(2 * d22).toFixed(3)]]);
    // 슬래브가 두께를 가지면 보는 그 밑만
    q.set({ first: 'slab', times: 2 });
    expect(q.rows[1]).toMatchObject({ n: 4, concrete: +(6.5 * 0.4 * 0.55 * 4).toFixed(3) });
  });
  it('비스듬한 보는 가운데 줄의 길이로, 받친 보보다 깊은 보는 마구리까지, 기둥 없이 엇갈린 데는 한 번만', () => {
    const t = Math.tan(Math.PI / 6);
    const q = plan((d) => {
      for (const y of [0, 6000]) (column(d, 0, y), column(d, 9000, y), beam(d, 250, y, 8750, y, 400, 'G1', 0.85));
      const w = 150 / Math.cos(Math.PI / 6);
      for (const s of [-w, w]) d.line(3000 + 200 * t + s, 200, 3000 + 5800 * t + s, 5800);
      d.at = { x: 3000 + 3000 * t - 350, y: 3200, s: 1, turn: Math.PI / 3 };
      d.text('B1', 0, 0, { h: 250, align: 1 });
      d.at = { x: 0, y: 0, s: 1, turn: 0 };
    });
    expect([why(q), q.rows[0]!.run, q.rows[0]!.concrete]).toEqual([[], +(5.6 / Math.cos(Math.PI / 6)).toFixed(3), +((5.6 / Math.cos(Math.PI / 6)) * 0.15).toFixed(3)]);
    // 춤 700을 500이 받치고, 500끼리는 가운데에서 엇갈린다: 하나는 5.6, 다른 하나는 5.6 − 0.3
    const x = plan((d) => {
      for (const y of [0, 6000]) (column(d, 0, y), column(d, 6000, y), beam(d, 250, y, 5750, y, 400, 'G1', 0.2));
      for (const y of [0, 6000]) beam(d, y, 250, y, 5750, 400, 'G1', 0.2);
      beam(d, 3000, 200, 3000, 5800, 300, 'B1', 0.2);
      beam(d, 200, 3000, 5800, 3000, 300, 'B1', 0.2);
      // 지나가지 않는 쪽은 저쪽 토막에도 부호가 있다
      d.at = { x: 4600, y: 3350, s: 1, turn: 0 };
      d.text('B1', 0, 0, { h: 250, align: 1 });
      d.at = { x: 2650, y: 4600, s: 1, turn: Math.PI / 2 };
      d.text('B1', 0, 0, { h: 250, align: 1 });
      d.at = { x: 0, y: 0, s: 1, turn: 0 };
    });
    expect([why(x), x.rows[0]!.n, x.rows[0]!.run]).toEqual([[], 3, 10.9]);
  });
  it('세로 보의 곁에 가로로 적은 부호도 그 보의 것이다', () => {
    const q = plan((d) => {
      for (const y of [0, 6000]) (column(d, 0, y), column(d, 8000, y), beam(d, 250, y, 7750, y, 400, 'G1', 0.8));
      beam(d, 4000, 200, 4000, 5800, 300);
      d.text('B1', 3600, 3000, { h: 250, align: 1 });
    });
    expect([why(q), q.rows[0]!.n, q.rows[0]!.run]).toEqual([[], 1, 5.6]);
  });
  it('모르는 것은 세지 않고 까닭을 말한다', () => {
    const one = (b: number, name: string, more?: (d: PlanDoc) => void): FrameQty => plan((d) => (column(d, 0, 0), column(d, 8000, 0), beam(d, 250, 0, 7750, 0, b, name), more?.(d)));
    expect([one(350, 'G1'), one(400, 'G7'), one(400, 'G1 (400x600)')].map(why)).toEqual([['G1 wide 350'], ['G7 none'], ['G1 clash 400×600']]);
    expect(why(one(400, 'G1', (d) => d.text('B1', 4000, 9000, { h: 250, align: 1 })))).toEqual(['B1 lines']);
    // 한쪽이 허공에서 끊긴 두 줄, 크기가 다른 기둥
    expect(why(plan((d) => (column(d, 0, 0), beam(d, 250, 0, 7750, 0, 400, 'G1'), d.rect([20000, 0, 20600, 600]), d.text('C1', 20900, 900, { h: 250, align: 1 }))))).toEqual(['C1 sizes 600×600', 'G1 open']);
    expect(one(400, 'G1').unused).toEqual(['B1']);
    // 층마다 단면이 다르면 층을 정해야 한다
    const q = plan((d) => (column(d, 0, 0), column(d, 8000, 0), beam(d, 250, 0, 7750, 0, 400, 'G1')), [['부호', '크기', '상부근', '하부근', '늑근'], ['1~3G1', '400x700', '4-D22', '4-D22', 'D10@200'], ['4~RG1', '400x600', '4-D22', '4-D22', 'D10@100/200']]);
    expect(why(q)).toEqual(['G1 floor']);
    q.set({ floor: 5 });
    // 어디의 간격인지 모르는 늑근: 콘크리트는 세고 철근은 모른다고 한다
    expect([q.rows[0]!.concrete, q.rows[0]!.kg, q.rows[0]!.entry.unread, q.total().open]).toEqual([1.8, null, ['D10@100/200'], true]);
  });
});

it('기둥의 주근은 층마다 이음 하나, 띠철근은 단부와 중앙의 칸을 저마다 센다', () => {
  const tie = (gap: number): object => ({ legs: 2, grade: 'D', d: 10, gap });
  const e = { size: { b: 500, d: 600 }, main: { all: [{ n: 8, grade: 'D', d: 22 }] }, top: {}, bottom: {}, web: {}, tie: { end: tie(150), mid: tie(300) }, unread: [], twice: false } as unknown as Entry;
  // 단부 (600 − 50) / 150 → 4칸이라 다섯씩, 가운데 2,100 / 300 = 7칸의 안쪽 여섯
  expect(columnBars(e, { ...FIRST_OPTS, tall: 3300 })!.map((b) => [b.role, b.n, b.long])).toEqual([['main', 8, 4400], ['tie', 5, 2080], ['tie', 5, 2080], ['tie', 6, 2080]]);
  // 단부만 적고 중앙을 적지 않았으면 셈하지 않는다
  expect(beamBars({ ...e, top: { end: [{ n: 4, grade: 'D', d: 22 }] }, bottom: { all: [{ n: 4, grade: 'D', d: 22 }] } } as unknown as Entry, 6000, FIRST_OPTS)).toBeNull();
});
