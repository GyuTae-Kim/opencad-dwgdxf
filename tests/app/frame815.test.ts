// @vitest-environment jsdom
/** 815차: 보 · 기둥 물량의 판(FRAMEQTY) — 세고, 줄을 눌러 그 보로 가고, 값을 고치고, 표를 넣고, 일람표를 고치면 옛것이라 말하고 맞춘다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { lateThings } from '../../src/app/drawnlate';
import { frameQty } from '../../src/app/frame-ui';
import { type Entity, MODEL_SPACE } from '../../src/core/model';
import { readTable } from '../../src/edit/table/read';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

it('세고 · 고르고 · 고치고 · 표를 넣고 · 옛것이 되면 말하고 맞춘다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  for (const x of [0, 8000]) (d.rect([x - 250, -250, x + 250, 250]), d.text('C1', x + 520, 480, { h: 250, align: 1 }));
  for (const y of [-200, 200]) d.line(250, y, 7750, y);
  const mark = d.text('G1', 4000, 420, { h: 250, align: 1 });
  d.text('G9', 4000, 5000, { h: 250, align: 1 });
  let size = '';
  [['부호', '크기', '상부근', '하부근', '늑근'], ['G1', '400x700', '4-D22', '4-D22', 'D10@200']].forEach((row, i) => row.forEach((t, j) => (d.rect([j * 3000, -5700 - i * 700, (j + 1) * 3000, -5000 - i * 700]), ((h) => t.startsWith('400') && (size = h))(d.text(t, (j + 0.5) * 3000, -5350 - i * 700, { h: 200, align: 1 })))));
  [['부호', '크기', '주근', '띠철근'], ['C1', '500x500', '8-D22', 'D10@300']].forEach((row, i) => row.forEach((t, j) => (d.rect([j * 3000, -9700 - i * 700, (j + 1) * 3000, -9000 - i * 700]), d.text(t, (j + 0.5) * 3000, -9350 - i * 700, { h: 200, align: 1 }))));
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  const setSelection = vi.fn();
  Object.assign(app, { edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], setSelection, cmd: { el: document.createElement('div'), print }, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const getPoint = async (_: string, o?: { rubber?: (p: { x: number; y: number }) => unknown[] }): Promise<unknown> => (o?.rubber?.({ x: 0, y: 0 }), { point: { x: 0, y: -15000 } });
  const go = (arg?: string): Promise<void> => frameQty(app, { ...ctx(), print, getPoint } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => b.textContent === name)!;
  const told = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;
  const rows = (): string[] => [...panel().querySelectorAll('.rq-scroll tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  const type = (name: string, value: string): void => ((i) => ((i.value = value), void i.dispatchEvent(new Event('change', { bubbles: true }))))([...panel().querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')].find((x) => x.closest('label')?.firstElementChild?.textContent === name)!);
  const sheet = (): string => ((e) => readTable(e as never, st.doc)!.data.cells.map((c) => c.text).join('|'))(st.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.xdata?.some((x) => x.app === 'OPENCAD_FRAME'))!);

  await go();
  // 7.5 × 0.4 × 0.7. 옆에 칸이 없어 슬래브도 없다: 7.5 × (0.4 + 1.4)
  expect(rows()[0]).toMatch(/^G1400×700 \| 1 \| 7\.50 \| 2\.10 \| 13\.50 \| /);
  expect(panel().textContent).toContain('일람표에 없는 부호 1 G9');
  button('G1').click();
  expect(setSelection).toHaveBeenLastCalledWith([mark], 'replace');
  button('1').click();
  expect(rows()[1]).toContain('안목 길이 7500 mm, 심에서 심까지 8000 mm');
  // 이 보만 두 옆에 슬래브: 두 옆에서 150씩 준다
  type('이 보에 슬래브가 닿는 옆', 'both');
  expect(rows()[0]).toContain('| 11.25 |');
  // 칸마다의 두께(818차): 슬래브의 칸이 없는 평면이면 그렇게 말하고 넣은 두께로 센다
  type('슬래브의 두께', 'bay');
  await vi.waitFor(() => expect(panel().textContent).toContain('두께를 아는 슬래브의 칸을 찾지 못해'));
  type('두께를 모르는 칸의 두께(mm)', '200');
  expect(rows()[0]).toContain('| 10.50 |');
  type('두께를 모르는 칸의 두께(mm)', '150');
  type('슬래브의 두께', 'one');
  await vi.waitFor(() => expect(panel().textContent).not.toContain('두께를 모르는 칸의 두께'));
  type('같은 층의 수', '3');
  expect(rows()[0]).toMatch(/\| 3 \| 22\.50 \| 6\.30 \| 33\.75 \|/);
  type('층고(mm)', '10');
  expect(told()).toBe('500에서 50000 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.');
  button('표 넣기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^표를 넣었습니다/));
  expect([sheet().includes('G1|400×700|3|22.500|6.300|33.75|'), await lateThings(app, st)]).toEqual([true, []]);
  // 일람표의 춤을 고치면 인쇄하기 전에도 알고, 맞춘 것은 명령 취소 한 번에 돌아온다
  const e = st.doc.entityIndex.get(size)!;
  st.session.commit({ label: 'X', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, text: '400x800' } as Entity }] });
  expect((await lateThings(app, st)).map((t) => t.text)).toEqual(['도면과 다른 보 · 기둥 물량표']);
  await go();
  await vi.waitFor(() => expect(panel().textContent).toContain('넣은 표가 지금의 평면이나 일람표와 다릅니다.'));
  button('넣은 표 맞추기').click();
  await vi.waitFor(() => expect(told()).toBe('넣은 표를 지금 값에 맞췄습니다.'));
  expect(sheet()).toContain('G1|400×800|3|22.500|7.200|');
  st.session.undo();
  expect(sheet()).toContain('G1|400×700|3|22.500|6.300|');
});
