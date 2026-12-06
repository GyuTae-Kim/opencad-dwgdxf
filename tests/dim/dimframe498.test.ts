/**
 * 498차: 음수 DIMGAP = 치수 문자 둘레 상자(AutoCAD 치수 스타일 「문자 주위에 프레임 그리기」 — 기준 치수 꼴).
 * Autodesk 도움말 DIMGAP(시스템 변수): 음수를 넣으면 치수 문자 둘레에 상자를 그린다 — 문자와 치수선 사이 간격은 그 절댓값.
 * 전에는 치수를 다시 지을 때 상자를 그리지 않고, 음수 간격을 그대로 써 치수선이 문자 상자 안쪽까지 들어왔다(ROADMAP 288차 (1)).
 * 이제 간격은 절댓값으로 양수 DIMGAP과 같은 그림을 짓고, 문자 상자 + 간격 둘레에 치수선 특성(DIMCLRD·DIMLWD)의 선 넷을 더한다.
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, DimensionEntity, Entity, LineEntity, MTextEntity, Vec3 } from '../../src/core/model';
import { createAngularDimension, createLinearDimension, createRadialDimension, generateDimensionGeometry } from '../../src/edit/dim';
import { measureText } from '../../src/edit/dim/textbox';
import { dimVars } from '../../src/edit/dim/vars';
import { createNewDocument } from '../../src/core/newdoc';

const V = (x: number, y: number, z = 0): Vec3 => ({ x, y, z });

/** DIMGAP(147)·치수선 색(176)·보조선 색(177)·문자 색(178)을 덮어쓴 사본 */
function withGap(d: DimensionEntity, gap: number): DimensionEntity {
  return { ...d, overrides: { ...(d.overrides ?? {}), 147: gap, 176: 3, 177: 2, 178: 5 } };
}

const near = (a: Vec3, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-9;

/** 문자 상자 + 간격 둘레의 네 모서리 */
function corners(doc: CadDocument, d: DimensionEntity, m: MTextEntity) {
  const v = dimVars(doc, d);
  const box = measureText(m.text, m.height, v.textStyle);
  const hw = box.w / 2 + Math.abs(v.gap);
  const hh = box.h / 2 + Math.abs(v.gap);
  const ax = { x: Math.cos(m.rotation), y: Math.sin(m.rotation) };
  const ay = { x: -ax.y, y: ax.x };
  const c = m.insert;
  const at = (sx: number, sy: number) => ({ x: c.x + sx * hw * ax.x + sy * hh * ay.x, y: c.y + sx * hw * ax.y + sy * hh * ay.y });
  return [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
}

/** 상자 변(두 끝이 이웃한 모서리)인 선과 나머지 객체 */
function split(doc: CadDocument, d: DimensionEntity) {
  const ents = generateDimensionGeometry(doc, d).entities;
  const m = ents.find((e): e is MTextEntity => e.type === 'MTEXT');
  if (!m) return { frame: [] as LineEntity[], rest: ents };
  const k = corners(doc, d, m);
  const isEdge = (e: Entity): e is LineEntity =>
    e.type === 'LINE' && [0, 1, 2, 3].some((i) => {
      const a = k[i]!;
      const b = k[(i + 1) % 4]!;
      return (near(e.start, a) && near(e.end, b)) || (near(e.start, b) && near(e.end, a));
    });
  return { frame: ents.filter(isEdge), rest: ents.filter((e) => !isEdge(e)) };
}

describe('음수 DIMGAP — 치수 문자 둘레 상자(498차)', () => {
  it('선형 치수: 양수와 같은 그림에 문자 둘레 상자 선 넷(치수선 색)이 더해진다', () => {
    const doc = createNewDocument('metric');
    const d = createLinearDimension(doc, V(0, 0), V(100, 0), V(50, 20));
    const pos = split(doc, withGap(d, 0.8));
    const neg = split(doc, withGap(d, -0.8));
    expect(pos.frame).toHaveLength(0);
    expect(neg.frame).toHaveLength(4);
    // 치수선 끊김·문자 자리·화살촉·보조선은 양수 DIMGAP과 같다(간격은 절댓값)
    expect(neg.rest).toEqual(pos.rest);
    // 상자 선은 치수선 특성 — 색 DIMCLRD(3), 도면층은 치수와 같음
    for (const l of neg.frame) {
      expect(l.color).toEqual({ aci: 3 });
      expect(l.layer).toBe(d.layer || '0');
    }
  });

  it('각도·반지름 치수도 같은 꼴(문자를 내는 한 자리에서 그림)', () => {
    const doc = createNewDocument('metric');
    const a = createAngularDimension(doc, V(0, 0), V(100, 0), V(0, 100), V(60, 60));
    const r = createRadialDimension(doc, V(0, 0), 50, Math.PI / 6);
    for (const d of [a, r]) {
      const pos = split(doc, withGap(d, 0.8));
      const neg = split(doc, withGap(d, -0.8));
      expect(neg.frame).toHaveLength(4);
      expect(neg.rest).toEqual(pos.rest);
    }
  });

  it('숨긴 문자(빈칸 하나)면 상자도 없다', () => {
    const doc = createNewDocument('metric');
    const d = createLinearDimension(doc, V(0, 0), V(100, 0), V(50, 20));
    d.text = ' ';
    const pos = generateDimensionGeometry(doc, withGap(d, 0.8)).entities;
    const neg = generateDimensionGeometry(doc, withGap(d, -0.8)).entities;
    expect(neg).toEqual(pos);
  });
});
