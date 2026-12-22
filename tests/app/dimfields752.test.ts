// @vitest-environment jsdom
/**
 * 752차: 치수 글에 쓰이는데 치수 스타일 수정 창에 칸이 없던 변수 일곱 — 분수 형식(DIMFRAC), 대체 단위의 형식·반올림·0 억제(DIMALTU·DIMALTRND·DIMALTZ),
 * 공차의 0 억제(DIMTZIN), 대체 단위 공차의 정밀도·0 억제(DIMALTTD·DIMALTTZ). 도움말의 1차 단위·대체 단위·공차 탭에 있는 항목이다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerDimStyleCommands, styleVars } from '../../src/app/dimstyle';
import { tableKey } from '../../src/core/model';
import { dimensionText } from '../../src/edit/dim/format';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const button = (root: ParentNode, t: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === t)!;

/** 현재 스타일의 수정 창에서 탭마다 이름표로 찾은 칸에 값을 넣고 확인한 뒤의 스타일 값 */
async function edit(sets: [string, [string, string][]][]) {
  document.body.replaceChildren();
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, writable: true, value: () => null });
  const h = makeApp();
  registerDimStyleCommands(h.app);
  void h.app.run('DIMSTYLE');
  await settle();
  button(document, '수정...').click();
  await settle();
  const dlg = [...document.querySelectorAll<HTMLElement>('.dialog')].at(-1)!;
  for (const [tab, fields] of sets) {
    [...dlg.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((b) => b.textContent === tab)!.click();
    for (const [label, v] of fields) {
      const el = dlg.querySelector<HTMLInputElement | HTMLSelectElement>(`[aria-label="${label}"]`)!;
      expect(el, `${tab} > ${label}`).not.toBeNull();
      if (el instanceof HTMLSelectElement) {
        const o = [...el.options].find((q) => q.textContent === v)!;
        expect(o, `${label} = ${v}`).toBeDefined();
        el.value = o.value;
      } else if (el.type === 'checkbox') el.checked = v === '1';
      else el.value = v;
      el.dispatchEvent(new Event('change'));
    }
  }
  button(dlg, '확인').click();
  await settle();
  const name = String(h.doc.header.get('$DIMSTYLE') ?? 'Standard');
  return styleVars(h.doc.dimStyles.get(tableKey(name)));
}
const ALT = '대체 단위 0 억제(DIMALTZ: 4 선행, 8 후행, 12 둘 다)';
const TOL = '공차 0 억제(DIMTZIN: 4 선행, 8 후행, 12 둘 다)';
const ALTTOL = '대체 단위 공차 0 억제(DIMALTTZ: 4 선행, 8 후행, 12 둘 다)';

describe('치수 스타일 수정 창의 새 칸', () => {
  it('값이 스타일에 남고 치수 글에 나온다: 90 mm = 3.543… in → 0.25로 반올림해 3.5, 공차 0.5 mm = 0.0197… in', async () => {
    const v = await edit([
      ['대체 단위', [['대체 단위 표시', '1'], ['대체 단위 승수', String(1 / 25.4)], ['대체 단위 정밀도', '3'], ['대체 단위 반올림', '0.25']]],
      ['공차', [['공차 형식', '대칭·편차'], ['위 값', '0.5'], ['아래 값', '0.5'], ['공차 정밀도', '2'], ['대체 단위 공차 정밀도', '4']]],
    ]);
    expect([v.DIMALTRND, v.DIMALTTD]).toEqual([0.25, 4]);
    const base = { ...v, DIMDEC: 0, DIMTZIN: 0, DIMALTZ: 0, DIMALTTZ: 0, DIMDSEP: 46 };
    expect(dimensionText(base, 'linear', 90, '').mtext).toBe('90\\U+00B10.50 [3.500\\U+00B10.0197]');

    const z = await edit([['대체 단위', [[ALT, '8']]], ['공차', [[TOL, '8'], [ALTTOL, '4']]]]);
    expect([z.DIMALTZ, z.DIMTZIN, z.DIMALTTZ]).toEqual([8, 8, 4]);
    expect(dimensionText({ ...base, DIMALTZ: z.DIMALTZ!, DIMTZIN: z.DIMTZIN!, DIMALTTZ: z.DIMALTTZ! }, 'linear', 90, '').mtext).toBe('90\\U+00B10.5 [3.5\\U+00B1.0197]');
  });

  it('분수 형식과 대체 단위 형식: 고른 이름이 도움말의 값으로 남는다', async () => {
    for (const [name, n] of [['수평', 0], ['대각선', 1], ['스택되지 않음', 2]] as const) expect((await edit([['1차 단위', [['분수 형식', name]]]])).DIMFRAC, name).toBe(n);
    const units = ['과학', '십진', '공학', '건축 스택', '분수 스택', '건축', '분수', 'Windows 바탕 화면'];
    for (const [i, name] of units.entries()) expect((await edit([['대체 단위', [['대체 단위 형식', name]]]])).DIMALTU, name).toBe(i + 1);
    // 쌓지 않은 분수 3 1/2
    const v = { ...(await edit([['1차 단위', [['단위 형식', '분수'], ['분수 형식', '스택되지 않음']]]])), DIMDEC: 2 };
    expect(dimensionText(v, 'linear', 3.5, '').mtext).toBe('3 1/2');
    expect(dimensionText({ ...v, DIMFRAC: 0 }, 'linear', 3.5, '').mtext).toContain('\\S1/2;');
  });

  it('칸의 처음 값은 스타일의 값이다', async () => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, writable: true, value: () => null });
    const h = makeApp();
    const s = h.doc.dimStyles.get(tableKey(String(h.doc.header.get('$DIMSTYLE') ?? 'Standard')))!;
    Object.assign(s.vars, { DIMFRAC: 1, DIMALTU: 4, DIMALTRND: 0.5, DIMALTZ: 12, DIMTZIN: 4, DIMALTTD: 3, DIMALTTZ: 8 });
    registerDimStyleCommands(h.app);
    void h.app.run('DIMSTYLE');
    await settle();
    button(document, '수정...').click();
    await settle();
    const dlg = [...document.querySelectorAll<HTMLElement>('.dialog')].at(-1)!;
    const read = (tab: string, ...labels: string[]) => {
      [...dlg.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((b) => b.textContent === tab)!.click();
      return labels.map((l) => dlg.querySelector<HTMLInputElement | HTMLSelectElement>(`[aria-label="${l}"]`)!.value);
    };
    expect(read('1차 단위', '분수 형식')).toEqual(['1']);
    expect(read('대체 단위', '대체 단위 형식', '대체 단위 반올림', ALT)).toEqual(['4', '0.5', '12']);
    expect(read('공차', TOL, '대체 단위 공차 정밀도', ALTTOL)).toEqual(['4', '3', '8']);
  });
});
