/** 배관 · 배선 수량의 판에 든 「여러 도면」 칸(RUNQTY — 806차): 도면 파일과 열린 도면을 더해 한 표로 센다. 셈은 runset.ts */
import { MODEL_SPACE } from '../core/model';
import { toCsv } from '../edit/extract';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { gather } from './batchrun';
import { DRAWING_ACCEPT, pickFiles } from './drawingfiles';
import { sheetWord } from './drawntext';
import { EngineClient } from './engine';
import { download } from './export';
import { errText } from './filetext';
import { uiFill, uiText } from './i18n-text';
import type { RunQty } from './runqty';
import { type RunFile, RunSet } from './runset';
import { middleTextHeight, placeTable } from './sheettable';
import { h } from './ui/dom';
import { icon } from './ui/icons';

const sets = new WeakMap<RunQty, RunSet>();
let engine: EngineClient | null = null;
/** 이 도면의 판에 더한 도면들 */
export function manyOf(base: RunQty): RunSet {
  let s = sets.get(base);
  if (!s) sets.set(base, (s = new RunSet(base, () => (engine ??= new EngineClient(new URL('fonts/noto-sans-kr/', document.baseURI).href)))));
  return s;
}

const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
/** 센 뒤에 알릴 것 */
const notes = (f: RunFile): string[] => [
  ...(f.failure ? [uiText(f.failure.info.message)] : []),
  ...(f.state === 'done' && !f.rows.length ? [uiText('셀 선이 없습니다.')] : []),
  ...(f.state === 'done' && f.bare ? [uiText('도면에 단위가 없어 mm로 보았습니다.')] : []),
  ...(f.refs ? [uiFill('외부 참조 {0}개 안의 것은 세지 않았습니다.', String(f.refs))] : []),
  ...(f.state === 'done' && f.maybe ? [uiFill('굵기에서 비스듬히 나간 선 {0}곳: 지시선이면 관으로 잘못 셌습니다', String(f.maybe))] : []),
  ...(f.state === 'done' && f.own ? [uiText('그 도면에서 고른 것으로 셌습니다.')] : []),
];

/** 칸의 내용. say = 판의 알림 줄, again = 판을 다시 그린다 */
export function manyBox(app: App, base: RunQty, say: (text: string, bad?: boolean) => void, again: () => void): HTMLElement[] {
  const set = manyOf(base);
  set.onChange = again;
  const button = (label: string, onclick: () => void, main = false): HTMLButtonElement => h('button', { type: 'button', class: main ? 'btn primary' : 'btn', onclick }, label) as HTMLButtonElement;
  const others = app.docs.filter((d) => d !== base.st && !d.blockEdit && !set.files.some((f) => f.st === d));
  const take = async (): Promise<void> => {
    const picked = await pickFiles(`${DRAWING_ACCEPT},.zip`);
    if (!picked.length) return;
    const { files, other, bad } = await gather(picked.map((file) => ({ file, path: '' })));
    set.add(files);
    if (bad.length) say(`${uiText('ZIP을 읽지 못했습니다:')} ${bad.join(', ')}`, true);
    else if (other) say(uiFill('도면이 아닌 파일 {0}개는 뺐습니다.', String(other)));
    await set.run();
  };
  const add = button('도면 파일 더하기…', () => void take().catch((e) => say(errText(e), true)));
  const open = button('열린 도면 더하기', () => (set.add([], others), void set.run()));
  open.disabled = !others.length;
  const undone = set.undone().length > 0;
  const out: HTMLElement[] = [h('p', { class: 'dim' }, '다른 도면을 더하면 계통과 규격이 같은 것끼리 한 표로 모읍니다. 셀 도면층은 이 도면에서 고른 것을 따릅니다.'), h('div', { class: 'rq-row' }, add, open)];
  for (const f of set.files) {
    const name = f.st?.saveName ?? f.file!.name;
    const told = notes(f);
    out.push(h('div', { class: 'rq-line' }, h('span', { class: 'name' }, own(name), ...(f.state === 'reading' ? [' ', own(uiText('읽는 중…'), 'dim')] : []), ...told.map((t) => h('small', { class: f.failure ? 'bad' : 'dim', style: 'display:block' }, own(t)))),
      h('button', { type: 'button', class: 'off', title: uiText('빼기'), 'aria-label': uiFill('{0} 빼기', name), translate: 'no', html: icon('close2'), onclick: () => set.drop(f.id) })));
  }
  if (set.running) out.push(h('div', { class: 'rq-row' }, button('멈추기', () => set.stop())));
  else if (undone) out.push(h('div', { class: 'rq-row' }, button('다시 세기', () => void set.run(), true)));
  if (!set.files.some((f) => f.state === 'done')) return out;
  const [head, ...rows] = set.sheet(uiText) as [string[], ...string[][]];
  out.push(h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '여러 도면의 수량' }, h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...head.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c))))))));
  const save = (kind: 'csv' | 'xlsx'): void => {
    const sheet = set.csv(uiText);
    const name = kind === 'csv' ? uiText('여러도면_배관배선수량.csv') : uiText('여러도면_배관배선수량.xlsx');
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), name);
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i < 4 ? 22 : 16)), uiText('배관 · 배선 수량'), { cols: new Set(sheet.columns.flatMap((_, i) => (i > 3 ? [i] : []))), places: 2 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name));
  };
  out.push(h('div', { class: 'rq-row' }, ...(app.viewOnly ? [] : [button('모은 표 넣기', () => void app.run('RUNQTY', 'MANY'), true)]), button('CSV로 저장', () => save('csv')), button('엑셀로 저장', () => save('xlsx'))));
  return out;
}

/** 자리를 물어 모은 표를 넣는다 */
export async function putMany(ctx: CommandContext, base: RunQty): Promise<boolean> {
  const { app, st } = base;
  const set = manyOf(base);
  const word = await sheetWord(app, (w) => void (w('여러 도면의 배관 · 배선 수량'), set.sheet(w)));
  const h0 = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (base.mm ? 250 / base.mm : 2.5);
  const done = await placeTable(app, st, ctx, 'RUNQTY', h0, async () => {
    const s = set.sheet(word);
    return app.active === st && !ctx.signal?.aborted && s.length > 1 ? [s[0]!.map((_, i) => (i ? '' : word('여러 도면의 배관 · 배선 수량'))), ...s] : null;
  });
  // 표를 넣은 것은 셀 것을 바꾸지 않는다
  if (done) base.settle();
  return !!done;
}
