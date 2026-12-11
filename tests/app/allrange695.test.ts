// @vitest-environment jsdom
/**
 * 695차: 「모두」 꼴 고르기의 범위 셈 한 곳(685차 결정 거리 ⑭ — 682차 ⓐⓑ).
 * 682차가 도면층 규칙은 `DocState.allPick` 한 곳으로 모았으나 범위는 셋이었다 — 객체 선택 「ALL」(장면 + 편집 겹)·SELECTALL(장면)은 그려진
 * 장면 목록을 훑고 숨긴 객체(HIDEOBJECTS)는 엔진이 장면에서 빼 주기를 기다렸으며, QSELECT 「전체 도면」·SELECTSIMILAR(`spaceHandles`)는 문서
 * 블록을 훑고 숨긴 객체를 직접 뺐다. 그래서 그리지 않는 보이지 않는 객체(DXF 60 — 그림 build.ts `if (e.invisible) return`)를 QSELECT·SELECTSIMILAR만
 * 골랐고, 숨긴 뒤 엔진이 장면을 다시 짓기 전에는 ALL·SELECTALL만 숨긴 객체를 골랐으며, 장면이 아직 없으면 ALL·SELECTALL은 아무것도 못 골랐다.
 * 결정(12-11 — 원칙: 같은 셈은 한 곳): 범위 = 지금 공간의 그려진 객체(장면 + 편집 겹 — 장면이 아직 없으면 문서 블록), 숨긴 객체·보이지 않는
 * 객체는 한 곳에서 빼고, 도면층 규칙은 `allPick` 그대로.
 * 공간 규칙: SELECTSIMILAR 도움말 「All objects in the current drawing that have the same properties are automatically added to the selection
 * set.」은 공간을 적지 않음 → 결정(12-11 — 원칙: 지금 공간 — 682차 그대로; SELECT 「All」 「Selects all objects in either model space or the
 * current layout」 — 선택 세트는 지금 공간의 것).
 * - 셈: ① 장면이 있을 때 보이지 않는 선·숨긴 선(엔진 대답 전) ② 장면이 아직 없을 때
 * - 가드: ③ SELECTSIMILAR는 지금 공간만(종이 공간 선은 안 고름) ④ 보통 선만 있을 때 넷이 같음
 * - 세는 길: 682차 allforms682 틀(진짜 SELECT ALL·SELECTALL·QSELECT·SELECTSIMILAR, 가짜 엔진이라 장면은 시험이 둠)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODEL_SPACE, PAPER_SPACE } from '../../src/core/model';
import type { Entity } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerModifyCommands } from '../../src/app/modify';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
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

const lines = (h: RealApp, key: string): string[] => (h.doc.blocks.get(key)?.entities ?? []).filter((e) => e.type === 'LINE').map((e) => e.handle);

async function drawLine(h: RealApp, a: string, b: string): Promise<string> {
  const before = new Set(lines(h, MODEL_SPACE));
  void h.app.run('LINE');
  await settle();
  for (const s of [a, b, '']) if (h.app.pendingInput) await send(h, s);
  expect(h.app.pendingInput, 'LINE 끝남').toBeFalsy();
  const added = lines(h, MODEL_SPACE).filter((x) => !before.has(x));
  expect(added, 'LINE 하나(시험 전제)').toHaveLength(1);
  return added[0]!;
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
  // 장면이 없을 때 전에는 말없이 끝났다 — 줄이 나오면 그 줄까지, 아니면 그대로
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

/** 엔진이 지은 장면 목록 꼴(가짜 엔진이라 시험이 둠) — `fn` 동안만 */
async function withScene<T>(h: RealApp, handles: string[] | null, fn: () => Promise<T>): Promise<T> {
  const st = h.st;
  if (!handles) return fn();
  st.scenes.set(MODEL_SPACE, { entities: handles.map((handle) => ({ handle })), bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  try {
    return await fn();
  } finally {
    st.scenes.delete(MODEL_SPACE);
  }
}

type Four = { all: string[]; selectall: string[]; qselect: string[]; similar: string[] };

async function four(h: RealApp, scene: string[] | null, ref: string): Promise<Four> {
  return {
    all: await withScene(h, scene, () => selectAll(h)),
    selectall: await withScene(h, scene, () => selectAllCmd(h)),
    qselect: await withScene(h, scene, () => qselect(h)),
    similar: await withScene(h, scene, () => similar(h, ref)),
  };
}

/** 보통 선 L1 · 보이지 않는 선 L2(DXF 60 — 그림이 그리지 않아 엔진 장면에 없음) · 숨긴 선 L3(HIDEOBJECTS — 엔진이 장면을 다시 짓기 전) */
async function three(h: RealApp): Promise<{ l1: string; l2: string; l3: string }> {
  const l1 = await drawLine(h, '0,0', '10,0');
  const l2 = await drawLine(h, '0,5', '10,5');
  const l3 = await drawLine(h, '0,10', '10,10');
  (h.doc.entityIndex.get(l2) as Entity & { invisible?: boolean }).invisible = true;
  h.app.setHiddenObjects(h.st, [l3]);
  await settle();
  expect([...h.st.hiddenObjects], '숨긴 선(시험 전제)').toEqual([l3]);
  return { l1, l2, l3 };
}

describe('695차: 「모두」 꼴 넷(ALL·SELECTALL·QSELECT 전체 도면·SELECTSIMILAR)이 같은 범위', () => {
  it('① 장면이 있을 때(엔진 장면 = L1·L3 — 보이지 않는 L2는 그리지 않음, L3는 숨긴 뒤 다시 짓기 전): 넷 모두 L1만', async () => {
    const h = setup();
    const { l1, l3 } = await three(h);
    const r = await four(h, [l1, l3], l1);
    console.log(`695 ⑭ ① ${JSON.stringify(r)}`);
    expect(r).toEqual({ all: [l1], selectall: [l1], qselect: [l1], similar: [l1] });
  });

  it('② 장면이 아직 없을 때: 넷 모두 L1만', async () => {
    const h = setup();
    const { l1 } = await three(h);
    const r = await four(h, null, l1);
    console.log(`695 ⑭ ② ${JSON.stringify(r)}`);
    expect(r).toEqual({ all: [l1], selectall: [l1], qselect: [l1], similar: [l1] });
  });
});

describe('695차: 가드(전과 같음)', () => {
  it('③ SELECTSIMILAR는 지금 공간(모형)만 — 종이 공간의 선은 고르지 않음(682차 그대로)', async () => {
    const h = setup();
    const m1 = await drawLine(h, '0,0', '10,0');
    const m2 = await drawLine(h, '0,5', '10,5');
    const lay = h.doc.layouts.find((l) => l.name === 'Layout1')!;
    const p = { ...structuredClone(h.doc.entityIndex.get(m2)!), handle: h.st.session.newHandle(), owner: lay.blockRecord } as Entity;
    h.doc.blocks.get(PAPER_SPACE)!.entities.push(p);
    h.doc.entityIndex.set(p.handle, p);
    const r = await withScene(h, [m1, m2], () => similar(h, m1));
    console.log(`695 ⑭ ③ ${JSON.stringify({ r, paper: p.handle })}`);
    expect(r).toEqual([m1, m2].sort());
  });

  it('④ 보통 선 둘만(장면 = 문서): 넷이 같음', async () => {
    const h = setup();
    const m1 = await drawLine(h, '0,0', '10,0');
    const m2 = await drawLine(h, '0,5', '10,5');
    const both = [m1, m2].sort();
    const r = await four(h, [m1, m2], m1);
    console.log(`695 ⑭ ④ ${JSON.stringify(r)}`);
    expect(r).toEqual({ all: both, selectall: both, qselect: both, similar: both });
  });
});
