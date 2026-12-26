/** 797차: 모형 하나에 늘어놓은 도면들 — 테두리 찾기, 도면마다 드는 것, 나눈 파일과 배치를 진짜 워커로 쓰고 다시 읽기, 테두리마다 한 쪽인 PDF, 테두리마다 점검과 비교 */
import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { CheckSet, findingText } from '../src/app/checkset';
import { notesOf, placeSheet, spaceText, wordsFor } from '../src/app/compareset';
import { EngineClient, EngineError } from '../src/app/engine';
import { layoutViewports } from '../src/app/paperinfo';
import { type CadDocument, type Entity, MODEL_SPACE, type TextEntity, entityDefaults, tableKey } from '../src/core/model';
import { finalizeDocument } from '../src/core/finalize';
import { PdfMaker } from '../src/convert/pdf-make';
import { NOTE_NO_FRAME } from '../src/convert/pdf-rules';
import { findSheets, paperOfFrame } from '../src/edit/batch/modelsheets';
import { fits } from '../src/edit/batch/titlewords';
import { AS_FOUND, onPaper, paperText, shrunk } from '../src/edit/batch/sheetpaper';
import { type SheetSide, pairSheets } from '../src/edit/compare/diff';
import { readFacts } from '../src/edit/check/facts';
import { createGroupOps, listGroups } from '../src/edit/util/groups';
import { writeDwg } from '../src/io/dwg/index';
import { readCadFile } from '../src/io/index';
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

/** 속성의 글. 자리는 용지 mm */
const values = (d: SheetDoc, no: string, name: string, scale: string, w: number): object[] =>
  ([['DWG_NO', no, 17], ['DWG_TITLE', name, 29], ['SCALE', scale, 41]] as const).map(([tag, text, y]) => {
    const { x: ox, y: oy, s, turn } = d.at;
    const [c, n] = [Math.cos(turn), Math.sin(turn)];
    return { ...entityDefaults(), type: 'ATTRIB', layer: '0', handle: d.session.newHandle(), insert: { x: ox + ((w - 80) * c - y * n) * s, y: oy + ((w - 80) * n + y * c) * s, z: 0 }, height: 3 * s, text, tag, rotation: turn, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0, attFlags: 0 };
  });

/** A1 1/100 두 장(틀이 블록인 것 · 글로 적은 표제란), 90도 돌린 A3 1/30 한 장, 표제란 없는 표지, 밖의 표와 묶음 상자, 걸친 것들 */
function drawing(more: { second?: string } = {}) {
  const d = new SheetDoc();
  const at: Record<string, string> = {};
  const frame = d.block('틀', () => {
    d.rect([0, 0, 841, 594]);
    d.rect([711, 14, 827, 50]);
  });
  const small = d.block('작은 표제란', () => void d.rect([290, 14, 406, 50]));
  d.at = { x: 0, y: 0, s: 100, turn: 0 };
  at.frame = frame({ attribs: values(d, 'A-102', '주단면도', '1/100', 841) as never });
  at.room = d.text('거실', 100, 300, { h: 2.5 });
  at.table = d.rect([50, 80, 450, 363]);
  at.out = d.line(30, 200, -25, 230);
  d.doc.layers.set(tableKey('꺼짐'), { ...d.doc.layers.get('0')!, name: '꺼짐', handle: d.session.newHandle(), off: true } as never);
  d.doc.layers.set(tableKey('안씀'), { ...d.doc.layers.get('0')!, name: '안씀', handle: d.session.newHandle() } as never);
  at.off = d.text('숨긴 글', 200, 200, { layer: '꺼짐' });
  d.at = { x: 95000, y: 0, s: 100, turn: 0 };
  at.border = d.rect([0, 0, 841, 594]);
  at.inner = d.rect([25, 10, 831, 584]);
  d.grid(700, 50, [40, 76], [12], [['.도면명', '1층 평면도'], ['.축척', '1/100'], ['.도면번호', more.second ?? 'A-101']]);
  at.b = d.text('침실', 100, 300, { h: 2.5 });
  at.both = d.line(-500, 300, 400, 300);
  d.at = { x: 0, y: -40000, s: 30, turn: Math.PI / 2 };
  at.third = d.rect([0, 0, 420, 297]);
  at.title = small({ attribs: values(d, 'A-103', '상세도', '1/30', 420) as never });
  at.c = d.text('DETAIL', 100, 200, { h: 2.5 });
  d.at = { x: 190000, y: 0, s: 100, turn: 0 };
  at.cover = d.rect([0, 0, 841, 594]);
  at.word = d.text('표지', 400, 300, { h: 12 });
  d.at = { x: 0, y: 0, s: 1, turn: 0 };
  at.group = d.rect([-3000, -3000, 280000, 63000]);
  d.at = { x: 60000, y: -40000, s: 100, turn: 0 };
  at.memo = d.text('메모', 0, 0);
  finalizeDocument(d.doc);
  return { d, at, doc: d.doc };
}
const engine = (): EngineClient => new EngineClient('fonts/');
const bytes = (doc: CadDocument): ArrayBuffer => writeDwg(doc, { version: 'AC1032' }).data.slice().buffer as ArrayBuffer;
const model = (doc: CadDocument): Entity[] => doc.blocks.get(MODEL_SPACE)!.entities;
const brief = (s: ReturnType<typeof findSheets>['sheets'][number]): string => `${s.number || '-'} ${s.name || '-'} | ${paperText(s)} | ${Math.round((s.turn * 180) / Math.PI)} | ${s.why.join()} | ${s.sure}`;

it('테두리마다 번호 · 용지 · 축척 · 까닭을 준다. 도면 안의 표와 밖의 것, 여럿을 두른 상자는 도면이 아니다', () => {
  const { doc, d } = drawing();
  expect(findSheets(doc).sheets.map(brief)).toEqual(['A-102 주단면도 | A1 · 1/100 | 0 | title,paper,twin | true', 'A-101 1층 평면도 | A1 · 1/100 | 0 | title,paper,border,twin | true', '- - | A1 · 1/100 | 0 | paper,twin | true', 'A-103 상세도 | A3 · 1/30 | 90 | title,paper | true']);
  // 표제란만 있고 테두리가 없는 것은 어디인지 말한다
  d.at = { x: 300000, y: -40000, s: 100, turn: 0 };
  d.block('표제란만', () => void d.rect([0, 0, 116, 36]))({ attribs: values(d, 'A-900', '틀 없음', '', 200) as never });
  expect(findSheets(doc).bare.map((b) => b.number)).toEqual(['A-900']);
});

it('표제란이 하나도 없으면 용지와 크기가 같은 겹 네모만 도면으로 보고, 하나만 맞는 것은 묻는다', () => {
  const s = new SheetDoc();
  s.rect([0, 0, 420, 297]);
  s.rect([15, 10, 410, 287]);
  s.text('PLAN', 100, 100, { h: 2.5 });
  s.rect([600, 0, 1020, 200]);
  expect(findSheets(s.doc).sheets.map(brief)).toEqual(['- - | A3 · 1/1 | 0 | paper,border | true']);
  const lone = new SheetDoc();
  lone.rect([0, 0, 420, 297]);
  lone.text('PLAN', 100, 100, { h: 2.5 });
  expect(findSheets(lone.doc).sheets.map(brief)).toEqual(['- - | A3 · 1/1 | 0 | paper | false']);
});

it('행과 열로 맞붙은 도면은 변이 한 줄로 이어져 있어도 하나씩 가른다. A4 두 장을 A3 한 장으로 보지 않는다', () => {
  const s = new SheetDoc();
  const title = s.block('표제란', () => void s.rect([180, 10, 290, 46]));
  ['1', '2', '3', '4'].forEach((n, i) => {
    s.at = { x: (i % 2) * 297, y: i < 2 ? 210 : 0, s: 1, turn: 0 };
    title({ attribs: values(s, `P-${n}`, `도면 ${n}`, '1/1', 297) as never });
  });
  s.at = { x: 0, y: 0, s: 1, turn: 0 };
  for (const y of [0, 210, 420]) s.line(0, y, 594, y);
  for (const x of [0, 297, 594]) s.line(x, 0, x, 420);
  expect(findSheets(s.doc).sheets.map((x) => `${x.number} ${paperText(x)}`)).toEqual(['P-1 A4 · 1/1', 'P-2 A4 · 1/1', 'P-3 A4 · 1/1', 'P-4 A4 · 1/1']);
});

it('축척이 다른 도면이 섞여 있어도 글로 적은 표제란을 모두 읽는다', () => {
  const s = new SheetDoc();
  // 글자 높이로 잰 자리가 서로 같은 두 도면: 칸 하나로 기억하면 뒤의 것을 놓친다
  for (const [no, k] of [['A-1', 30], ['A-2', 50]] as const) {
    s.at = { x: 0, y: -7000 * k, s: k, turn: 0 };
    s.rect([0, 0, 841, 594]);
    s.grid(700, 50, [40, 76], [12], [['.도면명', '평면도'], ['.축척', `1/${k}`], ['.도면번호', no]]);
  }
  expect(findSheets(s.doc).sheets.map((x) => `${x.number} ${paperText(x)}`)).toEqual(['A-1 A1 · 1/30', 'A-2 A1 · 1/50']);
});

it('표제란 옆 회사 칸의 전화번호는 어느 칸의 값도 아니다', () => {
  expect((['sheet', 'name', 'design', 'number'] as const).map((r) => fits(r, 'TEL. 02-123-4567'))).toEqual([false, false, false, false]);
  expect([fits('name', '전화 2층 배선도'), fits('sheet', '3 / 24'), fits('number', 'TEL-01')]).toEqual([true, true, true]);
});

it('용지는 적힌 축척을, 없으면 글자의 크기를 따른다. 다른 용지에 놓으면 축척이 얼마가 되는지 말한다', () => {
  const at = (told: number[], text: number) => ((f) => `${f.paper.key} 1/${f.denom} ${f.exact}`)(paperOfFrame(84100, 59400, [1], told, text));
  expect([at([100], 0), at([200], 0), at([], 250), at([], 500), at([100, 200], 0)]).toEqual(['A1 1/100 true', 'A3 1/200 true', 'A1 1/100 true', 'A3 1/200 true', 'A1 1/100 true']);
  // 도곽만 보이는 것과, 미터로 그린 것
  expect([paperOfFrame(80600, 57400, [1], [100], 0), paperOfFrame(420.5, 297, [0.001, 1], [500], 0)].map((f) => `${f.paper.key} 1/${f.denom} ${f.exact}`)).toEqual(['A1 1/100 false', 'A1 1/500 true']);
  const s = findSheets(drawing().doc).sheets[0]!;
  const to = onPaper(s, 'A3');
  expect([paperText(s, to), shrunk(s, to), onPaper(s, '') === s, to.paper, +to.per.toFixed(3)]).toEqual(['A1 1/100 → A3 1/200', true, true, { key: 'A3', w: 420, h: 297 }, 200.238]);
});

it('나눈 파일에는 그 도면의 것만 들고, 걸친 것은 그대로, 두 도면에 걸친 것은 둘 다에 든다. 다시 읽어 같을 때만 낸다', async () => {
  const { at, doc, d } = drawing();
  // 그룹은 그 도면에 든 객체로 다시 묶는다. 하나만 남으면 묶지 않는다(799차)
  for (const [name, ...h] of [['가구', at.room, at.table], ['걸침', at.room, at.both, at.b], ['하나만', at.room, at.b], ['상세', at.third, at.c]]) d.session.commit({ label: 'G', ops: createGroupOps(doc, name!, '', h as string[], () => d.session.newHandle())!.ops });
  const e = engine();
  const { docId } = await e.open('모음.dwg', bytes(doc));
  const found = await e.modelSheets(docId);
  expect(found.sheets.map((s) => s.number)).toEqual(['A-102', 'A-101', '', 'A-103']);
  expect(await e.sheetParts(docId, [0, 1, 2, 3])).toEqual({ sheets: [{ n: 6, over: 2, shared: 1 }, { n: 16, over: 1, shared: 1 }, { n: 2, over: 0, shared: 0 }, { n: 3, over: 0, shared: 0 }], outside: 2, blind: 0 });
  const [first, third] = [await e.sheetCut(docId, [0, 1, 2, 3], 0, AS_FOUND, 'same'), await e.sheetCut(docId, [0, 3], 1, AS_FOUND, { format: 'dxf', version: 'AC1027' })];
  expect([first.report.refused, first.report.wrote, third.report.refused, third.report.wrote]).toEqual([undefined, { format: 'dwg', version: 'AC1032', binary: false }, undefined, { format: 'dxf', version: 'AC1027' }]);
  const got = readCadFile(new Uint8Array(first.data!), 'a.dwg');
  expect(model(got).map((x) => x.handle).sort()).toEqual([at.frame, at.room, at.table, at.out, at.off, at.both].sort());
  // 쓰는 것만 따라가고, 열면 그 도면이 보이고, 자리는 처음 그대로다
  const view = got.vports.find((v) => v.name.toUpperCase() === '*ACTIVE')!;
  expect([[...got.blocks.values()].some((b) => b.name === '작은 표제란'), got.layers.has('안씀'), got.layers.get(tableKey('꺼짐'))!.off, Math.round(view.center.x), view.height > 59400]).toEqual([false, false, true, 42050, true]);
  const turned = readCadFile(new Uint8Array(third.data!), 'a.dxf');
  expect([got, turned].map((x) => listGroups(x).map((g) => [g.name, ...g.group.entities]))).toEqual([[['가구', at.room, at.table], ['걸침', at.room, at.both]], [['상세', at.third, at.c]]]);
  // 90도 돌려 놓인 A3는 세로로 420이다
  expect([model(turned).map((x) => x.handle).sort(), turned.vports.find((v) => v.name.toUpperCase() === '*ACTIVE')!.height >= 420 * 30]).toEqual([[at.third, at.title, at.c].sort(), true]);
  // 고친 도면에서 찾아 둔 것은 쓰지 않는다
  e.edit(docId, [{ kind: 'remove', block: MODEL_SPACE, entity: model(doc)[0]!, index: 0 }]);
  await expect(e.sheetParts(docId, [0])).rejects.toMatchObject({ code: 'stale' });
  expect(new EngineError('stale', '').code).toBe('stale');
});

it('배치로 만들면 도면마다 잠근 뷰포트 하나가 그 테두리를 그 축척으로 본다. 돌린 도면은 바로 선다', async () => {
  const { doc } = drawing();
  const e = engine();
  const { docId } = await e.open('모음.dwg', bytes(doc));
  await e.modelSheets(docId);
  const { data, report } = await e.sheetLayouts(docId, [1, 0, 3], ['A-101 1층 평면도', 'A-102: 주단면도', 'A-101 1층 평면도'], [AS_FOUND, AS_FOUND, AS_FOUND], 'same');
  expect([report.refused, report.names, report.dashes]).toEqual([undefined, ['A-101 1층 평면도', 'A-102- 주단면도', 'A-101 1층 평면도 (2)'], false]);
  const got = readCadFile(new Uint8Array(data!), 'a.dwg');
  const seen = got.layouts.filter((l) => l.name.startsWith('A-')).map((l) => {
    const [v, ...more] = layoutViewports(got, l);
    return [l.plot.paperName, more.length, Math.round(v!.viewHeight / v!.height), !!(v!.flags & 0x4000), Math.round((v!.twistAngle * 180) / Math.PI), v!.layer];
  });
  expect(seen).toEqual([['ISO_full_bleed_A1_(841.00_x_594.00_MM)', 0, 100, true, 0, 'Defpoints'], ['ISO_full_bleed_A1_(841.00_x_594.00_MM)', 0, 100, true, 0, 'Defpoints'], ['ISO_full_bleed_A3_(420.00_x_297.00_MM)', 0, 30, true, 270, 'Defpoints']]);
  expect(model(got)).toHaveLength(model(doc).length);
});

it('여러 도면의 PDF에서 모형의 테두리마다 한 쪽: 번호의 차례, 그 용지, 바로 세워, 책갈피에 이름', async () => {
  const run = async (doc: CadDocument) => {
    const data = bytes(doc);
    const r = await new PdfMaker(engine()).make({ name: '모음.dwg', size: data.byteLength }, data, { range: 'sheets', color: 'drawing' }, () => {});
    return { ...r, text: Buffer.from(await r.blob.arrayBuffer()).toString('latin1'), raw: Buffer.from(await r.blob.arrayBuffer()) };
  };
  const { text, raw, ...r } = await run(drawing().doc);
  const mm = [...text.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [m[1], m[2]].map((v) => Math.round((Number(v) * 25.4) / 72)).join('×'));
  const hex = (s: string): string => `FEFF${[...s].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}`;
  expect([r.pages, r.range, mm, [...text.matchAll(/\/Title <([0-9A-Fa-f]+)> \/Parent/g)].map((m) => m[1])]).toEqual([4, 'sheets', ['841×594', '841×594', '420×297', '841×594'], [hex('A-101 1층 평면도'), hex('A-102 주단면도'), hex('A-103 상세도')]]);
  // 돌린 도면의 테두리가 쪽의 네 변에 놓인다
  const pages = [...text.matchAll(/<< \/Length (\d+) \/Filter \/FlateDecode >>\nstream\n/g)].map((m) => inflateSync(raw.subarray(m.index! + m[0].length, m.index! + m[0].length + Number(m[1]))).toString('latin1')).filter((t) => t.startsWith('1 1 1 rg'));
  const pts = [...pages[2]!.matchAll(/(-?[\d.]+) (-?[\d.]+) (?:m|l)\b/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
  const has = (x: number, y: number): boolean => pts.some(([a, b]) => Math.abs(a - x) < 0.5 && Math.abs(b - y) < 0.5);
  expect([has(0, 0), has(1190.55, 0), has(1190.55, 841.89), has(0, 841.89)]).toEqual([true, true, true, true]);
  const none = new SheetDoc();
  none.line(0, 0, 100, 50);
  expect(((x) => [x.range, x.notes.includes(NOTE_NO_FRAME)])(await run(none.doc))).toEqual(['model', true]);
});

it('한 파일 안에서 번호가 겹친 도면을 점검이 찾는다: 같은 표제란 블록이 테두리마다 하나면 이름표가 아니다', () => {
  const s = new SheetDoc();
  const frame = s.block('틀', () => void s.rect([0, 0, 420, 297]));
  ['A-1', 'A-2', 'A-1'].forEach((no, i) => {
    s.at = { x: i * 500, y: 0, s: 1, turn: 0 };
    frame({ attribs: values(s, no, '평면도', '1/1', 420) as never });
  });
  finalizeDocument(s.doc);
  const set = new CheckSet({} as never);
  set.add([{ name: '모음.dwg', folder: '', size: 1, arrayBuffer: async () => new ArrayBuffer(0) }], []);
  Object.assign(set.files[0]!, { facts: readFacts(s.doc), state: 'done' });
  set.gather();
  const fill = (t: string, ...v: string[]): string => v.reduce((x, y, i) => x.replaceAll(`{${i}}`, y), t);
  expect(set.findings.filter((f) => f.kind === 'number').map((f) => findingText(f, (x) => x, fill))).toEqual(['A-1 번호가 모음.dwg (Model #3)에도 있음', 'A-1 번호가 모음.dwg (Model #1)에도 있음']);
});

it('여러 도면 비교는 한 파일에 든 도면도 번호로 짝지어 바뀐 도면만 센다. 모형에서 놓인 자리만 달라진 것은 바뀐 것이 아니다', async () => {
  const [old, now] = [drawing(), drawing({ second: 'A-105' })];
  const edit = model(now.doc).find((e) => e.handle === now.at.c) as TextEntity;
  edit.text = 'DETAIL 2';
  // 첫 장을 통째로 옮긴다. 두 도면에 걸친 선은 남는다
  for (const h of [now.at.room, now.at.off]) ((t) => (t.insert = { ...t.insert, y: t.insert.y + 100000 }))(model(now.doc).find((e) => e.handle === h) as TextEntity);
  const drop = [now.at.table, now.at.out, now.at.both];
  for (const x of [old, now]) x.doc.blocks.get(MODEL_SPACE)!.entities = model(x.doc).filter((e) => !drop.includes(e.handle) && e.handle !== x.at.group);
  const f = model(now.doc).find((e) => e.handle === now.at.frame) as Extract<Entity, { type: 'INSERT' }>;
  f.insert = { ...f.insert, y: f.insert.y + 100000 };
  for (const a of f.attribs) a.insert = { ...a.insert, y: a.insert.y + 100000 };
  const d = await engine().diff({ name: 'a.dwg', data: bytes(old.doc) }, { name: 'b.dwg', data: bytes(now.doc) }, { props: 0 });
  const w = wordsFor(d, (x) => x);
  expect(d.sheets).toEqual({ pairs: 3, added: [{ number: 'A-105', name: '1층 평면도' }], removed: [{ number: 'A-101', name: '1층 평면도' }] });
  expect(d.spaces.filter((s) => s.rows.length || s.whole).map((s) => `${spaceText(s, (x) => x)}: ${s.rows.map((r) => w.about(r)).join()}`)).toEqual(['도면 A-103 상세도: 글 DETAIL → DETAIL 2']);
  expect(notesOf(d, w).slice(0, 3)).toEqual(['모형에 든 도면을 테두리마다 비교함: 3장 가운데 1장 바뀜 (A-103 상세도)', '새 도면: A-105 1층 평면도', '지워진 도면: A-101 1층 평면도']);
  const file = { name: 'b.dwg', folder: '', size: 1, arrayBuffer: async () => new ArrayBuffer(0) };
  expect(placeSheet([{ id: 1, before: file, after: file, state: 'done', progress: 1, diff: d }], (x) => x).rows.map((r) => r[2])).toEqual(['도면 A-103 상세도']);
});

it('번호가 겹치면 자리가 가까운 것끼리, 번호가 없으면 이름이나 같은 자리로 짝짓는다', () => {
  const side = (l: [string, string, number][]): SheetSide['list'] => l.map(([number, name, x]) => ({ number, name, corners: [0, 1, 1, 0].map((k, i) => ({ x: x + k * 100, y: i > 1 ? 70 : 0 })), keep: new Set<string>() }));
  expect(pairSheets(side([['A-1', '', 0], ['A-1', '', 200], ['', '표지', 400], ['', '', 600], ['B', '', 800]]), side([['a-1', '', 210], ['A-1', '', 5], ['', '표지', 900], ['', '', 600.5], ['C', '', 800]]))).toEqual([[1, 0], [0, 1], [2, 2], [3, 3]]);
});
