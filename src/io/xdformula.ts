/**
 * 저장할 표 확장 자료를 객체 하나의 한도(16,383바이트) 안으로 맞춘다. 한도를 넘긴 확장 자료는 다른 프로그램이 파일째 받지 않을 수 있다.
 * 넘을 때만 덜 중요한 것부터 뺀다:
 * - 표 객체(752차): 셀 글(객체에 따로 있다) → 셀 수식(750차 — 값은 글로 남는다) → 표 자료 전부(병합·정렬·채우기는 객체의 셀 칸에 있다)
 * - 블록 참조로 쓴 표(751차): 표 스타일의 값(752차) → 셀 수식 → 표 자료 전부. 셀 글이 확장 자료뿐이라 글을 빼면 고칠 수 있는 표가 아니다 — 그림만 남는다
 */
import type { XData, XDataItem } from '../core/model';
import { XD_LIMIT, xdataSize } from '../core/xdsize';
import { FORMULA_APP, TABLE_APP, decodeTableXData } from '../edit/table/entity';

type Warn = (code: string, message: string) => void;

/** R2007 전 DXF의 글 바이트: 비ASCII 글자는 `\U+XXXX` 7바이트(보조 평면은 둘) */
export const escapedBytes = (s: string): number => {
  let n = 0;
  for (let i = 0; i < s.length; i++) n += s.charCodeAt(i) < 0x80 ? 1 : 7;
  return n;
};

/** 표 자료에서 묶음 하나를 뺀 것 */
const without = (list: readonly XData[], group: string): XData[] =>
  list.map((x) => {
    const at = decodeTableXData(x, true)?.spans.get(group);
    if (!at) return x;
    const items: XDataItem[] = [...x.items.slice(0, at[0]), ...x.items.slice(at[1])];
    return { app: x.app, items };
  });

/** textBytes는 그 판의 글 한 조각이 쓰는 바이트(없으면 UTF-8). table은 표 객체의 확장 자료인지 */
export function savedXData(list: XData[], warn: Warn, textBytes?: (s: string) => number, table = false): XData[] {
  if (!list.some((x) => x.app === TABLE_APP || x.app === FORMULA_APP) || xdataSize(list, textBytes) <= XD_LIMIT) return list;
  const lean = without(list, table ? 'text' : 'style');
  const plain = (l: XData[]) => l.filter((x) => x.app !== FORMULA_APP);
  for (const c of table ? [lean, plain(lean)] : [lean, plain(list), plain(lean)]) {
    if (xdataSize(c, textBytes) > XD_LIMIT) continue;
    if (c.length < list.length) warn('table.formula_dropped', '표의 수식이 확장 자료 한도(16KB)를 넘어 값만 글로 저장했습니다.');
    return c;
  }
  if (table) warn('table.data_dropped', '표의 셀 자료가 확장 자료 한도(16KB)를 넘어 저장하지 않았습니다. 셀 잠금과 행 종류가 남지 않을 수 있습니다.');
  return plain(list).filter((x) => x.app !== TABLE_APP);
}
