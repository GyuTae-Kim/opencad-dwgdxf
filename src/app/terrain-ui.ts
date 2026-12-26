/**
 * 지반 · 등고선 · 단면 · 토공량의 판과 화면의 그림(TERRAIN — 805차). 차례는 terrain.ts, 도면에 넣기는 terrain-draw.ts와 terrain-put.ts.
 *  - 도면 위에 삼각망과 등고선, 깎는 데(붉음)와 쌓는 데(푸름), 튀는 점을 보인다. 도면은 「넣기」를 누를 때만 바뀐다
 *  - 그림은 화면이 움직이거나 셈이 바뀔 때만 다시 그린다: 점 2만 개에서 십자선이 끊기지 않게
 */
import { MODEL_SPACE } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { toCsv } from '../edit/extract';
import type { P2 } from '../edit/ground/soup';
import { columnsOf, readRows } from '../edit/points/files';
import { fixed } from '../edit/points/frame';
import { decodeScript } from '../edit/script/reader';
import { readXlsx, writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { baseName, download } from './export';
import { errText } from './filetext';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { pointsOf } from './pointset';
import { type PlanKind, type Terrain, type TerrainCfg, terrainOf } from './terrain';
import { type Drawable, TerrainDraw, nice } from './terrain-draw';
import { insertTable, putShots, refresh, staleOf } from './terrain-put';
import { lineFrom } from './terrain-read';
import { parseCsv } from './titleset';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import type { QuickPaint } from './view';

const STYLE = `
.tn-panel{position:absolute;top:40px;right:8px;z-index:5;display:flex;flex-direction:column;width:min(400px,calc(100% - 16px));max-height:calc(100% - 130px);cursor:default;border:1px solid var(--border-soft);border-radius:8px;background:var(--bg-panel);box-shadow:0 8px 24px rgba(0,0,0,.4);color:var(--text);font-size:12.5px;user-select:none;-webkit-user-select:none;overflow:hidden}
.tn-panel[hidden],.tn-panel [hidden]{display:none!important}
.tn-head{display:flex;align-items:center;gap:6px;padding:4px 4px 4px 10px;border-bottom:1px solid var(--border)}
.tn-head h2{flex:1;margin:0;font-size:13px;font-weight:600}
.tn-head button{display:inline-flex;align-items:center;justify-content:center;min-width:30px;min-height:30px;padding:0;border:0;border-radius:4px;background:transparent;color:inherit;cursor:pointer}
.tn-head svg{width:18px;height:18px}
.tn-main{flex:0 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain}
.tn-said{padding:6px 10px;border-bottom:1px solid var(--border)}
.tn-panel p{margin:0 0 4px;line-height:1.45;overflow-wrap:anywhere}
.tn-panel .bad{color:var(--danger)}.tn-panel .dim{color:var(--text-dim)}
.tn-spots button{min-width:28px;min-height:26px;margin:0 2px 2px 0;padding:0 6px;border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input);color:var(--text);font:inherit;cursor:pointer}
.tn-box{border-bottom:1px solid var(--border)}
.tn-box>summary{padding:6px 10px;font-weight:600;cursor:pointer}
.tn-box>:not(summary){margin-left:10px;margin-right:10px}
.tn-box>:last-child{margin-bottom:8px}
.tn-field{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:30px}
.tn-field>span{flex:1;min-width:0}
.tn-field :is(input,select){width:130px;min-width:0;min-height:26px;box-sizing:border-box;padding:0 6px;border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input);color:var(--text);font:inherit}
.tn-check{display:flex;align-items:center;gap:6px;min-height:26px;overflow-wrap:anywhere}
.tn-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:4px;margin-bottom:6px}
.tn-line{display:flex;align-items:center;gap:6px}.tn-line>span{flex:1;min-width:0;overflow-wrap:anywhere}
.tn-panel table{width:100%;margin:0 0 6px;border-collapse:collapse;font-variant-numeric:tabular-nums}
.tn-panel :is(th,td){padding:3px 4px;border-bottom:1px solid var(--border);text-align:right;font-weight:400}
.tn-panel :is(th,td):first-child{text-align:left}
.tn-panel thead th{color:var(--text-dim)}
.tn-scroll{max-height:15em;overflow:auto}
.tn-panel :is(button,input,select,summary,.tn-scroll):focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
@media (pointer:coarse){.tn-head button,.tn-spots button{min-width:40px;min-height:40px}.tn-check,.tn-field,.tn-box>summary{min-height:40px;align-content:center}.tn-panel :is(select,input:not([type=checkbox])){min-height:36px;font-size:16px}.tn-row .btn,.tn-line .btn{min-height:40px}}
@media (max-width:599.98px){.tn-panel{top:6px;left:8px;right:8px;width:auto;max-height:52%}}
@media (max-height:479.98px) and (min-width:600px){.tn-panel{top:4px;right:4px;width:340px;max-height:calc(100% - 8px)}}
@media (max-width:599.98px),(max-height:479.98px){.tn-panel.asking .tn-main>:not(.tn-said){display:none}}
`;
const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const PAGE = 12;
/** 한 경로에 잇는 점의 수 */
const BATCH = 600;
const PLAN_NAMES: Record<PlanKind, string> = { none: '없음', level: '수평면', slope: '기운 면', pit: '바닥과 비탈(터파기 · 쌓기)', ground: '다른 지반' };
const LACK: Record<NonNullable<Terrain['lack']>, string> = { z: '계획고를 넣으십시오.', slope: '기준점과 방향을 찍으십시오.', floor: '바닥이 될 닫힌 폴리선을 고르십시오.', other: '다른 지반의 점이 있는 도면층을 고르십시오.' };
const PUT: Record<Drawable, string> = { mesh: '삼각망', contour: '등고선', zone: '깎고 쌓는 자리', profile: '종단면도', cross: '횡단면도' };
const own = (text: string): HTMLElement => h('span', { translate: 'no' }, text);

const panels = new WeakMap<App, TerrainPanel>();

/** TERRAIN: arg는 판의 단추가 준다 — BREAK · EDGE · HOLE · FLOOR · AXIS 객체 고르기, SLOPE 두 점, MESH · CONTOUR · PROFILE · CROSS 넣기, VOLUME · STATIONS 표, FIT 맞추기 */
export async function terrain(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new TerrainPanel(app);
  panels.set(app, panel);
  const what = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && what !== 'VOLUME' && what !== 'STATIONS') await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  if (app.active !== st || ctx.signal?.aborted) return;
  const t = terrainOf(app, st);
  if (!what) return panel.show(t);
  panel.asking(true);
  try {
    await panel.act(t, ctx, what);
  } finally {
    panel.asking(false);
  }
}

class TerrainPanel {
  private el: HTMLElement | null = null;
  private t: Terrain | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'tn-said' });
  private readonly body = h('div', {});
  private readonly file = h('input', { type: 'file', accept: '.csv,.txt,.xlsx,.xlsm', hidden: true }) as HTMLInputElement;
  private all = false;
  /** 넣은 것 가운데 지금과 다른 것의 수 */
  private old = 0;
  /** 그림의 판 */
  private turn = 0;

  constructor(private readonly app: App) {
    this.file.addEventListener('change', () => {
      const f = this.file.files?.[0];
      this.file.value = '';
      if (f && this.t) void this.take(this.t, f);
    });
  }

  private build(): HTMLElement {
    if (!document.getElementById('tn-style')) document.head.append(h('style', { id: 'tn-style' }, STYLE));
    const el = h('section', { class: 'tn-panel', 'aria-label': '지반 · 등고선 · 토공량' }, h('div', { class: 'tn-head' }, h('h2', {}, '지반 · 등고선 · 토공량'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'tn-main' }, this.said, this.body), this.file);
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
    el.closest('#app')?.addEventListener('languagechange', () => this.t && this.render());
    return el;
  }
  show(t: Terrain): void {
    this.el ??= this.build();
    if (!this.t) this.offBack = closeOnBack(() => this.close());
    if (this.t !== t) [this.all, this.old] = [false, 0];
    this.t = t;
    this.el.hidden = false;
    this.result.hidden = true;
    this.app.view.overlay.ground = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.tn-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.t = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.ground = null;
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

  // --- 명령 ---------------------------------------------------------------------------

  async act(t: Terrain, ctx: CommandContext, what: string): Promise<void> {
    const { app } = this;
    const { st } = t;
    const gone = (): boolean => app.active !== st || !!ctx.signal?.aborted;
    const PICKS: Record<string, string> = { BREAK: '꺾이는 선 선택:', EDGE: '바깥 경계가 될 닫힌 객체 선택:', HOLE: '건물처럼 뺄 자리의 닫힌 객체 선택:', FLOOR: '계획면의 범위가 될 닫힌 객체 선택:', AXIS: '중심선 선택:' };
    if (PICKS[what]) {
      const list = st.selection.size ? [...st.selection] : await ctx.getSelection(PICKS[what]);
      if (!list.length || gone()) return;
      // 고른 것이 남아 있으면 다음 「고르기」가 묻지 않고 그것을 쓴다
      if (st.selection.size) app.setSelection([], 'replace');
      const lines = list.flatMap((x) => ((l) => (l ? [{ x, closed: l.closed }] : []))(lineFrom(st, x, 1)));
      const shut = lines.filter((l) => l.closed).map((l) => l.x);
      const only = what === 'BREAK' || what === 'AXIS' ? lines.map((l) => l.x) : shut;
      this.show(t);
      if (!only.length) return this.tell(uiText(what === 'BREAK' || what === 'AXIS' ? '선이나 폴리선을 고르십시오.' : '닫힌 폴리선이나 원을 고르십시오.'), true);
      const { cfg } = t;
      this.to(what === 'BREAK' ? { breaks: [...new Set([...cfg.breaks, ...only])] } : what === 'HOLE' ? { holes: [...new Set([...cfg.holes, ...only])] } : what === 'EDGE' ? { edge: only[0]! } : what === 'FLOOR' ? { floor: only[0]! } : { axis: only[0]! });
      return;
    }
    if (what === 'SLOPE') {
      const a = await ctx.getPoint('계획고가 놓인 기준점 지정:');
      if (!('point' in a)) return;
      const p = a.point;
      const b = await ctx.getPoint('올라가는 방향 지정:', { base: p, rubber: (q) => [{ pts: [p.x, p.y, q.x, q.y], closed: false, dashed: true }] });
      if (!('point' in b) || gone()) return;
      this.show(t);
      return this.to({ base: [p.x, p.y], toward: [b.point.x, b.point.y] });
    }
    if (what === 'VOLUME' || what === 'STATIONS') {
      if (what === 'VOLUME' ? !t.work.length : !t.cross.length) return ctx.print('먼저 계획면과 중심선을 정하십시오.', 'err');
      if ((await insertTable(t, ctx, what === 'VOLUME' ? 'volume' : 'stations')) && this.t === t) {
        this.render();
        this.tell(uiText('표를 넣었습니다. 도면을 고치면 「넣은 것 맞추기」로 지금 값으로 바꿉니다.'));
      }
      return;
    }
    if (what === 'FIT') {
      const r = await refresh(t, ctx);
      if (this.t !== t) return;
      this.render();
      return this.tell(r.held ? uiFill('{0}개를 맞췄습니다. {1}개는 잠긴 도면층에 있어 두었습니다.', String(r.done), String(r.held)) : uiFill('{0}개를 맞췄습니다.', String(r.done)), r.held > 0);
    }
    const kind = what.toLowerCase() as Drawable;
    if (!(kind in PUT)) return;
    if (!t.base.length || ((kind === 'profile' || kind === 'cross') && !t.axis)) return ctx.print(t.base.length ? '먼저 중심선을 고르십시오.' : '먼저 높이가 든 도면층을 고르십시오.', 'err');
    // 단면도는 처음 넣을 때만 자리를 묻는다
    let at: P2 | undefined;
    if ((kind === 'profile' || kind === 'cross') && !t.placed().has(kind)) {
      const p = await ctx.getPoint('단면도의 왼쪽 위 구석 지정:');
      if (!('point' in p) || gone()) return;
      at = { x: p.point.x, y: p.point.y };
    }
    const r = await new TerrainDraw(t).commit(kind, ctx, at);
    if (this.t !== t) return;
    this.render();
    if (r.held) return this.tell(uiText('앞서 넣은 것이 잠긴 도면층에 있어 바꾸지 못했습니다.'), true);
    if (!r.put) return this.tell(uiText('넣을 것이 없습니다.'), true);
    this.tell(uiFill(r.was ? '{0}을(를) 다시 넣었습니다: 객체 {1}개.' : '{0}을(를) 넣었습니다: 객체 {1}개.', uiText(PUT[kind]), String(r.put)));
  }
  private async take(t: Terrain, file: File): Promise<void> {
    try {
      const data = /\.xls[xm]$/i.test(file.name) ? await readXlsx(file) : parseCsv(decodeScript(new Uint8Array(await file.arrayBuffer())).text);
      if (this.t !== t || this.app.active !== t.st) return;
      const read = data && readRows(data, columnsOf(pointsOf(this.app, t.st).cfg.cols)!);
      if (!read?.rows.length) return this.tell(uiText('좌표를 읽지 못했습니다. 열의 차례는 점 번호와 좌표표(POINTSET)에서 고릅니다.'), true);
      const r = putShots(this.app, t.st, read.rows);
      if (!r) return this.tell(uiText('먼저 점 번호와 좌표표(POINTSET)에서 좌표의 기준을 넣으십시오.'), true);
      if (r.held) return this.tell(uiText('앞서 넣은 것이 잠긴 도면층에 있어 바꾸지 못했습니다.'), true);
      if (!r.put) return this.tell(uiText('높이가 든 줄이 없습니다. 열의 차례는 점 번호와 좌표표(POINTSET)에서 고릅니다.'), true);
      await this.app.ensureScene(t.st, MODEL_SPACE);
      t.load();
      if (this.t !== t) return;
      const on = t.layers.filter((l) => l.on).map((l) => l.name);
      this.to(on.includes(r.layer) ? {} : { layers: [...on, r.layer] });
      this.go(t.base.flatMap((f) => f.ring).map(t.back));
      const less = r.bare + read.bad.length;
      this.tell(`${uiFill('{0}: 점 {1}개를 도면에 넣었습니다.', file.name, String(r.put))}${less ? ` ${uiFill('높이나 좌표가 없는 {0}줄은 뺐습니다.', String(less))}` : ''}`, less > 0);
    } catch (e) {
      this.tell(`${uiText('파일을 읽지 못했습니다')}: ${errText(e)}`, true);
    }
  }

  // --- 칸 -----------------------------------------------------------------------------

  private button(label: string, onclick: () => void, main = false): HTMLButtonElement {
    return h('button', { type: 'button', class: main ? 'btn primary' : 'btn', onclick }, label) as HTMLButtonElement;
  }
  /** 도면을 바꾸거나 도면에서 고르는 단추 */
  private run(label: string, arg: string, main = false): HTMLButtonElement {
    return this.button(label, () => void this.app.run('TERRAIN', arg), main);
  }
  private select(list: readonly (readonly [string, string, boolean?])[], value: string, change: (v: string) => void): HTMLSelectElement {
    const s = h('select', {}, ...list.map(([v, t, keep]) => h('option', { value: v, ...(keep ? { translate: 'no' } : {}) }, t))) as HTMLSelectElement;
    s.value = value;
    s.addEventListener('change', () => change(s.value));
    return s;
  }
  private field(label: string, control: HTMLElement): HTMLElement {
    return h('label', { class: 'tn-field' }, h('span', {}, label), control);
  }
  private check(label: HTMLElement | string, on: boolean, change: (on: boolean) => void): HTMLElement {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = on;
    i.addEventListener('change', () => change(i.checked));
    return h('label', { class: 'tn-check' }, i, typeof label === 'string' ? h('span', {}, label) : label);
  }
  /** 수를 넣는 칸. ok가 아니면 앞의 값으로 되돌리고 까닭을 말한다 */
  private number(value: number | null, take: (v: number) => void, ok: (v: number) => boolean = (v) => v > 0): HTMLInputElement {
    const i = h('input', { type: 'text', inputmode: 'decimal', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: value === null ? '' : String(value) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = parseDecimal(i.value);
      if (Number.isFinite(v) && ok(v)) return take(v);
      i.value = value === null ? '' : String(value);
      this.tell(uiText('쓸 수 없는 값입니다. 앞의 값으로 두었습니다.'), true);
    });
    return i;
  }
  private to(cfg: Partial<TerrainCfg>): void {
    this.t?.set(cfg);
    this.render();
  }

  private render(): void {
    const { t } = this;
    if (!t || !this.el) return;
    this.turn++;
    const at = document.activeElement;
    const nameOf = (x: Element): string | null => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    this.notes(t);
    this.boxes(t);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
    void staleOf(t).then((s) => {
      const n = s.drawn.length + s.tables.length;
      if (this.t !== t || n === this.old) return;
      this.old = n;
      this.render();
    });
  }
  private spots(say: string, list: readonly { at: P2; text: string }[], more: Node[] = []): HTMLElement[] {
    if (!list.length) return [];
    return [h('p', { class: 'bad tn-spots' }, own(uiFill(say, String(list.length))), document.createTextNode(' '), ...list.slice(0, this.all ? Infinity : PAGE).map((x) => h('button', { type: 'button', translate: 'no', onclick: () => this.go([x.at]) }, x.text)), ...(list.length > PAGE && !this.all ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []), ...more)];
  }
  private notes(t: Terrain): void {
    const { ground: g, cfg } = t;
    const p = (text: string, cls = ''): HTMLElement => h('p', cls ? { class: cls } : {}, own(text));
    const m = (v: number): string => `${fixed(v, 2)} m`;
    const f = t.facts;
    const unused = t.layers.filter((l) => l.lines && !l.on).map((l) => l.name);
    const odd = (g?.odd ?? []).map((o) => ({ at: t.back(o.at), src: o.src, text: o.by === 0 ? uiFill('0 (둘레 {0})', fixed(o.near, 2)) : o.by ? `${fixed(o.z, Number.isInteger(o.z) ? 0 : 2)} \u2192 ${fixed(o.z / o.by, 2)}?` : uiFill('{0} (둘레 {1})', fixed(o.z, 2), fixed(o.near, 2)) }));
    this.said.replaceChildren(
      ...(t.mm ? [] : [p(uiText('도면에 단위가 없어 m로 보았습니다. 다르면 「지반」에서 고르십시오.'), 'bad')]),
      p(g ? uiFill('점 {0}개, 넓이 {1} m², 높이 {2} ~ {3}', String(g.tin.x.length), fixed(f.area, 1), m(f.lo), m(f.hi)) : uiText('높이가 든 점이 셋보다 적습니다. 측량 파일을 넣거나, 「지반」에서 도면층을 고르십시오.'), g ? '' : 'bad'),
      ...(cfg.layers || !unused.length ? [] : [p(uiFill('높이가 든 선의 도면층 {0}은(는) 쓰지 않았습니다. 옹벽 · 도랑 · 등고선이면 「지반」에서 고르십시오.', unused.join(', ')), 'dim')]),
      ...(g && t.k !== 1 && t.zread === 'm' ? [p(uiText('점의 Z를 m로 읽었습니다(도면 단위로 보면 땅이 평평합니다). 다르면 「지반」에서 바꾸십시오.'), 'dim')] : []),
      ...this.spots('둘레와 동떨어진 높이 {0}개:', odd, odd.length ? [document.createTextNode(' '), this.button('모두 빼기', () => this.to({ off: [...new Set([...cfg.off, ...odd.map((o) => o.src)])] }))] : []),
      ...this.spots('같은 자리에 높이가 둘 이상인 점 {0}개:', (g?.same ?? []).map((x) => ({ at: t.back(x.at), text: x.z.map((z) => fixed(z, 2) + (z === x.used ? '\u2713' : '')).join(' / ') }))),
      ...this.spots('높이가 다른 채 만나는 꺾이는 선 {0}곳:', (g?.crossing ?? []).map((x) => ({ at: t.back(x.at), text: x.z.map((z) => fixed(z, 2)).join(' / ') }))),
      ...this.spots('소수점이 없어 높이로 읽지 않은 글 {0}개:', t.seen?.plain ?? []),
      ...this.spots('어느 점의 것인지 모르는 높이 {0}개:', t.seen?.unsure ?? []),
      ...this.spots('높이를 알 수 없어 뺀 점 {0}개:', t.blank.map((at, i) => ({ at, text: String(i + 1) }))),
      ...(g?.bare.length ? [p(uiFill('높이를 알 수 없어 쓰지 않은 꺾이는 선 {0}개: 귀를 점에 맞추거나 3D 폴리선으로 그리십시오.', String(g.bare.length)), 'bad')] : []),
      ...(g?.lost.length ? [p(uiFill('다른 선과 얽혀 넣지 못한 꺾이는 선 {0}개', String(g.lost.length)), 'bad')] : []),
      ...(t.knots.length ? [p(uiText('저를 가로지르는 경계는 쓰지 않았습니다. 꼬인 데를 펴십시오.'), 'bad')] : []),
      ...(cfg.off.length ? [h('p', { class: 'dim' }, own(uiFill('뺀 점 {0}개', String(cfg.off.length))), document.createTextNode(' '), this.button('다시 넣기', () => this.to({ off: [] })))] : []),
      ...(this.old && !this.app.viewOnly ? [h('p', { class: 'bad' }, own(uiFill('도면에 넣은 것 가운데 지금과 다른 것 {0}개', String(this.old))), document.createTextNode(' '), this.run('넣은 것 맞추기', 'FIT'))] : []),
      this.result,
    );
  }

  private boxes(t: Terrain): void {
    const { cfg, ground: g } = t;
    const { viewOnly } = this.app;
    const open = [...this.body.querySelectorAll('details')].map((d) => d.open);
    const box = (i: number, on: boolean, title: string, ...kids: (HTMLElement | null)[]): HTMLElement => h('details', { class: 'tn-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids.filter((x): x is HTMLElement => !!x));
    const p = (text: string, cls = 'dim'): HTMLElement => h('p', { class: cls }, own(text));
    const row = (...kids: (HTMLElement | null)[]): HTMLElement => h('div', { class: 'tn-row' }, ...kids.filter((x): x is HTMLElement => !!x));
    const line = (label: string, on: boolean, pick: string, none: Partial<TerrainCfg>): HTMLElement => h('div', { class: 'tn-line' }, own(label), this.run(on ? '다시 고르기' : '고르기', pick), ...(on ? [this.button('빼기', () => this.to(none))] : []));
    const picked = t.layers.filter((l) => l.on).map((l) => l.name);
    const told = (l: Terrain['layers'][number]): string => [...(l.points ? [uiFill('점 {0}', String(l.points))] : []), ...(l.lines ? [uiFill('선 {0}', String(l.lines))] : []), ...(l.blank ? [uiFill('높이 없음 {0}', String(l.blank))] : [])].join(', ');
    const layer = (l: Terrain['layers'][number], on: boolean, take: (on: boolean) => void): HTMLElement => this.check(own(`${l.name} (${told(l)})`), on, take);
    const rim = g && !cfg.trim && g.rim.count && g.rim.longest > 5 * g.rim.usual ? nice(3 * g.rim.usual) : 0;
    const source = box(0, !g, '지반',
      ...(INSUNITS_NAMES[t.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[6, 4, 5, 1, 2].map((u): [string, string, boolean] => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr, true])], String(cfg.mm), (v) => this.to({ mm: Number(v) })))]),
      viewOnly ? null : row(this.button('측량 파일 넣기(CSV · 엑셀)', () => this.file.click())),
      ...(t.layers.length ? [p(uiText('높이를 읽을 도면층')), ...t.layers.map((l) => layer(l, l.on, (on) => this.to({ layers: on ? [...picked, l.name] : picked.filter((x) => x !== l.name) })))] : []),
      this.field('점의 Z', this.select([['auto', '알아서'], ['draw', '도면 단위'], ['m', 'm', true]], cfg.zunit, (v) => this.to({ zunit: v as TerrainCfg['zunit'] }))),
      this.check('Z가 0인 점도 높이 0으로 쓰기', cfg.zero, (zero) => this.to({ zero })),
      line(`${uiText('꺾이는 선(옹벽 · 도랑 · 능선)')}${cfg.breaks.length ? ` (${cfg.breaks.length})` : ''}`, cfg.breaks.length > 0, 'BREAK', { breaks: [] }),
      line(uiText('바깥 경계'), !!cfg.edge, 'EDGE', { edge: null }),
      line(`${uiText('빼는 자리(건물)')}${cfg.holes.length ? ` (${cfg.holes.length})` : ''}`, cfg.holes.length > 0, 'HOLE', { holes: [] }),
      this.field('이보다 긴 바깥 변은 벗기기(m)', this.number(cfg.trim, (trim) => this.to({ trim }), (v) => v >= 0)),
      ...(rim ? [h('p', { class: 'bad' }, own(uiFill('바깥에 긴 세모가 {0}개 있습니다. 가장 긴 변 {1} m, 보통 {2} m.', String(g!.rim.count), fixed(g!.rim.longest, 1), fixed(g!.rim.usual, 1))), document.createTextNode(' '), this.button(uiFill('{0} m로 벗기기', String(rim)), () => this.to({ trim: rim })))] : []),
      viewOnly || !g ? null : row(this.run('삼각망 넣기', 'MESH')),
    );
    const lines = box(1, !!g, '등고선',
      this.field('간격(m)', this.number(cfg.step, (step) => this.to({ step }), (v) => v >= 0.01)),
      this.field('굵은 선은 몇 줄마다', this.number(cfg.major, (major) => this.to({ major }), (v) => Number.isInteger(v) && v >= 1)),
      this.check('매끈하게', cfg.smooth, (smooth) => this.to({ smooth })),
      ...(g ? [p(uiFill('등고선 {0}줄', String(t.lines.length)))] : []),
      viewOnly || !t.lines.length ? null : row(this.run('등고선 넣기', 'CONTOUR', true)),
    );
    const { plan } = cfg;
    const planned = plan === 'level' || plan === 'slope' || plan === 'pit';
    const volume = box(2, plan !== 'none', '깎기와 쌓기',
      this.field('계획면', this.select(Object.entries(PLAN_NAMES), plan, (v) => this.to({ plan: v as PlanKind }))),
      planned ? this.field('계획고(m)', this.number(cfg.z, (z) => this.to({ z }), () => true)) : null,
      plan === 'slope' ? this.field('기울기(%)', this.number(cfg.grade, (grade) => this.to({ grade }), () => true)) : null,
      plan === 'slope' ? line(uiText('기준점과 올라가는 방향'), !!cfg.base, 'SLOPE', { base: null, toward: null }) : null,
      plan === 'pit' ? this.field('깎는 비탈 1 : n (0은 곧추선 벽)', this.number(cfg.cutSide, (cutSide) => this.to({ cutSide }), (v) => v >= 0)) : null,
      plan === 'pit' ? this.field('쌓는 비탈 1 : n (0은 곧추선 벽)', this.number(cfg.fillSide, (fillSide) => this.to({ fillSide }), (v) => v >= 0)) : null,
      ...(plan === 'ground' ? t.layers.filter((l) => !l.on).map((l) => layer(l, cfg.other.includes(l.name), (on) => this.to({ other: on ? [...cfg.other, l.name] : cfg.other.filter((x) => x !== l.name) }))) : []),
      plan === 'none' ? null : line(uiText(plan === 'pit' ? '바닥' : '계획면의 범위'), !!cfg.floor, 'FLOOR', { floor: null }),
      ...(t.lack ? [p(uiText(LACK[t.lack]), 'bad')] : []),
      ...(t.short ? [p(uiText('비탈이 땅에 닿기 전에 지반이 끝납니다. 양이 실제보다 적습니다: 더 넓게 측량한 점이 있어야 합니다.'), 'bad')] : []),
      ...(t.work.length
        ? [
            this.table(t.volumeRows(uiText).slice(1), uiText('토공량')),
            this.field('흐트러짐 L', this.number(cfg.swell, (swell) => this.to({ swell }))),
            this.field('다짐 C', this.number(cfg.pack, (pack) => this.to({ pack }))),
            ...(t.axis ? [] : [p(uiText('「단면」에서 중심선을 고르면 평균 단면법의 값을 나란히 보입니다.'))]),
            row(viewOnly ? null : this.run('토공량표 넣기', 'VOLUME', true), viewOnly ? null : this.run('깎고 쌓는 테두리 넣기', 'ZONE'), this.button('CSV로 저장', () => this.save(t, 'volume', 'csv')), this.button('엑셀로 저장', () => this.save(t, 'volume', 'xlsx'))),
          ]
        : []),
    );
    const cut = box(3, !!t.axis, '단면',
      line(uiText('중심선'), !!cfg.axis, 'AXIS', { axis: null }),
      this.field('횡단의 간격(m)', this.number(cfg.every, (every) => this.to({ every }), (v) => v >= 0.1)),
      this.field('횡단의 왼쪽 폭(m)', this.number(cfg.left, (left) => this.to({ left }), (v) => v >= 0)),
      this.field('횡단의 오른쪽 폭(m)', this.number(cfg.right, (right) => this.to({ right }), (v) => v >= 0)),
      this.field('가로의 축척 1 :', this.number(cfg.hs, (hs) => this.to({ hs }))),
      this.field('세로의 축척 1 :', this.number(cfg.vs, (vs) => this.to({ vs }))),
      ...(t.axis
        ? [
            p(uiFill('중심선 {0} m, 횡단 {1}개', fixed(t.axis.long, 2), String(t.cross.length))),
            this.table(t.stationRows(uiText).slice(1), uiText('측점마다의 토공량')),
            row(...(viewOnly ? [] : [this.run('종단면도 넣기', 'PROFILE', true), this.run('횡단면도 넣기', 'CROSS', true), this.run('측점마다의 표 넣기', 'STATIONS')]), this.button('CSV로 저장', () => this.save(t, 'stations', 'csv')), this.button('엑셀로 저장', () => this.save(t, 'stations', 'xlsx'))),
          ]
        : []),
    );
    this.body.replaceChildren(source, lines, volume, cut);
  }
  private table([head, ...rows]: string[][], label: string): HTMLElement {
    return h('div', { class: 'tn-scroll', tabindex: '0', role: 'group', 'aria-label': label }, h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...head!.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c)))))));
  }
  private save(t: Terrain, what: 'volume' | 'stations', kind: 'csv' | 'xlsx'): void {
    const rows = what === 'volume' ? t.volumeRows(uiText) : t.stationRows(uiText);
    const stem = baseName(t.st.saveName);
    const sheet = t.csv(rows);
    const [csv, xlsx] = what === 'volume' ? [uiFill('{0}_토공량.csv', stem), uiFill('{0}_토공량.xlsx', stem)] : [uiFill('{0}_측점토공량.csv', stem), uiFill('{0}_측점토공량.xlsx', stem)];
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), csv);
    const nums = new Set(sheet.columns.flatMap((_, i) => (what === 'volume' ? (i > 1 ? [i] : []) : [i])));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (what === 'volume' && !i ? 34 : 16)), rows[0]![0]!, { cols: nums, places: 2 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), xlsx));
  }
  private go(pts: readonly P2[]): void {
    const r = this.t ? 5 / this.t.k : 5;
    const b = pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    if (pts.length) showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }

  // --- 그림 ---------------------------------------------------------------------------

  /** 마지막에 그린 그림과 그 열쇠 */
  private kept: { key: string; c: HTMLCanvasElement } | null = null;

  private paint(q: QuickPaint): void {
    const { t, app } = this;
    if (!t) return;
    if (this.el) this.el.hidden = app.active !== t.st || !!t.st.blockEdit;
    if (app.active !== t.st || t.st.space !== MODEL_SPACE || t.st.blockEdit) return;
    if (t.late && !app.busyCommand) queueMicrotask(() => {
      if (this.t !== t || !t.late) return;
      t.load();
      this.render();
    });
    const { g, W } = q;
    const [o, x, y] = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }].map((p) => ((c) => W(c.x, c.y))(t.back(p))) as [P2, P2, P2];
    const m = [x.x - o.x, x.y - o.y, y.x - o.x, y.y - o.y, o.x, o.y] as const;
    const { canvas } = g;
    const key = [...m, this.turn, q.dark, canvas?.width, canvas?.height, q.area.x0, q.area.y0, q.area.x1, q.area.y1].join();
    if (canvas && this.kept?.key !== key) {
      const c = document.createElement('canvas');
      [c.width, c.height] = [canvas.width, canvas.height];
      const to = c.getContext('2d');
      this.kept = to ? { key, c } : null;
      if (to) {
        to.setTransform(g.getTransform());
        this.draw(t, to, m, q);
      }
    }
    if (this.kept?.key !== key) return this.draw(t, g, m, q);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.kept.c, 0, 0);
    g.restore();
  }
  /** m의 자리로 그린다. 선의 굵기는 화소로 준 것을 축척으로 나눈다 */
  private draw(t: Terrain, g: CanvasRenderingContext2D, m: readonly [number, number, number, number, number, number], { dark, area }: Pick<QuickPaint, 'dark' | 'area'>): void {
    const px = 1 / (Math.hypot(m[0], m[1]) || 1);
    const [gray, line, bold, red, blue, green, warn] = dark ? ['rgba(160,170,180,.35)', '#d9a066', '#ffc27a', 'rgba(255,96,80,.38)', 'rgba(80,150,255,.38)', '#57d68d', '#ff7a6b'] : ['rgba(80,90,100,.35)', '#a86a2c', '#7a4310', 'rgba(210,60,40,.30)', 'rgba(30,100,220,.28)', '#1c7f45', '#c0321f'];
    const trace = (pts: readonly P2[], closed: boolean): void => {
      pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      if (closed) g.closePath();
    };
    // 한 경로에 선이 수만 개면 그리는 데 몇 초가 든다(세모 4만 개에 3초): 점 BATCH개쯤마다 끊어 그리고, 보이지 않는 조각은 넣지 않는다
    const batch = (list: Iterable<{ pts: readonly P2[]; closed: boolean }>, ink: () => void): void => {
      let n = 0;
      g.beginPath();
      for (const l of list) {
        trace(l.pts, l.closed);
        if ((n += l.pts.length) < BATCH) continue;
        ink();
        g.beginPath();
        n = 0;
      }
      if (n) ink();
    };
    const stroke = (list: Iterable<{ pts: readonly P2[]; closed: boolean }>, color: string, wide: number, dash: number[] = []): void => {
      g.strokeStyle = color;
      g.lineWidth = wide * px;
      g.setLineDash(dash.map((d) => d * px));
      batch(list, () => g.stroke());
    };
    const seen = (ring: readonly P2[]): boolean => {
      const s = ring.map((p) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] }));
      return !(s.every((p) => p.x < area.x0) || s.every((p) => p.x > area.x1) || s.every((p) => p.y < area.y0) || s.every((p) => p.y > area.y1));
    };
    const rings = (list: readonly { ring: readonly P2[] }[]): { pts: readonly P2[]; closed: boolean }[] => list.flatMap((x) => (seen(x.ring) ? [{ pts: x.ring, closed: true }] : []));
    g.save();
    g.transform(...m);
    g.lineJoin = 'round';
    for (const cut of [true, false]) {
      g.fillStyle = cut ? red! : blue!;
      batch(rings(t.work.filter((w) => w.cut === cut)), () => g.fill());
    }
    // 세모가 여덟 화소보다 작으면 등고선을 가리는 얼룩이 될 뿐이다
    if (t.ground && t.ground.rim.usual > 8 * px) stroke(rings(t.base), gray!, 1);
    const { major } = t.cfg;
    const big = (k: number): boolean => major > 1 && k % major === 0;
    stroke(t.lines.filter((l) => !big(l.k)), line!, 1);
    stroke(t.lines.filter((l) => big(l.k)), bold!, 2);
    const { edge, holes, floor } = t.rings;
    stroke([...(edge ? [edge] : []), ...holes].map((pts) => ({ pts, closed: true })), green!, 1.5, [6, 4]);
    if (floor) stroke([{ pts: floor, closed: true }], green!, 2);
    if (t.axis) {
      stroke([{ pts: t.axis.pts, closed: false }], green!, 2, [12, 3, 3, 3]);
      const [l, r] = [t.cfg.left, t.cfg.right];
      stroke(t.cross.map((c) => ({ pts: [{ x: c.p.x - c.u.y * l, y: c.p.y + c.u.x * l }, { x: c.p.x + c.u.y * r, y: c.p.y - c.u.x * r }], closed: false })), green!, 1);
    }
    for (const { at } of [...(t.ground?.odd ?? []), ...(t.ground?.same ?? []), ...(t.ground?.crossing ?? [])]) {
      g.beginPath();
      g.arc(at.x, at.y, 8 * px, 0, Math.PI * 2);
      g.strokeStyle = warn!;
      g.lineWidth = 2 * px;
      g.setLineDash([]);
      g.stroke();
    }
    g.restore();
  }
}
