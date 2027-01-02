/**
 * 두 판의 물량 견주기의 판(BILLQTY의 견주기 — 833차). 셈은 billdiff.ts. 판의 꼴은 물량 내역서(bill-ui.ts)와 같다
 *  - 두 판의 설정이나 단위나 원점이 다르면 먼저 묻고, 고르기 전에는 답을 보이지 않는다
 *  - 줄을 누르면 늘고 준 자리로 가고, 자리마다의 단추와 짝짓는 칸이 나온다
 *  - 평면에서 늘어난 데는 오른쪽 위로, 줄어든 데는 오른쪽 아래로 그은 빗금이고 +와 −를 적는다: 색을 가리지 못해도 갈린다
 *  - 도면은 「표 넣기」와 「그림 넣기」를 누를 때만 바뀐다
 */
import { type BlockDef, type Entity, type InsertEntity, type Layer, MODEL_SPACE, type Vec2, entityDefaults, tableKey } from '../core/model';
import { type Row, type Spot, signed } from '../edit/bill/delta';
import { grouped, text as plainText } from '../edit/bill/calc';
import { missingAppOps } from '../edit/editcmds2/appid';
import { packCfg, readCfg } from '../edit/cfgmark';
import { toCsv } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import { Grid } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import { writeBook } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { type BillQty, SOURCES, unitText } from './bill';
import { type BillDiff, type SetDiff, diffFor, diffWith, midOf } from './billdiff';
import type { DocState } from './docstate';
import { currentProps } from './draw';
import { sheetWord } from './drawntext';
import { baseName, download } from './export';
import { textStyleOf } from './figblock';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import { RUN_STYLE, onTop } from './runqty-ui';
import { middleTextHeight, placeTable } from './sheettable';
import { closeOnBack, h } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';
import { mmOf } from './zones';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
/** 그림을 넣은 블록 참조에 적어 두는 이름 */
const MARK = 'OPENCAD_BILLDIFF';
const LAYERS = { now: ['물량-늘어남', 3], was: ['물량-줄어듦', 1] } as const;
/** 한 줄에 보이는 자리 단추의 수. 나머지는 「더 보기」로 */
const PAGE = 20;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const panels = new WeakMap<App, DiffPanel>();
/** 그 내역서와 견주는 판을 연다 */
export async function openDiff(app: App, set: BillQty, was: DocState): Promise<void> {
  const panel = panels.get(app) ?? new DiffPanel(app);
  panels.set(app, panel);
  await panel.show(diffWith(app, set, was)!);
}
/** 이름들을 다섯까지 */
const listed = (l: readonly string[]): string => l.slice(0, 5).join(', ') + (l.length > 5 ? ' \u2026' : '');
/** 명령의 글로: 두 판을 맞출 점 하나 */
export async function diffPoint(app: App, ctx: CommandContext): Promise<void> {
  const panel = panels.get(app);
  if (!panel) return;
  panel.asking(true);
  try {
    await panel.point(ctx);
  } finally {
    panel.asking(false);
  }
}
/** 명령의 글로: 표 넣기 · 그림 넣기 */
export async function diffCommand(app: App, ctx: CommandContext, set: BillQty, what: 'table' | 'figure'): Promise<void> {
  const d = diffFor(set);
  const panel = panels.get(app);
  if (!d?.delta || !panel) return ctx.print('견준 것이 없습니다.', 'err');
  panel.asking(true);
  try {
    await panel[what](ctx, d);
  } finally {
    panel.asking(false);
  }
}

class DiffPanel {
  private el: HTMLElement | null = null;
  private d: BillDiff | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly tail = h('div', { class: 'rq-said' });
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '늘고 준 줄' });
  private readonly forms = h('div', {});
  private readonly acts = h('div', { class: 'rq-acts' });
  private sel = '';
  private more = PAGE;
  /** 보일 구역의 차례. null이면 모두 */
  private zone: number | null = null;
  private job: Promise<void> | null = null;
  private due = false;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel rq-over', 'aria-label': '두 판의 물량 견주기' }, h('div', { class: 'rq-head' }, h('h2', {}, '두 판의 물량 견주기'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.tail, this.forms), this.acts);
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
    el.closest('#app')?.addEventListener('languagechange', () => this.d && void this.gather());
    return el;
  }
  async show(d: BillDiff): Promise<void> {
    this.el ??= this.build();
    if (!this.d) this.offBack = closeOnBack(() => this.close());
    if (this.d !== d) [this.sel, this.zone, this.more] = ['', null, PAGE];
    this.d = d;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.billdiff = (q) => (this.watch(), this.paint(q));
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
    await this.gather();
  }
  private gather(): Promise<void> {
    if (!this.d) return Promise.resolve();
    // 세는 사이 고르기를 바꾸거나 다른 것과 견주기로 했으면 끝난 뒤 한 번 더 센다
    if (this.job) this.due = true;
    return (this.job ??= (async () => {
      try {
        do {
          this.due = false;
          const { d } = this;
          if (!d) break;
          this.said.replaceChildren(h('p', { class: 'dim' }, '두 판의 물량을 세는 중입니다'));
          if (!d.gone) await d.load();
          if (this.d === d && !this.due) this.render();
        } while (this.due);
      } finally {
        this.job = null;
      }
    })());
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.d = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.billdiff = null;
    this.app.view.requestOverlay();
    if (inside) (document.activeElement as HTMLElement | null)?.blur();
  }
  asking(on: boolean): void {
    this.el?.classList.toggle('asking', on);
  }
  /** 다른 도면을 보는 동안에는 숨기고, 어느 쪽이든 도면이 바뀌었으면 다시 센다 */
  private watch(): void {
    const { d, app } = this;
    if (!d || !this.el) return;
    this.el.hidden = app.active !== d.set.st || !!d.set.st.blockEdit;
    if (!this.el.hidden && d.late && !d.gone && !app.busyCommand && !this.job) queueMicrotask(() => this.d === d && d.late && !app.busyCommand && void this.gather());
  }
  private tell(text: string, bad = false): void {
    this.result.className = bad ? 'bad' : '';
    this.result.replaceChildren(own(text));
    this.result.hidden = false;
    this.result.scrollIntoView?.({ block: 'nearest' });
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
  private number(value: number, [lo, hi]: readonly [number, number], take: (v: number) => void): HTMLInputElement {
    const i = h('input', { type: 'text', inputmode: 'decimal', value: String(value) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = Number(i.value.replace(/,/g, '').trim() || NaN);
      if (Number.isFinite(v) && v >= lo && v <= hi) return take(v);
      i.value = String(value);
      this.tell(uiFill('{0}에서 {1} 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.', String(lo), String(hi)), true);
    });
    return i;
  }
  /** 고르기를 바꾸고 다시 센다 */
  private again(to: Parameters<BillDiff['put']>[0]): void {
    this.d?.put(to);
    void this.gather();
  }

  /** 찍을 때 물을 글과 찍은 점 */
  private ask = '';
  private got: Vec2 | null = null;
  async point(ctx: CommandContext): Promise<void> {
    const p = await ctx.getPoint(this.ask);
    this.got = 'point' in p ? { x: p.point.x, y: p.point.y } : null;
  }
  /** 두 도면에서 같은 데를 한 점씩 찍는다(834차): 앞 판으로 옮겨 하나, 돌아와 하나. 그만두면 그대로 둔다 */
  private async pick(d: BillDiff): Promise<void> {
    const { app } = this;
    const now = d.set.st;
    if (d.gone || app.busyCommand) return;
    const at: Vec2[] = [];
    for (const [st, ask] of [[d.was, '앞 판에서 두 판에 모두 있는 점 지정(축이 만나는 데나 기둥의 귀):'], [now, '지금 판에서 같은 점 지정:']] as const) {
      if (app.active !== st) app.activate(st);
      if (st.space !== MODEL_SPACE) await app.setSpace(MODEL_SPACE);
      if (this.el) this.el.hidden = st !== now;
      [this.ask, this.got] = [ask, null];
      if (app.active === st) await app.run('BILLQTY', 'DP');
      const got = this.got as Vec2 | null;
      if (!got) break;
      at.push({ x: got.x * mmOf(st), y: got.y * mmOf(st) });
    }
    if (!app.docs.includes(now)) return;
    if (app.active !== now) app.activate(now);
    if (this.d !== d) return;
    if (this.el) this.el.hidden = false;
    if (at.length < 2) return this.tell(uiText('두 점을 모두 찍지 않아 맞추지 않았습니다.'), true);
    const mm = (v: number): number => Math.round(v * 1000) / 1000;
    this.again({ align: { on: true, x: mm(at[1]!.x - at[0]!.x), y: mm(at[1]!.y - at[0]!.y), sure: true } });
  }

  private render(): void {
    const { d } = this;
    if (!d || !this.el) return;
    if (!d.rows.some((r) => r.key === this.sel)) this.sel = '';
    const at = document.activeElement;
    const nameOf = (x: Element): string | null => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    this.notes(d);
    this.rows(d);
    this.boxes(d);
    const none = !d.delta;
    const [put, fig] = [this.button('표 넣기', () => void this.app.run('BILLQTY', 'DT'), true), this.button('그림 넣기', () => void this.app.run('BILLQTY', 'DG'))];
    const [csv, xlsx] = [this.button('CSV로 저장', () => this.save(d, 'csv')), this.button('엑셀로 저장', () => this.save(d, 'xlsx'))];
    put.disabled = fig.disabled = none || !d.rows.length;
    csv.disabled = xlsx.disabled = none;
    put.hidden = fig.hidden = this.app.viewOnly;
    this.acts.replaceChildren(put, fig, csv, xlsx);
    this.app.view.requestOverlay();
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
  }

  /** 먼저 물을 것과 알릴 것 */
  private notes(d: BillDiff): void {
    const p = (text: string, cls = ''): HTMLElement => h('p', cls ? { class: cls } : {}, own(text));
    const { asks, delta, set } = d;
    const srcName = (s: SetDiff['src']): string => uiText(s ? SOURCES[s] : '물량 내역서');
    const won = set.cfg.money ? ` ${set.cfg.money}` : '';
    const cash = (v: bigint, plus = true): string => grouped(signed(v, delta!.p, plus));
    const wide = this.tail.querySelector('details');
    const priced = !!delta && (delta.cash.a !== 0n || delta.cash.b !== 0n || (d.rows.length > 0 && d.rows.every((r) => r.cash)));
    const a = d.align?.on ? d.align : { x: 0, y: 0 };
    const seen = d.vague ?? d.guess;
    const counted = d.rows.reduce((n, r) => n + r.moved, 0);
    this.said.replaceChildren(
      p(`${uiText('앞 판')}: ${d.was.saveName} \u2192 ${uiText('지금 판')}: ${set.st.saveName}`),
      ...(d.gone ? [p(uiText('앞 판의 도면을 닫아 더 셀 수 없습니다. 다시 여십시오.'), 'bad')] : []),
      ...(d.diffs.length ? [
        p(uiText(d.side ? '두 판의 설정이 달라 고른 쪽의 것으로 둘 다 셌습니다' : '두 판의 설정이 다릅니다. 어느 쪽 설정으로 둘 다 셀지 고르십시오. 고르기 전에는 견주지 않습니다'), d.side ? 'dim' : 'bad'),
        h('ul', { class: 'bill-changes', translate: 'no' }, ...d.diffs.map((x) => h('li', {}, `${srcName(x.src)} \u00b7 ${uiText(x.name)}: ${uiText('앞 판')} ${x.was}, ${uiText('지금 판')} ${x.now}`))),
        h('div', { class: 'rq-row' }, this.button('앞 판의 설정으로', () => this.again({ side: 'was' }), d.side === 'was'), this.button('지금 판의 설정으로', () => this.again({ side: 'now' }), d.side === 'now')),
      ] : []),
      ...(asks.align && !asks.set ? [
        ...(d.units.same ? [] : [p(uiFill('두 판의 단위가 다릅니다: 앞 판 {0}, 지금 판 {1}. 실제 길이로 맞춰 견줍니다.', d.units.was, d.units.now), 'bad')]),
        ...(d.vague ? [p(uiFill('두 판의 원점이 같은지 알 수 없습니다. 그대로면 큰 것 {0}개 가운데 {1}개가 같은 자리이고, 많이 겹치게 옮겨도 {2}개라 근거가 모자랍니다. 두 도면에서 같은 데를 한 점씩 찍어 맞추십시오.', String(d.vague.of), String(d.vague.stay), String(d.vague.n)), 'bad')] : []),
        ...(d.shifted && d.guess?.by ? [p(uiFill(d.guess.by === 'axis' ? '두 판의 원점이 다릅니다. 앞 판을 오른쪽으로 {0} mm, 위로 {1} mm 옮기면 같은 이름의 축이 겹칩니다: {2}' : '두 판의 원점이 다릅니다. 앞 판을 오른쪽으로 {0} mm, 위로 {1} mm 옮기면 같은 이름의 구역이 겹칩니다: {2}', fixed(d.guess.x, 1), fixed(d.guess.y, 1), listed(d.guess.names!)), 'bad')] : []),
        ...(d.shifted && d.guess && !d.guess.by ? [p(uiFill('두 판의 원점이 다른 듯합니다. 앞 판을 오른쪽으로 {0} mm, 위로 {1} mm 옮기면 큰 것 {2}개 가운데 {3}개가 같은 자리입니다(그대로면 {4}개).', fixed(d.guess.x, 1), fixed(d.guess.y, 1), String(d.guess.of), String(d.guess.n), String(d.guess.stay)), 'bad')] : []),
        h('div', { class: 'rq-row' }, ...(d.vague ? [] : [this.button('이렇게 맞춰 견주기', () => this.again({ align: { on: true, x: a.x + (d.shifted ? d.guess!.x : 0), y: a.y + (d.shifted ? d.guess!.y : 0) } }), true)]), this.button('한 점씩 찍어 맞추기', () => void this.pick(d), !!d.vague), ...(d.shifted || d.vague ? [this.button('원점은 그대로 견주기', () => this.again({ align: { on: false, x: 0, y: 0, ...d.align, sure: true } }))] : [])),
      ] : []),
      ...(delta ? [
        ...(priced ? [
          p(uiFill('바뀐 품목 {0}개. 금액 {1} → {2}{3}', String(d.rows.length), grouped(plainText(delta.cash.a, delta.p)), grouped(plainText(delta.cash.b, delta.p)), won)),
          p(`${uiText('늘어난 금액')} ${cash(delta.cash.up)}, ${uiText('줄어든 금액')} ${cash(-delta.cash.down)}, ${uiText('단가가 바뀐 차이')} ${cash(delta.cash.price)}, ${uiText('금액의 차이')} ${cash(delta.cash.b - delta.cash.a)}${won}`),
        ] : [p(d.rows.length ? uiFill('바뀐 품목 {0}개. 단가를 넣으면 금액의 차이도 나옵니다.', String(d.rows.length)) : uiText('바뀐 품목이 없습니다.'))]),
        ...(priced && delta.open ? [p(uiFill('단가가 없거나 물량을 몰라 금액을 견주지 못한 줄이 {0}개입니다.', String(delta.open)), 'bad')] : []),
        ...(d.rows.some((r) => r.upDark > 0n || r.downDark > 0n) ? [p(uiText('한 판에서 선은 그대로인데 읽지 못한 데가 있습니다. 그 줄의 차이는 「\u2265」나 「\u2264」나 「모름」입니다. 늘거나 줄었다고 보지 마십시오.'), 'bad')] : []),
        ...(d.blind.was + d.blind.now ? [p(uiFill('앞 판에서만 세지 못한 데 {0}곳, 지금 판에서만 세지 못한 데 {1}곳. 그 물량의 차이는 꼭 그 값이 아닙니다.', String(d.blind.was), String(d.blind.now)), 'bad')] : []),
        ...(d.sought ? [p(uiFill(d.sought.side === 'was' ? '앞 판에서는 방 면적표를 연 적이 없어, 지금 판의 방 자리에서 방 {0}개를 찾았습니다(찾지 못한 것 {1}개). 앞 판에만 있던 방은 들지 않습니다.' : '지금 판에서는 방 면적표를 연 적이 없어, 앞 판의 방 자리에서 방 {0}개를 찾았습니다(찾지 못한 것 {1}개). 지금 판에만 있는 방은 들지 않습니다.', String(d.sought.n), String(d.sought.lost)), 'bad')] : []),
        // 겹치는 것이 거의 없으면 모두 헐고 새로 지은 것이 아니라 자리가 다른 도면일 수 있다
        ...(seen && 4 * seen.stay < seen.of ? [p(uiFill('큰 것 {0}개 가운데 두 판에서 같은 자리인 것이 {1}개뿐입니다. 원점이 다르면 「견주는 법」에서 한 점씩 찍어 맞추거나 옮길 거리를 넣으십시오. 돌린 도면은 맞추지 못합니다.', String(seen.of), String(seen.stay)), 'bad')] : []),
        ...(set.docs.length > 1 ? [p(uiText('이 도면 하나만 견줍니다. 내역서에 함께 모은 다른 도면은 들지 않습니다.'), 'bad')] : []),
      ] : []),
      this.result,
    );
    // 덜 급한 것은 줄 아래에: 줄이 먼저 보이게
    this.tail.replaceChildren(
      ...(delta ? [
        ...(d.blind.both ? [p(uiFill('두 판에서 똑같이 세지 못한 데 {0}곳은 차이에 들지 않았습니다.', String(d.blind.both)), 'dim')] : []),
        ...(counted ? [p(uiFill('{0} mm 안으로 비켜 같은 것으로 본 것이 있는 품목 {1}개', String(d.tol), String(d.rows.filter((r) => r.moved).length)), 'dim')] : []),
        ...(d.align?.on && (d.align.x || d.align.y) ? [p(uiFill('앞 판을 오른쪽으로 {0} mm, 위로 {1} mm 옮겨 견줬습니다.', fixed(d.align.x, 1), fixed(d.align.y, 1)), 'dim')] : []),
        ...(d.units.same ? [] : [p(uiFill('두 판의 단위가 달라 실제 길이로 맞췄습니다: 앞 판 {0}, 지금 판 {1}.', d.units.was, d.units.now), 'dim')]),
        ...(d.lone.length ? [p(`${uiText('한 판에서만 센 적이 있어 그 설정으로 두 판을 모두 센 물량')}: ${d.lone.map((x) => `${uiText(SOURCES[x.src])} (${uiText(x.from === 'was' ? '앞 판' : '지금 판')})`).join(', ')}`, 'dim')] : []),
        ...(d.priced ? [p(uiText('앞 판의 단가는 그 도면의 내역서에 적힌 것입니다.'), 'dim')] : [p(uiText('앞 판에 적힌 단가가 없어 두 판을 모두 지금 단가로 셈했습니다.'), 'dim')]),
      ] : []),
      p(uiText('벽 \u00b7 방의 마감 \u00b7 타일 \u00b7 천장 \u00b7 바르는 것 \u00b7 철골 \u00b7 포장 \u00b7 보와 기둥 \u00b7 기초와 슬래브 \u00b7 지붕을 견줍니다. 나머지 물량은 여기에 들지 않습니다.') + (d.left.length ? ` ${uiText('지금 내역서에 있는데 견주지 않은 물량')}: ${d.left.map((s) => uiText(SOURCES[s])).join(', ')}` : ''), d.left.length ? 'bad' : 'dim'),
      h('details', wide?.open ? { open: true } : {}, h('summary', {}, '셈한 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
    );
  }

  private rows(d: BillDiff): void {
    const { delta, set } = d;
    this.body.hidden = !d.rows.length;
    if (!delta || !d.rows.length) return void this.body.replaceChildren();
    const { places } = set.cfg;
    const zones = d.zones(d.rows);
    if (this.zone !== null && !zones?.names[this.zone]) this.zone = null;
    const z = this.zone;
    const q = (v: bigint): string => (v ? grouped(plainText(v, places)) : '');
    const cash = (v: bigint): string => grouped(signed(v, delta.p));
    const unit = set.cfg.money ? `(${set.cfg.money})` : '';
    const line = (r: Row, i: number): HTMLElement[] => {
      const by = zones?.by[i];
      const [up, down] = z === null ? [r.up, r.down] : [by!.up[z]!, by!.down[z]!];
      if (z !== null && !up && !down) return [];
      const on = this.sel === r.key;
      const label = [r.name, r.spec].filter(Boolean).join(' ');
      const diff = z === null ? d.diffText(r) : signed(up - down, places);
      const was = r.was ? (r.a === null ? '?' : grouped(r.a)) : '0';
      const now = r.now ? (r.b === null ? '?' : grouped(r.b)) : '0';
      return [
        h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(on), 'aria-label': label, onclick: () => ((this.sel = on ? '' : r.key), (this.more = PAGE), this.render(), on || this.go(d, r.spots)) }, r.name), h('small', {}, [r.spec, z === null ? `${was} \u2192 ${now} ${unitText(r.unit, uiText)}` : unitText(r.unit, uiText)].filter(Boolean).join(' \u00b7 '))), h('td', {}, up ? `+${q(up)}` : ''), h('td', {}, down ? `\u2212${q(down)}` : ''), h('td', r.sure === 'exact' ? {} : { class: 'bad' }, diff), h('td', {}, z === null ? (r.cash ? cash(r.cash.up - r.cash.down + r.cash.price) : h('span', { class: 'bad' }, uiText('단가 없음'))) : r.cash ? cash(by!.cash[z]!) : '')),
        ...(on ? [h('tr', { class: 'on' }, h('td', { colspan: '5' }, this.detail(d, r, zones && { names: zones.names, up: by!.up, down: by!.down })))] : []),
      ];
    };
    const head = h('thead', {}, h('tr', {}, ...[uiText('품명'), uiText('늘어난 것'), uiText('줄어든 것'), uiText('차이'), `${uiText('금액의 차이')}${unit}`].map((c) => h('th', { scope: 'col' }, c))));
    const sum = z === null ? delta.cash.b - delta.cash.a : zones!.cash[z]!;
    this.body.replaceChildren(
      ...(zones ? [h('table', { translate: 'no', class: 'bill-zones' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, uiText('구역')), h('th', { scope: 'col' }, `${uiText('물량이 바뀐 금액')}${unit}`))), h('tbody', {}, ...zones.names.flatMap((name, i) => (zones.by.some((b) => b.up[i] || b.down[i]) ? [h('tr', z === i ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(z === i), 'aria-label': uiFill('{0}의 것만 보기', name), onclick: () => ((this.zone = z === i ? null : i), this.render()) }, name)), h('td', {}, cash(zones.cash[i]!)))] : []))))] : []),
      h('table', { translate: 'no' }, head, h('tbody', {}, ...d.rows.flatMap(line), h('tr', {}, h('td', { colspan: '4' }, h('b', {}, uiText('합계')), ...(delta.open ? [h('small', {}, `${uiText('금액이 없는 줄')} ${delta.open}`)] : [])), h('td', {}, h('b', {}, cash(sum)))))),
    );
  }
  private detail(d: BillDiff, r: Row, zones: { names: string[]; up: bigint[]; down: bigint[] } | null): HTMLElement {
    const { places } = d.set.cfg;
    const q = (v: bigint): string => grouped(plainText(v, places));
    const spots = [...r.spots].sort((a, b) => (a.q === b.q ? 0 : a.q > b.q ? -1 : 1));
    const say = (s: Spot): string => `${s.side === 'now' ? '+' : '\u2212'}${q(s.q)}${s.same ? ` ${uiText('같은 자리')}` : ''}${s.dark ? ` ${uiText('읽지 못함')}` : ''}`;
    const mates = (r.was ? d.delta!.rows.filter((x) => !x.was && x.now) : d.delta!.rows.filter((x) => x.was && !x.now)).filter((x) => x.unit === r.unit && x !== r);
    const paired = d.pairs.find((x) => r.was?.ids.includes(x[0]) && r.now?.ids.includes(x[1]));
    const nameOf = (x: Row): string => [x.name, x.spec].filter(Boolean).join(' ');
    return h('div', { class: 'rq-said' },
      ...d.notes(r).map((t) => h('p', r.sure !== 'exact' ? { class: 'bad' } : {}, t)),
      ...(r.cash ? [h('p', {}, `${uiText('늘어난 금액')} ${grouped(signed(r.cash.up, d.delta!.p))}, ${uiText('줄어든 금액')} ${grouped(signed(-r.cash.down, d.delta!.p))}${r.cash.price ? `, ${uiText('단가가 바뀐 차이')} ${grouped(signed(r.cash.price, d.delta!.p))}` : ''}`)] : []),
      ...(zones ? [h('p', {}, `${uiText('구역마다')}: ${zones.names.flatMap((n, i) => (zones.up[i] || zones.down[i] ? [`${n}${zones.up[i] ? ` +${q(zones.up[i]!)}` : ''}${zones.down[i] ? ` \u2212${q(zones.down[i]!)}` : ''}`] : [])).join(', ')}`)] : []),
      h('p', {}, ...spots.slice(0, this.more).map((s, i) => h('button', { type: 'button', 'aria-label': uiFill('늘고 준 자리 {0}: {1}', String(i + 1), say(s)), onclick: () => this.go(d, [s]) }, say(s))), ...(spots.length > this.more ? [h('button', { type: 'button', onclick: () => ((this.more += PAGE), this.render()) }, uiFill('더 보기 ({0})', String(spots.length - this.more)))] : [])),
      ...(paired ? [h('p', {}, h('button', { type: 'button', onclick: () => this.again({ pairs: d.pairs.filter((x) => x !== paired) }) }, uiText('짝 풀기')))] : []),
      ...(mates.length && !(r.was && r.now) ? [this.field(uiText(r.was ? '이름이 바뀐 것이면 지금 판의 품목' : '이름이 바뀐 것이면 앞 판의 품목'), this.select([['', uiText('짝이 없음')], ...mates.map((x): [string, string, boolean] => [x.key, nameOf(x), true])], '', (v) => ((x) => x && this.again({ pairs: [...d.pairs, r.was ? [r.was.ids[0]!, x.now!.ids[0]!] : [x.was!.ids[0]!, r.now!.ids[0]!]] }))(mates.find((m) => m.key === v))))] : []),
    );
  }
  private boxes(d: BillDiff): void {
    const open = new Map([...this.forms.querySelectorAll<HTMLDetailsElement>('details[data-box]')].map((x) => [x.dataset.box!, x.open]));
    const box = (i: number, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', 'data-box': String(i), ...(open.get(String(i)) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const a = d.align ?? { on: false, x: 0, y: 0 };
    this.forms.replaceChildren(box(0, '견주는 법',
      this.field('같은 자리로 보는 거리(mm)', this.number(d.tol, [0, 200], (tol) => this.again({ tol }))),
      this.field('앞 판을 오른쪽으로 옮김(mm)', this.number(a.x, [-1e9, 1e9], (x) => this.again({ align: { on: true, x, y: a.on ? a.y : 0, sure: true } }))),
      this.field('앞 판을 위로 옮김(mm)', this.number(a.y, [-1e9, 1e9], (y) => this.again({ align: { on: true, x: a.on ? a.x : 0, y, sure: true } }))),
      h('div', { class: 'rq-row' }, this.button('한 점씩 찍어 맞추기', () => void this.pick(d)), this.button('다시 세기', () => void this.gather()), this.button('견주기 그만', () => (diffWith(this.app, d.set, null), this.close())))));
  }

  // --- 그림 -----------------------------------------------------------------------

  private spots(d: BillDiff): { r: Row; s: Spot }[] {
    return d.rows.flatMap((r) => (this.sel && r.key !== this.sel ? [] : r.spots.map((s) => ({ r, s }))));
  }
  /** 그 자리들이 모두 보이게 옮긴다 */
  private go(d: BillDiff, list: readonly Spot[]): void {
    const pts = list.flatMap((s): readonly Vec2[] => (s.shape.k === 'dot' ? [s.shape.at] : s.shape.k === 'line' ? s.shape.pts : s.shape.quads.flat())).map(d.shown);
    if (!pts.length) return;
    const b = pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    const r = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.4 || 500 / mmOf(d.set.st);
    showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }
  private paint({ g, W, dark, area }: QuickPaint): void {
    const { d, app } = this;
    if (!d?.delta || app.active !== d.set.st || d.set.st.space !== MODEL_SPACE || d.set.st.blockEdit) return;
    const INK = { now: dark ? '#57d68d' : '#11703a', was: dark ? '#ff7b72' : '#b3261e' };
    const halo = dark ? 'rgba(0,0,0,.75)' : 'rgba(255,255,255,.85)';
    const at = (p: Vec2): Vec2 => ((q) => W(q.x, q.y))(d.shown(p));
    g.save();
    [g.lineJoin, g.textAlign, g.textBaseline] = ['round', 'center', 'middle'];
    const words: { p: Vec2; t: string; c: string }[] = [];
    for (const { s } of this.spots(d)) {
      const c = INK[s.side];
      const pts = s.shape.k === 'dot' ? [at(s.shape.at)] : s.shape.k === 'line' ? s.shape.pts.map(at) : s.shape.quads.flat().map(at);
      const [x0, y0, x1, y1] = [pts.reduce((m, p) => Math.min(m, p.x), Infinity), pts.reduce((m, p) => Math.min(m, p.y), Infinity), pts.reduce((m, p) => Math.max(m, p.x), -Infinity), pts.reduce((m, p) => Math.max(m, p.y), -Infinity)];
      if (x1 < area.x0 || x0 > area.x1 || y1 < area.y0 || y0 > area.y1) continue;
      [g.strokeStyle, g.lineWidth] = [c, this.sel ? 3 : 2];
      g.setLineDash(s.same ? [5, 4] : []);
      if (s.shape.k === 'dot') {
        g.beginPath();
        g.arc(pts[0]!.x, pts[0]!.y, 7, 0, 7);
        g.stroke();
      } else if (s.shape.k === 'line') {
        [g.lineWidth, g.globalAlpha] = [6, 0.55];
        g.beginPath();
        g.moveTo(pts[0]!.x, pts[0]!.y);
        g.lineTo(pts[1]!.x, pts[1]!.y);
        g.stroke();
        g.globalAlpha = 1;
      } else {
        g.save();
        g.beginPath();
        for (const quad of s.shape.quads) {
          quad.map(at).forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
          g.closePath();
        }
        if (s.shape.quads.length === 1) g.stroke();
        g.clip(s.shape.quads.length === 1 ? 'nonzero' : 'evenodd');
        // 늘어난 데는 오른쪽 위로, 줄어든 데는 오른쪽 아래로
        const way = s.side === 'now' ? -1 : 1;
        const [lo, hi] = [Math.max(x0, area.x0) - (y1 - y0), Math.min(x1, area.x1) + (y1 - y0)];
        g.beginPath();
        for (let x = Math.ceil(lo / 7) * 7; x <= hi; x += 7) (g.moveTo(x, way > 0 ? y0 : y1), g.lineTo(x + (y1 - y0), way > 0 ? y1 : y0));
        [g.lineWidth, g.globalAlpha] = [1.5, 0.75];
        g.stroke();
        g.restore();
      }
      if (Math.max(x1 - x0, y1 - y0) >= 26 || this.sel) words.push({ p: at(midOf(s.shape)), t: s.side === 'now' ? '+' : '\u2212', c });
    }
    g.setLineDash([]);
    g.font = canvasUiFont(16);
    for (const w of words) {
      [g.strokeStyle, g.lineWidth, g.fillStyle] = [halo, 4, w.c];
      g.strokeText(w.t, w.p.x, w.p.y);
      g.fillText(w.t, w.p.x, w.p.y);
    }
    g.restore();
  }

  // --- 표와 그림과 파일 --------------------------------------------------------------

  async table(ctx: CommandContext, d: BillDiff): Promise<void> {
    const { app } = this;
    const { st } = d.set;
    const word = await sheetWord(app, (w) => void (WORDS.forEach(w), d.sheet(w)));
    const tall = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || 2.5;
    const put = await placeTable(app, st, ctx, 'BILLQTY', tall, async () => (d.delta && d.rows.length ? ((s) => [s[0]!.map((_, i) => (i ? '' : `${word('두 판의 물량 견주기')}: ${d.was.saveName} \u2192 ${st.saveName}`)), ...s])(d.sheet(word)) : null));
    if (put && this.d === d) this.tell(uiText('표를 넣었습니다. 도면을 고친 뒤에는 이 표가 따라 바뀌지 않습니다.'));
  }
  /** 늘고 준 데를 블록 하나로 넣는다. 다시 누르면 넣은 것을 바꾼다 */
  async figure(ctx: CommandContext, d: BillDiff): Promise<void> {
    const { app } = this;
    const { st } = d.set;
    const { doc, session } = st;
    const word = await sheetWord(app, (w) => void WORDS.forEach(w));
    await app.edits.flush(st);
    if (app.active !== st || ctx.signal?.aborted) return;
    const model = doc.blocks.get(MODEL_SPACE)!;
    const had = model.entities.find((e): e is InsertEntity => e.type === 'INSERT' && readCfg(MARK, e) !== undefined);
    if (had && !unlockedOnly(app, [had.handle]).length) return this.tell(uiText('넣은 그림이 잠긴 도면층에 있어 바꾸지 않았습니다.'), true);
    const ops: EditOp[] = [...missingAppOps(doc, [MARK], () => session.newHandle())];
    const layers = Object.fromEntries(Object.entries(LAYERS).map(([side, [ko, aci]]) => {
      const name = uiText(ko);
      const now = doc.layers.get(tableKey(name));
      if (!now) ops.push({ kind: 'layer', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), flags: 0, color: { aci }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
      return [side, now?.name ?? name];
    })) as Record<Spot['side'], string>;
    const key = had ? tableKey(had.block) : '';
    const def = had ? doc.blocks.get(key) : undefined;
    const recordHandle = def?.recordHandle ?? session.newHandle();
    const k = mmOf(st);
    const size = Math.max(150 / k, (middleTextHeight(model.entities) || 0) * 0.8);
    const style = textStyleOf(doc);
    /** 글끼리 겹치지 않게: 먼저 놓은 글과 겹치면 한 줄씩 내린다 */
    const taken = new Grid<[number, number, number, number]>(20 * size);
    const clear = (at: Vec2, words: string): Vec2 => {
      const w = [...words].reduce((n, c) => n + (c > '\u2fff' ? 1 : 0.65), 0) * 0.5 * size;
      for (let y = at.y; ; y -= 1.4 * size) {
        const [a, b] = [{ x: at.x - w, y: y - 0.6 * size }, { x: at.x + w, y: y + 0.6 * size }];
        if ([...taken.near(a, b)].some((t) => t[0] < b.x && t[2] > a.x && t[1] < b.y && t[3] > a.y)) continue;
        taken.put([a.x, a.y, b.x, b.y], a, b);
        return { x: at.x, y };
      }
    };
    const entities = d.rows.flatMap((r) => r.spots.flatMap((s): Entity[] => {
      const base = { ...entityDefaults(), owner: recordHandle, layer: layers[s.side] };
      const words = `${s.side === 'now' ? '+' : '-'}${grouped(plainText(s.q, d.set.cfg.places))} ${unitText(r.unit, word)} ${d.nameOf(r, word).filter(Boolean).join(' ')}`;
      const text = (near: Vec2): Entity => ((at) => ({ ...base, handle: session.newHandle(), type: 'TEXT', text: words, insert: { ...at, z: 0 }, alignPoint: { ...at, z: 0 }, halign: 1, valign: 2, height: size, rotation: 0, widthFactor: 1, oblique: 0, style, generation: 0 }) as Entity)(clear(near, words));
      const ring = (pts: readonly Vec2[], closed: boolean): Entity => ({ ...base, handle: session.newHandle(), type: 'LWPOLYLINE', verts: Float64Array.from(pts.flatMap((p) => [p.x, p.y, 0])), closed, plinegen: false, constantWidth: 0, elevation: 0 }) as Entity;
      const at = d.shown(midOf(s.shape));
      if (s.shape.k === 'dot') return [{ ...base, handle: session.newHandle(), type: 'CIRCLE', center: { ...at, z: 0 }, radius: 200 / k } as Entity, text({ x: at.x, y: at.y + 200 / k + size })];
      if (s.shape.k === 'line') return [ring(s.shape.pts.map(d.shown), false), text({ x: at.x, y: at.y + size })];
      const quads = s.shape.quads.map((q) => q.map(d.shown));
      return [{ ...base, handle: session.newHandle(), transparency: 90, type: 'HATCH', patternName: 'SOLID', solid: true, associative: false, hatchStyle: 0, patternType: 1, patternAngle: 0, patternScale: 1, patternDouble: false, elevation: 0, patternLines: [], pixelSize: 0, seedPoints: [], paths: quads.map((q) => ({ flags: 2, polyline: { closed: true, verts: Float64Array.from(q.flatMap((p) => [p.x, p.y, 0])) }, edges: [] })) } as unknown as Entity, text(at)];
    }));
    let name = def?.name ?? '';
    if (!def) for (let i = 1; !name || doc.blocks.has(tableKey(name)) || doc.blockRecords.has(tableKey(name)); i++) name = `QTYDIFF_${i}`;
    const mark = packCfg(MARK, { was: d.was.saveName });
    if (def) ops.push({ kind: 'blockDef', key, before: def, after: { ...def, entities } });
    else {
      ops.push({ kind: 'blockRecord', key: tableKey(name), before: null, after: { name, handle: recordHandle, flags: 0, insertUnits: Number(doc.header.get('$INSUNITS') ?? 0) || 0, explodable: true, scalable: true } } as EditOp, { kind: 'blockDef', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, layer: '0', entities, endHandle: session.newHandle() } as BlockDef });
      const handle = session.newHandle();
      ops.push({ kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), ...currentProps(app), type: 'INSERT', handle, owner: model.recordHandle, block: name, insert: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], xdata: [mark] } as InsertEntity });
      app.lastCreated = [handle];
    }
    session.commit({ label: 'BILLQTY', ops, group: ctx.group });
    if (this.d === d) this.tell(uiText(def ? '넣은 그림을 지금 견준 것으로 바꿨습니다.' : '늘고 준 데를 그림으로 넣었습니다. 표와 함께 인쇄할 수 있습니다.'));
  }
  private save(d: BillDiff, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(d.set.st.saveName);
    if (kind === 'csv') return download(new Blob([toCsv(d.csv(uiText))], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_물량의 차이.csv', stem));
    void writeBook(d.book(uiText)).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_물량의 차이.xlsx', stem)));
  }
}
const WORDS = ['두 판의 물량 견주기', '품명', '규격', '단위', '앞 판', '지금 판', '늘어난 것', '줄어든 것', '차이', '단가', '단가(앞 판)', '늘어난 금액', '줄어든 금액', '단가가 바뀐 차이', '금액의 차이', '비고', '합계', '금액이 없는 줄', '모름', '장', '개', '새것', '없어짐', '앞 판의 이름', '줄어든 것 가운데 선이 그대로인데 지금 판에서 읽지 못한 것: {0}. 줄지 않았을 수 있습니다.', '늘어난 것 가운데 선이 그대로인데 앞 판에서 읽지 못한 것: {0}. 늘지 않았을 수 있습니다.', '한쪽에서만 세지 못한 데가 있어 차이가 꼭 이 값은 아닙니다.', '그 가운데 같은 자리에서 양만 바뀐 것', '{0} mm 안으로 비켜 같은 것으로 본 것 {1}개', '놓인 자리를 모르는 물량이 있어 합만 견준 몫이 있습니다.', '앞 판의 내역서에 이 품목의 단가가 없어 지금 단가로 셈했습니다.'];
const HOW = [
  '두 도면을 한 설정으로 다시 세어, 놓인 자리로 견줍니다. 벽을 헐고 같은 길이를 다른 데에 세우면 차이는 0이라도 줄어든 것과 늘어난 것을 저마다 보입니다.',
  '벽은 두 면이 모두, 부재와 둘레는 그 줄이, 방의 바닥과 포장은 그 면이 넣은 거리 안에서 겹친 데를 같은 것으로 봅니다. 자리는 같은데 양만 다른 것은 「같은 자리」라고 적습니다.',
  '앞 판에 늘어난 것을 더하고 줄어든 것을 빼면 지금 판과 끝자리까지 같습니다. 몇 mm 비켜 생긴 차이와 자릿수를 맞추며 남은 것도 늘거나 준 것에 들어 있습니다.',
  '늘고 준 금액은 앞 판의 단가로 셈하고, 단가가 바뀐 차이는 지금 판의 수량으로 셈합니다. 더하면 금액의 차이입니다.',
  '한쪽 판에 선은 그대로 있는데 읽은 것이 없으면 늘거나 준 것이라고 하지 않고 읽지 못했다고 적습니다.',
  '장수와 방의 벽과 걸레받이는 놓인 데의 넓이와 길이의 몫으로 나눈 것이라, 나누는 자리가 바뀌면 같은 방에서도 조금 달라집니다.',
];
