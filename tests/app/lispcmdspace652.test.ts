// @vitest-environment jsdom
/**
 * 652차: 리스프 `command`가 객체 선택 물음에 선택 세트·객체 이름을 넣을 때 핸들이 도면에 있는지만 보고 지금 공간인지는 보지 않았다 —
 * 그래서 배치에서 `(command "ERASE" (ssget "X") "")`를 부르면 모형 객체까지 고르고 지웠다(모형에서 부르면 배치 객체까지).
 * AutoLISP `ssget` 도움말 Remarks: 「Selection sets can contain objects from both paper and model space, but when the selection set is
 * used in an operation, ssget filters out objects from the space not currently in effect.」 — 세트가 두 공간을 담는 것은 맞고(「X」·「A」
 * 결과는 그대로), 명령에 쓸 때 지금 공간이 아닌 객체를 뺀다. 그래서 거르는 자리는 리스프가 객체 선택에 핸들을 넣는 한 곳
 * (`lisp-host` 객체 선택 갈래 → `DocState.inSpace` — 649~651차 객체 선택 P·L과 같은 셈).
 * - 틀림(고침): ① 배치에서 「X」 세트로 ERASE하면 모형 선도 지움 ② 「A」 세트도 같음 ③ 모형에서 「X」 세트로 ERASE하면 종이 선도 지움
 *   ④ 배치에서 모형 선의 객체 이름(handent)으로 ERASE하면 모형 선을 지움
 * - 같음(가드): ⑤ 배치에서 종이 선의 객체 이름으로 ERASE하면 그 선만 지움 ⑥ 모형에서 모형 선만 든 「X」 세트는 모두 지움
 * - 세는 길: 651차 lispssget651(진짜 App·편집 관리자 잇기·`toLayout`) + 리스프 연결 `registerLispCommands`(진짜 입력 고리) + 진짜 ERASE
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerDrawCommands } from '../../src/app/draw';
import { bindCommitHooks } from '../../src/app/hooks';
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
  // `App.addDocument`와 같은 잇기 — 편집 관리자 + 확정 고리(651차 꼴)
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

/** 리스프 식을 명령행에 치고, 식이 돌려준 표시 글(「R652-」로 시작)이 명령행에 나올 때까지(마감 안) 기다린 뒤 그 글 */
async function lisp(h: RealApp, expr: string): Promise<string> {
  const n = h.out().length;
  h.app.submitInput(expr);
  await vi.waitFor(() => expect(h.out().slice(n).join('\n'), '리스프 끝남').toMatch(/R652-[A-Z]+/), { timeout: 3000, interval: 10 });
  await settle();
  return /R652-[A-Z]+/.exec(h.out().slice(n).join('\n'))![0];
}

/** 객체 선택 물음에 `what`(선택 세트·객체 이름 식)을 넣어 ERASE — 표시 글은 strcat으로 이어 만든다(되비친 친 글과 갈리게) */
const eraseWith = (what: string) => `(progn (command "ERASE" ${what} "") (strcat "R652" "-OK"))`;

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

/** 진짜 `App.setSpace`로 공간을 바꿈 — 가짜 엔진이라 범위만 든 장면을 잠깐 두고 바꾼 뒤 지움(649·651차 꼴 — 시험 준비) */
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

const LINES_X = `(ssget "X" '((0 . "LINE")))`;
const LINES_A = `(ssget "A" '((0 . "LINE")))`;

describe('652차: 리스프 command의 객체 선택은 지금 공간의 객체만 넣음', () => {
  it('① 배치에서 (command "ERASE" (ssget "X") "")는 모형 선을 지우지 않음', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, 0);
    const key = await toLayout(h);
    const p1 = await drawLine(h, key, 5);
    const said = await lisp(h, eraseWith(LINES_X));
    const r = { said, model: lines(h, MODEL_SPACE), paper: lines(h, key), m1, p1 };
    console.log(`652 ① ${JSON.stringify(r)}`);
    expect(r.said).toBe('R652-OK');
    expect(r.model, '보이지 않는 모형 선은 그대로').toEqual([m1]);
    expect(r.paper, '종이 선은 지워짐').toEqual([]);
  });

  it('② 배치에서 (command "ERASE" (ssget "A") "")도 모형 선을 지우지 않음', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, 0);
    const key = await toLayout(h);
    const p1 = await drawLine(h, key, 5);
    const said = await lisp(h, eraseWith(LINES_A));
    const r = { said, model: lines(h, MODEL_SPACE), paper: lines(h, key), m1, p1 };
    console.log(`652 ② ${JSON.stringify(r)}`);
    expect(r.said).toBe('R652-OK');
    expect(r.model, '보이지 않는 모형 선은 그대로').toEqual([m1]);
    expect(r.paper, '종이 선은 지워짐').toEqual([]);
  });

  it('③ 모형에서 (command "ERASE" (ssget "X") "")는 종이 선을 지우지 않고 모형 선만 지움(⑥ 대조 함께)', async () => {
    const h = setup();
    const key = await toLayout(h);
    const p1 = await drawLine(h, key, 5);
    await switchTo(h, MODEL_SPACE);
    const m1 = await drawLine(h, MODEL_SPACE, 0);
    const m2 = await drawLine(h, MODEL_SPACE, 10);
    const said = await lisp(h, eraseWith(LINES_X));
    const r = { said, model: lines(h, MODEL_SPACE), paper: lines(h, key), m1, m2, p1 };
    console.log(`652 ③ ${JSON.stringify(r)}`);
    expect(r.said).toBe('R652-OK');
    expect(r.model, '⑥ 지금 공간(모형)의 선은 모두 지워짐').toEqual([]);
    expect(r.paper, '보이지 않는 종이 선은 그대로').toEqual([p1]);
  });

  it('④ 배치에서 모형 선의 객체 이름으로 ERASE하면 모형 선은 그대로', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, 0);
    const key = await toLayout(h);
    const p1 = await drawLine(h, key, 5);
    const said = await lisp(h, eraseWith(`(handent "${m1}")`));
    const r = { said, model: lines(h, MODEL_SPACE), paper: lines(h, key), m1, p1 };
    console.log(`652 ④ ${JSON.stringify(r)}`);
    expect(r.said).toBe('R652-OK');
    expect(r.model, '다른 공간의 객체 이름은 빠짐').toEqual([m1]);
    expect(r.paper, '종이 선은 그대로').toEqual([p1]);
  });
});

describe('652차: 지금 공간의 객체 이름은 그대로 넣음(대조)', () => {
  it('⑤ 배치에서 종이 선의 객체 이름으로 ERASE하면 그 선만 지움', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, 0);
    const key = await toLayout(h);
    const p1 = await drawLine(h, key, 5);
    const p2 = await drawLine(h, key, 10);
    const said = await lisp(h, eraseWith(`(handent "${p1}")`));
    expect(said).toBe('R652-OK');
    expect(lines(h, MODEL_SPACE)).toEqual([m1]);
    expect(lines(h, key)).toEqual([p2]);
  });
});
