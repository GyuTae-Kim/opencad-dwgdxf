/**
 * 522차: 원·호의 반지름이 0·음수이거나 타원의 축비가 0·음수·주축 길이가 0이면(규격 밖 — DXF 그룹 40·11) 그리기(render/build.ts)가
 * 그 값을 그대로 썼다 — 호는 반지름이 음수면 arcPoints(cx + r·cos)가 중심 건너편(반 바퀴 돌린 자리)에, 분할 수(arcSegments)는
 * 반지름이 0 이하면 1이라 곧은 현 하나로 그렸고, 원은 점 하나만 남아 말없이 사라졌다. 조각 타원은 축비가 음수면 단축 건너편에,
 * 0이면 곧은 선으로 그렸다(STEP 408·410차 「반지름·반축이 0·음수면 중심 건너편에 말없이 그림」 꼴).
 * 고침: 나올 수 없는 크기의 원·호·타원은 그리지 않고 다른 객체처럼(496차 뷰포트 꼴) entity.failed로 센다.
 * - DXF 글로 만든 작은 도면을 리더(readDxf)로 읽어 읽기와 그리기를 함께 본다(리더는 이 값을 알리지 않는다 — 읽지 못한 값만 entity.bad_size).
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE as MS } from '../../src/core/model';
import { readDxf } from '../../src/io/dxf/reader';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';

type Pair = [number, number];
/** 객체 하나의 DXF 글 줄(층 0) */
const ent = (type: string, pairs: Pair[]): string[] => ['0', type, '8', '0', ...pairs.flatMap(([c, v]) => [String(c), String(v)])];
const circle = (r: number): string[] => ent('CIRCLE', [[10, 0], [20, 0], [30, 0], [40, r]]);
const arc = (r: number, a0 = 0, a1 = 90): string[] => ent('ARC', [[10, 0], [20, 0], [30, 0], [40, r], [50, a0], [51, a1]]);
/** 타원(주축 끝은 중심에서 잰 값 — 그룹 11·21·31) */
const ellipse = (mx: number, my: number, ratio: number, p0 = 0, p1 = Math.PI * 2): string[] =>
  ent('ELLIPSE', [[10, 0], [20, 0], [30, 0], [11, mx], [21, my], [31, 0], [40, ratio], [41, p0], [42, p1]]);

type Drawn = { segs: number; xmin: number; ymin: number; read: string[]; warns: string[] };
function draw(...list: string[][]): Drawn {
  const text = ['0', 'SECTION', '2', 'ENTITIES', ...list.flat(), '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  const doc = readDxf(new TextEncoder().encode(text));
  const s = buildSpace(doc, MS, { text: new TextEngine(null) });
  // 그린 것의 왼쪽 아래(조각 범위 — 호가 중심 어느 쪽에 그려졌는지)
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

describe('522차: 반지름·축비가 규격 밖인 원·호·타원은 다른 자리·다른 모양으로 말없이 그리지 않고 빼며 entity.failed', () => {
  it('대조 — 멀쩡한 원·호·타원(축비 1 초과 포함)은 그대로 그리고 경고 0', () => {
    for (const e of [circle(5), arc(5), ellipse(10, 0, 0.5), ellipse(10, 0, 0.5, 0, Math.PI / 2), ellipse(10, 0, 1.5)]) {
      const d = draw(e);
      expect(d.segs, e.join(' ')).toBeGreaterThan(0);
      expect([d.read, d.warns], e.join(' ')).toEqual([[], []]);
    }
    // 반지름 5인 첫 사분면 호는 중심(0,0) 오른쪽 위에만 그린다
    expect(draw(arc(5))).toMatchObject({ xmin: 0, ymin: 0 });
  });

  it.each<[string, string[]]>([
    ['호 반지름 음수(첫 사분면 → 중심 건너편)', arc(-5)],
    ['호 반지름 0', arc(0)],
    ['원 반지름 음수', circle(-5)],
    ['원 반지름 0', circle(0)],
    ['조각 타원 축비 음수(단축 건너편)', ellipse(10, 0, -0.5, 0, Math.PI / 2)],
    ['타원 축비 0(곧은 선)', ellipse(10, 0, 0)],
    ['타원 주축 길이 0', ellipse(0, 0, 0.5)],
  ])('%s — 아무것도 그리지 않고 entity.failed 1', (_, e) => {
    expect(draw(e)).toEqual(NONE);
  });

  it('같은 도면의 멀쩡한 원·호·타원은 그대로 — 깨진 호 하나만 빠지고 entity.failed 1', () => {
    const good = draw(circle(5), arc(5), ellipse(10, 0, 0.5));
    const mixed = draw(circle(5), arc(-5), arc(5), ellipse(10, 0, 0.5));
    expect(mixed).toEqual({ ...good, warns: FAILED });
  });
});
