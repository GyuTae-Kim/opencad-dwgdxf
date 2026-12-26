/** 796차: 글로 적은 표제란을 묶음 기능들이 함께 쓰는지 — 고치기(워커로 쓰고 다시 읽기), 속성 값 바꾸기, 점검, 도면 목록표, 보낼 묶음의 이름, 자리표 보관 */
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { CheckSet, findingText } from '../src/app/checkset';
import { SendSet } from '../src/app/sendset';
import { SheetList } from '../src/app/sheetlist';
import { keepMaps, keptMaps, packMaps, readMaps, withMap } from '../src/app/titlemaps';
import { TitleSet, takeCsv, titleCsv } from '../src/app/titleset';
import { toCsv } from '../src/edit/extract';
import type { DrawingEdits } from '../src/edit/batch/job';
import type { TitleMap } from '../src/edit/batch/drawntitle';
import { type TitleRow, guessTitles, readTitles } from '../src/edit/batch/titles';
import { readFacts } from '../src/edit/check/facts';
import { newTableBlock, newTableEntity } from '../src/edit/table/build';
import { createTable } from '../src/edit/table/model';
import { defaultTableStyle } from '../src/edit/table/style';
import { writeDwg } from '../src/io/dwg/index';
import { writeDxf } from '../src/io/dxf/writer';
import { readCadFile } from '../src/io/index';
import type { FromWorker, TitleReport, ToWorker } from '../src/worker/protocol';
import { SheetDoc, told } from './titlesheet';

vi.mock('../src/app/fontstore', () => ({ loadFonts: async () => [] }));

/** 도면번호 · 여러 줄 도면명(글 둘) · 한 글의 축척 · 여러 줄 문자의 공사명(이름은 작게) · 빈 날짜 */
function sheet(no: string, name: [string, string], scale: string, label = '.도면번호'): SheetDoc {
  const s = new SheetDoc();
  s.into = s.layout;
  s.rect([0, 0, 420, 297]);
  s.grid(200, 40, [30, 70, 30, 70], [20], [[label, no, '.도면명', '']]);
  s.text(name[0], 335, 35, { h: 3 });
  s.text(name[1], 335, 28, { h: 3 });
  s.grid(200, 20, [100, 100], [20], [['', '']]);
  s.text(`축척 : ${scale}`, 202, 8);
  s.mtext('{\\H0.6x;공사명}\\P{\\C1;한빛동} 신축', 302, 18, { h: 3 });
  s.grid(200, 60, [30, 170], [20], [['.날짜', '']]);
  return s;
}

const posted: FromWorker[] = [];
let post: (m: ToWorker) => Promise<void>;
beforeAll(async () => {
  const scope = { postMessage: (m: FromWorker) => void posted.push(m) } as unknown as { onmessage(e: { data: ToWorker }): Promise<void> };
  vi.stubGlobal('self', scope);
  await import('../src/worker/engine.worker');
  post = async (data) => {
    posted.length = 0;
    await scope.onmessage({ data });
  };
  return () => vi.unstubAllGlobals();
});
afterEach(() => void keepMaps([]));
const last = <T extends FromWorker['type']>(type: T): Extract<FromWorker, { type: T }> => {
  expect(posted.at(-1)?.type).toBe(type);
  return posted.at(-1) as Extract<FromWorker, { type: T }>;
};
const titlesOf = async (name: string, data: Uint8Array): Promise<TitleReport> => {
  await post({ type: 'titles', id: 1, name, data: data.slice().buffer as ArrayBuffer });
  return last('titled').titles as TitleReport;
};
const job = (more: Partial<DrawingEdits>): DrawingEdits => ({ attribs: [], finds: [], kinds: [], blocks: true, locked: false, ...more });

it('읽은 칸을 고쳐 새 파일로 쓰면 그 글만 바뀌고, 다시 읽어 확인한 것만 낸다(DWG · DXF)', async () => {
  const { doc } = sheet('A-101', ['1층 평면도', '(대지)'], '1/100');
  for (const [name, data] of [['a.dwg', writeDwg(doc, { version: 'AC1032' }).data], ['a.dxf', writeDxf(doc, { version: 'AC1015' }).data]] as const) {
    const { rows, sheets } = await titlesOf(name, data);
    expect([told(rows), rows[0]!.place, sheets]).toEqual([[['도면번호=A-101', '도면명=1층 평면도\n(대지)', '공사명=한빛동 신축', '날짜= (blank)', '축척=1/100']], '배치 1', [{ space: '*PAPER_SPACE', place: '배치 1', read: true }]]);
    const cell = (tag: string) => rows[0]!.cells.find((c) => c.tag === tag)!;
    const cells = [{ at: cell('도면번호').at, value: 'A-201' }, { at: cell('도면명').at, value: '2층 평면도' }, { at: cell('축척').at, value: '1/50' }, { at: cell('공사명').at, value: '두레동 증축' }];
    await post({ type: 'batch', id: 2, name, data: data.slice().buffer as ArrayBuffer, edits: job({ cells, only: [] }), target: 'same', sure: true });
    const { data: made, report } = last('batched');
    expect(report.refused).toBeUndefined();
    const after = readCadFile(new Uint8Array(made!), name);
    // 둘째 줄의 글은 비워 두고, 한 글의 축척과 공사명은 값만 바뀐다(이름의 서식도 그대로)
    const words = [...after.blocks.get('*PAPER_SPACE')!.entities].flatMap((e) => (e.type === 'TEXT' || e.type === 'MTEXT' ? [e.text.replace(/\\U\+([0-9A-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))] : []));
    expect([told(readTitles(after).rows)[0], words]).toEqual([['도면번호=A-201', '도면명=2층 평면도', '공사명=두레동 증축', '날짜= (blank)', '축척=1/50'], ['도면번호', 'A-201', '도면명', '2층 평면도', '', '축척 : 1/50', '{\\H0.6x;공사명}\\P{\\C1;두레동 증축}', '날짜']]);
  }
});

it('표 객체로 만든 표제란은 그 셀만 바꾼다', async () => {
  const s = new SheetDoc();
  const style = defaultTableStyle(true);
  const t = createTable({ cols: 4, colWidth: 40, dataRows: 2, rowLines: 1, first: 'data', second: 'data' }, style);
  ['도면번호', 'A-101', '도면명', '평면도', '축척', '1/100', '개정', '0'].forEach((x, i) => (t.cells[i]!.text = x));
  const handle = s.session.newHandle();
  const [block, record] = [{ ...newTableBlock('*T1', t, style), handle: s.session.newHandle(), recordHandle: s.session.newHandle(), endHandle: s.session.newHandle() }, { name: '*T1', flags: 1, insertUnits: 0, explodable: true, scalable: true }];
  block.entities = block.entities.map((e) => ({ ...e, handle: s.session.newHandle() }));
  s.session.commit({ label: 'T', ops: [{ kind: 'blockRecord', key: '*T1', before: null, after: { ...record, handle: block.recordHandle } as never }, { kind: 'blockDef', key: '*T1', before: null, after: block }, { kind: 'add', block: '*MODEL_SPACE', entity: { ...newTableEntity(t, { insert: { x: 0, y: 0, z: 0 }, blockName: '*T1' }), handle } }] });
  const data = writeDwg(s.doc, { version: 'AC1032' }).data;
  const { rows } = await titlesOf('a.dwg', data);
  const cell = rows[0]!.cells.find((c) => c.role === 'scale')!;
  await post({ type: 'batch', id: 4, name: 'a.dwg', data: data.slice().buffer as ArrayBuffer, edits: job({ cells: [{ at: cell.at, value: '1/50' }], only: [] }), target: 'same', sure: true });
  const { data: made, report } = last('batched');
  expect([cell.at.split(':')[1], report.refused]).toEqual(['1,1', undefined]);
  expect(told(readTitles(readCadFile(new Uint8Array(made!), 'a.dwg')).rows)).toEqual([['도면번호=A-101', '도면명=평면도', '개정=0', '축척=1/50']]);
});

it('속성 값 바꾸기의 태그가 칸의 이름과 같으면 글로 적은 칸도 바꾼다. 블록을 정한 규칙은 아니다', async () => {
  const data = writeDwg(sheet('A-101', ['평면도', ''], '1/100').doc, { version: 'AC1032' }).data;
  const look = async (attribs: DrawingEdits['attribs']): Promise<string[]> => {
    await post({ type: 'batch', id: 3, name: 'a.dwg', data: data.slice().buffer as ArrayBuffer, edits: job({ attribs }), target: null });
    return last('batched').report.changes.map((c) => `${c.before} → ${c.after}`);
  };
  expect([await look([{ block: '', tag: '축척', value: '1/30' }, { block: '', tag: '도면 번호', value: 'B-1' }]), await look([{ block: '표제란', tag: '축척', value: '1/30' }])]).toEqual([['A-101 → B-1', '축척 : 1/100 → 축척 : 1/30'], []]);
});

const file = (name: string, sheets: SheetDoc) => ({ id: Number(/\d+/.exec(name)?.[0] ?? 0), file: { name, folder: '', size: 1, arrayBuffer: async () => new ArrayBuffer(1) }, on: true, rows: readTitles(sheets.doc).rows, sheets });

it('점검 · 도면 목록표 · 보낼 묶음이 글로 적은 표제란을 쓰고, 이름의 말이 다른 도면도 같은 칸으로 본다', async () => {
  const all = [file('1.dwg', sheet('A-101', ['1층', '평면도'], '1/100')), file('2.dwg', sheet('A-101', ['2층', '평면도'], '1/100', '.DWG NO')), file('3.dwg', sheet('A-103', ['3층', '평면도'], '1/50'))];
  const list = new SheetList({ files: all.map((f) => ({ ...f, facts: { titles: f.rows } })) as never, twinOf: () => null });
  expect([list.rows().map((r) => [r.values.number, r.values.name, r.values.scale]), list.drawn(), list.blocks()]).toEqual([[['A-101', '1층 평면도', '1/100'], ['A-101', '2층 평면도', '1/100'], ['A-103', '3층 평면도', '1/50']], 3, ['*TITLE*']]);

  const check = new CheckSet({ check: async (name: string) => readFacts(all.find((f) => f.file.name === name)!.sheets.doc), cancel: () => false } as never);
  check.on.clear();
  for (const k of ['number', 'blank', 'odd'] as const) check.on.add(k);
  check.add(all.map((f) => f.file), []);
  await check.run();
  const say = check.findings.map((f) => `${f.file?.file.name ?? '묶음'} ${findingText(f, (s) => s, (t, ...v) => t.replace(/\{(\d)\}/g, (_, i: string) => v[+i]!))}`);
  expect(say).toEqual(['1.dwg A-101 번호가 2.dwg에도 있음', '2.dwg A-101 번호가 1.dwg에도 있음', '3.dwg 축척: 이 도면은 1/50, 다른 2장은 1/100']);
  // 찾은 자리는 그 칸이다
  const spot = check.findings.find((f) => f.kind === 'number' && f.file)!.spot!;
  expect([spot.place, spot.boxes]).toEqual(['배치 1', [{ minX: 230, minY: 20, maxX: 300, maxY: 40 }]]);

  const send = new SendSet({ needs: async (name: string) => ({ source: { format: 'dwg', version: 'AC1032', binary: false }, refs: [], files: [], shx: [], ttf: [], sheets: [], titles: all.find((f) => f.file.name === name)!.rows }), cancel: () => false, shx: () => undefined } as never);
  send.add(all.map((f) => f.file));
  await send.read();
  send.options.rule = '{번호}_{이름}';
  const plan = send.plan();
  expect([plan.rows.map((r) => r.path), send.remarks(plan.rows[0]!, (s) => s)]).toEqual([['A-101_1층 평면도.dwg', 'A-101_2층 평면도.dwg', 'A-103_3층 평면도.dwg'], ['글로 적은 표제란에서 짐작한 값으로 이름을 지음']]);
  // 설정은 다시 쓸 수 있고, 모르는 값은 처음 설정이다
  send.options = { ...send.options, refs: 'bind', target: { format: 'dwg', version: 'AC1024' }, pdf: 'one' };
  const [again, broken] = [new SendSet({} as never), new SendSet({} as never)];
  again.use(JSON.parse(JSON.stringify(send.setup())));
  broken.use({ refs: 'x', target: { format: 'dxf', version: 'AC1009' }, rule: 3, flat: true, pdf: 'none' });
  expect([again.options, broken.options.refs, broken.options.target, broken.options.rule, broken.options.flat]).toEqual([send.options, 'with', 'same', '', true]);
});

it('표에서 고친 칸은 글 자리마다 찾아 바꾸기에서 빠지고, CSV로 오간다', () => {
  const set = new TitleSet({} as never);
  const { doc } = sheet('A-101', ['1층', '평면도'], '1/100');
  const f = { id: 1, file: { name: 'a.dwg', folder: '', size: 1 }, on: true, state: 'read', cells: new Map(), found: [], off: new Set(), out: [], titles: { rows: readTitles(doc).rows, xrefs: [] } } as never as TitleSet['files'][number];
  set.files = [f];
  set.picked = guessTitles([f.titles!.rows]);
  const [row] = set.grid();
  const name = row!.row.cells.find((c) => c.role === 'name')!;
  expect(set.set(row!, name, '지붕\n평면도')).toBe(true);
  const [first, second] = name.at.split('/') as [string, string];
  f.found = [first, second, 'FFF'].map((at) => ({ kind: 'text', place: '', inBlock: false, at, before: '', after: '', n: 1 }));
  expect(set.chosenOf(f).map((c) => c.at)).toEqual(['FFF']);
  const csv = toCsv(titleCsv(set.grid(), (s) => s));
  expect(csv).toContain('글로 적은 표제란');
  set.revert();
  expect([takeCsv(set, csv)?.set, [...f.cells.values()]]).toEqual([1, ['지붕\n평면도']]);
});

it('표제란 짐작: 글로 적은 것이 있으면 문의 이름표는 고르지 않고, 없으면 전과 같다', () => {
  const door = (n: number): TitleRow => ({ place: '', inBlock: false, block: '문', handle: `${n}`, locked: false, cells: [{ at: `${n}:0`, tag: 'NO', value: `${n}` }] });
  const drawn = readTitles(sheet('A-1', ['평면도', ''], '1/1').doc).rows;
  const block: TitleRow = { place: '배치 1', inBlock: false, block: '표제란', handle: 'T', locked: false, cells: ['NO', 'NAME', 'DATE'].map((tag, i) => ({ at: `T:${i}`, tag, value: '' })) };
  expect([[[door(1), door(2)]], [[door(1), door(2), ...drawn]], [[block, door(1)], drawn]].map((l) => [...guessTitles(l)])).toEqual([['문'], ['*TITLE*'], ['표제란', '*TITLE*']]);
});

it('자리표는 이 브라우저에 두고 파일로 주고받는다. 같은 테두리의 새것이 앞의 것을 갈음하고, 깨진 칸은 버린다', () => {
  const map = (ratio: number, ...tags: string[]): TitleMap => ({ ratio, paper: false, cells: tags.map((tag, i) => ({ tag, box: [i, 0, i + 1, 1], lined: true })) });
  keepMaps(withMap(withMap([map(1.4, 'X')], map(0.7071, 'NO', 'NAME')), map(0.707, 'NO', 'REV')));
  expect(keptMaps().map((m) => [m.ratio, m.cells.map((c) => c.tag)])).toEqual([[0.707, ['NO', 'REV', 'NAME']], [1.4, ['X']]]);
  expect([readMaps(JSON.parse(packMaps(keptMaps())))?.length, readMaps({ type: '다른 것', maps: [] }), readMaps({ type: 'opencad-titlemaps', maps: [{ ratio: 1, cells: [{ tag: 'A', box: [0, 0, 1] }] }, { ratio: -1, cells: [] }, null] }), readMaps(null)]).toEqual([2, null, [], null]);
});
