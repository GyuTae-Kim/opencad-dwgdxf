/**
 * 534차: 회전·정렬 선형 치수의 블록 화살촉도 화살표 반전(DXF 74·75 — AutoCAD "To Flip the Direction of an Arrowhead", AIDIMFLIPARROW)을 그린다.
 * 131차 규칙(실제 도면 3개의 AutoCAD 반전 블록 — 닫고 채운 화살촉)은 치수선 좌표와 화살촉 길이·치수선을 자르는 길이로 적혀 있고,
 * 화살촉 모양은 끝점에 방향(회전)으로 놓는 블록일 뿐이다(DIMBLK·DIMBLK1·DIMBLK2 — 기본 블록도 사용자 블록도 같은 자리·같은 크기로 놓인다).
 * 반전 명령은 선형 치수의 어느 화살촉에도 있어(AutoCAD 명령이 만드는 값), 옛 그림(반전 없이)은 블록 화살촉 치수를 이 앱이 다시 만들 때 반전을 잃었다.
 * 받는 것: 치수선을 화살촉 길이만큼 자르는 블록(_ClosedBlank·_Closed·_Open·_Open30·_Open90·_Dot·_Box·_Datum·_Origin 꼴과 사용자 블록) —
 * 밑동 너머 선과 원래 자르던 자리 선이 닫고 채운 화살촉과 같고, 블록은 같은 끝점에서 반대 방향을 본다.
 * 받지 않는 것(그대로): 치수선을 자르지 않는 눈금·작은 점(_ArchTick·_Oblique·_Integral·_DotSmall·_Small)·_None과 DIMTSZ 사선 —
 * 밑동·자르던 자리가 없어 131차 규칙을 옮길 근거가 없다(ROADMAP 남은 일).
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, DimensionEntity, Entity, InsertEntity, Vec3 } from '../../src/core/model';
import { createAlignedDimension, createLinearDimension, drawsFlippedArrow, generateDimensionGeometry } from '../../src/edit/dim';
import { createNewDocument } from '../../src/core/newdoc';

const V = (x: number, y: number, z = 0): Vec3 => ({ x, y, z });
const r6 = (x: number) => Math.round(x * 1e6) / 1e6 + 0;

const gen = (doc: CadDocument, d: DimensionEntity, f1: boolean, f2: boolean) => {
  const x = { ...d };
  delete x.flipArrow1;
  delete x.flipArrow2;
  if (f1) x.flipArrow1 = true;
  if (f2) x.flipArrow2 = true;
  return generateDimensionGeometry(doc, x).entities;
};
/** LINE 조각(끝점 차례 상관없이, 1e-6 반올림) */
const lines = (es: Entity[]) =>
  es
    .filter((e): e is Extract<Entity, { type: 'LINE' }> => e.type === 'LINE')
    .map((e) => {
      const a = `${r6(e.start.x)},${r6(e.start.y)}`;
      const b = `${r6(e.end.x)},${r6(e.end.y)}`;
      return a < b ? `${a} ${b}` : `${b} ${a}`;
    })
    .sort();
const inserts = (es: Entity[]) => es.filter((e): e is InsertEntity => e.type === 'INSERT');
const others = (es: Entity[]) => es.filter((e) => e.type !== 'LINE' && e.type !== 'INSERT');
const norm = (es: Entity[]) => JSON.stringify(es, (_k, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 + 0 : v));
const withArrow = (d: DimensionEntity, ov: Record<number, string | number>): DimensionEntity => ({ ...d, overrides: { ...d.overrides, ...ov } });

/** 치수선을 화살촉 길이만큼 자르는 AutoCAD 기본 블록 화살촉(닫고 채운 것 빼고) */
const TRIMMING = ['_ClosedBlank', '_Closed', '_Dot', '_Open', '_Origin', '_Origin2', '_Open90', '_Open30', '_DotBlank', '_BoxBlank', '_BoxFilled', '_DatumBlank', '_DatumFilled'];
/** 치수선을 자르지 않는 눈금·작은 점과 그리지 않는 화살촉 */
const NOT_TRIMMING = ['_ArchTick', '_Oblique', '_Integral', '_DotSmall', '_Small', '_None'];
const FLIPS = [
  [true, false],
  [false, true],
  [true, true],
] as const;

/** 안쪽 화살촉(보조선 사이 40)·바깥 화살촉(세로, 보조선 사이 4)·정렬 치수 */
const dims = (doc: CadDocument): DimensionEntity[] => [
  createLinearDimension(doc, V(0, 0), V(40, 0), V(20, 10)),
  createLinearDimension(doc, V(20, 14), V(20, 10), V(5, 12), { rotation: Math.PI / 2 }),
  createAlignedDimension(doc, V(0, 0), V(24, 32), V(16, 38)),
];

describe('블록 화살촉의 화살표 반전(534차)', () => {
  it('첫 셈: 반전 깃발이 있는 블록 화살촉 치수의 그림이 반전 없음과 같은 경우 0(블록 13 × 치수 3 × 깃발 3)', () => {
    const doc = createNewDocument('metric');
    let same = 0;
    for (const name of TRIMMING) {
      for (const d of dims(doc)) {
        const blk = withArrow(d, { 5: name });
        const off = norm(gen(doc, blk, false, false));
        for (const [f1, f2] of FLIPS) if (norm(gen(doc, blk, f1, f2)) === off) same++;
      }
    }
    expect(same).toBe(0);
  });

  it('자르는 블록 화살촉의 반전 = 닫고 채운 화살촉의 반전 선 + 같은 끝점에서 반대 방향 블록(안쪽·바깥·정렬, 하나·둘)', () => {
    const doc = createNewDocument('metric');
    for (const name of TRIMMING) {
      for (const [i, solid] of dims(doc).entries()) {
        const blk = withArrow(solid, { 5: name });
        const off = gen(doc, blk, false, false);
        // 반전하지 않은 그림부터 선이 같다(자르는 길이 = 화살촉 길이)
        expect(lines(off), `${name} ${i}`).toEqual(lines(gen(doc, solid, false, false)));
        const a0 = inserts(off);
        expect(a0, `${name} ${i}`).toHaveLength(2);
        for (const [f1, f2] of FLIPS) {
          const tag = `${name} ${i} ${f1} ${f2}`;
          const on = gen(doc, blk, f1, f2);
          expect(lines(on), tag).toEqual(lines(gen(doc, solid, f1, f2)));
          const a1 = inserts(on);
          expect(a1.map((e) => e.block), tag).toEqual(a0.map((e) => e.block));
          for (const j of [0, 1] as const) {
            const s = (j === 0 ? f1 : f2) ? -1 : 1;
            const p = a0[j]!;
            const q = a1[j]!;
            expect([r6(q.insert.x), r6(q.insert.y)], tag).toEqual([r6(p.insert.x), r6(p.insert.y)]);
            expect([r6(Math.cos(q.rotation)), r6(Math.sin(q.rotation))], tag).toEqual([r6(s * Math.cos(p.rotation)), r6(s * Math.sin(p.rotation))]);
            expect([q.scale.x, q.scale.y], tag).toEqual([p.scale.x, p.scale.y]);
          }
          // 문자·점 등 선·블록 밖의 것은 그대로
          expect(norm(others(on)), tag).toBe(norm(others(off)));
        }
      }
    }
  });

  it('반전 명령이 받는 화살표: 자르는 블록은 받고, DIMSAH로 화살촉을 따로 정하면 화살촉마다(첫 _Open 받음·둘째 _Oblique 그대로)', () => {
    const doc = createNewDocument('metric');
    const d = dims(doc)[0]!;
    for (const name of TRIMMING) {
      const blk = withArrow(d, { 5: name });
      expect([drawsFlippedArrow(doc, blk, 1), drawsFlippedArrow(doc, blk, 2)], name).toEqual([true, true]);
    }
    const mix = withArrow(d, { 173: 1, 6: '_Open', 7: '_Oblique' });
    expect([drawsFlippedArrow(doc, mix, 1), drawsFlippedArrow(doc, mix, 2)]).toEqual([true, false]);
    const off = gen(doc, mix, false, false);
    const on = gen(doc, mix, true, true);
    expect(lines(on)).toHaveLength(lines(off).length + 2);
    expect(norm(gen(doc, mix, false, true))).toBe(norm(off));
  });

  it('치수선을 자르지 않는 눈금·작은 점·_None과 DIMTSZ 사선은 반전 없이 그대로(명령도 받지 않음)', () => {
    const doc = createNewDocument('metric');
    for (const d of dims(doc)) {
      for (const ov of [...NOT_TRIMMING.map((n): Record<number, string | number> => ({ 5: n })), { 142: 1 }]) {
        const blk = withArrow(d, ov);
        const tag = JSON.stringify(ov);
        expect([drawsFlippedArrow(doc, blk, 1), drawsFlippedArrow(doc, blk, 2)], tag).toEqual([false, false]);
        expect(norm(gen(doc, blk, true, true)), tag).toBe(norm(gen(doc, blk, false, false)));
      }
    }
  });
});
