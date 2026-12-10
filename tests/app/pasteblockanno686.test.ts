// @vitest-environment jsdom
/**
 * 686차(685차 결정 거리 ⑦ = 668차 다음 후보 ⓐ — 리드가 정함, 사용자 12-11 「근거는 찾아서 해결하고 멈추지말고 계속 차수 진행해」):
 * 블록으로 붙여넣기(PASTEBLOCK·오른쪽 버튼 끌어 놓기의 [블록으로 붙여넣기])가 블록 안 주석 객체의 축척 표현을 모두 잃던 것.
 * `app/modify.ts` `pasteAsBlock`이 사본을 블록 정의 안에 넣으며 `prepareNew`가 확장 사전을 지우고, 확정 고리(`annotateTransaction`)는
 * 배치 블록만 봐 블록 안 주석 문자는 표현 0이었다.
 * AutoCAD 근거: 「Nonannotative blocks can contain annotative objects, which are scaled by the block's scale factor in addition to
 * the annotation scale.」(Create Annotative Blocks and Attributes) — 블록 정의 안 객체도 주석 그대로; PASTEBLOCK은 「Pastes objects
 * from the Clipboard into the current drawing as a block」 — PASTECLIP과 같은 클립보드 객체(666·668차 표현)를 블록으로 묶을 뿐.
 * 보이는 표현은 PASTECLIP과 같게 참조를 넣는 공간의 지금 주석 축척(「Annotative objects are scaled according to the current annotation
 * scale if they have a corresponding scale representation.」 — 없으면 그대로).
 * - 셈(진짜 App): (ㄱ) A 주석 문자 1:1+1:2 → B PASTEBLOCK (ㄴ) A에만 있는 1:3 → B 목록에 더함 (ㄷ) A 지금 표현 1:2(높이 5) → B(1:1)
 *   (ㄹ) 같은 도면 COPYCLIP(원본 그대로) (ㅁ) 같은 도면 CUTCLIP (ㅂ) 대조 — 주석 아닌 문자 (ㅅ) 명령 취소 한 번
 *   (ㅇ) 오른쪽 버튼 끌어 놓기 [블록으로 붙여넣기] (ㅈ) 대조 — BLOCK 지움 꼴(객체를 옮김) (ㅊ) 셈만 — BLOCK 남김 꼴(다음 후보)
 * - 세는 길: 666차 annopastedoc666(두 도면·주석 문자 차림)·668차 annopastesame668 (ㅈ)(PASTEBLOCK)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, InsertEntity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { registerModifyCommands } from '../../src/app/modify';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { envFor } from '../../src/app/annoscale-core';
import { defineBlockOps } from '../../src/app/blockdefine';
import { pasteDragAsBlock } from '../../src/app/dragmove';
import { bindCommitHooks } from '../../src/app/hooks';
import { annoState, makeAnnotative } from '../../src/edit/annoscale';
import { addScales } from '../../src/edit/annoscale/edit';
import { readScaleList, scaleList, scaleListOps } from '../../src/edit/annoscale/scales';
import type { EditOp } from '../../src/edit/session';
import { text } from '../annoscale/helpers';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

interface Two {
  h: RealApp;
  /** 복사하는 도면(처음 연 것) */
  a: DocState;
  /** 붙여넣는 도면(새로 연 것) */
  b: DocState;
}

/** 편집 결과를 확정(작업 + 객체 바뀜) */
function put(st: DocState, before: Entity, r: { entity: Entity; ops: EditOp[] }): void {
  const ops: EditOp[] = [...r.ops];
  if (r.entity !== before) ops.push({ kind: 'modify', block: MODEL_SPACE, before, after: r.entity });
  st.session.commit({ label: 'TEST', ops });
}

/** 도면 축척 목록 끝에 축척 하나를 더한다(SCALELISTEDIT 추가와 같은 리스트) */
function addScaleDef(st: DocState, name: string, paper: number, drawing: number): void {
  const r = scaleListOps(st.doc, [...scaleList(st.doc), { name, paper, drawing, unit: false }], () => st.session.newHandle());
  st.session.commit({ label: 'TEST', ops: r.ops });
}

/** 모형에 문자 「ABC」(높이 2.5)를 더하고 핸들 — scales가 있으면 주석 문자(첫 축척이 지금 표현) */
function textIn(st: DocState, y: number, scales: string[]): string {
  const e = text(0, y, 2.5);
  e.handle = st.session.newHandle();
  e.owner = st.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  if (!scales.length) return e.handle;
  let cur = st.doc.entityIndex.get(e.handle)!;
  put(st, cur, makeAnnotative(envFor(st), cur, scales[0]!));
  if (scales.length > 1) {
    cur = st.doc.entityIndex.get(e.handle)!;
    put(st, cur, addScales(envFor(st), cur, scales.slice(1)));
  }
  expect(names(st, st.doc.entityIndex.get(e.handle)!), '축척 표현(시험 전제)').toEqual(scales.map((s) => s.toUpperCase()).sort());
  return e.handle;
}

/** 객체의 축척 표현 이름(대문자, 정렬) */
function names(st: DocState, e: Entity): string[] {
  return [...(annoState(st.doc, e)?.scales ?? [])].sort();
}

/** 도면 축척 목록 이름 → 용지:도면 */
function listOf(st: DocState): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of readScaleList(st.doc)) out[s.name] = `${s.paper}:${s.drawing}`;
  return out;
}

/** 두 도면 — prep(차림)은 확정 고리(installAnnoHooks)를 달기 전에(666·685차 꼴) */
function setup(prep: (t: Two) => void): Two {
  const h = makeApp();
  registerCommands(h.app);
  registerDrawCommands(h.app);
  registerModifyCommands(h.app);
  registerUtil2SelectCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  // 문서마다 `App.addDocument`와 같은 잇기(648·666차 꼴)
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  const b = new DocState(2, createNewDocument('metric'), 'b686.dwg', 0, 0);
  h.app.edits.attach(b);
  bindCommitHooks(h.app, b);
  h.app.docs.push(b);
  const t: Two = { h, a: h.st, b };
  prep(t);
  registerAnnoScaleCommands(h.app);
  return t;
}

/** 그 도면을 활성으로(문서 탭을 고른 것과 같은 `activate`) */
async function use(t: Two, st: DocState): Promise<void> {
  t.h.app.activate(st);
  await settle();
  expect(t.h.app.active, '활성 도면(시험 전제)').toBe(st);
}

/** 명령을 띄우고 단계를 차례로(글은 치고, 핸들 목록은 고르기 요청에 답함) 준 뒤 명령이 끝났는지 본다 */
async function feed(h: RealApp, cmd: string, steps: (string | string[])[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    if (typeof s === 'string') h.app.submitInput(s);
    else {
      const req = (h.app as unknown as { request: { kind: string; resolve(r: unknown): void } | null }).request;
      expect(req?.kind, '고르기 요청').toBe('select');
      req!.resolve({ handles: s });
    }
    await settle();
  }
  expect(h.app.pendingInput, `${cmd} 끝남`).toBeFalsy();
}

/** 모형 블록 참조 핸들 */
const refs = (st: DocState): string[] => (st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => e.type === 'INSERT').map((e) => e.handle);

/** 그 블록 참조의 정의 안 객체 하나 */
function nested(st: DocState, ins: string): Entity {
  const e = st.doc.entityIndex.get(ins) as InsertEntity;
  const def = st.doc.blocks.get(tableKey(e.block));
  expect(def?.entities.length, '블록 안 객체 하나(시험 전제)').toBe(1);
  return def!.entities[0]!;
}

/** to 도면에서 PASTEBLOCK(100,0)으로 붙이고 새 블록 참조 핸들 하나 */
async function pasteBlock(t: Two, to: DocState): Promise<string> {
  const before = new Set(refs(to));
  await feed(t.h, 'PASTEBLOCK', ['100,0']);
  const made = refs(to).filter((hd) => !before.has(hd));
  expect(made.length, '새 블록 참조 하나(시험 전제)').toBe(1);
  return made[0]!;
}

/** 셈 글을 남기고 블록 안 문자의 표현 이름·높이·지금 표현·블록 참조가 주석인지 */
function report(tag: string, st: DocState, ins: string): { names: string[]; height: number; current: string | undefined; refAnno: number } {
  const e = nested(st, ins);
  const r = {
    names: names(st, e),
    height: (e as TextEntity).height,
    current: annoState(st.doc, e)?.current,
    refAnno: names(st, st.doc.entityIndex.get(ins)!).length,
  };
  console.log(`686 ${tag} ${JSON.stringify(r)}`);
  return r;
}

describe('686차: 블록으로 붙여넣기의 블록 안 주석 객체가 클립보드 축척 표현을 지킴(AutoCAD처럼)', () => {
  it('(ㄱ) A 주석 문자 1:1+1:2 → B에 PASTEBLOCK → 블록 안 문자 표현 1:1·1:2, 크기 그대로, 블록 참조는 주석 아님', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    const listB = listOf(t.b);
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    const ins = await pasteBlock(t, t.b);
    const r = report('(ㄱ)', t.b, ins);
    expect(r.names, '클립보드 원본의 축척 표현').toEqual(['1:1', '1:2']);
    expect(r.height, '크기 그대로(받는 도면 지금 축척 1:1 = 원본 지금 표현)').toBe(2.5);
    expect(r.refAnno, '새 블록 참조는 주석 아님(668차 (ㅈ) 그대로)').toBe(0);
    expect(listOf(t.b), '받는 도면 목록 그대로(둘 다 있음)').toEqual(listB);
  });

  it('(ㄴ) A에만 있는 축척 1:3의 주석 문자 → B에 PASTEBLOCK → B 목록에 1:3을 더하고 블록 안 표현 1:3, 크기 그대로(7.5)', async () => {
    let src = '';
    const t = setup((x) => {
      addScaleDef(x.a, '1:3', 1, 3);
      src = textIn(x.a, 0, ['1:3']);
    });
    expect(listOf(t.b)['1:3'], '받는 도면에 1:3 없음(시험 전제)').toBeUndefined();
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    const ins = await pasteBlock(t, t.b);
    const r = report('(ㄴ)', t.b, ins);
    expect(listOf(t.b)['1:3'], '받는 도면 목록에 더함(원본의 용지:도면)').toBe('1:3');
    expect(r.names).toEqual(['1:3']);
    expect(r.height).toBe(7.5);
  });

  it('(ㄷ) A에서 지금 표현이 1:2(높이 5)인 1:2+1:1 문자 → B(지금 축척 1:1)에 PASTEBLOCK → 표현 1:1·1:2, 보이는 표현은 B의 1:1(높이 2.5)', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:2', '1:1'])));
    expect((t.a.doc.entityIndex.get(src) as TextEntity).height, '원본은 1:2 표현(시험 전제)').toBe(5);
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    const ins = await pasteBlock(t, t.b);
    const r = report('(ㄷ)', t.b, ins);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect({ height: r.height, current: r.current }, '참조를 넣는 공간(모형)의 지금 축척 1:1 표현 — PASTECLIP과 같음(666차 (ㅇ))').toEqual({ height: 2.5, current: '1:1' });
  });

  it('(ㄹ) 같은 도면 COPYCLIP(원본 그대로) → PASTEBLOCK → 블록 안 문자 표현 1:1·1:2, 원본 그대로', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    const ins = await pasteBlock(t, t.a);
    const r = report('(ㄹ)', t.a, ins);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(r.height).toBe(2.5);
    expect(names(t.a, t.a.doc.entityIndex.get(src)!), '원본 그대로').toEqual(['1:1', '1:2']);
  });

  it('(ㅁ) 같은 도면 CUTCLIP → PASTEBLOCK → 블록 안 문자 표현 1:1·1:2(클립보드 표현)', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    await use(t, t.a);
    await feed(t.h, 'CUTCLIP', [[src]]);
    expect(t.a.doc.entityIndex.has(src), '원본 잘라 냄(시험 전제)').toBe(false);
    const ins = await pasteBlock(t, t.a);
    const r = report('(ㅁ)', t.a, ins);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(r.height).toBe(2.5);
  });

  it('(ㅂ) 대조 — 주석 아닌 문자를 B에 PASTEBLOCK → 블록 안 문자는 주석 아님, 목록 그대로', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, [])));
    const listB = listOf(t.b);
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    const ins = await pasteBlock(t, t.b);
    const r = report('(ㅂ)', t.b, ins);
    expect(r.names).toEqual([]);
    expect(listOf(t.b)).toEqual(listB);
  });

  it('(ㅅ) A 1:3 문자 → B PASTEBLOCK → 명령 취소 한 번(U) → 블록 참조와 더한 축척 1:3이 함께 돌아감', async () => {
    let src = '';
    const t = setup((x) => {
      addScaleDef(x.a, '1:3', 1, 3);
      src = textIn(x.a, 0, ['1:3']);
    });
    const listB = listOf(t.b);
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    const before = refs(t.b);
    await pasteBlock(t, t.b);
    await feed(t.h, 'U', []);
    expect({ refs: refs(t.b), list: listOf(t.b) }).toEqual({ refs: before, list: listB });
  });

  it('(ㅇ) 오른쪽 버튼 끌어 놓기 [블록으로 붙여넣기] — 같은 도면 원본 1:1+1:2 → 블록 안 문자 표현 1:1·1:2', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    await use(t, t.a);
    const before = new Set(refs(t.a));
    const name = await pasteDragAsBlock(t.h.app, [src], { x: 0, y: 0 }, { x: 100, y: 0 });
    expect(name, '블록으로 붙여 넣음(시험 전제)').toBeTruthy();
    const made = refs(t.a).filter((hd) => !before.has(hd));
    expect(made.length, '새 블록 참조 하나(시험 전제)').toBe(1);
    const r = report('(ㅇ)', t.a, made[0]!);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(names(t.a, t.a.doc.entityIndex.get(src)!), '원본 그대로').toEqual(['1:1', '1:2']);
  });

  it('(ㅈ) 대조 — BLOCK 지움 꼴(객체를 블록 정의로 옮김)은 블록 안 문자 표현 1:1·1:2 그대로', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    await use(t, t.a);
    const r0 = defineBlockOps(t.h.app, { name: 'MV686', base: { x: 0, y: 0, z: 0 }, handles: [src], mode: 'delete' });
    if ('error' in r0) throw new Error(r0.error);
    t.a.session.commit({ label: 'BLOCK', ops: r0.ops });
    const e = t.a.doc.blocks.get(tableKey('MV686'))!.entities[0]!;
    console.log(`686 (ㅈ) ${JSON.stringify({ names: names(t.a, e) })}`);
    expect(names(t.a, e)).toEqual(['1:1', '1:2']);
  });

  it('(ㅊ) 셈만 — BLOCK 남김 꼴(원본을 남기고 사본을 정의에 넣음)의 블록 안 문자 표현 수(686차 다음 후보)', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    await use(t, t.a);
    const r0 = defineBlockOps(t.h.app, { name: 'KP686', base: { x: 0, y: 0, z: 0 }, handles: [src], mode: 'retain' });
    if ('error' in r0) throw new Error(r0.error);
    t.a.session.commit({ label: 'BLOCK', ops: r0.ops });
    const e = t.a.doc.blocks.get(tableKey('KP686'))!.entities[0]!;
    // 셈(686차 — 고치지 않음): 남김 꼴은 `defineBlockOps`가 사본의 확장 사전을 지우고, 이 확정은 배치 블록 작업이 없어 확정 고리가 보지 않음
    console.log(`686 (ㅊ) ${JSON.stringify({ names: names(t.a, e), source: names(t.a, t.a.doc.entityIndex.get(src)!) })}`);
    expect(names(t.a, t.a.doc.entityIndex.get(src)!), '원본 그대로').toEqual(['1:1', '1:2']);
    expect(names(t.a, e).length, '셈(686차 — 고치지 않음, ROADMAP 686차 다음 후보): 남김 꼴 블록 안 표현 0 — 고치면 2로').toBe(0);
  });
});
