/**
 * 794차에 뷰포트의 주 격자 간격(61) · UCS 직교 유형(79) · 고도(146)를 더했다.
 * 793차: 읽은 값을 그대로 돌려 적기. 전에는 두 쓰기가 상수를 써서, 고친 것 말고도 세 값이 말없이 바뀌었다: 뷰포트의 기본 조명(292·282·141·142·63/421),
 * 배치의 UCS 직교 유형(AcDbLayout 76), 도면층의 재질(347)
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, CadObject, DefaultLighting, ViewportEntity } from '../../src/core/model';
import { PAPER_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { fingerprint } from '../../src/io/dwg/rawbody';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';

const P = { x: 0, y: 0 };
const O = { x: 0, y: 0, z: 0 };
const LIGHT: DefaultLighting = { on: false, type: 0, brightness: 12.5, contrast: -3, ambient: { aci: 30, rgb: 0xff7f00 } };

const GRID = { gridMajor: 10, ucsOrtho: 3, ucsElevation: -2.5 };

/** 뷰포트 하나와 재질 하나가 있는 도면. 재질은 이 앱이 풀지 않는 객체라 읽은 본문째 든다 */
function drawing(lighting?: DefaultLighting): CadDocument {
  const doc = createNewDocument('metric');
  const vp = { ...entityDefaults(), handle: '3A', layer: '0', type: 'VIEWPORT', center: O, width: 10, height: 8, status: 2, id: 2, viewCenter: P, snapBase: P, snapSpacing: P, gridSpacing: P, viewDirection: { x: 0, y: 0, z: 1 }, viewTarget: O, lensLength: 50, frontClip: 0, backClip: 0, viewHeight: 12, snapAngle: 0, twistAngle: 0, circleSides: 100, flags: 0, frozenLayers: [], renderMode: 0, ucsPerViewport: false, ...(lighting ? { lighting, ...GRID } : {}) };
  doc.blocks.get(PAPER_SPACE)!.entities.push(vp as ViewportEntity);
  const dict = [...doc.objects.values()].find((o) => o.type === 'DICTIONARY')!;
  const raw = [{ code: 100, value: 'AcDbMaterial' }, { code: 1, value: 'Global' }];
  const mat = { type: 'MATERIAL', handle: 'F1', owner: dict.handle, raw } as unknown as CadObject;
  mat.dwgRaw = { version: 'AC1032', typeName: 'MATERIAL', typeNum: 0, data: new Uint8Array(2), dataBits: 16, handles: new Uint8Array(0), handleBits: 0, fingerprint: fingerprint(mat) };
  doc.objects.set('F1', mat);
  doc.layers.get('0')!.material = 'F1';
  doc.vports.forEach((v) => lighting && Object.assign(v, { lighting, gridMajor: 20 }));
  doc.layouts.forEach((l, i) => (l.ucsOrtho = i ? 3 : 1));
  return doc;
}

const viewOf = (doc: CadDocument): ViewportEntity => doc.blocks.get(PAPER_SPACE)!.entities.find((e) => e.handle === '3A') as ViewportEntity;
const kept = (doc: CadDocument) => ({
  light: viewOf(doc).lighting,
  table: doc.vports[0]!.lighting,
  ortho: doc.layouts.map((l) => l.ucsOrtho),
  material: doc.layers.get('0')!.material,
});

describe('읽은 값을 그대로 돌려 적기(793차)', () => {
  it('기본 조명 · UCS 직교 유형 · 도면층의 재질이 DXF와 DWG에 그대로 남는다', () => {
    const doc = drawing(LIGHT);
    const all = { light: LIGHT, table: LIGHT, ortho: [1, 3], material: 'F1' };
    for (const [name, back] of [['dxf', readDxf(writeDxf(doc, { version: 'AC1032' }).data)], ['dwg', readDwg(writeDwg(doc, { version: 'AC1032' }).data)]] as const) expect(kept(back), name).toEqual(all);
    // R2004에는 조명과 재질의 칸이 없다
    for (const [name, back] of [['dxf', readDxf(writeDxf(doc, { version: 'AC1018' }).data)], ['dwg', readDwg(writeDwg(doc, { version: 'AC1018' }).data)]] as const) expect(kept(back), name).toEqual({ ortho: [1, 3] });
  });

  it('뷰포트의 주 격자 간격 · UCS 직교 유형 · 고도가 그대로 남고, 도움말의 범위 밖이면 새 뷰포트의 값으로 쓴다(794차)', () => {
    const doc = drawing(LIGHT);
    const back = (version: 'AC1032' | 'AC1018') => [readDxf(writeDxf(doc, { version }).data), readDwg(writeDwg(doc, { version }).data)].map((d) => [viewOf(d).gridMajor, viewOf(d).ucsOrtho, viewOf(d).ucsElevation, d.vports[0]!.gridMajor]);
    expect(back('AC1032')).toEqual([[10, 3, -2.5, 20], [10, 3, -2.5, 20]]);
    // 주 격자 간격의 칸은 R2007부터다
    expect(back('AC1018')).toEqual([[undefined, 3, -2.5, undefined], [undefined, 3, -2.5, undefined]]);
    viewOf(doc).gridMajor = 0;
    doc.vports[0]!.gridMajor = 101;
    expect(back('AC1032').map((v) => [v[0], v[3]])).toEqual([[undefined, undefined], [undefined, undefined]]);
  });

  it('새 뷰포트의 조명과 같으면 칸을 두지 않고, 재질이 아닌 것을 가리키는 핸들은 쓰지 않는다', () => {
    const doc = drawing();
    doc.layers.get('0')!.material = '3A';
    for (const [name, back] of [['dxf', readDxf(writeDxf(doc, { version: 'AC1032' }).data)], ['dwg', readDwg(writeDwg(doc, { version: 'AC1032' }).data)]] as const) expect(kept(back), name).toEqual({ ortho: [1, 3] });
  });
});
