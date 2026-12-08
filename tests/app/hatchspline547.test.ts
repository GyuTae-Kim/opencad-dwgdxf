/**
 * 547차: 546차가 그리기(geom/curves.ts findSpan)에서 고친 꼴이 해치 경계 찾기(edit/hatch/curves.ts findSpan → deBoor)에 남았다.
 * 시작 매듭이 차수 + 1번을 넘게 겹친 스플라인(시작 배수 p + 2 이상)은 첫 조정점의 기저 함수가 0이라 그 조정점은 곡선 위에 없다.
 * 그런데 findSpan이 u = U[p]에서 길이 0인 구간(p)을 골라 deBoor가 그 조정점을 내, 해치 곡선의 첫 표본(t0)이 곡선 위에 없는 점이 됐다
 * (경계 꺾은선의 첫 마디·닫힘 판정·경계 찾기). 고침: 546차와 같은 findSpan(길이가 있는 첫 구간)을 함께 쓴다.
 * 보간(edit/geom/nurbs.ts interpolate)은 매듭을 스스로 지어(앞 p + 1개 0) 밖에서 온 시작 배수 p + 2가 없다 — 첫 맞춤점 p + 1개가
 * 겹친 꼴만 그렇게 되고, 그때도 NaN 없이 끝나는지 본다.
 * - DXF 글로 만든 작은 도면을 리더(readDxf)로 읽어 해치 곡선(entitiesToCurves·sampleCurve)과 경계 찾기(detectBoundary)를 본다(546차 꼴).
 * - 곡선 점의 기준은 매듭 끝을 이미 바르게 세는 편집 NURBS(edit/geom/nurbs.ts nurbsPoint)다.
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE as MS, type CadDocument, type HatchPath } from '../../src/core/model';
import { hatchEdges } from '../../src/core/hatchedges';
import { readDxf } from '../../src/io/dxf/reader';
import { nurbsPoints } from '../../src/geom/curves';
import { entitiesToCurves, pointAt, sampleCurve, splineSub, type SplineCurve } from '../../src/edit/hatch/curves';
import { detectBoundary } from '../../src/edit/hatch/boundary';
import { interpolate, nurbsPoint, type Nurbs } from '../../src/edit/geom/nurbs';

type Pair = [number, number];
/** 객체 하나의 DXF 글 줄(층 0) */
const ent = (type: string, pairs: Pair[]): string[] => ['0', type, '8', '0', ...pairs.flatMap(([c, v]) => [String(c), String(v)])];
/** 열린 스플라인(평면 깃발 8 · 차수 71 · 매듭 40 · 조정점 10·20·30) */
const spline = (degree: number, knots: number[], ctrl: Pair[]): string[] =>
  ent('SPLINE', [
    [70, 8],
    [71, degree],
    [72, knots.length],
    [73, ctrl.length],
    [74, 0],
    ...knots.map((k): Pair => [40, k]),
    ...ctrl.flatMap(([x, y]): Pair[] => [[10, x], [20, y], [30, 0]]),
  ]);
const line = (a: Pair, b: Pair): string[] => ent('LINE', [[10, a[0]], [20, a[1]], [30, 0], [11, b[0]], [21, b[1]], [31, 0]]);

/** 기여 0인 조정점을 둘 자리(곡선에서 멀리 — 곡선은 모두 x ≥ 0, y ≥ 0) */
const FAR: Pair = [-10, -10];
const C4: Pair[] = [[0, 0], [1, 2], [3, 2], [4, 0]];
const Q3: Pair[] = [[0, 0], [2, 2], [4, 0]];
const CUBIC = spline(3, [0, 0, 0, 0, 1, 1, 1, 1], C4);
const QUAD = spline(2, [0, 0, 0, 1, 1, 1], Q3);
/** 아치 밑변(아치 + 밑변 = 닫힌 영역, 안쪽 점 (2, 0.5)) */
const BASE = line([4, 0], [0, 0]);
/** 첫·끝 조정점이 같은 닫힌 3차(y = x에 대칭, 안쪽 점 (2, 2)) */
const SQ: Pair[] = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]];
const LOOP = spline(3, [0, 0, 0, 0, 1, 2, 2, 2, 2], SQ);

function readDoc(...es: string[][]): CadDocument {
  const text = ['0', 'SECTION', '2', 'ENTITIES', ...es.flat(), '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  return readDxf(new TextEncoder().encode(text));
}
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;
const toNurbs = (degree: number, knots: number[], ctrl: readonly { x: number; y: number }[], weights?: number[]): Nurbs => ({
  degree,
  knots,
  ctrl: ctrl.map((q) => ({ x: q.x, y: q.y, z: 0 })),
  weights,
});

/** 해치 곡선(첫 객체): 첫 표본 · 닫힘 · 곡선 밖(x 또는 y < 0) 표본 수 · 편집 NURBS 점과 어긋난 매개변수 수(t0~t1 11곳) */
function curveOf(e: string[]): { first: Pair; closed: boolean; out: number; off: number } {
  const doc = readDoc(e);
  const c = entitiesToCurves(doc, doc.blocks.get(MS)!.entities).curves[0] as SplineCurve;
  sampleCurve(c, 1e-3);
  const n = toNurbs(c.deg, c.knots, c.ctrl, c.w);
  let off = 0;
  for (let i = 0; i <= 10; i++) {
    const u = c.t0 + ((c.t1 - c.t0) * i) / 10;
    const a = pointAt(c, u);
    const b = nurbsPoint(n, u);
    if (Math.hypot(a.x - b.x, a.y - b.y) > 1e-9) off++;
  }
  const out = c.xs.filter((x, i) => !(x >= -1e-9 && c.ys[i]! >= -1e-9)).length;
  return { first: [r6(c.xs[0]!), r6(c.ys[0]!)], closed: c.closed, out, off };
}

/** 경계 경로를 점으로(선 끝점 · 스플라인은 그리기와 같은 nurbsPoints · 폴리선 꼭짓점) */
function flat(paths: readonly HatchPath[]): Pair[] {
  const out: Pair[] = [];
  for (const p of paths) {
    if (p.polyline) {
      const v = p.polyline.verts;
      for (let i = 0; i < v.length; i += 3) out.push([v[i]!, v[i + 1]!]);
      continue;
    }
    for (const e of hatchEdges(p)) {
      if (e.type === 'line') out.push([e.start.x, e.start.y], [e.end.x, e.end.y]);
      else if (e.type === 'spline') {
        const q = nurbsPoints(e.degree, e.knots, e.controlPoints.map((c) => ({ x: c.x, y: c.y, z: 0 })), e.weights, 1e-3);
        for (let i = 0; i < q.length; i += 3) out.push([q[i]!, q[i + 1]!]);
      } else out.push([NaN, NaN]); // 이 시험의 경계에는 호·타원이 없다
    }
  }
  return out;
}

/** 안쪽 점 경계 찾기(HATCH·BOUNDARY 「점 선택」): 찾음 · 경로 수 · 곡선 밖(x 또는 y < 0) 점 수 · 범위(0.01) */
function boundary(pick: Pair, ...es: string[][]): { found: boolean; paths: number; out: number; box: number[] } {
  const doc = readDoc(...es);
  const r = detectBoundary(doc, doc.blocks.get(MS)!.entities, { x: pick[0], y: pick[1] });
  if (!r) return { found: false, paths: 0, out: 0, box: [] };
  const pts = flat(r.paths);
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  return {
    found: true,
    paths: r.paths.length,
    out: pts.filter(([x, y]) => !(x >= -1e-9 && y >= -1e-9)).length,
    box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((v) => Math.round(v * 100) / 100),
  };
}

describe('547차: 시작 매듭이 차수 + 1번을 넘게 겹친 스플라인 — 해치 경계 찾기가 곡선 위에 없는 첫 조정점을 세지 않음', () => {
  it('대조 — 보통 3차·2차·닫힌 3차는 첫 표본이 첫 조정점, 곡선 밖 0, 경계를 찾음', () => {
    expect(curveOf(CUBIC)).toEqual({ first: [0, 0], closed: false, out: 0, off: 0 });
    expect(curveOf(QUAD)).toEqual({ first: [0, 0], closed: false, out: 0, off: 0 });
    expect(curveOf(LOOP)).toEqual({ first: [0, 0], closed: true, out: 0, off: 0 });
    for (const e of [CUBIC, QUAD]) expect(boundary([2, 0.5], e, BASE)).toMatchObject({ found: true, out: 0 });
    expect(boundary([2, 2], LOOP)).toMatchObject({ found: true, out: 0 });
  });

  it.each<[string, string[], string[]]>([
    ['3차 시작 배수 5', spline(3, [0, 0, 0, 0, 0, 1, 1, 1, 1], [FAR, ...C4]), CUBIC],
    ['3차 시작 배수 6', spline(3, [0, 0, 0, 0, 0, 0, 1, 1, 1, 1], [FAR, FAR, ...C4]), CUBIC],
    ['2차 시작 배수 4', spline(2, [0, 0, 0, 0, 1, 1, 1], [FAR, ...Q3]), QUAD],
  ])('%s — 해치 곡선(첫 표본·곡선 밖·점)과 아치 경계가 기여 0인 조정점을 뺀 보통 스플라인과 같다', (_, e, same) => {
    expect(boundary([2, 0.5], e, BASE)).toEqual(boundary([2, 0.5], same, BASE));
    expect(curveOf(e)).toEqual(curveOf(same));
  });

  it('닫힌 3차 시작 배수 5 — 닫힘 판정과 경계가 보통 닫힌 스플라인과 같다', () => {
    const e = spline(3, [0, 0, 0, 0, 0, 1, 2, 2, 2, 2], [FAR, ...SQ]);
    expect(boundary([2, 2], e)).toEqual(boundary([2, 2], LOOP));
    expect(curveOf(e)).toEqual(curveOf(LOOP));
  });

  it('시작 매듭 배수 2 < p인 고정 안 된 스플라인(U[p] = U[p + 1]) — 해치 점과 부분 곡선(매듭 넣기)이 편집 NURBS 점과 같다(고치기 전·뒤 같은 구간 몫)', () => {
    const doc = readDoc(spline(3, [0, 1, 1.5, 2, 2, 3, 4, 5, 6], [[0, 0], [1, 2], [3, 2], [4, 0], [6, 1]]));
    const c = entitiesToCurves(doc, doc.blocks.get(MS)!.entities).curves[0] as SplineCurve;
    const whole = toNurbs(c.deg, c.knots, c.ctrl, c.w);
    const part = splineSub(c, 2, 2.5);
    const sub = toNurbs(part.degree, part.knots, part.ctrl, part.weights);
    let bad = 0;
    for (let i = 0; i <= 10; i++) {
      const u = 2 + 0.05 * i;
      const a = pointAt(c, u);
      const b = nurbsPoint(whole, u);
      const s = nurbsPoint(sub, u);
      if (Math.hypot(a.x - b.x, a.y - b.y) > 1e-9 || Math.hypot(s.x - b.x, s.y - b.y) > 1e-9) bad++;
    }
    expect([c.t0, c.t1, bad]).toEqual([2, 3, 0]);
  });

  it('보간 — 매듭을 스스로 지어 시작 배수 p + 1(밖에서 온 p + 2 없음), 첫 맞춤점 p + 1개가 겹친 꼴(p + 2)도 NaN 없이 끝남', () => {
    const pts = (xy: Pair[]) => xy.map(([x, y]) => ({ x, y, z: 0 }));
    const c = interpolate(pts([[0, 0], [1, 2], [3, 2], [4, 0], [6, 1]]))!;
    expect([c.knots[3], c.knots[4]! > c.knots[3]!]).toEqual([0, true]);
    const a = nurbsPoint(c, 0);
    const b = nurbsPoint(c, 1);
    expect([r6(a.x), r6(a.y), r6(b.x), r6(b.y)]).toEqual([0, 0, 6, 1]);
    const d = interpolate(pts([[0, 0], [0, 0], [0, 0], [0, 0], [4, 1]]));
    const nan = d ? d.ctrl.flatMap((q) => [q.x, q.y, q.z]).filter((x) => !Number.isFinite(x)).length : 0;
    expect(nan).toBe(0);
  });
});
