/**
 * 716차: 옛 판에 칸이 없는 값을 AutoCAD가 남기는 꼴로 쓰고 읽는지.
 * - 여러 줄 문자의 틀(R2018 전): 닫힌 LWPOLYLINE + MTEXT의 ACAD_MTEXT_TEXT_BORDERS 확장 자료. 꼴·자리는 ezdxf 「MTEXT Internals」와 공개된 R2013·R2010 DXF의 글
 *   (높이 1 배율 1.5 폭 30 → 여백 0.5, 높이 1.5 배율 1.5 → 여백 0.75)과 같은 수로 견준다.
 * - R2007 치수 변수(R2000·R2004): DIMSTYLE의 ACAD_DSTYLE_… 묶음(ezdxf 「DIMSTYLE Table」, 공개된 R2000 DXF — 기본값이면 묶음이 없다).
 * - 블록 단위(R2000·R2004): BLOCK_RECORD의 ACAD 「DesignCenter Data」(DXF 참조서 BLOCK_RECORD, 공개된 R2000 DXF).
 * - 새 도면은 어느 판으로 저장해도 묻지 않고, 빠지는 값은 종류와 개수로 묻는다.
 * 모든 칸의 왕복과 「조용히 잃는 칸」은 savekeep715.test.ts가 본다.
 */
import { describe, expect, it } from 'vitest';
import { saveLosses, saveLossLines } from '../../src/app/saveloss';
import { packLw } from '../../src/core/lwpoly';
import type { CadDocument, Entity, LwPolylineEntity, MTextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { readCadFile } from '../../src/io';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { writeDxf } from '../../src/io/dxf/writer';

const VERS = [
  ...[1027, 1024, 1018, 1015].map((ver) => ({ ext: 'dwg' as const, ver })),
  ...[1027, 1024, 1021, 1018, 1015].map((ver) => ({ ext: 'dxf' as const, ver })),
];
type Fmt = (typeof VERS)[number];
const write = (doc: CadDocument, f: { ext: 'dwg' | 'dxf'; ver: number }) =>
  f.ext === 'dwg' ? writeDwg(doc, { version: `AC${f.ver}` as never }) : writeDxf(doc, { version: `AC${f.ver}` as never });
const ms = (doc: CadDocument): Entity[] => doc.blocks.get(MODEL_SPACE)!.entities;

function mtext(opt: Partial<MTextEntity> = {}): MTextEntity {
  return {
    ...entityDefaults(),
    type: 'MTEXT',
    handle: 'A7',
    insert: { x: 12.394181157046, y: 5.529902587381, z: 0 },
    height: 1,
    width: 30,
    attachment: 1,
    drawingDirection: 1,
    text: 'Frame',
    style: 'Standard',
    rotation: 0,
    lineSpacingStyle: 1,
    lineSpacingFactor: 1,
    backgroundFlags: 16,
    backgroundScale: 1.5,
    ...opt,
  } as MTextEntity;
}
function drawing(...es: Entity[]): CadDocument {
  const doc = createNewDocument('metric');
  for (const e of es) {
    ms(doc).push(e);
    doc.entityIndex.set(e.handle, e);
  }
  return doc;
}

/** DXF 글 → [코드, 값] 목록, 이름이 type인 객체·레코드마다 하나 */
function records(data: Uint8Array, type: string): [number, string][][] {
  const lines = new TextDecoder().decode(data).split(/\r?\n/);
  const out: [number, string][][] = [];
  let cur: [number, string][] | null = null;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i]);
    const v = lines[i + 1]!;
    if (code === 0) {
      cur = v === type ? [] : null;
      if (cur) out.push(cur);
    } else cur?.push([code, v.trim()]);
  }
  return out;
}
/** 확장 자료(1001부터)를 짧은 글로 */
const xdataText = (r: [number, string][]): string => {
  const i = r.findIndex(([c]) => c === 1001);
  return i < 0 ? '' : r.slice(i).map(([c, v]) => `${c}:${v}`).join(' ');
};
const BORDERS = (handle: string, scale = '1.5') =>
  `1000:ACAD_MTEXT_TEXT_BORDERS_BEGIN 1070:80 1070:16 1070:46 1040:${scale} 1070:81 1070:1 1070:5 1005:${handle} 1000:ACAD_MTEXT_TEXT_BORDERS_END`;

describe('716차 ① 여러 줄 문자의 틀을 옛 판에 남김', () => {
  it('DXF: 닫힌 폴리선(왼쪽 위 → 왼쪽 아래 → 오른쪽 아래 → 오른쪽 위, 여백 = (배율 − 1) × 높이)과 그 핸들을 가리키는 확장 자료', () => {
    for (const ver of [1027, 1024, 1021, 1018, 1015]) {
      const data = write(drawing(mtext({ layer: '0', color: { aci: 7 } })), { ext: 'dxf', ver }).data;
      const [m] = records(data, 'MTEXT');
      const [p, ...more] = records(data, 'LWPOLYLINE');
      expect(more, `폴리선 수 ${ver}`).toEqual([]);
      expect(p, `폴리선 ${ver}`).toBeDefined();
      const handle = p!.find(([c]) => c === 5)![1];
      expect(xdataText(m!), `확장 자료 ${ver}`).toContain(BORDERS(handle));
      const xs = p!.filter(([c]) => c === 10).map(([, v]) => Number(v));
      const ys = p!.filter(([c]) => c === 20).map(([, v]) => Number(v));
      expect(xs.map((x) => x.toFixed(6))).toEqual(['11.894181', '11.894181', '42.894181', '42.894181']);
      expect([ys[0]!.toFixed(6), ys[3]!.toFixed(6)]).toEqual(['6.029903', '6.029903']);
      expect(ys[1]).toBe(ys[2]);
      expect(ys[1]!).toBeCloseTo(ys[0]! - 2, 9); // 한 줄 상자(높이 1) + 위아래 여백 0.5씩
      expect([p!.find(([c]) => c === 70)?.[1], p!.find(([c]) => c === 90)?.[1], p!.find(([c]) => c === 62)?.[1], p!.find(([c]) => c === 8)?.[1]]).toEqual(['1', '4', '7', '0']);
      expect(xdataText(p!)).toBe('');
      // 90의 16은 R2013에만(R2010 이하는 틀만이면 90이 없다), 채움이 없으면 45·63도 없다
      expect(m!.filter(([c]) => [90, 63, 45, 441].includes(c)), `90 ${ver}`).toEqual(ver === 1027 ? [[90, '16']] : []);
    }
  });

  it('채움과 틀이 함께면 R2010 이하의 90은 채움만, 색·배율은 그대로', () => {
    const doc = () => drawing(mtext({ backgroundFlags: 17, backgroundColor: { aci: 3 } }));
    const tags = (ver: number) => records(write(doc(), { ext: 'dxf', ver }).data, 'MTEXT')[0]!.filter(([c]) => [90, 63, 45].includes(c));
    expect(tags(1027)).toEqual([[90, '17'], [63, '3'], [45, '1.5']]);
    expect(tags(1024)).toEqual([[90, '1'], [63, '3'], [45, '1.5']]);
  });

  it.each(VERS)('$ext AC$ver: 다시 열면 한 객체(틀 켜짐·배율 그대로·묶음 없음)', (f: Fmt) => {
    const cases: Partial<MTextEntity>[] = [
      {},
      { backgroundFlags: 17, backgroundColor: { aci: 3 }, backgroundScale: 1.25 },
      { backgroundFlags: 19, backgroundColor: { aci: 5 }, backgroundScale: 2 },
      { attachment: 5, width: 0, text: 'a\\Pbbbb' },
      { attachment: 9, rotation: 0, direction: { x: 0.6, y: 0.8, z: 0 }, color: { aci: 170, rgb: 0x123456 } },
      { extrusion: { x: 0, y: 0, z: -1 }, direction: { x: -1, y: 0, z: 0 }, insert: { x: 5, y: 6, z: 7 } },
    ];
    cases.forEach((c, i) => {
      const doc = drawing(mtext(c));
      const before = JSON.stringify(ms(doc));
      const back = readCadFile(write(doc, f).data);
      expect(JSON.stringify(ms(doc)), '쓰기는 문서를 바꾸지 않는다').toBe(before);
      const es = ms(back);
      expect(es.map((e) => e.type), `객체 ${i}`).toEqual(['MTEXT']);
      const m = es[0] as MTextEntity;
      expect([m.backgroundFlags, m.backgroundScale], `틀 ${i}`).toEqual([c.backgroundFlags ?? 16, c.backgroundScale ?? 1.5]);
      if (c.backgroundColor) expect(m.backgroundColor, `채움 색 ${i}`).toEqual(c.backgroundColor);
      expect(JSON.stringify(m.xdata ?? []), `묶음 ${i}`).not.toContain('TEXT_BORDERS');
      // 다시 R2018로 쓰면 폴리선 없이 그 칸에
      expect(ms(readCadFile(write(back, { ext: f.ext, ver: 1032 }).data)).map((e) => [e.type, (e as MTextEntity).backgroundFlags])).toEqual([['MTEXT', c.backgroundFlags ?? 16]]);
    });
  });

  it('DWG 파일 안의 꼴도 같다: 폴리선이 문자 바로 뒤에 있고 확장 자료의 1005가 그것을 가리킨다', () => {
    for (const ver of [1027, 1024, 1018, 1015]) {
      const es = ms(readDwg(write(drawing(mtext()), { ext: 'dwg', ver }).data));
      expect(es.map((e) => e.type), `AC${ver}`).toEqual(['MTEXT', 'LWPOLYLINE']);
      const items = es[0]!.xdata!.find((x) => x.app === 'ACAD')!.items;
      expect(items.map((i) => `${i.code}:${i.value as string}`).join(' ')).toContain(BORDERS(es[1]!.handle));
    }
  });

  it('공개된 R2010 DXF의 꼴을 읽으면 한 객체, 옛 판에서 사용자가 옮긴 틀은 폴리선으로 남고 둘로 그리지 않는다', () => {
    // 글 「framed」: 높이 1.5·배율 1.5, 폴리선 (159.25, 80.75)…(167.1009549795361, 77.69986357435198)
    const frame = (dx: number): LwPolylineEntity =>
      ({
        ...entityDefaults(),
        type: 'LWPOLYLINE',
        handle: '5D2',
        ...packLw([[159.25, 80.75], [159.25, 77.69986357435198], [167.1009549795361, 77.69986357435198], [167.1009549795361, 80.75]].map(([x, y]) => ({ x: x! + dx, y: y!, bulge: 0, startWidth: 0, endWidth: 0 }))),
        closed: true,
        plinegen: false,
        constantWidth: 0,
        elevation: 0,
      }) as LwPolylineEntity;
    const items = [
      { code: 1000, value: 'ACAD_MTEXT_TEXT_BORDERS_BEGIN' },
      ...[80, 16, 46].map((value) => ({ code: 1070, value })),
      { code: 1040, value: 1.5 },
      ...[81, 1, 5].map((value) => ({ code: 1070, value })),
      { code: 1005, value: '5D2' },
      { code: 1000, value: 'ACAD_MTEXT_TEXT_BORDERS_END' },
    ];
    const text = mtext({ handle: '2E8', insert: { x: 160, y: 80, z: 0 }, height: 1.5, width: 0, text: 'framed', drawingDirection: 5, backgroundFlags: 0, xdata: [{ app: 'ACAD', items }] });
    const open = (dx: number, over: Partial<LwPolylineEntity> = {}) => ms(readCadFile(write(drawing(structuredClone(text), { ...frame(dx), ...over }), { ext: 'dxf', ver: 1024 }).data));
    const one = open(0);
    expect(one.map((e) => [e.type, (e as MTextEntity).backgroundFlags])).toEqual([['MTEXT', 16]]);
    const moved = open(20);
    expect(moved.map((e) => e.type)).toEqual(['MTEXT', 'LWPOLYLINE']);
    expect((moved[0] as MTextEntity).backgroundFlags & 16).toBe(0);
    expect(open(0, { color: { aci: 1 } }).map((e) => e.type), '다른 색으로 고친 틀').toEqual(['MTEXT', 'LWPOLYLINE']);
  });

  it('여러 단 문자의 틀은 이어지지 않은 폴리선으로 남기고 알린다, R12는 폴리선으로', () => {
    const cols = { type: 1, count: 2, width: 20, gutter: 5, autoHeight: false, flowReversed: false, heights: [] };
    const r = write(drawing(mtext({ width: 45, rectHeight: 3, text: 'a\\Pb\\Pc\\Pd', columns: cols })), { ext: 'dxf', ver: 1024 });
    expect(r.warnings.find((w) => w.code === 'mtext.frame_as_polyline')?.count).toBe(1);
    expect(saveLosses(r.warnings).length).toBe(1);
    const es = ms(readCadFile(r.data));
    expect(es.filter((e) => e.type === 'LWPOLYLINE').length).toBe(1);
    expect(es.filter((e) => e.type === 'MTEXT' && e.backgroundFlags & 16)).toEqual([]);
    const r12 = ms(readCadFile(write(drawing(mtext()), { ext: 'dxf', ver: 1009 }).data));
    expect(r12.map((e) => e.type)).toEqual(['TEXT', 'POLYLINE']);
  });
});

describe('716차 ② 치수 스타일 변수·블록 단위·정한 높이를 옛 판에 남김', () => {
  it('DIMSTYLE: 기본값이 아닌 변수만 묶음 하나씩(꺾기 각도는 라디안, 선종류는 핸들)', () => {
    const doc = createNewDocument('metric');
    const ds = doc.dimStyles.get('ISO-25')!;
    Object.assign(ds.vars, { DIMJOGANG: Math.PI / 2, DIMFXL: 1.33, DIMFXLON: 1, DIMTFILL: 1, DIMARCSYM: 2, DIMLTYPE: 'Continuous' });
    for (const ver of [1015, 1018]) {
      const data = write(doc, { ext: 'dxf', ver }).data;
      const rec = records(data, 'DIMSTYLE').find((r) => r.some(([c, v]) => c === 2 && v === 'ISO-25'))!;
      const ltype = records(data, 'LTYPE').find((r) => r.some(([c, v]) => c === 2 && v === 'Continuous'))!.find(([c]) => c === 5)![1];
      expect(xdataText(rec).split(' 1001:').map((x) => x.replace(/^1001:/, '')).sort()).toEqual([
        'ACAD_DSTYLE_DIMARC_LENGTH_SYMBOL 1070:379 1070:2',
        'ACAD_DSTYLE_DIMEXT_ENABLED 1070:383 1070:1',
        'ACAD_DSTYLE_DIMEXT_LENGTH 1070:378 1040:1.33',
        'ACAD_DSTYLE_DIMJOGGED_JOGANGLE_SYMBOL 1070:384 1040:1.5707963267948966',
        'ACAD_DSTYLE_DIMTEXT_FILL 1070:376 1070:1',
        `ACAD_DSTYLE_DIM_LINETYPE 1070:380 1005:${ltype}`,
      ]);
      // 기본값뿐인 스타일에는 묶음이 없다(AutoCAD도)
      expect(records(data, 'DIMSTYLE').filter((r) => xdataText(r)).length).toBe(1);
      // 확장 자료의 앱 이름은 APPID 표에 있어야 한다
      const apps = records(data, 'APPID').map((r) => r.find(([c]) => c === 2)![1]);
      expect(apps).toEqual(expect.arrayContaining(['ACAD_DSTYLE_DIMTEXT_FILL', 'ACAD_DSTYLE_DIM_LINETYPE']));
    }
  });

  it.each(VERS.filter((f) => f.ver < 1021))('$ext AC$ver: 다시 열면 변수·단위·정한 높이가 칸으로 돌아오고 묶음은 남지 않는다', (f: Fmt) => {
    const doc = drawing(mtext({ rectHeight: 12.5, backgroundFlags: 0 }));
    const want = { DIMJOGANG: Math.PI / 2, DIMFXL: 1.33, DIMFXLON: 1, DIMTFILL: 1, DIMARCSYM: 2, DIMLTYPE: 'Continuous', DIMLTEX1: 'Continuous', DIMLTEX2: 'Continuous' };
    Object.assign(doc.dimStyles.get('ISO-25')!.vars, want);
    doc.blocks.set('DOOR', { name: 'DOOR', handle: 'B01', recordHandle: 'B00', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, layer: '0', endHandle: 'B02', entities: [] });
    doc.blockRecords.set('DOOR', { name: 'DOOR', handle: 'B00', flags: 0, insertUnits: 4, explodable: true, scalable: true });
    const back = readCadFile(write(doc, f).data);
    const ds = back.dimStyles.get('ISO-25')!;
    expect(Object.fromEntries(Object.keys(want).map((k) => [k, ds.vars[k]]))).toEqual(want);
    expect(ds.xdata ?? []).toEqual([]);
    expect([back.blockRecords.get('DOOR')!.insertUnits, back.blockRecords.get('DOOR')!.xdata ?? []]).toEqual([4, []]);
    const m = ms(back)[0] as MTextEntity;
    expect(m.rectHeight).toBe(12.5);
    expect(JSON.stringify(m.xdata ?? [])).not.toContain('DEFINED_HEIGHT');
    // 다시 쓴 R2018에는 확장 자료 없이 칸에
    const again = readCadFile(write(back, { ext: f.ext, ver: 1032 }).data);
    expect(again.dimStyles.get('ISO-25')!.vars).toMatchObject(want);
    expect(again.blockRecords.get('DOOR')!.insertUnits).toBe(4);
  });

  it('BLOCK_RECORD의 꼴: ACAD · DesignCenter Data · { · 1070 1 · 1070 단위 · }, 단위가 없으면 묶음이 없다', () => {
    const doc = drawing();
    for (const [name, units, h] of [['INCH', 1, 'B00'], ['NONE', 0, 'B10']] as const) {
      doc.blocks.set(name, { name, handle: `${h}1`, recordHandle: h, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, layer: '0', endHandle: `${h}2`, entities: [] });
      doc.blockRecords.set(name, { name, handle: h, flags: 0, insertUnits: units, explodable: true, scalable: true });
    }
    const recs = records(write(doc, { ext: 'dxf', ver: 1015 }).data, 'BLOCK_RECORD');
    const x = (n: string) => xdataText(recs.find((r) => r.some(([c, v]) => c === 2 && v === n))!);
    expect(x('INCH')).toBe('1001:ACAD 1000:DesignCenter Data 1002:{ 1070:1 1070:1 1002:}');
    expect(x('NONE')).toBe('');
    expect(x('*Model_Space')).toBe('');
  });
});

describe('716차 ③ 저장 전 확인', () => {
  const ALL = [...[1032, 1027, 1024, 1018, 1015].map((ver) => ({ ext: 'dwg' as const, ver })), ...[1032, 1027, 1024, 1021, 1018, 1015, 1009].map((ver) => ({ ext: 'dxf' as const, ver }))];
  it('새 도면(미터·인치)은 어느 판으로 저장해도 묻지 않는다', () => {
    for (const units of ['metric', 'imperial'] as const)
      for (const f of ALL) expect(saveLossLines(saveLosses(write(createNewDocument(units), f).warnings)), `${units} ${f.ext} ${f.ver}`).toEqual([]);
  });

  it('빠지는 값은 종류와 개수를, 변수는 이름을 보인다(2D에 보이지 않는 3D 변수는 묻지 않는다)', () => {
    const line = (handle: string, opt: Partial<Entity>) => ({ ...entityDefaults(), type: 'LINE', handle, start: { x: 0, y: 0, z: 0 }, end: { x: 1, y: 0, z: 0 }, ...opt }) as Entity;
    const doc = drawing(line('A1', { transparency: 128 }), line('A2', { transparency: 25, color: { aci: 170, rgb: 0x123456 } }), line('A3', {}));
    doc.header.set('$CAMERAHEIGHT', 5);
    doc.dimStyles.get('ISO-25')!.vars.DIMTXTDIRECTION = 1;
    const dxf = saveLosses(write(doc, { ext: 'dxf', ver: 1015 }).warnings);
    expect(saveLossLines(dxf)).toEqual([
      '이 형식·버전에 자리가 없는 값을 뺐습니다(객체는 남습니다). (3): 투명도 2, 트루컬러 1',
      '이 형식·버전에 없는 치수 스타일 변수를 뺐습니다. (1): DIMTXTDIRECTION',
    ]);
    expect(dxf.every((l) => l.converted)).toBe(true);
    // R2000 DWG는 도형의 트루컬러를 왕복 묶음으로 남긴다
    expect(saveLossLines(saveLosses(write(doc, { ext: 'dwg', ver: 1015 }).warnings))[0]).toBe('이 형식·버전에 자리가 없는 값을 뺐습니다(객체는 남습니다). (2): 투명도 2');
    expect(saveLosses(write(doc, { ext: 'dwg', ver: 1018 }).warnings).map((l) => l.types)).toEqual([['DIMTXTDIRECTION']]);
    expect(saveLosses(write(doc, { ext: 'dwg', ver: 1024 }).warnings)).toEqual([]);
  });
});
