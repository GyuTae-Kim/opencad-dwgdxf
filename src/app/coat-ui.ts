/**
 * 방수 · 단열 · 미장 물량의 판과 화면의 그림(COATQTY — 829차). 셈은 coat.ts와 edit/coat. 판의 꼴은 포장 물량(pave-ui.ts)과 같다
 *  - 바르는 것을 더하고, 이름의 말이 같은 방들마다 바닥 · 벽 · 천장 가운데 어디에 얼마나 높이 바르는지 정한다. 벽 하나만 다르게도 된다
 *  - 도면 위에 바른 바닥을 칠하고 바른 벽을 굵은 줄로 그어 높이를 적는다. 더하지 못한 벽과 문과 창은 붉다
 *  - 도면은 「표 넣기」를 누를 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { type Coat, type Got, type How, type Put, type WallSet, lacksOf, unitOf, upTo } from '../edit/coat/calc';
import { LIMITS } from '../edit/coat/mark';
import type { ElevCfg, Own } from '../edit/elev/mark';
import { toCsv } from '../edit/extract';
import { toDrawing } from '../edit/plandim/walls';
import { fixed } from '../edit/points/frame';
import { far, mid } from '../edit/runs/plane';
import { writeXlsx } from '../edit/util/xlsx';
import type { Hole } from '../edit/wallqty/read';
import type { App, CommandContext } from './app';
import { type CoatQty, type CoatSum, LACKS, ROOM_LACKS, type RoomGroup, type RoomIn, type Row, coatFor, cornerOf } from './coat';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { RUN_STYLE, onTop } from './runqty-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';
import { HOLES } from './wallqty';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const PAGE = 12;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const panels = new WeakMap<App, CoatPanel>();
const m2 = (v: number): string => fixed(v / 1e6, 2);
const mm = (v: number): string => String(Math.round(v));
const HOWS: Record<How, string> = { per: '1 m²에 드는 양으로', vol: '켜의 두께로 부피를', area: '넓이로' };
const WALLS: Record<Put['wall'], string> = { '': '바르지 않음', high: '바닥에서 높이까지', full: '천장까지' };
const OWNS: Record<Own, string> = { door: '문', window: '창문', open: '트인 데', wall: '벽(빼지 않음)' };
/** 처음 더할 때의 이름과 무엇을 물을지. 수는 모두 비어 있다 */
const KINDS: readonly (readonly [string, Partial<Coat>])[] = [['방수', { how: 'per', laps: true, sills: true }], ['미장', { how: 'vol' }], ['단열', { how: 'area' }]];

/** COATQTY: arg는 판의 단추가 준다 — T 표 넣기, S 넣은 표 맞추기 */
export async function coatQty(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new CoatPanel(app);
  panels.set(app, panel);
  const act = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && !act) await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  if (app.active !== st || ctx.signal?.aborted) return;
  const set = coatFor(app, st);
  if (!act) return panel.show(set);
  // 표의 자리를 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(true);
  try {
    if (act === 'T') await panel.table(ctx, set);
    else if (act === 'S') await panel.refit(ctx, set);
  } finally {
    panel.asking(false);
  }
}

class CoatPanel {
  private el: HTMLElement | null = null;
  private set: CoatQty | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '바르는 것과 방의 줄' });
  private readonly forms = h('div', {});
  private readonly acts = h('div', { class: 'rq-acts' });
  /** 고른 바르는 것과, 고른 방의 안쪽 점 */
  private sel = '';
  private at: Vec2 | null = null;
  private all = false;
  private old = false;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '방수 · 단열 · 미장 물량' }, h('div', { class: 'rq-head' }, h('h2', {}, '방수 · 단열 · 미장 물량'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.forms), this.acts);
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
  show(set: CoatQty): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.sel, this.at, this.all, this.old] = [set.cfg.coats[0]?.id ?? '', null, false, false];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.coats = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.coats = null;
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

  async table(ctx: CommandContext, set: CoatQty): Promise<void> {
    if (!set.ready) return ctx.print('바르는 데를 정한 방이 없습니다.', 'err');
    if ((await set.insertTable(ctx)) && this.set === set) {
      this.old = false;
      this.render();
      this.tell(uiText('표를 넣었습니다. 평면이나 값을 고친 뒤 「넣은 표 맞추기」를 누르면 지금 값으로 바꿉니다.'));
    }
  }
  async refit(ctx: CommandContext, set: CoatQty): Promise<void> {
    const done = await set.refit(ctx);
    if (this.set !== set) return;
    this.old = false;
    this.render();
    this.tell(uiText(done ? '넣은 표를 지금 값에 맞췄습니다.' : '바꿀 것이 없습니다.'));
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
  private number(value: number | null, [lo, hi]: readonly [number, number], take: (v: number | null) => void, hint = '', whole = false): HTMLInputElement {
    return this.input(value === null ? '' : String(value), (text, back) => {
      const v = parseDecimal(text);
      if (!text) return take(null);
      if (v >= lo && v <= hi) return take(whole ? Math.round(v) : v);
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
    if (!set.cfg.coats.some((c) => c.id === this.sel)) this.sel = set.cfg.coats[0]?.id ?? '';
    this.notes(set);
    this.rows(set);
    this.boxes(set);
    const put = this.button(this.old ? '넣은 표 맞추기' : '표 넣기', () => void this.app.run('COATQTY', this.old ? 'S' : 'T'), true);
    const csv = this.button('CSV로 저장', () => this.save(set, 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, 'xlsx'));
    put.disabled = csv.disabled = xlsx.disabled = !set.ready;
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
  private sumOf = (set: CoatQty): CoatSum | null => set.sums.find((s) => s.coat.id === this.sel) ?? null;
  private roomIn = (set: CoatQty): RoomIn | null => (this.at ? (set.rooms.find((r) => Math.hypot(r.r.at.x - this.at!.x, r.r.at.y - this.at!.y) * set.k < 300) ?? null) : null);

  private notes(set: CoatQty): void {
    const p = (text: string, cls = '', ...more: Node[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    let more = false;
    const spots = (say: string, list: readonly { text: string; go: () => void }[], cls = 'bad'): HTMLElement[] => {
      if (!list.length) return [];
      if (list.length > PAGE) more = true;
      return [p(`${say} ${list.length}`, cls, document.createTextNode(' '), ...list.slice(0, this.all ? Infinity : PAGE).map((x) => h('button', { type: 'button', translate: 'no', 'aria-label': `${say} ${x.text}`, onclick: x.go }, x.text)))];
    };
    const sum = this.sumOf(set);
    const rows = sum?.rows ?? [];
    const toRoom = (r: RoomIn) => (): void => this.pick(r);
    const lacking = (k: keyof typeof ROOM_LACKS): { text: string; go: () => void }[] => rows.flatMap((r) => (r.lacks.includes(k) ? [{ text: r.room.label, go: toRoom(r.room) }] : []));
    const dark = rows.flatMap((r) => (r.got?.dark.holes ?? []).map((hole) => ({ r, hole })));
    const settled = (hole: Hole): boolean => hole.kind !== 'unsure';
    const holes = (list: readonly { r: Row; hole: Hole }[]): { text: string; go: () => void }[] => list.map(({ r, hole }) => ({ text: `${r.room.label} ${hole.told?.mark || uiText(HOLES[hole.kind])} ${mm(hole.u1 - hole.u0)}`, go: () => (this.pick(r.room), this.go(hole.ends)) }));
    const shut = this.said.querySelector('details');
    this.said.replaceChildren(
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「평면에서 읽을 것」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(this.old ? [p(uiText('넣은 표가 지금의 평면이나 값과 다릅니다.'), 'bad')] : []),
      ...(set.rooms.length ? [p(uiFill('평면에서 방 {0}곳을 읽었습니다.', String(set.rooms.length)))] : [p(uiText('닫힌 방을 찾지 못했습니다. 「평면에서 읽을 것」에서 벽을 그린 도면층을 고르십시오.'), 'bad')]),
      ...(set.cfg.coats.length || !set.rooms.length ? [] : [p(uiText('바르는 것을 더하십시오.'))]),
      ...(sum && !sum.rows.length ? [p(uiFill('{0}: 「어디에 바르는지」에서 방의 이름마다 바르는 데를 고르십시오.', set.nameOf(sum.coat, uiText)), 'bad')] : []),
      ...spots(uiText('천장 높이를 몰라 셈하지 않은 방'), lacking('tall')),
      ...spots(uiText('벽에 바르는 높이를 넣지 않아 셈하지 않은 방'), lacking('h')),
      ...spots(uiText('문턱의 높이를 넣지 않아 셈하지 않은 방'), lacking('sill')),
      ...spots(uiText('문인지 창인지 모르는 자리. 바르는 높이를 모두 뺐습니다. 「높이」에서 고르십시오.'), holes(dark.filter((x) => !settled(x.hole)))),
      ...spots(uiText('높이를 모르는 문과 창. 바르는 높이를 모두 뺐습니다. 「높이」에서 넣으십시오.'), holes(dark.filter((x) => settled(x.hole)))),
      ...(dark.length ? [p(uiFill('모르는 문과 창의 위아래에 {0} m²까지 더 들 수 있습니다.', m2(rows.reduce((n, r) => n + (r.got?.dark.most ?? 0), 0))), 'dim')] : []),
      ...spots(uiText('바깥에 닿는지 모르는 벽. 넣지 않았습니다.'), rows.flatMap((r) => (r.got?.unsure.walls ?? []).map((i) => ({ text: `${r.room.label} ${r.room.r.walls[i]?.letter ?? '?'}`, go: () => (this.pick(r.room), this.go(r.room.r.walls[i]?.line ?? [])) })))),
      ...spots(uiText('드레인을 찾지 못한 방. 「방 하나」에서 수를 넣으십시오. 없으면 0입니다.'), rows.flatMap((r) => (r.got && r.got.drains === null ? [{ text: r.room.label, go: toRoom(r.room) }] : []))),
      ...spots(uiText('이름 없이 트인 데로 이어진 방. 넣지 않았습니다. 「방 하나」에서 어느 방으로 볼지 고르십시오.'), (sum?.loose ?? []).map((r) => ({ text: r.label, go: toRoom(r) }))),
      ...spots(uiText('방으로 읽지 못한 이름'), set.strays.map((s) => ({ text: s.name, go: () => this.go([s.at]) })), sum?.lost ? 'bad' : 'dim'),
      ...(more && !this.all ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '셈한 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }

  private rows(set: CoatQty): void {
    const head = (...cols: string[]): HTMLElement => h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, uiText(c))));
    const ge = (on: boolean): string => (on ? '≥\u00a0' : '');
    const gots = (s: CoatSum): Got[] => s.rows.flatMap((r) => r.got ?? []);
    const coats = set.sums.map((s) => h('tr', s.coat.id === this.sel ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(s.coat.id === this.sel), onclick: () => ((this.sel = s.coat.id), this.render()) }, set.nameOf(s.coat, uiText))), ...[ge(s.least) + m2(s.sum.net), s.coat.laps ? (s.coat.lap === null || s.coat.more === null ? '?' : ge(s.least) + m2(s.sum.lap)) : '', !gots(s).length ? '' : s.sum.qty === null ? '?' : `${ge(s.least)}${fixed(upTo(s.sum.qty), 2)} ${unitOf(s.coat)}`].map((c) => h('td', {}, c))));
    const at = this.roomIn(set);
    const list = this.sumOf(set)?.rows ?? [];
    const rooms = list.slice(0, this.all ? Infinity : 2 * PAGE).map(({ room, got, lacks }) => h('tr', room === at ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(room === at), onclick: () => (room === at ? ((this.at = null), this.render()) : this.pick(room)) }, room.label), ...(lacks.length ? [h('small', {}, lacks.map((x) => uiText(ROOM_LACKS[x])).join(', '))] : [])), ...(got ? [m2(got.floor), ge(got.dark.holes.length + got.unsure.walls.length > 0) + m2(got.wall + got.jamb), m2(got.ceil), ge(got.dark.holes.length + got.unsure.walls.length > 0) + fixed(cornerOf(got) / 1000, 2)] : ['?', '?', '?', '?']).map((c) => h('td', {}, c))));
    this.body.hidden = !coats.length;
    this.body.replaceChildren(
      ...(coats.length ? [h('table', { translate: 'no' }, h('thead', {}, head('바르는 것', '바르는 넓이(m²)', '덧바르는 것(m²)', '시키는 양')), h('tbody', {}, ...coats))] : []),
      ...(rooms.length ? [h('table', { translate: 'no' }, h('thead', {}, head('방', '바닥(m²)', '벽(m²)', '천장(m²)', '구석(m)')), h('tbody', {}, ...rooms))] : []),
    );
  }

  /** 바르는 것 하나에 넣는 값 */
  private coatOf(set: CoatQty, c: Coat): HTMLElement[] {
    const put = (to: Partial<Coat>): void => this.done(() => set.edit(c.id, to));
    const name = set.nameOf(c, uiText);
    const lacks = lacksOf(c);
    const sum = this.sumOf(set);
    const num = (k: 'plies' | 't' | 'per' | 'waste' | 'lap' | 'drain' | 'more' | 'deep', label: string): HTMLElement => this.field(label, this.number(c[k], LIMITS[k], (v) => put({ [k]: v }), '', k === 'plies' || k === 'more'));
    return [
      this.field('이름', this.input(c.name, (v) => put({ name: v.slice(0, 80) }), name, 'text')),
      this.field('양을 내는 법', this.select((Object.keys(HOWS) as How[]).map((k): [string, string] => [k, HOWS[k]]), c.how, (v) => put({ how: v as How }))),
      num('plies', '켜의 수'),
      num('t', '켜 하나의 두께(mm)'),
      ...(c.how === 'per' ? [num('per', '한 켜가 1 m²에 드는 양'), this.field('양의 단위(kg · L 따위)', this.input(c.unit, (v) => put({ unit: v.slice(0, 12) }), '', 'text'))] : []),
      num('waste', '버리는 몫(%)'),
      this.check('구석과 드레인에 덧바름', c.laps, (laps) => put({ laps })),
      ...(c.laps ? [num('lap', '구석에 덧바르는 온 폭(mm)'), this.check('튀어나온 모서리에도', c.corners, (corners) => put({ corners })), num('drain', '드레인에 덧바르는 네모의 한 변(mm)'), num('more', '덧바르는 켜의 수'), h('p', { class: 'dim' }, '폭은 두 면에 걸친 것을 더한 온 폭입니다. 드레인에 덧바르지 않으면 한 변에 0을 넣으십시오.')] : []),
      this.check('문턱을 타고 오름', c.sills, (sills) => put({ sills })),
      this.check('문과 창의 안쪽 면도', c.jamb, (jamb) => put({ jamb })),
      ...(c.jamb ? [num('deep', '안쪽 면의 깊이(mm)')] : []),
      h('p', lacks.length ? { class: 'bad' } : {}, own(lacks.length ? uiFill('{0}: 셈하려면 넣으십시오: {1}', name, lacks.map((l) => uiText(LACKS[l])).join(', ')) : uiFill('{0}: 시키는 양 {1}', name, `${sum?.least ? '≥ ' : ''}${fixed(upTo(sum?.sum.qty ?? 0), 2)} ${unitOf(c)}`))),
      h('div', { class: 'rq-row' }, this.button('이 바르는 것 지우기', () => this.done(() => set.drop(c.id)))),
    ];
  }
  /** 이름의 말이 같은 방들에 어디에 바르는지 */
  private groupOf(set: CoatQty, c: Coat, g: RoomGroup, open: boolean): HTMLElement {
    const at = set.putOf(c.id, g.key);
    const put = (to: Partial<Put>): void => this.done(() => set.setPut(c.id, g.key, to));
    const name = g.say || uiText('이름 없는 방');
    const where = [...(at.floor ? [uiText('바닥면')] : []), ...(at.wall ? [`${uiText('벽')} ${at.wall === 'full' ? uiText('천장까지') : at.h === null ? '?' : mm(at.h)}`] : []), ...(at.ceil ? [uiText('천장')] : [])];
    return h('details', { 'data-key': g.key, ...(open ? { open: true } : {}) },
      h('summary', { translate: 'no' }, `${name} \u00b7 ${g.rooms.length} \u00b7 ${where.join(' + ') || uiText('바르지 않음')}`),
      this.check('바닥면', at.floor, (floor) => put({ floor })),
      this.check('천장', at.ceil, (ceil) => put({ ceil })),
      this.field('벽', this.select((Object.keys(WALLS) as Put['wall'][]).map((k): [string, string] => [k, WALLS[k]]), at.wall, (v) => put({ wall: v as Put['wall'] }))),
      ...(at.wall === 'high' ? [this.field('벽에 바르는 높이(mm)', this.number(at.h, LIMITS.h, (v) => put({ h: v })))] : []),
      ...(at.wall ? [this.check('바깥에 닿는 벽만', at.out, (out) => put({ out }))] : []),
      ...(c.sills && at.wall ? [this.field('문턱의 높이(mm)', this.number(at.sill, LIMITS.sill, (sill) => put({ sill })))] : []));
  }
  /** 고른 방 하나: 천장 높이와 드레인의 수와 벽마다 다르게 */
  private roomOf(set: CoatQty, c: Coat | null, room: RoomIn): HTMLElement[] {
    const sides = { out: '바깥', in: '안', '?': '모름' } as const;
    const of = c ? set.wallSetOf(room, c.id) : null;
    const edges = room.faces.loops[0]!.edges;
    return [
      this.field('이 방만의 천장 높이(mm)', this.number(room.r.own ? room.r.tall : null, [1000, 30_000], (v) => this.done(() => set.plan.setTall(room.r, v)), set.cfg.plan.tall === null ? '' : mm(set.cfg.plan.tall))),
      this.field('어느 방으로 보는지', this.select([['', room.name || '이름 없는 방', !!room.name], ...set.groups().flatMap((g): [string, string, boolean][] => (g.key && (g.key !== room.key || room.as !== null) ? [[g.key, g.say, true]] : []))], room.as ?? '', (v) => this.done(() => set.setRoom(room, { as: v || null })))),
      this.field('드레인의 수', this.number(room.typed, LIMITS.drains, (v) => this.done(() => set.setRoom(room, { drains: v })), room.found.length ? String(room.found.length) : '', true)),
      this.check('이 방은 세지 않음', room.off, (off) => this.done(() => set.setRoom(room, { off }))),
      ...(room.r.walls.some((w) => w.opens.some((o) => o.kind !== 'unsure')) ? [h('p', { class: 'dim' }, '문과 창마다 높이를, 창이면 창대의 높이도 따로 넣을 수 있습니다.')] : []),
      ...room.r.walls.flatMap((w) => w.opens.filter((o) => o.kind !== 'unsure').map((o) => {
        const text = `${w.letter} ${o.mark || uiText(HOLES[o.kind])} ${mm(o.x1 - o.x0)}`;
        const had = set.cfg.plan.highs.find((x) => Math.hypot(x.x - o.hole.at.x, x.y - o.hole.at.y) * set.k <= 20);
        const cell = (key: 'h' | 'sill', label: string, [lo, now]: readonly [number, number | null]): HTMLInputElement => ((i) => (i.setAttribute('aria-label', uiFill(label, text)), i))(this.number(had?.[key] ?? null, [lo, 30_000], (v) => this.done(() => set.plan.setHigh(o, { [key]: v })), now === null ? '' : mm(now)));
        return h('div', { class: 'rq-row' }, h('button', { type: 'button', class: 'btn', translate: 'no', 'aria-label': uiFill('{0} 보기', text), onclick: () => this.go(o.hole.ends) }, text), cell('h', '{0}: 이것만의 높이(mm)', [100, o.z0 === null || o.z1 === null ? null : o.z1 - o.z0]), ...(o.kind === 'window' ? [cell('sill', '{0}: 이것만의 창대 높이(mm)', [0, o.z0])] : []));
      })),
      ...(c && of ? [
        h('p', { class: 'dim' }, '벽 하나만 다르게 바르려면 고르십시오.'),
        ...room.r.walls.map((w, i) => {
          const now = of(i);
          const side = [...new Set(edges.filter((e) => e.wall === i).map((e) => e.side))].map((s) => uiText(sides[s])).join(' + ');
          const text = `${w.letter} ${mm(w.w)} \u00b7 ${side}`;
          const take = (as: WallSet | null): void => this.done(() => set.setWall(room, i, c.id, as));
          const pick = this.select([['', '방과 같이'], ['off', '바르지 않음'], ['on', '바름'], ['h', '이 높이까지']], now === null ? '' : typeof now === 'number' ? 'h' : now, (v) => take(v === 'h' ? (set.putOf(c.id, room.key).h ?? 1800) : ((v || null) as WallSet | null)));
          pick.setAttribute('aria-label', uiFill('벽 {0}에 바르기', w.letter));
          const tall = typeof now === 'number' ? this.number(now, LIMITS.h, (v) => take(v ?? 'on')) : null;
          tall?.setAttribute('aria-label', uiFill('벽 {0}에 바르는 높이(mm)', w.letter));
          return h('div', { class: 'rq-row' }, h('button', { type: 'button', class: 'btn', translate: 'no', 'aria-label': uiFill('{0} 보기', text), onclick: () => this.go(w.line) }, text), pick, ...(tall ? [tall] : []));
        }),
      ] : []),
    ];
  }
  /** 문인지 창인지 모르는 자리를 정하고, 높이를 넣는다 */
  private openings(set: CoatQty): HTMLElement[] {
    const rows = this.sumOf(set)?.rows ?? [];
    const seen = new Set<Hole>();
    return rows.flatMap((r) => (r.got?.dark.holes ?? []).flatMap((hole): HTMLElement[] => {
      if (seen.has(hole)) return [];
      seen.add(hole);
      const text = `${r.room.label} ${hole.told?.mark || uiText(HOLES[hole.kind])} ${mm(hole.u1 - hole.u0)}`;
      const s = this.select([['', '모름'], ...(Object.keys(OWNS) as Own[]).map((k): [string, string] => [k, OWNS[k]])], hole.kind === 'unsure' ? '' : hole.kind, (v) => this.done(() => set.plan.settle(hole.at, (v || null) as Own | null)));
      s.setAttribute('aria-label', uiFill('{0}: 무엇인지', text));
      return [h('div', { class: 'rq-row' }, h('button', { type: 'button', class: 'btn', translate: 'no', 'aria-label': uiFill('{0} 보기', text), onclick: () => this.go(hole.ends) }, text), s)];
    })).slice(0, this.all ? undefined : PAGE);
  }

  private boxes(set: CoatQty): void {
    const { cfg, plan } = set;
    const open = new Map([...this.forms.querySelectorAll<HTMLDetailsElement>(':scope>details')].map((d) => [d.dataset.box!, d.open]));
    const shown = new Set([...this.forms.querySelectorAll<HTMLDetailsElement>('details[data-key]')].filter((d) => d.open).map((d) => d.dataset.key!));
    const box = (key: string, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', 'data-box': key, ...((open.get(key) ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const coat = cfg.coats.find((c) => c.id === this.sel) ?? null;
    const toPlan = (to: Partial<ElevCfg>): void => this.done(() => plan.set(to));
    const high = (key: 'tall' | 'door' | 'window' | 'sill' | 'open', label: string, lo = 100): HTMLElement => this.field(label, this.number(cfg.plan[key], [lo, 30_000], (v) => toPlan({ [key]: v })));
    const layers = (plan.walls?.layers ?? []).slice(0, this.all ? Infinity : 2 * PAGE).map((l) => {
      const c = h('input', { type: 'checkbox' }) as HTMLInputElement;
      c.checked = l.wall;
      c.addEventListener('change', () => toPlan({ walls: plan.walls!.layers.filter((o) => (o.key === l.key ? c.checked : o.wall)).map((o) => o.key) }));
      return h('div', { class: 'rq-line' }, h('label', {}, c, own(set.st.layers.get(l.key)?.name ?? set.st.doc.layers.get(l.key)?.name ?? l.key)));
    });
    const room = this.roomIn(set);
    const groups = set.groups();
    const holes = this.openings(set);
    this.forms.replaceChildren(
      box('add', !cfg.coats.length, '바르는 것 더하기',
        h('div', { class: 'rq-row' }, ...KINDS.map(([name, to]) => this.button(name, () => this.done(() => void (this.sel = set.add(uiText(name), to).id)))), this.button('그 밖의 것', () => this.done(() => void (this.sel = set.add('').id)))),
        h('p', { class: 'dim' }, '두께와 드는 양과 버리는 몫은 비어 있습니다. 쓰는 제품의 값을 넣으십시오.')),
      ...(coat ? [
        box('coat', true, '바르는 것의 값', ...this.coatOf(set, coat)),
        box('where', true, '어디에 바르는지', h('p', { class: 'dim' }, '이름의 말이 같은 방을 한 번에 정합니다. 「화장실 1」과 「화장실 2」는 화장실입니다.'), ...groups.slice(0, this.all ? Infinity : 2 * PAGE).map((g) => this.groupOf(set, coat, g, shown.has(g.key))), ...(!this.all && groups.length > 2 * PAGE ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : [])),
      ] : []),
      box('high', plan.cfg.tall === null, '높이', h('p', { class: 'dim' }, '모든 방에 함께 쓰는 높이입니다. 부호가 있는 문과 창은 창호표의 높이가 먼저입니다.'), high('tall', '천장 높이(mm)', 1000), high('door', '문 높이(mm)'), high('window', '창 높이(mm)'), high('sill', '창대 높이(mm)', 0), high('open', '트인 데의 높이(mm)'), ...holes),
      box('room', false, '방 하나',
        this.field('방', this.select([['', '고르십시오'], ...set.rooms.map((r): [string, string, boolean] => [String(r.r.no), `${r.r.no} ${r.name}`.trim(), true])], String(room?.r.no ?? ''), (v) => ((r) => (r ? this.pick(r) : ((this.at = null), this.render())))(set.rooms.find((x) => String(x.r.no) === v)))),
        ...(room ? this.roomOf(set, coat, room) : [])),
      box('plan', !set.rooms.length || !set.mm, '평면에서 읽을 것',
        ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[4, 5, 6, 1, 2].map((u): [string, string, boolean] => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr, true])], String(cfg.plan.mm), (v) => toPlan({ mm: Number(v) })))]),
        h('p', { class: 'dim' }, '벽을 그린 도면층'), ...layers),
    );
  }

  private save(set: CoatQty, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    const sheet = set.csv(uiText);
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_방수단열미장.csv', stem));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i < 2 || i === 14 ? 24 : 14)), uiText('방수 · 단열 · 미장 물량표'), { cols: new Set([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), places: 3 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_방수단열미장.xlsx', stem)));
  }

  /** 방을 고르면 그 방이 판에 가리지 않게 보인다 */
  private pick(room: RoomIn): void {
    this.at = { ...room.r.at };
    this.render();
    this.go(room.r.ring);
  }
  /** 도면의 자리들로 */
  private go(pts: readonly Vec2[]): void {
    const { set } = this;
    if (!set || !pts.length) return;
    const r = 1000 / set.k;
    const b = pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }

  // --- 그림 ------------------------------------------------------------------------------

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
    const sum = this.sumOf(set);
    const frame = set.plan.walls?.read?.frame;
    if (!sum || !frame) return;
    const [red, halo] = dark ? ['#ff7a6b', 'rgba(0,0,0,.75)'] : ['#c0321f', 'rgba(255,255,255,.85)'];
    const tone = COLORS[set.cfg.coats.indexOf(sum.coat) % COLORS.length]![dark ? 0 : 1];
    const path = (pts: readonly Vec2[], shut: boolean): void => {
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(W(p.x, p.y)));
      if (shut) g.closePath();
    };
    const back = (p: Vec2): Vec2 => toDrawing(frame, p);
    const at = this.roomIn(set);
    const labels: { text: string; p: Vec2; wide: number }[] = [];
    g.save();
    [g.lineJoin, g.lineCap, g.textAlign, g.textBaseline] = ['round', 'butt', 'center', 'middle'];
    for (const { room, got } of sum.rows) {
      const dim = at !== null && at !== room;
      if (!got || got.floor + got.ceil > 0) {
        g.globalAlpha = dim ? 0.1 : 0.26;
        g.fillStyle = got ? tone : red!;
        g.beginPath();
        for (const l of [room.r.ring, ...room.r.inner]) path(l, true);
        g.fill('evenodd');
      }
      if (!got) continue;
      g.globalAlpha = dim ? 0.35 : 1;
      [g.strokeStyle, g.lineWidth] = [tone, 5];
      g.beginPath();
      for (const { edge } of got.highs) path([back(edge.a), back(edge.b)], false);
      g.stroke();
      // 더하지 못한 벽과, 높이를 모르는 문과 창
      [g.strokeStyle, g.lineWidth] = [red!, 3];
      g.setLineDash([6, 5]);
      g.beginPath();
      for (const i of got.unsure.walls) path(room.r.walls[i]?.line ?? [], false);
      for (const x of got.dark.holes) path(x.ends, false);
      g.stroke();
      g.setLineDash([]);
      // 벽마다 가장 긴 토막의 가운데에 높이
      const best = new Map<string, Got['highs'][number]>();
      got.highs.forEach((x, i) => ((key) => ((had) => (!had || far(x.edge.a, x.edge.b) > far(had.edge.a, had.edge.b)) && best.set(key, x))(best.get(key)))(x.edge.wall < 0 ? `i${i}` : `${x.edge.wall}|${x.h}`));
      // 벽을 사이에 둔 두 방의 글이 겹치지 않게 방 안쪽으로 비켜 적는다: 방은 토막의 왼쪽이다
      if (!dim)
        for (const { edge, h: tall } of best.values()) {
          if (edge.wall < 0) continue;
          const [m, c, e] = [mid(edge.a, edge.b), W(back(edge.a).x, back(edge.a).y), W(back(edge.b).x, back(edge.b).y)];
          const [q, r] = [back(m), back({ x: m.x - (edge.b.y - edge.a.y), y: m.y + (edge.b.x - edge.a.x) })].map((v) => W(v.x, v.y)) as [Vec2, Vec2];
          const l = far(q, r) || 1;
          const [u, v] = [(r.x - q.x) / l, (r.y - q.y) / l];
          labels.push({ text: mm(tall), p: { x: q.x + u * (12 + 10 * Math.abs(u)), y: q.y + v * (12 + 10 * Math.abs(u)) }, wide: far(c, e) });
        }
    }
    g.globalAlpha = 1;
    g.font = canvasUiFont(12);
    for (const { text, p: q, wide } of labels) {
      if (wide < 34) continue;
      [g.strokeStyle, g.lineWidth, g.fillStyle] = [halo!, 4, dark ? '#e6f0ff' : '#0d2f66'];
      g.strokeText(text, q.x, q.y);
      g.fillText(text, q.x, q.y);
    }
    g.restore();
  }
}
/** 어두운 바탕과 밝은 바탕에서 */
const COLORS: readonly (readonly [string, string])[] = [['#5aaaff', '#1959c8'], ['#57d68d', '#11703a'], ['#ff9f43', '#a34700'], ['#c9b6ff', '#5b3fb0'], ['#ffd166', '#7a5a00'], ['#ff9ad1', '#a3206c']];
const HOW = [
  '벽은 방의 둘레를 따라간 길이에 바르는 높이를 곱합니다. 벽에서 나온 기둥의 옆면과 방 안에 선 기둥의 둘레도 들고, 굽은 벽은 호의 길이로 잽니다.',
  '문과 창과 트인 데는 바르는 높이에 걸친 만큼만 뺍니다. 창대보다 낮게 바르면 창은 빼지 않고, 천장까지 바르면 문보다 높은 데의 벽이 듭니다. 문턱을 타고 오르게 하면 문의 폭에 문턱의 높이만큼 더합니다.',
  '구석은 바닥과 벽, 벽과 벽, 천장과 벽이 만나는 데입니다. 두 면을 모두 바르는 만큼의 길이이고, 10°까지 꺾인 데는 구석으로 보지 않습니다. 덧바르는 것은 그 길이에 온 폭을 곱하고, 드레인마다 네모 하나를 더합니다.',
  '시키는 양은 (바르는 넓이 × 켜의 수 + 덧바르는 넓이)에 버리는 몫을 더하고, 한 켜가 1 m²에 드는 양이나 두께를 곱한 것입니다. 0.01까지 올립니다.',
  '문과 창의 안쪽 면은 좌우의 두 면과, 바르는 높이 안에 든 윗면과 아랫면입니다. 문간의 바닥은 이것을 켰을 때만 듭니다.',
  '「바깥에 닿는 벽만」은 벽의 뒤가 건물의 바깥인 데만 더합니다. 뒤가 다른 방이면 더하지 않고, 샤프트나 발코니면 모르는 벽으로 말합니다.',
  '높이를 모르는 문과 창, 바깥에 닿는지 모르는 벽, 드레인의 수를 모르는 방, 방으로 읽지 못한 이름이 남아 있으면 「≥」로 적습니다.',
  '새지 않는지, 두께와 높이가 어느 기준에 맞는지는 말하지 않습니다.',
];
