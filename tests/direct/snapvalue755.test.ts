// @vitest-environment jsdom
/**
 * 755차: 곡선의 교차점·직교·근처점 스냅이 화면의 꺾은선이 아니라 곡선 위의 점인지(표는 docs/CHANGELOG.md 755차 절). 값은 모두 손으로 셌다.
 * 장면을 실제로 지어(buildSpace) 진짜 Picker로 잰다
 */
import { describe, expect, it } from 'vitest';
import { Picker } from '../../src/app/pick';
import { findSnaps } from '../../src/app/snap';
import type { SnapKind } from '../../src/app/view';
import type { BlockDef, Entity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { type Piece, pieceAt, pieceNearest } from '../../src/edit/geom/curve';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { P, arc, circle, ellipse, line, lw, newDoc, spline } from '../edit/make';

type Pt = { x: number; y: number };
const D = Math.PI / 180;
function scene(es: Entity[], block?: { name: string; entities: Entity[] }) {
  const doc = newDoc();
  if (block) doc.blocks.set(tableKey(block.name), { name: block.name, handle: 'B1', recordHandle: 'B2', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: block.entities } as BlockDef);
  es.forEach((e, i) => {
    e.handle = `A${i}`;
    doc.blocks.get(MODEL_SPACE)!.entities.push(e);
    doc.entityIndex.set(e.handle, e);
  });
  const text = new TextEngine(null);
  const pk = new Picker(doc, buildSpace(doc, MODEL_SPACE, { text }).list.entities, text, MODEL_SPACE);
  return (kind: SnapKind, p: Pt, base?: Pt) => findSnaps(doc, pk, p, 1, new Set([kind]), base)[0];
}
const near = (a: Pt | undefined, b: Pt, digits = 7) => {
  expect(a).toBeDefined();
  expect(a!.x).toBeCloseTo(b.x, digits);
  expect(a!.y).toBeCloseTo(b.y, digits);
};

describe('교차점', () => {
  it.each([
    // √(100² − 37²)
    ['원 r100과 x = 37', [circle(0, 0, 100), line(37, -200, 37, 200)], { x: 37, y: Math.sqrt(10000 - 1369) }],
    // 30·√(1 − (30/60)²)
    ['타원 60 × 30과 x = 30', [ellipse(0, 0, 60, 0, 0.5), line(30, -100, 30, 100)], { x: 30, y: 30 * Math.sqrt(0.75) }],
    ['원 둘(중심 거리 120)', [circle(0, 0, 100), circle(120, 0, 100)], { x: 60, y: 80 }],
    ['호와 폴리선의 반원', [arc(0, 0, 100, 0, 180), lw([[60, 0, 1], [60, 160]], false)], { x: 60, y: 0 }],
  ] as [string, Entity[], Pt][])('%s', (name, es, want) => {
    if (name.startsWith('호')) {
      // 반원의 중심 (60, 80) 반지름 80: 원점 원 r100과 만나는 점은 두 중심을 이은 (0.6, 0.8) 방향에서 a = (100² − 80² + 100²) / 200 = 68, h = √(100² − 68²)
      const h = Math.sqrt(10000 - 68 * 68);
      want = { x: 68 * 0.6 + h * 0.8, y: 68 * 0.8 - h * 0.6 };
    }
    near(scene(es)('int', { x: want.x + 0.2, y: want.y + 0.1 }), want);
  });
  it('축마다 축척이 다른 블록 안의 원도 타원으로', () => {
    const ins = { ...entityDefaults(), type: 'INSERT', handle: '', block: 'B', insert: P(0, 0), scale: P(2, 1, 1), rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] } as unknown as Entity;
    const at = scene([ins, line(100, -200, 100, 200)], { name: 'B', entities: [circle(0, 0, 100)] });
    near(at('int', { x: 100.1, y: 86.5 }), { x: 100, y: 100 * Math.sqrt(0.75) });
  });
});

describe('곡선이 제 옆을 지나는 자리', () => {
  it('고리 꼴 스플라인이 스스로 만나는 점', () => {
    // 제어점 (−30, 0) (90, 80) (−90, 80) (30, 0): 두 매개변수의 곱이 30 / (30 + 3·90) = 0.1이라 y = 3·80·0.1
    near(scene([spline([[-30, 0], [90, 80], [-90, 80], [30, 0]])])('int', { x: 0.3, y: 23.8 }), { x: 0, y: 24 });
  });
  it('납작한 타원 100 × 2에서 곡선 위의 점은 거리 0(반대쪽 옆을 고르지 않음)', () => {
    const e: Piece = { k: 'ell', c: { x: 0, y: 0 }, u: { x: 100, y: 0 }, v: { x: 0, y: 2 }, t0: 0, dt: 2 * Math.PI };
    for (let k = 0; k < 40; k++) expect(pieceNearest(e, pieceAt(e, 0.0123 + k / 40)).d).toBeLessThan(1e-7);
  });
});

describe('직교와 근처점', () => {
  it('원 밖 300에서 24방향으로 내린 수선의 발이 모두 원 위(100)에', () => {
    const at = scene([circle(0, 0, 100)]);
    for (let k = 0; k < 24; k++) {
      const a = 0.1 + 15 * k * D;
      const on = { x: 100 * Math.cos(a), y: 100 * Math.sin(a) };
      near(at('per', on, { x: 3 * on.x, y: 3 * on.y }), on);
      const s = at('nea', { x: 1.002 * on.x, y: 1.002 * on.y })!;
      expect(Math.hypot(s.x, s.y)).toBeCloseTo(100, 7);
    }
  });
  it('선에 내린 발과 스플라인 위의 근처점', () => {
    near(scene([line(0, 0, 100, 50)])('per', { x: 40, y: 20 }, { x: 30, y: 40 }), { x: 40, y: 20 });
    // 제어점 (0, 0) (0, 40) (40, 40) (40, 0)의 가운데 점은 (20, 30)
    near(scene([spline([[0, 0], [0, 40], [40, 40], [40, 0]])])('nea', { x: 20, y: 30.4 }), { x: 20, y: 30 });
  });
});
