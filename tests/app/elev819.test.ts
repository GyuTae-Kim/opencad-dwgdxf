// @vitest-environment jsdom
/** 819차: 방의 전개도의 판(ROOMELEV) — 방을 고르고, 벽을 눌러 평면으로 가고, 높이를 넣고, 넣고, 평면이 바뀌면 말하고 맞춘다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { roomElev } from '../../src/app/elev-ui';
import { lateThings } from '../../src/app/drawnlate';
import { type Room, roomsOf } from '../../src/app/roomcmd';
import { MODEL_SPACE } from '../../src/core/model';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

it('방을 고르고 · 벽을 누르고 · 높이를 넣고 · 전개도를 넣고 · 높이가 바뀌면 옛것이라 말하고 맞춘다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  d.house();
  d.text('거실', 2000, 3000, { h: 250 });
  d.text('안방', 6200, 2000, { h: 250 });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const [print, zoom] = [vi.fn(), vi.fn()];
  const picker = app.pickerFor(st, MODEL_SPACE);
  Object.assign(app, { pickerFor: () => picker, edited: new Set(), activated: new Set(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print } });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: zoom });
  let at = { x: 6200, y: 1000 };
  const getPoint = async (_: string, o?: { rubber?: (p: { x: number; y: number }) => unknown[] }): Promise<unknown> => (o?.rubber?.({ x: 0, y: 0 }), { point: at });
  const go = (arg?: string): Promise<void> => roomElev(app, { ...ctx(), print, getPoint } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const pictures = (): string[] => [...panel().querySelectorAll('.ev-wall')].map((b) => b.textContent!);
  const type = (name: string, value: string): void => ((i) => ((i.value = value), void i.dispatchEvent(new Event('change', { bubbles: true }))))([...panel().querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')].find((x) => x.closest('label')?.textContent!.startsWith(name))!);
  const told = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;

  await go();
  expect([pictures(), button('이 방의 전개도 넣기').disabled]).toEqual([['A 4600 mm', 'B 5600 mm트인 데 1', 'C 4750 mm창문 1', 'D 5600 mm'], true]);
  // 평면에서 안방을 고른다: 창인지 모르는 자리가 하나 있다
  await go('ROOM');
  expect(pictures()).toEqual(['A 2750 mm모르는 자리 1', 'B 3600 mm', 'C 2750 mm문 1', 'D 3600 mm트인 데 1']);
  type('천장 높이(mm)', '2400');
  type('문 높이(mm)', '2100');
  button('문인지 창인지 모르는 자리 A 모르는 자리 1200').click();
  expect(zoom).toHaveBeenCalledTimes(1);
  button('창문').click();
  expect([...panel().querySelectorAll('.ev-open p')].map((p) => p.textContent)[0]).toBe('1. 창문: 왼쪽 끝에서 750 mm, 폭 1200 mm');
  type('1번의 높이(mm)', '1200');
  type('1번의 창대 높이(mm)', '50000');
  expect(told()).toBe('0에서 30000 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.');
  type('1번의 창대 높이(mm)', '900');
  // 남은 것은 높이를 넣지 않은 트인 데뿐이다
  expect([...panel().querySelectorAll('.rq-said button[aria-label]')].map((b) => b.getAttribute('aria-label')).filter((t) => /모르는/.test(t!))).toEqual(['높이를 모르는 문과 창 D 트인 데 900']);
  const rooms = roomsOf(app);
  const { room } = rooms.add(rooms.list(st), { space: MODEL_SPACE, vp: '', p: { x: 6200, y: 1500 }, px: 20, view: [-1000, -1000, 9000, 7000], to: (v: unknown) => v } as never) as { room: Room };
  const area = room.a;
  at = { x: 20000, y: 0 };
  await go('PUT');
  expect([told().startsWith('전개도 4개를 넣었습니다.'), print.mock.calls.at(-1)![0]]).toEqual([true, '전개도 4개를 넣었습니다.']);
  expect(await lateThings(app, st)).toEqual([]);
  // 방 면적표는 방향 표시의 동그라미와 글자를 방 안의 도형과 이름으로 보지 않는다
  await rooms.fresh(rooms.list(st));
  expect([room.a, room.name, room.isles.n, room.state]).toEqual([area, '거실', 0, 'ok']);
  type('걸레받이의 높이(mm)', '100');
  expect(panel().textContent).toContain('넣은 그림 4개가 지금의 평면이나 높이와 다릅니다.');
  expect((await lateThings(app, st)).map((t) => t.text)).toEqual(['평면과 다른 전개도 4개']);
  await go('S');
  expect([told(), button('넣은 전개도 맞추기').hidden]).toEqual(['그림 4개를 지금의 평면에 맞췄습니다.', true]);
  // 벽과 고르기를 그린다
  const g = new Proxy({}, { get: () => () => {}, set: () => true });
  app.view.overlay.elevs!({ g, W: (x: number, y: number) => ({ x, y }), dark: true } as never);
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, app.view.overlay.elevs]).toEqual([true, null]);
});
