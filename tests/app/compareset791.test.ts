// @vitest-environment jsdom
/** 791차: 여러 도면 비교 창(COMPARESET) — 두 묶음을 넣고, 짝을 고치고, 비교하고, 멈췄다 잇고, 거르고, 창을 닫았다 열어도 남는지 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EngineError } from '../../src/app/engine';
import { openCompareSet } from '../../src/app/compareset-ui';
import { pairSheet, placeSheet } from '../../src/app/compareset';
import type { CompareSet } from '../../src/app/compareset';
import type { DrawingDiff } from '../../src/edit/compare/diff';
import type { RowFacts } from '../../src/edit/compare/rows';

const asked = vi.hoisted(() => [] as string[]);
/** 답을 붙들어 두면 그때까지 기다린다 */
const gate = vi.hoisted(() => ({ hold: null as Promise<void> | null }));
const sets = vi.hoisted(() => [] as unknown[]);
const visited = vi.hoisted(() => [] as string[]);
/** 표제란에 적힌 번호 */
const titled = vi.hoisted(() => ({}) as Record<string, string[]>);
const row = (kind: string, more: object = {}): RowFacts => ({ kinds: [kind], details: [], motion: null, n: 1, types: [['TEXT', 1]], own: '', layer: '0', ...more }) as RowFacts;
const diffOf = (rows: RowFacts[], more: Partial<DrawingDiff> = {}): DrawingDiff => ({ same: false, spaces: [{ name: '', rows, whole: null, common: 5 }], added: [], removed: [], unseen: false, hidden: 0, units: null, ...more });
vi.mock('../../src/app/compare', async (orig) => ({ ...(await orig<object>()), compareWith: async (_: unknown, st: { name: string }, before: { name: string }) => void visited.push(`${st.name} ← ${before.name}`) }));
vi.mock('../../src/app/compareset', async (orig) => {
  const real = await orig<typeof import('../../src/app/compareset')>();
  return { ...real, CompareSet: class extends real.CompareSet { constructor(e: never) { super(e); sets.push(this); } } };
});
vi.mock('../../src/app/engine', async (orig) => ({
  ...(await orig<object>()),
  EngineClient: class {
    cancel(): boolean {
      return true;
    }
    async titles(name: string): Promise<unknown> {
      const no = titled[name];
      if (!no) throw new EngineError('dwg.encrypted', '');
      return { rows: no.map((value) => ({ place: '', inBlock: false, block: 'TB', handle: value, locked: false, cells: [{ at: value, tag: 'DWG_NO', value }, { at: `${value}n`, tag: 'TITLE', value: '평면도' }] })) };
    }
    async diff(before: { name: string }, after: { name: string }, _: number, on: (stage: string, f: number) => void): Promise<DrawingDiff> {
      asked.push(`${after.name} ← ${before.name}`);
      on('before', 1);
      on('after', 0);
      await gate.hold;
      if (after.name === '깨짐.dwg') throw new EngineError('dwg.encrypted', '');
      if (after.name === '평면_R2.dwg') return diffOf([...Array.from({ length: 120 }, (_, i) => row('text', { details: [{ kind: 'text', label: '글', from: `앞${i}`, to: `뒤${i}` }] })), row('del')], { added: ['확대도'] });
      return after.name === '입면_R2.dwg' ? diffOf([row('add')]) : diffOf([]);
    }
  },
}));
afterEach(() => {
  document.body.replaceChildren();
  gate.hold = null;
});

const file = (n: string): File => Object.assign(new File(['1'], n), { arrayBuffer: async () => new ArrayBuffer(1) });
const box = (): HTMLElement => document.querySelector('.cs')!;
const button = (name: string, within: Element = box()): HTMLButtonElement => [...within.querySelectorAll('button')].find((b) => b.textContent === name)!;
const lines = (): string[] => [...box().querySelectorAll('.bt-row')].map((r) => `${r.querySelector('.cs-name')!.textContent} | ${r.querySelector('.bt-state')!.textContent}`);
const status = (): string => box().querySelector('[role=status]')!.textContent!;
const put = (side: string, names: string[]): void => {
  const input = box().querySelector<HTMLInputElement>(`[data-side=${side}] input[type=file]`)!;
  Object.defineProperty(input, 'files', { configurable: true, value: names.map(file) });
  input.dispatchEvent(new Event('change'));
};
const pick = (s: HTMLSelectElement, value: string): void => {
  s.value = value;
  s.dispatchEvent(new Event('change'));
};

describe('여러 도면 비교 창', () => {
  it('넣은 두 묶음을 짝지어 비교하고, 바뀐 것이 많은 차례로 보이고, 줄을 누르면 두 도면을 연다', async () => {
    const st = { name: '평면_R2.dwg' };
    const app = { docs: [st], active: st, cmd: { print: vi.fn() }, openFile: vi.fn(async () => st), activate: vi.fn() };
    openCompareSet(app as never);
    expect([button('비교 시작').disabled, button('바뀐 도면 PDF').disabled, button('결과 CSV').disabled]).toEqual([true, true, true]);
    put('before', ['입면_R1.dwg', '평면_R1.dwg', '같음.dwg', '깨짐.dwg', '옛것.dwg', '메모.txt']);
    await vi.waitFor(() => expect(status()).toBe('도면 5개를 넣었습니다. 도면이 아닌 파일 1개는 뺐습니다.'));
    put('after', ['입면_R2.dwg', '평면_R2.dwg', '같음.dwg', '깨짐.dwg', '새것.dwg']);
    await vi.waitFor(() => expect(lines()).toHaveLength(6));
    // 도중에 멈추면 그때까지의 결과가 남고, 이으면 남은 것만 한다
    let open = (): void => {};
    button('비교 시작').focus();
    button('비교 시작').click();
    await vi.waitFor(() => expect(asked).toHaveLength(4));
    expect(document.activeElement).not.toBe(document.body);
    await vi.waitFor(() => expect(status()).toBe('도면 4쌍을 비교했습니다. 바뀜 2 · 바뀜 없음 1 · 새로 생긴 도면 1 · 지워진 도면 1 · 못 읽음 1'));
    expect(lines()).toEqual(['평면_R2.dwg← 평면_R1.dwg | 바뀐 곳 122, 글이 바뀜 120, 지워짐 1, 새 배치 1, 짐작한 짝', '입면_R2.dwg← 입면_R1.dwg | 바뀐 곳 1, 새로 생김 1, 짐작한 짝', '깨짐.dwg← 깨짐.dwg | 뒤 도면을 읽지 못함', '새것.dwg | 새로 생긴 도면', '옛것.dwg | 지워진 도면', '같음.dwg← 같음.dwg | 바뀜 없음']);
    const set = sets.at(-1) as CompareSet;
    const sheet = pairSheet(set.rows, (s) => s);
    const at = (name: string): string[] => sheet.rows.find((r) => r[0] === name)!;
    expect(at('평면_R2.dwg').slice(0, 7)).toEqual(['평면_R2.dwg', '평면_R1.dwg', '판 표시를 뗀 이름이 같아 짐작함', '바뀜', '', '122', '120']);
    expect(at('깨짐.dwg')[4]).toMatch(/^뒤 도면: /);
    expect(placeSheet(set.rows, (s) => s).rows).toHaveLength(122);

    // 바뀐 곳은 끝까지 볼 수 있다
    const detail = box().querySelector('.bt-row')!;
    button('자세히', detail).click();
    const shown = (): number => detail.querySelectorAll('li').length;
    expect(shown()).toBe(100);
    button('21개 더 보기', detail).click();
    expect([shown(), detail.querySelector('li')!.textContent]).toEqual([121, '글이 바뀜문자 · 글 앞0 → 뒤0']);

    // 짝을 손으로 바꾸면 그 줄만 다시 비교하고, 짝을 빼앗긴 줄은 새 도면이 된다
    const mates = detail.querySelector('select')!;
    pick(mates, [...mates.options].find((o) => o.textContent === '입면_R1.dwg')!.value);
    expect(lines().filter((l) => /입면|평면/.test(l)).sort()).toEqual(['입면_R2.dwg | 새로 생긴 도면', '평면_R1.dwg | 지워진 도면', '평면_R2.dwg← 입면_R1.dwg | 아직 비교하지 않음']);
    asked.length = 0;
    gate.hold = new Promise((r) => (open = r));
    button('비교 시작').focus();
    button('비교 시작').click();
    // 숨은 단추에 초점을 두고 가지 않는다
    expect(document.activeElement).toBe(button('멈추기'));
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    button('멈추기').click();
    open();
    expect([status().startsWith('멈췄습니다. 그때까지의 결과는 남아 있습니다.'), set.running, document.activeElement]).toEqual([true, false, button('비교 시작')]);
    gate.hold = null;
    asked.length = 0;
    button('비교 시작').click();
    await vi.waitFor(() => expect(set.running).toBe(false));
    expect(asked.sort()).toEqual(['깨짐.dwg ← 깨짐.dwg', '평면_R2.dwg ← 입면_R1.dwg']);

    // 거르기, 창을 닫았다 열기, 줄을 눌러 두 도면으로
    pick(box().querySelector('.cs-show select')!, 'same');
    expect(lines()).toEqual(['같음.dwg← 같음.dwg | 바뀜 없음']);
    document.querySelector('.dialog-back')!.remove();
    openCompareSet(app as never);
    openCompareSet(app as never);
    expect([document.querySelectorAll('.cs').length, lines().length, status()]).toEqual([1, 1, '앞서 비교한 결과가 남아 있습니다.']);
    pick(box().querySelector('.cs-show select')!, '');
    box().querySelector<HTMLButtonElement>('.bt-row .cs-name')!.click();
    await vi.waitFor(() => expect(visited).toEqual(['평면_R2.dwg ← 입면_R1.dwg']));
    expect([document.querySelector('.cs'), app.openFile.mock.calls.length]).toEqual([null, 1]);
  });

  it('이름이 다르면 표제란의 도면 번호로 짝짓는다. 번호가 겹쳐 어느 것인지 모르거나 읽지 못하면 두지 않는다', async () => {
    Object.assign(titled, { '1층.dwg': ['A-101'], '2층.dwg': ['A-102'], '복도.dwg': ['A-103'], '현관.dwg': ['A-104'], 'x1.dwg': ['a - 102'], 'x2.dwg': ['A-101'], 'x3.dwg': ['A-103'], 'x4.dwg': ['A-103'] });
    openCompareSet({ docs: [], active: null, cmd: { print: vi.fn() } } as never);
    button('비우기', box().querySelector('[data-side=before]')!).click();
    button('비우기', box().querySelector('[data-side=after]')!).click();
    put('before', ['1층.dwg', '2층.dwg', '복도.dwg', '현관.dwg']);
    await vi.waitFor(() => expect(lines()).toHaveLength(4));
    // 한쪽만 있으면 번호를 읽어도 짝이 없다
    expect(button('비교 시작').disabled).toBe(true);
    put('after', ['x1.dwg', 'x2.dwg', 'x3.dwg', 'x4.dwg', 'x5.dwg']);
    await vi.waitFor(() => expect([lines().length, button('비교 시작').disabled]).toEqual([9, false]));
    button('비교 시작').click();
    await vi.waitFor(() => expect(status()).toBe('도면 2쌍을 비교했습니다. 바뀜 0 · 바뀜 없음 2 · 새로 생긴 도면 3 · 지워진 도면 2'));
    expect(lines().filter((l) => l.includes('←')).sort()).toEqual(['x1.dwg← 2층.dwg | 바뀜 없음, 짐작한 짝', 'x2.dwg← 1층.dwg | 바뀜 없음, 짐작한 짝']);
    const set = sets.at(-1) as CompareSet;
    expect([pairSheet(set.rows, (x) => x).rows.find((r) => r[0] === 'x1.dwg')!.slice(1, 3), button('비교 시작').disabled]).toEqual([['2층.dwg', '이름은 다르지만 표제란의 도면 번호가 같아 짐작함'], true]);
  });
});
