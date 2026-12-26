/**
 * 여러 도면 수량 창(QTYSET)과 도면 목록표(SHEETLIST — 794차): 도면들을 넣으면 블록 · 길이 · 넓이 · 문자의 수량을 한 표에(줄 = 종류, 칸 = 도면), 또는 표제란의 번호와 이름을
 * 한 표에 보인다. 칸을 누르면 그 도면의 그 객체들로 간다. 표는 CSV로 내거나, 고른 도면에 표로 넣어 새 파일로 낸다. 셈은 qtyset.ts · sheetlist.ts.
 * 창을 닫아도 일은 이어지고, 목록과 결과는 이 탭에만 있다
 */
import { MODEL_SPACE, tableKey } from '../core/model';
import { INSUNITS_NAMES, unitName } from '../core/units';
import { toCsv } from '../edit/extract';
import { boundsOf } from '../edit/geom/query';
import { findTakeoff } from '../edit/takeoff';
import type { App, CommandContext } from './app';
import { BATCH_STYLE } from './batch-ui';
import { type BatchFile, dropped, gather, unread } from './batchrun';
import type { DocState } from './docstate';
import { sheetWord } from './drawntext';
import { EngineClient } from './engine';
import { baseName, download } from './export';
import { ft } from './filetext';
import { blockText } from '../edit/batch/job';
import { uiFill, uiText } from './i18n-text';
import { type QtyFile, type QtyRow, QtySet, RULES, RULE_ORDER, WHATS, WHAT_ORDER, cellText, droppedText, formText, noteText, pathOf, qtySheet, qtyTable, rowName, unitOf } from './qtyset';
import { UNIT_CHOICES } from './rooms';
import { quickSave } from './save';
import { NOT_KEPT, prefJson, prefSet } from './prefstore';
import { GUESSED, ROLES, ROLE_ORDER, type Role, SheetList } from './sheetlist';
import { middleTextHeight, placeTable } from './sheettable';
import { dialog, formatBytes, guardKeys, h, parseDecimal } from './ui/dom';

const STYLE = `
.bt .qs-files{flex:none;min-height:56px;max-height:min(200px,24vh)}
.qs details summary{min-height:28px;padding:4px 0;cursor:pointer;font-weight:600}
.qs .bt-head{flex-wrap:wrap}
.qs .bt-head label{flex:1 1 200px}
.qs .qs-own{flex:0 1 auto;min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.bt .qs-own select{width:auto;min-width:104px}
.bt .qs-own input{width:74px}
.qs-own span{color:var(--text-dim);font-size:11.5px}
.qs-tools{display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px 10px}
.bt .qs-tools .bt-cell{flex:0 1 210px}
.bt .qs-tools :is(select,input[type=text]){margin-top:2px;color:var(--text);font-size:12.5px}
.bt .qs-xref .bt-cell{flex-basis:340px}
.qs-rules{grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}
.bt .qs-whats{grid-template-columns:repeat(auto-fit,minmax(140px,1fr))}
.qs details .bt-bar{margin:8px 0 4px}
.qs-tags{display:flex;flex-wrap:wrap;gap:0 14px;max-height:8em;overflow-y:auto}
.qs-scroll{max-height:min(440px,50vh);overflow:auto;overscroll-behavior:contain;border:1px solid var(--border-soft);border-radius:4px;scroll-padding:62px 8px 8px 236px}
.qs-table{border-collapse:separate;border-spacing:0;font-size:12.5px}
.qs-table :is(th,td){overflow-wrap:break-word;padding:2px 6px;border-bottom:1px solid var(--border);text-align:start;vertical-align:middle}
.qs-table th{position:sticky;top:0;z-index:2;background:var(--bg-panel);font-weight:600;max-width:180px;vertical-align:bottom}
.qs-table .qs-row{top:auto;left:0;z-index:1;min-width:150px;max-width:230px;font-weight:400;vertical-align:middle}
.qs-table .qs-corner{left:0;z-index:3}
.qs-table .num{text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}
.qs-table .end{min-width:76px;text-align:end}
.qs-table .sum{font-weight:600}
.qs-table small{display:block;color:var(--text-dim);font-size:11px;font-weight:400}
.qs-table .qs-group :is(th,td){background:var(--bg-input);font-weight:600;color:var(--text-dim)}
.qs-go{min-width:28px;min-height:26px;padding:1px 5px;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:inherit;cursor:pointer;overflow-wrap:anywhere}
.qs-go:hover{background:var(--bg-hover)}
.qs-notes{margin:0;padding:0;list-style:none;line-height:1.5;overflow-wrap:anywhere}
.qs-notes li{padding:2px 0;color:var(--text-dim)}
.qs-notes li[data-warn]{color:var(--text)}
.qs .bt-foot{background:var(--bg-panel);padding-bottom:12px;margin-bottom:-12px}
@media (min-height:640px){.qs .bt-foot{position:sticky;bottom:-12px;z-index:4}.body:has(>.qs){scroll-padding-bottom:120px}}
@media (max-width:760px){.bt .qs-files{max-height:30vh}.qs-scroll{max-height:62vh;scroll-padding-left:136px}.qs-table .qs-row{min-width:104px;max-width:128px}.bt .qs-tools .bt-cell{flex:1 1 140px}}
@media (pointer:coarse){.qs-go,.qs details summary{min-height:44px;min-width:44px}.qs details summary{padding-top:12px}}
`;

/** 표에 한 번에 붙이는 줄의 수. 나머지는 「더 보기」로 이어 붙인다 */
const PAGE = 100;

type View = 'qty' | 'list';
/** 창을 닫아도 남는 것 */
interface Desk {
  set: QtySet;
  list: SheetList;
  view: View;
  /** 표를 넣을 도면(번호)과 배치 */
  into: number;
  space: string;
  /** 자리를 찍기를 기다리는 표 */
  placing: { st: DocState; view: View } | null;
  /** 칸에서 연 도면. 다시 누르면 그 탭으로 간다 */
  opened: WeakMap<BatchFile, DocState>;
  relang?: () => void;
}
const desks = new WeakMap<App, Desk>();
/** 세는 규칙(799차). 다음에 열어도 같은 것으로 센다 */
const KEPT = 'opencad.qtyset';

function deskOf(app: App): Desk {
  let d = desks.get(app);
  if (!d) {
    const set = new QtySet(new EngineClient(new URL('fonts/noto-sans-kr/', document.baseURI).href));
    set.use(prefJson(KEPT));
    d = { set, list: new SheetList(set), view: 'qty', into: 0, space: '', placing: null, opened: new WeakMap() };
    desks.set(app, d);
    const desk = d;
    document.getElementById('app')?.addEventListener('languagechange', () => desk.relang?.());
  }
  return d;
}

const spans = (list: readonly string[], gap = ' '): (HTMLElement | string)[] => list.flatMap((t, i) => (i ? [gap, h('span', {}, t)] : [h('span', {}, t)]));

/** 도면을 연다. 여기서 연 탭이 아직 있으면 그 탭으로 간다 */
async function openOf(app: App, d: Desk, f: QtyFile, fresh = false): Promise<DocState | null> {
  const had = d.opened.get(f.file);
  let st = !fresh && had && app.docs.includes(had) ? had : null;
  try {
    st ??= await app.openFile(f.file.name, await f.file.arrayBuffer());
  } catch (e) {
    app.reportOpenError(f.file.name, unread(e, f.file.size).info);
  }
  if (!st) return null;
  if (!fresh) d.opened.set(f.file, st);
  if (app.active !== st) app.activate(st);
  return st;
}

/** 도면을 열어 그 줄의 것이 든 객체를 모두 고르고, 다 보이게 한다. 여러 공간에 있으면 가장 많은 공간으로 */
async function visit(app: App, d: Desk, row: QtyRow, f: QtyFile): Promise<void> {
  const st = await openOf(app, d, f);
  if (!st) return;
  const found = findTakeoff(st.doc, d.set.sought(row, f));
  const most = found.reduce<(typeof found)[number] | null>((a, b) => (a && a.handles.length >= b.handles.length ? a : b), null);
  const what = `${uiText(WHATS[row.what])} ${ft(rowName(row))}`;
  if (!most) {
    app.cmd.print(`${what}: ${uiText('이 도면에서 찾지 못했습니다. 연 뒤에 고친 도면일 수 있습니다.')}`, 'err');
    return;
  }
  if (st.space !== most.space) await app.setSpace(most.space);
  if (app.active !== st || st.space !== most.space) return;
  app.setSelection(most.handles);
  const b = boundsOf(most.handles.flatMap((x) => st.doc.entityIndex.get(x) ?? []), st.doc);
  if (b) app.view.zoomRect(b.minX, b.minY, b.maxX, b.maxY, true, 0.15);
  const all = found.reduce((n, x) => n + x.handles.length, 0);
  // 창이 닫혀도 무엇을 보러 왔는지 남게
  app.cmd.print([what, uiFill('객체 {0}개를 골랐습니다.', String(most.handles.length)), ...(all > most.handles.length ? [uiFill('다른 배치에도 {0}개가 있습니다.', String(all - most.handles.length))] : [])].join(' · '), 'res');
}

/** 자리를 물어 표를 넣고, 다른 이름의 새 파일로 저장한다 */
async function place(app: App, ctx: CommandContext, d: Desk): Promise<void> {
  const { placing } = d;
  d.placing = null;
  const st = app.active;
  if (!placing || st !== placing.st) return;
  const lay = (word: (ko: string) => string): string[][] => (placing.view === 'qty' ? qtyTable(d.set, word) : d.list.table(word));
  const word = await sheetWord(app, lay);
  if (app.active !== st || ctx.signal?.aborted) return;
  const height = middleTextHeight(st.doc.blocks.get(st.space)?.entities ?? []);
  const handle = await placeTable(app, st, ctx, placing.view === 'qty' ? 'QTYSET' : 'SHEETLIST', height, async () => (app.active === st && !ctx.signal?.aborted ? lay(word) : null), { wide: 40 });
  if (!handle) return;
  // 처음 파일과 이름이 같으면 받는 폴더에서 헷갈린다
  const [stem, ext] = [baseName(st.saveName), st.saveName.split('.').pop()!];
  st.saveName = `${stem}_${uiText(placing.view === 'qty' ? '수량표' : '도면목록')}.${ext}`;
  ctx.print('표를 넣었습니다. 처음 파일은 그대로 두고 새 파일로 저장합니다.');
  await quickSave(app, ctx, st);
}

/** QTYSET · SHEETLIST. arg T = 창에서 고른 도면에 표를 넣는 길(창의 단추가 부른다) */
export async function qtySet(app: App, ctx: CommandContext, view: View, arg?: string): Promise<void> {
  const d = deskOf(app);
  if (arg === 'T' && d.placing) return place(app, ctx, d);
  d.view = view;
  openQtySet(app);
}

export function openQtySet(app: App): void {
  const d = deskOf(app);
  // 이미 열려 있으면 겹쳐 열지 않는다
  const open = document.querySelector<HTMLElement>('.dialog:has(.qs)');
  if (open) {
    d.relang?.();
    return open.focus({ preventScroll: true });
  }
  const { set, list } = d;
  for (const [id, css] of [['bt-style', BATCH_STYLE], ['qs-style', STYLE]] as const) if (!document.getElementById(id)) document.head.append(h('style', { id }, css));

  const status = h('div', { class: 'bt-status', role: 'status' });
  const alert = h('div', { class: 'bt-alert', role: 'alert' });
  const button = (label: string, run: () => void, primary = false): HTMLButtonElement => h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`, onclick: run }, label) as HTMLButtonElement;
  const keep = (): void => {
    if (!prefSet(KEPT, JSON.stringify(set.setup()))) alert.textContent = NOT_KEPT;
  };
  /** 고르기를 바꾸어 다시 묶은 뒤. rule = 도면이 아니라 세는 규칙을 바꿨다 */
  const again = (rule = false): void => {
    if (rule) keep();
    set.gather();
    if (!set.running && set.files.some((f) => f.facts) && d.view === 'qty') status.textContent = `${set.rows.length}줄`;
  };

  // --- 도면 -------------------------------------------------------------------
  const take = async (picked: Promise<{ file: File; path: string }[]> | { file: File; path: string }[]): Promise<void> => {
    const { files, other, bad } = await gather(await picked);
    if (set.running) return;
    set.add(files);
    status.replaceChildren(...spans([`도면 ${files.length}개를 넣었습니다.`, ...(other ? [`도면이 아닌 파일 ${other}개는 뺐습니다.`] : [])]));
    alert.replaceChildren(...(bad.length ? [h('span', {}, 'ZIP을 읽지 못했습니다:'), ' ', h('span', { translate: 'no' }, bad.join(', '))] : []));
  };
  const chooser = (folder: boolean): HTMLInputElement => {
    const input = h('input', { type: 'file', hidden: true, multiple: true, ...(folder ? {} : { accept: '.dwg,.dxf,.dwt,.dws,.zip' }) }) as HTMLInputElement;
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
  const fileList = h('ul', { class: 'bt-list qs-files', 'aria-label': '셀 도면' });
  const none = h('li', { class: 'bt-none' }, 'DWG · DXF 파일이나 폴더, ZIP을 끌어 놓거나 「파일 추가…」로 고르십시오. 외부 참조 파일도 함께 넣으면 한 번만 셉니다.');
  const summary = h('summary', {});
  const drawings = h('details', { open: true }, summary, fileList) as HTMLDetailsElement;

  /** 줄마다의 요소: 도는 동안 상태 글만 바꾼다 */
  const drawn = new Map<number, { li: HTMLElement; state: HTMLElement; unit: HTMLSelectElement; scale: HTMLInputElement; on: HTMLInputElement }>();
  const fileRow = (f: QtyFile): HTMLElement => {
    let r = drawn.get(f.id);
    if (!r) {
      const nameId = `qs-name-${f.id}`;
      const on = h('input', { type: 'checkbox' }) as HTMLInputElement;
      on.addEventListener('change', () => {
        f.on = on.checked;
        again();
      });
      const unit = h('select', { 'aria-label': '단위', 'aria-describedby': nameId }) as HTMLSelectElement;
      unit.addEventListener('change', () => {
        f.unit = unit.value ? Number(unit.value) : null;
        again();
      });
      const scale = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': '배율', 'aria-describedby': nameId, title: '모형을 1/100로 줄여 그린 도면이면 100' }) as HTMLInputElement;
      scale.addEventListener('change', () => {
        const v = parseDecimal(scale.value);
        const ok = v > 0;
        alert.textContent = ok ? '' : '배율은 0보다 큰 수입니다.';
        if (ok) f.scale = v;
        scale.value = String(f.scale);
        if (ok) again();
      });
      const state = h('span', { class: 'bt-state' });
      const li = h('li', { class: 'bt-row' }, h('div', { class: 'bt-head' }, h('label', {}, on, h('span', { id: nameId, translate: 'no' }, pathOf(f))), h('span', { class: 'qs-own' }, unit, h('span', {}, '배율'), scale), state));
      drawn.set(f.id, (r = { li, state, unit, scale, on }));
    }
    const code = f.facts?.insunits ?? 0;
    r.on.checked = f.on;
    r.unit.replaceChildren(h('option', { value: '' }, f.facts ? unitName(code) : '도면의 단위'), ...UNIT_CHOICES.filter((c) => c !== code || !f.facts).map((c) => h('option', { value: String(c) }, INSUNITS_NAMES[c]!.name)));
    r.unit.value = f.unit === null ? '' : String(f.unit);
    if (document.activeElement !== r.scale) r.scale.value = String(f.scale);
    paintState(f);
    return r.li;
  };
  const paintState = (f: QtyFile): void => {
    const r = drawn.get(f.id);
    if (!r) return;
    const pct = f.state === 'reading' && f.progress > 0 ? ` ${Math.round(f.progress * 100)}%` : '';
    r.state.textContent = f.state === 'reading' ? `읽는 중…${pct}` : f.failure ? f.failure.info.message : f.facts ? '읽음' : formatBytes(f.file.size);
    if (f.failure) r.li.dataset.state = 'failed';
    else delete r.li.dataset.state;
  };

  // --- 고르기 -------------------------------------------------------------------
  const check = (label: string, on: () => boolean, change: (on: boolean) => void, own = false): { el: HTMLElement; paint: () => void } => {
    const input = h('input', { type: 'checkbox' }) as HTMLInputElement;
    input.addEventListener('change', () => {
      change(input.checked);
      again(true);
    });
    return { el: h('label', { class: 'bt-check' }, input, h('span', own ? { translate: 'no' } : {}, label)), paint: () => void (input.checked = on()) };
  };
  const toggle = <T>(s: Set<T>, v: T, on: boolean): void => void (on ? s.add(v) : s.delete(v));
  const select = (label: string, change: (v: string) => void): { el: HTMLElement; box: HTMLSelectElement } => {
    const box = h('select', {}) as HTMLSelectElement;
    box.addEventListener('change', () => change(box.value));
    return { el: h('label', { class: 'bt-cell' }, h('span', {}, label), box), box };
  };
  const fillSelect = (s: HTMLSelectElement, options: readonly [string, string, boolean?][], value: string): void => {
    s.replaceChildren(...options.map(([v, t, own]) => h('option', { value: v, ...(own ? { translate: 'no' } : {}) }, t)));
    s.value = value;
  };
  const text = (label: string, value: () => string, change: (v: string) => void): { el: HTMLElement; paint: () => void } => {
    const input = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) as HTMLInputElement;
    input.addEventListener('change', () => {
      change(input.value);
      again(true);
    });
    return { el: h('label', { class: 'bt-cell' }, h('span', {}, label), input), paint: () => void (document.activeElement !== input && (input.value = value())) };
  };
  const view = select('표', (v) => {
    d.view = v as View;
    status.textContent = '';
    paintAll();
    // 앞 표를 굴린 자리가 남으면 새 표의 앞 칸이 가려진다
    scroll.scrollTo?.({ left: 0, top: 0 });
  });
  const whats = WHAT_ORDER.map((w) => check(WHATS[w], () => set.what.has(w), (on) => toggle(set.what, w, on)));
  const words = text('찾을 문자(쉼표로 나눔)', () => set.words, (v) => (set.words = v));
  const whole = check('낱말째 맞는 것만', () => set.whole, (on) => (set.whole = on));
  const filter = text('이름으로 거르기(예: SD*, 문*)', () => set.filter, (v) => (set.filter = v));
  const rules = RULE_ORDER.map((r) => check(RULES[r], () => set.rules.has(r), (on) => toggle(set.rules, r, on)));
  const apart = check('모양이나 크기가 다르면 줄을 나눔', () => set.apart, (on) => (set.apart = on));
  const xref = select('외부 참조', (v) => {
    set.xref = v as QtySet['xref'];
    again(true);
  });
  const tags = h('div', { class: 'qs-tags', role: 'group', 'aria-label': '속성 값마다 나누기' });
  const tagBox = h('div', {}, h('div', { class: 'bt-hint' }, '속성 값마다 나누기'), tags);
  const setupInput = h('input', { type: 'file', hidden: true, accept: '.json,application/json' }) as HTMLInputElement;
  setupInput.addEventListener('change', () => {
    const file = setupInput.files?.[0];
    setupInput.value = '';
    if (!file) return;
    void (async () => {
      let raw: unknown;
      try {
        raw = JSON.parse(await file.text());
      } catch {
        // 읽지 못하거나 JSON이 아닌 것은 아래에서 함께 말한다
      }
      const used = !set.running && set.use(raw);
      alert.textContent = used ? '' : '세는 규칙 파일이 아닙니다.';
      if (!used) return;
      again(true);
      status.textContent = '세는 규칙을 가져왔습니다.';
    })();
  });
  const setupIn = button('규칙 가져오기…', () => setupInput.click());
  const setupOut = button('규칙 내보내기', () => download(new Blob([JSON.stringify(set.setup(), null, 2)], { type: 'application/json' }), uiText('세는규칙.json')));
  const pickQty = h(
    'div',
    {},
    h('div', { class: 'bt-checks qs-whats', role: 'group', 'aria-label': '셀 것' }, ...whats.map((c) => c.el)),
    h('div', { class: 'qs-tools' }, filter.el, words.el, whole.el),
    h('details', {}, h('summary', {}, '세는 규칙'), h('div', { class: 'bt-checks qs-rules', role: 'group', 'aria-label': '넣을 것' }, ...rules.map((c) => c.el), apart.el), h('div', { class: 'qs-tools qs-xref' }, xref.el), tagBox, h('div', { class: 'bt-bar' }, setupOut, setupIn, setupInput), h('p', { class: 'bt-hint' }, '셀 것과 세는 규칙은 이 브라우저에 남습니다.')),
  );
  const block = select('표제란 블록', (v) => {
    list.block = v;
    paintAll();
  });
  const roles = ROLE_ORDER.map((r) => ({
    r,
    ...select(ROLES[r], (v) => {
      list.picked.set(r, v);
      paintAll();
    }),
  }));
  const withFile = check('도면에 넣을 때 파일 이름도', () => list.withFile, (on) => (list.withFile = on));
  const pickList = h('div', { class: 'qs-tools' }, block.el, ...roles.map((r) => r.el), withFile.el);

  // --- 표 ----------------------------------------------------------------------
  const table = h('table', { class: 'qs-table' });
  const more = h('button', { type: 'button', class: 'bt-more', onclick: () => addRows() }) as HTMLButtonElement;
  const scroll = h('div', { class: 'qs-scroll', tabindex: '0', role: 'region', 'aria-label': '수량표' }, table, more);
  const notes = h('ul', { class: 'qs-notes' });
  let lines: (() => HTMLElement)[] = [];
  let shown = 0;
  let body = h('tbody', {});
  const addRows = (): void => {
    body.append(...lines.slice(shown, shown + PAGE).map((l) => l()));
    shown = Math.min(lines.length, shown + PAGE);
    more.hidden = shown >= lines.length;
    more.textContent = `${lines.length - shown}개 더 보기`;
  };
  const go = (label: string, run: () => void, title: string): HTMLElement => h('button', { type: 'button', class: 'qs-go', title, translate: 'no', onclick: run }, label);
  const leave = (row: QtyRow, f: QtyFile): void => {
    back.remove();
    void visit(app, d, row, f);
  };
  const paintQty = (): void => {
    const files = set.columns();
    const sized = set.rows.some((r) => unitOf(r));
    const head = files.map((f) => h('th', { scope: 'col', class: 'end', translate: 'no', title: pathOf(f) }, f.file.name.replace(/\.[^.]*$/, ''), ...(sized ? [h('small', {}, [set.unitText(f) || uiText('단위를 모름'), ...(f.scale !== 1 ? [`×${f.scale}`] : [])].join(' '))] : [])));
    const row = (r: QtyRow) => (): HTMLElement => {
      const first = files.find((f) => r.cells.get(f.id)?.n);
      const form = formText(r, uiFill);
      return h(
        'tr',
        {},
        h('th', { scope: 'row', class: 'qs-row', translate: 'no' }, first ? go(rowName(r), () => leave(r, first), uiText('이것이 처음 나오는 도면으로 가기')) : rowName(r), ...(form ? [h('small', {}, form)] : [])),
        ...files.map((f) => h('td', { class: 'num', translate: 'no' }, ((t) => (t ? go(t, () => leave(r, f), uiText('이 도면의 그 자리로 가기')) : ''))(cellText(r, r.cells.get(f.id), set.metres(f) !== null)))),
        h('td', { class: 'num sum', translate: 'no' }, cellText(r, r.total, true) || '0'),
      );
    };
    lines = WHAT_ORDER.flatMap((w) => ((own) => (own.length ? [() => h('tr', { class: 'qs-group' }, h('th', { scope: 'rowgroup', class: 'qs-row' }, WHATS[w], ...(unitOf(own[0]!) ? [` (${unitOf(own[0]!)})`] : [])), h('td', { colspan: String(files.length + 1) })), ...own.map(row)] : []))(set.rows.filter((r) => r.what === w)));
    draw('이름', [...head, h('th', { scope: 'col', class: 'end' }, '합계')], set.rows.length > 0);
    const out = droppedText(set, uiText);
    notes.replaceChildren(
      ...(out.length ? [h('li', { translate: 'no' }, `${uiText('넣지 않은 것')} — ${out.map((x) => x.text).join(' / ')}`)] : []),
      ...set.notes.map((n) => h('li', { ...(n.warn ? { 'data-warn': '' } : {}), translate: 'no' }, noteText(n, uiText))),
    );
  };
  const draw = (first: string, rest: HTMLElement[], any: boolean): void => {
    body = h('tbody', {});
    table.replaceChildren(h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'qs-corner' }, first), ...rest)), body);
    shown = 0;
    addRows();
    scroll.hidden = !any;
  };
  const paintSheets = (): void => {
    const cols = list.columns();
    const rows = list.rows();
    lines = rows.map((r) => () => h('tr', {}, h('th', { scope: 'row', class: 'qs-row', translate: 'no' }, go(cols.length ? r.values[cols[0]!] || '—' : r.file.file.name, () => {
      back.remove();
      void openOf(app, d, r.file);
    }, uiText('도면 열기'))), ...cols.slice(1).map((c) => h('td', { translate: 'no' }, r.values[c])), h('td', { translate: 'no' }, [pathOf(r.file), r.title.place].filter(Boolean).join(' · '))));
    draw(cols.length ? ROLES[cols[0]!] : '파일', [...cols.slice(1).map((c) => h('th', { scope: 'col' }, ROLES[c])), h('th', { scope: 'col' }, '파일')], rows.length > 0);
    const bare = list.bare();
    const drawn = list.drawn();
    notes.replaceChildren(...(drawn ? [h('li', { translate: 'no' }, uiFill(GUESSED, String(drawn)))] : []), ...(bare.length ? [h('li', { 'data-warn': '', translate: 'no' }, `${uiText('표제란을 찾지 못한 도면')}: ${bare.map(pathOf).join(', ')}`)] : []));
  };

  // --- 하기와 내기 --------------------------------------------------------------
  const bar = h('progress', { max: '1', value: '0', 'aria-label': '진행', hidden: true }) as HTMLProgressElement;
  const start = button('도면 읽기', () => {
    alert.textContent = '';
    void set.run();
  }, true);
  const stop = button('멈추기', () => set.stop());
  const csv = button('CSV로 저장', () => {
    const qty = d.view === 'qty';
    download(new Blob([toCsv(qty ? qtySheet(set, uiText, uiFill) : list.sheet(uiText))], { type: 'text/csv;charset=utf-8' }), qty ? uiText('여러도면수량.csv') : uiText('도면목록표.csv'));
  });
  const into = select('표를 넣을 도면', (v) => {
    [d.into, d.space] = [Number(v), ''];
    paintInto();
  });
  const where = select('넣을 배치', (v) => (d.space = v));
  const put = button('도면에 표로 넣기…', () => {
    const f = set.files.find((x) => x.id === d.into);
    if (!f) return;
    const [now, space] = [d.view, d.space];
    back.remove();
    void (async () => {
      const st = await openOf(app, d, f, true);
      if (!st) return;
      const key = space ? st.doc.layouts.find((l) => l.name === space)?.blockName : MODEL_SPACE;
      if (key && st.space !== tableKey(key)) await app.setSpace(tableKey(key));
      if (app.active !== st) return;
      d.placing = { st, view: now };
      await app.run(now === 'qty' ? 'QTYSET' : 'SHEETLIST', 'T');
    })();
  });
  const output = h('div', { class: 'qs-tools' }, into.el, where.el, put);

  const paintInto = (): void => {
    const files = set.files.filter((f) => f.facts);
    if (!files.some((f) => f.id === d.into)) [d.into, d.space] = [files[0]?.id ?? 0, ''];
    const f = files.find((x) => x.id === d.into);
    fillSelect(into.box, files.map((x): [string, string, boolean] => [String(x.id), pathOf(x), true]), String(d.into));
    // 표지의 목록은 배치에 놓는 일이 많다
    if (f && !f.facts!.spaces.includes(d.space)) d.space = '';
    if (f && !d.space) d.space = f.facts!.titles.find((t) => t.place && !t.inBlock)?.place ?? '';
    fillSelect(where.box, (f?.facts!.spaces ?? []).map((s): [string, string, boolean?] => (s ? [s, s, true] : ['', '모형'])), d.space);
    output.hidden = !files.length || app.viewOnly || !(d.view === 'qty' ? set.rows.length : list.rows().length);
  };
  const paintFiles = (): void => {
    const { files } = set;
    summary.textContent = `도면 ${files.length}개`;
    const want = files.length ? files.map(fileRow) : [none];
    for (const id of drawn.keys()) if (!files.some((f) => f.id === id)) drawn.delete(id);
    if (want.length !== fileList.children.length || want.some((li, i) => li !== fileList.children[i])) fileList.replaceChildren(...want);
  };
  const paintAll = (): void => {
    const qty = d.view === 'qty';
    fillSelect(view.box, [['qty', '수량'], ['list', '도면 목록']], d.view);
    paintFiles();
    [pickQty.hidden, pickList.hidden] = [!qty, qty || !list.blocks().length];
    for (const c of [...whats, ...rules, words, whole, filter, apart, withFile]) c.paint();
    words.el.hidden = whole.el.hidden = !set.what.has('text');
    fillSelect(xref.box, [['own', '그 파일의 칸에서 한 번만'], ['placed', '걸린 도면에서 놓인 수만큼']], set.xref);
    const own = set.tags();
    tagBox.hidden = !own.length;
    tags.replaceChildren(...own.map(({ tag, values }) => ((c) => (c.paint(), c.el))(check(`${tag} (${values})`, () => set.split.has(tag), (on) => toggle(set.split, tag, on), true))));
    const picked = list.roles();
    const all = list.tags().map((t): [string, string, boolean] => [t, t, true]);
    fillSelect(block.box, [['', '짐작한 것'], ...list.blocks().map((b): [string, string, boolean] => [tableKey(b), blockText(b, uiText), true])], list.block);
    for (const { r, box } of roles) fillSelect(box, [['', '없음'], ...all], picked[r as Role]);
    if (qty) paintQty();
    else paintSheets();
    paintInto();
    paintBar();
  };
  function paintBar(): void {
    const on = set.running;
    const { files } = set;
    addFiles.disabled = addFolder.disabled = setupIn.disabled = on;
    clear.disabled = on || !files.length;
    start.disabled = !files.some((f) => f.state !== 'done');
    start.hidden = on;
    stop.hidden = !on;
    csv.disabled = !(d.view === 'qty' ? set.rows.length : list.rows().length);
    put.disabled = on;
    bar.hidden = !on;
    if (on) bar.value = set.todo ? set.finished / set.todo : 0;
    keepFocus();
  }
  /** 누른 단추가 꺼지거나 숨으면 초점이 창 밖으로 빠진다: 도는 동안은 「멈추기」로, 끝나면 누른 단추로 돌린다 */
  let pressed: HTMLButtonElement | null = null;
  const lost = (b: HTMLButtonElement): boolean => b.disabled || !!b.hidden || !b.isConnected;
  function keepFocus(): void {
    const now = document.activeElement;
    if (!pressed || !root.isConnected || (now && now !== document.body && !(now instanceof HTMLButtonElement && root.contains(now) && (lost(now) || now === stop)))) return;
    const to = set.running ? stop : [pressed, start, csv, addFiles].find((b) => !lost(b));
    if (to && to !== now) to.focus({ preventScroll: true });
  }

  const root = h('div', { class: 'bt qs' }, h('div', { class: 'qs-tools' }, view.el, h('div', { class: 'bt-bar' }, addFiles, addFolder, clear, one, folder)), drawings, pickQty, pickList, scroll, notes, output, h('div', { class: 'bt-foot' }, bar, status, alert, h('div', { class: 'bt-bar' }, start, stop, csv)));
  guardKeys(root);
  root.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest('button');
    if (b && b !== stop) pressed = b;
  }, true);
  set.onChange = (f) => {
    if (!f) return paintAll();
    paintState(f);
    if (set.running) bar.value = set.finished / set.todo;
  };
  set.onEnd = (stopped) => {
    const bad = set.files.filter((f) => f.failure).length;
    const told = [stopped ? '멈췄습니다. 그때까지의 결과는 남아 있습니다.' : `도면 ${set.finished - bad}개를 읽었습니다.`, ...(bad ? [`못 읽음 ${bad}`] : [])];
    status.replaceChildren(...spans(told, ' · '));
    // 표가 보이게 도면의 목록을 접는다. 읽지 못한 도면은 표 아래에도 적힌다
    if (!stopped && set.rows.length) drawings.open = false;
    // 창을 닫아 두었으면 명령행에 알린다
    if (!root.isConnected) app.cmd.print(told.map(uiText).join(' · '), 'res');
  };
  const back = dialog('여러 도면 수량과 목록', root, [{ label: '닫기' }]);
  (back.querySelector('.dialog') as HTMLElement | null)?.style.setProperty('width', 'min(1100px, 100%)');
  // 창 어디에 놓아도 받는다. 뒤의 편집기가 도면으로 열지 않게 여기서 그친다
  for (const type of ['dragenter', 'dragover', 'dragleave', 'drop'] as const)
    back.addEventListener(type, (ev) => {
      if (![...(ev.dataTransfer?.types ?? [])].includes('Files')) return;
      ev.preventDefault();
      ev.stopPropagation();
      fileList.classList.toggle('over', type === 'dragenter' || type === 'dragover');
      if (type === 'drop' && !set.running) void take(dropped(ev.dataTransfer!));
    });
  d.relang = paintAll;
  paintAll();
  if (set.files.some((f) => f.facts) && !set.running) {
    drawings.open = false;
    status.textContent = '앞서 읽은 결과가 남아 있습니다.';
  }
  addFiles.focus({ preventScroll: true });
}
