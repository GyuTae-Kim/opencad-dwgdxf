/**
 * 497차(리드가 정함 — 494차가 남긴 (3)): DWG 이진 입력의 나올 수 없는 double(±1E300·±무한·NaN)이 도면 범위·화면 좌표를 망가뜨리거나
 * 객체를 경고 없이 지우지 않는다.
 * 493·494·496차 셈은 모두 DXF 글 입력이었다(NaN 글은 읽기가 0으로 바꿔 무한·NaN이 짓기 길에 닿지 않음). DWG는 double 8바이트를 그대로 읽는다 —
 * 저장소 쓰개(writeDwg)도 그 값을 거르지 않고 쓰므로, 합성 DXF를 읽어 칸 하나를 바꾸고 DWG(AC1018)로 쓴 뒤 다시 읽어 앱 워커와 같은 길
 * (readCadFile → buildSpace 모형·배치 → layoutViewports)로 셈했다(셈 도구는 저장소 밖 — 칸 16 × 값 넷 = 64와 정상 큰 값 대조 11):
 * ±1E300은 모두 493·494·496차 길로 막힘. ±무한·NaN은 블록 참조(493 placementOk)·뷰포트(496 viewportOk)·무한선(496)이 이미 막지만,
 * 표시 목록 조각(선분·삼각형·글리프)이 유한하지 않은 좌표를 조용히 버려 객체 상자가 자라지 않으므로 494차 상자 판정을 지나가
 * 선·원·여러 줄 글이 경고 없이 사라지고(11) 경량 폴리선은 그 변만 경고 없이 빠졌다(2).
 * 고침: 같은 판정(494차 dropIfBeyond — 객체를 마감할 때)이 이 객체에서 유한하지 않은 좌표를 버렸는지도 보고 그 객체만 빼고 있는 경고 entity.failed(새 원문 0).
 */
import { describe, expect, it } from 'vitest';
import { type CadDocument, MODEL_SPACE, tableKey } from '../../src/core/model';
import { readCadFile } from '../../src/io/index';
import { writeDwg } from '../../src/io/dwg/writer/index';
import { type SpaceScene, buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { layoutViewports } from '../../src/app/scene';
import { bytesOf, dxfText } from './corrupt35';
import { stable, syntheticDocument } from '../dwg/writer-fixtures';

/** 블록 B(선)·배치 공간, 모형: 그대로 둔 참조 1A·선 4A와 값을 바꿀 선 F03·원 F04·참조 F05·여러 줄 글 F06·무한선 F07·경량 폴리선 F08, 배치: 전체 용지 F09·바꿀 F0A·그대로 둔 F0B */
function text(): string {
  const blk = (name: string, body: string[]) => ['0', 'BLOCK', '8', '0', '2', name, '70', '0', '10', '0', '20', '0', '30', '0', '3', name, ...body, '0', 'ENDBLK', '8', '0'];
  const line = (h: string, x0: string, y0: string, x1: string, y1: string) => ['0', 'LINE', ...(h ? ['5', h] : []), '8', '0', '10', x0, '20', y0, '30', '0', '11', x1, '21', y1, '31', '0'];
  const vp = (h: string, cx: string, w: string, st: string, vc: string, vh: string) => [
    '0', 'VIEWPORT', '5', h, '8', '0', '67', '1', '10', cx, '20', '100', '30', '0', '40', w, '41', '80', '68', st, '69', st,
    '12', vc, '22', '0', '17', '0', '27', '0', '37', '0', '45', vh,
  ];
  return dxfText(
    [
      ['0', 'INSERT', '5', '1A', '8', '0', '2', 'B', '10', '0', '20', '0', '30', '0'],
      line('4A', '0', '-20', '50', '-20'),
      line('F03', '100', '0', '150', '10'),
      ['0', 'CIRCLE', '5', 'F04', '8', '0', '10', '200', '20', '0', '30', '0', '40', '10'],
      ['0', 'INSERT', '5', 'F05', '8', '0', '2', 'B', '10', '300', '20', '0', '30', '0'],
      ['0', 'MTEXT', '5', 'F06', '8', '0', '10', '400', '20', '0', '30', '0', '40', '2.5', '41', '20', '71', '1', '1', 'AB'],
      ['0', 'XLINE', '5', 'F07', '8', '0', '10', '0', '20', '-50', '30', '0', '11', '1', '21', '0', '31', '0'],
      ['0', 'LWPOLYLINE', '5', 'F08', '8', '0', '90', '3', '70', '0', '10', '500', '20', '0', '10', '510', '20', '0', '10', '510', '20', '10'],
      vp('F09', '148.5', '297', '1', '148.5', '210'),
      vp('F0A', '100', '120', '2', '700', '400'),
      vp('F0B', '250', '60', '3', '700', '400'),
    ],
    [blk('B', line('', '0', '0', '10', '10')), blk('*Paper_Space', [])],
  );
}
const TEXT = text();

/** 문서에서 칸 하나(`start.x`·`verts.0` 꼴)를 바꾼다 — 함께 쓰는 얼린 벡터(배율 1,1,1)는 사본으로 */
function setField(doc: CadDocument, handle: string, path: string, value: number): void {
  const ent = doc.entityIndex.get(handle) as unknown as Record<string, unknown>;
  const [a, b] = path.split('.') as [string, string | undefined];
  if (b === undefined) {
    ent[a] = value;
    return;
  }
  const p = ent[a] as Record<string, number>;
  if (Object.isFrozen(p)) ent[a] = { ...p, [b]: value };
  else p[b] = value;
}

function getField(doc: CadDocument, handle: string, path: string): number {
  const ent = doc.entityIndex.get(handle) as unknown as Record<string, unknown>;
  const [a, b] = path.split('.') as [string, string | undefined];
  return (b === undefined ? ent[a] : (ent[a] as Record<string, number>)[b]) as number;
}

interface Built {
  doc: CadDocument;
  model: SpaceScene;
  paper: SpaceScene;
  vps: string[];
}

/** 합성 DXF → (칸 바꿈) → DWG(AC1018) 쓰기 → DWG 읽기 → 앱 워커와 같은 길(모형·배치 장면) + 화면이 뷰포트를 그리는 길 */
function build(handle?: string, path?: string, value?: number): Built {
  const src = readCadFile(bytesOf(TEXT), 'dwgdouble.dxf');
  if (handle && path && value !== undefined) setField(src, handle, path, value);
  const doc = readCadFile(writeDwg(src, { version: 'AC1018', raw: false }).data, 'dwgdouble.dwg');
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
const MODEL = ['1A', '4A', 'F03', 'F04', 'F05', 'F06', 'F08'];

const BASE = build();

describe('가) DWG 왕복 — 쓰개·읽기가 나올 수 없는 double을 거르지 않고 그대로 옮긴다(셈의 앞 조건)', () => {
  it('기준: 모형 객체 일곱·무한선·뷰포트 F0A·F0B 모두 그리고 경고 없음', () => {
    for (const h of MODEL) expect(box(BASE.model, h), h).not.toBeNull();
    expect(BASE.model.list.xlineHandles).toContain('F07');
    expect(BASE.vps).toEqual(['F0A', 'F0B']);
    expect(failed(BASE.model) + failed(BASE.paper)).toBe(0);
    expect(small(BASE.model) && small(BASE.paper)).toBe(true);
  });

  it.each([[1e300], [-1e300], [Infinity], [-Infinity], [NaN]])('선 시작 x %s: DWG로 쓰고 읽은 값이 같다', (v) => {
    expect(getField(build('F03', 'start.x', v).doc, 'F03', 'start.x')).toBe(v);
  });
});

describe('나) 493·494·496차 길로 이미 막힘 — 그 객체만 빠지고 경고(막힘을 고정)', () => {
  const MODEL_CASES: [string, string, string, number][] = [
    ['선 시작 x 1E300(494 상자)', 'F03', 'start.x', 1e300],
    ['원 반지름 -1E300(494 상자)', 'F04', 'radius', -1e300],
    ['여러 줄 글 높이 1E300(494 상자)', 'F06', 'height', 1e300],
    ['참조 삽입점 x +무한(493 배치 행렬)', 'F05', 'insert.x', Infinity],
    ['참조 회전 NaN(493 배치 행렬)', 'F05', 'rotation', NaN],
    ['참조 배율 x +무한(493 배치 행렬)', 'F05', 'scale.x', Infinity],
  ];
  it.each(MODEL_CASES)('%s: 범위 기준 둘레·그 객체만 빠지고 entity.failed 1', (_n, owner, path, v) => {
    const b = build(owner, path, v);
    expect(small(b.model), `범위 ${bounds(b.model).join(', ')}`).toBe(true);
    expect(box(b.model, owner)).toBeNull();
    for (const h of MODEL) if (h !== owner) expect(box(b.model, h), h).toEqual(box(BASE.model, h));
    expect(failed(b.model)).toBe(1);
  });

  it.each([[Infinity], [NaN]])('무한선 지나는 점 x %s(496): 무한선만 빠지고 entity.failed 1', (v) => {
    const b = build('F07', 'base.x', v);
    expect(b.model.list.xlineHandles).not.toContain('F07');
    expect(failed(b.model)).toBe(1);
    for (const h of MODEL) expect(box(b.model, h), h).toEqual(box(BASE.model, h));
  });

  it.each([
    ['center.x', NaN],
    ['width', Infinity],
    ['viewCenter.x', NaN],
    ['viewHeight', Infinity],
  ] as [string, number][])('뷰포트 %s %s(496 viewportOk): 화면 길·틀에서 빠지고 entity.failed 1, F0B 그대로', (path, v) => {
    const b = build('F0A', path, v);
    expect(b.vps).toEqual(['F0B']);
    expect(box(b.paper, 'F0A')).toBeNull();
    expect(failed(b.paper)).toBe(1);
    expect(box(b.paper, 'F0B')).toEqual(box(BASE.paper, 'F0B'));
  });
});

describe('다) 조각이 유한하지 않은 좌표를 조용히 버리던 갈래 — 그 객체만 빼고 경고(497차가 고침)', () => {
  const CASES: [string, string, string, number][] = [
    ['선 시작 x +무한', 'F03', 'start.x', Infinity],
    ['선 끝 y NaN', 'F03', 'end.y', NaN],
    ['원 중심 x NaN', 'F04', 'center.x', NaN],
    ['원 반지름 +무한', 'F04', 'radius', Infinity],
    ['여러 줄 글 삽입점 x NaN', 'F06', 'insert.x', NaN],
    ['여러 줄 글 높이 +무한', 'F06', 'height', Infinity],
    ['경량 폴리선 정점 0 x NaN(전에는 첫 변만 경고 없이 빠짐)', 'F08', 'verts.0', NaN],
    ['경량 폴리선 정점 0 x -무한', 'F08', 'verts.0', -Infinity],
  ];
  it.each(CASES)('%s: 그 객체가 빠지고 entity.failed 1, 다른 객체·범위 기준 둘레(전에는 경고 0)', (_n, owner, path, v) => {
    const b = build(owner, path, v);
    expect(box(b.model, owner)).toBeNull();
    expect(failed(b.model)).toBe(1);
    expect(small(b.model)).toBe(true);
    for (const h of MODEL) if (h !== owner) expect(box(b.model, h), h).toEqual(box(BASE.model, h));
    expect(b.model.list.xlineHandles).toContain('F07');
  });
});

describe('라) 그대로인 것 — 정상 큰 값·기본값 길·저장소가 만드는 정상 DWG', () => {
  it('정상 큰 값(선 5E6·원 반지름 1E5·글 높이 1E5·정점 5E6): 그대로 그리고 경고 없음(크기로 자르지 않음)', () => {
    const cases: [string, string, number][] = [
      ['F03', 'start.x', 5e6],
      ['F04', 'radius', 1e5],
      ['F06', 'height', 1e5],
      ['F08', 'verts.0', 5e6],
    ];
    for (const [h, p, v] of cases) {
      const b = build(h, p, v);
      expect(box(b.model, h), `${h}.${p}`).not.toBeNull();
      expect(failed(b.model), `${h}.${p}`).toBe(0);
    }
  });

  it('여러 줄 글 높이 NaN·참조 배율 x NaN은 읽기·짓기의 기본값으로 그린다(빠지지 않음·경고 없음 — 이번에 바꾸지 않음)', () => {
    const t = build('F06', 'height', NaN);
    expect(box(t.model, 'F06')).toEqual(box(BASE.model, 'F06'));
    expect(failed(t.model)).toBe(0);
    const r = build('F05', 'scale.x', NaN);
    expect(box(r.model, 'F05')).toEqual(box(BASE.model, 'F05'));
    expect(failed(r.model)).toBe(0);
  });

  it('시험 공용 합성 도면(여러 종류)을 AC1018 DWG로 써 다시 읽어도 객체가 빠지지 않는다(entity.failed 0)', () => {
    const doc = readCadFile(writeDwg(stable(syntheticDocument()), { version: 'AC1018' }).data, 'syn.dwg');
    for (const lay of doc.layouts) {
      const s = buildSpace(doc, lay.blockName, { text: new TextEngine(null) });
      expect(failed(s), lay.blockName).toBe(0);
    }
  });
});
