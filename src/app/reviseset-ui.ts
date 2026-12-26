/**
 * 개정 표시 창(REVISIONSET — 806차): 여러 도면 비교에 넣은 짝마다, 앞 판과 달라진 자리에 구름과 번호를 달고 개정 표에 줄을 넣어 새 파일로 낸다. 「미리 보기」는 무엇을 두를지 목록으로 보이고, 구름마다
 * 빼거나 아래 것과 합칠 수 있다. 낸 도면을 열면 구름은 보통 폴리선이라 옮기고 지울 수 있다. 셈과 차례는 reviseset.ts. 처음 파일은 바꾸지 않는다
 *  - REVISIONSET MERGE: 열린 도면에서 고른 구름들을 하나로 합친다
 */
import type { Entity, LwPolylineEntity } from '../core/model';
import { packLw } from '../core/lwpoly';
import { toCsv } from '../edit/extract';
import { cloudVertices } from '../edit/geom/markup';
import { type CloudFacts, type ReviseJob, SKIPS } from '../edit/revise/job';
import { isCloud } from '../edit/revise/mark';
import type { EditOp } from '../edit/session';
import { zipBlobs } from '../edit/transmit/zip';
import type { App, CommandContext } from './app';
import { BATCH_STYLE } from './batch-ui';
import { type BatchFile, outputPaths, saveInto, unread } from './batchrun';
import { type CompareSet, pathOf, wordsFor } from './compareset';
import type { DocState } from './docstate';
import { EngineClient } from './engine';
import { download } from './export';
import { errText } from './filetext';
import { uiFill, uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import { MEMORY_TEXT, isMemoryFailure } from './openerror';
import { prefJson, prefSet } from './prefstore';
import { refusalText } from './refusal';
import { PICTURE_STYLE, type RevisePic, revisePic } from './revisepic';
import { type ReviseRow, ReviseSet, SKIP_TEXT, keptJob, reviseSheet, stateText, tellOf } from './reviseset';
import { dialog, guardKeys, h, parseDecimal } from './ui/dom';

const STYLE = `
.rv-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px 10px}
.rv-form .wide{grid-column:1/-1}
.bt .rv-form input[type=date]{box-sizing:border-box;width:100%;min-height:28px;margin-top:2px;padding:2px 6px;background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:4px;font:inherit;font-size:12.5px}
.rv details{border:1px solid var(--border-soft);border-radius:4px;padding:0 10px}
.rv details[open]{padding-bottom:8px}
.rv details summary{min-height:30px;align-content:center;font-weight:600;cursor:pointer}
.rv .bt-cell select{margin-top:2px;color:var(--text);font-size:12.5px}
.rv .bt-head{flex-wrap:wrap}
.rv .bt-head label{flex:1 1 200px}
.rv .rv-text{flex:1 1 180px}
.rv .bt-state{max-width:100%}
.rv .bt-row[data-state=failed] .bt-state,.rv .bad{color:var(--danger)}
.rv-cloud{display:flex;align-items:flex-start;gap:8px}
.rv-cloud label{flex:1;min-width:0;display:flex;align-items:flex-start;gap:7px;cursor:pointer}
.rv-cloud button{flex:none;min-height:26px;padding:0 6px;border:1px solid var(--border-soft);border-radius:4px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.rv-cloud button:hover{background:var(--bg-hover)}
@media (pointer:coarse){.rv details summary,.rv-cloud button,.rv-cloud label{min-height:44px;align-content:center}.bt .rv-form input[type=date]{min-height:44px;font-size:16px}}
`;
/** 간직하는 고르기: 묶는 거리 · 앞 구름을 어떻게 할지 …. 번호 · 날짜 · 내용은 이 탭에만 */
const KEPT = 'opencad.reviseset';
const PAGE = 50;
const WHERE: Record<ReviseJob['where'], string> = { auto: '보이는 배치에, 없으면 모형에', paper: '배치에만', model: '모형에만' };
const PAST: Record<ReviseJob['past'], string> = { keep: '그대로 두기', hide: '끄기', fade: '옅게', erase: '지우기' };

interface Desk {
  set: ReviseSet;
  opened: WeakMap<Blob, DocState>;
  relang?: () => void;
}
const desks = new WeakMap<CompareSet, Desk>();
const today = (): string => ((t) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`)(new Date());

function deskOf(pairs: CompareSet): Desk {
  let d = desks.get(pairs);
  if (!d) {
    const set = new ReviseSet(pairs, new EngineClient(new URL('fonts/noto-sans-kr/', document.baseURI).href));
    set.job = { ...keptJob(prefJson(KEPT)), date: today() };
    d = { set, opened: new WeakMap() };
    desks.set(pairs, d);
    const desk = d;
    document.getElementById('app')?.addEventListener('languagechange', () => desk.relang?.());
  }
  return d;
}

/** pick = 여러 도면 비교 창으로 돌아간다 */
export function openReviseSet(app: App, pairs: CompareSet, pick: () => void): void {
  const had = document.querySelector<HTMLElement>('.dialog:has(.rv)');
  if (had) return had.focus({ preventScroll: true });
  const d = deskOf(pairs);
  const { set } = d;
  set.sync();
  for (const [id, css] of [['bt-style', BATCH_STYLE], ['rv-style', STYLE + PICTURE_STYLE]] as const) if (!document.getElementById(id)) document.head.append(h('style', { id }, css));
  const status = h('div', { class: 'bt-status', role: 'status' });
  const alert = h('div', { class: 'bt-alert', role: 'alert' });
  let saving = false;
  const busy = (): boolean => !!set.doing || saving;
  const button = (label: string, run: () => void, primary = false): HTMLButtonElement => h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`, onclick: run }, label) as HTMLButtonElement;

  // --- 할 일 ------------------------------------------------------------------------
  const put = (to: Partial<ReviseJob>): void => {
    const lost = set.set(to);
    const { no: _no, date: _date, text: _text, drop: _drop, merge: _merge, ...kept } = set.job;
    prefSet(KEPT, JSON.stringify(kept));
    if (lost) status.textContent = `구름의 크기를 바꿔, 도면 ${lost}개에서 빼거나 합친 구름을 처음대로 되돌렸습니다.`;
  };
  const cell = (label: string, control: HTMLElement, cls = ''): HTMLElement => h('label', { class: `bt-cell${cls}` }, label, control);
  const words = (k: 'no' | 'text' | 'by' | 'block', more: Record<string, string> = {}): HTMLInputElement => {
    const i = h('input', { type: 'text', value: set.job[k], autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', translate: 'no', ...more }) as HTMLInputElement;
    i.addEventListener('change', () => put({ [k]: i.value.trim() }));
    return i;
  };
  const number = (k: 'gather' | 'margin' | 'arc' | 'size' | 'denom', least: number): HTMLInputElement => {
    const i = h('input', { type: 'text', inputmode: 'decimal', value: k === 'denom' && !set.job.denom ? '' : String(set.job[k]), translate: 'no', ...(k === 'denom' ? { placeholder: uiText('저절로') } : {}) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = k === 'denom' && !i.value.trim() ? 0 : parseDecimal(i.value);
      if (Number.isFinite(v) && v >= least) return put({ [k]: v });
      i.value = k === 'denom' && !set.job.denom ? '' : String(set.job[k]);
      status.textContent = '알맞지 않은 수라 앞의 값으로 두었습니다.';
    });
    return i;
  };
  const check = (label: string, on: () => boolean, change: (v: boolean) => void): HTMLElement => {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = on();
    i.addEventListener('change', () => change(i.checked));
    return h('label', { class: 'bt-check' }, i, h('span', {}, label));
  };
  const yes = (label: string, k: 'clouds' | 'tags' | 'pastTags' | 'row' | 'roll' | 'title' | 'locked'): HTMLElement => check(label, () => set.job[k], (v) => put({ [k]: v }));
  const select = <T extends string>(k: 'where' | 'past', list: Record<T, string>): HTMLSelectElement => {
    const s = h('select', {}, ...Object.entries<string>(list).map(([v, t]) => h('option', { value: v }, t))) as HTMLSelectElement;
    s.value = set.job[k];
    s.addEventListener('change', () => put({ [k]: s.value } as Partial<ReviseJob>));
    return s;
  };
  const date = h('input', { type: 'date', value: set.job.date }) as HTMLInputElement;
  date.addEventListener('change', () => put({ date: date.value || today() }));
  const form = h('div', { class: 'rv-form' },
    cell('개정 번호', words('no', { placeholder: uiText('앞 줄의 다음 번호') })),
    cell('날짜', date),
    cell('그린 사람', words('by')),
    cell('내용', words('text', { placeholder: uiText('모든 도면에 적을 내용') }), ' wide'),
  );
  const looks = h('details', {}, h('summary', {}, '구름과 번호'),
    h('div', { class: 'rv-form' },
      cell('묶는 거리(종이의 mm)', number('gather', 0)),
      cell('여유(종이의 mm)', number('margin', 0)),
      cell('호의 크기(종이의 mm)', number('arc', 0.5)),
      cell('번호의 글자 높이(종이의 mm)', number('size', 0.5)),
      cell('놓을 곳', select('where', WHERE)),
      cell('모형의 축척 1 :', number('denom', 0)),
      cell('번호를 다는 블록', words('block', { placeholder: uiText('쓰던 블록이나 세모') })),
      cell('앞 개정의 구름', select('past', PAST)),
    ),
    h('div', { class: 'bt-checks' }, yes('구름 두르기', 'clouds'), yes('번호 달기', 'tags'), yes('앞 개정의 번호에도 같은 일을 하기', 'pastTags')),
    h('p', { class: 'bt-hint' }, '처음에는 두르지 않는 것입니다. 고르면 두릅니다.'),
    h('div', { class: 'bt-checks' }, ...SKIPS.filter((k) => k !== 'mark').map((k) => check(SKIP_TEXT[k], () => set.job.also.includes(k), (v) => put({ also: SKIPS.filter((x) => (x === k ? v : set.job.also.includes(x))) })))),
  );
  const table = h('details', {}, h('summary', {}, '개정 표와 표제란'),
    h('div', { class: 'bt-checks' }, yes('개정 표에 줄 넣기', 'row'), yes('표제란의 개정 칸 고치기', 'title'), yes('꽉 찬 표에서 가장 오래된 줄 밀어내기', 'roll'), yes('잠긴 도면층의 것도 고치기', 'locked')),
    h('p', { class: 'bt-hint' }, '머리글에 날짜와 내용이 있는 표를 찾습니다. 번호와 날짜는 앞 줄의 꼴을 따릅니다. 알아보지 못하면 넣지 않고 목록에서 말합니다.'),
  );

  // --- 도면들 ------------------------------------------------------------------------
  const list = h('ul', { class: 'bt-list', 'aria-label': '개정을 표시할 도면' }) as HTMLUListElement;
  const back0 = button('도면 고르기…', () => {
    back.remove();
    pick();
  });
  const lines = new Map<number, { pic?: { of: object; view: RevisePic }; li: HTMLLIElement; state: HTMLElement; box: HTMLInputElement; text: HTMLInputElement; more: HTMLButtonElement; detail: HTMLElement; key: string; pages: number }>();
  const now = (id: number): ReviseRow => set.rows.find((r) => r.id === id)!;
  /** 낸 도면을 연다. 여기서 연 탭이 남아 있으면 그 탭으로 */
  const visit = async (r: ReviseRow): Promise<void> => {
    const made = r.out[0];
    if (!made) return;
    back.remove();
    const had1 = d.opened.get(made.blob);
    let st = had1 && app.docs.includes(had1) ? had1 : null;
    try {
      st ??= await app.openFile(made.name, await made.blob.arrayBuffer());
    } catch (e) {
      app.reportOpenError(made.name, unread(e, made.blob.size).info);
    }
    if (!st) return;
    d.opened.set(made.blob, st);
    if (app.active !== st) app.activate(st);
    // 구름을 단 배치로 간다
    const place = r.report?.clouds.find((c) => !c.dropped)?.place;
    const layout = place && st.layouts.find((l) => l.name === place);
    if (layout && app.active === st) await app.setSpace(layout.blockName);
  };
  const cloudText = (r: ReviseRow, c: CloudFacts): string => {
    const w = wordsFor({ units: r.report!.units } as never);
    const told = c.rows.map((x) => (({ kind, name }) => `${kind} ${name}${x.details.length || x.motion ? ` (${w.about(x)})` : ''}`)(w.title(x)));
    return `${c.place || uiText('모형')} · ${told.join(' · ')}${c.rows.reduce((n, x) => n + x.n, 0) < c.n ? ' …' : ''}`;
  };
  const why = (r: ReviseRow): string[] => {
    if (r.failure) return [uiText(r.failure.info.message), uiText(r.failure.info.hint)].filter(Boolean);
    const f = r.report?.refused;
    return f ? refusalText(f, r.report!.source, r.report!.warnings) : [];
  };
  const detailOf = (r: ReviseRow, pages: number): HTMLElement[] => {
    const p = (text: string, bad = false): HTMLElement => h('p', { translate: 'no', ...(bad ? { class: 'bad' } : {}) }, text);
    const out: HTMLElement[] = [p(`← ${pathOf(r.before)}`), ...why(r).map((t) => p(t, true)), ...tellOf(r, uiText, uiFill).map((t) => p(t.text, t.bad))];
    const clouds = r.report?.clouds ?? [];
    if (!clouds.length) return out;
    const fresh = set.fresh(r);
    const shown = clouds.slice(0, pages * PAGE);
    const pictures = set.pictures(r);
    const l = lines.get(r.id)!;
    const facts = clouds.map((c, i) => ({ c, no: i + 1, off: r.drop.includes(c.id) }));
    if (!pictures?.length) {
      delete l.pic;
      out.push(h('div', { class: 'bt-bar' }, h('button', { type: 'button', class: 'btn', disabled: busy(), onclick: () => void set.see(r) }, uiText('그림으로 보기'))));
    } else {
      if (l.pic?.of !== pictures) l.pic = { of: pictures, view: revisePic(pictures, facts, (id) => busy() || set.toggle(r, id, r.drop.includes(id))) };
      else l.pic.view.paint(facts);
      out.push(l.pic.view.root);
    }
    out.push(h('ul', {}, ...shown.map((c, i) => {
      const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
      box.checked = !r.drop.includes(c.id);
      box.disabled = busy();
      box.addEventListener('change', () => set.toggle(r, c.id, box.checked));
      const next = clouds[i + 1];
      const both = next && next.place === c.place && !r.merge.some((l) => l.includes(c.id) && l.includes(next.id));
      return h('li', { class: 'rv-cloud' }, h('label', {}, box, h('span', { translate: 'no' }, `${i + 1}. ${cloudText(r, c)}`)),
        ...(l.pic ? [h('button', { type: 'button', 'aria-label': uiFill('{0}번 구름을 그림에서 보기', String(i + 1)), translate: 'no', onclick: () => l.pic?.view.goto(i + 1) }, uiText('보기'))] : []),
        ...(both && fresh ? [h('button', { type: 'button', 'aria-label': uiFill('{0}번 구름을 아래 것과 합치기', String(i + 1)), translate: 'no', disabled: busy(), onclick: () => (set.join(r, [c.id, next.id]), void set.look()) }, uiText('아래와 합치기'))] : []));
    })));
    if (shown.length < clouds.length) out.push(h('button', { type: 'button', class: 'bt-more', onclick: () => ((lines.get(r.id)!.pages++), repaint(r)) }, `${clouds.length - shown.length}개 더 보기`));
    if (r.merge.length) out.push(h('div', { class: 'bt-bar' }, button('합친 것 풀기', () => (set.join(r, null), void set.look()))));
    return out;
  };
  const repaint = (r: ReviseRow): void => {
    const l = lines.get(r.id)!;
    if (l.detail.hidden) return;
    const back = l.pic?.view.hold();
    l.detail.replaceChildren(...detailOf(r, l.pages));
    back?.();
  };
  const paint = (r: ReviseRow): void => {
    let l = lines.get(r.id);
    if (!l) {
      const { id } = r;
      const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
      box.addEventListener('change', () => ((now(id).on = box.checked), paint(now(id)), paintBar()));
      const name = h('span', { id: `rv-name-${id}`, translate: 'no' }, pathOf(r.after));
      const text = h('input', { type: 'text', class: 'rv-text', 'aria-label': uiFill('{0}의 내용', pathOf(r.after)), translate: 'no', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) as HTMLInputElement;
      text.addEventListener('change', () => {
        now(id).text = text.value.trim() || null;
        paint(now(id));
        paintBar();
      });
      const state = h('span', { class: 'bt-state', translate: 'no' });
      const detail = h('div', { class: 'bt-detail', id: `rv-detail-${id}`, hidden: true });
      const more = h('button', { type: 'button', class: 'bt-more', 'aria-expanded': 'false', 'aria-controls': detail.id, 'aria-describedby': name.id }, '자세히') as HTMLButtonElement;
      more.addEventListener('click', () => {
        detail.hidden = !detail.hidden;
        more.setAttribute('aria-expanded', String(!detail.hidden));
        repaint(now(id));
      });
      const li = h('li', { class: 'bt-row' }, h('div', { class: 'bt-head' }, h('label', {}, box, name), text, state, more), detail) as HTMLLIElement;
      lines.set(id, (l = { li, state, box, text, more, detail, key: '', pages: 1 }));
    }
    const pct = r.state === 'working' && r.progress > 0 ? ` ${Math.round(r.progress * 100)}%` : '';
    const stale = !!r.report && r.state !== 'working' && !set.fresh(r);
    const said = `${stateText(r, uiText, uiFill)}${pct}${stale ? ` (${uiText('할 일을 바꿈')})` : ''}`;
    l.text.placeholder = set.job.text || uiText('내용');
    l.box.disabled = l.text.disabled = busy();
    const key = JSON.stringify([said, r.on, r.text, r.drop, r.merge, busy(), !!r.out.length]);
    if (key === l.key) return;
    l.key = key;
    l.box.checked = r.on;
    if (document.activeElement !== l.text) l.text.value = r.text ?? '';
    l.li.dataset.state = r.report?.refused ? 'failed' : r.state;
    l.state.replaceChildren(said, ...(r.out.length && !stale ? [' ', h('button', { type: 'button', class: 'bt-more', 'aria-label': uiFill('{0} 열기', r.after.name), onclick: () => void visit(now(r.id)) }, uiText('열기'))] : []));
    if (r.state !== 'working') repaint(r);
  };
  const paintAll = (): void => {
    const ids = new Set(set.rows.map((r) => r.id));
    for (const id of lines.keys()) if (!ids.has(id)) lines.delete(id);
    for (const r of set.rows) paint(r);
    const want: Element[] = set.rows.map((r) => lines.get(r.id)!.li);
    if (!want.length) want.push(h('li', { class: 'bt-none' }, '「도면 고르기…」를 눌러 고치기 전의 도면과 고친 도면을 넣으십시오. 이름으로 짝지어 비교합니다.'));
    if (want.length !== list.children.length || want.some((li, i) => li !== list.children[i])) list.replaceChildren(...want);
    paintBar();
  };

  // --- 하기와 내기 ----------------------------------------------------------------------
  const bar = h('progress', { max: '1', value: '0', 'aria-label': '진행', hidden: true }) as HTMLProgressElement;
  const look = button('미리 보기', () => ((alert.textContent = ''), void set.look()));
  const start = button('새 파일 만들기', () => ((alert.textContent = ''), void set.run()), true);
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
  const files = (): { name: string; blob: Blob }[] => outputPaths(set.rows.filter((r) => r.on && r.out.length).map((r) => ({ file: r.after as BatchFile, out: r.out })));
  const results = (): Blob => new Blob([toCsv(reviseSheet(set.rows, uiText, uiFill, why))], { type: 'text/csv;charset=utf-8' });
  const zip = button('ZIP으로 저장', () =>
    void guarded('ZIP 파일을 만드는 중…', async () => {
      const all = [...files(), { name: uiText('결과.csv'), blob: results() }];
      const made = await zipBlobs(all, (n) => (bar.value = n / all.length));
      const name = uiText('개정도면');
      made.forEach((b, i) => download(b, made.length > 1 ? `${name}-${i + 1}.zip` : `${name}.zip`));
      return made.length > 1 ? `4GB가 넘어 ZIP ${made.length}개로 나눠 저장했습니다.` : 'ZIP 파일을 저장했습니다.';
    }),
  );
  const picker = (window as unknown as { showDirectoryPicker?: (o: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker?.bind(window);
  const into = button('폴더에 저장…', () =>
    void guarded('폴더에 저장하는 중…', async () => {
      const root = await picker!({ mode: 'readwrite' });
      const all = files();
      const n = await saveInto(root, all, (k) => (bar.value = k / all.length));
      return `파일 ${n}개를 저장했습니다. 같은 이름의 파일은 덮어쓰지 않습니다.`;
    }),
  );
  const sheet = button('결과 CSV', () => download(results(), uiText('결과.csv')));

  function paintBar(): void {
    const on = busy();
    const picked = set.rows.filter((r) => r.on);
    const made = picked.some((r) => r.out.length);
    const stale = picked.some((r) => r.out.length && !set.fresh(r));
    for (const el of [form, looks, table]) el.inert = on;
    back0.disabled = on;
    look.disabled = !picked.some((r) => !r.report || !set.fresh(r));
    start.disabled = !picked.some((r) => r.state !== 'done' || !set.fresh(r));
    look.hidden = start.hidden = on;
    stop.hidden = !set.doing;
    for (const b of [zip, into]) b.disabled = on || !made || stale;
    into.hidden = !picker;
    sheet.disabled = on || !picked.some((r) => r.report || r.failure);
    bar.hidden = !on;
    if (set.doing) bar.value = set.todo ? set.finished / set.todo : 0;
    keepFocus();
  }
  /** 누른 단추가 꺼지거나 숨으면 초점이 창 밖으로 빠진다: 도는 동안은 「멈추기」로, 끝나면 누른 단추로 돌린다 */
  let pressed: HTMLButtonElement | null = null;
  const lost = (b: HTMLButtonElement): boolean => b.disabled || !!b.hidden || !b.isConnected || !!b.closest('[inert],[hidden]');
  function keepFocus(): void {
    const at = document.activeElement;
    if (!pressed || !root.isConnected || (at && at !== document.body && !(at instanceof HTMLButtonElement && root.contains(at) && (lost(at) || at === stop)))) return;
    const to = set.doing ? stop : [pressed, zip, start, back0].find((b) => !lost(b));
    if (to && to !== at) to.focus({ preventScroll: true });
  }
  const root = h('div', { class: 'bt rv' }, form, looks, table, h('div', { class: 'bt-bar' }, back0), list, h('div', { class: 'bt-foot' }, bar, status, alert, h('div', { class: 'bt-bar' }, start, look, stop, zip, into, sheet)));
  guardKeys(root);
  root.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest('button');
    if (b && b !== stop) pressed = b;
  }, true);
  set.onChange = (r) => {
    if (!r) return paintAll();
    paint(r);
    if (set.doing) bar.value = set.finished / Math.max(1, set.todo);
    else paintBar();
  };
  set.onEnd = (what, stopped) => {
    const n = (f: (r: ReviseRow) => unknown): number => set.rows.filter((r) => r.on && f(r)).length;
    const bad = n((r) => r.state === 'failed' || r.report?.refused);
    const told = [
      stopped ? '멈췄습니다. 그때까지 낸 파일은 저장할 수 있습니다.' : what !== 'run' ? `도면 ${n((r) => r.report?.clouds.length)}개에 두를 것이 있습니다. 「자세히」에서 구름을 빼거나 합칠 수 있습니다.` : `도면 ${n((r) => r.out.length)}개를 새 파일로 냈습니다.`,
      ...(bad && !stopped ? [`${bad}개는 낼 수 없습니다. 까닭은 목록에 있습니다.`] : []),
    ];
    status.replaceChildren(...told.flatMap((t, i) => [...(i ? [' '] : []), h('span', {}, t)]));
    // 창을 닫아 두었으면 명령행에 알린다
    if (!root.isConnected) app.cmd.print(told.map(uiText).join(' '), 'res');
  };
  const back = dialog('개정 표시', root, [{ label: '닫기' }]);
  (back.querySelector('.dialog') as HTMLElement | null)?.style.setProperty('width', 'min(980px, 100%)');
  d.relang = () => {
    for (const l of lines.values()) l.key = '';
    paintAll();
  };
  paintAll();
  if (set.rows.some((r) => r.out.length) && !set.doing) status.textContent = '앞서 낸 파일이 남아 있습니다.';
  (set.rows.length ? form.querySelector('input')! : back0).focus({ preventScroll: true });
}

/** 고른 구름들을 하나로: 모두를 두른 네모의 구름. 도면층과 표지는 첫째 것의 것이다 */
export async function mergeClouds(app: App, ctx: CommandContext): Promise<void> {
  const st = app.active;
  if (!st) return;
  const list = st.selection.size ? [...st.selection] : await ctx.getSelection('합칠 구름 선택:');
  if (app.active !== st || ctx.signal?.aborted) return;
  const { doc } = st;
  const own = list.map((k) => doc.entityIndex.get(k)).filter((e): e is LwPolylineEntity => !!e && isCloud(e));
  if (own.length < 2) return ctx.print('구름을 둘 이상 고르십시오.', 'err');
  if (unlockedOnly(app, own.map((e) => e.handle)).length < own.length) return ctx.print('잠긴 도면층의 구름은 합칠 수 없습니다.', 'err');
  const space = st.space;
  const block = doc.blocks.get(space)!;
  const at = own.map((e) => block.entities.indexOf(e));
  if (at.some((i) => i < 0)) return ctx.print('같은 공간의 구름을 고르십시오.', 'err');
  // 첫 구름이 선 방향으로 돌려서 두른다
  const pts = own.map((e) => Array.from({ length: e.verts.length / 3 }, (_, i) => ({ x: e.verts[3 * i]!, y: e.verts[3 * i + 1]! })));
  const chords = pts[0]!.map((p, i, l) => ((q) => ({ l: Math.hypot(q.x - p.x, q.y - p.y), a: Math.atan2(q.y - p.y, q.x - p.x) }))(l[(i + 1) % l.length]!));
  const arc = [...chords].sort((a, b) => a.l - b.l)[chords.length >> 1]!.l;
  const angle = ((t) => t - Math.round(t / (Math.PI / 2)) * (Math.PI / 2))(chords[0]!.a);
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const local = pts.flat().map((p) => ({ x: p.x * c + p.y * s, y: p.y * c - p.x * s }));
  const b = local.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const corners = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => ({ x: x! * c - y! * s, y: x! * s + y! * c }));
  const verts = corners.flatMap((p, i) => ((q) => ((l) => ((n) => cloudVertices([p, q], false, { minArc: l / n, maxArc: l / n }).slice(0, -1))(Math.max(1, Math.round(l / arc))))(Math.hypot(q.x - p.x, q.y - p.y)))(corners[(i + 1) % 4]!));
  const first = own[0]!;
  const ops: EditOp[] = own.slice(1).map((entity): EditOp => ({ kind: 'remove', block: space, entity, index: block.entities.indexOf(entity) })).sort((x, y) => (y as { index: number }).index - (x as { index: number }).index);
  ops.unshift({ kind: 'modify', block: space, before: first, after: { ...first, ...packLw(verts), closed: true } as Entity, index: at[0]! });
  st.session.commit({ label: 'REVISIONSET', ops, group: ctx.group });
  app.setSelection([first.handle], 'replace');
  ctx.print(`구름 ${own.length}개를 하나로 합쳤습니다.`);
}
