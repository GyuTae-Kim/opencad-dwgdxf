/**
 * 방 면적표 판의 「마감 물량」(787차): 천장 · 문 · 창의 높이를 넣는 칸과, 줄마다의 걸레받이 · 벽면적과 이 방만의 천장 높이 칸, 도면 위의 표시.
 * 셈은 roomfinish.ts, 문과 창을 찾는 규칙은 edit/hatch/doorways.ts에 있다. 처음에는 접혀 있고, 편 동안만 셈하고 표와 CSV에 넣는다.
 * 넣은 값은 입력 칸에, 잰 값은 글로만 보인다. 문인지 창인지 모르는 자리는 줄의 글이나 도면의 붉은 점선을 눌러 하나씩 정한다(SpotAsk)
 */
import { parseLength, unitAbbr } from '../core/units';
import type { Way, WayKind } from '../edit/hatch/doorways';
import { uiFill, uiText } from './i18n-text';
import { givenFrom, openingsFor } from './openread';
import type { Room, RoomList, Rooms } from './roomcmd';
import { type Choice, type Finish, markedIn, saidIn, sameSpot, spotsIn, waysIn, widthOf } from './roomfinish';
import { CHOICES, type RoomUnits, areaTexts, finishTotal, lengthTexts } from './rooms';
import { h, parseDecimal } from './ui/dom';
import type { Pt } from './view';

export const FINISH_STYLE = `
.rm-fin{padding:6px 10px 8px;border-bottom:1px solid var(--border);font-size:11.5px;line-height:1.45}
.rm-fin p{margin:4px 0 0;color:var(--text-dim)}
.rm-fin p:empty,.rm-row .fin p:empty{display:none}
.rm-row .fin p{margin:0;width:100%}
.rm-fin .rm-bad,.rm-row .fin .rm-bad,.rm-row .fin .why{color:var(--danger)}
.rm-help{padding:4px 10px 6px;border-bottom:1px solid var(--border);font-size:11.5px;line-height:1.45}
.rm-help p{margin:4px 0 0;color:var(--text-dim)}
.rm-help summary{padding:2px 0;color:var(--text-dim);cursor:pointer}
.rm-help summary:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.rm-ask{padding:4px 0 2px}
.rm-ask p{margin:0 0 4px}
.rm-ask .rm-btns button{min-height:28px;padding:2px 9px;border:1px solid var(--border-soft);font-size:11.5px}
.rm-ask .rm-btns button[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent)}
.rm-row .fin .set{display:inline;min-width:0;min-height:0;padding:4px 2px;font-size:inherit;line-height:inherit;text-align:start;text-decoration:underline;text-underline-offset:2px}
.rm-row .fin .set.why{color:var(--danger)}
.rm-fin .rm-check,.rm-fin .rm-from{display:flex;align-items:center;gap:8px;margin:6px 0 0;line-height:1.4}.rm-fin .rm-from[hidden]{display:none}.rm-fin .rm-from>span{flex:1;min-width:0}.rm-fin .rm-from select{max-width:60%;min-height:28px}
.rm-highs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.rm-highs label{display:flex;flex-direction:column;gap:2px;min-width:0}
.rm-highs label>span{overflow-wrap:anywhere}
.rm-highs input,.rm-row .fin input{box-sizing:border-box;width:100%;min-height:28px;padding:0 6px;border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input);color:var(--text);font:inherit;text-align:end;user-select:text;-webkit-user-select:text}
.rm-fin>button{margin-top:6px;min-height:28px;padding:2px 9px;border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input);color:var(--text);font:inherit;cursor:pointer}
.rm-stuff p{margin:0 0 5px;line-height:1.45;overflow-wrap:anywhere}.rm-stuff p.rm-bad{color:var(--danger)}
.rm-stuff label{display:flex;align-items:center;gap:8px;margin:0 0 6px;line-height:1.4}.rm-stuff .rm-from>span{flex:1;min-width:0}.rm-stuff .rm-from select{max-width:60%}
.rm-stuff .mgr-list{max-height:45vh;margin-bottom:6px}.rm-stuff td{white-space:normal;overflow-wrap:anywhere;vertical-align:top}.rm-stuff :is(td,th):nth-child(3){text-align:end;white-space:nowrap}.rm-stuff small{display:block;color:var(--text-dim)}
.rm-row .fin{grid-column:2 / -1;display:flex;flex-wrap:wrap;align-items:center;gap:2px 8px;padding:0 6px 4px;font-size:11.5px;line-height:1.4;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;cursor:auto}
.rm-row .fin>div{width:100%;min-width:0}
.rm-row .fin label{display:flex;align-items:center;gap:6px;margin-inline-start:auto;color:var(--text-dim)}
.rm-row .fin input{width:72px;font-weight:400}
.rm-row .fin input[aria-invalid=true],.rm-highs input[aria-invalid=true]{border-color:var(--danger)}
@media (pointer:coarse){.rm-fin>button,.rm-fin .rm-check,.rm-fin .rm-from select{min-height:40px}.rm-stuff label{min-height:36px}.rm-highs input,.rm-row .fin input{min-height:36px}.rm-row .fin .set{padding:9px 2px}.rm-ask .rm-btns button{min-height:40px}.rm-help summary{padding:8px 0}}
@media (max-width:599.98px){.rm-panel.rm-finishing:not(.rm-adding):not(.rm-setting){max-height:77%}.rm-panel.rm-finishing:is(.rm-looking,.rm-asking):not(.rm-adding):not(.rm-setting){max-height:54%}
.rm-panel.rm-finishing .rm-row :is(.sub,.fin){grid-column:1 / -1}.rm-panel.rm-finishing .rm-row .sub button{display:inline;min-height:0;padding:9px 2px}
.rm-panel.rm-finishing .rm-acts{flex:none;flex-wrap:nowrap;overflow-x:auto;overscroll-behavior:contain}.rm-panel.rm-finishing .rm-acts button{flex:none}
.rm-panel.rm-finishing .raw,.rm-panel.rm-finishing .rm-row:not(.on) .fin label:not(.own),.rm-panel.rm-adding .rm-fin,.rm-panel.rm-adding .rm-help,.rm-panel.rm-asking .rm-sum,.rm-panel.rm-asking .rm-acts{display:none}
.rm-panel.rm-asking.rm-adding.rm-whole:not(.rm-setting){height:auto;max-height:56%}}
`;

const own = (text: string): HTMLElement => h('span', { translate: 'no' }, text);
/** 비우면 null, 읽지 못하거나 0 이하이면 undefined */
export function readHeight(text: string): number | null | undefined {
  if (!text.trim()) return null;
  const v = parseDecimal(text);
  const n = v > 0 ? v : (parseLength(text.normalize('NFKC')) ?? 0);
  return n > 0 ? n : undefined;
}
const shown = (v: number | null): string => (v === null ? '' : String(Number(v.toPrecision(9))));
const BAD = '0보다 큰 값을 입력하십시오.';
/** 틀린 높이의 까닭을 적는 자리: 값을 받을 때만 글이 든다 */
const badText = (id: string): HTMLElement => h('p', { class: 'rm-bad', role: 'alert', id });

/** 높이 하나를 받는 칸. 읽지 못하면 전 값을 두고 붉게 보이며 까닭을 bad에 적는다 */
function heightInput(bad: HTMLElement, put: (v: number | null) => void): HTMLInputElement {
  const el = h('input', { type: 'text', inputmode: 'decimal' });
  const take = (): void => {
    const v = readHeight(el.value);
    bad.textContent = v === undefined ? BAD : '';
    if (v === undefined) {
      el.setAttribute('aria-invalid', 'true');
      el.setAttribute('aria-describedby', bad.id);
      return;
    }
    el.removeAttribute('aria-invalid');
    el.removeAttribute('aria-describedby');
    put(v);
  };
  el.addEventListener('change', take);
  el.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.isComposing) take();
  });
  return el;
}
/** 고치는 중이 아니면 지금 값을 보인다 */
function show(el: HTMLInputElement, v: number | null, hint: string): void {
  el.placeholder = hint;
  if (el.hasAttribute('aria-invalid') || (document.activeElement === el && el.value !== el.defaultValue)) return;
  el.value = el.defaultValue = shown(v);
}

/**
 * 모든 방에 함께 쓰는 높이 칸들과, 셈하는 법의 설명(help). 설명은 접어 두고 줄들 밑에 놓는다: 휴대폰에서 줄이 보이지 않게 밀어냈다.
 * 휴대폰에서는 줄마다의 천장 높이도 고른 줄과 따로 넣은 줄에만 보인다
 */
export class FinishBox {
  readonly el: HTMLElement;
  readonly help: HTMLElement;
  private readonly bad = badText('rm-high-bad');
  private readonly fields: { key: 'tall' | 'door' | 'window'; el: HTMLInputElement; unit: HTMLElement }[];
  private readonly sched = h('input', { type: 'checkbox' }) as HTMLInputElement;
  /** 이 도면에 창호표가 없을 때 고르는 다른 도면 */
  private readonly from = h('select', {}) as HTMLSelectElement;
  private readonly told = h('p', {});

  constructor(private readonly rooms: Rooms) {
    const field = (key: 'tall' | 'door' | 'window', label: string) => {
      const put = (v: number | null): void => {
        const l = rooms.current;
        if (l && l.finish[key] !== v) rooms.setFinish(l, { [key]: v } as Partial<Finish>);
      };
      return { key, label, el: heightInput(this.bad, put), unit: h('span', { translate: 'no' }) };
    };
    const fields = [field('tall', '천장 높이'), field('door', '문 높이'), field('window', '창 높이')];
    this.fields = fields;
    this.el = h(
      'div',
      { class: 'rm-fin', role: 'group', 'aria-label': '마감 물량', hidden: true },
      h('div', { class: 'rm-highs' }, ...fields.map((f) => h('label', {}, h('span', {}, f.label, ' ', f.unit), f.el))),
      this.bad,
      h('label', { class: 'rm-check' }, this.sched, h('span', {}, '부호가 있는 문과 창의 높이는 창호표에서 읽기')),
      h('label', { class: 'rm-from', hidden: true }, h('span', {}, '창호표가 든 도면'), this.from),
      this.told,
      h('button', { type: 'button', title: '마감표를 읽어 바닥 · 걸레받이 · 벽 · 천장의 마감재마다 넓이와 길이를 더합니다', onclick: () => void import('./roomstuff-ui').then((m) => rooms.current && m.stuffDialog(rooms, rooms.current)) }, '마감재마다 더하기'),
    );
    this.sched.addEventListener('change', () => rooms.current && rooms.setFinish(rooms.current, { sched: this.sched.checked }));
    this.from.addEventListener('change', () => {
      const [l, st] = [rooms.current, rooms.app.docs.filter((d) => d !== rooms.current?.st)[this.from.selectedIndex - 1]];
      if (l) rooms.setFinish(l, { given: st ? givenFrom(st) : [] });
    });
    this.help = h(
      'details',
      { class: 'rm-help', hidden: true, ontoggle: () => this.help.scrollIntoView?.({ block: 'nearest' }) },
      h('summary', {}, '셈하는 법과 색의 뜻'),
      h('p', {}, '높이는 도면에 없어 넣은 값으로 셈합니다. 걸레받이는 둘레에서 문과 트인 데의 폭을 뺀 길이이고, 벽면적은 거기에 높이를 곱해 문과 창을 뺀 넓이입니다.'),
      h('p', {}, '도면에 뺀 문과 트인 데는 보라, 창은 하늘색, 문인지 창인지 몰라 빼지 않은 곳은 붉은 점선으로 보입니다.'),
      h('p', {}, '문인지 창인지 모를 곳에 창호표의 부호가 있으면 부호가 말하는 문이나 창으로 정합니다(SD1은 문, AW1은 창). 줄의 글을 눌러 고칠 수 있습니다.'),
      h('p', {}, '빼지 않은 곳은 줄의 글을 누르거나, 방을 누르는 동안 도면의 붉은 점선을 눌러 문 · 창 · 트인 데 · 벽 가운데 하나로 정합니다. 정한 것은 표와 CSV에 「정한 값」으로 적습니다.'),
      h('p', {}, '「확실하지 않음」은 둘레가 문짝이나 벽 속을 따라가 값이 다를 수 있는 방입니다. 벽과 틈 설정에서 벽의 도면층만 고르면 풀리기도 합니다.'),
    );
  }

  /** 편 뒤 첫 칸으로 간다 */
  begin(): void {
    this.fields[0]!.el.focus();
  }

  render(l: RoomList): void {
    this.el.hidden = this.help.hidden = !l.finish.on;
    const unit = unitAbbr(l.unit ?? l.st.units.insunits);
    for (const { key, el, unit: at } of this.fields) {
      at.textContent = unit && `(${unit})`;
      show(el, l.finish[key], '');
    }
    this.sched.checked = l.finish.sched;
    const { got, own: here } = l.finish.on && l.finish.sched ? openingsFor(l.st, l.finish.given) : { got: null, own: true };
    const others = here ? [] : this.rooms.app.docs.filter((d) => d !== l.st);
    this.from.parentElement!.hidden = !others.length && !(l.finish.given.length && !here);
    this.from.replaceChildren(h('option', { value: '' }, l.finish.given.length ? '앞에서 읽은 것' : '없음'), ...others.map((d, i) => h('option', { value: String(i + 1), translate: 'no' }, d.saveName)));
    const n = got?.sizes.size ? this.rooms.highs(l).size : 0;
    const all = l.rooms.reduce((s, r) => s + (r.state === 'ok' && r.walls ? waysIn(r.walls, 'door').length + waysIn(r.walls, 'window').length : 0), 0);
    this.told.textContent = !got ? '' : got.sizes.size ? uiFill('문과 창 {0}곳 가운데 {1}곳의 높이를 창호표에서 읽었습니다. 나머지는 넣은 높이로 뺍니다.', String(all), String(n)) : uiText('부호와 높이를 적은 창호표를 찾지 못했습니다. 넣은 높이로만 셉니다.');
  }
}

/**
 * 문인지 창인지 모르는 자리를 정하는 칸. 한 번에 한 자리를 묻고, 정하면 그 방의 다음 자리로 넘어간다. 묻는 자리는 도면에 굵게 보인다.
 * 다시 재면 자리의 객체는 새것이므로 두 끝으로 찾는다
 */
export class SpotAsk {
  readonly el = h('div', { class: 'rm-ask', role: 'group', 'aria-label': '모르는 자리 정하기' });
  private at: { id: number; way: Way } | null = null;
  private key = '';

  constructor(private readonly rooms: Rooms) {}

  /** 묻고 있는 방과 자리. 그 자리가 없어졌으면 null */
  now(l: RoomList): { r: Room; way: Way; no: number; all: Way[] } | null {
    const r = this.at && l.finish.on ? this.rooms.find(l, this.at.id) : undefined;
    if (!r?.walls || r.state !== 'ok') return null;
    const all = spotsIn(r.walls);
    const no = all.findIndex((q) => sameSpot(q, this.at!.way, r.walls!.slop));
    return no < 0 ? null : { r, way: all[no]!, no, all };
  }

  open(id: number, way: Way): void {
    this.at = { id, way };
    this.key = '';
  }

  /** 칸을 닫고 초점을 그 줄의 글로 돌린다 */
  close(l: RoomList): void {
    const line = this.el.parentElement;
    const inside = this.el.contains(document.activeElement);
    this.at = null;
    this.rooms.panel.render(l);
    if (inside) line?.querySelector<HTMLElement>('.set')?.focus({ preventScroll: true });
  }

  /** 첫 고르기로 초점을 옮기고 칸이 보이게 한다 */
  begin(): void {
    this.el.querySelector('button')?.focus();
    this.el.scrollIntoView?.({ block: 'nearest' });
  }

  /** at이 없으면 숨기고, 있으면 그 방의 줄에 붙인다 */
  render(l: RoomList, u: RoomUnits, line: (id: number) => HTMLElement | undefined): void {
    const q = this.now(l);
    const to = q && line(q.r.id);
    if (!q || !to) {
      this.el.remove();
      this.key = '';
      return;
    }
    if (this.el.parentElement !== to) to.append(this.el);
    const { r, way, no, all } = q;
    const wide = lengthTexts(way.w, u)[0]!;
    const key = [r.id, no, all.length, way.kind, wide].join(' ');
    if (key === this.key) return;
    const at = [...this.el.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
    this.key = key;
    const btn = (label: string, onclick: () => void, on?: boolean): HTMLButtonElement => h('button', { type: 'button', ...(on === undefined ? {} : { 'aria-pressed': String(on) }), onclick }, label);
    const next = (from: number, unsure: boolean): Way | undefined => [...all.slice(from + 1), ...all.slice(0, from)].find((x) => !unsure || x.kind === 'unsure');
    const go = (x: Way): void => {
      this.open(r.id, x);
      this.rooms.panel.render(l);
      this.begin();
    };
    const pick = (as: Choice): void => {
      const more = way.kind === 'unsure' ? next(no, true) : undefined;
      this.rooms.settle(l, r.id, way, as);
      if (more) go(more);
      else this.close(l);
    };
    this.el.replaceChildren(
      h('p', {}, `모르는 자리 ${no + 1}/${all.length} · 폭 ${wide}`),
      h(
        'div',
        { class: 'rm-btns' },
        ...(Object.keys(CHOICES) as Choice[]).map((k) => btn(CHOICES[k], () => pick(k), way.kind === k)),
        ...(way.kind === 'unsure' || way.mark ? [] : [btn('다시 모름으로', () => this.rooms.settle(l, r.id, way, null))]),
        ...(all.length > 1 ? [btn('다음 자리', () => go(next(no, false)!))] : []),
        btn('닫기', () => this.close(l)),
      ),
    );
    if (at >= 0) this.el.querySelectorAll('button')[Math.min(at, this.el.querySelectorAll('button').length - 1)]!.focus({ preventScroll: true });
  }
}

/** 줄마다의 칸: 잰 글과 이 방만의 천장 높이 */
export interface FinishLine {
  el: HTMLElement;
  text: HTMLElement;
  tall: HTMLInputElement;
}
export function finishLine(rooms: Rooms, l: RoomList, id: number): FinishLine {
  const text = h('div', {});
  const bad = badText(`rm-tall-bad-${id}`);
  const tall = heightInput(bad, (v) => rooms.setTall(l, id, v));
  const el = h('div', { class: 'fin', hidden: true }, text, h('label', {}, h('span', {}, '천장 높이'), tall), bad);
  // 칸을 눌러도 화면이 그 방으로 가지 않게
  el.addEventListener('click', (ev) => ev.stopPropagation());
  return { el, text, tall };
}

const LACK = { tall: '천장 높이', door: '문 높이', window: '창 높이' } as const;
export function renderFinishLine({ el, text, tall }: FinishLine, rooms: Rooms, l: RoomList, r: Room, u: RoomUnits, no: string, wait: boolean): void {
  el.hidden = !l.finish.on || r.state !== 'ok';
  if (el.hidden) return;
  tall.setAttribute('aria-label', `${no}번 방의 천장 높이`);
  show(tall, r.tall, shown(l.finish.tall));
  tall.parentElement!.classList.toggle('own', r.tall !== null || tall.hasAttribute('aria-invalid'));
  const q = wait ? null : rooms.quantity(l, r);
  if (!q) {
    text.replaceChildren(...(wait || rooms.stale(l) || l.job ? ['다시 재는 중입니다'] : [h('span', { class: 'why' }, '둘레에 객체가 너무 많아 문과 창을 찾지 못했습니다')]));
    return;
  }
  const w = r.walls!;
  const list = (k: WayKind): string => waysIn(w, k).map((x) => lengthTexts(x.w, u)[0]!).join(', ');
  const n = (k: WayKind): number => waysIn(w, k).length;
  const said = saidIn(w);
  const marked = markedIn(w);
  /** 모르는 자리나 정한 자리를 묻는 단추 */
  const ask = (cls: string, title: string, label: string, first: () => Way): HTMLElement => h('button', { type: 'button', class: `set ${cls}`, title, onclick: () => rooms.panel.ask(l, r.id, first()) }, label);
  const parts: (Node | string)[][] = [
    ['걸레받이', ' ', h('b', { translate: 'no' }, lengthTexts(q.skirt, u)[0]!)],
    q.wall === null ? [h('span', { class: 'lack' }, '벽면적을 내려면 넣을 높이'), ': ', q.lack.map((k) => uiText(LACK[k])).join(', ')] : ['벽면적', ' ', h('b', { translate: 'no' }, areaTexts(q.wall, u)[0]!)],
    ...(n('door') ? [[`문 ${n('door')}곳(${list('door')})을 뺌`]] : []),
    ...(n('open') ? [[`트인 데 ${n('open')}곳(${list('open')})을 뺌`]] : []),
    ...(n('window') ? [[`창 ${n('window')}곳(${list('window')})`]] : []),
    ...(n('unsure') ? [[ask('why', '문 · 창 · 트인 데 · 벽 가운데 하나로 정하기', `문인지 창인지 모를 ${n('unsure')}곳(${list('unsure')})은 빼지 않음`, () => waysIn(w, 'unsure')[0]!)]] : []),
    ...(w.loose.n ? [[`따로 선 안쪽 도형 ${w.loose.n}개(둘레 ${lengthTexts(w.loose.per, u)[0]!})는 넣지 않음`]] : []),
    ...(said.length ? [[ask('', '정한 것 고치기', `정한 값 ${said.length}곳(${said.map((x) => `${uiText(CHOICES[x.kind as Choice])} ${lengthTexts(x.w, u)[0]!}`).join(', ')})`, () => said[0]!)]] : []),
    ...(marked.length ? [[ask('', '정한 것 고치기', uiFill('창호표의 부호로 정한 {0}곳({1})', String(marked.length), marked.map((x) => `${x.mark!} ${lengthTexts(x.w, u)[0]!}`).join(', ')), () => marked[0]!)]] : []),
    ...(w.odd.length ? [[h('span', { class: 'why' }, '확실하지 않음: 둘레가 문짝이나 벽 속을 따라갔습니다')]] : []),
  ];
  // 다시 그려도 초점은 같은 단추에 남는다
  const at = [...text.querySelectorAll('button')].findIndex((q) => q === document.activeElement);
  text.replaceChildren(...parts.flatMap((p, i) => (i ? [' · ', ...p] : p)));
  if (at >= 0) (text.querySelectorAll('button')[at] ?? text.querySelector('button') ?? tall).focus({ preventScroll: true });
}

/** 합계 줄에 덧붙일 것 */
export function finishSum(rooms: Rooms, l: RoomList, u: RoomUnits): (Node | string)[] {
  if (!l.finish.on) return [];
  const t = finishTotal(rooms.rows(l));
  if (!t.n) return [];
  const odd = l.rooms.filter((r) => r.state === 'ok' && r.walls?.odd.length).length;
  const left = l.rooms.reduce((s, r) => s + (r.state === 'ok' && r.walls ? waysIn(r.walls, 'unsure').length : 0), 0);
  return [
    ' · ', '걸레받이', ' ', own(lengthTexts(t.skirt, u)[0]!),
    ...(t.walls ? [' · ', '벽면적', ' ', own(areaTexts(t.wall, u)[0]!), ...(t.walls < t.n ? [' ', `(높이를 넣은 방 ${t.walls}곳)`] : [])] : []),
    ...(left ? [' · ', h('span', { class: 'why' }, `문인지 창인지 몰라 빼지 않은 곳 ${left}곳`)] : []),
    ...(odd ? [' · ', h('span', { class: 'why' }, `확실하지 않은 방 ${odd}곳`)] : []),
  ];
}

/** 도면 위에 그릴 자리와 색과 굵기. 묻고 있는 자리는 굵다. 벽이라고 정한 자리는 그리지 않는다 */
export function finishMarks(l: RoomList, r: Room, dark: boolean, asked: Way | null): { pts: Pt[]; color: string; wide: number }[] {
  const color: Record<WayKind, string> = dark ? { door: '#b79bff', open: '#b79bff', window: '#4fd3ff', unsure: '#ff6b6b', wall: '#ff6b6b' } : { door: '#6a3fd0', open: '#6a3fd0', window: '#00779c', unsure: '#d01c1c', wall: '#d01c1c' };
  return l.finish.on && r.state === 'ok' && r.walls ? r.walls.ways.filter((w) => widthOf([w]) > 0 && (w.kind !== 'wall' || w === asked)).map((w) => ({ pts: [w.a, w.b], color: color[w.kind], wide: w === asked ? 7 : 3 })) : [];
}
