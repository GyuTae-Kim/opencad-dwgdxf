/**
 * 지붕 물량의 판과 화면의 그림(ROOFQTY — 827차). 셈은 roof.ts와 edit/roof. 판의 꼴은 기초 · 슬래브 물량(slab-ui.ts)과 같다
 *  - 도면 위에 면마다의 번호와 기운 넓이와 낮아지는 쪽의 화살표를, 선마다의 이름을 색과 함께 보인다. 모르는 면은 붉게 칠한다
 *  - 줄을 누르면 그 면의 물매 · 낮아지는 쪽 · 처마 높이 · 쓰임을 정하고, 선의 이름을 고친다
 *  - 도면은 「표 넣기」를 누를 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { toCsv } from '../edit/extract';
import { inRing } from '../edit/light/calc';
import { fixed } from '../edit/points/frame';
import { type Name, type Roof, type Run, type Stuff, type StuffLack, type Use, type Why, stuffLacks } from '../edit/roof/calc';
import { LIMITS, type RoofCfg, newStuffId } from '../edit/roof/mark';
import { pitchOf } from '../edit/roof/words';
import { dot, far, mid, toSeg } from '../edit/runs/plane';
import { writeXlsx } from '../edit/util/xlsx';
import { boundsOf } from '../edit/wallqty/faces';
import type { App, CommandContext } from './app';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { LINES, NAMES, type RoofQty, WHYS, degOf, gradeText, roofOf } from './roof';
import { RUN_STYLE, onTop } from './runqty-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import { type QuickPaint, canvasUiFont } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const PAGE = 12;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const panels = new WeakMap<App, RoofPanel>();
const m2 = (v: number): string => fixed(v / 1e6, 2);
const KINDS: Record<Exclude<Roof['kind'], 'roof'>, string> = { hole: '뚫린 데', isle: '무엇인지 모르는 도형', band: '좁은 띠', off: '세지 않음', join: '둘러싼 면과 한 면' };
const LACKS: Record<StuffLack, string> = { w: '한 장의 가로', h: '한 장의 길이', lapW: '옆으로 겹치는 폭', lapH: '길이로 겹치는 폭', waste: '버리는 몫', on: '대는 선', over: '겹치는 폭보다 큰 한 장' };

/** ROOFQTY: arg는 판의 단추가 준다 — PICK 지붕의 선 고르기, T 표 넣기, S 넣은 표 맞추기, D 셈한 마루와 추녀 그리기 */
export async function roofQty(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new RoofPanel(app);
  panels.set(app, panel);
  const act = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && !['T', 'S'].includes(act)) await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  if (app.active !== st || ctx.signal?.aborted) return;
  const set = roofOf(app, st);
  if (!act) return panel.show(set);
  // 도면에서 고르거나 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(true);
  try {
    if (act === 'T') await panel.table(ctx, set);
    else if (act === 'S') await panel.refit(ctx, set);
    else if (act === 'D') panel.drawn(set, set.drawFolds(ctx));
    else if (act === 'PICK') {
      const list = await ctx.getSelection('지붕의 둘레와 마루 · 추녀 · 골의 선 선택:');
      if (list.length && app.active === st && !ctx.signal?.aborted) panel.picked(set, list);
    }
  } finally {
    panel.asking(false);
  }
}

class RoofPanel {
  private el: HTMLElement | null = null;
  private set: RoofQty | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '면과 선의 줄' });
  private readonly forms = h('div', {});
  private readonly acts = h('div', { class: 'rq-acts' });
  /** 고른 면의 자리(read.faces의 차례)나 고른 선의 이름과 그 가운데 하나 */
  private face = -1;
  private line: Name | null = null;
  private one = -1;
  private all = false;
  private old = false;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '지붕 물량' }, h('div', { class: 'rq-head' }, h('h2', {}, '지붕 물량'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.forms), this.acts);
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
  show(set: RoofQty): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) [this.face, this.line, this.one, this.all, this.old] = [-1, null, -1, false, false];
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.roofs = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.roofs = null;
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

  // --- 명령에서 부르는 것 ---------------------------------------------------------------------

  async table(ctx: CommandContext, set: RoofQty): Promise<void> {
    if (!set.roofs.some((f) => f.area !== null)) return ctx.print('셀 지붕면이 없습니다.', 'err');
    if ((await set.insertTable(ctx)) && this.set === set) {
      this.old = false;
      this.render();
      this.tell(uiText('표를 넣었습니다. 평면이나 값을 고친 뒤 「넣은 표 맞추기」를 누르면 지금 값으로 바꿉니다.'));
    }
  }
  async refit(ctx: CommandContext, set: RoofQty): Promise<void> {
    const done = await set.refit(ctx);
    if (this.set !== set) return;
    this.old = false;
    this.render();
    this.tell(uiText(done ? '넣은 표를 지금 값에 맞췄습니다.' : '바꿀 것이 없습니다.'));
  }
  drawn(set: RoofQty, n: number): void {
    if (this.set !== set) return;
    if (set.late) set.load();
    this.render();
    this.tell(n ? uiFill('마루 · 추녀 · 골의 선 {0}개를 도면에 그렸습니다. 명령 취소 한 번으로 되돌립니다.', String(n)) : uiText('그릴 선이 없습니다.'), !n);
  }
  picked(set: RoofQty, list: readonly string[]): void {
    if (this.set !== set) this.show(set);
    set.set({ picks: [...new Set([...set.cfg.picks, ...list])] });
    [this.face, this.line] = [-1, null];
    this.render();
    this.tell(set.roofs.length ? uiFill('고른 선에서 지붕면 {0}개를 읽었습니다.', String(set.roofs.length)) : uiText('고른 선이 닫힌 면을 이루지 않습니다.'), !set.roofs.length);
  }

  // --- 칸 --------------------------------------------------------------------------------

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
  private input(value: string, change: (text: string, back: () => void) => void, hint = '', mode: 'decimal' | 'text' = 'decimal'): HTMLInputElement {
    const i = h('input', { type: 'text', inputmode: mode, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value, ...(hint ? { placeholder: hint } : {}) }) as HTMLInputElement;
    i.addEventListener('change', () => change(i.value.trim(), () => void (i.value = value)));
    return i;
  }
  /** 한계 안의 수. 비우면 null */
  private number(value: number | null, [lo, hi]: readonly [number, number], take: (v: number | null) => void, hint = ''): HTMLInputElement {
    return this.input(value === null ? '' : String(value), (text, back) => {
      const v = parseDecimal(text);
      if (!text) return take(null);
      if (v >= lo && v <= hi) return take(v);
      back();
      this.tell(uiFill('{0}에서 {1} 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.', String(lo), String(hi)), true);
    }, hint);
  }
  /** 물매: 단위까지 적은 글만 받는다. 비우면 빈 글 */
  private pitch(value: string, take: (v: string) => void, hint = ''): HTMLInputElement {
    return this.input(value, (text, back) => {
      if (!text || pitchOf(text) !== null) return take(text);
      back();
      this.tell(uiText('물매는 4/10, 40 %, 22°처럼 단위까지 적으십시오. 앞의 값으로 두었습니다.'), true);
    }, hint, 'text');
  }
  private check(label: string, on: boolean, change: (on: boolean) => void): HTMLElement {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = on;
    i.addEventListener('change', () => change(i.checked));
    return h('div', { class: 'rq-line' }, h('label', {}, i, h('span', {}, label)));
  }
  private to(cfg: Partial<RoofCfg>): void {
    this.done(() => this.set?.set(cfg));
  }
  /** 바꾸고 다시 적는다. 앞의 알림은 옛것이다 */
  private done(change: () => void): void {
    change();
    this.result.hidden = true;
    this.render();
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    if (!set.read.faces[this.face]) this.face = -1;
    if (this.line && !set.read.runs.some((r) => r.name === this.line)) [this.line, this.one] = [null, -1];
    const at = document.activeElement;
    const nameOf = (x: Element): string | null | undefined => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    this.notes(set);
    this.rows(set);
    this.boxes(set);
    const none = !set.roofs.some((f) => f.area !== null);
    const put = this.button(this.old ? '넣은 표 맞추기' : '표 넣기', () => void this.app.run('ROOFQTY', this.old ? 'S' : 'T'), true);
    const csv = this.button('CSV로 저장', () => this.save(set, 'csv'));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, 'xlsx'));
    put.disabled = csv.disabled = xlsx.disabled = none;
    put.hidden = this.app.viewOnly;
    this.acts.replaceChildren(put, csv, xlsx);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
    void set.tableLate().then((late) => {
      if (this.set !== set || late === this.old) return;
      this.old = late;
      this.render();
    });
  }

  private notes(set: RoofQty): void {
    const p = (text: string, cls = '', ...more: Node[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const { read, roofs, cfg, seen } = set;
    const t = set.total();
    let more = false;
    const spots = (say: string, list: readonly { pts: readonly Vec2[]; text: string; face?: number }[], cls = 'bad'): HTMLElement[] => {
      if (!list.length) return [];
      if (list.length > PAGE) more = true;
      return [p(`${say} ${list.length}`, cls, document.createTextNode(' '), ...list.slice(0, this.all ? Infinity : PAGE).map((x) => h('button', { type: 'button', translate: 'no', 'aria-label': `${say} ${x.text}`, onclick: () => (x.face === undefined ? this.go(x.pts) : this.pick(set, x.face, true)) }, x.text)))];
    };
    const faces = (list: readonly Roof[]): { pts: Vec2[]; text: string; face: number }[] => list.map((f, i) => ({ pts: f.loops[0]!, text: String(f.no || i + 1), face: read.faces.indexOf(f) }));
    const why = (w: Why): Roof[] => roofs.filter((f) => f.why.includes(w));
    const kind = (k: Roof['kind']): Roof[] => read.faces.filter((f) => f.kind === k);
    const against = roofs.filter((f) => f.arrow && f.u && f.from !== 'arrow' && dot(f.arrow, f.u) < 0.9);
    const other = roofs.filter((f) => f.read && f.g !== null && Math.abs(f.read.v - f.g) > 1e-6);
    const off = read.runs.filter((r) => r.off > 0);
    const shut = this.said.querySelector('details');
    this.said.replaceChildren(
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「지붕의 선」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(this.old ? [p(uiText('넣은 표가 지금의 평면이나 값과 다릅니다.'), 'bad')] : []),
      ...(set.gone ? [p(uiFill('고른 선 가운데 {0}개가 지워졌습니다.', String(set.gone)), 'bad')] : []),
      ...(roofs.length ? [p(uiFill('지붕면 {0}개 · 평면 {1} m² · 기운 넓이 {2} m²', String(roofs.length), fixed(t.plan, 2), (t.least ? '≥ ' : '') + fixed(t.area, 2)))] : [p(uiText('닫힌 면을 찾지 못했습니다. 「지붕의 선」에서 도면층을 고르거나 선을 고르십시오.'), 'bad')]),
      ...(!cfg.trust && (seen.pitches || seen.arrows) && roofs.some((f) => f.read || f.arrow) ? [p(uiFill('도면에서 물매 {0}개와 화살표 {1}개를 읽었습니다. 그림에서 맞는지 보고 「물매와 처마」에서 쓰기를 켜십시오.', String(roofs.filter((f) => f.read).length), String(roofs.filter((f) => f.arrow).length)))] : []),
      ...spots(uiText('물매를 모르는 면. 넓이에 넣지 않았습니다.'), faces(why('pitch'))),
      ...spots(uiText('낮아지는 쪽을 모르는 면. 닿은 선을 길이에 넣지 않았습니다.'), faces(why('dir'))),
      ...spots(uiText('끝이 떨어진 선이 들어 덜 나뉘었을 수 있는 면. 넓이에 넣지 않았습니다.'), faces(why('loose'))),
      ...spots(uiText('지붕면 안의, 무엇인지 모르는 도형. 빼고 셌습니다.'), faces(kind('isle'))),
      ...spots(uiText('두 면의 높이가 다른 선. 그려진 자리가 물매와 맞지 않습니다.'), off.map((r) => ({ pts: r.pts, text: `${uiText(LINES[r.name])} ${fixed(r.off, 0)} mm` }))),
      ...spots(uiText('도면의 화살표와 다른 쪽으로 본 면'), faces(against)),
      ...spots(uiText('도면에 적힌 물매와 다른 값을 쓴 면'), faces(other)),
      ...spots(uiText('면을 나누지 못한, 끝이 떨어진 선'), read.loose.map((l, i) => ({ pts: [l.a, l.b], text: String(i + 1) }))),
      ...spots(uiText('이름을 모르는 선의 토막'), read.dark.map((l, i) => ({ pts: [l.a, l.b], text: String(i + 1) }))),
      ...spots(uiText('뚫린 데로 보고 뺀 자리'), faces(kind('hole')), 'dim'),
      ...spots(uiText('좁은 띠라 세지 않은 자리'), faces(kind('band')), 'dim'),
      ...(more && !this.all ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      h('details', shut?.open ? { open: true } : {}, h('summary', {}, '셈한 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x))),
      this.result,
    );
  }

  private rows(set: RoofQty): void {
    const { faces, runs } = set.read;
    const t = set.total();
    const head = (...cols: string[]): HTMLElement => h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, uiText(c))));
    const open = (on: boolean, detail: () => HTMLElement): HTMLElement[] => (on ? [h('tr', { class: 'on' }, h('td', { colspan: '4' }, detail()))] : []);
    const face = (f: Roof, i: number): HTMLElement[] => {
      const on = this.face === i;
      const label = f.no ? String(f.no) : uiText(KINDS[f.kind as keyof typeof KINDS]);
      return [h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(on), 'aria-label': f.no ? uiFill('지붕면 {0}', String(f.no)) : `${label} ${i + 1}`, onclick: () => this.pick(set, i) }, label), ...(f.why.length ? [h('small', {}, f.why.map((w) => uiText(WHYS[w])).join(' · '))] : [])), h('td', {}, f.no ? set.pitchText(f) : ''), h('td', {}, m2(f.plan)), h('td', {}, !f.no ? '' : f.area === null ? '?' : m2(f.area))), ...open(on, () => this.faceOf(set, f))];
    };
    const line = (l: (typeof t.lines)[number]): HTMLElement[] => {
      const on = this.line === l.name;
      return [h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => this.pickLine(set, l.name) }, uiText(LINES[l.name]))), h('td', {}, String(l.n)), h('td', {}, fixed(l.plan, 2)), h('td', {}, (t.short ? '≥\u00a0' : '') + fixed(l.long, 2))), ...open(on, () => this.lineOf(set, runs.filter((r) => r.name === l.name)))];
    };
    const shown = faces.flatMap((f, i) => (f.kind !== 'band' || i === this.face || this.all ? face(f, i) : []));
    this.body.hidden = !faces.length;
    this.body.replaceChildren(
      h('table', { translate: 'no' }, h('thead', {}, head('면', '물매', '평면 넓이(m²)', '기운 넓이(m²)')), h('tbody', {}, ...shown)),
      ...(t.lines.length ? [h('table', { translate: 'no' }, h('thead', {}, head('선', '개수', '평면 길이(m)', '기운 길이(m)')), h('tbody', {}, ...t.lines.flatMap(line)))] : []));
  }
  /** 고른 면에 정하는 것. 표는 번역층이 건드리지 않으므로 여기의 글은 모두 화면의 말로 적는다 */
  private faceOf(set: RoofQty, f: Roof): HTMLElement {
    const mine = set.ownOf(f);
    const put = (to: Parameters<RoofQty['face']>[1]): void => this.done(() => set.face(f, to));
    const ways = f.ways.map((u): [string, string, boolean] => ((d) => [String(d), `${ARROWS[Math.round(d / 45) % 8]} ${d}°`, true])(Number(fixed(degOf(u), 1))));
    const dir = mine?.dir;
    const now = dir === undefined ? '' : (ways.find(([v]) => Math.abs(Number(v) - dir) < 0.15)?.[0] ?? String(dir));
    const uses: [string, string][] = ([['', f.no ? '지붕면' : '앱이 정함'], ...(f.no && !f.why.includes('loose') ? [] : [['roof', '지붕면이 맞음'] as [string, string]]), ['hole', '뚫린 데'], ...(f.no ? [] : [['join', '둘러싼 면과 한 면'] as [string, string]]), ['off', '세지 않음']] as [string, string][]).map(([v, t]) => [v, uiText(t)]);
    return h('div', { class: 'rq-said' },
      ...(f.no ? [
        ...(f.read ? [h('p', {}, own(uiFill('도면에 적힌 물매: {0}', f.read.said)))] : []),
        this.field(uiText('이 면의 물매'), this.pitch(mine?.pitch ?? '', (v) => put({ pitch: v || undefined }), f.g !== null && !mine?.pitch ? gradeText(f.g) : '')),
        this.field(uiText('낮아지는 쪽'), this.select([['', f.u && dir === undefined ? `${uiText('앱이 정함')} ${ARROWS[Math.round(degOf(f.u) / 45) % 8]} ${Number(fixed(degOf(f.u), 1))}°` : uiText('앱이 정함'), true], ...ways, ...(now && !ways.some(([v]) => v === now) ? [[now, `${now}°`, true] as [string, string, boolean]] : [])], now, (v) => put({ dir: v ? Number(v) : undefined }))),
        this.field(uiText('이 면의 처마 높이(m)'), this.number(mine?.eave === undefined ? null : mine.eave / 1000, [LIMITS.eave[0] / 1000, LIMITS.eave[1] / 1000], (v) => put({ eave: v === null ? undefined : Math.round(v * 1e6) / 1000 }), set.cfg.eave === null ? '' : String(set.cfg.eave / 1000))),
      ] : []),
      this.field(uiText('쓰임'), this.select(uses.some(([v]) => v === (mine?.use ?? '')) ? uses : [...uses, [mine!.use!, uiText(mine!.use === 'roof' ? '지붕면이 맞음' : '둘러싼 면과 한 면')]], mine?.use ?? '', (v) => put({ use: (v || undefined) as Use | undefined }))));
  }
  /** 고른 이름의 선들: 하나하나의 길이와, 이름 고치기 */
  private lineOf(set: RoofQty, list: readonly Run[]): HTMLElement {
    const r = list[this.one];
    return h('div', { class: 'rq-said' },
      h('p', {}, ...list.slice(0, this.all ? Infinity : 3 * PAGE).map((x, i) => h('button', { type: 'button', 'aria-pressed': String(this.one === i), 'aria-label': `${uiText(LINES[x.name])} ${i + 1}`, onclick: () => ((this.one = this.one === i ? -1 : i), this.render(), this.go(x.pts)) }, String(i + 1)))),
      ...(r ? [
        h('p', {}, own(`${uiFill('평면 {0} m, 기운 길이 {1} m', fixed(r.plan / 1000, 3), fixed(r.long / 1000, 3))}${r.off ? ` · ${uiText('두 면의 높이가 다름')} ${fixed(r.off, 0)} mm` : ''}`)),
        this.field(uiText('이 선의 이름'), this.select([['', uiText('앱이 정함')], ...NAMES.filter((n) => n !== 'rim').map((n): [string, string] => [n, uiText(LINES[n])]), ['-', uiText('세지 않음')]], ((e) => (e ? (e.name ?? '-') : ''))(set.cfg.edges.find((e) => ((p) => r.pts.slice(1).some((q, i) => far(mid(r.pts[i]!, q), p) < 50))(set.to(e)))), (v) => this.done(() => (set.name(r, v === '' ? undefined : v === '-' ? null : (v as Name)), (this.one = -1))))),
      ] : []),
      ...(set.cfg.edges.length ? [h('div', { class: 'rq-row' }, this.button(uiText('고친 이름 모두 버리기'), () => this.to({ edges: [] })))] : []));
  }

  private boxes(set: RoofQty): void {
    const { cfg } = set;
    const open = [...this.forms.querySelectorAll(':scope>details')].map((d) => (d as HTMLDetailsElement).open);
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const layers = set.layers.slice(0, this.all ? Infinity : 2 * PAGE).map((l) => {
      const c = h('input', { type: 'checkbox' }) as HTMLInputElement;
      c.checked = l.wall;
      c.addEventListener('change', () => this.to({ layers: set.layers.filter((o) => (o.key === l.key ? c.checked : o.wall)).map((o) => o.key) }));
      return h('div', { class: 'rq-line' }, h('label', {}, c, own(set.st.layers.get(l.key)?.name ?? set.st.doc.layers.get(l.key)?.name ?? l.key)));
    });
    const m = ([lo, hi]: readonly [number, number]): [number, number] => [lo / 1000, hi / 1000];
    this.forms.replaceChildren(
      box(0, true, '물매와 처마',
        this.field('모든 면의 물매', this.pitch(cfg.pitch, (pitch) => this.to({ pitch }), '4/10')),
        this.check('도면에 적힌 물매와 화살표 쓰기', cfg.trust, (trust) => this.to({ trust })),
        this.check('화살표가 높은 쪽을 가리킴', cfg.uphill, (uphill) => this.to({ uphill })),
        this.field('처마 높이(m)', this.number(cfg.eave === null ? null : cfg.eave / 1000, m(LIMITS.eave), (v) => this.to({ eave: v === null ? null : Math.round(v * 1e6) / 1000 }))),
        h('p', { class: 'dim' }, '면마다 다르면 면의 줄을 눌러 넣으십시오. 처마 높이를 넣으면 이웃한 면의 높이가 마루와 추녀와 골에서 맞는지도 봅니다. 물매는 앱이 정하지 않습니다.'),
        ...(cfg.faces.length ? [h('div', { class: 'rq-row' }, this.button('면마다 정한 것 모두 버리기', () => this.to({ faces: [] })))] : [])),
      box(1, !set.roofs.length || !set.mm, '지붕의 선',
        ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[4, 5, 6, 1, 2].map((u): [string, string, boolean] => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr, true])], String(cfg.mm), (v) => this.to({ mm: Number(v) })))]),
        h('div', { class: 'rq-row' }, this.button('선 고르기', () => void this.app.run('ROOFQTY', 'PICK')), ...(cfg.picks.length ? [this.button('고른 선 버리기', () => this.to({ picks: [] }))] : [])),
        ...(cfg.picks.length ? [h('p', { class: 'dim' }, own(uiFill('고른 선 {0}개만 봅니다.', String(cfg.picks.length - set.gone))))] : [h('p', { class: 'dim' }, '지붕의 둘레와 마루 · 추녀 · 골을 그린 도면층을 고릅니다.'), ...layers, ...(cfg.layers ? [h('div', { class: 'rq-row' }, this.button('이름으로 고르기', () => this.to({ layers: null })))] : [])])),
      box(2, cfg.draft, '마루와 추녀 셈하기', ...this.draft(set)),
      box(3, cfg.stuff.length > 0, '자재의 장수', ...cfg.stuff.map((s, i) => this.stuff(set, s, i)),
        h('div', { class: 'rq-row' }, this.button('지붕면의 자재 더하기', () => this.to({ stuff: [...cfg.stuff, { ...BLANK, id: newStuffId(cfg.stuff), on: 'area' }] })), this.button('선의 자재 더하기', () => this.to({ stuff: [...cfg.stuff, { ...BLANK, id: newStuffId(cfg.stuff), on: [] }] }))),
        h('p', { class: 'dim' }, '한 장의 크기와 겹치는 폭과 버리는 몫은 앱이 정하지 않습니다. 겹치지 않거나 버리지 않으면 0을 넣으십시오. 면에는 넓이로, 선에는 줄마다 따로 이어 셉니다. 추녀와 골에서 비스듬히 자르는 것은 버리는 몫에 넣으십시오.')),
    );
  }
  /** 둘레만 그린 지붕(828차): 변마다 처마인지 박공인지와 물매를 정하고, 셈한 선을 보고 도면에 그린다 */
  private draft(set: RoofQty): HTMLElement[] {
    const { cfg, drafts } = set;
    const many = drafts.length > 1;
    let no = 0;
    const side = (x: (typeof drafts)[number]['rims'][number]): HTMLElement => {
      no++;
      const name = uiFill('변 {0} · {1} m', String(no), fixed(far(x.a, x.b) / 1000, 2));
      const kind = this.select([['', '처마'], ['g', '박공']], x.g === null ? 'g' : '', (v) => this.done(() => set.rim(x, v ? { gable: true } : {})));
      kind.setAttribute('aria-label', `${name} ${uiText('처마나 박공')}`);
      const slope = this.pitch(x.own?.pitch ?? '', (v) => this.done(() => set.rim(x, v ? { pitch: v } : {})), x.g ? gradeText(x.g) : '');
      slope.setAttribute('aria-label', `${name} ${uiText('물매')}`);
      slope.hidden = x.g === null;
      return h('div', { class: 'rq-row' }, h('button', { type: 'button', class: 'btn', translate: 'no', 'aria-label': uiFill('{0} 보기', name), onclick: () => this.go([x.a, x.b]) }, name), kind, slope);
    };
    const told = (d: (typeof drafts)[number], i: number): HTMLElement => {
      const head = many ? `${uiFill('지붕 {0}', String(i + 1))}: ` : '';
      if (d.lack) return h('p', { class: 'bad' }, own(head + uiText(d.lack === 'eave' ? '모두 박공입니다. 처마가 하나는 있어야 합니다.' : '물매를 넣으십시오. 평평한 지붕에는 마루가 없습니다.')));
      if (d.stuck) return h('p', { class: 'bad' }, own(head + uiText(STUCKS[d.stuck.why])), document.createTextNode(' '), h('button', { type: 'button', onclick: () => this.go([d.stuck!.at]) }, '그 자리 보기'));
      const sums = (['ridge', 'hip', 'valley', 'bend'] as const).flatMap((n) => ((l) => (l.length ? [`${uiText(LINES[n])} ${l.length} · ${fixed(l.reduce((m, f) => m + Math.hypot(far(f.a, f.b), f.za - f.zb), 0) / 1000, 2)} m`] : []))(d.folds.filter((f) => f.name === n)));
      return h('p', {}, own(head + (sums.length ? sums.join(', ') : uiText('한쪽으로만 흐르는 지붕이라 그릴 선이 없습니다.'))));
    };
    const sides = drafts.flatMap((d) => d.rims);
    const more = sides.length > PAGE && !this.all;
    const put = this.button('셈한 선을 도면에 그리기', () => void this.app.run('ROOFQTY', 'D'));
    put.hidden = this.app.viewOnly;
    return [
      this.check('둘레만 그린 지붕에서 셈해 보이기', cfg.draft, (draft) => this.to({ draft })),
      ...(!cfg.draft ? [] : [
        this.check('안쪽의 뚫린 데는 중정(그 둘레도 처마)', cfg.yard, (yard) => this.to({ yard })),
        ...(drafts.length ? [] : [h('p', {}, '둘레만 그린 지붕이 없습니다. 마루나 추녀를 이미 그린 지붕은 셈하지 않습니다.')]),
        ...sides.slice(0, more ? PAGE : Infinity).map(side),
        ...(more ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
        ...drafts.map(told),
        ...(drafts.some((d) => d.folds.length) ? [h('div', { class: 'rq-row' }, put)] : []),
      ]),
      h('p', { class: 'dim' }, '처마가 모두 한 높이인 지붕입니다. 변마다 처마인지 박공인지, 다르면 물매도 고르십시오. 기운 면들이 만나는 데를 점선으로 보이고, 단추를 누를 때만 도면에 그립니다. 풀리지 않으면 그리지 않고 어디서 그런지 말합니다.'),
    ];
  }
  private stuff(set: RoofQty, s: Stuff, i: number): HTMLElement {
    const { cfg } = set;
    const put = (to: Partial<Stuff>): void => this.to({ stuff: cfg.stuff.map((x) => (x.id === s.id ? { ...x, ...to } : x)) });
    const flat = s.on === 'area';
    const lacks = stuffLacks(s);
    const n = set.count(s);
    const t = set.total();
    const least = flat ? t.least : t.short;
    const name = s.name || uiFill('자재 {0}', String(i + 1));
    return h('div', { class: 'rq-stuff' },
      this.field('이름', this.input(s.name, (v) => put({ name: v.slice(0, 80) }), uiFill('자재 {0}', String(i + 1)), 'text')),
      ...(flat ? [this.field('한 장의 가로(mm)', this.number(s.w, LIMITS.size, (w) => put({ w })))] : []),
      this.field(flat ? '한 장의 세로, 물매 쪽(mm)' : '하나의 길이(mm)', this.number(s.h, LIMITS.size, (v) => put({ h: v }))),
      ...(flat ? [this.field('옆으로 겹치는 폭(mm)', this.number(s.lapW, LIMITS.lap, (lapW) => put({ lapW })))] : []),
      this.field(flat ? '물매 쪽으로 겹치는 폭(mm)' : '이어 겹치는 길이(mm)', this.number(s.lapH, LIMITS.lap, (lapH) => put({ lapH }))),
      this.field('버리는 몫(%)', this.number(s.waste, LIMITS.waste, (waste) => put({ waste }))),
      ...(s.on === 'area' ? [] : ((on) => NAMES.filter((x) => x !== 'rim' && x !== 'bend' && (on.includes(x) || t.lines.some((l) => l.name === x))).map((x) => this.check(LINES[x], on.includes(x), (yes) => put({ on: yes ? [...on, x] : on.filter((o) => o !== x) }))))(s.on)),
      n === null ? h('p', { class: 'bad' }, own(uiFill('{0}: 셈하려면 넣으십시오: {1}', name, lacks.map((l) => uiText(LACKS[l])).join(', ')))) : h('p', {}, own(uiFill('{0}: {1}장', name, (least ? '≥ ' : '') + String(n)))),
      h('div', { class: 'rq-row' }, ((b) => (b.setAttribute('aria-label', uiFill('{0} 지우기', name)), b))(this.button('지우기', () => this.to({ stuff: cfg.stuff.filter((x) => x.id !== s.id) })))));
  }

  private save(set: RoofQty, kind: 'csv' | 'xlsx'): void {
    const stem = baseName(set.st.saveName);
    const sheet = set.csv(uiText);
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_지붕물량.csv', stem));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (i < 3 || i === 9 ? 22 : 14)), uiText('지붕 물량표'), { cols: new Set([3, 4, 5, 6, 7, 8]), places: 3 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_지붕물량.xlsx', stem)));
  }

  /** 줄을 누르면 그 면이 판에 가리지 않게 보인다. 다시 누르면 푼다 */
  private pick(set: RoofQty, i: number, keep = false): void {
    [this.face, this.line, this.one] = [this.face === i && !keep ? -1 : i, null, -1];
    this.render();
    if (this.face >= 0) this.go(set.read.faces[i]!.loops[0]!);
  }
  private pickLine(set: RoofQty, name: Name): void {
    [this.line, this.one, this.face] = [this.line === name ? null : name, -1, -1];
    this.render();
    if (this.line) this.go(set.read.runs.filter((r) => r.name === name).flatMap((r) => r.pts));
  }
  /** mm의 자리들로 */
  private go(pts: readonly Vec2[]): void {
    const { set } = this;
    if (!set || !pts.length) return;
    const r = 1500 / set.k;
    const b = pts.map(set.back).reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }

  // --- 그림 ------------------------------------------------------------------------------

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
    const [blue, red, halo] = dark ? ['#5aaaff', '#ff7a6b', 'rgba(0,0,0,.75)'] : ['#1959c8', '#c0321f', 'rgba(255,255,255,.85)'];
    const at = (p: Vec2): Vec2 => ((q) => W(q.x, q.y))(set.back(p));
    const path = (pts: readonly Vec2[], shut: boolean): void => {
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(at(p)));
      if (shut) g.closePath();
    };
    const write = (text: string, x: number, y: number, color: string): void => {
      [g.strokeStyle, g.lineWidth, g.fillStyle] = [halo!, 3, color];
      g.strokeText(text, x, y);
      g.fillText(text, x, y);
    };
    g.save();
    [g.lineJoin, g.lineCap, g.textAlign, g.textBaseline] = ['round', 'round', 'center', 'middle'];
    const { faces, runs, loose } = set.read;
    faces.forEach((f, i) => {
      if (f.kind === 'band' || f.kind === 'off' || f.kind === 'join') return;
      const bad = f.kind === 'isle' || f.area === null;
      g.fillStyle = bad ? red! : f.kind === 'hole' ? halo! : blue!;
      g.globalAlpha = i === this.face ? 0.42 : this.face >= 0 || this.line ? 0.08 : 0.17;
      g.beginPath();
      for (const l of f.loops) path(l, true);
      g.fill('evenodd');
    });
    g.globalAlpha = 1;
    // 선: 이름마다의 색. 고른 이름과 고른 하나는 굵게
    const own0 = runs.filter((r) => r.name === this.line);
    for (const r of runs) {
      const on = this.line === r.name && (this.one < 0 || own0[this.one] === r);
      g.strokeStyle = COLORS[r.name][dark ? 0 : 1];
      g.globalAlpha = on || !this.line ? 1 : 0.3;
      g.lineWidth = on ? 5 : 2.5;
      g.beginPath();
      path(r.pts, false);
      g.stroke();
    }
    g.globalAlpha = 1;
    // 셈해 보이는 선과, 둘레의 변의 번호
    g.setLineDash([9, 5]);
    for (const f of set.drafts.flatMap((d) => d.folds)) {
      [g.strokeStyle, g.lineWidth] = [COLORS[f.name][dark ? 0 : 1], 2.5];
      g.beginPath();
      path([f.a, f.b], false);
      g.stroke();
    }
    g.font = canvasUiFont(13);
    set.drafts.flatMap((d) => d.rims).forEach((x, i) => {
      const [p, q] = [at(x.a), at(x.b)];
      const l = Math.hypot(q.x - p.x, q.y - p.y);
      // 지붕은 변의 왼쪽이고 화면의 y는 아래로 는다: 바깥 14픽셀
      if (l > 22) write(x.g === null ? `${i + 1} ${uiText(LINES.gable)}` : String(i + 1), (p.x + q.x) / 2 - (14 * (q.y - p.y)) / l, (p.y + q.y) / 2 + (14 * (q.x - p.x)) / l, COLORS[x.g === null ? 'gable' : 'eave'][dark ? 0 : 1]);
    });
    [g.strokeStyle, g.lineWidth] = [red!, 2];
    g.setLineDash([5, 4]);
    g.beginPath();
    for (const l of loose) path([l.a, l.b], false);
    g.stroke();
    g.setLineDash([]);
    // 이름은 글이 들어갈 만큼 긴 선에만
    g.font = canvasUiFont(12);
    for (const r of runs) {
      const k = r.pts.length >> 1;
      const [a, b] = [at(r.pts[k - 1]!), at(r.pts[k]!)];
      const text = uiText(LINES[r.name]);
      if (Math.hypot(a.x - b.x, a.y - b.y) > 14 * text.length + 20 || this.line === r.name) write(text, (a.x + b.x) / 2, (a.y + b.y) / 2, COLORS[r.name][dark ? 0 : 1]);
    }
    const ink = dark ? '#e6f0ff' : '#0d2f66';
    for (const f of faces) {
      if (!f.no) continue;
      const heart = heartOf(f);
      const c = at(heart);
      const box = f.loops[0]!.map(at).reduce((m, p) => [Math.min(m[0]!, p.x), Math.min(m[1]!, p.y), Math.max(m[2]!, p.x), Math.max(m[3]!, p.y)], [Infinity, Infinity, -Infinity, -Infinity]) as [number, number, number, number];
      const roomy = Math.min(box[2] - box[0], box[3] - box[1]) > 64;
      g.font = canvasUiFont(14);
      write(String(f.no), c.x, c.y - (roomy ? 9 : 0), f.area === null ? red! : ink);
      g.font = canvasUiFont(12);
      if (roomy) write(f.area === null ? '?' : `${m2(f.area)} m²`, c.x, c.y + 8, f.area === null ? red! : ink);
      if (!f.u || !f.g || !roomy) continue;
      // 낮아지는 쪽의 화살표: 화면에서 늘 같은 길이
      const u = at({ x: heart.x + 1000 * f.u.x, y: heart.y + 1000 * f.u.y });
      const [dx, dy] = ((l) => [(u.x - c.x) / l, (u.y - c.y) / l] as const)(Math.hypot(u.x - c.x, u.y - c.y) || 1);
      const [s, e] = [14, 36].map((k) => ({ x: c.x + k * dx - 34 * dy, y: c.y + k * dy + 34 * dx })) as [Vec2, Vec2];
      [g.strokeStyle, g.lineWidth] = [blue!, 2];
      g.beginPath();
      g.moveTo(s.x, s.y);
      g.lineTo(e.x, e.y);
      for (const k of [1, -1]) {
        g.moveTo(e.x, e.y);
        g.lineTo(e.x - 8 * dx - 5 * k * dy, e.y - 8 * dy + 5 * k * dx);
      }
      g.stroke();
    }
    g.restore();
  }
}
/** 번호를 적을 자리: 둘레와 뚫린 데에서 가장 먼 데. 면마다 한 번만 찾는다 */
const hearts = new WeakMap<Roof, Vec2>();
function heartOf(f: Roof): Vec2 {
  const had = hearts.get(f);
  if (had) return had;
  const b = boundsOf(f.loops[0]!);
  let best = { p: f.at, d: -1 };
  for (let i = 1; i < 16; i++) for (let k = 1; k < 16; k++) {
    const p = { x: b.minX + ((b.maxX - b.minX) * i) / 16, y: b.minY + ((b.maxY - b.minY) * k) / 16 };
    if (!f.loops.reduce((on, l) => (inRing(l, p) ? !on : on), false)) continue;
    const d = f.loops.reduce((m, l) => l.reduce((n, a, j) => Math.min(n, toSeg(p, a, l[(j + 1) % l.length]!).d), m), Infinity);
    if (d > best.d * (1 + 1e-9)) best = { p, d };
  }
  hearts.set(f, best.p);
  return best.p;
}
const ARROWS = ['\u2192', '\u2197', '\u2191', '\u2196', '\u2190', '\u2199', '\u2193', '\u2198'];
const BLANK: Omit<Stuff, 'id' | 'on'> = { name: '', w: null, h: null, lapW: null, lapH: null, waste: null };
/** 어두운 바탕과 밝은 바탕에서 */
const COLORS: Record<Name, readonly [string, string]> = { ridge: ['#ff9f43', '#a34700'], hip: ['#ffd166', '#7a5a00'], valley: ['#57d6e8', '#00687a'], bend: ['#c9b6ff', '#5b3fb0'], eave: ['#57d68d', '#11703a'], gable: ['#ff9ad1', '#a3206c'], top: ['#b7c4d6', '#44566c'], wall: ['#d7a98c', '#7a4322'], rim: ['#b7c4d6', '#44566c'], hole: ['#b7c4d6', '#44566c'] };
const STUCKS = { parallel: '나란한 두 변의 물매가 달라, 만나는 데에서 어느 면이 위인지 정해지지 않습니다.', notch: '박공이 오목한 귀에 닿아 벽이 지붕 위로 서므로 이어진 지붕이 아닙니다.', lost: '둘레가 꼬였거나 너무 좁아 풀지 못했습니다.' } as const;
const HOW = [
  '면마다 물매로 기운 평면을 세웁니다. 기운 넓이는 평면 넓이에 √(1 + 물매²)을 곱한 것이고, 선의 기운 길이는 평면 길이와 두 끝의 높이 차에서 낸 것입니다. 추녀와 골은 물매보다 완만하게 기울므로 물매를 그대로 곱하지 않습니다.',
  '낮아지는 쪽은 바깥으로 난 처마 변의 바깥쪽입니다. 박공이 있는 면은 이웃한 면과 마루 · 추녀 · 골에서 높이가 맞는 쪽을 고르고, 하나로 정해지지 않으면 모른다고 합니다. 안쪽으로 낮아지는 지붕(가운데가 골인 지붕)은 화살표를 쓰거나 면마다 쪽을 고르십시오. 그림의 화살표로 맞는지 보십시오.',
  '마루는 두 면이 갈라져 낮아지는 수평한 선, 추녀는 그런 기운 선, 골은 두 면이 모여 낮아지는 선입니다. 한쪽으로만 흐르며 꺾이는 데는 물매가 바뀌는 선입니다. 바깥 선은 수평에서 45°까지가 처마나 높은 쪽의 끝이고 나머지가 박공입니다.',
  '합각처럼 높이가 떨어진 선은 높은 면에는 박공으로, 낮은 면에는 벽에 닿는 데로 저마다의 길이로 셉니다. 처마 높이를 넣으면 단이 진 지붕도 그렇게 봅니다.',
  '두 면의 높이가 10 mm 넘게 다르면 그려진 선이 물매와 맞지 않는다고 말합니다. 길이는 더 긴 쪽으로 셉니다. 처마 높이를 모르면 선을 따라 벌어진 만큼만 봅니다.',
  '지붕면 안에 홀로 그린 도형은 두 대각선(X)을 그었거나 천창 · 굴뚝 · OPEN이라고 적었으면 뚫린 데로 뺍니다. 아니면 무엇인지 모른다고 하고 빼고 셉니다. 0.04 m²보다 작은 것과 부호를 두른 것은 빼지 않습니다.',
  '벌어진 선은 3 mm까지 잇습니다. 20 mm보다 짧은 토막은 세지 않습니다. 둥근 처마는 꺾은선으로 셉니다.',
  '빗물이 얼마나 흐르는지, 물매와 겹치는 폭이 어느 기준에 맞는지는 말하지 않습니다.',
];
