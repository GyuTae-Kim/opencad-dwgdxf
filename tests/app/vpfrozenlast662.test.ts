// @vitest-environment jsdom
/**
 * 662차: 사용자 결정 12-10 「오토캐드와 같은 방향으로」 — 657차 결정 거리 ⑦·⑨.
 * ⑦ 배치 뷰포트 안 모형 공간(MSPACE)에서 그 뷰포트에 동결한 도면층(VPLAYER — VP 동결)의 객체는 그 뷰포트에서 보이지 않는데, 마지막(L)이
 *   「보이는」을 도면층 표의 끔·동결(650차 `DocState.shown`)로만 세어 그 객체를 골랐다(ERASE 「L」이 보이지 않는 선을 말없이 지움).
 *   AutoCAD SELECT 「Last: Selects the most recently created visible object.」, AutoLISP ssget 「L」 「Last visible object added to the
 *   database.」 — 보이는 = 지금 뷰포트에서 보이는 것(VP 동결 = 안 보임). 셈은 `DocState.shown` 한 곳이라 ssget 「L」도 같다.
 *   `entlast`는 도움말대로 그대로(보이지 않아도 됨). 모형 탭·종이 공간은 VP 동결이 없어 그대로.
 * ⑨ 리스프가 명령의 객체 하나 물음(FILLET 등)에 다른 공간(지금 공간이 아닌 모형·배치)의 객체 이름을 넣으면 받았다 — 652차 선택 세트
 *   거르기(`DocState.inSpace`)와 같은 셈으로 거른다(AutoCAD 원칙 — 지금 공간 밖 객체는 쓸 때 거름; 알림은 이미 있는 「객체가 없습니다」).
 * - 틀림(고침): ① VP 동결한 뷰포트 안의 SELECT·ERASE 「L」 ② 같은 뷰포트의 (ssget "L") ⑥ 모형에서 종이 선 이름을 FILLET 물음에
 * - 같음(가드): ③ 동결 안 한 다른 뷰포트의 L ④ 모형 탭의 L ⑤ 종이 공간의 L ⑦ 같은 공간 객체 이름의 FILLET ⑧ entlast
 * - 세는 길: 650차 picklast650(진짜 App·편집 관리자 잇기·도면층 선), 660차 lockrest660(`toLayout`·MVIEW·MSPACE·VPLAYER 현재(C)),
 *   652차 lispcmdspace652(리스프 표시 글 기다림). 다른 뷰포트로 옮기기는 앱 길 `App.enterViewport`(MSPACE·두 번 누름이 쓰는 것)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Layer, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerDrawCommands } from '../../src/app/draw';
import { bindCommitHooks } from '../../src/app/hooks';
import { setCurrentLayer } from '../../src/app/layers';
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
  // `App.addDocument`와 같은 잇기 — 편집 관리자(확정 뒤 만든 객체를 마지막(L) 단서에 쌓음) + 확정 고리(650차 꼴)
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

/**
 * 진짜 `App.setSpace`로 공간을 바꿈 — 가짜 엔진이라 범위만 든 장면을 잠깐 두고 바꾼 뒤 지움(652차 lispcmdspace652 꼴 — 시험 준비).
 * 장면을 남기면 편집 관리자(`edits.attach`)가 확정마다 그 가짜 장면을 고치려다 던진다(셈 밖)
 */
async function switchTo(h: RealApp, space: string): Promise<void> {
  const st = h.st;
  const added = [MODEL_SPACE, tableKey(space), tableKey(st.displaySpace)].filter((k, i, a) => !st.scenes.has(k) && a.indexOf(k) === i);
  for (const k of added) st.scenes.set(k, { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  await h.app.setSpace(space);
  await settle();
  for (const k of added) st.scenes.delete(k);
  expect(st.space, '공간 바꿈(시험 전제)').toBe(tableKey(space));
}

/** 첫 배치로 옮김 */
async function toLayout(h: RealApp): Promise<string> {
  const lay = h.st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).sort((x, y) => x.tabOrder - y.tabOrder)[0];
  expect(lay, '배치(시험 전제)').toBeTruthy();
  await switchTo(h, lay!.blockName);
  expect(h.st.onLayout, '배치로 옮김(시험 전제)').toBe(true);
  return tableKey(lay!.blockName);
}

/** 모형 탭으로(뷰포트 밖) */
async function toModel(h: RealApp): Promise<void> {
  await switchTo(h, MODEL_SPACE);
  expect(h.st.msVp, '뷰포트 밖(시험 전제)').toBeNull();
}

interface VpCase {
  key: string;
  frozenVp: string;
  otherVp: string;
  m1: string;
  x1: string;
}

/** 배치에 뷰포트 둘 — MSPACE로 들어간 뷰포트(frozenVp)에만 도면층 X를 VP 동결(진짜 VPLAYER 현재(C))한 뒤 그 뷰포트 안에서 선 둘(0 도면층 m1 → X 도면층 x1) */
async function vpSetup(h: RealApp): Promise<VpCase> {
  makeLayer(h, 'X');
  const key = await toLayout(h);
  const st = h.st;
  // 뷰포트는 확정으로 더함(시험 준비 — vplayername632의 뷰포트 꼴; 가짜 엔진은 배치 장면이 없어 MVIEW가 뷰포트를 만들지 않음):
  // 종이 공간 뷰포트(id 1 — 없을 때만)와 뷰포트 둘(id 2·3)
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
  return { key, frozenVp, otherVp, m1, x1 };
}

/** 리스프 표시 글(「R662-」 뒤 글자) 또는 객체 오류 글 */
const SAID = /R662-[0-9A-Za-z]+|객체가 없습니다/;

/** 리스프 식을 명령행에 치고, 표시 글이 명령행에 나올 때까지(마감 안) 기다린 뒤 그 글 */
async function lisp(h: RealApp, expr: string): Promise<string> {
  const n = h.out().length;
  h.app.submitInput(expr);
  await vi.waitFor(() => expect(h.out().slice(n).join('\n'), '리스프 끝남').toMatch(SAID), { timeout: 3000, interval: 10 });
  await settle();
  return SAID.exec(h.out().slice(n).join('\n'))![0];
}

/** 객체 이름 식의 핸들을 「R662-핸들」로 — 되비친 친 글(`"R662-"` 뒤 따옴표)과 갈림 */
const handleOf = (what: string) => `(strcat "R662-" (cdr (assoc 5 (entget ${what}))))`;

/** 객체의 모양(반응자·확장 사전처럼 참조가 붙이는 칸은 셈 밖) */
const geom = (h: RealApp, hd: string): string => JSON.stringify(h.doc.entityIndex.get(hd) ?? null, (k, v) => (/reactor|xdict/i.test(k) ? undefined : v));

describe('662차 ⑦: 뷰포트 안(MSPACE)의 마지막(L)은 그 뷰포트에서 보이는 객체만 — VP 동결한 도면층 객체는 고르지 않음', () => {
  it('① VP 동결한 뷰포트 안: SELECT·ERASE 「L」은 X 선이 아니라 그 앞의 보이는 선', async () => {
    const h = setup();
    const v = await vpSetup(h);
    await feed(h, 'SELECT', ['L', '']);
    const sel = [...h.app.lastSelection];
    await feed(h, 'ERASE', ['L', '']);
    const r = { sel, model: lines(h, MODEL_SPACE), m1: v.m1, x1: v.x1 };
    console.log(`662 ① ${JSON.stringify(r)}`);
    expect(r.sel, 'SELECT 「L」 = 그 뷰포트에서 보이는 마지막 선').toEqual([v.m1]);
    expect(r.model, 'VP 동결한 X 선은 그대로·보이는 마지막 선이 지워짐').toEqual([v.x1]);
  });

  it('② 같은 뷰포트의 (ssget "L")도 보이는 마지막 선 — ⑧ entlast는 그대로 X 선', async () => {
    const h = setup();
    const v = await vpSetup(h);
    const last = await lisp(h, handleOf('(ssname (ssget "L") 0)'));
    const ent = await lisp(h, handleOf('(entlast)'));
    const r = { last, ent, m1: v.m1, x1: v.x1 };
    console.log(`662 ② ${JSON.stringify(r)}`);
    expect(r.last, '(ssget "L") = 그 뷰포트에서 보이는 마지막 선').toBe(`R662-${v.m1}`);
    expect(r.ent, '⑧ entlast는 보이지 않아도 됨(도움말 — 그대로)').toBe(`R662-${v.x1}`);
  });
});

describe('662차 ⑦: 대조 — 동결 안 한 뷰포트·모형 탭·종이 공간의 L은 그대로', () => {
  it('③ 동결 안 한 다른 뷰포트 안: ERASE 「L」은 X 선을 지움', async () => {
    const h = setup();
    const v = await vpSetup(h);
    expect(h.app.enterViewport(h.st, h.doc.entityIndex.get(v.otherVp) as ViewportEntity), '다른 뷰포트로(시험 전제)').toBe(true);
    await settle();
    expect(h.st.msVp?.handle).toBe(v.otherVp);
    await feed(h, 'ERASE', ['L', '']);
    expect(lines(h, MODEL_SPACE)).toEqual([v.m1]);
  });

  it('④ 모형 탭: ERASE 「L」은 X 선을 지움(VP 동결은 배치 뷰포트에만)', async () => {
    const h = setup();
    const v = await vpSetup(h);
    await toModel(h);
    await feed(h, 'ERASE', ['L', '']);
    expect(lines(h, MODEL_SPACE)).toEqual([v.m1]);
  });

  it('⑤ 종이 공간(PSPACE): X 도면층의 종이 선을 ERASE 「L」이 지움(모형 선은 그대로)', async () => {
    const h = setup();
    const v = await vpSetup(h);
    await feed(h, 'PSPACE', []);
    expect(h.st.msVp, '종이 공간(시험 전제)').toBeNull();
    const p1 = await lineOn(h, v.key, 'X', '0,120', '10,120');
    await feed(h, 'ERASE', ['L', '']);
    expect(lines(h, v.key), '종이 선이 지워짐').not.toContain(p1);
    expect(lines(h, MODEL_SPACE), '모형 선은 그대로').toEqual([v.m1, v.x1]);
  });
});

describe('662차 ⑨: 리스프가 객체 하나 물음에 넣는 객체 이름은 지금 공간의 것만', () => {
  it('⑥ 모형에서 종이 선 이름을 FILLET 물음에 넣으면 받지 않음(종이 선·모형 선 그대로)', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, '0,0', '10,0');
    const key = await toLayout(h);
    const p1 = await drawLine(h, key, '12,2', '12,10');
    await toModel(h);
    const before = { m1: geom(h, m1), p1: geom(h, p1) };
    const said = await lisp(h, `(progn (command "FILLET" (handent "${p1}") (handent "${m1}")) (strcat "R662" "-OK"))`);
    const pending = !!h.app.pendingInput;
    if (pending) h.app.cancel();
    await settle();
    const r = { said, pending, m1Same: geom(h, m1) === before.m1, p1Same: geom(h, p1) === before.p1, model: lines(h, MODEL_SPACE), paper: lines(h, key) };
    console.log(`662 ⑥ ${JSON.stringify(r)}`);
    expect(r.said, '다른 공간 객체 이름 — 객체 오류(이미 있는 글)').toBe('객체가 없습니다');
    expect(r.p1Same, '종이 선 그대로').toBe(true);
    expect(r.m1Same, '모형 선 그대로').toBe(true);
    expect(r.model).toEqual([m1]);
    expect(r.paper).toEqual([p1]);
  });

  it('⑦ 같은 공간(모형) 선 이름 둘은 FILLET이 그대로 받음(대조)', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, '0,0', '10,0');
    const m2 = await drawLine(h, MODEL_SPACE, '12,2', '12,10');
    const before = { m1: geom(h, m1), m2: geom(h, m2) };
    const said = await lisp(h, `(progn (command "FILLET" (handent "${m1}") (handent "${m2}")) (strcat "R662" "-OK"))`);
    const r = { said, m1Same: geom(h, m1) === before.m1, m2Same: geom(h, m2) === before.m2 };
    console.log(`662 ⑦ ${JSON.stringify(r)}`);
    expect(r.said).toBe('R662-OK');
    expect(r.m1Same, '모깎기로 선이 바뀜').toBe(false);
    expect(r.m2Same, '모깎기로 선이 바뀜').toBe(false);
  });
});
