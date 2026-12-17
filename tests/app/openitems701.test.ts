// @vitest-environment jsdom
/**
 * 701차: 700차 ROADMAP 전수 셈 「남음」의 열린 항목 가운데 가장 최근 차수 셋을 AutoCAD 근거로 — 진짜 App으로 센다.
 * A(685차 ⑥ = 667차 ⓒ) 리스프 `entmake`로 확장 사전 없이 만든 주석 블록 참조: Autodesk 「Create Annotative Blocks and Attributes」 —
 *   주석 블록 참조는 넣을 때 「initially support the current annotation scale」 —
 *   entmake로 만든 참조도 새로 넣은 참조라 지금 주석 축척 하나(667차 「짝 없는 블록 참조는 새 참조」 그대로 — 가드).
 * B(642차 결정 거리) 이름 있는 객체 사전이 없는 도면(R12 DXF)의 도면 변수 바꿈(FIELDEVAL·도면 비교 변수·DIMLAYER)은 확정이 없어 U가 그 바꿈
 *   대신 앞 명령을 되돌렸다. AutoCAD 「UNDO (Command)」의 되돌리지 않는 것(열기·닫기·저장·정보 표시·그래픽 표시·재생성·내보내기)에 도면 변수
 *   바꿈은 없다 — 사전 있는 도면(639~641차)과 같이 명령 취소 한 단계(파일에는 여전히 쓰지 않음).
 * C(641차 둘째) 비교 중 다시 비교하지 않는 비교 설정(COMPARESHOWRC 등 — 표시만)을 바꾸면 그 확정을 편집 따라가기가 도면 바뀜으로 보아
 *   멈춘 뒤 다시 비교하고 「다시 비교했습니다」를 냈다. COMPARE 도움말의 따라가기는 「changes to the current drawing」 — 설정은 `applySettings`
 *   한 길(다시 비교할 설정 넷은 그 길이 다시 비교), 다시 비교는 도면이 바뀔 때만.
 * - 세는 길: 667차 annocopypair667(주석 블록 차림) + 651차 lispssget651(리스프 기다림) + 642차 docvars642(세 문서·R12 도면·비교 차림).
 *   C의 따라가기는 비교 세션의 시계 한 번(`tick`)을 두 번 부르고 그 사이 멈춘 시각만 앞당긴다(진짜 시계는 읽지 않음).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { registerModifyCommands } from '../../src/app/modify';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { registerFieldCommands, fieldEval } from '../../src/app/fieldcmds';
import { activeCompare, closeCompare, registerCompareCommands } from '../../src/app/compare';
import { CompareSession } from '../../src/app/compare-session';
import { getCompareVar } from '../../src/app/compare-vars';
import { registerLispCommands } from '../../src/app/lisp';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { envFor, setCannoscale } from '../../src/app/annoscale-core';
import { defineBlockOps } from '../../src/app/blockdefine';
import { bindCommitHooks } from '../../src/app/hooks';
import { annoState, makeAnnotative } from '../../src/edit/annoscale';
import { addScales } from '../../src/edit/annoscale/edit';
import { blockAnnotative } from '../../src/edit/annoscale/xdata';
import { encodeFieldXData } from '../../src/edit/field/store';
import type { EditOp } from '../../src/edit/session';
import { writeDxf } from '../../src/io/dxf/writer';
import { writeDwg } from '../../src/io/dwg';
import { HEADER_DROPPED } from '../../src/io/verloss';
import { saveLossLines, saveLosses } from '../../src/app/saveloss';
import { readCadFile } from '../../src/io/index';
import { insert, text as atext } from '../annoscale/helpers';
import { text } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
// 비교 도구막대는 빈 칸(셸이 없는 시험 앱 — 641·642차 꼴)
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
  // 그림 짓기만 빈 칸(시험 앱에는 그리기 틀이 없다 — 따라가기의 바뀐 객체 덧그림 `markEdited`도) — 비교 셈·변경 세트·따라가기 시계는 진짜(642차 꼴)
  const proto = CompareSession.prototype as unknown as Record<string, () => void>;
  for (const m of ['disposeEdited', 'buildCurScene', 'buildCloudScene', 'buildCmpScene', 'install', 'markEdited']) vi.spyOn(proto, m).mockImplementation(() => {});
});

afterEach(() => {
  closeCompare();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

// ---------------------------------------------------------------------------
// A — 리스프 entmake 주석 블록 참조(667차 차림)
// ---------------------------------------------------------------------------

/** 편집 결과를 확정(작업 + 객체 바뀜) */
function put(h: RealApp, key: string, before: Entity, r: { entity: Entity; ops: EditOp[] }): void {
  const ops: EditOp[] = [...r.ops];
  if (r.entity !== before) ops.push({ kind: 'modify', block: key, before, after: r.entity });
  h.st.session.commit({ label: 'TEST', ops });
}

/** 축척 표현 이름(주석 객체가 아니면 빈 배열) */
const scalesOf = (h: RealApp, hd: string): string[] => [...(annoState(h.doc, h.doc.entityIndex.get(hd)!)?.scales ?? [])];

/** 모형에 객체를 더하고 주석 축척 표현(첫 축척이 지금 표현)을 단 뒤 핸들 */
function annotated(h: RealApp, e: Entity, scales: string[]): string {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  let cur = h.doc.entityIndex.get(e.handle)!;
  put(h, MODEL_SPACE, cur, makeAnnotative(envFor(h.st), cur, scales[0]!));
  if (scales.length > 1) {
    cur = h.doc.entityIndex.get(e.handle)!;
    put(h, MODEL_SPACE, cur, addScales(envFor(h.st), cur, scales.slice(1)));
  }
  expect(scalesOf(h, e.handle), '축척 표현(시험 전제)').toEqual(scales);
  return e.handle;
}

interface Blocks {
  h: RealApp;
  /** A: 축척 1:1 하나(y = 0) · B: 1:1·1:2 둘(y = 20) — B가 마지막에 만든 객체 */
  a: string;
  b: string;
}

/** 주석 블록 SYM의 참조 A(1:1)·B(1:1·1:2) — 667차 차림 + 리스프 */
function blocks(): Blocks {
  const h = makeApp();
  registerCommands(h.app);
  registerModifyCommands(h.app);
  registerUtil2SelectCommands(h.app);
  registerLispCommands(h.app);
  const t = atext(0, 0, 1, 'Standard', 'S');
  t.handle = h.st.session.newHandle();
  t.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: t }] });
  const r = defineBlockOps(h.app, { name: 'SYM', base: { x: 0, y: 0, z: 0 }, handles: [t.handle], mode: 'delete', annotative: true });
  if ('error' in r) throw new Error(r.error);
  h.st.session.commit({ label: 'BLOCK', ops: r.ops });
  expect(blockAnnotative(h.doc, 'SYM'), '주석 블록(시험 전제)').toBe(true);
  const a = annotated(h, insert('SYM', 0, 0), ['1:1']);
  const b = annotated(h, insert('SYM', 0, 20), ['1:1', '1:2']);
  // 확정 고리(installAnnoHooks)는 차림 뒤에 — 차림 편집을 고리가 바꾸지 않게(667차 꼴)
  registerAnnoScaleCommands(h.app);
  return { h, a, b };
}

/** 리스프 식을 명령행에 치고, 식이 돌려준 표시 글(「R701-」로 시작)이 명령행에 나올 때까지(마감 안) 기다린 뒤 그 글(651차 꼴) */
async function lisp(h: RealApp, expr: string): Promise<string> {
  const n = h.out().length;
  h.app.submitInput(expr);
  await vi.waitFor(() => expect(h.out().slice(n).join('\n'), '리스프 끝남').toMatch(/R701-[A-Z]+/), { timeout: 3000, interval: 10 });
  await settle();
  return /R701-[A-Z]+/.exec(h.out().slice(n).join('\n'))![0];
}

/** entmake 식을 감쌈 — 만들면 「R701-OK」, 못 만들면 「R701-NIL」(표시 글은 strcat으로 이어 만든다 — 되비친 친 글과 가르기) */
const made = (list: string) => `(if (entmake ${list}) (strcat "R701" "-OK") (strcat "R701" "-NIL"))`;

/** 새로 넣는 SYM 참조(50,50) 목록 */
const SYM_AT = '(list (cons 0 "INSERT") (cons 2 "SYM") (list 10 50.0 50.0 0.0))';

/** 원본 둘 밖의 블록 참조마다 [자리 y, 축척 표현 이름] — 셈 글을 남김, 원본은 그대로인지 */
function others(d: Blocks, tag: string): [number, string[]][] {
  const c = (d.h.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => e.type === 'INSERT' && e.handle !== d.a && e.handle !== d.b);
  const rows = c.map((e): [number, string[]] => [Math.round((e as InsertEntity).insert.y * 1e6) / 1e6, scalesOf(d.h, e.handle)]);
  const source = { a: scalesOf(d.h, d.a), b: scalesOf(d.h, d.b) };
  console.log(`701 A${tag} ${JSON.stringify({ rows, source })}`);
  expect(source, '원본은 그대로').toEqual({ a: ['1:1'], b: ['1:1', '1:2'] });
  return rows;
}

describe('701차 A: 리스프 entmake로 만든 주석 블록 참조 — 지금 주석 축척 하나(AutoCAD 「initially support the current annotation scale」 — 가드)', () => {
  it('(ㄱ) (entmake INSERT SYM 50,50) → 새 참조는 지금 축척 1:1 하나', async () => {
    const d = blocks();
    expect(await lisp(d.h, made(SYM_AT))).toBe('R701-OK');
    expect(others(d, '(ㄱ)')).toEqual([[50, ['1:1']]]);
  });

  it('(ㄴ) B(1:1·1:2)를 고른 채 entmake → 고른 참조의 목록을 받지 않음(1:1 하나)', async () => {
    const d = blocks();
    d.h.app.setSelection([d.b]);
    expect(await lisp(d.h, made(SYM_AT))).toBe('R701-OK');
    expect(others(d, '(ㄴ)')).toEqual([[50, ['1:1']]]);
  });

  it('(ㄷ) (entmake (entget (entlast))) — B를 entget으로 베껴 만든 참조(y = 20)도 지금 축척 하나·B의 확장 사전을 나누지 않음', async () => {
    const d = blocks();
    expect(await lisp(d.h, made('(entget (entlast))'))).toBe('R701-OK');
    const rows = others(d, '(ㄷ)');
    const copy = (d.h.doc.blocks.get(MODEL_SPACE)?.entities ?? []).find((e) => e.type === 'INSERT' && e.handle !== d.a && e.handle !== d.b)!;
    const shared = !!copy.xdict && copy.xdict === d.h.doc.entityIndex.get(d.b)!.xdict;
    console.log(`701 A(ㄷ) ${JSON.stringify({ shared })}`);
    expect({ rows, shared }).toEqual({ rows: [[20, ['1:1']]], shared: false });
  });

  it('(ㄹ) 지금 주석 축척 1:2로 바꾼 뒤 entmake → 새 참조는 1:2 하나(만든 때의 지금 축척)', async () => {
    const d = blocks();
    expect(setCannoscale(d.h.app, d.h.st, '1:2', d.h.app.nextGroup()), '1:2 있음(시험 전제)').not.toBeNull();
    await settle();
    expect(await lisp(d.h, made(SYM_AT))).toBe('R701-OK');
    expect(others(d, '(ㄹ)')).toEqual([[50, ['1:2']]]);
  });
});

// ---------------------------------------------------------------------------
// B·C — 세 문서(A 사전 있음 · B · 비교 도면 C) — 642차 차림
// ---------------------------------------------------------------------------

interface Three {
  h: RealApp;
  a: DocState;
  b: DocState;
  c: DocState;
}

function addText(st: DocState, s: string): string {
  const e = text(0, 0, s);
  e.handle = st.session.newHandle();
  e.owner = st.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  st.session.commit({ label: 'ADD701', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e as Entity }] });
  return e.handle;
}

/**
 * 문서를 앱에 잇는다 — `App.addDocument`와 같은 잇기(편집 관리자 `edits.attach` — 확정마다 문서 `gen`을 올려 비교 따라가기가 본다, 650차 꼴) + 확정 고리
 * (642차 틀은 빈 적용 함수라 `gen`이 늘 0 — 따라가기를 셀 수 없었다)
 */
function attach(h: RealApp, id: number, doc: CadDocument, name: string): DocState {
  const st = new DocState(id, doc, name, 0, 0);
  h.app.edits.attach(st);
  bindCommitHooks(h.app, st);
  h.app.docs.push(st);
  return st;
}

function setup(docB: CadDocument = createNewDocument('metric')): Three {
  const h = makeApp();
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  registerCommands(h.app);
  registerDrawCommands(h.app);
  registerFieldCommands(h.app);
  registerCompareCommands(h.app);
  const b = attach(h, 2, docB, 'b701.dwg');
  const c = attach(h, 3, createNewDocument('metric'), 'c701.dwg');
  addText(h.st, 'A701');
  addText(b, 'B701');
  addText(c, 'C701');
  return { h, a: h.st, b, c };
}

async function use(t: Three, st: DocState): Promise<void> {
  t.h.app.activate(st);
  await settle();
  expect(t.h.app.active, '활성 도면(시험 전제)').toBe(st);
}

/** 명령을 띄우고 글을 차례로 친 뒤 명령이 끝났는지 본다 */
async function feed(h: RealApp, cmd: string, steps: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    h.app.submitInput(s);
    await settle();
  }
  await settle();
  expect(h.app.pendingInput, `${cmd} 끝남`).toBeFalsy();
}

/** 도면 이름 필드(Filename)가 든 TEXT — 표시 값은 old.dwg(639·642차 꼴) */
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
  } as Entity;
  st.session.commit({ label: 'FIELD701', ops: [{ kind: 'add', block: st.space, entity: e }] });
  return e.handle;
}

/** R12(AC1009) DXF로 저장 → 다시 읽기(OBJECTS 절 없음 — 이름 있는 객체 사전이 없음) */
function r12Doc(): CadDocument {
  const d = readCadFile(writeDxf(createNewDocument('metric'), { version: 'AC1009' }).data, 'x.dxf');
  expect(d.rootDictionary || '', 'R12로 다시 읽은 도면의 이름 있는 객체 사전 없음(시험 전제)').toBe('');
  return d;
}

/** R12 DXF로 쓴 글 */
function r12Text(doc: CadDocument): string {
  const raw = writeDxf(doc, { version: 'AC1009' }).data as unknown;
  return typeof raw === 'string' ? raw : new TextDecoder().decode(raw as Uint8Array);
}

describe('701차 B: 사전 없는 도면(R12)의 도면 변수 바꿈도 명령 취소 한 단계(642차 결정 거리 — AutoCAD UNDO)', () => {
  it('(ㄱ) R12 도면 B 필드 넣기 → FIELDEVAL 5 → U 한 번은 FIELDEVAL만 되돌림(필드 남음·31)', async () => {
    const t = setup(r12Doc());
    await use(t, t.b);
    const f = addField(t.b);
    await feed(t.h, 'FIELDEVAL', ['5']);
    const mid = fieldEval(t.b.doc);
    await feed(t.h, 'U', []);
    const r = { mid, field: t.b.doc.entityIndex.has(f), now: fieldEval(t.b.doc) };
    console.log(`701 B(ㄱ) ${JSON.stringify(r)}`);
    expect(r).toEqual({ mid: 5, field: true, now: 31 });
  });

  it('(ㄴ) R12 도면 B FIELDEVAL 5 → U → REDO → 5', async () => {
    const t = setup(r12Doc());
    await use(t, t.b);
    await feed(t.h, 'FIELDEVAL', ['5']);
    await feed(t.h, 'U', []);
    const back = fieldEval(t.b.doc);
    await feed(t.h, 'REDO', []);
    const r = { back, again: fieldEval(t.b.doc) };
    console.log(`701 B(ㄴ) ${JSON.stringify(r)}`);
    expect(r).toEqual({ back: 31, again: 5 });
  });

  it('(ㄷ) R12 도면 B COMPARETEXT 0 → U 한 번은 COMPARETEXT를 되돌림(1 — 앞 문자 더하기는 남음)', async () => {
    const t = setup(r12Doc());
    await use(t, t.b);
    const n = t.b.doc.blocks.get(MODEL_SPACE)!.entities.length;
    await feed(t.h, 'COMPARETEXT', ['0']);
    const mid = getCompareVar('COMPARETEXT', t.b.doc);
    await feed(t.h, 'U', []);
    const r = { mid, back: getCompareVar('COMPARETEXT', t.b.doc), kept: t.b.doc.blocks.get(MODEL_SPACE)!.entities.length === n };
    console.log(`701 B(ㄷ) ${JSON.stringify(r)}`);
    expect(r).toEqual({ mid: 0, back: 1, kept: true });
  });

  it('(ㄹ) 대조 — R12 도면 B FIELDEVAL 5는 R12 DXF 글에 쓰지 않고 사전 있는 도면 A로 새지 않음(31)', async () => {
    const t = setup(r12Doc());
    await use(t, t.b);
    await feed(t.h, 'FIELDEVAL', ['5']);
    const out = r12Text(t.b.doc);
    const r = { b: fieldEval(t.b.doc), a: fieldEval(t.a.doc), written: out.includes('FIELDEVAL') };
    console.log(`701 B(ㄹ) ${JSON.stringify(r)}`);
    expect(r).toEqual({ b: 5, a: 31, written: false });
  });

  it('(ㅁ) 대조 — 사전 있는 도면 A FIELDEVAL 5 → U → 31(639차 그대로)', async () => {
    const t = setup();
    await use(t, t.a);
    await feed(t.h, 'FIELDEVAL', ['5']);
    await feed(t.h, 'U', []);
    expect(fieldEval(t.a.doc)).toBe(31);
  });

  it('(ㅂ) 대조 — R12 도면 B 필드 넣기 → FIELDEVAL 31(지금 값과 같음 — 확정 없음) → U는 필드 넣기를 되돌림', async () => {
    const t = setup(r12Doc());
    await use(t, t.b);
    const f = addField(t.b);
    await feed(t.h, 'FIELDEVAL', ['31']);
    await feed(t.h, 'U', []);
    expect(t.b.doc.entityIndex.has(f)).toBe(false);
  });
});

/** 「다시 비교했습니다」 줄 수 */
const recompared = (t: Three): number => t.h.out().filter((l) => l.includes('다시 비교했습니다')).length;

/** 비교 세션이 다시 비교를 마칠 때까지 */
async function idle(s: CompareSession): Promise<void> {
  await vi.waitFor(() => expect(s.busy, '다시 비교 끝남').toBe(false), { timeout: 3000, interval: 10 });
  await settle();
}

/** 편집 따라가기: 시계 한 번 → 멈춘 시각을 앞당김 → 시계 한 번(멈춘 뒤면 다시 비교) → 끝날 때까지 */
async function follow(s: CompareSession): Promise<void> {
  const p = s as unknown as { tick(): void; lastChange: number };
  p.tick();
  p.lastChange = -Infinity;
  p.tick();
  await idle(s);
}

/** st 비교(C와) — 비교 세션 */
async function compareWithC(t: Three, st: DocState): Promise<CompareSession> {
  await use(t, st);
  await t.h.app.run('-COMPARE', 'c701.dwg');
  await settle();
  const s = activeCompare();
  expect(s?.st, '비교 중인 도면(시험 전제)').toBe(st);
  await follow(s!);
  expect(recompared(t), '비교 뒤 다시 비교 없음(시험 전제)').toBe(0);
  return s!;
}

describe('701차 C: 비교 중 표시 설정 바꿈은 다시 비교하지 않음(641차 둘째 — 다시 비교는 도면이 바뀔 때만)', () => {
  it('(ㄱ) A 비교 중 COMPARESHOWRC 0 → 따라가기 → 「다시 비교했습니다」 0·설정은 들어감·결과는 새것', async () => {
    const t = setup();
    const s = await compareWithC(t, t.a);
    await feed(t.h, 'COMPARESHOWRC', ['0']);
    await follow(s);
    const r = { n: recompared(t), v: getCompareVar('COMPARESHOWRC', t.a.doc), fresh: s.fresh };
    console.log(`701 C(ㄱ) ${JSON.stringify(r)}`);
    expect(r).toEqual({ n: 0, v: 0, fresh: true });
  });

  it('(ㄴ) R12 도면 B 비교 중 COMPARESHOWRC 0 → 따라가기 → 0(B 고침으로 확정이 생겨도)', async () => {
    const t = setup(r12Doc());
    const s = await compareWithC(t, t.b);
    await feed(t.h, 'COMPARESHOWRC', ['0']);
    await follow(s);
    const r = { n: recompared(t), v: getCompareVar('COMPARESHOWRC', t.b.doc) };
    console.log(`701 C(ㄴ) ${JSON.stringify(r)}`);
    expect(r).toEqual({ n: 0, v: 0 });
  });

  it('(ㄷ) 대조 — COMPARETEXT 0(다시 비교할 설정) → 다시 비교 한 번, 따라가기가 한 번 더 하지 않음', async () => {
    const t = setup();
    const s = await compareWithC(t, t.a);
    await feed(t.h, 'COMPARETEXT', ['0']);
    await idle(s);
    const first = recompared(t);
    await follow(s);
    const r = { first, n: recompared(t) };
    console.log(`701 C(ㄷ) ${JSON.stringify(r)}`);
    expect(r).toEqual({ first: 1, n: 1 });
  });

  it('(ㄹ) 대조 — 비교 중 A에 문자 하나 더함 → 따라가기 → 다시 비교 한 번', async () => {
    const t = setup();
    const s = await compareWithC(t, t.a);
    addText(t.a, 'NEW701');
    await follow(s);
    expect(recompared(t)).toBe(1);
  });

  it('(ㅁ) 대조 — 문자를 더한 뒤(다시 비교 전) COMPARESHOWRC 0 → 따라가기 → 편집을 삼키지 않고 다시 비교 한 번', async () => {
    const t = setup();
    const s = await compareWithC(t, t.a);
    addText(t.a, 'NEW701');
    await feed(t.h, 'COMPARESHOWRC', ['0']);
    await follow(s);
    expect(recompared(t)).toBe(1);
  });
});

describe('723차 ②: 사전 없는 도면(R12)에서 명령으로 바꾼 도면 변수를 다른 판으로 저장하면 남고, R12로 저장하면 저장 전 확인에 보인다', () => {
  it('R12 도면 B FIELDEVAL 5·COMPARETEXT 0 → DWG 2018·2004·DXF 2018로 쓰고 다시 열면 5·0, R12 DXF로는 두 변수가 「없는 도면 변수」', async () => {
    const t = setup(r12Doc());
    await use(t, t.b);
    await feed(t.h, 'FIELDEVAL', ['5']);
    await feed(t.h, 'COMPARETEXT', ['0']);
    const kept = [writeDwg(t.b.doc, { version: 'AC1032' }), writeDwg(t.b.doc, { version: 'AC1018' }), writeDxf(t.b.doc, { version: 'AC1032' })].map((w) => {
      const back = readCadFile(w.data, 'b.dwg');
      return [fieldEval(back), getCompareVar('COMPARETEXT', back)];
    });
    const r12 = saveLossLines(saveLosses(writeDxf(t.b.doc, { version: 'AC1009' }).warnings)).find((l) => l.startsWith(HEADER_DROPPED)) ?? '';
    const r = { kept, r12: ['FIELDEVAL', 'COMPARETEXT'].filter((k) => r12.includes(k)), memo: [...(t.b.doc.memoVars ?? [])].length, root: t.b.doc.rootDictionary ?? '' };
    console.log(`723 ② ${JSON.stringify(r)}`);
    expect(r).toEqual({ kept: [[5, 0], [5, 0], [5, 0]], r12: ['FIELDEVAL', 'COMPARETEXT'], memo: 2, root: '' });
  });
});
