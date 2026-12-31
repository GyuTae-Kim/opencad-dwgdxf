/**
 * 조도 계산을 CSV와 엑셀로(ROOMLIGHT — 823차). 엑셀은 넓이 · 높이 · 밝기 · 광속 · 조명률 · 보수율을 고치면 지수와 드는 개수와 평균이 따라 바뀌게 식을 둔다. 조명률은 넣은 표에서 찾은 값이라 지수를 고쳐도 따라 바뀌지 않는다
 */
import type { ExtractResult } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import type { XCell } from '../edit/util/xlsx';
import type { RoomLight, RoomLights } from './light';

type Word = (ko: string) => string;
const num = (v: number, places: number, f?: string): XCell => ({ v: fixed(v, places), places, ...(f ? { f } : {}) });

/** 첫 줄이 머리글. 방마다 한 줄, 끝이 합계 */
export function lightCells(set: RoomLights, word: Word): XCell[][] {
  const list = set.used;
  const head = [word('방'), `${word('넓이')}(m\u00b2)`, `${word('둘레')}(m)`, `${word('등에서 작업면까지')}(m)`, word('방의 지수'), `${word('바라는 밝기')}(lx)`, word('넣을 등'), `${word('조명률에 곱하는 광속')}(lm)`, word('조명률'), word('보수율'), word('셈한 개수'), word('드는 개수'), `${word('드는 개수의 평균')}(lx)`, word('놓은 개수'), `${word('광속법의 평균')}(lx)`, `${word('점마다의 평균')}(lx)`, `${word('가장 어두운 점')}(lx)`, word('최소 ÷ 평균'), `${word('용량')}(W)`, 'W/m\u00b2', word('비고')];
  const row = (r: RoomLight, i: number): XCell[] => {
    const n = i + 2;
    const { need, seen } = r;
    // 놓인 등이 모두 넣을 등이면 그 식으로
    const same = need && r.now !== null && r.lights.every((l) => l.kind === r.lamp);
    return [
      r.room.label, num(r.room.area, 4), num(r.room.per, 4), need ? num(need.h, 4) : '', need ? num(need.index, 4, need.how === 'k' ? `2*B${n}/(D${n}*C${n})` : `2.5*C${n}*D${n}/B${n}`) : '', r.lux === null ? '' : num(r.lux, r.lux % 1 ? 1 : 0), r.lamp?.name ?? '',
      need ? num(need.flux, 2) : '', need ? num(need.u, 5) : '', need ? num(need.keep, 3) : '', need ? num(need.raw, 3, `F${n}*B${n}/(H${n}*I${n}*J${n})`) : '', need ? num(need.n, 0, `MAX(1,ROUNDUP(K${n}*(1-1E-6),0))`) : '', need ? num(need.avg, 1, `L${n}*H${n}*I${n}*J${n}/B${n}`) : '',
      num(r.lights.length, 0), r.now === null ? '' : num(r.now, 1, same ? `N${n}*H${n}*I${n}*J${n}/B${n}` : undefined), seen ? num(seen.avg, 2) : '', seen ? num(seen.min, 2) : '', seen && seen.avg > 0 ? num(seen.min / seen.avg, 2, `Q${n}/P${n}`) : '',
      r.lights.length ? num(r.watt, 1) : '', r.lights.length ? num(r.watt / r.room.area, 3, `S${n}/B${n}`) : '', set.remarks(r, word).join(' / '),
    ];
  };
  const last = list.length + 1;
  const sum = (c: string, v: number, places: number): XCell => num(v, places, `SUM(${c}2:${c}${last})`);
  const all = (f: (r: RoomLight) => number): number => list.reduce((m, r) => m + f(r), 0);
  const total: XCell[] = head.map(() => '');
  total[0] = word('합계');
  total[1] = sum('B', all((r) => r.room.area), 4);
  if (list.every((r) => r.need)) total[11] = sum('L', all((r) => r.need!.n), 0);
  total[13] = sum('N', all((r) => r.lights.length), 0);
  total[18] = sum('S', all((r) => r.watt), 1);
  total[19] = num(all((r) => r.watt) / all((r) => r.room.area), 3, `S${last + 1}/B${last + 1}`);
  return [head, ...list.map(row), ...(list.length ? [total] : [])];
}
/** 같은 칸들을 글로 */
export function lightCsv(set: RoomLights, word: Word): ExtractResult {
  const [columns, ...rows] = lightCells(set, word).map((r) => r.map((c) => (typeof c === 'string' ? c : c.v))) as [string[], ...string[][]];
  return { columns, rows };
}
