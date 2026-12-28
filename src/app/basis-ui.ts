/**
 * 면적 산출 근거의 창(AREABASIS — 798차): 방마다 네모와 세모로 나눈 그림과 산출식, 용도와 층, 자릿수를 보이고 도면 · 표 · CSV · PDF로 낸다. 목록과 도면에 넣기는 basis.ts에 있다.
 *  - 자리는 방 면적표의 방이거나, 명령을 부르기 전에 고른 닫힌 도형이다. 둘 다 없으면 닫힌 도형을 고르게 한다. 창에서 한 도면층의 닫힌 도형들로 바꿀 수 있다(821차)
 *  - 나눈 선은 그림에서 누르거나 Tab으로 고른다. 끌거나 화살표로 옮기고 Delete로 지운다. 「선 긋기」에서는 귀를 둘 누른다(귀도 Tab으로 고른다)
 */
import { type Ending, type Sheet, type Site, plainOf, told } from '../edit/basis/sums';
import { type Pt, type Shapes, partSize } from '../edit/basis/split';
import { dimText } from '../edit/basis/figure';
import { flattenPiece } from '../edit/geom/curve';
import { toCsv } from '../edit/extract';
import { writeXlsx } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import { BATCH_STYLE } from './batch-ui';
import { AreaBasis, type Item, shapeLayers } from './basis';
import { decimalText } from './datetext';
import { sheetWord } from './drawntext';
import { baseName, download } from './export';
import { uiFill, uiText } from './i18n-text';
import { MEMORY_TEXT, isMemoryFailure } from './openerror';
import { errText } from './filetext';
import { roomsOf } from './roomcmd';
import { dialog, guardKeys, h, holdDrag, toast } from './ui/dom';

const STYLE = `
.ab-cols{display:flex;gap:12px;min-height:0}
.ab-side{flex:1.5;min-width:0;display:flex;flex-direction:column;gap:6px}
.ab-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.ab-pic{height:min(430px,48vh);border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input);touch-action:pan-y pinch-zoom}
.ab-pic svg{display:block;width:100%;height:100%}
.ab-pic .room{fill:none;stroke:var(--text);stroke-width:2}
.ab-pic .part{fill:var(--accent);fill-opacity:.1;stroke:none}
.ab-pic .minus{fill:var(--danger);fill-opacity:.16}
.ab-pic .cut{stroke:var(--accent);stroke-width:1.5}
.ab-pic .cut.chord{stroke-dasharray:4 3}
.ab-pic .high{stroke:var(--text-dim);stroke-width:1;stroke-dasharray:3 3}
.ab-pic .hit{stroke:transparent;stroke-width:14;cursor:pointer;touch-action:none}
.ab-pic .hit[data-on]{stroke:var(--accent);stroke-opacity:.35}
.ab-pic :is(.hit,.dot):focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.ab-pic .dot{fill:var(--bg-input);stroke:var(--accent);stroke-width:2;cursor:pointer}
.ab-pic .dot[data-on]{fill:var(--accent)}
.ab-pic text{fill:var(--text);text-anchor:middle;dominant-baseline:central;pointer-events:none}
.ab-pic .tag{font-weight:700;fill:var(--accent)}
.ab [hidden]{display:none!important}
.ab-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.ab-bar label,.ab-row label{display:flex;gap:6px;align-items:center;min-width:0}
.ab-bar label span{white-space:nowrap}
.ab .ab-bar select{width:auto;max-width:210px}
.ab .ab-bar .ab-from{max-width:min(460px,100%)}
.ab-list{margin:0;padding:0;list-style:none;border:1px solid var(--border-soft);border-radius:4px;overflow:auto;max-height:min(300px,34vh);overscroll-behavior:contain}
.ab-list li{padding:4px 8px 6px;border-bottom:1px solid var(--border)}
.ab-list li[data-on]{background:var(--accent-soft)}
.ab-list .name{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;min-height:28px;padding:0;border:0;background:none;color:inherit;font:inherit;font-weight:600;text-align:start;cursor:pointer}
.ab-list .name span:last-child{font-variant-numeric:tabular-nums;white-space:nowrap}
.ab-row{display:flex;gap:6px 12px;flex-wrap:wrap;color:var(--text-dim);font-size:11.5px}
.ab .ab-row input{width:112px;min-height:26px;font-size:12px}
.ab-list p{margin:2px 0 0;color:var(--text-dim);font-size:11.5px;line-height:1.4;overflow-wrap:anywhere}
.ab-list .bad,.ab-notes .bad{color:var(--danger)}
.ab-site{border:1px solid var(--border-soft);border-radius:4px;padding:4px 8px}
.ab-site summary{cursor:pointer;min-height:24px}
.ab-site .ab-bar{padding:4px 0}
.ab .ab-site input[type=text]{width:120px}
.ab-site p{margin:2px 0 0;color:var(--text-dim);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.ab-scroll{overflow:auto;max-height:min(210px,26vh);border:1px solid var(--border-soft);border-radius:4px;overscroll-behavior:contain}
.ab-scroll table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
.ab-scroll :is(td,th){padding:3px 8px;border-bottom:1px solid var(--border);text-align:start;white-space:nowrap}
.ab-scroll td.n,.ab-scroll th.n{text-align:end}
.ab-scroll tr.sub{font-weight:600}
.ab-notes p{margin:0 0 2px;line-height:1.45;color:var(--text-dim);overflow-wrap:anywhere}
@media (max-width:760px){.ab-cols{flex-direction:column}.ab-side,.ab-main{flex:none}.ab-pic{height:38vh}.ab-list,.ab-scroll{max-height:none}}
@media (pointer:coarse){.ab-list .name{min-height:44px}.ab .ab-row input,.ab .ab-bar select{min-height:40px}.ab-pic .hit{stroke-width:26}}
`;
const SVG = 'http://www.w3.org/2000/svg';
const el = (tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]): SVGElement => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
};
const own = (text: string, cls = ''): HTMLElement => h('span', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);

/** AREABASIS: arg R은 고른 것과 상관없이 방 면적표의 방으로(방 면적표의 단추), T는 표를 넣는다(창의 단추), S는 대지의 둘레를 도면에서 고른다(822차), 「L 이름」은 그 도면층의 닫힌 도형들로(창의 고르기) */
export async function areaBasis(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const shown = document.querySelector<HTMLElement>('.dialog:has(.ab)');
  if (shown) return shown.focus({ preventScroll: true });
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  await app.edits.flush(st);
  const rooms = roomsOf(app);
  const l = rooms.list(st);
  const want = arg?.trim().toUpperCase().slice(0, 1) ?? '';
  const back = want === 'T' || want === 'S';
  const layer = want === 'L' ? arg!.trim().slice(1).trim() : back ? (lastLayer.get(st) ?? null) : null;
  let shapes = layer !== null || want === 'R' ? [] : back ? (lastShapes.get(st) ?? []) : [...st.selection];
  if (layer === null && !shapes.length && !l.rooms.length) await rooms.recall(l, ctx);
  if (layer === null && !shapes.length && !l.rooms.length) {
    ctx.print('방 면적표의 목록에 방이 없습니다. 근거를 낼 닫힌 도형을 고르거나, 그만두고 방 면적표에서 방 안을 누르십시오.');
    shapes = await ctx.getSelection('닫힌 도형 선택:');
    if (!shapes.length) return;
  }
  if (app.active !== st || ctx.signal?.aborted) return;
  let b = new AreaBasis(app, st, rooms, l, shapes, layer);
  await b.load();
  // 골라 둔 것이 닫힌 도형이 아니면 방 면적표의 방이다
  if (!b.items.length && shapes.length && l.rooms.length) {
    shapes = [];
    b = new AreaBasis(app, st, rooms, l, shapes);
    await b.load();
  }
  if (app.active !== st || ctx.signal?.aborted) return;
  if (!b.items.length) return ctx.print(b.picked ? '고른 것 가운데 닫힌 도형이 없습니다.' : '넓이를 잰 방이 없습니다.', 'err');
  lastShapes.set(st, shapes);
  lastLayer.set(st, layer);
  if (want === 'T') return b.insertTable(ctx);
  let wrong: string | null = null;
  if (want === 'S') {
    const list = await ctx.getSelection('대지의 둘레 선택(닫힌 도형이나 이어진 선):', { noPickfirst: true });
    if (app.active !== st) return;
    const got = list.length && !ctx.signal?.aborted ? b.landOf(list) : null;
    if (got && typeof got !== 'string') {
      b.setAll({ site: { ...b.set.site, ...got } });
      // 대지의 둘레가 근거를 낼 도형에 들어 있었으면 뺀다
      await b.load();
    }
    wrong = typeof got === 'string' ? uiFill('대지의 넓이를 받지 못했습니다: {0}.', got) : got ? '' : null;
  }
  for (const [id, css] of [['bt-style', BATCH_STYLE], ['ab-style', STYLE]] as const) if (!document.getElementById(id)) document.head.append(h('style', { id }, css));
  open(b, wrong);
}
/** 창을 닫고 표를 넣는 동안에도 같은 도형들이다 */
const lastShapes = new WeakMap<object, string[]>();
const lastLayer = new WeakMap<object, string | null>();

/** 열린 창의 글을 새 화면 언어로. 듣개는 앱에 하나만 단다 */
let relang: (() => void) | null = null;

/** wrong = 방금 대지의 둘레를 골랐으면 받지 못한 까닭(빈 글이면 받았다) */
function open(b: AreaBasis, wrong: string | null = null): void {
  const { app, st } = b;
  let at = b.items[0]!.key;
  /** 고른 선(split.cuts의 차례) */
  let line: number | null = null;
  /** 선 긋기: 첫 귀 */
  let drawing: { first: Pt | null } | null = null;
  let busy = false;
  let halt = false;
  const now = (): Item => b.items.find((x) => x.key === at) ?? b.items[0]!;
  const button = (label: string, run: () => void, primary = false): HTMLButtonElement => h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`, onclick: run }, label) as HTMLButtonElement;
  const select = (label: string, options: [string, string, boolean?][], change: (v: string) => void): HTMLSelectElement => {
    const s = h('select', { 'aria-label': label }, ...options.map(([v, t, keep]) => h('option', { value: v, ...(keep ? { translate: 'no' } : {}) }, t))) as HTMLSelectElement;
    s.addEventListener('change', () => change(s.value));
    return s;
  };
  const field = (label: string, control: HTMLElement): HTMLElement => h('label', {}, h('span', {}, label), control);
  const status = h('div', { class: 'bt-status', role: 'status' });
  const alert = h('div', { class: 'bt-alert', role: 'alert' });
  const say = (t: string): void => void status.replaceChildren(own(t));

  // --- 그림 -------------------------------------------------------------------
  const svg = el('svg', { role: 'group', 'aria-label': uiText('나눈 그림') }) as SVGSVGElement;
  const pic = h('div', { class: 'ab-pic' });
  pic.append(svg);
  /** 화면의 자리와 도면의 자리를 오가는 셈 */
  let view = { k: 1, x: 0, y: 0 };
  const S = (p: Pt): Pt => ({ x: (p.x - view.x) * view.k, y: (view.y - p.y) * view.k });
  const W = (p: Pt): Pt => ({ x: p.x / view.k + view.x, y: view.y - p.y / view.k });
  const cutText = (x: Item, i: number): string => {
    const c = x.split.cuts[i]!;
    return uiFill('나눈 선 {0}, 길이 {1}', String(i + 1), decimalText(Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y) * b.k, b.set.digits.len));
  };
  const ends = (p: Pt, q: Pt): Record<string, number> => ({ x1: p.x, y1: p.y, x2: q.x, y2: q.y });
  const paintPic = (): void => {
    const x = now();
    const rings = x.loops.map((loop) => loop.flatMap((p) => flattenPiece(p, Math.sqrt(x.area) / 3000)));
    const [x0, y0, x1, y1] = rings.flat().reduce((m, p) => [Math.min(m[0]!, p.x), Math.min(m[1]!, p.y), Math.max(m[2]!, p.x), Math.max(m[3]!, p.y)], [Infinity, Infinity, -Infinity, -Infinity]) as [number, number, number, number];
    const [w, tall] = [pic.clientWidth || 600, pic.clientHeight || 400];
    const k = 0.92 * Math.min(w / (x1 - x0), tall / (y1 - y0));
    view = { k, x: (x0 + x1) / 2 - w / 2 / k, y: (y0 + y1) / 2 + tall / 2 / k };
    svg.setAttribute('viewBox', `0 0 ${w} ${tall}`);
    const path = (pts: readonly Pt[]): string => pts.map((p, i) => ((q) => `${i ? 'L' : 'M'}${q.x.toFixed(2)} ${q.y.toFixed(2)}`)(S(p))).join('') + 'Z';
    const f = b.figure(x, 13 / k);
    const words = f.dims.map((d) => ({ ...dimText(d), text: d.text, h: d.h, tag: false })).concat(f.notes.map((n) => ({ p: n.p, rot: n.rot, text: n.text, h: n.h, tag: n.tag })));
    const focus = (document.activeElement as SVGElement | null)?.dataset?.focus;
    svg.replaceChildren(
      ...x.split.parts.flatMap((p) => ('pts' in p ? [el('path', { d: path(p.pts), class: p.sign < 0 ? 'part minus' : 'part' })] : [el('path', { d: path(arcPoints(p)), class: p.sign < 0 ? 'part minus' : 'part' })])),
      el('path', { d: rings.map(path).join(''), class: 'room' }),
      ...f.lines.map((c) => el('line', { ...ends(S(c.a), S(c.b)), class: `cut ${x.split.cuts[c.of]!.kind}` })),
      ...f.dims.flatMap((d) => (d.bare ? [el('line', { ...ends(S(d.a), S(d.b)), class: 'high' })] : [])),
      ...words.map((t) => ((q) => el('text', { x: q.x.toFixed(2), y: q.y.toFixed(2), 'font-size': (t.h * k).toFixed(2), transform: `rotate(${((-t.rot * 180) / Math.PI).toFixed(2)} ${q.x.toFixed(2)} ${q.y.toFixed(2)})`, ...(t.tag ? { class: 'tag' } : {}) }, t.text))(S(t.p))),
      ...(drawing ? corners(x).map((p, i) => dot(p, i)) : f.lines.flatMap((c) => (x.split.cuts[c.of]!.kind === 'chord' ? [] : [hit(x, c.of)]))),
    );
    if (focus) svg.querySelector<SVGElement>(`[data-focus="${focus}"]`)?.focus({ preventScroll: true });
  };
  /** 바깥 고리의 귀들과, 조각의 귀 가운데 벽에 놓인 것 */
  const corners = (x: Item): Pt[] => x.split.rings.find((r) => r.sign > 0)?.pts ?? [];
  const press = (e: SVGElement, run: () => void): SVGElement => {
    e.addEventListener('click', run);
    e.addEventListener('keydown', (ev) => {
      const { key } = ev as KeyboardEvent;
      if (key !== 'Enter' && key !== ' ') return;
      ev.preventDefault();
      run();
    });
    return e;
  };
  const dot = (p: Pt, i: number): SVGElement => {
    const q = S(p);
    const on = !!drawing?.first && drawing.first === p;
    return press(el('circle', { cx: q.x, cy: q.y, r: 7, class: 'dot', tabindex: 0, role: 'button', 'aria-label': uiFill('귀 {0}', String(i + 1)), 'data-focus': `p${i}`, ...(on ? { 'data-on': '' } : {}) }), () => spot(p));
  };
  /** 선 긋기에서 고른 점 하나 */
  const spot = (p: Pt): void => {
    if (!drawing) return;
    if (!drawing.first) {
      drawing.first = p;
      say(uiText('선의 다른 끝을 누르십시오. 벽이나 귀에 맞춰집니다.'));
      return paintPic();
    }
    const from = drawing.first;
    drawing = null;
    if (Math.hypot(p.x - from.x, p.y - from.y) > 4 / view.k) edit(() => b.addCut(now(), from, p));
    else paint();
  };
  /** 누른 자리를 가까운 귀에, 아니면 첫 점과 가로세로로 맞춘다 */
  const snapped = (p: Pt): Pt => {
    const near = corners(now()).map((q) => ({ q, d: Math.hypot(q.x - p.x, q.y - p.y) * view.k })).sort((m, n) => m.d - n.d)[0];
    if (near && near.d < 14) return near.q;
    const f = drawing?.first;
    if (!f) return p;
    return Math.abs(p.x - f.x) * view.k < 12 ? { x: f.x, y: p.y } : Math.abs(p.y - f.y) * view.k < 12 ? { x: p.x, y: f.y } : p;
  };
  const place = (ev: MouseEvent): Pt => ((r) => W({ x: ((ev.clientX - r.left) / (r.width || 1)) * (pic.clientWidth || 600), y: ((ev.clientY - r.top) / (r.height || 1)) * (pic.clientHeight || 400) }))(svg.getBoundingClientRect());
  svg.addEventListener('click', (ev) => {
    if (drawing && !(ev.target as Element).classList.contains('dot')) spot(snapped(place(ev)));
  });
  /** 나눈 선: 누르면 고르고, 끌면 나란히 옮긴다 */
  const hit = (x: Item, i: number): SVGElement => {
    const c = x.split.cuts[i]!;
    const e = el('line', { ...ends(S(c.a), S(c.b)), class: 'hit', tabindex: 0, role: 'button', 'aria-label': cutText(x, i), 'aria-pressed': String(line === i), 'data-focus': `c${i}`, ...(line === i ? { 'data-on': '' } : {}) });
    const choose = (): void => {
      line = i;
      paint();
    };
    press(e, choose);
    const slide = (p: Pt): Pt => {
      // 가까운 귀를 지나게
      const [dx, dy] = [c.b.x - c.a.x, c.b.y - c.a.y];
      const l = Math.hypot(dx, dy);
      const off = (q: Pt): number => ((q.x - c.a.x) * -dy + (q.y - c.a.y) * dx) / l;
      const near = corners(x).map((q) => ({ q, d: Math.abs(off(q) - off(p)) * view.k })).sort((m, n) => m.d - n.d)[0];
      return near && near.d < 9 && Math.abs(off(near.q)) * view.k > 1 ? near.q : p;
    };
    e.addEventListener('pointerdown', (ev) => {
      if (ev.button || busy) return;
      const from = { x: ev.clientX, y: ev.clientY };
      let to: Pt | null = null;
      holdDrag(e as unknown as HTMLElement, ev, (m) => {
        if (!to && Math.hypot(m.clientX - from.x, m.clientY - from.y) < 6) return;
        to = slide(place(m));
        const [dx, dy] = [c.b.x - c.a.x, c.b.y - c.a.y];
        const t = ((to.x - c.a.x) * -dy + (to.y - c.a.y) * dx) / (dx * dx + dy * dy);
        const [p, q] = [c.a, c.b].map((v) => S({ x: v.x - dy * t, y: v.y + dx * t }));
        for (const [k, v] of Object.entries(ends(p!, q!))) e.setAttribute(k, String(v));
      }, (up) => {
        if (up && to) edit(() => b.moveCut(x, i, to!));
        else if (to) paintPic();
      });
    });
    e.addEventListener('keydown', (ev) => {
      const { key, shiftKey } = ev;
      if (key === 'Delete' || key === 'Backspace') {
        ev.preventDefault();
        line = i;
        drop();
        return;
      }
      const [dx, dy] = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, [number, number]>)[key] ?? [0, 0];
      if (!dx && !dy) return;
      ev.preventDefault();
      // 0.1 m씩, Shift와 함께면 끝자리씩. 단위를 모르면 방 크기의 100분의 1
      const step = shiftKey ? 10 ** -b.set.digits.len / b.k : b.unit === 'm' ? 0.1 / b.k : Math.sqrt(x.area) / 100;
      const m = { x: (c.a.x + c.b.x) / 2 + dx * step, y: (c.a.y + c.b.y) / 2 + dy * step };
      // 선을 따라가는 화살표는 옮기지 않는다
      if (Math.abs((m.x - c.a.x) * (c.b.y - c.a.y) - (m.y - c.a.y) * (c.b.x - c.a.x)) < 1e-6 * step * Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y)) return;
      edit(() => b.moveCut(x, i, m), true);
    });
    return e;
  };

  // --- 나누기 ------------------------------------------------------------------
  /** 고친 뒤 다시 그린다. follow면 옮긴 선을 고른 채로 둔다: 사람이 그은 선은 cuts의 앞에 차례대로 있다 */
  function edit(run: () => void, follow = false): void {
    if (busy) return;
    run();
    const n = now().split.cuts.filter((c) => c.kind === 'own').length;
    line = follow && n ? n - 1 : null;
    alert.textContent = '';
    paint();
    if (line !== null) svg.querySelector<SVGElement>(`[data-focus="c${line}"]`)?.focus({ preventScroll: true });
    const x = now();
    say(uiFill('{0}번을 조각 {1}개로 나눴습니다.', String(x.no), String(x.split.parts.length)));
  }
  const drop = (): void => {
    const i = line;
    if (i === null) return;
    edit(() => b.dropCut(now(), i));
    svg.querySelector<SVGElement>('.hit')?.focus({ preventScroll: true });
  };
  const way = h('select', { 'aria-label': '나누는 방향' }) as HTMLSelectElement;
  way.addEventListener('change', () => {
    const v = way.value;
    edit(() => b.change(now(), { plan: { ...now().plan, way: v === 'h' || v === 'v' ? v : 'auto', angle: v.startsWith('w') ? Number(v.slice(1)) : null } }));
  });
  /** 벽들의 방향(0 ~ 90도)이 둘 넘게 있으면 어느 벽에 나란히 나눌지도 고른다 */
  const angles = (x: Item): number[] => {
    const out: { a: number; l: number }[] = [];
    const pts = corners(x);
    const q = Math.PI / 2;
    pts.forEach((p, i) => {
      const r = pts[(i + 1) % pts.length]!;
      const [l, a] = [Math.hypot(r.x - p.x, r.y - p.y), ((Math.atan2(r.y - p.y, r.x - p.x) % q) + q) % q];
      const had = out.find((o) => ((d) => Math.min(d, q - d))(Math.abs(o.a - a)) < 0.002);
      if (had) had.l += l;
      else out.push({ a: q - a < 1e-6 ? 0 : a, l });
    });
    return out.length < 2 ? [] : out.sort((m, n) => n.l - m.l).slice(0, 8).map((o) => o.a);
  };
  const dropLine = button('고른 선 지우기', drop);
  const addLine = button('선 긋기', () => {
    if (busy) return;
    drawing = drawing ? null : { first: null };
    line = null;
    if (drawing) say(uiText('선의 한 끝을 누르십시오. 동그라미는 방의 귀입니다.'));
    else status.replaceChildren();
    paint();
  });
  const reset = button('처음 나누기로', () => edit(() => b.change(now(), { plan: { way: 'auto', angle: null, cuts: [], bans: [] } })));

  // --- 목록 -------------------------------------------------------------------
  const list = h('ul', { class: 'ab-list', 'aria-label': '근거를 낼 방' });
  const lines = new Map<string, { li: HTMLElement; name: HTMLButtonElement; area: HTMLElement; more: HTMLElement; inputs: [HTMLInputElement, HTMLInputElement] }>();
  const offers = (['ab-uses', 'ab-floors'] as const).map((id) => h('datalist', { id }));
  const buildList = (): void => {
    lines.clear();
    list.replaceChildren(
      ...b.items.map((x) => {
        const area = own('');
        const name = h('button', { type: 'button', class: 'name', onclick: () => ((at = x.key), (line = null), (drawing = null), paint()) }, own(`${x.no}. ${x.name || uiText('이름 없음')}`), area) as HTMLButtonElement;
        const inputs = (['use', 'floor'] as const).map((k, i) => {
          const e = h('input', { type: 'text', list: offers[i]!.id, translate: 'no', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', maxlength: '40', 'aria-label': uiFill(i ? '{0}번의 층' : '{0}번의 용도', String(x.no)), placeholder: uiText(i ? '1층' : '전용') }) as HTMLInputElement;
          e.value = x[k];
          e.addEventListener('change', () => {
            const item = b.items.find((o) => o.key === x.key);
            if (item) b.change(item, { [k]: e.value.trim() });
            paint();
          });
          return e;
        }) as [HTMLInputElement, HTMLInputElement];
        const more = h('div', {});
        const li = h('li', {}, name, h('div', { class: 'ab-row', hidden: !!x.bad }, h('label', {}, h('span', {}, '용도'), inputs[0]), h('label', {}, h('span', {}, '층'), inputs[1])), more);
        lines.set(x.key, { li, name, area, more, inputs });
        return li;
      }),
    );
  };
  const PUT = { none: '', same: '도면에 넣은 그림과 같음', moved: '도면이 달라짐: 다시 그려야 합니다', set: '나누기나 자릿수가 도면에 넣은 그림과 다름' };
  const areaText = (n: bigint): string => `${told(n, b.set.digits.area)}${b.unit && ` ${b.unit}²`}`;
  const paintList = (): void => {
    for (const x of b.items) {
      const q = lines.get(x.key);
      if (!q) continue;
      const on = x.key === now().key;
      q.li.toggleAttribute('data-on', on);
      q.name.setAttribute('aria-pressed', String(on));
      q.area.textContent = x.bad ? '' : areaText(x.entry.basis.sum);
      const { sum, real } = x.entry.basis;
      q.more.replaceChildren(
        ...(x.bad ? [h('p', { class: 'bad', translate: 'no' }, x.bad)] : []),
        ...(sum === real ? [] : [h('p', { translate: 'no' }, uiFill('잰 넓이 {0} (차이 {1})', areaText(real), `${sum > real ? '+' : ''}${told(sum - real, b.set.digits.area)}`))]),
        ...x.entry.notes.map((n) => h('p', { translate: 'no' }, n)),
        ...(x.put === 'none' ? [] : [h('p', x.put === 'same' ? {} : { class: 'bad' }, PUT[x.put])]),
      );
    }
    const vals = (k: 'use' | 'floor', more: string[]): string[] => [...new Set([...b.items.map((x) => x[k]).filter(Boolean), ...more.map(uiText)])];
    offers[0]!.replaceChildren(...vals('use', ['전용', '공용', '서비스']).map((v) => h('option', { value: v })));
    offers[1]!.replaceChildren(...vals('floor', ['1층', '2층', '지하 1층']).map((v) => h('option', { value: v })));
  };
  const scroll = h('div', { class: 'ab-scroll', tabindex: '0', role: 'group', 'aria-label': '산출식' });
  const paintTable = (): void => {
    const s: Sheet = b.sheet(uiText, [now()]);
    const n = s.columns.length;
    const cell = (tag: 'td' | 'th', t: string, i: number): HTMLElement => h(tag, i === n - 2 || (n > 5 && (i === 2 || i === 3 || i === 5)) ? { class: 'n' } : {}, t);
    const cut = <T,>(l: readonly T[]): T[] => l.slice(0, n - 1);
    scroll.replaceChildren(h('table', { translate: 'no' }, h('thead', {}, h('tr', {}, ...cut(s.columns).map((t, i) => cell('th', t, i)))), h('tbody', {}, ...s.rows.flatMap((r, i) => (s.kinds[i] === 'part' || s.kinds[i] === 'sub' ? [h('tr', { class: s.kinds[i]! }, ...cut(r).map((t, k) => cell('td', t, k)))] : [])))));
  };

  // --- 고르기 ------------------------------------------------------------------
  const { digits } = b.set;
  const places = (n: number): string => (n ? `0.${'0'.repeat(n - 1)}1` : '1');
  const ending: [string, string][] = [['round', '반올림'], ['floor', '버림']];
  const method = select('셈하는 법', [['parts', '네모와 세모'], ['trap', '네모와 세모와 사다리꼴'], ['tri', '세모만'], ['xy', '좌표']], (v) => all({ method: v as Shapes | 'xy' }));
  const len = select('길이의 끝자리', [1, 2, 3].map((n): [string, string, boolean] => [String(n), places(n), true]), (v) => all({ digits: { len: Number(v) } }));
  const cutLen = select('길이의 나머지', ending, (v) => all({ digits: { cutLen: v as Ending } }));
  const area = select('넓이의 끝자리', [1, 2, 3, 4].map((n): [string, string, boolean] => [String(n), places(n), true]), (v) => all({ digits: { area: Number(v) } }));
  const cutArea = select('넓이의 나머지', ending, (v) => all({ digits: { cutArea: v as Ending } }));
  [method.value, len.value, cutLen.value, area.value, cutArea.value] = [b.set.method, String(digits.len), digits.cutLen, String(digits.area), digits.cutArea];
  const all = (to: Parameters<AreaBasis['setAll']>[0]): void => {
    const n = b.items.length;
    b.setAll(to);
    [line, drawing] = [null, null];
    // 넓이의 자릿수가 달라지면 겹친 것으로 보는 도형도 달라질 수 있다
    if (n !== b.items.length || to.digits?.area) buildList();
    paint();
  };
  const layers = h('datalist', { id: 'ab-layers' }, ...[...st.doc.layers.values()].slice(0, 500).map((x) => h('option', { value: x.name })));
  const layer = h('input', { type: 'text', list: 'ab-layers', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': '그림을 넣을 도면층', value: b.set.layer }) as HTMLInputElement;
  layer.addEventListener('change', () => b.setAll({ layer: layer.value.trim() }));
  const apart = h('input', { type: 'checkbox' }) as HTMLInputElement;
  apart.checked = b.set.apart;
  apart.addEventListener('change', () => all({ apart: apart.checked }));

  // --- 낼 것과 대지(821차) ------------------------------------------------------
  /** 근거를 낼 것: 방 면적표의 방 · 고른 도형 · 한 도면층의 닫힌 도형들 */
  const from = ((): HTMLSelectElement | null => {
    const layersOf = shapeLayers(st);
    const rooms = b.l.rooms.length;
    const now = b.layer !== null ? `L${b.layer}` : b.picked ? 'S' : 'R';
    const options: [string, string, boolean][] = [
      ...(rooms ? [['R', uiFill('방 면적표의 방 {0}곳', String(rooms)), true] as [string, string, boolean]] : []),
      ...(now === 'S' ? [['S', uiFill('고른 도형 {0}개', String(b.shapes.length)), true] as [string, string, boolean]] : []),
      ...layersOf.map(({ name, n }): [string, string, boolean] => [`L${name}`, uiFill('도면층 {0}의 닫힌 도형 {1}개', name, String(n)), true]),
      ...(b.layer !== null && !layersOf.some((x) => x.name === b.layer) ? [[now, b.layer, true] as [string, string, boolean]] : []),
    ];
    if (options.length < 2) return null;
    const s = select('근거를 낼 것', options, (v) => {
      if (busy) return;
      back.remove();
      void app.run('AREABASIS', v.startsWith('L') ? `L ${v.slice(1)}` : v);
    });
    s.value = now;
    s.className = 'ab-from';
    return s;
  })();
  const land = h('input', { type: 'text', inputmode: 'decimal', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': '대지의 넓이(m²)', value: b.set.site.area }) as HTMLInputElement;
  const site = (to: Partial<Site>): void => {
    b.setAll({ site: { ...b.set.site, ...to } });
    paint();
  };
  land.addEventListener('change', () => {
    const v = land.value.trim().normalize('NFKC').replace(/,(?=\d{3}(?:\D|$))/g, '');
    if (!v || plainOf(v)) return void ((alert.textContent = ''), (land.value = v), (b.landBad = ''), site({ area: v, of: [] }));
    land.value = b.set.site.area;
    alert.textContent = '대지의 넓이는 0보다 큰 수로, 소수 넷째 자리까지 넣으십시오. 앞의 값으로 두었습니다.';
  });
  const foot = select('건축 면적으로 볼 층', [], (v) => site({ foot: v === '-' ? null : v.slice(1) }));
  const gross = h('div', { class: 'ab-bar', role: 'group', 'aria-label': '연면적에 넣을 층' });
  const rates = h('div', {});
  const outline = button('도면에서 고르기', () => {
    if (busy) return;
    back.remove();
    void app.run('AREABASIS', 'S');
  });
  const siteBox = h('details', { class: 'ab-site', ...(b.set.site.area || wrong !== null ? { open: true } : {}), hidden: b.unit !== 'm' }, h('summary', {}, '대지에 견준 비율'), h('div', { class: 'ab-bar' }, field('대지의 넓이(m²)', land), outline, field('건축 면적으로 볼 층', foot)), gross, rates);
  const paintSite = (): void => {
    const floors = [...new Set(b.good.map((x) => x.floor))];
    const name = (f: string): string => f || uiText(floors.length > 1 ? '층을 적지 않음' : '모두');
    const { area, foot: at, out } = b.set.site;
    foot.replaceChildren(h('option', { value: '-' }, '고르지 않음'), ...floors.map((f) => h('option', { value: `=${f}`, translate: 'no' }, name(f))));
    foot.value = at !== null && floors.includes(at) ? `=${at}` : '-';
    for (const c of [land, foot, outline]) c.disabled = busy;
    // 둘레에서 받은 넓이는 자릿수를 바꾸면 따라 바뀐다
    if (b.set.site.of?.length) land.value = area;
    gross.hidden = floors.length < 2;
    const focus = [...gross.querySelectorAll('input')].indexOf(document.activeElement as HTMLInputElement);
    gross.replaceChildren(h('span', {}, '연면적에 넣을 층'), ...floors.map((f) => {
      const c = h('input', { type: 'checkbox' }) as HTMLInputElement;
      [c.checked, c.disabled] = [!out.includes(f), busy];
      c.addEventListener('change', () => site({ out: c.checked ? b.set.site.out.filter((x) => x !== f) : [...b.set.site.out, f] }));
      return h('label', {}, c, own(name(f)));
    }));
    if (focus >= 0) gross.querySelectorAll('input')[focus]?.focus({ preventScroll: true });
    const s = b.sheet(uiText);
    const n = s.columns.length;
    rates.replaceChildren(...(b.set.site.of?.length ? [h('p', { translate: 'no' }, uiText('도면의 둘레에서 받은 넓이입니다. 둘레를 고치면 따라 바뀌고, 수를 넣으면 넣은 수로 셈합니다.'))] : []), ...(area ? s.rows.filter((r, i) => s.kinds[i] === 'sum' && r[n - 2]!.endsWith('%')).map((r) => h('p', { translate: 'no' }, `${r[1]}: ${r[n - 3] || r[n - 4]} = ${r[n - 2]}`)) : [h('p', {}, '넣으면 건축 면적과 연면적을 대지의 넓이로 나눈 값을 표에 적습니다. 법의 한도와 견주지는 않습니다.')]));
  };

  // --- 하기 -------------------------------------------------------------------
  const work = async (run: () => Promise<string>): Promise<void> => {
    if (busy) return;
    [busy, halt] = [true, false];
    alert.textContent = '';
    paint();
    try {
      const said = await run();
      if (root.isConnected) say(said);
      else app.cmd.print(said, 'res');
    } catch (e) {
      status.replaceChildren();
      alert.textContent = isMemoryFailure(e) ? MEMORY_TEXT : `하지 못했습니다: ${errText(e)}`;
    } finally {
      busy = false;
      paint();
      void checkLate();
    }
  };
  const drew = ({ n, held, hidden }: Awaited<ReturnType<AreaBasis['draw']>>): string =>
    [uiFill('방 {0}곳의 그림을 도면에 넣었습니다. 한 번에 되돌릴 수 있습니다.', String(n)), ...(held ? [uiFill('잠긴 도면층의 그림이 있는 {0}곳은 그대로 두었습니다.', String(held))] : []), ...(hidden ? [uiText('고른 도면층이 꺼져 있거나 동결되어 보이지 않습니다.')] : [])].join(' ');
  /** 넣기 전에 도면이 바뀌었는지 다시 잰다 */
  const again = async (): Promise<void> => {
    await b.load();
    buildList();
  };
  const put = button('도면에 그리기', () => void work(async () => (await again(), drew(await b.draw(b.items, true)))), true);
  const redraw = button('달라진 방만 다시 그리기', () => void work(async () => (await again(), drew(await b.draw(b.items.filter((x) => x.put === 'moved' || x.put === 'set'), true)))));
  const wipe = button('그린 것 지우기', () => void work(async () => (b.erase() ? uiText('도면에 넣은 그림을 지웠습니다. 표는 그대로입니다.') : uiText('지울 그림이 없습니다.'))));
  const table = button('표 넣기', () => {
    if (busy) return;
    back.remove();
    void app.run('AREABASIS', 'T');
  });
  const stem = (): string => baseName(st.saveName);
  const csv = button('CSV 저장', () => {
    download(new Blob([toCsv(b.csv())], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_면적산출근거.csv', stem()));
    say(uiText('CSV 파일을 내려받았습니다.'));
  });
  const xlsx = button('엑셀로 저장', () =>
    void work(async () => {
      const cells = b.cells();
      const data = await writeXlsx(cells, cells[0]!.map((_, i, l) => (i === l.length - 1 ? 40 : i === 1 || String(l[i]) === uiText('산출식') ? 30 : 14)), uiText('면적 산출 근거'));
      download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiFill('{0}_면적산출근거.xlsx', stem()));
      return uiText('엑셀 파일을 내려받았습니다. 넓이와 합계의 식이 살아 있습니다.');
    }));
  const pdf = button('PDF로 저장', () =>
    void work(async () => {
      say(uiText('PDF를 만드는 중…'));
      const { basisPdf } = await import('./basispdf');
      const word = await sheetWord(app, (w) => (b.sheet(w), ['면적 산출 근거', '합계'].forEach(w)));
      const made = await basisPdf(b, stem(), word, { onDone: (n, of) => ((bar.value = n / of), undefined), live: () => !halt });
      if (!made) return uiText('PDF 만들기를 멈췄습니다.');
      download(made.blob, uiFill('{0}_면적산출근거.pdf', stem()));
      return uiFill('PDF {0}쪽을 저장했습니다.', String(made.pages));
    }));
  const stop = button('멈추기', () => {
    halt = true;
    stop.disabled = true;
  });
  const bar = h('progress', { max: '1', value: '0', 'aria-label': '진행', hidden: true }) as HTMLProgressElement;
  const notes = h('div', { class: 'ab-notes' });
  let late: Awaited<ReturnType<AreaBasis['late']>> | null = null;
  const checkLate = async (): Promise<void> => {
    late = await b.late();
    if (root.isConnected) paintNotes();
  };
  const paintNotes = (): void => {
    const changed = b.items.filter((x) => x.put === 'moved' || x.put === 'set');
    redraw.hidden = app.viewOnly || !(changed.length || late?.table || late?.lost);
    wipe.hidden = app.viewOnly || (b.items.every((x) => x.put === 'none') && !late?.lost);
    notes.replaceChildren(
      ...[
        ...(changed.length ? [uiFill('도면에 넣은 그림과 달라진 방: {0}번', changed.map((x) => x.no).join(', '))] : []),
        ...(late?.lost ? [uiFill('목록에 없는 방의 그림 {0}개가 도면에 남아 있습니다. 다시 그리면 지웁니다.', String(late.lost))] : []),
        ...(late?.table ? [uiText('도면에 넣은 표가 지금과 다릅니다. 다시 그리면 함께 맞춥니다.')] : []),
      ].map((t) => h('p', { class: 'bad', translate: 'no' }, t)),
      ...b.notes().map((t) => h('p', { translate: 'no' }, t)),
    );
  };

  const paint = (): void => {
    const x = now();
    at = x.key;
    const xy = b.set.method === 'xy' || !x.split.ok || !!x.bad;
    const turns = angles(x);
    const deg = (a: number): string => `${decimalText((a * 180) / Math.PI, 2)}°`;
    way.replaceChildren(h('option', { value: 'auto' }, '조각이 적게'), h('option', { value: 'h' }, '가로로 먼저'), h('option', { value: 'v' }, '세로로 먼저'), ...turns.map((a) => h('option', { value: `w${a}`, translate: 'no' }, uiFill('{0} 벽에 나란히', deg(a)))));
    way.value = x.plan.angle === null ? x.plan.way : (turns.map((a) => `w${a}`).find((v) => Math.abs(Number(v.slice(1)) - x.plan.angle!) < 0.002) ?? 'auto');
    for (const c of [way, addLine]) c.disabled = busy || xy;
    dropLine.disabled = busy || xy || line === null;
    reset.disabled = busy || (x.plan.way === 'auto' && x.plan.angle === null && !x.plan.cuts.length && !x.plan.bans.length);
    addLine.setAttribute('aria-pressed', String(!!drawing));
    for (const c of [method, len, cutLen, area, cutArea, layer, apart, redraw, wipe, ...(from ? [from] : [])]) c.disabled = busy;
    for (const c of [put, table, csv, xlsx, pdf]) c.disabled = busy || !b.good.length;
    for (const c of [put, table]) c.hidden = app.viewOnly;
    [stop.hidden, bar.hidden] = [!busy, !busy];
    if (!busy) [stop.disabled, bar.value] = [false, 0];
    paintPic();
    paintList();
    paintTable();
    paintNotes();
    paintSite();
    total.replaceChildren(h('span', {}, '합계'), ' ', h('b', { translate: 'no' }, areaText(b.good.reduce((s, i) => s + i.entry.basis.sum, 0n))));
  };
  const total = h('div', { class: 'ab-total' });

  const root = h(
    'div',
    { class: 'bt ab' },
    ...(from ? [h('div', { class: 'ab-bar' }, field('근거를 낼 것', from))] : []),
    h('div', { class: 'ab-bar' }, field('셈하는 법', method), field('길이', len), cutLen, field('넓이', area), cutArea),
    h(
      'div',
      { class: 'ab-cols' },
      h('div', { class: 'ab-side' }, h('div', { class: 'ab-bar' }, field('나누는 방향', way), addLine, dropLine, reset), pic, h('span', { class: 'bt-hint' }, '나눈 선을 누르면 고르고, 끌거나 화살표로 옮기고, Delete로 지웁니다.')),
      h('div', { class: 'ab-main' }, list, total, scroll),
    ),
    ...offers,
    layers,
    siteBox,
    notes,
    h('div', { class: 'bt-foot' }, h('div', { class: 'ab-bar', hidden: app.viewOnly }, field('그림을 넣을 도면층', layer), h('label', {}, apart, h('span', {}, '번호 · 치수 · 선 · 높이를 저마다의 도면층에'))), bar, status, alert, h('div', { class: 'bt-bar' }, put, redraw, table, csv, xlsx, pdf, wipe, stop)),
  );
  guardKeys(root);
  // 선을 긋는 중의 Esc는 긋기만 그만둔다
  root.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || !drawing) return;
    ev.preventDefault();
    ev.stopPropagation();
    drawing = null;
    status.replaceChildren();
    paint();
    addLine.focus({ preventScroll: true });
  });
  if (!relang) document.getElementById('app')?.addEventListener('languagechange', () => relang?.());
  relang = () => {
    if (!root.isConnected) return;
    // 비고의 글까지 새 언어로(목록을 새로 지어 살필 것도 다시 적는다)
    b.setAll({});
    buildList();
    paint();
  };
  buildList();
  const back = dialog('면적 산출 근거', root, [{ label: '닫기' }]);
  (back.querySelector('.dialog') as HTMLElement | null)?.style.setProperty('width', 'min(1180px, 100%)');
  paint();
  if (wrong === null) lines.get(at)?.name.focus({ preventScroll: true });
  else {
    outline.focus({ preventScroll: true });
    outline.scrollIntoView?.({ block: 'nearest' });
    if (wrong) alert.textContent = wrong;
    else say(uiFill('대지의 넓이를 도면의 둘레에서 받았습니다: {0} m²', b.set.site.area));
  }
  void checkLate();
  if (app.viewOnly) toast('보기 모드에서는 CSV와 엑셀과 PDF로만 냅니다.');
}

/** 활꼴과 원의 둘레 */
function arcPoints(p: Extract<Item['split']['parts'][number], { c: Pt }>): Pt[] {
  const [, sw] = partSize(p);
  const a0 = p.kind === 'seg' ? p.a0 : 0;
  return Array.from({ length: 49 }, (_, i) => ({ x: p.c.x + p.r * Math.cos(a0 + (sw * i) / 48), y: p.c.y + p.r * Math.sin(a0 + (sw * i) / 48) }));
}
