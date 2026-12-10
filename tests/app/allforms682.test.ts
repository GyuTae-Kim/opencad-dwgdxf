// @vitest-environment jsdom
/**
 * 682차: 658차 다음 후보 ⓐ·681차 다음 후보 ⓐ — 객체 선택 「ALL」 말고 다른 「모두」 꼴 고르기 길이 끈·동결·잠긴·VP 동결 도면층 객체를
 * 어떻게 다루는지. 658차가 ALL을 AutoCAD SELECT 「All: Selects all objects in either model space or the current layout, except those
 * objects on frozen or on locked layers.」대로(끈 도면층 객체는 고름), 681차가 MSPACE 중 그 뷰포트 VP 동결까지 맞췄다(`DocState.allPick`).
 * - QSELECT 「전체 도면」(도움말 「Applies the filtering criteria to the entire drawing …」)·SELECTSIMILAR(「All objects in the current
 *   drawing that have the same properties …」)·SELECTALL(Ctrl+A·AI_SELALL — 「모두 선택」)은 도움말에 도면층 상태 문장이 없다 → AutoCAD 원칙
 *   — 문장 없음: 같은 「모두」 꼴이니 ALL 규칙(`allPick` 한 곳). 전에는 QSELECT·SELECTSIMILAR(`util2-ui.ts` `spaceHandles`)·SELECTALL이
 *   끈 도면층 객체를 빼고 잠긴 도면층 객체를 받았으며 VP 동결을 보지 않았다.
 * - FILTER는 「적용」 뒤 객체 선택 물음(도움말 「The current filter is used on the objects you select.」)이라 ALL 규칙을 이미 지남 — 가드.
 * - 리스프 `(ssget "X")` = 「Entire database.」 — 끔·동결·VP 동결 도면층 객체도 받음 — 가드.
 * - 세는 길: 681차 vpfrozenall681(`vpSetup` — 진짜 VPLAYER 현재(C)·`typeAll` 꼴 가짜 장면)·658차 selall658(`fourLayers`)·
 *   544차 similarcolor544(SELECTSIMILARMODE 저장 열쇠)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Layer, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { bindCommitHooks } from '../../src/app/hooks';
import { patchLayers, setCurrentLayer } from '../../src/app/layers';
import { registerLispCommands } from '../../src/app/lisp';
import { registerModifyCommands } from '../../src/app/modify';
import { layoutViewports } from '../../src/app/scene';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { registerViewportCommands } from '../../src/app/vpcmds';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

/** SELECTSIMILARMODE 저장 열쇠(544차 꼴) — 시험은 0(객체 종류만 같으면 비슷함)으로 둬 도면층이 다른 선도 견준다 */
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
  registerViewportCommands(h.app);
  registerLispCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  // `App.addDocument`와 같은 잇기 — 편집 관리자 + 확정 고리(650·662·681차 꼴)
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  return h;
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
  expect(h.app.pendingInput, `${cmd} 끝남`).toBeFalsy();
}

/** 그 공간(블록 키)의 선 핸들(만든 차례) */
const lines = (h: RealApp, key: string): string[] => (h.doc.blocks.get(key)?.entities ?? []).filter((e) => e.type === 'LINE').map((e) => e.handle);

/** 지금 공간에 LINE 명령으로 선 하나(a → b)를 긋고 그 핸들 — 선은 `key` 블록에 듦 */
async function drawLine(h: RealApp, key: string, a: string, b: string): Promise<string> {
  const before = new Set(lines(h, key));
  await feed(h, 'LINE', [a, b, '']);
  const added = lines(h, key).filter((x) => !before.has(x));
  expect(added, 'LINE 하나(시험 전제)').toHaveLength(1);
  return added[0]!;
}

/** 도면층을 만듦(0 도면층을 본뜸 — 확정 한 번, 시험 준비) */
function makeLayer(h: RealApp, name: string): void {
  const base = h.doc.layers.get('0')!;
  const layer: Layer = { ...structuredClone(base), name, handle: h.st.session.newHandle() };
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: tableKey(name), before: null, after: layer }] });
}

/** 그 도면층을 현재 도면층으로 둔 채 LINE 하나 — 그 뒤 현재 도면층은 0으로 되돌림 */
async function lineOn(h: RealApp, key: string, name: string, a: string, b: string): Promise<string> {
  expect(setCurrentLayer(h.app, name), '현재 도면층(시험 전제)').toBe(true);
  const x = await drawLine(h, key, a, b);
  expect(h.doc.entityIndex.get(x)?.layer, '그 도면층의 선(시험 전제)').toBe(name);
  expect(setCurrentLayer(h.app, '0'), '현재 도면층 0(시험 전제)').toBe(true);
  return x;
}

interface Four {
  /** 보통 도면층 0 */
  m0: string;
  /** 끈 도면층 OFF */
  o1: string;
  /** 동결한 도면층 FRZ */
  f1: string;
  /** 잠근 도면층 LCK */
  k1: string;
}

/** 모형 탭에서 보통·끔·동결·잠금 도면층에 선 하나씩(앱 길 LAYOFF·LAYFRZ·LAYLCK로 바꿈 — 658차 꼴) */
async function fourLayers(h: RealApp): Promise<Four> {
  const m0 = await drawLine(h, MODEL_SPACE, '0,0', '10,0');
  for (const n of ['OFF', 'FRZ', 'LCK']) makeLayer(h, n);
  const o1 = await lineOn(h, MODEL_SPACE, 'OFF', '0,5', '10,5');
  const f1 = await lineOn(h, MODEL_SPACE, 'FRZ', '0,10', '10,10');
  const k1 = await lineOn(h, MODEL_SPACE, 'LCK', '0,15', '10,15');
  expect(patchLayers(h.app, 'LAYOFF', [['OFF', { off: true }]]), '끔(시험 전제)').toBe(1);
  expect(patchLayers(h.app, 'LAYFRZ', [['FRZ', { frozen: true }]]), '동결(시험 전제)').toBe(1);
  expect(patchLayers(h.app, 'LAYLCK', [['LCK', { locked: true }]]), '잠금(시험 전제)').toBe(1);
  expect(h.st.layers.get(tableKey('OFF'))?.on, '그리기 상태 끔(시험 전제)').toBe(false);
  expect(h.st.layers.get(tableKey('FRZ'))?.frozen, '그리기 상태 동결(시험 전제)').toBe(true);
  expect(h.doc.layers.get(tableKey('LCK'))?.locked, '문서 도면층 잠금(시험 전제)').toBe(true);
  expect(h.st.space, '모형 탭(시험 전제)').toBe(MODEL_SPACE);
  return { m0, o1, f1, k1 };
}

/** 진짜 `App.setSpace`로 공간을 바꿈 — 가짜 엔진이라 범위만 든 장면을 잠깐 두고 바꾼 뒤 지움(662·681차 꼴 — 시험 준비) */
async function switchTo(h: RealApp, space: string): Promise<void> {
  const st = h.st;
  const added = [MODEL_SPACE, tableKey(space), tableKey(st.displaySpace)].filter((k, i, a) => !st.scenes.has(k) && a.indexOf(k) === i);
  for (const k of added) st.scenes.set(k, { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  await h.app.setSpace(space);
  await settle();
  for (const k of added) st.scenes.delete(k);
  expect(st.space, '공간 바꿈(시험 전제)').toBe(tableKey(space));
}

interface VpCase {
  key: string;
  frozenVp: string;
  otherVp: string;
  m1: string;
  x1: string;
}

/** 배치에 뷰포트 둘 — MSPACE로 들어간 뷰포트(frozenVp)에만 도면층 X를 VP 동결(진짜 VPLAYER 현재(C))한 뒤 그 뷰포트 안에서 선 둘(0 도면층 m1 → X 도면층 x1) — 681차 `vpSetup` 꼴 */
async function vpSetup(h: RealApp): Promise<VpCase> {
  makeLayer(h, 'X');
  const st = h.st;
  const lay = st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).sort((x, y) => x.tabOrder - y.tabOrder)[0];
  expect(lay, '배치(시험 전제)').toBeTruthy();
  await switchTo(h, lay!.blockName);
  const key = tableKey(lay!.blockName);
  const vp = (id: number, cx: number): ViewportEntity => ({
    ...entityDefaults(),
    type: 'VIEWPORT',
    handle: st.session.newHandle(),
    owner: st.doc.blocks.get(key)!.recordHandle,
    paperSpace: true,
    center: { x: cx, y: id === 1 ? 148.5 : 100, z: 0 },
    width: id === 1 ? 420 : 100,
    height: id === 1 ? 297 : 60,
    status: id === 1 ? 1 : 2,
    id,
    viewCenter: { x: 0, y: 0 },
    snapBase: { x: 0, y: 0 },
    snapSpacing: { x: 10, y: 10 },
    gridSpacing: { x: 10, y: 10 },
    viewDirection: { x: 0, y: 0, z: 1 },
    viewTarget: { x: 0, y: 0, z: 0 },
    lensLength: 50,
    frontClip: 0,
    backClip: 0,
    viewHeight: id === 1 ? 297 : 60,
    snapAngle: 0,
    twistAngle: 0,
    circleSides: 1000,
    flags: 32864,
    frozenLayers: [],
    renderMode: 0,
    ucsPerViewport: true,
  });
  const hasPaperVp = st.doc.blocks.get(key)!.entities.some((e) => e.type === 'VIEWPORT' && (e as ViewportEntity).id === 1);
  const adds = [...(hasPaperVp ? [] : [vp(1, 210)]), vp(2, 130), vp(3, 290)];
  st.session.commit({ label: 'TEST', ops: adds.map((entity) => ({ kind: 'add' as const, block: key, entity })) });
  const vps = layoutViewports(st.doc, st.layoutFor(st.displaySpace)!);
  expect(vps.length, '배치의 뷰포트 둘(시험 전제)').toBe(2);
  await feed(h, 'MSPACE', []);
  const frozenVp = st.msVp?.handle ?? '';
  expect(frozenVp, '뷰포트 안(시험 전제)').not.toBe('');
  const otherVp = vps.find((v) => v.handle !== frozenVp)!.handle;
  await feed(h, 'VPLAYER', ['F', 'X', 'C', '']);
  const fz = (hd: string) => (st.doc.entityIndex.get(hd) as ViewportEntity).frozenLayers.map(tableKey);
  expect(fz(frozenVp), '그 뷰포트에 X를 VP 동결(시험 전제)').toEqual([tableKey('X')]);
  expect(fz(otherVp), '다른 뷰포트는 동결 없음(시험 전제)').toEqual([]);
  expect(st.layers.get(tableKey('X'))?.frozen ?? false, '도면층 표는 동결 아님(시험 전제)').toBe(false);
  const m1 = await drawLine(h, MODEL_SPACE, '0,0', '10,0');
  const x1 = await lineOn(h, MODEL_SPACE, 'X', '0,5', '10,5');
  expect(st.msVp?.handle, '그 뷰포트 안 그대로(시험 전제)').toBe(frozenVp);
  expect(st.space, 'MSPACE 중 지금 공간 = 모형(시험 전제)').toBe(MODEL_SPACE);
  return { key, frozenVp, otherVp, m1, x1 };
}

/** 그 뷰포트로 들어감(앱 길 `App.enterViewport` — MSPACE·두 번 누름이 쓰는 것) */
async function enter(h: RealApp, vpHandle: string): Promise<void> {
  expect(h.app.enterViewport(h.st, h.doc.entityIndex.get(vpHandle) as ViewportEntity), '뷰포트로(시험 전제)').toBe(true);
  await settle();
  expect(h.st.msVp?.handle, '그 뷰포트 안(시험 전제)').toBe(vpHandle);
}

/** 명령행에 새로 나온 글 가운데 `re`에 맞는 줄이 나올 때까지(마감 안) 기다림 */
async function waitOut(h: RealApp, from: number, re: RegExp): Promise<void> {
  await vi.waitFor(() => expect(h.out().slice(from).join('\n'), '명령 끝남').toMatch(re), { timeout: 3000, interval: 10 });
  await settle();
}

/** 지금 공간의 선들을 담은 가짜 장면을 `fn` 동안만 둔다(가짜 엔진이라 장면이 없음 — 658·681차 `typeAll` 꼴, 시험 준비) */
async function withScene(h: RealApp, fn: () => Promise<void>): Promise<void> {
  const st = h.st;
  const key = st.space;
  expect(st.scenes.has(key), '가짜 엔진 — 장면 없음(시험 전제)').toBe(false);
  st.scenes.set(key, { entities: lines(h, key).map((handle) => ({ handle })), bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  try {
    await fn();
  } finally {
    st.scenes.delete(key);
  }
}

/** 지금 고른 핸들(정렬) */
const picked = (h: RealApp): string[] => [...h.st.selection].sort();

/** 글이 `label`인 단추(마지막 것) */
const button = (label: string): HTMLButtonElement | undefined => [...document.querySelectorAll('button')].filter((b) => b.textContent === label).at(-1);

/** 진짜 QSELECT: 연산자 「모두 선택」(all)으로 「확인」 — 고른 것이 있으면 적용 위치는 「현재 선택」, 없으면 「전체 도면(지금 공간)」(명령 기본값) */
async function qselect(h: RealApp): Promise<string[]> {
  const n = h.out().length;
  void h.app.run('QSELECT');
  await settle();
  const op = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'wild'));
  expect(op, 'QSELECT 연산자 칸(시험 전제)').toBeTruthy();
  op!.value = 'all';
  const ok = button('확인');
  expect(ok, 'QSELECT 확인 단추(시험 전제)').toBeTruthy();
  ok!.click();
  await waitOut(h, n, /항목이 선택되었습니다|조건에 맞는 객체가 없습니다/);
  return picked(h);
}

/** 진짜 SELECTSIMILAR: SELECTSIMILARMODE 0(종류만)으로 `ref`를 미리 고른 채(pickfirst) 부름 */
async function similar(h: RealApp, ref: string): Promise<string[]> {
  localStorage.setItem(MODE_KEY, '0');
  h.app.setSelection([ref], 'replace');
  expect(picked(h), '본보기 하나 고름(시험 전제)').toEqual([ref]);
  const n = h.out().length;
  void h.app.run('SELECTSIMILAR');
  await waitOut(h, n, /개를 찾음/);
  return picked(h);
}

/** 진짜 SELECTALL(Ctrl+A·AI_SELALL·「모두 선택」) — 치는 동안만 가짜 장면 */
async function selectAllCmd(h: RealApp): Promise<string[]> {
  h.app.clearSelection();
  await withScene(h, async () => {
    const n = h.out().length;
    void h.app.run('SELECTALL');
    await waitOut(h, n, /개를 선택했습니다/);
  });
  return picked(h);
}

/** 진짜 FILTER: 「리스트에 추가(L)」(객체 = 선 — 대화 상자 기본값) → 「적용(A)」 → 객체 선택 물음에 「ALL」 → Enter */
async function filterAll(h: RealApp): Promise<string[]> {
  h.app.clearSelection();
  const n = h.out().length;
  void h.app.run('FILTER');
  await settle();
  const add = button('리스트에 추가(L)');
  expect(add, 'FILTER 리스트에 추가 단추(시험 전제)').toBeTruthy();
  add!.click();
  const apply = button('적용(A)');
  expect(apply, 'FILTER 적용 단추(시험 전제)').toBeTruthy();
  apply!.click();
  await settle();
  expect(h.app.pendingInput, 'FILTER 객체 선택 물음(시험 전제)').toBeTruthy();
  await withScene(h, () => send(h, 'ALL'));
  await send(h, '');
  await waitOut(h, n, /필터링된 선택 종료함/);
  return picked(h);
}

/** 리스프 식을 명령행에 치고, 식이 돌려준 표시 글(「R682-」로 시작)이 명령행에 나올 때까지(마감 안) 기다린 뒤 그 글(681차 꼴) */
async function lisp(h: RealApp, expr: string): Promise<string> {
  const n = h.out().length;
  h.app.submitInput(expr);
  await vi.waitFor(() => expect(h.out().slice(n).join('\n'), '리스프 끝남').toMatch(/R682-[A-Z0-9]+/), { timeout: 3000, interval: 10 });
  await settle();
  return /R682-[A-Z0-9]+/.exec(h.out().slice(n).join('\n'))![0];
}

const COUNT_X = `(strcat "R682" "-N" (itoa (sslength (ssget "X" '((0 . "LINE"))))))`;

describe('682차: 「모두」 꼴 고르기(QSELECT 전체 도면·SELECTSIMILAR·SELECTALL)는 ALL과 같은 도면층 규칙(끈 도면층 고름·동결·잠금 뺌)', () => {
  it('① QSELECT 「전체 도면」은 끈 도면층 선을 고르고 동결·잠긴 도면층 선은 뺌', async () => {
    const h = setup();
    const f = await fourLayers(h);
    const r = await qselect(h);
    console.log(`682 ① ${JSON.stringify({ r, ...f })}`);
    expect(r, '보통·끔(ALL 규칙)').toEqual([f.m0, f.o1].sort());
  });

  it('② SELECTSIMILAR는 끈 도면층 선을 고르고 동결·잠긴 도면층 선은 뺌', async () => {
    const h = setup();
    const f = await fourLayers(h);
    const r = await similar(h, f.m0);
    console.log(`682 ② ${JSON.stringify({ r, ...f })}`);
    expect(r, '보통·끔(ALL 규칙)').toEqual([f.m0, f.o1].sort());
  });

  it('③ SELECTALL(Ctrl+A)은 끈 도면층 선을 고르고 동결·잠긴 도면층 선은 뺌', async () => {
    const h = setup();
    const f = await fourLayers(h);
    const r = await selectAllCmd(h);
    console.log(`682 ③ ${JSON.stringify({ r, ...f })}`);
    expect(r, '보통·끔(ALL 규칙)').toEqual([f.m0, f.o1].sort());
  });
});

describe('682차: 배치 뷰포트 안(MSPACE)의 「모두」 꼴은 그 뷰포트에 VP 동결한 도면층의 모형 객체를 뺌(681차 ALL과 같음)', () => {
  it('④ QSELECT 「전체 도면」', async () => {
    const h = setup();
    const v = await vpSetup(h);
    const r = await qselect(h);
    console.log(`682 ④ ${JSON.stringify({ r, m1: v.m1, x1: v.x1 })}`);
    expect(r, '그 뷰포트에서 보이는 선').toEqual([v.m1]);
  });

  it('⑤ SELECTSIMILAR', async () => {
    const h = setup();
    const v = await vpSetup(h);
    const r = await similar(h, v.m1);
    console.log(`682 ⑤ ${JSON.stringify({ r, m1: v.m1, x1: v.x1 })}`);
    expect(r, '그 뷰포트에서 보이는 선').toEqual([v.m1]);
  });

  it('⑥ SELECTALL', async () => {
    const h = setup();
    const v = await vpSetup(h);
    const r = await selectAllCmd(h);
    console.log(`682 ⑥ ${JSON.stringify({ r, m1: v.m1, x1: v.x1 })}`);
    expect(r, '그 뷰포트에서 보이는 선').toEqual([v.m1]);
  });
});

describe('682차: 대조(가드) — FILTER·(ssget "X")·QSELECT 「현재 선택」·동결 안 한 뷰포트는 그대로', () => {
  it('⑦ FILTER(적용 뒤 「ALL」)는 객체 선택 「ALL」 규칙 그대로(658차)', async () => {
    const h = setup();
    const f = await fourLayers(h);
    const r = await filterAll(h);
    console.log(`682 ⑦ ${JSON.stringify({ r, ...f })}`);
    expect(r, '보통·끔').toEqual([f.m0, f.o1].sort());
  });

  it('⑧ (ssget "X")는 끔·동결·잠금 도면층 선까지 모두 받음(「Entire database.」)', async () => {
    const h = setup();
    await fourLayers(h);
    expect(await lisp(h, COUNT_X)).toBe('R682-N4');
  });

  it('⑨ MSPACE 중 (ssget "X")는 VP 동결 도면층 선도 받음', async () => {
    const h = setup();
    await vpSetup(h);
    expect(await lisp(h, COUNT_X)).toBe('R682-N2');
  });

  it('⑩ QSELECT 「현재 선택」은 「모두」 꼴이 아님 — 고른 잠긴 도면층 선도 그 범위 그대로', async () => {
    const h = setup();
    const f = await fourLayers(h);
    h.app.setSelection([f.m0, f.k1], 'replace');
    expect(picked(h), '둘 고름(시험 전제)').toEqual([f.m0, f.k1].sort());
    expect(await qselect(h)).toEqual([f.m0, f.k1].sort());
  });

  it('⑪ 동결 안 한 다른 뷰포트 안: QSELECT·SELECTSIMILAR·SELECTALL은 두 선을 고름', async () => {
    const h = setup();
    const v = await vpSetup(h);
    await enter(h, v.otherVp);
    const both = [v.m1, v.x1].sort();
    expect(await qselect(h), 'QSELECT').toEqual(both);
    expect(await similar(h, v.m1), 'SELECTSIMILAR').toEqual(both);
    expect(await selectAllCmd(h), 'SELECTALL').toEqual(both);
  });
});
