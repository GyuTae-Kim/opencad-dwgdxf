/**
 * 저장할 확장 자료에서 셀 수식 묶음(OPENCAD_TABLE_FORMULA)을 뺄지(750차): 객체 하나의 확장 자료 한도(16,383바이트)를 넘으면 수식을 뺀다. 셀의 값은 글로 남고,
 * 다른 프로그램이 읽지 못할 만큼 긴 확장 자료를 쓰지 않는다
 */
import type { XData } from '../core/model';
import { XD_LIMIT, xdataSize } from '../core/xdsize';

export function savedXData(list: XData[], warn: Warn, textBytes?: (s: string) => number): XData[] {
  const i = list.findIndex((x) => x.app === 'OPENCAD_TABLE_FORMULA');
  if (i < 0 || xdataSize(list, textBytes) <= XD_LIMIT) return list;
  warn('table.formula_dropped', '표의 수식이 확장 자료 한도(16KB)를 넘어 값만 글로 저장했습니다.');
  return list.filter((_, k) => k !== i);
}

type Warn = (code: string, message: string) => void;

/** R2007 전 DXF의 글 바이트: 비ASCII 글자는 `\U+XXXX` 7바이트(보조 평면은 둘) */
const escapedBytes = (s: string): number => {
  let n = 0;
  for (let i = 0; i < s.length; i++) n += s.charCodeAt(i) < 0x80 ? 1 : 7;
  return n;
};

/**
 * 표를 블록 참조로 바꿔 쓰는 판(R12·R2000 DXF)의 확장 자료(751차). 한글이 2,300자쯤이면 셀 글만으로 한도를 넘는다 — 그런 표는 전처럼 그림만 남긴다
 * (한도를 넘긴 확장 자료는 다른 프로그램이 파일째 받지 않을 수 있다)
 */
export function oldTableXData(list: XData[], warn: Warn): XData[] {
  const bare = list.filter((x) => x.app !== 'OPENCAD_TABLE_FORMULA');
  if (xdataSize(bare, escapedBytes) > XD_LIMIT) return bare.filter((x) => x.app !== 'OPENCAD_TABLE');
  return savedXData(list, warn, escapedBytes);
}
