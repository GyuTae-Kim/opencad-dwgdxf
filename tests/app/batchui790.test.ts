// @vitest-environment jsdom
/** 790차: 여러 도면 바꾸기 창(DWGCONVERT) — 파일을 넣고, 바뀔 문자를 보고, 바꾸고, 창을 닫았다 열어도 남는지 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BatchResult } from '../../src/app/engine';
import { openBatch, planOf } from '../../src/app/batch-ui';
import type { DrawingEdits } from '../../src/edit/batch/job';

const asked = vi.hoisted(() => [] as { name: string; edits: unknown; target: unknown }[]);
vi.mock('../../src/app/fontstore', () => ({ loadFonts: async () => [] }));
vi.mock('../../src/app/engine', async (orig) => ({
  ...(await orig<object>()),
  EngineClient: class {
    cancel(): boolean {
      return false;
    }
    async batch(name: string, _: ArrayBuffer, edits: DrawingEdits | null, target: unknown): Promise<BatchResult> {
      asked.push({ name, edits, target });
      const n = name === 'a.dwg' ? 130 : 0;
      const changes = Array.from({ length: n }, (_, i) => ({ kind: 'text' as const, place: i ? 'A3' : '', inBlock: i > 0, at: String(i), before: `앞 ${i}`, after: `뒤 ${i}`, n: 1, ...(i === 129 ? { why: 'locked' as const } : {}) }));
      return { data: target && n ? new Uint8Array(4) : null, report: { source: { format: 'dwg', version: 'AC1032', binary: false }, wrote: target && n ? { format: 'dwg', version: 'AC1032' } : null, changes, xrefs: [], read: [], warnings: [] } };
    }
  },
}));
afterEach(() => document.body.replaceChildren());

describe('여러 도면 바꾸기 창', () => {
  it('고른 규칙대로 보고 바꾼다. 바뀔 문자는 끝까지 볼 수 있고, 창을 닫았다 열어도 목록과 결과가 남는다', async () => {
    const app = { active: undefined, cmd: { print: vi.fn() } } as never;
    openBatch(app);
    const box = (): HTMLElement => document.querySelector('.bt')!;
    const button = (name: string): HTMLButtonElement => [...box().querySelectorAll('button')].find((b) => b.textContent === name)!;
    const field = (name: string): HTMLInputElement => [...box().querySelectorAll('label')].find((l) => l.textContent === name)!.querySelector('input')!;
    const states = (): string[] => [...box().querySelectorAll('.bt-state')].map((e) => e.textContent!);
    expect([button('바뀔 문자 보기').disabled, button('바꾸기 시작').disabled, button('ZIP으로 저장').disabled]).toEqual([true, true, true]);
    const input = box().querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: ['a.dwg', 'b.dwg', '메모.txt'].map((n) => Object.assign(new File(['1'], n), { arrayBuffer: async () => new ArrayBuffer(1) })) });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(box().querySelectorAll('.bt-row')).toHaveLength(2));
    expect(box().querySelector('[role=status]')!.textContent).toBe('도면 2개를 넣었습니다. 도면이 아닌 파일 1개는 뺐습니다.');
    // 읽은 형식 그대로인데 바꿀 글이 없으면 할 일이 없다
    expect(button('바꾸기 시작').disabled).toBe(true);
    const find = field('찾을 문자');
    find.value = '앞';
    find.dispatchEvent(new Event('input', { bubbles: true }));
    button('바뀔 문자 보기').click();
    await vi.waitFor(() => expect(states()).toEqual(['바뀔 문자 129곳 · 그대로 두는 문자 1곳', '바뀔 문자 없음']));
    box().querySelector<HTMLButtonElement>('.bt-more')!.click();
    const lines = (): number => box().querySelectorAll('.bt-detail li').length;
    expect(lines()).toBe(100);
    button('30개 더 보기').click();
    expect([lines(), box().querySelector('.bt-detail li')!.textContent, box().querySelector('.bt-detail li:last-child')!.textContent]).toEqual([130, '모형 · 문자앞 0 → 뒤 0', '블록 A3 · 문자 · 잠긴 도면층이라 그대로 둠앞 129 → 뒤 129']);
    button('바꾸기 시작').focus();
    button('바꾸기 시작').click();
    // 숨은 단추에 초점을 두고 가지 않는다
    expect(document.activeElement).toBe(button('멈추기'));
    await vi.waitFor(() => expect(states()).toEqual(['바꾼 문자 129곳 · 그대로 두는 문자 1곳 · 완료', '바꿀 문자가 없음']));
    await vi.waitFor(() => expect(document.activeElement).toBe(button('바꾸기 시작')));
    openBatch(app);
    expect(document.querySelectorAll('.bt')).toHaveLength(1);
    expect(asked.map((a) => [a.name, a.target])).toEqual([['a.dwg', null], ['b.dwg', null], ['a.dwg', 'same'], ['b.dwg', 'same']]);
    document.querySelector('.dialog-back')!.remove();
    openBatch(app);
    expect([states().length, button('ZIP으로 저장').disabled, field('찾을 문자').value]).toEqual([2, false, '앞']);
  });
  it('고른 형식과 규칙이 할 일이 된다', () => {
    const desk = { finds: [{ find: '가', to: '' }, { find: '', to: '나' }], attribs: [{ block: '', tag: ' ', value: 'x' }], matchCase: false, wholeWord: true, kinds: new Set(['dim', 'text']), blocks: true, locked: false, format: 'dxf-AC1009', pdf: true, range: 'model', color: 'mono' } as never;
    expect(planOf(desk)).toEqual({ edits: { attribs: [], finds: [{ find: '가', to: '', matchCase: false, wholeWord: true }], kinds: ['text', 'dim'], blocks: true, locked: false }, target: { format: 'dxf', version: 'AC1009' }, pdf: { range: 'model', color: 'mono' } });
  });
});
