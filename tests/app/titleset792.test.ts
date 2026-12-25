// @vitest-environment jsdom
/** 792차: 여러 도면 표제란 고치기 창(TITLESET) — 도면을 넣고, 표의 칸을 고치고, 채우고, 바꿀 곳을 고르고, 새 파일을 내고, 창을 닫았다 열어도 남는지 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BatchResult } from '../../src/app/engine';
import { openTitleSet, whyOf } from '../../src/app/titleset-ui';
import type { TitleFile } from '../../src/app/titleset';
import type { DrawingEdits } from '../../src/edit/batch/job';
import type { TitleReport } from '../../src/worker/protocol';

const asked = vi.hoisted(() => [] as { name: string; edits: unknown; target: unknown }[]);
const saved = vi.hoisted(() => [] as unknown[]);
vi.mock('../../src/app/fontstore', () => ({ loadFonts: async () => [] }));
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), download: (_: Blob, name: string) => void saved.push(name) }));
vi.mock('../../src/edit/transmit/zip', () => ({
  async zipBlobs(files: { name: string }[]): Promise<Blob[]> {
    saved.push(files.map((f) => f.name));
    return [new Blob()];
  },
}));
vi.mock('../../src/app/engine', async (orig) => ({
  ...(await orig<object>()),
  EngineClient: class {
    cancel(): boolean {
      return false;
    }
    async titles(name: string): Promise<TitleReport> {
      const source = { format: 'dwg', version: name === 'c.dwg' ? 'AC1021' : 'AC1032', binary: false } as const;
      const n = name === 'a.dwg' ? 120 : 1;
      const rows = Array.from({ length: n }, (_, i) => ({ place: i ? `배치 ${i}` : '', inBlock: false, block: '표제란', handle: `A${i}`, locked: i === 1, cells: [{ at: `A${i}:0`, tag: 'NO', value: `${i}` }, { at: `A${i}:1`, tag: 'NOTE', value: '가\n나', many: true as const }, { at: `A${i}:2`, tag: 'DATE', value: '오늘', hold: 'field' as const, hidden: true as const }] }));
      return { source, rows, xrefs: name === 'b.dwg' ? ['도곽'] : [], ...(name === 'c.dwg' ? { refused: { why: 'version' as const } } : {}) };
    }
    async batch(name: string, _: ArrayBuffer, edits: DrawingEdits, target: unknown): Promise<BatchResult> {
      asked.push({ name, edits, target });
      const change = (at: string, after: string, more: object = {}) => ({ kind: 'text' as const, place: '', inBlock: false, at, before: `앞 ${at}`, after, n: 1, ...more });
      const changes = target ? edits.cells!.map((c) => change(c.at, c.value)) : name === 'a.dwg' ? [change('T1', '뒤'), change('A0:0', '뒤'), change('T2', '뒤', { why: 'locked' }), ...Array.from({ length: 110 }, (_, i) => change(`U${i}`, '뒤'))] : [];
      return { data: target && name === 'a.dwg' ? new Uint8Array(4) : null, report: { source: { format: 'dwg', version: 'AC1032', binary: false }, wrote: null, changes, xrefs: [], read: [], warnings: [], ...(target && name === 'b.dwg' ? { refused: { why: 'differs' as const, extra: [], other: 2, missed: [change('Z', '못 넣은 글')] } } : {}) } };
    }
  },
}));
afterEach(() => document.body.replaceChildren());

const box = (): HTMLElement => document.querySelector('.ts')!;
const button = (name: string): HTMLButtonElement => [...box().querySelectorAll('button')].find((b) => b.textContent === name)!;
const field = (name: string): HTMLInputElement => [...box().querySelectorAll('label')].find((l) => l.querySelector('span')?.textContent === name)!.querySelector('input,select')!;
const states = (): string[] => [...box().querySelectorAll('.ts-files .bt-state')].map((e) => e.textContent!);
const said = (): string => box().querySelector('[role=status]')!.textContent!;
const type = (el: HTMLInputElement, v: string): void => {
  el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
const cells = (row: number): HTMLElement[] => [...box().querySelectorAll('tbody tr')[row]!.querySelectorAll('td')];

describe('여러 도면의 표제란 창', () => {
  it('넣은 도면을 표로 보이고, 고친 칸과 고른 곳만 새 파일로 낸다', async () => {
    const app = { active: undefined, cmd: { print: vi.fn() } } as never;
    openTitleSet(app);
    expect([button('새 파일 만들기').disabled, box().querySelectorAll('fieldset:not([hidden])').length]).toEqual([true, 0]);
    const input = box().querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: ['b.dwg', 'a.dwg', 'c.dwg', '메모.txt'].map((n) => Object.assign(new File(['1'], n), { arrayBuffer: async () => new ArrayBuffer(1) })) });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(states()).toEqual(['속성 블록 120개', '속성 블록 1개', '내지 않음']));
    expect(said()).toBe('도면 3개를 넣었습니다. 도면이 아닌 파일 1개는 뺐습니다. 속성 블록 122개를 읽었습니다. 1개는 낼 수 없습니다. 까닭은 목록에 있습니다.');
    // 표: 열 이름과 줄 이름이 있고, 고칠 수 없는 칸은 글이다. 나머지 줄은 이어 붙인다
    const rows = (): number => box().querySelectorAll('tbody tr').length;
    expect([[...box().querySelectorAll('thead th')].map((e) => e.textContent), rows(), cells(0).map((e) => e.querySelector('input,textarea')?.tagName ?? e.textContent), cells(1).map((e) => e.textContent)]).toEqual([['도면', 'NO', 'NOTE', 'DATE'], 100, ['INPUT', 'TEXTAREA', '오늘필드가 정하는 값숨긴 속성'], ['1잠긴 도면층', '가\n나잠긴 도면층', '오늘필드가 정하는 값숨긴 속성']]);
    button('21개 더 보기').click();
    expect(rows()).toBe(121);
    // 칸을 고치면 처음 값이 아래에 남고, 되돌리면 사라진다. Enter는 아래 줄의 같은 칸으로 간다(잠긴 줄은 건너뜀)
    const first = cells(0)[0]!.querySelector('input')!;
    type(first, 'A-1');
    expect([cells(0)[0]!.textContent, cells(0)[0]!.hasAttribute('data-changed'), states()[0]]).toEqual(['처음 값 0', true, '속성 블록 120개 · 고친 칸 1개']);
    first.focus();
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(cells(2)[0]!.querySelector('input'));
    type(first, '0');
    expect([cells(0)[0]!.textContent, states()[0], button('고친 칸 모두 되돌리기').disabled]).toEqual(['', '속성 블록 120개', true]);
    // 번호: 숫자가 없으면 말하고, 표시를 뗀 줄은 건너뛴다. 펴 둔 줄은 그대로 펴져 있다
    type(field('값이나 첫 번호'), 'A');
    button('차례로 번호').click();
    expect([box().querySelector('[role=alert]')!.textContent, said()]).toEqual(['번호를 매기려면 숫자가 든 값을 넣으십시오(예: A-101).', '']);
    type(field('값이나 첫 번호'), 'A-101');
    box().querySelectorAll('tbody tr')[2]!.querySelector<HTMLInputElement>('th input')!.click();
    button('차례로 번호').click();
    expect([said(), rows(), [0, 3, 120].map((i) => cells(i)[0]!.querySelector('input')!.value)]).toEqual(['칸 119개에 번호를 매겼습니다.', 121, ['A-101', 'A-102', 'A-219']]);

    // 바꿀 곳: 잠긴 것과 표에서 고친 칸은 고를 수 없고, 푼 것은 빠진다
    type(field('찾을 문자'), '앞');
    button('바꿀 곳 찾기').click();
    await vi.waitFor(() => expect(said()).toBe('바꿀 곳 112곳을 찾았습니다. 1개는 낼 수 없습니다. 까닭은 목록에 있습니다.'));
    const hits = (): HTMLInputElement[] => [...box().querySelectorAll<HTMLInputElement>('.ts-found input')];
    expect([hits().length, hits().slice(0, 3).map((x) => [x.checked, x.disabled]), box().querySelector('.ts-found li:nth-child(3)')!.textContent]).toEqual([100, [[true, false], [false, true], [false, true]], '모형 · 문자 · 표에서 고친 칸앞 A0:0 → 뒤']);
    button('모두 풀기').click();
    expect(states()[0]).toBe('속성 블록 120개 · 고친 칸 118개');
    hits()[0]!.click();
    expect(states()[0]).toBe('속성 블록 120개 · 고친 칸 118개 · 바뀔 문자 1곳');

    asked.length = 0;
    button('새 파일 만들기').focus();
    button('새 파일 만들기').click();
    expect(document.activeElement).toBe(button('멈추기'));
    await vi.waitFor(() => expect(states()).toEqual(['바꾼 문자 118곳 · 완료', '내지 않음', '내지 않음']));
    expect([asked.map((a) => [a.name, a.target, (a.edits as DrawingEdits).only]), said()]).toEqual([[['a.dwg', 'same', ['T1']], ['b.dwg', 'same', []]], '도면 1개를 새 파일로 냈습니다. 2개는 낼 수 없습니다. 까닭은 목록에 있습니다.']);
    const more = [...box().querySelectorAll<HTMLButtonElement>('.ts-files .bt-more')];
    more[1]!.click();
    more[2]!.click();
    expect([...box().querySelectorAll('.ts-files .bt-detail:not([hidden]) p')].map((p) => p.textContent)).toEqual(['다시 읽어 비교하니 고치지 않은 것이 달라져 있습니다.', '넣은 문자가 그대로 남지 않음: 못 넣은 글', '그 밖에 달라진 것 2개', 'AutoCAD 2018 DWG', '외부 참조 안의 문자는 그 파일을 넣어야 바뀝니다. 도곽', 'AutoCAD 2007 DWG 형식으로는 쓸 수 없습니다. 「여러 도면 바꾸기」에서 버전을 바꾼 뒤 넣으십시오.', 'AutoCAD 2007 DWG']);
    // 낸 뒤에 더 고치면 낸 파일은 지금의 표와 달라 저장할 수 없다
    expect(button('ZIP으로 저장').disabled).toBe(false);
    type(cells(0)[0]!.querySelector('input')!, 'B');
    expect([button('ZIP으로 저장').disabled, button('새 파일 만들기').disabled]).toEqual([true, false]);
    type(cells(0)[0]!.querySelector('input')!, 'A-101');
    button('ZIP으로 저장').click();
    await vi.waitFor(() => expect(saved).toEqual([['a.dwg', '결과.csv', '바뀐문자.csv'], '고친도면.zip']));

    // 창을 닫았다 열어도 남는다. CSV를 들이면 표가 바뀐다
    document.querySelector('.dialog-back')!.remove();
    openTitleSet(app);
    openTitleSet(app);
    expect([document.querySelectorAll('.ts').length, states()[0], cells(0)[0]!.querySelector('input')!.value, field('찾을 문자').value]).toEqual([1, '바꾼 문자 118곳 · 완료', 'A-101', '앞']);
    const csv = box().querySelector<HTMLInputElement>('input[accept^=".csv"]')!;
    const drop = async (text: string): Promise<void> => {
      Object.defineProperty(csv, 'files', { configurable: true, value: [{ arrayBuffer: async () => new TextEncoder().encode(text).buffer }] });
      csv.dispatchEvent(new Event('change'));
    };
    await drop("파일,배치,블록,핸들,NO,NOTE\r\na.dwg,,표제란,'A0,C-1,\"다\n라\"\r\n");
    await vi.waitFor(() => expect(said()).toBe('칸 2개를 고쳤습니다.'));
    expect([cells(0)[0]!.querySelector('input')!.value, cells(0)[1]!.querySelector('textarea')!.value]).toEqual(['C-1', '다\n라']);
    await drop('이름,값');
    await vi.waitFor(() => expect(box().querySelector('[role=alert]')!.textContent).toContain('이 표의 줄이 없는 파일입니다.'));
  });

  it('내지 않은 까닭을 모두 말한다', () => {
    const told = (more: object): string[] => whyOf({ titles: { source: { format: 'dxf', version: 'AC1014' } }, ...more } as unknown as TitleFile);
    expect([told({}), told({ failure: { info: { message: '무엇', hint: '할 일' }, detail: 'raw' } }), told({ report: { refused: { why: 'lost', lost: [{ code: 'x', message: '객체 3개를 읽지 못해 건너뛰었습니다.' }] } } }), told({ report: { refused: { why: 'loss' }, warnings: [{ code: 'entity.unknown_dropped', message: '모르는 객체', count: 2 }] } })]).toEqual([[], ['무엇', '할 일', 'raw'], ['읽지 못한 것이 있는 도면이라, 새 파일로 내면 그것이 사라집니다.', '객체 3개를 읽지 못해 건너뛰었습니다.'], ['새 파일로 내면 빠지는 것이 있습니다.', '모르는 객체 (2)']]);
    const extra = [{ space: '1층', row: { kinds: ['text'], details: [{ kind: 'text', label: '', from: '가', to: '나' }], motion: null, n: 1, types: [['TEXT', 1]], own: '나', layer: '0' } }];
    expect(told({ report: { refused: { why: 'differs', extra, other: 0, missed: [] } } })[1]).toMatch(/^배치 1층 · .*나/);
  });
});
