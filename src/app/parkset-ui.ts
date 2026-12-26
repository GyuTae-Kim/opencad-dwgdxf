/** 주차 구획의 판에 든 「여러 도면」 칸(PARKING — 811차): 층마다의 도면을 더해 주차 대수를 한 표로. 칸의 꼴은 manyfiles-ui.ts, 셈은 parkset.ts */
import { toCsv } from '../edit/extract';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { download } from './export';
import { uiFill, uiText } from './i18n-text';
import { asSheet, manyBox, manyEngine, putMany } from './manyfiles-ui';
import type { Parking } from './parking';
import { type ParkFile, ParkSet } from './parkset';

const sets = new WeakMap<Parking, ParkSet>();
export function lotsOf(base: Parking): ParkSet {
  let s = sets.get(base);
  if (!s) sets.set(base, (s = new ParkSet(base, manyEngine)));
  return s;
}
const told = (f: ParkFile): string[] => [
  ...(f.state === 'done' && !f.lines.length ? [uiText('셀 주차 구획이 없습니다.')] : []),
  ...(f.left ? [uiFill('빗금 친 자리와 남은 자리 {0}곳은 세지 않았습니다.', String(f.left))] : []),
  ...(f.state === 'done' && f.own ? [uiText('그 도면에서 고른 것으로 셌습니다.')] : []),
];
/** 칸의 내용. say = 판의 알림 줄, again = 판을 다시 그린다 */
export function parkBox(app: App, base: Parking, say: (text: string, bad?: boolean) => void, again: () => void): HTMLElement[] {
  const set = lotsOf(base);
  set.onChange = again;
  const save = (kind: 'csv' | 'xlsx'): void => {
    const sheet = asSheet((w) => set.sheet(w));
    const name = uiText('여러도면_주차대수');
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
    const words = new Set(['도면', '층', '구역'].map(uiText));
    const cols = new Set(sheet.columns.flatMap((c, i) => (words.has(c) ? [] : [i])));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (cols.has(i) ? 12 : 22)), uiText('주차 구획의 수'), { cols, places: 0 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`));
  };
  return manyBox(app, base.st, set, {
    hint: '층마다의 도면을 더하면 종류마다의 수를 한 표로 모읍니다. 종류의 이름과 크기는 이 도면에서 정한 것을 따릅니다.',
    told,
    notes: set.twice().map(({ at, names }) => uiFill('{0}이(가) 두 번 넘게 있습니다: {1}. 같은 층을 겹쳐 셌는지 보십시오.', at, names.join(' · '))),
    sheet: (w) => set.sheet(w),
    say,
    put: () => void app.run('PARKING', 'MANY'),
    save,
  });
}
/** 자리를 물어 모은 표를 넣는다 */
export async function putLots(ctx: CommandContext, base: Parking): Promise<boolean> {
  const set = lotsOf(base);
  // 넣기 전에 열린 도면의 지금 값으로
  await set.run();
  const done = await putMany(ctx, base.app, base.st, 'PARKING', '여러 도면의 주차 대수', (w) => set.sheet(w), base.mm);
  if (done) base.settle();
  return done;
}
