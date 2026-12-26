/**
 * 기호 세기의 판과 화면의 그림(SYMBOLCOUNT — 808차). 셈은 symbolcount.ts와 edit/symbol. 판의 꼴은 배관 · 배선 수량(runqty-ui.ts)과 같다
 *  - 센 것마다 도면 위에 번호를 단다. 표의 줄을 누르면 그 줄의 것만 굵게 빛나고, 번호를 누르면 그리로 간다
 *  - 비슷하지만 다른 것은 까닭이 같은 것끼리 따로 보이고, 세기로 할 수 있다. 도면은 「표 넣기」와 「블록으로 바꾸기」를 누를 때만 바뀐다
 */
import { MODEL_SPACE } from '../core/model';
import type { Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { type ExtractResult, toCsv } from '../edit/extract';
import type { FindOpt, Hit, Why } from '../edit/symbol/find';
import { topsOf } from '../edit/symbol/ink';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { gather } from './batchrun';
import { DRAWING_ACCEPT, pickFiles } from './drawingfiles';
import { sheetWord } from './drawntext';
import { EngineClient } from './engine';
import { baseName, download } from './export';
import { errText } from './filetext';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { RUN_STYLE } from './runqty-ui';
import { middleTextHeight, placeTable } from './sheettable';
import type { BlockFit, Left } from './symbolblock';
import { type Row, type Seen, type SymbolCount, blockNames, groupsOf, lettered, symbolsOf } from './symbolcount';
import { type SymbolFile, SymbolSet } from './symbolset';
import { closeOnBack, h } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
/** 한 번에 보이는 번호 단추의 수. 나머지는 「모두 보기」로 */
const PAGE = 12;
/** 도면의 조각이 이보다 많으면 고칠 때마다 다시 찾지 않고 묻는다 */
const LIVE = 20_000;
const WHY: Record<Why, string> = { text: '글이 없음', more: '선이나 채운 자리가 더 있음', part: '일부가 없거나 끊김', run: '지나가는 선이 이룬 모양일 수 있음', size: '크기가 다름', flip: '뒤집힘', layer: '도면층이 다름', look: '색이나 선종류가 다름' };
const OPTS: Record<keyof FindOpt, string> = { flip: '뒤집은 것도 세기', scale: '크기가 다른 것도 세기', layer: '도면층이 같은 것만', look: '색과 선종류가 같은 것만' };
const LEFT: Record<Left, string> = { block: '이미 블록인 것 {0}개', wire: '배선이나 벽이 기호의 선을 겸한 것 {0}개', locked: '잠긴 도면층의 것 {0}개', dim: '치수가 이어진 것 {0}개', mtext: '여러 줄 문자라 속성이 되지 않는 것 {0}개', other: '모습이 조금 달라질 것 {0}개' };

const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const whyText = (g: { why: Why[]; said: string }): string => g.why.map((w) => (w === 'text' && g.said ? uiFill('글이 다름: {0}', g.said) : uiText(WHY[w]))).join(' · ');

const panels = new WeakMap<App, SymbolPanel>();
const sets = new WeakMap<SymbolCount, SymbolSet>();
let engine: EngineClient | null = null;
function manyOf(base: SymbolCount): SymbolSet {
  let s = sets.get(base);
  if (!s) sets.set(base, (s = new SymbolSet(base, () => (engine ??= new EngineClient(new URL('fonts/noto-sans-kr/', document.baseURI).href)))));
  return s;
}

/** SYMBOLCOUNT: arg는 판의 단추가 준다 — PICK 기호 두르기, ZONE 구역 두르기, T 표 넣기, S 넣은 표 맞추기, MANY 여러 도면을 모은 표 넣기, B 이름표 블록으로 바꾸기 */
export async function symbolCount(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new SymbolPanel(app);
  panels.set(app, panel);
  const [what, id = ''] = (arg?.trim() ?? '').split(/\s+/) as [string, string?];
  const act = what.toUpperCase();
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && act !== 'T' && act !== 'S' && act !== 'MANY') await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  const live = (): boolean => app.active === st && !ctx.signal?.aborted;
  if (!live()) return;
  const set = symbolsOf(app, st);
  if (!act) return panel.show(set);
  // 도면에서 고르거나 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(true);
  try {
    if (act === 'T') await panel.table(ctx, set);
    else if (act === 'S') await panel.refit(ctx, set);
    else if (act === 'MANY') await panel.many(ctx, set);
    else if (act === 'B') await panel.block(ctx, set, id);
    else if (act === 'ZONE') {
      const a = await ctx.getPoint('구역의 첫 번째 구석 지정:');
      if (!('point' in a)) return;
      const p = a.point;
      const b = await ctx.getPoint('반대 구석 지정:', { base: p, rubber: (q) => [{ pts: [p.x, p.y, q.x, p.y, q.x, q.y, p.x, q.y], closed: true, dashed: true }] });
      if ('point' in b && live()) panel.zoned(set, [Math.min(p.x, b.point.x), Math.min(p.y, b.point.y), Math.max(p.x, b.point.x), Math.max(p.y, b.point.y)]);
    } else if (act === 'PICK') {
      const list = st.selection.size ? [...st.selection] : await ctx.getSelection('기호 하나를 이루는 객체 선택:');
      if (list.length && live()) await panel.picked(set, list);
    }
  } finally {
    panel.asking(false);
  }
}

class SymbolPanel {
  private el: HTMLElement | null = null;
  private set: SymbolCount | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly bar = h('progress', { max: '1', value: '0', 'aria-label': '진행' }) as HTMLProgressElement;
  private readonly said = h('div', { class: 'rq-said' });
  /** 비슷하지만 다른 것과 셈한 법. 작은 화면에서도 수가 먼저 보이게 표의 아래에 둔다 */
  private readonly more = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '개수' });
  private readonly acts = h('div', { class: 'rq-acts' });
  /** 고른 줄과, 보고 있는 것 */
  private sel = '';
  private at: Hit | null = null;
  private all = false;
  /** 넣은 표가 지금과 다른지 */
  private old = false;
  /** 기호마다 새 블록 대신 바꿀 있는 블록 */
  private readonly into = new Map<string, BlockFit>();
  /** 새 블록에서 글을 속성으로 할 기호(810차) */
  private readonly letters = new Set<string>();
  /** 판에 보인 줄들: 그림이 화면을 그릴 때마다 다시 세지 않는다 */
  private lines: readonly Row[] = [];

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '기호 세기' }, h('div', { class: 'rq-head' }, h('h2', {}, '기호 세기'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.more, this.forms), this.acts);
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

  show(set: SymbolCount): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.sel, this.at, this.all, this.old] = ['', null, false, false];
    this.set = set;
    set.onStep = () => (this.bar.value = set.busy ?? 0);
    manyOf(set).onChange = () => this.set === set && this.render();
    this.el.hidden = false;
    this.result.hidden = true;
    this.app.view.overlay.symbols = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
    void this.count(set);
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set?.stop();
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.symbols = null;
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
  /** 찾고 다시 그린다. 그 사이 다른 도면으로 갔거나 멈췄으면 거짓 */
  private async count(set: SymbolCount): Promise<boolean> {
    await set.rooms();
    if (this.set !== set) return false;
    const going = set.run();
    this.render();
    const done = await going;
    if (this.set !== set) return false;
    // 멈춘 것은 새로 시작한 찾기가 그린다
    if (done || set.busy === null) this.render();
    return done;
  }

  // --- 명령에서 부르는 것 ---------------------------------------------------------------

  async picked(set: SymbolCount, list: string[]): Promise<void> {
    let n = set.all.length + 1;
    while (set.all.some((k) => k.name === uiFill('기호 {0}', String(n)))) n++;
    const made = await set.add(list, uiFill('기호 {0}', String(n)));
    this.show(set);
    if (!made) return this.tell(uiText('선 · 호 · 동그라미 · 채운 자리가 든 객체를 고르십시오. 글만 찾으려면 FIND를 쓰십시오.'), true);
    this.app.clearSelection();
    if (!(await this.count(set))) return;
    const seen = set.seen.find((s) => s.kept.id === made.kept.id);
    if (!seen) return;
    this.sel = `${made.kept.id}\n\n`;
    this.render();
    this.tell([...(made.had ? [uiFill('간직한 기호 {0}과(와) 같은 모양입니다.', made.kept.name)] : []), uiFill('같은 기호 {0}개를 찾았습니다.', String(seen.hits.length)), ...(seen.near.length ? [uiFill('비슷하지만 다른 것 {0}개는 세지 않고 따로 적었습니다.', String(seen.near.length))] : []), ...(made.long ? [uiFill('고른 것 가운데 기호보다 훨씬 긴 선 {0}개는 배선으로 보고 뺐습니다.', String(made.long))] : [])].join(' '));
  }
  zoned(set: SymbolCount, rect: SymbolCount['own']['zones'][number]['rect']): void {
    const { zones } = set.own;
    let n = zones.length + 1;
    while (zones.some((z) => z.name === uiFill('구역 {0}', String(n)))) n++;
    set.set({ zones: [...zones, { name: uiFill('구역 {0}', String(n)), rect }], room: true });
    this.show(set);
    this.tell(uiText('구역을 넣었습니다. 금에 걸친 기호는 더 많이 든 쪽에서 셉니다.'));
  }
  async table(ctx: CommandContext, set: SymbolCount): Promise<void> {
    if (!set.seen.length) return ctx.print('셀 기호가 없습니다. 먼저 기호 하나를 두르십시오.', 'err');
    if ((await set.insertTable(ctx)) && this.set === set) {
      this.old = false;
      this.render();
      this.tell(uiText('표를 넣었습니다. 도면을 고친 뒤 「넣은 표 맞추기」를 누르면 지금 값으로 바꿉니다.'));
    }
  }
  async refit(ctx: CommandContext, set: SymbolCount): Promise<void> {
    const done = await set.refit(ctx);
    if (this.set !== set) return;
    this.old = false;
    this.render();
    this.tell(uiText(done ? '넣은 표를 지금 값에 맞췄습니다.' : '바꿀 것이 없습니다.'));
  }
  async block(ctx: CommandContext, set: SymbolCount, id: string): Promise<void> {
    if (set.late && !(await this.count(set))) return;
    const seen = set.seen.find((s) => s.kept.id === id);
    if (!seen) return;
    const { toBlocks } = await import('./symbolblock');
    const into = this.into.get(id);
    const got = await toBlocks(set, seen, ctx, into, !into && this.letters.has(id));
    if (!got || this.set !== set) return;
    const left = Object.entries(got.left).map(([k, n]) => uiFill(LEFT[k as Left], String(n)));
    await this.count(set);
    this.tell([got.done ? uiFill(into ? '{0}개를 블록 {1}(으)로 바꿨습니다.' : '블록 {1}을(를) 만들어 {0}개를 바꿨습니다.', String(got.done), got.name) : uiText('블록으로 바꾼 것이 없습니다.'), ...(left.length ? [`${uiText('그대로 둔 것')}: ${left.join(', ')}`] : [])].join(' '), !got.done);
  }
  async many(ctx: CommandContext, set: SymbolCount): Promise<void> {
    const many = manyOf(set);
    await many.run();
    const { app, st } = set;
    const word = await sheetWord(app, (w) => void (w('여러 도면의 기호 수량'), many.sheet(w)));
    const h0 = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (set.mm ? 250 / set.mm : 2.5);
    const done = await placeTable(app, st, ctx, 'SYMBOLCOUNT', h0, async () => ((s) => (app.active === st && !ctx.signal?.aborted && s.length > 1 ? [s[0]!.map((_, i) => (i ? '' : word('여러 도면의 기호 수량'))), ...s] : null))(many.sheet(word)));
    if (!done) return;
    set.settle();
    if (this.set !== set) return;
    this.render();
    this.tell(uiText('모은 표를 넣었습니다. 다른 도면을 고치면 다시 세어 새로 넣으십시오.'));
  }

  // --- 칸 -------------------------------------------------------------------------

  private button(label: string, onclick: () => void, main = false): HTMLButtonElement {
    return h('button', { type: 'button', class: main ? 'btn primary' : 'btn', onclick }, label) as HTMLButtonElement;
  }
  private check(label: string, on: boolean, change: (on: boolean) => void, keep = false): HTMLElement {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = on;
    i.addEventListener('change', () => change(i.checked));
    return h('label', {}, i, h('span', keep ? { translate: 'no' } : {}, label));
  }
  private run(arg: string): void {
    void this.app.run('SYMBOLCOUNT', arg);
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    const at = document.activeElement;
    const nameOf = (x: Element): string | null => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    const rows = (this.lines = set.rows());
    this.notes(set);
    this.rows(set, rows);
    this.boxes(set);
    const none = !rows.length || set.busy !== null;
    const pick = this.button('기호 두르기', () => this.run('PICK'), !rows.length);
    const put = this.button(this.old ? '넣은 표 맞추기' : '표 넣기', () => this.run(this.old ? 'S' : 'T'), !!rows.length);
    const csv = this.button('CSV로 저장', () => this.save(set.csv(uiText), uiFill('{0}_기호수량', baseName(set.st.saveName)), 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set.csv(uiText), uiFill('{0}_기호수량', baseName(set.st.saveName)), 'xlsx'));
    put.hidden = this.app.viewOnly;
    put.disabled = csv.disabled = xlsx.disabled = none;
    this.acts.replaceChildren(pick, put, csv, xlsx);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
    if (set.busy === null)
      void set.tableLate().then((late) => {
        if (this.set !== set || late === this.old) return;
        this.old = late;
        this.render();
      });
  }

  private notes(set: SymbolCount): void {
    const p = (text: string, cls = '', ...more: (Node | string)[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const out: HTMLElement[] = [];
    if (set.busy !== null) out.push(h('p', {}, this.bar, ' ', this.button('멈추기', () => (set.stop(), this.render()))));
    else if (set.late || set.halted) out.push(p(uiText('도면이 바뀌었거나 찾기를 멈췄습니다.'), 'bad', ' ', this.button('다시 세기', () => void this.count(set))));
    if (!set.used().length) out.push(h('p', {}, '블록이 아니라 선과 동그라미로 그린 기호를 셉니다. 기호 하나를 이루는 객체를 두르면 같은 모양을 모두 찾습니다.'));
    if (set.guessedWalls.length && set.seen.length) out.push(p(uiFill('방은 벽을 읽어 짐작했습니다(벽으로 본 도면층: {0}). 다르면 방 면적표에서 방을 누르거나 구역을 두르십시오.', set.guessedWalls.join(', ')), 'dim'));
    if (!set.mm && set.seen.length) out.push(p(uiText('도면에 단위가 없어 그린 크기 그대로 견줍니다. 다른 도면에서 가져온 기호는 mm로 봅니다.'), 'dim'));
    this.said.hidden = !out.length && !!this.result.hidden;
    this.said.replaceChildren(...out.splice(0), this.result);
    for (const s of set.seen) {
      const name = set.seen.length > 1 ? `${s.kept.name}: ` : '';
      const extra = s.hits.filter((x) => x.why.length);
      if (s.twins) out.push(p(name + uiFill('겹쳐 그린 같은 기호 {0}개는 한 번만 셌습니다.', String(s.twins)), 'dim'));
      if (s.legend) out.push(p(name + uiFill('범례의 보기 {0}개는 세지 않았습니다.', String(s.legend)), 'dim', ...((l) => (l && l !== s.kept.name && !set.all.some((k) => k.name === l) ? [' ', h('button', { type: 'button', translate: 'no', onclick: () => (set.rename(s.kept.id, l), this.render()) }, uiFill('이름 바꾸기: {0}', l))] : []))(set.legendName(s.kept.id))));
      if (extra.length) out.push(p(name + uiFill('비슷하지만 세기로 한 것 {0}개가 들어 있습니다.', String(extra.length)), 'dim', ' ', this.button('되돌리기', () => (set.decide(s.kept.id, extra, false), this.render()))));
      if (s.out.length) out.push(p(name + uiFill('빼기로 한 것 {0}개', String(s.out.length)), 'dim', ' ', this.button('되돌리기', () => (set.decide(s.kept.id, s.out, true), this.render()))));
      for (const g of groupsOf(s.near)) {
        const shown = g.hits.slice(0, this.all ? Infinity : PAGE);
        const label = whyText(g);
        out.push(p(`${name}${uiFill('비슷하지만 다른 것 {0}개', String(g.hits.length))} — ${label}`, 'bad', ' ', ...shown.map((x, i) => h('button', { type: 'button', translate: 'no', 'aria-pressed': String(this.at === x), 'aria-label': `${name}${label} ${i + 1}`, onclick: () => this.go(set, s, x) }, String(i + 1))), ...(shown.length < g.hits.length ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []), h('button', { type: 'button', 'aria-label': `${name}${label}: ${uiText('이것도 세기')}`, translate: 'no', onclick: () => (set.decide(s.kept.id, g.hits, true), this.render()) }, uiText('이것도 세기'))));
      }
    }
    this.more.hidden = !out.length;
    this.more.replaceChildren(...out);
  }

  private rows(set: SymbolCount, rows: readonly Row[]): void {
    const zone = set.zones().length > 0;
    const { layer } = set.own;
    const cols = ['기호', ...(zone ? [set.own.zones.length ? '구역' : '방'] : []), ...(layer ? ['도면층'] : []), '개수'];
    const outside = uiText(set.own.zones.length ? '구역 밖' : '방 밖');
    const out: HTMLElement[] = [];
    for (const s of set.seen) {
      const mine = rows.filter((r) => r.id === s.kept.id);
      const line = (key: string, hits: readonly Hit[], cells: string[]): void => {
        const on = this.sel === key;
        out.push(h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(on), 'aria-label': [s.kept.name, ...cells].filter(Boolean).join(' '), onclick: () => this.pick(set, key, hits) }, s.kept.name)), ...cells.map((c) => h('td', {}, c)), h('td', {}, String(hits.length))));
        if (!on || !hits.length) return;
        const shown = hits.slice(0, this.all ? Infinity : PAGE);
        const no = this.at ? s.hits.indexOf(this.at) : -1;
        out.push(h('tr', {}, h('td', { colspan: String(cols.length) }, h('div', { class: 'rq-said' }, ...shown.map((x) => ((i) => h('button', { type: 'button', 'aria-pressed': String(this.at === x), 'aria-label': `${s.kept.name} ${i}`, onclick: () => this.go(set, s, x) }, String(i)))(s.hits.indexOf(x) + 1)), ...(shown.length < hits.length ? [h('button', { type: 'button', onclick: () => ((this.all = true), this.render()) }, uiText('모두 보기'))] : []), ...(no >= 0 && hits.includes(this.at!) ? [h('button', { type: 'button', onclick: () => ((x) => ((this.at = null), set.decide(s.kept.id, [x], false), this.render()))(this.at!) }, uiFill('{0}번은 세지 않기', String(no + 1)))] : [])))));
      };
      const blank = [...(zone ? [''] : []), ...(layer ? [''] : [])];
      if (mine.length > 1 || !blank.length) line(`${s.kept.id}\n\n`, s.hits, blank.length ? [uiText('합계'), ...blank.slice(1)] : []);
      if (blank.length) for (const r of mine) line(`${s.kept.id}\n${r.zone || '-'}\n${r.layer || '-'}`, r.hits, [...(zone ? [r.hits.length ? r.zone || outside : ''] : []), ...(layer ? [r.hits.length ? set.layerName(r.layer) : ''] : [])]);
    }
    this.body.hidden = !out.length;
    this.body.replaceChildren(h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, uiText(c))))), h('tbody', {}, ...out)));
  }

  private boxes(set: SymbolCount): void {
    const open = [...this.forms.querySelectorAll('details')].map((d) => d.open);
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const again = (): void => void this.count(set);
    const used = new Set(set.own.use);
    const symbols = box(0, false, '기호',
      ...set.all.flatMap((k) => {
        const on = used.has(k.id);
        return [
          h('div', { class: 'rq-line' }, ((l) => (l.lastElementChild!.remove(), l.firstElementChild!.setAttribute('aria-label', uiFill('{0} 세기', k.name)), l.firstElementChild!.setAttribute('translate', 'no'), l.style.setProperty('flex', 'none'), l))(this.check('', on, (v) => (set.use(k.id, v), again()))), ...this.name(k.name, (to) => (set.rename(k.id, to), this.render()), () => (set.drop(k.id), this.render()), set.all.map((x) => x.name))),
          ...(on
            ? [
                ...(Object.keys(OPTS) as (keyof FindOpt)[]).map((o) => h('div', { class: 'rq-line' }, ((l) => (l.firstElementChild!.setAttribute('aria-label', `${k.name}: ${uiText(OPTS[o])}`), l.firstElementChild!.setAttribute('translate', 'no'), l))(this.check(OPTS[o], k.opt[o], (v) => (set.change(k.id, { opt: { ...k.opt, [o]: v } }), again()))))),
                ...(this.app.viewOnly ? [] : [...this.target(set, k.id, k.name), ...this.lettering(set, k.id, k.name), h('div', { class: 'rq-row' }, h('button', { type: 'button', class: 'btn', 'aria-label': `${k.name}: ${uiText('블록으로 바꾸기')}`, translate: 'no', onclick: () => this.run(`B ${k.id}`) }, uiText('블록으로 바꾸기')))]),
              ]
            : []),
        ];
      }),
      h('p', { class: 'dim' }, '두른 기호는 이 브라우저에 간직해 다른 도면에서도 고를 수 있습니다. 파일로 내어 다른 사람과 나눌 수 있습니다.'),
      h('div', { class: 'rq-row' },
        this.button('기호 파일 열기…', () => void this.load(set).catch((e) => this.tell(errText(e), true))),
        ...(set.all.length ? [this.button('기호 파일로 저장', () => download(new Blob([set.file()], { type: 'application/json' }), uiText('기호모음.json')))] : []),
      ),
    );
    const { own: v } = set;
    const zones = box(1, false, '나누기',
      ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [h('label', { class: 'rq-field' }, h('span', {}, '도면 단위 하나의 길이'), ((s) => ((s.value = String(v.mm)), s.addEventListener('change', () => (set.set({ mm: Number(s.value) }), again())), s))(h('select', {}, h('option', { value: '0' }, '모름'), ...[4, 5, 6, 1, 2].map((u) => h('option', { value: String(INSUNITS_NAMES[u]!.mm), translate: 'no' }, INSUNITS_NAMES[u]!.abbr))) as HTMLSelectElement))]),
      h('div', { class: 'rq-line' }, this.check('방이나 구역마다', v.room, (on) => (set.set({ room: on }), this.render()))),
      h('div', { class: 'rq-line' }, this.check('도면층마다', v.layer, (on) => (set.set({ layer: on }), this.render()))),
      ...(v.room && !set.zones().length ? [h('p', { class: 'dim' }, '방 면적표에서 방을 누르거나 구역을 두르면 그 자리마다 셉니다.')] : []),
      ...v.zones.map((z, i) => h('div', { class: 'rq-line' }, ...this.name(z.name, (to) => (set.set({ zones: v.zones.map((x, k) => (k === i ? { ...x, name: to } : x)) }), this.render()), () => (set.set({ zones: v.zones.filter((_, k) => k !== i) }), this.render()), v.zones.map((x) => x.name)))),
      h('div', { class: 'rq-row' }, this.button('구역 두르기', () => this.run('ZONE')), this.button('방 면적표 열기', () => void this.app.run('ROOMAREAS'))),
    );
    this.forms.replaceChildren(symbols, zones, box(2, false, '여러 도면', ...this.others(set)));
  }
  /** 새 블록을 만들지, 있는 블록으로 바꿀지. 고른 블록이 기호와 어떻게 다른지 말한다 */
  private target(set: SymbolCount, id: string, name: string): HTMLElement[] {
    const names = blockNames(set.st.doc);
    const now = this.into.get(id);
    if (now && !names.includes(now.name)) this.into.delete(id);
    if (!names.length) return [];
    const list = h('select', { 'aria-label': `${name}: ${uiText('바꿀 블록')}`, translate: 'no' }, h('option', { value: '' }, uiText('새 블록 만들기')), ...names.map((n) => h('option', { value: n }, n))) as HTMLSelectElement;
    list.value = this.into.get(id)?.name ?? '';
    list.addEventListener('change', () => {
      const to = list.value;
      this.into.delete(id);
      const seen = set.seen.find((s) => s.kept.id === id);
      if (!to || !seen) return this.render();
      void import('./symbolblock').then(async ({ fitBlock }) => {
        const fit = await fitBlock(set.st.doc, seen.sym, to);
        if (this.set !== set) return;
        if (fit) this.into.set(id, fit);
        this.render();
        if (!fit) this.tell(uiText('선이나 원이 없는 블록이라 놓을 자리를 알 수 없습니다.'), true);
      });
    });
    const fit = this.into.get(id);
    const size = (v: number): string => String(+v.toPrecision(4));
    const turned = fit ? (Math.round((fit.turn * 1800) / Math.PI) % 3600) / 10 : 0;
    const told = !fit ? '' : !fit.same ? uiFill('기호와 모양이 다른 블록입니다(기호 {0} × {1}, 블록 {2} × {3}). 가운데를 맞춰 블록의 크기 그대로 놓습니다.', ...fit.sizes.flat().map(size)) : Math.abs(fit.scale - 1) < 1e-3 && !turned && !fit.flip ? uiText('기호와 모양 · 크기 · 방향이 같은 블록입니다.') : uiFill(fit.flip ? '기호와 모양은 같고 크기나 방향이 다른 블록입니다. 뒤집어서 배율 {0}, 회전 {1}°로 놓습니다.' : '기호와 모양은 같고 크기나 방향이 다른 블록입니다. 배율 {0}, 회전 {1}°로 놓습니다.', size(fit.scale), String(turned));
    return [h('label', { class: 'rq-field' }, h('span', {}, '바꿀 블록'), list), ...(told ? [h('p', { class: 'dim' }, own(told))] : [])];
  }
  /** 글이 든 기호면 글을 속성으로 할지 묻는다. 있는 블록으로 바꿀 때는 그 블록의 속성을 따른다 */
  private lettering(set: SymbolCount, id: string, name: string): HTMLElement[] {
    const seen = set.seen.find((s) => s.kept.id === id);
    if (!seen?.sym.texts.length || this.into.has(id)) return [];
    const n = lettered(seen).length;
    const label = n ? uiFill('글은 속성으로 하고, 글만 다른 것 {0}개도 함께 바꾸기', String(n)) : uiText('글은 속성으로 하기');
    const c = this.check(label, this.letters.has(id), (on) => void (on ? this.letters.add(id) : this.letters.delete(id)), true);
    c.firstElementChild!.setAttribute('aria-label', `${name}: ${label}`);
    c.firstElementChild!.setAttribute('translate', 'no');
    return [h('div', { class: 'rq-line' }, c)];
  }
  private async load(set: SymbolCount): Promise<void> {
    const [file] = await pickFiles('.json');
    if (!file) return;
    let v: unknown = null;
    try {
      v = JSON.parse(await file.text());
    } catch {
      // 꼴이 다른 파일은 아래에서 말한다
    }
    const { added, same, bad } = set.take(v);
    this.render();
    if (!added && !same) return this.tell(uiText('기호가 든 파일이 아닙니다.'), true);
    this.tell([uiFill('기호 {0}개를 더했습니다. 셀 것을 「기호」에서 고르십시오.', String(added)), ...(same ? [uiFill('이미 있는 것 {0}개는 두었습니다.', String(same))] : []), ...(bad ? [uiFill('읽지 못한 것 {0}개', String(bad))] : [])].join(' '));
  }
  private others(set: SymbolCount): HTMLElement[] {
    const many = manyOf(set);
    const { app } = this;
    const rest = app.docs.filter((d) => d !== set.st && !d.blockEdit && !many.files.some((f) => f.st === d));
    const take = async (): Promise<void> => {
      const picked = await pickFiles(`${DRAWING_ACCEPT},.zip`);
      if (!picked.length) return;
      const { files, other, bad } = await gather(picked.map((file) => ({ file, path: '' })));
      many.add(files);
      if (bad.length) this.tell(`${uiText('ZIP을 읽지 못했습니다:')} ${bad.join(', ')}`, true);
      else if (other) this.tell(uiFill('도면이 아닌 파일 {0}개는 뺐습니다.', String(other)));
      await many.run();
    };
    const add = this.button('도면 파일 더하기…', () => void take().catch((e) => this.tell(errText(e), true)));
    const open = this.button('열린 도면 더하기', () => (many.add([], rest), void many.run()));
    [add.disabled, open.disabled] = [!set.seen.length, !set.seen.length || !rest.length];
    const told = (f: SymbolFile): string[] => [...(f.failure ? [uiText(f.failure.info.message)] : []), ...(f.near ? [uiFill('비슷하지만 다른 것 {0}개는 세지 않았습니다.', String(f.near))] : []), ...(f.state === 'done' && f.bare ? [uiText('도면에 단위가 없어 mm로 보았습니다.')] : []), ...(f.refs ? [uiFill('외부 참조 {0}개 안의 것은 세지 않았습니다.', String(f.refs))] : [])];
    const out: HTMLElement[] = [h('p', { class: 'dim' }, '지금 세는 기호를 다른 도면에서도 찾아 도면마다의 수를 한 표로 모읍니다.'), h('div', { class: 'rq-row' }, add, open)];
    for (const f of many.files) {
      const name = f.st?.saveName ?? f.file!.name;
      out.push(h('div', { class: 'rq-line' }, h('span', { class: 'name' }, own(name), ...(f.state === 'reading' ? [' ', own(uiText('읽는 중…'), 'dim')] : []), ...told(f).map((t) => h('small', { class: f.failure ? 'bad' : 'dim', style: 'display:block' }, own(t)))), h('button', { type: 'button', class: 'off', title: uiText('빼기'), 'aria-label': uiFill('{0} 빼기', name), translate: 'no', html: icon('close2'), onclick: () => many.drop(f.id) })));
    }
    if (many.running) out.push(h('div', { class: 'rq-row' }, this.button('멈추기', () => many.stop())));
    else if (many.undone().length) out.push(h('div', { class: 'rq-row' }, this.button('다시 세기', () => void many.run(), true)));
    if (!many.files.some((f) => f.state === 'done')) return out;
    const [head, ...rows] = many.sheet(uiText) as [string[], ...string[][]];
    out.push(h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '여러 도면의 수량' }, h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...head.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c))))))));
    out.push(h('div', { class: 'rq-row' }, ...(app.viewOnly ? [] : [this.button('모은 표 넣기', () => this.run('MANY'), true)]), this.button('CSV로 저장', () => this.save(many.csv(uiText), uiText('여러도면_기호수량'), 'csv')), this.button('엑셀로 저장', () => this.save(many.csv(uiText), uiText('여러도면_기호수량'), 'xlsx'))));
    return out;
  }
  /** 이름을 고치는 칸과 빼는 단추. 다른 것과 같은 이름은 받지 않는다 */
  private name(value: string, take: (v: string) => void, drop: () => void, taken: readonly string[]): HTMLElement[] {
    const i = h('input', { type: 'text', class: 'name', value, translate: 'no', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': uiFill('{0}의 이름', value) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = i.value.trim();
      if (v && !taken.some((t) => t !== value && t === v)) return take(v);
      i.value = value;
      this.tell(uiText('비었거나 이미 있는 이름입니다. 앞의 이름으로 두었습니다.'), true);
    });
    return [i, h('button', { type: 'button', class: 'off', title: uiText('빼기'), 'aria-label': uiFill('{0} 빼기', value), translate: 'no', html: icon('close2'), onclick: drop })];
  }
  private save(sheet: ExtractResult, stem: string, kind: 'csv' | 'xlsx'): void {
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), `${stem}.csv`);
    const words = new Set(['기호', '방', '구역', '도면층'].map(uiText));
    const cols = new Set(sheet.columns.flatMap((c, i) => (i && !words.has(c) ? [i] : [])));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (cols.has(i) ? 14 : 22)), uiText('기호 수량'), { cols, places: 0 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${stem}.xlsx`));
  }

  /** 줄을 누르면 그 줄의 기호들을 고르고 모두 보인다. 다시 누르면 푼다 */
  private pick(set: SymbolCount, key: string, hits: readonly Hit[]): void {
    [this.sel, this.at] = [this.sel === key ? '' : key, null];
    this.render();
    if (!this.sel) return;
    this.choose(set, hits);
    this.zoom(set, key.split('\n')[0]!, hits);
  }
  private choose(set: SymbolCount, hits: readonly Hit[]): void {
    const { app } = this;
    if (app.busyCommand || app.active !== set.st || set.st.space !== MODEL_SPACE || set.late) return;
    app.setSelection([...new Set(hits.flatMap((x) => x.marks.flatMap((i) => topsOf(set.marks[i]!))))].filter((k) => set.st.doc.entityIndex.has(k)), 'replace');
  }
  /** 하나로 간다 */
  private go(set: SymbolCount, s: Seen, x: Hit): void {
    this.at = x;
    this.render();
    this.choose(set, [x]);
    this.zoom(set, s.kept.id, [x]);
  }
  private zoom(set: SymbolCount, id: string, hits: readonly Hit[]): void {
    const r = 4 * (set.seen.find((s) => s.kept.id === id)?.sym.r ?? 0);
    const b = hits.reduce((m, { to: p }) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    if (hits.length) showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }

  // --- 그림 -----------------------------------------------------------------------

  private paint({ g, W, dark, area }: QuickPaint): void {
    const { set, app } = this;
    if (!set) return;
    if (this.el) this.el.hidden = app.active !== set.st || !!set.st.blockEdit;
    if (app.active !== set.st || set.st.space !== MODEL_SPACE || set.st.blockEdit) return;
    if (set.late && set.busy === null && !app.busyCommand && set.marks.length && set.marks.length < LIVE) queueMicrotask(() => this.set === set && set.late && set.busy === null && void this.count(set));
    const [blue, amber, green] = dark ? ['#5aaaff', '#ffb84d', '#57d68d'] : ['#1959c8', '#a85b00', '#1c7f45'];
    const [id, zone, layer] = this.sel.split('\n');
    const rows = this.lines;
    const lit = new Set(!this.sel ? [] : zone || layer ? rows.filter((r) => r.id === id && (r.zone || '-') === zone && (r.layer || '-') === layer).flatMap((r) => r.hits) : rows.filter((r) => r.id === id).flatMap((r) => r.hits));
    const ring = (p: Vec2, r: number, color: string, wide: number, dash: number[]): { x: number; y: number; r: number } | null => {
      const c = W(p.x, p.y);
      const e = W(p.x + r, p.y);
      const px = Math.max(5, Math.hypot(e.x - c.x, e.y - c.y) + 3);
      if (c.x < area.x0 - px || c.x > area.x1 + px || c.y < area.y0 - px || c.y > area.y1 + px) return null;
      g.beginPath();
      g.arc(c.x, c.y, px, 0, Math.PI * 2);
      g.strokeStyle = color;
      g.lineWidth = wide;
      g.setLineDash(dash);
      g.stroke();
      return { ...c, r: px };
    };
    const label = (at: { x: number; y: number; r: number }, text: string, color: string): void => {
      g.font = canvasUiFont(12);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.setLineDash([]);
      g.lineWidth = 3;
      g.strokeStyle = dark ? '#000' : '#fff';
      const [x, y] = [at.x + 0.75 * at.r + 7, at.y - 0.75 * at.r - 5];
      g.strokeText(text, x, y);
      g.fillStyle = color;
      g.fillText(text, x, y);
    };
    g.save();
    for (const s of set.seen) {
      s.hits.forEach((x, i) => {
        const on = this.at ? this.at === x : lit.has(x);
        g.globalAlpha = (this.at || lit.size) && !on ? 0.4 : 1;
        const at = ring(x.to, s.sym.r * x.s, on ? green! : blue!, on ? 4 : 2, []);
        // 축소해서 촘촘하면 고리만
        if (at && (at.r > 8 || on)) label(at, String(i + 1), on ? green! : blue!);
      });
      for (const x of s.near) ((on) => ((g.globalAlpha = 1), ring(x.to, s.sym.r * x.s, amber!, on ? 4 : 2, [6, 4])))(this.at === x);
    }
    g.globalAlpha = 1;
    for (const z of set.own.room ? set.own.zones : []) {
      g.beginPath();
      [[0, 1], [2, 1], [2, 3], [0, 3], [0, 1]].forEach(([x, y], i) => ((p) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)))(W(z.rect[x!]!, z.rect[y!]!)));
      g.strokeStyle = green!;
      g.lineWidth = 1.5;
      g.setLineDash([6, 4]);
      g.stroke();
    }
    g.restore();
  }
}
