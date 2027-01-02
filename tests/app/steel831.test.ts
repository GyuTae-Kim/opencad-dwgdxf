// @vitest-environment jsdom
/** 831차: 철골 물량의 판(STEELQTY) — 세지 않은 것을 말하고, 부재에 이름을 붙이고, 일람표에 없는 규격과 표준의 무게와 높이 차와 기둥의 길이와 몫을 넣고, 그림으로 보이고, 표를 넣고, 옛것이 되면 맞추고, 파일로 낸다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as files from '../../src/app/export';
import { steelQty } from '../../src/app/steel-ui';
import { MODEL_SPACE } from '../../src/core/model';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

it('세지 않은 것을 말하고 · 이름과 규격과 높이 차를 넣고 · 표를 넣고 · 옛것이 되면 맞춘다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  // 6 m짜리 셋(하나는 부호가 없음)과 기둥 둘
  d.layer('철골기둥');
  for (const x of [0, 6000]) (d.rect([x - 150, -150, x + 150, 150]), d.text('SC1(H-300×300×10×15)', x + 1500, -500, { h: 250, align: 1, layer: '글' }));
  d.layer('철골보');
  const first = d.line(150, 0, 5850, 0);
  d.line(0, 2000, 6000, 2000);
  d.line(0, 4000, 6000, 4000);
  for (const [t, y] of [['SG1', 200], ['RB1', 2200]] as const) d.text(t, 3000, y, { h: 250, align: 1, layer: '글' });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  const zoom = vi.fn();
  const choose = vi.fn();
  Object.assign(app, { docs: [st], setSelection: choose, edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, text: new TextEngine(null), fontLib: { require: async () => {}, cjkFace: { glyph: () => null } } });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: zoom });
  const go = (arg?: string): Promise<void> => steelQty(app, { ...ctx(), print, getPoint: async () => ({ point: { x: 0, y: -9000 } }) } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const nameOf = (x: Element): string => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent ?? '';
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => nameOf(b) === name)!;
  const field = (name: string): HTMLInputElement => [...panel().querySelectorAll<HTMLInputElement>('input,select')].find((x) => nameOf(x).startsWith(name))!;
  const type = (name: string, value: string): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))(field(name));
  const rows = (): string[] => [...panel().querySelectorAll('.rq-scroll tbody>tr')].filter((tr) => tr.children.length > 1).map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  const notes = (kind: string): string[] => [...panel().querySelectorAll(`.rq-said>p.${kind}:not([hidden])`)].map((p) => p.firstChild!.textContent!);
  const status = (): string => panel().querySelector('.rq-said>[role=status]')!.textContent!;

  await go();
  expect([rows(), notes('bad')]).toEqual([['RB1? | 1 | 6.00 | ?', 'SG1? | 1 | 6.00 | ?', 'SC1H-300×300×10×15 | 2 | ? | ?'], ['규격을 모르는 부호 2', '부호가 없어 세지 않은 부재 6.00 m / 1', '기둥의 길이는 평면에 없습니다. 「셀 것」에 기둥의 길이를 넣으십시오.']]);
  // 일람표에 없는 부호의 규격을 적는다. 읽지 못하는 글은 받지 않는다
  type('SG1', '400x200');
  expect([status(), field('SG1').value]).toEqual(['읽지 못한 규격입니다. 「H-400×200×8×13」처럼 적으십시오.', '']);
  type('SG1', 'H-400×200×8×13');
  type('RB1', 'H-200x100x5.5x8');
  type('기둥의 길이', '4000');
  // 6 × 20.504 · 6 × 64.307 · 8 × 91.845
  expect([rows(), notes('bad')]).toEqual([['RB1H-200×100×5.5×8 | 1 | 6.00 | ≥\u00a0123.0', 'SG1H-400×200×8×13 | 1 | 6.00 | ≥\u00a0385.8', 'SC1H-300×300×10×15 | 2 | 8.00 | ≥\u00a0734.8'], ['부호가 없어 세지 않은 부재 6.00 m / 1']]);
  // 부호가 없는 부재로 가서 이름을 붙인다. 열어 둔 다른 부호의 줄은 풀린다
  button('SG1 H-400×200×8×13').click();
  const open = (): number => panel().querySelectorAll('.rq-scroll tbody>tr.on').length;
  expect(open()).toBeGreaterThan(0);
  button('부호가 없어 세지 않은 부재 6.00 m / 1').click();
  expect([open(), zoom.mock.calls.length, choose.mock.calls.at(-1)![0].length, panel().textContent!.includes('부호 없음 · 평면의 길이 6000 mm, 참길이 6000 mm · 받치는 것 없음 / 받치는 것 없음')]).toEqual([0, 2, 1, true]);
  type('이 부재의 부호', 'SG1');
  expect([rows()[1], notes('bad')]).toEqual(['SG1H-400×200×8×13 | 2 | 12.00 | ≥\u00a0771.7', []]);
  // 지붕보의 물매와 표준의 무게. 어느 값이든 넣은 것을 쓴다
  button('RB1 H-200×100×5.5×8').click();
  type('또는 물매', '가파름');
  expect(status()).toMatch(/^물매를 「4\/10」/);
  type('또는 물매', '10/10');
  type('표준의 1 m의 무게', '21.3');
  // 6√2 = 8.485 m × 21.3
  expect([rows()[0], panel().textContent!.includes('1 m의 무게 21.300 kg (넣은 값)'), notes('bad')]).toEqual(['RB1H-200×100×5.5×8 | 1 | 8.49 | 180.7', true, ['넣은 1 m의 무게가 이름의 치수에서 셈한 것과 2 %를 넘게 다름: H-200×100×5.5×8 +3.9 %']]);
  type('이음 \u00b7 볼트', '5');
  expect(panel().textContent).toContain('철골 \u2265 1687.2 kg \u00b7 이음 \u00b7 볼트 \u00b7 거싯의 몫 5 %까지 \u2265 1771.6 kg');
  type('칠하거나 덮는 면', 'wrapTop');
  expect(rows()[0]).toBe('RB1H-200×100×5.5×8 | 1 | 8.49 | 180.7 | 4.24');
  // 그림: 센 것은 이은 줄, 부호가 없는 것은 점선
  const lines: number[][] = [];
  const pen: Record<string, unknown> = { setLineDash: (l: number[]) => void lines.push(l) };
  const paint = (): void => (app.view.overlay as unknown as { steel: (q: unknown) => void }).steel({ g: new Proxy(pen, { get: (o, key) => (key in o ? o[key as string] : () => {}), set: (o, key, v) => ((o[key as string] = v), true) }), W: (x: number, y: number) => ({ x: x / 10, y: -y / 10 }), dark: false });
  paint();
  expect(lines).toEqual(Array(5).fill([]));
  const n = st.doc.blocks.get(MODEL_SPACE)!.entities.length;
  button('표 넣기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^표를 넣었습니다\./), { timeout: 10_000 });
  expect([st.doc.blocks.get(MODEL_SPACE)!.entities.length, button('넣은 표 맞추기')]).toEqual([n + 1, undefined]);
  const e = st.doc.entityIndex.get(first)!;
  st.session.commit({ label: 'E', ops: [{ kind: 'remove', block: MODEL_SPACE, entity: e, index: st.doc.blocks.get(MODEL_SPACE)!.entities.indexOf(e) } as never] });
  paint();
  await vi.waitFor(() => expect(button('넣은 표 맞추기')).toBeTruthy(), { timeout: 10_000 });
  expect(rows()[1]).toBe('SG1H-400×200×8×13 | 1 | 6.00 | ≥\u00a0385.8 | 6.00');
  button('넣은 표 맞추기').click();
  await vi.waitFor(() => expect(status()).toBe('넣은 표를 지금 값에 맞췄습니다.'), { timeout: 10_000 });
  // 정척에서 자르기(832차): 톱날의 폭과 못 쓰는 끝과 시킬 길이를 모두 넣은 뒤에 센다
  type('톱날의 폭(mm)', '3');
  type('한 가락에서 못 쓰는 끝(mm)', '50');
  expect(panel().querySelector('[data-box=stock]')!.textContent).toContain('시킬 길이를 고르십시오.');
  type('시킬 길이', '6000');
  // 기둥 4 m 둘은 저마다 한 가락, 8.49 m와 6 m는 6 m 가락(5,950)에 들지 않는다
  expect([...panel().querySelectorAll('[data-box=stock] p')].map((p) => p.textContent!).filter((t) => /\d가락|정척보다/.test(t))).toEqual(['6 m ≥ 0가락', '정척보다 길어 넣지 못한 부재: RB1 8486', '6 m 2가락 · 버리는 몫 33.3 % · 이보다 적은 가락으로는 자를 수 없음', '6 m ≥ 0가락', '정척보다 길어 넣지 못한 부재: SG1 6000']);
  type('H-400×200×8×13의 시킬 길이', '12000');
  expect(panel().querySelector('[data-box="stock H-400×200×8×13"]')!.textContent).toContain('1 × (SG1 6000) — 남는 토막 5947 mm');
  const saved = vi.spyOn(files, 'download').mockImplementation(() => {});
  button('CSV로 저장').click();
  expect(saved.mock.calls[0]![1]).toMatch(/_철골물량\.csv$/);
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, (app.view.overlay as unknown as { steel: unknown }).steel]).toEqual([true, null]);
});
