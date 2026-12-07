/**
 * 521차: 프록시 그림(ODA 명세 29장)의 채운 다각형(형 7)·셸 면(형 9)은 테두리 선 없이 삼각분할(render/build.ts `proxy`)만 냈다 —
 * 점 값이 유한하지 않으면(NaN·무한 — 프록시 그림 바이트의 실수 날값) 삼각분할이 그 점을 말없이 버려, 표시 목록의 거르개(497차)를
 * 거치지 않고 경고 없이 사라지거나 다른 모양이 됐다(520차 「남은 일」 — 단색 해치와 같은 꼴).
 * 고침: 채우지 않는 프록시 선처럼(497차 — 유한하지 않은 좌표는 객체째 빼고 entity.failed) 그 다각형을 선으로 넘겨 객체 마감이 프록시째 뺀다.
 * - 프록시 그림은 바이트를 그리기 때 해석하므로(render/proxy.ts) 바이트에 날값을 넣어 읽기와 그리기를 함께 본다.
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, UnknownEntity } from '../../src/core/model';
import { MODEL_SPACE as MS, entityDefaults } from '../../src/core/model';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { add, newDoc } from '../hatch/helpers';

type Chunk = { type: number; size: number; body: (dv: DataView, o: number) => void };
/** 묶음들로 프록시 그림 바이트를 만든다(tests/render/proxy.test.ts 꼴) */
function stream(chunks: Chunk[]): Uint8Array {
  const total = 8 + chunks.reduce((a, c) => a + 8 + c.size, 0);
  const dv = new DataView(new ArrayBuffer(total));
  dv.setUint32(0, total, true);
  dv.setUint32(4, chunks.length, true);
  let p = 8;
  for (const c of chunks) {
    dv.setUint32(p, 8 + c.size, true);
    dv.setUint32(p + 4, c.type, true);
    c.body(dv, p + 8);
    p += 8 + c.size;
  }
  return new Uint8Array(dv.buffer);
}
type V = [number, number, number];
/** 형 20 채움 켬·끔 */
const fill = (on: boolean): Chunk => ({ type: 20, size: 4, body: (dv, o) => dv.setInt32(o, on ? 1 : 0, true) });
/** 형 7 다각형(채움이 켜져 있으면 채운 다각형) */
const polygon = (pts: V[]): Chunk => ({
  type: 7,
  size: 4 + pts.length * 24,
  body: (dv, o) => {
    dv.setInt32(o, pts.length, true);
    pts.flat().forEach((v, i) => dv.setFloat64(o + 4 + i * 8, v, true));
  },
});
/** 형 9 셸(꼭짓점 목록 + 면 목록 — 면마다 꼭짓점 수와 번호들) */
const shell = (verts: V[], faces: number[][]): Chunk => {
  const list = faces.flatMap((f) => [f.length, ...f]);
  return {
    type: 9,
    size: 4 + verts.length * 24 + 4 + list.length * 4,
    body: (dv, o) => {
      dv.setInt32(o, verts.length, true);
      verts.flat().forEach((v, i) => dv.setFloat64(o + 4 + i * 8, v, true));
      let q = o + 4 + verts.length * 24;
      dv.setInt32(q, list.length, true);
      for (const v of list) dv.setInt32((q += 4), v, true);
    },
  };
};

const SQ: V[] = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]];
const FACES = [[0, 1, 2], [0, 2, 3]];
/** i번째 점의 k축 값만 v로 */
const bend = (ps: V[], i: number, k: 0 | 1 | 2, v: number): V[] => ps.map((p, j) => (j === i ? (p.map((c, m) => (m === k ? v : c)) as V) : [...p] as V));

let n = 0xa21;
const proxy = (...chunks: Chunk[]): UnknownEntity =>
  ({ type: 'UNKNOWN', ...entityDefaults(), handle: (n++).toString(16).toUpperCase(), layer: '0', originalType: 'ACAD_PROXY_ENTITY', graphics: stream(chunks) }) as UnknownEntity;

type Drawn = { tris: number; segs: number; warns: string[] };
function drawn(doc: CadDocument): Drawn {
  const s = buildSpace(doc, MS, { text: new TextEngine(null) });
  return {
    tris: s.list.chunks.reduce((a, c) => a + c.triCount, 0),
    segs: s.list.chunks.reduce((a, c) => a + c.segCount, 0),
    warns: s.warnings.map((w) => `${w.code}:${w.count ?? ''}`),
  };
}
const draw = (...list: UnknownEntity[]): Drawn => {
  const doc = newDoc();
  add(doc, ...list);
  return drawn(doc);
};

const FAILED = ['entity.failed:1'];
const NAN = Number.NaN;
const INF = Number.POSITIVE_INFINITY;

describe('521차: 점 값이 유한하지 않은 프록시 채움은 말없이 사라지거나 다른 모양이 되지 않고 다른 객체처럼 빠지며 entity.failed', () => {
  it('대조 — 멀쩡한 채운 다각형·셸·채우지 않은 다각형은 그대로 그리고 경고 0', () => {
    expect(draw(proxy(fill(true), polygon(SQ)))).toEqual({ tris: 2, segs: 0, warns: [] });
    expect(draw(proxy(fill(true), shell(SQ, FACES)))).toEqual({ tris: 2, segs: 0, warns: [] });
    expect(draw(proxy(fill(false), polygon(SQ)))).toEqual({ tris: 0, segs: 4, warns: [] });
  });

  it('대조 — 채우지 않은 다각형의 x NaN은 이미 497차 길(프록시째 빠지고 entity.failed 1)', () => {
    expect(draw(proxy(fill(false), polygon(bend(SQ, 1, 0, NAN))))).toEqual({ tris: 0, segs: 0, warns: FAILED });
  });

  it.each<[string, Chunk]>([
    ['채운 다각형 x NaN', polygon(bend(SQ, 1, 0, NAN))],
    ['채운 다각형 y 무한', polygon(bend(SQ, 2, 1, INF))],
    ['채운 다각형 z 음의 무한', polygon(bend(SQ, 3, 2, -INF))],
    ['셸 면 꼭짓점 x NaN', shell(bend(SQ, 2, 0, NAN), FACES)],
  ])('%s — 아무것도 그리지 않고 entity.failed 1', (_, prim) => {
    expect(draw(proxy(fill(true), prim))).toEqual({ tris: 0, segs: 0, warns: FAILED });
  });

  it('같은 도면의 멀쩡한 프록시는 그대로 — 깨진 프록시 하나만 빠지고 entity.failed 1', () => {
    const broken = proxy(fill(true), polygon(SQ), polygon(bend(SQ, 0, 1, NAN)));
    expect(draw(proxy(fill(true), polygon(SQ)), broken, proxy(fill(false), polygon(SQ)))).toEqual({ tris: 2, segs: 4, warns: FAILED });
  });
});
