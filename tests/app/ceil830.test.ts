// @vitest-environment jsdom
/** 830차: 천장 나누기의 판(CEILLAYOUT) — 천장재를 더하고, 빈 값을 말하고, 이름의 말이 같은 방들에 고르고, 좁은 조각과 비킨 기구를 말하고, 시작을 옮기고, 그림으로 보이고, 그리고, 표를 넣고, 옛것이 되면 맞추고, 파일로 낸다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ceilLayout } from '../../src/app/ceil-ui';
import { lateThings } from '../../src/app/drawnlate';
import * as files from '../../src/app/export';
import { MODEL_SPACE } from '../../src/core/model';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

it('천장재를 더하고 · 방에 고르고 · 좁은 조각과 비킨 기구를 고치고 · 그리고 · 표를 넣고 · 옛것이 되면 맞춘다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  // 안이 4 × 3 m. 등 하나는 칸의 가운데, 디퓨저 하나는 10과 5만큼 비킴
  d.layer('벽체').rect([0, 0, 4000, 3000]);
  d.rect([-200, -200, 4200, 3200]);
  d.layer('글').text('회의실 1', 2000, 1500, { h: 150 });
  d.layer('전등');
  for (const [name, w, x, y] of [['LED 등', 600, 800, 900], ['디퓨저', 300, 3210, 2105]] as const) d.block(name, () => void d.rect([-w / 2, -w / 2, w / 2, w / 2]))({ insert: { x, y, z: 0 } });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  const zoom = vi.fn();
  Object.assign(app, { docs: [st], setSelection: vi.fn(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, text: new TextEngine(null), fontLib: { require: async () => {}, cjkFace: { glyph: () => null } } });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: zoom });
  let picked = { x: 0, y: -4000 };
  const go = (arg?: string): Promise<void> => ceilLayout(app, { ...ctx(), print, getPoint: async () => ({ point: picked }) } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const field = (name: string): HTMLInputElement => [...panel().querySelectorAll<HTMLInputElement>('input,select')].find((x) => (x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? '').startsWith(name))!;
  const type = (name: string, value: string): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))(field(name));
  const rows = (): string[] => [...panel().querySelectorAll('.rq-scroll tbody>tr')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  const notes = (kind: string): string[] => [...panel().querySelectorAll(`.rq-said>p.${kind}:not([hidden])`)].map((p) => p.firstChild!.textContent!);
  const status = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;

  await go();
  expect([rows(), button('도면에 그리기').disabled, panel().textContent!.includes('평면에서 방 1곳을 읽었습니다.')]).toEqual([[], true, true]);
  button('텍스').click();
  expect(notes('bad')).toEqual(['텍스: 「어느 방에」에서 방의 이름마다 천장재를 고르십시오.']);
  type('회의실 \u00b7 1', 'k1');
  expect([rows(), notes('bad')]).toEqual([['텍스 |  |  |  | ', '회의실 1 | ? | ? | ? | '], ['텍스: 나누려면 넣으십시오: 판의 가로, 판의 세로, 줄눈의 폭, 놓는 쪽, 좌우로 시작하는 데, 위아래로 시작하는 데']]);
  for (const [name, v] of [['판의 가로', '600'], ['판의 세로', '600'], ['줄눈의 폭', '0'], ['놓는 쪽', 'plan'], ['좌우로', 'joint'], ['위아래로', 'tile']]) type(name!, v!);
  // 가로 200 + 6 × 600 + 200, 세로 5칸
  expect([rows(), notes('bad')]).toEqual([['텍스 | 30 | 10 | ? | ?', '회의실 1 | 12.00 | 30 | 10 | '], ['텍스: 버리는 몫을 넣어야 시킬 장수를 냅니다.']]);
  expect(panel().textContent).toContain('틀(T바 \u00b7 M바)과 행거 볼트는 셈하지 않았습니다.');
  for (const [name, v] of [['판의 버리는 몫', '5'], ['몰딩의 버리는 몫', '5'], ['가장 좁아도 되는 조각', '300']]) type(name!, v!);
  expect([rows()[0], notes('bad')]).toEqual(['텍스 | 30 | 10 | 42 | 14.7', ['너무 좁은 조각이 있는 방과 가장 좁은 데(mm) 1']]);
  type('판의 가로', '30');
  expect([status(), field('판의 가로').value]).toEqual(['50에서 5000 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.', '600']);
  // 방을 고르면 그 방으로 가고, 말한 만큼 옮기면 좁은 조각이 없어진다
  button('너무 좁은 조각이 있는 방과 가장 좁은 데(mm) 회의실 1 200').click();
  expect([zoom.mock.calls.length, panel().textContent!.includes('300 mm보다 좁은 조각이 10개 있습니다. 가장 좁은 데가 200 mm입니다.')]).toEqual([1, true]);
  // 200만큼 옮기면 한쪽은 온 장이 벽에 닿고 다른 쪽에 400이 남는다
  button('그만큼 옮기기').focus();
  button('그만큼 옮기기').click();
  // 누른 단추가 없어져도 초점은 그 칸에 남는다
  expect(document.activeElement?.textContent).toBe('방 하나');
  expect([rows()[0], notes('bad')]).toEqual(['텍스 | 30 | 5 | 37 | 14.7', []]);
  // 줄과 견줄 기구를 고른다
  for (const name of ['LED 등 \u00b7 1 \u00b7 600\u00d7600', '디퓨저 \u00b7 1 \u00b7 300\u00d7300']) field(name).click();
  // 줄이 400 · 1,000 · 1,600에 오니 등은 100만큼 비켜 틀에 걸리고, 디퓨저도 비켰다
  expect([rows()[1], notes('bad'), !!button('틀에 걸린 기구와 옮길 거리(mm) 회의실 1 LED 등 (\u2212100, 0)')]).toEqual(['회의실 1 | 12.00 | 30 | 5 | 2/2', ['틀에 걸린 기구와 옮길 거리(mm) 1'], true]);
  type('디퓨저: 실제의 긴 변(mm)', '1200');
  type('디퓨저: 실제의 짧은 변(mm)', '300');
  expect(notes('bad').slice(1)).toEqual(['크기나 놓인 쪽을 모르는 기구. 견주지 않았습니다. 「줄과 견줄 기구」에서 크기를 넣으십시오. 1']);
  type('디퓨저: 실제의 긴 변(mm)', '');
  type('디퓨저: 실제의 짧은 변(mm)', '');
  // 그림: 줄은 점선이고, 비킨 기구마다 옮길 거리를 적는다
  const wrote: string[] = [];
  const dash = vi.fn();
  const pen: Record<string, unknown> = { fillText: (t: string) => void wrote.push(t), setLineDash: dash };
  (app.view.overlay as unknown as { ceils: (q: unknown) => void }).ceils({ g: new Proxy(pen, { get: (o, key) => (key in o ? o[key as string] : () => {}), set: (o, key, v) => ((o[key as string] = v), true) }), W: (x: number, y: number) => ({ x: x / 10, y: -y / 10 }), dark: false });
  expect([wrote.length > 0, dash.mock.calls[0]]).toEqual([true, [[5, 4]]]);
  // 시작점을 찍으면 그 점이 판의 왼쪽 아래 귀다: (500, 0)에서 가로 500 + 5 × 600 + 500. 등은 제자리에, 디퓨저는 10과 5만큼 비킨다
  picked = { x: 500, y: 0 };
  button('시작점 찍기').click();
  await vi.waitFor(() => expect(field('이 방만 좌우로').value).toBe('point'), { timeout: 10_000 });
  expect([rows(), notes('dim').find((t) => t.startsWith('칸의 가운데에서 비킨')), !!button('칸의 가운데에서 비킨 기구와 옮길 거리(mm) 회의실 1 디퓨저 (\u221210, \u22125)')]).toEqual([['텍스 | 25 | 10 | 37 | 14.7', '회의실 1 | 12.00 | 25 | 10 | 1/2'], '칸의 가운데에서 비킨 기구와 옮길 거리(mm) 1', true]);
  // 그리기와 표
  const count = (): number => st.doc.blocks.get(MODEL_SPACE)!.entities.length;
  const n = count();
  button('도면에 그리기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^방 1곳에 줄눈을 그었습니다\./), { timeout: 10_000 });
  picked = { x: 0, y: -4000 };
  button('표 넣기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^표를 넣었습니다\./), { timeout: 10_000 });
  expect([count(), (await lateThings(app, st)).length, button('넣은 것 맞추기').hidden]).toEqual([n + 2, 0, true]);
  button('디퓨저 (\u221210, \u22125)에 줄 맞추기').click();
  await vi.waitFor(() => expect(button('넣은 것 맞추기').hidden).toBe(false), { timeout: 10_000 });
  expect((await lateThings(app, st)).map((x) => x.text)).toEqual(['지금과 다른 천장의 줄눈 그림 1개', '지금과 다른 천장 나누기 표']);
  button('넣은 것 맞추기').click();
  await vi.waitFor(() => expect(status()).toBe('넣은 것을 지금 값에 맞췄습니다.'), { timeout: 10_000 });
  expect([count(), (await lateThings(app, st)).length]).toEqual([n + 2, 0]);
  const saved = vi.spyOn(files, 'download').mockImplementation(() => {});
  button('CSV로 저장').click();
  expect(saved.mock.calls[0]![1]).toMatch(/_천장나누기\.csv$/);
  button('이 천장재 지우기').click();
  expect(rows()).toEqual([]);
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, (app.view.overlay as unknown as { ceils: unknown }).ceils]).toEqual([true, null]);
});
