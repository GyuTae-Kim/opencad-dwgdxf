/**
 * 곡선을 만들고 고치는 명령의 값을 손으로 셈한 값과 견줌(759차): PEDIT 맞춤·스플라인·비곡선화·접선·결합, 닫힌 맞춤점 스플라인의 매듭 방식,
 * SPLINEDIT 순서 올리기·정점 추가, 끝 접선의 배율, JOIN의 닿음 거리·타원 호·이어짐, 나선.
 * 원점·돌린 자리·측량 좌표(수백만)에서 같은 답인지도 본다.
 */
import { describe, expect, it } from 'vitest';
import type { ArcEntity, EllipseEntity, Entity, LineEntity, LwPolylineEntity, PolylineEntity, SplineEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { lwVertices, packLw } from '../../src/core/lwpoly';
import { polyVertices } from '../../src/core/polyverts';
import { ctrlCount, fitCount, splineCtrl, splineFit } from '../../src/core/flat3';
import { createNewDocument } from '../../src/core/newdoc';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { dwgSplinePlan } from '../../src/io/dwg/splineflags';
import { type PolyEntity, biarc, decurve, fitPolyline, setVertexTangent, splinePolyline } from '../../src/edit/geom/pedit';
import { closeSpline, cvAdd, elevateOrder, fitMove, isPeriodicForm, openSpline } from '../../src/edit/geom/splinedit';
import { makeCvSpline, makeFitSpline } from '../../src/edit/geom/drawgeom';
import { reverseEntity } from '../../src/edit/geom/query';
import { joinEntities } from '../../src/edit/geom/join';
import { fuzzJoinPrep } from '../../src/edit/geom/fuzzjoin';
import { transformEntity } from '../../src/edit/geom';
import { affRotate, affScale, affTranslate } from '../../src/edit/geom/math';
import { flattenPath, pieceTangent } from '../../src/edit/geom/curve';
import { entityPath, splineNurbs } from '../../src/edit/geom/path';
import { domain, elevateNurbs, nurbsPoint } from '../../src/edit/geom/nurbs';
import { arcBeziers, beziersToNurbs } from '../../src/edit/geom/nurbs';
import { NEG_Z, P, arc, ellipse, line, lw, newDoc, spline } from '../edit/make';
import { makeHarness } from '../cmds2/harness';
import { registerHelixCommands } from '../../src/app/helix';

const one = (r: ReturnType<typeof joinEntities>): Entity => [...(r.replace ?? []), ...(r.add ?? [])][0]!;
/** 폴리선 정점 [x, y, 볼록도, 시작 폭, 끝 폭](틀 정점은 frame일 때만) */
const verts = (e: Entity, frame = false): number[][] =>
  e.type === 'LWPOLYLINE'
    ? lwVertices(e).map((v) => [v.x, v.y, v.bulge, v.startWidth, v.endWidth])
    : polyVertices(e as PolylineEntity)
        .filter((v) => frame === !!(v.flags & 16))
        .map((v) => [v.location.x, v.location.y, v.bulge, v.startWidth, v.endWidth]);
const nearAll = (got: number[][], want: number[][], digits = 9): void => {
  expect(got.length).toBe(want.length);
  got.forEach((g, i) => want[i]!.forEach((w, j) => expect(g[j], `${i}번째 ${j}`).toBeCloseTo(w, digits)));
};
/** 조각 사이 접선의 꺾임(라디안) */
const kinks = (e: Entity): number[] => {
  const p = entityPath(e)!;
  return p.pieces.slice(1).map((q, i) => {
    const a = pieceTangent(p.pieces[i]!, 1);
    const b = pieceTangent(q, 0);
    return Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y));
  });
};
/** 같은 곡선인지(정의역을 고르게 나눈 점) */
const sameCurve = (a: SplineEntity, b: SplineEntity, tol = 1e-9): void => {
  const [m, n] = [splineNurbs(a)!, splineNurbs(b)!];
  const [[a0, a1], [b0, b1]] = [domain(m), domain(n)];
  for (let i = 0; i <= 40; i++) {
    const p = nurbsPoint(m, a0 + ((a1 - a0) * i) / 40);
    const q = nurbsPoint(n, b0 + ((b1 - b0) * i) / 40);
    expect(Math.hypot(p.x - q.x, p.y - q.y), `${i}`).toBeLessThan(tol);
  }
};
const tapered = (): LwPolylineEntity => {
  const w = [[0, 2], [2, 6], [6, 1], [0, 0]];
  return { ...lw([]), ...packLw([[0, 0], [10, 10], [20, 0], [30, 10]].map(([x, y], i) => ({ x: x!, y: y!, bulge: 0, startWidth: w[i]![0]!, endWidth: w[i]![1]! }))) } as LwPolylineEntity;
};

describe('PEDIT 맞춤·스플라인·비곡선화의 값', () => {
  const want = [[0, 0, 0, 0, 2], [10, 10, 0, 2, 6], [20, 0, 0, 6, 1], [30, 10, 0, 0, 0]];

  it('폭이 변하는 폴리선: 맞춤을 풀면 세그먼트마다의 폭이 그대로, 다시 맞춰도 같다', () => {
    const f = fitPolyline(tapered());
    // 첫 세그먼트 0 → 2의 가운데 폭은 1
    expect(verts(f)[0]!.slice(3)).toEqual([0, 1]);
    expect(verts(f)[1]!.slice(3)).toEqual([1, 2]);
    nearAll(verts(decurve(f)), want);
    nearAll(verts(fitPolyline(f as PolyEntity)), verts(f));
    nearAll(verts(decurve(splinePolyline(f as PolyEntity, 6, 4))), want);
  });

  it('반전한 뒤 풀면 폭도 반대 차례다(맞춤·스플라인 둘 다)', () => {
    const back = [[30, 10, 0, 1, 6], [20, 0, 0, 6, 2], [10, 10, 0, 2, 0], [0, 0, 0, 0, 0]];
    for (const e of [fitPolyline(tapered()), splinePolyline(tapered(), 6, 2)]) {
      const r = reverseEntity(e).replace![0] as PolyEntity;
      nearAll(verts(decurve(r)), back);
      nearAll(verts(decurve(reverseEntity(r).replace![0] as PolyEntity)).map((v) => v.slice(0, 2)), want.map((v) => v.slice(0, 2)));
    }
  });

  it('닫힌 폴리선: 틀이 없는 2D 폴리선과 맞춤 곡선도 뒤집고, 푼 뒤의 자리와 폭이 바로 뒤집은 것과 같다', () => {
    const w = [[0, 2], [2, 6], [6, 1], [1, 3]];
    const sq = { ...lw([], true), ...packLw([[0, 0], [10, 0], [10, 10], [0, 10]].map(([x, y], i) => ({ x: x!, y: y!, bulge: 0, startWidth: w[i]![0]!, endWidth: w[i]![1]! }))) } as LwPolylineEntity;
    const back = [[0, 0, 0, 3, 1], [0, 10, 0, 1, 6], [10, 10, 0, 6, 2], [10, 0, 0, 2, 0]];
    nearAll(verts(reverseEntity(decurve(fitPolyline(sq))).replace![0]!), back);
    for (const e of [fitPolyline(sq), splinePolyline(sq, 6, 2)]) nearAll(verts(decurve(reverseEntity(e).replace![0] as PolyEntity)), back);
  });

  it('현에 수직인 나란한 두 접선은 반원 둘, 기운 두 접선은 접선에 맞는 두 호', () => {
    const r = biarc({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 10, y: 0 }, { x: 0, y: 1 });
    expect([r.j.x, r.j.y, r.b0, r.b1].map((v) => +v.toFixed(9) + 0)).toEqual([5, 0, -1, 1]);
    // 뒤로 기운 나란한 접선(현에서 120°): 가운데에서 만나고 두 호의 사이각은 240°씩 — 볼록도 tan(60°)
    const t = { x: Math.cos((2 * Math.PI) / 3), y: Math.sin((2 * Math.PI) / 3) };
    const s = biarc({ x: 0, y: 0 }, t, { x: 10, y: 0 }, t);
    expect(s.j.x).toBeCloseTo(5, 9);
    expect(s.b0).toBeCloseTo(-Math.sqrt(3), 9);
    expect(s.b1).toBeCloseTo(Math.sqrt(3), 9);
  });

  it('측량 좌표에서도 맞춤의 볼록도가 같다: 폭 0.2·높이 0.05 지그재그의 첫 호는 tan(atan(1/2)/4)', () => {
    const b = Math.tan(Math.atan(0.5) / 4);
    for (const [x, y] of [[0, 0], [312345.678, 4123456.789], [5312345.678, 41234567.891]] as const) {
      const v = verts(fitPolyline(lw([[x, y], [x + 0.1, y + 0.05], [x + 0.2, y], [x + 0.3, y + 0.05]]) as LwPolylineEntity));
      expect(v[0]![2]).toBeCloseTo(-b, 6);
      expect(v[1]![2]).toBeCloseTo(-b, 6);
      expect(v[5]![2]).toBeCloseTo(b, 6);
    }
  });

  it('끝점을 처음에 겹쳐 그린 닫힌 정사각형도 외접원(반지름 5√2)이다', () => {
    for (const dup of [false, true]) {
      const f = fitPolyline(lw([[0, 0], [10, 0], [10, 10], [0, 10], ...(dup ? ([[0, 0]] as [number, number][]) : [])], true) as LwPolylineEntity);
      for (const p of entityPath(f)!.pieces) {
        if (p.k !== 'arc') continue;
        expect(p.r).toBeCloseTo(5 * Math.SQRT2, 9);
        expect(p.c.x).toBeCloseTo(5, 9);
      }
      expect(Math.max(...kinks(f))).toBeLessThan(1e-9);
    }
  });

  it('정점의 접선: 뒤집힌 평면의 폴리선에서도 화면에서 지정한 45°로 나간다', () => {
    for (const ext of [undefined, NEG_Z]) {
      const s = ext ? -1 : 1;
      const f = fitPolyline(setVertexTangent(lw([[0, 0], [s * 10, 0], [s * 20, 0]], false, ext) as LwPolylineEntity, 0, Math.PI / 4)!);
      const t = pieceTangent(entityPath(f)!.pieces[0]!, 0);
      expect(t.x).toBeCloseTo(Math.SQRT1_2, 9);
      expect(t.y).toBeCloseTo(Math.SQRT1_2, 9);
    }
  });

  it('음수 SPLINESEGS: 절댓값으로 나눈 같은 점들을 호로 매끈하게 잇고, 풀면 원래 정점', () => {
    const e = lw([[0, 0], [10, 10], [20, 0]]) as LwPolylineEntity;
    const plain = verts(splinePolyline(e, 5, 2));
    const bent = splinePolyline(e, 5, -2);
    const v = verts(bent);
    // 2차 곡선 (20t, 20t(1 − t)), 구간 1 × 2 → 점 셋(전과 같은 나누기)
    nearAll(v.filter((_, i) => i % 2 === 0).map((q) => q.slice(0, 2)), plain.map((q) => q.slice(0, 2)));
    expect(v.slice(0, -1).every((q) => q[2]! < 0)).toBe(true);
    expect(Math.max(...kinks(bent))).toBeLessThan(1e-9);
    const t = pieceTangent(entityPath(bent)!.pieces[0]!, 0);
    expect(t.y / t.x).toBeCloseTo(1, 9);
    nearAll(verts(decurve(bent)), [[0, 0, 0, 0, 0], [10, 10, 0, 0, 0], [20, 0, 0, 0, 0]]);
  });
});

describe('맞춤점 스플라인의 매듭 방식과 끝 접선', () => {
  const rect = [P(0, 0), P(100, 0), P(100, 10), P(0, 10)];
  /** 긴 변 100·짧은 변 10에서 아래로 처진 깊이 = 2차 도함수 m으로 m·h²/8 */
  const dip = { chord: 750 / 31, sqrt: (12.5 * 6 * Math.sqrt(10)) / (30 + Math.sqrt(10)), uniform: 15 / 8 };

  it('닫힌 곡선도 현 길이·제곱근·균일에 따라 다르다(긴 변의 처짐을 손셈과 견줌), 맞춤점을 지난다', () => {
    for (const k of ['chord', 'sqrt', 'uniform'] as const)
      for (const [ox, oy] of [[0, 0], [5312345.678, 41234567.891]] as const) {
        const s = makeFitSpline(entityDefaults(), rect.map((q) => P(q.x + ox, q.y + oy)), { knots: k, closed: true })!;
        const n = splineNurbs(s)!;
        const [a] = domain(n);
        const h = { chord: 100, sqrt: 10, uniform: 1 }[k];
        expect(nurbsPoint(n, a).y - oy, k).toBeCloseTo(0, 6);
        expect(nurbsPoint(n, a + h / 2).y - oy, k).toBeCloseTo(-dip[k], 6);
        expect(nurbsPoint(n, a + h).x - ox, k).toBeCloseTo(100, 6);
        expect(isPeriodicForm(s)).toBe(true);
        // 맞춤점을 제자리로 옮겨도 같은 곡선(매듭 방식을 기억한다)
        sameCurve(fitMove(s, 1, rect[1]! && { x: 100 + ox, y: oy })!, s, 1e-6);
      }
  });

  it('닫았다 다시 열면 매듭 방식까지 처음 곡선이다, 758차까지 그린 닫힌 곡선(매듭 비트 없음, 균일)은 고쳐도 균일 그대로', () => {
    const s = makeFitSpline(entityDefaults(), rect, { knots: 'sqrt' })!;
    sameCurve(openSpline(closeSpline(s)!)!, s);
    const old = { ...makeFitSpline(entityDefaults(), rect, { knots: 'uniform', closed: true })!, flags: 11 };
    sameCurve(fitMove(old, 1, { x: 100, y: 0 })!, old);
  });

  it('닫힌 곡선을 DXF·DWG로 쓰고 다시 열어도 같은 곡선', () => {
    const doc = createNewDocument('metric');
    const s = makeFitSpline(entityDefaults(), rect, { knots: 'chord', closed: true })!;
    s.handle = '7F01';
    doc.blocks.get(MODEL_SPACE)!.entities.push(s);
    for (const back of [readDxf(writeDxf(doc, { version: 'AC1032' }).data), readDwg(writeDwg(doc, { version: 'AC1032' }).data), readDwg(writeDwg(doc, { version: 'AC1015' }).data)]) {
      const e = back.blocks.get(MODEL_SPACE)!.entities.find((x) => x.type === 'SPLINE') as SplineEntity;
      expect(e.flags & 1).toBe(1);
      sameCurve(e, s);
    }
  });

  it('끝 접선은 매듭 매개변수에 대한 도함수: 2배로 키우면 현 1배·제곱근 √2배·균일 2배, 옮기고 돌려도 크기 그대로', () => {
    for (const [knots, k] of [['chord', 1], ['sqrt', Math.SQRT2], ['uniform', 2]] as const) {
      const s = { ...makeFitSpline(entityDefaults(), [P(0, 0), P(100, 0), P(200, 50)], { knots, startTangent: P(12, 30), endTangent: P(0, 7) })!, handle: '1' } as SplineEntity;
      const big = transformEntity(s, affScale(2), newDoc()).replace![0] as SplineEntity;
      expect(big.startTangent!.x, knots).toBeCloseTo(12 * k, 9);
      expect(big.endTangent!.y, knots).toBeCloseTo(7 * k, 9);
      const turned = transformEntity(s, affRotate(Math.PI / 2), newDoc()).replace![0] as SplineEntity;
      expect(turned.startTangent!.x, knots).toBeCloseTo(-30, 9);
      const moved = transformEntity(s, affTranslate(5, 6), newDoc()).replace![0] as SplineEntity;
      expect(moved.startTangent, knots).toEqual(P(12, 30));
      for (const e of [big, turned, moved]) {
        // 맞춤점에서 다시 구한 곡선이 지금 곡선과 같아 DWG에도 맞춤점 자료로 간다
        expect(dwgSplinePlan(e, true).kind, knots).toBe('fit');
        const f = splineFit(e)[1]!;
        sameCurve(fitMove(e, 1, { x: f.x, y: f.y })!, e, 1e-7);
      }
    }
  });
});

describe('SPLINEDIT 순서 올리기·정점 추가', () => {
  const pts = [P(0, 0), P(5, 10), P(10, -5), P(15, 5), P(20, 0)];
  /** 안쪽 매듭의 가장 큰 겹침 */
  const mult = (e: SplineEntity): number => {
    const [a, b] = domain(splineNurbs(e)!);
    return Math.max(...e.knots.map((k) => (k > a + 1e-9 && k < b - 1e-9 ? e.knots.filter((v) => Math.abs(v - k) < 1e-9).length : 0)));
  };

  it('구간 둘인 3차를 4차로 올리면 조정점 7개(다섯 + 구간 수), 매끈함이 남아 정점을 옮겨도 꺾이지 않는다', () => {
    const s = makeCvSpline(entityDefaults(), pts, 3)!;
    const u = elevateOrder(s, 5)!;
    expect([u.degree, ctrlCount(u), mult(u)]).toEqual([4, 7, 2]);
    sameCurve(u, s);
    // 첫 조정점 다음은 (1·P0 + 3·P1)/4
    nearAll([[splineCtrl(u)[1]!.x, splineCtrl(u)[1]!.y]], [[3.75, 7.5]]);
    const six = elevateOrder(s, 7)!;
    expect([six.degree, ctrlCount(six)]).toEqual([6, 11]);
    sameCurve(six, s);
  });

  it('닫힌 주기 곡선은 올려도, 정점을 더해도 주기 그대로다', () => {
    const c = closeSpline(makeCvSpline(entityDefaults(), pts, 3)!)!;
    const u = elevateOrder(c, 5)!;
    expect(isPeriodicForm(u)).toBe(true);
    // 구간 다섯 × 2 + 차수 4
    expect(ctrlCount(u)).toBe(14);
    sameCurve(u, c);
    const q = nurbsPoint(splineNurbs(c)!, domain(splineNurbs(c)!)[0] + 1.4);
    const a = cvAdd(c, q)!;
    expect(ctrlCount(a)).toBe(ctrlCount(c) + 1);
    expect(isPeriodicForm(a)).toBe(true);
    sameCurve(a, c);
  });

  it('가중치가 있는 곡선(4분원)을 올려도 원 위에 있다', () => {
    const n = elevateNurbs(beziersToNurbs(arcBeziers({ x: 0, y: 0 }, 5, 0, Math.PI, 0))!, 2);
    expect(n.degree).toBe(4);
    const [a, b] = domain(n);
    for (let i = 0; i <= 20; i++) {
      const p = nurbsPoint(n, a + ((b - a) * i) / 20);
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(5, 9);
    }
  });
});

describe('JOIN의 값', () => {
  it('닿음 거리는 도형 크기로: 측량 좌표에서 4 mm 떨어진 두 선은 닿은 것이 아니고, 정확히 닿은 것은 잇는다', () => {
    for (const [x, y] of [[0, 0], [5e6, 4e6], [5312345.678, 41234567.891]] as const) {
      expect(joinEntities([line(x, y, x + 10, y), line(x + 10.004, y, x + 10.004, y + 5)]).message, `${x}`).toBe('결합할 수 있는 객체가 없습니다.');
      expect(joinEntities([line(x, y, x + 10, y), line(x + 12, y + 0.003, x + 20, y + 0.003)]).message, `${x}`).toBe('결합할 수 있는 객체가 없습니다.');
      // 호의 끝은 중심·반지름·각에서 셈한 값이라 반올림이 있다
      const r = one(joinEntities([line(x, y, x + 10, y), arc(x + 10, y + 5, 5, 270, 360), line(x + 15, y + 5, x + 15, y + 9)]));
      expect(r.type, `${x}`).toBe('LWPOLYLINE');
      expect(lwVertices(r as LwPolylineEntity).length).toBe(4);
      // 틈이 있는 일직선 선은 하나로
      const l = one(joinEntities([line(x, y, x + 10, y), line(x + 20, y, x + 30, y)])) as LineEntity;
      expect(l.end.x - l.start.x).toBeCloseTo(30, 6);
    }
  });

  it('장축을 반대로 적었거나 평면을 뒤집은 같은 타원의 호도 타원 호 하나, 높이가 다르면 잇지 않는다', () => {
    const a = () => ellipse(0, 0, 10, 0, 0.5, 0, 1);
    const flipped = { ...ellipse(0, 0, 10, 0, 0.5, -3, -2), extrusion: NEG_Z } as Entity;
    const both = { ...ellipse(0, 0, -10, 0, 0.5, Math.PI - 3, Math.PI - 2), extrusion: NEG_Z } as Entity;
    for (const b of [ellipse(0, 0, 10, 0, 0.5, 2, 3), ellipse(0, 0, -10, 0, 0.5, 2 + Math.PI, 3 + Math.PI), flipped, both]) {
      const r = one(joinEntities([a(), b])) as EllipseEntity;
      expect(r.type).toBe('ELLIPSE');
      expect(r.startParam).toBeCloseTo(0, 9);
      expect(r.endParam).toBeCloseTo(3, 9);
    }
    const high = ellipse(0, 0, 10, 0, 0.5, 2, 3) as EllipseEntity;
    high.center = P(0, 0, 5);
    expect(joinEntities([a(), high]).message).toBe('결합할 수 있는 객체가 없습니다.');
  });

  it('스플라인에 선을 이어도 스플라인 안쪽은 매끈한 그대로(조정점은 선의 몫 셋만 늘어난다)', () => {
    const s = spline([[0, 0], [5, 10], [10, -5], [15, 5], [20, 0], [25, 5]]);
    const r = one(joinEntities([s, line(25, 5, 40, 5)])) as SplineEntity;
    expect([r.type, r.degree, ctrlCount(r)]).toEqual(['SPLINE', 3, 9]);
    const [a, b] = domain(splineNurbs(r)!);
    const inner = r.knots.filter((k) => k > a + 1e-9 && k < b - 1e-9);
    // 원래 안쪽 매듭 둘은 하나씩, 이은 자리만 셋
    expect([...new Set(inner)].map((k) => inner.filter((v) => v === k).length)).toEqual([1, 1, 3]);
    const p = flattenPath(entityPath(r)!, 0.01);
    expect(Math.max(...p.map((q) => q.x))).toBeCloseTo(40, 9);
  });

  it('퍼지 결합 연장(E): 만나는 점까지 자르면 끝 세그먼트가 사라지는 자리는 잇지 않는다(모두(B)는 선을 더한다)', () => {
    const pair = () => [lw([[0, 0], [9, 0]]), lw([[10, 1], [30, 3]])] as PolyEntity[];
    const e = fuzzJoinPrep(pair(), 2, 'E');
    expect(e.joined).toBe(0);
    nearAll(e.polys.flatMap((p) => verts(p)).map((v) => v.slice(0, 2)), [[0, 0], [9, 0], [10, 1], [30, 3]]);
    const b = fuzzJoinPrep(pair(), 2, 'B');
    expect([b.joined, b.bridges.length]).toEqual([1, 1]);
    // 넘어간 끝은 전처럼 자른다
    nearAll(fuzzJoinPrep([lw([[0, 0], [11, 0]]), lw([[10, -1], [10, 10]])] as PolyEntity[], 2, 'E').polys.flatMap((p) => verts(p)).map((v) => v.slice(0, 2)), [[0, 0], [10, 0], [10, 0], [10, 10]]);
  });
});

describe('HELIX의 값', () => {
  const helix = async (inputs: string[], angle = 0) => {
    const h = makeHarness((d) => {
      if (!angle) return;
      d.header.set('$UCSXDIR', { x: Math.cos(angle), y: Math.sin(angle), z: 0 });
      d.header.set('$UCSYDIR', { x: -Math.sin(angle), y: Math.cos(angle), z: 0 });
    });
    registerHelixCommands(h.app);
    await h.run('HELIX', inputs);
    return { h, e: h.doc.blocks.get(MODEL_SPACE)!.entities.find((x) => x.type === 'SPLINE') as SplineEntity | undefined };
  };

  it('회전 높이 5를 정하고 높이 20을 주면 회전 수 4 — 높이가 따로 곱해지지 않는다', async () => {
    const { e } = await helix(['0,0', '10', '10', 'H', '5', '20']);
    expect(e!.helix).toMatchObject({ turns: 4, turnHeight: 5, radius: 10 });
    const c = splineCtrl(e!);
    expect(c[c.length - 1]!.z).toBeCloseTo(20, 9);
    expect(fitCount(e!)).toBe(0);
    // 조각 하나가 4분의 1 바퀴
    expect(c.length).toBe(4 * 4 * 3 + 1);
  });

  it('회전 수를 정하면 회전 높이는 받지 않고 알린다: 높이 / 회전 수가 회전 높이다', async () => {
    const { h, e } = await helix(['0,0', '10', '5', 'T', '8', 'H', '20']);
    expect(h.printed).toContain('회전 수를 정한 나선에는 회전 높이를 지정할 수 없습니다.');
    expect(e!.helix).toMatchObject({ turns: 8, turnHeight: 2.5 });
  });

  it('반지름을 치면 시작점은 돌린 UCS의 X축 쪽', async () => {
    const { e } = await helix(['0,0', '10', '10', 'T', '3', '15'], Math.PI / 6);
    expect(e!.helix!.start.x).toBeCloseTo(10 * Math.cos(Math.PI / 6), 9);
    expect(e!.helix!.start.y).toBeCloseTo(5, 9);
  });
});

/** 전에도 맞던 것 */
describe('그대로인 값', () => {
  it('−Z 호는 틈을 건너 한 호로', () => {
    const r = one(joinEntities([arc(0, 0, 5, 0, 30), arc(0, 0, 5, 90, 120, NEG_Z)])) as ArcEntity;
    expect([r.type, r.radius]).toEqual(['ARC', 5]);
    expect(r.endAngle - r.startAngle).toBeCloseTo(Math.PI / 2, 9);
  });
  it('원 위 네 점의 맞춤은 그 원 위의 호 여섯', () => {
    const at = (d: number) => [10 * Math.cos((d * Math.PI) / 180), 10 * Math.sin((d * Math.PI) / 180)] as [number, number];
    const f = fitPolyline(lw([at(0), at(40), at(110), at(150)]) as LwPolylineEntity);
    const pcs = entityPath(f)!.pieces;
    expect(pcs.length).toBe(6);
    for (const p of pcs) expect(p.k === 'arc' && Math.hypot(p.c.x, p.c.y) < 1e-9 && Math.abs(p.r - 10) < 1e-9).toBe(true);
  });
});
