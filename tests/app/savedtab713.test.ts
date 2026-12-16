// @vitest-environment jsdom
/**
 * 713차 ① 저장할 때의 탭 — 진짜 App + 진짜 EngineClient + 진짜 워커 처리기(가짜 Worker 다리 — convert/pdf-make 꼴, 화면·글꼴만 가짜)로 열고·탭을 바꾸고·저장하고·다시 연다.
 *  - 전에는 저장이 파일에서 읽은 $TILEMODE를 그대로 썼고(탭을 바꿔도), 활성 배치(*Paper_Space)도 파일 그대로였으며, 열기는 $TILEMODE 0이어도 늘 모형 탭이었다.
 *  - 근거: Autodesk 「TILEMODE」·「CTAB」(712차 — 도면에 저장하는 변수), 지원 글 「AutoCAD drawings always open in the model space although it was last saved in the
 *    Layout」(AutoCAD는 마지막으로 저장한 보기로 연다), ezdxf 「Layout Management Structures」(활성 배치의 블록 이름은 *Paper_Space, 나머지는 *Paper_Space0 …).
 *  - 그림 없는 배치는 모형 탭으로(결정 — app.ts openSavedTab).
 * ② 같은 값을 바꾸는 길 가운데 한 길만 검사하던 것 셋: 변수(SETVAR·변수 이름·AutoLISP setvar)의 동결된 CLAYER·없는 CMLSTYLE, 치수 변수의 범위·없는 이름
 *    (DIMOVERRIDE·치수 스타일 상자는 거절), AutoLISP entmod·entmake의 문자 스타일·높이·선종류 축척·선가중치·도면층 이름·현재 도면층 동결(팔레트·명령은 거절).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { autosaveNow } from '../../src/app/autosave';
import { registerCommands } from '../../src/app/commands';
import type { DocState } from '../../src/app/docstate';
import { registerLispCommands } from '../../src/app/lisp';
import { registerRefEditCommands } from '../../src/app/refedit';
import { saveDefaultBytes } from '../../src/app/save';
import { registerSysvarCommands } from '../../src/app/sysvars';
import { registerTableCommands } from '../../src/app/tables';
import type { CadDocument, Entity, HeaderValue, Layer, Layout, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { parseVarValue } from '../../src/edit/annot/override';
import { namedDictionary } from '../../src/edit/layertools/clone';
import { buildWblockDocument } from '../../src/edit/util/wblock';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import type { FromWorker, ToWorker } from '../../src/worker/protocol';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class TabView extends FakeView {
    override renderer = { upload: () => ({ chunks: [], groups: [], groupSize: 0, src: [] }), dispose() {}, hideEntities() {} };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: TabView };
});
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/loadpreview', () => ({ LoadPreview: class { empty = true; add() {} dispose() {} } }));

let workerSelf: { onmessage: (ev: { data: ToWorker }) => Promise<void>; postMessage: (m: FromWorker) => void };
const sent: ToWorker[] = [];
/** 이 공간의 그리기를 워커가 실패한 것처럼(빈 글이면 하지 않음) */
let failSpace = '';
/** 공간 그리기를 이 약속이 풀릴 때까지 붙든다 */
let held: Promise<void> | null = null;

/** 가짜 Worker: 보내기는 진짜 처리기로, 처리기의 보내기는 이 워커의 onmessage로. 진짜 Worker처럼 문서를 복제해 건넨다 */
class BridgeWorker {
  onmessage?: (ev: { data: FromWorker }) => void;
  onerror = null;
  onmessageerror = null;
  constructor() {
    workerSelf.postMessage = (m) => {
      const data = structuredClone(m);
      queueMicrotask(() => this.onmessage?.({ data }));
    };
  }
  postMessage(m: ToWorker): void {
    sent.push(m);
    if (m.type === 'build' && m.space === failSpace) {
      queueMicrotask(() => this.onmessage?.({ data: { type: 'error', id: m.id, code: 'internal', message: 'build (test)' } }));
      return;
    }
    const data = structuredClone(m);
    const go = (): void => void workerSelf.onmessage({ data });
    if (m.type === 'build' && held) void held.then(go);
    else queueMicrotask(go);
  }
  terminate(): void {}
}
const stub = (): void => {
  vi.stubGlobal('self', workerSelf);
  vi.stubGlobal('Worker', BridgeWorker);
};

beforeAll(async () => {
  // location: jsdom 환경의 변환이 워커 주소를 self.location으로 푼다
  workerSelf = { postMessage: () => {}, location: window.location } as unknown as typeof workerSelf;
  stub();
  await import('../../src/worker/engine.worker');
});
beforeEach(stub);
afterEach(() => {
  sent.length = 0;
  failSpace = '';
  held = null;
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});
afterAll(() => vi.unstubAllGlobals());

// ---------------------------------------------------------------------------
// 시험 도면
// ---------------------------------------------------------------------------

const line = (handle: string, x: number, paper = false): Entity =>
  ({ ...entityDefaults(), handle, layer: '0', paperSpace: paper || undefined, type: 'LINE', start: { x, y: 0, z: 0 }, end: { x, y: 10, z: 0 } }) as Entity;

/** 새 도면에 배치 Layout2(*Paper_Space0)를 더하고 공간마다 선 하나씩(모형 x 1, Layout1 x 2, Layout2 x 3). tile은 파일의 $TILEMODE */
function twoLayouts(tile: 0 | 1, draw: { model?: boolean; layout1?: boolean } = {}): CadDocument {
  const doc = createNewDocument('metric');
  const l1 = doc.layouts.find((l) => tableKey(l.blockName) === '*PAPER_SPACE')!;
  const rec1 = doc.blockRecords.get('*PAPER_SPACE')!;
  const def1 = doc.blocks.get('*PAPER_SPACE')!;
  doc.blockRecords.set('*PAPER_SPACE0', { ...rec1, name: '*Paper_Space0', handle: 'E01', layout: 'E04' });
  doc.blocks.set('*PAPER_SPACE0', { ...def1, name: '*Paper_Space0', handle: 'E02', endHandle: 'E03', recordHandle: 'E01', entities: [] });
  const l2: Layout = { ...structuredClone(l1), name: 'Layout2', handle: 'E04', tabOrder: 2, blockRecord: 'E01', blockName: '*Paper_Space0' };
  doc.layouts.push(l2);
  const dict = namedDictionary(doc, 'ACAD_LAYOUT')!;
  dict.entries.set('Layout2', 'E04');
  doc.objects.set('E04', { type: 'LAYOUT', handle: 'E04', owner: dict.handle, reactors: [dict.handle], layout: l2 } as never);
  const add = (key: string, e: Entity): void => {
    e.owner = doc.blocks.get(key)!.recordHandle;
    doc.blocks.get(key)!.entities.push(e);
    doc.entityIndex.set(e.handle, e);
  };
  if (draw.model !== false) add(MODEL_SPACE, line('F01', 1));
  if (draw.layout1 !== false) add('*PAPER_SPACE', line('F02', 2, true));
  add('*PAPER_SPACE0', line('F03', 3, true));
  doc.header.set('$TILEMODE', tile);
  doc.header.set('$HANDSEED', 'FFFF');
  return doc;
}

type Fmt = { ext: 'dwg' | 'dxf'; version: string };
const FORMATS: Fmt[] = [
  { ext: 'dwg', version: 'AC1032' },
  { ext: 'dwg', version: 'AC1018' },
  { ext: 'dwg', version: 'AC1015' },
  { ext: 'dxf', version: 'AC1032' },
  { ext: 'dxf', version: 'AC1015' },
];
const bytesOf = (doc: CadDocument, f: Fmt): ArrayBuffer => {
  const d = (f.ext === 'dwg' ? writeDwg(doc, { version: f.version as never }) : writeDxf(doc, { version: f.version as never })).data;
  return d.slice().buffer as ArrayBuffer;
};
const read = (b: Uint8Array, f: Fmt): CadDocument => (f.ext === 'dwg' ? readDwg(b) : readDxf(b));

/** 배치 이름 → [블록 열쇠, 그 안 선의 x] — 탭 차례 */
const layoutsOf = (doc: CadDocument): [string, string, number[]][] =>
  [...doc.layouts]
    .sort((a, b) => a.tabOrder - b.tabOrder)
    .map((l) => [l.name, tableKey(l.blockName), (doc.blocks.get(tableKey(l.blockName))?.entities ?? []).flatMap((e) => (e.type === 'LINE' ? [e.start.x] : []))]);

/** 여는 동안 덮개 글·몫 */
const busy: [string | null, number | undefined][] = [];

function newApp(): RealApp {
  const h = makeApp();
  // 처음 문서(makeApp)는 닫아 둔다 — 이 시험은 연 파일만
  h.app.docs.length = 0;
  h.app.active = null;
  busy.length = 0;
  h.app.ui.setBusy = (t, v) => void busy.push([t, v]);
  registerCommands(h.app);
  registerRefEditCommands(h.app); // 저장을 감싸는 참조 편집 가드(탭을 그대로 넘기는지)
  return h;
}
async function open(h: RealApp, b: ArrayBuffer, f: Fmt): Promise<DocState> {
  const st = await h.app.openFile(`t.${f.ext}`, b);
  expect(st, `열림(시험 전제): ${h.out().join(' / ')}`).toBeTruthy();
  return st!;
}
const tab = (st: DocState): string => st.layoutFor(st.displaySpace)?.name ?? '?';
const keyOf = (st: DocState, name: string): string => tableKey(st.layouts.find((l) => l.name === name)!.blockName);

// ---------------------------------------------------------------------------
// ① 탭
// ---------------------------------------------------------------------------

describe('713차 ① 저장할 때의 탭', () => {
  it.each(FORMATS)('$ext $version: 배치 탭에서 저장하면 TILEMODE 0과 그 배치가 활성(*Paper_Space) — 다시 열면 그 탭', async (f) => {
    const h = newApp();
    const st = await open(h, bytesOf(twoLayouts(1), f), f);
    expect(tab(st)).toBe('Model');
    await h.app.setSpace(keyOf(st, 'Layout2'));
    const keys = [...st.doc.blocks.keys()];
    const out = await saveDefaultBytes(h.app, st);
    const back = read(out, f);
    expect(back.header.get('$TILEMODE')).toBe(0);
    expect(layoutsOf(back)).toEqual([
      ['Model', '*MODEL_SPACE', [1]],
      ['Layout1', '*PAPER_SPACE0', [2]],
      ['Layout2', '*PAPER_SPACE', [3]],
    ]);
    // 화면 문서의 블록 열쇠는 그대로(장면·카메라·명령 취소 기록이 쓴다)
    expect([...st.doc.blocks.keys()]).toEqual(keys);
    const again = await open(h, out.slice().buffer as ArrayBuffer, f);
    expect(tab(again)).toBe('Layout2');
    // 모형 탭에서 저장하면 1로 돌아가되, 마지막으로 본 배치는 활성 배치로 남는다
    await h.app.setSpace(MODEL_SPACE);
    const third = read(await saveDefaultBytes(h.app, again), f);
    expect([third.header.get('$TILEMODE'), layoutsOf(third)[2]]).toEqual([1, ['Layout2', '*PAPER_SPACE', [3]]]);
  });

  it('배치 탭으로 저장한 도면을 열면 그 배치, 모형 탭에서 저장하면 $TILEMODE 1(전에는 파일의 0이 그대로)', async () => {
    const h = newApp();
    const f = FORMATS[0]!;
    const st = await open(h, bytesOf(twoLayouts(0), f), f);
    expect(tab(st)).toBe('Layout1');
    // 여는 동안 막대는 뒤로 가지 않고(모름 −1은 뺌 — 714차), 마지막에 한 번 걷힌다
    const pct = busy.filter(([t, v]) => t !== null && (v ?? 0) >= 0).map(([, v]) => v ?? 0);
    expect(busy.filter(([t]) => t === '배치 그리는 중…')).toEqual([['배치 그리는 중…', -1]]);
    expect(pct.every((v, i) => v >= (pct[i - 1] ?? 0)), pct.join(' ')).toBe(true);
    expect(busy.filter(([t]) => t === null)).toHaveLength(1);
    await h.app.setSpace(MODEL_SPACE);
    expect(read(await saveDefaultBytes(h.app, st), f).header.get('$TILEMODE')).toBe(1);
  });

  it('R12 DXF는 배치가 하나뿐 — 마지막으로 본 배치를 남긴다(전에는 늘 첫 배치)', async () => {
    const h = newApp();
    const st = await open(h, bytesOf(twoLayouts(1), FORMATS[3]!), FORMATS[3]!);
    await h.app.setSpace(keyOf(st, 'Layout2'));
    st.doc.version = 'AC1009';
    const back = readDxf(await saveDefaultBytes(h.app, st));
    expect([back.version, back.header.get('$TILEMODE')]).toEqual(['AC1009', 0]);
    expect(back.blocks.get('*PAPER_SPACE')!.entities.map((e) => (e as unknown as { start: { x: number } }).start.x)).toEqual([3]);
  });

  it('그림 없는 배치로 저장된 도면은 모형 탭으로(모형에 그림이 있을 때), 둘 다 비었으면 배치 탭', async () => {
    const h = newApp();
    const f = FORMATS[0]!;
    expect(tab(await open(h, bytesOf(twoLayouts(0, { layout1: false }), f), f))).toBe('Model');
    expect(tab(await open(h, bytesOf(twoLayouts(0, { layout1: false, model: false }), f), f))).toBe('Layout1');
  });

  it('탭을 바꾼 뒤 연 뒤 고리(보기 링크 등)가 돈다 — 링크의 탭이 이긴다', async () => {
    const h = newApp();
    const f = FORMATS[3]!;
    const seen: string[] = [];
    h.app.onOpened = (st) => void seen.push(tab(st));
    const st = await open(h, bytesOf(twoLayouts(0), f), f);
    expect(seen).toEqual(['Layout1']);
    await h.app.trySetSpace(MODEL_SPACE);
    expect(tab(st)).toBe('Model');
  });

  it('배치를 그리는 사이 도면을 닫으면 조용히 끝난다(연 뒤 고리·오류 줄 없음)', async () => {
    const h = newApp();
    const f = FORMATS[0]!;
    const opened = vi.fn();
    h.app.onOpened = opened;
    let release = (): void => {};
    held = new Promise((r) => (release = r));
    const ready = h.app.openFile('t.dwg', bytesOf(twoLayouts(0), f));
    await vi.waitFor(() => expect(sent.some((m) => m.type === 'build')).toBe(true), { timeout: 3000, interval: 1 });
    await h.app.close(h.app.active!, true);
    release();
    await ready;
    expect([h.app.docs.length, opened.mock.calls.length]).toEqual([0, 0]);
    expect(h.cmd.lines.filter((l) => l.cls === 'err')).toEqual([]);
  });

  it('그 배치를 그리지 못하면 모형 탭에 남고 도면은 열린다(까닭은 명령행에)', async () => {
    const h = newApp();
    failSpace = '*PAPER_SPACE';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const st = await open(h, bytesOf(twoLayouts(0), FORMATS[0]!), FORMATS[0]!);
    expect(tab(st)).toBe('Model');
    expect(h.out().join('\n')).toContain('build (test)');
    vi.mocked(console.error).mockRestore();
  });

  it('활성 배치(*Paper_Space)를 지우고 저장해도 빈 배치가 새로 생기지 않는다', async () => {
    const h = newApp();
    const f = FORMATS[0]!;
    const st = await open(h, bytesOf(twoLayouts(1), f), f);
    const l1 = st.layouts.find((l) => l.name === 'Layout1')!;
    const key = tableKey(l1.blockName);
    st.session.commit({
      label: 'LAYOUT',
      ops: [
        { kind: 'layout', key, before: l1, after: null },
        { kind: 'object', key: l1.handle, before: st.doc.objects.get(l1.handle)!, after: null },
        { kind: 'blockDef', key, before: st.doc.blocks.get(key)!, after: null },
        { kind: 'blockRecord', key, before: st.doc.blockRecords.get(key)!, after: null },
      ],
    });
    expect(layoutsOf(read(await saveDefaultBytes(h.app, st), f))).toEqual([
      ['Model', '*MODEL_SPACE', [1]],
      ['Layout2', '*PAPER_SPACE', [3]],
    ]);
  });

  it('자동 저장본도 지금 탭으로', async () => {
    const h = newApp();
    const st = await open(h, bytesOf(twoLayouts(1), FORMATS[0]!), FORMATS[0]!);
    await h.app.setSpace(keyOf(st, 'Layout2'));
    st.session.commit({ label: 'X', ops: [{ kind: 'header', name: '$LTSCALE', before: st.doc.header.get('$LTSCALE'), after: 2 }] });
    await autosaveNow(h.app);
    const save = sent.filter((m) => m.type === 'save').at(-1) as { tab?: unknown };
    expect(save.tab).toEqual({ model: false, layout: '*PAPER_SPACE0' });
  });

  it('뷰포트 안이면 그 배치, 블록 편집기면 돌아갈 공간을 저장한다', async () => {
    const h = newApp();
    const st = await open(h, bytesOf(twoLayouts(1), FORMATS[0]!), FORMATS[0]!);
    st.msVp = { layout: '*PAPER_SPACE0', handle: 'X' };
    expect(st.savedTab).toEqual({ model: false, layout: '*PAPER_SPACE0' });
    st.msVp = null;
    st.blockEdit = { name: 'B', key: 'B', back: '*PAPER_SPACE', depth: 0 };
    st.space = 'B';
    expect(st.savedTab).toEqual({ model: false, layout: '*PAPER_SPACE' });
  });

  it('WBLOCK(객체): 배치 탭으로 저장한 도면에서 써도 모형 탭($TILEMODE 1) — 배치는 비어 있다', () => {
    const doc = twoLayouts(0);
    const out = buildWblockDocument(doc, { kind: 'objects', handles: ['F01'], base: { x: 0, y: 0 } }).doc;
    expect(out.header.get('$TILEMODE')).toBe(1);
    expect(doc.header.get('$TILEMODE')).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// ② 같은 값, 다른 길
// ---------------------------------------------------------------------------

const START: Record<string, HeaderValue> = {
  $CLAYER: '0', $CMLSTYLE: 'Standard', $DIMDEC: 2, $DIMTAD: 1, $DIMASZ: 2.5, $DIMGAP: 0.625, $DIMSCALE: 1, $DIMTXT: 2.5, $DIMLTYPE: '', $DIMBLK: '', $DIMTIH: 0, $HANDSEED: 'FFFF',
};

function varApp(): RealApp {
  const h = makeApp();
  registerCommands(h.app);
  registerTableCommands(h.app);
  registerSysvarCommands(h.app);
  registerLispCommands(h.app);
  const zero = h.doc.layers.get('0')!;
  h.doc.layers.set(tableKey('얼음'), { ...zero, name: '얼음', handle: 'D01', frozen: true });
  h.doc.layers.set('A', { ...zero, name: 'A', handle: 'D02' });
  const t = { ...entityDefaults(), handle: 'D10', layer: '0', type: 'TEXT', insert: { x: 0, y: 0, z: 0 }, height: 3, text: 'T', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 } as TextEntity;
  t.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: MODEL_SPACE, entity: t }] });
  for (const [k, v] of Object.entries(START)) h.doc.header.set(k, v);
  h.app.osnapOn = false;
  h.app.dynOn = false;
  return h;
}

/** 명령을 띄우고 값을 친다 → 다시 묻고 있었는지(거절) */
async function typed(h: RealApp, name: string, value: string): Promise<boolean> {
  void h.app.run('SETVAR');
  await settle();
  for (const t of [name, value]) {
    if (!h.app.pendingInput) break;
    h.app.submitInput(t);
    await settle();
  }
  const asking = !!h.app.pendingInput;
  if (asking) h.app.cancel();
  await settle();
  return asking;
}

/** 리스프 식의 값 글(오류면 「거절」) — tilemode712 꼴 */
async function lisp(h: RealApp, expr: string): Promise<string> {
  const n = h.out().length;
  h.app.submitInput(`(strcat "R713" "=" (vl-princ-to-string ${expr}) ";")`);
  const tail = (): string => h.out().slice(n).join('\n');
  await vi.waitFor(() => expect(tail(), '리스프 끝남').toMatch(/R713=[^;]*;|변수 설정 거부|잘못된 DXF/), { timeout: 3000, interval: 10 });
  await settle();
  return /R713=([^;]*);/.exec(tail())?.[1] ?? '거절';
}

/** [변수, 친 값, 리스프 값, 바랄 머리말 값, 거절하는지] */
const VARS: [name: string, typed: string, lisp: string, want: HeaderValue, refused: boolean][] = [
  ['CLAYER', '얼음', '"얼음"', '0', true],
  ['CLAYER', 'a', '"a"', 'A', false],
  ['CMLSTYLE', '없는것', '"없는것"', 'Standard', true],
  ['CMLSTYLE', 'standard', '"standard"', 'Standard', false],
  ['DIMDEC', '99', '99', 2, true],
  ['DIMDEC', '3', '3', 3, false],
  ['DIMTAD', '9', '9', 1, true],
  ['DIMTIH', '2', '2', 0, true],
  ['DIMASZ', '-1', '-1.0', 2.5, true],
  ['DIMTXT', '0', '0.0', 2.5, true],
  ['DIMSCALE', '0', '0.0', 0, false],
  ['DIMGAP', '-1', '-1.0', -1, false],
  ['DIMLTYPE', '없는선', '"없는선"', '', true],
  ['DIMBLK', '없는블록', '"없는블록"', '', true],
  ['DIMBLK', '_dot', '"_dot"', '_Dot', false],
  ['DIMBLK', '.', '"."', '', false],
];

describe('713차 ② 변수: SETVAR·AutoLISP setvar가 명령·상자와 같은 값만 받는다', () => {
  it.each(VARS)('%s에 「%s」', async (name, value, expr, want, refused) => {
    const a = varApp();
    expect(await typed(a, name, value), 'SETVAR 거절').toBe(refused);
    expect(a.doc.header.get(`$${name}`), 'SETVAR').toEqual(want);
    const b = varApp();
    expect((await lisp(b, `(setvar "${name}" ${expr})`)) === '거절', 'setvar 거절').toBe(refused);
    expect(b.doc.header.get(`$${name}`), 'setvar').toEqual(want);
  });

  it('DIMOVERRIDE의 값 검사도 음수 DIMGAP(문자 둘레 상자)을 받는다', () => {
    expect(parseVarValue(createNewDocument('metric'), 147, '-1')).toEqual({ value: -1 });
    expect(parseVarValue(createNewDocument('metric'), 41, '-1').error).toBeTruthy();
  });
});

const text = (h: RealApp): TextEntity => h.doc.entityIndex.get('D10') as TextEntity;
const MOD = (pair: string, code: number): string => `(if (entmod (subst '${pair} (assoc ${code} e) e)) "됨" "nil")`;
const onText = (expr: string): string => `(progn (setq e (entget (handent "D10"))) ${expr})`;
const layers = (h: RealApp): Layer[] => [...h.doc.layers.values()];

describe('713차 ② AutoLISP entmod·entmake가 팔레트·명령이 거절하는 값을 받지 않는다', () => {
  it('문자: 없는 스타일은 nil, 높이 0은 오류 — 객체 그대로. 있는 값은 바꾼다', async () => {
    const h = varApp();
    expect(await lisp(h, onText(MOD('(7 . "없는스타일")', 7)))).toBe('nil');
    expect(await lisp(h, onText(MOD('(40 . 0.0)', 40)))).toBe('거절');
    expect([text(h).style, text(h).height]).toEqual(['Standard', 3]);
    expect(await lisp(h, onText(MOD('(40 . 5.0)', 40)))).toBe('됨');
    expect(await lisp(h, onText(MOD('(7 . "STANDARD")', 7)))).toBe('됨');
    expect([text(h).style, text(h).height]).toEqual(['Standard', 5]);
  });

  it('공통: 선종류 축척 0은 오류, 선가중치 29는 가까운 표준 값 30, 쓸 수 없는 이름의 새 도면층은 nil(쓸 수 있는 이름은 만든다)', async () => {
    const h = varApp();
    expect(await lisp(h, onText(`(if (entmod (append e '((48 . 0.0)))) "됨" "nil")`))).toBe('거절');
    expect(text(h).ltscale).toBe(1);
    expect(await lisp(h, onText(`(if (entmod (append e '((370 . 29)))) "됨" "nil")`))).toBe('됨');
    expect(text(h).lineweight).toBe(30);
    expect(await lisp(h, onText(MOD('(8 . "A<B")', 8)))).toBe('nil');
    expect(await lisp(h, onText(MOD('(8 . "새층")', 8)))).toBe('됨');
    expect(text(h).layer).toBe('새층');
    expect(layers(h).map((l) => l.name).sort()).toEqual(['0', 'A', '새층', '얼음'].sort());
  });

  it('entmake: 없는 문자 스타일·쓸 수 없는 도면층 이름은 nil이고 아무것도 만들지 않는다', async () => {
    const h = varApp();
    const n = h.doc.entityIndex.size;
    const make = (l: string): string => `(if (entmake '(${l})) "됨" "nil")`;
    expect(await lisp(h, make('(0 . "TEXT") (10 0.0 0.0 0.0) (40 . 2.5) (1 . "A") (7 . "없는스타일")'))).toBe('nil');
    expect(await lisp(h, make('(0 . "LAYER") (100 . "AcDbSymbolTableRecord") (100 . "AcDbLayerTableRecord") (2 . "A|B") (70 . 0)'))).toBe('nil');
    expect([h.doc.entityIndex.size, h.doc.layers.size]).toEqual([n, 3]);
    expect(await lisp(h, make('(0 . "TEXT") (10 0.0 0.0 0.0) (40 . 2.5) (1 . "A") (7 . "standard")'))).toBe('됨');
    expect(h.doc.entityIndex.size).toBe(n + 1);
  });

  it('도면층 기록: 현재 도면층 동결은 nil, 다른 도면층은 동결, 선가중치는 표준 값', async () => {
    const h = varApp();
    const lay = (name: string, pair: string, code: number): string => `(progn (setq e (entget (tblobjname "LAYER" "${name}"))) ${MOD(pair, code)})`;
    expect(await lisp(h, lay('0', '(70 . 1)', 70))).toBe('nil');
    expect(h.doc.layers.get('0')!.frozen).toBe(false);
    expect(await lisp(h, lay('A', '(70 . 1)', 70))).toBe('됨');
    expect(await lisp(h, lay('A', '(370 . 29)', 370))).toBe('됨');
    expect([h.doc.layers.get('A')!.frozen, h.doc.layers.get('A')!.lineweight]).toEqual([true, 30]);
  });
});
