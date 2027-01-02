/**
 * 주차 구획의 판과 화면의 그림(PARKING — 810차). 셈은 parking.ts와 edit/parking. 판의 꼴은 배관 · 배선 수량(runqty-ui.ts)과 같다
 *  - 센 구획의 표가 먼저이고, 넣은 값보다 좁거나 가까운 데를 번호를 단 단추로 보인다. 놓기 · 번호 · 재기의 값은 접어 둔 칸에 있다
 *  - 선을 찍고 차로 쪽을 고르는 동안 놓일 구획을 미리 그린다. 도면은 「놓기」 「채우기」 「다시 매기기」 「표 넣기」를 누를 때만 바뀌고, 저마다 한 번에 되돌려진다
 */
import type { Vec2 } from '../core/model';
import { MODEL_SPACE } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { toCsv } from '../edit/extract';
import type { Put } from '../edit/parking/fill';
import type { Side } from '../edit/parking/row';
import { edgePieces } from '../edit/geom/edges';
import { type Piece, pieceAt } from '../edit/geom/curve';
import { fixed } from '../edit/points/frame';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { type KindRow, type ParkCfg, type Parking, type Stall, type Trouble, type Way, cornersOf, parkingOf } from './parking';
import { sliced } from './roomkeep';
import { parkBox, putLots } from './parkset-ui';
import { RUN_STYLE, onTop } from './runqty-ui';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import type { QuickPaint } from './view';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
/** 한 번에 보이는 번호 단추와 도면층의 수. 나머지는 「모두 보기」로 */
const PAGE = 12;
/** 커서를 따라 그려 보이는 구획의 수. 놓는 수는 줄지 않는다 */
const DRAFT = 400;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const mm = (v: number): string => String(Math.round(v));

const panels = new WeakMap<App, ParkPanel>();

/** PARKING: arg는 판의 단추가 준다 — LINE 선을 따라 놓기, AREA 두른 자리에 채우기, AVOID 피할 자리 고르기, DRIVE 차가 지나는 길, ZONE 구역 두르기, N · NA 번호 다시 매기기(고친 번호는 두고 · 모두), RELAY 줄 다시 맞추기, SIZE 바꾼 크기로, T 표 넣기, S 넣은 표 맞추기, MANY 여러 도면을 모은 표 넣기 */
export async function parking(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new ParkPanel(app);
  panels.set(app, panel);
  const [act = '', which = ''] = arg?.trim().toUpperCase().split(/\s+/) ?? [];
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE && act !== 'T' && act !== 'S' && act !== 'MANY') await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  const live = (): boolean => app.active === st && !ctx.signal?.aborted;
  if (!live()) return;
  const set = parkingOf(app, st);
  if (!act) return panel.show(set);
  // 도면에서 고르거나 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(true);
  try {
    if (act === 'LINE') await panel.line(ctx, set, live);
    else if (act === 'AREA') await panel.area(ctx, set, live);
    else if (act === 'AVOID') await panel.avoid(ctx, set, live);
    else if (act === 'DRIVE') await panel.driven(ctx, set, live);
    else if (act === 'ZONE') await panel.zone(ctx, set, live);
    else if (act === 'N' || act === 'NA') panel.numbered(ctx, set, act === 'N');
    else if (act === 'RELAY') panel.relaid(ctx, set, null);
    else if (act === 'SIZE') panel.relaid(ctx, set, Number(which));
    else if (act === 'T') await panel.table(ctx, set);
    else if (act === 'S') await panel.refit(ctx, set);
    else if (act === 'MANY') await panel.many(ctx, set);
  } finally {
    panel.asking(false);
  }
}

const WHY: Record<Trouble['why'], string> = {
  aisle: '차로가 {0} mm보다 좁은 데 {1}곳',
  post: '기둥이나 벽이 안에 들어온 구획 {1}곳',
  near: '기둥이나 벽과의 사이가 {0} mm보다 가까운 구획 {1}곳',
  wide: '폭이 넣은 값보다 작은 구획 {1}곳',
  long: '길이가 넣은 값보다 작은 구획 {1}곳',
};

class ParkPanel {
  private el: HTMLElement | null = null;
  private set: Parking | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  private readonly bar = h('progress', { max: '1', value: '0', 'aria-label': '진행' }) as HTMLProgressElement;
  private readonly said = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '주차 구획의 수' });
  private readonly acts = h('div', { class: 'rq-acts' });
  /** 고른 줄과, 보고 있는 구획들 */
  private sel = '';
  private lit = new Set<number>();
  private all = false;
  private old = false;
  private busy = false;

  constructor(private readonly app: App) {}

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '주차 구획' }, h('div', { class: 'rq-head' }, h('h2', {}, '주차 구획'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.said, this.body, this.forms), this.acts);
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
  show(set: Parking): void {
    this.el ??= this.build();
    if (!this.set) this.offBack = closeOnBack(() => this.close());
    if (this.set !== set) {
      [this.sel, this.all, this.old] = ['', false, false];
      this.lit.clear();
    }
    this.set = set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.parking = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.parking = null;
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

  // --- 명령에서 부르는 것 -----------------------------------------------------------------

  /** 점들을 찍는다. 고른 선 · 폴리선 · 호 · 원이 하나 있으면 그것 */
  private async path(ctx: CommandContext, set: Parking, first: string, next: string): Promise<Way[] | null> {
    const { st } = set;
    const [only, ...more] = [...st.selection];
    const e = only && !more.length ? st.doc.entityIndex.get(only) : undefined;
    if (e && (e.type === 'LINE' || e.type === 'LWPOLYLINE' || e.type === 'ARC' || e.type === 'CIRCLE')) {
      this.app.clearSelection();
      const at = (pc: Piece, t: number): Vec2 => (({ x, y }) => ({ x, y }))(pieceAt(pc, t));
      return edgePieces(e, st.doc).flatMap((pc, i): Way[] => [...(i ? [] : [at(pc, 0)]), { ...at(pc, 1), ...(pc.k === 'arc' ? { arc: { c: { x: pc.c.x, y: pc.c.y }, sw: pc.sw } } : {}) }]);
    }
    const pts: Vec2[] = [];
    for (;;) {
      const p = await ctx.getPoint(pts.length > 1 ? next : pts.length ? '다음 점 지정:' : first, { base: pts.at(-1) ?? null, rubber: (q) => [{ pts: [...pts, q].flatMap((v) => [v.x, v.y]) }], drawn: pts.length > 1 ? [{ pts: pts.flatMap((v) => [v.x, v.y]) }] : [] });
      if (!('point' in p)) return 'enter' in p && pts.length > 1 ? pts : null;
      pts.push({ x: p.point.x, y: p.point.y });
    }
  }
  private outlines(set: Parking, rows: readonly Put[]): { pts: number[]; closed: boolean }[] {
    return rows.flatMap((r) => r.list.map((x) => ({ pts: cornersOf(r, x).map(set.away).flatMap((p) => [p.x, p.y]), closed: true }))).slice(0, DRAFT);
  }
  async line(ctx: CommandContext, set: Parking, live: () => boolean): Promise<void> {
    const path = await this.path(ctx, set, '구획의 뒤가 놓일 선의 첫 점 지정:', '다음 점 지정 (끝내려면 Enter):');
    if (!path || !live()) return;
    // 커서가 놓인 쪽이 차로다. 양쪽이면 묻지 않는다
    let side: Side = 1;
    const line = pointsOf(path);
    if (!set.cfg.both) {
      let last = '';
      let drawn: ReturnType<ParkPanel['outlines']> = [];
      const p = await ctx.getPoint('차로가 놓일 쪽 지정:', {
        rubber: (q) => {
          const s = sideOf(line, q);
          if (String(s) !== last) [last, drawn] = [String(s), this.outlines(set, set.along(path, s).rows)];
          return drawn;
        },
      });
      if (!('point' in p) || !live()) return;
      side = sideOf(line, p.point);
    }
    if (set.late) set.load();
    const { rows, missed } = set.along(path, side);
    this.placed(set, set.commit(rows, missed, ctx));
  }
  async area(ctx: CommandContext, set: Parking, live: () => boolean): Promise<void> {
    const list = await ctx.getSelection('구획을 채울 닫힌 폴리선 선택:');
    if (!live() || !list.length) return;
    const rings = list.filter((x) => set.ringOf(x));
    this.show(set);
    if (rings.length !== 1) return this.tell(uiText('닫힌 폴리선 하나를 고르십시오.'), true);
    this.app.clearSelection();
    let turn: number | null = null;
    if (set.cfg.pickTurn) {
      const a = await ctx.getPoint('줄의 방향의 첫 점 지정:');
      if (!('point' in a)) return;
      const b = await ctx.getPoint('둘째 점 지정:', { base: a.point });
      if (!('point' in b) || !live()) return;
      turn = Math.atan2(b.point.y - a.point.y, b.point.x - a.point.x);
    }
    this.busy = true;
    this.render();
    const pause = sliced(() => {});
    let got: Awaited<ReturnType<Parking['fill']>> = null;
    try {
      const gen = set.st.gen;
      got = await set.fill(rings[0]!, turn, async () => {
        await pause();
        // 다른 도면으로 갔거나 명령이나 판을 닫았거나 도면이 바뀌었으면 그친다
        if (!live() || this.set !== set || set.st.gen !== gen) throw new Halted();
      }, (done) => void (this.bar.value = done));
    } catch (e) {
      if (!(e instanceof Halted)) throw e;
    } finally {
      this.busy = false;
      if (this.set === set) this.render();
    }
    if (got && live()) this.placed(set, set.commit(got.rows, got.missed, ctx));
  }
  private placed(set: Parking, n: number): void {
    this.show(set);
    if (!n) return this.tell(uiText('놓을 수 있는 구획이 없습니다. 크기와 차로의 폭, 피할 것을 보십시오.'), true);
    this.tell([uiFill('구획 {0}면을 놓았습니다.', String(n)), ...(set.missed.length ? [uiFill('기둥이나 벽에 걸리는 {0}면은 놓지 않았습니다.', String(set.missed.length))] : [])].join(' '));
  }
  async avoid(ctx: CommandContext, set: Parking, live: () => boolean): Promise<void> {
    const list = await ctx.getSelection('피할 자리를 두른 닫힌 객체 선택:');
    if (!live() || !list.length) return;
    const own = list.filter((x) => set.ringOf(x));
    this.app.clearSelection();
    set.set({ solids: [...new Set([...set.cfg.solids, ...own])] });
    this.show(set);
    this.tell(own.length ? uiFill('피할 자리 {0}개를 더했습니다.', String(own.length)) : uiText('닫힌 폴리선이나 원을 고르십시오.'), !own.length);
  }
  async driven(ctx: CommandContext, set: Parking, live: () => boolean): Promise<void> {
    const path = await this.path(ctx, set, '차가 지나는 길의 첫 점 지정:', '다음 점 지정 (끝내려면 Enter):');
    if (!path || !live()) return;
    if (set.late) set.load();
    set.driveCheck(pointsOf(path));
    this.show(set);
    const bad = set.drive!.notes.length;
    this.tell(bad ? uiFill('이 길에서 걸리거나 돌 자리가 모자란 데 {0}곳', String(bad)) : uiFill('폭 {0} mm의 차가 반지름 {1} mm로 돌아 지납니다.', mm(set.cfg.car), mm(set.cfg.radius)), !!bad);
  }
  async zone(ctx: CommandContext, set: Parking, live: () => boolean): Promise<void> {
    const a = await ctx.getPoint('구역의 첫 번째 구석 지정:');
    if (!('point' in a)) return;
    const p = a.point;
    const b = await ctx.getPoint('반대 구석 지정:', { base: p, rubber: (q) => [{ pts: [p.x, p.y, q.x, p.y, q.x, q.y, p.x, q.y], closed: true, dashed: true }] });
    if (!('point' in b) || !live()) return;
    const { zones } = set.cfg;
    let n = zones.length + 1;
    while (zones.some((z) => z.name === uiFill('구역 {0}', String(n)))) n++;
    set.set({ zones: [...zones, { name: uiFill('구역 {0}', String(n)), rect: [Math.min(p.x, b.point.x), Math.min(p.y, b.point.y), Math.max(p.x, b.point.x), Math.max(p.y, b.point.y)] }] });
    this.show(set);
  }
  numbered(ctx: CommandContext, set: Parking, keep: boolean): void {
    const n = set.renumber(keep, ctx);
    this.show(set);
    this.tell(n ? uiFill('번호 {0}개를 다시 매겼습니다.', String(n)) : uiText('바꿀 것이 없습니다.'));
  }
  /** 줄들을 지금 기둥과 크기에 맞춘다. i = 크기를 바꾼 종류 */
  relaid(ctx: CommandContext, set: Parking, i: number | null): void {
    const kind = i === null ? null : set.cfg.kinds[i];
    if (i !== null && !kind) return;
    const got = set.relay((k) => (kind && k.name === kind.name ? { name: k.name, w: kind.w, l: kind.l } : k), true, true, ctx);
    this.show(set);
    this.tell(got.rows ? uiFill('{0}줄을 다시 놓았습니다. 구획 {1}면이 {2}면이 되었습니다.', String(got.rows), String(got.before), String(got.after)) : uiText('바꿀 것이 없습니다.'));
  }
  async table(ctx: CommandContext, set: Parking): Promise<void> {
    if (!set.stalls.length) return ctx.print('셀 주차 구획이 없습니다.', 'err');
    if ((await set.insertTable(ctx)) && this.set === set) {
      this.old = false;
      this.render();
      this.tell(uiText('표를 넣었습니다. 도면을 고친 뒤 「넣은 표 맞추기」를 누르면 지금 값으로 바꿉니다.'));
    }
  }
  async refit(ctx: CommandContext, set: Parking): Promise<void> {
    const done = await set.refit(ctx);
    if (this.set !== set) return;
    this.old = false;
    this.render();
    this.tell(uiText(done ? '넣은 표를 지금 값에 맞췄습니다.' : '바꿀 것이 없습니다.'));
  }
  async many(ctx: CommandContext, set: Parking): Promise<void> {
    if (!(await putLots(ctx, set)) || this.set !== set) return;
    this.render();
    this.tell(uiText('모은 표를 넣었습니다. 다른 도면을 고치면 다시 세어 새로 넣으십시오.'));
  }

  // --- 칸 ---------------------------------------------------------------------------------

  private run(arg: string): void {
    void this.app.run('PARKING', arg);
  }
  private button(label: string, onclick: () => void, main = false): HTMLButtonElement {
    return h('button', { type: 'button', class: main ? 'btn primary' : 'btn', onclick }, label) as HTMLButtonElement;
  }
  private select(list: readonly (readonly [string, string])[], value: string, change: (v: string) => void): HTMLSelectElement {
    const s = h('select', {}, ...list.map(([v, t]) => h('option', { value: v }, t))) as HTMLSelectElement;
    s.value = value;
    s.addEventListener('change', () => change(s.value));
    return s;
  }
  private field(label: string, control: HTMLElement): HTMLElement {
    return h('label', { class: 'rq-field' }, h('span', {}, label), control);
  }
  /** 수의 칸. 아니면 앞의 값으로 되돌리고 까닭을 말한다. empty = 0을 빈 칸으로 */
  private number(value: number, take: (v: number) => void, { max = Infinity, least = 0, empty = '', whole = false, more = {} }: { max?: number; least?: number; empty?: string; whole?: boolean; more?: Record<string, string> } = {}): HTMLInputElement {
    const shown = empty && !value ? '' : String(value);
    const i = h('input', { type: 'text', inputmode: whole ? 'numeric' : 'decimal', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: shown, ...(empty ? { placeholder: empty } : {}), ...more }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = empty && !i.value.trim() ? 0 : parseDecimal(i.value);
      if (Number.isFinite(v) && v >= least && v <= max && (!whole || Number.isInteger(v))) return take(v);
      i.value = shown;
      this.tell(max < Infinity ? uiFill('{0}부터 {1}까지의 수를 넣으십시오. 앞의 값으로 두었습니다.', String(least), String(max)) : least > 0 ? uiText('0보다 큰 수를 넣으십시오. 앞의 값으로 두었습니다.') : uiText('0 이상의 수를 넣으십시오. 앞의 값으로 두었습니다.'), true);
    });
    return i;
  }
  private text(value: string, take: (v: string) => void, more: Record<string, string> = {}): HTMLInputElement {
    const i = h('input', { type: 'text', value, translate: 'no', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', ...more }) as HTMLInputElement;
    i.addEventListener('change', () => take(i.value.trim()));
    return i;
  }
  private check(label: string, on: boolean, change: (on: boolean) => void, keep = false): HTMLElement {
    const i = h('input', { type: 'checkbox' }) as HTMLInputElement;
    i.checked = on;
    i.addEventListener('change', () => change(i.checked));
    return h('div', { class: 'rq-line' }, h('label', {}, i, h('span', keep ? { translate: 'no' } : {}, label)));
  }
  private to(cfg: Partial<ParkCfg>): void {
    this.set?.set(cfg);
    this.render();
  }

  private render(): void {
    const { set } = this;
    if (!set || !this.el) return;
    const at = document.activeElement;
    const nameOf = (x: Element): string | null => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    this.notes(set);
    this.rows(set);
    this.boxes(set);
    const none = !set.stalls.length || this.busy;
    const put = this.button(this.old ? '넣은 표 맞추기' : '표 넣기', () => this.run(this.old ? 'S' : 'T'), !none);
    const csv = this.button('CSV로 저장', () => this.save(set, 'csv', false));
    const xlsx = this.button('엑셀로 저장', () => this.save(set, 'xlsx', false));
    const list = this.button('구획 목록 저장', () => this.save(set, 'xlsx', true));
    put.hidden = this.app.viewOnly;
    put.disabled = csv.disabled = xlsx.disabled = list.disabled = none;
    this.acts.replaceChildren(put, csv, xlsx, list);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
    void set.tableLate().then((late) => {
      if (this.set !== set || late === this.old) return;
      this.old = late;
      this.render();
    });
  }

  private notes(set: Parking): void {
    const { stalls, found, cfg } = set;
    const p = (text: string, cls = '', ...more: Node[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    const spots = (say: string, list: readonly { at: Vec2; text: string; who: string; on: readonly number[] }[], cls = 'bad'): HTMLElement[] =>
      list.length ? [p(say, cls, document.createTextNode(' '), ...list.slice(0, this.all ? Infinity : PAGE).map((x) => h('button', { type: 'button', translate: 'no', 'aria-label': x.who, onclick: () => this.go(set, [x.at], x.on) }, x.text)))] : [];
    const mine = stalls.filter((s) => s.e).length;
    const label = (i: number): string => stalls[i]!.no || String(i + 1);
    const mids = (l: readonly { q: readonly Vec2[] }[], say: string): { at: Vec2; text: string; who: string; on: number[] }[] => l.map((d, i) => ({ at: set.away({ x: (d.q[0]!.x + d.q[2]!.x) / 2, y: (d.q[0]!.y + d.q[2]!.y) / 2 }), text: String(i + 1), who: `${say} ${i + 1}`, on: [] }));
    const by = (why: Trouble['why']): HTMLElement[] => {
      const l = set.troubles.filter((t) => t.why === why).sort((a, b) => a.d - b.d);
      return spots(uiFill(WHY[why], mm(l[0]?.want ?? 0), String(l.length)), l.map((t) => ({ at: t.at, on: t.stalls, text: mm(t.d), who: `${uiFill(WHY[why], mm(t.want), '1')} ${label(t.stalls[0]!)} ${mm(t.d)} mm` })));
    };
    const twins = set.twins();
    const seen = set.scales().map((s) => ({ s, h: set.stalls.length && mine ? (attrHeight(set) ?? 0) / s : 0 })).filter((x) => x.h > 0 && x.h < 1.8);
    const long = Math.max(set.missed.length, found.hatched.length, found.rest.length, ...(['aisle', 'post', 'near', 'wide', 'long'] as const).map((w) => set.troubles.filter((t) => t.why === w).length)) > PAGE && !this.all;
    this.said.replaceChildren(
      ...(this.busy ? [h('p', {}, own(uiText('자리를 옮겨 보며 채우는 중…')), document.createTextNode(' '), this.bar)] : []),
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「놓기」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      stalls.length ? p(uiFill('주차 구획 {0}면: 앱이 넣은 것 {1} · 그려져 있던 것 {2}', String(stalls.length), String(mine), String(stalls.length - mine))) : p(uiText('주차 구획이 없습니다. 「놓기」에서 크기와 차로의 폭을 넣고 선을 따라 놓거나 두른 자리에 채우십시오.')),
      ...(this.old ? [p(uiText('도면에 넣은 표가 지금 목록과 다릅니다.'), 'bad')] : []),
      // 종류의 크기를 바꿨으면 이미 놓은 줄도 바꿀지
      ...cfg.kinds.flatMap((k, i) => ((n) => (n ? [p(uiFill('{0}의 지금 크기 {1} × {2}에 맞지 않는 구획 {3}면', k.name, mm(k.w), mm(k.l), String(n)), 'bad', ...(this.app.viewOnly ? [] : [document.createTextNode(' '), h('button', { type: 'button', translate: 'no', onclick: () => this.run(`SIZE ${i}`) }, uiText('이 크기로 줄 다시 놓기'))]))] : []))(set.outsized(k))),
      ...by('post'),
      ...by('near'),
      ...by('aisle'),
      ...by('wide'),
      ...by('long'),
      ...spots(uiFill('번호가 겹친 것 {0}개', String(twins.length)), twins.map((t) => ({ at: stalls[t.stalls[0]!]!.c, on: t.stalls, text: t.no, who: uiFill('겹친 번호 {0}', t.no) }))),
      ...spots(uiFill('기둥이나 벽에 걸려 놓지 않은 자리 {0}곳', String(set.missed.length)), set.missed.map((at, i) => ({ at, on: [], text: String(i + 1), who: uiFill('놓지 않은 자리 {0}', String(i + 1)) })), 'dim'),
      ...(set.drive?.notes.length ? spots(uiFill('폭 {0} mm의 차가 반지름 {1} mm로 도는 길', mm(cfg.car), mm(cfg.radius)), set.drive.notes.map((n) => ((t) => ({ at: n.at, on: [], text: t, who: t }))(n.why === 'short' ? uiFill('{0}번 꺾임은 반지름 {1} mm까지만 돌 수 있음', String(n.no), mm(n.by)) : n.no ? uiFill('{0}번 꺾임에서 {1} mm 걸림', String(n.no), mm(n.by)) : uiFill('곧은 길에서 {0} mm 걸림', mm(n.by))))) : []),
      ...seen.map((x) => p(uiFill('번호가 1/{0} 배치에서 {1} mm로 보입니다. 「번호」에서 글자 높이를 키우고 다시 놓으십시오.', String(x.s), fixed(x.h, 1)), 'bad')),
      ...spots(uiFill('빗금 친 자리 {0}곳은 세지 않았습니다', String(found.hatched.length)), mids(found.hatched, uiText('빗금 친 자리')), 'dim'),
      ...spots(uiFill('줄 끝에 남은, 폭이 다른 자리 {0}곳은 세지 않았습니다', String(found.rest.length)), mids(found.rest, uiText('남은 자리')), 'dim'),
      ...(set.legends ? [p(uiFill('범례로 본 객체 {0}개는 뺐습니다.', String(set.legends)), 'dim')] : []),
      ...(long ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      this.result,
    );
  }

  private rows(set: Parking): void {
    const rows = set.rows();
    const names = set.kindNames();
    const [floor, zone] = [rows.some((r) => r.floor), rows.some((r) => r.zone)];
    const cols = [...(floor ? [uiText('층')] : []), ...(zone ? [uiText('구역')] : []), ...(floor || zone ? [] : [uiText('주차 구획')]), ...names, uiText('합계')];
    const line = (key: string, heads: string[], hits: number[], cells: number[]): HTMLElement => {
      const on = this.sel === key;
      return h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(on), 'aria-label': `${heads.filter(Boolean).join(' ')} ${hits.length}`, onclick: () => this.pick(set, key, hits) }, heads[0] || '\u2013')), ...heads.slice(1).map((x) => h('td', {}, x)), ...cells.map((n) => h('td', {}, String(n))));
    };
    const every = set.stalls.map((_, i) => i);
    const of = (n: string): number => set.stalls.filter((s) => s.kind === n).length;
    const lead = [floor, zone].filter(Boolean).length || 1;
    const out = [
      ...(rows.length > 1 || floor || zone ? rows.map((r) => line(`${r.floor}\n${r.zone}`, [...(floor ? [r.floor || uiText('그 밖')] : []), ...(zone ? [r.zone || (floor ? '' : uiText('그 밖'))] : [])], [...r.by.values()].flat(), [...names.map((n) => r.by.get(n)?.length ?? 0), r.all])) : []),
      line('\n\n', [uiText('합계'), ...Array.from({ length: lead - 1 }, () => '')], every, [...names.map(of), every.length]),
    ];
    this.body.hidden = !set.stalls.length;
    this.body.replaceChildren(h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, ...out)));
  }

  private boxes(set: Parking): void {
    const { cfg } = set;
    const open = [...this.forms.querySelectorAll('details')].map((d) => d.open);
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const edit = !this.app.viewOnly;
    const slant = cfg.angle > 0 && cfg.angle < 90;
    const place = box(0, !set.stalls.length, '놓기',
      ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', ((s) => ((s.value = String(cfg.mm)), s.addEventListener('change', () => this.to({ mm: Number(s.value) })), s))(h('select', {}, h('option', { value: '0' }, '모름'), ...[4, 5, 6, 1, 2].map((u) => h('option', { value: String(INSUNITS_NAMES[u]!.mm), translate: 'no' }, INSUNITS_NAMES[u]!.abbr))) as HTMLSelectElement))]),
      h('p', { class: 'dim' }, '종류의 이름과 크기, 차로의 폭은 직접 정하십시오. 앱은 어느 규정에 맞는지 보지 않습니다.'),
      ...cfg.kinds.flatMap((k, i) => this.kind(cfg, k, i)),
      h('div', { class: 'rq-row' }, this.button('종류 더하기', () => this.to({ kinds: [...cfg.kinds, { ...cfg.kinds.at(-1)!, name: freeName(cfg.kinds), n: 0 }] }))),
      this.field('차로의 폭(mm)', this.number(cfg.aisle, (v) => this.to({ aisle: v }))),
      this.field('기둥 · 벽과의 사이(mm)', this.number(cfg.clear, (v) => this.to({ clear: v }))),
      this.field('줄과 구획이 이루는 각(°)', this.number(cfg.angle, (v) => this.to({ angle: v }), { max: 90 })),
      ...(slant ? [this.field('앞머리가 기우는 쪽', this.select([['1', '줄을 그은 쪽'], ['-1', '그은 반대쪽']], String(cfg.lean), (v) => this.to({ lean: v === '-1' ? -1 : 1 })))] : []),
      this.field('놓기 시작하는 끝', this.select([['', '처음 찍은 끝'], ['b', '반대쪽 끝']], cfg.back ? 'b' : '', (v) => this.to({ back: !!v }))),
      this.check('선의 양쪽에 놓기', cfg.both, (on) => this.to({ both: on })),
      h('div', { class: 'rq-row' }, this.button('선을 따라 놓기', () => this.run('LINE'), true)),
      this.field('채울 때 줄의 짜임', this.select([['2', '두 줄을 맞댐'], ['1', '한 줄마다 차로']], cfg.double ? '2' : '1', (v) => this.to({ double: v === '2' }))),
      this.field('안쪽 줄의 끝에 차로 두기', this.select([['3', '양쪽'], ['1', '앞쪽만'], ['2', '뒤쪽만'], ['0', '두지 않음']], String(cfg.cross), (v) => this.to({ cross: Number(v) as ParkCfg['cross'] }))),
      this.field('줄의 방향', this.select([['', '긴 변이나 기둥을 따라 많은 쪽'], ['p', '두 점으로 고르기']], cfg.pickTurn ? 'p' : '', (v) => this.to({ pickTurn: !!v }))),
      h('p', { class: 'dim' }, '시작하는 자리를 옮겨 보며 가장 많이 들어가는 것으로 놓습니다. 다른 종류의 수는 앞에서부터 놓습니다.'),
      h('div', { class: 'rq-row' }, this.button('두른 자리에 채우기', () => this.run('AREA'), true)),
    );
    const hands = set.hands;
    const numbers = box(1, false, '번호',
      this.field('층', this.text(cfg.floor, (v) => this.to({ floor: v }))),
      this.field('구역', this.text(cfg.zone, (v) => this.to({ zone: v }))),
      this.field('번호 앞에 붙일 글', this.text(cfg.head ?? '', (v) => this.to({ head: v || null }), { placeholder: set.head() })),
      this.field('첫 번호', this.number(cfg.start, (v) => this.to({ start: v }), { empty: uiText('이어서'), whole: true })),
      this.field('자릿수', this.number(cfg.digits, (v) => this.to({ digits: v }), { least: 1, max: 9, whole: true })),
      this.field('도는 차례', this.select([['', '줄마다 같은 쪽에서'], ['z', '갈 지자로']], cfg.zigzag ? 'z' : '', (v) => this.to({ zigzag: !!v }))),
      this.field('글자 높이(mm)', this.number(cfg.tall, (v) => this.to({ tall: v }), { empty: mm(set.tall()) })),
      ...(edit && set.stalls.some((s) => s.m)
        ? hands
          ? [h('p', {}, own(uiFill('사람이 고친 번호가 {0}개 있습니다.', String(hands)))), h('div', { class: 'rq-row' }, this.button('고친 번호는 두고 다시 매기기', () => this.run('N'), true), this.button('모두 새로 매기기', () => this.run('NA')))]
          : [h('div', { class: 'rq-row' }, this.button('번호 다시 매기기', () => this.run('N')))]
        : []),
    );
    const layers = [...set.layers].sort((a, b) => +b.on - +a.on || b.long - a.long);
    const shown = this.all ? layers : layers.slice(0, Math.max(PAGE, layers.filter((l) => l.on).length));
    const picked = layers.filter((l) => l.on).map((l) => l.key);
    const things = box(2, false, '피할 것과 재기',
      h('p', { class: 'dim' }, '기둥과 벽을 그린 도면층을 고르십시오. 여기에 걸리는 구획은 놓지 않고, 차로의 폭도 여기까지 잽니다.'),
      ...shown.map((l) => this.check(`${set.layerName(l.key)} (${fixed(l.long, 1)} m)`, l.on, (on) => this.to({ walls: on ? [...picked, l.key] : picked.filter((k) => k !== l.key) }), true)),
      ...(shown.length < layers.length ? [this.button(uiFill('{0}개 더 보기', String(layers.length - shown.length)), () => ((this.all = true), this.render()))] : []),
      h('div', { class: 'rq-row' }, this.button('피할 자리 고르기', () => this.run('AVOID')), ...(cfg.solids.length ? [h('button', { type: 'button', class: 'btn', translate: 'no', onclick: () => this.to({ solids: [] }) }, uiFill('피할 자리 {0}개 빼기', String(cfg.solids.length)))] : []), ...(edit && set.stalls.some((s) => s.m) ? [this.button('기둥에 맞춰 줄 다시 놓기', () => this.run('RELAY'))] : [])),
      this.field('회전 반지름(mm)', this.number(cfg.radius, (v) => this.to({ radius: v }))),
      this.field('차의 폭(mm)', this.number(cfg.car, (v) => this.to({ car: v }))),
      h('div', { class: 'rq-row' }, this.button('차가 지나는 길 보기', () => this.run('DRIVE')), ...(set.drive ? [this.button('길 지우기', () => ((set.drive = null), this.render()))] : [])),
    );
    const sizes = [...new Set(set.stalls.filter((s) => !s.e && / \u00d7 /.test(s.kind) && !cfg.names[s.kind]).map((s) => s.kind))];
    const named = Object.entries(cfg.names).filter(([, n]) => set.stalls.some((s) => s.kind === n));
    const drawn = box(3, false, '그려져 있던 구획',
      this.check('도면에 선이나 블록으로 그린 구획도 세기', cfg.drawn, (on) => this.to({ drawn: on })),
      ...[...sizes.map((s): [string, string] => [s, '']), ...named].map(([s, n]) => h('label', { class: 'rq-field', translate: 'no' }, h('span', {}, s), this.text(n, (v) => this.to({ names: v ? { ...cfg.names, [s]: v } : Object.fromEntries(Object.entries(cfg.names).filter(([k]) => k !== s)) }), { placeholder: uiText('종류의 이름'), 'aria-label': uiFill('{0} 크기의 이름', s) }))),
      ...cfg.zones.map((z, i) => h('div', { class: 'rq-line' }, ...this.zoneRow(set, z.name, i))),
      h('div', { class: 'rq-row' }, this.button('구역 두르기', () => this.run('ZONE'))),
    );
    const many = box(4, false, '여러 도면', ...parkBox(this.app, set, (text, bad) => this.tell(text, bad), () => this.set === set && this.render()));
    this.forms.replaceChildren(...(edit ? [place, numbers] : [h('details', { hidden: true }), h('details', { hidden: true })]), things, drawn, many);
  }
  private kind(cfg: ParkCfg, k: KindRow, i: number): HTMLElement[] {
    const put = (to: Partial<KindRow>): void => this.to({ kinds: cfg.kinds.map((x, j) => (j === i ? { ...x, ...to } : x)) });
    const name = this.text(k.name, (v) => {
      if (v && !cfg.kinds.some((x, j) => j !== i && x.name === v)) return put({ name: v });
      name.value = k.name;
      this.tell(uiText('비었거나 이미 있는 이름입니다. 앞의 이름으로 두었습니다.'), true);
    }, { class: 'name', 'aria-label': uiFill('{0}의 이름', k.name) });
    const label = (t: string): { more: Record<string, string> } => ({ more: { 'aria-label': `${k.name}: ${uiText(t)}`, translate: 'no', title: uiText(t) } });
    return [
      h('div', { class: 'rq-line' }, name, this.number(k.w, (v) => put({ w: v }), { least: 1, ...label('폭(mm)') }), own('\u00d7'), this.number(k.l, (v) => put({ l: v }), { least: 1, ...label('길이(mm)') }), ...(cfg.kinds.length > 1 ? [h('button', { type: 'button', class: 'off', title: uiText('빼기'), 'aria-label': uiFill('{0} 빼기', k.name), translate: 'no', html: icon('close2'), onclick: () => this.to({ kinds: cfg.kinds.filter((_, j) => j !== i) }) })] : [])),
      ...(i ? [this.field(uiFill('{0}의 수', k.name), this.number(k.n, (v) => put({ n: v }), { whole: true, more: { 'aria-label': uiFill('{0}의 수', k.name) } }))] : []),
    ];
  }
  private zoneRow(set: Parking, value: string, i: number): HTMLElement[] {
    const { zones } = set.cfg;
    const box = this.text(value, (v) => {
      if (v && !zones.some((z, j) => j !== i && z.name === v)) return this.to({ zones: zones.map((z, j) => (j === i ? { ...z, name: v } : z)) });
      box.value = value;
      this.tell(uiText('비었거나 이미 있는 이름입니다. 앞의 이름으로 두었습니다.'), true);
    }, { class: 'name', 'aria-label': uiFill('{0}의 이름', value) });
    return [box, h('button', { type: 'button', class: 'off', title: uiText('빼기'), 'aria-label': uiFill('{0} 빼기', value), translate: 'no', html: icon('close2'), onclick: () => this.to({ zones: zones.filter((_, j) => j !== i) }) })];
  }

  private save(set: Parking, kind: 'csv' | 'xlsx', each: boolean): void {
    const stem = baseName(set.st.saveName);
    const sheet = set.csv(uiText, each);
    const name = uiFill(each ? '{0}_주차구획목록' : '{0}_주차대수', stem);
    if (kind === 'csv') return download(new Blob([toCsv(sheet)], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
    const words = new Set(['층', '구역', '주차 구획', '번호', '종류', '구분'].map(uiText));
    const cols = new Set(sheet.columns.flatMap((c, i) => (words.has(c) ? [] : [i])));
    void writeXlsx([sheet.columns, ...sheet.rows], sheet.columns.map((_, i) => (cols.has(i) ? 12 : 16)), uiText('주차 구획의 수'), { cols, places: 0 }).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`));
  }

  /** 줄을 누르면 그 구획들을 고르고 모두 보인다. 다시 누르면 푼다 */
  private pick(set: Parking, key: string, hits: readonly number[]): void {
    this.sel = this.sel === key ? '' : key;
    this.render();
    if (this.sel) this.go(set, hits.flatMap((i) => set.stalls[i]!.bay.q.map(set.away)), hits, true);
    else this.lit.clear();
  }
  private go(set: Parking, pts: readonly Vec2[], on: readonly number[], whole = false): void {
    const { app } = this;
    this.lit = new Set(on);
    if (!whole) this.sel = '';
    const handles = [...new Set(on.flatMap((i) => set.stalls[i]?.on ?? []))].filter((k) => set.st.doc.entityIndex.has(k));
    if (!app.busyCommand && app.active === set.st && set.st.space === MODEL_SPACE && handles.length) app.setSelection(handles, 'replace');
    const r = 5000 / (set.mm ?? 1);
    const b = pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    if (pts.length) showFree(app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
    app.view.requestOverlay();
  }

  // --- 그림 -------------------------------------------------------------------------------

  private paint({ g, W, dark, area }: QuickPaint): void {
    const { set, app } = this;
    if (!set) return;
    if (this.el) this.el.hidden = app.active !== set.st || !!set.st.blockEdit;
    if (app.active !== set.st || set.st.space !== MODEL_SPACE || set.st.blockEdit) return;
    if (set.late && !app.busyCommand && !this.busy)
      queueMicrotask(() => {
        if (this.set !== set || !set.late || app.busyCommand) return;
        set.load();
        this.lit.clear();
        this.render();
      });
    const [blue, amber, red, green] = dark ? ['#5aaaff', '#ffb84d', '#ff7a6b', '#57d68d'] : ['#1959c8', '#a85b00', '#c0321f', '#1c7f45'];
    const shape = (pts: readonly Vec2[], color: string, wide: number, dash: number[], fill = 0, shut = true): void => {
      const at = pts.map((p) => W(p.x, p.y));
      if (at.every((p) => p.x < area.x0) || at.every((p) => p.x > area.x1) || at.every((p) => p.y < area.y0) || at.every((p) => p.y > area.y1)) return;
      g.beginPath();
      at.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      if (shut) g.closePath();
      if (fill) {
        g.globalAlpha = fill;
        g.fillStyle = color;
        g.fill();
        g.globalAlpha = 1;
      }
      g.strokeStyle = color;
      g.lineWidth = wide;
      g.setLineDash(dash);
      g.stroke();
    };
    const ring = (p: Vec2, color: string): void => {
      const c = W(p.x, p.y);
      g.beginPath();
      g.arc(c.x, c.y, 9, 0, Math.PI * 2);
      g.strokeStyle = color;
      g.lineWidth = 2.5;
      g.setLineDash([]);
      g.stroke();
    };
    g.save();
    set.stalls.forEach((s: Stall, i) => {
      const on = this.lit.has(i);
      if (on || !s.e) shape(s.bay.q.map(set.away), on ? green! : blue!, on ? 3 : 1.5, [], on ? 0.18 : 0.08);
    });
    for (const d of [...set.found.hatched, ...set.found.rest]) shape(d.q.map(set.away), amber!, 1.5, [6, 4]);
    for (const p of set.missed) ring(p, amber!);
    for (const t of set.troubles) ring(t.at, red!);
    for (const z of set.cfg.zones) shape([[0, 1], [2, 1], [2, 3], [0, 3]].map(([x, y]) => ({ x: z.rect[x!]!, y: z.rect[y!]! })), green!, 1.5, [6, 4]);
    if (set.drive) {
      const a = W(0, 0);
      const b = W(set.cfg.car / (set.mm ?? 1), 0);
      // 차의 폭만큼 넓은 띠와 가운데 선
      g.globalAlpha = 0.22;
      g.lineCap = 'butt';
      g.lineJoin = 'round';
      shape(set.drive.line, green!, Math.max(2, Math.hypot(b.x - a.x, b.y - a.y)), [], 0, false);
      g.globalAlpha = 1;
      shape(set.drive.line, green!, 1.5, [8, 5], 0, false);
      for (const n of set.drive.notes) ring(n.at, red!);
    }
    g.restore();
  }
}
class Halted extends Error {}

/** 호가 든 길을 꺾은선으로. 호는 1도씩 */
const pointsOf = (path: readonly Way[]): Vec2[] =>
  path.flatMap(({ x, y, arc }, i) => {
    const a = path[i - 1];
    if (!arc || !a) return [{ x, y }];
    const [r, t0, n] = [Math.hypot(a.x - arc.c.x, a.y - arc.c.y), Math.atan2(a.y - arc.c.y, a.x - arc.c.x), Math.max(1, Math.ceil(Math.abs(arc.sw) * 57.3))];
    return Array.from({ length: n }, (_, k) => (k === n - 1 ? { x, y } : { x: arc.c.x + r * Math.cos(t0 + (arc.sw * (k + 1)) / n), y: arc.c.y + r * Math.sin(t0 + (arc.sw * (k + 1)) / n) }));
  });

/** 커서가 꺾은선의 어느 쪽인지: 가장 가까운 토막에서 */
function sideOf(path: readonly Vec2[], p: Vec2): Side {
  let [best, side]: [number, Side] = [Infinity, 1];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
    if (d < best) [best, side] = [d, dx * (p.y - a.y) - dy * (p.x - a.x) >= 0 ? 1 : -1];
  }
  return side;
}
const freeName = (kinds: readonly KindRow[]): string => {
  let n = kinds.length + 1;
  while (kinds.some((k) => k.name === uiFill('구획 종류 {0}', String(n)))) n++;
  return uiFill('구획 종류 {0}', String(n));
};
/** 넣은 번호의 글자 높이(mm). 가장 작은 것 */
const attrHeight = (set: Parking): number | null => ((l) => (l.length ? l.reduce((m, v) => Math.min(m, v)) * (set.mm ?? 1) : null))(set.stalls.flatMap((s) => s.e?.attribs.filter((a) => a.tag === 'NO').map((a) => a.height) ?? []));
