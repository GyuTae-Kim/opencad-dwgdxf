/**
 * 타일 나누기의 판과 화면의 그림(TILELAYOUT — 820차). 셈은 tile.ts와 edit/tile. 판의 꼴은 배관 · 배선 수량(runqty-ui.ts)과 같다
 *  - 방을 고르면 넣은 전개도의 벽과 바닥이 작은 그림으로 보인다. 누르면 그 면의 줄눈이 화면에 보이고, 붙일지와 시작하는 법을 정한다
 *  - 좁은 조각이 있으면 자리와 함께 말하고, 시작을 얼마나 옮기면 없어지는지 단추로 준다
 *  - 도면은 줄눈을 긋거나 표를 넣거나 맞출 때만 바뀐다
 */
import type { Vec2 } from '../core/model';
import { toCsv } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import type { Bond, Start } from '../edit/tile/lay';
import { type Group, type Spec, type TileCfg, RANGE } from '../edit/tile/mark';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { entityRings } from './commands';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { RUN_STYLE, onTop } from './runqty-ui';
import { BONDS, type Done, GROUP, type Side, type Tiles, kindText, mmText, shapeText, sizeOf, tilesOf } from './tile';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import type { QuickPaint } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const STARTS: Record<Group, Record<'sx' | 'sy', Record<Start, string>>> = {
  wall: { sx: { tile: '타일이 가운데', joint: '줄눈이 가운데', lo: '왼쪽 구석에서', hi: '오른쪽 구석에서', point: '찍은 점에서' }, sy: { lo: '아래에서', hi: '위에서', tile: '타일이 가운데', joint: '줄눈이 가운데', point: '찍은 점에서' } },
  floor: { sx: { tile: '타일이 가운데', joint: '줄눈이 가운데', lo: '왼쪽 구석에서', hi: '오른쪽 구석에서', point: '찍은 점에서' }, sy: { tile: '타일이 가운데', joint: '줄눈이 가운데', lo: '아래에서', hi: '위에서', point: '찍은 점에서' } },
  shape: { sx: { tile: '타일이 가운데', joint: '줄눈이 가운데', lo: '왼쪽 구석에서', hi: '오른쪽 구석에서', point: '찍은 점에서' }, sy: { tile: '타일이 가운데', joint: '줄눈이 가운데', lo: '아래에서', hi: '위에서', point: '찍은 점에서' } },
};
const STYLE = `
.tl-faces{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:6px;padding:6px 10px}
.tl-face{display:flex;flex-direction:column;gap:2px;min-width:0;padding:4px;border:1px solid var(--border-soft);border-radius:6px;background:var(--bg-input);color:var(--text);font:inherit;text-align:start;cursor:pointer}
.tl-face[aria-pressed=true]{border-color:var(--accent);background:var(--bg-hover)}
.tl-face svg{width:100%;height:56px}
.tl-face small{color:var(--text-dim);overflow-wrap:anywhere}
`;
const panels = new WeakMap<App, TilePanel>();

/** TILELAYOUT: arg는 판의 단추가 준다 — SHAPE 닫힌 도형 더하기, POINT 고른 면의 시작점 찍기, DRAW 줄눈 긋기, T 표 넣기, S 넣은 것 맞추기, ALL 사람이 고친 그림도 */
export async function tileLayout(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new TilePanel(app);
  panels.set(app, panel);
  const act = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  await app.ensureScene(st, '*MODEL_SPACE');
  const live = (): boolean => app.active === st && !ctx.signal?.aborted;
  if (!live()) return;
  const set = tilesOf(app, st);
  if (!act) return panel.show(set);
  // 도면에서 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(act === 'SHAPE' || act === 'POINT' || act === 'T');
  try {
    if (act === 'SHAPE') {
      const list = st.selection.size ? [...st.selection] : await ctx.getSelection('타일을 나눌 닫힌 도형 선택:');
      if (list.length && live()) panel.shaped(set, list);
    } else if (act === 'POINT') await panel.start(ctx, set, live);
    else if (act === 'DRAW') panel.draw(ctx, set);
    else if (act === 'T') await panel.table(ctx, set);
    else if (act === 'S' || act === 'ALL') await panel.refit(ctx, set, act === 'ALL');
  } finally {
    panel.asking(false);
  }
}

class TilePanel {
  private el: HTMLElement | null = null;
  private set: Tiles | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly body = h('div', { class: 'tl-faces', role: 'group', 'aria-label': '타일을 나눌 면' });
  private readonly detail = h('div', { class: 'rq-said' });
  private readonly sums = h('div', { class: 'rq-scroll' });
  private readonly forms = h('div', {});
  private readonly acts = h('div', { class: 'rq-acts' });
  private room = '';
  private sel = '';
  /** 넣은 표가 옛것인지 */
  private old = false;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    if (!document.getElementById('tl-style')) document.head.append(h('style', { id: 'tl-style' }, STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '타일 나누기' }, h('div', { class: 'rq-head' }, h('h2', {}, '타일 나누기'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.detail, this.sums, this.forms), this.acts);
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
  show(set: Tiles): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.room, this.sel, this.old] = ['', '', false];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.tiles = (q) => this.paint(q);
    this.render();
    this.look(set);
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.tiles = null;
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
  private look(set: Tiles): void {
    if (!set.tabled) return void (this.old = false);
    void set.tableLate().then((late) => {
      if (this.set !== set || this.old === late) return;
      this.old = late;
      this.render();
    });
  }

  // --- 명령에서 부르는 것 -----------------------------------------------------------------

  shaped(set: Tiles, list: readonly string[]): void {
    const good = list.filter((x) => ((e) => !!e && !!entityRings(e)?.length)(set.st.doc.entityIndex.get(x)));
    if (this.set !== set) this.show(set);
    set.set({ shapes: [...new Set([...set.cfg.shapes, ...good])] });
    [this.room, this.sel] = ['s', good.length ? `s:${good[0]}` : ''];
    this.render();
    if (good.length < list.length) this.tell(uiFill('닫힌 도형이 아닌 것 {0}개는 넣지 않았습니다.', String(list.length - good.length)), true);
  }
  async start(ctx: CommandContext, set: Tiles, live: () => boolean): Promise<void> {
    const s = this.side(set);
    if (!s) return ctx.print('먼저 타일을 나눌 면을 고르십시오.', 'err');
    const got = await ctx.getPoint('타일의 왼쪽 아래 귀가 올 점 지정:');
    if (!('point' in got) || !live()) return;
    const p = set.into(s, got.point);
    set.setOwn(s, { sx: 'point', sy: 'point', p: { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 }, dx: 0, dy: 0 });
    this.render();
  }
  draw(ctx: CommandContext, set: Tiles): void {
    const n = set.draw(ctx);
    const text = this.outcome(set, n ? uiFill('면 {0}개에 줄눈을 그었습니다. 전개도나 평면을 고친 뒤 「넣은 것 맞추기」를 누르면 지금의 것으로 바꿉니다.', String(n)) : uiText('바꿀 것이 없습니다.'));
    if (this.set !== set) return ctx.print(text);
    this.render();
    this.tell(text, set.kept.hand + set.kept.locked > 0);
  }
  private outcome({ kept }: Tiles, first: string): string {
    return [first, ...(kept.gone ? [uiFill('붙이지 않게 된 면의 그림 {0}개를 뺐습니다.', String(kept.gone))] : []), ...(kept.locked ? [uiFill('잠긴 도면층의 그림 {0}개는 두었습니다.', String(kept.locked))] : [])].join(' ');
  }
  async table(ctx: CommandContext, set: Tiles): Promise<void> {
    if (!(await set.insertTable(ctx))) return;
    this.old = false;
    if (this.set !== set) return;
    this.render();
    this.tell(uiText('타일 나누기 표를 넣었습니다.'));
  }
  async refit(ctx: CommandContext, set: Tiles, force: boolean): Promise<void> {
    const n = await set.refit(ctx, force);
    const text = this.outcome(set, n ? uiFill('그림 {0}개를 지금의 면에 맞췄습니다.', String(n)) : uiText('넣은 것을 지금의 면에 맞췄습니다.'));
    if (this.set !== set) return ctx.print(text);
    this.old = false;
    this.render();
    this.look(set);
    this.tell(text, set.kept.hand + set.kept.locked > 0);
  }

  // --- 칸 ---------------------------------------------------------------------------------

  private run(arg: string): void {
    void this.app.run('TILELAYOUT', arg);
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
  private check(label: string, on: boolean, change: (on: boolean) => void): HTMLElement {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = on;
    i.addEventListener('change', () => change(i.checked));
    return h('div', { class: 'rq-line' }, h('label', {}, i, h('span', {}, label)));
  }
  private to(cfg: Partial<TileCfg>): void {
    this.set?.set(cfg);
    this.render();
  }
  private side = (set: Tiles): Side | null => set.sides.find((s) => s.key === this.sel) ?? null;

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    const at = document.activeElement;
    const nameOf = (x: Element): string | null | undefined => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    const rooms = [...new Set(set.sides.map((s) => s.room))];
    if (!rooms.includes(this.room)) this.room = set.sides.find((s) => s.on)?.room ?? set.sides.find((s) => s.wall)?.room ?? rooms[0] ?? '';
    if (this.side(set)?.room !== this.room) this.sel = '';
    const late = set.nexts().filter((x) => x.late).length;
    this.notes(set, rooms, late);
    this.faces(set);
    this.chosen(set);
    this.totals(set);
    this.boxes(set);
    const none = !set.done.length;
    const draw = this.button('줄눈 긋기', () => this.run('DRAW'), !late && !this.old);
    const table = this.button('표 넣기', () => this.run('T'));
    const csv = this.button('CSV로 저장', () => this.save(set, 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, 'xlsx'));
    const fit = this.button('넣은 것 맞추기', () => this.run('S'), true);
    draw.disabled = table.disabled = csv.disabled = xlsx.disabled = none;
    fit.hidden = !late && !this.old;
    draw.hidden = table.hidden = this.app.viewOnly;
    if (this.app.viewOnly) fit.hidden = true;
    this.acts.replaceChildren(draw, table, csv, xlsx, fit);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
  }

  private notes(set: Tiles, rooms: readonly string[], late: number): void {
    const p = (text: string, cls = '', ...more: (Node | string)[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const { hand } = set.kept;
    const { elevs } = set;
    const on = set.sides.filter((s) => s.on);
    const lack = [...new Set(on.filter((s) => !set.tileOf(s.group)).map((s) => s.group))];
    const [dark, blind] = [on.filter((s) => s.dark), on.filter((s) => s.blind)];
    const stale = elevs.nexts().filter((x) => x.late && x.m.view !== 'sign').length;
    const shut = this.said.querySelector('details');
    const labelOf = (key: string): string => (key === 's' ? uiText('닫힌 도형') : ((s) => s.name.replace(/ [^ ]+$/, ''))(set.sides.find((s) => s.room === key)!));
    this.said.replaceChildren(
      ...(elevs.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「방의 전개도」의 「읽을 것」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(late || this.old ? [p(uiText(late ? '넣은 줄눈이 지금의 면이나 넣은 값과 다릅니다.' : '넣은 표가 지금의 면이나 넣은 값과 다릅니다.'), 'bad')] : []),
      ...(stale ? [p(uiFill('전개도 {0}개가 지금의 평면과 다릅니다. 「방의 전개도」에서 먼저 맞추십시오.', String(stale)), 'bad', ' ', h('button', { type: 'button', onclick: () => void this.app.run('ROOMELEV') }, '방의 전개도 열기'))] : []),
      ...(hand ? [p(uiFill('사람이 고친 그림 {0}개는 그대로 두었습니다.', String(hand)), 'bad', ' ', h('button', { type: 'button', onclick: () => this.run('ALL') }, '고친 것도 다시 그리기'))] : []),
      ...(rooms.length ? [this.field('방', this.select(rooms.map((r): [string, string, boolean] => [r, labelOf(r), true]), this.room, (v) => {
        [this.room, this.sel, this.result.hidden] = [v, '', true];
        this.render();
      }))] : [p(uiText('나눌 면이 없습니다. 「방의 전개도」로 벽의 전개도를 넣거나, 닫힌 도형을 고르십시오.'), 'bad')]),
      ...(rooms.length && !set.sides.some((s) => s.wall) ? [p(uiText('벽은 넣은 전개도 위에 나눕니다. 「방의 전개도」에서 전개도를 넣으면 벽마다 나옵니다.'), 'dim', ' ', h('button', { type: 'button', onclick: () => void this.app.run('ROOMELEV') }, '방의 전개도 열기'))] : []),
      h('div', { class: 'rq-row' }, this.button('닫힌 도형 더하기', () => this.run('SHAPE'))),
      ...(lack.length ? [p(uiFill('타일의 가로와 세로와 줄눈의 폭을 넣어야 나눕니다: {0}', lack.map((g) => uiText(GROUP[g])).join(', ')), 'bad')] : []),
      ...(dark.length ? [p(uiFill('높이를 모르는 문과 창이 있어 거기도 벽으로 보고 셌습니다. 실제보다 많습니다: {0}', dark.map((s) => `${s.name} ${s.dark}`).join(', ')), 'bad')] : []),
      ...(blind.length ? [p(uiFill('튀어나온 데의 깊이를 몰라 그 옆면을 세지 않았습니다. 실제보다 적습니다: {0}', blind.map((s) => `${s.name} ${s.blind}`).join(', ')), 'bad')] : []),
      ...(on.some((s) => s.bent) ? [p(uiFill('굽은 벽이 있습니다. 벽은 편 폭으로, 바닥은 짧은 선으로 편 둘레로 셌습니다: {0}', on.filter((s) => s.bent).map((s) => s.name).join(', ')), 'dim')] : []),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '세는 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }

  /** 면마다의 작은 그림. 누르면 그 면으로 간다 */
  private faces(set: Tiles): void {
    const list = set.sides.filter((s) => s.room === this.room);
    this.body.hidden = !list.length;
    this.body.replaceChildren(...list.map((s) => {
      const d = set.done.find((x) => x.side === s);
      const said = d ? `${uiText('온 장')} ${d.got.full} \u00b7 ${uiText('자른 장')} ${d.got.cut}` : uiText(s.on ? '타일의 크기를 넣지 않음' : '붙이지 않음');
      return h('button', { type: 'button', class: 'tl-face', 'aria-pressed': String(s.key === this.sel), translate: 'no', onclick: () => this.pick(set, s) }, h('span', { html: thumb(set, s, d) }), h('b', {}, s.letter || s.name), h('small', {}, said));
    }));
  }
  private pick(set: Tiles, s: Side): void {
    this.sel = this.sel === s.key ? '' : s.key;
    this.render();
    if (!this.sel) return;
    this.go(set, s);
    this.detail.scrollIntoView?.({ block: 'nearest' });
  }
  private go(set: Tiles, s: Side): void {
    const pts = s.face.parts.flat(2).map((p) => set.at(s, p));
    const b = pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    const r = 300 / s.k;
    if (pts.length) showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }
  /** 고른 면: 붙일지, 시작하는 법, 좁은 조각, 조각의 치수 */
  private chosen(set: Tiles): void {
    const s = this.side(set);
    this.detail.hidden = !s;
    if (!s) return;
    const d = set.done.find((x) => x.side === s);
    const mine = set.ownOf(s);
    const lay = d?.lay ?? { sx: mine?.sx ?? set.cfg[s.group].sx, sy: mine?.sy ?? set.cfg[s.group].sy, dx: mine?.dx ?? 0, dy: mine?.dy ?? 0 };
    const to = (v: Parameters<Tiles['setOwn']>[1]): void => (set.setOwn(s, v), this.render());
    const starts = (k: 'sx' | 'sy'): HTMLElement => this.select(Object.entries(STARTS[s.group][k]) as [string, string][], lay[k], (v) => to({ [k]: v as Start, ...(v === 'point' && !mine?.p ? { p: { x: 0, y: 0 } } : {}) }));
    const p = (text: string, cls = '', ...more: (Node | string)[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    this.detail.replaceChildren(
      h('p', {}, h('b', { translate: 'no' }, s.name)),
      this.check(s.group === 'shape' ? '이 도형에 타일을 붙임' : '이 면에 타일을 붙임', s.on, (on) => (set.pick(s, on), this.render())),
      ...(d ? [
        p(`${uiText('온 장')} ${d.got.full} \u00b7 ${uiText('자른 장')} ${d.got.cut} \u00b7 ${fixed(d.got.area / 1e6, 2)} m\u00b2${d.got.side.full + d.got.side.cut ? ` \u00b7 ${uiFill('그 가운데 그림에 보이지 않는 옆면 {0}장', String(d.got.side.full + d.got.side.cut))}` : ''}`),
        ...this.thin(set, d),
        ...(d.from ? [p(uiFill('앞 벽 {0}에서 구석을 돌아 이어집니다.', d.from.prev.side.name), '', ' ', h('button', { type: 'button', onclick: () => to({ sx: set.cfg.wall.sx }) }, '이 벽에서 새로 시작'))] : [
          this.field('가로의 시작', starts('sx')),
          this.field('세로의 시작', starts('sy')),
          this.field('가로로 옮기기(mm)', this.number(lay.dx, [-5000, 5000], (v) => to({ dx: v ?? 0 }))),
          this.field('세로로 옮기기(mm)', this.number(lay.dy, [-5000, 5000], (v) => to({ dy: v ?? 0 }))),
        ]),
        h('div', { class: 'rq-row' }, this.button('시작점 찍기', () => this.run('POINT')), ...(mine ? [this.button('이 면만의 값 버리기', () => to(null))] : [])),
        ...(d.got.kinds.length ? [h('details', { open: d.got.kinds.length < 9 }, h('summary', {}, '조각의 치수'), h('div', { class: 'rq-scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ...['조각(mm)', '꼴', '조각의 수'].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...d.got.kinds.map((x) => h('tr', {}, h('td', { translate: 'no' }, kindText(x)), h('td', { translate: 'no' }, shapeText(x, uiText)), h('td', { translate: 'no' }, String(x.n))))))))] : []),
      ] : []),
    );
  }
  private thin(set: Tiles, d: Done): HTMLElement[] {
    const { least } = set.cfg;
    const spots = d.got.spots;
    const min = spots.reduce((m, x) => Math.min(m, x.piece.thin), Infinity);
    if (!spots.length) return [h('p', { class: 'dim' }, '자른 장이 없습니다.')];
    if (least === null) return [h('p', { class: 'dim' }, own(uiFill('가장 좁은 데가 {0} mm입니다. 「드는 장수」에 가장 좁아도 되는 폭을 넣으면 좁은 조각의 자리를 말합니다.', mmText(min))))];
    const list = set.thin(d);
    if (!list.length) return [h('p', {}, own(uiFill('{0} mm보다 좁은 조각이 없습니다. 가장 좁은 데가 {1} mm입니다.', mmText(least), mmText(min))))];
    const b = set.better(d);
    const head = set.headOf(d);
    // 구석을 돌아 이어진 벽들은 첫 벽의 시작을 옮기면 함께 옮겨진다
    const row = head !== d || set.done.some((x) => x.from?.prev === d);
    const by = b && (b.dx || b.dy) ? [...(b.dx ? [uiFill('가로로 {0} mm', signed(b.dx))] : []), ...(b.dy ? [uiFill('세로로 {0} mm', signed(b.dy))] : [])].join(', ') : '';
    return [
      h('p', { class: 'bad' }, own(uiFill('{0} mm보다 좁은 조각이 {1}개 있습니다. 가장 좁은 데가 {2} mm입니다.', mmText(least), String(list.length), mmText(min)))),
      by
        ? h('p', {}, own(row ? (b!.left ? uiFill('이어진 벽들의 시작을 {0} 옮기면 모두 {1}개로 줄어듭니다.', by, String(b!.left)) : uiFill('이어진 벽들의 시작을 {0} 옮기면 모두 없어집니다.', by)) : b!.left ? uiFill('시작을 {0} 옮기면 {1}개로 줄어듭니다.', by, String(b!.left)) : uiFill('시작을 {0} 옮기면 없어집니다.', by)), ' ', h('button', { type: 'button', onclick: () => (set.setOwn(head.side, { dx: round(head.lay.dx + b!.dx), dy: round(head.lay.dy + b!.dy) }), this.render()) }, '그만큼 옮기기'))
        : h('p', { class: 'dim' }, '시작을 옮겨서 줄이는 자리를 찾지 못했습니다. 타일의 크기나 붙이는 꼴을 바꿔 보십시오.'),
    ];
  }

  /** 타일마다의 합계 */
  private totals(set: Tiles): void {
    this.sums.hidden = !set.sums.length;
    const again = set.cfg.kerf !== null;
    const td = (t: string): HTMLElement => h('td', { translate: 'no' }, t);
    this.sums.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ...['타일(mm)', '넓이(m²)', '온 장', '자른 장', '시킬 장수'].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...set.sums.map((s) => {
      const said = [
        uiFill('다시 쓰지 않으면 {0}장', String(s.full + s.cut - s.one)),
        ...(s.one ? [uiFill('구석을 도는 {0}장은 한 장을 잘라 두 벽에', String(s.one))] : []),
        ...(again && s.again ? [`${uiFill('조각을 다시 쓰면 {0}장', String(s.again.n))}${s.again.n > s.again.least ? ` (${uiFill('더 줄일 수 있는지는 모름, 적어도 {0}장', String(s.again.least))})` : ''}`] : []),
        ...(set.cfg.spare ? [uiFill('여유 {0}% 더함', mmText(set.cfg.spare))] : []),
      ].join(' \u00b7 ');
      return h('tr', {}, h('td', { translate: 'no' }, `${uiText(GROUP[s.group])} ${sizeOf(s.list[0]!.tile)}`, h('small', {}, said)), td(fixed(s.area / 1e6, 2)), td(String(s.full)), td(String(s.cut)), td(String(s.order)));
    }))));
  }

  private boxes(set: Tiles): void {
    const { cfg } = set;
    const open = [...this.forms.querySelectorAll(':scope>details')].map((d) => (d as HTMLDetailsElement).open);
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const spec = (g: Group): HTMLElement[] => {
      const s = cfg[g];
      const to = (v: Partial<Spec>): void => (set.spec(g, v), this.render());
      return [
        this.field('타일의 가로(mm)', this.number(s.w, RANGE.side, (w) => to({ w }))),
        this.field('타일의 세로(mm)', this.number(s.h, RANGE.side, (v) => to({ h: v }))),
        this.field('줄눈의 폭(mm)', this.number(s.g, RANGE.g, (v) => to({ g: v }))),
        this.field('붙이는 꼴', this.select(Object.entries(BONDS), s.bond, (v) => to({ bond: v as Bond }))),
        this.field('가로의 시작', this.select(Object.entries(STARTS[g].sx).filter(([k]) => k !== 'point'), s.sx, (v) => to({ sx: v as Start }))),
        this.field('세로의 시작', this.select(Object.entries(STARTS[g].sy).filter(([k]) => k !== 'point'), s.sy, (v) => to({ sy: v as Start }))),
      ];
    };
    const thick = (g: 'wall' | 'floor'): HTMLElement => this.field('타일과 붙임재의 두께(mm)', this.number(cfg[g].t, RANGE.t, (t) => (set.spec(g, { t }), this.render())));
    const groups = new Set(set.sides.map((s) => s.group));
    const meets = set.meets();
    this.forms.replaceChildren(
      box(0, true, GROUP.wall, ...spec('wall'),
        this.field('아래 끝의 높이(mm)', this.number(cfg.base || null, RANGE.base, (v) => this.to({ base: v ?? 0 }), '0')),
        this.field('위 끝의 높이(mm)', this.number(cfg.top, [1, 30_000], (top) => this.to({ top }), uiText('천장'))),
        this.check('구석을 돌아 다음 벽으로 이어 붙이기', cfg.wrap, (wrap) => this.to({ wrap })),
        ...(cfg.wrap && cfg.kerf === null ? [h('p', { class: 'dim' }, '「드는 장수」에 톱날의 폭을 넣으면 구석을 도는 타일을 한 장으로 셉니다. 지금은 벽마다 한 장으로 셌습니다.')] : []),
        thick('wall'),
        this.field('구석에서 먼저 붙이는 벽', this.select([['none', '두께를 빼지 않음'], ['odd', '첫째와 셋째 벽(A · C)'], ['even', '둘째와 넷째 벽(B · D)']], cfg.lap, (v) => this.to({ lap: v as TileCfg['lap'] })))),
      box(1, groups.has('floor'), GROUP.floor, ...spec('floor'), thick('floor'),
        this.field('바닥과 벽', this.select([['none', '두께를 빼지 않음'], ['wall', '벽을 먼저 붙임'], ['floor', '바닥을 먼저 붙임']], cfg.under, (v) => this.to({ under: v as TileCfg['under'] })))),
      box(2, groups.has('shape'), GROUP.shape, ...spec('shape')),
      box(3, true, '드는 장수',
        this.field('가장 좁아도 되는 조각(mm)', this.number(cfg.least, RANGE.least, (least) => this.to({ least }))),
        this.field('톱날의 폭(mm)', this.number(cfg.kerf, RANGE.kerf, (kerf) => this.to({ kerf }))),
        this.check('자르고 남은 조각을 다시 씀', cfg.reuse, (reuse) => this.to({ reuse })),
        ...(cfg.reuse && cfg.kerf === null ? [h('p', { class: 'bad' }, '톱날의 폭을 넣어야 다시 쓰는 장수를 셉니다.')] : []),
        this.check('조각을 90° 돌려 써도 됨', cfg.turn, (turn) => this.to({ turn })),
        this.field('여유(%)', this.number(cfg.spare || null, RANGE.spare, (v) => this.to({ spare: v ?? 0 }), '0')),
        this.check('그림에 조각의 치수도 적기', cfg.sizes, (sizes) => this.to({ sizes }))),
      box(4, false, '줄눈이 이어지는지', ...(meets.length ? meets.map((m) => {
        const pair = `${m.a.name} \u2013 ${m.b.name}`;
        const said = m.off === 'size' ? uiText('타일의 크기가 달라 맞지 않습니다') : m.off === 'slip' ? uiText('줄마다 밀리거나 비스듬해 견주지 않았습니다') : m.off ? uiFill('{0} mm 어긋납니다', mmText(Math.abs(m.off))) : uiText('이어집니다');
        return h('p', {}, own(`${pair}: ${said}${m.ends ? ` \u00b7 ${uiFill('구석의 조각 {0} + {1}', mmText(m.ends[0]), mmText(m.ends[1]))}` : ''}${m.turn === undefined ? '' : ` \u00b7 ${uiText(m.turn ? '한 장을 잘라 이어 붙임' : '이어 붙임')}`}`), ...(m.fix ? [' ', h('button', { type: 'button', 'aria-label': `${pair} ${uiText('벽을 바닥에 맞추기')}`, onclick: () => ((side) => (set.setOwn(side, { dx: round((set.ownOf(side)?.dx ?? 0) + m.fix!) }), this.render()))(set.headOf(set.done.find((x) => x.side === m.b)!).side) }, '벽을 바닥에 맞추기')] : []));
      }) : [h('p', { class: 'dim' }, '이웃한 벽 둘이나, 벽과 그 방의 바닥에 타일을 붙이면 줄눈이 이어지는지 말합니다.')])),
    );
  }
  private save(set: Tiles, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    const sheet = set.csv(uiText);
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_타일나누기.csv', stem));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i < 3 ? 22 : 14)), uiText('타일 나누기'), { cols: new Set(sheet.columns.flatMap((_, i) => (i > 2 ? [i] : []))), places: 2 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_타일나누기.xlsx', stem)));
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
        set.load();
        // 도면이 바뀌었으면(명령 취소) 앞의 알림은 옛것이다
        this.result.hidden = true;
        this.render();
        this.look(set);
      });
    const s = this.side(set);
    if (!s || s.space !== set.st.space) return;
    const d = set.done.find((x) => x.side.key === s.key);
    const [blue, red] = dark ? ['#5aaaff', '#ff7a6b'] : ['#1959c8', '#c0321f'];
    const to = (p: Vec2): Vec2 => ((q) => W(q.x, q.y))(set.at(s, p));
    g.save();
    g.lineJoin = 'round';
    [g.strokeStyle, g.lineWidth] = [blue!, 2.5];
    for (const l of s.face.parts.flat()) {
      g.beginPath();
      l.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(to(p)));
      g.closePath();
      g.stroke();
    }
    // 칸이 화면에서 세 점보다 좁으면 줄을 긋지 않는다: 다 칠한 것처럼 보일 뿐이다
    if (d && Math.min(d.tile.w, d.tile.h) * ((a, b) => Math.hypot(a.x - b.x, a.y - b.y) / 1000)(to({ x: 0, y: 0 }), to({ x: 1000, y: 0 })) >= 3) {
      g.beginPath();
      for (const [a, b] of set.lines(d)) ((p, q) => (g.moveTo(p.x, p.y), g.lineTo(q.x, q.y)))(to(a), to(b));
      g.lineWidth = 1;
      g.stroke();
      [g.fillStyle, g.globalAlpha] = [red!, 0.45];
      for (const x of set.thin(d)) {
        if (!x.at) continue;
        g.beginPath();
        for (const l of x.piece.loops) {
          l.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(to(set.outOf(d, p))));
          g.closePath();
        }
        g.fill('evenodd');
      }
    }
    g.restore();
  }
}
const round = (v: number): number => Math.round(v * 1000) / 1000;
const signed = (v: number): string => `${v > 0 ? '+' : '\u2212'}${mmText(Math.abs(v))}`;
/** 면의 작은 그림. 수만 쓴다. 줄눈이 너무 촘촘하면 테두리만 */
function thumb(set: Tiles, s: Side, d: Done | undefined): string {
  const loops = s.face.parts.flat();
  const xs = loops.flatMap((l) => l.map((p) => p.x));
  const ys = loops.flatMap((l) => l.map((p) => p.y));
  if (!xs.length) return '';
  const [x0, x1, y0, y1] = [...few(xs), ...few(ys)] as [number, number, number, number];
  const n = (v: number): string => String(Math.round(v));
  const pt = (p: Vec2): string => `${n(p.x)} ${n(y1 + y0 - p.y)}`;
  const pad = 0.03 * Math.max(x1 - x0, y1 - y0);
  const lines = d && ((x1 - x0) * (y1 - y0)) / (d.tile.w * d.tile.h) < 300 ? set.lines(d) : [];
  const path = (t: string, width: number, more = ''): string => (t ? `<path d="${t}" fill="none" stroke="currentColor" stroke-width="${width}" vector-effect="non-scaling-stroke"${more}/>` : '');
  return `<svg viewBox="${n(x0 - pad)} ${n(y0 - pad)} ${n(x1 - x0 + 2 * pad)} ${n(y1 - y0 + 2 * pad)}" aria-hidden="true" focusable="false">${path(lines.map(([a, b]) => `M${pt(a)}L${pt(b)}`).join(''), 1, ' opacity="0.6"')}${path(loops.map((l) => `M${l.map(pt).join('L')}Z`).join(''), 2)}</svg>`;
}
/** 가장 작은 것과 큰 것만: 점이 많은 둘레를 함수의 인자로 펼치지 않는다 */
const few = (l: readonly number[]): [number, number] => l.reduce<[number, number]>(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
const HOW = [
  '타일이 온전히 드는 칸이 온 장이고, 면의 끝이나 문과 창에 걸린 칸이 자른 장입니다. 창의 귀에 걸린 ㄱ자 조각은 한 장입니다. 구석에서 시작하면 타일의 변이 구석에 닿습니다.',
  '튀어나온 기둥과 들어간 데의 옆면은 전개도에 보이지 않지만 세었습니다. 모서리에서 꺾이는 타일은 면마다 한 장입니다. 창의 옆과 창대, 문지방에 붙이는 것은 세지 않습니다.',
  '벽의 끝이나 줄눈에서 0.5 mm보다 덜 어긋난 것은 맞은 것으로 봅니다. 그보다 얇은 조각은 세지 않습니다.',
  '구석을 돌아 이어 붙이면 앞 벽의 오른쪽 끝에서 자르고 남은 쪽이 다음 벽의 왼쪽 끝에 옵니다. 톱날의 폭만큼 없어집니다. 앞 벽이 온 장으로 끝나면 다음 벽도 온 장에서 시작합니다. 시작을 따로 정한 벽에서는 새로 시작하고, 한 바퀴를 다 이어도 마지막 구석은 맞지 않을 수 있습니다.',
  '조각을 다시 쓰는 장수는 자르고 남은 네모에 큰 조각부터 넣어 본 것입니다. ㄱ자가 아닌 꼴은 둘러싼 네모로 봅니다. 무늬의 쪽을 지키려고 돌려 쓰지 않으며, 돌려도 되면 고르십시오.',
  '1/3 엇갈림은 줄마다 같은 쪽으로 삼분의 일씩 밀리고 세 줄마다 되풀이됩니다. 45°에서는 시작점에 줄눈의 네거리나 타일의 가운데가 옵니다.',
];
