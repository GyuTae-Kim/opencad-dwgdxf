/**
 * 493차(SKP 386~388·STEP 378·379 꼴 — 리드가 정함): 블록 참조의 나올 수 없는 배치 값이 도면 범위·줌 맞춤·화면 좌표를 망가뜨리지 않는다.
 * 셈(셈 도구는 저장소 밖 — 합성 DXF 하나의 변환 칸을 ±1E300·1E-300·NaN 글·0 길이 법선으로 바꾼 입력 86과 정상 큰 값 대조 9를
 * 앱 워커와 같은 길 readCadFile → buildSpace로): 예외·멈춤 0, 범위 > 1E30 26(그 가운데 블록 참조 변환 18 — 삽입점 10/20·배율 41/42·
 * 블록 기준점 10/20·안쪽 블록 참조 배율·MINSERT 간격 44/45, 각 ±1E300), 화면 Float32 좌표 무한 15. 줌 맞춤에서 멀쩡한 블록 참조(대각 14)의
 * 크기/범위가 1.4e-299 — 한 점이었다, 경고 없이.
 * 고침: 블록 참조 한 칸의 배치 행렬 x'·y' 줄이 유한하고 |값| ≤ 2^64(SKP placementOk와 같은 상한)가 아니면 그 칸만 그리지 않고
 * 있는 경고 entity.failed(「일부 객체를 그리지 못했습니다.」 — 새 원문 0). 정상 큰 값(지도 좌표·큰 배율·작은 배율)은 그대로.
 */
import { describe, expect, it } from 'vitest';
import { MODEL_SPACE, type CadDocument, type InsertEntity } from '../../src/core/model';
import { readCadFile } from '../../src/io/index';
import { type SpaceScene, buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { bytesOf, dxfText } from './corrupt35';

const DEF: Record<string, string> = {
  I10: '100', I20: '0', I41: '1', I42: '1', I50: '0', I210: '0', I220: '0', I230: '1',
  M44: '20', M45: '20', B10: '0', B20: '0', NI41: '1',
};

/** 블록 B(선)·C(선 + 안쪽 블록 D 참조)·D(선), 그대로 둔 참조 1A·선 4A와 값을 바꿀 참조 1B(블록 C, 삽입점 (100, 0)) */
function text(over: Record<string, string>, minsert = false): string {
  const o = { ...DEF, ...over };
  const line = (h: string, x0: string, y0: string, x1: string, y1: string) => ['0', 'LINE', ...(h ? ['5', h] : []), '8', '0', '10', x0, '20', y0, '30', '0', '11', x1, '21', y1, '31', '0'];
  const blk = (name: string, bx: string, by: string, body: string[]) => ['0', 'BLOCK', '8', '0', '2', name, '70', '0', '10', bx, '20', by, '30', '0', '3', name, ...body, '0', 'ENDBLK', '8', '0'];
  const blocks = [
    blk('B', '0', '0', line('', '0', '0', '10', '10')),
    blk('C', o.B10!, o.B20!, [...line('', '0', '0', '10', '10'), '0', 'INSERT', '8', '0', '2', 'D', '10', '5', '20', '5', '30', '0', '41', o.NI41!, '42', '1', '43', '1']),
    blk('D', '0', '0', line('', '0', '0', '1', '0')),
  ];
  const ents = [
    ['0', 'INSERT', '5', '1A', '8', '0', '2', 'B', '10', '0', '20', '0', '30', '0'],
    line('4A', '0', '-20', '50', '-20'),
    [
      '0', 'INSERT', '5', '1B', '8', '0', '2', 'C', '10', o.I10!, '20', o.I20!, '30', '0', '41', o.I41!, '42', o.I42!, '43', '1', '50', o.I50!,
      ...(minsert ? ['70', '2', '71', '2', '44', o.M44!, '45', o.M45!] : []),
      '210', o.I210!, '220', o.I220!, '230', o.I230!,
    ],
  ];
  return dxfText(ents, blocks);
}

/** 앱 워커와 같은 길(읽기 → 모형 공간 장면) */
function scene(over: Record<string, string> = {}, minsert = false, edit?: (d: CadDocument) => void): SpaceScene {
  const doc = readCadFile(bytesOf(text(over, minsert)), 'placement.dxf');
  edit?.(doc);
  return buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) });
}

const box = (s: SpaceScene, h: string) => {
  const b = s.list.entities.find((x) => x.handle === h);
  return b ? [b.minX, b.minY, b.maxX, b.maxY] : null;
};
const bounds = (s: SpaceScene) => [s.list.minX, s.list.minY, s.list.maxX, s.list.maxY];
const failed = (s: SpaceScene) => s.warnings.find((w) => w.code === 'entity.failed')?.count ?? 0;

/** 화면에 올리는 Float32 묶음 좌표 가운데 유한하지 않은 값의 수 */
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
  return bad;
}

const BASE = scene();

describe('가) 나올 수 없는 배치 값(±1E300)의 블록 참조 칸은 그리지 않고 경고 — 범위·화면 좌표는 멀쩡한 객체 그대로(493차가 고침)', () => {
  it('기준: 1A·4A·1B 모두 그리고 경고 없음(통과 확인)', () => {
    expect(bounds(BASE)).toEqual([0, -20, 110, 10]);
    expect(box(BASE, '1B')).toEqual([100, 0, 110, 10]);
    expect(failed(BASE)).toBe(0);
  });

  const CASES: [string, Record<string, string>, boolean][] = [
    ['삽입점 x 1E300', { I10: '1E300' }, false],
    ['삽입점 x -1E300', { I10: '-1E300' }, false],
    ['삽입점 y 1E300', { I20: '1E300' }, false],
    ['배율 x 1E300', { I41: '1E300' }, false],
    ['배율 y -1E300', { I42: '-1E300' }, false],
    ['블록 기준점 x 1E300', { B10: '1E300' }, false],
    ['블록 기준점 y -1E300', { B20: '-1E300' }, false],
    ['안쪽 블록 참조 배율 1E300', { NI41: '1E300' }, false],
    ['MINSERT 열 간격 1E300', { M44: '1E300' }, true],
    ['MINSERT 행 간격 -1E300', { M45: '-1E300' }, true],
  ];
  it.each(CASES)('%s: 범위가 유한하고 1E30 밑·Float32 좌표 무한 0·멀쩡한 1A·4A 그대로·entity.failed 경고(전에는 범위 1E300 — 줌 맞춤이 한 점, 경고 0)', (_n, over, minsert) => {
    const s = scene(over, minsert);
    const b = bounds(s);
    expect(b.every((v) => Number.isFinite(v) && Math.abs(v) < 1e30), `범위 ${b.join(', ')}`).toBe(true);
    expect(badCoords(s)).toBe(0);
    expect(box(s, '1A')).toEqual(box(BASE, '1A'));
    expect(box(s, '4A')).toEqual(box(BASE, '4A'));
    expect(failed(s)).toBeGreaterThan(0);
  });

  it('MINSERT: 나올 수 없는 간격이면 그 칸만 빠지고 첫 열(간격을 곱하지 않는 칸)은 그대로 그린다', () => {
    const s = scene({ M44: '1E300' }, true);
    // 2×2 가운데 열 1(x에 간격을 더하는 칸) 둘만 빠진다
    expect(failed(s)).toBe(2);
    expect(box(s, '1B')).toEqual([100, 0, 110, 30]);
  });

  it('읽은 문서의 삽입점이 NaN·배율이 무한(DWG 이진 double 꼴)이어도 그 칸을 그리지 않고 경고한다(전에는 조각만 조용히 빠짐)', () => {
    for (const edit of [(e: InsertEntity) => (e.insert = { ...e.insert, x: NaN }), (e: InsertEntity) => (e.scale = { ...e.scale, y: Infinity })]) {
      const s = scene({}, false, (d) => edit(d.blocks.get(MODEL_SPACE)!.entities.find((e) => e.handle === '1B') as InsertEntity));
      expect(bounds(s)).toEqual([0, -20, 50, 10]);
      expect(box(s, '1B')).toBeNull();
      expect(failed(s)).toBe(1);
    }
  });
});

describe('나) 정상 큰 값·작은 값은 그대로(크기로 자르지 않음 — 나올 수 없는 값만)', () => {
  it('지도 좌표 삽입점(5E6·4E9)·배율 1E6·1E-6·블록 기준점 -5E6·MINSERT 간격 1E6: 그대로 그리고 경고 없음', () => {
    const cases: [Record<string, string>, boolean, number[]][] = [
      [{ I10: '5E6' }, false, [5e6, 0, 5e6 + 10, 10]],
      [{ I20: '4E9' }, false, [100, 4e9, 110, 4e9 + 10]],
      [{ I41: '1E6' }, false, [100, 0, 100 + 1e7, 10]],
      [{ I41: '1E-6' }, false, [100, 0, 100 + 1e-5, 10]],
      [{ B10: '-5E6' }, false, [5e6 + 100, 0, 5e6 + 110, 10]],
      [{ M44: '1E6' }, true, [100, 0, 1e6 + 110, 30]],
    ];
    for (const [over, minsert, want] of cases) {
      const s = scene(over, minsert);
      const b = box(s, '1B')!;
      expect(b, JSON.stringify(over)).not.toBeNull();
      b.forEach((v, i) => expect(v, `${JSON.stringify(over)} 칸 ${i}`).toBeCloseTo(want[i]!, 6));
      expect(failed(s)).toBe(0);
      expect(badCoords(s)).toBe(0);
    }
  });

  it('배율 1E-300·NaN 글(읽기가 기본값)·회전 1E300·0 길이 법선: 전과 같이 그리고 경고 없음(셈에서 어김 0 — 통과 확인)', () => {
    const cases: Record<string, string>[] = [{ I41: '1E-300' }, { I41: 'NaN' }, { I50: '1E300' }, { I210: '0', I220: '0', I230: '0' }];
    for (const over of cases) {
      const s = scene(over);
      expect(box(s, '1B'), JSON.stringify(over)).not.toBeNull();
      expect(failed(s)).toBe(0);
      expect(bounds(s).every((v) => Number.isFinite(v) && Math.abs(v) < 1e30)).toBe(true);
    }
  });
});
