// @vitest-environment jsdom
/**
 * 666차(657차 결정 거리 ⑩ — 사용자 결정 12-10 「오토캐드와 같은 방향으로」): 다른 도면에서 붙여넣은 주석 객체의 축척.
 * 복사는 확장 사전을 떼어 내므로 확정 고리(`app/annoscale-core.ts` `annotateTransaction`)가 `findCopySource`로 원본을 찾는데, 그 모음
 * (지금 고름 + 이전 선택)은 받는 도면 것이라 다른 도면에서 온 복사본은 원본을 못 찾고 받는 도면 지금 공간 축척 하나만 받았다
 * (크기는 그대로 — 원본 도면의 지금 표현 크기에 받는 도면 축척 이름이 붙음).
 * AutoCAD: 주석 객체를 다른 도면에 붙이면 그 객체의 축척 표현을 함께 가져오고, 받는 도면 축척 목록에 없는 축척은 더한다
 * (같은 이름이 있으면 받는 도면 것을 씀).
 * - 셈(진짜 App, 두 도면 — A에서 COPYCLIP, B에서 PASTECLIP·PASTEORIG):
 *   (ㄱ) A 주석 문자 1:1+1:2 → B (ㄴ) A에만 있는 축척 1:3 → B 목록에 더함 (ㄷ) B에 같은 이름 다른 비(DETAIL — A 1:3 · B 1:4) → B 것
 *   (ㄹ) 대조 — 같은 도면 붙여넣기 (ㅁ) 대조 — 주석 아닌 문자 (ㅂ) PASTEORIG도 같음 (ㅅ) 명령 취소 한 번에 붙인 객체·더한 축척이 함께 돌아감
 * - 세는 길: 656차 annocopypaths656(주석 문자 차림·`feed`) + 648차 pickdocs648(두 도면 — 새 DocState·`activate`)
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

/** 두 도면 — prep(차림)은 확정 고리(installAnnoHooks)를 달기 전에(644·653·656차 꼴) */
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
  // 문서마다 `App.addDocument`와 같은 잇기(648차 꼴) — 편집 관리자를 이은 뒤 확정 고리를 다시 잇는다(잇기가 세션 고리를 바꿈)
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  const b =new DocState(2, createNewDocument('metric'), 'b666.dwg', 0, 0);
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

/** A에서 src를 복사해 to 도면에 붙여 넣고(PASTECLIP 100,0 또는 PASTEORIG) 새 문자 하나의 핸들 */
async function copyPaste(t: Two, src: string, to: DocState, cmd: 'PASTECLIP' | 'PASTEORIG' = 'PASTECLIP'): Promise<string> {
  await use(t, t.a);
  await feed(t.h, 'COPYCLIP', [[src]]);
  await use(t, to);
  const before = new Set(texts(to));
  await feed(t.h, cmd, cmd === 'PASTECLIP' ? ['100,0'] : []);
  const made = texts(to).filter((hd) => !before.has(hd));
  expect(made.length, '붙여 넣은 문자 하나(시험 전제)').toBe(1);
  return made[0]!;
}

/** 셈 글을 남기고 돌려준다 */
function report(tag: string, t: Two, to: DocState, pasted: string, src: string): { names: string[]; height: number; list: Record<string, string> } {
  const r = {
    names: names(to, pasted),
    height: (to.doc.entityIndex.get(pasted) as TextEntity).height,
    source: { names: names(t.a, src), height: (t.a.doc.entityIndex.get(src) as TextEntity).height },
    list: listOf(to),
  };
  console.log(`666 ${tag} ${JSON.stringify({ names: r.names, height: r.height, source: r.source, listLen: Object.keys(r.list).length })}`);
  return r;
}

describe('666차: 다른 도면에서 붙여넣은 주석 객체가 원본 도면의 축척 표현을 들여옴(AutoCAD처럼)', () => {
  it('(ㄱ) A 주석 문자 1:1+1:2 → B에 PASTECLIP → 축척 표현 1:1·1:2, 크기 그대로', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    const listB = listOf(t.b);
    const p = await copyPaste(t, src, t.b);
    const r = report('(ㄱ)', t, t.b, p, src);
    expect(r.names, '원본의 축척 표현').toEqual(['1:1', '1:2']);
    expect(r.height, '크기 그대로(원본의 지금 표현)').toBe(2.5);
    expect(r.list, '받는 도면 목록 그대로(둘 다 있음)').toEqual(listB);
  });

  it('(ㄴ) A에만 있는 축척 1:3의 주석 문자 → B 목록에 1:3을 더하고 표현 1:3, 크기 그대로(7.5)', async () => {
    let src = '';
    const t = setup((x) => {
      addScaleDef(x.a, '1:3', 1, 3);
      src = textIn(x.a, 0, ['1:3']);
    });
    expect(listOf(t.b)['1:3'], '받는 도면에 1:3 없음(시험 전제)').toBeUndefined();
    const p = await copyPaste(t, src, t.b);
    const r = report('(ㄴ)', t, t.b, p, src);
    expect(r.list['1:3'], '받는 도면 목록에 더함(원본의 용지:도면)').toBe('1:3');
    expect(r.names, '원본의 축척 표현').toEqual(['1:3']);
    expect(r.height, '크기 그대로(원본의 지금 표현 — 1:3)').toBe(7.5);
  });

  it('(ㄷ) B에 같은 이름 다른 비(DETAIL — A 1:3 · B 1:4) → 받는 도면 것을 씀(목록 그대로, 레코드는 B의 DETAIL)', async () => {
    let src = '';
    const t = setup((x) => {
      addScaleDef(x.a, 'DETAIL', 1, 3);
      addScaleDef(x.b, 'DETAIL', 1, 4);
      src = textIn(x.a, 0, ['1:1', 'DETAIL']);
    });
    const listB = listOf(t.b);
    const p = await copyPaste(t, src, t.b);
    const r = report('(ㄷ)', t, t.b, p, src);
    expect(r.names, '원본의 축척 표현(이름으로 맞춤)').toEqual(['1:1', 'DETAIL']);
    expect(r.list, '받는 도면 목록 그대로(DETAIL 1:4 하나)').toEqual(listB);
    const detailB = readScaleList(t.b.doc).find((s) => s.name === 'DETAIL')!;
    const rec = annoState(t.b.doc, t.b.doc.entityIndex.get(p)!)!.byScale.get('DETAIL');
    expect(rec?.scale.toUpperCase(), 'DETAIL 표현은 받는 도면의 DETAIL(1:4)').toBe(detailB.handle!.toUpperCase());
  });

  it('(ㄹ) 대조 — 같은 도면 붙여넣기(A → A) → 원본의 축척 표현 1:1·1:2(655·656차 그대로)', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    const p = await copyPaste(t, src, t.a);
    const r = report('(ㄹ)', t, t.a, p, src);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(r.height).toBe(2.5);
  });

  it('(ㅁ) 대조 — 주석 아닌 문자를 B에 붙여넣기 → 주석 아님(축척 표현 0), 목록 그대로', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, [])));
    const listB = listOf(t.b);
    const p = await copyPaste(t, src, t.b);
    const r = report('(ㅁ)', t, t.b, p, src);
    expect(annoState(t.b.doc, t.b.doc.entityIndex.get(p)!), '주석 아님').toBeNull();
    expect(r.height).toBe(2.5);
    expect(r.list).toEqual(listB);
  });

  it('(ㅂ) PASTEORIG(원래 좌표)도 같음 — A 1:1+1:2 → B 표현 1:1·1:2', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:1', '1:2'])));
    const p = await copyPaste(t, src, t.b, 'PASTEORIG');
    const r = report('(ㅂ)', t, t.b, p, src);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(r.height).toBe(2.5);
  });

  it('(ㅇ) A에서 지금 표현이 1:2(높이 5)인 1:1+1:2 문자 → B(지금 축척 1:1)에서 표현 1:1·1:2, 보이는 표현은 B의 1:1(높이 2.5)', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 0, ['1:2', '1:1'])));
    expect((t.a.doc.entityIndex.get(src) as TextEntity).height, '원본은 1:2 표현(시험 전제)').toBe(5);
    const p = await copyPaste(t, src, t.b);
    const r = report('(ㅇ)', t, t.b, p, src);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(r.height, '받는 도면 지금 축척(1:1)의 표현 — CANNOSCALE을 바꿀 때와 같음').toBe(2.5);
    expect(annoState(t.b.doc, t.b.doc.entityIndex.get(p)!)!.current).toBe('1:1');
  });

  it('(ㅅ) 명령 취소 한 번(U) → 붙인 문자와 더한 축척 1:3이 함께 돌아감', async () => {
    let src = '';
    const t = setup((x) => {
      addScaleDef(x.a, '1:3', 1, 3);
      src = textIn(x.a, 0, ['1:1', '1:3']);
    });
    const listB = listOf(t.b);
    const textsB = texts(t.b);
    const p = await copyPaste(t, src, t.b);
    const r = report('(ㅅ)', t, t.b, p, src);
    expect(r.names, '붙인 뒤(시험 전제)').toEqual(['1:1', '1:3']);
    await feed(t.h, 'U', []);
    const back = { texts: texts(t.b), list: listOf(t.b) };
    console.log(`666 (ㅅ) 취소 뒤 ${JSON.stringify({ texts: back.texts.length, listLen: Object.keys(back.list).length })}`);
    expect(back).toEqual({ texts: textsB, list: listB });
  });
});
