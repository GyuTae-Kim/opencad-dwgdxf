// @vitest-environment jsdom
/**
 * 639차: 문서를 바꿔도 남는 모듈 상태 — FIELDEVAL(필드 자동 업데이트, `app/fieldcmds.ts`)이 모듈 값 + 이 브라우저 설정이라
 * 도면 A에서 바꾼 값이 도면 B의 재생성·저장·플롯 필드 갱신에 쓰였고, 파일에는 저장되지 않았다(638차 다음 후보 ②).
 * AutoCAD 근거: FIELDEVAL 도움말 「Saved in: Drawing · Initial value 31」, DXF 참조 DICTIONARYVAR 절 — FIELDEVAL은
 * AcDbVariableDictionary의 DICTIONARYVAR(100 DictionaryVariables · 280 0 · 1 값)로 도면에 둔다.
 * - 틀림(고침): ① A에서 0 → B 재생성이 B 필드를 고치지 않음 ② B 물음 기본값이 A 값 ③ 저장·다시 읽기에 값이 없음
 *   ④ 파일에 든 FIELDEVAL을 쓰지 않음 — 이제 도면 변수 사전(`edit/annoscale/vars.ts` — CANNOSCALE과 같은 길).
 * - 같음(가드): 같은 도면 안에서는 바꾼 값이 그 도면의 재생성에 그대로 쓰임.
 * - 세는 길: 638차 mvsetupdocs638의 두 문서 틀(새 DocState를 `docs`에 넣고 `activate`) + 621차 roundtrip621의 다시 읽기 꼴.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, TextEntity } from '../../src/core/model';
import { entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerCommands } from '../../src/app/commands';
import { registerFieldCommands } from '../../src/app/fieldcmds';
import { bindCommitHooks } from '../../src/app/hooks';
import { EditSession } from '../../src/edit/session';
import { encodeFieldXData } from '../../src/edit/field/store';
import { dictVarOps, readDictVar } from '../../src/edit/annoscale/vars';
import { writeDxf } from '../../src/io/dxf/writer';
import { writeDwg } from '../../src/io/dwg/writer/index';
import { readCadFile } from '../../src/io/index';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

interface Two {
  h: RealApp;
  /** 처음 연 도면(A — 이름 t.dwg) */
  a: DocState;
  /** 둘째 도면(B — 이름 b639.dwg) */
  b: DocState;
}

function setup(docB: CadDocument = createNewDocument('metric')): Two {
  const h = makeApp();
  registerCommands(h.app);
  registerFieldCommands(h.app);
  const b = new DocState(2, docB, 'b639.dwg', 0, 0);
  b.session = new EditSession(docB, () => {});
  bindCommitHooks(h.app, b);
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

/** 도면 이름 필드(Filename)가 든 TEXT — 표시 값은 old.dwg(그 도면의 활성 공간에) */
function addField(st: DocState): string {
  const e = {
    ...entityDefaults(),
    type: 'TEXT',
    handle: st.session.newHandle(),
    insert: { x: 0, y: 0, z: 0 },
    height: 2.5,
    text: 'old.dwg',
    rotation: 0,
    widthFactor: 1,
    oblique: 0,
    style: 'Standard',
    generation: 0,
    halign: 0,
    valign: 0,
    xdata: [encodeFieldXData('%<\\AcVar Filename \\f "%fn6">%', 'old.dwg')],
  } as TextEntity;
  st.session.commit({ label: 'ADD', ops: [{ kind: 'add', block: st.space, entity: e }] });
  return e.handle;
}

const textOf = (st: DocState, handle: string): string => (st.doc.entityIndex.get(handle) as TextEntity).text;

function reread(doc: CadDocument, fmt: 'dxf' | 'dwg'): CadDocument {
  const data = fmt === 'dxf' ? writeDxf(doc, { version: 'AC1032' }).data : writeDwg(doc, { version: 'AC1032' }).data;
  return readCadFile(data, `x.${fmt}`);
}

describe('639차: FIELDEVAL이 다른 도면으로 새지 않음(도면마다)', () => {
  it('① A FIELDEVAL 0 → B 재생성(REGEN)은 B 값(새 도면 31 — 재생성 비트 켬)으로 B 필드를 고침', async () => {
    const t = setup();
    await use(t, t.a);
    await feed(t.h, 'FIELDEVAL', ['0']);
    await use(t, t.b);
    const f = addField(t.b);
    await feed(t.h, 'REGEN', []);
    const r = { b: textOf(t.b, f) };
    console.log(`639 ① ${JSON.stringify(r)}`);
    expect(r.b).toBe('b639.dwg');
  });

  it('② A FIELDEVAL 0 → B FIELDEVAL 물음 기본값은 B 값 <31>', async () => {
    const t = setup();
    await use(t, t.a);
    await feed(t.h, 'FIELDEVAL', ['0']);
    await use(t, t.b);
    void t.h.app.run('FIELDEVAL');
    await settle();
    const prompt = t.h.cmd.prompt;
    await send(t.h, '');
    console.log(`639 ② ${JSON.stringify(prompt)}`);
    expect(t.h.app.pendingInput, 'FIELDEVAL 끝남').toBeFalsy();
    expect(prompt).toContain('<31>');
  });

  it('③ A FIELDEVAL 5 → DXF·DWG 저장 뒤 다시 읽은 도면의 FIELDEVAL 변수 5', async () => {
    const t = setup();
    await use(t, t.a);
    await feed(t.h, 'FIELDEVAL', ['5']);
    const r = { dxf: readDictVar(reread(t.a.doc, 'dxf'), 'FIELDEVAL'), dwg: readDictVar(reread(t.a.doc, 'dwg'), 'FIELDEVAL') };
    console.log(`639 ③ ${JSON.stringify(r)}`);
    expect(r).toEqual({ dxf: '5', dwg: '5' });
  });

  it('④ 파일에 FIELDEVAL 0이 든 도면 B(다시 읽은 것) — A가 31이어도 B 재생성은 B 필드를 고치지 않음', async () => {
    const src = createNewDocument('metric');
    let n = 0x7000;
    const ops = dictVarOps(src, 'FIELDEVAL', '0', () => (n++).toString(16).toUpperCase());
    const prep = new EditSession(src, () => {});
    prep.commit({ label: 'PREP', ops });
    expect(readDictVar(src, 'FIELDEVAL'), '원본 도면 변수(시험 전제)').toBe('0');
    const docB = reread(src, 'dxf');
    expect(readDictVar(docB, 'FIELDEVAL'), '다시 읽은 B 변수(시험 전제)').toBe('0');
    const t = setup(docB);
    await use(t, t.a);
    await feed(t.h, 'FIELDEVAL', ['31']);
    await use(t, t.b);
    const f = addField(t.b);
    await feed(t.h, 'REGEN', []);
    const r = { b: textOf(t.b, f) };
    console.log(`639 ④ ${JSON.stringify(r)}`);
    expect(r.b).toBe('old.dwg');
  });
});

describe('639차: 같은 도면 안에서는 바꾼 값을 그대로 씀(대조)', () => {
  it('A FIELDEVAL 0 → A 재생성은 고치지 않음 · 16 → 고침', async () => {
    const t = setup();
    await use(t, t.a);
    const f = addField(t.a);
    await feed(t.h, 'FIELDEVAL', ['0']);
    await feed(t.h, 'REGEN', []);
    const off = textOf(t.a, f);
    await feed(t.h, 'FIELDEVAL', ['16']);
    await feed(t.h, 'REGEN', []);
    const on = textOf(t.a, f);
    console.log(`639 대조 ${JSON.stringify({ off, on })}`);
    expect(off).toBe('old.dwg');
    expect(on).toBe('t.dwg');
  });
});
