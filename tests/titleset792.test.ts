/**
 * 792차: 여러 도면 표제란 고치기(TITLESET)의 셈 — 표제란 읽기(edit/batch/titles.ts), 칸의 값과 고른 곳만 넣기(apply.ts), 다시 읽어 확인하기(check.ts), 워커의 titles · batch,
 * 표와 CSV와 차례(app/titleset.ts). 도면의 값과 답은 모두 손으로 적은 표다
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BatchFile } from '../src/app/batchrun';
import { type BatchResult, EngineError } from '../src/app/engine';
import { type TitleEngine, TitleSet, outcomeOf, parseCsv, reshaped, takeCsv, titleCsv, titleResults } from '../src/app/titleset';
import { type CadDocument, type Entity, type InsertEntity, MODEL_SPACE, entityDefaults, tableKey } from '../src/core/model';
import { createNewDocument } from '../src/core/newdoc';
import { editDrawing } from '../src/edit/batch/apply';
import { checkEdited } from '../src/edit/batch/check';
import type { DrawingEdits } from '../src/edit/batch/job';
import { type TitleRow, guessTitles, readTitles } from '../src/edit/batch/titles';
import { toCsv } from '../src/edit/extract';
import { withFieldTemplate } from '../src/edit/field/store';
import { EditSession } from '../src/edit/session';
import { writeDwg } from '../src/io/dwg/index';
import { writeDxf } from '../src/io/dxf/writer';
import { readCadFile } from '../src/io/index';
import { TextEngine } from '../src/text/layout';
import type { FromWorker, TitleReport, ToWorker } from '../src/worker/protocol';

vi.mock('../src/app/fontstore', () => ({ loadFonts: async () => [] }));

const engine = new TextEngine(null);
const job = (more: Partial<DrawingEdits> = {}): DrawingEdits => ({ attribs: [], finds: [], kinds: ['text', 'attrib', 'dim', 'table', 'mleader'], blocks: true, locked: false, ...more });
const rule = (find: string, to: string) => ({ find, to, matchCase: true, wholeWord: false });

/** 배치 둘에 표제란, 모형에 문 이름표 둘. 테두리 안의 표제란, 쓰지 않는 블록 안의 표제란, 외부 참조 */
function drawing(): { doc: CadDocument; at: Record<string, string> } {
  const doc = createNewDocument('metric');
  const session = new EditSession(doc, () => {});
  const hx = () => session.newHandle();
  const at: Record<string, string> = {};
  const base = (type: string, layer = '0') => ({ ...entityDefaults(), type, layer, handle: hx() });
  const text = (t: string, layer = '0', type = 'TEXT') => ({ ...base(type, layer), insert: { x: 5, y: 5, z: 0 }, height: 2.5, text: t, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 });
  const add = (block: string, name: string, e: object): void => {
    at[name] = (e as Entity).handle;
    session.commit({ label: 'ADD', ops: [{ kind: 'add', block, entity: e as Entity }] });
  };
  const define = (name: string, flags = 0): string => {
    const recordHandle = hx();
    session.commit({ label: 'B', ops: [{ kind: 'blockRecord', key: tableKey(name), before: null, after: { name, handle: recordHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true } as never }, { kind: 'blockDef', key: tableKey(name), before: null, after: { name, handle: hx(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags, entities: [], endHandle: hx() } }] });
    return tableKey(name);
  };
  const insert = (block: string, layer: string, attribs: object[]) => ({ ...base('INSERT', layer), block, insert: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs });
  const attrib = (tag: string, t: string, more: object = {}) => ({ ...text(t, '0', 'ATTRIB'), tag, attFlags: 0, ...more });
  for (const [name, more] of [['LOCK', { locked: true }], ['FROZEN', { frozen: true }]] as const) doc.layers.set(name, { ...doc.layers.get('0')!, name, handle: hx(), ...more });
  // 둘째 배치
  const first = doc.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE)!;
  first.name = 'A-101';
  const rec = hx();
  doc.layouts.push({ ...structuredClone(first), name: 'A-102', blockName: '*Paper_Space7', blockRecord: rec, handle: hx(), tabOrder: 9 });
  doc.blockRecords.set('*PAPER_SPACE7', { ...doc.blockRecords.get(tableKey(first.blockName))!, name: '*Paper_Space7', handle: rec });
  doc.blocks.set('*PAPER_SPACE7', { ...doc.blocks.get(tableKey(first.blockName))!, name: '*Paper_Space7', handle: hx(), endHandle: hx(), recordHandle: rec, entities: [] });
  const title = define('표제란');
  add(title, '상수', { ...text('한빛건축', '0', 'ATTDEF'), tag: 'CO', prompt: '', attFlags: 2 });
  add(title, '정의의 글', text('한빛건축 검토'));
  const mtext = { ...base('MTEXT'), insert: { x: 0, y: 0, z: 0 }, height: 2.5, width: 0, attachment: 1, drawingDirection: 1, text: '{\\C1;첫 줄}\\P둘째', style: 'Standard', rotation: 0, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 };
  add(tableKey(first.blockName), '첫 장', insert('표제란', '0', [attrib('NO', 'A-101'), attrib('DATE', '2026-01-05'), attrib('REV', '0'), attrib('REV', '1', { attFlags: 1 }), attrib('NOTE', '첫 줄 둘째', { mtext })]));
  // 이 앱의 필드와 AutoCAD의 필드
  const [fd, dd, xd] = [hx(), hx(), hx()];
  doc.objects.set(fd, { type: 'FIELD', handle: fd, owner: dd, raw: [{ code: 100, value: 'AcDbField' }, { code: 1, value: 'AcVar' }, { code: 2, value: '\\AcVar Author' }] } as never);
  doc.objects.set(dd, { type: 'DICTIONARY', handle: dd, owner: xd, entries: new Map([['TEXT', fd]]) } as never);
  doc.objects.set(xd, { type: 'DICTIONARY', handle: xd, owner: '0', entries: new Map([['ACAD_FIELD', dd]]) } as never);
  add('*PAPER_SPACE7', '둘째 장', insert('표제란', 'LOCK', [attrib('NO', '한빛', { xdata: withFieldTemplate(undefined, '%<\\AcVar Author>%', '한빛') }), attrib('DATE', '한빛', { xdict: xd })]));
  for (const n of ['1', '2']) add(MODEL_SPACE, `문 ${n}`, insert('문', '0', [attrib('NO', n)]));
  define('문');
  add(MODEL_SPACE, '언 선', { ...base('LINE', 'FROZEN'), start: { x: 0, y: 0, z: 0 }, end: { x: 9, y: 0, z: 0 } });
  add(MODEL_SPACE, '글', text('한빛건축'));
  add(define('테두리'), '안쪽', insert('표제란', '0', [attrib('NO', 'B-1')]));
  add('*PAPER_SPACE7', '테두리', insert('테두리', '0', []));
  add(define('안 씀'), '숨은 것', insert('표제란', '0', [attrib('NO', 'X')]));
  add(define('도곽참조', 4), '참조 안', insert('표제란', '0', [attrib('NO', 'Y')]));
  add(MODEL_SPACE, '참조', insert('도곽참조', '0', []));
  return { doc, at };
}

describe('도면에서 표제란 읽기', () => {
  it('배치마다 줄 하나로, 고칠 수 없는 값에는 까닭을 붙여 읽는다', () => {
    const { doc, at } = drawing();
    const { rows, xrefs } = readTitles(doc);
    const face = (r: TitleRow) => [r.place, r.inBlock, r.block, r.locked, r.cells.map((c) => [c.tag, c.value, ...(c.many ? ['여러 줄'] : []), ...(c.hidden ? ['숨김'] : []), ...(c.hold ? [c.hold] : [])].join('|'))];
    expect(rows.map(face)).toEqual([
      ['', false, '문', false, ['NO|1']],
      ['', false, '문', false, ['NO|2']],
      ['A-101', false, '표제란', false, ['NO|A-101', 'DATE|2026-01-05', 'REV|0', 'REV(1)|1|숨김', 'NOTE|첫 줄\n둘째|여러 줄', 'CO|한빛건축|constant']],
      ['A-102', false, '표제란', true, ['NO|한빛|field', 'DATE|한빛|field', 'CO|한빛건축|constant']],
      ['테두리', true, '표제란', false, ['NO|B-1', 'CO|한빛건축|constant']],
    ]);
    expect([xrefs, rows[2]!.cells[1]!.at]).toEqual([['도곽참조'], `${at['첫 장']}:1`]);
  });
  it('한 자리에 하나이고 속성이 많은 블록을 표제란으로 짐작하고, 크기마다 이름이 다른 것은 함께 고른다', () => {
    const row = (block: string, place: string, tags: string): TitleRow => ({ block, place, inBlock: false, handle: '1', locked: false, cells: tags.split(' ').map((tag) => ({ at: '', tag, value: '' })) });
    const doors = Array.from({ length: 30 }, () => row('문', '', 'NO W H'));
    const [a1, a3, revs] = [row('TITLE-A1', '가', 'NO DATE NAME SCALE'), row('TITLE-A3', '가', 'NO DATE NAME'), ['1', '2', '3'].map(() => row('개정', '가', 'NO DATE NOTE'))];
    expect([...guessTitles([[...doors, a1, ...revs], [...doors, a1], [a3, ...revs], doors, []])]).toEqual(['TITLE-A1', 'TITLE-A3']);
    expect([...guessTitles([])]).toEqual([]);
  });
});

describe('칸의 값과 고른 곳만 넣기', () => {
  it('적은 칸만 바꾸고, 찾은 글은 고른 자리만 바꾼다. 필드가 정하는 속성은 AutoCAD의 것도 둔다', () => {
    const { doc, at } = drawing();
    const [first, second] = [at['첫 장']!, at['둘째 장']!];
    const all = editDrawing(structuredClone(doc), job({ finds: [rule('한빛', '두레')], locked: true }), engine, true);
    expect(all.map((c) => [c.at, c.after, c.why ?? ''])).toEqual([[at['글'], '두레건축', ''], [`${second}:0`, '두레', 'field'], [`${second}:1`, '두레', 'field'], [at['상수'], '두레건축', ''], [at['정의의 글'], '두레건축 검토', '']]);
    const edits = job({ finds: [rule('한빛', '두레'), rule('A-', 'Z-')], blocks: false, only: [at['글']!], cells: [{ at: `${first}:0`, value: 'A-201' }, { at: `${first}:1`, value: '2026-01-05' }, { at: `${first}:2`, value: '한\n줄' }, { at: `${first}:4`, value: '{새} 글\n\\P' }, { at: `${at['안쪽']}:0`, value: '' }] });
    const changes = editDrawing(doc, edits, engine);
    expect(changes.map((c) => [c.at, c.before, c.after])).toEqual([[at['글'], '한빛건축', '두레건축'], [`${first}:0`, 'A-101', 'A-201'], [`${first}:2`, '0', '한 줄'], [`${first}:4`, '첫 줄 둘째', '{새} 글 \\P'], [`${at['안쪽']}:0`, 'B-1', '']]);
    const e = doc.entityIndex.get(first) as InsertEntity;
    expect([e.attribs.map((a) => a.text), e.attribs[4]!.mtext!.text]).toEqual([['A-201', '2026-01-05', '한 줄', '1', '{새} 글 \\P'], '{\\C1;\\{새\\} 글}\\P{\\C1;\\\\P}']);
  });
});

describe('다시 읽어 확인하기', () => {
  it('고친 글만 다르면 통과하고, 다른 것이 하나라도 다르면 잡는다', async () => {
    const { doc, at } = drawing();
    const first = at['첫 장']!;
    const before = structuredClone(doc);
    const changes = editDrawing(doc, job({ finds: [rule('검토', '확인')], cells: [{ at: `${first}:0`, value: 'A-201' }] }), engine);
    const verdict = async (spoil?: (d: CadDocument, get: (name: string) => any) => void): Promise<number[]> => {
      const after = structuredClone(doc);
      spoil?.(after, (name) => after.entityIndex.get(at[name]!));
      const r = await checkEdited(before, after, changes);
      return [r.extra.length, r.other, r.missed.length];
    };
    const drop = (d: CadDocument, name: string): void => {
      const b = d.blocks.get(MODEL_SPACE)!;
      b.entities = b.entities.filter((e) => e.handle !== at[name]);
      d.entityIndex.delete(at[name]!);
    };
    const bad = {
      '넣은 값': await verdict((_, get) => (get('첫 장').attribs[0].text = 'A-202')),
      '같은 블록의 다른 속성': await verdict((_, get) => (get('첫 장').attribs[1].text = '?')),
      '고친 블록의 자리': await verdict((_, get) => (get('첫 장').insert.x += 1)),
      '다른 배치의 글': await verdict((_, get) => (get('둘째 장').attribs[0].text = '?')),
      '동결한 도면층의 색': await verdict((_, get) => (get('언 선').color = 1)),
      '지운 글': await verdict((d) => drop(d, '글')),
      '빠진 도면층': await verdict((d) => d.layers.delete('LOCK')),
      '블록 안의 객체': await verdict((d) => d.blocks.get('안 씀')!.entities.pop()),
    };
    expect(await verdict()).toEqual([0, 0, 0]);
    expect(Object.entries(bad).filter(([, r]) => r.every((n) => !n)).map(([k]) => k)).toEqual([]);
  });

  describe('워커', () => {
    const posted: FromWorker[] = [];
    const scope = { postMessage: (m: FromWorker) => void posted.push(m), onmessage: null as ((ev: { data: ToWorker }) => Promise<void>) | null };
    beforeAll(async () => {
      vi.stubGlobal('self', scope);
      await import('../src/worker/engine.worker');
    });
    afterAll(() => void vi.unstubAllGlobals());
    const ask = async (m: ToWorker): Promise<any> => {
      posted.length = 0;
      await scope.onmessage!({ data: m });
      return posted.at(-1);
    };
    const buffer = (b: Uint8Array): ArrayBuffer => b.slice().buffer as ArrayBuffer;
    it('형식과 판을 그대로 쓰고, 읽지 못한 것이 있거나 같은 판으로 쓸 수 없으면 내지 않는다', async () => {
      const { doc, at } = drawing();
      const cells = [{ at: `${at['첫 장']}:0`, value: 'A-201' }];
      const run = async (name: string, data: Uint8Array) => {
        const { titles } = (await ask({ type: 'titles', id: 1, name, data: buffer(data) })) as { titles: TitleReport };
        const got = await ask({ type: 'batch', id: 2, name, data: buffer(data), edits: job({ cells }), target: 'same', sure: true });
        const back = got.data && readCadFile(new Uint8Array(got.data), name);
        return [titles.rows.length, titles.refused?.why ?? '', got.report.refused?.why ?? '', back && [back.format, back.version, (back.entityIndex.get(at['첫 장']!) as InsertEntity).attribs[0]!.text]];
      };
      expect(await run('a.dwg', writeDwg(doc, { version: 'AC1024' }).data)).toEqual([5, '', '', ['dwg', 'AC1024', 'A-201']]);
      const dxf = writeDxf(doc, { version: 'AC1027' }).data;
      expect(await run('a.dxf', dxf)).toEqual([5, '', '', ['dxf', 'AC1027', 'A-201']]);
      const edited = (from: RegExp, to: string): Uint8Array => new TextEncoder().encode(new TextDecoder().decode(dxf).replace(from, to));
      // 좌표를 읽지 못한 선 · 쓰지 않는 판
      expect(await run('a.dxf', edited(/(\n *11\r?\n)9\.0/, '$1엉뚱'))).toEqual([5, 'lost', 'lost', null]);
      expect(await run('a.dxf', edited(/AC1027/, 'AC1014'))).toEqual([5, 'version', 'version', null]);
    });
  });
});

/** 도면 둘: 가.dwg(표제란 둘 · 문 하나), 폴더/나.dwg(잠긴 표제란) */
const cell = (at: string, tag: string, value: string, more: object = {}) => ({ at, tag, value, ...more });
const REPORTS: Record<string, TitleReport> = {
  '가.dwg': { source: { format: 'dwg', version: 'AC1032', binary: false }, xrefs: [], rows: [{ place: '1층', inBlock: false, block: '표제란', handle: 'A1', locked: false, cells: [cell('A1:0', 'NO', '0012'), cell('A1:1', 'DATE', '2026-01-05'), cell('A1:2', 'NOTE', '가,"나"\n다', { many: true })] }, { place: '2층', inBlock: false, block: '표제란', handle: 'A2', locked: false, cells: [cell('A2:0', 'NO', '=1+2'), cell('A2:1', 'CO', '한빛', { hold: 'constant' })] }, { place: '', inBlock: false, block: '문', handle: 'D1', locked: false, cells: [cell('D1:0', 'NO', '1')] }] },
  '나.dwg': { source: { format: 'dwg', version: 'AC1021', binary: false }, xrefs: [], rows: [{ place: '', inBlock: false, block: '표제란', handle: 'A1', locked: true, cells: [cell('A1:0', 'NO', '3')] }] },
  '다.dwg': { source: { format: 'dwg', version: 'AC1021', binary: false }, xrefs: [], refused: { why: 'version' }, rows: [{ place: '', inBlock: false, block: '표제란', handle: 'A1', locked: false, cells: [cell('A1:0', 'NO', '4')] }] },
};
const file = (name: string, folder = ''): BatchFile => ({ name, folder, size: 3, arrayBuffer: async () => new ArrayBuffer(3) });
async function loaded(more: Partial<TitleEngine> = {}): Promise<{ set: TitleSet; asked: [string, DrawingEdits | null, unknown, unknown][] }> {
  const asked: [string, DrawingEdits | null, unknown, unknown][] = [];
  const set = new TitleSet({
    shx() {},
    cancel: () => true,
    async titles(name: string) {
      if (!REPORTS[name]) throw new EngineError('dwg.encrypted', '');
      return REPORTS[name]!;
    },
    async batch(name: string, _: ArrayBuffer, edits: DrawingEdits | null, target: unknown, __: unknown, sure: boolean): Promise<BatchResult> {
      asked.push([name, edits, target, sure]);
      const report = { source: REPORTS[name]!.source, wrote: null, xrefs: [], read: [], warnings: [], changes: target ? (edits!.cells ?? []).map((c) => ({ kind: 'attrib' as const, place: '', inBlock: false, at: c.at, before: '', after: c.value, n: 1 })) : ['T1', 'T2', 'A1:0'].map((at) => ({ kind: 'text' as const, place: '', inBlock: false, at, before: '가', after: '나', n: 2, ...(at === 'T2' ? { why: 'locked' as const } : {}) })) };
      return { data: target ? new Uint8Array(2) : null, report };
    },
    ...more,
  } as TitleEngine);
  set.add([file('나.dwg', '폴더'), file('다.dwg'), file('가.dwg'), file('라.dwg')]);
  await set.read();
  return { set, asked };
}
const values = (set: TitleSet): string[] => set.grid().map((r) => r.row.cells.map((c) => TitleSet.value(r, c)).join('|'));

describe('표에서 고치기', () => {
  it('고른 줄만 채우고, 자릿수를 지켜 차례로 번호를 매기고, 낼 수 없는 도면의 줄은 뺀다', async () => {
    const { set } = await loaded();
    expect([values(set), set.blocks().map((b) => `${b.name} ${b.n}`), TitleSet.columns(set.grid())]).toEqual([['0012|2026-01-05|가,"나"\n다', '=1+2|한빛', '3'], ['표제란 4', '문 1'], ['NO', 'DATE', 'NOTE', 'CO']]);
    expect([set.number('NO', '도면'), set.number('NO', 'A-09호'), values(set).map((v) => v.split('|')[0])]).toEqual([-1, 2, ['A-09호', 'A-10호', '3']]);
    set.locked = true;
    set.out.add(TitleSet.rowKey(set.grid()[0]!));
    expect([set.fill('NO', 'B'), set.fill('CO', 'B'), values(set).map((v) => v.split('|')[0])]).toEqual([2, 0, ['A-09호', 'B', 'B']]);
    // 잠긴 도면층을 다시 빼면 거기에 넣은 값은 내지 않는다. 처음 값으로 되돌린 칸은 고친 것이 아니다
    set.locked = false;
    const [first, second] = set.grid();
    set.set(second!, second!.row.cells[0]!, '=1+2');
    expect([set.files.map((f) => [f.file.name, set.cellsOf(f)]), set.set(second!, second!.row.cells[1]!, 'x')]).toEqual([[['가.dwg', [{ at: 'A1:0', value: 'A-09호' }]], ['다.dwg', []], ['라.dwg', []], ['나.dwg', []]], false]);
    set.pick('문', true);
    expect(set.grid()).toHaveLength(4);
    set.revert();
    expect([set.ready(), TitleSet.value(first!, first!.row.cells[0]!)]).toEqual([[], '0012']);
  });

  it('CSV로 낸 표를 고쳐 들이면 고친 칸만 바뀐다. 스프레드시트가 꼴만 바꾼 값과 고칠 수 없는 칸은 둔다', async () => {
    const { set } = await loaded();
    const csv = toCsv(titleCsv(set.grid(), (s) => s));
    expect(csv).toBe('\ufeff파일,배치,블록,핸들,NO,DATE,NOTE,CO\r\n가.dwg,1층,표제란,\'A1,0012,2026-01-05,"가,""나""\n다",<>\r\n가.dwg,2층,표제란,\'A2,\'=1+2,<>,<>,한빛\r\n폴더/나.dwg,모형,표제란,\'A1,3,<>,<>,<>\r\n');
    expect(takeCsv(set, csv)).toEqual({ set: 0, kept: 0, held: 0, strange: 0, unknown: [] });
    const back = csv.replace('0012', '12').replace('2026-01-05', '1/5/2026').replace("'=1+2", "'=3").replace('한빛', '두레').replace('폴더/나', '다른 곳/나').replace('A1,3', 'A1,9').replace('다"', '라"').replace(',CO', ',CO,ZZ') + '없음.dwg,,표제란,\'A1,1\r\n';
    expect(takeCsv(set, back)).toEqual({ set: 2, kept: 2, held: 2, strange: 1, unknown: ['ZZ'] });
    expect(values(set)).toEqual(['0012|2026-01-05|가,"나"\n라', '=3|한빛', '3']);
    expect([takeCsv(set, '이름;값\r\n가;1'), takeCsv(set, back.replaceAll('.dwg', '.dxf'))]).toEqual([null, null]);
    expect(parseCsv('a;"b;""c"""\n\n1;\t2')).toEqual([['a', 'b;"c"'], ['1', '\t2']]);
    expect([['012', '12'], ['1.50', '1.5'], ['1:50', '1:5'], ['2026.1.5', '01/05/2026'], ['2026-01-05', '5/1/2026'], ['', '0']].map(([a, b]) => reshaped(a!, b!))).toEqual([true, true, false, true, false, false]);
    // 날짜가 된 비와 번호 · 줄여 적은 긴 수 · 빼는 수가 된 괄호(807차). 다른 수를 적은 것은 고친 것이다
    const shapes = [['1/2', '2-Jan'], ['1/2', '01-Feb'], ['1/50', 'Jan-50'], ['3-4', '03월 04일'], ['3-4', '3月4日'], ['1/2', '2026-01-02'], ['2E3', '2.00E+03'], ['1234567890123', '1.23457E+12'], ['(12)', '-12'], ['1/2', '1/3'], ['3-4', '5-Mar'], ['1/2', '3-Jan'], ['(12)', '12'], ['1234567890123', '1.30E+12']];
    expect(shapes.map(([a, b]) => reshaped(a!, b!))).toEqual([...Array(9).fill(true), ...Array(5).fill(false)]);
  });

  it('고른 곳과 고친 칸을 함께 넣어 내고, 못 한 도면의 까닭이 남고, 할 일이 그대로면 다시 하지 않는다', async () => {
    const { set, asked } = await loaded();
    await set.find({ finds: [rule('가', '나')], kinds: ['text'], blocks: true });
    expect(asked.map((a) => [a[0], a[2]])).toEqual([['가.dwg', null], ['나.dwg', null]]);
    const [a, , , b] = set.files;
    b!.on = false;
    a!.off.add('T1');
    set.set(set.grid()[0]!, set.grid()[0]!.row.cells[0]!, '7');
    asked.length = 0;
    await set.run();
    // 표에서 고친 칸(A1:0)은 찾은 곳보다 먼저이고, 고르지 않은 곳(T1)과 바꿀 수 없는 곳(T2)은 넣지 않는다
    expect(asked).toEqual([['가.dwg', { attribs: [], finds: [], kinds: ['text'], blocks: true, locked: false, cells: [{ at: 'A1:0', value: '7' }], only: [] }, 'same', true]]);
    expect(titleResults(set, (s) => s, (f) => (f.failure ? [f.failure.info.code] : [])).rows.map((r) => r.join('|'))).toEqual(['가.dwg|완료||AutoCAD 2018 DWG|1|가.dwg', '다.dwg|내지 않음||AutoCAD 2007 DWG||', '라.dwg|못 함|dwg.encrypted|||', '폴더/나.dwg|뺌||AutoCAD 2007 DWG||']);
    await set.run();
    expect(asked).toHaveLength(1);
    a!.off.delete('T1');
    expect(set.fresh(a!)).toBe(false);
    await set.run();
    expect([asked.at(-1)![1]!.only, asked.at(-1)![1]!.finds.length, outcomeOf(a!)]).toEqual([['T1'], 1, '완료']);
    // 뺀 도면도 찾아 두고, 도면을 더 넣으면 찾은 것을 버린다
    b!.on = true;
    expect(set.ready().map((f) => f.file.name)).toEqual(['가.dwg', '나.dwg']);
    set.add([file('마.dwg')]);
    expect([set.job, set.ready().map((f) => f.file.name)]).toEqual([null, ['가.dwg']]);
  });

  it('멈추면 하던 도면은 되돌리고, 다시 하면 남은 것만 한다', async () => {
    let hold: (() => void) | null = null;
    const made: string[] = [];
    const { set } = await loaded({
      async batch(name: string) {
        if (name === '나.dwg' && !made.includes('멈춤')) await new Promise<void>((ok) => (hold = ok));
        made.push(name);
        return { data: new Uint8Array(1), report: { source: REPORTS['가.dwg']!.source, wrote: null, changes: [], xrefs: [], read: [], warnings: [] } };
      },
    } as never);
    set.locked = true;
    set.fill('NO', 'Z');
    const ended: boolean[] = [];
    set.onEnd = (_, stopped) => void ended.push(stopped);
    const run = set.run();
    await vi.waitFor(() => expect(hold).not.toBeNull());
    set.stop();
    made.push('멈춤');
    hold!();
    await run;
    expect([set.files.map((f) => f.state), set.doing, ended]).toEqual([['done', 'read', 'failed', 'read'], null, [true]]);
    made.length = 1;
    made.push('멈춤');
    await set.run();
    expect([made.slice(2), ended]).toEqual([['나.dwg'], [true, false]]);
  });
});
