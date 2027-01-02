/**
 * 평면에서 IFC 만들기의 판과 화면의 그림(IFCEXPORT — 834차, 바닥판과 여러 층은 835차). 셈은 bim.ts(한 층) · bimhouse.ts(층을 쌓음)와 edit/bim. 판의 꼴은 벽 물량(wallqty-ui.ts)과 같다
 *  - 만들 것을 저장하기 전에 표로 보이고, 줄을 누르면 평면에서 그것만 짙게 보인다
 *  - 높이의 칸은 전개도와 벽 물량에서 넣은 값으로 시작하고, 넣은 적이 없으면 비어 있다. 비어 있어 만들지 못하는 것은 번호를 단 단추로 보인다
 *  - 층이 여럿이면 층마다의 줄이 위에 나오고, 줄을 누르면 그 층의 도면으로 가서 그 층의 칸을 보인다. 도면 탭을 바꾸어도 판이 그 도면의 층을 따라간다. 층끼리 맞지 않는 데는 고치지 않고 말한다
 *  - 저장하는 파일은 다시 읽어 평면에서 잰 것과 같은지 본 것뿐이다. 다르면 내지 않고 무엇이 다른지 말한다
 *  - 도면은 바뀌지 않는다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import type { ElevCfg } from '../edit/elev/mark';
import { fixed } from '../edit/points/frame';
import { far } from '../edit/runs/plane';
import type { Fault } from '../edit/wallqty/read';
import type { App, CommandContext } from './app';
import { type BimCfg, type BimLine, type BimSet, LACKS, LIMITS, type NoSlab, WORDS } from './bim';
import { type House, type Joint, type Short, houseOf } from './bimhouse';
import type { DocState } from './docstate';
import { baseName, download } from './export';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { givenFrom } from './openread';
import { RUN_STYLE, onTop } from './runqty-ui';
import { nameOrder } from './nameorder';
import { closeOnBack, h, parseDecimal } from './ui/dom';
import { icon } from './ui/icons';
import type { QuickPaint } from './view';
import { WHY, wasText } from './wallqty';

const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
/** 한 번에 보이는 번호 단추와 도면층의 수. 나머지는 「모두 보기」로 */
const PAGE = 12;
/** 기준점에서 이보다 멀면(mm) 보는 프로그램에서 떨려 보일 수 있다고 말한다 */
const FAR = 1e6;
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const OWNS = { door: '문', window: '창문', open: '트인 데', wall: '벽(빼지 않음)' } as const;
/** 만들지 않은 것이 아니라 알리기만 하는 까닭 */
const MILD: ReadonlySet<Fault['why']> = new Set(['steps', 'wide', 'apart']);
/** 그 종류의 모두에 드는 높이 */
const EVERY: ReadonlySet<keyof typeof LACKS> = new Set(['high', 'room', 'post']);
const SHORTS: Record<Short, string> = { closed: '도면이 닫혀 있음', name: '층의 이름', same: '다른 층과 같은 이름', z: '바닥의 높이', level: '다른 층과 같은 바닥의 높이', base: '맞출 점' };
const NO_SLAB: Record<NoSlab, string> = {
  ask: '바닥을 뚫을지 정하지 않은 데가 있어 바닥판을 만들지 않습니다. 아래에서 정하십시오.',
  leak: '바깥벽이 넓게 트여 바닥판의 둘레를 알 수 없어 만들지 않습니다. 「바닥판」에서 둘레를 그린 도면층을 고르십시오.',
  none: '바닥판의 둘레가 될 닫힌 선을 찾지 못해 만들지 않습니다. 「바닥판」에서 둘레를 그린 도면층을 고르십시오.',
  touch: '뚫은 데가 다른 둘레와 한 점에서 닿아 바닥판을 만들지 못합니다. 두른 구멍을 조금 옮기십시오.',
};
const panels = new WeakMap<App, BimPanel>();

/** IFCEXPORT: arg는 판의 단추가 준다 — AREA 읽을 평면을 네모로 두르기, BASE 기준점 찍기, VOID 바닥을 뚫거나 막을 방 찍기, HOLE 바닥의 구멍 두르기 */
export async function ifcExport(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  const panel = panels.get(app) ?? new BimPanel(app);
  panels.set(app, panel);
  const what = arg?.trim().toUpperCase() ?? '';
  await app.edits.flush(st);
  if (st.space !== MODEL_SPACE) await app.setSpace(MODEL_SPACE);
  await app.ensureScene(st, MODEL_SPACE);
  if (app.active !== st || ctx.signal?.aborted) return;
  const house = panel.homeOf(st) ?? houseOf(app, st);
  house.follow(st);
  await house.gather();
  const { set } = house;
  if (!set || app.active !== st || ctx.signal?.aborted) return;
  if (!what) return panel.show(house);
  // 도면에서 찍는 동안에는 작은 화면에서 판을 접는다
  panel.asking(true);
  try {
    if (what === 'BASE') {
      const p = await ctx.getPoint('IFC의 (0, 0)으로 삼을 점 지정(층마다 같은 데):');
      if (!('point' in p) || app.active !== st || ctx.signal?.aborted) return;
      set.set({ base: [p.point.x, p.point.y], origin: false });
    } else if (what === 'VOID') {
      const p = await ctx.getPoint('바닥을 뚫거나 막을 방 안의 한 점 지정:');
      if (!('point' in p) || app.active !== st || ctx.signal?.aborted) return;
      if (!set.well(p.point)) ctx.print('그 점을 두른 방을 찾지 못했습니다. 「구멍 두르기」로 네모를 두르십시오.', 'err');
    } else if (what === 'HOLE') {
      // 네모는 평면의 벽과 나란하다
      const a = await ctx.getPoint('바닥에 뚫을 네모의 첫 번째 구석 지정:');
      if (!('point' in a)) return;
      const box = (q: Vec2): Vec2[] => set.boxFrom(a.point, q);
      const b = await ctx.getPoint('반대 구석 지정:', { base: a.point, rubber: (q) => [{ pts: box(q).flatMap((v) => [v.x, v.y]), closed: true, dashed: true }] });
      if (!('point' in b) || app.active !== st || ctx.signal?.aborted) return;
      const l = box(b.point);
      if (far(l[0]!, l[1]!) * set.k >= 100 && far(l[1]!, l[2]!) * set.k >= 100) set.set({ cuts: [...set.cfg.cuts, l.flatMap((v) => [v.x, v.y])] });
      else ctx.print('한 변이 100 mm보다 작은 구멍은 만들지 않습니다.', 'err');
    } else if (what === 'AREA') {
      const a = await ctx.getPoint('만들 평면의 첫 번째 구석 지정:');
      if (!('point' in a)) return;
      const p = a.point;
      const b = await ctx.getPoint('반대 구석 지정:', { base: p, rubber: (q) => [{ pts: [p.x, p.y, q.x, p.y, q.x, q.y, p.x, q.y], closed: true, dashed: true }] });
      if (!('point' in b) || app.active !== st || ctx.signal?.aborted) return;
      // 네모를 바꾸면 맞출 점은 앞 네모의 것이다: 층이 여럿이면 다시 찍는다
      if (house.many) set.set({ base: null, origin: false });
      set.setPlan({ area: [Math.min(p.x, b.point.x), Math.min(p.y, b.point.y), Math.max(p.x, b.point.x), Math.max(p.y, b.point.y)] });
    }
    house.join();
    panel.show(house);
  } finally {
    panel.asking(false);
  }
}

class BimPanel {
  private el: HTMLElement | null = null;
  private house: House | null = null;
  /** 지금 보는 층 */
  private set: BimSet | null = null;
  private offBack: () => void = () => {};
  private readonly result = h('p', { role: 'status', hidden: true });
  /** 층마다의 줄. 층이 여럿일 때만 */
  private readonly tower = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '층', hidden: true });
  private readonly said = h('div', { class: 'rq-said' });
  private readonly forms = h('div', {});
  private readonly tail = h('div', { class: 'rq-said' });
  private readonly body = h('div', { class: 'rq-scroll', tabindex: '0', role: 'group', 'aria-label': '만들 것' });
  private readonly acts = h('div', { class: 'rq-acts' });
  private sel = '';
  private spot: Vec2 | null = null;
  private all = false;
  /** 더할 층의 도면: 이 도면이면 빈 글 */
  private more = '';
  /** 읽어 보았는데도 늦은 것으로 남은 판들: 같은 것을 되풀이하지 않는다 */
  private tried = '';

  constructor(private readonly app: App) {
    app.activated.add(() => this.landed());
  }
  /** 도면 탭을 바꾸면 화면의 그림이 비워진다(view.ts의 setState): 그 도면의 층이 있으면 다시 걸고 그 층을 본다. 없으면 판을 숨긴다 */
  private landed(): void {
    const { house, app } = this;
    if (!house || !this.el) return;
    if (!app.docs.includes(house.st)) return this.close();
    const had = this.set;
    const here = !!app.active && house.follow(app.active);
    this.el.hidden = !here;
    if (!here) return;
    app.view.overlay.bim = (q) => this.paint(q);
    if (house.set !== had) [this.sel, this.spot, this.all] = ['', null, false];
    this.result.hidden = true;
    this.render();
  }
  /** 지금 보이는 건물에 그 도면의 층이 있으면 그것 */
  homeOf(st: DocState): House | null {
    return this.house && this.app.docs.includes(this.house.st) && this.house.floors.some((f) => this.house!.docOf(f) === st) ? this.house : null;
  }

  private build(): HTMLElement {
    if (!document.getElementById('rq-style')) document.head.append(h('style', { id: 'rq-style' }, RUN_STYLE));
    const el = h('section', { class: 'rq-panel', 'aria-label': '평면에서 IFC 만들기' }, h('div', { class: 'rq-head' }, h('h2', {}, '평면에서 IFC 만들기'), h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })), h('div', { class: 'rq-main' }, this.tower, this.said, this.body, this.forms, this.tail), this.acts);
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
  show(house: House): void {
    this.el ??= this.build();
    if (!this.house) this.offBack = closeOnBack(() => this.close());
    if (this.set !== house.set) [this.sel, this.spot, this.all] = ['', null, false];
    this.house = house;
    this.set = house.set;
    this.el.hidden = false;
    onTop(this.el);
    this.result.hidden = true;
    this.app.view.overlay.bim = (q) => this.paint(q);
    this.render();
    this.el.querySelector<HTMLElement>('.rq-head button')?.focus({ preventScroll: true });
  }
  close(): void {
    const inside = !!this.el?.contains(document.activeElement);
    this.house = this.set = null;
    this.offBack();
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.bim = null;
    this.app.view.requestOverlay();
    if (inside) (document.activeElement as HTMLElement | null)?.blur();
  }
  asking(on: boolean): void {
    this.el?.classList.toggle('asking', on);
    // 초점이 판의 단추에 남아 있으면 자판으로 친 좌표가 명령행에 닿지 않고, Enter가 그 단추(닫기)를 누른다(835차)
    if (on && this.el?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }
  private tell(text: string, bad = false): void {
    this.result.className = bad ? 'bad' : '';
    this.result.replaceChildren(own(text));
    this.result.hidden = false;
    this.result.scrollIntoView?.({ block: 'nearest' });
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
  /** 한계 안의 수. 비우면 넣지 않은 것이고, 읽지 못하면 앞의 값으로 되돌리고 까닭을 말한다. 지하층의 바닥처럼 빼기가 드는 칸은 글 자판(휴대폰의 수 자판에는 빼기가 없다) */
  private number(value: number | null, [lo, hi]: readonly [number, number], take: (v: number | null) => void, mode = 'decimal'): HTMLInputElement {
    const i = h('input', { type: 'text', inputmode: mode, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: value === null ? '' : String(value) }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = parseDecimal(i.value);
      if (!i.value.trim()) return take(null);
      if (v >= lo && v <= hi) return take(v);
      i.value = value === null ? '' : String(value);
      this.tell(uiFill('{0}에서 {1} 사이의 수를 넣으십시오. 앞의 값으로 두었습니다.', String(lo), String(hi)), true);
    });
    return i;
  }
  private to(cfg: Partial<BimCfg>): void {
    this.set?.set(cfg);
    this.again();
  }
  private plan(cfg: Partial<ElevCfg>): void {
    this.set?.setPlan(cfg);
    this.again();
  }
  /** 칸이 바뀌었다: 층끼리 다시 견준다 */
  private again(): void {
    this.house?.join();
    this.result.hidden = true;
    this.render();
  }
  /** 그 층을 본다. 다른 도면의 것이면 그 도면으로 간다 */
  private async choose(i: number, then?: () => void): Promise<void> {
    const { house, app } = this;
    const d = house?.docOf(house.floors[i]!);
    if (!house || app.busyCommand) return;
    house.now = i;
    [this.set, this.sel, this.spot, this.all] = [house.set, '', null, false];
    if (d && app.active !== d) app.activate(d);
    if (d && d.space !== MODEL_SPACE) await app.setSpace(MODEL_SPACE);
    if (this.house !== house || house.now !== i) return;
    this.result.hidden = true;
    this.render();
    then?.();
  }
  private floorName = (i: number): string => ((f) => f.cfg.name.trim() || `#${i + 1}`)(this.house!.floors[i]!);

  private render(): void {
    const { house } = this;
    if (!house || !this.el) return;
    const set = (this.set = house.set);
    if (set && !set.lines.some((l) => l.key === this.sel)) this.sel = '';
    const at = document.activeElement;
    const nameOf = (x: Element): string | null | undefined => x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? x.textContent;
    const name = at instanceof HTMLElement && this.el.contains(at) ? nameOf(at) : null;
    this.notes(house, set);
    this.rows(house, set);
    this.boxes(house, set);
    const save = this.button('IFC로 저장', () => this.save(house), true);
    save.disabled = !house.ready;
    this.acts.replaceChildren(save);
    if (name) [...this.el.querySelectorAll<HTMLElement>('button,input,select,summary')].find((x) => nameOf(x) === name)?.focus({ preventScroll: true });
    this.app.view.requestOverlay();
  }

  /** 층끼리 맞지 않는 데. 고치지 않고 말한다 */
  private joints(house: House, spots: (say: string, list: readonly { at: Vec2; text: string; i?: number }[], cls?: string) => HTMLElement, p: (text: string, cls?: string, ...more: Node[]) => HTMLElement, go: (at: Vec2, i?: number) => void): HTMLElement[] {
    const mm = (v: number): string => fixed(Math.abs(v), 0);
    return house.joints.flatMap((j: Joint): HTMLElement[] => {
      const { low, high } = j;
      const pair = `${this.floorName(low)} \u2192 ${this.floorName(high)}`;
      const on = (i: number, l: readonly Vec2[], text: (k: number) => string): { at: Vec2; text: string; i: number }[] => l.map((at, k) => ({ at: house.spot(i, at), text: text(k), i }));
      const WHAT = { wall: '벽', post: '기둥', room: '방' } as const;
      // 맞출 점이 틀렸으면 나머지도 모두 어긋난다: 그것만 말한다
      if (j.apart) return [p(pair), p(uiText('두 층이 거의 겹치지 않습니다. 맞출 점을 두 층에서 같은 데에 찍었는지 보십시오.'), 'bad')];
      const out = [
        ...(j.turn ? [p(uiFill('위층의 평면이 {0}° 돌아가 있습니다. 돌려 맞추지 않습니다.', fixed(j.turn, 2)), 'bad')] : []),
        ...(j.told === null ? [] : [p(uiFill('층고는 {0} mm인데 두 바닥의 높이 차는 {1} mm입니다.', mm(j.told), mm(j.rise)), 'bad')]),
        // 같은 만큼 뜬 것은 한 줄: 단추의 수는 그런 벽이 몇인지이고, 누르면 그 가운데 하나로 간다
        ...j.tops.map((t) => ((say) => p(say, 'bad', document.createTextNode(' '), h('button', { type: 'button', translate: 'no', 'aria-label': `${say} ${t.n}`, onclick: () => go(house.spot(low, t.at), low) }, String(t.n))))(uiFill(t.by > 0 ? '{0}의 위와 위층 바닥판 사이가 {1} mm 뜸' : '{0}의 위가 위층 바닥판과 {1} mm 겹침', uiText(WHAT[t.what]), mm(t.by)))),
        ...(j.axes.length ? [spots(uiText('아래층과 어긋난 통심(mm)'), [...j.axes].sort((a, b) => nameOrder(a.name, b.name)).map((x) => ({ at: house.spot(high, x.at), text: `${x.name} ${x.turn ? `${fixed(x.turn, 2)}°` : fixed(x.by, 1)}`, i: high })), 'bad')] : []),
        ...(j.walls.length ? [spots(uiText('아래층의 벽이나 기둥 위에 서지 않은 벽(m)'), on(high, j.walls.map((w) => w.at), (k) => fixed(j.walls[k]!.long / 1000, 2)), 'dim')] : []),
        ...(j.posts.length ? [spots(uiText('아래층의 벽이나 기둥 위에 서지 않은 기둥'), on(high, j.posts, (k) => String(k + 1)), 'dim')] : []),
      ];
      return out.length ? [p(pair), ...out] : [];
    });
  }
  private notes(house: House, set: BimSet | null): void {
    const p = (text: string, cls = '', ...more: Node[]): HTMLElement => h('p', cls ? { class: cls } : {}, own(text), ...more);
    let more = false;
    const spots = (say: string, list: readonly { at: Vec2; text: string; i?: number }[], go: (at: Vec2, i?: number) => void, cls = 'bad'): HTMLElement => {
      if (list.length > PAGE) more = true;
      return p(`${say} ${list.length}`, cls, document.createTextNode(' '), ...list.slice(0, this.all ? Infinity : PAGE).map((x) => h('button', { type: 'button', translate: 'no', 'aria-label': `${say} ${x.text}`, onclick: () => go(x.at, x.i) }, x.text)));
    };
    /** 다른 층의 것이면 그 층으로 가서 */
    const go = (at: Vec2, i?: number): void => (i === undefined || i === house.now ? this.go([at]) : void this.choose(i, () => this.go([at])));
    const dots = (say: string, l: readonly Vec2[], cls = 'bad'): HTMLElement[] => (l.length ? [spots(uiText(say), l.map((at, i) => ({ at, text: String(i + 1) })), go, cls)] : []);
    const shorts = house.shorts();
    const lacking: HTMLElement[] = house.floors.flatMap((f, i) => ((l) => (l.length ? [p(`${this.floorName(i)} \u2014 ${uiText('비었거나 맞지 않는 것')}: ${l.map((x) => uiText(SHORTS[x.why])).join(', ')}${f.set ? '' : ` (${f.doc})`}`, 'bad')] : []))(shorts.filter((x) => x.i === i)));
    // 다른 층에서 만들지 못한 것: 그 층을 누르면 까닭이 나온다
    const rest = house.floors.flatMap((f, i) => (f.set && i !== house.now && (house.lacksAt(i) || f.set.faults.some((x) => !MILD.has(x.why)) || !f.set.lines.length) ? [i] : []));
    const others = rest.length ? [p(uiText('만들지 않는 것이 있는 다른 층'), 'bad', document.createTextNode(' '), ...rest.map((i) => h('button', { type: 'button', translate: 'no', onclick: () => void this.choose(i) }, this.floorName(i))))] : [];
    const joints = this.joints(house, (say, list, cls) => spots(say, list, go, cls), p, go);
    const tail = h('details', (this.tail.querySelector('details') as HTMLDetailsElement | null)?.open ? { open: true } : {}, h('summary', {}, '만드는 법'), ...HOW.map((x) => h('p', { class: 'dim' }, x)));
    this.tail.replaceChildren(p(uiText('보 \u00b7 지붕 \u00b7 계단은 만들지 않습니다. 지붕층의 평면을 층으로 더하면 그 벽과 바닥판만 만듭니다.'), 'dim'), tail);
    if (!set) return void this.said.replaceChildren(...lacking, ...others, ...joints, this.result);
    const { cfg } = set;
    // 모두에 드는 높이는 몇 개인지만, 뚫린 데의 높이는 자리까지
    const blank = [...(cfg.z === null && !house.many ? [uiText('바닥의 높이')] : []), ...[...set.lacks].map(([k, l]) => `${uiText(LACKS[k])}(${l.length})`)];
    const holes = [...set.lacks].filter(([k]) => !EVERY.has(k));
    const faults = (Object.keys(WHY) as Fault['why'][]).flatMap((why) => ((l) => (l.length ? [spots(uiText(why === 'bay' ? '기둥 사이에 두 줄만 그어 보인지 창인지 모르는 데(m)' : WHY[why]), l.map((f, i) => ({ at: f.at, text: wasText(f) || String(i + 1) })), go, MILD.has(why) ? 'dim' : 'bad')] : []))(set.faults.filter((f) => f.why === why)));
    const missed = set.faults.some((f) => !MILD.has(f.why));
    const wells = set.wells.filter((w) => w.open === null);
    this.said.replaceChildren(
      ...lacking, ...others, ...joints,
      ...(house.many ? [p(`${this.floorName(house.now)} (${set.st.saveName})`)] : []),
      ...(set.mm ? [] : [p(uiText('도면에 단위가 없습니다. 「읽을 것」에서 도면 단위 하나의 길이를 고르십시오. 지금은 mm로 보았습니다.'), 'bad')]),
      ...(set.plan.walls?.groups.length ? [] : [p(uiText('벽을 찾지 못했습니다. 「벽으로 볼 도면층」에서 벽을 그린 도면층을 고르십시오.'), 'bad')]),
      ...(blank.length ? [p(`${uiText('비어 있는 값')}: ${blank.join(', ')}`, 'bad')] : []),
      // 창의 높이를 모르면 그 벽도 만들지 않는다
      ...holes.map(([k, l]) => spots(uiFill('만들지 않는 것, 비어 있는 값: {0}', uiText(LACKS[k])), l.map((at, i) => ({ at, text: String(i + 1) })), go)),
      ...(holes.length ? [p(uiText('높이를 모르는 문이나 창이 든 벽은 벽도 만들지 않습니다. 메운 벽이 되기 때문입니다.'), 'dim')] : []),
      ...(missed ? [p(uiText('읽지 못해 만들지 않는 것이 있습니다. 누르면 그 자리로 갑니다.'), 'bad')] : []),
      ...faults,
      ...(set.unsure.length ? [
        spots(uiText('문인지 창인지 모르는 자리'), set.unsure.map((at, i) => ({ at, text: String(i + 1) })), (at) => this.ask(at)),
        ...(this.spot && set.unsure.some((x) => far(x, this.spot!) * set.k < 1) ? [h('p', { role: 'group', 'aria-label': '이 자리를 정하기' }, ...(Object.keys(OWNS) as (keyof typeof OWNS)[]).map((k) => h('button', { type: 'button', onclick: () => this.settle(set, k) }, OWNS[k])))] : []),
        p(uiText('이 자리는 바닥에서 꼭대기까지 뚫고 문도 창도 넣지 않습니다. 번호를 눌러 정하십시오.'), 'dim'),
      ] : []),
      ...(set.over.length ? [spots(uiText('벽보다 높아 벽 위까지만 만든 문과 창(위 끝의 높이 mm)'), set.over, go)] : []),
      ...(set.torn.length ? [spots(uiText('다른 벽이나 기둥이 걸쳐 일부만 뚫은 문과 창(뚫은 폭/온 폭 mm)'), set.torn, go)] : []),
      ...dots('이름이 없는 방', set.nameless, 'dim'),
      ...(set.lostRooms > 0 ? [p(uiFill('벽을 셋 넘게 읽지 못해 방으로 만들지 않은 데 {0}곳', String(set.lostRooms)), 'bad')] : []),
      ...dots('굽은 벽에 닿아 둘레를 잘게 나눈 곧은 선으로 이은 방', set.bent, 'dim'),
      ...dots('기둥인지 가구인지 몰라 만들지 않은 네모와 동그라미', set.maybe, 'dim'),
      ...dots('벽 물량에서 세지 않기로 해 만들지 않은 벽', set.off, 'dim'),
      ...(cfg.slab === null ? [p(uiText('바닥판의 두께가 비어 있어 바닥판을 만들지 않습니다.'), house.many ? 'bad' : 'dim')] : []),
      ...(set.noSlab ? [p(uiText(NO_SLAB[set.noSlab]), 'bad')] : []),
      ...(wells.length ? [
        spots(uiText(set.below === null ? '아래에 층이 있으면 뚫고 없으면 막을 데' : '막기도 뚫기도 하는 데'), wells.map((w, i) => ({ at: w.at, text: w.name || String(i + 1) })), go),
        h('p', {}, h('button', { type: 'button', onclick: () => (set.wellsTo('open'), this.again()) }, '모두 뚫기'), h('button', { type: 'button', onclick: () => (set.wellsTo('shut'), this.again()) }, '모두 막기')),
      ] : []),
      ...dots('바닥판의 둘레가 새는 트인 데', set.leaks),
      ...dots('계단을 그렸는데 바닥을 뚫지 않은 데', set.steps),
      ...(set.outside.length ? [spots(uiText('바닥판 밖에 이름을 적은 방'), set.outside, go)] : []),
      ...dots('바닥을 막은 좁은 데(샤프트)', set.narrow, 'dim'),
      ...(set.bare ? [p(uiFill('방이 없는 외딴 벽과 기둥의 둘레 {0}곳에는 바닥판을 만들지 않습니다.', String(set.bare)), 'dim')] : []),
      ...(set.away > FAR ? [p(uiFill('평면이 기준점에서 {0} m 떨어져 있습니다. 보는 프로그램에서 떨려 보일 수 있으니 「층」에서 기준점을 찍으십시오.', fixed(set.away / 1000, 0)), 'bad')] : []),
      ...(more && !this.all ? [this.button('모두 보기', () => ((this.all = true), this.render()))] : []),
      this.result,
    );
  }
  private ask(at: Vec2): void {
    this.spot = this.spot && far(this.spot, at) < 1e-9 ? null : at;
    this.render();
    if (this.spot) this.go([at]);
  }
  private settle(set: BimSet, as: keyof typeof OWNS): void {
    const at = this.spot!;
    this.spot = null;
    set.settle(at, as);
    this.render();
  }

  private label(l: BimLine): string {
    const kind = uiText(l.kind === 'wall' ? '벽' : l.kind === 'room' ? '방' : l.kind === 'post' ? '기둥' : l.kind === 'slab' ? '바닥판' : WORDS[l.kind]);
    return l.kind === 'wall' ? l.label : [kind, l.label].filter(Boolean).join(' ');
  }
  private rows(house: House, set: BimSet | null): void {
    const cols = ['만들 것', '개수', '넓이(m²)', '부피(m³)'];
    const num = (v: number | null, d: number): string => (v === null ? '' : fixed(v, d));
    this.tower.hidden = !house.many;
    this.tower.replaceChildren(...(house.many ? [this.floors(house)] : []));
    this.body.hidden = !set?.lines.length;
    this.body.replaceChildren(...(!set?.lines.length ? [] : [h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', { scope: 'col' }, uiText(c))))), h('tbody', {}, ...set.lines.map((l) => {
      const on = this.sel === l.key;
      return h('tr', on ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => this.pick(l) }, this.label(l)), ...(l.long === null ? [] : [h('small', {}, `${fixed(l.long, 2)} m`)])), h('td', {}, String(l.n)), h('td', {}, num(l.area, 2)), h('td', {}, num(l.volume, 2)));
    })))]));
  }
  /** 층마다의 줄: 높은 층이 위다. 누르면 그 층을 본다 */
  private floors(house: House): HTMLElement {
    const of = (i: number, kinds: readonly BimLine['kind'][], by: 'area' | 'volume'): number => (house.floors[i]!.set?.lines ?? []).reduce((n, l) => n + (kinds.includes(l.kind) ? (l[by] ?? 0) : 0), 0);
    const all = house.floors.map((_, i) => i);
    const order = [...all].sort((a, b) => (house.floors[b]!.cfg.z ?? Infinity) - (house.floors[a]!.cfg.z ?? Infinity) || b - a);
    const sums = [(i: number) => of(i, ['room'], 'area'), (i: number) => of(i, ['wall'], 'volume'), (i: number) => of(i, ['post'], 'volume'), (i: number) => of(i, ['slab'], 'volume')];
    const cells = (f: (by: (i: number) => number) => number): HTMLElement[] => sums.map((by) => h('td', {}, fixed(f(by), 2)));
    return h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...['층', '방(m²)', '벽(m³)', '기둥(m³)', '바닥판(m³)'].map((c) => h('th', { scope: 'col' }, uiText(c))))), h('tbody', {},
      ...order.map((i) => ((f) => h('tr', i === house.now ? { class: 'on' } : {}, h('td', {}, h('button', { type: 'button', 'aria-pressed': String(i === house.now), onclick: () => void this.choose(i) }, this.floorName(i)), h('small', {}, `${f.cfg.z === null ? '?' : fixed(f.cfg.z, 0)} \u00b7 ${f.doc || house.st.saveName}`)), ...cells((by) => by(i))))(house.floors[i]!)),
      h('tr', {}, h('th', { scope: 'row' }, uiText('합계')), ...cells((by) => all.reduce((n, i) => n + by(i), 0)))));
  }

  /** 층을 더하고 빼는 줄 */
  private adder(house: House): HTMLElement[] {
    const { app } = this;
    const others = app.docs.filter((d) => d !== house.st);
    if (this.more && !others.some((d) => d.saveName === this.more)) this.more = '';
    const pick = this.select([['', `${house.st.saveName}`, true], ...others.map((d): [string, string, boolean] => [d.saveName, d.saveName, true])], this.more, (v) => void (this.more = v));
    return [
      this.field('더할 층의 도면', pick),
      h('p', { class: 'dim' }, '다른 도면은 먼저 열어 두십시오. 높이의 칸은 지금 보는 층의 것에서 시작하고, 이름과 바닥의 높이와 바닥판의 두께는 비어 있습니다. 같은 도면을 고르면 같은 평면과 같은 맞출 점입니다.'),
      h('div', { class: 'rq-row' }, this.button('층 더하기', () => void this.grow(house)), ...(house.now > 0 ? [this.button('이 층 빼기', () => (house.drop(house.now), house.load(), void this.choose(house.now)))] : [])),
    ];
  }
  private async grow(house: House): Promise<void> {
    const d = this.more ? this.app.docs.find((x) => x.saveName === this.more) : house.st;
    if (!d || this.app.busyCommand) return;
    const i = house.add(d);
    await house.gather();
    if (this.house === house) await this.choose(i);
  }
  /** 바닥판의 두께와 둘레와 뚫을 데 */
  private slabBox(set: BimSet): HTMLElement[] {
    const { cfg } = set;
    const layers = [...new Set([...(set.plan.walls?.ink?.strokes ?? []), ...(set.plan.walls?.ink?.bends ?? [])].map((s) => s.layer))].sort(nameOrder);
    const nameOf = (l: string): string => set.st.layers.get(l)?.name ?? set.st.doc.layers.get(l)?.name ?? l;
    const wells = set.wells.filter((w) => w.how !== 'box');
    return [
      this.field('바닥판 두께', this.number(cfg.slab, LIMITS.slab, (slab) => this.to({ slab }))),
      ...(cfg.slab === null ? [] : [
        this.field('바닥판의 둘레', this.select([['', '벽의 바깥'], ...(cfg.rim && !layers.includes(cfg.rim) ? [[cfg.rim, nameOf(cfg.rim), true] as [string, string, boolean]] : []), ...layers.map((l): [string, string, boolean] => [l, nameOf(l), true])], cfg.rim, (rim) => this.to({ rim }))),
        ...(wells.length ? [h('p', { class: 'dim' }, '바닥을 뚫을 데. 표를 빼면 막습니다.')] : []),
        ...wells.slice(0, this.all ? Infinity : 2 * PAGE).map((w, i) => {
          const c = h('input', { type: 'checkbox' }) as HTMLInputElement;
          [c.checked, c.indeterminate] = [w.open === true, w.open === null];
          c.addEventListener('change', () => (set.well(w.at, c.checked ? 'open' : 'shut'), this.again()));
          return h('div', { class: 'rq-line' }, h('label', {}, c, own(w.name || `#${i + 1}`)));
        }),
        h('div', { class: 'rq-row' }, this.button('뚫거나 막을 방 찍기', () => void this.app.run('IFCEXPORT', 'VOID')), this.button('구멍 두르기', () => void this.app.run('IFCEXPORT', 'HOLE')), ...(cfg.cuts.length ? [this.button('두른 구멍 지우기', () => this.to({ cuts: [] }))] : [])),
      ]),
    ];
  }
  private boxes(house: House, set: BimSet | null): void {
    if (!set) return void this.forms.replaceChildren(h('details', { class: 'rq-box', open: true }, h('summary', {}, '층'), ...this.adder(house)));
    const { cfg, app } = set;
    const open = [...this.forms.querySelectorAll(':scope>details')].map((d) => (d as HTMLDetailsElement).open);
    const box = (i: number, on: boolean, title: string, ...kids: HTMLElement[]): HTMLElement => h('details', { class: 'rq-box', ...((open[i] ?? on) ? { open: true } : {}) }, h('summary', {}, title), ...kids);
    const high = (key: 'high' | 'post' | 'storey', label: string): HTMLElement => this.field(label, this.number(cfg[key], LIMITS[key], (v) => this.to({ [key]: v })));
    const typed = (key: 'tall' | 'door' | 'window' | 'sill' | 'open', label: string): HTMLElement => this.field(label, this.number(cfg.plan[key], [key === 'sill' ? 0 : 100, 100_000], (v) => this.plan({ [key]: v })));
    const name = h('input', { type: 'text', value: cfg.name, maxlength: '100', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', translate: 'no' }) as HTMLInputElement;
    name.addEventListener('change', () => this.to({ name: name.value.trim() }));
    const q = set.plan.walls;
    const layers = (q?.layers ?? []).slice(0, this.all ? Infinity : 2 * PAGE).map((l) => {
      const c = h('input', { type: 'checkbox' }) as HTMLInputElement;
      c.checked = l.wall;
      c.addEventListener('change', () => this.plan({ walls: q!.layers.filter((o) => (o.key === l.key ? c.checked : o.wall)).map((o) => o.key) }));
      return h('div', { class: 'rq-line' }, h('label', {}, c, own(set.st.layers.get(l.key)?.name ?? set.st.doc.layers.get(l.key)?.name ?? l.key)));
    });
    const others = app.docs.filter((d) => d !== set.st);
    const deep = cfg.plies !== 'ask' || set.faults.some((f) => f.why === 'layers');
    const at = cfg.base;
    this.forms.replaceChildren(
      box(0, true, '층',
        this.field('층의 이름', name),
        this.field('바닥의 높이(mm). 1층이면 0', this.number(cfg.z, LIMITS.z, (z) => this.to({ z }), 'text')),
        high('storey', '층고(mm). 층의 물량에만 적습니다'),
        ...(house.many ? [h('p', { class: 'dim' }, own(at ? uiFill('맞출 점: ({0}, {1}). 층마다 이 점이 한 자리에 놓입니다.', fixed(at[0], 3), fixed(at[1], 3)) : uiText(cfg.origin ? '도면의 원점을 맞출 점으로 씁니다.' : '맞출 점을 정하지 않았습니다. 층마다 같은 데(축이 만나는 데)를 찍으십시오.')))] : [h('p', { class: 'dim' }, own(at ? uiFill('기준점: ({0}, {1}). 이 점이 IFC의 (0, 0)입니다.', fixed(at[0], 3), fixed(at[1], 3)) : uiText('도면의 원점이 IFC의 (0, 0)입니다. 층마다 도면이 따로 있으면 모두 같은 데(축이 만나는 데)를 찍으십시오.')))]),
        h('div', { class: 'rq-row' }, this.button('기준점 찍기', () => void this.app.run('IFCEXPORT', 'BASE')), ...(at || (house.many && !cfg.origin) ? [this.button('도면의 원점으로', () => this.to({ base: null, origin: house.many }))] : [])),
        ...this.adder(house)),
      box(1, true, '높이(mm)', h('p', { class: 'dim' }, '높이는 도면에 없습니다. 비워 두면 그 높이가 드는 것을 만들지 않습니다.'),
        high('high', '벽 높이'), typed('tall', '방 높이(바닥에서 천장까지)'), typed('door', '문 높이'), typed('sill', '창대 높이(바닥에서 창 밑까지)'), typed('window', '창 높이(창 밑에서 위까지)'), typed('open', '트인 데의 높이'), high('post', '기둥 높이'),
        ...(set.plan.sched ? [h('p', { class: 'dim' }, '부호가 있는 문과 창의 높이는 창호표의 것을 먼저 씁니다.')] : []),
        ...(!q?.sched.own && (others.length || cfg.plan.given.length) ? [this.field('창호표가 든 도면', this.select([['', set.plan.sched ? '앞에서 읽은 것' : '없음'], ...others.map((d, i): [string, string, boolean] => [String(i + 1), d.saveName, true])], '', (v) => {
          const given = v ? givenFrom(others[Number(v) - 1]!) : [];
          this.plan({ given });
          if (v && !given.length) this.tell(uiText('그 도면에서 부호와 높이를 적은 창호표를 찾지 못했습니다.'), true);
        }))] : []),
        h('div', { class: 'rq-row' }, this.button('전개도와 벽 물량의 값 가져오기', () => this.borrow(set)))),
      box(2, cfg.slab !== null || house.many, '바닥판(mm)', ...this.slabBox(set)),
      box(3, !set.plan.walls?.groups.length || !set.mm, '읽을 것',
        ...(INSUNITS_NAMES[set.st.units.insunits]?.mm ? [] : [this.field('도면 단위 하나의 길이', this.select([['0', '모름'], ...[4, 5, 6, 1, 2].map((u): [string, string, boolean] => [String(INSUNITS_NAMES[u]!.mm), INSUNITS_NAMES[u]!.abbr, true])], String(cfg.plan.mm), (v) => this.plan({ mm: Number(v) })))]),
        ...(deep ? [this.field('속에 줄이 더 있는 벽', this.select([['ask', '만들지 않음'], ['whole', '바깥에서 바깥까지 한 벽']], cfg.plies, (v) => this.to({ plies: v as BimCfg['plies'] })))] : []),
        h('p', { class: 'dim' }, own(uiText(cfg.plan.area ? '두른 네모 안의 것만 만듭니다.' : '모형의 평면을 모두 만듭니다. 층마다의 평면이 나란히 있으면 하나를 두르십시오.'))),
        h('div', { class: 'rq-row' }, this.button('만들 평면 두르기', () => void this.app.run('IFCEXPORT', 'AREA')), ...(cfg.plan.area ? [this.button('모두 만들기', () => this.plan({ area: null }))] : [])),
        ...(cfg.plan.own.length ? [h('p', { class: 'dim' }, own(uiFill('사람이 정한 자리 {0}곳', String(cfg.plan.own.length))), ' ', h('button', { type: 'button', onclick: () => this.plan({ own: [] }) }, '다시 모름으로'))] : [])),
      box(4, !set.plan.walls?.groups.length, '벽으로 볼 도면층', ...layers),
    );
  }
  private borrow(set: BimSet): void {
    const n = set.borrow();
    this.house?.join();
    this.render();
    this.tell(n ? uiFill('값 {0}가지를 가져왔습니다.', String(n)) : uiText('가져올 값이 없습니다. 「방의 전개도」나 「벽 물량」에서 높이를 넣은 적이 없거나 이미 같습니다.'));
  }

  private save(house: House): void {
    if (house.late) {
      house.load();
      this.render();
    }
    // 다른 도면의 모형이 아직 그려지지 않았다
    if (house.late) return void house.gather().then(() => this.house === house && (house.late ? this.tell(uiText('층의 도면을 읽지 못했습니다.'), true) : (this.render(), this.save(house))));
    const got = house.make();
    if ('faults' in got) return this.tell(uiFill('지은 파일을 다시 읽어 잰 것이 평면과 {0}곳 달라 저장하지 않았습니다.', String(got.faults.length)), true);
    download(new Blob([got.text], { type: 'application/x-step' }), `${baseName(house.st.saveName)}.ifc`);
    const n = (k: BimLine['kind']): number => house.floors.reduce((m, f) => m + (f.set?.lines ?? []).reduce((q, l) => q + (l.kind === k ? l.n : 0), 0), 0);
    const made = uiFill('IFC 파일을 저장했습니다: 벽 {0}, 문 {1}, 창 {2}, 방 {3}, 기둥 {4}. 다시 읽어 잰 길이와 넓이와 자리가 평면과 같습니다.', ...(['wall', 'door', 'window', 'room', 'post'] as const).map((k) => String(n(k))));
    this.tell(house.many || n('slab') ? `${made} ${uiFill('층 {0}, 바닥판 {1}.', String(house.floors.length), String(n('slab')))}` : made);
  }

  private pick(l: BimLine): void {
    this.sel = this.sel === l.key ? '' : l.key;
    this.render();
    if (this.sel) this.go(l.rings.flat());
  }
  private go(pts: readonly Vec2[]): void {
    const r = 1500 / (this.set?.k ?? 1);
    const b = pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    if (pts.length) showFree(this.app, { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r });
  }

  // --- 그림 -----------------------------------------------------------------------

  private paint({ g, W, dark }: QuickPaint): void {
    const { house, app } = this;
    if (!house) return;
    const here = app.docs.includes(house.st) && house.floors.some((f) => house.docOf(f) === app.active);
    if (this.el) this.el.hidden = !here || !!app.active?.blockEdit;
    if (!here || !app.active || app.active.space !== MODEL_SPACE || app.active.blockEdit) return;
    const stamp = app.docs.map((d) => `${d.saveName}:${d.gen}`).join();
    if (house.late && !app.busyCommand && this.tried !== stamp) {
      this.tried = stamp;
      queueMicrotask(async () => {
        if (this.house !== house || !house.late || app.busyCommand) return;
        house.load();
        if (house.late) await house.gather();
        if (this.house !== house) return;
        // 도면이 바뀌었으면(명령 취소) 앞의 알림은 옛것이다
        this.result.hidden = true;
        this.render();
      });
    }
    const { set } = this;
    if (!set || set.st !== app.active) return;
    const INK: Record<BimLine['kind'], string> = dark
      ? { wall: '#5aaaff', door: '#ffb35c', window: '#57d6e8', open: '#b7c4d6', unsure: '#ff7a6b', room: '#57d68d', post: '#c9b6ff', slab: '#d8c48a' }
      : { wall: '#1959c8', door: '#a34700', window: '#00687a', open: '#44566c', unsure: '#c0321f', room: '#1c7f45', post: '#5b3fb0', slab: '#7a5d00' };
    const path = (pts: readonly Vec2[]): void => {
      pts.forEach((p, i) => ((q) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))(W(p.x, p.y)));
      g.closePath();
    };
    g.save();
    g.lineJoin = 'round';
    for (const l of set.lines) {
      const on = l.key === this.sel;
      g.beginPath();
      l.rings.forEach(path);
      g.fillStyle = g.strokeStyle = INK[l.kind];
      // 방과 바닥판은 옅게, 점선으로
      const flat = l.kind === 'room' || l.kind === 'slab';
      g.setLineDash(flat ? [6, 4] : []);
      g.globalAlpha = (on ? 0.55 : this.sel ? 0.1 : 0.32) * (flat ? 0.35 : 1);
      g.fill();
      g.globalAlpha = !this.sel || on ? 0.9 : 0.3;
      g.lineWidth = on ? 2.5 : 1.2;
      g.stroke();
    }
    g.setLineDash([]);
    g.globalAlpha = 1;
    for (const at of [...set.faults.filter((f) => !MILD.has(f.why)).map((f) => f.at), ...[...set.lacks].flatMap(([k, l]) => (EVERY.has(k) ? [] : l)), ...set.unsure, ...set.leaks, ...set.steps, ...set.wells.filter((w) => w.open === null).map((w) => w.at)]) {
      const q = W(at.x, at.y);
      g.beginPath();
      g.arc(q.x, q.y, 11, 0, 2 * Math.PI);
      [g.strokeStyle, g.lineWidth] = [INK.unsure, this.spot && far(at, this.spot) * set.k < 1 ? 4 : 2];
      g.stroke();
    }
    // 기준점: 네모를 두른 십자
    const base = set.cfg.base;
    if (base) {
      const q = W(base[0], base[1]);
      g.beginPath();
      for (const [x0, y0, x1, y1] of [[-14, 0, 14, 0], [0, -14, 0, 14], [-7, -7, 7, -7], [7, -7, 7, 7], [7, 7, -7, 7], [-7, 7, -7, -7]] as const) (g.moveTo(q.x + x0, q.y + y0), g.lineTo(q.x + x1, q.y + y1));
      [g.strokeStyle, g.lineWidth] = [INK.door, 2];
      g.stroke();
    }
    const a = set.cfg.plan.area;
    if (a) {
      g.beginPath();
      path([{ x: a[0], y: a[1] }, { x: a[2], y: a[1] }, { x: a[2], y: a[3] }, { x: a[0], y: a[3] }]);
      [g.strokeStyle, g.lineWidth] = [INK.room, 1.5];
      g.setLineDash([6, 4]);
      g.stroke();
    }
    g.restore();
  }
}
const HOW = [
  '바닥판은 위가 바닥의 높이이고 두께만큼 아래로 내려갑니다. 층고에는 바닥판의 두께가 이미 들어 있습니다. 벽의 높이는 바닥판의 위에서 위층 바닥판의 밑까지로 넣으십시오.',
  '바닥판의 둘레는 방이 든 벽의 바깥입니다. 벽이 없는 발코니와 처마는 들지 않으니, 그런 층은 바닥판의 선을 그린 도면층을 고르십시오. 그 도면층에서는 닫힌 선이 겹겹이면 바깥 것이 바닥이고 안의 것은 뚫린 데입니다. 한 변이 100 mm보다 작은 것은 보지 않습니다.',
  '이름이 계단 · 승강로 · 보이드인 방은 아래에 층이 있으면 바닥을 뚫고, 맨 아래 층에서는 막습니다. 샤프트와 중정은 막기도 뚫기도 하므로 정할 때까지 그 층의 바닥판을 만들지 않습니다. 벽의 안쪽 면까지 뚫습니다.',
  '층은 맞출 점을 한 자리에 놓고 바닥의 높이대로 쌓습니다. 넣은 차례는 상관없습니다. 층마다 도면의 단위가 달라도 됩니다. 층끼리 맞지 않는 데는 고치지 않고 말하기만 합니다.',
  '아래층의 벽이나 기둥 위에 서지 않은 벽은, 벽을 따라가며 아래층의 것이 두께의 반 넘게 받친 데를 뺀 길이입니다. 아래층에서 읽지 못한 벽이 있으면 거기에 선 위층의 벽도 나옵니다. 구조가 괜찮은지는 말하지 않습니다.',
  '벽은 「벽 물량」이 읽은 것을 넣은 높이로 곧게 세운 입체입니다. 만나는 귀는 한 벽만 가지므로 벽끼리 겹치지 않습니다. 기둥에 막힌 데는 벽에서 빠집니다.',
  '문과 창은 벽을 뚫고 그 자리를 벽 두께만큼 채운 네모입니다. 문짝과 틀의 꼴, 문이 열리는 쪽은 도면의 기호일 뿐이라 만들지 않습니다.',
  '방은 안쪽 벽면을 이은 둘레를 넣은 방 높이로 세웁니다. 안에 선 기둥과 벽은 빠집니다. 번호는 위에서 아래로, 왼쪽에서 오른쪽으로 센 차례이고 이름은 방 안에 적힌 글입니다.',
  '기둥은 기둥의 도면층이나 블록의 둘레, 벽의 도면층에 홀로 선 네모와 동그라미입니다. 곁에 적힌 부호가 이름입니다. 벽보다 얇아 벽 속에 묻힌 기둥은 벽으로 둡니다.',
  '이름표(GlobalId)는 벽과 방과 기둥을 그린 객체와 층의 이름에서 짓습니다. 같은 도면을 다시 내면 같은 값이라, 받는 프로그램에서 앞의 것과 이어집니다.',
  '저장하기 전에 지은 파일을 다시 읽어 벽마다의 길이 · 두께 · 높이 · 뚫린 데와 방마다의 넓이와 자리를 평면과 견줍니다. 하나라도 다르면 저장하지 않습니다.',
  '파일은 IFC4(ISO 10303-21의 글)이고 길이의 단위는 도면의 단위입니다. 벽을 무엇으로 쌓았는지, 내력벽인지 바깥벽인지는 도면이 말하지 않아 적지 않습니다.',
];
