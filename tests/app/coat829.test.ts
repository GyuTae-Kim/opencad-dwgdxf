// @vitest-environment jsdom
/** 829차: 방수 · 단열 · 미장 물량의 판(COATQTY) — 바르는 것을 더하고, 빈 값을 말하고, 이름의 말이 같은 방들에 어디에 바르는지 정하고, 모르는 창을 정하고, 벽 하나를 높이고, 그림으로 보이고, 표를 넣고, 옛것이 되면 맞추고, 파일로 낸다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { coatQty } from '../../src/app/coat-ui';
import { lateThings } from '../../src/app/drawnlate';
import * as files from '../../src/app/export';
import { MODEL_SPACE } from '../../src/core/model';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

it('바르는 것을 더하고 · 어디에 바르는지 정하고 · 모르는 것을 정하고 · 표를 넣고 · 옛것이 되면 맞춘다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  // 안이 3 × 2 m인 화장실 하나. 아래 벽에 문 900, 위 벽에 이름이 창호뿐인 줄 1,000
  d.layer('벽체').path([1000, -200], [-200, -200], [-200, 2200], [1000, 2200], [1000, 2000], [0, 2000], [0, 0], [1000, 0], [1000, -200]);
  d.path([1900, -200], [3200, -200], [3200, 2200], [2000, 2200], [2000, 2000], [3000, 2000], [3000, 0], [1900, 0], [1900, -200]);
  d.layer('문').line(1000, 0, 1000, 900);
  d.arc(1000, 0, 900, 0, 90);
  d.layer('창호').line(1000, 2070, 2000, 2070);
  d.line(1000, 2130, 2000, 2130);
  d.layer('글').text('화장실 1', 1500, 1200, { h: 200 });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  const zoom = vi.fn();
  Object.assign(app, { docs: [st], setSelection: vi.fn(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, text: new TextEngine(null), fontLib: { require: async () => {}, cjkFace: { glyph: () => null } } });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: zoom });
  const go = (arg?: string): Promise<void> => coatQty(app, { ...ctx(), print, getPoint: async () => ({ point: { x: 0, y: -4000 } }) } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const field = (name: string): HTMLInputElement => [...panel().querySelectorAll<HTMLInputElement>('input,select')].find((x) => (x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? '').startsWith(name))!;
  const type = (name: string, value: string): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))(field(name));
  const tick = (name: string): void => field(name).click();
  const rows = (): string[] => [...panel().querySelectorAll('.rq-scroll tbody>tr')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  const bad = (): string[] => [...panel().querySelectorAll('.rq-said>p.bad:not([hidden])')].map((p) => p.firstChild!.textContent!);
  const status = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;

  await go();
  expect([rows(), button('표 넣기').disabled, panel().textContent!.includes('평면에서 방 1곳을 읽었습니다.')]).toEqual([[], true, true]);
  button('방수').click();
  expect([rows(), bad()]).toEqual([['방수 | 0.00 | ? | '], ['방수: 「어디에 바르는지」에서 방의 이름마다 바르는 데를 고르십시오.']]);
  expect(panel().textContent).toContain('방수: 셈하려면 넣으십시오: 켜의 수, 한 켜가 1 m²에 드는 양, 양의 단위, 버리는 몫, 구석에 덧바르는 폭, 드레인에 덧바르는 한 변, 덧바르는 켜의 수');
  for (const [name, v] of [['켜의 수', '3'], ['한 켜가 1 m²', '0.8'], ['양의 단위', 'kg'], ['버리는 몫', '5'], ['구석에 덧바르는 온 폭', '200'], ['드레인에 덧바르는 네모', '0'], ['덧바르는 켜의 수', '1']]) type(name!, v!);
  tick('바닥');
  type('벽', 'high');
  expect(bad()).toEqual(['벽에 바르는 높이를 넣지 않아 셈하지 않은 방 1', '문턱의 높이를 넣지 않아 셈하지 않은 방 1']);
  type('벽에 바르는 높이(mm)', '1000');
  type('문턱의 높이(mm)', '100');
  // 문의 높이를 모르고, 위 벽의 것은 문인지 창인지도 모른다: 10 − 문 0.9 × 0.9 − 1.0. (14.19 × 3 + 2.6) × 1.05 × 0.8
  expect([rows(), bad()]).toEqual([['방수 | ≥\u00a014.19 | ≥\u00a02.60 | ≥\u00a037.95 kg', '화장실 1 | 6.00 | ≥\u00a08.19 | 0.00 | ≥\u00a013.00'], ['문인지 창인지 모르는 자리. 바르는 높이를 모두 뺐습니다. 「높이」에서 고르십시오. 1', '높이를 모르는 문과 창. 바르는 높이를 모두 뺐습니다. 「높이」에서 넣으십시오. 1']]);
  expect(panel().textContent).toContain('모르는 문과 창의 위아래에 1.81 m²까지 더 들 수 있습니다.');
  button('문인지 창인지 모르는 자리. 바르는 높이를 모두 뺐습니다. 「높이」에서 고르십시오. 화장실 1 모르는 자리 1000').click();
  expect(zoom).toHaveBeenCalled();
  type('화장실 1 모르는 자리 1000: 무엇인지', 'window');
  for (const [name, v] of [['문 높이', '2100'], ['창 높이', '600'], ['창대 높이', '1200']]) type(name!, v!);
  const net = 6 + 10 - 0.81;
  const lap = (10 + 4) * 0.2;
  const qty = Math.ceil((net * 3 + lap) * 1.05 * 0.8 * 100) / 100;
  expect([rows(), bad()]).toEqual([[`방수 | ${net.toFixed(2)} | ${lap.toFixed(2)} | ${qty.toFixed(2)} kg`, '화장실 1 | 6.00 | 9.19 | 0.00 | 14.00'], []]);
  type('켜의 수', '0');
  expect([status(), field('켜의 수').value]).toEqual(['1에서 20 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.', '3']);
  // 방 하나: 오른쪽 벽만 2 m까지
  expect(panel().textContent).toContain('B 2000 \u00b7 바깥');
  type('벽 B에 바르기', 'h');
  type('벽 B에 바르는 높이(mm)', '2000');
  expect(rows()[1]).toBe('화장실 1 | 6.00 | 11.19 | 0.00 | 14.00');
  // 그 창만 400 높이: 1,200 ~ 1,600이라 1 m까지 바르는 데는 그대로이고, 창대를 800으로 낮추면 0.2 m²가 빠진다
  type('A 창문 1000: 이것만의 높이(mm)', '400');
  type('A 창문 1000: 이것만의 창대 높이(mm)', '800');
  expect(rows()[1]).toBe('화장실 1 | 6.00 | 10.99 | 0.00 | 14.00');
  // 그림: 벽마다의 높이
  const wrote: string[] = [];
  const pen: Record<string, unknown> = { fillText: (t: string) => void wrote.push(t) };
  (app.view.overlay as unknown as { coats: (q: unknown) => void }).coats({ g: new Proxy(pen, { get: (o, key) => (key in o ? o[key as string] : () => {}), set: (o, key, v) => ((o[key as string] = v), true) }), W: (x: number, y: number) => ({ x: x / 10, y: -y / 10 }), dark: false });
  expect(wrote.sort()).toEqual(['1000', '1000', '1000', '2000']);
  // 표
  const count = (): number => st.doc.blocks.get(MODEL_SPACE)!.entities.length;
  const n = count();
  button('표 넣기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^표를 넣었습니다\./), { timeout: 10_000 });
  expect([count(), (await lateThings(app, st)).length]).toEqual([n + 1, 0]);
  type('켜의 수', '2');
  await vi.waitFor(() => expect(button('넣은 표 맞추기')).toBeDefined(), { timeout: 10_000 });
  expect((await lateThings(app, st)).map((x) => x.text)).toEqual(['도면과 다른 방수 \u00b7 단열 \u00b7 미장 물량표']);
  button('넣은 표 맞추기').click();
  await vi.waitFor(() => expect(status()).toBe('넣은 표를 지금 값에 맞췄습니다.'), { timeout: 10_000 });
  const saved = vi.spyOn(files, 'download').mockImplementation(() => {});
  button('CSV로 저장').click();
  expect(saved.mock.calls[0]![1]).toMatch(/_방수단열미장\.csv$/);
  button('이 바르는 것 지우기').click();
  expect(rows()).toEqual([]);
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, (app.view.overlay as unknown as { coats: unknown }).coats]).toEqual([true, null]);
});
