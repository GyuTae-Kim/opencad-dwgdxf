/**
 * 점 번호와 좌표표의 판과 화면의 그림(POINTSET — 803차). 셈과 도면에 넣기는 pointset.ts.
 *  - 점을 찍거나 고른 객체 · 도면층 · 블록에서 모으면 목록과 도면 위에 번호가 보인다. 「번호 넣기」를 누르기 전에는 도면이 바뀌지 않는다
 *  - 도면을 고치면 옮겨진 점과 달라진 표를 말한다. 「달라진 것 맞추기」를 눌러야 바뀐다
 *  - 잰 좌표를 들이면 번호로 짝지은 차를 한계를 넘은 것부터 보이고, 도면 위에 도면의 자리에서 잰 자리까지 선을 긋는다
 */
import { INSUNITS_NAMES } from '../core/units';
import { MODEL_SPACE } from '../core/model';
import { readXlsx, writeXlsx } from '../edit/util/xlsx';
import { decodeScript } from '../edit/script/reader';
import { type Col, columnsOf, commaText, readRows, rowsOf } from '../edit/points/files';
import { type Pt, drawn, fixed, readAngle } from '../edit/points/frame';
import type { Order } from '../edit/points/names';
import type { App, CommandContext } from './app';
import { baseName, download } from './export';
import { errText } from './filetext';
import { nameOrder } from './nameorder';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import type { PointKind } from './pointgather';
import { BASES, type Base, type Lot, type Pin, type PointSet, UNITS, pointsOf } from './pointset';
import { parseCsv } from './titleset';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';

const STYLE = `
.pt-panel{position:absolute;top:40px;right:8px;z-index:5;display:flex;flex-direction:column;width:min(360px,calc(100% - 16px));max-height:calc(100% - 130px);cursor:default;border:1px solid var(--border-soft);border-radius:8px;background:var(--bg-panel);box-shadow:0 8px 24px rgba(0,0,0,.4);color:var(--text);font-size:12.5px;user-select:none;-webkit-user-select:none;overflow:hidden}
.pt-panel[hidden],.pt-panel [hidden]{display:none!important}
.pt-head{display:flex;align-items:center;gap:6px;padding:4px 4px 4px 10px;border-bottom:1px solid var(--border)}
.pt-head h2{flex:1;margin:0;font-size:13px;font-weight:600}
.pt-head button{display:inline-flex;align-items:center;justify-content:center;min-width:30px;min-height:30px;padding:0;border:0;border-radius:4px;background:transparent;color:inherit;cursor:pointer}
.pt-head svg{width:18px;height:18px}
.pt-main{flex:0 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain}
.pt-said{padding:6px 10px;border-bottom:1px solid var(--border);line-height:1.45;overflow-wrap:anywhere}
.pt-said p,.pt-box p{margin:0 0 3px;line-height:1.45;overflow-wrap:anywhere}
.pt-panel .dim{color:var(--text-dim)}
.pt-panel .bad{color:var(--danger)}
.pt-box{padding:0 10px;border-bottom:1px solid var(--border)}
.pt-box summary{min-height:30px;align-content:center;font-weight:600;cursor:pointer}
.pt-box[open]{padding-bottom:8px}
.pt-field{display:flex;align-items:center;gap:8px;margin:4px 0}
.pt-field>span{flex:1;min-width:0}
.pt-panel :is(select,input:not([type=checkbox])){box-sizing:border-box;min-height:28px;padding:0 6px;background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:4px;font:inherit}
.pt-field :is(select,input:not([type=checkbox])){width:150px;min-width:0}
.pt-field.two :is(select,input:not([type=checkbox])){width:88px}
.pt-check{display:flex;align-items:center;gap:8px;min-height:28px;cursor:pointer}
.pt-check input{flex:none;width:16px;height:16px;margin:0;accent-color:var(--accent)}
.pt-row{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}
.pt-row .btn{flex:0 1 auto}
.pt-list{margin:0;padding:0;list-style:none}
.pt-list li{display:grid;grid-template-columns:70px 1fr auto;gap:2px 6px;align-items:center;padding:4px 0;border-top:1px solid var(--border)}
.pt-list input{width:100%;min-width:0}
.pt-list .at{min-height:28px;padding:0 4px;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;font-variant-numeric:tabular-nums;text-align:start;overflow-wrap:anywhere;cursor:pointer}
.pt-list .note{grid-column:2}
.pt-list .off{min-width:28px;min-height:28px;padding:0;border:0;border-radius:4px;background:transparent;color:inherit;cursor:pointer}
.pt-list .off svg{width:16px;height:16px}
.pt-list .why{grid-column:2/4;font-size:11.5px}
.pt-scroll{overflow-x:auto;overscroll-behavior:contain}
.pt-scroll table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
.pt-scroll :is(td,th){padding:3px 6px;border-bottom:1px solid var(--border);text-align:end;white-space:nowrap}
.pt-scroll :is(td,th):first-child{text-align:start}
.pt-scroll td button{min-height:26px;padding:0 4px;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;text-decoration:underline;cursor:pointer}
.pt-acts{display:flex;flex-wrap:wrap;gap:4px;padding:6px 8px 8px;border-top:1px solid var(--border)}
.pt-panel button:not(.btn):hover{background:var(--bg-hover)}
.pt-panel :is(button,input,select,summary):focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
@media (pointer:coarse){.pt-head button,.pt-list .off{min-width:40px;min-height:40px}.pt-check,.pt-box summary,.pt-list .at,.pt-scroll td button{min-height:40px}.pt-panel :is(select,input:not([type=checkbox])){min-height:36px;font-size:16px}.pt-acts button,.pt-row .btn{min-height:40px}}
@media (max-width:599.98px){.pt-panel{top:6px;left:8px;right:8px;width:auto;max-height:52%}}
@media (max-height:479.98px) and (min-width:600px){.pt-panel{top:4px;right:4px;width:320px;max-height:calc(100% - 8px)}}
@media (max-width:599.98px),(max-height:479.98px){.pt-panel.asking :is(.pt-acts,.pt-main>:not(.pt-said)){display:none}}
`;

const KIND_NAME: Record<PointKind, string> = { block: '블록의 자리', center: '원과 호의 가운데', vertex: '폴리선의 귀', end: '선의 끝', node: '점 객체' };
const ORDER_NAME: Record<Order, string> = { rows: '위에서부터 줄마다', cols: '왼쪽부터 칸마다', pick: '고른 차례(폴리선은 그린 차례)' };
const BASE_NAME: Record<Base, string> = { world: '표준좌표(WCS)', ucs: '사용자 좌표(UCS)', point: '기준점과 북쪽', two: '두 점에 맞춤' };
const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
/** 목록에 한 번에 보이는 줄. 나머지는 「더 보기」로 끝까지 */
const PAGE = 100;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);

const panels = new WeakMap<App, PointPanel>();

/** POINTSET: arg는 판의 단추가 준다 — PICK 찍기, ADD 객체에서, A · B 기준점, PUT 번호 넣기, T 표 넣기, SHOTS 잰 점 넣기 */
export async function pointSet(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new PointPanel(app);
  panels.set(app, panel);
  const what = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  // 도면에서 점이나 자리를 찍는 동안에는 작은 화면에서 판을 접는다
  const ask = async (run: () => Promise<void>): Promise<void> => {
    panel.asking(true);
    try {
      await run();
    } finally {
      panel.asking(false);
    }
  };
  if (what === 'T') return ask(() => panel.table(ctx));
  if (st.space !== MODEL_SPACE) await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  if (app.active !== st || st.space !== MODEL_SPACE || ctx.signal?.aborted) return;
  const set = pointsOf(app, st);
  const chosen = what ? [] : [...st.selection];
  if (!what) panel.show(set);
  if (chosen.length) {
    app.clearSelection();
    return panel.added(set.addFrom(chosen));
  }
  if (what === 'PUT') return panel.put(ctx);
  if (what === 'SHOTS') return panel.shots(ctx);
  if (what)
    await ask(async () => {
      if (what === 'PICK') return panel.pick(ctx, set);
      if (what === 'ADD') {
        const list = await ctx.getSelection('번호를 달 객체 선택:');
        if (list.length && app.active === st && !ctx.signal?.aborted) panel.added(set.addFrom(list));
      } else if (what === 'A' || what === 'B') {
        const r = await ctx.getPoint(what === 'A' ? '도면의 기준점 지정:' : '도면의 둘째 점 지정:');
        if ('point' in r && app.active === st) panel.based(what === 'A' ? { a: { x: r.point.x, y: r.point.y } } : { b: { x: r.point.x, y: r.point.y } });
      }
    });
}

class PointPanel {
  private el: HTMLElement | null = null;
  private set: PointSet | null = null;
  private offBack: () => void = () => {};
  private main!: HTMLElement;
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'pt-said' });
  private readonly forms = h('div', {});
  private readonly points = h('details', { class: 'pt-box', open: true }) as HTMLDetailsElement;
  private readonly lots = h('details', { class: 'pt-box', open: true, hidden: true }) as HTMLDetailsElement;
  private readonly files = h('details', { class: 'pt-box' }) as HTMLDetailsElement;
  private readonly gaps = h('div', {});
  private readonly acts = h('div', { class: 'pt-acts' });
  /** 보이는 줄의 수 */
  private most = { points: PAGE, gaps: PAGE };
  /** 넣을 표 */
  private key = 'points';
  /** 도면의 표 가운데 지금과 다른 것의 수 */
  private old = 0;
  private busy = false;

  constructor(private readonly app: App) {}

  // --- 여닫기 ---------------------------------------------------------------------

  private build(): HTMLElement {
    if (!document.getElementById('pt-style')) document.head.append(h('style', { id: 'pt-style' }, STYLE));
    this.main = h('div', { class: 'pt-main' }, this.said, this.forms, this.points, this.lots, this.files);
    const el = h('section', { class: 'pt-panel', 'aria-label': '점 번호와 좌표표' }, h('div', { class: 'pt-head' }, h('h2', {}, '점 번호와 좌표표'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), this.main, this.acts);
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
    el.closest('#app')?.addEventListener('languagechange', () => this.set && this.whole());
    return el;
  }

  show(set: PointSet): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.old, this.most] = [0, { points: PAGE, gaps: PAGE }];
    this.set = set;
    this.el.hidden = false;
    this.result.hidden = true;
    this.app.view.overlay.points = (q) => this.paint(q);
    this.whole();
    this.el.querySelector<HTMLElement>('.pt-row button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.points = null;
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

  // --- 명령에서 부르는 것 ---------------------------------------------------------------

  added({ added, same }: { added: number; same: number }): void {
    this.lists();
    this.tell([uiFill('점 {0}개를 넣었습니다.', String(added)), ...(same ? [uiFill('이미 있는 자리의 점 {0}개는 넣지 않았습니다.', String(same))] : [])].join(' '));
  }
  async pick(ctx: CommandContext, set: PointSet): Promise<void> {
    this.show(set);
    for (let n = 0; ; n++) {
      const r = await ctx.getPoint(n ? '번호를 달 다음 점 지정 <마침>:' : '번호를 달 점 지정:');
      if (!('point' in r) || this.app.active !== set.st || ctx.signal?.aborted) return;
      this.added(set.addPoint(r.point, r.z ?? 0, r.snap?.on?.[0]));
    }
  }
  based(to: { a: Pt } | { b: Pt }): void {
    this.set?.set({ how: to });
    this.whole();
  }
  async put(ctx: CommandContext): Promise<void> {
    const { set } = this;
    if (!set || this.busy) return;
    this.busy = true;
    try {
      const r = await set.put(ctx);
      this.lists();
      this.tell([
        ...(r.fresh ? [uiFill('번호 {0}개를 도면에 넣었습니다.', String(r.fresh))] : []),
        ...(r.fixed ? [uiFill('번호 {0}개를 맞췄습니다.', String(r.fixed))] : []),
        ...(r.gone ? [uiFill('없어진 점의 번호 {0}개를 지웠습니다.', String(r.gone))] : []),
        ...(r.tables ? [uiFill('표 {0}개를 맞췄습니다.', String(r.tables))] : []),
        ...(r.held ? [uiFill('잠긴 도면층의 것 {0}개는 바꾸지 못했습니다.', String(r.held))] : []),
        uiText(r.fresh + r.fixed + r.gone + r.tables ? '명령 취소 한 번으로 되돌립니다.' : '바꿀 것이 없습니다.'),
      ].join(' '));
    } finally {
      this.busy = false;
    }
  }
  async table(ctx: CommandContext): Promise<void> {
    const { set } = this;
    if (!set || this.app.active !== set.st) return ctx.print('먼저 POINTSET으로 점을 넣으십시오.', 'err');
    if (set.late) set.load();
    const done = await set.insertTable(ctx, this.key);
    if (this.set !== set) return;
    this.lists();
    if (done) this.tell(uiText('표를 넣었습니다. 도면을 고친 뒤 「달라진 것 맞추기」를 누르면 함께 맞춥니다.'));
  }
  shots(ctx: CommandContext): void {
    const { set } = this;
    if (!set?.gaps) return ctx.print('먼저 잰 좌표를 들이십시오.', 'err');
    const r = set.putShots(ctx);
    this.lists();
    if (r.held) return this.tell(uiFill('앞서 넣은 잰 점 {0}개가 잠긴 도면층에 있어 바꾸지 못했습니다.', String(r.held)), true);
    if (r.put) this.tell([uiFill('잰 점 {0}개를 도면에 넣었습니다.', String(r.put)), ...(r.was ? [uiFill('같은 파일에서 앞서 넣은 {0}개는 지웠습니다.', String(r.was))] : []), ...(r.faint ? [uiText('점이 작게 보이면 PTYPE으로 점 모양을 바꾸십시오.')] : []), uiText('명령 취소 한 번으로 되돌립니다.')].join(' '));
  }
  private insert(key: string): void {
    this.key = key;
    void this.app.run('POINTSET', 'T');
  }

  // --- 고르는 칸 -------------------------------------------------------------------

  private button(label: string, onclick: () => void, main = false): HTMLButtonElement {
    return h('button', { type: 'button', class: main ? 'btn primary' : 'btn', onclick }, label) as HTMLButtonElement;
  }
  private field(label: string, ...controls: HTMLElement[]): HTMLElement {
    return h(controls.length > 1 ? 'div' : 'label', { class: controls.length > 1 ? 'pt-field two' : 'pt-field' }, h('span', {}, label), ...controls);
  }
  private select(list: readonly (readonly [string, string, boolean?])[], value: string, change: (v: string) => void): HTMLSelectElement {
    const s = h('select', {}, ...list.map(([v, t, keep]) => h('option', { value: v, ...(keep ? { translate: 'no' } : {}) }, t))) as HTMLSelectElement;
    s.value = value;
    s.addEventListener('change', () => change(s.value));
    return s;
  }
  private check(label: string, on: boolean, change: (on: boolean) => void): HTMLElement {
    const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
    box.checked = on;
    box.addEventListener('change', () => change(box.checked));
    return h('label', { class: 'pt-check' }, box, h('span', {}, label));
  }
  /** 글 칸. take가 거짓을 답하면 앞의 값으로 되돌리고 까닭을 말한다 */
  private input(value: string, take: (s: string) => boolean, why: string, more: Record<string, string> = {}): HTMLInputElement {
    const i = h('input', { type: 'text', value, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', ...more }) as HTMLInputElement;
    let had = value;
    i.addEventListener('change', () => {
      if (take(i.value)) had = i.value;
      else {
        i.value = had;
        this.tell(uiText(why), true);
      }
    });
    return i;
  }
  private number(value: number, take: (v: number) => void, test: (v: number) => boolean, why: string, more: Record<string, string> = {}): HTMLInputElement {
    return this.input(String(value), (s) => ((v) => (test(v) ? (take(v), true) : false))(parseDecimal(s)), why, { inputmode: 'decimal', ...more });
  }

  /** 고르는 칸들까지 새로 짓는다 */
  private whole(): void {
    const { set } = this;
    if (!set) return;
    const { how, cfg } = set;
    const cfgTo = (to: Partial<PointSet['cfg']>): void => {
      set.set({ cfg: to });
      this.lists();
    };
    const howTo = (to: Partial<PointSet['how']>, forms = false): void => {
      set.set({ how: to });
      if (forms) this.whole();
      else this.lists();
    };
    const open = [...this.forms.querySelectorAll('details')].map((d) => d.open);
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'pt-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);

    // 점 넣기
    const by = h('select', { 'aria-label': '도면층이나 블록' }, h('option', { value: '' }, '도면층이나 블록 고르기')) as HTMLSelectElement;
    const fill = (): void => {
      const { layers, blocks } = set.choices();
      const group = (label: string, what: string, list: readonly [string, number][]): HTMLElement[] => (list.length ? [h('optgroup', { label: uiText(label), translate: 'no' }, ...list.map(([n, c]) => h('option', { value: `${what}\n${n}`, translate: 'no' }, `${n} (${c})`)))] : []);
      by.replaceChildren(h('option', { value: '' }, '도면층이나 블록 고르기'), ...group('블록', 'block', blocks), ...group('도면층', 'layer', layers));
    };
    // 도면 전체를 훑는 일이라 처음 누를 때 센다
    for (const t of ['focus', 'pointerdown']) by.addEventListener(t, () => by.options.length > 1 || fill(), { passive: true });
    const kinds = (Object.keys(KIND_NAME) as PointKind[]).map((k) => this.check(KIND_NAME[k], cfg.kinds.includes(k), (on) => (cfgTo({ kinds: (Object.keys(KIND_NAME) as PointKind[]).filter((x) => (x === k ? on : set.cfg.kinds.includes(x))) }), by.replaceChildren(by.options[0]!))));
    const add = box(0, true, '점 넣기',
      h('div', { class: 'pt-row' }, this.button('점 찍기', () => void this.app.run('POINTSET', 'PICK')), this.button('객체에서 고르기', () => void this.app.run('POINTSET', 'ADD'))),
      h('div', { class: 'pt-field' }, by, this.button('모두 넣기', () => {
        const [what, name] = by.value.split('\n');
        if (!name) return this.tell(uiText('도면층이나 블록을 먼저 고르십시오.'), true);
        this.added(set.addBy(what as 'layer', name));
      })),
      ...kinds,
      this.check('블록과 외부 참조 안까지', cfg.inner, (on) => (cfgTo({ inner: on }), by.replaceChildren(by.options[0]!))),
      this.field('한자리로 볼 거리(도면 단위)', this.number(cfg.same, (v) => cfgTo({ same: v }), (v) => v > 0, '0보다 큰 수를 넣으십시오. 앞의 값으로 두었습니다.')),
    );

    // 번호
    const whole = '0 이상의 정수를 넣으십시오. 앞의 값으로 두었습니다.';
    const names = box(1, true, '번호',
      this.field('앞글자', this.input(cfg.prefix, (s) => (cfgTo({ prefix: s.trim() }), true), '')),
      this.field('시작 번호와 자릿수', this.number(cfg.start, (v) => cfgTo({ start: v }), (v) => Number.isInteger(v) && v >= 0 && v < 1e9, whole, { 'aria-label': '시작 번호' }), this.number(cfg.digits, (v) => cfgTo({ digits: v }), (v) => Number.isInteger(v) && v >= 1 && v <= 8, '자릿수는 1 ~ 8입니다. 앞의 값으로 두었습니다.', { 'aria-label': '자릿수' })),
      this.field('차례', this.select(Object.entries(ORDER_NAME), cfg.order, (v) => cfgTo({ order: v as Order }))),
      h('div', { class: 'pt-row' }, this.button('모두 다시 매기기', () => (set.renumber(), this.lists())), this.button('이 앞글자만 다시 매기기', () => (set.renumber(false), this.lists()))),
      this.field('번호의 글자 높이(도면 단위)', this.input(cfg.height ? String(cfg.height) : '', (s) => ((v) => (!s.trim() || v > 0 ? (cfgTo({ height: s.trim() ? v : 0 }), true) : false))(parseDecimal(s)), '0보다 큰 수를 넣으십시오. 앞의 값으로 두었습니다.', { inputmode: 'decimal', placeholder: fixed(set.height, 3).replace(/\.?0+$/, '') })),
      this.field('도면층', this.input(cfg.layer, (s) => (s.trim() ? (cfgTo({ layer: s.trim() }), true) : false), '도면층의 이름을 넣으십시오.')),
    );

    // 좌표
    const place = (which: 'a' | 'b'): HTMLElement[] => {
      const [real, at] = [which === 'a' ? how.A : how.B, how[which]];
      const both = { x: real?.x ?? NaN, y: real?.y ?? NaN };
      const one = (axis: 'x' | 'y', label: string): HTMLInputElement =>
        this.input(Number.isFinite(both[axis]) ? String(both[axis]) : '', (s) => {
          const v = parseDecimal(s);
          if (!Number.isFinite(v)) return false;
          both[axis] = v;
          if (Number.isFinite(both.x) && Number.isFinite(both.y)) howTo(which === 'a' ? { A: { ...both } } : { B: { ...both } });
          return true;
        }, '숫자를 입력하십시오.', { inputmode: 'decimal', placeholder: label, 'aria-label': `${uiText(which === 'a' ? '기준점의 실제 좌표' : '둘째 점의 실제 좌표')} ${label}`, translate: 'no' });
      const two = how.ne ? [one('y', 'N'), one('x', 'E')] : [one('x', 'X'), one('y', 'Y')];
      return [
        h('div', { class: 'pt-row' }, this.button(which === 'a' ? '도면에서 기준점 찍기' : '도면에서 둘째 점 찍기', () => void this.app.run('POINTSET', which.toUpperCase())), own(at ? `${fixed(at.x, 3)}, ${fixed(at.y, 3)}` : uiText('아직 찍지 않음'), 'dim')),
        this.field(which === 'a' ? '기준점의 실제 좌표' : '둘째 점의 실제 좌표', ...two),
      ];
    };
    const { mm } = set;
    const coords = box(2, false, '좌표',
      this.field('좌표계', this.select(BASES.map((b) => [b, BASE_NAME[b]] as const), how.base, (v) => {
        if (v === 'ucs') set.takeUcs();
        else set.set({ how: { base: v as Base } });
        this.whole();
      })),
      ...(how.base === 'ucs' ? [h('div', { class: 'pt-row' }, this.button('지금 UCS로', () => (set.takeUcs(), this.whole())), own(`${fixed(how.ucs.x, 3)}, ${fixed(how.ucs.y, 3)} · ${fixed((how.ucs.turn * 180) / Math.PI, 3)}\u00b0`, 'dim'))] : []),
      ...(how.base === 'point' || how.base === 'two' ? place('a') : []),
      ...(how.base === 'two' ? place('b') : []),
      ...(how.base === 'point' ? [this.field('도면의 위쪽이 북에서 시계 방향으로 돈 각', this.input(how.north, (s) => readAngle(s) !== null && (howTo({ north: s.trim() }), true), '각을 12.5나 12°30\'00" 꼴로 넣으십시오.'))] : []),
      this.field('적는 차례', this.select([['ne', 'N · E', true], ['xy', 'X · Y', true]], how.ne ? 'ne' : 'xy', (v) => howTo({ ne: v === 'ne' }, true))),
      this.field('변의 방향', this.select([['az', '방위각(북에서 시계 방향)'], ['quad', 'N 45°10\'20" E', true]], how.quad ? 'quad' : 'az', (v) => howTo({ quad: v === 'quad' }))),
      this.field('단위와 소수 자릿수', this.select(UNITS.filter((u) => mm || !u).map((u) => [String(u), u ? `${INSUNITS_NAMES[u]!.abbr}${u === 21 ? ' (US)' : ''}` : uiText('도면 단위'), true] as const), String(mm ? how.unit : 0), (v) => howTo({ unit: Number(v) })), this.number(how.places, (v) => howTo({ places: v }), (v) => Number.isInteger(v) && v >= 0 && v <= 6, '자릿수는 0 ~ 6입니다. 앞의 값으로 두었습니다.', { 'aria-label': '소수 자릿수' })),
      ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', uiText('모름'), true], ...[4, 5, 6, 1, 2].map((u): [string, string, boolean] => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr, true])], String(cfg.mm), (v) => {
        set.set({ cfg: { mm: Number(v) }, how: { unit: Number(v) ? set.how.unit || 6 : 0 } });
        set.load();
        this.whole();
      }))]),
      this.check('높이(Z)도 적기', how.z, (on) => howTo({ z: on }, true)),
      ...(how.z ? [this.field('도면의 높이 0의 실제 높이', this.number(how.rise, (v) => howTo({ rise: v }), Number.isFinite, '숫자를 입력하십시오.'))] : []),
    );
    this.forms.replaceChildren(add, names, coords);
    this.filesBox();
    this.lists();
  }

  // --- 목록 -----------------------------------------------------------------------

  private lists(): void {
    const { set } = this;
    if (!set) return;
    const f = set.frame;
    const { fresh, moved, edited, gone } = set.pending;
    const alive = set.alive();
    const p = (text: string, cls = '', ...more: Node[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const { fit } = set;
    const twice = set.twice();
    const unit = set.unit && ` ${set.unit}`;
    this.said.replaceChildren(
      p([uiFill('점 {0}개', String(alive.length)), ...(fresh ? [uiFill('아직 넣지 않은 번호 {0}개', String(fresh))] : [])].join(' · ')),
      p(`${set.basis(uiText)} · ${set.axes.join(' · ')}${unit}`, 'dim'),
      ...(f ? [] : [p(uiText(set.how.base === 'two' ? '「좌표」에서 도면의 점 둘과 그 실제 좌표를 넣어야 좌표를 적을 수 있습니다.' : '「좌표」에서 기준점과 그 실제 좌표를 넣어야 좌표를 적을 수 있습니다.'), 'bad')]),
      ...(fit ? [p(uiFill('두 점을 맞춘 뒤 둘째 점에 남는 차 {0}, 두 점의 실제 거리 {1}', `${fixed(fit.gap, set.how.places)}${unit}`, `${fixed(fit.real, set.how.places)}${unit}`), Math.abs(fit.gap) > fit.real / 1000 ? 'bad' : 'dim')] : []),
      ...(fit && Math.abs(fit.gap) > fit.real / 100 ? [p(uiText('두 거리가 1%보다 많이 다릅니다. 점을 바꿔 찍었거나 N과 E, 단위가 다르지 않은지 보십시오.'), 'bad')] : []),
      ...(moved || edited ? [p(uiFill('도면과 달라진 번호 {0}개', String(moved + edited)), 'bad')] : []),
      ...(gone ? [p(uiFill('점이 도면에서 없어진 번호 {0}개. 맞추면 지웁니다.', String(gone)), 'bad')] : []),
      ...(this.old ? [p(uiFill('도면에 넣은 표 {0}개가 지금과 다릅니다.', String(this.old)), 'bad')] : []),
      ...(twice.length ? [p(uiFill('두 번 쓴 번호: {0}', twice.slice(0, 20).join(', ') + (twice.length > 20 ? ' …' : '')), 'bad')] : []),
      ...(set.copies ? [p(uiFill('베껴진 번호 {0}개는 이 목록에 넣지 않았습니다.', String(set.copies)), 'dim')] : []),
      this.result,
    );
    this.pointList(set, f !== null);
    this.lotList(set);
    this.gapList(set);
    const change = moved + edited + gone + this.old;
    const at = [...this.acts.children].indexOf(document.activeElement as Element);
    const go = this.button(change ? '달라진 것 맞추기' : '번호 넣기', () => void this.app.run('POINTSET', 'PUT'), true);
    go.disabled = !(fresh + change);
    const table = this.button('좌표표 넣기', () => this.insert('points'));
    table.disabled = !alive.length || !f;
    this.acts.replaceChildren(go, table);
    if (at >= 0) [go, table].filter((b) => !b.disabled)[Math.min(at, go.disabled ? 0 : 1)]?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
    void this.checkTables(set);
  }
  /** 넣은 표가 지금과 다른지. 표의 말을 정하는 데 글꼴을 물어 뒤에 온다 */
  private async checkTables(set: PointSet): Promise<void> {
    const n = await set.lateTables().catch(() => 0);
    if (this.set !== set || n === this.old) return;
    this.old = n;
    this.lists();
  }

  private pointList(set: PointSet, ready: boolean): void {
    const f = set.frame;
    const more = set.pins.length - this.most.points;
    const row = (x: Pin): HTMLElement => {
      const r = ready && f ? set.row(x, f) : null;
      const at = r ? [...set.pair(r.p), ...(r.z === null ? [] : [fixed(r.z, set.how.places)])].join(', ') : '-';
      const why = x.state === 'moved' ? '도면에서 옮겨진 점' : x.state === 'gone' ? '도면에서 없어진 점' : x.edited ? '아직 도면에 적지 않은 고침' : '';
      return h('li', {},
        this.input(x.no, (s) => (s.trim() ? (set.edit(x, { no: s.trim() }), this.lists(), true) : false), '번호를 넣으십시오.', { 'aria-label': uiFill('{0}의 번호', x.no), translate: 'no' }),
        h('button', { type: 'button', class: 'at', translate: 'no', 'aria-label': uiFill('{0} 자리 보기', `${x.no} ${at}`), onclick: () => this.go(x.p) }, at),
        h('button', { type: 'button', class: 'off', title: uiText('빼기'), 'aria-label': uiFill('{0} 빼기', x.no), translate: 'no', html: icon('close2'), onclick: () => (set.remove([x]) ? this.lists() : this.tell(uiText('잠긴 도면층의 번호라 지우지 못했습니다.'), true)) }),
        this.input(x.note, (s) => (set.edit(x, { note: s.trim() }), this.lists(), true), '', { class: 'note', 'aria-label': uiFill('{0}의 설명', x.no), placeholder: uiText('설명'), translate: 'no' }),
        ...(why ? [h('span', { class: 'why bad' }, why)] : []));
    };
    const focus = this.mark(this.points);
    this.points.replaceChildren(
      h('summary', {}, own(uiFill('점 목록 {0}', String(set.pins.length)))),
      ...(set.pins.length ? [h('ul', { class: 'pt-list' }, ...set.pins.slice(0, this.most.points).map(row))] : [h('p', { class: 'dim' }, '점이 없습니다. 「점 찍기」나 「객체에서 고르기」로 넣으십시오.')]),
      ...(more > 0 ? [this.button(uiFill('{0}개 더 보기', String(more)), () => ((this.most.points += 10 * PAGE), this.pointList(set, ready)))] : []),
      ...(set.pins.length ? [h('div', { class: 'pt-row' }, this.button('모두 빼기', () => ((n) => (this.lists(), this.tell(uiFill('점 {0}개를 뺐습니다. 도면에 넣은 번호는 명령 취소로 되돌립니다.', String(n)))))(set.remove(set.pins))))] : []),
    );
    focus();
  }
  /** 다시 지은 뒤 초점을 같은 이름의 칸에 돌려준다 */
  private mark(box: HTMLElement): () => void {
    const el = document.activeElement;
    const name = el instanceof HTMLElement && box.contains(el) ? el.getAttribute('aria-label') : null;
    return () => void (name && [...box.querySelectorAll<HTMLElement>('[aria-label]')].find((x) => x.getAttribute('aria-label') === name)?.focus({ preventScroll: true }));
  }

  private lotList(set: PointSet): void {
    const focus = this.mark(this.lots);
    const named = (el: HTMLSelectElement, label: string): HTMLSelectElement => (el.setAttribute('aria-label', label), el);
    this.lots.hidden = !set.lots.length;
    const { places } = set.how;
    const unit = set.unit && ` ${set.unit}`;
    const one = (l: Lot, i: number): HTMLElement[] => {
      const { border } = l;
      const [, ...rows] = [null, ...set.lotRows(l, uiText)];
      const off = Math.abs(border.area - border.real);
      const step = 0.5 * 10 ** -Math.min(places, 4);
      return [
        h('p', {}, own(`${l.pins[0]!.no} - ${l.pins.at(-1)!.no} · ${l.layer}`)),
        ...(border.crossed ? [h('p', { class: 'bad' }, '변이 서로 가로질러 넓이가 맞지 않습니다.')] : []),
        h('p', { class: 'dim' }, own(uiFill('넓이 {0}, 닫힘의 차 {1}', `${fixed(border.area, Math.min(places, 4))}${set.unit && ` ${set.unit}\u00b2`}`, `${fixed(border.miss, places)}${unit}`))),
        ...(off > step ? [h('p', { class: 'dim' }, own(uiFill('도면의 넓이는 {0}입니다. 좌표의 자릿수를 늘리면 차가 줄어듭니다.', fixed(border.real, Math.min(places, 4)))))] : []),
        h('div', { class: 'pt-field two' }, h('span', {}, '첫 귀와 도는 방향'),
          named(this.select(l.pins.map((x) => [String(x.id), x.no, true] as const).sort(([, a], [, b]) => nameOrder(a, b)), String(l.pins[0]!.id), (v) => (set.turn(l, { first: l.pins.find((x) => String(x.id) === v)! }), this.lists())), uiFill('경계 {0}의 첫 귀', String(i + 1))),
          named(this.select([['cw', '시계 방향'], ['ccw', '반시계 방향']], l.cw ? 'cw' : 'ccw', (v) => (set.turn(l, { cw: v === 'cw' }), this.lists())), uiFill('경계 {0}의 도는 방향', String(i + 1)))),
        h('details', {}, h('summary', {}, '변마다 보기'), this.tableOf(rows as string[][], uiFill('경계 {0}의 변', String(i + 1)))),
        h('div', { class: 'pt-row' }, h('button', { type: 'button', class: 'btn', 'aria-label': `${uiText('경계표 넣기')} ${i + 1}`, translate: 'no', onclick: () => this.insert(`lot:${l.key}`) }, uiText('경계표 넣기')), h('button', { type: 'button', class: 'btn', 'aria-label': `${uiText('이 차례로 번호 매기기')} ${i + 1}`, translate: 'no', onclick: () => (set.renumberLot(l), this.lists()) }, uiText('이 차례로 번호 매기기'))),
      ];
    };
    this.lots.replaceChildren(h('summary', {}, own(uiFill('경계 {0}', String(set.lots.length)))), ...set.lots.flatMap(one));
    focus();
  }
  /** 첫 줄이 머리글인 표. go를 주면 첫 칸이 그 자리로 가는 단추다 */
  private tableOf(rows: readonly (readonly string[])[], label: string, look: (i: number) => { bad?: boolean; go?: () => void } = () => ({})): HTMLElement {
    const [head, ...body] = rows as string[][];
    return h('div', { class: 'pt-scroll', tabindex: '0', role: 'group', 'aria-label': label, translate: 'no' }, h('table', {}, h('thead', {}, h('tr', {}, ...head!.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, ...body.map((r, i) => {
      const { bad, go } = look(i);
      return h('tr', bad ? { class: 'bad' } : {}, ...r.map((c, k) => h('td', {}, !k && go ? h('button', { type: 'button', 'aria-label': uiFill('{0} 자리 보기', c), onclick: go }, c) : c)));
    }))));
  }

  // --- 파일 -----------------------------------------------------------------------

  private filesBox(): void {
    const { set } = this;
    if (!set) return;
    const cfgTo = (to: Partial<PointSet['cfg']>): void => (set.set({ cfg: to }), this.lists());
    const cols = h('datalist', { id: 'pt-cols' }, ...['PNEZD', 'PENZD', 'PNED', 'NEZPD', 'PNE'].map((v) => h('option', { value: v })));
    const file = h('input', { type: 'file', hidden: true, accept: '.csv,.txt,.tsv,.xyz,.xlsx' }) as HTMLInputElement;
    file.addEventListener('change', () => {
      const f = file.files?.[0];
      file.value = '';
      if (f) void this.take(set, f);
    });
    this.files.replaceChildren(
      h('summary', {}, '파일과 잰 좌표'),
      this.field('열의 차례(P 번호 · N · E · Z 높이 · D 설명)', this.input(set.cfg.cols, (s) => ((c) => !!c && (cfgTo({ cols: c.join('') }), true))(columnsOf(s)), 'P · N · E가 한 번씩 든 글을 넣으십시오. 예: PNEZD', { list: 'pt-cols', translate: 'no' })),
      cols,
      this.check('CSV에 머리글 넣기(측량기에 바로 넣을 파일이면 끄기)', set.cfg.head, (on) => cfgTo({ head: on })),
      h('div', { class: 'pt-row' }, this.button('CSV로 저장', () => this.save(set, 'csv')), this.button('엑셀로 저장', () => this.save(set, 'xlsx'))),
      this.field('잰 좌표의 허용 차(적는 단위)', this.number(set.cfg.limit, (v) => cfgTo({ limit: v }), (v) => v > 0, '0보다 큰 수를 넣으십시오. 앞의 값으로 두었습니다.')),
      h('div', { class: 'pt-row' }, this.button('잰 좌표 들이기…', () => file.click()), file),
      this.gaps,
    );
  }
  private save(set: PointSet, kind: 'csv' | 'xlsx'): void {
    const rows = set.rows();
    if (!rows.length) return this.tell(uiText(set.frame ? '적을 점이 없습니다.' : '먼저 좌표의 기준을 넣으십시오.'), true);
    const { columns, how, unit } = set;
    const u = unit ? ` (${unit})` : '';
    const head: Record<Col, string> = { P: uiText('번호'), N: (how.ne ? 'N' : 'Y') + u, E: (how.ne ? 'E' : 'X') + u, Z: `Z${u}`, D: uiText('설명') };
    const stem = baseName(set.st.saveName);
    const done = (n: number): void => this.tell(uiFill('점 {0}개를 파일로 냈습니다.', String(n)));
    if (kind === 'csv') {
      download(new Blob([commaText(rowsOf(rows, columns, how.places, set.cfg.head ? head : undefined), set.cfg.head)], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_좌표.csv', stem));
      return done(rows.length);
    }
    const nums = new Set(columns.flatMap((c, i) => ('NEZ'.includes(c) ? [i] : [])));
    void writeXlsx(rowsOf(rows, columns, how.places, head), columns.map((c) => (c === 'D' ? 30 : 16)), uiText('좌표표'), { cols: nums, places: how.places }).then((data) => {
      download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_좌표.xlsx', stem));
      done(rows.length);
    });
  }
  private async take(set: PointSet, file: File): Promise<void> {
    try {
      const data = /\.xls[xm]$/i.test(file.name) ? await readXlsx(file) : parseCsv(decodeScript(new Uint8Array(await file.arrayBuffer())).text);
      if (this.set !== set) return;
      const read = data && readRows(data, columnsOf(set.cfg.cols)!);
      if (!read?.rows.length) return this.tell(uiText('좌표를 읽지 못했습니다. 열의 차례를 확인하십시오.'), true);
      if (!set.frame) return this.tell(uiText('먼저 좌표의 기준을 넣으십시오.'), true);
      const g = set.take(file.name, read.rows, read.bad);
      this.most.gaps = PAGE;
      this.lists();
      this.tell(uiFill('{0}: 점 {1}개를 읽어 {2}개를 번호로 짝지었습니다.', file.name, String(read.rows.length), String(g.pairs.length)));
      if (this.files.open === false) this.files.open = true;
    } catch (e) {
      this.tell(`${uiText('파일을 읽지 못했습니다')}: ${errText(e)}`, true);
    }
  }

  private gapList(set: PointSet): void {
    const { gaps: g } = set;
    if (!g) return this.gaps.replaceChildren();
    const over = g.pairs.filter(set.over).length;
    const names = (l: readonly string[]): string => l.slice(0, 30).join(', ') + (l.length > 30 ? ` … (${l.length})` : '');
    const alive = set.alive();
    const p = (text: string, cls = ''): HTMLElement => h('p', cls ? { class: cls } : {}, own(text));
    const hint = g.hint ?? (g.twist.swap || g.twist.k !== 1 ? g.twist : null);
    const how = hint && [...(hint.swap ? [uiText('N과 E를 바꿈')] : []), ...(hint.k === 1 ? [] : [uiFill('{0}배', String(hint.k))])].join(' · ');
    const rows = set.gapRows(uiText);
    const more = g.pairs.length - this.most.gaps;
    const loose = g.pairs.filter((x) => x.loose);
    this.gaps.replaceChildren(
      p(uiFill('{0}: 짝지은 점 {1}개 가운데 한계를 넘은 점 {2}개', g.name, String(g.pairs.length), String(over)), over ? 'bad' : ''),
      ...(g.hint ? [p(uiFill('좌표가 통째로 어긋납니다. 이렇게 읽으면 맞습니다: {0}', how!), 'bad'), h('div', { class: 'pt-row' }, this.button('그렇게 읽기', () => (set.retwist(g.hint), this.lists())))] : []),
      ...(!g.hint && hint ? [p(uiFill('파일을 바꿔 읽었습니다: {0}', how!), 'dim'), h('div', { class: 'pt-row' }, this.button('파일 그대로 읽기', () => (set.retwist(null), this.lists())))] : []),
      ...(g.strange.length ? [p(uiFill('도면에 없는 번호: {0}', names(g.strange.map((r) => r.no))), 'bad')] : []),
      ...(g.missing.length ? [p(uiFill('재지 않은 번호: {0}', names(g.missing.map((i) => alive[i]!.no))))] : []),
      ...(g.twice.length ? [p(uiFill('파일에 두 번 넘게 나와 첫 줄만 쓴 번호: {0}', names(g.twice)), 'bad')] : []),
      ...(loose.length ? [p(uiFill('앞의 0이나 이음표가 달라 짝으로 본 번호: {0}', names(loose.map((x) => `${alive[x.i]!.no} = ${x.got.no}`))), 'dim')] : []),
      ...(g.bad.length ? [p(uiFill('좌표를 읽지 못한 줄: {0}', names(g.bad.map(String))), 'bad')] : []),
      ...(g.pairs.length ? [this.tableOf(rows.slice(0, 1 + this.most.gaps), uiText('잰 좌표와의 차'), (i) => ({ bad: set.over(g.pairs[i]!), go: () => this.go(alive[g.pairs[i]!.i]!.p) }))] : []),
      ...(more > 0 ? [this.button(uiFill('{0}개 더 보기', String(more)), () => ((this.most.gaps += 10 * PAGE), this.gapList(set)))] : []),
      h('div', { class: 'pt-row' },
        ...(g.pairs.length ? [this.button('차의 표 넣기', () => this.insert('gaps'))] : []),
        this.button('잰 점을 도면에 넣기', () => void this.app.run('POINTSET', 'SHOTS')),
        this.button('차를 CSV로 저장', () => download(new Blob([commaText(set.gapSheet(uiText), true)], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_잰좌표의차.csv', baseName(set.st.saveName)))),
        this.button('잰 좌표 치우기', () => ((set.gaps = null), this.lists()))),
    );
  }

  /** 그 자리의 둘레 3 m(단위를 모르면 글자 높이의 열두 배)를 판에 가리지 않게 보인다 */
  private go(p: Pt): void {
    const r = this.set?.mm ? 1500 / this.set.mm : 12 * (this.set?.height ?? 1);
    showFree(this.app, { x0: p.x - r, y0: p.y - r, x1: p.x + r, y1: p.y + r });
  }

  // --- 그림 -----------------------------------------------------------------------

  private paint({ g, W, dark, area }: QuickPaint): void {
    const { set, app } = this;
    if (!set) return;
    const here = app.active === set.st && set.st.space === MODEL_SPACE && !set.st.blockEdit;
    // 표를 배치에 넣는 동안에는 배치를 보고 있어도 판이 남는다
    if (this.el) this.el.hidden = app.active !== set.st || !!set.st.blockEdit;
    if (!here) return;
    if (set.late && !app.busyCommand && !this.busy) queueMicrotask(() => {
      if (this.set !== set || !set.late || this.busy) return;
      set.load();
      this.lists();
    });
    const seen = (p: Pt): boolean => p.x > area.x0 - 60 && p.x < area.x1 + 60 && p.y > area.y0 - 60 && p.y < area.y1 + 60;
    g.save();
    g.font = canvasUiFont(12);
    g.textBaseline = 'middle';
    g.lineWidth = 1.5;
    const [blue, red, green] = dark ? ['#5aaaff', '#ff7a6b', '#57d68d'] : ['#1959c8', '#c0321f', '#1c7f45'];
    const word = (t: string, at: Pt, color: string, dy = -9): void => {
      g.strokeStyle = dark ? 'rgba(0,0,0,0.75)' : 'rgba(255,255,255,0.85)';
      g.lineWidth = 3;
      g.strokeText(t, at.x + 8, at.y + dy);
      g.lineWidth = 1.5;
      g.fillStyle = color;
      g.fillText(t, at.x + 8, at.y + dy);
    };
    for (const x of set.pins) {
      if (x.state === 'put') continue;
      const p = W(x.p.x, x.p.y);
      if (!seen(p)) continue;
      const color = x.state === 'gone' ? red! : blue!;
      g.strokeStyle = color;
      g.beginPath();
      g.moveTo(p.x - 5, p.y);
      g.lineTo(p.x + 5, p.y);
      g.moveTo(p.x, p.y - 5);
      g.lineTo(p.x, p.y + 5);
      g.stroke();
      word(x.no, p, color);
    }
    const f = set.frame;
    if (set.gaps && f) {
      const alive = set.alive();
      for (const x of set.gaps.pairs) {
        const pin = alive[x.i];
        if (!pin) continue;
        const to = drawn(f, x.got.p);
        const [p, q] = [W(pin.p.x, pin.p.y), W(to.x, to.y)];
        if (!seen(p) && !seen(q)) continue;
        const color = set.over(x) ? red! : green!;
        g.strokeStyle = color;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(q.x, q.y);
        g.moveTo(q.x + 6, q.y);
        g.arc(q.x, q.y, 6, 0, Math.PI * 2);
        g.stroke();
        // 번호는 대개 점의 위에 있다
        if (set.over(x)) word(fixed(x.dist, set.how.places), q, color, 13);
      }
    }
    g.restore();
  }
}
