// @vitest-environment jsdom
/**
 * 750차: 표 셀 수식(=A1+B2, =Sum(A1:A3)). 답을 손으로 아는 작은 표로 값·오류·복사·행과 열 넣기와 지우기·저장 왕복·AutoCAD 셀 필드(\AcExpr)를 본다.
 * 근거와 정한 것은 docs/CHANGELOG.md 750차 절, src/edit/table/formula.ts·recalc.ts·read.ts의 머리말.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerFieldCommands, updateFieldsOn } from '../../src/app/fieldcmds';
import { setCellClip } from '../../src/app/cellclip';
import { editTableAt } from '../../src/app/tablecmds';
import { activeEditor } from '../../src/app/textedit/editor';
import type { CadDocument, FieldObject, TableEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { numberContext } from '../../src/edit/field/evaluate';
import { newTableEntity } from '../../src/edit/table/build';
import { FORMULA_APP, tableFromEntity } from '../../src/edit/table/entity';
import { copyFormula, formulaOf } from '../../src/edit/table/formula';
import { type TableData, copyCells, createTable, deleteCols, deleteRows, insertCols, insertRows, LOCK_CONTENT, mergeCells, pasteCells, setLock } from '../../src/edit/table/model';
import { readTable } from '../../src/edit/table/read';
import { badFormula, getInput, recalcTable, setInput } from '../../src/edit/table/recalc';
import { defaultTableStyle } from '../../src/edit/table/style';
import { fieldTags, fillTableFields } from '../../src/io/fields';
import { readCadFile } from '../../src/io/index';
import { writeDwg } from '../../src/io/dwg/writer/index';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { settle } from '../polish/real-app';
import { box, key, setup, typeInto } from './fixture28';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  activeEditor()?.cancel();
  setCellClip(null);
  document.body.replaceChildren();
});

const style = defaultTableStyle(true);
/** 도면 단위(십진, 소수 두 자리 — 답을 짧게) */
function doc2(header: Record<string, number> = {}): CadDocument {
  const doc = createNewDocument('metric');
  for (const [k, v] of Object.entries({ $LUNITS: 2, $LUPREC: 2, ...header })) doc.header.set(k, v);
  return doc;
}
const nc = numberContext(doc2());
/** 친 글로 만든 표(A1이 왼쪽 위) */
function grid(rows: string[][], ctx = nc): TableData {
  let t = createTable({ cols: rows[0]!.length, colWidth: 20, dataRows: rows.length, rowLines: 1, first: 'data', second: 'data' }, style);
  rows.forEach((row, r) => row.forEach((s, c) => (t = setInput(t, r, c, s))));
  return recalcTable(t, ctx);
}
const texts = (t: TableData): string[][] => Array.from({ length: t.rows }, (_, r) => t.cells.slice(r * t.cols, (r + 1) * t.cols).map((c) => c.text));
const inputs = (t: TableData): string[][] => Array.from({ length: t.rows }, (_, r) => Array.from({ length: t.cols }, (_, c) => getInput(t, r, c)));
/** A1 = 2, B1 = 3.5일 때 식의 값 */
const calc = (f: string): string => grid([['2', '3.5', f]]).cells[2]!.text;

describe('식의 값(손으로 셈한 답)', () => {
  it('사칙·거듭제곱·괄호, 이름은 대소문자를 가리지 않는다', () => {
    expect(calc('=A1+B1')).toBe('5.50');
    expect(calc('=a1*b1^2')).toBe('24.50');
    expect(calc('=(A1+B1)/2')).toBe('2.75');
    expect(calc('= A1 - B1')).toBe('-1.50');
    expect(calc('=-2^2')).toBe('-4.00');
    expect(calc('=2^3^2')).toBe('512.00');
    expect(calc('=$A$1/4+1e1')).toBe('10.50');
  });
  it('Sum·Average·Count: 빈 셀과 숫자가 아닌 셀은 건너뛴다. Count만의 식은 정수', () => {
    const t = grid([
      ['10', '가', '=Sum(A1:B3)'],
      ['', '20', '=AVERAGE(A1:B3)'],
      ['1,200', '6 EA', '=count(A1:B3)'],
      ['=sum(A1:A3,B2,5)', '=Average(A1:B1)*2', '=Count(A1:M500)'],
    ]);
    // 10 + 20 + 1200 = 1230, 셋의 평균 410
    expect(t.cells.filter((c) => c.formula).map((c) => c.text)).toEqual(['1230.00', '410.00', '3', '1235.00', '20.00', '####']);
    // C4의 범위에는 제 셀이 들어 있다 — 제 셀이 없으면 표보다 큰 범위도 센다
    expect(grid([['1', '=Count(A1:A500)'], ['2', '']]).cells[1]!.text).toBe('2');
  });
  it('다른 식은 빈 셀·글을 가리키면 오류, 0으로 나누기·표 밖·제 셀로 돌아오는 식도 오류이고 그 셀을 쓰는 식까지 오류', () => {
    const t = grid([
      ['1', '', '가'],
      ['=A1+B1', '=A1+C1', '=A1/0'],
      ['=Z9', '=A3', '=Sum(A3:B3)'],
      ['=B4', '=A4+1', '=Average(B1:C1)'],
    ]);
    expect(texts(t).slice(1)).toEqual([
      ['####', '####', '####'],
      ['####', '####', '0.00'],
      ['####', '####', '####'],
    ]);
  });
  it('식끼리는 반올림하기 전 값으로 잇고, 가리키는 차례와 상관없이 셈한다', () => {
    // 1/3 = 0.33으로 보이지만 셋을 더하면 1
    expect(texts(grid([['=B1*3', '=C1/3', '1']]))).toEqual([['1.00', '0.33', '1']]);
  });
  it('병합 셀은 왼쪽 위 셀의 이름, 덮인 셀을 가리키면 오류', () => {
    let t = grid([
      ['5', '', '=A1'],
      ['', '', '=B2'],
    ]);
    t = recalcTable(mergeCells(t, 0, 0, 1, 1)!, nc);
    expect([t.cells[2]!.text, t.cells[5]!.text]).toEqual(['5.00', '####']);
  });
  it('식으로 읽지 못하는 글은 글 그대로(= 하나, 모르는 함수, 다른 표의 셀)', () => {
    expect(['=', '=가', '=Max(A1:B1)', '=A1+', '=Table(1).A1', 'A1+B1', '=A0', '=Sum()'].map((s) => formulaOf(s))).toEqual(Array(8).fill(null));
    expect(calc('=Max(A1:B1)')).toBe('=Max(A1:B1)');
    expect([badFormula('=Max(A1:B1)'), badFormula('=A1'), badFormula('='), badFormula('가')]).toEqual([true, false, false, false]);
  });
  it('형식: 없으면 도면 단위, 주면 그 형식. 건축 단위 도면은 피트-인치 셀도 숫자로 읽는다', () => {
    const arch = numberContext(doc2({ $LUNITS: 4, $LUPREC: 2 }));
    const t = grid([['1\'-6"', '8\'-4 1/2"', '=A1+B1', '=A1*2']], arch);
    // 18 + 100.5 = 118.5인치
    expect(t.cells.slice(2).map((c) => c.text)).toEqual(['9\'-10 1/2"', '3\'-0"']);
    t.cells[2]!.fmt = '%lu2%pr1';
    expect(recalcTable(t, arch).cells[2]!.text).toBe('118.5');
    // 십진 도면에서 6"은 글(관 지름 같은 것)이라 식은 오류
    expect(grid([['6"', '=A1+1']]).cells[1]!.text).toBe('####');
  });
});

describe('복사와 행·열 넣기·지우기', () => {
  it('복사하면 셀 이름이 새 자리로, $를 붙인 열·행은 그대로', () => {
    expect(copyFormula('A1+$A2+B$3+$C$4', 2, 1)).toBe('B3+$A4+C$3+$C$4');
    expect(copyFormula('Sum(A1:B2)', 1, 0)).toBe('Sum(A2:B3)');
    expect(copyFormula('A1', -1, 0)).toBe('#REF!');
  });
  it('한 셀을 여러 셀에 붙이면 셀마다 제 행을 셈한다. 표 밖으로 나가면 null', () => {
    const t = grid([
      ['2', '10', '=A1*B1'],
      ['3', '20', ''],
      ['4', '30', ''],
    ]);
    const b = copyCells(t, { r0: 0, c0: 2, r1: 0, c1: 2 });
    const out = pasteCells(t, { r0: 1, c0: 2, r1: 2, c1: 2 }, b)!;
    expect(inputs(out.data).map((r) => r[2])).toEqual(['=A1*B1', '=A2*B2', '=A3*B3']);
    expect(texts(recalcTable(out.data, nc)).map((r) => r[2])).toEqual(['20.00', '60.00', '120.00']);
    expect(pasteCells(t, { r0: 2, c0: 2, r1: 2, c1: 2 }, copyCells(t, { r0: 0, c0: 0, r1: 1, c1: 0 }))).toBeNull();
  });
  it('행·열을 넣으면 식이 그 셀을 따라가고 범위 안이면 늘어난다', () => {
    const t = grid([
      ['1', '=A1'],
      ['2', '=Sum(A1:A3)'],
      ['3', '=A3*$A$2'],
    ]);
    const r = recalcTable(insertRows(t, 1), nc);
    expect(inputs(r).map((x) => x[1])).toEqual(['=A1', '', '=Sum(A1:A4)', '=A4*$A$3']);
    expect(texts(r).map((x) => x[1])).toEqual(['1.00', '', '6.00', '6.00']);
    const c = recalcTable(insertCols(t, 0), nc);
    expect(inputs(c).map((x) => x[2])).toEqual(['=B1', '=Sum(B1:B3)', '=B3*$B$2']);
    expect(texts(c).map((x) => x[2])).toEqual(['1.00', '6.00', '6.00']);
  });
  it('행·열을 지우면 범위가 줄고, 가리키던 셀이 없어진 자리는 #REF!로 남아 오류', () => {
    const t = grid([
      ['1', '=Sum(A1:A3)'],
      ['2', ''],
      ['3', '=A2+A3'],
    ]);
    const r = recalcTable(deleteRows(t, 1, 1)!, nc);
    expect(inputs(r).map((x) => x[1])).toEqual(['=Sum(A1:A2)', '=#REF!+A2']);
    expect(texts(r).map((x) => x[1])).toEqual(['4.00', '####']);
    expect(inputs(deleteCols(t, 0, 0)!)[0]).toEqual(['=Sum(#REF!)']);
  });
});

type H = ReturnType<typeof setup>;
/** 표 셀 두 번 누르기 → 글을 치고 Ctrl+Enter */
async function type(h: H, r: number, c: number, s: string): Promise<string> {
  void editTableAt(h.app, h.handle, h.center(r, c));
  await settle();
  const was = box()!.textContent!;
  typeInto(s);
  key('Enter', { ctrlKey: true });
  await settle();
  return was;
}
/** 공용 표(3열, B4:C5 병합): A3 = 2, B3 = 3, C3 = A3*B3 */
async function priced(): Promise<H> {
  const h = setup();
  h.doc.header.set('$LUPREC', 2);
  registerFieldCommands(h.app);
  await type(h, 2, 0, '2');
  await type(h, 2, 1, '3');
  await type(h, 2, 2, '=A3*B3');
  return h;
}
const cell = (h: H, r: number, c: number) => h.data().cells[r * 3 + c]!;
const said = (h: H) => (h.app.cmd as unknown as { lines: { text: string }[] }).lines.map((l) => l.text);
const clickMenu = (label: string) => {
  const b = [...document.querySelectorAll<HTMLButtonElement>('.menu button')].find((x) => x.textContent!.includes(label))!;
  expect(b, label).toBeTruthy();
  b.click();
};
const context = (h: H, r: number, c: number) => {
  const p = h.center(r, c);
  h.view.events.context!(p, p, { clientX: 5, clientY: 5, shiftKey: false, ctrlKey: false, metaKey: false, button: 2 } as MouseEvent);
};

describe('셀 편집 화면', () => {
  it('식을 치면 값이 보이고, 가리키는 셀을 고치면 따라 바뀌고, 다시 열면 식이 보인다. 취소하면 되돌아간다', async () => {
    const h = await priced();
    expect(cell(h, 2, 2)).toMatchObject({ text: '6.00', formula: 'A3*B3' });
    // 표 그림(블록)에도 값
    const pic = h.doc.blocks.get(h.table().block.toUpperCase())!.entities.filter((e) => e.type === 'MTEXT').map((e) => (e as { text: string }).text);
    expect(pic).toContain('6.00');
    await type(h, 2, 0, '5');
    expect(cell(h, 2, 2).text).toBe('15.00');
    h.st.session.undo();
    expect(cell(h, 2, 2).text).toBe('6.00');
    expect(await type(h, 2, 2, '=Sum(A3:B3)')).toBe('=A3*B3');
    expect(cell(h, 2, 2).text).toBe('5.00');
    await type(h, 2, 2, '=Max(A3:B3)');
    expect(cell(h, 2, 2)).toEqual(expect.not.objectContaining({ formula: expect.anything() }));
    expect(said(h)).toContain('C3: 수식으로 읽지 못해 글로 두었습니다.');
  });
  it('열었다 고치지 않고 닫으면 식 그대로, 글을 치면 식이 사라진다', async () => {
    const h = await priced();
    void editTableAt(h.app, h.handle, h.center(2, 2));
    await settle();
    key('Enter', { ctrlKey: true });
    await settle();
    expect(cell(h, 2, 2)).toMatchObject({ text: '6.00', formula: 'A3*B3' });
    await type(h, 2, 2, '별도');
    expect(cell(h, 2, 2).text).toBe('별도');
    expect(cell(h, 2, 2).formula).toBeUndefined();
  });
  it('Ctrl+C·V와 셀 메뉴: 아래 셀에 붙이면 그 행의 식, 내용이 잠긴 셀에는 붙이지 않는다', async () => {
    const h = await priced();
    await type(h, 1, 0, '7');
    h.click(h.center(2, 2));
    h.press('c', { ctrlKey: true });
    expect(said(h).at(-1)).toBe('셀 1개를 복사했습니다.');
    // 한 행 위(머리글 행): =A2*B2 — B2가 비어 오류
    h.click(h.center(1, 2));
    h.press('v', { ctrlKey: true });
    expect(cell(h, 1, 2)).toMatchObject({ text: '####', formula: 'A2*B2' });
    expect(h.cur()).toEqual([1, 2, 1, 2]);
    await type(h, 1, 1, '10');
    expect(cell(h, 1, 2).text).toBe('70.00');
    // 표 밖: 두 행을 마지막 행에
    h.click(h.center(1, 0));
    h.click(h.center(2, 0), { shiftKey: true });
    context(h, 2, 0);
    clickMenu('복사');
    h.click(h.center(4, 0));
    context(h, 4, 0);
    clickMenu('붙여넣기');
    expect(said(h).at(-1)).toContain('표 밖으로 나가');
    expect(cell(h, 4, 0).text).toBe('');
  });
  it('데이터 형식: 식이 든 셀만, 소수 한 자리를 고르면 그 꼴로 보인다', async () => {
    const h = await priced();
    h.click(h.center(2, 0));
    context(h, 2, 0);
    expect([...document.querySelectorAll<HTMLButtonElement>('.menu button')].find((b) => b.textContent!.includes('데이터 형식'))!.disabled).toBe(true);
    document.querySelector('.menu')!.remove();
    h.click(h.center(2, 2));
    context(h, 2, 2);
    clickMenu('데이터 형식');
    await vi.waitFor(() => expect(document.querySelector('.dialog select[aria-label="정밀도"]')).not.toBeNull());
    (document.querySelector('.dialog select[aria-label="형식"]') as HTMLSelectElement).value = '%lu2';
    (document.querySelector('.dialog select[aria-label="정밀도"]') as HTMLSelectElement).value = '1';
    (document.querySelector('.dialog footer .btn.primary') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(cell(h, 2, 2)).toMatchObject({ text: '6.0', formula: 'A3*B3', fmt: '%lu2%pr1' }));
  });
  it('UPDATEFIELD와 재생성: 도면 정밀도를 바꾼 뒤 다시 셈한다', async () => {
    const h = await priced();
    h.doc.header.set('$LUPREC', 3);
    expect(updateFieldsOn(h.app, 'regen')).toBeGreaterThan(0);
    expect(cell(h, 2, 2)).toMatchObject({ text: '6.000', formula: 'A3*B3' });
    expect(updateFieldsOn(h.app, 'regen')).toBe(0);
  });
});

const tableOf = (doc: CadDocument) => doc.blocks.get(MODEL_SPACE)!.entities.find((e): e is TableEntity => e.type === 'ACAD_TABLE')!;

describe('저장', () => {
  it('DXF·DWG: 값은 셀 글로, 식과 형식은 확장 자료로 남아 다시 열어 고치면 다시 셈한다. 필드(344)로는 쓰지 않는다', async () => {
    const h = await priced();
    for (const [name, version] of [['a.dxf', 'AC1032'], ['a.dxf', 'AC1018'], ['a.dwg', 'AC1032'], ['a.dwg', 'AC1018']] as const) {
      const data = name === 'a.dxf' ? writeDxf(h.doc, { version }).data : writeDwg(h.doc, { version }).data;
      const back = readCadFile(data, name);
      const e = tableOf(back);
      const rt = readTable(e, back)!;
      expect(rt.data.cells[8], `${name} ${version}`).toMatchObject({ text: '6.00', formula: 'A3*B3' });
      expect(e.cells?.some((c) => c.field) ?? false).toBe(false);
      expect(recalcTable(setInput(rt.data, 2, 0, '4'), numberContext(back)).cells[8]!.text).toBe('12.00');
    }
  });
  it('다른 프로그램이 셀 글을 고친 표: 그 글을 지키고 식을 뗀다', async () => {
    const h = await priced();
    const e = structuredClone(h.table());
    e.cells![8] = { text: '99' };
    expect(tableFromEntity(e, h.doc)!.data.cells[8]).toEqual({ text: '99', align: 9 });
  });
  it('같은 꼴로 이어진 식은 한 묶음이라 300행의 합계 열도 확장 자료 한도 안이고 그대로 살아난다', () => {
    const doc = doc2();
    let t = createTable({ cols: 3, colWidth: 20, dataRows: 300, rowLines: 1, first: 'data', second: 'data' }, style);
    for (let r = 0; r < 300; r++) t.cells[r * 3 + 2]!.formula = `A${r + 1}*$B$1`;
    t = recalcTable(t, nc);
    const e = newTableEntity(t, { insert: { x: 0, y: 0, z: 0 }, blockName: '*T1' });
    expect(e.xdata!.find((x) => x.app === FORMULA_APP)!.items.length).toBeLessThan(170);
    expect(tableFromEntity(e, doc)!.data).toEqual(t);
  });
  it('저마다 다른 식이 한도(16KB)를 넘으면 식만 빼고 값은 남기며 그렇게 알린다', async () => {
    const h = await priced();
    const e = h.table();
    const long = Array.from({ length: 120 }, (_, i) => ({ code: 1000, value: `${i}`.padEnd(200, '+') }));
    e.xdata = e.xdata!.map((x) => (x.app === FORMULA_APP ? { ...x, items: [...x.items, ...long] } : x));
    for (const out of [writeDxf(h.doc, { version: 'AC1032' }), writeDwg(h.doc, { version: 'AC1032' })]) {
      expect(out.warnings.some((w) => w.code === 'table.formula_dropped')).toBe(true);
    }
    const back = tableOf(readDxf(writeDxf(h.doc, { version: 'AC1032' }).data));
    expect(back.cells![8]!.text).toBe('6.00');
    expect(back.xdata!.map((x) => x.app)).not.toContain(FORMULA_APP);
  });
});

/** AutoCAD가 만든 것 같은 표: A1 = 2, B1 = 3, C1 = 필드 \AcExpr (body). 이 앱의 확장 자료는 없다 */
function acadTable(body: string, shown: string, fmt = '%lu2%pr2'): { doc: CadDocument; e: TableEntity } {
  const doc = doc2();
  const e = newTableEntity(grid([['2', '3', '']]), { insert: { x: 0, y: 0, z: 0 }, blockName: '*T1' });
  delete e.xdata;
  const f = (o: Partial<FieldObject>): FieldObject => ({ evaluator: '', code: '', children: [], objects: [], evalOptions: 63, filingOptions: 0, state: 31, evalStatus: 2, errorCode: 0, errorMessage: '', ...o });
  doc.objects.set('F1', { type: 'FIELD', handle: 'F1', owner: 'A0', field: f({ evaluator: '_text', code: '%<\\_FldIdx 0>%', children: ['F2'], valueString: shown }) } as never);
  doc.objects.set('F2', { type: 'FIELD', handle: 'F2', owner: 'F1', field: f({ evaluator: 'AcExpr', code: `\\AcExpr ${body} \\f "${fmt}"`, valueString: shown }) } as never);
  e.cells = [{ text: '2' }, { text: '3' }, { text: shown, field: 'F1' }];
  return { doc, e };
}

describe('AutoCAD가 만든 셀 수식 필드', () => {
  it('셈이 보이는 값과 같으면 이 앱의 식으로 읽고, 다르면 보이던 값을 글로 둔다(고른 다시 셈에서만 셈한다)', () => {
    const same = acadTable('(A1*B1)', '6.00');
    expect(readTable(same.e, same.doc)).toMatchObject({ lost: 0, data: { cells: [{}, {}, { text: '6.00', formula: 'A1*B1', fmt: '%lu2%pr2' }] } });
    const old = acadTable('(Sum(A1:B1))', '9.00');
    const rt = readTable(old.e, old.doc)!;
    expect([rt.lost, rt.data.cells[2]]).toEqual([1, { text: '9.00' }]);
    const again = readTable(old.e, old.doc, true)!;
    expect(again.lost).toBe(0);
    expect(recalcTable(again.data, numberContext(old.doc)).cells[2]!.text).toBe('5.00');
  });
  it('풀지 못하는 식(다른 표의 셀)은 다시 셈에서도 값 그대로', () => {
    const { doc, e } = acadTable('(Table(%<\\_ObjId 1234>%).C3)', '7.00');
    for (const stale of [false, true]) expect(readTable(e, doc, stale)).toMatchObject({ lost: 1, data: { cells: [{}, {}, { text: '7.00' }] } });
  });
  it('재생성은 건드리지 않고, UPDATEFIELD는 셈할 수 있는 수식을 다시 셈한다', async () => {
    const h = setup();
    registerFieldCommands(h.app);
    const src = acadTable('(A1+B1)', '9.00');
    h.doc.header.set('$LUPREC', 2);
    for (const k of ['F1', 'F2']) h.doc.objects.set(k, src.doc.objects.get(k)!);
    const e = h.table();
    const cells = e.cells!.map((c) => ({ ...c }));
    cells[6] = { text: '2' };
    cells[7] = { text: '3' };
    cells[8] = { text: '9.00', field: 'F1' };
    (h.doc.objects.get('F2') as unknown as { field: FieldObject }).field.code = '\\AcExpr (A3+B3) \\f "%lu2%pr2"';
    e.cells = cells;
    delete e.xdata;
    expect(updateFieldsOn(h.app, 'regen')).toBe(0);
    expect(h.table()).toBe(e);
    h.app.setSelection([h.handle], 'replace');
    await h.app.run('UPDATEFIELD');
    await settle();
    expect(said(h)).toContain('1개의 필드를 찾았습니다.');
    expect(h.data().cells[8]).toMatchObject({ text: '5.00', formula: 'A3+B3' });
  });
  it('글이 빈 DWG 필드 셀은 필드가 마지막으로 셈한 값으로 채운다(표를 고쳐도 값이 사라지지 않는다)', () => {
    const { doc, e } = acadTable('(A1*B1)', '6.00');
    e.cells![2] = { text: '', field: 'F1' };
    doc.blocks.get(MODEL_SPACE)!.entities.push(e);
    expect(fillTableFields(doc)).toEqual([e]);
    expect(e.cells![2]!.text).toBe('6.00');
    expect(fillTableFields(doc)).toEqual([]);
  });
  it('고치지 않고 저장한 DXF에는 셀의 필드 핸들(344)이 그대로', () => {
    const { doc, e } = acadTable('(A1*B1)', '6.00');
    doc.blocks.get(MODEL_SPACE)!.entities.push({ ...e, handle: 'E10', owner: doc.blocks.get(MODEL_SPACE)!.recordHandle });
    for (const k of ['F1', 'F2']) {
      const o = doc.objects.get(k) as unknown as { field: FieldObject; raw: unknown };
      o.raw = fieldTags(o.field, 1032);
    }
    // AutoCAD의 셀 필드는 표가 가진다
    (doc.objects.get('F1') as { owner?: string }).owner = 'E10';
    const back = readDxf(writeDxf(doc, { version: 'AC1032' }).data);
    expect(back.objects.has('F1')).toBe(true);
    const te = tableOf(back);
    const at = te.raw!.findIndex((t) => t.code === 302 && t.value === '6.00');
    expect(at).toBeGreaterThan(0);
    te.raw!.splice(at, 0, { code: 344, value: 'F1' });
    const twice = tableOf(readDxf(writeDxf(back, { version: 'AC1032' }).data));
    expect(twice.cells![2]).toEqual({ text: '6.00', field: 'F1' });
  });
});

it('내용이 잠긴 셀에는 붙여넣지 않는다', async () => {
  const h = await priced();
  const { updateTableOps } = await import('../../src/edit/table/ops');
  const rt = readTable(h.table(), h.doc)!;
  h.st.session.commit({ label: 'LOCK', ops: updateTableOps(h.doc, () => h.st.session.newHandle(), h.table(), MODEL_SPACE, setLock(rt.data, 1, 2, 1, 2, LOCK_CONTENT), rt.style, rt.styleEntry?.handle).ops });
  h.click(h.center(2, 2));
  h.press('c', { ctrlKey: true });
  h.click(h.center(1, 2));
  h.press('v', { ctrlKey: true });
  expect(cell(h, 1, 2).text).toBe('');
});
