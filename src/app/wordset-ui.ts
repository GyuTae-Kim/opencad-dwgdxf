/**
 * 두 말 도면 창(WORDSET — 800차): 도면들을 넣으면 글을 모아 같은 글은 한 줄로 보인다. 엑셀이나 CSV로 내보내 옮긴 뒤 다시 들이거나 창에서 바로 적고, 원문을 바꾸거나 아래나 옆에 넣어 새 파일로
 * 낸다. 같은 원문을 자리마다 다르게 옮길 줄은 나누고, 열려 있는 도면에는 바로 적는다(801차). 넘치는 글과 글꼴에 없는 글자는 내기 전에 볼 수 있다. 셈과 차례는 wordset.ts. 창을 닫아도 일은 이어지고, 표와 적은 글은 이 탭에만 있다
 */
import type { InsertHow, MarkNote, Tongue } from '../edit/batch/marks';
import { toCsv } from '../edit/extract';
import { decodeScript } from '../edit/script/reader';
import { zipBlobs } from '../edit/transmit/zip';
import { readXlsx, writeXlsx } from '../edit/util/xlsx';
import { sourceLabel } from '../convert/rules';
import type { App } from './app';
import { BATCH_STYLE, type Picker } from './batch-ui';
import { type BatchFile, dropped, gather, outputPaths, saveInto } from './batchrun';
import { DRAWING_ACCEPT } from './drawingfiles';
import { EngineClient } from './engine';
import { download } from './export';
import type { DocState } from './docstate';
import { errText } from './filetext';
import { uiFill, uiText } from './i18n-text';
import { liveFile } from './livefile';
import { MEMORY_TEXT, isMemoryFailure } from './openerror';
import { NOT_KEPT } from './prefstore';
import { refusalText } from './refusal';
import { safeName } from './sendset';
import { parseCsv } from './titleset';
import { dialog, formatBytes, guardKeys, h } from './ui/dom';
import { BOOK_COLUMNS, addToBook, bookPairs, dropBook, wordBooks } from './wordbooks';
import { HELD, HOWS, KIND_TEXT, MARKS, NOTICES, type Notice, SPLITS, type SplitBy, TONGUES, type TakenTable, type WordFile, type WordRow, WordSet, heldOf, lineSheet, linesOf, noOf, noticeText, noticesOf, partText, pathOf, refusedOf } from './wordset';

const STYLE = `
.bt .ws-files{flex:none;min-height:64px;max-height:min(150px,22vh)}
.ws-tools{display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px}
.bt .ws-tools .bt-cell{flex:0 1 240px}
.bt .ws-tools select,.bt .ws-tools input[type=text]{margin-top:2px;color:var(--text);font-size:12.5px}
.ws-scroll{max-height:min(400px,44vh);overflow:auto;overscroll-behavior:contain;border:1px solid var(--border-soft);border-radius:4px}
.ws-table{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px;table-layout:fixed}
.ws-table th{position:sticky;top:0;z-index:2;background:var(--bg-panel);font-weight:600;text-align:start}
.ws-table th,.ws-table td{padding:4px 6px;border-bottom:1px solid var(--border);vertical-align:top;overflow-wrap:anywhere}
.ws-table th:first-child{width:62px}
.ws-table label{display:flex;gap:6px;align-items:flex-start;cursor:pointer;font-variant-numeric:tabular-nums}
.ws-src{white-space:pre-wrap;user-select:text;-webkit-user-select:text}
.ws-table small{display:block;color:var(--text-dim);font-size:11px;white-space:pre-line}
.ws-table small.bad{color:var(--danger)}
.ws-table textarea{box-sizing:border-box;display:block;width:100%;min-height:28px;padding:3px 6px;background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:3px;font:inherit;resize:vertical}
.ws-cut{margin-top:3px;align-items:center;flex-wrap:wrap;color:var(--text-dim);font-size:11.5px}
.bt .ws-cut select{flex:0 1 auto;width:auto;max-width:100%;margin:0;padding:1px 4px;color:var(--text);font-size:12px}
.ws-table tr[data-off] .ws-src{color:var(--text-dim)}
.ws-found{max-height:min(300px,38vh);overflow-y:auto;overscroll-behavior:contain;border:1px solid var(--border-soft);border-radius:4px}
.ws-found ul{margin:0;padding:0 8px;list-style:none}
.ws-found li{padding:4px 0;border-top:1px solid var(--border);overflow-wrap:anywhere}
.ws-found li:first-child{border-top:0}
.ws-found .at{display:block;color:var(--text-dim);font-size:11.5px}
.ws-found b{font-weight:600}
.ws .bt-foot{background:var(--bg-panel);padding-bottom:12px;margin-bottom:-12px}
@media (min-height:640px){.ws .bt-foot{position:sticky;bottom:-12px;z-index:4}.body:has(>.ws){scroll-padding-bottom:130px}}
@media (max-width:760px){.bt .ws-tools .bt-cell{flex:1 1 100%}.bt .ws-files{max-height:30vh}.ws-scroll{max-height:60vh}.ws-table th:first-child{width:52px}.ws-table th,.ws-table td{padding:4px}}
@media (pointer:coarse){.ws-table textarea,.bt .ws-tools select,.bt .ws-tools input[type=text]{min-height:44px;font-size:16px}.ws-cut select,.ws-table label,.ws .bt-head label{min-height:44px}}
`;

/** 표와 살펴볼 것을 한 번에 붙이는 줄의 수. 나머지는 「더 보기」로 이어 붙인다 */
const PAGE = 100;
/** 글꼴에 없는 글자를 적을 트루타입 글꼴들. 이름은 옮기지 않는다 */
const FONTS = ['Malgun Gothic', 'Arial', 'MS Gothic', 'SimSun', 'Microsoft JhengHei'];
const LIMITS = [1, 0.9, 0.8, 0.7, 0.6, 0.5];

type Shown = 'on' | 'blank' | 'broken' | 'alike' | 'all';
const SHOWN: Readonly<Record<Shown, string>> = { on: '옮길 줄', blank: '아직 옮기지 않은 줄', broken: '표시가 깨진 줄', alike: '띄어쓰기나 부호만 다른 줄', all: '모든 줄' };

/** 창을 닫아도 남는 것 */
interface Desk {
  set: WordSet;
  shown: Shown;
  book: string;
  /** 마지막으로 표를 들인 결과 */
  taken: TakenTable | null;
  /** 넣은 열린 도면 */
  opened: WeakMap<BatchFile, DocState>;
  relang?: () => void;
}
const desks = new WeakMap<App, Desk>();
function deskOf(app: App): Desk {
  let d = desks.get(app);
  if (!d) {
    d = { set: new WordSet(new EngineClient(new URL('fonts/noto-sans-kr/', document.baseURI).href)), shown: 'on', book: '', taken: null, opened: new WeakMap() };
    desks.set(app, d);
    const desk = d;
    document.getElementById('app')?.addEventListener('languagechange', () => desk.relang?.());
  }
  return d;
}

/** 내지 못했거나 내지 않은 까닭들(화면 언어) */
export function whyOf(f: WordFile): string[] {
  if (f.failure) return [f.failure.info.message, f.failure.info.hint].map(uiText).concat(f.failure.detail || []);
  const r = refusedOf(f);
  return r ? refusalText(r, f.sheet?.source, f.report?.warnings ?? []) : [];
}
const spans = (list: readonly string[], gap = ' · '): (HTMLElement | string)[] => list.flatMap((t, i) => (i ? [gap, h('span', {}, t)] : [h('span', {}, t)]));
/** 「{1} 쌓은 글 1/2」. 서식이 다른 토막은 여닫는 표시로 보인다 */
export const markText = (n: MarkNote, i: number): string => [n.kind === 'style' ? `{${i + 1}>…<${i + 1}}` : `{${i + 1}}`, uiText(MARKS[n.kind]), n.text].filter(Boolean).join(' ');

export function openWordSet(app: App): void {
  // 이미 열려 있으면 겹쳐 열지 않는다
  const open = document.querySelector<HTMLElement>('.dialog:has(.ws)');
  if (open) return open.focus({ preventScroll: true });
  const d = deskOf(app);
  const { set } = d;
  // 닫은 도면에는 적을 수 없다
  set.drop((f) => !!f.file.live && !app.docs.includes(d.opened.get(f.file)!));
  for (const [id, css] of [['bt-style', BATCH_STYLE], ['ws-style', STYLE]] as const) if (!document.getElementById(id)) document.head.append(h('style', { id }, css));

  const status = h('div', { class: 'bt-status', role: 'status' });
  const alert = h('div', { class: 'bt-alert', role: 'alert' });
  const button = (label: string, run: () => void, primary = false): HTMLButtonElement => h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`, onclick: run }, label) as HTMLButtonElement;
  const choice = (label: string, list: readonly (readonly [string, string])[], value: string, change: (v: string) => void, own = false): { el: HTMLElement; select: HTMLSelectElement } => {
    const select = h('select', {}, ...list.map(([v, t]) => h('option', { value: v, ...(own && !/[가-힣]/.test(t) ? { translate: 'no' } : {}) }, t))) as HTMLSelectElement;
    select.value = value;
    select.addEventListener('change', () => change(select.value));
    return { el: h('label', { class: 'bt-cell' }, h('span', {}, label), select), select };
  };
  let saving = false;
  const busy = (): boolean => !!set.doing || saving;

  // --- 도면 -------------------------------------------------------------------
  let note: string[] = [];
  const take = async (picked: Promise<{ file: File; path: string }[]> | { file: File; path: string }[]): Promise<void> => {
    const { files, other, bad } = await gather(await picked);
    if (busy()) return;
    set.add(files);
    note = [`도면 ${files.length}개를 넣었습니다.`, ...(other ? [`도면이 아닌 파일 ${other}개는 뺐습니다.`] : [])];
    status.replaceChildren(...spans(note, ' '));
    alert.replaceChildren(...(bad.length ? [h('span', {}, 'ZIP을 읽지 못했습니다:'), ' ', h('span', { translate: 'no' }, bad.join(', '))] : []));
    await set.read();
  };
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
  /** 지금 도면을 넣고 바로 읽는다 */
  const addOpen = button('열린 도면 넣기', () => {
    const st = app.active;
    if (!st || busy()) return;
    if (!set.files.some((f) => d.opened.get(f.file) === st)) {
      const file = liveFile(app, st);
      d.opened.set(file, st);
      set.add([file]);
    }
    note = [];
    alert.textContent = '';
    void set.read();
  });
  const clear = button('목록 비우기', () => {
    d.taken = null;
    set.clear();
    status.textContent = '목록을 비웠습니다.';
    addFiles.focus({ preventScroll: true });
  });
  const list = h('ul', { class: 'bt-list ws-files', 'aria-label': '글을 옮길 도면' });
  const none = h('li', { class: 'bt-none' }, 'DWG · DXF 파일이나 폴더, ZIP을 끌어 놓거나 「파일 추가…」로 고르십시오. 원본은 바꾸지 않고 새 파일로 냅니다.');
  const lines = new Map<number, { li: HTMLElement; state: HTMLElement; more: HTMLButtonElement; detail: HTMLElement; box: HTMLInputElement }>();
  const stateOf = (f: WordFile): string[] => {
    if (f.state === 'reading') return ['읽는 중…'];
    if (f.state === 'working') return ['쓰고 확인하는 중…'];
    if (f.state === 'failed') return [f.failure!.info.message];
    if (!f.sheet) return f.file.live ? [] : [formatBytes(f.file.size)];
    if (refusedOf(f)) return ['내지 않음'];
    const put = f.report?.words?.filter((l) => !l.why).length ?? 0;
    if (f.state === 'done' && set.fresh(f)) return [`넣은 글 ${put}곳`, '완료'];
    return [...(f.file.live ? ['열린 도면'] : []), `글 ${f.sheet.places.length}곳`];
  };
  const detailOf = (f: WordFile): HTMLElement[] => {
    const out = whyOf(f).map((t) => h('p', { translate: 'no' }, t));
    if (!f.sheet) return out;
    out.push(h('p', { class: 'at', translate: 'no' }, sourceLabel(f.sheet.source.format, f.sheet.source.version)));
    if (f.sheet.idle) out.push(h('p', {}, `놓이지 않은 블록 안의 글 ${f.sheet.idle}곳은 뽑지 않았습니다.`));
    if (f.sheet.xrefs.length) out.push(h('p', {}, h('span', {}, '외부 참조 안의 문자는 그 파일을 넣어야 바뀝니다.'), ' ', h('span', { translate: 'no' }, f.sheet.xrefs.join(', '))));
    if (f.report && f.out.length) out.push(h('p', {}, '새 파일을 다시 읽어, 넣은 글 말고는 처음 도면과 같은 것을 확인했습니다.'));
    return out;
  };
  const paint = (f: WordFile): void => {
    let line = lines.get(f.id);
    if (!line) {
      const [nameId, detailId] = [`ws-name-${f.id}`, `ws-detail-${f.id}`];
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
    line.more.hidden = !f.sheet && !f.failure;
    if (!line.detail.hidden) line.detail.replaceChildren(...detailOf(f));
  };

  // --- 글의 표 -----------------------------------------------------------------
  const scroll = h('div', { class: 'ws-scroll', tabindex: '0', role: 'group', 'aria-label': '옮길 글의 표' });
  const moreRows = h('button', { type: 'button', class: 'bt-more', onclick: () => addRows() });
  const tally = h('p', { class: 'bt-hint' });
  const told = h('div', { class: 'bt-hint' });
  let rows: WordRow[] = [];
  let shown = 0;
  let body: HTMLElement | null = null;
  const passes = (r: WordRow): boolean => (d.shown === 'all' || d.shown === 'alike' ? true : d.shown === 'broken' ? set.brokenOf(r).length > 0 : set.isOn(r) && (d.shown === 'on' || !set.textOf(r)));
  const placeNote = (r: WordRow): string => {
    const files = new Set(r.places.map((p) => p.file));
    const inner = r.places.filter((p) => (p.place.uses ?? 0) > 1).length;
    return [
      `${[...new Set(r.places.map((p) => p.place.kind))].map((k) => uiText(KIND_TEXT[k])).join(', ')} · ${uiFill('{0}곳', String(r.places.length))}${files.size > 1 ? ` · ${uiFill('도면 {0}개', String(files.size))}` : ''}`,
      ...(r.part ? [partText(r, uiText)] : []),
      ...((held) => (held.all ? [uiText(HELD)] : held.n ? [uiFill('{0}곳은 필드나 식이 정하거나 내용이 잠긴 글이라 바뀌지 않음', String(held.n))] : []))(heldOf(r)),
      ...((n) => (n ? [uiFill('잠긴 도면층에 {0}곳', String(n))] : []))(r.places.filter((p) => p.place.locked).length),
      ...(inner ? [uiFill('여러 곳에 놓인 블록 안의 글 {0}곳: 놓인 곳이 모두 바뀜', String(inner))] : []),
      ...r.notes.map(markText),
    ].join('\n');
  };
  /** 한 원문을 자리마다 다르게 옮길 수 있게 나누는 칸. 나눈 줄에서는 첫 줄에만 둔다 */
  const splitter = (r: WordRow): HTMLElement[] => {
    const ways = r.part && r.part.sub > 1 ? [] : set.ways(r);
    if (!ways.length) return [];
    const select = h('select', { 'aria-describedby': `ws-src-${noOf(r)}` }, h('option', { value: '' }, '나누지 않음'), ...ways.map(([by, n]) => h('option', { value: by, translate: 'no' }, `${uiText(SPLITS[by])} (${n})`))) as HTMLSelectElement;
    select.value = r.part?.by ?? '';
    select.addEventListener('change', () => {
      const by = select.value as SplitBy | '';
      set.split(r.key, by || null);
      paintGrid();
      paintBar();
      status.textContent = by ? `원문 하나를 ${set.rows().filter((x) => x.key === r.key).length}줄로 나눴습니다.` : '나눈 줄을 합쳤습니다. 글이 있는 첫 줄의 것을 씁니다.';
      // 표를 다시 지으면 고르던 칸이 사라진다
      scroll.querySelector<HTMLElement>(`[data-cut="${r.no}"]`)?.focus({ preventScroll: true });
    });
    select.dataset.cut = String(r.no);
    return [h('label', { class: 'ws-cut' }, h('span', {}, '자리마다 다르게'), select)];
  };
  const rowOf = (r: WordRow): HTMLElement => {
    const no = noOf(r);
    const srcId = `ws-src-${no}`;
    const box = h('input', { type: 'checkbox', 'aria-labelledby': srcId }) as HTMLInputElement;
    box.checked = set.isOn(r);
    const tr = h('tr', box.checked ? {} : { 'data-off': '' });
    box.addEventListener('change', () => {
      set.chosen.set(r.id, box.checked);
      tr.toggleAttribute('data-off', !box.checked);
      paintBar();
    });
    const bad = h('small', { class: 'bad', id: `ws-bad-${no}` });
    const text = h('textarea', { rows: String(Math.min(4, Math.max(1, r.key.split('\n').length))), autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': uiText('옮긴 글'), 'aria-describedby': `${srcId} ws-bad-${no}`, translate: 'no' }) as HTMLTextAreaElement;
    text.value = set.textOf(r);
    const mark = (): void => {
      const marks = set.brokenOf(r);
      bad.replaceChildren(...(marks.length ? [h('span', {}, '표시가 원문과 다름'), ': ', h('span', { translate: 'no' }, marks.join(' '))] : []));
      text.toggleAttribute('aria-invalid', marks.length > 0);
    };
    text.addEventListener('input', () => {
      set.set(r, text.value);
      if (text.value.trim() && !set.chosen.has(r.id)) [box.checked] = [true];
      tr.toggleAttribute('data-off', !box.checked);
      mark();
      paintBar();
    });
    mark();
    const match = d.shown === 'alike' ? [h('button', { type: 'button', class: 'bt-more', 'aria-describedby': srcId, onclick: () => {
      const n = set.unify(r);
      status.textContent = `다른 줄 ${n}개를 이 글로 맞췄습니다.`;
      scroll.querySelector<HTMLElement>(`[aria-describedby="${srcId}"]`)?.focus({ preventScroll: true });
    } }, '이 글로 맞추기')] : [];
    tr.append(h('td', {}, h('label', {}, box, h('span', { translate: 'no' }, no))), h('td', {}, h('div', { class: 'ws-src', id: srcId, translate: 'no' }, r.key), h('small', { translate: 'no' }, placeNote(r)), ...match, ...splitter(r)), h('td', {}, text, bad));
    return tr;
  };
  function addRows(): void {
    for (const r of rows.slice(shown, shown + PAGE)) body!.append(rowOf(r));
    shown = Math.min(rows.length, shown + PAGE);
    moreRows.hidden = shown >= rows.length;
    moreRows.textContent = `${rows.length - shown}개 더 보기`;
  }
  /** 표를 다시 짓는다. 보던 자리와 펴 둔 줄은 그대로다 */
  const paintGrid = (): void => {
    const [top, keep] = [scroll.scrollTop, Math.max(shown, 1)];
    rows = d.shown === 'alike' ? set.variants().flat() : set.rows().filter(passes);
    shown = 0;
    body = h('tbody', {});
    scroll.replaceChildren(h('table', { class: 'ws-table' }, h('thead', {}, h('tr', {}, ...['옮김', '원문', '옮긴 글'].map((t) => h('th', { scope: 'col' }, t)))), body));
    if (!rows.length) body.append(h('tr', {}, h('td', { colspan: '3' }, '보일 줄이 없습니다.')));
    do addRows();
    while (shown < Math.min(keep, rows.length));
    scroll.scrollTop = top;
    grid.hidden = books.hidden = insert.hidden = !set.rows().length;
  };
  const tongue = choice('옮길 말', Object.entries(TONGUES), set.options.tongue, (v) => {
    set.options.tongue = v as Tongue;
    paintAll();
  });
  const filter = choice('보일 줄', Object.entries(SHOWN), d.shown, (v) => {
    d.shown = v as Shown;
    paintGrid();
  });
  const tableOf = (): ReturnType<WordSet['table']> => set.table(uiText, markText);
  const xlsxOut = button('엑셀로 내보내기', () =>
    void guarded('표를 만드는 중…', async () => {
      const t = tableOf();
      const data = await writeXlsx([t.columns, ...t.rows], [7, 46, 46, 8, 28, 8, 14, 40], uiText('옮길 글'));
      download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiText('옮길글.xlsx'));
      return '표를 내보냈습니다. 「옮긴 글」 열만 채우고, 중괄호로 적은 표시는 지우지 마십시오.';
    }),
  );
  const csvOut = button('CSV로 내보내기', () => download(new Blob([toCsv(tableOf())], { type: 'text/csv;charset=utf-8' }), uiText('옮길글.csv')));
  const tableInput = h('input', { type: 'file', hidden: true, accept: '.xlsx,.csv,.tsv,.txt' }) as HTMLInputElement;
  tableInput.addEventListener('change', () => {
    const file = tableInput.files?.[0];
    tableInput.value = '';
    if (file) void takeSheet(file);
  });
  const tableIn = button('옮긴 표 들이기…', () => tableInput.click());
  /** 고른 표를 읽어 넘긴다. 읽지 못했으면 말한다 */
  const openSheet = async (file: File, use: (lines: string[][] | null) => void): Promise<void> => {
    status.textContent = alert.textContent = '';
    try {
      use(/\.xls[xm]$/i.test(file.name) ? await readXlsx(file) : parseCsv(decodeScript(new Uint8Array(await file.arrayBuffer())).text));
    } catch (e) {
      alert.textContent = `파일을 읽지 못했습니다: ${errText(e)}`;
    }
  };
  const takeSheet = (file: File): Promise<void> =>
    openSheet(file, (data) => {
      const r = data && set.take(data, uiText);
      if (!r) return void (alert.textContent = '이 도면들의 원문이 없는 표입니다. 「엑셀로 내보내기」나 「CSV로 내보내기」로 낸 표를 채워 넣으십시오.');
      d.taken = r;
      paintTaken();
      status.textContent = `옮긴 글 ${r.set}줄을 들였습니다.`;
    });
  /** 들인 표에서 살펴볼 것 */
  const paintTaken = (): void => {
    const r = d.taken;
    const part = (n: number, text: string, items: readonly string[]): HTMLElement[] => (n ? [h('details', {}, h('summary', {}, text), h('ul', {}, ...items.map((t) => h('li', { translate: 'no' }, t))))] : []);
    told.replaceChildren(
      ...(r
        ? [
            ...part(r.broken.length, `표시가 깨진 줄 ${r.broken.length}개는 넣지 않습니다.`, r.broken.map((b) => `${b.no}. ${b.source} — ${b.marks.join(' ')}`)),
            ...part(r.changed.length, `표를 뽑은 뒤 원문이 바뀐 줄 ${r.changed.length}개는 넣지 않습니다.`, r.changed.map((c) => `${c.no}. ${c.source} → ${c.now}`)),
            ...part(r.clash.length, `같은 원문에 다른 번역이 있는 줄 ${r.clash.length}개는 넣지 않습니다. 하나를 골라 적거나 「자리마다 다르게」로 나누십시오.`, r.clash.map((c) => `${c.source} — ${c.texts.join(' / ')}`)),
            ...part(r.apart.length, `나눈 자리가 도면에 없는 줄 ${r.apart.length}개는 뺐습니다.`, r.apart.map((c) => `${c.source} — ${c.where}`)),
            ...part(r.dated.length, `스프레드시트가 날짜나 줄인 수로 바꾼 것으로 보이는 옮긴 글 ${r.dated.length}개는 넣지 않습니다. 창에 직접 적으십시오.`, r.dated.map((c) => `${c.no}. ${c.source} — ${c.to}`)),
            ...(r.reshaped ? [h('p', {}, `스프레드시트가 원문을 수나 날짜로 바꾼 줄이 ${r.reshaped}개 있습니다. 옮긴 글도 그렇게 바뀌지 않았는지 보십시오.`)] : []),
            ...(r.blank ? [h('p', {}, `옮긴 글이 빈 줄 ${r.blank}개는 원문 그대로 둡니다.`)] : []),
            ...(r.missing ? [h('p', {}, `표에 없는 옮길 줄이 ${r.missing}개 있습니다.`)] : []),
            ...(r.strange ? [h('p', {}, `도면에 없는 원문 ${r.strange}줄은 뺐습니다.`)] : []),
          ]
        : []),
    );
  };
  const grid = h(
    'fieldset',
    {},
    h('legend', {}, '옮길 글'),
    h('p', { class: 'bt-hint' }, '앱이 번역하지 않습니다. 표를 내보내 옮긴 뒤 다시 들이거나, 여기에 바로 적으십시오. 도면과 글은 이 컴퓨터 밖으로 나가지 않습니다.'),
    h('div', { class: 'ws-tools' }, tongue.el, filter.el),
    h('div', { class: 'bt-bar' }, xlsxOut, csvOut, tableIn, tableInput),
    told,
    tally,
    scroll,
    h('div', {}, moreRows),
  );

  // --- 용어집 ------------------------------------------------------------------
  const bookPick = choice('용어집', [], '', (v) => {
    d.book = v;
    paintBar();
  }, true);
  const bookName = h('input', { type: 'text', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) as HTMLInputElement;
  bookName.addEventListener('input', () => paintBar());
  const bookSaid = h('div', { class: 'bt-hint' });
  const bookFill = button('빈 줄 채우기', () => {
    const { filled, differs, loose } = set.fill(wordBooks().find((b) => b.name === d.book)?.pairs ?? []);
    status.textContent = `용어집으로 ${filled}줄을 채웠습니다.`;
    bookSaid.replaceChildren(...(loose.length ? [h('details', { open: true }, h('summary', {}, `띄어쓰기나 부호만 다른 원문의 짝으로 채운 줄 ${loose.length}개`), listOf(loose))] : []), ...(differs.length ? [h('details', { open: true }, h('summary', {}, `용어집과 다르게 옮긴 줄 ${differs.length}개는 그대로 두었습니다.`), h('ul', {}, ...differs.map((x) => h('li', { translate: 'no' }, `${x.row.key} — ${set.textOf(x.row)} / ${x.book}`))))] : []));
  });
  const listOf = (rows: readonly WordRow[]): HTMLElement => h('ul', {}, ...rows.map((r) => h('li', { translate: 'no' }, `${r.key} — ${set.textOf(r)}`)));
  const bookNums = button('수만 다른 줄 채우기', () => {
    const got = set.fillNumbers(wordBooks().find((b) => b.name === d.book)?.pairs);
    status.textContent = got.length ? `수만 다른 글을 옮긴 꼴로 ${got.length}줄을 채웠습니다. 아래에서 확인하십시오.` : '수만 다른 글이 옮겨진 줄이 없습니다.';
    bookSaid.replaceChildren(...(got.length ? [h('details', { open: true }, h('summary', {}, `수를 바꿔 채운 줄 ${got.length}개`), listOf(got))] : []));
  });
  const bookOut = button('용어집 내보내기', () =>
    void guarded('표를 만드는 중…', async () => {
      const pairs = wordBooks().find((b) => b.name === d.book)?.pairs ?? [];
      const data = await writeXlsx([BOOK_COLUMNS.map(uiText), ...pairs], [46, 46], uiText('용어집'));
      download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${safeName(d.book)}.xlsx`);
      return `용어집의 짝 ${pairs.length}개를 내보냈습니다.`;
    }),
  );
  const bookInput = h('input', { type: 'file', hidden: true, accept: '.xlsx,.csv,.tsv,.txt' }) as HTMLInputElement;
  bookInput.addEventListener('change', () => {
    const file = bookInput.files?.[0];
    bookInput.value = '';
    if (!file) return;
    void openSheet(file, (lines) => {
      const pairs = lines ? bookPairs(lines, uiText) : [];
      if (!pairs.length) return void (alert.textContent = '원문과 옮긴 글의 두 열이 있는 표가 아닙니다.');
      put(bookName.value.trim() || file.name.slice(0, file.name.lastIndexOf('.')), pairs, 0);
    });
  });
  const bookIn = button('용어집 들이기…', () => bookInput.click());
  /** 짝들을 그 용어집에 넣고 말한다. apart = 자리마다 다르게 옮겨 뺀 원문의 수 */
  const put = (name: string, pairs: readonly (readonly [string, string])[], apart: number): void => {
    const r = addToBook(name, pairs);
    d.book = name;
    bookName.value = '';
    paintBooks();
    status.textContent = `용어집에 ${r.added}줄을 넣었습니다.`;
    alert.textContent = r.kept ? '' : NOT_KEPT;
    bookSaid.replaceChildren(
      ...(apart ? [h('p', {}, `자리마다 다르게 옮긴 원문 ${apart}개는 넣지 않았습니다.`)] : []),
      ...(r.broken.length ? [h('details', { open: true }, h('summary', {}, `표시가 원문과 다른 짝 ${r.broken.length}개는 넣지 않았습니다.`), h('ul', {}, ...r.broken.map(([a, b]) => h('li', { translate: 'no' }, `${a} — ${b}`))))] : []),
      ...(r.changed.length ? [h('details', { open: true }, h('summary', {}, `앞의 번역과 달라 새것으로 바꾼 줄 ${r.changed.length}개`), h('ul', {}, ...r.changed.map(([a, was, now]) => h('li', { translate: 'no' }, `${a} — ${was} → ${now}`))))] : []),
    );
  };
  const bookAdd = button('지금 짝을 용어집에 넣기', () => {
    const name = bookName.value.trim() || d.book;
    const pairs = set.pairs();
    put(name, pairs, new Set(set.said().map((x) => x.row.key)).size - pairs.length);
  });
  const bookDrop = button('용어집 지우기', () => {
    dropBook(d.book);
    d.book = '';
    paintBooks();
    status.textContent = '용어집을 지웠습니다.';
  });
  const books = h('fieldset', {}, h('legend', {}, '용어집'), h('p', { class: 'bt-hint' }, '원문과 옮긴 글의 짝을 이 브라우저에 두고 다른 도면에도 씁니다. 엑셀 파일로 내보내 다른 컴퓨터에서 들일 수 있습니다.'), h('div', { class: 'ws-tools' }, bookPick.el, bookFill, bookNums, bookOut, bookDrop), h('div', { class: 'ws-tools' }, h('label', { class: 'bt-cell' }, h('span', {}, '새 용어집의 이름'), bookName), bookAdd, bookIn, bookInput), bookSaid);
  const paintBooks = (): void => {
    const all = wordBooks();
    if (!all.some((b) => b.name === d.book)) d.book = all[0]?.name ?? '';
    bookPick.select.replaceChildren(...(all.length ? all.map((b) => h('option', { value: b.name, translate: 'no' }, `${b.name} (${b.pairs.length})`)) : [h('option', { value: '' }, '없음')]));
    bookPick.select.value = d.book;
    paintBar();
  };

  // --- 넣기 --------------------------------------------------------------------
  const { options } = set;
  const gapBox = h('input', { type: 'text', value: options.gap, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) as HTMLInputElement;
  gapBox.addEventListener('input', () => {
    options.gap = gapBox.value;
    paintFound();
    paintBar();
  });
  const changed = (): void => {
    gapCell.hidden = options.how !== 'beside' && options.how !== 'below';
    paintFound();
    paintBar();
  };
  const how = choice('넣는 법', Object.entries(HOWS), options.how, (v) => {
    options.how = v as InsertHow;
    changed();
  });
  const gapCell = h('label', { class: 'bt-cell' }, h('span', {}, '옆에 넣을 때 사이의 글'), gapBox);
  const limit = choice('넘치면 폭 줄이기', LIMITS.map((v) => [String(v), v === 1 ? '줄이지 않음' : `${v * 100}%까지`]), String(options.limit), (v) => {
    options.limit = Number(v);
    changed();
  });
  const font = choice('도면의 글꼴에 없는 글자', [['', '넣지 않고 말하기'], ['*', '그대로 넣기'], ...FONTS.map((f) => [f, f] as const)], options.font, (v) => {
    options.font = v;
    changed();
  }, true);
  const lockBox = h('input', { type: 'checkbox' }) as HTMLInputElement;
  lockBox.checked = options.locked;
  lockBox.addEventListener('change', () => {
    options.locked = lockBox.checked;
    changed();
  });
  const look = button('넣으면 어떻게 되는지 보기', () => {
    alert.textContent = '';
    void set.look();
  });
  const found = h('div', { class: 'ws-found', tabindex: '0', role: 'group', 'aria-label': '살펴볼 것', hidden: true });
  const counts = h('p', { class: 'bt-hint' });
  const moreFound = h('button', { type: 'button', class: 'bt-more', hidden: true, onclick: () => addFound() });
  let hits: { f: WordFile; l: NonNullable<NonNullable<WordFile['report']>['words']>[number] }[] = [];
  let laid = 0;
  const addFound = (): void => {
    const ul = found.querySelector('ul')!;
    for (const { f, l } of hits.slice(laid, laid + PAGE))
      ul.append(h('li', { translate: 'no' }, h('b', {}, noticeText(l, uiText, uiFill)), h('span', { class: 'at' }, [pathOf(f), l.inBlock ? `${uiText('블록')} ${l.place}` : l.place || uiText('모형'), uiText(KIND_TEXT[l.kind])].join(' · ')), `${l.before} → ${l.after}`));
    laid = Math.min(hits.length, laid + PAGE);
    moreFound.hidden = laid >= hits.length;
    moreFound.textContent = `${hits.length - laid}개 더 보기`;
  };
  /** 살펴볼 것. 고르기를 바꾸면 앞에 본 것은 지금의 것이 아니다 */
  const paintFound = (): void => {
    const said = set.said();
    const seen = set.files.filter((f) => (f.report ? f.report.words && set.looked(f, said) : f.put));
    hits = seen.flatMap((f) => linesOf(f).flatMap((l) => (noticesOf(l).length ? [{ f, l }] : [])));
    const n = (k: Notice): number => hits.filter((x) => noticesOf(x.l).includes(k)).length;
    const all = seen.reduce((s, f) => s + linesOf(f).length, 0);
    counts.replaceChildren(...(seen.length ? spans([`넣는 글 ${all - n('held')}곳`, ...(Object.keys(NOTICES) as Notice[]).flatMap((k) => (n(k) ? [`${uiText(NOTICES[k])} ${n(k)}`] : []))]) : []));
    found.replaceChildren(h('ul', {}));
    laid = 0;
    found.hidden = !hits.length;
    if (hits.length) addFound();
    else moreFound.hidden = true;
  };
  const insert = h(
    'fieldset',
    {},
    h('legend', {}, '도면에 넣기'),
    h('div', { class: 'ws-tools' }, how.el, gapCell, limit.el, font.el),
    h('label', { class: 'bt-check' }, lockBox, h('span', {}, '잠긴 도면층의 문자도 바꾸기')),
    h('p', { class: 'bt-hint' }, '넘치는 글은 옮긴 글의 폭만 고른 데까지 줄이고, 그래도 넘치면 줄이지 않고 넣은 뒤 아래에 적습니다. 한 줄 속성은 아래에 덧붙일 수 없어 옆에 넣습니다.'),
    h('div', { class: 'bt-bar' }, look),
    counts,
    found,
    h('div', {}, moreFound),
  );

  // --- 내기 --------------------------------------------------------------------
  const bar = h('progress', { max: '1', value: '0', hidden: true, 'aria-label': '진행' }) as HTMLProgressElement;
  const start = button('새 파일 만들기', () => {
    alert.textContent = '';
    void set.run();
  }, true);
  const into1 = button('열린 도면에 적기', () => {
    alert.textContent = '';
    void set.put();
  });
  const stop = button('멈추기', () => set.stop());
  async function guarded(doing: string, work: () => Promise<string>): Promise<void> {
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
  }
  const results = (): Blob => new Blob([toCsv(lineSheet(set.files, uiText, uiFill))], { type: 'text/csv;charset=utf-8' });
  const zip = button('ZIP으로 저장', () =>
    void guarded('ZIP 파일을 만드는 중…', async () => {
      const files = [...outputPaths(set.files), { name: uiText('넣은글.csv'), blob: results() }];
      const made = await zipBlobs(files, (n) => (bar.value = n / files.length));
      const name = uiText('옮긴도면');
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
  const sheet = button('넣은 글 CSV', () => download(results(), uiText('넣은글.csv')));

  function paintBar(): void {
    const on = busy();
    const said = set.said();
    const made = set.files.some((f) => f.out.length);
    // 낸 뒤에 더 고쳤으면 낸 파일은 지금의 표와 다르다
    const stale = set.files.some((f) => f.out.length && !set.fresh(f, said));
    const ready = set.ready(said);
    addFiles.disabled = addFolder.disabled = on;
    addOpen.disabled = on || !app.active;
    clear.disabled = saving || !set.files.length;
    grid.inert = books.inert = insert.inert = on;
    const all = set.rows();
    const want = all.filter(set.isOn);
    tally.textContent = all.length ? `글 ${all.length}줄 가운데 옮길 것 ${want.length}줄, 옮긴 것 ${said.length}줄` : '';
    xlsxOut.disabled = csvOut.disabled = tableIn.disabled = !all.length;
    bookFill.disabled = bookDrop.disabled = bookOut.disabled = !d.book;
    bookAdd.disabled = !said.length || !(bookName.value.trim() || d.book);
    look.disabled = !ready.some((f) => !set.looked(f, said));
    start.disabled = !ready.some((f) => !f.file.live && !set.fresh(f, said));
    start.hidden = into1.hidden = on;
    into1.hidden ||= !set.files.some((f) => f.file.live);
    into1.disabled = !ready.some((f) => f.file.live);
    stop.hidden = !set.doing;
    for (const b of [zip, into]) b.disabled = on || !made || stale;
    into.hidden = !picker;
    sheet.disabled = on || !set.files.some((f) => linesOf(f).length);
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
    paintTaken();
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
    { class: 'bt ws' },
    h('div', { class: 'bt-bar' }, addFiles, addFolder, addOpen, clear, one, folder),
    list,
    grid,
    books,
    insert,
    h('div', { class: 'bt-foot' }, bar, status, alert, h('div', { class: 'bt-bar' }, start, into1, stop, zip, into, sheet)),
  );
  guardKeys(root);
  root.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest('button');
    if (b && b !== stop) pressed = b;
  }, true);
  set.onChange = (f) => {
    if (!f) return paintAll();
    paint(f);
    if (set.doing) bar.value = set.finished / Math.max(1, set.todo);
  };
  set.onEnd = (what, stopped) => {
    const n = (keep: (f: WordFile) => unknown): number => set.files.filter(keep).length;
    const failed = n((f) => f.on && (f.state === 'failed' || refusedOf(f)));
    const said: string[] = [];
    if (stopped) said.push('멈췄습니다. 그때까지 낸 파일은 저장할 수 있습니다.');
    else if (what === 'read') {
      const all = set.rows();
      said.push(...note, `글 ${all.reduce((k, r) => k + r.places.length, 0)}곳을 ${all.length}줄로 모았습니다.`);
    } else if (what === 'put') said.push(`열린 도면에 글 ${set.files.reduce((k, f) => k + (f.put?.filter((l) => !l.why).length ?? 0), 0)}곳을 적었습니다. 명령 취소 한 번으로 되돌립니다.`, ...(hits.length ? [`살펴볼 것이 ${hits.length}곳 있습니다. 「도면에 넣기」의 목록에서 보십시오.`] : []));
    else if (what === 'look') said.push(hits.length ? `살펴볼 것이 ${hits.length}곳 있습니다. 「도면에 넣기」의 목록에서 보십시오.` : '넘치거나 넣지 못하는 글이 없습니다.');
    else said.push(`도면 ${n((f) => f.out.length)}개를 새 파일로 냈습니다.`, ...(hits.length ? [`살펴볼 것이 ${hits.length}곳 있습니다. 「도면에 넣기」의 목록에서 보십시오.`] : []));
    if (failed && !stopped) said.push(`${failed}개는 낼 수 없습니다. 까닭은 목록에 있습니다.`);
    status.replaceChildren(...spans(said, ' '));
    // 창을 닫아 두었으면 명령행에 알린다
    if (!root.isConnected) app.cmd.print(said.map(uiText).join(' '), 'res');
  };
  const back = dialog('두 말 도면', root, [{ label: '닫기' }]);
  (back.querySelector('.dialog') as HTMLElement | null)?.style.setProperty('width', 'min(1080px, 100%)');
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
  changed();
  paintBooks();
  paintAll();
  if (set.files.some((f) => f.out.length) && !set.doing) status.textContent = '앞서 낸 파일이 남아 있습니다.';
  (set.files.length ? scroll : addFiles).focus({ preventScroll: true });
  // 창을 닫은 사이에 고친 열린 도면은 다시 읽는다
  if (set.files.some(set.stale)) void set.read();
}
