/**
 * 756차: 치수를 잇고 다듬는 명령의 값(표는 docs/CHANGELOG.md 756차 절). 값은 모두 손으로 셌다 — ISO-25의 DIMDLI는 3.75다.
 * 1) DIMBASELINE·DIMCONTINUE의 명령 취소(U) 뒤 다음 치수는 지운 치수가 아니라 그 앞 치수에서 잇는다.
 * 2) QDIM은 돌린 UCS의 축을 따라 잰다(DIMLINEAR와 같은 값).
 * 3) DIMSPACE와 DIM의 분산은 한 줄로 이어진 치수를 한 줄로 둔다.
 * 4) 전부터 맞던 값: U를 쓰지 않은 기준선·연속, 간격 0, 겹치는 치수의 간격, 돌지 않은 UCS의 QDIM
 */
import { describe, expect, it } from 'vitest';
import { registerAnnot2Commands } from '../../src/app/annot2';
import { registerAnnot2Misc } from '../../src/app/annot2-misc';
import { followOps } from '../../src/app/dimassoc';
import { registerDimCommands } from '../../src/app/dimcmds';
import type { DimensionEntity, LineEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { spaceDimensions } from '../../src/edit/annot/dimedit';
import { createAngularDimension, createLinearDimension, generateDimensionGeometry } from '../../src/edit/dim';
import { distributeEqual } from '../../src/edit/dim/smart';
import { type Harness, type Input, makeHarness } from '../cmds2/harness';
import { makeDoc } from '../dim/doc';
import { P, line, lw } from '../edit/make';

type XY = [number, number];
const ISO = { style: 'ISO-25' };
const D = Math.PI / 180;
function harness(): Harness {
  const h = makeHarness((doc) => {
    Object.assign(doc, makeDoc());
    if (!doc.blocks.has(MODEL_SPACE)) doc.blocks.set(MODEL_SPACE, { name: '*Model_Space', handle: 'M1', recordHandle: 'M2', basePoint: P(0, 0), flags: 0, entities: [] });
  });
  registerDimCommands(h.app);
  registerAnnot2Commands(h.app);
  registerAnnot2Misc(h.app);
  return h;
}
const dims = (h: Harness) => h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is DimensionEntity => e.type === 'DIMENSION');
const linear = (h: Harness, x0: number, x1: number, y: number) => h.add(createLinearDimension(h.doc, P(x0, 0), P(x1, 0), P((x0 + x1) / 2, y), ISO)) as DimensionEntity;
const r6 = (n: number) => +n.toFixed(6) + 0;
/** 첫 치수 뒤에 만든 치수마다 [첫 원점 x, 둘째 원점 x, 치수선 y, 값] */
const rows = (h: Harness) => dims(h).slice(1).map((d) => [d.defPoint2.x, d.defPoint3.x, d.defPoint.y, d.measurement!].map(r6));

describe('기준선·연속의 명령 취소(U)', () => {
  it.each([
    ['DIMBASELINE', ['80,0', 'U', '100,0', ''], [[0, 100, 13.75, 100]]],
    ['DIMBASELINE', ['80,0', '100,0', 'U', 'U', '120,0', '140,0', ''], [[0, 120, 13.75, 120], [0, 140, 17.5, 140]]],
    ['DIMCONTINUE', ['80,0', 'U', '100,0', ''], [[50, 100, 10, 50]]],
    ['DIMCONTINUE', ['80,0', '95,0', 'U', '100,0', ''], [[50, 80, 10, 30], [80, 100, 10, 20]]],
    // 전부터 맞던 것
    ['DIMBASELINE', ['80,0', '100,0', ''], [[0, 80, 13.75, 80], [0, 100, 17.5, 100]]],
    ['DIMCONTINUE', ['80,0', '100,0', ''], [[50, 80, 10, 30], [80, 100, 10, 20]]],
  ] as [string, Input[], number[][]][])('%s %j', async (name, inputs, want) => {
    const h = harness();
    linear(h, 0, 50, 10);
    await h.run(name, inputs);
    expect(rows(h)).toEqual(want);
  });

  it('각도 연속: 0~90° 다음 180°를 지우고 135°를 찍으면 90°에서 잰 45°', async () => {
    const h = harness();
    h.add(createAngularDimension(h.doc, P(0, 0), P(10, 0), P(0, 10), P(20 * Math.SQRT1_2, 20 * Math.SQRT1_2), ISO));
    await h.run('DIMCONTINUE', ['-10,0', 'U', '-10,10', '']);
    const d = dims(h);
    expect(d).toHaveLength(2);
    expect(d[1]!.measurement).toBeCloseTo(45 * D, 9);
  });

  it('선을 옮기면 이은 치수도 따라온다: 명령 취소 뒤의 치수는 지운 치수가 아니라 x = 50의 선에 연관된다', async () => {
    const h = harness();
    h.doc.header.set('$DIMASSOC', 2);
    const at = [0, 50, 80, 100].map((x) => h.add({ ...line(x, 0, x, -20), handle: '' }) as LineEntity);
    const end = (x: number): Input => ({ click: [x, 0], snap: 'end' });
    await h.run('DIMLINEAR', [end(0), end(50), { click: [25, 10] }]);
    await h.run('DIMCONTINUE', [end(80), 'U', end(100), '']);
    expect(rows(h)).toEqual([[50, 100, 10, 50]]);
    const l = at[1]!;
    const after = { ...l, start: P(55, 0), end: P(55, -20) };
    const f = followOps(h.st, new Map([[l.handle, after]]));
    h.st.session.commit({ label: 'MOVE', ops: [{ kind: 'modify', block: MODEL_SPACE, before: l, after }, ...f.ops] });
    expect(dims(h).map((d) => [d.defPoint2.x, d.defPoint3.x, d.measurement!].map(r6))).toEqual([[0, 55, 55], [55, 100, 45]]);
  });
});

describe('QDIM과 UCS', () => {
  const box = async (deg: number, mode: string) => {
    const h = harness();
    const c = Math.cos(deg * D);
    const s = Math.sin(deg * D);
    h.doc.header.set('$UCSXDIR', { x: c, y: s, z: 0 });
    h.doc.header.set('$UCSYDIR', { x: -s, y: c, z: 0 });
    h.doc.header.set('$UCSORG', { x: 0, y: 0, z: 0 });
    const w = (x: number, y: number): XY => [x * c - y * s, x * s + y * c];
    const e = h.add({ ...lw([w(0, 0), w(100, 0), w(100, 40), w(0, 40)], true), handle: '' });
    await h.run('QDIM', [{ sel: [e.handle] }, mode, { click: w(50, 60) }]);
    return { h, w, list: dims(h) };
  };

  it.each([0, 30, -75])('UCS를 %d° 돌려도 100 × 40 직사각형의 가로는 100', async (deg) => {
    const { h, w, list } = await box(deg, 'C');
    expect(list).toHaveLength(1);
    const d = list[0]!;
    expect(d.measurement).toBeCloseTo(100, 9);
    // 치수선은 UCS의 y = 60
    const line60 = w(0, 60);
    expect((d.defPoint.x - line60[0]) * -Math.sin(deg * D) + (d.defPoint.y - line60[1]) * Math.cos(deg * D)).toBeCloseTo(0, 9);
    expect(generateDimensionGeometry(h.doc, d).measurement).toBeCloseTo(100, 9);
    // 같은 두 점의 DIMLINEAR와 각도·수평 방향이 같다
    await h.run('DIMLINEAR', [{ click: w(0, 0) }, { click: w(100, 0) }, { click: w(50, 60) }]);
    const l = dims(h).at(-1)!;
    expect(l).not.toBe(d);
    expect(d.rotation).toBeCloseTo(l.rotation, 9);
    expect(d.horizontalDirection ?? 0).toBeCloseTo(l.horizontalDirection ?? 0, 9);
  });

  it('세로좌표(O)도 돌린 UCS의 X — 0과 100', async () => {
    const { list } = await box(30, 'O');
    expect(list.map((d) => r6(Math.abs(d.measurement!))).sort((a, b) => a - b)).toEqual([0, 100]);
  });
});

describe('DIMSPACE·분산', () => {
  const ys = (list: readonly DimensionEntity[], changed: readonly DimensionEntity[]) => list.map((d) => r6((changed.find((c) => c.handle === d.handle) ?? d).defPoint.y));
  const mk = (specs: XY[], y: number[]) => {
    const h = harness();
    return specs.map(([a, b], i) => linear(h, a, b, y[i]!));
  };

  it('위 줄에 이어진 두 치수(0~30, 30~60)는 한 줄로 18(전에는 18과 26)', () => {
    const [a, b, c] = mk([[0, 20], [0, 30], [30, 60]], [10, 14, 14]) as [DimensionEntity, DimensionEntity, DimensionEntity];
    expect(ys([a, b, c], spaceDimensions(a, [b, c], 8).changed)).toEqual([10, 18, 18]);
  });
  it('기준과 같은 줄에 이어진 치수는 그대로 10', () => {
    const l = mk([[0, 20], [20, 40], [0, 40]], [10, 10, 13]);
    expect(ys(l, spaceDimensions(l[0]!, [l[1]!, l[2]!], 8).changed)).toEqual([10, 10, 18]);
  });
  it('전부터 맞던 것: 서로 겹치는 치수는 18·26, 간격 0은 모두 10', () => {
    const l = mk([[0, 20], [0, 40], [0, 60]], [10, 13, 25]);
    expect(ys(l, spaceDimensions(l[0]!, [l[1]!, l[2]!], 8).changed)).toEqual([10, 18, 26]);
    expect(ys(l, spaceDimensions(l[0]!, [l[1]!, l[2]!], 0).changed)).toEqual([10, 10, 10]);
  });
  it('DIM의 분산(동일): 10과 30 사이의 이어진 두 치수는 한 줄 20', () => {
    const l = mk([[0, 20], [0, 30], [30, 60], [0, 60]], [10, 13, 13, 30]);
    const r = distributeEqual(l);
    expect(r).not.toBeNull();
    expect(ys(l, r!.changed)).toEqual([10, 20, 20, 30]);
  });
});
