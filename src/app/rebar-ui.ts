/**
 * 철근 일람표의 판과 화면의 그림(REBAR — 813차). 셈은 rebar.ts와 edit/rebar, 도면에 그리기는 rebar-draw.ts. 판의 꼴은 배관 · 배선 수량(runqty-ui.ts)과 같다
 *  - 배근의 글을 읽어 이은 것을 번호마다 보이고, 모르는 것은 까닭과 함께 모아 사람이 잇게 한다. 고칠 때마다 번호와 배근의 글과 일람표가 도면에서 함께 바뀐다(명령 취소 한 번)
 *  - 도면을 고쳐 일람표가 옛것이 되면 말하고, 단추로 맞춘다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { toCsv } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import { type Ends, unitOf } from '../edit/rebar/calc';
import type { Opts, Values } from '../edit/rebar/mark';
import { num } from '../edit/rebar/sheet';
import { SIZES, nameOf } from '../edit/rebar/words';
import { far, sub, unit } from '../edit/runs/plane';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import { type Fault, type Group, type Own, type Rebar, firstValues, rebarOf } from './rebar';
import { type Kept, type Planned, RebarDraw } from './rebar-draw';
import { barBox, putBars } from './rebarset-ui';
import { RUN_STYLE, onTop } from './runqty-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import type { QuickPaint } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
/** 한 번에 보이는 번호 단추의 수. 나머지는 「더 보기」로 */
const PAGE = 8;
const ENDS: Record<Ends, string> = { both: '양 끝 모두(칸 + 1)', one: '한쪽만(칸)', none: '양 끝을 비움(칸 \u2212 1)' };
/** 모르거나 눈여겨볼 것. 앞의 것일수록 먼저 말한다. 값이 참이면 셈을 못 한 것이다 */
const FAULTS: readonly (readonly [Fault, boolean, string])[] = [
  ['shape', true, '철근의 선을 모르는 번호'],
  ['split', true, '선이 이어지지 않거나 갈라져 한 가닥으로 볼 수 없는 번호'],
  ['range', true, '놓이는 범위를 모르는 번호'],
  ['amount', true, '개수를 모르는 번호'],
  ['short', true, '범위가 양 끝에서 빼는 길이보다 짧은 번호'],
  ['lap', true, '정척보다 길지만 이음 길이를 넣지 않은 번호'],
  ['name', true, '번호가 같은데 지름이나 모양이 다른 철근'],
  ['ways', true, '두 방향(E.W)이라고 적힌 번호. 이은 방향만 셌으니 다른 방향의 철근도 더하십시오'],
  ['edge', true, '다른 번호의 범위와 맞닿은 번호. 경계의 한 가닥이 두 번 세어집니다'],
  ['said', true, '배근의 글을 읽을 수 없는 번호. 앞의 값으로 셌습니다'],
  ['written', true, '글에 적힌 길이가 그린 것과 다른 번호'],
  ['lapped', false, '겹친 범위를 한 번만 센 번호'],
  ['met', false, '맞닿은 범위를 하나로 이어 센 번호'],
  ['twin', false, '한 선을 함께 쓰는 번호'],
];
const FIRST_WHY: ReadonlySet<Fault> = new Set<Fault>(['shape', 'split', 'range', 'amount', 'short', 'lap']);
const panels = new WeakMap<App, RebarPanel>();

/** REBAR: arg는 판의 단추가 준다 — NEW 배근의 글 읽기, MORE 새 부재로 읽기, ADD 글 없는 철근, LINE 철근의 선, SPAN 범위의 선이나 치수, GAUGE 두 점으로 범위, SET 고친 칸을 도면에, ALL 사람이 고친 것도 다시, SHEET 일람표 넣기, DROP 빼기, MANY 여러 도면을 모은 표 넣기 */
export async function rebar(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new RebarPanel(app);
  panels.set(app, panel);
  const act = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && !['SET', 'ALL', 'DROP', 'MANY'].includes(act)) await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  const live = (): boolean => app.active === st && !ctx.signal?.aborted;
  if (!live()) return;
  const set = rebarOf(app, st);
  if (!act) return panel.show(set);
  panel.asking(['NEW', 'MORE', 'ADD', 'LINE', 'SPAN', 'GAUGE', 'SHEET', 'MANY'].includes(act));
  try {
    await panel.act(act, ctx, set, live);
  } finally {
    panel.asking(false);
  }
}

class RebarPanel {
  private el: HTMLElement | null = null;
  private set: Rebar | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly tabs = h('div', { class: 'rq-row', style: 'padding:0 8px' });
  private readonly body = h('div', { class: 'rq-scroll', style: 'max-height:250px;overflow:auto', tabindex: '0', role: 'group', 'aria-label': '철근의 줄' });
  private readonly acts = h('div', { class: 'rq-acts' });
  private view: 'names' | 'sizes' = 'names';
  /** 고른 철근의 이름표 */
  private sel = '';
  private readonly all = new Set<string>();
  private wait: ((s: Rebar) => void)[] = [];
  private kept: Kept | null = null;
  private stale = false;
  private mixed: { text: string; at: Vec2 }[] = [];
  /** 이은 범위와 나란하지만 잇지 않은 범위의 자리 */
  private beyond: Vec2[] = [];

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '철근 일람표' }, h('div', { class: 'rq-head' }, h('h2', {}, '철근 일람표'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.tabs, this.body, this.forms), this.acts);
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
  show(set: Rebar): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) {
      [this.sel, this.kept, this.wait, this.mixed, this.beyond, this.stale] = ['', null, [], [], [], false];
      this.all.clear();
    }
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.rebar = (q) => this.paint(q);
    this.render();
    void this.look(set);
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.rebar = null;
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
  /** 번호와 일람표가 지금 도면과 다른지 */
  private async look(set: Rebar): Promise<void> {
    const { gen } = set.st;
    const stale = await new RebarDraw(set).stale();
    if (this.set !== set || set.st.gen !== gen || stale === this.stale) return;
    this.stale = stale;
    this.render();
  }

  // --- 명령에서 부르는 것 -----------------------------------------------------------------

  async act(what: string, ctx: CommandContext, set: Rebar, live: () => boolean): Promise<void> {
    const draw = new RebarDraw(set);
    if (this.set !== set) this.show(set);
    if (what === 'NEW' || what === 'MORE') return this.read(ctx, set, draw, live, what === 'MORE');
    if (what === 'ADD') {
      const list = await this.pick(ctx, set, '철근 한 가닥의 선 선택:');
      if (!list || !live()) return;
      const id = set.id;
      const done = await draw.apply(ctx, (s) => {
        s.id = id;
        const g = draw.groupFor(false);
        const o = s.blank('', { ...firstValues(), n: 1 }, draw.last(g) + 1);
        o.links.bar = list;
        g.bars.push(o);
        s.finish(g);
        s.nameAll(g);
      });
      // 넣은 것을 골라 둔다: 지름과 개수를 바로 고친다
      if (done?.ops.length) this.sel = set.mine?.bars.at(-1)?.id ?? '';
      return this.after(set, done, done ? null : undefined, uiText('철근을 더했습니다. 지름과 개수를 넣으십시오.'));
    }
    if (what === 'MANY') {
      if (!(await putBars(ctx, set)) || this.set !== set) return;
      this.render();
      return this.tell(uiText('모은 표를 넣었습니다. 다른 도면을 고치면 다시 세어 새로 넣으십시오.'));
    }
    const o = this.chosen(set);
    if (what === 'SHEET') {
      const g = set.mine;
      if (!g) return ctx.print('먼저 배근의 글을 읽으십시오.', 'err');
      const c = draw.sheet(g, (w) => w);
      const [w, tall] = [c.w / set.k, c.tall / set.k];
      const p = await ctx.getPoint('일람표의 왼쪽 위 구석 지정:', { rubber: (q) => [{ pts: [q.x, q.y, q.x + w, q.y, q.x + w, q.y - tall, q.x, q.y - tall], closed: true, dashed: true }] });
      if (!('point' in p) || !live()) return;
      const ok = await draw.insertSheet(g, { x: p.point.x, y: p.point.y }, ctx);
      if (this.set !== set) return;
      this.render();
      return this.tell(ok ? uiText('일람표를 넣었습니다. 철근이나 배근의 글을 고친 뒤 맞추면 함께 바뀝니다.') : uiText('도면이 바뀌어 넣지 않았습니다. 다시 하십시오.'), !ok);
    }
    if (what === 'LINE' || what === 'SPAN') {
      if (!o) return;
      const { id } = o;
      const list = await this.pick(ctx, set, what === 'LINE' ? '철근 한 가닥의 선 선택:' : '범위의 선이나 치수 선택:', what === 'SPAN');
      if (!list || !live()) return;
      return this.after(set, await draw.apply(ctx, (s) => ((x) => x && (x.links[what === 'LINE' ? 'bar' : 'span'] = list))(this.find(s, id))));
    }
    if (what === 'GAUGE') {
      if (!o) return;
      const { id } = o;
      const a = await ctx.getPoint('범위의 한쪽 끝 지정:');
      if (!('point' in a) || !live()) return;
      const b = await ctx.getPoint('범위의 다른 쪽 끝 지정:', { base: a.point, rubber: (q) => [{ pts: [a.point.x, a.point.y, q.x, q.y], dashed: true }] });
      if (!('point' in b) || !live()) return;
      // 철근과 직각인 쪽으로 잰다
      const pts = o.shape?.pts ?? [];
      const i = pts.slice(1).reduce((m, p, j) => (far(p, pts[j]!) > far(pts[m + 1]!, pts[m]!) + 1e-9 ? j : m), 0);
      const u = pts.length ? unit(sub(pts[i + 1]!, pts[i]!)) : null;
      const d = sub(b.point, a.point);
      const long = (u ? Math.abs(u.x * d.y - u.y * d.x) : Math.hypot(d.x, d.y)) * set.k * (set.mine?.opts.scale ?? 1);
      if (!(long > 1)) return this.tell(uiText('철근과 직각인 쪽으로 떨어진 두 점을 찍으십시오.'), true);
      return this.after(set, await draw.apply(ctx, (s) => ((x) => x && x.v.ranges.push(Math.round(long * 10) / 10))(this.find(s, id))));
    }
    if (what === 'DROP') {
      if (!o) return;
      this.sel = '';
      const done = await draw.apply(ctx, undefined, { drop: new Set([o]) });
      return this.after(set, done, done ? null : undefined, uiText('이 철근의 번호를 지우고 일람표에서 뺐습니다. 도면의 선과 글은 남겼습니다.'));
    }
    const list = this.wait;
    this.wait = [];
    if (what === 'SET' && !list.length && !this.stale) return;
    return this.after(set, await draw.apply(ctx, (s) => list.forEach((f) => f(s)), { force: what === 'ALL' }));
  }
  private async read(ctx: CommandContext, set: Rebar, draw: RebarDraw, live: () => boolean, fresh: boolean): Promise<void> {
    const { st } = set;
    const picked = st.selection.size ? [...st.selection] : await ctx.getSelection('배근의 글 선택(모두면 ALL):');
    this.app.clearSelection();
    if (!picked.length || !live()) return;
    const got = await draw.create(picked, ctx, fresh);
    if (this.set !== set) return;
    [this.kept, this.stale, this.mixed, this.beyond] = [null, false, got?.mixed ?? [], got?.beyond ?? []];
    this.render();
    if (!got) return this.tell(uiText('도면이 바뀌어 넣지 않았습니다. 다시 하십시오.'), true);
    const more = got.locked ? ` ${uiFill('잠긴 도면층의 것 {0}개는 두었습니다.', String(got.locked))}` : '';
    if (!got.made) return this.tell(`${uiText(got.had ? '고른 글은 이미 모두 이었습니다.' : '「D13@200」이나 「4-D22」 같은 배근의 글이 없습니다. 철근 하나 더하기로 선을 고르십시오.')}${more}`, true);
    this.tell(`${uiFill('배근의 글 {0}개를 읽었습니다. 철근의 선을 찾은 것 {1}개, 개수까지 셀 수 있는 것 {2}개.', String(got.made), String(got.bars), String(got.spans))}${more}`, got.spans < got.made);
  }
  /** 도면에서 선을 고른다. 잠긴 도면층의 것과 앱이 넣은 것은 뺀다 */
  private async pick(ctx: CommandContext, set: Rebar, prompt: string, dims = false): Promise<Own['links']['bar'] | null> {
    const { st } = set;
    const list = st.selection.size ? [...st.selection] : await ctx.getSelection(prompt);
    this.app.clearSelection();
    if (!list.length || this.set !== set) return null;
    const model = new Set(st.doc.blocks.get(MODEL_SPACE)!.entities);
    const all = list.flatMap((x) => ((e) => (e && model.has(e) && (['LINE', 'LWPOLYLINE', 'POLYLINE', 'ARC', 'CIRCLE', 'ELLIPSE', 'SPLINE'].includes(e.type) || (dims && e.type === 'DIMENSION')) && set.spanOf(e) ? [e] : []))(st.doc.entityIndex.get(x)));
    if (!all.length) return (this.tell(uiText(dims ? '선 · 폴리선 · 길이 치수를 고르십시오.' : '선 · 폴리선 · 호를 고르십시오. 블록 안의 선은 분해한 뒤 고를 수 있습니다.'), true), null);
    if (unlockedOnly(this.app, all.map((e) => e.handle)).length < all.length) return (this.tell(uiText('잠긴 도면층에 있어 바꾸지 않았습니다.'), true), null);
    return all;
  }
  private find = (s: Rebar, id: string): Own | undefined => s.groups.flatMap((g) => g.bars).find((o) => o.id === id);
  private chosen = (s: Rebar): Own | undefined => s.mine?.bars.find((o) => o.id === this.sel);
  /** 도면을 바꾼 뒤 판을 다시 */
  private after(set: Rebar, done: Planned | null, why: string | null = null, text = uiText('번호와 배근의 글과 일람표를 지금 값으로 맞췄습니다.')): void {
    if (this.set !== set) return;
    this.kept = done?.kept ?? null;
    this.stale = false;
    this.render();
    if (why) return this.tell(why, true);
    if (!done) return this.tell(uiText('도면이 바뀌어 넣지 않았습니다. 다시 하십시오.'), true);
    this.tell(done.ops.length ? text : uiText('바꿀 것이 없습니다.'));
  }

  // --- 칸 ---------------------------------------------------------------------------------

  private run(arg: string): void {
    void this.app.run('REBAR', arg);
  }
  private button(label: string, onclick: () => void, main = false): HTMLButtonElement {
    return h('button', { type: 'button', class: main ? 'btn primary' : 'btn', onclick }, label) as HTMLButtonElement;
  }
  private select(list: readonly (readonly [string, string])[], value: string, change: (v: string) => void, keep = false): HTMLSelectElement {
    const s = h('select', keep ? { translate: 'no' } : {}, ...list.map(([v, t]) => h('option', { value: v }, t))) as HTMLSelectElement;
    s.value = value;
    s.addEventListener('change', () => change(s.value));
    return s;
  }
  private field(label: string, control: HTMLElement): HTMLElement {
    return h('label', { class: 'rq-field' }, h('span', {}, label), control);
  }
  private to(f: (s: Rebar) => void): void {
    this.wait.push(f);
    this.run('SET');
  }
  /** 수의 칸. 비울 수 있으면 null. 아니면 앞의 값으로 되돌리고 까닭을 말한다 */
  private number(value: number | null, take: (v: number | null) => void, { least = -Infinity, empty, whole }: { least?: number; empty?: string; whole?: boolean } = {}): HTMLInputElement {
    const shown = value === null ? '' : String(Math.round(value * 1e6) / 1e6);
    const i = h('input', { type: 'text', inputmode: 'decimal', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: shown, ...(empty === undefined ? {} : { placeholder: empty }) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = !i.value.trim() && empty !== undefined ? null : parseDecimal(i.value);
      if (v === null || (Number.isFinite(v) && v >= least && (!whole || Number.isInteger(v)))) return void (v !== value && take(v));
      i.value = shown;
      this.tell(least > -Infinity ? uiFill('{0} 이상의 수를 넣으십시오. 앞의 값으로 두었습니다.', String(least)) : uiText('수를 넣으십시오. 앞의 값으로 두었습니다.'), true);
    });
    return i;
  }
  private text(value: string, take: (v: string) => string | null, empty = ''): HTMLInputElement {
    const i = h('input', { type: 'text', value, translate: 'no', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', ...(empty ? { placeholder: empty } : {}) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const why = i.value.trim() === value ? null : take(i.value.trim());
      if (why) (i.value = value), this.tell(why, true);
    });
    return i;
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    const at = document.activeElement;
    const nameOf = (x: Element): string | null => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    const g = set.mine;
    if (this.sel && !this.chosen(set)) this.sel = '';
    this.notes(set, g);
    this.rows(set, g);
    this.boxes(set, g);
    const { viewOnly } = this.app;
    this.acts.hidden = viewOnly;
    this.acts.replaceChildren(this.button('배근의 글 읽기', () => this.run('NEW'), !g), this.button('철근 하나 더하기', () => this.run('ADD')), ...(g ? [this.button('일람표 넣기', () => this.run('SHEET'), true)] : []));
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
  }

  private notes(set: Rebar, g: Group | null): void {
    const { viewOnly } = this.app;
    const p = (text: string, cls = '', ...more: (Node | string)[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const parts: HTMLElement[] = [];
    if (!set.mm) parts.push(p(uiText('도면에 단위가 없습니다. 「부재와 세는 법」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad'));
    if (set.groups.length > 1) parts.push(this.field('부재', this.select(set.groups.map((x, i) => [x.id, x.opts.title || uiFill('이름 없는 부재 {0}', String(i + 1))] as const), set.id ?? '', (v) => {
      [set.id, this.sel, this.kept, this.result.hidden] = [v, '', null, true];
      this.render();
    }, true)));
    if (!g) parts.push(p(uiText(viewOnly ? '이 도면에는 센 철근이 없습니다.' : '「D13@200」 · 「4-D22」 같은 배근의 글을 고르면, 글이 가리키는 철근의 선과 놓이는 범위를 찾아 개수 · 길이 · 무게를 셉니다. 찾지 못한 것은 도면에서 이어 주십시오.'), 'dim'));
    else {
      const rows = set.rows(g, uiText);
      const known = rows.filter((r) => r.kg !== null);
      parts.push(p(uiFill('철근 {0}가지 · {1}가닥 · {2} kg', String(rows.length), String(known.reduce((n, r) => n + r.all!, 0)), fixed(known.reduce((n, r) => n + r.kg!, 0), 2))));
      if (known.length < rows.length) parts.push(p(uiFill('셈할 수 없는 {0}가지를 뺀 값입니다.', String(rows.length - known.length)), 'bad'));
      if (this.stale && !viewOnly) parts.push(p(uiText('도면의 철근이나 글이 바뀌어 번호와 일람표가 셈과 다릅니다.'), 'bad', ' ', h('button', { type: 'button', onclick: () => this.run('SET') }, '지금 것으로 맞추기')));
      const copies = g.bars.filter((o) => o.copy).length;
      if (copies) parts.push(p(uiFill('베낀 철근 {0}개도 따로 셌습니다.', String(copies)), 'dim'));
      const heard = g.bars.filter((o) => o.heard);
      if (heard.length) parts.push(p(uiFill('글을 고친 번호는 새 글로 셌습니다: {0}', heard.map((o) => o.v.name).join(', ')), 'dim'));
      const k = this.kept;
      if (k?.hand) parts.push(p(uiFill('사람이 고친 일람표 {0}개는 두었습니다.', String(k.hand)), 'bad', ' ', h('button', { type: 'button', onclick: () => this.run('ALL') }, '고친 것도 다시 그리기')));
      if (k?.said) parts.push(p(uiFill('배근의 글 {0}개는 고칠 자리를 알 수 없어 두었습니다. 글을 직접 고치십시오.', String(k.said)), 'bad'));
      if (k?.locked) parts.push(p(uiFill('잠긴 도면층의 것 {0}개는 두었습니다.', String(k.locked)), 'bad'));
      if (k?.lost) parts.push(p(uiFill('부재의 철근이 없어진 일람표 {0}개는 두었습니다.', String(k.lost)), 'bad'));
      const group = (key: string, bad: boolean, text: string, list: { label: string; on: boolean; go: () => void }[]): void => {
        if (!list.length) return;
        const shown = this.all.has(key) ? list : list.slice(0, PAGE);
        parts.push(p(text, bad ? 'bad' : 'dim'), h('div', { class: 'rq-row' }, ...shown.map((x) => h('button', { type: 'button', class: 'btn', translate: 'no', 'aria-pressed': String(x.on), onclick: x.go }, x.label)), ...(shown.length < list.length ? [h('button', { type: 'button', class: 'btn', onclick: () => (this.all.add(key), this.render()) }, uiFill('{0}개 더 보기', String(list.length - shown.length)))] : [])));
      };
      // 셈하지 못한 번호는 먼저 풀 까닭 하나에만 보인다
      const told = new Set<Own>();
      const once = (f: Fault, o: Own): boolean => o.faults.has(f) && (!FIRST_WHY.has(f) || (!told.has(o) && !!told.add(o)));
      for (const [f, bad, text] of FAULTS) group(f, bad, uiText(text), g.bars.filter((o) => once(f, o)).map((o) => ({ label: `${o.v.name}${o.text ? ` (${o.text.slice(0, 24)})` : ''}`, on: this.sel === o.id, go: () => this.choose(set, o, true) })));
      group('mixed', true, uiText('지름이나 간격이 둘 이상이라 읽지 않은 글. 철근마다 하나씩 더하십시오'), this.mixed.map((x) => ({ label: x.text.slice(0, 32), on: false, go: () => this.frame(set, [x.at], 1500) })));
      group('beyond', true, uiText('이은 범위와 나란하지만 어느 글의 것인지 몰라 세지 않은 범위. 같은 철근의 것이면 범위를 함께 고르십시오'), this.beyond.map((p, i) => ({ label: String(i + 1), on: false, go: () => this.frame(set, [p], 1500) })));
    }
    this.said.replaceChildren(...parts, this.result);
  }

  private rows(set: Rebar, g: Group | null): void {
    this.tabs.hidden = this.body.hidden = !g;
    if (!g) return;
    const head = (list: string[]): HTMLElement => h('thead', {}, h('tr', {}, ...list.map((c) => h('th', { scope: 'col' }, uiText(c)))));
    const tab = (v: 'names' | 'sizes', label: string): HTMLButtonElement => {
      const b = this.button(label, () => ((this.view = v), this.render()));
      b.setAttribute('aria-pressed', String(this.view === v));
      if (this.view === v) b.classList.add('primary');
      return b;
    };
    const cell = (t: string): HTMLElement => h('td', t === '?' ? { class: 'bad' } : {}, t);
    // 파일로 내는 단추는 표 위에: 붙박이 단추가 두 줄이면 낮은 화면에서 볼 자리가 없다
    this.tabs.replaceChildren(tab('names', '번호마다'), tab('sizes', '지름마다'), this.button('CSV로 저장', () => this.save(set, 'csv')), this.button('엑셀로 저장', () => this.save(set, 'xlsx')));
    if (this.view === 'sizes') {
      const [mine, all] = [set.sums([g]), set.groups.length > 1 ? set.sums(set.groups) : []];
      const list = (sums: typeof mine): HTMLElement[] => sums.map((s) => h('tr', {}, h('td', {}, s.bar), cell(num(s.run, 2)), cell(num(s.kg, 2)), ...(g.opts.stock ? [cell(s.sticks === null ? '?' : String(s.sticks))] : [])));
      const cols = ['철근 지름', '모두의 길이(m)', '무게(kg)', ...(g.opts.stock ? ['정척의 수'] : [])];
      return this.body.replaceChildren(h('table', { translate: 'no' }, head(cols), h('tbody', {}, ...list(mine), ...(all.length ? [h('tr', {}, h('th', { scope: 'colgroup', colspan: String(cols.length) }, uiText('모든 부재'))), ...list(all)] : []))));
    }
    const many = g.opts.times > 1;
    const rows = set.rows(g, uiText);
    this.body.replaceChildren(h('table', { translate: 'no' }, head(['철근 번호', '철근 지름', '한 가닥의 길이(mm)', many ? '모두의 개수' : '철근 개수', '무게(kg)']), h('tbody', {}, ...rows.map((r) => {
      const on = r.bars.some((o) => o.id === this.sel);
      return h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', style: 'white-space:nowrap', 'aria-pressed': String(on), onclick: () => this.next(set, r.bars) }, r.bars.length > 1 ? `${r.name} (${r.bars.length})` : r.name)), h('td', {}, r.bar), cell(num(r.long)), cell(num(r.all)), cell(num(r.kg, 2)));
    }))));
  }

  private boxes(set: Rebar, g: Group | null): void {
    const open = [...this.forms.querySelectorAll('details')].map((d) => (d.hidden ? undefined : d.open));
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const none = (): HTMLElement => h('details', { hidden: true });
    const { viewOnly } = this.app;
    const units = INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[4, 5, 6, 1, 2].map((u) => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr] as const)], String(set.unitSet), (v) => (set.setUnit(Number(v)), this.render())))];
    const many = box(4, false, '여러 도면', ...barBox(this.app, set, (text, bad) => this.tell(text, bad), () => this.set === set && this.render()));
    if (!g) return this.forms.replaceChildren(none(), viewOnly || !units.length ? none() : box(1, true, '부재와 세는 법', ...units), none(), none(), many);
    if (viewOnly) return this.forms.replaceChildren(none(), none(), none(), this.cuts(set, g, box), many);
    const { opts } = g;
    const { id } = g;
    const put = (f: (o: Opts) => void): void => this.to((s) => ((x) => x && f(x.opts))(s.groups.find((x) => x.id === id)));
    const rule = box(1, false, '부재와 세는 법',
      ...units,
      this.field('부재의 이름', this.text(opts.title, (v) => (put((o) => void (o.title = v.slice(0, 120))), null), uiText('이름 없음'))),
      this.field('같은 부재의 수', this.number(opts.times, (v) => put((o) => void (o.times = v!)), { least: 1, whole: true })),
      this.field('나누어떨어지지 않는 칸', this.select([['up', '올림(간격이 넓어지지 않게)'], ['down', '버림']], opts.up ? 'up' : 'down', (v) => put((o) => void (o.up = v === 'up')))),
      this.field('범위의 양 끝에서 저마다 빼는 길이(mm)', this.number(opts.inset, (v) => put((o) => void (o.inset = v!)), { least: 0 })),
      this.field('정척', this.select([['0', '나누지 않음'], ...[...new Set([8000, 10000, 12000, ...(opts.stock ? [opts.stock] : [])])].sort((a, b) => a - b).map((v) => [String(v), `${v / 1000} m`] as const)], String(opts.stock), (v) => put((o) => void (o.stock = Number(v))))),
      this.field('그린 길이 1의 실제 길이', this.number(opts.scale, (v) => put((o) => void (o.scale = v!)), { least: 0.001 })),
      this.field('글자 높이(그린 mm)', this.number(opts.tall || null, (v) => put((o) => void (o.tall = v ?? 0)), { least: 0.1, empty: String(Math.round(set.tall(g) * 10) / 10) })),
      h('p', { class: 'dim' }, '배근이 구조에 맞는지와 이음 길이가 기준에 맞는지는 보지 않습니다. 구부리며 늘어나는 길이는 빼지 않습니다.'),
      h('div', { class: 'rq-row' }, this.button('새 부재로 읽기', () => this.run('MORE'))),
    );
    const kinds = [...new Map(g.bars.map((o) => [nameOf(o.v.grade, o.v.d), o.v])).entries()].sort((a, b) => a[1].d - b[1].d);
    const every = (v: Values, f: (v: Values) => void): void => this.to((s) => s.groups.forEach((x) => x.bars.forEach((o) => o.v.d === v.d && o.v.grade === v.grade && f(o.v))));
    const sizes = box(2, g.bars.some((o) => o.faults.has('lap')), '지름마다의 이음 길이와 단위 무게',
      h('p', { class: 'dim' }, 'D10 ~ D41의 단위 무게는 KS D 3504의 값으로 알려진 것이고, D6 · D8 · D51과 원형철근은 지름에서 셈한 것입니다. 다르면 고치십시오.'),
      ...kinds.flatMap(([n, v]) => [
        this.field(uiFill('{0} 이음 길이(mm)', n), this.number(v.lap, (x) => every(v, (y) => void (y.lap = x)), { least: 0, empty: uiText('모름') })),
        this.field(uiFill('{0} 단위 무게(kg/m)', n), this.number(v.unit, (x) => every(v, (y) => void (y.unit = x)), { least: 0.001, empty: String(unitOf(v.grade, v.d)) })),
      ]),
    );
    this.forms.replaceChildren(this.one(set, box), rule, sizes, this.cuts(set, g, box), many);
  }
  /** 고른 철근의 값 */
  private one(set: Rebar, box: (i: number, on: boolean, title: string, ...kids: HTMLElement[]) => HTMLElement): HTMLElement {
    const o = this.chosen(set);
    if (!o) return h('details', { hidden: true });
    const { id, v } = o;
    const put = (f: (v: Values) => void): void => this.to((s) => ((x) => x && f(x.v))(this.find(s, id)));
    const said = [o.text ?? uiText('이은 글 없음'), ...(o.long === null ? [] : [`${uiText('한 가닥')} ${Math.round(o.long)} mm`]), ...(o.ranges.length ? [`${uiText('범위')} ${o.ranges.map((r) => Math.round(r)).join(' + ')} mm`] : []), ...(o.places === null || v.gap === null ? [] : [`${uiText('범위 ÷ 간격')} ${o.ranges.map((r) => fixed((r - 2 * (set.mine?.opts.inset ?? 0)) / v.gap!, 2)).join(' + ')}`, `${uiText('놓이는 자리')} ${o.places}`]), ...(o.count === null ? [] : [uiFill('{0}가닥', String(o.count))])].join(' \u00b7 ');
    const sizes = [...new Set([...(v.grade === '\u03c6' ? [6, 9, 12, 13, 16, 19, 22, 25] : SIZES), v.d])].sort((a, b) => a - b);
    return box(0, true, '고른 철근',
      h('p', {}, own(said)),
      ...(v.of > 1 ? [h('p', { class: 'dim' }, own(uiFill(v.full ? '한 글에 적힌 {0}가지 가운데 {1}째입니다. 저마다 적힌 간격으로 셌습니다.' : '번갈아 놓이는 {0}가지 가운데 {1}째입니다. 저마다 적힌 간격의 {0}배로 놓입니다.', String(v.of), String(v.turn + 1))))] : []),
      ...(o.written === null ? [] : [h('p', { class: 'bad' }, own(uiFill('글에는 L={0} mm로 적혀 있습니다.', String(o.written))))]),
      h('div', { class: 'rq-row' }, this.button('철근의 선 고르기', () => this.run('LINE'), !o.shape), ...(v.gap === null ? [] : [this.button('범위의 선 · 치수 고르기', () => this.run('SPAN'), !o.ranges.length), this.button('범위를 두 점으로', () => this.run('GAUGE'))]), this.button('이 철근 빼기', () => this.run('DROP'))),
      this.field('철근 번호', this.text(v.name, (x) => (x && x.length <= 60 ? (put((y) => void (y.name = x)), null) : uiText('비었거나 너무 긴 이름입니다. 앞의 이름으로 두었습니다.')))),
      this.field('철근 지름', this.select(sizes.map((d) => [String(d), nameOf(v.grade, d)] as const), String(v.d), (x) => put((y) => void (y.d = Number(x))), true)),
      this.field('개수를 세는 법', this.select([['gap', '간격에서'], ['n', '개수를 넣음']], v.gap === null ? 'n' : 'gap', (x) => put((y) => (x === 'gap' ? ((y.gap = 200), (y.n = null)) : ((y.n = o.places === null ? 1 : o.places * y.each), (y.gap = null), (y.each = 1)))))),
      ...(v.gap === null
        ? [this.field('철근 개수(한 겹)', this.number(v.n, (x) => put((y) => void (y.n = x!)), { least: 1, whole: true }))]
        : [
            this.field('간격(mm)', this.number(v.gap, (x) => put((y) => void (y.gap = x!)), { least: 10 })),
            ...(v.of > 1 ? [this.field('한 글에 적힌 지름들', this.select([['turn', '번갈아 놓임'], ['full', '저마다 적힌 간격으로']], v.full ? 'full' : 'turn', (x) => this.to((s) => ((y) => y && s.mates(s.groups.find((g) => g.bars.includes(y))!, y).forEach((z) => (z.v.full = x === 'full')))(this.find(s, id)))))] : []),
            this.field('한 자리의 가닥', this.number(v.each, (x) => put((y) => void (y.each = x!)), { least: 1, whole: true })),
            this.field('끝을 세는 법', this.select(Object.entries(ENDS), v.ends, (x) => put((y) => void (y.ends = x as Ends)))),
            this.field('넣은 범위(mm, +로 이음)', this.text(v.ranges.join(' + '), (x) => {
              const list = x ? x.split(/[+;]/).map((t) => parseDecimal(t.trim().replace(/(\d),(?=\d{3}(?!\d))/g, '$1'))) : [];
              if (!list.every((n) => Number.isFinite(n) && n > 0)) return uiText('0보다 큰 길이를 +로 이어 넣으십시오. 앞의 값으로 두었습니다.');
              put((y) => void (y.ranges = list));
              return null;
            }, uiText('없음'))),
          ]),
      this.field('겹(위아래면 2)', this.number(v.faces, (x) => put((y) => void (y.faces = x!)), { least: 1, whole: true })),
      this.field('그리지 않은 갈고리, 처음(mm)', this.number(v.hookA, (x) => put((y) => void (y.hookA = x!)), { least: 0 })),
      this.field('그리지 않은 갈고리, 끝(mm)', this.number(v.hookB, (x) => put((y) => void (y.hookB = x!)), { least: 0 })),
      this.field('더하는 정착 길이(mm)', this.number(v.more, (x) => put((y) => void (y.more = x!)), { least: 0 })),
    );
  }
  /** 정척에서 자르는 꼴 */
  private cuts(set: Rebar, g: Group, box: (i: number, on: boolean, title: string, ...kids: HTMLElement[]) => HTMLElement): HTMLElement {
    if (!g.opts.stock) return h('details', { hidden: true });
    const sums = set.sums([g]).filter((s) => s.stock);
    const m = (v: number): string => fixed(v / 1000, 2);
    return box(3, false, '정척에서 자르기',
      h('p', { class: 'dim' }, '긴 것부터 남은 자리에 채워 자른 것입니다. 더 적게 드는 자르기가 있을 수 있어, 가장 적어도 드는 수를 함께 적습니다. 톱날의 폭은 세지 않습니다.'),
      ...sums.flatMap((s) => {
        const { plans, sticks, least } = s.stock!;
        const key = `cut ${s.bar}`;
        const shown = this.all.has(key) ? plans : plans.slice(0, PAGE);
        return [
          h('p', {}, own(`${s.bar}: ${uiFill('정척 {0}본(적어도 {1}본), 남는 길이 {2} m', String(sticks), String(least), fixed(s.left!, 2))}`)),
          ...shown.map((c) => h('p', { class: 'dim' }, own(`${c.n} \u00d7 [${c.cuts.map((x) => `${m(x.long)}${x.n > 1 ? ` \u00d7 ${x.n}` : ''}`).join(' + ')}] ${uiFill('남음 {0}', m(c.left))}`))),
          ...(shown.length < plans.length ? [h('button', { type: 'button', class: 'btn', onclick: () => (this.all.add(key), this.render()) }, uiFill('{0}개 더 보기', String(plans.length - shown.length)))] : []),
        ];
      }),
    );
  }

  private save(set: Rebar, kind: 'csv' | 'xlsx'): void {
    const sheet = set.file(uiText);
    const name = uiFill('{0}_철근일람표', baseName(set.st.saveName));
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i === 4 || i === 5 ? 28 : 16)), uiText('철근 일람표'), { cols: new Set([1, 6, 7, 8, 9, 10, 11]), places: 2 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`));
  }

  // --- 화면 -------------------------------------------------------------------------------

  /** 한 줄에 여럿이면 누를 때마다 다음 것 */
  private next(set: Rebar, bars: readonly Own[]): void {
    const i = bars.findIndex((o) => o.id === this.sel);
    if (i >= 0 && i === bars.length - 1) {
      this.sel = '';
      return this.render();
    }
    this.choose(set, bars[i + 1]!, false);
  }
  private choose(set: Rebar, o: Own, stay: boolean): void {
    this.sel = this.sel === o.id && !stay ? '' : o.id;
    this.render();
    if (!this.sel) return;
    const f = 1 / (set.k * (set.mine?.opts.scale ?? 1));
    const spans = o.links.span.flatMap((e) => ((s) => (s?.line ? [s.line.a, s.line.b] : []))(set.spanOf(e)));
    const pts = [...(o.shape?.pts.map((p) => ({ x: p.x * f, y: p.y * f })) ?? []), ...spans, ...(o.m ? [o.m.put] : [])];
    if (pts.length) this.frame(set, pts, 500);
    this.forms.querySelector('details:not([hidden])')?.scrollIntoView?.({ block: 'nearest' });
  }
  private frame(set: Rebar, pts: readonly Vec2[], more: number): void {
    const r = more / set.k;
    const b = pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }

  private paint({ g, W, dark }: QuickPaint): void {
    const { set, app } = this;
    if (!set) return;
    if (this.el) this.el.hidden = app.active !== set.st || !!set.st.blockEdit;
    if (app.active !== set.st || set.st.space !== MODEL_SPACE || set.st.blockEdit) return;
    if (set.late && !app.busyCommand)
      queueMicrotask(() => {
        if (this.set !== set || !set.late || app.busyCommand) return;
        set.load();
        this.kept = null;
        // 도면이 바뀌었으면(명령 취소) 앞의 알림은 옛것이다
        this.result.hidden = true;
        this.render();
        void this.look(set);
      });
    const group = set.mine;
    if (!group) return;
    const [green, red] = dark ? ['#57d68d', '#ff8577'] : ['#1c7f45', '#c4342b'];
    const f = 1 / (set.k * group.opts.scale);
    const stroke = (pts: readonly Vec2[], color: string, wide: number, dash: number[] = []): void => {
      g.beginPath();
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(W(p.x, p.y)));
      [g.strokeStyle, g.lineWidth] = [color, wide];
      g.setLineDash(dash);
      g.stroke();
    };
    g.save();
    for (const o of group.bars) {
      const on = o.id === this.sel;
      if (!on && o.count !== null && o.long !== null) continue;
      const color = on ? green : red;
      if (o.shape) stroke(o.shape.pts.map((p) => ({ x: p.x * f, y: p.y * f })), color, on ? 4 : 2);
      if (on) for (const e of o.links.span) ((s) => s?.line && stroke([s.line.a, s.line.b], color, 2.5, [7, 4]))(set.spanOf(e));
      if (o.m) {
        const q = W(o.m.put.x, o.m.put.y);
        g.beginPath();
        g.arc(q.x, q.y, 13, 0, 2 * Math.PI);
        [g.strokeStyle, g.lineWidth] = [color, 2];
        g.setLineDash([]);
        g.stroke();
      }
    }
    g.restore();
  }
}
