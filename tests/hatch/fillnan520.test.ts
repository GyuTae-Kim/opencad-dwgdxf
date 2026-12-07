/**
 * 520차: 해치 경계의 값이 유한하지 않으면(NaN·무한 — DWG·이진 DXF 실수 날값이 깨진 파일) 그리기(render/build.ts `hatch`)의
 * 삼각분할·무늬 자르기가 그 점을 말없이 버렸다 — 단색 해치는 테두리 선을 그리지 않아 표시 목록의 거르개(497차)를 거치지 않고
 * 경고 없이 사라지거나, 구멍 고리가 깨지면 구멍이 메워진 사각형, 바깥 고리가 깨지면 구멍 자리만 칠한 다른 모양이 됐다.
 * 무늬 해치도 NaN이면 경고 없이 사라졌다(519차 「다른 앱 후보」 — 거르지 않고 삼각 나누기로 넘기는 자리).
 * 고침: 다른 객체처럼(497차 — 유한하지 않은 좌표는 객체째 빼고 entity.failed) 그 고리를 표시 목록에 넘겨 객체 마감이 해치째 뺀다.
 * 나쁜 고리만 빼고 그리면 바깥 고리가 빠질 때 구멍이 바깥이 되어 칠해지므로 고르지 않는다.
 * - 글 DXF는 실수를 유한하지 않으면 0으로 읽어 이 꼴이 생기지 않으므로 DWG 왕복(날값 그대로)으로 읽기 쪽도 본다.
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, HatchEntity } from '../../src/core/model';
import { MODEL_SPACE as MS, entityDefaults } from '../../src/core/model';
import { packBulge } from '../../src/core/lwpoly';
import { createNewDocument } from '../../src/core/newdoc';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { add, newDoc } from './helpers';

type P = [number, number];
const SQ: P[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
const HOLE: P[] = [[3, 3], [7, 3], [7, 7], [3, 7]];
/** i번째 점의 x(0)나 y(1)만 v로 */
const bend = (ps: P[], i: number, k: 0 | 1, v: number): P[] => ps.map((p, j) => (j === i ? (k === 0 ? [v, p[1]] : [p[0], v]) : [p[0], p[1]]));

let n = 0x900;
const H = () => (n++).toString(16).toUpperCase();
/** 폴리선 경계 고리들(첫 고리가 바깥)의 단색(solid) 또는 사용자 무늬 해치 */
function hatch(loops: P[][], solid: boolean): HatchEntity {
  return {
    type: 'HATCH',
    ...entityDefaults(),
    handle: H(),
    layer: '0',
    patternName: solid ? 'SOLID' : '_USER',
    solid,
    associative: false,
    hatchStyle: 0,
    patternType: solid ? 1 : 0,
    patternAngle: 0,
    patternScale: 1,
    patternDouble: false,
    elevation: 0,
    paths: loops.map((l, i) => ({ flags: i ? 2 : 3, polyline: { closed: true, verts: packBulge(l.map(([x, y]) => ({ x, y, bulge: 0 }))) } })),
    patternLines: [],
    pixelSize: 0,
    seedPoints: [],
  } as HatchEntity;
}

type Drawn = { tris: number; segs: number; warns: string[] };
function drawn(doc: CadDocument): Drawn {
  const s = buildSpace(doc, MS, { text: new TextEngine(null) });
  return {
    tris: s.list.chunks.reduce((a, c) => a + c.triCount, 0),
    segs: s.list.chunks.reduce((a, c) => a + c.segCount, 0),
    warns: s.warnings.map((w) => `${w.code}:${w.count ?? ''}`),
  };
}
const draw = (...list: HatchEntity[]): Drawn => {
  const doc = newDoc();
  add(doc, ...list);
  return drawn(doc);
};

const FAILED = ['entity.failed:1'];
const NAN = Number.NaN;
const INF = Number.POSITIVE_INFINITY;

describe('520차: 경계 값이 유한하지 않은 해치는 말없이 사라지거나 다른 모양이 되지 않고 다른 객체처럼 빠지며 entity.failed', () => {
  it('대조 — 멀쩡한 단색·구멍 든 단색·무늬 해치는 그대로 그리고 경고 0', () => {
    expect(draw(hatch([SQ], true))).toEqual({ tris: 2, segs: 0, warns: [] });
    expect(draw(hatch([SQ, HOLE], true))).toEqual({ tris: 8, segs: 0, warns: [] });
    expect(draw(hatch([SQ], false))).toEqual({ tris: 0, segs: 10, warns: [] });
  });

  // 고치기 전: 단색 x NaN·y 무한은 삼각형 0·경고 0, 구멍 NaN은 구멍이 메워진 삼각형 2·경고 0, 바깥 NaN은 구멍 자리 삼각형 2·경고 0,
  // 무늬 x NaN은 선분 0·경고 0, 무늬 y 무한은 hatch.pattern_truncated 1 + entity.failed 1(무늬를 펼치려다 경계 선으로)
  it.each<[string, P[][], boolean]>([
    ['단색 x NaN', [bend(SQ, 1, 0, NAN)], true],
    ['단색 y 무한', [bend(SQ, 2, 1, INF)], true],
    ['단색 구멍 꼭짓점 NaN', [SQ, bend(HOLE, 0, 0, NAN)], true],
    ['단색 바깥 꼭짓점 음의 무한·구멍 멀쩡', [bend(SQ, 1, 0, -INF), HOLE], true],
    ['무늬 x NaN', [bend(SQ, 1, 0, NAN)], false],
    ['무늬 y 무한', [bend(SQ, 2, 1, INF)], false],
  ])('%s — 아무것도 그리지 않고 entity.failed 1', (_, loops, solid) => {
    expect(draw(hatch(loops, solid))).toEqual({ tris: 0, segs: 0, warns: FAILED });
  });

  it('같은 도면의 멀쩡한 해치는 그대로 — 깨진 해치 하나만 빠지고 entity.failed 1', () => {
    expect(draw(hatch([SQ], true), hatch([bend(SQ, 0, 1, NAN)], true), hatch([SQ], false))).toEqual({ tris: 2, segs: 10, warns: FAILED });
  });

  it('DWG 왕복 — 읽기는 NaN 날값을 그대로 두고(글 DXF와 달리) 그리기가 해치째 빼며 entity.failed 1', () => {
    const doc = createNewDocument('metric');
    doc.blocks.get(MS)!.entities.push(hatch([bend(SQ, 1, 0, NAN)], true), hatch([SQ, HOLE], true));
    const back = readDwg(writeDwg(doc).data);
    const hs = back.blocks.get(MS)!.entities.filter((e): e is HatchEntity => e.type === 'HATCH');
    expect(hs.map((h) => Array.from(h.paths[0]!.polyline!.verts).some((v) => Number.isNaN(v)))).toEqual([true, false]);
    expect(drawn(back)).toEqual({ tris: 8, segs: 0, warns: FAILED });
  });
});
