/**
 * 카메라에 보이는 데(COVERAGE — 825차). 화면을 모른다. 길이는 mm, 각은 라디안, 넓이는 m²
 * AutoCAD에 같은 명령이 없어 규칙은 모두 정한 것이고, 보는 쪽 · 각 · 거리 · 높이는 앱이 정하지 않는다. 모자라게 말하는 쪽으로만 어긋나게 짠다: 못 보는 데를 본다고 하지 않는다
 *  - 평면에서 본다: 벽과 기둥은 바닥부터 천장까지 막고, 그 너머는 보이지 않는다(space.ts의 look). 보이는 데는 부채꼴 · 가장 먼 거리 · 바로 밑의 못 보는 데가 함께 정한다
 *  - 바로 밑의 못 보는 거리를 넣었으면 그 반지름의 동그라미 안을 뺀다. 높이와 각에서 셈하면 화면의 네 변이 그 높이의 판과 만나는 네 선(사다리꼴)의 안이다: 기울인 카메라는 먼 귀가 부채꼴보다 좁다
 *  - 먼 동그라미는 안에, 못 보는 동그라미는 밖에 그린 꺾은선으로 나누고, 넓이는 꺾은선과 호 사이를 더해 둥근 대로 낸다
 *  - 방의 둘레와 모든 눈의 경계가 나눈 면마다 몇 눈이 보는지 센다. 점을 찍어 재지 않는다
 * 일의 양: 방마다 눈의 경계를 나눈 토막의 수. 부채꼴마다 동그라미의 변을 한 번씩 자른다
 */
import type { Vec2 } from '../../core/model';
import { type Curve, pieceToCurve } from '../hatch/curves';
import { type Graph, buildGraph } from '../hatch/graph';
import { inRing } from '../light/calc';
import { cross, far, sub, unit } from '../runs/plane';
import { type Face, facesOf, widest } from '../wallqty/faces';
import { meetLine } from '../wallqty/poly';
import { SAG, at, loopsAround, reach, shadesOf, within } from './calc';
import { type Space, type Wedge, lookFrom } from './space';

const TAU = 2 * Math.PI;
/** 이보다 얇은 빠진 데는 셈의 끝자리에서 나온 것이다 */
const THIN = 2;

/** 눈 하나가 보는 꼴 */
export interface Eye {
  p: Vec2;
  /** 보는 쪽과 가로로 보는 각 */
  dir: number;
  fov: number;
  /** 가장 먼 거리. 높이를 알면 카메라에서 곧게 잰 것이다 */
  r: number;
  /** 바로 밑의 못 보는 거리. 높이에서 셈하면 null */
  near: number | null;
  /** 보려는 높이에서 카메라까지의 높이, 가운데가 내려다보는 각, 세로로 보는 각 */
  tilt: { h: number; down: number; tall: number } | null;
}
/** 눈의 앞으로 s, 왼쪽으로 w인 자리가 보이는지: c + s·a + w·b ≥ 0 */
type Side = readonly [c: number, a: number, b: number];

/** 화면의 네 변이 그 높이의 판에 그리는 네 선. 아래 · 위 · 왼쪽 · 오른쪽의 차례 */
export function frustum(fov: number, { h, down, tall }: NonNullable<Eye['tilt']>): Side[] {
  const [c, s, u, v] = [Math.cos(down), Math.sin(down), Math.tan(fov / 2), Math.tan(tall / 2)];
  return [[-h * (c - v * s), s + v * c, 0], [h * (c + v * s), -(s - v * c), 0], [u * h * s, u * c, -1], [u * h * s, u * c, 1]];
}
/** 평면으로 잰, 정면에서 보이기 시작하는 거리와 끝나는 거리(끝이 없으면 null). 카메라의 바로 밑이나 뒤까지 보이면 0이거나 0보다 작다 */
export function spanOf({ fov, r, near, tilt }: Pick<Eye, 'fov' | 'r' | 'near' | 'tilt'>): { from: number; to: number; cut: number | null } {
  if (!tilt) return { from: near ?? 0, to: r, cut: null };
  const [[c0, a0], [c1, a1]] = frustum(fov, tilt) as [Side, Side];
  const cut = a1 < -1e-9 ? -c1 / a1 : null;
  const most = Math.sqrt(Math.max(0, r * r - tilt.h * tilt.h));
  return { from: -c0 / a0, to: Math.min(most, cut ?? Infinity), cut };
}
/** 카메라에서 그 거리의 정면에 놓인 것 1 m에 드는 가로 화소. 180°부터는 펼친 그림이라 이렇게 셈하지 못한다 */
export const pixelsAt = (px: number, fov: number, metres: number): number | null => (fov < Math.PI - 1e-9 && metres > 0 ? px / (2 * metres * Math.tan(fov / 2)) : null);

/** 볼록한 둘레의 귀와, 거기서 시작하는 변이 동그라미의 것인지 */
interface Corner {
  p: Vec2;
  round: boolean;
}
const circle = (p: Vec2, r: number, n: number, out = false): Corner[] => Array.from({ length: n }, (_, k) => ({ p: at(p, (k * TAU) / n, out ? r / Math.cos(Math.PI / n) : r), round: true }));
function clip(ring: readonly Corner[], f: (q: Vec2) => number): Corner[] {
  return ring.flatMap(({ p, round }, i) => {
    const q = ring[(i + 1) % ring.length]!.p;
    const [s, t] = [f(p), f(q)];
    const x = (): Vec2 => ((k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k }))(s / (s - t));
    return [...(s >= 0 ? [{ p, round }] : []), ...(s > 0 && t < 0 ? [{ p: x(), round: false }] : s < 0 && t > 0 ? [{ p: x(), round }] : [])];
  });
}
const sides = (r: number): number => Math.max(8, Math.ceil(TAU / (r > SAG ? 2 * Math.acos(1 - SAG / r) : 1)));

/** 눈 하나의 보이는 데 */
export interface Gaze {
  eye: Eye;
  /** 실제로 본 자리 */
  p: Vec2;
  wedges: Wedge[];
  /** 가장 먼 거리와 화면의 변이 정한 볼록한 둘레와, 바로 밑의 못 보는 둘레 */
  ring: Corner[];
  hole: Corner[];
  cuts: ((q: Vec2) => number)[];
  /** 평면으로 잰 가장 먼 거리와 못 보는 거리 */
  far: number;
  near: number;
}
/** 눈이 빈 데에 있지 않거나 아무것도 볼 수 없으면 null. rough = 둘레를 조금 크게 어림한다(827차): sees에만 쓴다. 수천 자리를 살필 때 큰 동그라미의 변을 만들지 않는다 */
export function gaze(s: Space, eye: Eye, rough = false): Gaze | null {
  const { p, dir, fov, r, tilt } = eye;
  const most = tilt ? Math.sqrt(Math.max(0, r * r - tilt.h * tilt.h)) : r;
  const near = tilt ? 0 : (eye.near ?? 0);
  if (!(most > near)) return null;
  const [cs, sn] = [Math.cos(dir), Math.sin(dir)];
  const cuts = tilt ? frustum(fov, tilt).map(([c, a, b]) => (q: Vec2): number => ((x, y) => c + a * (x * cs + y * sn) + b * (y * cs - x * sn))(q.x - p.x, q.y - p.y)) : [];
  const ring = cuts.reduce<Corner[]>((l, f) => clip(l, f), rough ? circle(p, most, 24, true) : circle(p, most, sides(most)));
  if (ring.length < 3) return null;
  // 볼 쪽: 화면의 변으로 정하면 그 둘레가 놓인 각, 눈의 자리까지 들면 온 둘레
  let [a, b] = [dir - Math.min(fov, TAU) / 2, dir + Math.min(fov, TAU) / 2];
  if (tilt) {
    [a, b] = [dir - Math.PI, dir + Math.PI];
    if (cuts.some((f) => f(p) < 0)) {
      const off = ring.map(({ p: q }) => ((t) => t - TAU * Math.round(t / TAU))(Math.atan2(q.y - p.y, q.x - p.x) - dir));
      const back = off.some((t) => Math.abs(t) > Math.PI / 2);
      if (!back) [a, b] = [dir + off.reduce((m, t) => Math.min(m, t)), dir + off.reduce((m, t) => Math.max(m, t))];
    }
  }
  const got = lookFrom(s, p, a, b);
  return got ? { eye, p: got.p, wedges: got.view.wedges, ring, hole: near > 0 && !rough ? circle(p, near, sides(near), true) : [], cuts, far: most, near } : null;
}
/** 눈의 자리에서 본 각이 놓인 변(k번째 귀에서 시작하는 것)의 왼쪽인지 */
function inCircle(p: Vec2, r: number, q: Vec2, out: boolean): boolean {
  const n = sides(r);
  const k = Math.floor((((Math.atan2(q.y - p.y, q.x - p.x) + TAU) % TAU) / TAU) * n);
  const d = out ? r / Math.cos(Math.PI / n) : r;
  const [a, b] = [k, k + 1].map((i) => at(p, (i * TAU) / n, d)) as [Vec2, Vec2];
  return cross(sub(b, a), sub(q, a)) >= 0;
}
/** 그 점을 보는지. round = 꺾은선이 아니라 둥근 대로 */
export function sees(g: Gaze, q: Vec2, round = false): boolean {
  const { p, eye, far: most, near, cuts, wedges } = g;
  const d = far(eye.p, q);
  if (d > most || d < near || cuts.some((f) => f(q) < 0) || (!round && (!inCircle(eye.p, most, q, false) || (near > 0 && inCircle(eye.p, near, q, true))))) return false;
  const [t, l] = [Math.atan2(q.y - p.y, q.x - p.x), far(p, q)];
  return wedges.some((w) => {
    const x = within(w, t);
    if (x === null) return false;
    const [n, f] = reach(p, w, x);
    return l >= n && l <= f;
  });
}

/** 보이지 않거나 겹쳐 보는 데 하나 */
export interface Patch {
  /** 바깥 둘레와 그 안의 구멍들. 홀짝으로 칠한다 */
  loops: Vec2[][];
  area: number;
  at: Vec2;
}
export interface Sight {
  /** 방의 넓이(m²) */
  area: number;
  /** 이 방의 어딘가를 보는 눈이 있는지 */
  met: boolean;
  gaps: Patch[];
  /** 둘 넘게 보는 데들과 그 넓이 */
  twice: Patch[];
  /** 눈의 차례마다 이 방에서 보는 넓이(m²) */
  each: number[];
}

/** 방 하나에서 눈마다 보이는 데를 겹쳐 센다 */
export function sightOf(s: Space, room: number, eyes: readonly (Gaze | null)[]): Sight {
  const cells = new Set(s.cells.flatMap((c, i) => (c.room === room ? [i] : [])));
  const walls = [...cells].flatMap((i) => s.cells[i]!.edges).filter((e) => !(e.to >= 0 && cells.has(e.to)));
  const lines: [Vec2, Vec2][] = walls.map((e) => [e.a, e.b]);
  /** 동그라미의 토막이면 그 가운데와 반지름과 눈의 차례 */
  const bows: ({ p: Vec2; r: number; k: number } | undefined)[] = [];
  const mine = eyes.map((g) => (g ? { g, wedges: g.wedges.filter((w) => cells.has(w.cell)) } : null));
  for (const [k, x] of mine.entries()) {
    if (!x?.wedges.length) continue;
    const { g } = x;
    const ring = g.ring.map((c) => c.p);
    const put = (a: Vec2, b: Vec2, by: readonly Vec2[], r = 0): void => ((l) => void (l.length && far(l[0]!, l[1]!) > 1e-6 && (r && (bows[lines.length] = { p: g.eye.p, r, k }), lines.push([l[0]!, l[1]!]))))(meetLine(a, b, by));
    for (const w of x.wedges) {
      const [[n0, f0], [n1, f1]] = [reach(g.p, w, w.a), reach(g.p, w, w.b)];
      const own = w.near ? [at(g.p, w.a, n0), at(g.p, w.a, f0), at(g.p, w.b, f1), at(g.p, w.b, n1)] : [g.p, at(g.p, w.a, f0), at(g.p, w.b, f1)];
      for (const [list, r] of [[g.ring, g.far], [g.hole, g.near]] as const) list.forEach(({ p, round }, i) => put(p, list[(i + 1) % list.length]!.p, own, round ? r : 0));
    }
    for (const [a, b] of shadesOf(g.p, x.wedges, true)) put(a, b, ring);
  }
  const curves: Curve[] = [];
  const bow: (typeof bows)[number][] = [];
  lines.forEach(([a, b], i) => ((c) => c && (curves.push(c), bow.push(bows[i])))(pieceToCurve({ k: 'line', a, b })));
  const g = buildGraph(curves, { mergeTol: 0.01, sampleTol: 2, gapTol: 0 });
  const { faces, face } = facesOf(g);
  const loops = loopsAround(walls);
  const inRoom = (p: Vec2): boolean => loops.reduce((n, l) => (inRing(l, p) ? !n : n), false);
  const each = eyes.map(() => 0);
  /** 면마다 보는 눈의 수. 방 밖이면 -1 */
  const count = faces.map((f, i) => {
    if (!i || !inRoom(f.at)) return -1;
    let n = 0;
    mine.forEach((x, k) => x?.wedges.length && sees({ ...x.g, wedges: x.wedges }, f.at) && (n++, (each[k]! += f.area / 1e6)));
    return n;
  });
  // 꺾은선과 호 사이: 변의 두 쪽 가운데 덜 보는 쪽에 들었지만 하나 더 보는 데다
  const more = faces.map(() => 0);
  g.pieces.forEach((p, i) => {
    const x = p.alive ? bow[p.curve] : undefined;
    const [l, r] = [face[2 * i]!, face[2 * i + 1]!];
    if (!x || count[l]! < 0 || count[r]! < 0 || count[l] === count[r]) return;
    const [u, v] = [p.va, p.vb].map((k) => sub({ x: g.vx[k]!, y: g.vy[k]! }, x.p)) as [Vec2, Vec2];
    const c = Math.abs(cross(u, v));
    const slim = Math.abs(x.r * x.r * Math.atan2(c, u.x * v.x + u.y * v.y) - c) / 2;
    more[count[l]! < count[r]! ? l : r]! += slim;
    each[x.k]! += slim / 1e6;
  });
  const gaps = patches(g, faces, face, (i) => count[i] === 0, (i) => -more[i]!);
  const twice = patches(g, faces, face, (i) => count[i]! > 1, (i) => (count[i] === 1 ? more[i]! : 0));
  return { area: faces.reduce((n, f, i) => n + (count[i]! >= 0 ? f.area : 0), 0) / 1e6, met: mine.some((x) => !!x?.wedges.length), gaps, twice, each };
}
/** 고른 면들을 이어 붙인 덩이마다의 둘레. near = 덩이의 면과 거기 맞닿은 면마다 더할 넓이(mm²) */
function patches(g: Graph, faces: readonly Face[], face: Int32Array, on: (i: number) => boolean, near: (i: number) => number): Patch[] {
  const lead = faces.map((_, i) => i);
  const top = (i: number): number => {
    while (lead[i] !== i) i = lead[i] = lead[lead[i]!]!;
    return i;
  };
  const has = faces.map((_, i) => i > 0 && on(i));
  const edge = new Map<number, number[]>();
  /** 덩이마다 맞닿은 면들 */
  const beside = new Map<number, Set<number>>();
  g.pieces.forEach((p, i) => p.alive && has[face[2 * i]!] && has[face[2 * i + 1]!] && (lead[top(face[2 * i]!)] = top(face[2 * i + 1]!)));
  g.pieces.forEach((p, i) => {
    if (p.alive) for (const h of [2 * i, 2 * i + 1]) if (has[face[h]!] && !has[face[h ^ 1]!]) {
      const k = g.start(h);
      (edge.get(k) ?? (edge.set(k, []), edge.get(k)!)).push(h);
      const t = top(face[h]!);
      (beside.get(t) ?? (beside.set(t, new Set()), beside.get(t)!)).add(face[h ^ 1]!);
    }
  });
  const rings = new Map<number, Vec2[][]>();
  for (const list of edge.values())
    for (let h = list.pop(); h !== undefined; h = list.pop()) {
      const t = top(face[h]!);
      const ring: Vec2[] = [];
      // 한 귀에서 갈리면 같은 덩이의 변으로
      for (let x: number | undefined = h; x !== undefined; ) {
        ring.push({ x: g.vx[g.start(x)]!, y: g.vy[g.start(x)]! });
        const next: number[] = edge.get(g.end(x)) ?? [];
        const k: number = next.findIndex((y) => top(face[y]!) === t);
        x = k < 0 ? undefined : next.splice(k, 1)[0];
      }
      const tidy = ring.filter((p, i, l) => ((a, b) => Math.abs(cross(unit(sub(p, a)), unit(sub(b, p)))) > 1e-6)(l[(i + l.length - 1) % l.length]!, l[(i + 1) % l.length]!));
      if (tidy.length > 2) (rings.get(t) ?? (rings.set(t, []), rings.get(t)!)).push(tidy);
    }
  const own = new Map<number, number[]>();
  has.forEach((x, i) => x && ((t) => (own.get(t) ?? (own.set(t, []), own.get(t)!)).push(i))(top(i)));
  return [...rings].flatMap(([t, loops]): Patch[] => {
    const list = own.get(t)!;
    // 얇은 실오라기들뿐이면 셈의 끝자리다
    const deep = widest(loops.map((l) => ({ xs: l.map((p) => p.x), ys: l.map((p) => p.y) })));
    const area = list.reduce((n, i) => n + faces[i]!.area + Math.min(0, near(i)), 0) + [...(beside.get(t) ?? [])].reduce((n, i) => n + Math.max(0, near(i)), 0);
    if (!list.some((i) => faces[i]!.wide > THIN)) return [];
    return [{ loops, area: Math.max(0, area) / 1e6, at: { x: deep.x, y: deep.y } }];
  }).sort((p, q) => q.area - p.area);
}

/** 선분에서 몇 눈이 보는지: a에서부터의 거리로 나눈 구간들. 경계와 만나는 데를 모두 찾아 그 사이의 가운데에서 본다 */
export function alongLine(eyes: readonly (Gaze | null)[], a: Vec2, b: Vec2): { s0: number; s1: number; by: number[] }[] {
  const [l, u] = [far(a, b), unit(sub(b, a))];
  if (!(l > 0)) return [];
  const cuts = [0, l];
  /** 줄 p → p + d와 만나는 데 */
  const meet = (p: Vec2, d: Vec2): void => ((k) => void (Math.abs(k) > 1e-12 * Math.hypot(d.x, d.y) && cuts.push(cross(sub(p, a), d) / k)))(cross(u, d));
  const ball = (p: Vec2, r: number): void => ((w) => ((h, m) => void (Math.abs(h) < r && cuts.push(m - Math.sqrt(r * r - h * h), m + Math.sqrt(r * r - h * h))))(cross(u, w), u.x * w.x + u.y * w.y))(sub(p, a));
  for (const g of eyes) {
    if (!g) continue;
    ball(g.eye.p, g.far);
    if (g.near > 0) ball(g.eye.p, g.near);
    for (const w of g.wedges) for (const t of [w.a, w.b]) meet(g.p, { x: Math.cos(t), y: Math.sin(t) });
    for (const e of new Set(g.wedges.flatMap((w) => (w.near ? [w.near, w.far] : [w.far])))) meet(e.a, sub(e.b, e.a));
    for (const f of g.cuts) ((p, q) => p !== q && cuts.push((l * p) / (p - q)))(f(a), f(b));
  }
  const at0 = cuts.filter((s) => s >= 0 && s <= l).sort((p, q) => p - q);
  const out: { s0: number; s1: number; by: number[] }[] = [];
  for (let i = 1; i < at0.length; i++) {
    const [s0, s1] = [at0[i - 1]!, at0[i]!];
    if (s1 - s0 < 1e-6) continue;
    const q = { x: a.x + (u.x * (s0 + s1)) / 2, y: a.y + (u.y * (s0 + s1)) / 2 };
    const by = eyes.flatMap((g, k) => (g && sees(g, q, true) ? [k] : []));
    const last = out.at(-1);
    if (last && last.by.join() === by.join()) last.s1 = s1;
    else out.push({ s0, s1, by });
  }
  return out;
}
