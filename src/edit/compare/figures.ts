/**
 * 바뀐 것이 도면에서 차지한 자리(788차). 번호를 놓을 때 비킬 것이자 지시선이 닿을 것이다. 화면과 앱을 모른다.
 * 곡선은 꺾은선으로, 글 · 블록 · 해치 · 치수처럼 속이 찬 것은 상자로 본다. 비스듬한 선의 상자는 거의 비어 있어 상자로 보면 비킬 까닭이 없는 데까지 비킨다
 */
import type { Entity } from '../../core/model';
import { entityPath } from '../geom/path';
import { flattenPath } from '../geom/curve';
import type { Affine } from '../viewtools/xcompare';
import type { Box } from './sets';

export interface Figure {
  box: Box;
  /** 꺾은선 x, y, x, y …. 없으면 속이 찬 상자다 */
  line: number[] | null;
}

/** box = 이미 놓인 자리로 옮긴 객체의 상자, to = 객체의 좌표를 그 자리로 옮기는 것(없으면 그대로) */
export function figureOf(e: Entity | undefined, box: Box, to?: Affine): Figure {
  const path = e && e.type !== 'HATCH' ? entityPath(e) : null;
  if (!path) return { box, line: null };
  const k = to ? Math.hypot(to[0], to[1]) : 1;
  const span = Math.max(box.maxX - box.minX, box.maxY - box.minY) / (k || 1);
  const line = flattenPath(path, Math.max(span / 400, 1e-9)).flatMap(({ x, y }) => (to ? [to[0] * x + to[2] * y + to[4], to[1] * x + to[3] * y + to[5]] : [x, y]));
  return line.length < 4 || !line.every(Number.isFinite) ? { box, line: null } : { box, line };
}

/** 선분이 네모에 닿는지(가장자리만 스치는 것은 아니다) */
export function crosses(x0: number, y0: number, x1: number, y1: number, b: Box): boolean {
  let [lo, hi] = [0, 1];
  for (const [p, d, least, most] of [[x0, x1 - x0, b.minX, b.maxX], [y0, y1 - y0, b.minY, b.maxY]] as const) {
    if (d === 0) {
      if (p <= least || p >= most) return false;
      continue;
    }
    const [s, t] = [(least - p) / d, (most - p) / d];
    [lo, hi] = [Math.max(lo, Math.min(s, t)), Math.min(hi, Math.max(s, t))];
  }
  return hi > lo;
}

/** 큰 상자는 속에 다른 것들이 있다: 테두리만 비킨다 */
export const rimOf = ({ minX, minY, maxX, maxY }: Box): number[] => [minX, minY, maxX, minY, maxX, maxY, minX, maxY, minX, minY];

/** 점 p에서 가장 가까운, 그 자리 위의 점 */
export function nearestOn({ box, line }: Figure, x: number, y: number): { x: number; y: number; d: number } {
  const at = (px: number, py: number): { x: number; y: number; d: number } => ({ x: px, y: py, d: Math.hypot(px - x, py - y) });
  if (!line) return at(Math.max(box.minX, Math.min(box.maxX, x)), Math.max(box.minY, Math.min(box.maxY, y)));
  let best = at(line[0]!, line[1]!);
  for (let i = 0; i + 3 < line.length; i += 2) {
    const [ax, ay, bx, by] = [line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!];
    const l = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l)) : 0;
    const q = at(ax + (bx - ax) * t, ay + (by - ay) * t);
    if (q.d < best.d) best = q;
  }
  return best;
}
