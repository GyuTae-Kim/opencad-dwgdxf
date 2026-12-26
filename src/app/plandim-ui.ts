/**
 * 평면 치수의 판과 화면의 그림(PLANDIM — 802차). 셈과 도면에 넣기는 plandim.ts.
 *  - 평면을 네모로 두르거나 고른 객체의 둘레로 정하면 판이 뜨고, 넣을 치수가 도면 위에 옅게 보인다. 줄마다 켜고 끄고, 끝을 잴 자리와 줄 사이를 바꾸면 바로 다시 보인다
 *  - 이미 있는 치수는 회색 점선으로 두고 넣지 않는다. 앞에 넣은 것 가운데 이제 맞지 않는 것은 붉은 점선이다. 단추를 눌러야 바뀐다
 *  - 읽지 못한 벽은 번호를 단 동그라미로 보이고, 목록의 단추로 그 자리에 간다
 */
import { INSUNITS_NAMES } from '../core/units';
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { generateDimensionGeometry } from '../edit/dim/generate';
import { applyOverrides } from '../edit/annot/override';
import { SHEET_SCALES } from '../edit/batch/sheetpaper';
import { scaleText } from '../edit/batch/titletags';
import { boundsOf as extentsOf } from '../edit/geom/query';
import type { RowKey, Side } from '../edit/plandim/rows';
import type { Doubt } from '../edit/plandim/walls';
import { toDrawing } from '../edit/plandim/walls';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import type { Rect } from './endless';
import { decimalText } from './datetext';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { PlanDims, ROWS, SIDES, markedRects } from './plandim';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import { type Pt, type QuickPaint, canvasUiFont } from './view';

const STYLE = `
.pd-panel{position:absolute;top:40px;right:8px;z-index:5;display:flex;flex-direction:column;width:min(330px,calc(100% - 16px));max-height:calc(100% - 130px);cursor:default;border:1px solid var(--border-soft);border-radius:8px;background:var(--bg-panel);box-shadow:0 8px 24px rgba(0,0,0,.4);color:var(--text);font-size:12.5px;user-select:none;-webkit-user-select:none;overflow:hidden}
.pd-panel[hidden],.pd-panel [hidden]{display:none}
.pd-head{display:flex;align-items:center;gap:6px;padding:4px 4px 4px 10px;border-bottom:1px solid var(--border)}
.pd-head h2{flex:1;margin:0;font-size:13px;font-weight:600}
.pd-head button{display:inline-flex;align-items:center;justify-content:center;min-width:30px;min-height:30px;padding:0;border:0;border-radius:4px;background:transparent;color:inherit;cursor:pointer}
.pd-head svg{width:18px;height:18px}
.pd-head .fold[aria-expanded=true] svg{transform:rotate(90deg)}
.pd-main{flex:0 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain}
.pd-body{padding:6px 10px}
.pd-rows{width:100%;border-collapse:collapse}
.pd-rows th{padding:2px 4px;font-weight:600;font-size:11.5px;text-align:center}
.pd-rows tbody th{text-align:start}
.pd-rows td{padding:0;text-align:center}
.pd-rows td label,.pd-check{display:flex;align-items:center;gap:8px;min-height:28px;cursor:pointer}
.pd-rows td label{justify-content:center}
.pd-panel input[type=checkbox]{flex:none;width:16px;height:16px;margin:0;accent-color:var(--accent)}
.pd-check span{min-width:0;overflow-wrap:anywhere}
.pd-field{display:flex;align-items:center;gap:8px;margin:4px 0}
.pd-field>span{flex:1;min-width:0}
.pd-field select,.pd-field input{box-sizing:border-box;min-height:28px;width:112px;padding:0 6px;background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:4px;font:inherit}
.pd-body summary{min-height:28px;align-content:center;font-weight:600;cursor:pointer}
.pd-layers{max-height:150px;overflow-y:auto;overscroll-behavior:contain}
.pd-said{padding:6px 10px;border-bottom:1px solid var(--border);line-height:1.45;overflow-wrap:anywhere}
.pd-said p{margin:0 0 3px}
.pd-said .dim{color:var(--text-dim)}
.pd-said .bad{color:var(--danger)}
.pd-said button{min-height:26px;margin-inline-start:4px;padding:0 6px;border:1px solid var(--border-soft);border-radius:4px;background:transparent;color:var(--text);font:inherit;cursor:pointer}
.pd-acts{display:flex;flex-wrap:wrap;gap:4px;padding:6px 8px 8px;border-top:1px solid var(--border)}
.pd-panel button:not(.btn):hover{background:var(--bg-hover)}
.pd-panel :is(button,input,select,summary):focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
@media (pointer:coarse){.pd-head button{min-width:40px;min-height:40px}.pd-rows td label,.pd-check,.pd-body summary{min-height:40px}.pd-field select,.pd-field input{min-height:36px;font-size:16px}.pd-acts button,.pd-said button{min-height:40px}}
@media (max-width:599.98px){.pd-panel{top:6px;left:8px;right:8px;width:auto;max-height:52%}}
@media (max-height:479.98px) and (min-width:600px){.pd-panel{top:4px;right:4px;width:300px;max-height:calc(100% - 8px)}}
`;

const SIDE_NAME: Record<Side, string> = { top: '위', bottom: '아래', left: '왼쪽', right: '오른쪽' };
const ROW_NAME: Record<RowKey, string> = { open: '벽과 개구부', axis: '축선', all: '전체 치수' };
const WHY: Record<Doubt['why'], string> = {
  curve: '굽은 벽 {0}곳: 곧은 줄에서는 이 벽에 닿는 구간을 재지 않습니다.',
  oval: '타원이나 스플라인으로 그린 벽 {0}곳: 반지름이 하나가 아니라서 이 벽은 재지 않습니다.',
  loose: '끝이 이어지지 않은 벽의 선 {0}곳: 그 옆으로 보이는 구간은 재지 않습니다.',
  hatch: '선 없이 해치로만 그린 벽 {0}곳: 이 벽에 닿는 구간은 재지 않습니다.',
  window: '벽이 끊기지 않은 자리의 창 {0}곳: 벽의 끝을 알 수 없어 재지 않았습니다.',
  wide: '문이나 창 없이 3 m보다 넓게 트인 자리 {0}곳: 개구부로 보고 쟀습니다.',
};
const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);

/** 앱에 판 하나 */
const panels = new WeakMap<App, PlanPanel>();

/** PLANDIM: arg PUT은 판에 보인 것을 넣는다(판의 단추가 부른다) */
export async function planDim(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new PlanPanel(app);
  panels.set(app, panel);
  if (arg?.trim().toUpperCase() === 'PUT') return panel.put(ctx);
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE) await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  if (app.active !== st || st.space !== MODEL_SPACE) return;
  const rect = await pickPlan(app, ctx, st);
  if (!rect || app.active !== st || ctx.signal?.aborted) return;
  const plan = new PlanDims(app, st, rect);
  if (!plan.load() && !plan.layers.length) return ctx.print('고른 자리에 벽으로 볼 선이 없습니다.', 'err');
  panel.show(plan);
}

/** 평면을 두른 네모: 미리 고른 객체의 둘레, 두 점, 앞에 넣은 평면, 아니면 모형 전체 */
async function pickPlan(app: App, ctx: CommandContext, st: DocState): Promise<Rect | null> {
  const flat = (a: Pt, b: Pt): Rect => [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)];
  if (st.selection.size) {
    const ents = [...st.selection].flatMap((k) => st.doc.entityIndex.get(k) ?? []);
    const b = extentsOf(ents, st.doc);
    app.clearSelection();
    if (b && b.maxX > b.minX && b.maxY > b.minY) return [b.minX, b.minY, b.maxX, b.maxY];
  }
  const had = markedRects(st);
  // 평면은 두르기만 하면 된다: 스냅이나 직교가 구석을 벽의 귀로 끌어당기면 바깥 벽이 네모 밖으로 빠진다
  const free = (from: Pt | null) => (q: Pt): void => void (app.view.overlay.rubber = from ? [{ pts: ((r) => [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]])(flat(from, q)), closed: true, dashed: true }] : []);
  const kws = had.length ? [{ key: 'R', label: '앞에 넣은 평면' }] : [];
  for (;;) {
    const a = await ctx.getPoint(had.length ? '치수를 넣을 평면의 첫 번째 구석 지정 또는 [앞에 넣은 평면(R)] <모형 전체>:' : '치수를 넣을 평면의 첫 번째 구석 지정 <모형 전체>:', { keywords: kws, free: free(null) });
    if ('keyword' in a) {
      if (had.length === 1) return had[0]!;
      const p = await ctx.getPoint('다시 맞출 평면 안쪽 점 지정:');
      if (!('point' in p)) return null;
      const far = ([x0, y0, x1, y1]: Rect): number => Math.hypot(Math.max(x0 - p.point.x, 0, p.point.x - x1), Math.max(y0 - p.point.y, 0, p.point.y - y1));
      return had.reduce((m, r) => (far(r) < far(m) ? r : m));
    }
    if ('enter' in a) {
      const b = st.scenes.get(MODEL_SPACE)?.bounds;
      return b ? [b.minX, b.minY, b.maxX, b.maxY] : null;
    }
    if (!('point' in a)) return null;
    const b = await ctx.getPoint('반대 구석 지정:', { base: a.point, free: free(a.point) });
    app.view.overlay.rubber = [];
    if (!('point' in b)) return null;
    const r = flat(a.point, b.point);
    if (r[2] > r[0] && r[3] > r[1]) return r;
    ctx.print('넓이가 있는 네모가 되게 집으십시오.', 'err');
  }
}

/** 화면에 그릴 선들(도면 좌표) */
interface Shown {
  fresh: number[];
  same: number[];
  stale: number[];
  spots: { at: Pt; no: number }[];
}

class PlanPanel {
  private el: HTMLElement | null = null;
  private plan: PlanDims | null = null;
  private folded = false;
  /** 판이 뜬 때. 판 안을 누르면 잊는다 */
  private since = -Infinity;
  private shown: Shown = { fresh: [], same: [], stale: [], spots: [] };
  private offBack: () => void = () => {};
  private body!: HTMLElement;
  private said!: HTMLElement;
  private acts!: HTMLElement;
  private fold!: HTMLButtonElement;
  private readonly result = h('p', { role: 'status', hidden: true });

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('pd-style')) document.head.append(h('style', { id: 'pd-style' }, STYLE));
    this.fold = h('button', { type: 'button', class: 'fold', title: '고르기 접기', 'aria-label': '고르기 접기', 'aria-expanded': 'true', html: icon('chevron'), onclick: () => this.setFold(!this.folded) }) as HTMLButtonElement;
    this.body = h('div', { class: 'pd-body' });
    this.said = h('div', { class: 'pd-said' });
    this.acts = h('div', { class: 'pd-acts' });
    const el = h('section', { class: 'pd-panel', 'aria-label': '평면 치수' }, h('div', { class: 'pd-head' }, h('h2', {}, '평면 치수'), this.fold, h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'pd-main' }, this.said, this.body), this.acts);
    for (const t of HELD)
      el.addEventListener(
        t,
        (ev) => {
          if (ev.type === HELD[0]) this.since = -Infinity;
          ev.stopPropagation();
        },
        { passive: true },
      );
    // 평면의 마지막 구석을 누른 손가락의 클릭은 판이 뜬 뒤에 온다. 판 안을 새로 누르지 않았으면 받지 않는다
    for (const t of ['mousedown', 'click']) el.addEventListener(t, (ev) => (ev as MouseEvent).detail > 0 && performance.now() - this.since < 700 && (ev.preventDefault(), ev.stopPropagation()), true);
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
    el.closest('#app')?.addEventListener('languagechange', () => this.plan && this.render(true));
    return el;
  }

  show(plan: PlanDims): void {
    this.el ??= this.build();
    if (!this.plan) this.offBack = closeOnBack(() => this.close());
    this.plan = plan;
    this.el.hidden = false;
    this.since = performance.now();
    this.result.hidden = true;
    this.app.view.overlay.plan = (q) => this.paint(q);
    this.render(true);
    this.body.querySelector<HTMLElement>('input')?.focus({ preventScroll: true });
  }

  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.plan = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.plan = null;
    this.app.view.requestOverlay();
    if (inside) (document.activeElement as HTMLElement | null)?.blur();
  }

  private setFold(on: boolean): void {
    this.folded = on;
    this.fold.setAttribute('aria-expanded', String(!on));
    this.body.hidden = on;
  }

  /** 넣기. 창에 보인 뒤 도면이 바뀌었으면 다시 읽어 보이고, 넣지는 않는다 */
  put(ctx: CommandContext): void {
    const { plan } = this;
    if (!plan || this.app.active !== plan.st) return;
    if (plan.late) {
      plan.load();
      this.render();
      return this.tell(uiText('도면이 바뀌어 다시 읽었습니다. 보이는 치수를 확인하고 다시 누르십시오.'));
    }
    const { added, dropped, held, texts } = plan.put(ctx);
    this.render();
    this.tell([uiFill('치수 {0}개를 넣었습니다.', String(added)), ...(dropped ? [uiFill('달라진 치수 {0}개를 뺐습니다.', String(dropped))] : []), ...(texts ? [uiFill('치수 {0}개의 글을 다시 놓았습니다.', String(texts))] : []), ...(held ? [uiFill('잠긴 도면층의 치수 {0}개는 바꾸지 못했습니다.', String(held))] : []), uiText('명령 취소 한 번으로 되돌립니다.')].join(' '));
  }
  private tell(text: string): void {
    this.result.replaceChildren(own(text));
    this.result.hidden = false;
    // 아래의 칸을 고치던 중이어도 보이게
    this.result.scrollIntoView?.({ block: 'nearest' });
  }

  private change(run: (p: PlanDims) => void): void {
    if (!this.plan) return;
    if (this.plan.late) this.plan.load();
    run(this.plan);
    this.result.hidden = true;
    this.render();
  }

  // --- 판 ---------------------------------------------------------------------

  private check(label: string, on: boolean, change: (on: boolean) => void, named = false): { box: HTMLInputElement; el: HTMLElement } {
    const box = h('input', { type: 'checkbox', ...(named ? { 'aria-label': label } : {}) }) as HTMLInputElement;
    box.checked = on;
    box.addEventListener('change', () => change(box.checked));
    return { box, el: named ? h('label', {}, box) : h('label', { class: 'pd-check' }, box, h('span', {}, label)) };
  }
  private field(label: string, control: HTMLElement): HTMLElement {
    return h('label', { class: 'pd-field' }, h('span', {}, label), control);
  }

  /** whole이면 고르는 칸들도 새로 짓는다. 아니면 두어 초점이 남는다 */
  private render(whole = false): void {
    const { plan } = this;
    if (!plan) return;
    if (whole) this.choices(plan);
    const { view } = plan;
    const { add, drop, text } = plan.pending;
    const same = [...(view?.drafts ?? []), ...(view?.rounds.list ?? [])].filter((d) => d.state === 'same').length;
    const lines: HTMLElement[] = [];
    const p = (text: string, cls = '', ...more: Node[]): void => void lines.push(h('p', cls ? { class: cls } : {}, own(text), ...more));
    if (!view) p(uiText('벽을 찾지 못했습니다. 「벽으로 볼 도면층」에서 벽을 그린 도면층을 고르십시오.'), 'bad');
    else {
      p([uiFill('넣을 치수 {0}개', String(add)), ...(same ? [uiFill('이미 있는 치수 {0}개', String(same))] : []), ...(drop ? [uiFill('달라져 뺄 치수 {0}개', String(drop))] : []), ...(text ? [uiFill('글을 다시 놓을 치수 {0}개', String(text))] : []), ...(view.hands ? [uiFill('손으로 고쳐 그대로 둘 치수 {0}개', String(view.hands))] : [])].join(' · '));
      const axes = [...new Set(SIDES.flatMap((s) => view.sides[s].axes))].filter((n) => n !== '-');
      p(uiFill(axes.length ? '방 {0}곳 · 개구부 {1}곳 · 축선 {2}' : '방 {0}곳 · 개구부 {1}곳 · 축선 없음', String(view.read.rooms.length), String(view.read.gaps.length), axes.join(' · ')), 'dim');
      if (view.rounds.walls) p(uiFill('굽은 벽 {0}곳의 반지름과 호의 길이도 잽니다.', String(view.rounds.walls)), 'dim');
      const bare = SIDES.reduce((n, s) => n + view.sides[s].bare, 0);
      if (bare) p(uiFill(plan.set.ends === 'axis' ? '축선이 지나지 않는 벽의 귀 {0}곳은 바깥 면으로 쟀습니다.' : '두께를 알 수 없는 벽의 귀 {0}곳은 바깥 면으로 쟀습니다.', String(bare)), 'bad');
      if (view.crowded.length) p(uiFill('치수 줄이 다른 그림에 걸리는 쪽: {0}. 떨어질 거리를 늘리십시오.', view.crowded.map((s) => uiText(SIDE_NAME[s])).join(', ')), 'bad');
      if (view.read.rims.length > 1) p(uiFill('떨어진 건물 {0}채를 함께 쟀습니다. 하나씩 넣으려면 그 평면만 네모로 고르십시오.', String(view.read.rims.length)), 'bad');
      if (view.read.posts) p(uiFill('홀로 선 기둥 {0}개는 바깥 치수에서 뺐습니다.', String(view.read.posts)), 'dim');
      const tall = plan.textMm;
      if (tall < 1.4 || tall > 6) p(uiFill('치수의 글자가 이 축척의 용지에서 {0} mm입니다. 축척이나 치수 스타일을 확인하십시오.', decimalText(tall, 1)), 'bad');
      const spots: Shown['spots'] = [];
      const marks = (say: string, at: Vec2[]): void => {
        if (!at.length) return;
        const first = spots.length + 1;
        at.forEach((q, i) => spots.push({ at: q, no: first + i }));
        p(uiFill(say, String(at.length)), 'bad', ...at.slice(0, 6).map((q, i) => h('button', { type: 'button', translate: 'no', 'aria-label': uiFill('{0}번 자리 보기', String(first + i)), onclick: () => this.go(q) }, String(first + i))));
      };
      for (const why of Object.keys(WHY) as Doubt['why'][]) marks(WHY[why], view.read.doubts.filter((d) => d.why === why).map((d) => toDrawing(view.read.frame, d.at)));
      marks('사람이 넣은 치수 {0}개가 지금의 벽과 맞지 않아 그 자리는 비워 둡니다. 고치거나 지운 뒤 다시 읽으십시오.', view.apart);
      this.shown.spots = spots;
    }
    this.said.replaceChildren(...lines, this.result);
    const go = h('button', { type: 'button', class: 'btn primary', disabled: !(add + drop + text), onclick: () => void this.app.run('PLANDIM', 'PUT') }, view?.marked ? '달라진 것만 바꾸기' : '치수 넣기') as HTMLButtonElement;
    const again = h('button', { type: 'button', class: 'btn', onclick: () => this.change((x) => void x.load()) }, '도면 다시 읽기') as HTMLButtonElement;
    const at = [...this.acts.children].indexOf(document.activeElement as Element);
    this.acts.replaceChildren(go, again);
    if (at >= 0) [go, again].filter((b) => !b.disabled)[Math.min(at, go.disabled ? 0 : 1)]?.focus({ preventScroll: true });
    this.trace();
  }

  private choices(plan: PlanDims): void {
    const { set } = plan;
    const row = (side: Side): HTMLElement => h('tr', {}, h('th', { scope: 'row' }, SIDE_NAME[side]), ...ROWS.map((r) => h('td', {}, this.check(`${uiText(SIDE_NAME[side])} · ${uiText(ROW_NAME[r])}`, plan.isOn(`${side}:${r}`), (on) => this.change((x) => void x.toggle(`${side}:${r}`, on)), true).el)));
    const table = h('table', { class: 'pd-rows' }, h('thead', {}, h('tr', {}, h('td', {}), ...ROWS.map((r) => h('th', { scope: 'col' }, ROW_NAME[r])))), h('tbody', {}, ...SIDES.map(row)));
    const pick = (list: [string, string, boolean?][], value: string, change: (v: string) => void): HTMLSelectElement => {
      const s = h('select', {}, ...list.map(([v, t, keep]) => h('option', { value: v, ...(keep ? { translate: 'no' } : {}) }, t))) as HTMLSelectElement;
      s.value = value;
      s.addEventListener('change', () => change(s.value));
      return s;
    };
    const length = (value: number, change: (v: number) => void): HTMLInputElement => {
      const i = h('input', { type: 'text', inputmode: 'decimal', value: decimalText(value, 2).replace(/[.,]?0+$/, '') }) as HTMLInputElement;
      i.addEventListener('change', () => {
        const v = parseDecimal(i.value);
        if (v > 0 && v <= 500) return change(v);
        i.value = decimalText(value, 2).replace(/[.,]?0+$/, '');
        this.tell(uiText('0보다 크고 500까지인 수를 넣으십시오. 앞의 값으로 두었습니다.'));
      });
      return i;
    };
    const scales = [...new Set([...SHEET_SCALES.filter((d) => d <= 1000), +set.denom.toPrecision(6)])].sort((a, b) => a - b);
    const layers = plan.layers.map((l) => {
      const c = this.check(plan.layerName(l.key), l.wall, () => this.change((x) => void x.change({ walls: x.layers.filter((o) => (o.key === l.key ? c.box.checked : o.wall)).map((o) => o.key) })));
      c.el.querySelector('span')!.setAttribute('translate', 'no');
      return c.el;
    });
    const none = !plan.view;
    this.body.replaceChildren(
      table,
      this.check('방 안의 가로와 세로', plan.isOn('room'), (on) => this.change((x) => void x.toggle('room', on))).el,
      this.check('굽은 벽의 반지름과 호의 길이', plan.isOn('round'), (on) => this.change((x) => void x.toggle('round', on))).el,
      this.field('벽 끝을 잴 자리', pick([['face', '바깥 면'], ['center', '벽의 가운데'], ['axis', '축선']], set.ends, (v) => this.change((x) => void x.change({ ends: v as 'face' })))),
      this.field('첫 줄까지(용지 mm)', length(set.first, (v) => this.change((x) => void x.change({ first: v })))),
      this.field('줄과 줄 사이(용지 mm)', length(set.step, (v) => this.change((x) => void x.change({ step: v })))),
      this.field('축척', pick(scales.map((d) => [String(d), scaleText(d), true]), String(+set.denom.toPrecision(6)), (v) => this.change((x) => void x.change({ denom: Number(v) })))),
      ...(plan.unitless ? [this.field('도면 단위', pick([['', '크기로 짐작'], ...[4, 5, 6, 1, 2].map((k): [string, string, boolean] => [String(INSUNITS_NAMES[k]!.mm), INSUNITS_NAMES[k]!.abbr ?? '', true])], set.unit ? String(set.unit) : '', (v) => this.change((x) => void x.change({ unit: v ? Number(v) : null }))))] : []),
      h('details', none ? { open: true } : {}, h('summary', {}, '벽으로 볼 도면층'), h('div', { class: 'pd-layers', role: 'group', 'aria-label': '벽으로 볼 도면층' }, ...layers)),
    );
    this.body.hidden = this.folded;
  }

  /** 그 자리의 둘레 3 m를 판에 가리지 않게 보인다 */
  private go(p: Pt): void {
    const r = 1500 / (this.plan?.view?.read.frame.mm ?? 1);
    showFree(this.app, { x0: p.x - r, y0: p.y - r, x1: p.x + r, y1: p.y + r });
  }

  // --- 그림 --------------------------------------------------------------------

  /** 넣을 치수의 그림을 도면 좌표의 선으로 */
  private trace(): void {
    const { plan, app } = this;
    const pk = plan && app.pickerFor(plan.st, MODEL_SPACE);
    const segs = (list: Parameters<typeof generateDimensionGeometry>[1][]): number[] => {
      const out: number[] = [];
      for (const d of list) for (const v of pk?.geometryOf(generateDimensionGeometry(plan!.st.doc, plan!.scale === null ? d : applyOverrides({ ...d }, { 40: plan!.scale })).entities).segs ?? []) out.push(v);
      return out;
    };
    const drafts = plan?.view?.drafts ?? [];
    const curves = plan?.view?.rounds.list ?? [];
    const old = (plan?.view?.stale ?? []).flatMap((k) => ((e) => (e?.type === 'DIMENSION' ? [e] : []))(plan!.st.doc.entityIndex.get(k)));
    const again = new Set((plan?.view?.retext ?? []).map((r) => r.to));
    const isNew = (d: (typeof drafts)[number]): boolean => d.state === 'new' || again.has(d.dim);
    this.shown = { ...this.shown, fresh: segs([...drafts.filter(isNew), ...curves.filter((d) => d.state === 'new')].map((d) => d.dim)), same: segs([...drafts.filter((d) => !isNew(d)), ...curves.filter((d) => d.state !== 'new')].map((d) => d.dim)), stale: segs(old), ...(plan?.view ? {} : { spots: [] }) };
    app.view.requestOverlay();
  }

  private paint({ g, W, dark }: QuickPaint): void {
    const { plan, app, shown } = this;
    if (!plan) return;
    // 다른 도면이나 배치를 보는 동안에는 판도 숨긴다
    const here = app.active === plan.st && plan.st.space === MODEL_SPACE && !plan.st.blockEdit;
    if (this.el) this.el.hidden = !here;
    if (!here) return;
    if (plan.late && !app.busyCommand) queueMicrotask(() => {
      if (this.plan !== plan || !plan.late) return;
      plan.load();
      this.render();
    });
    const lines = (list: readonly number[], color: string, width: number, dash: number[]): void => {
      g.beginPath();
      for (let i = 0; i + 3 < list.length; i += 4) {
        const [a, b] = [W(list[i]!, list[i + 1]!), W(list[i + 2]!, list[i + 3]!)];
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
      }
      g.strokeStyle = color;
      g.lineWidth = width;
      g.setLineDash(dash);
      g.stroke();
    };
    g.save();
    lines(shown.same, dark ? 'rgba(200,200,200,0.55)' : 'rgba(90,90,90,0.6)', 1, [3, 3]);
    lines(shown.stale, dark ? '#ff7a6b' : '#c0321f', 1.6, [6, 4]);
    lines(shown.fresh, dark ? 'rgba(90,170,255,0.85)' : 'rgba(25,90,200,0.8)', 1.2, []);
    g.setLineDash([]);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = canvasUiFont(12);
    for (const { at, no } of shown.spots) {
      const p = W(at.x, at.y);
      g.beginPath();
      g.arc(p.x, p.y, 10, 0, Math.PI * 2);
      g.fillStyle = dark ? '#ff9a3c' : '#c65200';
      g.fill();
      g.fillStyle = dark ? '#1b1b1b' : '#fff';
      g.fillText(String(no), p.x, p.y);
    }
    g.restore();
  }
}
