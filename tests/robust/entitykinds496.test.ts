/**
 * 496차(리드가 정함 — 494차가 남긴 (2)): 494차 셈이 보지 않은 종류의 나올 수 없는 좌표·크기가 도면 범위·줌 맞춤·화면 좌표를 망가뜨리지 않는다.
 * 셈(셈 도구는 저장소 밖 — 합성 DXF 하나의 여러 줄 글·블록 없는 치수(사용자 글 위치·화살 크기)·점·솔리드·트레이스·3D 면·이미지·외부 참조 삽입·
 * 무한선과 배치 뷰포트 칸 21개를 ±1E300·NaN 글·2^64 넘음(2E19)으로 바꾼 입력 84와 정상 큰 값 대조 14를 앱 워커와 같은 길
 * readCadFile → buildSpace(모형·배치) → layoutViewports·viewportXf로): 객체 상자를 키우는 종류는 494차 길(객체를 마감할 때 상자가 ±2^64 밖이면
 * 그 객체만 빼고 entity.failed)로 이미 막힘 — 어김 0·경고와 함께 빠짐 40. 상자 밖 두 갈래만 어김 18:
 * 무한선의 지나는 점(상자를 키우지 않음 — ±1E300이면 화면이 자른 선의 길이가 0이 되어 경고 없이 사라짐)과
 * 뷰포트의 보기 변환(보기 중심·대상·높이 — 표시 목록 밖에서 화면·내보내기·스냅이 씀: 화면 좌표 무한·모형이 한 점으로, 틀만 빠져도 화면 길에 남음).
 * 고침: 같은 상한(2^64)·있는 경고 entity.failed(새 원문 0) — 무한선은 객체를 마감할 때 그 객체의 무한선 점도 보고,
 * 뷰포트는 틀(배치 장면)과 화면 길(layoutViewports)이 같은 판정 viewportOk로 함께 뺀다. 정상 큰 값(지도 좌표·큰 보기 높이)은 그대로.
 */
import { describe, expect, it } from 'vitest';
import { type CadDocument, MODEL_SPACE, tableKey } from '../../src/core/model';
import { readCadFile } from '../../src/io/index';
import { type SpaceScene, buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { layoutViewports, viewportXf } from '../../src/app/scene';
import { bytesOf, dxfText } from './corrupt35';

const DEF: Record<string, string> = {
  MT10: '0', MT40: '2.5', DM11: '925', DASZ: '2.5', PT10: '100', SO10: '1000', FC10: '1200',
  IM10: '1300', IM11: '1', IM13: '10', XR10: '1400', XR41: '1', XL10: '0',
  VP10: '100', VP40: '120', VP12: '700', VP45: '400', VP17: '0',
};

/**
 * 블록 B(선)·외부 참조 블록 XREF1(내용 없음)·배치 공간, 모형: 그대로 둔 참조 1A·선 4A와 값을 바꿀 여러 줄 글 MT·치수 DM(블록 없음)·점 PT·
 * 솔리드 SO·3D 면 FC·이미지 IM·외부 참조 삽입 XR·무한선 XL, 배치: 전체 용지 뷰포트 V1·값을 바꿀 V2·그대로 둔 V3
 */
function text(over: Record<string, string>): string {
  const o = { ...DEF, ...over };
  const blk = (name: string, flags: string, body: string[], extra: string[] = []) => ['0', 'BLOCK', '8', '0', '2', name, '70', flags, '10', '0', '20', '0', '30', '0', '3', name, ...extra, ...body, '0', 'ENDBLK', '8', '0'];
  const line = (h: string, x0: string, y0: string, x1: string, y1: string) => ['0', 'LINE', ...(h ? ['5', h] : []), '8', '0', '10', x0, '20', y0, '30', '0', '11', x1, '21', y1, '31', '0'];
  const quad = (type: string, h: string, x0: string, y: number, d: number) => [
    '0', type, '5', h, '8', '0', '10', x0, '20', String(y), '30', '0', '11', String(d + 10), '21', String(y), '31', '0',
    '12', String(d), '22', String(y + 10), '32', '0', '13', String(d + 10), '23', String(y + 10), '33', '0',
  ];
  const vp = (h: string, cx: string, w: string, st: string, vc: string, vt: string, vh: string) => [
    '0', 'VIEWPORT', '5', h, '8', '0', '67', '1', '10', cx, '20', '100', '30', '0', '40', w, '41', '80', '68', st, '69', st,
    '12', vc, '22', '0', '17', vt, '27', '0', '37', '0', '45', vh,
  ];
  const blocks = [blk('B', '0', line('', '0', '0', '10', '10')), blk('XREF1', '4', [], ['1', 'x.dwg']), blk('*Paper_Space', '0', [])];
  const ents = [
    ['0', 'INSERT', '5', '1A', '8', '0', '2', 'B', '10', '0', '20', '0', '30', '0'],
    line('4A', '0', '-20', '50', '-20'),
    ['0', 'MTEXT', '5', 'MT', '8', '0', '10', o.MT10!, '20', '80', '30', '0', '40', o.MT40!, '41', '20', '71', '1', '1', 'AB'],
    [
      '0', 'DIMENSION', '5', 'DM', '8', '0', '10', '900', '20', '30', '30', '0', '11', o.DM11!, '21', '35', '31', '0', '70', '128', '3', 'Standard',
      '13', '900', '23', '0', '33', '0', '14', '950', '24', '0', '34', '0', '50', '0',
      '1001', 'ACAD', '1000', 'DSTYLE', '1002', '{', '1070', '41', '1040', o.DASZ!, '1002', '}',
    ],
    ['0', 'POINT', '5', 'PT', '8', '0', '10', o.PT10!, '20', '-40', '30', '0'],
    quad('SOLID', 'SO', o.SO10!, 100, 1000),
    quad('3DFACE', 'FC', o.FC10!, 120, 1200),
    ['0', 'IMAGE', '5', 'IM', '8', '0', '10', o.IM10!, '20', '0', '30', '0', '11', o.IM11!, '21', '0', '31', '0', '12', '0', '22', '1', '32', '0', '13', o.IM13!, '23', '10', '70', '7', '280', '0'],
    ['0', 'INSERT', '5', 'XR', '8', '0', '2', 'XREF1', '10', o.XR10!, '20', '-100', '30', '0', '41', o.XR41!, '42', '1', '43', '1'],
    ['0', 'XLINE', '5', 'XL', '8', '0', '10', o.XL10!, '20', '-50', '30', '0', '11', '1', '21', '0', '31', '0'],
    vp('V1', '148.5', '297', '1', '148.5', '0', '210'),
    vp('V2', o.VP10!, o.VP40!, '2', o.VP12!, o.VP17!, o.VP45!),
    vp('V3', '250', '60', '3', '700', '0', '400'),
  ];
  return dxfText(ents, blocks);
}

interface Built {
  doc: CadDocument;
  model: SpaceScene;
  paper: SpaceScene;
  vps: string[];
}

/** 앱 워커와 같은 길(읽기 → 모형·배치 장면) + 화면이 뷰포트를 그리는 길(layoutViewports) */
function build(over: Record<string, string> = {}): Built {
  const doc = readCadFile(bytesOf(text(over)), 'entitykinds.dxf');
  const lay = doc.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE)!;
  return {
    doc,
    model: buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) }),
    paper: buildSpace(doc, lay.blockName, { text: new TextEngine(null) }),
    vps: layoutViewports(doc, lay).map((v) => v.handle),
  };
}

const box = (s: SpaceScene, h: string) => {
  const b = s.list.entities.find((x) => x.handle === h);
  return b ? [b.minX, b.minY, b.maxX, b.maxY] : null;
};
const bounds = (s: SpaceScene) => [s.list.minX, s.list.minY, s.list.maxX, s.list.maxY];
const failed = (s: SpaceScene) => s.warnings.find((w) => w.code === 'entity.failed')?.count ?? 0;
const small = (s: SpaceScene) => bounds(s).every((v) => Number.isFinite(v) && Math.abs(v) < 1e4);
const MODEL = ['1A', '4A', 'MT', 'DM', 'PT', 'SO', 'FC', 'IM', 'XR'];
const xf = (b: Built, h: string) => {
  const v = b.doc.blocks.get(tableKey(b.doc.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE)!.blockName))!.entities.find((e) => e.handle === h);
  if (!v || v.type !== 'VIEWPORT') return null;
  const x = viewportXf(b.doc, v);
  return [x.k, x.refX, x.refY];
};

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

const BASE = build();

describe('가) 객체 상자를 키우는 종류는 494차 길로 막힘 — 그 객체만 빠지고 경고, 범위·화면 좌표·다른 객체 그대로(막힘을 고정)', () => {
  it('기준: 모형 객체 아홉·무한선·뷰포트 V2·V3 모두 그리고 경고 없음(통과 확인)', () => {
    for (const h of MODEL) expect(box(BASE.model, h), h).not.toBeNull();
    expect(BASE.model.list.xlineHandles).toContain('XL');
    expect(box(BASE.paper, 'V2')).not.toBeNull();
    expect(BASE.vps).toEqual(['V2', 'V3']);
    expect(failed(BASE.model) + failed(BASE.paper)).toBe(0);
    expect(small(BASE.model) && small(BASE.paper)).toBe(true);
  });

  const CASES: [string, string, Record<string, string>][] = [
    ['여러 줄 글 삽입점 x 1E300', 'MT', { MT10: '1E300' }],
    ['여러 줄 글 높이 2E19', 'MT', { MT40: '2E19' }],
    ['치수 글 자리 x -1E300(사용자 위치)', 'DM', { DM11: '-1E300' }],
    ['치수 화살 크기(DSTYLE 41) 1E300', 'DM', { DASZ: '1E300' }],
    ['점 위치 x 1E300', 'PT', { PT10: '1E300' }],
    ['솔리드 꼭짓점 x -1E300', 'SO', { SO10: '-1E300' }],
    ['3D 면 꼭짓점 x 2E19', 'FC', { FC10: '2E19' }],
    ['이미지 삽입점 x 1E300', 'IM', { IM10: '1E300' }],
    ['이미지 픽셀 크기(u) 1E300', 'IM', { IM11: '1E300' }],
    ['이미지 픽셀 수 2E19', 'IM', { IM13: '2E19' }],
    ['외부 참조 삽입점 x 1E300', 'XR', { XR10: '1E300' }],
    ['외부 참조 배율 -1E300', 'XR', { XR41: '-1E300' }],
  ];
  it.each(CASES)('%s: 범위가 기준 둘레·Float32 좌표 무한 0·그 객체만 빠지고 entity.failed 1', (_n, owner, over) => {
    const b = build(over);
    expect(small(b.model), `범위 ${bounds(b.model).join(', ')}`).toBe(true);
    expect(badCoords(b.model)).toBe(0);
    expect(box(b.model, owner)).toBeNull();
    for (const h of MODEL) if (h !== owner) expect(box(b.model, h), h).toEqual(box(BASE.model, h));
    expect(failed(b.model)).toBe(1);
  });
});

describe('나) 무한선의 지나는 점(객체 상자 밖 갈래)은 같은 상한으로 빼고 경고(496차가 고침)', () => {
  it.each([['1E300'], ['-1E300'], ['2E19']])('지나는 점 x %s: 무한선이 빠지고 entity.failed 1, 다른 객체·범위 그대로(전에는 경고 없이 남아 화면이 자른 선의 길이가 0)', (v) => {
    const b = build({ XL10: v });
    expect(b.model.list.xlineHandles).not.toContain('XL');
    expect(b.model.list.xlines).toHaveLength(0);
    expect(failed(b.model)).toBe(1);
    expect(bounds(b.model)).toEqual(bounds(BASE.model));
    for (const h of MODEL) expect(box(b.model, h), h).toEqual(box(BASE.model, h));
  });
});

describe('다) 배치 뷰포트의 나올 수 없는 값은 틀과 화면 길(layoutViewports)에서 함께 빼고 경고(496차가 고침)', () => {
  const CASES: [string, Record<string, string>][] = [
    ['보기 중심 x 1E300', { VP12: '1E300' }],
    ['보기 대상 x -1E300', { VP17: '-1E300' }],
    ['보기 높이 1E300(모형이 한 점으로)', { VP45: '1E300' }],
    ['보기 높이 2E19', { VP45: '2E19' }],
    ['보기 높이 -1E300(전에는 틀만 남고 경고 없음)', { VP45: '-1E300' }],
    ['중심 x 1E300(전에는 틀만 빠지고 화면 길에 남음)', { VP10: '1E300' }],
    ['폭 1E300(전에는 틀만 빠지고 화면 길에 남음)', { VP40: '1E300' }],
  ];
  it.each(CASES)('%s: V2가 화면 길·틀 모두에서 빠지고 entity.failed 1, V3·범위 그대로', (_n, over) => {
    const b = build(over);
    expect(b.vps).toEqual(['V3']);
    expect(box(b.paper, 'V2')).toBeNull();
    expect(failed(b.paper)).toBe(1);
    expect(small(b.paper)).toBe(true);
    expect(badCoords(b.paper)).toBe(0);
    expect(box(b.paper, 'V3')).toEqual(box(BASE.paper, 'V3'));
    expect(xf(b, 'V3')).toEqual(xf(BASE, 'V3'));
  });
});

describe('라) 정상 큰 값은 그대로(크기로 자르지 않음 — 나올 수 없는 값만)', () => {
  it('무한선 지도 좌표 4E9·상한 바로 밑 1E19: 그대로 그리고 경고 없음', () => {
    for (const v of ['4E9', '1E19']) {
      const b = build({ XL10: v });
      expect(b.model.list.xlineHandles, v).toContain('XL');
      expect(failed(b.model), v).toBe(0);
    }
  });

  it('뷰포트 보기 중심 5E6·보기 대상 -5E6·큰 보기 높이 1E7·작은 보기 높이 1E-3: 화면 길·틀에 그대로, 경고 없음', () => {
    const cases: Record<string, string>[] = [{ VP12: '5E6' }, { VP17: '-5E6' }, { VP45: '1E7' }, { VP45: '1E-3' }];
    for (const over of cases) {
      const b = build(over);
      expect(b.vps, JSON.stringify(over)).toEqual(['V2', 'V3']);
      expect(box(b.paper, 'V2'), JSON.stringify(over)).toEqual(box(BASE.paper, 'V2'));
      expect(failed(b.paper), JSON.stringify(over)).toBe(0);
    }
  });
});
