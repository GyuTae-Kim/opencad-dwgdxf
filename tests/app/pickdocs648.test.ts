// @vitest-environment jsdom
/**
 * 648차: 문서를 넘는 고르기 단서 — 객체 선택 물음의 이전(P)·마지막(L)이 App 하나에 둔 핸들 목록(`lastSelection`·`lastCreated`)을
 * 지금 도면의 객체 색인으로만 걸러, 도면 A에서 남긴 핸들 글이 도면 B의 같은 핸들 객체(전혀 다른 객체)를 골랐다
 * (STEP 469·470차 꼴 — 한 길이 채운 App 기억을 다른 문서가 읽음). 핸들은 도면마다 따로 매기므로 새 도면 둘은 같은 핸들 글로 시작한다.
 * AutoCAD SELECT: 이전(P) = 가장 최근 선택 세트, 마지막(L) = 가장 최근에 만든 보이는 객체 — 모두 그 도면의 객체.
 * - 틀림(고침): ① A에서 고른 뒤 B의 ERASE 「P」가 B의 같은 핸들 선을 지움 ② B에 선 둘, A에 선 하나를 만든 뒤 B의 ERASE 「L」이
 *   B의 마지막 선 대신 A 선과 같은 핸들의 B 첫 선을 지움 — 이제 고르기 단서를 문서마다(`App.pickMemoOf`).
 * - 같음(가드): A로 돌아와 P(A의 직전 선택 그대로)·같은 도면 안 L·P.
 * - 세는 길: 638차 mvsetupdocs638의 두 문서 틀(새 DocState를 `docs`에 넣고 `activate`) + 634차 undoredo634의 명령 등록.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerDrawCommands } from '../../src/app/draw';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

interface Two {
  h: RealApp;
  /** 처음 연 도면(A) */
  a: DocState;
  /** 새로 연 도면(B — A와 같은 핸들 글로 시작) */
  b: DocState;
}

function setup(): Two {
  const h = makeApp();
  registerDrawCommands(h.app);
  registerUtil2SelectCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  // 문서마다 `App.addDocument`와 같은 잇기 — 편집 관리자(`edits.attach` — 확정 뒤 만든 객체를 쌓는 곳) + 확정 고리.
  // makeApp의 빈 세션은 편집 관리자를 잇지 않아 마지막(L)이 늘 비었다(시험 준비)
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  const doc2 = createNewDocument('metric');
  const b = new DocState(2, doc2, 'b648.dwg', 0, 0);
  h.app.edits.attach(b);
  bindCommitHooks(h.app, b);
  h.app.docs.push(b);
  return { h, a: h.st, b };
}

/** 그 도면을 활성으로(문서 탭을 고른 것과 같은 `activate`) */
async function use(t: Two, st: DocState): Promise<void> {
  t.h.app.activate(st);
  await settle();
  expect(t.h.app.active, '활성 도면(시험 전제)').toBe(st);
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
const lines = (st: DocState): string[] => (st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => e.type === 'LINE').map((e) => e.handle);

/** 지금 도면에 LINE 명령으로 선 하나(0,y → 10,y)를 긋고 그 핸들 */
async function drawLine(t: Two, st: DocState, y: number): Promise<string> {
  const before = new Set(lines(st));
  await feed(t.h, 'LINE', [`0,${y}`, `10,${y}`, '']);
  const added = lines(st).filter((x) => !before.has(x));
  expect(added, 'LINE 하나(시험 전제)').toHaveLength(1);
  return added[0]!;
}

describe('648차: 이전(P)·마지막(L)이 다른 도면의 핸들로 이 도면 객체를 고르지 않음', () => {
  it('① P: A에서 고른 뒤 B의 ERASE 「P」는 B 선을 고르지 않음 — A로 돌아오면 A의 직전 선택 그대로', async () => {
    const t = setup();
    const la = await drawLine(t, t.a, 0);
    await use(t, t.b);
    const lb = await drawLine(t, t.b, 5);
    expect(lb, '두 도면의 첫 선은 같은 핸들 글(시험 전제)').toBe(la);
    await use(t, t.a);
    t.h.app.setSelection([la]);
    await feed(t.h, 'SELECT', []);
    await use(t, t.b);
    await feed(t.h, 'ERASE', ['P', '']);
    const r = { b: lines(t.b), a: lines(t.a) };
    console.log(`648 ① ${JSON.stringify(r)}`);
    expect(r.b).toEqual([lb]);
    expect(r.a).toEqual([la]);
    await use(t, t.a);
    await feed(t.h, 'ERASE', ['P', '']);
    expect(lines(t.a), 'A의 직전 선택(P)은 그대로 — A 선을 지움').toEqual([]);
    expect(lines(t.b), 'B 선은 그대로').toEqual([lb]);
  });

  it('② L: B에 선 둘, A에 선 하나를 만든 뒤 B의 ERASE 「L」은 B의 마지막 선을 지움', async () => {
    const t = setup();
    await use(t, t.b);
    const b1 = await drawLine(t, t.b, 0);
    const b2 = await drawLine(t, t.b, 5);
    await use(t, t.a);
    const a1 = await drawLine(t, t.a, 0);
    expect(a1, 'A 선은 B 첫 선과 같은 핸들 글(시험 전제)').toBe(b1);
    await use(t, t.b);
    await feed(t.h, 'ERASE', ['L', '']);
    const r = { b: lines(t.b), a: lines(t.a), last: b2 };
    console.log(`648 ② ${JSON.stringify(r)}`);
    expect(r.b).toEqual([b1]);
    expect(r.a).toEqual([a1]);
  });
});

describe('648차: 같은 도면 안 이전(P)·마지막(L)은 그대로(대조)', () => {
  it('A 선 둘 → ERASE 「L」은 둘째 · 남은 첫째를 고른 SELECT 뒤 ERASE 「P」는 첫째', async () => {
    const t = setup();
    const a1 = await drawLine(t, t.a, 0);
    const a2 = await drawLine(t, t.a, 5);
    await feed(t.h, 'ERASE', ['L', '']);
    const afterL = lines(t.a);
    t.h.app.setSelection([a1]);
    await feed(t.h, 'SELECT', []);
    await feed(t.h, 'ERASE', ['P', '']);
    const r = { afterL, afterP: lines(t.a), second: a2 };
    console.log(`648 대조 ${JSON.stringify(r)}`);
    expect(r.afterL).toEqual([a1]);
    expect(r.afterP).toEqual([]);
  });
});
