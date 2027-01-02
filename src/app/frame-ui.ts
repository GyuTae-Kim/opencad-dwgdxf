/**
 * 보 · 기둥 물량의 판과 화면의 그림(FRAMEQTY — 815차). 셈은 frame.ts와 edit/frame. 판의 꼴은 배관 · 배선 수량(runqty-ui.ts)과 같다
 *  - 도면 위에 센 보와 기둥을 색으로 보인다. 표의 줄을 누르면 그 부호의 것만 굵게 빛나고 그 객체들을 고른다
 *  - 세지 않은 부호와 부호가 없는 칸을 까닭과 함께 번호를 단 단추로 보인다
 *  - 도면은 「표 넣기」를 누를 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { toCsv } from '../edit/extract';
import type { SideHow } from '../edit/frame/calc';
import type { FrameCfg } from '../edit/frame/mark';
import type { Beam } from '../edit/frame/plan';
import { sizeText } from '../edit/frame/words';
import { fixed } from '../edit/points/frame';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { baseName, download } from './export';
import { type FrameQty, type FrameRow, WHY, type Why, frameOf, slabSource, topOf } from './frame';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { RUN_STYLE, onTop } from './runqty-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import type { QuickPaint } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const SIDES: Record<SideHow, string> = { auto: '도면에서 짐작', both: '두 옆 모두', one: '한 옆만', none: '없음' };
/** 한 번에 보이는 번호 단추의 수. 나머지는 「모두 보기」로 */
const PAGE = 12;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
type NumKey = { [K in keyof FrameCfg]: FrameCfg[K] extends number ? K : never }[keyof FrameCfg];
/** 수의 칸: 이름 · 가장 작은 값 · 가장 큰 값 */
const REBARS: readonly (readonly [NumKey, string, number, number])[] = [
  ['coverB', '보의 피복(mm)', 0, 500],
  ['coverC', '기둥의 피복(mm)', 0, 500],
  ['anchor', '주근의 정착(지름의 배)', 0, 200],
  ['lap', '이음 길이(지름의 배)', 0, 200],
  ['extra', '잘라 낸 주근의 여장(지름의 배)', 0, 200],
  ['hook', '갈고리 하나(지름의 배)', 0, 100],
  ['zone', '보의 단부(안목 길이의 %)', 1, 49],
  ['zoneC', '기둥의 단부(mm)', 0, 20000],
  ['inset', '첫 늑근까지(mm)', 0, 1000],
  ['stock', '정척(mm). 0이면 나누지 않음', 0, 100000],
];
const panels = new WeakMap<App, FramePanel>();

/** FRAMEQTY: arg는 판의 단추가 준다 — T 표 넣기, S 넣은 표 맞추기, AREA 셀 평면을 네모로 두르기 */
export async function frameQty(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new FramePanel(app);
  panels.set(app, panel);
  const what = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && what !== 'T' && what !== 'S') await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  if (app.active !== st || ctx.signal?.aborted) return;
  const set = frameOf(app, st);
  // 칸마다의 두께는 기초 · 슬래브 물량이 읽는다
  if (set.cfg.per && !slabSource.of) {
    await import('./slab');
    if (app.active !== st || ctx.signal?.aborted) return;
    set.refresh();
  }
  if (!what) return panel.show(set);
  // 도면에서 고르거나 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(true);
  try {
    if (what === 'T') await panel.table(ctx, set);
    else if (what === 'S') await panel.refit(ctx, set);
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

class FramePanel {
  private el: HTMLElement | null = null;
  private set: FrameQty | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '물량의 줄' });
  private readonly acts = h('div', { class: 'rq-acts' });
  /** 고른 줄과, 그 가운데 고른 보 */
  private sel = '';
  private one = -1;
  private all = false;
  private old = false;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '보 · 기둥 물량' }, h('div', { class: 'rq-head' }, h('h2', {}, '보 · 기둥 물량'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.forms), this.acts);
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
  show(set: FrameQty): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.sel, this.one, this.all, this.old] = ['', -1, false, false];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.frame = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.frame = null;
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

  async table(ctx: CommandContext, set: FrameQty): Promise<void> {
    if (!set.rows.length) return ctx.print('셀 보와 기둥이 없습니다.', 'err');
    if ((await set.insertTable(ctx)) && this.set === set) {
      this.old = false;
      this.render();
      this.tell(uiText('표를 넣었습니다. 평면이나 일람표를 고친 뒤 「넣은 표 맞추기」를 누르면 지금 값으로 바꿉니다.'));
    }
  }
  async refit(ctx: CommandContext, set: FrameQty): Promise<void> {
    const done = await set.refit(ctx);
    if (this.set !== set) return;
    this.old = false;
    this.render();
    this.tell(uiText(done ? '넣은 표를 지금 값에 맞췄습니다.' : '바꿀 것이 없습니다.'));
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
  private to(cfg: Partial<FrameCfg>): void {
    this.set?.set(cfg);
    this.render();
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    if (!set.rows.some((r) => r.key === this.sel)) [this.sel, this.one] = ['', -1];
    const at = document.activeElement;
    const name = at instanceof HTMLElement && this.el.contains(at) ? (at.getAttribute('aria-label') ?? at.closest('label')?.textContent ?? at.textContent) : null;
    this.notes(set);
    this.rows(set);
    this.boxes(set);
    const none = !set.rows.length;
    const put = this.button(this.old ? '넣은 표 맞추기' : '표 넣기', () => void this.app.run('FRAMEQTY', this.old ? 'S' : 'T'), true);
    put.disabled = none;
    put.hidden = this.app.viewOnly;
    const csv = this.button('CSV로 저장', () => this.save(set, 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, 'xlsx'));
    csv.disabled = xlsx.disabled = none;
    this.acts.replaceChildren(put, csv, xlsx);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => (x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
    void set.tableLate().then((late) => {
      if (this.set !== set || late === this.old) return;
      this.old = late;
      this.render();
    });
  }

  private notes(set: FrameQty): void {
    const p = (text: string, cls = '', ...more: Node[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const { faults, plan, schedule } = set;
    const t = set.total();
    let more = false;
    const spots = (say: string, list: readonly { at: Vec2; text: string; h?: string }[], cls = 'bad'): HTMLElement => {
      if (list.length > PAGE) more = true;
      return p(`${say} ${list.length}`, cls, document.createTextNode(' '), ...list.slice(0, this.all ? Infinity : PAGE).map((x) => h('button', { type: 'button', translate: 'no', onclick: () => this.spot(set, x.at, x.h) }, x.text)));
    };
    const by = (Object.keys(WHY) as Why[]).flatMap((why) => ((l) => (l.length ? [spots(uiText(WHY[why]), l.map((f) => ({ at: f.at, h: f.h, text: f.was ? `${f.name} ${f.was}` : f.name })))] : []))(faults.filter((f) => f.why === why)));
    const { k } = set;
    const dots = (l: readonly Vec2[]): { at: Vec2; text: string }[] => l.map((c, i) => ({ at: { x: c.x / k, y: c.y / k }, text: String(i + 1) }));
    const unread = set.rows.filter((r) => r.kg === null);
    const shut = this.said.querySelector('details');
    this.said.replaceChildren(
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「셀 것」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(this.old ? [p(uiText('넣은 표가 지금의 평면이나 일람표와 다릅니다.'), 'bad')] : []),
      schedule.list.length ? p(uiFill('일람표에서 부호 {0}개를 읽었습니다.', String(new Set(schedule.list.map((e) => e.name)).size)), 'dim') : p(uiText('보나 기둥의 일람표를 찾지 못했습니다. 부호와 단면을 적은 칸이 있는 표가 다른 도면에 있으면, 그 도면을 열고 「셀 것」에서 고르십시오.'), 'bad'),
      ...(set.rows.length ? [p(uiFill('콘크리트 {0} m³ · 거푸집 {1} m² · 철근 {2} kg', fixed(t.concrete, 2), fixed(t.form, 2), fixed(t.kg, 2)))] : schedule.list.length ? [p(uiText('일람표의 부호를 평면에서 찾지 못했습니다.'), 'bad')] : []),
      ...(set.cfg.per && set.rows.length ? [set.bays.n ? p(uiFill('슬래브의 칸 {0}개에서 두께를 읽었습니다: {1} mm', String(set.bays.n), set.bays.t.map((t) => fixed(t, 0)).join(' · ')), 'dim') : p(uiText('두께를 아는 슬래브의 칸을 찾지 못해 넣은 두께로 셈했습니다. 「기초 · 슬래브 물량」에서 칸과 일람표를 확인하십시오.'), 'bad')] : []),
      ...(set.bays.n && set.tops?.guessed.length ? [spots(uiText('두께를 모르는 칸에 닿아 넣은 두께로 셈한 보의 옆'), dots(set.tops.guessed))] : []),
      ...(faults.length ? [p(uiText('세지 않은 부호는 합계에 없습니다. 누르면 그 자리로 갑니다.'), 'dim')] : []),
      ...by,
      ...(unread.length ? [p(`${uiText('배근을 읽지 못해 철근을 셈하지 않은 부호')} ${unread.map((r) => ((u) => (u ? `${r.name}(${u})` : r.name))(r.entry.unread[0])).join(', ')}`, 'bad')] : []),
      ...(plan?.gaps.length ? [spots(uiText('두 줄은 이어지는데 부호가 없는 보'), dots(plan.gaps.map((g) => g.at)))] : []),
      ...(plan?.bare.length ? [spots(uiText('부호가 없는 기둥'), dots(plan.bare.map((g) => g.c)))] : []),
      ...(set.unused.length && set.rows.length ? [p(`${uiText('일람표에만 있고 평면에 없는 부호')}: ${set.unused.join(', ')}`, 'dim')] : []),
      ...(more && !this.all ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '셈한 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }

  private rows(set: FrameQty): void {
    const cols = ['부호', '개수', '길이(m)', '콘크리트(m³)', '거푸집(m²)', '철근(kg)'];
    const line = (r: FrameRow): HTMLElement[] => {
      const on = this.sel === r.key;
      return [
        h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(on), 'aria-label': `${r.name} ${sizeText(r.size)}`, onclick: () => this.pick(set, r) }, r.name), h('small', {}, sizeText(r.size))), h('td', {}, String(r.n)), h('td', {}, fixed(r.run, 2)), h('td', {}, fixed(r.concrete, 2)), h('td', {}, fixed(r.form, 2)), h('td', {}, r.kg === null ? '?' : fixed(r.kg, 2))),
        ...(on ? [h('tr', { class: 'on' }, h('td', { colspan: String(cols.length) }, this.detail(set, r)))] : []),
      ];
    };
    this.body.hidden = !set.rows.length;
    this.body.replaceChildren(h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, uiText(c))))), h('tbody', {}, ...set.rows.flatMap(line))));
  }
  /** 고른 줄: 지름마다의 무게와, 보마다의 자리와 슬래브 */
  private detail(set: FrameQty, r: FrameRow): HTMLElement {
    const { plan, cfg } = set;
    const beam = r.beams[this.one] === undefined ? null : plan!.beams[r.beams[this.one]!]!;
    const list = r.kind === 'beam' ? r.beams : r.columns;
    const key = beam && set.seen[beam.sign]!.h;
    return h('div', { class: 'rq-said' },
      ...(r.steel.length ? [h('p', {}, r.steel.map((s) => `${s.bar} ${fixed(s.run, 1)} m ${fixed(s.kg, 1)} kg`).join(' · '))] : []),
      h('p', {}, ...list.slice(0, this.all ? Infinity : 3 * PAGE).map((_, i) => h('button', { type: 'button', 'aria-pressed': String(this.one === i), 'aria-label': `${r.name} ${i + 1}`, onclick: () => this.member(set, r, i) }, String(i + 1)))),
      ...(beam ? [h('p', {}, uiFill('안목 길이 {0} mm, 심에서 심까지 {1} mm', fixed(beam.clear, 0), fixed(beam.axis, 0))), this.field(uiText('이 보에 슬래브가 닿는 옆'), this.select((Object.keys(SIDES) as SideHow[]).map((x) => [x, uiText(SIDES[x])]), cfg.own[key!] ?? cfg.sides, (v) => this.to({ own: { ...cfg.own, [key!]: v as SideHow } })))] : []));
  }

  private boxes(set: FrameQty): void {
    const { cfg, app } = set;
    const open = [...this.forms.querySelectorAll('details')].map((d) => d.open);
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const num = ([key, label, lo, hi]: (typeof REBARS)[number], whole = false): HTMLElement => this.field(label, this.number(cfg[key], [lo, hi], (v) => this.to({ [key]: v! }), { whole }));
    const others = app.docs.filter((d) => d !== set.st);
    const floors = set.schedule.list.some((e) => e.floors);
    this.forms.replaceChildren(
      box(0, !set.schedule.list.length || floors, '셀 것',
        ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[4, 5, 6, 1, 2].map((u): [string, string, boolean] => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr, true])], String(cfg.mm), (v) => this.to({ mm: Number(v) })))]),
        ...(others.length ? [this.field('일람표가 든 도면', this.select([['', '이 도면'], ...others.map((d, i): [string, string, boolean] => [String(i + 1), d.saveName, true])], set.from ? String(others.indexOf(set.from) + 1) : '', (v) => (set.setFrom(v ? others[Number(v) - 1]! : null), this.render())))] : []),
        ...(floors ? [this.field('이 평면의 층(지하 1층은 -1, 지붕은 99)', this.number(cfg.floor, [-20, 200], (v) => this.to({ floor: v }), { whole: true, open: true }))] : []),
        h('p', { class: 'dim' }, own(uiText(cfg.area ? '두른 네모 안의 부호만 셉니다.' : '모형의 부호를 모두 셉니다. 층마다의 평면이 나란히 있으면 하나를 두르십시오.'))),
        h('div', { class: 'rq-row' }, this.button('셀 평면 두르기', () => void this.app.run('FRAMEQTY', 'AREA')), ...(cfg.area ? [this.button('모두 세기', () => this.to({ area: null }))] : []))),
      box(1, true, '층고와 슬래브',
        num(['tall', '층고(mm)', 500, 50000]),
        this.field('슬래브의 두께', this.select([['one', '하나로 넣기'], ['bay', '슬래브 평면에서 칸마다']], cfg.per ? 'bay' : 'one', (v) => void (v === 'bay' ? import('./slab') : Promise.resolve()).then(() => this.set === set && this.to({ per: v === 'bay' })))),
        num(['slab', cfg.per ? '두께를 모르는 칸의 두께(mm)' : '슬래브 두께(mm)', 0, 2000]),
        this.field('슬래브와 겹치는 두께', this.select([['beam', '보와 기둥이 가짐'], ['slab', '슬래브가 가짐']], cfg.first, (v) => this.to({ first: v as FrameCfg['first'] }))),
        this.field('슬래브가 닿는 보의 옆', this.select(Object.entries(SIDES), cfg.sides, (v) => this.to({ sides: v as SideHow }))),
        num(['times', '같은 층의 수', 1, 200], true)),
      box(2, false, '철근', h('p', { class: 'dim' }, '정착과 이음과 갈고리는 앱이 정한 처음 값입니다. 따르는 기준의 값을 넣으십시오.'), ...REBARS.map((x) => num(x))),
    );
  }

  private save(set: FrameQty, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    const sheet = set.csv(uiText);
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_보기둥물량.csv', stem));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i < 3 ? 22 : 14)), uiText('보 · 기둥 물량표'), { cols: new Set(sheet.columns.flatMap((_, i) => (i > 2 ? [i] : []))), places: 3 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_보기둥물량.xlsx', stem)));
  }

  /** 줄을 누르면 그 부호의 객체들을 고르고 판에 가리지 않게 보인다. 다시 누르면 푼다 */
  private pick(set: FrameQty, r: FrameRow): void {
    [this.sel, this.one] = [this.sel === r.key ? '' : r.key, -1];
    this.render();
    if (!this.sel) return;
    this.choose(set, set.handles(r));
    this.go([...r.beams.flatMap((i) => bandOf(set, set.plan!.beams[i]!)), ...r.columns.flatMap((i) => set.plan!.columns[i]!.ring.map((p) => ({ x: p.x / set.k, y: p.y / set.k })))]);
  }
  /** 그 부호의 보나 기둥 하나로 */
  private member(set: FrameQty, r: FrameRow, i: number): void {
    this.one = this.one === i ? -1 : i;
    this.render();
    if (r.kind === 'beam') return ((b) => (this.choose(set, [set.seen[b.sign]!.h]), this.go(bandOf(set, b))))(set.plan!.beams[r.beams[i]!]!);
    const c = set.plan!.columns[r.columns[i]!]!;
    this.choose(set, [set.seen[c.sign]!.h, ...c.on.map(topOf)]);
    this.go([{ x: c.c.x / set.k, y: c.c.y / set.k }]);
  }
  private spot(set: FrameQty, at: Vec2, handle?: string): void {
    if (handle) this.choose(set, [handle]);
    this.go([at]);
  }
  private choose(set: FrameQty, list: readonly string[]): void {
    if (!this.app.busyCommand && this.app.active === set.st && set.st.space === MODEL_SPACE) this.app.setSelection(list.filter((x) => set.st.doc.entityIndex.has(x)), 'replace');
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
    const { plan, k } = set;
    if (!plan) return;
    const [blue, green, red] = dark ? ['#5aaaff', '#57d68d', '#ff7a6b'] : ['#1959c8', '#1c7f45', '#c0321f'];
    const loop = (pts: readonly Vec2[], color: string, wide: number, dash: number[] = []): void => {
      g.beginPath();
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(W(p.x, p.y)));
      g.closePath();
      [g.strokeStyle, g.lineWidth] = [color, wide];
      g.setLineDash(dash);
      g.stroke();
    };
    const row = set.rows.find((r) => r.key === this.sel);
    g.save();
    g.lineJoin = 'round';
    for (const r of set.rows) {
      const on = r === row;
      g.globalAlpha = !row || on ? 0.9 : 0.35;
      r.beams.forEach((i, n) => loop(bandOf(set, plan.beams[i]!), on ? green! : blue!, on ? (this.one === n ? 5 : 3) : 1.5));
      r.columns.forEach((i, n) => loop(plan.columns[i]!.ring.map((p) => ({ x: p.x / k, y: p.y / k })), on ? green! : blue!, on ? (this.one === n ? 5 : 3) : 1.5));
    }
    g.globalAlpha = 1;
    for (const at of [...set.faults.map((f) => f.at), ...[...plan.gaps.map((x) => x.at), ...plan.bare.map((x) => x.c)].map((p) => ({ x: p.x / k, y: p.y / k }))]) {
      const q = W(at.x, at.y);
      g.beginPath();
      g.arc(q.x, q.y, 11, 0, 2 * Math.PI);
      [g.strokeStyle, g.lineWidth] = [red!, 2];
      g.setLineDash([]);
      g.stroke();
    }
    if (set.cfg.area) ((a) => loop([{ x: a[0], y: a[1] }, { x: a[2], y: a[1] }, { x: a[2], y: a[3] }, { x: a[0], y: a[3] }], green!, 1.5, [6, 4]))(set.cfg.area);
    g.restore();
  }
}
/** 보의 네 귀(도면 좌표) */
const bandOf = (set: FrameQty, b: Beam): Vec2[] => {
  const p = (e: Beam['ends'][number], t: number): Vec2 => ((s) => ({ x: (b.o.x + b.u.x * s - b.u.y * t) / set.k, y: (b.o.y + b.u.y * s + b.u.x * t) / set.k }))((t < 0 ? e.edge[0]?.s : e.edge.at(-1)?.s) ?? e.s);
  const w = b.b / 2;
  return [p(b.ends[0], -w), p(b.ends[1], -w), p(b.ends[1], w), p(b.ends[0], w)];
};
const HOW = [
  '기둥은 층고를 모두, 보는 받치는 것의 겉에서 겉까지 셉니다. 만나는 데는 한 번만 셉니다.',
  '거푸집은 보의 밑과 두 옆에서 슬래브와 다른 보가 닿는 데를, 기둥의 둘레에서 보와 슬래브가 닿는 데를 뺀 것입니다. 벽이 붙은 데는 빼지 않습니다.',
  '슬래브가 닿는 옆은 네 쪽이 보나 기둥이나 벽으로 막힌 칸으로 짐작합니다. 계단실처럼 뚫린 칸은 줄을 눌러 보마다 고치십시오.',
  '슬래브의 두께를 칸마다 읽으면 보의 옆과 기둥의 둘레에서 거기 닿은 칸의 두께를 뺍니다. 뚫린 데와 바깥에 닿은 데는 빼지 않습니다. 보와 겹친 두께는 보의 양옆 칸이 반씩 갖습니다.',
  '늑근의 길이는 바깥에서 바깥까지의 둘레에 갈고리 둘을 더한 것이고, 구부리며 늘어나는 만큼은 빼지 않습니다.',
  '배근이 구조에 맞는지, 정착과 이음이 기준에 맞는지는 보지 않습니다.',
];
