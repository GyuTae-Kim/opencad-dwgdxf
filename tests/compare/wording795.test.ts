/** 795차: 글과 자리가 함께 바뀐 문자를 한 줄로 — 가까운 데의 비슷한 글만 짝짓고, 지우고 새로 쓴 것은 둘로 둔다 */
import { expect, it } from 'vitest';
import type { Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { listChanges } from '../../src/edit/compare/changes';
import { compareDrawings } from '../../src/edit/compare/match';
import { alike } from '../../src/edit/compare/wording';
import { Doc, line, text } from './make';

const OPT = { tolerance: 6, text: true, hatch: false, props: 0 };
/** 글자 높이가 2.5인 글들의 앞뒤를 견준 줄들. own이면 뒤 도면의 번호를 새로 매긴다 */
async function rows(before: [number, number, string][], after: [number, number, string][], fresh = true): Promise<string[]> {
  const [b, a] = [new Doc(), new Doc(fresh ? 0x900 : 0x100)];
  for (const [d, list] of [[b, before], [a, after]] as const) {
    for (let i = 0; i < 4; i++) d.add(line(i * 50, 0, i * 50 + 40, 0));
    for (const [x, y, s] of list) d.add(text(x, y, s));
  }
  const r = compareDrawings(a.doc, b.doc, OPT);
  const list = await listChanges({ before: b.doc, after: a.doc, onlyBefore: r.onlyCompare, onlyAfter: r.onlyCurrent, renamed: r.renamed.map(([x, y]) => [y, x] as const), options: OPT, space: MODEL_SPACE });
  const say = (e: Entity | null): string => (e?.type === 'TEXT' ? e.text : '-');
  return list.map((c) => `${say(c.before)} → ${say(c.after)} ${c.kinds.join('+')}`).sort();
}

it('비슷한 글이 가까이 옮겨졌으면 한 줄, 다른 말 · 먼 데 · 번호만 다른 줄의 이웃이면 둘', async () => {
  const NOTE = '외벽 단열재 T=150 이상';
  expect(await rows([[0, 50, NOTE]], [[20, 60, '외벽 단열재 T=200 이상']])).toEqual([`${NOTE} → 외벽 단열재 T=200 이상 text+move`]);
  // 곁에 다른 말을 새로 씀 · 글자 높이의 20배보다 멂
  expect(await rows([[0, 50, NOTE]], [[5, 55, '소화전 위치 변경 구간']])).toEqual(['- → 소화전 위치 변경 구간 add', `${NOTE} → - del`]);
  expect(await rows([[0, 50, NOTE]], [[90, 50, '외벽 단열재 T=200 이상']])).toHaveLength(2);
  // 방 번호: 102호를 지우고 이웃에 104호를 새로 쓴 것일 수 있다. 바로 곁이면 고친 것이다
  const rooms: [number, number, string][] = [[0, 50, '101호'], [60, 50, '103호']];
  expect(await rows([...rooms, [30, 50, '102호']], [...rooms, [45, 50, '104호']])).toEqual(['- → 104호 add', '102호 → - del']);
  expect(await rows([...rooms, [30, 50, '102호']], [...rooms, [33, 53, '104호']])).toEqual(['102호 → 104호 text+move']);
  // 비슷한 것이 둘이면 어느 것인지 정하지 않는다
  expect(await rows([[0, 50, NOTE]], [[10, 60, `${NOTE}.`], [10, 40, `${NOTE}!`]])).toHaveLength(3);
  // 수까지 적힌 줄지은 글은 그 수로 가른다
  expect(await rows([[0, 50, '1층 바닥 마감'], [0, 40, '2층 바닥 마감']], [[8, 47, '1층 바닥 마감 변경'], [8, 37, '2층 바닥 마감 변경']])).toEqual(['1층 바닥 마감 → 1층 바닥 마감 변경 text+move', '2층 바닥 마감 → 2층 바닥 마감 변경 text+move']);
});

it('번호가 그대로인 도면이면 멀리 옮긴 것도 비슷한 글이면 같은 글이다', async () => {
  const keep: [number, number, string][] = [[0, 90, '계단실'], [200, 90, '전기실']];
  // 뒤에 바뀌지 않은 글이 있어 번호가 밀리지 않았다
  expect(await rows([[0, 50, '방화문은 갑종으로 한다'], ...keep], [[900, 700, '방화문은 60분으로 한다'], ...keep], false)).toEqual(['방화문은 갑종으로 한다 → 방화문은 60분으로 한다 text+move']);
});

it('같은 글을 고친 것으로 볼 만한지', () => {
  const [yes, no] = [
    [['거실', '거실 (확장)'], ['FL+3.20', 'FL+3.50'], ['typ. unless noted', 'TYP. UNLESS NOTED'], ['가 나 다 '.repeat(90), `${'가 나 다 '.repeat(90)}라`]],
    [['거실', '안방'], ['', 'A'], ['창호 교체 구간', '소화전 위치 변경'], ['방', '안방 옆 창고'], ['가 나 다 '.repeat(90), '라 마 바 '.repeat(90)]],
  ] as const;
  expect(yes.filter(([a, b]) => !alike(a, b))).toEqual([]);
  expect(no.filter(([a, b]) => alike(a, b))).toEqual([]);
});
