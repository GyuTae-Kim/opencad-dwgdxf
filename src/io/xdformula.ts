/**
 * 저장할 확장 자료에서 셀 수식 묶음(OPENCAD_TABLE_FORMULA)을 뺄지(750차): 객체 하나의 확장 자료 한도(16,383바이트)를 넘으면 수식을 뺀다. 셀의 값은 글로 남고,
 * 다른 프로그램이 읽지 못할 만큼 긴 확장 자료를 쓰지 않는다
 */
import type { XData } from '../core/model';
import { XD_LIMIT, xdataSize } from '../core/xdsize';

export function savedXData(list: XData[], warn: (code: string, message: string) => void): XData[] {
  const i = list.findIndex((x) => x.app === 'OPENCAD_TABLE_FORMULA');
  if (i < 0 || xdataSize(list) <= XD_LIMIT) return list;
  warn('table.formula_dropped', '표의 수식이 확장 자료 한도(16KB)를 넘어 값만 글로 저장했습니다.');
  return list.filter((_, k) => k !== i);
}
