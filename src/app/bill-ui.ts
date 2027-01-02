/**
 * 물량 내역서의 판(BILLQTY — 818차). 모으기와 셈은 bill.ts와 edit/bill. 판의 꼴은 배관 · 배선 수량(runqty-ui.ts)과 같다
 *  - 품목의 줄을 누르면 할증 · 단가 · 이름 · 공종을 고치는 칸과, 그 물량이 온 자리마다의 단추가 나온다. 단추를 누르면 그 도면의 그 자리로 간다
 *  - 두 기능이 같은 것을 셌을 수 있으면 어느 것을 쓸지 묻는다
 *  - 도면은 「표 넣기」를 누를 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { type Item, type Own, type Price, TRADES, changesOf, dec, grouped, unitPrice } from '../edit/bill/calc';
import { type BillCfg, STEPS, TAILS, type ZoneCfg, type ZoneDef } from '../edit/bill/mark';
import { moneyOf, readPrices } from '../edit/bill/prices';
import { toCsv } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import { readXlsx, writeBook, writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { unread } from './batchrun';
import type { DocState } from './docstate';
import { type BillQty, COMMANDS, COSTS, LACKS, ROUGH, SOURCES, type Source, billFor, oldOf, rowsOf, unitText } from './bill';
import { diffCommand, diffPoint, openDiff } from './billdiff-ui';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { RUN_STYLE, onTop } from './runqty-ui';
import { closeOnBack, h } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';
import { zoneLayers, zonesFrom } from './zones';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const STYLE = `
.bill-prices{box-sizing:border-box;width:100%;min-height:84px;padding:6px;resize:vertical;background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:4px;font:12px/1.4 var(--mono,monospace);user-select:text;-webkit-user-select:text}
.rq-panel .bill-trade input{flex:1;min-width:0;width:auto}
.rq-panel .bill-zones{margin-bottom:8px}
`;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const panels = new WeakMap<App, BillPanel>();

/** BILLQTY: arg는 판의 단추가 준다 — T 표 넣기, S 넣은 표 맞추기, PICK 구역의 둘레 고르기, ZONE 구역의 둘레를 점으로 찍기, DT와 DG 두 판을 견준 표와 그림 넣기, DP 두 판을 맞출 점 */
export async function billQty(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new BillPanel(app);
  panels.set(app, panel);
  const what = arg?.trim().toUpperCase() ?? '';
  if (what === 'DP') {
    // 앞 판으로 가 있는 동안에는 그 판의 내역서도 접는다
    panel.asking(true);
    return diffPoint(app, ctx).finally(() => panel.asking(false));
  }
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && !what) await app.setSpace(MODEL_SPACE);
  if (app.active !== st || ctx.signal?.aborted) return;
  const set = billFor(app, st);
  if (!what) return panel.show(set);
  if (what === 'DT' || what === 'DG') return diffCommand(app, ctx, set, what === 'DT' ? 'table' : 'figure');
  // 도면에서 자리를 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(true);
  try {
    if (what === 'T') await panel.table(ctx, set);
    else if (what === 'S') await panel.refit(ctx, set);
    else if (what === 'PICK') {
      const list = await ctx.getSelection('구역을 두른 닫힌 객체 선택:');
      if (app.active !== st || ctx.signal?.aborted || !list.length) return;
      app.clearSelection();
      await panel.zoneIn(set, list);
    } else if (what === 'ZONE') {
      const pts: Vec2[] = [];
      for (;;) {
        const p = await ctx.getPoint(pts.length > 2 ? '구역의 다음 귀 지정 (끝내려면 Enter):' : pts.length ? '구역의 다음 귀 지정:' : '구역의 첫 귀 지정:', { base: pts.at(-1) ?? null, rubber: (q) => [{ pts: [...pts, q].flatMap((v) => [v.x, v.y]), closed: pts.length > 1, dashed: true }] });
        if (!('point' in p)) break;
        pts.push({ x: p.point.x, y: p.point.y });
      }
      if (app.active === st && !ctx.signal?.aborted && pts.length > 2) await panel.zoneAdd(set, [{ name: '', h: '', pts: pts.map((p): [number, number] => [p.x, p.y]) }], 0);
    }
  } finally {
    panel.asking(false);
  }
}

class BillPanel {
  private el: HTMLElement | null = null;
  private set: BillQty | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '내역서의 줄' });
  private readonly acts = h('div', { class: 'rq-acts' });
  private readonly prices = h('textarea', { class: 'bill-prices', 'aria-label': '붙여 넣을 단가표', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) as HTMLTextAreaElement;
  private sel = '';
  /** 보일 구역의 차례. null이면 모두 */
  private zone: number | null = null;
  private old = false;
  private job: Promise<void> | null = null;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    if (!document.getElementById('bill-style')) document.head.append(h('style', { id: 'bill-style' }, STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '물량 내역서' }, h('div', { class: 'rq-head' }, h('h2', {}, '물량 내역서'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.forms), this.acts);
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
    el.closest('#app')?.addEventListener('languagechange', () => this.set && (this.set.count(), this.render()));
    return el;
  }
  async show(set: BillQty): Promise<void> {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.sel, this.old, this.zone] = ['', false, null];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.bill = (q) => (this.watch(), this.paint(q));
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
    // 다른 판에서 고친 값은 도면을 바꾸지 않아 알 수 없다: 열 때마다 다시 받는다
    await this.gather();
  }
  /** 물량을 다시 받는다. 받는 사이 판이 닫히거나 다른 도면의 것이 되면 그리지 않는다 */
  private gather(): Promise<void> {
    const { set } = this;
    if (!set) return Promise.resolve();
    return (this.job ??= (async () => {
      try {
        this.said.replaceChildren(h('p', { class: 'dim' }, '물량을 모으는 중입니다'));
        const ok = await set.load();
        if (this.set === set && ok) this.render();
      } finally {
        this.job = null;
      }
    })());
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.bill = null;
    this.app.view.requestOverlay();
    if (inside) (document.activeElement as HTMLElement | null)?.blur();
  }
  asking(on: boolean): void {
    this.el?.classList.toggle('asking', on);
  }
  /** 다른 도면을 보는 동안에는 숨기고, 도면이 바뀌었으면 다시 받는다 */
  private watch(): void {
    const { set, app } = this;
    if (!set || !this.el) return;
    this.el.hidden = app.active !== set.st || !!set.st.blockEdit;
    if (!this.el.hidden && set.late && set.docs.length && !app.busyCommand && !this.job) queueMicrotask(() => this.set === set && set.late && !app.busyCommand && void this.gather());
  }
  private tell(text: string, bad = false): void {
    this.result.className = bad ? 'bad' : '';
    this.result.replaceChildren(own(text));
    this.result.hidden = false;
    this.result.scrollIntoView?.({ block: 'nearest' });
  }

  async table(ctx: CommandContext, set: BillQty): Promise<void> {
    if (!set.bill?.groups.length) return ctx.print('내역서에 넣을 물량이 없습니다.', 'err');
    if ((await set.insertTable(ctx)) && this.set === set) {
      this.old = false;
      this.render();
      this.tell(uiText('표를 넣었습니다. 도면이나 물량이나 단가를 고친 뒤 「넣은 표 맞추기」를 누르면 지금 값으로 바꿉니다.'));
    }
  }
  async refit(ctx: CommandContext, set: BillQty): Promise<void> {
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
  private check(label: string | HTMLElement, on: boolean, change: (on: boolean) => void): HTMLElement {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = on;
    i.addEventListener('change', () => change(i.checked));
    return h('div', { class: 'rq-line' }, h('label', {}, i, typeof label === 'string' ? h('span', {}, label) : label));
  }
  private text(value: string, take: (v: string) => void): HTMLInputElement {
    const i = h('input', { type: 'text', value, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) as HTMLInputElement;
    i.addEventListener('change', () => take(i.value.trim()));
    return i;
  }
  /** 돈이나 할증. 비우면 null, 읽지 못하면 앞의 값으로 되돌리고 말한다 */
  private money(value: string | null, take: (v: string | null) => void, most = Infinity): HTMLInputElement {
    const i = h('input', { type: 'text', inputmode: 'decimal', value: value ?? '' }) as HTMLInputElement;
    i.addEventListener('change', () => {
      if (!i.value.trim()) return take(null);
      const v = moneyOf(i.value);
      if (v !== null && dec(v) && Number(v) <= most) return take(v);
      i.value = value ?? '';
      this.tell(uiText('0보다 작지 않은 수를 넣으십시오. 앞의 값으로 두었습니다.'), true);
    });
    return i;
  }
  private to(cfg: Partial<BillCfg>): void {
    this.set?.set(cfg);
    this.render();
  }

  private render(): void {
    const { set } = this;
    if (!set?.bill || !this.el) return;
    const items = set.bill.groups.flatMap((g) => g.items);
    if (!items.some((x) => x.key === this.sel)) this.sel = '';
    if (this.zone !== null && !set.zoned?.cols[this.zone]) this.zone = null;
    this.app.view.requestOverlay();
    const at = document.activeElement;
    const nameOf = (x: Element): string | null => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    this.notes(set, items);
    this.rows(set);
    this.boxes(set);
    const none = !items.length;
    const put = this.button(this.old ? '넣은 표 맞추기' : '표 넣기', () => void this.app.run('BILLQTY', this.old ? 'S' : 'T'), true);
    put.disabled = none;
    put.hidden = this.app.viewOnly;
    const csv = this.button('CSV로 저장', () => this.save(set, 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, 'xlsx'));
    csv.disabled = xlsx.disabled = none;
    this.acts.replaceChildren(put, csv, xlsx);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary,textarea')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    void set.tableLate().then((late) => {
      if (this.set !== set || late === this.old) return;
      this.old = late;
      this.render();
    });
  }

  private notes(set: BillQty, items: readonly Item[]): void {
    const { bill, cfg, docs } = set;
    const p = (text: string, cls = '', ...more: Node[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const won = cfg.money ? ` ${cfg.money}` : '';
    const many = docs.length > 1;
    const from = (i: number): string => (many ? `${docs[i]!.saveName} — ` : '');
    const twice = (label: string, value: string | null, list: [string, string][], change: (v: string) => void): HTMLElement => h('div', {}, this.field(label, this.select([...(value ? [] : [['', '고르십시오'] as const]), ...list], value ?? '', change)));
    const shut = this.said.querySelector('details');
    this.said.replaceChildren(
      ...(this.old ? [p(uiText('넣은 표가 지금의 물량이나 단가와 다릅니다.'), 'bad')] : []),
      ...(set.shut.length ? [p(`${uiText(set.tabled ? '함께 모으던 도면이 열려 있지 않아 넣은 표를 맞출 수 없습니다' : '함께 모으던 도면이 열려 있지 않아 합계에 들지 않았습니다')}: ${set.shut.join(', ')}`, 'bad')] : []),
      ...(set.gone.length ? [p(`${uiText('앞에 모았던 물량인데 이 창에서 아직 세지 않아 합계에 들지 않았습니다. 「넣을 물량」에서 여십시오')}: ${set.gone.map((x) => from(x.doc) + uiText(SOURCES[x.src])).join(', ')}`, 'bad')] : []),
      ...(set.cut ? [p(uiText('넣은 표가 길어 단가를 표에 다 적어 두지 못했습니다. 이 브라우저에는 그 단가가 없어 넣은 표를 맞출 수 없습니다.'), 'bad')] : []),
      items.length
        ? p(uiFill('품목 {0}개 · 합계 {1}', String(items.length), `${grouped(bill!.all)}${won}`))
        : p(uiText('모을 물량이 없습니다. 보 · 기둥 물량, 기초 · 슬래브 물량, 벽 물량, 방 면적표, 철근 일람표에서 먼저 세십시오.'), 'bad'),
      ...(bill!.open ? [p(uiFill('단가가 없거나 물량을 몰라 금액이 없는 줄이 {0}개입니다. 합계에 들지 않았습니다.', String(bill!.open)), 'bad')] : []),
      ...(items.some((x) => x.least) ? [p(uiText('「≥」는 세지 못한 것이 있는 물량입니다. 줄을 누르면 어느 물량인지 나옵니다.'), 'dim')] : []),
      ...(set.asks.steel ? [p(uiText('같은 철근을 일람표에서도 셈하고 배근도에서도 셌을 수 있습니다. 어느 것을 넣을지 고르십시오. 고르기 전에는 일람표에서 셈한 것만 넣습니다.'), cfg.steel ? 'dim' : 'bad'), twice('철근', cfg.steel, [['calc', '일람표에서 셈한 것'], ['drawn', '배근도에서 센 것'], ['both', '서로 다른 철근이라 둘 다']], (v) => this.to({ steel: v as BillCfg['steel'] }))] : []),
      ...(set.asks.board ? [p(uiText('같은 석고보드를 벽 물량에서도 세고 마감표에서도 더했을 수 있습니다. 어느 것을 넣을지 고르십시오. 고르기 전에는 벽 물량의 것만 넣습니다.'), cfg.board ? 'dim' : 'bad'), twice('벽의 석고보드', cfg.board, [['wall', '벽 물량에서 센 장수'], ['room', '마감표에서 더한 넓이'], ['both', '서로 다른 보드라 둘 다']], (v) => this.to({ board: v as BillCfg['board'] }))] : []),
      ...(set.asks.tile ? [p(uiText('같은 타일을 타일 나누기에서도 세고 마감표에서도 더했을 수 있습니다. 어느 것을 넣을지 고르십시오. 고르기 전에는 타일 나누기의 장수만 넣습니다.'), cfg.tile ? 'dim' : 'bad'), twice('타일', cfg.tile, [['count', '타일 나누기에서 센 장수'], ['room', '마감표에서 더한 넓이'], ['both', '서로 다른 타일이라 둘 다']], (v) => this.to({ tile: v as BillCfg['tile'] }))] : []),
      ...set.same.map((x) => p(uiFill('두 도면의 {0}이(가) 꼭 같습니다: {1}, {2}. 같은 층을 두 번 넣었는지 보십시오.', uiText(SOURCES[x.src]), docs[x.a]!.saveName, docs[x.b]!.saveName), 'bad')),
      ...set.lost.map((i) => p(from(i) + uiText('겹친 두께를 「슬래브가 가짐」으로 골랐는데 이 내역서에 그 슬래브가 없어, 그만큼이 빠졌습니다. 기초 · 슬래브 물량을 넣거나 보 · 기둥 물량에서 고르십시오.'), 'bad')),
      ...set.floors.map((x) => p(from(x.doc) + uiFill('같은 층의 수가 물량마다 다릅니다: {0}. 한 층의 것만 든 물량이 있는지 보십시오.', x.list.map((y) => `${uiText(SOURCES[y.src])} ${y.n}`).join(', ')), 'bad')),
      ...set.parts.filter((x) => !cfg.off.includes(x.src)).flatMap((x) => x.notes.map((n) => p(from(x.doc) + uiText(n), 'bad'))),
      ...set.olds.map((x) => p(`${from(x.doc)}${x.text}`, 'bad')),
      ...(set.olds.length ? [p(uiText('내역서는 넣은 표가 아니라 지금의 도면에서 센 값으로 셈합니다.'), 'dim')] : []),
      ...(set.was ? this.changes(set) : []),
      ...this.zoneNotes(set),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '셈한 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }
  /** 앞의 내역서와 달라진 품목들 */
  private changes(set: BillQty): HTMLElement[] {
    const list = changesOf(set.bill!, set.was!.list);
    const line = (c: (typeof list)[number]): string => {
      const what = c.was === null ? uiText('새것') : c.now === null ? uiText('없어짐') : c.was !== c.now && (!c.was || !c.now) ? uiText(LACKS.qty) : c.was === c.now ? uiText('금액만 바뀜') : Number(c.now) > Number(c.was) ? uiText('늘어남') : uiText('줄어듦');
      return `${[c.name, c.spec].filter(Boolean).join(' ')} — ${what}: ${c.was === '' ? '?' : (c.was ?? '0')} → ${c.now === '' ? '?' : (c.now ?? '0')} ${unitText(c.unit, uiText)}${c.wasAll !== c.nowAll ? ` (${grouped(c.wasAll || '0')} → ${grouped(c.nowAll || '0')})` : ''}`;
    };
    return [h('p', {}, own(uiFill('「{0}」과 견줘 달라진 품목 {1}개', set.was!.name, String(list.length)))), ...(list.length ? [h('ul', { class: 'bill-changes', translate: 'no' }, ...list.map((c) => h('li', {}, line(c))))] : [])];
  }

  /** 구역의 둘레와 나눈 것에서 알릴 것 */
  private zoneNotes(set: BillQty): HTMLElement[] {
    const { zoned, zones, docs, cfg } = set;
    if (!cfg.zones.on) return [];
    const p = (text: string, cls = ''): HTMLElement => h('p', cls ? { class: cls } : {}, own(text));
    const lost = zones.flatMap((z) => z.lost);
    const [gone, open] = [lost.filter((o) => o.why === 'gone').length, lost.filter((o) => o.why === 'open').length];
    const blank = zones.reduce((n, z) => n + z.names.filter((x) => x.nameless).length, 0);
    const spare = zones.reduce((n, z) => n + z.spare, 0);
    const bare = docs.filter((_, i) => zones[i] && !zones[i]!.names.length);
    const has = (kind: string): boolean => !!zoned?.cols.some((c) => c.kind === kind);
    const { crossed: c } = set;
    const far = zoned?.items.filter((z) => z.by[zoned.cols.findIndex((x) => x.kind === 'out')]).length ?? 0;
    return [
      ...(zoned ? [] : [p(uiText('구역의 둘레가 없어 나누지 않았습니다. 「구역마다 나누기」에서 둘레를 고르거나 찍으십시오.'), 'bad')]),
      ...(gone ? [p(uiFill('지워진 구역의 둘레 {0}개. 거기 든 물량은 「구역 밖」에 있습니다.', String(gone)), 'bad')] : []),
      ...(open ? [p(uiFill('닫히지 않은 구역의 둘레 {0}개. 거기 든 물량은 「구역 밖」에 있습니다.', String(open)), 'bad')] : []),
      ...(blank ? [p(uiFill('이름이 없는 구역 {0}개는 따로 두었습니다. 「구역마다 나누기」에서 이름을 넣으십시오.', String(blank)), 'bad')] : []),
      ...(spare ? [p(uiFill('구역을 그린 도면층에 고르지 않은 닫힌 둘레가 {0}개 더 있습니다.', String(spare)), 'bad')] : []),
      ...(set.overlaps.length ? [p(`${uiText(cfg.zones.over === 'apart' ? '구역이 겹쳤습니다. 겹친 데의 물량은 따로 두었습니다' : '구역이 겹쳤습니다. 겹친 데의 물량은 앞의 구역에 넣었습니다')}: ${set.overlaps.map((o) => `${o.a} \u00b7 ${o.b} ${fixed(o.area, 2)} m²`).join(', ')}`, 'bad')] : []),
      ...(far ? [p(uiFill('어느 구역에도 들지 않은 물량이 있는 품목이 {0}개입니다. 「구역 밖」에 있습니다.', String(far)), 'bad')] : []),
      ...(has('none') && zoned!.whole.length ? [p(`${uiText('구역으로 나누지 않은 물량')}: ${zoned!.whole.map((s) => uiText(SOURCES[s as Source])).join(', ')}`, 'bad')] : []),
      ...(zoned?.lost.length ? [p(`${uiText('놓인 자리를 몰라 구역으로 나누지 못한 물량')}: ${zoned.lost.map((s) => uiText(SOURCES[s as Source])).join(', ')}`, 'bad')] : []),
      ...(bare.length && docs.length > 1 ? [p(`${uiText('구역을 정하지 않아 나누지 않은 도면. 그 도면의 내역서에서 구역을 정하십시오')}: ${bare.map((d) => d.saveName).join(', ')}`, 'bad')] : []),
      ...(c.room + c.wall + c.line + c.area + c.spot ? [p(`${uiText('구역의 선에 걸친 것')}: ${([['room', '방'], ['wall', '벽'], ['line', '부재와 선'], ['area', '포장과 면'], ['spot', '하나씩 센 것']] as const).flatMap(([k, name]) => (c[k] ? [`${uiText(name)} ${c[k]}`] : [])).join(', ')}`, 'dim')] : []),
      ...(zoned?.items.some((z) => z.rough) ? [p(uiText('장수와 가락 수와 철근의 무게는 온 합에서 셈한 것을 구역마다의 몫으로 나눈 어림입니다. 구역마다 따로 시키면 더 들 수 있습니다.'), 'dim')] : []),
    ];
  }
  /** 구역마다의 금액: 줄을 누르면 그 구역의 것만 보인다 */
  private zoneRows(set: BillQty): HTMLElement[] {
    const { zoned, cfg } = set;
    if (!zoned) return [];
    return [h('table', { translate: 'no', class: 'bill-zones' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, uiText('구역')), h('th', { scope: 'col' }, uiText('금액') + (cfg.money ? `(${cfg.money})` : '')))),
      h('tbody', {}, ...zoned.cols.map((c, i) => h('tr', this.zone === i ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(this.zone === i), 'aria-label': uiFill('{0}의 것만 보기', c.name), onclick: () => ((this.zone = this.zone === i ? null : i), this.render()) }, c.name), ...(zoned.open[i] ? [h('small', {}, `${uiText('금액이 없는 줄')} ${zoned.open[i]}`)] : [])), h('td', {}, grouped(zoned.all[i]!))))))];
  }

  private rows(set: BillQty): void {
    const { bill, cfg, zoned } = set;
    const at = this.zone;
    const shown = at === null ? null : zoned!.cols[at]!.name;
    const cols = ['품명', '수량', '단위', '단가', '금액'];
    const line = (x: Item): HTMLElement[] => {
      const on = this.sel === x.key;
      const label = [x.name, x.spec].filter(Boolean).join(' ');
      const price = x.price && unitPrice(x.price);
      if (at !== null) {
        // 그 구역에 든 것만
        const z = set.zoneOf(x)!;
        if (z.by[at] === null) return [];
        return [
          h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(on), 'aria-label': label, onclick: () => ((this.sel = on ? '' : x.key), this.render()) }, x.name), ...(x.spec ? [h('small', {}, x.spec)] : [])), h('td', {}, (x.least ? '\u2265 ' : '') + grouped(z.qty[at]!)), h('td', {}, unitText(x.unit, uiText)), h('td', {}, price ? grouped(price) : ''), h('td', {}, z.all[at] === null ? h('span', { class: 'bad' }, uiText(LACKS[x.lack ?? 'price'])) : grouped(z.all[at]!))),
          ...(on ? [h('tr', { class: 'on' }, h('td', { colspan: String(cols.length) }, this.detail(set, x)))] : []),
        ];
      }
      return [
        h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(on), 'aria-label': label, onclick: () => ((this.sel = on ? '' : x.key), this.render()) }, x.name), ...(x.spec ? [h('small', {}, x.spec)] : [])), h('td', {}, x.qty === null ? '?' : (x.least ? '\u2265 ' : '') + grouped(x.qty)), h('td', {}, unitText(x.unit, uiText)), h('td', {}, price ? grouped(price) : ''), h('td', {}, x.all === null ? h('span', { class: 'bad' }, uiText(LACKS[x.lack ?? 'price'])) : grouped(x.all))),
        ...(on ? [h('tr', { class: 'on' }, h('td', { colspan: String(cols.length) }, this.detail(set, x)))] : []),
      ];
    };
    const total = (name: string, all: string, open: number): HTMLElement => h('tr', {}, h('td', { colspan: '4' }, h('b', {}, name), ...(open ? [h('small', {}, `${uiText('금액이 없는 줄')} ${open}`)] : [])), h('td', {}, h('b', {}, grouped(all))));
    this.body.hidden = !bill!.groups.length;
    if (at !== null) {
      this.body.replaceChildren(...this.zoneRows(set), h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, uiText(c) + (c === '금액' && cfg.money ? `(${cfg.money})` : ''))))), h('tbody', {}, ...bill!.groups.flatMap((g) => ((l) => (l.length ? [h('tr', {}, h('th', { scope: 'colgroup', colspan: String(cols.length) }, `${shown} \u00b7 ${g.name}`)), ...l] : []))(g.items.flatMap(line))), total(`${shown} ${uiText('합계')}`, zoned!.all[at]!, zoned!.open[at]!))));
      return;
    }
    this.body.replaceChildren(...this.zoneRows(set), h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, uiText(c) + (c === '금액' && cfg.money ? `(${cfg.money})` : ''))))), h('tbody', {}, ...bill!.groups.flatMap((g) => [h('tr', {}, h('th', { scope: 'colgroup', colspan: String(cols.length) }, g.name)), ...g.items.flatMap(line), total(uiText('소계'), g.all, g.open)]), total(uiText('합계'), bill!.all, bill!.open))));
  }
  private detail(set: BillQty, x: Item): HTMLElement {
    const { cfg, docs } = set;
    const put = (to: Own): void => (set.own(x, to), this.render());
    const typed = x.ids.some((id) => cfg.own[id]?.p || cfg.own[id]?.one !== undefined);
    const p: Price['p'] = x.price?.p ?? [null, null, null];
    const cost = (i: number) => (v: string | null): void => put({ p: p.map((w, k) => (k === i ? v : w)) as Price['p'], one: null, unit: x.unit });
    const from = x.unit === 't' ? 1000 : 1;
    // 이름이나 공종을 고치면 줄의 열쇠가 바뀐다: 고친 줄을 그대로 고른 채 둔다
    const move = (to: Own): void => {
      set.own(x, to);
      this.sel = set.bill!.groups.flatMap((g) => g.items).find((y) => y.ids.includes(x.ids[0]!))?.key ?? '';
      this.render();
    };
    return h('div', { class: 'rq-said' },
      ...(x.least ? [h('p', { class: 'bad' }, set.gapsOf(x))] : []),
      ...(x.had ? [h('p', { class: 'bad' }, uiFill('벽 물량에서 더 넣을 몫 {0}%가 이미 든 장수입니다. 여기에 할증을 또 넣으면 두 번 듭니다.', String(x.had)))] : []),
      ...(x.lack && x.lack !== 'price' ? [h('p', { class: 'bad' }, uiText(LACKS[x.lack]))] : []),
      h('p', {}, ...(x.sum === null ? [] : [`${uiText('물량')} ${grouped(x.sum)} ${unitText(x.unit, uiText)} `]), ...x.takes.map((t) => ((shown) => h('button', { type: 'button', 'aria-label': `${shown}, ${docs.length > 1 ? `${docs[t.doc]!.saveName} ` : ''}${uiText(SOURCES[t.src as Source])}`, onclick: () => void this.go(set, t.doc, t.src as Source, t.row) }, shown))(`${docs.length > 1 ? `${t.doc + 1}. ` : ''}${t.label} ${t.qty === null ? '?' : Math.round((t.qty / from) * 1e6) / 1e6}`))),
      ...((z) => (z ? [h('p', {}, [`${uiText('구역마다의 물량')}: ${set.zoned!.cols.flatMap((c, i) => (z.by[i] === null ? [] : [`${c.name} ${grouped(z.by[i]!)}`])).join(', ')}`, ...(z.rough ? [uiText(ROUGH)] : [])].join(' \u00b7 '))] : []))(set.zoneOf(x)),
      this.field(uiText('할증(%)'), this.money(x.waste === '0' ? null : x.waste, (v) => put({ waste: v ?? '0' }), 1000)),
      ...(cfg.split && x.price?.one == null ? COSTS.map((c, i) => this.field(uiText(c), this.money(p[i]!, cost(i)))) : [this.field(uiText('단가'), this.money(unitPrice(x.price), (v) => put({ one: v, p: [null, null, null], unit: x.unit })))]),
      ...(typed ? [h('p', {}, h('button', { type: 'button', onclick: () => this.untype(set, x) }, uiText('이 줄의 단가를 단가표의 것으로')))] : []),
      this.field(uiText('품명'), this.text(x.name, (v) => move({ name: v }))),
      this.field(uiText('규격'), this.text(x.spec, (v) => move({ spec: v }))),
      this.field(uiText('공종'), this.select([...new Set([...Object.keys(TRADES), ...cfg.trades.map((t) => t.id)])].map((id) => [id, this.tradeName(set, id), true] as const), x.trade, (v) => move({ trade: v }))),
    );
  }
  private tradeName(set: BillQty, id: string): string {
    return set.cfg.trades.find((t) => t.id === id)?.name || uiText(TRADES[id as keyof typeof TRADES] ?? id);
  }
  /** 이 줄에 넣은 단가를 지운다: 할증과 이름은 남는다 */
  private untype({ cfg }: BillQty, x: Item): void {
    this.to({ own: Object.fromEntries(Object.entries(cfg.own).map(([id, v]) => [id, x.ids.includes(id) ? { ...v, p: undefined, one: undefined, unit: undefined } : v])) });
  }

  private boxes(set: BillQty): void {
    const { cfg, app, bill } = set;
    const open = new Map([...this.forms.querySelectorAll<HTMLDetailsElement>('details[data-box]')].map((d) => [d.dataset.box!, d.open]));
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', 'data-box': String(i), ...((open.get(String(i)) ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const others = app.docs.filter((d) => d !== set.st);
    const flip = (list: readonly string[], x: string, on: boolean): string[] => (on ? [...list.filter((y) => y !== x), x] : list.filter((y) => y !== x));
    const order = [...cfg.trades, ...Object.keys(TRADES).filter((id) => !cfg.trades.some((t) => t.id === id)).map((id) => ({ id, name: '' }))];
    const shown = order.filter((t) => bill!.groups.some((g) => g.id === t.id));
    const swap = (i: number, k: number): void => {
      const next = [...order];
      const [a, b] = [next.indexOf(shown[i]!), next.indexOf(shown[i + k]!)];
      [next[a], next[b]] = [next[b]!, next[a]!];
      this.to({ trades: next });
    };
    const file = h('input', { type: 'file', accept: '.csv,.xlsx', hidden: true, 'aria-label': '앞에 저장한 내역서' }) as HTMLInputElement;
    file.addEventListener('change', () => void this.compare(set, file.files?.[0]));
    const drawing = h('input', { type: 'file', accept: '.dwg,.dxf', hidden: true, 'aria-label': '앞 판의 도면 파일' }) as HTMLInputElement;
    drawing.addEventListener('change', () => void this.openOld(set, drawing.files?.[0]));
    this.forms.replaceChildren(
      box(0, true, '넣을 물량',
        ...(Object.keys(SOURCES) as Source[]).map((src) => {
          const got = set.parts.filter((x) => x.src === src);
          const open = this.button('열기', () => void app.run(COMMANDS[src]));
          const pick = this.check(SOURCES[src], !cfg.off.includes(src), (on) => this.to({ off: flip(cfg.off, src, !on) }));
          // 앞에 모았던 것은 열어 세거나, 넣지 않는다고 고른다
          if (set.gone.some((x) => x.src === src)) pick.append(open);
          if (got.length || pick.contains(open)) return pick;
          return h('div', { class: 'rq-line dim' }, h('span', { class: 'name' }, own(uiFill('{0}: 이 도면에서 센 것이 없음', uiText(SOURCES[src])))), open);
        }),
        ...(others.length ? [h('p', { class: 'dim' }, '함께 모을 열린 도면. 여럿이면 도면마다의 칸이 생깁니다.'), ...others.map((d) => this.check(own(d.saveName), cfg.docs.includes(d.saveName), (on) => (set.set({ docs: flip(cfg.docs, d.saveName, on) }), void this.gather())))] : [h('p', { class: 'dim' }, '층마다의 도면이 따로 있으면, 함께 열면 여기서 골라 한 장으로 모읍니다.')]),
        this.check('콘크리트와 거푸집을 부위마다 나누기', cfg.parts, (on) => this.to({ parts: on }))),
      ...this.zoneBox(set, box),
      box(1, !cfg.prices.length, '단가표',
        h('p', { class: 'dim' }, '스프레드시트에서 품명 · 규격 · 단위 · 재료비 · 노무비 · 경비(또는 단가 하나) · 할증의 칸을 복사해 붙여 넣으십시오. 이름과 규격이 같은 품목에 곱합니다.'),
        this.prices,
        h('div', { class: 'rq-row' }, this.button('단가표 읽기', () => this.take()), ...(cfg.prices.length ? [this.button('단가표 지우기', () => (this.to({ prices: [] }), this.tell(uiText('단가표를 지웠습니다.'))))] : [])),
        ...(cfg.prices.length ? [h('p', {}, own(uiFill('단가 {0}줄 가운데 {1}줄이 품목과 맞지 않습니다.', String(cfg.prices.length), String(bill!.spare.length))))] : []),
        ...(bill!.spare.length ? [h('details', {}, h('summary', {}, '맞지 않은 단가'), h('ul', { translate: 'no' }, ...bill!.spare.map((x) => h('li', {}, [x.name, x.spec, x.unit].filter(Boolean).join(' \u00b7 ')))))] : []),
        ...(bill!.twice.length ? [h('p', { class: 'bad' }, own(`${uiText('단가표에 값이 다른 줄이 둘이라 쓰지 않은 품목')}: ${bill!.twice.join(', ')}`))] : [])),
      box(2, false, '금액',
        this.field('단가 나누기', this.select([['one', '하나로'], ['split', '재료비 · 노무비 · 경비로 나눔']], cfg.split ? 'split' : 'one', (v) => this.to({ split: v === 'split' }))),
        this.field('돈의 단위', this.text(cfg.money, (v) => this.to({ money: v.slice(0, 12) }))),
        this.field('금액의 끝수', this.select(STEPS.map((s) => [s, s, true] as const), cfg.step, (v) => this.to({ step: v }))),
        this.field('끝맺는 법', this.select(Object.entries(TAILS), cfg.tail, (v) => this.to({ tail: v as BillCfg['tail'] }))),
        this.field('수량의 소수 자리', this.select(['0', '1', '2', '3'].map((s) => [s, s, true] as const), String(cfg.places), (v) => this.to({ places: Number(v) })))),
      box(3, false, '공종의 이름과 차례', ...shown.map((t, i) => ((name) => h('div', { class: 'rq-line bill-trade' }, ((e) => (e.setAttribute('aria-label', uiFill('공종 {0}의 이름', String(i + 1))), e))(this.text(name, (v) => this.to({ trades: order.map((x) => (x.id === t.id ? { ...x, name: v } : x)) }))), h('button', { type: 'button', class: 'btn', translate: 'no', disabled: i === 0, 'aria-label': uiFill('{0} 앞으로', name), onclick: () => swap(i, -1) }, '\u2191'), h('button', { type: 'button', class: 'btn', translate: 'no', disabled: i === shown.length - 1, 'aria-label': uiFill('{0} 뒤로', name), onclick: () => swap(i, 1) }, '\u2193')))(this.tradeName(set, t.id)))),
      box(6, false, '앞 판의 도면과 견주기',
        h('p', { class: 'dim' }, '앞 판의 도면을 고르면 두 도면을 한 설정으로 다시 세어, 늘어난 것과 줄어든 것과 금액을 놓인 자리마다 보입니다.'),
        ...(others.length ? [this.field('앞 판의 도면', this.select([['', '고르십시오'], ...others.map((d, i): [string, string, boolean] => [String(i + 1), d.saveName, true])], '', (v) => void (v && others[Number(v) - 1] && openDiff(app, set, others[Number(v) - 1]!))))] : []),
        h('div', { class: 'rq-row' }, this.button('앞 판의 파일 열기', () => drawing.click())), drawing),
      box(4, false, '앞의 내역서와 견주기', h('p', { class: 'dim' }, '여기서 저장한 CSV나 엑셀 파일을 고르면 는 것 · 준 것 · 새것 · 없어진 것을 보입니다.'), h('div', { class: 'rq-row' }, this.button('파일 고르기', () => file.click()), ...(set.was ? [this.button('견주기 그만', () => ((set.was = null), this.render()))] : [])), file),
    );
  }

  /** 구역의 둘레와 나누는 법 */
  private zoneBox(set: BillQty, box: (i: number, on: boolean, title: string, ...kids: HTMLElement[]) => HTMLElement): HTMLElement[] {
    const { zones: z } = set.cfg;
    const put = (to: Partial<ZoneCfg>): void => this.to({ zones: { ...z, ...to } });
    const drop = (i: number): void => put({ list: z.list.filter((_, k) => k !== i) });
    const swap = (i: number, k: number): void => put({ list: z.list.map((x, j) => (j === i ? z.list[i + k]! : j === i + k ? z.list[i]! : x)) });
    const why = (d: ZoneDef): string => ((o) => (o?.why === 'gone' ? uiText('둘레가 지워짐') : o?.why === 'open' ? uiText('둘레가 닫히지 않음') : ''))(set.zones[0]?.lost.find((o) => o.def === d));
    const layers = z.on ? zoneLayers(set.st).map((l) => ({ ...l, more: l.handles.filter((x) => !z.list.some((d) => d.h === x)) })).filter((l) => l.more.length) : [];
    return [box(5, z.on, '구역마다 나누기',
      this.check('구역마다 나누기', z.on, (on) => put({ on })),
      ...(z.on ? [
        h('p', { class: 'dim' }, '동이나 세대나 공구를 두른 닫힌 폴리선을 고르거나 점으로 찍으십시오. 이름이 같은 둘레는 한 구역이고, 그 안에 통째로 든 같은 이름의 둘레는 구멍입니다.'),
        h('div', { class: 'rq-row' }, this.button('둘레 고르기', () => void this.app.run('BILLQTY', 'PICK')), this.button('점으로 찍기', () => void this.app.run('BILLQTY', 'ZONE'))),
        ...(layers.length ? [this.field('도면층의 둘레 모두 넣기', this.select([['', '고르십시오'], ...layers.map((l): [string, string, boolean] => [l.layer, `${set.st.doc.layers.get(l.layer.toUpperCase())?.name ?? l.layer} (${l.more.length})`, true])], '', (v) => void (v && this.zoneIn(set, layers.find((l) => l.layer === v)!.more))))] : []),
        ...z.list.map((d, i) => ((name) => h('div', {}, h('div', { class: 'rq-line bill-trade' },
          own(`${i + 1}.`),
          ((e) => (e.setAttribute('aria-label', uiFill('구역 {0}의 이름', String(i + 1))), e))(this.text(d.name, (v) => put({ list: z.list.map((x, k) => (k === i ? { ...x, name: v.slice(0, 40) } : x)) }))),
          h('button', { type: 'button', class: 'btn', translate: 'no', disabled: i === 0, 'aria-label': uiFill('{0} 앞으로', name), onclick: () => swap(i, -1) }, '\u2191'),
          h('button', { type: 'button', class: 'btn', translate: 'no', disabled: i === z.list.length - 1, 'aria-label': uiFill('{0} 뒤로', name), onclick: () => swap(i, 1) }, '\u2193'),
          h('button', { type: 'button', class: 'off', title: uiText('빼기'), 'aria-label': uiFill('{0} 빼기', name), translate: 'no', html: icon('close2'), onclick: () => drop(i) })),
          ...(why(d) ? [h('p', { class: 'bad' }, own(why(d)))] : [])))(d.name || uiFill('구역 {0}', String(i + 1)))),
        this.field('선에 걸친 방', this.select([['whole', '가장 많이 든 구역에 통째로'], ['cut', '구역의 선에서 자름']], z.room, (v) => put({ room: v as ZoneCfg['room'] }))),
        this.field('선에 걸친 벽과 부재', this.select([['cut', '구역의 선에서 자름'], ['mid', '가운데가 든 구역에 통째로']], z.line, (v) => put({ line: v as ZoneCfg['line'] }))),
        this.field('구역이 겹친 데', this.select([['apart', '따로 둠'], ['first', '앞의 구역에 넣음']], z.over, (v) => put({ over: v as ZoneCfg['over'] }))),
        this.field('구역 밖의 것', this.select([['apart', '따로 둠'], ['share', '구역마다의 물량의 몫으로 나눔']], z.rest, (v) => put({ rest: v as ZoneCfg['rest'] }))),
      ] : []))];
  }
  /** 고른 객체들을 구역으로 */
  async zoneIn(set: BillQty, list: readonly string[]): Promise<void> {
    await set.app.ensureScene(set.st, MODEL_SPACE);
    if (!set.app.docs.includes(set.st)) return;
    const { add, open } = zonesFrom(set.app, set.st, list, set.cfg.zones.list);
    await this.zoneAdd(set, add, open);
  }
  async zoneAdd(set: BillQty, add: readonly ZoneDef[], open: number): Promise<void> {
    const { zones } = set.cfg;
    if (add.length) set.set({ zones: { ...zones, on: true, list: [...zones.list, ...add] } });
    if (this.set !== set) await this.show(set);
    else if (set.late) await this.gather();
    else this.render();
    const blank = add.filter((d) => !d.name).length;
    this.tell([...(add.length ? [uiFill('구역의 둘레 {0}개를 넣었습니다.', String(add.length))] : []), ...(blank ? [uiFill('이름을 도면에서 하나로 정하지 못한 것 {0}개는 이름을 넣으십시오.', String(blank))] : []), ...(open ? [uiFill('닫힌 둘레가 아니어서 넣지 않은 것 {0}개.', String(open))] : []), ...(add.length || open ? [] : [uiText('새로 넣을 둘레가 없습니다.')])].join(' '), !add.length);
  }

  // --- 그림 -----------------------------------------------------------------------

  /** 구역의 둘레와 이름과 무늬. 구역마다 빗금의 기운 쪽과 사이가 달라 색을 가리지 못해도 갈린다 */
  private paint({ g, W, dark, area }: QuickPaint): void {
    const { set, app } = this;
    if (!set?.zones.length || app.active !== set.st || set.st.space !== MODEL_SPACE || set.st.blockEdit) return;
    const { names } = set.zones[0]!;
    const only = this.zone !== null && set.zoned?.cols[this.zone]?.kind === 'zone' ? this.zone : null;
    const halo = dark ? 'rgba(0,0,0,.75)' : 'rgba(255,255,255,.85)';
    g.save();
    [g.lineJoin, g.textAlign, g.textBaseline] = ['round', 'center', 'middle'];
    names.forEach(({ name, outlines }, i) => {
      const color = ZONES[i % ZONES.length]![dark ? 0 : 1];
      const dim = only !== null && only !== i;
      const zones = set.zones[0]!.zones.filter((z) => z.of === i).map((z) => z.loops.map((l) => l.map((p) => W(p.x, p.y))));
      const pts = zones.flat(2);
      if (!pts.length) return;
      const [x0, y0, x1, y1] = [pts.reduce((m, p) => Math.min(m, p.x), Infinity), pts.reduce((m, p) => Math.min(m, p.y), Infinity), pts.reduce((m, p) => Math.max(m, p.x), -Infinity), pts.reduce((m, p) => Math.max(m, p.y), -Infinity)].map((v, j) => (j < 2 ? Math.max(v, j ? area.y0 : area.x0) : Math.min(v, j === 3 ? area.y1 : area.x1))) as [number, number, number, number];
      if (!(x1 > x0 && y1 > y0)) return;
      for (const loops of zones) {
        g.save();
        g.beginPath();
        for (const l of loops) {
          l.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
          g.closePath();
        }
        [g.strokeStyle, g.globalAlpha, g.lineWidth] = [color, dim ? 0.3 : 1, only === i ? 4 : 2.5];
        g.setLineDash([]);
        g.stroke();
        g.clip('evenodd');
        // 빗금: 구역마다 기운 쪽과 사이와 점선이 다르다
        const { a, gap, dash } = HATCHES[i % HATCHES.length]!;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => y! * c - x! * s);
        const along = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => x! * c + y! * s);
        const [lo, hi] = [(l: number[]): number => l.reduce((m, v) => Math.min(m, v)), (l: number[]): number => l.reduce((m, v) => Math.max(m, v))];
        const [v0, v1, u0, u1] = [lo(corners), hi(corners), lo(along), hi(along)];
        g.beginPath();
        for (let v = Math.ceil(v0 / gap) * gap; v <= v1; v += gap) (g.moveTo(u0 * c - v * s, u0 * s + v * c), g.lineTo(u1 * c - v * s, u1 * s + v * c));
        [g.lineWidth, g.globalAlpha] = [1, dim ? 0.12 : 0.45];
        g.setLineDash(dash);
        g.stroke();
        g.restore();
      }
      // 이름은 가장 큰 둘레의 안쪽에
      const big = outlines.flatMap((o) => o.rings.slice(0, 1)).map((r) => r.map((p) => W(p.x, p.y))).reduce((m, r) => (spread(r) > spread(m) ? r : m));
      g.font = canvasUiFont(14);
      const at = headOf(big, 14 * 0.6 * Math.max(2, name.length) + 12);
      [g.strokeStyle, g.lineWidth, g.fillStyle, g.globalAlpha] = [halo, 4, color, dim ? 0.4 : 1];
      g.strokeText(name, at.x, at.y);
      g.fillText(name, at.x, at.y);
    });
    g.restore();
  }

  /** 붙여 넣은 단가표를 읽어 앞의 것을 바꾼다 */
  private take(): void {
    const { list, bad, vague, unused } = readPrices(rowsOf(this.prices.value));
    const why = vague ? ` ${uiText('85.000 같은 수는 점이 소수점인지 알 수 없습니다. 85,000이나 85.00으로 적으십시오.')}` : '';
    if (!list.length) return this.tell(uiText('단가를 읽지 못했습니다. 품명과 단가의 칸이 있는지 보십시오.') + why, true);
    this.prices.value = '';
    this.to({ prices: list });
    this.tell(uiFill('단가 {0}줄을 읽었습니다.', String(list.length)) + (bad.length ? ` ${uiText('읽지 못한 줄')} ${bad.length}: ${bad.join(' / ')}${why ? `.${why}` : ''}` : '') + (unused.length ? ` ${uiText('쓰지 않은 칸')}: ${unused.join(', ')}` : ''), bad.length > 0);
  }
  /** 앞 판의 파일을 이 앱에 열고, 지금 도면으로 돌아와 견준다 */
  private async openOld(set: BillQty, file: File | undefined): Promise<void> {
    if (!file) return;
    const { app } = this;
    let st: DocState | null = null;
    try {
      st = await app.openFile(file.name, await file.arrayBuffer());
    } catch (e) {
      app.reportOpenError(file.name, unread(e, file.size).info);
    }
    if (!app.docs.includes(set.st)) return;
    if (app.active !== set.st) app.activate(set.st);
    if (st && st !== set.st) await openDiff(app, set, st);
  }
  private async compare(set: BillQty, file: File | undefined): Promise<void> {
    if (!file) return;
    const rows = /\.xlsx$/i.test(file.name) ? await readXlsx(file) : rowsOf(await file.text());
    if (this.set !== set) return;
    const list = rows && oldOf(rows);
    if (!list) return this.tell(uiText('이 파일에서 내역서의 품명 · 규격 · 단위 · 수량 · 금액을 찾지 못했습니다. 저장할 때와 같은 화면 언어로 여십시오.'), true);
    set.was = { name: file.name, list };
    this.result.hidden = true;
    this.render();
  }
  private save(set: BillQty, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    set.count();
    if (kind === 'csv') return download(new Blob([toCsv(set.csv(uiText))], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_내역서.csv', stem));
    const book = set.book(uiText);
    if (book.length) return void writeBook(book).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_내역서.xlsx', stem)));
    const cells = set.cells(uiText);
    void writeXlsx(cells, cells[0]!.map((_, i) => (i === 1 ? 26 : i < 3 ? 18 : i === cells[0]!.length - 1 ? 40 : 13)), uiText('물량 내역서')).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_내역서.xlsx', stem)));
  }

  /** 그 물량이 온 도면의 자리로. 다른 도면이면 그 도면으로 옮긴다 */
  private async go(set: BillQty, doc: number, src: Source, row: string): Promise<void> {
    const { app } = this;
    const st = set.docs[doc];
    const spot = set.parts.find((x) => x.doc === doc && x.src === src)?.spot(row);
    if (!st || !spot || app.busyCommand || !app.docs.includes(st)) return;
    if (app.active !== st) app.activate(st);
    if (st.space !== MODEL_SPACE) await app.setSpace(MODEL_SPACE);
    if (app.active !== st) return;
    const handles = [...new Set(spot.handles)].filter((x) => st.doc.entityIndex.has(x));
    if (handles.length) app.setSelection(handles, 'replace');
    const b = spot.pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    const r = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.1 || 1;
    if (spot.pts.length) showFree(app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }
}
const spread = (r: readonly Vec2[]): number => Math.abs(r.reduce((n, p, i) => ((q) => n + p.x * q.y - q.x * p.y)(r[(i + 1) % r.length]!), 0));
/** 둘레 안의 글자리: 위에서 내려오며 글이 들 만큼 넓어지는 첫 높이의 가장 넓은 데. 방의 이름은 가운데에 있으므로 비킨다. 그런 데가 없으면 가장 넓은 높이 */
function headOf(r: readonly Vec2[], wide: number): Vec2 {
  const [y0, y1] = [r.reduce((m, p) => Math.min(m, p.y), Infinity), r.reduce((m, p) => Math.max(m, p.y), -Infinity)];
  let best = { x: r[0]!.x, y: y0, w: -1 };
  for (let i = 0; i < 12 && best.w < wide; i++) {
    const y = y0 + Math.min(16 + i * 12, ((i + 1) / 13) * (y1 - y0)) + 0.01;
    const xs = r.flatMap((a, k) => ((b) => (a.y > y !== b.y > y ? [a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)] : []))(r[(k + 1) % r.length]!)).sort((a, b) => a - b);
    for (let k = 1; k < xs.length; k += 2) if (xs[k]! - xs[k - 1]! > best.w + 1) best = { x: (xs[k]! + xs[k - 1]!) / 2, y, w: xs[k]! - xs[k - 1]! };
  }
  return best;
}
const ZONES: readonly (readonly [string, string])[] = [['#5aaaff', '#1959c8'], ['#ff9f43', '#a34700'], ['#57d68d', '#11703a'], ['#c9b6ff', '#5b3fb0'], ['#ffd166', '#7a5a00'], ['#ff9ad1', '#a3206c'], ['#57d6e8', '#00687a'], ['#b7c4d6', '#44566c']];
/** 빗금의 기운 쪽(rad) · 사이 · 점선 */
const HATCHES: readonly { a: number; gap: number; dash: number[] }[] = [{ a: Math.PI / 4, gap: 14, dash: [] }, { a: -Math.PI / 4, gap: 14, dash: [] }, { a: 0, gap: 12, dash: [] }, { a: Math.PI / 2, gap: 12, dash: [] }, { a: Math.PI / 4, gap: 20, dash: [8, 6] }, { a: -Math.PI / 4, gap: 20, dash: [8, 6] }, { a: 0, gap: 18, dash: [3, 5] }, { a: Math.PI / 2, gap: 18, dash: [3, 5] }];
const HOW = [
  '물량은 여기서 다시 셈하지 않습니다. 보 · 기둥 물량, 기초 · 슬래브 물량, 벽 물량, 마감재마다 더하기, 철근 일람표가 지금의 도면에서 센 줄을 그대로 더합니다.',
  '수량은 물량의 합에 할증을 더해 고른 자릿수로 한 번 반올림한 것이고, 금액은 그 수량에 단가를 곱해 고른 끝수로 끝맺은 것입니다. 소계와 합계는 끝맺은 금액을 더한 것입니다.',
  '보와 슬래브가 겹친 콘크리트는 두 물량이 이미 한쪽으로 나눴습니다. 어느 쪽이 갖는지는 보 · 기둥 물량에서 고릅니다.',
  '같은 층의 수는 보 · 기둥 물량, 슬래브, 벽 물량, 철근 일람표에서 곱합니다. 방의 마감과 배관 · 배선은 그린 한 층의 것입니다.',
  '단가와 할증은 넣은 것만 씁니다. 규격까지 같은 단가가 없으면 규격을 비운 단가를 쓰고, kg의 물량에 t의 단가를 넣으면 t로 바꿔 곱합니다. 단가표는 이 브라우저에 남습니다.',
  '구역마다 나누면 벽 \u00b7 보 \u00b7 기둥 \u00b7 기초 \u00b7 슬래브 \u00b7 지붕 \u00b7 방의 마감 \u00b7 타일 \u00b7 천장 \u00b7 바르는 것 \u00b7 철골 \u00b7 포장 \u00b7 전기 기구 \u00b7 배관의 물량을 놓인 자리로 나눕니다. 벽과 부재와 면은 구역의 선에서 자르고, 방은 가장 많이 든 구역에 넣고, 하나씩 세는 것은 한 구역에만 넣습니다. 고를 수 있습니다.',
  '배근도에서 센 철근과 지반의 물량은 구역으로 나누지 않고 따로 둡니다. 보와 기초와 슬래브의 철근은 길이와 넓이의 몫으로 나눈 어림입니다.',
  '나눈 물량과 수량과 금액은 더하면 나누기 전과 꼭 같습니다. 끝맺으며 남은 끝수는 몫이 큰 구역부터 하나씩 더합니다.',
  '버림콘크리트와 잡석은 구조체의 콘크리트와 다른 품목입니다. 간접비 · 이윤 · 부가가치세는 셈하지 않습니다.',
];
