/**
 * 덮는 범위의 판과 화면의 그림(COVERAGE — 824차). 셈은 cover.ts와 edit/cover. 판의 꼴은 조도 계산(light-ui.ts)과 같다
 *  - 방마다 빠진 데와 가장 먼 점을 보인다. 덮인 데는 초록, 빠진 데는 붉게 칠하고, 줄을 누르면 그 방의 빠진 데마다의 넓이와 가장 먼 점까지의 길을 보인다
 *  - 덮는 거리가 비었거나 도면의 단위를 모르면 셈하지 않고 그렇게 말한다
 *  - 도면은 둘레나 표를 넣거나 맞출 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import type { Gap } from '../edit/cover/calc';
import { type How, type Job, RANGE } from '../edit/cover/mark';
import { toCsv } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { type Covers, FAULTS, type Fault, HOWS, LACKS, type Result, type RoomCover, STATES, coversOf, jobName } from './cover';
import { coverCells, coverCsv } from './coverfile';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { RUN_STYLE } from './runqty-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const PAGE = 12;
const panels = new WeakMap<App, CoverPanel>();
/** 0이 아닌데 0.00으로 적히는 넓이는 그렇게 말한다 */
const m2 = (v: number): string => (v > 0 && v < 0.005 ? '< 0.01' : fixed(v, 2));

/** COVERAGE: arg는 판의 단추가 준다 — PICK 방의 둘레 고르기, SYM 덮는 기호를 도면에서 고르기, G 빠진 데의 둘레 넣기, G0 넣은 둘레 지우기, T 표 넣기, S 넣은 것 맞추기 */
export async function coverage(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new CoverPanel(app);
  panels.set(app, panel);
  const act = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  await app.ensureScene(st, MODEL_SPACE);
  const live = (): boolean => app.active === st && !ctx.signal?.aborted;
  if (!live()) return;
  const set = await coversOf(app, st);
  if (!live()) return;
  if (!act) return panel.show(set);
  // 도면에서 고르는 동안에는 작은 화면에서 판을 접는다
  panel.asking(act === 'PICK' || act === 'SYM' || act === 'T');
  try {
    if (act === 'PICK' || act === 'SYM') {
      const list = await ctx.getSelection(act === 'PICK' ? '방의 둘레 선택(닫힌 도형이나 이어진 선, 안의 기둥도 함께):' : '덮는 기호 선택(블록이나 기호 세기에서 두른 기호):', { noPickfirst: true });
      if (list.length && live()) await (act === 'PICK' ? panel.picked(set, list) : panel.signed(set, list));
    } else if (act === 'G' || act === 'G0') panel.draw(ctx, set, act === 'G0');
    else if (act === 'T') await panel.table(ctx, set);
    else if (act === 'S') await panel.refit(ctx, set);
  } finally {
    panel.asking(false);
  }
}

class CoverPanel {
  private el: HTMLElement | null = null;
  private set: Covers | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly body = h('div', { class: 'rq-scroll' });
  private readonly detail = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly acts = h('div', { class: 'rq-acts' });
  /** 고른 방의 번호 */
  private sel = 0;
  private all = false;
  private old = false;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '덮는 범위' }, h('div', { class: 'rq-head' }, h('h2', {}, '덮는 범위'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.detail, this.forms), this.acts);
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
  show(set: Covers): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.sel, this.all, this.old] = [0, false, false];
    this.set = set;
    this.el.hidden = false;
    this.result.hidden = true;
    this.app.view.overlay.covers = (q) => this.paint(q);
    this.render();
    this.look(set);
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.covers = null;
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
  /** 넣은 것이 지금과 다른지는 글과 선을 견줘야 안다 */
  private look(set: Covers): void {
    if (!set.putAny) return void (this.old = false);
    void set.lateCount().then(({ tables, lines }) => {
      if (this.set !== set || this.old === tables + lines > 0) return;
      this.old = tables + lines > 0;
      this.render();
    });
  }

  // --- 명령에서 부르는 것 -----------------------------------------------------------------

  async picked(set: Covers, list: readonly string[]): Promise<void> {
    if (this.set !== set) this.show(set);
    const n = await set.pick(list);
    if (this.set !== set) return;
    this.changed();
    const { bad } = set.read;
    const why = [...(bad.open ? [uiFill('닫히지 않은 것 {0}개', String(bad.open))] : []), ...(bad.self ? [uiFill('저를 가로지르는 것 {0}개', String(bad.self))] : []), ...(bad.over ? [uiFill('다른 것과 일부만 겹친 것 {0}개', String(bad.over))] : [])].join(', ');
    this.tell((n ? uiFill('고른 둘레로 방 {0}개를 더했습니다.', String(n)) : uiText('고른 것에서 방의 둘레를 찾지 못했습니다.')) + (why ? ` ${why}.` : ''), !n || !!why);
  }
  async signed(set: Covers, list: readonly string[]): Promise<void> {
    if (this.set !== set) this.show(set);
    const keys = set.kindsAt(list);
    if (keys.length) await set.kind(keys, true);
    if (this.set !== set) return;
    this.changed();
    this.tell(keys.length ? uiFill('덮는 기호로 골랐습니다: {0}', keys.map((k) => set.kinds.find((x) => x.key === k)?.name ?? k).join(', ')) : uiText('고른 것에 블록이나 두른 기호가 없습니다. 선으로 그린 기호는 「기호 세기」에서 하나를 두르십시오.'), !keys.length);
  }
  draw(ctx: CommandContext, set: Covers, bare: boolean): void {
    const n = set.draw(ctx, set.job, bare);
    const text = set.kept.locked ? uiFill('잠긴 도면층에 앞에 넣은 선 {0}개가 있어 바꾸지 않았습니다.', String(set.kept.locked)) : n ? uiFill('빠진 데의 둘레와 먼 길 {0}개를 넣었습니다. 도면이나 값을 고친 뒤 「넣은 것 맞추기」를 누르면 지금의 것으로 바꿉니다.', String(n)) : uiText(bare ? '넣은 둘레를 지웠습니다.' : '넣을 빠진 데가 없습니다.');
    if (this.set !== set) return ctx.print(text);
    this.after(set, text, !!set.kept.locked);
  }
  private after(set: Covers, text: string, bad = false): void {
    void set.load().then(() => {
      if (this.set !== set) return;
      this.old = false;
      this.changed();
      this.tell(text, bad);
    });
  }
  async table(ctx: CommandContext, set: Covers): Promise<void> {
    const got = set.run();
    if (!set.used(got).length || got.lacks.length) return ctx.print('표에 넣을 방이 없거나 빈 값이 있습니다.', 'err');
    if (!(await set.insertTable(ctx))) return;
    if (this.set !== set) return;
    this.changed();
    this.tell(uiText('덮는 범위의 표를 넣었습니다. 도면이나 값을 고친 뒤 「넣은 것 맞추기」를 누르면 지금의 것으로 바꿉니다.'));
  }
  async refit(ctx: CommandContext, set: Covers): Promise<void> {
    const n = await set.refit(ctx);
    const text = [...(set.kept.locked ? [uiFill('잠긴 도면층에 앞에 넣은 선 {0}개가 있어 바꾸지 않았습니다.', String(set.kept.locked))] : []), uiText(n ? '넣은 것을 지금에 맞췄습니다.' : '바꿀 것이 없습니다.')].join(' ');
    if (this.set !== set) return ctx.print(text);
    this.old = false;
    this.changed();
    this.tell(text, !!set.kept.locked);
  }

  // --- 칸 ---------------------------------------------------------------------------------

  private run(arg: string): void {
    void this.app.run('COVERAGE', arg);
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
  private field(label: string | HTMLElement, control: HTMLElement): HTMLElement {
    return h('label', { class: 'rq-field' }, typeof label === 'string' ? h('span', {}, label) : label, control);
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
  private check(label: string | HTMLElement, on: boolean, change: (on: boolean) => void): HTMLElement {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = on;
    i.addEventListener('change', () => change(i.checked));
    return h('div', { class: 'rq-line' }, h('label', {}, i, typeof label === 'string' ? h('span', {}, label) : label));
  }
  private to(job: Partial<Job>): void {
    this.set?.put(job);
    this.changed();
  }
  private changed(): void {
    this.render();
    if (this.set) this.look(this.set);
  }
  private room = (got: Result): RoomCover | undefined => got.rooms.find((r) => r.room.no === this.sel);

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    const at = document.activeElement;
    const nameOf = (x: Element): string | null | undefined => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    const got = set.run();
    if (!this.room(got)) this.sel = 0;
    this.notes(set, got);
    this.rows(set, got);
    this.chosen(set, got);
    this.boxes(set, got);
    const none = !set.used(got).length || got.lacks.length > 0;
    const view = this.app.viewOnly;
    const draw = this.button('빠진 데의 둘레 넣기', () => this.run('G'));
    const bare = this.button('넣은 둘레 지우기', () => this.run('G0'));
    const table = this.button('표 넣기', () => this.run('T'), !this.old);
    const csv = this.button('CSV로 저장', () => this.save(set, got, 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, got, 'xlsx'));
    const fit = this.button('넣은 것 맞추기', () => this.run('S'), true);
    draw.disabled = none || !got.rooms.some((r) => r.cover?.gaps.length);
    table.disabled = csv.disabled = xlsx.disabled = none;
    draw.hidden = table.hidden = view;
    bare.hidden = view || !set.hasDrawn;
    fit.hidden = view || !this.old;
    this.acts.replaceChildren(draw, bare, table, csv, xlsx, fit);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
  }

  private notes(set: Covers, got: Result): void {
    const p = (text: string, cls = '', ...more: (Node | string)[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    let hidden = false;
    const spots = (say: string, name: string, list: readonly { pts: readonly Vec2[]; tops: readonly string[] }[], cls = 'bad'): HTMLElement[] => {
      if (!list.length) return [];
      hidden ||= list.length > PAGE && !this.all;
      return [p(uiFill(say, String(list.length)), cls, ' ', ...list.slice(0, this.all ? Infinity : PAGE).map((x, i) => h('button', { type: 'button', translate: 'no', 'aria-label': uiFill(name, String(i + 1)), onclick: () => this.go(set, x.pts, x.tops) }, String(i + 1))))];
    };
    const near = (s: Result['signs'][number]): { pts: Vec2[]; tops: string[] } => ({ pts: s.d.hull, tops: s.d.tops });
    const shut = this.said.querySelector('details');
    const { read, cfg } = set;
    const used = set.used(got);
    const { job, lacks } = got;
    const area = used.reduce((n, r) => n + r.room.area, 0);
    const least = got.unknown ? '\u2265 ' : '';
    const faults = used.flatMap((r) => r.faults);
    const view = this.app.viewOnly;
    this.said.replaceChildren(
      h('div', { class: 'rq-row' },
        ...(cfg.jobs.length > 1 ? [((s) => (s.setAttribute('aria-label', '볼 것'), s))(this.select(cfg.jobs.map((j): [string, string, boolean] => [j.id, jobName(cfg, j), true]), job.id, (at) => (set.set({ at }), (this.sel = 0), this.changed())))] : []),
        this.button('볼 것 더하기', () => (set.addJob(), (this.sel = 0), this.changed())), ...(cfg.jobs.length > 1 && !(set.hasDrawn && !view) ? [this.button('이 볼 것 지우기', () => (set.dropJob(), this.changed()))] : [])),
      ...(this.old ? [p(uiText('넣은 표나 둘레가 지금과 다릅니다.'), 'bad')] : []),
      ...(read.rooms.length ? [p(uiText(FROM[read.from]), 'dim')] : [p(uiText('방을 찾지 못했습니다. 「방의 둘레 고르기」로 닫힌 도형을 고르거나, 방 면적표에서 방을 누르십시오.'), 'bad')]),
      h('div', { class: 'rq-row' }, this.button('방의 둘레 고르기', () => this.run('PICK')), ...(cfg.picks.length ? [this.button('고른 둘레 버리기', () => void this.again({ picks: [] }))] : [this.button('방 면적표 열기', () => void this.app.run('ROOMAREAS'))])),
      ...(read.bad.gone ? [p(uiFill('고른 둘레 가운데 {0}개가 지워졌습니다.', String(read.bad.gone)), 'bad')] : []),
      ...(lacks.length ? [p(uiFill('셈하려면 넣으십시오: {0}', lacks.map((l) => uiText(LACKS[l])).join(', ')), 'bad'), ...(lacks.includes('mm') ? [p(uiText('도면에 단위가 없습니다. 「읽을 것」에서 도면 단위 하나의 길이를 고르십시오.'), 'bad')] : [])]
        : used.length ? [p(`${uiText('방')} ${used.length} \u00b7 ${uiText('놓인 기호')} ${got.placed} \u00b7 ${uiText('빠진 데')} ${least}${m2(got.lost)} m\u00b2${area > 0 ? ` (${least}${fixed((100 * got.lost) / area, 1)}%)` : ''}`, got.lost > 0 ? 'bad' : '')] : []),
      ...(got.unknown ? [p(uiFill('덮였는지 모르는 방 {0}개. 빠진 데에 넣지 않았습니다.', String(got.unknown)), 'bad')] : []),
      ...(got.need !== null ? [p(uiFill('넓이로 드는 개수 {0}개, 놓인 것 {1}개', String(got.need), String(got.placed)), got.placed < got.need ? 'bad' : '')] : []),
      ...(Object.keys(FAULTS) as Fault['why'][]).flatMap((w) => ((l) => (l.length ? spots(`${uiText(FAULTS[w])} {0}`, `${uiText(FAULTS[w])} {0}`, l) : []))(faults.filter((f) => f.why === w))),
      ...spots('어느 방에도 들지 않은 기호 {0}개.', '방 밖의 기호 {0}', got.outside.map(near), job.how === 'over' ? 'dim' : 'bad'),
      ...spots('같은 자리에 겹친 같은 기호 {0}개는 하나로 보았습니다.', '겹친 기호 {0}', got.twins.map(near)),
      ...spots('문인지 창인지 몰라 지나지 않은 자리 {0}곳. 벽 물량에서 정할 수 있습니다.', '모르는 자리 {0}', got.unsure.map((w) => ({ pts: w.quad, tops: [] }))),
      ...spots('읽지 못한 데나 밖으로 나가는 자리 {0}곳. 그 너머로 도는 길은 보지 않습니다.', '나가는 자리 {0}', got.exits.map((w) => ({ pts: w.quad, tops: [] })), 'dim'),
      ...spots('벽의 도면층에 홀로 선 직사각형이나 원 {0}개를 기둥으로 보았습니다.', '기둥으로 본 것 {0}', read.lone.map((pts) => ({ pts, tops: [] })), 'dim'),
      ...spots('기둥으로 보지 않은 안쪽 도형 {0}개. 기둥이면 방의 둘레와 함께 고르십시오.', '기둥으로 보지 않은 것 {0}', read.loose.map((pts) => ({ pts, tops: [] })), 'dim'),
      ...(got.opened.length ? [p(uiFill('속에 든 기호를 하나씩 센 블록: {0}', got.opened.join(', ')), 'dim')] : []),
      ...(hidden ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '셈하는 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }
  /** 도면을 다시 읽어야 하는 값을 바꿨다 */
  private async again(cfg: Partial<Covers['cfg']>): Promise<void> {
    const { set } = this;
    if (!set) return;
    set.set(cfg);
    await set.load();
    if (this.set === set) this.changed();
  }
  private async turn(set: Covers, key: string, on: boolean): Promise<void> {
    await set.kind([key], on);
    if (this.set === set) this.changed();
  }

  /** 방마다의 줄 */
  private rows(set: Covers, got: Result): void {
    this.body.hidden = !got.rooms.length;
    const td = (t: string, cls = ''): HTMLElement => h('td', { translate: 'no', ...(cls ? { class: cls } : {}) }, t);
    this.body.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ...['방', '넓이(m\u00b2)', '빠진 데(m\u00b2)', '가장 먼 점(m)'].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...got.rooms.map((r) => {
      const { no, label, area } = r.room;
      const few = r.need !== null && r.signs.length < r.need;
      const say = r.off ? [uiText('보지 않음')] : [...(r.signs.length ? [`${uiText('놓인 기호')} ${r.signs.length}${r.need !== null ? ` / ${r.need}` : ''}`] : []), ...set.remarks(r, uiText)];
      return h('tr', this.sel === no ? { class: 'on' } : {},
        h('td', {}, h('button', { type: 'button', 'aria-pressed': String(this.sel === no), translate: 'no', onclick: () => this.pick(set, got, r) }, label), ...(say.length ? [h('small', { translate: 'no', ...(few ? { class: 'bad' } : {}) }, say.join(' \u00b7 '))] : [])),
        td(fixed(area, 1)), td(r.off || got.lacks.length ? '' : r.lost === null ? '?' : m2(r.lost), r.lost ? 'bad' : ''), td(r.d === null ? '' : fixed(r.d, 2), 'bad'));
    }))));
  }
  private pick(set: Covers, got: Result, r: RoomCover): void {
    this.sel = this.sel === r.room.no ? 0 : r.room.no;
    this.result.hidden = true;
    this.render();
    if (this.room(got)) this.go(set, r.room.shape.ring, []);
  }
  /** 자리로 가고 그 객체들을 고른다 */
  private go(set: Covers, pts: readonly Vec2[], tops: readonly string[]): void {
    const b = pts.map(set.back).reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    if (!Number.isFinite(b.x0)) return;
    const r = 800 / set.k;
    showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
    if (tops.length) this.app.setSelection([...new Set(tops)]);
  }

  /** 고른 방: 빠진 데마다의 넓이와 가장 먼 점 */
  private chosen(set: Covers, got: Result): void {
    const r = this.room(got);
    this.detail.hidden = !r;
    if (!r) return;
    const p = (text: string, cls = '', ...more: (Node | string)[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const off = this.check('이 방은 보지 않기', r.off, (on) => (set.rooms([r.room], on), this.changed()));
    if (r.off) return this.detail.replaceChildren(p(r.room.label), off);
    const { was } = r;
    /** 앞의 값과의 차 */
    const diff = (a: number | null | undefined, v: number | null | undefined, places: number): string => (a === null || a === undefined || v === null || v === undefined || Math.abs(v - a) < 0.5 * 10 ** -places ? '' : ` (${uiFill('앞의 값 {0}', fixed(a, places))}, ${v > a ? '+' : '\u2212'}${fixed(Math.abs(v - a), places)})`);
    const far = (g: Gap): string => (g.over === null ? uiText(r.signs.length || got.job.how === 'walk' ? '벽이나 기둥에 가려 닿는 기호가 없음' : '닿는 기호가 없음') : `${uiText('가장 먼 점')} ${fixed(g.over / 1000 + got.signs[g.root]!.r, 2)} m (+${fixed(g.over / 1000, 2)})`);
    const gaps = r.cover?.gaps ?? [];
    this.detail.replaceChildren(
      p(`${r.room.label} \u00b7 ${fixed(r.room.area, 2)} m\u00b2${r.room.shape.inner.length ? ` \u00b7 ${uiFill('기둥 {0}개를 뺌', String(r.room.shape.inner.length))}` : ''}`), off,
      ...(got.lacks.length ? [] : [
        ...(r.state && r.state in STATES ? [p(uiText(STATES[r.state as keyof typeof STATES]), 'bad')] : r.state === 'ok' ? [p(`${uiText('모두 덮임')}${diff(was?.lost, r.lost, 2)}`)] : [p(`${uiText('빠진 데')} ${m2(r.lost!)} m\u00b2 (${fixed((100 * r.lost!) / r.room.area, 1)}%)${diff(was?.lost, r.lost, 2)}`, 'bad')]),
        ...gaps.slice(0, PAGE).map((g, i) => p(`${i + 1}. ${m2(g.area)} m\u00b2 \u00b7 ${far(g)}`, '', ' ', h('button', { type: 'button', 'aria-label': uiFill('빠진 데 {0}로 가기', String(i + 1)), onclick: () => this.go(set, g.loops[0]!, []) }, '가기'))),
        ...(gaps.length > PAGE ? [p(uiFill('작은 빠진 데 {0}개가 더 있습니다.', String(gaps.length - PAGE)), 'dim')] : []),
        ...((t) => (t ? [p(`${uiText('가장 먼 점')} ${fixed(r.d!, 2)} m${t}`, 'dim')] : []))(diff(was?.d, r.d, 2)),
        ...((t) => (t ? [p(`${uiText('놓인 기호')} ${r.signs.length}${t}`, 'dim')] : []))(diff(was?.n, r.signs.length, 0)),
        ...(r.need !== null ? [p(uiFill('넓이로 드는 개수 {0}개, 놓인 것 {1}개', String(r.need), String(r.signs.length)), r.signs.length < r.need ? 'bad' : '')] : []),
        ...r.faults.map((f) => p(`${uiText(FAULTS[f.why])}: ${fixed(f.d, 2)} m`, 'bad', ' ', h('button', { type: 'button', 'aria-label': uiFill('{0} 자리로 가기', `${uiText(FAULTS[f.why])} ${fixed(f.d, 2)} m`), onclick: () => this.go(set, f.pts, f.tops) }, '가기'))),
      ]),
    );
  }

  private boxes(set: Covers, got: Result): void {
    const { cfg } = set;
    const { job } = got;
    const open = new Map([...this.forms.querySelectorAll('details')].map((d) => [d.dataset.box, d.open]));
    const box = (id: string, on: boolean, title: string | HTMLElement, ...inner: (HTMLElement | string)[]): HTMLElement => h('details', { class: 'rq-box', 'data-box': id, ...((open.get(id) ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...inner);
    const name = h('input', { type: 'text', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: job.name, placeholder: jobName(cfg, { ...job, name: '' }) }) as HTMLInputElement;
    name.addEventListener('change', () => this.to({ name: name.value.trim().slice(0, 60) }));
    const uses = (k: string): boolean => k in job.kinds;
    const on = set.kinds.filter((k) => uses(k.key));
    const gone = Object.keys(job.kinds).filter((k) => !set.kinds.some((x) => x.key === k));
    const rest = set.kinds.filter((k) => !uses(k.key));
    const walk = job.how === 'walk';
    const pairs = (key: 'wall' | 'gap', i: 0 | 1): HTMLInputElement => this.number(job[key][i], RANGE[key], (v) => this.to({ [key]: i ? [job[key][0], v] : [v, job[key][1]] }));
    const seen = got.rooms.filter((r) => !r.off).length;
    this.forms.replaceChildren(
      box('how', true, '덮는 법',
        ...(cfg.jobs.length > 1 ? [this.field('이름', name)] : []),
        this.field('거리를 재는 법', this.select(Object.entries(HOWS), job.how, (v) => this.to({ how: v as How }))),
        this.field(walk ? '걸어가는 거리(m)' : '반경(m)', this.number(job.r, RANGE.r, (r) => this.to({ r }))),
        ...(job.how === 'line' ? [this.check('문 없이 트인 데를 지나 옆방까지 보기', job.open, (v) => this.to({ open: v }))] : []),
        h('p', { class: 'dim' }, '덮는 거리는 넣은 것만 씁니다. 앱이 정하지 않으며, 어느 기준에 맞는지도 말하지 않습니다.')),
      box('kinds', true, '덮는 기호',
        ...(this.app.viewOnly ? [] : [h('div', { class: 'rq-row' }, this.button('도면에서 기호 고르기', () => this.run('SYM')))]),
        ...on.map((k) => h('div', { class: 'rq-line' }, ((c) => c.firstElementChild!)(this.check(own(`${k.name} \u00d7 ${k.n}`), true, () => void this.turn(set, k.key, false))), ((i) => (i.setAttribute('aria-label', uiFill('{0}만의 거리(m)', k.name)), i))(this.number(job.kinds[k.key] ?? null, RANGE.r, (r) => this.to({ kinds: { ...job.kinds, [k.key]: r } }), job.r === null ? 'm' : `${job.r} m`)))),
        ...(gone.length ? [h('p', { class: 'bad' }, own(uiFill('이 도면에 없는 기호: {0}', gone.map((k) => k.slice(2)).join(', '))))] : []),
        ...(rest.length ? [h('details', { 'data-box': 'rest', ...((open.get('rest') ?? !on.length) ? { open: true } : {}) }, h('summary', {}, own(uiFill('고르지 않은 블록과 기호 {0}가지', String(rest.length)))), ...rest.map((k) => this.check(own(`${k.name} \u00d7 ${k.n}`), false, () => void this.turn(set, k.key, true))))] : []),
        h('p', { class: 'dim' }, '종류마다 거리가 다르면 옆 칸에 넣으십시오. 블록이 아니라 선으로 그린 기호는 「기호 세기」에서 하나를 두르면 여기에 나옵니다.')),
      box('limits', false, '넓이와 거리의 조건',
        this.field('하나가 맡는 가장 넓은 넓이(m\u00b2)', this.number(job.most, RANGE.most, (most) => this.to({ most }))),
        this.field('벽에서 가장 가까운 거리(m)', pairs('wall', 0)), this.field('벽에서 첫 기호까지 가장 먼 거리(m)', pairs('wall', 1)),
        this.field('기호 사이의 가장 가까운 거리(m)', pairs('gap', 0)), this.field('옆 기호까지 가장 먼 거리(m)', pairs('gap', 1)),
        h('p', { class: 'dim' }, '비운 것은 보지 않습니다. 벽까지는 기둥도 함께 보고, 1 m보다 짧은 벽은 먼 거리에서 뺍니다.')),
      ...(got.rooms.length > 1 ? [box('rooms', false, own(uiFill('볼 방 {0} / {1}', String(seen), String(got.rooms.length))),
        h('div', { class: 'rq-row' }, this.button('모든 방 보기', () => (set.rooms(got.rooms.map((r) => r.room), false), this.changed())), this.button('모든 방 빼기', () => (set.rooms(got.rooms.map((r) => r.room), true), this.changed()))),
        ...got.rooms.map((r) => this.check(own(r.room.label), !r.off, (v) => (set.rooms([r.room], !v), this.changed()))))] : []),
      box('read', got.lacks.includes('mm'), '읽을 것', ...(set.mm && !cfg.mm ? [h('p', { class: 'dim' }, own(uiFill('도면 단위 하나는 {0} mm입니다.', String(set.mm))))] : [this.field('도면 단위 하나', this.select([['0', '모름'], ['1', '1 mm'], ['10', '1 cm'], ['1000', '1 m'], ['25.4', '1 in'], ['304.8', '1 ft']], String(cfg.mm), (v) => void this.again({ mm: Number(v) })))])),
    );
  }
  private save(set: Covers, got: Result, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    if (kind === 'csv') return download(new Blob([toCsv(coverCsv(set, got, uiText))], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_덮는범위.csv', stem));
    const cells = coverCells(set, got, uiText);
    void writeXlsx(cells, cells[0]!.map((_, i, l) => (i ? (i === l.length - 1 ? 30 : 13) : 24)), uiText('덮는 범위')).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_덮는범위.xlsx', stem)));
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
    const got = set.run();
    const at = (p: Vec2): Vec2 => ((q) => W(q.x, q.y))(set.back(p));
    const path = (pts: readonly Vec2[], shut = true): void => {
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(at(p)));
      if (shut) g.closePath();
    };
    const [line, sign, red, halo, good, lost] = dark ? ['#6cb2ff', '#f0c93a', '#ff7a6b', 'rgba(0,0,0,.7)', 'rgba(70,190,110,.16)', 'rgba(255,90,70,.34)'] : ['#1959c8', '#8a6400', '#c0321f', 'rgba(255,255,255,.8)', 'rgba(20,140,60,.14)', 'rgba(210,50,30,.28)'];
    g.save();
    [g.lineJoin, g.lineCap] = ['round', 'round'];
    const r = this.room(got);
    for (const x of set.used(got)) {
      const { ring, inner } = x.room.shape;
      const gaps = x.cover?.gaps.flatMap((c) => c.loops) ?? [];
      g.globalAlpha = r && x !== r ? 0.4 : 1;
      if (x.cover) {
        g.fillStyle = good!;
        g.beginPath();
        for (const q of [ring, ...inner, ...gaps]) path(q);
        g.fill('evenodd');
        [g.fillStyle, g.strokeStyle, g.lineWidth] = [lost!, red!, 1.2];
        g.beginPath();
        for (const q of gaps) path(q);
        g.fill('evenodd');
        g.stroke();
      }
      [g.strokeStyle, g.lineWidth] = [line!, x === r ? 3.5 : 1.8];
      g.beginPath();
      for (const q of [ring, ...inner]) path(q);
      g.stroke();
    }
    g.globalAlpha = 1;
    [g.strokeStyle, g.lineWidth] = [sign!, 2.5];
    g.beginPath();
    for (const s of got.signs) path(s.d.hull);
    g.stroke();
    // 방에 들지 않은 기호
    [g.strokeStyle, g.lineWidth] = [red!, 2.5];
    for (const s of got.outside) {
      const c = at(s.at);
      g.beginPath();
      g.arc(c.x, c.y, 10, 0, 2 * Math.PI);
      g.stroke();
    }
    g.font = canvasUiFont(12);
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    /** 적은 글들의 자리: 겹치면 아래에, 아래도 겹치면 적지 않는다. 먼 것부터 적는다 */
    const taken: Vec2[] = [];
    const free = (p: Vec2): boolean => !taken.some((t) => Math.abs(t.x - p.x) < 52 && Math.abs(t.y - p.y) < 15) && !!taken.push(p);
    for (const x of set.used(got).sort((a, b) => (b.d ?? 0) - (a.d ?? 0))) {
      if (!x.far || (r && x !== r)) continue;
      const q = at(x.far.at);
      [g.strokeStyle, g.lineWidth] = [red!, 2];
      if (x.far.path.length) {
        g.setLineDash([6, 4]);
        g.beginPath();
        path(x.far.path, false);
        g.stroke();
        g.setLineDash([]);
      }
      g.beginPath();
      g.arc(q.x, q.y, 6, 0, 2 * Math.PI);
      g.stroke();
      if (x.d === null) continue;
      const spot = [-15, 16].map((dy) => ({ x: q.x, y: q.y + dy })).find(free);
      if (!spot) continue;
      const text = `${fixed(x.d, 2)} m`;
      [g.strokeStyle, g.lineWidth, g.fillStyle] = [halo!, 3, red!];
      g.strokeText(text, spot.x, spot.y);
      g.fillText(text, spot.x, spot.y);
    }
    g.restore();
  }
}
const FROM = { pick: '고른 둘레를 방으로 봅니다.', list: '방 면적표의 방으로 셈합니다.', wall: '벽에서 읽은 방으로 셈합니다. 빠진 방이 있으면 방 면적표에서 누르거나 둘레를 고르십시오.' } as const;
const HOW = [
  '곧게 잰 반경은 벽과 기둥에 막힙니다. 문은 닫힌 것으로 보고, 트인 데는 고를 때만 지나갑니다. 벽을 넘겨도 덮는 것(무선 공유기)이면 재는 법에서 고르십시오.',
  '걸어가는 거리는 벽과 기둥의 귀를 돌아 문과 트인 데로 가는 가장 짧은 길입니다. 창과, 문인지 창인지 모르는 자리로는 지나지 않습니다. 벽에 걸친 기호는 방 안쪽의 벽 앞에 선 것으로 보고 그만큼을 더합니다.',
  '걸어서 닿는 기호가 없을 때, 문을 찾지 못했거나 읽지 못한 데로 나가는 자리가 있으면 빠진 것이 아니라 모르는 것으로 말합니다.',
  '거리는 기호의 그림의 가운데에서 평면으로 잽니다. 천장의 보와 높이, 가구가 막는 것은 보지 않습니다.',
  '둥근 데의 둘레는 0.5 mm까지 안쪽인 꺾은선으로 보이고 넣으며, 넓이는 둥근 대로 셈합니다. 거리를 1 mm보다 적게 넘는 데는 세지 않습니다. 굽은 벽은 꺾은선으로 읽어 먼 점이 1 cm쯤 가깝게 나올 수 있습니다.',
];
