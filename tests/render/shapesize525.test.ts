/**
 * 525차: SHAPE(SHX 도형 객체)의 너비 비율(DXF 41)이 음수이거나 크기(DXF 40)가 0·음수면(규격 밖) 그리기(render/build.ts
 * SHAPE → emitShape)가 그 값을 그대로 곱해 — 너비 비율 음수는 좌우로 뒤집힌 도형, 크기 0은 넣는 점 하나, 크기 음수는
 * 넣는 점 건너편으로 180° 뒤집힌 도형을 — 모두 경고 없이 그렸다(522차 원·호·타원, 523차 스플라인과 같은 꼴 —
 * STEP 408·410차 「규격 밖 값을 말없이 다른 그림으로」). 고치기 전 이 파일의 단언 실패 3(41 음수·40 = 0·40 음수).
 * 고침:
 * - 너비 비율 음수는 리드 판단으로 옛 동작(좌우로 뒤집어 그림) 그대로 — 대칭 복사한 SHAPE가 음수 너비로 저장될 수 있다(사용자 결정 거리).
 * - 크기 0·음수는 반지름이 규격 밖인 원(522차)처럼 그리지 않고 entity.failed로 센다.
 * - 값이 유한하지 않으면 리더가 이미 entity.bad_size로 알리고 0으로 읽는다(너비 비율은 1, 크기는 위 판정으로 빠짐).
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE as MS } from '../../src/core/model';
import { readDxf } from '../../src/io/dxf/reader';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { ShxLibrary } from '../../src/text/shx';

/** 도형 하나(번호 1, 이름 BOX525)짜리 SHX — 펜 내림 · 동쪽으로 1 · 북쪽으로 1 */
function shx(): Uint8Array {
  const head = Array.from('AutoCAD-86 shapes 1.0\r\n', (c) => c.charCodeAt(0));
  const def = [...Array.from('BOX525', (c) => c.charCodeAt(0)), 0, 0x01, 0x10, 0x14, 0x00];
  return new Uint8Array([...head, 0x1a, 1, 0, 1, 0, 1, 0, 1, 0, def.length, 0, ...def]);
}

type Pair = [number, string | number];
/** 넣는 점 (10, 10)의 SHAPE 하나(층 0) */
const shape = (pairs: Pair[]): string[] => ['0', 'SHAPE', '8', '0', '10', '10', '20', '10', '30', '0', '2', 'BOX525', ...pairs.flatMap(([c, v]) => [String(c), String(v)])];

type Drawn = { segs: number; box: number[]; read: string[]; warns: string[] };
function draw(...list: string[][]): Drawn {
  const text = ['0', 'SECTION', '2', 'ENTITIES', ...list.flat(), '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  const doc = readDxf(new TextEncoder().encode(text));
  const lib = new ShxLibrary();
  lib.add('box525.shx', shx());
  const engine = new TextEngine(null);
  engine.shx = lib;
  const s = buildSpace(doc, MS, { text: engine });
  const drawn = s.list.chunks.filter((c) => c.segCount > 0);
  return {
    segs: s.list.chunks.reduce((a, c) => a + c.segCount, 0),
    box: drawn.length ? [Math.min(...drawn.map((c) => c.minX)), Math.min(...drawn.map((c) => c.minY)), Math.max(...drawn.map((c) => c.maxX)), Math.max(...drawn.map((c) => c.maxY))] : [],
    read: doc.warnings.map((w) => w.code),
    warns: s.warnings.map((w) => `${w.code}:${w.count ?? ''}`),
  };
}

/** 크기 2 · 너비 비율 1이면 넣는 점에서 오른쪽 위로 2 × 2 */
const BOX2: Drawn = { segs: 2, box: [10, 10, 12, 12], read: [], warns: [] };
const NONE = { segs: 0, box: [], warns: ['entity.failed:1'] };

describe('525차: 너비 비율 음수·크기 0·음수인 SHAPE를 뒤집힌 도형·점으로 말없이 그리지 않는다', () => {
  it('대조 — 멀쩡한 SHAPE(크기 2, 너비 비율 없음·1·0.5)는 그대로 그리고 경고 0, 너비 비율 0은 리더가 1로 읽음', () => {
    expect(draw(shape([[40, 2]]))).toEqual(BOX2);
    expect(draw(shape([[40, 2], [41, 1]]))).toEqual(BOX2);
    expect(draw(shape([[40, 2], [41, 0]]))).toEqual(BOX2);
    expect(draw(shape([[40, 2], [41, 0.5]]))).toEqual({ ...BOX2, box: [10, 10, 11, 12] });
  });

  // 리드: 너비 비율 음수는 대칭 복사한 SHAPE가 그렇게 저장될 수 있어 규격 밖이라고 단정할 근거가 없다 — 옛 동작(좌우로 뒤집어 그림)을
  // 지키는 가드로 둔다(1로 그릴지는 사용자 결정 거리)
  it('너비 비율이 음수면 옛 동작 그대로 좌우로 뒤집어 그린다(경고 0)', () => {
    for (const w of [-2, -0.5, -1]) expect(draw(shape([[40, 2], [41, w]])), `41 = ${w}`).toEqual({ ...BOX2, box: [10 + 2 * w, 10, 10, 12] });
  });

  it('크기가 0이면 넣는 점 하나, 음수면 건너편으로 뒤집힌 도형 — 둘 다 그리지 않고 entity.failed', () => {
    for (const size of [0, -2, -0.5]) expect(draw(shape([[40, size]])), `40 = ${size}`).toMatchObject({ ...NONE, read: [] });
  });

  it('값이 유한하지 않으면 리더가 이미 알린다 — 너비 비율은 1로, 크기는 0으로 읽혀 위 판정으로 빠짐', () => {
    expect(draw(shape([[40, 2], [41, '1e999']]))).toEqual({ ...BOX2, read: ['entity.bad_size'] });
    expect(draw(shape([[40, 2], [41, 'nan']]))).toEqual({ ...BOX2, read: ['entity.bad_size'] });
    expect(draw(shape([[40, '1e999']]))).toMatchObject({ ...NONE, read: ['entity.bad_size'] });
  });

  it('규격 밖 SHAPE가 섞여도 멀쩡한 SHAPE는 그대로 그리고 빠진 것만 센다', () => {
    expect(draw(shape([[40, 2]]), shape([[40, -2]]), shape([[40, 0]]))).toEqual({ ...BOX2, warns: ['entity.failed:2'] });
  });
});
