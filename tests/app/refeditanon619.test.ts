// @vitest-environment jsdom
/**
 * 619차: 참조 편집 저장(REFCLOSE — 외부 참조)이 이름 없는 블록(*U)을 가리키는 블록 참조를 되쓸 때 원래 *U 블록을 아무도 쓰지 않는 채
 * 외부 참조 도면에 남기는지. 618차가 되쓰기를 정의 복사기(`edit/layertools/clone.ts` `DefinitionCopier`)로 바꾼 뒤에도 복사기의 이름 없는
 * 블록 갈래는 늘 새 이름(`anonName`)으로 만들어(이름 있는 블록은 받는 도면 것을 씀), 바뀐 블록 참조는 새 *U를 가리키고 원래 *U는 남는다.
 * AutoCAD 근거: REFCLOSE 저장은 바뀜을 참조 원본 도면에 되쓰고(블록이면 「the block definition is redefined」), 쓰지 않는 이름 없는 블록은
 * 도면을 열 때 블록 표에서 지워진다(「About Anonymous Blocks」 — 참조한 이름 없는 블록은 지우지 않음, 번호는 세션마다 바뀔 수 있음).
 * - 셈(꼴마다 따로, 진짜 명령): 외부 참조 도면 모형 공간에 이름 없는 블록 *U619(안에 LINE)의 참조를 두고 현재 도면에 진짜 XATTACH →
 *   (진짜 REFEDIT → 진짜 MOVE → 진짜 REFCLOSE 저장)을 되풀이 — 저장마다 외부 참조 도면의 쓰지 않는 이름 없는 블록(배치·이름 있는 블록에서
 *   닿지 않는 `*` 블록): ① 블록 참조 하나(세 번 · DXF 저장 → 다시 읽기) · ② 중첩 이름 없는 블록(*U619 안에 *U7 참조 — 두 번).
 * - 견줌(고치기 전에도 같을 것): ③ 같은 *U619를 가리키는 참조 둘 가운데 하나만 옮김 — 다른 참조가 *U619를 그대로 씀 · ④ 이름 있는 블록 B619.
 * - 세는 길: 618차 refeditblock618 틀(두 도면 탭·XATTACH 명령행 판·가짜 엔진 save) 그대로. 참조 편집 세션·띠·0.25초 시계는 모듈 하나에
 *   하나라 앱 하나를 이 파일에서 함께 쓰고 시험마다 두 도면 탭(외부 참조 도면·현재 도면)을 새로 연다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, BlockRecord, CadDocument, Entity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerBlkXrefCommands } from '../../src/app/blkcmds-xref';
import { registerModifyCommands } from '../../src/app/modify';
import { refEditSession, registerRefEditCommands } from '../../src/app/refedit';
import { scriptVars } from '../../src/app/script';
import { EditSession } from '../../src/edit/session';
import { writeDxf } from '../../src/io/dxf/writer';
import { readCadFile } from '../../src/io/index';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

/** XATTACH가 고를 파일과 외부 참조로 열 도면(618차 꼴) */
const picked = vi.hoisted(() => ({ file: null as File | null, xdoc: null as CadDocument | null }));

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
// 참조 편집은 등록할 때 저장(save)을 감싸고, 외부 참조 저장은 save로 파일을 짓는다(618차 꼴 — 작은 DXF 바이트). 그 뒤 build는 가짜가 던져
// 「외부 참조 도면을 저장하지 못했습니다」가 찍히지만, 외부 참조 도면 문서(applyOps)는 그 앞에 바뀐다 — 셈은 그 문서로
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  class SaveEngine extends FakeEngine {
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
  }
  return { ...(await orig<object>()), EngineClient: SaveEngine };
});
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), download: vi.fn() }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/blkcmds-io', async (orig) => ({ ...(await orig<object>()), pickOneFile: async () => picked.file }));
vi.mock('../../src/app/refs', async (orig) => {
  const o = await orig<typeof import('../../src/app/refs')>();
  const linked = () => ({ name: picked.file?.name ?? '', docId: 0, doc: picked.xdoc, scene: { bounds: null, dispose: () => {} }, layers: [] });
  return {
    ...o,
    linkXrefFiles: async (_app: unknown, files: File[]) => files.map((f) => f.name),
    // XATTACH는 연결한 파일을 블록 이름 '?'로 찾고(567차 꼴), REFEDIT는 외부 참조 블록 X619로 찾는다
    xrefOfDoc: (doc: CadDocument, key: string) => (key === '?' || key === 'X619' ? linked() : o.xrefOfDoc(doc, key)),
    expandXrefBounds: () => {},
    linkPdfFiles: async (_app: unknown, files: File[]) => ({ linked: files.map((f) => f.name), failed: [] }),
    renderPdfPages: async () => ({ rendered: 0, failed: [] }),
  };
});
vi.mock('../../src/app/pdfraster', () => ({
  openPdf: async () => ({ pdf: { numPages: 1, getPage: async () => ({ getViewport: () => ({ width: 612, height: 792 }) }) }, close: async () => {} }),
  rasterPage: async () => null,
}));
// 참조 편집 대화 상자: 맨 위 수준(외부 참조 X619)·자동 고르기·고유 이름
vi.mock('../../src/app/refedit-ui', async (orig) => ({
  ...(await orig<object>()),
  refEditDialog: async () => ({ index: 0, mode: 'auto', settings: { unique: true, attdefs: false, lock: false } }),
}));

HTMLCanvasElement.prototype.getContext = (() => null) as never;

/** ① 이름 없는 블록 참조 하나 · ② 중첩 이름 없는 블록 · ③ 같은 이름 없는 블록 참조 둘 · ④ 이름 있는 블록 */
type Shape = 'anon' | 'nested' | 'shared' | 'named';

const XN = 'X619';
const ANON = '*U619';
const INNER = '*U7';
const BLK = 'B619';
const LAYOUT = /^\*(MODEL|PAPER)_SPACE/i;

/** 이 파일이 함께 쓰는 앱(머리말 끝 줄 — 참조 편집 시계는 모듈에 하나)과 그 보기 요소 */
let shared: { h: RealApp; el: HTMLElement } | null = null;
let nextId = 10;

afterEach(() => {
  scriptVars.CMDDIA = 1;
  picked.file = null;
  picked.xdoc = null;
  vi.restoreAllMocks();
  document.body.replaceChildren(...(shared ? [shared.el] : []));
});

function theApp(): RealApp {
  if (shared) return shared.h;
  const h = makeApp();
  registerModifyCommands(h.app);
  registerBlkXrefCommands(h.app);
  registerRefEditCommands(h.app);
  // 참조 편집 띠(RefEditBar)는 보기 요소에 붙는다 — 가짜 보기에 진짜 DOM 요소를 준다
  const el = document.body.appendChild(document.createElement('div'));
  (h.app.view as unknown as { el: HTMLElement }).el = el;
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  shared = { h, el };
  return h;
}

/** 새 도면 탭(활성) */
function openTab(h: RealApp, name: string): DocState {
  const doc = createNewDocument('metric');
  const st = new DocState(nextId++, doc, name, 0, 0);
  st.session = new EditSession(doc, () => {});
  bindCommitHooks(h.app, st);
  h.app.docs.push(st);
  h.app.activate(st);
  return st;
}

const blockOf = (e: Entity): string => ((e.type === 'INSERT' || e.type === 'DIMENSION' || e.type === 'ACAD_TABLE') && e.block ? tableKey(e.block) : '');

/** 쓰지 않는 이름 없는 블록 — 배치·이름 있는 블록에서 블록 참조를 따라 닿지 않는 `*` 블록(대문자, 차례대로) */
function unusedAnon(doc: CadDocument): string[] {
  const reach = new Set<string>();
  const todo: string[] = [];
  for (const b of doc.blocks.values()) {
    const k = tableKey(b.name);
    if (!k.startsWith('*') || LAYOUT.test(k)) {
      reach.add(k);
      todo.push(k);
    }
  }
  while (todo.length) {
    for (const e of doc.blocks.get(todo.pop()!)?.entities ?? []) {
      const r = blockOf(e);
      if (r && doc.blocks.has(r) && !reach.has(r)) {
        reach.add(r);
        todo.push(r);
      }
    }
  }
  return [...doc.blocks.values()].map((b) => tableKey(b.name)).filter((k) => !reach.has(k)).sort();
}

/** 이름 없는 블록 수(배치 블록 빼고) */
const anonCount = (doc: CadDocument): number => [...doc.blocks.values()].filter((b) => b.name.startsWith('*') && !LAYOUT.test(b.name)).length;

/** 표에 없는 블록을 가리키는 참조 · 정의 없는 이름 없는 블록 레코드 */
function missingBlocks(doc: CadDocument): string[] {
  const out: string[] = [];
  for (const b of doc.blocks.values())
    for (const e of b.entities) {
      const r = blockOf(e);
      if (r && !doc.blocks.has(r)) out.push(`block:${r}`);
    }
  for (const k of doc.blockRecords.keys()) if (k.startsWith('*') && !LAYOUT.test(k) && !doc.blocks.has(k)) out.push(`record:${k}`);
  return out.sort();
}

const typesIn = (doc: CadDocument, key: string): string[] => (doc.blocks.get(tableKey(key))?.entities ?? []).map((e) => e.type).sort();
const modelOf = (doc: CadDocument): Entity[] => doc.blocks.get(MODEL_SPACE)!.entities;
type Ins = Entity & { block: string; insert: { x: number; y: number } };
const insertsIn = (list: Entity[]): Ins[] => list.filter((e) => e.type === 'INSERT') as Ins[];
/** 외부 참조 도면 모형 공간 블록 참조들이 가리키는 블록(모형 차례) */
const refBlocks = (doc: CadDocument): string[] => insertsIn(modelOf(doc)).map((e) => e.block);

async function send(h: RealApp, t: string): Promise<void> {
  h.app.submitInput(t);
  await settle();
}

/** 프롬프트 앞머리를 기다렸다가 답한다 */
async function answer(h: RealApp, prefix: string, text: string): Promise<void> {
  await vi.waitFor(() => expect(h.cmd.prompt, `「${prefix}」 물음`).toMatch(new RegExp(`^${prefix}`)));
  await send(h, text);
}

function insertAt(block: string, x: number, y: number): Entity {
  return {
    type: 'INSERT',
    ...entityDefaults(),
    handle: '',
    block,
    insert: { x, y, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    rotation: 0,
    columnCount: 1,
    rowCount: 1,
    columnSpacing: 0,
    rowSpacing: 0,
    attribs: [],
  } as Entity;
}

function add(st: DocState, e: Entity): void {
  e.handle = st.session.newHandle();
  e.owner = st.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  st.session.commit({ label: 'ADD619', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
}

/** 블록 정의 하나(`*`로 시작하면 이름 없는 블록 — 플래그 1) */
function defineBlock(st: DocState, name: string, list: Entity[]): void {
  const s = st.session;
  const recH = s.newHandle();
  const flags = name.startsWith('*') ? 1 : 0;
  const entities = list.map((e) => {
    const c = structuredClone(e);
    c.handle = s.newHandle();
    c.owner = recH;
    return c;
  });
  const record: BlockRecord = { name, handle: recH, flags, insertUnits: 0, explodable: true, scalable: true };
  const def: BlockDef = { name, handle: s.newHandle(), recordHandle: recH, basePoint: { x: 0, y: 0, z: 0 }, flags, entities, endHandle: s.newHandle() };
  s.commit({
    label: 'SETUP619',
    ops: [
      { kind: 'blockRecord', key: tableKey(name), before: null, after: record },
      { kind: 'blockDef', key: tableKey(name), before: null, after: def },
    ],
  });
}

interface Setup {
  h: RealApp;
  dst: DocState;
  xdoc: CadDocument;
}

/** 외부 참조 도면 탭에 그 꼴의 블록과 참조를 짓고, 현재 도면 탭을 열어 진짜 XATTACH(CMDDIA 0 — 파일 X619.dwg = 외부 참조 도면 탭의 문서)로 0,0에 부착 */
async function setup(shape: Shape): Promise<Setup> {
  const h = theApp();
  const x = openTab(h, 't619.dwg');
  const top = shape === 'named' ? BLK : ANON;
  if (shape === 'nested') {
    defineBlock(x, INNER, [line(0, 0, 50, 0)]);
    defineBlock(x, ANON, [insertAt(INNER, 0, 10)]);
  } else defineBlock(x, top, [line(0, 0, 50, 0)]);
  add(x, insertAt(top, 0, 0));
  if (shape === 'shared') add(x, insertAt(ANON, 0, 30));
  expect(unusedAnon(x.doc), '외부 참조 도면은 쓰지 않는 이름 없는 블록 0').toEqual([]);
  expect(missingBlocks(x.doc)).toEqual([]);
  const dst = openTab(h, 'u619.dwg');
  scriptVars.CMDDIA = 0;
  picked.file = { name: `${XN}.dwg`, arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File;
  picked.xdoc = x.doc;
  void h.app.run('XATTACH');
  await settle();
  await send(h, '0,0');
  await answer(h, 'X 축척 비율 입력', '');
  await answer(h, '회전 각도 지정', '');
  await settle();
  expect((dst.doc.blocks.get(XN)?.flags ?? 0) & 4, '부착한 외부 참조 블록').toBe(4);
  expect(modelOf(dst.doc).map((e) => e.type), '현재 도면 모형은 외부 참조 하나').toEqual(['INSERT']);
  return { h, dst, xdoc: x.doc };
}

/** 진짜 REFEDIT(외부 참조 X619 — 두 번 누르기 꼴 인자) → 작업 세트의 블록 참조들(모형 차례) */
async function refEdit(s: Setup): Promise<Ins[]> {
  const xr = modelOf(s.dst.doc).find((e) => e.type === 'INSERT' && tableKey(e.block) === XN)!;
  await s.h.app.run('REFEDIT', `${xr.handle}@0,0`);
  await settle();
  expect(refEditSession(s.dst), '참조 편집 중').not.toBeNull();
  return insertsIn(modelOf(s.dst.doc).filter((e) => e.handle !== xr.handle));
}

/** 진짜 MOVE(고른 작업 객체 10,0) → 진짜 REFCLOSE 저장 */
async function moveAndSave(s: Setup, handle: string): Promise<void> {
  const { h, dst } = s;
  const mark = h.out().length;
  h.app.setSelection([handle]);
  const run = h.app.run('MOVE');
  await answer(h, '기준점 지정', '0,0');
  await answer(h, '두 번째 점 지정', '10,0');
  await run;
  await settle();
  expect(dst.session.undoTop()?.label, '옮김 한 단계').toBe('MOVE');
  await h.app.run('REFCLOSE', 'S');
  await settle();
  expect(refEditSession(dst), '참조 편집 끝').toBeNull();
  expect(h.out().slice(mark).join('\n'), '저장 알림 — 바뀜 하나').toMatch(/변경 사항\(바뀜 1, 새로 0, 지움 0\)/);
}

describe('619차 셈 — 진짜 REFCLOSE 저장을 되풀이: 외부 참조 도면의 쓰지 않는 이름 없는 블록(꼴마다)', () => {
  it('① 이름 없는 블록 *U619 참조 하나 — 옮겨 저장 세 번: 저장마다 쓰지 않는 이름 없는 블록 0·참조는 LINE 든 이름 없는 블록 하나·DXF 다시 읽어도 같음', async () => {
    const s = await setup('anon');
    const seen: { xref: string[]; host: string[]; anon: number; types: string[] }[] = [];
    for (let i = 0; i < 3; i++) {
      const [ins] = await refEdit(s);
      await moveAndSave(s, ins!.handle);
      seen.push({ xref: unusedAnon(s.xdoc), host: unusedAnon(s.dst.doc), anon: anonCount(s.xdoc), types: typesIn(s.xdoc, refBlocks(s.xdoc)[0]!) });
    }
    expect(seen, '저장마다(외부 참조 도면·현재 도면)').toEqual(Array.from({ length: 3 }, () => ({ xref: [], host: [], anon: 1, types: ['LINE'] })));
    expect(insertsIn(modelOf(s.xdoc))[0]!.insert.x, '세 번 옮김').toBeCloseTo(30, 9);
    expect(missingBlocks(s.xdoc)).toEqual([]);
    const back = readCadFile(writeDxf(s.xdoc, { version: 'AC1032' }).data, 'x.dxf');
    expect({ unused: unusedAnon(back), anon: anonCount(back), types: typesIn(back, refBlocks(back)[0]!), missing: missingBlocks(back) }).toEqual({
      unused: [],
      anon: 1,
      types: ['LINE'],
      missing: [],
    });
  });

  it('② 중첩 이름 없는 블록(*U619 안에 *U7 참조) — 옮겨 저장 두 번: 저장마다 쓰지 않는 이름 없는 블록 0·안쪽 블록은 LINE', async () => {
    const s = await setup('nested');
    const seen: { xref: string[]; host: string[]; anon: number; outer: string[]; inner: string[] }[] = [];
    for (let i = 0; i < 2; i++) {
      const [ins] = await refEdit(s);
      await moveAndSave(s, ins!.handle);
      const outer = refBlocks(s.xdoc)[0]!;
      const innerRef = insertsIn(s.xdoc.blocks.get(tableKey(outer))!.entities)[0];
      seen.push({ xref: unusedAnon(s.xdoc), host: unusedAnon(s.dst.doc), anon: anonCount(s.xdoc), outer: typesIn(s.xdoc, outer), inner: innerRef ? typesIn(s.xdoc, innerRef.block) : [] });
    }
    expect(seen, '저장마다(외부 참조 도면·현재 도면)').toEqual(Array.from({ length: 2 }, () => ({ xref: [], host: [], anon: 2, outer: ['INSERT'], inner: ['LINE'] })));
    expect(missingBlocks(s.xdoc)).toEqual([]);
  });
});

describe('619차 견줌(고치기 전에도 같을 것)', () => {
  it('③ 같은 *U619를 가리키는 참조 둘 가운데 하나만 옮겨 저장 — *U619는 다른 참조가 그대로 쓰고 쓰지 않는 이름 없는 블록 0', async () => {
    const s = await setup('shared');
    const work = await refEdit(s);
    expect(work.length, '작업 세트의 블록 참조 둘').toBe(2);
    await moveAndSave(s, work.find((e) => Math.abs(e.insert.y) < 1e-9)!.handle);
    const [moved, other] = insertsIn(modelOf(s.xdoc));
    expect(moved!.insert.x).toBeCloseTo(10, 9);
    expect(other!.insert.y).toBeCloseTo(30, 9);
    expect(other!.block, '옮기지 않은 참조').toBe(ANON);
    expect(typesIn(s.xdoc, ANON)).toEqual(['LINE']);
    expect(typesIn(s.xdoc, moved!.block)).toEqual(['LINE']);
    expect(unusedAnon(s.xdoc)).toEqual([]);
    expect(unusedAnon(s.dst.doc)).toEqual([]);
    expect(missingBlocks(s.xdoc)).toEqual([]);
  });

  it('④ 이름 있는 블록 B619 — 옮겨 저장 세 번: 참조는 B619 그대로·쓰지 않는 이름 없는 블록 0', async () => {
    const s = await setup('named');
    const seen: { xref: string[]; host: string[]; block: string; types: string[] }[] = [];
    for (let i = 0; i < 3; i++) {
      const [ins] = await refEdit(s);
      await moveAndSave(s, ins!.handle);
      seen.push({ xref: unusedAnon(s.xdoc), host: unusedAnon(s.dst.doc), block: refBlocks(s.xdoc)[0]!, types: typesIn(s.xdoc, BLK) });
    }
    expect(seen).toEqual(Array.from({ length: 3 }, () => ({ xref: [], host: [], block: BLK, types: ['LINE'] })));
    expect(anonCount(s.xdoc)).toBe(0);
    expect(missingBlocks(s.xdoc)).toEqual([]);
  });
});
