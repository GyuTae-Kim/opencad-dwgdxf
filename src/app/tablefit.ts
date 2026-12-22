/** 데이터 추출 표·개수 표의 열 폭 */
import type { CadDocument } from '../core/model';
import { tableKey } from '../core/model';
import type { ExtractResult } from '../edit/extract';
import { escapeMText } from '../edit/field/evaluate';
import type { TableStyle } from '../edit/table/style';
import type { App } from './app';

/** 열마다 글꼴로 재는 글의 수(글자 수로 어림해 가장 넓은 것부터) */
const MEASURED = 6;

/**
 * 열 폭. 글자 수로 어림하고, measure가 있으면 어림이 가장 넓은 몇 글을 그 글꼴로 재어 넓은 쪽을 쓴다(749차 — 전에는 어림뿐이라 romans.shx 같은 단선 글꼴의
 * 「M8 BOLT」가 옆 칸을 덮었다). 행은 객체마다 하나일 수 있어(묶지 않은 추출) 펼쳐 넘기지 않고(110차) 모두 재지도 않는다
 */
export function colWidths(r: Pick<ExtractResult, 'columns' | 'rows'>, height: number, margin: number, measure?: (text: string, header: boolean) => number): number[] {
  const width = (s: string) => [...s].reduce((w, ch) => w + (/[ᄀ-ᇿ㄰-㆏가-힣一-鿿]/.test(ch) ? 1 : 0.62), 0) * height;
  return r.columns.map((c, i) => {
    let m = Math.max(width(c), height * 3);
    const top: { s: string; w: number }[] = [];
    for (const row of r.rows) {
      const s = row[i] ?? '';
      const w = width(s);
      m = Math.max(m, w);
      if (!measure || (top.length === MEASURED && w <= top[MEASURED - 1]!.w) || top.some((t) => t.s === s)) continue;
      top.push({ s, w });
      top.sort((a, b) => b.w - a.w);
      top.length = Math.min(top.length, MEASURED);
    }
    if (measure) m = Math.max(m, measure(c, true), ...top.map((t) => measure(t.s, false)));
    return m + margin * 2;
  });
}

/** 표 스타일의 글꼴·높이로 재는 함수(재지 못하면 0 — 어림을 쓴다) */
export function cellMeasure(app: App, doc: CadDocument, style: TableStyle): (text: string, header: boolean) => number {
  return (text, header) => {
    const cell = style.cells[header ? 'header' : 'data'];
    try {
      const lay = app.text.layoutMText({ text: escapeMText(text), height: cell.height, width: 0, attachment: 1, lineSpacingStyle: 1, lineSpacingFactor: 1, style: doc.textStyles.get(tableKey(cell.textStyle)) });
      return Number.isFinite(lay.maxX - lay.minX) ? lay.maxX - lay.minX + cell.height * 0.1 : 0;
    } catch {
      return 0;
    }
  };
}
