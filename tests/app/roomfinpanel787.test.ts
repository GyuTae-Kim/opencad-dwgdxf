// @vitest-environment jsdom
/**
 * 787차: 방 면적표 판의 「마감 물량」 — 높이를 넣으면 줄 · 합계 · 표 · CSV에 걸레받이와 벽면적이 들고, 간직한 목록이 새 판을 따라갈 때 높이도 따라간다.
 * 답은 777차의 평면도(roomplan.ts)에서 손으로 셈했다: 거실 둘레 20000, 현관 둘레의 벽 11100과 문 900
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TableEntity } from '../../src/core/model';
import { readTable } from '../../src/edit/table/read';
import { readHeight } from '../../src/app/roomfin-ui';
import { keptLists } from '../../src/app/roomkeep';
import { settle } from '../polish/real-app';
import { type Cell, HOUSE as ROOMS, desk, draw, reopen } from './roomdesk';
import { HOUSE, type Home, bytesOf, drawHouse, listOf, open, panel, press, run, start } from './roomplan';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

const $ = <T extends HTMLElement = HTMLElement>(q: string): T[] => [...panel().querySelectorAll<T>(q)];
const put = (el: HTMLInputElement, v: string): void => {
  el.value = v;
  el.dispatchEvent(new Event('change'));
};

describe('판', () => {
  let h: Home;
  beforeEach(async () => {
    h = await open(drawHouse);
    await start(h);
    for (const r of [HOUSE.거실, HOUSE.현관]) await press(h, r.at);
    h.app.cancel();
    await settle();
  });
  afterEach(() => document.body.replaceChildren());
  const flip = async (): Promise<void> => {
    $('.fin-on')[0]!.click();
    await h.rooms.fresh(listOf(h));
  };
  const high = (i: number): HTMLInputElement => $<HTMLInputElement>('.rm-highs input')[i]!;
  const lines = (): string[] => $('.rm-row .fin').map((e) => (e.hidden ? '' : e.firstElementChild!.textContent!));

  it('처음에는 접혀 있고, 펴서 높이를 넣으면 줄과 합계에 든다. 방만의 높이가 먼저다', async () => {
    expect([$('.rm-fin')[0]!.hidden, lines(), $('.rm-sum')[0]!.textContent!.includes('걸레받이')]).toEqual([true, ['', ''], false]);
    // 고른 줄은 둘째: 첫 칸으로 간 뒤에 다시 재며 그 줄로 굴러가면 높이 칸이 가려진다
    const roll = vi.fn();
    high(0).addEventListener('focus', () => ($('.rm-row')[1]!.scrollIntoView = roll));
    await flip();
    expect([document.activeElement === high(0), roll.mock.calls.length, listOf(h).sel === listOf(h).rooms[1]!.id, lines()]).toEqual([true, 0, true, ['걸레받이 20.00 m · 벽면적을 내려면 넣을 높이: 천장 높이', '걸레받이 11.10 m · 벽면적을 내려면 넣을 높이: 천장 높이, 문 높이 · 문 1곳(0.90 m)을 뺌']]);
    put(high(0), '2400');
    // 문이 있는 방은 문 높이도 있어야 한다
    expect($('.rm-sum')[0]!.textContent).toContain('걸레받이 31.10 m · 벽면적 48.00 m² (높이를 넣은 방 1곳)');
    put(high(1), '2100');
    expect(lines()).toEqual(['걸레받이 20.00 m · 벽면적 48.00 m²', '걸레받이 11.10 m · 벽면적 26.91 m² · 문 1곳(0.90 m)을 뺌']);
    const own = $<HTMLInputElement>('.rm-row .fin input');
    expect([own[1]!.placeholder, own[1]!.getAttribute('aria-label')]).toEqual(['2400', '2번 방의 천장 높이']);
    put(own[1]!, '3000');
    // 12000 × 3000 - 900 × 2100
    expect([lines()[1], $('.rm-sum')[0]!.textContent!.includes('벽면적 82.11 m²')]).toEqual(['걸레받이 11.10 m · 벽면적 34.11 m² · 문 1곳(0.90 m)을 뺌', true]);
    // 읽지 못한 값은 전 값을 두고 까닭을 말한다
    put(high(0), '높이');
    expect([listOf(h).finish.tall, high(0).getAttribute('aria-invalid'), $('.rm-fin .rm-bad')[0]!.textContent]).toEqual([2400, 'true', '0보다 큰 값을 입력하십시오.']);
    put(high(0), '');
    expect([listOf(h).finish.tall, lines()[0], $('.rm-fin .rm-bad')[0]!.textContent]).toEqual([null, '걸레받이 20.00 m · 벽면적을 내려면 넣을 높이: 천장 높이', '']);
    // 접으면 칸과 줄에서 사라지고 넣은 값은 남는다
    await flip();
    expect([lines(), $('.rm-fin')[0]!.hidden, listOf(h).finish.door]).toEqual([['', ''], true, 2100]);
  });
  it('켠 동안만 표와 CSV에 들고, 넣은 높이는 넣은 값이라고 적는다', async () => {
    const cells = (): string[][] => {
      const { data } = readTable(h.doc.entityIndex.get(listOf(h).table!.handle) as TableEntity, h.doc)!;
      return Array.from({ length: data.rows }, (_, i) => data.cells.slice(i * data.cols, (i + 1) * data.cols).map((c) => c.text));
    };
    await start(h, 'T');
    await press(h, { x: 0, y: -2000 });
    const plain = cells()[1];
    await flip();
    h.rooms.setFinish(listOf(h), { tall: 2400, door: 2100 });
    expect(h.rooms.outdated(listOf(h)).table).toBe(true);
    await run(h, 'ROOMAREAS', 'S');
    expect([plain, ...cells().slice(1)]).toEqual([
      ['순번', '이름', '면적 (m²)', '면적 (평)', '둘레 (m)'],
      ['순번', '이름', '면적 (m²)', '면적 (평)', '둘레 (m)', '걸레받이 (m)', '천장 높이 (넣은 값, m)', '벽면적 (m²)', '비고'],
      ['1', '거실', '24.00', '7.26', '20.00', '20.00', '2.40', '48.00', ''],
      ['2', '현관', '9.64', '2.91', '13.41', '11.10', '2.40', '26.91', '문 폭: 0.90 m'],
      ['', '합계', '33.64', '10.17', '33.41', '31.10', '', '74.91', '넣은 값: 문 높이 2.10 m'],
    ]);
    await run(h, 'ROOMAREAS', 'C');
    const [head, first, second, last] = new TextDecoder().decode(await bytesOf(h.files[0]!.blob)).split('\r\n').map((s) => s.split(',').slice(7).join());
    expect([head, first, second, last]).toEqual([
      '걸레받이 (mm),걸레받이 (m),문 폭 (개수),문 폭 (mm),트인 데 폭 (개수),트인 데 폭 (mm),창 폭 (개수),창 폭 (mm),모르는 자리 폭(빼지 않음) (개수),모르는 자리 폭(빼지 않음) (mm),"천장 높이 (넣은 값, mm)","문 높이 (넣은 값, mm)","창 높이 (넣은 값, mm)",벽면적 (mm²),벽면적 (m²),넣지 않은 안쪽 도형',
      '20000,20,0,0,0,0,0,0,0,0,2400,2100,,48000000,48,0',
      '11100,11.1,1,900,0,0,0,0,0,0,2400,2100,,26910000,26.91,0',
      '31100,31.1,1,900,0,0,0,0,0,0,,2100,,74910000,74.91,0',
    ]);
  });
});

it('간직한 목록이 크기가 바뀐 새 판을 따라갈 때 넣은 높이도 그만큼 바뀐다', async () => {
  const cells: readonly Cell[] = ROOMS;
  const { rooms, l } = desk(draw(cells), '평면도.dwg');
  for (const [, x, y] of cells) {
    const p = { x: x! + 200, y: y! + 700 };
    rooms.add(l, { space: l.space, vp: '', p, px: 20, view: [p.x - 9000, p.y - 7000, p.x + 9000, p.y + 7000], to: (q: unknown) => q } as never);
  }
  l.finish = { on: true, tall: 2400, door: 2100, window: null };
  l.rooms[1]!.tall = 2700;
  l.key = '';
  await rooms.fresh(l);
  rooms.keep(l);
  expect(keptLists()[0]!.finish).toEqual({ on: true, tall: 2400, door: 2100, window: null });
  const now = await reopen(draw(cells, { s: 0.001 }), { s: 0.001, units: 6 });
  const wall = now.l.rooms.map((r) => Number(now.rooms.quantity(now.l, r)!.wall!.toFixed(6)));
  // 거실 20 m × 2.4, 침실 16 m × 2.7, 주방 16 m, 욕실 10 m, 드레스룸 12 m
  expect([now.l.finish, now.l.rooms.map((r) => r.tall), wall]).toEqual([{ on: true, tall: 2.4, door: 2.1, window: null }, [null, 2.7, null, null, null], [48, 43.2, 38.4, 24, 28.8]]);
});

it('높이는 소수 · 전각 숫자 · 피트와 인치로 넣을 수 있다', () => {
  expect(['2400', ' 2.4 ', '２４００', `8'-0"`, `7'6"`, '', '0', '-5', '1e999', '2,4', 'abc'].map(readHeight)).toEqual([2400, 2.4, 2400, 96, 90, null, undefined, undefined, undefined, undefined, undefined]);
});
