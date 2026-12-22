/**
 * 줄 간격 비율 1일 때 줄 기준선 사이의 거리(문자 높이의 배): 5/3.
 * Autodesk DXF 참조 MTEXT 44 「default (3-on-5) line spacing」 — 높이 3에 간격 5. 전에는 자리마다 1.667·1.6667·5/3을 따로 적어
 * 그리기와 행 높이·문자 결합의 값이 0.02% 달랐다(756차)
 */
export const LINE_STEP = 5 / 3;
