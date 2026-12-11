// @vitest-environment jsdom
/**
 * 695차: 도면이 하나도 없을 때(모두 닫은 뒤)의 다시 부를 직전 명령·마지막 점(685차 결정 거리 ② — 661차 ⓑ).
 * 661차가 두 값을 도면마다(`pickMemoOf`)로 바꿨으나 도면이 없으면 App 하나의 칸(`noDocRecall` — 마지막으로 쓴 값)을 써,
 * 모두 닫은 뒤 빈 Enter가 닫은 도면에서 쓴 명령을 다시 불렀다(「열린 도면이 없습니다」).
 * 근거: AutoCAD 「About Working in a Zero Document State (VBA)」 「AutoCAD does not have a command line in a zero document state.」,
 * .NET 「Work With No Documents Open」 — 도면이 없는 상태에는 명령행이 없어 다시 부를 명령·마지막 점이 없음(두 값은 도면마다 — 661차).
 * - 틀림(고침): ① 닫은 뒤 직전 명령 ② 닫은 뒤 빈 Enter ③ 닫은 뒤 마지막 점
 * - 같음(가드): ④ 모두 닫은 뒤 새로 연 도면은 「없음」 ⑤ 둘 가운데 하나만 닫으면 남은 도면의 값 그대로
 * - 세는 길: 661차 lastdoc661의 두 문서 틀 + 진짜 `App.close`(저장 묻기 없이 — force)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODEL_SPACE } from '../../src/core/model';
import type { LineEntity } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerDrawCommands } from '../../src/app/draw';
import { bindCommitHooks } from '../../src/app/hooks';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

function setup(): RealApp {
  const h = makeApp();
  registerDrawCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  return h;
}

/** 새 도면을 열어 활성으로(`App.addDocument`와 같은 잇기 — 661차 꼴) */
async function openNew(h: RealApp, id: number, name: string): Promise<DocState> {
  const st = new DocState(id, createNewDocument('metric'), name, 0, 0);
  h.app.edits.attach(st);
  bindCommitHooks(h.app, st);
  h.app.docs.push(st);
  h.app.activate(st);
  await settle();
  expect(h.app.active, '활성 도면(시험 전제)').toBe(st);
  return st;
}

async function feed(h: RealApp, cmd: string, steps: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    h.app.submitInput(s);
    await settle();
  }
  expect(h.app.pendingInput, `${cmd} 끝남`).toBeFalsy();
}

const lines = (st: DocState): LineEntity[] => (st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e): e is LineEntity => e.type === 'LINE');

/** 진짜 명령행이 빈 Enter·스페이스에 부르는 다시 부르기 고리 — 돈 명령 이름(없으면 null)과 새로 찍힌 줄 */
async function repeat(h: RealApp): Promise<{ name: string | null; printed: string[] }> {
  const host = (h.app.cmd as unknown as { host: { repeat(): void; cancel(): void } }).host;
  const n = h.out().length;
  host.repeat();
  await settle();
  const name = h.app.busyCommand;
  if (name) {
    host.cancel();
    await settle();
  }
  return { name, printed: h.out().slice(n) };
}

const pt = (h: RealApp): number[] | null => {
  const p = h.app.lastPoint;
  return p ? [Math.round(p.x * 1000) / 1000, Math.round(p.y * 1000) / 1000] : null;
};

/** A에 선(0,0 → 30,0)을 그리고 A를 닫음 — 도면 0 */
async function drawAndCloseAll(h: RealApp): Promise<void> {
  await feed(h, 'LINE', ['0,0', '30,0', '']);
  expect(h.app.lastCommandName, '닫기 전 직전 명령(시험 전제)').toBe('LINE');
  expect(pt(h), '닫기 전 마지막 점(시험 전제)').toEqual([30, 0]);
  expect(await h.app.close(h.st, true)).toBe(true);
  await settle();
  expect(h.app.active, '도면 0(시험 전제)').toBeNull();
  expect(h.app.docs.length).toBe(0);
}

describe('695차: 도면을 모두 닫으면 다시 부를 명령·마지막 점이 없음(전에는 닫은 도면의 값)', () => {
  it('① 직전 명령은 없음', async () => {
    const h = setup();
    await drawAndCloseAll(h);
    const r = h.app.lastCommandName;
    console.log(`695 ② ① ${JSON.stringify(r)}`);
    expect(r).toBeNull();
  });

  it('② 빈 Enter는 아무 명령도 다시 부르지 않고 줄도 찍지 않음', async () => {
    const h = setup();
    await drawAndCloseAll(h);
    const r = await repeat(h);
    console.log(`695 ② ② ${JSON.stringify(r)}`);
    expect(r).toEqual({ name: null, printed: [] });
  });

  it('③ 마지막 점은 없음', async () => {
    const h = setup();
    await drawAndCloseAll(h);
    const r = pt(h);
    console.log(`695 ② ③ ${JSON.stringify(r)}`);
    expect(r).toBeNull();
  });
});

describe('695차: 가드(전과 같음)', () => {
  it('④ 모두 닫은 뒤 새로 연 도면 C는 직전 명령·마지막 점 없음 — LINE 첫 점 Enter는 다시 물음', async () => {
    const h = setup();
    await drawAndCloseAll(h);
    const c = await openNew(h, 3, 'c695.dwg');
    const before = { name: h.app.lastCommandName, point: pt(h) };
    const n = lines(c).length;
    await feed(h, 'LINE', ['', '5,5', '6,6', '']);
    const drawn = lines(c)
      .slice(n)
      .map((e) => [e.start.x, e.start.y, e.end.x, e.end.y]);
    console.log(`695 ② ④ ${JSON.stringify({ before, drawn })}`);
    expect(before).toEqual({ name: null, point: null });
    expect(drawn).toEqual([[5, 5, 6, 6]]);
  });

  it('⑤ 둘 가운데 B만 닫으면 남은 A의 직전 명령·마지막 점 그대로', async () => {
    const h = setup();
    const a = h.st;
    await feed(h, 'LINE', ['0,0', '30,0', '']);
    const b = await openNew(h, 2, 'b695.dwg');
    await feed(h, 'CIRCLE', ['100,50', '5']);
    expect(await h.app.close(b, true)).toBe(true);
    await settle();
    expect(h.app.active, 'A가 활성(시험 전제)').toBe(a);
    const r = { name: h.app.lastCommandName, point: pt(h) };
    console.log(`695 ② ⑤ ${JSON.stringify(r)}`);
    expect(r).toEqual({ name: 'LINE', point: [30, 0] });
  });
});
