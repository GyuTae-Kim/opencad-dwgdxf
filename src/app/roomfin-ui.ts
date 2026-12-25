/**
 * 방 면적표 판의 「마감 물량」(787차): 천장 · 문 · 창의 높이를 넣는 칸과, 줄마다의 걸레받이 · 벽면적과 이 방만의 천장 높이 칸, 도면 위의 표시.
 * 셈은 roomfinish.ts, 문과 창을 찾는 규칙은 edit/hatch/doorways.ts에 있다. 처음에는 접혀 있고, 편 동안만 셈하고 표와 CSV에 넣는다.
 * 넣은 값은 입력 칸에, 잰 값은 글로만 보인다
 */
import { parseLength, unitAbbr } from '../core/units';
import type { WayKind } from '../edit/hatch/doorways';
import { uiText } from './i18n-text';
import type { Room, RoomList, Rooms } from './roomcmd';
import { type Finish, waysIn, widthOf } from './roomfinish';
import { type RoomUnits, areaTexts, finishTotal, lengthTexts } from './rooms';
import { h, parseDecimal } from './ui/dom';
import type { Pt } from './view';

export const FINISH_STYLE = `
.rm-fin{padding:6px 10px 8px;border-bottom:1px solid var(--border);font-size:11.5px;line-height:1.45}
.rm-fin p{margin:4px 0 0;color:var(--text-dim)}
.rm-fin p:empty,.rm-row .fin p:empty{display:none}
.rm-row .fin p{margin:0;width:100%}
.rm-fin .rm-bad,.rm-row .fin .rm-bad,.rm-row .fin .why{color:var(--danger)}
.rm-highs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.rm-highs label{display:flex;flex-direction:column;gap:2px;min-width:0}
.rm-highs label>span{overflow-wrap:anywhere}
.rm-highs input,.rm-row .fin input{box-sizing:border-box;width:100%;min-height:28px;padding:0 6px;border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input);color:var(--text);font:inherit;text-align:end;user-select:text;-webkit-user-select:text}
.rm-row .fin{grid-column:2 / -1;display:flex;flex-wrap:wrap;align-items:center;gap:2px 8px;padding:0 6px 4px;font-size:11.5px;line-height:1.4;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;cursor:auto}
.rm-row .fin>div{width:100%;min-width:0}
.rm-row .fin label{display:flex;align-items:center;gap:6px;margin-inline-start:auto;color:var(--text-dim)}
.rm-row .fin input{width:72px;font-weight:400}
.rm-row .fin input[aria-invalid=true],.rm-highs input[aria-invalid=true]{border-color:var(--danger)}
@media (pointer:coarse){.rm-highs input,.rm-row .fin input{min-height:36px}}
@media (max-width:599.98px){.rm-panel.rm-finishing:not(.rm-adding):not(.rm-setting){max-height:62%}}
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

/** 모든 방에 함께 쓰는 높이 칸들 */
export class FinishBox {
  readonly el: HTMLElement;
  private readonly bad = badText('rm-high-bad');
  private readonly fields: { key: 'tall' | 'door' | 'window'; el: HTMLInputElement; unit: HTMLElement }[];

  constructor(rooms: Rooms) {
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
      h('p', {}, '높이는 도면에 없어 넣은 값으로 셈합니다. 걸레받이는 둘레에서 문과 트인 데의 폭을 뺀 길이이고, 벽면적은 거기에 높이를 곱해 문과 창을 뺀 넓이입니다.'),
      h('p', {}, '도면에 뺀 문과 트인 데는 보라, 창은 하늘색, 문인지 창인지 몰라 빼지 않은 곳은 붉은 점선으로 보입니다.'),
    );
  }

  /** 편 뒤 첫 칸으로 간다 */
  begin(): void {
    this.fields[0]!.el.focus();
  }

  render(l: RoomList): void {
    this.el.hidden = !l.finish.on;
    const unit = unitAbbr(l.unit ?? l.st.units.insunits);
    for (const { key, el, unit: at } of this.fields) {
      at.textContent = unit && `(${unit})`;
      show(el, l.finish[key], '');
    }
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
  const q = wait ? null : rooms.quantity(l, r);
  if (!q) {
    text.replaceChildren(...(wait || rooms.stale(l) || l.job ? ['다시 재는 중입니다'] : [h('span', { class: 'why' }, '둘레에 객체가 너무 많아 문과 창을 찾지 못했습니다')]));
    return;
  }
  const w = r.walls!;
  const list = (k: WayKind): string => waysIn(w, k).map((x) => lengthTexts(x.w, u)[0]!).join(', ');
  const n = (k: WayKind): number => waysIn(w, k).length;
  const parts: (Node | string)[][] = [
    ['걸레받이', ' ', h('b', { translate: 'no' }, lengthTexts(q.skirt, u)[0]!)],
    q.wall === null ? [h('span', { class: 'lack' }, '벽면적을 내려면 넣을 높이'), ': ', q.lack.map((k) => uiText(LACK[k])).join(', ')] : ['벽면적', ' ', h('b', { translate: 'no' }, areaTexts(q.wall, u)[0]!)],
    ...(n('door') ? [[`문 ${n('door')}곳(${list('door')})을 뺌`]] : []),
    ...(n('open') ? [[`트인 데 ${n('open')}곳(${list('open')})을 뺌`]] : []),
    ...(n('window') ? [[`창 ${n('window')}곳(${list('window')})`]] : []),
    ...(n('unsure') ? [[h('span', { class: 'why' }, `문인지 창인지 모를 ${n('unsure')}곳(${list('unsure')})은 빼지 않음`)]] : []),
    ...(w.loose.n ? [[`따로 선 안쪽 도형 ${w.loose.n}개(둘레 ${lengthTexts(w.loose.per, u)[0]!})는 넣지 않음`]] : []),
  ];
  text.replaceChildren(...parts.flatMap((p, i) => (i ? [' · ', ...p] : p)));
}

/** 합계 줄에 덧붙일 것 */
export function finishSum(rooms: Rooms, l: RoomList, u: RoomUnits): (Node | string)[] {
  if (!l.finish.on) return [];
  const t = finishTotal(rooms.rows(l));
  if (!t.n) return [];
  const left = l.rooms.reduce((s, r) => s + (r.state === 'ok' && r.walls ? waysIn(r.walls, 'unsure').length : 0), 0);
  return [
    ' · ', '걸레받이', ' ', own(lengthTexts(t.skirt, u)[0]!),
    ...(t.walls ? [' · ', '벽면적', ' ', own(areaTexts(t.wall, u)[0]!), ...(t.walls < t.n ? [' ', `(높이를 넣은 방 ${t.walls}곳)`] : [])] : []),
    ...(left ? [' · ', h('span', { class: 'why' }, `문인지 창인지 몰라 빼지 않은 곳 ${left}곳`)] : []),
  ];
}

/** 도면 위에 그릴 자리와 색 */
export function finishMarks(l: RoomList, r: Room, dark: boolean): { pts: Pt[]; color: string }[] {
  const color: Record<WayKind, string> = dark ? { door: '#b79bff', open: '#b79bff', window: '#4fd3ff', unsure: '#ff6b6b' } : { door: '#6a3fd0', open: '#6a3fd0', window: '#00779c', unsure: '#d01c1c' };
  return l.finish.on && r.state === 'ok' && r.walls ? r.walls.ways.filter((w) => widthOf([w]) > 0).map((w) => ({ pts: [w.a, w.b], color: color[w.kind] })) : [];
}
