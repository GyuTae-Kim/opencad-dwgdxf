// @vitest-environment jsdom
/**
 * 782차: 도면 틀과 표제란은 그대로 두고 안의 평면만 돌리거나 옮긴 새 판, 여러 평면이 저마다 움직인 새 판(roomparts.ts). 답은 칸으로 지은 평면도의 치수에서 바로 내고,
 * 새 판은 시험이 손수 돌리고 옮겨 그린다(roomdesk.ts)
 */
import { describe, expect, it } from 'vitest';
import { wayTexts } from '../../src/app/roompanel';
import { type Cell, HOUSE, type Next, type Way, box, draw, how, measure, next, reopen, same, ward } from './roomdesk';

/** 도면 틀과 표제란의 칸: 새 판에서도 제자리다 */
const FRAME: Cell[] = [['', -30000, -30000, 90000, 60000], ['도면명', 80000, -30000, 90000, -28000]];
type Placed = readonly [readonly Cell[], Way?];
const sheet = (...plans: Placed[]) => plans.reduce((doc, [cells, way]) => draw(cells, way, doc), draw(FRAME));
const bare = (cells: readonly Cell[]): Cell[] => cells.map(([, ...at]): Cell => ['', ...at]);
const shift = (cells: readonly Cell[], x: number, y = 0): Cell[] => cells.map(([name, a, b, c, d]): Cell => [name, a! + x, b! + y, c! + x, d! + y]);
const verdicts = ({ rows }: Next): string => rows.map((r) => r.split('|')[1]).join(' ');
/** 옆에 놓인 2층: 이름도 크기도 1층과 다르다 */
const UPPER: Cell[] = [['회의실', 20000, 0, 25500, 4400], ['복도', 25500, 0, 27200, 4400], ['창고', 20000, 4400, 23100, 7500], ['팬트리', 23100, 4400, 27200, 7500]];
const THIRD: Cell[] = [['서재', 40000, 0, 43300, 5200], ['온실', 43300, 0, 48000, 5200], ['차고', 40000, 5200, 48000, 9100]];

describe('도면 틀은 그대로이고 평면만 움직인 새 판', () => {
  it('이름 글이 없어도 틀 안에서 돌린 평면을 따라가고, 기울인 평면도 그렇다', async () => {
    await measure(bare(HOUSE), sheet([bare(HOUSE)]));
    for (const way of [{ deg: 90, x: 30000, y: 4000 }, { deg: 180, x: 12000, y: 9000 }, { deg: 17.3, x: 5000 }] satisfies Way[]) {
      const s = await reopen(sheet([bare(HOUSE), way]));
      expect([how(s), s.rows]).toEqual([[way.deg, null, null], same(bare(HOUSE), box)]);
    }
  });
  it('돌지 않고 옮겨지기만 한 평면은 같은 평면인 다른 층일 수 있어 묻고, 쓴다고 하면 따라간다', async () => {
    await measure(bare(HOUSE), sheet([bare(HOUSE)]));
    const s = await reopen(sheet([bare(HOUSE), { x: 21000, y: -7000 }]));
    expect([how(s), s.rows, s.rooms.fit(s.l)]).toEqual([[null, 'part', null], same(bare(HOUSE), box), 'moved']);
  });
});

describe('평면이 저마다 움직인 새 판', () => {
  const ALL = [...HOUSE, ...UPPER, ...THIRD];
  it('1층은 그대로이고 2층은 돌고 3층은 옮겨졌으면 묻지 않고 층마다 따라가고, 몇 번 줄을 어떻게 견줬는지 말한다', async () => {
    await measure(ALL, sheet([ALL]));
    const s = await reopen(sheet([HOUSE], [UPPER, { deg: -90, x: 20000, y: 40000 }], [THIRD, { x: -1500, y: 24000 }]));
    expect([how(s), s.rows]).toEqual([[null, null, null], same(ALL, box)]);
    expect(wayTexts(s.rooms, s.l)).toEqual(['1–5번은 제자리에서 견줬습니다.', '6–9번은 시계 방향으로 90° 돌려 견줬습니다.', '10–12번은 옮겨진 자리에서 견줬습니다.']);
    expect(s.rooms.pastRows(s.l).map((r) => r.note)).toEqual([...HOUSE.map(() => ''), ...UPPER.map(() => '시계 방향으로 90° 돌려 견줌'), ...THIRD.map(() => '옮겨진 자리에서 견줌')]);
    // 모두 같아도 제자리의 값과 같다고 하지는 않는다
    expect([s.l.sames, s.rooms.fit(s.l)]).toEqual([null, null]);
  });
  it('이름 글이 없는 층들도, 어느 층도 방의 절반이 안 되어도 따라간다', async () => {
    const plans = [HOUSE, UPPER, THIRD].map(bare);
    await measure(plans.flat(), sheet([plans.flat()]));
    const s = await reopen(sheet([plans[0]!, { deg: 90, x: 7000 }], [plans[1]!, { deg: 12.37, y: 15000 }], [plans[2]!, { x: 9000, y: 3000 }]));
    expect([s.found.why, verdicts(s), wayTexts(s.rooms, s.l).length]).toEqual([null, plans.flat().map(() => 'same').join(' '), 3]);
  });
  it('움직인 층에서 벽이 바뀐 방은 그 층의 자리에서 견줘 달라졌다고 한다', async () => {
    await measure([...HOUSE, ...UPPER], sheet([[...HOUSE, ...UPPER]]));
    const next = UPPER.map((c): Cell => (c[0] === '창고' ? ['창고', 20000, 4400, 23100, 7100] : c));
    const s = await reopen(sheet([HOUSE], [next, { deg: 90, x: 60000 }]));
    expect(s.rows.slice(5)).toEqual(['회의실|same|24.2000|24.2000', '복도|same|7.4800|7.4800', '창고|changed|9.6100|8.3700', '팬트리|same|12.7100|12.7100']);
  });
  it('방이 둘뿐인 층은 크기가 다른 둘이 모두 맞을 때만, 하나뿐인 층은 따라가지 않는다', async () => {
    for (const [n, want] of [[2, 'same same'], [1, 'other']] as const) {
      localStorage.clear();
      const some = UPPER.slice(0, n);
      await measure([...HOUSE, ...some], sheet([[...HOUSE, ...some]]));
      expect(verdicts(await reopen(sheet([HOUSE], [some, { deg: 90, x: 60000 }])))).toBe(`${HOUSE.map(() => 'same').join(' ')} ${want}`);
    }
  });
  it('움직인 층에서 맞는 방이 셋이 안 되거나, 셋이어도 그 사이의 방이 거의 다 바뀌었거나, 똑같은 방 둘뿐이면 따라가지 않는다', async () => {
    // 3 × 3칸: 칸마다 크기가 다르다. keep의 방만 그대로이고 나머지는 좁아진다
    const [xs, ys] = [[20000, 23000, 26400, 30300], [0, 4100, 8700, 13900]];
    const grid = Array.from({ length: 9 }, (_, k): Cell => ((i, j) => [`${k + 1}호실`, xs[i]!, ys[j]!, xs[i + 1]!, ys[j + 1]!])(k % 3, Math.floor(k / 3)));
    const less = (cells: readonly Cell[], keep: readonly number[]): Cell[] => cells.map(([name, a, b, c, d], i): Cell => (keep.includes(i) ? [name, a!, b!, c!, d!] : [name, a!, b!, c! - 400, d! - 300]));
    const twins: Cell[] = [['객실', 20000, 0, 24000, 5000], ['객실', 24000, 0, 28000, 5000]];
    for (const [plan, next] of [[THIRD, less(THIRD, [0, 2])], [grid, less(grid, [0, 2, 6])], [twins, twins]] as const) {
      localStorage.clear();
      await measure([...HOUSE, ...plan], sheet([[...HOUSE, ...plan]]));
      const s = await reopen(sheet([HOUSE], [next, { deg: 90, x: 60000 }]));
      expect([verdicts(s).split(' ').slice(0, 5).join(' '), verdicts(s).split(' ').slice(5).includes('same'), s.l.past!.parts]).toEqual(['same same same same same', false, undefined]);
    }
    // 아홉 가운데 다섯이 그대로면 따라간다
    localStorage.clear();
    await measure([...HOUSE, ...grid], sheet([[...HOUSE, ...grid]]));
    expect(verdicts(await reopen(sheet([HOUSE], [less(grid, [0, 2, 4, 6, 7]), { deg: 90, x: 60000 }])))).toBe('same same same same same same changed same changed same changed same same changed');
  });
  it('나눠 따라간 목록을 다시 열어도 층마다 같은 자리에서 견준 값이다', async () => {
    await measure([...HOUSE, ...UPPER], sheet([[...HOUSE, ...UPPER]]));
    const plans: Placed[] = [[HOUSE], [UPPER, { deg: 12.37, x: 8000, y: 9000, grain: 0.01 }]];
    const s = await reopen(sheet(...plans), {}, true);
    const again = await reopen(sheet(...plans), {}, true);
    expect([again.rows, again.found.rec.past!.parts, wayTexts(again.rooms, again.l)]).toEqual([s.rows, s.l.past!.parts!.map((q) => ({ ...q, to: expect.objectContaining({ e: 0.01 }) })), wayTexts(s.rooms, s.l)]);
    expect([verdicts(again), again.l.sames !== null]).toEqual([[...HOUSE, ...UPPER].map(() => 'same').join(' '), true]);
  });
});

describe('똑같은 평면이 여럿인 도면', () => {
  const COPY = shift(HOUSE, 30000);
  it('2층을 옮기면 제자리의 1층이 아니라 옮겨진 2층을 따라간다. 2층이 없어졌으면 1층의 방을 두 번 쓰지 않는다', async () => {
    await measure([...HOUSE, ...COPY], sheet([[...HOUSE, ...COPY]]));
    const s = await reopen(sheet([HOUSE], [COPY, { x: 4000, y: 20000 }]));
    expect([verdicts(s), s.l.rooms.slice(5).every((r) => r.seed.x > 30000 && r.seed.y > 20000)]).toEqual([[...HOUSE, ...COPY].map(() => 'same').join(' '), true]);
    expect(verdicts(await reopen(sheet([HOUSE]))).split(' ').slice(5)).not.toContain('same');
  });
  it('1층의 벽이 바뀌었고 재지 않은 2층이 예전 1층과 똑같아도, 1층의 방이 2층으로 옮겨졌다고 하지 않는다', async () => {
    const other = shift(UPPER, 0, 20000);
    await measure([...HOUSE, ...other], sheet([HOUSE], [COPY], [other]));
    // 1층의 방 다섯이 모두 조금씩 좁아졌다
    const less = HOUSE.map(([name, a, b, c, d]): Cell => [name, a!, b!, c! - 300, d!]);
    const s = await reopen(sheet([less], [COPY], [other]));
    expect([verdicts(s), s.l.past!.parts]).toEqual(['changed changed changed changed changed same same same same', undefined]);
  });
  it('1층의 방이 거의 다 제자리에서 바뀌고 한쪽 끝의 방 몇만 없어졌어도, 재지 않은 똑같은 2층으로 옮겨졌다고 하지 않는다', async () => {
    const [xs, ys] = [[0, 3000, 6300, 9900, 13800], [0, 4000, 8500]];
    const plan = Array.from({ length: 8 }, (_, k): Cell => ((i, j) => [`${k + 1}호실`, xs[i]!, ys[j]!, xs[i + 1]!, ys[j + 1]!])(k % 4, Math.floor(k / 4)));
    const other = shift(UPPER, 0, 20000);
    await measure([...plan, ...other], sheet([plan], [shift(plan, 40000)], [other]));
    // 오른쪽 끝의 셋(4 · 7 · 8호실)은 이름도 크기도 다른 방이 되었다
    const next = plan.map(([name, a, b, c, d], i): Cell => ([3, 6, 7].includes(i) ? [`새 방 ${i}`, a!, b!, c! - 900, d!] : [name, a!, b!, c! - 200, d!]));
    const s = await reopen(sheet([next], [shift(plan, 40000)], [other]));
    expect([verdicts(s), s.l.past!.parts]).toEqual(['changed changed changed other changed changed other other same same same same', undefined]);
  });
  it('거울로 뒤집힌 층은 세로줄마다 이름 글까지 옮긴 것처럼 맞아도 따라가지 않는다', async () => {
    const plan: Cell[] = [0, 1, 2].flatMap((i) => [[`${i}호 거실`, 20000, i * 4100, 26000, i * 4100 + 4100], [`${i}호 침실`, 26000, i * 4100, 29000, i * 4100 + 4100]] as Cell[]);
    await measure([...HOUSE, ...plan], sheet([[...HOUSE, ...plan]]));
    // 이름은 거울에 비추지 않고 방의 같은 자리에 바로 적는다
    const s = await reopen(sheet([HOUSE], [plan.map(([name, a, b, c, d]): Cell => [name, 60000 - c!, b!, 60000 - a!, d!])]));
    expect([verdicts(s).split(' ').slice(5).includes('same'), s.l.past!.parts]).toEqual([false, undefined]);
  });
  it('한 층만 거울로 뒤집힌 판이면 몇 번 방이 그런지 판과 비고에 적는다. 바로 놓인 층과 벽만 바뀐 층에는 적지 않는다(783차)', async () => {
    const line = (nos: string): string => `${nos}번은 평면이 거울처럼 뒤집힌 것으로 보여 따라가지 않았습니다.`;
    const note = '평면이 거울처럼 뒤집힌 듯함';
    const seen: unknown[] = [];
    const see = async (doc: ReturnType<typeof sheet>): Promise<void> => {
      const s = await reopen(doc);
      seen.push([wayTexts(s.rooms, s.l), verdicts(s).split(' ').includes('same') && s.rooms.pastRows(s.l).map((r) => (r.note.includes(note) ? 1 : 0)).join('')]);
    };
    await measure([...HOUSE, ...UPPER, ...THIRD], sheet([[...HOUSE, ...UPPER, ...THIRD]]));
    // 제 가운데에서 뒤집은 2층 · 다른 데로 옮겨 뒤집은 2층 · 둘을 따로 뒤집은 것 · 2층은 뒤집고 3층은 돌린 것 · 벽만 바뀐 2층 · 2층이 없어진 것 · 그대로
    await see(sheet([HOUSE], [UPPER, { flip: true, x: 47200 }], [THIRD]));
    await see(sheet([HOUSE], [UPPER, { flip: true, x: 47700, y: 25000 }], [THIRD]));
    await see(sheet([HOUSE], [UPPER, { flip: true, x: 47200 }], [THIRD, { flip: true, x: 95000 }]));
    await see(sheet([HOUSE], [UPPER, { flip: true, x: 47200 }], [THIRD, { deg: 90, x: 60000, y: 10000 }]));
    await see(sheet([HOUSE], [UPPER.map(([n, a, b, c, d]): Cell => [n, a!, b!, c! - 300, d!])], [THIRD]));
    await see(sheet([HOUSE], [THIRD]));
    await see(sheet([HOUSE], [UPPER], [THIRD]));
    const [none, second] = ['000000000000', '000001111000'];
    expect(seen).toEqual([[[line('6–9')], second], [[line('6–9')], second], [[line('6–12')], '000001111111'], [['1–9번은 제자리에서 견줬습니다.', '10–12번은 시계 반대 방향으로 90° 돌려 견줬습니다.', line('6–9')], second], [[], none], [[], none], [[], none]]);
  });
  it('이름 없는 똑같은 방 여섯이 두 줄로 놓인 층을 90° 돌리면 어느 쪽으로 돌았는지 알 수 없어 따라가지 않고, 옮기기만 했으면 따라간다', async () => {
    const plan = Array.from({ length: 6 }, (_, k): Cell => ((i, j) => ['', 20000 + i * 3600, j * 5000, 23600 + i * 3600, j * 5000 + 5000])(k % 3, Math.floor(k / 3)));
    await measure([...HOUSE, ...plan], sheet([[...HOUSE, ...plan]]));
    const s = await reopen(sheet([HOUSE], [plan, { deg: 90, x: 50000, y: -10000 }]));
    expect([verdicts(s).split(' ').slice(5).includes('same'), s.l.past!.parts]).toEqual([false, undefined]);
    expect(verdicts(await reopen(sheet([HOUSE], [plan, { x: 7000, y: 20000 }])))).toBe([...HOUSE, ...plan].map(() => 'same').join(' '));
  });
  it('이름 없는 똑같은 방이 수십 곳이면 어느 방인지 알 수 없다고 하고, 재어 보는 자리는 방 수를 따라 끝없이 늘지 않는다', async () => {
    const grid = Array.from({ length: 56 }, (_, k): Cell => ((i, j) => ['', i * 4000, j * 5000, i * 4000 + 4000, j * 5000 + 5000])(k % 8, Math.floor(k / 8)));
    await measure(grid);
    const s = await next(grid, { deg: 17 });
    expect([how(s), s.looks < 5 * grid.length]).toEqual([[null, 'name', 'vague'], true]);
  });
});

describe('기울이고 좌표를 반올림해 적은 새 판', () => {
  it('0.01과 0.1까지 반올림해도 같은 방은 같고, 벽이 10 mm 비킨 방은 달라졌다고 한다', async () => {
    await measure(HOUSE);
    for (const grain of [0.01, 0.1]) {
      const s = await next(HOUSE, { deg: 12.37, x: 512345, y: 190000, up: true, grain });
      expect([s.found.why, s.found.to.r!.toFixed(3), verdicts(s)]).toEqual([null, '12.370', 'same same same same same']);
    }
    const s = await next(HOUSE.map((c): Cell => (c[0] === '주방' ? ['주방', 0, 4000, 4990, 7000] : c[0] === '욕실' ? ['욕실', 4990, 4000, 7000, 7000] : c)), { deg: 12.37, grain: 0.01 });
    expect(verdicts(s)).toBe('same same changed changed same');
  });
  it('1까지 반올림해 적은 긴 층도 끝의 방까지 한 묶음으로 따라간다', async () => {
    const row = Array.from({ length: 24 }, (_, k): Cell => ((i, j) => [`${k + 1}호실`, 20000 + i * 4500, j * 5200, 24500 + i * 4500, j * 5200 + 5200 - 300 * j])(k % 12, Math.floor(k / 12)));
    await measure([...HOUSE, ...row], sheet([[...HOUSE, ...row]]));
    const s = await reopen(sheet([HOUSE], [row, { deg: 12.37, x: 9000, y: 12000, grain: 1 }]));
    expect([verdicts(s), wayTexts(s.rooms, s.l)]).toEqual([[...HOUSE, ...row].map(() => 'same').join(' '), ['1–5번은 제자리에서 견줬습니다.', '6–29번은 시계 반대 방향으로 12.37° 돌려 견줬습니다.']]);
  });
  it('돌리지 않았거나 90°로 돌린 판에는 그 여유를 주지 않는다', async () => {
    await measure(HOUSE);
    // 침실의 벽만 0.01 mm 비켰다: 넓이가 40만분의 1 다르다
    const thin = HOUSE.map((c): Cell => (c[0] === '침실' ? ['침실', 6000, 0, 10000.01, 4000] : c));
    for (const deg of [0, 90]) expect(verdicts(await next(thin, { deg }))).toBe('same changed same same same');
  });
});

it('벽이 바뀐 방만 있고 이웃한 방이 제자리에 있으면 옮겨진 평면을 찾느라 더 재지 않는다', async () => {
  const cells = ward(6);
  await measure(cells);
  const s = await next(cells.map((c): Cell => (c[1] === 0 ? [c[0], 0, c[2]!, 4500, c[4]!] : c[1] === 4000 ? [c[0], 4500, c[2]!, 8000, c[4]!] : c)), {});
  // 방마다 제자리 한 번, 바뀐 네 방은 나뉜 자리까지 몇 번 더
  expect([s.l.past!.parts, s.total - s.looks < 3 * cells.length]).toEqual([undefined, true]);
});
