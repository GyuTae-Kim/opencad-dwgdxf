// @vitest-environment jsdom
/** 811차: 계단의 판(STAIR) — 자리를 찍어 드는 꼴을 고르고, 단면과 표를 넣고, 칸을 고치면 모두 함께 바뀌고, 그려진 계단을 센다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stairs } from '../../src/app/stairs-ui';
import { MODEL_SPACE } from '../../src/core/model';
import { readStairMark } from '../../src/edit/stair/mark';
import { readTable } from '../../src/edit/table/read';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

/** 챌판 열둘(디딤판 280, 폭 1,000)이 그려진 도면과 판 */
function desk() {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  // 그려져 있던 곧은 계단: 챌판 열둘, 디딤판 280, 폭 1,000
  for (let i = 0; i < 12; i++) d.line(40000 + i * 280, 0, 40000 + i * 280, 1000);
  for (const y of [0, 1000]) d.line(40000, y, 43080, y);
  d.text('UP 13R', 39500, 500, { h: 100, align: 1 });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  Object.assign(app, { edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const answers: unknown[] = [];
  const getPoint = async (_: string, opt?: { rubber?: (p: { x: number; y: number }) => unknown[] }): Promise<unknown> => {
    const a = (answers.shift() ?? { enter: true }) as { point?: { x: number; y: number } };
    if (a.point) opt?.rubber?.(a.point);
    return a;
  };
  const go = (arg?: string): Promise<void> => stairs(app, { ...ctx(), print, getPoint } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
  const told = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;
  const said = (): string => panel().querySelector('.rq-main > .rq-said')!.textContent!;
  const rows = (): string[] => [...panel().querySelectorAll('.rq-scroll tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent).filter(Boolean).join(' | '));
  const type = (name: string, value: string): void => {
    const i = [...panel().querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')].find((x) => x.closest('label')?.firstElementChild?.textContent === name)!;
    i.value = value;
    i.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const at = (x: number, y: number): object => ({ point: { x, y } });
  const views = (): string[] => st.doc.blocks.get(MODEL_SPACE)!.entities.flatMap((e) => ((m) => (m ? [`${m.view} ${m.spec.rise}`] : []))(readStairMark(e)));
  return { st, app, answers, go, panel, button, told, said, rows, type, at, views };
}

it('자리에 드는 꼴을 골라 넣고, 칸을 고치면 평면 · 단면 · 표가 함께 바뀌고 한 번에 되돌아간다. 그려진 계단은 세어 층고와 견준다', async () => {
  const { st, app, answers, go, panel, button, told, said, rows, type, at, views } = desk();
  await go();
  expect(said()).toContain('챌판 17 × 176.5 = 3000 mm · 디딤판 15 × 260 mm');
  // 이미 그려진 계단: 열둘을 세고, 적힌 글과 다르다고 말한다
  expect(panel().textContent).toContain('챌판 12개 · 디딤판 280 mm · 폭 1000 mm');
  expect(panel().textContent).toContain('도면에는 13단이라고 적혀 있습니다.');
  type('층고(mm)', '-5');
  expect(told()).toBe('100 이상의 수를 넣으십시오. 앞의 값으로 두었습니다.');
  // 자리를 하나만 찍고 그만두면 아무 일도 없다
  answers.push(at(0, 0));
  await go('FIT');
  expect(rows()[0]).toMatch(/^구간 1/);
  answers.push(at(0, 0), at(3600, 0), at(1000, 2600));
  button('자리에 맞는 꼴 찾기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^이 자리에 드는 꼴 \d+개를 찾았습니다/));
  const row = rows().findIndex((r) => r.startsWith('ㄷ자로 되돌아오는 계단 | 17 × 176.5 | 15 × 295 | 1250'));
  expect(row).toBeGreaterThanOrEqual(0);
  panel().querySelectorAll<HTMLButtonElement>('.rq-scroll td button')[row]!.click();
  const drawn: string[] = [];
  const g = { beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, save() {}, restore() {}, setLineDash() {}, fillRect() {}, fillText: (t: string) => void drawn.push(t), stroke: () => void drawn.push('s') };
  const paint = (): number => (drawn.splice(0), app.view.overlay.stairs!({ g, W: (x: number, y: number) => ({ x, y }), dark: true } as never), drawn.length);
  expect(paint()).toBeGreaterThan(10);
  button('이 꼴로 넣기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^계단을 넣었습니다/));
  answers.push(at(10000, 0));
  button('단면 넣기').click();
  await vi.waitFor(() => expect(views()).toEqual(['low 3000', 'cut 3000']));
  answers.push(at(10000, -8000));
  button('표 넣기').click();
  await vi.waitFor(() => expect(views()).toEqual(['low 3000', 'cut 3000', 'table 3000']));
  const table = (): string => ((e) => readTable(e as never, st.doc)!.data.cells.map((c) => c.text).join(' '))(st.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => readStairMark(e)?.view === 'table'));
  expect(table()).toContain('합계 17 15');
  type('층고(mm)', '3300');
  await vi.waitFor(() => expect(told()).toBe('그림 3개를 다시 그렸습니다.'));
  // 첫 구간이 9 × 295 = 2,655가 되어 참 1,200과 함께 찍은 자리 3,600을 255 넘친다
  expect([views(), table().includes('합계 19 17'), said().includes('챌판 19 × 173.7'), said().includes('찍은 자리 3600 × 2600 mm를 255 mm 넘칩니다.')]).toEqual([['low 3300', 'cut 3300', 'table 3300'], true, true, true]);
  st.session.undo();
  await go();
  expect([views(), table().includes('합계 17 15')]).toEqual([['low 3000', 'cut 3000', 'table 3000'], true]);
  // 낮은 층이 겹치면 머리 위가 모자란다고 말한다
  type('층고(mm)', '2300');
  await vi.waitFor(() => expect(views()[0]).toBe('low 2300'));
  type('오르는 층의 수', '2');
  await vi.waitFor(() => expect(said()).toMatch(/머리 위 \d+(?:\.\d)? mm가 넣은 값 2100 mm보다 낮습니다/));
  // 새 계단을 고르면 넣은 것은 그대로다
  type('계단', '');
  type('계단의 폭(mm)', '900');
  expect(said()).toContain('아직 넣지 않은 계단입니다');
  expect(st.doc.blocks.get(MODEL_SPACE)!.entities.flatMap((e) => readStairMark(e)?.spec.width ?? [])).toEqual([1250, 1250, 1250]);
  // 돌음계단(814차): 재는 줄의 디딤판은 곧은 데와 같고, 드는 수보다 적게 넣으면 드는 수로 본다. 나선은 도는 각에서 디딤판을 낸다
  type('디딤판의 너비(mm)', '');
  type('계단의 꼴', 'wyu');
  expect(said()).toContain('도는 디딤판 6개 · 재는 줄에서 모두 260 mm · 안쪽 끝의 가장 좁은 폭 ');
  type('도는 디딤판의 수', '3');
  expect([said().includes('재는 줄에서 구석을 다 도는 데 디딤판 5개가 들어 5개로 보았습니다.'), rows().some((r) => r.startsWith('도는 디딤판 | 안쪽 끝(mm)'))]).toEqual([true, true]);
  type('계단의 꼴', 'spi');
  type('나선이 도는 각(도)', '360');
  // 2,300 ÷ 180 → 13단. 재는 줄 2π × (50 + 300) ÷ 12
  expect(said()).toContain('도는 디딤판 12개 · 재는 줄에서 모두 183.3 mm');
  expect(said()).toContain('디딤판 183.3 mm가 넣은 가장 좁은 값 260 mm보다 좁습니다.');
  // 센 선마다 차례를 보인다
  button('그려진 계단 1').click();
  paint();
  expect(drawn.filter((t) => t !== 's')).toEqual(Array.from({ length: 12 }, (_, i) => String(i + 1)));
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, app.view.overlay.stairs]).toEqual([true, null]);
});

it('보기 모드에서는 그려진 계단만 세어 보인다: 넣는 단추와 넣을 계단의 표는 없고, 번호는 UP이 적힌 첫 단부터다', async () => {
  const { app, go, panel, button, said } = desk();
  Object.assign(app, { viewOnly: true });
  await go();
  expect([said(), panel().querySelector<HTMLElement>('.rq-scroll')!.hidden, panel().querySelector<HTMLElement>('.rq-acts')!.hidden]).toEqual(['', true, true]);
  expect(panel().textContent).toContain('층고를 나누면 챌판 250 mm입니다. 넣은 가장 높은 값 180 mm보다 높습니다');
  button('그려진 계단 1').click();
  const at: [string, number][] = [];
  const g = { beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, save() {}, restore() {}, setLineDash() {}, fillRect() {}, fillText: (t: string, x: number) => void at.push([t, x]), stroke() {} };
  const paint = (k: number): [string, number][] => (at.splice(0), app.view.overlay.stairs!({ g, W: (x: number, y: number) => ({ x: x * k, y: y * k }), dark: true } as never), [...at]);
  expect([paint(1)[0], paint(1).at(-1)]).toEqual([['1', 40000], ['12', 43080]]);
  // 멀리서 보면(디딤판 하나가 8화소) 셋에 하나와 끝만
  expect(paint(8 / 280).map(([t]) => t)).toEqual(['1', '4', '7', '12']);
});
