/**
 * 덮는 범위의 판과 화면의 그림(COVERAGE — 824차). 셈은 cover.ts와 edit/cover. 판의 꼴은 조도 계산(light-ui.ts)과 같다
 *  - 방마다 빠진 데와 가장 먼 점을 보인다. 덮인 데는 초록, 빠진 데는 붉게 칠하고, 줄을 누르면 그 방의 빠진 데마다의 넓이와 가장 먼 점까지의 길을 보인다
 *  - 덮는 거리가 비었거나 도면의 단위를 모르면 셈하지 않고 그렇게 말한다
 *  - 빠진 데에 더할 자리(826차 — covermore.ts)는 찾는 동안 도면을 바꾸지 않고 그림으로 먼저 보이며, 「찾은 자리에 넣기」를 누를 때만 넣는다
 *  - 도면은 기호나 둘레나 표를 넣거나 맞출 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { type Gap, offLines } from '../edit/cover/calc';
import { type AddSet, EYE, type EyeSet, type How, type Job, RANGE, type See } from '../edit/cover/mark';
import type { Where } from '../edit/cover/seats';
import { pixelsAt, spanOf } from '../edit/cover/sight';
import { toCsv } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { type Covers, DOORS, FAULTS, type Fault, HOWS, LACKS, type Result, type RoomCover, STATES, type Sign, type Watched, coversOf, jobName, twiceOf } from './cover';
import { coverCells, coverCsv } from './coverfile';
import { aimNew, planAims } from './coveraim';
import { type Adding, addKey, addKind, addLacks, planAdd, putAdd, serialOf } from './covermore';
import { aim, degOf, eyeOf, eyeSet, partOf } from './coversee';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { sliced } from './roomkeep';
import { RUN_STYLE, onTop } from './runqty-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const PAGE = 12;
const panels = new WeakMap<App, CoverPanel>();
/** 0이 아닌데 0.00으로 적히는 넓이는 그렇게 말한다 */
const m2 = (v: number): string => (v > 0 && v < 0.005 ? '< 0.01' : fixed(v, 2));

/** COVERAGE: arg는 판의 단추가 준다 — PICK 방의 둘레 고르기, SYM 덮는 기호를 도면에서 고르기, LINE 보이는지 물을 선 고르기, P 찾은 자리에 기호 넣기, G 빠진 데의 둘레 넣기, G0 넣은 둘레 지우기, T 표 넣기, S 넣은 것 맞추기 */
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
  panel.asking(act === 'PICK' || act === 'SYM' || act === 'LINE' || act === 'T');
  try {
    if (act === 'PICK' || act === 'SYM' || act === 'LINE') {
      const list = await ctx.getSelection(act === 'PICK' ? '방의 둘레 선택(닫힌 도형이나 이어진 선, 안의 기둥도 함께):' : act === 'SYM' ? '덮는 기호 선택(블록이나 기호 세기에서 두른 기호):' : '보이는지 볼 선 선택(선 · 폴리선 · 호):', { noPickfirst: true });
      if (list.length && live()) await (act === 'PICK' ? panel.picked(set, list) : act === 'SYM' ? panel.signed(set, list) : panel.lined(set, list));
    } else if (act === 'P') panel.put(ctx, set);
    else if (act === 'G' || act === 'G0') panel.draw(ctx, set, act === 'G0');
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
  /** 찾은 더할 자리와, 찾는 중이면 지금까지 고른 수 */
  private plan: Adding | null = null;
  private seeking: number | null = null;
  /** 찾기를 그만두거나 새로 찾을 때마다 는다 */
  private turnNo = 0;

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
    if (this.set !== set) {
      [this.sel, this.all, this.old] = [0, false, false];
      this.stop();
    }
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.covers = (q) => this.paint(q);
    this.render();
    this.look(set);
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.stop();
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
  lined(set: Covers, list: readonly string[]): void {
    if (this.set !== set) this.show(set);
    const was = set.cfg.lines;
    set.set({ lines: [...new Set([...was, ...list])] });
    const got = set.run();
    const bad = got.gone;
    // 선이 아닌 것은 담지 않는다
    if (bad) set.set({ lines: got.lines.length ? got.lines.flatMap((l) => l.tops) : set.cfg.lines.filter((h) => was.includes(h)) });
    this.changed();
    const n = set.cfg.lines.length - was.length;
    this.tell([...(n > 0 ? [uiFill('보이는지 볼 선 {0}개를 더했습니다.', String(n))] : []), ...(bad ? [uiFill('선이 아닌 것 {0}개는 뺐습니다.', String(bad))] : [])].join(' ') || uiText('이미 고른 선입니다.'), !!bad);
  }
  // --- 더할 자리(826차) -------------------------------------------------------------------

  private stop(): void {
    this.turnNo++;
    [this.plan, this.seeking] = [null, null];
  }
  /** 찾은 자리. 도면이나 값이 달라졌으면 옛것이라 버린다 */
  private found(set: Covers, got: Result): Adding | null {
    if (this.plan && this.plan.key !== addKey(set, got, this.plan.only)) this.plan = null;
    return this.plan;
  }
  private async seek(): Promise<void> {
    const { set } = this;
    if (!set) return;
    this.stop();
    const no = this.turnNo;
    const got = set.run();
    const only = this.sel;
    const key = addKey(set, got, only);
    const run = got.job.how === 'see' ? planAims(set, got, only) : planAdd(set, got, only);
    const pause = sliced(() => this.render());
    this.seeking = 0;
    this.render();
    for (let x = run.next(); ; x = run.next()) {
      if (x.done) {
        [this.plan, this.seeking] = [x.value, null];
        this.render();
        this.el?.querySelector('[data-box="add"] [data-found]')?.scrollIntoView?.({ block: 'nearest' });
        return;
      }
      this.seeking = x.value;
      await pause();
      if (no !== this.turnNo || this.set !== set) return;
      // 찾는 동안 도면이나 값이 달라졌다
      if (addKey(set, set.run(), only) !== key) {
        this.stop();
        this.render();
        return this.tell(uiText('도면이나 값이 달라져 찾기를 그쳤습니다.'), true);
      }
    }
  }
  put(ctx: CommandContext, set: Covers): void {
    const got = set.run();
    const plan = this.set === set ? this.found(set, got) : null;
    if (!plan?.put.length) return ctx.print('먼저 더할 자리를 찾으십시오.', 'err');
    const made = putAdd(this.app, ctx, set, got, plan);
    const n = made.length;
    const nos = made.flatMap((x) => x.no ?? []);
    this.stop();
    void set.load().then(() => {
      aimNew(set, made);
      if (this.set !== set) return;
      this.changed();
      const left = set.run().lost;
      this.tell([n ? uiFill('기호 {0}개를 넣었습니다.', String(n)) : uiText('넣지 못했습니다. 본뜰 기호가 도면에 없습니다.'), ...(nos.length ? [uiFill('번호: {0}', nos.length > 1 ? `${nos[0]} ~ ${nos.at(-1)}` : nos[0]!)] : []), ...(n ? [left > 0 ? uiFill('다시 재니 빠진 데 {0} m²가 남았습니다.', m2(left)) : uiText('다시 재니 빠진 데가 없습니다.')] : [])].join(' '), !n || left > 0);
    });
  }
  private add(to: Partial<AddSet>): void {
    if (this.set) this.to({ add: { ...this.set.job.add, ...to } });
  }
  private adding(set: Covers, got: Result): (HTMLElement | string)[] {
    const { job } = got;
    const p = (text: string, cls = '', ...more: (Node | string)[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const see = job.how === 'see';
    const { add } = job;
    const kinds = set.kinds.filter((k) => k.key in job.kinds);
    const cell = (i: 0 | 1): HTMLInputElement => this.number(add.grid[i], RANGE.grid, (v) => this.add({ grid: i ? [add.grid[0], v] : [v, add.grid[1]] }));
    const lacks = [...(got.lacks.length ? got.lacks.map((l) => uiText(LACKS[l])) : []), ...addLacks(set, job).filter((l) => (l === 'grid' ? !see : kinds.length > 1)).map((l) => uiText(l === 'grid' ? '격자의 칸' : '더할 기호'))];
    const room = this.room(got);
    const view = this.app.viewOnly;
    const plan = this.found(set, got);
    const find = this.button(room ? '고른 방에 더할 자리 찾기' : '더할 자리 찾기', () => void this.seek(), !plan);
    find.disabled = lacks.length > 0 || !got.reach || (room ? room.off : !set.used(got).length);
    return [
      ...(kinds.length > 1 ? [this.field('더할 기호', this.select([['', '고르십시오'], ...kinds.map((k): [string, string, boolean] => [k.key, k.name, true])], addKind(set, job)?.key ?? '', (kind) => this.add({ kind })))] : []),
      ...(see ? [this.check('문과 트인 데를 먼저 보기', add.doors, (doors) => this.add({ doors })), h('p', { class: 'dim' }, '벽이나 구석에 붙이고, 보는 쪽은 15°마다 고릅니다. 「보이는지 볼 선 고르기」로 고른 선은 늘 먼저 봅니다.')] : [this.field('놓을 데', this.select(Object.entries(PLACES), add.where, (v) => this.add({ where: v as Where })))]),
      ...(add.where === 'grid' && !see ? [
        this.field('격자 칸의 가로(m)', cell(0)), this.field('격자 칸의 세로(m)', cell(1)),
        this.field('칸을 나누는 데', this.select([['corner', '방의 왼쪽 아래 구석에서'], ['middle', '방의 가운데에서 양쪽으로']], add.centred ? 'middle' : 'corner', (v) => this.add({ centred: v === 'middle' }))),
      ] : []),
      ...this.serial(set, addKind(set, job)?.key ?? '', add),
      this.field('가장 많이 더할 수', this.number(add.most, RANGE.add, (v) => this.add({ most: v === null ? 30 : Math.round(v) }))),
      ...(lacks.length ? [p(uiFill('찾으려면 넣으십시오: {0}', lacks.join(', ')), 'bad')] : []),
      ...(this.seeking === null ? [h('div', { class: 'rq-row' }, find, ...(plan?.put.length && !view ? [this.button('찾은 자리에 넣기', () => this.run('P'), true)] : []), ...(plan ? [this.button('찾은 자리 지우기', () => (this.stop(), this.render()))] : []))]
        : [p(uiFill('더할 자리를 찾는 중입니다. 지금까지 {0}개', String(this.seeking)), ''), h('div', { class: 'rq-row' }, this.button('멈추기', () => (this.stop(), this.render())))]),
      ...(plan ? [h('div', { 'data-found': '1' }, ...this.says(set, got, plan, p))] : []),
      h('p', { class: 'dim' }, see ? '지금의 카메라는 그대로 두고, 같은 각과 거리와 높이의 것을 더합니다. 벽에 붙이므로 벽에서의 거리 조건은 보지 않습니다. 가장 적은 수라고 말하지 않습니다.' : '지금의 기호는 그대로 두고 더합니다. 「넓이와 거리의 조건」을 넣었으면 그것도 지킵니다. 가장 적은 수라고 말하지 않습니다.'),
    ];
  }
  /** 넣는 기호의 번호(829차): 어느 속성이 번호인지는 사람이 고른다 */
  private serial(set: Covers, kind: string, { tag }: AddSet): HTMLElement[] {
    const { tags, next, twins } = serialOf(set, kind, tag);
    if (!tags.length) return [];
    return [
      this.field('번호를 이어서 매길 속성', this.select([['', '매기지 않음'], ...tags.map((t): [string, string, boolean] => [t.tag, `${t.tag}: ${t.like.join(', ')}`, true])], next ? tag : '', (v) => this.add({ tag: v }))),
      ...(next ? [h('p', {}, own(uiFill('넣는 차례대로 {0}부터 매깁니다.', next)))] : [h('p', { class: 'dim' }, '고르지 않으면 본뜬 기호의 번호를 그대로 지닙니다.')]),
      ...(twins.length ? [h('p', { class: 'bad' }, own(uiFill('도면에 겹친 번호 {0}가지: {1}', String(twins.length), twins.slice(0, PAGE).map((t) => `${t.text} (${t.on.length})`).join(', ') + (twins.length > PAGE ? ' …' : ''))))] : []),
    ];
  }
  /** 찾은 것을 말한다 */
  private says(set: Covers, got: Result, plan: Adding, p: (text: string, cls?: string, ...more: (Node | string)[]) => HTMLElement): HTMLElement[] {
    const go = (name: string, pts: readonly Vec2[], text = '가기'): HTMLElement => h('button', { type: 'button', 'aria-label': uiFill('{0} 자리로 가기', name), onclick: () => this.go(set, pts, []) }, text);
    const by = new Map<string, Adding['stuck']>();
    for (const s of plan.stuck) ((k) => ((l) => (l ? void l.push(s) : void by.set(k, [s])))(by.get(k)))(s.what === 'gap' ? WHYS[s.why] : MISSED[s.what]);
    const wall = (x: Adding['put'][number]): number => offLines([x.room.shape.ring, ...x.room.shape.inner], x.p) / 1000;
    const next = (x: Adding['put'][number]): number => [...got.signs.filter((s) => s.room === x.room).map((s) => s.at), ...plan.put.filter((y) => y !== x && y.room === x.room).map((y) => y.p)].reduce((m, q) => Math.min(m, Math.hypot(q.x - x.p.x, q.y - x.p.y) / 1000), Infinity);
    const list = plan.put.slice(0, this.all ? Infinity : PAGE);
    return [
      ...(plan.put.length ? [p(uiFill('더할 기호 {0}개를 찾았습니다.', String(plan.put.length)) + (plan.least ? ` ${uiFill('적어도 {0}개는 있어야 합니다.', String(plan.least))}` : ''))] : [p(uiText(plan.stuck.length || plan.left > 0 ? '더할 자리를 찾지 못했습니다.' : '더할 것이 없습니다.'), plan.stuck.length || plan.left > 0 ? 'bad' : '')]),
      ...(plan.left > 0 ? [p(uiFill('더해도 빠진 데 {0} m²가 남습니다.', m2(plan.left)), 'bad')] : plan.put.length && plan.rooms.size ? [p(uiText(plan.stuck.length ? '처음부터 다시 재어 빠진 데는 없습니다.' : '처음부터 다시 재어 모두 덮였습니다.'))] : []),
      ...(plan.first ? [p(uiFill('먼저 볼 문과 선 {0}개 가운데 {1}개가 다 보입니다.', String(plan.first.n), String(plan.first.all)), plan.first.all < plan.first.n ? 'bad' : '')] : []),
      ...[...by].map(([text, l]) => p(`${uiText(text)} ${l.length}`, 'bad', ' ', ...l.slice(0, this.all ? Infinity : PAGE).map((s, i) => go(`${uiText(text)} ${i + 1}`, [s.at], String(i + 1))))),
      ...(plan.unknown ? [p(uiFill('덮였는지 모르는 방 {0}개에는 더하지 않았습니다.', String(plan.unknown)), 'bad')] : []),
      ...(plan.large ? [p(uiText('기호의 그림이 1 m보다 커서 그림이 벽에 걸리는지는 보지 않았습니다.'), 'dim')] : []),
      ...list.map((x, i) => p(`${i + 1}. ${x.room.label} \u00b7 ${x.dir === null ? uiFill('벽에서 {0} m', fixed(wall(x), 2)) : uiFill('보는 쪽 {0}°', fixed(degOf(x.dir), 0))}${((d) => (d < Infinity ? ` \u00b7 ${uiFill('가까운 기호까지 {0} m', fixed(d, 2))}` : ''))(next(x))}`, '', ' ', go(uiFill('더할 기호 {0}', String(i + 1)), x.hull))),
      ...(plan.put.length > list.length ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
    ];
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
      ...(job.how === 'see' ? this.eyes(set, got, p, spots) : []),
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
  /** 카메라에서 말할 것(825차) */
  private eyes(set: Covers, got: Result, p: (text: string, cls?: string, ...more: (Node | string)[]) => HTMLElement, spots: (say: string, name: string, list: readonly { pts: readonly Vec2[]; tops: readonly string[] }[], cls?: string) => HTMLElement[]): HTMLElement[] {
    const near = (s: Sign): { pts: Vec2[]; tops: string[] } => ({ pts: s.d.hull, tops: s.d.tops });
    const doors = (k: keyof typeof DOORS): Watched[] => set.used(got).flatMap((r) => r.doors).filter((d) => partOf(d) === k);
    const done = !got.lacks.length;
    const twice = set.used(got).reduce((n, r) => n + twiceOf(r), 0);
    return [
      ...spots('보는 쪽을 몰라 셈에 넣지 않은 기호 {0}개. 방을 누르고 그 기호의 보는 쪽을 넣으십시오.', '보는 쪽을 모르는 기호 {0}', got.blind.map(near)),
      ...spots('아무 데도 보지 못하는 기호 {0}개. 보는 쪽이 바로 벽이거나 거리가 모자랍니다.', '보지 못하는 기호 {0}', got.stuck.map(near)),
      ...spots('그림이 1 m보다 큰 기호 {0}개. 그림의 가운데가 카메라가 아니면 「카메라의 자리」를 삽입점으로 바꾸십시오.', '큰 기호 {0}', got.large.map(near)),
      ...(done && twice > 0 ? [p(`${uiText('둘 넘게 보는 데')} ${m2(twice)} m\u00b2`, 'dim')] : []),
      ...(done ? (['none', 'part'] as const).flatMap((k) => spots(`${uiText(DOORS[k])} {0}`, `${uiText(DOORS[k])} {0}`, doors(k))) : []),
      ...(set.cfg.lines.length ? [
        ...(done ? got.lines.map((l, i) => p(`${uiFill('고른 선 {0}', String(i + 1))}: ${this.part(l)}`, l.out || partOf(l) !== 'all' ? 'bad' : '', ' ', h('button', { type: 'button', 'aria-label': uiFill('{0} 자리로 가기', uiFill('고른 선 {0}', String(i + 1))), onclick: () => this.go(set, l.pts, l.tops) }, '가기'))) : []),
        ...(got.gone ? [p(uiFill('고른 선 가운데 {0}개가 지워졌습니다.', String(got.gone)), 'bad')] : []),
      ] : []),
    ];
  }
  /** 「다 보임」 · 「0.35 / 0.90 m만 보임」. 둘 넘게 보면 그 길이도 */
  private part(w: Watched): string {
    if (w.out) return uiText('방 안에 있지 않음');
    const k = partOf(w);
    const long = fixed(w.long / 1000, 2);
    const say = k === 'all' ? `${uiText('다 보임')} (${long} m)` : k === 'none' ? `${uiText('어느 카메라에도 보이지 않음')} (${long} m)` : uiFill('{0} / {1} m만 보임', fixed(w.seen / 1000, 2), long);
    return say + (w.twice > 2 ? ` \u00b7 ${uiFill('둘 넘게 보는 길이 {0} m', fixed(w.twice / 1000, 2))}` : '');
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
    this.body.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ...['방', '넓이(m\u00b2)', '빠진 데(m\u00b2)', got.job.how === 'see' ? '둘 넘게(m\u00b2)' : '가장 먼 점(m)'].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...got.rooms.map((r) => {
      const { no, label, area } = r.room;
      const few = r.need !== null && r.signs.length < r.need;
      const say = r.off ? [uiText('보지 않음')] : [...(r.signs.length ? [`${uiText('놓인 기호')} ${r.signs.length}${r.need !== null ? ` / ${r.need}` : ''}`] : []), ...set.remarks(r, uiText)];
      return h('tr', this.sel === no ? { class: 'on' } : {},
        h('td', {}, h('button', { type: 'button', 'aria-pressed': String(this.sel === no), translate: 'no', onclick: () => this.pick(set, got, r) }, label), ...(say.length ? [h('small', { translate: 'no', ...(few ? { class: 'bad' } : {}) }, say.join(' \u00b7 '))] : [])),
        td(fixed(area, 1)), td(r.off || got.lacks.length ? '' : r.lost === null ? '?' : m2(r.lost), r.lost ? 'bad' : ''), got.job.how === 'see' ? td(r.sight ? m2(twiceOf(r)) : '') : td(r.d === null ? '' : fixed(r.d, 2), 'bad'));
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
    const see = got.job.how === 'see';
    this.detail.replaceChildren(
      p(`${r.room.label} \u00b7 ${fixed(r.room.area, 2)} m\u00b2${r.room.shape.inner.length ? ` \u00b7 ${uiFill('기둥 {0}개를 뺌', String(r.room.shape.inner.length))}` : ''}`), off,
      ...(got.lacks.length ? [] : [
        ...(r.state && r.state in STATES ? [p(uiText(STATES[r.state as keyof typeof STATES]), 'bad')] : r.state === 'ok' ? [p(`${uiText('모두 덮임')}${diff(was?.lost, r.lost, 2)}`)] : [p(`${uiText('빠진 데')} ${m2(r.lost!)} m\u00b2 (${fixed((100 * r.lost!) / r.room.area, 1)}%)${diff(was?.lost, r.lost, 2)}`, 'bad')]),
        ...gaps.slice(0, PAGE).map((g, i) => p(`${i + 1}. ${m2(g.area)} m\u00b2${see ? '' : ` \u00b7 ${far(g)}`}`, '', ' ', h('button', { type: 'button', 'aria-label': uiFill('빠진 데 {0}로 가기', String(i + 1)), onclick: () => this.go(set, g.loops[0]!, []) }, '가기'))),
        ...(gaps.length > PAGE ? [p(uiFill('작은 빠진 데 {0}개가 더 있습니다.', String(gaps.length - PAGE)), 'dim')] : []),
        ...(r.sight ? [p(`${uiText('둘 넘게 보는 데')} ${m2(twiceOf(r))} m\u00b2`, 'dim')] : []),
        ...r.doors.map((d, i) => p(`${uiFill('문 · 트인 데 {0}', String(i + 1))}: ${this.part(d)}`, partOf(d) === 'all' ? '' : 'bad', ' ', h('button', { type: 'button', 'aria-label': uiFill('{0} 자리로 가기', uiFill('문 · 트인 데 {0}', String(i + 1))), onclick: () => this.go(set, d.pts, []) }, '가기'))),
        ...((t) => (t ? [p(`${uiText('가장 먼 점')} ${fixed(r.d!, 2)} m${t}`, 'dim')] : []))(diff(was?.d, r.d, 2)),
        ...((t) => (t ? [p(`${uiText('놓인 기호')} ${r.signs.length}${t}`, 'dim')] : []))(diff(was?.n, r.signs.length, 0)),
        ...(r.need !== null ? [p(uiFill('넓이로 드는 개수 {0}개, 놓인 것 {1}개', String(r.need), String(r.signs.length)), r.signs.length < r.need ? 'bad' : '')] : []),
        ...r.faults.map((f) => p(`${uiText(FAULTS[f.why])}: ${fixed(f.d, 2)} m`, 'bad', ' ', h('button', { type: 'button', 'aria-label': uiFill('{0} 자리로 가기', `${uiText(FAULTS[f.why])} ${fixed(f.d, 2)} m`), onclick: () => this.go(set, f.pts, f.tops) }, '가기'))),
      ]),
      ...(see ? r.signs.flatMap((s, i) => this.aims(set, got, s, i)) : []),
    );
  }

  /** 기호 하나의 보는 쪽: 도면에서의 각. 고치면 그 블록만 달라진다 */
  private aims(set: Covers, got: Result, s: Sign, i: number): HTMLElement[] {
    const { see } = got.job;
    const fixedBy = see.turned.some((t) => t.k === s.d.key);
    const name = `${s.kind.name} ${i + 1}`;
    const input = this.number(s.dir === null ? null : Math.round(degOf(s.dir) * 100) / 100, [-360, 360], (v) => this.see({ turned: aim(see, s.d, v) }), '\u00b0');
    return [
      h('div', { class: 'rq-row' }, this.field(own(uiFill('{0}의 보는 쪽(°)', name)), input), h('button', { type: 'button', class: 'btn', 'aria-label': uiFill('{0} 자리로 가기', name), onclick: () => this.go(set, s.d.hull, s.d.tops) }, '가기'), ...(fixedBy ? [this.button('그림의 쪽으로 되돌리기', () => this.see({ turned: aim(see, s.d, null) }))] : [])),
      ...(got.lacks.length ? [] : [h('p', { class: s.dir === null ? 'bad' : 'dim' }, own(s.dir === null ? uiText('보는 쪽을 모릅니다. 블록 안에서 돌린 그림이거나 돌려도 같은 모양입니다.') : `${uiText('보는 넓이')} ${m2(s.sees)} m\u00b2${fixedBy ? ` \u00b7 ${uiText('사람이 정한 쪽')}` : ''}`))]),
    ];
  }
  /** 카메라의 값을 바꾼다 */
  private see(to: Partial<See>): void {
    if (this.set) this.to({ see: { ...this.set.job.see, ...to } });
  }
  /** 카메라의 값 칸들. kind면 그 종류만의 값이고, 비우면 함께 쓰는 값이다 */
  private eyeFields(job: Job, kind: string | null): HTMLElement[] {
    const { see } = job;
    const set = kind === null ? see : (see.kinds[kind] ?? {});
    const put = (k: keyof EyeSet, v: number | null): void => {
      if (kind === null) return this.see({ [k]: v });
      const { [k]: _, ...rest } = see.kinds[kind] ?? {};
      this.see({ kinds: { ...see.kinds, [kind]: v === null ? rest : { ...rest, [k]: v } } });
    };
    const one = (k: keyof EyeSet, label: string): HTMLElement => this.field(label, this.number(set[k] ?? null, EYE[k], (v) => put(k, v), kind !== null && see[k] !== null ? String(see[k]) : ''));
    return [
      one('face', '그림에서 보는 쪽(\u00b0)'), one('fov', '가로로 보는 각(\u00b0)'),
      ...(see.by === 'near' ? [one('near', '바로 밑의 못 보는 거리(m)')] : [one('up', '다는 높이(m)'), one('low', '보려는 높이(m)'), one('down', '가운데가 내려다보는 각(\u00b0)'), one('tall', '세로로 보는 각(\u00b0)')]),
      one('px', '가로 화소(px)'),
    ];
  }
  /** 값에서 나온 거리들: 정면에서 보이는 데의 처음과 끝, 거리마다 1 m에 드는 화소 */
  private spans(set: Covers, got: Result): HTMLElement[] {
    const { job } = got;
    if (got.lacks.some((l) => l !== 'kind' && l !== 'mm' && l !== 'face')) return [];
    const kinds = set.kinds.filter((k) => k.key in job.kinds);
    const list = kinds.length ? kinds.map((k) => ({ key: k.key, name: k.name, r: job.kinds[k.key] ?? job.r! })) : [];
    const seen = new Set<string>();
    return list.flatMap(({ key, name, r }) => {
      const v = eyeSet(job.see, key);
      const eye = eyeOf(job.see, key, { x: 0, y: 0 }, 0, r);
      const { from, to, cut } = spanOf(eye);
      const at = [2, 5, 10, 15, 20, 30, 50, 100].filter((d) => d < r).slice(-4).concat(r);
      const px = v.px === null ? [] : at.flatMap((d) => ((n) => (n === null ? [] : [`${d} m ${fixed(n, n < 10 ? 1 : 0)}`]))(pixelsAt(v.px!, eye.fov, d)));
      const say = [
        ...(eye.tilt ? [to > from ? uiFill('정면에서 {0} m부터 {1} m까지 보입니다.', fixed(Math.max(0, from) / 1000, 2), fixed(to / 1000, 2)) : uiText('이 높이와 각으로는 보이는 데가 없습니다.'), ...(cut !== null && to === cut ? [uiText('먼 쪽은 화면의 위 끝이 그 높이에 닿는 데에서 끝납니다.')] : [])] : []),
        ...(px.length ? [uiFill('카메라의 정면에서 1 m에 드는 가로 화소: {0}', px.join(' \u00b7 '))] : v.px !== null ? [uiText('180\u00b0부터는 1 m에 드는 화소를 셈하지 않습니다.')] : []),
      ].join(' ');
      if (!say || seen.has(say)) return [];
      seen.add(say);
      return [h('p', { class: 'dim' }, own(list.length > 1 ? `${name}: ${say}` : say))];
    });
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
    const see = job.how === 'see';
    const pairs = (key: 'wall' | 'gap', i: 0 | 1): HTMLInputElement => this.number(job[key][i], RANGE[key], (v) => this.to({ [key]: i ? [job[key][0], v] : [v, job[key][1]] }));
    const seen = got.rooms.filter((r) => !r.off).length;
    this.forms.replaceChildren(
      box('how', true, '덮는 법',
        ...(cfg.jobs.length > 1 ? [this.field('이름', name)] : []),
        this.field('거리를 재는 법', this.select(Object.entries(HOWS), job.how, (v) => this.to({ how: v as How }))),
        this.field(walk ? '걸어가는 거리(m)' : see ? '가장 먼 거리(m)' : '반경(m)', this.number(job.r, RANGE.r, (r) => this.to({ r }))),
        ...(see ? [
          this.field('바로 밑의 못 보는 데', this.select([['near', '거리를 넣음'], ['tilt', '높이와 각에서 셈함']], job.see.by, (v) => this.see({ by: v as See['by'] }))),
          ...this.eyeFields(job, null),
          this.field('카메라의 자리', this.select([['middle', '그림의 가운데'], ['base', '블록의 삽입점']], job.see.from, (v) => this.see({ from: v as See['from'] }))),
          ...this.spans(set, got),
          h('p', { class: 'dim' }, '그림에서 보는 쪽은 블록을 돌리지 않았을 때 그림이 가리키는 쪽입니다. 오른쪽이 0\u00b0, 위가 90\u00b0, 왼쪽이 180\u00b0, 아래가 270\u00b0입니다. 화면의 화살표로 맞는지 보십시오.'),
          ...(this.app.viewOnly ? [] : [h('div', { class: 'rq-row' }, this.button('보이는지 볼 선 고르기', () => this.run('LINE')), ...(cfg.lines.length ? [this.button('고른 선 버리기', () => (set.set({ lines: [] }), this.changed()))] : []))]),
        ] : []),
        ...(job.how === 'line' || see ? [this.check('문 없이 트인 데를 지나 옆방까지 보기', job.open, (v) => this.to({ open: v }))] : []),
        h('p', { class: 'dim' }, '덮는 거리는 넣은 것만 씁니다. 앱이 정하지 않으며, 어느 기준에 맞는지도 말하지 않습니다.')),
      box('kinds', true, '덮는 기호',
        ...(this.app.viewOnly ? [] : [h('div', { class: 'rq-row' }, this.button('도면에서 기호 고르기', () => this.run('SYM')))]),
        ...on.map((k) => h('div', { class: 'rq-line' }, ((c) => c.firstElementChild!)(this.check(own(`${k.name} \u00d7 ${k.n}`), true, () => void this.turn(set, k.key, false))), ((i) => (i.setAttribute('aria-label', uiFill('{0}만의 거리(m)', k.name)), i))(this.number(job.kinds[k.key] ?? null, RANGE.r, (r) => this.to({ kinds: { ...job.kinds, [k.key]: r } }), job.r === null ? 'm' : `${job.r} m`)))),
        ...(see && on.length > 1 ? on.map((k) => h('details', { 'data-box': `eye ${k.key}`, ...((open.get(`eye ${k.key}`) ?? false) ? { open: true } : {}) }, h('summary', {}, own(uiFill('{0}만의 카메라 값', k.name))), ...this.eyeFields(job, k.key))) : []),
        ...(gone.length ? [h('p', { class: 'bad' }, own(uiFill('이 도면에 없는 기호: {0}', gone.map((k) => k.slice(2)).join(', '))))] : []),
        ...(rest.length ? [h('details', { 'data-box': 'rest', ...((open.get('rest') ?? !on.length) ? { open: true } : {}) }, h('summary', {}, own(uiFill('고르지 않은 블록과 기호 {0}가지', String(rest.length)))), ...rest.map((k) => this.check(own(`${k.name} \u00d7 ${k.n}`), false, () => void this.turn(set, k.key, true))))] : []),
        h('p', { class: 'dim' }, '종류마다 거리가 다르면 옆 칸에 넣으십시오. 블록이 아니라 선으로 그린 기호는 「기호 세기」에서 하나를 두르면 여기에 나옵니다.')),
      box('add', got.lost > 0, '빠진 데에 더할 자리', ...this.adding(set, got)),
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
    const plan = this.found(set, got);
    for (const x of set.used(got)) {
      const { ring, inner } = x.room.shape;
      // 더할 자리를 찾았으면 더한 뒤에 남는 데를 보인다
      const gaps = (plan?.rooms.get(x.room) ?? x.cover)?.gaps.flatMap((c) => c.loops) ?? [];
      g.globalAlpha = r && x !== r ? 0.4 : 1;
      if (x.cover) {
        g.fillStyle = good!;
        g.beginPath();
        for (const q of [ring, ...inner, ...gaps]) path(q);
        g.fill('evenodd');
        // 둘 넘게 보는 데는 한 번 더 칠해 짙게
        if (x.sight?.twice.length) {
          g.beginPath();
          for (const c of x.sight.twice) for (const q of c.loops) path(q);
          g.fill('evenodd');
        }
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
    /** 카메라의 보는 쪽: 화면에서 늘 같은 길이 */
    const arrow = (p: Vec2, dir: number): void => {
      const [c, u] = [at(p), at({ x: p.x + 1000 * Math.cos(dir), y: p.y + 1000 * Math.sin(dir) })];
      const [dx, dy] = ((l) => [(u.x - c.x) / l, (u.y - c.y) / l])(Math.hypot(u.x - c.x, u.y - c.y) || 1);
      const tip = { x: c.x + 30 * dx!, y: c.y + 30 * dy! };
      g.moveTo(c.x, c.y);
      g.lineTo(tip.x, tip.y);
      for (const k of [1, -1]) {
        g.moveTo(tip.x, tip.y);
        g.lineTo(tip.x - 9 * dx! - 5 * k * dy!, tip.y - 9 * dy! + 5 * k * dx!);
      }
    };
    g.globalAlpha = 1;
    [g.strokeStyle, g.lineWidth] = [sign!, 2.5];
    g.beginPath();
    for (const s of got.signs) path(s.d.hull);
    g.stroke();
    if (plan) {
      // 더할 자리: 그림과 번호
      [g.strokeStyle, g.fillStyle, g.lineWidth] = [line!, dark ? 'rgba(108,178,255,.3)' : 'rgba(25,89,200,.22)', 2.5];
      g.beginPath();
      for (const x of plan.put) path(x.hull);
      g.fill();
      g.stroke();
      [g.font, g.textAlign, g.textBaseline, g.fillStyle, g.strokeStyle, g.lineWidth] = [canvasUiFont(13), 'center', 'middle', line!, halo!, 3];
      plan.put.forEach((x, i) => ((c) => {
        g.beginPath();
        g.arc(c.x, c.y, 3, 0, 2 * Math.PI);
        g.fill();
        if (x.dir !== null) {
          [g.strokeStyle, g.lineWidth] = [line!, 2.5];
          g.beginPath();
          arrow(x.p, x.dir);
          g.stroke();
          [g.strokeStyle, g.lineWidth] = [halo!, 3];
        }
        g.strokeText(String(i + 1), c.x + 13, c.y - 13);
        g.fillText(String(i + 1), c.x + 13, c.y - 13);
      })(at(x.p)));
    }
    if (got.job.how === 'see') {
      // 보는 쪽의 화살표. 모르면 물음표. 더할 자리의 번호를 적은 뒤면 색이 바뀌어 있다
      [g.strokeStyle, g.lineWidth] = [sign!, 2.5];
      g.beginPath();
      for (const s of got.signs) if (s.dir !== null) arrow(s.at, s.dir);
      g.stroke();
      // 보이지 않는 문과 선은 붉게, 다 보이는 것은 초록으로
      const ok = dark ? '#57d38c' : '#11703a';
      for (const w of [...set.used(got).flatMap((x) => x.doors), ...got.lines]) {
        [g.strokeStyle, g.lineWidth] = [!w.out && partOf(w) === 'all' ? ok : red!, 3];
        g.beginPath();
        path(w.pts, w.tops.length === 0);
        g.stroke();
      }
      [g.font, g.textAlign, g.textBaseline, g.fillStyle, g.strokeStyle, g.lineWidth] = [canvasUiFont(15), 'center', 'middle', red!, halo!, 3];
      for (const s of got.blind) ((c) => (g.strokeText('?', c.x, c.y - 16), g.fillText('?', c.x, c.y - 16)))(at(s.at));
    }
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
      // 더할 자리를 보이는 동안에는 지금의 먼 점을 적지 않는다
      if (!x.far || plan || (r && x !== r)) continue;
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
const PLACES = { any: '천장 어디나', wall: '벽에 붙임', grid: '격자의 칸 가운데', mid: '방의 가운데 줄' } as const;
const WHYS = { fit: '기호가 들 데가 없어 덮지 못하는 데', where: '놓을 데로 고른 곳에서 닿지 않는 데', wallNear: '벽에서 가까운 거리의 조건 때문에 덮지 못하는 데', gapNear: '기호 사이의 가까운 거리 때문에 덮지 못하는 데', most: '더할 수를 다 써서 남은 데', tiny: '기호를 더해도 조금만 줄어 남긴 데' } as const;
const MISSED = { wall: '첫 기호까지의 거리를 지키지 못한 벽', sign: '옆 기호까지의 거리를 지키지 못한 기호', count: '넓이로 드는 개수에 모자란 방' } as const;
const HOW = [
  '곧게 잰 반경은 벽과 기둥에 막힙니다. 문은 닫힌 것으로 보고, 트인 데는 고를 때만 지나갑니다. 벽을 넘겨도 덮는 것(무선 공유기)이면 재는 법에서 고르십시오.',
  '걸어가는 거리는 벽과 기둥의 귀를 돌아 문과 트인 데로 가는 가장 짧은 길입니다. 창과, 문인지 창인지 모르는 자리로는 지나지 않습니다. 벽에 걸친 기호는 방 안쪽의 벽 앞에 선 것으로 보고 그만큼을 더합니다.',
  '걸어서 닿는 기호가 없을 때, 문을 찾지 못했거나 읽지 못한 데로 나가는 자리가 있으면 빠진 것이 아니라 모르는 것으로 말합니다.',
  '거리는 기호의 그림의 가운데에서 평면으로 잽니다. 천장의 보와 높이, 가구가 막는 것은 보지 않습니다.',
  '둥근 데의 둘레는 0.5 mm까지 안쪽인 꺾은선으로 보이고 넣으며, 넓이는 둥근 대로 셈합니다. 거리를 1 mm보다 적게 넘는 데와 1 mm보다 좁은 그늘은 세지 않습니다. 굽은 벽은 가운데가 1 mm까지 안쪽인 꺾은선으로 읽습니다.',
  '카메라에 보이는 데는 벽과 기둥이 바닥부터 천장까지 막는 것으로 봅니다. 문은 닫힌 것으로, 창 너머는 보이지 않는 것으로 봅니다. 벽에 걸친 카메라는 방 안쪽의 벽 앞에서 봅니다. 가구와 사람이 가리는 것, 얼굴이나 글을 알아볼 수 있는지는 말하지 않습니다.',
  '더할 자리는 빠진 데를 가장 넓게 덮는 자리를 하나씩 고르고, 하나를 빼고 나머지를 옮겨도 다 덮이면 줄인 것입니다. 고른 뒤 처음부터 다시 재어 빠진 데가 없을 때만 모두 덮였다고 합니다. 적어도 드는 수는 하나로 함께 덮을 수 없는 점들의 수와, 넓이로 나눈 수 가운데 큰 것입니다. 그보다 많이 찾았어도 더 줄일 수 있는지는 모릅니다.',
  '벽에 붙이면 그림이 벽이나 기둥의 면에 닿게 놓고, 문과 창과 트인 데의 앞은 비웁니다. 방의 가운데 줄은 마주 본 두 벽에서 같은 거리인 줄입니다. 다른 기구와 가구와 겹치는지는 보지 않습니다.',
  '카메라의 더할 자리는 벽과 기둥의 면과 구석에 그림이 닿게 놓고, 보는 쪽은 벽에 직각인 쪽(구석이면 두 벽의 가운데)에서 15°마다 봅니다. 바로 밑의 못 보는 데와 기둥의 그늘까지 다시 재며, 하나를 더해도 0.01 m²가 줄지 않는 데는 더하지 않고 남은 것으로 말합니다.',
  '높이와 내려다보는 각에서 셈하면 화면의 네 변이 보려는 높이에 닿는 사다리꼴 안만 보이는 것으로 봅니다. 이때 가장 먼 거리는 카메라에서 곧게 잰 것입니다. 렌즈가 둥글게 휘는 것은 보지 않습니다.',
];
