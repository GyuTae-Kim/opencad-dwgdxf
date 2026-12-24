/** 떠 있는 판과 카드를 피해 도면을 보이는 자리(777차의 방 면적표에서 옮김 — 783차에 도면층 물량표도 쓴다) */
import type { App } from './app';
import { coverBoxes } from './overlay-place';

export interface Rect { x0: number; y0: number; x1: number; y1: number }

/** area에서 덮은 상자들을 피해 남는 가장 넓은 네모: 상자마다 네 쪽 가운데 가장 넓게 남는 쪽을 고른다 */
export function freeRect(area: Rect, covers: readonly Rect[]): Rect {
  let out = area;
  const size = (r: Rect): number => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);
  for (const c of [...covers].sort((a, b) => size(b) - size(a))) {
    if (c.x1 <= out.x0 || c.x0 >= out.x1 || c.y1 <= out.y0 || c.y0 >= out.y1) continue;
    const cuts = [{ ...out, x1: c.x0 }, { ...out, x0: c.x1 }, { ...out, y1: c.y0 }, { ...out, y0: c.y1 }];
    const best = cuts.reduce((m, r) => (size(r) > size(m) ? r : m));
    if (size(best) > 0.12 * size(area)) out = best;
  }
  return out;
}

/** 도면 좌표의 네모 b가 판에 가리지 않은 자리에 다 보이게 화면을 옮긴다. 이미 잘 보이면 그대로 둔다. stay면 옮겨야 할 때 false */
export function showFree(app: App, b: Rect, stay = false): boolean {
  const { view } = app;
  const [vx0, vy0, vx1, vy1] = view.visibleWorld();
  const px = view.pixelSize();
  const o = view.worldToScreen(vx0, vy1);
  const area = { x0: o.x, y0: o.y, x1: o.x + (vx1 - vx0) / px, y1: o.y + (vy1 - vy0) / px };
  const free = freeRect(area, coverBoxes(view.el, [app.cmd.el, ...app.coverEls]));
  const [p, q] = [view.worldToScreen(b.x0, b.y1), view.worldToScreen(b.x1, b.y0)];
  const [w, tall] = [free.x1 - free.x0, free.y1 - free.y0];
  if (p.x >= free.x0 && p.y >= free.y0 && q.x <= free.x1 && q.y <= free.y1 && Math.max((q.x - p.x) / w, (q.y - p.y) / tall) > 0.15) return true;
  if (stay) return false;
  const scale = Math.max((b.x1 - b.x0) / w, (b.y1 - b.y0) / tall) / 0.7;
  if (!(scale > 0)) return true;
  const c = { x: (b.x0 + b.x1) / 2 - ((free.x0 + free.x1) / 2 - (area.x0 + area.x1) / 2) * scale, y: (b.y0 + b.y1) / 2 + ((free.y0 + free.y1) / 2 - (area.y0 + area.y1) / 2) * scale };
  const half = { x: ((area.x1 - area.x0) / 2) * scale, y: ((area.y1 - area.y0) / 2) * scale };
  view.zoomRect(c.x - half.x, c.y - half.y, c.x + half.x, c.y + half.y, true, 0);
  return true;
}
