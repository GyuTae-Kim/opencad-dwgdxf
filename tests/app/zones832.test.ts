// @vitest-environment jsdom
/** 832차: 물량 내역서의 판에서 구역마다 나누기(BILLQTY) — 도면층의 둘레를 넣고, 이름을 적고, 점으로 찍고, 구역 하나만 보고, 나누는 법을 바꾸고, 평면에 무늬로 보이고, 표와 엑셀로 내고, 둘레를 고치면 옛것이라고 한다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { billQty } from '../../src/app/bill-ui';
import * as files from '../../src/app/export';
import { steelOf } from '../../src/app/steel';
import { steelQty } from '../../src/app/steel-ui';
import { type Entity, MODEL_SPACE } from '../../src/core/model';
import { packLw } from '../../src/core/lwpoly';
import { readTable } from '../../src/edit/table/read';
import * as xlsx from '../../src/edit/util/xlsx';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

it('둘레를 넣고 · 이름을 적고 · 구역 하나만 보고 · 표와 엑셀로 내고 · 둘레를 고치면 옛것이 된다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  // 10 m 보 하나(H-200×100×5.5×8 — 20.504 kg/m)를 1공구가 4 m, 이름 없는 둘레가 5 m, 나머지 1 m는 밖
  d.layer('철골').line(0, 0, 10000, 0);
  d.layer('글').text('H-200x100x5.5x8', 5000, 220, { h: 200, align: 1 });
  d.layer('공구');
  const first = d.rect([-1000, -1000, 4000, 1000]);
  d.rect([4000, -1000, 9000, 1000]);
  d.text('1공구', 0, 600, { h: 200, layer: '공구' });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const picker = app.pickerFor(st, MODEL_SPACE);
  const print = vi.fn();
  Object.assign(app, { docs: [st], pickerFor: () => picker, setSelection: vi.fn(), clearSelection: vi.fn(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const points = [[0, 0], [1, 0], [1, 1]];
  const getPoint = async (say: string, o?: { rubber?: (p: { x: number; y: number }) => unknown[] }): Promise<unknown> => (o?.rubber?.({ x: 0, y: 0 }), say.startsWith('구역의') ? ((p) => (p ? { point: { x: 20000 + p[0]! * 500, y: p[1]! * 500 } } : { none: true }))(points.shift()) : { point: { x: 0, y: -40000 } });
  const getSelection = vi.fn(async (): Promise<string[]> => [first]);
  const go = (arg?: string): Promise<void> => billQty(app, { ...ctx(), print, getPoint, getSelection } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel[aria-label="물량 내역서"]')!;
  const nameOf = (x: Element): string => x.getAttribute('aria-label') ?? x.closest('label')?.firstElementChild?.textContent ?? x.textContent ?? '';
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => nameOf(b) === name)!;
  const field = (name: string): HTMLInputElement => [...panel().querySelectorAll<HTMLInputElement>('input,select')].find((x) => nameOf(x) === name || x.closest('label')?.textContent === name)!;
  const type = (name: string, value: string): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))(field(name));
  const rows = (): string[][] => [...panel().querySelectorAll('[aria-label="내역서의 줄"] tbody')].map((b) => [...b.querySelectorAll(':scope>tr')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | ')));
  const notes = (): string[] => [...panel().querySelectorAll('.rq-said>p.bad:not([hidden])')].map((x) => x.textContent!).filter((t) => /구역/.test(t));
  const told = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;

  steelOf(app, st).set({ extra: 0 });
  await go();
  expect([rows().length, notes()]).toEqual([1, []]);
  // 다른 물량의 판을 열면 그것이 위에, 내역서를 다시 열면 내역서가 위에 보인다
  const top = (): string | null => [...document.querySelectorAll('.rq-panel')].at(-1)!.getAttribute('aria-label');
  await steelQty(app, { ...ctx(), print } as never);
  const over = top();
  await go();
  expect([over, top()]).toEqual(['철골 물량', '물량 내역서']);
  (document.querySelector('[aria-label="철골 물량"] .rq-head button') as HTMLElement).click();
  ((c) => (c.click()))(field('구역마다 나누기'));
  expect(notes()).toEqual(['구역의 둘레가 없어 나누지 않았습니다. 「구역마다 나누기」에서 둘레를 고르거나 찍으십시오.']);
  // 도면층에서 모두: 하나는 글로 이름을 알고 하나는 모른다
  type('도면층의 둘레 모두 넣기', '공구');
  await vi.waitFor(() => expect(told()).toBe('구역의 둘레 2개를 넣었습니다. 이름을 도면에서 하나로 정하지 못한 것 1개는 이름을 넣으십시오.'), { timeout: 10_000 });
  expect([rows()[0], notes()]).toEqual([['1공구금액이 없는 줄 1 | 0', '이름 없는 구역 1금액이 없는 줄 1 | 0', '구역 밖금액이 없는 줄 1 | 0'], ['이름이 없는 구역 1개는 따로 두었습니다. 「구역마다 나누기」에서 이름을 넣으십시오.', '어느 구역에도 들지 않은 물량이 있는 품목이 1개입니다. 「구역 밖」에 있습니다.']]);
  type('구역 2의 이름', '2공구');
  // 205.04 kg을 4 : 5 : 1로. 단가 1,001원
  button('철골 H-200×100×5.5×8').click();
  type('단가', '1001');
  expect(rows()[0]).toEqual(['1공구 | 82,082', '2공구 | 102,603', '구역 밖 | 20,520']);
  expect(panel().textContent).toContain('구역마다의 물량: 1공구 82.000, 2공구 102.500, 구역 밖 20.500');
  button('2공구의 것만 보기').click();
  expect(rows()[1]!.filter((x) => !x.startsWith('물량'))).toEqual(expect.arrayContaining(['2공구 · 철골공사', '철골H-200×100×5.5×8 | ≥ 102.500 | kg | 1,001 | 102,603', '2공구 합계 | 102,603']));

  // 평면에: 구역마다 기운 쪽이 다른 빗금과 이름
  const g = Object.fromEntries(['save', 'restore', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'stroke', 'clip', 'setLineDash', 'strokeText', 'fillText'].map((k) => [k, vi.fn()])) as Record<string, ReturnType<typeof vi.fn>>;
  const paint = (): void => app.view.overlay.bill!({ g, area: { x0: 0, y0: 0, x1: 800, y1: 600 }, W: (x: number, y: number) => ({ x: 100 + x / 20, y: 300 - y / 20 }), dark: false } as never);
  paint();
  expect([g.fillText!.mock.calls.map((c) => c[0]), g.clip!.mock.calls.length]).toEqual([['1공구', '2공구'], 2]);
  const slope = (l: unknown[][], i: number): number => Math.sign((l[i + 1]![1] as number) - (l[i]![1] as number));
  expect(slope(g.lineTo!.mock.calls, 4)).not.toBe(0);

  // 이미 넣은 둘레를 또 고르면 넣지 않고, 점으로 찍으면 하나 더
  button('둘레 고르기').click();
  await vi.waitFor(() => expect(told()).toBe('새로 넣을 둘레가 없습니다.'), { timeout: 10_000 });
  button('점으로 찍기').click();
  await vi.waitFor(() => expect(told()).toContain('구역의 둘레 1개를 넣었습니다.'), { timeout: 10_000 });
  button('구역 3 빼기').click();
  type('구역 밖의 것', 'share');
  expect(rows()[0]).toEqual(['1공구 | 91,202', '2공구 | 114,003']);

  // 표와 엑셀
  button('표 넣기').click();
  const table = (): string => ((e) => (e ? readTable(e as never, st.doc)!.data.cells.map((c) => c.text).join('|') : ''))(st.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.xdata?.some((x) => x.app === 'OPENCAD_BILL')));
  await vi.waitFor(() => expect(table()).toContain('구역마다의 금액|2공구'), { timeout: 10_000 });
  expect(table()).toContain('규격|단위|1공구|2공구|물량의 합');
  const [save, book] = [vi.spyOn(files, 'download').mockImplementation(() => {}), vi.spyOn(xlsx, 'writeBook')];
  button('엑셀로 저장').click();
  await vi.waitFor(() => expect(save).toHaveBeenCalled(), { timeout: 10_000 });
  expect([save.mock.calls[0]![1], book.mock.calls[0]![0].map((s) => [s.name, s.rows.length])]).toEqual(['평면_내역서.xlsx', [['모두', 6], ['1공구', 4], ['2공구', 4]]]);

  // 둘레를 늘리면 옛것이라고 하고 맞춘다
  const e = st.doc.entityIndex.get(first)! as Entity;
  st.session.commit({ label: 'E', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, ...packLw([[-1000, -1000], [5000, -1000], [5000, 1000], [-1000, 1000]].map(([x, y]) => ({ x: x!, y: y!, bulge: 0, startWidth: 0, endWidth: 0 }))) } as Entity }] });
  paint();
  await vi.waitFor(() => expect(button('넣은 표 맞추기')).toBeTruthy(), { timeout: 10_000 });
  expect(notes()).toContain('구역이 겹쳤습니다. 겹친 데의 물량은 따로 두었습니다: 1공구 · 2공구 2.00 m²');
  button('넣은 표 맞추기').click();
  await vi.waitFor(() => expect(table()).toContain('구역이 겹친 데'), { timeout: 10_000 });
});
