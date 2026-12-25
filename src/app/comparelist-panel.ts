/**
 * 도면 비교의 바뀐 것 목록 판(785차). 셈과 글은 comparelist.ts에 있다. 판은 도면 칸 위에 떠 있고 비교를 닫으면 함께 닫힌다.
 * 줄이 수만 개여도 보이는 줄만 그린다: 줄의 높이가 모두 같아 굴린 자리에서 바로 몇째 줄인지 안다. 길어서 잘린 글은 고른 줄의 아래 칸에 다 적는다
 * 키보드(트리): 위아래 · Home · End · PageUp · PageDown으로 줄을 옮기고, Enter나 Space로 그 자리로 간다. 오른쪽 · 왼쪽 화살표는 묶음을 펴고 접는다. Esc는 판을 닫는다
 */
import { MODEL_SPACE } from '../core/model';
import type { ChangeKind } from '../edit/compare/relate';
import { KINDS } from './changewords';
import type { CompareList, Row } from './comparelist';
import { lateTexts } from './comparemarks';
import { showFree } from './freerect';
import { uiFill, uiText } from './i18n-text';
import { closeOnBack, h, toast } from './ui/dom';
import { icon } from './ui/icons';

/** 줄의 가장 낮은 높이(px): 두 줄의 글이 들고 손가락으로 누를 수 있다. 글자를 키운 브라우저에서는 그린 줄을 재어 높인다 */
const LOW = 44;
/** 브라우저가 그릴 수 있는 높이보다 작게: 더 길면 굴린 몫으로 자리를 셈한다 */
const TALL = 8_000_000;

const STYLE = `
.cl-panel{position:absolute;top:44px;right:8px;z-index:5;display:flex;flex-direction:column;width:min(380px,calc(100% - 16px));height:min(560px,calc(100% - 134px));cursor:default;
 border:1px solid var(--border-soft);border-radius:8px;background:var(--bg-panel);box-shadow:0 8px 24px rgba(0,0,0,.4);color:var(--text);font-size:12.5px;user-select:none;-webkit-user-select:none;overflow:hidden}
.cl-panel[hidden],.cl-panel [hidden]{display:none}
.cl-head{display:flex;align-items:center;gap:6px;padding:4px 4px 4px 10px}
.cl-name{flex:1;min-width:0;padding:2px 0}
.cl-head h2{margin:0;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cl-panel button{display:inline-flex;align-items:center;justify-content:center;min-width:30px;min-height:30px;padding:0 4px;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.cl-panel .csv{padding:0 9px;border:1px solid var(--border-soft)}
.cl-panel button:hover:not(:disabled){background:var(--bg-hover)}
.cl-panel button:disabled{opacity:.5;cursor:default}
.cl-panel svg{width:18px;height:18px}
.cl-way{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;color:var(--text-dim);font-size:11.5px;line-height:1.35;overflow-wrap:anywhere}
.cl-set{display:flex;gap:6px;align-items:center;padding:0 8px 6px 10px;border-bottom:1px solid var(--border)}
.cl-set select{flex:1 1 0;min-width:0;min-height:28px;box-sizing:border-box;padding:0 4px;background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:4px;font:inherit}
.cl-set button.on{background:var(--accent-soft)}
.cl-late,.cl-turned,.cl-aside{flex:none;padding:4px 10px;line-height:1.4;border-bottom:1px solid var(--border);overflow-wrap:anywhere}
.cl-late{color:var(--danger)}
.cl-turned,.cl-aside{color:var(--text-dim);font-size:11.5px}
.cl-panel .cl-late button{min-width:0;min-height:24px;padding:0 2px;color:var(--text);text-decoration:underline;text-underline-offset:2px}
.cl-list{flex:1 1 0;min-height:44px;overflow-y:auto;overscroll-behavior:contain;outline:none}
.cl-fill{position:relative}
.cl-row{position:absolute;left:0;right:0;box-sizing:border-box;padding:4px 10px 4px 4px;display:flex;align-items:center;border-bottom:1px solid var(--border);cursor:pointer}
.cl-row:hover{background:var(--bg-hover)}
.cl-row.on{background:var(--accent-soft)}
.cl-row .cl-fold{flex:none;width:22px;height:100%;display:flex;align-items:center;justify-content:center}
.cl-row[aria-expanded=true] .cl-fold svg{transform:rotate(90deg)}
.cl-row.cl-kid{padding-left:24px}
.cl-no{flex:none;min-width:20px;margin-right:7px;text-align:end;color:var(--text-dim);font-variant-numeric:tabular-nums}
.cl-row.on .cl-no,.cl-row:hover .cl-no{color:var(--text)}
.cl-row p{flex:1;min-width:0;margin:0;line-height:1.35}
.cl-row span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cl-row b{font-weight:600}
.cl-row .sub{color:var(--text-dim);font-size:11.5px;font-variant-numeric:tabular-nums}
.cl-row.on .sub,.cl-row:hover .sub{color:var(--text)}
.cl-list:focus-visible .cl-row.at{outline:2px solid var(--accent);outline-offset:-2px}
.cl-none{padding:10px;line-height:1.45;color:var(--text-dim)}
.cl-more{flex:none;max-height:30%;overflow-y:auto;overscroll-behavior:contain;padding:6px 10px;border-top:1px solid var(--border);line-height:1.45;overflow-wrap:anywhere;font-variant-numeric:tabular-nums;user-select:text;-webkit-user-select:text}
.cl-notes{flex:0 1 auto;min-height:26px;max-height:45%;box-sizing:border-box;overflow-y:auto;overscroll-behavior:contain;border-top:1px solid var(--border);color:var(--text-dim);font-size:11.5px;line-height:1.45}
.cl-notes summary{display:list-item;min-height:26px;box-sizing:border-box;padding:4px 10px;cursor:pointer}
.cl-notes ul{margin:0;padding:0 10px 6px 26px}
.cl-panel button:focus-visible,.cl-panel select:focus-visible,.cl-panel summary:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
@media (pointer:coarse){.cl-panel button{min-width:40px;min-height:40px}.cl-panel .cl-late button{min-height:32px}.cl-set select{min-height:40px}.cl-notes{min-height:36px}.cl-notes summary{min-height:36px;padding-top:9px}}
@media (max-width:599.98px){.cl-panel{top:auto;bottom:6px;left:8px;right:8px;width:auto;height:48%}.cl-more{max-height:26%}}
@media (max-height:479.98px) and (min-width:600px){.cl-panel{top:4px;right:4px;width:320px;height:calc(100% - 8px)}.cl-head h2{display:none}.cl-way{-webkit-line-clamp:3}.cl-notes{display:none}
 div:has(> .cl-panel:not([hidden]))>.cmp-bar{left:6px;transform:none;max-width:calc(100% - 336px)}}
`;

/** 판의 입력이 도면 영역(그리기 · 확대)으로 새지 않게 */
const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];

export class CompareListPanel {
  private el: HTMLElement | null = null;
  private isOpen = false;
  private offBack: () => void = () => {};
  private way!: HTMLElement;
  private pick!: HTMLSelectElement;
  private sum!: HTMLElement;
  private list!: HTMLElement;
  private fill!: HTMLElement;
  private none!: HTMLElement;
  private more!: HTMLElement;
  private notes!: HTMLUListElement;
  private csv!: HTMLButtonElement;
  private table!: HTMLButtonElement;
  private number!: HTMLButtonElement;
  private shows!: HTMLButtonElement;
  private peek!: HTMLButtonElement;
  private late!: HTMLElement;
  private lateText!: HTMLElement;
  private turned!: HTMLElement;
  private aside!: HTMLElement;
  /** 자리가 없어 화면에 적지 않은 번호의 수. 화면의 번호가 없으면 null */
  private hid: number | null = null;
  /** 같은 줄을 다시 누른 수(참조가 놓인 자리를 차례로 간다) */
  private turn = 0;
  private rows: Row[] = [];
  /** 모든 줄의 높이(px) */
  private tall = LOW;
  /** 키보드가 있는 줄과 고른 줄 */
  private at = 0;
  private chosen = '';
  /** 판이 열리거나 닫힌 뒤(비교 막대의 단추가 듣는다) */
  onToggle: ((open: boolean) => void) | null = null;

  constructor(private readonly all: CompareList) {}

  get visible(): boolean {
    return this.isOpen;
  }

  private build(): HTMLElement {
    const { app } = this.all;
    if (!document.getElementById('cl-style')) {
      const s = document.createElement('style');
      s.id = 'cl-style';
      s.textContent = STYLE;
      document.head.append(s);
    }
    this.csv = h('button', { type: 'button', class: 'csv', onclick: () => (this.all.saveCsv(), toast('CSV 파일을 내려받았습니다.')) }, 'CSV 저장');
    this.way = h('div', { class: 'cl-way' });
    this.pick = h('select', { 'aria-label': '갈래', onchange: () => this.filter(this.pick.value as ChangeKind | '') });
    this.sum = h('div', { class: 'cl-sum', role: 'status' });
    this.table = h('button', { type: 'button', title: '표 넣기', 'aria-label': '표 넣기', html: icon('table'), onclick: () => void app.run('COMPARELIST', 'T') });
    this.number = h('button', { type: 'button', html: icon('changeNo'), onclick: () => void app.run('COMPARELIST', 'N') });
    this.shows = h('button', { type: 'button', title: '화면에 번호 보이기', 'aria-label': '화면에 번호 보이기', html: icon('callout'), onclick: () => this.flipNumbers() });
    this.peek = h('button', { type: 'button', title: '누르고 있는 동안 앞 도면만 보기', 'aria-label': '누르고 있는 동안 앞 도면만 보기', 'aria-pressed': 'false', html: icon('eye') });
    this.hold(this.peek);
    this.lateText = h('span', { translate: 'no' });
    this.late = h('div', { class: 'cl-late', hidden: true }, this.lateText, ' ', h('button', { type: 'button', onclick: () => void app.run('COMPARELIST', 'S') }, '지금 목록에 맞추기'));
    this.turned = h('div', { class: 'cl-turned', hidden: true }, '길이와 방향은 참조 도면의 것');
    this.aside = h('div', { class: 'cl-aside', translate: 'no', hidden: true });
    this.fill = h('div', { class: 'cl-fill', role: 'presentation' });
    this.list = h('div', { class: 'cl-list', role: 'tree', tabindex: 0, 'aria-label': '바뀐 것', translate: 'no', onscroll: () => this.draw() }, this.fill);
    this.none = h('div', { class: 'cl-none', hidden: true });
    this.more = h('div', { class: 'cl-more', role: 'status', translate: 'no', hidden: true });
    this.notes = h('ul', { translate: 'no' });
    const el = h(
      'section',
      { class: 'cl-panel', 'aria-label': '바뀐 것 목록', hidden: true },
      h('div', { class: 'cl-head' }, h('div', { class: 'cl-name' }, h('h2', {}, '바뀐 것 목록'), this.way), h('button', { type: 'button', title: '앞뒤 바꾸기', 'aria-label': '앞뒤 바꾸기', onclick: () => this.all.swap() }, '⇄'), this.csv, h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })),
      h('div', { class: 'cl-set' }, this.pick, this.sum, this.peek, this.shows, this.table, this.number),
      this.late,
      this.turned,
      this.aside,
      this.none,
      this.list,
      this.more,
      h('details', { class: 'cl-notes' }, h('summary', {}, '견준 법'), this.notes),
    );
    for (const t of HELD) el.addEventListener(t, (ev) => ev.stopPropagation(), { passive: true });
    el.addEventListener('keydown', (ev) => this.key(ev));
    this.list.addEventListener('click', (ev) => this.press(ev));
    app.view.el.append(el);
    app.coverEls.push(el);
    // 줄의 글은 화면 언어로 지은 것이라 다시 짓는다. 사건은 앱 뿌리에서 난다
    el.closest('#app')?.addEventListener('languagechange', () => {
      this.render();
      const n = this.hid;
      this.hid = null;
      this.tellAside(n);
    });
    return el;
  }

  show(): void {
    this.el ??= this.build();
    if (!this.isOpen) this.offBack = closeOnBack(() => this.close());
    this.isOpen = true;
    this.el.hidden = false;
    this.paints(true);
    this.onToggle?.(true);
    this.render();
  }

  /** 다른 도면을 보는 동안 숨긴다 */
  setVisible(on: boolean): void {
    // 탭을 바꾸면 덧그림이 새것이 된다
    if (on && this.isOpen && this.el && !this.el.hidden && !this.all.app.view.overlay.changes) this.paints(true);
    if (this.el && this.el.hidden === (on && this.isOpen)) {
      this.el.hidden = !(on && this.isOpen);
      this.paints(!this.el.hidden);
      if (!this.el.hidden) this.draw();
    }
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.offBack();
    const inside = !!this.el?.contains(document.activeElement);
    if (this.el) this.el.hidden = true;
    this.paints(false);
    this.all.unmark();
    this.chosen = '';
    if (inside) (document.activeElement as HTMLElement | null)?.blur();
    this.onToggle?.(false);
  }

  dispose(): void {
    this.close();
    const { coverEls } = this.all.app;
    if (this.el && coverEls.includes(this.el)) coverEls.splice(coverEls.indexOf(this.el), 1);
    this.el?.remove();
    this.el = null;
  }

  /** 화면의 번호를 띄우고 거둔다 */
  private paints(on: boolean): void {
    const { app, callouts } = this.all;
    const { overlay } = app.view;
    if (on) {
      overlay.changes = (q) => callouts.paint(q);
      overlay.hit = (s, touch, press) => callouts.hit(s, touch, press);
    } else {
      this.all.peek(false);
      overlay.changes = overlay.hit = null;
      this.tellAside(null);
    }
    app.view.requestOverlay();
  }
  private flipNumbers(): void {
    this.all.callouts.shown = !this.all.callouts.shown;
    this.all.app.view.requestOverlay();
    this.render();
  }
  /** 누르고 있는 동안만 앞 도면을 보인다: 손가락 · 마우스 · Space와 Enter */
  private hold(b: HTMLButtonElement): void {
    const set = (on: boolean): void => {
      if ((b.getAttribute('aria-pressed') === 'true') === on) return;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('on', on);
      this.all.peek(on);
    };
    b.addEventListener('pointerdown', (ev) => {
      if (ev.button) return;
      b.setPointerCapture?.(ev.pointerId);
      set(true);
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) b.addEventListener(t, () => set(false));
    b.addEventListener('contextmenu', (ev) => ev.preventDefault());
    for (const [t, on] of [['keydown', true], ['keyup', false]] as const)
      b.addEventListener(t, (ev) => {
        if (ev.key !== ' ' && ev.key !== 'Enter') return;
        ev.preventDefault();
        set(on);
      });
  }

  /**
   * 화면의 번호를 놓을 때마다: 자리가 없어 적지 않은 것이 몇인지 목록 위에 말한다(789차). 한 번 나온 줄은 번호를 감출 때까지 남는다: 보기를 옮길 때마다
   * 나타났다 사라지면 누르려던 줄이 손 밑에서 밀린다
   */
  tellAside(n: number | null): void {
    if (n === this.hid) return;
    this.hid = n;
    const { aside, list } = this;
    if (!this.el || (n === 0 && aside.hidden)) return;
    const fresh = aside.hidden && n !== null;
    aside.hidden = n === null;
    aside.textContent = n === null ? '' : n ? uiFill('번호 {0}개는 자리가 없어 숨김 — 확대하면 나옵니다', String(n)) : uiText('화면에 보이는 번호를 모두 적었습니다.');
    // 맨 위를 보고 있고 고른 줄도 없으면 첫 줄이 잘리지 않게 둔다
    if (fresh && (list.scrollTop || this.chosen)) list.scrollTop += aside.offsetHeight;
  }

  /** 화면의 번호를 눌렀다(789차): 그 줄을 고르고 목록에서 보인다. 화면은 옮기지 않는다 */
  goTo(no: number): void {
    const i = this.rows.findIndex((r) => r.no === no);
    const r = this.rows[i];
    if (!r) return;
    this.at = i;
    this.chosen = r.id;
    // 이어서 그 줄을 누르면 첫 자리로 간다
    this.turn = -1;
    this.all.mark(r);
    this.reveal();
    this.tell(r);
    this.list.focus({ preventScroll: true });
  }

  private filter(kind: ChangeKind | ''): void {
    this.all.kind = kind;
    this.at = 0;
    this.list.scrollTop = 0;
    this.render();
  }

  // --- 그리기 --------------------------------------------------------------------

  render(): void {
    const { all } = this;
    if (!this.el || !this.isOpen) return;
    const wait = all.busy;
    const n = all.counts();
    if (all.kind && !n.has(all.kind) && !wait) all.kind = '';
    this.rows = all.rows();
    this.way.replaceChildren('앞 도면', ' ', h('span', { translate: 'no' }, all.nameOf(all.before)), ' → ', '뒤 도면', ' ', h('span', { translate: 'no' }, all.nameOf(all.after)));
    const total = all.changes?.length ?? 0;
    this.pick.replaceChildren(h('option', { value: '' }, `모두 ${total}개`), ...[...n].map(([k, v]) => h('option', { value: k, translate: 'no' }, `${uiText(KINDS[k])} ${v}`)));
    this.pick.value = all.kind;
    this.csv.disabled = this.pick.disabled = !total || wait;
    const { numbered } = all.marks;
    const viewOnly = all.app.viewOnly;
    this.table.hidden = this.number.hidden = viewOnly;
    this.table.disabled = !total || wait;
    this.number.disabled = (!total && !numbered) || wait;
    this.number.classList.toggle('on', numbered);
    // 도면에 넣은 번호가 보이는 동안 화면의 것은 없다
    const { shown } = all.callouts;
    this.shows.disabled = !total || wait || numbered;
    this.peek.disabled = !total || wait;
    this.shows.classList.toggle('on', shown && !numbered);
    this.shows.setAttribute('aria-pressed', String(shown));
    const label = numbered ? '바뀐 자리의 번호와 구름 지우기' : '바뀐 자리에 번호와 구름 넣기';
    for (const k of ['title', 'aria-label']) if (this.number.getAttribute(k) !== label) this.number.setAttribute(k, label);
    const late = wait || viewOnly ? '' : lateTexts(all.marks.late());
    this.late.hidden = !late;
    this.lateText.textContent = late;
    this.turned.hidden = !all.s.placed?.turned;
    const say = wait ? '견주는 중입니다' : '';
    if (this.sum.textContent !== say) this.sum.textContent = say;
    this.none.hidden = !!total || wait;
    this.none.textContent = all.failed ? '메모리가 모자라 목록을 만들지 못했습니다.' : '바뀐 것이 없습니다.';
    this.notes.replaceChildren(...all.notes().map((t) => h('li', {}, t)));
    // 고치거나 되돌린 뒤에도 고른 줄이 남아 있으면 그대로 둔다
    const keep = this.rows.findIndex((r) => r.id === this.chosen);
    if (keep >= 0) this.at = keep;
    else if (this.chosen && !wait) this.chosen = '';
    this.at = Math.max(0, Math.min(this.at, this.rows.length - 1));
    if (keep >= 0 && !wait) all.mark(this.rows[keep]!, Math.max(0, this.turn));
    this.fill.style.height = `${Math.min(TALL, this.rows.length * this.tall)}px`;
    this.draw();
    this.tell(keep >= 0 ? this.rows[keep]! : null);
  }

  /** 첫 줄이 시작하는 자리(굴린 자리에서): 아주 길면 굴린 몫만큼 */
  private offset(): number {
    const real = this.rows.length * this.tall;
    if (real <= TALL) return this.list.scrollTop;
    const view = this.list.clientHeight;
    return (this.list.scrollTop / Math.max(1, TALL - view)) * (real - view);
  }

  /** 보이는 줄만 그린다 */
  private draw(): void {
    const { rows, list, tall } = this;
    const view = list.clientHeight || LOW * 12;
    const off = this.offset();
    const from = Math.max(0, Math.floor(off / tall) - 2);
    const to = Math.min(rows.length, Math.ceil((off + view) / tall) + 2);
    const base = list.scrollTop - off;
    const out: HTMLElement[] = [];
    for (let i = from; i < to; i++) out.push(this.row(rows[i]!, i, base + i * tall));
    this.fill.replaceChildren(...out);
    const text = out[0]?.querySelector('p')?.offsetHeight ?? 0;
    if (text + 9 > tall) {
      this.tall = text + 9;
      this.fill.style.height = `${Math.min(TALL, rows.length * this.tall)}px`;
      this.draw();
      return;
    }
    const here = this.fill.querySelector('.at');
    if (here) list.setAttribute('aria-activedescendant', here.id);
    else list.removeAttribute('aria-activedescendant');
  }

  private row(r: Row, i: number, top: number): HTMLElement {
    const { kind, name } = this.all.title(r);
    return h(
      'div',
      { class: `cl-row${r.child ? ' cl-kid' : ''}${r.id === this.chosen ? ' on' : ''}${i === this.at ? ' at' : ''}`, id: `cl-row-${i}`, role: 'treeitem', style: `top:${top}px;height:${this.tall}px`, 'data-i': i, 'aria-level': r.child ? 2 : 1, 'aria-setsize': this.rows.length, 'aria-posinset': i + 1, 'aria-selected': String(r.id === this.chosen), 'aria-expanded': r.head ? String(r.open) : undefined },
      r.head ? h('div', { class: 'cl-fold', html: icon('chevron') }) : h('div', { class: 'cl-fold' }),
      h('div', { class: 'cl-no' }, r.child ? '' : String(r.no)),
      h('p', {}, h('span', {}, h('b', {}, kind), ' ', name), h('span', { class: 'sub' }, this.all.about(r))),
    );
  }

  /** 고른 줄의 온 글. 줄에 다 보이면 칸을 두지 않는다 */
  private tell(r: Row | null): void {
    const cut = [...this.fill.querySelectorAll('.cl-row.on span')].some((e) => e.scrollWidth > e.clientWidth);
    this.more.hidden = !r || !cut;
    const t = r ? this.all.title(r) : null;
    const say = r && t ? `${t.kind} ${t.name} · ${this.all.about(r)}` : '';
    if (this.more.textContent !== say) this.more.textContent = say;
    // 칸이 생겨 목록이 줄어도 고른 줄이 보이게
    if (cut) this.reveal();
  }

  // --- 고르기 --------------------------------------------------------------------

  private press(ev: Event): void {
    const el = (ev.target as HTMLElement).closest<HTMLElement>('.cl-row');
    const i = Number(el?.dataset.i);
    const r = this.rows[i];
    if (!r) return;
    this.at = i;
    if (r.head && (ev.target as HTMLElement).closest('.cl-fold')) this.toggle(r, !r.open);
    else void this.go(r);
  }

  private toggle(r: Row, open: boolean): void {
    this.all.fold(r, open);
    this.render();
    this.reveal();
  }

  /** 그 자리로 간다: 앞뒤 둘이 판에 가리지 않게 */
  private async go(r: Row): Promise<void> {
    const { app, s } = this.all;
    this.turn = this.chosen === r.id ? this.turn + 1 : 0;
    this.chosen = r.id;
    this.reveal();
    this.tell(r);
    if (app.active !== s.st) return;
    const home = s.home ?? MODEL_SPACE;
    if (s.st.space !== home || s.st.msVp) await app.setSpace(home);
    if (app.active !== s.st || s.closed) return;
    const b = this.all.mark(r, this.turn);
    if (!b) {
      toast(s.placed && !s.placed.n ? '이 참조가 보이는 자리가 없어 화면을 옮기지 않았습니다.' : '끝이 없는 선이라 화면을 옮기지 않았습니다.');
      return;
    }
    const pad = s.geometry().margin;
    showFree(app, { x0: b.minX - pad, y0: b.minY - pad, x1: b.maxX + pad, y1: b.maxY + pad });
  }

  // --- 키 ------------------------------------------------------------------------

  private key(ev: KeyboardEvent): void {
    ev.stopPropagation();
    if (ev.key === 'Escape') {
      ev.preventDefault();
      this.close();
      return;
    }
    if (ev.target !== this.list || ev.ctrlKey || ev.metaKey || ev.altKey || !this.rows.length) return;
    const page = Math.max(1, Math.floor(this.list.clientHeight / this.tall) - 1);
    const step = ({ ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page, Home: -Infinity, End: Infinity } as Record<string, number>)[ev.key];
    const r = this.rows[this.at]!;
    if (step !== undefined) {
      this.at = Math.max(0, Math.min(this.rows.length - 1, this.at + step));
      this.reveal();
    } else if (ev.key === 'Enter' || ev.key === ' ') void this.go(r);
    else if (r.head && ev.key === (r.open ? 'ArrowLeft' : 'ArrowRight')) this.toggle(r, !r.open);
    else if (r.child && ev.key === 'ArrowLeft') {
      while (this.at > 0 && this.rows[this.at]!.child) this.at--;
      this.reveal();
    } else return;
    ev.preventDefault();
  }

  /** 키보드가 있는 줄이 보이게 굴린다 */
  private reveal(): void {
    const { list } = this;
    const real = this.rows.length * this.tall;
    const view = list.clientHeight;
    const off = this.offset();
    const top = this.at * this.tall;
    const want = top < off ? top : top + this.tall > off + view ? top + this.tall - view : off;
    if (want !== off) list.scrollTop = real <= TALL ? want : (want / Math.max(1, real - view)) * (TALL - view);
    this.draw();
  }
}
