// @vitest-environment jsdom
/** 801차: 배치 한꺼번에 만들기 창(LAYOUTSET) — 고른 객체로 자리를 넣고, 되풀이하고, 넘치는 축척을 고치고, 글의 꼴과 번호를 바꾸고, 만들고, 되돌리기. 모형에서 네모를 이어 그리기 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openLayoutSet } from '../../src/app/layoutset-ui';
import { finalizeDocument } from '../../src/core/finalize';
import { type InsertEntity, tableKey } from '../../src/core/model';
import { EditSession } from '../../src/edit/session';
import { TextEngine } from '../../src/text/layout';
import { LayoutDoc } from '../layoutsheet';
import { pickerOf } from './nestmodel';

// 그림은 그리지 않는다(jsdom에는 캔버스가 없다)
beforeEach(() => void vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null));
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
  localStorage.clear();
});

const box = (): HTMLElement => document.querySelector('.ls')!;
const button = (name: string): HTMLButtonElement => [...document.querySelectorAll('.dialog button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name) as HTMLButtonElement;
const status = (): string => box().querySelector('[role=status]')!.textContent!;
const rows = (): string[] => [...box().querySelectorAll('.ls-row')].map((r) => [...r.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input[type=text], select')].map((i) => i.value).join('|'));
const sheets = (): string[] => [...box().querySelectorAll('.ls-table tbody tr')].map((r) => [...r.querySelectorAll<HTMLInputElement>('input[type=text]')].map((i) => i.value).join('|'));
const field = (label: string): HTMLInputElement => [...box().querySelectorAll('label')].find((l) => l.firstElementChild?.textContent === label)!.querySelector('input, select')!;
const change = (i: HTMLInputElement | HTMLSelectElement, value: string): void => {
  i.value = value;
  i.dispatchEvent(new Event('change', { bubbles: true }));
};

function open(d: LayoutDoc) {
  finalizeDocument(d.doc);
  const st = { doc: d.doc, gen: 0, saveName: '가.dwg', scenes: new Map(), layers: new Map(), selection: new Set<string>(), space: '*MODEL_SPACE', session: null as unknown as EditSession };
  st.session = new EditSession(d.doc, () => void st.gen++);
  const app = { active: st, docs: [st], text: new TextEngine(null), cmd: { print: vi.fn() }, edits: { flush: async () => {} }, ensureScene: async () => {}, pickerFor: (): ReturnType<typeof pickerOf> | null => null, run: vi.fn(), ui: { refreshLayouts: vi.fn() } };
  return { st, app: app as unknown as Parameters<typeof openLayoutSet>[0] & typeof app };
}

it('고른 네모로 자리를 넣고 되풀이한 뒤, 넘치는 축척을 들어가는 것으로 바꾸고 번호와 글의 꼴을 고쳐 배치를 만들고 한 번에 되돌린다', async () => {
  const d = new LayoutDoc();
  d.layer('뷰포트', { plot: true });
  d.frame([[10, 30, 410, 290]], 100);
  const rect = d.rect([0, 0, 30000, 20000]);
  d.text('지상 1층 평면도', 9000, -500 + 700, { h: 500 });
  const { st, app } = open(d);
  await openLayoutSet(app);
  expect([rows(), button('배치 만들기').disabled, field('첫 도면 번호').value, field('배치 이름의 규칙').value]).toEqual([[], true, 'A-110', '{번호} {이름}']);
  button('고른 객체의 둘레 넣기').click();
  expect(status()).toBe('모형에서 닫힌 네모나 블록을 먼저 고르십시오.');
  st.selection.add(rect);
  button('고른 객체의 둘레 넣기').click();
  expect([rows(), sheets()]).toEqual([['지상 1층 평면도|100|'], ['A-110|지상 1층 평면도|A-110 지상 1층 평면도']]);
  button('같은 크기로 되풀이: 자리 1').click();
  await vi.waitFor(() => expect(button('더하기')).toBeTruthy());
  const ask = [...document.querySelectorAll<HTMLInputElement>('.dialog input[type=text]')].filter((i) => !box().contains(i));
  expect(ask.map((i) => i.value)).toEqual(['2', '1', '30000', '20000']);
  ask[2]!.value = '40000';
  button('더하기').click();
  await vi.waitFor(() => expect(rows()).toEqual(['지상 1층 평면도|100|', '지상 2층 평면도|100|']));
  change(box().querySelectorAll<HTMLSelectElement>('.ls-row select')[1]!, '50');
  expect([box().querySelector('.ls-row .bad')!.textContent, button('배치 만들기').disabled]).toEqual(['1/50에는 들어가지 않습니다.1/100로 바꾸기넘치는 대로 만들기', true]);
  button('자리 2의 축척을 1/100로 바꾸기').click();
  // 칸을 고쳐도 옆 칸은 그대로 있다: Tab으로 옮겨 갈 칸이 사라지지 않는다
  const [name, next] = [...box().querySelectorAll<HTMLInputElement>('.ls-row input[type=text]')];
  change(name!, '지상 1층 평면도 ');
  expect(next!.isConnected).toBe(true);
  change(name!, '지상 1층 평면도');
  change(field('첫 도면 번호'), 'S-09');
  const words = [...box().querySelectorAll<HTMLInputElement>('.ls-texts input')];
  expect(words.map((i) => i.value)).toEqual(['{이름}  S={축척:}', '{번호}', '{이름}', '{축척}', '{날짜.}', '3']);
  change(words[5]!, '0');
  change(field('날짜'), '2027-01-02');
  expect(sheets()).toEqual(['S-09|지상 1층 평면도|S-09 지상 1층 평면도', 'S-10|지상 2층 평면도|S-10 지상 2층 평면도']);
  button('배치 만들기').click();
  await vi.waitFor(() => expect(status()).toBe('배치 2개를 만들었습니다: S-09 지상 1층 평면도, S-10 지상 2층 평면도. 뷰포트는 인쇄하지 않는 도면층 VIEWPORT에 두었습니다. 명령 취소 한 번으로 되돌립니다.'));
  const made = d.doc.blocks.get(tableKey(d.doc.layouts.at(-1)!.blockName))!.entities.find((e) => e.type === 'INSERT') as InsertEntity;
  expect([made.attribs.map((a) => a.text), button('배치 만들기').disabled, box().querySelector('.ls-row p')!.textContent]).toEqual([['S-10', '지상 2층 평면도', '1/100', '2027.01.02', '0'], true, '이미 배치에 있는 자리: S-09 지상 1층 평면도']);
  // 적은 번호는 이어지고, 꺼진 단추의 초점은 창 안에 남는다
  expect([field('첫 도면 번호').value, box().contains(document.activeElement)]).toEqual(['S-11', true]);
  st.session.undo();
  expect(d.doc.layouts.map((l) => l.name)).toEqual(['Model', '배치 1']);
});

it('모형에서 네모를 이어 그리면 두 귀와 세 귀로 자리가 더해지고, 창을 다시 열어도 남는다', async () => {
  const d = new LayoutDoc().frame([[10, 30, 410, 290]], 100);
  const { app } = open(d);
  const said: object[] = [{ point: { x: 0, y: 0 } }, { point: { x: 20000, y: 10000 } }, { point: { x: 5, y: 5 } }, { point: { x: 5, y: 9 } }, { keyword: 'T' }, { point: { x: 0, y: 50000 } }, { point: { x: 0, y: 70000 } }, { point: { x: -10000, y: 0 } }, { enter: true }];
  const print = vi.fn();
  await openLayoutSet(app, { getPoint: async () => said.shift()!, print } as never, 'P');
  expect([rows(), status(), print.mock.calls[1]]).toEqual([['도면 1|100|', '도면 2|100|'], '자리 2개를 더했습니다.', ['넓이가 있는 네모가 되게 집으십시오.', 'err']]);
  button('자리 1 빼기').click();
  button('모형에서 네모 그리기…').click();
  expect([document.querySelector('.ls'), app.run.mock.calls]).toEqual([null, [['LAYOUTSET', 'P']]]);
  await openLayoutSet(app);
  expect(rows()).toEqual(['도면 2|100|']);
});

it('축의 이름 두 짝을 고르면 그 축들이 있는 평면마다 자리가 하나씩 더해진다(802차)', async () => {
  const d = new LayoutDoc().frame([[10, 30, 410, 290]], 100);
  d.layer('중심선');
  const axis = (name: string, at: number, flat: boolean, dx: number): void => {
    const p = (u: number, v: number) => ({ x: (flat ? u : v) + dx, y: flat ? v : u, z: 0 });
    d.add({ type: 'LINE', layer: '중심선', start: p(-3000, at), end: p(12000, at) });
    d.add({ type: 'CIRCLE', layer: '중심선', center: p(-3400, at), radius: 400 });
    d.text(name, p(-3400, at).x, p(-3400, at).y, { h: 300, align: 1 });
  };
  for (const dx of [0, 30000]) ['X1', 'X2', 'X3'].forEach((n, i) => (axis(n, i * 4000, false, dx), axis(`Y${i + 1}`, i * 3000, true, dx)));
  const { st, app } = open(d);
  await openLayoutSet(app);
  button('축선으로 넣기…').click();
  expect(status()).toBe('이름표가 달린 축선을 가로와 세로로 둘씩 찾지 못했습니다.');
  Object.assign(app, { pickerFor: () => pickerOf(d.doc) });
  st.scenes.set('*MODEL_SPACE', { bounds: { minX: -3799.98, minY: -3799.98, maxX: 42000, maxY: 12000 }, source: {}, styles: { specs: [] } } as never);
  button('축선으로 넣기…').click();
  await vi.waitFor(() => expect(button('자리 넣기')).toBeTruthy());
  const asked = [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('.dialog input, .dialog select')].filter((i) => !box().contains(i));
  expect(asked.map((i) => i.value)).toEqual(['all', 'X1', 'X3', 'Y1', 'Y3', '6000']);
  asked[2]!.value = 'X2';
  asked[5]!.value = '500';
  button('자리 넣기').click();
  await vi.waitFor(() => expect(status()).toBe('자리 2개를 더했습니다.'));
  expect([...box().querySelectorAll('.ls-pic polygon')].length).toBe(2);
});
