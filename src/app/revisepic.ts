/** 개정 표시 창의 그림(REVISIONSET — 808차): 두를 자리를 도면 위에 보인다. 구름을 누르면 빼거나 도로 두른다. 셈은 edit/revise/picture.ts */
import type { CloudFacts } from '../edit/revise/job';
import type { RevisePicture } from '../edit/revise/picture';
import { uiText } from './i18n-text';
import { el } from './smallpicture';
import { h } from './ui/dom';

export const PICTURE_STYLE = `
.rv-look{position:relative;margin:4px 0;height:min(420px,46vh);overflow:auto;overscroll-behavior:contain;border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input);color:var(--text)}
.rv-pic{position:relative;margin:0 auto}
.rv-pic canvas,.rv-pic svg{position:absolute;inset:0;width:100%;height:100%}
.rv-pic polygon{fill:var(--danger);fill-opacity:.1;stroke:var(--danger);stroke-width:2;vector-effect:non-scaling-stroke;cursor:pointer}
.rv-pic polygon[data-off]{fill-opacity:0;stroke:var(--text-dim);stroke-dasharray:4 3}
.rv-pic polygon[data-lit]{stroke-width:4}
.rv-pic text{fill:var(--text);font-weight:700;text-anchor:middle;dominant-baseline:central;pointer-events:none;paint-order:stroke;stroke:var(--bg-input);stroke-width:3px}
.rv-tools{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.rv-tools select{width:auto;max-width:240px}
`;

export interface Shown {
  c: CloudFacts;
  no: number;
  off: boolean;
}
export interface RevisePic {
  root: HTMLElement;
  /** 고른 것이 바뀌었다 */
  paint(clouds: readonly Shown[]): void;
  /** 그 번호의 구름으로 간다 */
  goto(no: number): void;
  /** 목록을 다시 그리면 보던 자리가 처음으로 돌아간다: 지금 자리를 기억했다가 되돌린다 */
  hold(): () => void;
}

export function revisePic(pictures: readonly RevisePicture[], first: readonly Shown[], toggle: (id: string) => void): RevisePic {
  let clouds = first;
  let at = pictures[0]!;
  let zoom = 1;
  let lit = 0;
  const canvas = h('canvas', { 'aria-hidden': 'true' }) as HTMLCanvasElement;
  const svg = el('svg', { 'aria-hidden': 'true' });
  const pic = h('div', { class: 'rv-pic' }, canvas, svg as unknown as HTMLElement);
  const scroll = h('div', { class: 'rv-look', tabindex: '0', role: 'group', 'aria-label': '구름을 두를 자리의 그림' }, pic);
  const mine = (): Shown[] => clouds.filter(({ c }) => c.place === at.place);
  /** 담을 네모: 그은 선과 구름의 범위 */
  const areas = new Map<RevisePicture, [number, number, number, number]>();
  const area = (): [number, number, number, number] => {
    let b = areas.get(at);
    if (b) return b;
    b = [Infinity, Infinity, -Infinity, -Infinity];
    const add = (x: number, y: number): void => void ([b![0], b![1], b![2], b![3]] = [Math.min(b![0], x), Math.min(b![1], y), Math.max(b![2], x), Math.max(b![3], y)]);
    for (const { lines, to: [a, q, c, d, e, f], clip } of at.parts)
      if (clip) (add(clip[0], clip[1]), add(clip[2], clip[3]));
      else for (let i = 0; i + 1 < lines.length; i += 2) add(a * lines[i]! + c * lines[i + 1]! + e, q * lines[i]! + d * lines[i + 1]! + f);
    for (const { c } of mine()) for (const p of c.at) add(p[0], p[1]);
    const pad = 0.02 * Math.max(b[2] - b[0], b[3] - b[1]) || 1;
    areas.set(at, (b = [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad]));
    return b;
  };
  /** 도면의 1이 화면의 몇 px인지 */
  const scaleOf = (): number => (([x0, y0, x1, y1]) => Math.min((scroll.clientWidth || 600) / (x1 - x0), (scroll.clientHeight || 400) / (y1 - y0)) * zoom)(area());
  const marks = (): void => {
    const [x0, , , y1] = area();
    const k = scaleOf();
    svg.replaceChildren(
      ...mine().flatMap(({ c, no, off }) => {
        const pts = c.at.map(([x, y]) => [(x - x0) * k, (y1 - y) * k] as const);
        const box = el('polygon', { points: pts.map((p) => p.map((v) => Math.round(v * 10) / 10).join(',')).join(' '), ...(off ? { 'data-off': '' } : {}), ...(no === lit ? { 'data-lit': '' } : {}) });
        box.addEventListener('click', () => toggle(c.id));
        const mid = pts.reduce((m, p) => [m[0] + p[0] / pts.length, m[1] + p[1] / pts.length] as const, [0, 0] as const);
        return [box, el('text', { x: Math.round(mid[0]), y: Math.round(mid[1]), 'font-size': 14 }, String(no))];
      }),
    );
  };
  const draw = (): void => {
    const [x0, y0, x1, y1] = area();
    const k = scaleOf();
    const [w, tall] = [(x1 - x0) * k, (y1 - y0) * k];
    if (!(w > 0) || !(tall > 0)) return;
    pic.style.width = `${Math.round(w)}px`;
    pic.style.height = `${Math.round(tall)}px`;
    // 그림판의 크기는 브라우저가 잡을 수 있는 만큼으로
    const dense = Math.min(window.devicePixelRatio || 1, 6000 / Math.max(w, tall));
    [canvas.width, canvas.height] = [Math.max(1, Math.round(w * dense)), Math.max(1, Math.round(tall * dense))];
    svg.setAttribute('viewBox', `0 0 ${w} ${tall}`);
    const g = canvas.getContext('2d');
    if (g) {
      g.strokeStyle = getComputedStyle(scroll).color;
      g.globalAlpha = 0.6;
      g.lineWidth = Math.max(0.6, dense * 0.7);
      const s = k * dense;
      for (const { lines, to: [a, q, c, d, e, f], clip } of at.parts) {
        g.save();
        if (clip) {
          g.beginPath();
          g.rect((clip[0] - x0) * s, (y1 - clip[3]) * s, (clip[2] - clip[0]) * s, (clip[3] - clip[1]) * s);
          g.clip();
        }
        g.beginPath();
        for (let i = 0; i + 3 < lines.length; i += 4) {
          const [px, py, qx, qy] = [lines[i]!, lines[i + 1]!, lines[i + 2]!, lines[i + 3]!];
          const [ax, ay, bx, by] = [(a * px + c * py + e - x0) * s, (y1 - (q * px + d * py + f)) * s, (a * qx + c * qy + e - x0) * s, (y1 - (q * qx + d * qy + f)) * s];
          if (Math.abs(ax - bx) + Math.abs(ay - by) < 0.5) continue;
          g.moveTo(ax, ay);
          g.lineTo(bx, by);
        }
        g.stroke();
        g.restore();
      }
    }
    marks();
  };
  const zoomTo = (to: number): void => {
    const [x, y] = [(scroll.scrollLeft + scroll.clientWidth / 2) / (scroll.scrollWidth || 1), (scroll.scrollTop + scroll.clientHeight / 2) / (scroll.scrollHeight || 1)];
    zoom = Math.min(24, Math.max(1, to));
    draw();
    [scroll.scrollLeft, scroll.scrollTop] = [x * scroll.scrollWidth - scroll.clientWidth / 2, y * scroll.scrollHeight - scroll.clientHeight / 2];
  };
  const tool = (sign: string, name: string, run: () => void): HTMLElement => h('button', { type: 'button', class: 'btn', 'aria-label': name, title: name, onclick: run }, sign);
  const pick = h('select', { 'aria-label': '배치', translate: 'no' }, ...pictures.map((p, i) => h('option', { value: String(i) }, p.place || uiText('모형')))) as HTMLSelectElement;
  const show = (p: RevisePicture): void => {
    [at, zoom] = [p, 1];
    pick.value = String(pictures.indexOf(p));
    draw();
  };
  pick.addEventListener('change', () => show(pictures[Number(pick.value)]!));
  const root = h('div', {}, h('div', { class: 'rv-tools' }, ...(pictures.length > 1 ? [pick] : []), tool('−', '축소', () => zoomTo(zoom / 1.6)), tool('+', '확대', () => zoomTo(zoom * 1.6)), h('span', { class: 'bt-hint' }, '구름을 누르면 빼거나 도로 두릅니다. 글꼴로 그린 글은 보이지 않습니다.')), scroll);
  // 붙인 뒤에야 폭을 안다
  queueMicrotask(() => root.isConnected && draw());
  return {
    root,
    hold() {
      const [x, y] = [scroll.scrollLeft, scroll.scrollTop];
      return () => void ([scroll.scrollLeft, scroll.scrollTop] = [x, y]);
    },
    paint(next) {
      clouds = next;
      marks();
    },
    goto(no) {
      const own = clouds.find((x) => x.no === no);
      const p = own && pictures.find((x) => x.place === own.c.place);
      if (!own || !p) return;
      lit = no;
      if (p !== at) show(p);
      const span = (i: 0 | 1): [number, number] => own.c.at.reduce((m, q) => [Math.min(m[0], q[i]), Math.max(m[1], q[i])], [Infinity, -Infinity]);
      const [a, b] = [span(0), span(1)];
      const [x0, , , y1] = area();
      zoom = 1;
      // 구름이 그림의 1/3쯤 되게
      const fit = Math.min((scroll.clientWidth || 600) / (a[1] - a[0] || 1), (scroll.clientHeight || 400) / (b[1] - b[0] || 1)) / 3 / scaleOf();
      zoom = Math.min(24, Math.max(1, fit));
      draw();
      const k = scaleOf();
      [scroll.scrollLeft, scroll.scrollTop] = [((a[0] + a[1]) / 2 - x0) * k - scroll.clientWidth / 2, (y1 - (b[0] + b[1]) / 2) * k - scroll.clientHeight / 2];
      scroll.focus({ preventScroll: true });
      scroll.scrollIntoView?.({ block: 'nearest' });
    },
  };
}
