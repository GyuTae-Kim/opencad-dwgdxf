/**
 * 조도 계산의 판과 화면의 그림(ROOMLIGHT — 823차). 셈은 light.ts와 edit/light. 판의 꼴은 배관 · 배선 수량(runqty-ui.ts)과 같다
 *  - 방마다 놓은 등과 드는 등, 평균과 가장 어두운 점을 보인다. 줄을 누르면 그 방의 식과 점마다의 밝기를 보이고, 드는 개수를 늘어놓은 자리를 미리 보인다
 *  - 비어 있는 값을 방마다 말한다. 앱이 채우지 않는다
 *  - 도면은 등이나 표를 넣거나 맞출 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { toCsv } from '../edit/extract';
import type { Seen } from '../edit/light/calc';
import { type IesBad, foldOf, readIes } from '../edit/light/ies';
import { LEVELS, type Lamp, type LightCfg, RANGE, type RoomSet } from '../edit/light/mark';
import { fixed } from '../edit/points/frame';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { pickFiles } from './drawingfiles';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { keepIes } from './iesstore';
import { type Kind, LACKS, type Lack, type RoomLight, type RoomLights, isoText, lightsOf, watts } from './light';
import { lightCells, lightCsv } from './lightfile';
import { RUN_STYLE, onTop } from './runqty-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const PAGE = 12;
const panels = new WeakMap<App, LightPanel>();
const lx = (v: number | null | undefined): string => (v === null || v === undefined ? '' : fixed(v, v < 10 ? 1 : 0));

/** ROOMLIGHT: arg는 판의 단추가 준다 — PICK 방의 둘레 고르기, P 고른 방에 등 넣기, P! 그 방의 등을 걷고 넣기, A 빈 방 모두에 넣기, N 등의 블록 만들기, L 같은 밝기의 선 넣기, L0 넣은 선 지우기, T 표 넣기, S 넣은 것 맞추기 */
export async function roomLight(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new LightPanel(app);
  panels.set(app, panel);
  const act = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  await app.ensureScene(st, MODEL_SPACE);
  const live = (): boolean => app.active === st && !ctx.signal?.aborted;
  if (!live()) return;
  const set = await lightsOf(app, st);
  if (!live()) return;
  if (!act) return panel.show(set);
  // 도면에서 고르는 동안에는 작은 화면에서 판을 접는다
  panel.asking(act === 'PICK' || act === 'T');
  try {
    if (act === 'PICK') {
      const list = await ctx.getSelection('방의 둘레 선택(닫힌 도형이나 이어진 선, 안의 기둥도 함께):', { noPickfirst: true });
      if (list.length && live()) await panel.picked(set, list);
    } else if (act === 'P' || act === 'P!' || act === 'A') panel.place(ctx, set, act);
    else if (act === 'N') panel.make(ctx, set);
    else if (act === 'L' || act === 'L0') panel.iso(ctx, set, act === 'L0');
    else if (act === 'T') await panel.table(ctx, set);
    else if (act === 'S') await panel.refit(ctx, set);
  } finally {
    panel.asking(false);
  }
}

class LightPanel {
  private el: HTMLElement | null = null;
  private set: RoomLights | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly body = h('div', { class: 'rq-scroll' });
  private readonly detail = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly acts = h('div', { class: 'rq-acts' });
  /** 고른 방의 번호 */
  private sel = 0;
  /** 늘어놓은 자리로 낸 밝기를 보인다 */
  private plan = false;
  private all = false;
  private old = false;
  /** 새 등 블록의 크기(mm) */
  private fresh: { w: number | null; d: number | null } = { w: null, d: null };
  /** 조명률 표를 적는 칸들: 다시 그려도 적던 글이 남는다 */
  private readonly pads = new Map<string, HTMLTextAreaElement>();

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '조도 계산' }, h('div', { class: 'rq-head' }, h('h2', {}, '조도 계산'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.detail, this.forms), this.acts);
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
  show(set: RoomLights): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.sel, this.plan, this.all, this.old] = [0, false, false, false];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.lights = (q) => this.paint(q);
    this.render();
    this.look(set);
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.lights = null;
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
  private look(set: RoomLights): void {
    if (!set.putAny) return void (this.old = false);
    void set.tablesLate().then((n) => {
      const old = n > 0 || set.isoLate();
      if (this.set !== set || this.old === old) return;
      this.old = old;
      this.render();
    });
  }

  // --- 명령에서 부르는 것 -----------------------------------------------------------------

  async picked(set: RoomLights, list: readonly string[]): Promise<void> {
    if (this.set !== set) this.show(set);
    const n = await set.pick(list);
    if (this.set !== set) return;
    this.changed();
    const { bad } = set.read;
    const why = [...(bad.open ? [uiFill('닫히지 않은 것 {0}개', String(bad.open))] : []), ...(bad.self ? [uiFill('저를 가로지르는 것 {0}개', String(bad.self))] : []), ...(bad.over ? [uiFill('다른 것과 일부만 겹친 것 {0}개', String(bad.over))] : [])].join(', ');
    this.tell((n ? uiFill('고른 둘레로 방 {0}개를 더했습니다.', String(n)) : uiText('고른 것에서 방의 둘레를 찾지 못했습니다.')) + (why ? ` ${why}.` : ''), !n || !!why);
  }
  place(ctx: CommandContext, set: RoomLights, act: 'P' | 'P!' | 'A'): void {
    const r = this.room(set);
    const list = act === 'A' ? set.used : r ? [r] : [];
    const n = set.place(ctx, list, act === 'P!');
    const { kept } = set;
    const text = [
      n ? uiFill('등 {0}개를 넣었습니다.', String(n)) : uiText('넣은 등이 없습니다.'),
      ...(kept.full ? [uiFill('다른 등이 이미 있는 방 {0}개는 두었습니다.', String(kept.full))] : []), ...(kept.short ? [uiFill('방 {0}개는 놓을 데가 모자라 드는 개수보다 적습니다.', String(kept.short))] : []),
      ...(kept.locked ? [uiFill('잠긴 도면층의 등 {0}개를 걷을 수 없어 그 방에는 넣지 않았습니다.', String(kept.locked))] : []), ...(kept.nested ? [uiFill('다른 블록 속의 등 {0}개를 걷을 수 없어 그 방에는 넣지 않았습니다.', String(kept.nested))] : []),
    ].join(' ');
    if (this.set !== set) return ctx.print(text);
    this.plan = false;
    void set.load().then(() => {
      if (this.set !== set) return;
      this.changed();
      this.tell(text, !n || kept.short + kept.locked + kept.nested > 0);
    });
  }
  make(ctx: CommandContext, set: RoomLights): void {
    if (this.fresh.w === null) return ctx.print('등의 폭을 넣으십시오.', 'err');
    const key = set.make(ctx, this.fresh.w, this.fresh.d);
    set.set({ lamp: key });
    if (this.set !== set) return;
    this.changed();
    this.tell(uiFill('「{0}」 블록을 만들어 넣을 등으로 정했습니다. 광속과 조명률을 넣으십시오.', key.slice(2)));
  }
  iso(ctx: CommandContext, set: RoomLights, bare: boolean): void {
    const n = set.drawIso(ctx, bare);
    const { locked } = set.kept;
    const held = bare ? 0 : set.isoHeld;
    const text = [
      locked ? uiFill('잠긴 도면층에 앞에 넣은 선과 글 {0}개가 있어 바꾸지 않았습니다.', String(locked)) : n ? uiFill('같은 밝기의 선 {0}개를 넣었습니다. 등이나 값을 고친 뒤 「넣은 것 맞추기」를 누르면 지금의 것으로 바꿉니다.', String(n)) : uiText(bare ? '넣은 선을 지웠습니다.' : set.cfg.iso.length ? '그 밝기를 지나는 데가 없습니다.' : '선을 그을 밝기를 넣으십시오.'),
      ...(held ? [uiFill('점마다의 밝기를 내지 못한 방 {0}개에는 긋지 않았습니다.', String(held))] : []),
    ].join(' ');
    if (this.set !== set) return ctx.print(text);
    void set.load().then(() => {
      if (this.set !== set) return;
      this.old = false;
      this.changed();
      this.tell(text, !!locked || !!held || (!bare && !n));
    });
  }
  async table(ctx: CommandContext, set: RoomLights): Promise<void> {
    if (!set.used.length) return ctx.print('표에 넣을 방이 없습니다.', 'err');
    if (!(await set.insertTable(ctx))) return;
    this.old = false;
    if (this.set !== set) return;
    this.changed();
    this.tell(uiText('조도 계산의 표를 넣었습니다. 도면이나 값을 고친 뒤 「넣은 것 맞추기」를 누르면 지금의 것으로 바꿉니다.'));
  }
  async refit(ctx: CommandContext, set: RoomLights): Promise<void> {
    const n = await set.refit(ctx);
    const { locked } = set.kept;
    const text = [...(locked ? [uiFill('잠긴 도면층에 앞에 넣은 선과 글 {0}개가 있어 바꾸지 않았습니다.', String(locked))] : []), uiText(n ? '넣은 것을 지금에 맞췄습니다.' : '바꿀 것이 없습니다.')].join(' ');
    if (this.set !== set) return ctx.print(text);
    this.old = false;
    this.changed();
    this.tell(text, !!locked);
  }

  // --- 칸 ---------------------------------------------------------------------------------

  private run(arg: string): void {
    void this.app.run('ROOMLIGHT', arg);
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
  private field(label: string, control: HTMLElement): HTMLElement {
    return h('label', { class: 'rq-field' }, h('span', {}, label), control);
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
  /** 같은 밝기의 선을 그을 밝기들 */
  private levels(set: RoomLights): HTMLInputElement {
    const shown = set.cfg.iso.map(isoText).join(' ');
    const i = h('input', { type: 'text', inputmode: 'text', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: shown }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const list = [...new Set(i.value.split(/[\s;/]+|,(?=\s|$)/).filter(Boolean).map(parseDecimal))].sort((a, b) => a - b);
      const [lo, hi] = RANGE.iso;
      if (list.length <= LEVELS && list.every((v) => v >= lo && v <= hi)) return void (list.map(isoText).join(' ') !== shown && this.to({ iso: list }));
      i.value = shown;
      this.tell(uiFill('{0}에서 {1} 사이의 수를 {2}개까지 넣으십시오. 앞의 값으로 두었습니다.', String(lo), String(hi), String(LEVELS)), true);
    });
    return i;
  }
  private check(label: string | HTMLElement, on: boolean, change: (on: boolean) => void): HTMLElement {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = on;
    i.addEventListener('change', () => change(i.checked));
    return h('div', { class: 'rq-line' }, h('label', {}, i, typeof label === 'string' ? h('span', {}, label) : label));
  }
  private to(cfg: Partial<LightCfg>): void {
    this.set?.set(cfg);
    this.changed();
  }
  private changed(): void {
    this.render();
    if (this.set) this.look(this.set);
  }
  private room = (set: RoomLights): RoomLight | undefined => set.rooms.find((r) => r.room.no === this.sel);
  private lackText = (l: readonly Lack[]): string => l.map((x) => uiText(LACKS[x])).join(', ');

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    const at = document.activeElement;
    const nameOf = (x: Element): string | null | undefined => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    if (!this.room(set)) [this.sel, this.plan] = [0, false];
    this.notes(set);
    this.rows(set);
    this.chosen(set);
    this.boxes(set);
    const none = !set.used.length;
    const view = this.app.viewOnly;
    const ready = set.used.filter((r) => r.need && r.lamp?.block && !set.others(r).length);
    const all = this.button('빈 방 모두에 등 넣기', () => this.run('A'));
    const table = this.button('표 넣기', () => this.run('T'), !this.old);
    const csv = this.button('CSV로 저장', () => this.save(set, 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, 'xlsx'));
    const fit = this.button('넣은 것 맞추기', () => this.run('S'), true);
    all.disabled = !ready.length;
    table.disabled = csv.disabled = xlsx.disabled = none;
    all.hidden = table.hidden = view;
    fit.hidden = view || !this.old;
    this.acts.replaceChildren(all, table, csv, xlsx, fit);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary,textarea')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
  }

  private notes(set: RoomLights): void {
    const p = (text: string, cls = '', ...more: (Node | string)[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    let hidden = false;
    const spots = (say: string, name: string, list: readonly { pts: readonly Vec2[]; tops: readonly string[] }[], cls = 'bad'): HTMLElement[] => {
      if (!list.length) return [];
      hidden ||= list.length > PAGE && !this.all;
      return [p(uiFill(say, String(list.length)), cls, ' ', ...list.slice(0, this.all ? Infinity : PAGE).map((x, i) => h('button', { type: 'button', translate: 'no', 'aria-label': uiFill(name, String(i + 1)), onclick: () => this.go(set, x.pts, x.tops) }, String(i + 1))))];
    };
    const near = (l: RoomLights['outside'][number]): { pts: Vec2[]; tops: string[] } => ({ pts: l.d.hull, tops: l.d.tops });
    const shut = this.said.querySelector('details');
    const { read, used } = set;
    // 어느 방이든 비어 있는 것. 많은 방에서 빈 것부터
    const blank = [...new Set(used.flatMap((r) => r.lacks))].sort((a, b) => used.filter((r) => r.lacks.includes(b)).length - used.filter((r) => r.lacks.includes(a)).length);
    const lights = used.reduce((n, r) => n + r.lights.length, 0);
    const [need, done] = [used.reduce((n, r) => n + (r.need?.n ?? 0), 0), used.filter((r) => r.need).length];
    this.said.replaceChildren(
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「읽을 것」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(this.old ? [p(uiText('넣은 표나 선이 지금과 다릅니다.'), 'bad')] : []),
      ...(read.rooms.length ? [p(uiText(FROM[read.from]), 'dim')] : [p(uiText('방을 찾지 못했습니다. 「방의 둘레 고르기」로 닫힌 도형을 고르거나, 방 면적표에서 방을 누르십시오.'), 'bad')]),
      h('div', { class: 'rq-row' }, this.button('방의 둘레 고르기', () => this.run('PICK')), ...(set.cfg.picks.length ? [this.button('고른 둘레 버리기', () => void this.again({ picks: [] }))] : [this.button('방 면적표 열기', () => void this.app.run('ROOMAREAS'))])),
      ...(read.bad.gone ? [p(uiFill('고른 둘레 가운데 {0}개가 지워졌습니다.', String(read.bad.gone)), 'bad')] : []),
      ...(used.length ? [p(`${uiText('방')} ${used.length} \u00b7 ${uiText('놓은 등')} ${lights}${done ? ` \u00b7 ${uiText('드는 등')} ${done < used.length ? '\u2265 ' : ''}${need}` : ''}`)] : []),
      ...(blank.length ? [p(uiFill('드는 개수를 내려면 넣으십시오: {0}', this.lackText(blank)), 'bad')] : []),
      ...spots('어느 방에도 들지 않은 등 {0}개. 셈에 들지 않았습니다.', '방 밖의 등 {0}', set.outside.map(near)),
      ...spots('같은 자리에 겹친 같은 등 {0}개는 하나로 보았습니다.', '겹친 등 {0}', set.twins.map(near)),
      ...spots('벽의 도면층에 홀로 선 직사각형이나 원 {0}개를 기둥으로 보았습니다.', '기둥으로 본 것 {0}', read.lone.map((pts) => ({ pts, tops: [] })), 'dim'),
      ...spots('기둥으로 보지 않은 안쪽 도형 {0}개. 기둥이면 방의 둘레와 함께 고르십시오.', '기둥으로 보지 않은 것 {0}', read.loose.map((pts) => ({ pts, tops: [] })), 'dim'),
      ...(set.opened.length ? [p(uiFill('속에 든 등을 하나씩 센 블록: {0}', set.opened.join(', ')), 'dim')] : []),
      ...(hidden ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '셈하는 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }
  /** 도면을 다시 읽어야 하는 값을 바꿨다 */
  private async again(cfg: Partial<LightCfg>): Promise<void> {
    const { set } = this;
    if (!set) return;
    set.set(cfg);
    await set.load();
    if (this.set === set) this.changed();
  }

  private async turn(set: RoomLights, key: string, on: boolean): Promise<void> {
    await set.light(key, on);
    if (this.set === set) this.changed();
  }

  /** 방마다의 줄 */
  private rows(set: RoomLights): void {
    this.body.hidden = !set.rooms.length;
    const td = (t: string, cls = ''): HTMLElement => h('td', { translate: 'no', ...(cls ? { class: cls } : {}) }, t);
    this.body.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ...['방', '넓이(m\u00b2)', '놓은 / 드는 등', '평균(lx)', '가장 어두운 점(lx)'].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...set.rooms.map((r) => {
      const { no, label, area } = r.room;
      const few = !!r.need && r.lights.length > 0 && r.lights.length < r.need.n;
      const dark = !!r.seen && r.lux !== null && r.seen.avg < r.lux;
      const say = r.off ? [uiText('셈하지 않음')] : [...(r.set?.lux == null ? [] : [`${uiText('바라는 밝기')} ${r.lux} lx`]), ...(few ? [uiText('드는 개수보다 적음')] : []), ...(dark ? [uiText('평균이 바라는 밝기보다 어두움')] : []), ...(r.lights.length ? [set.itemsText(r)] : [])];
      return h('tr', this.sel === no ? { class: 'on' } : {},
        h('td', {}, h('button', { type: 'button', 'aria-pressed': String(this.sel === no), translate: 'no', onclick: () => this.pick(set, r) }, label), ...(say.length ? [h('small', { translate: 'no' }, say.join(' \u00b7 '))] : [])),
        td(fixed(area, 1)), td(r.off ? '' : `${r.lights.length} / ${r.need?.n ?? '?'}`, few ? 'bad' : ''), td(lx(r.seen?.avg), dark ? 'bad' : ''), td(lx(r.seen?.min)));
    }))));
  }
  private pick(set: RoomLights, r: RoomLight): void {
    [this.sel, this.plan] = [this.sel === r.room.no ? 0 : r.room.no, false];
    this.result.hidden = true;
    this.render();
    if (this.sel) this.go(set, r.room.shape.ring, []);
  }
  /** 자리로 가고 그 객체들을 고른다 */
  private go(set: RoomLights, pts: readonly Vec2[], tops: readonly string[]): void {
    const b = pts.map(set.back).reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    if (!Number.isFinite(b.x0)) return;
    const r = 800 / set.k;
    showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
    if (tops.length) this.app.setSelection([...new Set(tops)]);
  }

  /** 고른 방: 값과 식, 점마다의 밝기, 늘어놓기 */
  private chosen(set: RoomLights): void {
    const r = this.room(set);
    this.detail.hidden = !r;
    if (!r) return;
    const { cfg } = set;
    const p = (text: string, cls = ''): HTMLElement => h('p', cls ? { class: cls } : {}, own(text));
    const put = (v: Partial<RoomSet>): void => (set.room(r, v), this.changed());
    const same = r.room.name ? set.rooms.filter((x) => x !== r && x.room.name === r.room.name).length : 0;
    if (r.off) return this.detail.replaceChildren(p(r.room.label), this.check('이 방은 셈하지 않기', true, (off) => put({ off })));
    const shared = (v: number | null): string => (v === null ? '' : String(v));
    const cols = r.lamp?.table && !('bad' in r.lamp.table) && r.lamp.table.cols.length > 1 ? r.lamp.table.cols : [];
    const n = r.need;
    const { w, now, seen } = { w: r.was, now: r.now, seen: r.seen };
    /** 앞의 값과의 차 */
    const diff = (was: number | null | undefined, v: number | null | undefined, places = 0): string => (was === null || was === undefined || v === null || v === undefined || Math.abs(v - was) < 0.5 * 10 ** -places ? '' : ` (${uiFill('앞의 값 {0}', fixed(was, places))}, ${v > was ? '+' : '\u2212'}${fixed(Math.abs(v - was), places)})`);
    const laid = this.plan ? set.layout(r) : null;
    const then = this.plan ? set.foresee(r) : null;
    const seenText = (s: Seen): string => `${uiText('평균')} ${lx(s.avg)} lx \u00b7 ${uiText('가장 어두운 점')} ${lx(s.min)} lx${s.avg > 0 ? ` \u00b7 ${uiText('최소 ÷ 평균')} ${fixed(s.min / s.avg, 2)}` : ''}${s.corner ? ` \u00b7 ${uiText('가장 어두운 귀')} ${lx(s.corner.e)} lx` : ''} \u00b7 ${uiText('점의 간격(m)')} ${fixed(r.step / 1000, 1)}`;
    const index = n && uiText(n.how === 'k' ? '실지수' : '방 공간 비');
    this.detail.replaceChildren(
      p(`${r.room.label} \u00b7 ${fixed(r.room.area, 2)} m\u00b2 \u00b7 ${uiText('둘레')} ${fixed(r.room.per, 2)} m${r.room.shape.inner.length ? ` \u00b7 ${uiFill('기둥 {0}개를 뺌', String(r.room.shape.inner.length))}` : ''}`),
      this.field('이 방의 바라는 밝기(lx)', this.number(r.set?.lux ?? null, RANGE.lux, (lux) => put({ lux }), shared(cfg.lux))),
      this.field('이 방에 넣을 등', this.select([['', '함께 쓰는 것'], ...set.kinds.filter((k) => k.on).map((k): [string, string, boolean] => [k.key, k.name, true])], r.set?.lamp ?? '', (lamp) => put({ lamp }))),
      this.field('이 방의 작업면 높이(m)', this.number(r.set?.plane ?? null, RANGE.plane, (plane) => put({ plane }), shared(cfg.plane))),
      this.field('이 방에 등을 다는 높이(m)', this.number(r.set?.hang ?? null, RANGE.hang, (hang) => put({ hang }), shared(cfg.hang))),
      ...(cols.length ? [this.field('이 방의 조명률 표의 칸', this.select([['', '함께 쓰는 것'], ...cols.map((c): [string, string, boolean] => [c, c, true])], r.set?.col ?? '', (col) => put({ col })))] : []),
      ...(same ? [h('div', { class: 'rq-row' }, this.button('이름이 같은 방에도 이 값을', () => ((k) => (this.changed(), this.tell(uiFill('이름이 같은 방 {0}개에도 같은 값을 주었습니다.', String(k)))))(set.spread(r))))] : []),
      this.check('이 방은 셈하지 않기', false, (off) => put({ off })),
      ...(n ? [
        p(`${uiText('높이')} = ${fixed(n.h + r.plane!, 2)} \u2212 ${fixed(r.plane!, 2)} = ${fixed(n.h, 2)} m \u00b7 ${index} = ${n.how === 'k' ? `2 \u00d7 ${fixed(r.room.area, 2)} \u00f7 (${fixed(n.h, 2)} \u00d7 ${fixed(r.room.per, 2)})` : `2.5 \u00d7 ${fixed(r.room.per, 2)} \u00d7 ${fixed(n.h, 2)} \u00f7 ${fixed(r.room.area, 2)}`} = ${fixed(n.index, 2)}`),
        p(`${uiText('드는 개수')} = ${r.lux} \u00d7 ${fixed(r.room.area, 2)} \u00f7 (${fixed(n.flux, 0)} \u00d7 ${fixed(n.u, 3)} \u00d7 ${n.keep}) = ${fixed(n.raw, 2)} \u2192 ${n.n}${diff(w?.need, n.n)}`),
        p(uiFill('{0}개면 평균 {1} lx(광속법)', String(n.n), lx(n.avg))),
        ...(n.end ? [p(uiText('방이 표보다 넓어 조명률은 표의 끝 줄의 값을 썼습니다. 실제보다 크지 않습니다.'), 'dim')] : []),
      ] : [p(uiFill('드는 개수를 내지 못했습니다. 빈 값: {0}', this.lackText(r.lacks)), 'bad'), ...(r.lacks.includes('small') ? [p(uiText('방이 조명률 표의 가장 좁은 줄보다 좁습니다. 표를 더 좁은 데까지 넣으십시오.'), 'bad')] : [])]),
      ...(r.lights.length ? [
        p(`${uiFill('놓인 등 {0}개', String(r.lights.length))}${diff(w?.n, r.lights.length)} \u00b7 ${r.dark ? '\u2265 ' : ''}${watts(r.watt)} W \u00b7 ${r.dark ? '\u2265 ' : ''}${fixed(r.watt / r.room.area, 2)} W/m\u00b2`),
        ...(now === null ? [p(uiFill('놓인 등의 광속법 평균을 내지 못했습니다. 빈 값: {0}', this.lackText(r.nowLacks)), 'dim')] : [p(`${uiText('광속법의 평균')} ${lx(now)} lx${diff(w?.now, now)}`)]),
        ...(seen ? [p(`${uiText('점마다')}: ${seenText(seen)}`), ...((t) => (t ? [p(`${uiText('점마다의 평균')}${t}`, 'dim')] : []))(diff(w?.avg, seen.avg)), ...((t) => (t ? [p(`${uiText('가장 어두운 점')}${t}`, 'dim')] : []))(diff(w?.min, seen.min)), h('div', { class: 'rq-row' }, this.button('가장 어두운 점으로 가기', () => this.go(set, [seen.at], [])))] : [p(uiFill('점마다의 밝기를 내지 못했습니다. 빈 값: {0}', this.lackText(r.seenLacks)), 'bad')]),
      ] : []),
      ...(n ? [h('div', { class: 'rq-row' }, this.button(this.plan ? '늘어놓은 것 감추기' : '늘어놓아 보기', () => ((this.plan = !this.plan), this.render())), ...(this.plan && laid && !this.app.viewOnly ? this.puts(set, r) : []))] : []),
      ...(this.plan ? (laid ? [
        p(`${uiFill('{0}줄 × {1}칸에 {2}개', String(laid.rows), String(laid.cols), String(laid.pts.length))} \u00b7 ${uiFill('사이 {0} × {1} m', fixed(laid.su / 1000, 2), fixed(laid.sv / 1000, 2))}${laid.moved ? ` \u00b7 ${uiFill('걸려서 옮긴 것 {0}개', String(laid.moved))}` : ''}${laid.lost ? ` \u00b7 ${uiFill('놓을 데가 없어 비운 자리 {0}곳', String(laid.lost))}` : ''}`),
        ...(laid.short ? [p(uiText('드는 개수를 놓을 데가 모자랍니다. 등 사이의 거리나 기구를 바꾸십시오.'), 'bad')] : []),
        ...(laid.wide ? [p(uiText('등 사이의 가장 먼 거리를 지키면 기구끼리 겹쳐, 그보다 멀리 놓았습니다.'), 'bad')] : []),
        ...(then ? [p(`${uiText('이대로 달면 점마다')}: ${seenText(then)}`)] : []),
      ] : [p(uiText('이 방에는 등을 놓을 데를 찾지 못했습니다.'), 'bad')]) : []),
    );
  }
  /** 늘어놓은 것을 넣는 단추들 */
  private puts(set: RoomLights, r: RoomLight): HTMLElement[] {
    if (!r.lamp?.block) return [h('span', { class: 'bad' }, '블록이 아닌 기호는 넣을 수 없습니다. 「등」에서 등의 블록을 만드십시오.')];
    const n = set.others(r).length;
    return n ? [((b) => (b.setAttribute('aria-label', uiFill('있던 등 {0}개를 지우고 이 방에 넣기', String(n))), b))(this.button('있던 등을 지우고 넣기', () => this.run('P!')))] : [this.button('이 방에 넣기', () => this.run('P'), true)];
  }

  private boxes(set: RoomLights): void {
    const { cfg } = set;
    const open = new Map([...this.forms.querySelectorAll('details')].map((d) => [d.dataset.box, d.open]));
    const box = (id: string, on: boolean, title: string | HTMLElement, cls: string, ...inner: (HTMLElement | string)[]): HTMLElement => h('details', { ...(cls ? { class: cls } : {}), 'data-box': id, ...((open.get(id) ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...inner);
    const near = set.kinds.filter((k) => k.on);
    const off = set.kinds.filter((k) => !k.on);
    const one = near.length === 1;
    const cols = [...new Set(near.flatMap((k) => (k.table && !('bad' in k.table) && k.table.cols.length > 1 ? k.table.cols : [])))];
    this.forms.replaceChildren(
      box('all', true, '모든 방에 함께 쓰는 값', 'rq-box',
        this.field('바라는 밝기(lx)', this.number(cfg.lux, RANGE.lux, (lux) => this.to({ lux }))),
        this.field('작업면의 높이(m)', this.number(cfg.plane, RANGE.plane, (plane) => this.to({ plane }))),
        this.field('바닥에서 등까지의 높이(m)', this.number(cfg.hang, RANGE.hang, (hang) => this.to({ hang }))),
        this.field('보수율(0 ~ 1)', this.number(cfg.keep, RANGE.keep, (keep) => this.to({ keep }))),
        ...(near.length > 1 ? [this.field('넣을 등', this.select([['', '방에 놓인 것'], ...near.map((k): [string, string, boolean] => [k.key, k.name, true])], cfg.lamp, (lamp) => this.to({ lamp })))] : []),
        ...(cols.length ? [this.field('조명률 표의 칸(반사율)', this.select([['', '고르십시오'], ...cols.map((c): [string, string, boolean] => [c, c, true])], cfg.col, (col) => this.to({ col })))] : []),
        h('p', { class: 'dim' }, '밝기와 보수율은 넣은 것만 씁니다. 앱이 정하지 않으며, 어느 기준에 맞는지도 말하지 않습니다.')),
      box('lamps', true, '등', 'rq-box',
        ...near.map((k) => box(`k ${k.key}`, one || (k.n > 0 && near.length < 3), own(`${k.name} \u00d7 ${k.n}${k.size[0] ? ` \u00b7 ${fixed(k.size[0], 0)} \u00d7 ${fixed(k.size[1], 0)} mm` : ''}`), '', ...this.lampForm(set, k, open))),
        ...(this.app.viewOnly ? [] : [box('new', !near.length, '등의 블록 만들기', '',
          this.field('폭이나 지름(mm)', this.number(this.fresh.w, [10, 10000], (w) => void (this.fresh.w = w))),
          this.field('길이(mm)', this.number(this.fresh.d, [10, 10000], (d) => void (this.fresh.d = d), uiText('비우면 둥근 등'))),
          h('div', { class: 'rq-row' }, this.button('만들기', () => (this.fresh.w === null ? this.tell(uiText('등의 폭을 넣으십시오.'), true) : this.run('N')))))]),
        ...(off.length ? [box('off', false, own(uiFill('등이 아닌 블록과 기호 {0}가지', String(off.length))), '', ...off.map((k) => this.check(own(`${k.name} \u00d7 ${k.n}`), false, () => void this.turn(set, k.key, true))))] : []),
        h('p', { class: 'dim' }, '블록이 아니라 선으로 그린 등은 「기호 세기」에서 하나를 두르면 여기에 나옵니다.')),
      box('lay', false, '늘어놓기', 'rq-box',
        this.field('벽에서 첫 줄까지(m)', this.number(cfg.wall, RANGE.wall, (wall) => this.to({ wall }), uiText('사이의 절반'))),
        this.field('등 사이의 가장 먼 거리(m)', this.number(cfg.most, RANGE.most, (most) => this.to({ most }))),
        this.check('기구를 90° 돌려 놓기', cfg.flip, (flip) => this.to({ flip })),
        h('p', { class: 'dim' }, '등을 놓을 때 피할 도면층(보). 기둥과 벽은 늘 피합니다.'),
        ...set.layers.map((l) => this.check(own(set.layerName(l.key)), l.on, (on) => this.to({ avoid: set.layers.filter((x) => (x.key === l.key ? on : x.on)).map((x) => x.key) })))),
      box('step', false, '점마다의 밝기', 'rq-box',
        this.field('점의 간격(m)', this.number(cfg.step || null, RANGE.step, (step) => this.to({ step: step ?? 0 }), '0.5')),
        this.field('벽에서 이만큼은 빼고 재기(m)', this.number(cfg.rim || null, RANGE.rim, (rim) => this.to({ rim: rim ?? 0 }), '0')),
        h('p', { class: 'dim' }, '간격을 비우면 0.5 m이고, 넓은 방은 점이 2,000개를 넘지 않게 저절로 넓힙니다.'),
        this.field('같은 밝기의 선(lx)', this.levels(set)),
        ...(this.app.viewOnly ? [] : [h('div', { class: 'rq-row' }, ((b) => ((b.disabled = !cfg.iso.length || !set.used.some((r) => r.seen)), b))(this.button('같은 밝기의 선 넣기', () => this.run('L'))), ...(set.hasIso ? [this.button('넣은 선 지우기', () => this.run('L0'))] : []))]),
        h('p', { class: 'dim' }, '선을 그을 밝기를 빈칸이나 ;로 나눠 넣으십시오(100 300 500). 놓인 등의 점마다의 밝기를 낸 방에만 긋고, 벽과 기둥에서 끊깁니다.')),
      box('read', !set.mm, '읽을 것', 'rq-box', ...(set.mm && !cfg.mm ? [h('p', { class: 'dim' }, own(uiFill('도면 단위 하나는 {0} mm입니다.', String(set.mm))))] : [this.field('도면 단위 하나', this.select([['0', '모름'], ['1', '1 mm'], ['10', '1 cm'], ['1000', '1 m'], ['25.4', '1 in'], ['304.8', '1 ft']], String(cfg.mm), (v) => void this.again({ mm: Number(v) })))])),
    );
  }
  /** 기구 하나의 칸들 */
  private lampForm(set: RoomLights, k: Kind, open: ReadonlyMap<string | undefined, boolean>): HTMLElement[] {
    const { lamp, ies } = k;
    const to = (v: Partial<Lamp>): void => (set.lamp(k.key, v), this.changed());
    const f = set.fluxes(k);
    const bad = k.table && 'bad' in k.table ? k.table : null;
    const pad = this.pads.get(k.key) ?? (h('textarea', { rows: '4', 'aria-label': uiFill('{0}의 조명률 표', k.name), autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', style: 'width:100%;box-sizing:border-box' }) as HTMLTextAreaElement);
    if (!this.pads.has(k.key)) pad.value = lamp.table;
    this.pads.set(k.key, pad);
    return [
      this.field('광속(lm)', this.number(lamp.flux, RANGE.flux, (flux) => to({ flux }), ies ? fixed(ies.lamp ?? ies.out, 0) : '')),
      this.field('넣은 광속은', this.select(Object.entries(BASES), lamp.base, (v) => to({ base: v as Lamp['base'] }))),
      this.field('용량(W)', this.number(set.cfg.lamps[k.key]?.watt ?? null, RANGE.watt, (watt) => to({ watt }), lamp.watt === null ? '' : String(lamp.watt))),
      this.field('조명률', this.number(lamp.u, RANGE.u, (u) => to({ u }))),
      this.field('조명률은 어느 광속에', this.select(Object.entries(BASES), lamp.ufBase, (v) => to({ ufBase: v as Lamp['base'] }))),
      this.field('기구의 효율(%)', this.number(lamp.eff, RANGE.eff, (eff) => to({ eff }), f.eff === null ? '' : fixed(f.eff * 100, 1))),
      h('p', { class: 'dim' }, '광속과 조명률이 같은 것을 가리키면 효율을 곱하지 않습니다. 다를 때와, 배광 파일 없이 램프의 광속으로 점마다의 밝기를 낼 때만 씁니다.'),
      h('details', { 'data-box': `t ${k.key}`, ...((open.get(`t ${k.key}`) ?? !!lamp.table) ? { open: true } : {}) }, h('summary', {}, '조명률 표'),
        h('p', { class: 'dim' }, '기구의 자료에 있는 표를 붙여 넣으십시오. 첫 줄은 반사율(천장/벽/바닥), 첫 칸은 방의 지수입니다. 표가 있으면 조명률은 표에서 찾습니다.'), pad,
        this.field('표의 지수', this.select(Object.entries(INDEXES), lamp.index, (v) => to({ index: v as Lamp['index'] }))),
        h('div', { class: 'rq-row' }, this.button('표 읽기', () => (to({ table: pad.value }), this.read(set, k.key))), ...(lamp.table ? [this.button('표 지우기', () => ((pad.value = ''), to({ table: '' })))] : [])),
        ...(bad ? [h('p', { class: 'bad' }, own(tableText(bad)))] : [])),
      this.field('이 등만의 보수율', this.number(lamp.keep, RANGE.keep, (keep) => to({ keep }), set.cfg.keep === null ? '' : String(set.cfg.keep))),
      this.field('이 등만의 높이(m)', this.number(lamp.hang, RANGE.hang, (hang) => to({ hang }), set.cfg.hang === null ? '' : String(set.cfg.hang))),
      ...(lamp.ies ? [
        h('p', {}, own(ies ? `${uiText('배광 파일')}: ${lamp.ies} \u00b7 ${uiText(FOLDS[foldOf(ies.h)!])} \u00b7 ${ies.lamp === null ? uiText('기구에서 나온 광속을 바로 잰 것') : uiFill('램프 {0} lm', fixed(ies.lamp, 0))} \u00b7 ${uiFill('기구에서 {0} lm', fixed(ies.out, 0))}` : uiFill('배광 파일 「{0}」의 내용이 이 브라우저에 없습니다. 다시 고르십시오.', lamp.ies), ies ? '' : 'bad')),
        this.field('배광의 0°를 더 돌리기(°)', this.number(lamp.turn || null, RANGE.turn, (turn) => to({ turn: turn ?? 0 }), '0')),
      ] : [this.field('빛이 퍼지는 각(°)', this.number(lamp.beam, RANGE.beam, (beam) => to({ beam }), uiText('비우면 확산'))), h('p', { class: 'dim' }, lamp.beam === null ? '배광 파일이 없어 고르게 퍼지는 면(확산)으로 봅니다. 실제 배광과 다릅니다.' : '배광 파일이 없어 넣은 각의 원뿔 안에 고르게 비추는 것으로 봅니다. 실제 배광과 다릅니다.')]),
      h('div', { class: 'rq-row' }, this.button('배광 파일(IES) 고르기', () => void this.ies(set, k)), ...(lamp.ies ? [this.button('배광 파일 빼기', () => to({ ies: '' }))] : [])),
      this.check('등으로 셈하기', true, () => void this.turn(set, k.key, false)),
    ];
  }
  private read(set: RoomLights, key: string): void {
    const t = set.kinds.find((k) => k.key === key)?.table;
    if (!t) return this.tell(uiText('붙여 넣은 표가 없습니다.'), true);
    if ('bad' in t) return this.tell(tableText(t), true);
    this.tell(uiFill('조명률 표를 읽었습니다: 지수 {0}줄, 반사율 {1}칸.', String(t.rows.length), String(t.cols.length)) + (t.percent ? ` ${uiText('%로 적힌 값으로 읽었습니다.')}` : ''));
  }
  private async ies(set: RoomLights, k: Kind): Promise<void> {
    const [file] = await pickFiles('.ies,.IES', false);
    if (!file) return;
    const got = readIes(await file.text());
    if (this.set !== set) return;
    if ('bad' in got) return this.tell(uiFill('「{0}」 파일을 읽지 못했습니다: {1}', file.name, uiText(IES_BAD[got.bad])), true);
    set.lamp(k.key, { ies: keepIes(file.name, got) });
    this.changed();
    this.tell(uiFill('배광 파일을 읽었습니다: {0}', file.name));
  }
  private save(set: RoomLights, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    if (kind === 'csv') return download(new Blob([toCsv(lightCsv(set, uiText))], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_조도계산.csv', stem));
    const cells = lightCells(set, uiText);
    void writeXlsx(cells, cells[0]!.map((_, i, l) => (i ? (i === l.length - 1 ? 30 : 13) : 18)), uiText('조도 계산')).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_조도계산.xlsx', stem)));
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
    const path = (pts: readonly Vec2[]): void => {
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(at(p)));
      g.closePath();
    };
    const [line, lamp, red, ink, halo] = dark ? ['#6cb2ff', '#f0c93a', '#ff7a6b', '#ffffff', 'rgba(0,0,0,.7)'] : ['#1959c8', '#8a6400', '#c0321f', '#202020', 'rgba(255,255,255,.8)'];
    g.save();
    [g.lineJoin, g.lineCap] = ['round', 'round'];
    const r = this.room(set);
    for (const x of set.used) {
      [g.strokeStyle, g.lineWidth, g.globalAlpha] = [line!, x === r ? 3.5 : 1.8, r && x !== r ? 0.35 : 1];
      g.beginPath();
      path(x.room.shape.ring);
      for (const q of x.room.shape.inner) path(q);
      g.stroke();
      [g.strokeStyle, g.lineWidth] = [lamp!, 2.5];
      g.beginPath();
      for (const l of x.lights) path(l.d.hull);
      g.stroke();
    }
    g.globalAlpha = 1;
    // 방에 들지 않은 등
    [g.strokeStyle, g.lineWidth] = [red!, 2.5];
    for (const l of set.outside) {
      const c = at(l.at);
      g.beginPath();
      g.arc(c.x, c.y, 10, 0, 2 * Math.PI);
      g.stroke();
    }
    if (r) this.points(g, at, this.plan ? set.foresee(r) : r.seen, r, { line: line!, red: red!, ink: ink!, halo: halo! });
    if (r && this.plan) {
      [g.strokeStyle, g.lineWidth] = [red!, 2];
      g.setLineDash([5, 3]);
      g.beginPath();
      for (const q of set.outlines(r)) path(q);
      g.stroke();
      g.setLineDash([]);
    }
    g.restore();
  }
  /** 점마다의 밝기를 수로. 화면에서 붙으면 몇 점마다 하나만 적고, 가장 어두운 점은 늘 적는다 */
  private points(g: QuickPaint['g'], at: (p: Vec2) => Vec2, s: Seen | null, r: RoomLight, c: { line: string; red: string; ink: string; halo: string }): void {
    if (!s) return;
    // 글 하나가 차지하는 폭과 높이. 적은 글끼리 겹치지 않는 것만 적는다
    const [wide, tall] = [32, 15];
    const taken = new Map<string, Vec2[]>();
    const free = (q: Vec2): boolean => {
      const [i, j] = [Math.floor(q.x / wide), Math.floor(q.y / tall)];
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) if (taken.get(`${a} ${b}`)?.some((t) => Math.abs(t.x - q.x) < wide && Math.abs(t.y - q.y) < tall)) return false;
      const key = `${i} ${j}`;
      ((l) => (l ? void l.push(q) : void taken.set(key, [q])))(taken.get(key));
      return true;
    };
    g.font = canvasUiFont(11);
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    const write = (p: Vec2, text: string, tone: string): void => {
      [g.strokeStyle, g.lineWidth, g.fillStyle] = [c.halo, 3, tone];
      g.strokeText(text, p.x, p.y);
      g.fillText(text, p.x, p.y);
    };
    const low = at(s.at);
    for (const { p, e } of s.pts) {
      const q = at(p);
      if (Math.hypot(q.x - low.x, q.y - low.y) < wide || !free(q)) continue;
      write(q, lx(e), r.lux !== null && e < r.lux ? c.red : c.ink);
    }
    [g.strokeStyle, g.lineWidth] = [c.red, 2];
    g.beginPath();
    g.arc(low.x, low.y, 15, 0, 2 * Math.PI);
    g.stroke();
    write(low, lx(s.min), c.red);
  }
}
const FROM = { pick: '고른 둘레를 방으로 봅니다.', list: '방 면적표의 방으로 셈합니다.', wall: '벽에서 읽은 방으로 셈합니다. 빠진 방이 있으면 방 면적표에서 누르거나 둘레를 고르십시오.' } as const;
const BASES = { lamp: '램프의 광속', out: '기구에서 나오는 광속' } as const;
const INDEXES = { k: '실지수(넓을수록 큼)', rcr: '방 공간 비 RCR(넓을수록 작음)' } as const;
const FOLDS = { axis: '둘레가 모두 같은 배광', quarter: '네 쪽이 같은 배광', half: '두 쪽이 같은 배광', side: '두 쪽이 같은 배광', none: '쪽마다 다른 배광' } as const;
const IES_BAD: Record<IesBad, string> = { form: 'IES(LM-63)의 꼴이 아니거나 값이 모자랍니다', type: 'C형이 아닌 배광입니다. A형과 B형은 읽지 못합니다', angles: '각의 차례나 대칭을 읽지 못했습니다', tilt: '램프를 기울인 보정(TILT)이 든 파일은 읽지 못합니다' };
const tableText = ({ bad, line }: { bad: 'head' | 'rows' | 'cell'; line: number }): string => (bad === 'cell' ? uiFill('조명률 표의 {0}째 줄을 읽지 못했습니다. 빈 칸이나 수가 아닌 것, 같은 지수의 줄이 있는지 보십시오.', String(line)) : uiText(bad === 'head' ? '조명률 표의 첫 줄에 반사율이 있어야 합니다.' : '조명률 표에서 지수와 값의 줄을 찾지 못했습니다.'));
const HOW = [
  '드는 개수는 바라는 밝기 × 넓이 ÷ (등 하나의 광속 × 조명률 × 보수율)을 올린 수입니다. 실지수는 2 × 넓이 ÷ (등에서 작업면까지 × 둘레)로, 직사각형 방에서는 가로 × 세로 ÷ (높이 × (가로 + 세로))와 같습니다. 넓이에서 기둥은 뺍니다.',
  '점마다의 밝기는 등마다 그 점을 향한 광도 × 코사인 ÷ 거리의 제곱을 더하고 보수율을 곱한 것입니다. 등은 곧게 아래로 달았다고 보고, 기구를 한 점으로 봅니다. 기구가 크고 가까우면 바로 아래가 실제와 다릅니다.',
  '벽과 기둥에 막힌 등과 다른 방의 등은 더하지 않습니다. 벽과 천장에서 되비친 빛, 창의 빛, 가구의 그늘은 셈하지 않으므로 실제보다 어둡게 나올 수 있고, 되비친 빛까지 든 광속법의 평균과 다릅니다.',
  '방이 조명률 표보다 넓으면 표의 끝 줄의 값을 쓰고, 표보다 좁으면 셈하지 않습니다.',
  '늘어놓기는 줄과 칸을 고르게 나눈 자리 가운데 드는 개수를 채우는 가장 적은 수를 고릅니다. 기둥과 보에 걸린 자리는 가까운 데로 옮기고, 옮길 데가 없으면 비웁니다.',
  '배광의 가로 각 0°는 기구의 긴 쪽과 나란하고, 위에서 본 시계 방향으로 커진다고 봅니다. 한쪽만 비추는 등은 그림의 어느 쪽이 0°인지 도면이 말하지 않으므로, 다르면 각을 더 돌리십시오.',
];
