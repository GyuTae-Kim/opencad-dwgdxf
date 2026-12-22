/** 길이 값의 표시 형식 고르기 항목 — 필드 상자(fieldcmds.ts)와 표 셀의 데이터 형식(tablecell.ts, 750차)이 함께 쓴다. 값은 필드 형식 코드(%lu·%pr의 소수 자리) */
export const LINEAR_UNITS = [
  { value: '%lu6', label: '현재 단위' },
  { value: '%lu2', label: '십진' },
  { value: '%lu4', label: '건축' },
  { value: '%lu3', label: '공학' },
  { value: '%lu5', label: '분수' },
  { value: '%lu1', label: '과학' },
];
/** 정밀도 고르기 항목(소수 자리 0~8) */
export const precisionOptions = Array.from({ length: 9 }, (_, i) => ({ value: String(i), label: i === 0 ? '0' : `0.${'0'.repeat(i)}` }));
