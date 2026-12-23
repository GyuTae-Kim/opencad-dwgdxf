import { describe, expect, it } from 'vitest';
import { MODEL_SPACE } from '../../src/core/model';
import { SNAPSHOT_LAYERS, buildSnapshot } from '../../src/edit/compare/transfer';
import { compareDrawings } from '../../src/edit/compare/match';
import { DEFAULT_OPTIONS } from '../../src/edit/compare/signature';
import { Doc, circle, insert, line } from './make';

// 613차: 스냅샷은 따로 셈한 계획(planImport — 지움) 대신 붙여넣기와 같은 정의 가져오기(app/pastedeps.ts copyDependencies)로 정의를 넣는다 — 같은 기대를 그 길로
describe('비교 도면 객체 가져오기(스냅샷 — 붙여넣기와 같은 정의 가져오기)', () => {
  // 762차: 같은 이름 블록의 내용이 다르면 받는 도면의 것을 쓰지 않고 `_$0$_이름`으로 들인다(AutoCAD LT 2021 도움말 「COMPAREIMPORT」 — chair → _$0$_chair).
  // 전에는 비교 도면의 블록이 현재 도면의 모양으로 바뀌어 스냅샷에서 차이가 사라졌다
  it('없는 도면층·블록을 가져오고, 내용이 다른 같은 이름 블록은 앞머리를 붙인다', () => {
    const dst = new Doc();
    const src = new Doc(0x900);
    src.doc.layers.set('NEW', { name: 'New', handle: 'AA0', flags: 0, color: { aci: 3 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 });
    dst.block('PART', [line(0, 0, 1, 0)]);
    src.block('PART', [line(0, 0, 9, 9)]);
    src.block('OWN', [circle(0, 0, 1)]);
    src.block('*D1', [line(0, 0, 2, 0)]);
    dst.block('*D1', [line(0, 0, 3, 0)]);
    const list = [src.add({ ...line(0, 0, 1, 1), layer: 'New' }), src.add(insert('PART', 0, 0)), src.add(insert('OWN', 0, 0)), src.add(insert('*D1', 0, 0))];
    const snap = buildSnapshot({ current: dst.doc, compare: src.doc, onlyCurrent: [], onlyCompare: list.map((e) => e.handle), clouds: [], colors: { current: '82', compare: '1', common: '253', cloud: 30 } }).doc;
    expect(snap.layers.get('NEW')?.name).toBe('New');
    expect([...snap.blocks.keys()].filter((k) => !dst.doc.blocks.has(k)).sort()).toEqual(['*D2', 'OWN', '_$0$_PART']);
    const ms = snap.blocks.get(MODEL_SPACE)!.entities;
    expect(ms.map((e) => (e.type === 'INSERT' ? e.block : e.type))).toEqual(['LINE', '_$0$_PART', 'OWN', '*D2']);
    const endX = (k: string) => {
      const e = snap.blocks.get(k)!.entities[0]!;
      return e.type === 'LINE' ? e.end.x : NaN;
    };
    // 받는 도면의 블록은 그대로(끝 1,0), 비교 도면의 블록(끝 9,9)과 익명 블록(끝 2,0)은 새 이름으로
    expect(snap.blocks.get('PART')!.entities).toHaveLength(1);
    expect([endX('PART'), endX('_$0$_PART'), endX('*D1'), endX('*D2')]).toEqual([1, 9, 3, 2]);
    // 새 핸들은 겹치지 않는다
    const hs = [...snap.blocks.values()].flatMap((b) => [b.handle, b.recordHandle, ...b.entities.map((e) => e.handle)]);
    expect(new Set(hs).size).toBe(hs.length);
  });
});

describe('스냅샷 도면', () => {
  it('도면층과 객체 수', () => {
    const a = new Doc();
    a.add(line(0, 0, 1, 0));
    a.add(line(0, 0, 0, 1));
    const b = a.clone();
    b.model.pop();
    b.add(circle(5, 5, 1));
    const r = compareDrawings(a.doc, b.doc, DEFAULT_OPTIONS);
    const snap = buildSnapshot({
      current: a.doc,
      compare: b.doc,
      onlyCurrent: r.onlyCurrent,
      onlyCompare: r.onlyCompare,
      clouds: [
        [
          { x: 0, y: 0, bulge: 0.5, startWidth: 0, endWidth: 0 },
          { x: 1, y: 0, bulge: 0.5, startWidth: 0, endWidth: 0 },
          { x: 1, y: 1, bulge: 0.5, startWidth: 0, endWidth: 0 },
        ],
      ],
      colors: { current: '82', compare: 'RGB:255,0,0', common: '253', cloud: 30 },
    });
    expect(snap.counts).toEqual({ current: 1, common: 1, compare: 1, clouds: 1 });
    const ms = snap.doc.blocks.get(MODEL_SPACE)!.entities;
    expect(ms.map((e) => e.layer)).toEqual([SNAPSHOT_LAYERS.common, SNAPSHOT_LAYERS.current, SNAPSHOT_LAYERS.compare, SNAPSHOT_LAYERS.cloud]);
    expect(ms.every((e) => e.color.aci === 256)).toBe(true);
    expect(snap.doc.layers.get(SNAPSHOT_LAYERS.compare.toUpperCase())!.color).toEqual({ aci: 1, rgb: 0xff0000 });
    // 원본은 그대로
    expect(a.model.every((e) => e.layer === '0')).toBe(true);
    // 새 핸들은 색인에 있다
    for (const e of ms) expect(snap.doc.entityIndex.get(e.handle)).toBe(e);
    expect(new Set(ms.map((e) => e.handle)).size).toBe(ms.length);
  });
});
