/** 벽 물량의 판에 든 「여러 도면」 칸(WALLQTY — 816차): 층마다의 평면에서 벽의 종류마다 모은 한 표. 칸의 꼴은 manyfiles-ui.ts, 셈은 wallset.ts */
import { toCsv } from '../edit/extract';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { download } from './export';
import { uiFill, uiText } from './i18n-text';
import { asSheet, manyBox, manyEngine, putMany } from './manyfiles-ui';
import type { WallQty } from './wallqty';
import { type WallFile, WallSet } from './wallset';

const sets = new WeakMap<WallQty, WallSet>();
export function wallSetOf(base: WallQty): WallSet {
  let s = sets.get(base);
  if (!s) sets.set(base, (s = new WallSet(base, manyEngine)));
  return s;
}
const told = (f: WallFile): string[] => (f.state !== 'done' ? [] : [
  ...(f.rows.length ? [uiText(f.own ? '그 도면에 넣은 물량표의 높이와 고르기로 셌습니다.' : '이 도면에 넣은 값으로 셌습니다.')] : [uiText('셀 벽이 없습니다.')]),
  ...(f.unsure ? [uiFill('문인지 창인지 모르는 자리 {0}곳이 있습니다. 그 도면을 열어 정하십시오.', String(f.unsure))] : []),
  ...(f.faults ? [uiFill('세지 않은 자리 {0}곳이 있습니다. 그 도면을 열어 보십시오.', String(f.faults))] : []),
]);
/** 칸의 내용. say = 판의 알림 줄, again = 판을 다시 그린다 */
export function wallBox(app: App, base: WallQty, say: (text: string, bad?: boolean) => void, again: () => void): HTMLElement[] {
  const set = wallSetOf(base);
  set.onChange = again;
  const save = (kind: 'csv' | 'xlsx'): void => {
    const sheet = asSheet((w) => set.sheet(w));
    const name = uiText('여러도면_벽물량');
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i < 2 ? 26 : 14)), uiText('벽 물량표'), { cols: new Set(sheet.columns.flatMap((_, i) => (i > 1 ? [i] : []))), places: 3 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`));
  };
  return manyBox(app, base.st, set, {
    hint: '층마다의 다른 평면을 더하면 벽의 종류마다의 물량을 한 표로 모읍니다. 그 도면에 넣은 벽 물량표가 있으면 거기 적힌 높이로 셉니다.',
    told,
    sheet: (w) => set.sheet(w),
    wide: true,
    none: !base.rows.length,
    say,
    put: () => void app.run('WALLQTY', 'MANY'),
    save,
  });
}
/** 자리를 물어 모은 표를 넣는다 */
export async function putWalls(ctx: CommandContext, base: WallQty): Promise<boolean> {
  const set = wallSetOf(base);
  // 넣기 전에 열린 도면의 지금 값으로
  await set.run();
  const done = await putMany(ctx, base.app, base.st, 'WALLQTY', '여러 도면의 벽 물량표', (w) => set.sheet(w), base.mm);
  if (done) base.load();
  return done;
}
