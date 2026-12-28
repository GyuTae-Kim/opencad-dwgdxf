// @vitest-environment jsdom
/** 822차: 전기 회로 · 부하표의 판(CIRCUITS) — 용량을 넣고, 이어지지 않은 기구를 찾아가고, 분전반을 고르고, 회로의 번호와 상을 정하고, 넣고 맞추고, 저장하고, 내역서로 보내기. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { partsOf } from '../../src/app/bill';
import { circuits } from '../../src/app/circuit-ui';
import { circuitsOf } from '../../src/app/circuit';
import * as files from '../../src/app/export';
import { MODEL_SPACE } from '../../src/core/model';
import { readNote } from '../../src/edit/circuit/mark';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

it('용량과 전압을 넣고 · 이어지지 않은 기구로 가고 · 분전반을 고르고 · 번호와 상을 정하고 · 넣은 뒤 도면이 바뀌면 말하고 맞춘다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  const lamp = d.block('다운라이트', () => void d.add({ type: 'CIRCLE', center: { x: 0, y: 0, z: 0 }, radius: 100 }));
  const plug = d.block('콘센트', () => void d.add({ type: 'CIRCLE', center: { x: 0, y: 0, z: 0 }, radius: 80 }));
  const at = (x: number, y: number): object => ({ insert: { x, y, z: 0 } });
  d.layer('기구');
  lamp(at(2000, 0));
  lamp(at(4000, 0));
  plug(at(0, 3000));
  const alone = plug(at(8000, 8000));
  d.layer('배선').path([300, 0], [1900, 0]);
  d.path([2100, 0], [3900, 0]);
  d.path([0, 100], [0, 2920]);
  // 분전반은 블록이 아니라 네모다
  const box = d.layer('판').rect([-300, -100, 300, 100]);
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const [print, zoom, pickOut] = [vi.fn(), vi.fn(), vi.fn()];
  const picker = app.pickerFor(st, MODEL_SPACE);
  void picker;
  Object.assign(app, { edited: new Set(), activated: new Set(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, setSelection: pickOut });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: zoom });
  let answer: string[] = [];
  const go = (arg?: string): Promise<void> => circuits(app, { ...ctx(), print, getSelection: async () => answer } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const field = (name: string): HTMLInputElement => [...panel().querySelectorAll<HTMLInputElement>('input,select')].find((x) => x.closest('label')?.textContent!.startsWith(name))!;
  const type = (name: string, value: string): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))(field(name));
  const bad = (): string[] => [...panel().querySelectorAll('.rq-said .bad')].map((p) => p.firstChild!.textContent!);
  const rows = (): string[] => [...panel().querySelectorAll('.rq-scroll tbody tr')].map((r) => [...r.children].map((c) => (c.querySelector('button') ?? c).textContent!.trim()).join(' | '));
  const status = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;

  const painted = (): [string[], number] => {
    const g = new Proxy({} as Record<string, unknown>, { get: (o, k) => (k in o ? o[k as string] : (o[k as string] = vi.fn())), set: (o, k, v) => ((o[k as string] = v), true) });
    (app.view.overlay as unknown as { circuits: (q: unknown) => void }).circuits({ g, W: (x: number, y: number) => ({ x, y }), dark: false });
    return [((g.fillText as ReturnType<typeof vi.fn>)?.mock?.calls ?? []).map((c) => String(c[0])), (g.arc as ReturnType<typeof vi.fn>).mock.calls.length];
  };

  await go();
  expect(bad()[0]).toMatch(/^분전반이 없습니다\./);
  answer = [box];
  await go('PANEL');
  expect([rows(), status()]).toEqual([['\u25a0 L1 | 2 | \u2265 0 | 4.0', '\u25a0 R1 | 1 | \u2265 0 | 3.0'], '분전반을 정했습니다. 거기서 나간 선마다 회로로 나눴습니다.']);
  expect(bad().map((t) => t.split('.')[0])).toEqual(['배선이 닿지 않은 기구 1개', '용량을 모르는 기구: 다운라이트 2, 콘센트 2']);
  // 화면의 그림: 회로의 번호와, 합에 들지 않은 것의 붉은 동그라미
  expect(painted()).toEqual([['L1', 'R1'], 1]);
  button('배선이 닿지 않은 기구 1').click();
  expect([zoom.mock.calls.length, pickOut.mock.calls.at(-1)]).toEqual([1, [[alone]]]);
  type('다운라이트', '20');
  type('콘센트', '180');
  type('분전반의 이름', 'LP-1');
  type('분전반의 상', 'three');
  type('상 전압(V)', '220');
  type('굵기를 모르는 선', '8.92');
  type('용량의 단위', 'W');
  type('역률', '3');
  expect(status()).toBe('0.1에서 1 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.');
  type('역률', '0.5');
  // 40 ÷ 0.5 = 80 VA는 R상, 180은 S상. 2 × 0.3636 × 8.92 × 4 ÷ 1,000 ÷ 220
  expect(rows()).toEqual(['\u25a0 L1 | 2 | 80 | R | 0.36 | 4.0 | 0.01', '\u25a0 R1 | 1 | 180 | S | 0.82 | 3.0 | 0.02', '상마다 R 80 \u00b7 S 180 \u00b7 T 0 | 치우친 몫 207.7%']);
  button('\u25a0 R1').click();
  expect([...panel().querySelectorAll('.rq-said p')].some((p) => p.textContent === '전압 강하: 2 × 0.82 A × 8.92 \u03a9/km × 3.0 m ÷ 1000 = 0.04 V (0.02%)')).toBe(true);
  type('회로 번호', 'L1');
  expect(status()).toBe('그 번호를 쓰는 회로가 이미 있습니다. 앞의 번호로 두었습니다.');
  type('회로 번호', '전열 1');
  type('상', '2');
  expect(rows()[1]).toBe('\u25a0 전열 1 | 1 | 180 | T | 0.82 | 3.0 | 0.02');
  // 이어지지 않은 콘센트를 손으로 묶으면 회로가 되고, 합 앞의 ≥가 없어진다
  answer = [alone];
  await go('HAND');
  const set = await circuitsOf(app, st);
  expect([set.sums[0]!.least, set.sums[0]!.sum, set.circuits.at(-1)!.no, button('묶음 풀기') !== undefined]).toEqual([false, 4400, 'R1', true]);
  button('번호와 화살표 넣기').click();
  await vi.waitFor(() => expect(status()).toBe('기구 4개에 회로 번호를 적고 화살표를 넣었습니다.'));
  const labels = (): string[] => d.doc.blocks.get(MODEL_SPACE)!.entities.flatMap((e) => (e.type === 'TEXT' && readNote(e) ? [e.text] : [])).sort();
  expect(labels()).toEqual(['L1', 'L1', 'L1', 'LP-1 R1', 'R1', '전열 1', '전열 1']);
  type('회로 번호', 'R5');
  expect([bad()[0], button('넣은 것 맞추기').hidden]).toEqual(['넣은 번호나 화살표가 지금의 기구나 배선과 다릅니다.', false]);
  button('넣은 것 맞추기').click();
  await vi.waitFor(() => expect(status()).toBe('넣은 번호와 화살표와 표를 지금에 맞췄습니다.'));
  expect(labels()).toEqual(['L1', 'L1', 'L1', 'LP-1 R5', 'R5', '전열 1', '전열 1']);
  // 파일
  const saved = vi.spyOn(files, 'download').mockImplementation(() => {});
  button('CSV로 저장').click();
  expect(saved.mock.calls[0]![1]).toBe('평면_부하표.csv');
  // 내역서: 종류마다의 수와 고른 분전반
  const part = (await partsOf(app, st, 0)).find((p) => p.src === 'load')!;
  expect(part.takes.map((t) => [t.name, t.spec, t.qty])).toEqual([['다운라이트', '20 W', 2], ['콘센트', '180 VA', 2], ['분전반', '', 1]]);
  // 번호를 도면에 넣은 뒤에는 화면에 겹쳐 적지 않는다
  set.free(set.circuits.find((c) => c.hand >= 0)!);
  expect(painted()).toEqual([[], 1]);
  button('닫기').click();
  expect([panel().hidden, (app.view.overlay as unknown as { circuits: unknown }).circuits]).toEqual([true, null]);
});
