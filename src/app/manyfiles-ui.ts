/** 수량 판에 든 「여러 도면」 칸(811차에 runset-ui.ts · symbolcount-ui.ts의 같은 몫을 모음): 도면 파일과 열린 도면을 더하고, 센 것을 한 표로 보이고 넣고 낸다. 셈은 manyfiles.ts */
import { MODEL_SPACE } from '../core/model';
import type { ExtractResult } from '../edit/extract';
import type { App, CommandContext } from './app';
import { bundled, gather } from './batchrun';
import type { DocState } from './docstate';
import { DRAWING_ACCEPT, pickFiles } from './drawingfiles';
import { sheetWord } from './drawntext';
import { EngineClient } from './engine';
import { errText } from './filetext';
import { uiFill, uiText } from './i18n-text';
import type { ManyFiles, OneFile } from './manyfiles';
import { middleTextHeight, placeTable } from './sheettable';
import { h } from './ui/dom';
import { icon } from './ui/icons';

let engine: EngineClient | null = null;
/** 다른 도면을 읽는 워커. 처음 쓸 때 만들고 판들이 나눠 쓴다 */
export const manyEngine = (): EngineClient => (engine ??= new EngineClient(new URL('fonts/noto-sans-kr/', document.baseURI).href));

const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
type Sheet = (word: (ko: string) => string) => string[][];

export interface ManyOf<F extends OneFile> {
  hint: string;
  /** 센 뒤에 도면마다 알릴 것 */
  told: (f: F) => string[];
  /** 표 위에 알릴 것 */
  notes?: string[];
  sheet: Sheet;
  /** 셀 것이 없어 더할 수 없다 */
  none?: boolean;
  /** 칸이 많은 표: 글자마다 접지 않고 옆으로 굴린다 */
  wide?: boolean;
  say: (text: string, bad?: boolean) => void;
  /** 모은 표 넣기를 눌렀다 */
  put: () => void;
  save: (kind: 'csv' | 'xlsx') => void;
}
/** 칸의 내용 */
export function manyBox<F extends OneFile>(app: App, st: DocState, set: ManyFiles<F>, { hint, told, notes = [], sheet, none = false, wide = false, say, put, save }: ManyOf<F>): HTMLElement[] {
  const button = (label: string, onclick: () => void, main = false): HTMLButtonElement => h('button', { type: 'button', class: main ? 'btn primary' : 'btn', onclick }, label) as HTMLButtonElement;
  const others = app.docs.filter((d) => d !== st && !d.blockEdit && !set.files.some((f) => f.st === d));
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
  [add.disabled, open.disabled] = [none, none || !others.length];
  // 여러 도면 점검에 넣어 둔 도면을 다시 고르지 않게
  const bundle = none ? [] : (bundled.get(app)?.() ?? []).filter((b) => !set.files.some((f) => f.file === b) && !(b.name === st.name && b.size === st.size));
  const out: HTMLElement[] = [h('p', { class: 'dim' }, hint), h('div', { class: 'rq-row' }, add, open, ...(bundle.length ? [h('button', { type: 'button', class: 'btn', translate: 'no', onclick: () => (set.add(bundle), void set.run()) }, uiFill('여러 도면 점검의 도면 {0}개 더하기', String(bundle.length)))] : []))];
  for (const f of set.files) {
    const name = f.st?.saveName ?? f.file!.name;
    const said = [...(f.failure ? [uiText(f.failure.info.message)] : []), ...told(f), ...(f.state === 'done' && f.bare ? [uiText('도면에 단위가 없어 mm로 보았습니다.')] : []), ...(f.refs ? [uiFill('외부 참조 {0}개 안의 것은 세지 않았습니다.', String(f.refs))] : [])];
    out.push(
      h(
        'div',
        { class: 'rq-line' },
        h('span', { class: 'name' }, own(name), ...(f.state === 'reading' ? [' ', own(uiText('읽는 중…'), 'dim')] : []), ...said.map((t) => h('small', { class: f.failure ? 'bad' : 'dim', style: 'display:block' }, own(t)))),
        h('button', { type: 'button', class: 'off', title: uiText('빼기'), 'aria-label': uiFill('{0} 빼기', name), translate: 'no', html: icon('close2'), onclick: () => set.drop(f.id) }),
      ),
    );
  }
  if (set.running) out.push(h('div', { class: 'rq-row' }, button('멈추기', () => set.stop())));
  else if (set.undone().length) out.push(h('div', { class: 'rq-row' }, button('다시 세기', () => void set.run(), true)));
  if (!set.files.some((f) => f.state === 'done')) return out;
  for (const t of notes) out.push(h('p', { class: 'bad' }, own(t)));
  const [head, ...rows] = sheet(uiText) as [string[], ...string[][]];
  out.push(h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '여러 도면의 수량', ...(wide ? { style: 'overflow-x:auto;white-space:nowrap' } : {}) }, h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...head.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c))))))));
  out.push(h('div', { class: 'rq-row' }, ...(app.viewOnly ? [] : [button('모은 표 넣기', put, true)]), button('CSV로 저장', () => save('csv')), button('엑셀로 저장', () => save('xlsx'))));
  return out;
}

/** 자리를 물어 모은 표를 넣는다 */
export async function putMany(ctx: CommandContext, app: App, st: DocState, label: string, title: string, sheet: Sheet, mm: number | null): Promise<boolean> {
  const word = await sheetWord(app, (w) => void (w(title), sheet(w)));
  const h0 = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (mm ? 250 / mm : 2.5);
  return !!(await placeTable(app, st, ctx, label, h0, async () => {
    const s = sheet(word);
    return app.active === st && !ctx.signal?.aborted && s.length > 1 ? [s[0]!.map((_, i) => (i ? '' : word(title))), ...s] : null;
  }));
}
/** 모은 표를 파일로 낼 때 쓰는 자료 */
export const asSheet = (sheet: Sheet): ExtractResult => (([columns, ...rows]) => ({ columns: columns!, rows }))(sheet(uiText));
