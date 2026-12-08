/**
 * 531차: 블록 참조 안 다중 지시선(MLEADER)의 화살촉이 참조 변환(배율·대칭·회전·축마다 다른 배율)을 따르는지 본다.
 * AutoCAD는 블록 안 객체를 참조 변환째 그린다 — 블록 안 다중 지시선 화살촉도 블록과 함께 줄고 뒤집힌다(530차 지시선과 같은 꼴).
 * 고친 것: render/build.ts mleader가 화살촉을 세계 좌표 끝점·배율 없는 크기로 그리던 것을, 블록 좌표(지시선 꼭짓점과 같은 좌표)에서
 * 만들어 참조 행렬을 곱하게(530차 길). 화살촉 크기(문맥 140)는 다중 지시선을 만들 때 이미 주석 축척을 곱해 저장한 값이라
 * (app/annotate.ts — 스타일 값 × scale) 참조 행렬만 곱한다(두 번 곱하지 않음 — 배율 1 최상위 그림 대조).
 * 지시선은 가로 (0,0)→(10,0)(꼭짓점 (0,0) + 마지막 점 (10,0))이라 화살촉 끝은 (0,0)이고 기본 화살촉(닫고 채운 것)의 반폭은 크기/6.
 * 셈만(고침은 다음 차수): (나) 블록 없는 치수가 참조 배율 0.5를 따르는지 · (다) 배율 1e300 참조 안 짧은 선의 그림 상자·스냅이 유한한지.
 * - DXF 글로 만든 작은 도면을 리더(readDxf)로 읽어 그린다.
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE as MS } from '../../src/core/model';
import { readDxf } from '../../src/io/dxf/reader';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { entitySnaps } from '../../src/app/snap';
import { identity } from '../../src/geom/matrix';

type V = number | string;
/** 객체 하나의 DXF 글 줄(층 0) */
const ent = (type: string, pairs: [number, V][]): string[] => ['0', type, '8', '0', ...pairs.flatMap(([c, v]) => [String(c), String(v)])];
const xy = (x: number, y: number, c = 10): [number, V][] => [[c, x], [c + 10, y], [c + 20, 0]];
/** 직선 다중 지시선(내용 없음·연결선 없음) — 꼭짓점 (0,0)·마지막 점 (10,0), 화살촉 크기 2.5. arrow가 있으면 그 블록 레코드 핸들(342) */
const mleader = (arrow?: string): string[] =>
  ent('MULTILEADER', [
    [300, 'CONTEXT_DATA{'], [140, 2.5],
    [302, 'LEADER{'], [290, 1], [291, 0], ...xy(10, 0),
    [304, 'LEADER_LINE{'], ...xy(0, 0), [305, '}'],
    [303, '}'], [301, '}'],
    [170, 1], [291, 0], [172, 0], [42, 2.5], ...(arrow ? ([[342, arrow]] as [number, V][]) : []),
  ]);
/** 화살촉 블록 AR(블록 레코드 핸들 A1): 끝 (0,0)에서 몸통 쪽(-x)으로 한쪽(+y)에만 뻗은 선 — 대칭 복사가 드러나게 한쪽만 */
const ARROW_BLOCK = ['0', 'BLOCK', '5', 'A2', '330', 'A1', '8', '0', '2', 'AR', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'AR', ...ent('LINE', [...xy(0, 0), ...xy(-1, 0.5, 11)]), '0', 'ENDBLK', '8', '0'];

type Drawn = { segs: number; tris: number; box: number[] };
/** 객체들을 든 블록 B(기준점 0,0)를 배율 sx·sy·회전 rot(도)로 한 번 넣어 그림(inBlock false면 B 없이 맨 위에). 도면 범위도 배율에 맞춘다(529차 꼴) */
function draw(content: string[], sx: number, sy: number, rot = 0, inBlock = true, extra: string[] = []): Drawn {
  const e = 20 * Math.max(Math.abs(sx), Math.abs(sy));
  const text = [
    '0', 'SECTION', '2', 'HEADER', '9', '$EXTMIN', ...xy(-e, -e).flatMap(([c, v]) => [String(c), String(v)]),
    '9', '$EXTMAX', ...xy(e, e).flatMap(([c, v]) => [String(c), String(v)]), '0', 'ENDSEC',
    '0', 'SECTION', '2', 'BLOCKS', ...extra,
    ...(inBlock ? ['0', 'BLOCK', '8', '0', '2', 'B', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'B', ...content, '0', 'ENDBLK', '8', '0'] : []),
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    ...(inBlock ? ent('INSERT', [[2, 'B'], ...xy(0, 0), [41, sx], [42, sy], [43, Math.abs(sx)], [50, rot]]) : content),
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

describe('531차: 블록 참조 안 다중 지시선의 화살촉은 참조 변환을 따름(기본 화살촉)', () => {
  const ML = mleader();
  const one = draw(ML, 1, 1);
  const [x0, y0, x1, y1] = one.box as [number, number, number, number];

  it('대조 — 맨 위 다중 지시선(블록 없음): 화살촉이 그려지고 상자는 끝 0 ~ 선 끝 10, y는 ± 크기/6(고치기 전과 같음)', () => {
    const top = draw(ML, 1, 1, 0, false);
    expect(top.tris).toBeGreaterThan(0);
    expect(R(top.box)).toEqual(R([0, -2.5 / 6, 10, 2.5 / 6]));
  });

  it('대조 — 배율 1 블록 참조는 맨 위와 같은 그림', () => {
    const top = draw(ML, 1, 1, 0, false);
    expect({ segs: one.segs, tris: one.tris, box: R(one.box) }).toEqual({ segs: top.segs, tris: top.tris, box: R(top.box) });
  });

  // 고치기 전: 화살촉은 세계 좌표에서 문맥 크기 2.5로 그려져 배율 0.5·2에서 반폭/배율이 2배·절반, 1e-7에서는 화살촉이 지시선보다 훨씬 컸다
  it.each([0.5, 2, 1e-7])('같은 배율 %s — 조각 수가 같고 상자/배율이 배율 1과 같음', (s) => {
    const a = draw(ML, s, s);
    expect({ segs: a.segs, tris: a.tris, box: R(a.box.map((v) => v / s)) }).toEqual({ segs: one.segs, tris: one.tris, box: R(one.box) });
  });

  it('축마다 다른 배율(x 2·y 0.5) — 상자가 축마다 배율을 곱한 값', () => {
    const a = draw(ML, 2, 0.5);
    expect({ tris: a.tris, box: R(a.box) }).toEqual({ tris: one.tris, box: R([2 * x0, 0.5 * y0, 2 * x1, 0.5 * y1]) });
  });

  it('회전 90°·배율 0.5 — 상자가 배율 1 상자를 돌리고 줄인 값', () => {
    const a = draw(ML, 0.5, 0.5, 90);
    expect({ tris: a.tris, box: R(a.box) }).toEqual({ tris: one.tris, box: R([-0.5 * y1, 0.5 * x0, -0.5 * y0, 0.5 * x1]) });
  });

  it('대칭 복사(x 배율 -1 — MIRROR가 만드는 값) — 상자가 배율 1 상자를 뒤집은 값(가드)', () => {
    const a = draw(ML, -1, 1);
    expect({ tris: a.tris, box: R(a.box) }).toEqual({ tris: one.tris, box: R([-x1, y0, -x0, y1]) });
  });
});

describe('531차: 블록 화살촉(342 — 한쪽만 뻗은 블록)도 참조 변환을 따름', () => {
  const ML = mleader('A1');
  const draw2 = (sx: number, sy: number, rot = 0, inBlock = true) => draw(ML, sx, sy, rot, inBlock, ARROW_BLOCK);
  const one = draw2(1, 1);
  const [x0, y0, x1, y1] = one.box as [number, number, number, number];

  it('대조 — 맨 위: 화살촉 블록은 끝에서 +x 쪽으로 크기 2.5, 한쪽(-y)으로 1.25(고치기 전과 같음)', () => {
    expect(R(draw2(1, 1, 0, false).box)).toEqual(R([0, -1.25, 10, 0]));
    expect(R(one.box)).toEqual(R([0, -1.25, 10, 0]));
  });

  it.each([0.5, 1e-7])('같은 배율 %s — 상자/배율이 배율 1과 같음', (s) => {
    expect(R(draw2(s, s).box.map((v) => v / s))).toEqual(R(one.box));
  });

  // 고치기 전: 세계 방향으로 블록을 돌려 그려 한쪽만 뻗은 화살촉이 뒤집히지 않았다(y가 0 ~ +1.25)
  it('대칭 복사(x 배율 -1) — 한쪽만 뻗은 화살촉도 함께 뒤집힘', () => {
    expect(R(draw2(-1, 1).box)).toEqual(R([-x1, y0, -x0, y1]));
  });
});

describe('531차 셈(고침은 다음 차수)', () => {
  // (나) 블록 없는 치수: 생성기 길(generateDimensionGeometry)이 블록으로 묶어 참조 행렬째 그리므로 배율을 따른다.
  // simpleDimension(생성기가 빈 결과일 때만)은 이 꼴에서 닿지 않는다
  it('(나) 블록 없는 정렬 치수 — 배율 0.5 상자/배율이 배율 1과 같음', () => {
    const DIM = ent('DIMENSION', [[70, 1], ...xy(0, 5), ...xy(5, 5, 11), ...xy(0, 0, 13), ...xy(10, 0, 14)]);
    const a = draw(DIM, 1, 1);
    const b = draw(DIM, 0.5, 0.5);
    expect(a.segs).toBeGreaterThan(0);
    expect(R(b.box.map((v) => v / 0.5))).toEqual(R(a.box));
  });

  // (다) 날 값은 유한한데 놓은 뒤 넘치는 꼴: 짧은 선 (0,0)→(1,0)을 배율 1e300으로 넣음(놓은 좌표 1e300 — 유한, 길이 제곱은 넘침)
  it('(다) 배율 1e300 참조 안 짧은 선 — 그림 상자·스냅 좌표의 비유한 수', () => {
    const LINE = ent('LINE', [...xy(0, 0), ...xy(1, 0, 11)]);
    const text = [
      '0', 'SECTION', '2', 'BLOCKS', '0', 'BLOCK', '8', '0', '2', 'B', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'B', ...LINE, '0', 'ENDBLK', '8', '0', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'ENTITIES', ...ent('INSERT', [[2, 'B'], ...xy(0, 0), [41, 1e300], [42, 1e300], [43, 1e300]]), '0', 'ENDSEC', '0', 'EOF', '',
    ].join('\n');
    const doc = readDxf(new TextEncoder().encode(text));
    const sp = buildSpace(doc, MS, { text: new TextEngine(null) });
    const drawn = sp.list.chunks.filter((c) => c.segCount + c.triCount > 0);
    const out: Parameters<typeof entitySnaps>[3] = [];
    entitySnaps(doc, doc.blocks.get(MS)!.entities[0]!, identity(), out);
    const bad = (v: number[]) => v.filter((x) => !Number.isFinite(x)).length;
    expect({
      segs: drawn.reduce((a, c) => a + c.segCount, 0),
      boxBad: bad(drawn.flatMap((c) => [c.minX, c.minY, c.maxX, c.maxY])),
      warnings: sp.warnings.map((w) => w.code),
      snaps: out.length,
      snapBad: bad(out.flatMap((p) => [p.x, p.y])),
    }).toEqual({ segs: 0, boxBad: 0, warnings: ['entity.failed'], snaps: 4, snapBad: 0 });
    // 셈(531차 고치기 전 코드로 돌린 값): 놓인 선은 497 거르개가 「실패한 객체」(entity.failed 경고)로 빼서 그린 조각 0 —
    // 그림 상자에 비유한 수 0, 스냅 점 4개 모두 유한. 놓인 좌표 1e300은 유한이라 그릴지 뺄지는 판단 거리(ROADMAP — 이 셈은 가드)
  });
});
