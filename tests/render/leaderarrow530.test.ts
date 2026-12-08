/**
 * 530차: 블록 참조 안 지시선(LEADER)의 생성 화살촉(치수 블록 없이 DIMASZ × DIMSCALE로 만드는 것)이 참조 변환을 따르는지 본다.
 * AutoCAD는 블록 안 객체를 참조 변환(배율·대칭·회전·축마다 다른 배율)째 그린다 — 블록 안 지시선 화살촉도 블록과 함께 줄고 뒤집힌다
 * (이 앱의 치수 생성 길은 이미 생성 객체를 블록으로 묶어 참조 행렬째 그린다).
 * 고친 것: render/build.ts leader가 화살촉을 세계 좌표에서 DIMASZ 크기로 그리던 것을, 블록 좌표(지시선 꼭짓점과 같은 좌표)에서 만들어
 * 참조 행렬을 곱하게. 지시선은 가로 (0,0)→(10,0)이라 그림 상자의 y 폭은 화살촉 반폭이고(선은 y 0), 화살촉 끝은 (0,0)이다.
 * 남은 일: 블록 없는 치수(simpleDimension)·다중 지시선(MLEADER) 화살촉은 같은 꼴이 남음(ROADMAP).
 * - DXF 글로 만든 작은 도면을 리더(readDxf)로 읽어 그린다.
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE as MS } from '../../src/core/model';
import { readDxf } from '../../src/io/dxf/reader';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';

type V = number | string;
/** 객체 하나의 DXF 글 줄(층 0) */
const ent = (type: string, pairs: [number, V][]): string[] => ['0', type, '8', '0', ...pairs.flatMap(([c, v]) => [String(c), String(v)])];
const xy = (x: number, y: number, c = 10): [number, V][] => [[c, x], [c + 10, y], [c + 20, 0]];
/** 화살표 있는 직선 지시선(주석 없음) — 꼭짓점 (0,0)·(10,0) */
const LEADER = ent('LEADER', [[71, 1], [72, 0], [73, 3], [76, 2], ...xy(0, 0), ...xy(10, 0)]);

type Drawn = { segs: number; tris: number; box: number[] };
/** 지시선 하나를 든 블록 B(기준점 0,0)를 배율 sx·sy·회전 rot(도)로 한 번 넣어 그림. 도면 범위도 배율에 맞춘다(529차 꼴) */
function draw(sx: number, sy: number, rot = 0): Drawn {
  const e = 20 * Math.max(Math.abs(sx), Math.abs(sy));
  const text = [
    '0', 'SECTION', '2', 'HEADER', '9', '$EXTMIN', ...xy(-e, -e).flatMap(([c, v]) => [String(c), String(v)]),
    '9', '$EXTMAX', ...xy(e, e).flatMap(([c, v]) => [String(c), String(v)]), '0', 'ENDSEC',
    '0', 'SECTION', '2', 'BLOCKS',
    '0', 'BLOCK', '8', '0', '2', 'B', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'B',
    ...LEADER,
    '0', 'ENDBLK', '8', '0',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    ...ent('INSERT', [[2, 'B'], ...xy(0, 0), [41, sx], [42, sy], [43, Math.abs(sx)], [50, rot]]),
    '0', 'ENDSEC', '0', 'EOF', '',
  ].join('\n');
  const doc = readDxf(new TextEncoder().encode(text));
  const sp = buildSpace(doc, MS, { text: new TextEngine(null) });
  const drawn = sp.list.chunks.filter((c) => c.segCount + c.triCount > 0);
  return {
    segs: sp.list.chunks.reduce((a, c) => a + c.segCount, 0),
    tris: sp.list.chunks.reduce((a, c) => a + c.triCount, 0),
    box: [Math.min(...drawn.map((c) => c.minX)), Math.min(...drawn.map((c) => c.minY)), Math.max(...drawn.map((c) => c.maxX)), Math.max(...drawn.map((c) => c.maxY))],
  };
}
/** 1만분의 1로 반올림(-0은 0) */
const R = (a: number[]): number[] => a.map((v) => Math.round(v * 1e4) / 1e4 + 0);

describe('530차: 블록 참조 안 지시선의 생성 화살촉은 참조 변환을 따름', () => {
  const one = draw(1, 1);
  const [x0, y0, x1, y1] = one.box as [number, number, number, number];

  it('대조 — 배율 1이면 화살촉이 그려지고(삼각형 > 0) 상자 y 폭은 화살촉 반폭, x는 끝 0 ~ 선 끝 10', () => {
    expect(one.tris).toBeGreaterThan(0);
    expect(y0).toBeLessThan(0);
    expect(y1).toBeGreaterThan(0);
    expect(R([x0, x1])).toEqual([0, 10]);
  });

  // 고치기 전: 화살촉은 세계 좌표에서 DIMASZ 크기로 그려져 배율 0.5·2에서 반폭/배율이 2배·절반, 1e-7에서는 화살촉 길이가 지시선의 약 18만 배였다
  it.each([0.5, 2, 1e-7])('같은 배율 %s — 조각 수가 같고 상자/배율이 배율 1과 같음', (s) => {
    const a = draw(s, s);
    expect({ segs: a.segs, tris: a.tris, box: R(a.box.map((v) => v / s)) }).toEqual({ segs: one.segs, tris: one.tris, box: R(one.box) });
  });

  // 고치기 전: 축마다 다른 배율(2, 0.5)에서 화살촉 반폭이 줄지 않았다(y 폭 = 배율 1 그대로)
  it('축마다 다른 배율(x 2·y 0.5) — 상자가 축마다 배율을 곱한 값', () => {
    const a = draw(2, 0.5);
    expect({ tris: a.tris, box: R(a.box) }).toEqual({ tris: one.tris, box: R([2 * x0, 0.5 * y0, 2 * x1, 0.5 * y1]) });
  });

  // 고치기 전: 회전은 맞았지만 배율 0.5가 화살촉에 들지 않았다
  it('회전 90°·배율 0.5 — 상자가 배율 1 상자를 돌리고 줄인 값', () => {
    const a = draw(0.5, 0.5, 90);
    expect({ tris: a.tris, box: R(a.box) }).toEqual({ tris: one.tris, box: R([-0.5 * y1, 0.5 * x0, -0.5 * y0, 0.5 * x1]) });
  });

  it('대칭 복사(x 배율 -1 — MIRROR가 만드는 값) — 상자가 배율 1 상자를 뒤집은 값(가드)', () => {
    const a = draw(-1, 1);
    expect({ tris: a.tris, box: R(a.box) }).toEqual({ tris: one.tris, box: R([-x1, y0, -x0, y1]) });
  });
});
