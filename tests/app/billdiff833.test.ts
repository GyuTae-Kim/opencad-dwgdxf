// @vitest-environment jsdom
/** 833차: 두 판의 물량 견주기의 판(BILLQTY) — 열린 도면에서 앞 판을 고르고, 설정이 다르면 묻고, 줄과 자리를 누르고, 평면에 빗금으로 보이고, 표와 그림과 파일로 내고, 도면을 고치면 다시 센다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { billQty } from '../../src/app/bill-ui';
import { billFor } from '../../src/app/bill';
import { diffFor } from '../../src/app/billdiff';
import * as files from '../../src/app/export';
import { steelOf } from '../../src/app/steel';
import { type Entity, type InsertEntity, MODEL_SPACE, tableKey } from '../../src/core/model';
import { readTable } from '../../src/edit/table/read';
import * as xlsx from '../../src/edit/util/xlsx';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';
import { pickerOf } from './nestmodel';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

it('앞 판을 고르고 · 설정을 정하고 · 자리로 가고 · 평면과 표와 그림과 엑셀로 내고 · 고치면 다시 센다', async () => {
  /** H-200×100×5.5×8(20.504 kg/m)의 보들: [x0, x1, y] */
  const draw = (...l: [number, number, number][]): PlanDoc => {
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    for (const [a, b, y] of l) {
      d.layer('철골').line(a, y, b, y);
      d.layer('글').text('H-200x100x5.5x8', (a + b) / 2, y + 220, { h: 200, align: 1 });
    }
    return d;
  };
  // 10 m 셋 가운데 하나를 없애고, 하나는 5 m 위로 옮겼다
  const [was, now] = [planApp(draw([0, 10000, 0], [0, 10000, 3000], [0, 10000, 6000])), planApp(draw([0, 10000, 0], [0, 10000, 11000]))];
  const { app, st } = now;
  [was.st.saveName, st.saveName] = ['앞.dwg', '지금.dwg'];
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  const pickers = new Map<object, unknown>();
  const pickerFor = (s: typeof st): unknown => pickers.get(s.doc) ?? pickers.set(s.doc, pickerOf(s.doc)).get(s.doc);
  const zoom = vi.fn();
  Object.assign(app, { docs: [st, was.st], pickerFor, setSelection: vi.fn(), clearSelection: vi.fn(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: zoom });
  /** 차례로 찍을 점들. null이면 그만둔다 */
  const at: ({ x: number; y: number } | null)[] = [];
  const go = (arg?: string): Promise<void> => billQty(app, { ...ctx(), print, getPoint: async () => ((p) => (p === undefined ? { point: { x: 0, y: -40000 } } : p ? { point: p } : { key: '' }))(at.shift()) } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (name = '두 판의 물량 견주기'): HTMLElement => document.querySelector(`.rq-panel[aria-label="${name}"]`)!;
  const nameOf = (x: Element): string => x.getAttribute('aria-label') ?? x.closest('label')?.firstElementChild?.textContent ?? x.textContent ?? '';
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => nameOf(b) === name)!;
  const type = (name: string, value: string, at = panel()): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))([...at.querySelectorAll<HTMLInputElement>('input,select')].find((x) => nameOf(x) === name)!);
  const rows = (): string[] => [...panel().querySelectorAll('[aria-label="늘고 준 줄"] table:last-child>tbody>tr')].filter((tr) => !tr.querySelector('td[colspan="5"]')).map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  const lines = (): string[] => [...panel().querySelectorAll('.rq-main>.rq-said>p:not([hidden])')].map((x) => x.textContent!);
  const wait = { timeout: 10_000 };

  steelOf(app, st).set({ extra: 0 });
  steelOf(app, was.st).set({ extra: 10 });
  await go();
  type('앞 판의 도면', '1', panel('물량 내역서'));
  // 이음의 몫이 다르다: 고르기 전에는 줄도 표도 없다
  await vi.waitFor(() => expect(panel().querySelector('.bill-changes')?.textContent).toBe('철골 물량 · 이음 · 볼트 · 거싯의 몫(%): 앞 판 10, 지금 판 0'), wait);
  expect([rows(), button('표 넣기').disabled, button('엑셀로 저장').disabled]).toEqual([[], true, true]);
  button('지금 판의 설정으로').click();
  // 앱은 규격마다 0.1 kg로 끝맺는다: 615.1 → 410.1. 둘(410.067)이 없어지고 하나(205.05)가 새것, 그대로인 하나의 끝수 0.017은 늘어난 것에
  await vi.waitFor(() => expect(rows()).toEqual(['철골H-200×100×5.5×8 · 615.100 → 410.100 kg | +205.067 | −410.067 | −205.000 | 단가 없음', '합계금액이 없는 줄 1 | 0']), wait);
  expect(lines()).toEqual(expect.arrayContaining(['앞 판: 앞.dwg → 지금 판: 지금.dwg', '두 판의 설정이 달라 고른 쪽의 것으로 둘 다 셌습니다', '바뀐 품목 1개. 단가를 넣으면 금액의 차이도 나옵니다.']));

  // 자리로
  button('철골 H-200×100×5.5×8').click();
  const spots = (): string[] => [...panel().querySelectorAll('[aria-label="늘고 준 줄"] .rq-said button')].map(nameOf);
  expect(spots()).toEqual(['늘고 준 자리 1: +205.050', '늘고 준 자리 2: −205.034', '늘고 준 자리 3: −205.033']);
  button('늘고 준 자리 1: +205.050').click();
  expect(zoom.mock.calls.length + (app.view as never as { zoomRect: { mock: { calls: unknown[] } } }).zoomRect.mock.calls.length).toBeGreaterThan(0);

  // 평면에: 줄어든 둘과 늘어난 하나, +와 −
  const g = Object.fromEntries(['save', 'restore', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'stroke', 'clip', 'setLineDash', 'strokeText', 'fillText', 'arc'].map((k) => [k, vi.fn()])) as Record<string, ReturnType<typeof vi.fn>>;
  const paint = (): void => app.view.overlay.billdiff!({ g, area: { x0: 0, y0: 0, x1: 2000, y1: 2000 }, W: (x: number, y: number) => ({ x: 100 + x / 20, y: 900 - y / 20 }), dark: false } as never);
  paint();
  expect([g.fillText!.mock.calls.map((c) => c[0]).sort(), g.stroke!.mock.calls.length]).toEqual([['+', '−', '−'], 3]);

  // 표와 그림
  await go('DT');
  const sheets = (): string[] => st.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'ACAD_TABLE' as never || e.type === ('TABLE' as never)).map((e) => readTable(e as never, st.doc)!.data.cells.map((c) => c.text).join('|'));
  expect(sheets()[0]).toContain('철골|H-200×100×5.5×8|kg|615.100|205.067|410.067|410.100|-205.000');
  await go('DG');
  const marks = (): InsertEntity[] => st.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is InsertEntity => e.type === 'INSERT' && /^QTYDIFF/.test((e as InsertEntity).block));
  const inside = (): Entity[] => st.doc.blocks.get(tableKey(marks()[0]!.block))!.entities;
  expect([marks().length, inside().map((e) => `${e.type} ${e.layer} ${e.type === 'TEXT' ? (e as { text: string }).text : ''}`.trim()).sort()]).toEqual([1, ['LWPOLYLINE 물량-늘어남', 'LWPOLYLINE 물량-줄어듦', 'LWPOLYLINE 물량-줄어듦', 'TEXT 물량-늘어남 +205.050 kg 철골 H-200×100×5.5×8', 'TEXT 물량-줄어듦 -205.033 kg 철골 H-200×100×5.5×8', 'TEXT 물량-줄어듦 -205.034 kg 철골 H-200×100×5.5×8']]);

  // 파일: 자리마다의 줄과 다섯 장
  const saved = vi.spyOn(files, 'download').mockImplementation(() => {});
  const book = vi.spyOn(xlsx, 'writeBook').mockResolvedValue(new Uint8Array());
  button('CSV로 저장').click();
  button('엑셀로 저장').click();
  await vi.waitFor(() => expect(saved.mock.calls.map((s) => s[1]).sort()).toEqual(['지금_물량의 차이.csv', '지금_물량의 차이.xlsx']), wait);
  expect([diffFor(billFor(app, st))!.csv((w) => w).rows.filter((r) => /^자리 \(/.test(r.at(-1)!)).length, book.mock.calls[0]![0].map((s) => s.name)]).toEqual([3, ['차이', '앞 판', '지금 판', '늘어난 것', '줄어든 것']]);

  // 도면을 고치면 다시 세고, 그림을 다시 넣으면 있던 것을 바꾼다
  const beam = st.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'LINE' && (e as { start: { y: number } }).start.y === 11000)!;
  st.session.commit({ label: 'E', ops: [{ kind: 'remove', block: MODEL_SPACE, entity: beam, index: st.doc.blocks.get(MODEL_SPACE)!.entities.indexOf(beam) }] as never });
  pickers.clear();
  paint();
  await vi.waitFor(() => expect(rows()[0]).toBe('철골H-200×100×5.5×8 · 615.100 → 205.000 kg |  | −410.100 | ≥ −410.100 | 단가 없음'), wait);
  await go('DG');
  expect([marks().length, inside().filter((e) => e.type === 'TEXT').length]).toEqual([1, 2]);
  // 834차: 두 도면에서 같은 데를 한 점씩 찍어 맞춘다. 하나만 찍고 그만두면 그대로 둔다
  Object.assign(app, { activate: vi.fn((s: typeof st) => void (app.active = s)) });
  at.push({ x: 0, y: 0 }, null);
  button('한 점씩 찍어 맞추기').click();
  await vi.waitFor(() => expect(panel().querySelector('[role=status]')!.textContent).toBe('두 점을 모두 찍지 않아 맞추지 않았습니다.'), wait);
  expect([app.active === st, diffFor(billFor(app, st))!.align]).toEqual([true, null]);
  at.push({ x: 0, y: 3000 }, { x: 0, y: 0 });
  button('한 점씩 찍어 맞추기').click();
  await vi.waitFor(() => expect(lines()).toContain('앞 판을 오른쪽으로 0.0 mm, 위로 -3000.0 mm 옮겨 견줬습니다.'), wait);
  expect([app.active === st, diffFor(billFor(app, st))!.align, rows()[0]]).toEqual([true, { on: true, x: 0, y: -3000, sure: true }, '철골H-200×100×5.5×8 · 615.100 → 205.000 kg |  | −410.100 | ≥ −410.100 | 단가 없음']);
  // 넣은 거리를 잘못 넣으면 앞의 값으로 두고 말한다
  type('같은 자리로 보는 거리(mm)', '-3');
  expect(panel().querySelector('[role=status]')!.textContent).toBe('0에서 200 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.');
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, app.view.overlay.billdiff]).toEqual([true, null]);
});
