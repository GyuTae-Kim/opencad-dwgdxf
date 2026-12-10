// @vitest-environment jsdom
/**
 * 640차: 도면에 저장되는 시스템 변수를 이 브라우저 설정에 두던 자리 — DIMLAYER(새 치수의 도면층, `app/dimsmart.ts` DIM 도면층(L)).
 * AutoCAD 근거: DIMLAYER 도움말 「Type: String · Saved in: Drawing · Initial value: use current」(「.」 = 현재 도면층 CLAYER).
 * DXF 머리말에 자리가 없어 도면 변수 사전(AcDbVariableDictionary)의 DICTIONARYVAR로 둔다(639차 FIELDEVAL·CANNOSCALE과 같은 길).
 * - 틀림(고침): ① A에서 DIMS → B의 새 치수가 B의 DIMS 도면층에 놓임 ② B 물음 기본값이 A 값 ③ 저장·다시 읽기에 값이 없음
 *   ④ 파일에 든 DIMLAYER를 쓰지 않음 — 이제 도면 변수 사전(`edit/annoscale/vars.ts`).
 * - 같음(가드): 같은 도면 안에서는 바꾼 값을 그대로 씀(현재 사용(.) 포함).
 * - 명령 취소: 도면층(L)도 DIM 안 한 단계(명령 안 U가 먼저 되돌림), 명령 뒤 되돌리기는 DIM 묶음째 되돌림.
 * - 세는 길: 639차 fieldevaldocs639의 두 문서 틀·다시 읽기 꼴 + cmds2/dimsmart 도면층(L) 입력 차례.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, DimensionEntity } from '../../src/core/model';
import { tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerCmds2Commands } from '../../src/app/cmds2';
import { bindCommitHooks } from '../../src/app/hooks';
import { EditSession } from '../../src/edit/session';
import { dictVarOps, readDictVar } from '../../src/edit/annoscale/vars';
import { writeDxf } from '../../src/io/dxf/writer';
import { writeDwg } from '../../src/io/dwg/writer/index';
import { readCadFile } from '../../src/io/index';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

// 고치기 전 길은 이 브라우저 설정(localStorage)이라 앞 시험 값이 남지 않게 비운다
beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

interface Two {
  h: RealApp;
  /** 처음 연 도면(A — 이름 t.dwg) */
  a: DocState;
  /** 둘째 도면(B — 이름 b640.dwg) */
  b: DocState;
}

/** DIMS 도면층(0 도면층 꼴)을 더한다 */
function addDims(doc: CadDocument, handle: string): void {
  doc.layers.set(tableKey('DIMS'), { ...doc.layers.get(tableKey('0'))!, name: 'DIMS', handle });
}

/** 두 도면 모두 DIMS 도면층이 있고 현재 도면층은 0 */
function setup(docB: CadDocument = createNewDocument('metric')): Two {
  const h = makeApp();
  registerCmds2Commands(h.app);
  addDims(h.st.doc, h.st.session.newHandle());
  const b = new DocState(2, docB, 'b640.dwg', 0, 0);
  b.session = new EditSession(docB, () => {});
  bindCommitHooks(h.app, b);
  if (!docB.layers.has(tableKey('DIMS'))) addDims(docB, b.session.newHandle());
  h.app.docs.push(b);
  return { h, a: h.st, b };
}

async function use(t: Two, st: DocState): Promise<void> {
  t.h.app.activate(st);
  await settle();
  expect(t.h.app.active, '활성 도면(시험 전제)').toBe(st);
}

async function send(h: RealApp, text: string): Promise<void> {
  h.app.submitInput(text);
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

/** 그 도면의 치수 도면층(만든 차례) */
const dimLayers = (st: DocState): string[] =>
  [...st.doc.entityIndex.values()].filter((e): e is DimensionEntity => e.type === 'DIMENSION').map((d) => d.layer);

/** 선형 치수 하나(0,0 — 10,0, 치수선 5,5) */
const LINEAR = ['0,0', '10,0', '5,5'];

function reread(doc: CadDocument, fmt: 'dxf' | 'dwg'): CadDocument {
  const data = fmt === 'dxf' ? writeDxf(doc, { version: 'AC1032' }).data : writeDwg(doc, { version: 'AC1032' }).data;
  return readCadFile(data, `x.${fmt}`);
}

describe('640차: DIMLAYER가 다른 도면으로 새지 않음(도면마다)', () => {
  it('① A 도면층(L) DIMS → B의 새 치수는 B 값(현재 사용 — 현재 도면층 0)', async () => {
    const t = setup();
    expect(String(t.b.doc.header.get('$CLAYER') ?? '0'), 'B 현재 도면층(시험 전제)').toBe('0');
    await use(t, t.a);
    await feed(t.h, 'DIM', ['L', 'DIMS', '']);
    await use(t, t.b);
    await feed(t.h, 'DIM', [...LINEAR, '']);
    const r = { b: dimLayers(t.b) };
    console.log(`640 ① ${JSON.stringify(r)}`);
    expect(r.b).toEqual(['0']);
  });

  it('② A 도면층(L) DIMS → B 도면층(L) 물음 기본값은 B 값 <"현재 사용">', async () => {
    const t = setup();
    await use(t, t.a);
    await feed(t.h, 'DIM', ['L', 'DIMS', '']);
    await use(t, t.b);
    void t.h.app.run('DIM');
    await settle();
    await send(t.h, 'L');
    const prompt = t.h.cmd.prompt;
    await send(t.h, '');
    await send(t.h, '');
    console.log(`640 ② ${JSON.stringify(prompt)}`);
    expect(t.h.app.pendingInput, 'DIM 끝남').toBeFalsy();
    expect(prompt).toContain('<"현재 사용">');
  });

  it('③ A 도면층(L) DIMS → DXF·DWG 저장 뒤 다시 읽은 도면의 DIMLAYER 변수 DIMS', async () => {
    const t = setup();
    await use(t, t.a);
    await feed(t.h, 'DIM', ['L', 'DIMS', '']);
    const r = { dxf: readDictVar(reread(t.a.doc, 'dxf'), 'DIMLAYER'), dwg: readDictVar(reread(t.a.doc, 'dwg'), 'DIMLAYER') };
    console.log(`640 ③ ${JSON.stringify(r)}`);
    expect(r).toEqual({ dxf: 'DIMS', dwg: 'DIMS' });
  });

  it('④ 파일에 DIMLAYER DIMS가 든 도면 B(다시 읽은 것) — A가 현재 사용(.)이어도 B의 새 치수는 DIMS', async () => {
    const src = createNewDocument('metric');
    const prep = new EditSession(src, () => {});
    addDims(src, prep.newHandle());
    prep.commit({ label: 'PREP', ops: dictVarOps(src, 'DIMLAYER', 'DIMS', () => prep.newHandle()) });
    expect(readDictVar(src, 'DIMLAYER'), '원본 도면 변수(시험 전제)').toBe('DIMS');
    const docB = reread(src, 'dxf');
    expect(readDictVar(docB, 'DIMLAYER'), '다시 읽은 B 변수(시험 전제)').toBe('DIMS');
    expect(docB.layers.has(tableKey('DIMS')), '다시 읽은 B의 DIMS 도면층(시험 전제)').toBe(true);
    const t = setup(docB);
    await use(t, t.a);
    await feed(t.h, 'DIM', ['L', '.', '']);
    await use(t, t.b);
    await feed(t.h, 'DIM', [...LINEAR, '']);
    const r = { b: dimLayers(t.b) };
    console.log(`640 ④ ${JSON.stringify(r)}`);
    expect(r.b).toEqual(['DIMS']);
  });
});

describe('640차: 같은 도면 안에서는 바꾼 값을 그대로 씀(대조)', () => {
  it('A 도면층(L) DIMS → 새 치수 DIMS · 현재 사용(.) → 현재 도면층 0, 다음 DIM에도 남음', async () => {
    const t = setup();
    await use(t, t.a);
    await feed(t.h, 'DIM', ['L', 'DIMS', ...LINEAR, 'L', '.', '0,0', '10,0', '5,6', '']);
    await feed(t.h, 'DIM', ['L', 'DIMS', '']);
    await feed(t.h, 'DIM', ['0,0', '10,0', '5,7', '']);
    const r = { a: dimLayers(t.a) };
    console.log(`640 대조 ${JSON.stringify(r)}`);
    expect(r.a).toEqual(['DIMS', '0', 'DIMS']);
  });
});

describe('640차: 이름 있는 객체 사전이 없는 도면(R12 DXF — DICTIONARYVAR 자리 없음)', () => {
  it('B(R12 DXF로 다시 읽은 것) 도면층(L) DIMS → B 새 치수 DIMS, A의 새 치수는 A 값(현재 사용 0)', async () => {
    const r12 = reread12(createNewDocument('metric'));
    expect(r12.rootDictionary || '', 'R12로 다시 읽은 도면의 이름 있는 객체 사전 없음(시험 전제)').toBe('');
    const t = setup(r12);
    await use(t, t.b);
    await feed(t.h, 'DIM', ['L', 'DIMS', ...LINEAR, '']);
    await use(t, t.a);
    await feed(t.h, 'DIM', [...LINEAR, '']);
    const r = { a: dimLayers(t.a), b: dimLayers(t.b) };
    console.log(`640 R12 ${JSON.stringify(r)}`);
    expect(r).toEqual({ a: ['0'], b: ['DIMS'] });
  });
});

/** R12(AC1009) DXF로 저장 → 다시 읽기(OBJECTS 절 없음) */
function reread12(doc: CadDocument): CadDocument {
  return readCadFile(writeDxf(doc, { version: 'AC1009' }).data, 'x.dxf');
}

describe('640차: 명령 취소 — 도면층(L)은 그 도면의 되돌리기에 듦', () => {
  it('DIM 안: 치수 → 도면층(L) DIMS → U는 도면층만 되돌리고 앞 치수는 남김', async () => {
    const t = setup();
    await use(t, t.a);
    await feed(t.h, 'DIM', [...LINEAR, 'L', 'DIMS', 'U', '']);
    const r = { dims: dimLayers(t.a), dimlayer: readDictVar(t.a.doc, 'DIMLAYER') ?? '.' };
    console.log(`640 U ${JSON.stringify(r)}`);
    expect(r).toEqual({ dims: ['0'], dimlayer: '.' });
  });

  it('DIM 뒤 되돌리기 한 번: 도면층(L) 바꿈도 함께 되돌아감', async () => {
    const t = setup();
    await use(t, t.a);
    await feed(t.h, 'DIM', ['L', 'DIMS', '']);
    const before = readDictVar(t.a.doc, 'DIMLAYER') ?? '.';
    t.a.session.undo();
    const after = readDictVar(t.a.doc, 'DIMLAYER') ?? '.';
    console.log(`640 되돌리기 ${JSON.stringify({ before, after })}`);
    expect({ before, after }).toEqual({ before: 'DIMS', after: '.' });
  });
});
