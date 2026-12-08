/**
 * 542차: 친 빨강,초록,파랑(트루컬러) 값의 색 번호 칸이 늘 7이던 것.
 * - parseColorInput이 「R,G,B」를 { aci: 7, rgb }로 돌려줘, COLOR 트루컬러(T)는 「현재 색상은 가장 가까운 색상표 색으로 저장됩니다」라고
 *   알리고도 $CECOLOR에 늘 7(흰색)을 저장했다(255,0,0 → 1이 아니라 7).
 * - 저장소 관례(core/color.ts rawColorToCad·io/dwg/color.ts·특성 팔레트 colorToHeader)는 트루컬러의 색 번호 칸이 nearestAci(rgb)다 — 그 값으로.
 * - CHPROP·CHANGE 특성(P)의 색상도 같은 함수를 쓴다(객체 색은 트루컬러 값과 함께 — 색 번호 칸만 바뀜). 다만 그 물음은 친 「255,0,0」을
 *   점으로 읽어 이 갈래에 닿지 않는다(이번 차수 밖 — ROADMAP) — 그래서 함수를 직접 불러 센다.
 * - 가드: 번호·이름·BYLAYER·BYBLOCK은 전처럼, 0~255 밖 R,G,B는 전처럼 null.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { nearestAci } from '../../src/core/color';
import { parseColorInput, registerPropCommands } from '../../src/app/propcmds';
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

function setup(): RealApp {
  const h = makeApp();
  registerPropCommands(h.app);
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

const notices = (h: RealApp) => h.out().filter((s) => s.includes('가장 가까운 색상표 색'));

describe('COLOR 트루컬러(T) — 현재 색상 번호는 가장 가까운 색상표 색', () => {
  it.each([
    ['255,0,0', 1],
    ['0,0,255', 5],
    ['255,255,0', 2],
  ])('「%s」 → $CECOLOR %i(안내 하나)', async (t, aci) => {
    const h = setup();
    await feed(h, 'COLOR', ['T', t]);
    expect(h.doc.header.get('$CECOLOR')).toBe(aci);
    expect(notices(h)).toHaveLength(1);
  });

  it('회색 「128,128,128」 → nearestAci가 고르는 번호 8(흰색 7 아님)', async () => {
    const h = setup();
    await feed(h, 'COLOR', ['T', '128,128,128']);
    expect(nearestAci(0x808080)).toBe(8);
    expect(h.doc.header.get('$CECOLOR')).toBe(8);
  });

  it('번호 「3」·이름 「BYBLOCK」은 전처럼 그 번호(가드 — 안내 없음)', async () => {
    const h = setup();
    await feed(h, 'COLOR', ['3']);
    expect(h.doc.header.get('$CECOLOR')).toBe(3);
    await feed(h, 'COLOR', ['BYBLOCK']);
    expect(h.doc.header.get('$CECOLOR')).toBe(0);
    expect(notices(h)).toHaveLength(0);
  });
});

describe('parseColorInput(COLOR·CHPROP·CHANGE 특성(P)이 함께 씀)', () => {
  it('R,G,B의 색 번호 칸은 nearestAci — 트루컬러 값은 그대로', () => {
    expect(parseColorInput('255,0,0')).toEqual({ aci: 1, rgb: 0xff0000 });
    expect(parseColorInput('0, 0, 255')).toEqual({ aci: 5, rgb: 0x0000ff });
    expect(parseColorInput('128,128,128')).toEqual({ aci: 8, rgb: 0x808080 });
  });

  it('번호·이름·BYLAYER는 전처럼, 0~255 밖은 null(가드)', () => {
    expect(parseColorInput('3')).toEqual({ aci: 3 });
    expect(parseColorInput('red')).toEqual({ aci: 1 });
    expect(parseColorInput('BYLAYER')).toEqual({ aci: 256 });
    expect(parseColorInput('256,0,0')).toBeNull();
  });
});
