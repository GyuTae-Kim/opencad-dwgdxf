/**
 * 글로 적은 표제란의 칸 찍기(796차): 도면 한 장을 그림으로 보이고, 번호 · 이름 같은 칸마다 어느 글인지 고르거나 그림에서 누른다. 고른 자리는 자리표(titlemaps.ts)가 되어
 * 테두리가 같은 다른 도면에도 쓰인다. 그림을 누르지 않고 목록만으로도 모두 할 수 있다
 */
import type { MapCell, SheetView, TitleMap } from '../edit/batch/drawntitle';
import { screenLocale } from './datetext';
import { uiFill, uiText } from './i18n-text';
import { ROLES, ROLE_ORDER, type Role } from './sheetlist';
import { dialog, guardKeys, h } from './ui/dom';

const STYLE = `
.tp{display:flex;gap:12px;font-size:12.5px;min-height:0}
.tp p{margin:0;line-height:1.45;color:var(--text-dim)}
.tp-fields{flex:0 0 300px;display:flex;flex-direction:column;gap:8px;min-width:0}
.tp-field{display:flex;flex-direction:column;gap:3px;padding:5px 7px;border:1px solid var(--border-soft);border-radius:4px}
.tp-field:has(input:checked){border-color:var(--accent)}
.tp-head{display:flex;gap:7px;align-items:center}
.tp-head input{margin:0}
.tp-field label{flex:1;font-weight:600;cursor:pointer}
.tp-field select{width:100%;min-width:0;min-height:26px;color:var(--text)}
.tp-side{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.tp-zoom{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.tp-scroll{height:min(480px,52vh);overflow:auto;overscroll-behavior:contain;border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input)}
.tp-scroll svg{display:block;cursor:crosshair}
.tp-scroll text{fill:var(--text);font-family:inherit}
.tp-scroll path{stroke:var(--text-dim);fill:none;vector-effect:non-scaling-stroke;stroke-width:1}
.tp-scroll rect{fill:var(--accent);fill-opacity:.14;stroke:var(--accent);stroke-width:1.5;vector-effect:non-scaling-stroke}
.tp-scroll rect[data-on]{fill-opacity:.3;stroke-width:3}
@media (max-width:760px){.tp{flex-direction:column}.tp-fields{flex:none}.tp-scroll{height:40vh}}
@media (pointer:coarse){.tp-field select{min-height:44px;font-size:16px}.tp-field label{min-height:32px;display:flex;align-items:center}}
`;
const SVG = 'http://www.w3.org/2000/svg';
/** 그림의 좌표: 너비를 1000으로 */
const K = 1000;
const el = (tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]): SVGElement => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
};
/** 이름이 없는 칸을 찍었을 때의 열 이름 */
const NAMES: Record<Role, [string, string]> = { number: ['도면번호', 'DWG NO'], name: ['도면명', 'TITLE'], rev: ['개정', 'REV'], date: ['날짜', 'DATE'], scale: ['축척', 'SCALE'] };

interface Field {
  role?: Role;
  tag: string;
  /** 지금 읽은 자리 */
  now: SheetView['cells'][number] | undefined;
  /** 고른 글의 차례. auto = 지금 읽은 대로, none = 읽지 않음 */
  pick: number | 'auto' | 'none';
}
type Box = SheetView['words'][number]['box'];
const line = (s: string): string => s.replace(/\s+/g, ' ').trim();
const holds = (b: Box, x: number, y: number): boolean => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
const size = (b: Box): number => (b[2] - b[0]) * (b[3] - b[1]);

/** 고른 것들로 자리표를 짓는다. 바꾼 것이 없으면 null */
export function mapFrom(view: SheetView, fields: readonly Pick<Field, 'role' | 'tag' | 'now' | 'pick'>[]): TitleMap | null {
  const cells = fields.flatMap(({ role, tag, now, pick }): MapCell[] => {
    const own = { tag, ...(role ? { role } : {}) };
    if (pick === 'none') return now ? [{ ...own, box: now.box, lined: now.lined, off: true }] : [];
    const w = pick === 'auto' ? undefined : view.words[pick];
    return w ? [{ ...own, box: w.seat, lined: w.lined }] : [];
  });
  return cells.length ? { ratio: view.ratio, paper: view.paper, cells } : null;
}

/** name = 도면의 이름. done은 고른 자리표를 받는다 */
export function openTitlePick(view: SheetView, name: string, done: (m: TitleMap) => void): void {
  if (!document.getElementById('tp-style')) document.head.append(h('style', { id: 'tp-style' }, STYLE));
  const ko = screenLocale() === 'ko';
  const fields: Field[] = [
    ...ROLE_ORDER.map((role): Field => ((now) => ({ role, tag: now?.tag ?? NAMES[role][ko ? 0 : 1], now, pick: 'auto' }))(view.cells.find((c) => c.role === role))),
    ...view.cells.filter((c) => !c.role).map((now): Field => ({ tag: now.tag, now, pick: 'auto' })),
  ];
  let active = fields[0]!;
  // 표제란에 가까운 글이 앞에 오게: 읽은 칸들의 둘레, 없으면 오른쪽 아래
  const zone = view.cells.reduce<Box | null>((b, c) => (b ? [Math.min(b[0], c.box[0]), Math.min(b[1], c.box[1]), Math.max(b[2], c.box[2]), Math.max(b[3], c.box[3])] : c.box), null) ?? [0.6, 0, 1, view.ratio * 0.35];
  const away = ([x0, y0, x1, y1]: Box): number => Math.hypot(Math.max(0, zone[0] - x1, x0 - zone[2]), Math.max(0, zone[1] - y1, y0 - zone[3]));
  const order = view.words.map((w, i) => ({ i, d: away(w.box), w })).sort((a, b) => a.d - b.d || b.w.y - a.w.y || a.w.x - b.w.x);

  // --- 그림 -------------------------------------------------------------------
  const tenth = (v: number): number => Math.round(v * 10) / 10;
  const flip = (y: number): number => (view.ratio - y) * K;
  const marks = el('g', {});
  const path: string[] = [];
  for (let i = 0; i < view.lines.length; i += 4) path.push(`M${tenth(view.lines[i]! * K)} ${tenth(flip(view.lines[i + 1]!))}L${tenth(view.lines[i + 2]! * K)} ${tenth(flip(view.lines[i + 3]!))}`);
  const svg = el('svg', { viewBox: `0 0 ${K} ${view.ratio * K}`, 'aria-hidden': 'true' }, el('path', { d: path.join('') })) as SVGSVGElement;
  for (const w of view.words) {
    const [x, y, size] = [w.x * K, flip(w.y), w.h * K * 1.35];
    const lines = w.text.split('\n');
    const t = el('text', { 'font-size': tenth(size), 'text-anchor': ['start', 'middle', 'end'][w.anchor]!, transform: `translate(${tenth(x)} ${tenth(y)})${w.q ? ` rotate(${-90 * w.q})` : ''}`, translate: 'no' }, ...lines.map((s, i) => el('tspan', { x: 0, dy: i ? size * 1.2 : size * 0.35 }, s)));
    svg.append(t);
  }
  svg.append(marks);
  const scroll = h('div', { class: 'tp-scroll', tabindex: '0', role: 'group', 'aria-label': '도면 그림' });
  scroll.append(svg);
  let zoom = Math.min(6, Math.max(1, 0.9 / Math.max(zone[2] - zone[0], (zone[3] - zone[1]) / Math.max(view.ratio, 0.2), 0.15)));
  /** 그림의 이 자리(0 ~ 1)를 가운데에 */
  const show = (x: number, y: number): void => {
    svg.style.width = `${Math.round(zoom * 100)}%`;
    scroll.scrollLeft = x * scroll.scrollWidth - scroll.clientWidth / 2;
    scroll.scrollTop = y * scroll.scrollHeight - scroll.clientHeight / 2;
  };
  const scale = (k: number): void => {
    const [x, y] = [(scroll.scrollLeft + scroll.clientWidth / 2) / (scroll.scrollWidth || 1), (scroll.scrollTop + scroll.clientHeight / 2) / (scroll.scrollHeight || 1)];
    zoom = Math.min(40, Math.max(1, zoom * k));
    show(x, y);
  };
  svg.addEventListener('click', (ev) => {
    const r = svg.getBoundingClientRect();
    const [x, y] = [(ev.clientX - r.left) / (r.width || 1), view.ratio - ((ev.clientY - r.top) / (r.height || 1)) * view.ratio];
    // 누른 자리의 글, 아니면 그 자리를 두른 가장 작은 칸의 글
    const on = view.words.map((w, i) => ({ w, i })).filter(({ w }) => holds(w.box, x, y) || (w.lined && holds(w.seat, x, y)));
    const hit = on.sort((a, b) => +holds(b.w.box, x, y) - +holds(a.w.box, x, y) || size(a.w.seat) - size(b.w.seat) || b.w.h - a.w.h)[0];
    if (!hit) return;
    choose(active, hit.i);
    // 그림에서 이어 찍게 다음 칸으로
    const next = fields.slice(fields.indexOf(active) + 1).find((f) => f.pick === 'auto' && !f.now);
    if (next) turnTo(next);
  });

  // --- 칸들 -------------------------------------------------------------------
  const textOf = (b: Box): string => line(view.words.filter((w) => holds(b, w.x, w.y)).map((w) => w.text).join(' '));
  const labelOf = (f: Field): string => (f.role ? uiText(ROLES[f.role]) : f.tag);
  const controls = fields.map((f, i) => {
    const id = `tp-field-${i}`;
    const radio = h('input', { type: 'radio', name: 'tp-field', id }) as HTMLInputElement;
    radio.checked = f === active;
    radio.addEventListener('change', () => turnTo(f));
    const select = h('select', { 'aria-label': labelOf(f), translate: 'no' }) as HTMLSelectElement;
    select.append(h('option', { value: 'auto' }, f.now ? uiFill('지금 읽은 대로: {0}', textOf(f.now.box) || uiText('빈 칸')) : uiText('찾지 못함')), ...(f.now ? [h('option', { value: 'none' }, uiText('이 칸은 읽지 않음'))] : []));
    const fixed = select.options.length;
    for (const { w, i: k } of order) select.append(h('option', { value: String(k) }, line(w.text)));
    select.addEventListener('change', () => choose(f, select.selectedIndex < fixed ? (select.selectedIndex ? 'none' : 'auto') : order[select.selectedIndex - fixed]!.i));
    return { f, select, radio, el: h('div', { class: 'tp-field' }, h('div', { class: 'tp-head' }, radio, h('label', { for: id, translate: 'no' }, labelOf(f))), select) };
  });
  const now = h('p', { translate: 'no' });
  const save = h('button', { type: 'button', class: 'btn primary' }, '이 자리로 읽기') as HTMLButtonElement;
  function choose(f: Field, pick: Field['pick']): void {
    f.pick = pick;
    controls.find((x) => x.f === f)!.select.value = String(pick);
    turnTo(f);
  }
  /** 그림을 누르면 값이 들 칸 */
  function turnTo(f: Field): void {
    active = f;
    controls.find((x) => x.f === f)!.radio.checked = true;
    now.textContent = uiFill('찍을 칸: {0}', labelOf(f));
    paint();
  }
  function paint(): void {
    marks.replaceChildren(
      ...fields.flatMap((f) => {
        const b = f.pick === 'none' ? undefined : f.pick === 'auto' ? f.now?.box : view.words[f.pick]?.[view.words[f.pick]!.lined ? 'seat' : 'box'];
        return b ? [el('rect', { x: b[0] * K, y: flip(b[3]), width: (b[2] - b[0]) * K, height: (b[3] - b[1]) * K, ...(f === active ? { 'data-on': '' } : {}) })] : [];
      }),
    );
    save.disabled = !mapFrom(view, fields);
  }
  save.addEventListener('click', () => {
    const m = mapFrom(view, fields);
    if (!m) return;
    back.remove();
    done(m);
  });
  const zoomBy = (label: string, title: string, k: number): HTMLElement => h('button', { type: 'button', class: 'btn', 'aria-label': title, title, onclick: () => scale(k) }, label);
  const root = h(
    'div',
    { class: 'tp' },
    h('div', { class: 'tp-side' }, h('p', { translate: 'no' }, name), h('p', {}, '고칠 칸을 고르고, 그 값이 적힌 자리를 그림에서 누르거나 목록에서 고르십시오. 테두리가 같은 다른 도면도 그 자리에서 읽습니다.'), h('div', { class: 'tp-zoom' }, zoomBy('−', '축소', 1 / 1.5), zoomBy('+', '확대', 1.5), save, now), scroll),
    h('div', { class: 'tp-fields' }, ...controls.map((c) => c.el)),
  );
  guardKeys(root);
  const back = dialog('표제란의 칸 찍기', root, [{ label: '취소' }]);
  (back.querySelector('.dialog') as HTMLElement | null)?.style.setProperty('width', 'min(1080px, 100%)');
  turnTo(active);
  show((zone[0] + zone[2]) / 2, 1 - (zone[1] + zone[3]) / 2 / view.ratio);
  controls[0]!.radio.focus({ preventScroll: true });
}
