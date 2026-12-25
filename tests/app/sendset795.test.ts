// @vitest-environment jsdom
/** 795차: 보낼 묶음 만들기 창(SENDSET) — 넣고, 규칙으로 이름을 짓고, 겹치면 막고, 만들고, 목록과 함께 저장하는지 */
import { afterEach, expect, it, vi } from 'vitest';
import type { PackNeeds, PackReport } from '../../src/edit/batch/pack';
import { openSendSet } from '../../src/app/sendset-ui';

const asked = vi.hoisted(() => [] as { name: string; refs: string[]; job: unknown; target: unknown }[]);
const saved = vi.hoisted(() => [] as { name: string; text: string }[]);
vi.mock('../../src/app/fontstore', () => ({ loadFonts: async () => [] }));
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), download: (_: Blob, name: string) => void saved.push({ name, text: '' }) }));
vi.mock('../../src/edit/transmit/zip', () => ({
  async zipBlobs(files: { name: string; blob: Blob }[]): Promise<Blob[]> {
    for (const f of files) saved.push({ name: f.name, text: f.name.endsWith('.csv') ? await new Promise<string>((ok) => ((r) => ((r.onload = () => ok(String(r.result))), r.readAsText(f.blob)))(new FileReader())) : '' });
    return [new Blob()];
  },
}));
const source = { format: 'dwg', version: 'AC1032', binary: false } as const;
vi.mock('../../src/app/engine', async (orig) => ({
  ...(await orig<object>()),
  EngineClient: class {
    cancel = (): boolean => false;
    async needs(name: string): Promise<PackNeeds> {
      const title = (no: string) => [{ place: '배치', inBlock: false, block: '표제란', handle: 'A', locked: false, cells: [{ at: 'A:0', tag: '도면번호', value: no }, { at: 'A:1', tag: '도면명', value: '평면도' }] }];
      const none = { source, refs: [], files: [], shx: [], ttf: [], sheets: [] };
      if (name === '배경.dwg') return { ...none, titles: [] };
      return { ...none, titles: title('A-1'), shx: ['회사.shx'], refs: [{ key: '배경', name: '배경', path: '배경.dwg', overlay: false, placed: true }, ...(name === 'b.dwg' ? [{ key: 'X', name: 'X', path: '없음\\X.dwg', overlay: false, placed: true }] : [])] };
    }
    async pack(f: { name: string }, refs: { files: { name: string }[] }, job: unknown, target: unknown): Promise<{ data: ArrayBuffer | null; flat: null; report: PackReport }> {
      asked.push({ name: f.name, refs: refs.files.map((x) => x.name), job, target });
      const bad = f.name === 'b.dwg';
      return { data: bad ? null : new ArrayBuffer(4), flat: null, report: { source, wrote: bad ? null : { format: 'dwg', version: 'AC1024' }, warnings: [], bound: ['배경'], skipped: 0, nested: 0, columns: 0, purged: { layers: ['L1', 'L2'] }, ...(bad ? { refused: { why: 'differs', extra: [], other: 3, missed: [] } } : {}) } };
    }
  },
}));
afterEach(() => document.body.replaceChildren());

const box = (): HTMLElement => document.querySelector('.sd')!;
const button = (name: string): HTMLButtonElement => [...box().querySelectorAll('button')].find((b) => b.textContent === name)!;
const states = (): string[] => [...box().querySelectorAll('.bt-row')].map((r) => `${r.querySelector('.sd-name[hidden]') ? '' : (r.querySelector('.sd-name input') as HTMLInputElement).value}${r.hasAttribute('data-clash') ? '!' : ''} | ${r.querySelector('.bt-state')!.textContent}`);
const pick = (label: string, value: string): void => {
  const s = box().querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
  s.value = value;
  s.dispatchEvent(new Event('change'));
};

it('이름이 겹치면 막고, 고쳐서 만들면 낸 것과 목록을 저장한다. 다르게 나온 도면은 내지 않고 까닭을 말한다', async () => {
  openSendSet({ active: undefined, cmd: { print: vi.fn() } } as never);
  expect(button('묶음 만들기').disabled).toBe(true);
  const input = box().querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: ['b.dwg', 'a.dwg', '배경.dwg', '메모.txt'].map((n) => Object.assign(new File(['1'], n), { arrayBuffer: async () => new ArrayBuffer(1) })) });
  input.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(states()).toEqual(['배경 | 다른 도면이 참조함', 'a | 외부 참조 1개', 'b | 외부 참조 2개 · 찾지 못함 1개']));
  pick('외부 참조', 'bind');
  pick('파일 형식', 'dwg-AC1024');
  pick('파일 이름', '{번호}_{이름}');
  // 두 도면의 번호가 같다: 겹친 이름을 말하고 만들지 않는다
  expect([states(), button('묶음 만들기').disabled, box().querySelectorAll('[role=alert]')[0]!.textContent]).toEqual([[' | 결합해 넣는 참조', 'A-1_평면도! | 외부 참조 1개', 'A-1_평면도! | 외부 참조 2개 · 찾지 못함 1개'], true, '새 이름이 겹칩니다. 목록에서 이름을 고치거나 규칙을 바꾸십시오: A-1_평면도.dwg']);
  const name = box().querySelectorAll<HTMLInputElement>('.sd-name input')[2]!;
  name.value = 'A-2';
  name.dispatchEvent(new Event('change'));
  button('묶음 만들기').click();
  await vi.waitFor(() => expect(states()).toEqual([' | 결합해 넣는 참조', 'A-1_평면도 | 완료', 'A-2 | 내지 않음']));
  expect(asked).toEqual(['a.dwg', 'b.dwg'].map((n) => ({ name: n, refs: ['배경.dwg'], job: { bind: true, purge: false, paths: [] }, target: { format: 'dwg', version: 'AC1024' } })));
  expect(box().querySelector('[role=status]')!.textContent).toBe('도면 2개 가운데 1개를 만들고, 다시 읽어 처음 도면과 같은 것을 확인했습니다. 1개는 하지 못했습니다. 까닭은 목록에 있습니다. 찾지 못했거나 함께 넣지 않은 참조와 그림이 1개 있습니다. 목록에 적습니다.');
  [...box().querySelectorAll<HTMLButtonElement>('.bt-more')][2]!.click();
  expect(box().querySelectorAll('.bt-detail')[2]!.textContent).toContain('그 밖에 달라진 것 3개');
  button('ZIP으로 저장').click();
  await vi.waitFor(() => expect(saved.map((s) => s.name)).toEqual(['A-1_평면도.dwg', '보낸목록.csv', '보낼묶음.zip']));
  const list = saved[1]!.text;
  expect(['a.dwg,A-1_평면도.dwg,완료', '외부 참조를 결합함 1', '도면층 2', 'b.dwg,,내지 않음', '없음\\X.dwg', '회사.shx', '배경.dwg,,뺌', '메모.txt,,뺌,도면이 쓰지 않음'].filter((t) => !list.includes(t))).toEqual([]);
  // 고르기를 바꾸면 옛 결과는 저장할 수 없다
  pick('외부 참조', 'with');
  expect([button('ZIP으로 저장').disabled, button('묶음 만들기').disabled]).toEqual([true, false]);
});
