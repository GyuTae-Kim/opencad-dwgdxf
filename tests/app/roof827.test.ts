// @vitest-environment jsdom
/** 827차: 지붕 물량의 판(ROOFQTY) — 도면의 물매를 읽어 보이고, 물매를 넣고, 면과 선을 눌러 정하고, 재료의 장수를 내고, 그림으로 보이고, 표를 넣고, 옛것이 되면 말하고 맞추고, 파일로 낸다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { lateThings } from '../../src/app/drawnlate';
import * as files from '../../src/app/export';
import { roofQty } from '../../src/app/roof-ui';
import { MODEL_SPACE } from '../../src/core/model';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

it('물매를 읽어 보이고 · 넣고 · 면과 선을 정하고 · 장수를 내고 · 표를 넣고 · 옛것이 되면 맞춘다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  // 10 × 8 m의 박공지붕. 남쪽 면에만 물매를 적었다
  d.layer('지붕').rect([0, 0, 10000, 8000]);
  const ridge = d.line(0, 4000, 10000, 4000);
  d.layer('글').text('4/10', 3000, 2000, { h: 200 });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  Object.assign(app, { docs: [st], pickerFor: (x: unknown) => planApp(d).app.pickerFor(x as never, MODEL_SPACE), setSelection: vi.fn(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, text: new TextEngine(null), fontLib: { require: async () => {}, cjkFace: { glyph: () => null } } });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const go = (arg?: string): Promise<void> => roofQty(app, { ...ctx(), print, getPoint: async () => ({ point: { x: 0, y: -4000 } }), getSelection: async () => [ridge] } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const field = (name: string): HTMLInputElement => [...panel().querySelectorAll<HTMLInputElement>('input,select')].find((x) => x.closest('label')?.textContent!.startsWith(name))!;
  const type = (name: string, value: string): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))(field(name));
  const rows = (): string[] => [...panel().querySelectorAll('.rq-scroll tbody>tr:not(.on + .on)')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  const bad = (): string[] => [...panel().querySelectorAll('.rq-said>p.bad:not([hidden])')].map((p) => p.firstChild!.textContent!);
  const told = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;

  await go();
  expect([rows(), button('표 넣기').disabled, bad().length]).toEqual([['1물매를 모름 | ? | 40.00 | ?', '2물매를 모름 | ? | 40.00 | ?'].map((x) => x.replace('물매를 모름', '물매를 모름 \u00b7 낮아지는 쪽을 모름')), true, 3]);
  expect(panel().textContent).toContain('도면에서 물매 1개와 화살표 0개를 읽었습니다.');
  type('모든 면의 물매', '4');
  expect([told(), field('모든 면의 물매').value]).toEqual(['물매는 4/10, 40 %, 22°처럼 단위까지 적으십시오. 앞의 값으로 두었습니다.', '']);
  type('모든 면의 물매', '5/10');
  const k = Math.hypot(1, 0.5);
  const gable = (4 * 4 * k).toFixed(2);
  expect(rows()).toEqual([...[1, 2].map((i) => `${i} | 5/10 \u00b7 26.6\u00b0 | 40.00 | ${(40 * k).toFixed(2)}`), '마루 | 1 | 10.00 | 10.00', '처마 | 2 | 20.00 | 20.00', `박공 | 4 | 16.00 | ${gable}`]);
  // 적힌 물매와 다르다고 말한다. 쓰기를 켜면 그 면만 4/10이다
  expect(bad()).toEqual(['도면에 적힌 물매와 다른 값을 쓴 면 1']);
  field('도면에 적힌 물매와 화살표 쓰기').click();
  expect([rows().slice(0, 2).map((r) => r.split(' | ')[1]), bad()]).toEqual([['5/10 \u00b7 26.6\u00b0', '4/10 \u00b7 21.8\u00b0'], []]);
  type('처마 높이(m)', '3');
  // 두 물매로는 가운데의 마루에서 2.0과 1.6 m로 0.4 m 어긋난다
  expect(bad()).toEqual(['두 면의 높이가 다른 선. 그려진 자리가 물매와 맞지 않습니다. 1']);
  button('지붕면 2').click();
  type('이 면의 물매', '50 %');
  expect([bad(), field('낮아지는 쪽').querySelector('option')!.textContent]).toEqual([['도면에 적힌 물매와 다른 값을 쓴 면 1'], '앱이 정함 \u2193 270\u00b0']);
  // 선의 이름을 고치고 되돌린다
  button('처마').click();
  button('처마 1').click();
  type('이 선의 이름', 'wall');
  expect(rows().filter((r) => /^(처마|벽)/.test(r))).toEqual(['처마 | 1 | 10.00 | 10.00', '벽에 닿는 데 | 1 | 10.00 | 10.00']);
  button('벽에 닿는 데').click();
  button('고친 이름 모두 버리기').click();
  expect(rows().filter((r) => /^(처마|벽)/.test(r))).toEqual(['처마 | 2 | 20.00 | 20.00']);
  // 자재: 80 m² × √1.25 ÷ (0.9 × 1.9) = 52.3
  button('지붕면의 자재 더하기').click();
  expect(panel().querySelector('.rq-stuff .bad')!.textContent).toBe('자재 1: 셈하려면 넣으십시오: 한 장의 가로, 한 장의 길이, 옆으로 겹치는 폭, 길이로 겹치는 폭, 버리는 몫');
  for (const [name, v] of [['이름', '강판'], ['한 장의 가로(mm)', '1000'], ['한 장의 세로', '2000'], ['옆으로 겹치는 폭(mm)', '100'], ['물매 쪽으로 겹치는 폭(mm)', '100'], ['버리는 몫(%)', '0']]) type(name!, v!);
  expect(panel().querySelector('.rq-stuff')!.textContent).toContain('강판: 53장');
  // 그림: 면마다의 번호와 넓이, 긴 선의 이름
  const wrote: string[] = [];
  const arrows: string[] = [];
  let [pen, from] = [[0, 0], [0, 0]];
  const own: Record<string, unknown> = { fillText: (t: string) => void wrote.push(t), moveTo: (x: number, y: number) => void (pen = from = [x, y]), lineTo: (x: number, y: number) => void (own.strokeStyle === '#1959c8' && pen === from && Math.hypot(x - pen[0]!, y - pen[1]!) > 15 && arrows.push(`${Math.round(x - pen[0]!)},${Math.round(y - pen[1]!)}`), (pen = [x, y])) };
  const g = new Proxy(own, { get: (o, key) => (key in o ? o[key as string] : () => {}), set: (o, key, v) => ((o[key as string] = v), true) });
  (app.view.overlay as unknown as { roofs: (q: unknown) => void }).roofs({ g, W: (x: number, y: number) => ({ x: x / 20, y: -y / 20 }), dark: false });
  expect(wrote.sort()).toEqual(['1', '2', `${(40 * k).toFixed(2)} m²`, `${(40 * k).toFixed(2)} m²`, '마루', '박공', '박공', '박공', '박공', '처마', '처마'].sort());
  // 낮아지는 쪽의 화살표: 북쪽 면은 화면의 위로, 남쪽 면은 밑으로
  expect(arrows).toEqual(['0,-22', '0,22']);
  // 표
  const count = (): number => st.doc.blocks.get(MODEL_SPACE)!.entities.length;
  const n = count();
  button('표 넣기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^표를 넣었습니다\./));
  expect([count(), (await lateThings(app, st)).length]).toEqual([n + 1, 0]);
  type('모든 면의 물매', '6/10');
  await vi.waitFor(() => expect(button('넣은 표 맞추기')).toBeDefined());
  expect((await lateThings(app, st)).map((x) => x.text)).toEqual(['도면과 다른 지붕 물량표']);
  button('넣은 표 맞추기').click();
  await vi.waitFor(() => expect(told()).toBe('넣은 표를 지금 값에 맞췄습니다.'));
  const saved = vi.spyOn(files, 'download').mockImplementation(() => {});
  button('CSV로 저장').click();
  expect(saved.mock.calls[0]![1]).toMatch(/_지붕물량\.csv$/);
  // 고른 선만 본다: 마루 하나로는 면이 없다
  button('선 고르기').click();
  await vi.waitFor(() => expect(told()).toBe('고른 선이 닫힌 면을 이루지 않습니다.'));
  button('고른 선 버리기').click();
  expect(rows().length).toBe(5);
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, (app.view.overlay as unknown as { roofs: unknown }).roofs]).toEqual([true, null]);
});

it('둘레만 그린 지붕에서 마루와 추녀를 켤 때만 보이고, 변을 박공으로 바꾸고, 단추로 그린다(828차)', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  d.layer('지붕').rect([0, 0, 12000, 8000]);
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  Object.assign(app, { setSelection: vi.fn(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print } });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const go = (arg?: string): Promise<void> => roofQty(app, { ...ctx(), print } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const field = (name: string): HTMLInputElement => [...panel().querySelectorAll<HTMLInputElement>('input,select')].find((x) => (x.getAttribute('aria-label') ?? x.closest('label')?.textContent!).startsWith(name))!;
  const type = (name: string, value: string): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))(field(name));
  const box = (): string => [...panel().querySelectorAll('.rq-box')].find((b) => b.querySelector('summary')!.textContent === '마루와 추녀 셈하기')!.textContent!;
  const dashed = (): string[] => {
    const wrote: string[] = [];
    let dash = 0;
    const own: Record<string, unknown> = { setLineDash: (l: number[]) => void (dash = l.length), stroke: () => void (dash && own.lineWidth === 2.5 && wrote.push('점선')), fillText: (t: string) => void (/^\d( 박공)?$/.test(t) && wrote.push(t)) };
    (app.view.overlay as unknown as { roofs: (q: unknown) => void }).roofs({ g: new Proxy(own, { get: (o, key) => (key in o ? o[key as string] : () => {}), set: (o, key, v) => ((o[key as string] = v), true) }), W: (x: number, y: number) => ({ x: x / 20, y: -y / 20 }), dark: false });
    return wrote.sort();
  };
  await go();
  expect([button('셈한 선을 도면에 그리기'), dashed()]).toEqual([undefined, ['1']]);
  field('둘레만 그린 지붕에서 셈해 보이기').click();
  expect(box()).toContain('물매를 넣으십시오. 평평한 지붕에는 마루가 없습니다.');
  type('모든 면의 물매', '5/10');
  expect(box()).toContain(`마루 1 \u00b7 4.00 m, 추녀 4 \u00b7 24.00 m`);
  // 변의 번호 넷과 지붕면의 번호 하나, 점선 다섯
  expect(dashed()).toEqual(['1', '1', '2', '3', '4', ...Array(5).fill('점선')]);
  const ends = [...panel().querySelectorAll('select')].map((x) => x.getAttribute('aria-label') ?? '').filter((x) => x.includes('8.00 m'));
  for (const name of ends) type(name, 'g');
  expect([ends.length, box().includes('마루 1 \u00b7 12.00 m'), dashed().filter((x) => x.includes('박공')).length, field(ends[0]!.replace('처마나 박공', '물매')).hidden]).toEqual([2, true, 2, true]);
  const n = st.doc.blocks.get(MODEL_SPACE)!.entities.length;
  button('셈한 선을 도면에 그리기').click();
  await vi.waitFor(() => expect(panel().querySelector('.rq-said [role=status]')!.textContent).toBe('마루 \u00b7 추녀 \u00b7 골의 선 1개를 도면에 그렸습니다. 명령 취소 한 번으로 되돌립니다.'), { timeout: 10_000 });
  expect([st.doc.blocks.get(MODEL_SPACE)!.entities.length, box().includes('둘레만 그린 지붕이 없습니다.'), panel().querySelector('.rq-scroll')!.textContent!.includes('박공416.00')]).toEqual([n + 1, true, true]);
});
