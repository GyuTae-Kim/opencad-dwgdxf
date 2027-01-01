// @vitest-environment jsdom
/** 828차: 포장 · 경계석 물량의 판(PAVEQTY) — 읽은 이름으로 자재를 만들고, 맨홀을 정하고, 짝에 새 경계석을 놓고, 값을 넣어 개수와 장수를 내고, 그림으로 보이고, 표를 넣고, 옛것이 되면 맞추고, 파일로 낸다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { lateThings } from '../../src/app/drawnlate';
import * as files from '../../src/app/export';
import { paveQty } from '../../src/app/pave-ui';
import { MODEL_SPACE } from '../../src/core/model';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

it('자재를 정하고 · 경계석을 놓고 · 값을 넣고 · 표를 넣고 · 옛것이 되면 맞춘다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  // 10 × 6 m의 보도와 10 × 4 m의 차도. 보도에 φ900의 맨홀, 오른쪽에 아무것도 적지 않은 2 × 6 m
  d.layer('포장').rect([0, 0, 10000, 6000]);
  d.rect([0, 6000, 10000, 10000]);
  const lone = d.rect([10000, 0, 12000, 6000]);
  d.layer('맨홀').add({ type: 'CIRCLE', center: { x: 5000, y: 3000, z: 0 }, radius: 450 });
  d.layer('글').text('보도블록', 1000, 1000, { h: 200 });
  d.text('아스팔트', 1000, 8000, { h: 200 });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  Object.assign(app, { docs: [st], pickerFor: (x: unknown) => planApp(d).app.pickerFor(x as never, MODEL_SPACE), setSelection: vi.fn(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, text: new TextEngine(null), fontLib: { require: async () => {}, cjkFace: { glyph: () => null } } });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const go = (arg?: string): Promise<void> => paveQty(app, { ...ctx(), print, getPoint: async () => ({ point: { x: 0, y: -4000 } }), getSelection: async () => [lone] } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const field = (name: string): HTMLInputElement => [...panel().querySelectorAll<HTMLInputElement>('input,select')].find((x) => (x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? '').startsWith(name))!;
  const type = (name: string, value: string): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))(field(name));
  const rows = (): string[] => [...panel().querySelectorAll('.rq-scroll tbody>tr:not(.on + .on)')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  const bad = (): string[] => [...panel().querySelectorAll('.rq-said>p.bad:not([hidden])')].map((p) => p.firstChild!.textContent!);
  const told = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;

  await go();
  expect([rows(), button('표 넣기').disabled, bad()]).toEqual([[], true, ['자재를 모르는 면. 넓이에 넣지 않았습니다. 3', '면 안에 든, 무엇인지 모르는 도형. 빼고 셌습니다. 1', `자재를 모르는 면에 닿은 선 ${(44 + 10 + 6 + 2 * Math.PI * 0.45).toFixed(2)} m. 경계석에 넣지 않았습니다. 11`].map((x) => expect.stringContaining(x.slice(0, 20)) as unknown as string)]);
  button('읽은 이름대로 자재 만들기').click();
  const hole = Math.PI * 0.45 ** 2;
  expect(rows().slice(0, 2)).toEqual([`보도블록 | 1 | ≥\u00a0${(60 - hole).toFixed(2)} | `, '아스팔트 | 1 | ≥\u00a040.00 | ']);
  // 맨홀은 새로 빼는 것으로, 나머지 면은 세지 않음으로
  type('맨홀: 안에 든 도형의 자재', '*hole');
  type('포장: 해치도 글도 없음의 자재', '-');
  expect(panel().textContent).toContain('모두 뺐습니다.');
  type('이보다 작은 것은 빼지 않음(m²)', '0.1');
  expect([rows().slice(0, 3), bad()]).toEqual([[`보도블록 | 1 | ${(60 - hole).toFixed(2)} | `, '아스팔트 | 1 | 40.00 | ', `맨홀빼는 것(맨홀 \u00b7 나무 \u00b7 기둥) | 1 | ${hole.toFixed(2)} | `], []]);
  // 짝에 새 경계석을 놓는다: 비어 있으면 무엇이 비었는지 말한다
  button('보도블록 | 아스팔트').click();
  type('놓을 경계석', '*');
  expect(panel().textContent).toContain('경계석 1: 셈하려면 넣으십시오: 한 개의 길이, 줄눈, 버리는 몫');
  for (const [name, v] of [['이름', '화강석'], ['한 개의 길이(mm)', '900'], ['줄눈(mm)', '10'], ['버리는 몫(%)', '0']]) type(name!, v!);
  expect([rows().at(-1), panel().textContent!.includes('화강석: 긴 것 11개, 짧은 것 0개, 모서리석 0개')]).toEqual(['화강석 | 10.00 | 0.00 | 11', true]);
  button('보도블록').click();
  for (const [name, v] of [['한 장의 가로(mm)', '200'], ['한 장의 세로(mm)', '100'], ['줄눈(mm)', '0'], ['버리는 몫(%)', '3']]) type(name!, v!);
  const sheets = Math.ceil(((60 - hole) / 0.02) * 1.03);
  expect([rows()[0]!.split(' | ')[3], panel().textContent!.includes(`보도블록: ${sheets}장`)]).toEqual([String(sheets), true]);
  button('켜 더하기').click();
  type('켜 1의 이름', '모래');
  type('모래: 다진 뒤의 두께(mm)', '40');
  type('모래: 다져 줄어드는 몫(%)', '0');
  expect(panel().textContent).toContain(`모래: 다지기 전 ${((60 - hole) * 0.04).toFixed(2)} m³`);
  type('한 장의 가로(mm)', '0');
  expect([told(), field('한 장의 가로(mm)').value]).toEqual(['1에서 100000 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.', '200']);
  // 그림: 자재의 이름과 넓이, 경계석의 점선 하나
  const wrote: string[] = [];
  let [dash, lines] = [0, 0];
  const pen: Record<string, unknown> = { fillText: (t: string) => void wrote.push(t), setLineDash: (l: number[]) => void (dash = l.length), stroke: () => void (dash && Number(pen.lineWidth) >= 3 && lines++) };
  (app.view.overlay as unknown as { paves: (q: unknown) => void }).paves({ g: new Proxy(pen, { get: (o, key) => (key in o ? o[key as string] : () => {}), set: (o, key, v) => ((o[key as string] = v), true) }), W: (x: number, y: number) => ({ x: x / 20, y: -y / 20 }), dark: false });
  expect([lines, wrote.filter((t) => t.includes('m²')).sort()]).toEqual([1, [`? 12.00 m²`, `보도블록 ${(60 - hole).toFixed(2)} m²`, '아스팔트 40.00 m²'].sort()]);
  // 표
  const count = (): number => st.doc.blocks.get(MODEL_SPACE)!.entities.length;
  const n = count();
  button('표 넣기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^표를 넣었습니다\./), { timeout: 10_000 });
  expect([count(), (await lateThings(app, st)).length]).toEqual([n + 1, 0]);
  type('한 장의 가로(mm)', '300');
  await vi.waitFor(() => expect(button('넣은 표 맞추기')).toBeDefined(), { timeout: 10_000 });
  expect((await lateThings(app, st)).map((x) => x.text)).toEqual(['도면과 다른 포장 \u00b7 경계석 물량표']);
  button('넣은 표 맞추기').click();
  await vi.waitFor(() => expect(told()).toBe('넣은 표를 지금 값에 맞췄습니다.'), { timeout: 10_000 });
  const saved = vi.spyOn(files, 'download').mockImplementation(() => {});
  button('CSV로 저장').click();
  expect(saved.mock.calls[0]![1]).toMatch(/_포장물량\.csv$/);
  // 고른 선만 본다: 적지 않은 네모 하나
  button('선 고르기').click();
  await vi.waitFor(() => expect(told()).toBe('고른 선에서 면 1개를 읽었습니다.'), { timeout: 10_000 });
  button('고른 선 버리기').click();
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, (app.view.overlay as unknown as { paves: unknown }).paves]).toEqual([true, null]);
});
