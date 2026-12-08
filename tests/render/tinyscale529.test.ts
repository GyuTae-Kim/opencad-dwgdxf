/**
 * 529차: 아주 작은 배율(1e-7 — SCALE·INSERT가 만드는 정상 값, 규격 밖 아님)로 넣은 블록 참조 안에서 세계 길이의 절대 문턱(`< 1e-9`·`< 1e-12`)이
 * 걸려 1배로 넣으면 그리는 것(짧은 선·작은 원·글·해치)이 말없이 빠지거나 다른 모양이 되는지 본다(SKP 428·429차 꼴).
 * 같은 블록을 배율 1과 1e-7로 넣어 그린 조각 수(선분·삼각형)·경고와 상자(배율·객체 크기로 나눈 값)를 견준다.
 * 고친 것: 지시선 화살촉의 길이 0 판정(render/build.ts leader — 세계 길이 1e-9)을 블록 단위(1e-9 × 참조 배율)로. 나머지 render 문턱은
 * 블록 좌표에서 보거나(해치 고리·타원 축·스플라인) 매개변수·각도라 이 배율에서 같은 그림이다(가드).
 * - DXF 글로 만든 작은 도면을 리더(readDxf)로 읽어 그린다(그리기는 블록 안 점을 참조 행렬로 세계 좌표에 옮긴 뒤 표시 목록에 넣는다).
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

/** 크기 k(블록 단위)인 객체들 — 배율 1이면 그대로, 1e-7이면 세계 크기 k × 1e-7 */
const CASES: [string, number, (k: number) => string[][]][] = [
  ['선', 5, (k) => [ent('LINE', [...xy(0, 0), ...xy(0.6 * k, 0.8 * k, 11)])]],
  ['짧은 선', 0.005, (k) => [ent('LINE', [...xy(0, 0), ...xy(0.6 * k, 0.8 * k, 11)])]],
  ['원', 2, (k) => [ent('CIRCLE', [...xy(0, 0), [40, k]])]],
  ['작은 원', 0.005, (k) => [ent('CIRCLE', [...xy(0, 0), [40, k]])]],
  ['호', 2, (k) => [ent('ARC', [...xy(0, 0), [40, k], [50, 0], [51, 90]])]],
  ['작은 호', 0.005, (k) => [ent('ARC', [...xy(0, 0), [40, k], [50, 0], [51, 90]])]],
  ['타원', 2, (k) => [ent('ELLIPSE', [...xy(0, 0), ...xy(k, 0, 11), [40, 0.5], [41, 0], [42, Math.PI * 2]])]],
  ['작은 조각 타원', 0.005, (k) => [ent('ELLIPSE', [...xy(0, 0), ...xy(k, 0, 11), [40, 0.5], [41, 0], [42, Math.PI / 2]])]],
  ['볼록 폴리선', 2, (k) => [ent('LWPOLYLINE', [[90, 2], [70, 0], [10, 0], [20, 0], [42, 1], [10, k], [20, 0]])]],
  ['작은 볼록 폴리선', 0.005, (k) => [ent('LWPOLYLINE', [[90, 2], [70, 0], [10, 0], [20, 0], [42, 1], [10, k], [20, 0]])]],
  ['너비 폴리선', 2, (k) => [ent('LWPOLYLINE', [[90, 3], [70, 0], [43, k / 10], [10, 0], [20, 0], [10, k], [20, 0], [10, k], [20, k]])]],
  ['작은 너비 폴리선', 0.005, (k) => [ent('LWPOLYLINE', [[90, 3], [70, 0], [43, k / 10], [10, 0], [20, 0], [10, k], [20, 0], [10, k], [20, k]])]],
  ['SOLID', 1, (k) => [ent('SOLID', [...xy(0, 0), ...xy(k, 0, 11), ...xy(0, k, 12), ...xy(0, k, 13)])]],
  ['작은 SOLID', 0.005, (k) => [ent('SOLID', [...xy(0, 0), ...xy(k, 0, 11), ...xy(0, k, 12), ...xy(0, k, 13)])]],
  ['스플라인', 2, (k) => [spline(k)]],
  ['작은 스플라인', 0.005, (k) => [spline(k)]],
  ['대시 선(선종류 D — 대시 k/10)', 5, (k) => [ent('LINE', [[6, 'D'], ...xy(0, 0), ...xy(k, 0, 11)])]],
  ['작은 대시 선', 0.005, (k) => [ent('LINE', [[6, 'D'], ...xy(0, 0), ...xy(k, 0, 11)])]],
  ['점', 1, () => [ent('POINT', xy(0, 0)), ent('POINT', xy(1, 1))]],
  ['지시선(화살표)', 5, (k) => [ent('LEADER', [[71, 1], [72, 0], [73, 3], [76, 2], ...xy(0, 0), ...xy(k, k / 2)])]],
  ['작은 지시선', 0.005, (k) => [ent('LEADER', [[71, 1], [72, 0], [73, 3], [76, 2], ...xy(0, 0), ...xy(k, k / 2)])]],
  ['단색 해치(선 변)', 1, (k) => [hatchLines(k, true)]],
  ['작은 단색 해치(선 변)', 0.005, (k) => [hatchLines(k, true)]],
  ['단색 해치(폴리선 경계)', 1, (k) => [hatchPoly(k)]],
  ['작은 단색 해치(폴리선 경계)', 0.005, (k) => [hatchPoly(k)]],
  ['무늬 해치', 1, (k) => [hatchLines(k, false)]],
  ['작은 무늬 해치', 0.005, (k) => [hatchLines(k, false)]],
  ['단색 해치(원 변)', 1, (k) => [hatchCircle(k)]],
  ['작은 단색 해치(원 변)', 0.005, (k) => [hatchCircle(k)]],
];

/** 차수 3 조정점 넷(크기 k) */
function spline(k: number): string[] {
  const knots: [number, V][] = [0, 0, 0, 0, 1, 1, 1, 1].map((t) => [40, t]);
  const pts: [number, V][] = [[0, 0], [k / 3, k], [(2 * k) / 3, -k], [k, 0]].flatMap(([x, y]) => xy(x!, y!));
  return ent('SPLINE', [[70, 8], [71, 3], [72, 8], [73, 4], [74, 0], ...knots, ...pts]);
}
const HEAD: [number, V][] = [...xy(0, 0), [210, 0], [220, 0], [230, 1]];
/** 선 변 넷의 사각 경계(크기 k) 해치 — 단색이거나 무늬 선 하나(간격 k/8) */
function hatchLines(k: number, solid: boolean): string[] {
  const c = [[0, 0], [k, 0], [k, k], [0, k]];
  const edges: [number, V][] = c.flatMap((a, i) => {
    const b = c[(i + 1) % 4]!;
    return [[72, 1], [10, a[0]!], [20, a[1]!], [11, b[0]!], [21, b[1]!]] as [number, V][];
  });
  const fill: [number, V][] = solid
    ? [[75, 0], [76, 1], [98, 0]]
    : [[75, 0], [76, 1], [52, 0], [41, 1], [77, 0], [78, 1], [53, 45], [43, 0], [44, 0], [45, 0], [46, k / 8], [79, 0], [98, 0]];
  return ent('HATCH', [...HEAD, [2, solid ? 'SOLID' : 'P'], [70, solid ? 1 : 0], [71, 0], [91, 1], [92, 1], [93, 4], ...edges, [97, 0], ...fill]);
}
/** 폴리선 경계(닫힘, 꼭짓점 넷 — 크기 k)의 단색 해치 */
function hatchPoly(k: number): string[] {
  const v: [number, V][] = [[0, 0], [k, 0], [k, k], [0, k]].flatMap(([x, y]) => [[10, x!], [20, y!]] as [number, V][]);
  return ent('HATCH', [...HEAD, [2, 'SOLID'], [70, 1], [71, 0], [91, 1], [92, 3], [72, 0], [73, 1], [93, 4], ...v, [97, 0], [75, 0], [76, 1], [98, 0]]);
}
/** 원 변 하나(반지름 k)의 단색 해치 */
function hatchCircle(k: number): string[] {
  const edge: [number, V][] = [[72, 2], [10, 0], [20, 0], [40, k], [50, 0], [51, 360], [73, 1]];
  return ent('HATCH', [...HEAD, [2, 'SOLID'], [70, 1], [71, 0], [91, 1], [92, 1], [93, 1], ...edge, [97, 0], [75, 0], [76, 1], [98, 0]]);
}

type Drawn = { segs: number; tris: number; box: number[]; warns: string[] };
/**
 * 블록 B(기준점 0,0)에 body를 넣고 배율 s로 한 번 넣은 도면을 그림 — 상자는 배율과 크기 k로 나눠 1만분의 1로 반올림.
 * 도면 범위($EXTMIN·$EXTMAX)도 배율에 맞춘다: 곡선 정밀도가 범위 대각선 × 2e-5라(범위가 없으면 1000) 범위를 같이 줄여야 같은 그림이 기대 값이다
 */
function draw(body: string[][], s: number, k: number): Drawn {
  const e = 2 * k * s;
  const text = [
    '0', 'SECTION', '2', 'HEADER', '9', '$EXTMIN', ...xy(-e, -e).flatMap(([c, v]) => [String(c), String(v)]),
    '9', '$EXTMAX', ...xy(e, e).flatMap(([c, v]) => [String(c), String(v)]), '0', 'ENDSEC',
    // 선종류 D: 대시 k/10, 틈 k/10(블록 단위 — 블록 안 선종류는 참조 배율을 따른다)
    '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LTYPE', '70', '1',
    '0', 'LTYPE', '2', 'D', '70', '0', '3', 'd', '72', '65', '73', '2', '40', String(k / 5), '49', String(k / 10), '74', '0', '49', String(-k / 10), '74', '0',
    '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'BLOCKS',
    '0', 'BLOCK', '8', '0', '2', 'B', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'B',
    ...body.flat(),
    '0', 'ENDBLK', '8', '0',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    ...ent('INSERT', [[2, 'B'], ...xy(0, 0), [41, s], [42, s], [43, s]]),
    '0', 'ENDSEC', '0', 'EOF', '',
  ].join('\n');
  const doc = readDxf(new TextEncoder().encode(text));
  const sp = buildSpace(doc, MS, { text: new TextEngine(null) });
  const drawn = sp.list.chunks.filter((c) => c.segCount + c.triCount > 0);
  const r = (v: number) => Math.round((v / s / k) * 1e4) / 1e4 + 0;
  return {
    segs: sp.list.chunks.reduce((a, c) => a + c.segCount, 0),
    tris: sp.list.chunks.reduce((a, c) => a + c.triCount, 0),
    box: drawn.length
      ? [r(Math.min(...drawn.map((c) => c.minX))), r(Math.min(...drawn.map((c) => c.minY))), r(Math.max(...drawn.map((c) => c.maxX))), r(Math.max(...drawn.map((c) => c.maxY)))]
      : [],
    warns: sp.warnings.map((w) => `${w.code}:${w.count ?? ''}`),
  };
}

describe('529차: 아주 작은 배율(1e-7) 블록 참조는 1배로 넣은 것과 같은 그림(조각 수·상자/배율)', () => {
  it('대조 — 배율 1로 넣으면 모든 객체가 그려지고 경고 0', () => {
    for (const [name, k, body] of CASES) {
      const a = draw(body(k), 1, k);
      expect({ name, drawn: a.segs + a.tris > 0, warns: a.warns }).toEqual({ name, drawn: true, warns: [] });
    }
  });

  // 고치기 전: 작은 지시선(첫 변 세계 길이 5.6e-10)은 화살촉 그리기 판정(build.ts leader `seg > 1e-9` — 세계 길이 절대 문턱)에 걸려 1e-7에서 화살촉이 말없이 빠졌다(삼각형 1 → 0).
  // 지시선 화살촉 크기(DIMASZ × DIMSCALE)는 참조 배율을 따르지 않아(치수 블록 없는 치수·MLEADER도 같은 꼴 — 남은 일) 지시선은 상자를 견주지 않고 조각 수·경고만
  it.each(CASES)('%s(크기 %s) — 배율 1e-7도 조각 수·경고·상자가 같음', (name, k, body) => {
    const a = draw(body(k), 1e-7, k);
    const b = draw(body(k), 1, k);
    if (name.includes('지시선')) [a.box, b.box] = [[], []];
    expect(a).toEqual(b);
  });
});
