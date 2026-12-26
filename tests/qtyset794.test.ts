/** 794차: 여러 도면의 수량(QTYSET)과 도면 목록표(SHEETLIST)의 셈 — 답은 도면을 지은 표에서 손으로 낸다 */
import { describe, expect, it } from 'vitest';
import { fillWith } from '../src/app/checksetpdf';
import { type QtyFile, QtySet, cellText, droppedText, finder, formText, noteText, qtySheet, qtyTable, rowName } from '../src/app/qtyset';
import { SheetList } from '../src/app/sheetlist';
import { type CadDocument, type Entity, MODEL_SPACE, PAPER_SPACE, entityDefaults, tableKey } from '../src/core/model';
import { createNewDocument } from '../src/core/newdoc';
import { findTakeoff, readTakeoff } from '../src/edit/takeoff';

const pt = (x: number, y: number) => ({ x, y, z: 0 });
const say = (s: string): string => s;
const fill = fillWith(say);
let serial = 0xa00;

/** 도면 하나. 도면층은 「이름」, 「이름!」(동결), 「이름-」(끔) */
function drawing(insunits = 4, layers: string[] = []) {
  const doc = createNewDocument('metric');
  doc.header.set('$INSUNITS', insunits);
  for (const l of ['문', '배관', ...layers]) {
    const name = l.replace(/[!-]$/, '');
    doc.layers.set(tableKey(name), { ...doc.layers.get('0')!, name, handle: `L${name}`, frozen: l.endsWith('!'), off: l.endsWith('-') });
  }
  const full = (e: object): Entity => ({ ...entityDefaults(), layer: '0', ...e, handle: (serial++).toString(16).toUpperCase() }) as Entity;
  const add = (e: object, space = MODEL_SPACE): string => {
    const x = full(e);
    if (space !== MODEL_SPACE) x.paperSpace = true;
    doc.blocks.get(space)!.entities.push(x);
    doc.entityIndex.set(x.handle, x);
    return x.handle;
  };
  const block = (name: string, entities: object[], more: object = {}): void => void doc.blocks.set(tableKey(name), { name, handle: `B${name}`, recordHandle: `R${name}`, basePoint: pt(0, 0), flags: 0, entities: entities.map(full), ...more } as never);
  return { doc, add, block };
}
const line = (len: number, layer = '0', y = 0) => ({ type: 'LINE', start: pt(0, y), end: pt(len, y), layer });
const rect = (x: number, y: number, w: number, h: number, layer = '0') => ({ type: 'LWPOLYLINE', verts: new Float64Array([x, y, 0, x + w, y, 0, x + w, y + h, 0, x, y + h, 0]), closed: true, elevation: 0, layer, constantWidth: 0 });
const note = (text: string, x = 0, y = 0, layer = '0') => ({ type: 'TEXT', insert: pt(x, y), halign: 0, valign: 0, height: 100, text, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, layer });
let spread = 0;
const put = (block: string, more: { x?: number; y?: number; k?: number; sx?: number; rows?: number; cols?: number; layer?: string; attribs?: Record<string, string> } = {}) => ({
  type: 'INSERT', block, insert: pt(more.x ?? (spread += 5000), more.y ?? 0), scale: { x: (more.k ?? 1) * (more.sx ?? 1), y: more.k ?? 1, z: more.k ?? 1 }, rotation: 0, columnCount: more.cols ?? 1, rowCount: more.rows ?? 1, columnSpacing: 1000, rowSpacing: 1000, layer: more.layer ?? '문',
  attribs: Object.entries(more.attribs ?? {}).map(([tag, text]) => ({ ...note(text), type: 'ATTRIB', tag, attFlags: 1, handle: (serial++).toString(16) })),
});
const door = [line(900), { type: 'ARC', center: pt(0, 0), radius: 900, startAngle: 0, endAngle: Math.PI / 2 }];
const xref = (path: string) => ({ flags: 4, xrefPath: path });

/** 이름(폴더까지) → 도면. same = 앞의 몇째 파일과 바이트가 같은지 */
async function counted(docs: Record<string, CadDocument>, change: (s: QtySet) => void = () => {}, same: Record<string, number> = {}): Promise<QtySet> {
  const set = new QtySet({ cancel: () => true, takeoff: async (_: string, data: ArrayBuffer) => readTakeoff(list[new Uint8Array(data)[0]!]![1]) } as never);
  const list = Object.entries(docs);
  change(set);
  set.add(list.map(([path], i) => ({ folder: path.split('/').slice(0, -1).join('/'), name: path.split('/').at(-1)!, size: 1, arrayBuffer: async () => new Uint8Array([same[path] ?? i]).buffer })));
  await set.run();
  return set;
}
/** 줄마다 「이름: 칸, 칸 = 합계」 */
const told = (set: QtySet): string[] => set.rows.map((r) => `${rowName(r)}: ${set.columns().map((f) => cellText(r, r.cells.get(f.id), set.metres(f) !== null) || '-').join(', ')} = ${cellText(r, r.total, true)}`);
const notes = (set: QtySet): string[] => set.notes.map((n) => noteText(n, say));
const drops = (set: QtySet): string[] => droppedText(set, say).map((d) => d.text);
const named = (set: QtySet, name: string): QtyFile => set.files.find((f) => f.file.name === name)!;

describe('블록 세기(794차)', () => {
  it('뒤집은 것 · 배열 · 다중 삽입 · 블록 안의 것 · 동적 블록을 세고, 언 도면층 · 배치 · 범례의 것은 빼고 말한다', async () => {
    const a = drawing(4, ['옛것!', '꺼짐-']);
    a.block('문900', door);
    a.block('세대', [put('문900', { x: 0 }), put('문900', { x: 1000, sx: -1 }), put('문900', { x: 2000, layer: '0' })]);
    a.block('*U7', [put('문900', { x: 0 }), put('문900', { x: 3000 })]);
    a.block('*U8', door);
    a.doc.blockRecords.set('*U8', { name: '*U8', handle: 'U8', xdata: [{ app: 'AcDbDynamicBlockTrueName', items: [{ code: 1000, value: '창' }] }] } as never);
    for (const e of [put('문900'), put('문900', { sx: -1 }), put('세대'), put('세대'), put('*U7'), put('문900', { rows: 3, cols: 4 }), put('*U8'), put('문900', { layer: '옛것' }), put('세대', { layer: '꺼짐' })]) a.add(e);
    // 범례 틀 안의 기호 하나와 제목. 도면의 테두리는 범례가 아니다
    for (const e of [rect(-1e6, -1e6, 3e6, 3e6), rect(-90000, -90000, 20000, 20000), note('범 례'.replace(' ', ''), -89000, -72000), put('문900', { x: -85000, y: -80000 })]) a.add(e);
    a.add(put('문900'), PAPER_SPACE);
    const set = await counted({ 'a.dwg': a.doc });
    // 문: 2 + 세대 2 × 3 + 배열 2 + 12 + 꺼진 도면층의 세대에서 도면층 0이 아닌 문 2 = 24
    expect(told(set)).toEqual(['문900: 24 = 24', '세대: 2 = 2', '창: 1 = 1']);
    // 언 도면층의 문 1, 꺼진 도면층의 세대 1과 그 안의 도면층 0인 문 1
    expect(drops(set)).toEqual(['꺼지거나 동결된 도면층의 것: 블록 3', '배치에 그린 것: 블록 1', '범례 안의 것: 블록 1']);
    // 갈래를 바꾸면 다시 읽지 않고 다시 묶는다
    set.rules.delete('array');
    set.rules.delete('nested');
    for (const r of ['hidden', 'paper', 'legend'] as const) set.rules.add(r);
    set.gather();
    expect(told(set)).toEqual(['문900: 5 = 5', '세대: 3 = 3', '창: 1 = 1']);
    expect(drops(set)).toEqual(['배열과 다중 삽입의 것: 블록 14', '블록 안의 블록과 문자: 블록 9']);
  });

  it('속성 값마다 나누고, 이름이 같아도 모양이나 크기가 다르면 말하거나 나눈다', async () => {
    const [a, b] = [drawing(), drawing(6)];
    a.block('DOOR', door);
    for (const t of ['방화문', '방화문', '일반문 ']) a.add(put('DOOR', { attribs: { TYPE: t, NO: String(spread) } }));
    a.add(put('DOOR', { k: 2, attribs: { TYPE: '방화문' } }));
    // m로 그린 같은 문과, 이름만 같은 네모
    b.block('door', [line(0.9), { ...door[1]!, radius: 0.9 }]);
    b.add(put('door', { attribs: { TYPE: '방화문' } }));
    const c = drawing();
    c.block('Door', [rect(0, 0, 900, 50)]);
    c.add(put('Door'));
    const set = await counted({ 'a.dwg': a.doc, 'b.dwg': b.doc, 'c.dwg': c.doc });
    expect([told(set), formText(set.rows[0]!, fill)]).toEqual([['DOOR: 4, 1, 1 = 6'], '모양 2가지 · 크기 3가지']);
    expect(set.tags()).toEqual([{ tag: 'NO', values: 3 }, { tag: 'TYPE', values: 2 }]);
    set.split.add('TYPE');
    set.gather();
    expect(told(set)).toEqual(['Door: -, -, 1 = 1', 'DOOR · TYPE=방화문: 3, 1, - = 4', 'DOOR · TYPE=일반문: 1, -, - = 1']);
    set.split.clear();
    set.apart = true;
    set.gather();
    expect(told(set)).toEqual(['DOOR: 3, 1, - = 4', 'DOOR: 1, -, - = 1', 'Door: -, -, 1 = 1']);
    set.apart = false;
    set.rules.delete('scaled');
    set.gather();
    expect([told(set), drops(set)]).toEqual([['DOOR: 3, 1, 1 = 5'], ['크기가 다른 블록: 블록 1']]);
  });

  it('도면에서 그 자리의 객체를 셀 때와 같은 규칙으로 찾는다', async () => {
    const a = drawing(4, ['옛것!']);
    a.block('문900', door);
    a.block('세대', [put('문900', { x: 0 })]);
    const [one, unit] = [a.add(put('문900')), a.add(put('세대'))];
    a.add(put('문900', { layer: '옛것' }));
    const pipe = a.add(line(3000, '배관'));
    const mark = a.add(note('SD-1'));
    a.add(note('SD-10'));
    const base = drawing();
    base.block('등', door);
    base.add(put('등'));
    a.block('밑그림', [], xref('../기준/base.dwg'));
    const ref = a.add(put('밑그림'));
    const set = await counted({ 'a.dwg': a.doc, 'base.dwg': base.doc }, (s) => {
      for (const w of ['line', 'text'] as const) s.what.add(w);
      s.words = 'sd-1';
      s.xref = 'placed';
    });
    const at = (name: string): string[] => findTakeoff(a.doc, set.sought(set.rows.find((r) => r.name === name)!, named(set, 'a.dwg'))).flatMap((x) => x.handles);
    expect([at('문900'), at('배관'), at('sd-1'), at('등')]).toEqual([[one, unit], [pipe], [mark], [ref]]);
  });
});

describe('외부 참조(794차)', () => {
  /** 문이 둘인 밑그림을 전기와 소방 도면이 깔고, 전체 도면이 세 번 놓는다 */
  const three = () => {
    const base = drawing();
    base.block('문900', door);
    for (const e of [put('문900'), put('문900', { layer: '배관' }), line(2000, '배관')]) base.add(e);
    const host = (times: number, more: string[] = []) => {
      const d = drawing(4, more);
      d.block('밑', [], xref('..\\건축\\Base.dwg'));
      for (let i = 0; i < times; i++) d.add(put('밑', { k: 1 }));
      return d;
    };
    return { base, host };
  };

  it('같은 참조가 여러 도면에 걸려 있어도, 묶음마다 사본이 들어도 한 번만 센다', async () => {
    const { base, host } = three();
    const [e, f, g] = [host(1), host(1), drawing()];
    g.block('없는것', [], xref('lost.dwg'));
    g.add(put('없는것'));
    const set = await counted({ '건축/base.dwg': base.doc, '전기/base.dwg': base.doc, '전기/e.dwg': e.doc, '소방/f.dwg': f.doc, 'g.dwg': g.doc }, undefined, { '전기/base.dwg': 0 });
    expect(set.rows.map((r) => [r.name, r.total.n])).toEqual([['문900', 2]]);
    expect(notes(set)).toEqual(['똑같은 파일이 여러 번 들어 있어 하나만 셈: 전기/base.dwg', '여러 도면에 걸린 참조라 그 파일에서 한 번만 셈: 건축/base.dwg ← 소방/f.dwg, 전기/e.dwg', '넣지 않아 세지 못한 외부 참조: lost.dwg ← g.dwg']);
    // 셀 것에서 뺀 참조 파일은 빠졌다고 하지 않는다
    for (const x of set.files) if (x.file.name === 'base.dwg') x.on = false;
    set.gather();
    expect([told(set), notes(set)]).toEqual([[], ['넣지 않아 세지 못한 외부 참조: lost.dwg ← g.dwg']]);
  });

  it('놓인 수만큼 셀 때는 가장 많이 놓인 도면에서만 세고, 바깥 도면에서 동결한 참조의 도면층은 뺀다', async () => {
    const { base, host } = three();
    const all = host(3, ['밑|배관!']);
    const back = host(1);
    const set = await counted({ 'base.dwg': base.doc, 'e.dwg': back.doc, 'z.dwg': all.doc }, (s) => {
      s.xref = 'placed';
      s.what.add('line');
    });
    expect(set.columns().map((f) => f.file.name)).toEqual(['e.dwg', 'z.dwg']);
    // 배관 도면층의 문과 선은 얼어 있다. 문의 선 0.9 m와 호는 참조 도면의 도면층 문에 있다
    expect(told(set)).toEqual(['문900: -, 3 = 3', `문: -, ${(3 * 0.9 * (1 + Math.PI / 2)).toFixed(2)} = ${(3 * 0.9 * (1 + Math.PI / 2)).toFixed(2)}`]);
    expect(drops(set)).toEqual(['꺼지거나 동결된 도면층의 것: 블록 3 · 선 9']);
    expect(notes(set)).toEqual(['여러 도면에 걸린 참조라 가장 많이 놓인 도면에서만 셈: base.dwg → z.dwg']);
  });

  it('참조 안의 참조는 곱해 세고, 덧씌운 참조는 안쪽에서 보이지 않으며, 서로를 참조해도 멈춘다', async () => {
    const lamp = drawing();
    lamp.block('등', door);
    lamp.add(put('등'));
    const middle = (back: boolean): CadDocument => {
      const mid = drawing();
      mid.block('등판', [], xref('lamp.dwg'));
      mid.block('덧', [], { flags: 12, xrefPath: 'over.dwg' });
      mid.block('되돌이', [], xref('top.dwg'));
      for (const e of [put('등판'), put('등판', { rows: 2 }), put('덧'), ...(back ? [put('되돌이')] : [])]) mid.add(e);
      return mid.doc;
    };
    const over = drawing();
    over.block('등', door);
    over.add(put('등'));
    const top = drawing();
    top.block('중', [], xref('mid.dwg'));
    for (const e of [put('중'), put('중', { k: 2 })]) top.add(e);
    const set = await counted({ 'lamp.dwg': lamp.doc, 'mid.dwg': middle(true), 'over.dwg': over.doc, 'top.dwg': top.doc }, (s) => void (s.xref = 'placed'));
    // 서로를 참조하는 mid와 top 가운데 앞의 것이 바깥이 된다: 등 3, 덧씌운 것 1. top은 mid 안에 한 번
    expect(set.rows.map((r) => r.total.n)).toEqual([4]);
    const plain = await counted({ 'lamp.dwg': lamp.doc, 'mid.dwg': middle(false), 'over.dwg': over.doc, 'top.dwg': top.doc }, (s) => void (s.xref = 'placed'));
    // top에 mid가 둘, mid마다 등이 셋. 덧씌운 것은 top에서 보이지 않아 제 칸에서 센다
    expect(told(plain)).toEqual(['등: 1, 6 = 7']);
    expect(plain.columns().map((f) => f.file.name)).toEqual(['over.dwg', 'top.dwg']);
  });

  it('결합한 참조의 이름은 앞머리를 떼어 묶고, 여러 도면에 결합했으면 말한다', async () => {
    const bound = () => {
      const d = drawing(4, ['평면$0$벽']);
      d.block('평면$0$문900', door);
      d.add(put('평면$0$문900', { layer: '평면$0$벽' }));
      return d.doc;
    };
    const set = await counted({ 'a.dwg': bound(), 'b.dwg': bound() });
    expect([told(set), notes(set)]).toEqual([['문900: 1, 1 = 2'], ['여러 도면에 결합된 참조라 두 번 셌을 수 있음: 평면 ← a.dwg, b.dwg']]);
  });
});

describe('길이 · 넓이 · 문자(794차)', () => {
  it('단위와 배율이 다른 도면을 m로 맞추고, 단위를 모르는 도면은 합하지 않는다', async () => {
    const [mm, m, none] = [drawing(4), drawing(6), drawing(0)];
    for (const [d, k] of [[mm, 1000], [m, 1], [none, 1000]] as const) for (const e of [line(5 * k, '배관'), rect(0, 100 * k, 3 * k, 2 * k, '배관')]) d.add(e);
    mm.add({ type: 'CIRCLE', center: pt(0, 0), radius: 1000, layer: '배관' });
    // 같은 자리에 두 번 그린 선
    m.add(line(5, '배관'));
    const set = await counted({ 'a.dwg': mm.doc, 'b.dwg': m.doc, 'c.dwg': none.doc }, (s) => {
      s.what.clear();
      for (const w of ['line', 'closed'] as const) s.what.add(w);
    });
    const [ring, disc] = [2 * Math.PI, Math.PI];
    expect(told(set)).toEqual([`배관: ${(15 + ring).toFixed(2)}, 20.00, 15000.00? = ${(35 + ring).toFixed(2)}`, `배관: ${(6 + disc).toFixed(2)}, 6.00, 6000000.00? = ${(12 + disc).toFixed(2)}`]);
    expect(notes(set)).toEqual(['단위를 몰라 길이와 넓이를 합계에 넣지 않은 도면. 단위를 고르십시오: c.dwg', '같은 자리에 두 번 그린 것이 있어 값에 두 번 들었음: b.dwg (선 1)']);
    // 단위를 고르고, 1/100로 줄여 그린 도면이라고 한다
    named(set, 'c.dwg').unit = 4;
    named(set, 'b.dwg').scale = 100;
    set.gather();
    expect(told(set).map((s) => s.split(': ')[1])).toEqual([`${(15 + ring).toFixed(2)}, 2000.00, 15.00 = ${(2030 + ring).toFixed(2)}`, `${(6 + disc).toFixed(2)}, 60000.00, 6.00 = ${(60012 + disc).toFixed(2)}`]);
  });

  it('찾는 글은 낱말째 보아 SD-1이 SD-10이나 SD-1-A를 세지 않고, 블록 안의 글과 0개인 글도 말한다', async () => {
    const hits = (w: string, whole: boolean, ...l: string[]): string[] => l.filter((t) => finder(w, whole)(t.toUpperCase()));
    expect(hits('SD-1', true, 'SD-1', '(SD-1)', '문 SD-1 방화', 'SD-10', 'ASD-1', 'SD-1-A', 'B-SD-1', 'SD-1, SD-2')).toEqual(['SD-1', '(SD-1)', '문 SD-1 방화', 'SD-1, SD-2']);
    expect([hits('SD-*', true, 'SD-1', 'SD-1-A', 'SDX'), hits('SD-?', true, 'SD-1', 'SD-10'), hits('문', false, '방화문', '창')]).toEqual([['SD-1', 'SD-1-A'], ['SD-1'], ['방화문']]);
    const a = drawing();
    a.block('표식', [note('SD-1')]);
    for (const e of [note('SD-1'), note('ＳＤ-1 방화'), note('SD-10'), put('표식'), put('표식')]) a.add(e);
    const set = await counted({ 'a.dwg': a.doc }, (s) => {
      s.what.clear();
      s.what.add('text');
      s.words = 'sd-1, SD-9\nSD-1';
    });
    expect(told(set)).toEqual(['sd-1: 4 = 4', 'SD-9: - = ']);
  });

  it('이름으로 거르고, CSV와 도면에 넣을 표로 낸다', async () => {
    const a = drawing();
    for (const n of ['SD900', 'SD800', '창']) a.block(n, door);
    for (const n of ['SD900', 'SD900', 'SD800', '창']) a.add(put(n));
    const set = await counted({ 'x/a.dwg': a.doc }, (s) => void (s.filter = 'sd*'));
    expect(qtyTable(set, say)).toEqual([['수량표', '', '', ''], ['구분', '이름', 'a', '합계'], ['블록', 'SD800', '1', '1'], ['블록', 'SD900', '2', '2']]);
    expect(qtySheet(set, say, fill)).toEqual({ columns: ['구분', '이름', '단위', 'x/a.dwg', '합계', '비고'], rows: [['블록', 'SD800', '', '1', '1', ''], ['블록', 'SD900', '', '2', '2', '']] });
  });
});

it('세는 규칙을 파일의 글로 주고받는다: 목록을 비워도 남고, 모르는 칸과 뒤에 생긴 갈래는 처음 값이며, 이 앱이 낸 것이 아니면 따르지 않는다(799차)', async () => {
  const set = new QtySet({ cancel: () => true } as never);
  const first = set.setup();
  const wanted = { type: 'opencad-qtyset', version: 1, what: ['block', 'text'], rules: { hidden: true, paper: false, legend: false, array: false, nested: true, drawn: true, scaled: true }, xref: 'placed', split: ['TYPE'], apart: true, filter: 'SD*', words: '방화문', whole: false };
  expect(set.use(JSON.parse(JSON.stringify(wanted)))).toBe(true);
  set.clear();
  expect(set.setup()).toEqual(wanted);
  expect([null, [], 'x', {}, { ...wanted, type: 'x' }, { ...wanted, what: 1 }].map((v) => set.use(v))).toEqual(Array(6).fill(false));
  expect(set.setup()).toEqual(wanted);
  expect(set.use({ type: 'opencad-qtyset', what: ['block', '새 것'], rules: { array: 'x', 새갈래: true }, xref: 1, split: [1], words: 3 })).toBe(true);
  expect(set.setup()).toEqual(first);
});

it('도면 목록표: 배치마다의 표제란을 번호의 차례로 모으고, 칸은 짐작하거나 고른다(794차)', async () => {
  const sheet = (list: Record<string, string>[]) => {
    const d = drawing();
    d.block('도곽', []);
    list.forEach((attribs, i) => {
      const space = i ? `*PAPER_SPACE${i}` : PAPER_SPACE;
      if (i) {
        d.doc.blocks.set(space, { ...d.doc.blocks.get(PAPER_SPACE)!, name: space, entities: [] });
        d.doc.layouts.push({ ...d.doc.layouts.find((l) => tableKey(l.blockName) === PAPER_SPACE)!, name: `배치${i + 1}`, blockName: space, tabOrder: i + 5 });
      }
      d.add(put('도곽', { attribs }), space);
    });
    return d.doc;
  };
  const set = await counted({ 'a.dwg': sheet([{ DWG_NO: 'A-102', 'DWG TITLE': '입면도', REV: '1', DATE: '2026-12-01', SCALE: '1/100' }]), 'b.dwg': sheet([{ DWG_NO: 'A-110', 'DWG TITLE': '단면도', REV: '', DATE: '', SCALE: '1/50' }, { DWG_NO: 'A-9', 'DWG TITLE': '배치도', REV: '0', DATE: '', SCALE: '' }]), 'c.dwg': drawing().doc });
  const list = new SheetList(set);
  expect(list.table(say)).toEqual([['도면 목록표', '', '', '', ''], ['도면 번호', '도면 이름', '개정', '날짜', '축척'], ['A-9', '배치도', '0', '', ''], ['A-102', '입면도', '1', '2026-12-01', '1/100'], ['A-110', '단면도', '', '', '1/50']]);
  expect(list.sheet(say).rows.map((r) => r.slice(-2))).toEqual([['b.dwg', '배치2'], ['a.dwg', 'Layout1'], ['b.dwg', 'Layout1'], ['c.dwg', '']]);
  list.picked.set('rev', '');
  list.picked.set('name', 'SCALE');
  list.withFile = true;
  expect(list.table(say)[2]).toEqual(['A-9', '', '', '', 'b.dwg']);
});
