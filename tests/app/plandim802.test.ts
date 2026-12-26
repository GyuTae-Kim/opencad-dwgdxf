// @vitest-environment jsdom
/** 802차: 평면 치수의 판(PLANDIM) — 평면을 두르고, 줄을 끄고, 끝을 바꾸고, 넣고, 도면을 고친 뒤 다시 읽기. 읽지 못한 벽을 말하고, 화면에 옅게 그리기 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { planDim } from '../../src/app/plandim-ui';
import { PlanDoc, ctx, dimsIn, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

const panel = (): HTMLElement => document.querySelector('.pd-panel')!;
const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
const said = (): string[] => [...panel().querySelectorAll('.pd-said p:not([hidden])')].map((p) => p.textContent!);
const field = (label: string): HTMLInputElement => [...panel().querySelectorAll('.pd-field')].find((l) => l.firstElementChild!.textContent === label)!.querySelector('input, select')!;
const change = (i: HTMLInputElement, value: string): void => {
  i.value = value;
  i.dispatchEvent(new Event('change', { bubbles: true }));
};

function open(d: PlanDoc) {
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const zoomRect = vi.fn();
  Object.assign(app, { edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print: vi.fn() }, clearSelection: () => st.selection.clear() });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect });
  const run = vi.fn((_: string, arg?: string) => planDim(app, ctx(), arg));
  Object.assign(app, { run });
  const print = vi.fn();
  const asked: ({ free?: unknown } | undefined)[] = [];
  const go = (...said: object[]): Promise<void> => planDim(app, { ...ctx(), print, getPoint: async (_: string, o?: { free?: unknown }) => (asked.push(o), said.shift()!) } as never);
  return { st, app, go, run, print, asked, zoomRect, corners: [{ point: { x: -900, y: -900 } }, { point: { x: 8900, y: 6900 } }] };
}

it('평면을 네모로 두르면 넣을 치수를 말하고 옅게 그리고, 줄을 끄고 끝을 바꾸면 다시 셈하고, 누르면 넣고 다시 맞춘다', async () => {
  const d = new PlanDoc().house().axes();
  const { st, app, go, corners, run } = open(d);
  const clock = vi.spyOn(performance, 'now').mockReturnValue(5000);
  await go(...corners);
  expect(said()).toEqual(['넣을 치수 35개', '방 2곳 · 개구부 4곳 · 축선 X1 · X2 · X3 · Y1 · Y2 · Y3', '치수의 글자가 이 축척의 용지에서 0.0 mm입니다. 축척이나 치수 스타일을 확인하십시오.']);
  expect([field('축척').value, field('첫 줄까지(용지 mm)').value, field('줄과 줄 사이(용지 mm)').value]).toEqual(['100', '15', '10']);
  const g = { beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), setLineDash: vi.fn(), save: vi.fn(), restore: vi.fn(), arc: vi.fn(), fill: vi.fn(), fillText: vi.fn() };
  app.view.overlay.plan!({ g, W: (x: number, y: number) => ({ x, y }), dark: true } as never);
  expect([g.lineTo.mock.calls.length > 200, g.arc.mock.calls.length]).toEqual([true, 0]);
  // 마지막 구석을 누른 손가락의 클릭이 막 뜬 판에 떨어져도 칸이 꺼지지 않는다
  const top = (): HTMLInputElement => panel().querySelector('input[aria-label="위 · 벽과 개구부"]')!;
  const press = (type: string): string => (top().dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1 })), `${top().checked} ${said()[0]}`);
  expect(press('click')).toBe('true 넣을 치수 35개');
  // 누름 없이 오는 클릭(화면 읽기 프로그램)도 조금 뒤에는 받는다
  clock.mockReturnValue(5800);
  expect([press('click'), press('click')]).toEqual(['false 넣을 치수 31개', 'true 넣을 치수 35개']);
  // 판 안을 새로 누르면 바로 받는다
  await go(...corners);
  expect([press('click'), press('pointerdown'), press('click'), press('click')]).toEqual(['true 넣을 치수 35개', 'true 넣을 치수 35개', 'false 넣을 치수 31개', 'true 넣을 치수 35개']);
  clock.mockRestore();
  const box = top();
  box.click();
  expect([said()[0], box.isConnected]).toEqual(['넣을 치수 31개', true]);
  change(field('벽 끝을 잴 자리'), 'axis');
  expect(said()[0]).toBe('넣을 치수 21개');
  change(field('줄과 줄 사이(용지 mm)'), '없음');
  expect([field('줄과 줄 사이(용지 mm)').value, said().at(-1)]).toEqual(['10', '0보다 크고 500까지인 수를 넣으십시오. 앞의 값으로 두었습니다.']);
  button('치수 넣기').click();
  await vi.waitFor(() => expect(said().at(-1)).toBe('치수 21개를 넣었습니다. 명령 취소 한 번으로 되돌립니다.'));
  expect([dimsIn(d.doc).length, run.mock.calls, button('달라진 것만 바꾸기').disabled, said()[0]]).toEqual([21, [['PLANDIM', 'PUT']], true, '넣을 치수 0개 · 이미 있는 치수 21개']);
  // 문을 벽으로 메웠다. 도면이 바뀌면 다시 읽고, 다시 눌러야 바뀐다. 앞에 넣은 평면은 이름 하나로 다시 고른다
  const cut = d.doc.blocks.get('*MODEL_SPACE')!.entities.filter((e) => e.type === 'ARC' || (e.type === 'LINE' && e.start.x === e.end.x && [6000, 6900].includes(e.start.x)));
  const ops = cut.map((e) => ({ kind: 'remove' as const, block: '*MODEL_SPACE', entity: e, index: d.doc.blocks.get('*MODEL_SPACE')!.entities.indexOf(e) })).sort((a, b) => b.index - a.index);
  st.session.commit({ label: 'ERASE', ops });
  d.layer('벽체');
  d.line(6000, 0, 6900, 0);
  d.line(6000, 200, 6900, 200);
  st.gen++;
  await planDim(app, ctx(), 'PUT');
  expect([said().at(-1), said()[0]]).toEqual(['도면이 바뀌어 다시 읽었습니다. 보이는 치수를 확인하고 다시 누르십시오.', '넣을 치수 1개 · 이미 있는 치수 18개 · 달라져 뺄 치수 3개']);
  await go({ keyword: 'R' });
  button('달라진 것만 바꾸기').click();
  await vi.waitFor(() => expect(said().at(-1)).toBe('치수 1개를 넣었습니다. 달라진 치수 3개를 뺐습니다. 명령 취소 한 번으로 되돌립니다.'));
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, app.view.overlay.plan]).toEqual([true, null]);
});

it('읽지 못한 벽에 번호를 달아 그 자리로 가고, 벽을 찾지 못하면 도면층을 고르게 한다', async () => {
  const d = new PlanDoc().layer('벽체');
  d.path([4000, 0], [0, 0], [0, 6000], [4000, 6000]);
  d.path([4000, 200], [200, 200], [200, 5800], [4000, 5800]);
  d.arc(4000, 3000, 3000, 270, 450);
  d.arc(4000, 3000, 2800, 270, 450);
  const { go, zoomRect, print, asked } = open(d);
  await go({ point: { x: -900, y: -900 } }, { point: { x: -900, y: 5 } }, { point: { x: -900, y: -900 } }, { point: { x: 8900, y: 6900 } });
  // 두르는 구석은 누른 자리 그대로다(스냅과 직교를 쓰지 않는다)
  expect(asked.every((o) => typeof o?.free === 'function')).toBe(true);
  expect(print).toHaveBeenCalledWith('넓이가 있는 네모가 되게 집으십시오.', 'err');
  expect(said()).toContain('굽은 벽 1곳: 곧은 줄에서는 이 벽에 닿는 구간을 재지 않습니다.1');
  button('1번 자리 보기').click();
  expect(zoomRect).toHaveBeenCalledTimes(1);
  const wall = panel().querySelector<HTMLInputElement>('.pd-layers input')!;
  wall.click();
  expect([said()[0], button('치수 넣기').disabled]).toEqual(['벽을 찾지 못했습니다. 「벽으로 볼 도면층」에서 벽을 그린 도면층을 고르십시오.', true]);
  wall.click();
  expect(button('치수 넣기').disabled).toBe(false);
});
