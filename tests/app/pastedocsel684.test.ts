// @vitest-environment jsdom
/**
 * 684차(666차 다음 후보 ⓑ = 683차 다음 후보 ⓐ — 작업자가 고름): 클립보드 표현으로 붙여넣는 길(다른 도면 PASTECLIP — 666차,
 * 같은 도면 CUTCLIP·지운 원본 — 668차)에서도 확정 고리(`app/annoscale-core.ts` `findCopySource`)가 받는 도면의 고르기 모음
 * (지금 고름 + 이전 선택)을 클립보드 짝보다 먼저 본다 → 받는 도면 이전 선택에 내용이 같은 주석 객체가 있으면 붙인 주석 객체가
 * 클립보드가 들고 온 원본 표현이 아닌 그 객체의 축척 표현을 받는다(짐작 — 이 시험이 셈).
 * AutoCAD: 복사한 주석 객체를 붙이면 그 객체의 축척 표현 그대로(666·668·683차와 같은 원칙 — 받는 도면 이전 선택과 상관없음).
 * - 셈(진짜 App): (ㄱ) A에서 COPYCLIP(1:1+1:2) → B에서 SELECT 같은 글의 1:1 문자 → PASTECLIP
 *   (ㄴ) 같은 꼴, B의 같은 글 문자가 1:2만 (ㄷ) 같은 도면 CUTCLIP → SELECT 같은 글의 1:1 문자 → PASTECLIP
 *   (ㄹ) 같은 도면 COPYCLIP → ERASE 원본 → SELECT 같은 글의 1:1 문자 → PASTECLIP
 *   (ㅁ) 대조 — 다른 도면, B 이전 선택에 같은 글 없음(666차) (ㅂ) 대조 — 주석 아닌 문자 (ㅅ) 명령 취소 한 번
 * - 세는 길: 683차 pastepair683(두 도면·`feed`·주석 문자 차림)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { registerModifyCommands } from '../../src/app/modify';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { envFor } from '../../src/app/annoscale-core';
import { bindCommitHooks } from '../../src/app/hooks';
import { annoState, makeAnnotative } from '../../src/edit/annoscale';
import { addScales } from '../../src/edit/annoscale/edit';
import { readScaleList } from '../../src/edit/annoscale/scales';
import type { EditOp } from '../../src/edit/session';
import { text } from '../annoscale/helpers';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

interface Two {
  h: RealApp;
  /** 처음 연 도면(t.dwg) */
  a: DocState;
  /** 새로 연 도면 */
  b: DocState;
}

/** 편집 결과를 확정(작업 + 객체 바뀜) */
function put(st: DocState, before: Entity, r: { entity: Entity; ops: EditOp[] }): void {
  const ops: EditOp[] = [...r.ops];
  if (r.entity !== before) ops.push({ kind: 'modify', block: MODEL_SPACE, before, after: r.entity });
  st.session.commit({ label: 'TEST', ops });
}

/** 모형에 문자 「ABC」(높이 2.5)를 y에 더하고 핸들 — scales가 있으면 주석 문자(첫 축척이 지금 표현) */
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
  expect(names(st, e.handle), '축척 표현(시험 전제)').toEqual(scales.map((s) => s.toUpperCase()).sort());
  return e.handle;
}

/** 객체의 축척 표현 이름(대문자, 정렬) */
function names(st: DocState, hd: string): string[] {
  return [...(annoState(st.doc, st.doc.entityIndex.get(hd)!)?.scales ?? [])].sort();
}

/** 도면 축척 목록 이름 → 용지:도면 */
function listOf(st: DocState): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of readScaleList(st.doc)) out[s.name] = `${s.paper}:${s.drawing}`;
  return out;
}

/** 두 도면 — prep(차림)은 확정 고리(installAnnoHooks)를 달기 전에(644·653·656·666·668·683차 꼴) */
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
  const b = new DocState(2, createNewDocument('metric'), 'b684.dwg', 0, 0);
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

/** 이전 선택을 바꿈(SELECT 명령 — AutoCAD처럼 이전 선택 세트를 정함) */
async function reselect(t: Two, hs: string[]): Promise<void> {
  await feed(t.h, 'SELECT', [hs]);
  expect([...t.h.app.lastSelection].sort(), '이전 선택이 바뀜(시험 전제)').toEqual([...hs].sort());
}

/** 모형 문자 핸들 */
const texts = (st: DocState): string[] => (st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => e.type === 'TEXT').map((e) => e.handle);

/** 붙여 넣고(PASTECLIP 100,0) 새 문자 핸들들(모형 차례) */
async function paste(t: Two, st: DocState): Promise<string[]> {
  const before = new Set(texts(st));
  await feed(t.h, 'PASTECLIP', ['100,0']);
  return texts(st).filter((hd) => !before.has(hd));
}

/** 셈 글을 남기고 붙인 문자 하나의 표현 이름·높이 */
function report(tag: string, st: DocState, pasted: string): { names: string[]; height: number } {
  const r = { names: names(st, pasted), height: (st.doc.entityIndex.get(pasted) as TextEntity).height };
  console.log(`684 ${tag} ${JSON.stringify(r)}`);
  return r;
}

describe('684차: 클립보드 표현으로 붙인 주석 객체는 받는 도면 이전 선택의 같은 내용 객체가 아닌 제 원본의 축척 표현(AutoCAD처럼)', () => {
  it('(ㄱ) A에서 COPYCLIP(1:1+1:2) → B에서 SELECT 같은 글의 1:1 문자 → PASTECLIP → 붙인 문자 표현 1:1·1:2, 크기 그대로', async () => {
    let src = '';
    let twin = '';
    const t = setup((x) => {
      src = textIn(x.a, 0, ['1:1', '1:2']);
      twin = textIn(x.b, 10, ['1:1']);
    });
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    await reselect(t, [twin]);
    const made = await paste(t, t.b);
    expect(made.length, '붙인 문자 하나(시험 전제)').toBe(1);
    const r = report('(ㄱ)', t.b, made[0]!);
    expect(r.names, '클립보드 원본의 축척 표현').toEqual(['1:1', '1:2']);
    expect(r.height).toBe(2.5);
    expect(names(t.b, twin), '받는 도면 같은 글 문자 그대로').toEqual(['1:1']);
  });

  it('(ㄴ) A에서 COPYCLIP(1:1+1:2) → B에서 SELECT 같은 글의 1:2 문자 → PASTECLIP → 붙인 문자 표현 1:1·1:2', async () => {
    let src = '';
    let twin = '';
    const t = setup((x) => {
      src = textIn(x.a, 0, ['1:1', '1:2']);
      twin = textIn(x.b, 10, ['1:2']);
    });
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    await reselect(t, [twin]);
    const made = await paste(t, t.b);
    const r = report('(ㄴ)', t.b, made[0]!);
    expect(r.names, '받는 도면 같은 글 문자의 표현이 아님').toEqual(['1:1', '1:2']);
  });

  it('(ㄷ) 같은 도면 CUTCLIP(1:1+1:2) → SELECT 같은 글의 1:1 문자 → PASTECLIP → 클립보드 표현 1:1·1:2', async () => {
    let src = '';
    let twin = '';
    const t = setup((x) => {
      src = textIn(x.a, 0, ['1:1', '1:2']);
      twin = textIn(x.a, 10, ['1:1']);
    });
    await use(t, t.a);
    await feed(t.h, 'CUTCLIP', [[src]]);
    await reselect(t, [twin]);
    const made = await paste(t, t.a);
    expect(made.length, '붙인 문자 하나(시험 전제)').toBe(1);
    const r = report('(ㄷ)', t.a, made[0]!);
    expect(r.names).toEqual(['1:1', '1:2']);
  });

  it('(ㄹ) 같은 도면 COPYCLIP(1:1+1:2) → ERASE 원본 → SELECT 같은 글의 1:1 문자 → PASTECLIP → 클립보드 표현 1:1·1:2', async () => {
    let src = '';
    let twin = '';
    const t = setup((x) => {
      src = textIn(x.a, 0, ['1:1', '1:2']);
      twin = textIn(x.a, 10, ['1:1']);
    });
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await feed(t.h, 'ERASE', [[src]]);
    expect(t.a.doc.entityIndex.has(src), '원본 지움(시험 전제)').toBe(false);
    await reselect(t, [twin]);
    const made = await paste(t, t.a);
    expect(made.length, '붙인 문자 하나(시험 전제)').toBe(1);
    const r = report('(ㄹ)', t.a, made[0]!);
    expect(r.names).toEqual(['1:1', '1:2']);
  });

  it('(ㅁ) 대조 — A에서 COPYCLIP → B 이전 선택에 같은 글 없음 → PASTECLIP → 표현 1:1·1:2(666차 그대로)', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    const made = await paste(t, t.b);
    const r = report('(ㅁ)', t.b, made[0]!);
    expect(r.names).toEqual(['1:1', '1:2']);
  });

  it('(ㅂ) 대조 — A의 주석 아닌 문자 COPYCLIP → B에서 SELECT 같은 글의 주석 문자 → PASTECLIP → 주석 아님, B 목록 그대로', async () => {
    let src = '';
    let twin = '';
    const t = setup((x) => {
      src = textIn(x.a, 0, []);
      twin = textIn(x.b, 10, ['1:1']);
    });
    const list = listOf(t.b);
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    await reselect(t, [twin]);
    const made = await paste(t, t.b);
    expect(annoState(t.b.doc, t.b.doc.entityIndex.get(made[0]!)!), '주석 아님').toBeNull();
    expect(listOf(t.b)).toEqual(list);
  });

  it('(ㅅ) A에서 COPYCLIP → B에서 SELECT 같은 글 문자 → PASTECLIP → 명령 취소 한 번(U) → 붙인 문자가 돌아가고 B 목록 그대로', async () => {
    let src = '';
    let twin = '';
    const t = setup((x) => {
      src = textIn(x.a, 0, ['1:1', '1:2']);
      twin = textIn(x.b, 10, ['1:1']);
    });
    const list = listOf(t.b);
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    await reselect(t, [twin]);
    const before = texts(t.b);
    await paste(t, t.b);
    await feed(t.h, 'U', []);
    expect({ texts: texts(t.b), list: listOf(t.b) }).toEqual({ texts: before, list });
  });
});
