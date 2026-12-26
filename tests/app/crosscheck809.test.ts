// @vitest-environment jsdom
/** 809차: 여러 도면 점검 창의 「부호와 일람표」 — 짐작한 표 · 테두리 · 도면을 보이고 고치면 다시 견주고, 줄의 단추로 부호가 놓인 도면에 간다 */
import { afterEach, expect, it, vi } from 'vitest';
import { openCheckSet } from '../../src/app/checkset-ui';
import type { DrawingFacts } from '../../src/edit/check/facts';
import { readFacts } from '../../src/edit/check/facts';
import { CrossDoc } from '../crosssheet';

const docs = new Map<string, CrossDoc>();
vi.mock('../../src/app/engine', async (orig) => ({
  ...(await orig<object>()),
  EngineClient: class {
    cancel(): boolean {
      return true;
    }
    async check(name: string): Promise<DrawingFacts> {
      return readFacts(docs.get(name)!.doc);
    }
  },
}));
afterEach(() => document.body.replaceChildren());

it('짐작한 것을 고치면 도면을 다시 읽지 않고 다시 견주고, 줄에서 부호가 놓인 도면으로 간다', async () => {
  const plan = new CrossDoc('평면').title('A-101', '1층 평면도');
  ['D1', 'D1', 'D2'].forEach((t, i) => plan.tag(t, 20 + 20 * i, 100, { shape: 6 }));
  const list = new CrossDoc('표').title('A-601', '창호 일람표');
  list.table('창호 일람표', [['부호', '규격', '수량'], ['D1', '900', '3'], ['D2', '800', '1']], 0, 200);
  for (const d of [plan, list]) docs.set(`${d.name}.dwg`, d);
  const st = { name: '평면.dwg', space: '*MODEL_SPACE', doc: plan.doc };
  const app = { docs: [st], active: st, cmd: { print: vi.fn() }, openFile: vi.fn(async () => st), activate: vi.fn(), setSpace: vi.fn(), setSelection: vi.fn(), view: { zoomRect: vi.fn() }, text: {} };
  openCheckSet(app as never);
  const box = (): HTMLElement => document.querySelector('.ck')!;
  const cross = (): HTMLElement => box().querySelector('.ck-cross')!;
  const button = (name: string): HTMLButtonElement => [...box().querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
  const said = (): string[] => [...box().querySelectorAll('.ck-line .what')].map((e) => e.textContent!).filter((t) => t.includes('일람표'));
  const input = box().querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { configurable: true, value: [...docs.keys()].map((n) => Object.assign(new File(['1'], n), { arrayBuffer: async () => new ArrayBuffer(1) })) });
  input.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(button('점검 시작').disabled).toBe(false));
  expect(cross().hidden).toBe(true);
  button('점검 시작').click();
  await vi.waitFor(() => expect(cross().hidden).toBe(false));
  expect([...cross().querySelectorAll('li')].map((li) => li.querySelector('.bt-check')!.textContent)).toEqual(['창호 일람표 · 표.dwg · 부호 2개 가운데 평면에서 찾은 것 2개', '육각형 안의 글 · 3개 (D1, D2)', 'A-101 1층 평면도 · 부호 3개']);
  [...box().querySelectorAll<HTMLElement>('.bt-more')].filter((b) => b.textContent === '자세히').forEach((b) => b.click());
  expect(said()).toEqual(['평면의 부호와 일람표가 다름 · 모형D1: 일람표 3개, 평면 2개(A-101 2)→ 2']);
  button('평면의 부호와 일람표가 다름 1: A-101 2(으)로 가기').click();
  await vi.waitFor(() => expect(app.view.zoomRect).toHaveBeenCalled());
  expect([app.setSelection.mock.calls[0]![0].length, app.cmd.print.mock.calls[0]![0]]).toEqual([4, '평면의 부호와 일람표가 다름: D1: 일람표 3개, 평면 2개(A-101 2)']);

  // 다시 열면 결과가 남아 있다. 같은 층이 셋이면 여섯과 셋이다
  openCheckSet(app as never);
  const times = cross().querySelector<HTMLInputElement>('input[inputmode=numeric]')!;
  times.value = '3';
  times.dispatchEvent(new Event('change'));
  [...box().querySelectorAll<HTMLElement>('.bt-more')].filter((b) => b.textContent === '자세히' && b.getAttribute('aria-expanded') === 'false').forEach((b) => b.click());
  expect(said().map((t) => t.split('모형')[1])).toEqual(['D1: 일람표 3개, 평면 6개(A-101 2×3)→ 6', 'D2: 일람표 1개, 평면 3개(A-101 1×3)→ 3']);
  // 개수의 열을 비우면 있는지만 본다
  const column = [...cross().querySelectorAll('select')].at(-1)!;
  column.value = '-1';
  column.dispatchEvent(new Event('change'));
  expect(said()).toEqual([]);
});
