/**
 * 철골 물량의 판과 화면의 그림(STEELQTY — 831차). 셈은 steel.ts와 edit/steel. 판의 꼴은 보 · 기둥 물량(frame-ui.ts)과 같다
 *  - 센 부재의 가운데 줄과 기둥을 색으로 칠한다. 부호가 없어 세지 않은 것은 붉은 점선이다. 표의 줄을 누르면 그 부호의 것만 굵게 보이고 그 객체들을 고른다
 *  - 세지 않은 부호와 부재를 까닭과 함께 단추로 보이고, 부재 하나나 남은 것 모두에 이름을 붙일 수 있다
 *  - 무게 · 높이 차 · 칠하는 면 · 이음의 몫은 모두 사람이 넣는다
 *  - 도면은 「표 넣기」를 누를 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { toCsv } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import { pitchOf } from '../edit/roof/words';
import { LIMITS, type Slope, type SteelCfg } from '../edit/steel/mark';
import { spotOf } from '../edit/steel/plan';
import { BARS, type Stocked } from '../edit/steel/stock';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { RUN_STYLE, onTop } from './runqty-ui';
import { ENDS, FLAT, type Member, SHORT, pieceText, type SteelQty, type SteelRow, WHY, type Why, sectionText, steelOf } from './steel';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import type { QuickPaint } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const PAGE = 12;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const panels = new WeakMap<App, SteelPanel>();

/** STEELQTY: arg는 판의 단추가 준다 — T 표 넣기, S 넣은 표 맞추기, AREA 셀 평면을 네모로 두르기 */
export async function steelQty(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new SteelPanel(app);
  panels.set(app, panel);
  const what = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && what !== 'T' && what !== 'S') await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  if (app.active !== st || ctx.signal?.aborted) return;
  const set = steelOf(app, st);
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

class SteelPanel {
  private el: HTMLElement | null = null;
  private set: SteelQty | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '물량의 줄' });
  private readonly acts = h('div', { class: 'rq-acts' });
  /** 고른 줄과, 고른 부재 위의 한 점(도면 좌표) */
  private sel = '';
  private at: Vec2 | null = null;
  private all = false;
  private old = false;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '철골 물량' }, h('div', { class: 'rq-head' }, h('h2', {}, '철골 물량'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.forms), this.acts);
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
  show(set: SteelQty): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.sel, this.at, this.all, this.old] = ['', null, false, false];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.steel = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.steel = null;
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

  async table(ctx: CommandContext, set: SteelQty): Promise<void> {
    if (!set.rows.length) return ctx.print('셀 철골이 없습니다.', 'err');
    if ((await set.insertTable(ctx)) && this.set === set) {
      this.old = false;
      this.render();
      this.tell(uiText('표를 넣었습니다. 평면이나 값을 고친 뒤 「넣은 표 맞추기」를 누르면 지금 값으로 바꿉니다.'));
    }
  }
  async refit(ctx: CommandContext, set: SteelQty): Promise<void> {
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
  private input(value: string, change: (text: string, back: () => void) => void, hint = '', mode: 'decimal' | 'text' = 'decimal'): HTMLInputElement {
    const i = h('input', { type: 'text', inputmode: mode, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value, ...(hint ? { placeholder: hint } : {}) }) as HTMLInputElement;
    i.addEventListener('change', () => change(i.value.trim(), () => void (i.value = value)));
    return i;
  }
  /** 한계 안의 수. 비우면 null */
  private number(value: number | null, [lo, hi]: readonly [number, number], take: (v: number | null) => void, { whole = false, hint = '' } = {}): HTMLInputElement {
    return this.input(value === null ? '' : String(value), (text, back) => {
      if (!text) return take(null);
      const v = parseDecimal(text);
      if (v >= lo && v <= hi && (!whole || Number.isInteger(v))) return take(v);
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
    this.result.hidden = true;
    change();
    this.render();
  }
  private to = (cfg: Partial<SteelCfg>): void => this.done(() => this.set?.set(cfg));
  /** 기운 것의 두 칸: 높이 차와 물매. 하나를 넣으면 다른 하나는 비운다 */
  private slopes(now: Slope, take: (to: Slope | null) => void): HTMLElement[] {
    return [
      this.field('두 끝의 높이 차(mm)', this.number(now.rise ?? null, LIMITS.rise, (rise) => this.done(() => take(rise === null ? null : { rise })))),
      this.field('또는 물매(4/10 \u00b7 22°)', this.input(now.pitch ?? '', (pitch, back) => {
        if (pitch && pitchOf(pitch) === null) return back(), this.tell(uiText('물매를 「4/10」, 「40%」, 「22°」처럼 적으십시오. 앞의 값으로 두었습니다.'), true);
        this.done(() => take(pitch ? { pitch } : null));
      }, '', 'text')),
    ];
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    if (!set.rows.some((r) => r.key === this.sel)) this.sel = '';
    const at = document.activeElement;
    const nameOf = (x: Element): string | null | undefined => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    const home = at?.closest<HTMLElement>('details[data-box]')?.dataset.box;
    this.notes(set);
    this.rows(set);
    this.boxes(set);
    const put = this.button(this.old ? '넣은 표 맞추기' : '표 넣기', () => void this.app.run('STEELQTY', this.old ? 'S' : 'T'), true);
    const csv = this.button('CSV로 저장', () => this.save(set, 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, 'xlsx'));
    put.disabled = csv.disabled = xlsx.disabled = !set.rows.length;
    put.hidden = this.app.viewOnly;
    this.acts.replaceChildren(put, csv, xlsx);
    // 누른 단추가 없어졌으면 그 칸의 머리로, 칸도 없으면 닫기로: 초점이 판 밖으로 떨어지면 Esc가 듣지 않는다
    if (name) ([...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name) ?? this.el.querySelector<HTMLElement>(home ? `details[data-box="${home}"]>summary` : '.rq-head button') ?? this.el.querySelector<HTMLElement>('.rq-head button'))?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
    void set.tableLate().then((late) => {
      if (this.set !== set || late === this.old) return;
      this.old = late;
      this.render();
    });
  }
  /** 고른 부재 */
  private memberIn = (set: SteelQty): Member | null => (this.at ? (set.read.members.find((m) => ((c) => Math.hypot(c.x - this.at!.x, c.y - this.at!.y) * set.k < 5)(set.back(spotOf(m)))) ?? null) : null);

  private notes(set: SteelQty): void {
    const p = (text: string, cls = '', ...more: Node[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const { faults, read, schedule, cfg } = set;
    const t = set.total();
    let more = false;
    const spots = (say: string, list: readonly { text: string; go: () => void }[], cls = 'bad'): HTMLElement => {
      if (list.length > PAGE) more = true;
      return p(`${say} ${list.length}`, cls, document.createTextNode(' '), ...list.slice(0, this.all ? Infinity : PAGE).map((x) => h('button', { type: 'button', translate: 'no', 'aria-label': `${say} ${x.text}`, onclick: x.go }, x.text)));
    };
    const by = (Object.keys(WHY) as Why[]).flatMap((why) => ((l) => (l.length ? [spots(uiText(WHY[why]), l.map((f) => ({ text: f.was ? `${f.name} ${f.was}` : f.name, go: () => this.spot(set, [f.at], f.h ? [f.h] : []) })))] : []))(faults.filter((f) => f.why === why)));
    const ge = t.least || t.short ? '\u2265 ' : '';
    const on = set.layers.some((l) => l.wall);
    const dark = set.rows.filter((r) => r.dark === 'thin').map((r) => `${r.name}(${r.spec!.section.key})`);
    const odd = set.odd();
    const free = read.members.filter((m) => m.name && !m.pts).reduce((n, m) => n + m.ends.filter((e) => e === 'free').length, 0);
    const unslanted = set.rows.filter((r) => !r.post && r.sloped < r.list.length);
    const shut = this.said.querySelector('details');
    this.said.replaceChildren(
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「셀 것」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(this.old ? [p(uiText('넣은 표가 지금의 평면이나 값과 다릅니다.'), 'bad')] : []),
      ...(schedule.list.length ? [p(uiFill('일람표에서 부호 {0}개의 규격을 읽었습니다.', String(new Set(schedule.list.map((e) => e.name)).size)), 'dim')] : []),
      ...(set.rows.length || read.members.length ? [] : [p(uiText(on ? '철골의 도면층에서 부재를 찾지 못했습니다. 「셀 것」에서 철골을 그린 도면층을 고르십시오.' : '철골을 그린 도면층을 이름으로 찾지 못했습니다. 「셀 것」에서 고르십시오.'), 'bad')]),
      ...(set.rows.length ? [p(uiFill('철골 {0} kg', ge + fixed(t.kg, 1)) + (cfg.extra ? ` \u00b7 ${uiFill('이음 · 볼트 · 거싯의 몫 {0} %까지 {1} kg', String(cfg.extra), ge + fixed(t.all, 1))}` : '') + (t.skin === null ? '' : ` \u00b7 ${(t.least || t.bald ? '\u2265 ' : '') + fixed(t.skin, 2)} m²`))] : []),
      ...(t.short ? [p(uiText(SHORT), 'dim')] : []),
      ...(cfg.extra === null && set.rows.length ? [p(uiText('이음 \u00b7 볼트 \u00b7 거싯은 들지 않았습니다. 「무게와 넓이」에 몫을 넣으십시오.'), 'dim')] : []),
      ...(faults.length || set.bare.length || set.blank.length ? [p(uiText('세지 않은 것은 합계에 없습니다. 누르면 그 자리로 갑니다.'), 'dim')] : []),
      ...by,
      ...(set.bare.length ? [spots(`${uiText('부호가 없어 세지 않은 부재')} ${fixed(set.bareLong(), 2)} m /`, set.bare.map((i, n) => ({ text: String(n + 1), go: () => this.one(set, read.members[i]!) })))] : []),
      ...(set.blank.length ? [spots(uiText('부호가 없어 세지 않은 기둥'), set.blank.map((i, n) => ({ text: String(n + 1), go: () => this.spot(set, read.posts[i]!.ring.map(set.back), read.posts[i]!.on) })))] : []),
      ...(set.rows.some((r) => r.dark === 'tall') ? [p(uiText('기둥의 길이는 평면에 없습니다. 「셀 것」에 기둥의 길이를 넣으십시오.'), 'bad')] : []),
      ...(dark.length ? [p(`${uiText('두께가 적히지 않아 무게를 모르는 규격. 줄을 눌러 1 m의 무게를 넣으십시오.')} ${dark.join(', ')}`, 'bad')] : []),
      ...(odd.length ? [p(`${uiText('넣은 1 m의 무게가 이름의 치수에서 셈한 것과 2 %를 넘게 다름')}: ${odd.map((o) => `${o.key} ${o.off > 0 ? '+' : '\u2212'}${fixed(Math.abs(o.off) * 100, 1)} %`).join(', ')}`, 'bad')] : []),
      ...(t.bald ? [p(uiText('이름에 치수가 없어 칠하는 넓이를 모르는 규격이 있습니다. 줄을 눌러 1 m에 칠하는 넓이를 넣으십시오.'), 'bad')] : []),
      ...(free ? [p(uiFill('받치는 것이 없어 그린 데까지 센 끝 {0}. 기둥의 도면층이 꺼져 있거나 떼어 그린 거리가 더 길면 모자랍니다.', String(free)), 'dim')] : []),
      ...(unslanted.length ? [p(`${uiText(FLAT)} ${uiText('지붕보와 가새는 줄을 눌러 높이 차나 물매를 넣으십시오.')}`, 'dim')] : []),
      ...(read.folded || read.twice > 1 || read.grown || set.off.length ? [p([...(read.folded ? [uiFill('두 줄을 하나로 본 부재 {0}', String(read.folded))] : []), ...(read.twice > 1 ? [uiFill('겹쳐 그려 한 번만 센 길이 {0} m', fixed(read.twice / 1000, 2))] : []), ...(read.grown ? [uiFill('받치는 데까지 늘인 끝 {0}', String(read.grown))] : []), ...(set.off.length ? [uiFill('철골이 아니라고 한 부재 {0}', String(set.off.length))] : [])].join(' \u00b7 '), 'dim')] : []),
      ...(more && !this.all ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '셈한 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }

  private rows(set: SteelQty): void {
    const cols = ['부호', '개수', '참길이(m)', '무게(kg)', ...(set.cfg.skin ? ['넓이(m²)'] : [])];
    const line = (r: SteelRow): HTMLElement[] => {
      const on = this.sel === r.key;
      const spec = r.spec ? sectionText(r.spec) : '?';
      return [
        h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(on), 'aria-label': `${r.name} ${spec}`, onclick: () => this.pick(set, r) }, r.name), ...(spec === r.name ? [] : [h('small', {}, spec)])), h('td', {}, String(r.n)), h('td', {}, r.run === null ? '?' : fixed(r.run, 2)), h('td', {}, r.kg === null ? '?' : (r.short ? '≥\u00a0' : '') + fixed(r.kg, 1)), ...(set.cfg.skin ? [h('td', {}, r.skin === null ? '?' : fixed(r.skin, 2))] : [])),
        ...(on ? [h('tr', { class: 'on' }, h('td', { colspan: String(cols.length) }, this.detail(set, r)))] : []),
      ];
    };
    this.body.hidden = !set.rows.length;
    this.body.replaceChildren(h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, uiText(c))))), h('tbody', {}, ...set.rows.flatMap(line))));
  }
  /** 고른 줄: 규격의 값과 기운 것의 값, 부재마다의 단추 */
  private detail(set: SteelQty, r: SteelRow): HTMLElement {
    const { cfg, read } = set;
    const s = r.spec?.section ?? null;
    const given = s ? (cfg.given[s.key] ?? {}) : {};
    const unit = set.unitOf(r);
    const put = (to: Parameters<SteelQty['give']>[1]): void => this.done(() => set.give(s!.key, to));
    const now = this.memberIn(set);
    return h('div', { class: 'rq-said' },
      ...(s ? [
        h('p', {}, unit === null ? uiText('1 m의 무게를 모릅니다.') : uiFill(given.kg !== undefined ? '1 m의 무게 {0} kg (넣은 값)' : s.given !== null ? '1 m의 무게 {0} kg (이름에 적힌 값)' : given.r !== undefined ? '1 m의 무게 {0} kg (이름의 치수와 넣은 반지름에서 셈함)' : '1 m의 무게 {0} kg (이름의 치수에서 셈함)', fixed(unit, 3))),
        this.field(uiText('표준의 1 m의 무게(kg)'), this.number(given.kg ?? null, LIMITS.kg, (v) => put({ kg: v ?? undefined }))),
        ...(given.kg === undefined && s.given === null && !s.built && !s.thin && ['H', 'T', 'C', 'L'].includes(s.shape) ? [this.field(uiText('모서리의 둥근 데의 반지름(mm)'), this.number(given.r ?? null, LIMITS.r, (v) => put({ r: v ?? undefined })))] : []),
        ...(cfg.skin ? [this.field(uiText('1 m에 칠하는 넓이(m²)'), this.number(given.skin ?? null, LIMITS.skin, (v) => put({ skin: v ?? undefined })))] : []),
      ] : [this.field(uiFill('{0}의 규격', r.name), this.typing(set, r.name))]),
      ...(r.post ? [] : this.slopes(cfg.slopes[r.name] ?? {}, (to) => set.slope(r.name, to)).map((x) => (x.querySelector('span')!.replaceChildren(uiText(x.querySelector('span')!.textContent!)), x))),
      ...(r.post ? [] : [h('p', {}, ...r.list.slice(0, this.all ? Infinity : 3 * PAGE).map((i, n) => ((m) => h('button', { type: 'button', 'aria-pressed': String(m === now), 'aria-label': `${r.name} ${n + 1}`, onclick: () => this.one(set, m) }, String(n + 1)))(read.members[i]!)))]));
  }
  /** 규격을 적는 칸 */
  private typing(set: SteelQty, name: string): HTMLInputElement {
    return this.input(set.cfg.typed[name] ?? '', (text, back) => {
      if (!set.type(name, text)) return back(), this.tell(uiText('읽지 못한 규격입니다. 「H-400×200×8×13」처럼 적으십시오.'), true);
      this.result.hidden = true;
      this.render();
    }, 'H-400×200×8×13', 'text');
  }

  private boxes(set: SteelQty): void {
    const { cfg } = set;
    const open = new Map([...this.forms.querySelectorAll<HTMLDetailsElement>(':scope>details')].map((d) => [d.dataset.box!, d.open]));
    const box = (key: string, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', 'data-box': key, ...((open.get(key) ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const floors = set.schedule.list.some((e) => e.floors);
    const lost = [...new Set(set.faults.filter((f) => f.why === 'name').map((f) => f.name)), ...Object.keys(cfg.typed)].filter((n, i, l) => l.indexOf(n) === i);
    const layers = [...set.layers].sort((a, b) => +b.wall - +a.wall);
    const shown = this.all ? layers : layers.slice(0, Math.max(2 * PAGE, layers.filter((l) => l.wall).length));
    const member = this.memberIn(set);
    const names = set.names();
    this.forms.replaceChildren(
      ...(lost.length ? [box('typed', true, '일람표에 없는 부호의 규격', ...lost.slice(0, this.all ? Infinity : 2 * PAGE).map((n) => h('label', { class: 'rq-field' }, own(n), this.typing(set, n))))] : []),
      ...(member ? [box('member', true, '고른 부재', ...this.memberOf(set, member, names))] : []),
      box('count', !set.rows.length || floors || set.rows.some((r) => r.dark === 'tall'), '셀 것',
        ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[4, 5, 6, 1, 2].map((u): [string, string, boolean] => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr, true])], String(cfg.mm), (v) => this.to({ mm: Number(v) })))]),
        ...(floors ? [this.field('이 평면의 층(지하 1층은 -1, 지붕은 99)', this.number(cfg.floor, LIMITS.floor, (floor) => this.to({ floor }), { whole: true }))] : []),
        this.field('기둥의 길이(mm)', this.number(cfg.tall, LIMITS.tall, (tall) => this.to({ tall }))),
        this.field('같은 층의 수', this.number(cfg.times, LIMITS.times, (v) => this.to({ times: v ?? 1 }), { whole: true })),
        h('p', { class: 'dim' }, own(uiText(cfg.area ? '두른 네모 안의 철골만 셉니다.' : '모형의 철골을 모두 셉니다. 층마다의 평면이나 입면이 나란히 있으면 하나를 두르십시오.'))),
        h('div', { class: 'rq-row' }, this.button('셀 평면 두르기', () => void this.app.run('STEELQTY', 'AREA')), ...(cfg.area ? [this.button('모두 세기', () => this.to({ area: null }))] : [])),
        h('p', { class: 'dim' }, '철골을 그린 도면층'),
        ...shown.map((l) => {
          const c = h('input', { type: 'checkbox' }) as HTMLInputElement;
          c.checked = l.wall;
          c.addEventListener('change', () => this.to({ layers: set.layers.filter((o) => (o.key === l.key ? c.checked : o.wall)).map((o) => o.key) }));
          return h('div', { class: 'rq-line' }, h('label', {}, c, own(set.st.layers.get(l.key)?.name ?? set.st.doc.layers.get(l.key)?.name ?? l.key)));
        }),
        ...(layers.length > shown.length ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
        ...(cfg.layers ? [this.button('이름으로 다시 고르기', () => this.to({ layers: null }))] : [])),
      box('long', false, '길이를 재는 법',
        this.field('부재의 끝', this.select([['heart', '받치는 것의 심까지'], ['face', '기둥의 겉과 받치는 보의 웨브까지']], cfg.joint, (v) => this.to({ joint: v as SteelCfg['joint'] }))),
        this.field('기둥을 지나는 보', this.select([['cut', '기둥마다 끊음'], ['run', '이어진 것으로 봄']], cfg.through, (v) => this.to({ through: v as SteelCfg['through'] }))),
        this.field('떼어 그린 끝을 잇는 거리(mm)', this.number(cfg.reach, LIMITS.reach, (v) => this.to({ reach: v ?? 300 }))),
        this.check('플랜지의 폭만큼 떨어진 두 줄을 한 부재로 봄', cfg.pair, (pair) => this.to({ pair }))),
      box('weight', false, '무게와 넓이',
        this.field('이음 \u00b7 볼트 \u00b7 거싯의 몫(%)', this.number(cfg.extra, LIMITS.extra, (extra) => this.to({ extra }))),
        this.field('칠하거나 덮는 면', this.select([['', '셈하지 않음'], ['all', '겉을 모두'], ['top', '겉에서 윗면을 뺌'], ['wrap', '네모로 두름'], ['wrapTop', '네모로 두르고 윗면을 뺌']], cfg.skin ?? '', (v) => this.to({ skin: (v || null) as SteelCfg['skin'] }))),
        h('p', { class: 'dim' }, '윗면은 바닥판에 닿는 면입니다. 칠이나 내화피복의 두께와 어느 면에 해야 하는지는 말하지 않습니다.')),
      ...(set.rows.some((r) => r.spec) ? [box('stock', false, '정척에서 자르기', ...this.stock(set))] : []),
    );
  }
  /** 정척에서 자르는 가락 수와 차례 */
  private stock(set: SteelQty): HTMLElement[] {
    const { stock } = set.cfg;
    const put = (to: Partial<SteelCfg['stock']>): void => this.to({ stock: { ...stock, ...to } });
    const bars = (none: string): [string, string, boolean?][] => [['', none], ...BARS.map((b): [string, string, boolean] => [String(b), `${b / 1000} m`, true])];
    const list = set.stocks();
    const waste = (s: Stocked): string => fixed(100 * (1 - s.used / (s.n * s.bar || 1)), 1);
    const line = (x: (typeof list)[number]): HTMLElement[] => {
      const { key } = x.section;
      const g = x.got;
      const pick = this.select(bars('함께 쓰는 길이'), String(stock.each[key] ?? ''), (v) => put({ each: Object.fromEntries([...Object.entries(stock.each).filter(([k]) => k !== key), ...(v ? [[key, Number(v)] as const] : [])]) }));
      pick.setAttribute('aria-label', uiFill('{0}의 시킬 길이', key));
      const many = (s: Stocked): string => `${s.over.length ? '\u2265 ' : ''}${s.n}`;
      return [
        h('label', { class: 'rq-field' }, own(key), pick),
        ...(g ? [h('p', {}, own([uiFill('{0} m {1}가락', String(g.bar / 1000), (x.dark || g.over.length ? '\u2265 ' : '') + String(g.n)), ...(g.n ? [uiFill('버리는 몫 {0} %', waste(g))] : []), ...(g.n ? [uiText(g.sure ? '이보다 적은 가락으로는 자를 수 없음' : '더 적은 가락으로 자를 수 있을지 모름')] : []), ...(g.joints ? [uiFill('이어 쓴 부재 {0} · 이음 {1}', String(g.joined), String(g.joints))] : [])].join(' \u00b7 ')))] : [h('p', { class: 'dim' }, '시킬 길이를 고르십시오.')]),
        ...(g?.over.length ? [h('p', { class: 'bad' }, own(`${uiText('정척보다 길어 넣지 못한 부재')}: ${g.over.map((p) => pieceText(p, key)).join(', ')}`))] : []),
        ...(x.dark ? [h('p', { class: 'bad' }, own(uiText('기둥의 길이를 넣지 않아 이 규격의 기둥은 들지 않았습니다.')))] : []),
        h('details', { 'data-box': `stock ${key}`, ...([...this.forms.querySelectorAll<HTMLDetailsElement>('details[open]')].some((d) => d.dataset.box === `stock ${key}`) ? { open: true } : {}) }, h('summary', { translate: 'no' }, `${key} \u00b7 ${uiText('자르는 차례')}`),
          ...(g?.cuts.length ? [h('ul', { translate: 'no' }, ...g.cuts.map((c) => h('li', {}, `${c.n} \u00d7 (${c.list.map((p) => pieceText(p, key)).join(' + ')}) \u2014 ${uiFill('남는 토막 {0} mm', fixed(c.left, 0))}`)))] : []),
          h('p', {}, own(`${uiText('길이마다')}: ${set.compare(key).map((s) => `${s.bar / 1000} m ${many(s)} (${s.n ? waste(s) : '-'} %)`).join(', ')}`))),
      ];
    };
    return [
      this.field('톱날의 폭(mm)', this.number(stock.saw, LIMITS.saw, (saw) => put({ saw }))),
      this.field('한 가락에서 못 쓰는 끝(mm)', this.number(stock.trim, LIMITS.trim, (trim) => put({ trim }))),
      this.field('시킬 길이', this.select(bars('정하지 않음'), String(stock.bar ?? ''), (v) => put({ bar: v ? Number(v) : null }))),
      this.check('정척보다 긴 부재는 이어 씀', stock.splice, (splice) => put({ splice })),
      ...(stock.saw === null || stock.trim === null ? [h('p', { class: 'dim' }, '톱날의 폭과 못 쓰는 끝을 넣으면 규격마다 몇 가락이 드는지 셉니다. 없으면 0을 넣으십시오.')] : list.flatMap(line)),
      h('p', { class: 'dim' }, '토막의 길이는 위에서 잰 참길이입니다. 심에서 심까지로 재면 실제로 자르는 길이보다 깁니다. 이음의 자리와 이음에 드는 길이는 말하지 않습니다.'),
    ];
  }
  /** 고른 부재 하나: 이름과 기운 값 */
  private memberOf(set: SteelQty, m: Member, names: readonly string[]): HTMLElement[] {
    const o = set.ownOf(m);
    const name = o?.name ?? m.name;
    const t = set.trueOf(m, name);
    const bare = set.bare.length;
    return [
      h('p', {}, own(`${name || uiText('부호 없음')} \u00b7 ${uiFill('평면의 길이 {0} mm, 참길이 {1} mm', fixed(m.long, 0), fixed(t.long, 0))} \u00b7 ${m.ends.map((e) => uiText(ENDS[e])).join(' / ')}`)),
      this.field('이 부재의 부호', this.select([['', m.name || '부호 없음', !!m.name], ...names.filter((n) => n !== m.name).map((n): [string, string, boolean] => [n, n, true])], o?.name ?? '', (v) => this.done(() => set.own(m, { name: v || undefined, off: undefined })))),
      ...(o?.name && bare ? [h('div', { class: 'rq-row' }, own(uiFill('부호가 없는 부재가 {0}개 더 있습니다.', String(bare))), ((b) => (b.setAttribute('translate', 'no'), b))(this.button(uiFill('모두 {0}(으)로', o.name), () => this.done(() => set.ownAll(set.bare.map((i) => set.read.members[i]!), { name: o.name })))))] : []),
      ...this.slopes(o ?? {}, (to) => set.own(m, { rise: to?.rise, pitch: to?.pitch })),
      ...(set.cfg.slopes[name] && o?.rise === undefined && !o?.pitch ? [this.check('이 부재는 기울지 않음', !!o?.flat, (on) => this.done(() => set.own(m, { flat: on || undefined })))] : []),
      this.check('철골이 아니므로 세지 않음', !!o?.off, (on) => this.done(() => set.own(m, { off: on || undefined }))),
    ];
  }

  private save(set: SteelQty, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    const sheet = set.csv(uiText);
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_철골물량.csv', stem));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i < 2 ? 26 : 15)), uiText('철골 물량표'), { cols: new Set(sheet.columns.flatMap((_, i) => (i > 1 ? [i] : []))), places: 3 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_철골물량.xlsx', stem)));
  }

  /** 줄을 누르면 그 부호의 객체들을 고르고 판에 가리지 않게 보인다. 다시 누르면 푼다 */
  private pick(set: SteelQty, r: SteelRow): void {
    [this.sel, this.at] = [this.sel === r.key ? '' : r.key, null];
    this.render();
    if (!this.sel) return;
    this.choose(set, set.handles(r));
    this.go(r.list.flatMap((i) => (r.post ? set.read.posts[i]!.ring : ((m) => m.pts ?? [m.a, m.b])(set.read.members[i]!)).map(set.back)));
  }
  private one(set: SteelQty, m: Member): void {
    const c = set.back(spotOf(m));
    this.at = this.at && Math.hypot(this.at.x - c.x, this.at.y - c.y) * set.k < 5 ? null : c;
    // 열어 둔 부호의 것이 아니면 그 부호는 푼다
    if (this.at && !set.rows.some((r) => r.key === this.sel && !r.post && r.list.some((i) => set.read.members[i] === m))) this.sel = '';
    this.render();
    if (this.at) this.forms.querySelector('details[data-box="member"]')?.scrollIntoView?.({ block: 'nearest' });
    this.choose(set, m.on.map((x) => x.split('/')[0]!));
    this.go((m.pts ?? [m.a, m.b]).map(set.back));
  }
  private spot(set: SteelQty, pts: readonly Vec2[], list: readonly string[]): void {
    this.choose(set, list.map((x) => x.split('/')[0]!));
    this.go(pts);
  }
  private choose(set: SteelQty, list: readonly string[]): void {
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
    const { members, posts } = set.read;
    const [blue, green, red] = dark ? ['#5aaaff', '#57d68d', '#ff7a6b'] : ['#1959c8', '#1c7f45', '#c0321f'];
    const draw = (pts: readonly Vec2[], color: string, wide: number, shut = false, dash: number[] = []): void => {
      g.beginPath();
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(W(p.x, p.y)));
      if (shut) g.closePath();
      [g.strokeStyle, g.lineWidth] = [color, wide];
      g.setLineDash(dash);
      g.stroke();
    };
    const path = (m: Member): Vec2[] => (m.pts ?? [m.a, m.b]).map(set.back);
    const row = set.rows.find((r) => r.key === this.sel);
    const now = this.memberIn(set);
    g.save();
    [g.lineJoin, g.lineCap] = ['round', 'butt'];
    for (const r of set.rows) {
      const on = r === row;
      g.globalAlpha = !row || on ? 0.9 : 0.35;
      for (const i of r.list) r.post ? draw(posts[i]!.ring.map(set.back), on ? green! : blue!, on ? 3 : 1.5, true) : draw(path(members[i]!), on ? green! : blue!, on ? 4 : 2.5);
    }
    g.globalAlpha = 1;
    for (const i of set.bare) draw(path(members[i]!), red!, 3, false, [8, 5]);
    for (const i of set.blank) draw(posts[i]!.ring.map(set.back), red!, 2.5, true, [8, 5]);
    if (now) draw(path(now), green!, 7);
    for (const f of set.faults) {
      const q = W(f.at.x, f.at.y);
      g.beginPath();
      g.arc(q.x, q.y, 11, 0, 2 * Math.PI);
      [g.strokeStyle, g.lineWidth] = [red!, 2];
      g.setLineDash([]);
      g.stroke();
    }
    if (set.cfg.area) ((a) => draw([{ x: a[0], y: a[1] }, { x: a[2], y: a[1] }, { x: a[2], y: a[3] }, { x: a[0], y: a[3] }], green!, 1.5, true, [6, 4]))(set.cfg.area);
    g.restore();
  }
}
const HOW = [
  '철골의 도면층에 그린 선이 부재입니다. 두 줄로 그린 것은 사이가 적힌 규격의 플랜지 폭과 같을 때 하나로 봅니다. 겹쳐 그린 것은 한 번만 셉니다.',
  '부재는 기둥에서 기둥까지가 하나입니다. 다른 부재를 지나간 선은 끊지 않고, 거기서 맞대어 그린 것은 저마다 하나입니다.',
  '끝이 기둥이나 다른 부재의 앞 가까이에서 멈췄으면 거기까지로 셉니다. 받치는 것이 없으면 그린 데까지입니다.',
  '부호는 글과 나란한 가장 가까운 부재의 것이고, 지시선이 있으면 그 끝의 부재의 것입니다. 둘이 비슷하게 가까우면 고르지 않습니다.',
  '1 m의 무게는 이름의 치수로 그린 단면의 넓이에 7,850 kg/m³를 곱한 것입니다. 압연한 H \u00b7 T \u00b7 C \u00b7 L은 모서리의 둥근 데가 빠져 표준보다 적고, 네모관과 립이 있는 C는 귀를 직각으로 보아 조금 많습니다. 표준의 무게를 넣으면 그것을 씁니다.',
  'W16×36처럼 미국의 이름은 뒤의 수가 1 ft의 무게(lb)이고, W410×60처럼 앞의 수가 100이 넘으면 1 m의 무게(kg)입니다.',
  '칠하는 넓이는 단면의 둘레에 참길이를 곱한 것입니다. 관은 바깥만이고, 만나는 데와 끝의 면은 빼거나 더하지 않습니다.',
  '부재가 버티는지, 접합이 맞는지, 내화피복이 얼마나 두꺼워야 하는지는 보지 않습니다.',
];
