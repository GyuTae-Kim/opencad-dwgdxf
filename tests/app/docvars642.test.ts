// @vitest-environment jsdom
/**
 * 642차: 641차가 남긴 작은 거리 둘 — 도면 변수 길(`app/docvars.ts` `docVar`·`setDocVar`)을 진짜 App으로 센다.
 * - 틀림(고침): FIELDEVAL(639차 `app/fieldcmds.ts` `fieldEval`·`setFieldEval`)은 641차 `docVar`·`setDocVar` 이전 꼴이라
 *   이름 있는 객체 사전이 없는 도면(R12 DXF — DICTIONARYVAR 자리 없음)에서 바꿔도 적용되지 않았다 —
 *   ① FIELDEVAL 0 뒤에도 재생성이 필드를 고침 ② 물음 기본값이 늘 <31>. 이제 641차 도면 비교 변수와 같은 도우미(그 도면에만 기억).
 * - 같음(가드): ③ -COMPARE 설정(S)은 명령 하나에 도면 변수 하나 — U 한 번이 명령 전, REDO가 명령 뒤(634차 셈 틀)
 *   ④ 설정 명령 둘 → U 한 번은 뒤 명령의 변수만 ⑤ R12 도면 B의 FIELDEVAL은 사전 있는 도면 A로 새지 않음
 *   ⑥ R12 도면 B를 바꾸지 않으면 처음 값 31(재생성이 고침).
 * - 결정 거리(셈만) → 풀림(701차): ⑦ 사전 없는 도면의 도면 변수 바꿈은 확정이 없어 U가 그 바꿈 대신 앞 명령을 되돌렸다(641차 「그 도면에만 기억」 꼴)
 *   — 이제 편집 작업 `docVar`로 한 단계(AutoCAD UNDO).
 * - 세는 길: 641차 comparevars641의 세 문서·-COMPARE 틀 + 639차 fieldevaldocs639의 필드 틀 + 634차 undoredo634의 도면 칸 견줌.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { registerFieldCommands } from '../../src/app/fieldcmds';
import { activeCompare, closeCompare, registerCompareCommands } from '../../src/app/compare';
import { CompareSession } from '../../src/app/compare-session';
import { getCompareVar } from '../../src/app/compare-vars';
import { bindCommitHooks } from '../../src/app/hooks';
import { EditSession } from '../../src/edit/session';
import { encodeFieldXData } from '../../src/edit/field/store';
import { writeDxf } from '../../src/io/dxf/writer';
import { readCadFile } from '../../src/io/index';
import { text } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
// 비교 도구막대는 빈 칸(셸이 없는 시험 앱 — 641차 꼴)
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
  localStorage.clear();
  // 그림 짓기만 빈 칸(시험 앱에는 그리기 틀이 없다) — 비교 셈·변경 세트는 진짜(641차 꼴)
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
  /** 처음 연 도면(A — 이름 t.dwg, 사전 있음) */
  a: DocState;
  /** 둘째 도면(B — 이름 b642.dwg) */
  b: DocState;
  /** 비교 도면(C — 이름 c642.dwg) */
  c: DocState;
}

/** 모형 공간 같은 자리에 문자 하나(글만 도면마다 다름 — 641차 꼴) */
function addText(st: DocState, s: string): void {
  const e = text(0, 0, s);
  e.handle = st.session.newHandle();
  e.owner = st.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  st.session.commit({ label: 'ADD642', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e as Entity }] });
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
  registerCommands(h.app);
  registerDrawCommands(h.app);
  registerFieldCommands(h.app);
  registerCompareCommands(h.app);
  const b = attach(h, 2, docB, 'b642.dwg');
  const c = attach(h, 3, createNewDocument('metric'), 'c642.dwg');
  addText(h.st, 'A642');
  addText(b, 'B642');
  addText(c, 'C642');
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

/** 그 도면에서 명령 물음(기본값)을 보고 Enter로 끝냄 */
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

/** 도면 이름 필드(Filename)가 든 TEXT — 표시 값은 old.dwg(639차 꼴) */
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
  st.session.commit({ label: 'FIELD642', ops: [{ kind: 'add', block: st.space, entity: e }] });
  return e.handle;
}

const textOf = (st: DocState, handle: string): string => (st.doc.entityIndex.get(handle) as TextEntity).text;

/** R12(AC1009) DXF로 저장 → 다시 읽기(OBJECTS 절 없음 — 이름 있는 객체 사전이 없음, 641차 꼴) */
function r12Doc(): CadDocument {
  const d = readCadFile(writeDxf(createNewDocument('metric'), { version: 'AC1009' }).data, 'x.dxf');
  expect(d.rootDictionary || '', 'R12로 다시 읽은 도면의 이름 있는 객체 사전 없음(시험 전제)').toBe('');
  return d;
}

// ---- 634차 도면 칸 견줌(키 차례 고정 값 — undoredo634 틀을 작게)
function canon(v: unknown, seen: WeakSet<object>): unknown {
  if (v instanceof Map) return { $map: [...v.entries()].map(([k, x]) => [canon(k, seen), canon(x, seen)]) };
  if (v instanceof Set) return { $set: [...v].map((x) => canon(x, seen)) };
  if (ArrayBuffer.isView(v)) return { $bytes: Array.from(v as unknown as ArrayLike<number>) };
  if (v && typeof v === 'object') {
    if (seen.has(v)) return '$cycle';
    seen.add(v);
    let out: unknown;
    if (Array.isArray(v)) out = v.map((x) => canon(x, seen));
    else {
      const o: Record<string, unknown> = {};
      for (const k of Object.keys(v).sort()) {
        const x = (v as Record<string, unknown>)[k];
        if (x !== undefined && typeof x !== 'function') o[k] = canon(x, seen);
      }
      out = o;
    }
    seen.delete(v);
    return out;
  }
  return v;
}
const j = (v: unknown) => JSON.stringify(canon(v, new WeakSet()));

/** 도면 칸 → 값 글(사전·객체·머리말($HANDSEED 뺌)·객체 색인) */
function snap(doc: CadDocument): Map<string, string> {
  const m = new Map<string, string>();
  for (const [k, o] of doc.objects) m.set(`object:${k}`, j(o));
  for (const [k, v] of doc.header) if (k !== '$HANDSEED') m.set(`header:${k}`, j(v));
  m.set('index', j([...doc.entityIndex.keys()].sort()));
  for (const [hd, e] of doc.entityIndex) m.set(`entity:${hd}`, j(e));
  return m;
}

function diff(a: Map<string, string>, b: Map<string, string>): string[] {
  return [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).sort();
}

describe('642차: FIELDEVAL — 이름 있는 객체 사전이 없는 도면(R12 DXF)에서도 바꾼 값을 씀', () => {
  it('① R12 도면 B FIELDEVAL 0 → B 재생성은 필드를 고치지 않음 · 16 → 고침', async () => {
    const t = setup(r12Doc());
    await use(t, t.b);
    const f = addField(t.b);
    await feed(t.h, 'FIELDEVAL', ['0']);
    await feed(t.h, 'REGEN', []);
    const off = textOf(t.b, f);
    await feed(t.h, 'FIELDEVAL', ['16']);
    await feed(t.h, 'REGEN', []);
    const on = textOf(t.b, f);
    console.log(`642 ① ${JSON.stringify({ off, on })}`);
    expect({ off, on }).toEqual({ off: 'old.dwg', on: 'b642.dwg' });
  });

  it('② R12 도면 B FIELDEVAL 0 → B FIELDEVAL 물음 기본값 <0>', async () => {
    const t = setup(r12Doc());
    await use(t, t.b);
    await feed(t.h, 'FIELDEVAL', ['0']);
    const p = await promptOf(t, t.b, 'FIELDEVAL');
    console.log(`642 ② ${JSON.stringify(p)}`);
    expect(p).toContain('<0>');
  });
});

describe('642차: FIELDEVAL 대조(고치기 전에도 같음)', () => {
  it('⑤ R12 도면 B FIELDEVAL 0 → 사전 있는 도면 A는 A 값(31 — 재생성이 A 필드를 고침)·물음 <31>', async () => {
    const t = setup(r12Doc());
    await use(t, t.b);
    await feed(t.h, 'FIELDEVAL', ['0']);
    await use(t, t.a);
    const f = addField(t.a);
    await feed(t.h, 'REGEN', []);
    const r = { a: textOf(t.a, f), prompt: await promptOf(t, t.a, 'FIELDEVAL') };
    console.log(`642 ⑤ ${JSON.stringify(r)}`);
    expect(r.a).toBe('t.dwg');
    expect(r.prompt).toContain('<31>');
  });

  it('⑥ R12 도면 B를 바꾸지 않으면 처음 값 31 — 재생성이 B 필드를 고침', async () => {
    const t = setup(r12Doc());
    await use(t, t.b);
    const f = addField(t.b);
    await feed(t.h, 'REGEN', []);
    const r = { b: textOf(t.b, f) };
    console.log(`642 ⑥ ${JSON.stringify(r)}`);
    expect(r.b).toBe('b642.dwg');
  });
});

describe('642차: -COMPARE 설정(S) 명령 취소 — 명령 하나에 도면 변수 하나(가드)', () => {
  it('③ A 비교 중 -COMPARE 설정(S) → 문자(T) → 끄기 → U 한 번이 명령 전, REDO가 명령 뒤', async () => {
    const t = setup();
    await use(t, t.a);
    await t.h.app.run('-COMPARE', 'c642.dwg');
    await settle();
    expect(activeCompare()?.st, '비교 중인 도면(시험 전제)').toBe(t.a);
    const before = snap(t.a.doc);
    await feed(t.h, '-COMPARE', ['S', 'T', 'OFF']);
    const after = snap(t.a.doc);
    const changed = diff(before, after);
    const mid = getCompareVar('COMPARETEXT', t.a.doc);
    await feed(t.h, 'U', []);
    const undone = snap(t.a.doc);
    const back = getCompareVar('COMPARETEXT', t.a.doc);
    await feed(t.h, 'REDO', []);
    const redone = snap(t.a.doc);
    const r = { changed: changed.length, mid, back, undo: diff(before, undone), redo: diff(after, redone), again: getCompareVar('COMPARETEXT', t.a.doc) };
    console.log(`642 ③ ${JSON.stringify(r)}`);
    expect(r.changed).toBeGreaterThan(0);
    expect(r).toMatchObject({ mid: 0, back: 1, undo: [], redo: [], again: 0 });
  });

  it('④ 설정 명령 둘(문자 끄기·해치 켜기 — COMPAREHATCH 처음 값 0) → U 한 번은 뒤 명령(해치)만 되돌림', async () => {
    const t = setup();
    await use(t, t.a);
    await t.h.app.run('-COMPARE', 'c642.dwg');
    await settle();
    await feed(t.h, '-COMPARE', ['S', 'T', 'OFF']);
    await feed(t.h, '-COMPARE', ['S', 'H', 'ON']);
    const mid = { text: getCompareVar('COMPARETEXT', t.a.doc), hatch: getCompareVar('COMPAREHATCH', t.a.doc) };
    await feed(t.h, 'U', []);
    const r = { mid, text: getCompareVar('COMPARETEXT', t.a.doc), hatch: getCompareVar('COMPAREHATCH', t.a.doc), out: t.h.out().slice(-1) };
    console.log(`642 ④ ${JSON.stringify(r)}`);
    expect(r).toMatchObject({ mid: { text: 0, hatch: 1 }, text: 0, hatch: 0 });
  });
});

describe('642차: 결정 거리 → 풀림(701차) — 사전 없는 도면의 도면 변수 바꿈도 명령 취소 한 단계', () => {
  // 642차는 「U 한 번이 앞 확정(FIELD642)을 되돌림」을 셈만 했다. 701차: AutoCAD UNDO는 도면 변수 바꿈을 되돌린다(되돌리지 않는 것 목록 밖) —
  // 파일 밖 칸(`memoVars`)을 편집 작업 `docVar`로 바꿔 사전 있는 도면과 같이 한 단계(자세한 셈은 tests/app/openitems701.test.ts B)
  it('⑦ R12 도면 B 필드 넣기 → FIELDEVAL 5 → U 한 번은 FIELDEVAL만 되돌림(필드 남음)', async () => {
    const t = setup(r12Doc());
    await use(t, t.b);
    const f = addField(t.b);
    await feed(t.h, 'FIELDEVAL', ['5']);
    await feed(t.h, 'U', []);
    const r = { field: t.b.doc.entityIndex.has(f), out: t.h.out().slice(-1) };
    console.log(`642 ⑦ ${JSON.stringify(r)}`);
    expect(r).toEqual({ field: true, out: ['FIELDEVAL 명령을 취소했습니다.'] });
  });
});
