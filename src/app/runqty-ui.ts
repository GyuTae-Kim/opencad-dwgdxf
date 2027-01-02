/**
 * 배관 · 배선 수량의 판과 화면의 그림(RUNQTY — 804차). 셈은 runqty.ts와 edit/runs.
 *  - 도면 위에 센 길을 색으로 보인다: 굵기를 아는 것 · 짐작한 것 · 모르는 것. 표의 줄을 누르면 그 줄의 선과 자리만 굵게 빛나고 그 객체들을 고른다
 *  - 세지 않은 도면층, 어느 선의 것인지 모르는 굵기의 글, 이어질 듯한데 떨어진 끝을 번호를 단 단추로 보인다
 *  - 도면은 「표 넣기」를 누를 때만 바뀐다
 */
import { MODEL_SPACE } from '../core/model';
import type { Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { toCsv } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { type By, type RunQty, type RunRow, itemOf, runsOf } from './runqty';
import { manyOf, putRuns, runBox } from './runset-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import type { QuickPaint } from './view';

/** 물량의 판들은 한자리에 겹쳐 놓이고 뒤에 붙인 것이 위에 보인다: 열 때마다 맨 위로 옮긴다(832차). 내역서에서 「열기」를 누르면 연 판이 내역서 뒤에 숨었다 */
export function onTop(el: HTMLElement): void {
  for (let x = el.nextElementSibling; x; x = x.nextElementSibling) if (x.classList.contains('rq-panel')) return void el.parentElement!.append(el);
}
export const RUN_STYLE = `
.rq-panel{position:absolute;top:40px;right:8px;z-index:5;display:flex;flex-direction:column;width:min(400px,calc(100% - 16px));max-height:calc(100% - 130px);cursor:default;border:1px solid var(--border-soft);border-radius:8px;background:var(--bg-panel);box-shadow:0 8px 24px rgba(0,0,0,.4);color:var(--text);font-size:12.5px;user-select:none;-webkit-user-select:none;overflow:hidden}
.rq-panel[hidden],.rq-panel [hidden]{display:none!important}
.rq-panel:has(~.rq-over:not([hidden])){visibility:hidden}
.rq-head{display:flex;align-items:center;gap:6px;padding:4px 4px 4px 10px;border-bottom:1px solid var(--border)}
.rq-head h2{flex:1;margin:0;font-size:13px;font-weight:600}
.rq-head button{display:inline-flex;align-items:center;justify-content:center;min-width:30px;min-height:30px;padding:0;border:0;border-radius:4px;background:transparent;color:inherit;cursor:pointer}
.rq-head svg{width:18px;height:18px}
.rq-main{flex:0 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain}
.rq-said{padding:6px 10px;border-bottom:1px solid var(--border);line-height:1.45;overflow-wrap:anywhere}
.rq-said p,.rq-box p{margin:0 0 3px;line-height:1.45;overflow-wrap:anywhere}
.rq-panel .dim{color:var(--text-dim)}
.rq-panel .bad{color:var(--danger)}
.rq-said summary{min-height:26px;align-content:center;color:var(--text-dim);cursor:pointer}
.rq-said button,.rq-box p button{min-width:28px;min-height:26px;margin:0 2px 2px 0;padding:0 6px;border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input);color:var(--text);font:inherit;cursor:pointer}
.rq-box{padding:0 10px;border-bottom:1px solid var(--border)}
.rq-box summary{min-height:30px;align-content:center;font-weight:600;cursor:pointer}
.rq-box[open]{padding-bottom:8px}
.rq-field{display:flex;align-items:center;gap:8px;margin:4px 0}
.rq-field>span{flex:1;min-width:0}
.rq-panel :is(select,input:not([type=checkbox])){box-sizing:border-box;min-height:28px;padding:0 6px;background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:4px;font:inherit}
.rq-field :is(select,input:not([type=checkbox])){width:150px;min-width:0}
.rq-line{display:flex;align-items:center;gap:8px;min-height:28px}
.rq-line label{display:flex;flex:1;align-items:center;gap:8px;min-width:0;min-height:28px;overflow-wrap:anywhere;cursor:pointer}
.rq-line input[type=checkbox]{flex:none;width:16px;height:16px;margin:0;accent-color:var(--accent)}
.rq-line input:not([type=checkbox]){width:72px}
.rq-line .name{flex:1;min-width:0;width:auto}
.rq-line .off{min-width:28px;min-height:28px;padding:0;border:0;border-radius:4px;background:transparent;color:inherit;cursor:pointer}
.rq-line .off svg{width:16px;height:16px}
.rq-row{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}
.rq-row input:not([type=checkbox]){flex:1;width:80px;min-width:80px}
.rq-scroll{overflow-x:auto;overscroll-behavior:contain}
.rq-scroll table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
.rq-scroll :is(td,th){padding:3px 6px;border-bottom:1px solid var(--border);text-align:end}
.rq-scroll :is(td,th):first-child{text-align:start}
.rq-scroll td:first-child button{min-width:28px;min-height:26px;padding:0 4px;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:start;overflow-wrap:anywhere;cursor:pointer}
.rq-scroll td .rq-said button{min-width:28px;padding:0 6px;border:1px solid var(--border-soft);background:var(--bg-input);text-align:center}
.rq-scroll td .rq-said{padding:2px 0;border:0}
.rq-scroll tr.on{background:var(--bg-hover)}
.rq-scroll th[scope=colgroup]{font-weight:600}
.rq-scroll small{display:block;color:var(--text-dim);font-size:11px}
.rq-acts{display:flex;flex-wrap:wrap;gap:4px;padding:6px 8px 8px;border-top:1px solid var(--border)}
.rq-panel button:not(.btn):hover{background:var(--bg-hover)}
.rq-panel :is(button,input,select,summary):focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
@media (pointer:coarse){.rq-head button,.rq-line .off,.rq-said summary{min-height:26px;align-content:center;color:var(--text-dim);cursor:pointer}
.rq-said button,.rq-box p button{min-width:40px;min-height:40px}.rq-line,.rq-line label,.rq-box summary,.rq-scroll td:first-child button{min-height:40px}.rq-panel :is(select,input:not([type=checkbox])){min-height:36px;font-size:16px}.rq-acts button,.rq-row .btn{min-height:40px}}
@media (max-width:599.98px){.rq-panel{top:6px;left:8px;right:8px;width:auto;max-height:52%}}
@media (max-height:479.98px) and (min-width:600px){.rq-panel{top:4px;right:4px;width:340px;max-height:calc(100% - 8px)}}
@media (max-width:599.98px),(max-height:479.98px){.rq-panel.asking :is(.rq-acts,.rq-main>:not(.rq-said)){display:none}}
`;

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const FOLDS: Record<RunQty['cfg']['fold'], string> = { auto: '굵기나 가운데 선으로 알아봄', bare: '굵기를 모르는 두 줄도 하나로', all: '나란한 두 줄은 모두 하나로', no: '선마다 따로' };
const LEADS: Record<RunQty['cfg']['leads'], string> = { auto: '화살이 있는 것만 뺌', all: '지시선으로 보이면 모두 뺌', no: '모두 관으로 셈' };
const SPLIT: Record<By, string> = { layer: '도면층', color: '도면층과 색', ltype: '도면층과 선종류', both: '도면층과 색과 선종류' };
/** 한 번에 보이는 도면층과 번호 단추의 수. 나머지는 「더 보기」로 */
const PAGE = 12;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const metres = (v: number): string => `${fixed(v, 2)} m`;

const panels = new WeakMap<App, RunPanel>();

/** RUNQTY: arg는 판의 단추가 준다 — T 표 넣기, S 넣은 표 맞추기, ZONE 구역 두르기, ALIKE 고른 객체와 같은 기호, MANY 여러 도면을 모은 표 넣기 */
export async function runQty(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new RunPanel(app);
  panels.set(app, panel);
  const what = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && what !== 'T' && what !== 'S' && what !== 'MANY') await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  if (app.active !== st || ctx.signal?.aborted) return;
  const set = runsOf(app, st);
  if (!what) return panel.show(set);
  // 도면에서 고르거나 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(true);
  try {
    if (what === 'T') await panel.table(ctx, set);
    else if (what === 'S') await panel.refit(ctx, set);
    else if (what === 'MANY') await panel.many(ctx, set);
    else if (what === 'ZONE') {
      const a = await ctx.getPoint('구역의 첫 번째 구석 지정:');
      if (!('point' in a)) return;
      const p = a.point;
      const b = await ctx.getPoint('반대 구석 지정:', { base: p, rubber: (q) => [{ pts: [p.x, p.y, q.x, p.y, q.x, q.y, p.x, q.y], closed: true, dashed: true }] });
      if (!('point' in b) || app.active !== st || ctx.signal?.aborted) return;
      panel.zoned(set, [Math.min(p.x, b.point.x), Math.min(p.y, b.point.y), Math.max(p.x, b.point.x), Math.max(p.y, b.point.y)]);
    } else if (what === 'ALIKE') {
      const list = st.selection.size ? [...st.selection] : await ctx.getSelection('기호 하나를 이루는 객체 선택:');
      if (list.length && app.active === st && !ctx.signal?.aborted) panel.alike(set, list);
    }
  } finally {
    panel.asking(false);
  }
}

class RunPanel {
  private el: HTMLElement | null = null;
  private set: RunQty | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '수량' });
  private readonly acts = h('div', { class: 'rq-acts' });
  /** 고른 줄 */
  private sel = '';
  private all = false;
  /** 넣은 표가 지금과 다른지 */
  private old = false;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '배관 · 배선 수량' }, h('div', { class: 'rq-head' }, h('h2', {}, '배관 · 배선 수량'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.forms), this.acts);
    for (const t of HELD) el.addEventListener(t, (ev) => ev.stopPropagation(), { passive: true });
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        this.close();
      }
      ev.stopPropagation();
    });
    this.app.view.el.append(el);
    this.app.coverEls.push(el);
    // 값을 끼운 글은 번역층이 닿지 않는다: 화면 언어를 바꾸면 다시 적는다
    el.closest('#app')?.addEventListener('languagechange', () => this.set && this.render());
    return el;
  }

  show(set: RunQty): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.sel, this.all, this.old] = ['', false, false];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.runs = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.runs = null;
    this.app.view.requestOverlay();
    if (inside) (document.activeElement as HTMLElement | null)?.blur();
  }
  asking(on: boolean): void {
    this.el?.classList.toggle('asking', on);
  }
  private tell(text: string, bad = false): void {
    this.result.className = bad ? 'bad' : '';
    this.result.replaceChildren(own(text));
    this.result.hidden = false;
    this.result.scrollIntoView?.({ block: 'nearest' });
  }

  // --- 명령에서 부르는 것 ---------------------------------------------------------------

  async table(ctx: CommandContext, set: RunQty): Promise<void> {
    if (!set.rows.length) return ctx.print('셀 것이 없습니다. 먼저 셀 도면층을 고르십시오.', 'err');
    if ((await set.insertTable(ctx)) && this.set === set) {
      this.old = false;
      this.render();
      this.tell(uiText('표를 넣었습니다. 도면을 고친 뒤 「넣은 표 맞추기」를 누르면 지금 값으로 바꿉니다.'));
    }
  }
  async many(ctx: CommandContext, set: RunQty): Promise<void> {
    // 넣기 전에 열린 도면의 지금 값으로
    await manyOf(set).run();
    if ((await putRuns(ctx, set)) && this.set === set) {
      this.render();
      this.tell(uiText('모은 표를 넣었습니다. 다른 도면을 고치면 다시 세어 새로 넣으십시오.'));
    }
  }
  async refit(ctx: CommandContext, set: RunQty): Promise<void> {
    const done = await set.refit(ctx);
    if (this.set !== set) return;
    this.old = false;
    this.render();
    this.tell(uiText(done ? '넣은 표를 지금 값에 맞췄습니다.' : '바꿀 것이 없습니다.'));
  }
  zoned(set: RunQty, rect: RunQty['cfg']['zones'][number]['rect']): void {
    const { zones } = set.cfg;
    let n = zones.length + 1;
    while (zones.some((z) => z.name === uiFill('구역 {0}', String(n)))) n++;
    set.set({ zones: [...zones, { name: uiFill('구역 {0}', String(n)), rect }] });
    this.show(set);
    this.tell(uiText('구역을 넣었습니다. 구역의 금에 걸친 선은 안에 든 길이만 셉니다.'));
  }
  alike(set: RunQty, from: string[]): void {
    const found = set.alike(from);
    this.show(set);
    if (!found.length) return this.tell(uiText('동그라미 · 호 · 선 · 글로 이루어진 객체를 고르십시오. 블록은 이미 세고 있습니다.'), true);
    const { drawn } = set.cfg;
    let n = drawn.length + 1;
    while (drawn.some((d) => d.name === uiFill('기호 {0}', String(n)))) n++;
    const name = uiFill('기호 {0}', String(n));
    set.set({ drawn: [...drawn, { name, from }] });
    this.render();
    this.tell(uiFill('같은 기호 {0}개를 찾았습니다. 이름은 「기호」에서 고칩니다.', String(found.length)));
  }

  // --- 칸 -------------------------------------------------------------------------

  private button(label: string, onclick: () => void, main = false): HTMLButtonElement {
    return h('button', { type: 'button', class: main ? 'btn primary' : 'btn', onclick }, label) as HTMLButtonElement;
  }
  private select(list: readonly (readonly [string, string, boolean?])[], value: string, change: (v: string) => void): HTMLSelectElement {
    const s = h('select', {}, ...list.map(([v, t, keep]) => h('option', { value: v, ...(keep ? { translate: 'no' } : {}) }, t))) as HTMLSelectElement;
    s.value = value;
    s.addEventListener('change', () => change(s.value));
    return s;
  }
  private field(label: string, control: HTMLElement): HTMLElement {
    return h('label', { class: 'rq-field' }, h('span', {}, label), control);
  }
  /** 0 이상의 수. 아니면 앞의 값으로 되돌리고 까닭을 말한다 */
  private number(value: number, take: (v: number) => void, more: Record<string, string> = {}, empty = false): HTMLInputElement {
    const i = h('input', { type: 'text', inputmode: 'decimal', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: empty && !value ? '' : String(value), ...more }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = empty && !i.value.trim() ? 0 : parseDecimal(i.value);
      if (v >= 0 && Number.isFinite(v)) return take(v);
      i.value = empty && !value ? '' : String(value);
      this.tell(uiText('0 이상의 수를 넣으십시오. 앞의 값으로 두었습니다.'), true);
    });
    return i;
  }
  private to(cfg: Partial<RunQty['cfg']>): void {
    this.set?.set(cfg);
    this.render();
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    const at = document.activeElement;
    const name = at instanceof HTMLElement && this.el.contains(at) ? (at.getAttribute('aria-label') ?? at.closest('label')?.textContent ?? at.textContent) : null;
    this.notes(set);
    this.rows(set);
    this.boxes(set);
    const none = !set.rows.length;
    const put = this.button(this.old ? '넣은 표 맞추기' : '표 넣기', () => void this.app.run('RUNQTY', this.old ? 'S' : 'T'), true);
    put.disabled = none;
    put.hidden = this.app.viewOnly;
    const csv = this.button('CSV로 저장', () => this.save(set, 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, 'xlsx'));
    csv.disabled = xlsx.disabled = none;
    this.acts.replaceChildren(put, csv, xlsx, this.button(set.cfg.was ? '앞의 값 지우기' : '지금 값과 견주기 시작', () => (set.keep(), this.render())));
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => (x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
    void set.tableLate().then((late) => {
      if (this.set !== set || late === this.old) return;
      this.old = late;
      this.render();
    });
  }

  private notes(set: RunQty): void {
    const { read, cfg } = set;
    const runs = set.rows.filter((r) => r.kind === 'run');
    const sum = (f: (r: RunRow) => number): number => runs.reduce((n, r) => n + f(r), 0);
    const p = (text: string, cls = '', ...more: Node[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const [all, guess, none] = [sum((r) => r.sum), sum((r) => r.guess), sum((r) => (r.size ? 0 : r.sum))];
    const spots = (say: string, list: readonly { at: Vec2; text?: string }[], label: string): HTMLElement[] =>
      list.length ? [p(uiFill(say, String(list.length)), 'bad', document.createTextNode(' '), ...list.slice(0, this.all ? Infinity : PAGE).map((x, i) => h('button', { type: 'button', translate: 'no', 'aria-label': `${uiFill(label, String(i + 1))}${x.text ? ` ${x.text}` : ''}`, onclick: () => this.go([x.at]) }, x.text ?? String(i + 1))))] : [];
    const lost = set.lost();
    const hidden = Math.max(read?.stray.length ?? 0, read?.loose.length ?? 0, read?.twins.length ?? 0, read?.maybe.length ?? 0) > PAGE && !this.all;
    const how = [
      ...(read?.twice.n ? [uiFill('겹쳐 그린 선 {0}개({1})는 한 번만 셌습니다.', String(read.twice.n), metres(read.twice.len / 1000))] : []),
      ...(read?.folded ? [uiFill('두 줄로 그린 관 {0}곳은 가운데 길이로 셌습니다.', String(read.folded))] : []),
      ...(read?.jumps ? [uiFill('뛰어넘는 반원 {0}곳은 곧은 길이로 셌습니다.', String(read.jumps))] : []),
      ...(read?.bridged.n ? [uiFill('끊긴 자리 {0}곳({1})은 이어서 셌습니다.', String(read.bridged.n), metres(read.bridged.len / 1000))] : []),
      ...(read?.led ? [uiFill('셀 도면층에 그린 지시선 {0}개는 관으로 세지 않았습니다.', String(read.led))] : []),
      ...(set.legends ? [uiFill('범례로 본 객체 {0}개는 뺐습니다.', String(set.legends))] : []),
    ].map((t) => p(t, 'dim'));
    const shut = this.said.querySelector('details');
    this.said.replaceChildren(
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「셀 것」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      p(runs.length ? uiFill('길이 {0}', metres(all)) : uiText('셀 선이 없습니다. 「셀 것」에서 배관이나 배선의 도면층을 고르십시오.')),
      ...(set.missed.length
        ? [p(uiFill('굵기를 적은 선이 있는데 세지 않는 도면층 {0}개. 배관이나 배선이면 눌러 셀 것에 넣으십시오.', String(set.missed.length)), cfg.layers ? 'dim' : 'bad', document.createTextNode(' '), ...set.missed.map((l) => h('button', { type: 'button', translate: 'no', 'aria-label': uiFill('{0} 도면층도 세기', set.layerName(l)), onclick: () => this.to({ layers: [...set.layers.filter((x) => x.on).map((x) => x.key), l] }) }, set.layerName(l))))]
        : []),
      ...(guess > 0.005 ? [p(uiFill('굵기가 적히지 않아 이어진 선에서 짐작한 길이 {0}', metres(guess)), 'dim')] : []),
      ...(none > 0.005 ? [p(uiFill('굵기를 알 수 없는 선 {0}', metres(none)), 'bad')] : []),
      ...(read?.twins.length
        ? [
            ...spots('굵기를 모르는 나란한 두 줄 {0}곳: 관 하나를 두 줄로 그린 것이면 두 배로 셌습니다', read.twins.map((t) => ({ at: { x: (t.pts[0].x + t.pts[1].x) / 2, y: (t.pts[0].y + t.pts[1].y) / 2 } })), '나란한 두 줄 {0}'),
            h('p', {}, this.button('하나로 세기', () => this.to({ fold: 'bare' })), document.createTextNode(' '), this.button('따로 세는 것이 맞음', () => this.to({ fold: 'no' }))),
          ]
        : []),
      ...(read?.maybe.length
        ? [
            ...spots('굵기에서 비스듬히 나간 선 {0}곳: 지시선이면 관으로 잘못 셌습니다', read.maybe, '지시선일 수 있는 선 {0}'),
            h('p', {}, this.button('지시선이니 빼기', () => this.to({ leads: 'all' })), document.createTextNode(' '), this.button('관이 맞음', () => this.to({ leads: 'no' }))),
          ]
        : []),
      ...(read
        ? [
            ...spots('앞에 이어질 듯한 선이 있는데 떨어진 끝 {0}곳', read.loose.map((at) => ({ at })), '떨어진 끝 {0}'),
            ...spots('어느 선의 것인지 모르는 굵기 {0}개', read.stray, '모르는 굵기 {0}'),
          ]
        : []),
      ...(hidden ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      ...(how.length ? [h('details', shut?.open ? { open: true } : {}, h('summary', {}, '셈한 법'), ...how)] : []),
      ...(lost.length ? [p(`${uiText('앞에는 있었으나 지금은 없는 것')}: ${lost.map(({ key, was }) => `${keyText(key)} ${fixed(was, 2)}`).join(', ')}`, 'bad')] : []),
      ...(cfg.was ? [p(uiText('표에 앞의 값과의 차를 함께 적습니다.'), 'dim')] : []),
      this.result,
    );
  }

  private rows(set: RunQty): void {
    const { cfg } = set;
    const waste = cfg.waste > 0;
    const cols = ['항목', '규격', '수량', ...(waste ? ['할증 뒤'] : [])];
    const long = (r: RunRow): boolean => r.kind !== 'fit' && r.kind !== 'symbol';
    const say = (r: RunRow, v: number): string => (long(r) ? metres(v) : String(v));
    const line = (r: RunRow): HTMLElement => {
      const item = itemOf(r, uiText);
      const d = set.change(r);
      return h('tr', this.sel === r.key ? { class: 'on' } : {},
        h('td', {}, h('button', { type: 'button', 'aria-pressed': String(this.sel === r.key), 'aria-label': [r.zone, r.sys, item, r.size].filter(Boolean).join(' '), onclick: () => this.pick(set, r) }, item)),
        h('td', {}, r.size || (long(r) ? uiText('굵기 모름') : '')),
        h('td', {}, say(r, r.sum), ...(r.guess > 0.0005 ? [h('small', {}, uiFill('짐작 {0}', say(r, r.guess)))] : []), ...(r.twin > 0.005 ? [h('small', {}, uiFill('두 번일 수 있음 {0}', say(r, r.twin)))] : []), ...(d ? [h('small', {}, `${d > 0 ? '+' : ''}${say(r, d)}`)] : [])),
        ...(waste ? [h('td', {}, long(r) ? metres(set.withWaste(r)) : '')] : []));
    };
    const out: HTMLElement[] = [];
    let was = '\u0000';
    for (const r of set.rows) {
      const head = [r.zone, r.kind === 'symbol' ? uiText('기호') : r.sys].filter(Boolean).join(' · ');
      // 계통이 바뀔 때마다 이름을 한 줄로
      if (head !== was && head) out.push(h('tr', {}, h('th', { scope: 'colgroup', colspan: String(cols.length) }, head)));
      was = head;
      out.push(line(r));
    }
    this.body.hidden = !set.rows.length;
    this.body.replaceChildren(h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, uiText(c))))), h('tbody', {}, ...out)));
  }

  private boxes(set: RunQty): void {
    const { cfg } = set;
    const open = [...this.forms.querySelectorAll('details')].map((d) => d.open);
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const check = (label: string, on: boolean, change: (on: boolean) => void): HTMLElement => {
      const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
      i.checked = on;
      i.addEventListener('change', () => change(i.checked));
      return h('label', {}, i, own(label));
    };
    const picked = set.layers.filter((l) => l.on).map((l) => l.key);
    const layers = [...set.layers].sort((a, b) => +b.on - +a.on || b.long - a.long);
    const shown = this.all ? layers : layers.slice(0, Math.max(PAGE, picked.length));
    const what = box(0, !picked.length, '셀 것',
      ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[4, 5, 6, 1, 2].map((u): [string, string, boolean] => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr, true])], String(cfg.mm), (v) => this.to({ mm: Number(v) })))]),
      h('p', { class: 'dim' }, '배관이나 배선을 그린 도면층을 고르십시오. 고르지 않은 도면층은 세지 않습니다.'),
      ...shown.map((l) => h('div', { class: 'rq-line' }, check(`${set.layerName(l.key)} (${metres(l.long)})`, l.on, (on) => this.to({ layers: on ? [...picked, l.key] : picked.filter((k) => k !== l.key) })))),
      ...(shown.length < layers.length ? [this.button(uiFill('{0}개 더 보기', String(layers.length - shown.length)), () => ((this.all = true), this.render()))] : []),
      this.field('계통 나누기', this.select(Object.entries(SPLIT), cfg.by, (v) => this.to({ by: v as By }))),
      ...(cfg.by === 'layer' && Math.max(set.looks.color, set.looks.ltype) > 1 ? [h('p', { class: 'dim' }, own(uiFill('한 도면층에 색 {0}가지, 선종류 {1}가지가 있습니다. 계통마다 달리 그렸으면 「계통 나누기」에서 나누십시오.', String(set.looks.color), String(set.looks.ltype))))] : []),
      this.field('두 줄로 그린 관', this.select(Object.entries(FOLDS), cfg.fold, (v) => this.to({ fold: v as RunQty['cfg']['fold'] }))),
      this.field('셀 도면층의 지시선', this.select(Object.entries(LEADS), cfg.leads, (v) => this.to({ leads: v as RunQty['cfg']['leads'] }))),
      this.field('이어서 셀 틈(mm)', this.number(cfg.gap, (v) => this.to({ gap: v }))),
      h('div', { class: 'rq-line' }, ((l) => (l.lastElementChild!.replaceWith(h('span', {}, '이음쇠도 세기')), l))(check('', cfg.fits, (on) => this.to({ fits: on })))),
      this.field('할증(%)', this.number(cfg.waste, (v) => this.to({ waste: v }))),
    );
    const names = set.names();
    const marks = box(1, false, '기호',
      h('p', { class: 'dim' }, '오르내리는 자리의 기호에 높이를 넣으면 그 굵기의 수직 길이로 더합니다.'),
      ...names.map(({ name, n, drawn }) => h('div', { class: 'rq-line' },
        check(`${name} (${n})`, !cfg.off.includes(name), (on) => this.to({ off: on ? cfg.off.filter((x) => x !== name) : [...cfg.off, name] })),
        this.number(cfg.rise[name] ?? 0, (v) => this.to({ rise: { ...cfg.rise, [name]: v } }), { 'aria-label': uiFill('{0}의 높이(m)', name), placeholder: uiText('높이 m'), translate: 'no' }, true),
        ...(drawn ? [this.name(name, (to) => this.to({ drawn: cfg.drawn.map((d) => (d.name === name ? { ...d, name: to } : d)) }), () => this.to({ drawn: cfg.drawn.filter((d) => d.name !== name) }), names.map((x) => x.name))].flat() : []))),
      h('div', { class: 'rq-row' }, this.button('고른 객체와 같은 기호 세기', () => void this.app.run('RUNQTY', 'ALIKE'))),
    );
    const zones = box(2, false, '구역',
      ...cfg.zones.map((z, i) => h('div', { class: 'rq-line' }, ...this.name(z.name, (to) => this.to({ zones: cfg.zones.map((x, k) => (k === i ? { ...x, name: to } : x)) }), () => this.to({ zones: cfg.zones.filter((_, k) => k !== i) }), cfg.zones.map((x) => x.name)))),
      h('div', { class: 'rq-row' }, this.button('구역 두르기', () => void this.app.run('RUNQTY', 'ZONE'))),
    );
    // 고르기나 도면이 바뀐 뒤의 열린 도면은 표를 펼 때 다시 센다
    const many = box(3, false, '여러 도면', ...runBox(this.app, set, (text, bad) => this.tell(text, bad), () => this.set === set && this.render()));
    this.forms.replaceChildren(what, marks, zones, many);
  }
  /** 이름을 고치는 칸과 빼는 단추. 다른 것과 같은 이름은 받지 않는다 */
  private name(value: string, take: (v: string) => void, drop: () => void, taken: readonly string[]): HTMLElement[] {
    const i = h('input', { type: 'text', class: 'name', value, translate: 'no', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': uiFill('{0}의 이름', value) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = i.value.trim();
      if (v && !taken.some((t) => t !== value && t === v)) return take(v);
      i.value = value;
      this.tell(uiText('비었거나 이미 있는 이름입니다. 앞의 이름으로 두었습니다.'), true);
    });
    return [i, h('button', { type: 'button', class: 'off', title: uiText('빼기'), 'aria-label': uiFill('{0} 빼기', value), translate: 'no', html: icon('close2'), onclick: drop })];
  }

  private save(set: RunQty, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    const sheet = set.csv(uiText);
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_배관배선수량.csv', stem));
    const n = sheet.columns.indexOf(uiText('수량'));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i < n ? 22 : 14)), uiText('배관 · 배선 수량'), { cols: new Set(sheet.columns.flatMap((_, i) => (i >= n ? [i] : []))), places: 2 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_배관배선수량.xlsx', stem)));
  }

  /** 줄을 누르면 그 객체들을 고르고 판에 가리지 않게 보인다. 다시 누르면 푼다 */
  private pick(set: RunQty, r: RunRow): void {
    this.sel = this.sel === r.key ? '' : r.key;
    this.render();
    if (!this.sel) return;
    if (!this.app.busyCommand && this.app.active === set.st && set.st.space === MODEL_SPACE) this.app.setSelection([...r.on].filter((k) => set.st.doc.entityIndex.has(k)), 'replace');
    this.go([...r.lines.flatMap((l) => l.pts), ...r.spots]);
  }
  private go(pts: readonly Vec2[]): void {
    const r = this.set?.mm ? 1500 / this.set.mm : 1500;
    const b = pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    if (pts.length) showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }

  // --- 그림 -----------------------------------------------------------------------

  private paint({ g, W, dark, area }: QuickPaint): void {
    const { set, app } = this;
    if (!set) return;
    if (this.el) this.el.hidden = app.active !== set.st || !!set.st.blockEdit;
    if (app.active !== set.st || set.st.space !== MODEL_SPACE || set.st.blockEdit) return;
    if (set.late && !app.busyCommand) queueMicrotask(() => {
      if (this.set !== set || !set.late) return;
      set.load();
      this.render();
    });
    const [blue, amber, red, green] = dark ? ['#5aaaff', '#ffb84d', '#ff7a6b', '#57d68d'] : ['#1959c8', '#a85b00', '#c0321f', '#1c7f45'];
    const seen = (p: Vec2): boolean => p.x > area.x0 - 60 && p.x < area.x1 + 60 && p.y > area.y0 - 60 && p.y < area.y1 + 60;
    const draw = (lines: Iterable<readonly Vec2[]>, color: string, wide: number, dash: number[] = []): void => {
      g.beginPath();
      for (const pts of lines) pts.forEach((q, i) => ((p) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)))(W(q.x, q.y)));
      g.strokeStyle = color;
      g.lineWidth = wide;
      g.setLineDash(dash);
      g.stroke();
    };
    g.save();
    g.lineCap = 'round';
    const row = set.rows.find((r) => r.key === this.sel);
    const edges = set.read?.edges ?? [];
    g.globalAlpha = row ? 0.35 : 0.8;
    draw(edges.filter((e) => e.how === 'said' || e.how === 'along').map((e) => e.pts), blue!, 2.5);
    draw(edges.filter((e) => e.how === 'guess').map((e) => e.pts), amber!, 2.5, [8, 5]);
    draw(edges.filter((e) => e.how === 'none').map((e) => e.pts), red!, 2.5, [3, 4]);
    g.globalAlpha = 1;
    if (row) {
      draw(row.lines.map((l) => l.pts), green!, 5);
      for (const c of row.spots) {
        const p = W(c.x, c.y);
        if (!seen(p)) continue;
        g.beginPath();
        g.arc(p.x, p.y, 9, 0, Math.PI * 2);
        g.lineWidth = 3;
        g.setLineDash([]);
        g.stroke();
      }
    }
    for (const z of set.cfg.zones) draw([[[0, 1], [2, 1], [2, 3], [0, 3], [0, 1]].map(([x, y]) => ({ x: z.rect[x!]!, y: z.rect[y!]! }))], green!, 1.5, [6, 4]);
    for (const c of set.read?.loose ?? []) {
      const p = W(c.x, c.y);
      if (!seen(p)) continue;
      g.beginPath();
      g.arc(p.x, p.y, 7, 0, Math.PI * 2);
      g.strokeStyle = red!;
      g.lineWidth = 2;
      g.setLineDash([]);
      g.stroke();
    }
    g.restore();
  }
}
/** 앞의 값의 열쇠를 글로 */
const keyText = (key: string): string => {
  const [kind, zone, sys, name, size, fit] = key.split('\n');
  const m = /^([a-z]+)(\d+)$/.exec(fit ?? '');
  return [zone, sys, itemOf({ kind: kind as RunRow['kind'], name: name ?? '', ...(m ? { fit: { kind: m[1] as NonNullable<RunRow['fit']>['kind'], n: Number(m[2]) } } : {}) }, uiText), size].filter(Boolean).join(' ');
};
