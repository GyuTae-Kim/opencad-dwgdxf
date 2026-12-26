/**
 * 여러 도면 비교 창(COMPARESET — 791차): 앞 묶음과 뒤 묶음을 넣으면 이름으로 짝지어 견주고, 도면마다 바뀐 곳의 수를 보인다. 줄을 누르면 그 두 도면을 열어 도면
 * 비교와 바뀐 것 목록으로 간다. 셈과 차례는 compareset.ts, PDF는 comparesetpdf.ts. 창을 닫아도 일은 이어지고, 목록과 결과는 이 탭에만 있다
 */
import { toCsv } from '../edit/extract';
import type { DiffWhat } from '../worker/protocol';
import type { App } from './app';
import { BATCH_STYLE } from './batch-ui';
import { type BatchFile, dropped, gather, unread } from './batchrun';
import { compareWith } from './compare';
import { getCompareVar, setCompareVars } from './compare-vars';
import { KINDS } from './changewords';
import { CompareSet, OUTCOMES, type Outcome, type PairRow, type PairSide, byChanges, byName, howText, kindCounts, notesOf, outcomeOf, pairSheet, pathOf, placeSheet, placesIn, spaceText, wordsFor } from './compareset';
import type { DocState } from './docstate';
import { DRAWING_ACCEPT } from './drawingfiles';
import { EngineClient } from './engine';
import { download } from './export';
import { errText } from './filetext';
import { uiText } from './i18n-text';
import { MEMORY_TEXT, isMemoryFailure } from './openerror';
import { prefGet, prefSet } from './prefstore';
import { dialog, guardKeys, h } from './ui/dom';

const STYLE = `
.cs-sides{display:flex;gap:10px}
.cs-side{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px;padding:8px 10px;border:1px dashed var(--border-soft);border-radius:4px}
.cs-side.over{outline:2px dashed var(--accent);outline-offset:-3px}
.cs-side h4{margin:0;font-size:12.5px;font-weight:600}
.cs-side p{margin:0;color:var(--text-dim);line-height:1.45}
.cs-name{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:1px;min-height:30px;padding:2px 4px;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:start}
button.cs-name{cursor:pointer}
button.cs-name:hover{background:var(--bg-hover)}
.cs-name>span{overflow-wrap:anywhere}
.cs-name .was{color:var(--text-dim);font-size:11.5px}
.bt .cs-list{max-height:min(420px,46vh)}
.bt-row[data-outcome=changed] .bt-state{color:var(--text)}
.bt-row[data-outcome=changed] .bt-state b{font-weight:600}
.bt-row[data-outcome=failed] .bt-state{color:var(--danger)}
.cs-pick{display:flex;align-items:center;gap:6px;margin:4px 0}
.cs-pick select{flex:1}
.cs-what{display:flex;align-items:center;gap:0 12px;flex-wrap:wrap}
.cs-show{flex:1;min-width:0;display:flex;justify-content:flex-end;align-items:center;gap:6px}
.bt .cs-show select{flex:0 1 190px;width:auto;min-width:0;text-overflow:ellipsis}
@media (max-width:760px){.cs-what{flex:1 0 100%}.cs-sides{flex-direction:column}.bt .cs-list{max-height:none}}
@media (pointer:coarse){.cs-name{min-height:44px;justify-content:center}}
`;

/** 자세히 보기에 한 번에 붙이는 줄의 수. 나머지는 「더 보기」로 이어 붙인다 */
const PAGE = 100;
const SIDES: Readonly<Record<PairSide, string>> = { before: '앞 도면', after: '뒤 도면' };

/** 창을 닫아도 남는 것 */
interface Desk {
  set: CompareSet;
  show: Outcome | '';
  sort: 'changes' | 'name';
  /** 줄에서 연 도면. 다시 누르면 그 탭으로 간다 */
  opened: WeakMap<BatchFile, DocState>;
  /** 만드는 PDF를 그만두게 한다 */
  stopPdf: (() => void) | null;
  relang?: () => void;
}
const desks = new WeakMap<App, Desk>();
/** 해치까지 비교할지(796차). 특성은 도면 비교의 COMPAREPROPS를 함께 쓴다 */
const HATCH = 'opencad.compareset.hatch';

function deskOf(app: App): Desk {
  let d = desks.get(app);
  if (!d) {
    d = { set: new CompareSet(new EngineClient(new URL('fonts/noto-sans-kr/', document.baseURI).href)), show: '', sort: 'changes', opened: new WeakMap(), stopPdf: null };
    desks.set(app, d);
    const desk = d;
    document.getElementById('app')?.addEventListener('languagechange', () => desk.relang?.());
  }
  return d;
}

const spans = (list: readonly string[], gap = ', '): (HTMLElement | string)[] => list.flatMap((t, i) => (i ? [gap, h('span', {}, t)] : [h('span', {}, t)]));

/** 줄의 결과를 글 조각들로 */
function stateOf(r: PairRow): string[] {
  if (r.state === 'reading') return [r.before && r.after ? '비교 중…' : '도면 번호를 읽는 중…'];
  const o = outcomeOf(r);
  if (o === 'changed') {
    const { spaces, added, removed, sheets } = r.diff!;
    return [`바뀐 곳 ${placesIn(r.diff)}`, ...(sheets ? [`도면 ${spaces.filter((s) => s.sheet?.number || s.sheet?.name).filter((s) => s.rows.length).length + sheets.added.length + sheets.removed.length}장`] : []), ...[...kindCounts(r.diff!)].map(([k, n]) => `${uiText(KINDS[k])} ${n}`), ...(added.length ? [`${uiText('새 배치')} ${added.length}`] : []), ...(removed.length ? [`${uiText('지워진 배치')} ${removed.length}`] : []), ...(spaces.some((s) => s.whole) ? ['통째로 옮겨짐'] : [])];
  }
  if (o === 'failed') return [r.failure!.side === 'before' ? '앞 도면을 읽지 못함' : r.failure!.side === 'after' ? '뒤 도면을 읽지 못함' : '못 읽음'];
  return [OUTCOMES[o], ...(o === 'same' && r.diff!.unseen ? ['비교하지 않은 해치나 특성은 다름'] : [])];
}

/** 개정 표시 창(806차): 이 창에 넣은 짝들로 */
export async function openRevise(app: App): Promise<void> {
  (await import('./reviseset-ui')).openReviseSet(app, deskOf(app).set, () => openCompareSet(app));
}

export function openCompareSet(app: App): void {
  // 이미 열려 있으면 겹쳐 열지 않는다
  const open = document.querySelector<HTMLElement>('.dialog:has(.cs)');
  if (open) return open.focus({ preventScroll: true });
  const d = deskOf(app);
  const { set } = d;
  for (const [id, css] of [['bt-style', BATCH_STYLE], ['cs-style', STYLE]] as const) if (!document.getElementById(id)) document.head.append(h('style', { id }, css));

  const status = h('div', { class: 'bt-status', role: 'status' });
  const alert = h('div', { class: 'bt-alert', role: 'alert' });
  const button = (label: string, run: () => void, primary = false): HTMLButtonElement => h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`, onclick: run }, label) as HTMLButtonElement;

  // --- 두 묶음 ----------------------------------------------------------------
  const take = async (side: PairSide, picked: Promise<{ file: File; path: string }[]> | { file: File; path: string }[]): Promise<void> => {
    const { files, other, bad } = await gather(await picked);
    if (set.running || d.stopPdf) return;
    set.add(side, files);
    status.replaceChildren(...spans([`도면 ${files.length}개를 넣었습니다.`, ...(other ? [`도면이 아닌 파일 ${other}개는 뺐습니다.`] : [])], ' '));
    alert.replaceChildren(...(bad.length ? [h('span', {}, 'ZIP을 읽지 못했습니다:'), ' ', h('span', { translate: 'no' }, bad.join(', '))] : []));
  };
  const chooser = (side: PairSide, folder: boolean): HTMLInputElement => {
    const input = h('input', { type: 'file', multiple: true, hidden: true, accept: `${DRAWING_ACCEPT},.zip` }) as HTMLInputElement;
    if (folder) input.setAttribute('webkitdirectory', '');
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])].map((file) => ({ file, path: file.webkitRelativePath }));
      input.value = '';
      if (files.length) void take(side, files);
    });
    return input;
  };
  const sideOf = (side: PairSide) => {
    const [one, folder] = [chooser(side, false), chooser(side, true)];
    const count = h('p', {});
    const files = button('파일 추가…', () => one.click());
    const dir = button('폴더 추가…', () => folder.click());
    const clear = button('비우기', () => {
      set.clear(side);
      files.focus({ preventScroll: true });
    });
    const title = h('h4', { id: `cs-${side}` }, SIDES[side]);
    const el = h('div', { class: 'cs-side', role: 'group', 'aria-labelledby': title.id }, title, count, h('div', { class: 'bt-bar' }, files, dir, clear, one, folder));
    el.dataset.side = side;
    return { el, count, files, dir, clear };
  };
  const sides = { before: sideOf('before'), after: sideOf('after') };

  // --- 표 ---------------------------------------------------------------------
  const list = h('ul', { class: 'bt-list cs-list', 'aria-label': '비교한 도면' }) as HTMLUListElement;
  const none = h('li', { class: 'bt-none' });
  const lines = new Map<number, { li: HTMLLIElement; state: HTMLElement; more: HTMLButtonElement; detail: HTMLElement; key: string }>();
  const select = <T extends string>(label: string, value: T, options: [T, string][], change: (v: T) => void): HTMLSelectElement => {
    const s = h('select', { 'aria-label': label }, ...options.map(([v, t]) => h('option', { value: v }, t))) as HTMLSelectElement;
    s.value = value;
    s.addEventListener('change', () => {
      change(s.value as T);
      paintAll();
    });
    return s;
  };
  const show = select<Outcome | ''>('보일 도면', d.show, [['', '모든 도면'], ...(['changed', 'moved', 'same', 'added', 'gone', 'failed', 'new'] as const).map((o): [Outcome, string] => [o, OUTCOMES[o]])], (v) => (d.show = v));
  const sort = select('차례', d.sort, [['changes', '바뀐 것이 많은 차례'], ['name', '이름 차례']], (v) => (d.sort = v));

  /** 고친 뒤 도면을 열어 앞 판과 견준다 */
  const visit = async (r: PairRow): Promise<void> => {
    const { before, after } = r;
    if (!before && !after) return;
    back.remove();
    const file = (after ?? before)!;
    const had = d.opened.get(file);
    let st = had && app.docs.includes(had) ? had : null;
    try {
      st ??= await app.openFile(file.name, await file.arrayBuffer());
    } catch (e) {
      app.reportOpenError(file.name, unread(e, file.size).info);
    }
    if (!st) return;
    d.opened.set(file, st);
    if (app.active !== st) app.activate(st);
    const spaces = r.diff?.spaces ?? [];
    if (before && after) await compareWith(app, st, before, !!set.what.hatch, { spaces: [...new Set(spaces.map((s) => s.name))].flatMap((name) => ((places) => (places ? [{ name, places }] : []))(spaces.reduce((n, s) => n + (s.name === name ? s.rows.length : 0), 0))), whole: spaces[0]?.sheet ? null : spaces[0]?.whole });
  };

  /** 줄의 자세한 내용: 까닭, 짝 고르기, 바뀐 곳들 */
  const detailOf = (r: PairRow): HTMLElement[] => {
    const out: HTMLElement[] = [];
    if (r.failure) {
      out.push(h('p', {}, h('span', {}, r.failure.info.message), ' ', h('span', {}, r.failure.info.hint)));
      if (r.failure.detail) out.push(h('p', { lang: 'en', translate: 'no' }, r.failure.detail));
    }
    if (howText(r)) out.push(h('p', {}, howText(r)));
    if (r.after) {
      const { after } = r;
      const olds = [...set.files.before].sort((x, y) => (pathOf(x) < pathOf(y) ? -1 : 1));
      const pick = h('select', { 'aria-label': '짝이 되는 앞 도면' }, h('option', { value: '-1' }, '짝 없음(새로 생긴 도면)'), ...olds.map((f, i) => h('option', { value: String(i), translate: 'no' }, pathOf(f)))) as HTMLSelectElement;
      pick.value = String(r.before ? olds.indexOf(r.before) : -1);
      pick.disabled = set.running || !!d.stopPdf;
      pick.addEventListener('change', () => {
        set.choose(after, olds[+pick.value] ?? null);
        // 줄이 새로 서므로 그 줄의 「자세히」로 초점을 잇는다
        const now = set.rows.find((x) => x.after === after);
        if (now) lines.get(now.id)?.more.focus({ preventScroll: true });
      });
      out.push(h('div', { class: 'cs-pick' }, h('span', {}, '짝이 되는 앞 도면'), pick));
    }
    if (!r.diff) return out;
    const w = wordsFor(r.diff);
    for (const t of notesOf(r.diff, w)) out.push(h('p', { translate: 'no' }, t));
    const all = r.diff.spaces.flatMap((s) => s.rows.map((x) => ({ s, x })));
    if (!all.length) return out;
    const ul = h('ul', {});
    const more = h('button', { type: 'button', class: 'bt-more', onclick: () => add() });
    let shown = 0;
    const add = (): void => {
      for (const { s, x } of all.slice(shown, shown + PAGE)) {
        const { kind, name } = w.title(x);
        ul.append(h('li', { translate: 'no' }, h('div', { class: 'at' }, [...(s.name || s.sheet ? [spaceText(s, uiText)] : []), kind].join(' · ')), `${name} · ${w.about(x)}`));
      }
      shown = Math.min(all.length, shown + PAGE);
      more.hidden = shown >= all.length;
      more.textContent = `${all.length - shown}개 더 보기`;
    };
    add();
    out.push(ul, more);
    return out;
  };

  const paint = (r: PairRow): void => {
    let line = lines.get(r.id);
    if (!line) {
      const [nameId, detailId] = [`cs-name-${r.id}`, `cs-detail-${r.id}`];
      const state = h('span', { class: 'bt-state', id: `cs-state-${r.id}` });
      const detail = h('div', { class: 'bt-detail', id: detailId, hidden: true });
      const more = h('button', { type: 'button', class: 'bt-more', 'aria-expanded': 'false', 'aria-controls': detailId, 'aria-describedby': nameId }, '자세히') as HTMLButtonElement;
      const { id } = r;
      const now = (): PairRow => set.rows.find((x) => x.id === id)!;
      more.addEventListener('click', () => {
        detail.hidden = !detail.hidden;
        more.setAttribute('aria-expanded', String(!detail.hidden));
        detail.replaceChildren(...(detail.hidden ? [] : detailOf(now())));
      });
      const files = [h('span', { id: nameId, translate: 'no' }, pathOf(r.after ?? r.before)), ...(r.before && r.after ? [h('span', { class: 'was', translate: 'no' }, `← ${pathOf(r.before)}`)] : [])];
      const name = h('button', { type: 'button', class: 'cs-name', title: r.before && r.after ? '두 도면을 열어 비교' : '도면 열기', 'aria-describedby': state.id, onclick: () => void visit(now()) }, ...files);
      const li = h('li', { class: 'bt-row' }, h('div', { class: 'bt-head' }, name, state, more), detail) as HTMLLIElement;
      lines.set(r.id, (line = { li, state, more, detail, key: '' }));
    }
    const words = [...stateOf(r), ...(r.how && r.how !== 'hand' ? ['짐작한 짝'] : [])];
    const pct = r.state === 'reading' && r.progress > 0 ? ` ${Math.round(r.progress * 100)}%` : '';
    const key = `${r.state} ${words.join('|')}${pct}`;
    if (key === line.key) return;
    line.key = key;
    line.li.dataset.outcome = outcomeOf(r);
    line.state.replaceChildren(...spans(words), pct);
    if (!line.detail.hidden && r.state !== 'reading') line.detail.replaceChildren(...detailOf(r));
  };
  const paintAll = (): void => {
    const ids = new Set(set.rows.map((r) => r.id));
    for (const [id, { li }] of lines)
      if (!ids.has(id)) {
        li.remove();
        lines.delete(id);
      }
    // 도는 동안에는 이름 차례로 둔다: 끝날 때마다 줄이 자리를 바꾸면 누르려던 줄이 밀린다
    const rows = set.rows.filter((r) => !d.show || outcomeOf(r) === d.show).sort(d.sort === 'name' || set.running ? byName : byChanges);
    for (const r of rows) paint(r);
    const want: Element[] = rows.map((r) => lines.get(r.id)!.li);
    if (!want.length) {
      none.textContent = set.rows.length ? '이 결과의 도면이 없습니다.' : '앞 도면과 뒤 도면에 DWG · DXF 파일이나 폴더, ZIP을 넣으십시오. 이름으로 짝짓고, 이름이 다르면 표제란의 도면 번호로 짝지어 비교합니다.';
      want.push(none);
    }
    // 이미 제자리면 두어 초점을 잃지 않게 한다
    if (want.length !== list.children.length || want.some((li, i) => li !== list.children[i])) list.replaceChildren(...want);
    paintBar();
  };

  // --- 하기와 내기 --------------------------------------------------------------
  const bar = h('progress', { max: '1', value: '0', 'aria-label': '진행', hidden: true }) as HTMLProgressElement;
  const what = (): DiffWhat => ({ props: Number(getCompareVar('COMPAREPROPS', null)), hatch: prefGet(HATCH) === '1' });
  const start = button('비교 시작', () => {
    alert.textContent = '';
    void set.run(what());
  }, true);
  const check = (label: string, title: string, on: boolean, change: (v: boolean) => void): { el: HTMLElement; box: HTMLInputElement } => {
    const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
    box.checked = on;
    box.addEventListener('change', () => {
      change(box.checked);
      if (set.stale(what())) status.textContent = '비교할 것을 바꿨습니다. 「비교 시작」을 누르면 다시 비교합니다.';
      paintBar();
    });
    return { el: h('label', { class: 'bt-check', title }, box, h('span', {}, label)), box };
  };
  const hatch = check('해치', '해치의 자리와 무늬까지 비교', !!what().hatch, (v) => prefSet(HATCH, v ? '1' : null));
  const props = check('특성', '색상 · 도면층 · 선종류 · 선가중치 · 투명도까지 비교(COMPAREPROPS)', what().props === 127, (v) => setCompareVars({ COMPAREPROPS: v ? 127 : 0 }));
  props.box.indeterminate = what().props > 0 && what().props < 127;
  const stop = button('멈추기', () => {
    if (d.stopPdf) d.stopPdf();
    else set.stop();
  });
  const sorted = (): PairRow[] => [...set.rows].sort(d.sort === 'name' ? byName : byChanges);
  const csv = (rows: ReturnType<typeof pairSheet>): Blob => new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const sheet = button('결과 CSV', () => download(csv(pairSheet(sorted(), uiText)), uiText('비교결과.csv')));
  const places = button('바뀐 곳 CSV', () => download(csv(placeSheet(sorted(), uiText)), uiText('바뀐곳.csv')));
  const pdf = button('바뀐 도면 PDF', () => void makePdf());
  const revise = button('개정 표시…', () => {
    back.remove();
    void openRevise(app);
  });
  revise.title = '바뀐 자리에 구름과 번호를 달고 개정 표에 줄 넣기(REVISIONSET)';
  const makePdf = async (): Promise<void> => {
    let on = true;
    d.stopPdf = () => {
      on = false;
      d.stopPdf = null;
      set.engine.cancel();
      status.textContent = 'PDF 만들기를 멈췄습니다.';
      paintBar();
    };
    const mine = d.stopPdf;
    alert.textContent = '';
    status.textContent = 'PDF를 만드는 중…';
    paintBar();
    try {
      const { comparePdf } = await import('./comparesetpdf');
      const made = await comparePdf(app, set.engine as EngineClient, set.rows, { what: set.what, live: () => on, onDone: (n, all) => (bar.value = all ? n / all : 0) });
      if (!made || !on) return;
      download(made.blob, uiText('바뀐도면.pdf'));
      status.replaceChildren(...spans([`PDF를 저장했습니다(모두 ${made.pages}쪽).`, ...(made.failed.length ? [`도면 ${made.failed.length}개는 그리지 못했습니다.`] : [])], ' '));
    } catch (e) {
      if (!on) return;
      status.textContent = '';
      alert.textContent = isMemoryFailure(e) ? MEMORY_TEXT : `저장하지 못했습니다: ${errText(e)}`;
    } finally {
      if (d.stopPdf === mine) d.stopPdf = null;
      paintBar();
    }
  };

  function paintBar(): void {
    const busy = set.running || !!d.stopPdf;
    for (const side of ['before', 'after'] as const) {
      const s = sides[side];
      const n = set.files[side].length;
      s.count.textContent = n ? `도면 ${n}개` : side === 'before' ? '고치기 전에 받은 도면' : '새로 받은 도면';
      s.files.disabled = s.dir.disabled = busy;
      s.clear.disabled = busy || !n;
    }
    const pairs = set.rows.filter((r) => r.before && r.after);
    start.disabled = !pairs.some((r) => r.state !== 'done') && !set.unnamed().length && !set.stale(what());
    hatch.box.disabled = props.box.disabled = busy;
    start.hidden = busy;
    stop.hidden = !busy;
    const done = pairs.some((r) => r.state === 'done' || r.state === 'failed');
    revise.disabled = busy || !pairs.length;
    sheet.disabled = !done;
    places.disabled = pdf.disabled = busy || !set.rows.some((r) => outcomeOf(r) === 'changed');
    bar.hidden = !busy;
    if (set.running) bar.value = set.todo ? set.finished / set.todo : 0;
    keepFocus();
  }
  /** 누른 단추가 꺼지거나 숨으면 초점이 창 밖으로 빠진다: 도는 동안은 「멈추기」로, 끝나면 누른 단추로 돌린다 */
  let pressed: HTMLButtonElement | null = null;
  const lost = (b: HTMLButtonElement): boolean => b.disabled || !!b.hidden;
  function keepFocus(): void {
    const now = document.activeElement;
    if (!pressed || !body.isConnected || (now && now !== document.body && !(now instanceof HTMLButtonElement && body.contains(now) && (lost(now) || now === stop)))) return;
    const to = set.running || d.stopPdf ? stop : [pressed, start, sheet, sides.before.files].find((b) => !lost(b));
    if (to && to !== now) to.focus({ preventScroll: true });
  }

  const body = h(
    'div',
    { class: 'bt cs' },
    h('div', { class: 'cs-sides' }, sides.before.el, sides.after.el),
    h('div', { class: 'bt-bar' }, h('div', { class: 'cs-what', role: 'group', 'aria-label': '함께 비교할 것' }, h('span', {}, '함께 비교할 것'), hatch.el, props.el), h('div', { class: 'cs-show' }, show, sort)),
    list,
    h('div', { class: 'bt-foot' }, bar, status, alert, h('div', { class: 'bt-bar' }, start, stop, revise, pdf, sheet, places)),
  );
  guardKeys(body);
  body.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest('button');
    if (b && b !== stop) pressed = b;
  }, true);
  set.onChange = (r) => {
    if (!r) return paintAll();
    paint(r);
    if (set.running) bar.value = set.finished / set.todo;
  };
  set.onEnd = (stopped) => {
    const n = (o: Outcome): number => set.rows.filter((r) => outcomeOf(r) === o).length;
    const said = [stopped ? '멈췄습니다. 그때까지의 결과는 남아 있습니다.' : `도면 ${set.compared}쌍을 비교했습니다.`, `${uiText(OUTCOMES.changed)} ${n('changed')} · ${uiText(OUTCOMES.same)} ${n('same')}`, ...(['moved', 'added', 'gone', 'failed'] as const).flatMap((o) => (n(o) ? [`${uiText(OUTCOMES[o])} ${n(o)}`] : []))];
    status.replaceChildren(h('span', {}, said[0]!), ' ', h('span', { translate: 'no' }, said.slice(1).join(' · ')));
    // 창을 닫아 두었으면 명령행에 알린다
    if (!body.isConnected) app.cmd.print([uiText(said[0]!), said.slice(1).join(' · ')].join(' '), 'res');
  };
  const back = dialog('여러 도면 비교', body, [{ label: '닫기' }]);
  (back.querySelector('.dialog') as HTMLElement | null)?.style.setProperty('width', 'min(1000px, 100%)');
  // 놓은 칸의 묶음에 넣는다. 뒤의 편집기가 도면으로 열지 않게 여기서 그친다
  for (const type of ['dragenter', 'dragover', 'dragleave', 'drop'] as const)
    back.addEventListener(type, (ev) => {
      if (![...(ev.dataTransfer?.types ?? [])].includes('Files')) return;
      ev.preventDefault();
      ev.stopPropagation();
      const at = (ev.target as Element).closest<HTMLElement>('.cs-side')?.dataset.side as PairSide | undefined;
      for (const side of ['before', 'after'] as const) sides[side].el.classList.toggle('over', side === at && (type === 'dragenter' || type === 'dragover'));
      if (type !== 'drop' || set.running || d.stopPdf) return;
      if (at) void take(at, dropped(ev.dataTransfer!));
      else alert.textContent = '「앞 도면」이나 「뒤 도면」 칸에 놓으십시오.';
    });
  d.relang = () => {
    for (const l of lines.values()) l.key = '';
    paintAll();
  };
  paintAll();
  if (set.rows.some((r) => r.diff) && !set.running) status.textContent = '앞서 비교한 결과가 남아 있습니다.';
  sides[set.files.before.length && !set.files.after.length ? 'after' : 'before'].files.focus({ preventScroll: true });
}

