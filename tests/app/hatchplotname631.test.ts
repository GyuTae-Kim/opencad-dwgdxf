/**
 * 631차: -HATCH·-PLOT·-PSETUPIN 이름 물음(dashcmds-hatch.ts·dashcmds-plot.ts — 공용 askWord)이 친 좌표 꼴 글을 점으로 먼저 읽고
 * 「x,y」 글로 되돌리던 것(626차 askNameWord·627~630차와 같은 뿌리 — 626차 다음 후보 ① 섞인 파일 가운데 남은 둘).
 * - -HATCH 무늬 이름·도면층·그라데이션 무늬: 「01,02」 → 「1,2」, 「10<45」 → 「7.07…,7.07…」, 「100,200,300」 → 「100,200」 이름으로 찾아
 *   다른 이름을 알렸다.
 * - -PLOT 배치·페이지 설정·출력 장치·용지·뷰(모형·배치)·플롯 스타일 테이블: 같은 꼴로 다른 이름을 알렸다.
 * - -PSETUPIN 가져올 페이지 설정 사양(쉼표 목록): 「01,02」 → 「1,2」 사양이 되어 고르지 않은 설정 1·2를 가져왔다.
 * - 가드: 무늬 「ANSI31,O」(섬 스타일 붙임)·무늬 나열 「01,02」(맞는 무늬 없음)·윈도우 구석 「10<45」(극좌표 점)·간격띄우기 「1,2」 —
 *   좌표 물음은 askWord 그대로.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CadDocument, PlotSettings } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { EditSession, applyOps } from '../../src/edit/session';
import { importPageSetupOps, namedPageSetups } from '../../src/edit/script/pagesetup';
import { registerDashHatchCommands } from '../../src/app/dashcmds-hatch';
import { registerDashPlotCommands } from '../../src/app/dashcmds-plot';
import { DocState } from '../../src/app/docstate';
import { settingsOf } from '../../src/app/hatchcmd';
import { lastSettings } from '../../src/app/plot';
import { scriptVars } from '../../src/app/script';
import { browserGlobals } from '../polish/fakes';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 플롯은 쪽을 만들지 않는다(plot-view231 꼴 — 그 앞에 남긴 출력 설정 lastSettings를 본다)
vi.mock('../../src/app/plot', async (orig) => ({ ...(await orig<object>()), plotPages: async () => [] }));

beforeAll(() => {
  const g = browserGlobals();
  vi.stubGlobal('window', g.window);
  vi.stubGlobal('document', g.document);
});
afterAll(() => vi.unstubAllGlobals());

/** 알림 글의 이름 둘레 방향 격리 글자(ft) */
const ISO = new RegExp(`[${String.fromCharCode(0x2068)}${String.fromCharCode(0x2069)}]`, 'g');

function setup(): RealApp {
  const h = makeApp();
  registerDashHatchCommands(h.app);
  registerDashPlotCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

async function feed(h: RealApp, cmd: string, inputs: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}

/**
 * 물음 앞머리로 답을 고른다(같은 앞머리는 적은 차례대로 한 번씩) — 나머지는 Enter, 「플롯을 진행합니까?」는 N(답을 적으면 그 답).
 * 명령이 끝날 때까지 물음마다 답 하나(답 수 상한 60 — plot-view231 꼴, 시계를 읽지 않음).
 */
async function flow(h: RealApp, cmd: string, answers: [prefix: string, answer: string][]): Promise<void> {
  const left = [...answers];
  void h.app.run(cmd);
  await settle();
  for (let n = 0; n < 60 && h.app.busyCommand; n++) {
    const p = h.cmd.prompt;
    const i = left.findIndex(([pre]) => p.startsWith(pre));
    const a = i >= 0 ? left.splice(i, 1)[0]![1] : p.startsWith('플롯을 진행') ? 'N' : '';
    h.app.submitInput(a);
    await settle();
    // 진행하면 더 묻지 않는다 — 내는 코드를 불러오는 동안 물음 수를 쓰지 않고 끝나기를 기다린다
    if (a === 'Y' && p.startsWith('플롯을 진행')) await vi.waitFor(() => expect(h.app.busyCommand).toBeNull(), { timeout: 20_000, interval: 5 });
  }
  expect(h.app.busyCommand).toBeNull();
}

const said = (h: RealApp, ...parts: string[]) => h.out().some((t) => parts.every((p) => t.replace(ISO, '').includes(p)));

describe('-HATCH 이름 물음(askWord → askNameWord)', () => {
  it('무늬 이름 「01,02」 — 친 이름 그대로 찾을 수 없다고 알린다', async () => {
    const h = setup();
    await feed(h, '-HATCH', ['P', '01,02', '', '']);
    expect(said(h, '패턴', '"01,02"', '찾을 수 없습니다')).toBe(true);
  });

  it('무늬 이름 「10<45」 — 친 이름 그대로 알린다', async () => {
    const h = setup();
    await feed(h, '-HATCH', ['P', '10<45', '', '']);
    expect(said(h, '패턴', '"10<45"', '찾을 수 없습니다')).toBe(true);
  });

  it('도면층(LA) 「01,02」 — 친 이름 그대로 찾을 수 없다고 알린다', async () => {
    const h = setup();
    await feed(h, '-HATCH', ['LA', '01,02', '']);
    expect(said(h, '도면층', '"01,02"', '찾을 수 없습니다')).toBe(true);
  });

  it('그라데이션 무늬 「100,200,300」 — 친 이름 그대로 알린다', async () => {
    const h = setup();
    await feed(h, '-HATCH', ['P', 'G', '100,200,300', '']);
    expect(said(h, '그라데이션 패턴', '"100,200,300"', '찾을 수 없습니다')).toBe(true);
  });
});

describe('-PLOT 이름 물음(askWord → askNameWord)', () => {
  it('배치 이름 「01,02」 — 친 이름 그대로 없다고 알린다', async () => {
    const h = setup();
    await flow(h, '-PLOT', [
      ['상세한', 'N'],
      ['배치 이름', '01,02'],
      ['출력 장치', 'SVG'],
    ]);
    expect(said(h, '배치', '"01,02"', '없습니다')).toBe(true);
  });

  it('페이지 설정 이름 「01,02」 — 친 이름 그대로 찾을 수 없다고 알린다', async () => {
    const h = setup();
    await flow(h, '-PLOT', [
      ['상세한', 'N'],
      ['페이지 설정 이름', '01,02'],
      ['출력 장치', 'SVG'],
    ]);
    expect(said(h, '페이지 설정', '"01,02"', '찾을 수 없습니다')).toBe(true);
  });

  it('출력 장치 이름 「01,02」 — 친 이름 그대로 찾을 수 없다고 알린다', async () => {
    const h = setup();
    await flow(h, '-PLOT', [
      ['상세한', 'N'],
      ['출력 장치', '01,02'],
      ['출력 장치', 'SVG'],
    ]);
    expect(said(h, '장치', '"01,02"', '찾을 수 없습니다')).toBe(true);
  });

  it('용지 크기 「1.50,2.50」 — 친 이름 그대로 찾을 수 없다고 알린다', async () => {
    const h = setup();
    await flow(h, '-PLOT', [
      ['상세한', 'Y'],
      ['출력 장치', 'SVG'],
      ['용지 크기', '1.50,2.50'],
    ]);
    expect(said(h, '용지', '"1.50,2.50"', '찾을 수 없습니다')).toBe(true);
  });

  it('모형 뷰(V) 이름 「01,02」 — 친 이름 그대로 찾을 수 없다고 알린다', async () => {
    const h = setup();
    await flow(h, '-PLOT', [
      ['상세한', 'Y'],
      ['출력 장치', 'SVG'],
      ['플롯 영역', 'V'],
      ['뷰 이름', '01,02'],
    ]);
    expect(said(h, '뷰', '"01,02"', '찾을 수 없습니다')).toBe(true);
  });

  it('배치 뷰(V) 이름 「10<45」 — 친 이름 그대로 찾을 수 없다고 알린다', async () => {
    const h = setup();
    // 진짜 공간 바꾸기는 가짜 엔진이 장면을 짓지 못해 멈춘다 — -PLOT이 배치를 보이려고 부르는 것만 흉내 낸다(plot-view231 꼴)
    (h.app as unknown as { setSpace: (b: string) => Promise<void> }).setSpace = async () => {};
    await flow(h, '-PLOT', [
      ['상세한', 'Y'],
      ['배치 이름', 'Layout1'],
      ['출력 장치', 'SVG'],
      ['플롯 영역', 'V'],
      ['뷰 이름', '10<45'],
    ]);
    expect(said(h, '뷰', '"10<45"', '찾을 수 없습니다')).toBe(true);
  });

  it('플롯 스타일 테이블 이름 「01,02」 — 친 이름 그대로 알린다', async () => {
    const h = setup();
    await flow(h, '-PLOT', [
      ['상세한', 'Y'],
      ['출력 장치', 'SVG'],
      ['플롯 스타일 테이블', '01,02'],
    ]);
    expect(said(h, '플롯 스타일 테이블', '"01,02"', '불러오지 않았습니다')).toBe(true);
  });
});

const setupPlot = (name: string): PlotSettings => ({
  pageSetupName: name,
  printerName: 'DWG To PDF.pc3',
  paperName: 'ISO_full_bleed_A3_(420.00_x_297.00_MM)',
  paperWidth: 420,
  paperHeight: 297,
  margins: [0, 0, 0, 0],
  plotOrigin: { x: 0, y: 0 },
  windowMin: { x: 0, y: 0 },
  windowMax: { x: 0, y: 0 },
  scaleNumerator: 1,
  scaleDenominator: 1,
  flags: 688,
  paperUnits: 1,
  rotation: 1,
  plotType: 5,
  styleSheet: 'monochrome.ctb',
  standardScaleType: 16,
});

/** 이름 있는 배치 페이지 설정 names를 가진 다른 도면 */
function sourceWith(names: string[]): CadDocument {
  const doc = createNewDocument('metric');
  const s = new EditSession(doc, () => {});
  const setups = names.map((n) => ({ name: n, plot: setupPlot(n), model: false }));
  applyOps(doc, importPageSetupOps(doc, setups, new Set(), () => s.newHandle())!.ops);
  return doc;
}

describe('-PSETUPIN 가져올 페이지 설정 사양(askWord → askNameWord)', () => {
  it('사양 「01,02」 — 설정 01·02를 가져온다(1·2 아님)', async () => {
    const h = setup();
    h.app.docs.push(new DocState(2, sourceWith(['01', '02', '1', '2']), 'source.dwg', 0, 0));
    const before = scriptVars.FILEDIA;
    scriptVars.FILEDIA = 0;
    try {
      await feed(h, '-PSETUPIN', ['source.dwg', '01,02']);
    } finally {
      scriptVars.FILEDIA = before;
    }
    expect(namedPageSetups(h.doc).items.map((x) => x.name)).toEqual(['01', '02']);
  });
});

describe('가드 — 전과 같음', () => {
  it('무늬 「ANSI31,O」 — 무늬와 섬 스타일(바깥쪽)을 고른다', async () => {
    const h = setup();
    await feed(h, '-HATCH', ['P', 'ANSI31,O', '', '']);
    expect([settingsOf(h.st).pattern, settingsOf(h.st).islands]).toEqual(['ANSI31', 'outer']);
  });

  it('무늬 나열(?) 「01,02」 — 맞는 무늬가 없어 나열하지 않는다', async () => {
    const h = setup();
    await feed(h, '-HATCH', ['P', '?', '01,02', '', '']);
    expect(h.out().filter((t) => / - /.test(t))).toEqual([]);
  });

  it('윈도우 왼쪽 아래 구석 「10<45」(좌표 물음 — askWord 그대로)는 극좌표 점', async () => {
    const h = setup();
    await flow(h, '-PLOT', [
      ['상세한', 'Y'],
      ['출력 장치', 'SVG'],
      ['플롯 영역', 'W'],
      ['윈도우 왼쪽 아래', '10<45'],
      ['플롯을 진행', 'Y'],
    ]);
    const w = lastSettings.get(h.st)?.window ?? [];
    expect(w).toHaveLength(4);
    for (const [i, v] of [0, 0, Math.SQRT1_2 * 10, Math.SQRT1_2 * 10].entries()) expect(w[i]).toBeCloseTo(v, 6);
  });

  it('플롯 간격띄우기 「1,2」(좌표 물음 — askWord 그대로)는 x 1·y 2', async () => {
    const h = setup();
    await flow(h, '-PLOT', [
      ['상세한', 'Y'],
      ['출력 장치', 'SVG'],
      ['플롯 간격띄우기', '1,2'],
      ['플롯을 진행', 'Y'],
    ]);
    expect(lastSettings.get(h.st)?.offset).toEqual({ x: 1, y: 2 });
  });
});
