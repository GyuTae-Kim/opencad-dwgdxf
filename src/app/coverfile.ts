/** 덮는 범위를 CSV와 엑셀로(COVERAGE — 824차). 엑셀의 몫 · 넓이로 드는 개수 · 합계는 식이라, 넓이나 하나가 맡는 넓이를 고치면 따라 바뀐다 */
import type { ExtractResult } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import type { XCell } from '../edit/util/xlsx';
import { type Covers, type Result, type RoomCover, twiceOf } from './cover';
import { partOf } from './coversee';

type Word = (ko: string) => string;
const num = (v: number, places: number, f?: string): XCell => ({ v: fixed(v, places), places, ...(f ? { f } : {}) });

/** 첫 줄이 머리글. 방마다 한 줄, 끝이 합계. 모르는 방의 빠진 데는 비운다 */
export function coverCells(set: Covers, got: Result, word: Word): XCell[][] {
  const list = set.used(got);
  const { most } = got.job;
  // 카메라(825차)에는 먼 점 대신 둘 넘게 보는 데와 문
  const see = got.job.how === 'see';
  const doors = (l: readonly RoomCover[]): string => ((d) => (d.length ? `${d.filter((x) => partOf(x) === 'all').length} / ${d.length}` : ''))(l.flatMap((r) => r.doors));
  const head = [word('방'), `${word('넓이')}(m\u00b2)`, word('놓인 기호'), `${word('하나가 맡는 넓이')}(m\u00b2)`, word('넓이로 드는 개수'), `${word('빠진 데')}(m\u00b2)`, `${word('빠진 몫')}(%)`, ...(see ? [`${word('둘 넘게 보는 데')}(m\u00b2)`, word('다 보이는 문 \u00b7 트인 데')] : [`${word('가장 먼 점')}(m)`, `${word('넘은 거리')}(m)`]), word('비고')];
  const row = (r: RoomCover, i: number): XCell[] => {
    const n = i + 2;
    return [
      r.room.label, num(r.room.area, 4), num(r.signs.length, 0), most === null ? '' : num(most, 2), r.need === null ? '' : num(r.need, 0, `MAX(1,ROUNDUP(B${n}/D${n}*(1-1E-6),0))`),
      r.lost === null ? '' : num(r.lost, 4), r.lost === null ? '' : num((100 * r.lost) / r.room.area, 2, `100*F${n}/B${n}`), ...(see ? [r.sight ? num(twiceOf(r), 4) : '', doors([r])] : [r.d === null ? '' : num(r.d, 3), r.far?.over == null ? '' : num(r.far.over / 1000, 3)]), set.remarks(r, word).join(' / '),
    ];
  };
  const last = list.length + 1;
  const sum = (c: string, v: number, places: number): XCell => num(v, places, `SUM(${c}2:${c}${last})`);
  const all = (f: (r: RoomCover) => number): number => list.reduce((m, r) => m + f(r), 0);
  const total: XCell[] = head.map(() => '');
  total[0] = word('합계');
  total[1] = sum('B', all((r) => r.room.area), 4);
  total[2] = sum('C', all((r) => r.signs.length), 0);
  if (got.need !== null && most !== null) [total[3], total[4]] = [num(most, 2), num(got.need, 0, `MAX(1,ROUNDUP(B${last + 1}/D${last + 1}*(1-1E-6),0))`)];
  else if (list.length && list.every((r) => r.need !== null)) total[4] = sum('E', all((r) => r.need!), 0);
  total[5] = sum('F', got.lost, 4);
  // 모르는 방이 있으면 몫은 말하지 않는다
  if (!got.unknown) total[6] = num((100 * got.lost) / all((r) => r.room.area), 2, `100*F${last + 1}/B${last + 1}`);
  if (see) [total[7], total[8]] = [sum('H', all(twiceOf), 4), doors(list)];
  if (got.unknown) total[9] = `${word('모르는 방')} ${got.unknown}`;
  return [head, ...list.map(row), ...(list.length ? [total] : []), [set.title(got, word), ...head.slice(1).map(() => '')]];
}
/** 같은 칸들을 글로 */
export function coverCsv(set: Covers, got: Result, word: Word): ExtractResult {
  const [columns, ...rows] = coverCells(set, got, word).map((r) => r.map((c) => (typeof c === 'string' ? c : c.v))) as [string[], ...string[][]];
  return { columns, rows };
}
