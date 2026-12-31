/**
 * 전기 평면에서 배선을 따라가 회로를 가른다(CIRCUITS — 822차). 선을 길로 읽는 것은 배관 · 배선 수량의 셈(edit/runs/net.ts)이고, 여기서는 그 선이 어느 기구와 분전반에 닿는지로 묶는다. 화면을 모른다. 모두 mm
 * AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다(AutoCAD Electrical은 회로를 사람이 적는다)
 *  - 선의 끝이 기구의 둘레 안이나 reach 안에서 끝났으면 닿은 것이다. 겹친 기구면 둘레가 작은 것. 꺾이거나 갈라진 데가 둘레 안에 있으면, 한가운데이거나 거기서 끝난 선이 없는 기구일 때 닿은 것이다. 끝나지 않고 지나는 선은, 아무 선의 끝도 닿지 않은 기구의 한가운데를 지날 때만 닿은 것이다
 *  - 기구와 스위치는 배선을 잇고, 분전반은 잇지 않는다: 분전반에서 나간 선마다 다른 회로다
 *  - 기구를 담은 블록(책상 속의 콘센트)의 겉에 닿은 선은 reach 안에 속의 기구가 있으면 그것에, 없으면 속의 모두에 닿은 것이다(823차)
 *  - 한 줄에 놓인 두 끝의 틈을 이은 것(bridge)은 그 끝이 기구나 분전반에 닿았으면 쓰지 않는다: 거기서 끝난 선이다
 *  - 엇갈리기만 한 두 선은 이어지지 않았고, 칠한 점이 찍힌 자리의 선들은 이어졌다
 * 일의 양: 끝마다 둘레의 칸에 든 기구만 보고, 분전반에서 가장 가까운 길은 묶음마다 선의 수 × 로그
 */
import type { Vec2 } from '../../core/model';
import { Grid, cross, far, sub, toSeg, unit } from '../runs/plane';

export interface Thing {
  at: Vec2;
  /** 볼록한 둘레(반시계). 점 하나나 둘이어도 된다 */
  hull: readonly Vec2[];
  /** 분전반이면 배선을 잇지 않는다 */
  panel: boolean;
  /** 속에 든 기구를 하나씩 세는 블록이면 그 기구들(823차). 이 블록은 기구가 아니고, 여기에 닿은 선은 속의 기구들에 닿은 것이다 */
  holds?: readonly number[];
}
export interface Line {
  /** 두 끝의 마디 */
  ends: readonly [number, number];
  pts: readonly Vec2[];
  len: number;
  size: string;
  bridge: boolean;
}
/** 분전반에서 기구까지: 길이와, 굵기마다의 길이 */
export interface Way {
  len: number;
  legs: { size: string; len: number }[];
}
export interface Bunch {
  /** 분전반이 아닌 것들 */
  things: number[];
  lines: number[];
  /** 그린 선의 길이의 합. 기구의 가운데까지의 몫은 들지 않는다 */
  long: number;
  /** 닿은 분전반과, 거기 닿은 자리들 */
  panels: { panel: number; at: { p: Vec2; line: number }[] }[];
  /** 분전반마다 기구까지의 가장 짧은 길 */
  ways: Map<number, Map<number, Way>>;
  /** 분전반에 두 선 넘게 닿았을 때, 빼면 그 선들이 갈라지는 기구: 두 회로가 여기서 이어졌을 수 있다 */
  links: number[];
}
export interface NetRead {
  bunches: Bunch[];
  /** 어느 선도 닿지 않은 것들과, 그 가운데 가장자리를 스치는 선이 있는 것 */
  lone: { i: number; near: boolean }[];
  /** 다른 묶음의 선이 끝나지 않고 가운데를 지나는 기구 */
  crossed: number[];
}
export interface NetOpt {
  /** 기구에서 이만큼 안에서 끝난 선은 닿은 것이다 */
  reach: number;
  /** 칠한 점들 */
  dots?: readonly { c: Vec2; r: number }[];
}
/** 끝이 선의 가운데에 닿은 것으로 보는 거리. 선을 읽는 셈과 같다 */
const TOUCH = 6;

/** 볼록한 둘레에서 점까지. 안이면 0 */
export function gapTo(hull: readonly Vec2[], p: Vec2): number {
  if (hull.length < 2) return hull[0] ? far(hull[0], p) : Infinity;
  let best = Infinity;
  let inside = hull.length > 2;
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length]!;
    if (cross(sub(b, a), sub(p, a)) < 0) inside = false;
    best = Math.min(best, toSeg(p, a, b).d);
  });
  return inside ? 0 : best;
}
/** 볼록한 둘레. 반시계 */
export function hullOf(pts: readonly Vec2[]): Vec2[] {
  const l = [...pts].sort((a, b) => a.x - b.x || a.y - b.y).filter((p, i, all) => !i || far(p, all[i - 1]!) > 1e-6);
  if (l.length < 3) return l;
  const half = (list: readonly Vec2[]): Vec2[] => {
    const out: Vec2[] = [];
    for (const p of list) {
      while (out.length > 1 && cross(sub(out.at(-1)!, out.at(-2)!), sub(p, out.at(-2)!)) <= 1e-9) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(l), ...half(l.reverse())];
}
const areaOf = (h: readonly Vec2[]): number => h.reduce((n, p, i) => n + cross(p, h[(i + 1) % h.length]!), 0) / 2;
/** 둘레의 가운데(상자의) */
export const middle = (h: readonly Vec2[]): Vec2 => ((b) => ({ x: (b[0]! + b[2]!) / 2, y: (b[1]! + b[3]!) / 2 }))(h.reduce((b, p) => [Math.min(b[0]!, p.x), Math.min(b[1]!, p.y), Math.max(b[2]!, p.x), Math.max(b[3]!, p.y)], [Infinity, Infinity, -Infinity, -Infinity]));
/** 가운데에서 이 안을 지나는 선은 기구의 한가운데를 지난다 */
const coreOf = (h: readonly Vec2[], c: Vec2): number => (h.length < 3 ? 10 : Math.max(10, 0.35 * h.reduce((m, a, i) => Math.min(m, toSeg(c, a, h[(i + 1) % h.length]!).d), Infinity)));

/** 꺾은선에서 점에 가장 가까운 자리: 떨어진 거리와, 처음부터 잰 몫 */
function onLine(pts: readonly Vec2[], p: Vec2): { d: number; t: number; at: Vec2 } {
  let [all, best] = [0, { d: Infinity, s: 0, at: pts[0]! }];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!];
    const l = far(a, b);
    const { d, t } = toSeg(p, a, b);
    if (d < best.d) best = { d, s: all + t * l, at: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t } };
    all += l;
  }
  return { d: best.d, t: all ? best.s / all : 0, at: best.at };
}

/** 선의 끝마다 닿은 기구. 분전반도 */
function contactsOf(things: readonly Thing[], lines: readonly Line[], reach: number): { at: (Vec2 | undefined)[]; deg: number[]; hit: number[] } {
  const at: (Vec2 | undefined)[] = [];
  const deg: number[] = [];
  /** 마디에서 나가는 쪽들 */
  const outs: Vec2[][] = [];
  for (const l of lines)
    [l.pts[0]!, l.pts.at(-1)!].forEach((p, k) => {
      const n = l.ends[k as 0 | 1];
      at[n] ??= p;
      deg[n] = (deg[n] ?? 0) + (l.bridge ? 0 : 1);
      if (!l.bridge) (outs[n] ??= []).push(unit(sub(k ? l.pts.at(-2)! : l.pts[1]!, p)));
    });
  const size = Math.max(500, 4 * reach);
  const g = new Grid<number>(size);
  const area = things.map((t) => Math.abs(areaOf(t.hull)));
  things.forEach((t, i) => rowsOf(t.hull, reach, size).forEach(([p, q]) => g.put(i, p, q)));
  const find = (p: Vec2, most: number): number => {
    let best = { i: -1, d: Infinity, a: Infinity };
    for (const i of g.near(p, p)) {
      const d = gapTo(things[i]!.hull, p);
      if (d > most) continue;
      if (d < best.d - 1e-6 || (d < best.d + 1e-6 && area[i]! < best.a)) best = { i, d, a: area[i]! };
    }
    return best.i;
  };
  /** 겉 블록에 닿았으면 그 곁의 속의 기구 */
  const inner = (i: number, p: Vec2): number => (things[i]?.holds ?? []).reduce((m, k) => ((d) => (d <= reach && d < m.d - 1e-6 ? { i: k, d } : m))(gapTo(things[k]!.hull, p)), { i, d: Infinity }).i;
  const hit = at.map((p, n) => (p && deg[n] === 1 ? inner(find(p, reach), p) : -1));
  const ended = new Set(hit);
  things.forEach((t, i) => t.holds?.some((k) => ended.has(k)) && ended.add(i));
  at.forEach((p, n) => {
    if (!p || !(deg[n]! > 1)) return;
    const i = find(p, 1e-6);
    if (i < 0) return;
    const [a, b] = outs[n]!;
    // 곧게 이어 그린 마디는 꺾인 데가 아니다: 지나가는 선이다
    const straight = deg[n] === 2 && a!.x * b!.x + a!.y * b!.y < -0.996;
    const c = middle(things[i]!.hull);
    if (straight ? false : (!things[i]!.holds && far(p, c) <= coreOf(things[i]!.hull, c)) || !ended.has(i)) hit[n] = i;
  });
  return { at, deg, hit };
}
/** 둘레의 상자를 칸의 크기마다 가로지르는 줄들: 큰 기구도 지나는 칸이 빠지지 않는다 */
function rowsOf(hull: readonly Vec2[], more: number, size: number): [Vec2, Vec2][] {
  const [x0, y0, x1, y1] = hull.reduce((m, p) => [Math.min(m[0], p.x), Math.min(m[1], p.y), Math.max(m[2], p.x), Math.max(m[3], p.y)] as [number, number, number, number], [Infinity, Infinity, -Infinity, -Infinity] as [number, number, number, number]);
  if (!Number.isFinite(x0)) return [];
  const n = Math.ceil((y1 - y0 + 2 * more) / size);
  return Array.from({ length: n + 1 }, (_, i) => ((y) => [{ x: x0 - more, y }, { x: x1 + more, y }] as [Vec2, Vec2])(y0 - more + ((y1 - y0 + 2 * more) * i) / Math.max(1, n)));
}
/** 배선의 끝이 닿은 것들의 차례: 도면의 어느 블록이 기구인지 짐작한다 */
export const touched = (things: readonly Thing[], lines: readonly Line[], reach: number): Set<number> => new Set(contactsOf(things, lines, reach).hit.flatMap((i) => (i < 0 ? [] : (things[i]!.holds ?? [i]))));

interface Arc {
  to: number;
  len: number;
  size: string;
  line: number;
}
/** 차례가 작은 것부터 꺼내는 더미 */
class Heap {
  private readonly l: { d: number; n: number }[] = [];
  get size(): number {
    return this.l.length;
  }
  push(d: number, n: number): void {
    const { l } = this;
    let i = l.push({ d, n }) - 1;
    for (let up; i && l[(up = (i - 1) >> 1)]!.d > l[i]!.d; i = up) [l[up], l[i]] = [l[i]!, l[up]!];
  }
  pop(): { d: number; n: number } {
    const { l } = this;
    const top = l[0]!;
    const last = l.pop()!;
    if (l.length) {
      l[0] = last;
      for (let i = 0; ; ) {
        const [a, b] = [2 * i + 1, 2 * i + 2];
        const m = b < l.length && l[b]!.d < l[a]!.d ? b : a;
        if (m >= l.length || l[m]!.d >= l[i]!.d) break;
        [l[m], l[i]] = [l[i]!, l[m]!];
        i = m;
      }
    }
    return top;
  }
}

export function readNet(things: readonly Thing[], all: readonly Line[], { reach, dots = [] }: NetOpt): NetRead {
  const { at, deg, hit } = contactsOf(things, all, reach);
  // 틈을 이은 것: 끝이 기구나 분전반에 닿았으면 거기서 끝난 선이다
  const lines = all.map((l, i) => ({ ...l, i })).filter((l) => !l.bridge || (hit[l.ends[0]]! < 0 && hit[l.ends[1]]! < 0));
  const centre = things.map((t) => middle(t.hull));
  const cell = Math.max(500, 4 * reach);
  const lg = new Grid<(typeof lines)[number]>(cell);
  for (const l of lines) l.pts.slice(1).forEach((q, i) => lg.put(l, l.pts[i]!, q));
  let n = at.length;
  /** 선마다 가운데에서 나눌 자리들: 처음부터의 몫과 새 마디 */
  const cuts = new Map<number, { t: number; n: number }[]>();
  const pos = [...at];
  const cut = (l: (typeof lines)[number], t: number, p: Vec2): number => {
    if (t * l.len < 1e-6) return l.ends[0];
    if ((1 - t) * l.len < 1e-6) return l.ends[1];
    pos[n] = p;
    ((c) => (c ? void c.push({ t, n }) : void cuts.set(l.i, [{ t, n }])))(cuts.get(l.i));
    return n++;
  };
  const same: [number, number][] = [];
  // 호나 굽은 선의 가운데에 닿은 끝: 곧은 선은 선을 읽을 때 나뉘었다
  pos.slice().forEach((p, node) => {
    if (!p || deg[node] !== 1 || hit[node]! >= 0) return;
    for (const l of lg.near(p, p)) {
      if (l.pts.length < 3 || l.ends.includes(node)) continue;
      const o = onLine(l.pts, p);
      if (o.d <= TOUCH) same.push([node, cut(l, o.t, o.at)]);
    }
  });
  for (const { c, r } of dots) {
    // 점은 엇갈린 자리에 찍는다: 점의 가장자리에 걸린 옆 선은 아니다
    const near = [...lg.near({ x: c.x - r, y: c.y - r }, { x: c.x + r, y: c.y + r })].map((l) => ({ l, o: onLine(l.pts, c) })).filter(({ o }) => o.d <= Math.max(0.35 * r, TOUCH));
    const nodes = near.map(({ l, o }) => cut(l, o.t, o.at));
    nodes.slice(1).forEach((x) => same.push([nodes[0]!, x]));
  }
  // --- 기구에 닿은 자리 ----------------------------------------------------------------
  const joins: { thing: number; n: number }[] = [];
  const has = new Set<number>();
  /** 겉 블록이면 속의 것들에 */
  const touch = (i: number, node: number): void => [i, ...(things[i]!.holds ?? [])].forEach((k) => (has.add(k), things[k]!.holds || joins.push({ thing: k, n: node })));
  hit.forEach((i, node) => i >= 0 && touch(i, node));
  things.forEach((t, i) => t.holds?.some((k) => has.has(k)) && has.add(i));
  const [passing, grazed] = [[] as { thing: number; line: number }[], new Set<number>()];
  const late: { i: number; n: number }[] = [];
  things.forEach((t, i) => {
    const c = centre[i]!;
    const core = coreOf(t.hull, c);
    for (const l of new Set(rowsOf(t.hull, 0, cell).flatMap(([p, q]) => [...lg.near(p, q)]))) {
      if (l.bridge || l.ends.some((e) => hit[e] === i)) continue;
      const o = onLine(l.pts, c);
      if (o.d > core) {
        if (gapTo(t.hull, o.at) <= reach) grazed.add(i);
      } else if (has.has(i)) t.holds || passing.push({ thing: i, line: l.i });
      else late.push({ i, n: cut(l, o.t, o.at) });
    }
  });
  for (const { i, n: node } of late) if (!things[i]!.holds?.some((k) => late.some((x) => x.i === k))) touch(i, node);
  // --- 그물 ---------------------------------------------------------------------------
  /** 기구의 마디는 뒤에 붙는다 */
  const base = n;
  const net: Arc[][] = Array.from({ length: base + things.length }, () => []);
  const join = (a: number, b: number, len: number, size: string, line: number): void => {
    net[a]!.push({ to: b, len, size, line });
    net[b]!.push({ to: a, len, size, line });
  };
  const sizeAt = new Map<number, string>();
  for (const l of lines) {
    let [was, t0] = [l.ends[0], 0];
    for (const c of [...(cuts.get(l.i) ?? []).sort((a, b) => a.t - b.t), { t: 1, n: l.ends[1] }]) {
      join(was, c.n, (c.t - t0) * l.len, l.size, l.i);
      for (const x of [was, c.n]) if (l.size || !sizeAt.has(x)) sizeAt.set(x, l.size);
      [was, t0] = [c.n, c.t];
    }
  }
  for (const [a, b] of same) join(a, b, 0, sizeAt.get(a) ?? '', -1);
  const starts = new Map<number, { panel: number; n: number }[]>();
  const feeds: { panel: number; n: number }[] = [];
  for (const { thing, n: node } of joins)
    if (things[thing]!.panel) feeds.push({ panel: thing, n: node });
    else join(node, base + thing, far(pos[node]!, centre[thing]!), sizeAt.get(node) ?? '', -1);
  // --- 묶음 ---------------------------------------------------------------------------
  const seen = new Int32Array(net.length).fill(-1);
  const bunches: Bunch[] = [];
  const flood = (from: number, no: number): number[] => {
    const list = [from];
    seen[from] = no;
    for (let i = 0; i < list.length; i++) for (const { to } of net[list[i]!]!) if (seen[to] === -1) ((seen[to] = no), list.push(to));
    return list;
  };
  for (let i = 0; i < net.length; i++) {
    if (seen[i] !== -1 || !net[i]!.length) continue;
    const list = flood(i, bunches.length);
    const own = [...new Set(list.flatMap((x) => net[x]!.flatMap((e) => (e.line < 0 ? [] : [e.line]))))].sort((a, b) => a - b);
    bunches.push({ things: list.filter((x) => x >= base).map((x) => x - base).sort((a, b) => a - b), lines: own, long: own.reduce((s, k) => s + all[k]!.len, 0), panels: [], ways: new Map(), links: [] });
  }
  for (const f of feeds) {
    const b = bunches[seen[f.n]!];
    if (!b) continue;
    ((l) => (l ? void l.push(f) : void starts.set(seen[f.n]!, [f])))(starts.get(seen[f.n]!));
    let p = b.panels.find((x) => x.panel === f.panel);
    if (!p) b.panels.push((p = { panel: f.panel, at: [] }));
    p.at.push({ p: pos[f.n]!, line: net[f.n]!.find((e) => e.line >= 0)?.line ?? -1 });
  }
  bunches.forEach((b, no) => {
    const from = starts.get(no) ?? [];
    for (const { panel } of b.panels) b.ways.set(panel, waysFrom(from.filter((f) => f.panel === panel).map((f) => ({ n: f.n, len: far(pos[f.n]!, centre[panel]!), size: sizeAt.get(f.n) ?? '' }))));
    if (from.length > 1) b.links = linksFrom(from[0]!.n, new Set(from.map((f) => f.n)));
  });
  /** 빼면 첫 자리에서 다른 자리로 가는 길이 모두 끊기는 기구들: 깊이로 한 번 걷는다 */
  function linksFrom(first: number, ends: ReadonlySet<number>): number[] {
    const [disc, low, has] = [new Map([[first, 0]]), new Map([[first, 0]]), new Map([[first, 0]])];
    const out = new Set<number>();
    const stack = [{ x: first, i: 0 }];
    while (stack.length) {
      const top = stack.at(-1)!;
      const { x } = top;
      const e = net[x]![top.i++];
      if (e) {
        if (disc.has(e.to)) {
          low.set(x, Math.min(low.get(x)!, disc.get(e.to)!));
          continue;
        }
        disc.set(e.to, disc.size);
        low.set(e.to, disc.get(e.to)!);
        has.set(e.to, ends.has(e.to) ? 1 : 0);
        stack.push({ x: e.to, i: 0 });
        continue;
      }
      stack.pop();
      const up = stack.at(-1)?.x;
      if (up === undefined) break;
      if (up >= base && has.get(x)! && low.get(x)! >= disc.get(up)!) out.add(up - base);
      low.set(up, Math.min(low.get(up)!, low.get(x)!));
      has.set(up, has.get(up)! + has.get(x)!);
    }
    return [...out].sort((a, b) => a - b);
  }
  function waysFrom(from: readonly { n: number; len: number; size: string }[]): Map<number, Way> {
    const [dist, back] = [new Map<number, number>(), new Map<number, { from: number; len: number; size: string }>()];
    const heap = new Heap();
    for (const f of from)
      if (f.len < (dist.get(f.n) ?? Infinity)) {
        dist.set(f.n, f.len);
        back.set(f.n, { from: -1, len: f.len, size: f.size });
        heap.push(f.len, f.n);
      }
    while (heap.size) {
      const { d, n: x } = heap.pop();
      if (d > dist.get(x)!) continue;
      for (const e of net[x]!) {
        const to = d + e.len;
        if (to >= (dist.get(e.to) ?? Infinity)) continue;
        dist.set(e.to, to);
        back.set(e.to, { from: x, len: e.len, size: e.size });
        heap.push(to, e.to);
      }
    }
    const out = new Map<number, Way>();
    for (const [x, len] of dist) {
      if (x < base) continue;
      const by = new Map<string, number>();
      for (let k = x; k >= 0; ) ((e) => (by.set(e.size, (by.get(e.size) ?? 0) + e.len), (k = e.from)))(back.get(k)!);
      out.set(x - base, { len, legs: [...by].map(([size, l]) => ({ size, len: l })) });
    }
    return out;
  }
  const bunchOf = (line: number): number => seen[all[line]!.ends[0]]!;
  return {
    bunches,
    lone: things.flatMap((t, i) => (t.panel || t.holds || has.has(i) ? [] : [{ i, near: grazed.has(i) }])),
    crossed: [...new Set(passing.flatMap(({ thing, line }) => (things[thing]!.panel || seen[base + thing] === bunchOf(line) ? [] : [thing])))],
  };
}
