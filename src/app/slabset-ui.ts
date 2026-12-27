/** 기초 · 슬래브 물량의 판에 든 「여러 도면」 칸(SLABQTY — 817차): 층마다의 평면과 기초 평면을 모은 한 표. 칸의 꼴은 manyfiles-ui.ts, 셈은 slabset.ts */
import { toCsv } from '../edit/extract';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { download } from './export';
import { uiFill, uiText } from './i18n-text';
import { asSheet, manyBox, manyEngine, putMany } from './manyfiles-ui';
import type { SlabQty } from './slab';
import { type SlabFile, SlabSet } from './slabset';

const sets = new WeakMap<SlabQty, SlabSet>();
export function slabSetOf(base: SlabQty): SlabSet {
  let s = sets.get(base);
  if (!s) sets.set(base, (s = new SlabSet(base, manyEngine)));
  return s;
}
const told = (f: SlabFile): string[] => (f.state !== 'done' ? [] : [
  ...(f.rows.length ? [uiText(f.own ? '그 도면에 넣은 물량표의 값으로 셌습니다.' : '이 도면에 넣은 값으로 셌습니다.')] : [uiText('셀 기초와 슬래브가 없습니다.')]),
  ...(f.faults ? [uiFill('세지 않은 부호 {0}개가 있습니다. 그 도면을 열어 보십시오.', String(f.faults))] : []),
  ...(f.blanks ? [uiFill('부호가 없는 칸이나 기초 {0}곳이 있습니다. 그 도면을 열어 보십시오.', String(f.blanks))] : []),
]);
/** 칸의 내용. say = 판의 알림 줄, again = 판을 다시 그린다 */
export function slabBox(app: App, base: SlabQty, say: (text: string, bad?: boolean) => void, again: () => void): HTMLElement[] {
  const set = slabSetOf(base);
  set.onChange = again;
  const save = (kind: 'csv' | 'xlsx'): void => {
    const sheet = asSheet((w) => set.sheet(w));
    const name = uiText('여러도면_기초슬래브물량');
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i < 3 ? 22 : 14)), uiText('기초 · 슬래브 물량표'), { cols: new Set(sheet.columns.flatMap((_, i) => (i > 2 ? [i] : []))), places: 3 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`));
  };
  return manyBox(app, base.st, set, {
    hint: '층마다의 바닥 평면과 기초 평면을 더하면 한 표로 모읍니다. 그 도면에 일람표가 없으면 이 도면의 것으로, 넣은 물량표가 있으면 거기 적힌 값으로 셉니다.',
    told,
    sheet: (w) => set.sheet(w),
    wide: true,
    none: !base.rows.length,
    say,
    put: () => void app.run('SLABQTY', 'MANY'),
    save,
  });
}
/** 자리를 물어 모은 표를 넣는다 */
export async function putSlabs(ctx: CommandContext, base: SlabQty): Promise<boolean> {
  const set = slabSetOf(base);
  // 넣기 전에 열린 도면의 지금 값으로
  await set.run();
  const done = await putMany(ctx, base.app, base.st, 'SLABQTY', '여러 도면의 기초 · 슬래브 물량표', (w) => set.sheet(w), base.mm);
  if (done) base.load();
  return done;
}
