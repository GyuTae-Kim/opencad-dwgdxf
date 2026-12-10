// @vitest-environment jsdom
/**
 * 658차: 객체 선택 「ALL」과 리스프 `(ssget "A")`의 도면층 규칙을 AutoCAD와 같게(사용자 결정 12-10 「오토캐드와 같은 방향으로」).
 * AutoCAD SELECT(Command) 도움말: 「All: Selects all objects in either model space or the current layout, except those objects on frozen or
 * on locked layers.」 — 끈 도면층 객체는 고르고, 동결·잠긴 도면층 객체는 뺀다. 전에는 650차 `shown`(끔·동결 뺌, 잠금 받음)을 써 반대였다.
 * AutoLISP ssget 도움말: 「A」 = 「All objects are selected.」, 「X」 = 「Entire database.」(끔·동결 도면층까지 받는다고 따로 적힘),
 * 「:L」 = 「Allows for the selection of unlocked layers only.」 — 잠금을 빼는 꼴이 따로 있으니 「A」만이면 잠긴 도면층 객체도 받고,
 * 「X」만 동결까지 받으니 「A」는 동결 도면층만 뺀다(리드 판단). 전에는 「A」가 「X」와 같아 동결한 도면층 객체까지 받았다.
 * - 틀림(고침): ① ERASE 「ALL」이 끈 도면층 선을 남김 ② SELECT 「ALL」이 잠긴 도면층 선을 고르고 끈 도면층 선을 빼먹음
 *   ③ `(command "ERASE" (ssget "A") "")`가 동결한 도면층 선을 지움 ④ `(ssget "A")`가 동결한 도면층 선까지 담음
 * - 세는 길: 650차 picklast650(진짜 App·도면층 만들기·`patchLayers`) + 652차 lispcmdspace652(리스프 연결·진짜 ERASE).
 *   ALL은 지금 공간의 장면 객체를 훑는데 가짜 엔진이라 장면이 없다 — 「ALL」을 치는 동안만 지금 공간 선들을 담은 가짜 장면을 둔다
 *   (649차 `switchTo`의 가짜 장면 꼴 — 시험 준비). 리스프 「A」는 문서를 훑어 장면이 필요 없다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Layer } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerDrawCommands } from '../../src/app/draw';
import { bindCommitHooks } from '../../src/app/hooks';
import { patchLayers, setCurrentLayer } from '../../src/app/layers';
import { registerLispCommands } from '../../src/app/lisp';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

function setup(): RealApp {
  const h = makeApp();
  registerDrawCommands(h.app);
  registerUtil2SelectCommands(h.app);
  registerLispCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  // `App.addDocument`와 같은 잇기 — 편집 관리자 + 확정 고리(650·652차 꼴)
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

/** 모형 공간의 선 핸들(만든 차례) */
const lines = (h: RealApp): string[] => (h.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => e.type === 'LINE').map((e) => e.handle);

/** LINE 명령으로 선 하나(0,y → 10,y)를 긋고 그 핸들 */
async function drawLine(h: RealApp, y: number): Promise<string> {
  const before = new Set(lines(h));
  await feed(h, 'LINE', [`0,${y}`, `10,${y}`, '']);
  const added = lines(h).filter((x) => !before.has(x));
  expect(added, 'LINE 하나(시험 전제)').toHaveLength(1);
  return added[0]!;
}

/** 도면층을 만들고(0 도면층을 본뜸) 그것을 현재 도면층으로 둔 채 LINE 하나 — 그 뒤 현재 도면층은 0으로 되돌림(650차 꼴) */
async function lineOnLayer(h: RealApp, name: string, y: number): Promise<string> {
  const base = h.doc.layers.get('0')!;
  const layer: Layer = { ...structuredClone(base), name, handle: h.st.session.newHandle() };
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: tableKey(name), before: null, after: layer }] });
  expect(setCurrentLayer(h.app, name), '현재 도면층(시험 전제)').toBe(true);
  const x = await drawLine(h, y);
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

/** 보통·끔·동결·잠금 도면층에 선 하나씩(앱 길 LAYOFF·LAYFRZ·LAYLCK로 바꿈) */
async function fourLayers(h: RealApp): Promise<Four> {
  const m0 = await drawLine(h, 0);
  const o1 = await lineOnLayer(h, 'OFF', 5);
  const f1 = await lineOnLayer(h, 'FRZ', 10);
  const k1 = await lineOnLayer(h, 'LCK', 15);
  expect(patchLayers(h.app, 'LAYOFF', [['OFF', { off: true }]]), '끔(시험 전제)').toBe(1);
  expect(patchLayers(h.app, 'LAYFRZ', [['FRZ', { frozen: true }]]), '동결(시험 전제)').toBe(1);
  expect(patchLayers(h.app, 'LAYLCK', [['LCK', { locked: true }]]), '잠금(시험 전제)').toBe(1);
  expect(h.st.layers.get(tableKey('OFF'))?.on, '그리기 상태 끔(시험 전제)').toBe(false);
  expect(h.st.layers.get(tableKey('FRZ'))?.frozen, '그리기 상태 동결(시험 전제)').toBe(true);
  expect(h.doc.layers.get(tableKey('LCK'))?.locked, '문서 도면층 잠금(시험 전제)').toBe(true);
  return { m0, o1, f1, k1 };
}

/** 객체 선택 물음에 「ALL」을 친다 — 치는 동안만 지금 공간의 선들을 담은 가짜 장면을 둔다(가짜 엔진이라 장면이 없음 — 시험 준비) */
async function typeAll(h: RealApp): Promise<void> {
  const st = h.st;
  const key = st.space;
  expect(st.scenes.has(key), '가짜 엔진 — 장면 없음(시험 전제)').toBe(false);
  st.scenes.set(key, { entities: lines(h).map((handle) => ({ handle })), bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  try {
    await send(h, 'ALL');
  } finally {
    st.scenes.delete(key);
  }
}

/** 리스프 식을 명령행에 치고, 식이 돌려준 표시 글(「R658-」로 시작)이 명령행에 나올 때까지(마감 안) 기다린 뒤 그 글(652차 꼴) */
async function lisp(h: RealApp, expr: string): Promise<string> {
  const n = h.out().length;
  h.app.submitInput(expr);
  await vi.waitFor(() => expect(h.out().slice(n).join('\n'), '리스프 끝남').toMatch(/R658-[A-Z0-9]+/), { timeout: 3000, interval: 10 });
  await settle();
  return /R658-[A-Z0-9]+/.exec(h.out().slice(n).join('\n'))![0];
}

const LINES_A = `(ssget "A" '((0 . "LINE")))`;

describe('658차: 객체 선택 「ALL」 — 끈 도면층 객체는 고르고 동결·잠긴 도면층 객체는 뺌(AutoCAD SELECT 「All」)', () => {
  it('① ERASE 「ALL」은 보통·끈 도면층 선을 지우고 동결·잠긴 도면층 선은 남김', async () => {
    const h = setup();
    const f = await fourLayers(h);
    void h.app.run('ERASE');
    await settle();
    await typeAll(h);
    await send(h, '');
    expect(h.app.pendingInput, 'ERASE 끝남').toBeFalsy();
    const r = { model: lines(h), ...f };
    console.log(`658 ① ${JSON.stringify(r)}`);
    expect(r.model, '동결·잠긴 도면층 선만 남음').toEqual([f.f1, f.k1]);
  });

  it('② SELECT 「ALL」은 보통·끈 도면층 선을 고르고 잠긴·동결한 도면층 선은 고르지 않음', async () => {
    const h = setup();
    const f = await fourLayers(h);
    void h.app.run('SELECT');
    await settle();
    await typeAll(h);
    await send(h, '');
    expect(h.app.pendingInput, 'SELECT 끝남').toBeFalsy();
    const r = { picked: [...h.app.lastSelection].sort(), ...f };
    console.log(`658 ② ${JSON.stringify(r)}`);
    expect(r.picked, '보통·끈 도면층 선').toEqual([f.m0, f.o1].sort());
  });
});

describe('658차: 리스프 (ssget "A") — 동결한 도면층 객체만 뺌(「:L」이 따로 있어 잠긴 도면층은 받음)', () => {
  it('③ (command "ERASE" (ssget "A") "")는 동결한 도면층 선을 남김 — 잠긴 도면층 선은 세트에 들어도 ERASE의 잠금 거르기가 뺌', async () => {
    const h = setup();
    const f = await fourLayers(h);
    const said = await lisp(h, `(progn (command "ERASE" ${LINES_A} "") (strcat "R658" "-OK"))`);
    const r = { said, model: lines(h), ...f };
    console.log(`658 ③ ${JSON.stringify(r)}`);
    expect(r.said).toBe('R658-OK');
    expect(r.model, '동결 도면층 선(세트 밖)·잠긴 도면층 선(ERASE가 뺌)만 남음').toEqual([f.f1, f.k1]);
  });

  it('④ (ssget "A")는 보통·끈·잠긴 도면층 선 셋을 담음(동결 도면층 선만 빠짐)', async () => {
    const h = setup();
    await fourLayers(h);
    const said = await lisp(h, `(strcat "R658" "-N" (itoa (sslength ${LINES_A})))`);
    console.log(`658 ④ ${said}`);
    expect(said).toBe('R658-N3');
  });
});
