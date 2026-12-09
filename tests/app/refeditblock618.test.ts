// @vitest-environment jsdom
/**
 * 618차: 참조 편집(REFEDIT — 외부 참조)이 작업 세트로 가져온 블록 참조의 블록 안 객체를 모두 가져오는지, 참조 편집 저장(REFCLOSE)이 그 블록을
 * 외부 참조 도면에 되쓸 때 일을 잃지 않는지 — 616·617차가 -XREF 결합·XBIND를 정의 복사기(`edit/layertools/clone.ts` `DefinitionCopier`)로 맞춘 뒤
 * 남은 같은 꼴의 자리. 참조 편집 열기(`app/refedit.ts` `openSession`)와 저장의 되쓰기(`saveSession`)는 참조 편집의 가져오기
 * (`edit/refedit/names.ts` `createImporter`)를 써서, 블록 안에서 핸들로 정의를 가리키는 객체(`canCrossDocs` 밖 — 다중 지시선·여러 줄)를
 * 말없이 뺐다(맨 위 객체는 「작업 세트로 가져올 수 없어 참조에 그대로 둡니다」로 알림).
 * AutoCAD 근거(REFEDIT 도움말): 고른 참조의 객체를 작업 세트로 가져와 현재 도면에서 편집하고, 저장하면 참조 도면에 되쓴다.
 * - 셈(꼴마다 따로, 진짜 명령): 외부 참조 도면의 모형 공간에 블록 참조 하나(블록 B618 또는 이름 없는 블록 *U618 — 안에 ① 다중 지시선
 *   ② 여러 줄)를 두고, 현재 도면에 진짜 XATTACH(CMDDIA 0) → 진짜 REFEDIT(외부 참조 수준·자동·고유 이름) → 작업 세트 블록 참조의
 *   블록 안 객체 종류·표에 없는 이름 → 진짜 MOVE로 그 블록 참조를 옮기고 진짜 REFCLOSE 저장 → 외부 참조 도면의 블록 참조가 가리키는 블록 안
 *   객체 종류·표에 없는 이름·DXF 저장 → 다시 읽기.
 * - 견줌(고치기 전에도 같을 것): 블록 안 LINE(열기·저장) · 맨 위 다중 지시선(작업 세트로 못 가져옴 알림 — 저장 뒤 외부 참조 도면에 그대로).
 * - 세는 길: 617차 xbindblock617 틀(원본 정의·makeMLeader·진짜 MLINE·두 도면 탭·XATTACH 명령행 판) 그대로, 결합 대신 REFEDIT·REFCLOSE.
 *   참조 편집 세션·띠·0.25초 시계(`tick`)는 모듈 하나에 하나라, 시험마다 앱을 새로 세우면 앞 시험 앱의 시계가 다음 시험의 세션을
 *   「탭이 닫힘」으로 끝낸다 — 그래서 앱 하나를 이 파일에서 함께 쓰고 시험마다 두 도면 탭(외부 참조 도면·현재 도면)을 새로 연다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, BlockRecord, CadDocument, DictionaryObject, Entity, MLeaderStyleObject, MLineStyleObject } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, normalizeHandle, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerBlkXrefCommands } from '../../src/app/blkcmds-xref';
import { registerModifyCommands } from '../../src/app/modify';
import { registerMLineCommands } from '../../src/app/mlinecmds';
import { refEditSession, registerRefEditCommands } from '../../src/app/refedit';
import { makeMLeader } from '../../src/app/annotate';
import { scriptVars } from '../../src/app/script';
import { listMLineStyles } from '../../src/edit/mline/style';
import { mleaderStyles, namedDictionary } from '../../src/edit/layertools/clone';
import { EditSession } from '../../src/edit/session';
import { writeDxf } from '../../src/io/dxf/writer';
import { readCadFile } from '../../src/io/index';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

/** XATTACH가 고를 파일과 외부 참조로 열 도면(617차 꼴) · 참조 편집 대화 상자의 고유 이름 설정 */
const picked = vi.hoisted(() => ({ file: null as File | null, xdoc: null as CadDocument | null, unique: true }));

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
// 참조 편집은 등록할 때 저장(save)을 감싸고, 외부 참조 저장은 save로 파일을 짓는다(multitab380 꼴 — 작은 DXF 바이트). 그 뒤 build는 가짜가 던져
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
    // XATTACH는 연결한 파일을 블록 이름 '?'로 찾고(567차 꼴), REFEDIT는 외부 참조 블록 X618로 찾는다
    xrefOfDoc: (doc: CadDocument, key: string) => (key === '?' || key === 'X618' ? linked() : o.xrefOfDoc(doc, key)),
    expandXrefBounds: () => {},
    linkPdfFiles: async (_app: unknown, files: File[]) => ({ linked: files.map((f) => f.name), failed: [] }),
    renderPdfPages: async () => ({ rendered: 0, failed: [] }),
  };
});
vi.mock('../../src/app/pdfraster', () => ({
  openPdf: async () => ({ pdf: { numPages: 1, getPage: async () => ({ getViewport: () => ({ width: 612, height: 792 }) }) }, close: async () => {} }),
  rasterPage: async () => null,
}));
// 참조 편집 대화 상자: 맨 위 수준(외부 참조 X618)·자동 고르기·고유 이름(picked.unique)
vi.mock('../../src/app/refedit-ui', async (orig) => ({
  ...(await orig<object>()),
  refEditDialog: async () => ({ index: 0, mode: 'auto', settings: { unique: picked.unique, attdefs: false, lock: false } }),
}));

HTMLCanvasElement.prototype.getContext = (() => null) as never;

type Kind = 'mleader' | 'mline' | 'line';
/** 블록 참조가 가리키는 블록: 이름 있는 B618 · 이름 없는 *U618 · 블록 없이 맨 위 */
type Where = 'named' | 'anon' | 'top';

const XN = 'X618';
const T618 = 'T618';
const ML618 = 'Arrows618';
const WALL618 = 'WALL618';
const BLK = 'B618';
const ANON = '*U618';
/** 고유 이름(참조 편집 「고유한 도면층, 스타일 및 블록 이름 작성」 — `XREF$0$이름`) */
const bound = (n: string) => `${XN}$0$${n}`;

/** 이 파일이 함께 쓰는 앱(머리말 끝 줄 — 참조 편집 시계는 모듈에 하나)과 그 보기 요소 */
let shared: { h: RealApp; el: HTMLElement } | null = null;
let nextId = 10;

afterEach(() => {
  scriptVars.CMDDIA = 1;
  picked.file = null;
  picked.xdoc = null;
  picked.unique = true;
  vi.restoreAllMocks();
  document.body.replaceChildren(...(shared ? [shared.el] : []));
});

function theApp(): RealApp {
  if (shared) return shared.h;
  const h = makeApp();
  registerModifyCommands(h.app);
  registerMLineCommands(h.app);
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
function openTab(h: RealApp, name: string, setup?: (doc: CadDocument) => void): DocState {
  const doc = createNewDocument('metric');
  setup?.(doc);
  const st = new DocState(nextId++, doc, name, 0, 0);
  st.session = new EditSession(doc, () => {});
  bindCommitHooks(h.app, st);
  h.app.docs.push(st);
  h.app.activate(st);
  return st;
}

/** 외부 참조 도면 정의: 문자 스타일 T618 · 다중 지시선 스타일 Arrows618(문자 T618) · 여러 줄 스타일 WALL618(요소 셋) · 선 종류 DASHED618 · 도면층 L618 */
function sourceDefs(doc: CadDocument): void {
  const std = doc.textStyles.get('STANDARD')!;
  doc.textStyles.set(T618, { ...structuredClone(std), name: T618, handle: 'F6181' });
  const mlDict = namedDictionary(doc, 'ACAD_MLEADERSTYLE')!;
  const stdMl = mleaderStyles(doc)[0]!.obj;
  const ml: MLeaderStyleObject = { ...structuredClone(stdMl), handle: 'F6183', name: ML618, raw: undefined, textStyleHandle: 'F6181' };
  doc.objects.set(ml.handle, ml);
  mlDict.entries.set(ML618, ml.handle);
  doc.header.set('$CMLEADERSTYLE', ML618);
  const msStd = listMLineStyles(doc)[0]!.style;
  const wall: MLineStyleObject = { ...structuredClone(msStd), handle: 'F6184', name: WALL618, elements: [1, 0, -1].map((offset) => ({ ...structuredClone(msStd.elements[0]!), offset })) };
  doc.objects.set(wall.handle, wall);
  const mDictH = [...(doc.objects.get(doc.rootDictionary!) as DictionaryObject).entries].find(([k]) => k === 'ACAD_MLINESTYLE')![1];
  (doc.objects.get(mDictH) as DictionaryObject).entries.set(WALL618, wall.handle);
  doc.header.set('$CMLSTYLE', WALL618);
  const lt = doc.linetypes.get('CONTINUOUS')!;
  doc.linetypes.set('DASHED618', { ...structuredClone(lt), name: 'DASHED618', handle: 'F6185' });
  doc.layers.set('L618', { ...structuredClone(doc.layers.get('0')!), name: 'L618', handle: 'F6186', linetype: 'DASHED618' });
}

const NO_LT = /^(BYLAYER|BYBLOCK|CONTINUOUS)$/i;

/** 표에 없는 이름·핸들을 가리키는 것(모든 블록 — 617차 셈 그대로) */
function missing(doc: CadDocument): string[] {
  const out = new Set<string>();
  const textH = new Set([...doc.textStyles.values()].map((t) => normalizeHandle(t.handle)));
  const recH = new Set([...doc.blockRecords.values()].map((r) => normalizeHandle(r.handle)));
  const mlH = new Set(mleaderStyles(doc).map((s) => normalizeHandle(s.obj.handle)));
  const mlines = listMLineStyles(doc);
  const has = (set: Set<string>, h: string | undefined) => !h || set.has(normalizeHandle(h));
  for (const b of doc.blocks.values())
    for (const e of b.entities) {
      if (!doc.layers.has(tableKey(e.layer))) out.add(`layer:${e.layer}`);
      if (e.linetype && !NO_LT.test(e.linetype) && !doc.linetypes.has(tableKey(e.linetype))) out.add(`linetype:${e.linetype}`);
      if ((e.type === 'TEXT' || e.type === 'MTEXT') && e.style && !doc.textStyles.has(tableKey(e.style))) out.add(`textStyle:${e.style}`);
      if ((e.type === 'INSERT' || e.type === 'DIMENSION') && e.block && !doc.blocks.has(tableKey(e.block))) out.add(`block:${e.block}`);
      if (e.type === 'MULTILEADER') {
        if (!e.styleHandle || !mlH.has(normalizeHandle(e.styleHandle))) out.add(`mleaderStyle:${e.styleHandle}`);
        if (!has(textH, e.textStyleHandle)) out.add(`mleaderTextStyle:${e.textStyleHandle}`);
        if (!has(textH, e.context.text?.styleHandle)) out.add(`mleaderContentStyle:${e.context.text?.styleHandle}`);
        if (!has(recH, e.arrowHeadHandle)) out.add(`mleaderArrow:${e.arrowHeadHandle}`);
      }
      if (e.type === 'MLINE') {
        const s = mlines.find((x) => tableKey(x.name) === tableKey(e.styleName));
        if (!s || (e.styleHandle && normalizeHandle(s.style.handle) !== normalizeHandle(e.styleHandle))) out.add(`mlineStyle:${e.styleName}`);
      }
    }
  return [...out].sort();
}

const typesIn = (doc: CadDocument, key: string): string[] => (doc.blocks.get(tableKey(key))?.entities ?? []).map((e) => e.type).sort();
const modelOf = (doc: CadDocument): Entity[] => doc.blocks.get(MODEL_SPACE)!.entities;
/** 외부 참조 도면 모형 공간의 블록 참조가 가리키는 블록 이름 */
const refBlock = (doc: CadDocument): string => {
  const ins = modelOf(doc).filter((e) => e.type === 'INSERT');
  expect(ins.length, '외부 참조 도면 모형 공간의 블록 참조 하나').toBe(1);
  return (ins[0] as Entity & { block: string }).block;
};

async function send(h: RealApp, t: string): Promise<void> {
  h.app.submitInput(t);
  await settle();
}

/** 프롬프트 앞머리를 기다렸다가 답한다 */
async function answer(h: RealApp, prefix: string, text: string): Promise<void> {
  await vi.waitFor(() => expect(h.cmd.prompt, `「${prefix}」 물음`).toMatch(new RegExp(`^${prefix}`)));
  await send(h, text);
}

function add(st: DocState, e: Entity): void {
  e.handle = st.session.newHandle();
  e.owner = st.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  st.session.commit({ label: 'ADD618', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
}

const leader = (h: RealApp) => makeMLeader(h.app, { x: 0, y: 0 }, { x: 20, y: 10 }, 'A618', 2.5, { lineType: 1, landing: true, doglegLength: 8 });

/** 모형의 첫 객체(진짜 명령으로 지은 것)를 블록 name에 옮기고 그 자리에 블록 참조 하나(0,0)를 둔다 */
function wrapInBlock(st: DocState, name: string): void {
  const s = st.session;
  const ms = st.doc.blocks.get(MODEL_SPACE)!;
  const src = ms.entities[0]!;
  const anon = name.startsWith('*') ? 1 : 0;
  const recH = s.newHandle();
  const e = structuredClone(src);
  e.handle = s.newHandle();
  e.owner = recH;
  const record: BlockRecord = { name, handle: recH, flags: anon, insertUnits: 0, explodable: true, scalable: true };
  const def: BlockDef = { name, handle: s.newHandle(), recordHandle: recH, basePoint: { x: 0, y: 0, z: 0 }, flags: anon, entities: [e], endHandle: s.newHandle() };
  const ins = {
    type: 'INSERT',
    ...entityDefaults(),
    handle: s.newHandle(),
    owner: ms.recordHandle,
    block: name,
    insert: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    rotation: 0,
    columnCount: 1,
    rowCount: 1,
    columnSpacing: 0,
    rowSpacing: 0,
    attribs: [],
  } as Entity;
  s.commit({
    label: 'SETUP618',
    ops: [
      { kind: 'blockRecord', key: tableKey(name), before: null, after: record },
      { kind: 'blockDef', key: tableKey(name), before: null, after: def },
      { kind: 'remove', block: MODEL_SPACE, entity: src, index: 0 },
      { kind: 'add', block: MODEL_SPACE, entity: ins },
    ],
  });
}

interface Setup {
  h: RealApp;
  dst: DocState;
  xdoc: CadDocument;
  /** 이 시험이 찍은 명령행 줄 */
  out: () => string[];
}

/**
 * 외부 참조 도면 탭(정의를 가진)에 그 꼴의 객체를 짓고(블록에 담거나 맨 위 그대로 + 선 하나), 정의 없는 현재 도면 탭을 열어 활성으로 하고
 * 진짜 XATTACH(CMDDIA 0 — 파일 X618.dwg = 외부 참조 도면 탭의 문서)로 0,0에 부착
 */
async function setup(kind: Kind, where: Where): Promise<Setup> {
  const h = theApp();
  const mark = h.out().length;
  const x = openTab(h, 't618.dwg', sourceDefs);
  if (kind === 'mleader') add(x, leader(h));
  else if (kind === 'line') add(x, { ...line(0, 0, 50, 0), layer: 'L618' });
  else {
    void h.app.run('MLINE');
    await answer(h, '시작점 지정', '0,0');
    await answer(h, '다음 점 지정', '100,0');
    await answer(h, '다음 점 지정', '');
  }
  const want = { mleader: 'MULTILEADER', mline: 'MLINE', line: 'LINE' }[kind];
  expect(modelOf(x.doc).map((e) => e.type), '외부 참조 도면 객체').toEqual([want]);
  if (where === 'top') add(x, line(0, -20, 50, -20));
  else {
    wrapInBlock(x, where === 'anon' ? ANON : BLK);
    expect(typesIn(x.doc, refBlock(x.doc)), '외부 참조 도면의 블록').toEqual([want]);
  }
  expect(missing(x.doc), '외부 참조 도면은 표가 맞음').toEqual([]);
  const dst = openTab(h, 'u618.dwg');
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
  expect(missing(dst.doc), '부착한 현재 도면은 표가 맞음').toEqual([]);
  return { h, dst, xdoc: x.doc, out: () => h.out().slice(mark) };
}

/** 진짜 REFEDIT(외부 참조 X618 — 두 번 누르기 꼴 인자) → 작업 세트(외부 참조 블록 참조가 아닌 모형 객체) */
async function refEdit(s: Setup): Promise<Entity[]> {
  const xr = modelOf(s.dst.doc).find((e) => e.type === 'INSERT' && tableKey(e.block) === XN)!;
  await s.h.app.run('REFEDIT', `${xr.handle}@0,0`);
  await settle();
  expect(refEditSession(s.dst), '참조 편집 중').not.toBeNull();
  return modelOf(s.dst.doc).filter((e) => e.handle !== xr.handle);
}

/** 진짜 MOVE(고른 작업 객체 10,0) → 진짜 REFCLOSE 저장 */
async function moveAndSave(s: Setup, handle: string): Promise<void> {
  const { h, dst } = s;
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
  expect(s.out().join('\n'), '저장 알림 — 바뀜 하나').toMatch(/변경 사항\(바뀜 1, 새로 0, 지움 0\)/);
}

/** 바꾸지 않고 진짜 REFCLOSE 저장(세션만 닫음) */
async function close(s: Setup): Promise<void> {
  await s.h.app.run('REFCLOSE', 'S');
  await settle();
  expect(refEditSession(s.dst), '참조 편집 끝').toBeNull();
}

/** 작업 세트의 블록 참조 하나 */
function workingInsert(work: Entity[]): Entity & { block: string } {
  const ins = work.filter((e) => e.type === 'INSERT');
  expect(ins.length, '작업 세트의 블록 참조 하나').toBe(1);
  return ins[0] as Entity & { block: string };
}

/** 꼴 · 블록 안 객체 종류 · 이름표 */
const KINDS: [Kind, string[], string][] = [
  ['mleader', ['MULTILEADER'], '① 블록 안 다중 지시선(스타일 Arrows618 — 문자 스타일 T618을 핸들로)'],
  ['mline', ['MLINE'], '② 블록 안 여러 줄(스타일 WALL618 — 요소 셋)'],
];

describe('618차 셈 — 진짜 REFEDIT 열기: 작업 세트 블록 참조의 블록 안 객체(꼴마다)', () => {
  for (const [kind, types, label] of KINDS)
    it(`${label}: 고유 이름 켬 — X618$0$B618 안에 있고 표에 없는 이름 0`, async () => {
      const s = await setup(kind, 'named');
      const ins = workingInsert(await refEdit(s));
      expect(ins.block).toBe(bound(BLK));
      expect(typesIn(s.dst.doc, ins.block), '작업 세트 블록 참조의 블록 안').toEqual(types);
      expect(missing(s.dst.doc)).toEqual([]);
      await close(s);
    });

  it('① 블록 안 다중 지시선: 고유 이름 끔 — B618 안에 있고 표에 없는 이름 0', async () => {
    const s = await setup('mleader', 'named');
    picked.unique = false;
    const ins = workingInsert(await refEdit(s));
    expect(ins.block).toBe(BLK);
    expect(typesIn(s.dst.doc, ins.block)).toEqual(['MULTILEADER']);
    expect(missing(s.dst.doc)).toEqual([]);
    await close(s);
  });
});

describe('618차 셈 — 진짜 REFCLOSE 저장: 외부 참조 도면의 블록 안 객체(꼴마다)', () => {
  for (const [where, name] of [
    ['named', '이름 있는 블록 B618'],
    ['anon', '이름 없는 블록 *U618'],
  ] as const)
    for (const [kind, types, label] of KINDS)
      it(`${label} · ${name}: 블록 참조를 옮겨 저장 — 외부 참조 도면 블록 안 그대로·표에 없는 이름 0·DXF 다시 읽기`, async () => {
        const s = await setup(kind, where);
        await moveAndSave(s, workingInsert(await refEdit(s)).handle);
        const b = refBlock(s.xdoc);
        expect(typesIn(s.xdoc, b), `외부 참조 도면 블록 ${b} 안`).toEqual(types);
        expect(missing(s.xdoc)).toEqual([]);
        const back = readCadFile(writeDxf(s.xdoc, { version: 'AC1032' }).data, 'x.dxf');
        expect(typesIn(back, refBlock(back))).toEqual(types);
        expect(missing(back)).toEqual([]);
      });
});

describe('618차 견줌(고치기 전에도 같을 것)', () => {
  it('블록 안 LINE: 작업 세트 블록 X618$0$B618 안 LINE · 옮겨 저장 뒤 외부 참조 도면 B618 안 LINE·표에 없는 이름 0', async () => {
    const s = await setup('line', 'named');
    const ins = workingInsert(await refEdit(s));
    expect(typesIn(s.dst.doc, ins.block)).toEqual(['LINE']);
    expect(s.dst.doc.blocks.get(tableKey(ins.block))!.entities[0]!.layer).toBe(bound('L618'));
    await moveAndSave(s, ins.handle);
    expect(refBlock(s.xdoc)).toBe(BLK);
    expect(typesIn(s.xdoc, BLK)).toEqual(['LINE']);
    expect(s.xdoc.blocks.get(BLK)!.entities[0]!.layer).toBe('L618');
    expect(missing(s.xdoc)).toEqual([]);
  });

  it('맨 위 다중 지시선: 「1개 객체는 작업 세트로 가져올 수 없어 참조에 그대로 둡니다」 · 선을 옮겨 저장 뒤 외부 참조 도면에 다중 지시선 그대로', async () => {
    const s = await setup('mleader', 'top');
    const work = await refEdit(s);
    expect(work.map((e) => e.type), '작업 세트는 선 하나').toEqual(['LINE']);
    expect(s.out()).toContain('1개 객체는 작업 세트로 가져올 수 없어 참조에 그대로 둡니다.');
    await moveAndSave(s, work[0]!.handle);
    expect(modelOf(s.xdoc).map((e) => e.type).sort()).toEqual(['LINE', 'MULTILEADER']);
    expect(missing(s.xdoc)).toEqual([]);
  });
});
