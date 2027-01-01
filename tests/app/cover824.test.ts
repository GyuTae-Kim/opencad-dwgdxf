// @vitest-environment jsdom
/** 824차: 덮는 범위의 판(COVERAGE) — 빈 값을 말하고, 기호와 거리를 넣으면 방마다 빠진 데와 가장 먼 점을 보이고, 재는 법과 볼 것을 바꾸고, 둘레를 넣고 저장한다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { coverage } from '../../src/app/cover-ui';
import * as files from '../../src/app/export';
import { MODEL_SPACE } from '../../src/core/model';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

it('빈 값을 말하고 · 기호와 거리를 넣으면 빠진 데와 먼 점이 나오고 · 앞의 값과 견주고 · 재는 법과 볼 것을 바꾸고 · 둘레를 넣고 저장한다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  const mark = d.block('소화기', () => void d.rect([-100, -100, 100, 100]));
  // 안이 10 × 8 m인 방 하나
  d.layer('벽체').rect([-200, -200, 10200, 8200]);
  d.rect([0, 0, 10000, 8000]);
  d.text('사무실', 5000, 4500, { h: 250 });
  d.layer('소방');
  const own = mark({ insert: { x: 2000, y: 2000, z: 0 } });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const [print, zoom] = [vi.fn(), vi.fn()];
  Object.assign(app, { edited: new Set(), activated: new Set(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, setSelection: vi.fn() });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: zoom });
  const go = (arg?: string): Promise<void> => coverage(app, { ...ctx(), print, getSelection: async () => [own] } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const field = (name: string): HTMLInputElement => [...panel().querySelectorAll<HTMLInputElement>('input,select')].find((x) => (x.getAttribute('aria-label') ?? x.closest('label')?.textContent)!.startsWith(name))!;
  const type = (name: string, value: string): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))(field(name));
  const texts = (): string[] => [...panel().querySelectorAll('.rq-said p')].map((p) => p.firstChild?.textContent ?? '');
  const row = (): string => [...panel().querySelector('.rq-scroll tbody tr')!.children].map((c) => (c.querySelector('button') ?? c).textContent!.trim()).join(' | ');
  const status = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;
  const painted = (): { text: string[]; fills: number } => {
    const g = new Proxy({} as Record<string, unknown>, { get: (o, k) => (k in o ? o[k as string] : (o[k as string] = vi.fn())), set: (o, k, v) => ((o[k as string] = v), true) });
    (app.view.overlay as unknown as { covers: (q: unknown) => void }).covers({ g, W: (x: number, y: number) => ({ x: x / 10, y: -y / 10 }), dark: false });
    const calls = (k: string): unknown[][] => (g[k] as ReturnType<typeof vi.fn>).mock.calls;
    return { text: calls('fillText').map((c) => String(c[0])), fills: calls('fill').length };
  };

  await go();
  expect([row(), texts().find((t) => t.startsWith('셈하려면')), button('표 넣기').disabled]).toEqual(['사무실 | 80.0 |  | ', '셈하려면 넣으십시오: 덮는 기호, 덮는 거리', true]);
  button('도면에서 기호 고르기').click();
  await vi.waitFor(() => expect(status()).toBe('덮는 기호로 골랐습니다: 소화기'));
  type('반경(m)', '2');
  // 반지름 2 m인 동그라미가 두 벽에 꼭 닿는다: 80 − 4π
  const lost = 80 - 4 * Math.PI;
  const far = Math.hypot(8, 6);
  expect(row()).toBe(`사무실 | 80.0 | ${lost.toFixed(2)} | ${far.toFixed(2)}`);
  type('반경(m)', '0');
  expect([status(), field('반경(m)').value]).toEqual(['0.1에서 1000 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.', '2']);
  button('사무실').click();
  expect([zoom.mock.calls.length, texts().find((t) => t.startsWith('1. '))]).toEqual([1, `1. ${lost.toFixed(2)} m² · 가장 먼 점 10.00 m (+8.00)`]);
  expect(painted()).toEqual({ text: ['10.00 m'], fills: 2 });
  button('빠진 데 1로 가기').click();
  expect(zoom.mock.calls.length).toBe(2);
  // 이 기호만의 거리: 방의 먼 귀까지
  type('소화기만의 거리(m)', '10');
  expect([row(), texts().find((t) => t.startsWith('모두 덮임'))]).toEqual(['사무실 | 80.0 | 0.00 | ', `모두 덮임 (앞의 값 ${lost.toFixed(2)}, −${lost.toFixed(2)})`]);
  type('소화기만의 거리(m)', '');
  type('벽에서 가장 가까운 거리', '3');
  expect(texts()).toEqual(expect.arrayContaining(['벽에 너무 가까운 기호 1', '벽에 너무 가까운 기호: 2.00 m']));
  type('거리를 재는 법', 'walk');
  expect([field('걸어가는 거리(m)').value, row().split(' | ')[3]]).toEqual(['2', '10.00']);
  // 볼 것을 하나 더: 아무것도 고르지 않은 것
  button('볼 것 더하기').click();
  expect([field('볼 것').value, texts().find((t) => t.startsWith('셈하려면'))]).toEqual(['j2', '셈하려면 넣으십시오: 덮는 기호, 덮는 거리']);
  type('볼 것', 'j1');
  expect(row().split(' | ')[3]).toBe('10.00');
  // 둘레를 넣는다: 빠진 데 하나(둥근 데가 벽에 닿아 바깥 둘레 하나)와 길
  const n = d.doc.blocks.get(MODEL_SPACE)!.entities.length;
  button('빠진 데의 둘레 넣기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^빠진 데의 둘레와 먼 길 \d개를 넣었습니다\./));
  const put = d.doc.blocks.get(MODEL_SPACE)!.entities.length - n;
  expect([Number(/\d+/.exec(status())![0]), button('넣은 둘레 지우기').hidden, button('넣은 것 맞추기').hidden]).toEqual([put, false, true]);
  type('걸어가는 거리(m)', '3');
  await vi.waitFor(() => expect(button('넣은 것 맞추기').hidden).toBe(false));
  button('넣은 것 맞추기').click();
  await vi.waitFor(() => expect(status()).toBe('넣은 것을 지금에 맞췄습니다.'));
  const saved = vi.spyOn(files, 'download').mockImplementation(() => {});
  button('CSV로 저장').click();
  expect(saved.mock.calls[0]![1]).toBe('평면_덮는범위.csv');
  // 방을 빼면 셈하지 않는다
  field('이 방은 보지 않기').click();
  expect(row()).toBe('사무실 | 80.0 |  | ');
  st.session.undo();
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, (app.view.overlay as unknown as { covers: unknown }).covers]).toEqual([true, null]);
});
