/**
 * 533차: 블록 참조 안 다중 지시선(MLEADER)의 내용과 지시선 끝 거리가 참조 변환(배율·대칭·회전·축마다 다른 배율)을 따르는지 본다.
 * AutoCAD는 블록 안 객체를 참조 변환째 그린다 — 블록 안 다중 지시선의 연결선(도그레그 길이)·여러 줄 문자 내용(글 높이·문자 틀의
 * 착지 간격)·블록 내용도 블록과 함께 줄고 돌고 뒤집힌다(531차 화살촉과 같은 꼴 — 531·532차가 셈으로 미룬 것).
 * 531차 시험 틀(tests/render/mleaderarrow531.test.ts)로 같은 다중 지시선 블록을 배율 1·0.5·2·1e-7·축마다 다른 배율·회전·대칭으로
 * 넣어 그림 상자 ÷ 배율과 조각·글자 수를 견준다. 갈래마다 따로 본다(연결선만 · 문자 내용만 · 블록 내용만).
 * - DXF 글로 만든 작은 도면을 리더(readDxf)로 읽어 그린다. 상자는 표시 목록 전체 범위(선·삼각형·글자 인스턴스).
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE as MS } from '../../src/core/model';
import { readDxf } from '../../src/io/dxf/reader';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';

type V = number | string;
type P = [number, V][];
/** 객체 하나의 DXF 글 줄(층 0) */
const ent = (type: string, pairs: P): string[] => ['0', type, '8', '0', ...pairs.flatMap(([c, v]) => [String(c), String(v)])];
const xy = (x: number, y: number, c = 10, z = 0): P => [[c, x], [c + 10, y], [c + 20, z]];

/** 연결선 갈래: 꼭짓점 (0,0)·마지막 점 (10,0)인 직선 지시선 + 연결선(방향 +x, 길이 3), 화살촉 2.5, 내용 없음 */
const DOGLEG = ent('MULTILEADER', [
  [300, 'CONTEXT_DATA{'], [140, 2.5],
  [302, 'LEADER{'], [290, 1], [291, 1], ...xy(10, 0), ...xy(1, 0, 11), [40, 3],
  [304, 'LEADER_LINE{'], ...xy(0, 0), [305, '}'],
  [303, '}'], [301, '}'],
  [170, 1], [290, 1], [291, 1], [41, 3], [172, 0], [42, 2.5],
]);
/** 문자 내용 갈래: 지시선 없음(170 = 0), 여러 줄 문자 「AB」 왼쪽 위 (13.5, 1)·글 높이 2.5, 문자 틀(292)과 착지 간격 0.5 */
const TEXT = ent('MULTILEADER', [
  [300, 'CONTEXT_DATA{'], [41, 2.5], [140, 2.5], [145, 0.5],
  [290, 1], [304, 'AB'], ...xy(0, 0, 11, 1), ...xy(13.5, 1, 12), ...xy(1, 0, 13), [43, 0], [171, 1],
  [296, 0], [301, '}'],
  [170, 0], [290, 1], [291, 0], [172, 2], [42, 2.5], [292, 1],
]);
/** 블록 내용 갈래의 내용 블록 CB(블록 레코드 핸들 C1): (0,0)→(2,1) 한쪽으로만 뻗은 선 — 대칭 복사가 드러나게 */
const CONTENT_BLOCK = ['0', 'BLOCK', '5', 'C2', '330', 'C1', '8', '0', '2', 'CB', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'CB', ...ent('LINE', [...xy(0, 0), ...xy(2, 1, 11)]), '0', 'ENDBLK', '8', '0'];
/** 블록 내용 갈래: 지시선 없음, 내용 블록 CB를 (15, 0)에 배율 1·회전 0으로 */
const BLOCKC = ent('MULTILEADER', [
  [300, 'CONTEXT_DATA{'], [140, 2.5],
  [290, 0], [296, 1], [341, 'C1'], ...xy(0, 0, 14, 1), ...xy(15, 0, 15), ...xy(1, 1, 16, 1), [46, 0], [301, '}'],
  [170, 0], [290, 1], [291, 0], [172, 1], [42, 2.5],
]);

type Drawn = { segs: number; tris: number; glyphs: number; warn: string[]; box: number[] };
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
  const L = sp.list;
  return {
    segs: L.chunks.reduce((a, c) => a + c.segCount, 0),
    tris: L.chunks.reduce((a, c) => a + c.triCount, 0),
    glyphs: L.glyphs.instanceCount,
    warn: sp.warnings.map((w) => w.code),
    box: [L.minX, L.minY, L.maxX, L.maxY],
  };
}
/** 1만분의 1로 반올림(-0은 0) */
const R = (a: number[]): number[] => a.map((v) => Math.round(v * 1e4) / 1e4 + 0);
/** 상자 빼고 조각·글자 수와 경고 */
const counts = (d: Drawn) => ({ segs: d.segs, tris: d.tris, glyphs: d.glyphs, warn: d.warn });

describe('533차 대조 — 맨 위 다중 지시선(블록 없음)의 갈래마다 그림', () => {
  it('연결선 — 화살촉 끝 0 ~ 연결선 끝 13(마지막 점 10 + 길이 3), y는 ± 화살촉 크기/6', () => {
    const top = draw(DOGLEG, 1, 1, 0, false);
    expect(top.warn).toEqual([]);
    expect(R(top.box)).toEqual(R([0, -2.5 / 6, 13, 2.5 / 6]));
  });

  it('문자 내용 — 글자가 그려지고 문자 틀(선 4개)이 있으며 상자는 문자 왼쪽 위 (13.5, 1)에서 착지 간격만큼 밖', () => {
    const top = draw(TEXT, 1, 1, 0, false);
    expect(top.warn).toEqual([]);
    expect(top.glyphs).toBeGreaterThan(0);
    expect(top.segs).toBe(4);
    expect(R([top.box[0]!, top.box[3]!])).toEqual(R([13.5 - 0.5, 1 + 0.5]));
  });

  it('블록 내용 — 내용 블록 선 (15,0)→(17,1)', () => {
    const top = draw(BLOCKC, 1, 1, 0, false, CONTENT_BLOCK);
    expect(top.warn).toEqual([]);
    expect(R(top.box)).toEqual(R([15, 0, 17, 1]));
  });
});

describe.each([
  ['연결선(도그레그 길이)', DOGLEG, [] as string[]],
  ['여러 줄 문자 내용(글 높이·착지 간격)', TEXT, [] as string[]],
  ['블록 내용', BLOCKC, CONTENT_BLOCK],
])('533차: 블록 참조 안 다중 지시선의 %s은 참조 변환을 따름', (_name, ML, extra) => {
  const top = draw(ML, 1, 1, 0, false, extra);
  const one = draw(ML, 1, 1, 0, true, extra);
  const [x0, y0, x1, y1] = one.box as [number, number, number, number];

  it('대조 — 배율 1 블록 참조는 맨 위와 같은 그림', () => {
    expect({ ...counts(one), box: R(one.box) }).toEqual({ ...counts(top), box: R(top.box) });
  });

  it.each([0.5, 2, 1e-7])('같은 배율 %s — 조각·글자 수가 같고 상자/배율이 배율 1과 같음', (s) => {
    const a = draw(ML, s, s, 0, true, extra);
    expect({ ...counts(a), box: R(a.box.map((v) => v / s)) }).toEqual({ ...counts(one), box: R(one.box) });
  });

  it('축마다 다른 배율(x 2·y 0.5) — 상자가 축마다 배율을 곱한 값', () => {
    const a = draw(ML, 2, 0.5, 0, true, extra);
    expect({ ...counts(a), box: R(a.box) }).toEqual({ ...counts(one), box: R([2 * x0, 0.5 * y0, 2 * x1, 0.5 * y1]) });
  });

  it('회전 90°·배율 0.5 — 상자가 배율 1 상자를 돌리고 줄인 값', () => {
    const a = draw(ML, 0.5, 0.5, 90, true, extra);
    expect({ ...counts(a), box: R(a.box) }).toEqual({ ...counts(one), box: R([-0.5 * y1, 0.5 * x0, -0.5 * y0, 0.5 * x1]) });
  });

  it('대칭 복사(x 배율 -1 — MIRROR가 만드는 값) — 상자가 배율 1 상자를 뒤집은 값', () => {
    const a = draw(ML, -1, 1, 0, true, extra);
    expect({ ...counts(a), box: R(a.box) }).toEqual({ ...counts(one), box: R([-x1, y0, -x0, y1]) });
  });
});
