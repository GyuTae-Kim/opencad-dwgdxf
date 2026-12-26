// @vitest-environment jsdom
/** 810차: 주차 구획의 판(PARKING) — 선을 따라 놓고, 크기를 바꿔 줄을 다시 놓고, 번호를 다시 매기고, 두른 자리에 채우고, 길을 보고, 표와 파일로 낸다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parking } from '../../src/app/parking-ui';
import { MODEL_SPACE } from '../../src/core/model';
import { packLw } from '../../src/core/lwpoly';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

const files: { name: string; blob: Blob }[] = [];
vi.mock('../../src/app/export', () => ({ baseName: (s: string) => s.replace(/\.\w+$/, ''), download: (blob: Blob, name: string) => files.push({ name, blob }) }));
beforeEach(() => localStorage.clear());
afterEach(() => {
  document.body.replaceChildren();
  files.length = 0;
});

it('판의 단추로 놓고 고치고 센다. 저마다 한 번에 되돌아가고, 묻는 동안 그만두면 도면을 고치지 않는다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  d.layer('기둥').path([5000, 1000], [5600, 1000], [5600, 1600], [5000, 1600], [5000, 1000]);
  d.layer('바닥');
  const area = d.add({ type: 'LWPOLYLINE', ...packLw([[0, 20000], [25000, 20000], [25000, 36000], [0, 36000]].map(([x, y]) => ({ x: x!, y: y!, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true, plinegen: false, constantWidth: 0, elevation: 0 });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const [setSelection, clearSelection, print] = [vi.fn(), vi.fn(), vi.fn()];
  Object.assign(app, { edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, setSelection, clearSelection, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const answers: unknown[] = [];
  const drafts: number[] = [];
  const getPoint = async (_: string, opt?: { rubber?: (p: { x: number; y: number }) => unknown[] }): Promise<unknown> => {
    const a = (answers.shift() ?? { enter: true }) as { point?: { x: number; y: number } };
    if (a.point && opt?.rubber) drafts.push(opt.rubber(a.point).length);
    return a;
  };
  const go = (arg?: string): Promise<void> => parking(app, { ...ctx(), print, getPoint, getSelection: async () => answers.shift() ?? [] } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
  const told = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;
  const said = (): string[] => [...panel().querySelectorAll('.rq-main > .rq-said p:not([role])')].map((p) => p.textContent!);
  const rows = (): string[] => [...panel().querySelectorAll('.rq-scroll:not([hidden]) tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent).filter(Boolean).join(' '));
  const count = (): number => st.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'INSERT').length;
  const type = (name: string, value: string): void => {
    const i = [...panel().querySelectorAll('input')].find((x) => x.getAttribute('aria-label') === name || x.closest('label')?.textContent === name)!;
    i.value = value;
    i.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const at = (x: number, y: number): object => ({ point: { x, y } });

  await go();
  expect([rows(), button('표 넣기').disabled, said()[0]]).toEqual([[], true, expect.stringMatching(/^주차 구획이 없습니다/)]);
  type('층', 'B1');
  type('차로의 폭(mm)', '-3');
  expect(told()).toBe('0 이상의 수를 넣으십시오. 앞의 값으로 두었습니다.');
  // 점을 하나만 찍고 그만둔다
  answers.push(at(0, 0));
  await go('LINE');
  expect(count()).toBe(0);
  // 10 m: 기둥(5,000 ~ 5,600)을 비켜 셋. 커서를 따라 미리 보인다
  answers.push(at(0, 0), at(10000, 0), { enter: true }, at(5000, 3000));
  button('선을 따라 놓기').click();
  await vi.waitFor(() => expect(told()).toBe('구획 3면을 놓았습니다. 기둥이나 벽에 걸리는 1면은 놓지 않았습니다.'));
  expect([rows(), drafts.at(-1), said().filter((t) => /걸려/.test(t))]).toEqual([['B1 3 3', '합계 3 3'], 3, ['기둥이나 벽에 걸려 놓지 않은 자리 1곳 1']]);
  // 폭을 바꾸면 도면의 줄도 바꿀지 묻는다
  type('일반: 폭(mm)', '2200');
  expect(said().filter((t) => /지금 크기/.test(t))).toEqual(['일반의 지금 크기 2200 × 5000에 맞지 않는 구획 3면 이 크기로 줄 다시 놓기']);
  button('이 크기로 줄 다시 놓기').click();
  await vi.waitFor(() => expect(told()).toBe('1줄을 다시 놓았습니다. 구획 3면이 4면이 되었습니다.'));
  st.session.undo();
  expect(count()).toBe(3);
  await go();
  // 번호 하나를 고치면 두 단추로 묻는다
  const [e] = st.doc.blocks.get(MODEL_SPACE)!.entities.filter((x) => x.type === 'INSERT');
  st.session.commit({ label: 'T', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e!, after: { ...e!, attribs: (e as { attribs: { tag: string }[] }).attribs.map((a) => (a.tag === 'NO' ? { ...a, text: 'VIP' } : a)) } as never }] });
  await go();
  expect([!!button('번호 다시 매기기'), !!button('고친 번호는 두고 다시 매기기')]).toEqual([false, true]);
  button('모두 새로 매기기').click();
  await vi.waitFor(() => expect(told()).toBe('번호 1개를 다시 매겼습니다.'));
  // 두른 자리: 열린 객체는 받지 않는다
  answers.push([e!.handle], [area]);
  await go('AREA');
  expect(told()).toBe('닫힌 폴리선 하나를 고르십시오.');
  type('일반: 폭(mm)', '2500');
  type('구역', '가');
  button('두른 자리에 채우기').click();
  await vi.waitFor(() => expect(told()).toBe('구획 20면을 놓았습니다.'));
  expect(rows()).toEqual(['B1 3 3', 'B1 가 20 20', '합계 23 23']);
  button('B1 가 20').click();
  expect(setSelection.mock.calls.at(-1)![0]).toHaveLength(20);
  // 채운 자리의 가운데 차로를 지나는 길
  answers.push(at(1000, 28000), at(24000, 28000), { enter: true });
  await go('DRIVE');
  expect(told()).toBe('폭 2000 mm의 차가 반지름 6000 mm로 돌아 지납니다.');
  const drawn: string[] = [];
  const g = { beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc: () => void drawn.push('o'), save() {}, restore() {}, setLineDash() {}, fill() {}, stroke: () => void drawn.push('s') };
  app.view.overlay.parking!({ g, W: (x: number, y: number) => ({ x, y }), dark: true, area: { x0: -1e6, y0: -1e6, x1: 1e6, y1: 1e6 } } as never);
  // 고른 구획 스물과, 길의 띠와 가운데 선
  expect([drawn.filter((x) => x === 's').length, drawn.includes('o')]).toEqual([22, false]);
  // 표를 넣은 뒤 도면이 바뀌면 다르다고 말하고, 한 번에 맞춘다
  answers.push(at(0, 60000));
  button('표 넣기').click();
  await vi.waitFor(() => expect(told()).toMatch(/^표를 넣었습니다/));
  const late = (): number => said().filter((t) => t === '도면에 넣은 표가 지금 목록과 다릅니다.').length;
  const last = st.doc.blocks.get(MODEL_SPACE)!.entities.filter((x) => x.type === 'INSERT').at(-1)!;
  const before = late();
  st.session.commit({ label: 'T', ops: [{ kind: 'remove', block: MODEL_SPACE, entity: last, index: st.doc.blocks.get(MODEL_SPACE)!.entities.indexOf(last) }] });
  await go();
  await vi.waitFor(() => expect([before, late(), rows().at(-1)]).toEqual([0, 1, '합계 22 22']));
  button('넣은 표 맞추기').click();
  await vi.waitFor(() => expect([late(), !!button('표 넣기')]).toEqual([0, true]));
  button('CSV로 저장').click();
  button('구획 목록 저장').click();
  await vi.waitFor(() => expect(files.map((f) => f.name)).toEqual(['평면_주차대수.csv', '평면_주차구획목록.xlsx']));
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, app.view.overlay.parking]).toEqual([true, null]);
});
