// @vitest-environment jsdom
/** 820차: 타일 나누기의 판(TILELAYOUT) — 면을 고르고, 규격을 넣고, 좁은 조각을 옮겨 없애고, 긋고, 저장하고, 내역서의 물음. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { elevsOf } from '../../src/app/elev';
import * as files from '../../src/app/export';
import { tileLayout } from '../../src/app/tile-ui';
import { tilesOf } from '../../src/app/tile';
import { MODEL_SPACE } from '../../src/core/model';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

it('면을 고르고 · 규격을 넣고 · 좁은 조각을 옮겨 없애고 · 줄눈을 긋고 · 전개도가 바뀌면 말하고 맞춘다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  // 안쪽 1,820 × 2,400, 문도 창도 없는 방
  d.layer('벽체').rect([0, 0, 1820, 2400]);
  d.rect([-200, -200, 2020, 2600]);
  d.layer('글').text('욕실', 900, 1200, { h: 150 });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const [print, zoom] = [vi.fn(), vi.fn()];
  const picker = app.pickerFor(st, MODEL_SPACE);
  Object.assign(app, { pickerFor: () => picker, edited: new Set(), activated: new Set(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print } });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: zoom });
  const getPoint = async (): Promise<unknown> => ({ point: { x: 60, y: 90 } });
  const go = (arg?: string): Promise<void> => tileLayout(app, { ...ctx(), print, getPoint, getSelection: async () => [] } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const faces = (): string[] => [...panel().querySelectorAll('.tl-face')].map((b) => b.textContent!);
  const field = (name: string, i = 0): HTMLInputElement => [...panel().querySelectorAll<HTMLInputElement>('input,select')].filter((x) => x.closest('label')?.textContent!.startsWith(name))[i]!;
  const type = (name: string, value: string, i = 0): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))(field(name, i));
  const text = (sel: string): string[] => [...panel().querySelectorAll(sel)].map((p) => p.textContent!);

  await go();
  // 전개도를 넣지 않았으면 바닥만 있고, 벽은 어떻게 하는지 말한다
  expect([faces(), text('.rq-said p').some((t) => t.startsWith('벽은 넣은 전개도 위에 나눕니다.')), button('줄눈 긋기').disabled]).toEqual([['욕실 바닥면붙이지 않음'], true, true]);
  const e = elevsOf(app, st);
  e.set({ tall: 2400 });
  await e.put(e.rooms, { x: 20000, y: 0 }, ctx());
  await go();
  expect(faces()).toEqual(['A붙이지 않음', 'B붙이지 않음', 'C붙이지 않음', 'D붙이지 않음', '욕실 바닥면붙이지 않음']);
  button('A붙이지 않음').click();
  expect(zoom).toHaveBeenCalledTimes(1);
  field('이 면에 타일을 붙임').click();
  expect(text('.rq-said .bad')).toEqual(['타일의 가로와 세로와 줄눈의 폭을 넣어야 나눕니다: 벽의 타일']);
  type('타일의 가로(mm)', '300');
  type('타일의 세로(mm)', '600');
  type('줄눈의 폭(mm)', '0');
  // 고른 면의 칸이 앞에 있고 벽의 타일의 칸이 그다음이다
  type('가로의 시작', 'lo', 1);
  type('가장 좁아도 되는 조각(mm)', '50');
  // 1,820 = 6 × 300 + 20: 오른쪽 끝에 20이 네 줄
  expect([faces()[0], text('.rq-said .bad')]).toEqual(['A온 장 24 · 자른 장 4', ['50 mm보다 좁은 조각이 4개 있습니다. 가장 좁은 데가 20 mm입니다.']]);
  button('그만큼 옮기기').click();
  // 30을 왼쪽으로: 왼쪽 270, 오른쪽 50
  expect([faces()[0], text('.rq-said .bad'), field('가로로 옮기기(mm)').value]).toEqual(['A온 장 20 · 자른 장 8', [], '-30']);
  type('톱날의 폭(mm)', '3');
  // 270 + 3 + 50은 한 장에 들지 않고, 50 넷은 한 장에서 난다: 20 + 4 + 1
  expect(text('.rq-scroll small')).toEqual(['다시 쓰지 않으면 28장 · 조각을 다시 쓰면 25장']);
  type('여유(%)', '300');
  expect(panel().querySelector('.rq-said [role=status]')!.textContent).toBe('0에서 100 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.');
  type('여유(%)', '10');
  expect([...panel().querySelectorAll('.rq-scroll tbody tr')].at(-1)!.lastElementChild!.textContent).toBe('31');
  // 시작점을 찍으면 그 면만의 것이 된다. 면의 자리는 전개도의 왼쪽 아래에서
  await go('POINT');
  expect([tilesOf(app, st).done[0]!.lay.sx, field('가로로 옮기기(mm)').value]).toEqual(['point', '0']);
  button('이 면만의 값 버리기').click();
  button('줄눈 긋기').click();
  await vi.waitFor(() => expect(panel().querySelector('.rq-said [role=status]')!.textContent).toMatch(/^면 1개에 줄눈을 그었습니다\./));
  expect(button('넣은 것 맞추기').hidden).toBe(true);
  type('줄눈의 폭(mm)', '2');
  expect([button('넣은 것 맞추기').hidden, text('.rq-said .bad')[0]]).toEqual([false, '넣은 줄눈이 지금의 면이나 넣은 값과 다릅니다.']);
  await go('S');
  expect([button('넣은 것 맞추기').hidden, panel().querySelector('.rq-said [role=status]')!.textContent]).toEqual([true, '그림 1개를 지금의 면에 맞췄습니다.']);
  // 파일: 면의 줄, 합계, 조각마다의 줄
  const saved = vi.spyOn(files, 'download').mockImplementation(() => {});
  button('CSV로 저장').click();
  const csv = (await new Promise<string>((done) => ((r) => ((r.onload = () => done(String(r.result))), r.readAsText(saved.mock.calls[0]![0] as Blob)))(new FileReader()))).replace(/^\ufeff/, '').trim().split(/\r?\n/);
  expect([csv[1]!.split(',').slice(0, 7), csv[2]!.split(',').at(-1), saved.mock.calls[0]![1]]).toEqual([['욕실 A', '300×600 / 2', '통줄눈', '4.37', '18', '10', '28'], '31', '평면_타일나누기.csv']);
  // 화면의 그림: 고른 면의 테두리와 줄눈
  const g = new Proxy({} as Record<string, unknown>, { get: (o, k) => (k in o ? o[k as string] : (o[k as string] = vi.fn())), set: (o, k, v) => ((o[k as string] = v), true) });
  (app.view.overlay as unknown as { tiles: (q: unknown) => void }).tiles({ g, W: (x: number, y: number) => ({ x, y }), dark: false });
  expect((g.lineTo as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(8);
  button('닫기').click();
  expect([panel().hidden, (app.view.overlay as unknown as { tiles: unknown }).tiles]).toEqual([true, null]);
});
