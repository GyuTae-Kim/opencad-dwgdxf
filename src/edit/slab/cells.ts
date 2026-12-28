/**
 * 평면에서 슬래브의 칸과 온통기초를 읽는다(SLABQTY — 817차). mm로만 본다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 고른 도면층의 선이 나눈 면 가운데 부호가 든 것이 그 부호의 칸이다. 보와 벽의 두 줄 사이, 기둥, 뚫린 데는 다른 면이므로 저절로 빠진다: 슬래브는 보의 안쪽 면까지다
 *  - 뚫린 데 = 두 대각선(X)이 그려진 네모나, 「OPEN」이라고 적은 면. X는 어느 도면층에 있어도 본다: 고르지 않은 도면층의 X를 말없이 지나치지 않으려고. 테두리 없이 X만 그렸으면 네 끝을 이은 것이 테두리다
 *  - 면의 변마다 그 너머가 무엇인지 안다: 보 · 벽 · 기둥(받침), 다른 부호의 칸, 바깥과 뚫린 데(드러난 끝), 부호도 X도 없는 칸(모름)
 *  - 닫히지 않은 칸, 한 칸에 다른 부호 둘, X가 있는 칸의 부호는 세지 않고 말한다. 부호가 없는 칸도 말한다
 * 일의 양: 면을 나누는 셈 한 번, 부호와 기둥과 보마다 면의 상자
 */
import type { Vec2 } from '../../core/model';
import type { Line } from '../frame/plan';
import { type Curve, pieceToCurve } from '../hatch/curves';
import { buildGraph, pointInRing, signedArea } from '../hatch/graph';
import { type Face, boundsOf, edgesOf, facesOf, widest } from '../wallqty/faces';
import { Grid, cross, dot, far, mid, sub, unit } from '../runs/plane';

/** 두 끝을 하나로 보는 거리(mm) */
const SAME = 3;
/** 보나 벽의 두 줄 사이로 보는 폭 */
const NARROW = 700;
/** 부호가 없다고 말할 칸의 넓이(mm²) */
const LEAST = 250_000;

/** 변의 너머: 받침 · 드러난 끝 · 부호가 없는 칸 · 다른 칸(차례) · 독립기초(차례) */
export type Beyond = { k: 'hold' | 'free' | 'bare' } | { k: 'cell' | 'pad'; i: number };
export interface Rim {
  a: Vec2;
  b: Vec2;
  to: Beyond;
}
export interface Cell {
  /** 그 칸에 적힌 부호들(부른 쪽의 차례) */
  signs: number[];
  name: string;
  /** 바깥 고리(반시계)와 구멍들(시계) */
  loops: Rim[][];
  area: number;
  at: Vec2;
}
export type CellBad = 'leak' | 'twin' | 'crossed' | 'edge';
export interface CellRead {
  cells: Cell[];
  bad: { sign: number; why: CellBad }[];
  bare: { at: Vec2; area: number }[];
  /** 뚫린 데 */
  opens: { at: Vec2; area: number }[];
  /** 두께를 아는 칸이 아닌 넓은 면들의 고리: 뚫린 데(open)와, 부호가 없거나 두께를 모르는 칸(818차) */
  others: { open: boolean; loops: Vec2[][] }[];
}
export interface CellIn {
  /** 고른 도면층의 선 */
  lines: readonly Line[];
  /** X를 찾을 선: 축선을 뺀 모든 도면층의 것 */
  all: readonly Line[];
  /** dead = 두께를 몰라 세지 못할 부호: 그 칸이 부호가 없는 칸은 아니다 */
  marks: readonly { id: number; name: string; p: Vec2; h: number; dead?: boolean }[];
  /** 「OPEN」이라고 적은 자리 */
  voids: readonly Vec2[];
  /** 기둥의 겉, 겉을 모르는 기둥의 가운데, 보의 네 귀, 독립기초의 겉 */
  posts: readonly (readonly Vec2[])[];
  spots: readonly Vec2[];
  beams: readonly (readonly Vec2[])[];
  pads: readonly (readonly Vec2[])[];
  isPost: (layer: string) => boolean;
  /** 온통기초: 그 위에 그린 작은 고리(기둥의 다리 · 앵커)는 빼지 않는다 */
  solid: boolean;
}

export interface Crossed {
  quad: Vec2[];
  c: Vec2;
  own: readonly Line[];
}
/** 네모의 두 대각선들. 가로세로로 그은 십자(+)는 X가 아니다: 네 끝을 이은 변이 그 평면의 방향과 나란하거나, 네 끝 가운데 셋이 다른 선의 끝이어야 한다 */
export function crossesOf(lines: readonly Line[]): Crossed[] {
  const list = lines.flatMap((l) => ((d) => (d > 300 && d < 25_000 ? [{ l, d, m: mid(l.a, l.b), u: unit(sub(l.b, l.a)) }] : []))(far(l.a, l.b)));
  const mids = new Grid<number>(1000);
  list.forEach((x, i) => mids.put(i, x.m, x.m));
  let main: Vec2 | null = null;
  let ends: Grid<{ p: Vec2; l: Line }> | null = null;
  const out: Crossed[] = [];
  list.forEach((x, i) => {
    for (const j of mids.near(x.m, x.m)) {
      const y = list[j]!;
      if (j <= i || Math.abs(cross(x.u, y.u)) < 0.2 || Math.min(x.d, y.d) < 0.7 * Math.max(x.d, y.d) || far(x.m, y.m) > 0.08 * Math.min(x.d, y.d)) continue;
      // 네 끝을 도는 차례로
      const quad = [x.l.a, y.l.a, x.l.b, y.l.b];
      if (quad.reduce((n, a, k) => n + cross(a, quad[(k + 1) % 4]!), 0) < 0) quad.reverse();
      main ??= mainOf(lines);
      const flush = quad.filter((a, k) => ((v) => Math.min(Math.abs(cross(main!, v)), Math.abs(dot(main!, v))) < 0.02)(unit(sub(quad[(k + 1) % 4]!, a)))).length;
      if (flush < 4) {
        if (!ends) {
          ends = new Grid(500);
          for (const l of lines) for (const p of [l.a, l.b]) ends.put({ p, l }, p, p);
        }
        if (quad.filter((p) => [...ends!.near(p, p)].some((e) => e.l !== x.l && e.l !== y.l && far(e.p, p) <= SAME)).length < 3) continue;
      }
      out.push({ quad, c: mid(x.m, y.m), own: [x.l, y.l] });
    }
  });
  return out;
}
/** 그 평면의 가로: 직각으로 묶어 가장 길게 그은 방향 */
function mainOf(lines: readonly Line[]): Vec2 {
  const list: { u: Vec2; n: number }[] = [];
  // 긴 것부터 본다: 방향의 수를 막아도 가장 길게 그은 방향은 든다
  for (const { l, d } of lines.map((l) => ({ l, d: far(l.a, l.b) })).sort((p, q) => q.d - p.d)) {
    if (d < 1) break;
    const u = unit(sub(l.b, l.a));
    const had = list.find((x) => Math.min(Math.abs(cross(x.u, u)), Math.abs(dot(x.u, u))) < 0.01);
    if (had) had.n += d;
    else if (list.length < 400) list.push({ u, n: d });
  }
  return list.reduce((m, x) => (x.n > m.n ? x : m), { u: { x: 1, y: 0 }, n: 0 }).u;
}
/** 부호를 두른 꼴의 변들: 글자 높이의 4.5배 안에서 닫히고, 귀마다 제 변 둘만 만나는 고리. 좁은 칸에서 보의 선에 걸쳐 있어도 안다. 칸의 귀에는 다른 선이 함께 닿는다 */
function framesOf(segs: readonly { a: Vec2; b: Vec2 }[], marks: readonly { p: Vec2; h: number }[]): number[] {
  const ends = new Grid<{ i: number; p: Vec2; q: Vec2 }>(500);
  segs.forEach((s, i) => (ends.put({ i, p: s.a, q: s.b }, s.a, s.a), ends.put({ i, p: s.b, q: s.a }, s.b, s.b)));
  const at = (p: Vec2): { i: number; p: Vec2; q: Vec2 }[] => [...ends.near(p, p)].filter((e) => far(e.p, p) <= SAME);
  return marks.flatMap(({ p, h }) => {
    const most = 4.5 * h;
    for (const start of ends.near({ x: p.x - most, y: p.y }, { x: p.x + most, y: p.y })) {
      const own = [start.i];
      const ring = [start.p];
      let tip = start.q;
      while (own.length <= 16 && far(tip, p) <= most && far(tip, start.p) > SAME) {
        const next = at(tip);
        const go = next.length === 2 ? next.find((e) => e.i !== own.at(-1)) : undefined;
        if (!go) break;
        own.push(go.i);
        ring.push(tip);
        tip = go.q;
      }
      if (own.length > 2 && far(tip, start.p) <= SAME && at(tip).length === 2 && pointInRing(p.x, p.y, ring.map((q) => q.x), ring.map((q) => q.y))) return own;
    }
    return [];
  });
}
/** 면에서 가장 넓은 자리의 폭: 가장 긴 변을 눕히고, 귀마다 자른 가로띠에 드는 네모 가운데 짧은 변이 가장 긴 것 */
function clearOf(f: Face): number {
  const edges = edgesOf(f.loops);
  const long = edges.reduce((m, e) => (far(e.a, e.b) > far(m.a, m.b) ? e : m), edges[0]!);
  const u = unit(sub(long.b, long.a));
  return widest(f.loops.map((l) => ({ xs: l.xs.map((x, i) => x * u.x + l.ys[i]! * u.y), ys: l.xs.map((x, i) => l.ys[i]! * u.x - x * u.y) }))).s;
}

export function readCells(ink: CellIn): CellRead {
  const out: CellRead = { cells: [], bad: [], bare: [], opens: [], others: [] };
  const crosses = crossesOf(ink.all);
  const first = ink.lines[0]?.a ?? crosses[0]?.c;
  if (!first) {
    for (const m of ink.marks) out.bad.push({ sign: m.id, why: 'leak' });
    return out;
  }
  const to = (p: Vec2): Vec2 => sub(p, first);
  const back = (p: Vec2): Vec2 => ({ x: p.x + first.x, y: p.y + first.y });
  const barred = new Set(crosses.flatMap((x) => x.own));
  const segs: { a: Vec2; b: Vec2; layer: string }[] = [
    ...ink.lines.filter((l) => !barred.has(l)).map((l) => ({ a: to(l.a), b: to(l.b), layer: l.layer })),
    // 기둥과 독립기초의 겉은 그 도면층을 고르지 않았어도 넣는다: 그 자리를 두 번 세지 않게
    ...[...ink.posts, ...ink.pads].flatMap((r) => r.map((a, i) => ({ a: to(a), b: to(r[(i + 1) % r.length]!), layer: '' }))),
  ].filter((s) => far(s.a, s.b) > 1);
  // X의 네 끝을 이은 테두리는 거기 그은 테두리가 없을 때만 쓴다
  const quads = crosses.map((x) => x.quad.map((a, i) => segs.push({ a: to(a), b: to(x.quad[(i + 1) % 4]!), layer: '' }) - 1));
  const split = (skip: ReadonlySet<number>) => {
    const curves: Curve[] = [];
    const of: number[] = [];
    segs.forEach((s, i) => {
      const c = skip.has(i) ? null : pieceToCurve({ k: 'line', a: s.a, b: s.b });
      if (c) (curves.push(c), of.push(i));
    });
    const g = buildGraph(curves, { mergeTol: SAME, sampleTol: 2, gapTol: 0 });
    const { faces, face } = facesOf(g);
    const boxes = faces.map((f) => (f.loops[0] ? boundsOf(f.loops[0].xs.map((x, k) => ({ x, y: f.loops[0]!.ys[k]! }))) : null));
    /** 그 점이 든 면. 0은 바깥 */
    const at = (p: Vec2): number => faces.findIndex((f, i) => i > 0 && ((b) => p.x > b.minX && p.x < b.maxX && p.y > b.minY && p.y < b.maxY)(boxes[i]!) && pointInRing(p.x, p.y, f.loops[0]!.xs, f.loops[0]!.ys) && !f.loops.slice(1).some((l) => pointInRing(p.x, p.y, l.xs, l.ys)));
    return { g, of, faces, face, at: (p: Vec2): number => Math.max(0, at(p)) };
  };
  let net = split(new Set(quads.flat()));
  const spare = new Set(crosses.flatMap((x, i) => ((k) => (k && net.faces[k]!.area < 1.1 * Math.abs(signedArea(x.quad.map((p) => p.x - x.c.x), x.quad.map((p) => p.y - x.c.y))) ? quads[i]! : []))(net.at(to(x.c)))));
  if (spare.size < 4 * quads.length) net = split(spare);
  // 부호를 두른 꼴(네모 · 육각형)이 고른 도면층에 있으면 뺀다: 다른 선과 이어지지 않고 글자만 한 고리
  const rims = new Set<number>([...spare, ...framesOf(segs, ink.marks.map((m) => ({ p: to(m.p), h: m.h })))]);
  const framed = rims.size;
  if (framed > spare.size) net = split(rims);
  for (const m of ink.marks) {
    const f = net.faces[net.at(to(m.p))]!;
    if (!f.loops.length || f.area > 16 * m.h * m.h) continue;
    const { walk } = f.loops[0]!;
    const comp = net.g.comp[net.g.start(walk[0]!)];
    if (net.g.pieces.filter((p) => p.alive && net.g.comp[p.va] === comp).length === walk.length) for (const h of walk) rims.add(net.of[net.g.pieces[h >> 1]!.curve]!);
  }
  if (ink.solid) {
    const kept = [...crosses.map((x) => x.c), ...ink.voids, ...ink.marks.map((m) => m.p), ...ink.pads.map((r) => mid(r[0]!, r[r.length >> 1]!))].map(to);
    for (const m of ink.marks)
      for (const l of net.faces[net.at(to(m.p))]!.loops.slice(1)) {
        if (-l.area >= LEAST || kept.some((p) => pointInRing(p.x, p.y, l.xs, l.ys))) continue;
        const comp = net.g.comp[net.g.start(l.walk[0]!)];
        net.g.pieces.forEach((p) => p.alive && net.g.comp[p.va] === comp && rims.add(net.of[p.curve]!));
      }
  }
  if (rims.size > framed) net = split(rims);
  const { g, of, faces, face, at } = net;

  // --- 면마다 무엇인지 ----------------------------------------------------------------------
  const clear = faces.map((f) => (f.loops.length ? clearOf(f) : Infinity));
  /** 보나 벽의 두 줄 사이: 어디서도 700 mm보다 넓지 않고, 폭의 slim배보다 길거나 그물인 것. 가운데가 뚫린 칸은 폭이 있다 */
  const isBand = (k: number, slim = 4): boolean => clear[k]! < NARROW && faces[k]!.area / clear[k]! ** 2 >= slim;
  const kind = new Map<number, 'post' | 'beam' | 'open' | 'pad'>();
  const pad = new Map<number, number>();
  const inside = (p: Vec2, ring: readonly Vec2[]): boolean => pointInRing(p.x, p.y, ring.map((q) => q.x), ring.map((q) => q.y));
  /** 그 꼴 안에 든 면들 */
  const within = (ring: readonly Vec2[], what: 'post' | 'beam' | 'pad', i: number): void => {
    const own = ring.map(to);
    const b = boundsOf(own);
    faces.forEach((f, k) => {
      if (!k || kind.has(k) || f.at.x < b.minX || f.at.x > b.maxX || f.at.y < b.minY || f.at.y > b.maxY || !inside(f.at, own)) return;
      kind.set(k, what);
      if (what === 'pad') pad.set(k, i);
    });
  };
  ink.posts.forEach((r, i) => within(r, 'post', i));
  for (const p of ink.spots) ((k) => k && !kind.has(k) && faces[k]!.area < 4e6 && kind.set(k, 'post'))(at(to(p)));
  // 기둥의 도면층의 선으로 두른 면. 칸에 그은 X의 귀가 기둥 속까지 들어온 것은 따지지 않는다
  faces.forEach((f, k) => {
    if (!k || kind.has(k) || f.area >= 4e6) return;
    const on = f.loops[0]!.walk.map((h) => segs[of[g.pieces[h >> 1]!.curve]!]!.layer).filter(Boolean);
    if (on.length && on.every(ink.isPost)) kind.set(k, 'post');
  });
  // 도면층의 이름이 말하지 않는 기둥: 2.25 m² 안의 뭉툭한 면이 두 칸(바깥도 하나) 넘게와 맞닿으면 보가 만나는 데의 기둥이다. 칸 속의 네모는 한 칸에만 닿는다
  const roomy = (k: number): boolean => !k || (!isBand(k) && faces[k]!.area > 2.25e6);
  faces.forEach((f, k) => {
    if (!k || kind.has(k) || isBand(k) || f.area > 2.25e6) return;
    const { walk, xs, ys } = f.loops[0]!;
    const met = new Set(walk.map((h) => face[h ^ 1]!).filter(roomy));
    // 보와 폭이 같은 기둥: 보가 와 닿은 쪽의 수. 평면의 귀에서는 바깥에만 닿고 보는 두 쪽, 보가 하나 빠진 데서는 한 칸에 닿고 보는 세 쪽이다. 칸의 귀에 뚫린 네모는 한 칸에 닿고 보는 두 쪽이다
    const ways: Vec2[] = [];
    walk.forEach((h, i) => isBand(face[h ^ 1]!) && ((u) => !ways.some((w) => dot(w, u) > 0.9) && ways.push(u))(unit({ x: xs[(i + 1) % xs.length]! - xs[i]!, y: ys[(i + 1) % ys.length]! - ys[i]! })));
    // 보로만 둘러싸인 작은 것도: 기둥이든 좁은 샤프트든 슬래브는 아니다
    if (met.size > 1 || (f.area <= 1e6 && (ways.length > 2 || (ways.length > 1 && (!met.size || met.has(0)))))) kind.set(k, 'post');
  });
  for (const p of [...crosses.map((x) => x.c), ...ink.voids]) ((k) => k && kind.get(k) !== 'post' && kind.set(k, 'open'))(at(to(p)));
  ink.pads.forEach((r, i) => within(r, 'pad', i));
  ink.beams.forEach((r, i) => within(r, 'beam', i));

  // --- 부호가 든 면 ------------------------------------------------------------------------
  const own = new Map<number, typeof ink.marks[number][]>();
  for (const m of ink.marks) {
    const k = at(to(m.p));
    const what = kind.get(k);
    // 보의 두 줄 사이는 이어진 그물이거나 아주 길다
    const why: CellBad | null = !k ? 'leak' : what === 'open' ? 'crossed' : what || isBand(k, 30) ? 'edge' : null;
    if (why) out.bad.push({ sign: m.id, why });
    else ((l) => (l ? void l.push(m) : void own.set(k, [m])))(own.get(k));
  }
  const place = new Map<number, number>();
  for (const [k, l] of own) {
    if (l.some((m) => m.name !== l[0]!.name)) for (const m of l) out.bad.push({ sign: m.id, why: 'twin' });
    else if (!l[0]!.dead) place.set(k, out.cells.push({ signs: l.map((m) => m.id), name: l[0]!.name, loops: [], area: faces[k]!.area, at: back(faces[k]!.at) }) - 1);
  }
  const beyond = (k: number): Beyond => {
    if (!k) return { k: 'free' };
    const cell = place.get(k);
    if (cell !== undefined) return { k: 'cell', i: cell };
    const what = kind.get(k);
    if (what === 'pad') return { k: 'pad', i: pad.get(k)! };
    if (what) return { k: what === 'open' ? 'free' : 'hold' };
    return { k: !own.has(k) && (isBand(k) || faces[k]!.area < LEAST) ? 'hold' : 'bare' };
  };
  for (const [k, i] of place)
    out.cells[i]!.loops = faces[k]!.loops.map((l) => l.walk.map((h, n): Rim => ((m) => ({ a: back({ x: l.xs[n]!, y: l.ys[n]! }), b: back({ x: l.xs[m]!, y: l.ys[m]! }), to: beyond(face[h ^ 1]!) }))((n + 1) % l.walk.length)));
  faces.forEach((f, k) => {
    if (k && !place.has(k) && f.loops.length && (kind.get(k) === 'open' || own.has(k) || (!kind.has(k) && !isBand(k) && f.area >= LEAST))) out.others.push({ open: kind.get(k) === 'open', loops: f.loops.map((l) => l.xs.map((x, i) => back({ x, y: l.ys[i]! }))) });
    if (!k || own.has(k)) return;
    if (kind.get(k) === 'open') out.opens.push({ at: back(f.at), area: f.area });
    else if (!kind.has(k) && !isBand(k) && f.area >= LEAST) out.bare.push({ at: back(f.at), area: f.area });
  });
  return out;
}
