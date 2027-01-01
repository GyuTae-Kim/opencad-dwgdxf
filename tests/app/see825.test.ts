// @vitest-environment jsdom
/** 825차: 카메라에 보이는 데의 판(COVERAGE) — 빈 값을 말하고, 값을 넣으면 빠진 데와 겹쳐 보는 데와 문과 고른 선을 말하고, 기호 하나의 보는 쪽을 고친다. 굽은 방의 넓이가 방 면적표와 같다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { coversOf } from '../../src/app/cover';
import { coverage } from '../../src/app/cover-ui';
import { roomsOf } from '../../src/app/roomcmd';
import { MODEL_SPACE } from '../../src/core/model';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

function panelOf(d: PlanDoc, pick: () => string[]) {
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  Object.assign(app, { edited: new Set(), activated: new Set(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, setSelection: vi.fn() });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const go = (arg?: string): Promise<void> => coverage(app, { ...ctx(), print, getSelection: async () => pick() } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  return { st, app, go };
}
const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
const field = (name: string): HTMLInputElement => [...panel().querySelectorAll<HTMLInputElement>('input,select')].find((x) => (x.getAttribute('aria-label') ?? x.closest('label')?.textContent)!.startsWith(name))!;
const type = (name: string, value: string): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))(field(name));
const texts = (): string[] => [...panel().querySelectorAll('p')].map((p) => p.firstChild?.textContent ?? '');
const row = (): string => [...panel().querySelector('.rq-scroll tbody tr')!.children].map((c) => (c.querySelector('button') ?? c).textContent!.trim()).join(' | ');

it('빈 값을 말하고 · 값을 넣으면 보이지 않는 데와 문을 말하고 · 기호 하나의 쪽을 고치고 · 선을 골라 보고 · 높이에서 셈한 거리와 화소를 적는다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  const cam = d.block('CCTV', () => void d.path([-100, -60], [100, 0], [-100, 60], [-100, -60]));
  // 안이 10 × 8 m인 방. 왼쪽 벽의 y 3,000 ~ 3,900에 트인 데
  d.layer('벽체').path([0, 3000], [0, 0], [10000, 0], [10000, 8000], [0, 8000], [0, 3900], [-200, 3900], [-200, 8200], [10200, 8200], [10200, -200], [-200, -200], [-200, 3000], [0, 3000]);
  d.text('로비', 5000, 4500, { h: 250 });
  d.layer('보안');
  cam({ insert: { x: 5000, y: 4000, z: 0 } });
  const line = d.layer('0').line(8000, 0, 8000, 8000);
  const { app, go } = panelOf(d, () => [line]);
  await go();
  type('거리를 재는 법', 'see');
  expect(texts()).toContain('셈하려면 넣으십시오: 덮는 기호, 가장 먼 거리, 그림에서 보는 쪽, 가로로 보는 각, 바로 밑의 못 보는 거리');
  field('CCTV').click();
  await vi.waitFor(() => expect(texts()).toContain('셈하려면 넣으십시오: 가장 먼 거리, 그림에서 보는 쪽, 가로로 보는 각, 바로 밑의 못 보는 거리'));
  for (const [k, v] of [['가장 먼 거리(m)', '20'], ['그림에서 보는 쪽', '0'], ['가로로 보는 각', '90'], ['바로 밑의 못 보는 거리(m)', '0'], ['가로 화소', '1920']] as const) type(k, v);
  // 오른쪽 벽까지의 세모 25에서 위아래로 넘친 둘(높이 1)을 뺀다
  const seen = 25 - 1;
  expect(row()).toBe(`로비 | 80.0 | ${(80 - seen).toFixed(2)} | 0.00`);
  expect(texts()).toEqual(expect.arrayContaining(['보이지 않는 문 \u00b7 트인 데 1', '카메라의 정면에서 1 m에 드는 가로 화소: 2 m 480 \u00b7 5 m 192 \u00b7 10 m 96 \u00b7 15 m 64 \u00b7 20 m 48']));
  // 화살표는 오른쪽으로 30 px
  const g = new Proxy({} as Record<string, unknown>, { get: (o, k) => (k in o ? o[k as string] : (o[k as string] = vi.fn())), set: (o, k, v) => ((o[k as string] = v), true) });
  (app.view.overlay as unknown as { covers: (q: unknown) => void }).covers({ g, W: (x: number, y: number) => ({ x: x / 10, y: -y / 10 }), dark: false });
  expect((g.lineTo as ReturnType<typeof vi.fn>).mock.calls).toContainEqual([530, -400]);
  // 방을 누르고 그 기호가 왼쪽을 보게 고치면 트인 데를 다 본다
  button('로비').click();
  type('CCTV 1의 보는 쪽', '180');
  expect(texts()).toEqual(expect.arrayContaining(['문 \u00b7 트인 데 1: 다 보임 (0.90 m)', `보는 넓이 ${seen.toFixed(2)} m\u00b2 \u00b7 사람이 정한 쪽`]));
  button('그림의 쪽으로 되돌리기').click();
  expect(field('CCTV 1의 보는 쪽').value).toBe('0');
  // 고른 선: x = 8,000에서 3 m 앞이라 6 m가 보인다
  button('보이는지 볼 선 고르기').click();
  await vi.waitFor(() => expect(texts()).toContain('고른 선 1: 6.00 / 8.00 m만 보임'));
  button('고른 선 버리기').click();
  expect(texts().some((t) => t.startsWith('고른 선'))).toBe(false);
  // 높이에서: 2.5 m 위에서 30° 내려다보고 세로로 50°
  type('바로 밑의 못 보는 데', 'tilt');
  for (const [k, v] of [['다는 높이', '2.5'], ['보려는 높이', '0'], ['가운데가 내려다보는 각', '30'], ['세로로 보는 각', '50']] as const) type(k, v);
  const deg = Math.PI / 180;
  expect(texts().find((t) => t.startsWith('정면에서'))).toContain(`정면에서 ${(2.5 / Math.tan(55 * deg)).toFixed(2)} m부터 ${Math.sqrt(400 - 6.25).toFixed(2)} m까지 보입니다.`);
  type('보려는 높이', '3');
  expect(texts()).toContain('셈하려면 넣으십시오: 보려는 높이보다 높은 다는 높이');
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(panel().hidden).toBe(true);
});

it('방 면적표의 굽은 방도 둥근 대로의 넓이와 0.05 % 안에서 같다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  // 6 × 8 m에 반지름 4 m인 반원을 붙인 방
  d.layer('둘레').path([0, -4000], [6000, -4000], [6000, 4000], [0, 4000]);
  d.arc(0, 0, 4000, 90, 270);
  const { st, app } = panelOf(d, () => []);
  const rooms = roomsOf(app);
  rooms.add(rooms.list(st), { space: MODEL_SPACE, vp: '', p: { x: 1000, y: 0 }, px: 20, view: [-9000, -9000, 15000, 9000], to: (v: unknown) => v } as never);
  const { read } = await coversOf(app, st);
  const a = rooms.list(st).rooms[0]!.a / 1e6;
  expect([read.from, a.toFixed(4), Math.abs(read.rooms[0]!.area / a - 1) < 5e-4]).toEqual(['list', (48 + 8 * Math.PI).toFixed(4), true]);
});
