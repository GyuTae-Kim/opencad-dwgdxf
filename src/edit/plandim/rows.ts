/**
 * 평면 치수(PLANDIM — 802차)의 줄과 자리: 바깥 네 쪽마다 벽과 개구부 · 축 · 전체의 줄, 방마다의 가로와 세로. 화면과 도면을 모른다. 규칙은 모두 정한 것이다.
 *  - 한 쪽에서 보이는 면만 잰다: 튀어나온 벽 뒤에 가린 귀는 들지 않고, ㄴ자로 들어간 면은 든다. 개구부는 벽이 끊긴 두 끝이다
 *  - 세 줄은 같은 두 끝에서 시작하고 끝난다. 그래서 줄마다의 합이 전체와 같다
 *  - 끝을 벽의 가운데나 축으로 고르면 벽의 귀를 그 벽의 가운데나 벽 속을 지나는 축으로 옮긴다. 그 벽에 축이 없으면 바깥 면 그대로 재고 몇 곳인지 답한다
 *  - 읽지 못한 벽에 닿는 구간은 재지 않는다. 그 쪽의 맨 끝이 읽지 못한 벽이면 전체도 재지 않는다
 *  - 방은 가장 넓게 쓰이는 폭을 잰다. 문이나 창이 아니라 벽에 닿고, 글과 가구에 가장 적게 걸리는 자리에 놓는다
 */
import type { Vec2 } from '../../core/model';
import { type BoxTree, boxTree, climb } from '../pdfsnap';
import type { Axis } from './axes';
import { type Edge, type Frame, type PlanRead, type PlanRoom, SAME, SLIP, boundsOf, toDrawing, toPlan } from './walls';

export const SIDES = ['top', 'bottom', 'left', 'right'] as const;
export type Side = (typeof SIDES)[number];
export const ROWS = ['open', 'axis', 'all'] as const;
export type RowKey = (typeof ROWS)[number];
/** 벽의 귀를 어디까지 재는지: 바깥 면 · 벽의 가운데 · 축 */
export type Ends = 'face' | 'center' | 'axis';

/** 재는 점 하나 */
export interface Spot {
  /** 재는 방향의 자리(mm). 평면의 왼쪽에서 오른쪽, 아래에서 위 */
  u: number;
  /** 도면 좌표 */
  p: Vec2;
  /** 이을 것: 벽의 선(strokes의 차례)이나 축. 없으면 잇지 않는다 */
  wall?: number;
  axis?: Axis;
}
export interface Row {
  side: Side;
  key: RowKey;
  spots: Spot[];
  /** i와 i + 1 사이를 재지 않는다: 읽지 못한 벽이 있다 */
  skip: boolean[];
}
export interface SideRows {
  rows: Row[];
  /** 그 쪽 벽의 가장 바깥(평면 좌표. 가로로 재는 쪽은 y, 세로는 x) */
  base: number;
  /** 축이 없어 바깥 면으로 잰 귀의 수, 재지 않은 구간의 수 */
  bare: number;
  blind: number;
  axes: string[];
}

/** 쪽마다 그 쪽이 아래로 오게 돌린다 */
const TURN: Record<Side, (p: Vec2) => Vec2> = {
  bottom: (p) => p,
  right: (p) => ({ x: p.y, y: -p.x }),
  top: (p) => ({ x: -p.x, y: -p.y }),
  left: (p) => ({ x: -p.y, y: p.x }),
};
const BACK: Record<Side, (p: Vec2) => Vec2> = {
  bottom: (p) => p,
  right: (p) => ({ x: -p.y, y: p.x }),
  top: (p) => ({ x: -p.x, y: -p.y }),
  left: (p) => ({ x: p.y, y: -p.x }),
};
export const isFlat = (s: Side): boolean => s === 'top' || s === 'bottom';
/** 바깥쪽이 평면 좌표에서 커지는 쪽인지 */
export const outward = (s: Side): 1 | -1 => (s === 'top' || s === 'right' ? 1 : -1);

/** 아래에서 올려다본 겉: 왼쪽에서 오른쪽으로 */
interface Span {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  gap: number;
  bad: boolean;
  slope: number;
  /** 변의 두 끝이 높이로 어긋난 만큼 */
  rise: number;
}
function skyline(edges: readonly Edge[]): Span[] {
  const list = edges.flatMap(({ a, b, gap, bad }) => {
    const [p, q] = a.x <= b.x ? [a, b] : [b, a];
    // 거의 세운 변은 옆면이다: 1 ~ 2 mm 어긋나게 그린 것까지. 잘게 편 굽은 벽의 세운 토막은 옆면이 아니다(825차)
    return q.x - p.x > (bad ? 0 : Math.abs(q.y - p.y) > q.x - p.x ? SLIP : 0.5) ? [{ p, q, gap, bad, slope: (q.y - p.y) / (q.x - p.x) }] : [];
  });
  if (!list.length) return [];
  list.sort((m, n) => m.p.x - n.p.x);
  const xs = list.flatMap(({ p, q }) => [p.x, q.x]).sort((m, n) => m - n);
  const cuts = xs.filter((x, i) => !i || x - xs[i - 1]! > 1e-6);
  const out: Span[] = [];
  const rise = ({ p, q }: { p: Vec2; q: Vec2 }): number => Math.abs(q.y - p.y);
  let live: typeof list = [];
  for (let i = 0, k = 0; i + 1 < cuts.length; i++) {
    const [l, r] = [cuts[i]!, cuts[i + 1]!];
    const m = (l + r) / 2;
    while (k < list.length && list[k]!.p.x <= m) live.push(list[k++]!);
    live = live.filter((e) => e.q.x >= m);
    if (r - l < 0.5) continue;
    let low: (typeof list)[number] | null = null;
    let y = Infinity;
    for (const e of live) {
      const at = e.p.y + e.slope * (m - e.p.x);
      if (at < y) [low, y] = [e, at];
    }
    if (!low) continue;
    const at = (x: number): number => low!.p.y + low!.slope * (x - low!.p.x);
    const was = out.at(-1);
    // 재지 않는 굽은 벽은 토막의 기울기가 달라도 이어진 하나다: 토막마다 나누면 좁은 것이 버려진 틈을 잰다(825차)
    if (was?.bad && low.bad && was.gap === low.gap && l - was.x1 < SLIP) [was.x1, was.y1, was.rise] = [r, at(r), Math.max(was.rise, rise(low))];
    else if (was && l - was.x1 < 0.5 && was.gap === low.gap && was.bad === low.bad && Math.abs(was.y1 - at(l)) <= SLIP && (Math.abs(was.slope - low.slope) < 0.002 || (rise(low) <= SLIP && was.rise <= SLIP))) [was.x1, was.y1, was.rise] = [r, at(r), Math.max(was.rise, rise(low))];
    else out.push({ x0: l, x1: r, y0: at(l), y1: at(r), gap: low.gap, bad: low.bad, slope: low.slope, rise: rise(low) });
  }
  return out;
}

/** 재는 점의 바탕: 보이는 귀 하나. body = 그 귀의 벽이 어느 쪽에 있는지(0이면 개구부의 끝이나 꺾인 자리) */
interface Tip {
  x: number;
  y: number;
  body: -1 | 0 | 1;
}

export class PlanRows {
  private readonly walls: Map<Side, { tree: BoxTree; a: Vec2[]; b: Vec2[] }> = new Map();
  private readonly axes: { axis: Axis; a: Vec2; b: Vec2 }[];

  constructor(
    readonly read: PlanRead,
    axes: readonly Axis[],
    /** 벽의 선의 도면 좌표 */
    private readonly line: (at: number) => { a: Vec2; b: Vec2 },
  ) {
    this.axes = axes.map((axis) => ({ axis, a: toPlan(read.frame, axis.a), b: toPlan(read.frame, axis.b) }));
  }

  private get frame(): Frame {
    return this.read.frame;
  }

  /** 평면 좌표 p에 있는 벽의 끝점. 그린 점 그대로를 쓴다: 값이 끝자리까지 맞고, 벽을 고치면 따라간다 */
  private pin(p: Vec2): Pick<Spot, 'p' | 'wall'> {
    const { walls, tree } = this.read;
    const reach = SAME + 1;
    let best: { d: number; at: number; end: 'a' | 'b' } | null = null;
    let near: { d: number; at: number } | null = null;
    for (const i of climb(tree, (x0, y0, x1, y1) => x0 <= p.x + reach && x1 >= p.x - reach && y0 <= p.y + reach && y1 >= p.y - reach, Infinity)!.sort((m, n) => m - n)) {
      const w = walls[i]!;
      for (const end of ['a', 'b'] as const) {
        const d = Math.hypot(w[end].x - p.x, w[end].y - p.y);
        if (d <= reach && (!best || d < best.d - 1e-6)) best = { d, at: w.at, end };
      }
      const [dx, dy] = [w.b.x - w.a.x, w.b.y - w.a.y];
      const d = Math.abs(dx * (p.y - w.a.y) - dy * (p.x - w.a.x)) / Math.hypot(dx, dy);
      if (d <= 0.5 && (!near || d < near.d)) near = { d, at: w.at };
    }
    if (best) return { p: this.line(best.at)[best.end], wall: best.at };
    return { p: toDrawing(this.frame, p), ...(near ? { wall: near.at } : {}) };
  }

  private turned(side: Side): { tree: BoxTree; a: Vec2[]; b: Vec2[] } {
    let t = this.walls.get(side);
    if (!t) {
      const [a, b] = [this.read.walls.map((w) => TURN[side](w.a)), this.read.walls.map((w) => TURN[side](w.b))];
      const box = (i: number) => ({ minX: Math.min(a[i]!.x, b[i]!.x), minY: Math.min(a[i]!.y, b[i]!.y), maxX: Math.max(a[i]!.x, b[i]!.x), maxY: Math.max(a[i]!.y, b[i]!.y) });
      this.walls.set(side, (t = { a, b, tree: boxTree(a.length, box) }));
    }
    return t;
  }

  /** 귀에서 물러난 벽의 두께: 겉면 x에서 body 쪽으로 가장 가까운 나란한 면까지. 창으로 끊긴 데를 건너 4 m까지 본다 */
  private thick(side: Side, { x, y, body }: Tip): number | null {
    const { tree, a, b } = this.turned(side);
    const [far, tall] = [660, 4000];
    const own: [number, number][] = [];
    const rest: { d: number; lo: number; hi: number }[] = [];
    for (const i of climb(tree, (x0, y0, x1, y1) => x0 <= x + far && x1 >= x - far && y0 <= y + tall && y1 >= y, Infinity)!) {
      const [p, q] = [a[i]!, b[i]!];
      if (Math.abs(p.x - q.x) > Math.max(0.002 * Math.abs(p.y - q.y), SAME) || Math.abs(p.y - q.y) < 50) continue;
      const [lo, hi] = [Math.max(y, Math.min(p.y, q.y)), Math.min(y + tall, Math.max(p.y, q.y))];
      const d = ((p.x + q.x) / 2 - x) * body;
      if (Math.abs(d) <= SAME) own.push([lo, hi]);
      else if (d > 30 && d < far) rest.push({ d, lo, hi });
    }
    // 같은 거리의 면끼리 겉면과 마주 본 길이를 더한다
    const by = new Map<number, { d: number; l: number }>();
    for (const { d, lo, hi } of rest) {
      const l = own.reduce((s, [m, n]) => s + Math.max(0, Math.min(n, hi) - Math.max(m, lo)), 0);
      const k = Math.round(d / SLIP);
      const had = by.get(k) ?? by.get(k - 1) ?? by.get(k + 1);
      if (had) had.l += l;
      else by.set(k, { d, l });
    }
    const list = [...by.values()].filter((q) => q.l > 40).sort((p, q) => p.d - q.d);
    const most = list.reduce((m, q) => Math.max(m, q.l), 0);
    return list.find((q) => q.l >= 0.4 * most)?.d ?? null;
  }

  /** 한 쪽의 줄들. on = 켠 줄 */
  side(side: Side, ends: Ends, on: Readonly<Record<RowKey, boolean>>): SideRows {
    const turn = TURN[side];
    const none: SideRows = { rows: [], base: 0, bare: 0, blind: 0, axes: [] };
    const edges = this.read.rims.flat().map((e) => ({ ...e, a: turn(e.a), b: turn(e.b) }));
    // 그리다 어긋난 몇 mm의 틈으로 들여다보이는 것은 면이 아니다
    const spans = skyline(edges).filter((s) => s.x1 - s.x0 > SLIP);
    if (!spans.length) return none;
    const base = Math.min(...boundsOf(edges).slice(1, 2));
    const loose = this.read.doubts.filter((d) => d.why === 'loose').map((d) => turn(d.at));
    // 열린 선의 옆으로 들여다보이는 면은 믿을 수 없다
    spans.forEach((s, i) => {
      const next = spans[i + 1];
      if (!next || Math.abs(s.y1 - next.y0) <= SLIP) return;
      const y = Math.min(s.y1, next.y0);
      if (loose.some((q) => Math.hypot(q.x - s.x1, q.y - y) < 10)) (s.y1 > next.y0 ? s : next).bad = true;
    });
    const axes = this.axes
      .flatMap(({ axis, a, b }) => {
        const [p, q] = [turn(a), turn(b)];
        if (Math.abs(p.x - q.x) > 0.002 * Math.abs(p.y - q.y)) return [];
        const [low, high] = [Math.min(p.y, q.y), Math.max(p.y, q.y)];
        // 이 쪽으로 나온 축만. 이름표가 없는 것은 뚜렷이 나온 것만
        return low <= base + (axis.name ? 50 : -300) && high > base ? [{ axis, x: (p.x + q.x) / 2 }] : [];
      })
      .sort((p, q) => p.x - q.x || +!p.axis.name - +!q.axis.name)
      .filter((x, i, l) => !i || x.x - l[i - 1]!.x > SAME);

    const tips: Tip[] = [];
    spans.forEach((s, i) => {
      const was = spans[i - 1];
      const apart = !was || s.x0 - was.x1 > SLIP;
      if (was && apart) tips.push({ x: was.x1, y: was.y1, body: was.gap < 0 ? -1 : 0 });
      if (apart) tips.push({ x: s.x0, y: s.y0, body: s.gap < 0 ? 1 : 0 });
      else if (Math.abs(was.y1 - s.y0) <= SLIP) tips.push({ x: s.x0, y: Math.min(s.y0, was.y1), body: 0 });
      else tips.push(was.y1 < s.y0 ? { x: s.x0, y: was.y1, body: was.gap < 0 ? -1 : 0 } : { x: s.x0, y: s.y0, body: s.gap < 0 ? 1 : 0 });
    });
    const end = spans.at(-1)!;
    tips.push({ x: end.x1, y: end.y1, body: end.gap < 0 ? -1 : 0 });

    let bare = 0;
    const back = BACK[side];
    interface Got extends Spot {
      x: number;
    }
    const spotAt = (t: Tip): Got => {
      if (ends !== 'face' && t.body) {
        const w = this.thick(side, t);
        if (ends === 'axis') {
          const [lo, hi] = [Math.min(t.x, t.x + t.body * (w ?? 400)) - SAME, Math.max(t.x, t.x + t.body * (w ?? 400)) + SAME];
          const mid = t.x + (t.body * (w ?? 400)) / 2;
          const own = axes.filter((a) => a.x >= lo && a.x <= hi).sort((p, q) => Math.abs(p.x - mid) - Math.abs(q.x - mid))[0];
          if (own) return this.onAxis(own, base, back);
          bare++;
        } else if (w !== null) {
          const x = t.x + (t.body * w) / 2;
          return { x, u: 0, p: toDrawing(this.frame, back({ x, y: t.y })) };
        } else bare++;
      }
      const got = this.pin(back({ x: t.x, y: t.y }));
      return { x: turn(toPlan(this.frame, got.p)).x, u: 0, ...got };
    };
    const spots = tips.map(spotAt).sort((p, q) => p.x - q.x);
    const [head, tail] = [spots[0]!, spots.at(-1)!];
    if (tail.x - head.x < 2 * SLIP) return none;
    /** 두 끝은 그대로 두고, 가까이 붙은 것은 하나로 */
    const thin = (list: readonly Got[]): Got[] => {
      const out: Got[] = [head];
      for (const s of list) if (s.x - out.at(-1)!.x > SLIP && tail.x - s.x > SLIP) out.push(s);
      return [...out, tail];
    };
    const blind = spans.filter((s) => s.bad);
    const [lost0, lost1] = [spans[0]!.bad, end.bad];
    const cut = (list: readonly Got[]): boolean[] => list.slice(1).map((s, i) => blind.some((b) => Math.min(b.x1, s.x) - Math.max(b.x0, list[i]!.x) > SLIP));
    const flat = isFlat(side);
    const made = (key: RowKey, list: Got[]): Row => {
      const own = list.map(({ x, ...s }): Spot => ({ ...s, u: ((q) => (flat ? q.x : q.y))(back({ x, y: 0 })) }));
      const skip = key === 'open' ? cut(list) : key === 'all' ? [lost0 || lost1] : list.slice(1).map((_, i) => (!i && lost0) || (i === list.length - 2 && lost1));
      return own[0]!.u > own.at(-1)!.u ? { side, key, spots: own.reverse(), skip: skip.reverse() } : { side, key, spots: own, skip };
    };
    const inside = axes.filter((a) => a.x - head.x > SLIP && tail.x - a.x > SLIP);
    const [open, line] = [thin(spots), thin(inside.map((a) => this.onAxis(a, base, back)))];
    const rows = [
      // 다음 줄과 같은 줄은 넣지 않는다
      ...(on.open && !(on.all && open.length === 2) && !(on.axis && line.length > 2 && open.length === line.length && open.every((x, i) => Math.abs(x.x - line[i]!.x) <= SLIP)) ? [made('open', open)] : []),
      ...(on.axis && (line.length > 2 || (!on.all && ends === 'axis' && !!head.axis && !!tail.axis)) ? [made('axis', line)] : []),
      ...(on.all ? [made('all', [head, tail])] : []),
    ].filter((r) => r.skip.some((x) => !x));
    const names = [...(head.axis ? [head.axis] : []), ...inside.map((a) => a.axis), ...(tail.axis ? [tail.axis] : [])].map((a) => a.name || '-');
    return { rows, base: isFlat(side) ? back({ x: 0, y: base }).y : back({ x: 0, y: base }).x, bare: ends === 'face' ? 0 : bare, blind: rows.reduce((n, r) => n + r.skip.filter(Boolean).length, 0), axes: flat && side === 'bottom' ? names : side === 'right' ? names : [...names].reverse() };
  }

  /** 축 위의 점: 그 쪽 벽의 바깥 면 높이에서 */
  private onAxis({ axis, x }: { axis: Axis; x: number }, base: number, back: (p: Vec2) => Vec2): Spot & { x: number } {
    const q = toDrawing(this.frame, back({ x, y: base }));
    // 그린 선 위로 옮긴다
    const [d, w] = [{ x: axis.b.x - axis.a.x, y: axis.b.y - axis.a.y }, { x: q.x - axis.a.x, y: q.y - axis.a.y }];
    const t = (w.x * d.x + w.y * d.y) / (d.x * d.x + d.y * d.y);
    const p = { x: axis.a.x + t * d.x, y: axis.a.y + t * d.y };
    return { x, u: 0, p, axis };
  }
}

// --- 방 안 ------------------------------------------------------------------------------

/** 방 하나의 치수 하나. at = 치수선의 자리(평면 좌표. 가로로 재는 것은 y, 세로는 x) */
export interface Across {
  room: number;
  flat: boolean;
  spots: [Spot, Spot];
  at: number;
}
export interface Clutter {
  /** 치수가 비켜 갈 것의 상자들(평면 좌표) */
  boxes: readonly { minX: number; minY: number; maxX: number; maxY: number; heavy: boolean }[];
}

/** 방의 가로나 세로에서 가장 넓게 쓰이는 폭과, 그 폭인 구간들 */
function widest(room: PlanRoom, flat: boolean): { u0: number; u1: number; at: [number, number][] } | null {
  const T = (p: Vec2): Vec2 => (flat ? p : { x: p.y, y: p.x });
  const edges = room.edges.map((e) => ({ ...e, a: T(e.a), b: T(e.b) }));
  const ys = edges.flatMap((e) => [e.a.y, e.b.y]).sort((p, q) => p - q);
  const cuts = ys.filter((y, i) => !i || y - ys[i - 1]! > SAME);
  const found = new Map<string, { u0: number; u1: number; all: number; at: [number, number][] }>();
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [lo, hi] = [cuts[i]!, cuts[i + 1]!];
    const m = (lo + hi) / 2;
    const hits = edges
      .flatMap((e) => ((e.a.y > m) !== (e.b.y > m) ? [{ x: e.a.x + ((m - e.a.y) / (e.b.y - e.a.y)) * (e.b.x - e.a.x), e, up: Math.abs(e.a.x - e.b.x) <= Math.max(0.002 * Math.abs(e.a.y - e.b.y), SLIP) }] : []))
      .sort((p, q) => p.x - q.x);
    for (let k = 0; k + 1 < hits.length; k += 2) {
      const [p, q] = [hits[k]!, hits[k + 1]!];
      if (!p.up || !q.up || p.e.bad || q.e.bad || q.x - p.x < 500 - SAME) continue;
      const key = [...found].find(([, v]) => Math.abs(v.u0 - p.x) <= SLIP && Math.abs(v.u1 - q.x) <= SLIP)?.[0] ?? `${p.x},${q.x}`;
      const had = found.get(key) ?? { u0: p.x, u1: q.x, all: 0, at: [] };
      had.all += hi - lo;
      if (p.e.gap < 0 && q.e.gap < 0) had.at.push([lo, hi]);
      found.set(key, had);
    }
  }
  const best = [...found.values()].filter((v) => v.at.length).sort((p, q) => q.all - p.all || q.u1 - q.u0 - (p.u1 - p.u0))[0];
  return best ?? null;
}

/** 방마다의 가로와 세로. tall = 글자 높이(mm), wideOf = 그 길이를 적은 글의 폭 */
export function roomRows(read: PlanRead, clutter: Clutter, tall: number, wideOf: (long: number) => number): { list: Across[]; missed: number[] } {
  const { boxes } = clutter;
  const tree = boxTree(boxes.length, (i) => boxes[i]!);
  const [list, missed]: [Across[], number[]] = [[], []];
  /** 앞서 놓은 치수의 글들. 좁은 방의 글은 옆방까지 나간다 */
  const taken: { minX: number; minY: number; maxX: number; maxY: number }[] = [];
  read.rooms.forEach((r, room) => {
    let done = 0;
    const upright = widest(r, false);
    for (const flat of [true, false]) {
      const w = widest(r, flat);
      if (!w) continue;
      const b = boundsOf(r.edges);
      const [low, high] = flat ? [b[1], b[3]] : [b[0], b[2]];
      const pad = 1.6 * tall;
      const wide = wideOf(w.u1 - w.u0);
      const other = upright ? wideOf(upright.u1 - upright.u0) : 0;
      const want = low + 0.3 * (high - low);
      const levels = w.at.flatMap(([lo, hi]) => {
        const [p, q] = hi - lo > 2.6 * pad ? [lo + pad, hi - pad] : [(lo + hi) / 2, (lo + hi) / 2];
        const n = Math.max(1, Math.min(24, Math.ceil((q - p) / tall)));
        return Array.from({ length: n + (q > p ? 1 : 0) }, (_, i) => p + ((q - p) * i) / n);
      });
      if (!levels.length) continue;
      const mid = (w.u0 + w.u1) / 2;
      const cost = (v: number): number => {
        // 줄과 그 위의 글이 지나는 띠. 글의 자리에 걸리는 것이 더 나쁘다
        const line = flat ? { minX: w.u0 + 20, maxX: w.u1 - 20, minY: v - 0.2 * tall, maxY: v + 0.2 * tall } : { minX: v - 0.2 * tall, maxX: v + 0.2 * tall, minY: w.u0 + 20, maxY: w.u1 - 20 };
        const text = flat ? { minX: mid - wide / 2, maxX: mid + wide / 2, minY: v, maxY: v + 1.8 * tall } : { minX: v - 1.8 * tall, maxX: v, minY: mid - wide / 2, maxY: mid + wide / 2 };
        const meet = (m: typeof line, n: typeof line): boolean => m.minX < n.maxX && n.minX < m.maxX && m.minY < n.maxY && n.minY < m.maxY;
        let c = Math.abs(v - want) / (high - low);
        // 세로 치수의 글은 방의 가운데 높이에 놓인다: 좁은 방에서는 비켜 준다
        if (flat && upright && Math.abs(v + 0.9 * tall - (upright.u0 + upright.u1) / 2) < other / 2 + 0.9 * tall) c += w.u1 - w.u0 < 2 * wide + 4 * tall ? 50 : 0.5;
        const hull = { minX: Math.min(line.minX, text.minX), minY: Math.min(line.minY, text.minY), maxX: Math.max(line.maxX, text.maxX), maxY: Math.max(line.maxY, text.maxY) };
        for (const i of climb(tree, (x0, y0, x1, y1) => x0 < hull.maxX && x1 > hull.minX && y0 < hull.maxY && y1 > hull.minY, Infinity)!) c += (meet(text, boxes[i]!) ? (boxes[i]!.heavy ? 40 : 12) : 0) + (meet(line, boxes[i]!) ? (boxes[i]!.heavy ? 20 : 4) : 0);
        for (const t of taken) c += (meet(text, t) ? 60 : 0) + (meet(line, t) ? 30 : 0);
        return c;
      };
      const at = levels.map((v) => ({ v, c: cost(v) })).sort((p, q) => p.c - q.c || p.v - q.v)[0]!.v;
      taken.push(flat ? { minX: mid - wide / 2, maxX: mid + wide / 2, minY: at, maxY: at + 1.8 * tall } : { minX: at - 1.8 * tall, maxX: at, minY: mid - wide / 2, maxY: mid + wide / 2 });
      const spot = (u: number): Spot => onFace(read, flat ? { x: u, y: at } : { x: at, y: u }, u);
      list.push({ room, flat, spots: [spot(w.u0), spot(w.u1)], at });
      done++;
    }
    if (done < 2) missed.push(room);
  });
  return { list, missed };
}

/** 벽 면 위의 점과 그 벽 */
function onFace({ frame, walls, tree }: PlanRead, p: Vec2, u: number): Spot {
  const hit = climb(tree, (x0, y0, x1, y1) => x0 <= p.x + SAME && x1 >= p.x - SAME && y0 <= p.y + SAME && y1 >= p.y - SAME, Infinity)!
    .map((i) => walls[i]!)
    .map((w) => {
      const [dx, dy] = [w.b.x - w.a.x, w.b.y - w.a.y];
      const t = ((p.x - w.a.x) * dx + (p.y - w.a.y) * dy) / (dx * dx + dy * dy);
      return { w, t, d: Math.hypot(w.a.x + t * dx - p.x, w.a.y + t * dy - p.y) };
    })
    .filter(({ t, d }) => t >= 0 && t <= 1 && d <= SAME)
    .sort((m, n) => m.d - n.d || m.w.at - n.w.at)[0];
  return { u, p: toDrawing(frame, p), ...(hit ? { wall: hit.w.at } : {}) };
}

/** 치수가 비켜 갈 것: 벽이 아닌 선과 글 */
export function clutterOf(frame: Frame, strokes: readonly { a: Vec2; b: Vec2 }[], bends: readonly { pts: readonly Vec2[] }[], labels: readonly { corners: readonly Vec2[] }[]): Clutter {
  const box = (pts: readonly Vec2[], heavy: boolean) => pts.map((p) => toPlan(frame, p)).reduce((b, p) => ({ minX: Math.min(b.minX, p.x), minY: Math.min(b.minY, p.y), maxX: Math.max(b.maxX, p.x), maxY: Math.max(b.maxY, p.y), heavy }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, heavy });
  return { boxes: [...strokes.map((s) => box([s.a, s.b], false)), ...bends.map((b) => box(b.pts, false)), ...labels.map((l) => box(l.corners, true))] };
}
