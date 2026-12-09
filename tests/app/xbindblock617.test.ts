// @vitest-environment jsdom
/**
 * 617차: 외부 참조 기호 결합(-XBIND — `app/blkcmds-xref.ts` → `edit/blkcmds/xref.ts` `xbindOps`)으로 블록을 결합할 때 블록 안 객체를
 * 모두 옮기는지 — 616차가 -XREF 결합을 붙여넣기·디자인센터와 같은 정의 복사기(`edit/layertools/clone.ts` `DefinitionCopier` — `naming` 칸)로
 * 맞춘 뒤 남은 같은 꼴의 자리. XBIND는 참조 편집의 가져오기(`edit/refedit/names.ts` `createImporter`)를 써서, 블록 안에서 핸들로 정의를
 * 가리키는 객체(`canCrossDocs` 밖 — 다중 지시선·여러 줄 등)를 말없이 뺐다(결합한 블록이 빈 채로 「결합됨: 블록 1개」).
 * AutoCAD 근거(XBIND 도움말): 외부 참조의 의존 기호(블록·도면층 등)를 현재 도면에 `블록이름$n$이름`으로 더한다 — 블록 정의는 그 안 객체와 함께.
 * - 셈(꼴마다 따로, 진짜 명령): 외부 참조 도면(t.dwg — 정의를 가진)의 블록 B617 안 ① 다중 지시선 ② 여러 줄(진짜 MLINE)을, 정의 없는
 *   현재 도면(u617.dwg)에 진짜 XATTACH(CMDDIA 0)로 부착하고 진짜 -XBIND 블록(B)으로 결합한 뒤 결합 블록 안 객체 종류·표에 없는 이름·스타일 이름.
 * - 결과: DXF 저장 → 다시 읽기 · 명령 취소 한 번(결합 전 표 그대로).
 * - 견줌(고치기 전에도 같을 것): 블록 안 LINE(도면층 L617·선 종류 DASHED617)·블록 안 치수(D617 — DIMTXSTY T617) · -XBIND 도면층(LA) L617 ·
 *   -XBIND 치수 스타일(D) D617 — 모두 `X617$0$` 이름.
 * - 세는 길: 616차 xrefbind616 틀(원본 정의·makeMLeader·진짜 MLINE·DIMLINEAR·두 도면 탭·XATTACH 명령행 판) 그대로, 결합만 -XBIND.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, BlockRecord, CadDocument, DictionaryObject, Entity, MLeaderStyleObject, MLineStyleObject } from '../../src/core/model';
import { MODEL_SPACE, normalizeHandle, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerBlkXrefCommands } from '../../src/app/blkcmds-xref';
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
    // XATTACH는 연결한 파일을 블록 이름 '?'로 찾고(567차 꼴), -XBIND는 외부 참조 블록 X617로 찾는다
    xrefOfDoc: (doc: CadDocument, key: string) => (key === '?' || key === 'X617' ? linked() : o.xrefOfDoc(doc, key)),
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

type Kind = 'mleader' | 'mline' | 'line' | 'dim';

const XN = 'X617';
const T617 = 'T617';
const D617 = 'D617';
const ML617 = 'Arrows617';
const WALL617 = 'WALL617';
const BLK = 'B617';
/** 결합 이름(전통 결합 — BINDTYPE 0) */
const bound = (n: string) => `${XN}$0$${n}`;

afterEach(() => {
  scriptVars.CMDDIA = 1;
  picked.file = null;
  picked.xdoc = null;
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** 외부 참조 도면 정의: 문자 스타일 T617 · 치수 스타일 D617(DIMTXSTY T617) · 다중 지시선 스타일 Arrows617(문자 T617) · 여러 줄 스타일 WALL617(요소 셋) · 선 종류 DASHED617 · 도면층 L617 */
function sourceDefs(doc: CadDocument): void {
  const std = doc.textStyles.get('STANDARD')!;
  doc.textStyles.set(T617, { ...structuredClone(std), name: T617, handle: 'F6171' });
  const ds = doc.dimStyles.get('STANDARD') ?? [...doc.dimStyles.values()][0]!;
  doc.dimStyles.set(D617, { ...structuredClone(ds), name: D617, handle: 'F6172', vars: { ...ds.vars, DIMTXSTY: T617, DIMASZ: 2.5, DIMTXT: 2.5, DIMSCALE: 1 } });
  doc.header.set('$DIMSTYLE', D617);
  const mlDict = namedDictionary(doc, 'ACAD_MLEADERSTYLE')!;
  const stdMl = mleaderStyles(doc)[0]!.obj;
  const ml: MLeaderStyleObject = { ...structuredClone(stdMl), handle: 'F6173', name: ML617, raw: undefined, textStyleHandle: 'F6171' };
  doc.objects.set(ml.handle, ml);
  mlDict.entries.set(ML617, ml.handle);
  doc.header.set('$CMLEADERSTYLE', ML617);
  const msStd = listMLineStyles(doc)[0]!.style;
  const wall: MLineStyleObject = { ...structuredClone(msStd), handle: 'F6174', name: WALL617, elements: [1, 0, -1].map((offset) => ({ ...structuredClone(msStd.elements[0]!), offset })) };
  doc.objects.set(wall.handle, wall);
  const mDictH = [...(doc.objects.get(doc.rootDictionary!) as DictionaryObject).entries].find(([k]) => k === 'ACAD_MLINESTYLE')![1];
  (doc.objects.get(mDictH) as DictionaryObject).entries.set(WALL617, wall.handle);
  doc.header.set('$CMLSTYLE', WALL617);
  const lt = doc.linetypes.get('CONTINUOUS')!;
  doc.linetypes.set('DASHED617', { ...structuredClone(lt), name: 'DASHED617', handle: 'F6175' });
  doc.layers.set('L617', { ...structuredClone(doc.layers.get('0')!), name: 'L617', handle: 'F6176', linetype: 'DASHED617' });
}

const NO_LT = /^(BYLAYER|BYBLOCK|CONTINUOUS)$/i;

/** 표에 없는 이름·핸들을 가리키는 것(모든 블록 — 613·616차 셈 그대로) */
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

/** 객체가 가리키는 스타일 이름 — 다중 지시선 「스타일/문자 스타일」·여러 줄 「스타일/요소 수」·치수 「스타일/DIMTXSTY」·그 밖 도면층 */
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
  h.st.session.commit({ label: 'ADD617', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
}

const leader = (h: RealApp) => makeMLeader(h.app, { x: 0, y: 0 }, { x: 20, y: 10 }, 'A617', 2.5, { lineType: 1, landing: true, doglegLength: 8 });

/** 모형의 첫 객체(진짜 명령으로 지은 것)를 복사해 담은 블록 B617 — 참조 없이 정의만(XBIND는 블록 표의 정의를 결합) */
function wrapInBlock(h: RealApp): void {
  const s = h.st.session;
  const src = h.doc.blocks.get(MODEL_SPACE)!.entities[0]!;
  const recH = s.newHandle();
  const e = structuredClone(src);
  e.handle = s.newHandle();
  e.owner = recH;
  const record: BlockRecord = { name: BLK, handle: recH, flags: 0, insertUnits: 0, explodable: true, scalable: true };
  const def: BlockDef = { name: BLK, handle: s.newHandle(), recordHandle: recH, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [e], endHandle: s.newHandle() };
  s.commit({
    label: 'SETUP617',
    ops: [
      { kind: 'blockRecord', key: BLK, before: null, after: record },
      { kind: 'blockDef', key: BLK, before: null, after: def },
    ],
  });
}

/**
 * 외부 참조 도면(t.dwg — 처음 활성)에 그 꼴의 객체를 짓고 블록 B617에 담은 뒤, 정의 없는 현재 도면(u617.dwg)을 열어 활성으로 하고
 * 진짜 XATTACH(CMDDIA 0 — 파일 X617.dwg = t.dwg 문서)로 0,0에 부착
 */
async function setup(kind: Kind): Promise<{ h: RealApp; dst: DocState }> {
  const h = makeApp(sourceDefs);
  registerModifyCommands(h.app);
  registerMLineCommands(h.app);
  registerDimCommands(h.app);
  registerBlkXrefCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  if (kind === 'mleader') add(h, leader(h));
  else if (kind === 'line') add(h, { ...line(0, 0, 50, 0), layer: 'L617' });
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
  const want = { mleader: 'MULTILEADER', mline: 'MLINE', line: 'LINE', dim: 'DIMENSION' }[kind];
  expect(typesIn(h.doc, MODEL_SPACE), '외부 참조 도면 객체').toEqual([want]);
  wrapInBlock(h);
  expect(typesIn(h.doc, BLK), '외부 참조 도면의 블록 B617').toEqual([want]);
  expect(missing(h.doc), '외부 참조 도면은 표가 맞음').toEqual([]);
  const xdoc = h.doc;
  const doc2 = createNewDocument('metric');
  const dst = new DocState(2, doc2, 'u617.dwg', 0, 0);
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
  expect(dst.doc.blocks.has(tableKey(bound(BLK))), '결합 전에는 결합 블록 없음').toBe(false);
  expect(missing(dst.doc), '부착한 현재 도면은 표가 맞음').toEqual([]);
  return { h, dst };
}

/** 진짜 -XBIND — 기호 유형(B·LA·D)과 `X617|이름` */
async function xbind(h: RealApp, type: 'B' | 'LA' | 'D', label: string, name: string): Promise<void> {
  const run = h.app.run('-XBIND');
  await answer(h, '기호 유형 입력', type);
  await answer(h, `종속 ${label} 이름 입력`, `${XN}|${name}`);
  await run;
  await settle();
}

const xbindBlock = (h: RealApp) => xbind(h, 'B', '블록', BLK);

/** 꼴 · 결합 블록 안 객체 종류 · 그 객체의 스타일 이름 · 이름표 */
const KINDS: [Kind, string[], string, string][] = [
  ['mleader', ['MULTILEADER'], `${ML617}/${bound(T617)}`, '① 블록 B617 안 다중 지시선(스타일 Arrows617 — 문자 스타일 T617을 핸들로)'],
  ['mline', ['MLINE'], `${WALL617}/3`, '② 블록 B617 안 여러 줄(스타일 WALL617 — 요소 셋)'],
];

describe('617차 셈 — 진짜 -XBIND 블록 결합이 블록 안 객체를 모두 결합 블록에 넣는지(꼴마다)', () => {
  for (const [kind, types, style, label] of KINDS)
    it(`${label}: 결합 블록 안에 있고 표에 없는 이름 0·스타일 이름`, async () => {
      const { h, dst } = await setup(kind);
      await xbindBlock(h);
      expect(typesIn(dst.doc, bound(BLK)), '결합한 블록 X617$0$B617 안').toEqual(types);
      expect(styleOf(dst.doc, firstIn(dst.doc, bound(BLK)))).toBe(style);
      expect(missing(dst.doc)).toEqual([]);
    });
});

describe('617차 결과 — 결합한 도면', () => {
  for (const [kind, types, style, label] of KINDS)
    it(`${label}: DXF 저장 → 다시 읽기 — 결합 블록 안 객체·스타일 이름·표에 없는 이름 0`, async () => {
      const { h, dst } = await setup(kind);
      await xbindBlock(h);
      const back = readCadFile(writeDxf(dst.doc, { version: 'AC1032' }).data, 'x.dxf');
      expect(typesIn(back, bound(BLK))).toEqual(types);
      expect(styleOf(back, firstIn(back, bound(BLK)))).toBe(style);
      expect(missing(back)).toEqual([]);
    });

  it('명령 취소 한 번: 결합 블록이 사라지고 도면층·다중 지시선 스타일·여러 줄 스타일은 결합 전 그대로', async () => {
    const { h, dst } = await setup('mleader');
    const first = { layers: [...dst.doc.layers.keys()].sort(), ml: mlNames(dst.doc), mline: mlineNames(dst.doc), blocks: [...dst.doc.blocks.keys()].sort() };
    await xbindBlock(h);
    expect(dst.session.undoTop()?.label, '결합 한 단계').toMatch(/XBIND/);
    dst.session.undo();
    expect([...dst.doc.blocks.keys()].sort()).toEqual(first.blocks);
    expect([...dst.doc.layers.keys()].sort()).toEqual(first.layers);
    expect(mlNames(dst.doc)).toEqual(first.ml);
    expect(mlineNames(dst.doc)).toEqual(first.mline);
    expect(missing(dst.doc)).toEqual([]);
  });
});

describe('617차 견줌(고치기 전에도 같을 것)', () => {
  it('블록 안 LINE(도면층 L617·선 종류 DASHED617): X617$0$L617(선 종류 X617$0$DASHED617)·표에 없는 이름 0', async () => {
    const { h, dst } = await setup('line');
    await xbindBlock(h);
    expect(typesIn(dst.doc, bound(BLK))).toEqual(['LINE']);
    expect(firstIn(dst.doc, bound(BLK))!.layer).toBe(bound('L617'));
    expect(dst.doc.layers.get(tableKey(bound('L617')))?.linetype).toBe(bound('DASHED617'));
    expect(missing(dst.doc)).toEqual([]);
  });

  it('블록 안 치수(D617 — DIMTXSTY T617): X617$0$D617/X617$0$T617·표에 없는 이름 0', async () => {
    const { h, dst } = await setup('dim');
    await xbindBlock(h);
    expect(typesIn(dst.doc, bound(BLK))).toEqual(['DIMENSION']);
    expect(styleOf(dst.doc, firstIn(dst.doc, bound(BLK)))).toBe(`${bound(D617)}/${bound(T617)}`);
    expect(missing(dst.doc)).toEqual([]);
  });

  it('-XBIND 도면층(LA) L617: X617$0$L617(선 종류 X617$0$DASHED617)·X617|L617 지움·표에 없는 이름 0', async () => {
    const { h, dst } = await setup('line');
    expect(dst.doc.layers.has(tableKey(`${XN}|L617`)), '부착이 만든 의존 도면층').toBe(true);
    await xbind(h, 'LA', '도면층', 'L617');
    expect(dst.doc.layers.get(tableKey(bound('L617')))?.linetype).toBe(bound('DASHED617'));
    expect(dst.doc.layers.has(tableKey(`${XN}|L617`))).toBe(false);
    expect(missing(dst.doc)).toEqual([]);
  });

  it('-XBIND 치수 스타일(D) D617: X617$0$D617(DIMTXSTY X617$0$T617)·X617|D617 지움·표에 없는 이름 0', async () => {
    const { h, dst } = await setup('line');
    expect(dst.doc.dimStyles.has(tableKey(`${XN}|D617`)), '부착이 만든 의존 치수 스타일').toBe(true);
    await xbind(h, 'D', '치수 스타일', D617);
    expect(dst.doc.dimStyles.get(tableKey(bound(D617)))?.vars.DIMTXSTY).toBe(bound(T617));
    expect(dst.doc.dimStyles.has(tableKey(`${XN}|D617`))).toBe(false);
    expect(missing(dst.doc)).toEqual([]);
  });
});
