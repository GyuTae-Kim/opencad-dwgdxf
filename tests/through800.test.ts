/** 800차: 칸의 선과 이름이 외부 참조에 든 표제란을 여러 도면을 다루는 창들이 읽는지(진짜 워커로 쓰고 읽음), 모형의 테두리가 참조에 있어도 바뀐 도면만 세는지, 도면 안의 네모를 묻는지 */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { type BatchFile, BatchRun } from '../src/app/batchrun';
import { CheckSet } from '../src/app/checkset';
import { CompareSet, notesOf, wordsFor } from '../src/app/compareset';
import { EngineClient } from '../src/app/engine';
import { QtySet } from '../src/app/qtyset';
import { SendSet } from '../src/app/sendset';
import { SheetList } from '../src/app/sheetlist';
import { TitleSet } from '../src/app/titleset';
import { NOTE_NO_FRAME, NOTE_XREF } from '../src/convert/pdf-rules';
import { tableKey } from '../src/core/model';
import { finalizeDocument } from '../src/core/finalize';
import { findSheets } from '../src/edit/batch/modelsheets';
import { writeDwg } from '../src/io/dwg/index';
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
const stub = (): void => {
  vi.stubGlobal('self', scope);
  vi.stubGlobal('Worker', Bridge);
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
};
beforeAll(async () => {
  scope = { postMessage: () => {} } as unknown as typeof scope;
  stub();
  await import('../src/worker/engine.worker');
});
beforeEach(stub);
afterAll(() => vi.unstubAllGlobals());

const fileOf = (name: string, d: SheetDoc): BatchFile => {
  finalizeDocument(d.doc);
  const { data } = writeDwg(d.doc, { version: 'AC1018' });
  return { name, folder: '', size: data.length, arrayBuffer: async () => data.slice().buffer as ArrayBuffer };
};
/** 표제란의 칸 셋: 이름은 왼쪽, 값은 오른쪽 */
const ROWS = ['도면번호', '도면명', '공사명'];
const frame = (): SheetDoc => {
  const d = new SheetDoc();
  d.rect([0, 0, 420, 297]);
  ROWS.forEach((t, i) => {
    d.rect([280, 10 + i * 10, 410, 20 + i * 10]);
    d.line(310, 10 + i * 10, 310, 20 + i * 10);
    d.text(t, 295, 15 + i * 10, { align: 1 });
  });
  d.text('한빛동 신축', 360, 35, { h: 3, align: 1 });
  return d;
};
const xref = (d: SheetDoc, name: string): ReturnType<SheetDoc['block']> => {
  const place = d.block(name, () => {});
  Object.assign(d.doc.blocks.get(tableKey(name))!, { flags: 4, xrefPath: `.\\${name}.dwg` });
  return place;
};
/** 틀은 참조이고 번호와 이름만 배치에 적은 도면 */
const sheet = (no: string, name: string): SheetDoc => {
  const d = new SheetDoc();
  d.into = d.layout;
  xref(d, '틀')({});
  d.text(no, 360, 15, { h: 3, align: 1 });
  d.text(name, 360, 25, { h: 3, align: 1 });
  return d;
};

it('칸의 이름이 외부 참조에 있어도, 그 파일을 함께 넣으면 목록 · 점검 · 보낼 묶음이 번호와 이름을 안다', async () => {
  const plans = [fileOf('가.dwg', sheet('A-101', '1층 평면도')), fileOf('나.dwg', sheet('A-101', '2층 평면도'))];
  const engine = new EngineClient('');
  const qty = new QtySet(engine);
  qty.add(plans);
  await qty.run();
  const list = new SheetList(qty);
  const seen = (): string[] => list.rows().map((r) => `${r.file.file.name} ${r.title.place} ${r.values.number} ${r.values.name}`);
  expect(seen()).toEqual([]);
  // 틀을 나중에 넣어도 다시 본다. 틀은 번호가 적히지 않아 도면이 아니다
  qty.add([fileOf('틀.dwg', frame())]);
  await qty.run();
  expect(seen()).toEqual(['가.dwg 배치 1 A-101 1층 평면도', '나.dwg 배치 1 A-101 2층 평면도']);
  expect(qty.files[0]!.facts!.titles[0]!.cells.map((c) => `${c.tag} ${c.value} ${c.hold ?? ''}`)).toEqual(['도면번호 A-101 ', '도면명 1층 평면도 ', '공사명 한빛동 신축 xref']);

  const all = [...plans, fileOf('틀.dwg', frame())];
  const check = new CheckSet(engine);
  check.add(all, []);
  await check.run();
  const twice = check.findings.filter((f) => f.kind === 'number');
  expect(twice.map((f) => [f.file!.file.name, f.mine, f.spot!.place, f.spot!.handles.length > 1])).toEqual([['가.dwg', 'A-101', '배치 1', true], ['나.dwg', 'A-101', '배치 1', true]]);

  const send = new SendSet(engine);
  send.options.rule = '{번호} {이름}';
  send.add(all);
  await send.read();
  expect(send.plan().rows.map((r) => r.path)).toEqual(['A-101 1층 평면도.dwg', 'A-101 2층 평면도.dwg', '틀.dwg']);
});

it('모형의 테두리가 외부 참조여도 그 파일을 넣은 묶음이면 테두리마다 비교하고, 넣지 않으면 모형을 통째로 비교한다', async () => {
  const model = (second: string): BatchFile => {
    const d = new SheetDoc();
    const place = xref(d, '틀');
    ['A-101', 'A-102', 'A-103'].forEach((no, i) => {
      d.at = { x: i * 60000, y: 0, s: 100, turn: 0 };
      place();
      d.text(no, 360, 15, { h: 3, align: 1 });
      d.text(i === 1 ? second : '평면도', 360, 25, { h: 3, align: 1 });
      d.text('거실', 100, 200);
    });
    return fileOf('모음.dwg', d);
  };
  const run = async (more: BatchFile[]): Promise<string[]> => {
    const set = new CompareSet(new EngineClient(''));
    set.add('before', [model('입면도'), ...more]);
    set.add('after', [model('단면도'), ...more]);
    await set.run({ props: 0 });
    const r = set.rows.find((x) => x.after?.name === '모음.dwg')!;
    return notesOf(r.diff!, wordsFor(r.diff));
  };
  expect(await run([])).toEqual([]);
  expect(await run([fileOf('틀.dwg', frame())])).toEqual(['모형에 든 도면을 테두리마다 비교함: 3장 가운데 1장 바뀜 (A-102 단면도)']);
});

it('틀이 참조에 있는 도면도 표제란 고치기에서 칸으로 보고 고쳐 내고, 바꾸기의 PDF는 그 틀을 그려 테두리마다 쪽을 나눈다(802차)', async () => {
  const engine = new EngineClient('');
  const set = new TitleSet(engine);
  set.add([fileOf('가.dwg', sheet('A-101', '1층 평면도')), fileOf('틀.dwg', frame())]);
  await set.read();
  const cells = (): string[] => set.grid().map(({ file, row }) => `${file.file.name}: ${row.cells.map((c) => `${c.tag} ${c.value} ${c.hold ?? ''}`).join(' | ')}`);
  expect(cells()).toEqual(['가.dwg: 도면번호 A-101  | 도면명 1층 평면도  | 공사명 한빛동 신축 xref']);
  const [line] = set.grid();
  expect([set.set(line!, line!.row.cells[0]!, 'A-201'), set.set(line!, line!.row.cells[2]!, '다른 공사')]).toEqual([true, false]);
  await set.run();
  const again = new TitleSet(engine);
  again.add([{ name: '가.dwg', folder: '', size: 1, arrayBuffer: () => set.files[0]!.out[0]!.blob.arrayBuffer() }, fileOf('틀.dwg', frame())]);
  await again.read();
  expect(again.grid()[0]!.row.cells.map((c) => c.value)).toEqual(['A-201', '1층 평면도', '한빛동 신축']);

  const model = new SheetDoc();
  const place = xref(model, '틀');
  ['A-101', 'A-102', 'A-103'].forEach((no, i) => {
    model.at = { x: i * 60000, y: 0, s: 100, turn: 0 };
    place();
    model.text(no, 360, 15, { h: 3, align: 1 });
    model.text('평면도', 360, 25, { h: 3, align: 1 });
  });
  const pdf = async (more: BatchFile[]): Promise<unknown[]> => {
    const run = new BatchRun(new EngineClient(''));
    run.add([fileOf('모음.dwg', model), ...more]);
    for (const r of run.rows.slice(1)) r.on = false;
    await run.run({ edits: null, target: null, pdf: { range: 'sheets', color: 'mono' } });
    return [run.rows[0]!.pages, run.rows[0]!.notes.filter((n) => n === NOTE_XREF || n === NOTE_NO_FRAME)];
  };
  expect([await pdf([]), await pdf([fileOf('틀.dwg', frame())])]).toEqual([[1, [NOTE_NO_FRAME, NOTE_XREF]], [3, []]]);
});

it('모서리 표시뿐인 틀 안에 용지 비의 겹네모를 그려도 확실한 도면이라고 하지 않고, 떨어져 놓인 표지는 전처럼 확실하다', () => {
  const build = (loose: boolean, x: number): boolean[] => {
    const d = new SheetDoc();
    d.at = { x: 0, y: 0, s: 10, turn: 0 };
    const corners = (): void => {
      for (const [a, b, i, j] of [[0, 0, 1, 1], [630, 0, -1, 1], [630, 594, -1, -1], [0, 594, 1, -1]] as const) {
        d.line(a, b, a + 25 * i, b);
        d.line(a, b, a, b + 25 * j);
      }
      d.text('도면번호 : A-108', 480, 17);
      d.text('도면명 : 배치도', 480, 29);
      d.rect([470, 10, 620, 40]);
    };
    if (loose) corners();
    else d.block('틀', corners)();
    d.rect([x, 60, x + 297, 270]);
    d.rect([x + 5, 65, x + 292, 265]);
    return findSheets(d.doc).sheets.filter((s) => !s.title).map((s) => s.sure);
  };
  expect([build(false, 20), build(true, 20), build(false, 900), build(true, 1500)]).toEqual([[false], [false], [true], [true]]);
});
