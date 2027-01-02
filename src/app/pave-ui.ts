/**
 * 포장 · 경계석 물량의 판과 화면의 그림(PAVEQTY — 828차). 셈은 pave.ts와 edit/pave. 판의 꼴은 지붕 물량(roof-ui.ts)과 같다
 *  - 도면 위에 면을 자재마다의 색으로 칠하고 번호를 적고, 경계석을 놓을 선을 짝마다 다른 점선으로 보인다. 자재를 모르는 면은 붉다
 *  - 「면의 자재」에서 읽은 해치와 글마다 자재를 정하고, 표의 줄을 눌러 한 장의 크기 · 켜 · 경계석의 길이를 넣는다
 *  - 도면은 「표 넣기」를 누를 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { toCsv } from '../edit/extract';
import { KEEP, type Kerb, type Kind, type Lack, type Pair, type Plot, type Role, SKIP, bedVolume, kerbLacks, sheetLacks } from '../edit/pave/calc';
import { LIMITS, type PaveCfg, newId } from '../edit/pave/mark';
import { fixed } from '../edit/points/frame';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { type Group, type PaveQty, paveFor, stoneText } from './pave';
import { RUN_STYLE, onTop } from './runqty-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const PAGE = 12;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const panels = new WeakMap<App, PavePanel>();
const m2 = (v: number): string => fixed(v / 1e6, 2);
const ROLES: Record<Role, string> = { pave: '포장', hole: '빼는 것(맨홀 · 나무 · 기둥)', wall: '건물이나 담장' };
const LACKS: Record<Lack, string> = { w: '한 장의 가로', h: '한 장의 세로', joint: '줄눈', waste: '버리는 몫', long: '한 개의 길이', wide: '경계석의 폭', short: '굽은 데에서 쓰는 한 개의 길이', radius: '짧은 것을 쓰는 가장 큰 반지름', corner: '모서리석의 한 변' };
const BLANK = { slope: null, w: null, h: null, joint: null, waste: null, beds: [] };
const NEW = '*';

/** PAVEQTY: arg는 판의 단추가 준다 — PICK 포장의 선 고르기, T 표 넣기, S 넣은 표 맞추기 */
export async function paveQty(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new PavePanel(app);
  panels.set(app, panel);
  const act = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && !['T', 'S'].includes(act)) await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  if (app.active !== st || ctx.signal?.aborted) return;
  const set = paveFor(app, st);
  if (!act) return panel.show(set);
  // 도면에서 고르거나 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(true);
  try {
    if (act === 'T') await panel.table(ctx, set);
    else if (act === 'S') await panel.refit(ctx, set);
    else if (act === 'PICK') {
      const list = await ctx.getSelection('포장의 둘레와 경계석의 선 선택:');
      if (list.length && app.active === st && !ctx.signal?.aborted) panel.picked(set, list);
    }
  } finally {
    panel.asking(false);
  }
}

type Spot = { k: 'kind' | 'kerb'; id: string } | { k: 'pair'; a: string; b: string } | { k: 'plot'; i: number };
class PavePanel {
  private el: HTMLElement | null = null;
  private set: PaveQty | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '자재와 경계석의 줄' });
  private readonly forms = h('div', {});
  private readonly acts = h('div', { class: 'rq-acts' });
  private sel: Spot | null = null;
  private all = false;
  private old = false;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '포장 · 경계석 물량' }, h('div', { class: 'rq-head' }, h('h2', {}, '포장 · 경계석 물량'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.forms), this.acts);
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
  show(set: PaveQty): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.sel, this.all, this.old] = [null, false, false];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.paves = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.paves = null;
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

  // --- 명령에서 부르는 것 ---------------------------------------------------------------------

  async table(ctx: CommandContext, set: PaveQty): Promise<void> {
    if (!set.sums().length) return ctx.print('자재를 정한 면이 없습니다.', 'err');
    if ((await set.insertTable(ctx)) && this.set === set) {
      this.old = false;
      this.render();
      this.tell(uiText('표를 넣었습니다. 평면이나 값을 고친 뒤 「넣은 표 맞추기」를 누르면 지금 값으로 바꿉니다.'));
    }
  }
  async refit(ctx: CommandContext, set: PaveQty): Promise<void> {
    const done = await set.refit(ctx);
    if (this.set !== set) return;
    this.old = false;
    this.render();
    this.tell(uiText(done ? '넣은 표를 지금 값에 맞췄습니다.' : '바꿀 것이 없습니다.'));
  }
  picked(set: PaveQty, list: readonly string[]): void {
    if (this.set !== set) this.show(set);
    set.set({ picks: [...new Set([...set.cfg.picks, ...list])] });
    this.sel = null;
    this.render();
    const n = set.pave.plots.length;
    this.tell(n ? uiFill('고른 선에서 면 {0}개를 읽었습니다.', String(n)) : uiText('고른 선이 닫힌 면을 이루지 않습니다.'), !n);
  }

  // --- 칸 --------------------------------------------------------------------------------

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
  private input(value: string, change: (text: string, back: () => void) => void, hint = '', mode: 'decimal' | 'text' = 'decimal'): HTMLInputElement {
    const i = h('input', { type: 'text', inputmode: mode, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value, ...(hint ? { placeholder: hint } : {}) }) as HTMLInputElement;
    i.addEventListener('change', () => change(i.value.trim(), () => void (i.value = value)));
    return i;
  }
  /** 한계 안의 수. 비우면 null */
  private number(value: number | null, [lo, hi]: readonly [number, number], take: (v: number | null) => void, hint = ''): HTMLInputElement {
    return this.input(value === null ? '' : String(value), (text, back) => {
      const v = parseDecimal(text);
      if (!text) return take(null);
      if (v >= lo && v <= hi) return take(v);
      back();
      this.tell(uiFill('{0}에서 {1} 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.', String(lo), String(hi)), true);
    }, hint);
  }
  private check(label: string, on: boolean, change: (on: boolean) => void): HTMLElement {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = on;
    i.addEventListener('change', () => change(i.checked));
    return h('div', { class: 'rq-line' }, h('label', {}, i, h('span', {}, label)));
  }
  private to(cfg: Partial<PaveCfg>): void {
    this.done(() => this.set?.set(cfg));
  }
  /** 바꾸고 다시 적는다. 앞의 알림은 옛것이다 */
  private done(change: () => void): void {
    change();
    this.result.hidden = true;
    this.render();
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    const at = document.activeElement;
    const nameOf = (x: Element): string | null | undefined => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    this.notes(set);
    this.rows(set);
    this.boxes(set);
    const put = this.button(this.old ? '넣은 표 맞추기' : '표 넣기', () => void this.app.run('PAVEQTY', this.old ? 'S' : 'T'), true);
    const csv = this.button('CSV로 저장', () => this.save(set, 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, 'xlsx'));
    put.disabled = csv.disabled = xlsx.disabled = !set.sums().length;
    put.hidden = this.app.viewOnly;
    this.acts.replaceChildren(put, csv, xlsx);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
    void set.tableLate().then((late) => {
      if (this.set !== set || late === this.old) return;
      this.old = late;
      this.render();
    });
  }

  private notes(set: PaveQty): void {
    const p = (text: string, cls = '', ...more: Node[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const { pave, net } = set;
    let more = false;
    const spots = (say: string, list: readonly { pts: readonly Vec2[]; text: string; plot?: Plot }[], cls = 'bad'): HTMLElement[] => {
      if (!list.length) return [];
      if (list.length > PAGE) more = true;
      return [p(`${say} ${list.length}`, cls, document.createTextNode(' '), ...list.slice(0, this.all ? Infinity : PAGE).map((x) => h('button', { type: 'button', translate: 'no', 'aria-label': `${say} ${x.text}`, onclick: () => (x.plot ? this.pick({ k: 'plot', i: x.plot.i }) : this.go(x.pts)) }, x.text)))];
    };
    const plots = (list: readonly Plot[]): { pts: Vec2[]; text: string; plot: Plot }[] => list.map((f) => ({ pts: f.loops[0]!, text: String(f.no), plot: f }));
    const unknown = set.unknown.filter((f) => !f.isle);
    const doubt = (w: 'twin' | 'part'): Plot[] => unknown.filter((f) => f.read?.why === w);
    const dark = pave.dark.reduce((n, d) => n + d.long, 0);
    const shut = this.said.querySelector('details');
    this.said.replaceChildren(
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「포장의 선」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(this.old ? [p(uiText('넣은 표가 지금의 평면이나 값과 다릅니다.'), 'bad')] : []),
      ...(set.gone ? [p(uiFill('고른 선 가운데 {0}개가 지워졌습니다.', String(set.gone)), 'bad')] : []),
      ...(pave.plots.length ? [p(uiFill('면 {0}개 가운데 {1}개의 자재를 정했습니다.', String(pave.plots.length), String(pave.plots.length - set.unknown.length)))] : [p(uiText('닫힌 면을 찾지 못했습니다. 「포장의 선」에서 도면층을 고르거나 선을 고르십시오.'), 'bad')]),
      ...spots(uiText('자재를 모르는 면. 넓이에 넣지 않았습니다.'), plots(unknown.filter((f) => !f.read?.why))),
      ...spots(uiText('다른 해치나 이름이 겹친 면. 넓이에 넣지 않았습니다.'), plots(doubt('twin'))),
      ...spots(uiText('해치가 일부만 덮은 면. 넓이에 넣지 않았습니다.'), plots(doubt('part'))),
      ...spots(uiText('면 안에 든, 무엇인지 모르는 도형. 빼고 셌습니다.'), plots(set.unknown.filter((f) => f.isle))),
      ...spots(uiText('떨어진 데. 이어지지 않아 두 면이 하나가 되거나 면이 빠졌을 수 있습니다.'), net.gaps.map((g) => ({ pts: [g.a, g.b], text: `${fixed(g.gap, 0)} mm` }))),
      ...(pave.dark.length ? spots(uiFill('자재를 모르는 면에 닿은 선 {0} m. 경계석에 넣지 않았습니다.', fixed(dark / 1000, 2)), pave.dark.map((d, i) => ({ pts: d.pts, text: String(i + 1) }))) : []),
      ...(more && !this.all ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '셈한 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }

  private rows(set: PaveQty): void {
    const head = (...cols: string[]): HTMLElement => h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, uiText(c))));
    const ge = (on: boolean): string => (on ? '≥\u00a0' : '');
    const row = (at: Spot, label: string, cells: string[], detail: () => HTMLElement, more = ''): HTMLElement[] => {
      const on = sameSpot(this.sel, at);
      return [h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => this.pick(on ? null : at) }, label), ...(more ? [h('small', {}, more)] : [])), ...cells.map((c) => h('td', {}, c))), ...(on ? [h('tr', { class: 'on' }, h('td', { colspan: '4' }, detail()))] : [])];
    };
    const sums = set.sums();
    const kinds = set.cfg.kinds.flatMap((kind) => {
      const s = sums.find((x) => x.kind === kind);
      const sized = kind.w !== null || kind.h !== null;
      return row({ k: 'kind', id: kind.id }, set.nameOf(kind.id, uiText), [String(s?.n ?? 0), s ? ge(s.least) + fixed(s.area, 2) : '0.00', kind.role !== 'pave' || !sized ? '' : s?.count == null ? '?' : ge(s.least) + String(s.count)], () => this.kindOf(set, kind), kind.role === 'pave' ? '' : uiText(ROLES[kind.role]));
    });
    const m = (v: number, blind: boolean): string => (blind ? '?' : fixed(v / 1000, 2));
    const pairs = set.pairs().flatMap((p) => row({ k: 'pair', a: p.a, b: p.b }, set.pairName(p, uiText), [m(p.straight, p.blind), m(p.curve, p.blind), ((k) => (k ? set.kerbName(k, uiText) : ''))(set.cfg.kerbs.find((k) => k.id === set.matchOf(p.a, p.b)?.kerb))], () => this.pairOf(set, p)));
    const done = new Map(set.kerbSums().map((x) => [x.kerb.id, x]));
    const kerbs = set.cfg.kerbs.flatMap((k) => ((x) => row({ k: 'kerb', id: k.id }, set.kerbName(k, uiText), x ? [ge(set.shortKerb) + m(x.sum.straight, x.sum.blind), ge(set.shortKerb) + m(x.sum.curve, x.sum.blind), x.stones ? ge(set.shortKerb) + stoneText(x.stones) : '?'] : ['0.00', '0.00', ''], () => this.kerbOf(set, k)))(done.get(k.id)));
    this.body.hidden = !kinds.length;
    this.body.replaceChildren(
      ...(kinds.length ? [h('table', { translate: 'no' }, h('thead', {}, head('자재', '면의 수', '넓이(m²)', '장수')), h('tbody', {}, ...kinds))] : []),
      ...(pairs.length ? [h('table', { translate: 'no' }, h('thead', {}, head('어느 사이', '곧은 데(m)', '굽은 데(m)', '경계석')), h('tbody', {}, ...pairs))] : []),
      ...(kerbs.length ? [h('table', { translate: 'no' }, h('thead', {}, head('경계석', '곧은 데(m)', '굽은 데(m)', '개수')), h('tbody', {}, ...kerbs))] : []),
    );
  }

  /** 자재 하나에 넣는 것. 표는 번역층이 건드리지 않으므로 여기의 글은 모두 화면의 말로 적는다 */
  private kindOf(set: PaveQty, k: Kind): HTMLElement {
    const { cfg } = set;
    const put = (to: Partial<Kind>): void => this.to({ kinds: cfg.kinds.map((x) => (x.id === k.id ? { ...x, ...to } : x)) });
    const name = set.nameOf(k.id, uiText);
    const sum = set.sums().find((s) => s.kind === k);
    const lacks = sheetLacks(k);
    const bed = (b: Kind['beds'][number], i: number): HTMLElement[] => {
      const say = b.name || uiFill('켜 {0}', String(i + 1));
      const to = (v: Partial<typeof b>): void => put({ beds: k.beds.map((x) => (x.id === b.id ? { ...x, ...v } : x)) });
      const vol = sum && bedVolume(b, sum.area * 1e6);
      const gone = this.button(uiText('지우기'), () => put({ beds: k.beds.filter((x) => x.id !== b.id) }));
      gone.setAttribute('aria-label', uiFill('{0} 지우기', say));
      return [
        this.field(uiFill('켜 {0}의 이름', String(i + 1)), this.input(b.name, (v) => to({ name: v.slice(0, 80) }), '', 'text')),
        this.field(uiFill('{0}: 다진 뒤의 두께(mm)', say), this.number(b.t, LIMITS.thick, (t) => to({ t }))),
        this.field(uiFill('{0}: 다져 줄어드는 몫(%)', say), this.number(b.more, LIMITS.waste, (more) => to({ more }))),
        h('p', vol == null ? { class: 'bad' } : {}, own(vol == null ? uiFill('{0}: 두께와 다져 줄어드는 몫을 넣으면 부피를 냅니다. 줄어들지 않으면 0을 넣으십시오.', say) : uiFill('{0}: 다지기 전 {1} m³', say, (sum!.least ? '≥ ' : '') + fixed(vol / 1e9, 2)))),
        h('div', { class: 'rq-row' }, gone),
      ];
    };
    const drop = this.button(uiText('이 자재 지우기'), () => (this.sel = null, this.to({ kinds: cfg.kinds.filter((x) => x.id !== k.id), by: cfg.by.filter((x) => x.kind !== k.id), hands: cfg.hands.filter((x) => x.kind !== k.id), matches: cfg.matches.filter((x) => x.a !== k.id && x.b !== k.id) })));
    return h('div', { class: 'rq-said' },
      this.field(uiText('이름'), this.input(k.name, (v) => put({ name: v.slice(0, 80) }), name, 'text')),
      this.field(uiText('무엇'), this.select((Object.keys(ROLES) as Role[]).map((r): [string, string] => [r, uiText(ROLES[r])]), k.role, (v) => put({ role: v as Role }))),
      ...(k.role !== 'pave' ? [] : [
        this.field(uiText('물매(%)'), this.number(k.slope, LIMITS.slope, (slope) => put({ slope }))),
        this.field(uiText('한 장의 가로(mm)'), this.number(k.w, LIMITS.size, (w) => put({ w }))),
        this.field(uiText('한 장의 세로(mm)'), this.number(k.h, LIMITS.size, (v) => put({ h: v }))),
        this.field(uiText('줄눈(mm)'), this.number(k.joint, LIMITS.joint, (joint) => put({ joint }))),
        this.field(uiText('버리는 몫(%)'), this.number(k.waste, LIMITS.waste, (waste) => put({ waste }))),
        h('p', lacks.length ? { class: 'bad' } : {}, own(k.w === null && k.h === null ? uiText('장수로 시키지 않는 자재면 크기를 비워 두십시오.') : lacks.length ? uiFill('{0}: 셈하려면 넣으십시오: {1}', name, lacks.map((l) => uiText(LACKS[l])).join(', ')) : uiFill('{0}: {1}장', name, (sum?.least ? '≥ ' : '') + String(sum?.count ?? 0)))),
        ...k.beds.flatMap(bed),
        h('div', { class: 'rq-row' }, this.button(uiText('켜 더하기'), () => put({ beds: [...k.beds, { id: newId('b', k.beds), name: '', t: null, more: null }] }))),
      ]),
      h('div', { class: 'rq-row' }, drop));
  }
  /** 맞닿은 짝 하나: 어느 경계석을 선의 어느 쪽에 놓는지 */
  private pairOf(set: PaveQty, p: Pair): HTMLElement {
    const m = set.matchOf(p.a, p.b);
    const kerbs = set.cfg.kerbs;
    const put = (kerb: string): void => {
      if (kerb !== NEW) return this.done(() => set.match(p.a, p.b, { kerb: kerb || null }));
      const id = newId('s', kerbs);
      set.set({ kerbs: [...kerbs, { id, name: '', long: null, wide: null, joint: null, short: null, radius: null, corner: null, waste: null }] });
      set.match(p.a, p.b, { kerb: id });
      this.sel = { k: 'kerb', id };
      this.done(() => {});
    };
    return h('div', { class: 'rq-said' },
      this.field(uiText('놓을 경계석'), this.select([['', uiText('놓지 않음')], ...kerbs.map((k): [string, string, boolean] => [k.id, set.kerbName(k, uiText), true]), [NEW, uiText('새 경계석')]], m?.kerb ?? '', put)),
      this.field(uiText('한 줄로 그린 선에서 경계석은'), this.select([['', uiText('선이 한가운데')], ...[p.a, p.b].map((id): [string, string, boolean] => [id, uiFill('{0} 쪽', set.nameOf(id, uiText)), true])], m?.side ?? '', (side) => this.done(() => set.match(p.a, p.b, { side })))),
      ...(p.blind ? [h('p', { class: 'bad' }, own(uiText('경계석의 폭을 넣어야 가운데 줄의 길이를 압니다.')))] : []),
      ...(p.drawn ? [h('p', {}, own(uiFill('두 줄로 그린 경계석: 폭 {0} mm', p.drawn[1] - p.drawn[0] < 1 ? fixed(p.drawn[0], 0) : `${fixed(p.drawn[0], 0)} ~ ${fixed(p.drawn[1], 0)}`)))] : []));
  }
  private kerbOf(set: PaveQty, k: Kerb): HTMLElement {
    const { cfg } = set;
    const put = (to: Partial<Kerb>): void => this.to({ kerbs: cfg.kerbs.map((x) => (x.id === k.id ? { ...x, ...to } : x)) });
    const name = set.kerbName(k, uiText);
    const got = set.kerbSums().find((x) => x.kerb === k);
    const lacks = kerbLacks(k, got?.sum);
    const s = got?.stones;
    return h('div', { class: 'rq-said' },
      this.field(uiText('이름'), this.input(k.name, (v) => put({ name: v.slice(0, 80) }), name, 'text')),
      this.field(uiText('한 개의 길이(mm)'), this.number(k.long, LIMITS.size, (long) => put({ long }))),
      this.field(uiText('폭(mm)'), this.number(k.wide, LIMITS.size, (wide) => put({ wide }))),
      this.field(uiText('줄눈(mm)'), this.number(k.joint, LIMITS.joint, (joint) => put({ joint }))),
      this.field(uiText('짧은 것을 쓰는 가장 큰 반지름(m)'), this.number(k.radius === null ? null : k.radius / 1000, [0, LIMITS.radius[1] / 1000], (v) => put({ radius: v === null ? null : Math.round(v * 1e6) / 1000 }))),
      this.field(uiText('굽은 데에서 쓰는 한 개의 길이(mm)'), this.number(k.short, LIMITS.size, (short) => put({ short }))),
      this.field(uiText('모서리석의 한 변(mm)'), this.number(k.corner, LIMITS.corner, (corner) => put({ corner }))),
      this.field(uiText('버리는 몫(%)'), this.number(k.waste, LIMITS.waste, (waste) => put({ waste }))),
      h('p', { class: 'dim' }, uiText('짧은 것이나 모서리석을 쓰지 않으면 반지름과 한 변에 0을 넣으십시오.')),
      ...(got ? [
        h('p', {}, own(uiFill('이은 줄 {0} · 귀 {1}', String(got.sum.runs.length), String(got.sum.corners.length)))),
        h('p', s ? {} : { class: 'bad' }, own(s ? uiFill('{0}: 긴 것 {1}개, 짧은 것 {2}개, 모서리석 {3}개', name, String(s.long), String(s.short), String(s.corner)) : uiFill('{0}: 셈하려면 넣으십시오: {1}', name, lacks.map((l) => uiText(LACKS[l])).join(', ')))),
        ...got.pairs.filter((p) => p.drawn && k.wide !== null && (Math.abs(p.drawn[0] - k.wide) > 5 || Math.abs(p.drawn[1] - k.wide) > 5)).map((p) => h('p', { class: 'bad' }, own(uiFill('{0}: 도면에 그린 폭이 넣은 폭과 다릅니다.', set.pairName(p, uiText))))),
      ] : [h('p', { class: 'dim' }, uiText('「어느 사이」의 줄을 눌러 놓을 데를 고르십시오.'))]),
      h('div', { class: 'rq-row' }, this.button(uiText('이 경계석 지우기'), () => (this.sel = null, this.to({ kerbs: cfg.kerbs.filter((x) => x.id !== k.id), matches: cfg.matches.map((x) => (x.kerb === k.id ? { ...x, kerb: null } : x)) })))));
  }
  /** 자재를 고르는 칸. 새 자재를 고르면 읽은 이름으로 하나 만든다 */
  private choose(set: PaveQty, value: string | null, label: string, name: string, isle: boolean, put: (kind: string | null) => void): HTMLSelectElement {
    const { kinds } = set.cfg;
    const s = this.select([['', uiText('모름')], ...kinds.map((k): [string, string, boolean] => [k.id, set.nameOf(k.id, uiText), true]), [`${NEW}pave`, uiText('새 포장 자재')], [`${NEW}hole`, uiText('새로 빼는 것')], [`${NEW}wall`, uiText('새 건물이나 담장')], ...(isle ? [[KEEP, uiText('빼지 않음')] as [string, string]] : []), [SKIP, uiText('세지 않음')]], value ?? '', (v) => this.done(() => {
      if (!v.startsWith(NEW)) return put(v || null);
      const id = newId('k', kinds);
      set.set({ kinds: [...kinds, { ...BLANK, beds: [], id, name, role: v.slice(1) as Role }] });
      put(id);
    }));
    s.setAttribute('aria-label', label);
    return s;
  }

  private boxes(set: PaveQty): void {
    const { cfg } = set;
    const open = [...this.forms.querySelectorAll(':scope>details')].map((d) => (d as HTMLDetailsElement).open);
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const layers = set.layers.slice(0, this.all ? Infinity : 2 * PAGE).map((l) => {
      const c = h('input', { type: 'checkbox' }) as HTMLInputElement;
      c.checked = l.wall;
      c.addEventListener('change', () => this.to({ layers: set.layers.filter((o) => (o.key === l.key ? c.checked : o.wall)).map((o) => o.key) }));
      return h('div', { class: 'rq-line' }, h('label', {}, c, own(set.st.layers.get(l.key)?.name ?? set.st.doc.layers.get(l.key)?.name ?? l.key)));
    });
    const groups = set.groups();
    const line = (g: Group): HTMLElement => {
      const say = g.from !== 'line' ? g.say : uiFill(g.isle ? '{0}: 안에 든 도형' : '{0}: 해치도 글도 없음', g.say);
      const text = `${say} · ${g.plots.length} · ${m2(g.area)} m²`;
      return h('div', { class: 'rq-row' }, h('button', { type: 'button', class: 'btn', translate: 'no', 'aria-label': uiFill('{0} 보기', text), onclick: () => this.go(g.plots.flatMap((p) => p.loops[0]!)) }, text), this.choose(set, g.kind, uiFill('{0}의 자재', say), g.say, g.isle, (kind) => set.assign(g.key, kind)));
    };
    const alone = set.pave.plots.filter((p) => p.hand || !p.read || p.read.why);
    const single = (p: Plot): HTMLElement => {
      const text = `${p.no}${p.read ? ` ${p.read.say}` : ''} · ${m2(p.area)} m²`;
      return h('div', { class: 'rq-row' }, h('button', { type: 'button', class: 'btn', translate: 'no', 'aria-label': uiFill('{0} 보기', text), onclick: () => this.pick({ k: 'plot', i: p.i }) }, text), this.choose(set, p.kind, uiFill('면 {0}의 자재', String(p.no)), p.read && !p.read.why ? p.read.say : '', p.isle, (kind) => set.hand(p, kind)));
    };
    const fresh = groups.some((g) => g.kind === null && !g.isle && g.from !== 'line');
    const some = <T>(l: readonly T[]): readonly T[] => l.slice(0, this.all ? Infinity : 2 * PAGE);
    const chosen = this.sel?.k === 'plot' ? set.pave.plots.find((p) => p.i === (this.sel as { i: number }).i) : undefined;
    this.forms.replaceChildren(
      box(0, true, '면의 자재',
        h('p', { class: 'dim' }, '도면의 해치와 글에서 읽은 것입니다. 맞는지 그림에서 보고 자재를 고르십시오.'),
        ...(fresh ? [h('div', { class: 'rq-row' }, this.button('읽은 이름대로 자재 만들기', () => this.done(() => void set.adopt(BLANK, (had) => newId('k', had)))))] : []),
        ...some(groups).map(line),
        ...(chosen && !alone.includes(chosen) ? [single(chosen)] : []),
        ...some(alone).map(single),
        ...(!this.all && Math.max(groups.length, alone.length) > 2 * PAGE ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
        ...(cfg.hands.length ? [h('div', { class: 'rq-row' }, this.button('면마다 정한 것 모두 버리기', () => this.to({ hands: [] })))] : []),
        this.field('이보다 작은 것은 빼지 않음(m²)', this.number(cfg.least, LIMITS.least, (least) => this.to({ least }))),
        ...(cfg.least === null && set.pave.plots.some((p) => p.isle && cfg.kinds.some((k) => k.id === p.kind && k.role === 'hole')) ? [h('p', { class: 'bad' }, '모두 뺐습니다. 얼마보다 작은 것을 빼지 않을지 넣으십시오. 모두 빼려면 0을 넣으십시오.')] : [])),
      box(1, !set.pave.plots.length || !set.mm, '포장의 선',
        ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[4, 5, 6, 1, 2].map((u): [string, string, boolean] => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr, true])], String(cfg.mm), (v) => this.to({ mm: Number(v) })))]),
        this.field('이만큼 벌어진 데는 이음(mm)', this.number(cfg.join || null, LIMITS.join, (v) => this.to({ join: v ?? 0 }))),
        this.check('해치의 테두리도 면을 나누는 선으로', cfg.rims, (rims) => this.to({ rims })),
        h('div', { class: 'rq-row' }, this.button('선 고르기', () => void this.app.run('PAVEQTY', 'PICK')), ...(cfg.picks.length ? [this.button('고른 선 버리기', () => this.to({ picks: [] }))] : [])),
        ...(cfg.picks.length ? [h('p', { class: 'dim' }, own(uiFill('고른 선 {0}개만 봅니다.', String(cfg.picks.length - set.gone))))] : [h('p', { class: 'dim' }, '포장의 둘레와 경계석과 맨홀을 그린 도면층을 고릅니다. 나무는 둘레만 그린 도면층을 고르십시오. 수관을 그린 큰 동그라미는 포장을 나눕니다.'), ...layers, ...(cfg.layers ? [h('div', { class: 'rq-row' }, this.button('이름으로 고르기', () => this.to({ layers: null })))] : [])])),
    );
  }

  private save(set: PaveQty, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    const sheet = set.csv(uiText);
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_포장물량.csv', stem));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i < 2 || i === 9 ? 24 : 14)), uiText('포장 · 경계석 물량표'), { cols: new Set([2, 3, 4, 5, 6, 7, 8]), places: 3 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_포장물량.xlsx', stem)));
  }

  /** 줄을 누르면 그것이 판에 가리지 않게 보인다. 다시 누르면 푼다 */
  private pick(at: Spot | null): void {
    this.sel = at;
    this.render();
    const { set } = this;
    if (!set || !at) return;
    const { plots } = set.pave;
    if (at.k === 'plot') this.go(plots.find((p) => p.i === at.i)?.loops[0] ?? []);
    else if (at.k === 'kind') this.go(plots.filter((p) => p.kind === at.id).flatMap((p) => p.loops[0]!));
    else this.go(this.linesOf(set, at).flat());
  }
  private linesOf(set: PaveQty, at: Spot): Vec2[][] {
    return set.pairs().flatMap((p) => ((at.k === 'pair' && at.a === p.a && at.b === p.b) || (at.k === 'kerb' && set.matchOf(p.a, p.b)?.kerb === at.id) ? p.lines : []));
  }
  /** mm의 자리들로 */
  private go(pts: readonly Vec2[]): void {
    const { set } = this;
    if (!set || !pts.length) return;
    const r = 1000 / set.k;
    const b = pts.map(set.back).reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }

  // --- 그림 ------------------------------------------------------------------------------

  private paint({ g, W, dark }: QuickPaint): void {
    const { set, app, sel } = this;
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
    const [red, halo] = dark ? ['#ff7a6b', 'rgba(0,0,0,.75)'] : ['#c0321f', 'rgba(255,255,255,.85)'];
    const tone = (i: number): string => COLORS[i % COLORS.length]![dark ? 0 : 1];
    const at = (p: Vec2): Vec2 => ((q) => W(q.x, q.y))(set.back(p));
    const path = (pts: readonly Vec2[], shut: boolean): void => {
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(at(p)));
      if (shut) g.closePath();
    };
    const { kinds, kerbs } = set.cfg;
    const kindAt = (id: string | null): number => kinds.findIndex((k) => k.id === id);
    g.save();
    [g.lineJoin, g.lineCap, g.textAlign, g.textBaseline] = ['round', 'round', 'center', 'middle'];
    for (const p of set.pave.plots) {
      if (p.kind === KEEP || p.kind === SKIP) continue;
      const i = kindAt(p.kind);
      const on = (sel?.k === 'plot' && sel.i === p.i) || (sel?.k === 'kind' && sel.id === p.kind);
      g.fillStyle = i < 0 ? red! : kinds[i]!.role === 'pave' ? tone(i) : halo!;
      g.globalAlpha = on ? 0.5 : sel ? 0.1 : 0.24;
      g.beginPath();
      for (const l of p.loops) path(l, true);
      g.fill('evenodd');
    }
    // 경계석: 짝마다 다른 점선. 놓지 않는 짝은 그리지 않는다
    const lit = new Set(sel && sel.k !== 'kind' && sel.k !== 'plot' ? this.linesOf(set, sel) : []);
    set.pairs().forEach((p, n) => {
      const k = kerbs.findIndex((x) => x.id === set.matchOf(p.a, p.b)?.kerb);
      const on = p.lines.some((l) => lit.has(l));
      if (k < 0 && !on) return;
      g.globalAlpha = on || !lit.size ? 1 : 0.3;
      [g.strokeStyle, g.lineWidth] = [k < 0 ? red! : tone(k + 4), on ? 5 : 3];
      g.setLineDash(DASHES[n % DASHES.length]!);
      g.beginPath();
      for (const l of p.lines) path(l, false);
      g.stroke();
    });
    g.globalAlpha = 1;
    [g.strokeStyle, g.lineWidth] = [red!, 2];
    g.setLineDash([3, 4]);
    g.beginPath();
    for (const d of set.pave.dark) path(d.pts, false);
    g.stroke();
    g.setLineDash([]);
    // 떨어진 데는 동그라미로
    for (const x of set.net.gaps) {
      const c = at(x.a);
      g.beginPath();
      g.arc(c.x, c.y, 9, 0, 2 * Math.PI);
      g.stroke();
    }
    const write = (text: string, x: number, y: number, color: string): void => {
      [g.strokeStyle, g.lineWidth, g.fillStyle] = [halo!, 3, color];
      g.strokeText(text, x, y);
      g.fillText(text, x, y);
    };
    const ink = dark ? '#e6f0ff' : '#0d2f66';
    for (const p of set.pave.plots) {
      const c = at(p.at);
      const loops = p.loops.map((l) => l.map(at));
      const [w, tall] = [roomAt(loops, c), roomAt(loops.map((l) => l.map((q) => ({ x: q.y, y: q.x }))), { x: c.y, y: c.x })];
      if (Math.min(w, tall) < 16) continue;
      const i = kindAt(p.kind);
      const name = `${i < 0 ? '?' : set.nameOf(p.kind!, uiText)} ${m2(p.area)} m²`;
      // 글이 면 밖으로 나가면 번호만
      const roomy = w > wideOf(name) && tall > 44;
      const color = p.kind === null ? red! : ink;
      g.font = canvasUiFont(13);
      write(String(p.no), c.x, c.y - (roomy ? 8 : 0), color);
      g.font = canvasUiFont(12);
      if (roomy) write(name, c.x, c.y + 8, color);
    }
    g.restore();
  }
}
const sameSpot = (a: Spot | null, b: Spot): boolean => !!a && a.k === b.k && (a.k === 'pair' ? a.a === (b as typeof a).a && a.b === (b as typeof a).b : a.k === 'plot' ? a.i === (b as typeof a).i : a.id === (b as typeof a).id);
/** 그 자리에서 면의 좌우 끝까지 가까운 쪽의 두 배: 가운데에 놓은 글이 넘지 않는 폭 */
const roomAt = (loops: readonly (readonly Vec2[])[], c: Vec2): number => 2 * loops.reduce((m, l) => l.reduce((n, a, i) => ((b) => (a.y > c.y !== b.y > c.y ? Math.min(n, Math.abs(a.x + ((b.x - a.x) * (c.y - a.y)) / (b.y - a.y) - c.x)) : n))(l[(i + 1) % l.length]!), m), Infinity);
/** 12픽셀 글의 폭의 어림: 한글과 한자는 12, 나머지는 7 */
const wideOf = (text: string): number => [...text].reduce((n, c) => n + (c > '\u02ff' ? 12 : 7), 8);
const DASHES: readonly (readonly number[])[] = [[12, 5], [3, 5], [12, 4, 3, 4], [20, 6], [7, 7], [12, 4, 3, 4, 3, 4]];
/** 어두운 바탕과 밝은 바탕에서 */
const COLORS: readonly (readonly [string, string])[] = [['#5aaaff', '#1959c8'], ['#57d68d', '#11703a'], ['#ff9f43', '#a34700'], ['#c9b6ff', '#5b3fb0'], ['#ffd166', '#7a5a00'], ['#ff9ad1', '#a3206c'], ['#57d6e8', '#00687a'], ['#b7c4d6', '#44566c']];
const HOW = [
  '선이 나눈 면마다 자재 하나로 봅니다. 해치는 무늬 · 배율 · 색 · 도면층이 같으면 같은 것으로 읽고, 같은 해치의 면 하나에 이름이 적혔으면 나머지도 그 이름으로 보입니다. 서로 다른 해치나 이름이 한 면에 겹치거나 해치가 일부만 덮으면 고르지 않습니다.',
  '경계석은 두 자재가 맞닿은 선에 한 번만 셉니다. 두 줄로 그린 경계석(폭 320 mm까지의 좁은 띠)은 한 줄로 보고, 그 띠는 포장에 넣지 않습니다. 한 줄로 그린 선에서는 경계석이 차지하는 넓이를 포장에서 빼지 않습니다.',
  '길이는 경계석의 가운데 줄에서 잽니다. 굽은 데는 현이 아니라 호를 따라 잰 길이입니다. 호 · 타원 · 스플라인과, 15°까지씩 한쪽으로 잇달아 꺾인 3 m까지의 선들을 굽은 데로 봅니다. 15° 넘게 꺾인 데는 귀입니다.',
  '개수는 귀와 귀 사이마다 따로 이어 올려 셉니다. 남는 토막을 다른 줄에 쓰지 않습니다. 모서리석을 쓰면 귀마다 하나이고, 두 변에서 그 한 변만큼을 뺍니다. 버리는 몫은 모서리석에는 더하지 않습니다.',
  '맨홀과 나무 둘레처럼 면 안에 홀로 든 도형은 무엇인지 정할 때까지 빼고 「≥」로 적습니다. 자재를 모르는 면이나 떨어진 데가 남아 있어도 「≥」로 적습니다.',
  '켜의 부피는 넓이 × 다진 뒤의 두께에 다져 줄어드는 몫을 더한, 다지기 전의 것입니다. 물매를 넣으면 기운 넓이로 셉니다.',
  '물이 빠지는지, 포장과 경계석이 어느 기준에 맞는지는 말하지 않습니다.',
];
