// @vitest-environment jsdom
/**
 * 699차: 「모두」 꼴 고르기 범위(695차 `DocState.allRange` 한 곳)의 장면이 없을 때 길 — 695차 다음 후보 ⓐⓑ, 리드가 정함.
 * 범위는 장면(엔진이 그린 것)을 따르고 장면이 아직 없으면 문서 블록을 훑는데, 문서 블록 길은 그리기가 빼는 것을 빼지 않았다.
 * ⓐ 주석 축척 밖 주석 객체(ANNOALLVISIBLE 0 — 그리기 `render/build.ts`가 `AnnoDisplay.view`로 숨김): AutoCAD ALL이 그것을 고르는지
 *   도움말 문장 없음(ANNOALLVISIBLE 「Hides or displays annotative objects that do not support the current annotation scale.」 — 고르기는 적지 않음)
 *   → 결정(12-11 — 원칙: 보이지 않는 객체는 고르지 않음 — 695차 그대로): 장면 길과 같이 문서 블록 길도 뺀다.
 * ⓑ 배치의 전체 용지 뷰포트(VIEWPORT id 1·상태 1 — 그리기 `render/build.ts`가 장면에서 뺌): 장면이 없을 때 문서 블록 길이 받는지.
 * - 세는 길: 695차 allrange695 틀(진짜 SELECT ALL·SELECTALL·QSELECT 「전체 도면」·SELECTSIMILAR, 가짜 엔진의 build가 던져 장면은 시험이 둠/없음).
 * - 가드: 장면이 있을 때(엔진 장면 = 그린 것)·ANNOALLVISIBLE 1이면 주석 객체도 고름.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import type { Entity, LineEntity, TextEntity, ViewportEntity } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerModifyCommands } from '../../src/app/modify';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { allVisibleOps, makeAnnotative } from '../../src/edit/annoscale';
import { ScaleIndex } from '../../src/edit/annoscale/represent';
import { annoDisplayFor } from '../../src/edit/annoscale/view';
import { newViewport } from '../../src/edit/filecmds/layoutgeom';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

/** SELECTSIMILARMODE 저장 열쇠(544차 꼴) — 0(객체 종류만) */
const MODE_KEY = 'opencad.selectsimilarmode';

afterEach(() => {
  document.body.replaceChildren();
  localStorage.removeItem(MODE_KEY);
});

function setup(): RealApp {
  const h = makeApp();
  registerCommands(h.app);
  registerDrawCommands(h.app);
  registerModifyCommands(h.app);
  registerUtil2SelectCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  return h;
}

async function send(h: RealApp, text: string): Promise<void> {
  h.app.submitInput(text);
  await settle();
}

async function waitOut(h: RealApp, from: number, re: RegExp): Promise<void> {
  await vi.waitFor(() => expect(h.out().slice(from).join('\n'), '명령 끝남').toMatch(re), { timeout: 3000, interval: 10 });
  await settle();
}

const picked = (h: RealApp): string[] => [...h.st.selection].sort();
const button = (label: string): HTMLButtonElement | undefined => [...document.querySelectorAll('button')].filter((b) => b.textContent === label).at(-1);

/** 객체 선택 「ALL」(SELECT 명령의 물음에 ALL — 물음이 고른 것을 그 자리에서 읽고 Enter로 끝냄) */
async function selectAll(h: RealApp): Promise<string[]> {
  h.app.clearSelection();
  void h.app.run('SELECT');
  await settle();
  await send(h, 'ALL');
  const r = picked(h);
  await send(h, '');
  expect(h.app.pendingInput, 'SELECT 끝남').toBeFalsy();
  return r;
}

/** SELECTALL(Ctrl+A·「모두 선택」) */
async function selectAllCmd(h: RealApp): Promise<string[]> {
  h.app.clearSelection();
  const n = h.out().length;
  void h.app.run('SELECTALL');
  await settle();
  await settle();
  if (h.out().slice(n).some((l) => /개를 선택했습니다/.test(l))) await waitOut(h, n, /개를 선택했습니다/);
  return picked(h);
}

/** QSELECT 「전체 도면(지금 공간)」·연산자 「모두 선택」 */
async function qselect(h: RealApp): Promise<string[]> {
  h.app.clearSelection();
  const n = h.out().length;
  void h.app.run('QSELECT');
  await settle();
  const op = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'wild'));
  expect(op, 'QSELECT 연산자 칸(시험 전제)').toBeTruthy();
  op!.value = 'all';
  button('확인')!.click();
  await waitOut(h, n, /항목이 선택되었습니다|조건에 맞는 객체가 없습니다/);
  return picked(h);
}

/** SELECTSIMILAR(SELECTSIMILARMODE 0 — 종류만)로 `ref`를 미리 고른 채 */
async function similar(h: RealApp, ref: string): Promise<string[]> {
  localStorage.setItem(MODE_KEY, '0');
  h.app.setSelection([ref], 'replace');
  const n = h.out().length;
  void h.app.run('SELECTSIMILAR');
  await waitOut(h, n, /개를 찾음/);
  return picked(h);
}

/** 엔진이 지은 장면 목록 꼴(가짜 엔진이라 시험이 둠) — `fn` 동안만. handles null이면 장면 없음 */
async function withScene<T>(h: RealApp, space: string, handles: string[] | null, fn: () => Promise<T>): Promise<T> {
  const st = h.st;
  if (!handles) return fn();
  st.scenes.set(tableKey(space), { entities: handles.map((handle) => ({ handle })), bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  try {
    return await fn();
  } finally {
    st.scenes.delete(tableKey(space));
  }
}

type Four = { all: string[]; selectall: string[]; qselect: string[]; similar: string[] };

async function four(h: RealApp, space: string, scene: string[] | null, ref: string): Promise<Four> {
  return {
    all: await withScene(h, space, scene, () => selectAll(h)),
    selectall: await withScene(h, space, scene, () => selectAllCmd(h)),
    qselect: await withScene(h, space, scene, () => qselect(h)),
    similar: await withScene(h, space, scene, () => similar(h, ref)),
  };
}

function add<T extends Entity>(h: RealApp, block: string, e: T): string {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(tableKey(block))!.recordHandle;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: tableKey(block), entity: e }] });
  expect(h.doc.entityIndex.get(e.handle), '넣음(시험 전제)').toBeTruthy();
  return e.handle;
}

const line = (y: number): LineEntity => ({ type: 'LINE', ...entityDefaults(), start: { x: 0, y, z: 0 }, end: { x: 10, y, z: 0 } }) as LineEntity;
const text = (y: number): TextEntity =>
  ({ type: 'TEXT', ...entityDefaults(), insert: { x: 0, y, z: 0 }, height: 2.5, text: 'ABC', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 }) as TextEntity;

/**
 * 모형: 보통 선 L1 · 보통 문자 T1 · 주석 문자 TA(1:2만 지원 — 지금 축척 CANNOSCALE 1:1). vis false면 모형 탭 ANNOALLVISIBLE 0(TA를 그리지 않음)
 */
function annoScene(vis: boolean): { h: RealApp; l1: string; t1: string; ta: string } {
  const h = setup();
  const l1 = add(h, MODEL_SPACE, line(0));
  const t1 = add(h, MODEL_SPACE, text(5));
  const ta = add(h, MODEL_SPACE, text(10));
  const t = h.doc.entityIndex.get(ta)!;
  const r = makeAnnotative({ doc: h.doc, alloc: () => h.st.session.newHandle(), idx: new ScaleIndex(h.doc) }, t, '1:2');
  h.st.session.commit({ label: 'TEST', ops: [...r.ops, { kind: 'modify', block: MODEL_SPACE, before: t, after: r.entity }] });
  h.st.session.commit({ label: 'TEST', ops: allVisibleOps(h.doc, MODEL_SPACE, vis) });
  // 그리기와 같은 셈으로 TA가 숨는지(시험 전제)
  const view = annoDisplayFor(h.doc, MODEL_SPACE)!;
  expect(view.view(h.doc.entityIndex.get(ta)!) === null, 'TA 숨김(시험 전제)').toBe(!vis);
  expect(view.view(h.doc.entityIndex.get(t1)!), 'T1 보임(시험 전제)').toBeTruthy();
  return { h, l1, t1, ta };
}

describe('699차 ⓐ: 주석 축척 밖 주석 객체(ANNOALLVISIBLE 0) — 장면이 없을 때도 장면이 있을 때처럼 뺌', () => {
  it('장면이 아직 없을 때: 넷 모두 TA를 고르지 않음', async () => {
    const { h, l1, t1 } = annoScene(false);
    const r = await four(h, MODEL_SPACE, null, t1);
    console.log(`699 ⓐ 장면 없음 ${JSON.stringify(r)}`);
    const both = [l1, t1].sort();
    expect(r).toEqual({ all: both, selectall: both, qselect: both, similar: [t1] });
  });

  it('가드 — 장면이 있을 때(엔진 장면 = 그린 것 L1·T1): 넷 모두 TA를 고르지 않음(695차 그대로)', async () => {
    const { h, l1, t1 } = annoScene(false);
    const r = await four(h, MODEL_SPACE, [l1, t1], t1);
    const both = [l1, t1].sort();
    expect(r).toEqual({ all: both, selectall: both, qselect: both, similar: [t1] });
  });

  it('가드 — ANNOALLVISIBLE 1이면(그림이 TA를 그림) 장면이 없어도 넷 모두 TA를 고름', async () => {
    const { h, l1, t1, ta } = annoScene(true);
    const r = await four(h, MODEL_SPACE, null, t1);
    const all3 = [l1, t1, ta].sort();
    expect(r).toEqual({ all: all3, selectall: all3, qselect: all3, similar: [t1, ta].sort() });
  });
});

/** 배치 Layout1: 전체 용지 뷰포트 V1(id 1·상태 1) · 떠 있는 뷰포트 V2(id 2) · 보통 선 P1. 그 배치로 옮김(가짜 엔진이라 장면 없음) */
async function layoutScene(): Promise<{ h: RealApp; block: string; v1: string; v2: string; p1: string }> {
  const h = setup();
  add(h, MODEL_SPACE, line(0));
  const lay = h.doc.layouts.find((l) => l.name === 'Layout1')!;
  expect(lay, 'Layout1(시험 전제)').toBeTruthy();
  const block = lay.blockName;
  const v1 = add(h, block, { ...newViewport([0, 0, 420, 297], { handle: '', id: 1 }), status: 1 } as ViewportEntity);
  const v2 = add(h, block, newViewport([20, 20, 200, 150], { handle: '', id: 2 }));
  const p1 = add(h, block, line(250));
  // 장면 짓기는 바로 끝남(가짜 엔진은 그리지 않음 — setspace458 꼴): 배치로 옮겼으나 장면은 아직 없음
  h.app.ensureScene = async () => undefined;
  await h.app.setSpace(block);
  await settle();
  expect(tableKey(h.st.space), '배치로 옮김(시험 전제)').toBe(tableKey(block));
  expect(h.st.scenes.get(tableKey(block)), '장면 없음(시험 전제)').toBeUndefined();
  return { h, block, v1, v2, p1 };
}

describe('699차 ⓑ: 장면이 없는 배치의 전체 용지 뷰포트(id 1)', () => {
  it('장면이 아직 없을 때: 넷 모두 id 1 뷰포트를 고르지 않음(떠 있는 뷰포트·선은 고름)', async () => {
    const { h, block, v2, p1 } = await layoutScene();
    const r = await four(h, block, null, v2);
    console.log(`699 ⓑ 장면 없음 ${JSON.stringify(r)}`);
    const both = [v2, p1].sort();
    expect(r).toEqual({ all: both, selectall: both, qselect: both, similar: [v2] });
  });

  it('가드 — 장면이 있을 때(엔진 장면 = id 1 뺀 V2·P1): 넷 모두 같음', async () => {
    const { h, block, v2, p1 } = await layoutScene();
    const r = await four(h, block, [v2, p1], v2);
    const both = [v2, p1].sort();
    expect(r).toEqual({ all: both, selectall: both, qselect: both, similar: [v2] });
  });
});
