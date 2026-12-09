// @vitest-environment jsdom
/**
 * 616차: 외부 참조 결합(-XREF 결합(B) — `app/dashcmds-misc.ts` → `edit/refedit/bind.ts` `bindXrefOps`)이 외부 참조 도면의 객체를
 * 모두 결합 블록에 넣는지 — 612~615차가 붙여넣기·디자인센터와 같은 정의 복사기(`edit/layertools/clone.ts` `DefinitionCopier`)로 맞춘
 * 길 밖에서 다른 도면의 정의를 옮기는 자리. 결합은 참조 편집의 가져오기(`edit/refedit/names.ts` `createImporter`)를 써서, 핸들로 정의를
 * 가리키는 객체(`canCrossDocs` 밖 — 다중 지시선·여러 줄·테이블 등)를 결합 블록에서 뺐다(맨 위는 「옮기지 못한 객체 N개」, 블록 안은 말없이).
 * AutoCAD 근거(BINDTYPE·Bind 도움말): 결합은 외부 참조의 객체를 블록 참조로 바꾸고 이름 있는 정의는 `블록이름$n$이름`으로 더한다.
 * - 셈(꼴마다 따로, 진짜 명령): 외부 참조 도면(t.dwg — 정의를 가진)의 ① 맨 위 다중 지시선 ② 맨 위 여러 줄(진짜 MLINE)
 *   ③ 블록 B616 안 다중 지시선을, 정의 없는 현재 도면(u616.dwg)에 진짜 XATTACH(CMDDIA 0)로 부착하고 진짜 -XREF 결합(B)으로 묶은 뒤
 *   결합 블록 안 객체 종류·표에 없는 이름·객체가 가리키는 스타일 이름.
 * - 결과: DXF 저장 → 다시 읽기 · 명령 취소 한 번(결합 전 표 그대로).
 * - 견줌(고치기 전에도 같을 것): 도면층 L616·선 종류 DASHED616인 LINE(`X616$0$` 이름) · 치수 스타일 D616(DIMTXSTY T616)인 치수 ·
 *   `X616|` 의존 기호를 지움.
 * - 세는 길: 613차 compareexport613 틀(원본 정의·makeMLeader·진짜 MLINE·DIMLINEAR·두 도면 탭) + 567차 xrefrot567의 XATTACH
 *   명령행 판(파일 고르기·`refs` 연결을 바꿔 끼움 — 결합도 같은 `xrefOfDoc`로 외부 참조 도면을 찾음).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, BlockRecord, CadDocument, DictionaryObject, Entity, InsertEntity, MLeaderStyleObject, MLineStyleObject } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, normalizeHandle, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerBlkXrefCommands } from '../../src/app/blkcmds-xref';
import { registerDashMiscCommands } from '../../src/app/dashcmds-misc';
import { registerModifyCommands } from '../../src/app/modify';
import { registerMLineCommands } from '../../src/app/mlinecmds';
import { registerDimCommands } from '../../src/app/dimcmds';
import { makeMLeader } from '../../src/app/annotate';
import { scriptVars } from '../../src/app/script';
import { listMLineStyles } from '../../src/edit/mline/style';
import { mleaderStyles, namedDictionary } from '../../src/edit/layertools/clone';
import { EditSession } from '../../src/edit/session';
import { writeDxf } from '../../src/io/dxf/writer';
import { readCadFile } from '../../src/io/index';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

/** XATTACH가 고를 파일과 외부 참조로 열 도면(567차 xrefrot567 꼴) */
const picked = vi.hoisted(() => ({ file: null as File | null, xdoc: null as CadDocument | null }));

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/blkcmds-io', async (orig) => ({ ...(await orig<object>()), pickOneFile: async () => picked.file }));
vi.mock('../../src/app/refs', async (orig) => {
  const o = await orig<typeof import('../../src/app/refs')>();
  const linked = () => ({ name: picked.file?.name ?? '', docId: 0, doc: picked.xdoc, scene: { bounds: null }, layers: [] });
  return {
    ...o,
    linkXrefFiles: async (_app: unknown, files: File[]) => files.map((f) => f.name),
    // XATTACH는 연결한 파일을 블록 이름 '?'로 찾고(567차 꼴), -XREF 결합은 외부 참조 블록 X616으로 찾는다
    xrefOfDoc: (doc: CadDocument, key: string) => (key === '?' || key === 'X616' ? linked() : o.xrefOfDoc(doc, key)),
    expandXrefBounds: () => {},
    linkPdfFiles: async (_app: unknown, files: File[]) => ({ linked: files.map((f) => f.name), failed: [] }),
    renderPdfPages: async () => ({ rendered: 0, failed: [] }),
  };
});
vi.mock('../../src/app/pdfraster', () => ({
  openPdf: async () => ({ pdf: { numPages: 1, getPage: async () => ({ getViewport: () => ({ width: 612, height: 792 }) }) }, close: async () => {} }),
  rasterPage: async () => null,
}));

HTMLCanvasElement.prototype.getContext = (() => null) as never;

type Kind = 'mleader' | 'mline' | 'block' | 'line' | 'dim';

const XN = 'X616';
const T616 = 'T616';
const D616 = 'D616';
const ML616 = 'Arrows616';
const WALL616 = 'WALL616';
const BLK = 'B616';
/** 결합 이름(전통 결합 — BINDTYPE 0) */
const bound = (n: string) => `${XN}$0$${n}`;

afterEach(() => {
  scriptVars.CMDDIA = 1;
  picked.file = null;
  picked.xdoc = null;
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** 외부 참조 도면 정의: 문자 스타일 T616 · 치수 스타일 D616(DIMTXSTY T616) · 다중 지시선 스타일 Arrows616(문자 T616) · 여러 줄 스타일 WALL616(요소 셋) · 선 종류 DASHED616 · 도면층 L616 */
function sourceDefs(doc: CadDocument): void {
  const std = doc.textStyles.get('STANDARD')!;
  doc.textStyles.set(T616, { ...structuredClone(std), name: T616, handle: 'F6161' });
  const ds = doc.dimStyles.get('STANDARD') ?? [...doc.dimStyles.values()][0]!;
  doc.dimStyles.set(D616, { ...structuredClone(ds), name: D616, handle: 'F6162', vars: { ...ds.vars, DIMTXSTY: T616, DIMASZ: 2.5, DIMTXT: 2.5, DIMSCALE: 1 } });
  doc.header.set('$DIMSTYLE', D616);
  const mlDict = namedDictionary(doc, 'ACAD_MLEADERSTYLE')!;
  const stdMl = mleaderStyles(doc)[0]!.obj;
  const ml: MLeaderStyleObject = { ...structuredClone(stdMl), handle: 'F6163', name: ML616, raw: undefined, textStyleHandle: 'F6161' };
  doc.objects.set(ml.handle, ml);
  mlDict.entries.set(ML616, ml.handle);
  doc.header.set('$CMLEADERSTYLE', ML616);
  const msStd = listMLineStyles(doc)[0]!.style;
  const wall: MLineStyleObject = { ...structuredClone(msStd), handle: 'F6164', name: WALL616, elements: [1, 0, -1].map((offset) => ({ ...structuredClone(msStd.elements[0]!), offset })) };
  doc.objects.set(wall.handle, wall);
  const mDictH = [...(doc.objects.get(doc.rootDictionary!) as DictionaryObject).entries].find(([k]) => k === 'ACAD_MLINESTYLE')![1];
  (doc.objects.get(mDictH) as DictionaryObject).entries.set(WALL616, wall.handle);
  doc.header.set('$CMLSTYLE', WALL616);
  const lt = doc.linetypes.get('CONTINUOUS')!;
  doc.linetypes.set('DASHED616', { ...structuredClone(lt), name: 'DASHED616', handle: 'F6165' });
  doc.layers.set('L616', { ...structuredClone(doc.layers.get('0')!), name: 'L616', handle: 'F6166', linetype: 'DASHED616' });
}

const NO_LT = /^(BYLAYER|BYBLOCK|CONTINUOUS)$/i;

/** 표에 없는 이름·핸들을 가리키는 것(모든 블록 — 613차 셈 그대로) */
function missing(doc: CadDocument): string[] {
  const out = new Set<string>();
  const textH = new Set([...doc.textStyles.values()].map((t) => normalizeHandle(t.handle)));
  const recH = new Set([...doc.blockRecords.values()].map((r) => normalizeHandle(r.handle)));
  const mlH = new Set(mleaderStyles(doc).map((s) => normalizeHandle(s.obj.handle)));
  const mlines = listMLineStyles(doc);
  const has = (set: Set<string>, h: string | undefined) => !h || set.has(normalizeHandle(h));
  const usedDim = new Set<string>();
  for (const b of doc.blocks.values())
    for (const e of b.entities) {
      if (!doc.layers.has(tableKey(e.layer))) out.add(`layer:${e.layer}`);
      if (e.linetype && !NO_LT.test(e.linetype) && !doc.linetypes.has(tableKey(e.linetype))) out.add(`linetype:${e.linetype}`);
      if ((e.type === 'TEXT' || e.type === 'MTEXT') && e.style && !doc.textStyles.has(tableKey(e.style))) out.add(`textStyle:${e.style}`);
      if ((e.type === 'INSERT' || e.type === 'DIMENSION') && e.block && !doc.blocks.has(tableKey(e.block))) out.add(`block:${e.block}`);
      if (e.type === 'DIMENSION') {
        if (doc.dimStyles.has(tableKey(e.dimStyle))) usedDim.add(tableKey(e.dimStyle));
        else out.add(`dimStyle:${e.dimStyle}`);
      }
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
  for (const k of usedDim) {
    const v = doc.dimStyles.get(k)!.vars as Record<string, unknown>;
    if (typeof v.DIMTXSTY === 'string' && v.DIMTXSTY && !doc.textStyles.has(tableKey(v.DIMTXSTY))) out.add(`dimtxsty:${v.DIMTXSTY}`);
  }
  return [...out].sort();
}

/** 객체가 가리키는 스타일 이름 — 다중 지시선 「스타일/문자 스타일」·여러 줄 「스타일/요소 수」·치수 「스타일/DIMTXSTY」·그 밖 도면층(표에 없으면 ?) */
function styleOf(doc: CadDocument, e: Entity | undefined): string {
  const textName = (h: string | undefined) => [...doc.textStyles.values()].find((t) => !!h && normalizeHandle(t.handle) === normalizeHandle(h))?.name ?? '?';
  if (!e) return '(없음)';
  if (e.type === 'MULTILEADER') {
    const s = mleaderStyles(doc).find((x) => !!e.styleHandle && normalizeHandle(x.obj.handle) === normalizeHandle(e.styleHandle));
    return `${s?.name ?? '?'}/${textName(e.textStyleHandle)}`;
  }
  if (e.type === 'MLINE') {
    const s = listMLineStyles(doc).find((x) => tableKey(x.name) === tableKey(e.styleName));
    return s ? `${s.name}/${s.style.elements.length}` : '?';
  }
  if (e.type === 'DIMENSION') {
    const d = doc.dimStyles.get(tableKey(e.dimStyle));
    const t = (d?.vars as Record<string, unknown> | undefined)?.DIMTXSTY;
    return `${d?.name ?? '?'}/${(typeof t === 'string' && doc.textStyles.get(tableKey(t))?.name) || '?'}`;
  }
  return e.layer;
}

const typesIn = (doc: CadDocument, key: string): string[] => (doc.blocks.get(tableKey(key))?.entities ?? []).map((e) => e.type).sort();
const firstIn = (doc: CadDocument, key: string): Entity | undefined => doc.blocks.get(tableKey(key))?.entities[0];
const mlNames = (doc: CadDocument): string[] => mleaderStyles(doc).map((s) => s.name).sort();
const mlineNames = (doc: CadDocument): string[] => listMLineStyles(doc).map((s) => s.name).sort();

async function send(h: RealApp, t: string): Promise<void> {
  h.app.submitInput(t);
  await settle();
}

/** 프롬프트 앞머리를 기다렸다가 답한다 */
async function answer(h: RealApp, prefix: string, text: string): Promise<void> {
  await vi.waitFor(() => expect(h.cmd.prompt, `「${prefix}」 물음`).toMatch(new RegExp(`^${prefix}`)));
  await send(h, text);
}

function add(h: RealApp, e: Entity): void {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'ADD616', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
}

const leader = (h: RealApp) => makeMLeader(h.app, { x: 0, y: 0 }, { x: 20, y: 10 }, 'A616', 2.5, { lineType: 1, landing: true, doglegLength: 8 });

/** 블록 B616(다중 지시선 하나)과 모형의 그 참조 하나 */
function addBlock(h: RealApp): void {
  const s = h.st.session;
  const recH = s.newHandle();
  const ml = leader(h);
  ml.handle = s.newHandle();
  ml.owner = recH;
  const record: BlockRecord = { name: BLK, handle: recH, flags: 0, insertUnits: 0, explodable: true, scalable: true };
  const def: BlockDef = { name: BLK, handle: s.newHandle(), recordHandle: recH, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [ml], endHandle: s.newHandle() };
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
    label: 'SETUP616',
    ops: [
      { kind: 'blockRecord', key: BLK, before: null, after: record },
      { kind: 'blockDef', key: BLK, before: null, after: def },
      { kind: 'add', block: MODEL_SPACE, entity: ins },
    ],
  });
}

/**
 * 외부 참조 도면(t.dwg — 처음 활성)에 그 꼴의 객체를 짓고, 정의 없는 현재 도면(u616.dwg)을 열어 활성으로 한 뒤
 * 진짜 XATTACH(CMDDIA 0 — 파일 X616.dwg = t.dwg 문서)로 0,0에 부착
 */
async function setup(kind: Kind): Promise<{ h: RealApp; dst: DocState }> {
  const h = makeApp(sourceDefs);
  registerModifyCommands(h.app);
  registerMLineCommands(h.app);
  registerDimCommands(h.app);
  registerBlkXrefCommands(h.app);
  registerDashMiscCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  if (kind === 'mleader') add(h, leader(h));
  else if (kind === 'line') add(h, { ...line(0, 0, 50, 0), layer: 'L616' });
  else if (kind === 'block') addBlock(h);
  else if (kind === 'mline') {
    void h.app.run('MLINE');
    await answer(h, '시작점 지정', '0,0');
    await answer(h, '다음 점 지정', '100,0');
    await answer(h, '다음 점 지정', '');
  } else {
    void h.app.run('DIMLINEAR');
    await settle();
    for (const t of ['0,0', '100,0', '50,20']) await send(h, t);
  }
  const want = { mleader: 'MULTILEADER', mline: 'MLINE', block: 'INSERT', line: 'LINE', dim: 'DIMENSION' }[kind];
  expect(typesIn(h.doc, MODEL_SPACE), '외부 참조 도면 객체').toEqual([want]);
  expect(missing(h.doc), '외부 참조 도면은 표가 맞음').toEqual([]);
  const xdoc = h.doc;
  const doc2 = createNewDocument('metric');
  const dst = new DocState(2, doc2, 'u616.dwg', 0, 0);
  dst.session = new EditSession(doc2, () => {});
  bindCommitHooks(h.app, dst);
  h.app.docs.push(dst);
  h.app.activate(dst);
  scriptVars.CMDDIA = 0;
  picked.file = { name: `${XN}.dwg`, arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File;
  picked.xdoc = xdoc;
  void h.app.run('XATTACH');
  await settle();
  await send(h, '0,0');
  await answer(h, 'X 축척 비율 입력', '');
  await answer(h, '회전 각도 지정', '');
  await settle();
  expect((dst.doc.blocks.get(XN)?.flags ?? 0) & 4, '부착한 외부 참조 블록').toBe(4);
  expect(typesIn(dst.doc, MODEL_SPACE), '현재 도면 모형은 외부 참조 하나').toEqual(['INSERT']);
  expect(missing(dst.doc), '부착한 현재 도면은 표가 맞음').toEqual([]);
  return { h, dst };
}

/** 진짜 -XREF 결합(B) X616 */
async function bindXref(h: RealApp): Promise<void> {
  const run = h.app.run('-XREF');
  await answer(h, '옵션 입력', 'B');
  await answer(h, '결합할 외부 참조 이름 입력', XN);
  await run;
  await settle();
}

/** 꼴 · 결합 블록 안 객체 종류 · 그 객체(블록이면 그 블록 안 첫 객체)의 스타일 이름 · 이름표 */
const KINDS: [Kind, string[], string, string][] = [
  ['mleader', ['MULTILEADER'], `${ML616}/${bound(T616)}`, '① 맨 위 다중 지시선(스타일 Arrows616 — 문자 스타일 T616을 핸들로)'],
  ['mline', ['MLINE'], `${WALL616}/3`, '② 맨 위 여러 줄(스타일 WALL616 — 요소 셋)'],
  ['block', ['INSERT'], `${ML616}/${bound(T616)}`, '③ 블록 B616 안 다중 지시선'],
];

/** 결합 블록 안에서 셈할 객체 — 블록 참조면 그 블록 안 첫 객체 */
function target(doc: CadDocument): Entity | undefined {
  const e = firstIn(doc, XN);
  return e?.type === 'INSERT' ? firstIn(doc, e.block) : e;
}

describe('616차 셈 — 진짜 -XREF 결합이 외부 참조 도면의 객체를 모두 결합 블록에 넣는지(꼴마다)', () => {
  for (const [kind, types, style, label] of KINDS)
    it(`${label}: 결합 블록 안에 있고 표에 없는 이름 0·스타일 이름`, async () => {
      const { h, dst } = await setup(kind);
      await bindXref(h);
      expect((dst.doc.blocks.get(XN)!.flags ?? 0) & 4, '보통 블록이 됨').toBe(0);
      expect(typesIn(dst.doc, XN)).toEqual(types);
      if (kind === 'block') {
        expect((firstIn(dst.doc, XN) as InsertEntity).block).toBe(bound(BLK));
        expect(typesIn(dst.doc, bound(BLK)), '결합한 블록 안').toEqual(['MULTILEADER']);
      }
      expect(styleOf(dst.doc, target(dst.doc))).toBe(style);
      expect(missing(dst.doc)).toEqual([]);
    });
});

describe('616차 결과 — 결합한 도면', () => {
  for (const [kind, types, style, label] of KINDS)
    it(`${label}: DXF 저장 → 다시 읽기 — 결합 블록 안 객체·스타일 이름·표에 없는 이름 0`, async () => {
      const { h, dst } = await setup(kind);
      await bindXref(h);
      const back = readCadFile(writeDxf(dst.doc, { version: 'AC1032' }).data, 'x.dxf');
      expect(typesIn(back, XN)).toEqual(types);
      expect(styleOf(back, target(back))).toBe(style);
      expect(missing(back)).toEqual([]);
    });

  it('명령 취소 한 번: 외부 참조 블록으로 돌아오고 도면층·다중 지시선 스타일·여러 줄 스타일은 결합 전 그대로', async () => {
    const { h, dst } = await setup('mleader');
    const first = { layers: [...dst.doc.layers.keys()].sort(), ml: mlNames(dst.doc), mline: mlineNames(dst.doc) };
    await bindXref(h);
    expect(dst.session.undoTop()?.label, '결합 한 단계').toBe('XREF');
    dst.session.undo();
    expect((dst.doc.blocks.get(XN)?.flags ?? 0) & 4).toBe(4);
    expect(typesIn(dst.doc, XN)).toEqual([]);
    expect([...dst.doc.layers.keys()].sort()).toEqual(first.layers);
    expect(mlNames(dst.doc)).toEqual(first.ml);
    expect(mlineNames(dst.doc)).toEqual(first.mline);
    expect(missing(dst.doc)).toEqual([]);
  });
});

describe('616차 견줌(고치기 전에도 같을 것)', () => {
  it('도면층 L616·선 종류 DASHED616인 LINE: X616$0$L616(선 종류 X616$0$DASHED616)·X616| 도면층 지움·표에 없는 이름 0', async () => {
    const { h, dst } = await setup('line');
    expect(dst.doc.layers.has(tableKey(`${XN}|L616`)), '부착이 만든 의존 도면층').toBe(true);
    await bindXref(h);
    expect(typesIn(dst.doc, XN)).toEqual(['LINE']);
    expect(firstIn(dst.doc, XN)!.layer).toBe(bound('L616'));
    expect(dst.doc.layers.get(tableKey(bound('L616')))?.linetype).toBe(bound('DASHED616'));
    expect([...dst.doc.layers.keys()].filter((k) => k.startsWith(`${XN}|`))).toEqual([]);
    expect(missing(dst.doc)).toEqual([]);
  });

  it('치수 스타일 D616(DIMTXSTY T616)인 치수: X616$0$D616/X616$0$T616·표에 없는 이름 0', async () => {
    const { h, dst } = await setup('dim');
    await bindXref(h);
    expect(typesIn(dst.doc, XN)).toEqual(['DIMENSION']);
    expect(styleOf(dst.doc, firstIn(dst.doc, XN))).toBe(`${bound(D616)}/${bound(T616)}`);
    expect([...dst.doc.dimStyles.keys()].filter((k) => k.startsWith(`${XN}|`))).toEqual([]);
    expect(missing(dst.doc)).toEqual([]);
  });
});
