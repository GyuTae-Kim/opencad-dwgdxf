// @vitest-environment jsdom
/**
 * 650차: 객체 선택 물음의 마지막(L)이 끈·동결 도면층의 객체를 골랐다 — 고르기 단서(648차 문서마다 `created`)를 649차 지금 공간 거르기로만
 * 걸러, 마지막으로 만든 객체가 꺼지거나 동결된 도면층에 있으면 보이지 않는 그 객체가 골라져 ERASE 「L」이 그것을 말없이 지웠다.
 * AutoCAD SELECT(Command) 도움말: 마지막 — 「Selects the most recently created visible object.」 객체가 지금 공간에 있고 도면층이 동결·끔이
 * 아니어야 함(잠금은 적혀 있지 않음 — 잠긴 도면층 객체는 보이고 고를 수 있음).
 * - 틀림(고침): ① 끈 도면층 ② 동결한 도면층의 마지막 선을 ERASE 「L」이 지움(그 앞의 보이는 선이 지워져야 함)
 * - 같음(가드): ③ 잠근 도면층의 마지막 선은 SELECT 「L」이 고름 ④ 켠 도면층이면 ERASE 「L」이 그 선을 지움
 * - 세는 길: 649차 pickspace649(진짜 App·편집 관리자 잇기). 도면층 만들기는 636차 undogroup636 꼴(확정 한 번 — 시험 준비),
 *   현재 도면층·끔·동결·잠금은 앱 길(`setCurrentLayer`·`patchLayers` — LAYOFF·LAYFRZ·LAYLCK가 쓰는 것)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Layer } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerDrawCommands } from '../../src/app/draw';
import { bindCommitHooks } from '../../src/app/hooks';
import { patchLayers, setCurrentLayer } from '../../src/app/layers';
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

/** 도면층을 만들고(0 도면층을 본뜸) 그것을 현재 도면층으로 둔 채 LINE 하나 — 그 뒤 현재 도면층은 0으로 되돌림 */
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

describe('650차: 마지막(L)은 보이는 객체만 — 끈·동결 도면층의 객체는 고르지 않음', () => {
  it('① 끈 도면층: ERASE 「L」은 끈 도면층의 마지막 선이 아니라 그 앞의 보이는 선을 지움', async () => {
    const h = setup();
    const m1 = await drawLine(h, 0);
    const x1 = await lineOnLayer(h, 'X', 5);
    expect(patchLayers(h.app, 'LAYOFF', [['X', { off: true }]]), '끔(시험 전제)').toBe(1);
    expect(h.st.layers.get(tableKey('X'))?.on, '그리기 도면층 상태 끔(시험 전제)').toBe(false);
    await feed(h, 'ERASE', ['L', '']);
    const r = { model: lines(h), m1, x1 };
    console.log(`650 ① ${JSON.stringify(r)}`);
    expect(r.model, '끈 도면층의 선은 그대로·보이는 마지막 선이 지워짐').toEqual([x1]);
  });

  it('② 동결한 도면층: ERASE 「L」은 동결한 도면층의 마지막 선이 아니라 그 앞의 보이는 선을 지움', async () => {
    const h = setup();
    const m1 = await drawLine(h, 0);
    const x1 = await lineOnLayer(h, 'X', 5);
    expect(patchLayers(h.app, 'LAYFRZ', [['X', { frozen: true }]]), '동결(시험 전제)').toBe(1);
    expect(h.st.layers.get(tableKey('X'))?.frozen, '그리기 도면층 상태 동결(시험 전제)').toBe(true);
    await feed(h, 'ERASE', ['L', '']);
    const r = { model: lines(h), m1, x1 };
    console.log(`650 ② ${JSON.stringify(r)}`);
    expect(r.model, '동결한 도면층의 선은 그대로·보이는 마지막 선이 지워짐').toEqual([x1]);
  });
});

describe('650차: 보이는 도면층의 마지막(L)은 그대로(대조)', () => {
  it('③ 잠근 도면층: SELECT 「L」은 잠근 도면층의 마지막 선을 고름(잠금은 보임)', async () => {
    const h = setup();
    await drawLine(h, 0);
    const x1 = await lineOnLayer(h, 'X', 5);
    expect(patchLayers(h.app, 'LAYLCK', [['X', { locked: true }]]), '잠금(시험 전제)').toBe(1);
    await feed(h, 'SELECT', ['L', '']);
    expect(h.app.lastSelection).toEqual([x1]);
  });

  it('④ 켠 도면층: ERASE 「L」은 그 도면층의 마지막 선을 지움', async () => {
    const h = setup();
    const m1 = await drawLine(h, 0);
    await lineOnLayer(h, 'X', 5);
    await feed(h, 'ERASE', ['L', '']);
    expect(lines(h)).toEqual([m1]);
  });
});
