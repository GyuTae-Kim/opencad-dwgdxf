/**
 * 방의 전개도의 판과 화면의 그림(ROOMELEV — 819차). 셈은 elev.ts와 edit/elev. 판의 꼴은 배관 · 배선 수량(runqty-ui.ts)과 같다
 *  - 방을 고르면 벽마다의 작은 그림과 길이 · 문과 창이 보인다. 벽을 누르면 평면의 그 벽으로 가고, 그 벽의 문과 창의 높이를 넣는 칸이 열린다
 *  - 높이를 모르는 문과 창, 문인지 창인지 모르는 자리는 위에 모아 말한다. 앱이 짐작하지 않는다
 *  - 도면은 전개도를 넣거나 맞출 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { drawable } from '../edit/elev/draw';
import type { ElevCfg, Own } from '../edit/elev/mark';
import { fixed } from '../edit/points/frame';
import type { App, CommandContext } from './app';
import { type ElevRoom, type ElevWall, type Elevs, type OpenAt, elevsOf } from './elev';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { openingsIn } from './openread';
import { inRing } from './plandim';
import { RUN_STYLE, onTop } from './runqty-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';
import { HOLES, LENT } from './wallqty';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const OWNS: Record<Own, string> = { door: '문', window: '창문', open: '트인 데', wall: '벽(빼지 않음)' };
const SCALES = [20, 30, 40, 50, 60, 100];
const STYLE = `
.ev-walls{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;padding:6px 10px}
.ev-wall{display:flex;flex-direction:column;gap:2px;min-width:0;padding:4px;border:1px solid var(--border-soft);border-radius:6px;background:var(--bg-input);color:var(--text);font:inherit;text-align:start;cursor:pointer}
.ev-wall[aria-pressed=true]{border-color:var(--accent);background:var(--bg-hover)}
.ev-wall svg{width:100%;height:56px}
.ev-wall small{color:var(--text-dim);overflow-wrap:anywhere}
.ev-open{margin:6px 0;padding:4px 0;border-top:1px solid var(--border)}
`;
const mm = (v: number): string => fixed(v, 0);
const panels = new WeakMap<App, ElevPanel>();

/** ROOMELEV: arg는 판의 단추가 준다 — ROOM 평면에서 방 고르기, PUT 고른 방의 전개도 넣기, EVERY 모든 방, S 넣은 것 맞추기, ALL 사람이 고친 그림도, AREA 읽을 평면 두르기 */
export async function roomElev(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new ElevPanel(app);
  panels.set(app, panel);
  const act = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && act !== 'S' && act !== 'ALL') await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  const live = (): boolean => app.active === st && !ctx.signal?.aborted;
  if (!live()) return;
  const set = elevsOf(app, st);
  if (!act) return panel.show(set);
  // 도면에서 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(act !== 'S' && act !== 'ALL');
  try {
    if (act === 'ROOM') await panel.pickRoom(ctx, set, live);
    else if (act === 'PUT' || act === 'EVERY') await panel.put(ctx, set, act === 'EVERY', live);
    else if (act === 'S' || act === 'ALL') await panel.refit(ctx, set, act === 'ALL');
    else if (act === 'AREA') {
      const a = await ctx.getPoint('읽을 평면의 첫 번째 구석 지정:');
      if (!('point' in a)) return;
      const p = a.point;
      const b = await ctx.getPoint('반대 구석 지정:', { base: p, rubber: (q) => [{ pts: [p.x, p.y, q.x, p.y, q.x, q.y, p.x, q.y], closed: true, dashed: true }] });
      if (!('point' in b) || !live()) return;
      set.set({ area: [Math.min(p.x, b.point.x), Math.min(p.y, b.point.y), Math.max(p.x, b.point.x), Math.max(p.y, b.point.y)] });
      panel.show(set);
    }
  } finally {
    panel.asking(false);
  }
}

class ElevPanel {
  private el: HTMLElement | null = null;
  private set: Elevs | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly body = h('div', { class: 'ev-walls', role: 'group', 'aria-label': '벽마다의 그림' });
  private readonly detail = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly acts = h('div', { class: 'rq-acts' });
  /** 고른 방의 자리: 번호는 평면을 고치면 바뀐다 */
  private at: Vec2 | null = null;
  private sel = -1;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    if (!document.getElementById('ev-style')) document.head.append(h('style', { id: 'ev-style' }, STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '방의 전개도' }, h('div', { class: 'rq-head' }, h('h2', {}, '방의 전개도'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.detail, this.forms), this.acts);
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
  show(set: Elevs): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.at, this.sel] = [null, -1];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.elevs = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.elevs = null;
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
  /** 고른 방. 고르지 않았으면 이름이 있는 첫 방 */
  private room(set: Elevs): ElevRoom | null {
    const { at } = this;
    return (at && set.rooms.find((r) => inRing(r.ring, at))) || set.rooms.find((r) => r.name) || set.rooms[0] || null;
  }

  // --- 명령에서 부르는 것 -----------------------------------------------------------------

  async pickRoom(ctx: CommandContext, set: Elevs, live: () => boolean): Promise<void> {
    const got = await ctx.getPoint('전개도를 그릴 방의 안쪽 지정:');
    if (!('point' in got) || !live()) return;
    const p = { x: got.point.x, y: got.point.y };
    const room = set.rooms.find((r) => inRing(r.ring, p));
    this.show(set);
    if (!room) return this.tell(uiText('그 자리에서 닫힌 방을 찾지 못했습니다. 「읽을 것」에서 벽을 그린 도면층을 확인하십시오.'), true);
    [this.at, this.sel] = [room.at, -1];
    this.render();
  }
  async put(ctx: CommandContext, set: Elevs, every: boolean, live: () => boolean): Promise<void> {
    const room = this.room(set);
    const rooms = (every ? set.rooms : room ? [room] : []).filter((r) => r.tall !== null);
    if (!rooms.length) return ctx.print('천장 높이를 넣은 방이 없습니다.', 'err');
    const list = set.layout(rooms[0]!);
    const got = await ctx.getPoint('첫 전개도의 왼쪽 아래(바닥) 지정:', { rubber: (q) => list.map(({ spec, x }) => ((w, t) => ({ pts: [q.x + x, q.y, q.x + x + w, q.y, q.x + x + w, q.y + t, q.x + x, q.y + t], closed: true }))(spec.walls.reduce((n, v) => n + v.w, 0) / set.k, spec.tall / set.k)) });
    if (!('point' in got) || !live()) return;
    const n = await set.put(rooms, { x: got.point.x, y: got.point.y }, ctx);
    if (!n) return ctx.print('넣을 전개도가 없습니다.', 'err');
    ctx.print(uiFill('전개도 {0}개를 넣었습니다.', String(n)));
    if (this.set !== set) return;
    this.render();
    this.tell(uiFill('전개도 {0}개를 넣었습니다. 평면이나 높이를 고친 뒤 「넣은 전개도 맞추기」를 누르면 지금의 것으로 바꿉니다.', String(n)));
  }
  async refit(ctx: CommandContext, set: Elevs, force: boolean): Promise<void> {
    const n = await set.refit(ctx, force);
    const { hand, locked, still } = set.kept;
    const text = [n ? uiFill('그림 {0}개를 지금의 평면에 맞췄습니다.', String(n)) : still ? uiText('평면이 옮겨진 자리를 전개도에 다시 적었습니다. 그림은 그대로입니다.') : uiText('바꿀 것이 없습니다.'), ...(locked ? [uiFill('잠긴 도면층의 그림 {0}개는 두었습니다.', String(locked))] : [])].join(' ');
    if (this.set !== set) return ctx.print(text);
    this.render();
    this.tell(text, hand + locked > 0);
  }

  // --- 칸 ---------------------------------------------------------------------------------

  private run(arg: string): void {
    void this.app.run('ROOMELEV', arg);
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
  /** 한계 안의 수. 비우면 넣지 않은 것이고, 읽지 못하면 앞의 값으로 되돌리고 까닭을 말한다. hint = 비웠을 때 쓰이는 값 */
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
  private check(label: string, on: boolean, change: (on: boolean) => void): HTMLElement {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = on;
    i.addEventListener('change', () => change(i.checked));
    return h('div', { class: 'rq-line' }, h('label', {}, i, h('span', {}, label)));
  }
  private to(cfg: Partial<ElevCfg>): void {
    this.set?.set(cfg);
    this.render();
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    const at = document.activeElement;
    const nameOf = (x: Element): string | null | undefined => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    const room = this.room(set);
    if (!room?.walls[this.sel]) this.sel = -1;
    const next = set.nexts();
    const late = next.filter((x) => x.late).length;
    this.notes(set, room, late, set.lost(next).length);
    this.walls(room);
    this.opens(set, room);
    this.boxes(set);
    const ready = !!room && room.tall !== null;
    const put = this.button('이 방의 전개도 넣기', () => this.run('PUT'), !late);
    const every = this.button('모든 방 넣기', () => this.run('EVERY'));
    const { away } = set;
    const fit = this.button('넣은 전개도 맞추기', () => this.run('S'), late > 0);
    put.disabled = !ready;
    every.disabled = !set.rooms.some((r) => r.tall !== null);
    fit.hidden = !late && !away;
    this.acts.hidden = this.app.viewOnly;
    this.acts.replaceChildren(put, every, fit);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
  }

  private notes(set: Elevs, room: ElevRoom | null, late: number, lost: number): void {
    const p = (text: string, cls = '', ...more: (Node | string)[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const { hand } = set.kept;
    const blanks = room ? set.blanks(room) : [];
    const [unsure, dark] = [blanks.filter((x) => x.o.kind === 'unsure'), blanks.filter((x) => x.o.kind !== 'unsure')];
    const over = room?.walls.flatMap((w) => w.opens.flatMap((o) => (o.over ? [{ w, o }] : []))) ?? [];
    const spots = (say: string, list: readonly { w: ElevWall; o: OpenAt }[], cls = 'bad'): HTMLElement => p(`${say} ${list.length}`, cls, ' ', ...list.map(({ w, o }) => ((t) => h('button', { type: 'button', translate: 'no', 'aria-label': `${say} ${t}`, onclick: () => this.pick(room!, w, true) }, t))(`${w.letter} ${o.mark || uiText(HOLES[o.kind])} ${mm(o.x1 - o.x0)}`)));
    const shut = this.said.querySelector('details');
    this.said.replaceChildren(
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「읽을 것」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(late ? [p(uiFill('넣은 그림 {0}개가 지금의 평면이나 높이와 다릅니다.', String(late)), 'bad')] : []),
      ...(set.away ? [p(uiText('넣은 뒤 평면이 옮겨지거나 돌아갔습니다. 벽들의 꼴이 같은 방을 찾았습니다. 맞추면 새 자리를 적고 방향 표시를 함께 옮깁니다.'), 'dim')] : []),
      ...set.asks().map(({ id, name, rooms }) => p(uiFill('「{0}」 전개도가 어느 방의 것인지 고르십시오. 평면이 옮겨졌는데 벽들의 꼴이 같은 방이 둘 이상입니다.', name), 'bad', ' ', ...rooms.map((r) => ((t) => h('button', { type: 'button', translate: 'no', 'aria-label': `${name}: ${t}`, onclick: () => (set.choose(id, r), ([this.at, this.sel] = [r.at, -1]), this.render(), this.go(r.ring)) }, t))(`${r.no} ${r.name}`.trim())))),
      ...(lost ? [p(uiFill('그 방을 찾지 못하는 전개도 {0}개가 있습니다. 방이 없어졌거나 벽이 닫히지 않습니다.', String(lost)), 'bad')] : []),
      ...(hand ? [p(uiFill('사람이 고친 그림 {0}개는 그대로 두었습니다.', String(hand)), 'bad', ' ', h('button', { type: 'button', onclick: () => this.run('ALL') }, '고친 것도 다시 그리기'))] : []),
      ...(set.rooms.length
        ? [
            this.field('방', this.select(set.rooms.map((r) => [String(r.no), `${r.no} ${r.name}`.trim(), true] as [string, string, boolean]), String(room?.no ?? ''), (v) => {
              const r = set.rooms.find((x) => String(x.no) === v);
              if (!r) return;
              [this.at, this.sel, this.result.hidden] = [r.at, -1, true];
              this.render();
              this.go(r.ring);
            })),
            h('div', { class: 'rq-row' }, this.button('평면에서 고르기', () => this.run('ROOM'))),
          ]
        : [p(uiText('닫힌 방을 찾지 못했습니다. 「읽을 것」에서 벽을 그린 도면층을 고르십시오.'), 'bad')]),
      ...(room ? [this.field('이 방만의 천장 높이(mm)', this.number(room.own ? room.tall : null, [1000, 30_000], (v) => (set.setTall(room, v), this.render()), set.cfg.tall === null ? '' : mm(set.cfg.tall)))] : []),
      ...(room && room.tall === null ? [p(uiText('천장 높이는 평면에 없습니다. 넣어야 그립니다.'), 'bad')] : []),
      ...[true, false].flatMap((lent) => ((l) => (l.length ? [spots(uiText(lent ? LENT : '문인지 창인지 모르는 자리'), l)] : []))(unsure.filter((x) => !!x.o.hole.lent === lent))),
      ...(dark.length ? [spots(uiText('높이를 모르는 문과 창'), dark), p(uiText('높이를 모르는 것은 그리지 않고 「?」로 적습니다. 누르고 높이를 넣거나, 「높이」에 함께 쓸 값을 넣으십시오.'), 'dim')] : []),
      ...(over.length ? [spots(uiText('천장보다 높아 천장까지만 그리는 것'), over)] : []),
      ...(room?.walls.some((w) => w.wall.bent) ? [p(uiFill('굽은 벽은 휜 길이를 편 폭입니다: {0}', room.walls.flatMap((w) => (w.wall.bent ? [w.letter] : [])).join(', ')), 'dim')] : []),
      ...(room?.isles ? [p(uiFill('방 안에 따로 선 벽과 기둥 {0}개는 그리지 않습니다.', String(room.isles)), 'dim')] : []),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '보는 법과 그리는 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }

  /** 벽마다의 작은 그림 */
  private walls(room: ElevRoom | null): void {
    this.body.hidden = !room;
    if (!room) return;
    this.body.replaceChildren(...room.walls.map((w, i) => {
      const of = (['door', 'window', 'open', 'unsure'] as const).flatMap((k) => ((n) => (n ? [`${uiText(HOLES[k])} ${n}`] : []))(w.opens.filter((o) => o.kind === k).length));
      return h('button', { type: 'button', class: 'ev-wall', 'aria-pressed': String(i === this.sel), translate: 'no', onclick: () => this.pick(room, w) }, h('span', { html: thumb(w, room.tall) }), h('b', {}, `${w.letter} ${mm(w.w)} mm`), ...(of.length ? [h('small', {}, of.join(' \u00b7 '))] : []));
    }));
  }
  /** 고른 벽의 문과 창: 왼쪽 끝에서의 거리와 폭, 높이를 넣는 칸 */
  private opens(set: Elevs, room: ElevRoom | null): void {
    const w = room?.walls[this.sel];
    this.detail.hidden = !w;
    if (!w) return;
    const from = { own: '이 자리에 넣은 높이', table: '창호표의 높이', typed: '함께 쓰는 높이' } as const;
    this.detail.replaceChildren(
      h('p', {}, h('b', { translate: 'no' }, `${w.letter} ${mm(w.w)} mm`)),
      ...(w.opens.length ? [] : [h('p', { class: 'dim' }, '이 벽에는 문도 창도 없습니다.')]),
      ...w.opens.map((o, i) => {
        const name = `${i + 1}. ${o.mark ? `${o.mark} ` : ''}${uiText(HOLES[o.kind])}`;
        const said = uiFill('왼쪽 끝에서 {0} mm, 폭 {1} mm', mm(o.x0), mm(o.x1 - o.x0));
        const had = set.cfg.highs.find((x) => Math.hypot(x.x - o.hole.at.x, x.y - o.hole.at.y) * set.k <= 20);
        const h0 = o.z0 === null || o.z1 === null ? '' : mm(o.z1 - o.z0);
        return h('div', { class: 'ev-open', role: 'group', 'aria-label': name },
          h('p', {}, own(`${name}: ${said}`)),
          ...(o.kind === 'unsure' || set.cfg.own.some((x) => Math.hypot(x.x - o.hole.at.x, x.y - o.hole.at.y) * set.k <= 20)
            ? [h('p', {}, ...(Object.keys(OWNS) as Own[]).map((k) => h('button', { type: 'button', 'aria-pressed': String(o.kind === k), onclick: () => (set.settle(o.hole.at, k), this.render()) }, OWNS[k])))]
            : []),
          ...(o.kind === 'unsure' ? [] : [
            ...(o.from ? [h('p', { class: 'dim' }, from[o.from])] : []),
            this.field(uiFill('{0}번의 높이(mm)', String(i + 1)), this.number(had?.h ?? null, [100, 30_000], (v) => (set.setHigh(o, { h: v }), this.render()), had?.h ? '' : h0)),
            ...(o.kind === 'window' ? [this.field(uiFill('{0}번의 창대 높이(mm)', String(i + 1)), this.number(had?.sill ?? null, [0, 30_000], (v) => (set.setHigh(o, { sill: v }), this.render()), had?.sill != null || o.z0 === null ? '' : mm(o.z0)))] : []),
          ]));
      }),
    );
  }

  private boxes(set: Elevs): void {
    const { cfg, app } = set;
    const open = [...this.forms.querySelectorAll(':scope>details')].map((d) => (d as HTMLDetailsElement).open);
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const high = (key: 'tall' | 'skirt' | 'mould' | 'door' | 'window' | 'sill' | 'open', label: string, lo = 100): HTMLElement => this.field(label, this.number(cfg[key], [lo, 30_000], (v) => this.to({ [key]: v })));
    const others = app.docs.filter((d) => d !== set.st);
    const here = [...openingsIn(set.st).sizes.values()].some((x) => x);
    const layers = (set.walls?.layers ?? []).slice(0, 40).map((l) => {
      const c = h('input', { type: 'checkbox' }) as HTMLInputElement;
      c.checked = l.wall;
      c.addEventListener('change', () => this.to({ walls: set.walls!.layers.filter((o) => (o.key === l.key ? c.checked : o.wall)).map((o) => o.key) }));
      return h('div', { class: 'rq-line' }, h('label', {}, c, own(set.st.layers.get(l.key)?.name ?? set.st.doc.layers.get(l.key)?.name ?? l.key)));
    });
    this.forms.replaceChildren(
      box(0, true, '높이', h('p', { class: 'dim' }, '모든 방에 함께 쓰는 높이입니다. 부호가 있는 문과 창은 창호표의 높이가 먼저입니다.'), high('tall', '천장 높이(mm)', 1000), high('skirt', '걸레받이의 높이(mm)', 10), high('mould', '몰딩의 높이(mm)', 10), high('door', '문 높이(mm)'), high('window', '창 높이(mm)'), high('sill', '창대 높이(mm)', 0), high('open', '트인 데의 높이(mm)'),
        ...(!here && (others.length || cfg.given.length) ? [this.field('창호표가 든 도면', this.select([['', set.sched ? '앞에서 읽은 것' : '없음'], ...others.map((d, i): [string, string, boolean] => [String(i + 1), d.saveName, true])], '', (v) => {
          const sizes = v ? [...openingsIn(others[Number(v) - 1]!).sizes] : [];
          const given = sizes.flatMap(([m, s]): ElevCfg['given'] => (s ? [[m, s.w, s.h, ...(s.sill === undefined ? [] : [s.sill])] as ElevCfg['given'][number]] : []));
          this.to({ given });
          if (v && !given.length) this.tell(uiText('그 도면에서 부호와 높이를 적은 창호표를 찾지 못했습니다.'), true);
        }))] : []),
        h('p', { class: 'dim' }, own(set.sched ? uiFill('창호표에서 부호 {0}개의 크기를 읽었습니다.', String(set.sched)) : uiText('부호와 높이를 적은 창호표를 찾지 못했습니다.')))),
      box(1, false, '그리기',
        this.field('전개도의 축척', this.select([...new Set([...SCALES, cfg.scale])].sort((a, b) => a - b).map((s): [string, string, boolean] => [String(s), `1/${s}`, true]), String(cfg.scale), (v) => this.to({ scale: Number(v) }))),
        this.field('벽을 놓는 법', this.select([['apart', '벽마다 따로'], ['strip', '펼쳐 이어서']], cfg.mode, (v) => this.to({ mode: v === 'strip' ? 'strip' : 'apart' }))),
        this.check('치수도 넣기', cfg.dims, (dims) => this.to({ dims })),
        this.check('마감표의 마감재도 적기', cfg.words, (words) => this.to({ words })),
        this.check('평면에 방향 표시도 넣기', cfg.sign, (sign) => this.to({ sign })),
        this.field('한 벽으로 볼 튀어나온 깊이(mm)', this.number(cfg.deep, [0, 3000], (v) => this.to({ deep: v ?? 600 }))),
        ...(cfg.words ? [h('p', { class: 'dim' }, own(set.finishes ? uiFill('마감표에서 방 {0}곳을 읽었습니다.', String(set.finishes)) : uiText('마감표를 찾지 못해 마감재를 적지 않습니다.')))] : [])),
      box(2, !set.rooms.length || !set.mm, '읽을 것',
        ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[4, 5, 6, 1, 2].map((u): [string, string, boolean] => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr, true])], String(cfg.mm), (v) => this.to({ mm: Number(v) })))]),
        h('p', { class: 'dim' }, own(uiText(cfg.area ? '두른 네모 안의 방만 읽습니다.' : '모형의 방을 모두 읽습니다. 층마다의 평면이 나란히 있으면 하나를 두르십시오.'))),
        h('div', { class: 'rq-row' }, this.button('읽을 평면 두르기', () => this.run('AREA')), ...(cfg.area ? [this.button('모두 읽기', () => this.to({ area: null }))] : [])),
        h('p', { class: 'dim' }, '벽을 그린 도면층'), ...layers),
    );
  }

  /** 벽을 누르면 평면의 그 벽이 판에 가리지 않게 보인다. 다시 누르면 푼다 */
  private pick(room: ElevRoom, w: ElevWall, hold = false): void {
    const i = room.walls.indexOf(w);
    this.at = room.at;
    this.sel = this.sel === i && !hold ? -1 : i;
    this.render();
    if (this.sel < 0) return;
    this.go(w.line);
    this.detail.scrollIntoView?.({ block: 'nearest' });
  }
  private go(pts: readonly Vec2[]): void {
    const r = 1000 / (this.set?.k ?? 1);
    const b = pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    if (pts.length) showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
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
        // 도면이 바뀌었으면(명령 취소) 앞의 알림은 옛것이다
        this.result.hidden = true;
        this.render();
      });
    const room = this.room(set);
    if (!room) return;
    const [blue, green, red] = dark ? ['#5aaaff', '#57d68d', '#ff7a6b'] : ['#1959c8', '#1c7f45', '#c0321f'];
    const path = (pts: readonly Vec2[], shut = false): void => {
      g.beginPath();
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(W(p.x, p.y)));
      if (shut) g.closePath();
    };
    g.save();
    g.lineJoin = 'round';
    path(room.ring, true);
    g.fillStyle = blue!;
    g.globalAlpha = 0.1;
    g.fill();
    g.globalAlpha = 1;
    g.font = canvasUiFont(12);
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    room.walls.forEach((w, i) => {
      const on = i === this.sel;
      path(w.line);
      [g.strokeStyle, g.lineWidth] = [on ? green! : blue!, on ? 5 : 2.5];
      g.stroke();
      // 글자는 방향 표시의 자리에: 벽에서 방 안으로 들어온 데
      const s = room.signs[i]!;
      const q = W(room.at.x + s.at.x / set.k, room.at.y + s.at.y / set.k);
      g.beginPath();
      g.arc(q.x, q.y, 10, 0, 2 * Math.PI);
      g.fillStyle = on ? green! : blue!;
      g.fill();
      g.fillStyle = dark ? '#111' : '#fff';
      g.fillText(w.letter, q.x, q.y);
      for (const o of w.opens) {
        if (drawable(o, room.tall ?? Infinity)) continue;
        const c = W(o.hole.at.x, o.hole.at.y);
        g.beginPath();
        g.arc(c.x, c.y, 11, 0, 2 * Math.PI);
        [g.strokeStyle, g.lineWidth] = [red!, 2];
        g.stroke();
      }
    });
    g.restore();
  }
}
/** 벽 하나의 작은 그림. 수만 쓴다. 천장 높이를 모르면 위를 긋지 않는다 */
function thumb(w: ElevWall, tall: number | null): string {
  const top = tall ?? w.opens.reduce((m, o) => Math.max(m, o.z1 ?? 0), 2400);
  const n = (v: number): string => String(Math.round(v));
  const y = (z: number): string => n(top - z);
  const pad = 0.03 * Math.max(w.w, top);
  const box = w.opens.flatMap((o) => ((z) => (z ? [`M${n(o.x0)} ${y(z.z0)}V${y(z.z1)}H${n(o.x1)}V${y(z.z0)}Z`] : [`M${n(o.x0)} ${y(0)}V${y(0.12 * top)}M${n(o.x1)} ${y(0)}V${y(0.12 * top)}`]))(drawable(o, top))).join('');
  const steps = w.steps.map((s) => `M${n(s.x)} ${y(0)}V${y(top)}`).join('');
  const line = (d: string, width: number, more = ''): string => (d ? `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${width}" vector-effect="non-scaling-stroke"${more}/>` : '');
  return `<svg viewBox="${n(-pad)} ${n(-pad)} ${n(w.w + 2 * pad)} ${n(top + 2 * pad)}" aria-hidden="true" focusable="false">${line(tall === null ? `M0 0V${y(0)}H${n(w.w)}V0` : `M0 0V${y(0)}H${n(w.w)}V0Z`, 2)}${line(steps, 1, ' opacity="0.6"')}${line(box, 1.5)}</svg>`;
}
const HOW = [
  '방 안에 서서 그 벽을 똑바로 바라본 모습입니다. 그림의 왼쪽이 바라볼 때의 왼쪽입니다. 도면의 위쪽을 바라보는 벽이 A이고, 시계 방향으로 B, C, D입니다. 전개도를 넣은 뒤 평면을 돌리면 글자는 벽을 따라갑니다.',
  '폭은 방 안쪽 면에서 잰 길이이고, 문과 창은 벽이 끊긴 자리의 폭입니다. 문틀과 창틀의 두께는 넣지 않습니다.',
  '튀어나온 기둥과 들어간 데는 넣은 깊이까지 한 벽으로 보고 모서리 줄을 긋습니다. 옆에서 보이는 면은 폭이 없으므로 그리지 않습니다.',
  '창대 높이는 바닥에서 창의 아래까지, 창 높이는 창 자체의 높이입니다. 걸레받이는 문과 트인 데에서 끊깁니다.',
  '맞출 때 넣은 자리는 옮기지 않습니다. 그 위에 덧그린 것도 지우지 않습니다. 벽이 늘면 오른쪽에 더하고, 없어진 벽의 그림은 뺍니다.',
];
