/**
 * 여러 도면 바꾸기 창(DWGCONVERT — 790차): 왼쪽에 파일 목록, 오른쪽에 할 일(형식 · 글 · 속성 · PDF). 셈과 차례는 batchrun.ts가 한다.
 * 창을 닫아도 일은 이어지고, 다시 열면 같은 목록과 결과가 보인다. 목록과 결과는 이 탭에만 있다
 */
import { MEMORY_TEXT, isMemoryFailure } from './openerror';
import { COLOR_LABEL, type PdfTarget, RANGE_LABEL, pdfTarget } from '../convert/pdf-rules';
import { DWG_TARGETS, DXF_TARGETS, lossSummary, sourceLabel, targetOf } from '../convert/rules';
import { type DrawingChange, type DrawingEdits, changedCount, leftCount } from '../edit/batch/job';
import type { FindKind } from '../edit/annot/textslots';
import { toCsv } from '../edit/extract';
import { zipBlobs } from '../edit/transmit/zip';
import { columnName } from '../edit/table/model';
import type { App } from './app';
import { type BatchPlan, type BatchRow, BatchRun, changeSheet, dropped, gather, idlePlan, nothingToEdit, outputPaths, resultSheet, saveInto } from './batchrun';
import { DRAWING_ACCEPT } from './drawingfiles';
import { EngineClient } from './engine';
import { download } from './export';
import { errText } from './filetext';
import { uiFill, uiText } from './i18n-text';
import { saveLossParts } from './saveloss';
import { FIND_KINDS } from './textedit/findreplace';
import { dialog, formatBytes, guardKeys, h } from './ui/dom';

/** 여러 도면을 다루는 창들의 모양. 여러 도면 비교(compareset-ui.ts)와 표제란 고치기(titleset-ui.ts)도 쓴다 */
export const BATCH_STYLE = `
.bt{display:flex;flex-direction:column;gap:10px;min-width:0;font-size:12.5px;word-break:keep-all;overflow-wrap:anywhere}
.bt-cols{display:flex;gap:14px;align-items:stretch;min-width:0}
.bt-files{flex:1.35;min-width:0;display:flex;flex-direction:column;gap:6px}
.bt-jobs{flex:1;min-width:0;display:flex;flex-direction:column;gap:10px;max-height:min(520px,58vh);overflow-y:auto;overscroll-behavior:contain;padding-right:4px}
.bt-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.bt-list{flex:1;min-height:180px;max-height:min(480px,52vh);overflow-y:auto;overscroll-behavior:contain;margin:0;padding:0;list-style:none;border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input)}
.bt-list.over{outline:2px dashed var(--accent);outline-offset:-4px}
.bt-none{padding:26px 14px;text-align:center;color:var(--text-dim);line-height:1.6}
.bt-row{border-bottom:1px solid var(--border)}
.bt-head{display:flex;align-items:center;gap:8px;padding:3px 6px 3px 8px;min-height:30px}
.bt-head label{flex:1;min-width:0;display:flex;align-items:center;gap:7px;cursor:pointer}
.bt-head label span{min-width:0;overflow-wrap:anywhere}
.bt-state{flex:none;max-width:48%;text-align:end;color:var(--text-dim);font-variant-numeric:tabular-nums}
.bt-row[data-state=failed] .bt-state{color:var(--danger)}
.bt-more{flex:none;min-width:56px;min-height:26px;padding:0 6px;border:1px solid var(--border-soft);border-radius:4px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.bt-more:hover{background:var(--bg-hover)}
.bt-detail{padding:2px 10px 8px 30px;line-height:1.5;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text}
.bt-detail p{margin:2px 0}
.bt-detail ul{margin:4px 0;padding:0;list-style:none}
.bt-detail li{padding:3px 0;border-top:1px solid var(--border)}
.bt-detail .at{color:var(--text-dim);font-size:11.5px}
.bt-detail del{color:var(--text-dim)}
.bt-detail ins{text-decoration:none;font-weight:600}
.bt fieldset{margin:0;padding:8px 10px 10px;border:1px solid var(--border-soft);border-radius:4px;display:flex;flex-direction:column;gap:6px;min-width:0}
.bt legend{padding:0 4px;font-weight:600}
.bt input[type=text],.bt select{box-sizing:border-box;width:100%;min-width:0;min-height:28px;padding:2px 6px;background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:4px;font:inherit}
.bt-rule{display:flex;flex-wrap:wrap;align-items:flex-end;gap:4px 6px}
.bt-cell{flex:1 1 90px;min-width:0;display:block;font-size:11.5px;color:var(--text-dim)}
.bt-cell input[type=text]{margin-top:2px;color:var(--text);font-size:12.5px}
.bt-rule button{flex:none;min-width:30px;min-height:28px;padding:0;border:1px solid var(--border-soft);border-radius:4px;background:transparent;color:inherit;cursor:pointer}
.bt-check{display:flex;align-items:center;gap:6px;min-height:24px;cursor:pointer}
.bt-checks{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:0 10px}
.bt-hint{margin:0;color:var(--text-dim);font-size:11.5px;line-height:1.45}
.bt-foot{display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--border);padding-top:8px}
.bt-foot progress{width:100%}
.bt-status{min-height:18px;line-height:1.45}
.bt-alert{color:var(--danger);line-height:1.45}
.bt [hidden]{display:none}
@media (max-width:760px){
 .bt-cols{flex-direction:column}
 .bt-jobs,.bt-list{max-height:none}
 .bt-list{min-height:120px;max-height:46vh}
}
@media (pointer:coarse){
 .bt input[type=text],.bt select{min-height:44px;font-size:16px}
 .bt-cell{flex-basis:120px}
 .bt-rule button,.bt-more,.bt-check,.bt-head{min-height:44px}
 .bt-rule button{min-width:44px}
}
`;

/** 자세히 보기에 한 번에 붙이는 글의 수. 나머지는 「더 보기」로 이어 붙인다 */
const PAGE = 100;

/** 창을 닫아도 남는 것: 차례와 적던 할 일 */
interface Desk {
  run: BatchRun;
  finds: { find: string; to: string }[];
  attribs: { block: string; tag: string; value: string }[];
  matchCase: boolean;
  wholeWord: boolean;
  kinds: Set<FindKind>;
  blocks: boolean;
  locked: boolean;
  /** 형식 고르기의 값: same, none, dwg-AC1032 꼴 */
  format: string;
  pdf: boolean;
  range: string;
  color: string;
  /** 크기의 수와 이미 그린 문자를 새 화면 언어로(열린 창이 넣는다) */
  relang?: () => void;
}

const desks = new WeakMap<App, Desk>();

function deskOf(app: App): Desk {
  let d = desks.get(app);
  if (!d) {
    const run = new BatchRun(new EngineClient(new URL('fonts/noto-sans-kr/', document.baseURI).href));
    d = { run, finds: [{ find: '', to: '' }], attribs: [{ block: '', tag: '', value: '' }], matchCase: true, wholeWord: false, kinds: new Set(FIND_KINDS.map((k) => k.key)), blocks: true, locked: false, format: 'same', pdf: false, range: 'layouts', color: 'drawing' };
    desks.set(app, d);
    const desk = d;
    document.getElementById('app')?.addEventListener('languagechange', () => desk.relang?.());
  }
  return d;
}

export function editsOf(d: Omit<Desk, 'run' | 'relang'>): DrawingEdits | null {
  const edits: DrawingEdits = {
    attribs: d.attribs.filter((r) => r.tag.trim()),
    finds: d.finds.filter((r) => r.find).map((r) => ({ ...r, matchCase: d.matchCase, wholeWord: d.wholeWord })),
    kinds: FIND_KINDS.map((k) => k.key).filter((k) => d.kinds.has(k)),
    blocks: d.blocks,
    locked: d.locked,
  };
  return nothingToEdit(edits) ? null : edits;
}

export function planOf(d: Omit<Desk, 'run' | 'relang'>): BatchPlan {
  const pdf: PdfTarget | null = d.pdf ? pdfTarget(d.range, d.color) : null;
  const to = targetOf(d.format);
  return { edits: editsOf(d), target: d.format === 'none' ? null : to ? { format: to.format, version: to.version } : 'same', pdf };
}

/** 바뀐 글이 어디의 무엇인지. 여러 도면 표제란 고치기(titleset-ui.ts)도 쓴다 */
export function wordsOf(c: DrawingChange): { place: string; what: string; why: string } {
  const place = c.inBlock ? uiFill('블록 {0}', c.place) : c.place || uiText('모형');
  const kind = c.kind === 'text' ? (c.form === 'mtext' ? '여러 줄 문자' : '문자') : c.kind === 'dim' ? '치수' : c.kind === 'mleader' ? '다중 지시선' : '';
  const what = c.kind === 'attrib' ? uiFill(c.form === 'constant' ? '상수 속성 {0}' : '속성 {0}', c.tag ?? '') + (c.block && !c.inBlock ? ` (${c.block})` : '') : c.cell ? uiFill('표 {0}', `${columnName(c.cell.c)}${c.cell.r + 1}`) : uiText(kind);
  const why = c.why === 'field' ? '필드나 식이 정하는 문자라 그대로 둠' : c.why === 'locked' ? '잠긴 도면층이라 그대로 둠' : c.why === 'cell' ? '내용을 잠근 셀이라 그대로 둠' : '';
  return { place, what, why: why && uiText(why) };
}

/** 줄의 상태 글 조각들 */
function stateOf(r: BatchRow): string[] {
  const report = r.report ?? (r.state === 'looked' ? r.seen : undefined);
  const [n, left] = report ? [changedCount(report.changes), leftCount(report.changes)] : [0, 0];
  if (r.state === 'reading') return ['읽는 중…'];
  if (r.state === 'working') return ['바꾸는 중…'];
  if (r.state === 'failed') return [r.failure!.info.message];
  if (r.state === 'new') return [formatBytes(r.file.size)];
  const rest = left ? [`그대로 두는 문자 ${left}곳`] : [];
  if (r.state === 'looked') return [n ? `바뀔 문자 ${n}곳` : '바뀔 문자 없음', ...rest];
  const loss = lossSummary(report?.warnings ?? []);
  return [
    ...(r.out.length ? [] : ['바꿀 문자가 없음']),
    ...(n ? [`바꾼 문자 ${n}곳`] : []),
    ...rest,
    ...(loss.dropped ? [`빠진 객체 ${loss.dropped}개`] : []),
    ...(loss.converted ? [`바뀐 객체 ${loss.converted}개`] : []),
    ...(r.pages ? [`PDF ${r.pages}쪽`] : []),
    ...(r.out.length ? ['완료'] : []),
  ];
}

const parts = (list: readonly string[], gap = ' · '): (HTMLElement | string)[] => list.flatMap((t, i) => (i ? [gap, h('span', {}, t)] : [h('span', {}, t)]));

const hasDetail = (r: BatchRow): boolean => !!(r.failure || r.report || r.seen || r.notes.length);
/** 줄의 자세한 내용 */
function detailOf(r: BatchRow): HTMLElement[] {
  const report = r.report ?? r.seen;
  const out: HTMLElement[] = [];
  if (r.failure) {
    out.push(h('p', {}, r.failure.info.hint));
    if (r.failure.detail) out.push(h('p', { lang: 'en', translate: 'no' }, r.failure.detail));
  }
  for (const t of r.notes) out.push(h('p', {}, t));
  if (!report) return out;
  const { source, wrote } = report;
  out.push(h('p', { class: 'at', translate: 'no' }, [sourceLabel(source.format, source.version), ...(wrote ? [sourceLabel(wrote.format, wrote.version)] : [])].join(' → ')));
  for (const l of lossSummary(report.warnings).losses) out.push(h('p', {}, ...saveLossParts(l).map((x) => h('span', x.keep ? { translate: 'no' } : {}, x.text))));
  for (const w of report.read) out.push(h('p', {}, h('span', {}, w.message), ...(w.count ? [h('span', { translate: 'no' }, ` (${w.count})`)] : [])));
  if (report.xrefs.length) out.push(h('p', {}, h('span', {}, '외부 참조 안의 문자는 그 파일을 넣어야 바뀝니다.'), ' ', h('span', { translate: 'no' }, report.xrefs.join(', '))));
  const { changes } = report;
  if (!changes.length) return out;
  const list = h('ul', {});
  const more = h('button', { type: 'button', class: 'bt-more', onclick: () => add() });
  let shown = 0;
  const add = (): void => {
    for (const c of changes.slice(shown, shown + PAGE)) {
      const { place, what, why } = wordsOf(c);
      list.append(h('li', { translate: 'no' }, h('div', { class: 'at' }, [place, what, ...(c.n > 1 ? [`×${c.n}`] : []), ...(why ? [why] : [])].join(' · ')), h('del', {}, c.before), ' → ', h('ins', {}, c.after)));
    }
    shown = Math.min(changes.length, shown + PAGE);
    more.hidden = shown >= changes.length;
    more.textContent = `${changes.length - shown}개 더 보기`;
  };
  add();
  out.push(list, more);
  return out;
}

export type Picker = (o: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;

export function openBatch(app: App): void {
  // 이미 열려 있으면 겹쳐 열지 않는다
  const open = document.querySelector<HTMLElement>('.dialog:has(.bt)');
  if (open) return open.focus({ preventScroll: true });
  const d = deskOf(app);
  const { run } = d;
  if (!document.getElementById('bt-style')) document.head.append(h('style', { id: 'bt-style' }, BATCH_STYLE));

  // --- 파일 -------------------------------------------------------------------
  const list = h('ul', { class: 'bt-list', 'aria-label': '바꿀 도면' }) as HTMLUListElement;
  const lines = new Map<number, { li: HTMLLIElement; state: HTMLElement; more: HTMLButtonElement; detail: HTMLElement; check: HTMLInputElement; key: string }>();
  const none = h('li', { class: 'bt-none' }, 'DWG · DXF 파일이나 폴더, ZIP을 끌어 놓거나 「파일 추가…」로 고르십시오. 원본은 바꾸지 않고 새 파일로 냅니다.');
  const status = h('div', { class: 'bt-status', role: 'status' });
  const alert = h('div', { class: 'bt-alert', role: 'alert' });
  let saving = false;

  const take = async (picked: Promise<{ file: File; path: string }[]> | { file: File; path: string }[]): Promise<void> => {
    const { files, other, bad } = await gather(await picked);
    run.add(files);
    status.replaceChildren(...parts([`도면 ${files.length}개를 넣었습니다.`, ...(other ? [`도면이 아닌 파일 ${other}개는 뺐습니다.`] : [])], ' '));
    alert.replaceChildren(...(bad.length ? [h('span', {}, 'ZIP을 읽지 못했습니다:'), ' ', h('span', { translate: 'no' }, bad.join(', '))] : []));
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
  const button = (label: string, run: () => void, primary = false): HTMLButtonElement => h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`, onclick: run }, label) as HTMLButtonElement;
  const addFiles = button('파일 추가…', () => one.click());
  const addFolder = button('폴더 추가…', () => folder.click());
  const clear = button('목록 비우기', () => {
    run.clear();
    status.textContent = '목록을 비웠습니다.';
    addFiles.focus({ preventScroll: true });
  });

  const paint = (r: BatchRow): void => {
    let line = lines.get(r.id);
    if (!line) {
      const [nameId, detailId] = [`bt-name-${r.id}`, `bt-detail-${r.id}`];
      const check = h('input', { type: 'checkbox', 'aria-labelledby': nameId }) as HTMLInputElement;
      check.addEventListener('change', () => {
        r.on = check.checked;
        paintBar();
      });
      const state = h('span', { class: 'bt-state' });
      const detail = h('div', { class: 'bt-detail', id: detailId, hidden: true });
      const more = h('button', { type: 'button', class: 'bt-more', 'aria-expanded': 'false', 'aria-controls': detailId, 'aria-describedby': nameId, hidden: true }, '자세히') as HTMLButtonElement;
      more.addEventListener('click', () => {
        detail.hidden = !detail.hidden;
        more.setAttribute('aria-expanded', String(!detail.hidden));
        detail.replaceChildren(...(detail.hidden ? [] : detailOf(r)));
      });
      const li = h('li', { class: 'bt-row' }, h('div', { class: 'bt-head' }, h('label', {}, check, h('span', { id: nameId, translate: 'no' }, [r.file.folder, r.file.name].filter(Boolean).join('/'))), state, more), detail) as HTMLLIElement;
      lines.set(r.id, (line = { li, state, more, detail, check, key: '' }));
      list.append(li);
    }
    const words = stateOf(r);
    const pct = (r.state === 'reading' || r.state === 'working') && r.progress > 0 ? ` ${Math.round(r.progress * 100)}%` : '';
    const key = `${r.state} ${words.join('|')}${pct}`;
    line.check.checked = r.on;
    if (key === line.key) return;
    line.key = key;
    line.li.dataset.state = r.state;
    line.state.replaceChildren(...parts(words), pct);
    line.more.hidden = !hasDetail(r);
    if (!line.detail.hidden) line.detail.replaceChildren(...detailOf(r));
  };
  const paintAll = (): void => {
    const ids = new Set(run.rows.map((r) => r.id));
    for (const [id, { li }] of lines)
      if (!ids.has(id)) {
        li.remove();
        lines.delete(id);
      }
    none.remove();
    if (!run.rows.length) list.append(none);
    for (const r of run.rows) paint(r);
    paintBar();
  };

  // --- 할 일 ------------------------------------------------------------------
  const changed = (): void => {
    run.forget();
    paintBar();
  };
  const field = (label: string, value: string, set: (v: string) => void, more: Record<string, string> = {}): HTMLElement => {
    const input = h('input', { type: 'text', value, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', ...more }) as HTMLInputElement;
    input.addEventListener('input', () => {
      set(input.value);
      changed();
    });
    return h('label', { class: 'bt-cell' }, h('span', {}, label), input);
  };
  const check = (label: string, on: boolean, set: (v: boolean) => void): HTMLElement => {
    const input = h('input', { type: 'checkbox' }) as HTMLInputElement;
    input.checked = on;
    input.addEventListener('change', () => {
      set(input.checked);
      changed();
    });
    return h('label', { class: 'bt-check' }, input, h('span', {}, label));
  };
  const select = (label: string, value: string, options: [string, string, boolean?][], set: (v: string) => void): HTMLSelectElement => {
    const s = h('select', { 'aria-label': label }, ...options.map(([v, t, keep]) => h('option', { value: v, ...(keep ? { translate: 'no' } : {}) }, t))) as HTMLSelectElement;
    s.value = value;
    s.addEventListener('change', () => {
      set(s.value);
      paintBar();
    });
    return s;
  };
  /** 규칙의 줄들. 마지막 하나는 지우면 비운다 */
  function rules<T extends object>(rows: T[], blank: () => T, line: (r: T) => HTMLElement[]): HTMLElement {
    const box = h('div', { style: 'display:flex;flex-direction:column;gap:4px' });
    const draw = (focus = -1): void => {
      box.replaceChildren(
        ...rows.map((r, i) =>
          h('div', { class: 'bt-rule' }, ...line(r), h('button', { type: 'button', 'aria-label': '규칙 지우기', title: '규칙 지우기', onclick: () => remove(i) }, '✕')),
        ),
      );
      box.children[focus]?.querySelector('input')?.focus({ preventScroll: true });
    };
    const remove = (i: number): void => {
      rows.splice(i, 1);
      if (!rows.length) rows.push(blank());
      draw(Math.min(i, rows.length - 1));
      changed();
    };
    draw();
    const add = button('규칙 추가', () => {
      rows.push(blank());
      draw(rows.length - 1);
    });
    return h('div', { style: 'display:flex;flex-direction:column;gap:6px;align-items:stretch' }, box, h('div', {}, add));
  }
  // 열어 둔 도면의 블록 이름과 태그를 적을 때 보여 준다
  const defs = [...(app.active?.doc.blocks.values() ?? [])].flatMap((b) => b.entities.flatMap((e) => (e.type === 'ATTDEF' && 'tag' in e ? [{ block: b.name, tag: e.tag }] : [])));
  const hints = (id: string, words: Iterable<string>): HTMLElement => h('datalist', { id }, ...[...new Set(words)].map((value) => h('option', { value })));
  const jobs = h(
    'div',
    { class: 'bt-jobs' },
    h(
      'fieldset',
      {},
      h('legend', {}, '파일 형식'),
      select(
        '파일 형식',
        d.format,
        [['same', '읽은 형식 그대로'], ...[...DWG_TARGETS, ...DXF_TARGETS].map((t): [string, string, boolean] => [t.value, t.label, true]), ['none', '도면은 내지 않음(PDF만)']],
        (v) => (d.format = v),
      ),
    ),
    h(
      'fieldset',
      {},
      h('legend', {}, '문자 찾아 바꾸기'),
      rules(d.finds, () => ({ find: '', to: '' }), (r) => [field('찾을 문자', r.find, (v) => (r.find = v)), field('대치할 문자', r.to, (v) => (r.to = v))]),
      h('div', { class: 'bt-checks' }, check('대소문자 일치', d.matchCase, (v) => (d.matchCase = v)), check('전체 단어만 찾기', d.wholeWord, (v) => (d.wholeWord = v)), ...FIND_KINDS.map((k) => check(k.label, d.kinds.has(k.key), (v) => void (v ? d.kinds.add(k.key) : d.kinds.delete(k.key))))),
      check('블록 정의 안의 문자도 바꾸기', d.blocks, (v) => (d.blocks = v)),
      check('잠긴 도면층의 문자도 바꾸기', d.locked, (v) => (d.locked = v)),
    ),
    h(
      'fieldset',
      {},
      h('legend', {}, '속성 값 바꾸기'),
      rules(
        d.attribs,
        () => ({ block: '', tag: '', value: '' }),
        (r) => [field('블록 이름', r.block, (v) => (r.block = v), { list: 'bt-blocks' }), field('태그', r.tag, (v) => (r.tag = v), { list: 'bt-tags' }), field('새 값', r.value, (v) => (r.value = v))],
      ),
      h('p', { class: 'bt-hint' }, '블록 이름을 비우면 모든 블록에서 그 태그를 바꿉니다. 글로 적은 표제란에서는 칸의 이름을 태그로 봅니다(짐작 — 「바뀔 문자 보기」로 확인하십시오). 문자 찾아 바꾸기보다 먼저 합니다.'),
      hints('bt-blocks', defs.map((x) => x.block)),
      hints('bt-tags', defs.map((x) => x.tag)),
    ),
    h(
      'fieldset',
      {},
      h('legend', {}, 'PDF'),
      check('PDF로도 내기', d.pdf, (v) => (d.pdf = v)),
      select('출력 범위', d.range, Object.entries(RANGE_LABEL) as [string, string][], (v) => (d.range = v)),
      select('색', d.color, Object.entries(COLOR_LABEL) as [string, string][], (v) => (d.color = v)),
    ),
  );

  // --- 하기와 저장 --------------------------------------------------------------
  const bar = h('progress', { max: '1', value: '0', 'aria-label': '진행', hidden: true }) as HTMLProgressElement;
  const look = button('바뀔 문자 보기', () => {
    const edits = editsOf(d);
    if (edits) void run.look(edits);
  });
  const start = button('바꾸기 시작', () => {
    alert.textContent = '';
    void run.run(planOf(d));
  }, true);
  const stop = button('멈추기', () => run.stop());
  const guarded = async (doing: string, work: () => Promise<string>): Promise<void> => {
    if (saving) return;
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
  const csv = (): Blob => new Blob([toCsv(resultSheet(run.rows, uiText))], { type: 'text/csv;charset=utf-8' });
  const zip = button('ZIP으로 저장', () =>
    void guarded('ZIP 파일을 만드는 중…', async () => {
      const files = [...outputPaths(run.rows), { name: uiText('결과.csv'), blob: csv() }];
      const made = await zipBlobs(files, (n) => (bar.value = n / files.length));
      const name = uiText('바꾼도면');
      made.forEach((b, i) => download(b, made.length > 1 ? `${name}-${i + 1}.zip` : `${name}.zip`));
      return made.length > 1 ? `4GB가 넘어 ZIP ${made.length}개로 나눠 저장했습니다.` : 'ZIP 파일을 저장했습니다.';
    }),
  );
  const picker = (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker?.bind(window);
  const into = button('폴더에 저장…', () =>
    void guarded('폴더에 저장하는 중…', async () => {
      const root = await picker!({ mode: 'readwrite' });
      const files = outputPaths(run.rows);
      const n = await saveInto(root, files, (k) => (bar.value = k / files.length));
      return `파일 ${n}개를 저장했습니다. 같은 이름의 파일은 덮어쓰지 않습니다.`;
    }),
  );
  const sheet = button('결과 CSV', () => download(csv(), uiText('결과.csv')));
  const words = button('바뀐 문자 CSV', () => download(new Blob([toCsv(changeSheet(run.rows, uiText, wordsOf))], { type: 'text/csv;charset=utf-8' }), uiText('바뀐문자.csv')));

  function paintBar(): void {
    const { doing } = run;
    const busy = !!doing || saving;
    const on = run.rows.filter((r) => r.on).length;
    const made = run.rows.some((r) => r.out.length);
    for (const b of [addFiles, addFolder]) b.disabled = busy;
    clear.disabled = saving || !run.rows.length;
    look.disabled = busy || !on || !editsOf(d);
    start.disabled = busy || !on || idlePlan(planOf(d));
    stop.hidden = !doing;
    look.hidden = start.hidden = !!doing;
    for (const b of [zip, into]) b.disabled = busy || !made;
    into.hidden = !picker;
    sheet.disabled = busy || !run.rows.some((r) => r.state === 'done' || r.state === 'failed');
    words.disabled = busy || !run.rows.some((r) => (r.report ?? r.seen)?.changes.length);
    jobs.inert = busy;
    bar.hidden = !busy;
    if (doing) bar.value = run.todo ? run.finished / run.todo : 0;
    keepFocus();
  }
  /** 누른 단추가 꺼지거나 숨으면 초점이 창 밖으로 빠져 Esc와 Tab이 듣지 않는다: 도는 동안은 「멈추기」로, 끝나면 누른 단추로 돌린다 */
  let pressed: HTMLButtonElement | null = null;
  const lost = (b: HTMLButtonElement): boolean => b.disabled || !!b.hidden;
  function keepFocus(): void {
    const now = document.activeElement;
    if (!pressed || !body.isConnected || (now && now !== document.body && !(now instanceof HTMLButtonElement && body.contains(now) && (lost(now) || now === stop)))) return;
    const to = run.doing ? stop : [pressed, start, look, addFiles].find((b) => !lost(b));
    if (to && to !== now) to.focus({ preventScroll: true });
  }
  const ended = (what: 'look' | 'run', stopped: boolean): void => {
    const rows = run.rows.filter((r) => r.on);
    const failed = rows.filter((r) => r.state === 'failed').length;
    const lines: string[] = [];
    if (stopped) lines.push('멈췄습니다. 그때까지 낸 파일은 저장할 수 있습니다.');
    else if (what === 'look') lines.push(`도면 ${rows.length - failed}개를 보았습니다. 바뀔 문자는 모두 ${rows.reduce((n, r) => n + changedCount(r.seen?.changes ?? []), 0)}곳입니다.`);
    else lines.push(`도면 ${rows.length}개 가운데 ${rows.filter((r) => r.out.length).length}개를 새 파일로 냈습니다.`);
    if (failed) lines.push(`${failed}개는 하지 못했습니다. 까닭은 목록에 있습니다.`);
    status.replaceChildren(...parts(lines, ' '));
    // 창을 닫아 두었으면 명령행에 알린다
    if (!body.isConnected) app.cmd.print(lines.map(uiText).join(' '), 'res');
  };

  const body = h(
    'div',
    { class: 'bt' },
    h('div', { class: 'bt-cols' }, h('div', { class: 'bt-files' }, h('div', { class: 'bt-bar' }, addFiles, addFolder, clear, one, folder), list), jobs),
    h('div', { class: 'bt-foot' }, bar, status, alert, h('div', { class: 'bt-bar' }, look, start, stop, zip, into, sheet, words)),
  );
  guardKeys(body);
  body.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest('button');
    if (b && b !== stop) pressed = b;
  }, true);
  run.onChange = (r) => {
    if (!r) return paintAll();
    paint(r);
    if (run.doing) bar.value = run.finished / run.todo;
  };
  run.onEnd = ended;
  const back = dialog('여러 도면 바꾸기', body, [{ label: '닫기' }]);
  (back.querySelector('.dialog') as HTMLElement | null)?.style.setProperty('width', 'min(1080px, 100%)');
  // 창 어디에 놓아도 받는다. 뒤의 편집기가 도면으로 열지 않게 여기서 그친다
  for (const type of ['dragenter', 'dragover', 'dragleave', 'drop'] as const)
    back.addEventListener(type, (ev) => {
      if (![...(ev.dataTransfer?.types ?? [])].includes('Files')) return;
      ev.preventDefault();
      ev.stopPropagation();
      list.classList.toggle('over', type === 'dragenter' || type === 'dragover');
      if (type === 'drop' && !run.doing && !saving) void take(dropped(ev.dataTransfer!));
    });
  d.relang = () => {
    for (const l of lines.values()) l.key = '';
    paintAll();
  };
  paintAll();
  if (run.rows.some((r) => r.out.length) && !run.doing) status.textContent = '앞서 낸 파일이 남아 있습니다.';
  (run.rows.length ? list : addFiles).focus?.({ preventScroll: true });
}
