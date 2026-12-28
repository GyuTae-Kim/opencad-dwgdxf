/**
 * 방 면적표의 목록 판과 도면 위의 그림(777차). 셈과 도면 고치기는 roomcmd.ts에 있다.
 * 판은 도면 칸 위에 떠 있고 명령이 끝나도 남는다(닫거나 목록을 비우면 닫힌다). 줄을 누르면 그 방이 보인다.
 * 키보드: Tab으로 줄의 번호 · 이름 · 지우기에 닿고 위아래 화살표는 같은 칸의 다음 줄로, 번호에서 Delete는 그 줄을 지운다. 이름에서 Enter는 다음 줄의 이름으로,
 * Esc는 고치던 이름을 되돌린다. 펼친 설정(roomset.ts)에서 Esc는 설정을 접는다. 그 밖의 Esc는 도는 명령을 끝내고, 명령이 없으면 판을 닫는다
 */
import { MODEL_SPACE } from '../core/model';
import type { App } from './app';
import { uiFill, uiText } from './i18n-text';
import { resultDialog } from './mgr-ui';
import { decimalText } from './datetext';
import { showFree } from './freerect';
import { recentTimeLabel } from './recent';
import type { Room, RoomList, Rooms } from './roomcmd';
import type { Way } from '../edit/hatch/doorways';
import { FINISH_STYLE, FinishBox, type FinishLine, SpotAsk, finishLine, finishMarks, finishSum, renderFinishLine } from './roomfin-ui';
import { type KeptList, type Shift, dropList } from './roomkeep';
import { VERDICTS, pastTotals } from './roompast';
import type { Why } from './roomrecall';
import { isPlain, ruleNames } from './roomrule';
import { type RoomUnits, areaTexts, lengthOf, lengthTexts, totalOf } from './rooms';
import { RoomSettings } from './roomset';
import { type ViewportXf, viewportXf } from './scene';
import { closeOnBack, h, toast } from './ui/dom';
import { icon } from './ui/icons';
import { type Pt, type QuickPaint, canvasUiFont } from './view';
import { layoutXfs, modelToPaperVp, paperToModelVp } from './vpsnap';

const STYLE = `
.rm-panel{position:absolute;top:40px;right:8px;z-index:5;display:flex;flex-direction:column;width:min(340px,calc(100% - 16px));max-height:calc(100% - 130px);cursor:default;
 border:1px solid var(--border-soft);border-radius:8px;background:var(--bg-panel);box-shadow:0 8px 24px rgba(0,0,0,.4);color:var(--text);font-size:12.5px;user-select:none;-webkit-user-select:none;overflow:hidden}
.rm-panel[hidden],.rm-panel [hidden]{display:none}
.rm-head{display:flex;align-items:center;gap:6px;padding:4px 4px 4px 10px;border-bottom:1px solid var(--border)}
.rm-head h2{flex:1;min-width:0;margin:0;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rm-head button,.rm-row button{display:inline-flex;align-items:center;justify-content:center;min-width:30px;min-height:30px;padding:0 4px;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.rm-head button:hover,.rm-row button:hover{background:var(--bg-hover)}
.rm-head svg,.rm-row svg{width:18px;height:18px}
.rm-head .fold[aria-expanded=true] svg{transform:rotate(90deg)}
.rm-head .set[aria-expanded=true]{background:var(--accent-soft)}
.rm-rule .why{color:var(--danger)}
.rm-rule{display:block;width:100%;min-height:28px;padding:4px 10px;border:0;border-bottom:1px solid var(--border);background:var(--accent-soft);color:var(--text);font:inherit;font-size:11.5px;line-height:1.4;text-align:start;overflow-wrap:anywhere;cursor:pointer}
.rm-set{flex:0 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:6px 10px 10px;border-bottom:1px solid var(--border)}
.rm-set p:empty{display:none}
.rm-set p{margin:2px 0 6px;color:var(--text-dim);font-size:11.5px;line-height:1.4}
.rm-set .rm-bad{color:var(--danger)}
.rm-field{display:flex;align-items:center;gap:8px;margin:4px 0}
.rm-field>span:first-child{flex:1;min-width:0}
.rm-set select,.rm-set input:not([type=checkbox]){box-sizing:border-box;min-height:28px;background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:4px;font:inherit}
.rm-field select{min-width:0;max-width:62%;padding:0 4px}
.rm-field input{width:96px;padding:0 6px;text-align:end}
.rm-set input[type=search]{width:100%;margin-top:6px;padding:0 6px}
.rm-check{display:flex;align-items:center;gap:8px;min-height:28px;overflow-wrap:anywhere;cursor:pointer}
.rm-check input{flex:none;width:16px;height:16px;margin:0;accent-color:var(--accent)}
.rm-check span{min-width:0}
.rm-legend{margin:8px 0 4px;font-weight:600}
.rm-btns{display:flex;flex-wrap:wrap;gap:4px}
.rm-scroll{flex:0 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain}
.rm-past{padding:6px 10px 8px;border-bottom:1px solid var(--border);font-size:11.5px;line-height:1.45;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.rm-past p{margin:0 0 2px;color:var(--text-dim)}
.rm-past p:first-child{color:var(--text)}
.rm-past .why{color:var(--danger)}
.rm-past .rm-btns{margin-top:6px}
.rm-past select{box-sizing:border-box;width:100%;min-height:28px;margin-top:2px;padding:0 4px;background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:4px;font:inherit}
.rm-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;align-items:center;gap:0 4px;padding:3px 4px;border-bottom:1px solid var(--border);cursor:pointer}
.rm-row.on{background:var(--accent-soft)}
.rm-row .no{font-weight:700;font-variant-numeric:tabular-nums}
.rm-row input{min-width:0;width:100%;min-height:28px;box-sizing:border-box;padding:0 6px;border:1px solid transparent;border-radius:4px;background:transparent;color:var(--text);font:inherit;font-weight:600;user-select:text;-webkit-user-select:text}
.rm-row input:hover{border-color:var(--border-soft)}
.rm-row input:focus{background:var(--bg-input);border-color:var(--accent)}
.rm-row .big,.rm-sum b{font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.rm-row .diff{color:var(--text)}
.rm-row .sub button{min-width:0;min-height:24px;padding:0 2px;font-size:inherit;text-align:start;text-decoration:underline;text-underline-offset:2px}
.rm-row .sub{grid-column:2 / -1;padding:0 6px 3px;color:var(--text-dim);font-size:11.5px;line-height:1.4;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.rm-row.bad .big{color:var(--text-dim);text-decoration:line-through}
.rm-row.vague .big{color:var(--danger);text-decoration:none}
.rm-row.bad .why{color:var(--danger)}
.rm-sum,.rm-note{padding:6px 10px;line-height:1.45;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.rm-sum span,.rm-note{color:var(--text-dim)}
.rm-note{border-top:1px solid var(--border)}
.rm-acts{display:flex;flex-wrap:wrap;gap:4px;padding:6px 8px 8px}
.rm-acts button,.rm-note button,.rm-set button,.rm-past button{min-height:30px;padding:2px 9px;border:1px solid var(--border-soft);border-radius:4px;background:transparent;color:var(--text);font:inherit;cursor:pointer}
.rm-acts button:hover,.rm-note button:hover,.rm-set button:hover,.rm-past button:hover{background:var(--bg-hover)}
.rm-acts button:disabled{opacity:.5;cursor:default}
.rm-acts button[aria-expanded=true]{background:var(--accent-soft)}
.rm-panel button:focus-visible,.rm-panel input:focus-visible,.rm-panel select:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
@media (pointer:coarse){.rm-head button,.rm-row button{min-width:40px;min-height:40px}.rm-row .sub button{min-width:0;min-height:32px}.rm-row input,.rm-set select,.rm-past select,.rm-set input:not([type=checkbox]){min-height:36px}.rm-acts button,.rm-note button,.rm-set button,.rm-past button,.rm-rule,.rm-check{min-height:40px}}
@media (max-width:599.98px){.rm-panel{top:6px;left:8px;right:8px;width:auto;max-height:40%}.rm-panel.rm-adding.rm-whole{height:clamp(168px,30%,210px)}.rm-panel.rm-adding.rm-whole.rm-ruled{height:clamp(216px,37%,258px)}.rm-panel.rm-adding.rm-whole:not(.rm-setting):has(.rm-past[data-mode=past]:not([hidden])){height:clamp(216px,44%,300px);max-height:none}.rm-panel.rm-setting,.rm-panel:not(.rm-adding):has(.rm-past[data-mode=past]:not([hidden])),.rm-panel.rm-adding.rm-whole.rm-setting{height:auto;max-height:56%}}
@media (max-height:479.98px) and (min-width:600px){.rm-panel{top:4px;right:4px;width:280px;max-height:calc(100% - 8px)}.rm-panel.rm-adding.rm-whole{height:calc(100% - 8px)}
 div:has(> .drawing > .rm-panel:not([hidden])) .mview-card{right:292px}div:has(> .drawing > .rm-panel.rm-whole:not([hidden])) .cmdline{width:calc(100% - 288px)}}
`;

function ensureStyle(): void {
  if (document.getElementById('rm-style')) return;
  const s = document.createElement('style');
  s.id = 'rm-style';
  s.textContent = STYLE + FINISH_STYLE + SMALL;
  document.head.append(s);
}

/**
 * 휴대폰에서 방을 이어 누르는 동안(rm-adding)은 판의 크기를 그대로 두고 단추를 감춘다: 줄이 쌓일 때마다 판이 자라면 다음 방을 누르던 손가락 밑에
 * 「모두 지우기」가 온다. 저장 · 되돌리기 · 종료는 아래의 카드에 있다. 목록이 빌 때만 나오는 「앞 목록 가져오기」와 「지운 목록 되살리기」(keep)는
 * 그때가 쓸 때이므로 남긴다(779차). 견주는 띠의 단추도 이때 감춰 달라진 방의 줄을 보이고, 쓸지 물을 때는 설명 글을 감춰 답할 단추를 보인다
 * 세운 휴대폰에서 앞 목록과 견준 판은 조금 더 높다(782차): 견준 까닭의 글이 길어지면 그 아래의 방 줄이 하나도 보이지 않았다
 * 눕힌 휴대폰에서 명령이 끝나면 판이 통째로 굴러간다(782차): 합계와 단추가 낮은 판을 다 채워, 줄과 앞 목록의 띠가 높이 0으로 눌려 보이지 않았다
 */
const SMALL = '@media (max-width:599.98px),(max-height:479.98px){.rm-panel.rm-adding .rm-acts:not(:has(.keep)),.rm-panel.rm-adding .rm-acts>:not(.keep),.rm-panel.rm-adding .rm-past[data-mode=past] .rm-btns,.rm-panel:has(.rm-past:is([data-mode=ask],[data-mode=pick]):not([hidden])) .rm-sum{display:none}.rm-panel.rm-adding .rm-scroll:has(.rm-row,.rm-past:not([hidden])){flex:1}}@media (max-height:479.98px){.rm-panel.rm-setting .rm-sum{display:none}.rm-panel:not(.rm-adding){overflow-y:auto;scroll-padding-top:50px}.rm-panel:not(.rm-adding)>*{flex-shrink:0}.rm-panel:not(.rm-adding) .rm-head{position:sticky;top:0;z-index:1;background:var(--bg-panel)}}';

/** 판의 입력이 도면 영역(그리기 · 확대)으로 새지 않게 */
const HELD = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];

interface Line {
  el: HTMLElement;
  no: HTMLButtonElement;
  name: HTMLInputElement;
  big: HTMLElement;
  sub: HTMLElement;
  del: HTMLButtonElement;
  fin: FinishLine;
}

const own = (text: string, cls?: string): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);
/** 앞의 값을 다른 단위로 적은 것과 그 가운뎃점(after면 앞에): 휴대폰에서 마감 물량을 켜면 감춘다 */
const raw = (text: string, after: unknown): HTMLElement => h('span', { translate: 'no', class: 'raw' }, after === true ? ` · ${text}` : `${text} · `);

export class RoomPanel {
  private el: HTMLElement | null = null;
  private open = false;
  private folded = false;
  private offBack: () => void = () => {};
  private readonly lines = new Map<number, Line>();
  private body!: HTMLElement;
  private past!: HTMLElement;
  /** 띠에 적은 것. 같으면 다시 만들지 않는다: 초점과 고르던 것이 남는다 */
  private pastKey = '';
  /** 직접 고르는 목록을 폈는지 */
  private choosing = false;
  private asked: object | null = null;
  private listEl!: HTMLElement;
  private sum!: HTMLElement;
  private note!: HTMLElement;
  private acts!: HTMLElement;
  private fold!: HTMLButtonElement;
  private gear!: HTMLButtonElement;
  private rule!: HTMLButtonElement;
  private set!: RoomSettings;
  private finish!: FinishBox;
  private spot!: SpotAsk;

  constructor(private readonly rooms: Rooms) {}

  private get app(): App {
    return this.rooms.app;
  }

  private build(): HTMLElement {
    ensureStyle();
    this.set = new RoomSettings(this.rooms, () => {
      this.setOpen(false);
      void this.app.run('ROOMAREAS', 'W');
    });
    this.gear = h('button', { type: 'button', class: 'set', title: '벽과 틈 설정', 'aria-label': '벽과 틈 설정', 'aria-expanded': 'false', html: icon('settings'), onclick: () => this.setOpen(!!this.set.el.hidden) });
    this.rule = h('button', { type: 'button', class: 'rm-rule', title: '벽과 틈 설정', hidden: true, onclick: () => this.setOpen(true) });
    this.fold = h('button', { type: 'button', class: 'fold', title: '목록 접기', 'aria-label': '목록 접기', 'aria-expanded': 'true', html: icon('chevron'), onclick: () => this.setFold(!this.folded) });
    this.listEl = h('div', { class: 'rm-list', role: 'list', 'aria-label': '방 목록' });
    this.sum = h('div', { class: 'rm-sum', role: 'status' });
    this.note = h('div', { class: 'rm-note', hidden: true });
    this.acts = h('div', { class: 'rm-acts' });
    this.past = h('div', { class: 'rm-past', role: 'group', 'aria-label': '앞 목록', hidden: true });
    this.finish = new FinishBox(this.rooms);
    this.spot = new SpotAsk(this.rooms);
    // 휴대폰에서 방을 보이는 동안에는 판을 낮추고, 줄을 다시 굴리면 도로 편다
    const wide = (): void => this.el?.classList.remove('rm-looking');
    this.body = h('div', { class: 'rm-scroll', ontouchmove: wide, onwheel: wide }, this.past, this.finish.el, this.listEl, this.finish.help);
    const el = h(
      'section',
      { class: 'rm-panel', 'aria-label': '방 면적표', hidden: true },
      h('div', { class: 'rm-head' }, h('h2', {}, '방 면적표'), this.gear, this.fold, h('button', { type: 'button', title: '닫기', 'aria-label': '닫기', html: icon('close2'), onclick: () => this.close() })),
      this.rule,
      this.set.el,
      this.body,
      this.sum,
      this.note,
      this.acts,
    );
    for (const t of HELD) el.addEventListener(t, (ev) => ev.stopPropagation(), { passive: true });
    el.addEventListener('keydown', (ev) => this.key(ev));
    this.app.view.el.append(el);
    this.app.coverEls.push(el);
    // 화면 언어를 바꾸면 평을 붙이거나 뗀다. 사건은 앱 뿌리에서 난다
    el.closest('#app')?.addEventListener('languagechange', () => this.rooms.touch());
    return el;
  }

  /** 이 도면의 판이 보여야 하는지 */
  wanted(l: RoomList): boolean {
    return this.open && l.st === this.app.active;
  }

  show(l: RoomList): void {
    this.el ??= this.build();
    if (!this.open) this.offBack = closeOnBack(() => this.close());
    this.open = true;
    this.el.hidden = false;
    this.render(l);
  }

  /** 다른 도면을 보는 동안 숨긴다. 그 도면으로 돌아오면 다시 보인다 */
  hide(): void {
    if (this.el) this.el.hidden = true;
    this.app.view.overlay.rooms = null;
    this.app.view.requestOverlay();
  }

  close(): void {
    this.open = false;
    this.offBack();
    const inside = !!this.el?.contains(document.activeElement);
    this.hide();
    if (inside) (document.activeElement as HTMLElement | null)?.blur();
  }

  /** 문인지 창인지 모르는 자리 하나를 묻는다. 묻는 칸을 그 줄에 편다. here = 도면에서 눌렀다: 이미 보이는 자리라 화면을 옮기지 않는다 */
  ask(l: RoomList, id: number, way: Way, here = false): void {
    this.el ??= this.build();
    this.folded = false;
    this.set.el.hidden = true;
    this.spot.open(id, way);
    if (here) {
      l.sel = id;
      this.render(l);
    } else void this.reveal(l, id);
    this.spot.begin();
  }

  private setFold(on: boolean): void {
    this.folded = on;
    if (on) this.set.el.hidden = true;
    const l = this.rooms.current;
    if (l) this.render(l);
  }

  /** 설정을 펴고 접는다. 초점은 편 칸의 첫 자리로, 접으면 단추로 */
  private setOpen(on: boolean): void {
    const inside = this.set.el.contains(document.activeElement) || document.activeElement === this.rule;
    this.set.el.hidden = !on;
    if (on) this.folded = false;
    const l = this.rooms.current;
    if (l) this.render(l);
    if (on) this.set.unit.focus();
    else if (inside) this.gear.focus();
  }

  // --- 키 ---------------------------------------------------------------------

  private key(ev: KeyboardEvent): void {
    const t = ev.target as HTMLElement;
    const l = this.rooms.current;
    const line = [...this.lines].find(([, q]) => q.el.contains(t));
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      const was = l && line && this.rooms.find(l, line[0])?.name;
      if (this.set.el.contains(t)) this.setOpen(false);
      else if (l && this.spot.el.contains(t)) this.spot.close(l);
      else if (line && t === line[1].name && line[1].name.value !== was) line[1].name.value = was ?? '';
      else if (this.app.busyCommand) this.app.cancel();
      else this.close();
      return;
    }
    ev.stopPropagation();
    if (!l || !line || ev.isComposing || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const [id, q] = line;
    const col = ([q.no, q.name, q.del, q.fin.tall] as HTMLElement[]).indexOf(t);
    const step = (by: number): boolean => {
      const next = l.rooms[l.rooms.findIndex((r) => r.id === id) + by];
      const to = next && this.lines.get(next.id);
      if (!to) return false;
      const el = [to.no, to.name, to.del, to.fin.el.hidden ? to.no : to.fin.tall][Math.max(col, 0)]!;
      // 휴대폰에서는 고른 줄의 천장 높이 칸만 보인다
      if (el === to.fin.tall) {
        l.sel = next.id;
        this.render(l);
      }
      el.focus();
      if (el === to.name || el === to.fin.tall) (el as HTMLInputElement).select();
      return true;
    };
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      step(ev.key === 'ArrowDown' ? 1 : -1);
    } else if (ev.key === 'Enter' && t === q.name) {
      ev.preventDefault();
      this.rooms.rename(l, id, q.name.value);
      if (!step(1)) q.name.select();
    } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && t === q.no) {
      ev.preventDefault();
      this.remove(l, id);
    }
  }

  /** 줄을 지우고 초점을 다음 줄의 같은 칸에 둔다 */
  private remove(l: RoomList, id: number): void {
    const i = l.rooms.findIndex((r) => r.id === id);
    const was = this.lines.get(id);
    const col = was && ([was.no, was.name, was.del] as HTMLElement[]).indexOf(document.activeElement as HTMLElement);
    this.rooms.remove(l, id);
    const next = l.rooms[Math.min(i, l.rooms.length - 1)];
    const to = next && this.lines.get(next.id);
    if (to) [to.no, to.name, to.del][col === undefined || col < 0 ? 2 : col]!.focus();
    else {
      this.acts.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
      // 단추를 감춘 작은 화면
      if (!this.el!.contains(document.activeElement)) this.fold.focus();
    }
  }

  // --- 그리기 -------------------------------------------------------------------

  private line(l: RoomList, id: number): Line {
    let q = this.lines.get(id);
    if (q) return q;
    const no = h('button', { type: 'button', class: 'no', title: '이 방 보기' });
    const name = h('input', { type: 'text', translate: 'no', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'next' });
    const big = h('span', { class: 'big', translate: 'no' });
    const sub = h('div', { class: 'sub' });
    const del = h('button', { type: 'button', title: '목록에서 지우기', html: icon('close2') });
    const fin = finishLine(this.rooms, l, id);
    const el = h('div', { class: 'rm-row', role: 'listitem' }, no, name, big, del, sub, fin.el);
    name.addEventListener('change', () => this.rooms.rename(l, id, name.value));
    name.addEventListener('click', (ev) => ev.stopPropagation());
    del.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.remove(l, id);
    });
    // 번호 단추를 누르면 줄로 올라온다
    el.addEventListener('click', () => void this.reveal(l, id));
    this.lines.set(id, (q = { el, no, name, big, sub, del, fin }));
    return q;
  }

  private why(l: RoomList, r: Room): string {
    if (r.state === 'same') return `${l.rooms.findIndex((k) => k.id === r.twin) + 1}번과 한 자리입니다`;
    return r.state === 'cut' ? '둘레에 객체가 너무 많아 다시 재지 못했습니다' : r.state === 'open' ? (isPlain(l.rule) ? '둘레가 닫혀 있지 않습니다' : '지금 고른 벽으로는 둘레가 닫혀 있지 않습니다') : r.state === 'vague' ? (r.unitless ? '단위를 몰라 벽 끝인지 알 수 없어 재지 않았습니다' : `벽인지 알 수 없는 끝 ${r.doubts.length}곳이 있어 재지 않았습니다`) : '다시 재는 중입니다';
  }

  /** 막은 자리와 안쪽 도형: 처음 값과 다른 것도, 줄마다 바꾸는 단추도 여기에 있다 */
  private parts(l: RoomList, r: Room, u: RoomUnits): (Node | string)[] {
    const out: (Node | string)[] = [];
    if (r.openings.length) out.push(' · ', h('span', { class: 'shut' }, `열린 자리 ${r.openings.length}곳(${r.openings.map((o) => lengthTexts(lengthOf(o), u)[0]!).join(', ')})을 막음`));
    if (r.jambs.length) out.push(' · ', h('span', { class: 'shut' }, `벽 끝 ${r.jambs.length}곳을 막음`));
    if (r.doubts.length) out.push(' · ', h('span', { class: 'why' }, `벽인지 알 수 없는 끝 ${r.doubts.length}곳은 막지 않음`));
    if (r.isles.n) {
      const area = areaTexts(r.isles.a, u)[0]!;
      const flip = (ev: Event): void => {
        ev.stopPropagation();
        this.rooms.flipIsles(l, r.id);
        this.lines.get(r.id)?.sub.querySelector('button')?.focus();
      };
      out.push(' · ', h('button', { type: 'button', title: '이 줄만 안쪽 도형을 빼거나 넣기', onclick: flip }, r.out ? `안쪽 도형 ${r.isles.n}개(${area})를 뺌` : `안쪽 도형 ${r.isles.n}개(${area})를 넣음`));
    }
    return out;
  }

  /** 처음 고르기와 다르면 머리 아래에 한 줄로 적는다 */
  private drawRule(l: RoomList, u: RoomUnits): void {
    const { rule } = l;
    const lost = this.rooms.lostLayers(l);
    this.rule.hidden = isPlain(rule) || !this.set.el.hidden;
    this.el!.classList.toggle('rm-ruled', !this.rule.hidden);
    if (this.rule.hidden) return;
    const names = ruleNames(rule, l.st.layers);
    const list = names.length > 3 ? [own(names.slice(0, 2).join(', ')), ' ', `외 ${names.length - 2}개`] : [own(names.join(', '))];
    const parts: (Node | string)[][] = [
      ...(rule.layers.only ? [names.length ? ['벽으로 볼 도면층', ': ', ...list] : ['벽으로 볼 도면층이 없습니다.']] : names.length ? [['벽에서 뺀 도면층', ': ', ...list]] : []),
      ...(rule.broken ? [] : [['끊긴 선은 벽이 아님']]),
      ...(rule.gap ? [[`열린 자리 ${lengthTexts(rule.gap, u)[0]!}까지 막음`]] : []),
      ...(rule.ends === 'sure' ? [] : [[rule.ends === 'all' ? '벽 끝을 모두 막음' : '벽 끝을 막지 않음']]),
      ...(rule.isles ? [] : [['안쪽 도형을 빼지 않음']]),
      ...(lost.length ? [[h('span', { class: 'why' }, '이 도면에 없는 도면층'), ': ', own(lost.join(', '))]] : []),
    ];
    this.rule.replaceChildren(...parts.flatMap((p, i) => (i ? [' · ', ...p] : p)));
  }

  /** wait = 아직 다 재지 못했다: 값을 보이지 않는다 */
  render(l: RoomList, wait = false): void {
    const { app, rooms } = this;
    if (!this.el || !this.wanted(l)) return;
    this.el.hidden = false;
    // 물음은 접은 판에서도 보이게 편다
    if (l.offer && l.offer !== this.asked) this.folded = false;
    this.asked = l.offer;
    // 모르는 자리를 창호표의 부호로 정한 뒤에 보인다
    if (!wait && l.finish.on) rooms.highs(l);
    const u = rooms.units(l);
    const setting = !this.set.el.hidden;
    this.set.render(l);
    this.finish.render(l);
    this.drawRule(l, u);
    this.fold.setAttribute('aria-expanded', String(!this.folded));
    this.gear.setAttribute('aria-expanded', String(setting));
    this.body.hidden = this.listEl.hidden = this.acts.hidden = this.folded || setting;
    this.sum.hidden = setting && !l.rooms.length;
    this.el.classList.toggle('rm-setting', setting);
    this.el.classList.toggle('rm-finishing', l.finish.on && !this.folded);
    this.el.classList.toggle('rm-adding', app.busyCommand === 'ROOMAREAS');
    this.el.classList.toggle('rm-whole', !this.folded);
    const live = new Set(l.rooms.map((r) => r.id));
    for (const [id, q] of this.lines)
      if (!live.has(id)) {
        q.el.remove();
        this.lines.delete(id);
      }
    l.rooms.forEach((r, i) => {
      const q = this.line(l, r.id);
      if (this.listEl.children[i] !== q.el) this.listEl.insertBefore(q.el, this.listEl.children[i] ?? null);
      const bad = r.state !== 'ok';
      const no = String(i + 1);
      q.el.classList.toggle('on', l.sel === r.id);
      q.el.classList.toggle('bad', bad && !wait);
      q.el.classList.toggle('vague', r.state === 'vague' && !wait);
      q.no.textContent = no;
      q.no.setAttribute('aria-label', `${no}번 방 보기`);
      if (l.sel === r.id) q.no.setAttribute('aria-current', 'true');
      else q.no.removeAttribute('aria-current');
      q.name.setAttribute('aria-label', `${no}번 방의 이름`);
      q.del.setAttribute('aria-label', `${no}번 방을 목록에서 지우기`);
      if (document.activeElement !== q.name || q.name.value === q.name.defaultValue) q.name.value = r.name;
      q.name.defaultValue = r.name;
      q.name.placeholder = uiText('이름 없음');
      const [big, ...rest] = areaTexts(r.a, u);
      const per = lengthTexts(r.per, u);
      const vague = r.state === 'vague';
      q.big.textContent = wait ? '…' : vague ? '?' : big!;
      const past = wait ? [] : this.pastParts(l, r, u);
      // 둘레가 이어지지 않으면 끝의 가운뎃점은 뺀다
      if (vague) past.pop();
      q.sub.replaceChildren(...(wait ? ['다시 재는 중입니다'] : [...(bad ? [h('span', { class: 'why' }, this.why(l, r)), ...(vague && !past.length ? [] : [' · '])] : []), ...past, ...(vague ? [] : [...rest.map(raw), '둘레', ' ', own(per[0]!), ...per.slice(1).map((t) => raw(t, true)), ...this.parts(l, r, u)])]));
      renderFinishLine(q.fin, rooms, l, r, u, no, wait);
    });
    this.spot.render(l, u, (id) => this.lines.get(id)?.fin.el);
    this.el.classList.toggle('rm-asking', !!this.spot.el.parentElement);
    this.drawPast(l, u, wait);
    // 높이나 이름을 넣는 중이면 그 칸이 보이는 채로 둔다
    const typing = (document.activeElement?.tagName === 'INPUT' && this.body.contains(document.activeElement)) || !!this.spot.el.parentElement;
    if (l.sel !== null && !typing) this.lines.get(l.sel)?.el.scrollIntoView?.({ block: 'nearest' });
    this.drawSum(l, wait);
    const o = app.view.overlay;
    o.rooms = l.rooms.length ? (q) => this.paint(q, l) : null;
    app.view.requestOverlay();
  }

  /** 이 줄을 앞 목록과 견준 것. 줄의 첫머리에 적는다 */
  private pastParts(l: RoomList, r: Room, u: RoomUnits): (Node | string)[] {
    const { rooms } = this;
    const v = rooms.verdict(l, r);
    if (!v) return [];
    const was = rooms.before(l, r);
    const area = (a: number): string => areaTexts(a, u)[0]!;
    const name = rooms.wasOf(l, r)?.name ?? '';
    const out: (Node | string)[] = [];
    const add = (cls: string, ...kids: (Node | string)[]): void => void out.push(h('span', { class: cls }, ...kids), ' · ');
    if (v === 'same') add('kept', VERDICTS.same);
    else if (v === 'rule') add('diff', VERDICTS.rule, ': ', own(`${area(was!.a)} → ${area(r.a)} (${diffText(was!.a, r.a, u)})`));
    else if (v === 'changed') add('diff', VERDICTS.changed, ': ', ...(Math.abs(r.a - was!.a) <= 1e-6 * r.a ? ['넓이는 같고 둘레나 자리가 다릅니다'] : [own(`${area(was!.a)} → ${area(r.a)} (${diffText(was!.a, r.a, u)})`)]));
    else if (v === 'renamed') add('diff', VERDICTS.renamed, ': ', name ? own(name) : '이름 없음', ' → ', own(r.drawn));
    else if (v === 'other')
      add('why', VERDICTS.other, ' · ', '앞 값', ': ', own([name, area(was!.a)].filter(Boolean).join(' ')), ' ', h('button', { type: 'button', title: '앞 값과 견주고 앞에서 고친 이름을 돌려받습니다', onclick: (ev: Event) => (ev.stopPropagation(), rooms.confirm(l, r.id), this.lines.get(r.id)?.no.focus()) }, '같은 방으로 보기'));
    else if (v === 'back' || v === 'fresh') add('kept', VERDICTS[v]);
    else if (was) add('kept', '앞 값', ': ', own(area(was.a)));
    if (rooms.split(l, r)) add('why', '앞 방의 자리에 다른 방이 더 있습니다. 그 자리도 누르십시오');
    if (rooms.borrowed(l, r)) add('kept', '도면에 이름 글이 없어 앞 이름을 씀');
    return out;
  }

  /** 앞 목록의 띠: 무엇과 견주는지와 판정마다의 수, 쓸지 묻는 목록, 직접 고르는 목록. 화면 낭독기에는 명령행의 글과 합계가 알린다 */
  private drawPast(l: RoomList, u: RoomUnits, wait: boolean): void {
    const { rooms, app } = this;
    const { offer, past, sames } = l;
    const many = l.rooms.length || offer ? [] : this.choosing ? rooms.others(l) : [];
    if (!many.length) this.choosing = false;
    const mode = offer ? 'ask' : many.length ? 'pick' : wait ? '' : past ? 'past' : sames && l.rooms.length ? 'same' : '';
    // 재는 동안에는 띠를 비우지 않고 둔다: 판의 크기가 들썩이지 않게
    if (!mode && wait && !this.past.hidden) return;
    const at = this.pastKeys().indexOf(document.activeElement);
    this.past.hidden = !mode;
    this.past.dataset.mode = mode;
    if (!mode) {
      this.pastKey = '';
      this.past.replaceChildren();
      this.backTo(at);
      return;
    }
    const when = (t: number): string => recentTimeLabel(t, Date.now());
    const tag = (k: { name: string; time: number }): (Node | string)[] => [own(k.name), ' · ', own(when(k.time))];
    const btn = (label: string, onclick: () => void): HTMLElement => h('button', { type: 'button', onclick }, label);
    let kids: Node[];
    if (mode === 'ask') {
      const { rec, why, lost } = offer!;
      kids = [
        h('p', {}, h('b', {}, '앞 목록을 쓸까요?'), ' ', ...tag(rec), ' · ', `방 ${rec.rooms.length}곳`),
        lost ? h('p', { class: 'why' }, LOST[lost]) : h('p', {}, ASK[why!]),
        h('div', { class: 'rm-btns' }, btn('이 목록 쓰기', () => void (l.offer === offer && rooms.adopt(l, offer!))), btn('쓰지 않기', () => ((l.offer = null), this.render(l)))),
      ];
    } else if (mode === 'pick') {
      const sel = h('select', { 'aria-label': '앞 목록', translate: 'no' }, ...many.map((k) => h('option', { value: k.id }, `${k.name} · ${when(k.time)} · ${uiFill('방 {0}곳', String(k.rooms.length))}`)));
      const chosen = (): KeptList => many.find((k) => k.id === sel.value)!;
      kids = [
        h('p', {}, '이 브라우저에서 잰 목록을 지금 도면으로 다시 잽니다.'),
        sel,
        h('div', { class: 'rm-btns' }, btn('이 목록 쓰기', () => void this.take(l, chosen())), btn('이 기록 지우기', () => void this.dropKept(l, chosen())), btn('취소', () => ((this.choosing = false), this.render(l)))),
      ];
    } else if (mode === 'same') kids = [h('p', {}, '앞에 잰 값과 모두 같습니다.', ' ', ...tag(sames!))];
    else {
      const { both } = pastTotals(rooms.pastRows(l));
      const counts = [...rooms.counts(l)].flatMap(([v, n], i) => [...(i ? [' · '] : []), h('span', v === 'same' ? {} : { class: 'diff' }, VERDICTS[v]), ' ', own(String(n))]);
      const fit = rooms.fit(l);
      const area = (a: number): string => areaTexts(a, u)[0]!;
      kids = [
        h('p', {}, h('b', {}, '앞 목록'), ' ', ...tag(past!)),
        h('p', {}, ...counts),
        // 눕힌 휴대폰의 낮은 판에는 셋째 줄까지만 보인다: 돌려 견준 것은 합계보다 먼저
        ...wayTexts(rooms, l).map((t) => h('p', {}, t)),
        ...(both.n ? [h('p', {}, '견준 방 합계', ' ', own(`${area(both.was)} → ${area(both.now)} (${diffText(both.was, both.now, u)})`))] : []),
        ...(past!.lost ? [h('p', { class: 'why' }, LOST[past!.lost])] : []),
        ...(fit ? [h('p', fit === 'units' ? { class: 'why' } : {}, FIT[fit])] : []),
        ...(rooms.counts(l).has('rule') ? [h('p', {}, '앞에는 막히지 않은 벽 끝을 막지 않고 재어 벽 속까지 든 값이었습니다. 지금은 벽 속을 뺍니다.')] : []),
        ...(rooms.otherRule(l) ? [h('p', { class: 'why' }, '앞 값은 벽이나 막을 틈을 다르게 고르고 잰 것입니다.')] : []),
        h('div', { class: 'rm-btns' }, btn('견준 CSV 저장', () => void app.run('ROOMAREAS', 'D')), btn('앞 값 지우기', () => rooms.endPast(l))),
      ];
    }
    const next = h('div', {}, ...kids);
    const key = `${l.st.docId} ${mode} ${offer?.rec.id ?? ''} ${many.map((k) => k.id).join()} ${next.textContent}`;
    if (key === this.pastKey) return;
    this.pastKey = key;
    this.past.replaceChildren(...next.childNodes);
    this.backTo(at);
  }

  private readonly pastKeys = (): (Element | null)[] => [...this.past.querySelectorAll('button,select')];
  /** 띠를 다시 만들어 초점이 있던 단추가 없어졌으면 같은 차례의 단추로, 띠에 단추가 없으면 설정 단추로 */
  private backTo(at: number): void {
    if (at < 0) return;
    const now = this.pastKeys() as HTMLElement[];
    (now[Math.min(at, now.length - 1)] ?? this.gear).focus();
  }

  /** 고른 목록을 쓴다 */
  private async take(l: RoomList, rec: KeptList): Promise<void> {
    // 두 번 눌러도 한 번만 쓴다
    if (!this.choosing) return;
    this.choosing = false;
    if (!(await this.rooms.take(l, rec)) && this.app.active === l.st) toast('이 도면에 그 목록을 잰 배치가 없습니다.');
  }

  private async dropKept(l: RoomList, rec: KeptList): Promise<void> {
    const ok = await resultDialog('간직한 목록 지우기', h('div', {}, h('p', { translate: 'no' }, rec.name), h('p', {}, '이 브라우저에 간직한 방의 이름과 값을 지웁니다. 되돌릴 수 없습니다.')), { ok: '지우기', width: 420, submit: () => true });
    if (ok !== true) return;
    dropList(rec.id);
    this.render(l);
  }

  /** 합계 줄은 화면 낭독기가 읽는다: 글이 달라졌을 때만 바꿔 같은 말을 되풀이하지 않게 */
  private tellSum(...kids: (Node | string)[]): void {
    const next = h('div', {}, ...kids);
    if (next.textContent !== this.sum.textContent) this.sum.replaceChildren(...next.childNodes);
  }

  private drawSum(l: RoomList, wait: boolean): void {
    const { rooms, app } = this;
    const u = rooms.units(l);
    const rows = rooms.rows(l);
    if (!l.rooms.length) this.tellSum(h('span', {}, ...(app.busyCommand ? ['방 안을 누르면 번호 · 이름 · 넓이 · 둘레가 한 줄씩 쌓입니다.', ...(isPlain(l.rule) ? [' ', '방 안의 닫힌 도형(기둥 · 가구)과 문이 도는 자리는 빼고 잽니다.'] : [])] : ['목록이 비어 있습니다.'])));
    else if (wait) this.tellSum(h('span', {}, '다시 재는 중입니다'));
    else {
      const { a, per } = totalOf(rows);
      const [big, ...rest] = areaTexts(a, u);
      const left = l.rooms.length - rows.length;
      this.tellSum(
        `합계 ${rows.length}곳`, ' ', h('b', { translate: 'no' }, big!), ' ',
        h('span', {}, ...rest.map(raw), h('span', { class: l.finish.on ? 'raw' : '' }, '둘레', ' ', own(lengthTexts(per, u).join(' · '))), ...(left ? [' · ', h('span', { class: 'why' }, `뺀 줄 ${left}개`)] : []), ...(rooms.doubled(l) ? [' · ', h('span', { class: 'why' }, '안쪽 도형을 빼지 않은 방 안에 다른 줄의 방이 있어 두 번 더했습니다')] : []), ...finishSum(rooms, l, u)),
      );
    }
    const old = wait ? { table: false, notes: 0 } : rooms.outdated(l);
    const tell = (old.table || old.notes) && !app.viewOnly;
    this.note.hidden = !tell && !(u.mm === null && l.rooms.length);
    if (tell) this.note.replaceChildren(old.table ? '도면에 넣은 표가 지금 목록과 다릅니다.' : '도면에 넣은 글자가 지금 목록과 다릅니다.', ' ', h('button', { type: 'button', onclick: () => void app.run('ROOMAREAS', 'S') }, '지금 목록에 맞추기'));
    else this.note.replaceChildren('도면에 단위가 없습니다. 단위를 고르면 m²로도 보입니다.', ' ', h('button', { type: 'button', onclick: () => this.setOpen(true) }, '단위 고르기'));
    const act = (label: string, run: () => void, off = false, keep = false): HTMLButtonElement => h('button', { type: 'button', class: keep ? 'keep' : '', disabled: off, onclick: run }, label);
    const go = (arg?: string) => () => void app.run('ROOMAREAS', arg);
    const none = !l.rooms.length;
    const at = [...this.acts.children].indexOf(document.activeElement as Element);
    this.acts.replaceChildren(
      ...(app.busyCommand === 'ROOMAREAS' ? [] : [act('방 더하기', go())]),
      ...(app.viewOnly ? [] : [act('표 넣기', go('T'), none), act('글자 넣기', go('L'), none)]),
      act('CSV 저장', go('C'), none),
      this.finishButton(l, none),
      act('산출 근거', () => void app.run('AREABASIS', 'R'), none),
      ...(none && !l.offer && !this.choosing && rooms.others(l).length ? [act('앞 목록 가져오기', () => ((this.choosing = true), this.render(l), this.past.querySelector('select')?.focus()), false, true)] : []),
      none && l.cleared ? act('지운 목록 되살리기', () => rooms.restore(l), false, true) : act('모두 지우기', () => rooms.clear(l), none),
    );
    if (at >= 0) (this.acts.children[Math.min(at, this.acts.children.length - 1)] as HTMLElement).focus();
  }

  /** 마감 물량을 펴고 접는 단추. 펴면 첫 높이 칸으로 간다 */
  private finishButton(l: RoomList, off: boolean): HTMLButtonElement {
    const { on } = l.finish;
    const flip = (): void => {
      this.rooms.setFinish(l, { on: !on });
      if (!on) this.finish.begin();
    };
    return h('button', { type: 'button', class: 'fin-on', disabled: off && !on, 'aria-expanded': String(on), title: '방마다 걸레받이 길이와 벽면적을 셈합니다. 표와 CSV에도 들어갑니다', onclick: flip }, '마감 물량');
  }

  /** 그 방이 판에 가리지 않은 자리에 다 보이게 한다. 이미 잘 보이면 화면은 그대로 두고 강조만 한다 */
  async reveal(l: RoomList, id: number): Promise<void> {
    const { app } = this;
    const { st } = l;
    const r = this.rooms.find(l, id);
    if (!r || app.active !== st) return;
    l.sel = id;
    this.el?.classList.add('rm-looking');
    this.render(l);
    const { minX, minY, maxX, maxY } = r.box;
    // 앞 목록에서 온 닫히지 않는 방은 둘레를 모른다
    const pts = r.rings.length ? r.rings.flat() : [{ x: minX, y: minY }, { x: maxX, y: maxY }];
    let to: ((q: Pt) => Pt) | null = st.space === l.space ? (q) => q : null;
    if (!to && l.space === MODEL_SPACE && !st.msVp) {
      const vxs = layoutXfs(st.doc, st.layoutFor(st.displaySpace)).filter((v) => v.k > 0);
      const seen = (v: ViewportXf): boolean => {
        const [w, tall] = [v.vp.width / 2, v.vp.height / 2];
        return pts.every((q) => ((s) => Math.abs(s.x - v.vp.center.x) <= w && Math.abs(s.y - v.vp.center.y) <= tall)(modelToPaperVp(v, q)));
      };
      const vx = vxs.find(seen);
      if (vx) to = (q) => modelToPaperVp(vx, q);
    }
    if (!to) {
      await app.setSpace(l.space);
      if (app.active !== st || st.space !== l.space) return;
      to = (q) => q;
    }
    const at = pts.map(to);
    const [xs, ys] = [at.map((q) => q.x), at.map((q) => q.y)];
    const b = { x0: least(xs), y0: least(ys), x1: -least(xs.map((v) => -v)), y1: -least(ys.map((v) => -v)) };
    if (showFree(app, b, !!st.msVp)) return;
    // 확대하면 배치에 저장된 뷰포트의 뷰가 바뀐다
    toast('뷰포트 안에서는 화면을 옮기지 않습니다. 모형 탭에서 보십시오.');
  }

  /** 도면 위의 그림: 방마다 옅게 칠하고 번호를 단다. 고른 줄은 파랗게, 닫히지 않는 줄은 마지막 둘레를 점선으로 */
  private paint(q: QuickPaint, l: RoomList): void {
    const { st } = l;
    // 도면층을 끄거나 객체를 숨기거나 참조를 이은 것은 여기서 안다(편집과 되돌리기는 app.edited)
    if (this.rooms.stale(l)) queueMicrotask(() => void this.rooms.fresh(l));
    if (this.app.active !== st) return;
    const { g, W, dark } = q;
    const shown: { to: (p: Pt) => Pt; clip: Pt[] | null }[] = [];
    const outline = (v: ViewportXf): Pt[] => {
      if (v.clip) return Array.from({ length: v.clip.length / 2 }, (_, i) => ({ x: v.clip![i * 2]!, y: v.clip![i * 2 + 1]! }));
      const { center: c, width: w, height: t } = v.vp;
      return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({ x: c.x + (x! * w) / 2, y: c.y + (y! * t) / 2 }));
    };
    if (st.space === l.space) {
      const vp = st.msViewportEntity;
      const vx = vp && viewportXf(st.doc, vp);
      shown.push({ to: (p) => p, clip: vx ? outline(vx).map((p) => paperToModelVp(vx, p)) : null });
    } else if (l.space === MODEL_SPACE && !st.isModel) for (const v of layoutXfs(st.doc, st.layoutFor(st.displaySpace))) if (v.k > 0) shown.push({ to: (p) => modelToPaperVp(v, p), clip: outline(v) });
    const asked = this.spot.now(l)?.way ?? null;
    const trace = (ring: readonly Pt[]): void => {
      for (const [i, p] of ring.entries()) {
        if (i) g.lineTo(p.x, p.y);
        else g.moveTo(p.x, p.y);
      }
      g.closePath();
    };
    for (const { to, clip } of shown) {
      const S = (p: Pt): Pt => {
        const s = to(p);
        return W(s.x, s.y);
      };
      g.save();
      if (clip) {
        g.beginPath();
        trace(clip.map((p) => W(p.x, p.y)));
        g.clip();
      }
      for (const [i, r] of l.rooms.entries()) {
        if (r.state === 'same') continue;
        const bad = r.state !== 'ok';
        const on = l.sel === r.id;
        g.beginPath();
        for (const ring of r.out ? r.rings : r.rings.slice(0, 1)) trace(ring.map(S));
        if (!bad) {
          g.fillStyle = on ? (dark ? 'rgba(76,155,255,0.32)' : 'rgba(29,99,216,0.24)') : dark ? 'rgba(60,200,120,0.2)' : 'rgba(20,150,70,0.16)';
          g.fill('evenodd');
        }
        g.strokeStyle = bad ? (dark ? '#ff9a3c' : '#c65200') : on ? (dark ? '#4c9bff' : '#1d63d8') : dark ? '#3fcf85' : '#12803f';
        g.lineWidth = on ? 2.4 : 1.4;
        g.setLineDash(bad ? [6, 4] : []);
        g.stroke();
        g.setLineDash([]);
        if (!bad) for (const o of [...r.openings, ...r.jambs]) closed(g, o.map(S), dark ? '#ff6fb5' : '#c2166b');
        for (const { pts, color, wide } of finishMarks(l, r, dark, asked)) closed(g, pts.map(S), color, wide);
        if (!bad || r.state === 'vague') for (const o of r.doubts) closed(g, o.map(S), dark ? '#ff6b6b' : '#d01c1c');
        badge(g, r, String(i + 1), S, g.strokeStyle);
      }
      g.restore();
    }
  }
}

/** 묻는 까닭 */
const ASK: Record<Why, string> = {
  name: '파일 이름은 맞지만 목록의 방이 이 도면의 제자리에 없습니다. 다른 도면일 수 있습니다.',
  mark: '파일 이름은 다르지만 같은 도면에서 나온 것으로 보입니다.',
  part: '목록의 방들을 옮겨진 자리에서 찾았습니다. 도면 전체가 옮겨진 것은 아닙니다.',
  twin: '목록의 방들이 제자리에 없고, 같은 모양의 평면이 여러 곳에 있습니다.',
};
const FIT = {
  moved: '도면이 옮겨져 그만큼 따라가 쟀습니다.',
  scaled: '도면의 크기가 바뀌어 맞춰 견줬습니다.',
  units: '그림의 크기와 도면의 단위가 어긋나게 바뀌었습니다. 도면의 단위를 확인하십시오.',
};
/** 돌아가거나 뒤집힌 듯한 판을 따라가지 않은 까닭 */
const LOST = {
  vague: '도면이 돌아간 것으로 보이지만, 같은 모양의 방이 되풀이되어 어느 방이 어느 방인지 알 수 없어 따라가지 않았습니다.',
  flip: '도면이 거울처럼 뒤집힌 것으로 보입니다. 뒤집힌 판의 방은 따라가지 않습니다.',
};
/** 이어진 번호는 1–4처럼 줄인다 */
function spans(nos: readonly number[]): string {
  const out: [number, number][] = [];
  for (const n of nos) {
    const last = out[out.length - 1];
    if (last && last[1] === n - 1) last[1] = n;
    else out.push([n, n]);
  }
  return out.map(([a, b]) => (a === b ? String(a) : `${a}${b === a + 1 ? ', ' : '–'}${b}`)).join(', ');
}
/** 앞 판을 어떻게 돌려 견줬는지. 평면이 저마다 움직였으면(782차) 묶음마다 한 줄 */
export function wayTexts(rooms: Rooms, l: RoomList): string[] {
  const { past } = l;
  const back = rooms.mirrored(l);
  const flip = back.length ? [uiFill('{0}번은 평면이 거울처럼 뒤집힌 것으로 보여 따라가지 않았습니다.', spans(back))] : [];
  if (!past?.parts) return [...(past?.to.r ? [turnText(past.to.r)] : []), ...flip];
  const ways = rooms.parts(l).map(({ to: { r = 0, x, y }, nos }) => {
    const no = spans(nos);
    if (!r) return x || y ? uiFill('{0}번은 옮겨진 자리에서 견줬습니다.', no) : uiFill('{0}번은 제자리에서 견줬습니다.', no);
    if (Math.abs(r) === 180) return uiFill('{0}번은 180° 돌려 견줬습니다.', no);
    return r > 0 ? uiFill('{0}번은 시계 반대 방향으로 {1}° 돌려 견줬습니다.', no, degrees(r)) : uiFill('{0}번은 시계 방향으로 {1}° 돌려 견줬습니다.', no, degrees(r));
  });
  return [...ways, ...flip];
}
/** 평면이 저마다 움직였으면 그 줄을 어디로 옮겨 견줬는지(비고). 제자리면 빈 글 */
export function wayNote({ x, y, r = 0 }: Shift, word: (ko: string) => string): string {
  if (!r) return x || y ? word('옮겨진 자리에서 견줌') : '';
  return r > 0 ? uiFill('시계 반대 방향으로 {0}° 돌려 견줌', degrees(r)) : uiFill('시계 방향으로 {0}° 돌려 견줌', degrees(r));
}
/** 각은 소수 둘째 자리까지, 끝의 0은 적지 않는다 */
const degrees = (r: number): string => decimalText(Math.abs(r), 2).replace(/[.,]?0+$/, '');
/** 앞 판을 몇 도 돌려 견줬는지 */
function turnText(r: number): string {
  if (Math.abs(r) === 180) return '앞 판을 180° 돌려 견줬습니다.';
  const text = degrees(r);
  return r > 0 ? uiFill('앞 판을 시계 반대 방향으로 {0}° 돌려 견줬습니다.', text) : uiFill('앞 판을 시계 방향으로 {0}° 돌려 견줬습니다.', text);
}
/** 늘거나 준 넓이와 백분율. 적은 글이 아니라 셈한 값의 차이다 */
function diffText(was: number, now: number, u: RoomUnits): string {
  const d = now - was;
  if (Math.abs(d) <= 1e-9 * Math.abs(was)) return '±0';
  const sign = d > 0 ? '+' : '−';
  return `${sign}${areaTexts(Math.abs(d), u)[0]!}${was > 0 ? `, ${sign}${decimalText((Math.abs(d) / was) * 100, 1)}%` : ''}`;
}

const least = (v: readonly number[]): number => v.reduce((m, x) => Math.min(m, x), Infinity);

/** 어림해 막은 자리와 벽 끝(분홍), 벽인지 알 수 없는 끝(붉은색): 굵은 점선과 두 끝의 가로대. 도면의 선으로 보이지 않게 */
function closed(g: CanvasRenderingContext2D, pts: readonly Pt[], color: string, wide = 3): void {
  const was = g.strokeStyle;
  g.strokeStyle = color;
  g.lineWidth = wide;
  g.setLineDash([5, 3]);
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.stroke();
  g.setLineDash([]);
  g.lineWidth = 2;
  g.beginPath();
  for (const [a, b] of [[pts[0]!, pts[1]!], [pts.at(-1)!, pts.at(-2)!]] as const) {
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [x, y] = [(-(b.y - a.y) / d) * 5, ((b.x - a.x) / d) * 5];
    g.moveTo(a.x - x, a.y - y);
    g.lineTo(a.x + x, a.y + y);
  }
  g.stroke();
  g.strokeStyle = was;
}

/** 번호표: 도면의 이름 글 왼쪽에, 없으면 방 한가운데에 고친 이름과 함께 */
function badge(g: CanvasRenderingContext2D, r: Room, no: string, S: (p: Pt) => Pt, color: string | CanvasGradient | CanvasPattern): void {
  g.font = canvasUiFont(12);
  const [x0, x1] = [S({ x: r.box.minX, y: r.box.minY }), S({ x: r.box.maxX, y: r.box.maxY })];
  const room = Math.max(Math.abs(x1.x - x0.x), Math.abs(x1.y - x0.y));
  if (room < 16) return;
  const words = r.text || !r.name ? no : `${no} ${r.name}`;
  const label = g.measureText(words).width + 10 <= room ? words : no;
  const w = Math.max(18, g.measureText(label).width + 10);
  let at = S(r.seed);
  if (r.text) {
    const [a, b, , d] = r.text.corners.map(S) as [Pt, Pt, Pt, Pt];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    at = { x: (a.x + d.x) / 2 - ((b.x - a.x) / l) * (w / 2 + 5), y: (a.y + d.y) / 2 - ((b.y - a.y) / l) * (w / 2 + 5) };
  }
  g.fillStyle = color;
  g.beginPath();
  g.arc(at.x - w / 2 + 9, at.y, 9, Math.PI / 2, -Math.PI / 2);
  g.arc(at.x + w / 2 - 9, at.y, 9, -Math.PI / 2, Math.PI / 2);
  g.fill();
  g.fillStyle = '#10151b';
  g.fillText(label, at.x - g.measureText(label).width / 2, at.y + 4.5);
}
