/**
 * 관로 종단도의 판과 화면의 그림(SEWER — 812차). 셈은 sewer.ts와 edit/sewer, 도면에 그리기는 sewer-draw.ts. 판의 꼴은 배관 · 배선 수량(runqty-ui.ts)과 같다
 *  - 구간이나 맨홀의 표를 보이고, 고른 줄의 값을 그 아래 칸에서 고친다. 넣은 값과 어긋난 것은 수를 먼저 말하고 표 아래에 모은다. 고칠 때마다 평면의 글과 종단도와 표가 도면에서 함께 바뀐다(명령 취소 한 번)
 *  - 도면의 선을 고쳤거나 지반이 바뀌어 도면의 글이 셈과 다르면 말하고, 단추로 맞춘다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { toCsv } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import type { Fault, Leg, Pass, Pipe } from '../edit/sewer/levels';
import type { Opts } from '../edit/sewer/mark';
import { plain, readSlope, slopeText } from '../edit/sewer/words';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { RUN_STYLE, onTop } from './runqty-ui';
import { type Node, type Own, type Sewer, sewerOf, type Written } from './sewer';
import { type Kept, type Planned, SewerDraw, spread } from './sewer-draw';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import type { QuickPaint } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
/** 한 번에 보이는 번호 단추의 수. 나머지는 「더 보기」로 */
const PAGE = 8;
const SCOPE = { one: '이 구간만', down: '여기서 아래로 모두', all: '모든 구간' } as const;
const UNITS: Record<Opts['unit'], string> = { mille: '\u2030', cent: '%', ratio: '1:n' };
const panels = new WeakMap<App, SewerPanel>();

/** SEWER: arg는 판의 단추가 준다 — NEW 선을 골라 관로로, ADD 선 더하기, OUT 나가는 끝 고르기, MOVE 고른 맨홀 옮기기, CHART 종단도 넣기, HOLES · PIPES 표 넣기, SET 고친 칸을 도면에, ALL 사람이 고친 것도 다시, HERE · BACK 표시만 옮긴 맨홀, FILL 적힌 값으로 채우기, FREE 관로 풀기 */
export async function sewer(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new SewerPanel(app);
  panels.set(app, panel);
  const act = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && !['HOLES', 'PIPES', 'SET', 'ALL', 'FILL', 'BACK', 'HERE', 'FREE'].includes(act)) await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  const live = (): boolean => app.active === st && !ctx.signal?.aborted;
  if (!live()) return;
  const set = sewerOf(app, st);
  if (!act) return panel.show(set);
  // 도면에서 고르고 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(['NEW', 'ADD', 'OUT', 'MOVE', 'CHART', 'HOLES', 'PIPES'].includes(act));
  try {
    await panel.act(act, ctx, set, live);
  } finally {
    panel.asking(false);
  }
}

class SewerPanel {
  private el: HTMLElement | null = null;
  private set: Sewer | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly tabs = h('div', { class: 'rq-row', style: 'padding:0 8px' });
  private readonly body = h('div', { class: 'rq-scroll', style: 'max-height:250px;overflow:auto', tabindex: '0', role: 'group', 'aria-label': '구간과 맨홀' });
  private readonly acts = h('div', { class: 'rq-acts' });
  private view: 'pipes' | 'holes' = 'pipes';
  /** 고른 맨홀의 이름표. 구간이면 그 위의 맨홀 */
  private sel = '';
  private scope: keyof typeof SCOPE = 'one';
  /** 종단도를 그릴 줄기의 처음. 빈 글이면 모두 */
  private line = '';
  /** 다 펼쳐 보이는 어긋난 것 */
  private readonly all = new Set<string>();
  /** 도면에 적용할, 칸에서 고친 것 */
  private wait: ((o: Own) => void)[] = [];
  private kept: Kept | null = null;
  /** 간격마다 맨홀을 넣을 때의 값(813차) */
  private readonly gap = { long: 50, even: true, rename: false };
  private stale = false;
  private written: Written | null = null;
  /** 가리키는 자리(m): 어긋난 글과 가로지르는 데 */
  private spot: Vec2 | null = null;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '관로 종단도' }, h('div', { class: 'rq-head' }, h('h2', {}, '관로 종단도'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.tabs, this.body, this.forms), this.acts);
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
  show(set: Sewer): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) {
      [this.sel, this.line, this.kept, this.written, this.spot, this.wait] = ['', '', null, null, null, []];
      this.all.clear();
    }
    this.set = set;
    set.id ??= set.own[0]?.id ?? null;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.sewer = (q) => this.paint(q);
    this.render();
    void this.look(set);
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.sewer = null;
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
  /** 도면의 글이 셈과 다른지. 판을 열 때와 도면이 바뀐 뒤에 본다 */
  private async look(set: Sewer): Promise<void> {
    const o = set.mine;
    const { gen } = set.st;
    const stale = !!o?.flow && (await new SewerDraw(set).stale(o));
    if (this.set !== set || set.st.gen !== gen || stale === this.stale) return;
    this.stale = stale;
    this.render();
  }

  // --- 명령에서 부르는 것 -----------------------------------------------------------------

  async act(what: string, ctx: CommandContext, set: Sewer, live: () => boolean): Promise<void> {
    const draw = new SewerDraw(set);
    if (this.set !== set) this.show(set);
    if (what === 'NEW') return this.create(ctx, set, draw, live);
    const o = set.mine;
    if (!o) return ctx.print('먼저 관로로 쓸 선을 고르십시오.', 'err');
    if (what === 'ADD') {
      const list = await this.pickLines(ctx, set);
      if (!list || !live()) return;
      const { done, why } = await draw.extend(o, list, ctx);
      return this.after(set, done, why ? this.whyNot(why) : null);
    }
    if (what === 'OUT') {
      const i = await this.pickNode(ctx, set, o, '물이 나가는 끝의 맨홀 지정:');
      if (i === null || !live()) return;
      return this.after(set, await draw.outlet(o, i, ctx));
    }
    if (what === 'MOVE' || what === 'HERE') {
      const stray = o.strayed[0];
      const i = what === 'HERE' ? (stray?.i ?? -1) : o.nodes.findIndex((n) => n.v.id === this.sel);
      if (i < 0) return;
      let to = stray?.to;
      if (what === 'MOVE') {
        const from = set.away(o.nodes[i]!.p);
        const links = o.net.spans.filter((s) => s.a === i || s.b === i).map((s) => set.away(o.nodes[s.a === i ? s.b : s.a]!.p));
        const p = await ctx.getPoint('맨홀을 옮길 자리 지정:', { base: from, rubber: (q) => links.map((l) => ({ pts: [l.x, l.y, q.x, q.y], dashed: true })) });
        if (!('point' in p) || !live()) return;
        to = { x: p.point.x, y: p.point.y };
      }
      const done = await draw.move(o, i, to!, ctx);
      if (typeof done === 'string') return this.after(set, null, done === 'bent' ? uiText('굽은 선에 닿은 맨홀은 여기서 옮길 수 없습니다. 도면에서 선을 고친 뒤 맞추십시오.') : this.whyNot('locked'));
      return this.after(set, done);
    }
    if (what === 'CHART') return this.chart(ctx, set, o, draw, live);
    if (what === 'HOLES' || what === 'PIPES') {
      if (o.copy) return this.tell(uiText('베낀 관로입니다. 값을 하나 고치면 제 이름표를 갖고, 그다음에 표를 넣을 수 있습니다.'), true);
      if ((await draw.insertTable(what === 'HOLES' ? 'holes' : 'pipes', ctx)) && this.set === set) {
        this.render();
        this.tell(uiText('표를 넣었습니다. 관로의 값을 고치면 표도 함께 바뀝니다.'));
      }
      return;
    }
    if (what === 'FREE') {
      const ok = draw.release(o, ctx);
      set.id = set.own[0]?.id ?? null;
      this.render();
      return this.tell(ok ? uiText('넣은 글과 종단도와 표를 지우고 선은 남겼습니다.') : this.whyNot('locked'), !ok);
    }
    if (what === 'DIVIDE') {
      const got = await draw.divide(o, this.gapLegs(set, o), this.gap.long, this.gap, ctx);
      if (got === 'locked') return this.after(set, null, this.whyNot('locked'));
      const curved = got.fixed ? [uiFill('굽은 선 {0}곳은 나누지 못했습니다. 폴리선으로 바꾼 뒤 하십시오.', String(got.fixed))] : [];
      if (got.done) this.after(set, got.done);
      return this.tell([uiFill('맨홀 {0}개를 넣었습니다.', String(got.done ? got.n : 0)), ...curved].join(' '), !got.done || !!curved.length);
    }
    const list = this.wait;
    this.wait = [];
    if (what === 'SET' && !list.length && !this.stale) return;
    for (const f of list) f(o);
    if (what === 'FILL') {
      const w = this.written ?? set.written();
      for (const [n, v] of w.fill) if (o.nodes.includes(n)) Object.assign(n.v, v);
      this.written = null;
    }
    return this.after(set, await draw.apply(o, ctx, { force: what === 'ALL', back: what === 'BACK' || what === 'ALL' }));
  }
  private whyNot = (why: 'locked' | 'lines' | 'loop'): string =>
    uiText(why === 'locked' ? '잠긴 도면층에 있어 바꾸지 않았습니다.' : why === 'loop' ? '선이 고리를 이루거나 이어지지 않아 물이 흐르는 쪽을 정할 수 없습니다. 고리를 끊은 뒤 다시 하십시오.' : '관로로 쓸 수 있는 선 · 폴리선 · 호를 고르십시오. 이미 관로인 선은 뺍니다.');
  /** 도면을 바꾼 뒤 판을 다시 */
  private after(set: Sewer, done: Planned | null, why: string | null = null): void {
    if (this.set !== set) return;
    this.kept = done?.kept ?? null;
    this.stale = false;
    this.written = null;
    this.spot = null;
    this.render();
    if (why) return this.tell(why, true);
    if (done) this.tell(done.ops.length ? uiText('평면의 글과 종단도와 표를 지금 값으로 맞췄습니다.') : uiText('바꿀 것이 없습니다.'));
  }
  private async pickLines(ctx: CommandContext, set: Sewer): Promise<string[] | null> {
    const list = set.st.selection.size ? [...set.st.selection] : await ctx.getSelection('관로의 선과 폴리선 선택:');
    this.app.clearSelection();
    return list.length ? list : null;
  }
  private async create(ctx: CommandContext, set: Sewer, draw: SewerDraw, live: () => boolean): Promise<void> {
    const list = await this.pickLines(ctx, set);
    if (!list || !live()) return;
    if (!draw.lines(list).length) return this.tell(this.whyNot('lines'), true);
    const p = await ctx.getPoint('물이 나가는 끝(가장 낮은 쪽) 지정:');
    if (!('point' in p) || !live()) return;
    const { own: made, why } = await draw.create(list, { x: p.point.x, y: p.point.y }, ctx);
    if (this.set !== set) return;
    [this.sel, this.stale, this.kept, this.written, this.line] = ['', false, null, null, ''];
    this.render();
    if (why) return this.tell(this.whyNot(why), true);
    if (made) this.tell(uiFill('맨홀 {0}개와 구간 {1}개를 잡았습니다. 화살표가 물이 흐르는 쪽입니다. 땅의 높이와 관의 값을 넣으십시오.', String(made.nodes.length), String(made.levels.legs.size)));
  }
  /** 가장 가까운 맨홀 */
  private async pickNode(ctx: CommandContext, set: Sewer, o: Own, prompt: string): Promise<number | null> {
    const p = await ctx.getPoint(prompt);
    if (!('point' in p)) return null;
    const q = set.home(p.point);
    return o.nodes.reduce((m, n, i) => (Math.hypot(n.p.x - q.x, n.p.y - q.y) < Math.hypot(o.nodes[m]!.p.x - q.x, o.nodes[m]!.p.y - q.y) ? i : m), 0);
  }
  private async chart(ctx: CommandContext, set: Sewer, o: Own, draw: SewerDraw, live: () => boolean): Promise<void> {
    const lines = (o.flow?.lines ?? []).filter((l) => !this.line || o.nodes[l[0]!]!.v.id === this.line);
    if (!lines.length) return;
    const { k } = set;
    const shapes = lines.map((l) => draw.chart(o, l, (w) => w));
    const p = await ctx.getPoint('종단도의 왼쪽 위 구석 지정:', {
      rubber: (q) => {
        let y = q.y;
        return shapes.map((c) => {
          const [w, tall] = [c.w / k, c.tall / k];
          const box = { pts: [q.x, y, q.x + w, y, q.x + w, y - tall, q.x, y - tall], closed: true, dashed: true };
          y -= tall + (6 * draw.tall(o)) / k;
          return box;
        });
      },
    });
    if (!('point' in p) || !live()) return;
    const n = await draw.insertCharts(o, lines, { x: p.point.x, y: p.point.y }, ctx);
    if (this.set !== set || !n) return;
    this.render();
    const high = shapes.some((c) => c.high);
    this.tell([uiFill('종단도 {0}개를 넣었습니다. 값을 고치면 함께 바뀝니다.', String(n)), ...(high ? [uiText('정한 세로 기준 높이가 관보다 높아 저절로 정한 것으로 그렸습니다.')] : [])].join(' '), high);
  }

  // --- 칸 ---------------------------------------------------------------------------------

  private run(arg: string): void {
    void this.app.run('SEWER', arg);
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
  /** 고친 것을 모아 명령으로: 되돌릴 수 있게 */
  private to(f: (o: Own) => void): void {
    this.wait.push(f);
    this.run('SET');
  }
  /** 수의 칸. 비울 수 있으면 null. 아니면 앞의 값으로 되돌리고 까닭을 말한다 */
  private number(value: number | null, take: (v: number | null) => void, { least = -Infinity, empty }: { least?: number; empty?: string } = {}): HTMLInputElement {
    const shown = value === null ? '' : String(Math.round(value * 1e6) / 1e6);
    const i = h('input', { type: 'text', inputmode: 'decimal', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: shown, ...(empty === undefined ? {} : { placeholder: empty }) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = !i.value.trim() && empty !== undefined ? null : parseDecimal(i.value);
      if (v === null || (Number.isFinite(v) && v >= least)) return void (v !== value && take(v));
      i.value = shown;
      this.tell(least > -Infinity ? uiFill('{0} 이상의 수를 넣으십시오. 앞의 값으로 두었습니다.', String(least)) : uiText('수를 넣으십시오. 앞의 값으로 두었습니다.'), true);
    });
    return i;
  }
  /** 기울기의 칸: 단위를 함께 적을 수 있다(5‰ · 0.5% · 1:200) */
  private slope(value: number | null, o: Own, take: (v: number | null) => void, empty?: string): HTMLInputElement {
    const shown = value === null ? '' : slopeText(value, o.opts.unit);
    const i = h('input', { type: 'text', inputmode: 'text', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', translate: 'no', value: shown, ...(empty === undefined ? {} : { placeholder: empty }) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = !i.value.trim() && empty !== undefined ? null : readSlope(i.value, o.opts.unit);
      if (v !== null || (!i.value.trim() && empty !== undefined)) return void (v !== value && take(v));
      i.value = shown;
      this.tell(uiText('기울기는 5\u2030 · 0.5% · 1:200처럼 넣으십시오. 앞의 값으로 두었습니다.'), true);
    });
    return i;
  }
  private name(o: Own, n: Node): HTMLInputElement {
    const { name } = n.v;
    const i = h('input', { type: 'text', value: name, translate: 'no', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) as HTMLInputElement;
    const { id } = n.v;
    i.addEventListener('change', () => {
      const v = i.value.trim();
      if (v && v.length <= 120 && !o.nodes.some((x) => x !== n && x.v.name === v)) return this.to((x) => void x.nodes.filter((y) => y.v.id === id).forEach((y) => (y.v.name = v)));
      i.value = name;
      this.tell(uiText('비었거나 이미 있는 이름입니다. 앞의 이름으로 두었습니다.'), true);
    });
    return i;
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    const at = document.activeElement;
    const nameOf = (x: Element): string | null => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    const o = set.mine;
    this.notes(set, o);
    this.rows(set, o);
    this.boxes(set, o);
    const { viewOnly } = this.app;
    const ready = !!o?.flow;
    const files = ready ? [this.button('CSV로 저장', () => this.save(set, o, 'csv')), this.button('엑셀로 저장', () => this.save(set, o, 'xlsx'))] : [];
    this.acts.hidden = viewOnly && !ready;
    this.acts.replaceChildren(...(viewOnly ? files : [this.button('관로의 선 고르기', () => this.run('NEW'), !o), ...(ready ? [this.button('종단도 넣기', () => this.run('CHART'), true), this.button('구간 표 넣기', () => this.run('PIPES')), this.button('맨홀 표 넣기', () => this.run('HOLES'))] : []), ...files]));
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
  }

  private notes(set: Sewer, o: Own | null): void {
    const { viewOnly } = this.app;
    const p = (text: string, cls = '', ...more: (globalThis.Node | string)[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const m = (v: number): string => fixed(v, o?.opts.places ?? 2);
    const parts: HTMLElement[] = [];
    if (!set.mm) parts.push(p(uiText('도면에 단위가 없습니다. 「견줄 값과 맨홀」에서 도면 단위 하나의 길이를 고르십시오. 지금은 m로 보았습니다.'), 'bad'));
    if (set.own.length > 1) parts.push(this.field('관로', this.select(set.own.map((x) => [x.id, set.titleOf(x)] as const), set.id ?? '', (v) => {
      [set.id, this.sel, this.line, this.kept, this.spot, this.result.hidden] = [v, '', '', null, null, true];
      this.render();
      void this.look(set);
    }, true)));
    if (!o) parts.push(p(uiText(viewOnly ? '이 도면에는 넣은 관로가 없습니다.' : '관로로 쓸 선이나 폴리선을 고르고, 물이 나가는 끝을 찍으십시오. 선의 끝과 꼭짓점과 갈라지는 데에 맨홀이 놓입니다.'), 'dim'));
    if (o) {
      const legs = set.legs(o);
      if (!o.flow) parts.push(p(o.loops.length ? this.whyNot('loop') : uiText('나가는 끝의 표시가 없어 물이 흐르는 쪽을 모릅니다.'), 'bad', ' ', ...(viewOnly || o.loops.length ? [] : [h('button', { type: 'button', onclick: () => this.run('OUT') }, '나가는 끝 고르기')])));
      else parts.push(p(uiFill('맨홀 {0}개 · 구간 {1}개 · 길이 {2} m · 나가는 끝 {3}', String(o.nodes.length), String(legs.length), fixed(legs.reduce((n, l) => n + l.leg.span.long, 0), 2), o.nodes[o.flow.outlet]!.v.name)));
      if (o.apart) parts.push(p(uiFill('나가는 끝에 이어지지 않은 선이 {0}곳 있어 셈하지 않았습니다.', String(o.apart)), 'bad'));
      if (o.net.twins) parts.push(p(uiFill('겹쳐 그린 선 {0}개는 하나로 보았습니다.', String(o.net.twins)), 'dim'));
      const fresh = o.nodes.filter((n) => n.fresh);
      if (o.flow && fresh.length) parts.push(p(uiFill('새로 생긴 맨홀 {0}개는 물이 들어오는 구간과 같은 관으로 보았습니다: {1}', String(fresh.length), fresh.slice(0, PAGE).map((n) => n.v.name).join(', ')), 'bad'));
      if (o.lost.length) parts.push(p(uiFill('선에 꼭짓점이 없어진 맨홀 {0}개는 맞출 때 지웁니다.', String(o.lost.length)), 'bad'));
      const stray = o.strayed[0];
      if (stray && !viewOnly) parts.push(p(uiFill('{0}의 표시만 옮겨져 있습니다.', o.nodes[stray.i]!.v.name), 'bad', ' ', h('button', { type: 'button', onclick: () => this.run('HERE') }, '관도 여기로 옮기기'), h('button', { type: 'button', onclick: () => this.run('BACK') }, '표시 되돌리기')));
      if (this.stale && !viewOnly) parts.push(p(uiText('도면의 선이나 지반이 바뀌어 넣은 글과 종단도가 셈과 다릅니다.'), 'bad', ' ', h('button', { type: 'button', onclick: () => this.run('SET') }, '지금 것으로 맞추기')));
      const kept = this.kept;
      const again = (): HTMLElement => h('button', { type: 'button', onclick: () => this.run('ALL') }, '고친 것도 다시 그리기');
      if (kept && kept.hand + kept.gone > 0) parts.push(p(uiFill('사람이 고친 것 {0}개와 지운 글 {1}개는 그대로 두었습니다.', String(kept.hand), String(kept.gone)), 'bad', ' ', again()));
      if (kept?.locked) parts.push(p(uiFill('잠긴 도면층의 것 {0}개는 두었습니다.', String(kept.locked)), 'bad'));
      if (kept?.lost) parts.push(p(uiFill('처음 맨홀이 없어져 다시 그릴 수 없는 종단도 {0}개는 두었습니다.', String(kept.lost)), 'bad'));
      if (o.flow) {
        // 가장 흔한 잘못: 높은 쪽을 나가는 끝으로 고른다
        const [first, last] = [o.nodes[o.flow.lines[0]?.[0] ?? -1], o.nodes[o.flow.outlet]!];
        if (first && first.z !== null && last.z !== null && last.z > first.z + 0.05) parts.push(p(uiFill('나가는 끝 {0}의 땅이 처음 맨홀 {1}보다 {2} m 높습니다. 물이 흐르는 쪽이 맞는지 보십시오.', last.v.name, first.v.name, m(last.z - first.z)), 'bad', ...(viewOnly ? [] : [' ', h('button', { type: 'button', onclick: () => this.run('OUT') }, '나가는 끝 바꾸기')])));
        const blank = o.nodes.filter((n) => n.z === null).length;
        const dark = legs.filter((l) => l.leg.up === null || l.leg.down === null).length;
        if (blank) parts.push(p(uiFill('땅의 높이를 모르는 맨홀 {0}개.', String(blank)), 'bad', ' ', own(uiText(set.terrain ? '지반의 밖입니다. 맨홀에서 넣으십시오.' : '맨홀에서 넣거나, 「지반 · 토공량」을 열어 지반을 지으면 거기서 읽습니다.'), 'dim')));
        if (dark) parts.push(p(uiFill('관 바닥을 셈할 수 없는 구간 {0}개. 맨 위 맨홀의 땅의 높이나 처음 관 바닥을 넣으십시오.', String(dark)), 'bad'));
        if (o.nodes.some((n) => n.old)) parts.push(p(uiText('지반을 읽을 수 없어 앞서 적어 둔 땅의 높이를 썼습니다.'), 'bad'));
        if (o.straight.size) parts.push(p(uiFill('구간 {0}개는 맨홀 사이의 땅을 몰라 곧게 이었습니다. 그 사이의 흙덮기는 다를 수 있습니다.', String(o.straight.size)), 'bad'));
        const n = this.count(set, o);
        if (n) parts.push(p(uiFill('넣은 값과 어긋난 것이 {0}곳 있습니다.', String(n)), 'bad'));
      }
    }
    this.said.replaceChildren(...parts, this.result);
  }

  /** 가로지르는 데 가운데 이 관로의 것 */
  private crossed(set: Sewer, o: Own): Pass[] {
    const mine = new Set(o.levels.legs.values());
    return set.crossed.filter((x) => mine.has(x.over) || mine.has(x.under));
  }
  private count(set: Sewer, o: Own): number {
    return set.troubles(o).length + this.crossed(set, o).filter((x) => x.gap !== null && x.gap < o.opts.apart - 1e-9).length;
  }
  /** 넣은 값과 어긋난 것들: 갈래마다 말과, 누르면 도면에서 보이는 단추들 */
  private faults(set: Sewer, o: Own): HTMLElement[] {
    const p = (text: string, cls = ''): HTMLElement => h('p', cls ? { class: cls } : {}, own(text));
    const m = (v: number): string => fixed(v, o.opts.places);
    const parts: HTMLElement[] = [];
    const group = (key: string, text: string, list: { label: string; go: () => void; on: boolean }[]): HTMLElement[] => {
      if (!list.length) return [];
      const shown = this.all.has(key) ? list : list.slice(0, PAGE);
      return [p(text, 'bad'), h('div', { class: 'rq-row' }, ...shown.map((x) => h('button', { type: 'button', class: 'btn', translate: 'no', 'aria-pressed': String(x.on), onclick: x.go }, x.label)), ...(shown.length < list.length ? [h('button', { type: 'button', class: 'btn', onclick: () => (this.all.add(key), this.render()) }, uiFill('{0}개 더 보기', String(list.length - shown.length)))] : []))];
    };
    const say: Record<Fault, string> = {
      shallow: uiFill('흙덮기가 {0} m보다 얕은 구간', plain(o.opts.cover, 3)),
      back: uiText('거꾸로 기운 구간'),
      mild: uiFill('기울기가 {0}보다 완만한 구간', slopeText(o.opts.mild, o.opts.unit)),
      steep: uiFill('기울기가 {0}보다 급한 구간', slopeText(o.opts.steep, o.opts.unit)),
      rise: uiText('나가는 관 바닥이 들어오는 것보다 높은 맨홀'),
      thin: uiText('들어오는 관보다 가는 관이 나가는 맨홀'),
    };
    const troubles = set.troubles(o);
    for (const f of Object.keys(say) as Fault[]) {
      const list = troubles.filter((t) => t.fault === f);
      parts.push(...group(f, say[f], list.map(({ i, leg }) => ({ label: f === 'rise' || f === 'thin' ? o.nodes[i]!.v.name : `${set.spanName(o, leg.span)}${f === 'shallow' ? ` (${m(leg.least!.v)})` : f === 'back' || f === 'mild' || f === 'steep' ? ` (${slopeText(leg.slope!, o.opts.unit)})` : ''}`, on: this.sel === o.nodes[i]!.v.id, go: () => this.pick(set, o, i, true) }))));
      const lower = f === 'shallow' && list.length ? set.lower(o) : null;
      if (lower !== null) parts.push(p(uiFill('처음 관 바닥을 {0} m 더 내리면 모두 듭니다.', fixed(Math.ceil(lower * 10 ** o.opts.places - 1e-6) / 10 ** o.opts.places, o.opts.places)), 'dim'));
    }
    const pass = this.crossed(set, o);
    const nameOf = (l: Pass['over']): string => ((x) => (x ? set.spanName(x, l.span) : ''))(set.own.find((q) => [...q.levels.legs.values()].includes(l)));
    const cross = (key: string, text: string, list: Pass[]): HTMLElement[] => group(key, text, list.map((x) => ({ label: `${nameOf(x.over)} \u00d7 ${nameOf(x.under)}${x.gap === null ? '' : ` (${m(x.gap)})`}`, on: this.spot?.x === x.at.x && this.spot.y === x.at.y, go: () => this.point(set, x.at) })));
    parts.push(...cross('clash', uiText('가로지르는 두 관이 부딪히는 데'), pass.filter((x) => x.gap !== null && x.gap < 0)));
    parts.push(...cross('apart', uiFill('가로지르는 두 관의 틈이 {0} m보다 좁은 데', plain(o.opts.apart, 3)), pass.filter((x) => x.gap !== null && x.gap >= 0 && x.gap < o.opts.apart - 1e-9)));
    parts.push(...cross('dark', uiText('가로지르는 두 관의 높이를 몰라 틈을 알 수 없는 데'), pass.filter((x) => x.gap === null)));
    return parts;
  }

  private rows(set: Sewer, o: Own | null): void {
    this.tabs.hidden = this.body.hidden = !o?.flow;
    if (!o?.flow) return;
    const m = (v: number | null | undefined): string => (v === null || v === undefined ? '?' : fixed(v, o.opts.places));
    const row = (i: number, label: string, cells: { t: string; bad?: boolean }[]): HTMLElement => {
      const on = this.sel === o.nodes[i]!.v.id;
      return h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', style: 'white-space:nowrap', 'aria-pressed': String(on), onclick: () => this.pick(set, o, i, false) }, label)), ...cells.map((c) => h('td', c.bad ? { class: 'bad' } : {}, c.t)));
    };
    const head = (list: string[]): HTMLElement => h('thead', {}, h('tr', {}, ...list.map((c) => h('th', { scope: 'col' }, uiText(c)))));
    const tab = (v: 'pipes' | 'holes', label: string): HTMLButtonElement => {
      const b = this.button(label, () => ([this.view, this.sel] = [v, ''], this.render()));
      b.setAttribute('aria-pressed', String(this.view === v));
      if (this.view === v) b.classList.add('primary');
      return b;
    };
    const table =
      this.view === 'pipes'
        ? h('table', { translate: 'no' }, head(['관로 구간', '관경(mm)', '길이(m)', '관의 기울기', '위 관저고(m)', '아래 관저고(m)', '가장 얕은 토피(m)', ...(o.opts.wide > 0 ? ['파는 흙(m\u00b3)'] : [])]), h('tbody', {}, ...set.legs(o).map(({ i, leg: l }) => row(i, set.spanName(o, l.span), [{ t: plain(l.pipe.d, 1), bad: l.faults.includes('thin') }, { t: fixed(l.span.long, 2) }, { t: l.slope === null ? '?' : slopeText(l.slope, o.opts.unit), bad: l.faults.some((f) => f === 'back' || f === 'mild' || f === 'steep') }, { t: m(l.up), bad: l.faults.includes('rise') }, { t: m(l.down) }, { t: m(l.least?.v), bad: l.faults.includes('shallow') }, ...(o.opts.wide > 0 ? [{ t: l.dig === null ? '?' : fixed(l.dig, 1) }] : [])]))))
        : h('table', { translate: 'no' }, head(['맨홀', '지반고(m)', '들어오는 관저고(m)', '나가는 관저고(m)', '깊이(m)']), h('tbody', {}, ...set.holes(o).map((i) => ((n, x) => row(i, n.v.name, [{ t: m(n.z), bad: n.z === null }, { t: x?.low === null || !x ? '' : m(x.low) }, { t: x?.out === null || !x ? '' : m(x.out) }, { t: ((foot) => (foot !== null && n.z !== null ? m(n.z - foot) : ''))(x ? (x.low === null ? x.out : x.out === null ? x.low : Math.min(x.low, x.out)) : null) }]))(o.nodes[i]!, o.levels.holes.get(i)))));
    this.tabs.replaceChildren(tab('pipes', '관로 구간'), tab('holes', '맨홀'));
    this.body.replaceChildren(table);
  }

  private boxes(set: Sewer, o: Own | null): void {
    // 감춰 둔 것이 다시 나오면 펼친다
    const open = [...this.forms.querySelectorAll('details')].map((d) => (d.hidden ? undefined : d.open));
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const none = (): HTMLElement => h('details', { hidden: true });
    const { viewOnly } = this.app;
    const units = INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[6, 4, 5, 1, 2].map((u) => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr] as const)], String(set.unitSet), (v) => (set.setUnit(Number(v)), this.render())))];
    if (!o || viewOnly) return this.forms.replaceChildren(...(viewOnly || !units.length ? [] : [none(), none(), box(2, true, '견줄 값과 맨홀', ...units)]), ...(viewOnly && o?.flow ? [none(), this.wrong(set, o, box), none(), none(), none(), this.words(set, o, box)] : []));
    const { opts } = o;
    const opt = (label: string, key: keyof Opts, more: { least?: number; empty?: string } = {}): HTMLElement => this.field(label, this.number(opts[key] as number, (v) => this.to((x) => void Object.assign(x.opts, { [key]: v ?? 0 })), more));
    const tilt = (label: string, key: 'slope' | 'mild' | 'steep', empty?: string): HTMLElement => this.field(label, this.slope(empty !== undefined && !opts[key] ? null : opts[key], o, (v) => this.to((x) => void Object.assign(x.opts, { [key]: v ?? 0 })), empty));
    const wrong = this.wrong(set, o, box);
    const rule = box(2, false, '견줄 값과 맨홀',
      ...units,
      h('p', { class: 'dim' }, '여기 넣은 값과만 견줍니다. 앱은 어느 기준에 맞는지와 물이 얼마나 흐르는지 보지 않습니다.'),
      this.field('기울기를 적는 단위', this.select(Object.entries(UNITS), opts.unit, (v) => this.to((x) => void (x.opts.unit = v as Opts['unit'])), true)),
      tilt('정하지 않은 구간의 기울기', 'slope'),
      opt('정하지 않은 맨홀의 단차(m)', 'drop', { least: 0 }),
      this.field('지름이 다른 관을 맞추는 데', this.select([['top', '관의 위(안쪽)'], ['low', '관의 바닥']], opts.match, (v) => this.to((x) => void (x.opts.match = v === 'low' ? 'low' : 'top')))),
      opt('가장 얕은 흙덮기(토피, m)', 'cover'),
      tilt('가장 완만한 기울기', 'mild', uiText('견주지 않음')),
      tilt('가장 급한 기울기', 'steep', uiText('견주지 않음')),
      opt('가로지르는 관과의 틈(m)', 'apart', { least: 0 }),
      opt('맨홀의 지름(m)', 'size', { least: 0.1 }),
    );
    const soil = box(3, false, '파는 흙',
      h('p', { class: 'dim' }, '바닥의 폭을 넣으면 구간마다 파는 흙의 양을 셈합니다. 맨홀의 둘레를 더 파는 것은 들지 않습니다.'),
      opt('파는 바닥의 폭(m)', 'wide', { least: 0 }),
      opt('파는 벽의 기울기 1:n의 n(세로 1에 가로 n)', 'side', { least: 0 }),
      opt('관 밑에 까는 두께(m)', 'bed', { least: 0 }),
    );
    const long = this.gapLegs(set, o).map((l) => new SewerDraw(set).stations(l, this.gap.long, this.gap.even).length).filter(Boolean);
    const more = box(6, false, '간격마다 맨홀',
      h('p', { class: 'dim' }, '넣은 거리보다 긴 구간을 나눠 맨홀을 더 넣습니다. 구간을 골라 두었으면 위의 「고칠 구간」만, 아니면 모든 구간입니다.'),
      this.field('맨홀 사이의 가장 먼 거리(m)', this.number(this.gap.long, (v) => ((this.gap.long = v!), this.render()), { least: 1 })),
      this.field('나누는 법', this.select([['even', '고르게'], ['step', '위에서부터 그 거리마다']], this.gap.even ? 'even' : 'step', (v) => ((this.gap.even = v === 'even'), this.render()))),
      this.field('맨홀의 번호', this.select([['keep', '새 맨홀만 이어서'], ['all', '위에서부터 모두 다시']], this.gap.rename ? 'all' : 'keep', (v) => void (this.gap.rename = v === 'all'))),
      h('p', {}, own(long.length ? uiFill('긴 구간 {0}곳에 맨홀 {1}개를 넣습니다.', String(long.length), String(long.reduce((a, b) => a + b, 0))) : uiText('이 거리보다 긴 구간이 없습니다.'))),
      ...(long.length ? [h('div', { class: 'rq-row' }, this.button('맨홀 넣기', () => this.run('DIVIDE')))] : []),
    );
    const lines = o.flow?.lines ?? [];
    const draw = box(4, false, '종단도와 글',
      ...(lines.length > 1 ? [this.field('종단도를 그릴 줄기', this.select([['', uiFill('모두 {0}개', String(lines.length))], ...lines.map((l) => [o.nodes[l[0]!]!.v.id, `${o.nodes[l[0]!]!.v.name} ~ ${o.nodes[l.at(-1)!]!.v.name}`] as const)], this.line, (v) => ((this.line = v), this.render()), true))] : []),
      opt('가로 축척의 분모', 'hs', { least: 1 }),
      opt('세로 축척의 분모', 'vs', { least: 1 }),
      this.field('세로 기준 높이(m)', this.number(opts.hasBase ? opts.base : null, (v) => this.to((x) => void Object.assign(x.opts, { base: v ?? 0, hasBase: v === null ? 0 : 1 })), { empty: uiText('저절로') })),
      this.field('글자 높이(m)', this.number(opts.tall || null, (v) => this.to((x) => void (x.opts.tall = v ?? 0)), { least: 0.001, empty: plain(new SewerDraw(set).tall(o), 3) })),
      this.field('높이의 소수 자릿수', this.select(['1', '2', '3'].map((v) => [v, v] as const), String(opts.places), (v) => this.to((x) => void (x.opts.places = Number(v))), true)),
      h('div', { class: 'rq-row' }, this.button('선 더하기', () => this.run('ADD')), this.button('나가는 끝 바꾸기', () => this.run('OUT')), this.button('관로 풀기', () => this.run('FREE'))),
    );
    this.forms.replaceChildren(this.chosen(set, o, box), wrong, rule, soil, draw, this.words(set, o, box), more);
  }

  /** 간격마다 맨홀을 넣을 구간: 고른 것과 「고칠 구간」, 고른 것이 없으면 모두 */
  private gapLegs(set: Sewer, o: Own): Leg[] {
    const all = set.legs(o);
    const i = this.view === 'pipes' ? o.nodes.findIndex((n) => n.v.id === this.sel) : -1;
    if (!o.levels.legs.has(i) || this.scope === 'all') return all.map((x) => x.leg);
    const own = [i];
    if (this.scope === 'down') for (let x = o.flow?.out.get(i); x && o.levels.legs.has(x.b); x = o.flow?.out.get(x.b)) own.push(x.b);
    return own.map((n) => o.levels.legs.get(n)!);
  }
  private wrong(set: Sewer, o: Own, box: (i: number, on: boolean, title: string, ...kids: HTMLElement[]) => HTMLElement): HTMLElement {
    const list = o.flow ? this.faults(set, o) : [];
    return list.length ? box(1, true, '어긋난 것', ...list) : h('details', { hidden: true });
  }
  /** 고른 구간이나 맨홀의 값 */
  private chosen(set: Sewer, o: Own, box: (i: number, on: boolean, title: string, ...kids: HTMLElement[]) => HTMLElement): HTMLElement {
    const i = o.nodes.findIndex((n) => n.v.id === this.sel);
    const n = o.nodes[i];
    if (!n || !o.flow) return h('details', { hidden: true });
    const { id } = n.v;
    const hole = (label: string, key: 'ground' | 'drop', empty: string): HTMLElement => this.field(label, this.number(n.v[key], (v) => this.to((x) => void x.nodes.filter((y) => y.v.id === id).forEach((y) => (y.v[key] = v))), { empty }));
    if (this.view === 'holes') {
      const head = !o.flow.into.get(i)?.length;
      const kids = [
        this.field('맨홀의 번호', this.name(o, n)),
        hole('땅의 높이(m)', 'ground', n.read && n.z !== null ? uiFill('지반에서 {0}', fixed(n.z, o.opts.places)) : uiText('모름')),
        ...(head || !o.levels.legs.has(i) ? [] : [hole('단차(m)', 'drop', plain(o.opts.drop, 3))]),
        ...(head && o.levels.legs.has(i) ? [this.field('처음 관 바닥의 높이(m)', this.end(o, i, 'up'))] : []),
        h('div', { class: 'rq-row' }, this.button('도면에서 옮기기', () => this.run('MOVE'))),
      ];
      return box(0, true, uiText('고른 맨홀'), h('p', {}, own(n.v.name)), ...kids);
    }
    const leg = o.levels.legs.get(i);
    if (!leg) return h('details', { hidden: true });
    const put = (to: Partial<Pipe>): void => ((scope) => this.to((x) => ((j) => j >= 0 && spread(x, j, scope, to))(x.nodes.findIndex((y) => y.v.id === id))))(this.scope);
    return box(0, true, uiText('고른 구간'),
      h('p', {}, own(set.spanName(o, leg.span))),
      this.field('고칠 구간', this.select(Object.entries(SCOPE), this.scope, (v) => ((this.scope = v as keyof typeof SCOPE), this.render()))),
      this.field('관의 안지름(mm)', this.number(leg.pipe.d, (v) => put({ d: v! }), { least: 1 })),
      this.field('관의 두께(mm)', this.number(leg.pipe.t, (v) => put({ t: v! }), { least: 0 })),
      this.field('관의 기울기', this.slope(leg.pipe.slope, o, (v) => put({ slope: v }), slopeText(o.opts.slope, o.opts.unit))),
      this.field('위 관 바닥(m). 이 구간만', this.end(o, i, 'up')),
      this.field('아래 관 바닥(m). 이 구간만', this.end(o, i, 'down')),
    );
  }
  /** 사람이 정하는 관 바닥의 높이. 비우면 셈한 것 */
  private end(o: Own, i: number, key: 'up' | 'down'): HTMLInputElement {
    const leg = o.levels.legs.get(i)!;
    const { id } = o.nodes[i]!.v;
    return this.number(leg.pipe[key], (v) => this.to((x) => void x.nodes.filter((y) => y.v.id === id).forEach((y) => (y.v[key] = v))), { empty: leg[key] === null ? uiText('모름') : fixed(leg[key]!, o.opts.places) });
  }

  /** 도면에 이미 적힌 글과 견준 것 */
  private words(set: Sewer, o: Own, box: (i: number, on: boolean, title: string, ...kids: HTMLElement[]) => HTMLElement): HTMLElement {
    if (!o.flow) return h('details', { hidden: true });
    const w = this.written;
    const p = (text: string, cls = ''): HTMLElement => h('p', cls ? { class: cls } : {}, own(text));
    const WHAT = { d: '관경', long: '길이', slope: '관의 기울기', ground: '지반고', low: '관저고' } as const;
    const mine = w?.differs.filter((d) => d.own === o) ?? [];
    const fill = w ? [...w.fill].filter(([n, v]) => o.nodes.includes(n) && (Object.keys(v) as (keyof typeof v)[]).some((k) => n.v[k] !== v[k])).length : 0;
    const key = 'said';
    const shown = this.all.has(key) ? mine : mine.slice(0, PAGE);
    return box(5, false, '도면에 적힌 글과 견주기',
      h('p', { class: 'dim' }, '「Ø300 L=25.0 S=5\u2030」과 「GL 12.35 / IL 10.90」처럼 적힌 글을 읽어 셈과 견줍니다. 앱이 넣은 글은 뺍니다.'),
      h('div', { class: 'rq-row' }, this.button('적힌 글 읽기', () => ((this.written = set.written()), this.render())), ...(fill && !this.app.viewOnly ? [this.button(uiFill('적힌 값으로 {0}곳 채우기', String(fill)), () => this.run('FILL'))] : [])),
      ...(w ? [p(uiFill('적힌 값 {0}개를 읽었고 {1}개가 셈과 다릅니다.', String(w.seen), String(w.differs.length)), w.differs.length ? 'bad' : '')] : []),
      ...shown.map((d) => h('div', { class: 'rq-said' }, h('button', { type: 'button', translate: 'no', 'aria-pressed': String(this.spot === d.at), onclick: () => this.point(set, d.at, true) }, d.text.slice(0, 60)), ' ', own(`${uiText(WHAT[d.what])}: ${uiFill('적힌 것 {0}, 셈 {1}', d.said, d.now)}`))),
      ...(shown.length < mine.length ? [h('button', { type: 'button', class: 'btn', onclick: () => (this.all.add(key), this.render()) }, uiFill('{0}개 더 보기', String(mine.length - shown.length)))] : []),
      ...(w?.unsure.length ? [p(uiFill('어느 관이나 맨홀의 글인지 모르는 것 {0}개: {1}', String(w.unsure.length), w.unsure.slice(0, 3).map((x) => x.text.slice(0, 40)).join(' · ')), 'bad')] : []),
    );
  }

  private save(set: Sewer, o: Own, kind: 'csv' | 'xlsx'): void {
    const holes = this.view === 'holes';
    const rows = holes ? set.holeRows(o, uiText) : set.pipeRows(o, uiText);
    const sheet = set.csv(rows);
    const name = uiFill(holes ? '{0}_맨홀' : '{0}_관로구간', baseName(set.st.saveName));
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
    const cols = new Set(sheet.columns.flatMap((_, i) => (i && (holes || i !== 3) ? [i] : [])));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i ? 16 : 22)), rows[0]![0]!, { cols, places: o.opts.places }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`));
  }

  // --- 화면 -------------------------------------------------------------------------------

  private pick(set: Sewer, o: Own, i: number, faulty: boolean): void {
    const { id } = o.nodes[i]!.v;
    if (faulty) this.view = 'pipes';
    this.sel = this.sel === id && !faulty ? '' : id;
    this.spot = null;
    this.render();
    if (!this.sel) return;
    const leg = this.view === 'pipes' ? o.levels.legs.get(i) : undefined;
    const pts = (leg?.span.pts ?? [o.nodes[i]!.p]).map(set.away);
    this.frame(set, pts, leg ? 5 : 15);
    // 고른 줄의 칸이 보이게
    this.forms.querySelector('details:not([hidden])')?.scrollIntoView?.({ block: 'nearest' });
  }
  private point(set: Sewer, at: Vec2, drawn = false): void {
    const same = this.spot?.x === at.x && this.spot.y === at.y;
    [this.spot, this.drawnSpot] = [same ? null : at, drawn];
    this.render();
    if (!same) this.frame(set, [drawn ? at : set.away(at)], 12);
  }
  /** 가리키는 자리가 도면 좌표인지 */
  private drawnSpot = false;
  private frame(set: Sewer, pts: readonly Vec2[], more: number): void {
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
        set.id ??= set.own[0]?.id ?? null;
        [this.written, this.spot, this.kept] = [null, null, null];
        // 도면이 바뀌었으면(명령 취소) 앞의 알림은 옛것이다
        this.result.hidden = true;
        this.render();
        void this.look(set);
      });
    const o = set.mine;
    if (!o) return;
    const [green, red] = dark ? ['#57d68d', '#ff8577'] : ['#1c7f45', '#c4342b'];
    const stroke = (pts: readonly Vec2[], color: string, wide: number): void => {
      g.beginPath();
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(((d) => W(d.x, d.y))(set.away(p))));
      [g.strokeStyle, g.lineWidth] = [color, wide];
      g.setLineDash([]);
      g.stroke();
    };
    const ring = (p: Vec2, color: string): void => {
      const q = W(p.x, p.y);
      g.beginPath();
      g.arc(q.x, q.y, 12, 0, 2 * Math.PI);
      [g.strokeStyle, g.lineWidth] = [color, 2.5];
      g.setLineDash([]);
      g.stroke();
    };
    g.save();
    for (const [i, leg] of o.levels.legs) {
      const on = this.view === 'pipes' && o.nodes[i]!.v.id === this.sel;
      if (on || leg.faults.length) stroke(leg.span.pts, on ? green : red, on ? 4 : 2);
    }
    const n = this.view === 'holes' ? o.nodes.find((x) => x.v.id === this.sel) : undefined;
    if (n) ring(set.away(n.p), green);
    if (this.spot) ring(this.drawnSpot ? this.spot : set.away(this.spot), red);
    g.restore();
  }
}
