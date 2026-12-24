// @vitest-environment jsdom
/**
 * 781차: 통째로 돌아간 새 판에서 앞 목록의 방을 따라가는 규칙(roomturn.ts). 답은 칸으로 지은 평면도의 치수에서 바로 내고, 새 판은 시험이 손수 돌려 그린다(roomdesk.ts).
 * 판에 적히는 글까지 이은 시험은 roompast779.test.ts
 */
import { describe, expect, it } from 'vitest';
import { ROOMS_KEY } from '../../src/app/roomkeep';
import { type Cell, HOUSE, type Way, box, go, how, measure, next, same, ward } from './roomdesk';

describe('통째로 돌아간 새 판', () => {
  const WAYS: Record<string, Way> = {
    '반시계로 90°': { deg: 90 },
    '시계로 90° 돌리고 옮김': { deg: -90, x: 81000, y: -33000 },
    '180° 돌리고 옮김, 이름은 바로 세움': { deg: 180, x: 512345.678, y: 1234.567, up: true },
    '진북에 맞춰 12.37° 기울이고 이름은 바로 세움': { deg: 12.37, x: 512345.678, y: 190000, up: true },
    '1.5°만 기울임': { deg: 1.5 },
    '시계로 33.3° 돌리고 미터로 바꿈': { deg: -33.3, s: 0.001, units: 6, x: 400 },
    '반시계로 90° 돌리고 인치로 바꿈': { deg: 90, s: 1 / 25.4, units: 1, x: 1234.5 },
  };
  for (const [what, way] of Object.entries(WAYS))
    it(`${what}: 묻지 않고 돌려 견줘 방 다섯이 모두 제 값과 같다`, async () => {
      await measure(HOUSE);
      const s = await next(HOUSE, way);
      expect([how(s), s.rows]).toEqual([[way.deg, null, null], same(HOUSE, box)]);
      // 90°의 배수는 셈의 끝자리까지 꼭 맞는 각이다
      if (way.deg! % 90 === 0) expect(s.found.to.r).toBe(way.deg);
    });

  it('새로 적은 다른 이름이 골라져도, 앞 이름이 그 방에 있으면 그대로인 방으로 센다', async () => {
    const cells = HOUSE.slice(0, 2);
    await measure(cells);
    // 방의 가운데에 더 가까운 이름이 새로 적혔다
    const s = await next([...cells, ['응접실 겸 식당', 1000, 1000, 1000, 1000, 1000, 1000]], { deg: 90 });
    expect(how(s)).toEqual([90, null, null]);
  });

  it('이름이 없어도 도면의 범위가 90° 돌아 맞으면 따라간다. 네모가 아닌 방도 제 모양으로 견준다', async () => {
    // ㄴ자 방 24 + 6 = 30 m²와 그 품에 든 방
    const cells: Cell[] = [['', 0, 0, 8000, 0, 8000, 3000, 3000, 3000, 3000, 5000, 0, 5000], ['', 3000, 3000, 8000, 5000], ['', 0, 5000, 3500, 9000], ['', 3500, 5000, 8000, 9000]];
    await measure(cells);
    const s = await next(cells, { deg: 90, x: 1234 });
    expect([how(s), s.rows]).toEqual([[90, null, null], ['|same|30.0000|30.0000', '|same|10.0000|10.0000', '|same|14.0000|14.0000', '|same|18.0000|18.0000']]);
  });

  it('기울인 방도 앞 도면의 축으로 돌려 놓고 견준다: 벽을 옮긴 두 방만 달라졌고, 넓이가 같아도 비킨 방은 같다고 하지 않는다', async () => {
    await measure(HOUSE);
    // 욕실을 1 m 왼쪽으로: 넓이와 둘레는 그대로고 주방은 좁아지고 드레스룸은 넓어진다
    const moved = HOUSE.map((c): Cell => (c[0] === '주방' ? ['주방', 0, 4000, 4000, 7000] : c[0] === '욕실' ? ['욕실', 4000, 4000, 6000, 7000] : c[0] === '드레스룸' ? ['드레스룸', 6000, 4000, 10000, 7000] : c));
    const s = await next([...moved, ['현관', 10000, 0, 12000, 4000]], { deg: 27, x: -9000 });
    // 다섯 가운데 둘만 그대로면 돌린 것인지 확실하지 않다
    expect(how(s)[0]).toBeNull();
    const t = await next(HOUSE.map((c): Cell => (c[0] === '주방' ? ['주방', 0, 4000, 4500, 7000] : c[0] === '욕실' ? ['욕실', 4500, 4000, 7000, 7000] : c)), { deg: 27, x: -9000 });
    expect([how(t), t.rows]).toEqual([[27, null, null], ['거실|same|24.0000|24.0000', '침실|same|16.0000|16.0000', '주방|changed|15.0000|13.5000', '욕실|changed|6.0000|7.5000', '드레스룸|same|9.0000|9.0000']]);
  });

  it('돌려 견준 목록을 간직했다가 다시 열어도 같은 각으로 견준 값이다', async () => {
    await measure(HOUSE);
    await next(HOUSE, { deg: 90 }, true);
    const kept = localStorage.getItem(ROOMS_KEY)!;
    const again = await next(HOUSE, { deg: 90 }, true);
    expect([again.found.rec.past?.to.r, again.found.to.r, again.l.past?.to.r, again.rows, localStorage.getItem(ROOMS_KEY) === kept]).toEqual([90, undefined, 90, same(HOUSE, box), true]);
  });
});

describe('어느 각인지 알 수 없는 새 판', () => {
  for (const deg of [90, 17])
    it(`같은 병실이 마주 놓인 평면을 ${deg}° 돌리고 이름을 바로 세웠으면 두 각이 똑같이 맞아 따라가지 않고 그렇다고 말한다. 이름도 함께 돌았으면 그 각이다`, async () => {
      await measure(ward(4));
      const s = await next(ward(4), { deg, up: true });
      expect([how(s), s.rows.filter((r) => r.includes('|same|'))]).toEqual([[null, 'name', 'vague'], []]);
      const t = await next(ward(4), { deg });
      expect([how(t), t.rows, t.l.rooms.every((r, i) => r.inside(go({ deg })({ x: ward(4)[i]![1]! + 2000, y: ward(4)[i]![2]! + 3000 })))]).toEqual([[deg, null, null], same(ward(4), box), true]);
    });
  it('바둑판처럼 놓인 같은 방에서 이름이 구석에 적혀, 더 돌린 각으로는 이름의 자리가 맞지 않아도 두 각이 맞는 것을 안다', async () => {
    const grid = Array.from({ length: 12 }, (_, k): Cell => ((i, j) => ['객실', i * 4000, j * 5000, i * 4000 + 4000, j * 5000 + 5000])(k % 4, Math.floor(k / 4)));
    await measure(grid);
    expect(how(await next(grid, { deg: 17, up: true }))).toEqual([null, 'name', 'vague']);
    expect(how(await next(grid, { deg: 17 }))).toEqual([17, null, null]);
  });
  it('이름 하나가 다르면 빠짐없이 맞는 각이 하나라 따라간다. 그 한 방의 이름까지 바뀌었으면 다시 알 수 없다', async () => {
    const cells = ward(4, (i, up) => (i === 0 && up ? '간호사실' : '병실'));
    await measure(cells);
    const s = await next(cells, { deg: 90, up: true });
    expect([how(s), new Set(s.rows.map((r) => r.split('|')[1]))]).toEqual([[90, null, null], new Set(['same'])]);
    const t = await next(ward(4, (i, up) => (i === 1 && !up ? '상담실' : '병실')), { deg: 90, up: true });
    expect(how(t)).toEqual([null, 'name', 'vague']);
  });
  it('똑같은 방 둘뿐이면 돌린 각을 정하지 않는다. 방 하나도 그렇다', async () => {
    const two: Cell[] = [['객실', 0, 0, 4000, 6000], ['객실', 4000, 0, 8000, 6000]];
    await measure(two);
    expect(how(await next(two, { deg: 90, up: true }))).toEqual([null, 'twin', 'vague']);
    localStorage.clear();
    await measure([HOUSE[0]!]);
    expect(how(await next([HOUSE[0]!], { deg: 90 }))).toEqual([null, 'part', null]);
  });
  it('크기가 다른 방 둘은 둘 다 맞으면 따라간다', async () => {
    await measure(HOUSE.slice(0, 2));
    const s = await next(HOUSE.slice(0, 2), { deg: -90 });
    expect([how(s), s.rows]).toEqual([[-90, null, null], same(HOUSE.slice(0, 2), box)]);
  });
});

describe('돌아간 판이 아닌 것', () => {
  it('거울로 뒤집힌 판은 돌리지 않은 것도 돌린 것도 따라가지 않고, 뒤집혔다고 말한다', async () => {
    await measure(HOUSE);
    const seen = [];
    for (const deg of [0, 90, 20]) seen.push(how(await next(HOUSE, { deg, flip: true })));
    expect(seen).toEqual([[null, 'name', 'flip'], [null, 'name', 'flip'], [null, 'name', 'flip']]);
  });
  it('한 줄로 놓인 방 셋만 180° 돌린 것처럼 맞고 아래 줄이 어긋나면 돌린 판이 아니다. 방이 모두 한 줄이면 뒤집은 것과 돌린 것이 같다', async () => {
    const row: Cell[] = [['거실', 0, 0, 6000, 4000], ['침실', 6000, 0, 9000, 4000], ['주방', 9000, 0, 14000, 4000]];
    await measure([...row, ['현관', 0, -3000, 4000, 0]]);
    expect(how(await next([...row, ['현관', 0, -3000, 4000, 0]], { flip: true }))).toEqual([null, 'name', 'flip']);
    localStorage.clear();
    await measure(row);
    const s = await next(row, { flip: true });
    expect([how(s), s.rows]).toEqual([[180, null, null], same(row, box)]);
  });
  it('그대로인 방 셋이 한 줄뿐이면 이름 글까지 함께 돌았을 때만 따라간다', async () => {
    const plan = (x: number): Cell[] => [['거실', 0, 0, 6000, 4000], ['침실', 6000, 0, 9000, 4000], ['주방', 9000, 0, 14000, 4000], ['현관', 0, -3000, x, 0], ['창고', x, -3000, 9000, 0]];
    await measure(plan(4000));
    const s = await next(plan(4600), { deg: 90 });
    expect([how(s), s.rows.map((r) => r.split('|')[1])]).toEqual([[90, null, null], ['same', 'same', 'same', 'changed', 'changed']]);
    expect(how(await next(plan(4600), { deg: 90, up: true }))).toEqual([null, 'name', null]);
  });
  it('방의 크기와 이름이 모두 다른 도면은 전처럼 이름만 맞는다고 묻고 다른 말을 하지 않는다', async () => {
    await measure(HOUSE);
    const s = await next([['회의실', 0, 0, 4300, 3400], ['창고', 4300, 0, 10000, 3400], ['탕비실', 0, 3400, 5000, 7000], ['복도', 5000, 3400, 10000, 7000]], {});
    expect(how(s)).toEqual([null, 'name', null]);
  });
  it('돌리지 않은 판에서 이름 글만 여기저기 비켜 적혔으면 전처럼 묻는다: 조금 돈 판이라고 하지 않는다', async () => {
    await measure(HOUSE);
    const nudge = [[900, 0], [0, 900], [1500, 1100], [0, 1500], [1200, 300]];
    const s = await next(HOUSE.flatMap(([name, a, b, c, d], i): Cell[] => [['', a!, b!, c!, d!], [name, a! + nudge[i]![0]!, b! + nudge[i]![1]!, a! + nudge[i]![0]!, b! + nudge[i]![1]!]]), {});
    expect(how(s)).toEqual([null, 'name', null]);
  });
  it('이름 글은 거울로 뒤집은 자리에 있어도 방의 크기가 다르면 뒤집혔다고 하지 않는다', async () => {
    await measure(HOUSE);
    expect(how(await next(HOUSE.map(([name, a, b, c, d]): Cell => [name, a!, b!, c! - 700, d!]), { flip: true }))).toEqual([null, 'name', null]);
  });
  it('구석의 방이 바뀌어 그 이름이 비켜났어도 나머지 이름으로 각을 찾는다', async () => {
    await measure(HOUSE);
    // 드레스룸과 거실의 이름이 벽을 따라 옮겨졌다
    const s = await next(HOUSE.map((c): Cell => (c[0] === '드레스룸' ? ['드레스룸', 8800, 5500, 12000, 7000] : c[0] === '거실' ? ['거실', 2500, 2000, 6000, 4000] : c)), { deg: -90 });
    expect([how(s), s.rows.filter((r) => r.includes('|same|')).map((r) => r.split('|')[0])]).toEqual([[-90, null, null], ['침실', '주방', '욕실']]);
  });
  it('돌린 자리에 맞는 방이 셋이어도 방의 절반이 안 되면 따라가지 않는다', async () => {
    const more = (w: number): Cell[] => [...HOUSE.slice(0, 3), ...['가', '나', '다', '라'].map((n, i): Cell => [n, i * 3000, 9000, i * 3000 + 3000 - w, 12000])];
    await measure(more(0));
    expect(how(await next(more(400), { deg: 90 }))).toEqual([null, 'name', null]);
  });
  it('한 동은 그대로이고 옆 동만 돌려 놓은 배치는 동마다 따라간다: 그대로인 동까지 돌려 견주지 않는다(782차)', async () => {
    const wing: Cell[] = [['가', 40000, 0, 43000, 4000], ['나', 43000, 0, 47000, 4000], ['다', 40000, 4000, 45000, 7000], ['라', 45000, 4000, 47000, 7000]];
    await measure([...HOUSE.slice(0, 3), ...wing]);
    const s = await next(HOUSE.slice(0, 3), {}, false, [wing, { deg: 90, x: 50000, y: -20000 }]);
    expect([how(s), s.rows, s.l.past!.parts!.map((q) => [q.to.r, q.uids.length])]).toEqual([[90, null, null], same([...HOUSE.slice(0, 3), ...wing], box), [[undefined, 3]]]);
  });
  it('돌리지 않은 판에서 방의 절반이 그대로면 돌아갔는지 보지 않는다', async () => {
    await measure(ward(4));
    // 병실 하나가 넓어지고 하나가 좁아졌다
    const s = await next(ward(4).map((c): Cell => (c[1] === 0 ? [c[0], 0, c[2]!, 4500, c[4]!] : c[1] === 4000 ? [c[0], 4500, c[2]!, 8000, c[4]!] : c)), {});
    expect([how(s), s.rows.map((r) => r.split('|')[1])]).toEqual([[null, null, null], ['changed', 'changed', 'changed', 'changed', 'same', 'same', 'same', 'same']]);
    // 제자리와 옮긴 자리의 어림을 재는 40번뿐이다
    expect(s.looks).toBeLessThanOrEqual(40);
  });
});

it('방이 네 배가 되어도 각을 찾느라 재는 방은 늘지 않는다', async () => {
  const many = (n: number): Cell[] => Array.from({ length: n * n }, (_, k): Cell => ((i, j) => [`${k + 100}호 회의`, i * 4000, j * 5000, i * 4000 + 4000, j * 5000 + 5000])(k % n, Math.floor(k / n)));
  const looks: number[] = [];
  for (const n of [4, 8]) {
    localStorage.clear();
    await measure(many(n));
    const s = await next(many(n), { deg: 90 });
    expect(how(s)).toEqual([90, null, null]);
    looks.push(s.looks);
  }
  expect(looks[1]!).toBeLessThanOrEqual(looks[0]! * 1.2);
});
