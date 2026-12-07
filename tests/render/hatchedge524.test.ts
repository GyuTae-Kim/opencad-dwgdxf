/**
 * 524차: 해치 경계 변의 값이 규격 밖이면 — 호 변 반지름 0·음수, 타원 변 축비 0·음수·주축 길이 0, 스플라인 변 차수 0·음수·조정점 하나 이하 —
 * 경계 고리 만들기(render/hatch.ts pathLoop → geom/curves.ts arcPoints·ellipsePoints·nurbsPoints)가 그 값을 그대로 받아
 * 호를 중심 건너편에, 타원 반쪽을 장축 건너편에, 스플라인을 조정점 꺾은선(차수를 1로 올림)이나 점 하나로 만들어 다른 모양으로 칠하거나,
 * 넓이 0 고리로 말없이 사라지게 했다 — 모두 경고 없이(522·523차가 객체 CIRCLE·ARC·ELLIPSE·SPLINE에서 고친 꼴의 해치 경계 쪽).
 * 고침: 그런 변이 하나라도 든 해치는 그리지 않고 다른 객체처럼(522·523차 꼴) entity.failed로 센다.
 * - DXF 글로 만든 작은 도면을 리더(readDxf)로 읽어 읽기와 그리기를 함께 본다(단색 해치 — 삼각형 수).
 * - 타원 변 축비 1 초과와 매듭 수가 맞지 않는 스플라인 변(고른 매듭으로 그림)은 결정 거리라 이 시험 밖이다.
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE as MS } from '../../src/core/model';
import { readDxf } from '../../src/io/dxf/reader';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';

type Pair = [number, number | string];
type XY = [number, number];
/** 객체 하나의 DXF 글 줄(층 0) */
const ent = (type: string, pairs: Pair[]): string[] => ['0', type, '8', '0', ...pairs.flatMap(([c, v]) => [String(c), String(v)])];
/** 변 경계 경로 하나(92 깃발 1 — 다각형 아님 · 93 변 수 · 끝에 원본 경계 수 97 0) */
const path = (...edges: Pair[][]): Pair[] => [[92, 1], [93, edges.length], ...edges.flat(), [97, 0]];
/** 단색 해치(70 1) */
const hatch = (...paths: Pair[][]): string[] =>
  ent('HATCH', [[10, 0], [20, 0], [30, 0], [2, 'SOLID'], [70, 1], [71, 0], [91, paths.length], ...paths.flat(), [75, 0], [76, 1], [98, 0]]);
const line = (x0: number, y0: number, x1: number, y1: number): Pair[] => [[72, 1], [10, x0], [20, y0], [11, x1], [21, y1]];
/** 반시계 호 변(각도는 도) */
const arc = (cx: number, cy: number, r: number, sa: number, ea: number): Pair[] => [[72, 2], [10, cx], [20, cy], [40, r], [50, sa], [51, ea], [73, 1]];
/** 반시계 타원 변(장축 끝 mx·my는 중심에서, 각도는 도) */
const ell = (cx: number, cy: number, mx: number, my: number, ratio: number, sa: number, ea: number): Pair[] =>
  [[72, 3], [10, cx], [20, cy], [11, mx], [21, my], [40, ratio], [50, sa], [51, ea], [73, 1]];
/** 스플라인 변(94 차수 · 95 매듭 수 · 96 조정점 수 · 97 맞춤점 수 — R2010부터) */
const spl = (degree: number, knots: number[], ctrl: XY[], fit: XY[] = []): Pair[] => [
  [72, 4], [94, degree], [73, 0], [74, 0], [95, knots.length], [96, ctrl.length],
  ...knots.map((k): Pair => [40, k]),
  ...ctrl.flatMap(([x, y]): Pair[] => [[10, x], [20, y]]),
  [97, fit.length],
  ...fit.flatMap(([x, y]): Pair[] => [[11, x], [21, y]]),
];

const CUBIC_KNOTS = [0, 0, 0, 0, 1, 1, 1, 1];
const ARCH: XY[] = [[4, 0], [3, 3], [1, 3], [0, 0]];

const CIRCLE = hatch(path(arc(0, 0, 2, 0, 360)));
const SEMI = hatch(path(arc(0, 0, 2, 0, 180), line(-2, 0, 2, 0)));
const ELLIPSE = hatch(path(ell(0, 0, 3, 0, 0.5, 0, 360)));
const HALF_ELLIPSE = hatch(path(ell(0, 0, 3, 0, 0.5, 0, 180), line(-3, 0, 3, 0)));
const SPLINE = hatch(path(line(0, 0, 4, 0), spl(3, CUBIC_KNOTS, ARCH)));
const FIT = hatch(path(line(0, 0, 4, 0), spl(3, [], [], [[4, 0], [2, 2], [0, 0]])));

type Drawn = { segs: number; tris: number; read: string[]; warns: string[] };
function draw(...list: string[][]): Drawn {
  const text = [
    '0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1024', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES', ...list.flat(), '0', 'ENDSEC', '0', 'EOF', '',
  ].join('\n');
  const doc = readDxf(new TextEncoder().encode(text));
  const s = buildSpace(doc, MS, { text: new TextEngine(null) });
  return {
    segs: s.list.chunks.reduce((a, c) => a + c.segCount, 0),
    tris: s.list.chunks.reduce((a, c) => a + c.triCount, 0),
    read: doc.warnings.map((w) => w.code),
    warns: s.warnings.map((w) => `${w.code}:${w.count ?? ''}`),
  };
}

const FAILED = ['entity.failed:1'];
const NONE: Drawn = { segs: 0, tris: 0, read: [], warns: FAILED };

describe('524차: 경계 변 값이 규격 밖인 해치는 다른 모양으로 칠하거나 말없이 사라지지 않고 빠지며 entity.failed', () => {
  it('대조 — 멀쩡한 원·반원·타원·반타원·스플라인·맞춤점 스플라인 변 해치는 그대로 칠하고 경고 0', () => {
    for (const e of [CIRCLE, SEMI, ELLIPSE, HALF_ELLIPSE, SPLINE, FIT]) {
      const d = draw(e);
      expect(d.tris, e.join(' ')).toBeGreaterThan(0);
      expect([d.read, d.warns], e.join(' ')).toEqual([[], []]);
    }
  });

  it.each<[string, string[]]>([
    ['호 변 반지름 0(중심 한 점 — 넓이 0)', hatch(path(arc(0, 0, 0, 0, 180), line(-2, 0, 2, 0)))],
    ['호 변 반지름 음수(중심 건너편 반원)', hatch(path(arc(0, 0, -2, 0, 180), line(-2, 0, 2, 0)))],
    ['타원 변 축비 0(납작한 선 — 넓이 0)', hatch(path(ell(0, 0, 3, 0, 0, 0, 360)))],
    ['타원 변 축비 음수(장축 건너편 반쪽)', hatch(path(ell(0, 0, 3, 0, -0.5, 0, 180), line(-3, 0, 3, 0)))],
    ['타원 변 주축 길이 0(점 하나)', hatch(path(ell(0, 0, 0, 0, 0.5, 0, 360)))],
    ['스플라인 변 차수 0(조정점 꺾은선)', hatch(path(line(0, 0, 4, 0), spl(0, [0, 1, 2, 3], ARCH)))],
    ['스플라인 변 차수 음수', hatch(path(line(0, 0, 4, 0), spl(-3, CUBIC_KNOTS, ARCH)))],
    ['스플라인 변 조정점 하나(점 하나 — 세모)', hatch(path(line(0, 0, 4, 0), spl(3, [], [[2, 3]])))],
    ['스플라인 변 조정점·맞춤점 없음(변이 없어 고리 둘 점)', hatch(path(line(0, 0, 4, 0), spl(3, [], [])))],
  ])('%s — 아무것도 칠하지 않고 entity.failed 1', (_, e) => {
    expect(draw(e)).toEqual(NONE);
  });

  it('리드: 반지름만 음수인 완전한 원 변도 빠지고 알림 — 고치기 전에도 같은 원이 아니었다(arcPoints가 r ≤ 0이면 조각 하나 → 점 둘 고리로 말없이 사라짐)', () => {
    expect(draw(hatch(path(arc(0, 0, -2, 0, 360))))).toEqual(NONE);
  });

  it('섬 경로 하나만 깨져도 해치째 빠진다(구멍 자리를 메워 칠하지 않음)', () => {
    expect(draw(hatch(path(arc(0, 0, 4, 0, 360)), path(arc(0, 0, -1, 0, 180), line(-1, 0, 1, 0))))).toEqual(NONE);
  });

  it('같은 도면의 멀쩡한 해치는 그대로 — 깨진 해치 하나만 빠지고 entity.failed 1', () => {
    const good = draw(SEMI, SPLINE);
    const mixed = draw(SEMI, hatch(path(line(0, 0, 4, 0), spl(0, [0, 1, 2, 3], ARCH))), SPLINE);
    expect(mixed).toEqual({ ...good, warns: FAILED });
  });
});
