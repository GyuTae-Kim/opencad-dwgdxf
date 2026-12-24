/**
 * 무늬 해치 둘이 같은 자리에 같은 줄을 긋는지(782차). 돌출 방향이 (0, 0, −1)인 해치의 무늬는 거울에 비친 꼴이라, 이름과 각도와 축척으로는 위로 적은 것과
 * 견줄 수 없고 무늬 정의의 줄을 도면의 자리로 옮겨 견주어야 한다. 줄마다의 뜻은 DXF 53 · 43 · 44 · 45 · 46 · 49를 따른다(edit/hatch/lines.ts)
 */
import type { HatchPatternLine, Vec2 } from '../../core/model';

/** 해치의 무늬 줄들. sx = −1이면 X를 뒤집은 자리 */
export interface Rows {
  lines: readonly HatchPatternLine[];
  sx: 1 | -1;
}
/** 나란한 줄 한 묶음: 첫 줄의 시작점, 방향(길이 1), 다음 줄까지의 옮김, 한 바퀴의 길이와 그 안의 토막(시작과 길이). 이어진 선이면 토막이 없다 */
interface Row {
  base: Vec2;
  u: Vec2;
  off: Vec2;
  period: number;
  on: readonly (readonly [number, number])[];
}

function rowOf({ angle, base, offset, dashes }: HatchPatternLine, sx: 1 | -1): Row {
  const on: [number, number][] = [];
  let at = 0;
  for (const d of dashes) {
    if (d >= 0) on.push([at, d]);
    at += Math.abs(d);
  }
  return { base: { x: sx * base.x, y: base.y }, u: { x: sx * Math.cos(angle), y: Math.sin(angle) }, off: { x: sx * offset.x, y: offset.y }, period: at, on: at > 0 ? on : [] };
}
/** 같은 줄을 반대쪽으로 그은 것 */
const back = (r: Row): Row => ({ ...r, u: { x: -r.u.x, y: -r.u.y }, on: r.on.map(([s, l]) => [-s - l, l] as const) });
const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
/** v가 m의 배수에서 떨어진 거리 */
const beside = (v: number, m: number): number => Math.abs(v - m * Math.round(v / m));

/** 같은 쪽으로 그은 두 묶음이 같은 그림인지 */
function same(a: Row, b: Row, tol: number): boolean {
  const n = { x: -a.u.y, y: a.u.x };
  if (dot(a.u, b.u) < 0 || Math.abs(dot(b.u, n)) > 1e-9 || Math.abs(a.period - b.period) > tol || a.on.length !== b.on.length) return false;
  const [gap, other] = [dot(a.off, n), dot(b.off, n)];
  if (Math.abs(Math.abs(gap) - Math.abs(other)) > tol) return false;
  const d = { x: b.base.x - a.base.x, y: b.base.y - a.base.y };
  // 줄 사이가 0이면 한 줄뿐이다
  const k = Math.abs(gap) > tol ? Math.round(dot(d, n) / gap) : 0;
  const slack = tol + 1e-12 * (Math.abs(d.x) + Math.abs(d.y));
  if (Math.abs(dot(d, n) - k * gap) > slack) return false;
  if (!a.on.length) return a.period === 0 || b.period > 0;
  const step = dot(a.off, a.u);
  // 줄마다 토막이 밀리는 만큼과, 짝이 된 줄에서 시작점이 비킨 만큼
  if (beside(step - (gap * other < 0 ? -1 : 1) * dot(b.off, a.u), a.period) > slack) return false;
  const phase = dot(d, a.u) - k * step;
  const left = [...a.on];
  return b.on.every(([s, l]) => {
    const i = left.findIndex(([p, q]) => Math.abs(q - l) <= tol && beside(s + phase - p, a.period) <= slack);
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  });
}

/** 두 무늬가 도면에 긋는 줄이 같은지. 묶음의 차례와 긋는 쪽은 달라도 된다. 일의 양: 한 무늬의 묶음 수 × 다른 무늬의 묶음 수 */
export function sameRows(a: Rows, b: Rows, tol: number): boolean {
  if (a.lines.length !== b.lines.length) return false;
  const left = b.lines.map((l) => rowOf(l, b.sx));
  return a.lines.every((l) => {
    const r = rowOf(l, a.sx);
    const i = left.findIndex((q) => same(r, q, tol) || same(r, back(q), tol));
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  });
}
