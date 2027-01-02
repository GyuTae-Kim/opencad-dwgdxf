/**
 * 전기 회로와 분전반 부하표의 판과 화면의 그림(CIRCUITS — 822차). 셈은 circuit.ts와 edit/circuit. 판의 꼴은 배관 · 배선 수량(runqty-ui.ts)과 같다
 *  - 도면 위에 회로마다 색으로 선과 기구를 보이고 번호를 적는다. 표의 줄을 누르면 그 회로만 굵게 빛나고 그 기구들을 고른다
 *  - 이어지지 않은 기구와 묶음, 용량을 모르는 기구, 두 회로에 든 듯한 기구를 번호를 단 단추로 보인다
 *  - 도면은 번호와 화살표나 표를 넣거나 맞출 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { type Cls, type Kind, type Role, type System, CLASSES, PHASES, unevenOf } from '../edit/circuit/calc';
import { type CircuitCfg, RANGE } from '../edit/circuit/mark';
import { middle } from '../edit/circuit/net';
import { toCsv } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { type Circuit, type Circuits, type KindRow, type PanelSum, CLASS, circuitsOf, va } from './circuit';
import { circuitCells, circuitCsv } from './circuitfile';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { RUN_STYLE, onTop } from './runqty-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
/** 한 번에 보일 단추의 수. 더 있으면 「모두 보기」 */
const PAGE = 12;
const ROLES: Record<Role, string> = { load: '부하', pass: '부하 없이 잇기만 함(스위치 · 접속함)', panel: '분전반', off: '기구가 아님', open: '속에 든 기구를 하나씩 셈' };
const SYSTEMS: Record<System, string> = { one: '단상 2선', split: '단상 3선', three: '삼상 4선' };
/** 회로의 색: 밝은 바탕과 어두운 바탕 */
const COLORS: readonly (readonly [string, string])[] = [['#1959c8', '#6cb2ff'], ['#b3400a', '#ff9d5c'], ['#0b7a3b', '#55d98c'], ['#8a2bb8', '#d58cff'], ['#8a6400', '#f0c93a'], ['#0a7580', '#4fd6e3'], ['#b01e5b', '#ff86b8'], ['#4d5a10', '#c1d64a']];
const panels = new WeakMap<App, CircuitPanel>();

/** CIRCUITS: arg는 판의 단추가 준다 — PANEL 분전반 고르기, HAND 고른 기구를 한 회로로, DRAW 번호와 화살표 넣기, T 부하표 넣기, S 넣은 것 맞추기 */
export async function circuits(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new CircuitPanel(app);
  panels.set(app, panel);
  const act = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  await app.ensureScene(st, MODEL_SPACE);
  const live = (): boolean => app.active === st && !ctx.signal?.aborted;
  if (!live()) return;
  const set = await circuitsOf(app, st);
  if (!live()) return;
  if (!act) return panel.show(set);
  // 도면에서 고르는 동안에는 작은 화면에서 판을 접는다
  panel.asking(act === 'PANEL' || act === 'HAND' || act === 'T');
  try {
    if (act === 'PANEL' || act === 'HAND') {
      // 표의 줄을 누르면 그 회로의 기구들이 골라져 있다: 고른 것을 쓰지 않고 새로 묻는다
      const list = await ctx.getSelection(act === 'PANEL' ? '분전반 하나를 이루는 객체 선택:' : '한 회로로 묶을 기구 선택:', { noPickfirst: true });
      if (list.length && live()) panel.picked(set, act, list);
    } else if (act === 'DRAW') panel.draw(ctx, set);
    else if (act === 'T') await panel.table(ctx, set);
    else if (act === 'S') await panel.refit(ctx, set);
  } finally {
    panel.asking(false);
  }
}

class CircuitPanel {
  private el: HTMLElement | null = null;
  private set: Circuits | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly body = h('div', { class: 'rq-scroll' });
  private readonly detail = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly acts = h('div', { class: 'rq-acts' });
  /** 보는 분전반과 고른 회로의 이름표(첫 기구) */
  private at = '';
  private sel = '';
  private cls: Cls = 'light';
  private all = false;
  /** 넣은 표가 옛것인지 */
  private old = false;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '전기 회로 · 부하표' }, h('div', { class: 'rq-head' }, h('h2', {}, '전기 회로 · 부하표'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.detail, this.forms), this.acts);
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
  show(set: Circuits): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.at, this.sel, this.all, this.old] = ['', '', false, false];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.circuits = (q) => this.paint(q);
    this.render();
    this.look(set);
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.circuits = null;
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
  /** 넣은 표가 지금과 다른지는 글을 견줘야 안다 */
  private look(set: Circuits): void {
    if (!set.tabled) return void (this.old = false);
    void set.tablesLate().then((n) => {
      if (this.set !== set || this.old === n > 0) return;
      this.old = n > 0;
      this.render();
    });
  }

  // --- 명령에서 부르는 것 -----------------------------------------------------------------

  picked(set: Circuits, act: 'PANEL' | 'HAND', list: readonly string[]): void {
    if (this.set !== set) this.show(set);
    if (act === 'PANEL') {
      const key = set.addPanel(list);
      if (key) this.at = key;
      this.render();
      this.look(set);
      return this.tell(uiText(key ? '분전반을 정했습니다. 거기서 나간 선마다 회로로 나눴습니다.' : '선이나 동그라미로 그린 객체를 고르십시오.'), !key);
    }
    const panel = this.sum(set)?.panel.key;
    if (!panel) return this.tell(uiText('먼저 분전반을 정하십시오.'), true);
    const n = set.group(list, panel);
    if (n) this.sel = set.circuits.find((c) => c.hand === set.cfg.hand.length - 1)?.devices[0]?.key ?? '';
    this.render();
    this.look(set);
    this.tell(n ? uiFill('기구 {0}개를 한 회로로 묶었습니다.', String(n)) : uiText('고른 것 가운데 기구가 없습니다. 「기구」에서 부하로 정한 블록이나 기호를 고르십시오.'), !n);
  }
  draw(ctx: CommandContext, set: Circuits): void {
    const n = set.draw(ctx);
    const text = this.outcome(set, n > 0 ? uiFill('기구 {0}개에 회로 번호를 적고 화살표를 넣었습니다.', String(n)) : uiText('바꿀 것이 없습니다.'));
    if (this.set !== set) return ctx.print(text);
    this.render();
    this.tell(text, set.kept.locked > 0);
  }
  private outcome({ kept }: Circuits, first: string): string {
    return [first, ...(kept.gone ? [uiFill('기구가 없어진 번호 {0}개를 뺐습니다.', String(kept.gone))] : []), ...(kept.locked ? [uiFill('잠긴 도면층의 글과 화살표 {0}개는 두었습니다.', String(kept.locked))] : [])].join(' ');
  }
  async table(ctx: CommandContext, set: Circuits): Promise<void> {
    const s = this.sum(set) ?? set.sums[0];
    if (!s || !(s.list.length + s.subs.length)) return ctx.print('부하표에 넣을 회로가 없습니다.', 'err');
    if (!(await set.insertTable(ctx, s.panel.key))) return;
    this.old = false;
    if (this.set !== set) return;
    this.render();
    this.look(set);
    this.tell(uiFill('{0}의 부하표를 넣었습니다. 도면이나 값을 고친 뒤 「넣은 것 맞추기」를 누르면 지금의 것으로 바꿉니다.', s.panel.name));
  }
  async refit(ctx: CommandContext, set: Circuits): Promise<void> {
    const n = await set.refit(ctx);
    const text = this.outcome(set, uiText(n + set.kept.gone > 0 ? '넣은 번호와 화살표와 표를 지금에 맞췄습니다.' : '바꿀 것이 없습니다.'));
    if (this.set !== set) return ctx.print(text);
    this.old = false;
    this.render();
    this.look(set);
    this.tell(text, set.kept.locked > 0);
  }

  // --- 칸 ---------------------------------------------------------------------------------

  private run(arg: string): void {
    void this.app.run('CIRCUITS', arg);
  }
  private button(label: string, onclick: () => void, main = false): HTMLButtonElement {
    return h('button', { type: 'button', class: main ? 'btn primary' : 'btn', onclick }, label) as HTMLButtonElement;
  }
  private select(list: readonly (readonly [string, string, boolean?])[], value: string, change: (v: string) => void): HTMLSelectElement {
    const s = h('select', {}, ...list.map(([v, t, keep]) => h('option', { value: v, ...(keep ? { translate: 'no' } : {}) }, t))) as HTMLSelectElement;
    s.value = value;
    s.addEventListener('change', () => change(s.value));
    return s;
  }
  /** keep = 도면의 이름처럼 옮기지 않는 이름표 */
  private field(label: string, control: HTMLElement, keep = false): HTMLElement {
    return h('label', { class: 'rq-field' }, keep ? own(label) : h('span', {}, label), control);
  }
  /** 한계 안의 수. 비우면 넣지 않은 것이고, 읽지 못하면 앞의 값으로 되돌리고 까닭을 말한다 */
  private number(value: number | null, [lo, hi]: readonly [number, number], take: (v: number | null) => void, hint = ''): HTMLInputElement {
    const i = h('input', { type: 'text', inputmode: 'decimal', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: value === null ? '' : String(value), ...(hint ? { placeholder: hint } : {}) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = parseDecimal(i.value);
      if (!i.value.trim()) return take(null);
      if (v >= lo && v <= hi) return take(v);
      i.value = value === null ? '' : String(value);
      this.tell(uiFill('{0}에서 {1} 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.', String(lo), String(hi)), true);
    });
    return i;
  }
  private word(value: string, take: (v: string) => void): HTMLInputElement {
    const i = h('input', { type: 'text', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value }) as HTMLInputElement;
    i.addEventListener('change', () => take(i.value));
    return i;
  }
  private check(label: string, on: boolean, change: (on: boolean) => void): HTMLElement {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = on;
    i.addEventListener('change', () => change(i.checked));
    return h('div', { class: 'rq-line' }, h('label', {}, i, h('span', {}, label)));
  }
  private to(cfg: Partial<CircuitCfg>): void {
    this.set?.set(cfg);
    this.changed();
  }
  private changed(): void {
    this.render();
    if (this.set) this.look(this.set);
  }
  /** 도면을 다시 읽어야 하는 값을 바꿨다 */
  private async again(cfg: Partial<CircuitCfg>): Promise<void> {
    const { set } = this;
    if (!set) return;
    set.set(cfg);
    await set.load();
    if (this.set === set) this.changed();
  }
  private sum = (set: Circuits): PanelSum | undefined => set.sums.find((s) => s.panel.key === this.at) ?? set.sums[0];
  private circuit = (set: Circuits): Circuit | undefined => set.circuits.find((c) => c.devices[0]!.key === this.sel);

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    const at = document.activeElement;
    const nameOf = (x: Element): string | null | undefined => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    this.at = this.sum(set)?.panel.key ?? '';
    if (this.circuit(set)?.panel !== this.at) this.sel = '';
    const late = set.notesLate();
    this.notes(set, late);
    this.rows(set);
    this.chosen(set);
    this.boxes(set);
    const none = !set.circuits.length;
    const draw = this.button('번호와 화살표 넣기', () => this.run('DRAW'), !late && !this.old);
    const table = this.button('부하표 넣기', () => this.run('T'));
    const csv = this.button('CSV로 저장', () => this.save(set, 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, 'xlsx'));
    const fit = this.button('넣은 것 맞추기', () => this.run('S'), true);
    draw.disabled = csv.disabled = xlsx.disabled = none;
    table.disabled = ((s) => !s || !(s.list.length + s.subs.length))(this.sum(set));
    fit.hidden = this.app.viewOnly || (!late && !this.old);
    draw.hidden = this.app.viewOnly || late > 0;
    table.hidden = this.app.viewOnly;
    this.acts.replaceChildren(draw, table, csv, xlsx, fit);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
  }

  private notes(set: Circuits, late: number): void {
    const p = (text: string, cls = '', ...more: (Node | string)[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    let hidden = false;
    /** 자리마다의 단추. name = 읽어 주는 이름 */
    const spots = (say: string, name: string, list: readonly { pts: readonly Vec2[]; tops?: readonly string[]; more?: HTMLElement }[], cls = 'bad'): HTMLElement[] => {
      if (!list.length) return [];
      hidden ||= list.length > PAGE && !this.all;
      return [p(uiFill(say, String(list.length)), cls, ' ', ...list.slice(0, this.all ? Infinity : PAGE).flatMap((x, i) => [h('button', { type: 'button', translate: 'no', 'aria-label': uiFill(name, String(i + 1)), onclick: () => this.go(set, x.pts, x.tops) }, String(i + 1)), ...(x.more ? [x.more] : [])]))];
    };
    const near = (d: { hull: Vec2[]; tops: string[] }): { pts: Vec2[]; tops: string[] } => ({ pts: d.hull, tops: d.tops });
    const s = this.sum(set);
    const dark = set.kinds.filter((k) => k.role === 'load' && k.size === null);
    const twice = set.circuits.filter((c) => c.feed.length > 1);
    const over = set.circuits.filter((c) => c.over);
    const skipped = set.kinds.filter((k) => k.role === 'off' && !k.set).length;
    const inner = set.kinds.filter((k) => k.role === 'open').map((k) => `${k.name} ${k.n} \u2192 ${set.opened.reduce((n, o) => n + (o.d.kind === k.key ? o.holds.length : 0), 0)}`);
    const group = set.fed.find((g) => g.some((x) => x.key === this.at));
    const stuck = set.stuck.find((x) => x.of.some((q) => q.key === this.at));
    const namesOf = (l: readonly { name: string }[]): string => l.map((x) => x.name).join(', ');
    const shut = this.said.querySelector('details');
    this.said.replaceChildren(
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「읽을 것」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(late || this.old ? [p(uiText(late ? '넣은 번호나 화살표가 지금의 기구나 배선과 다릅니다.' : '넣은 부하표가 지금과 다릅니다.'), 'bad')] : []),
      ...(set.lines.length ? [] : [p(uiText('배선이 없습니다. 「읽을 것」에서 배선의 도면층을 고르거나, 「회로 나누기」에서 방마다 나누십시오.'), 'bad')]),
      ...(set.sums.length
        ? [this.field('분전반', this.select(set.sums.map((x): [string, string, boolean] => [x.panel.key, x.panel.name, true]), this.at, (v) => this.see(v))),
          this.field('분전반의 이름', this.word(s!.panel.name, (v) => this.to({ names: { ...set.cfg.names, [this.at]: v.trim() } })))]
        : [p(uiText('분전반이 없습니다. 「분전반 고르기」로 분전반의 그림을 고르거나, 「기구」에서 분전반인 블록을 정하십시오.'), 'bad')]),
      h('div', { class: 'rq-row' }, this.button('분전반 고르기', () => this.run('PANEL')), ...(this.at.startsWith('p:') ? [this.button('이 분전반 빼기', () => (set.dropPanel(this.at), this.changed()))] : []), ...(set.sums.length ? [this.button('기구를 골라 한 회로로', () => this.run('HAND'))] : [])),
      ...(s ? [p(`${uiText('회로')} ${s.list.length} \u00b7 ${uiText('기구')} ${s.n} \u00b7 ${s.least ? '\u2265 ' : ''}${va(s.sum)} VA${s.used === null ? '' : ` \u00b7 ${uiFill('수용률을 곱하면 {0} VA', va(s.used))}`}${s.amps === null ? '' : ` \u00b7 ${uiFill('간선 {0} A', fixed(s.amps, 2))}`}`)] : []),
      ...(s?.subs.length ? [p(uiFill('하위 분전반의 부하를 더했습니다: {0}', namesOf(s.subs.map((x) => x.s.panel))), 'dim')] : []),
      ...(s?.up ? [p(uiFill('이 분전반의 부하는 {0}에 더했습니다.', s.up.name), 'dim')] : []),
      ...(s?.odd.length ? [p(uiFill('상이 달라 더하지 않은 하위 분전반: {0}. 상마다의 부하가 어떻게 나뉘는지 도면이 말하지 않습니다.', namesOf(s.odd)), 'bad')] : []),
      ...(stuck ? [p(uiFill(stuck.why === 'ring' ? '간선이 고리로 이어져 부하를 상위로 더하지 않았습니다: {0}' : '간선으로 이어졌으나 어느 것이 최상위인지 몰라 부하를 더하지 않았습니다: {0}. 최상위 분전반을 고르십시오.', namesOf(stuck.of)), 'bad')] : []),
      ...(group && stuck?.why !== 'ring' ? [this.field('최상위 분전반', this.select([['', '이름에서'], ...group.map((x): [string, string, boolean] => [x.key, x.name, true])], group.find((x) => set.cfg.tops.includes(x.key))?.key ?? '', (v) => (set.top(group, v), this.changed())))] : []),
      ...spots('배선이 닿지 않은 기구 {0}개. 합에 들지 않았습니다.', '배선이 닿지 않은 기구 {0}', set.lone.map((x) => near(x.d))),
      ...spots('분전반까지 이어지지 않은 묶음 {0}개. 합에 들지 않았습니다.', '이어지지 않은 묶음 {0}', set.loose.filter((x) => x.why === 'none').map((x) => this.bunch(set, x, s))),
      ...spots('두 분전반에 이어진 묶음 {0}개. 어느 쪽에도 더하지 않았습니다.', '두 분전반에 이어진 묶음 {0}', set.loose.filter((x) => x.why === 'two').map((x) => this.bunch(set, x, s))),
      ...twice.flatMap((c) => spots(uiFill('{1} 회로가 분전반에 두 선으로 이어졌습니다. 두 회로를 잘못 이은 것이면 사이에 낀 기구 {0}개 가운데에 있습니다.', '{0}', c.no), '사이에 낀 기구 {0}', c.links.length ? c.links.map(near) : [{ pts: c.feed.map((f) => f.p) }])),
      ...(dark.length ? [p(uiFill('용량을 모르는 기구: {0}. 「기구」에서 넣기 전에는 합에 들지 않습니다.', dark.map((k) => `${k.name} ${k.n}`).join(', ')), 'bad')] : []),
      ...(over.length ? [p(uiFill('정한 한도를 넘은 회로: {0}', over.map((c) => c.no).join(', ')), 'bad')] : []),
      ...spots('다른 회로의 선이 한가운데를 지나는 기구 {0}개. 이어진 것이면 거기서 선을 나누십시오.', '선이 지나는 기구 {0}', set.crossed.map(near), 'dim'),
      ...spots('앞에 이어질 듯한 선이 있는데 떨어진 끝 {0}곳', '떨어진 끝 {0}', set.ends.map((q) => ({ pts: [q] }))),
      ...spots('분전반에서 나갔으나 기구가 없는 선 {0}개', '기구가 없는 선 {0}', set.stubs.map((q) => ({ pts: [q] })), 'dim'),
      ...(set.roomless ? [p(uiText('방을 찾지 못해 용도마다 가까운 것끼리 나눴습니다. 방 면적표를 열거나 기호 세기에서 구역을 두르면 그 방마다 나눕니다.'), 'bad')] : []),
      ...(inner.length ? [p(uiFill('속에 든 기구를 하나씩 센 블록: {0}', inner.join(', ')), 'dim')] : []),
      ...set.lit.map((x) => p(uiFill('「{0}」 {1}개는 속에 「{2}」 블록이 들었으나 하나로 셌습니다. 속의 것을 세려면 「기구」에서 바꾸십시오.', x.name, String(x.n), x.of), 'dim')),
      ...(skipped ? [p(uiFill('배선에 닿지 않아 기구로 세지 않은 블록 {0}가지가 있습니다. 「기구」에서 확인하십시오.', String(skipped)), 'dim')] : []),
      ...(hidden ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '셈하는 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }
  /** 회로가 되지 못한 묶음: 보는 분전반의 회로로 정하는 단추를 단다 */
  private bunch(set: Circuits, x: Circuits['loose'][number], s: PanelSum | undefined): { pts: Vec2[]; tops: string[]; more?: HTMLElement } {
    const give = s && h('button', { type: 'button', 'aria-label': `${set.itemsText({ items: this.count(x.devices) } as never)} ${uiFill('{0}의 회로로', s.panel.name)}`, translate: 'no', onclick: () => (set.group(x.devices.flatMap((d) => d.tops), s.panel.key), this.changed()) }, uiFill('{0}의 회로로', s.panel.name));
    return { pts: x.devices.flatMap((d) => d.hull), tops: x.devices.flatMap((d) => d.tops), ...(give ? { more: give } : {}) };
  }
  private count(list: readonly { kind: string }[]): { kind: string; n: number }[] {
    const by = new Map<string, number>();
    for (const d of list) by.set(d.kind, (by.get(d.kind) ?? 0) + 1);
    return [...by].map(([kind, n]) => ({ kind, n }));
  }

  /** 분전반의 회로들 */
  private rows(set: Circuits): void {
    const s = this.sum(set);
    this.body.hidden = !s || !(s.list.length + s.subs.length);
    if (!s) return;
    const { names } = s;
    const td = (t: string): HTMLElement => h('td', { translate: 'no' }, t);
    const [amps, far, drop] = [s.volt !== null, s.list.some((c) => c.far !== null), s.list.some((c) => c.drop)];
    this.body.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ...['회로', '개수', '부하(VA)', ...(names.length > 1 ? ['상'] : []), ...(amps ? ['전류(A)'] : []), ...(far ? ['먼 길이(m)'] : []), ...(drop ? ['전압 강하(%)'] : [])].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...s.list.map((c) => {
      const key = c.devices[0]!.key;
      const dot = h('span', { 'aria-hidden': 'true' }, '\u25a0');
      dot.style.color = COLORS[this.tone(set, c)]![document.documentElement.dataset.theme === 'light' ? 0 : 1];
      return h('tr', this.sel === key ? { class: 'on' } : {},
        h('td', {}, h('button', { type: 'button', 'aria-pressed': String(this.sel === key), translate: 'no', onclick: () => this.pick(set, c) }, dot, ` ${c.no}`), h('small', { translate: 'no' }, [set.itemsText(c.load), ...set.remarks(c)].join(' \u00b7 '))),
        td(String(c.load.n)), td((c.load.dark ? '\u2265 ' : '') + va(c.load.sum)), ...(names.length > 1 ? [td(set.phaseText(c))] : []), ...(amps ? [td(c.amps === null ? '' : (c.load.dark ? '\u2265 ' : '') + fixed(c.amps, 2))] : []), ...(far ? [td(c.far === null ? '' : fixed(c.far, 1))] : []), ...(drop ? [td(c.drop?.rate ? fixed(c.drop.rate, 2) : '')] : []));
    }), ...s.subs.map((x) => h('tr', {},
      h('td', {}, h('button', { type: 'button', translate: 'no', 'aria-label': uiFill('하위 분전반 {0} 보기', x.s.panel.name), onclick: () => this.see(x.s.panel.key) }, x.s.panel.name), h('small', {}, '하위 분전반')),
      td(String(x.s.n)), td((x.s.least ? '\u2265 ' : '') + va(x.s.sum)), ...(names.length > 1 ? [td(x.ph === null ? names.join('') : names[x.ph]!)] : []), ...(amps ? [td((x.s.least ? '\u2265 ' : '') + fixed(set.subAmps(s, x)!, 2))] : []), ...(far ? [td('')] : []), ...(drop ? [td('')] : []))), ...(names.length > 1 && s.sum ? [h('tr', {}, h('td', { translate: 'no' }, uiFill('상마다 {0}', names.map((x, i) => `${x} ${va(s.phases[i]!)}`).join(' \u00b7 '))), h('td', { colspan: String(3 + Number(amps) + Number(far) + Number(drop)), translate: 'no' }, uiFill('치우친 몫 {0}%', fixed(unevenOf(s.phases), 1))))] : []))));
  }
  private see(panel: string): void {
    [this.at, this.sel, this.result.hidden] = [panel, '', true];
    this.render();
  }
  private tone = (set: Circuits, c: Circuit): number => Math.max(0, set.circuits.indexOf(c)) % COLORS.length;
  private pick(set: Circuits, c: Circuit): void {
    const key = c.devices[0]!.key;
    this.sel = this.sel === key ? '' : key;
    this.render();
    if (this.sel) this.go(set, c.devices.flatMap((d) => d.hull), c.devices.flatMap((d) => d.tops));
  }
  /** 자리로 가고 그 객체들을 고른다 */
  private go(set: Circuits, pts: readonly Vec2[], tops?: readonly string[]): void {
    const b = pts.map(set.back).reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    if (!Number.isFinite(b.x0)) return;
    const r = 1500 / set.k;
    showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
    if (tops?.length) this.app.setSelection([...new Set(tops)]);
  }
  /** 고른 회로: 번호와 상, 전압 강하의 식 */
  private chosen(set: Circuits): void {
    const c = this.circuit(set);
    this.detail.hidden = !c;
    if (!c) return;
    const names = PHASES[set.feedOf(c.panel).sys];
    const p = (text: string, cls = ''): HTMLElement => h('p', cls ? { class: cls } : {}, own(text));
    const lack = c.drop?.lack ?? [];
    this.detail.replaceChildren(
      this.field('회로 번호', this.word(c.no, (v) => {
        const done = set.pin(c, { no: v.trim() });
        this.changed();
        if (!done) this.tell(uiText('그 번호를 쓰는 회로가 이미 있습니다. 앞의 번호로 두었습니다.'), true);
      })),
      ...(names.length > 1 && !c.every ? [this.field('상', this.select([['', '저절로'], ...names.map((x, i): [string, string, boolean] => [String(i), x, true])], ((v) => (v === undefined ? '' : String(v)))(c.devices.map((d) => set.cfg.pins[d.key]?.ph).find((x) => x !== undefined)), (v) => (set.pin(c, { ph: v ? Number(v) : undefined }), this.changed())))] : []),
      ...(set.formula(c) ? [p(`${uiText('전압 강하')}: ${set.formula(c)} = ${fixed(c.drop!.v!, 2)} V (${fixed(c.drop!.rate!, 2)}%)`)] : []),
      ...(lack.length && Object.keys(set.cfg.ohm).length ? [p(uiFill('저항을 넣지 않은 굵기가 길에 있어 전압 강하를 셈하지 않았습니다: {0}', lack.map((x) => x || uiText('굵기 모름')).join(', ')), 'bad')] : []),
      ...(c.hand >= 0 ? [h('div', { class: 'rq-row' }, this.button('묶음 풀기', () => (set.free(c), this.changed())))] : []),
    );
  }

  private boxes(set: Circuits): void {
    const { cfg } = set;
    const kids = [...this.forms.querySelectorAll('details')];
    const open = new Map(kids.map((d) => [d.dataset.box, d.open]));
    const box = (id: string, on: boolean, title: string | HTMLElement, cls: string, ...inner: (HTMLElement | string)[]): HTMLElement => h('details', { ...(cls ? { class: cls } : {}), 'data-box': id, ...((open.get(id) ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...inner);
    const near = set.kinds.filter((k) => k.role !== 'off');
    const off = set.kinds.filter((k) => k.role === 'off');
    const to = (k: KindRow, v: Partial<Kind>): void => (set.kind(k.key, v), this.changed());
    const role = (k: KindRow): HTMLSelectElement => this.select(Object.entries(ROLES).filter(([r]) => r !== 'open' || k.role === 'open' || set.holdsAny(k.key)), k.role, (v) => to(k, { role: v as Role }));
    const rule = cfg.rules[this.cls];
    const ruled = (v: Partial<typeof rule>): void => this.to({ rules: { ...cfg.rules, [this.cls]: { ...rule, ...v } } });
    const used = [...new Set(set.circuits.flatMap((c) => c.lines).map((i) => set.lines[i]!.size))];
    const layers = set.layers;
    const feed = set.feedOf(this.at);
    /** 이 분전반만 다르게 정했으면 그것을, 아니면 함께 쓰는 것을 바꾼다 */
    const fed = (v: Partial<typeof feed>): void => (cfg.feeds[this.at] ? (set.feed(this.at, v), this.changed()) : this.to(v));
    const mine = ((q) => (q?.up ? { q, up: set.sums.find((x) => x.panel.key === q.up!.key)! } : null))(this.sum(set));
    const sub = mine?.up.subs.find((x) => x.s === mine.q);
    this.forms.replaceChildren(
      box('kinds', true, '기구', 'rq-box',
        ...near.flatMap((k) => [
          ...(k.role === 'load' ? [this.field(`${k.name} \u00d7 ${k.n} (${k.unit})`, this.number(k.size, RANGE.size, (size) => to(k, { size })), true)] : []),
          box(`k ${k.key}`, false, own(`${k.name}: ${uiText(ROLES[k.role])}${k.role === 'load' ? ` \u00b7 ${uiText(CLASS[k.cls])}` : ''}`), '',
            this.field('하는 일', role(k)),
            ...(k.role === 'load' ? [
              this.field('용도', this.select(Object.entries(CLASS), k.cls, (v) => to(k, { cls: v as Cls }))),
              this.field('용량의 단위', this.select([['VA', 'VA', true], ['W', 'W', true]], k.unit, (v) => to(k, { unit: v as Kind['unit'] }))),
              ...(k.unit === 'W' ? [this.field('역률', this.number(k.pf, RANGE.pf, (pf) => to(k, { pf }), uiText('넣지 않으면 1'))) ] : []),
              ...(cfg.sys === 'one' && set.sums.every((x) => x.names.length < 2) ? [] : [this.check('모든 상을 씀(삼상 기구, 단상 3선의 양쪽 선)', k.every, (every) => to(k, { every }))]),
            ] : []),
            ...(k.role === 'load' || k.role === 'panel' ? [this.field('오르내리는 길이(m)', this.number(k.rise || null, RANGE.rise, (v) => to(k, { rise: v ?? 0 }), '0'))] : [])),
        ]),
        ...(off.length ? [box('off', false, own(uiFill('기구로 세지 않는 블록 {0}가지', String(off.length))), '', ...off.map((k) => this.field(`${k.name} \u00d7 ${k.n}`, role(k), true)))] : []),
        h('p', { class: 'dim' }, '블록이 아니라 선으로 그린 기구는 「기호 세기」에서 하나를 두르면 여기에 나옵니다.'),
        h('div', { class: 'rq-row' }, this.button('기호 세기 열기', () => void this.app.run('SYMBOLCOUNT')))),
      box('how', true, '회로 나누기', 'rq-box',
        this.field('나누는 법', this.select([['wire', '그려진 배선을 따라'], ['room', '방마다']], cfg.how, (v) => void this.again({ how: v as CircuitCfg['how'] }))),
        this.field('용도', this.select(CLASSES.map((c): [string, string] => [c, CLASS[c]]), this.cls, (v) => ((this.cls = v as Cls), this.render()))),
        this.field('번호의 앞에 적는 말', this.word(rule.pre, (pre) => ruled({ pre }))),
        this.field('회로 하나의 가장 많은 기구', this.number(rule.n, RANGE.n, (n) => ruled({ n: n === null ? null : Math.round(n) }))),
        this.field('회로 하나의 가장 큰 용량(VA)', this.number(rule.va, RANGE.va, (v) => ruled({ va: v }))),
        this.field('수용률(%)', this.number(rule.use, RANGE.use, (use) => ruled({ use }))),
        this.check('번호를 용도마다 1부터', cfg.each, (each) => this.to({ each })),
        this.field('예비 회로의 수', this.number(cfg.spare || null, RANGE.spare, (v) => this.to({ spare: Math.round(v ?? 0) }), '0')),
        h('div', { class: 'rq-row' }, this.button('번호 다시 매기기', () => (set.renumber(), this.changed())))),
      box('volt', true, '전압과 상', 'rq-box',
        ...(set.sums.length > 1 ? [this.check('이 분전반만 다르게', !!cfg.feeds[this.at], (on) => (set.feed(this.at, on ? {} : null), this.changed()))] : []),
        this.field('분전반의 상', this.select(Object.entries(SYSTEMS), feed.sys, (v) => fed({ sys: v as System }))),
        this.field(feed.sys === 'one' ? '전압(V)' : '상 전압(V)', this.number(feed.volt, RANGE.volt, (volt) => fed({ volt }))),
        ...(sub && sub.ph !== null ? [this.field('상위 분전반에서 쓰는 상', this.select([['', '저절로'], ...mine!.up!.names.map((x, i): [string, string, boolean] => [String(i), x, true])], String(cfg.pins[`p ${this.at}`]?.ph ?? ''), (v) => (set.pinSub(this.at, v ? Number(v) : null), this.changed())))] : []),
        ...(feed.sys === 'one' ? [] : [this.field('회로에 상을 주는 법', this.select([['turn', '번호의 차례로 돌아가며'], ['even', '큰 것부터 덜 찬 상에']], cfg.turn, (v) => this.to({ turn: v as CircuitCfg['turn'] })))]),
        ...used.map((x) => this.field(`${x || uiText('굵기를 모르는 선')} (\u03a9/km)`, this.number(cfg.ohm[x] ?? null, RANGE.ohm, (v) => this.to({ ohm: Object.fromEntries([...Object.entries(cfg.ohm).filter(([k]) => k !== x), ...(v === null ? [] : [[x, v]])]) })), true)),
        h('p', { class: 'dim' }, '전압과 저항은 넣은 것만 씁니다. 저항은 쓰는 전선의 자료에 적힌 값을 넣으십시오.')),
      box('read', !set.lines.length, '읽을 것', 'rq-box',
        ...(set.mm && !cfg.mm ? [] : [this.field('도면 단위 하나', this.select([['0', '모름'], ['1', '1 mm'], ['10', '1 cm'], ['1000', '1 m'], ['25.4', '1 in'], ['304.8', '1 ft']], String(cfg.mm), (v) => void this.again({ mm: Number(v) })))]),
        ...layers.map((l) => {
          const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
          i.checked = l.on;
          i.addEventListener('change', () => this.to({ layers: layers.filter((x) => (x.key === l.key ? i.checked : x.on)).map((x) => x.key) }));
          return h('div', { class: 'rq-line' }, h('label', {}, i, own(`${set.layerName(l.key)} \u00b7 ${fixed(l.long, 1)} m`)));
        }),
        this.field('기구에서 이만큼 안에서 끝난 선은 닿은 것(mm)', this.number(cfg.reach, RANGE.reach, (v) => this.to({ reach: v ?? 50 }))),
        this.field('다른 선을 건너뛴 틈을 잇는 한계(mm)', this.number(cfg.gap, RANGE.gap, (v) => this.to({ gap: v ?? 300 })))),
    );
  }
  private save(set: Circuits, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    if (kind === 'csv') return download(new Blob([toCsv(circuitCsv(set, uiText))], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_부하표.csv', stem));
    const cells = circuitCells(set, uiText);
    void writeXlsx(cells, cells[0]!.map((_, i) => (i === 2 ? 30 : i < 2 ? 16 : 13)), uiText('부하표')).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_부하표.xlsx', stem)));
  }

  // --- 그림 -------------------------------------------------------------------------------

  private paint({ g, W, dark }: QuickPaint): void {
    const { set, app } = this;
    if (!set) return;
    if (this.el) this.el.hidden = app.active !== set.st || !!set.st.blockEdit;
    if (app.active !== set.st || set.st.blockEdit) return;
    if (set.late && !app.busyCommand)
      queueMicrotask(() => {
        if (this.set !== set || !set.late || app.busyCommand) return;
        void set.load().then((done) => {
          if (!done || this.set !== set) return;
          // 도면이 바뀌었으면(명령 취소) 앞의 알림은 옛것이다
          this.result.hidden = true;
          this.changed();
        });
      });
    if (set.st.space !== MODEL_SPACE) return;
    const at = (p: Vec2): Vec2 => ((q) => W(q.x, q.y))(set.back(p));
    const path = (pts: readonly Vec2[], shut = false): void => {
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(at(p)));
      if (shut) g.closePath();
    };
    const [red, base] = dark ? ['#ff7a6b', '#ffffff'] : ['#c0321f', '#202020'];
    g.save();
    [g.lineJoin, g.lineCap] = ['round', 'round'];
    const chosen = this.circuit(set);
    for (const c of set.circuits) {
      const tone = COLORS[this.tone(set, c)]![dark ? 1 : 0];
      [g.strokeStyle, g.fillStyle] = [tone, tone];
      [g.globalAlpha, g.lineWidth] = [chosen && chosen !== c ? 0.25 : 1, chosen === c ? 4 : 2.5];
      g.beginPath();
      for (const i of c.lines) path(set.lines[i]!.pts);
      for (const d of c.devices) path(d.hull, true);
      g.stroke();
      // 색만으로 알리지 않는다: 첫 기구의 곁에 번호를 적는다. 도면에 번호를 넣었으면 그것이 말한다
      if (set.notes.length) continue;
      const d = c.devices[0]!;
      const q = at(d.hull.reduce((m, p) => (p.y > m.y ? p : m), d.hull[0] ?? d.at));
      g.font = canvasUiFont(13);
      g.fillText(c.no, q.x + 4, q.y - 5);
    }
    [g.globalAlpha, g.strokeStyle, g.lineWidth] = [1, base!, 3];
    g.beginPath();
    for (const p of set.panels) path(p.hull, true);
    g.stroke();
    // 합에 들지 않은 것
    g.strokeStyle = red!;
    for (const d of [...set.lone.map((x) => x.d), ...set.loose.flatMap((x) => x.devices)]) {
      const c = at(middle(d.hull));
      const r = d.hull.reduce((m, p) => ((q) => Math.max(m, Math.hypot(q.x - c.x, q.y - c.y)))(at(p)), 4) + 5;
      g.beginPath();
      g.arc(c.x, c.y, r, 0, 2 * Math.PI);
      g.stroke();
    }
    g.restore();
  }
}
const HOW = [
  '배선의 끝이 기구에 닿은 데를 따라가, 분전반에서 나간 선마다 한 회로로 봅니다. 기구와 스위치는 배선을 잇고 분전반은 잇지 않습니다. 엇갈리기만 한 두 선은 이어지지 않은 것이고, 칠한 점을 찍은 데는 이어진 것입니다.',
  '기구를 지나가는 선은 그 기구에서 끝난 선이 없고 한가운데를 지날 때만 그 기구의 선으로 봅니다.',
  'W로 넣은 용량은 넣은 역률로 나눈 VA로 더합니다. 역률이 다른 기구의 VA도 그대로 더하므로 실제보다 작지 않습니다.',
  '하위 분전반의 부하는 간선으로 이어진 상위 분전반의 한 줄로 더합니다. 최상위는 고른 것이거나 이름(주분전반 · 메인 · MDB)에서 읽은 것이고, 상이 같으면 상마다, 단상 2선이면 상위 분전반의 한 상에 더합니다. 고리로 이어졌거나 최상위를 모르면 더하지 않습니다.',
  '전류는 부하를 상 전압으로 나눈 것입니다. 모든 상을 쓰는 기구의 부하는 상마다 같게 나눕니다. 치우친 몫은 가장 큰 상과 가장 작은 상의 차를 상의 평균으로 나눈 것입니다.',
  '전압 강하는 2 × 전류 × 저항 × 길이입니다. 모든 상을 쓰는 회로는 2를 곱하지 않습니다. 회로의 전류가 모두 가장 먼 기구까지 흐른다고 보므로 실제보다 작지 않습니다. 길이는 그려진 선을 따라 잰 것에 넣은 오르내리는 길이를 더한 것입니다.',
  '방마다 나누면 가까운 분전반에 붙이고, 방과 용도마다 가까운 기구를 이어 가다 정한 한도를 넘기 전에 끊습니다. 가장 적은 수의 회로라고 약속하지 않습니다.',
];
