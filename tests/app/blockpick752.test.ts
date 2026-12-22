// @vitest-environment jsdom
/**
 * 752차: 고른 표의 셀을 고치면 옛 글의 선택 강조가 1초쯤(워커가 다시 그릴 때까지) 남았다. 표·치수의 그림은 블록에 있는데,
 * 고르기(Picker)가 블록 안 그리기 차례를 적어 두고 블록이 바뀐 뒤에도 그대로 썼다. 블록 참조를 고른 채 블록 정의를 고칠 때도 같다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Picker } from '../../src/app/pick';
import type { BlockDef, CadDocument, Entity, InsertEntity, LineEntity, TableEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { tableFromEntity } from '../../src/edit/table/entity';
import { createTable, setFill } from '../../src/edit/table/model';
import { addTableOps, updateTableOps } from '../../src/edit/table/ops';
import { defaultTableStyle } from '../../src/edit/table/style';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const line = (handle: string, x: number, y: number): LineEntity => ({ ...entityDefaults(), type: 'LINE', handle, start: { x: 0, y: 0, z: 0 }, end: { x, y, z: 0 } }) as LineEntity;
const insert = (handle: string, block: string): InsertEntity =>
  ({ ...entityDefaults(), type: 'INSERT', handle, block, insert: { x: 100, y: 50, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] }) as InsertEntity;
const block = (name: string, entities: Entity[]): BlockDef => ({ name, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, layer: '0', entities, handle: 'B1', endHandle: 'B2', recordHandle: 'B3' }) as unknown as BlockDef;
const pickerOf = (doc: CadDocument) => new Picker(doc, [], new TextEngine(null), MODEL_SPACE);
/** 형상의 선분 끝점과 채움 삼각형 수 */
const shape = (p: Picker, h: string) => {
  const g = p.geometry(h);
  return [Array.from(g.segs, (v) => +v.toFixed(4)), g.tris?.length ?? 0];
};

/** 편집 확정이 진짜 길(edits.ts)을 타고 고르기 형상만 이 시험의 것 */
function live(): { h: RealApp; p: Picker } {
  const h = makeApp();
  h.app.edits.attach(h.st);
  const p = pickerOf(h.doc);
  (h.app as unknown as { pickers: Map<string, Picker> }).pickers.set(`${h.st.docId}:${MODEL_SPACE}`, p);
  (h.app as unknown as { picker: () => Picker }).picker = () => p;
  return { h, p };
}

describe('블록이 바뀐 뒤의 고르기 형상', () => {
  it('고른 표의 셀을 고치면 강조가 곧바로 새 그림이고, 명령 취소하면 옛 그림이다', () => {
    const { h, p } = live();
    const nh = () => h.st.session.newHandle();
    const style = defaultTableStyle(true);
    const t = createTable({ cols: 2, colWidth: 40, dataRows: 2, rowLines: 1, first: 'data', second: 'data' }, style);
    const add = addTableOps(h.doc, nh, { space: MODEL_SPACE, data: t, style, insert: { x: 0, y: 0, z: 0 }, props: { ...entityDefaults() } });
    h.st.session.commit({ label: 'TABLE', ops: add.ops });
    const handle = add.table.handle;
    h.app.setSelection([handle]);
    const before = shape(p, handle);
    const e = () => h.doc.entityIndex.get(handle) as TableEntity;
    const rt = tableFromEntity(e(), h.doc)!;
    h.st.session.commit({ label: 'TABLEDIT', ops: updateTableOps(h.doc, nh, e(), MODEL_SPACE, setFill(rt.data, 0, 0, 0, 0, { aci: 1 }), rt.style, rt.styleEntry?.handle).ops });
    const fresh = shape(pickerOf(h.doc), handle);
    expect(fresh).not.toEqual(before);
    expect(shape(p, handle)).toEqual(fresh);
    expect(h.view.overlay.selection).toEqual([p.geometry(handle)]);
    h.st.session.undo();
    expect(shape(p, handle)).toEqual(before);
    expect(h.view.overlay.selection).toEqual([p.geometry(handle)]);
  });

  it('고른 블록 참조도 블록 안 객체를 고치면 곧바로 따라간다(참조 자체는 바뀌지 않는다)', () => {
    const { h, p } = live();
    h.doc.blocks.set(tableKey('문'), block('문', [line('L1', 10, 0)]));
    h.st.session.commit({ label: 'INSERT', ops: [{ kind: 'add', block: MODEL_SPACE, entity: insert('I1', '문') }] });
    h.app.setSelection(['I1']);
    expect(shape(p, 'I1')).toEqual([[100, 50, 110, 50], 0]);
    const def = h.doc.blocks.get(tableKey('문'))!;
    h.st.session.commit({ label: 'BSAVE', ops: [{ kind: 'blockDef', key: tableKey('문'), before: def, after: { ...def, entities: [line('L1', 0, 20)] } }] });
    expect(shape(p, 'I1')).toEqual([[100, 50, 100, 70], 0]);
    expect(h.view.overlay.selection).toEqual([p.geometry('I1')]);
  });

  it('블록이 바뀌지 않은 편집은 적어 둔 형상을 그대로 쓴다', () => {
    const { h, p } = live();
    h.st.session.commit({ label: 'LINE', ops: [{ kind: 'add', block: MODEL_SPACE, entity: line('A1', 5, 5) }] });
    const g = p.geometry('A1');
    h.st.session.commit({ label: 'LINE', ops: [{ kind: 'add', block: MODEL_SPACE, entity: line('A2', 7, 7) }] });
    expect(p.geometry('A1')).toBe(g);
  });
});
