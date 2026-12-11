// @vitest-environment jsdom
/**
 * 700차: 이 브라우저 보관 값(묶음 JSON)의 모르는 칸 보존 — 다른 앱 꼴(SKP 486·488·STEP 497·498·NC 504·505), 리드가 정함.
 * 근거: Protocol Buffers 「Unknown Fields」(옛 판이 읽은 메시지를 다시 쓸 때 모르는 칸을 그대로 낸다)·리드 결정(decisions-1210b — 다시 쓸 수 없을 만큼
 * 깊은 모르는 칸은 그 칸만 빼고 씀: 사용자가 바꾼 설정이 남는 것이 먼저).
 * - 전에는 ALIASEDIT(`app/aliasedit.ts`)가 아는 칸만 고른 값(set·removed) 위에 합쳐 써, 이 앱보다 새 판 탭이 더한 칸을 지웠고,
 *   PLOTSTAMP·PLOT 「플롯 스탬프 켜기」(`app/filecmds-stamp.ts`)도 아는 칸만 고른 값(`normalizeStamp`)으로 다시 써 같은 꼴이었다.
 * - 공용 묶음 쓰기 `prefMerge`(`app/prefstore.ts` — 문자→여러 줄 문자·전자 전송·참조 편집 설정 등)는 저장소 값 위에 바꾼 칸만 얹어 모르는 칸을
 *   지키지만, 다시 쓸 수 없는 깊은 칸이 있으면 `JSON.stringify`가 던져 저장이 예외로 끝나는지 센다.
 * - 세는 길: 진짜 App(ALIASEDIT 상자 — storagefail400 틀, PLOTSTAMP 상자 — inputs445 틀)과 공용 쓰기 함수.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALIAS_KEY, registerAliasEdit } from '../../src/app/aliasedit';
import { registerPlotStampCommand } from '../../src/app/filecmds-stamp';
import { prefMerge } from '../../src/app/prefstore';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

const STAMP_KEY = 'opencad.plotstamp';
const MERGE_KEY = 'opencad.test.merge700';

afterEach(() => {
  for (const k of [ALIAS_KEY, STAMP_KEY, MERGE_KEY]) localStorage.removeItem(k);
  for (const d of Array.from(document.querySelectorAll('.dialog-back'))) d.remove();
  document.body.replaceChildren();
});

/** 다시 쓸 수 없을 만큼 깊은 JSON 글(읽기는 되고 JSON.stringify는 RangeError) */
const DEEP_TEXT = '{"a":'.repeat(100000) + '0' + '}'.repeat(100000);

const stored = (k: string) => JSON.parse(localStorage.getItem(k) ?? 'null') as Record<string, unknown> | null;

/** 열린 대화 상자의 단추 */
function press(label: string): boolean {
  const b = Array.from(document.querySelectorAll<HTMLButtonElement>('.dialog button')).find((x) => x.textContent === label);
  b?.click();
  return !!b;
}

/** ALIASEDIT에서 별칭 alias → cmd를 더하고 확인(storagefail400 틀) */
async function addAlias(h: RealApp, alias: string, cmd: string) {
  const run = h.app.run('ALIASEDIT');
  await settle();
  const dlg = document.querySelector('.dialog');
  const field = (label: string) => dlg?.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  expect(field('별칭') && field('명령'), '별칭 편집 상자의 별칭·명령 칸').toBeTruthy();
  field('별칭')!.value = alias;
  field('명령')!.value = cmd;
  expect(press('추가·편집'), '추가·편집 단추').toBe(true);
  expect(press('확인'), '확인 단추').toBe(true);
  await run;
  await settle();
}

/** PLOTSTAMP 상자를 열어 「플롯 스탬프 켜기」를 바꾸고(toggle) 확인 */
async function stampOk(h: RealApp, toggle: boolean) {
  const run = h.app.run('PLOTSTAMP');
  await vi.waitFor(() => expect(document.querySelector('.dialog')).toBeTruthy(), { timeout: 5000 });
  if (toggle) {
    const on = document.querySelector<HTMLInputElement>('.dialog input[type="checkbox"]');
    expect(on, '켜기 칸').toBeTruthy();
    on!.click();
  }
  expect(press('확인'), '확인 단추').toBe(true);
  await run;
  await settle();
}

function aliasApp(): RealApp {
  const h = makeApp();
  registerAliasEdit(h.app);
  return h;
}

function stampApp(): RealApp {
  const h = makeApp();
  registerPlotStampCommand(h.app, (c) => h.app.register(c));
  return h;
}

describe('700차: 보관 값의 모르는 칸 — 다시 쓸 때 그대로 냄', () => {
  it('ALIASEDIT 저장: 새 판이 더한 칸(future)·기존 별칭을 지키고 새 별칭을 더함', async () => {
    localStorage.setItem(ALIAS_KEY, JSON.stringify({ set: { ZZQ: 'ALIASEDIT' }, removed: [], future: { note: '새 판 칸', n: 2 } }));
    const h = aliasApp();
    await addAlias(h, 'SF7', 'ALIASEDIT');
    const v = stored(ALIAS_KEY);
    expect(v?.future).toEqual({ note: '새 판 칸', n: 2 });
    expect(v?.set).toEqual({ ZZQ: 'ALIASEDIT', SF7: 'ALIASEDIT' });
  });

  it('PLOTSTAMP 확인(켜기 바꿈): 모르는 칸(future·custom9)을 지키고 켜기가 남음', async () => {
    localStorage.setItem(STAMP_KEY, JSON.stringify({ on: false, drawing: true, future: '새 판 칸', custom9: { k: 1 } }));
    const h = stampApp();
    await stampOk(h, true);
    const v = stored(STAMP_KEY);
    expect(v?.on).toBe(true);
    expect(v?.future).toBe('새 판 칸');
    expect(v?.custom9).toEqual({ k: 1 });
  });

  it('공용 prefMerge: 다시 쓸 수 없는 깊은 모르는 칸이 있어도 던지지 않고 그 칸만 빼고 씀(바꾼 칸·다른 모르는 칸은 남음)', () => {
    // 전제: 깊은 글은 읽히고(JSON.parse) 다시 쓰기는 던진다(JSON.stringify RangeError)
    const deep = JSON.parse(DEEP_TEXT) as unknown;
    expect(() => JSON.stringify(deep)).toThrow(RangeError);
    localStorage.setItem(MERGE_KEY, `{"mode":"a","other":"새 판 칸","deep":${DEEP_TEXT}}`);
    let err: unknown = null;
    try {
      prefMerge(MERGE_KEY, { mode: 'a' }, { mode: 'b' });
    } catch (x) {
      err = x;
    }
    expect(err === null ? '던지지 않음' : String(err)).toBe('던지지 않음');
    const v = stored(MERGE_KEY);
    expect(v).toEqual({ mode: 'b', other: '새 판 칸' });
  });

  it('ALIASEDIT 저장: 깊은 모르는 칸은 그 칸만 빼고 다른 모르는 칸·새 별칭은 남음', async () => {
    localStorage.setItem(ALIAS_KEY, `{"set":{"ZZQ":"ALIASEDIT"},"removed":[],"other":"새 판 칸","deep":${DEEP_TEXT}}`);
    const h = aliasApp();
    await addAlias(h, 'SF8', 'ALIASEDIT');
    const v = stored(ALIAS_KEY);
    expect(v?.other).toBe('새 판 칸');
    expect(v && 'deep' in v).toBe(false);
    expect(v?.set).toEqual({ ZZQ: 'ALIASEDIT', SF8: 'ALIASEDIT' });
  });

  it('PLOTSTAMP 확인: 깊은 모르는 칸은 그 칸만 빼고 다른 모르는 칸은 남음', async () => {
    localStorage.setItem(STAMP_KEY, `{"on":true,"future":"새 판 칸","deep":${DEEP_TEXT}}`);
    const h = stampApp();
    await stampOk(h, false);
    const v = stored(STAMP_KEY);
    expect(v?.future).toBe('새 판 칸');
    expect(v && 'deep' in v).toBe(false);
    expect(v?.on).toBe(true);
  });
});

describe('700차: 대조(고치기 전에도 같음)', () => {
  it('공용 prefMerge: 얕은 모르는 칸은 지킴(380차 — 저장소 지금 값 위에 바꾼 칸만)', () => {
    localStorage.setItem(MERGE_KEY, JSON.stringify({ mode: 'a', other: '새 판 칸' }));
    prefMerge(MERGE_KEY, { mode: 'a' }, { mode: 'b' });
    expect(stored(MERGE_KEY)).toEqual({ mode: 'b', other: '새 판 칸' });
  });

  it('ALIASEDIT 저장: 모르는 칸이 없으면 쓰는 글 그대로({set, removed})', async () => {
    localStorage.setItem(ALIAS_KEY, JSON.stringify({ set: { ZZQ: 'ALIASEDIT' }, removed: [] }));
    const h = aliasApp();
    await addAlias(h, 'SF9', 'ALIASEDIT');
    expect(localStorage.getItem(ALIAS_KEY)).toBe(JSON.stringify({ set: { ZZQ: 'ALIASEDIT', SF9: 'ALIASEDIT' }, removed: [] }));
  });

  it('__proto__ 칸은 옮기지 않음(객체 꼴이 바뀌지 않음)', async () => {
    localStorage.setItem(STAMP_KEY, '{"on":false,"__proto__":{"polluted":1}}');
    const h = stampApp();
    await stampOk(h, true);
    const raw = localStorage.getItem(STAMP_KEY) ?? '';
    expect(raw.includes('__proto__')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
