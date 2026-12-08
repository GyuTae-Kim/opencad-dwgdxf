/**
 * 546차: SPLINE 매듭 벡터의 끝 매듭이 차수 + 1번을 넘게 겹친 꼴(시작·끝 배수 p + 2 이상)은 맨 끝 조정점의 기저 함수가
 * 0이라(그 함수가 받치는 매듭 구간의 길이가 0) 그 조정점은 곡선 위에 없다. 그런데 그리기(geom/curves.ts findSpan → deBoor)가
 * u = U[p]·U[n]에서 길이 0인 구간을 골라 그 조정점을 첫·끝 점으로 셌다 — 곡선 끝에서 그 조정점까지 없는 곧은 선분이 그려졌다.
 * 고침: findSpan이 양 끝에서도 길이가 있는 구간을 고른다(NURBS 정의 — 매개변수 범위 [U[p], U[n]]). 보통 매듭(끝 배수 p + 1)은 같은 구간이다.
 * 안 매듭이 차수 + 1번 넘게 겹친 꼴(양쪽 조정점이 다르면 곡선이 끊김)은 옛 동작 그대로 둔다(결정 거리 — AutoCAD 결합·편집이
 * 그 꼴을 만드는지 모름): 이 시험은 그 그림이 바뀌지 않고 NaN이 없는 것만 본다.
 * - DXF 글로 만든 작은 도면을 리더(readDxf)로 읽어 그리기(buildSpace)와 곡선 점(nurbsPoints)을 함께 본다(523·526차 꼴).
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE as MS, type SplineEntity } from '../../src/core/model';
import { readDxf } from '../../src/io/dxf/reader';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { nurbsPoints } from '../../src/geom/curves';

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

/** 기여 0인 조정점을 둘 자리(곡선에서 멀리) */
const FAR: Pair = [-10, -10];
const C4: Pair[] = [[0, 0], [1, 2], [3, 2], [4, 0]];
const Q3: Pair[] = [[0, 0], [2, 2], [4, 0]];
const CUBIC = spline(3, [0, 0, 0, 0, 1, 1, 1, 1], C4);
const QUAD = spline(2, [0, 0, 0, 1, 1, 1], Q3);

function readOne(e: string[]): SplineEntity {
  const text = ['0', 'SECTION', '2', 'ENTITIES', ...e, '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  const doc = readDxf(new TextEncoder().encode(text));
  return doc.blocks.get(MS)!.entities[0] as SplineEntity;
}
/** 곡선 점(그리기와 같은 nurbsPoints) · NaN 수 · 길이 2 넘는 선분 수(이 시험의 곡선은 모두 고르게 나뉘어 한 토막이 1보다 짧다) */
function look(e: string[]): { xy: Pair[]; nan: number; bridges: number } {
  const s = readOne(e);
  const v = s.controlVerts;
  const ctrl = [];
  for (let i = 0; i < v.length; i += 3) ctrl.push({ x: v[i]!, y: v[i + 1]!, z: v[i + 2]! });
  const p = nurbsPoints(s.degree, s.knots, ctrl, s.weights, 1e-3);
  const xy: Pair[] = [];
  for (let i = 0; i < p.length; i += 3) xy.push([Math.round(p[i]! * 1e6) / 1e6, Math.round(p[i + 1]! * 1e6) / 1e6]);
  let bridges = 0;
  for (let i = 1; i < xy.length; i++) if (Math.hypot(xy[i]![0] - xy[i - 1]![0], xy[i]![1] - xy[i - 1]![1]) > 2) bridges++;
  return { xy, nan: p.filter((x) => !Number.isFinite(x)).length, bridges };
}
/** 그리기 결과: 선분 수 · 그린 범위의 왼·아래 · 경고 */
function draw(e: string[]): { segs: number; xmin: number; ymin: number; warns: string[] } {
  const text = ['0', 'SECTION', '2', 'ENTITIES', ...e, '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  const doc = readDxf(new TextEncoder().encode(text));
  const s = buildSpace(doc, MS, { text: new TextEngine(null) });
  const drawn = s.list.chunks.filter((c) => c.segCount > 0);
  return {
    segs: s.list.chunks.reduce((a, c) => a + c.segCount, 0),
    xmin: Math.round(Math.min(...drawn.map((c) => c.minX)) * 1000) / 1000,
    ymin: Math.round(Math.min(...drawn.map((c) => c.minY)) * 1000) / 1000,
    warns: [...doc.warnings.map((w) => w.code), ...s.warnings.map((w) => w.code)],
  };
}

describe('546차: 끝 매듭이 차수 + 1번을 넘게 겹친 스플라인 — 기여 0인 끝 조정점까지 없는 선분을 그리지 않음', () => {
  it('대조 — 보통 3차·2차 스플라인은 끝 조정점에서 시작·끝나고 없는 선분 0', () => {
    for (const [e, last] of [[CUBIC, [4, 0]], [QUAD, [4, 0]]] as const) {
      const r = look(e);
      expect([r.nan, r.bridges, r.xy[0], r.xy.at(-1)]).toEqual([0, 0, [0, 0], last]);
    }
  });

  it.each<[string, string[], string[]]>([
    ['3차 시작 배수 5', spline(3, [0, 0, 0, 0, 0, 1, 1, 1, 1], [FAR, ...C4]), CUBIC],
    ['3차 끝 배수 5', spline(3, [0, 0, 0, 0, 1, 1, 1, 1, 1], [...C4, FAR]), CUBIC],
    ['3차 양 끝 배수 5', spline(3, [0, 0, 0, 0, 0, 1, 1, 1, 1, 1], [FAR, ...C4, FAR]), CUBIC],
    ['3차 시작 배수 6', spline(3, [0, 0, 0, 0, 0, 0, 1, 1, 1, 1], [FAR, FAR, ...C4]), CUBIC],
    ['2차 시작 배수 4', spline(2, [0, 0, 0, 0, 1, 1, 1], [FAR, ...Q3]), QUAD],
    ['2차 끝 배수 4', spline(2, [0, 0, 0, 1, 1, 1, 1], [...Q3, FAR]), QUAD],
  ])('%s — 곡선 점이 기여 0인 조정점을 뺀 보통 스플라인과 같고, 그린 범위도 같다', (_, e, same) => {
    const r = look(e);
    expect([r.nan, r.bridges]).toEqual([0, 0]);
    expect(r.xy).toEqual(look(same).xy);
    expect(draw(e)).toEqual(draw(same));
  });

  it('안 매듭 배수 p + 1이고 양쪽 조정점이 겹침(결합 꼴 — 이어진 곡선) — 그대로 이어 그림', () => {
    const r = look(spline(3, [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2], [...C4, [4, 0], [5, -2], [7, -2], [8, 0]]));
    expect([r.nan, r.bridges, r.xy[0], r.xy.at(-1)]).toEqual([0, 0, [0, 0], [8, 0]]);
    expect(r.xy).toContainEqual([4, 0]);
  });

  it('안 매듭 배수 p + 1·p + 2이고 양쪽 조정점이 다름(끊긴 곡선) — 옛 동작 그대로(결정 거리): NaN 없음, 기여 0인 가운데 조정점은 그리지 않음', () => {
    const cut = look(spline(3, [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2], [...C4, [10, 0], [11, 2], [13, 2], [14, 0]]));
    expect([cut.nan, cut.bridges, cut.xy[0], cut.xy.at(-1)]).toEqual([0, 1, [0, 0], [14, 0]]);
    const mid = look(spline(3, [0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2], [...C4, [50, 50], [10, 0], [11, 2], [13, 2], [14, 0]]));
    expect([mid.nan, mid.bridges, mid.xy.some(([x, y]) => x > 20 || y > 20)]).toEqual([0, 1, false]);
  });
});
