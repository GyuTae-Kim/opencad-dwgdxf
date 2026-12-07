/**
 * 501차: DIMCONTINUE·DIMBASELINE으로 기준 치수를 직접 고를 때 어느 치수보조선(각도 치수는 변)에서 잇는가.
 * 근거(주소는 docs/CHANGELOG.md 501차 절):
 * - Autodesk DIMCONTINUE 도움말(GUID-27CF5248-EECB-4F5E-9A25-39ED399EA1EC) 「Second Extension Line Origin」 — 기준이 선형·각도면
 *   이어 붙일 치수의 둘째 치수보조선 원점이 다음 치수의 첫 원점. 직접 골라도(선택(S)) 가까운 쪽을 쓴다는 글이 없다 → 지금 동작을 고정.
 * - Autodesk DIMBASELINE 도움말(GUID-19EA3161-D4A0-4280-9707-0A003C5B8A90) 「Second Extension Line Origin」 — 「기준 치수가 선형 또는
 *   각도이면」 뜨는 그 물음의 절에서, 기준 치수를 직접 고르면 고른 점에 가장 가까운 치수보조선이 원점. 500차는 선형·정렬만 바꿨고
 *   각도 치수는 둘째 변 가까이 골라도 첫 변에서 같은 방향으로 재어 기준 치수를 품지 못한 큰 각(315° 등)이 생겼다.
 *   둘째 변에서 쌓으면 기준 치수의 첫 변 쪽(반대 방향)으로 재어 기준 치수를 품는다(기준선 = 같은 자리에서 잰 여러 치수).
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, DimensionEntity, Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { createAngularDimension, createLinearDimension } from '../../src/edit/dim';
import { angularSpan } from '../../src/edit/dim/angular';
import { registerDimCommands } from '../../src/app/dimcmds';
import { makeDoc } from './doc';
import { makeHarness } from '../cmds2/harness';
import { line as line0 } from '../edit/make';

const V = (x: number, y: number) => ({ x, y, z: 0 });

function harness(setup?: (doc: CadDocument) => void) {
  const h = makeHarness((d0) => {
    Object.assign(d0, makeDoc());
    if (!d0.blocks.has(MODEL_SPACE)) d0.blocks.set(MODEL_SPACE, { name: '*Model_Space', handle: 'M1', recordHandle: 'M2', basePoint: V(0, 0), flags: 0, entities: [] });
    setup?.(d0);
  });
  registerDimCommands(h.app);
  return h;
}

const dims = (h: ReturnType<typeof harness>) => h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is DimensionEntity => e.type === 'DIMENSION');
const xy = (p: { x: number; y: number }) => [Math.round(p.x * 1e9) / 1e9, Math.round(p.y * 1e9) / 1e9];
/** 라디안 → 0~360 도 */
const deg = (a: number) => ((((a * 180) / Math.PI) % 360) + 360) % 360;

/** 수평 선형 기준 치수: 첫 치수보조선 원점 (0,0), 둘째 (50,0), 치수선 y = 10 */
const addLinear = (h: ReturnType<typeof harness>) => h.add(createLinearDimension(h.doc, V(0, 0), V(50, 0), V(25, 10), { style: 'ISO-25' }) as Entity) as DimensionEntity;
/** 세 점 각도 기준 치수: 꼭짓점 (0,0), 첫 변 (10,0) 0°, 둘째 변 (10,10) 45°, 치수 호 반지름 8 */
const addAngular = (h: ReturnType<typeof harness>) =>
  h.add(createAngularDimension(h.doc, V(0, 0), V(10, 0), V(10, 10), V(8 * Math.cos(Math.PI / 8), 8 * Math.sin(Math.PI / 8)), { style: 'ISO-25' }) as Entity) as DimensionEntity;

describe('DIMCONTINUE 직접 고른 치수 — 둘째 치수보조선에서 잇는다(501차 — 도움말 그대로 고정)', () => {
  it('선형: 첫 치수보조선 가까이 직접 골라도 둘째 원점(50,0)에서 잇는다', async () => {
    const h = harness();
    const base = addLinear(h);
    h.app.lastCreated.length = 0;
    await h.run('DIMCONTINUE', [{ pick: base.handle, at: [1, 5] }, '80,0', '']);
    const ds = dims(h);
    expect(ds).toHaveLength(2);
    expect(xy(ds[1]!.defPoint2)).toEqual([50, 0]);
    expect(xy(ds[1]!.defPoint3)).toEqual([80, 0]);
  });

  it('각도: 선택(S)으로 첫 변 가까이 골라도 둘째 변(45°)부터 같은 반지름으로 잇는다', async () => {
    const h = harness();
    const base = addAngular(h);
    await h.run('DIMCONTINUE', ['S', { pick: base.handle, at: [7.9, 0.5] }, '0,10', '']);
    const ds = dims(h);
    expect(ds).toHaveLength(2);
    expect(xy(ds[1]!.defPoint2)).toEqual([10, 10]);
    const sp = angularSpan(ds[1]!)!;
    expect(deg(sp.start)).toBeCloseTo(45, 6);
    expect(deg(sp.sweep)).toBeCloseTo(45, 6);
    expect(sp.R).toBeCloseTo(8, 9);
  });
});

describe('DIMBASELINE 직접 고른 각도 기준 치수 — 고른 점에 가까운 변에서 쌓는다(501차)', () => {
  it('세 점 각도: 둘째 변 가까이 고르면 그 변(45°)에서 첫 변 쪽으로 재어 기준 치수를 품고, 한 칸씩 바깥으로', async () => {
    const h = harness();
    const base = addAngular(h);
    h.app.lastCreated.length = 0;
    await h.run('DIMBASELINE', [{ pick: base.handle, at: [5.5, 5.9] }, '10,-10', '0,-10', '']);
    const ds = dims(h);
    expect(ds).toHaveLength(3);
    expect(ds.slice(1).map((d) => xy(d.defPoint2))).toEqual([
      [10, 10],
      [10, 10],
    ]);
    const s1 = angularSpan(ds[1]!)!;
    const s2 = angularSpan(ds[2]!)!;
    // 45° → −45°(시계): 90°, 45° → −90°: 135°
    expect(deg(s1.start)).toBeCloseTo(315, 6);
    expect(deg(s1.sweep)).toBeCloseTo(90, 6);
    expect(s1.R).toBeCloseTo(8 + 3.75, 9);
    expect(deg(s2.start)).toBeCloseTo(270, 6);
    expect(deg(s2.sweep)).toBeCloseTo(135, 6);
    expect(s2.R).toBeCloseTo(8 + 7.5, 9);
  });

  it('세 점 각도: 첫 변 가까이 고르면 전과 같이 첫 변(0°)부터 반시계로', async () => {
    const h = harness();
    const base = addAngular(h);
    h.app.lastCreated.length = 0;
    await h.run('DIMBASELINE', [{ pick: base.handle, at: [7.9, 0.5] }, '0,10', '']);
    const ds = dims(h);
    expect(ds).toHaveLength(2);
    expect(xy(ds[1]!.defPoint2)).toEqual([10, 0]);
    const sp = angularSpan(ds[1]!)!;
    expect(deg(sp.start)).toBeCloseTo(0, 6);
    expect(deg(sp.sweep)).toBeCloseTo(90, 6);
    expect(sp.R).toBeCloseTo(8 + 3.75, 9);
  });

  it('두 선 각도: 선택(S)으로 둘째 변(90°) 가까이 고르면 그 변에서 첫 변 쪽으로', async () => {
    const h = harness();
    const a = h.add(line0(0, 0, 10, 0));
    const b = h.add(line0(0, 0, 0, 10));
    await h.run('DIMANGULAR', [{ pick: a.handle, at: [5, 0] }, { pick: b.handle, at: [0, 5] }, '5,5']);
    const base = dims(h)[0]!;
    expect(base.dimType & 7).toBe(2);
    await h.run('DIMBASELINE', ['S', { pick: base.handle, at: [0.5, 7] }, '10,-10', '']);
    const ds = dims(h);
    expect(ds).toHaveLength(2);
    expect(xy(ds[1]!.defPoint2)).toEqual([0, 10]);
    const sp = angularSpan(ds[1]!)!;
    expect(deg(sp.start)).toBeCloseTo(315, 6);
    expect(deg(sp.sweep)).toBeCloseTo(135, 6);
    expect(sp.R).toBeCloseTo(Math.hypot(5, 5) + 3.75, 9);
  });
});
