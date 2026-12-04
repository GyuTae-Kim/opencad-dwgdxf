// @vitest-environment jsdom
/**
 * 458차 (C) 457차가 정적으로 찾은 흠의 재현과 고침: 명령이 스스로 App.setSpace(모형 ↔ 배치)를 부르면 setSpace 안의 명령 취소(`cancel(true)`)가
 * 입력을 기다리지 않고 도는 그 명령 자신의 신호를 끊었다 — 배치 탭에서 -COMPARE는 모형으로 바뀐 뒤 신호 확인(366차)에 걸려 비교를 조용히 버렸고,
 * 다른 배치를 고른 -PLOT은 뒤 물음(출력 장치)이 곧 거절되어 「*취소*」로 끝났다. 표는 docs/CHANGELOG.md 458차 절.
 * 고친 꼴: 명령이 부른 setSpace는 그 명령을 끊지 않는다. 사용자가 바꾸는 길(trySetSpace — 배치 탭·Ctrl+PgUp/PgDn·탭 메뉴·보기 링크)·명령 밖·
 * 입력을 기다리는 명령은 전처럼 취소한다.
 *  가) 짜임: 명령 안 setSpace 뒤 그 명령의 신호가 살아 있고 다음 물음을 받는다
 *  나) -PLOT: 다른 배치를 고르면 그 배치로 바뀌고 다음 물음(출력 장치)을 묻는다(「*취소*」 0)
 *  다) -COMPARE: 배치 탭에서 열린 도면과 비교하면 모형으로 바뀌고 비교가 선다
 *  라) 대조(그대로): 물음을 기다리는 명령은 배치 탭 누르기(trySetSpace)로 「*취소*」, 도는 중인 명령도 trySetSpace가 신호를 끊는다
 * 진짜 App(가짜 화면·명령행·엔진·글꼴 — polish/real-app), 장면 그리기는 바로 끝나는 것으로(ensureScene).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { activeCompare, closeCompare, registerCompareCommands } from '../../src/app/compare';
import { CompareSession } from '../../src/app/compare-session';
import { registerDashPlotCommands } from '../../src/app/dashcmds-plot';
import { DocState } from '../../src/app/docstate';
import { bindCommitHooks } from '../../src/app/hooks';
import { type Layout, MODEL_SPACE, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { EditSession } from '../../src/edit/session';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
// 비교 도구 막대는 빈 칸(셸이 없는 시험 앱 — cancel457 꼴)
vi.mock('../../src/app/compare-ui', async (orig) => ({
  ...(await orig<object>()),
  CompareToolbar: class {
    update(): void {}
    setVisible(): void {}
    dispose(): void {}
  },
}));

const RESULT = { onlyCurrent: [], onlyCompare: [], common: 0, filtered: { current: 0, compare: 0 }, sameLineage: false };

/** 진짜 App — 장면 그리기는 바로 끝난다(가짜 엔진은 그리지 않는다) */
function realApp(): RealApp {
  const h = makeApp();
  h.app.ensureScene = async () => undefined;
  return h;
}
const paperLayout = (h: RealApp): Layout => h.st.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE)!;

/** 프롬프트 앞머리를 기다렸다가 답한다 */
async function answer(h: RealApp, prefix: string, text: string): Promise<void> {
  await vi.waitFor(() => expect(h.cmd.prompt, `「${prefix}」 물음`).toMatch(new RegExp(`^${prefix}`)));
  h.app.submitInput(text);
}

beforeAll(async () => {
  // 명령이 기다리는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await import('../../src/app/compare-session');
});

afterEach(() => {
  closeCompare();
  vi.clearAllMocks();
  document.body.replaceChildren();
});

afterAll(() => {
  vi.restoreAllMocks();
});

describe('458차 가) 짜임 — 명령 안 setSpace는 그 명령을 끊지 않는다', () => {
  it('setSpace(배치) 뒤 신호가 살아 있고 다음 점 물음을 받는다(「*취소*」 0)', async () => {
    const h = realApp();
    const lay = paperLayout(h);
    const seen: { aborted?: boolean; point?: string } = {};
    h.app.register({
      name: 'SELF458',
      title: '공간 바꾸고 묻기',
      run: async (ctx) => {
        await h.app.setSpace(lay.blockName);
        seen.aborted = ctx.signal?.aborted;
        const r = await ctx.getPoint('다음 점:', { allowText: true });
        seen.point = 'text' in r ? r.text : '?';
      },
    });
    const run = h.app.run('SELF458');
    await answer(h, '다음 점', 'k458');
    await run;
    await settle();
    expect({ space: h.st.space, ...seen, cancels: h.out().filter((l) => l === '*취소*').length }).toEqual({ space: tableKey(lay.blockName), aborted: false, point: 'k458', cancels: 0 });
  });
});

describe('458차 나) -PLOT — 다른 배치를 고르면 그 배치로 바뀌고 다음 물음을 묻는다', () => {
  it('배치 이름 뒤 「출력 장치」 물음(전에는 곧 거절 — 「*취소*」)', async () => {
    const h = realApp();
    registerDashPlotCommands(h.app);
    const lay = paperLayout(h);
    const run = h.app.run('-PLOT');
    await answer(h, '상세한', 'Y');
    await answer(h, '배치 이름', lay.name);
    await vi.waitFor(() => expect(h.cmd.prompt.startsWith('출력 장치') || !h.app.busyCommand, '다음 물음이나 끝').toBe(true));
    const state = { prompt: h.cmd.prompt.replace(/ .*$/, ''), running: h.app.busyCommand, space: h.st.space, cancels: h.out().filter((l) => l === '*취소*').length };
    h.app.cancel();
    await run;
    await settle();
    expect(state).toEqual({ prompt: '출력', running: '-PLOT', space: tableKey(lay.blockName), cancels: 0 });
  });
});

describe('458차 다) -COMPARE — 배치 탭에서 열린 도면과 비교', () => {
  it('모형으로 바뀌고 비교가 선다(전에는 조용히 버림)', async () => {
    vi.spyOn(CompareSession.prototype, 'compare').mockImplementation(function (this: CompareSession) {
      this.result = RESULT as never;
      return RESULT as never;
    });
    vi.spyOn(CompareSession.prototype, 'install').mockImplementation(() => {});
    const h = realApp();
    registerCompareCommands(h.app);
    const doc = createNewDocument('metric');
    const st2 = new DocState(2, doc, 'u458.dwg', 0, 0);
    st2.session = new EditSession(doc, () => {});
    bindCommitHooks(h.app, st2);
    h.app.docs.push(st2);
    const lay = paperLayout(h);
    // 시험 전제: 명령 밖에서 배치 탭으로
    await h.app.setSpace(lay.blockName);
    expect(h.st.space).toBe(tableKey(lay.blockName));
    await h.app.run('-COMPARE', 'u458.dwg');
    await settle();
    expect({ space: h.st.space, compare: activeCompare()?.src.name ?? null }).toEqual({ space: MODEL_SPACE, compare: 'u458.dwg' });
  });
});

describe('458차 라) 대조 — 사용자가 바꾸는 길은 전처럼 명령을 끊는다', () => {
  it('물음을 기다리는 명령: 배치 탭 누르기(trySetSpace)로 「*취소*」', async () => {
    const h = realApp();
    registerDashPlotCommands(h.app);
    const run = h.app.run('-PLOT');
    await answer(h, '상세한', 'Y');
    await vi.waitFor(() => expect(h.cmd.prompt).toMatch(/^배치 이름/));
    expect(await h.app.trySetSpace(paperLayout(h).blockName)).toBe(true);
    await run;
    await settle();
    expect({ running: h.app.busyCommand, cancelled: h.out().includes('*취소*') }).toEqual({ running: null, cancelled: true });
  });

  it('도는 중인 명령(물음 없음): trySetSpace가 신호를 끊는다', async () => {
    const h = realApp();
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    let aborted: boolean | undefined;
    h.app.register({
      name: 'BUSY458',
      title: '기다리는 명령',
      run: async (ctx) => {
        await gate;
        aborted = ctx.signal?.aborted;
      },
    });
    const run = h.app.run('BUSY458');
    await settle();
    expect(h.app.busyCommand).toBe('BUSY458');
    expect(await h.app.trySetSpace(paperLayout(h).blockName)).toBe(true);
    open();
    await run;
    expect({ aborted, running: h.app.busyCommand }).toEqual({ aborted: true, running: null });
  });
});
