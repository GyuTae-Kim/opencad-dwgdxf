// @vitest-environment jsdom
/** 803차: 점 번호와 좌표표의 판(POINTSET) — 점을 찍고 객체에서 모으고, 번호를 고치고, 좌표의 기준을 넣고, 도면에 넣고, 파일로 내고 잰 좌표를 들여 차를 본다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { askLate, tellLate } from '../../src/app/drawnlate';
import { pointSet } from '../../src/app/pointset-ui';
import { packLw } from '../../src/core/lwpoly';
import type { Entity, MTextEntity } from '../../src/core/model';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

const files: { name: string; blob: Blob }[] = [];
vi.mock('../../src/app/export', () => ({ baseName: (s: string) => s.replace(/\.\w+$/, ''), download: (blob: Blob, name: string) => files.push({ name, blob }) }));

beforeEach(() => localStorage.clear());
afterEach(() => {
  document.body.replaceChildren();
  files.length = 0;
});

const panel = (): HTMLElement => document.querySelector('.pt-panel')!;
const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
const said = (): string[] => [...panel().querySelectorAll('.pt-said p:not([hidden])')].map((p) => p.textContent!);
const field = (label: string): HTMLInputElement => (panel().querySelector(`[aria-label="${label}"]`) ?? [...panel().querySelectorAll('.pt-field')].find((l) => l.firstElementChild!.textContent === label)!.querySelector('input, select'))!;
const change = (i: HTMLInputElement, value: string): void => {
  i.value = value;
  i.dispatchEvent(new Event('change', { bubbles: true }));
};
const list = (): string[] => [...panel().querySelectorAll('.pt-list li')].map((li) => `${li.querySelector('input')!.value} ${li.querySelector('.at')!.textContent}`);
const texts = (b: Blob): Promise<string> =>
  new Promise((done) => {
    const r = new FileReader();
    r.onload = () => done(new TextDecoder('utf-8', { ignoreBOM: true }).decode(new Uint8Array(r.result as ArrayBuffer)));
    r.readAsArrayBuffer(b);
  });

function open(d: PlanDoc) {
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const zoomRect = vi.fn();
  Object.assign(app, { edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print: vi.fn() }, clearSelection: () => st.selection.clear(), fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect });
  /** 앞으로 답할 것들 */
  const answers: object[] = [];
  const asked: string[] = [];
  const said2 = (): object => ({ ...ctx(), print: vi.fn(), getPoint: async (q: string) => (asked.push(q), answers.shift() ?? { enter: true }), getSelection: async () => answers.shift() ?? [] });
  const go = (arg?: string): Promise<void> => pointSet(app, said2() as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  return { st, app, go, answers, asked, zoomRect };
}

it('찍은 점과 고른 객체의 점이 목록에 번호와 좌표로 오르고, 넣으면 도면에 번호가 놓인다. 도면을 고치면 말하고 누를 때 맞춘다', async () => {
  const d = new PlanDoc();
  const lot = d.rect([0, 0, 20000, 10000]);
  const { st, app, go, answers, asked, zoomRect } = open(d);
  await go();
  expect([said(), button('번호 넣기').disabled, button('좌표표 넣기').disabled]).toEqual([['점 0개', '표준좌표(WCS) · X · Y m'], true, true]);
  // 이어서 찍다가 Enter로 마친다. 같은 자리는 한 번만
  answers.push({ point: { x: 1000, y: 2000 } }, { point: { x: 1000, y: 2000 } }, { point: { x: 500.4, y: -200 } });
  await go('PICK');
  expect([list(), asked, said().at(-1)]).toEqual([['P01 1.000, 2.000', 'P02 0.500, -0.200'], ['번호를 달 점 지정:', '번호를 달 다음 점 지정 <마침>:', '번호를 달 다음 점 지정 <마침>:', '번호를 달 다음 점 지정 <마침>:'], '점 1개를 넣었습니다.']);
  change(field('앞글자'), 'B');
  change(field('차례'), 'pick');
  answers.push([lot]);
  button('객체에서 고르기').click();
  await vi.waitFor(() => expect(said().at(-1)).toBe('점 4개를 넣었습니다.'));
  expect([list().slice(0, 4), panel().querySelector('.pt-main > .pt-box:nth-last-child(2) summary')!.textContent, [...panel().querySelectorAll('td')].map((c) => c.textContent).slice(0, 3)]).toEqual([['B01 0.000, 0.000', 'B02 20.000, 0.000', 'B03 20.000, 10.000', 'B04 0.000, 10.000'], '경계 1', ['B01 - B02', '20.000', '90°00\'00"']]);
  // 화면의 그림: 아직 넣지 않은 점만 번호와 함께
  const g = { beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), save: vi.fn(), restore: vi.fn(), arc: vi.fn(), fillText: vi.fn(), strokeText: vi.fn() };
  const paint = (): void => app.view.overlay.points!({ g, W: (x: number, y: number) => ({ x, y }), dark: true, area: { x0: -1e6, y0: -1e6, x1: 1e6, y1: 1e6 } } as never);
  paint();
  expect(g.fillText.mock.calls.map((c) => c[0])).toEqual(['B01', 'B02', 'B03', 'B04', 'P01', 'P02']);
  // 번호를 겹치게 고치면 말한다
  change(field('P02의 번호'), 'p01');
  expect(said()).toContain('두 번 쓴 번호: p01, P01');
  change(field('p01의 번호'), 'P02');
  button('번호 넣기').click();
  await vi.waitFor(() => expect(said().at(-1)).toBe('번호 6개를 도면에 넣었습니다. 명령 취소 한 번으로 되돌립니다.'));
  const labels = (): MTextEntity[] => d.doc.blocks.get('*MODEL_SPACE')!.entities.filter((e): e is MTextEntity => e.type === 'MTEXT');
  expect([labels().map((e) => e.text), button('달라진 것 맞추기'), button('번호 넣기').disabled]).toEqual([['B01', 'B02', 'B03', 'B04', 'P01', 'P02'], undefined, true]);
  button('B02 20.000, 0.000 자리 보기').click();
  expect(zoomRect).toHaveBeenCalled();
  // 대지를 옮겼다
  const e = d.doc.entityIndex.get(lot)!;
  const moved = packLw([[1000, 0], [21000, 0], [21000, 10000], [1000, 10000]].map(([x, y]) => ({ x: x!, y: y!, bulge: 0, startWidth: 0, endWidth: 0 })));
  st.session.commit({ label: 'MOVE', ops: [{ kind: 'modify', block: '*MODEL_SPACE', before: e, after: { ...e, ...moved } as Entity }] });
  paint();
  await vi.waitFor(() => expect(said()).toContain('도면과 달라진 번호 4개'));
  button('달라진 것 맞추기').click();
  await vi.waitFor(() => expect(said().at(-1)).toBe('번호 4개를 맞췄습니다. 명령 취소 한 번으로 되돌립니다.'));
  expect(list()[1]).toBe('B02 21.000, 0.000');
  button('B02 빼기').click();
  expect([labels().map((x) => x.text), list().length]).toEqual([['B01', 'B03', 'B04', 'P01', 'P02'], 5]);
  panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([panel().hidden, app.view.overlay.points]).toEqual([true, null]);
});

it('두 점의 실제 좌표에 맞추고, 측량기의 꼴로 내고, 잰 좌표를 들이면 한계를 넘은 것부터 보이고 N과 E를 바꾼 파일을 알아본다', async () => {
  const d = new PlanDoc();
  const piles = [0, 6000, 12000].map((x) => d.add({ type: 'POINT', position: { x, y: 0, z: 0 } }));
  const { st, go, answers } = open(d);
  for (const h of piles) st.selection.add(h);
  await go();
  expect(list()).toEqual(['P01 0.000, 0.000', 'P02 6.000, 0.000', 'P03 12.000, 0.000']);
  change(field('좌표계'), 'two');
  expect([said()[2], button('좌표표 넣기').disabled, list()[0]]).toEqual(['「좌표」에서 도면의 점 둘과 그 실제 좌표를 넣어야 좌표를 적을 수 있습니다.', true, 'P01 -']);
  change(field('적는 차례'), 'ne');
  answers.push({ point: { x: 0, y: 0 } });
  await go('A');
  answers.push({ point: { x: 12000, y: 0 } });
  await go('B');
  for (const [k, v] of Object.entries({ '기준점의 실제 좌표 N': '500000', '기준점의 실제 좌표 E': '200000', '둘째 점의 실제 좌표 N': '500012.02', '둘째 점의 실제 좌표 E': '200000' })) change(field(k), v);
  expect([list(), said()[2]]).toEqual([['P01 500000.000, 200000.000', 'P02 500006.000, 200000.000', 'P03 500012.000, 200000.000'], '두 점을 맞춘 뒤 둘째 점에 남는 차 0.020 m, 두 점의 실제 거리 12.020 m']);
  change(field('기준점의 실제 좌표 N'), '북');
  expect([said().at(-1), field('기준점의 실제 좌표 N').value]).toEqual(['숫자를 입력하십시오.', '500000']);
  // 머리글을 끄면 BOM도 없다
  [...panel().querySelectorAll<HTMLInputElement>('.pt-check input')].find((i) => i.nextElementSibling!.textContent!.startsWith('CSV에 머리글'))!.click();
  change(field('열의 차례(P 번호 · N · E · Z 높이 · D 설명)'), 'penzd');
  button('CSV로 저장').click();
  expect([files[0]!.name, await texts(files[0]!.blob)]).toEqual(['평면_좌표.csv', 'P01,200000.000,500000.000,\r\nP02,200000.000,500006.000,\r\nP03,200000.000,500012.000,\r\n']);
  button('엑셀로 저장').click();
  await vi.waitFor(() => expect(files[1]?.name).toBe('평면_좌표.xlsx'));
  const input = panel().querySelector<HTMLInputElement>('input[type=file]')!;
  const give = (text: string): void => {
    Object.defineProperty(input, 'files', { configurable: true, value: [Object.assign(new Blob([text]), { name: '잰것.csv', arrayBuffer: async () => new TextEncoder().encode(text).buffer })] });
    input.dispatchEvent(new Event('change'));
  };
  const gaps = (): string[] => [...panel().querySelectorAll('.pt-main > .pt-box:last-child tbody tr')].map((r) => `${r.className} ${[...r.children].map((c) => c.textContent).join(' ')}`);
  const notes = (): string[] => [...panel().querySelectorAll('.pt-main > .pt-box:last-child p')].map((p) => p.textContent!);
  give('P1,200000.004,500000.003\nP02,199999.970,500006\nX,1,2\n');
  await vi.waitFor(() => expect(said().at(-1)).toBe('잰것.csv: 점 3개를 읽어 2개를 번호로 짝지었습니다.'));
  expect([gaps(), notes()]).toEqual([['bad P02 0.000 -0.030 0.030 X', ' P01 0.003 0.004 0.005 '], ['잰것.csv: 짝지은 점 2개 가운데 한계를 넘은 점 1개', '도면에 없는 번호: X', '재지 않은 번호: P03', '앞의 0이나 이음표가 달라 짝으로 본 번호: P01 = P1']]);
  give('P1,500000,200000\nP2,500006,200000\nP3,500012,200000\n');
  await vi.waitFor(() => expect(notes()[1]).toBe('좌표가 통째로 어긋납니다. 이렇게 읽으면 맞습니다: N과 E를 바꿈'));
  button('그렇게 읽기').click();
  expect([gaps().length, notes().slice(0, 2)]).toEqual([3, ['잰것.csv: 짝지은 점 3개 가운데 한계를 넘은 점 0개', '파일을 바꿔 읽었습니다: N과 E를 바꿈']]);
  button('차를 CSV로 저장').click();
  expect((await texts(files.at(-1)!.blob)).split('\r\n').slice(0, 2)).toEqual(['\ufeff번호,도면 N (m),도면 E (m),잰 값 N (m),잰 값 E (m),dN (m),dE (m),거리 (m),한계를 넘음', 'P01,500000.000,200000.000,500000.000,200000.000,0.000,0.000,0.000,']);
});

it('인쇄하기 전에 도면과 달라진 번호를 말하고 맞출지 그대로 낼지 묻는다. 그만두면 내지 않고, 맞는 도면이면 묻지 않는다(804차)', async () => {
  const d = new PlanDoc();
  const post = d.add({ type: 'CIRCLE', center: { x: 0, y: 0, z: 0 }, radius: 100 });
  const { st, app, go } = open(d);
  const c = { ...ctx(), print: vi.fn() };
  expect(await askLate(app, c, [st])).toBe(true);
  st.selection.add(post);
  await go();
  button('번호 넣기').click();
  await vi.waitFor(() => expect(said().at(-1)).toContain('번호 1개를 도면에 넣었습니다.'));
  expect(await askLate(app, c, [st])).toBe(true);
  const e = d.doc.entityIndex.get(post)!;
  st.session.commit({ label: 'MOVE', ops: [{ kind: 'modify', block: '*MODEL_SPACE', before: e, after: { ...e, center: { x: 500, y: 0, z: 0 } } as Entity }] });
  const press = async (name: string): Promise<string[]> => {
    await vi.waitFor(() => expect(document.querySelector('.dialog')).not.toBeNull());
    const box = document.querySelector('.dialog')!;
    const list = [...box.querySelectorAll('li')].map((x) => x.textContent!);
    [...box.querySelectorAll('button')].find((b) => b.textContent === name)!.click();
    return list;
  };
  const ask = async (name: string): Promise<[boolean, string[]]> => {
    const done = askLate(app, c, [st]);
    const list = await press(name);
    return [await done, list];
  };
  const why = '점이 옮겨졌거나 없어진 번호 1개';
  expect([await ask('취소'), await ask('그대로 계속')]).toEqual([[false, [why]], [true, [why]]]);
  await tellLate(app, c);
  expect(c.print.mock.calls).toEqual([[`도면을 고친 뒤 맞추지 않은 것이 있습니다. 이대로면 옛 값이 나갑니다. ${why}`, 'err']]);
  expect([await ask('맞추고 계속'), await askLate(app, c, [st])]).toEqual([[true, [why]], true]);
});

it('경계의 첫 귀와 방향을 판에서 고르고, 들인 좌표를 도면에 점으로 넣는다(804차)', async () => {
  const d = new PlanDoc();
  const lot = d.rect([0, 0, 20000, 10000]);
  const { st, go } = open(d);
  st.selection.add(lot);
  await go();
  change(field('변의 방향'), 'quad');
  const first = (): string => [...panel().querySelectorAll('td')].slice(0, 3).map((c) => c.textContent).join(' ');
  const pickNo = (label: string, text: string): void => change(field(label), [...(field(label) as unknown as HTMLSelectElement).options].find((o) => o.textContent === text)!.value);
  expect([first(), field('경계 1의 도는 방향').value]).toEqual(['P03 - P04 20.000 E', 'ccw']);
  pickNo('경계 1의 첫 귀', 'P02');
  pickNo('경계 1의 도는 방향', '시계 방향');
  expect(first()).toBe('P02 - P04 10.000 S');
  button('이 차례로 번호 매기기 1').click();
  expect(first()).toBe('P01 - P02 10.000 S');
  const input = panel().querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { configurable: true, value: [Object.assign(new Blob([]), { name: '잰것.csv', arrayBuffer: async () => new TextEncoder().encode('P1,10,20\nZ9,1,2\n').buffer })] });
  input.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(said().at(-1)).toContain('점 2개를 읽어'));
  button('잰 점을 도면에 넣기').click();
  await vi.waitFor(() => expect(said().at(-1)).toBe('잰 점 2개를 도면에 넣었습니다. 명령 취소 한 번으로 되돌립니다.'));
  expect(d.doc.blocks.get('*MODEL_SPACE')!.entities.filter((e) => e.type === 'POINT' || e.type === 'MTEXT').map((e) => e.layer)).toEqual(['잰점', '잰점', '잰점']);
});
