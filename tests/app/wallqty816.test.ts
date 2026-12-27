// @vitest-environment jsdom
/** 816차: 벽 물량의 판(WALLQTY) — 세고, 높이를 넣고, 모르는 자리를 정하고, 종류에 이름과 벽돌을 넣고, 여러 도면을 모으고, 표를 넣고, 벽을 고치면 옛것이라 말하고 맞춘다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { lateThings } from '../../src/app/drawnlate';
import { wallQty } from '../../src/app/wallqty-ui';
import { type Entity, MODEL_SPACE } from '../../src/core/model';
import { readTable } from '../../src/edit/table/read';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

it('높이를 넣고 · 자리를 정하고 · 종류를 고치고 · 모으고 · 표를 넣고 · 옛것이 되면 말하고 맞춘다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  d.layer('벽체').rect([0, 0, 3000, 200]);
  const end = d.rect([4500, 0, 6000, 200]);
  d.rect([0, 200, 100, 3200]);
  d.layer('창호');
  for (const v of [80, 120]) d.line(3000, v, 4500, v);
  const { st, app } = planApp(d);
  const up = new PlanDoc();
  up.doc.header.set('$INSUNITS', 4);
  up.layer('벽체').rect([0, 0, 4000, 200]);
  const second = planApp(up).st;
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  Object.assign(app, { docs: [st, second], pickerFor: (x: unknown) => (x === second ? planPick(up) : planPick(d)), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const getPoint = async (_: string, o?: { rubber?: (p: { x: number; y: number }) => unknown[] }): Promise<unknown> => (o?.rubber?.({ x: 0, y: 0 }), { point: { x: 0, y: -15000 } });
  const go = (arg?: string): Promise<void> => wallQty(app, { ...ctx(), print, getPoint } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const told = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;
  const rows = (): string[] => [...panel().querySelectorAll('[aria-label="물량의 줄"] tbody>tr:not(.on + .on)')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  const type = (name: string, value: string): void => ((i) => ((i.value = value), void i.dispatchEvent(new Event('change', { bubbles: true }))))([...panel().querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')].find((x) => x.closest('label')?.firstElementChild?.textContent === name)!);
  const sheet = (): string => ((e) => readTable(e as never, st.doc)!.data.cells.map((c) => c.text).join('|'))(st.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.xdata?.some((x) => x.app === 'OPENCAD_WALL'))!);

  await go();
  // 높이를 넣기 전에는 넓이가 없다
  expect(rows()).toEqual(['100 mm \u00b7 벽체 | 3.00 | ? | ?', '200 mm \u00b7 벽체 | 6.00 | ? | ?']);
  expect(panel().textContent).toContain('넓이를 내려면 넣을 값: 벽 높이');
  type('벽 높이(mm)', '3000');
  // 모르는 자리는 바닥에서 꼭대기까지 뺀다: (6 - 1.5) × 3
  expect(rows()[1]).toBe('200 mm \u00b7 벽체 | 6.00 | \u2265\u00a013.50 | \u2265\u00a02.70');
  button('문인지 창인지 모르는 자리 1').click();
  button('창문').click();
  expect(rows()[1]).toContain('| 6.00 | ? |');
  type('창 높이(mm)', '1200');
  expect(rows()[1]).toBe('200 mm \u00b7 벽체 | 6.00 | 16.20 | 3.24');
  button('200 mm \u00b7 벽체').click();
  type('이름(같은 이름은 한 줄로 더함)', '1.0B 쌓기');
  type('벽의 구성', 'brick');
  type('1 m²에 드는 장수', '149');
  // 16.2 × 149 = 2,413.8
  expect(rows()[1]).toMatch(/^1\.0B 쌓기200 mm \u00b7 벽돌 \u00b7 블록 2414장 \|/);
  type('벽 높이(mm)', '10');
  expect(told()).toBe('100에서 100000 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.');
  // 다른 도면의 4 m도 같은 값으로
  button('열린 도면 더하기').click();
  await vi.waitFor(() => expect(panel().querySelector('[aria-label="여러 도면의 수량"]')?.textContent).toContain('10.00'));
  const many = [...panel().querySelectorAll('[aria-label="여러 도면의 수량"] tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  expect(many.slice(-2)).toEqual(['합계 | 1.0B 쌓기 | 200 | 10.00 | 28.20 | 5.640 | 4202', '합계 |  |  | 13.00 | 37.20 | 6.540 | 4202']);
  button('표 넣기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^표를 넣었습니다/));
  expect([sheet().includes('1.0B 쌓기|200|6.00|16.20|3.240|2414|'), await lateThings(app, st)]).toEqual([true, []]);
  // 벽을 1 m 늘이면 인쇄하기 전에도 알고, 맞춘 것은 명령 취소 한 번에 돌아온다
  const e = st.doc.entityIndex.get(end)! as Entity & { verts: Float64Array };
  st.session.commit({ label: 'X', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, verts: e.verts.map((v) => (v === 6000 ? 7000 : v)) } as Entity }] });
  expect((await lateThings(app, st)).map((t) => t.text)).toEqual(['도면과 다른 벽 물량표']);
  await go();
  await vi.waitFor(() => expect(panel().textContent).toContain('넣은 표가 지금의 평면과 다릅니다.'));
  button('넣은 표 맞추기').click();
  await vi.waitFor(() => expect(told()).toBe('넣은 표를 지금 값에 맞췄습니다.'));
  expect(sheet()).toContain('1.0B 쌓기|200|7.00|19.20|');
  st.session.undo();
  expect(sheet()).toContain('1.0B 쌓기|200|6.00|16.20|');
});
const planPick = (d: PlanDoc): unknown => planApp(d).app.pickerFor(planApp(d).st, MODEL_SPACE);
