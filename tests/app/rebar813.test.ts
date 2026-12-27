// @vitest-environment jsdom
/** 813차: 철근 일람표의 판(REBAR) — 배근의 글을 읽고, 모르는 것을 도면에서 잇고, 칸에서 고치면 글과 번호와 일람표가 함께 바뀐다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { lateThings } from '../../src/app/drawnlate';
import { rebar } from '../../src/app/rebar-ui';
import { type Entity, MODEL_SPACE } from '../../src/core/model';
import { readBarMark, sheetOf } from '../../src/edit/rebar/mark';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

it('글을 읽고, 모르는 범위를 두 점으로 넣고, 간격 · 정척 · 이음을 고치면 일람표가 함께 바뀌고, 도면을 고치면 옛것이라고 한다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  d.layer('철근');
  const line = d.line(0, 0, 9000, 0);
  const word = d.text('D13@200', 4500, 100, { h: 100, align: 1, layer: '철근' });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  Object.assign(app, { edits: { flush: async () => {} }, ensureScene: async () => {}, clearSelection: () => st.selection.clear(), coverEls: [], cmd: { el: document.createElement('div'), print }, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const answers: unknown[] = [];
  const getPoint = async (_: string, opt?: { rubber?: (p: { x: number; y: number }) => unknown[] }): Promise<unknown> => ((a) => (a.point && opt?.rubber?.(a.point), a))((answers.shift() ?? { enter: true }) as { point?: { x: number; y: number } });
  const go = (arg?: string): Promise<void> => rebar(app, { ...ctx(), print, getPoint, getSelection: async () => [word, line] } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => b.textContent === name)!;
  const told = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;
  const said = (): string => [...panel().querySelectorAll('.rq-said,.rq-box')].map((x) => x.textContent).join(' ');
  const row = (): string => [...panel().querySelectorAll('.rq-scroll tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | ')).join(' / ');
  const type = (name: string, value: string): void => ((i) => ((i.value = value), void i.dispatchEvent(new Event('change', { bubbles: true }))))([...panel().querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')].find((x) => x.closest('label')?.firstElementChild?.textContent === name)!);
  const model = (): Entity[] => st.doc.blocks.get(MODEL_SPACE)!.entities;
  const sheet = (): string => ((e) => st.doc.blocks.get(e.block)!.entities.flatMap((x) => (x.type === 'TEXT' ? [x.text] : [])).join(' | '))(model().find((e) => e.xdata && sheetOf(e)) as never as { block: string });

  await go();
  button('배근의 글 읽기').click();
  await vi.waitFor(() => expect(told()).toBe('배근의 글 1개를 읽었습니다. 철근의 선을 찾은 것 1개, 개수까지 셀 수 있는 것 0개.'));
  expect([row(), said().includes('놓이는 범위를 모르는 번호')]).toEqual(['1 | D13 | 9000 | ? | ?', true]);
  button('1').click();
  // 철근과 직각인 쪽의 거리만: 3000 ÷ 200 + 1 = 16, 16 × 9 × 0.995
  answers.push({ point: { x: 0, y: -1000 } }, { point: { x: 700, y: 2000 } });
  button('범위를 두 점으로').click();
  await vi.waitFor(() => expect(row()).toBe('1 | D13 | 9000 | 16 | 143.28'));
  answers.push({ point: { x: 0, y: -5000 } });
  button('일람표 넣기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^일람표를 넣었습니다/));
  type('간격(mm)', '150');
  await vi.waitFor(() => expect(row()).toBe('1 | D13 | 9000 | 21 | 188.06'));
  expect([(st.doc.entityIndex.get(word) as { text: string }).text, sheet().includes('188.06')]).toEqual(['D13@150', true]);
  // 정척보다 길면 이음 길이를 넣을 때까지 무게를 말하지 않는다
  type('정척', '8000');
  await vi.waitFor(() => expect(said()).toContain('정척보다 길지만 이음 길이를 넣지 않은 번호'));
  expect(row()).toBe('1 | D13 | 9000 | 21 | ?');
  type('D13 이음 길이(mm)', '600');
  // 21 × 9.6 × 0.995. 8 m 스물하나와 1.6 m 스물하나(다섯씩 한 본) → 21 + 5
  await vi.waitFor(() => expect(row()).toBe('1 | D13 | 9000 | 21 | 200.59'));
  expect([sheet().includes('이음 1 × 600'), said().includes('D13: 정척 26본(적어도 26본), 남는 길이 6.40 m')]).toEqual([true, true]);
  // 다른 배근도를 더하는 칸(814차)
  expect([said().includes('번호를 단 다른 배근도를 더하면'), !!button('도면 파일 더하기…')]).toEqual([true, true]);
  type('간격(mm)', '0');
  expect([told(), row()]).toEqual(['10 이상의 수를 넣으십시오. 앞의 값으로 두었습니다.', '1 | D13 | 9000 | 21 | 200.59']);
  // 도면에서 선을 늘이면 인쇄하기 전에도 알고, 명령 취소는 판까지 되돌린다
  expect(await lateThings(app, st)).toEqual([]);
  const e = st.doc.entityIndex.get(line)!;
  st.session.commit({ label: 'X', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, end: { x: 7000, y: 0, z: 0 } } as Entity }] });
  expect((await lateThings(app, st)).map((t) => t.text)).toEqual(['도면과 다른 철근 일람표 이름 없는 부재']);
  await go('SET');
  await go();
  await vi.waitFor(() => expect(said()).toContain('번호와 일람표가 셈과 다릅니다.'));
  button('지금 것으로 맞추기').click();
  await vi.waitFor(() => expect(sheet()).toContain('146.27'));
  // 고른 채로 빼면 번호가 사라지고 글은 남는다
  button('이 철근 빼기').click();
  await vi.waitFor(() => expect(model().some((x) => x.xdata && readBarMark(x))).toBe(false));
  expect((st.doc.entityIndex.get(word) as { text: string }).text).toBe('D13@150');
});
