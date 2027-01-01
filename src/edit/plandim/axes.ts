/**
 * 평면에 그린 축선(802차): 이름표(동그라미와 그 안의 글)가 달린 긴 선, 또는 축의 도면층에 놓인 긴 선. 배치에 앉힐 자리를 축으로 고르기(LAYOUTSET)와 평면 치수(PLANDIM)가 함께 쓴다. 화면을 모른다.
 * AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다.
 *  - 이름표: 선의 끝에서 뻗은 자리에 놓인 동그라미의 가운데 글. 축끼리 붙어 꺾어 낸 것은 이어진 짧은 선을 두 번까지 따라간다
 *  - 축의 도면층에 놓인 선이 있으면 그 도면층의 것만 축이다: 단면 기호와 상세 표시도 동그라미와 글이 달린 선이다
 *  - 한 줄에 놓인 토막은 하나다(도면 밖에만 그린 축). 마주 본 끝에 이름표가 있으면 옆 평면의 축이다
 *  - 평면 하나의 축은 서로 만나는 것들이다. 한 모형에 층 평면이 여럿이면 저마다 X1이 있다
 */
import type { Vec2 } from '../../core/model';
import type { Piece } from '../geom/curve';
import { type Corners, rectCorners } from '../layoutset/regions';

/** 도면에 보이는 곧은 선 하나 */
export interface Stroke {
  a: Vec2;
  b: Vec2;
  /** 도면층의 열쇠. 참조의 것은 `참조|도면층` */
  layer: string;
  /** 담은 블록들의 이름, 안쪽부터 */
  names: readonly string[];
  /** 끊긴 선종류 */
  dashed: boolean;
  /** 맨 위 객체부터 그 객체까지의 핸들. 외부 참조 안이라 이을 수 없으면 null */
  on: readonly string[] | null;
  /** 보이는 색과 선종류(805차 — lookOf). 물었을 때만 */
  look?: string;
}
/** 굽은 선 하나. full = 온 동그라미 */
export interface Bend {
  c: Vec2;
  r: number;
  a: Vec2;
  b: Vec2;
  /** 꺾은선으로 편 것 */
  pts: readonly Vec2[];
  /** 휜 길이(820차). 없으면 편 꺾은선의 길이로 본다 */
  long?: number;
  full: boolean;
  /** 타원이면 켤레 반지름 벡터 둘(809차) */
  axes?: readonly [Vec2, Vec2];
  /** 꺾은선으로 펴지 않은 그대로의 것. 물었을 때만(828차) */
  pc?: Piece;
  layer: string;
  names: readonly string[];
  /** 맨 위 객체부터 그 객체까지의 핸들(804차) */
  on?: readonly string[] | null;
  look?: string;
}
export interface Label {
  text: string;
  c: Vec2;
  h: number;
  corners: readonly Vec2[];
  /** 지시선이 가리키는 끝들과, 글의 줄들(805차). 물었을 때만 */
  tips?: readonly Vec2[];
  lines?: readonly string[];
  /** 글이 든 맨 위 객체(808차) */
  top?: string;
}
/** 벽을 채운 해치의 바깥 고리 */
export interface Fill {
  ring: readonly Vec2[];
  layer: string;
  names: readonly string[];
  /** 그 해치까지의 핸들과 무늬의 이름. 물었을 때만(808차) */
  on?: readonly string[] | null;
  pat?: string;
  /** 무늬의 배율과 그 해치에 따로 준 색, 펴지 않은 테두리. 물었을 때만(828차) */
  look?: string;
  pcs?: readonly Piece[];
}
export interface Ink {
  strokes: readonly Stroke[];
  bends: readonly Bend[];
  labels: readonly Label[];
  fills: readonly Fill[];
  /** 도면 단위 하나의 mm */
  mm: number;
}

export interface Axis {
  name: string;
  a: Vec2;
  b: Vec2;
  /** 이름표가 a 쪽 · b 쪽 끝에 있는지와, 그 바깥 끝까지 더 뻗는 길이 */
  head: [number, number];
  /** 이을 객체들 */
  on: readonly (readonly string[] | null)[];
}
export interface AxisPlan {
  /** 가로로 재는 방향(라디안, -45° ~ 45°) */
  angle: number;
  /** 가로로 늘어선 축(세워 그린 선)과 세로로 늘어선 축. at = 재는 방향의 자리 */
  x: { axis: Axis; at: number }[];
  y: { axis: Axis; at: number }[];
}

const AXIS_WORD = /^(?:CEN|CNTR|CTR|CENT(?:ER|RE)(?:LINES?)?|AXIS|AXES|GRID(?:LINES?)?|CL|COLGRID|축|축선|축열|중심|중심선|통심|통심선|芯|芯線|轴|轴线|軸|軸線)$/;
/** 이름(도면층 · 블록)이 축선을 말하는지 */
export const isAxisName = (name: string): boolean => name.normalize('NFKC').toUpperCase().split(/[^\p{L}]+/u).some((w) => AXIS_WORD.test(w) || /축선|통심|通り芯|中心线|中心線|轴线|軸線/.test(w));
/** 축의 이름으로 적는 짧은 글 */
const isAxisLabel = (t: string): boolean => /^[\p{L}\p{N}][\p{L}\p{N}'’".·-]{0,5}$/u.test(t);

const dist = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);
const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
const dirOf = (a: Vec2, b: Vec2): Vec2 => ((l) => ({ x: (b.x - a.x) / l, y: (b.y - a.y) / l }))(dist(a, b) || 1);

/** 가까운 점을 찾는 표: 끝점과 이름표가 많은 도면에서도 이웃 칸만 본다 */
class Near<T> {
  private readonly cells = new Map<string, { p: Vec2; v: T }[]>();
  constructor(private readonly size: number) {}
  private key = (i: number, j: number): string => `${i},${j}`;
  add(p: Vec2, v: T): void {
    const k = this.key(Math.floor(p.x / this.size), Math.floor(p.y / this.size));
    const l = this.cells.get(k);
    if (l) l.push({ p, v });
    else this.cells.set(k, [{ p, v }]);
  }
  /** r은 칸의 크기까지 */
  around(p: Vec2, r: number): { p: Vec2; v: T }[] {
    const [i, j] = [Math.floor(p.x / this.size), Math.floor(p.y / this.size)];
    return [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => this.cells.get(this.key(i + x, j + y)) ?? [])).filter((q) => dist(q.p, p) <= r);
  }
}

/** 이름표: 동그라미와 그 가운데 글 */
interface Bubble {
  c: Vec2;
  r: number;
  text: string;
}
function bubblesOf(ink: Ink): Bubble[] {
  const labels = ink.labels.filter((l) => isAxisLabel(l.text));
  const rings = ink.bends.filter((b) => b.full);
  if (!labels.length || !rings.length) return [];
  const near = new Near<Label>(rings.reduce((m, r) => Math.max(m, r.r), 0) || 1);
  for (const l of labels) near.add(l.c, l);
  const out: Bubble[] = [];
  for (const { c, r } of rings) {
    const own = near.around(c, 0.45 * r).filter(({ v }) => v.h < 1.9 * r && v.h > 0.2 * r).sort((p, q) => dist(p.p, c) - dist(q.p, c))[0];
    if (own && !out.some((o) => dist(o.c, c) < 0.1 * r)) out.push({ c, r, text: own.v.text });
  }
  return out;
}

/** 축선들. 이름이 없는 것(축의 도면층에 놓였으나 이름표가 없음)도 답한다 */
export function axesOf(ink: Ink): Axis[] {
  const { mm } = ink;
  const bubbles = bubblesOf(ink);
  const reach = bubbles.reduce((m, b) => Math.max(m, b.r), 0) * 1.3 || 1 / mm;
  const heads = new Near<Bubble>(reach);
  for (const b of bubbles) heads.add(b.c, b);
  const ends = new Near<{ s: Stroke; end: 0 | 1 }>(Math.max(reach, 5 / mm));
  if (bubbles.length) for (const s of ink.strokes) (ends.add(s.a, { s, end: 0 }), ends.add(s.b, { s, end: 1 }));
  const tol = 2 / mm;
  /** 선의 끝 p에서 u로 뻗은 자리의 이름표. 꺾인 축은 이어진 짧은 선을 따라간다 */
  const headAt = (p: Vec2, u: Vec2, s: Stroke, hops: number): { text: string; more: number } | null => {
    // 붙은 축에서는 옆 축의 이름표도 걸린다: 끝이 테두리에 닿고 가운데를 바로 보는 것이 제 것이다
    let best: { text: string; more: number; off: number } | null = null;
    for (const { v: b } of heads.around(p, reach)) {
      const d = dist(p, b.c);
      const w = { x: b.c.x - p.x, y: b.c.y - p.y };
      const side = Math.abs(cross(u, w));
      if (d > 1.15 * b.r + tol || side > 0.2 * b.r + tol || (d > 0.3 * b.r && w.x * u.x + w.y * u.y < 0)) continue;
      const off = (Math.abs(d - b.r) + side) / b.r;
      if (!best || off < best.off) best = { text: b.text, more: Math.max(0, d + b.r), off };
    }
    if (best) return best;
    if (!hops) return null;
    for (const { v } of ends.around(p, tol)) {
      if (v.s === s || v.s.layer !== s.layer || dist(v.s.a, v.s.b) > 12 * reach) continue;
      const [from, to] = v.end ? [v.s.b, v.s.a] : [v.s.a, v.s.b];
      const got = headAt(to, dirOf(from, to), v.s, hops - 1);
      if (got) return { text: got.text, more: got.more + Math.max(0, (to.x - from.x) * u.x + (to.y - from.y) * u.y) };
    }
    return null;
  };
  const least = 1000 / mm;
  interface Found extends Axis {
    said: boolean;
    layer: string;
  }
  const found: Found[] = [];
  for (const s of ink.strokes) {
    const l = dist(s.a, s.b);
    const said = isAxisName(s.layer) || s.names.some(isAxisName);
    if (l < least || (!said && !bubbles.length)) continue;
    const u = dirOf(s.a, s.b);
    const [p, q] = [headAt(s.a, { x: -u.x, y: -u.y }, s, 2), headAt(s.b, u, s, 2)];
    if (!said && !p && !q) continue;
    if (p && q && p.text !== q.text && !said) continue;
    found.push({ name: (p ?? q)?.text ?? '', a: s.a, b: s.b, head: [p?.more ?? 0, q?.more ?? 0], on: [s.on], said, layer: s.layer });
  }
  // 축의 도면층이 있으면 이름표가 달린 다른 선(단면 기호 · 상세 표시)은 축이 아니다
  const own = found.filter((x) => x.said);
  return joined(own.length ? own : gridLike(found), tol);
}

/** 단위가 없는 도면에서 도면 단위 하나의 mm: 흔한 크기(mm)에 가장 가까워지는 것. 미터법으로 적힌 도면이면 인치와 피트는 보지 않는다 */
export function unitBySize(size: number, usual: number, metric: boolean): number {
  const far = (u: number): number => Math.abs(Math.log((size * u) / usual));
  return (metric ? [1, 10, 1000] : [1, 10, 1000, 25.4, 304.8]).reduce((m, u) => (far(u) < far(m) ? u : m), 1);
}
/** 이름표가 달린 가장 긴 축을 20 m쯤으로 보는 단위. 모형에는 평면이 여럿일 수 있어 전체의 크기로는 짐작할 수 없다 */
export function axisUnit(ink: Ink, metric: boolean): number {
  const long = axesOf({ ...ink, mm: 1000 }).reduce((m, x) => (x.name ? Math.max(m, dist(x.a, x.b)) : m), 0);
  return long ? unitBySize(long, 20_000, metric) : 1;
}

/** 축의 도면층을 말하는 이름이 없는 도면: 이름표가 달린 선이 둘 넘게 나란한 도면층의 것만. 단면 기호 하나는 축이 아니다 */
function gridLike<T extends Axis & { layer: string }>(list: T[]): T[] {
  const by = new Map<string, T[]>();
  for (const x of list) {
    const k = `${x.layer}\n${Math.round((((Math.atan2(x.b.y - x.a.y, x.b.x - x.a.x) % Math.PI) + Math.PI) % Math.PI) / 0.005) % 628}`;
    by.set(k, [...(by.get(k) ?? []), x]);
  }
  return [...by.values()].flatMap((l) => (new Set(l.map((x) => x.name)).size > 1 ? l : []));
}

/** 한 줄에 놓인 것을 하나로: 겹쳐 그린 것, 도면 밖에만 토막으로 그린 것 */
function joined(list: readonly Axis[], tol: number): Axis[] {
  const lines = list.map((x) => {
    let u = dirOf(x.a, x.b);
    const flip = u.x < -1e-9 || (Math.abs(u.x) <= 1e-9 && u.y < 0);
    if (flip) u = { x: -u.x, y: -u.y };
    const [a, b, head] = flip ? [x.b, x.a, [x.head[1], x.head[0]] as [number, number]] : [x.a, x.b, x.head];
    return { ...x, a, b, head, u };
  });
  const angles = lines.map((x) => Math.atan2(x.u.y, x.u.x));
  const order = lines.map((_, i) => i).sort((i, j) => angles[i]! - angles[j]!);
  const out: Axis[] = [];
  for (let k = 0; k < order.length; ) {
    const first = lines[order[k]!]!;
    const group: { x: (typeof lines)[number]; off: number; t0: number; t1: number }[] = [];
    // 방향이 같은 것들. 각은 1/1000 라디안까지 같다고 본다
    for (const a0 = angles[order[k]!]!; k < order.length && angles[order[k]!]! - a0 < 1e-3; k++) {
      const x = lines[order[k]!]!;
      const at = (p: Vec2): number => (p.x - first.a.x) * first.u.x + (p.y - first.a.y) * first.u.y;
      group.push({ x, off: cross(first.u, { x: x.a.x - first.a.x, y: x.a.y - first.a.y }), t0: at(x.a), t1: at(x.b) });
    }
    group.sort((p, q) => p.off - q.off || p.t0 - q.t0);
    for (let i = 0; i < group.length; ) {
      const row = [group[i++]!];
      while (i < group.length && group[i]!.off - row[0]!.off <= tol) row.push(group[i++]!);
      row.sort((p, q) => p.t0 - q.t0);
      let now: { a: Vec2; b: Vec2; t0: number; t1: number; head: [number, number]; name: string; on: Axis['on'][number][] } | null = null;
      const done = (): void => void (now && out.push({ name: now.name, a: now.a, b: now.b, head: now.head, on: now.on }));
      for (const { x, t0, t1 } of row) {
        // 사이가 떴으면, 마주 본 두 끝에 이름표가 없고 이름이 다르지 않을 때만 같은 축이다
        const same: boolean = !!now && (t0 <= now.t1 + tol || (!now.head[1] && !x.head[0])) && (!now.name || !x.name || now.name === x.name);
        if (!now || !same) {
          done();
          now = { a: x.a, b: x.b, t0, t1, head: [...x.head], name: x.name, on: [...x.on] };
          continue;
        }
        if (t1 > now.t1) [now.b, now.t1, now.head[1]] = [x.b, t1, x.head[1]];
        else if (Math.abs(t1 - now.t1) <= tol) now.head[1] = Math.max(now.head[1], x.head[1]);
        if (Math.abs(t0 - now.t0) <= tol) now.head[0] = Math.max(now.head[0], x.head[0]);
        now.name ||= x.name;
        now.on.push(...x.on);
      }
      done();
    }
  }
  return out;
}

/** 서로 만나는 축끼리 묶은 평면들. 이름이 있는 축이 가로와 세로로 둘씩은 있어야 자리를 고를 수 있다. 일의 양은 이름 있는 축의 짝의 수다(층 평면 50장에 축 20개씩이면 백만의 반) */
export function axisPlans(axes: readonly Axis[], mm: number): AxisPlan[] {
  const named = axes.filter((x) => x.name);
  const slack = 600 / mm;
  const up = named.map((_, i) => i);
  const top = (i: number): number => (up[i] === i ? i : (up[i] = top(up[i]!)));
  const dirs = named.map((x) => dirOf(x.a, x.b));
  for (let i = 0; i < named.length; i++)
    for (let j = i + 1; j < named.length; j++) {
      const k = cross(dirs[i]!, dirs[j]!);
      if (Math.abs(k) < 0.999) continue;
      const w = { x: named[j]!.a.x - named[i]!.a.x, y: named[j]!.a.y - named[i]!.a.y };
      const [s, t] = [cross(w, dirs[j]!) / k, cross(w, dirs[i]!) / k];
      if (s > -slack && s < dist(named[i]!.a, named[i]!.b) + slack && t > -slack && t < dist(named[j]!.a, named[j]!.b) + slack) up[top(i)] = top(j);
    }
  const groups = new Map<number, number[]>();
  named.forEach((_, i) => groups.set(top(i), [...(groups.get(top(i)) ?? []), i]));
  const plans = [...groups.values()].flatMap((own): AxisPlan[] => {
    const lead = dirs[own[0]!]!;
    const quarter = Math.PI / 2;
    const a = Math.atan2(lead.y, lead.x);
    const near = a - Math.round(a / quarter) * quarter;
    const angle = Math.abs(near) < 1e-9 ? 0 : near;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const [x, y]: [AxisPlan['x'], AxisPlan['y']] = [[], []];
    for (const i of own) {
      const { a: p, b: q } = named[i]!;
      const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      const flat = Math.abs(dirs[i]!.x * c + dirs[i]!.y * s) > 0.7;
      (flat ? y : x).push({ axis: named[i]!, at: flat ? -m.x * s + m.y * c : m.x * c + m.y * s });
    }
    for (const l of [x, y]) l.sort((p, q) => p.at - q.at);
    return x.length > 1 && y.length > 1 ? [{ angle, x, y }] : [];
  });
  // 읽는 차례: 위에서 아래로, 왼쪽에서 오른쪽으로
  const spot = (p: AxisPlan): Vec2 => ({ x: p.x[0]!.at, y: p.y.at(-1)!.at });
  return plans.sort((p, q) => {
    const [a, b] = [spot(p), spot(q)];
    const tall = Math.min(p.y.at(-1)!.at - p.y[0]!.at, q.y.at(-1)!.at - q.y[0]!.at);
    return Math.abs(a.y - b.y) > 0.5 * tall ? b.y - a.y : a.x - b.x;
  });
}

/** 축 넷을 두른 네모에 여유를 준 자리. 그 평면에 없는 이름이면 null */
export function axisRegion(plan: AxisPlan, [x1, x2, y1, y2]: readonly [string, string, string, string], margin: number): Corners | null {
  const of = (l: AxisPlan['x'], name: string): number | undefined => l.find((q) => q.axis.name === name)?.at;
  const [a, b, d, e] = [of(plan.x, x1), of(plan.x, x2), of(plan.y, y1), of(plan.y, y2)];
  if (a === undefined || b === undefined || d === undefined || e === undefined || a === b || d === e) return null;
  const [c, s] = plan.angle ? [Math.cos(plan.angle), Math.sin(plan.angle)] : [1, 0];
  return rectCorners(Math.min(a, b) - margin, Math.min(d, e) - margin, Math.max(a, b) + margin, Math.max(d, e) + margin).map(({ x, y }) => ({ x: x * c - y * s, y: x * s + y * c })) as Corners;
}
/** 축의 이름표까지 드는 여유: 바깥 축에서 이름표의 끝까지의 거리 가운데 가장 먼 것 */
export function headRoom(plan: AxisPlan): number {
  const [c, s] = [Math.cos(plan.angle), Math.sin(plan.angle)];
  const far = (l: AxisPlan['x'], to: AxisPlan['x'], n: Vec2): number =>
    l.reduce((m, { axis: { a, b, head } }) => {
      const [p, q] = [a.x * n.x + a.y * n.y, b.x * n.x + b.y * n.y];
      const [lo, hi] = p < q ? [p - head[0], q + head[1]] : [q - head[1], p + head[0]];
      return Math.max(m, to[0]!.at - lo, hi - to.at(-1)!.at);
    }, 0);
  return Math.max(far(plan.x, plan.y, { x: -s, y: c }), far(plan.y, plan.x, { x: c, y: s }));
}
