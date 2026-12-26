// @vitest-environment jsdom
/** 804차: 배관 · 배선 수량의 판(RUNQTY) — 셀 도면층을 고르고, 줄을 눌러 그 객체를 고르고, 구역과 같은 기호를 더하고, 파일로 낸다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { runQty } from '../../src/app/runqty-ui';
import { PlanDoc, ctx, planApp } from '../plansheet';

const files: { name: string; blob: Blob }[] = [];
vi.mock('../../src/app/export', () => ({ baseName: (s: string) => s.replace(/\.\w+$/, ''), download: (blob: Blob, name: string) => files.push({ name, blob }) }));
beforeEach(() => localStorage.clear());
afterEach(() => {
  document.body.replaceChildren();
  files.length = 0;
});

it('판에서 도면층 · 줄 · 구역 · 기호 · 높이를 고르면 표가 바뀌고, 떨어진 끝과 짐작한 길이를 말한다', async () => {
  const d = new PlanDoc();
  d.layer('급수');
  const main = d.line(0, 0, 6000, 0);
  d.line(6400, 0, 9000, 0);
  d.layer('급탕');
  d.line(0, 1000, 5000, 1000);
  d.layer('글').text('25A', 500, 60, { h: 120, layer: '글' });
  d.layer('기호');
  const symbol = d.add({ type: 'CIRCLE', center: { x: 0, y: 4000, z: 0 }, radius: 100 });
  d.add({ type: 'CIRCLE', center: { x: 2000, y: 4000, z: 0 }, radius: 100 });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const setSelection = vi.fn();
  Object.assign(app, { edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print: vi.fn() }, setSelection });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const answers: object[] = [];
  const go = (arg?: string): Promise<void> => runQty(app, { ...ctx(), print: vi.fn(), getPoint: async () => answers.shift() ?? { enter: true }, getSelection: async () => answers.shift() ?? [] } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
  const said = (): string[] => [...panel().querySelectorAll('.rq-said p:not([hidden])')].map((p) => p.textContent!.trim());
  const rows = (): string[] => [...panel().querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent).filter(Boolean).join(' '));
  const change = (i: HTMLInputElement, value: string): void => {
    i.value = value;
    i.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const field = (label: string): HTMLInputElement => (panel().querySelector(`[aria-label="${label}"]`) ?? [...panel().querySelectorAll('label')].find((l) => l.textContent!.startsWith(label))!.querySelector('input,select'))!;

  await go();
  expect([rows(), said()]).toEqual([['급수', '관 · 선로 굵기 모름 2.60 m', '관 · 선로 25A 6.00 m'], ['길이 8.60 m', '굵기를 알 수 없는 선 2.60 m', '앞에 이어질 듯한 선이 있는데 떨어진 끝 2곳 12']]);
  field('급탕 (5.00 m)').click();
  expect(rows().slice(3)).toEqual(['급탕', '관 · 선로 굵기 모름 5.00 m']);
  field('급탕 (5.00 m)').click();
  // 줄을 누르면 그 객체를 고르고, 도면의 그림은 그 줄만 굵다
  button('급수 관 · 선로 25A').click();
  expect([setSelection.mock.calls.at(-1), button('급수 관 · 선로 25A').getAttribute('aria-pressed')]).toEqual([[[main], 'replace'], 'true']);
  const wide: number[] = [];
  const g = { beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, save() {}, restore() {}, setLineDash() {}, stroke: () => void wide.push((g as { lineWidth?: number }).lineWidth!) };
  app.view.overlay.runs!({ g, W: (x: number, y: number) => ({ x, y }), dark: true, area: { x0: -1e6, y0: -1e6, x1: 1e6, y1: 1e6 } } as never);
  expect(wide.filter((w) => w === 5)).toHaveLength(1);
  change(field('할증(%)'), '10');
  expect(rows()[2]).toBe('관 · 선로 25A 6.00 m 6.60 m');
  change(field('할증(%)'), '-1');
  expect([field('할증(%)').value, said().at(-1)]).toEqual(['10', '0 이상의 수를 넣으십시오. 앞의 값으로 두었습니다.']);
  st.selection.add(symbol);
  button('고른 객체와 같은 기호 세기').click();
  await vi.waitFor(() => expect(said().at(-1)).toBe('같은 기호 2개를 찾았습니다. 이름은 「기호」에서 고칩니다.'));
  change(field('기호 1의 이름'), '감지기');
  expect(rows().at(-1)).toBe('감지기 2');
  answers.push({ point: { x: 3000, y: -500 } }, { point: { x: -500, y: 9000 } });
  button('구역 두르기').click();
  await vi.waitFor(() => expect(rows()).toEqual(['구역 1 · 급수', '관 · 선로 25A 3.00 m 3.30 m', '구역 1 · 기호', '감지기 2']));
  button('CSV로 저장').click();
  expect([files[0]!.name, files[0]!.blob.size > 100]).toEqual(['평면_배관배선수량.csv', true]);
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, app.view.overlay.runs]).toEqual([true, null]);
});
