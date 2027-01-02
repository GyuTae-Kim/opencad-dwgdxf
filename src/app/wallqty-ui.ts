/**
 * 벽 물량의 판과 화면의 그림(WALLQTY — 816차). 셈은 wallqty.ts와 edit/wallqty. 판의 꼴은 배관 · 배선 수량(runqty-ui.ts)과 같다
 *  - 도면 위에 센 벽을 칠해 보인다. 표의 줄을 누르면 그 종류의 벽만 짙게 보이고, 그 종류의 이름 · 높이 · 재료의 값을 넣는 칸이 열린다
 *  - 문인지 창인지 모르는 자리는 번호를 누르고 하나로 정한다. 세지 않은 자리는 까닭과 함께 번호를 단 단추로 보인다
 *  - 높이와 장수의 칸은 비어 있다: 앱이 짐작하지 않는다
 *  - 도면은 「표 넣기」를 누를 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { toCsv } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import { far } from '../edit/runs/plane';
import { writeXlsx } from '../edit/util/xlsx';
import { type Kind, type Lack, type Make, NO_MAKE, kindOf } from '../edit/wallqty/calc';
import type { Own, WallCfg } from '../edit/wallqty/mark';
import type { Fault } from '../edit/wallqty/read';
import type { App, CommandContext } from './app';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { givenFrom } from './openread';
import { uiFill, uiText } from './i18n-text';
import { RUN_STYLE, onTop } from './runqty-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import type { QuickPaint } from './view';
import { HOLES, LENT, WHY, type WallQty, type WallRow, wallsOf, wasText } from './wallqty';
import { putWalls, wallBox } from './wallset-ui';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
/** 한 번에 보이는 번호 단추와 도면층의 수. 나머지는 「모두 보기」로 */
const PAGE = 12;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const OWNS: Record<Own, string> = { door: '문', window: '창문', open: '트인 데', wall: '벽(빼지 않음)' };
const LACKS: Record<Lack, string> = { tall: '벽 높이', door: '문 높이', window: '창 높이' };
type NumKey = { [K in keyof Make]: Make[K] extends number | null ? K : never }[keyof Make];
/** 수의 칸: 이름 · 가장 작은 값 · 가장 큰 값 · 정수만 */
type Num = readonly [NumKey, string, number, number, boolean?];
const BRICKS: readonly Num[] = [['per', '1 m²에 드는 장수', 0.01, 10_000], ['spare', '더 넣을 몫(%)', 0.01, 100]];
const BOARDS: readonly Num[] = [
  ['plyA', '한 면의 보드 겹수', 1, 10, true],
  ['plyB', '다른 면의 보드 겹수', 1, 10, true],
  ['wide', '보드의 폭(mm)', 50, 10_000],
  ['high', '보드의 높이(mm)', 50, 10_000],
  ['step', '스터드의 간격(mm)', 50, 5_000],
];
const panels = new WeakMap<App, WallPanel>();

/** WALLQTY: arg는 판의 단추가 준다 — T 표 넣기, S 넣은 표 맞추기, AREA 셀 평면을 네모로 두르기, MANY 여러 도면을 모은 표 넣기 */
export async function wallQty(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new WallPanel(app);
  panels.set(app, panel);
  const what = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && !['T', 'S', 'MANY'].includes(what)) await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  if (app.active !== st || ctx.signal?.aborted) return;
  const set = wallsOf(app, st);
  if (!what) return panel.show(set);
  // 도면에서 고르거나 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(true);
  try {
    if (what === 'T') await panel.table(ctx, set);
    else if (what === 'S') await panel.refit(ctx, set);
    else if (what === 'MANY') await panel.many(ctx, set);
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

class WallPanel {
  private el: HTMLElement | null = null;
  private set: WallQty | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '물량의 줄' });
  private readonly acts = h('div', { class: 'rq-acts' });
  private sel = '';
  /** 정하는 중인 모르는 자리 */
  private spot: Vec2 | null = null;
  private all = false;
  private old = false;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '벽 물량' }, h('div', { class: 'rq-head' }, h('h2', {}, '벽 물량'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.forms), this.acts);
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
  show(set: WallQty): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.sel, this.spot, this.all, this.old] = ['', null, false, false];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.walls = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.walls = null;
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

  async table(ctx: CommandContext, set: WallQty): Promise<void> {
    if (!set.rows.length) return ctx.print('셀 벽이 없습니다.', 'err');
    if ((await set.insertTable(ctx)) && this.set === set) {
      this.old = false;
      this.render();
      this.tell(uiText('표를 넣었습니다. 평면을 고친 뒤 「넣은 표 맞추기」를 누르면 지금 값으로 바꿉니다.'));
    }
  }
  async refit(ctx: CommandContext, set: WallQty): Promise<void> {
    const done = await set.refit(ctx);
    if (this.set !== set) return;
    this.old = false;
    this.render();
    this.tell(uiText(done ? '넣은 표를 지금 값에 맞췄습니다.' : '바꿀 것이 없습니다.'));
  }
  async many(ctx: CommandContext, set: WallQty): Promise<void> {
    if (!(await putWalls(ctx, set)) || this.set !== set) return;
    this.render();
    this.tell(uiText('모은 표를 넣었습니다.'));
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
  /** 한계 안의 수. 비우면 넣지 않은 것이고, 읽지 못하면 앞의 값으로 되돌리고 까닭을 말한다 */
  private number(value: number | null, [lo, hi]: readonly [number, number], take: (v: number | null) => void, whole = false): HTMLInputElement {
    const i = h('input', { type: 'text', inputmode: 'decimal', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: value === null ? '' : String(value) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = parseDecimal(i.value);
      if (!i.value.trim()) return take(null);
      if (v >= lo && v <= hi && (!whole || Number.isInteger(v))) return take(v);
      i.value = value === null ? '' : String(value);
      this.tell(uiFill('{0}에서 {1} 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.', String(lo), String(hi)), true);
    });
    return i;
  }
  private to(cfg: Partial<WallCfg>): void {
    this.set?.set(cfg);
    this.render();
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    if (!set.rows.some((r) => r.key === this.sel)) this.sel = '';
    const at = document.activeElement;
    const nameOf = (x: Element): string | null | undefined => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    this.notes(set);
    this.rows(set);
    this.boxes(set);
    const none = !set.rows.length;
    const put = this.button(this.old ? '넣은 표 맞추기' : '표 넣기', () => void this.app.run('WALLQTY', this.old ? 'S' : 'T'), true);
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

  private notes(set: WallQty): void {
    const p = (text: string, cls = '', ...more: Node[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    let more = false;
    const spots = (say: string, list: readonly { at: Vec2; text: string }[], go: (at: Vec2) => void, cls = 'bad'): HTMLElement => {
      if (list.length > PAGE) more = true;
      return p(`${say} ${list.length}`, cls, document.createTextNode(' '), ...list.slice(0, this.all ? Infinity : PAGE).map((x) => h('button', { type: 'button', translate: 'no', 'aria-label': `${say} ${x.text}`, onclick: () => go(x.at) }, x.text)));
    };
    const { cfg, read } = set;
    const unsure = set.holes('unsure');
    /** 옆문의 문짝이 메운 자리(824차)는 따로 말한다: 창일 수는 없다 */
    const asks = (say: string, lent: boolean): HTMLElement[] => ((l) => (l.length ? [spots(uiText(say), l.map((x, i) => ({ at: x.at, text: String(i + 1) })), (at) => this.ask(at))] : []))(unsure.filter((x) => !!x.span.holes.find((h) => h.at === x.at)?.lent === lent));
    const by = (Object.keys(WHY) as Fault['why'][]).flatMap((why) => ((l) => (l.length ? [spots(uiText(WHY[why]), l.map((f, i) => ({ at: f.at, text: wasText(f) || String(i + 1) })), (at) => (why === 'bay' ? this.ask(at) : this.go([at])), ['loner', 'steps', 'wide', 'apart', 'bay'].includes(why) ? 'dim' : 'bad'), ...(why === 'bay' && this.spot && l.some((f) => far(f.at, this.spot!) * set.k < 1) ? [this.asker(set, this.spot)] : [])] : []))(set.faults.filter((f) => f.why === why)));
    const lacks = [...new Set(set.rows.flatMap((r) => r.sum.lack))];
    const shut = this.said.querySelector('details');
    this.said.replaceChildren(
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「셀 것」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(this.old ? [p(uiText('넣은 표가 지금의 평면과 다릅니다.'), 'bad')] : []),
      ...(read && set.groups.length ? [] : [p(uiText('벽을 찾지 못했습니다. 「벽으로 볼 도면층」에서 벽을 그린 도면층을 고르십시오.'), 'bad')]),
      ...(lacks.length ? [p(`${uiText('넓이를 내려면 넣을 값')}: ${lacks.map((k) => uiText(LACKS[k])).join(', ')}`, 'bad')] : []),
      ...(unsure.length ? [...asks(LENT, true), ...asks('문인지 창인지 모르는 자리', false), ...(this.spot && unsure.some((x) => far(x.at, this.spot!) * set.k < 1) ? [this.asker(set, this.spot)] : []), p(uiText('이 자리는 바닥에서 꼭대기까지 빼고 셈했으므로 넓이와 장수가 「≥」입니다. 번호를 눌러 정하십시오.'), 'dim')] : []),
      ...(set.sched.n ? [p(uiFill('창호표의 높이로 뺀 문과 창 {0}곳', String(set.scheduled)), 'dim')] : []),
      ...(set.typed.length ? [spots(uiText('곁에 창호표의 부호가 없어 넣은 높이로 뺀 문과 창'), set.typed.map((x, i) => ({ at: x.at, text: String(i + 1) })), (at) => this.go([at]), 'dim')] : []),
      ...(cfg.own.length ? [p(uiFill('사람이 정한 자리 {0}곳', String(cfg.own.length)), 'dim', document.createTextNode(' '), h('button', { type: 'button', onclick: () => this.to({ own: [] }) }, '다시 모름으로'))] : []),
      ...(set.faults.some((f) => f.why !== 'apart') ? [p(uiText('세지 않은 자리는 합계에 없습니다. 누르면 그 자리로 갑니다.'), 'dim')] : []),
      ...by,
      ...(set.offs.length ? [p(`${uiText('세지 않기로 한 종류')} ${set.offs.length}`, 'dim', document.createTextNode(' '), h('button', { type: 'button', onclick: () => this.to({ kinds: cfg.kinds.map((k) => ({ ...k, off: false })) }) }, '다시 세기'))] : []),
      ...(more && !this.all ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '셈한 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }
  /** 모르는 자리 하나를 정하는 단추들 */
  private asker(set: WallQty, at: Vec2): HTMLElement {
    return h('p', { role: 'group', 'aria-label': '이 자리를 정하기' }, ...(Object.keys(OWNS) as Own[]).map((k) => h('button', { type: 'button', onclick: () => ((this.spot = null), set.settle(at, k), this.render()) }, OWNS[k])));
  }
  private ask(at: Vec2): void {
    this.spot = this.spot && far(this.spot, at) < 1e-9 ? null : at;
    this.render();
    if (this.spot) this.go([at]);
  }

  private rows(set: WallQty): void {
    const cols = ['벽의 종류', '길이(m)', '넓이(m²)', '부피(m³)'];
    const least = (r: WallRow, v: number | null, d: number): string => (v === null ? '?' : (r.least ? '\u2265\u00a0' : '') + fixed(v, d));
    const line = (r: WallRow): HTMLElement[] => {
      const on = this.sel === r.key;
      const small = [...(r.name ? [r.t.map((t) => `${fixed(t, 0)} mm`).join(' \u00b7 ')] : []), ...this.pieces(r)].join(' \u00b7 ');
      return [
        h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => this.pick(r) }, set.label(r)), ...(small ? [h('small', {}, small)] : [])), h('td', {}, fixed(r.sum.long / 1000, 2)), h('td', {}, least(r, r.sum.area, 2)), h('td', {}, least(r, r.sum.volume, 2))),
        ...(on ? [h('tr', { class: 'on' }, h('td', { colspan: String(cols.length) }, this.detail(set, r)))] : []),
      ];
    };
    this.body.hidden = !set.rows.length;
    this.body.replaceChildren(h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, uiText(c))))), h('tbody', {}, ...set.rows.flatMap(line))));
  }
  /** 벽돌 · 보드 · 스터드의 수 */
  private pieces(r: WallRow): string[] {
    const { bricks, boards, studs } = r.sum;
    const n = (v: number): string => (r.least ? '\u2265 ' : '') + String(v);
    return [
      ...(bricks !== null ? [uiFill('벽돌 · 블록 {0}장', n(bricks))] : []),
      ...(boards ? [uiFill('보드 {0}장(남는 것을 버리면 {1}장)', n(boards.area), n(boards.whole))] : []),
      ...(studs ? [uiFill('스터드 {0}개', String(studs.n)), uiFill('러너 {0} m', fixed(studs.track, 2))] : []),
    ];
  }
  /** 고른 줄: 문과 창의 수, 그 종류의 이름 · 높이 · 재료 */
  private detail(set: WallQty, r: WallRow): HTMLElement {
    const { sum } = r;
    const kinds = r.groups.map((g) => ({ g, k: kindOf(set.cfg.kinds, g) }));
    const now = kinds[0]!.k ?? { ...NO_MAKE, name: '', tall: null };
    const put = (to: Partial<Kind>): void => {
      for (const { g } of kinds) set.setKind(g, to);
      // 이름을 바꾸면 줄의 열쇠가 달라진다
      this.sel = set.rows.find((x) => x.groups.some((g) => r.groups.some((o) => o.spans === g.spans)))?.key ?? '';
      this.render();
    };
    const name = h('input', { type: 'text', value: now.name, maxlength: '60', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', translate: 'no' }) as HTMLInputElement;
    name.addEventListener('change', () => put({ name: name.value.trim() }));
    const holes = ([['door', sum.doors], ['window', sum.windows], ['open', sum.opens], ['unsure', sum.unsure]] as const).flatMap(([k, n]) => (n ? [`${uiText(HOLES[k])} ${n}`] : []));
    const num = ([key, label, lo, hi, whole]: Num): HTMLElement => this.field(uiText(label), this.number(now[key], [lo, hi], (v) => put({ [key]: v }), whole));
    return h('div', { class: 'rq-said' },
      h('p', {}, [uiFill('벽 {0}토막', String(sum.n)), ...holes, ...(sum.studs?.run != null ? [uiFill('스터드 {0} m', fixed(sum.studs.run, 2))] : [])].join(' \u00b7 ')),
      this.field(uiText('이름(같은 이름은 한 줄로 더함)'), name),
      this.field(uiText('이 종류만의 벽 높이(mm)'), this.number(now.tall, [100, 100_000], (v) => put({ tall: v }))),
      this.field(uiText('벽의 구성'), this.select([['', uiText('길이와 넓이만')], ['brick', uiText('벽돌이나 블록')], ['board', uiText('뼈대에 붙인 보드')]], now.how, (v) => put({ how: v as Make['how'] }))),
      ...(now.how === 'brick' ? BRICKS.map(num) : now.how === 'board' ? BOARDS.map(num) : []),
      h('p', {}, h('button', { type: 'button', onclick: () => put({ off: true }) }, uiText('이 종류는 세지 않기'))));
  }

  private boxes(set: WallQty): void {
    const { cfg, app } = set;
    const open = [...this.forms.querySelectorAll(':scope>details')].map((d) => (d as HTMLDetailsElement).open);
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const high = (key: 'tall' | 'door' | 'window', label: string): HTMLElement => this.field(label, this.number(cfg[key], [100, 100_000], (v) => this.to({ [key]: v })));
    const deep = cfg.plies !== 'ask' || set.faults.some((f) => f.why === 'layers');
    const layers = set.layers.slice(0, this.all ? Infinity : 2 * PAGE).map((l) => {
      const c = h('input', { type: 'checkbox' }) as HTMLInputElement;
      c.checked = l.wall;
      c.addEventListener('change', () => this.to({ walls: set.layers.filter((o) => (o.key === l.key ? c.checked : o.wall)).map((o) => o.key) }));
      return h('div', { class: 'rq-line' }, h('label', {}, c, own(set.st.layers.get(l.key)?.name ?? set.st.doc.layers.get(l.key)?.name ?? l.key)));
    });
    this.forms.replaceChildren(
      box(0, true, '높이', h('p', { class: 'dim' }, '높이는 도면에 없습니다. 넣은 값으로만 넓이를 냅니다.'), high('tall', '벽 높이(mm)'), high('door', '문 높이(mm)'), high('window', '창 높이(mm)'), ...this.schedule(set), this.field('같은 층의 수', this.number(cfg.times, [1, 200], (v) => this.to({ times: v ?? 1 }), true))),
      box(1, !set.groups.length || !set.mm, '셀 것',
        ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[4, 5, 6, 1, 2].map((u): [string, string, boolean] => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr, true])], String(cfg.mm), (v) => this.to({ mm: Number(v) })))]),
        this.field('기둥이 있는 데', this.select([['cut', '빼고 셈'], ['keep', '벽이 지나가면 이어서 셈']], cfg.cut ? 'cut' : 'keep', (v) => this.to({ cut: v === 'cut' }))),
        ...(deep ? [this.field('속에 줄이 더 있는 벽', this.select([['ask', '세지 않음'], ['whole', '바깥에서 바깥까지 한 벽'], ['each', '줄 사이마다 한 벽']], cfg.plies, (v) => this.to({ plies: v as WallCfg['plies'] })))] : []),
        h('p', { class: 'dim' }, own(uiText(cfg.area ? '두른 네모 안의 벽만 셉니다.' : '모형의 벽을 모두 셉니다. 층마다의 평면이 나란히 있으면 하나를 두르십시오.'))),
        h('div', { class: 'rq-row' }, this.button('셀 평면 두르기', () => void this.app.run('WALLQTY', 'AREA')), ...(cfg.area ? [this.button('모두 세기', () => this.to({ area: null }))] : []))),
      box(2, !set.groups.length, '벽으로 볼 도면층', ...layers),
      box(3, false, '여러 도면', ...wallBox(app, set, (text, bad) => this.tell(text, bad), () => this.set === set && this.render())),
    );
  }

  /** 창호표에서 높이를 읽을지와, 이 도면에 없으면 어느 도면의 것인지(817차) */
  private schedule(set: WallQty): HTMLElement[] {
    const { cfg, app, sched } = set;
    const on = h('input', { type: 'checkbox' }) as HTMLInputElement;
    on.checked = cfg.sched;
    on.addEventListener('change', () => this.to({ sched: on.checked }));
    const others = app.docs.filter((d) => d !== set.st);
    return [
      h('div', { class: 'rq-line' }, h('label', {}, on, h('span', {}, '부호가 있는 문과 창의 높이는 창호표에서 읽기'))),
      ...(cfg.sched && !sched.own && (others.length || cfg.given.length) ? [this.field('창호표가 든 도면', this.select([['', sched.n ? '앞에서 읽은 것' : '없음'], ...others.map((d, i): [string, string, boolean] => [String(i + 1), d.saveName, true])], '', (v) => {
        const given = v ? givenFrom(others[Number(v) - 1]!) : [];
        this.to({ given });
        if (v && !given.length) this.tell(uiText('그 도면에서 부호와 높이를 적은 창호표를 찾지 못했습니다.'), true);
      }))] : []),
      ...(cfg.sched && !sched.n ? [h('p', { class: 'dim' }, '부호와 높이를 적은 창호표를 찾지 못했습니다. 넣은 높이로만 셉니다.')] : []),
    ];
  }

  private save(set: WallQty, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    const sheet = set.csv(uiText);
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_벽물량.csv', stem));
    const last = sheet.columns.length - 1;
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i === 0 || i === last ? 30 : 14)), uiText('벽 물량표'), { cols: new Set(sheet.columns.flatMap((_, i) => (i > 0 && i < last ? [i] : []))), places: 3 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_벽물량.xlsx', stem)));
  }

  /** 줄을 누르면 그 종류의 벽이 판에 가리지 않게 보인다. 다시 누르면 푼다 */
  private pick(r: WallRow): void {
    this.sel = this.sel === r.key ? '' : r.key;
    this.render();
    if (this.sel) this.go(r.groups.flatMap((g) => g.spans.flatMap((s) => s.polys.flat())));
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
    const path = (pts: readonly Vec2[]): void => {
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(W(p.x, p.y)));
      g.closePath();
    };
    g.save();
    g.lineJoin = 'round';
    for (const r of set.rows) {
      const on = r.key === this.sel;
      g.beginPath();
      for (const s of r.groups.flatMap((x) => x.spans)) s.polys.forEach(path);
      g.fillStyle = g.strokeStyle = on ? green! : blue!;
      g.globalAlpha = on ? 0.55 : this.sel ? 0.12 : 0.3;
      g.fill();
      g.globalAlpha = !this.sel || on ? 0.9 : 0.35;
      g.lineWidth = on ? 2.5 : 1;
      g.stroke();
    }
    g.globalAlpha = 1;
    const ring = (at: Vec2, r: number, wide: number): void => {
      const q = W(at.x, at.y);
      g.beginPath();
      g.arc(q.x, q.y, r, 0, 2 * Math.PI);
      [g.strokeStyle, g.lineWidth] = [red!, wide];
      g.stroke();
    };
    for (const { at } of [...set.faults.filter((f) => f.why !== 'wide' && f.why !== 'loner' && f.why !== 'steps' && f.why !== 'apart' && (f.why !== 'bay' || (this.spot && far(f.at, this.spot) * set.k < 1))), ...set.holes('unsure')]) ring(at, 11, this.spot && far(at, this.spot) * set.k < 1 ? 4 : 2);
    if (set.cfg.area) {
      const a = set.cfg.area;
      g.beginPath();
      path([{ x: a[0], y: a[1] }, { x: a[2], y: a[1] }, { x: a[2], y: a[3] }, { x: a[0], y: a[3] }]);
      [g.strokeStyle, g.lineWidth] = [green!, 1.5];
      g.setLineDash([6, 4]);
      g.stroke();
    }
    g.restore();
  }
}
const HOW = [
  '벽이 만나는 데는 한 벽만 셉니다: 지나가는 벽, 둘 다 지나가거나 끝나면 두꺼운 벽, 두께가 같으면 긴 벽입니다. 그래서 길이 × 두께의 합이 평면에서 벽이 차지한 넓이와 같습니다.',
  '문과 창의 폭은 길이에 들고, 넓이에서 폭 × 높이만큼 뺍니다. 문과 창을 뺀 나머지 벽은 모두 넓이에 듭니다. 트인 데는 문 높이까지 트인 것으로 봅니다.',
  '벽의 종류는 두께 · 도면층 · 해치 · 벽에 적은 부호로 나눕니다. 벽의 도면층에 가구를 함께 그렸으면 벽처럼 셀 수 있으니, 그 줄을 눌러 세지 않기로 하십시오.',
  '기둥은 벽의 두께를 다 막은 것만 뺍니다. 30 mm보다 얇은 켜는 마감으로 보고 두께에 넣지 않습니다.',
  '보드는 두 면에 드러난 길이마다 셉니다. 「남는 것을 버리면」은 벽마다 끝에서부터 세워 붙이고 자르고 남은 것을 다시 쓰지 않는 수입니다. 문 자리에 통째로 드는 장만 빠집니다.',
  '스터드는 벽마다 두 끝과 넣은 간격, 문과 창의 옆, 다른 벽이 와 붙는 자리에 하나씩입니다. 러너는 위와 아래이고, 아래에서는 문과 트인 데를 뺍니다. 문과 창의 위아래에 대는 것은 넣지 않습니다.',
];
