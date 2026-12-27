/** 철근 일람표의 판에 든 「여러 도면」 칸(REBAR — 814차): 배근도마다의 철근을 모아 지름마다의 길이와 무게를 한 표로. 칸의 꼴은 manyfiles-ui.ts, 셈은 rebarset.ts */
import { toCsv } from '../edit/extract';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { download } from './export';
import { uiFill, uiText } from './i18n-text';
import { asSheet, manyBox, manyEngine, putMany } from './manyfiles-ui';
import type { Rebar } from './rebar';
import { type BarFile, BarSet } from './rebarset';

const sets = new WeakMap<Rebar, BarSet>();
export function barsOf(base: Rebar): BarSet {
  let s = sets.get(base);
  if (!s) sets.set(base, (s = new BarSet(base, manyEngine)));
  return s;
}
const told = (f: BarFile): string[] => [
  ...(f.state === 'done' && !f.lines.length ? [uiText('번호를 단 철근이 없습니다. 그 도면을 열어 배근의 글을 읽고 저장한 뒤 더하십시오.')] : []),
  ...(f.unread ? [uiFill('아직 세지 않은 배근의 글 {0}개가 있습니다.', String(f.unread))] : []),
];
/** 칸의 내용. say = 판의 알림 줄, again = 판을 다시 그린다 */
export function barBox(app: App, base: Rebar, say: (text: string, bad?: boolean) => void, again: () => void): HTMLElement[] {
  const set = barsOf(base);
  set.onChange = again;
  const save = (kind: 'csv' | 'xlsx'): void => {
    const sheet = asSheet((w) => set.sheet(w));
    const name = uiText('여러도면_철근일람표');
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
    const words = new Set(['도면', '부재', '철근 번호', '철근 지름', '모양과 치수(mm)'].map(uiText));
    const cols = new Set(sheet.columns.flatMap((c, i) => (words.has(c) ? [] : [i])));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (cols.has(i) ? 14 : 22)), uiText('철근 일람표'), { cols, places: 2 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`));
  };
  const dark = set.dark();
  return manyBox(app, base.st, set, {
    hint: '번호를 단 다른 배근도를 더하면 도면마다의 철근과 지름마다의 길이 · 무게를 한 표로 모읍니다.',
    told,
    notes: [
      ...set.twice().map(({ at, names }) => uiFill('부재 {0}이(가) 두 번 넘게 있습니다: {1}. 같은 것을 겹쳐 셌는지 보십시오.', at, names.join(' \u00b7 '))),
      ...set.uneven().map(({ bar, units }) => uiFill('{0}의 단위 무게가 도면마다 다릅니다: {1} kg/m.', bar, units.join(' \u00b7 '))),
      ...(dark.length ? [`${uiText('셈할 수 없어 합계에서 뺀 번호')}: ${dark.join(', ')}`] : []),
    ],
    sheet: (w) => set.sheet(w),
    wide: true,
    say,
    put: () => void app.run('REBAR', 'MANY'),
    save,
  });
}
/** 자리를 물어 모은 표를 넣는다 */
export async function putBars(ctx: CommandContext, base: Rebar): Promise<boolean> {
  const set = barsOf(base);
  // 넣기 전에 열린 도면의 지금 값으로
  await set.run();
  const done = await putMany(ctx, base.app, base.st, 'REBAR', '여러 도면의 철근 일람표', (w) => set.sheet(w), base.mm);
  if (done) base.load();
  return done;
}
