// @vitest-environment jsdom
/**
 * 651차: 리스프 `(ssget "P")`·`(ssget "L")`이 649·650차 객체 선택 규칙(지금 공간·보이는 객체)을 거치지 않았다 — 「P」는 이전 선택을
 * 객체 색인으로만 걸러 배치에서 모형 객체를 받았고, 「L」은 `entlast`(핸들이 가장 큰 맨 위 객체)를 그대로 받아 끈·동결 도면층의 객체나
 * 다른 공간의 객체를 받았다. 그래서 배치에서 부른 리스프가 보이지 않는 객체를 지울 수 있었다.
 * AutoLISP `ssget` 도움말: P 「Previous selection set is selected.」, L 「Last visible object added to the database.」, 공통 「Selection sets
 * can contain objects from both paper and model space, but when the selection set is used in an operation, ssget filters out objects from
 * the space not currently in effect」. `entlast` 도움말: 「To be selected, the entity need not be on the screen or on a thawed layer.」(거르지 않음)
 * - 틀림(고침): ① 모형에서 고른 뒤 배치의 「P」가 모형 선을 받음 ② 끈 도면층 ③ 동결한 도면층의 마지막 선을 「L」이 받음 ④ 배치 선 → 모형 선 뒤
 *   배치의 「L」이 모형 선을 받음
 * - 같음(가드): ⑤ `entlast`는 동결한 도면층의 마지막 선 그대로 ⑥ 고른 공간 안의 「P」는 그 선을 받음
 * - 세는 길: 649차 pickspace649·650차 picklast650(진짜 App·편집 관리자 잇기·`toLayout`) + 리스프 연결 `registerLispCommands`(진짜 입력 고리)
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
  // `App.addDocument`와 같은 잇기 — 편집 관리자(확정 뒤 만든 객체를 마지막(L) 단서에 쌓고 그리기 도면층 상태를 맞추는 곳) + 확정 고리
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

/** 리스프 식을 명령행에 치고, 식이 돌려준 표시 글(「R651-」로 시작)이 명령행에 나올 때까지(마감 안) 기다린 뒤 그 글 */
async function lisp(h: RealApp, expr: string): Promise<string> {
  const n = h.out().length;
  h.app.submitInput(expr);
  await vi.waitFor(() => expect(h.out().slice(n).join('\n'), '리스프 끝남').toMatch(/R651-[A-Z]+/), { timeout: 3000, interval: 10 });
  await settle();
  return /R651-[A-Z]+/.exec(h.out().slice(n).join('\n'))![0];
}

/**
 * 선택 세트의 첫 객체를 지우고 「R651-DEL」, 세트가 없으면(nil) 「R651-NIL」 — 표시 글은 strcat으로 이어 만든다(명령행에 되비친 친 글에
 * 같은 글자가 있으면 그것을 결과로 잘못 읽음)
 */
const eraseFirst = (how: string) => `(if (setq ss (ssget "${how}")) (progn (entdel (ssname ss 0)) (strcat "R651" "-DEL")) (strcat "R651" "-NIL"))`;

/** 그 공간(블록 키)의 선 핸들(만든 차례) */
const lines = (h: RealApp, key: string): string[] => (h.doc.blocks.get(key)?.entities ?? []).filter((e) => e.type === 'LINE').map((e) => e.handle);

/** 지금 공간에 LINE 명령으로 선 하나(0,y → 10,y)를 긋고 그 핸들 */
async function drawLine(h: RealApp, key: string, y: number): Promise<string> {
  const before = new Set(lines(h, key));
  await feed(h, 'LINE', [`0,${y}`, `10,${y}`, '']);
  const added = lines(h, key).filter((x) => !before.has(x));
  expect(added, 'LINE 하나(시험 전제)').toHaveLength(1);
  return added[0]!;
}

/** 도면층을 만들고(0 도면층을 본뜸) 그것을 현재 도면층으로 둔 채 모형에 LINE 하나 — 그 뒤 현재 도면층은 0으로 되돌림(650차 꼴) */
async function lineOnLayer(h: RealApp, name: string, y: number): Promise<string> {
  const base = h.doc.layers.get('0')!;
  const layer: Layer = { ...structuredClone(base), name, handle: h.st.session.newHandle() };
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: tableKey(name), before: null, after: layer }] });
  expect(setCurrentLayer(h.app, name), '현재 도면층(시험 전제)').toBe(true);
  const x = await drawLine(h, MODEL_SPACE, y);
  expect(h.doc.entityIndex.get(x)?.layer, '그 도면층의 선(시험 전제)').toBe(name);
  expect(setCurrentLayer(h.app, '0'), '현재 도면층 0(시험 전제)').toBe(true);
  return x;
}

/** 진짜 `App.setSpace`로 공간을 바꿈 — 가짜 엔진이라 범위만 든 장면을 잠깐 두고 바꾼 뒤 지움(649차 pickspace649 꼴 — 시험 준비) */
async function switchTo(h: RealApp, space: string): Promise<void> {
  const st = h.st;
  const key = tableKey(space);
  const added = [MODEL_SPACE, key].filter((k) => !st.scenes.has(k));
  for (const k of added) st.scenes.set(k, { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  await h.app.setSpace(space);
  await settle();
  for (const k of added) st.scenes.delete(k);
  expect(st.space, '공간 바꿈(시험 전제)').toBe(key);
}

/** 첫 배치로 옮김 */
async function toLayout(h: RealApp): Promise<string> {
  const lay = h.st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).sort((x, y) => x.tabOrder - y.tabOrder)[0];
  expect(lay, '배치(시험 전제)').toBeTruthy();
  await switchTo(h, lay!.blockName);
  return tableKey(lay!.blockName);
}

describe('651차: 리스프 ssget 「P」·「L」은 지금 공간의 객체만(「L」은 보이는 객체만)', () => {
  it('① P: 모형에서 고른 뒤 배치의 (ssget "P")는 모형 선을 받지 않음', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, 0);
    h.app.setSelection([m1]);
    await feed(h, 'SELECT', []);
    expect(h.app.lastSelection, '이전 선택(시험 전제)').toEqual([m1]);
    const key = await toLayout(h);
    const said = await lisp(h, eraseFirst('P'));
    const r = { said, model: lines(h, MODEL_SPACE), paper: lines(h, key), m1 };
    console.log(`651 ① ${JSON.stringify(r)}`);
    expect(r.said, '배치에서는 이전 선택 없음(nil)').toBe('R651-NIL');
    expect(r.model, '보이지 않는 모형 선은 그대로').toEqual([m1]);
  });

  it('② L 끔: (ssget "L")은 끈 도면층의 마지막 선이 아니라 그 앞의 보이는 선을 받음', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, 0);
    const x1 = await lineOnLayer(h, 'X', 5);
    expect(patchLayers(h.app, 'LAYOFF', [['X', { off: true }]]), '끔(시험 전제)').toBe(1);
    const said = await lisp(h, eraseFirst('L'));
    const r = { said, model: lines(h, MODEL_SPACE), m1, x1 };
    console.log(`651 ② ${JSON.stringify(r)}`);
    expect(r.model, '끈 도면층의 선은 그대로·보이는 마지막 선이 지워짐').toEqual([x1]);
  });

  it('③ L 동결: (ssget "L")은 동결한 도면층의 마지막 선이 아니라 그 앞의 보이는 선을 받음', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, 0);
    const x1 = await lineOnLayer(h, 'X', 5);
    expect(patchLayers(h.app, 'LAYFRZ', [['X', { frozen: true }]]), '동결(시험 전제)').toBe(1);
    const said = await lisp(h, eraseFirst('L'));
    const r = { said, model: lines(h, MODEL_SPACE), m1, x1 };
    console.log(`651 ③ ${JSON.stringify(r)}`);
    expect(r.model, '동결한 도면층의 선은 그대로·보이는 마지막 선이 지워짐').toEqual([x1]);
  });

  it('④ L 공간: 배치 선 → 모형 선 뒤 배치의 (ssget "L")은 배치 선을 받음(모형 선 그대로)', async () => {
    const h = setup();
    const key = await toLayout(h);
    const p1 = await drawLine(h, key, 0);
    await switchTo(h, MODEL_SPACE);
    const m1 = await drawLine(h, MODEL_SPACE, 5);
    await toLayout(h);
    const said = await lisp(h, eraseFirst('L'));
    const r = { said, model: lines(h, MODEL_SPACE), paper: lines(h, key), p1, m1 };
    console.log(`651 ④ ${JSON.stringify(r)}`);
    expect(r.model, '모형 선은 그대로').toEqual([m1]);
    expect(r.paper, '종이 공간에서 마지막에 만든 선이 지워짐').toEqual([]);
  });
});

describe('651차: entlast·고른 공간 안의 「P」는 그대로(대조)', () => {
  it('⑤ (entlast)는 동결한 도면층의 마지막 선도 받음(도움말 — 녹은 도면층이 아니어도 됨)', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, 0);
    await lineOnLayer(h, 'X', 5);
    expect(patchLayers(h.app, 'LAYFRZ', [['X', { frozen: true }]]), '동결(시험 전제)').toBe(1);
    const said = await lisp(h, '(progn (entdel (entlast)) (strcat "R651" "-DEL"))');
    expect(said).toBe('R651-DEL');
    expect(lines(h, MODEL_SPACE)).toEqual([m1]);
  });

  it('⑥ P: 모형에서 고르고 모형에서 부른 (ssget "P")는 그 선을 받음', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, 0);
    const m2 = await drawLine(h, MODEL_SPACE, 5);
    h.app.setSelection([m1]);
    await feed(h, 'SELECT', []);
    const said = await lisp(h, eraseFirst('P'));
    expect(said).toBe('R651-DEL');
    expect(lines(h, MODEL_SPACE)).toEqual([m2]);
  });
});
