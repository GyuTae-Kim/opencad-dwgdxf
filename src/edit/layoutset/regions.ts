/**
 * 배치에 앉힐 모형의 자리(LAYOUTSET — 801차)의 셈: 네모의 크기와 각, 되풀이, 축척, 뷰포트의 뷰. 도면을 고치지 않는다.
 * 자리는 바로 볼 때의 왼쪽 아래부터 반시계로 네 귀다. 돌린 자리는 뷰포트를 비틀어 바로 세운다(대지의 축을 따라 그린 평면)
 */
import type { CadDocument, Entity, Vec2, ViewportEntity } from '../../core/model';
import { INSUNITS_NAMES, unitSettings } from '../../core/units';
import { SHEET_SCALES } from '../batch/sheetpaper';
import type { Rect } from '../filecmds/layoutgeom';
import { boundsOf } from '../geom/query';

export type Corners = [Vec2, Vec2, Vec2, Vec2];
export interface Shape {
  w: number;
  h: number;
  /** 아랫변의 방향(라디안) */
  angle: number;
  cx: number;
  cy: number;
}

const QUARTER = Math.PI / 2;
/** 90도의 배수에 아주 가까우면 꼭 그 각으로 */
const square = (a: number): number => ((q) => (Math.abs(a - q) < 1e-9 ? q : a))(Math.round(a / QUARTER) * QUARTER);
/** 그 각의 [cos, sin]. 90도의 배수는 0과 1이 딱 떨어진다 */
export function turnOf(a: number): [number, number] {
  const q = Math.round(a / QUARTER);
  return Math.abs(a - q * QUARTER) < 1e-9 ? ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[((q % 4) + 4) % 4]!.slice() as [number, number] : [Math.cos(a), Math.sin(a)];
}

export function shapeOf([a, b, c, d]: Corners): Shape {
  return { w: Math.hypot(b.x - a.x, b.y - a.y), h: Math.hypot(d.x - a.x, d.y - a.y), angle: square(Math.atan2(b.y - a.y, b.x - a.x)), cx: (a.x + c.x) / 2, cy: (a.y + c.y) / 2 };
}
export const rectCorners = (x0: number, y0: number, x1: number, y1: number): Corners => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
export function cornersOf({ w, h, angle, cx, cy }: Shape): Corners {
  const [c, s] = turnOf(angle);
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => ({ x: cx + (i * w * c - j * h * s) / 2, y: cy + (i * w * s + j * h * c) / 2 })) as Corners;
}

/** 같은 크기로 되풀이: 자리의 가로로 cols개, 아래로 rows줄. dx · dy = 왼쪽 귀에서 다음 왼쪽 귀까지, 윗변에서 다음 윗변까지 */
export function repeated(at: Corners, cols: number, rows: number, dx: number, dy: number): Corners[] {
  const [c, s] = turnOf(shapeOf(at).angle);
  return Array.from({ length: Math.max(1, cols) * Math.max(1, rows) }, (_, i) => {
    const [x, y] = [(i % cols) * dx, -Math.floor(i / cols) * dy];
    return at.map((p) => ({ x: p.x + x * c - y * s, y: p.y + x * s + y * c })) as Corners;
  });
}

/** 도면 단위 하나의 mm */
export function drawingMm(doc: CadDocument): number {
  const { insunits, measurement } = unitSettings(doc);
  return INSUNITS_NAMES[insunits]?.mm ?? (measurement === 0 ? 25.4 : 1);
}
/** 축척 1/denom의 뷰포트 배율(배치 단위 / 모형 단위). mm = 배치 단위 하나의 mm */
export const factorFor = (doc: CadDocument, denom: number, mm: number): number => drawingMm(doc) / (denom * mm);
/** 그 배율의 분모. 정수에 아주 가까우면 정수로 */
export function denomOf(doc: CadDocument, k: number, mm: number): number {
  const d = drawingMm(doc) / (k * mm);
  const near = d >= 1 ? Math.round(d) : 1 / Math.round(1 / d);
  return Math.abs(d / near - 1) < 1e-6 ? near : +d.toPrecision(6);
}

/** 이 크기에 들어가는지. 0.01 mm는 봐준다 */
export const fitsIn = (s: Shape, slot: Rect, k: number, mm: number): boolean => s.w * k <= slot[2] - slot[0] + 0.01 / mm && s.h * k <= slot[3] - slot[1] + 0.01 / mm;
/** 들어가는 축척 가운데 가장 큰 것(분모가 가장 작은 것). from = 이보다 크게는 하지 않을 분모. 목록에 없으면 모자라지 않게 올림한다 */
export function fitting(doc: CadDocument, s: Shape, slot: Rect, mm: number, from = 0): number {
  const need = Math.max(s.w / (slot[2] - slot[0]), s.h / (slot[3] - slot[1])) * (drawingMm(doc) / mm);
  const least = Math.max(need, from);
  return SHEET_SCALES.find((d) => d >= least * (1 - 1e-6) && fitsIn(s, slot, factorFor(doc, d, mm), mm)) ?? (((p) => Math.ceil(least / p) * p)(10 ** Math.floor(Math.log10(least) - 1)));
}

/** 그 자리를 배율 k로 보이는 뷰포트. shrink면 자리만큼만 보이게 가운데로 줄인다: 옆에 그린 다른 도면이 함께 보이지 않는다 */
export function showing(v: ViewportEntity, s: Shape, k: number, shrink: boolean): ViewportEntity {
  const twist = s.angle ? -s.angle : 0;
  const [c, n] = turnOf(twist);
  const [width, height] = shrink && !v.clipBoundary ? [s.w * k, s.h * k] : [v.width, v.height];
  const out: ViewportEntity = {
    ...v,
    width,
    height,
    viewTarget: { x: 0, y: 0, z: 0 },
    viewDirection: { x: 0, y: 0, z: 1 },
    viewCenter: { x: c * s.cx - n * s.cy, y: n * s.cx + c * s.cy },
    viewHeight: height / k,
    twistAngle: twist,
    lensLength: 50,
    frontClip: 0,
    backClip: 0,
    // 원근 · 앞뒤 자르기 · UCS 따라가기는 고른 자리를 다르게 보인다. 0x4000 = 화면표시 잠금
    flags: (v.flags & ~0x1f) | 0x4000,
  };
  for (const key of ['ucsOrigin', 'ucsXAxis', 'ucsYAxis', 'ucsOrtho', 'ucsElevation', 'customScale'] as const) delete out[key];
  return out;
}

/** 자리를 여러 방법으로: 이름 있는 뷰(모형을 바로 위에서 본 것) */
export function viewRegions(doc: CadDocument): { name: string; corners: Corners }[] {
  return [...doc.views.values()].flatMap((v) => {
    if (v.flags & 1 || !(v.width > 0) || !(v.height > 0) || Math.abs(v.viewDirection.x) > 1e-9 || Math.abs(v.viewDirection.y) > 1e-9 || !(v.viewDirection.z > 0)) return [];
    const angle = square(-v.twist);
    const [c, s] = turnOf(angle);
    return [{ name: v.name, corners: cornersOf({ w: v.width, h: v.height, angle: angle || 0, cx: v.viewTarget.x + c * v.center.x - s * v.center.y, cy: v.viewTarget.y + s * v.center.x + c * v.center.y }) }];
  });
}
/** 고른 객체 하나의 둘레. 닫힌 네모는 그 네모이고(돌린 것도), 나머지는 좌표축에 나란한 둘레다 */
export function objectRegion(doc: CadDocument, e: Entity, corners: (e: Entity) => Corners | null): Corners | null {
  const own = corners(e);
  if (own) return own;
  const b = boundsOf([e], doc);
  return b && b.maxX > b.minX && b.maxY > b.minY ? rectCorners(b.minX, b.minY, b.maxX, b.maxY) : null;
}
/** 네 점이 직사각형이면 바로 볼 때의 왼쪽 아래부터: 아랫변은 가로에 가장 가까운 변이다 */
export function rectangle(pts: readonly Vec2[]): Corners | null {
  if (pts.length !== 4) return null;
  const [a, b, c, d] = pts as unknown as Corners;
  const [u, v] = [{ x: b.x - a.x, y: b.y - a.y }, { x: d.x - a.x, y: d.y - a.y }];
  const [lu, lv] = [Math.hypot(u.x, u.y), Math.hypot(v.x, v.y)];
  if (!(lu > 0) || !(lv > 0) || Math.abs(u.x * v.x + u.y * v.y) > 1e-6 * lu * lv || Math.hypot(a.x + c.x - b.x - d.x, a.y + c.y - b.y - d.y) > 1e-6 * (lu + lv)) return null;
  const ring = u.x * v.y - u.y * v.x > 0 ? [a, b, c, d] : [a, d, c, b];
  const i = [0, 1, 2, 3].reduce((m, k) => ((at) => (at(k) > at(m) + 1e-9 ? k : m))((n: number) => ((p, q) => (q.x - p.x) / Math.hypot(q.x - p.x, q.y - p.y))(ring[n]!, ring[(n + 1) % 4]!)), 0);
  return [0, 1, 2, 3].map((k) => ({ x: ring[(i + k) % 4]!.x, y: ring[(i + k) % 4]!.y })) as Corners;
}
