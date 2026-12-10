/**
 * 626차: 대시 명령 낱말 도우미 askWord(dashcmds-ask.ts)가 이름 물음에 친 좌표 꼴 글을 점으로 먼저 읽고 그 점을 「x,y」 글로 되돌리던 것.
 * - -PURGE 「소거할 이름 입력 <*>:」에 친 이름 목록 「100,200,300」이 점 (100,200,300) → 「100,200」 글이 되어 300을 빼고,
 *   「01,02」는 「1,2」가 되어 01·02 대신 다른 이름 1·2를 지웠다(쓰지 않는 것만 지우지만 사용자가 고른 것이 아님). 「1.50,2.50」은 「1.5,2.5」가 되어 하나도 못 지웠다.
 * - 625차 askLine·622차 askRgb와 같은 뿌리 — 이름 물음은 askNameWord(rawText)로 친 글 그대로 읽는다. dashcmds-tables.ts의 부름
 *   (PURGE·-STYLE·-LINETYPE·-DIMSTYLE 이름·나열·글꼴·파일 — 모두 이름·글)이 이 도우미를 쓴다. 좌표 물음(-PLOT 창 구석·간격띄우기)은 askWord 그대로.
 * - 가드: 「A,B」(점 아님)·「1,2」(되돌린 글이 친 글과 같음)·Enter(<*>)는 전과 같다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CadDocument } from '../../src/core/model';
import { tableKey } from '../../src/core/model';
import { registerDashTableCommands } from '../../src/app/dashcmds-tables';
import { browserGlobals } from '../polish/fakes';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

beforeAll(() => {
  const g = browserGlobals();
  vi.stubGlobal('window', g.window);
  vi.stubGlobal('document', g.document);
});
afterAll(() => vi.unstubAllGlobals());

/** 쓰지 않는 도면층·문자 스타일·치수 스타일을 이름마다 하나씩(첫 항목을 본뜸) */
function fill(doc: CadDocument, kind: 'layers' | 'textStyles' | 'dimStyles', names: string[]): void {
  const table = doc[kind] as Map<string, { name: string; handle: string }>;
  const base = [...table.values()][0]!;
  names.forEach((name, i) => table.set(tableKey(name), { ...structuredClone(base), name, handle: `F626${kind.length}${i}` }));
}

function setup(kind: 'layers' | 'textStyles' | 'dimStyles', names: string[]): RealApp {
  const h = makeApp((doc) => fill(doc, kind, names));
  registerDashTableCommands(h.app);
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

/** -PURGE 유형 key, 이름 spec(''이면 Enter = *), 이름마다 묻지 않음 */
const purge = (h: RealApp, key: string, spec: string) => feed(h, '-PURGE', [key, spec, 'N']);
const left = (m: Map<string, unknown>, names: string[]) => names.filter((n) => m.has(tableKey(n)));

describe('-PURGE 「소거할 이름 입력 <*>:」(askWord → 이름 물음)', () => {
  it('도면층 「100,200,300」 — 셋 다 지운다(점이면 「100,200」이 되어 300을 남겼다) · 마지막 점은 그대로', async () => {
    const h = setup('layers', ['100', '200', '300']);
    const before = h.app.lastPoint;
    await purge(h, 'LA', '100,200,300');
    expect(left(h.doc.layers, ['100', '200', '300'])).toEqual([]);
    expect(h.app.lastPoint).toEqual(before);
  });

  it('문자 스타일 「01,02」 — 01·02를 지우고 1·2는 둔다(점이면 「1,2」가 되어 다른 이름을 지웠다)', async () => {
    const h = setup('textStyles', ['01', '02', '1', '2']);
    await purge(h, 'ST', '01,02');
    expect(left(h.doc.textStyles, ['01', '02', '1', '2'])).toEqual(['1', '2']);
  });

  it('치수 스타일 「1.50,2.50」 — 둘 다 지운다(점이면 「1.5,2.5」가 되어 하나도 못 지웠다)', async () => {
    const h = setup('dimStyles', ['1.50', '2.50']);
    await purge(h, 'D', '1.50,2.50');
    expect(left(h.doc.dimStyles, ['1.50', '2.50'])).toEqual([]);
  });
});

describe('가드 — 전과 같음', () => {
  it('「A,B」(점 아님)는 A·B를 지운다', async () => {
    const h = setup('layers', ['A', 'B', 'C']);
    await purge(h, 'LA', 'A,B');
    expect(left(h.doc.layers, ['A', 'B', 'C'])).toEqual(['C']);
  });

  it('「1,2」(되돌린 글이 친 글과 같음)는 1·2를 지운다', async () => {
    const h = setup('layers', ['1', '2', '3']);
    await purge(h, 'LA', '1,2');
    expect(left(h.doc.layers, ['1', '2', '3'])).toEqual(['3']);
  });

  it('Enter는 기본값 * — 쓰지 않는 것을 모두 지운다', async () => {
    const h = setup('layers', ['100', '200', '300']);
    await purge(h, 'LA', '');
    expect(left(h.doc.layers, ['100', '200', '300'])).toEqual([]);
  });
});
