/**
 * 천장 나누기의 판과 화면의 그림(CEILLAYOUT — 830차). 셈은 ceil.ts와 edit/ceil · edit/tile. 판의 꼴은 방수 · 단열 · 미장 물량(coat-ui.ts)과 같다
 *  - 천장재를 더하고 판의 크기와 놓는 법을 넣은 뒤, 이름의 말이 같은 방들마다 어느 천장재인지 고른다. 방 하나만 다르게도 된다
 *  - 줄눈은 점선으로 보인다. 좁은 조각은 붉게 칠하고, 기구가 칸에서 비켰으면 제자리까지 화살표를 긋는다
 *  - 도면은 「도면에 그리기」와 「표 넣기」를 누를 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import type { Bars } from '../edit/ceil/bars';
import { type Along, type Kind, LIMITS, type RoomSet } from '../edit/ceil/mark';
import type { ElevCfg } from '../edit/elev/mark';
import { toCsv } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import { outOf } from '../edit/tile/lay';
import type { Start } from '../edit/tile/lay';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { BAR_LACKS, type BarSum, type Ceils, type Done, type FixKind, type KindSum, LACKS, NO_BARS, type Put, type RoomGroup, type RoomIn, ceilsOf } from './ceil';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { RUN_STYLE, onTop } from './runqty-ui';
import { mmText, sizeOf } from './tile';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const PAGE = 12;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const panels = new WeakMap<App, CeilPanel>();
const ALONGS: Record<Along, string> = { long: '판의 가로가 방의 긴 쪽', short: '판의 가로가 방의 짧은 쪽', plan: '판의 가로가 평면의 가로', cross: '판의 가로가 평면의 세로' };
const STARTS: Record<'sx' | 'sy', Partial<Record<Start, string>>> = {
  sx: { tile: '판의 가운데를 방의 가운데에', joint: '줄을 방의 가운데에', lo: '왼쪽 벽에서 온 장으로', hi: '오른쪽 벽에서 온 장으로' },
  sy: { tile: '판의 가운데를 방의 가운데에', joint: '줄을 방의 가운데에', lo: '아래 벽에서 온 장으로', hi: '위 벽에서 온 장으로' },
};
const POINT = '찍은 점에서';
const CHOOSE = '고르십시오';

/** CEILLAYOUT: arg는 판의 단추가 준다 — DRAW 도면에 그리기, T 표 넣기, S 넣은 것 맞추기, POINT 고른 방의 시작점 찍기 */
export async function ceilLayout(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new CeilPanel(app);
  panels.set(app, panel);
  const act = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && !act) await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  const live = (): boolean => app.active === st && !ctx.signal?.aborted;
  if (!live()) return;
  const set = await ceilsOf(app, st);
  if (!live()) return;
  if (!act) return panel.show(set);
  // 점을 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(act !== 'DRAW' && act !== 'S');
  try {
    if (act === 'T') await panel.table(ctx, set);
    else if (act === 'DRAW') await panel.draw(ctx, set);
    else if (act === 'S') await panel.refit(ctx, set);
    else if (act === 'POINT') await panel.start(ctx, set, live);
  } finally {
    panel.asking(false);
  }
}

class CeilPanel {
  private el: HTMLElement | null = null;
  private set: Ceils | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '천장재와 방의 줄' });
  private readonly forms = h('div', {});
  private readonly acts = h('div', { class: 'rq-acts' });
  /** 고른 천장재와, 고른 방의 안쪽 점 */
  private sel = '';
  private at: Vec2 | null = null;
  private all = false;
  /** 넣은 그림과 표가 지금과 다른지 */
  private old = { lines: false, table: false };

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '천장 나누기' }, h('div', { class: 'rq-head' }, h('h2', {}, '천장 나누기'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.forms), this.acts);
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
  show(set: Ceils): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.sel, this.at, this.all, this.old] = [set.cfg.kinds[0]?.id ?? '', null, false, { lines: false, table: false }];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.ceils = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.ceils = null;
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

  async table(ctx: CommandContext, set: Ceils): Promise<void> {
    if (!set.ready) return ctx.print('천장재를 정한 방이 없습니다.', 'err');
    if ((await set.insertTable(ctx)) && this.set === set) {
      this.render();
      this.tell(uiText('표를 넣었습니다. 평면이나 값을 고친 뒤 「넣은 것 맞추기」를 누르면 지금 값으로 바꿉니다.'));
    }
  }
  private outcome({ kept }: Ceils, first: string): string {
    return [first, ...(kept.gone ? [uiFill('나누지 않게 된 방의 그림 {0}개를 뺐습니다.', String(kept.gone))] : []), ...(kept.hand ? [uiFill('사람이 고친 그림 {0}개는 그대로 두었습니다.', String(kept.hand))] : []), ...(kept.locked ? [uiFill('잠긴 도면층의 그림 {0}개는 두었습니다.', String(kept.locked))] : [])].join(' ');
  }
  async draw(ctx: CommandContext, set: Ceils): Promise<void> {
    if (!set.done.length) return ctx.print('나눈 방이 없습니다. 천장재의 값을 넣고 방의 이름마다 천장재를 고르십시오.', 'err');
    const n = await set.draw(ctx);
    const text = this.outcome(set, n ? uiFill('방 {0}곳에 줄눈을 그었습니다. 평면이나 값을 고친 뒤 「넣은 것 맞추기」를 누르면 지금 값으로 바꿉니다.', String(n)) : uiText('바꿀 것이 없습니다.'));
    if (this.set !== set) return ctx.print(text);
    this.render();
    this.tell(text, set.kept.hand + set.kept.locked > 0);
  }
  async refit(ctx: CommandContext, set: Ceils): Promise<void> {
    const n = await set.refit(ctx);
    if (this.set !== set) return;
    this.render();
    this.tell(this.outcome(set, uiText(n + set.kept.gone ? '넣은 것을 지금 값에 맞췄습니다.' : '바꿀 것이 없습니다.')), set.kept.hand + set.kept.locked > 0);
  }
  async start(ctx: CommandContext, set: Ceils, live: () => boolean): Promise<void> {
    const room = this.roomIn(set);
    if (!room?.kind) return ctx.print('먼저 시작점을 찍을 방을 고르십시오.', 'err');
    const got = await ctx.getPoint('판의 왼쪽 아래 귀가 올 점 지정:');
    if (!('point' in got) || !live()) return;
    set.startAt(room, got.point);
    this.render();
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
      if (!text) return take(null);
      const v = parseDecimal(text);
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
  /** 바꾸고 다시 적는다. 앞의 알림은 옛것이다 */
  private done(change: () => void): void {
    change();
    this.result.hidden = true;
    this.render();
  }
  /** 벽을 읽는 값은 도면을 다시 읽는다 */
  private async replan(set: Ceils, to: Partial<ElevCfg>): Promise<void> {
    await set.replan(() => set.plan.set(to));
    if (this.set !== set) return;
    this.result.hidden = true;
    this.render();
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    const at = document.activeElement;
    const nameOf = (x: Element): string | null | undefined => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    const home = at?.closest<HTMLElement>('details[data-box]')?.dataset.box;
    if (!set.cfg.kinds.some((c) => c.id === this.sel)) this.sel = set.cfg.kinds[0]?.id ?? '';
    this.notes(set);
    this.rows(set);
    this.boxes(set);
    const run = (act: string) => (): void => void this.app.run('CEILLAYOUT', act);
    const draw = this.button('도면에 그리기', run('DRAW'), true);
    const fit = this.button('넣은 것 맞추기', run('S'), true);
    const put = this.button('표 넣기', run('T'));
    const csv = this.button('CSV로 저장', () => this.save(set, 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, 'xlsx'));
    draw.disabled = !set.done.length;
    put.disabled = csv.disabled = xlsx.disabled = !set.ready;
    draw.hidden = put.hidden = this.app.viewOnly;
    fit.hidden = this.app.viewOnly || !(this.old.lines || this.old.table);
    this.acts.replaceChildren(draw, fit, put, csv, xlsx);
    // 누른 단추가 없어졌으면(옮겨서 권할 것이 없어짐) 그 칸의 머리로, 칸도 없으면 닫기로: 초점이 판 밖으로 떨어지면 Esc가 듣지 않는다
    if (name) ([...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name) ?? this.el.querySelector<HTMLElement>(home ? `details[data-box="${home}"]>summary` : '.rq-head button') ?? this.el.querySelector<HTMLElement>('.rq-head button'))?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
    const lines = set.nexts().some((x) => x.late);
    void set.tableLate().then((table) => {
      if (this.set !== set || (lines === this.old.lines && table === this.old.table)) return;
      this.old = { lines, table };
      this.render();
    });
  }
  private sumOf = (set: Ceils): KindSum | null => set.sums.find((s) => s.kind.id === this.sel) ?? null;
  private roomIn = (set: Ceils): RoomIn | null => (this.at ? (set.rooms.find((r) => Math.hypot(r.r.at.x - this.at!.x, r.r.at.y - this.at!.y) * set.k < 300) ?? null) : null);

  private notes(set: Ceils): void {
    const p = (text: string, cls = '', ...more: Node[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    let more = false;
    const spots = (say: string, list: readonly { text: string; go: () => void }[], cls = 'bad'): HTMLElement[] => {
      if (!list.length) return [];
      if (list.length > PAGE) more = true;
      return [p(`${say} ${list.length}`, cls, document.createTextNode(' '), ...list.slice(0, this.all ? Infinity : PAGE).map((x) => h('button', { type: 'button', translate: 'no', 'aria-label': `${say} ${x.text}`, onclick: x.go }, x.text)))];
    };
    const sum = this.sumOf(set);
    const list = sum?.rooms.flatMap((r) => r.done ?? []) ?? [];
    const toRoom = (r: RoomIn) => (): void => this.pick(r);
    const lacks = [...new Set((sum?.rooms ?? []).flatMap((r) => r.lacks))];
    const name = sum ? set.nameOf(sum.kind, uiText) : '';
    const puts = list.flatMap((d) => d.puts.map((x) => ({ d, x })));
    const fixes = (of: (x: Put) => boolean, tail: (x: Put) => string): { text: string; go: () => void }[] => puts.filter(({ x }) => of(x)).map(({ d, x }) => ({ text: `${d.room.label} ${tail(x)}`, go: () => (this.pick(d.room), this.go([x.at])) }));
    const shift = ({ name: n, go }: Put): string => `${n} (${far2(go!)})`;
    const thin = list.flatMap((d) => ((l) => (l?.length ? [{ text: `${d.room.label} ${mmText(l.reduce((m, s) => Math.min(m, s.piece.thin), Infinity))}`, go: toRoom(d.room) }] : []))(set.thin(d)));
    const gap = (sum?.rooms ?? []).reduce((n, r) => n + r.room.mold.gap, 0);
    const shut = this.said.querySelector('details');
    this.said.replaceChildren(
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「평면에서 읽을 것」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(this.old.lines ? [p(uiText('넣은 줄눈이 지금의 평면이나 값과 다릅니다.'), 'bad')] : []),
      ...(this.old.table ? [p(uiText('넣은 표가 지금의 평면이나 값과 다릅니다.'), 'bad')] : []),
      ...(set.rooms.length ? [p(uiFill('평면에서 방 {0}곳을 읽었습니다.', String(set.rooms.length)))] : [p(uiText('닫힌 방을 찾지 못했습니다. 「평면에서 읽을 것」에서 벽을 그린 도면층을 고르십시오.'), 'bad')]),
      ...(set.cfg.kinds.length || !set.rooms.length ? [] : [p(uiText('천장재를 더하십시오.'))]),
      ...(sum && !sum.rooms.length ? [p(uiFill('{0}: 「어느 방에」에서 방의 이름마다 천장재를 고르십시오.', name), 'bad')] : []),
      ...(lacks.length ? [p(uiFill('{0}: 나누려면 넣으십시오: {1}', name, lacks.map((l) => uiText(LACKS[l])).join(', ')), 'bad')] : []),
      ...(list.length ? [p(uiFill('{0}: 온 장 {1} + 자른 장 {2}. 드는 장수 {3}.', name, String(sum!.full), String(sum!.cut), `${sum!.least ? '≥ ' : ''}${sum!.need}`))] : []),
      ...(list.length && sum!.order === null ? [p(uiFill('{0}: 버리는 몫을 넣어야 시킬 장수를 냅니다.', name), 'bad')] : []),
      ...(list.length && sum!.kind.least === null ? [p(uiFill('{0}: 가장 좁은 데가 {1} mm입니다. 가장 좁아도 되는 조각을 넣으면 좁은 조각의 자리를 말합니다.', name, mmText(list.flatMap((d) => d.got.spots).reduce((m, s) => Math.min(m, s.piece.thin), Math.min(sum!.kind.w!, sum!.kind.h!)))))] : []),
      ...spots(uiText('너무 좁은 조각이 있는 방과 가장 좁은 데(mm)'), thin),
      ...spots(uiText('틀에 걸린 기구와 옮길 거리(mm)'), fixes((x) => x.fit?.state === 'cut', shift)),
      ...spots(uiText('칸의 가운데에서 비킨 기구와 옮길 거리(mm)'), fixes((x) => x.fit?.state === 'off', shift), 'dim'),
      ...spots(uiText('제자리에 있어도 틀을 끊는 큰 기구와 끊는 줄'), fixes((x) => x.fit?.state === 'ok' && x.fit.cuts > 0, (x) => `${x.name} ${x.fit!.cuts}`), 'dim'),
      ...spots(uiText('크기나 놓인 쪽을 모르는 기구. 견주지 않았습니다. 「줄과 견줄 기구」에서 크기를 넣으십시오.'), fixes((x) => !x.fit, (x) => x.name)),
      ...(sum && sum.held && !sum.kind.less ? [p(uiFill('기구가 칸을 통째로 차지한 데가 {0}곳입니다. 거기에도 판을 세었습니다.', String(sum.held)), 'dim')] : []),
      ...spots(uiText('이름 없이 트인 데로 이어진 방. 넣지 않았습니다. 「방 하나」에서 어느 방으로 볼지 고르십시오.'), (sum?.loose ?? []).map((r) => ({ text: r.label, go: toRoom(r) }))),
      ...spots(uiText('방으로 읽지 못한 이름'), set.strays.map((s) => ({ text: s.name, go: () => this.go([s.at]) })), sum?.lost ? 'bad' : 'dim'),
      ...(gap > 0 ? [p(uiFill('방 안의 칸막이와 칸막이 사이는 위에 벽이 있는 것으로 보고 뺐습니다. 천장이 이어지면 {0} m²가 더 듭니다.', fixed(gap / 1e6, 2)), 'dim')] : []),
      ...(list.length && !sum!.bars ? [p(uiText(NO_BARS), 'dim')] : []),
      ...(sum?.bars ? this.barLines(sum, name, p) : []),
      ...(sum?.moldSticks ? [p(uiFill('{0}: 몰딩 {1} m, {2}가락. 시킬 가락 {3}.', name, fixed(sum.moldSticks.long / 1000, 2), String(sum.moldSticks.sticks), sum.moldSticks.order === null ? '?' : String(sum.moldSticks.order)))] : []),
      ...(more && !this.all ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '셈한 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }

  /** 틀의 길이와 가락, 행거 볼트의 수 */
  private barLines({ bars: b, least, rooms }: KindSum, name: string, p: (text: string, cls?: string) => HTMLElement): HTMLElement[] {
    if (!b || !rooms.some((r) => r.done)) return [];
    if (b.lacks.length) return [p(uiFill('{0}: 틀을 셈하려면 넣으십시오: {1}', name, b.lacks.map((l) => uiText(BAR_LACKS[l])).join(', ')), 'bad')];
    const ge = least ? '\u2265 ' : '';
    const line = (what: string, x: BarSum): HTMLElement => p(uiFill('{0}: {1} {2} m, 토막 {3}, 가락 {4}, 시킬 가락 {5}.', name, uiText(what), ge + fixed(x.long / 1000, 2), ge + String(x.n), x.sticks === null ? '?' : ge + String(x.sticks), x.order === null ? '?' : ge + String(x.order)), x.order === null ? 'bad' : '');
    return [
      line('매다는 틀', b.main), line(b.tie ? '잇는 틀(매다는 틀 사이)' : '잇는 틀', b.sub), ...(b.tie ? [line('잇는 틀(잇는 틀 사이)', b.tie)] : []),
      p(uiFill('{0}: 행거 볼트 {1}개.', name, ge + String(b.bolts))),
      ...([b.main, b.sub].some((x) => x.sticks === null) ? [p(uiFill('{0}: 한 가락의 길이를 넣어야 가락 수를 셉니다.', name), 'bad')] : [b.main, b.sub].some((x) => x.order === null) ? [p(uiFill('{0}: 틀의 버리는 몫을 넣어야 시킬 가락 수를 냅니다.', name), 'bad')] : []),
    ];
  }

  private rows(set: Ceils): void {
    const head = (...cols: string[]): HTMLElement => h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, uiText(c))));
    const ge = (on: boolean): string => (on ? '≥\u00a0' : '');
    const cells = (l: readonly string[]): HTMLElement[] => l.map((c) => h('td', {}, c));
    const kinds = set.sums.map((s) => h('tr', s.kind.id === this.sel ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(s.kind.id === this.sel), onclick: () => ((this.sel = s.kind.id), this.render()) }, set.nameOf(s.kind, uiText))), ...cells(s.rooms.some((r) => r.done) ? [ge(s.least) + String(s.full), ge(s.least) + String(s.cut), s.order === null ? '?' : ge(s.least) + String(s.order), s.kind.mold ? (s.moldOrder === null ? '?' : ge(s.lost + s.loose.length > 0) + fixed(s.moldOrder, 1)) : ''] : ['', '', '', ''])));
    const at = this.roomIn(set);
    const list = this.sumOf(set)?.rooms ?? [];
    const rooms = list.slice(0, this.all ? Infinity : 2 * PAGE).map(({ room, done }) => h('tr', room === at ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(room === at), onclick: () => (room === at ? ((this.at = null), this.render()) : this.pick(room)) }, room.label)), ...cells(done ? [fixed(done.got.area / 1e6, 2), String(done.got.full), String(done.got.cut), done.puts.length ? `${done.puts.filter((x) => x.fit?.state !== 'ok').length}/${done.puts.length}` : ''] : ['?', '?', '?', ''])));
    this.body.hidden = !kinds.length;
    this.body.replaceChildren(
      ...(kinds.length ? [h('table', { translate: 'no' }, h('thead', {}, head('천장재', '온 판', '자른 판', '시킬 판', '시킬 몰딩(m)')), h('tbody', {}, ...kinds))] : []),
      ...(rooms.length ? [h('table', { translate: 'no' }, h('thead', {}, head('방', '넓이(m²)', '온 판', '자른 판', '맞지 않는 기구')), h('tbody', {}, ...rooms))] : []),
    );
  }

  /** 시작하는 데를 고르는 칸. 비었으면 고르라고 한다 */
  private starts(k: 'sx' | 'sy', now: Start | null, take: (v: Start | null) => void, first: string): HTMLSelectElement {
    return this.select([['', first], ...(Object.entries(STARTS[k]) as [Start, string][]).map(([v, t]): [string, string] => [v, t]), ...(now === 'point' ? [['point', POINT] as [string, string]] : [])], now ?? '', (v) => take((v || null) as Start | null));
  }
  private along(now: Along | null, take: (v: Along | null) => void, first: string): HTMLSelectElement {
    return this.select([['', first], ...(Object.entries(ALONGS) as [Along, string][]).map(([v, t]): [string, string] => [v, t])], now ?? '', (v) => take((v || null) as Along | null));
  }
  /** 천장재 하나에 넣는 값 */
  private kindOf(set: Ceils, c: Kind): HTMLElement[] {
    const put = (to: Partial<Kind>): void => this.done(() => set.edit(c.id, to));
    const num = (k: 'w' | 'h' | 'g' | 'least' | 'waste' | 'kerf' | 'spare' | 'stick', label: string, range: readonly [number, number]): HTMLElement => this.field(label, this.number(c[k], range, (v) => put({ [k]: v })));
    const again = set.sums.find((s) => s.kind === c)?.again ?? null;
    return [
      this.field('이름', this.input(c.name, (v) => put({ name: v.slice(0, 80) }), set.nameOf(c, uiText), 'text')),
      num('w', '판의 가로(mm)', LIMITS.side), num('h', '판의 세로(mm)', LIMITS.side), num('g', '줄눈의 폭(mm)', LIMITS.g),
      h('p', { class: 'dim' }, 'T바에 얹는 판은 틀의 줄에서 줄까지(600 따위)를 넣고 줄눈을 0으로 두십시오. 맞대어 붙이는 판도 줄눈이 0입니다.'),
      this.field('놓는 쪽', this.along(c.along, (along) => put({ along }), CHOOSE)),
      this.field('좌우로 시작하는 데', this.starts('sx', c.sx, (sx) => put({ sx }), CHOOSE)), this.field('위아래로 시작하는 데', this.starts('sy', c.sy, (sy) => put({ sy }), CHOOSE)),
      this.check('줄마다 반씩 엇갈리게', c.bond === 'half', (on) => put({ bond: on ? 'half' : 'stack' })),
      num('least', '가장 좁아도 되는 조각(mm)', LIMITS.least), num('waste', '판의 버리는 몫(%)', LIMITS.waste),
      this.check('자르고 남은 조각을 다시 씀', c.reuse, (reuse) => put({ reuse })),
      ...(c.reuse ? [num('kerf', '톱날의 폭(mm)', LIMITS.kerf), this.check('조각을 90° 돌려 써도 됨', c.turn, (turn) => put({ turn })), h('p', again ? { class: 'dim' } : { class: 'bad' }, own(again ? uiFill('조각을 다시 쓰면 {0}장', String(again.n)) : uiText('톱날의 폭을 넣어야 다시 쓰는 장수를 셉니다.')))] : []),
      this.check('기구가 칸을 통째로 차지한 데의 판은 뺌', c.less, (less) => put({ less })),
      this.check('벽과 기둥을 두르는 몰딩을 셈함', c.mold, (mold) => put({ mold })),
      ...(c.mold ? [this.check('트인 데를 지나는 것도', c.gates, (gates) => put({ gates })), num('spare', '몰딩의 버리는 몫(%)', LIMITS.waste), num('stick', '몰딩 한 가락의 길이(mm)', LIMITS.stick)] : []),
      ...this.barsOf(c, put),
      ...(c.stick !== null || c.bars.how !== 'none' ? [this.check('틀과 몰딩의 자르고 남은 것을 다시 씀', c.again, (again) => put({ again }))] : []),
      h('div', { class: 'rq-row' }, this.button('이 천장재 지우기', () => this.done(() => set.drop(c.id)))),
    ];
  }
  /** 틀과 행거 볼트에 넣는 값(831차) */
  private barsOf(c: Kind, put: (to: Partial<Kind>) => void): HTMLElement[] {
    const { bars: b } = c;
    const set = (to: Partial<Bars>): void => put({ bars: { ...b, ...to } });
    const num = (k: 'main' | 'edge' | 'stick' | 'sub' | 'subEdge' | 'subStick' | 'bolt' | 'boltEdge' | 'spare', label: string, range: readonly [number, number]): HTMLElement => this.field(label, this.number(b[k], range, (v) => set({ [k]: v })));
    return [
      this.field('틀과 행거 볼트', this.select([['none', '셈하지 않음'], ['joint', '줄눈을 따라 놓음(T바)'], ['rows', '벽에서 간격마다 놓음(M바)']], b.how, (v) => set({ how: v as Bars['how'] }))),
      ...(b.how === 'none' ? [] : [
        this.field('매다는 틀의 방향', this.select([['', '판의 가로를 따라'], ['y', '판의 세로를 따라']], b.cross ? 'y' : '', (v) => set({ cross: !!v }))),
        num('main', '매다는 틀의 간격(mm)', LIMITS.gap), num('edge', '벽에서 첫 매다는 틀까지(mm)', LIMITS.edge), num('stick', '매다는 틀 한 가락의 길이(mm)', LIMITS.stick),
        ...(b.how === 'rows' ? [num('sub', '잇는 틀의 간격(mm)', LIMITS.gap), num('subEdge', '벽에서 첫 잇는 틀까지(mm)', LIMITS.edge), num('subStick', '잇는 틀 한 가락의 길이(mm)', LIMITS.stick)] : []),
        num('bolt', '행거 볼트의 간격(mm)', LIMITS.gap), num('boltEdge', '틀의 끝에서 첫 볼트까지(mm)', LIMITS.edge), num('spare', '틀의 버리는 몫(%)', LIMITS.waste),
      ]),
    ];
  }
  /** 이름의 말이 같은 방들의 천장재 */
  private groupOf(set: Ceils, g: RoomGroup): HTMLElement {
    const now = set.cfg.puts.find((p) => p.key === g.key)?.kind ?? '';
    const name = `${g.say || uiText('이름 없는 방')} \u00b7 ${g.rooms.length}`;
    const s = this.select([['', '천장재 없음'], ...set.cfg.kinds.map((k): [string, string, boolean] => [k.id, set.nameOf(k, uiText), true])], now, (v) => this.done(() => (set.setPut(g.key, v || null), v && (this.sel = v))));
    return h('label', { class: 'rq-field' }, own(name), s);
  }
  /** 줄과 견줄 기구의 종류 */
  private fixOf(set: Ceils, f: FixKind): HTMLElement[] {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = f.on;
    i.addEventListener('change', () => this.done(() => set.setFix(f.key, i.checked ? {} : null)));
    const say = `${f.name} \u00b7 ${f.n}${f.drawn ? ` \u00b7 ${sizeOf({ w: f.drawn[0], h: f.drawn[1] })}` : ''}`;
    const side = (k: 'l' | 's', label: string): HTMLInputElement => ((x) => (x.setAttribute('aria-label', uiFill(label, f.name)), x))(this.number(f.set?.[k] ?? null, LIMITS.fix, (v) => this.done(() => set.setFix(f.key, { [k]: v })), f.drawn ? mmText(f.drawn[k === 'l' ? 0 : 1]) : ''));
    return [h('div', { class: 'rq-line' }, h('label', {}, i, own(say))), ...(f.on ? [h('div', { class: 'rq-row' }, side('l', '{0}: 실제의 긴 변(mm)'), side('s', '{0}: 실제의 짧은 변(mm)'))] : [])];
  }
  /** 고른 방 하나 */
  private roomOf(set: Ceils, room: RoomIn): HTMLElement[] {
    const put = (to: Partial<RoomSet>): void => this.done(() => set.setRoom(room, to));
    const { own: o, kind } = room;
    const d = set.done.find((x) => x.room === room) ?? null;
    const thin = d && set.thin(d);
    const fix = thin?.length ? set.better(d!) : null;
    const best = d && set.settle(d);
    const meets = (d?.puts ?? []).filter((x) => x.fit && x.fit.state !== 'ok').slice(0, this.all ? Infinity : PAGE);
    return [
      this.field('어느 방으로 보는지', this.select([['', room.name || '이름 없는 방', !!room.name], ...set.groups().flatMap((g): [string, string, boolean][] => (g.key && (g.key !== room.key || o?.as) ? [[g.key, g.say, true]] : []))], o?.as ?? '', (v) => put({ as: v || null }))),
      this.check('이 방은 나누지 않음', !!o?.off, (off) => put({ off })),
      ...(kind ? [
        this.field('이 방만 놓는 쪽', this.along(o?.along ?? null, (along) => put({ along }), '천장재와 같이')),
        this.field('이 방만 좌우로 시작하는 데', this.starts('sx', o?.sx ?? null, (sx) => put({ sx, dx: 0 }), '천장재와 같이')),
        this.field('이 방만 위아래로 시작하는 데', this.starts('sy', o?.sy ?? null, (sy) => put({ sy, dy: 0 }), '천장재와 같이')),
        h('div', { class: 'rq-row' }, this.button('시작점 찍기', () => void this.app.run('CEILLAYOUT', 'POINT'))),
        this.field('오른쪽으로 옮기기(mm)', this.number(o?.dx || null, [-5000, 5000], (v) => put({ dx: v ?? 0 }), '0')),
        this.field('위로 옮기기(mm)', this.number(o?.dy || null, [-5000, 5000], (v) => put({ dy: v ?? 0 }), '0')),
      ] : []),
      ...(thin && kind!.least !== null ? [h('p', thin.length ? { class: 'bad' } : { class: 'dim' }, own(thin.length ? uiFill('{0} mm보다 좁은 조각이 {1}개 있습니다. 가장 좁은 데가 {2} mm입니다.', mmText(kind!.least), String(thin.length), mmText(thin.reduce((m, s) => Math.min(m, s.piece.thin), Infinity))) : uiFill('{0} mm보다 좁은 조각이 없습니다.', mmText(kind!.least))))] : []),
      ...(fix ? (fix.dx || fix.dy ? [h('div', { class: 'rq-row' }, own(uiFill(fix.left ? '시작을 오른쪽으로 {0}, 위로 {1} mm 옮기면 {2}개로 줄어듭니다.' : '시작을 오른쪽으로 {0}, 위로 {1} mm 옮기면 좁은 조각이 없어집니다.', way(fix.dx), way(fix.dy), String(fix.left))), this.button('그만큼 옮기기', () => this.done(() => set.shift(room, { x: fix.dx, y: fix.dy }))))] : [h('p', { class: 'dim' }, '시작을 옮겨서 줄이는 자리를 찾지 못했습니다. 판의 크기나 놓는 쪽을 바꿔 보십시오.')]) : []),
      ...(best ? [h('div', { class: 'rq-row' }, own(uiFill('줄을 오른쪽으로 {0}, 위로 {1} mm 옮기면 기구 {2}개 가운데 {3}개가 칸에 맞습니다.', way(best.x), way(best.y), String(best.of), String(best.n))), this.button('기구에 맞추기', () => this.done(() => set.shift(room, best))))] : []),
      ...(meets.length ? [h('p', { class: 'dim' }, '기구 하나를 누르면 그것이 제자리에 오도록 줄을 옮깁니다.'), h('div', { class: 'rq-row' }, ...meets.map((x) => ((b) => (b.setAttribute('aria-label', uiFill('{0}에 줄 맞추기', `${x.name} (${far2(x.go!)})`)), b.setAttribute('translate', 'no'), b))(this.button(`${x.name} (${far2(x.go!)})`, () => this.done(() => set.meet(d!, x))))))] : []),
    ];
  }

  private boxes(set: Ceils): void {
    const { cfg, plan } = set;
    const open = new Map([...this.forms.querySelectorAll<HTMLDetailsElement>(':scope>details')].map((d) => [d.dataset.box!, d.open]));
    const box = (key: string, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', 'data-box': key, ...((open.get(key) ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const kind = cfg.kinds.find((c) => c.id === this.sel) ?? null;
    const layers = (plan.walls?.layers ?? []).slice(0, this.all ? Infinity : 2 * PAGE).map((l) => {
      const c = h('input', { type: 'checkbox' }) as HTMLInputElement;
      c.checked = l.wall;
      c.addEventListener('change', () => void this.replan(set, { walls: plan.walls!.layers.filter((o) => (o.key === l.key ? c.checked : o.wall)).map((o) => o.key) }));
      return h('div', { class: 'rq-line' }, h('label', {}, c, own(set.st.layers.get(l.key)?.name ?? set.st.doc.layers.get(l.key)?.name ?? l.key)));
    });
    const room = this.roomIn(set);
    const groups = set.groups();
    const fixes = set.fixes;
    const shown = this.all ? fixes : fixes.slice(0, Math.max(2 * PAGE, fixes.filter((f) => f.on).length));
    const rest = (n: number): HTMLElement[] => (n > 0 ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []);
    this.forms.replaceChildren(
      box('add', !cfg.kinds.length, '천장재 더하기',
        h('div', { class: 'rq-row' }, ...['텍스', '석고보드'].map((name) => this.button(name, () => this.done(() => void (this.sel = set.add(uiText(name)).id)))), this.button('그 밖의 것', () => this.done(() => void (this.sel = set.add('').id)))),
        h('p', { class: 'dim' }, '크기와 놓는 법과 버리는 몫은 비어 있습니다. 쓰는 제품과 현장의 값을 넣으십시오.')),
      ...(kind ? [
        box('kind', true, '천장재의 값', ...this.kindOf(set, kind)),
        box('where', true, '어느 방에', h('p', { class: 'dim' }, '이름의 말이 같은 방을 한 번에 정합니다. 「화장실 1」과 「화장실 2」는 화장실입니다.'), ...groups.slice(0, this.all ? Infinity : 2 * PAGE).map((g) => this.groupOf(set, g)), ...rest(this.all ? 0 : groups.length - 2 * PAGE)),
      ] : []),
      box('fix', false, '줄과 견줄 기구',
        h('p', { class: 'dim' }, own(fixes.length ? uiText('등 · 디퓨저 · 점검구 · 감지기를 고르십시오. 뒤의 수는 놓인 수와 그림의 크기입니다. 실제의 크기가 그림과 다르면 넣으십시오.') : uiText('블록이 없습니다. 선으로 그린 기호는 「기호 세기」에서 두르면 여기에 나옵니다.'))),
        ...shown.flatMap((f) => this.fixOf(set, f)), ...rest(fixes.length - shown.length)),
      box('room', false, '방 하나',
        this.field('방', this.select([['', CHOOSE], ...set.rooms.map((r): [string, string, boolean] => [String(r.r.no), `${r.r.no} ${r.name}`.trim(), true])], String(room?.r.no ?? ''), (v) => ((r) => (r ? this.pick(r) : ((this.at = null), this.render())))(set.rooms.find((x) => String(x.r.no) === v)))),
        ...(room ? this.roomOf(set, room) : [])),
      box('plan', !set.rooms.length || !set.mm, '평면에서 읽을 것',
        ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[4, 5, 6, 1, 2].map((u): [string, string, boolean] => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr, true])], String(cfg.plan.mm), (v) => void this.replan(set, { mm: Number(v) })))]),
        this.check('그림에 조각의 치수도 적기', cfg.sizes, (sizes) => this.done(() => set.set({ sizes }))),
        h('p', { class: 'dim' }, '벽을 그린 도면층'), ...layers),
    );
  }

  private save(set: Ceils, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    const sheet = set.csv(uiText);
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_천장나누기.csv', stem));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i < 2 ? 24 : 16)), uiText('천장 나누기'), { cols: new Set([2, 3, 4, 5, 6, 7, 8]), places: 2 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_천장나누기.xlsx', stem)));
  }

  /** 방을 고르면 그 방이 판에 가리지 않게 보인다 */
  private pick(room: RoomIn): void {
    this.at = { ...room.r.at };
    this.render();
    this.go(room.r.ring);
  }
  private go(pts: readonly Vec2[]): void {
    const { set } = this;
    if (!set || !pts.length) return;
    const r = 1000 / set.k;
    const b = pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }

  // --- 그림 ------------------------------------------------------------------------------

  /** 한 번 셈한 줄은 다시 셈하지 않는다 */
  private readonly lines = new WeakMap<Done, [Vec2, Vec2][]>();
  private linesOf(set: Ceils, d: Done): [Vec2, Vec2][] {
    let l = this.lines.get(d);
    if (!l) this.lines.set(d, (l = set.lines(d).map(([a, b]): [Vec2, Vec2] => [set.at(d.side, a), set.at(d.side, b)])));
    return l;
  }
  private paint({ g, W, dark }: QuickPaint): void {
    const { set, app } = this;
    if (!set) return;
    if (this.el) this.el.hidden = app.active !== set.st || !!set.st.blockEdit;
    if (app.active !== set.st || set.st.space !== MODEL_SPACE || set.st.blockEdit) return;
    if (set.late && !app.busyCommand)
      queueMicrotask(() => {
        if (this.set !== set || !set.late || app.busyCommand) return;
        void set.fresh().then(() => {
          if (this.set !== set) return;
          // 도면이 바뀌었으면(명령 취소) 앞의 알림은 옛것이다
          this.result.hidden = true;
          this.render();
        });
      });
    const sum = this.sumOf(set);
    if (!sum) return;
    const [blue, red, green, amber, halo] = dark ? ['#5aaaff', '#ff7a6b', '#57d68d', '#ffb454', 'rgba(0,0,0,.75)'] : ['#1959c8', '#c0321f', '#11703a', '#a34700', 'rgba(255,255,255,.85)'];
    const at = this.roomIn(set);
    const to = (p: Vec2): Vec2 => W(p.x, p.y);
    const path = (pts: readonly Vec2[], shut = false): void => {
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(to(p)));
      if (shut) g.closePath();
    };
    g.save();
    [g.lineJoin, g.textAlign, g.textBaseline] = ['round', 'center', 'bottom'];
    for (const { room, done: d } of sum.rooms) {
      g.globalAlpha = at && at !== room ? 0.3 : 1;
      [g.strokeStyle, g.lineWidth] = [d ? blue! : red!, 2];
      g.beginPath();
      for (const l of [room.r.ring, ...room.r.inner]) path(l, true);
      g.stroke();
      if (!d) continue;
      const one = ((a, b) => Math.hypot(a.x - b.x, a.y - b.y) / 1000)(to(set.at(d.side, { x: 0, y: 0 })), to(set.at(d.side, { x: 1000, y: 0 })));
      // 칸이 화면에서 세 점보다 좁으면 줄을 긋지 않는다: 다 칠한 것처럼 보일 뿐이다
      if (Math.min(d.tile.w, d.tile.h) * one < 3) continue;
      [g.fillStyle, g.globalAlpha] = [red!, at && at !== room ? 0.12 : 0.4];
      for (const x of set.thin(d) ?? []) {
        if (!x.at) continue;
        g.beginPath();
        for (const l of x.piece.loops) path(l.map((p) => set.at(d.side, outOf(d.lay.bond, p))), true);
        g.fill('evenodd');
      }
      g.globalAlpha = at && at !== room ? 0.3 : 1;
      [g.strokeStyle, g.lineWidth] = [blue!, 1];
      g.setLineDash([5, 4]);
      g.beginPath();
      for (const l of this.linesOf(set, d)) path(l);
      g.stroke();
      g.setLineDash([]);
      // 매다는 틀은 굵은 줄, 잇는 틀은 가는 줄, 행거 볼트는 점
      if (d.bars) {
        const { main, sub, tie, bolts } = d.bars;
        for (const [l, w] of [[main, 3], [[...sub, ...tie], 1.2]] as const) {
          [g.strokeStyle, g.lineWidth] = [green!, w];
          g.beginPath();
          for (const b of l) path([set.at(d.side, b.x ? { x: b.a, y: b.v } : { x: b.v, y: b.a }), set.at(d.side, b.x ? { x: b.b, y: b.v } : { x: b.v, y: b.b })]);
          g.stroke();
        }
        g.fillStyle = amber!;
        for (const b of bolts) ((c) => (g.beginPath(), g.arc(c.x, c.y, 3.5, 0, 2 * Math.PI), g.fill()))(to(set.at(d.side, b)));
      }
      for (const x of d.puts) {
        const [c, state] = [to(x.at), x.fit?.state];
        const tone = state === 'ok' ? green! : state === 'off' ? amber! : red!;
        [g.strokeStyle, g.fillStyle, g.lineWidth] = [tone, tone, 2];
        if (x.f) {
          const { f } = x;
          const [k, s] = [Math.cos(f.turn), Math.sin(f.turn)];
          g.beginPath();
          path(([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([u, v]) => ((p, q) => set.at(d.side, { x: f.c.x + p * k - q * s, y: f.c.y + p * s + q * k }))((u * f.w) / 2, (v * f.h) / 2)), true);
          g.stroke();
        } else {
          g.beginPath();
          g.arc(c.x, c.y, 8, 0, 2 * Math.PI);
          g.stroke();
        }
        if (!x.to || state === 'ok') continue;
        const q = to(x.to);
        const long = Math.hypot(q.x - c.x, q.y - c.y);
        if (long >= 4) {
          const a = Math.atan2(q.y - c.y, q.x - c.x);
          const r = Math.min(8, long / 2);
          g.beginPath();
          (g.moveTo(c.x, c.y), g.lineTo(q.x, q.y));
          for (const t of [0.5, -0.5]) (g.moveTo(q.x, q.y), g.lineTo(q.x - r * Math.cos(a + t), q.y - r * Math.sin(a + t)));
          g.stroke();
        }
        if (d.tile.w * one < 48 || (at && at !== room)) continue;
        g.font = canvasUiFont(11);
        [g.strokeStyle, g.lineWidth] = [halo!, 4];
        const text = far2(x.go!);
        g.strokeText(text, c.x, c.y - 10);
        g.fillText(text, c.x, c.y - 10);
      }
    }
    g.restore();
  }
}
/** 옮길 거리의 글: 0.1까지, 쪽을 부호로 */
const way = (v: number): string => ((t) => (t === '0' ? t : `${v > 0 ? '+' : '\u2212'}${t}`))(mmText(Math.abs(v)));
const far2 = (p: Vec2): string => `${way(p.x)}, ${way(p.y)}`;
const HOW = [
  '방 안에 통째로 드는 칸이 온 장이고, 벽이나 기둥에 걸린 칸이 자른 장입니다. 한 칸에서 떨어진 두 조각은 한 장에서 잘라 낸 것으로 봅니다. 벽에서 2 mm까지 모자라거나 남는 것은 몰딩이 덮는 것으로 보고 자르지 않습니다.',
  '기구는 그 폭을 담는 가장 적은 칸의 가운데가 제자리입니다. 600 칸에서 폭이 600까지면 한 칸의 가운데, 1200이면 두 칸의 사이입니다. 1 mm까지 비킨 것은 맞은 것으로 봅니다.',
  '옮길 거리는 오른쪽(+)과 위(+)로 잰 것입니다. 돌아간 방에서는 그 방의 벽을 따라 잽니다. 기구를 그만큼 옮기거나, 줄을 반대로 그만큼 옮기면 맞습니다.',
  '틀은 기구의 속을 지나는 줄마다 한 줄이 끊깁니다. 끊긴 틀을 어떻게 보강할지는 말하지 않습니다.',
  '몰딩은 천장이 벽에 닿는 둘레와 방 안에 선 기둥의 둘레입니다. 문과 창 위에는 벽이 있는 것으로 보고, 굽은 벽은 호의 길이로 잽니다. 꺾인 데마다 자르고 남는 것은 버리는 몫에 넣으십시오.',
  '시킬 장수는 드는 장수에 버리는 몫을 더해 올린 것입니다. 방마다 따로 올리지 않고 천장재마다 한 번 올립니다.',
  '매다는 틀은 행거 볼트가 잡는 줄이고 잇는 틀은 거기에 가로질러 붙는 줄입니다. 왼쪽과 아래 벽에서 넣은 거리에 첫 줄을 놓고 간격마다 놓으며, 끝의 줄은 끝의 벽에서 그 거리에 놓습니다. 꺾인 방의 안쪽 벽에도 그 거리 안에 나란한 줄이 없으면 그 벽의 길이만큼 더 놓습니다. 비스듬하거나 굽은 벽과 기둥의 곁에는 더하지 않습니다.',
  '줄눈을 따라 놓으면 그 거리 안에서 벽에서 가장 먼 줄눈이 첫 줄입니다. 끝의 벽까지 그 거리보다 많이 남으면 한 줄을 더 놓습니다. 남은 줄눈이 모두 잇는 틀입니다. 잇는 틀은 만나는 데마다 끊어 하나씩 세고, 잘라 쓰는 것도 하나로 셉니다. 기구가 끊는 틀은 빼지 않습니다.',
  '가락 수는 토막마다 온 가락을 잇고 모자란 만큼 잘라 쓴 것입니다. 다시 쓰기를 켜면 남은 것에서 먼저 자릅니다. 잇는 데에 겹치는 길이는 넣지 않았으니 버리는 몫에 넣으십시오. 벽을 두르는 틀은 몰딩으로 세십시오.',
  '보와 단이 진 천장, 커튼 박스와 등 박스는 보지 않습니다. 매다는 힘, 내진, 불에 견디는지는 말하지 않습니다.',
];
