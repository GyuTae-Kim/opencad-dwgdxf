// @vitest-environment jsdom
/**
 * 686차(685차 결정 거리 ④ = 666차 다음 후보 ⓓ — 리드가 정함, 사용자 12-11 「근거는 찾아서 해결하고 멈추지말고 계속 차수 진행해」):
 * 다른 도면에 붙인 주석 블록 참조(INSERT)의 크기. 666차 뒤로 「원본 지금 표현 크기 그대로(전에는 받는 도면 축척으로 다시 키움)」라고만
 * 적혀 진짜 App 셈이 없었다.
 * AutoCAD 근거(「About Scaling Annotation」): 「Annotative objects are scaled according to the current annotation scale if they have a
 * corresponding scale representation.」 「If they do not, they are scaled according to the annotation scale in which they were created.」
 * → 붙인 참조가 받는 도면 지금 주석 축척(CANNOSCALE) 표현을 가지면 그 크기, 없으면 원본 표현 크기 그대로.
 * - 셈(진짜 App, 두 도면 — A에서 COPYCLIP, B에서 PASTECLIP·PASTEORIG): (ㄱ) A 참조 1:1+1:2(지금 1:1) → B 1:2 (ㄴ) A 지금 1:2 → B 1:1
 *   (ㄷ) B 1:4(참조에 없음) → 원본 표현 그대로 (ㄹ) B에 블록 없음(정의를 옮김) + B 1:2 (ㅁ) PASTEORIG도 같음 (ㅂ) 명령 취소 한 번
 * - 세는 길: 685차 pasteinsertdoc685(주석 블록 SYM·두 도면·`feed`)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { registerModifyCommands } from '../../src/app/modify';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { envFor, setCannoscale } from '../../src/app/annoscale-core';
import { defineBlockOps } from '../../src/app/blockdefine';
import { bindCommitHooks } from '../../src/app/hooks';
import { annoState, makeAnnotative } from '../../src/edit/annoscale';
import { addScales } from '../../src/edit/annoscale/edit';
import { blockAnnotative } from '../../src/edit/annoscale/xdata';
import { readScaleList } from '../../src/edit/annoscale/scales';
import type { EditOp } from '../../src/edit/session';
import { insert, text } from '../annoscale/helpers';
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
  /** 처음 연 도면(복사하는 쪽) */
  a: DocState;
  /** 새로 연 도면(붙이는 쪽) */
  b: DocState;
}

/** 편집 결과를 확정(작업 + 객체 바뀜) */
function put(st: DocState, before: Entity, r: { entity: Entity; ops: EditOp[] }): void {
  const ops: EditOp[] = [...r.ops];
  if (r.entity !== before) ops.push({ kind: 'modify', block: MODEL_SPACE, before, after: r.entity });
  st.session.commit({ label: 'TEST', ops });
}

/** 그 도면에 주석 블록 SYM을 정의(문자 하나 — 정의 뒤 지움, 667·685차 차림). `defineBlockOps`는 활성 도면에 쓰므로 잠깐 그 도면을 활성으로 */
function symIn(t: Two, st: DocState): void {
  t.h.app.activate(st);
  const e = text(0, 0, 1, 'Standard', 'S');
  e.handle = st.session.newHandle();
  e.owner = st.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  const r = defineBlockOps(t.h.app, { name: 'SYM', base: { x: 0, y: 0, z: 0 }, handles: [e.handle], mode: 'delete', annotative: true });
  if ('error' in r) throw new Error(r.error);
  st.session.commit({ label: 'BLOCK', ops: r.ops });
  expect(blockAnnotative(st.doc, 'SYM'), '주석 블록(시험 전제)').toBe(true);
  t.h.app.activate(t.a);
}

/** 모형에 SYM 참조(배율 1)를 더하고 주석 축척 표현(첫 축척이 지금 표현)을 단 뒤 핸들 */
function refIn(st: DocState, scales: string[]): string {
  const e = insert('SYM', 0, 0);
  e.handle = st.session.newHandle();
  e.owner = st.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  let cur = st.doc.entityIndex.get(e.handle)!;
  put(st, cur, makeAnnotative(envFor(st), cur, scales[0]!));
  if (scales.length > 1) {
    cur = st.doc.entityIndex.get(e.handle)!;
    put(st, cur, addScales(envFor(st), cur, scales.slice(1)));
  }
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

/** 그 도면 모형 CANNOSCALE을 바꿈(상태 표시줄 주석 축척과 같은 `setCannoscale`) */
function cannoscale(t: Two, st: DocState, name: string): void {
  expect(setCannoscale(t.h.app, st, name, t.h.app.nextGroup()), `${name} 있음(시험 전제)`).not.toBeNull();
}

/** 모형 블록 참조 핸들 */
const refs = (st: DocState): string[] => (st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => e.type === 'INSERT').map((e) => e.handle);

/** A에서 src를 복사해 B에 붙이고(PASTECLIP 100,0 또는 PASTEORIG) 새 참조 하나의 핸들 */
async function copyPaste(t: Two, src: string, cmd: 'PASTECLIP' | 'PASTEORIG' = 'PASTECLIP'): Promise<string> {
  await use(t, t.a);
  await feed(t.h, 'COPYCLIP', [[src]]);
  await use(t, t.b);
  const before = new Set(refs(t.b));
  await feed(t.h, cmd, cmd === 'PASTECLIP' ? ['100,0'] : []);
  const made = refs(t.b).filter((hd) => !before.has(hd));
  expect(made.length, '붙인 참조 하나(시험 전제)').toBe(1);
  return made[0]!;
}

/** 셈 글을 남기고 붙인 참조의 표현 이름·배율·지금 표현 */
function report(tag: string, t: Two, pasted: string, src: string): { names: string[]; scale: number; current: string | undefined } {
  const e = t.b.doc.entityIndex.get(pasted) as InsertEntity;
  const r = { names: names(t.b, pasted), scale: e.scale.x, current: annoState(t.b.doc, e)?.current };
  const s = t.a.doc.entityIndex.get(src) as InsertEntity;
  console.log(`686 ${tag} ${JSON.stringify({ ...r, source: { names: names(t.a, src), scale: s.scale.x } })}`);
  return r;
}

describe('686차: 다른 도면에 붙인 주석 블록 참조는 받는 도면 지금 주석 축척 표현이 있으면 그 크기, 없으면 원본 표현 크기(AutoCAD처럼)', () => {
  it('(ㄱ) A 참조 1:1+1:2(지금 1:1, 배율 1) → B(지금 축척 1:2)에 PASTECLIP → 표현 1:1·1:2, 보이는 표현 1:2(배율 2)', async () => {
    let src = '';
    const t = setup((x) => {
      symIn(x, x.a);
      src = refIn(x.a, ['1:1', '1:2']);
    });
    expect((t.a.doc.entityIndex.get(src) as InsertEntity).scale.x, '원본 배율 1(시험 전제)').toBe(1);
    cannoscale(t, t.b, '1:2');
    const p = await copyPaste(t, src);
    const r = report('(ㄱ)', t, p, src);
    expect(r).toEqual({ names: ['1:1', '1:2'], scale: 2, current: '1:2' });
  });

  it('(ㄴ) A 참조 1:2+1:1(지금 1:2) → B(지금 축척 1:1)에 PASTECLIP → 보이는 표현 1:1(배율 1)', async () => {
    let src = '';
    const t = setup((x) => {
      symIn(x, x.a);
      src = refIn(x.a, ['1:2', '1:1']);
    });
    expect((t.a.doc.entityIndex.get(src) as InsertEntity).scale.x, '원본은 1:2 표현(배율 2 — 시험 전제)').toBe(2);
    const p = await copyPaste(t, src);
    const r = report('(ㄴ)', t, p, src);
    expect(r).toEqual({ names: ['1:1', '1:2'], scale: 1, current: '1:1' });
  });

  it('(ㄷ) A 참조 1:1+1:2(지금 1:1) → B(지금 축척 1:4 — 참조에 없음)에 PASTECLIP → 원본 표현 그대로(배율 1·지금 1:1)', async () => {
    let src = '';
    const t = setup((x) => {
      symIn(x, x.a);
      src = refIn(x.a, ['1:1', '1:2']);
    });
    cannoscale(t, t.b, '1:4');
    const p = await copyPaste(t, src);
    const r = report('(ㄷ)', t, p, src);
    expect(r).toEqual({ names: ['1:1', '1:2'], scale: 1, current: '1:1' });
  });

  it('(ㄹ) B에 SYM 없음(블록 정의를 옮김) + B 지금 축척 1:2 → PASTECLIP → 옮긴 정의도 주석, 보이는 표현 1:2(배율 2)', async () => {
    let src = '';
    const t = setup((x) => {
      symIn(x, x.a);
      src = refIn(x.a, ['1:1', '1:2']);
    });
    expect(t.b.doc.blocks.has('SYM'), '받는 도면에 블록 없음(시험 전제)').toBe(false);
    cannoscale(t, t.b, '1:2');
    const p = await copyPaste(t, src);
    const r = report('(ㄹ)', t, p, src);
    expect(blockAnnotative(t.b.doc, (t.b.doc.entityIndex.get(p) as InsertEntity).block), '옮긴 블록 정의도 주석').toBe(true);
    expect(r).toEqual({ names: ['1:1', '1:2'], scale: 2, current: '1:2' });
  });

  it('(ㅁ) PASTEORIG(원래 좌표)도 같음 — A 참조 1:1+1:2 → B(지금 축척 1:2) → 배율 2', async () => {
    let src = '';
    const t = setup((x) => {
      symIn(x, x.a);
      src = refIn(x.a, ['1:1', '1:2']);
    });
    cannoscale(t, t.b, '1:2');
    const p = await copyPaste(t, src, 'PASTEORIG');
    const r = report('(ㅁ)', t, p, src);
    expect(r).toEqual({ names: ['1:1', '1:2'], scale: 2, current: '1:2' });
  });

  it('(ㅂ) A 참조 → B(지금 축척 1:2)에 PASTECLIP → 명령 취소 한 번(U) → 붙인 참조가 돌아가고 B 목록·지금 축척 그대로', async () => {
    let src = '';
    const t = setup((x) => {
      symIn(x, x.a);
      src = refIn(x.a, ['1:1', '1:2']);
    });
    cannoscale(t, t.b, '1:2');
    const list = listOf(t.b);
    const before = refs(t.b);
    await copyPaste(t, src);
    await feed(t.h, 'U', []);
    expect({ refs: refs(t.b), list: listOf(t.b) }).toEqual({ refs: before, list });
  });
});
