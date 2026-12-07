/**
 * 523차: 스플라인의 차수가 0·음수이거나(규격 밖 — DXF 그룹 71은 1 이상) 조정점이 하나뿐이거나 조정점·맞춤점이 모자라면
 * 그리기(render/build.ts spline → geom/curves.ts nurbsPoints)가 그 값을 그대로 받아 차수를 1로 올려(`max(1, …)`) 조정점을
 * 잇는 곧은 꺾은선으로 그렸고, 조정점 하나는 점 하나로, 조정점·맞춤점이 없으면 아무것도 없이 — 모두 경고 없이 그렸다
 * (522차 「반지름·축비가 규격 밖인 원·호·타원」과 같은 꼴 — STEP 408·410차 「규격 밖 값을 말없이 다른 그림으로」).
 * 고침: 나올 수 없는 스플라인은 그리지 않고 다른 객체처럼(496·522차 꼴) entity.failed로 센다.
 * - DXF 글로 만든 작은 도면을 리더(readDxf)로 읽어 읽기와 그리기를 함께 본다.
 * - 차수가 조정점 수 − 1보다 큰 스플라인(차수를 낮춰 그림)과 매듭 수가 맞지 않는 스플라인(고른 매듭으로 그림)은 일부러 둔 길이라 이 시험 밖이다.
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE as MS } from '../../src/core/model';
import { readDxf } from '../../src/io/dxf/reader';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';

type Pair = [number, number];
/** 객체 하나의 DXF 글 줄(층 0) */
const ent = (type: string, pairs: Pair[]): string[] => ['0', type, '8', '0', ...pairs.flatMap(([c, v]) => [String(c), String(v)])];
/** 스플라인(평면 깃발 8 · 차수 71 · 매듭 40 · 조정점 10·20·30 · 맞춤점 11·21·31) */
const spline = (degree: number, knots: number[], ctrl: Pair[], fit: Pair[] = []): string[] =>
  ent('SPLINE', [
    [70, 8],
    [71, degree],
    [72, knots.length],
    [73, ctrl.length],
    [74, fit.length],
    ...knots.map((k): Pair => [40, k]),
    ...ctrl.flatMap(([x, y]): Pair[] => [[10, x], [20, y], [30, 0]]),
    ...fit.flatMap(([x, y]): Pair[] => [[11, x], [21, y], [31, 0]]),
  ]);

const CUBIC = spline(3, [0, 0, 0, 0, 1, 1, 1, 1], [[0, 0], [1, 2], [3, 2], [4, 0]]);
const LINEAR = spline(1, [0, 0, 1, 2, 2], [[0, 0], [1, 1], [2, 0]]);
const QUAD = spline(2, [0, 0, 0, 1, 1, 1], [[0, 0], [2, 2], [4, 0]]);
const FIT = spline(3, [], [], [[0, 0], [2, 1], [4, 0]]);

type Drawn = { segs: number; xmin: number; ymin: number; read: string[]; warns: string[] };
function draw(...list: string[][]): Drawn {
  const text = ['0', 'SECTION', '2', 'ENTITIES', ...list.flat(), '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  const doc = readDxf(new TextEncoder().encode(text));
  const s = buildSpace(doc, MS, { text: new TextEngine(null) });
  const drawnChunks = s.list.chunks.filter((c) => c.segCount > 0);
  return {
    segs: s.list.chunks.reduce((a, c) => a + c.segCount, 0),
    xmin: Math.round(Math.min(...drawnChunks.map((c) => c.minX))),
    ymin: Math.round(Math.min(...drawnChunks.map((c) => c.minY))),
    read: doc.warnings.map((w) => w.code),
    warns: s.warnings.map((w) => `${w.code}:${w.count ?? ''}`),
  };
}

const FAILED = ['entity.failed:1'];
const NONE = { segs: 0, xmin: Infinity, ymin: Infinity, read: [], warns: FAILED };

describe('523차: 차수가 0·음수이거나 조정점이 모자란 스플라인은 곧은 선·점으로 말없이 그리지 않고 빼며 entity.failed', () => {
  it('대조 — 멀쩡한 3차·2차·1차·맞춤점 스플라인은 그대로 그리고 경고 0', () => {
    for (const e of [CUBIC, QUAD, LINEAR, FIT]) {
      const d = draw(e);
      expect(d.segs, e.join(' ')).toBeGreaterThan(0);
      expect([d.read, d.warns], e.join(' ')).toEqual([[], []]);
    }
  });

  it.each<[string, string[]]>([
    ['차수 0(조정점을 잇는 곧은 꺾은선)', spline(0, [0, 1, 2, 3], [[0, 0], [2, 2], [4, 0]])],
    ['차수 음수', spline(-3, [0, 0, 0, 0, 1, 1, 1, 1], [[0, 0], [1, 2], [3, 2], [4, 0]])],
    ['조정점 하나(점 하나)', spline(3, [], [[2, 2]])],
    ['조정점·맞춤점 없음', spline(3, [], [])],
    ['조정점 없이 맞춤점 하나', spline(3, [], [], [[2, 2]])],
  ])('%s — 아무것도 그리지 않고 entity.failed 1', (_, e) => {
    expect(draw(e)).toEqual(NONE);
  });

  it('같은 도면의 멀쩡한 스플라인은 그대로 — 깨진 스플라인 하나만 빠지고 entity.failed 1', () => {
    const good = draw(CUBIC, LINEAR);
    const mixed = draw(CUBIC, spline(0, [0, 1, 2, 3], [[0, 0], [2, 2], [4, 0]]), LINEAR);
    expect(mixed).toEqual({ ...good, warns: FAILED });
  });
});
