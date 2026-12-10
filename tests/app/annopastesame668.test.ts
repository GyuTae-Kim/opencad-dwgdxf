// @vitest-environment jsdom
/**
 * 668차(666·667차 다음 후보 — 붙여넣기 길의 주석 축척): 666차는 다른 도면 붙여넣기(PASTECLIP·PASTEORIG)만 클립보드가 들고 온 원본 축척
 * 표현을 썼다(`app/annoscale-core.ts` `pasteWithScales` — `clip.doc !== st.doc`). 같은 도면이면 확정 고리가 원본을 고르기 모음(지금 고름 +
 * 이전 선택)에서만 찾아, 잘라 낸(CUTCLIP)·지운 원본은 모음에 없어 붙인 주석 객체가 지금 공간 축척 하나만 받았다.
 * AutoCAD: 잘라 내거나 복사한 주석 객체를 붙이면 그 객체의 축척 표현 그대로(복사본은 원본의 주석 축척 표현을 가짐 — 666차와 같은 원칙).
 * - 셈(진짜 App): (ㄱ) 같은 도면 CUTCLIP → PASTECLIP (ㄴ) COPYCLIP → 원본 ERASE → PASTECLIP (ㄷ) CUTCLIP 뒤 PASTECLIP 두 번
 *   (ㄹ) 같은 글 둘(1:1 · 1:1+1:2)을 COPYCLIP → 1:1+1:2 원본만 ERASE → PASTECLIP — 붙인 것마다 제 원본 표현(내용이 같은 다른 원본 것 아님)
 *   (ㅁ) 대조 — 원본 그대로 같은 도면 붙여넣기(655·656차) (ㅂ) 대조 — 주석 아닌 문자 (ㅅ) 명령 취소 한 번
 *   (ㅇ) 비교 가져오기(-COMPARE → COMPAREIMPORT — 다른 도면에서 가져옴)도 원본 축척 표현 (ㅈ) PASTEBLOCK — 새 블록 참조는 주석 아님(셈: 블록 안 표현 수)
 * - 세는 길: 666차 annopastedoc666(두 도면·`feed`·주석 문자 차림) + 612차 compareimport612(비교 셈·덧그림 바꿔 끼움)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, TextEntity } from '../../src/core/model';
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
import { closeCompare, registerCompareCommands } from '../../src/app/compare';
import { CompareSession } from '../../src/app/compare-session';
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
// 비교 도구 막대는 빈 칸(셸이 없는 시험 앱 — 458·612차 꼴)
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
  // 비교 셈: 원본 도면의 모형 객체를 모두 「비교 도면에서만」으로(612차 꼴)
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

/** 두 도면 — prep(차림)은 확정 고리(installAnnoHooks)를 달기 전에(644·653·656·666차 꼴) */
function setup(prep: (t: Two) => void): Two {
  const h = makeApp();
  registerCommands(h.app);
  registerDrawCommands(h.app);
  registerModifyCommands(h.app);
  registerUtil2SelectCommands(h.app);
  registerCompareCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  // 문서마다 `App.addDocument`와 같은 잇기(648·666차 꼴)
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  const b = new DocState(2, createNewDocument('metric'), 'b668.dwg', 0, 0);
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
  console.log(`668 ${tag} ${JSON.stringify(r)}`);
  return r;
}

describe('668차: 같은 도면에서 잘라 낸·지운 원본의 주석 객체를 붙이면 클립보드가 들고 온 축척 표현(AutoCAD처럼)', () => {
  it('(ㄱ) 같은 도면 CUTCLIP → PASTECLIP — 1:1+1:2 문자 → 붙인 문자 표현 1:1·1:2, 크기 그대로', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    await use(t, t.a);
    await feed(t.h, 'CUTCLIP', [[src]]);
    expect(t.a.doc.entityIndex.has(src), '원본은 잘라 냄(시험 전제)').toBe(false);
    const made = await paste(t, t.a);
    expect(made.length, '붙인 문자 하나(시험 전제)').toBe(1);
    const r = report('(ㄱ)', t.a, made[0]!);
    expect(r.names, '잘라 낸 원본의 축척 표현').toEqual(['1:1', '1:2']);
    expect(r.height).toBe(2.5);
  });

  it('(ㄴ) COPYCLIP → 원본 ERASE → PASTECLIP → 표현 1:1·1:2', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await feed(t.h, 'ERASE', [[src]]);
    expect(t.a.doc.entityIndex.has(src), '원본은 지움(시험 전제)').toBe(false);
    const made = await paste(t, t.a);
    expect(made.length, '붙인 문자 하나(시험 전제)').toBe(1);
    const r = report('(ㄴ)', t.a, made[0]!);
    expect(r.names, '지운 원본의 축척 표현').toEqual(['1:1', '1:2']);
    expect(r.height).toBe(2.5);
  });

  it('(ㄷ) CUTCLIP 뒤 PASTECLIP 두 번 → 둘 다 표현 1:1·1:2', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    await use(t, t.a);
    await feed(t.h, 'CUTCLIP', [[src]]);
    const one = await paste(t, t.a);
    const two = await paste(t, t.a);
    expect([one.length, two.length], '붙일 때마다 하나(시험 전제)').toEqual([1, 1]);
    const r1 = report('(ㄷ) 첫째', t.a, one[0]!);
    const r2 = report('(ㄷ) 둘째', t.a, two[0]!);
    expect([r1.names, r2.names]).toEqual([
      ['1:1', '1:2'],
      ['1:1', '1:2'],
    ]);
  });

  it('(ㄹ) 같은 글 둘(1:1 · 1:1+1:2)을 COPYCLIP → 1:1+1:2 원본만 ERASE → PASTECLIP → 붙인 것마다 제 원본 표현', async () => {
    let one = '';
    let two = '';
    const t = setup((x) => {
      one = textIn(x.a, 0, ['1:1']);
      two = textIn(x.a, 10, ['1:1', '1:2']);
    });
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[one, two]]);
    await feed(t.h, 'ERASE', [[two]]);
    const made = await paste(t, t.a);
    expect(made.length, '붙인 문자 둘(시험 전제)').toBe(2);
    const byY = (y: number): string => made.find((hd) => Math.abs((t.a.doc.entityIndex.get(hd) as TextEntity).insert.y - y) < 1e-6)!;
    const r1 = report('(ㄹ) 1:1 원본의 사본', t.a, byY(0));
    const r2 = report('(ㄹ) 지운 1:1+1:2 원본의 사본', t.a, byY(10));
    expect(r1.names, '남은 1:1 원본의 사본은 1:1(내용이 같은 지운 원본의 표현을 받지 않음)').toEqual(['1:1']);
    expect(r2.names, '지운 원본의 사본은 그 표현').toEqual(['1:1', '1:2']);
  });

  it('(ㅁ) 대조 — 원본 그대로 같은 도면 COPYCLIP → PASTECLIP → 표현 1:1·1:2(655·656차 그대로)', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    const made = await paste(t, t.a);
    const r = report('(ㅁ)', t.a, made[0]!);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(names(t.a, src), '원본 그대로').toEqual(['1:1', '1:2']);
  });

  it('(ㅂ) 대조 — 주석 아닌 문자 CUTCLIP → PASTECLIP → 주석 아님, 목록 그대로', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, [])));
    const list = listOf(t.a);
    await use(t, t.a);
    await feed(t.h, 'CUTCLIP', [[src]]);
    const made = await paste(t, t.a);
    expect(annoState(t.a.doc, t.a.doc.entityIndex.get(made[0]!)!), '주석 아님').toBeNull();
    expect(listOf(t.a)).toEqual(list);
  });

  it('(ㅅ) CUTCLIP → PASTECLIP → 명령 취소 한 번(U) → 붙인 문자가 돌아가고 목록 그대로', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    const list = listOf(t.a);
    await use(t, t.a);
    await feed(t.h, 'CUTCLIP', [[src]]);
    const cut = texts(t.a);
    const made = await paste(t, t.a);
    expect(names(t.a, made[0]!), '붙인 뒤(시험 전제)').toEqual(['1:1', '1:2']);
    await feed(t.h, 'U', []);
    expect({ texts: texts(t.a), list: listOf(t.a) }).toEqual({ texts: cut, list });
  });

  it('(ㅇ) 비교 가져오기 — B에서 -COMPARE t.dwg → COMPAREIMPORT ALL → A의 1:1+1:2 문자가 표현 1:1·1:2로', async () => {
    const t = setup((x) => textIn(x.a, 0, ['1:1', '1:2']));
    await use(t, t.b);
    const before = new Set(texts(t.b));
    await t.h.app.run('-COMPARE', 't.dwg');
    await settle();
    void t.h.app.run('COMPAREIMPORT');
    await settle();
    t.h.app.submitInput('ALL');
    await settle();
    t.h.app.submitInput('');
    await settle();
    const made = texts(t.b).filter((hd) => !before.has(hd));
    expect(made.length, '가져온 문자 하나(시험 전제)').toBe(1);
    const r = report('(ㅇ)', t.b, made[0]!);
    expect(r.names, '비교 원본의 축척 표현').toEqual(['1:1', '1:2']);
    expect(r.height).toBe(2.5);
  });

  it('(ㅈ) PASTEBLOCK — 새 블록 참조는 주석 아님(AutoCAD 익명 블록과 같음), 블록 안 문자 표현 수를 셈', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    const before = new Set(t.a.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle));
    await feed(t.h, 'PASTEBLOCK', ['100,0']);
    const ins = t.a.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => !before.has(e.handle) && e.type === 'INSERT');
    expect(ins, '새 블록 참조(시험 전제)').toBeTruthy();
    expect([...(annoState(t.a.doc, ins!)?.scales ?? [])].length, '블록 참조는 주석 아님').toBe(0);
    // 셈(668차 — 고치지 않음): 블록 안 문자는 확장 사전이 없어 축척 표현 0(`prepareNew`가 지우고 확정 고리는 배치 블록만 봄) — ROADMAP 668차 다음 후보
    // — 풀림(686차 — 블록 안 문자도 클립보드 표현, `tests/app/pasteblockanno686.test.ts`)
  });
});
