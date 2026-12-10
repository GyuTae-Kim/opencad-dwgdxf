// @vitest-environment jsdom
/**
 * 681차: 662차 다음 후보 ⓐ — 배치 뷰포트 안(MSPACE)에서 객체 선택 「ALL」·리스프 `(ssget "A")`가 그 뷰포트에 VP 동결한 도면층의 객체를
 * 고르는지. AutoCAD SELECT 「All: Selects all objects in either model space or the current layout, except those objects on frozen or on
 * locked layers.」, VPLAYER Freeze 「Freezes a layer or set of layers in one or more viewports.」·「Objects on frozen layers are not
 * displayed, regenerated, or plotted.」 — 도움말이 VP 동결도 같은 「frozen」으로 부르고 그 뷰포트에서 도면층 표 동결과 같은 결과를 적는다.
 * 662차 원칙(보이는 객체 = 그 뷰포트에서 보이는 것)과 같은 쪽이라, MSPACE 중이면 그 뷰포트 VP 동결 도면층의 모형 객체도 「frozen」으로 뺀다
 * (`DocState.thawed` — `allPick`도 지남; 뷰포트 찾기는 `msViewportEntity` 한 곳). 종이 공간 객체는 VP 동결과 상관없이 보이니 그대로.
 * - 틀림 후보: ① MSPACE ERASE 「ALL」 ② SELECT 「ALL」 ③ `(ssget "A")` 수·`(command "ERASE" (ssget "A") "")`
 * - 대조(가드): ④ 동결 안 한 다른 뷰포트 ⑤ 모형 탭 ⑥ 종이 공간 ⑦ MSPACE 중 (ssget "A")의 종이 공간 X 선 ⑧ 도면층 표 동결
 * - 세는 길: 662차 vpfrozenlast662(`vpSetup` — 진짜 VPLAYER 현재(C))·658차 selall658(`typeAll` — 「ALL」 치는 동안만 가짜 장면)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Layer, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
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

afterEach(() => document.body.replaceChildren());

function setup(): RealApp {
  const h = makeApp();
  registerDrawCommands(h.app);
  registerModifyCommands(h.app);
  registerUtil2SelectCommands(h.app);
  registerViewportCommands(h.app);
  registerLispCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  // `App.addDocument`와 같은 잇기 — 편집 관리자 + 확정 고리(650·662차 꼴)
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

/** 진짜 `App.setSpace`로 공간을 바꿈 — 가짜 엔진이라 범위만 든 장면을 잠깐 두고 바꾼 뒤 지움(662차 꼴 — 시험 준비) */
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

/** 배치에 뷰포트 둘 — MSPACE로 들어간 뷰포트(frozenVp)에만 도면층 X를 VP 동결(진짜 VPLAYER 현재(C))한 뒤 그 뷰포트 안에서 선 둘(0 도면층 m1 → X 도면층 x1) — 662차 `vpSetup` 꼴 */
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

/** 객체 선택 물음에 「ALL」을 친다 — 치는 동안만 지금 공간의 선들을 담은 가짜 장면을 둔다(가짜 엔진이라 장면이 없음 — 658차 꼴) */
async function typeAll(h: RealApp): Promise<void> {
  const st = h.st;
  const key = st.space;
  expect(st.scenes.has(key), '가짜 엔진 — 장면 없음(시험 전제)').toBe(false);
  st.scenes.set(key, { entities: lines(h, key).map((handle) => ({ handle })), bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  try {
    await send(h, 'ALL');
  } finally {
    st.scenes.delete(key);
  }
}

/** SELECT 「ALL」로 고른 핸들(정렬) */
async function selectAll(h: RealApp): Promise<string[]> {
  void h.app.run('SELECT');
  await settle();
  await typeAll(h);
  await send(h, '');
  expect(h.app.pendingInput, 'SELECT 끝남').toBeFalsy();
  return [...h.app.lastSelection].sort();
}

/** ERASE 「ALL」 */
async function eraseAll(h: RealApp): Promise<void> {
  void h.app.run('ERASE');
  await settle();
  await typeAll(h);
  await send(h, '');
  expect(h.app.pendingInput, 'ERASE 끝남').toBeFalsy();
}

/** 리스프 식을 명령행에 치고, 식이 돌려준 표시 글(「R681-」로 시작)이 명령행에 나올 때까지(마감 안) 기다린 뒤 그 글(658차 꼴) */
async function lisp(h: RealApp, expr: string): Promise<string> {
  const n = h.out().length;
  h.app.submitInput(expr);
  await vi.waitFor(() => expect(h.out().slice(n).join('\n'), '리스프 끝남').toMatch(/R681-[A-Z0-9]+/), { timeout: 3000, interval: 10 });
  await settle();
  return /R681-[A-Z0-9]+/.exec(h.out().slice(n).join('\n'))![0];
}

const LINES_A = `(ssget "A" '((0 . "LINE")))`;

describe('681차: VP 동결한 뷰포트 안(MSPACE)의 「ALL」·(ssget "A")는 그 뷰포트에서 동결한 도면층의 모형 객체를 뺌', () => {
  it('① ERASE 「ALL」은 보이는 선만 지우고 VP 동결 도면층 선은 남김', async () => {
    const h = setup();
    const v = await vpSetup(h);
    await eraseAll(h);
    const r = { model: lines(h, MODEL_SPACE), m1: v.m1, x1: v.x1 };
    console.log(`681 ① ${JSON.stringify(r)}`);
    expect(r.model, 'VP 동결한 X 선만 남음').toEqual([v.x1]);
  });

  it('② SELECT 「ALL」은 보이는 선만 고름', async () => {
    const h = setup();
    const v = await vpSetup(h);
    const picked = await selectAll(h);
    console.log(`681 ② ${JSON.stringify({ picked, m1: v.m1, x1: v.x1 })}`);
    expect(picked, '그 뷰포트에서 보이는 선').toEqual([v.m1]);
  });

  it('③ (ssget "A")는 VP 동결 도면층 선을 담지 않고, (command "ERASE" (ssget "A") "")는 그 선을 남김', async () => {
    const h = setup();
    const v = await vpSetup(h);
    const n = await lisp(h, `(strcat "R681" "-N" (itoa (sslength ${LINES_A})))`);
    const said = await lisp(h, `(progn (command "ERASE" ${LINES_A} "") (strcat "R681" "-OK"))`);
    const r = { n, said, model: lines(h, MODEL_SPACE), m1: v.m1, x1: v.x1 };
    console.log(`681 ③ ${JSON.stringify(r)}`);
    expect(r.n, '보이는 선 하나').toBe('R681-N1');
    expect(r.said).toBe('R681-OK');
    expect(r.model, 'VP 동결한 X 선만 남음').toEqual([v.x1]);
  });
});

describe('681차: 대조 — 동결 안 한 뷰포트·모형 탭·종이 공간·종이 객체·도면층 표 동결은 그대로', () => {
  it('④ 동결 안 한 다른 뷰포트 안: SELECT 「ALL」은 두 선을 고름', async () => {
    const h = setup();
    const v = await vpSetup(h);
    await enter(h, v.otherVp);
    expect(await selectAll(h)).toEqual([v.m1, v.x1].sort());
  });

  it('⑤ 모형 탭: ERASE 「ALL」은 두 선을 지움(VP 동결은 배치 뷰포트에만)', async () => {
    const h = setup();
    await vpSetup(h);
    await switchTo(h, MODEL_SPACE);
    expect(h.st.msVp, '뷰포트 밖(시험 전제)').toBeNull();
    await eraseAll(h);
    expect(lines(h, MODEL_SPACE)).toEqual([]);
  });

  it('⑥ 종이 공간(PSPACE): SELECT 「ALL」은 X 도면층의 종이 선을 고름', async () => {
    const h = setup();
    const v = await vpSetup(h);
    await feed(h, 'PSPACE', []);
    expect(h.st.msVp, '종이 공간(시험 전제)').toBeNull();
    const p1 = await lineOn(h, v.key, 'X', '0,120', '10,120');
    expect(await selectAll(h)).toEqual([p1]);
  });

  it('⑦ MSPACE 중 (ssget "A")는 X 도면층의 종이 선을 그대로 담음(VP 동결은 그 뷰포트가 보이는 모형 객체에만)', async () => {
    const h = setup();
    const v = await vpSetup(h);
    await feed(h, 'PSPACE', []);
    const p1 = await lineOn(h, v.key, 'X', '0,120', '10,120');
    await enter(h, v.frozenVp);
    const said = await lisp(h, `(if (ssmemb (handent "${p1}") ${LINES_A}) (strcat "R681" "-IN") (strcat "R681" "-OUT"))`);
    console.log(`681 ⑦ ${JSON.stringify({ said, p1 })}`);
    expect(said, '종이 공간의 X 선은 세트에 듦(쓸 때 공간 거르기는 652차 그대로)').toBe('R681-IN');
  });

  it('⑧ 도면층 표에서 동결한 도면층 선은 MSPACE 「ALL」에서도 빠짐(658차 그대로)', async () => {
    const h = setup();
    const v = await vpSetup(h);
    makeLayer(h, 'F');
    const f1 = await lineOn(h, MODEL_SPACE, 'F', '0,10', '10,10');
    expect(patchLayers(h.app, 'LAYFRZ', [['F', { frozen: true }]]), '동결(시험 전제)').toBe(1);
    expect(h.st.msVp?.handle, '그 뷰포트 안 그대로(시험 전제)').toBe(v.frozenVp);
    const picked = await selectAll(h);
    console.log(`681 ⑧ ${JSON.stringify({ picked, m1: v.m1, x1: v.x1, f1 })}`);
    expect(picked, '도면층 표 동결 선은 빠짐').not.toContain(f1);
    expect(picked, '보이는 선은 고름').toContain(v.m1);
  });
});
