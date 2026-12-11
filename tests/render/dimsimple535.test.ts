/**
 * 535차: 치수 블록이 없는 치수의 간단한 그림(render/build.ts `simpleDimension` — 치수 생성기가 빈 결과이거나 예외일 때만 닿음)이
 * 블록 참조 변환(배율·축마다 다른 배율·대칭·회전)을 따르는지 본다. AutoCAD는 블록 안 객체를 참조 변환째 그린다.
 * 고치기 전: 정의점만 참조 행렬로 옮기고 화살촉 크기(DIMASZ)·글 높이(DIMTXT)는 배율 없는 세계 크기, 회전 치수의 각(50)·글 방향은
 * 세계 각 그대로라 배율 0.5 블록 안에서 화살촉·글이 줄지 않고, 회전·대칭 블록 안에서 치수선이 돌지 않았다(ROADMAP 「생성 화살촉 크기의 남은 길」).
 * 고친 것: 블록 좌표에서 그림을 셈하고 선은 참조 행렬로, 화살촉은 `arrowAt`의 xf(530차 길), 글은 참조 행렬의 평면 몫을 곱한다.
 * 배율 1 최상위 그림은 고치기 전과 같다(대조 — 아래 TOP 값은 고치기 전 코드로 돌려 얻은 값).
 * - 첫 셈은 생성기 그대로(종류 7과 퇴화 꼴), 나머지 갈래는 생성기를 빈 결과로 바꿔(vi.mock) 간단한 그림의 다섯 갈래를 모두 본다.
 * - 셈(534차가 코드만 읽은 것): 프록시 그림이 그린 것 없이 false를 돌려줄 때 그 앞에 그리기 알림을 세는지.
 */
import { describe, expect, it, vi } from 'vitest';
import type { CadDocument, UnknownEntity } from '../../src/core/model';
import { MODEL_SPACE as MS, entityDefaults } from '../../src/core/model';
import { readDxf } from '../../src/io/dxf/reader';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { add, newDoc } from '../hatch/helpers';

/** 켜면 치수 생성기가 빈 결과를 돌려준다(간단한 그림 길을 부르려고) */
const h = vi.hoisted(() => ({ empty: false }));
vi.mock('../../src/edit/dim/generate', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../src/edit/dim/generate')>();
  return {
    ...mod,
    generateDimensionGeometry: (...a: Parameters<typeof mod.generateDimensionGeometry>) => {
      const g = mod.generateDimensionGeometry(...a);
      return h.empty ? { ...g, entities: [], arrowBlocks: [] } : g;
    },
  };
});

type V = number | string;
/** 객체 하나의 DXF 글 줄(층 0) */
const ent = (type: string, pairs: [number, V][]): string[] => ['0', type, '8', '0', ...pairs.flatMap(([c, v]) => [String(c), String(v)])];
const xy = (x: number, y: number, c = 10): [number, V][] => [[c, x], [c + 10, y], [c + 20, 0]];

type Drawn = { segs: number; tris: number; glyphs: number; box: number[] };
/** 1만분의 1로 반올림(-0은 0) */
const R = (a: number[]): number[] => a.map((v) => Math.round(v * 1e4) / 1e4 + 0);
/** 객체를 든 블록 B(기준점 0,0)를 배율 sx·sy·회전 rot(도)로 한 번 넣어 그림(inBlock false면 B 없이 맨 위에) — 531차 시험 틀 */
function draw(content: string[], sx: number, sy: number, rot = 0, inBlock = true): Drawn {
  const e = 40 * Math.max(Math.abs(sx), Math.abs(sy));
  const text = [
    '0', 'SECTION', '2', 'HEADER', '9', '$EXTMIN', ...xy(-e, -e).flatMap(([c, v]) => [String(c), String(v)]),
    '9', '$EXTMAX', ...xy(e, e).flatMap(([c, v]) => [String(c), String(v)]), '0', 'ENDSEC',
    '0', 'SECTION', '2', 'BLOCKS',
    ...(inBlock ? ['0', 'BLOCK', '8', '0', '2', 'B', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'B', ...content, '0', 'ENDBLK', '8', '0'] : []),
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    ...(inBlock ? ent('INSERT', [[2, 'B'], ...xy(0, 0), [41, sx], [42, sy], [43, Math.abs(sx)], [50, rot]]) : content),
    '0', 'ENDSEC', '0', 'EOF', '',
  ].join('\n');
  const doc = readDxf(new TextEncoder().encode(text));
  const sp = buildSpace(doc, MS, { text: new TextEngine(null) });
  const L = sp.list;
  // 상자는 표시 목록 전체 범위(선·삼각형·글자 인스턴스 — 533차 꼴), 반올림 전 값
  return {
    segs: L.chunks.reduce((a, c) => a + c.segCount, 0),
    tris: L.chunks.reduce((a, c) => a + c.triCount, 0),
    glyphs: L.glyphs.instanceCount,
    box: [L.minX, L.minY, L.maxX, L.maxY],
  };
}
/** 상자를 반올림한 그림(대조 값) */
const shown = (d: Drawn): Drawn => ({ ...d, box: R(d.box) });
/** 배율 1 상자를 참조 변환(축 배율 sx·sy, 회전 0 또는 90도)으로 옮긴 상자 — 그림이 참조 변환째면 그린 상자와 같다 */
function mapBox(b: number[], sx: number, sy: number, rot: 0 | 90): number[] {
  const pts = [[b[0]!, b[1]!], [b[2]!, b[1]!], [b[0]!, b[3]!], [b[2]!, b[3]!]].map(([x, y]) => [x! * sx, y! * sy]).map(([x, y]) => (rot === 90 ? [-y!, x!] : [x!, y!]));
  const xs = pts.map((p) => p[0]!);
  const ys = pts.map((p) => p[1]!);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** 간단한 그림의 다섯 갈래: 회전(0)·정렬(1) 선형, 지름(3)·반지름(4), 그 밖(각도 2·세로좌표 6 — 글만) */
const FORMS: Record<string, string[]> = {
  rotated: ent('DIMENSION', [[70, 0], [42, 10], ...xy(10, 5), ...xy(5, 6, 11), ...xy(0, 0, 13), ...xy(10, 0, 14)]),
  aligned: ent('DIMENSION', [[70, 1], [42, 10], ...xy(10, 5), ...xy(5, 6, 11), ...xy(0, 0, 13), ...xy(10, 0, 14)]),
  diameter: ent('DIMENSION', [[70, 3], [42, 20], ...xy(10, 0), ...xy(0, 1, 11), ...xy(-10, 0, 15)]),
  radius: ent('DIMENSION', [[70, 4], [42, 10], ...xy(0, 0), ...xy(5, 1, 11), ...xy(10, 0, 15)]),
  angular: ent('DIMENSION', [[70, 2], [42, 0.5], ...xy(10, 0), ...xy(5, 5, 11), ...xy(0, 0, 13), ...xy(10, 0, 14), ...xy(0, 10, 15)]),
  ordinate: ent('DIMENSION', [[70, 6], [42, 3], ...xy(3, 4), ...xy(6, 8, 11), ...xy(3, 4, 13), ...xy(6, 8, 14)]),
};
/** 참조 변환: [이름, sx, sy, 회전] */
const XFS: [string, number, number, 0 | 90][] = [
  ['배율 0.5', 0.5, 0.5, 0],
  ['배율 2', 2, 2, 0],
  ['축마다 (2, 0.5)', 2, 0.5, 0],
  ['대칭 (-1, 1)', -1, 1, 0],
  ['회전 90', 1, 1, 90],
];
/** 참조 변환마다 그린 상자가 배율 1 상자를 옮긴 것과 다른 [꼴, 변환] 목록(조각 수가 달라도 넣음) */
function misses(forms: Record<string, string[]>): string[] {
  const out: string[] = [];
  for (const [name, f] of Object.entries(forms)) {
    const base = draw(f, 1, 1);
    // 그린 것이 없는 꼴은 상자가 비어 있어 옮기지 않는다(조각·글자 수만 견줌)
    const empty = base.segs + base.tris + base.glyphs === 0;
    for (const [xn, sx, sy, rot] of XFS) {
      const d = draw(f, sx, sy, rot);
      const sameCount = d.segs === base.segs && d.tris === base.tris && d.glyphs === base.glyphs;
      if (!sameCount || (!empty && R(d.box).join() !== R(mapBox(base.box, sx, sy, rot)).join())) out.push(`${name} ${xn}`);
    }
  }
  return out;
}

/**
 * 배율 1 최상위 그림(고치기 전 코드로 돌려 얻은 값 — 고친 뒤에도 같아야).
 * 694차: 간단 그리기 숫자가 생성기와 같은 치수 문자 한 곳(`storedDimensionText`)이 되어 글만 바뀜 — 지름 「Ø20.0000」·반지름 「R10.0000」
 * (글자 7 → 8, 지름 기호 높이로 상자 위 1.18 → 1.1886)·각도 「29°」(DIMAUNIT 0·DIMADEC 0 — 전에는 도 값 toFixed(4) 「28.6479」, 글자 7 → 3).
 * 선·삼각형과 회전·정렬·세로좌표 그림은 그대로
 */
const TOP: Record<string, Drawn> = {
  rotated: { segs: 3, tris: 2, glyphs: 7, box: [0, 0, 10, 5.288] },
  aligned: { segs: 3, tris: 2, glyphs: 7, box: [0, 0, 10, 5.288] },
  diameter: { segs: 1, tris: 2, glyphs: 8, box: [-10, -0.03, 10, 1.1886] },
  radius: { segs: 1, tris: 1, glyphs: 8, box: [0, -0.03, 10, 1.18] },
  angular: { segs: 0, tris: 0, glyphs: 3, box: [4.8114, 5, 5.2014, 5.18] },
  ordinate: { segs: 0, tris: 0, glyphs: 6, box: [5.5629, 8, 6.4371, 8.18] },
};

describe('535차: 치수 블록 없는 치수의 간단한 그림이 블록 참조 변환을 따름', () => {
  it('첫 셈 — 생성기 그대로: 종류 7(생성기가 빈 결과)과 퇴화 꼴', () => {
    h.empty = false;
    const natural: Record<string, string[]> = {
      // 종류 7은 생성기가 dimension.unknown_type으로 빈 결과 — 간단한 그림의 「그 밖」(측정값 글만)
      type7: ent('DIMENSION', [[70, 7], [42, 4], ...xy(0, 0), ...xy(5, 5, 11)]),
      // 정의점이 모두 한 점인 회전 치수·중심과 지름 점이 같은 반지름 치수(생성기가 그리는지 셈)
      zeroLinear: ent('DIMENSION', [[70, 0], [42, 0], ...xy(2, 2), ...xy(2, 2, 11), ...xy(2, 2, 13), ...xy(2, 2, 14)]),
      zeroRadius: ent('DIMENSION', [[70, 4], [42, 0], ...xy(2, 2), ...xy(4, 3, 11), ...xy(2, 2, 15)]),
    };
    expect(misses(natural)).toEqual([]);
  });

  it('간단한 그림 다섯 갈래 — 배율·축마다 다른 배율·대칭·회전 참조 안 상자가 배율 1 상자를 옮긴 것과 같음', () => {
    h.empty = true;
    try {
      expect(misses(FORMS)).toEqual([]);
    } finally {
      h.empty = false;
    }
  });

  it('대조 — 배율 1 최상위 그림은 고치기 전과 같고, 배율 1 참조 안 그림과도 같음', () => {
    h.empty = true;
    try {
      const top: Record<string, Drawn> = {};
      for (const [name, f] of Object.entries(FORMS)) {
        top[name] = shown(draw(f, 1, 1, 0, false));
        expect(shown(draw(f, 1, 1))).toEqual(top[name]);
      }
      expect(top).toEqual(TOP);
    } finally {
      h.empty = false;
    }
  });
});

type Chunk = { type: number; size: number; body: (dv: DataView, o: number) => void };
/** 묶음들로 프록시 그림 바이트를 만든다(tests/render/proxynan521.test.ts 꼴) */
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
/** 형 20 채움 켬 — 그리는 원소가 아님 */
const fillOn: Chunk = { type: 20, size: 4, body: (dv, o) => dv.setInt32(o, 1, true) };
/** 형 3 세 점 원 — 세 점이 한 줄이면 그리지 않음 */
const circle3 = (pts: [number, number, number][]): Chunk => ({ type: 3, size: 72, body: (dv, o) => pts.flat().forEach((v, i) => dv.setFloat64(o + i * 8, v, true)) });
let n = 0xb35;
const proxy = (...chunks: Chunk[]): UnknownEntity =>
  ({ type: 'UNKNOWN', ...entityDefaults(), handle: (n++).toString(16).toUpperCase(), layer: '0', originalType: 'ACAD_PROXY_ENTITY', graphics: stream(chunks) }) as UnknownEntity;
function drawProxy(e: UnknownEntity): { segs: number; warns: string[] } {
  const doc: CadDocument = newDoc();
  add(doc, e);
  const s = buildSpace(doc, MS, { text: new TextEngine(null) });
  return { segs: s.list.chunks.reduce((a, c) => a + c.segCount + c.triCount, 0), warns: s.warnings.map((w) => `${w.code}:${w.count ?? ''}`) };
}

describe('535차 셈 — 프록시 그림이 false를 돌려주기 전의 그리기 알림', () => {
  it('그리는 원소가 없는 프록시(채움만)·한 줄 세 점 원만 든 프록시 — 그리기 알림 없이 entity.not_drawn 하나', () => {
    expect(drawProxy(proxy(fillOn))).toEqual({ segs: 0, warns: ['entity.not_drawn:1'] });
    expect(drawProxy(proxy(circle3([[0, 0, 0], [1, 0, 0], [2, 0, 0]])))).toEqual({ segs: 0, warns: ['entity.not_drawn:1'] });
  });
});
