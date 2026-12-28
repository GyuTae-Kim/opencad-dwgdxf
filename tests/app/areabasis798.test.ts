// @vitest-environment jsdom
/**
 * 798차: 면적 산출 근거(AREABASIS)의 창과 도면에 넣기 — 산출식과 소계, 용도와 층의 합, 도면에 넣은 그림이 달라진 방만 다시 그려지는지, 고른 닫힌 도형, 선을 긋고 옮기고 지우기.
 * 답은 777차의 평면도(roomplan.ts)에서 손으로 셈했다: 거실 6 × 4, 주방 6 × 2 + 3 × 1, 드레스룸 3.6 × 3에서 기둥 0.6 × 0.6, 곡면 3 × 4와 반지름 2의 반원
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DimensionEntity, Entity, MTextEntity, TableEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { readTable } from '../../src/edit/table/read';
import { settle } from '../polish/real-app';
import { roomsOf } from '../../src/app/roomcmd';
import { lateThings } from '../../src/app/drawnlate';
import { HOUSE, type Home, box, bytesOf, drawHouse, edit, line, listOf, open, press, put, start } from './roomplan';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

const root = (): HTMLElement => document.querySelector('.ab')!;
const $ = <T extends Element = HTMLElement>(q: string): T[] => [...root().querySelectorAll<T>(q)];
const button = (name: string): HTMLButtonElement => $<HTMLButtonElement>('button').find((b) => b.textContent === name)!;
const table = (): string[] => $('.ab-scroll tbody tr').map((r) => [...r.children].map((c) => c.textContent).join(' | '));
const status = (): string => root().querySelector('[role=status]')!.textContent!;
const set = (e: HTMLInputElement | HTMLSelectElement, v: string): void => {
  e.value = v;
  e.dispatchEvent(new Event('change'));
};
const choose = (label: string, v: string): void => set(root().querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!, v);
const show = (i: number): void => $<HTMLButtonElement>('.ab-list .name')[i]!.click();
const drawn = (h: Home): Entity[] => h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.xdata?.some((x) => x.app === 'OPENCAD_AREA' && x.items[0]!.value === 'piece'));
const of = (h: Home, no: number): string[] => drawn(h).filter((e) => (e as MTextEntity).type === 'MTEXT' && new RegExp(`L(\\(−\\) )?${no}-`).test((e as MTextEntity).text)).map((e) => e.handle);

let h: Home;
const rooms = async (...list: { at: { x: number; y: number } }[]): Promise<void> => {
  h = await open(drawHouse);
  await start(h);
  for (const r of list) await press(h, r.at);
  h.app.cancel();
  await settle();
  await h.app.run('AREABASIS');
};
beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

it('방마다 산출식과 소계가 있고, 용도와 층을 적으면 묶음마다 더한다. CSV에서도 다시 셈할 수 있다', async () => {
  await rooms(HOUSE.거실, HOUSE.주방, HOUSE.드레스룸, HOUSE.곡면);
  expect(table()).toEqual(['1-1 | 거실 | 6.00 × 4.00 | 24.00', '1 | 거실 소계 |  | 24.00']);
  show(1);
  expect(table()).toEqual(['2-1 | 주방 | 3.00 × 1.00 | 3.00', '2-2 |  | 6.00 × 2.00 | 12.00', '2 | 주방 소계 |  | 15.00']);
  show(2);
  expect(table()).toEqual(['3-1 | 드레스룸 | 3.60 × 3.00 | 10.80', '3-2 |  | − 0.60 × 0.60 | −0.36', '3 | 드레스룸 소계 |  | 10.44']);
  show(3);
  expect(table()).toEqual(['4-1 |  | 3.00 × 4.00 | 12.00', '4-2 |  | 2.00² ÷ 2 × (π × 180.00 ÷ 180 − sin 180.00°) | 6.28', '4 | 소계 |  | 18.28']);
  $<HTMLInputElement>('.ab-row input').forEach((e, i) => set(e, ['전용', '1층', '전용', '1층', '공용', '1층', '전용', '2층'][i]!));
  button('CSV 저장').click();
  const lines = new TextDecoder().decode(await bytesOf(h.files[0]!.blob)).trim().split(/\r?\n/).map((l) => l.split(','));
  const sums = lines.filter((l) => l[4] === '합계').map((l) => [l[0], l[1], l[7], l[9]]);
  expect([h.files[0]!.name, sums]).toEqual(['t_면적산출근거.csv', [['1층', '전용', '1 + 2', '39.00'], ['1층', '공용', '', '10.44'], ['1층', '', '1 + 2 + 3', '49.44'], ['2층', '전용', '', '18.28'], ['2층', '', '', '18.28'], ['', '', '1 + 2 + 3 + 4', '67.72']]]);
  // 방 면적표의 CSV에도 층과 용도가 함께 나간다(807차)
  roomsOf(h.app).saveCsv(listOf(h), { print() {} } as never);
  const sheet = new TextDecoder().decode(await bytesOf(h.files.at(-1)!.blob)).trim().split(/\r?\n/).map((l) => l.split(',').slice(0, 4).join(','));
  expect(sheet).toEqual(['\ufeff순번,층,용도,이름', '1,1층,전용,거실', '2,1층,전용,주방', '3,1층,공용,드레스룸', '4,2층,전용,', ',,,합계'].map((l) => l.replace('\ufeff', '')));
  expect(lines.find((l) => l[2] === '3-2')!.slice(4, 10)).toEqual(['네모', '0.60', '0.60', '0.60 × 0.60', '', '-0.36']);
});

it('자릿수를 줄이면 적은 수로 셈한 합과 잰 넓이의 차이를 말하고, 좌표로도 셈한다', async () => {
  await rooms(HOUSE.드레스룸);
  choose('길이의 끝자리', '1');
  choose('넓이의 끝자리', '3');
  expect([table().at(-1), $('.ab-list p').length]).toEqual(['1 | 드레스룸 소계 |  | 10.440', 0]);
  choose('셈하는 법', 'xy');
  // (6.0, 4.0)에서 (9.6, 7.0)까지: X에 다음 Y와 앞 Y의 차를 곱한 것의 합의 반
  expect(table().filter((l) => l.includes('÷'))).toEqual([' |  |  |  | 21.60 ÷ 2 |  | 10.800', ' |  |  |  | −0.72 ÷ 2 |  | −0.360']);
  expect(table()[0]).toMatch(/^1-1 \| 드레스룸 \| [69]\.[06] \| [47]\.0 \| /);
});

it('그림은 고른 도면층에 번호 · 나눈 선 · 적은 수의 치수로 들고, 도면을 고치면 달라진 방만 다시 그린다. 한 번에 되돌린다', async () => {
  await rooms(HOUSE.거실, HOUSE.주방);
  button('도면에 그리기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^방 2곳의 그림을 도면에 넣었습니다/));
  const list = drawn(h);
  expect([[...new Set(list.map((e) => e.layer))], list.filter((e) => e.type === 'LINE').length, list.filter((e) => e.type === 'DIMENSION').map((e) => (e as DimensionEntity).text).sort()]).toEqual([['면적산출-치수', '면적산출-번호', '면적산출-나눈 선'], 1, ['1.00', '2.00', '3.00', '4.00', '6.00', '6.00']]);
  expect($('.ab-list p').map((p) => p.textContent)).toEqual(['도면에 넣은 그림과 같음', '도면에 넣은 그림과 같음']);
  // 주방의 오른쪽 벽만 옮긴다: 거실의 그림은 그대로 두고 주방만 다시 그린다
  const [living, kitchen] = [of(h, 1), of(h, 2)];
  document.body.querySelector('.dialog-back')!.remove();
  const wall = h.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'LINE' && e.start.x === 6000 && e.end.y === 7000)!;
  await edit(h, [{ kind: 'modify', block: MODEL_SPACE, before: wall, after: { ...wall, start: { x: 6000, y: 0, z: 0 }, end: { x: 6000, y: 4000, z: 0 } } as Entity }, { kind: 'add', block: MODEL_SPACE, entity: { ...wall, handle: 'FF01', start: { x: 5800, y: 4000, z: 0 }, end: { x: 5800, y: 7000, z: 0 } } as Entity }]);
  // 창을 열지 않고 인쇄해도 안다(804차)
  expect((await lateThings(h.app, h.st)).map((t) => t.text)).toEqual(['도면과 다른 면적 산출 근거. AREABASIS로 맞춥니다.']);
  await h.app.run('AREABASIS');
  await vi.waitFor(() => expect($('.ab-notes .bad').map((p) => p.textContent)).toEqual(['도면에 넣은 그림과 달라진 방: 2번']));
  show(1);
  // 앞서 넣은 나눈 선은 벽이 아니다
  expect(table()).toEqual(['2-1 | 주방 | 2.80 × 1.00 | 2.80', '2-2 |  | 5.80 × 2.00 | 11.60', '2 | 주방 소계 |  | 14.40']);
  button('달라진 방만 다시 그리기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^방 1곳의 그림을/));
  expect([of(h, 1), of(h, 2).some((x) => kitchen.includes(x)), of(h, 2).length]).toEqual([living, false, 2]);
  h.st.session.undo();
  expect([of(h, 1), of(h, 2)]).toEqual([living, kitchen]);
});

it('표는 산출식과 합계를 담고, 용도가 바뀌면 그림과 함께 맞춘다', async () => {
  await rooms(HOUSE.거실, HOUSE.드레스룸);
  button('표 넣기').click();
  await vi.waitFor(() => expect(h.app.pendingInput).toBeTruthy());
  await press(h, { x: 0, y: -2000 });
  const cells = (): string[] => {
    const e = h.doc.blocks.get(MODEL_SPACE)!.entities.find((x) => x.type === 'ACAD_TABLE') as TableEntity;
    const { data } = readTable(e, h.doc)!;
    return Array.from({ length: data.rows }, (_, i) => data.cells.slice(i * data.cols, (i + 1) * data.cols).map((c) => c.text).join('|'));
  };
  expect(cells()).toEqual(['면적 산출 근거||||', '번호|이름|산출식|면적 (m²)|비고', '1-1|거실|6.00 × 4.00|24.00|', '1|거실 소계||24.00|', '2-1|드레스룸|3.60 × 3.00|10.80|', '2-2||− 0.60 × 0.60|−0.36|', '2|드레스룸 소계||10.44|', '|합계|1 + 2|34.44|']);
  await h.app.run('AREABASIS');
  set($<HTMLInputElement>('.ab-row input')[0]!, '전용');
  button('도면에 그리기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^방 2곳/));
  expect(cells().filter((l) => l.includes('합계'))).toEqual(['|전용 합계||24.00|', '|용도를 적지 않음 합계||10.44|', '|합계|1 + 2|34.44|']);
});

it('고른 닫힌 도형도 방처럼 나눈다: 안에 든 도형은 빼고, 닫히지 않은 것은 뺐다고 말한다. 선은 키보드로 긋고 옮기고 지운다', async () => {
  h = await open((d) => put(d, MODEL_SPACE, box(0, 0, 5000, 3000), box(1000, 1000, 500, 400), box(8000, 0, 2000, 2000)));
  const all = h.doc.blocks.get(MODEL_SPACE)!.entities;
  h.app.setSelection(all.map((e) => e.handle));
  await h.app.run('AREABASIS');
  expect([$('.ab-list .name').map((e) => e.textContent), table()]).toEqual([['1. 이름 없음14.80 m²', '2. 이름 없음4.00 m²'], ['1-1 |  | 5.00 × 3.00 | 15.00', '1-2 |  | − 0.50 × 0.40 | −0.20', '1 | 소계 |  | 14.80']]);
  const key = (e: Element, k: string, more: object = {}): boolean => e.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }));
  // 왼쪽 아래 귀에서 오른쪽 위 귀로
  button('선 긋기').click();
  const dots = $<SVGElement>('.dot');
  expect(dots.map((d) => d.getAttribute('aria-label'))).toEqual(['귀 1', '귀 2', '귀 3', '귀 4']);
  key(dots[0]!, 'Enter');
  key($<SVGElement>('.dot')[2]!, 'Enter');
  expect(table().slice(0, 2)).toEqual(['1-1 |  | 5.00 × 3.00 ÷ 2 | 7.50', '1-2 |  | 5.00 × 3.00 ÷ 2 | 7.50']);
  key($<SVGElement>('.hit')[0]!, 'Delete');
  expect(table()[0]).toBe('1-1 |  | 5.00 × 3.00 | 15.00');
  // 세로로 가른 선을 0.1 m 옮긴다
  button('선 긋기').click();
  const svg = root().querySelector('svg')!;
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 400 }) as DOMRect;
  const click = (x: number, y: number): boolean => svg.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));
  click(300, 60);
  click(303, 340);
  expect(table().slice(0, 2)).toEqual(['1-1 |  | 2.50 × 3.00 | 7.50', '1-2 |  | 2.50 × 3.00 | 7.50']);
  key($<SVGElement>('.hit')[0]!, 'ArrowRight');
  expect([table().slice(0, 2), document.activeElement?.getAttribute('class')]).toEqual([['1-1 |  | 2.60 × 3.00 | 7.80', '1-2 |  | 2.40 × 3.00 | 7.20'], 'hit']);
  // 다른 도형을 골라 그려도 앞서 넣은 그림은 남는다
  button('도면에 그리기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^방 2곳/));
  document.body.querySelector('.dialog-back')!.remove();
  h.app.setSelection([all[2]!.handle]);
  await h.app.run('AREABASIS');
  button('도면에 그리기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^방 1곳/));
  const keys = drawn(h).map((e) => e.xdata![0]!.items[1]!.value);
  expect([[...new Set(keys)].sort(), root().querySelector('.ab-notes')!.textContent]).toEqual([[`h:${all[0]!.handle}`, `h:${all[2]!.handle}`].sort(), '']);
  // 창을 닫았다 열어도 남는다
  h.app.setSelection(all.slice(0, 3).map((e) => e.handle));
  document.body.querySelector('.dialog-back')!.remove();
  await h.app.run('AREABASIS');
  expect(table()[0]).toBe('1-1 |  | 2.60 × 3.00 | 7.80');
  button('처음 나누기로').click();
  expect(table()[0]).toBe('1-1 |  | 5.00 × 3.00 | 15.00');
  expect(listOf(h).rooms).toHaveLength(0);
});

it('한 도면층의 닫힌 도형을 모두 낸다: 귀에 붙은 샤프트는 빼고, 겹친 둘은 까닭과 함께 셈하지 않는다. 도형을 고치거나 지우면 인쇄하기 전에 안다(821차)', async () => {
  // 오른쪽 변이 기운 사다리꼴과 왼쪽 위 귀의 샤프트
  const slope = { ...box(0, 0, 6000, 3000), verts: Float64Array.of(0, 0, 0, 6000, 0, 0, 5000, 3000, 0, 0, 3000, 0) } as Entity;
  h = await open((d) => put(d, MODEL_SPACE, slope, box(0, 2600, 500, 400), box(8000, 0, 2000, 2000), box(9500, 0, 2000, 2000)));
  h.app.setSelection([]);
  await h.app.run('AREABASIS', 'L 0');
  expect([$('.ab-list .name').map((e) => e.textContent), $('.ab-list .bad').map((e) => e.textContent), root().querySelector('.ab-total')!.textContent, $('.ab-notes p').map((e) => e.textContent)]).toEqual([['1. 이름 없음16.30 m²', '2. 이름 없음', '3. 이름 없음'], ['일부만 겹친 도형이 있어 셈하지 않음: 3번', '일부만 겹친 도형이 있어 셈하지 않음: 2번'], '합계 16.30 m²', ['셈하지 않은 도형: 2, 3번. 합계에 들지 않습니다.']]);
  // 대지: 한 층뿐이면 층의 이름 없이
  set(root().querySelector<HTMLInputElement>('input[aria-label="대지의 넓이(m²)"]')!, '1,00');
  expect(root().querySelector('[role=alert]')!.textContent).toMatch(/^대지의 넓이는 0보다 큰 수로/);
  set(root().querySelector<HTMLInputElement>('input[aria-label="대지의 넓이(m²)"]')!, '40');
  choose('건축 면적으로 볼 층', '=');
  expect($('.ab-site p').map((e) => e.textContent)).toEqual(['건축 면적 ÷ 대지: 16.30 ÷ 40 × 100 = 40.75 %', '연면적 ÷ 대지: 16.30 ÷ 40 × 100 = 40.75 %']);
  button('엑셀로 저장').click();
  await vi.waitFor(() => expect(h.files.map((f) => f.name)).toEqual(['t_면적산출근거.xlsx']));
  // jsdom의 Blob에는 바이트를 읽는 길이 없다: 압축하지 않은 통합 문서라 식이 글 그대로 있다
  expect(new TextDecoder().decode(await bytesOf(h.files[0]!.blob))).toContain('<f>ROUND(ROUND((SUMIF(C2:C5,"소계",G2:G5))/G7*100,9),2)</f><v>40.75</v>');
  choose('셈하는 법', 'tri');
  expect(table().map((l) => l.split(' | ')[2])).toEqual(['5.00 × 3.00 ÷ 2', '6.00 × 3.00 ÷ 2', '− 0.50 × 0.40 ÷ 2', '− 0.50 × 0.40 ÷ 2', '']);
  button('도면에 그리기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^방 1곳/));
  const dims = drawn(h).filter((e) => e.type === 'DIMENSION');
  // 세모의 높이만 점선이고 제 도면층에 있다
  expect([[...new Set(drawn(h).map((e) => e.layer))].sort(), [...new Set(dims.filter((e) => e.linetype === 'DASHED').map((e) => e.layer))], await lateThings(h.app, h.st)]).toEqual([['면적산출-나눈 선', '면적산출-높이', '면적산출-번호', '면적산출-치수'], ['면적산출-높이'], []]);
  document.body.querySelector('.dialog-back')!.remove();
  const [room, shaft] = h.doc.blocks.get(MODEL_SPACE)!.entities;
  const late = async (): Promise<string[]> => (await lateThings(h.app, h.st)).map((t) => t.text);
  await edit(h, [{ kind: 'modify', block: MODEL_SPACE, before: shaft!, after: { ...shaft!, verts: (box(0, 2600, 600, 400) as unknown as { verts: Float64Array }).verts } as Entity }]);
  expect(await late()).toEqual(['도면과 다른 면적 산출 근거. AREABASIS로 맞춥니다.']);
  h.st.session.undo();
  expect(await late()).toEqual([]);
  await edit(h, [{ kind: 'remove', block: MODEL_SPACE, entity: room!, index: 0 }]);
  expect(await late()).toHaveLength(1);
});

it('대지의 둘레를 도면에서 고르면 넓이를 받고, 고치면 따라 바뀌고, 셈하지 못하면 앞의 넓이로 둔다(822차)', async () => {
  // 방 4.00 × 3.00이 든 대지 10 × 8을 선 넷으로 그리고, 끝 하나가 0.4 mm 벌어졌다
  h = await open((d) => put(d, MODEL_SPACE, box(1000, 1000, 4000, 3000), line(0, 0, 10000, 0), line(10000, 0, 10000, 8000), line(10000, 8000, 0.4, 8000), line(0, 8000, 0, 0), box(0, 9000, 5000, 5000)));
  const all = [...h.doc.blocks.get(MODEL_SPACE)!.entities];
  const pick = async (list: string[]): Promise<void> => {
    Object.assign(h.app, { requestSelection: async () => list });
    button('도면에서 고르기').click();
    expect(document.querySelector('.ab')).toBeNull();
    await vi.waitFor(() => expect(document.querySelector('.ab')).not.toBeNull());
  };
  h.app.setSelection([all[0]!.handle]);
  await h.app.run('AREABASIS');
  const land = (): HTMLInputElement => root().querySelector('input[aria-label="대지의 넓이(m²)"]')!;
  const rate = (): string => $('.ab-site p').at(-1)!.textContent!;
  await pick(all.slice(1, 4).map((e) => e.handle));
  expect([land().value, root().querySelector('[role=alert]')!.textContent]).toEqual(['', '대지의 넓이를 받지 못했습니다: 둘레가 닫히지 않습니다. 두 끝이 8000 mm 떨어져 있습니다.']);
  await pick(all.slice(1, 5).map((e) => e.handle));
  expect([land().value, rate(), status()]).toEqual(['80.00', '연면적 ÷ 대지: 12.00 ÷ 80.00 × 100 = 15.00 %', '대지의 넓이를 도면의 둘레에서 받았습니다: 80.00 m²']);
  // 넓이의 자릿수를 따른다. 벌어진 0.4 mm만큼 기운 세모 0.0016 m²가 드러난다
  choose('넓이의 끝자리', '3');
  expect(land().value).toBe('79.998');
  document.body.querySelector('.dialog-back')!.remove();
  // 위의 변을 1 m 올리려고 옆의 변까지 고치면 90 m²이고, 한 변만 지우면 앞의 넓이로 둔다
  const moved = [line(10000, 0, 10000, 9000), line(10000, 9000, 0, 9000), line(0, 9000, 0, 0)];
  await edit(h, all.slice(2, 5).map((e, i) => ({ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...moved[i], handle: e.handle } as Entity })));
  h.app.setSelection([all[0]!.handle]);
  await h.app.run('AREABASIS');
  expect([land().value, rate(), root().querySelector('.ab-notes')!.textContent]).toEqual(['90.000', '연면적 ÷ 대지: 12.000 ÷ 90.000 × 100 = 13.33 %', '']);
  document.body.querySelector('.dialog-back')!.remove();
  await edit(h, [{ kind: 'remove', block: MODEL_SPACE, entity: all[1]!, index: 1 }]);
  h.app.setSelection([all[0]!.handle]);
  await h.app.run('AREABASIS');
  expect([land().value, $('.ab-notes p').map((p) => p.textContent)]).toEqual(['90.000', ['대지로 고른 둘레를 지금 셈하지 못해 앞의 넓이로 두었습니다: 둘레가 아닌 것이 섞여 있거나 지워졌습니다.']]);
  // 닫힌 도형을 고르면 근거를 낼 도형에서 뺀다. 수를 넣으면 넣은 수다
  document.body.querySelector('.dialog-back')!.remove();
  const site = all.at(-1)!.handle;
  h.app.setSelection([all[0]!.handle, site]);
  await h.app.run('AREABASIS');
  expect($('.ab-list .name')).toHaveLength(2);
  await pick([site]);
  expect([$('.ab-list .name').length, land().value, $('.ab-notes p').map((p) => p.textContent)]).toEqual([1, '25.000', ['대지로 고른 둘레는 셈에서 뺐습니다.']]);
  set(land(), '50');
  expect([land().value, rate()]).toEqual(['50', '연면적 ÷ 대지: 12.000 ÷ 50 × 100 = 24.00 %']);
});
