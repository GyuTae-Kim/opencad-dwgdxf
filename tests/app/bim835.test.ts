// @vitest-environment jsdom
/** 835차: 여러 층과 바닥판의 판(IFCEXPORT) — 층을 더하고, 그 층의 도면으로 가고, 비운 것과 층끼리 맞지 않는 데를 말하고, 뚫을 데를 정하고, 도면 탭을 따라가고, 저장한다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { ifcExport } from '../../src/app/bim-ui';
import { houseOf } from '../../src/app/bimhouse';
import type { DocState } from '../../src/app/docstate';
import * as files from '../../src/app/export';
import * as free from '../../src/app/freerect';
import { PlanDoc, ctx, planApp } from '../plansheet';
import { pickerOf } from './nestmodel';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

/** 바깥 12 × 4.4 m, 거실 · 계단실(2.5 × 4) · 안방. off = 도면의 원점에서 비킨 만큼 */
function plan(off: number): DocState {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  d.at = { ...d.at, x: off };
  d.layer('벽체').rect([0, 0, 12000, 4400]);
  const rooms = [['거실', 200, 5200], ['계단실', 5400, 7900], ['안방', 8100, 11800]] as const;
  for (const [, a, b] of rooms) d.rect([a, 200, b, 4200]);
  d.layer('글');
  for (const [name, a, b] of rooms) d.text(name, (a + b) / 2, 2000, { h: 200, align: 1 });
  return planApp(d).st;
}

it('층을 더하고 · 그 도면으로 가고 · 맞지 않는 데를 말하고 · 뚫을 데를 정하고 · 도면 탭을 따라가고 · 저장한다', async () => {
  const docs = [plan(0), plan(70000)];
  [docs[0]!.saveName, docs[1]!.saveName] = ['1층.dwg', '2층.dwg'];
  const el = document.body.appendChild(document.createElement('div'));
  const view = { el, overlay: {} as Record<string, ((q: unknown) => void) | null>, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y }), zoomRect: vi.fn() };
  const print = vi.fn();
  const points: { x: number; y: number }[] = [];
  /** 점을 묻는 동안 초점이 판에 있었는지: 있으면 친 좌표가 명령행에 닿지 않는다 */
  const asked: boolean[] = [];
  const app = { active: docs[0]!, docs, view, commitHooks: [], coverEls: [], edits: { flush: async () => {} }, ensureScene: async () => {}, setSpace: vi.fn(), cmd: { el, print }, pickerFor: (st: DocState) => pickerOf(st.doc), activated: new Set<() => void>(), /* 진짜처럼 화면의 그림을 비운 뒤 알린다 */ activate: vi.fn((st: DocState) => ((app.active = st), (view.overlay = {}), app.activated.forEach((f) => f()))), run: vi.fn((_: string, arg?: string) => go(arg)) };
  const go = (arg?: string): Promise<void> => ifcExport(app as never as App, { ...ctx(), print, getPoint: async () => ((p) => (asked.push(!!document.activeElement?.closest('.rq-panel')), p ? { point: p } : { key: '' }))(points.shift()) } as never, arg);
  const shown = vi.spyOn(free, 'showFree').mockReturnValue(true);
  const saved = vi.spyOn(files, 'download').mockImplementation(() => {});
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const nameOf = (x: Element): string => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent ?? '';
  const find = (sel: string, name: string): HTMLElement => [...panel().querySelectorAll<HTMLElement>(sel)].find((x) => nameOf(x).startsWith(name))!;
  const button = (name: string): HTMLButtonElement => find('button', name) as HTMLButtonElement;
  const type = (...list: [string, string][]): void => list.forEach(([name, v]) => ((x) => ((x.value = v), x.dispatchEvent(new Event('change', { bubbles: true }))))(find('input:not([type=checkbox]),select', name) as HTMLInputElement));
  const bad = (): string[] => [...panel().querySelectorAll('.rq-said>p.bad:not([hidden], [role=status])')].map((p) => [...p.childNodes].map((n) => n.textContent).join(''));
  const table = (): string[] => [...panel().querySelectorAll('.rq-scroll[aria-label="층"] tbody>tr')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  const rowsOf = (): string[] => [...panel().querySelectorAll('.rq-scroll tbody>tr')].map((tr) => tr.textContent!);
  const paint = (): void => view.overlay.bim!({ g: new Proxy({}, { get: () => () => {}, set: () => true }), W: (x: number, y: number) => ({ x, y }), dark: false });
  const house = (): ReturnType<typeof houseOf> => houseOf(app as never, docs[0]!);

  await go();
  type(['층의 이름', '1층'], ['바닥의 높이', '0'], ['벽 높이', '2700'], ['방 높이', '2400'], ['바닥판 두께', '150']);
  // 한 층뿐이면 계단실을 뚫을지 모른다
  expect(bad()).toEqual(['바닥을 뚫을지 정하지 않은 데가 있어 바닥판을 만들지 않습니다. 아래에서 정하십시오.', '아래에 층이 있으면 뚫고 없으면 막을 데 1 계단실']);
  // 다른 도면을 층으로 더하면 그 도면으로 간다
  type(['더할 층의 도면', '2층.dwg']);
  button('층 더하기').click();
  await vi.waitFor(() => expect([app.active, table().length]).toEqual([docs[1], 3]), { timeout: 10_000 });
  expect([bad().slice(0, 2), button('IFC로 저장').disabled, table()]).toEqual([['1층 \u2014 비었거나 맞지 않는 것: 맞출 점', '#2 \u2014 비었거나 맞지 않는 것: 층의 이름, 바닥의 높이, 맞출 점'], true, ['#2? \u00b7 2층.dwg | 44.80 | 21.60 | 0.00 | 0.00', '1층0 \u00b7 1층.dwg | 44.80 | 21.60 | 0.00 | 0.00', '합계 | 89.60 | 43.20 | 0.00 | 0.00']]);
  type(['층의 이름', '2층'], ['바닥의 높이', '2900'], ['바닥판 두께', '180']);
  // 아래에 층이 생겼다: 맨 아래의 계단실은 막고 위층의 것은 뚫는다. 52.8 × 0.15와 42.8 × 0.18
  expect(table().map((r) => r.split(' | ').at(-1))).toEqual(['7.70', '7.92', '15.62']);
  // 맞출 점: 2층에서 찍고, 1층으로 가서 도면의 원점을 쓴다
  points.push({ x: 70000, y: 0 });
  button('기준점 찍기').click();
  await vi.waitFor(() => expect(house().floors[1]!.cfg.base).toEqual([70000, 0]), { timeout: 10_000 });
  button('1층').click();
  await vi.waitFor(() => expect([app.active, button('1층').getAttribute('aria-pressed')]).toEqual([docs[0], 'true']), { timeout: 10_000 });
  button('도면의 원점으로').click();
  // 벽 2,700의 위는 위층 바닥판의 밑 2,720에서 20 뜬다
  expect([bad(), button('IFC로 저장').disabled]).toEqual([['벽의 위와 위층 바닥판 사이가 20 mm 뜸 6'], false]);
  const before = shown.mock.calls.length;
  button('벽의 위와 위층 바닥판 사이가 20 mm 뜸').click();
  expect(shown.mock.calls.length).toBe(before + 1);
  type(['벽 높이', '2720']);
  expect(bad()).toEqual([]);

  // 도면 탭을 바꾸면 그 도면의 층을 본다
  app.activate(docs[1]!);
  expect([button('2층').getAttribute('aria-pressed'), panel().hidden, typeof view.overlay.bim]).toEqual(['true', false, 'function']);
  // 뚫을 데의 표를 빼면 막고, 도면에서 찍으면 다시 뚫는다. 네모도 두른다
  const well = (): HTMLInputElement => find('input[type=checkbox]', '계단실') as HTMLInputElement;
  expect(well().checked).toBe(true);
  well().click();
  expect(table()[0]!.split(' | ').at(-1)).toBe('9.50');
  points.push({ x: 76000, y: 1000 });
  button('뚫거나 막을 방 찍기').click();
  await vi.waitFor(() => expect(well().checked).toBe(true), { timeout: 10_000 });
  points.push({ x: 71000, y: 1000 }, { x: 72000, y: 2000 });
  button('구멍 두르기').click();
  await vi.waitFor(() => expect(table()[0]!.split(' | ').at(-1)).toBe('7.52'), { timeout: 10_000 });
  points.push({ x: 90000, y: 90000 });
  await go('VOID');
  points.push({ x: 71000, y: 1000 }, { x: 71050, y: 2000 });
  await go('HOLE');
  expect(print.mock.calls.map((c) => c[0])).toEqual(['그 점을 두른 방을 찾지 못했습니다. 「구멍 두르기」로 네모를 두르십시오.', '한 변이 100 mm보다 작은 구멍은 만들지 않습니다.']);

  expect(asked.includes(true)).toBe(false);

  // 저장: 첫 도면의 이름으로
  button('IFC로 저장').click();
  expect([saved.mock.calls.map((c) => c[1]), panel().querySelector('[role=status]')!.textContent]).toEqual([['1층.ifc'], 'IFC 파일을 저장했습니다: 벽 12, 문 0, 창 0, 방 6, 기둥 0. 다시 읽어 잰 길이와 넓이와 자리가 평면과 같습니다. 층 2, 바닥판 2.']);
  // 두른 네모를 바꾸면 맞출 점은 옛 네모의 것이라 비운다
  points.push({ x: 60000, y: -5000 }, { x: 90000, y: 9000 });
  await go('AREA');
  expect([house().floors[1]!.cfg.base, bad()[0]]).toEqual([null, '2층 \u2014 비었거나 맞지 않는 것: 맞출 점']);
  // 도면을 닫으면 그렇다고 말한다. 층을 빼면 앞의 한 층이다
  docs.pop();
  app.activate(docs[0]!);
  paint();
  await vi.waitFor(() => expect(bad()[0]).toBe('2층 \u2014 비었거나 맞지 않는 것: 도면이 닫혀 있음, 맞출 점 (2층.dwg)'), { timeout: 10_000 });
  button('2층').click();
  await vi.waitFor(() => expect(button('이 층 빼기')).toBeTruthy(), { timeout: 10_000 });
  button('이 층 빼기').click();
  await vi.waitFor(() => expect([house().floors.length, panel().querySelectorAll('.rq-scroll:not([hidden]) table').length]).toEqual([1, 1]), { timeout: 10_000 });
  // 층이 아닌 도면으로 가면 판을 숨기고, 첫 도면을 닫으면 판을 닫는다
  const other = plan(0);
  docs.push(other);
  app.activate(other);
  expect([panel().hidden, view.overlay.bim]).toEqual([true, undefined]);
  app.activate(docs[0]!);
  expect(panel().hidden).toBe(false);
  docs.shift();
  app.activate(other);
  await go();
  expect([panel().hidden, rowsOf().length]).toEqual([false, 0]);
});
