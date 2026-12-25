/**
 * 여러 도면 표제란 고치기 창(TITLESET — 792차): 도면들을 넣으면 표제란 블록의 속성을 한 표에 보인다(줄 = 도면의 배치마다, 칸 = 속성). 칸을 고치거나 한꺼번에 채우고,
 * CSV로 내보내 고친 뒤 다시 들인다. 글 찾아 바꾸기는 바꿀 곳을 모두 보이고 고른 것만 바꾼다. 셈과 차례는 titleset.ts.
 * 창을 닫아도 일은 이어지고, 표와 고친 값은 이 탭에만 있다
 */
import { type DrawingChange, type Refusal, blockText, changedCount } from '../edit/batch/job';
import type { BatchReport, WriteWarning } from '../worker/protocol';
import type { TitleCell } from '../edit/batch/titles';
import type { FindKind } from '../edit/annot/textslots';
import { tableKey } from '../core/model';
import { toCsv } from '../edit/extract';
import { decodeScript } from '../edit/script/reader';
import { zipBlobs } from '../edit/transmit/zip';
import { sourceLabel } from '../convert/rules';
import type { App } from './app';
import { BATCH_STYLE, type Picker, wordsOf } from './batch-ui';
import { type BatchFile, changeSheet, dropped, gather, outputPaths, saveInto } from './batchrun';
import { wordsFor } from './compareset';
import { DRAWING_ACCEPT } from './drawingfiles';
import { EngineClient } from './engine';
import { download } from './export';
import { errText } from './filetext';
import { uiFill, uiText } from './i18n-text';
import { MEMORY_TEXT, isMemoryFailure } from './openerror';
import { NOT_KEPT } from './prefstore';
import { saveLossLines, saveLosses } from './saveloss';
import { FIND_KINDS } from './textedit/findreplace';
import { type GridRow, type TitleFile, TitleSet, pathOf, placeText, refusedOf, takeCsv, titleCsv, titleResults } from './titleset';
import { keepMaps, keptMaps, packMaps, readMaps, withMap } from './titlemaps';
import { openTitlePick } from './titlepick-ui';
import { dialog, formatBytes, guardKeys, h } from './ui/dom';

const STYLE = `
.bt .ts-files{flex:none;min-height:64px;max-height:min(180px,24vh)}
.ts-blocks{display:flex;flex-wrap:wrap;gap:0 14px;max-height:9em;overflow-y:auto}
.ts-tools{display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px}
.bt .ts-tools .bt-cell{flex:0 1 190px}
.bt .ts-tools select,.bt .ts-tools input{margin-top:2px;color:var(--text);font-size:12.5px}
.ts-scroll{max-height:min(420px,46vh);overflow:auto;overscroll-behavior:contain;border:1px solid var(--border-soft);border-radius:4px}
.ts-table{border-collapse:separate;border-spacing:0;font-size:12.5px}
.ts-table th{position:sticky;top:0;z-index:2;background:var(--bg-panel);font-weight:600;overflow-wrap:anywhere}
.ts-table th,.ts-table td{padding:3px 5px;border-bottom:1px solid var(--border);text-align:start;vertical-align:top}
.ts-table .ts-row{top:auto;left:0;z-index:1;min-width:150px;max-width:230px;font-weight:400}
.ts-table .ts-corner{left:0;z-index:3}
.ts-row label{display:flex;gap:6px;align-items:flex-start;cursor:pointer}
.ts-row span{min-width:0;overflow-wrap:anywhere}
.ts-table small{display:block;color:var(--text-dim);font-size:11px;overflow-wrap:anywhere}
.ts-table td :is(input,textarea){scroll-margin-inline-start:240px}
.ts-scroll td{min-width:112px;max-width:260px}
.bt .ts-scroll td input,.ts-scroll td textarea{box-sizing:border-box;width:100%;min-width:104px;min-height:26px;padding:2px 5px;background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:3px;font:inherit}
.ts-scroll td textarea{resize:vertical}
.ts-scroll td[data-changed] input,.ts-scroll td[data-changed] textarea{font-weight:600;border-color:var(--accent)}
.ts-fixed{padding:4px 5px;white-space:pre-wrap;overflow-wrap:anywhere}
.ts-found{max-height:min(320px,40vh);overflow-y:auto;overscroll-behavior:contain;border:1px solid var(--border-soft);border-radius:4px}
.ts-found ul{margin:0;padding:0 8px;list-style:none}
.ts-found li{padding:3px 0;border-top:1px solid var(--border)}
.ts-found li:first-child{border-top:0}
.ts-found li.file{font-weight:600;overflow-wrap:anywhere}
.ts-found label{display:flex;gap:7px;align-items:flex-start}
.ts-found label>span{min-width:0;overflow-wrap:anywhere}
.ts-found .at{display:block;color:var(--text-dim);font-size:11.5px}
.ts-found del{color:var(--text-dim)}
.ts-found ins{text-decoration:none;font-weight:600}
.ts .bt-foot{background:var(--bg-panel);padding-bottom:12px;margin-bottom:-12px}
@media (min-height:640px){.ts .bt-foot{position:sticky;bottom:-12px;z-index:4}.body:has(>.ts){scroll-padding-bottom:130px}}
@media (max-width:760px){.bt .ts-files{max-height:30vh}.ts-scroll{max-height:60vh}.ts-table .ts-row{min-width:112px;max-width:128px}.ts-table td :is(input,textarea){scroll-margin-inline-start:136px}}
@media (pointer:coarse){.bt .ts-scroll td input,.ts-scroll td textarea,.bt .ts-tools select,.bt .ts-tools input{min-height:44px;font-size:16px}.ts-row label,.ts-found label,.ts .bt-head label{min-height:44px}}
`;

/** 표와 찾은 곳을 한 번에 붙이는 줄의 수. 나머지는 「더 보기」로 이어 붙인다 */
const PAGE = 100;

/** 창을 닫아도 남는 것 */
interface Desk {
  set: TitleSet;
  finds: { find: string; to: string }[];
  matchCase: boolean;
  wholeWord: boolean;
  kinds: Set<FindKind>;
  blocks: boolean;
  /** 채우기의 열과 값 */
  column: string;
  value: string;
  relang?: () => void;
}
const desks = new WeakMap<App, Desk>();

function deskOf(app: App): Desk {
  let d = desks.get(app);
  if (!d) {
    d = { set: new TitleSet(new EngineClient(new URL('fonts/noto-sans-kr/', document.baseURI).href)), finds: [{ find: '', to: '' }], matchCase: true, wholeWord: false, kinds: new Set(FIND_KINDS.map((k) => k.key)), blocks: true, column: '', value: '' };
    desks.set(app, d);
    const desk = d;
    document.getElementById('app')?.addEventListener('languagechange', () => desk.relang?.());
  }
  return d;
}

const HOLD = { field: '필드가 정하는 값', constant: '블록에 정해 둔 값', shared: '여러 곳에 놓인 블록 안의 문자', blank: '문자가 없는 칸', locked: '잠긴 도면층' } as const;

/** 내지 못했거나 내지 않은 까닭들(화면 언어) */
export function whyOf(f: TitleFile): string[] {
  if (f.failure) return [f.failure.info.message, f.failure.info.hint].map(uiText).concat(f.failure.detail || []);
  const r = refusedOf(f);
  return r ? refusalText(r, f.titles?.source, f.report?.warnings ?? []) : [];
}

/** 내지 않은 까닭의 글(화면 언어). 보낼 묶음 만들기(sendset-ui.ts)도 쓴다 */
export function refusalText(r: Refusal, source: BatchReport['source'] | undefined, warnings: readonly WriteWarning[]): string[] {
  if (r.why === 'lost') return [uiText('읽지 못한 것이 있는 도면이라, 새 파일로 내면 그것이 사라집니다.'), ...r.lost.map((w) => uiText(w.message))];
  if (r.why === 'version') return [uiFill('{0} 형식으로는 쓸 수 없습니다. 「여러 도면 바꾸기」에서 버전을 바꾼 뒤 넣으십시오.', source ? sourceLabel(source.format, source.version) : '')];
  if (r.why === 'loss') return [uiText('새 파일로 내면 빠지는 것이 있습니다.'), ...saveLossLines(saveLosses(warnings).filter((l) => !l.converted), uiText)];
  const w = wordsFor(undefined);
  return [
    uiText('다시 읽어 비교하니 고치지 않은 것이 달라져 있습니다.'),
    ...r.missed.map((c) => uiFill('넣은 문자가 그대로 남지 않음: {0}', c.after)),
    ...r.extra.map(({ space, row }) => {
      const { kind, name } = w.title(row);
      return [...(space ? [`${uiText('배치')} ${space}`] : []), kind, name, w.about(row)].filter(Boolean).join(' · ');
    }),
    ...(r.other ? [uiFill('그 밖에 달라진 것 {0}개', String(r.other))] : []),
  ];
}

const spans = (list: readonly string[], gap = ' · '): (HTMLElement | string)[] => list.flatMap((t, i) => (i ? [gap, h('span', {}, t)] : [h('span', {}, t)]));

/** more = 다른 창(여러 도면 점검)에서 넘긴 도면. 이미 있는 것은 더하지 않는다 */
export function openTitleSet(app: App, more: readonly BatchFile[] = []): void {
  // 이미 열려 있으면 겹쳐 열지 않는다
  const open = document.querySelector<HTMLElement>('.dialog:has(.ts)');
  if (open) return open.focus({ preventScroll: true });
  const d = deskOf(app);
  const { set } = d;
  for (const [id, css] of [['bt-style', BATCH_STYLE], ['ts-style', STYLE]] as const) if (!document.getElementById(id)) document.head.append(h('style', { id }, css));

  const status = h('div', { class: 'bt-status', role: 'status' });
  const alert = h('div', { class: 'bt-alert', role: 'alert' });
  const button = (label: string, run: () => void, primary = false): HTMLButtonElement => h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`, onclick: run }, label) as HTMLButtonElement;
  const check = (label: string, on: boolean, change: (v: boolean) => void): HTMLElement => {
    const input = h('input', { type: 'checkbox' }) as HTMLInputElement;
    input.checked = on;
    input.addEventListener('change', () => change(input.checked));
    return h('label', { class: 'bt-check' }, input, h('span', {}, label));
  };
  const textField = (label: string, value: string, change: (v: string) => void): HTMLElement => {
    const input = h('input', { type: 'text', value, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) as HTMLInputElement;
    input.addEventListener('input', () => change(input.value));
    return h('label', { class: 'bt-cell' }, h('span', {}, label), input);
  };
  let saving = false;
  const busy = (): boolean => !!set.doing || saving;

  // --- 도면 -------------------------------------------------------------------
  const take = async (picked: Promise<{ file: File; path: string }[]> | { file: File; path: string }[]): Promise<void> => {
    const { files, other, bad } = await gather(await picked);
    if (busy()) return;
    set.add(files);
    note = [`도면 ${files.length}개를 넣었습니다.`, ...(other ? [`도면이 아닌 파일 ${other}개는 뺐습니다.`] : [])];
    status.replaceChildren(...spans(note, ' '));
    alert.replaceChildren(...(bad.length ? [h('span', {}, 'ZIP을 읽지 못했습니다:'), ' ', h('span', { translate: 'no' }, bad.join(', '))] : []));
    await set.read();
  };
  /** 넣은 수의 글. 읽기가 끝날 때 앞에 둔다 */
  let note: string[] = [];
  const chooser = (folder: boolean): HTMLInputElement => {
    const input = h('input', { type: 'file', multiple: true, hidden: true, accept: `${DRAWING_ACCEPT},.zip` }) as HTMLInputElement;
    if (folder) input.setAttribute('webkitdirectory', '');
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])].map((file) => ({ file, path: file.webkitRelativePath }));
      input.value = '';
      if (files.length) void take(files);
    });
    return input;
  };
  const [one, folder] = [chooser(false), chooser(true)];
  const addFiles = button('파일 추가…', () => one.click());
  const addFolder = button('폴더 추가…', () => folder.click());
  const clear = button('목록 비우기', () => {
    set.clear();
    status.textContent = '목록을 비웠습니다.';
    addFiles.focus({ preventScroll: true });
  });
  const list = h('ul', { class: 'bt-list ts-files', 'aria-label': '고칠 도면' });
  const none = h('li', { class: 'bt-none' }, 'DWG · DXF 파일이나 폴더, ZIP을 끌어 놓거나 「파일 추가…」로 고르십시오. 원본은 바꾸지 않고 새 파일로 냅니다.');
  const lines = new Map<number, { li: HTMLElement; state: HTMLElement; more: HTMLButtonElement; detail: HTMLElement; box: HTMLInputElement }>();

  const stateOf = (f: TitleFile): string[] => {
    if (f.state === 'reading') return ['읽는 중…'];
    if (f.state === 'working') return ['쓰고 확인하는 중…'];
    if (f.state === 'failed') return [f.failure!.info.message];
    if (!f.titles) return [formatBytes(f.file.size)];
    if (refusedOf(f)) return ['내지 않음'];
    if (f.state === 'done' && set.fresh(f)) return [`바꾼 문자 ${changedCount(f.report!.changes)}곳`, '완료'];
    const [cells, finds] = [set.cellsOf(f).length, set.chosenOf(f).reduce((n, c) => n + c.n, 0)];
    const drawn = f.titles.rows.filter((r) => r.drawn).length;
    return [...(drawn < f.titles.rows.length || !drawn ? [`속성 블록 ${f.titles.rows.length - drawn}개`] : []), ...(drawn ? [`글로 적은 표제란 ${drawn}개`] : []), ...(cells ? [`고친 칸 ${cells}개`] : []), ...(finds ? [`바뀔 문자 ${finds}곳`] : [])];
  };
  const detailOf = (f: TitleFile): HTMLElement[] => {
    const out = whyOf(f).map((t) => h('p', { translate: 'no' }, t));
    if (f.titles) out.push(h('p', { class: 'at', translate: 'no' }, sourceLabel(f.titles.source.format, f.titles.source.version)));
    if (f.titles?.xrefs.length) out.push(h('p', {}, h('span', {}, '외부 참조 안의 문자는 그 파일을 넣어야 바뀝니다.'), ' ', h('span', { translate: 'no' }, f.titles.xrefs.join(', '))));
    if (f.report && f.out.length) out.push(h('p', {}, '새 파일을 다시 읽어, 고친 문자 말고는 그림이 처음 도면과 같은 것을 확인했습니다.'));
    return out;
  };
  const paint = (f: TitleFile): void => {
    let line = lines.get(f.id);
    if (!line) {
      const [nameId, detailId] = [`ts-name-${f.id}`, `ts-detail-${f.id}`];
      const box = h('input', { type: 'checkbox', 'aria-labelledby': nameId }) as HTMLInputElement;
      box.addEventListener('change', () => {
        f.on = box.checked;
        paintBar();
      });
      const state = h('span', { class: 'bt-state' });
      const detail = h('div', { class: 'bt-detail', id: detailId, hidden: true });
      const more = h('button', { type: 'button', class: 'bt-more', 'aria-expanded': 'false', 'aria-controls': detailId, 'aria-describedby': nameId, hidden: true }, '자세히') as HTMLButtonElement;
      more.addEventListener('click', () => {
        detail.hidden = !detail.hidden;
        more.setAttribute('aria-expanded', String(!detail.hidden));
        detail.replaceChildren(...(detail.hidden ? [] : detailOf(f)));
      });
      const li = h('li', { class: 'bt-row' }, h('div', { class: 'bt-head' }, h('label', {}, box, h('span', { id: nameId, translate: 'no' }, pathOf(f))), state, more), detail);
      lines.set(f.id, (line = { li, state, more, detail, box }));
    }
    const pct = (f.state === 'reading' || f.state === 'working') && f.progress > 0 ? ` ${Math.round(f.progress * 100)}%` : '';
    line.box.checked = f.on;
    line.li.dataset.state = f.state === 'failed' || refusedOf(f) ? 'failed' : f.state;
    line.state.replaceChildren(...spans(stateOf(f)), pct);
    line.more.hidden = !f.titles && !f.failure;
    if (!line.detail.hidden) line.detail.replaceChildren(...detailOf(f));
  };

  // --- 표 ---------------------------------------------------------------------
  const blocks = h('div', { class: 'ts-blocks' });
  const scroll = h('div', { class: 'ts-scroll', tabindex: '0', role: 'group', 'aria-label': '표제란 표' });
  const moreRows = h('button', { type: 'button', class: 'bt-more', onclick: () => addRows() });
  const column = h('select', {}) as HTMLSelectElement;
  column.addEventListener('change', () => {
    d.column = column.value;
    paintBar();
  });
  const empty = h('p', { class: 'bt-hint' });
  let rows: GridRow[] = [];
  let tags: string[] = [];
  let shown = 0;
  let body: HTMLElement | null = null;

  const cellOf = (r: GridRow, c: TitleCell | undefined, tag: string, nameId: string): HTMLElement => {
    const td = h('td', {});
    if (!c) return td;
    const held = set.held(r.row, c);
    const notes = [...(held ? [HOLD[held]] : []), ...(c.hidden ? ['숨긴 속성'] : [])];
    const small = notes.map((t) => h('small', {}, t));
    if (held) {
      td.append(h('div', { class: 'ts-fixed', translate: 'no' }, TitleSet.value(r, c)), ...small);
      return td;
    }
    const value = TitleSet.value(r, c);
    const more = { autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': tag, 'aria-describedby': nameId, translate: 'no' };
    const input = (c.many ? h('textarea', { rows: String(Math.min(4, value.split('\n').length)), ...more }) : h('input', { type: 'text', ...more })) as HTMLInputElement | HTMLTextAreaElement;
    input.value = value;
    const first = h('small', {});
    const mark = (): void => {
      const changed = r.file.cells.has(c.at);
      td.toggleAttribute('data-changed', changed);
      first.replaceChildren(...(changed ? [h('span', {}, '처음 값'), ' ', h('span', { translate: 'no' }, c.value || '—')] : []));
    };
    input.addEventListener('input', () => {
      set.set(r, c, input.value);
      mark();
      paint(r.file);
      paintBar();
    });
    mark();
    td.append(input, first, ...small);
    return td;
  };
  /** 글로 적은 표제란의 줄에 덧붙이는 말 */
  const drawnNote = ({ row: { drawn } }: GridRow): HTMLElement[] => (drawn ? [h('small', {}, [uiText(drawn.mapped ? '찍어 둔 자리에서 읽음' : '글에서 짐작함'), ...(drawn.unsure.length ? [uiFill('읽지 못한 칸: {0}', drawn.unsure.join(', '))] : [])].join(' · '))] : []);
  function addRows(): void {
    for (const r of rows.slice(shown, shown + PAGE)) {
      const by = new Map(r.row.cells.map((c) => [c.tag, c]));
      const nameId = `ts-row-${r.file.id}-${r.row.handle}`;
      const box = h('input', { type: 'checkbox', 'aria-labelledby': nameId }) as HTMLInputElement;
      const key = TitleSet.rowKey(r);
      box.checked = !set.out.has(key);
      box.addEventListener('change', () => void (box.checked ? set.out.delete(key) : set.out.add(key)));
      const head = h('th', { scope: 'row', class: 'ts-row' }, h('label', {}, box, h('span', { id: nameId, translate: 'no' }, pathOf(r.file), h('small', {}, [placeText(r.row, uiText), ...(set.picked.size > 1 ? [blockText(r.row.block, uiText)] : [])].join(' · ')), ...drawnNote(r))));
      body!.append(h('tr', {}, head, ...tags.map((t) => cellOf(r, by.get(t), t, nameId))));
    }
    shown = Math.min(rows.length, shown + PAGE);
    moreRows.hidden = shown >= rows.length;
    moreRows.textContent = `${rows.length - shown}개 더 보기`;
  }
  /** 표를 다시 짓는다. 보던 자리와 펴 둔 줄은 그대로다 */
  const paintGrid = (): void => {
    const [top, left, keep] = [scroll.scrollTop, scroll.scrollLeft, Math.max(shown, 1)];
    rows = set.grid();
    tags = TitleSet.columns(rows);
    shown = 0;
    body = h('tbody', {});
    scroll.replaceChildren(h('table', { class: 'ts-table' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'ts-corner' }, '도면'), ...tags.map((t) => h('th', { scope: 'col', translate: 'no' }, t)))), body));
    do addRows();
    while (shown < Math.min(keep, rows.length));
    [scroll.scrollTop, scroll.scrollLeft] = [top, left];
    const all = set.blocks();
    blocks.replaceChildren(
      ...all.map((b) => {
        const input = h('input', { type: 'checkbox' }) as HTMLInputElement;
        input.checked = set.picked.has(b.key);
        input.dataset.key = b.key;
        input.addEventListener('change', () => {
          set.pick(b.key, input.checked);
          [...blocks.querySelectorAll('input')].find((x) => x.dataset.key === b.key)?.focus({ preventScroll: true });
        });
        return h('label', { class: 'bt-check' }, input, h('span', { translate: 'no' }, `${blockText(b.name, uiText)} (${b.n})`));
      }),
    );
    column.replaceChildren(...tags.map((t) => h('option', { value: t, translate: 'no' }, t)));
    if (!tags.includes(d.column)) d.column = tags[0] ?? '';
    column.value = d.column;
    grid.hidden = !all.length;
    scroll.hidden = !rows.length;
    empty.textContent = rows.length ? '표시한 줄에만 채우거나 번호를 매깁니다. 고친 칸에는 처음 값을 함께 적습니다.' : '표에 볼 블록을 고르십시오.';
    noBlocks.hidden = !!all.length || !set.files.some((f) => f.titles);
    paintDrawn();
  };
  const said = (n: number, text: string): void => {
    alert.textContent = n < 0 ? '번호를 매기려면 숫자가 든 값을 넣으십시오(예: A-101).' : '';
    status.textContent = n < 0 ? '' : n ? text : '넣을 수 있는 칸이 없습니다.';
  };
  const fill = button('모두 채우기', () => {
    const n = set.fill(d.column, d.value);
    said(n, `칸 ${n}개를 채웠습니다.`);
  });
  const number = button('차례로 번호', () => {
    const n = set.number(d.column, d.value);
    said(n, `칸 ${n}개에 번호를 매겼습니다.`);
  });
  const csvOut = button('CSV로 내보내기', () => download(new Blob([toCsv(titleCsv(set.grid(), uiText))], { type: 'text/csv;charset=utf-8' }), uiText('표제란.csv')));
  const csvInput = h('input', { type: 'file', hidden: true, accept: '.csv,.tsv,.txt' }) as HTMLInputElement;
  csvInput.addEventListener('change', () => {
    const file = csvInput.files?.[0];
    csvInput.value = '';
    if (file) void takeSheet(file);
  });
  const csvIn = button('CSV 들이기…', () => csvInput.click());
  const takeSheet = async (file: File): Promise<void> => {
    alert.textContent = '';
    try {
      const r = takeCsv(set, decodeScript(new Uint8Array(await file.arrayBuffer())).text);
      if (!r) {
        status.textContent = '';
        alert.textContent = '이 표의 줄이 없는 파일입니다. 「CSV로 내보내기」로 낸 파일을 고쳐 넣으십시오.';
        return;
      }
      status.replaceChildren(
        ...spans(
          [
            `칸 ${r.set}개를 고쳤습니다.`,
            ...(r.kept ? [`수나 날짜의 꼴만 다른 칸 ${r.kept}개는 그대로 두었습니다.`] : []),
            ...(r.held ? [`고칠 수 없는 칸 ${r.held}개는 뺐습니다.`] : []),
            ...(r.strange ? [`표에 없는 줄 ${r.strange}개는 뺐습니다.`] : []),
            ...(r.unknown.length ? [`모르는 열 ${r.unknown.length}개는 뺐습니다.`] : []),
          ],
          ' ',
        ),
      );
    } catch (e) {
      status.textContent = '';
      alert.textContent = `파일을 읽지 못했습니다: ${errText(e)}`;
    }
  };
  const revert = button('고친 칸 모두 되돌리기', () => {
    set.revert();
    status.textContent = '칸을 모두 처음 값으로 되돌렸습니다.';
  });
  const valueBox = textField('값이나 첫 번호', d.value, (v) => (d.value = v));
  const locks = check('잠긴 도면층의 문자도 바꾸기', set.locked, (v) => {
    set.locked = v;
    // 찾은 곳의 「잠긴 도면층」도 달라진다
    set.forget();
    paintAll();
  });
  const noBlocks = h('p', { class: 'bt-hint', hidden: true }, '속성이 든 블록도, 이름을 알아볼 수 있는 글로 적은 표제란도 없습니다. 칸을 찍거나 「문자 찾아 바꾸기」로 고치십시오.');
  const grid = h(
    'fieldset',
    {},
    h('legend', {}, '표제란'),
    blocks,
    h('div', { class: 'ts-tools' }, h('label', { class: 'bt-cell' }, h('span', {}, '채울 속성'), column), valueBox, fill, number),
    empty,
    scroll,
    h('div', {}, moreRows),
    h('div', { class: 'bt-bar' }, csvOut, csvIn, revert, csvInput),
  );

  // --- 글로 적은 표제란 ----------------------------------------------------------
  /** 칸을 찍을 수 있는 도면들: 글로 적은 표제란을 읽은 것과, 표제란을 하나도 찾지 못한 것 */
  const sheets = (): { f: TitleFile; n: number; label: string; ok: boolean }[] =>
    set.files.flatMap((f) => {
      const list = f.titles?.refused ? [] : (f.titles?.sheets ?? []);
      const byBlock = f.titles?.rows.some((r) => !r.drawn && set.picked.has(tableKey(r.block)));
      return list.flatMap((s, n) => {
        const row = f.titles!.rows.find((r) => r.drawn?.sheet === n);
        if (!row && byBlock) return [];
        const twins = list.filter((x) => x.place === s.place);
        const no = row?.cells.find((c) => c.role === 'number')?.value;
        const where = [pathOf(f), s.place || uiText('모형'), ...(no ? [no] : twins.length > 1 ? [String(twins.indexOf(s) + 1)] : [])].join(' · ');
        return [{ f, n, label: row ? where : `${where} — ${uiText('찾지 못함')}`, ok: !!row && !row.drawn!.unsure.length }];
      });
    });
  const which = h('select', {}) as HTMLSelectElement;
  const drawnHint = h('p', { class: 'bt-hint' });
  const pickCells = button('칸 찍기…', () => void pickOn());
  const mapsOut = button('자리표 내보내기', () => download(new Blob([packMaps(keptMaps())], { type: 'application/json' }), uiText('표제란자리.json')));
  const mapsInput = h('input', { type: 'file', hidden: true, accept: '.json,application/json' }) as HTMLInputElement;
  const mapsIn = button('자리표 가져오기…', () => mapsInput.click());
  const mapsOff = button('자리표 지우기', () => void useMaps([], '자리표를 지웠습니다.'));
  /** 자리표를 이 브라우저에 두고 다시 읽는다 */
  const useMaps = async (maps: ReturnType<typeof keptMaps>, said: string): Promise<void> => {
    const kept = keepMaps(maps);
    note = [said];
    await set.reread();
    alert.textContent = kept ? '' : NOT_KEPT;
  };
  mapsInput.addEventListener('change', () => {
    const file = mapsInput.files?.[0];
    mapsInput.value = '';
    if (!file) return;
    void (async () => {
      let raw: unknown;
      try {
        raw = JSON.parse(await file.text());
      } catch {
        // 읽지 못하거나 JSON이 아닌 것은 아래에서 함께 말한다
      }
      const maps = readMaps(raw);
      if (!maps) return void (alert.textContent = '표제란의 자리표 파일이 아닙니다.');
      await useMaps(maps.reduceRight((all, m) => withMap(all, m), keptMaps()), '자리표를 가져왔습니다.');
    })();
  });
  const pickOn = async (): Promise<void> => {
    const s = sheets()[which.selectedIndex];
    if (!s || busy()) return;
    alert.textContent = '';
    status.textContent = '도면을 펼치는 중…';
    try {
      const view = await set.engine.titleSheet(s.f.file.name, await s.f.file.arrayBuffer(), s.n);
      status.textContent = '';
      if (!view) return;
      openTitlePick(view, s.label, (m) => void useMaps(withMap(keptMaps(), m), '찍은 자리를 기억하고, 테두리가 같은 도면도 그 자리에서 읽었습니다.'));
    } catch (e) {
      status.textContent = '';
      alert.textContent = `파일을 읽지 못했습니다: ${errText(e)}`;
    }
  };
  const drawnBox = h(
    'fieldset',
    { hidden: true },
    h('legend', {}, '글로 적은 표제란'),
    drawnHint,
    h('div', { class: 'ts-tools' }, h('label', { class: 'bt-cell' }, h('span', {}, '칸을 찍을 도면'), which), pickCells),
    h('div', { class: 'bt-bar' }, mapsOut, mapsIn, mapsOff, mapsInput),
  );
  function paintDrawn(): void {
    const list = sheets();
    const keep = which.selectedOptions[0]?.textContent;
    which.replaceChildren(...list.map((s, i) => h('option', { value: String(i), translate: 'no' }, s.label)));
    const same = list.findIndex((s) => s.label === keep);
    which.selectedIndex = same >= 0 ? same : Math.max(0, list.findIndex((s) => !s.ok));
    const [n, maps] = [set.files.reduce((k, f) => k + (f.titles?.rows.filter((r) => r.drawn && !r.drawn.mapped).length ?? 0), 0), keptMaps().length];
    drawnBox.hidden = !list.length && !maps;
    drawnHint.textContent = n ? `글로 적은 표제란 ${n}개를 칸의 이름과 선으로 짐작해 읽었습니다. 값이 다르거나 빠졌으면 그 도면의 칸을 찍으십시오.` : '속성이 든 표제란 블록을 찾지 못한 도면은 번호와 이름이 적힌 칸을 찍어 읽을 수 있습니다.';
    pickCells.disabled = !list.length;
    mapsOut.disabled = mapsOff.disabled = !maps;
  }

  // --- 찾아 바꾸기 --------------------------------------------------------------
  const found = h('div', { class: 'ts-found', tabindex: '0', role: 'group', 'aria-label': '바꿀 곳', hidden: true });
  const moreFound = h('button', { type: 'button', class: 'bt-more', hidden: true, onclick: () => addFound() });
  let hits: { f: TitleFile; c: DrawingChange }[] = [];
  let laid = 0;
  let last: TitleFile | null = null;
  const addFound = (): void => {
    const ul = found.querySelector('ul')!;
    for (const { f, c } of hits.slice(laid, laid + PAGE)) {
      if (f !== last) ul.append(h('li', { class: 'file', translate: 'no' }, pathOf((last = f))));
      const { place, what, why } = wordsOf(c);
      const off = set.typed(f, c.at);
      const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
      box.checked = !c.why && !off && !f.off.has(c.at);
      box.disabled = !!c.why || off;
      box.addEventListener('change', () => {
        if (box.checked) f.off.delete(c.at);
        else f.off.add(c.at);
        paint(f);
        paintBar();
      });
      ul.append(h('li', {}, h('label', { translate: 'no' }, box, h('span', {}, h('span', { class: 'at' }, [place, what, ...(c.n > 1 ? [`×${c.n}`] : []), ...(why ? [why] : []), ...(off ? [uiText('표에서 고친 칸')] : [])].join(' · ')), h('del', {}, c.before), ' → ', h('ins', {}, c.after)))));
    }
    laid = Math.min(hits.length, laid + PAGE);
    moreFound.hidden = laid >= hits.length;
    moreFound.textContent = `${hits.length - laid}개 더 보기`;
  };
  const paintFound = (): void => {
    const [top, keep] = [found.scrollTop, Math.max(laid, 1)];
    hits = set.files.flatMap((f) => f.found.map((c) => ({ f, c })));
    [laid, last] = [0, null];
    found.replaceChildren(h('ul', {}));
    found.hidden = !hits.length;
    do addFound();
    while (laid < Math.min(keep, hits.length));
    found.scrollTop = top;
    all.hidden = no.hidden = !hits.length;
  };
  const pickAll = (on: boolean): void => {
    for (const { f, c } of hits) {
      if (on) f.off.delete(c.at);
      else f.off.add(c.at);
    }
    paintAll();
  };
  const all = button('모두 고르기', () => pickAll(true));
  const no = button('모두 풀기', () => pickAll(false));
  /** 규칙이 바뀌면 찾은 곳은 맞지 않는다 */
  const changed = (): void => {
    if (set.job) set.forget();
    else paintBar();
  };
  const rules = h('div', { class: 'bt-checks', style: 'grid-template-columns:1fr;gap:4px' });
  const drawRules = (focus = -1): void => {
    rules.replaceChildren(
      ...d.finds.map((r, i) =>
        h(
          'div',
          { class: 'bt-rule' },
          textField('찾을 문자', r.find, (v) => {
            r.find = v;
            changed();
          }),
          textField('대치할 문자', r.to, (v) => {
            r.to = v;
            changed();
          }),
          h('button', { type: 'button', 'aria-label': '규칙 지우기', title: '규칙 지우기', onclick: () => {
            d.finds.splice(i, 1);
            if (!d.finds.length) d.finds.push({ find: '', to: '' });
            drawRules(Math.min(i, d.finds.length - 1));
            changed();
          } }, '✕'),
        ),
      ),
    );
    rules.children[focus]?.querySelector('input')?.focus({ preventScroll: true });
  };
  drawRules();
  const addRule = button('규칙 추가', () => {
    d.finds.push({ find: '', to: '' });
    drawRules(d.finds.length - 1);
  });
  const look = button('바꿀 곳 찾기', () => {
    alert.textContent = '';
    void set.find({ finds: d.finds.filter((r) => r.find).map((r) => ({ ...r, matchCase: d.matchCase, wholeWord: d.wholeWord })), kinds: FIND_KINDS.map((k) => k.key).filter((k) => d.kinds.has(k)), blocks: d.blocks });
  });
  const search = h(
    'fieldset',
    {},
    h('legend', {}, '문자 찾아 바꾸기'),
    rules,
    h('div', { class: 'bt-checks' }, check('대소문자 일치', d.matchCase, (v) => ((d.matchCase = v), changed())), check('전체 단어만 찾기', d.wholeWord, (v) => ((d.wholeWord = v), changed())), ...FIND_KINDS.map((k) => check(k.label, d.kinds.has(k.key), (v) => (v ? d.kinds.add(k.key) : d.kinds.delete(k.key), changed()))), check('블록 정의 안의 문자도 바꾸기', d.blocks, (v) => ((d.blocks = v), changed()))),
    h('div', { class: 'bt-bar' }, addRule, look, all, no),
    found,
    h('div', {}, moreFound),
  );

  // --- 하기와 저장 --------------------------------------------------------------
  const bar = h('progress', { max: '1', value: '0', 'aria-label': '진행', hidden: true }) as HTMLProgressElement;
  const start = button('새 파일 만들기', () => {
    alert.textContent = '';
    void set.run();
  }, true);
  const stop = button('멈추기', () => set.stop());
  const guarded = async (doing: string, work: () => Promise<string>): Promise<void> => {
    if (busy()) return;
    saving = true;
    alert.textContent = '';
    status.textContent = doing;
    paintBar();
    try {
      status.textContent = await work();
    } catch (e) {
      status.textContent = '';
      // 폴더 고르기를 그만둔 것은 실패가 아니다
      if (!(e instanceof DOMException && e.name === 'AbortError')) alert.textContent = isMemoryFailure(e) ? MEMORY_TEXT : `저장하지 못했습니다: ${errText(e)}`;
    } finally {
      saving = false;
      paintBar();
    }
  };
  const csvBlob = (r: Parameters<typeof toCsv>[0]): Blob => new Blob([toCsv(r)], { type: 'text/csv;charset=utf-8' });
  const results = (): Blob => csvBlob(titleResults(set, uiText, whyOf));
  const changes = (): Blob => csvBlob(changeSheet(set.files.filter((f) => f.out.length), uiText, wordsOf));
  const zip = button('ZIP으로 저장', () =>
    void guarded('ZIP 파일을 만드는 중…', async () => {
      const files = [...outputPaths(set.files), { name: uiText('결과.csv'), blob: results() }, { name: uiText('바뀐문자.csv'), blob: changes() }];
      const made = await zipBlobs(files, (n) => (bar.value = n / files.length));
      const name = uiText('고친도면');
      made.forEach((b, i) => download(b, made.length > 1 ? `${name}-${i + 1}.zip` : `${name}.zip`));
      return made.length > 1 ? `4GB가 넘어 ZIP ${made.length}개로 나눠 저장했습니다.` : 'ZIP 파일을 저장했습니다.';
    }),
  );
  const picker = (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker?.bind(window);
  const into = button('폴더에 저장…', () =>
    void guarded('폴더에 저장하는 중…', async () => {
      const root = await picker!({ mode: 'readwrite' });
      const files = outputPaths(set.files);
      const n = await saveInto(root, files, (k) => (bar.value = k / files.length));
      return `파일 ${n}개를 저장했습니다. 같은 이름의 파일은 덮어쓰지 않습니다.`;
    }),
  );
  const sheet = button('결과 CSV', () => download(results(), uiText('결과.csv')));
  const words = button('바뀐 문자 CSV', () => download(changes(), uiText('바뀐문자.csv')));

  function paintBar(): void {
    const on = busy();
    const made = set.files.some((f) => f.out.length);
    // 낸 뒤에 더 고쳤으면 낸 파일은 지금의 표와 다르다
    const stale = set.files.some((f) => f.out.length && !set.fresh(f));
    addFiles.disabled = addFolder.disabled = on;
    clear.disabled = saving || !set.files.length;
    grid.inert = search.inert = locks.inert = drawnBox.inert = on;
    fill.disabled = number.disabled = !d.column;
    csvOut.disabled = csvIn.disabled = !rows.length;
    revert.disabled = !set.files.some((f) => f.cells.size);
    look.disabled = !d.finds.some((r) => r.find) || !d.kinds.size || !set.files.some((f) => f.titles && !f.titles.refused);
    start.disabled = !set.ready().some((f) => !set.fresh(f));
    start.hidden = on;
    stop.hidden = !set.doing;
    for (const b of [zip, into]) b.disabled = on || !made || stale;
    into.hidden = !picker;
    sheet.disabled = on || !set.files.some((f) => f.state === 'done' || f.state === 'failed');
    words.disabled = on || !made || stale;
    bar.hidden = !on;
    if (set.doing) bar.value = set.todo ? set.finished / set.todo : 0;
    keepFocus();
  }
  const paintAll = (): void => {
    const ids = new Set(set.files.map((f) => f.id));
    for (const id of lines.keys()) if (!ids.has(id)) lines.delete(id);
    for (const f of set.files) paint(f);
    const want = set.files.map((f) => lines.get(f.id)!.li);
    if (!want.length) want.push(none);
    // 이미 제자리면 두어 초점을 잃지 않게 한다
    if (want.length !== list.children.length || want.some((li, i) => li !== list.children[i])) list.replaceChildren(...want);
    // 도는 동안에 창을 다시 열었으면 한 번은 짓는다
    if (!set.doing || !body) {
      paintGrid();
      paintFound();
    }
    search.hidden = !set.files.some((f) => f.titles && !f.titles.refused);
    locks.hidden = search.hidden;
    paintBar();
  };
  /** 누른 단추가 꺼지거나 숨으면 초점이 창 밖으로 빠진다: 도는 동안은 「멈추기」로, 끝나면 누른 단추로 돌린다 */
  let pressed: HTMLButtonElement | null = null;
  const lost = (b: HTMLButtonElement): boolean => b.disabled || !!b.hidden || !!b.closest('[inert],[hidden]');
  function keepFocus(): void {
    const now = document.activeElement;
    if (!pressed || !root.isConnected || (now && now !== document.body && !(now instanceof HTMLButtonElement && root.contains(now) && (lost(now) || now === stop)))) return;
    const to = set.doing ? stop : [pressed, zip, start, addFiles].find((b) => !lost(b));
    if (to && to !== now) to.focus({ preventScroll: true });
  }
  const root = h(
    'div',
    { class: 'bt ts' },
    h('div', { class: 'bt-bar' }, addFiles, addFolder, clear, one, folder),
    list,
    locks,
    noBlocks,
    drawnBox,
    grid,
    search,
    h('div', { class: 'bt-foot' }, bar, status, alert, h('div', { class: 'bt-bar' }, start, stop, zip, into, sheet, words)),
  );
  guardKeys(root);
  root.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest('button');
    if (b && b !== stop) pressed = b;
  }, true);
  // 표의 칸에서 Enter는 아래 줄의 같은 칸으로 간다. 여러 줄 속성에서는 줄을 바꾼다
  scroll.addEventListener('keydown', (ev) => {
    const at = ev.target as HTMLElement;
    if (ev.key !== 'Enter' || ev.isComposing || at.tagName !== 'INPUT' || (at as HTMLInputElement).type !== 'text') return;
    ev.preventDefault();
    const td = at.closest('td')!;
    const i = [...td.parentElement!.children].indexOf(td);
    for (let tr = ev.shiftKey ? td.parentElement!.previousElementSibling : td.parentElement!.nextElementSibling; tr; tr = ev.shiftKey ? tr.previousElementSibling : tr.nextElementSibling) {
      const next = tr.children[i]?.querySelector<HTMLElement>('input,textarea');
      if (next) return next.focus();
    }
  });
  set.onChange = (f) => {
    if (!f) return paintAll();
    paint(f);
    if (set.doing) bar.value = set.finished / Math.max(1, set.todo);
  };
  set.onEnd = (what, stopped) => {
    const n = (keep: (f: TitleFile) => unknown): number => set.files.filter(keep).length;
    const failed = n((f) => f.on && (f.state === 'failed' || refusedOf(f)));
    const told: string[] = [];
    if (stopped) told.push('멈췄습니다. 그때까지 낸 파일은 저장할 수 있습니다.');
    else if (what === 'read') {
      const rows = set.files.flatMap((f) => f.titles?.rows ?? []);
      const [byText, drawn] = [rows.filter((r) => r.drawn).length, rows.filter((r) => r.drawn && !r.drawn.mapped).length];
      told.push(...note, ...(byText < rows.length || !byText ? [`속성 블록 ${rows.length - byText}개를 읽었습니다.`] : []), ...(drawn ? [`글로 적은 표제란 ${drawn}개를 짐작해 읽었습니다.`] : []));
    }
    else if (what === 'find') told.push(`바꿀 곳 ${set.files.reduce((k, f) => k + changedCount(f.found), 0)}곳을 찾았습니다.`);
    else told.push(`도면 ${n((f) => f.out.length)}개를 새 파일로 냈습니다.`);
    if (failed && !stopped) told.push(`${failed}개는 낼 수 없습니다. 까닭은 목록에 있습니다.`);
    status.replaceChildren(...spans(told, ' '));
    // 창을 닫아 두었으면 명령행에 알린다
    if (!root.isConnected) app.cmd.print(told.map(uiText).join(' '), 'res');
  };
  const back = dialog('여러 도면 표제란 고치기', root, [{ label: '닫기' }]);
  (back.querySelector('.dialog') as HTMLElement | null)?.style.setProperty('width', 'min(1180px, 100%)');
  // 창 어디에 놓아도 받는다. 뒤의 편집기가 도면으로 열지 않게 여기서 그친다
  for (const type of ['dragenter', 'dragover', 'dragleave', 'drop'] as const)
    back.addEventListener(type, (ev) => {
      if (![...(ev.dataTransfer?.types ?? [])].includes('Files')) return;
      ev.preventDefault();
      ev.stopPropagation();
      list.classList.toggle('over', type === 'dragenter' || type === 'dragover');
      if (type === 'drop' && !busy()) void take(dropped(ev.dataTransfer!));
    });
  d.relang = paintAll;
  paintAll();
  if (set.files.some((f) => f.out.length) && !set.doing) status.textContent = '앞서 낸 파일이 남아 있습니다.';
  (set.files.length ? scroll : addFiles).focus({ preventScroll: true });
  const given = more.filter((f) => !set.files.some((x) => x.file === f));
  if (!given.length || busy()) return;
  set.add(given);
  note = [`도면 ${given.length}개를 넣었습니다.`];
  status.replaceChildren(...spans(note, ' '));
  void set.read();
}
