/** 창 안의 작은 그림(모형에 든 도면 — 797차, 배치 한꺼번에 만들기 — 801차): 장면의 곧은 선만 캔버스에 긋고, 그 위에 SVG로 네모와 번호를 둔다 */
import { type DisplayList, SEG_STRIDE } from '../render/displaylist';

export const SVG = 'http://www.w3.org/2000/svg';
export const el = (tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]): SVGElement => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
};

/** 장면 → 그림판: x' = a·x + c·y + e, y' = b·x + d·y + f */
export type Placing = readonly [a: number, b: number, c: number, d: number, e: number, f: number];
/** 장면의 곧은 선들을 긋는다. 반 화소보다 짧은 것은 보이지 않아 긋지 않는다. hides = 그 스타일의 선을 뺄지 */
export function drawLines(g: CanvasRenderingContext2D, list: DisplayList, [a, b, c, d, e, f]: Placing, hides?: (style: number) => boolean): void {
  g.beginPath();
  for (const chunk of list.chunks)
    for (const [buf, n] of [[chunk.segs, chunk.segCount], [chunk.tsegs, chunk.tsegCount]] as const) {
      const [v, u] = [new Float32Array(buf), new Uint32Array(buf)];
      for (let i = 0; i < n; i++) {
        const o = i * SEG_STRIDE;
        if (hides?.(u[o + 5]!)) continue;
        const [x0, y0, x1, y1] = [v[o]! + chunk.ox, v[o + 1]! + chunk.oy, v[o + 2]! + chunk.ox, v[o + 3]! + chunk.oy];
        const [px, py, qx, qy] = [a * x0 + c * y0 + e, b * x0 + d * y0 + f, a * x1 + c * y1 + e, b * x1 + d * y1 + f];
        if (Math.abs(px - qx) + Math.abs(py - qy) < 0.5) continue;
        g.moveTo(px, py);
        g.lineTo(qx, qy);
      }
    }
  g.stroke();
}
