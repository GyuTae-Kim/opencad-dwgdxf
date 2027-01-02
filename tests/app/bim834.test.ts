// @vitest-environment jsdom
/** 834차: 평면에서 IFC 만들기의 판(IFCEXPORT) — 비운 값을 말하고, 값을 넣고, 모르는 자리를 정하고, 줄을 누르고, 평면에 보이고, 기준점을 찍고, 저장한다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bimOf } from '../../src/app/bimhouse';
import { ifcExport } from '../../src/app/bim-ui';
import * as files from '../../src/app/export';
import * as free from '../../src/app/freerect';
import { wallsOf } from '../../src/app/wallqty';
import * as check from '../../src/edit/bim/check';
import { MODEL_SPACE } from '../../src/core/model';
import { readStep } from '../../src/edit/bim/step';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

it('비운 값을 말하고 · 넣으면 만들고 · 모르는 자리를 정하고 · 기준점을 찍고 · 저장한다', async () => {
  const d = new PlanDoc().house();
  d.doc.header.set('$INSUNITS', 4);
  d.layer('글').text('거실', 2400, 3000, { h: 200, align: 1 });
  const { st, app } = planApp(d);
  st.saveName = "집 '1층'.dwg";
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  Object.assign(app, { docs: [st], edits: { flush: async () => {} }, ensureScene: async () => {}, setSpace: vi.fn(), coverEls: [], cmd: { el: document.createElement('div'), print } });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const points = [{ x: 1000, y: 2000 }];
  const go = (arg?: string): Promise<void> => ifcExport(app, { ...ctx(), print, getPoint: async () => ((p) => (p ? { point: p } : { key: '' }))(points.shift()) } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const shown = vi.spyOn(free, 'showFree').mockReturnValue(true);
  const saved = vi.spyOn(files, 'download').mockImplementation(() => {});
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const nameOf = (x: Element): string => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent ?? '';
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => nameOf(b) === name)!;
  const type = (name: string, value: string): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))([...panel().querySelectorAll<HTMLInputElement>('input,select')].find((x) => nameOf(x).startsWith(name))!);
  const rows = (): string[] => [...panel().querySelectorAll('.rq-scroll tbody>tr')].map((tr) => [...tr.children].map((c) => c.textContent).join(' | '));
  const bad = (): string[] => [...panel().querySelectorAll('.rq-said>p.bad:not([hidden], [role=status])')].map((p) => p.firstChild!.textContent!);
  const said = (): string => ((p) => (p.hidden ? '' : p.textContent!))(panel().querySelector<HTMLElement>('[role=status]')!);

  await go();
  // 아무것도 넣지 않았다: 만들 것이 없고 무엇이 비었는지 말한다
  expect([rows(), button('IFC로 저장').disabled, bad()[0]]).toEqual([[], true, '비어 있는 값: 바닥의 높이, 벽 높이(7), 방 높이(2)']);
  // 벽 물량에서 넣은 높이를 가져온다
  wallsOf(app, st).set({ tall: 2700, door: 2100, window: 1200 });
  button('전개도와 벽 물량의 값 가져오기').click();
  expect([said(), bad()[0]]).toEqual(['값 4가지를 가져왔습니다.', '비어 있는 값: 바닥의 높이, 창대 높이(1), 방 높이(2)']);
  for (const [name, v] of [['바닥의 높이', '0'], ['창대 높이', '900'], ['방 높이', '2500'], ['층의 이름', ' 1층 ']]) type(name!, v!);
  type('벽 높이', '20');
  expect(said()).toBe('100에서 100000 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.');
  expect([rows(), bad(), button('IFC로 저장').disabled]).toEqual([['100 mm \u00b7 벽체3.60 m | 1 | 7.83 | 0.78', '200 mm \u00b7 벽체27.20 m | 6 | 66.51 | 13.30', '문 | 1 | 1.89 | ', '창문 | 1 | 1.80 | ', '트인 데 | 1 | 1.89 | ', '모르는 자리 | 1 | 3.24 | ', '방 | 2 | 36.20 | 90.50'], ['문인지 창인지 모르는 자리 1'], false]);
  // 줄을 누르면 거기로 간다
  button('창문').click();
  expect([shown.mock.calls.length, button('창문').getAttribute('aria-pressed')]).toEqual([1, 'true']);
  button('문인지 창인지 모르는 자리 1').click();
  button('창문').click();
  [...panel().querySelectorAll<HTMLButtonElement>('[aria-label="이 자리를 정하기"] button')].find((b) => b.textContent === '창문')?.click();
  expect([rows().filter((r) => /^(?:창문|모르는)/.test(r)), bad()]).toEqual([['창문 | 2 | 3.24 | '], []]);

  // 평면에: 줄마다 한 번 칠하고, 기준점은 십자
  button('기준점 찍기').click();
  await vi.waitFor(() => expect(bimOf(app, st).cfg.base).toEqual([1000, 2000]), { timeout: 10_000 });
  const g = Object.fromEntries(['save', 'restore', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'stroke', 'fill', 'setLineDash', 'arc'].map((k) => [k, vi.fn()])) as Record<string, ReturnType<typeof vi.fn>>;
  app.view.overlay.bim!({ g, W: (x: number, y: number) => ({ x, y }), dark: false } as never);
  expect([g.fill!.mock.calls.length, g.arc!.mock.calls.length, g.moveTo!.mock.calls.some((c) => c[0] === 986 && c[1] === 2000)]).toEqual([6, 0, true]);

  // 저장: 파일의 이름과 글
  button('IFC로 저장').click();
  expect([saved.mock.calls.length, saved.mock.calls[0]![1], said()]).toEqual([1, "집 '1층'.ifc", 'IFC 파일을 저장했습니다: 벽 7, 문 1, 창 2, 방 2, 기둥 0. 다시 읽어 잰 길이와 넓이와 자리가 평면과 같습니다.']);
  const text = await new Promise<string>((done) => {
    const r = new FileReader();
    r.onload = () => done(r.result as string);
    r.readAsText(saved.mock.calls[0]![0] as Blob);
  });
  const all = [...readStep(text).rows.values()];
  expect([all.filter((r) => r.name === 'IFCWALL').length, all.find((r) => r.name === 'IFCBUILDINGSTOREY')!.args[2], all.filter((r) => r.name === 'IFCSPACE').map((r) => (r.args[7] as { v?: string }).v ?? null)]).toEqual([7, { k: 'text', v: '1층' }, ['거실', null]]);

  // 다시 읽은 것이 다르면 저장하지 않는다
  vi.spyOn(check, 'faultsIn').mockReturnValue(['a', 'b']);
  button('IFC로 저장').click();
  expect([saved.mock.calls.length, said()]).toEqual([1, '지은 파일을 다시 읽어 잰 것이 평면과 2곳 달라 저장하지 않았습니다.']);

  // 도면을 고치면 다시 읽는다: 칸막이의 줄을 지운다
  const model = st.doc.blocks.get(MODEL_SPACE)!;
  st.session.commit({ label: 'E', ops: model.entities.flatMap((e, i) => (e.type === 'LINE' && ((l) => l.start.x >= 4950 && l.start.x <= 5050 && l.end.x >= 4950 && l.end.x <= 5050)(e as never as { start: { x: number }; end: { x: number } }) ? [{ kind: 'remove', block: MODEL_SPACE, entity: e, index: i }] : [])).reverse() as never });
  app.view.overlay.bim!({ g, W: (x: number, y: number) => ({ x, y }), dark: true } as never);
  await vi.waitFor(() => expect(rows().some((r) => r.startsWith('100 mm'))).toBe(false), { timeout: 10_000 });
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, app.view.overlay.bim]).toEqual([true, null]);
});
