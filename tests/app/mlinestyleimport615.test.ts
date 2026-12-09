// @vitest-environment jsdom
/**
 * 615차: 다른 도면·파일에서 객체를 들여오는 길이 여러 줄 스타일을 들여오는지 — ROADMAP 「다음 후보(613차 …)」.
 * 정의 복사기(`edit/layertools/clone.ts` `DefinitionCopier`)의 여러 줄(MLINE) 갈래는 이 도면에 같은 이름의 여러 줄 스타일이 없으면
 * 이 도면의 STANDARD로 바꿨다(원본 스타일의 요소는 버림). 붙여넣기(`app/pastedeps.ts` `copyDependencies`)만 맨 위 여러 줄을 따로
 * 원본 스타일로 들여왔다(`MLineStyleCopier`) — 파일을 블록으로 들여오기·템플릿 배치·블록 안 여러 줄은 그 길을 타지 않았다(코드 셈).
 * - 셈(꼴마다 따로, 진짜 명령): 원본 도면(t.dwg — 여러 줄 스타일 WALL615: 요소 셋, STANDARD는 둘)에서 진짜 MLINE으로 지은 여러 줄을
 *   ① IMPORT(파일 → 블록 — `app/filecmds-export.ts`)로 들여온 블록 안 ② COPYCLIP → PASTECLIP한 블록 참조의 블록 안
 *   ③ LAYOUT 템플릿(T — `app/layoutcmds-file.ts` `importLayoutOps`)으로 들여온 배치 안 — 여러 줄이 가리키는 스타일 「이름/요소 수」·
 *   표에 없는 이름.
 * - 결과: IMPORT한 도면의 DXF 저장 → 다시 읽기 · 명령 취소 한 번(블록·들여온 스타일이 함께 빠짐).
 * - 견줌(고치기 전에도 같을 것): 맨 위 여러 줄 붙여넣기(`copyDependencies`가 이미 들여옴) · 대상 도면에 같은 이름 스타일이 있으면 대상 것(IMPORT).
 * - 세는 길: 613차 compareexport613 틀(원본 정의·진짜 MLINE·대상 도면 탭) + 457차 cancel457의 IMPORT 꼴(파일 고르기·엔진 열기 바꿔 끼움) +
 *   612차 compareimport612의 COPYCLIP → PASTECLIP + LAYOUT T는 FILEDIA 0의 이름 묻기(이번 세션에 연 도면 이름으로 찾음).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, BlockRecord, CadDocument, DictionaryObject, Entity, InsertEntity, MLineEntity, MLineStyleObject } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, normalizeHandle, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerFileExportCommands } from '../../src/app/filecmds-export';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerLayoutCommands } from '../../src/app/layoutcmds';
import { registerMLineCommands } from '../../src/app/mlinecmds';
import { registerModifyCommands } from '../../src/app/modify';
import { scriptVars } from '../../src/app/script';
import { listMLineStyles } from '../../src/edit/mline/style';
import { EditSession } from '../../src/edit/session';
import { writeDxf } from '../../src/io/dxf/writer';
import { readCadFile } from '../../src/io/index';
import { type RealApp, makeApp, settle } from '../polish/real-app';

/** IMPORT가 고를 파일(파일 고르기 창 대신 — cancel457 꼴) */
const ctl = vi.hoisted(() => ({ file: null as File | null }));

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/drawingfiles', async (orig) => ({ ...(await orig<object>()), pickFiles: async () => (ctl.file ? [ctl.file] : []) }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;

const WALL = 'WALL615';
const BLK = 'B615';
const PAPER = tableKey('*Paper_Space');

afterEach(() => {
  scriptVars.FILEDIA = 1;
  ctl.file = null;
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** ACAD_MLINESTYLE 사전 */
function mlineDict(doc: CadDocument): DictionaryObject {
  const h = [...(doc.objects.get(doc.rootDictionary!) as DictionaryObject).entries].find(([k]) => k === 'ACAD_MLINESTYLE')![1];
  return doc.objects.get(h) as DictionaryObject;
}

/** 여러 줄 스타일 name을 STANDARD 사본으로 넣는다(offsets — 요소 간격) */
function addStyle(doc: CadDocument, name: string, handle: string, offsets: number[]): void {
  const std = listMLineStyles(doc)[0]!.style;
  const s: MLineStyleObject = { ...structuredClone(std), handle, name, elements: offsets.map((offset) => ({ ...structuredClone(std.elements[0]!), offset })) };
  doc.objects.set(s.handle, s);
  mlineDict(doc).entries.set(name, s.handle);
}

/** 원본 도면 정의: 여러 줄 스타일 WALL615(요소 셋 — 1·0·-1, STANDARD는 둘)을 현재 여러 줄 스타일로 */
function sourceDefs(doc: CadDocument): void {
  addStyle(doc, WALL, 'F6151', [1, 0, -1]);
  doc.header.set('$CMLSTYLE', WALL);
}

/** 여러 줄이 가리키는 스타일 「이름/요소 수」(표에 없으면 ?) */
function mlStyle(doc: CadDocument, e: Entity | undefined): string {
  if (e?.type !== 'MLINE') return `(${e?.type ?? '없음'})`;
  const s = listMLineStyles(doc).find((x) => tableKey(x.name) === tableKey(e.styleName));
  return s ? `${s.name}/${s.style.elements.length}` : '?';
}

/** 표에 없는 여러 줄 스타일 이름·핸들을 가리키는 여러 줄(모든 블록 — 613차 셈의 MLINE 갈래) */
function missing(doc: CadDocument): string[] {
  const styles = listMLineStyles(doc);
  const out: string[] = [];
  for (const b of doc.blocks.values())
    for (const e of b.entities)
      if (e.type === 'MLINE') {
        const s = styles.find((x) => tableKey(x.name) === tableKey(e.styleName));
        if (!s || (e.styleHandle && normalizeHandle(s.style.handle) !== normalizeHandle(e.styleHandle))) out.push(`${b.name}:${e.styleName}`);
      }
  return out;
}

const firstMLine = (doc: CadDocument, key: string): Entity | undefined => doc.blocks.get(key)?.entities.find((e) => e.type === 'MLINE');
const styleNames = (doc: CadDocument): string[] => listMLineStyles(doc).map((s) => s.name);

async function send(h: RealApp, t: string): Promise<void> {
  h.app.submitInput(t);
  await settle();
}

/** 프롬프트 앞머리를 기다렸다가 답한다 */
async function answer(h: RealApp, prefix: string, text: string): Promise<void> {
  await vi.waitFor(() => expect(h.cmd.prompt, `「${prefix}」 물음`).toMatch(new RegExp(`^${prefix}`)));
  await send(h, text);
}

interface Setup {
  h: RealApp;
  dst: DocState;
  /** 원본 모형의 맨 위 여러 줄 · 블록 B615 참조 */
  top: string;
  ins: string;
}

/**
 * 원본 도면(t.dwg — 처음 활성)에 진짜 MLINE으로 여러 줄을 짓고, 그 사본을 블록 B615(모형에 참조 하나)와 배치 Layout1에 둔 뒤
 * 정의 없는 대상 도면(u615.dwg)을 열어 활성으로. before는 대상 도면을 미리 바꾸는 자리(견줌)
 */
async function setup(before?: (doc: CadDocument) => void): Promise<Setup> {
  const h = makeApp(sourceDefs);
  registerModifyCommands(h.app);
  registerMLineCommands(h.app);
  registerFileExportCommands(h.app, (c) => h.app.register(c));
  registerLayoutCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.dynOn = false;
  void h.app.run('MLINE');
  await answer(h, '시작점 지정', '0,0');
  await answer(h, '다음 점 지정', '100,0');
  await answer(h, '다음 점 지정', '');
  const ml = h.doc.blocks.get(MODEL_SPACE)!.entities.find((e): e is MLineEntity => e.type === 'MLINE')!;
  expect(mlStyle(h.doc, ml), '원본 여러 줄').toBe(`${WALL}/3`);
  const s = h.st.session;
  const copy = (owner: string, paper: boolean): MLineEntity => {
    const c = structuredClone(ml);
    c.handle = s.newHandle();
    c.owner = owner;
    if (paper) c.paperSpace = true;
    else delete c.paperSpace;
    return c;
  };
  const recH = s.newHandle();
  const record: BlockRecord = { name: BLK, handle: recH, flags: 0, insertUnits: 0, explodable: true, scalable: true };
  const def: BlockDef = { name: BLK, handle: s.newHandle(), recordHandle: recH, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [copy(recH, false)], endHandle: s.newHandle() };
  const ins: InsertEntity = {
    ...entityDefaults(),
    type: 'INSERT',
    handle: s.newHandle(),
    owner: h.doc.blocks.get(MODEL_SPACE)!.recordHandle,
    block: BLK,
    insert: { x: 0, y: 50, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    rotation: 0,
    columnCount: 1,
    rowCount: 1,
    columnSpacing: 0,
    rowSpacing: 0,
    attribs: [],
  };
  s.commit({
    label: 'SETUP615',
    ops: [
      { kind: 'blockRecord', key: BLK, before: null, after: record },
      { kind: 'blockDef', key: BLK, before: null, after: def },
      { kind: 'add', block: MODEL_SPACE, entity: ins },
      { kind: 'add', block: PAPER, entity: copy(h.doc.blocks.get(PAPER)!.recordHandle, true) },
    ],
  });
  expect(mlStyle(h.doc, firstMLine(h.doc, BLK)), '원본 블록 안 여러 줄').toBe(`${WALL}/3`);
  expect(mlStyle(h.doc, firstMLine(h.doc, PAPER)), '원본 배치 여러 줄').toBe(`${WALL}/3`);
  expect(missing(h.doc), '원본 도면은 표가 맞음').toEqual([]);
  const doc2 = createNewDocument('metric');
  before?.(doc2);
  const dst = new DocState(2, doc2, 'u615.dwg', 0, 0);
  dst.session = new EditSession(doc2, () => {});
  bindCommitHooks(h.app, dst);
  h.app.docs.push(dst);
  h.app.activate(dst);
  expect(missing(dst.doc), '대상 도면은 표가 맞음').toEqual([]);
  return { h, dst, top: ml.handle, ins: ins.handle };
}

/** 고를 도면 파일(jsdom File에 arrayBuffer — cancel457 꼴) */
function drawingFile(name: string): File {
  const f = new File(['0'], name);
  Object.defineProperty(f, 'arrayBuffer', { configurable: true, value: async () => new ArrayBuffer(4) });
  return f;
}

/** 워커가 돌려준 것처럼(열기 결과 — cancel457 꼴) */
const opened = (docId: number, doc: CadDocument) => ({ docId, doc, readMs: 0, model: { ms: 0, list: { minX: 0, minY: 0, maxX: 10, maxY: 10, entities: [] } } });

/** 진짜 IMPORT: 원본 도면(t.dwg 문서)을 파일 m615.dwg로 읽은 것처럼 — 블록 M615(뒤 INSERT는 이 시험 앱에 없어 곧 끝남) */
async function importFile(c: Setup): Promise<void> {
  Object.assign(c.h.engine, { open: vi.fn(async () => opened(615, c.h.doc)), closeDoc: vi.fn() });
  ctl.file = drawingFile('m615.dwg');
  await c.h.app.run('IMPORT');
  await settle();
  expect(c.dst.session.undoTop()?.label, 'IMPORT 한 단계').toBe('IMPORT');
}
const IMPORTED = tableKey('m615');

/** 진짜 COPYCLIP(원본에서 handle 하나 고름) → 대상에서 PASTECLIP(612차 꼴) */
async function pasteClip(c: Setup, handle: string): Promise<void> {
  c.h.app.activate(c.h.st);
  c.h.st.selection.add(handle);
  await c.h.app.run('COPYCLIP');
  c.h.app.activate(c.dst);
  const run = c.h.app.run('PASTECLIP');
  await answer(c.h, '삽입점 지정', '0,0');
  await run;
  await settle();
}

/** 진짜 LAYOUT 템플릿(T): FILEDIA 0이면 이름으로 묻는다 — 이번 세션에 연 원본 도면 t.dwg의 Layout1 */
async function layoutTemplate(c: Setup): Promise<CadDocument['layouts'][number]> {
  scriptVars.FILEDIA = 0;
  const run = c.h.app.run('LAYOUT', 'T');
  await answer(c.h, '템플릿 파일 이름 입력', 't.dwg');
  await answer(c.h, '배치 이름 입력', '');
  await run;
  await settle();
  const l = c.dst.doc.layouts.find((x) => x.name === 'Layout1 (2)');
  expect(l, '들여온 배치(같은 이름이 있어 Layout1 (2))').toBeTruthy();
  return l!;
}

describe('615차 셈 — 들여온 여러 줄이 원본 여러 줄 스타일을 가리키는지(꼴마다 진짜 명령)', () => {
  it('① IMPORT(파일 → 블록): 들여온 블록 안 여러 줄이 WALL615/3·표에 없는 이름 0', async () => {
    const c = await setup();
    await importFile(c);
    expect(mlStyle(c.dst.doc, firstMLine(c.dst.doc, IMPORTED))).toBe(`${WALL}/3`);
    expect(missing(c.dst.doc)).toEqual([]);
  });

  it('② COPYCLIP → PASTECLIP 블록 참조: 들여온 블록 B615 안 여러 줄이 WALL615/3·표에 없는 이름 0', async () => {
    const c = await setup();
    await pasteClip(c, c.ins);
    expect(c.dst.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.type)).toEqual(['INSERT']);
    expect(mlStyle(c.dst.doc, firstMLine(c.dst.doc, BLK))).toBe(`${WALL}/3`);
    expect(missing(c.dst.doc)).toEqual([]);
  });

  it('③ LAYOUT 템플릿(T): 들여온 배치 안 여러 줄이 WALL615/3·표에 없는 이름 0', async () => {
    const c = await setup();
    const l = await layoutTemplate(c);
    expect(mlStyle(c.dst.doc, firstMLine(c.dst.doc, tableKey(l.blockName)))).toBe(`${WALL}/3`);
    expect(missing(c.dst.doc)).toEqual([]);
  });
});

describe('615차 결과 — IMPORT한 도면', () => {
  it('DXF 저장 → 다시 읽기: 블록 안 여러 줄이 WALL615/3·표에 없는 이름 0', async () => {
    const c = await setup();
    await importFile(c);
    const back = readCadFile(writeDxf(c.dst.doc, { version: 'AC1032' }).data, 'x.dxf');
    expect(mlStyle(back, firstMLine(back, IMPORTED))).toBe(`${WALL}/3`);
    expect(missing(back)).toEqual([]);
  });

  it('명령 취소 한 번: 블록과 들여온 스타일이 함께 빠지고 대상 여러 줄 스타일은 처음 그대로', async () => {
    const c = await setup();
    const first = styleNames(c.dst.doc);
    await importFile(c);
    c.dst.session.undo();
    expect(c.dst.doc.blocks.has(IMPORTED)).toBe(false);
    expect(styleNames(c.dst.doc)).toEqual(first);
    expect(missing(c.dst.doc)).toEqual([]);
  });
});

describe('615차 견줌(고치기 전에도 같을 것)', () => {
  it('맨 위 여러 줄 붙여넣기(copyDependencies가 이미 들여옴): WALL615/3·표에 없는 이름 0', async () => {
    const c = await setup();
    await pasteClip(c, c.top);
    expect(mlStyle(c.dst.doc, firstMLine(c.dst.doc, MODEL_SPACE))).toBe(`${WALL}/3`);
    expect(missing(c.dst.doc)).toEqual([]);
  });

  it('IMPORT — 대상 도면에 같은 이름 스타일(요소 둘)이 있으면 대상 것: WALL615/2·WALL615 하나', async () => {
    const c = await setup((doc) => addStyle(doc, WALL, 'E6151', [0.5, -0.5]));
    await importFile(c);
    expect(mlStyle(c.dst.doc, firstMLine(c.dst.doc, IMPORTED))).toBe(`${WALL}/2`);
    expect(styleNames(c.dst.doc).filter((n) => tableKey(n) === tableKey(WALL))).toHaveLength(1);
    expect(missing(c.dst.doc)).toEqual([]);
  });
});
