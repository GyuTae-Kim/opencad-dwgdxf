/**
 * 752차: 옛 판(R12·R2000)으로 저장한 표의 스타일. 그 판에는 표 객체도 표 스타일 객체도 없어 블록 참조로 쓰는데, 확장 자료에 스타일 값이 없어
 * 다시 열어 셀을 고치면 글 높이와 여백이 기본값(미터법 4.5·1.5)으로 바뀌었다. 이제 스타일 값도 싣고, 고치면 그 스타일을 도면에 되살린다.
 * 확장 자료 한도(객체 하나에 16,383바이트)는 표 객체로 쓰는 R2004도 지킨다 — 비ASCII가 `\U+XXXX` 7바이트인 DXF에서 한글 2,300자쯤이면 넘었다.
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, InsertEntity, MTextEntity, TableEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { XD_LIMIT, xdataSize } from '../../src/core/xdsize';
import { numberContext } from '../../src/edit/field/evaluate';
import { EditSession } from '../../src/edit/session';
import { isEditableTable, mapTableTextStyles, tableFromEntity, tableTextStyleRefs } from '../../src/edit/table/entity';
import { type TableData, createTable } from '../../src/edit/table/model';
import { type RestoredStyles, addTableOps, saveTableStyleOps, updateTableOps } from '../../src/edit/table/ops';
import { recalcTable, setInput } from '../../src/edit/table/recalc';
import { type TableStyle, defaultTableStyle, findTableStyle, listTableStyles } from '../../src/edit/table/style';
import { writeDwg } from '../../src/io/dwg/writer/index';
import { writeDxf } from '../../src/io/dxf/writer';
import { readCadFile } from '../../src/io/index';

type Old = InsertEntity | TableEntity;
type Format = 'dxf' | 'dwg';
type Version = 'AC1009' | 'AC1015' | 'AC1018' | 'AC1032';
const OLD: [Format, Version][] = [
  ['dxf', 'AC1009'],
  ['dxf', 'AC1015'],
  ['dwg', 'AC1015'],
];

/** 기본값과 모두 다른 스타일 */
function big(name = '큰 글', height = 8): TableStyle {
  const s = defaultTableStyle(true, name);
  Object.assign(s, { description: '설명', flow: 1, hMargin: 3, vMargin: 2.5, headerSuppressed: true });
  Object.assign(s.cells.data, { height, align: 4, color: { aci: 3 }, fill: { aci: 5 }, textStyle: '굵게' });
  Object.assign(s.cells.title, { height: 12, align: 6, borderColor: { aci: 1 } });
  return s;
}

/** 스타일마다 표 하나: A1 = 2, A2 = 3.5, A3 = A1+A2, B1 = 글 */
function docWith(styles: TableStyle[], text = '합계'): CadDocument {
  const doc = createNewDocument('metric');
  doc.textStyles.set(tableKey('굵게'), { ...[...doc.textStyles.values()][0]!, name: '굵게', handle: '4F0' });
  const session = new EditSession(doc, () => {});
  let n = 0x5000;
  const nh = () => (n++).toString(16).toUpperCase();
  styles.forEach((style, k) => {
    let handle = findTableStyle(doc, style.name)?.handle;
    if (!handle || tableKey(style.name) !== 'STANDARD') {
      const saved = saveTableStyleOps(doc, nh, style);
      session.commit({ label: 'S', ops: saved.ops });
      handle = saved.handle;
    }
    let t: TableData = createTable({ cols: 2, colWidth: 60, dataRows: 3, rowLines: 1, first: 'data', second: 'data' }, style);
    for (const [r, c, s] of [[0, 0, '2'], [1, 0, '3.5'], [2, 0, '=A1+A2'], [0, 1, text]] as const) t = setInput(t, r, c, s);
    t = recalcTable(t, numberContext(doc));
    session.commit({ label: 'T', ops: addTableOps(doc, nh, { space: MODEL_SPACE, data: t, style, styleHandle: handle, insert: { x: 0, y: 200 * k, z: 0 }, props: { ...entityDefaults() } }).ops });
  });
  return doc;
}
const save = (doc: CadDocument, f: Format, version: Version) => (f === 'dxf' ? writeDxf(doc, { version }) : writeDwg(doc, { version } as never));
const tables = (doc: CadDocument) => doc.blocks.get(MODEL_SPACE)!.entities.filter((x) => x.type === 'INSERT' || x.type === 'ACAD_TABLE') as Old[];
function reopen(data: Uint8Array, f: Format): CadDocument {
  return readCadFile(data, `a.${f}`);
}
/** 견줄 값(설명과 이름 말고) */
const values = ({ name: _n, description: _d, ...s }: TableStyle) => s;
/** 셀 하나를 고친다(표 편집이 하는 대로) */
function edit(doc: CadDocument, list: Old[], put: string): TableEntity[] {
  const session = new EditSession(doc, () => {});
  const taken = new Set<string>();
  const restored: RestoredStyles = { made: [] };
  const ops = list.flatMap((e) => {
    const rt = tableFromEntity(e, doc)!;
    return updateTableOps(doc, () => session.newHandle(), e, MODEL_SPACE, setInput(rt.data, 0, 1, put), rt.style, rt.styleEntry?.handle, taken, restored).ops;
  });
  session.commit({ label: 'E', ops });
  return list.map((e) => doc.entityIndex.get(e.handle) as TableEntity);
}
/** 그림 블록에서 그 글을 쓴 글자의 높이 */
const drawn = (doc: CadDocument, e: Old, text: string) => (doc.blocks.get(tableKey(e.block))!.entities.find((x) => x.type === 'MTEXT' && x.text.includes(text)) as MTextEntity).height;

describe('옛 판에 실은 표 스타일', () => {
  it.each(OLD)('%s %s: 다시 열어 셀을 고쳐도 스타일의 글 높이·여백·정렬·색·문자 스타일이 그대로이고, 스타일이 도면에 되살아난다', (f, v) => {
    const doc = reopen(save(docWith([big()]), f, v).data, f);
    const e = tables(doc)[0]!;
    expect(e.type).toBe('INSERT');
    const rt = tableFromEntity(e, doc)!;
    expect(values(rt.style)).toEqual(values(big()));
    const [t] = edit(doc, [e], '고침');
    expect(t!.type).toBe('ACAD_TABLE');
    expect(drawn(doc, t!, '고침')).toBe(8);
    const st = findTableStyle(doc, t!.tableStyle)!;
    expect(st.name).toBe('큰 글');
    expect(values(st.style)).toEqual(values(big()));
    // 표 객체가 있는 판으로 저장했다 다시 열어도
    const again = reopen(save(doc, 'dxf', 'AC1032').data, 'dxf');
    expect(values(tableFromEntity(tables(again)[0]!, again)!.style)).toEqual(values(big()));
    // 옛 판으로 다시 저장해도(되살린 스타일을 다시 싣는다)
    const old = reopen(save(doc, f, v).data, f);
    expect(tables(old)[0]!.type).toBe('INSERT');
    expect(values(tableFromEntity(tables(old)[0]!, old)!.style)).toEqual(values(big()));
  });

  it.each(OLD)('%s %s: 고치지 않고 옛 판으로 다시 저장해도 스타일 값이 남는다', (f, v) => {
    const one = reopen(save(docWith([big()]), f, v).data, f);
    const two = reopen(save(one, f, v).data, f);
    expect(values(tableFromEntity(tables(two)[0]!, two)!.style)).toEqual(values(big()));
  });

  it('기본 스타일의 표도 도면 단위가 바뀐 것처럼 보이지 않는다($MEASUREMENT 0이면 기본 글 높이가 0.18이었다)', () => {
    const doc = reopen(save(docWith([defaultTableStyle(true)]), 'dxf', 'AC1015').data, 'dxf');
    doc.header.set('$MEASUREMENT', 0);
    const [t] = edit(doc, [tables(doc)[0]!], '고침');
    expect(drawn(doc, t!, '고침')).toBe(4.5);
    expect(listTableStyles(doc).map((s) => [s.name, s.style.cells.data.height, s.style.hMargin])).toEqual([['Standard', 4.5, 1.5]]);
  });

  it('한 번에 여러 표: 같은 스타일은 한 번만 만들고, 이름이 같아도 값이 다른 있던 스타일은 바꾸지 않는다', () => {
    const doc = reopen(save(docWith([big('A'), big('A2', 9), big('A3', 8)]), 'dxf', 'AC1015').data, 'dxf');
    // 도면에 값이 다른 「A」가 이미 있다
    const session = new EditSession(doc, () => {});
    session.commit({ label: 'S', ops: saveTableStyleOps(doc, () => session.newHandle(), big('A', 5)).ops });
    const list = tables(doc);
    const copy: Old = { ...list[0]!, handle: 'FFF1' };
    session.commit({ label: 'C', ops: [{ kind: 'add', block: MODEL_SPACE, entity: copy }] });
    const out = edit(doc, [...list, copy], '고침');
    expect(out.map((t) => findTableStyle(doc, t.tableStyle)!.name)).toEqual(['A_2', 'A2', 'A3', 'A_2']);
    expect(out.map((t) => drawn(doc, t, '고침'))).toEqual([8, 9, 8, 8]);
    expect(listTableStyles(doc).map((s) => [s.name, s.style.cells.data.height]).sort()).toEqual([['A', 5], ['A2', 9], ['A3', 8], ['A_2', 8]]);
    // 되살린 뒤 읽으면 값이 같은 「A_2」를 찾는다
    expect(tableFromEntity({ ...copy, handle: 'FFF2' }, doc)!.styleEntry?.name).toBe('A_2');
  });

  it('도면에 없는 문자 스타일은 Standard로, 이름 바꾸기와 소거는 스타일의 문자 스타일도 본다', () => {
    const doc = reopen(save(docWith([big()]), 'dxf', 'AC1015').data, 'dxf');
    const e = tables(doc)[0]!;
    expect(tableTextStyleRefs(e).sort()).toEqual(['Standard', '굵게']);
    const r = mapTableTextStyles(e, (n) => (n === '굵게' ? '제목체' : n))!;
    expect(tableTextStyleRefs(r).sort()).toEqual(['Standard', '제목체']);
    expect(mapTableTextStyles(e, (n) => n)).toBeNull();
    expect(tableFromEntity(e, doc)!.style.cells.data.textStyle).toBe('굵게');
    expect(tableFromEntity(r, doc)!.style.cells.data.textStyle).toBe('Standard');
  });

  it('망가진 스타일 값은 버리고 전처럼 도면의 스타일·기본값으로 연다(표의 나머지는 그대로)', () => {
    const doc = reopen(save(docWith([big()]), 'dxf', 'AC1015').data, 'dxf');
    const e = tables(doc)[0]!;
    const at = e.xdata!.find((x) => x.app === 'OPENCAD_TABLE')!.items;
    const from = at.findIndex((x) => x.value === 'style');
    expect(from).toBeGreaterThan(0);
    const broken = (items: typeof at): Old => ({ ...e, xdata: [{ app: 'OPENCAD_TABLE', items }] });
    for (const items of [at.slice(0, -1), at.slice(0, from + 4), at.map((x, i) => (i > from && x.code === 1040 ? { ...x, value: -1 } : x)), at.map((x, i) => (i > from && x.code === 1071 ? { ...x, value: 999 } : x))]) {
      const rt = tableFromEntity(broken(items), doc)!;
      expect(rt.style.cells.data.height).toBe(4.5);
      expect(rt.data.cells[1]!.text).toBe('합계');
    }
  });
});

describe('확장 자료 한도(16,383바이트)', () => {
  /** DXF에서 객체 하나의 확장 자료 글 바이트 가운데 가장 큰 것 */
  const most = (data: Uint8Array): number => {
    const l = new TextDecoder('latin1').decode(data).split(/\r?\n/);
    let max = 0;
    let n = 0;
    for (let i = 0; i + 1 < l.length; i += 2) {
      if (l[i]!.trim() === '0') n = 0;
      else if (l[i]!.trim() === '1000') max = Math.max(max, (n += l[i + 1]!.length));
    }
    return max;
  };

  it('R2004 DXF의 표 객체: 한글이 많으면 셀 글을 확장 자료에서 빼도 글·식·스타일이 그대로다', () => {
    for (const n of [200, 2000, 2500, 3900]) {
      const res = save(docWith([big()], '가'.repeat(n)), 'dxf', 'AC1018');
      expect(most(res.data), String(n)).toBeLessThanOrEqual(XD_LIMIT);
      expect(res.warnings.map((w) => w.code).filter((c) => c.startsWith('table.'))).toEqual([]);
      const doc = reopen(res.data, 'dxf');
      const e = tables(doc)[0]!;
      const rt = tableFromEntity(e, doc)!;
      expect(e.type).toBe('ACAD_TABLE');
      expect(rt.data.cells.map((c) => c.text)).toEqual(['2', '가'.repeat(n), '3.5', '', '5.5000', '']);
      expect(rt.data.cells[4]!.formula).toBe('A1+A2');
      expect(rt.style.cells.data.height).toBe(8);
      // 한도 안이면 확장 자료의 글도 그대로 둔다
      const texts = e.xdata!.find((x) => x.app === 'OPENCAD_TABLE')!.items.some((x) => x.value === 'text');
      expect(texts, String(n)).toBe(n <= 2000);
    }
  });

  it('코드 페이지로 쓰는 DWG(R2000·R2004)는 한글이 2바이트라 같은 글도 다 들어간다', () => {
    for (const v of ['AC1015', 'AC1018'] as const) {
      const doc = reopen(save(docWith([big()], '가'.repeat(3900)), 'dwg', v).data, 'dwg');
      const e = tables(doc)[0]!;
      expect(isEditableTable(e), v).toBe(true);
      const rt = tableFromEntity(e, doc)!;
      expect(rt.data.cells[1]!.text.length, v).toBe(3900);
      expect(rt.data.cells[4]!.formula, v).toBe('A1+A2');
      expect(rt.style.cells.data.height, v).toBe(8);
    }
  });

  it('옛 판 DXF: 스타일 값까지는 넘지만 스타일을 빼면 들어가는 표는 고칠 수 있는 표로 남는다', () => {
    let table = 0;
    let plain = 0;
    for (const n of [2100, 2150, 2200, 2250, 2300, 2400]) {
      const res = save(docWith([big()], '가'.repeat(n)), 'dxf', 'AC1015');
      expect(most(res.data), String(n)).toBeLessThanOrEqual(XD_LIMIT);
      const doc = reopen(res.data, 'dxf');
      const e = tables(doc)[0]!;
      if (!isEditableTable(e)) continue;
      table++;
      expect(xdataSize(e.xdata!, (s) => [...s].reduce((a, c) => a + (c < '\u0080' ? 1 : 7), 0))).toBeLessThanOrEqual(XD_LIMIT);
      expect(tableFromEntity(e, doc)!.data.cells[1]!.text.length).toBe(n);
      if (tableFromEntity(e, doc)!.style.cells.data.height !== 8) plain++;
    }
    expect(table).toBeGreaterThan(plain);
    expect(table).toBeLessThan(6);
  });

  it('표 자료만으로 한도를 넘는 표 객체는 자료를 빼고 알린다(글·병합·정렬은 셀 칸에 있다)', () => {
    const style = defaultTableStyle(true);
    const doc = createNewDocument('metric');
    const session = new EditSession(doc, () => {});
    const t = createTable({ cols: 40, colWidth: 20, dataRows: 45, rowLines: 1, first: 'data', second: 'data' }, style);
    t.cells.forEach((c, i) => (c.align = (i % 9) + 1));
    t.cells[0]!.text = '첫 칸';
    session.commit({ label: 'T', ops: addTableOps(doc, () => session.newHandle(), { space: MODEL_SPACE, data: t, style, insert: { x: 0, y: 0, z: 0 }, props: { ...entityDefaults() } }).ops });
    const res = save(doc, 'dxf', 'AC1032');
    expect(res.warnings.map((w) => w.code)).toContain('table.data_dropped');
    const back = reopen(res.data, 'dxf');
    const rt = tableFromEntity(tables(back)[0]!, back)!;
    expect([rt.data.rows, rt.data.cols, rt.data.cells[0]!.text]).toEqual([45, 40, '첫 칸']);
    expect(rt.data.cells.map((c) => c.align)).toEqual(t.cells.map((c) => c.align));
  });
});
