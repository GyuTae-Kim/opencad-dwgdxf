// @vitest-environment jsdom
/** 818차: 물량 내역서의 판(BILLQTY) — 모으고, 단가표를 붙여 넣고, 줄을 고치고, 자리로 가고, 표를 넣고, 도면을 고치면 옛것이라 말하고 맞추고, 앞의 파일과 견준다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { billQty } from '../../src/app/bill-ui';
import { lateThings } from '../../src/app/drawnlate';
import { roomsOf } from '../../src/app/roomcmd';
import { type Entity, MODEL_SPACE } from '../../src/core/model';
import { readTable } from '../../src/edit/table/read';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

it('모으고 · 단가를 곱하고 · 줄을 고치고 · 표를 넣고 · 옛것이 되면 말하고 맞추고 · 앞의 내역서와 견준다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  const table = (rows: string[][], y: number): void => rows.forEach((row, i) => row.forEach((t, k) => (d.rect([k * 3000, y - 700 - i * 700, (k + 1) * 3000, y - i * 700]), d.text(t, (k + 0.5) * 3000, y - 350 - i * 700, { h: 200, align: 1 }))));
  table([['부호', '크기', '두께', '하부근'], ['F1', '2000x2000', '500', 'D16@200']], -20000);
  table([['실명', '바닥', '걸레받이', '벽', '천장'], ['거실', '강마루', 'PVC', '벽지', '석고보드']], -25000);
  d.layer('기초').rect([0, 0, 2000, 2000]);
  const second = d.rect([6000, 0, 8000, 2000]);
  d.layer('부호').text('F1', 300, 300, { h: 250 });
  d.text('F1', 6300, 300, { h: 250 });
  d.layer('벽체').rect([20000, 0, 24000, 3000]);
  d.layer('실명').text('거실', 21500, 1500, { h: 250 });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const [print, pick, zoom] = [vi.fn(), vi.fn(), vi.fn()];
  const picker = app.pickerFor(st, MODEL_SPACE);
  Object.assign(app, { docs: [st], pickerFor: () => picker, setSelection: pick, edited: new Set(), activated: new Set(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: zoom });
  const getPoint = async (_: string, o?: { rubber?: (p: { x: number; y: number }) => unknown[] }): Promise<unknown> => (o?.rubber?.({ x: 0, y: 0 }), { point: { x: 0, y: -40000 } });
  const go = (arg?: string): Promise<void> => billQty(app, { ...ctx(), print, getPoint } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const told = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;
  const rows = (): string[] => [...panel().querySelectorAll('[aria-label="내역서의 줄"] tbody>tr:not(.on + .on)')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  const type = (name: string, value: string): void => ((i) => ((i.value = value), void i.dispatchEvent(new Event('change', { bubbles: true }))))([...panel().querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')].find((x) => x.closest('label')?.firstElementChild?.textContent === name)!);
  const sheet = (): string => ((e) => readTable(e as never, st.doc)!.data.cells.map((c) => c.text).join('|'))(st.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.xdata?.some((x) => x.app === 'OPENCAD_BILL'))!);

  // 방 면적표에 방 하나: 4 × 3 m, 둘레 14 m, 높이 2.4 m
  const rooms = roomsOf(app);
  const list = rooms.list(st);
  list.finish = { ...list.finish, on: true, tall: 2400 };
  rooms.add(list, { space: MODEL_SPACE, vp: '', p: { x: 23000, y: 700 }, px: 20, view: [15000, -4000, 30000, 8000], to: (v: unknown) => v } as never);
  await rooms.fresh(list);

  await go();
  // 기초 2 × 2 × 0.5 두 개, 옆 4 m² 두 개. 철근은 하나에 11가닥 × 두 방향 × 1.84 m × 1.56
  expect(rows()).toEqual(['철근콘크리트공사', '콘크리트 | 4.000 | m³ |  | 단가 없음', '거푸집 | 8.000 | m² |  | 단가 없음', '철근D16 | 126.300 | kg |  | 단가 없음', '소계금액이 없는 줄 3 | 0', '마감공사', '강마루바닥재 | 12.000 | m² |  | 단가 없음', 'PVC걸레받이 | 14.000 | m |  | 단가 없음', '벽지벽 | 33.600 | m² |  | 단가 없음', '석고보드천장 | 12.000 | m² |  | 단가 없음', '소계금액이 없는 줄 4 | 0', '합계금액이 없는 줄 7 | 0']);
  const paste = panel().querySelector('textarea')!;
  paste.value = '품명\t규격\t단위\t할증\t재료비\t노무비\n콘크리트\t\tm3\t1\t85,000\t15,000\n강마루\t\tm2\t5\t40,000\t\n모래\t\tm3\t\t1\t1\n거푸집\t\tm2\t\t백\t';
  button('단가표 읽기').click();
  expect(told()).toBe('단가 3줄을 읽었습니다. 읽지 못한 줄 1: 거푸집 | m2 | 백');
  // 4 × 1.01 × 100,000, 12 × 1.05 × 40,000
  expect(rows().filter((r) => /콘크리트 |강마루|합계/.test(r))).toEqual(['콘크리트 | 4.040 | m³ | 100,000 | 404,000', '강마루바닥재 | 12.600 | m² | 40,000 | 504,000', '합계금액이 없는 줄 5 | 908,000']);
  expect(panel().textContent).toContain('단가 3줄 가운데 1줄이 품목과 맞지 않습니다.');
  button('거푸집').click();
  type('단가', '30000');
  type('할증(%)', '-3');
  expect(told()).toBe('0보다 작지 않은 수를 넣으십시오. 앞의 값으로 두었습니다.');
  type('할증(%)', '10');
  type('규격', '합판 3회');
  expect(rows().find((r) => r.startsWith('거푸집'))).toBe('거푸집합판 3회 | 8.800 | m² | 30,000 | 264,000');
  // 그 물량이 온 자리로: 기초 둘을 고르고 보인다
  button('F1 8, 기초 · 슬래브 물량').click();
  await vi.waitFor(() => expect(pick).toHaveBeenCalled());
  expect([pick.mock.calls.at(-1)![0].length, zoom.mock.calls.length]).toEqual([2, 1]);
  type('단가 나누기', 'split');
  expect([...panel().querySelectorAll('.on .rq-field>span')].map((x) => x.textContent)).toEqual(['할증(%)', '단가', '품명', '규격', '공종']);
  type('공종', 'finish');
  expect(rows().indexOf('거푸집합판 3회 | 8.800 | m² | 30,000 | 264,000')).toBeGreaterThan(rows().indexOf('마감공사'));
  button('마감공사 앞으로').click();
  expect(rows()[0]).toBe('마감공사');
  button('표 넣기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^표를 넣었습니다/));
  expect([sheet().includes('철근콘크리트공사|콘크리트||m³|4.000|1|4.040|85,000|343,400|15,000|60,600|||404,000||'), sheet().includes('물량 내역서'), await lateThings(app, st)]).toEqual([true, true, []]);
  // 기초 하나를 지우면 인쇄하기 전에도 알고, 맞춘 것은 명령 취소 한 번에 돌아온다
  const e = st.doc.entityIndex.get(second)!;
  st.session.commit({ label: 'X', ops: [{ kind: 'remove', block: MODEL_SPACE, entity: e as Entity, index: st.doc.blocks.get(MODEL_SPACE)!.entities.indexOf(e) }] });
  expect((await lateThings(app, st)).map((t) => t.text)).toEqual(['도면과 다른 물량 내역서']);
  await go();
  await vi.waitFor(() => expect(panel().textContent).toContain('넣은 표가 지금의 물량이나 단가와 다릅니다.'));
  button('넣은 표 맞추기').click();
  await vi.waitFor(() => expect(told()).toBe('넣은 표를 지금 값에 맞췄습니다.'));
  expect(sheet()).toContain('|≥ 2.000|1|2.020|85,000|171,700|15,000|30,300|||202,000|세지 못한 것이 있음 1|');
  st.session.undo();
  expect(sheet()).toContain('|4.000|1|4.040|');
  // 앞의 내역서: 콘크리트는 그대로이고 거푸집만 다르다
  await go();
  const file = panel().querySelector<HTMLInputElement>('input[aria-label="앞에 저장한 내역서"]')!;
  const old = '공종,품명,규격,단위,물량,할증(%),수량,금액(원),비고\n골조,콘크리트,,m3,2,1,2.02,202000,\n골조,거푸집,합판 3회,m2,2,,2,60000,\n골조,벽돌,,장,10,,10,1000,';
  Object.defineProperty(file, 'files', { value: [Object.assign(new Blob([old]), { name: '어제.csv', text: async () => old })] });
  file.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(panel().querySelector('.bill-changes')).not.toBeNull());
  const said = [...panel().querySelectorAll('.bill-changes li')].map((x) => x.textContent!);
  expect([said.find((x) => x.startsWith('거푸집')), said.at(-1), said.some((x) => x.startsWith('콘크리트'))]).toEqual(['거푸집 합판 3회 — 늘어남: 2 → 4.4 m² (60,000 → 132,000)', '벽돌 — 없어짐: 10 → 0 장 (1,000 → 0)', false]);
});
