// @vitest-environment jsdom
/** 817차: 기초 · 슬래브 물량의 판(SLABQTY) — 세고, 줄과 까닭을 누르고, 버림콘크리트를 넣고, 터파기의 바닥을 그리고, 여러 도면을 모으고, 표를 넣고, 평면을 고치면 옛것이라 말하고 맞춘다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { lateThings } from '../../src/app/drawnlate';
import { slabQty } from '../../src/app/slab-ui';
import { type Entity, MODEL_SPACE } from '../../src/core/model';
import { readTable } from '../../src/edit/table/read';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

it('세고 · 줄을 누르고 · 버림콘크리트를 넣고 · 바닥을 그리고 · 모으고 · 표를 넣고 · 옛것이 되면 말하고 맞춘다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  const table = (rows: string[][]): void => rows.forEach((row, i) => row.forEach((t, k) => (d.rect([k * 3000, -20700 - i * 700, (k + 1) * 3000, -20000 - i * 700]), d.text(t, (k + 0.5) * 3000, -20350 - i * 700, { h: 200, align: 1 }))));
  table([['부호', '크기', '두께', '하부근'], ['F1', '2000x2000', '500', 'D16@200']]);
  d.layer('기초').rect([0, 0, 2000, 2000]);
  const second = d.rect([6000, 0, 8000, 2000]);
  d.layer('부호').text('F1', 300, 300, { h: 250 });
  d.text('F1', 6300, 300, { h: 250 });
  d.text('F7', 12000, 300, { h: 250 });
  const { st, app } = planApp(d);
  // 일람표가 없는 다른 도면: 이 도면의 것으로 센다
  const up = new PlanDoc();
  up.doc.header.set('$INSUNITS', 4);
  up.layer('기초').rect([0, 0, 2000, 2000]);
  up.layer('부호').text('F1', 300, 300, { h: 250 });
  const other = planApp(up);
  const el = document.body.appendChild(document.createElement('div'));
  const [print, pick] = [vi.fn(), vi.fn()];
  Object.assign(app, { docs: [st, other.st], pickerFor: (x: unknown) => (x === other.st ? other.app : planApp(d).app).pickerFor(x as never, MODEL_SPACE), setSelection: pick, edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const getPoint = async (_: string, o?: { rubber?: (p: { x: number; y: number }) => unknown[] }): Promise<unknown> => (o?.rubber?.({ x: 0, y: 0 }), { point: { x: 0, y: -40000 } });
  const go = (arg?: string): Promise<void> => slabQty(app, { ...ctx(), print, getPoint } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const told = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;
  const rows = (): string[] => [...panel().querySelectorAll('[aria-label="물량의 줄"] tbody>tr:not(.on + .on)')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  const type = (name: string, value: string): void => ((i) => ((i.value = value), void i.dispatchEvent(new Event('change', { bubbles: true }))))([...panel().querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')].find((x) => x.closest('label')?.firstElementChild?.textContent === name)!);
  const sheet = (): string => ((e) => readTable(e as never, st.doc)!.data.cells.map((c) => c.text).join('|'))(st.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.xdata?.some((x) => x.app === 'OPENCAD_SLAB'))!);

  await go();
  // 하나에 11가닥 × 두 방향 × 1.84 m × 1.56
  expect(rows()).toEqual(['F12000\u00d72000\u00d7500 | 2 | 8.00 | 4.00 | 8.00 | 126.30']);
  expect(panel().textContent).toContain('일람표에 없는 부호 1');
  button('일람표에 없는 부호 F7').click();
  expect(pick).toHaveBeenLastCalledWith([expect.any(String)], 'replace');
  button('F1 2000\u00d72000\u00d7500').click();
  button('F1 2').click();
  expect([panel().textContent!.includes('넓이 4.000 m²'), pick.mock.calls.at(-1)![0].length]).toEqual([true, 1]);
  type('버림콘크리트 두께(mm)', '60');
  expect(rows()[1]).toBe('버림콘크리트두께 60 mm | 2 | 9.68 | 0.58 |  | ');
  type('버림콘크리트 두께(mm)', '9000');
  expect(told()).toBe('0에서 2000 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.');
  const count = (): number => st.doc.blocks.get(MODEL_SPACE)!.entities.length;
  const had = count();
  button('바닥 테두리 그리기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^터파기의 바닥 2개를/));
  expect(count()).toBe(had + 2);
  st.session.undo();
  expect(count()).toBe(had);
  button('열린 도면 더하기').click();
  await vi.waitFor(() => expect(panel().querySelector('[aria-label="여러 도면의 수량"]')?.textContent).toContain('189.45'));
  button('표 넣기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^표를 넣었습니다/));
  expect([sheet().includes('F1|2000\u00d72000\u00d7500|2|8.00|4.000|8.00|126.30|'), await lateThings(app, st)]).toEqual([true, []]);
  // 기초 하나를 지우면 인쇄하기 전에도 알고, 맞춘 것은 명령 취소 한 번에 돌아온다
  const e = st.doc.entityIndex.get(second)!;
  st.session.commit({ label: 'X', ops: [{ kind: 'remove', block: MODEL_SPACE, entity: e as Entity, index: st.doc.blocks.get(MODEL_SPACE)!.entities.indexOf(e) }] });
  expect((await lateThings(app, st)).map((t) => t.text)).toEqual(['도면과 다른 기초 · 슬래브 물량표']);
  await go();
  await vi.waitFor(() => expect(panel().textContent).toContain('넣은 표가 지금의 평면이나 일람표와 다릅니다.'));
  button('넣은 표 맞추기').click();
  await vi.waitFor(() => expect(told()).toBe('넣은 표를 지금 값에 맞췄습니다.'));
  expect(sheet()).toContain('F1|2000\u00d72000\u00d7500|1|4.00|2.000|4.00|63.15|');
  st.session.undo();
  expect(sheet()).toContain('F1|2000\u00d72000\u00d7500|2|8.00|');
});
