// @vitest-environment jsdom
/**
 * 613차: 비교 스냅샷 내보내기가 스냅샷 도면 표에 없는 이름을 가리키는지 — ROADMAP 「다음 후보(612차 …)」.
 * COMPAREEXPORT(`app/compare.ts` `compareExport` → `edit/compare/transfer.ts` `buildSnapshot`)는 비교 도면에만 있는 객체를 따로 셈한
 * 계획(`planImport` — 도면층·선 종류·문자 스타일(`style` 칸)·치수 스타일·블록)으로 스냅샷 도면에 바로 넣는다. 612차가 COMPAREIMPORT를
 * 붙여넣기(PASTECLIP — `app/pastedeps.ts` 정의 복사기)와 같은 정의 가져오기로 맞췄지만, 스냅샷 길은 그대로라 다중 지시선 스타일·
 * 여러 줄 스타일·치수 스타일이 쓰는 문자 스타일(DIMTXSTY)·핸들로 가리키는 문자 스타일이 빠질 수 있다(코드 셈).
 * - 셈(꼴마다 따로): 원본 도면(t.dwg)에서 진짜 명령(MLINE·DIMLINEAR — 다중 지시선은 MLEADER 명령의 만들기 도우미 `makeMLeader`)으로 지은
 *   객체를, 정의 없는 현재 도면(u613.dwg)에서 진짜 -COMPARE → COMPAREEXPORT로 낸 스냅샷 도면의 표에 없는 이름·핸들과 객체가 가리키는 스타일 이름.
 * - 결과: 스냅샷 DXF 저장 → 다시 읽기의 없는 이름·스타일 이름.
 * - 견줌: 이미 넣는 표(도면층·선 종류 — LINE) · 같은 객체를 COMPAREIMPORT(612차가 맞춤)로 들여온 현재 도면 · 같은 꼴의 다른 내보내기
 *   WBLOCK 객체(명령이 부르는 `edit/util/wblock.ts` `buildWblockDocument` — 원본 사본에서 안 쓰는 정의만 빼는 길이라 고치기 전에도 맞음).
 * - 고치기 전 13개 가운데 5개 실패(셈 셋·DXF 다시 읽기의 다중 지시선·여러 줄 스타일 이름) — 스냅샷도 붙여넣기와 같은 정의 가져오기로 고침.
 * - 세는 길: 612차 compareimport612 틀(비교 셈·덧그림 설치는 바꿔 끼움 — 원본 모형 객체를 모두 「비교 도면에서만」으로) + 스냅샷 받기는
 *   469차 cancel469 꼴(엔진 `adopt`를 바꿔 끼워 받은 스냅샷 문서를 잡고, 새 탭 붙이기는 막음 — 가짜 엔진에는 adopt가 없다).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, DictionaryObject, Entity, MLeaderStyleObject, MLineStyleObject } from '../../src/core/model';
import { MODEL_SPACE, normalizeHandle, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { closeCompare, registerCompareCommands } from '../../src/app/compare';
import { CompareSession } from '../../src/app/compare-session';
import { DocState } from '../../src/app/docstate';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerModifyCommands } from '../../src/app/modify';
import { registerMLineCommands } from '../../src/app/mlinecmds';
import { registerDimCommands } from '../../src/app/dimcmds';
import { makeMLeader } from '../../src/app/annotate';
import { listMLineStyles } from '../../src/edit/mline/style';
import { mleaderStyles, namedDictionary } from '../../src/edit/layertools/clone';
import { EditSession } from '../../src/edit/session';
import { SNAPSHOT_LAYERS } from '../../src/edit/compare/transfer';
import { buildWblockDocument } from '../../src/edit/util/wblock';
import { writeDxf } from '../../src/io/dxf/writer';
import { readCadFile } from '../../src/io/index';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
// 비교 도구 막대는 빈 칸(셸이 없는 시험 앱 — 458차 꼴)
vi.mock('../../src/app/compare-ui', async (orig) => ({
  ...(await orig<object>()),
  CompareToolbar: class {
    update(): void {}
    setVisible(): void {}
    dispose(): void {}
  },
}));

HTMLCanvasElement.prototype.getContext = (() => null) as never;

type Kind = 'mleader' | 'mline' | 'dim' | 'line';

const T613 = 'T613';
const D613 = 'D613';
const ML613 = 'Arrows613';
const WALL613 = 'WALL613';
const DOT = '_DOT';

beforeEach(() => {
  // 비교 셈: 원본 도면의 모형 객체를 모두 「비교 도면에서만」으로(객체 상자는 compareBoxes가 entityBounds로 물러나 셈)
  vi.spyOn(CompareSession.prototype, 'compare').mockImplementation(function (this: CompareSession) {
    const src = (this as unknown as { src: { doc: CadDocument } }).src.doc;
    const r = { onlyCurrent: [], onlyCompare: src.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle), common: 0, filtered: { current: 0, compare: 0 }, sameLineage: false };
    this.result = r as never;
    return r as never;
  });
  vi.spyOn(CompareSession.prototype, 'install').mockImplementation(() => {});
});

afterEach(() => {
  closeCompare();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** 원본 도면 정의: 문자 스타일 T613 · 치수 스타일 D613(DIMTXSTY T613·DIMBLK _DOT) · 다중 지시선 스타일 Arrows613(문자 T613) · 여러 줄 스타일 WALL613 · 선 종류 DASHED613 · 도면층 L613 */
function sourceDefs(doc: CadDocument): void {
  const std = doc.textStyles.get('STANDARD')!;
  doc.textStyles.set(T613, { ...structuredClone(std), name: T613, handle: 'F6131' });
  const ds = doc.dimStyles.get('STANDARD') ?? [...doc.dimStyles.values()][0]!;
  doc.dimStyles.set(D613, { ...structuredClone(ds), name: D613, handle: 'F6132', vars: { ...ds.vars, DIMTXSTY: T613, DIMBLK: DOT, DIMASZ: 2.5, DIMTXT: 2.5, DIMSCALE: 1 } });
  doc.header.set('$DIMSTYLE', D613);
  const mlDict = namedDictionary(doc, 'ACAD_MLEADERSTYLE')!;
  const stdMl = mleaderStyles(doc)[0]!.obj;
  const ml: MLeaderStyleObject = { ...structuredClone(stdMl), handle: 'F6133', name: ML613, raw: undefined, textStyleHandle: 'F6131' };
  doc.objects.set(ml.handle, ml);
  mlDict.entries.set(ML613, ml.handle);
  doc.header.set('$CMLEADERSTYLE', ML613);
  const msStd = listMLineStyles(doc)[0]!.style;
  const wall: MLineStyleObject = { ...structuredClone(msStd), handle: 'F6134', name: WALL613 };
  doc.objects.set(wall.handle, wall);
  const mDictH = [...(doc.objects.get(doc.rootDictionary!) as DictionaryObject).entries].find(([k]) => k === 'ACAD_MLINESTYLE')![1];
  (doc.objects.get(mDictH) as DictionaryObject).entries.set(WALL613, wall.handle);
  doc.header.set('$CMLSTYLE', WALL613);
  const lt = doc.linetypes.get('CONTINUOUS')!;
  doc.linetypes.set('DASHED613', { ...structuredClone(lt), name: 'DASHED613', handle: 'F6135' });
  doc.layers.set('L613', { ...structuredClone(doc.layers.get('0')!), name: 'L613', handle: 'F6136', linetype: 'DASHED613' });
}

const NO_LT = /^(BYLAYER|BYBLOCK|CONTINUOUS)$/i;

/** 표에 없는 이름·핸들을 가리키는 것(객체가 쓰는 치수 스타일의 DIMTXSTY·화살촉 블록 포함 — 612차 셈 그대로) */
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
    for (const n of ['DIMBLK', 'DIMBLK1', 'DIMBLK2', 'DIMLDRBLK']) {
      const b = v[n];
      if (typeof b === 'string' && b && !doc.blocks.has(tableKey(b))) out.add(`${n}:${b}`);
    }
  }
  return [...out].sort();
}

/** 모형 객체(하나)가 가리키는 스타일 이름 — 다중 지시선 「스타일/문자 스타일」·여러 줄 스타일·치수 「스타일/DIMTXSTY」(표에 없으면 ?) */
function styleOf(doc: CadDocument): string {
  const e = doc.blocks.get(MODEL_SPACE)!.entities[0]!;
  const textName = (h: string | undefined) => [...doc.textStyles.values()].find((t) => !!h && normalizeHandle(t.handle) === normalizeHandle(h))?.name ?? '?';
  if (e.type === 'MULTILEADER') {
    const s = mleaderStyles(doc).find((x) => !!e.styleHandle && normalizeHandle(x.obj.handle) === normalizeHandle(e.styleHandle));
    return `${s?.name ?? '?'}/${textName(e.textStyleHandle)}`;
  }
  if (e.type === 'MLINE') return listMLineStyles(doc).find((s) => tableKey(s.name) === tableKey(e.styleName))?.name ?? '?';
  if (e.type === 'DIMENSION') {
    const d = doc.dimStyles.get(tableKey(e.dimStyle));
    const t = (d?.vars as Record<string, unknown> | undefined)?.DIMTXSTY;
    return `${d?.name ?? '?'}/${(typeof t === 'string' && doc.textStyles.get(tableKey(t))?.name) || '?'}`;
  }
  return e.layer;
}

const types = (doc: CadDocument): string[] => doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.type).sort();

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
  h.st.session.commit({ label: 'ADD613', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
}

/** 원본 도면(t.dwg — 처음 활성)에 그 꼴의 객체를 짓고, 정의 없는 현재 도면(u613.dwg)을 열어 활성으로 */
async function setup(kind: Kind): Promise<{ h: RealApp; dst: DocState }> {
  const h = makeApp(sourceDefs);
  registerModifyCommands(h.app);
  registerMLineCommands(h.app);
  registerDimCommands(h.app);
  registerCompareCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.dynOn = false;
  if (kind === 'mleader') add(h, makeMLeader(h.app, { x: 0, y: 0 }, { x: 20, y: 10 }, 'A613', 2.5, { lineType: 1, landing: true, doglegLength: 8 }));
  else if (kind === 'line') add(h, { ...line(0, 0, 50, 0), layer: 'L613' });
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
  const want = { mleader: 'MULTILEADER', mline: 'MLINE', dim: 'DIMENSION', line: 'LINE' }[kind];
  expect(types(h.doc), '원본 객체').toEqual([want]);
  expect(missing(h.doc), '원본 도면은 표가 맞음').toEqual([]);
  const doc2 = createNewDocument('metric');
  const dst = new DocState(2, doc2, 'u613.dwg', 0, 0);
  dst.session = new EditSession(doc2, () => {});
  bindCommitHooks(h.app, dst);
  h.app.docs.push(dst);
  h.app.activate(dst);
  expect(types(dst.doc), '현재 도면 모형은 빔').toEqual([]);
  expect(missing(dst.doc), '현재 도면은 표가 맞음').toEqual([]);
  for (const n of [T613, D613, 'DASHED613', 'L613']) expect([dst.doc.textStyles, dst.doc.dimStyles, dst.doc.linetypes, dst.doc.layers].some((t) => t.has(n)), `현재 도면에 ${n} 없음`).toBe(false);
  return { h, dst };
}

/** 받아들인 워커 문서 꼴(cancel469 꼴) */
const opened = (docId: number) => ({ docId, doc: createNewDocument('metric'), readMs: 0, model: { ms: 0, list: { minX: 0, minY: 0, maxX: 10, maxY: 10, entities: [] } } });

/** 진짜 -COMPARE(원본 t.dwg) → COMPAREEXPORT: 엔진이 받은 스냅샷 문서 */
async function compareExport(h: RealApp): Promise<CadDocument> {
  await h.app.run('-COMPARE', 't.dwg');
  await settle();
  const snaps: CadDocument[] = [];
  Object.assign(h.app.engine, { adopt: vi.fn(async (_name: string, d: CadDocument) => (snaps.push(d), opened(613))) });
  vi.spyOn(h.app, 'addDocument').mockImplementation((() => h.st) as never);
  await h.app.run('COMPAREEXPORT');
  await settle();
  expect(snaps, '스냅샷 하나').toHaveLength(1);
  return snaps[0]!;
}

/** 진짜 -COMPARE(원본 t.dwg) → COMPAREIMPORT 모두(ALL) — 612차 길 */
async function compareImport(h: RealApp): Promise<void> {
  await h.app.run('-COMPARE', 't.dwg');
  await settle();
  const run = h.app.run('COMPAREIMPORT');
  await answer(h, '비교된 도면에서 가져올 객체 선택', 'ALL');
  await answer(h, '비교된 도면에서 가져올 객체 선택', '');
  await run;
  await settle();
}

/** 꼴 · 객체 종류 · 원본 스타일 이름(styleOf) · 이름표 */
const KINDS: [Kind, string, string, string][] = [
  ['mleader', 'MULTILEADER', `${ML613}/${T613}`, '다중 지시선(스타일 Arrows613 — 문자 스타일 T613을 핸들로)'],
  ['mline', 'MLINE', WALL613, '여러 줄(스타일 WALL613)'],
  ['dim', 'DIMENSION', `${D613}/${T613}`, '치수(스타일 D613 — DIMTXSTY T613·화살촉 _DOT)'],
];

describe('613차 셈 — COMPAREEXPORT 스냅샷 도면이 표에 없는 이름을 가리키는지', () => {
  for (const [kind, type, style, label] of KINDS)
    it(`${label}: 스냅샷의 없는 이름 0·스타일 이름이 원본과 같음`, async () => {
      const { h } = await setup(kind);
      expect(styleOf(h.doc), '원본 스타일').toBe(style);
      const snap = await compareExport(h);
      expect(types(snap)).toEqual([type]);
      expect(snap.blocks.get(MODEL_SPACE)!.entities[0]!.layer).toBe(SNAPSHOT_LAYERS.compare);
      expect(missing(snap)).toEqual([]);
      expect(styleOf(snap)).toBe(style);
    });
});

describe('613차 결과 — 스냅샷 DXF 저장 → 다시 읽기', () => {
  for (const [kind, type, style, label] of KINDS)
    it(`${label}: 다시 읽은 스냅샷의 없는 이름 0·스타일 이름이 원본과 같음`, async () => {
      const { h } = await setup(kind);
      const snap = await compareExport(h);
      const back = readCadFile(writeDxf(snap, { version: 'AC1032' }).data, 'x.dxf');
      expect(types(back)).toEqual([type]);
      expect(missing(back)).toEqual([]);
      expect(styleOf(back)).toBe(style);
    });
});

describe('613차 견줌(고치기 전에도 같을 것)', () => {
  it('이미 넣는 표 — 도면층 L613·선 종류 DASHED613인 LINE: 스냅샷의 없는 이름 0', async () => {
    const { h } = await setup('line');
    const snap = await compareExport(h);
    expect(types(snap)).toEqual(['LINE']);
    expect(snap.layers.get('L613')?.linetype).toBe('DASHED613');
    expect(missing(snap)).toEqual([]);
  });

  // 같은 꼴의 다른 내보내기 — WBLOCK 객체(명령이 부르는 `buildWblockDocument`): 원본 사본에서 안 쓰는 정의만 빼는 길이라 정의를 들여오지 않는다
  for (const [kind, type, style, label] of KINDS)
    it(`WBLOCK 객체(buildWblockDocument) — ${label}: 새 도면의 없는 이름 0·스타일 이름이 원본과 같음`, async () => {
      const { h } = await setup(kind);
      const handles = h.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle);
      const out = buildWblockDocument(h.doc, { kind: 'objects', handles, base: { x: 0, y: 0 } }).doc;
      expect(types(out)).toEqual([type]);
      expect(missing(out)).toEqual([]);
      expect(styleOf(out)).toBe(style);
    });

  for (const [kind, type, style, label] of KINDS)
    it(`COMPAREIMPORT(612차 길) — ${label}: 현재 도면의 없는 이름 0·스타일 이름이 원본과 같음`, async () => {
      const { h, dst } = await setup(kind);
      await compareImport(h);
      expect(types(dst.doc)).toEqual([type]);
      expect(missing(dst.doc)).toEqual([]);
      expect(styleOf(dst.doc)).toBe(style);
    });
});
