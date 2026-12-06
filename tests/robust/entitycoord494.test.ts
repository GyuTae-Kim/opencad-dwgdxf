/**
 * 494차(리드가 정함 — 493차가 남긴 몫): 블록 밖 객체의 나올 수 없는 좌표·크기 칸이 도면 범위·줌 맞춤·화면 좌표를 망가뜨리지 않는다.
 * 셈(셈 도구는 저장소 밖 — 합성 DXF 하나의 원·글·선·호·폴리선·해치·타원·스플라인·블록 안 선 좌표·크기 칸을 ±1E300·1E-300·NaN 글로 바꾼
 * 입력 84와 정상 큰 값 대조 18을 앱 워커와 같은 길 readCadFile → buildSpace로): 예외·멈춤 0, 범위 > 1E30 33(원 중심·반지름·글 삽입점·높이·폭·
 * 선 끝점·호 중심·반지름·폴리선 정점·폭·해치 경계 정점·타원 중심·장축·비·스플라인 조정점·블록 안 선), 화면 Float32 좌표 무한 26 — 경고 없이.
 * 고침: 객체 하나를 마감할 때 그 객체의 범위가 |값| ≤ 2^64(493차 블록 참조 칸과 같은 상한) 밖이면 그 객체가 넣은 것을 모두 빼고
 * 있는 경고 entity.failed(「일부 객체를 그리지 못했습니다.」 — 새 원문 0). 정상 큰 값(지도 좌표·큰 도면)은 그대로.
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE } from '../../src/core/model';
import { readCadFile } from '../../src/io/index';
import { type SpaceScene, buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { bytesOf, dxfText } from './corrupt35';

const DEF: Record<string, string> = {
  NL10: '0', C10: '200', C40: '5', T10: '0', T40: '2.5', T41: '1', L10: '300', L21: '10', A10: '400', A40: '5',
  P10: '510', P20: '0', P43: '0', H10: '600', E10: '700', E11: '10', E40: '0.5', S10: '800',
};

/** 블록 B(선)·C(선 + 안쪽 블록 D 참조)·D(선), 그대로 둔 참조 1A·선 4A와 값을 바꿀 참조 1B·원 2B·글 3B·선 4B·호 5B·폴리선 6B·해치 7B·타원 8B·스플라인 9B */
function text(over: Record<string, string>): string {
  const o = { ...DEF, ...over };
  const line = (h: string, x0: string, y0: string, x1: string, y1: string) => ['0', 'LINE', ...(h ? ['5', h] : []), '8', '0', '10', x0, '20', y0, '30', '0', '11', x1, '21', y1, '31', '0'];
  const blk = (name: string, body: string[]) => ['0', 'BLOCK', '8', '0', '2', name, '70', '0', '10', '0', '20', '0', '30', '0', '3', name, ...body, '0', 'ENDBLK', '8', '0'];
  const blocks = [
    blk('B', line('', '0', '0', '10', '10')),
    blk('C', [...line('', o.NL10!, '0', '10', '10'), '0', 'INSERT', '8', '0', '2', 'D', '10', '5', '20', '5', '30', '0']),
    blk('D', line('', '0', '0', '1', '0')),
  ];
  const ents = [
    ['0', 'INSERT', '5', '1A', '8', '0', '2', 'B', '10', '0', '20', '0', '30', '0'],
    line('4A', '0', '-20', '50', '-20'),
    ['0', 'INSERT', '5', '1B', '8', '0', '2', 'C', '10', '100', '20', '0', '30', '0'],
    ['0', 'CIRCLE', '5', '2B', '8', '0', '10', o.C10!, '20', '0', '30', '0', '40', o.C40!],
    ['0', 'TEXT', '5', '3B', '8', '0', '10', o.T10!, '20', '50', '30', '0', '40', o.T40!, '41', o.T41!, '1', 'AB'],
    line('4B', o.L10!, '0', '310', o.L21!),
    ['0', 'ARC', '5', '5B', '8', '0', '10', o.A10!, '20', '0', '30', '0', '40', o.A40!, '50', '0', '51', '90'],
    ['0', 'LWPOLYLINE', '5', '6B', '8', '0', '90', '3', '70', '0', '43', o.P43!, '10', '500', '20', '0', '10', o.P10!, '20', o.P20!, '10', '520', '20', '10'],
    [
      '0', 'HATCH', '5', '7B', '8', '0', '10', '0', '20', '0', '30', '0', '210', '0', '220', '0', '230', '1', '2', 'SOLID', '70', '1', '71', '0', '91', '1',
      '92', '2', '72', '0', '73', '1', '93', '4', '10', o.H10!, '20', '0', '10', '610', '20', '0', '10', '610', '20', '10', '10', '600', '20', '10', '97', '0',
      '75', '0', '76', '1', '98', '0',
    ],
    ['0', 'ELLIPSE', '5', '8B', '8', '0', '10', o.E10!, '20', '0', '30', '0', '11', o.E11!, '21', '0', '31', '0', '40', o.E40!, '41', '0', '42', '6.283185307179586'],
    [
      '0', 'SPLINE', '5', '9B', '8', '0', '70', '8', '71', '3', '72', '8', '73', '4', '74', '0',
      '40', '0', '40', '0', '40', '0', '40', '0', '40', '1', '40', '1', '40', '1', '40', '1',
      '10', o.S10!, '20', '0', '30', '0', '10', '803', '20', '10', '30', '0', '10', '806', '20', '-10', '30', '0', '10', '810', '20', '0', '30', '0',
    ],
  ];
  return dxfText(ents, blocks);
}

/** 앱 워커와 같은 길(읽기 → 모형 공간 장면) */
function scene(over: Record<string, string> = {}): SpaceScene {
  const doc = readCadFile(bytesOf(text(over)), 'entitycoord.dxf');
  return buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) });
}

const box = (s: SpaceScene, h: string) => {
  const b = s.list.entities.find((x) => x.handle === h);
  return b ? [b.minX, b.minY, b.maxX, b.maxY] : null;
};
const bounds = (s: SpaceScene) => [s.list.minX, s.list.minY, s.list.maxX, s.list.maxY];
const failed = (s: SpaceScene) => s.warnings.find((w) => w.code === 'entity.failed')?.count ?? 0;
const HANDLES = ['1A', '4A', '1B', '2B', '3B', '4B', '5B', '6B', '7B', '8B', '9B'];

/** 화면에 올리는 Float32 묶음 좌표·글리프 변환 가운데 유한하지 않은 값의 수 */
function badCoords(s: SpaceScene): number {
  let bad = 0;
  for (const c of s.list.chunks) {
    const parts: [ArrayBuffer, number, number, number][] = [
      [c.segs, c.segCount, 6, 4],
      [c.tsegs, c.tsegCount, 6, 4],
      [c.tris, c.triCount * 3, 4, 2],
      [c.ttris, c.ttriCount * 3, 4, 2],
    ];
    for (const [buf, n, stride, k] of parts) {
      if (!n) continue;
      const f = new Float32Array(buf, 0, n * stride);
      for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) if (!Number.isFinite(f[i * stride + j]!)) bad++;
    }
  }
  const g = s.list.glyphs;
  if (g && g.instanceCount) {
    const f = new Float32Array(g.instances, 0, g.instanceCount * 12);
    for (let i = 0; i < g.instanceCount; i++) for (let k = 0; k < 8; k++) if (!Number.isFinite(f[i * 12 + k]!)) bad++;
  }
  return bad;
}

const BASE = scene();

describe('가) 블록 밖 객체의 나올 수 없는 좌표·크기(±1E300)는 그 객체만 빼고 경고 — 범위·화면 좌표·다른 객체는 그대로(494차가 고침)', () => {
  it('기준: 객체 열하나 모두 그리고 경고 없음(통과 확인)', () => {
    for (const h of HANDLES) expect(box(BASE, h), h).not.toBeNull();
    expect(failed(BASE)).toBe(0);
    expect(bounds(BASE).every((v) => Math.abs(v) < 1e4)).toBe(true);
  });

  const CASES: [string, string, Record<string, string>][] = [
    ['원 중심 x 1E300', '2B', { C10: '1E300' }],
    ['원 반지름 1E300', '2B', { C40: '1E300' }],
    ['글 삽입점 x -1E300', '3B', { T10: '-1E300' }],
    ['글 높이 1E300', '3B', { T40: '1E300' }],
    ['글 폭 비율 1E300', '3B', { T41: '1E300' }],
    ['선 시작점 x 1E300', '4B', { L10: '1E300' }],
    ['선 끝점 y -1E300', '4B', { L21: '-1E300' }],
    ['호 반지름 1E300', '5B', { A40: '1E300' }],
    ['폴리선 정점 y 1E300', '6B', { P20: '1E300' }],
    ['폴리선 폭 1E300', '6B', { P43: '1E300' }],
    ['해치 경계 정점 x -1E300', '7B', { H10: '-1E300' }],
    ['타원 장축 1E300', '8B', { E11: '1E300' }],
    ['타원 비 1E300', '8B', { E40: '1E300' }],
    ['스플라인 조정점 x -1E300', '9B', { S10: '-1E300' }],
  ];
  it.each(CASES)('%s: 범위가 기준 둘레·Float32 좌표 무한 0·그 객체만 빠지고 entity.failed 1(전에는 범위 1E300 — 줌 맞춤이 한 점, 경고 0)', (_n, owner, over) => {
    const s = scene(over);
    const b = bounds(s);
    expect(b.every((v) => Math.abs(v) < 1e4), `범위 ${b.join(', ')}`).toBe(true);
    expect(badCoords(s)).toBe(0);
    expect(box(s, owner)).toBeNull();
    for (const h of HANDLES) if (h !== owner) expect(box(s, h), h).toEqual(box(BASE, h));
    expect(failed(s)).toBe(1);
  });

  it('블록 안 객체의 나올 수 없는 좌표는 그 블록 참조째 빠지고 경고(블록 안 객체 하나만 빼는 것은 남은 일) — 범위·다른 객체 그대로', () => {
    const s = scene({ NL10: '1E300' });
    expect(bounds(s).every((v) => Math.abs(v) < 1e4)).toBe(true);
    expect(badCoords(s)).toBe(0);
    expect(box(s, '1B')).toBeNull();
    expect(box(s, '1A')).toEqual(box(BASE, '1A'));
    expect(failed(s)).toBe(1);
  });
});

describe('나) 정상 큰 값·작은 값은 그대로(크기로 자르지 않음 — 나올 수 없는 값만)', () => {
  it('지도 좌표(5E6·4E9)·큰 반지름 1E7·큰 글 높이 1E5·선 5E8·폭 1E3·상한 바로 밑 1E19: 그대로 그리고 경고 없음', () => {
    const cases: [string, Record<string, string>][] = [
      ['2B', { C10: '5E6' }],
      ['2B', { C40: '1E7' }],
      ['3B', { T10: '4E9' }],
      ['3B', { T40: '1E5' }],
      ['4B', { L10: '5E8' }],
      ['4B', { L10: '1E19' }],
      ['5B', { A10: '5E6' }],
      ['6B', { P10: '4E9' }],
      ['6B', { P43: '1E3' }],
      ['7B', { H10: '-5E6' }],
      ['8B', { E10: '5E6' }],
      ['9B', { S10: '5E6' }],
      ['1B', { NL10: '5E6' }],
    ];
    for (const [owner, over] of cases) {
      const s = scene(over);
      expect(box(s, owner), JSON.stringify(over)).not.toBeNull();
      expect(failed(s), JSON.stringify(over)).toBe(0);
      expect(badCoords(s), JSON.stringify(over)).toBe(0);
    }
  });

  it('상한(2^64) 바로 위 1E20 좌표는 나올 수 없는 값으로 뺀다', () => {
    const s = scene({ L10: '1E20' });
    expect(box(s, '4B')).toBeNull();
    expect(failed(s)).toBe(1);
  });

  it('1E-300·NaN 글(읽기가 기본값): 전과 같이 그리고 경고 없음(셈에서 어김 0 — 통과 확인)', () => {
    const cases: Record<string, string>[] = [{ C40: '1E-300' }, { L10: 'NaN' }, { E40: '1E-300' }, { P43: 'NaN' }];
    for (const over of cases) {
      const s = scene(over);
      expect(failed(s), JSON.stringify(over)).toBe(0);
      expect(bounds(s).every((v) => Number.isFinite(v) && Math.abs(v) < 1e4), JSON.stringify(over)).toBe(true);
    }
  });
});
