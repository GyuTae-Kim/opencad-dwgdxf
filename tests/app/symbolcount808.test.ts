// @vitest-environment jsdom
/** 808차: 기호 세기의 판(SYMBOLCOUNT) — 기호를 두르고, 비슷한 것을 세기로 하고, 하나를 빼고, 구역을 두르고, 파일로 내고, 블록으로 바꾼다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { symbolCount } from '../../src/app/symbolcount-ui';
import { MODEL_SPACE } from '../../src/core/model';
import { PlanDoc, ctx, planApp } from '../plansheet';

const files: { name: string; blob: Blob }[] = [];
vi.mock('../../src/app/export', () => ({ baseName: (s: string) => s.replace(/\.\w+$/, ''), download: (blob: Blob, name: string) => files.push({ name, blob }) }));
beforeEach(() => localStorage.clear());
afterEach(() => {
  document.body.replaceChildren();
  files.length = 0;
});

it('기호를 두르면 같은 것을 세어 번호를 달고, 비슷한 것은 까닭과 함께 따로 보여 사람이 정한다', async () => {
  const d = new PlanDoc();
  const head = (x: number, y: number, text: string): string[] => [d.add({ type: 'CIRCLE', center: { x, y, z: 0 }, radius: 100 }), d.text(text, x, y, { h: 80, align: 1 })];
  const own = head(0, 0, 'S');
  for (const [x, t] of [[1000, 'S'], [2000, 'S'], [3000, 'WP'], [4000, 'WP']] as const) head(x, 0, t);
  d.line(100, 0, 900, 0);
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const [setSelection, clearSelection] = [vi.fn(), vi.fn()];
  Object.assign(app, { edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print: vi.fn() }, setSelection, clearSelection });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const answers: object[] = [];
  const go = (arg?: string): Promise<void> => symbolCount(app, { ...ctx(), print: vi.fn(), getPoint: async () => answers.shift() ?? { enter: true }, getSelection: async () => answers.shift() ?? [] } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
  const said = (): string[] => [...panel().querySelectorAll('.rq-main > .rq-scroll + .rq-said p')].map((p) => p.textContent!.trim());
  const told = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;
  const rows = (): string[] => [...panel().querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent).filter(Boolean).join(' '));

  await go();
  expect([rows(), button('표 넣기').disabled]).toEqual([[], true]);
  answers.push([d.text('글만', 0, 5000)], own);
  button('기호 두르기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^선 · 호 · 동그라미/));
  button('기호 두르기').click();
  await vi.waitFor(() => expect(told()).toBe('같은 기호 3개를 찾았습니다. 비슷하지만 다른 것 2개는 세지 않고 따로 적었습니다.'));
  expect([rows(), said()[0]]).toEqual([['기호 1 3', '123'], '비슷하지만 다른 것 2개 — 글이 다름: WP 12이것도 세기']);
  // 도면에는 센 것마다 번호를, 비슷한 것에는 고리만
  const drawn: string[] = [];
  const g = { beginPath() {}, moveTo() {}, lineTo() {}, arc: () => void drawn.push('o'), save() {}, restore() {}, setLineDash() {}, stroke() {}, strokeText() {}, fillText: (t: string) => void drawn.push(t) };
  app.view.overlay.symbols!({ g, W: (x: number, y: number) => ({ x, y }), dark: true, area: { x0: -1e6, y0: -1e6, x1: 1e6, y1: 1e6 } } as never);
  expect(drawn).toEqual(['o', '1', 'o', '2', 'o', '3', 'o', 'o']);
  button('이것도 세기').click();
  expect([rows()[0], said()[0]]).toEqual(['기호 1 5', '비슷하지만 세기로 한 것 2개가 들어 있습니다. 되돌리기']);
  button('기호 1 1').click();
  expect([[...(setSelection.mock.calls.at(-1)![0] as string[])].sort(), setSelection.mock.calls.at(-1)![1]]).toEqual([own, 'replace']);
  button('1번은 세지 않기').click();
  expect([rows()[0], said()[1]]).toEqual(['기호 1 4', '빼기로 한 것 1개 되돌리기']);
  answers.push({ point: { x: 1500, y: -500 } }, { point: { x: 9000, y: 900 } });
  button('구역 두르기').click();
  await vi.waitFor(() => expect(rows().filter((r) => !/^\d/.test(r))).toEqual(['기호 1 합계 4', '기호 1 구역 1 3', '기호 1 구역 밖 1']));
  button('CSV로 저장').click();
  button('기호 파일로 저장').click();
  expect(files.map((f) => f.name)).toEqual(['평면_기호수량.csv', '기호모음.json']);
  // 세기로 한 비슷한 것은 바꾸지 않는다
  button('기호 1: 블록으로 바꾸기').click();
  await vi.waitFor(() => expect(told()).toBe('블록 기호 1을(를) 만들어 2개를 바꿨습니다.'));
  expect(st.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'INSERT')).toHaveLength(2);
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, app.view.overlay.symbols]).toEqual([true, null]);
});
