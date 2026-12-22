/**
 * 751차: 옛 판으로 저장한 표를 다시 열기. R12·R2000에는 표 객체(ACAD_TABLE)가 없어 블록 참조로 쓰는데, DXF는 그 참조에 표의 확장 자료를 싣지 않아
 * 다시 열면 고칠 수 없었다(같은 판의 DWG는 실었다). 글이 길어 확장 자료에 싣지 못한 표는 모든 셀이 빈 표로 열렸다 — 이제 그림 그대로의 블록 참조다.
 * 확장 자료 글 한 조각은 255바이트까지(DXF 도움말 「1000 … up to 255 bytes long」) — 비ASCII를 `\U+XXXX`로 쓰는 판에서 560바이트였다.
 */
import { describe, expect, it } from 'vitest';
import type { CadColor, CadDocument, InsertEntity, MTextEntity, TableEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { numberContext } from '../../src/edit/field/evaluate';
import { EditSession } from '../../src/edit/session';
import { isEditableTable, tableFromEntity } from '../../src/edit/table/entity';
import { type TableData, createTable } from '../../src/edit/table/model';
import { addTableOps } from '../../src/edit/table/ops';
import { recalcTable, setInput } from '../../src/edit/table/recalc';
import { defaultTableStyle } from '../../src/edit/table/style';
import { writeDwg } from '../../src/io/dwg/writer/index';
import { writeDxf } from '../../src/io/dxf/writer';
import { readCadFile } from '../../src/io/index';

type Old = InsertEntity | TableEntity;
const style = defaultTableStyle(true);
/** A1 = 2, A2 = 3.5, A3 = A1+A2, B1 = 글 하나(문자 스타일 재지정 textStyle, 채우기 재지정 fill). empty면 글 없는 표 */
function docWith(text: string, textStyle?: string, fill?: CadColor, empty = false): CadDocument {
  const doc = createNewDocument('metric');
  if (textStyle) doc.textStyles.set(tableKey(textStyle), { ...[...doc.textStyles.values()][0]!, name: textStyle, handle: '4F0' });
  doc.header.set('$LUPREC', 2);
  let t: TableData = createTable({ cols: 2, colWidth: 20, dataRows: 3, rowLines: 1, first: 'data', second: 'data' }, style);
  if (!empty) for (const [r, c, s] of [[0, 0, '2'], [1, 0, '3.5'], [2, 0, '=A1+A2'], [0, 1, text]] as const) t = setInput(t, r, c, s);
  t = recalcTable(t, numberContext(doc));
  if (textStyle) t.cells[1]!.textStyle = textStyle;
  if (fill) t.cells[1]!.fill = fill;
  let n = 0x5000;
  const newHandle = () => (n++).toString(16).toUpperCase();
  const add = addTableOps(doc, newHandle, { space: MODEL_SPACE, data: t, style, styleHandle: undefined as never, insert: { x: 5, y: 6, z: 0 }, props: { ...entityDefaults() } });
  new EditSession(doc, () => {}).commit({ label: 'T', ops: add.ops });
  return doc;
}
type Version = 'AC1009' | 'AC1015' | 'AC1018';
const save = (doc: CadDocument, f: 'dxf' | 'dwg', version: Version): Uint8Array => (f === 'dxf' ? writeDxf(doc, { version }) : writeDwg(doc, { version } as never)).data;
function reopen(data: Uint8Array, f: 'dxf' | 'dwg'): { doc: CadDocument; e: Old } {
  const doc = readCadFile(data, `a.${f}`);
  return { doc, e: doc.blocks.get(MODEL_SPACE)!.entities.find((x) => x.type === 'INSERT' || x.type === 'ACAD_TABLE') as Old };
}
/** DXF의 1000 글 가운데 가장 긴 것(파일 바이트) */
function longest1000(data: Uint8Array): number {
  const l = new TextDecoder('latin1').decode(data).split(/\r?\n/);
  let m = 0;
  for (let i = 0; i + 1 < l.length; i += 2) if (l[i]!.trim() === '1000') m = Math.max(m, l[i + 1]!.length);
  return m;
}

const OLD: ['dxf' | 'dwg', Version][] = [
  ['dxf', 'AC1009'],
  ['dxf', 'AC1015'],
  ['dwg', 'AC1015'],
];

describe('옛 판으로 저장한 표', () => {
  it.each(OLD)('%s %s: 다시 열어도 고칠 수 있는 표이고 글·식·줄 크기가 그대로', (f, v) => {
    for (const text of ['합계', '가나다라마바사'.repeat(30), 'a^b {c} \\P']) {
      const src = docWith(text);
      const want = tableFromEntity(src.blocks.get(MODEL_SPACE)!.entities.at(-1) as Old, src)!.data;
      const { doc, e } = reopen(save(src, f, v), f);
      expect(e.type, text).toBe('INSERT');
      expect(isEditableTable(e), text).toBe(true);
      const t = tableFromEntity(e, doc)!.data;
      expect(t.cells.map((c) => c.text), text).toEqual(want.cells.map((c) => c.text));
      expect(t.cells[4]!.formula, text).toBe(want.cells[4]!.formula);
      expect(t.rowHeights.map((x) => +x.toFixed(6))).toEqual(want.rowHeights.map((x) => +x.toFixed(6)));
      expect(t.colWidths).toEqual(want.colWidths);
    }
  });

  it('R12 DXF는 확장 자료의 응용 프로그램 이름을 등록한다(등록이 없으면 AutoCAD가 파일을 받지 않는다)', () => {
    const l = new TextDecoder('latin1').decode(save(docWith('합계'), 'dxf', 'AC1009')).split(/\r?\n/);
    const apps = new Set<string>();
    const used = new Set<string>();
    for (let i = 0; i + 1 < l.length; i += 2) {
      if (l[i]!.trim() === '1001') used.add(l[i + 1]!);
      if (l[i]!.trim() === '0' && l[i + 1] === 'APPID') for (let j = i + 2; l[j]!.trim() !== '0'; j += 2) if (l[j]!.trim() === '2') apps.add(l[j + 1]!);
    }
    expect(used.size).toBeGreaterThan(0);
    expect([...used].filter((a) => !apps.has(a))).toEqual([]);
  });

  it.each(OLD)('%s %s: 글이 길어 싣지 못한 표는 빈 표가 아니라 그림 그대로의 블록 참조', (f, v) => {
    const { doc, e } = reopen(save(docWith('x'.repeat(5000)), f, v), f);
    expect(e.type).toBe('INSERT');
    expect(isEditableTable(e)).toBe(false);
    expect(tableFromEntity(e, doc)).toBeNull();
    // 그림에는 글이 있다
    const b = [...doc.blocks.values()].find((x) => x.name.toUpperCase() === (e as { block: string }).block.toUpperCase())!;
    expect(b.entities.some((x) => 'text' in x && String(x.text).includes('xxxx'))).toBe(true);
  });

  it('옛 판 DXF는 한글이 많아 확장 자료가 한도(16,383바이트)를 넘는 표를 그림만 쓴다(전처럼) — 넘지 않으면 고칠 수 있는 표', () => {
    /** 객체 하나의 확장 자료 글 바이트 가운데 가장 큰 것 */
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
    for (const v of ['AC1009', 'AC1015'] as const)
      for (const [n, table] of [[2000, true], [2500, false], [3900, false]] as const) {
        const data = save(docWith('가'.repeat(n)), 'dxf', v);
        expect(most(data), `${v} ${n}`).toBeLessThanOrEqual(16383);
        const { doc, e } = reopen(data, 'dxf');
        expect([e.type, isEditableTable(e)], `${v} ${n}`).toEqual(['INSERT', table]);
        if (table) expect(tableFromEntity(e, doc)!.data.cells[4]!.formula).toBe('A1+A2');
      }
  });

  it.each(OLD)('%s %s: 글이 하나도 없는 표는 다시 열어도 고칠 수 있다', (f, v) => {
    const { doc, e } = reopen(save(docWith('', undefined, undefined, true), f, v), f);
    expect(isEditableTable(e)).toBe(true);
    expect(tableFromEntity(e, doc)!.data.cells.map((c) => c.text)).toEqual(['', '', '', '', '', '']);
  });

  it('표 객체가 있는 판은 긴 글도 전처럼 표', () => {
    const { doc, e } = reopen(save(docWith('x'.repeat(5000)), 'dxf', 'AC1018'), 'dxf');
    expect(e.type).toBe('ACAD_TABLE');
    expect(tableFromEntity(e, doc)!.data.cells[1]!.text.length).toBe(5000);
  });

  it('확장 자료의 글 한 조각은 255바이트를 넘지 않는다(한글·보조 평면 글자)', () => {
    for (const text of ['가나다라마바사'.repeat(30), '\u{1F600}'.repeat(60), 'a가'.repeat(100)])
      for (const v of ['AC1009', 'AC1015', 'AC1018'] as const) {
        const data = save(docWith(text), 'dxf', v);
        expect(longest1000(data), `${v} ${text.slice(0, 4)}`).toBeLessThanOrEqual(255);
        const r = reopen(data, 'dxf');
        expect(tableFromEntity(r.e, r.doc)!.data.cells[1]!.text, v).toBe(text);
      }
  });

  it.each([...OLD, ['dxf', 'AC1018'] as const])('%s %s: 셀에 정한 한글 이름의 문자 스타일과 트루컬러 채우기가 남는다', (f, v) => {
    const fill = { aci: 1, rgb: 0xfe8040 };
    const r = reopen(save(docWith('합계', '한글체', fill), f, v), f);
    const c = tableFromEntity(r.e, r.doc)!.data.cells[1]!;
    expect(c.textStyle).toBe('한글체');
    expect(c.fill).toEqual(fill);
  });
});

describe('R12 DXF의 여러 줄 문자: 줄마다 쓴 문자의 자리', () => {
  /** 높이 2, 줄 셋, 줄 간격 2 × 1.6667 = 3.3334, 삽입점 (10, 20). 첫 줄 위부터 끝 기준선까지 2 + 2 × 3.3334 = 8.6668 */
  const at = (attachment: number, rotation = 0): [number, number][] => {
    const doc = createNewDocument('metric');
    const m: MTextEntity = {
      ...entityDefaults(), type: 'MTEXT', handle: '4F1', insert: { x: 10, y: 20, z: 0 }, height: 2, width: 0, attachment, drawingDirection: 1, text: 'a\\Pb\\Pc',
      style: 'Standard', rotation, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5,
    };
    doc.blocks.get(tableKey(MODEL_SPACE))!.entities.push(m);
    const back = readCadFile(writeDxf(doc, { version: 'AC1009' }).data, 'x.dxf').blocks.get(tableKey(MODEL_SPACE))!.entities;
    return back.flatMap((e) => (e.type === 'TEXT' ? [[+(e.alignPoint ?? e.insert).x.toFixed(3), +(e.alignPoint ?? e.insert).y.toFixed(3)] as [number, number]] : []));
  };

  it.each([
    [1, [18, 14.667, 11.333]],
    [5, [22.333, 19, 15.667]],
    [9, [26.667, 23.333, 20]],
  ] as const)('부착점 %d: 화면과 같은 기준선', (a, ys) => {
    expect(at(a)).toEqual(ys.map((y) => [10, y]));
  });

  it('90도 돌린 글은 오른쪽으로 내려간다', () => {
    expect(at(1, Math.PI / 2)).toEqual([[12, 20], [15.333, 20], [18.667, 20]]);
  });

  it('가운데 맞춤 셀의 글은 다시 열어도 칸 안', () => {
    const { doc, e } = reopen(save(docWith('합계'), 'dxf', 'AC1009'), 'dxf');
    const t = tableFromEntity(e, doc)!.data;
    const b = doc.blocks.get(tableKey((e as InsertEntity).block))!;
    const ys = b.entities.flatMap((x) => (x.type === 'TEXT' ? [(x.alignPoint ?? x.insert).y] : []));
    expect(ys.length).toBe(4);
    const bottom = -t.rowHeights.reduce((a, h) => a + h, 0);
    expect(ys.filter((y) => y < bottom || y > 0)).toEqual([]);
  });
});
