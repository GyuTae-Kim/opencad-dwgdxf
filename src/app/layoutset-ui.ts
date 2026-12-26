/**
 * 배치 한꺼번에 만들기 창(LAYOUTSET — 801차): 모형에서 고른 자리들을, 도면의 배치 하나를 틀로 삼아 장마다 앉힌다. 틀의 글의 꼴(표제란 · 제목 · 축척)과 끌 도면층을 보이고 고치며, 만들기 전에 그림으로
 * 본다. 셈과 차례는 layoutset.ts, 고르기는 layoutset-pick.ts, 기억한 틀은 layoutframes.ts. 고른 것은 이 탭에만 있다
 */
import { MODEL_SPACE, tableKey } from '../core/model';
import type { TextEntity } from '../core/model';
import { placeKey } from '../edit/batch/job';
import { SHEET_SCALES } from '../edit/batch/sheetpaper';
import { scaleText } from '../edit/batch/titletags';
import { listLayerStates } from '../edit/layerstate/store';
import { fillWords, inEnglish, laterNumber } from '../edit/layoutset/frame';
import type { RegionNote } from '../edit/layoutset/make';
import { axisRegion, headRoom } from '../edit/plandim/axes';
import { type Corners, factorFor, repeated, shapeOf, turnOf } from '../edit/layoutset/regions';
import type { App, CommandContext } from './app';
import { BATCH_STYLE } from './batch-ui';
import { screenLocale } from './datetext';
import type { DocState } from './docstate';
import { errText } from './filetext';
import { uiFill, uiText } from './i18n-text';
import { bringFrame, dropFrame, keepFrame, keptFrames } from './layoutframes';
import { LayoutPlan, type PlanRow, type SheetPlan, titleIn } from './layoutset';
import { axesIn, namedRegions, pickRegions, selectedRegions } from './layoutset-pick';
import { MEMORY_TEXT, isMemoryFailure } from './openerror';
import { NOT_KEPT } from './prefstore';
import { drawLines, el } from './smallpicture';
import { keptMaps } from './titlemaps';
import { dialog, form, guardKeys, h } from './ui/dom';
import { canvasUiFont } from './view';

const STYLE = `
.ls-cols{display:flex;gap:12px;min-height:0}
.ls-side{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.ls-list{flex:1.25;min-width:0;display:flex;flex-direction:column;gap:6px}
.ls-pic{position:relative;height:min(330px,38vh);border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input);overflow:hidden}
.ls-pic canvas,.ls-pic svg{position:absolute;inset:0;width:100%;height:100%}
.ls-pic polygon{fill:var(--accent);fill-opacity:.07;stroke:var(--text-dim);stroke-width:1;stroke-dasharray:4 3}
.ls-pic polygon[data-on]{fill-opacity:.18;stroke:var(--accent);stroke-width:2;stroke-dasharray:none}
.ls-pic text{fill:var(--text);font-weight:700;text-anchor:middle;dominant-baseline:central;paint-order:stroke;stroke:var(--bg-input);stroke-width:3px}
.ls .ls-list .bt-list{max-height:min(330px,38vh);min-height:120px}
.ls-row{padding:6px 8px;border-bottom:1px solid var(--border)}
.ls-line{display:flex;flex-wrap:wrap;gap:4px 6px;align-items:flex-end}
.ls-line>label.ls-no{display:flex;gap:6px;align-items:center;min-height:28px;min-width:44px;cursor:pointer;font-variant-numeric:tabular-nums}
.bt .ls-line .bt-cell{flex:1 1 92px}
.bt .ls-line .ls-wide{flex:2 1 140px}
.bt .ls-line select,.bt .ls-fields select,.bt .ls-fields input[type=text],.bt .ls-line input[type=text]{margin-top:2px;color:var(--text);font-size:12.5px}
.ls-line .bt-more{min-width:48px;min-height:28px}
.ls-line .bt-more[data-move]{min-width:30px}
.ls-row p{margin:3px 0 0 26px;color:var(--text-dim);font-size:11.5px;line-height:1.45}
.ls-row p.bad,.ls-sheets .bad{color:var(--danger)}
.ls-row p button{margin-inline-start:6px}
.ls-fields{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:flex-end}
.bt .ls-fields .bt-cell{flex:0 1 190px}
.ls-texts{max-height:min(280px,34vh);overflow-y:auto;overscroll-behavior:contain;margin-top:4px}
.ls-texts label{display:flex;gap:8px;align-items:center;padding:3px 0;border-top:1px solid var(--border)}
.ls-texts label>span{flex:1 1 45%;min-width:0;white-space:pre-line;overflow-wrap:anywhere}
.ls-texts label>span small{display:block;color:var(--text-dim);font-size:11px}
.bt .ls-texts input[type=text]{flex:1 1 55%}
.ls-sheets{max-height:min(260px,32vh);overflow:auto;overscroll-behavior:contain;border:1px solid var(--border-soft);border-radius:4px}
.ls-table{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px}
.ls-table th{position:sticky;top:0;z-index:2;background:var(--bg-panel);text-align:start;font-weight:600}
.ls-table th,.ls-table td{padding:3px 6px;border-bottom:1px solid var(--border);vertical-align:top}
.ls-table td:first-child{white-space:nowrap}
.ls-table small{display:block;font-size:11px;overflow-wrap:anywhere}
.ls-paper{height:min(380px,44vh)}
.ls summary{cursor:pointer;min-height:26px;font-weight:600}
@media (max-width:760px){.ls-cols{flex-direction:column}.ls-side,.ls-list{flex:none}.ls .ls-list .bt-list{max-height:none}.ls-texts label{flex-direction:column;align-items:stretch}.bt .ls-fields .bt-cell{flex:1 1 45%}.ls-table th,.ls-table td{padding:3px}}
@media (pointer:coarse){.ls-line>label.ls-no{min-height:44px}.ls-line .bt-more{min-height:44px}.bt.ls input[type=text],.bt.ls select{min-height:44px;font-size:16px}.ls summary{min-height:44px;display:list-item;align-content:center}}
`;

const plans = new WeakMap<DocState, LayoutPlan>();
function planOf(st: DocState): LayoutPlan {
  let p = plans.get(st);
  if (!p) plans.set(st, (p = new LayoutPlan(st, keptMaps)));
  return p;
}
let relang: (() => void) | null = null;

/** arg P: 모형에서 네모를 그려 더하고 창을 연다(창의 단추가 부른다) */
export async function openLayoutSet(app: App, ctx?: CommandContext, arg?: string): Promise<void> {
  const open = document.querySelector<HTMLElement>('.dialog:has(.ls)');
  if (open) return open.focus({ preventScroll: true });
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return app.cmd.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  for (const [id, css] of [['bt-style', BATCH_STYLE], ['ls-style', STYLE]] as const) if (!document.getElementById(id)) document.head.append(h('style', { id }, css));
  await app.edits.flush(st);
  await app.ensureScene(st, MODEL_SPACE);
  const plan = planOf(st);
  const n = ctx && arg?.trim().toUpperCase() === 'P' ? await pickRegions(app, ctx, plan) : 0;
  // 그리는 사이 도면을 닫거나 바꿨다
  if (app.active !== st || document.querySelector('.dialog .ls')) return;
  build(app, plan, n ? uiFill('자리 {0}개를 더했습니다.', String(n)) : '');
}

function build(app: App, plan: LayoutPlan, first: string): void {
  const { st } = plan;
  const { doc } = st;
  let busy = false;
  const ko = screenLocale() === 'ko';
  /** 화면에 보일 꼴: 영어로 적어도 같은 말이다 */
  const shownPattern = (p: string): string => (ko ? p : inEnglish(p));
  const button = (label: string, run: () => void, primary = false): HTMLButtonElement => h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`, onclick: run }, label) as HTMLButtonElement;
  const small = (label: string, name: string, run: () => void): HTMLButtonElement => h('button', { type: 'button', class: 'bt-more', 'aria-label': name, title: name, onclick: run }, label) as HTMLButtonElement;
  const status = h('div', { class: 'bt-status', role: 'status' }, first);
  const alert = h('div', { class: 'bt-alert', role: 'alert' });
  const cell = (label: string, control: HTMLElement, wide = false): HTMLElement => h('label', { class: `bt-cell${wide ? ' ls-wide' : ''}` }, h('span', {}, label), control);
  const input = (value: string, change: (v: string) => void): HTMLInputElement => {
    const i = h('input', { type: 'text', value, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) as HTMLInputElement;
    i.addEventListener('change', () => change(i.value));
    return i;
  };
  const check = (label: string, on: boolean, change: (v: boolean) => void): { el: HTMLElement; box: HTMLInputElement } => {
    const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
    box.checked = on;
    box.addEventListener('change', () => change(box.checked));
    return { el: h('label', { class: 'bt-check' }, box, h('span', {}, label)), box };
  };
  const failed = (e: unknown): void => {
    status.textContent = '';
    alert.textContent = isMemoryFailure(e) ? MEMORY_TEXT : `하지 못했습니다: ${errText(e)}`;
  };

  // --- 자리의 그림 ---------------------------------------------------------------
  const model = st.scenes.get(MODEL_SPACE);
  const [canvas, svg] = [h('canvas', { 'aria-hidden': 'true' }) as HTMLCanvasElement, el('svg', { 'aria-hidden': 'true' })];
  const pic = h('div', { class: 'ls-pic' }, canvas);
  pic.append(svg);
  const fresh = (c: HTMLCanvasElement, box: HTMLElement): { g: CanvasRenderingContext2D | null; w: number; h: number; dense: number } => {
    const [w, tall] = [box.clientWidth || 480, box.clientHeight || 300];
    const dense = Math.min(window.devicePixelRatio || 1, 3);
    [c.width, c.height] = [Math.round(w * dense), Math.round(tall * dense)];
    return { g: c.getContext('2d'), w, h: tall, dense };
  };
  const paintModel = (): void => {
    const own = model?.bounds;
    const b = { x0: own?.minX ?? Infinity, y0: own?.minY ?? Infinity, x1: own?.maxX ?? -Infinity, y1: own?.maxY ?? -Infinity };
    for (const r of plan.rows) for (const p of r.corners) [b.x0, b.y0, b.x1, b.y1] = [Math.min(b.x0, p.x), Math.min(b.y0, p.y), Math.max(b.x1, p.x), Math.max(b.y1, p.y)];
    const [w, tall] = [b.x1 - b.x0, b.y1 - b.y0];
    if (!(w > 0) || !(tall > 0)) return svg.replaceChildren();
    const { g, w: pw, h: ph, dense } = fresh(canvas, pic);
    const k = 0.94 * Math.min(pw / w, ph / tall);
    const [ox, oy] = [(pw - w * k) / 2 - b.x0 * k, (ph + tall * k) / 2 + b.y0 * k];
    if (g && model) {
      g.strokeStyle = getComputedStyle(pic).color;
      g.globalAlpha = 0.55;
      g.lineWidth = Math.max(0.6, dense * 0.7);
      drawLines(g, model.source, [k * dense, 0, 0, -k * dense, ox * dense, oy * dense]);
    }
    svg.setAttribute('viewBox', `0 0 ${pw} ${ph}`);
    svg.replaceChildren(
      ...plan.rows.flatMap((r, i) => {
        const at = r.corners.map((p) => [p.x * k + ox, oy - p.y * k] as const);
        const s = shapeOf(r.corners);
        return [
          el('polygon', { points: at.map((p) => p.map((v) => Math.round(v * 10) / 10).join(',')).join(' '), ...(r.on ? { 'data-on': '' } : {}) }),
          el('text', { x: Math.round((at[0]![0] + at[2]![0]) / 2), y: Math.round((at[0]![1] + at[2]![1]) / 2), 'font-size': Math.round(Math.max(11, Math.min(30, 0.25 * Math.min(s.w, s.h) * k))) }, String(i + 1)),
        ];
      }),
    );
  };

  // --- 자리의 목록 ---------------------------------------------------------------
  const list = h('ul', { class: 'bt-list', 'aria-label': '배치에 앉힐 자리' });
  const states = listLayerStates(doc).map((s) => s.key);
  const noteLines = (r: PlanRow, n: RegionNote | undefined): HTMLElement[] => {
    if (!n) return [];
    const p = (text: string, bad = false, ...more: HTMLElement[]): HTMLElement => h('p', bad ? { class: 'bad' } : {}, h('span', { translate: 'no' }, text), ...more);
    const kept = r.on && !n.fits;
    return [
      ...(kept
        ? [
            p(uiFill('{0}에는 들어가지 않습니다.', scaleText(r.denom)), !r.over, small(uiFill('{0}로 바꾸기', scaleText(n.best)), uiFill('자리 {0}의 축척을 {1}로 바꾸기', String(plan.rows.indexOf(r) + 1), scaleText(n.best)), () => {
              r.denom = n.best;
              r.over = false;
              paint();
            }), ...(r.over ? [] : [small(uiText('넘치는 대로 만들기'), uiFill('넘치는 대로 만들기: 자리 {0}', String(plan.rows.indexOf(r) + 1)), () => {
              r.over = true;
              paint();
            })])),
          ]
        : []),
      ...(n.seen.length ? [p(uiFill('이미 배치에 있는 자리: {0}', n.seen.join(', ')))] : []),
      ...n.dims.map((d) => p(d.scale === 1 ? uiFill('치수 {0}개의 글자가 용지에서 {1} mm입니다.', String(d.n), String(d.mm)) : uiFill('치수 {0}개의 전체 축척(DIMSCALE {1})이 이 축척과 다릅니다. 글자가 용지에서 {2} mm입니다.', String(d.n), String(+d.scale.toPrecision(6)), String(d.mm)), true)),
      ...(n.anno && plan.annotate ? [p(uiFill('주석 객체 {0}개에 이 축척의 표현을 더합니다.', String(n.anno)))] : n.anno ? [p(uiFill('주석 객체 {0}개에 이 축척의 표현이 없습니다. 「주석 축척 추가」(OBJECTSCALE)로 더하지 않으면 다른 크기로 보이거나 보이지 않습니다.', String(n.anno)), true)] : []),
      ...(n.unlisted && r.on ? [p(uiText('도면의 축척 목록에 없는 축척이라 목록에 더합니다.'))] : []),
      ...(n.layers.missing.length ? [p(uiFill('도면에 없는 도면층: {0}', n.layers.missing.join(', ')), true)] : []),
      ...(n.layers.dark.length ? [p(uiFill('상태에서는 켜졌지만 모형에서 꺼 두어 배치에도 보이지 않는 도면층: {0}', n.layers.dark.join(', ')))] : []),
      ...(n.layers.frozen.length ? [p(uiFill('뷰포트에서 끄는 도면층 {0}개', String(n.layers.frozen.length)))] : []),
    ];
  };
  /** 줄은 한 번만 짓고 값만 다시 적는다: 칸을 고치고 Tab으로 옮기는 사이 다음 칸이 사라지지 않게 */
  interface Line {
    li: HTMLElement;
    show(i: number, n: RegionNote | undefined): void;
  }
  const lines = new Map<number, Line>();
  const rowOf = (r: PlanRow): Line => {
    const nth = (): string => String(plan.rows.indexOf(r) + 1);
    const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
    box.addEventListener('change', () => {
      r.on = box.checked;
      paint();
    });
    const scale = h('select', {}) as HTMLSelectElement;
    scale.addEventListener('change', () => {
      [r.denom, r.over] = [Number(scale.value), false];
      paint();
    });
    const state = h('select', {}, h('option', { value: '' }, '틀과 같게'), ...states.map((s) => h('option', { value: s, translate: 'no' }, s))) as HTMLSelectElement;
    state.addEventListener('change', () => {
      r.state = state.value;
      paint();
    });
    const off = input(r.off, (v) => {
      r.off = v;
      paint();
    });
    off.placeholder = 'A-FURN*, X|*';
    const name = input(r.name, (v) => {
      r.name = v;
      paint();
    });
    const no = h('span', { translate: 'no' });
    const move = (by: number): void => {
      plan.move(r.id, by);
      paint();
      const [a, b] = by < 0 ? [up, down] : [down, up];
      (a.disabled ? b : a).focus({ preventScroll: true });
    };
    const [up, down] = [small('↑', '', () => move(-1)), small('↓', '', () => move(1))];
    [up.dataset.move, down.dataset.move] = ['-1', '1'];
    const more = small(uiText('되풀이…'), '', () => void again(r));
    const out = small(uiText('빼기'), '', () => {
      plan.remove(r.id);
      paint();
      (list.querySelector<HTMLElement>('li input') ?? draw).focus({ preventScroll: true });
    });
    const notes = h('div', {});
    const li = h('li', { class: 'ls-row' }, h('div', { class: 'ls-line' }, h('label', { class: 'ls-no' }, box, no), cell('이름', name, true), cell('축척', scale), ...(states.length ? [cell('도면층 상태', state)] : []), cell('더 끌 도면층', off), up, down, more, out), notes);
    return {
      li,
      show: (i, n) => {
        no.textContent = nth();
        box.setAttribute('aria-label', uiFill('자리 {0}', nth()));
        for (const [b, t] of [[up, '자리 {0} 앞으로'], [down, '자리 {0} 뒤로'], [more, '같은 크기로 되풀이: 자리 {0}'], [out, '자리 {0} 빼기']] as const) b.title = uiFill(t, nth());
        for (const b of [up, down, more, out]) b.setAttribute('aria-label', b.title);
        [box.checked, name.value, off.value, state.value] = [r.on, r.name, r.off, r.state];
        const scales = [...new Set([...SHEET_SCALES, 0.5, 0.2, 0.1, r.denom])].sort((a, b) => a - b);
        if (scale.options.length !== scales.length || ![...scale.options].some((o) => o.value === String(r.denom))) scale.replaceChildren(...scales.map((d) => h('option', { value: String(d), translate: 'no' }, scaleText(d))));
        scale.value = String(r.denom);
        [up.disabled, down.disabled] = [i === 0, i === plan.rows.length - 1];
        notes.replaceChildren(...noteLines(r, n));
      },
    };
  };
  /** 같은 크기로 되풀이: 층 평면이 옆으로 늘어선 것 */
  async function again(r: PlanRow): Promise<void> {
    const s = shapeOf(r.corners);
    const num = (v: unknown): number => Number(String(v).replace(/,/g, ''));
    const v = await form(
      '같은 크기로 되풀이',
      [
        { key: 'cols', label: '가로로 몇 개', type: 'text', value: '2' },
        { key: 'rows', label: '아래로 몇 줄', type: 'text', value: '1' },
        { key: 'dx', label: '가로로 떨어진 거리', type: 'text', value: String(+s.w.toPrecision(10)) },
        { key: 'dy', label: '세로로 떨어진 거리', type: 'text', value: String(+s.h.toPrecision(10)) },
      ],
      { ok: '더하기', note: '수는 처음 자리까지 센 것이고, 거리는 한 구석에서 다음 자리의 같은 구석까지입니다. 이름에 숫자가 있으면 하나씩 올립니다.', validate: (x) => ([num(x.cols), num(x.rows)].every((n) => Number.isInteger(n) && n > 0) && num(x.cols) * num(x.rows) > 1 && [num(x.dx), num(x.dy)].every(Number.isFinite) ? null : '수를 확인하십시오. 두 자리 넘게 되어야 합니다.') },
    );
    if (!v || !root.isConnected) return;
    const spots = repeated(r.corners, num(v.cols), num(v.rows), num(v.dx), num(v.dy)).slice(1);
    const made = plan.add(spots.map((corners, i) => ({ corners, name: /\d/.test(r.name) ? laterNumber(r.name, i + 1) : `${r.name} ${i + 2}` })));
    for (const m of made) Object.assign(m, { denom: r.denom, off: r.off, state: r.state });
    paint();
    status.textContent = uiFill('자리 {0}개를 더했습니다.', String(made.length));
  }
  const put = (found: { corners: Corners; name: string }[], none: string): void => {
    const near = (a: Corners, b: Corners): boolean => a.every((p, i) => Math.hypot(p.x - b[i]!.x, p.y - b[i]!.y) < 1e-6 * (shapeOf(a).w + 1));
    const more = found.filter((f) => !plan.rows.some((r) => near(r.corners, f.corners)));
    plan.add(more.map((f, i) => ({ ...f, name: f.name || uiFill('도면 {0}', String(plan.rows.length + i + 1)) })));
    paint();
    status.textContent = more.length ? uiFill('자리 {0}개를 더했습니다.', String(more.length)) : uiText(found.length ? '이미 넣은 자리입니다.' : none);
  };
  const draw = button('모형에서 네모 그리기…', () => {
    if (busy) return;
    back.remove();
    void app.run('LAYOUTSET', 'P');
  });
  const byViews = button('이름 있는 뷰 넣기', () => put(namedRegions(st), '모형을 바로 위에서 본 이름 있는 뷰가 없습니다.'));
  const byPicked = button('고른 객체의 둘레 넣기', () => put(selectedRegions(st), '모형에서 닫힌 네모나 블록을 먼저 고르십시오.'));
  const byAxes = button('축선으로 넣기…', () => void fromAxes());
  /** 축 이름 두 짝으로: 층 평면이 여럿이면 그 이름이 있는 평면마다 자리 하나다 */
  async function fromAxes(): Promise<void> {
    if (busy) return;
    const plans = axesIn(app, st);
    if (!plans.length) return void (status.textContent = uiText('이름표가 달린 축선을 가로와 세로로 둘씩 찾지 못했습니다.'));
    const names = (of: 'x' | 'y'): { value: string; label: string }[] => [...new Set([...plans].sort((a, b) => b.plan[of].length - a.plan[of].length).flatMap(({ plan: q }) => q[of].map((a) => a.axis.name)))].map((n) => ({ value: n, label: n }));
    const [xs, ys] = [names('x'), names('y')];
    const { plan: one } = plans[0]!;
    // 이름표까지 들게: 끝자리를 올린다
    const room = headRoom(one);
    const nice = room > 0 ? ((p) => Math.ceil(room / p) * p)(10 ** Math.floor(Math.log10(room))) : 0;
    const v = await form(
      '축선으로 자리 고르기',
      [
        ...(plans.length > 1 ? [{ key: 'at', label: '어느 평면', type: 'select' as const, value: 'all', options: [{ value: 'all', label: uiFill('그 이름이 있는 평면 모두({0}곳)', String(plans.length)) }, ...plans.map((q, i) => ({ value: String(i), label: `${i + 1}. ${q.title || uiText('이름 없는 평면')}` }))] }] : []),
        { key: 'x1', label: '가로 첫 축', type: 'select', value: one.x[0]!.axis.name, options: xs },
        { key: 'x2', label: '가로 끝 축', type: 'select', value: one.x.at(-1)!.axis.name, options: xs },
        { key: 'y1', label: '세로 첫 축', type: 'select', value: one.y[0]!.axis.name, options: ys },
        { key: 'y2', label: '세로 끝 축', type: 'select', value: one.y.at(-1)!.axis.name, options: ys },
        { key: 'margin', label: '축 밖으로 넣을 여유', type: 'text', value: String(+nice.toPrecision(6)) },
      ],
      { ok: '자리 넣기', note: '여유는 모형의 길이이고, 처음 값은 축의 이름표까지 드는 길이입니다.', validate: (x) => (x.x1 === x.x2 || x.y1 === x.y2 ? '서로 다른 두 축을 고르십시오.' : Number.isFinite(margin(x.margin)) ? null : '여유에 수를 넣으십시오.') },
    );
    if (!v || !root.isConnected) return;
    const own = v.at === undefined || v.at === 'all' ? plans : [plans[Number(v.at)]!];
    const at = [v.x1, v.x2, v.y1, v.y2].map(String) as [string, string, string, string];
    put(own.flatMap(({ plan: q }) => ((corners) => (corners ? [{ corners, name: titleIn(st, corners) }] : []))(axisRegion(q, at, margin(v.margin)))), '그 축들이 모두 있는 평면이 없습니다.');
  }
  const margin = (v: unknown): number => Number(String(v).replace(/,/g, '').trim() || 0);

  // --- 틀 -----------------------------------------------------------------------
  const from = h('select', {}) as HTMLSelectElement;
  from.addEventListener('change', () => {
    plan.from = from.value;
    plan.per = 0;
    void seen();
  });
  const per = h('select', {}) as HTMLSelectElement;
  per.addEventListener('change', () => {
    plan.per = Number(per.value);
    paint();
  });
  const kept = h('select', {}) as HTMLSelectElement;
  const bring = button('이 도면에 넣기', () =>
    void working(async () => {
      const one = keptFrames().find((f) => f.name === kept.value);
      const name = one && (await bringFrame(app, plan, one));
      if (!name) return uiText('기억한 틀을 읽지 못했습니다.');
      await seen();
      return uiFill('틀을 이 도면에 배치로 넣었습니다: {0}. 명령 취소로 되돌립니다.', name);
    }));
  const forget = button('기억한 틀 지우기', () => {
    dropFrame(kept.value);
    paintKept();
    status.textContent = '기억한 틀을 지웠습니다.';
  });
  const keepName = input('', () => {});
  keepName.addEventListener('input', () => paintBar());
  const remember = button('이 틀 기억하기', () =>
    void working(async () => {
      const name = keepName.value.trim() || plan.from;
      const ok = await keepFrame(app, plan, name);
      keepName.value = '';
      paintKept();
      if (!ok) alert.textContent = NOT_KEPT;
      return uiFill('「{0}」 틀을 기억했습니다. 다른 도면에서도 쓸 수 있습니다.', name);
    }));
  const paintKept = (): void => {
    const all = keptFrames();
    const was = kept.value;
    kept.replaceChildren(...(all.length ? all.map((f) => h('option', { value: f.name, translate: 'no' }, f.name)) : [h('option', { value: '' }, '없음')]));
    if (all.some((f) => f.name === was)) kept.value = was;
    paintBar();
  };
  const texts = h('div', { class: 'ls-texts' });
  const about = h('p', { class: 'bt-hint', translate: 'no' });
  /** 글의 꼴을 보인 틀 */
  let told: ReturnType<LayoutPlan['frame']> | undefined;
  const paintFrame = (): void => {
    const names = plan.layouts();
    const f = plan.frame();
    from.replaceChildren(...(names.length ? names.map((n) => h('option', { value: n, translate: 'no' }, n)) : [h('option', { value: '' }, '없음')]));
    from.value = plan.from;
    per.replaceChildren(...(f?.slots ?? [0]).map((_, i) => h('option', { value: String(i + 1), translate: 'no' }, String(i + 1))));
    per.value = String(plan.slotsPer());
    about.textContent = f
      ? [uiFill('용지 {0} × {1} mm', String(Math.round((f.paper[2] - f.paper[0]) * f.mm)), String(Math.round((f.paper[3] - f.paper[1]) * f.mm))), uiFill('뷰포트 {0}개', String(f.slots.length)), ...[...new Set(f.slots.map((s) => scaleText(s.denom)))]].join(' · ')
      : uiText('켜진 뷰포트가 있는 배치가 없습니다. 배치 하나에 표제란과 뷰포트를 놓거나, 기억한 틀을 넣으십시오.');
    if (f === told) return;
    told = f;
    texts.replaceChildren(
      ...(f?.texts ?? []).map((t) => {
        const i = input(shownPattern(plan.patternOf(t.at)), (v) => {
          plan.setPattern(t.at, v);
          paintSheets();
          paintPaper();
        });
        i.disabled = t.field;
        const where = [t.tag ?? '', ...(t.slot >= 0 ? [uiFill('자리 {0}', String(t.slot + 1))] : []), ...(t.field ? [uiText('필드가 정하는 값')] : [])].filter(Boolean).join(' · ');
        return h('label', {}, h('span', { translate: 'no' }, t.text || '—', ...(where ? [h('small', {}, where)] : [])), i);
      }),
    );
  };

  // --- 장 -----------------------------------------------------------------------
  const firstNo = input('', (v) => {
    plan.first = v.trim();
    for (const t of plan.typed.values()) delete t.number;
    paint();
  });
  const rule = input('', (v) => {
    plan.rule = v.trim() || '{번호} {이름}';
    for (const t of plan.typed.values()) delete t.layout;
    paint();
  });
  const date = input('', (v) => {
    plan.date = v.trim();
    paint();
  });
  const shrink = check('고른 네모만 보이게 뷰포트를 줄이기', plan.shrink, (v) => {
    plan.shrink = v;
    paint();
  });
  const anno = check('주석 객체에 고른 축척의 표현을 더하기', plan.annotate, (v) => {
    plan.annotate = v;
    paint();
  });
  const hide = check('뷰포트의 테두리가 인쇄되지 않게 하기', plan.hide, (v) => {
    plan.hide = v;
    paint();
  });
  const drop = check('만든 뒤 넣은 틀 배치 지우기', plan.drop, (v) => (plan.drop = v));
  const rowsOf = h('tbody', {});
  const table = h('div', { class: 'ls-sheets', tabindex: '0', role: 'group', 'aria-label': '만들 배치' }, h('table', { class: 'ls-table' }, h('thead', {}, h('tr', {}, ...['장', '도면 번호', '도면 이름', '배치 이름'].map((t) => h('th', { scope: 'col' }, t)))), rowsOf));
  const nothing = h('tr', {}, h('td', { colspan: '4' }, '만들 배치가 없습니다.'));
  let sheetNow: SheetPlan[] = [];
  const sheetLines: { tr: HTMLElement; show(s: SheetPlan): void }[] = [];
  const sheetLine = (i: number): (typeof sheetLines)[number] => {
    const radio = h('input', { type: 'radio', name: 'ls-look' }) as HTMLInputElement;
    radio.addEventListener('change', () => {
      look = i;
      paintPaper();
    });
    const twice = h('small', { class: 'bad' }, '같은 번호가 있음');
    const cells = ([['number', '도면 번호'], ['name', '도면 이름'], ['layout', '배치 이름']] as const).map(([key, label]) => {
      const box = input('', (v) => {
        const s = sheetNow[i];
        if (s) plan.type(s.id, { [key]: v.trim() });
        paint();
      });
      return { key, label, box };
    });
    const tr = h('tr', {}, h('td', {}, h('label', {}, radio, ' ', h('span', { translate: 'no' }, String(i + 1)))), ...cells.map(({ key, box }) => h('td', {}, box, ...(key === 'number' ? [twice] : []))));
    return {
      tr,
      show: (s) => {
        radio.checked = i === look;
        radio.setAttribute('aria-label', uiFill('{0}번째 장 미리 보기', String(i + 1)));
        for (const { key, label, box } of cells) (box.setAttribute('aria-label', uiText(label)), (box.value = s[key]));
        twice.hidden = !s.twice;
      },
    };
  };
  const paintSheets = (): void => {
    sheetNow = plan.sheets();
    look = Math.min(look, Math.max(0, sheetNow.length - 1));
    while (sheetLines.length > sheetNow.length) sheetLines.pop()!.tr.remove();
    while (sheetLines.length < sheetNow.length) {
      const l = sheetLine(sheetLines.length);
      sheetLines.push(l);
      rowsOf.append(l.tr);
    }
    sheetNow.forEach((s, i) => sheetLines[i]!.show(s));
    if (sheetNow.length) nothing.remove();
    else rowsOf.append(nothing);
  };

  // --- 미리 보기 -------------------------------------------------------------------
  let look = 0;
  const sheet = h('canvas', { role: 'img', 'aria-label': '만들 배치의 그림' }) as HTMLCanvasElement;
  const paperBox = h('div', { class: 'ls-pic ls-paper' }, sheet);
  const lookSaid = h('p', { class: 'bt-hint', translate: 'no' });
  const paintPaper = (): void => {
    const f = plan.frame();
    const sheets = plan.sheets();
    look = Math.min(look, Math.max(0, sheets.length - 1));
    const s = sheets[look];
    paperBox.hidden = !s;
    lookSaid.textContent = s ? `${s.layout} · ${s.rows.flatMap((r) => (r ? [`${r.name} ${scaleText(r.denom)}`] : [])).join(' · ')}` : '';
    if (!f || !s) return;
    const { g, w, h: tall, dense } = fresh(sheet, paperBox);
    if (!g) return;
    const [x0, y0, x1, y1] = f.paper;
    const k = 0.94 * dense * Math.min(w / (x1 - x0), tall / (y1 - y0));
    const [ox, oy] = [(sheet.width - (x1 - x0) * k) / 2 - x0 * k, (sheet.height + (y1 - y0) * k) / 2 + y0 * k];
    g.fillStyle = '#fff';
    g.fillRect(x0 * k + ox, oy - y1 * k, (x1 - x0) * k, (y1 - y0) * k);
    g.strokeStyle = '#333';
    g.lineWidth = Math.max(0.6, dense * 0.6);
    const paper = st.scenes.get(f.key);
    const layers = [...st.layers.values()];
    // 틀의 뷰포트 테두리는 새 자리의 것이 아니다: 뷰포트만 놓인 도면층은 긋지 않는다
    const mixed = new Set((doc.blocks.get(f.key)?.entities ?? []).flatMap((e) => (e.type === 'VIEWPORT' ? [] : [tableKey(e.layer)])));
    const frames = new Set(f.slots.map((x) => tableKey(x.layer)).filter((n) => !mixed.has(n)));
    if (paper) drawLines(g, paper.source, [k, 0, 0, -k, ox, oy], (q) => ((l) => !!l && frames.has(tableKey(l.name)))(layers[paper.styles.specs[q]?.layer ?? -1]));
    const notes = plan.notes();
    s.rows.forEach((r, i) => {
      const slot = f.slots[i]!;
      if (!r) return;
      const m = factorFor(doc, r.denom, f.mm);
      const at = shapeOf(r.corners);
      const [cx, cy] = [(slot.rect[0] + slot.rect[2]) / 2, (slot.rect[1] + slot.rect[3]) / 2];
      const [vw, vh] = plan.shrink && !slot.clipped ? [at.w * m, at.h * m] : [slot.rect[2] - slot.rect[0], slot.rect[3] - slot.rect[1]];
      const [c, n] = turnOf(at.angle ? -at.angle : 0);
      g.save();
      g.beginPath();
      g.rect((cx - vw / 2) * k + ox, oy - (cy + vh / 2) * k, vw * k, vh * k);
      g.clip();
      const off = new Set((notes.get(r.id)?.layers.frozen ?? []).map(tableKey));
      const hidden = (model?.styles.specs ?? []).map((x) => ((l) => !!l && (!l.on || l.frozen || off.has(tableKey(l.name))))(layers[x.layer]) || x.freezeLayers.some((q) => ((l) => !!l && (l.frozen || off.has(tableKey(l.name))))(layers[q])));
      const [ex, ey] = [cx - m * (c * at.cx - n * at.cy), cy - m * (n * at.cx + c * at.cy)];
      if (model) drawLines(g, model.source, [k * m * c, -k * m * n, -k * m * n, -k * m * c, ox + k * ex, oy - k * ey], (q) => hidden[q] ?? false);
      g.restore();
      g.setLineDash([4 * dense, 3 * dense]);
      g.strokeStyle = '#2f6fde';
      g.strokeRect((cx - vw / 2) * k + ox, oy - (cy + vh / 2) * k, vw * k, vh * k);
      g.setLineDash([]);
      g.strokeStyle = '#333';
    });
    // 바뀐 글이 제자리에 드는지
    g.fillStyle = '#111';
    const spots = new Map<string, { x: number; y: number; h: number; a: number; mid: boolean }>();
    for (const e of doc.blocks.get(f.key)?.entities ?? [])
      for (const [i, t] of (e.type === 'INSERT' ? e.attribs : [e]).entries()) {
        const one = t as TextEntity;
        if (!one.insert || !(one.height > 0)) continue;
        const p = one.halign ? (one.alignPoint ?? one.insert) : one.insert;
        spots.set(placeKey(e.handle, e.type === 'INSERT' ? { attrib: i } : {}), { x: p.x, y: p.y - ((t as { type: string }).type === 'MTEXT' ? one.height : 0), h: one.height, a: one.rotation || 0, mid: !!one.halign });
      }
    for (const t of f.texts) {
      const q = spots.get(t.at);
      const r = t.slot < 0 ? null : s.rows[t.slot];
      if (!q || (t.slot >= 0 && !r)) continue;
      const own = s.rows.flatMap((x) => (x ? [x.denom] : []));
      const say = t.field ? t.text : fillWords(plan.patternOf(t.at), { number: s.number, name: r ? r.name : s.name, denoms: r ? [r.denom] : own, date: plan.date, nth: look + 1, total: sheets.length, spot: t.slot < 0 ? 1 : t.slot + 1 });
      g.save();
      g.translate(q.x * k + ox, oy - q.y * k);
      g.rotate(-q.a);
      g.font = canvasUiFont(Math.max(1, q.h * k * 1.3));
      g.textAlign = q.mid ? 'center' : 'left';
      g.fillText(say.split('\n')[0]!, 0, 0);
      g.restore();
    }
  };
  /** 틀을 바꾸면 그 배치의 그림을 받는다 */
  async function seen(): Promise<void> {
    paint();
    const key = plan.frame()?.key;
    if (key) await app.ensureScene(st, key).catch(() => undefined);
    if (root.isConnected) paintPaper();
  }

  // --- 만들기 ---------------------------------------------------------------------
  const make = button('배치 만들기', () =>
    void working(async () => {
      await app.edits.flush(st);
      if (!app.docs.includes(st)) return '';
      const { names, scales, layer } = plan.make(app);
      app.ui?.refreshLayouts?.();
      await seen();
      return [uiFill('배치 {0}개를 만들었습니다: {1}.', String(names.length), names.join(', ')), ...(scales.length ? [uiFill('도면의 축척 목록에 더한 축척: {0}.', scales.join(', '))] : []), ...(layer ? [uiFill('뷰포트는 인쇄하지 않는 도면층 {0}에 두었습니다.', layer)] : []), uiText('명령 취소 한 번으로 되돌립니다.')].join(' ');
    }), true);
  async function working(run: () => Promise<string>): Promise<void> {
    if (busy) return;
    busy = true;
    alert.textContent = '';
    paintBar();
    try {
      const said = await run();
      status.replaceChildren(h('span', { translate: 'no' }, said));
    } catch (e) {
      failed(e);
    } finally {
      busy = false;
      paintBar();
    }
  }
  const total = h('p', { class: 'bt-hint' });
  /** 누른 단추가 꺼지거나 사라지면 초점이 창 밖으로 빠진다: 다시 켜지면 그 단추로, 아니면 앞의 단추로 돌린다 */
  let pressed: HTMLElement | null = null;
  const lost = (b: HTMLElement): boolean => !b.isConnected || (b as HTMLButtonElement).disabled || !!b.closest('[hidden]');
  function keepFocus(): void {
    const now = document.activeElement;
    if (!pressed || !root.isConnected || (now && now !== document.body && !(now instanceof HTMLElement && root.contains(now) && lost(now)))) return;
    [pressed, make, draw].find((b) => !lost(b))?.focus({ preventScroll: true });
  }
  function paintBar(): void {
    const has = !!plan.frame();
    const [sheets, stuck] = [plan.sheets().length, plan.blocked().length];
    for (const b of [draw, byAxes, byViews, byPicked]) b.disabled = busy;
    make.disabled = busy || !sheets || stuck > 0;
    bring.disabled = forget.disabled = busy || !kept.value;
    remember.disabled = busy || !has;
    drop.el.hidden = !plan.brought || tableKey(plan.brought) !== tableKey(plan.from);
    total.textContent = !sheets ? '' : stuck ? `용지에 들어가지 않는 자리 ${stuck}개의 축척을 먼저 정하십시오.` : `배치 ${sheets}개를 만듭니다. 있던 배치와 모형은 그대로입니다.`;
    if (!busy) keepFocus();
  }
  function paint(): void {
    const notes = plan.notes();
    for (const id of lines.keys()) if (!plan.rows.some((r) => r.id === id)) lines.delete(id);
    const want = plan.rows.map((r, i) => {
      const l = lines.get(r.id) ?? rowOf(r);
      lines.set(r.id, l);
      l.show(i, notes.get(r.id));
      return l.li;
    });
    // 이미 제자리면 두어 초점을 잃지 않게 한다
    if (!want.length || want.length !== list.children.length || want.some((li, i) => li !== list.children[i])) list.replaceChildren(...want, ...(want.length ? [] : [h('li', { class: 'bt-none' }, '모형에서 배치에 앉힐 자리를 네모로 그리거나, 축선이나 이름 있는 뷰, 고른 객체로 넣으십시오.')]));
    paintFrame();
    firstNo.value = plan.firstNumber();
    rule.value = shownPattern(plan.rule);
    date.value = plan.date;
    [shrink.box.checked, anno.box.checked, hide.box.checked, drop.box.checked] = [plan.shrink, plan.annotate, plan.hide, plan.drop];
    paintSheets();
    paintModel();
    paintPaper();
    paintBar();
  }

  const root = h(
    'div',
    { class: 'bt ls' },
    h('div', { class: 'ls-cols' }, h('div', { class: 'ls-side' }, h('div', { class: 'bt-bar' }, draw, byAxes, byViews, byPicked), pic), h('div', { class: 'ls-list' }, list)),
    h(
      'fieldset',
      {},
      h('legend', {}, '틀'),
      h('div', { class: 'ls-fields' }, cell('틀로 쓸 배치', from), cell('한 장에 앉힐 자리', per), cell('기억한 틀', kept), bring, forget, cell('기억할 이름', keepName), remember),
      about,
      h('details', {}, h('summary', {}, '틀의 글'), h('p', { class: 'bt-hint' }, '{번호} · {이름} · {축척} · {축척:} · {날짜} · {차례} · {장수} · {자리}는 배치마다 다른 값으로 바뀝니다. {축척:}은 1:100으로, {축척x2}는 두 배인 축척으로 적습니다. 나머지 글과 개정 이력 · 도장은 틀의 것이 그대로 따라옵니다.'), texts),
    ),
    h(
      'fieldset',
      {},
      h('legend', {}, '만들 배치'),
      h('div', { class: 'ls-fields' }, cell('첫 도면 번호', firstNo), cell('배치 이름의 규칙', rule), cell('날짜', date)),
      shrink.el,
      anno.el,
      hide.el,
      drop.el,
      table,
      h('details', { open: true }, h('summary', {}, '미리 보기'), lookSaid, paperBox),
    ),
    h('div', { class: 'bt-foot' }, total, status, alert, h('div', { class: 'bt-bar' }, make)),
  );
  guardKeys(root);
  root.addEventListener('click', (ev) => void (pressed = (ev.target as Element).closest('button') ?? pressed), true);
  // 값을 끼운 글은 번역층이 닿지 않는다: 화면 언어를 바꾸면 다시 적는다
  if (!relang) document.getElementById('app')?.addEventListener('languagechange', () => relang?.());
  relang = () => {
    if (!root.isConnected) return;
    lines.clear();
    told = undefined;
    paint();
  };
  const back = dialog('배치 한꺼번에 만들기', root, [{ label: '닫기' }]);
  (back.querySelector('.dialog') as HTMLElement | null)?.style.setProperty('width', 'min(1160px, 100%)');
  paintKept();
  void seen();
  draw.focus({ preventScroll: true });
}
