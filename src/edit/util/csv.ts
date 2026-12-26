/**
 * 스프레드시트에 붙일 표 글의 칸 하나(376차 — CSV 수식 주입). 스프레드시트는 =·+·-·@·탭·CR로 시작하는 칸을 수식으로 읽어,
 * 남이 만든 도면의 도면층·블록 이름·속성 값·표 셀 글(`=HYPERLINK(…)` 등)이 내보낸 CSV를 열 때 수식으로 돌았다.
 * 그런 칸 앞에 작은따옴표를 붙인다(OWASP 꼴). 수 꼴(-3·+1.5·-0.25E3)은 값이 수로 남게 그대로 둔다.
 * 쓰는 곳: TABLEEXPORT(editcmds2/table.ts csvField)·DATAEXTRACTION(extract.ts toCsv). ATTOUT은 AutoCAD ATTIN과 주고받는 꼴이라 쓰지 않는다
 */
export function csvSafe(s: string): string {
  return /^[=+\-@\t\r]/.test(s) && !/^[+-]?(\d+(?:\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(s) ? `'${s}` : s;
}
