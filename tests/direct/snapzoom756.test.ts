// @vitest-environment jsdom
/**
 * 756차: 크게 확대했을 때의 곡선 스냅, 두 연장의 교점, 평행 스냅의 방향(표는 docs/CHANGELOG.md 756차 절). 값은 모두 손으로 셌다.
 * 장면을 실제로 지어(buildSpace) 진짜 Picker로 잰다 — 반지름 100인 원의 화면 꺾은선은 곡선에서 0.02까지 벗어난다
 */
import { describe, expect, it } from 'vitest';
import { Picker } from '../../src/app/pick';
import { extAnchorsOf, findSnaps, segmentDirAt } from '../../src/app/snap';
import type { SnapKind } from '../../src/app/view';
import type { Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { arc, circle, line, lw, newDoc } from '../edit/make';

type Pt = { x: number; y: number };
function scene(es: Entity[]) {
  const doc = newDoc();
  es.forEach((e, i) => {
    e.handle = `A${i}`;
    doc.blocks.get(MODEL_SPACE)!.entities.push(e);
    doc.entityIndex.set(e.handle, e);
  });
  const text = new TextEngine(null);
  return { doc, pk: new Picker(doc, buildSpace(doc, MODEL_SPACE, { text }).list.entities, text, MODEL_SPACE) };
}
type S = ReturnType<typeof scene>;
const snap = (s: S, kind: SnapKind, p: Pt, aperture: number, base: Pt | null = null) => findSnaps(s.doc, s.pk, p, aperture, new Set([kind]), base)[0];
const dist = (a: Pt | undefined, b: Pt) => (a ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity);
/** 원 위의 자리 열둘(꺾은선의 꼭짓점이 아닌 데) */
const SPOTS = Array.from({ length: 12 }, (_, k) => 0.0137 + (k * Math.PI) / 6).map((t) => ({ t, p: { x: 100 * Math.cos(t), y: 100 * Math.sin(t) } }));

describe.each([1, 0.01, 0.001])('반지름 100인 원, 조준창 %d', (ap) => {
  it('원 위를 겨누면 근처점·직교·접점·중심과 선의 교차점이 모두 제자리에 잡힌다', () => {
    const c = scene([circle(0, 0, 100)]);
    const bad: string[] = [];
    for (const { t, p } of SPOTS) {
      const chk = (name: string, q: Pt | undefined, want: Pt) => dist(q, want) < 1e-6 || bad.push(`${name} ${t.toFixed(2)}`);
      chk('근처점', snap(c, 'nea', p, ap), p);
      chk('직교', snap(c, 'per', p, ap, { x: 3 * p.x, y: 3 * p.y }), p);
      chk('접점', snap(c, 'tan', p, ap, { x: p.x - 50 * Math.sin(t), y: p.y + 50 * Math.cos(t) }), p);
      chk('중심', snap(c, 'cen', p, ap), { x: 0, y: 0 });
      chk('교차점', snap(scene([circle(0, 0, 100), line(0.5 * p.x, 0.5 * p.y, 1.5 * p.x, 1.5 * p.y)]), 'int', p, ap), p);
    }
    expect(bad).toEqual([]);
  });
});

describe('확대했을 때의 경계', () => {
  /** 그린 꺾은선 가운데 원에서 가장 벗어난 자리 */
  const deepest = (s: S) => {
    const g = s.pk.geometry('A0').segs;
    let best = { x: 100, y: 0 };
    for (let i = 0; i < g.length; i += 4) {
      const m = { x: (g[i]! + g[i + 2]!) / 2, y: (g[i + 1]! + g[i + 3]!) / 2 };
      if (Math.hypot(m.x, m.y) < Math.hypot(best.x, best.y)) best = m;
    }
    return best;
  };
  it('눈에 보이는 꺾은선 위를 겨눠도 곡선 위의 점이 잡힌다', () => {
    const s = scene([circle(0, 0, 100)]);
    const m = deepest(s);
    const r = Math.hypot(m.x, m.y);
    expect(100 - r).toBeGreaterThan(0.005);
    expect(dist(snap(s, 'nea', m, 0.001), { x: (100 * m.x) / r, y: (100 * m.y) / r })).toBeLessThan(1e-6);
  });
  it('곡선에서도 꺾은선에서도 떨어진 자리는 잡히지 않는다', () => {
    const s = scene([circle(0, 0, 100)]);
    for (const { p } of SPOTS) for (const f of [1.0003, 0.9994]) expect(snap(s, 'nea', { x: p.x * f, y: p.y * f }, 0.001)).toBeUndefined();
  });
  it('곧은 선도 그린 자리의 반올림만큼 어긋난 채로 잡힌다', () => {
    const s = scene([line(0, 0, 777.7, 333.3)]);
    for (const k of [0.137, 0.421, 0.853]) {
      const p = { x: 777.7 * k, y: 333.3 * k };
      expect(dist(snap(s, 'nea', p, 0.0005), p)).toBeLessThan(1e-6);
    }
  });
});

describe('연장 스냅', () => {
  const ext = (es: Entity[], p: Pt) => {
    const s = scene(es);
    return findSnaps(s.doc, s.pk, p, 1, new Set<SnapKind>(['ext']), null, { ext: es.map((e) => extAnchorsOf(e)[1]!) });
  };
  it('두 연장이 만나는 자리 곁에서는 교점이 먼저다', () => {
    expect(dist(ext([line(0, 0, 5, 0), line(10, 10, 10, 5)], { x: 10.3, y: 0.2 })[0], { x: 10, y: 0 })).toBeLessThan(1e-9);
  });
  it('호의 연장 × 선의 연장, 호의 연장 × 호의 연장', () => {
    // 반지름 10인 원과 y = 5: x = −√75
    expect(dist(ext([arc(0, 0, 10, 0, 90), line(-20, 5, -15, 5)], { x: -8.5, y: 5.2 })[0], { x: -Math.sqrt(75), y: 5 })).toBeLessThan(1e-9);
    // 중심 거리 16인 반지름 10 원 둘: (−8, 6)
    expect(dist(ext([arc(0, 0, 10, 0, 90), arc(-16, 0, 10, -90, 0)], { x: -7.8, y: 6.1 })[0], { x: -8, y: 6 })).toBeLessThan(1e-9);
  });
  it('전부터 맞던 것: 한 연장만 가까우면 그 연장 위의 발', () => {
    expect(dist(ext([line(0, 0, 5, 0), line(10, 10, 10, 5)], { x: 7.3, y: 0.2 })[0], { x: 7.3, y: 0 })).toBeLessThan(1e-9);
  });
});

describe('평행 스냅의 방향', () => {
  const dir = (e: Entity, p: Pt) => {
    const s = scene([e]);
    return segmentDirAt(s.doc, s.pk, p, 1);
  };
  it('원·호·폴리선의 호에서는 방향을 얻지 않는다(전에는 화면 꺾은선의 방향)', () => {
    const q = 100 * Math.SQRT1_2;
    expect(dir(circle(0, 0, 100), { x: q, y: q })).toBeNull();
    expect(dir(arc(0, 0, 100, 0, 90), { x: q, y: q })).toBeNull();
    expect(dir(lw([[0, 0], [100, 0, 1], [100, 80]]), { x: 140, y: 40 })).toBeNull();
  });
  it('곧은 선과 폴리선의 직선은 정확한 방향', () => {
    for (const [e, p] of [
      [line(500000, 4000000, 500010, 4000003), { x: 500005, y: 4000001.5 }],
      [lw([[0, 0], [10, 3, 1], [10, 80]]), { x: 5, y: 1.5 }],
    ] as [Entity, Pt][]) {
      const d = dir(e, p)!.dir;
      expect(Math.abs(d.x * 3 - d.y * 10)).toBeLessThan(1e-9);
      expect(Math.hypot(d.x, d.y)).toBeCloseTo(1, 12);
    }
  });
});
