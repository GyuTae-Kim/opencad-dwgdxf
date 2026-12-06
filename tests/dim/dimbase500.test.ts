/**
 * 500차: DIMBASELINE으로 기준 치수를 직접 고르면 고른 점에 가까운 치수보조선이 새 치수의 원점이다.
 * 근거: Autodesk DIMBASELINE 도움말(GUID-19EA3161-D4A0-4280-9707-0A003C5B8A90 — 주소는 docs/CHANGELOG.md 500차 절)
 * — 기본은 기준 치수의 첫 치수보조선, 기준 치수를 직접 고르면 고른 점에 가장 가까운 치수보조선이 원점.
 * 전에는 직접 골라도 늘 첫 치수보조선(defPoint2)에서 쌓았다(스마트 치수 DIM의 기준선(B)은 이미 가까운 쪽).
 * 각도 치수는 둘째 변부터 어느 방향으로 잴지 도움말이 적지 않아 그대로다.
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, DimensionEntity, Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { createLinearDimension } from '../../src/edit/dim';
import { registerDimCommands } from '../../src/app/dimcmds';
import { makeDoc } from './doc';
import { makeHarness } from '../cmds2/harness';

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

/** 수평 선형 기준 치수: 첫 치수보조선 원점 (0,0), 둘째 (50,0), 치수선 y = 10 */
const addBase = (h: ReturnType<typeof harness>) => h.add(createLinearDimension(h.doc, V(0, 0), V(50, 0), V(25, 10), { style: 'ISO-25' }) as Entity) as DimensionEntity;

const xy = (p: { x: number; y: number }) => [Math.round(p.x * 1e9) / 1e9, Math.round(p.y * 1e9) / 1e9];

describe('DIMBASELINE 직접 고른 기준 치수(500차)', () => {
  it('처음 「기준 치수 선택」에서 둘째 치수보조선 가까이 고르면 그 원점(50,0)에서 쌓는다', async () => {
    const h = harness();
    const base = addBase(h);
    h.app.lastCreated.length = 0;
    await h.run('DIMBASELINE', [{ pick: base.handle, at: [50, 5] }, '80,0', '']);
    const ds = dims(h);
    expect(ds).toHaveLength(2);
    expect(xy(ds[1]!.defPoint2)).toEqual([50, 0]);
    expect(xy(ds[1]!.defPoint3)).toEqual([80, 0]);
    // 치수선은 기준 치수선에서 원점 반대쪽으로 DIMDLI(3.75) 한 칸
    expect(ds[1]!.defPoint.y).toBeCloseTo(13.75, 9);
  });

  it('선택(S)으로 다시 골라도 가까운 치수보조선 — 이어서 쌓는 치수도 같은 원점에서 한 칸씩', async () => {
    const h = harness();
    const base = addBase(h);
    await h.run('DIMBASELINE', ['S', { pick: base.handle, at: [49, 8] }, '80,0', '100,0', '']);
    const ds = dims(h);
    expect(ds).toHaveLength(3);
    expect(ds.slice(1).map((d) => xy(d.defPoint2))).toEqual([
      [50, 0],
      [50, 0],
    ]);
    expect(ds[1]!.defPoint.y).toBeCloseTo(13.75, 9);
    expect(ds[2]!.defPoint.y).toBeCloseTo(17.5, 9);
  });

  it('첫 치수보조선 가까이 고르거나 고르지 않으면(직전 치수) 전과 같이 첫 원점(0,0)', async () => {
    const h = harness();
    const base = addBase(h);
    await h.run('DIMBASELINE', ['80,0', '']);
    h.app.lastCreated.length = 0;
    await h.run('DIMBASELINE', [{ pick: base.handle, at: [1, 5] }, '90,0', '']);
    const ds = dims(h);
    expect(ds).toHaveLength(3);
    expect(ds.slice(1).map((d) => xy(d.defPoint2))).toEqual([
      [0, 0],
      [0, 0],
    ]);
    expect(ds[1]!.defPoint.y).toBeCloseTo(13.75, 9);
    expect(ds[2]!.defPoint.y).toBeCloseTo(13.75, 9);
  });
});
