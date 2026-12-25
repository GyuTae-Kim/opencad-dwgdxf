// @vitest-environment jsdom
/** 796차: 글로 적은 표제란의 칸 찍기 창과, 표제란 고치기 창에서 찍은 자리로 다시 읽기 · 보낼 묶음의 설정 기억 · 여러 도면 비교의 해치와 특성 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DiffWhat, TitleReport } from '../../src/worker/protocol';
import type { SheetView, TitleMap } from '../../src/edit/batch/drawntitle';
import type { TitleRow } from '../../src/edit/batch/titles';
import { keptMaps } from '../../src/app/titlemaps';
import { mapFrom } from '../../src/app/titlepick-ui';
import { openCompareSet } from '../../src/app/compareset-ui';
import { openSendSet } from '../../src/app/sendset-ui';
import { openTitleSet } from '../../src/app/titleset-ui';

const VIEW: SheetView = {
  place: '배치 1',
  ratio: 0.7,
  paper: false,
  lines: [0.6, 0, 1, 0, 0.6, 0.1, 1, 0.1],
  words: ([['A-101', 0.7, 0.05], ['1층\n평면도', 0.9, 0.05], ['거실', 0.2, 0.5]] as const).map(([text, x, y], i) => ({ text, x, y, h: 0.01, q: 0, anchor: 0 as const, box: [x, y - 0.01, x + 0.05, y + 0.01], lined: i < 2, seat: [x - 0.1, 0, x + 0.1, 0.1] })),
  cells: [{ tag: '도면번호', role: 'number', box: [0.8, 0, 1, 0.1], lined: true }, { tag: '작성', box: [0.6, 0, 0.8, 0.1], lined: true }],
};
const asked = vi.hoisted(() => ({ diff: [] as unknown[], sheet: [] as unknown[] }));
vi.mock('../../src/app/fontstore', () => ({ loadFonts: async () => [] }));
vi.mock('../../src/app/engine', async (orig) => ({
  ...(await orig<object>()),
  EngineClient: class {
    cancel = (): boolean => false;
    async titles(name: string): Promise<TitleReport> {
      const maps = keptMaps();
      const row = (value: string, unsure: string[], mapped: boolean): TitleRow => ({ place: '배치 1', inBlock: false, block: '*TITLE*', handle: 'A', locked: false, cells: [{ at: 'A1', tag: '도면번호', value, role: 'number' }], drawn: { space: '*PAPER_SPACE', handles: ['A'], box: { minX: 0, minY: 0, maxX: 1, maxY: 1 }, boxes: [], unsure, sheet: 0, ...(mapped ? { mapped } : {}) } }) as TitleRow;
      return { source: { format: 'dwg', version: 'AC1032', binary: false }, xrefs: [], sheets: [{ space: '*PAPER_SPACE', place: '배치 1', read: name === 'a.dwg' }], rows: name === 'a.dwg' ? [row(maps.length ? 'A-101' : '잘못', maps.length ? [] : ['날짜'], maps.length > 0)] : [] };
    }
    async titleSheet(...a: unknown[]): Promise<SheetView> {
      asked.sheet.push([a[0], a[2]]);
      return VIEW;
    }
    async needs() {
      const title = (no: string) => ({ place: '', inBlock: false, block: '*TITLE*', handle: no, locked: false, cells: [{ at: no, tag: '도면번호', value: no, role: 'number' }], drawn: { space: '*MODEL_SPACE', handles: [], box: {}, boxes: [], unsure: [], sheet: 0 } });
      return { source: { format: 'dwg', version: 'AC1032', binary: false }, refs: [], files: [], shx: [], ttf: [], sheets: [], titles: [title('A-1'), title('A-2')] };
    }
    async diff(_: unknown, __: unknown, what: DiffWhat) {
      asked.diff.push(what);
      return { same: true, spaces: [], added: [], removed: [], unseen: false, hidden: 0, units: null };
    }
  },
}));
beforeEach(() => localStorage.clear());
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const app = (): never => ({ active: undefined, docs: [], cmd: { print: vi.fn() } }) as never;
const files = (names: string[]) => names.map((n) => Object.assign(new File(['1'], n), { arrayBuffer: async () => new ArrayBuffer(1) }));
const put = (box: Element, names: string[]): void => {
  const input = box.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { configurable: true, value: files(names) });
  input.dispatchEvent(new Event('change'));
};
const button = (box: Element, name: string): HTMLButtonElement => [...box.querySelectorAll('button')].find((b) => b.textContent === name)!;
const pick = (s: HTMLSelectElement, value: string): void => {
  s.value = value;
  s.dispatchEvent(new Event('change'));
};

it('찍을 도면을 펼쳐 목록이나 그림에서 고르면, 자리표를 기억하고 다시 읽는다', async () => {
  openTitleSet(app());
  const box = document.querySelector('.ts')!;
  put(box, ['a.dwg', 'b.dwg']);
  const states = (): string[] => [...box.querySelectorAll('.ts-files .bt-state')].map((e) => e.textContent!);
  await vi.waitFor(() => expect(states()).toEqual(['글로 적은 표제란 1개', '속성 블록 0개']));
  expect([box.querySelector('[role=status]')!.textContent, box.querySelector('tbody th')!.textContent]).toEqual(['도면 2개를 넣었습니다. 글로 적은 표제란 1개를 짐작해 읽었습니다.', 'a.dwg배치 1글에서 짐작함 · 읽지 못한 칸: 날짜']);
  const own = [...box.querySelectorAll('fieldset')].find((f) => f.querySelector('legend')!.textContent === '글로 적은 표제란')!;
  expect([...own.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['a.dwg · 배치 1 · 잘못', 'b.dwg · 배치 1 — 찾지 못함']);
  expect([button(own, '자리표 내보내기').disabled, button(own, '자리표 지우기').disabled]).toEqual([true, true]);
  button(own, '칸 찍기…').click();
  await vi.waitFor(() => expect(document.querySelector('.tp')).not.toBeNull());
  const tp = document.querySelector('.tp')!;
  const fields = [...tp.querySelectorAll('select')];
  expect([asked.sheet, fields.map((s) => s.getAttribute('aria-label')), [...fields[0]!.options].map((o) => o.textContent), button(tp, '이 자리로 읽기').disabled]).toEqual([[['a.dwg', 0]], ['도면 번호', '도면 이름', '개정', '날짜', '축척', '작성'], ['지금 읽은 대로: 1층 평면도', '이 칸은 읽지 않음', 'A-101', '1층 평면도', '거실'], true]);
  // 그림을 누르면 고른 칸에 그 자리의 글이 든다. 칸 안의 빈 데를 눌러도 같다
  const svg = tp.querySelector('svg')!;
  vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 1000, height: 700 } as DOMRect);
  svg.dispatchEvent(new MouseEvent('click', { clientX: 650, clientY: 690, bubbles: true }));
  // 그림에서 찍으면 아직 찾지 못한 다음 칸으로 간다
  expect([fields[0]!.selectedOptions[0]!.textContent, tp.querySelectorAll('rect').length, tp.querySelector('.tp-zoom p')!.textContent, tp.querySelectorAll<HTMLInputElement>('input')[1]!.checked]).toEqual(['A-101', 2, '찍을 칸: 도면 이름', true]);
  pick(fields[1]!, '1');
  pick(fields[5]!, 'none');
  button(tp, '이 자리로 읽기').click();
  await vi.waitFor(() => expect(box.querySelector('tbody th')!.textContent).toBe('a.dwg배치 1찍어 둔 자리에서 읽음'));
  expect([document.querySelector('.tp'), keptMaps()]).toEqual([null, [{ ratio: 0.7, paper: false, cells: [{ tag: '도면번호', role: 'number', box: VIEW.words[0]!.seat, lined: true }, { tag: expect.any(String), role: 'name', box: VIEW.words[1]!.seat, lined: true }, { tag: '작성', box: [0.6, 0, 0.8, 0.1], lined: true, off: true }] }]]);
  button(own, '자리표 지우기').click();
  await vi.waitFor(() => expect([keptMaps(), box.querySelector('tbody th')!.textContent]).toEqual([[], 'a.dwg배치 1글에서 짐작함 · 읽지 못한 칸: 날짜']));
});

it('바꾼 것이 없으면 자리표를 짓지 않는다', () => {
  const now = VIEW.cells[0];
  expect([mapFrom(VIEW, [{ role: 'number', tag: 'NO', now, pick: 'auto' }, { role: 'date', tag: 'DATE', now: undefined, pick: 'none' }]), mapFrom(VIEW, [{ tag: 'X', now: undefined, pick: 2 }])]).toEqual([null, { ratio: 0.7, paper: false, cells: [{ tag: 'X', box: VIEW.words[2]!.seat, lined: false }] } satisfies TitleMap]);
});

it('보낼 묶음의 설정은 다음에 열어도 같다. 표제란이 여럿인 도면은 첫 것으로 이름을 짓고, 처음 이름 그대로라고 하지 않는다', async () => {
  openSendSet(app());
  const s = (label: string): HTMLSelectElement => document.querySelector(`.sd select[aria-label="${label}"]`)!;
  pick(s('외부 참조'), 'bind');
  pick(s('파일 형식'), 'dwg-AC1024');
  pick(s('파일 이름'), 'own');
  const rule = document.querySelector<HTMLInputElement>('.sd input[aria-label="이름의 규칙"]')!;
  rule.value = 'X-{번호}';
  rule.dispatchEvent(new Event('input'));
  put(document.querySelector('.sd')!, ['모음.dwg']);
  const name = (): HTMLInputElement | null => document.querySelector('.sd-name input');
  await vi.waitFor(() => expect([name()?.value, document.querySelector('.sd .bt-state')!.textContent]).toEqual(['X-A-1', '']));
  expect(document.querySelector('.sd')!.textContent).toContain('글로 적은 표제란 2개는 칸의 이름과 선으로 짐작해 읽었습니다.');
  document.body.replaceChildren();
  openSendSet(app());
  expect([s('외부 참조').value, s('파일 형식').value, s('파일 이름').value, document.querySelector<HTMLInputElement>('.sd input[aria-label="이름의 규칙"]')!.value]).toEqual(['bind', 'dwg-AC1024', 'own', 'X-{번호}']);
});

it('여러 도면 비교에서 해치와 특성까지 볼지 고르고, 바꾸면 다시 비교한다', async () => {
  openCompareSet(app());
  const box = document.querySelector('.cs')!;
  put(box.querySelector('[data-side=before]')!, ['a.dwg']);
  await vi.waitFor(() => expect(box.querySelectorAll('.bt-row')).toHaveLength(1));
  put(box.querySelector('[data-side=after]')!, ['a.dwg']);
  await vi.waitFor(() => expect(box.querySelector('.bt-row .was')).not.toBeNull());
  const check = (name: string): HTMLInputElement => [...box.querySelectorAll('label')].find((l) => l.textContent === name)!.querySelector('input')!;
  button(box, '비교 시작').click();
  await vi.waitFor(() => expect(asked.diff).toEqual([{ props: 0, hatch: false }]));
  await vi.waitFor(() => expect([button(box, '비교 시작').hidden, button(box, '비교 시작').disabled]).toEqual([false, true]));
  check('해치').click();
  check('특성').click();
  expect([button(box, '비교 시작').disabled, box.querySelector('[role=status]')!.textContent]).toEqual([false, '비교할 것을 바꿨습니다. 「비교 시작」을 누르면 다시 비교합니다.']);
  button(box, '비교 시작').click();
  await vi.waitFor(() => expect(asked.diff.at(-1)).toEqual({ props: 127, hatch: true }));
  document.body.replaceChildren();
  openCompareSet(app());
  expect([...document.querySelectorAll<HTMLInputElement>('.cs-what input')].map((x) => x.checked)).toEqual([true, true]);
});
