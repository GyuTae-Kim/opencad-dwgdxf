/**
 * 기초 · 슬래브 물량의 판과 화면의 그림(SLABQTY — 817차). 셈은 slab.ts와 edit/slab. 판의 꼴은 배관 · 배선 수량(runqty-ui.ts)과 같다
 *  - 도면 위에 센 칸과 기초를 칠해 보인다. 표의 줄을 누르면 그 부호의 것만 짙게 보이고, 하나하나로 갈 수 있다
 *  - 세지 않은 부호와 부호가 없는 칸을 까닭과 함께 번호를 단 단추로 보인다
 *  - 도면은 「표 넣기」나 「바닥 테두리 그리기」를 누를 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { toCsv } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import type { NoSteel } from '../edit/slab/calc';
import { LIMITS, type NumKey, type SlabCfg } from '../edit/slab/mark';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { RUN_STYLE, onTop } from './runqty-ui';
import { type BaseRow, PARTS, type SlabQty, WHY, type Why, pileKg, slabOf } from './slab';
import { putSlabs, slabBox } from './slabset-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import type { QuickPaint } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
/** 한 번에 보이는 번호 단추와 도면층의 수. 나머지는 「모두 보기」로 */
const PAGE = 12;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const NO_STEEL: Record<NoSteel, string> = { none: '일람표에 배근이 없음', unread: '배근을 읽지 못함', layer: '위와 아래를 적지 않음', long: '말뚝의 길이를 적지 않음', half: '주근과 띠철근 가운데 하나만 적음', made: '만들어 온 말뚝에 적힌 배근은 두부의 것일 수 있음', thin: '피복이 말뚝의 지름보다 큼' };
const LEANS: readonly (readonly [NumKey, string])[] = [['lean', '버림콘크리트 두께(mm)'], ['leanOut', '버림콘크리트를 내민 폭(mm)'], ['rubble', '잡석 두께(mm)'], ['rubbleOut', '잡석을 내민 폭(mm)']];
const REBARS: readonly (readonly [NumKey, string])[] = [
  ['coverF', '기초의 피복(mm)'],
  ['coverS', '슬래브의 피복(mm)'],
  ['bend', '기초 철근의 끝을 구부린 길이(mm)'],
  ['anchor', '정착(지름의 배)'],
  ['lap', '이음 길이(지름의 배)'],
  ['extra', '잘라 낸 상부근의 여장(지름의 배)'],
  ['zone', '슬래브의 단부(짧은 쪽 안목 길이의 %)'],
  ['inset', '슬래브의 첫 가닥까지(mm)'],
  ['stock', '정척(mm). 0이면 나누지 않음'],
];
/** 말뚝의 배근을 읽었을 때만 보이는 칸(821차) */
const PILES: readonly (readonly [NumKey, string])[] = [['coverP', '말뚝의 피복(mm)'], ['hook', '띠철근의 갈고리(지름의 배)'], ['turns', '나선의 두 끝에서 더 감는 수']];
const panels = new WeakMap<App, SlabPanel>();

/** SLABQTY: arg는 판의 단추가 준다 — T 표 넣기, S 넣은 표 맞추기, AREA 셀 평면을 네모로 두르기, PIT 터파기의 바닥 테두리 그리기, MANY 여러 도면을 모은 표 넣기 */
export async function slabQty(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new SlabPanel(app);
  panels.set(app, panel);
  const what = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && !['T', 'S', 'MANY'].includes(what)) await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  if (app.active !== st || ctx.signal?.aborted) return;
  const set = slabOf(app, st);
  if (!what) return panel.show(set);
  // 도면에서 고르거나 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(true);
  try {
    if (what === 'T') await panel.table(ctx, set);
    else if (what === 'S') await panel.refit(ctx, set);
    else if (what === 'MANY') await panel.many(ctx, set);
    else if (what === 'PIT') panel.pit(ctx, set);
    else if (what === 'AREA') {
      const a = await ctx.getPoint('셀 평면의 첫 번째 구석 지정:');
      if (!('point' in a)) return;
      const p = a.point;
      const b = await ctx.getPoint('반대 구석 지정:', { base: p, rubber: (q) => [{ pts: [p.x, p.y, q.x, p.y, q.x, q.y, p.x, q.y], closed: true, dashed: true }] });
      if (!('point' in b) || app.active !== st || ctx.signal?.aborted) return;
      set.set({ area: [Math.min(p.x, b.point.x), Math.min(p.y, b.point.y), Math.max(p.x, b.point.x), Math.max(p.y, b.point.y)] });
      panel.show(set);
    }
  } finally {
    panel.asking(false);
  }
}

class SlabPanel {
  private el: HTMLElement | null = null;
  private set: SlabQty | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '물량의 줄' });
  private readonly acts = h('div', { class: 'rq-acts' });
  /** 고른 줄과, 그 가운데 고른 하나 */
  private sel = '';
  private one = -1;
  private all = false;
  private old = false;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '기초 · 슬래브 물량' }, h('div', { class: 'rq-head' }, h('h2', {}, '기초 · 슬래브 물량'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.forms), this.acts);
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
  show(set: SlabQty): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.sel, this.one, this.all, this.old] = ['', -1, false, false];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.slabs = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.slabs = null;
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

  async table(ctx: CommandContext, set: SlabQty): Promise<void> {
    if (!set.rows.length) return ctx.print('셀 기초와 슬래브가 없습니다.', 'err');
    if ((await set.insertTable(ctx)) && this.set === set) {
      this.old = false;
      this.render();
      this.tell(uiText('표를 넣었습니다. 평면이나 일람표를 고친 뒤 「넣은 표 맞추기」를 누르면 지금 값으로 바꿉니다.'));
    }
  }
  async refit(ctx: CommandContext, set: SlabQty): Promise<void> {
    const done = await set.refit(ctx);
    if (this.set !== set) return;
    this.old = false;
    this.render();
    this.tell(uiText(done ? '넣은 표를 지금 값에 맞췄습니다.' : '바꿀 것이 없습니다.'));
  }
  async many(ctx: CommandContext, set: SlabQty): Promise<void> {
    if (!(await putSlabs(ctx, set)) || this.set !== set) return;
    this.render();
    this.tell(uiText('모은 표를 넣었습니다.'));
  }
  pit(ctx: CommandContext, set: SlabQty): void {
    const n = set.drawPit(ctx);
    if (!n) return ctx.print('셀 기초가 없습니다.', 'err');
    // 그린 테두리는 기초의 선이 아니다: 새로 읽되 말은 남긴다
    set.load();
    if (this.set !== set) return;
    this.render();
    this.tell(uiFill('터파기의 바닥 {0}개를 닫힌 폴리선으로 그렸습니다. 「지반 · 토공량」의 「바닥과 비탈」에서 고르십시오.', String(n)));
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
  /** 한계 안의 수. 아니면 앞의 값으로 되돌리고 까닭을 말한다. whole = 정수만, open = 비우면 null */
  private number(value: number | null, [lo, hi]: readonly [number, number], take: (v: number | null) => void, { whole = false, open = false } = {}): HTMLInputElement {
    const i = h('input', { type: 'text', inputmode: 'decimal', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: value === null ? '' : String(value) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = parseDecimal(i.value);
      if (open && !i.value.trim()) return take(null);
      if (v >= lo && v <= hi && (!whole || Number.isInteger(v))) return take(v);
      i.value = value === null ? '' : String(value);
      this.tell(uiFill('{0}에서 {1} 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.', String(lo), String(hi)), true);
    });
    return i;
  }
  private to(cfg: Partial<SlabCfg>): void {
    this.set?.set(cfg);
    this.render();
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    if (!set.rows.some((r) => r.key === this.sel)) [this.sel, this.one] = ['', -1];
    const at = document.activeElement;
    const nameOf = (x: Element): string | null | undefined => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    this.notes(set);
    this.rows(set);
    this.boxes(set);
    const none = !set.rows.length;
    const put = this.button(this.old ? '넣은 표 맞추기' : '표 넣기', () => void this.app.run('SLABQTY', this.old ? 'S' : 'T'), true);
    put.disabled = none;
    put.hidden = this.app.viewOnly;
    const csv = this.button('CSV로 저장', () => this.save(set, 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, 'xlsx'));
    csv.disabled = xlsx.disabled = none;
    this.acts.replaceChildren(put, csv, xlsx);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
    void set.tableLate().then((late) => {
      if (this.set !== set || late === this.old) return;
      this.old = late;
      this.render();
    });
  }

  private notes(set: SlabQty): void {
    const p = (text: string, cls = '', ...more: Node[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const { faults, tables, rows } = set;
    const t = set.total();
    const floor = set.floor();
    const { apart } = set;
    let more = false;
    const spots = (say: string, list: readonly { at: Vec2; text: string; h?: string }[], cls = 'bad'): HTMLElement => {
      if (list.length > PAGE) more = true;
      return p(`${say} ${list.length}`, cls, document.createTextNode(' '), ...list.slice(0, this.all ? Infinity : PAGE).map((x) => h('button', { type: 'button', translate: 'no', 'aria-label': `${say} ${x.text}`, onclick: () => this.spot(set, x.at, x.h) }, x.text)));
    };
    const by = (Object.keys(WHY) as Why[]).flatMap((why) => ((l) => (l.length ? [spots(uiText(WHY[why]), l.map((f) => ({ at: f.at, h: f.h, text: f.was ? `${f.name} ${f.was}` : f.name })))] : []))(faults.filter((f) => f.why === why)));
    const dark = rows.filter((r) => r.kg === null);
    const sum = (x: typeof t): string => uiFill('콘크리트 {0} m³ · 거푸집 {1} m² · 철근 {2} kg', (x.short ? '\u2265 ' : '') + fixed(x.concrete, 2), (x.least ? '\u2265 ' : '') + fixed(x.form, 2), (x.open ? '\u2265 ' : '') + fixed(x.kg, 2));
    const shut = this.said.querySelector('details');
    this.said.replaceChildren(
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「셀 것」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(this.old ? [p(uiText('넣은 표가 지금의 평면이나 일람표와 다릅니다.'), 'bad')] : []),
      tables.list.length ? p(uiFill('일람표에서 부호 {0}개를 읽었습니다.', String(new Set(tables.list.map((e) => e.name)).size)), 'dim') : p(uiText('기초나 슬래브의 일람표를 찾지 못했습니다. 부호와 두께를 적은 칸이 있는 표가 다른 도면에 있으면, 그 도면을 열고 「셀 것」에서 고르십시오.'), 'bad'),
      ...(rows.length ? [p(sum(t))] : tables.list.length ? [p(uiText('일람표의 부호를 평면에서 찾지 못했습니다.'), 'bad')] : []),
      ...(floor ? [p(`${uiText('보 · 기둥과 합친 한 층')}: ${sum(floor.all)}`)] : []),
      ...(floor && apart.slab !== null ? [p(uiFill('보 · 기둥 물량에는 슬래브 두께가 {0} mm로 들어 있어 보의 거푸집이 이 평면과 다릅니다.', fixed(set.frame.cfg.slab, 0)), 'bad', ...(Number.isNaN(apart.slab) ? [document.createTextNode(' '), h('button', { type: 'button', onclick: () => (set.frame.set({ per: true }), set.load(), this.render()) }, '칸마다의 두께로 셈하기')] : this.app.viewOnly ? [] : [document.createTextNode(' '), h('button', { type: 'button', translate: 'no', onclick: () => (set.frame.set({ slab: apart.slab! }), set.load(), this.render()) }, uiFill('{0} mm로 맞추기', fixed(apart.slab, 0)))]))] : []),
      ...(floor && apart.times ? [p(uiText('보 · 기둥 물량과 같은 층의 수가 다릅니다.'), 'bad')] : []),
      ...(t.least ? [p(uiText('부호가 없는 칸에 닿은 끝은 거푸집인지 몰라 넣지 않았으므로 「≥」입니다.'), 'dim')] : []),
      ...(faults.length ? [p(uiText('세지 않은 부호는 합계에 없습니다. 누르면 그 자리로 갑니다.'), 'dim')] : []),
      ...by,
      ...(set.bare.length ? [spots(uiText('부호도 X 표시도 없는 칸'), set.bare.map((b, i) => ({ at: b.at, text: String(i + 1) })))] : []),
      ...(set.lone.length ? [spots(uiText('부호가 없는 기초'), set.lone.map((at, i) => ({ at, text: String(i + 1) })))] : []),
      ...(set.loose.length ? [spots(uiText('어느 말뚝인지 모르는 동그라미'), set.loose.map((at, i) => ({ at, text: String(i + 1) })))] : []),
      ...(t.short ? [p(uiText('현장타설 말뚝의 길이를 일람표에 적지 않아 콘크리트가 「≥」입니다.'), 'bad')] : []),
      ...(set.opens.length ? [spots(uiText('뚫린 데로 보고 뺀 자리'), set.opens.map((b, i) => ({ at: b.at, text: String(i + 1) })), 'dim')] : []),
      ...(dark.length ? [p(`${uiText('철근을 셈하지 않은 부호')} ${dark.map((r) => `${r.name}(${uiText(NO_STEEL[r.why ?? 'unread'])}${r.why === 'unread' && (typeof r.entry?.cage === 'string' || r.entry?.unread[0]) ? `: ${typeof r.entry.cage === 'string' ? r.entry.cage : r.entry.unread[0]}` : ''})`).join(', ')}`, 'bad')] : []),
      ...(set.unused.length && rows.length ? [p(`${uiText('일람표에만 있고 평면에 없는 부호')}: ${set.unused.join(', ')}`, 'dim')] : []),
      ...(more && !this.all ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '셈한 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }

  private rows(set: SlabQty): void {
    const cols = ['부호', '개수', '넓이(m²)', '콘크리트(m³)', '거푸집(m²)', '철근(kg)'];
    const line = (r: BaseRow): HTMLElement[] => {
      const on = this.sel === r.key;
      const label = set.label(r, uiText);
      const plain = r.kind === 'lean' || r.kind === 'rubble';
      const size = r.kind === 'pad' || r.kind === 'strip' ? r.size : r.kind === 'pile' ? [r.size, r.run === null ? uiText('길이를 적지 않음') : uiFill('길이의 합 {0} m', fixed(r.run ?? 0, 2)), ...(r.entry?.cast === null ? [uiText('현장타설인지 적지 않아 콘크리트를 비움')] : [])].join(' \u00b7 ') : uiFill('두께 {0} mm', r.size);
      return [
        h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(on), 'aria-label': `${label} ${size}`, onclick: () => this.pick(set, r) }, label), h('small', {}, size)), h('td', {}, String(r.n)), h('td', {}, r.kind === 'pile' ? '' : fixed(r.area, 2)), h('td', {}, r.short ? '?' : r.kind === 'pile' && !r.concrete ? '' : fixed(r.concrete, 2)), h('td', {}, plain || r.kind === 'pile' ? '' : (r.dark ? '\u2265\u00a0' : '') + fixed(r.form, 2)), h('td', {}, plain || r.kind === 'over' ? '' : r.kind === 'pile' ? pileKg(r) : r.kg === null ? '?' : fixed(r.kg, 2))),
        ...(on ? [h('tr', { class: 'on' }, h('td', { colspan: String(cols.length) }, this.detail(set, r)))] : []),
      ];
    };
    this.body.hidden = !set.rows.length;
    this.body.replaceChildren(h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, uiText(c))))), h('tbody', {}, ...set.rows.flatMap(line))));
  }
  /** 고른 줄: 지름마다의 무게와, 하나하나의 자리 */
  private detail(set: SlabQty, r: BaseRow): HTMLElement {
    const item = r.items[this.one];
    return h('div', { class: 'rq-said' },
      ...(r.kind === 'pile' && r.runs.length ? [h('p', {}, r.runs.map((b) => `${uiText(PARTS[b.part!])} ${b.grade}${b.d} ${b.n / r.n} \u00d7 ${fixed(b.long, 0)} mm`).join(' \u00b7 '))] : []),
      ...(r.steel.length ? [h('p', {}, r.steel.map((s) => `${s.bar} ${fixed(s.run, 1)} m ${fixed(s.kg, 1)} kg`).join(' \u00b7 '))] : []),
      ...(r.name ? [h('p', {}, ...r.items.slice(0, this.all ? Infinity : 3 * PAGE).map((_, i) => h('button', { type: 'button', 'aria-pressed': String(this.one === i), 'aria-label': `${r.name} ${i + 1}`, onclick: () => this.member(set, r, i) }, String(i + 1))))] : []),
      ...(item && r.name ? [h('p', {}, uiFill('넓이 {0} m²', fixed(item.area, 3)))] : []));
  }

  private boxes(set: SlabQty): void {
    const { cfg, app } = set;
    const open = [...this.forms.querySelectorAll(':scope>details')].map((d) => (d as HTMLDetailsElement).open);
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const num = ([key, label]: readonly [NumKey, string], whole = false): HTMLElement => this.field(label, this.number(cfg[key], LIMITS[key], (v) => this.to({ [key]: v! }), { whole }));
    const others = app.docs.filter((d) => d !== set.st);
    const pit = set.pit();
    const layers = set.layers.slice(0, this.all ? Infinity : 2 * PAGE).map((l) => {
      const c = h('input', { type: 'checkbox' }) as HTMLInputElement;
      c.checked = l.wall;
      c.addEventListener('change', () => this.to({ layers: set.layers.filter((o) => (o.key === l.key ? c.checked : o.wall)).map((o) => o.key) }));
      return h('div', { class: 'rq-line' }, h('label', {}, c, own(set.st.layers.get(l.key)?.name ?? set.st.doc.layers.get(l.key)?.name ?? l.key)));
    });
    this.forms.replaceChildren(
      box(0, !set.tables.list.length || !set.mm, '셀 것',
        ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[4, 5, 6, 1, 2].map((u): [string, string, boolean] => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr, true])], String(cfg.mm), (v) => this.to({ mm: Number(v) })))]),
        ...(others.length ? [this.field('일람표가 든 도면', this.select([['', '이 도면'], ...others.map((d, i): [string, string, boolean] => [String(i + 1), d.saveName, true])], set.from ? String(others.indexOf(set.from) + 1) : '', (v) => (set.setFrom(v ? others[Number(v) - 1]! : null), this.render())))] : []),
        num(['times', '같은 층의 수(슬래브만)'], true),
        h('p', { class: 'dim' }, own(uiText(cfg.area ? '두른 네모 안의 부호만 셉니다.' : '모형의 부호를 모두 셉니다. 층마다의 평면이 나란히 있으면 하나를 두르십시오.'))),
        h('div', { class: 'rq-row' }, this.button('셀 평면 두르기', () => void this.app.run('SLABQTY', 'AREA')), ...(cfg.area ? [this.button('모두 세기', () => this.to({ area: null }))] : []))),
      box(1, set.faults.some((f) => f.why === 'leak' || f.why === 'twin'), '칸의 경계로 볼 도면층', h('p', { class: 'dim' }, '보와 기둥과 벽, 슬래브와 기초의 끝을 그린 도면층을 고릅니다. 뚫린 데의 X 표시는 어느 도면층에 있어도 봅니다.'), ...layers, ...(cfg.layers ? [h('div', { class: 'rq-row' }, this.button('이름으로 고르기', () => this.to({ layers: null })))] : [])),
      box(2, pit.rings.length > 0, '버림콘크리트와 터파기', h('p', { class: 'dim' }, '두께를 넣으면 셈합니다. 내민 폭 100 mm는 앱이 정한 처음 값입니다.'), ...LEANS.map((x) => num(x)), num(['room', '터파기 바닥의 여유(mm)']),
        ...(pit.rings.length ? [h('p', {}, own(uiFill('터파기의 바닥 {0}곳, {1} m²', String(pit.rings.length), fixed(pit.area, 2)))), ...(this.app.viewOnly ? [] : [h('div', { class: 'rq-row' }, this.button('바닥 테두리 그리기', () => void this.app.run('SLABQTY', 'PIT')))])] : [])),
      box(3, false, '철근', h('p', { class: 'dim' }, '피복과 정착과 이음은 앱이 정한 처음 값입니다. 따르는 기준의 값을 넣으십시오.'), ...[...REBARS, ...(set.tables.list.some((e) => e.cage) ? PILES : [])].map((x) => num(x)),
        this.field('위와 아래를 적지 않은 기초의 배근', this.select([['ask', '셈하지 않음'], ['one', '아래 한 켜'], ['two', '위와 아래 두 켜']], cfg.bare, (v) => this.to({ bare: v as SlabCfg['bare'] })))),
      box(4, false, '여러 도면', ...slabBox(app, set, (text, bad) => this.tell(text, bad), () => this.set === set && this.render())),
    );
  }

  private save(set: SlabQty, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    const sheet = set.csv(uiText);
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_기초슬래브물량.csv', stem));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i < 3 ? 22 : 14)), uiText('기초 · 슬래브 물량표'), { cols: new Set(sheet.columns.flatMap((_, i) => (i > 2 ? [i] : []))), places: 3 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_기초슬래브물량.xlsx', stem)));
  }

  /** 줄을 누르면 그 부호의 것들이 판에 가리지 않게 보인다. 다시 누르면 푼다 */
  private pick(set: SlabQty, r: BaseRow): void {
    [this.sel, this.one] = [this.sel === r.key ? '' : r.key, -1];
    this.render();
    if (!this.sel) return;
    this.choose(set, r.items.map((x) => x.h));
    this.go(r.items.flatMap((x) => x.rings.flat()));
  }
  private member(set: SlabQty, r: BaseRow, i: number): void {
    this.one = this.one === i ? -1 : i;
    this.render();
    const item = r.items[i]!;
    this.choose(set, [item.h]);
    this.go(item.rings.flat());
  }
  private spot(set: SlabQty, at: Vec2, handle?: string): void {
    if (handle) this.choose(set, [handle]);
    this.go([at]);
  }
  private choose(set: SlabQty, list: readonly string[]): void {
    if (!this.app.busyCommand && this.app.active === set.st && set.st.space === MODEL_SPACE) this.app.setSelection([...new Set(list)].filter((x) => set.st.doc.entityIndex.has(x)), 'replace');
  }
  private go(pts: readonly Vec2[]): void {
    const r = 1500 / (this.set?.k ?? 1);
    const b = pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    if (pts.length) showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }

  // --- 그림 -----------------------------------------------------------------------

  private paint({ g, W, dark }: QuickPaint): void {
    const { set, app } = this;
    if (!set) return;
    if (this.el) this.el.hidden = app.active !== set.st || !!set.st.blockEdit;
    if (app.active !== set.st || set.st.space !== MODEL_SPACE || set.st.blockEdit) return;
    if (set.late && !app.busyCommand)
      queueMicrotask(() => {
        if (this.set !== set || !set.late || app.busyCommand) return;
        set.load();
        // 도면이 바뀌었으면(명령 취소) 앞의 알림은 옛것이다
        this.result.hidden = true;
        this.render();
      });
    const [blue, green, red] = dark ? ['#5aaaff', '#57d68d', '#ff7a6b'] : ['#1959c8', '#1c7f45', '#c0321f'];
    g.save();
    g.lineJoin = 'round';
    for (const r of set.rows) {
      const on = r.key === this.sel;
      // 버림콘크리트와 잡석, 보와 기둥 위는 고를 때만
      if (!on && !r.name) continue;
      r.items.forEach((x, i) => {
        const strong = on && (this.one < 0 || this.one === i);
        g.beginPath();
        for (const ring of x.rings) {
          ring.forEach((p, k) => ((q) => (k ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(W(p.x, p.y)));
          g.closePath();
        }
        g.fillStyle = g.strokeStyle = on ? green! : blue!;
        g.globalAlpha = strong ? 0.45 : this.sel ? 0.1 : 0.22;
        g.fill('evenodd');
        g.globalAlpha = !this.sel || on ? 0.9 : 0.35;
        g.lineWidth = strong ? 2.5 : 1;
        g.stroke();
      });
    }
    g.globalAlpha = 1;
    for (const at of [...set.faults.map((f) => f.at), ...set.bare.map((b) => b.at), ...set.lone]) {
      const q = W(at.x, at.y);
      g.beginPath();
      g.arc(q.x, q.y, 11, 0, 2 * Math.PI);
      [g.strokeStyle, g.lineWidth] = [red!, 2];
      g.stroke();
    }
    if (set.cfg.area) {
      const a = set.cfg.area;
      g.beginPath();
      [[a[0], a[1]], [a[2], a[1]], [a[2], a[3]], [a[0], a[3]]].forEach(([x, y], i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(W(x!, y!)));
      g.closePath();
      [g.strokeStyle, g.lineWidth] = [green!, 1.5];
      g.setLineDash([6, 4]);
      g.stroke();
    }
    g.restore();
  }
}
const HOW = [
  '슬래브는 보와 벽과 기둥의 겉에서 겉까지의 넓이입니다. 보와 겹치는 두께는 「보 · 기둥 물량」에서 고른 쪽이 갖습니다. 만나는 데는 한 번만 셉니다.',
  '뚫린 데는 두 대각선(X)을 그었거나 「OPEN」이라고 적은 데입니다. 부호도 X도 없는 칸은 세지 않고 말합니다. 0.25 m²보다 작은 고리는 기둥이나 벽의 속으로 봅니다.',
  '기초가 겹치면 두꺼운 것이 갖고, 독립기초에 닿은 줄기초는 그 겉까지입니다. 줄기초끼리는 하나만 지나갑니다. 온통기초 안의 두꺼운 데는 제 부호의 두께로 바닥까지 셉니다.',
  '거푸집은 기초의 옆과, 슬래브의 밑과 드러난 끝과 뚫린 데의 옆입니다. 두께가 다른 것이 맞닿으면 더 두꺼운 만큼만 셉니다.',
  '철근은 적힌 간격으로 한 가닥씩 놓아 그 자리의 길이를 잽니다. 단변의 철근은 짧은 변과 나란한 것입니다. 뚫린 데와 귀의 보강근, 받침 철근은 세지 않습니다.',
  '버림콘크리트와 잡석은 기초의 겉에서 넣은 폭만큼 내민 넓이에서 겹친 데를 한 번만 센 것이고, 합계의 콘크리트에 들지 않습니다.',
  '말뚝은 일람표의 지름과 같은 동그라미입니다. 부호가 없는 것은 말뚝의 도면층에 있고 그 지름의 말뚝이 하나뿐일 때만 셉니다. 콘크리트는 현장타설이라고 적은 것만 냅니다.',
  '말뚝의 철근은 일람표에 길이와 주근과 띠철근(또는 나선)이 모두 있을 때만 셉니다. 주근은 말뚝의 길이에서 밑의 피복을 빼고 기초로 들어가는 정착을 더한 것이고, 띠철근과 나선은 두 끝의 피복 사이를 적힌 간격으로 두른 것입니다.',
  '배근이 구조에 맞는지, 정착과 이음이 기준에 맞는지는 보지 않습니다.',
];
