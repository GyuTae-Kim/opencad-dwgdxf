// @vitest-environment jsdom
/**
 * 751차: 치수 공차 변수의 짝 — 도움말 「DIMTOL」 「DIMLIM」: 한쪽을 켜면 다른 쪽이 꺼진다. 전에는 둘 다 1로 남아, 공차를 켜도 한계 치수로 보였다.
 * DIMPOST·DIMAPOST의 마침표 하나는 비우기(도움말 「DIMAPOST」). 변수 이름 입력·SETVAR·치수 스타일 수정 창 세 길을 본다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerDimCommands } from '../../src/app/dimcmds';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { registerSysvarCommands } from '../../src/app/sysvars';
import { registerTableCommands } from '../../src/app/tables';
import { tableKey } from '../../src/core/model';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

async function feed(h: RealApp, cmd: string, inputs: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const t of inputs) {
    if (!h.app.pendingInput) break;
    h.app.submitInput(t);
    await settle();
  }
  if (h.app.pendingInput) h.app.cancel();
  await settle();
}
const pair = (h: RealApp) => [h.doc.header.get('$DIMTOL') ?? 0, h.doc.header.get('$DIMLIM') ?? 0];

describe('SETVAR·변수 이름 입력', () => {
  it.each(['SETVAR', '이름'])('%s: DIMTOL과 DIMLIM은 서로를 끄고, 명령 취소 한 번에 함께 돌아온다', async (way) => {
    const h = makeApp();
    registerTableCommands(h.app);
    registerSysvarCommands(h.app);
    h.doc.header.set('$DIMTOL', 0);
    h.doc.header.set('$DIMLIM', 1);
    const set = (n: string, v: string) => (way === 'SETVAR' ? feed(h, 'SETVAR', [n, v]) : feed(h, n, [v]));
    await set('DIMTOL', '1');
    expect(pair(h)).toEqual([1, 0]);
    h.st.session.undo();
    expect(pair(h)).toEqual([0, 1]);
    h.st.session.redo();
    await set('DIMLIM', '1');
    expect(pair(h)).toEqual([0, 1]);
    // 끄기는 다른 쪽을 켜지 않는다
    await set('DIMLIM', '0');
    expect(pair(h)).toEqual([0, 0]);
  });

  it('DIMPOST·DIMAPOST의 마침표 하나는 비우기, 다른 글은 그대로', async () => {
    const h = makeApp();
    registerTableCommands(h.app);
    registerSysvarCommands(h.app);
    for (const n of ['DIMPOST', 'DIMAPOST']) {
      await feed(h, 'SETVAR', [n, 'mm']);
      expect(h.doc.header.get(`$${n}`)).toBe('mm');
      await feed(h, 'SETVAR', [n, '.']);
      expect(h.doc.header.get(`$${n}`)).toBe('');
      await feed(h, 'SETVAR', [n, '<>.']);
      expect(h.doc.header.get(`$${n}`)).toBe('<>.');
    }
  });
});

describe('치수 스타일 수정 창', () => {
  it('공차와 한계 치수 칸은 서로를 끄고 그 값이 스타일에 남는다. 머리말·꼬리말의 마침표는 비워진다', async () => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, writable: true, value: () => null });
    const h = makeApp();
    registerDimStyleCommands(h.app);
    void h.app.run('DIMSTYLE');
    await settle();
    const button = (root: ParentNode, t: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === t)!;
    button(document, '수정...').click();
    await settle();
    const dlg = [...document.querySelectorAll<HTMLElement>('.dialog')].at(-1)!;
    const tab = (t: string) => [...dlg.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((b) => b.textContent === t)!.click();
    const field = <T extends HTMLElement>(label: string) => dlg.querySelector<T>(`[aria-label="${label}"]`)!;
    const change = (el: HTMLInputElement | HTMLSelectElement, v: boolean | string) => {
      if (typeof v === 'boolean') (el as HTMLInputElement).checked = v;
      else el.value = v;
      el.dispatchEvent(new Event('change'));
    };
    tab('1차 단위');
    const post = field<HTMLInputElement>('머리말·꼬리말(<>가 값 자리)');
    change(post, '.');
    expect(post.value).toBe('');
    change(post, '<> mm');
    expect(post.value).toBe('<> mm');
    tab('공차');
    const lim = field<HTMLInputElement>('한계 치수');
    const tol = [...dlg.querySelectorAll<HTMLSelectElement | HTMLInputElement>('[aria-label]')].find((x) => /공차/.test(x.getAttribute('aria-label')!) && (x instanceof HTMLSelectElement ? [...x.options].some((o) => o.value === '1') : x.type === 'checkbox'))!;
    const on = () => (tol instanceof HTMLSelectElement ? tol.value === '1' : tol.checked);
    const turn = (v: boolean) => change(tol, tol instanceof HTMLSelectElement ? (v ? '1' : '0') : v);
    change(lim, true);
    expect([on(), lim.checked]).toEqual([false, true]);
    turn(true);
    expect([on(), lim.checked]).toEqual([true, false]);
    change(lim, true);
    expect([on(), lim.checked]).toEqual([false, true]);
    turn(true);
    button(dlg, '확인').click();
    await settle();
    const name = String(h.doc.header.get('$DIMSTYLE') ?? 'Standard');
    const s = h.doc.dimStyles.get(tableKey(name))!;
    expect([s.vars.DIMTOL, s.vars.DIMLIM, s.vars.DIMPOST]).toEqual([1, 0, '<> mm']);
  });
});

describe('치수 명령의 「치수 문자 = 」 줄', () => {
  it.each([
    // 100.5 = 8'-4 1/2"(전에는 정수와 쌓은 분수가 붙어 「8'-41/2"」)
    [{ DIMLUNIT: 4, DIMDEC: 4 }, '', '100.5,0', `8'-4 1/2"`],
    [{ DIMLUNIT: 4, DIMDEC: 4, DIMLIM: 1, DIMTP: 0.25, DIMTM: 0.25 }, '', '100.5,0', `8'-4 3/4"/8'-4 1/4"`],
    [{ DIMLUNIT: 2, DIMDEC: 1, DIMALTF: 25.4, DIMALTD: 1 }, '<> []', '10,0', '10.0 [254.0]'],
    [{ DIMLUNIT: 2, DIMDEC: 1 }, '약 <>', '10,0', '약 10.0'],
    [{ DIMLUNIT: 2, DIMDEC: 1 }, '고정 글', '10,0', '고정 글'],
  ])('%j 「%s」 %s → %s', async (vars, text, to, want) => {
    const h = makeApp();
    registerDimCommands(h.app);
    h.app.osnapOn = false;
    h.app.dynOn = false;
    for (const [k, v] of Object.entries({ DIMZIN: 0, DIMALTZ: 0, DIMDSEP: 46, ...vars })) h.doc.header.set(`$${k}`, v);
    const said: string[] = [];
    const print = h.app.cmd.print.bind(h.app.cmd) as (t: string, c?: string) => unknown;
    h.app.cmd.print = ((t: string, c?: string) => {
      said.push(t);
      return print(t, c);
    }) as never;
    await feed(h, 'DIMLINEAR', ['0,0', to, ...(text ? ['T', text] : []), '5,20']);
    // 도면 글은 보이지 않는 가둠 글자(109차 ft) 안에 있다
    const lines = said.map((t) => t.replace(/\p{Cf}/gu, '')).filter((t) => t.startsWith('치수 문자 = ') && !t.includes('<'));
    expect(lines).toEqual([`치수 문자 = ${want}`]);
  });
});
