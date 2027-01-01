/**
 * 800차: 두 말 도면(WORDSET)의 셈 — 서식을 표시로 바꾸고 되돌리기(edit/batch/marks.ts), 엑셀 표(edit/util/xlsx.ts), 표 들이기와 용어집(app/wordset.ts · wordbooks.ts), 진짜 워커로 넣고 다시 읽어
 * 확인하기, 넘침과 글꼴(edit/batch/wordput.ts · letters.ts). 답은 모두 손으로 적은 표다
 */
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { BatchFile } from '../src/app/batchrun';
import { EngineClient } from '../src/app/engine';
import { addToBook, bookPairs, dropBook, wordBooks } from '../src/app/wordbooks';
import { WordSet, lineSheet, linesOf, noOf, noticeText, partText } from '../src/app/wordset';
import { type CadDocument, type InsertEntity, MODEL_SPACE, type TextEntity, entityDefaults, tableKey } from '../src/core/model';
import { finalizeDocument } from '../src/core/finalize';
import { checkEdited } from '../src/edit/batch/check';
import { brokenMarks, buildWords, codeLike, markUp, wantsWords } from '../src/edit/batch/marks';
import { putWords, readWords } from '../src/edit/batch/wordput';
import type { WordJob } from '../src/edit/batch/words';
import { createLinearDimension } from '../src/edit/dim/create';
import { toCsv } from '../src/edit/extract';
import { withFieldTemplate } from '../src/edit/field/store';
import { EditSession } from '../src/edit/session';
import { plainFill } from '../src/edit/util/fill';
import { readXlsx, writeXlsx } from '../src/edit/util/xlsx';
import { writeDwg } from '../src/io/dwg/index';
import { readCadFile } from '../src/io/index';
import { parseCsv } from '../src/app/titleset';
import { TextEngine } from '../src/text/layout';
import type { FromWorker, ToWorker } from '../src/worker/protocol';
import { SheetDoc } from './titlesheet';

vi.mock('../src/app/fontstore', () => ({ loadFonts: async () => [] }));

let scope: { onmessage(ev: { data: ToWorker }): Promise<void>; postMessage(m: FromWorker): void };
class Bridge {
  onmessage?: (ev: { data: FromWorker }) => void;
  constructor() {
    scope.postMessage = (m) => queueMicrotask(() => this.onmessage?.({ data: m }));
  }
  postMessage(m: ToWorker): void {
    queueMicrotask(() => void scope.onmessage({ data: m }));
  }
  terminate(): void {}
}
beforeAll(async () => {
  scope = { postMessage: () => {} } as unknown as typeof scope;
  vi.stubGlobal('self', scope);
  vi.stubGlobal('Worker', Bridge);
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
  await import('../src/worker/engine.worker');
  return () => vi.unstubAllGlobals();
});
beforeEach(() => {
  for (const b of wordBooks()) dropBook(b.name);
});

const ko = (s: string): string => s;
const text = new TextEngine(null);

it('색 · 높이가 다른 토막과 쌓은 글 · 탭 · 잰 값은 표시로 보이고, 옮긴 글에 표시를 지키면 서식이 그 자리로 돌아간다', () => {
  const table: [string, 'mtext' | 'text' | 'dim', string, string, string][] = [
    ['{\\C1;방수} 마감', 'mtext', '{1>방수<1} 마감', 'Finish {1>waterproof<1}', 'Finish {\\C1;waterproof}'],
    ['두께 \\S1/2; 판', 'mtext', '두께 {1} 판', '{1} plate', '\\S1/2; plate'],
    ['\\pxqc;제목\\P1.\t항목', 'mtext', '제목\n1.{1}항목', 'Title\n1.{1}Item', '\\pxqc;Title\\P1.\tItem'],
    ['<> (마감)', 'dim', '{1} (마감)', 'finish {1}', 'finish <>'],
    ['\\{주\\} ∅', 'mtext', '{1}주{2} ∅', '{1}Note{2} ∅', '\\{Note\\} %%c'],
    ['%%u난간%%u %%c12', 'text', '{1>난간<1} ∅12', '∅12 {1>rail<1}', '%%c12 %%urail%%u'],
  ];
  expect(table.map(([src, mode]) => markUp(src, mode).text)).toEqual(table.map((t) => t[2]));
  expect(table.map(([src, mode, , to]) => buildWords(src, mode, to, { how: 'replace', gap: '' }))).toEqual(table.map((t) => t[4]));
  // 원문의 글자는 하나도 건드리지 않고 덧붙인다. 닫지 않은 서식은 옮긴 글까지 물들이지 않는다
  expect([buildWords('거실', 'mtext', 'LIVING', { how: 'below', gap: '' }), buildWords('1층\\P2층', 'mtext', '1F\n2F', { how: 'beside', gap: ' ' }), buildWords('거실 안내 \\C1;끝', 'mtext', 'Room guide {1>end<1}', { how: 'below', gap: '' })]).toEqual(['거실\\PLIVING', '1층 1F\\P2층 2F', '{거실 안내 \\C1;끝}\\PRoom guide {\\C1;end}']);
  expect([brokenMarks('{1>가<1} {2}', '{1>a<1} {2}'), brokenMarks('{1>가<1} {2}', '{1>a {2}'), brokenMarks('{1}가', '{1}a {1}'), brokenMarks('가', 'a {b')]).toEqual([[], ['<1}'], ['{1}'], ['{']]);
  expect(['A-101', 'THK 12', 'H-300x300', '1/100', 'SITE PLAN', '거실', 'D10@200'].map(codeLike)).toEqual([true, true, true, true, false, false, true]);
  expect([wantsWords('SITE PLAN', 'en'), wantsWords('거실', 'en'), wantsWords('거실', 'ko'), wantsWords('SITE PLAN', 'ko'), wantsWords('配管', 'ja')]).toEqual([false, true, false, true, true]);
});

it('엑셀 표는 글 그대로 오가고(줄바꿈 · 0으로 시작하는 수 · 수식처럼 생긴 글), 다른 프로그램이 저장한 공유 글과 나뉜 글도 읽는다', async () => {
  const rows = [['번호', '원문'], ['1', '1층\n<2층> & "가"'], ['2', '=0012'], ['3', '_x0041_\u0007'], ['', '1/2']];
  expect(await readXlsx(new Blob([(await writeXlsx(rows, [6, 40])) as BlobPart]))).toEqual(rows);
  const { buildZip } = await import('../src/edit/transmit/zip');
  const zip = (files: Record<string, string>): Promise<Uint8Array> => buildZip(Object.entries(files).map(([name, t]) => ({ name, data: new TextEncoder().encode(t) })));
  const other = await zip({
    'xl/workbook.xml': '<x:workbook><x:sheets><x:sheet name="a" sheetId="3" r:id="rId7"/></x:sheets></x:workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId7" Target="/xl/worksheets/sheet3.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><r><t>거</t></r><r><rPr/><t xml:space="preserve">실 </t></r><rPh sb="0" eb="1"><t>コ</t></rPh></si></sst>',
    'xl/worksheets/sheet3.xml': '<x:worksheet><x:sheetData><x:row r="1"><x:c r="B1" t="s"><x:v>0</x:v></x:c><x:c r="D1"><x:f>1+1</x:f><x:v>2</x:v></x:c></x:row></x:sheetData></x:worksheet>',
  });
  expect([await readXlsx(new Blob([other as BlobPart])), await readXlsx(new Blob(['글']))]).toEqual([[['', '거실 ', '', '2']], null]);
});

/** 모형: 칸에 든 이름, 여러 줄 문자, 같은 글 둘, 번호, 블록 안의 글(두 번 놓임), 속성, 필드, 잠긴 층 */
function plan(): { d: SheetDoc; at: Record<string, string> } {
  const d = new SheetDoc();
  const at: Record<string, string> = {};
  const { doc } = d;
  doc.layers.set(tableKey('잠김'), { ...doc.layers.get('0')!, name: '잠김', handle: d.session.newHandle(), locked: true } as never);
  d.rect([0, 0, 24, 8]);
  at.cell = d.text('주방', 2, 3, { h: 3 });
  at.many = d.mtext('{\\C1;방수} 마감', 0, 40, { h: 3 });
  at.a = d.text('거실', 0, 60, { h: 3 });
  at.b = d.text('거실', 100, 60, { h: 3 });
  at.no = d.text('A-101', 200, 60, { h: 3 });
  const place = d.block('문패', () => void (at.inner = d.text('난간', 0, 0, { h: 3 })));
  for (const x of [0, 50]) {
    d.at = { x, y: 90, s: 1, turn: 0 };
    place();
  }
  d.at = { x: 0, y: 120, s: 1, turn: 0 };
  const attrib = { ...entityDefaults(), type: 'ATTRIB', layer: '0', handle: d.session.newHandle(), insert: { x: 0, y: 120, z: 0 }, height: 3, text: '계단실', tag: '실명', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0, attFlags: 0 };
  at.att = d.block('이름표', () => void d.rect([0, 0, 60, 8]))({ attribs: [attrib] as never });
  at.field = d.add({ type: 'TEXT', insert: { x: 0, y: 150, z: 0 }, halign: 0, valign: 0, height: 3, text: '거실', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, xdata: withFieldTemplate(undefined, '%<\\AcVar Author>%', '거실') });
  at.lock = d.text('거실', 0, 180, { h: 3, layer: '잠김' });
  finalizeDocument(doc);
  return { d, at };
}
const fileOf = (name: string, d: SheetDoc): BatchFile => {
  const { data } = writeDwg(d.doc, { version: 'AC1032' });
  return { name, folder: '', size: data.length, arrayBuffer: async () => data.slice().buffer as ArrayBuffer };
};

it('도면들의 글을 같은 글끼리 한 줄로 모으고, 들인 표에서 깨지고 바뀌고 엇갈린 줄을 가려 말한 뒤, 고른 글만 바꾼 새 파일을 낸다', async () => {
  const { d, at } = plan();
  const other = new SheetDoc();
  other.text('거실', 0, 0);
  other.text('SITE PLAN', 0, 9);
  finalizeDocument(other.doc);
  const set = new WordSet(new EngineClient(''));
  set.add([fileOf('가.dwg', d), fileOf('나.dwg', other)]);
  await set.read();
  const out = set.table(ko, (n, i) => `{${i + 1}} ${n.kind} ${n.text}`);
  expect(out.rows.map((r) => r.join('|'))).toEqual(['1|주방||O||1|문자|가.dwg|', '2|{1>방수<1} 마감||O|{1} style 방수|1|문자|가.dwg|', '3|거실||O||5|문자|가.dwg, 나.dwg|', '4|A-101||X||1|문자|가.dwg|', '5|계단실||O||1|속성|가.dwg|', '6|난간||O||1|문자|가.dwg|', '7|SITE PLAN||X||1|문자|나.dwg|']);
  // 옮기는 사람이 줄을 섞고, 표시를 지우고, 원문을 고치고, 한 줄을 두 가지로 옮겼다
  const cells = (no: number, to: string, source = out.rows[no - 1]![1]!): string[] => [String(no), source, to, out.rows[no - 1]![3]!];
  const lines = [out.columns, cells(6, 'Handrail'), cells(3, 'LIVING ROOM'), cells(2, 'Waterproof finish'), cells(1, 'Kitchen', '주방 1'), cells(5, 'Stair'), cells(5, 'Staircase'), ['', '없는 글', 'x', 'O']];
  const got = set.take(parseCsv(toCsv({ columns: lines[0]!, rows: lines.slice(1) })), ko)!;
  expect(got).toEqual({ set: 2, blank: 0, broken: [{ no: '2', source: '{1>방수<1} 마감', marks: ['{1>', '<1}'] }], changed: [{ no: '1', source: '주방 1', now: '주방' }], clash: [{ source: '계단실', texts: ['Stair', 'Staircase'] }], strange: 1, missing: 0, apart: [], reshaped: 0, dated: [] });
  expect([set.pairs(), set.take([['가', '나']], ko)]).toEqual([[['거실', 'LIVING ROOM'], ['난간', 'Handrail']], null]);
  // 옮기지 않을 줄로 낸 것도 글을 채워 오면 넣고, 옮길 줄을 X로 바꿔 오면 뺀다
  set.take([out.columns, cells(7, 'PLAN'), [...cells(6, 'Handrail').slice(0, 3), 'X']], ko);
  expect(set.pairs().map(([a]) => a)).toEqual(['거실', 'SITE PLAN']);
  set.take([out.columns, [...cells(7, '').slice(0, 3), 'X'], cells(6, 'Handrail')], ko);
  const row = (no: number) => set.rows()[no - 1]!;
  set.set(row(2), '{1>Waterproof<1} finish');
  set.set(row(5), 'Stair');
  set.options.limit = 1;
  await set.run();
  expect(set.files.map((f) => [f.state, f.report?.refused, f.out.length])).toEqual([['done', undefined, 1], ['done', undefined, 1]]);
  const made = readCadFile(new Uint8Array(await set.files[0]!.out[0]!.blob.arrayBuffer()), 'a.dwg');
  const say = (h: string): string => (made.entityIndex.get(h) as TextEntity).text;
  const tag = (made.entityIndex.get(at.att!) as InsertEntity).attribs[0]!;
  expect([say(at.cell!), say(at.many!), say(at.a!), say(at.b!), say(at.no!), say(at.inner!), tag.text, tag.tag, say(at.field!), say(at.lock!)]).toEqual(['주방', '{\\C1;Waterproof} finish', 'LIVING ROOM', 'LIVING ROOM', 'A-101', 'Handrail', 'Stair', '실명', '거실', '거실']);
  expect(lineSheet(set.files, ko, plainFill).rows.filter((r) => r[6]).map((r) => r.join('|'))).toEqual(['가.dwg|모형|문자|거실|LIVING ROOM|넣지 않음|필드가 정하는 값', '가.dwg|모형|문자|거실|LIVING ROOM|넣지 않음|잠긴 도면층']);
});

it('용어집은 이름마다 짝을 남겨 다른 도면의 빈 줄을 채우고, 다른 번역이 있으면 알린다', () => {
  expect(addToBook('건축', [['거실', 'Living'], ['{1}가', 'a'], ['주방', 'Kitchen']])).toEqual({ added: 2, changed: [], broken: [['{1}가', 'a']], kept: false });
  expect(addToBook('건축', [['거실', 'LIVING ROOM']])).toEqual({ added: 0, changed: [['거실', 'Living', 'LIVING ROOM']], broken: [], kept: false });
  const set = new WordSet({} as never);
  const place = (t: string) => ({ at: t, kind: 'text', place: '', inBlock: false, text: t, notes: [] });
  set.add([{ name: '가.dwg', folder: '', size: 1, arrayBuffer: async () => new ArrayBuffer(1) }]);
  Object.assign(set.files[0]!, { sheet: { places: ['거실', '주방', '침실'].map(place), xrefs: [], idle: 0 } });
  (set as unknown as { list: null }).list = null;
  set.set(set.rows()[1]!, 'KIT.');
  const { filled, differs } = set.fill(wordBooks()[0]!.pairs);
  expect([filled, differs.map((x) => [x.row.key, x.book]), set.pairs()]).toEqual([1, [['주방', 'Kitchen']], [['거실', 'LIVING ROOM'], ['주방', 'KIT.']]]);
});

/** 글마다 한 줄인 도면 하나를 읽은 것 */
function sheetOf(places: (string | { text: string; hold: 'field' })[]): WordSet {
  const set = new WordSet({} as never);
  set.add([{ name: '가.dwg', folder: '', size: 1, arrayBuffer: async () => new ArrayBuffer(1) }]);
  Object.assign(set.files[0]!, { sheet: { places: places.map((p, i) => ({ at: String(i), kind: 'text', place: '', inBlock: false, layer: '0', notes: [], ...(typeof p === 'string' ? { text: p } : p) })), xrefs: [], idle: 0 } });
  (set as unknown as { list: null }).list = null;
  return set;
}

it('용어집에 띄어쓰기나 부호만 다른 원문이 있으면 그 짝으로 채우고 따로 답한다. 옮긴 글이 갈리면 채우지 않는다(809차)', () => {
  const set = sheetOf(['철근콘크리트', '방수 2 겹', '도 면 명', '욕실']);
  const { filled, loose } = set.fill([['철근 콘크리트', 'RC'], ['방수(2겹)', '2-PLY'], ['방수 2겹', '2 LAYERS'], ['도면명', 'TITLE'], ['욕실', 'BATH']]);
  expect([filled, loose.map((r) => r.key), set.pairs()]).toEqual([3, ['철근콘크리트', '도 면 명'], [['철근콘크리트', 'RC'], ['도 면 명', 'TITLE'], ['욕실', 'BATH']]]);
});

it('스프레드시트가 꼴을 바꾼 원문은 바뀐 것이 아니라 그 줄이고, 날짜가 된 옮긴 글은 넣지 않으며, 필드의 글은 옮길 줄로 내지 않는다(807차)', () => {
  const set = sheetOf(['0012', '1/50', '3-4호실', '현관', { text: '홍길동 설계', hold: 'field' }, { text: '현관', hold: 'field' }]);
  const out = set.table(ko, () => '');
  expect(out.rows.map((r) => [r[1], r[3], r[4], r[5]])).toEqual([['0012', 'X', '', '1'], ['1/50', 'X', '', '1'], ['3-4호실', 'O', '', '1'], ['현관', 'O', '', '2'], ['홍길동 설계', 'X', '필드나 식이 정하거나 내용이 잠긴 글이라 바꿀 수 없음', '1']]);
  const got = set.take([out.columns, ['1', '12', 'NO. 12'], ['2', 'Jan-50', '1:50'], ['3', '3-4호실', '4-Mar'], ['4', '현관', 'ENTRY']], ko)!;
  expect([got.set, got.reshaped, got.changed, got.dated]).toEqual([3, 2, [], [{ no: '3', source: '3-4호실', to: '4-Mar' }]]);
  expect(set.pairs()).toEqual([['0012', 'NO. 12'], ['1/50', '1:50'], ['현관', 'ENTRY']]);
  // 0012와 12가 함께 있으면 번호가 가리키는 줄에 넣는다
  const both = sheetOf(['12', '0012']);
  both.take([out.columns, ['1', '12', 'TWELVE'], ['2', '12', 'NO. 0012']], ko);
  expect(both.pairs()).toEqual([['12', 'TWELVE'], ['0012', 'NO. 0012']]);
});

it('수만 다른 글은 이미 옮긴 꼴로 채우고, 수의 쓰임을 알 수 없으면 비워 둔다. 표기가 갈린 글은 고른 글로 맞춘다(807차)', () => {
  const set = sheetOf(['두께 100 단열재', '두께 50 단열재', '3층 평면도', '2층 평면도', '11층 평면도', '1동 입구', '2동 입구', '100x100 기둥', '100x200 기둥', '도면명', '도 면 명', '{1>도면<1}명', 'P.S', 'PS']);
  const by = (key: string) => set.rows().find((r) => r.key === key)!;
  for (const [a, b] of [['두께 100 단열재', '100 thk insulation'], ['3층 평면도', '3RD FLOOR PLAN'], ['1동 입구', 'Gate A'], ['100x100 기둥', '100 sq. column']] as const) set.set(by(a), b);
  expect(set.fillNumbers().map((r) => [r.key, set.textOf(r)])).toEqual([['두께 50 단열재', '50 thk insulation'], ['2층 평면도', '2ND FLOOR PLAN'], ['11층 평면도', '11TH FLOOR PLAN']]);
  expect(set.fillNumbers([['1동 입구', '1 GATE']]).map((r) => set.textOf(r))).toEqual(['2 GATE']);
  set.options.tongue = 'same';
  expect(set.variants().map((l) => l.map((r) => r.key))).toEqual([['도면명', '도 면 명', '{1>도면<1}명'], ['P.S', 'PS']]);
  // 서식의 표시가 다른 줄은 저절로 맞추지 않는다
  expect([set.unify(by('도면명')), set.textOf(by('도 면 명')), set.textOf(by('{1>도면<1}명'))]).toEqual([1, '도면명', '']);
  // 맞출 줄을 이미 옮겼으면 그 번역을 지우지 않고 함께 쓴다
  set.set(by('PS'), 'POWER SOCKET');
  expect([set.unify(by('PS')), set.textOf(by('PS')), set.textOf(by('P.S'))]).toEqual([1, 'POWER SOCKET', 'POWER SOCKET']);
  expect(bookPairs([['번호', '원문', '옮긴 글'], ['1', '거실', 'Living'], ['2', '방', '']], ko)).toEqual([['거실', 'Living']]);
  expect(bookPairs([['거실', 'Living'], ["'=합", 'Sum']], ko)).toEqual([['거실', 'Living'], ['=합', 'Sum']]);
});

it('나눈 원문은 자리마다 다르게 들어가고, 나눈 표를 새 창에서 들이면 그대로 나뉘며, 열린 도면에 적은 것은 한 번에 되돌아간다(801차)', async () => {
  const { d, at } = plan();
  const other = new SheetDoc();
  const far = other.text('거실', 0, 0);
  finalizeDocument(other.doc);
  const session = new EditSession(d.doc, () => {});
  let gen = 0;
  const live = { stamp: () => gen, fix: async () => [], words: async () => ({ ...readWords(d.doc), source: { format: 'dwg' as const, version: 'AC1032', binary: true } }), put: async (job: WordJob) => (gen++, putWords(d.doc, session, job, text, 9).lines) };
  const make = async (): Promise<WordSet> => {
    const set = new WordSet(new EngineClient(''));
    set.add([{ ...fileOf('가.dwg', d), live }, fileOf('나.dwg', other)]);
    await set.read();
    return set;
  };
  const set = await make();
  const parts = () => set.rows().filter((r) => r.key === '거실');
  expect(set.ways(parts()[0]!)).toEqual([['layer', 2], ['file', 2], ['each', 5]]);
  set.set(parts()[0]!, 'LIVING');
  set.split('거실', 'file');
  // 나눌 때는 앞의 글에서 시작하고, 다르게 옮긴 원문은 용어집에 넣지 않는다
  expect(parts().map((r) => [noOf(r), partText(r, ko), set.textOf(r)])).toEqual([['3-1', '도면: 가.dwg', 'LIVING'], ['3-2', '도면: 나.dwg', 'LIVING']]);
  set.set(parts()[1]!, 'LOUNGE');
  set.set(set.rows()[0]!, 'Kitchen');
  expect(set.pairs()).toEqual([['주방', 'Kitchen']]);
  const { columns, rows } = set.table(ko, () => '');
  const next = await make();
  const got = next.take([columns, ...rows.reverse(), ['3-9', '거실', 'x', 'O', '', '', '', '', '도면: 다.dwg']], ko)!;
  expect([got.set, got.clash, got.apart, next.splits.get('거실')]).toEqual([3, [], [{ source: '거실', where: '도면: 다.dwg' }], 'file']);
  const say = (h: string): string => (d.doc.entityIndex.get(h) as TextEntity).text;
  await next.run();
  expect([next.files.map((f) => f.out.length), say(at.a!), (readCadFile(new Uint8Array(await next.files[1]!.out[0]!.blob.arrayBuffer()), 'a.dwg').entityIndex.get(far) as TextEntity).text]).toEqual([[0, 1], '거실', 'LOUNGE']);
  await next.put();
  expect([say(at.a!), say(at.b!), say(at.cell!), linesOf(next.files[0]!).filter((l) => !l.why).length]).toEqual(['LIVING', 'LIVING', 'Kitchen', 3]);
  session.undo();
  gen++;
  expect([say(at.a!), say(at.b!), say(at.cell!), next.stale(next.files[0]!)]).toEqual(['거실', '거실', '주방', true]);
  await next.read();
  next.split('거실', null);
  expect(next.rows().filter((r) => r.key === '거실').map((r) => [noOf(r), next.textOf(r)])).toEqual([['3', 'LIVING']]);
});

const job = (more: Partial<WordJob>): WordJob => ({ pairs: [], how: 'replace', gap: ' ', limit: 1, font: '', locked: false, ...more });
const put = (doc: CadDocument, more: Partial<WordJob>) => putWords(doc, new EditSession(doc, () => {}), job(more), text);

it('칸을 넘치면 고른 한도까지만 폭을 줄이고, 더 줄여야 하면 그대로 넣고 넘친다고 말하며, 이웃 글과 겹쳐도 말한다', () => {
  const build = (wide: number): { doc: CadDocument; h: string } => {
    const d = new SheetDoc();
    d.rect([0, 0, wide, 8]);
    const h = d.text('주방', 1, 3, { h: 3 });
    finalizeDocument(d.doc);
    return { doc: d.doc, h };
  };
  const run = (wide: number, limit: number): unknown[] => {
    const { doc, h } = build(wide);
    const { lines } = put(doc, { pairs: [['주방', 'Kitchen and pantry']], limit });
    const e = doc.entityIndex.get(h) as TextEntity;
    const [l] = lines;
    return [e.text, e.widthFactor === (l!.squeeze ?? 1), l!.squeeze !== undefined && l!.squeeze >= limit && l!.squeeze < 1, l!.over?.by];
  };
  expect([run(80, 0.6), run(40, 0.6), run(40, 1), run(20, 0.6)]).toEqual([['Kitchen and pantry', true, false, undefined], ['Kitchen and pantry', true, true, undefined], ['Kitchen and pantry', true, false, 'cell'], ['Kitchen and pantry', true, false, 'cell']]);
  const d = new SheetDoc();
  d.text('주방', 0, 0, { h: 3 });
  d.text('A-9', 20, 0, { h: 3 });
  finalizeDocument(d.doc);
  const { lines } = put(d.doc, { pairs: [['주방', 'Kitchen and pantry']] });
  expect(noticeText(lines[0]!, ko, plainFill)).toBe('이웃 글과 겹침: A-9');
  // 나란한 치수에 적은 글이 길어져 옆 치수의 글까지 가면 말한다. 폭은 줄이지 않는다(807차)
  const row = new SheetDoc();
  for (const x of [0, 10]) row.add({ ...createLinearDimension(row.doc, { x, y: 0, z: 0 }, { x: x + 10, y: 0, z: 0 }, { x, y: 5, z: 0 }), handle: row.session.newHandle(), text: x ? '' : '문' });
  finalizeDocument(row.doc);
  const wide = (to: string) => put(structuredClone(row.doc), { pairs: [['문', to]], limit: 0.5 }).lines.map((l) => [l.kind, l.over?.other, l.squeeze]);
  expect([wide('DR'), wide('SLIDING DOOR')]).toEqual([[['dim', undefined, undefined]], [['dim', '10', undefined]]]);
  // 칸의 아래에 자리가 없으면 폭이 아니라 높이가 모자란 것이다
  const low = put(build(200).doc, { pairs: [['주방', 'Kitchen']], how: 'below', limit: 0.5 }).lines[0]!;
  expect([noticeText(low, ko, plainFill), low.squeeze]).toEqual(['칸의 위나 아래로 나감', undefined]);
  // 문 위에 적은 이름의 아래에 덧붙이면 문의 선에 걸친다
  const door = new SheetDoc();
  door.rect([0, -5, 20, -1]);
  door.text('방화문', 2, 1, { h: 3 });
  finalizeDocument(door.doc);
  expect((['replace', 'below'] as const).map((how) => put(structuredClone(door.doc), { pairs: [['방화문', 'FIRE DOOR']], how }).lines[0]!.over?.by)).toEqual([undefined, 'line']);
});

it('여러 줄인 다중 지시선의 글이 옆 글을 덮으면 말한다: 여유는 글 상자가 아니라 글자 높이에서 잰다(827차)', () => {
  const d = new SheetDoc();
  d.add({
    type: 'MULTILEADER', leaderLineType: 1, leaderLineColor: { aci: 0 }, leaderLineWeight: -2, landing: true, dogleg: true, doglegLength: 1, arrowSize: 1, contentType: 2, textStyleHandle: '', textColor: { aci: 0 }, textFrame: false, blockColor: { aci: 0 }, blockScale: { x: 1, y: 1, z: 1 }, blockRotation: 0, blockConnection: 0, scale: 1,
    context: { scale: 1, contentBase: { x: 0, y: 0, z: 0 }, textHeight: 10, arrowSize: 1, landingGap: 1, leaders: [], text: { text: 'A\\PB\\PC', normal: { x: 0, y: 0, z: 1 }, styleHandle: '', location: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 }, rotation: 0, width: 0, height: 0, lineSpacingFactor: 1, lineSpacingStyle: 1, color: { aci: 0 }, attachment: 1, flowDirection: 1, bgColor: { aci: 0 }, bgScale: 1.5, bgFill: false } },
  });
  const wide = ((l) => l.maxX - l.minX)(text.layoutMText({ text: 'ABCDE', height: 10, width: 0, attachment: 1, lineSpacingStyle: 1, lineSpacingFactor: 1 } as never));
  // 글자 높이 10의 0.3배를 덮는다. 세 줄의 상자(40쯤)로 보면 0.15배 안이라 말하지 않았다
  d.text('옆', wide - 3, -18, { h: 10 });
  const over = put(d.doc, { pairs: [['A\nB\nC', 'ABCDE\nB\nC']] }).lines.map((l) => [l.kind, l.over?.by, l.over?.other]);
  expect(over).toEqual([['mleader', 'text', '옆']]);
});

it('한 줄 문자의 아래에는 같은 정렬의 새 문자를 한 줄 간격 아래에 두고 두 번 넣지 않으며, 한 줄 속성은 옆에 넣는다', () => {
  const { d, at } = plan();
  const { doc } = d;
  const more = { how: 'below' as const, gap: ' / ', pairs: [['거실', 'LIVING'], ['계단실', 'Stair']] as [string, string][] };
  const count = (): number => doc.blocks.get(MODEL_SPACE)!.entities.length;
  const n = count();
  const { lines, did } = put(doc, more);
  const added = did.adds.map(({ entity }) => entity as TextEntity);
  expect([count() - n, added.map((e) => [e.text, e.insert.x, +(60 - e.insert.y).toFixed(3)]), (doc.entityIndex.get(at.att!) as InsertEntity).attribs[0]!.text, (doc.entityIndex.get(at.a!) as TextEntity).text]).toEqual([2, [['LIVING', 0, 5], ['LIVING', 100, 5]], '계단실 / Stair', '거실']);
  expect(lines.map((l) => [l.how, l.why ?? ''])).toEqual([['below', ''], ['below', ''], ['beside', ''], ['below', 'field'], ['below', 'locked']]);
  expect(put(doc, { ...more, pairs: [['거실', 'LIVING']] }).lines.map((l) => l.why)).toEqual(['twice', 'twice', 'field', 'locked']);
});

it('도면의 SHX 글꼴이 못 그리는 글자는 넣지 않고 말하고, 글꼴을 고르면 그 글에만 쓴다', () => {
  const { d, at } = plan();
  const { doc } = d;
  Object.assign(doc.textStyles.get('STANDARD')!, { font: 'romans.shx', bigFont: 'whgtxt.shx', fontFamily: undefined });
  const pairs: [string, string][] = [['거실', '客厅'], ['{1>방수<1} 마감', '{1>防水<1} 饰面']];
  const held = put(structuredClone(doc), { pairs });
  expect(held.lines.map((l) => [l.why ?? '', l.letters ?? ''])).toEqual([['font', '饰'], ['font', '厅'], ['font', '厅'], ['field', ''], ['locked', '']]);
  const { did } = put(doc, { pairs, font: 'SimSun' });
  const e = doc.entityIndex.get(at.a!) as TextEntity;
  expect([did.styles.map((s) => [s.name, s.fontFamily, s.bigFont]), e.style, (doc.entityIndex.get(at.no!) as TextEntity).style, (doc.entityIndex.get(at.many!) as { text: string }).text]).toEqual([[['Standard SimSun', 'SimSun', '']], 'Standard SimSun', 'Standard', '{\\fSimSun|b0|i0|c0|p0;\\C1;防水}{\\fSimSun|b0|i0|c0|p0; 饰面}']);
});

it('넣은 것 말고 하나라도 다르면 다시 읽어 견줄 때 드러난다', async () => {
  const { d, at } = plan();
  const bytes = writeDwg(d.doc, { version: 'AC1032' }).data;
  const open = (b: Uint8Array): CadDocument => readCadFile(b, 'a.dwg');
  const after = async (spoil: (doc: CadDocument) => void): Promise<number[]> => {
    const doc = open(bytes);
    const { changes, did } = put(doc, { pairs: [['거실', 'LIVING'], ['{1>방수<1} 마감', '{1>Waterproof<1} finish']], how: 'below', gap: '' });
    spoil(doc);
    const r = await checkEdited(open(bytes), open(writeDwg(doc, { version: 'AC1032' }).data), changes, { words: did });
    return [r.extra.length, r.other, r.missed.length];
  };
  const edit = (doc: CadDocument, h: string, more: object): void => void Object.assign(doc.entityIndex.get(h)!, more, { dwgRaw: undefined });
  expect(await after(() => {})).toEqual([0, 0, 0]);
  const told = [await after((doc) => edit(doc, at.no!, { text: 'A-102' })), await after((doc) => edit(doc, at.many!, { text: '{\\C1;방수} 마감\\PWaterproof finish' })), await after((doc) => edit(doc, at.a!, { height: 4 })), await after((doc) => void doc.textStyles.set('X', { ...doc.textStyles.get('STANDARD')!, name: 'X', handle: 'F00' }))];
  expect(told.map((r) => r.reduce((a, b) => a + b) > 0)).toEqual([true, true, true, true]);
});

it('놓이지 않은 블록 안의 글은 뽑지 않고 세기만 하며, 블록 안의 글은 몇 번 놓였는지 말한다', () => {
  const { d } = plan();
  d.block('안 놓음', () => void d.text('숨은 글', 0, 0));
  const { places, idle } = readWords(d.doc);
  expect([idle, places.find((p) => p.text === '난간')!.uses, places.some((p) => p.text === '숨은 글')]).toEqual([1, 2, false]);
});
