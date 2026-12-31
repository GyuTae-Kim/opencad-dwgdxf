// @vitest-environment jsdom
/** 823차: 조도 계산의 판(ROOMLIGHT) — 비어 있는 값을 말하고, 넣으면 개수와 식을 보이고, 조명률 표와 배광 파일을 읽고, 늘어놓아 보고 넣고, 표를 넣고 저장한다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as drawings from '../../src/app/drawingfiles';
import * as files from '../../src/app/export';
import { lightsOf } from '../../src/app/light';
import { roomLight } from '../../src/app/light-ui';
import { roomsOf } from '../../src/app/roomcmd';
import { MODEL_SPACE } from '../../src/core/model';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

/** jsdom의 File에는 text가 없다 */
const file = (name: string, text: string): File => Object.assign(new File([text], name), { text: async () => text });

it('빈 값을 말하고 · 넣으면 식과 개수가 나오고 · 표와 배광 파일을 읽고 · 늘어놓아 보고 넣고 · 고친 값을 앞의 값과 견준다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  const lamp = d.block('LED등', () => void d.rect([-300, -300, 300, 300]));
  d.layer('벽체').rect([-200, -200, 10200, 8200]);
  d.rect([0, 0, 10000, 8000]);
  d.text('사무실', 5000, 4000, { h: 250 });
  d.layer('전등');
  lamp({ insert: { x: 2500, y: 2000, z: 0 } });
  const out = lamp({ insert: { x: 30000, y: 0, z: 0 } });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const [print, zoom, pickOut] = [vi.fn(), vi.fn(), vi.fn()];
  Object.assign(app, { edited: new Set(), activated: new Set(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, setSelection: pickOut });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: zoom });
  const go = (arg?: string): Promise<void> => roomLight(app, { ...ctx(), print, getSelection: async () => [] } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const field = (name: string): HTMLInputElement => [...panel().querySelectorAll<HTMLInputElement>('input,select')].find((x) => x.closest('label')?.textContent!.startsWith(name))!;
  const type = (name: string, value: string): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))(field(name));
  const texts = (): string[] => [...panel().querySelectorAll('.rq-said p')].map((p) => p.firstChild?.textContent ?? '');
  const rows = (): string[] => [...panel().querySelectorAll('.rq-scroll tbody tr')].map((r) => [...r.children].map((c) => (c.querySelector('button') ?? c).textContent!.trim()).join(' | '));
  const status = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;
  const painted = (): string[] => {
    const g = new Proxy({} as Record<string, unknown>, { get: (o, k) => (k in o ? o[k as string] : (o[k as string] = vi.fn())), set: (o, k, v) => ((o[k as string] = v), true) });
    (app.view.overlay as unknown as { lights: (q: unknown) => void }).lights({ g, W: (x: number, y: number) => ({ x: x / 10, y: -y / 10 }), dark: false });
    return ((g.fillText as ReturnType<typeof vi.fn>)?.mock?.calls ?? []).map((c) => String(c[0]));
  };

  await go();
  expect([rows(), texts().find((t) => t.startsWith('드는 개수를 내려면'))]).toEqual([['사무실 | 80.0 | 1 / ? |  | '], '드는 개수를 내려면 넣으십시오: 바라는 밝기, 작업면의 높이, 등을 다는 높이, 광속, 보수율, 조명률']);
  button('방 밖의 등 1').click();
  expect([zoom.mock.calls.length, pickOut.mock.calls.at(-1)]).toEqual([1, [[out]]]);
  type('바라는 밝기', '500');
  type('작업면의 높이', '0.8');
  type('바닥에서 등까지의 높이', '2.8');
  type('보수율', '0.8');
  type('광속(lm)', '4000');
  type('조명률', '0.6');
  type('보수율', '3');
  expect([status(), field('보수율').value]).toEqual(['0.01에서 1 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.', '0.8']);
  // 램프의 광속만으로는 점마다의 밝기를 내지 못한다: 효율이 비었다
  button('사무실').click();
  expect(texts().filter((t) => /^(?:드는 개수 =|점마다의 밝기를)/.test(t))).toEqual(['드는 개수 = 500 × 80.00 ÷ (4000 × 0.600 × 0.8) = 20.83 → 21', '점마다의 밝기를 내지 못했습니다. 빈 값: 기구의 효율']);
  type('넣은 광속은', 'out');
  type('조명률은 어느 광속에', 'out');
  // 등 하나의 바로 아래 가까이: 4,000 ÷ π × 0.8 × 4 ÷ (0.125 + 4)²
  expect([rows()[0]!.split(' | ').slice(0, 3), painted().includes('239'), texts().some((t) => t.startsWith('점마다: 평균 '))]).toEqual([['사무실', '80.0', '1 / 21'], true, true]);
  // 조명률 표
  const pad = panel().querySelector('textarea')!;
  pad.value = '지수 70/50/20 50/30/10\n1 50\n2 60 50';
  button('표 읽기').click();
  expect(status()).toBe('조명률 표의 2째 줄을 읽지 못했습니다. 빈 칸이나 수가 아닌 것, 같은 지수의 줄이 있는지 보십시오.');
  pad.value = '지수 70/50/20 50/30/10\n1 50 40\n3 70 60';
  button('표 읽기').click();
  expect([status(), texts().find((t) => t.startsWith('드는 개수를 내지'))]).toEqual(['조명률 표를 읽었습니다: 지수 2줄, 반사율 2칸. %로 적힌 값으로 읽었습니다.', '드는 개수를 내지 못했습니다. 빈 값: 조명률 표의 칸']);
  type('조명률 표의 칸(반사율)', '70/50/20');
  // 지수 2.222: 0.5 + 0.2 × 1.222 ÷ 2 = 0.622
  expect(texts().find((t) => t.startsWith('드는 개수 ='))).toBe('드는 개수 = 500 × 80.00 ÷ (4000 × 0.622 × 0.8) = 20.09 → 21');
  // 배광 파일: 램프 1,000 lm, 모든 쪽에 100 cd
  const pick = vi.spyOn(drawings, 'pickFiles');
  pick.mockResolvedValueOnce([file('b.ies', 'TILT=INCLUDE')]);
  button('배광 파일(IES) 고르기').click();
  await vi.waitFor(() => expect(status()).toBe('「b.ies」 파일을 읽지 못했습니다: 램프를 기울인 보정(TILT)이 든 파일은 읽지 못합니다'));
  pick.mockResolvedValueOnce([file('a.ies', 'IESNA:LM-63-2002\nTILT=NONE\n1 1000 1 2 1 1 2 0 0 0\n1 1 36\n0 90\n0\n100 100')]);
  button('배광 파일(IES) 고르기').click();
  await vi.waitFor(() => expect(status()).toBe('배광 파일을 읽었습니다: a.ies'));
  // 넣은 4,000 lm에 맞춰 키운다: 100 × 4,000 ÷ 200π = 636.6 cd. (2,250, 1,750)에서 636.6 × 0.8 × 2 ÷ 4.125^1.5
  expect([painted().includes(String(Math.round((4000 / (2 * Math.PI)) * 0.8 * 2 * 4.125 ** -1.5))), field('용량(W)').placeholder]).toEqual([true, '36']);
  // 늘어놓아 본다
  button('늘어놓아 보기').click();
  expect(texts().find((t) => t.includes('줄 × '))).toMatch(/^\d줄 × \d칸에 2\d개/);
  expect(button('이 방에 넣기')).toBeUndefined();
  const one = d.doc.blocks.get(MODEL_SPACE)!.entities.length;
  button('있던 등 1개를 지우고 이 방에 넣기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^등 2\d개를 넣었습니다\.$/));
  const n = Number(/\d+/.exec(status())![0]);
  expect([d.doc.blocks.get(MODEL_SPACE)!.entities.length - one, rows()[0]!.split(' | ')[2], texts().some((t) => t.startsWith(`놓인 등 ${n}개 (앞의 값 1, +${n - 1})`))]).toEqual([n - 1, `${n} / 21`, true]);
  // 저장과 닫기
  const saved = vi.spyOn(files, 'download').mockImplementation(() => {});
  button('CSV로 저장').click();
  expect(saved.mock.calls[0]![1]).toBe('평면_조도계산.csv');
  st.session.undo();
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, (app.view.overlay as unknown as { lights: unknown }).lights]).toEqual([true, null]);
});

it('방 면적표의 방: 면적표가 뺀 안쪽 도형 가운데 기둥만 막는 것이고, 등과 가구는 아니다. 기둥으로 보지 않은 것의 수를 말하고, 방을 더하면 따라 읽는다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  const lamp = d.block('LED등', () => void d.rect([-300, -300, 300, 300]));
  d.layer('벽체').rect([-200, -200, 14300, 8200]);
  d.rect([0, 0, 10000, 8000]);
  d.rect([10100, 0, 14100, 8000]);
  // 벽의 도면층에 그린 기둥, 기둥의 도면층에 그린 기둥, 책상
  d.rect([5000, 2000, 5500, 2500]);
  d.layer('기둥').rect([2000, 5000, 2600, 5600]);
  d.layer('가구').rect([7000, 5000, 8000, 5800]);
  d.layer('전등');
  for (const [x, y] of [[5250, 1250], [8000, 2000]]) lamp({ insert: { x: x!, y: y!, z: 0 } });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  Object.assign(app, { edited: new Set(), activated: new Set(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print() {} }, setSelection: vi.fn() });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const rooms = roomsOf(app);
  const add = (x: number, y: number): unknown => rooms.add(rooms.list(st), { space: MODEL_SPACE, vp: '', p: { x, y }, px: 20, view: [-1000, -1000, 15000, 9000], to: (v: unknown) => v } as never);
  add(1000, 1000);
  // 면적표는 닫힌 도형을 모두 뺀다: 80 − 0.25 − 0.36 − 0.8 − 0.36 × 2
  expect((rooms.list(st).rooms[0]!.a / 1e6).toFixed(3)).toBe('77.870');
  await roomLight(app, { ...ctx(), print() {} } as never);
  const set = await lightsOf(app, st);
  expect([set.read.from, set.rooms.map((r) => [r.room.area.toFixed(3), r.room.shape.inner.length, r.lights.length])]).toEqual(['list', [['79.390', 2, 2]]]);
  const said = [...document.querySelectorAll('.rq-panel .rq-said p')].map((p) => p.firstChild?.textContent);
  expect(said.filter((t) => /기둥/.test(t ?? '')).slice(0, 2)).toEqual(['벽의 도면층에 홀로 선 직사각형이나 원 1개를 기둥으로 보았습니다.', '기둥으로 보지 않은 안쪽 도형 1개. 기둥이면 방의 둘레와 함께 고르십시오.']);
  add(12000, 1000);
  expect([set.late, (await lightsOf(app, st)).rooms.length, set.late]).toEqual([true, 2, false]);
});
