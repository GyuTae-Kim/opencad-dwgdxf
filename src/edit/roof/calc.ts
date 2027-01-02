/**
 * 지붕 평면의 선에서 면마다의 기운 넓이와 선마다의 이름과 기운 길이(ROOFQTY — 827차). 화면을 모른다. 자리와 길이는 mm, 넓이는 mm². AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이고, 물매와 처마 높이는 앱이 정하지 않는다
 *  - 선이 나눈 면마다 기운 평면을 세운다: 높이 = c − g × (낮아지는 쪽으로 간 거리). g는 물매(수직 ÷ 수평)이고, 낮아지는 쪽은 사람이 정한 쪽 · 도면의 화살표 · 처마 변에서 온다
 *  - 처마 변: 바깥으로 난 변의 바깥쪽. 바깥에 닿지 않은 면은 처마와 나란한 선 너머의 면과 같은 쪽이다(물매가 바뀌는 지붕). 그런 쪽이 여럿이면(박공이 있는 면) 이웃한 면과 선을 따라 높이가 맞는 쪽이 하나뿐일 때만 쓴다. 두 면이 한 평면이 되는 짝은 다른 짝이 없을 때만 본다: 꺾이지 않으면 선을 그을 까닭이 없다. 그래도 여럿이면 모른다
 *  - 기운 넓이 = 평면 넓이 × √(1 + g²). 선의 기운 길이 = √(평면 길이² + 높이 차²)이고, 높이 차는 그 면의 평면에서 바로 낸다. 물매 하나를 곱하지 않는다
 *  - 선의 이름: 안의 선은 두 면이 거기서 저마다 낮아지면 마루(수평)나 추녀(기운 것), 거기로 낮아지면 골, 한쪽으로만 흐르면 물매가 바뀌는 데다. 바깥 선은 수평에서 45°까지가 처마(낮은 쪽)나 높은 쪽의 끝, 나머지가 박공이다
 *  - 한 면에는 물매를 따라 오르고 다른 면에는 수평인 안의 선은 합각이다: 위의 면에는 박공, 밑의 면에는 벽에 닿는 데로 두 번 센다(저마다의 길이로). 처마 높이를 넣어 한쪽이 온전히 위에 있음을 알 때도 같다
 *  - 만나야 할 두 면의 높이가 그 선에서 다르면 얼마나 다른지 낸다. 길이는 긴 쪽이다
 *  - 모르는 면과 거기 닿은 선은 합에 넣지 않고 까닭과 수를 낸다
 * 일의 양: 면을 나누는 셈 두 번(걷힌 선을 찾으려고 한 번 더), 면마다 쪽의 수 × 이웃한 선의 수를 바뀌지 않을 때까지, 글과 화살표마다 면의 상자
 */
import type { Vec2 } from '../../core/model';
import type { Line } from '../frame/plan';
import { type Curve, pieceToCurve } from '../hatch/curves';
import { arrange, buildGraph, pointInRing } from '../hatch/graph';
import { Grid, cross, dot, far, mid, sub, unit } from '../runs/plane';
import { crossesOf } from '../slab/cells';
import { type Face, boundsOf, facesOf } from '../wallqty/faces';

/** 두 끝을 하나로 보는 거리 · 이보다 짧은 토막은 이름을 짓지 않음 · 높이가 이만큼은 달라도 맞은 것(mm) */
const [SAME, BIT, FIT] = [3, 20, 10];
/** 이보다 좁고 폭의 여덟 배보다 긴 면은 처마 홈통이나 물끊기의 두 줄 사이다(mm) */
const NARROW = 200;
/** 이보다 작은 안쪽 고리는 빼지 않는다(mm²) */
const SPECK = 40_000;
/** 이보다 짧은 떨어진 선은 귀를 지나쳐 그은 것이다(mm) */
const STUB = 300;
const DEG = Math.PI / 180;

export type Name = 'ridge' | 'hip' | 'valley' | 'bend' | 'eave' | 'gable' | 'top' | 'wall' | 'rim' | 'hole';
/** hole = 뚫린 데, off = 세지 않음, join = 안쪽 고리가 둘러싼 면과 한 면, roof = 안쪽 고리도 지붕면 */
export type Use = 'hole' | 'off' | 'join' | 'roof';
/** 사람이 면 하나에 정한 것. p가 든 면의 것이다 */
export interface Hand {
  p: Vec2;
  g?: number;
  /** 낮아지는 쪽(라디안) */
  dir?: number;
  eave?: number;
  use?: Use;
}
export interface RoofIn {
  lines: readonly Line[];
  /** 물매로 읽힌 글 · 뚫린 데를 말하는 글(지시선이 있으면 그 끝) · 그 밖의 글의 자리. h = 글자 높이 */
  pitches: readonly { p: Vec2; v: number; said: string; h: string }[];
  holes: readonly { p: Vec2; h: number }[];
  notes: readonly Vec2[];
  /** 화살표: 꼬리에서 촉으로 */
  arrows: readonly { a: Vec2; b: Vec2; h: string }[];
  /** 도면에 적힌 물매와 화살표를 쓴다 */
  trust: boolean;
  /** 화살표가 높은 쪽을 가리킨다 */
  uphill: boolean;
  /** 모든 면의 물매와 처마 높이 */
  g: number | null;
  eave: number | null;
  hands: readonly Hand[];
  /** 선 하나의 이름을 사람이 정한 것. null이면 세지 않는다 */
  named: readonly { p: Vec2; name: Name | null }[];
  /** 둘레의 변 a ~ b에 사람이 정한 것(828차): 그 처마의 물매나, 낮아지지 않는 박공. 마루가 닿아 나뉜 변도 그 사이에 놓였으면 같다 */
  rims?: readonly { a: Vec2; b: Vec2; g?: number; gable?: true }[];
}
/** pitch = 물매를 모름, dir = 낮아지는 쪽을 모름, isle = 지붕면 안에 홀로 그린 고리가 무엇인지 모름, loose = 끝이 떨어진 선이 들어 면이 덜 나뉘었을 수 있음 */
export type Why = 'pitch' | 'dir' | 'isle' | 'loose';
export interface Roof {
  /** join = 사람이 둘러싼 면과 한 면이라고 한 안쪽 고리 */
  kind: 'roof' | 'hole' | 'isle' | 'band' | 'off' | 'join';
  /** 지붕면의 번호(1부터). 아니면 0 */
  no: number;
  loops: Vec2[][];
  at: Vec2;
  plan: number;
  why: Why[];
  /** 물매와 낮아지는 쪽의 단위 벡터와, 그것이 어디서 왔는지 */
  g: number | null;
  u: Vec2 | null;
  from: 'hand' | 'arrow' | 'eave' | 'flat' | null;
  /** 높이 = c + grad · p. 처마 높이를 모르면 c는 null */
  grad: Vec2 | null;
  c: number | null;
  area: number | null;
  /** 도면에 적힌 물매와 화살표. 쓰지 않았어도 견준다 */
  read: RoofIn['pitches'][number] | null;
  arrow: Vec2 | null;
  /** 고를 수 있는 쪽: 면의 변마다 직각으로 바깥 */
  ways: Vec2[];
}
/** 같은 이름으로 한 줄로 이어진 선 */
export interface Run {
  name: Name;
  pts: Vec2[];
  plan: number;
  long: number;
  faces: number[];
  /** 두 면의 높이가 어긋난 만큼(mm). 맞거나 견줄 것이 없으면 0 */
  off: number;
}
export interface RoofRead {
  faces: Roof[];
  runs: Run[];
  /** 모르는 면에 닿았거나 어느 쪽이 위인지 모르는 선의 토막 */
  dark: { a: Vec2; b: Vec2 }[];
  /** 면을 나누지 못한, 끝이 떨어진 선 */
  loose: { a: Vec2; b: Vec2 }[];
  /** 꺾이지 않는 두 면을 나눈 선의 수 */
  flat: number;
}

interface Side {
  a: Vec2;
  b: Vec2;
  /** 이은 토막들의 길이의 합 */
  long: number;
  /** a → b의 왼쪽과 오른쪽의 면. 0은 바깥 */
  l: number;
  r: number;
}
const isNarrow = (f: Face): boolean => f.wide < NARROW && f.area > 8 * f.wide ** 2;
const boxes = new WeakMap<Roof, ReturnType<typeof boundsOf>>();
const boxFor = (f: Roof): ReturnType<typeof boundsOf> => boxes.get(f) ?? ((b) => (boxes.set(f, b), b))(boundsOf(f.loops[0] ?? []));
const inFace = (f: Roof, p: Vec2): boolean => ((b) => p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY)(boxFor(f)) && f.loops.reduce((on, l) => (pointInRing(p.x, p.y, l.map((q) => q.x), l.map((q) => q.y)) ? !on : on), false);
const angleTo = (a: Vec2, b: Vec2): number => Math.abs(Math.atan2(cross(a, b), dot(a, b)));
const turnOf = (t: number): Vec2 => ({ x: Math.cos(t), y: Math.sin(t) });

/** 1 ~ 2 mm 비켜 겹쳐 그린 선들을 하나로: 거의 나란한 두 선이 엇갈리면 그 사이의 실오라기가 면을 어긋나게 나눈다. 겹친 것들의 모든 끝이 이은 줄에서 3 mm 안일 때만 */
export function single<T extends { a: Vec2; b: Vec2 }>(lines: readonly T[]): T[] {
  const list = lines.filter((l) => far(l.a, l.b) > 1);
  const near = new Grid<number>(2000);
  list.forEach((l, i) => near.put(i, l.a, l.b));
  const up = list.map((_, i) => i);
  const top = (i: number): number => (up[i] === i ? i : (up[i] = top(up[i]!)));
  list.forEach((l, i) => {
    const [u, long] = [unit(sub(l.b, l.a)), far(l.a, l.b)];
    for (const j of near.near(l.a, l.b)) {
      const o = list[j]!;
      if (j === i || far(o.a, o.b) > long) continue;
      const [s, t] = [dot(sub(o.a, l.a), u), dot(sub(o.b, l.a), u)];
      const [p, q] = [cross(u, sub(o.a, l.a)), cross(u, sub(o.b, l.a))];
      const [lo, hi] = [Math.max(0, Math.min(s, t)), Math.min(long, Math.max(s, t))];
      if (hi - lo < 5) continue;
      const off = (x: number): number => Math.abs(p + ((q - p) * (x - s)) / (t - s || 1));
      if (off(lo) < SAME && off(hi) < SAME) up[top(j)] = top(i);
    }
  });
  const sets = new Map<number, T[]>();
  list.forEach((l, i) => ((k) => ((x) => (x ? void x.push(l) : void sets.set(k, [l])))(sets.get(k)))(top(i)));
  return [...sets.values()].flatMap((own): T[] => {
    if (own.length < 2) return own;
    const pts = own.flatMap((l) => [l.a, l.b]);
    const long = own.reduce((m, l) => (far(l.a, l.b) > far(m.a, m.b) ? l : m));
    const u = unit(sub(long.b, long.a));
    const by = [...pts].sort((x, y) => dot(x, u) - dot(y, u));
    const [a, b] = [by[0]!, by.at(-1)!];
    return pts.every((x) => far(x, foot(x, a, b)) < SAME) ? [{ ...long, a, b }] : own;
  });
}
/** 선이 나눈 면과, 면 사이의 토막들 */
function split(given: readonly Line[]): { faces: Face[]; sides: Side[]; loose: { a: Vec2; b: Vec2 }[]; isles: Map<number, number> } {
  const lines = single(given);
  const o = lines[0]?.a ?? { x: 0, y: 0 };
  const curves = lines.flatMap((l): Curve[] => (far(l.a, l.b) > 1 ? [pieceToCurve({ k: 'line', a: sub(l.a, o), b: sub(l.b, o) })!].filter(Boolean) : []));
  if (!curves.length) return { faces: [{ loops: [], at: o, wide: Infinity, area: Infinity }], sides: [], loose: [], isles: new Map() };
  const opt = { mergeTol: SAME, sampleTol: 2, gapTol: 0 };
  const g = buildGraph(curves, opt);
  const { faces, face } = facesOf(g);
  const at = (v: number): Vec2 => ({ x: g.vx[v]! + o.x, y: g.vy[v]! + o.y });
  const sides: Side[] = [];
  const dead: { a: Vec2; b: Vec2 }[] = [];
  const degree = new Map<number, number[]>();
  g.pieces.forEach((p, i) => {
    for (const v of [p.va, p.vb]) ((l) => (l ? void l.push(i) : void degree.set(v, [i])))(degree.get(v));
  });
  // 면을 나누지 못해 걷힌 토막들: 선마다 잇는다
  const kept = new Set(g.pieces.map((p) => `${p.va},${p.vb}`));
  const raw = arrange(curves, opt);
  const bits = new Map<number, Vec2[]>();
  for (const p of raw.pieces) if (!kept.has(`${p.va},${p.vb}`)) ((l) => bits.set(p.curve, [...l, ...[p.va, p.vb].map((v) => ({ x: raw.vx[v]! + o.x, y: raw.vy[v]! + o.y }))]))(bits.get(p.curve) ?? []);
  for (const pts of bits.values()) ((a) => ((b) => far(a, b) > STUB && dead.push({ a, b }))(pts.reduce((m, q) => (far(q, a) > far(m, a) ? q : m), a)))(pts.reduce((m, q) => (far(q, pts[0]!) > far(m, pts[0]!) ? q : m), pts[0]!));
  // 갈라지지 않는 데를 지나 한 줄로 이어 본다: 나눠 그린 토막과 1 ~ 2 mm 꺾인 데에서 변의 쪽이 틀어지지 않게
  const done = new Set<number>();
  g.pieces.forEach((p, i) => {
    if (done.has(i)) return;
    done.add(i);
    const chain = [p.va, p.vb];
    for (const back of [true, false]) {
      let now = i;
      for (;;) {
        const v = back ? chain[0]! : chain.at(-1)!;
        const own = degree.get(v)!;
        const j = own.length === 2 ? own.find((x) => x !== now) : undefined;
        if (j === undefined || done.has(j)) break;
        const q = g.pieces[j]!;
        done.add(j);
        now = j;
        const w = q.va === v ? q.vb : q.va;
        if (back) chain.unshift(w);
        else chain.push(w);
      }
    }
    const pts = chain.map(at);
    const [l, r] = [face[2 * i]!, face[2 * i + 1]!];
    const k = chain.findIndex((v, x) => v === p.va && chain[x + 1] === p.vb);
    for (const [s, e] of straight(pts)) sides.push({ a: pts[s]!, b: pts[e]!, long: pts.slice(s + 1, e + 1).reduce((n, q, x) => n + far(q, pts[s + x]!), 0), ...(k >= 0 ? { l, r } : { l: r, r: l }) });
  });
  // 겹쳐 그린 선은 떨어진 것이 아니다
  const loose = dead.filter(({ a, b }) => ((m, u) => !sides.some((s) => Math.abs(cross(u, unit(sub(s.b, s.a)))) < 0.01 && Math.abs(cross(u, sub(s.a, m))) < SAME && dot(sub(s.a, m), u) * dot(sub(s.b, m), u) <= 0))(mid(a, b), unit(sub(b, a))));
  for (const f of faces) {
    f.at = { x: f.at.x + o.x, y: f.at.y + o.y };
    for (const l of f.loops) for (let i = 0; i < l.xs.length; i++) ((l.xs[i] = l.xs[i]! + o.x), (l.ys[i] = l.ys[i]! + o.y));
  }
  // 다른 면의 구멍을 이루는 묶음 안의 면들과, 그것을 둘러싼 면. 좁은 띠가 둘러싼 것은 홀로 그린 것이 아니다: 처마 밖에 홈통의 줄을 하나 더 그린 지붕이다
  const inner = new Map(faces.flatMap((f, i) => (i && !isNarrow(f) ? f.loops.slice(1).map((l) => [g.comp[g.start(l.walk[0]!)]!, i] as const) : [])));
  const isles = new Map(faces.flatMap((f, i) => (i ? ((up) => (up === undefined ? [] : [[i, up] as const]))(inner.get(g.comp[g.start(f.loops[0]!.walk[0]!)]!)) : [])));
  return { faces, sides, loose, isles };
}

/** 고리의 귀들만: 가장 크게 꺾인 데에서 시작해, 나눠 그린 토막과 1 ~ 2 mm 꺾인 데를 잇는다 */
export function cornersOf(ring: readonly Vec2[]): Vec2[] {
  const turn = ring.map((p, i) => angleTo(sub(p, ring.at(i - 1)!), sub(ring[(i + 1) % ring.length]!, p)));
  const at = turn.indexOf(turn.reduce((m, t) => Math.max(m, t), 0));
  const pts = [...ring.slice(at), ...ring.slice(0, at + 1)];
  const out = straight(pts).map(([s]) => pts[s]!);
  // 가르는 줄과 나란한 변에서는 나눠 그린 점도 가장 먼 점일 수 있다
  return out.filter((p, i) => ((a, b) => far(p, foot(p, a, b)) >= SAME)(out.at(i - 1)!, out[(i + 1) % out.length]!));
}
/** 이은 점들을 곧은 토막들로: 어느 점도 그 줄에서 3 mm 넘게 벗어나지 않게 */
function straight(pts: readonly Vec2[]): [number, number][] {
  const out: [number, number][] = [];
  const cut = (s: number, e: number): void => {
    let [d, at] = [SAME, -1];
    // 닫힌 고리면 두 끝이 같다: 가장 먼 점에서 가른다
    for (let i = s + 1; i < e; i++) ((x) => x > d && ([d, at] = [x, i]))(far(pts[i]!, foot(pts[i]!, pts[s]!, pts[e]!)));
    if (at < 0) return void out.push([s, e]);
    cut(s, at);
    cut(at, e);
  };
  cut(0, pts.length - 1);
  return out;
}

export function readRoof(inp: RoofIn): RoofRead {
  // --- 면 -----------------------------------------------------------------------------------
  let net = split(inp.lines);
  const faceAt = (p: Vec2): number => net.faces.findIndex((f, i) => i > 0 && f.loops.reduce((on, l) => (pointInRing(p.x, p.y, l.xs, l.ys) ? !on : on), false));
  // 네 변의 너머가 모두 다른 면인 X는 뚫린 데의 표시다. 바깥에 닿은 X는 모임지붕의 추녀들이다
  const rim = (k: number): boolean => net.sides.some((s) => (s.l === k && !s.r) || (s.r === k && !s.l));
  const crossed = crossesOf(inp.lines).filter((x) => x.quad.every((a, i) => ((m) => ((k) => k > 0 && !rim(k))(faceAt({ x: x.c.x + (m.x - x.c.x) / 2, y: x.c.y + (m.y - x.c.y) / 2 })))(mid(a, x.quad[(i + 1) % 4]!))));
  if (crossed.length) {
    const own = new Set(crossed.flatMap((x) => x.own));
    net = split(inp.lines.filter((l) => !own.has(l)));
  }
  const { faces, sides, loose, isles } = net;
  const rings = (f: Face): Vec2[][] => f.loops.map((l) => l.xs.map((x, i) => ({ x, y: l.ys[i]! })));
  const all = faces.map((f): Roof => ({ kind: 'roof', no: 0, loops: rings(f), at: f.at, plan: f.area, why: [], g: null, u: null, from: null, grad: null, c: null, area: null, read: null, arrow: null, ways: [] }));
  const inIsle = (p: Vec2): number => all.findIndex((f, i) => isles.has(i) && inFace(f, p));
  const hand = new Map<number, Hand>();
  for (const x of inp.hands) ((k) => k > 0 && hand.set(k, { ...hand.get(k), ...x }))(all.findIndex((f, i) => i > 0 && inFace(f, x.p)));
  const holes = new Set<number>(crossed.map((x) => all.findIndex((f, i) => i > 0 && inFace(f, x.c))));
  for (const { p, h } of inp.holes) {
    // 글이 고리 안이나 바로 곁에 있다
    let k = inIsle(p);
    if (k < 0) k = [...isles.keys()].reduce<{ k: number; d: number }>((m, i) => ((d) => (d < m.d ? { k: i, d } : m))(all[i]!.loops[0]!.reduce((n, a, j, l) => Math.min(n, ((q) => far(q, p))(foot(p, a, l[(j + 1) % l.length]!))), Infinity)), { k: -1, d: 3 * h }).k;
    if (k > 0) holes.add(k);
  }
  const tagged = new Set([...inp.notes, ...inp.pitches.map((x) => x.p)].map(inIsle));
  /** 안쪽 고리를 둘러싼 면 */
  const around = (i: number): number => isles.get(i) ?? 0;
  const joined = new Map<number, number>();
  all.forEach((f, i) => {
    if (!i) return;
    const use = hand.get(i)?.use;
    if (use === 'hole' || use === 'off') f.kind = use;
    else if (use === 'join' && isles.has(i)) joined.set(i, around(i));
    else if (use === 'roof') f.kind = 'roof';
    else if (holes.has(i)) f.kind = 'hole';
    else if (isles.has(i)) f.plan < SPECK || tagged.has(i) ? joined.set(i, around(i)) : ((f.kind = 'isle'), f.why.push('isle'));
    else if (isNarrow(faces[i]!)) f.kind = 'band';
  });

  // --- 물매와 낮아지는 쪽 ------------------------------------------------------------------------
  const isRoof = (k: number): boolean => k > 0 && all[k]!.kind === 'roof' && !joined.has(k);
  /** 바깥으로 보는 것: 바깥, 좁은 띠, 둘러싸이지 않은 뚫린 데(중정) */
  const open = (k: number): boolean => !k || all[k]!.kind === 'band' || (all[k]!.kind === 'hole' && !isles.has(k));
  const edges = sides.filter((s) => s.l !== s.r && far(s.a, s.b) >= BIT).map((s) => ({ ...s, t: unit(sub(s.b, s.a)) }));
  const ofFace = all.map((): (typeof edges)[number][] => []);
  for (const e of edges) (ofFace[e.l]!.push(e), ofFace[e.r]!.push(e));
  /** 그 면에서 본 변의 바깥쪽 */
  const out = (e: (typeof edges)[number], k: number): Vec2 => (e.l === k ? { x: e.t.y, y: -e.t.x } : { x: -e.t.y, y: e.t.x });
  /** 2° 안은 한 쪽이다. 긴 변의 것을 쓴다 */
  const some = (list: readonly { u: Vec2; long: number }[]): Vec2[] => {
    const got: Vec2[] = [];
    for (const { u } of [...list].sort((a, b) => b.long - a.long)) if (!got.some((v) => angleTo(u, v) < 2 * DEG)) got.push(u);
    return got;
  };
  const rims = new Map<(typeof edges)[number], { g?: number; gable?: true }>();
  for (const x of inp.rims ?? []) for (const e of edges) if (open(e.l) !== open(e.r) && Math.abs(cross(e.t, unit(sub(x.b, x.a)))) < 0.02 && ((m) => far(foot(m, x.a, x.b), m) < 5)(mid(e.a, e.b))) rims.set(e, x);
  /** 그 면의 처마 변마다 정한 물매. 저마다 다르면 한 면이 아니라 둘레만 그린 지붕이다: 모른다 */
  const rimG = (k: number): number | null | undefined => {
    const own = ofFace[k]!.filter((e) => open(e.l === k ? e.r : e.l) && !rims.get(e)?.gable).map((e) => rims.get(e)?.g);
    return own.every((g) => g === own[0]) ? own[0] : null;
  };
  const cands = new Map<number, Vec2[]>();
  all.forEach((f, k) => {
    if (!isRoof(k)) return;
    const own = hand.get(k);
    const words = inp.pitches.filter((w) => inFace(f, w.p));
    if (words.length && words.every((w) => Math.abs(w.v - words[0]!.v) < 1e-6)) f.read = words[0]!;
    f.ways = some(ofFace[k]!.map((e) => ({ u: out(e, k), long: e.long })));
    const heads = inp.arrows.filter((x) => inFace(f, mid(x.a, x.b))).map((x) => unit(inp.uphill ? sub(x.a, x.b) : sub(x.b, x.a)));
    if (heads.length && heads.every((v) => angleTo(v, heads[0]!) < 5 * DEG)) f.arrow = f.ways.find((w) => angleTo(w, heads[0]!) < 3 * DEG) ?? heads[0]!;
    const rim = inp.rims?.length ? rimG(k) : undefined;
    f.g = own?.g ?? (rim === null ? null : rim ?? (inp.trust ? f.read?.v : undefined) ?? inp.g);
    if (f.g === null) f.why.push('pitch');
    if (f.g === 0) [f.u, f.from] = [{ x: 0, y: -1 }, 'flat'];
    else if (own?.dir !== undefined) [f.u, f.from] = [f.ways.find((w) => angleTo(w, turnOf(own.dir!)) < 0.1 * DEG) ?? turnOf(own.dir), 'hand'];
    else if (inp.trust && f.arrow) [f.u, f.from] = [f.arrow, 'arrow'];
    cands.set(k, f.u ? [f.u] : some(ofFace[k]!.flatMap((e) => (open(e.l === k ? e.r : e.l) && !rims.get(e)?.gable ? [{ u: out(e, k), long: e.long }] : []))));
  });
  const gradOf = (k: number, u: Vec2): Vec2 => ((g) => ({ x: -g * u.x, y: -g * u.y }))(all[k]!.g!);
  /** 그 선을 따라 얼마나 오르는지: 0 = 수평, 1 = 물매를 따라 */
  const along = (e: (typeof edges)[number], p: Vec2): number => ((l) => (l ? Math.abs(dot(p, e.t)) / l : 0))(Math.hypot(p.x, p.y));
  /** 합각: 한 면은 물매를 따라 오르고 다른 면은 수평인 선. 수평인 쪽(왼쪽 면이면 1, 오른쪽이면 -1). 아니면 0 */
  const split2 = (e: (typeof edges)[number], p: Vec2, q: Vec2): number => ((s, t) => (Math.max(s, t) > 0.985 && Math.min(s, t) < 0.17 ? (s < t ? 1 : -1) : 0))(along(e, p), along(e, q));
  /** 두 평면(왼쪽, 오른쪽)이 그 선을 따라 맞는지: 2 = 꺾여 만남, 1 = 한 평면이거나 합각(수평인 면이 그 선까지 오른다), 0 = 어긋남 */
  const meet = (e: (typeof edges)[number], p: Vec2, q: Vec2): number => {
    const d = sub(p, q);
    const top = Math.max(Math.hypot(p.x, p.y), Math.hypot(q.x, q.y));
    if (Math.abs(dot(d, e.t)) <= 0.03 * top) return Math.hypot(d.x, d.y) < 0.02 * top ? 1 : 2;
    const level = split2(e, p, q);
    return level && level * dot(level > 0 ? p : q, { x: e.t.y, y: -e.t.x }) > 0 ? 1 : 0;
  };
  const meets = (e: (typeof edges)[number], k: number, u: Vec2, n: number, v: Vec2): number => (e.l === k ? meet(e, gradOf(k, u), gradOf(n, v)) : meet(e, gradOf(n, v), gradOf(k, u)));
  /** 이 선에서 두 면의 쪽을 어떻게 골라도 꺾여 만나지 않으면, 너머의 면이 이 선에 직각으로 낮아질 수 있을 때 그쪽도 대어 본다 */
  // 한 선은 한 번만 더한다(834차): 아래에서 버린 쪽을 다시 더하면 더하고 버리기를 끝없이 되풀이한다
  const grown = new Set<string>();
  const wider = (k: number): boolean => {
    const list = cands.get(k)!;
    if (list.length === 1 || all[k]!.u) return false;
    const more = ofFace[k]!.flatMap((e, i) => {
      if (grown.has(`${k} ${i}`)) return [];
      const n = e.l === k ? e.r : e.l;
      const own = out(e, k);
      const other = isRoof(n) ? cands.get(n)! : [];
      if (list.some((u) => angleTo(u, own) < 3 * DEG) || !other.some((v) => angleTo(v, own) < 3 * DEG)) return [];
      const clash = !list.length || (all[k]!.g !== null && all[n]!.g !== null && list.every((u) => other.every((v) => meets(e, k, u, n, v) < 2)));
      return clash ? [{ u: own, long: e.long, i }] : [];
    });
    for (const { i } of more) grown.add(`${k} ${i}`);
    if (more.length) cands.set(k, [...list, ...some(more)]);
    return more.length > 0;
  };
  for (let moved = true; moved; ) {
    moved = false;
    for (const k of cands.keys()) if (wider(k)) moved = true;
    for (const [k, list] of cands) {
      if (list.length < 2 || all[k]!.g === null) continue;
      const [scores, sums] = [list.map(() => Infinity), list.map(() => 0)];
      for (const e of ofFace[k]!) {
        const n = e.l === k ? e.r : e.l;
        const other = isRoof(n) && all[n]!.g !== null ? cands.get(n)! : [];
        if (!other.length) continue;
        const own = list.map((u) => other.reduce((m, v) => Math.max(m, meets(e, k, u, n, v)), 0));
        // 어느 쪽으로 보아도 어긋나는 선은 쪽을 말하지 않는다
        if (own.some((s) => s > 0)) own.forEach((s, i) => ([scores[i], sums[i]] = [Math.min(scores[i]!, s), sums[i]! + s]));
      }
      const best = scores.reduce((m, s) => Math.max(m, s), 0);
      // 가장 덜 맞는 선이 같으면 꺾여 만나는 선이 많은 쪽
      const most = sums.reduce((m, s, i) => (scores[i] === best ? Math.max(m, s) : m), 0);
      const kept = list.filter((_, i) => scores[i] === best && sums[i] === most);
      if (best > 0 && kept.length < list.length) (cands.set(k, kept), (moved = true));
    }
  }
  for (const [k, list] of cands) {
    const f = all[k]!;
    if (!f.u && list.length === 1) [f.u, f.from] = [list[0]!, 'eave'];
    if (!f.u) f.why.push('dir');
    // 처마가 짧으면 1 ~ 2 mm 어긋난 끝에도 쪽이 돈다: 나란하거나 직각인 긴 변에 맞춘다(0.3°까지)
    if (f.u && f.from !== 'hand')
      ((best) => best && (f.u = best.u))(ofFace[k]!.reduce<{ u: Vec2; long: number } | null>((m, e) => [e.t, { x: -e.t.x, y: -e.t.y }, { x: -e.t.y, y: e.t.x }, { x: e.t.y, y: -e.t.x }].reduce((n, u) => (angleTo(u, f.u!) < 0.3 * DEG && (!n || e.long > n.long) ? { u, long: e.long } : n), m), null));
    // 기운 넓이는 물매만 알면 된다. 쪽은 선의 이름과 길이에 쓴다
    if (f.g !== null) f.area = f.plan * Math.sqrt(1 + f.g * f.g);
    if (f.u && f.g !== null) f.grad = gradOf(k, f.u);
  }
  // 끝이 떨어진 선이 든 면은 하나가 아닐 수 있다: 사람이 지붕면이 맞다고 하기 전에는 세지 않는다
  for (const { a, b } of loose) ((k) => k > 0 && hand.get(k)?.use !== 'roof' && !all[k]!.why.includes('loose') && (all[k]!.why.push('loose'), (all[k]!.grad = null), (all[k]!.area = null)))(all.findIndex((f, i) => isRoof(i) && inFace(f, mid(a, b))));
  // 둘러싼 면과 한 면인 고리: 그 넓이를 둘러싼 면에 더한다
  for (const [k, by] of joined) {
    let up = by;
    while (joined.has(up)) up = joined.get(up)!;
    const f = all[up];
    all[k]!.kind = 'join';
    if (!f || !isRoof(up)) continue;
    const own = all[k]!;
    f.loops = f.loops.filter((l, i) => !i || !l.some((p) => own.loops[0]!.some((q) => far(p, q) < SAME)));
    f.plan += own.plan;
    if (f.area !== null) f.area = f.plan * Math.sqrt(1 + f.g! * f.g!);
  }

  // --- 높이 ------------------------------------------------------------------------------------
  const rise = (k: number, p: Vec2): number => dot(all[k]!.grad!, p);
  /** 바깥으로 낮아지는 수평한 끝들 가운데 가장 낮은 것이 처마 높이다. 그 면에 따로 넣은 것이면 다른 지붕 위에 놓인 끝도 본다 */
  all.forEach((f, k) => {
    const mine = hand.get(k)?.eave;
    const eave = mine ?? inp.eave;
    if (!isRoof(k) || !f.grad || eave === null) return;
    const low = ofFace[k]!.flatMap((e) => ((mine !== undefined || open(e.l === k ? e.r : e.l)) && (f.g === 0 || (Math.abs(dot(f.grad!, e.t)) < 0.05 * f.g! && dot(f.grad!, out(e, k)) < 0)) ? [rise(k, mid(e.a, e.b))] : []));
    if (low.length) f.c = eave - low.reduce((m, v) => Math.min(m, v));
  });
  const both = edges.filter((e) => isRoof(e.l) && isRoof(e.r) && all[e.l]!.grad && all[e.r]!.grad);
  /** 마루 · 추녀 · 골이면 0, 한쪽으로 흐르며 꺾이면 1, 한 평면이면 2 */
  const rank = (e: (typeof edges)[number]): number => {
    const [n, p, q] = [out(e, e.l), all[e.l]!, all[e.r]!];
    const [a, b] = [dot(p.grad!, n), dot(q.grad!, n)];
    return a * b <= 0 ? 0 : Math.hypot(p.grad!.x - q.grad!.x, p.grad!.y - q.grad!.y) < 0.02 * Math.max(p.g!, q.g!) ? 2 : 1;
  };
  // 처마가 없는 면의 높이는 맞닿은 면에서 온다. 두 면이 갈라져 낮아지거나 모여 낮아지는 선부터: 한쪽으로 흐르는 선에는 단이 있을 수 있다
  const ranks = new Map(both.map((e) => [e, rank(e)]));
  for (let step = 0; step < 3; step++) for (let moved = true; moved; ) {
    moved = false;
    for (const e of both) for (const [p, q] of [[e.l, e.r], [e.r, e.l]] as const) {
      const [f, n] = [all[p]!, all[q]!];
      if (ranks.get(e)! > step) continue;
      if (f.c === null || n.c !== null || Math.abs(dot(sub(f.grad!, n.grad!), e.t)) > 0.03 * Math.max(f.g!, n.g!)) continue;
      n.c = f.c + rise(p, mid(e.a, e.b)) - rise(q, mid(e.a, e.b));
      moved = true;
    }
  }

  // --- 선의 이름과 길이 --------------------------------------------------------------------------
  type Bit = { a: Vec2; b: Vec2; name: Name; plan: number; long: number; faces: number[]; off: number };
  const bits: Bit[] = [];
  const dark: RoofRead['dark'] = [];
  let flat = 0;
  const slope = (k: number, e: (typeof edges)[number]): number => Math.hypot(e.long, dot(all[k]!.grad!, e.t) * e.long);
  /** 면 하나의 끝으로 본 이름 */
  const endName = (k: number, e: (typeof edges)[number]): Name => {
    const f = all[k]!;
    if (!f.g) return 'rim';
    return Math.abs(dot(f.grad!, e.t)) / f.g > Math.SQRT1_2 ? 'gable' : dot(f.grad!, out(e, k)) < 0 ? 'eave' : 'top';
  };
  const named = new Map<(typeof edges)[number], Name | null>();
  for (const x of inp.named) ((best) => best.e && named.set(best.e, x.name))(edges.reduce<{ e: (typeof edges)[number] | null; d: number }>((m, e) => ((d) => (d < m.d ? { e, d } : m))(far(foot(x.p, e.a, e.b), x.p)), { e: null, d: 50 }));
  for (const e of edges) {
    const mine = [e.l, e.r].filter(isRoof);
    if (!mine.length || all[e.l]!.kind === 'isle' || all[e.r]!.kind === 'isle' || joined.has(e.l) || joined.has(e.r)) continue;
    const say = named.get(e);
    if (say === null) continue;
    const put = (name: Name, faces: number[], off = 0): void => void bits.push({ a: e.a, b: e.b, name, plan: e.long, long: faces.reduce((m, k) => Math.max(m, slope(k, e)), 0), faces, off });
    if (mine.some((k) => !all[k]!.grad)) {
      dark.push({ a: e.a, b: e.b });
      continue;
    }
    if (mine.length < 2) {
      const k = mine[0]!;
      const n = e.l === k ? e.r : e.l;
      put(say ?? (all[n]!.kind === 'hole' && isles.has(n) ? 'hole' : endName(k, e)), [k]);
      continue;
    }
    const [p, q] = [all[e.l]!, all[e.r]!];
    const n = out(e, e.l);
    const top = Math.max(p.g!, q.g!);
    const [a, b] = [dot(p.grad!, n) / (top || 1), dot(q.grad!, n) / (top || 1)];
    const [s, t] = [dot(p.grad!, e.t), dot(q.grad!, e.t)];
    /** 왼쪽 면이 위에 있는 만큼: 두 끝에서. 높이를 모르면 선을 따라 벌어진 만큼 */
    const gap = p.c !== null && q.c !== null ? [e.a, e.b].map((x) => p.c! + rise(e.l, x) - q.c! - rise(e.r, x)) : null;
    const wide = gap ? Math.max(Math.abs(gap[0]!), Math.abs(gap[1]!)) : Math.abs(s - t) * e.long;
    const off = wide > FIT ? wide : 0;
    if (say) {
      put(say, [e.l, e.r], say === 'wall' ? 0 : off);
      continue;
    }
    if (!top || (Math.hypot(p.grad!.x - q.grad!.x, p.grad!.y - q.grad!.y) < 0.02 * top && !off)) {
      flat++;
      continue;
    }
    // 합각: 한 면은 물매를 따라 오르고 다른 면은 수평이다
    const over = (up: number, low: number): void => (put(endName(up, e), [up]), put('wall', [low]));
    const side = split2(e, p.grad!, q.grad!);
    if (side) {
      const [level, steep] = side > 0 ? [e.l, e.r] : [e.r, e.l];
      if (endName(level, e) === 'top' || endName(level, e) === 'rim') over(steep, level);
      else if (gap) gap[0]! + gap[1]! > 0 ? over(e.l, e.r) : over(e.r, e.l);
      else dark.push({ a: e.a, b: e.b });
      continue;
    }
    const fold = a - b;
    const one = fold > 0 ? (a > -0.02 && b < 0.02 ? (Math.max(Math.abs(s), Math.abs(t)) < 0.05 * top ? 'ridge' : 'hip') : 'bend') : a < 0.02 && b > -0.02 ? 'valley' : 'bend';
    // 한쪽으로만 흐르는데 한 면이 온전히 위에 있으면 단이 진 지붕이다
    if (one === 'bend' && gap && Math.min(Math.abs(gap[0]!), Math.abs(gap[1]!)) > FIT && gap[0]! * gap[1]! > 0) gap[0]! > 0 ? over(e.l, e.r) : over(e.r, e.l);
    else put(one, [e.l, e.r], off);
  }

  // --- 번호와 이은 선 ----------------------------------------------------------------------------
  // 두른 상자의 가운데가 위에 있는 것부터, 50 cm 안은 한 줄로 보고 왼쪽부터
  const spots = all.flatMap((f, i) => (i && f.kind === 'roof' && !joined.has(i) ? [((b) => ({ i, x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }))(boundsOf(f.loops[0]!))] : [])).sort((p, q) => q.y - p.y);
  const rows = spots.reduce<(typeof spots)[]>((l, s) => (l.length && l.at(-1)![0]!.y - s.y < 500 ? l.at(-1)!.push(s) : l.push([s]), l), []);
  const order = rows.flatMap((l) => l.sort((p, q) => p.x - q.x).map((s) => s.i));
  order.forEach((i, k) => (all[i]!.no = k + 1));
  const seen = order.map((i) => all[i]!);
  const at = new Map(order.map((i, k) => [i, k]));
  const rest = all.flatMap((f, i) => (i && !at.has(i) && (!joined.has(i) || hand.get(i)?.use === 'join') ? [f] : []));
  /** 한 면이거나 한 평면에 놓인 두 면의 선만 잇는다: 마루를 넘는 박공과 꼭대기에서 만난 추녀는 저마다의 줄이다 */
  const same = (p: number, q: number, at0: Vec2): boolean => p === q || ((a, b) => Math.hypot(a.grad!.x - b.grad!.x, a.grad!.y - b.grad!.y) < 0.02 * Math.max(a.g!, b.g!) && (a.c === null || b.c === null || Math.abs(a.c - b.c + dot(sub(a.grad!, b.grad!), at0)) <= FIT))(seen[p]!, seen[q]!);
  return { faces: [...seen, ...rest], runs: runsOf(bits.map((x) => ({ ...x, faces: x.faces.map((k) => at.get(k)!) })), same), dark, loose, flat };
}
function foot(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const d = sub(b, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), d) / (dot(d, d) || 1)));
  return { x: a.x + d.x * t, y: a.y + d.y * t };
}
/** 같은 이름이고 면을 나눠 쓰며 끝이 맞닿아 10°까지 꺾이는 토막들을 한 줄로 */
function runsOf(bits: readonly { a: Vec2; b: Vec2; name: Name; plan: number; long: number; faces: number[]; off: number }[], same: (p: number, q: number, at: Vec2) => boolean): Run[] {
  const left = bits.map((x) => ({ ...x, used: false }));
  const ends = new Grid<(typeof left)[number]>(1000);
  for (const x of left) (ends.put(x, x.a, x.a), ends.put(x, x.b, x.b));
  const next = (p: Vec2, d: Vec2, { name, faces }: (typeof left)[number]): { x: (typeof left)[number]; q: Vec2 } | null => {
    let best: { x: (typeof left)[number]; q: Vec2; t: number } | null = null;
    for (const x of ends.near(p, p)) {
      if (x.used || x.name !== name || !faces.some((k) => x.faces.some((j) => same(k, j, p)))) continue;
      for (const [s, q] of [[x.a, x.b], [x.b, x.a]] as const) if (far(s, p) <= BIT) ((t) => t < 10 * DEG && (!best || t < best.t) && (best = { x, q, t }))(angleTo(d, unit(sub(q, s))));
    }
    return best;
  };
  const out: Run[] = [];
  for (const x of left) {
    if (x.used) continue;
    x.used = true;
    const run: Run = { name: x.name, pts: [x.a, x.b], plan: x.plan, long: x.long, faces: [...x.faces], off: x.off };
    for (const back of [false, true]) {
      if (back) run.pts.reverse();
      for (let end = x; ; ) {
        const [p, o] = [run.pts.at(-1)!, run.pts.at(-2)!];
        const got = next(p, unit(sub(p, o)), end);
        if (!got) break;
        got.x.used = true;
        end = got.x;
        run.pts.push(got.q);
        [run.plan, run.long, run.off] = [run.plan + got.x.plan, run.long + got.x.long, Math.max(run.off, got.x.off)];
        for (const k of got.x.faces) if (!run.faces.includes(k)) run.faces.push(k);
      }
    }
    out.push(run);
  }
  const rank: Name[] = ['ridge', 'hip', 'valley', 'bend', 'eave', 'gable', 'top', 'wall', 'rim', 'hole'];
  return out.sort((a, b) => rank.indexOf(a.name) - rank.indexOf(b.name));
}

// --- 재료 ----------------------------------------------------------------------------------------

/** 장이나 개로 시키는 것 하나. 겹치는 폭과 버리는 몫은 사람이 넣는다 */
export interface Stuff {
  id: string;
  name: string;
  /** 지붕면에 까는 것이면 area, 아니면 그 이름의 선들에 대는 것 */
  on: 'area' | Name[];
  /** 한 장의 가로와, 물매 쪽으로 세로(mm). 선에 대는 것은 h가 길이다 */
  w: number | null;
  h: number | null;
  lapW: number | null;
  lapH: number | null;
  /** 버리는 몫(%) */
  waste: number | null;
}
export type StuffLack = 'w' | 'h' | 'lapW' | 'lapH' | 'waste' | 'on' | 'over';
/** 비었거나 셈할 수 없는 값. over = 겹치는 폭이 한 장보다 크거나 같음 */
export function stuffLacks(s: Stuff): StuffLack[] {
  const flat = s.on === 'area';
  const out = (flat ? (['w', 'h', 'lapW', 'lapH', 'waste'] as const) : (['h', 'lapH', 'waste'] as const)).filter((k) => s[k] === null) as StuffLack[];
  if (!flat && !s.on.length) out.push('on');
  if ((flat && s.w !== null && s.lapW !== null && s.lapW >= s.w) || (s.h !== null && s.lapH !== null && s.lapH >= s.h)) out.push('over');
  return out;
}
/** 드는 장수. 면에는 기운 넓이를 한 장이 덮는 넓이로 나누고, 선에는 줄마다 겹쳐 이은 수를 더한 뒤, 버리는 몫을 더해 올린다 */
export function stuffCount(s: Stuff, area: number, runs: readonly Pick<Run, 'name' | 'long'>[]): number | null {
  if (stuffLacks(s).length) return null;
  const more = 1 + s.waste! / 100;
  const up = (v: number): number => Math.ceil(v * (1 - 1e-12) - 1e-9);
  if (s.on === 'area') return up((area / ((s.w! - s.lapW!) * (s.h! - s.lapH!))) * more);
  const pieces = runs.reduce((n, r) => n + (s.on.includes(r.name as never) ? Math.max(1, up((r.long - s.lapH!) / (s.h! - s.lapH!))) : 0), 0);
  return up(pieces * more);
}
