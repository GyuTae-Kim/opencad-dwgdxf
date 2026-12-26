// @vitest-environment jsdom
/** 800차: 두 말 도면 창(WORDSET) — 넣고, 옮긴 글을 적거나 들이고, 용어집을 쓰고, 미리 보고, 새 파일을 내고, 창을 닫았다 열어도 남는지 */
import { afterEach, expect, it, vi } from 'vitest';
import { openWordSet } from '../../src/app/wordset-ui';
import { finalizeDocument } from '../../src/core/finalize';
import type { TextEntity } from '../../src/core/model';
import { EditSession } from '../../src/edit/session';
import { TextEngine } from '../../src/text/layout';
import { SheetDoc } from '../titlesheet';
import type { DrawingEdits } from '../../src/edit/batch/job';

const asked = vi.hoisted(() => [] as { name: string; target: unknown; words: unknown }[]);
vi.mock('../../src/app/engine', async (orig) => ({
  ...(await orig<object>()),
  EngineClient: class {
    cancel(): boolean {
      return true;
    }
    shx(): void {}
    async words(name: string): Promise<object> {
      const place = (at: string, text: string, more: object = {}): object => ({ at, kind: 'text', place: '', inBlock: false, layer: '0', text, notes: [], ...more });
      return { source: { format: 'dwg', version: 'AC1032', binary: true }, xrefs: name === '가.dwg' ? ['배경'] : [], idle: 0, places: name === '가.dwg' ? [place('A', '거실'), place('B', '{1>방수<1} 마감', { notes: [{ kind: 'style', text: '방수' }] }), place('C', 'A-101')] : [place('D', '거실', { inBlock: true, place: '문패', uses: 3 })] };
    }
    async batch(name: string, _: ArrayBuffer, edits: DrawingEdits, target: unknown): Promise<object> {
      asked.push({ name, target, words: edits.words });
      const line = (at: string, more: object): object => ({ at, kind: 'text', place: '', inBlock: false, before: '거실', after: 'LIVING', how: 'replace', ...more });
      return { data: target ? new Uint8Array([1]) : null, report: { source: { format: 'dwg', version: 'AC1032', binary: true }, wrote: null, changes: [], xrefs: [], read: [], warnings: [], words: [line('A', name === '가.dwg' ? { over: { by: 'cell', need: 30, room: 20 } } : {})] } };
    }
  },
}));
afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

const box = (): HTMLElement => document.querySelector('.ws')!;
const button = (name: string): HTMLButtonElement => [...box().querySelectorAll('button')].find((b) => b.textContent === name)!;
const status = (): string => box().querySelector('[role=status]')!.textContent!;
const rows = (): string[] => [...box().querySelectorAll('.ws-table tbody tr')].map((r) => `${r.querySelector<HTMLInputElement>('input')!.checked ? 'O' : 'X'} ${r.querySelector('.ws-src')!.textContent} = ${r.querySelector('textarea')!.value}`);
const put = (input: HTMLInputElement, files: File[]): void => {
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  input.dispatchEvent(new Event('change'));
};
const file = (name: string, text = '1'): File => Object.assign(new File([text], name), { arrayBuffer: async () => new TextEncoder().encode(text).buffer });
const pick = (label: string, value: string): void => {
  const s = [...box().querySelectorAll('label')].find((l) => l.firstElementChild!.textContent === label)!.querySelector('select')!;
  s.value = value;
  s.dispatchEvent(new Event('change'));
};
const type = (at: number, value: string): void => {
  const t = box().querySelectorAll('textarea')[at]!;
  t.value = value;
  t.dispatchEvent(new Event('input'));
};

it('글을 모아 보이고, 적은 번역 · 들인 표 · 용어집으로 채운 뒤 넘치는 글을 미리 보고 새 파일을 낸다', async () => {
  const app = { cmd: { print: vi.fn() } };
  openWordSet(app as never);
  expect([button('새 파일 만들기').disabled, box().querySelectorAll('fieldset:not([hidden])').length]).toEqual([true, 0]);
  put(box().querySelector<HTMLInputElement>('input[type=file]')!, [file('가.dwg'), file('나.dwg'), file('로고.png')]);
  await vi.waitFor(() => expect(status()).toBe('도면 2개를 넣었습니다. 도면이 아닌 파일 1개는 뺐습니다. 글 4곳을 3줄로 모았습니다.'));
  // 번호는 옮길 줄이 아니다. 블록 안의 글은 놓인 곳이 모두 바뀐다고 말한다
  expect([rows(), box().querySelector('.ws-table small')!.textContent]).toEqual([['O 거실 = ', 'O {1>방수<1} 마감 = '], '문자 · 2곳 · 도면 2개\n여러 곳에 놓인 블록 안의 글 1곳: 놓인 곳이 모두 바뀜']);
  type(1, 'Waterproof finish');
  expect([box().querySelector('.ws-table .bad:not(:empty)')!.textContent, button('새 파일 만들기').disabled]).toEqual(['표시가 원문과 다름: {1> <1}', true]);
  put(box().querySelector<HTMLInputElement>('input[accept*=xlsx]')!, [file('옮긴.csv', '번호,원문,옮긴 글\n1,거실,LIVING\n2,{1>방수<1} 마감,{1>Waterproof<1} finish\n')]);
  await vi.waitFor(() => expect(status()).toBe('옮긴 글 2줄을 들였습니다.'));
  expect(rows()).toEqual(['O 거실 = LIVING', 'O {1>방수<1} 마감 = {1>Waterproof<1} finish']);

  const name = [...box().querySelectorAll('label')].find((l) => l.firstElementChild!.textContent === '새 용어집의 이름')!.querySelector('input')!;
  name.value = '건축';
  name.dispatchEvent(new Event('input'));
  button('지금 짝을 용어집에 넣기').click();
  expect(status()).toBe('용어집에 2줄을 넣었습니다.');
  type(0, '');
  button('빈 줄 채우기').click();
  expect([status(), rows()[0]]).toEqual(['용어집으로 1줄을 채웠습니다.', 'O 거실 = LIVING']);

  pick('넣는 법', 'below');
  pick('넘치면 폭 줄이기', '0.7');
  button('넣으면 어떻게 되는지 보기').click();
  await vi.waitFor(() => expect(status()).toBe('살펴볼 것이 1곳 있습니다. 「도면에 넣기」의 목록에서 보십시오.'));
  expect([box().querySelector('.ws-found li')!.textContent, asked.map((a) => [a.name, a.target])]).toEqual(['칸을 넘침: 들어갈 자리의 150%가.dwg · 모형 · 문자거실 → LIVING', [['가.dwg', null], ['나.dwg', null]]]);
  expect(asked[1]!.words).toEqual({ pairs: [['거실', 'LIVING']], how: 'below', gap: ' ', limit: 0.7, font: '', locked: false });
  // 고르기를 바꾸면 앞에 본 것은 지금의 것이 아니다
  pick('넣는 법', 'replace');
  expect(box().querySelector<HTMLElement>('.ws-found')!.hidden).toBe(true);
  button('새 파일 만들기').click();
  await vi.waitFor(() => expect(status()).toBe('도면 2개를 새 파일로 냈습니다. 살펴볼 것이 1곳 있습니다. 「도면에 넣기」의 목록에서 보십시오.'));
  expect([button('ZIP으로 저장').disabled, button('새 파일 만들기').disabled]).toEqual([false, true]);
  // 낸 뒤에 고치면 낸 파일은 지금의 것이 아니다
  type(0, 'LOUNGE');
  expect([button('ZIP으로 저장').disabled, button('새 파일 만들기').disabled]).toEqual([true, false]);
  document.body.replaceChildren();
  openWordSet(app as never);
  expect([rows()[0], status()]).toEqual(['O 거실 = LOUNGE', '앞서 낸 파일이 남아 있습니다.']);
});

it('줄을 나눠 자리마다 다르게 적고, 열린 도면에는 바로 적은 뒤 닫은 도면은 목록에서 뺀다', async () => {
  const d = new SheetDoc();
  const [a, b] = [d.text('문', 0, 0), d.mtext('문', 0, 50)];
  finalizeDocument(d.doc);
  const st = { doc: d.doc, gen: 0, saveName: '열림.dwg', session: null as unknown as EditSession };
  st.session = new EditSession(d.doc, () => void st.gen++);
  Object.assign(d.doc.entityIndex.get(b)!, { layer: '창호표' });
  const app = { cmd: { print: vi.fn() }, docs: [st], active: st, text: new TextEngine(null), fontLib: { require: async () => {} } };
  openWordSet(app as never);
  button('목록 비우기').click();
  expect(button('열린 도면에 적기').hidden).toBe(true);
  button('열린 도면 넣기').click();
  await vi.waitFor(() => expect(rows()).toEqual(['O 문 = ']));
  const cut = (): HTMLSelectElement => box().querySelector('.ws-cut select')!;
  expect([...cut().options].map((o) => o.textContent)).toEqual(['나누지 않음', '도면층 (2)', '자리 (2)']);
  cut().value = 'layer';
  cut().dispatchEvent(new Event('change'));
  expect([status(), box().querySelectorAll('.ws-cut').length, document.activeElement === cut()]).toEqual(['원문 하나를 2줄로 나눴습니다.', 1, true]);
  type(0, 'Door');
  type(1, 'DOOR');
  expect(button('새 파일 만들기').disabled).toBe(true);
  button('열린 도면에 적기').click();
  const say = (h: string): string => (d.doc.entityIndex.get(h) as TextEntity).text;
  await vi.waitFor(() => expect(status()).toBe('열린 도면에 글 2곳을 적었습니다. 명령 취소 한 번으로 되돌립니다.'));
  expect([say(a), say(b), button('열린 도면에 적기').disabled]).toEqual(['Door', 'DOOR', true]);
  st.session.undo();
  expect([say(a), say(b)]).toEqual(['문', '문']);
  document.body.replaceChildren();
  app.docs = [];
  openWordSet(app as never);
  expect(box().querySelectorAll('.bt-row').length).toBe(0);
});
