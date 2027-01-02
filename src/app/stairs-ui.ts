/**
 * 계단의 판과 화면의 그림(STAIR — 811차). 셈은 stairs.ts와 edit/stair. 판의 꼴은 배관 · 배선 수량(runqty-ui.ts)과 같다
 *  - 셈한 값의 표가 먼저이고, 넣은 값과 어긋난 것을 그 위에 말한다. 크기 · 꼴 · 단면의 칸은 접어 둔다
 *  - 새로 넣을 계단이면 칸만 바뀌고, 이미 넣은 계단이면 칸을 고칠 때마다 그 계단의 평면 · 단면 · 표가 도면에서 함께 바뀐다(명령 취소 한 번)
 *  - 자리를 세 점으로 찍으면 그 안에 드는 꼴들을 보이고, 고른 것을 도면 위에 미리 그린다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { fixed } from '../edit/points/frame';
import type { PlanKind } from '../edit/stair/plan';
import { type Fault, type Fit, type Form, type StairSpec, faultyTier, fitsIn, hasLanding, heightOf, mixedRises, narrowest, overRoom, paceOf, tiersOf, treadsOf, woundIn } from '../edit/stair/shape';
import { flatBent } from '../edit/stair/wind';
import type { App, CommandContext } from './app';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { nameOrder } from './nameorder';
import { RUN_STYLE, onTop } from './runqty-ui';
import { type Drawn, type Stairs, short, stairsOf } from './stairs';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const FORM: Record<Form, string> = { one: '곧은 계단', two: '참이 있는 곧은 계단', ell: 'ㄱ자로 꺾는 계단', you: 'ㄷ자로 되돌아오는 계단', wel: 'ㄱ자로 도는 돌음계단', wyu: 'ㄷ자로 도는 돌음계단', spi: '나선 계단' };
const KIND: Record<PlanKind, string> = { low: '맨 아래층', mid: '가운데층', top: '맨 위층' };

/** 세 점으로 찍은 자리: 오르기 시작하는 구석, 오르는 쪽, 길이와 폭(mm) */
interface Room {
  at: Vec2;
  turn: number;
  long: number;
  wide: number;
  hand: 1 | -1;
}
const panels = new WeakMap<App, StairPanel>();

/** STAIR: arg는 판의 단추가 준다 — FIT 자리를 찍어 드는 꼴 찾기, PUT 고른 꼴 넣기, PLAN 평면 넣기, CUT 단면 넣기, T 표 넣기, SET 고친 칸을 도면에, ALL 사람이 고친 그림도 다시 */
export async function stairs(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new StairPanel(app);
  panels.set(app, panel);
  const act = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && act !== 'T' && act !== 'SET' && act !== 'ALL') await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  const live = (): boolean => app.active === st && !ctx.signal?.aborted;
  if (!live()) return;
  const set = stairsOf(app, st);
  if (!act) return panel.show(set);
  // 도면에서 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(act !== 'SET' && act !== 'ALL' && act !== 'PUT');
  try {
    if (act === 'FIT') await panel.fit(ctx, set, live);
    else if (act === 'PUT') await panel.putFit(ctx, set);
    else if (act === 'PLAN') await panel.plan(ctx, set, live);
    else if (act === 'CUT') await panel.section(ctx, set, live);
    else if (act === 'T') await panel.table(ctx, set);
    else if (act === 'SET' || act === 'ALL') await panel.apply(ctx, set, act === 'ALL');
  } finally {
    panel.asking(false);
  }
}

class StairPanel {
  private el: HTMLElement | null = null;
  private set: Stairs | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '계단의 단' });
  private readonly acts = h('div', { class: 'rq-acts' });
  private room: Room | null = null;
  private fits: Fit[] = [];
  private pick = 0;
  /** 도면에 적용할, 칸에서 고친 값 */
  private wait: { spec: Partial<StairSpec>; name?: string; tall?: number } | null = null;
  /** 보고 있는 그려진 계단과, 그것과 견줄 층고(0이면 칸의 층고). 넣은 계단의 층고는 바꾸지 않는다 */
  private at = -1;
  private floor = 0;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '계단' }, h('div', { class: 'rq-head' }, h('h2', {}, '계단'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.forms), this.acts);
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
  show(set: Stairs): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.room, this.fits, this.at, this.floor] = [null, [], -1, 0];
    this.set = set;
    // 도면에 계단이 하나만 있으면 그것을 고치려는 것이다
    if (!set.id && set.own.length === 1 && !this.fits.length) set.id = set.own[0]!.id;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.stairs = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.stairs = null;
    this.app.view.requestOverlay();
    if (inside) (document.activeElement as HTMLElement | null)?.blur();
  }
  asking(on: boolean): void {
    this.el?.classList.toggle('asking', on);
  }
  private tell(text: string, bad = false): void {
    this.result.className = bad ? 'bad' : '';
    this.result.replaceChildren(own(text));
    this.result.hidden = this.said.hidden = false;
    this.result.scrollIntoView?.({ block: 'nearest' });
  }

  // --- 명령에서 부르는 것 -----------------------------------------------------------------

  /** 오르기 시작하는 구석과 오르는 쪽 */
  private async start(ctx: CommandContext, first: string): Promise<{ at: Vec2; to: Vec2 } | null> {
    const a = await ctx.getPoint(first);
    if (!('point' in a)) return null;
    const b = await ctx.getPoint('오르는 쪽의 끝점 지정:', { base: a.point });
    if (!('point' in b)) return null;
    const [at, to] = [a.point, b.point].map(({ x, y }) => ({ x, y })) as [Vec2, Vec2];
    return Math.hypot(to.x - at.x, to.y - at.y) > 0 ? { at, to } : null;
  }
  async fit(ctx: CommandContext, set: Stairs, live: () => boolean): Promise<void> {
    const got = await this.start(ctx, '계단이 들어갈 자리에서 오르기 시작하는 구석 지정:');
    if (!got || !live()) return;
    const { at, to } = got;
    const turn = Math.atan2(to.y - at.y, to.x - at.x);
    const side = (p: Vec2): number => (p.y - at.y) * Math.cos(turn) - (p.x - at.x) * Math.sin(turn);
    const box = (q: Vec2): number[] => ((d) => [at, to, { x: to.x - Math.sin(turn) * d, y: to.y + Math.cos(turn) * d }, { x: at.x - Math.sin(turn) * d, y: at.y + Math.cos(turn) * d }].flatMap((p) => [p.x, p.y]))(side(q));
    const c = await ctx.getPoint('자리의 폭을 정할 점 지정:', { base: to, rubber: (q) => [{ pts: box(q), closed: true, dashed: true }] });
    if (!('point' in c) || !live()) return;
    const mm = set.mm ?? 1;
    const wide = side(c.point) * mm;
    this.room = { at, turn, long: Math.hypot(to.x - at.x, to.y - at.y) * mm, wide: Math.abs(wide), hand: wide < 0 ? -1 : 1 };
    this.show(set);
    this.refit(set);
    this.tell(this.fits.length ? uiFill('이 자리에 드는 꼴 {0}개를 찾았습니다. 고르면 도면 위에 보입니다.', String(this.fits.length)) : uiText('이 자리에 드는 꼴이 없습니다. 자리를 넓히거나 폭 · 디딤판 · 참의 값을 줄여 보십시오.'), !this.fits.length);
  }
  /** 자리에 드는 꼴을 지금 값으로 다시 */
  private refit(set: Stairs): void {
    const { room } = this;
    const from = { ...set.spec, hand: room?.hand ?? set.spec.hand };
    this.fits = room ? [...fitsIn(room.long, room.wide, from), ...woundIn(room.long, room.wide, from)].sort((a, b) => a.faults.length - b.faults.length) : [];
    this.pick = 0;
    this.render();
  }
  async putFit(ctx: CommandContext, set: Stairs): Promise<void> {
    const [{ room }, fit] = [this, this.fits[this.pick]];
    if (!room || !fit) return;
    const done = await set.put(set.cfg.kind, room.at, room.turn, ctx, fit.spec);
    if (!done) return;
    [this.room, this.fits] = [null, []];
    this.show(set);
    this.tell(uiText('계단을 넣었습니다. 칸에서 값을 고치면 이 계단의 그림이 함께 바뀝니다.'));
  }
  async plan(ctx: CommandContext, set: Stairs, live: () => boolean): Promise<void> {
    const got = await this.start(ctx, '첫 단의 바깥 구석 지정:');
    if (!got || !live()) return;
    if (await set.put(set.cfg.kind, got.at, Math.atan2(got.to.y - got.at.y, got.to.x - got.at.x), ctx)) this.placed(set);
  }
  async section(ctx: CommandContext, set: Stairs, live: () => boolean): Promise<void> {
    const { pic } = set.picture(set.spec, 'cut', set.tall(), false);
    const mm = set.mm ?? 1;
    const rings = pic.paths.filter((p) => p.pen === 'cut').map((p) => p.pts);
    const p = await ctx.getPoint('단면에서 첫 단이 바닥에 닿는 자리 지정:', { rubber: (q) => rings.map((r) => ({ pts: r.flatMap((v) => [q.x + v.x / mm, q.y + v.y / mm]), closed: true })) });
    if (!('point' in p) || !live()) return;
    if (await set.put('cut', { x: p.point.x, y: p.point.y }, 0, ctx)) this.placed(set);
  }
  private placed(set: Stairs): void {
    this.show(set);
    this.tell(uiText('계단을 넣었습니다. 칸에서 값을 고치면 이 계단의 그림이 함께 바뀝니다.'));
  }
  async table(ctx: CommandContext, set: Stairs): Promise<void> {
    if (!set.mine) return ctx.print('먼저 평면이나 단면을 넣으십시오.', 'err');
    if ((await set.insertTable(ctx)) && this.set === set) {
      this.render();
      this.tell(uiText('표를 넣었습니다. 계단의 값을 고치면 표도 함께 바뀝니다.'));
    }
  }
  /** 칸에서 고친 값을 그 계단의 그림들에 */
  async apply(ctx: CommandContext, set: Stairs, force: boolean): Promise<void> {
    const { wait } = this;
    this.wait = null;
    if (!wait && !force) return;
    const n = await set.change(wait?.spec ?? {}, ctx, { name: wait?.name, tall: wait?.tall, force });
    if (this.set !== set) return;
    this.render();
    const { hand, locked } = set.kept;
    if (n !== null) this.tell([n ? uiFill('그림 {0}개를 다시 그렸습니다.', String(n)) : uiText('바꿀 것이 없습니다.'), ...(locked ? [uiFill('잠긴 도면층의 그림 {0}개는 두었습니다.', String(locked))] : [])].join(' '), hand + locked > 0);
  }

  // --- 칸 ---------------------------------------------------------------------------------

  private run(arg: string): void {
    void this.app.run('STAIR', arg);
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
  /** 수의 칸. 아니면 앞의 값으로 되돌리고 까닭을 말한다. empty = 0을 빈 칸으로 */
  private number(key: keyof StairSpec, { least = 0, max = Infinity, empty = '', whole = false }: { least?: number; max?: number; empty?: string; whole?: boolean } = {}): HTMLInputElement {
    const value = this.set!.spec[key] as number;
    return this.box(value, (v) => this.to({ [key]: v }), { least, max, empty, whole });
  }
  private box(value: number, take: (v: number) => void, { least = 0, max = Infinity, empty = '', whole = false }: { least?: number; max?: number; empty?: string; whole?: boolean }): HTMLInputElement {
    const shown = empty && !value ? '' : String(Math.round(value * 1000) / 1000);
    const i = h('input', { type: 'text', inputmode: whole ? 'numeric' : 'decimal', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: shown, ...(empty ? { placeholder: empty } : {}) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = empty && !i.value.trim() ? 0 : parseDecimal(i.value);
      if (Number.isFinite(v) && (v >= least || (empty && !v)) && v <= max && (!whole || Number.isInteger(v))) return void (v !== value && take(v));
      i.value = shown;
      this.tell(max < Infinity ? uiFill('{0}부터 {1}까지의 수를 넣으십시오. 앞의 값으로 두었습니다.', String(least), String(max)) : uiFill('{0} 이상의 수를 넣으십시오. 앞의 값으로 두었습니다.', String(least)), true);
    });
    return i;
  }
  private check(label: string, on: boolean, change: (on: boolean) => void): HTMLElement {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = on;
    i.addEventListener('change', () => change(i.checked));
    return h('div', { class: 'rq-line' }, h('label', {}, i, h('span', {}, label)));
  }
  /** 값을 바꾼다. 넣은 계단이면 명령으로(되돌릴 수 있게), 새 계단이면 칸만 */
  private to(spec: Partial<StairSpec>): void {
    const { set } = this;
    if (!set) return;
    // 층고나 꼴이 바뀌면 정해 둔 챌판의 수와 첫 구간의 몫은 셈한 것으로 돌린다: 옛 수로는 넣은 가장 높은 값을 넘을 수 있다
    const more: Partial<StairSpec> = 'rise' in spec || 'rises' in spec || 'form' in spec || 'maxRiser' in spec ? { risers: 0, first: 0, ...('form' in spec ? { wind: 0, sweep: 0 } : {}), ...spec } : 'wind' in spec ? { first: 0, ...spec } : 'risers' in spec ? { first: 0, ...spec } : { ...spec };
    // 층마다의 층고는 층의 수와 함께 간다: 늘린 층은 맨 위층과 같게
    const { rises, rise } = set.spec;
    if (more.rises?.length) more.floors = more.rises.length;
    else if (more.floors && rises.length) more.rises = Array.from({ length: more.floors }, (_, k) => rises[k] ?? rises.at(-1) ?? rise);
    if (!set.mine) {
      set.set({ spec: { ...set.cfg.spec, ...more } });
      if (this.room) this.refit(set);
      else this.render();
      return;
    }
    this.wait = { ...this.wait, spec: { ...this.wait?.spec, ...more } };
    this.run('SET');
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    const at = document.activeElement;
    const nameOf = (x: Element): string | null => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    this.notes(set);
    this.rows(set);
    this.boxes(set);
    const { viewOnly } = this.app;
    const mine = !!set.mine;
    const plan = this.button('평면 넣기', () => this.run('PLAN'), !mine && !this.fits.length);
    const cut = this.button('단면 넣기', () => this.run('CUT'));
    const table = this.button('표 넣기', () => this.run('T'));
    table.disabled = !mine;
    this.acts.hidden = viewOnly;
    this.acts.replaceChildren(plan, cut, table, this.button('자리에 맞는 꼴 찾기', () => this.run('FIT')));
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
  }

  private notes(set: Stairs): void {
    const { stair, head, faults } = set.look();
    const { spec, h: riser, g } = stair;
    const { mine } = set;
    const p = (text: string, cls = '', ...more: (Node | string)[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const tiers = tiersOf(stair);
    const mixed = mixedRises(spec);
    /** 층마다 다르면 어긋난 첫 층을 말한다 */
    const at = (f: Fault): { t: typeof stair; on: string } => ((k) => ({ t: tiers[k]!.stair, on: mixed ? `${uiText('층')} ${k + 1}: ` : '' }))(faultyTier(stair, f));
    const say: Record<Fault, () => string> = {
      riser: () => (({ t, on }) => on + uiFill('챌판 {0} mm가 넣은 가장 높은 값 {1} mm보다 높습니다.', short(t.h), short(spec.maxRiser)))(at('riser')),
      tread: () => uiFill('디딤판 {0} mm가 넣은 가장 좁은 값 {1} mm보다 좁습니다.', short(g), short(spec.minTread)),
      pace: () => (({ t, on }) => on + uiFill('걸음 {0} mm가 넣은 범위 {1} ~ {2} mm를 벗어납니다.', short(paceOf(t)), short(spec.paceLow), short(spec.paceHigh)))(at('pace')),
      head: () => (head!.d > 0 ? uiFill('머리 위 {0} mm가 넣은 값 {1} mm보다 낮습니다.', short(head!.d), short(spec.head)) : uiText('계단판이나 위층의 바닥이 단에 닿아 지나갈 수 없는 데가 있습니다.')),
      room: () => uiFill('찍은 자리 {0} × {1} mm를 {2} mm 넘칩니다.', short(spec.roomLong), short(spec.roomWide), short(overRoom(stair))),
      narrow: () => `${uiFill('도는 디딤판의 안쪽 끝 {0} mm가 넣은 가장 좁은 폭 {1} mm보다 좁습니다.', short(narrowest(stair)), short(spec.narrow))} ${uiText(spec.form === 'spi' ? '기둥이나 디딤판을 넓히십시오.' : '도는 디딤판의 수나 기둥을 늘리십시오.')}`,
      wind: () => uiFill('재는 줄에서 구석을 다 도는 데 디딤판 {0}개가 들어 {0}개로 보았습니다.', String(stair.wind!.k)),
      post: () => uiText('재는 줄이 안쪽 기둥을 지납니다. 기둥을 줄이거나 재는 줄을 안쪽에서 더 띄우십시오.'),
      landing: () => uiFill('ㄱ자로 꺾는 참은 폭보다 짧을 수 없어 {0} mm로 보았습니다.', short(spec.width)),
    };
    const { hand } = set.kept;
    this.said.replaceChildren(
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「크기」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(set.own.length
        ? [this.field('계단', this.select([...set.own.map((o) => [o.id, o.name] as const), ['', uiText('새로 넣을 계단')]], set.id ?? '', (v) => {
            // 새 계단은 보던 계단의 값에서 시작한다
            if (!v) set.set({ spec: { ...set.spec, roomLong: 0, roomWide: 0 } });
            set.id = v || null;
            [set.kept, this.result.hidden] = [{ hand: 0, locked: 0 }, true];
            this.render();
          }, true))]
        : []),
      ...(this.idle ? [] : [p(mixed ? uiFill('오르는 층 {0}개 · 챌판 모두 {1}개 · 오르는 높이 {2} mm · 디딤판 {3} mm', String(tiers.length), String(tiers.reduce((n, t) => n + t.stair.n, 0)), short(heightOf(stair)), short(g)) : uiFill('챌판 {0} × {1} = {2} mm · 디딤판 {3} × {4} mm', String(stair.n), short(riser), short(spec.rise), String(treadsOf(stair)), short(g))), ...(stair.wind ? [p(uiFill('도는 디딤판 {0}개 · 재는 줄에서 모두 {1} mm · 안쪽 끝의 가장 좁은 폭 {2} mm', String(stair.wind.k), short(g), short(narrowest(stair))))] : []), ...faults.map((f) => p(say[f](), 'bad'))]),
      ...(this.idle ? [] : mine ? [p(uiFill('도면에 넣은 이 계단의 그림 {0}개가 함께 바뀝니다.', String(mine.views.length)), 'dim')] : [p(uiText('아직 넣지 않은 계단입니다. 값을 정하고 평면을 넣으십시오.'), 'dim')]),
      ...(mine?.uneven && !this.app.viewOnly ? [p(uiText('이 계단의 그림마다 적힌 값이 다릅니다.'), 'bad', ' ', h('button', { type: 'button', onclick: () => ((this.wait = { spec: { ...mine.spec } }), this.run('SET')) }, '지금 값으로 맞추기'))] : []),
      ...(hand ? [p(uiFill('사람이 고친 그림 {0}개는 그대로 두었습니다.', String(hand)), 'bad', ' ', h('button', { type: 'button', onclick: () => this.run('ALL') }, '고친 것도 다시 그리기'))] : []),
      this.result,
    );
    this.said.hidden = this.idle && !!set.mm && !set.own.length && this.result.hidden;
  }

  /** 보기 모드에서 고른 계단이 없으면 넣을 것도 볼 것도 없다: 그려진 계단만 보인다 */
  private get idle(): boolean {
    return this.app.viewOnly && !this.set?.mine;
  }
  private rows(set: Stairs): void {
    const { fits, pick } = this;
    this.body.hidden = this.idle;
    if (fits.length) {
      const cols = ['꼴', '챌판', '디딤판', '폭', '걸음', '남는 길이'].map(uiText);
      const line = (f: Fit, i: number): HTMLElement =>
        h(
          'tr',
          i === pick ? { class: 'on' } : {},
          h('td', {}, h('button', { type: 'button', 'aria-pressed': String(i === pick), onclick: () => ((this.pick = i), this.render()) }, uiText(FORM[f.spec.form]))),
          ...[`${f.stair.n} \u00d7 ${short(f.stair.h)}`, `${treadsOf(f.stair)} \u00d7 ${short(f.stair.g)}`, short(f.spec.width), short(paceOf(f.stair)), `${short(f.left[0])} \u00d7 ${short(f.left[1])}`].map((t, k) => h('td', k === 3 && f.faults.includes('pace') ? { class: 'bad' } : {}, t)),
        );
      this.body.replaceChildren(h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, ...fits.map(line))), h('div', { class: 'rq-row', style: 'padding:0 8px' }, this.button('이 꼴로 넣기', () => this.run('PUT'), true), this.button('그만두기', () => ((this.room = null), (this.fits = []), this.render()))));
      return;
    }
    const [, head, ...rows] = set.texts(uiText) as [string[], string[], ...string[][]];
    this.body.replaceChildren(h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...head.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, ...rows.map((r) => (r.slice(2).some(Boolean) ? h('tr', {}, ...r.map((c) => h('td', {}, c))) : h('tr', {}, h('td', { colspan: '3' }, r[0]!), h('td', { colspan: String(r.length - 3) }, r[1]!)))))));
  }

  private boxes(set: Stairs): void {
    const { cfg, spec, stair } = set;
    const open = [...this.forms.querySelectorAll('details')].map((d) => d.open);
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const num = (label: string, key: keyof StairSpec, more: Parameters<StairPanel['number']>[1] = {}): HTMLElement => this.field(label, this.number(key, more));
    const { mine } = set;
    const { wind } = stair;
    const spiral = spec.form === 'spi';
    const mixed = mixedRises(spec);
    const units = INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[4, 5, 6, 1, 2].map((u) => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr] as const)], String(cfg.mm), (v) => (set.set({ mm: Number(v) }), this.render())))];
    const sizes = box(0, true, '크기',
      ...units,
      h('p', { class: 'dim' }, '가장 높은 챌판과 가장 좁은 디딤판은 직접 정하십시오. 앱은 어느 규정에 맞는지 보지 않습니다.'),
      ...(mine ? [this.field('계단의 이름', this.name(set, mine.name))] : []),
      ...(mixed ? [] : [num('층고(mm)', 'rise', { least: 100 })]),
      this.field('층마다의 층고(mm). 아래층부터 띄어서', this.rises(set)),
      num('계단의 폭(mm)', 'width', { least: 100 }),
      num('챌판의 가장 높은 값(mm)', 'maxRiser', { least: 10 }),
      num('디딤판의 가장 좁은 값(mm)', 'minTread', { least: 10 }),
      ...(mixed ? [] : [num('챌판의 수', 'risers', { least: hasLanding(spec.form) ? 4 : wind && !spiral ? wind.k + 1 : 2, max: 200, empty: String(stair.n), whole: true })]),
      ...(spiral && spec.sweep ? [] : [num('디딤판의 너비(mm)', 'tread', { least: 10, empty: short(stair.g) })]),
      num('걸음의 가장 작은 값(mm)', 'paceLow'),
      num('걸음의 가장 큰 값(mm)', 'paceHigh', { least: spec.paceLow }),
    );
    const turned = hasLanding(spec.form);
    const shape = box(1, true, '꼴',
      this.field('계단의 꼴', this.select(Object.entries(FORM), spec.form, (v) => this.to({ form: v as Form }))),
      this.field(spec.form === 'one' || spec.form === 'two' ? '난간이 놓이는 쪽' : '꺾는 쪽', this.select([['1', '왼쪽'], ['-1', '오른쪽']], String(spec.hand), (v) => this.to({ hand: v === '-1' ? -1 : 1 }))),
      ...(turned ? [num('참의 길이(mm)', 'landing', { least: Math.ceil(stair.g) })] : []),
      ...(turned && !mixed ? [num('첫 구간의 챌판 수', 'first', { least: 2, max: stair.n - 2, empty: String(stair.runs[0]!.n), whole: true })] : []),
      ...(wind
        ? [
            h('p', { class: 'dim' }, '재는 줄은 안쪽 가장자리에서 300 mm로 시작합니다. 앱이 정한 값이니 따르는 기준에 맞게 고치십시오. 도는 디딤판을 늘리면 곧은 데의 단까지 함께 돌아 안쪽 끝이 넓어집니다.'),
            ...(spiral ? [num('나선이 도는 각(도)', 'sweep', { least: 10, max: 3600, empty: fixed((wind.sweep * 180) / Math.PI, 1) })] : [num('도는 디딤판의 수', 'wind', { least: 1, max: 200, empty: String(wind.k), whole: true })]),
            num('안쪽에서 재는 줄까지(mm)', 'walk', { least: 10, max: spec.width }),
            num(spiral ? '가운데 기둥의 지름(mm)' : '안쪽 기둥의 크기(mm)', 'post', { least: spiral ? 10 : 0 }),
            num('안쪽 끝의 가장 좁은 폭(mm)', 'narrow'),
            ...(spiral || mixed ? [] : [num('첫 구간의 챌판 수', 'first', { least: 1, max: stair.n - wind.k, empty: String(wind.before + 1), whole: true })]),
          ]
        : []),
      ...(spec.form === 'you' || spec.form === 'wyu' ? [num('두 구간의 사이(mm)', 'gap')] : []),
      num('오르는 층의 수', 'floors', { least: 1, max: 99, whole: true }),
    );
    const side = box(2, false, '단면과 머리 위',
      num('디딤판의 코(mm)', 'nosing', { max: Math.floor(stair.g / 2) }),
      num('계단판과 참의 두께(mm)', 'waist', { least: 10 }),
      num('층 바닥의 두께(mm)', 'slab', { least: 10 }),
      num('난간의 높이(mm)', 'rail'),
      num('맨 위층 바닥이 첫 단들을 덮은 길이(mm)', 'cover'),
      num('머리 위에 비워 둘 높이(mm)', 'head'),
      ...(spec.form === 'you' ? [this.field('단면에서 자르는 구간', this.select([['1', '처음 오르는 구간'], ['2', '되돌아오는 구간']], String(spec.cutRun), (v) => this.to({ cutRun: v === '2' ? 2 : 1 })))] : []),
    );
    const layers = [...set.st.doc.layers.values()].map((l) => l.name).filter((n) => !n.includes('|')).sort(nameOrder);
    const draw = box(3, false, '그리기',
      this.field('넣을 평면의 층', this.select(Object.entries(KIND), cfg.kind, (v) => (set.set({ kind: v as PlanKind }), this.render()))),
      ...(mixed && cfg.kind === 'mid' && spec.floors > 2 ? [this.field('아래에서 몇째 층의 평면', this.select(Array.from({ length: spec.floors - 1 }, (_, i) => [String(i + 1), String(i + 2)] as const), String(Math.min(cfg.level, spec.floors - 1)), (v) => (set.set({ level: Number(v) }), this.render())))] : []),
      num('평면을 자르는 높이(mm)', 'cutAt', { least: 1 }),
      this.check('치수도 넣기', cfg.dims, (on) => (set.set({ dims: on }), this.render())),
      this.field('글자 높이(mm)', this.box(mine?.views[0]?.m.tall ?? cfg.tall, (v) => {
        set.set({ tall: v });
        if (!set.mine) return this.render();
        this.wait = { ...this.wait, spec: { ...this.wait?.spec }, tall: v || set.tall() };
        this.run('SET');
      }, { empty: short(set.tall()) })),
      this.field('도면층', this.select([['', uiFill('{0} (도면에서 정함)', set.layer())], ...layers.map((n) => [n, n] as const)], layers.includes(cfg.layer) ? cfg.layer : '', (v) => (set.set({ layer: v }), this.render()), true)),
    );
    const none = h('details', { hidden: true });
    this.forms.replaceChildren(...(this.app.viewOnly ? [none, none.cloneNode() as HTMLElement, none.cloneNode() as HTMLElement, none.cloneNode() as HTMLElement] : [sizes, shape, side, draw]), box(4, this.app.viewOnly || (!!set.drawn.length && !set.own.length), '그려져 있던 계단', ...this.drawn(set)));
  }
  /** 층마다의 층고. 비우면 모든 층이 같다 */
  private rises(set: Stairs): HTMLInputElement {
    const shown = set.spec.rises.map(short).join(' ');
    const i = h('input', { type: 'text', inputmode: 'text', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: shown, placeholder: uiText('모두 같음') }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const list = i.value.split(/[\s;/]+|,(?=\s|$)/).filter(Boolean).map(parseDecimal);
      if (list.length < 100 && list.every((v) => v >= 100)) return void (list.map(short).join(' ') !== shown && this.to({ rises: list }));
      i.value = shown;
      this.tell(uiFill('{0} 이상의 수를 넣으십시오. 앞의 값으로 두었습니다.', '100'), true);
    });
    return i;
  }
  private name(set: Stairs, value: string): HTMLInputElement {
    const i = h('input', { type: 'text', value, translate: 'no', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = i.value.trim();
      if (v && !set.own.some((o) => o.id !== set.id && o.name === v)) {
        this.wait = { spec: {}, ...this.wait, name: v };
        return this.run('SET');
      }
      i.value = value;
      this.tell(uiText('비었거나 이미 있는 이름입니다. 앞의 이름으로 두었습니다.'), true);
    });
    return i;
  }

  /** 선으로 그려져 있던 계단들: 단을 센 것과, 층고 · 적힌 글과 맞는지 */
  private drawn(set: Stairs): HTMLElement[] {
    const { maxRiser } = set.spec;
    const rise = this.floor || set.spec.rise;
    const p = (text: string, cls = ''): HTMLElement => h('p', cls ? { class: cls } : {}, own(text));
    if (!set.drawn.length) return [h('p', { class: 'dim' }, '나란하고 사이가 같은 단의 선을 찾지 못했습니다. 디딤판의 너비가 구간 안에서 다른 계단과 돌음계단은 세지 않습니다.')];
    return [
      this.field('견줄 층고(mm)', this.box(rise, (v) => ((this.floor = v), this.render()), { least: 100 })),
      h('p', { class: 'dim' }, '단의 선 하나를 챌판 하나로 셉니다. 번호를 누르면 센 선에 차례가 보입니다.'),
      ...set.drawn.flatMap((d, i) => {
        const g = d.runs[0]!.g;
        const each = rise / d.n;
        const unsure = d.part || d.doubt;
        return [
          h(
            'div',
            { class: 'rq-said' },
            h('button', { type: 'button', translate: 'no', 'aria-pressed': String(this.at === i), 'aria-label': uiFill('그려진 계단 {0}', String(i + 1)), onclick: () => this.go(set, i) }, String(i + 1)), ' ', own(uiFill(d.part ? '보이는 챌판 {0}개 · 디딤판 {1} mm · 폭 {2} mm' : '챌판 {0}개 · 디딤판 {1} mm · 폭 {2} mm', String(d.n), short(g), short(d.runs[0]!.w))),
          ...(d.part ? [p(uiText(d.front ? '앞 구간만 셌습니다. 참 너머에 자른 선이 있어 모두 몇 단인지 모릅니다.' : '자른 선까지만 그려져 모두 몇 단인지 모릅니다.'), 'bad')] : []),
          ...(d.doubt ? [p(uiText('넓은 데의 가운데에 선이 있어 한 구간인지 나란한 두 구간인지 모릅니다.'), 'bad')] : []),
          ...(d.said && !d.part && d.said !== d.n ? [p(uiFill('도면에는 {0}단이라고 적혀 있습니다.', String(d.said)), 'bad')] : []),
          ...(unsure ? (d.said ? [p(uiFill('적힌 {0}단으로 층고를 나누면 챌판 {1} mm입니다.', String(d.said), short(rise / d.said)))] : []) : [p(uiFill(each > maxRiser + 0.05 ? '층고를 나누면 챌판 {0} mm입니다. 넣은 가장 높은 값 {1} mm보다 높습니다: 층고가 다르거나 세지 못한 단이 있을 수 있습니다.' : '층고를 나누면 챌판 {0} mm, 걸음 {2} mm입니다.', short(each), short(maxRiser), short(2 * each + g)), each > maxRiser + 0.05 ? 'bad' : '')]),
          ),
        ];
      }),
    ];
  }
  private go(set: Stairs, i: number): void {
    this.at = this.at === i ? -1 : i;
    this.render();
    const b = set.drawn[this.at]?.box;
    const r = 600 / (set.mm ?? 1);
    if (b) showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }

  // --- 그림 -------------------------------------------------------------------------------

  private paint({ g, W, dark }: QuickPaint): void {
    const { set, app } = this;
    if (!set) return;
    if (this.el) this.el.hidden = app.active !== set.st || !!set.st.blockEdit;
    if (app.active !== set.st || set.st.space !== MODEL_SPACE || set.st.blockEdit) return;
    if (set.late && !app.busyCommand)
      queueMicrotask(() => {
        if (this.set !== set || !set.late || app.busyCommand) return;
        set.load();
        this.at = -1;
        // 도면이 바뀌었으면(명령 취소) 앞의 알림은 옛것이다
        this.result.hidden = true;
        this.render();
      });
    const [blue, green] = dark ? ['#5aaaff', '#57d68d'] : ['#1959c8', '#1c7f45'];
    const stroke = (pts: readonly Vec2[], color: string, wide: number, shut = false): void => {
      g.beginPath();
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(W(p.x, p.y)));
      if (shut) g.closePath();
      [g.strokeStyle, g.lineWidth] = [color, wide];
      g.setLineDash([]);
      g.stroke();
    };
    g.save();
    const { room } = this;
    const fit = this.fits[this.pick];
    if (room) {
      const mm = set.mm ?? 1;
      const [c, s] = [Math.cos(room.turn), Math.sin(room.turn)];
      const at = (x: number, y: number): Vec2 => ({ x: room.at.x + (x * c - y * s) / mm, y: room.at.y + (x * s + y * c) / mm });
      const y = room.wide * room.hand;
      stroke([at(0, 0), at(room.long, 0), at(room.long, y), at(0, y)], green, 1.5, true);
      if (fit) {
        const { pic, from } = set.picture(fit.spec, set.cfg.kind, set.tall(), false);
        for (const l of pic.lines) stroke([l.a, l.b].map((p) => at(p.x - from.x, p.y - from.y)), blue, 1.5);
        for (const l of pic.paths) stroke(flatBent(l.pts, l.bows).map((p) => at(p.x - from.x, p.y - from.y)), blue, 1.5, l.shut);
      }
    }
    const seen: Drawn | undefined = set.drawn[this.at];
    if (seen) {
      let n = 0;
      g.font = canvasUiFont(11);
      [g.textAlign, g.textBaseline] = ['center', 'middle'];
      for (const r of seen.runs) {
        const at = r.lines.map((l) => W((l.a.x + l.b.x) / 2, (l.a.y + l.b.y) / 2));
        // 멀리서 보면 번호가 겹친다: 20화소마다 하나와, 구간의 첫째와 끝만
        let last: Vec2 | null = null;
        const end = at.at(-1)!;
        const far = (p: Vec2, q: Vec2 | null): boolean => !q || Math.hypot(p.x - q.x, p.y - q.y) >= 20;
        r.lines.forEach((l, i) => {
          stroke([l.a, l.b], green, 2.5);
          n++;
          const p = at[i]!;
          if (i < at.length - 1 && !(far(p, last) && far(p, end))) return;
          last = p;
          g.fillStyle = dark ? '#111' : '#fff';
          g.fillRect(p.x - 9, p.y - 7, 18, 14);
          g.fillStyle = green;
          g.fillText(String(n), p.x, p.y);
        });
      }
    }
    g.restore();
  }
}
