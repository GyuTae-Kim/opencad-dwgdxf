/** 표의 행 높이를 맞출 때 여러 줄 문자의 높이를 재는 셈. 표 명령(app/tablecmds.ts)과 여러 도면을 한꺼번에 바꾸는 워커(edit/batch/apply.ts)가 함께 쓴다 */
import type { CadDocument } from '../../core/model';
import { tableKey } from '../../core/model';
import type { TextEngine } from '../../text/layout';
import { LINE_STEP } from '../../text/linestep';

export function rowMeasurer(engine: TextEngine, doc: CadDocument): (text: string, height: number, width: number, textStyle: string) => number {
  return (text, height, width, textStyle) => {
    try {
      const lay = engine.layoutMText({ text, height, width, attachment: 1, lineSpacingStyle: 1, lineSpacingFactor: 1, style: doc.textStyles.get(tableKey(textStyle)) });
      // 글자 상자는 글꼴마다 위아래 여유가 달라 줄 수로 센다(줄 간격 = 높이 × 5/3)
      const step = height * LINE_STEP;
      const lines = Math.max(1, Math.round((lay.maxY - lay.minY - height) / step) + 1);
      return height + (lines - 1) * step;
    } catch {
      return height;
    }
  };
}
