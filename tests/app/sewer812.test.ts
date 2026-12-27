// @vitest-environment jsdom
/** 812차: 관로 종단도의 판(SEWER) — 선과 나가는 끝을 고르고, 칸에서 고치면 도면의 글과 종단도와 표가 함께 바뀌고, 어긋난 것을 말한다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sewer } from '../../src/app/sewer-ui';
import { MODEL_SPACE, type MTextEntity } from '../../src/core/model';
import { kindOf, readNote } from '../../src/edit/sewer/mark';
import { readTable } from '../../src/edit/table/read';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

function desk() {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 6);
  // 오른쪽에서 왼쪽으로 그린 관로와 갈래
  const lines = [...d.path([80, 0], [40, 0], [0, 0]), d.line(40, 0, 40, 30)];
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  Object.assign(app, { edits: { flush: async () => {} }, ensureScene: async () => {}, clearSelection: () => st.selection.clear(), coverEls: [], cmd: { el: document.createElement('div'), print }, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const answers: unknown[] = [];
  const getPoint = async (_: string, opt?: { rubber?: (p: { x: number; y: number }) => unknown[] }): Promise<unknown> => {
    const a = (answers.shift() ?? { enter: true }) as { point?: { x: number; y: number } };
    if (a.point) opt?.rubber?.(a.point);
    return a;
  };
  const go = (arg?: string): Promise<void> => sewer(app, { ...ctx(), print, getPoint, getSelection: async () => lines } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string | RegExp): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (typeof name === 'string' ? b.textContent === name : name.test(b.textContent!)))!;
  const told = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;
  const said = (): string => [...panel().querySelectorAll('.rq-said,.rq-box')].map((x) => x.textContent).join(' ');
  const rows = (): string[] => [...panel().querySelectorAll('.rq-scroll tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  const type = (name: string, value: string): void => {
    const i = [...panel().querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')].find((x) => x.closest('label')?.firstElementChild?.textContent === name)!;
    i.value = value;
    i.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const at = (x: number, y: number): object => ({ point: { x, y } });
  const model = () => st.doc.blocks.get(MODEL_SPACE)!.entities;
  const labels = (): string[] => model().flatMap((e) => (readNote(e)?.kind === 'pipe' ? [(e as MTextEntity).text.slice(0, 11)] : [])).sort();
  return { st, app, answers, go, panel, button, told, said, rows, type, at, model, labels };
}

it('선과 나가는 끝을 고르면 맨홀과 글이 놓이고, 고른 줄의 칸을 고치면 도면의 글 · 종단도 · 표가 함께 바뀌고 한 번에 되돌아간다', async () => {
  const { st, app, answers, go, panel, button, told, said, rows, type, at, model, labels } = desk();
  await go();
  expect(said()).toContain('물이 나가는 끝을 찍으십시오');
  answers.push(at(79, 1));
  button('관로의 선 고르기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^맨홀 4개와 구간 3개를 잡았습니다/));
  expect([labels(), said().includes('땅의 높이를 모르는 맨홀 4개.'), said().includes('관 바닥을 셈할 수 없는 구간 3개.')]).toEqual([['Ø300 L=30.0', 'Ø300 L=40.0', 'Ø300 L=40.0'], true, true]);
  button('맨홀').click();
  // 줄을 고르고 땅의 높이를 넣는다
  for (const [name, z] of [['MH-1', '10'], ['MH-2', '9.5'], ['MH-3', '9.6'], ['MH-4', '9.7']] as const) {
    button(name).click();
    type('땅의 높이(m)', z);
    await vi.waitFor(() => expect(rows().some((r) => r.startsWith(`${name} | ${Number(z).toFixed(2)}`))).toBe(true));
  }
  // 나가는 끝의 땅이 처음보다 높으면 흐르는 쪽을 묻는다
  button('MH-3').click();
  type('땅의 높이(m)', '12');
  await vi.waitFor(() => expect(said()).toContain('나가는 끝 MH-3의 땅이 처음 맨홀 MH-1보다 2.00 m 높습니다.'));
  type('땅의 높이(m)', '9.6');
  await vi.waitFor(() => expect(rows()[2]).toContain('9.60'));
  expect(said()).not.toContain('물이 흐르는 쪽이 맞는지');
  // MH-1: 10 − 1 − 0.3 = 8.7 → 8.5, MH-4: 9.7 − 1.3 = 8.4 → 8.25. 가장 낮은 8.25 − 0.02 = 8.23 → 8.03
  expect(rows()).toEqual(['MH-1 | 10.00 |  | 8.70 | 1.30', 'MH-2 | 9.50 | 8.25 | 8.23 | 1.27', 'MH-3 | 9.60 | 8.03 |  | 1.57', 'MH-4 | 9.70 |  | 8.40 | 1.30']);
  answers.push(at(0, -50));
  button('종단도 넣기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^종단도 2개를 넣었습니다/));
  answers.push(at(0, -200));
  button('구간 표 넣기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^표를 넣었습니다/));
  const table = (): string => ((e) => readTable(e as never, st.doc)!.data.cells.map((c) => c.text).join(' '))(model().find((e) => kindOf(e) === 'pipes'));
  expect(table()).toContain('MH-2 ~ MH-3 300 40.00 5\u2030 8.23 8.03');
  button('관로 구간').click();
  // 얕은 구간을 누르면 그 줄이 골라진다. 아래로 모두 400으로
  expect(said()).toContain('흙덮기가 1 m보다 얕은 구간');
  button('MH-2 ~ MH-3').click();
  expect([...panel().querySelectorAll('details')].find((d) => d.textContent!.startsWith('고른 구간'))!.open).toBe(true);
  type('고칠 구간', 'down');
  type('관의 안지름(mm)', '400');
  await vi.waitFor(() => expect(told()).toBe('평면의 글과 종단도와 표를 지금 값으로 맞췄습니다.'));
  // 관의 위 8.55에 맞춰 8.15 − 0.02 = 8.13
  await vi.waitFor(() => expect(labels()).toEqual(['Ø300 L=30.0', 'Ø300 L=40.0', 'Ø400 L=40.0']));
  expect([table().includes('400 40.00 5\u2030 8.13 7.93'), rows()[1]]).toEqual([true, 'MH-2 ~ MH-3 | 400 | 40.00 | 5\u2030 | 8.13 | 7.93 | 0.97']);
  const g = { beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, save() {}, restore() {}, setLineDash() {}, stroke: vi.fn() };
  app.view.overlay.sewer!({ g, W: (x: number, y: number) => ({ x, y }), dark: true } as never);
  expect(g.stroke).toHaveBeenCalled();
  st.session.undo();
  await go();
  expect([labels()[2], table().includes('300 40.00 5\u2030 8.23 8.03')]).toEqual(['Ø300 L=40.0', true]);
  // 읽지 못하는 기울기는 앞의 값으로 둔다
  type('관의 기울기', '다섯');
  expect(told()).toContain('기울기는 5\u2030');
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, app.view.overlay.sewer]).toEqual([true, null]);
});
