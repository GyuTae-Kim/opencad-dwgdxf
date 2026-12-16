// @vitest-environment jsdom
/**
 * 712차: ① AutoLISP setvar가 도면 변수를 SETVAR·변수 이름 입력과 같은 검사로 ② TILEMODE·CTAB이 보이는 탭.
 * - ① 전에는 CELWEIGHT만 검사해 (setvar "LTSCALE" 0)·(setvar "LUNITS" 99)·읽기 전용 HANDSEED가 머리말에 들어가 저장한 도면에 남았다(711차 SETVAR와 같은 꼴).
 * - ② (getvar "TILEMODE")는 파일에 저장된 값이라 탭을 바꿔도 그대로였고, (setvar "TILEMODE" 0)은 탭을 바꾸지 않았으며, 친 「TILEMODE 0」은 모형 탭으로 갔다.
 *   (setvar "CTAB" "Layout1")은 읽기 전용이라 거절했다.
 * 근거: Autodesk 「TILEMODE (System Variable)」 0 「Makes the last active layout tab (paper space) active」·1 「Makes the Model tab active」,
 * 「CTAB (System Variable)」 — 그리기 영역이 Model 탭을 보일지 정한 배치 탭을 보일지 정한다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HeaderValue } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { registerLispCommands } from '../../src/app/lisp';
import { registerSysvarCommands, sysvarInfo } from '../../src/app/sysvars';
import { registerTableCommands } from '../../src/app/tables';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const START: Record<string, HeaderValue> = { $HANDSEED: 'FFFF', $CLAYER: '0', $LTSCALE: 1, $LUNITS: 2, $DIMTXSTY: 'Standard', $TILEMODE: 1 };

function setup(): RealApp {
  const h = makeApp();
  registerCommands(h.app);
  registerTableCommands(h.app);
  registerSysvarCommands(h.app);
  registerLispCommands(h.app);
  for (const [k, v] of Object.entries(START)) h.doc.header.set(k, v);
  // 가짜 엔진은 장면을 짓지 못하므로 공간마다 범위만 든 장면을 둔다(649·651차 꼴 — 시험 준비)
  for (const l of h.st.layouts) h.st.scenes.set(tableKey(l.blockName), { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  h.app.osnapOn = false;
  h.app.dynOn = false;
  return h;
}

/** 리스프 식을 치고 표시 글 「R712=…;」이 명령행에 나올 때까지 기다린 뒤 그 값(거절이면 「거절」) */
async function lisp(h: RealApp, expr: string): Promise<string> {
  const n = h.out().length;
  // 표시 글은 strcat으로 이어 만든다(되비친 친 글을 결과로 잘못 읽지 않게)
  h.app.submitInput(`(strcat "R712" "=" (vl-princ-to-string ${expr}) ";")`);
  const tail = (): string => h.out().slice(n).join('\n');
  await vi.waitFor(() => expect(tail(), '리스프 끝남').toMatch(/R712=[^;]*;|변수 설정 거부/), { timeout: 3000, interval: 10 });
  await settle();
  return /R712=([^;]*);/.exec(tail())?.[1] ?? '거절';
}

/** 명령을 띄우고 값을 친다(다시 묻고 있으면 취소) → 다시 묻고 있었는지 */
async function feed(h: RealApp, cmd: string, inputs: string[]): Promise<boolean> {
  void h.app.run(cmd);
  await settle();
  for (const t of inputs) {
    if (!h.app.pendingInput) break;
    h.app.submitInput(t);
    await settle();
  }
  const asking = !!h.app.pendingInput;
  if (asking) {
    h.app.cancel();
    await settle();
  }
  return asking;
}

/** 모형이 아닌 배치 이름(탭 차례) */
const layoutNames = (h: RealApp): string[] =>
  h.st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).sort((a, b) => a.tabOrder - b.tabOrder).map((l) => l.name);
const tab = (h: RealApp): string => h.st.layoutFor(tableKey(h.st.displaySpace))?.name ?? 'Model';

/** ① [변수, 리스프 값, 바랄 머리말 값, 거절하는지] */
const SETS: [name: string, value: string, want: HeaderValue, refused: boolean][] = [
  ['LTSCALE', '0', 1, true],
  ['LTSCALE', '-2.0', 1, true],
  ['LTSCALE', '2.5', 2.5, false],
  ['LUNITS', '99', 2, true],
  ['LUNITS', '4', 4, false],
  ['HANDSEED', '"1"', 'FFFF', true],
  ['DIMTXSTY', '"없는스타일"', 'Standard', true],
  ['CLAYER', '"없는층"', '0', true],
];

describe('712차 ① AutoLISP setvar = SETVAR와 같은 검사', () => {
  it.each(SETS)('(setvar "%s" %s) → %j', async (name, value, want, refused) => {
    const h = setup();
    expect((await lisp(h, `(setvar "${name}" ${value})`)) === '거절', '거절').toBe(refused);
    expect(h.doc.header.get(`$${name}`)).toEqual(want);
  });
});

describe('712차 ② TILEMODE·CTAB은 보이는 탭', () => {
  it('getvar는 지금 탭 — 탭을 바꾸면 따라 바뀐다', async () => {
    const h = setup();
    const [l1] = layoutNames(h);
    expect(l1, '배치가 있음(시험 전제)').toBeTruthy();
    expect(await lisp(h, '(getvar "TILEMODE")')).toBe('1');
    await h.app.setSpace(h.st.layouts.find((l) => l.name === l1)!.blockName);
    expect(await lisp(h, '(getvar "TILEMODE")')).toBe('0');
    expect(await lisp(h, '(getvar "CTAB")')).toBe(l1);
  });

  it('setvar TILEMODE 0은 마지막으로 본 배치(본 적 없으면 첫 배치), 1은 모형 — 같은 식의 다음 줄이 새 탭에서 돈다', async () => {
    const h = setup();
    const names = layoutNames(h);
    expect(await lisp(h, '(progn (setvar "TILEMODE" 0) (getvar "CTAB"))')).toBe(names[0]);
    expect(tab(h)).toBe(names[0]);
    const last = names.at(-1)!;
    await h.app.setSpace(h.st.layouts.find((l) => l.name === last)!.blockName);
    expect(await lisp(h, '(progn (setvar "TILEMODE" 1) (getvar "CTAB"))')).toBe('Model');
    expect(tab(h)).toBe('Model');
    expect(await lisp(h, '(progn (setvar "TILEMODE" 0) (getvar "CTAB"))')).toBe(last);
  });

  it('setvar CTAB은 이름 준 탭(대소문자 무시)으로, 없는 이름·틀린 값은 거절하고 탭 그대로', async () => {
    const h = setup();
    const [l1] = layoutNames(h);
    expect(await lisp(h, `(setvar "CTAB" "${l1!.toLowerCase()}")`)).toBe(l1);
    expect(tab(h)).toBe(l1);
    expect(await lisp(h, '(setvar "CTAB" "없는배치")')).toBe('거절');
    expect(await lisp(h, '(setvar "TILEMODE" 2)')).toBe('거절');
    expect(tab(h)).toBe(l1);
    expect(await lisp(h, '(setvar "ctab" "Model")')).toBe('Model');
    expect(tab(h)).toBe('Model');
  });

  it('SETVAR·변수 이름 입력도 같다: TILEMODE 0은 배치, 1은 모형, 틀린 값은 알리고 다시 물음', async () => {
    const h = setup();
    const [l1] = layoutNames(h);
    expect(await feed(h, 'SETVAR', ['TILEMODE', '0'])).toBe(false);
    expect(tab(h)).toBe(l1);
    expect(await feed(h, 'SETVAR', ['CTAB', 'Model'])).toBe(false);
    expect(tab(h)).toBe('Model');
    expect(await feed(h, 'SETVAR', ['TILEMODE', '2'])).toBe(true);
    expect(tab(h)).toBe('Model');
    void h.app.run('TILEMODE', '0');
    await settle();
    expect(tab(h)).toBe(l1);
    // MODEL 명령은 그대로 모형 탭
    void h.app.run('MODEL');
    await settle();
    expect(tab(h)).toBe('Model');
  });

  it('변수 목록의 값·읽기 전용 표시: TILEMODE·CTAB은 바꿀 수 있는 세션 값', () => {
    const h = setup();
    expect(['TILEMODE', 'CTAB'].map((n) => [sysvarInfo(h.app, n)!.value, sysvarInfo(h.app, n)!.readOnly])).toEqual([
      [1, false],
      ['Model', false],
    ]);
  });
});
