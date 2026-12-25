// @vitest-environment jsdom
/** 793차: 여러 도면 점검 창(CHECKSET) — 넣고, 점검하고, 도면마다 · 갈래마다 보고, 줄을 눌러 그 자리로 가고, 표제란 고치기로 넘기는지 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openCheckSet } from '../../src/app/checkset-ui';
import { EngineError } from '../../src/app/engine';
import type { DrawingFacts, Spot } from '../../src/edit/check/facts';

const asked = vi.hoisted(() => [] as string[]);
/** 답을 붙들어 두면 그때까지 기다린다 */
const gate = vi.hoisted(() => ({ hold: null as Promise<void> | null }));
const given = vi.hoisted(() => [] as string[][]);
const NONE: DrawingFacts = { dims: [], typed: 0, mute: 0, titles: [], views: [], outside: [], loose: [], twins: [], zero: [], layers: [], refs: [], fonts: [], hidden: 0 };
const spot = (space: string, handles: string[]): Spot => ({ space, place: space === '*MODEL_SPACE' ? '' : '배치1', handles, boxes: [{ minX: 10, minY: 20, maxX: 14, maxY: 22 }] });
const title = (no: string) => [{ row: { place: '배치1', inBlock: false, block: '도곽', handle: 'T', locked: false, cells: [{ at: 'T:0', tag: 'DWG_NO', value: no }, { at: 'T:1', tag: 'TITLE', value: '평면도' }] }, spot: spot('*PAPER_SPACE', ['T']), at: [] }];
vi.mock('../../src/app/titleset-ui', () => ({ openTitleSet: (_: unknown, files: { name: string }[]) => void given.push(files.map((f) => f.name)) }));
vi.mock('../../src/app/engine', async (orig) => ({
  ...(await orig<object>()),
  EngineClient: class {
    cancel(): boolean {
      return true;
    }
    async check(name: string): Promise<DrawingFacts> {
      asked.push(name);
      await gate.hold;
      if (name === '깨짐.dwg') throw new EngineError('dwg.encrypted', '');
      if (name === '표준.dws') return { ...NONE, layers: [{ ...spot('*MODEL_SPACE', []), name: '벽체', n: 0 }] };
      if (name === '평면.dwg') return { ...NONE, titles: title('A-101'), typed: 121, mute: 1, dims: Array.from({ length: 120 }, (_, i) => ({ ...spot('*MODEL_SPACE', [`D${i}`]), real: '1200', written: String(1300 + i) })), layers: [{ ...spot('*MODEL_SPACE', []), boxes: [], layer: '임시', name: '임시', n: 2 }] };
      return { ...NONE, titles: title(name === '입면.dwg' ? 'A-101' : 'A-102') };
    }
  },
}));
afterEach(() => {
  document.body.replaceChildren();
  gate.hold = null;
});

const box = (): HTMLElement => document.querySelector('.ck')!;
const button = (name: string, within: Element = box()): HTMLButtonElement => [...within.querySelectorAll('button')].find((b) => b.textContent === name)!;
const lines = (): string[] => [...box().querySelectorAll('.bt-row')].map((r) => `${r.querySelector('.ck-name')!.textContent} | ${r.querySelector('.bt-state')!.textContent}`);
const status = (): string => box().querySelector('[role=status]')!.textContent!;
const put = (input: HTMLInputElement, names: string[]): void => {
  Object.defineProperty(input, 'files', { configurable: true, value: names.map((n) => Object.assign(new File(['1'], n), { arrayBuffer: async () => new ArrayBuffer(1) })) });
  input.dispatchEvent(new Event('change'));
};
const pick = (label: string, value: string): void => {
  const s = [...box().querySelectorAll('label')].find((l) => l.firstElementChild!.textContent === label)!.querySelector('select')!;
  s.value = value;
  s.dispatchEvent(new Event('change'));
};

describe('여러 도면 점검 창', () => {
  it('점검한 것을 도면마다 · 갈래마다 보이고, 줄을 누르면 그 도면의 그 자리로 가고, 표준과 끈 갈래를 다시 읽지 않고 따른다', async () => {
    const layered = [{ handle: 'D1', layer: '치수' }, { handle: 'E1', layer: '임시' }, { handle: 'E2', layer: '임시' }];
    const st = { name: '평면.dwg', space: '*PAPER_SPACE', doc: { blocks: new Map([['*MODEL_SPACE', { entities: layered }]]) } };
    const app = { docs: [st], active: st, cmd: { print: vi.fn() }, openFile: vi.fn(async () => st), activate: vi.fn(), setSpace: vi.fn(async (s: string) => void (st.space = s)), setSelection: vi.fn(), view: { zoomRect: vi.fn() }, text: {} };
    openCheckSet(app as never);
    expect([button('점검 시작').disabled, button('결과 PDF').disabled, button('결과 CSV').disabled]).toEqual([true, true, true]);
    const files = box().querySelector<HTMLInputElement>('input[type=file]')!;
    put(files, ['평면.dwg', '입면.dwg', '깨짐.dwg', '단면.dwg', '로고.png']);
    await vi.waitFor(() => expect(status()).toBe('도면 4개를 넣었습니다. 다른 파일 1개는 참조와 글꼴을 찾을 때 이름만 봅니다.'));
    button('점검 시작').click();
    await vi.waitFor(() => expect(status()).toBe('도면 4개를 점검했습니다. 찾은 것 122개 · 못 읽음 1'));
    expect(lines()).toEqual(['깨짐.dwg | 암호가 걸린 DWG 파일은 열 수 없습니다.', '단면.dwg | 찾은 것 없음', '입면.dwg | 찾은 것 1개 · 도면 번호가 겹치거나 빠짐 1', '평면.dwg | 찾은 것 121개 · 치수의 글이 실제와 다름 120 · 도면 번호가 겹치거나 빠짐 1']);

    // 찾은 것은 끝까지 볼 수 있다
    const plan = (): Element => [...box().querySelectorAll('.bt-row')].at(-1)!;
    button('자세히', plan()).click();
    expect(plan().querySelectorAll('li')).toHaveLength(100);
    button('21개 더 보기', plan()).click();
    expect(plan().querySelectorAll('li')).toHaveLength(121);
    expect(plan().querySelector('li')!.textContent).toBe('1치수의 글이 실제와 다름 · 모형실제 1200, 적힌 글 1300');
    expect([...plan().querySelectorAll('p')].map((p) => p.textContent)).toEqual(['글을 손으로 적은 치수 121개 · 수가 없어 비교하지 못한 것 1개']);

    // 갈래마다, 그리고 한 갈래만
    pick('보기', 'kind');
    expect(lines()).toEqual(['치수의 글이 실제와 다름 | 찾은 것 120개 · 도면 1개', '도면 번호가 겹치거나 빠짐 | 찾은 것 2개 · 도면 2개']);
    pick('보기', 'file');
    const off = box().querySelector<HTMLInputElement>('[data-kind=dim]')!;
    off.checked = false;
    off.dispatchEvent(new Event('change'));
    expect(lines().at(-1)).toBe('평면.dwg | 찾은 것 1개 · 도면 번호가 겹치거나 빠짐 1');

    // 표준 도면을 고르면 그 도면만 읽는다
    asked.length = 0;
    put(box().querySelector<HTMLInputElement>('.ck-std input')!, ['표준.dws']);
    await vi.waitFor(() => expect(lines().at(-1)).toBe('평면.dwg | 찾은 것 2개 · 도면 번호가 겹치거나 빠짐 1 · 표준에 없는 도면층 1'));
    expect([asked, status()]).toEqual([['표준.dws'], '찾은 것 3개']);

    // 도면층의 줄을 누르면 모형으로 가서 그 도면층의 객체를 고른다
    [...plan().querySelectorAll('button')].find((b) => b.textContent!.includes('임시'))!.click();
    await vi.waitFor(() => expect(app.setSelection).toHaveBeenCalledWith(['E1', 'E2']));
    expect([app.openFile.mock.calls.length, app.setSpace.mock.calls, document.querySelector('.ck')]).toEqual([1, [['*MODEL_SPACE']], null]);

    // 닫았다 열어도 결과가 남고, 연 도면은 다시 열지 않는다
    openCheckSet(app as never);
    expect(status()).toBe('앞서 점검한 결과가 남아 있습니다.');
    const on = box().querySelector<HTMLInputElement>('[data-kind=dim]')!;
    on.checked = true;
    on.dispatchEvent(new Event('change'));
    // 펴 둔 줄은 펴진 채라 다음 것을 이어 볼 수 있다
    plan().querySelector<HTMLElement>('.ck-go')!.click();
    await vi.waitFor(() => expect(app.cmd.print).toHaveBeenLastCalledWith('치수의 글이 실제와 다름: 실제 1200, 적힌 글 1300', 'res'));
    expect(app.view.zoomRect).toHaveBeenCalledWith(6, 16, 18, 26, true, 0);
    expect(app.openFile).toHaveBeenCalledTimes(1);

    // 표제란에서 고칠 것이 있는 도면만 넘긴다
    openCheckSet(app as never);
    button('표제란 고치기로 넘기기').click();
    await vi.waitFor(() => expect(given).toEqual([['입면.dwg', '평면.dwg']]));
  });

  it('끈 갈래와 표준 도면층은 다음에도 남고, 파일로 내고 들인다(794차)', async () => {
    const start = (): void => {
      document.body.replaceChildren();
      openCheckSet({ docs: [], active: null, cmd: { print: vi.fn() }, text: {} } as never);
    };
    const kinds = (): string[] => [...box().querySelectorAll<HTMLInputElement>('[data-kind]')].filter((i) => !i.checked).map((i) => i.dataset.kind!);
    const saved = vi.spyOn(URL, 'createObjectURL');
    start();
    const off = box().querySelector<HTMLInputElement>('[data-kind=zero]')!;
    off.checked = false;
    off.dispatchEvent(new Event('change'));
    put(box().querySelector<HTMLInputElement>('.ck-std input')!, ['표준.dws']);
    await vi.waitFor(() => expect(box().textContent).toContain('표준.dws'));
    // 새로 연 앱에서도 같다
    start();
    expect([kinds(), box().textContent!.includes('표준.dws')]).toEqual([['zero'], true]);
    button('설정 내보내기').click();
    const text = await new Promise<string>((ok) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.readAsText(saved.mock.calls[0]![0] as Blob);
    });
    expect(JSON.parse(text)).toEqual({ type: 'opencad-checkset', version: 1, off: ['zero'], standard: { name: '표준.dws', layers: ['벽체'] } });
    const give = (body: string): void => {
      const input = box().querySelector<HTMLInputElement>('input[accept*=json]')!;
      Object.defineProperty(input, 'files', { configurable: true, value: [Object.assign(new File([body], 'a.json'), { text: async () => body })] });
      input.dispatchEvent(new Event('change'));
    };
    give('{');
    await vi.waitFor(() => expect(box().querySelector('[role=alert]')!.textContent).toBe('점검 설정 파일이 아닙니다.'));
    give(JSON.stringify({ type: 'opencad-checkset', version: 1, off: ['dim', 'lock'], standard: null }));
    await vi.waitFor(() => expect(kinds()).toEqual(['dim', 'lock']));
    expect([box().querySelector('[role=alert]')!.textContent, box().textContent!.includes('표준.dws')]).toEqual(['', false]);
    localStorage.clear();
    saved.mockRestore();
  });

  it('도중에 멈추면 그때까지의 결과가 남고, 이으면 남은 것만 한다', async () => {
    const app = { docs: [], active: null, cmd: { print: vi.fn() }, text: {} };
    openCheckSet(app as never);
    put(box().querySelector<HTMLInputElement>('input[type=file]')!, ['평면.dwg', '입면.dwg']);
    await vi.waitFor(() => expect(lines()).toHaveLength(2));
    asked.length = 0;
    let open = (): void => {};
    gate.hold = new Promise((ok) => (open = ok));
    button('점검 시작').focus();
    button('점검 시작').click();
    await vi.waitFor(() => expect(asked).toEqual(['입면.dwg']));
    expect(document.activeElement).toBe(button('멈추기'));
    button('멈추기').click();
    expect([status(), button('점검 시작').hidden]).toEqual(['멈췄습니다. 그때까지의 결과는 남아 있습니다. 찾은 것 0개', false]);
    open();
    gate.hold = null;
    button('점검 시작').click();
    await vi.waitFor(() => expect(status()).toBe('도면 2개를 점검했습니다. 찾은 것 122개'));
    expect(asked).toEqual(['입면.dwg', '입면.dwg', '평면.dwg']);
  });
});
