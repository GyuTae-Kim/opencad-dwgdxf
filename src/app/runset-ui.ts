/** 배관 · 배선 수량의 판에 든 「여러 도면」 칸(RUNQTY — 806차). 칸의 꼴은 manyfiles-ui.ts, 셈은 runset.ts */
import { toCsv } from '../edit/extract';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { download } from './export';
import { uiFill, uiText } from './i18n-text';
import { asSheet, manyBox, manyEngine, putMany } from './manyfiles-ui';
import type { RunQty } from './runqty';
import { type RunFile, RunSet } from './runset';

const sets = new WeakMap<RunQty, RunSet>();
/** 이 도면의 판에 더한 도면들 */
export function manyOf(base: RunQty): RunSet {
  let s = sets.get(base);
  if (!s) sets.set(base, (s = new RunSet(base, manyEngine)));
  return s;
}

/** 센 뒤에 알릴 것 */
const told = (f: RunFile): string[] => [
  ...(f.state === 'done' && !f.rows.length ? [uiText('셀 선이 없습니다.')] : []),
  ...(f.state === 'done' && f.maybe ? [uiFill('굵기에서 비스듬히 나간 선 {0}곳: 지시선이면 관으로 잘못 셌습니다', String(f.maybe))] : []),
  ...(f.state === 'done' && f.own ? [uiText('그 도면에서 고른 것으로 셌습니다.')] : []),
];

/** 칸의 내용. say = 판의 알림 줄, again = 판을 다시 그린다 */
export function runBox(app: App, base: RunQty, say: (text: string, bad?: boolean) => void, again: () => void): HTMLElement[] {
  const set = manyOf(base);
  set.onChange = again;
  const save = (kind: 'csv' | 'xlsx'): void => {
    const sheet = asSheet((w) => set.sheet(w));
    const name = kind === 'csv' ? uiText('여러도면_배관배선수량.csv') : uiText('여러도면_배관배선수량.xlsx');
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), name);
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i < 4 ? 22 : 16)), uiText('배관 · 배선 수량'), { cols: new Set(sheet.columns.flatMap((_, i) => (i > 3 ? [i] : []))), places: 2 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name));
  };
  return manyBox(app, base.st, set, { hint: '다른 도면을 더하면 계통과 규격이 같은 것끼리 한 표로 모읍니다. 셀 도면층은 이 도면에서 고른 것을 따릅니다.', told, sheet: (w) => set.sheet(w), say, put: () => void app.run('RUNQTY', 'MANY'), save });
}

/** 자리를 물어 모은 표를 넣는다 */
export async function putRuns(ctx: CommandContext, base: RunQty): Promise<boolean> {
  const set = manyOf(base);
  const done = await putMany(ctx, base.app, base.st, 'RUNQTY', '여러 도면의 배관 · 배선 수량', (w) => set.sheet(w), base.mm);
  // 표를 넣은 것은 셀 것을 바꾸지 않는다
  if (done) base.settle();
  return done;
}
