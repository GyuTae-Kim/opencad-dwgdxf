// @vitest-environment jsdom
/**
 * 749차(표는 docs/CHANGELOG.md 749차 절): 답을 손으로 아는 작은 도면으로 셈해서 글로 내는 값을 견준다.
 *  (가) 필드: 건축·공학·분수 단위와 도/분/초에서 LIST와 다른 값, DWGPROPS의 제목이 「----」, 동적 블록·서식 있는 문자·해치·좌표, 붙은 날짜가 사라짐.
 *  (나) AutoCAD가 만든 필드를 UPDATEFIELD가 찾지 못함(0개) — 이제 셈하고, 셈하지 못하는 것은 값을 그대로 둔다.
 *  (다) BCOUNT는 고른 참조만, COUNT는 블록·배열 안까지(전에는 거꾸로), DATAEXTRACTION은 블록 안의 객체까지. 뺀 것과 하나로 센 것을 말한다.
 *  (라) 원을 나누는 첫 점은 스냅 회전 각도, 그 각도가 저장·다시 열기에 남음, 기운 선의 델타 Z.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerCountCommands } from '../../src/app/count';
import { registerDashArrayCommand } from '../../src/app/dashcmds-array';
import { registerDataExtractCommands } from '../../src/app/dataextract';
import { drawingPropsOps } from '../../src/app/dwgprops';
import { registerFieldCommands } from '../../src/app/fieldcmds';
import { entityProperties } from '../../src/app/inquiry';
import { registerModify2Commands } from '../../src/app/modify2';
import { registerUtil2BlockCommands } from '../../src/app/util2-blocks';
import type { CadDocument, Entity, FieldObject, GenericObject, HatchEntity, MTextEntity, Vec3 } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { unitSettings } from '../../src/core/units';
import { objectField, varField } from '../../src/edit/field/code';
import { evaluateTemplate, heldDateValues } from '../../src/edit/field/evaluate';
import { fieldTemplate, updateEntityFields } from '../../src/edit/field/store';
import { EditSession } from '../../src/edit/session';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { emptyDrawingProps } from '../../src/io/dwgprops';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { type Harness, type Input, makeHarness } from '../cmds2/harness';
import { fieldFixture } from '../dxf/field.fixture';
import { FakePicker } from '../direct/fakes';
import { arc, circle, line, lw } from '../edit/make';
import { makeApp, settle } from '../polish/real-app';
import { addBlock, insert } from '../util2/helpers';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const NOW = new Date(2026, 11, 22, 9, 5);
const value = (doc: CadDocument, code: string) => evaluateTemplate(code, { doc, fileName: 't.dwg', fileSize: 0, now: NOW }).text;
const list = (doc: CadDocument, e: Entity, k: string) =>
  entityProperties(doc, e, unitSettings(doc))
    .flatMap((g) => g.rows)
    .find((r) => r.k === k)?.v;
/** 단위 변수를 바꾼 도면과 객체 */
function units(header: Record<string, number>, ...es: Entity[]) {
  const h = makeHarness((doc) => {
    doc.header.set('$INSUNITS', 0);
    for (const [k, v] of Object.entries(header)) doc.header.set(k, v);
  });
  return { h, doc: h.doc, es: es.map((e) => h.add({ ...e, handle: '' } as Entity)) };
}
const prop = (e: Entity, name: string, fmt = '') => objectField(e.handle, name, fmt);

describe('필드의 단위(LIST와 같은 값)', () => {
  it('건축 단위 도면: 길이 100.5는 8\'-4 1/2", 형식을 주면 그 형식 — 십진(%lu2)은 전과 같다', () => {
    const { doc, es } = units({ $LUNITS: 4, $LUPREC: 1 }, line(0, 0, 100.5, 0));
    expect(list(doc, es[0]!, '길이')).toBe('8\'-4 1/2"');
    expect(value(doc, prop(es[0]!, 'Length', '%lu6'))).toBe('8\'-4 1/2"');
    expect(value(doc, prop(es[0]!, 'Length'))).toBe('8\'-4 1/2"');
    expect(value(doc, prop(es[0]!, 'Length', '%lu3%pr2'))).toBe('8\'-4.50"');
    expect(value(doc, prop(es[0]!, 'Length', '%lu5%pr1'))).toBe('100 1/2');
    expect(value(doc, prop(es[0]!, 'Length', '%lu1%pr2'))).toBe('1.01E+02');
    expect(value(doc, prop(es[0]!, 'Length', '%lu2%pr2'))).toBe('100.50');
  });
  it('면적은 어느 단위에서도 소수(LIST의 면적 줄과 같다)', () => {
    const { doc, es } = units({ $LUNITS: 2, $LUPREC: 2 }, circle(0, 0, 10));
    expect(value(doc, prop(es[0]!, 'Area', '%lu6%pr2'))).toBe('314.16');
    doc.header.set('$LUNITS', 5);
    expect(value(doc, prop(es[0]!, 'Area', '%lu6%pr2'))).toBe('314.16');
  });
  it('각도: 도/분/초 도면은 30d0\'0", 그라디안·라디안·측량 단위도 LIST와 같고, 호의 사이각은 방위로 쓰지 않는다', () => {
    const { doc, es } = units({ $AUNITS: 1, $AUPREC: 4 }, line(0, 0, Math.sqrt(3), 1), arc(0, 0, 10, 0, 90), line(0, 0, 10, -10));
    for (const au of [0, 1, 2, 3, 4]) {
      doc.header.set('$AUNITS', au);
      expect(value(doc, prop(es[0]!, 'Angle', '%au5%pr4')), `AUNITS ${au}`).toBe(list(doc, es[0]!, '각도'));
      expect(value(doc, prop(es[2]!, 'Angle', '%au5%pr4')), `AUNITS ${au}`).toBe(list(doc, es[2]!, '각도'));
    }
    expect(value(doc, prop(es[0]!, 'Angle', '%au1%pr4'))).toBe('30d0\'0"');
    expect(value(doc, prop(es[0]!, 'Angle', '%au2%pr2'))).toBe('33.33g');
    expect(value(doc, prop(es[1]!, 'Angle', '%au4%pr0'))).toBe('90d');
    // 아래로 45° 기운 선: 전에는 −45°
    expect(value(doc, prop(es[2]!, 'Angle', '%au0%pr0'))).toBe('315°');
  });
  it('소수점·천 단위 글자와 0 빼기(%ds·%th·%zs)', () => {
    const { doc, es } = units({}, line(0, 0, 12345.5, 0), line(0, 0, 0.25, 0));
    expect(value(doc, prop(es[0]!, 'Length', '%lu2%pr2%ds44%th46'))).toBe('12.345,50');
    expect(value(doc, prop(es[0]!, 'Length', '%lu2%pr2%th44%zs8'))).toBe('12,345.5');
    expect(value(doc, prop(es[1]!, 'Length', '%lu2%pr4%zs12'))).toBe('.25');
    expect(value(doc, prop(es[1]!, 'Length', '%lu2%pr2%ct8[1000]%ps[L=, mm]'))).toBe('L=250.00 mm');
  });
});

describe('필드의 값', () => {
  it('DWGPROPS에 적은 제목·작성자·수정 번호·사용자 정의 값(전에는 「----」), 저장하고 다시 열어도', () => {
    const doc = createNewDocument('metric');
    const s = new EditSession(doc, () => {});
    const ops = drawingPropsOps(doc, { ...emptyDrawingProps(), title: '1층 평면도', author: '홍길동', revisionNumber: '3', custom: [['공사명', '신축']] }, () => s.newHandle());
    s.commit({ label: 'DWGPROPS', ops });
    const all = (d: CadDocument) => ['Title', 'Author', 'RevisionNumber', 'CustomDP.공사명', 'Subject'].map((k) => value(d, varField(k, '')));
    const want = ['1층 평면도', '홍길동', '3', '신축', '----'];
    expect(all(doc)).toEqual(want);
    expect(all(readDwg(writeDwg(doc, { version: 'AC1032' }).data))).toEqual(want);
    expect(all(readDxf(writeDxf(doc, { version: 'AC1032' }).data))).toEqual(want);
  });
  it('여러 줄 문자의 내용은 서식 코드를 뺀 글, 동적 블록의 이름은 정의 이름', () => {
    const { doc, es } = units({}, { ...line(0, 0, 1, 1), type: 'MTEXT', insert: { x: 1, y: 2, z: 0 }, height: 2.5, width: 0, attachment: 1, text: '{\\fArial|b1;펌프}\\P2대', style: 'Standard', rotation: 0 } as unknown as Entity);
    expect(value(doc, prop(es[0]!, 'Contents'))).toBe('펌프 2대');
    dynamic(doc, '*U7', '문');
    doc.entityIndex.set('F00', insert('F00', '*U7', 0, 0));
    expect(value(doc, objectField('F00', 'Name', ''))).toBe('문');
    expect(value(doc, objectField('F00', 'EffectiveName', ''))).toBe('문');
  });
  it('좌표(중심·끝점)와 해치 면적', () => {
    const square = { paths: [{ flags: 3, polyline: { closed: true, verts: new Float64Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0]) } }] };
    const { doc, es } = units({}, circle(12.5, 20, 3), arc(0, 0, 10, 0, 90), { ...hatchBase, ...square } as unknown as HatchEntity);
    expect(value(doc, prop(es[0]!, 'Center', '%lu2%pt3%pr2'))).toBe('12.50, 20.00');
    expect(value(doc, prop(es[0]!, 'Center', '%lu2%pt2%pr1'))).toBe('20.0');
    expect(value(doc, prop(es[1]!, 'EndPoint', '%lu2%pr0'))).toBe('0, 10, 0');
    expect(value(doc, prop(es[2]!, 'Area', '%lu2%pr2'))).toBe('100.00');
  });
  it('날짜 바로 뒤에 다른 필드가 붙은 글: 저장·재생성이 날짜를 지우지 않는다', () => {
    const t = `${varField('Date', 'yyyy-MM-dd')}${varField('Filename', '%fn2')}`;
    expect(heldDateValues(t, '2026-01-02평면')).toBeNull();
    expect([...heldDateValues(`${varField('Date', 'yyyy-MM-dd')} / ${varField('Filename', '%fn2')}`, '2026-01-02 / 평면')!]).toEqual([[0, '2026-01-02']]);
  });
});

const hatchBase = { ...line(0, 0, 1, 1), type: 'HATCH', solid: true, patternName: 'SOLID', associative: false, hatchStyle: 0, patternType: 1, patternAngle: 0, patternScale: 1, patternDouble: false, patternLines: [], seeds: [], elevation: { x: 0, y: 0, z: 0 } };

function dynamic(doc: CadDocument, anon: string, name: string) {
  doc.blockRecords.set(tableKey(anon), { name: anon, handle: '1F0', xdata: [{ app: 'AcDbDynamicBlockTrueName', items: [{ code: 1000, value: name }] }] } as never);
}

describe('AutoCAD가 만든 필드(ACAD_FIELD)와 UPDATEFIELD', () => {
  const ctx = (doc: CadDocument) => ({ doc, fileName: 't.dwg', fileSize: 0, now: NOW });
  const areaObj = (f: ReturnType<typeof fieldFixture>) => (f.doc.objects.get(f.handles.area) as GenericObject & { field: FieldObject }).field;
  const grow = (f: ReturnType<typeof fieldFixture>, r: number) => ((f.doc.entityIndex.get(f.circle.handle) as { radius: number }).radius = r);

  it('객체를 고친 뒤 값이 바뀌고(전에는 필드 0개), 저장하고 다시 열어 또 고쳐도 바뀐다. 자동 갱신은 건드리지 않는다', () => {
    const f = fieldFixture();
    grow(f, 20);
    expect(updateEntityFields(f.mtext, ctx(f.doc), { auto: true }).changed).toBe(false);
    const r = updateEntityFields(f.mtext, ctx(f.doc));
    expect([r.fields, r.kept, r.entity.text]).toEqual([2, 0, '2026-12-22 날짜 1256.6371']);
    expect(fieldTemplate(r.entity)).toBe(f.template);
    f.doc.blocks.get(MODEL_SPACE)!.entities.splice(f.doc.blocks.get(MODEL_SPACE)!.entities.indexOf(f.mtext), 1, r.entity);
    const back = readDwg(writeDwg(f.doc, { version: 'AC1032' }).data);
    const m = back.entityIndex.get(f.mtext.handle) as MTextEntity;
    (back.entityIndex.get(f.circle.handle) as { radius: number }).radius = 10;
    expect(updateEntityFields(m, ctx(back)).entity.text).toBe('2026-12-22 날짜 314.1593');
  });
  it('객체를 지우면 그 필드만 「####」, 판 번호가 붙은 코드와 「,1」 인자도 읽는다', () => {
    const f = fieldFixture();
    areaObj(f).code = '\\AcObjProp.16.2 Object(%<\\_ObjIdx 0>%,1).Area \\f "%lu2%pr1"';
    grow(f, 20);
    expect(updateEntityFields(f.mtext, ctx(f.doc)).entity.text).toBe('2026-12-22 날짜 1256.6');
    f.doc.entityIndex.delete(f.circle.handle);
    expect(updateEntityFields(f.mtext, ctx(f.doc)).entity.text).toBe('2026-12-22 날짜 ####');
  });
  it('셈하지 못하는 필드는 「####」로 덮지 않고 그대로 두며, 손으로 고친 글도 덮지 않는다', () => {
    const f = fieldFixture();
    areaObj(f).code = '\\AcSm.16.2 SheetSet.Name';
    const r = updateEntityFields(f.mtext, ctx(f.doc));
    expect([r.fields, r.kept, r.entity.text]).toEqual([2, 1, '2026-12-22 날짜 314.16']);
    const edited = { ...f.mtext, text: '확정: 300' };
    const e = updateEntityFields(edited, ctx(f.doc));
    expect([e.fields, e.kept, e.changed, e.entity.text]).toEqual([2, 2, false, '확정: 300']);
  });
  it('UPDATEFIELD가 찾은 수·고친 수·그대로 둔 수를 말한다', async () => {
    const f = fieldFixture();
    areaObj(f).code = '\\AcSm.16.2 SheetSet.Name';
    const h = makeHarness();
    registerFieldCommands(h.app);
    Object.assign(h.st, { doc: f.doc });
    h.st.session = new EditSession(f.doc, () => {});
    await h.run('UPDATEFIELD', [{ sel: [f.mtext.handle] }]);
    expect(h.printed).toEqual(['2개의 필드를 찾았습니다.', '이 앱이 셈하지 못하는 필드 1개는 지금 값을 그대로 두었습니다.', '1개의 필드를 업데이트했습니다.']);
  });
});

/** BOLT가 PLATE 안에 둘, PLATE 참조 둘 · BOLT 참조 하나 · 3개짜리 배열(*U5) · 2 × 3 다중 삽입 하나 · 동결층의 BOLT 하나 */
function blocks(): Harness {
  const h = makeHarness();
  const nh = () => h.st.session.newHandle();
  const { doc } = h;
  addBlock(doc, nh, 'BOLT', [circle(0, 0, 1)].map((e) => ({ ...e, handle: nh() })) as Entity[]);
  addBlock(doc, nh, 'PLATE', [{ ...line(0, 0, 10, 0), handle: nh() } as Entity, insert(nh(), 'BOLT', 1, 1), insert(nh(), 'BOLT', 9, 1)]);
  addBlock(doc, nh, '*U5', [0, 10, 20].map((x) => insert(nh(), 'BOLT', x, 0)));
  doc.layers.set(tableKey('숨김'), { ...doc.layers.get('0')!, name: '숨김', handle: nh(), frozen: true });
  h.add(insert('', 'PLATE', 0, 0));
  h.add(insert('', 'PLATE', 50, 0));
  h.add(insert('', 'BOLT', 100, 0));
  h.add(insert('', '*U5', 0, 100));
  h.add(insert('', 'BOLT', 0, 200, { rowCount: 2, columnCount: 3, rowSpacing: 5, columnSpacing: 5 }));
  h.add(insert('', 'BOLT', 0, 300, { layer: '숨김' }));
  registerUtil2BlockCommands(h.app);
  registerCountCommands(h.app);
  registerDataExtractCommands(h.app);
  return h;
}
const primary = async (label?: string) => {
  await vi.waitFor(() => expect(document.querySelector('.dialog footer button')).not.toBeNull());
  const bs = [...document.querySelectorAll<HTMLButtonElement>('.dialog footer button')];
  (label ? bs.find((b) => b.textContent === label)! : bs.find((b) => b.classList.contains('primary'))!).click();
};

describe('블록 세기와 데이터 추출', () => {
  it('BCOUNT는 고른 참조만 세고 그렇게 말한다(블록·배열 안은 세지 않음 — Autodesk 도움말)', async () => {
    const h = blocks();
    await h.run('BCOUNT', ['']);
    const t = h.printed.join('\n');
    expect(t).toContain('중첩 제외');
    expect(h.printed.filter((l) => /^(BOLT|PLATE|\*U)/.test(l)).map((l) => l.replace(/\s+/g, ' ').trim())).toEqual(['BOLT 3', 'PLATE 2']);
    expect(t).toContain('다중 삽입(MINSERT) 1개는 배열 칸마다가 아니라 하나씩 셌습니다.');
  });
  it('COUNT는 블록·배열 안까지: BOLT = 2 × 2 + 1 + 3 + 6 = 14(전에는 8), 동결층은 빼고 그 수를 말한다', async () => {
    const h = blocks();
    let rows: string[][] = [];
    const run = h.run('COUNT', []);
    await vi.waitFor(() => expect(document.querySelector('.count-table')).not.toBeNull());
    rows = [...document.querySelectorAll('.count-table tbody tr')].map((r) => [...r.children].map((c) => c.textContent!));
    await primary();
    await run;
    expect(rows).toEqual([
      ['BOLT', '14'],
      ['PLATE', '2'],
    ]);
    expect(h.printed).toEqual(['꺼지거나 동결된 도면층에 있거나 숨긴 객체 1개는 뺐습니다.', '블록 2종, 참조 16개(지금 공간 전체, 중첩 포함).']);
  });
  const extract = async (h: Harness, tick: Record<string, boolean>, kind = 'blocks') => {
    const run = h.run('DATAEXTRACTION', ['0,0']);
    await vi.waitFor(() => expect(document.querySelector('.dialog input[aria-label="같은 행 결합(개수 열)"]')).not.toBeNull());
    (document.querySelector('.dialog select[aria-label="객체"]') as HTMLSelectElement).value = kind;
    for (const [k, v] of Object.entries(tick)) (document.querySelector(`.dialog input[aria-label="${k}"]`) as HTMLInputElement).checked = v;
    await primary();
    await run;
    const t = h.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'ACAD_TABLE') as unknown as { data?: { cells: { text: string }[] }; cells?: { text: string }[] };
    return (t.data?.cells ?? t.cells ?? []).map((c) => c.text).filter(Boolean);
  };
  it('DATAEXTRACTION은 블록·배열 안의 참조까지(기본), 익명 배열 이름은 행이 되지 않고, 뺀 것과 하나로 센 것을 말한다', async () => {
    const h = blocks();
    // BOLT = PLATE 둘 안의 4 + 하나 + 배열 3 + 다중 삽입 하나 = 9
    expect(await extract(h, {})).toEqual(['데이터 추출', '개수', '이름', '9', 'BOLT', '2', 'PLATE']);
    expect(h.printed).toContain('꺼지거나 동결된 도면층에 있거나 숨긴 객체 1개는 뺐습니다.');
    expect(h.printed).toContain('다중 삽입(MINSERT) 1개는 배열 칸마다가 아니라 하나씩 셌습니다.');
  });
  it('「블록·배열 안의 객체도」를 끄면 맨 위 참조만, 모든 객체 종류면 블록 안의 선·원도', async () => {
    expect(await extract(blocks(), { '블록·배열 안의 객체도 추출': false })).toEqual(['데이터 추출', '개수', '이름', '2', 'BOLT', '2', 'PLATE']);
    document.body.replaceChildren();
    const all = await extract(blocks(), {}, 'all');
    expect(all.join('|')).toContain('2|선');
    expect(all.join('|')).toContain('9|원');
  });
});

describe('필드 상자에서 손가락으로 객체 고르기', () => {
  it('뒤따르는 click이 지나간 뒤에 상자가 다시 보이고(전에는 그 click이 필드 목록에 떨어졌다) 초점은 특성 칸', async () => {
    const h = makeApp();
    registerFieldCommands(h.app);
    const picker = new FakePicker(h.doc);
    Object.assign(h.app, { picker: () => picker, pickerFor: () => picker });
    const e = { ...circle(10, 10, 5), handle: h.st.session.newHandle() } as Entity;
    h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
    void h.app.run('FIELD');
    await vi.waitFor(() => expect(document.querySelector('.dialog select[aria-label="필드 이름"]')).not.toBeNull());
    const back = document.querySelector('.dialog')!.parentElement as HTMLElement;
    const get = (k: string) => document.querySelector(`.dialog select[aria-label="${k}"]`) as HTMLSelectElement;
    get('필드 이름').value = 'Object';
    get('필드 이름').dispatchEvent(new Event('change'));
    [...document.querySelectorAll<HTMLButtonElement>('.dialog button')].find((b) => b.textContent === '객체 선택')!.click();
    await settle();
    window.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType: 'touch' }));
    picker.pick = () => e.handle;
    const at = { x: 15, y: 10 };
    const ev = { pointerType: 'touch', shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0 } as PointerEvent;
    h.view.events.move!(at, at, ev);
    h.view.events.click!(at, at, ev);
    await settle();
    expect(back.style.display).toBe('none');
    window.dispatchEvent(new Event('click'));
    await vi.waitFor(() => expect(back.style.display).toBe(''));
    expect([...get('특성').options].map((o) => o.value)).toEqual(['Area', 'Length', 'Circumference', 'Radius', 'Diameter', 'Center', 'Layer', 'Linetype']);
    expect(document.activeElement).toBe(get('특성'));
    // 글에는 단위·정밀도 칸이 없고, 좌표에는 성분 칸이 나온다
    const shown = (k: string) => get(k).closest('label')!.style.display !== 'none';
    for (const [v, want] of [['Area', [true, true, false]], ['Layer', [false, false, false]], ['Center', [true, true, true]]] as const) {
      get('특성').value = v;
      get('특성').dispatchEvent(new Event('change'));
      expect([shown('형식'), shown('정밀도'), shown('좌표')], v).toEqual(want);
    }
    expect(document.querySelector('.dialog')!.textContent).toContain('10.00, 10.00');
  });
});

describe('추출 표·개수 표의 열 폭', () => {
  it('그 글꼴로 잰 폭보다 좁지 않다(전에는 어림뿐이라 단선 글꼴의 글이 옆 칸을 덮었다)', async () => {
    const h = blocks();
    // 글자마다 높이와 같은 폭인 글꼴(romans 꼴)
    (h.app as unknown as { text: unknown }).text = { layoutMText: (p: { text: string; height: number }) => ({ minX: 0, maxX: p.text.length * p.height, minY: 0, maxY: p.height }) };
    addBlock(h.doc, () => h.st.session.newHandle(), 'LONG BOLT NAME', []);
    h.add(insert('', 'LONG BOLT NAME', 0, 0));
    await h.run('COUNTTABLE', ['', '0,0']);
    const t = h.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'ACAD_TABLE') as unknown as { columnWidths: number[] };
    const { height, margin } = await import('../../src/edit/table/style').then((m) => ({ height: m.defaultTableStyle(true).cells.data.height, margin: m.defaultTableStyle(true).hMargin }));
    expect(t.columnWidths[0]! - 2 * margin).toBeGreaterThanOrEqual('LONG BOLT NAME'.length * height);
  });
});

describe('스냅 회전 각도와 기운 선', () => {
  const run = async (cmd: string, e: Entity, inputs: (h: string) => Input[], snap?: number) => {
    const { h, doc, es } = units({}, e);
    if (snap !== undefined) doc.vports.push({ ...createNewDocument('metric').vports[0]!, snapAngle: snap } as (typeof doc.vports)[number]);
    registerModify2Commands(h.app);
    registerDashArrayCommand(h.app);
    await h.run(cmd, inputs(es[0]!.handle));
    return doc.blocks.get(MODEL_SPACE)!.entities.filter((x) => x !== es[0]);
  };
  const xy = (es: Entity[]) => es.map((e) => (e as { position: Vec3 }).position).map((p) => [+p.x.toFixed(4) + 0, +p.y.toFixed(4) + 0]);

  it('DIVIDE·MEASURE의 원은 중심에서 본 스냅 회전 각도에서 시작한다(Autodesk MEASURE 도움말)', async () => {
    expect(xy(await run('DIVIDE', circle(0, 0, 10), (h) => [{ pick: h, at: [10, 0] }, '4']))).toEqual([[10, 0], [0, 10], [-10, 0], [0, -10]]);
    expect(xy(await run('DIVIDE', circle(0, 0, 10), (h) => [{ pick: h, at: [10, 0] }, '4'], Math.PI / 4))[0]).toEqual([7.0711, 7.0711]);
    // 둘레의 1/4마다: 90°에서 시작하면 180°·270°·0°
    expect(xy(await run('MEASURE', circle(0, 0, 10), (h) => [{ pick: h, at: [10, 0] }, String(5 * Math.PI)], Math.PI / 2))).toEqual([[-10, 0], [0, -10], [10, 0]]);
    // 폴리선은 그대로 첫 정점
    expect(xy(await run('DIVIDE', lw([[0, 0], [10, 0], [10, 10], [0, 10]], true), (h) => [{ pick: h, at: [5, 0] }, '4'], Math.PI / 4))[0]).toEqual([0, 0]);
  });
  it('스냅 회전 각도가 DXF·DWG로 저장하고 다시 열어도 남는다(전에는 0이 되었다)', () => {
    const doc = createNewDocument('metric');
    const active = (d: CadDocument) => d.vports.find((v) => /^\*active$/i.test(v.name))! as { snapAngle?: number };
    active(doc).snapAngle = Math.PI / 6;
    for (const v of ['AC1015', 'AC1032'] as const) {
      expect(active(readDxf(writeDxf(doc, { version: v }).data)).snapAngle, `DXF ${v}`).toBeCloseTo(Math.PI / 6, 9);
      expect(active(readDwg(writeDwg(doc, { version: v }).data)).snapAngle, `DWG ${v}`).toBeCloseTo(Math.PI / 6, 9);
    }
  });
  it('높이가 다른 선은 LIST에 「델타 Z」가 있고, 평면의 선은 전과 같다', () => {
    const { doc, es } = units({}, { ...line(0, 0, 0, 0), end: { x: 30, y: 0, z: 40 } } as Entity, line(0, 0, 30, 0));
    expect(list(doc, es[0]!, '델타 Z')).toBe('40.0000');
    expect(list(doc, es[1]!, '델타 Z')).toBeUndefined();
  });
});
