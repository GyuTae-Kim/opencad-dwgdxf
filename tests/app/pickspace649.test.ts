// @vitest-environment jsdom
/**
 * 649차: 공간(모형·배치)을 바꾼 뒤 객체 선택 물음의 이전(P)·마지막(L) — 고르기 단서(648차 `App.pickMemoOf` — 문서마다)를 지금 도면의
 * 객체 색인으로만 걸러, 모형에서 남긴 단서가 배치(종이 공간)에서도 그대로 골라졌다. 그래서 배치에서 「P」가 보이지 않는 모형 객체를 지우고,
 * 「L」이 종이 공간에서 마지막에 만든 객체 대신 모형 객체를 골랐다.
 * AutoCAD SELECT(Command) 도움말: 이전 — 「The Previous selection set is ignored if you switch spaces.」(선택 세트마다 모형·종이 공간을 기억),
 * 마지막 — 가장 최근에 만든 보이는 객체, 지금 공간(모형 또는 종이)에 있어야 함.
 * - 틀림(고침): ① 모형에서 고른 뒤 배치의 ERASE 「P」가 모형 선을 지움 ② 배치 선 → 모형 선 뒤 배치의 ERASE 「L」이 모형 선을 지움
 * - 같음(가드): ③ 고른 공간(모형)으로 돌아오면 「P」를 받음 ④ 배치에 갔다 돌아온 모형의 「L」.
 * - 세는 길: 648차 pickdocs648(진짜 App·편집 관리자 잇기) + 646차 lockedit646 `toLayout`(가짜 엔진이라 배치 장면 자리에 모형 장면 — 시험 준비).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerDrawCommands } from '../../src/app/draw';
import { bindCommitHooks } from '../../src/app/hooks';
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
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  // `App.addDocument`와 같은 잇기 — 편집 관리자(확정 뒤 만든 객체를 마지막(L) 단서에 쌓는 곳) + 확정 고리(648차 시험 준비)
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

/** 지금 공간에 LINE 명령으로 선 하나(0,y → 10,y)를 긋고 그 핸들 */
async function drawLine(h: RealApp, key: string, y: number): Promise<string> {
  const before = new Set(lines(h, key));
  await feed(h, 'LINE', [`0,${y}`, `10,${y}`, '']);
  const added = lines(h, key).filter((x) => !before.has(x));
  expect(added, 'LINE 하나(시험 전제)').toHaveLength(1);
  return added[0]!;
}

/**
 * 진짜 `App.setSpace`로 공간을 바꿈 — 가짜 엔진은 장면을 짓지 않으므로 `ensureScene`이 지나가게 범위만 든 장면을 잠깐 두고(646차 lockedit646
 * toLayout 꼴) 바꾼 뒤 지움: 그 가짜 장면이 남으면 확정 고리·고르기 겹그림이 그 장면을 그리려다 오류를 냄(648차 시험처럼 장면 없는 문서로 — 시험 준비, 셈 밖)
 */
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

/** 모형으로 돌아옴 */
async function toModel(h: RealApp): Promise<void> {
  await switchTo(h, MODEL_SPACE);
}

describe('649차: 공간을 바꾼 뒤 이전(P)·마지막(L)은 지금 공간의 객체만', () => {
  it('① P: 모형에서 고른 뒤 배치의 ERASE 「P」는 모형 선을 고르지 않음', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, 0);
    h.app.setSelection([m1]);
    await feed(h, 'SELECT', []);
    const key = await toLayout(h);
    await feed(h, 'ERASE', ['P', '']);
    const r = { model: lines(h, MODEL_SPACE), paper: lines(h, key), m1 };
    console.log(`649 ① ${JSON.stringify(r)}`);
    expect(r.model, '보이지 않는 모형 선은 그대로').toEqual([m1]);
  });

  it('② L: 배치 선 → 모형 선 뒤 배치의 ERASE 「L」은 배치 선을 지움(모형 선 그대로)', async () => {
    const h = setup();
    const key = await toLayout(h);
    const p1 = await drawLine(h, key, 0);
    await toModel(h);
    const m1 = await drawLine(h, MODEL_SPACE, 5);
    await toLayout(h);
    await feed(h, 'ERASE', ['L', '']);
    const r = { model: lines(h, MODEL_SPACE), paper: lines(h, key), p1, m1 };
    console.log(`649 ② ${JSON.stringify(r)}`);
    expect(r.model, '모형 선은 그대로').toEqual([m1]);
    expect(r.paper, '종이 공간에서 마지막에 만든 선이 지워짐').toEqual([]);
  });
});

describe('649차: 고른·만든 공간 안의 이전(P)·마지막(L)은 그대로(대조)', () => {
  it('③ P: 모형에서 고르고 배치에 갔다가 모형으로 돌아오면 ERASE 「P」가 그 선을 지움', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, 0);
    const m2 = await drawLine(h, MODEL_SPACE, 5);
    h.app.setSelection([m1]);
    await feed(h, 'SELECT', []);
    await toLayout(h);
    await toModel(h);
    await feed(h, 'ERASE', ['P', '']);
    expect(lines(h, MODEL_SPACE)).toEqual([m2]);
  });

  it('④ L: 모형 선 둘 → 배치에 갔다가 모형으로 돌아와 ERASE 「L」은 둘째', async () => {
    const h = setup();
    const m1 = await drawLine(h, MODEL_SPACE, 0);
    await drawLine(h, MODEL_SPACE, 5);
    await toLayout(h);
    await toModel(h);
    await feed(h, 'ERASE', ['L', '']);
    expect(lines(h, MODEL_SPACE)).toEqual([m1]);
  });
});
