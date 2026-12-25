/**
 * 도면층 물량표의 판(783차). 셈과 글은 layerqty.ts에 있다. 판은 도면 칸 위에 떠 있고 명령이 끝나도 남는다.
 * 도면층의 이름을 누르면 그 객체들을 고르고 보인다. 앞의 화살표로 색 · 선종류와 블록 이름마다의 줄을 편다
 * 키보드: Tab으로 단추에 닿고 위아래 화살표는 이웃한 줄의 이름으로, 오른쪽 · 왼쪽 화살표는 줄을 펴고 접는다. Esc는 판을 닫는다
 */
import { aciToRgb } from '../core/color';
import { MODEL_SPACE } from '../core/model';
import { INSUNITS_NAMES } from '../core/units';
import { colorKeyLabel } from '../edit/express/cdorder';
import { boundsOf } from '../edit/geom/query';
import type { LayerQty } from '../edit/quantity';
import type { App } from './app';
import { showFree } from './freerect';
import { uiText } from './i18n-text';
import { type LayerQuantities, type Scope, type Tally, type Total, totalOf } from './layerqty';
import { type RoomUnits, UNIT_CHOICES, areaTexts, lengthTexts } from './rooms';
import { closeOnBack, h, toast } from './ui/dom';
import { icon } from './ui/icons';

const STYLE = `
.lq-panel{position:absolute;top:40px;right:8px;z-index:5;display:flex;flex-direction:column;width:min(400px,calc(100% - 16px));max-height:calc(100% - 130px);cursor:default;
 border:1px solid var(--border-soft);border-radius:8px;background:var(--bg-panel);box-shadow:0 8px 24px rgba(0,0,0,.4);color:var(--text);font-size:12.5px;user-select:none;-webkit-user-select:none;overflow:hidden}
.lq-panel[hidden],.lq-panel [hidden]{display:none}
.lq-head{display:flex;align-items:center;gap:6px;padding:4px 4px 4px 10px;border-bottom:1px solid var(--border)}
.lq-head h2{flex:1;min-width:0;margin:0;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lq-head button,.lq-set button,.lq-open{display:inline-flex;align-items:center;justify-content:center;min-width:30px;min-height:30px;padding:0 4px;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.lq-head .csv{padding:0 9px;border:1px solid var(--border-soft)}
.lq-head button:hover,.lq-set button:hover,.lq-table button:hover,.lq-twin button:hover{background:var(--bg-hover)}
.lq-head button:disabled,.lq-set button:disabled{opacity:.5;cursor:default}
.lq-head svg,.lq-set svg,.lq-open svg{width:18px;height:18px}
.lq-head .fold[aria-expanded=true] svg,.lq-open[aria-expanded=true] svg{transform:rotate(90deg)}
.lq-set{display:flex;gap:6px;padding:6px 8px;border-top:1px solid var(--border)}
.lq-set select{flex:1 1 0;min-width:0;min-height:28px;box-sizing:border-box;padding:0 4px;background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:4px;font:inherit}
.lq-sum{padding:5px 10px;line-height:1.45;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.lq-twin,.lq-old{padding:0 10px 5px;line-height:1.45;overflow-wrap:anywhere;color:var(--danger)}
.lq-twin button{min-height:24px;padding:0 2px;border:0;background:none;color:var(--text);font:inherit;text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.lq-scroll{flex:0 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;border-top:1px solid var(--border)}
.lq-table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.lq-table th,.lq-table td{padding:3px 6px;border-bottom:1px solid var(--border);text-align:end;vertical-align:top;font-weight:400}
.lq-table thead th{position:sticky;top:0;z-index:1;background:var(--bg-panel);color:var(--text-dim);font-size:11.5px}
.lq-table th:not(:first-child){width:1%;white-space:nowrap}
.lq-table th:first-child{padding-left:2px;text-align:start}
.lq-table thead th:first-child{padding-left:10px}
.lq-table td b{display:block;padding-top:6px;font-weight:600;white-space:nowrap}
.lq-table td .sub{white-space:nowrap}
.lq-table .sub{display:block;color:var(--text-dim);font-size:11.5px;line-height:1.35;overflow-wrap:anywhere}
.lq-table .why{color:var(--danger)}
.lq-name{display:flex;align-items:center}
.lq-name .pick{flex:1;min-width:0;min-height:30px;padding:2px 4px;border:0;border-radius:4px;background:none;color:inherit;font:inherit;font-weight:600;text-align:start;overflow-wrap:anywhere;cursor:pointer}
.lq-table th>.sub{padding:0 0 3px 34px}
.lq-kid .lq-name{padding-left:30px}
.lq-kid .lq-name .pick{font-weight:400}
.lq-kid td b{font-weight:400}
.lq-table tr.on{background:var(--accent-soft)}
.lq-table .sw{display:inline-block;width:10px;height:10px;margin-right:5px;border:1px solid var(--border-soft);vertical-align:-1px}
.lq-notes{flex:none;border-top:1px solid var(--border);color:var(--text-dim);font-size:11.5px;line-height:1.45}
.lq-notes summary{display:list-item;min-height:26px;box-sizing:border-box;padding:4px 10px;cursor:pointer}
.lq-notes ul{max-height:30vh;margin:0;padding:0 10px 6px 26px;overflow-y:auto;overscroll-behavior:contain}
.lq-notes li{overflow-wrap:anywhere}
.lq-panel button:focus-visible,.lq-panel select:focus-visible,.lq-panel summary:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
@media (pointer:coarse){.lq-head button,.lq-set button,.lq-open{min-width:40px;min-height:40px}.lq-set select,.lq-name .pick{min-height:40px}.lq-twin button{min-height:32px}.lq-notes summary{min-height:36px;padding-top:9px}.lq-table td b{padding-top:11px}.lq-table th>.sub{padding-left:44px}}
@media (max-width:599.98px){.lq-panel{top:6px;left:8px;right:8px;width:auto;max-height:62%}}
@media (max-height:479.98px) and (min-width:600px){.lq-panel{top:4px;right:4px;width:340px;max-height:calc(100% - 8px);overflow-y:auto;scroll-padding-top:50px}.lq-panel>*{flex-shrink:0}.lq-scroll{overflow:visible}.lq-table thead th{position:static}.lq-head{position:sticky;top:0;z-index:2;background:var(--bg-panel)}
 div:has(> .drawing > .lq-panel:not([hidden])) .mview-card{right:352px}}
`;

/** 판의 입력이 도면 영역(그리기 · 확대)으로 새지 않게 */
const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
const SCOPES: Record<Scope, string> = { model: '모형 공간', space: '지금 공간', select: '고른 객체', view: '화면에 보이는 것' };

const own = (text: string, cls?: string): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
const cssOf = (key: string): string => `#${(key.startsWith('rgb:') ? parseInt(key.slice(4), 16) : aciToRgb(Number(key.slice(4)) || 7, true)).toString(16).padStart(6, '0')}`;

export class LayerQtyPanel {
  private el: HTMLElement | null = null;
  private isOpen = false;
  private folded = false;
  private offBack: () => void = () => {};
  /** 편 도면층과 고른 줄(도면마다) */
  private readonly shown = new WeakMap<Tally, { open: Set<string>; sel: string }>();
  private set!: HTMLElement;
  private scope!: HTMLSelectElement;
  private unit!: HTMLSelectElement;
  private sum!: HTMLElement;
  private old!: HTMLElement;
  private twin!: HTMLElement;
  private body!: HTMLElement;
  private rows!: HTMLTableSectionElement;
  private notes!: HTMLDetailsElement;
  private put!: HTMLButtonElement;
  private late!: HTMLElement;
  private csv!: HTMLButtonElement;
  private redo!: HTMLButtonElement;
  private fold!: HTMLButtonElement;
  /** 표에 그린 것. 같으면 다시 만들지 않는다 */
  private drawn: unknown = null;

  constructor(private readonly all: LayerQuantities) {}

  private get app(): App {
    return this.all.app;
  }

  private build(): HTMLElement {
    if (!document.getElementById('lq-style')) {
      const s = document.createElement('style');
      s.id = 'lq-style';
      s.textContent = STYLE;
      document.head.append(s);
    }
    this.fold = h('button', { type: 'button', class: 'fold', title: '목록 접기', 'aria-label': '목록 접기', 'aria-expanded': 'true', html: icon('chevron'), onclick: () => this.again(() => (this.folded = !this.folded)) });
    this.scope = h('select', { 'aria-label': '범위', onchange: () => this.pickScope(this.scope.value as Scope) });
    this.unit = h('select', { 'aria-label': '도면 단위', onchange: () => this.again((t) => (t.unit = this.unit.value ? Number(this.unit.value) : null)) });
    this.redo = h('button', { type: 'button', title: '다시 세기', 'aria-label': '다시 세기', html: icon('redo'), onclick: () => this.recount() });
    this.set = h('div', { class: 'lq-set' }, this.scope, this.unit, this.redo);
    this.csv = h('button', { type: 'button', class: 'csv', onclick: () => this.again((t) => (this.all.saveCsv(t), toast('CSV 파일을 내려받았습니다.'))) }, 'CSV 저장');
    this.put = h('button', { type: 'button', title: '표 넣기', 'aria-label': '표 넣기', html: icon('table'), onclick: () => void this.app.run('LAYERQTY', 'T') });
    this.sum = h('div', { class: 'lq-sum', role: 'status' });
    this.old = h('div', { class: 'lq-old', hidden: true }, '도면이 바뀌어 묵은 값입니다. 다시 세십시오.');
    this.twin = h('div', { class: 'lq-twin', hidden: true });
    this.late = h('div', { class: 'lq-twin', hidden: true }, '도면에 넣은 표가 지금 목록과 다릅니다.', ' ', h('button', { type: 'button', onclick: () => void this.app.run('LAYERQTY', 'S') }, '지금 목록에 맞추기'));
    this.rows = h('tbody', {});
    this.body = h('div', { class: 'lq-scroll' }, h('table', { class: 'lq-table' }, h('thead', {}, h('tr', {}, ...['도면층', '길이', '면적', '블록'].map((t) => h('th', { scope: 'col' }, t)))), this.rows));
    this.notes = h('details', { class: 'lq-notes' });
    const el = h(
      'section',
      { class: 'lq-panel', 'aria-label': '도면층 물량표', hidden: true },
      h('div', { class: 'lq-head' }, h('h2', {}, '도면층 물량표'), this.put, this.csv, this.fold, h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })),
      this.sum,
      this.old,
      this.twin,
      this.late,
      this.body,
      this.notes,
      this.set,
    );
    for (const t of HELD) el.addEventListener(t, (ev) => ev.stopPropagation(), { passive: true });
    el.addEventListener('keydown', (ev) => this.key(ev));
    this.app.view.el.append(el);
    this.app.coverEls.push(el);
    // 색 이름과 셈한 법은 화면 언어로 지은 글이라 다시 짓는다. 사건은 앱 뿌리에서 난다
    el.closest('#app')?.addEventListener('languagechange', () => this.again(() => (this.drawn = null)));
    return el;
  }

  /** 이 도면의 판이 보여야 하는지 */
  wanted(t: Tally): boolean {
    return this.isOpen && t.st === this.app.active;
  }

  show(t: Tally): void {
    this.el ??= this.build();
    if (!this.isOpen) this.offBack = closeOnBack(() => this.close());
    this.isOpen = true;
    this.el.hidden = false;
    this.render(t);
  }

  /** 다른 도면을 보는 동안 숨긴다. 그 도면으로 돌아오면 다시 보인다 */
  hide(): void {
    if (this.el) this.el.hidden = true;
  }

  close(): void {
    this.isOpen = false;
    this.offBack();
    const inside = !!this.el?.contains(document.activeElement);
    this.hide();
    if (inside) (document.activeElement as HTMLElement | null)?.blur();
  }

  /** 지금 도면의 표를 고치고 다시 그린다 */
  private again(change: (t: Tally) => void): void {
    const t = this.all.current;
    if (!t) return;
    change(t);
    this.render(t);
  }

  private viewOf(t: Tally): { open: Set<string>; sel: string } {
    let v = this.shown.get(t);
    if (!v) this.shown.set(t, (v = { open: new Set(), sel: '' }));
    return v;
  }

  private pickScope(to: Scope): void {
    const t = this.all.current;
    if (!t) return;
    if (!this.all.setScope(t, to)) {
      toast('먼저 셀 객체를 고르십시오.');
      this.render(t);
      return;
    }
    void this.all.fresh(t);
  }

  // --- 키 ---------------------------------------------------------------------

  private key(ev: KeyboardEvent): void {
    const at = ev.target as HTMLElement;
    ev.stopPropagation();
    if (ev.key === 'Escape') {
      ev.preventDefault();
      this.close();
      return;
    }
    const tr = at.closest<HTMLElement>('tbody tr');
    if (!tr || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const next = ev.key === 'ArrowDown' ? tr.nextElementSibling : ev.key === 'ArrowUp' ? tr.previousElementSibling : null;
    const fold = tr.querySelector<HTMLButtonElement>('.lq-open');
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      next?.querySelector<HTMLElement>('.pick')?.focus();
    } else if (fold && ev.key === (fold.getAttribute('aria-expanded') === 'true' ? 'ArrowLeft' : 'ArrowRight')) {
      ev.preventDefault();
      fold.click();
    }
  }

  // --- 그리기 -------------------------------------------------------------------

  private cells(v: Pick<Total, 'n' | 'len' | 'hn' | 'area'>, bn: number, u: RoomUnits): HTMLElement[] {
    const cell = (n: number, texts: string[]): HTMLElement => h('td', {}, ...(n ? [h('b', { translate: 'no' }, texts[0]!), ...(texts[1] ? [own(texts[1], 'sub')] : [])] : []));
    return [cell(v.n, lengthTexts(v.len, u)), cell(v.hn, areaTexts(v.area, u)), h('td', {}, ...(bn ? [h('b', {}, `${bn}개`)] : []))];
  }

  /** 줄 하나. 이름을 누르면 담은 객체들을 고른다 */
  private row(t: Tally, id: string, name: Node[], handles: () => string[], cells: HTMLElement[], more: { kid?: boolean; subs?: (Node | string)[][]; fold?: HTMLElement }): HTMLElement {
    const v = this.viewOf(t);
    const pick = h('button', { type: 'button', class: 'pick', title: '누르면 이 객체들을 고르고 보입니다' }, ...name);
    const tr = h('tr', { class: `${more.kid ? 'lq-kid' : ''}${v.sel === id ? ' on' : ''}`.trim() }, h('th', { scope: 'row' }, h('div', { class: 'lq-name' }, more.fold ?? null, pick), ...(more.subs ?? []).map((s) => h('span', { class: 'sub' }, ...s))), ...cells);
    pick.addEventListener('click', () => {
      v.sel = id;
      for (const o of this.rows.children) o.classList.toggle('on', o === tr);
      void this.reveal(t, handles());
    });
    return tr;
  }

  private kids(t: Tally, l: LayerQty, u: RoomUnits): HTMLElement[] {
    return [
      ...l.groups.map((g) => this.row(t, `${l.key}\n${g.color}\n${g.ltype}`, [h('span', { class: 'sw', style: `background:${cssOf(g.color)}` }), own(`${colorKeyLabel(g.color, uiText)} · ${this.all.ltypeName(t, g.ltype)}`)], () => g.handles, this.cells(g, 0, u), { kid: true, subs: [counts(g)] })),
      ...l.blocks.map((b) => this.row(t, `${l.key}\n${b.name}`, [own(b.name)], () => b.handles, this.cells({ n: 0, len: 0, hn: 0, area: 0 }, b.n, u), { kid: true })),
    ];
  }

  private layer(t: Tally, l: LayerQty, u: RoomUnits, i: number): HTMLElement[] {
    const { open } = this.viewOf(t);
    const sum = totalOf([l]);
    const twins = this.all.twinTexts(t, l);
    const id = `lq-name-${i}`;
    const fold = h('button', { type: 'button', class: 'lq-open', id: `lq-open-${i}`, 'aria-label': '색 · 선종류 · 블록마다 보기', 'aria-labelledby': `lq-open-${i} ${id}`, 'aria-expanded': String(open.has(l.key)), html: icon('chevron') });
    const inside = [...(sum.inN ? [lengthTexts(sum.inLen, u)[0]!] : []), ...(sum.inHn ? [areaTexts(sum.inArea, u)[0]!] : [])];
    const all = (): string[] => [...new Set([...l.groups, ...l.blocks].flatMap((g) => g.handles))];
    const tr = this.row(t, l.key, [h('span', { id, translate: 'no' }, this.all.layerName(t, l.key))], all, this.cells(sum, sum.bn, u), {
      fold,
      subs: [...(sum.n || sum.hn ? [[...counts(sum), ...(inside.length ? [' · ', '블록 안', ' ', own(inside.join(' · '))] : [])]] : []), ...(twins.length ? [[h('span', { class: 'why', translate: 'no' }, twins.join(' · '))]] : [])],
    });
    let kids: HTMLElement[] = open.has(l.key) ? this.kids(t, l, u) : [];
    fold.addEventListener('click', () => {
      const on = !open.has(l.key);
      if (on) open.add(l.key);
      else open.delete(l.key);
      fold.setAttribute('aria-expanded', String(on));
      for (const k of kids) k.remove();
      kids = on ? this.kids(t, l, this.all.units(t)) : [];
      tr.after(...kids);
    });
    return [tr, ...kids];
  }

  /** wait = 세는 중 */
  render(t: Tally, wait = false): void {
    const { all } = this;
    if (!this.el || !this.wanted(t)) return;
    this.el.hidden = false;
    const { st, sums } = t;
    const u = all.units(t);
    const shut = this.folded;
    this.fold.setAttribute('aria-expanded', String(!shut));
    // 범위: 센 뒤 다른 탭으로 갔으면 센 공간의 이름으로 보인다
    const list = all.scopes(st);
    const now: Scope | '' = t.scope === 'select' || t.scope === 'view' ? t.scope : t.space === MODEL_SPACE ? (st.isModel ? 'space' : 'model') : t.space === st.space ? 'space' : '';
    this.scope.replaceChildren(...list.map((s) => h('option', { value: s }, s === 'space' && !st.isModel ? '배치의 종이에 그린 것' : SCOPES[s])), ...(now === '' ? [h('option', { value: '' }, '다른 공간')] : list.includes(now) ? [] : [h('option', { value: now }, SCOPES[now])]));
    this.scope.value = now;
    const code = st.units.insunits;
    const codes = [...UNIT_CHOICES.filter((c) => c !== code), ...(t.unit !== null && t.unit !== code && !(UNIT_CHOICES as readonly number[]).includes(t.unit) ? [t.unit] : [])];
    this.unit.replaceChildren(h('option', { value: '' }, INSUNITS_NAMES[code]?.name ?? '단위 없음'), ...codes.map((c) => h('option', { value: String(c) }, INSUNITS_NAMES[c]!.name)));
    this.unit.value = t.unit === null ? '' : String(t.unit);
    this.unit.disabled = all.onPaper(t);
    const v = totalOf(sums?.layers ?? []);
    const none = !sums?.layers.length;
    // 화면 낭독기가 읽는 줄: 글이 달라졌을 때만 바꾼다
    const say = wait ? h('div', {}, '세는 중입니다') : none ? h('div', {}, '셀 선 · 해치 · 블록이 없습니다.') : h('div', {}, '합계', ' ', own([...(v.n ? [lengthTexts(v.len, u)[0]!] : []), ...(v.hn ? [areaTexts(v.area, u)[0]!] : [])].join(' · ')), ...(v.bn ? [' · ', `블록 ${v.bn}개`] : []));
    if (say.textContent !== this.sum.textContent) this.sum.replaceChildren(...say.childNodes);
    this.old.hidden = wait || !all.stale(t);
    const { twins, parts } = all.twins(t);
    const texts = all.twinTexts(t, { twins, parts });
    const pick = (label: string, title: string, handles: readonly string[]): (Node | string)[] => (handles.length ? [' ', h('button', { type: 'button', title, onclick: () => void this.reveal(t, handles) }, label)] : []);
    this.twin.hidden = shut || !texts.length;
    this.twin.replaceChildren('두 번 든 것', ': ', own(texts.join(' · ')), ...pick('겹친 것 고르기', '앞에 그린 것은 두고 뒤에 그린 것만 고릅니다', twins.handles), ...pick('일부만 겹친 것 고르기', '서로 겹친 선을 모두 고릅니다. OVERKILL로 하나로 합칠 수 있습니다', parts.handles));
    this.set.hidden = this.body.hidden = this.notes.hidden = shut;
    this.csv.disabled = this.put.disabled = none || wait;
    this.put.hidden = this.app.viewOnly;
    this.late.hidden = wait || shut || this.app.viewOnly || all.stale(t) || !all.outdated(t);
    this.redo.disabled = wait;
    this.body.hidden ||= none;
    const state = `${t.unit} ${u.mm}`;
    if (this.drawn !== sums || this.rows.dataset.state !== state) {
      const at = [...this.rows.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
      this.rows.replaceChildren(...(sums?.layers ?? []).flatMap((l, i) => this.layer(t, l, u, i)));
      this.drawn = sums;
      this.rows.dataset.state = state;
      const now = this.rows.querySelectorAll('button');
      if (at >= 0) (now[Math.min(at, now.length - 1)] ?? this.fold).focus();
    }
    const notes = all.notes(t);
    const out = notes.filter((n) => n.out).length;
    this.notes.hidden ||= !notes.length;
    this.notes.replaceChildren(h('summary', {}, out ? `뺀 것 ${out}가지와 셈한 법` : '셈한 법'), h('ul', { translate: 'no' }, ...notes.map((n) => h('li', {}, n.text, ...(n.names ? [` ${n.names.join(', ')}`] : [])))));
  }

  /** 화면에 보이는 것은 지금 화면으로, 고른 객체는 그때 고른 것으로 다시 센다 */
  private recount(): void {
    const t = this.all.current;
    if (!t) return;
    if (t.scope === 'view' && this.all.scopes(t.st).includes('view')) this.all.setScope(t, 'view');
    t.key = '';
    void this.all.fresh(t);
  }

  /** 객체들을 고르고 판에 가리지 않은 자리에 보인다 */
  private async reveal(t: Tally, handles: readonly string[]): Promise<void> {
    const { app } = this;
    const { st } = t;
    if (app.active !== st) return;
    if (app.busyCommand) {
      toast('진행 중인 명령을 끝낸 뒤 누르십시오.');
      return;
    }
    if (st.space !== t.space) await app.setSpace(t.space);
    if (app.active !== st || st.space !== t.space) return;
    const list = handles.map((x) => st.doc.entityIndex.get(x)).filter((e) => !!e);
    app.setSelection(list.map((e) => e.handle), 'replace');
    const b = boundsOf(list, st.doc);
    if (b && !showFree(app, { x0: b.minX, y0: b.minY, x1: b.maxX, y1: b.maxY }, !!st.msVp)) toast('뷰포트 안에서는 화면을 옮기지 않습니다. 모형 탭에서 보십시오.');
  }
}

/** 「선 12개 · 해치 3개」 */
const counts = (v: Pick<Total, 'n' | 'hn'>): (Node | string)[] => [...(v.n ? [`선 ${v.n}개`] : []), ...(v.n && v.hn ? [' · '] : []), ...(v.hn ? [`해치 ${v.hn}개`] : [])];
