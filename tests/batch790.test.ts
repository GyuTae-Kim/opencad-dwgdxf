/**
 * 790차: 여러 도면을 한꺼번에 바꾸기(DWGCONVERT)의 셈 — 도면 하나의 글 바꾸기(edit/batch/apply.ts), 워커의 batch, ZIP 읽기와 나눠 묶기, 파일을 차례로 돌리기(app/batchrun.ts).
 * 바꿀 글과 답은 모두 손으로 적은 표다
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type BatchFile, BatchRun, changeSheet, dropped, gather, idlePlan, outputPaths, resultSheet, saveInto } from '../src/app/batchrun';
import { type BatchResult, EngineError } from '../src/app/engine';
import { type CadDocument, type Entity, MODEL_SPACE, entityDefaults, tableKey } from '../src/core/model';
import { createNewDocument } from '../src/core/newdoc';
import { editDrawing } from '../src/edit/batch/apply';
import { checkEdited } from '../src/edit/batch/check';
import { type DrawingEdits, changedCount } from '../src/edit/batch/job';
import { createLinearDimension } from '../src/edit/dim';
import { dimensionBlockOps } from '../src/edit/dim/blockops';
import { withFieldTemplate } from '../src/edit/field/store';
import { EditSession } from '../src/edit/session';
import { createTable, setTexts } from '../src/edit/table/model';
import { addTableOps } from '../src/edit/table/ops';
import { readTable } from '../src/edit/table/read';
import { currentTableStyle } from '../src/edit/table/style';
import { readZip } from '../src/edit/transmit/unzip';
import { buildZip, zipBlobs } from '../src/edit/transmit/zip';
import { writeDwg } from '../src/io/dwg/index';
import { readCadFile } from '../src/io/index';
import { TextEngine } from '../src/text/layout';
import type { FromWorker, ToWorker } from '../src/worker/protocol';

vi.mock('../src/app/fontstore', () => ({ loadFonts: async () => [] }));
const drawn = vi.hoisted(() => [] as unknown[]);
vi.mock('../src/convert/pdf-make', () => ({
  PdfMaker: class {
    async make(file: { name: string }, data: ArrayBuffer, target: unknown, _: unknown, edits: unknown): Promise<object> {
      drawn.push([file.name, data.byteLength, target, edits]);
      return { blob: new Blob(['%PDF']), name: file.name.replace(/dwg$/, 'pdf'), pages: 2, notes: ['알림'] };
    }
  },
}));

afterEach(() => void vi.unstubAllGlobals());

const rule = (find: string, to: string, more: object = {}) => ({ find, to, matchCase: true, wholeWord: false, ...more });
const job = (more: Partial<DrawingEdits> = {}): DrawingEdits => ({ attribs: [], finds: [], kinds: ['text', 'attrib', 'dim', 'table', 'mleader'], blocks: true, locked: false, ...more });

/** 표제란(TITLE) 하나와 갈래마다 글 하나. 글의 이름으로 다시 찾는다 */
function drawing(): { doc: CadDocument; at: Record<string, string> } {
  const doc = createNewDocument('metric');
  const session = new EditSession(doc, () => {});
  const at: Record<string, string> = {};
  const base = (type: string, layer = '0') => ({ ...entityDefaults(), type, layer, handle: session.newHandle() });
  const text = (t: string, layer?: string, type = 'TEXT') => ({ ...base(type, layer), insert: { x: 0, y: 0, z: 0 }, height: 2.5, text: t, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 });
  const mtext = (t: string) => ({ ...base('MTEXT'), insert: { x: 0, y: 0, z: 0 }, height: 2.5, width: 0, attachment: 1, drawingDirection: 1, text: t, style: 'Standard', rotation: 0, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 });
  const add = (block: string, name: string, e: object): void => {
    at[name] = (e as Entity).handle;
    session.commit({ label: 'ADD', ops: [{ kind: 'add', block, entity: e as Entity }] });
  };
  const define = (name: string, flags = 0): string => {
    const recordHandle = session.newHandle();
    session.commit({ label: 'BLOCK', ops: [{ kind: 'blockRecord', key: tableKey(name), before: null, after: { name, handle: recordHandle, flags, insertUnits: 0, explodable: true, scalable: true } }, { kind: 'blockDef', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags, entities: [], endHandle: session.newHandle() } }] });
    return tableKey(name);
  };
  doc.layers.set('LOCK', { ...doc.layers.get('0')!, name: 'LOCK', handle: session.newHandle(), locked: true });
  const title = define('TITLE');
  add(title, '블록 문자', text('ABC건축 표제란'));
  add(title, '상수', { ...text('ABC건축', '0', 'ATTDEF'), tag: 'CO', prompt: '', attFlags: 2 });
  add(title, '기본값', { ...text('ABC건축', '0', 'ATTDEF'), tag: 'NAME', prompt: '', attFlags: 0 });
  add(define('HOUSE', 4), '참조', text('ABC건축'));
  add(MODEL_SPACE, '문자', text('ABC건축 ABC건축사 %%c12'));
  add(MODEL_SPACE, '여러 줄', mtext('{\\C1;ABC}{\\H2x;건축} 도면\\P끝 ABC\\S1/2;건축'));
  add(MODEL_SPACE, '잠김', text('ABC건축', 'LOCK'));
  add(MODEL_SPACE, '필드', { ...text('ABC건축'), xdata: withFieldTemplate(undefined, '%<\\AcVar Author>%', 'ABC건축') });
  const attrib = (tag: string, t: string, attFlags = 0) => ({ ...text(t, '0', 'ATTRIB'), tag, attFlags });
  add(MODEL_SPACE, '표제란', { ...base('INSERT'), block: 'TITLE', insert: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, columns: 1, rows: 1, columnSpacing: 0, rowSpacing: 0, attribs: [attrib('NAME', 'ABC건축'), attrib('DATE', '2024-01-05'), attrib('KEY', 'ABC건축', 1)] });
  const d = createLinearDimension(doc, { x: 0, y: 0, z: 0 }, { x: 40, y: 0, z: 0 }, { x: 20, y: 10, z: 0 });
  d.text = '<> ABC건축';
  const drawn = dimensionBlockOps({ doc, session }, d, false);
  d.handle = at['치수'] = session.newHandle();
  session.commit({ label: 'DIM', ops: [...drawn, { kind: 'add', block: MODEL_SPACE, entity: d }] });
  const found = currentTableStyle(doc) as unknown as { style?: never; handle?: string };
  const style = found.style ?? (found as never);
  const cells = setTexts(createTable({ cols: 2, dataRows: 1, first: 'data', second: 'data', colWidth: 40, rowLines: 1 } as never, style), [{ r: 0, c: 0, text: 'ABC건축' }, { r: 0, c: 1, text: '{\\C3;ABC건축}' }]);
  cells.cells[1]!.lock = 1;
  const made = addTableOps(doc, () => session.newHandle(), { insert: { x: 0, y: 0, z: 0 }, rotation: 0, data: cells, style, styleHandle: found.handle, props: entityDefaults(), space: MODEL_SPACE } as never);
  session.commit({ label: 'TABLE', ops: made.ops });
  at['표'] = made.table.handle;
  return { doc, at };
}
const textOf = (doc: CadDocument, h: string): string => (doc.entityIndex.get(h) as { text?: string }).text ?? '';
const snapshot = (doc: CadDocument): string => JSON.stringify([...doc.blocks]);

describe('도면 하나의 글 바꾸기', () => {
  const engine = new TextEngine(null);
  it('보이는 글만 바꾸고 서식은 그대로 둔다. 바꾸지 않은 까닭을 말하고, 외부 참조와 속성의 기본값은 건드리지 않는다', () => {
    const { doc, at } = drawing();
    const was = snapshot(doc);
    const edits = job({ finds: [rule('ABC건축', 'XYZ{1}', { wholeWord: true })] });
    const seen = editDrawing(doc, edits, engine, true);
    expect(snapshot(doc)).toBe(was);
    const list = editDrawing(doc, edits, engine);
    expect(list).toEqual(seen);
    expect(list.map((c) => [c.place, c.kind, c.tag ?? c.cell?.c ?? '', c.before, c.after, c.n, c.why ?? ''].join('|')).sort()).toEqual(
      [
        'TITLE|text||ABC건축 표제란|XYZ{1} 표제란|1|',
        'TITLE|attrib|CO|ABC건축|XYZ{1}|1|',
        '|text||ABC건축 ABC건축사 ∅12|XYZ{1} ABC건축사 ∅12|1|',
        '|text||ABC건축 도면 끝 ABC1/2건축|XYZ{1} 도면 끝 ABC1/2건축|1|',
        '|text||ABC건축|XYZ{1}|1|locked',
        '|text||ABC건축|XYZ{1}|1|field',
        '|attrib|NAME|ABC건축|XYZ{1}|1|',
        '|dim||<> ABC건축|<> XYZ{1}|1|',
        '|table|0|ABC건축|XYZ{1}|1|',
        '|table|1|ABC건축|XYZ{1}|1|cell',
      ].sort(),
    );
    expect(changedCount(list)).toBe(7);
    expect(['문자', '여러 줄', '잠김', '필드', '참조', '기본값', '상수', '치수'].map((k) => textOf(doc, at[k]!))).toEqual(['XYZ{1} ABC건축사 %%c12', '{\\C1;XYZ\\{1\\}} 도면\\P끝 ABC\\S1/2;건축', 'ABC건축', 'ABC건축', 'ABC건축', 'ABC건축', 'XYZ{1}', '<> XYZ\\{1\\}']);
    // 치수와 표의 그림도 새 글로 다시 짓는다
    const drawn = (h: string): string => JSON.stringify(doc.blocks.get(tableKey((doc.entityIndex.get(h) as { block: string }).block))!.entities);
    expect([at['치수']!, at['표']!].map((h) => /XYZ/.test(drawn(h)))).toEqual([true, true]);
    expect(readTable(doc.entityIndex.get(at['표']!) as never, doc)!.data.cells.map((c) => c?.text ?? '').slice(0, 2)).toEqual(['XYZ\\{1\\}', '{\\C3;ABC건축}']);
  });
  it('속성 값은 블록 이름과 태그로 통째로 바꾸고, 그다음에 찾아 바꾼다. 숨긴 속성도 태그로는 바뀐다', () => {
    const { doc, at } = drawing();
    const list = editDrawing(doc, job({ attribs: [{ block: 'tit*', tag: 'date', value: '2026-01-01' }, { block: '', tag: 'KEY', value: 'K' }, { block: 'OTHER', tag: 'NAME', value: '아님' }], finds: [rule('2026', '2027')], blocks: false }), engine);
    expect(list.map((c) => `${c.block} ${c.tag} ${c.before} → ${c.after}`)).toEqual(['TITLE DATE 2024-01-05 → 2027-01-01', 'TITLE KEY ABC건축 → K']);
    expect((doc.entityIndex.get(at['표제란']!) as { attribs: { text: string }[] }).attribs.map((a) => a.text)).toEqual(['ABC건축', '2027-01-01', 'K']);
  });
  it('블록 정의 안과 잠긴 도면층은 고를 수 있다', () => {
    const all = [job({ blocks: false }), job({ locked: true })].map((e) => editDrawing(drawing().doc, { ...e, kinds: ['text'], finds: [rule('abc건축', 'X', { matchCase: false })] }, engine).map((c) => c.place + (c.why ?? '')).join(','));
    expect(all).toEqual([',,locked,field', ',,,field,TITLE']);
  });
});

describe('워커의 batch와 open', () => {
  const posted: FromWorker[] = [];
  const self = { postMessage: (m: FromWorker) => void posted.push(m) } as unknown as { onmessage(ev: { data: ToWorker }): Promise<void> };
  const send = async (m: ToWorker): Promise<FromWorker> => {
    posted.length = 0;
    await self.onmessage({ data: m });
    return posted.findLast((x) => x.type !== 'progress')!;
  };
  beforeAll(async () => {
    vi.stubGlobal('self', self);
    await import('../src/worker/engine.worker');
  });
  beforeEach(() => void vi.stubGlobal('self', self));
  it('보기는 파일을 내지 않고, 바뀐 것이 없으면 쓰지 않고, 읽은 형식 그대로 쓰면 앞의 글이 그대로 바뀐다', async () => {
    const { doc, at } = drawing();
    const file = writeDwg(doc, { version: 'AC1027' }).data;
    const bytes = () => file.slice().buffer as ArrayBuffer;
    const edits = job({ finds: [rule('ABC건축', 'XYZ')] });
    const ask = async (e: DrawingEdits | null, target: 'same' | null) => (await send({ type: 'batch', id: 1, name: 'a.dwg', data: bytes(), edits: e, target })) as Extract<FromWorker, { type: 'batched' }>;
    const [seen, idle, done] = [await ask(edits, null), await ask(job({ finds: [rule('없는 글', '')] }), 'same'), await ask(edits, 'same')];
    expect([seen.data, idle.data, idle.report.wrote, idle.report.changes]).toEqual([null, null, null, []]);
    expect(done.report).toMatchObject({ source: { format: 'dwg', version: 'AC1027' }, wrote: { format: 'dwg', version: 'AC1027' }, changes: seen.report.changes, xrefs: ['HOUSE'] });
    const back = readCadFile(new Uint8Array(done.data!), 'b.dwg');
    expect([textOf(back, at['문자']!), textOf(back, at['잠김']!)]).toEqual(['XYZ XYZ사 %%c12', 'ABC건축']);
    // PDF는 글을 바꾼 문서로 연다
    await send({ type: 'open', id: 2, name: 'a.dwg', data: bytes(), edits });
    const opened = posted.find((m) => m.type === 'document') as Extract<FromWorker, { type: 'document' }>;
    expect(JSON.stringify([...opened.doc.blocks.get(MODEL_SPACE)!.entities])).toContain('XYZ XYZ사');
    expect(await send({ type: 'batch', id: 3, name: 'a.dwg', data: new ArrayBuffer(9), edits, target: 'same' })).toMatchObject({ type: 'error', id: 3 });
  });
  it('두 파일을 견줄 때, 바이트가 같으면 읽지 않고, 읽지 못하면 어느 쪽인지 앞서 보낸 단계로 안다(791차)', async () => {
    const { doc, at } = drawing();
    const old = writeDwg(doc, { version: 'AC1032' }).data;
    (doc.entityIndex.get(at['문자']!) as { text: string }).text = '바뀐 문자';
    const now = writeDwg(doc, { version: 'AC1018' }).data;
    const file = (data: Uint8Array) => ({ name: 'a.dwg', data: data.slice().buffer as ArrayBuffer });
    const broken = { name: 'a.dwg', data: new ArrayBuffer(9) };
    const ask = (before: { name: string; data: ArrayBuffer }, after: { name: string; data: ArrayBuffer }, sheet = false): Promise<FromWorker> => send({ type: 'diff', id: 4, before, after, props: 0, ...(sheet ? { sheet: { area: { w: 280, h: 250 }, tag: 2.4 } } : {}) });
    expect(await ask(broken, { ...broken, data: new ArrayBuffer(9) })).toMatchObject({ type: 'diffed', diff: { same: true, spaces: [] } });
    const got = (await ask(file(old), file(now))) as Extract<FromWorker, { type: 'diffed' }>;
    expect(got.diff.spaces[0]!.rows.map((r) => [r.kinds, r.own])).toEqual([[['text'], '바뀐 문자']]);
    const drawn = (await ask(file(old), file(now), true)) as Extract<FromWorker, { type: 'sheets' }>;
    expect(drawn.sheets.map((s) => [s.name, s.rows.length, s.layers.map((l) => l.role)])).toEqual([['', 1, ['base', 'before', 'after', 'mark']]]);
    for (const [b, a, side] of [[broken, file(now), 'before'], [file(old), broken, 'after']] as const) {
      expect(await ask({ ...b, data: b.data.slice(0) }, { ...a, data: a.data.slice(0) })).toMatchObject({ type: 'error', id: 4 });
      expect(posted.findLast((m) => m.type === 'progress')).toMatchObject({ stage: side });
    }
    expect(await send({ type: 'paper', id: 5, table: { w: 100, h: 50, head: ['표'], columns: [{ title: '글', w: 50 }], rows: [['가'], ['나']], first: [{ x: 5, top: 40, bottom: 5 }], next: [{ x: 5, top: 40, bottom: 5 }], size: 2 } })).toMatchObject({ type: 'paper', pages: 1 });
  });
});

const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
describe('ZIP', () => {
  it('폴더와 이름을 그대로 읽고, 도면만 고르고, 숨은 파일은 뺀다. 한글 Windows의 이름도 읽는다', async () => {
    const zip = await buildZip([{ name: '1층/평면.dwg', data: enc('가'.repeat(999)) }, { name: '1층/메모.txt', data: enc('x') }, { name: '__MACOSX/1층/._평면.dwg', data: enc('x') }, { name: 'AB.dxf', data: enc('짧음') }]);
    // UTF-8 표시를 끄고 이름을 CP949 「가」로
    const raw = zip.slice();
    for (let i = 0; i + 9 < raw.length; i++) if (raw[i] === 0x50 && raw[i + 1] === 0x4b && raw[i + 2] === 1) raw[i + 9] = 0;
    for (let i = 0; i + 1 < raw.length; i++) if (raw[i] === 0x41 && raw[i + 1] === 0x42) [raw[i], raw[i + 1]] = [0xb0, 0xa1];
    const got = await gather([{ file: new File([raw as BlobPart], '받은 것.zip'), path: '' }, { file: new File(['x'], '망가짐.zip'), path: '' }, { file: new File(['x'], 'b.DWG'), path: '폴더/b.DWG' }]);
    expect([got.files.map((f) => `${f.folder}/${f.name}`), got.other, got.bad]).toEqual([['받은 것/1층/평면.dwg', '받은 것/가.dxf', '폴더/b.DWG'], 1, ['망가짐.zip']]);
    expect(new TextDecoder().decode(await got.files[0]!.arrayBuffer())).toBe('가'.repeat(999));
    const at = new TextDecoder('latin1').decode(raw).indexOf('PK\x03\x04') + 60;
    raw[at]! ^= 0xff;
    await expect((await readZip(new Blob([raw as BlobPart])))[0]!.bytes()).rejects.toMatchObject({ code: 'broken' });
  });
  it('끌어 놓은 폴더는 안쪽까지 차례로 편다', async () => {
    const leaf = (path: string) => ({ isFile: true, fullPath: path, file: (ok: (f: File) => void) => ok(new File(['1'], path.slice(path.lastIndexOf('/') + 1))) });
    // 브라우저는 폴더의 항목을 여러 번에 나눠 준다
    const folder = (...parts: object[][]) => ({ isFile: false, createReader: () => ({ readEntries: (ok: (l: object[]) => void) => ok(parts.shift() ?? []) }) });
    const items = [folder([leaf('/a/1.dwg')], [folder([leaf('/a/b/2.dwg')]), leaf('/a/3.txt')]), leaf('/4.dxf')].map((entry) => ({ kind: 'file', webkitGetAsEntry: () => entry }));
    expect((await gather(await dropped({ items, files: [] } as unknown as DataTransfer))).files.map((f) => `${f.folder}|${f.name}`)).toEqual(['a|1.dwg', 'a/b|2.dwg', '|4.dxf']);
  });
  it('한도를 넘으면 다음 묶음으로 나누고, 나눈 것마다 온전한 ZIP이다', async () => {
    const files = [1, 2, 3].map((n) => ({ name: `d/${n}.dwg`, blob: new Blob([crypto.getRandomValues(new Uint8Array(400))]) }));
    const zips = await zipBlobs(files, undefined, 1200);
    const back = await Promise.all(zips.map(async (z) => Promise.all((await readZip(z)).map(async (i) => `${i.path} ${(await i.bytes()).byteLength}`))));
    expect(back).toEqual([['d/1.dwg 400', 'd/2.dwg 400'], ['d/3.dwg 400']]);
  });
});

describe('차례로 돌리기', () => {
  const file = (name: string, folder = ''): BatchFile => ({ name, folder, size: 3, arrayBuffer: async () => enc(name).buffer as ArrayBuffer });
  const answer = (name: string, wrote = true): BatchResult => ({ data: wrote ? enc(`새 ${name}`) : null, report: { source: { format: 'dwg', version: 'AC1032', binary: false }, wrote: wrote ? { format: 'dwg', version: 'AC1018' } : null, changes: [{ kind: 'text', place: '', inBlock: false, at: '1', before: '가', after: '나', n: 2 }], xrefs: [], read: [], warnings: [{ code: 'entity.unknown_dropped', message: '모르는 객체를 뺐습니다.', count: 3 }] } });
  const plan = { edits: job({ finds: [rule('가', '나')] }), target: { format: 'dwg' as const, version: 'AC1018' }, pdf: null };
  it('하나가 실패해도 나머지를 하고, 멈추면 그때까지 낸 것이 남고, 이어서 하면 남은 것만 한다', async () => {
    const asked: string[] = [];
    let [running, most, hold] = [0, 0, ''];
    let free: (() => void) | undefined;
    const run = new BatchRun({
      shx() {},
      cancel: () => (free?.(), true),
      async batch(name: string) {
        asked.push(name);
        most = Math.max(most, ++running);
        if (name === hold) await new Promise<void>((ok) => (free = ok));
        running--;
        if (name === 'b.dwg') throw new EngineError('dwg.encrypted', '');
        return answer(name);
      },
    } as never);
    run.add([file('a.dwg', '1층'), file('b.dwg'), file('c.dwg'), file('A.DWG', '1층'), file('e.dwg')]);
    run.rows[4]!.on = false;
    hold = 'c.dwg';
    const first = run.run(plan);
    await vi.waitFor(() => expect(free).toBeTruthy());
    run.stop();
    await first;
    expect(run.rows.map((r) => r.state)).toEqual(['done', 'failed', 'new', 'new', 'new']);
    hold = '';
    await run.run(plan);
    expect([asked, most]).toEqual([['a.dwg', 'b.dwg', 'c.dwg', 'b.dwg', 'c.dwg', 'A.DWG'], 1]);
    expect(outputPaths(run.rows).map((o) => o.name)).toEqual(['1층/a.dwg', 'c.dwg', '1층/A(2).dwg']);
    const sheet = resultSheet(run.rows, (s) => s);
    expect(sheet.rows.map((r) => [r[0], r[1], r[5], r[7], r[11]].join('|'))).toEqual(['1층/a.dwg|완료|2|3|1층/a.dwg', 'b.dwg|못 함|||', 'c.dwg|완료|2|3|c.dwg', '1층/A.DWG|완료|2|3|1층/A(2).dwg', 'e.dwg|뺌|||']);
    expect(changeSheet(run.rows, (s) => s, () => ({ place: '모형', what: '문자', why: '' })).rows[0]).toEqual(['1층/a.dwg', '모형', '문자', '가', '나', '2', '']);
    // PDF만 낼 때도 글을 바꿔 그리고, 무엇을 바꿨는지 적는다
    const only = new BatchRun({ shx() {}, batch: async (name: string, _: unknown, __: unknown, target: unknown) => answer(name, !!target) } as never);
    only.add([file('p.dwg')]);
    const pdf = { range: 'layouts' as const, color: 'mono' as const };
    await only.run({ ...plan, target: null, pdf });
    expect(drawn).toEqual([['p.dwg', 5, pdf, plan.edits]]);
    expect([only.rows[0]!.out.map((o) => o.name), resultSheet(only.rows, (s) => s).rows[0]!.slice(1, 11)]).toEqual([['p.pdf'], ['완료', '', 'AutoCAD 2018 DWG', '', '2', '0', '3', '0', '2', '모르는 객체를 뺐습니다. (3) / 알림']]);
    // 할 일이 바뀌면 모두 다시 한다
    await run.run({ ...plan, target: 'same' });
    expect(asked.slice(6)).toEqual(['a.dwg', 'b.dwg', 'c.dwg', 'A.DWG']);
  });
  it('R2000 파일에서 표의 셀을 비우면 다시 읽은 그림에 그 셀이 없다: 바꾸지 못한 것으로 보지 않는다. 글이 남으면 못 바꾼 것이다(814차)', async () => {
    const doc = createNewDocument('metric');
    const session = new EditSession(doc, () => {});
    const found = currentTableStyle(doc) as unknown as { style?: never; handle?: string };
    const style = found.style ?? (found as never);
    const data = setTexts(createTable({ cols: 2, dataRows: 2, first: 'data', second: 'data', colWidth: 40, rowLines: 1 } as never, style), ['가', '나', '다', '2024-01-05'].map((text, i) => ({ r: i >> 1, c: i % 2, text })));
    session.commit({ label: 'TABLE', ops: addTableOps(doc, () => session.newHandle(), { insert: { x: 0, y: 0, z: 0 }, rotation: 0, data, style, styleHandle: found.handle, props: entityDefaults(), space: MODEL_SPACE } as never).ops });
    const save = (d: CadDocument): Uint8Array => writeDwg(d, { version: 'AC1015' }).data;
    const [bytes, open] = [save(doc), (b: Uint8Array): CadDocument => readCadFile(b, 'a.dwg')];
    const edited = open(bytes);
    const changes = editDrawing(edited, job({ finds: [rule('2024-01-05', '')] }), new TextEngine(null));
    const [good, bad] = [await checkEdited(open(bytes), open(save(edited)), changes), await checkEdited(open(bytes), open(bytes), changes)];
    expect([changes.length, good.missed.length, good.other, good.extra.length, bad.missed.length]).toEqual([1, 0, 0, 0, 1]);
  });
  it('할 일이 없는 것과, 있는 파일을 덮어쓰지 않는 저장', async () => {
    expect([{ edits: null, target: 'same' as const, pdf: null }, { edits: null, target: null, pdf: null }, plan].map(idlePlan)).toEqual([true, true, false]);
    const disk = new Map([['도면/a.dwg', '원본']]);
    const dir = (at: string): FileSystemDirectoryHandle =>
      ({
        getDirectoryHandle: async (n: string) => dir(`${at}${n}/`),
        getFileHandle: async (n: string, o?: { create?: boolean }) => {
          if (!o?.create && !disk.has(at + n)) throw new DOMException('', 'NotFoundError');
          return { createWritable: async () => ({ write: async (b: Blob) => void disk.set(at + n, await b.text()), close: async () => {} }) };
        },
      }) as unknown as FileSystemDirectoryHandle;
    expect(await saveInto(dir(''), [{ name: '도면/a.dwg', blob: new Blob(['새것']) }])).toBe(1);
    expect([...disk]).toEqual([['도면/a.dwg', '원본'], ['도면/a(2).dwg', '새것']]);
  });
});
