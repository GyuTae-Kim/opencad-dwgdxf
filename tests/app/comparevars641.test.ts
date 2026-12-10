// @vitest-environment jsdom
/**
 * 641차: 도면 비교(COMPARE) 시스템 변수 가운데 AutoCAD가 도면에 저장하는 것(도움말 「Saved in: Drawing」 — COMPAREHATCH·COMPARETEXT·
 * COMPARETOLERANCE·COMPAREFRONT·COMPARESHOW1·COMPARESHOW2·COMPARESHOWCOMMON·COMPARESHOWRC·COMPARERCSHAPE·COMPARERCMARGIN)이
 * 레지스트리 변수(COMPARECOLOR1·COMPARECOLOR2·COMPARECOLORCOMMON·COMPAREPROPS·XCOMPAREENABLE·XCOMPARECOLORMODE)와 한 브라우저 저장소
 * (`app/compare-vars.ts`)에 있어 다른 도면으로 새고 파일에 남지 않던 것.
 * - 틀림(고침): ① A에서 COMPARETEXT 0 → B의 비교가 문자를 비교하지 않음 ② B 물음 기본값이 A 값 ③ 저장·다시 읽기에 값이 없음
 *   ④ 파일에 든 값을 쓰지 않음 ⑤ A 비교 중 B에서 바꾸면 A의 비교 설정이 바뀜 ⑥ A 비교 설정(-COMPARE 설정 S)이 B 기본값이 됨
 *   — 이제 도면 변수 사전(DICTIONARYVAR — 639·640차 길, `edit/annoscale/vars.ts`).
 * - 같음(가드): 같은 도면 안에서는 바꾼 값을 그대로 씀 · 레지스트리 변수(COMPARECOLOR1)는 그대로 모든 도면이 함께(브라우저 설정).
 * - 세는 길: 640차 dimlayerdocs640의 두 문서 틀·다시 읽기 꼴 + 612차 compareimport612의 -COMPARE 틀(도구막대·덧그림 설치 빈 칸) —
 *   비교 셈(`compareDrawings`)은 진짜, 그림 짓기만 빈 칸.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { activeCompare, closeCompare, registerCompareCommands } from '../../src/app/compare';
import { CompareSession } from '../../src/app/compare-session';
import { bindCommitHooks } from '../../src/app/hooks';
import { EditSession } from '../../src/edit/session';
import { dictVarOps, readDictVar } from '../../src/edit/annoscale/vars';
import { writeDxf } from '../../src/io/dxf/writer';
import { writeDwg } from '../../src/io/dwg/writer/index';
import { readCadFile } from '../../src/io/index';
import { text } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
// 비교 도구막대는 빈 칸(셸이 없는 시험 앱 — 458·612차 꼴)
vi.mock('../../src/app/compare-ui', async (orig) => ({
  ...(await orig<object>()),
  CompareToolbar: class {
    update(): void {}
    setVisible(): void {}
    dispose(): void {}
  },
}));

HTMLCanvasElement.prototype.getContext = (() => null) as never;

beforeEach(() => {
  // 고치기 전 길은 이 브라우저 설정(localStorage)이라 앞 시험 값이 남지 않게 비운다
  localStorage.clear();
  // 그림 짓기만 빈 칸(시험 앱에는 그리기 틀이 없다) — 비교 셈·변경 세트는 진짜
  const proto = CompareSession.prototype as unknown as Record<string, () => void>;
  for (const m of ['disposeEdited', 'buildCurScene', 'buildCloudScene', 'buildCmpScene', 'install']) vi.spyOn(proto, m).mockImplementation(() => {});
});

afterEach(() => {
  closeCompare();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

interface Three {
  h: RealApp;
  /** 처음 연 도면(A — 이름 t.dwg) */
  a: DocState;
  /** 둘째 도면(B — 이름 b641.dwg) */
  b: DocState;
  /** 비교 도면(C — 이름 c641.dwg) */
  c: DocState;
}

/** 모형 공간 같은 자리에 문자 하나(글만 도면마다 다름 — 문자를 비교하면 차이, 안 하면 거른 문자) */
function addText(st: DocState, s: string): void {
  const e = text(0, 0, s);
  e.handle = st.session.newHandle();
  e.owner = st.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  st.session.commit({ label: 'ADD641', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
}

function attach(h: RealApp, id: number, doc: CadDocument, name: string): DocState {
  const st = new DocState(id, doc, name, 0, 0);
  st.session = new EditSession(doc, () => {});
  bindCommitHooks(h.app, st);
  h.app.docs.push(st);
  return st;
}

function setup(docB: CadDocument = createNewDocument('metric')): Three {
  const h = makeApp();
  registerCompareCommands(h.app);
  const b = attach(h, 2, docB, 'b641.dwg');
  const c = attach(h, 3, createNewDocument('metric'), 'c641.dwg');
  addText(h.st, 'A641');
  addText(b, 'B641');
  addText(c, 'C641');
  return { h, a: h.st, b, c };
}

async function use(t: Three, st: DocState): Promise<void> {
  t.h.app.activate(st);
  await settle();
  expect(t.h.app.active, '활성 도면(시험 전제)').toBe(st);
}

async function send(h: RealApp, s: string): Promise<void> {
  h.app.submitInput(s);
  await settle();
}

/** 명령을 띄우고 글을 차례로 친 뒤 명령이 끝났는지 본다 */
async function feed(h: RealApp, cmd: string, steps: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    await send(h, s);
  }
  await settle();
  expect(h.app.pendingInput, `${cmd} 끝남`).toBeFalsy();
}

/** 그 도면에서 변수 명령으로 값을 바꿈 */
async function setVar(t: Three, st: DocState, name: string, value: string): Promise<void> {
  await use(t, st);
  await feed(t.h, name, [value]);
}

/** 그 도면에서 변수 명령 물음(기본값)을 보고 Enter로 끝냄 */
async function promptOf(t: Three, st: DocState, name: string): Promise<string> {
  await use(t, st);
  void t.h.app.run(name);
  await settle();
  const p = t.h.cmd.prompt;
  await send(t.h, '');
  await settle();
  expect(t.h.app.pendingInput, `${name} 끝남`).toBeFalsy();
  return p;
}

/** 그 도면에서 진짜 -COMPARE(비교 도면 c641.dwg) — 쓴 설정과 결과 */
async function compareWith(t: Three, st: DocState): Promise<{ text: boolean; filtered: number; onlyCurrent: number }> {
  await use(t, st);
  await t.h.app.run('-COMPARE', 'c641.dwg');
  await settle();
  const s = activeCompare();
  expect(s?.st, '비교 중인 도면(시험 전제)').toBe(st);
  return { text: s!.settings.text, filtered: s!.result!.filtered.current, onlyCurrent: s!.result!.onlyCurrent.length };
}

function reread(doc: CadDocument, fmt: 'dxf' | 'dwg'): CadDocument {
  const data = fmt === 'dxf' ? writeDxf(doc, { version: 'AC1032' }).data : writeDwg(doc, { version: 'AC1032' }).data;
  return readCadFile(data, `x.${fmt}`);
}

/** R12(AC1009) DXF로 저장 → 다시 읽기(OBJECTS 절 없음 — 이름 있는 객체 사전이 없음) */
function reread12(doc: CadDocument): CadDocument {
  return readCadFile(writeDxf(doc, { version: 'AC1009' }).data, 'x.dxf');
}

/** 문자를 비교한 결과(B·C 문자 글이 달라 현재 도면에서만 1, 거른 문자 0) */
const TEXT_ON = { text: true, filtered: 0, onlyCurrent: 1 };
/** 문자를 비교하지 않은 결과(거른 문자 1) */
const TEXT_OFF = { text: false, filtered: 1, onlyCurrent: 0 };

describe('641차: 도면 비교의 도면 변수가 다른 도면으로 새지 않음(도면마다)', () => {
  it('① A COMPARETEXT 0 → B의 -COMPARE는 B 값(문자 비교 — 처음 값 1)', async () => {
    const t = setup();
    await setVar(t, t.a, 'COMPARETEXT', '0');
    const r = await compareWith(t, t.b);
    console.log(`641 ① ${JSON.stringify(r)}`);
    expect(r).toEqual(TEXT_ON);
  });

  it('② A COMPARETEXT 0 → B COMPARETEXT 물음 기본값은 B 값 <1>', async () => {
    const t = setup();
    await setVar(t, t.a, 'COMPARETEXT', '0');
    const p = await promptOf(t, t.b, 'COMPARETEXT');
    console.log(`641 ② ${JSON.stringify(p)}`);
    expect(p).toContain('<1>');
  });

  it('③ A COMPARETEXT 0·COMPARERCMARGIN 12 → DXF·DWG 저장 뒤 다시 읽은 도면의 도면 변수', async () => {
    const t = setup();
    await setVar(t, t.a, 'COMPARETEXT', '0');
    await setVar(t, t.a, 'COMPARERCMARGIN', '12');
    const dx = reread(t.a.doc, 'dxf');
    const dw = reread(t.a.doc, 'dwg');
    const r = { dxf: [readDictVar(dx, 'COMPARETEXT'), readDictVar(dx, 'COMPARERCMARGIN')], dwg: [readDictVar(dw, 'COMPARETEXT'), readDictVar(dw, 'COMPARERCMARGIN')] };
    console.log(`641 ③ ${JSON.stringify(r)}`);
    expect(r).toEqual({ dxf: ['0', '12'], dwg: ['0', '12'] });
  });

  it('④ 파일에 COMPARETEXT 0이 든 도면 B(다시 읽은 것) — B의 비교는 문자를 비교하지 않고 물음 기본값 <0>', async () => {
    const src = createNewDocument('metric');
    const prep = new EditSession(src, () => {});
    prep.commit({ label: 'PREP', ops: dictVarOps(src, 'COMPARETEXT', '0', () => prep.newHandle()) });
    expect(readDictVar(src, 'COMPARETEXT'), '원본 도면 변수(시험 전제)').toBe('0');
    const docB = reread(src, 'dxf');
    expect(readDictVar(docB, 'COMPARETEXT'), '다시 읽은 B 변수(시험 전제)').toBe('0');
    const t = setup(docB);
    const r = { cmp: await compareWith(t, t.b), prompt: '' };
    closeCompare();
    r.prompt = await promptOf(t, t.b, 'COMPARETEXT');
    console.log(`641 ④ ${JSON.stringify(r)}`);
    expect(r.cmp).toEqual(TEXT_OFF);
    expect(r.prompt).toContain('<0>');
  });

  it('⑤ A를 비교하는 동안 B에서 COMPARETEXT 0 → A 비교의 설정은 그대로(문자 비교)', async () => {
    const t = setup();
    const before = await compareWith(t, t.a);
    expect(before, 'A 비교(시험 전제)').toEqual(TEXT_ON);
    const s = activeCompare()!;
    await setVar(t, t.b, 'COMPARETEXT', '0');
    const r = { text: s.settings.text };
    await vi.waitFor(() => expect(s.busy, '다시 비교 끝남').toBe(false));
    console.log(`641 ⑤ ${JSON.stringify(r)}`);
    expect(r).toEqual({ text: true });
  });

  it('⑥ A 비교 설정(-COMPARE 설정(S) → 문자(T) → 끄기) → B COMPARETEXT 물음 기본값은 B 값 <1>', async () => {
    const t = setup();
    await compareWith(t, t.a);
    await feed(t.h, '-COMPARE', ['S', 'T', 'OFF']);
    expect(activeCompare()!.settings.text, 'A 비교 문자 끔(시험 전제)').toBe(false);
    closeCompare();
    const p = await promptOf(t, t.b, 'COMPARETEXT');
    console.log(`641 ⑥ ${JSON.stringify(p)}`);
    expect(p).toContain('<1>');
  });
});

describe('641차: 대조(고치기 전에도 같음)', () => {
  it('같은 도면 A 안에서 COMPARETEXT 0 → A의 -COMPARE는 문자를 비교하지 않음', async () => {
    const t = setup();
    await setVar(t, t.a, 'COMPARETEXT', '0');
    const r = await compareWith(t, t.a);
    console.log(`641 대조 같은 도면 ${JSON.stringify(r)}`);
    expect(r).toEqual(TEXT_OFF);
  });

  it('레지스트리 변수 COMPARECOLOR1(Saved in: Registry): A에서 3 → B 물음 기본값 <3>(모든 도면이 함께 — 브라우저 설정 그대로)', async () => {
    const t = setup();
    await setVar(t, t.a, 'COMPARECOLOR1', '3');
    const p = await promptOf(t, t.b, 'COMPARECOLOR1');
    console.log(`641 대조 레지스트리 ${JSON.stringify(p)}`);
    expect(p).toContain('<3>');
  });
});

describe('641차: 이름 있는 객체 사전이 없는 도면(R12 DXF — DICTIONARYVAR 자리 없음)', () => {
  it('B(R12 DXF로 다시 읽은 것) COMPARETEXT 0 → B 비교는 문자 끔, A 비교는 A 값(문자 비교)', async () => {
    const r12 = reread12(createNewDocument('metric'));
    expect(r12.rootDictionary || '', 'R12로 다시 읽은 도면의 이름 있는 객체 사전 없음(시험 전제)').toBe('');
    const t = setup(r12);
    await setVar(t, t.b, 'COMPARETEXT', '0');
    const r = { b: await compareWith(t, t.b), a: await compareWith(t, t.a) };
    console.log(`641 R12 ${JSON.stringify(r)}`);
    expect(r).toEqual({ b: TEXT_OFF, a: TEXT_ON });
  });
});

describe('641차: 명령 취소 — 도면 변수는 그 도면의 되돌리기에 듦', () => {
  it('A COMPARETEXT 0 → 되돌리기 한 번 → A 물음 기본값 <1>', async () => {
    const t = setup();
    await setVar(t, t.a, 'COMPARETEXT', '0');
    t.a.session.undo();
    const p = await promptOf(t, t.a, 'COMPARETEXT');
    console.log(`641 되돌리기 ${JSON.stringify(p)}`);
    expect(p).toContain('<1>');
  });
});
