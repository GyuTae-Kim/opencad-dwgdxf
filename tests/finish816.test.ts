/** 816차: 마감표에서 방마다의 마감재를 읽어 재료마다 더하기. 답은 손셈이다 */
import { expect, it } from 'vitest';
import { finishesIn } from '../src/app/roomstuff-ui';
import { type RoomQty, sumStuff } from '../src/edit/finish/schedule';
import { PlanDoc, planApp } from './plansheet';

/** 「^」는 위 칸과 합친 것, 「<」는 왼쪽 칸과 합친 것 */
function table(rows: string[][], flip = false): ReturnType<typeof finishesIn> {
  const d = new PlanDoc();
  const [w, h] = flip ? [900, 4000] : [4000, 900];
  rows.forEach((row, i) =>
    row.forEach((t, j) => {
      if (t === '^' || t === '<') return;
      let [r, c] = [1, 1];
      while (rows[i + r]?.[j] === '^') r++;
      while (row[j + c] === '<') c++;
      const b = flip ? [i * h, -(j + c) * w, (i + r) * h, -j * w] : [j * w, -(i + r) * h, (j + c) * w, -i * h];
      d.rect(b as never);
      if (t) d.text(t, (b[0]! + b[2]!) / 2, (b[1]! + b[3]!) / 2, { h: 200, align: 1 });
    }),
  );
  return finishesIn(planApp(d).st);
}
const room = (no: number, name: string, words: string[], a: number, base: number | null, wall: number | null): RoomQty => ({ no, name, words, of: { floor: a, ceiling: a, base, wall }, loose: false });
const said = (x: ReturnType<typeof sumStuff>): unknown => [x.rows.map((r) => `${r.place} ${r.name} ${r.sum}${r.dark.length ? ` 빠짐 ${r.dark}` : ''}`), x.missed.map((m) => `${m.no} ${m.why}`), x.blank.map((b) => `${b.no} ${b.place}${b.two ? ' 둘' : ''}`)];
const ROWS = [
  ['실번호', '실명', '바닥', '<', '걸레받이', '벽', '천장'],
  ['^', '^', '바탕', '마감', '^', '^', '^'],
  ['101', '거실', '몰탈', '강마루', 'PVC H100', '실크벽지', '실크벽지'],
  ['102', '침실', '몰탈', '〃', '^', 'pvc h100', '^'],
  ['103', '욕실', '방수', '타일', '-', '타일 300x600', 'SMC'],
];

it('두 겹 머리글의 마감만 읽고, 합친 칸과 〃를 따르며, 머리글이 왼쪽인 표도 같다', () => {
  for (const flip of [false, true]) {
    const t = table(ROWS, flip);
    expect(t.map((r) => [r.nos[0], r.names[0], ...Object.values(r.of).map((x) => (x && x !== 'two' ? x.name : x))])).toEqual([
      ['101', '거실', '강마루', 'PVC H100', '실크벽지', '실크벽지'],
      ['102', '침실', '강마루', 'PVC H100', 'pvc h100', '실크벽지'],
      ['103', '욕실', '타일', null, '타일 300x600', 'SMC'],
    ]);
  }
});

it('표에 없는 방과 이름이 같은 방 둘은 더하지 않고 말한다. 번호가 맞으면 이름이 같아도 안다', () => {
  const t = table(ROWS);
  const rooms = [room(1, '거실', [], 20, 18, 45), room(2, '침실', [], 12, 14, null), room(3, '욕실', [], 4, 8, 20), room(4, '욕실', [], 5, 9, 22), room(5, '창고', [], 3, 7, 15), room(6, '거실', ['102'], 9, 9, 9)];
  expect(said(sumStuff(rooms.slice(0, 5), t))).toEqual([['floor 강마루 32', 'base PVC H100 32', 'wall 실크벽지 45', 'wall pvc h100 0 빠짐 2', 'ceiling 실크벽지 32'], ['3 twins', '4 twins', '5 none'], []]);
  // 같은 이름에 같은 마감재를 쓰기로 하면
  expect(said(sumStuff(rooms.slice(2, 4), t, true))).toEqual([['floor 타일 9', 'wall 타일 300x600 42', 'ceiling SMC 9'], [], ['3 base', '4 base']]);
  // 방의 번호는 침실의 것인데 이름은 거실이다
  expect((said(sumStuff([rooms[5]!], t)) as unknown[])[1]).toEqual(['6 clash']);
});

it('한 방의 벽 칸이 둘이거나 같은 이름의 줄이 다르면 고르지 않는다', () => {
  const t = table([
    ['실명', '바닥', '벽'],
    ['주방', '타일', '타일'],
    ['^', '^', '페인트'],
    ['홀', '석재', '석재'],
    ['홀', '타일', '석재'],
  ]);
  expect(said(sumStuff([room(1, '주방', [], 9, 9, 9), room(2, '홀', [], 9, 9, 9)], t))).toEqual([['floor 타일 9'], ['2 both'], ['1 base', '1 wall 둘', '1 ceiling']]);
});
