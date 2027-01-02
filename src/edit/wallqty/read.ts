/**
 * 평면에서 벽을 토막마다 읽는다(WALLQTY — 816차): 두께와 가운데 줄의 길이, 만나는 데는 한 번만, 문 · 창 · 트인 데, 기둥에 묻힌 데. 화면을 모른다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다.
 * 벽의 선 · 문과 창 · 벽 끝은 평면 치수(plandim/walls.ts)가 읽은 것을 그대로 쓴다. 여기서는 선이 나눈 면을 벽의 속과 빈 데로 가르고, 벽의 속을 두께가 같은 띠로 나눈다.
 *  - 면: 바깥과 방은 빈 데이고, 빈 데와 선 하나를 사이에 둔 좁은 면이 벽이다. 벽으로만 둘러싸인 좁은 면은 샤프트(짧은 것)이거나 벽의 켜(긴 것)다. 문과 창의 두 옆은 벽, 앞뒤는 빈 데다. 30 mm보다 얇은 켜는 마감이다
 *  - 띠: 벽 속의 가장자리에서 마주 본 두 줄. 다른 벽이 와 붙거나 기둥이 있는 데는 건너 잇고, 귀에서는 맞은편 벽의 바깥까지 늘인다
 *  - 겹친 데는 한 띠만 갖는다: 나란하면 두꺼운 것, 하나만 지나가면 지나가는 것, 둘 다 지나가거나 끝나면 두꺼운 것과 긴 것의 차례. 그래서 길이 × 두께의 합이 벽 속의 넓이와 같다
 *  - 띠로 다 덮지 못한 벽 속, 켜로 나뉜 벽, 두 줄이 아닌 선, 굽은 벽은 세지 않고 자리를 준다
 * 일의 양: 면을 나누는 셈 한 번, 벽의 가장자리마다 그 곁의 것만 상자 나무로 찾는다
 */
import type { Vec2 } from '../../core/model';
import { boxesOf } from '../frame/plan';
import { type Curve, pieceToCurve } from '../hatch/curves';
import { type Graph, buildGraph, pointInRing } from '../hatch/graph';
import { type BoxTree, boxTree, climb } from '../pdfsnap';
import type { Ink, Stroke } from '../plandim/axes';
import { type Frame, type Gap, POST, SAME, SLIP, type PlanRead, onLine, readPlan, roomy, said, toDrawing, toPlan } from '../plandim/walls';
import { add, cross, dot, far, mid, sub, unit } from '../runs/plane';
import { type Bounds, type Face, boundsOf, edgesOf, facesOf, loopsOf } from './faces';
import { type Poly, areaOf, cutAway, evenRound, hullOf, inPoly, leftOf, meetLine, meetOf } from './poly';

/** 벽으로 보는 두께(mm) */
export const [THIN, THICK] = [30, 650];
/** 벽의 속에 든 켜(공간쌓기의 틈 · 단열재)로 볼 두께. 이보다 넓으면 벽과 벽 사이의 빈 데다 */
const PLY = 200;
/** 벽 끝에서 기둥까지를 트인 데로 보는 한도 */
const NEAR = 1300;
/** 건너 잇는 거리와, 귀에서 늘이는 거리 */
const BRIDGE = 2000;
const REACH = 2 * THICK;
/** 외딴 벽을 가구일 수 있다고 말하는 길이와 두께(책장 · 붙박이장 · 조리대의 깊이) */
const [ISLE, DEEP] = [3000, 300];
/** 이보다 짧은 토막만 해치나 도면층이 다른 것은 다른 종류의 벽이 아니다 */
const BIT = 100;
/** 줄에서 이만큼 안에서 앞을 본다 */
const INSET = 4;

export type HoleKind = 'door' | 'window' | 'open' | 'unsure';
export interface Hole {
  /** 띠를 따라 놓인 자리 */
  u0: number;
  u1: number;
  kind: HoleKind;
  /** 도면이 말한 것(사람이 정하기 전) */
  drawn: HoleKind;
  /** 가운데와 두 끝(도면 좌표) */
  at: Vec2;
  ends: [Vec2, Vec2];
  /** 창호표에서 읽은 부호와 높이(mm — 817차) */
  told?: { mark: string; h: number };
  /** 옆벽의 열린 문짝이 이 자리를 메워 문인지 트인 데인지 모른다(824차 — plandim/walls.ts의 lent) */
  lent?: true;
}
/** 벽의 종류를 가르는 것 */
export interface Look {
  t: number;
  /** 두 면의 도면층. 다르면 둘 */
  layers: string[];
  /** 해치의 무늬. 없으면 빈 글 */
  pat: string;
  /** 벽에 적은 부호 */
  mark: string;
}
export interface Span {
  look: Look;
  /** 두께로 나눈 넓이: 만나는 데를 한 번만 센 가운데 줄의 길이(mm) */
  long: number;
  /** 다른 벽과 기둥을 뺀 뒤 줄을 따라 놓인 구간들 */
  runs: [number, number][];
  /** 두 면에 드러난 구간들: 다른 벽이 와 붙은 데는 빠진다 */
  faces: [[number, number][], [number, number][]];
  holes: Hole[];
  /** 다른 벽이 와 붙은 자리 */
  tees: number[];
  /** 도면 좌표의 조각들 */
  polys: Poly[];
  /** 벽을 따라가는 쪽과, 그 줄에서 두 면까지 비킨 거리(셈하는 좌표 — 834차). 자리 u는 e로 잰 것이다 */
  e: Vec2;
  lo: number;
  hi: number;
}
/** bay = 벽의 선이 없이 기둥 사이에 두 줄만 그은 데(app/wallqty.ts가 단다) */
export type Why = 'layers' | 'between' | 'lost' | 'blob' | 'curve' | 'single' | 'hatch' | 'wide' | 'steps' | 'loner' | 'apart' | 'bay';
export interface Fault {
  why: Why;
  /** 도면 좌표 */
  at: Vec2;
  /** 그 자리의 크기: 켜는 두께들, 덮지 못한 데는 넓이(m²), 한 줄은 길이(mm), 넓게 트인 데는 폭 */
  was: number[];
}
/** 방 하나의 둘레(ROOMELEV가 전개도를 그린다 — 819차). 모두 셈하는 좌표(mm)다 */
export interface RoomRead {
  /** 방이 왼쪽에 놓이게 도는 변들. hole = 그 변이 막은 문 · 창 · 트인 데, bad = 굽었거나 해치로만 그린 벽, k = 굽은 벽이면 토막의 길이에 곱할 것(820차) */
  rim: { a: Vec2; b: Vec2; hole: Hole | null; bad: boolean; k?: number }[];
  /** 벽이 끊기지 않은 자리의 창: 이 방 쪽 면에 놓인 두 끝 */
  spots: { a: Vec2; b: Vec2; hole: Hole }[];
  /** 방 안에 따로 선 벽과 기둥의 수와 그 둘레들(820차) */
  isles: number;
  inner: Vec2[][];
  /** mm² */
  area: number;
}
export interface WallRead {
  frame: Frame;
  spans: Span[];
  rooms: RoomRead[];
  faults: Fault[];
  /** 벽에 붙은 기둥의 겉(도면 좌표) */
  posts: Poly[];
  /** 벽의 도면층에 홀로 선 기둥으로 보고 세지 않은 것의 수 */
  loners: number;
  /** 다른 것과 떨어져 선 벽 덩이마다의 겉(도면 좌표). 방을 두른 벽도 하나다 */
  isles: Poly[];
  /** 벽으로 둘러싸였지만 방으로 읽지 않은 빈 데(셈하는 좌표 — 829차): 샤프트와 1 m²보다 좁은 데. 벽의 너머가 바깥인지 볼 때 쓴다 */
  voids: Vec2[][];
  /** 건물의 겉(셈하는 좌표 — 829차): 바깥의 빈 데에 닿은 둘레들 */
  hull: Vec2[][];
}
export interface WallOpts {
  /** 기둥이 있는 데를 뺀다. 거짓이면 기둥을 지나 셈 */
  cut: boolean;
  /** 벽 속에 나란한 줄이 더 있는 벽: 세지 않음 · 바깥에서 바깥까지 하나 · 줄 사이마다 하나 */
  plies: 'ask' | 'whole' | 'each';
  /** 사람이 정한 문과 창(도면 좌표) */
  own: readonly { at: Vec2; as: Exclude<HoleKind, 'unsure'> | 'wall' }[];
}

type Tag = 'wall' | 'post' | 'lid' | 'cap' | 'bad';
interface From {
  tag: Tag;
  /** 벽의 선이면 ink.strokes의 차례, 막은 선이면 개구부의 차례, 굽은 벽이면 plan.bent의 차례 */
  at: number;
}
/** 면의 갈래. 0은 아직 모르는 것 */
const [VOID, SOLID, OPEN, COLUMN, CORE] = [1, 2, 3, 4, 5];
const full = (s: number): boolean => s >= SOLID;

/** 기둥의 겉들(mm, 원점은 도면 그대로 × mm): 기둥의 선과 해치와 동그라미가 두른 가장 바깥 고리의 볼록한 껍질 */
function postsOf(ink: Ink, isPost: (x: { layer: string; names: readonly string[] }) => boolean): { rings: Poly[]; own: ReadonlySet<Stroke> } {
  const own = new Set(ink.strokes.filter(isPost));
  const to = (p: Vec2): Vec2 => ({ x: p.x * ink.mm, y: p.y * ink.mm });
  const loops = [...ink.fills.filter(isPost).map((f) => f.ring), ...ink.bends.filter((b) => b.full && isPost(b)).map((b) => b.pts)].map((r) => r.map(to));
  const segs = [...[...own].map((s) => [to(s.a), to(s.b)] as const), ...loops.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]!] as const))];
  if (!segs.length) return { rings: [], own };
  const o = segs[0]![0];
  const curves = segs.flatMap(([a, b]) => (far(a, b) > 1 ? [pieceToCurve({ k: 'line', a: sub(a, o), b: sub(b, o) })] : [])).filter((c): c is Curve => !!c);
  const g = buildGraph(curves, { mergeTol: SAME, sampleTol: 2, gapTol: 0 });
  const rings = loopsOf(g).filter((l) => l.area < 0).map((l) => hullOf(l.xs.map((x, i) => ({ x: x + o.x, y: l.ys[i]! + o.y }))));
  // 기둥 속의 것(철골 · 덧그린 겉선)은 바깥 것에 든다
  return { rings: rings.filter((r, i) => areaOf(r) > 100 * 100 && !rings.some((q, k) => k !== i && areaOf(q) > areaOf(r) && r.every((p) => inPoly(p, q, 1)))), own };
}

/** 벽보다 작아 벽 속에 묻힌 기둥을 뺀다: 벽의 두 면이 그 앞뒤로 끊기지 않고 지나가면 그 벽은 온 두께로 센다 */
function unburied(rings: readonly Poly[], walls: readonly Stroke[], mm: number): Poly[] {
  const o = rings[0]![0]!;
  const to = (p: Vec2): Vec2 => ({ x: p.x * mm - o.x, y: p.y * mm - o.y });
  // 두 방향으로 넣어 어느 쪽으로 그었든 한 줄로 잇는다
  const courses = coursesOf(walls.map((s): Rim => ((a, b) => (a.x < b.x || (a.x === b.x && a.y < b.y) ? { a, b, tag: 'wall', at: -1 } : { a: b, b: a, tag: 'wall', at: -1 }))(to(s.a), to(s.b))));
  return rings.filter((r) => !courses.some(({ e, runs }) => {
    const pts = r.map((p) => into(e, sub(p, o)));
    const [u0, u1, v0, v1] = [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y))];
    if (v1 - v0 > THICK) return false;
    let [lo, hi] = [-Infinity, Infinity];
    // 옆에서 와 붙은 벽의 입만큼은 면이 끊겨 있다
    const near = runs.filter((x) => x.u1 > u0 - THICK && x.u0 < u1 + THICK);
    for (const x of near) {
      if (x.u0 > u0 - 50 || !near.some((y) => Math.abs(y.v - x.v) <= SLIP && y.u1 > u1 + 50)) continue;
      if (x.v <= v0 + 2) lo = Math.max(lo, x.v);
      else if (x.v >= v1 - 2) hi = Math.min(hi, x.v);
    }
    return hi - lo <= THICK && hi - lo > v1 - v0 + 10;
  }));
}

/** 벽의 도면층에 그린 계단의 단과 바닥 무늬: 같은 사이로 늘어선 같은 길이의 나란한 선 다섯 넘게. 두 줄씩 짝지으면 벽처럼 보이므로 먼저 뺀다 */
function stepsOf(walls: readonly Stroke[], mm: number): { own: Set<Stroke>; at: { c: Vec2; was: number[] }[] } {
  const own = new Set<Stroke>();
  const at: { c: Vec2; was: number[] }[] = [];
  const to = (p: Vec2): Vec2 => ({ x: p.x * mm, y: p.y * mm });
  const groups: { e: Vec2; list: { v: number; u0: number; u1: number; s: Stroke }[] }[] = [];
  for (const s of walls) {
    const [a, b] = [to(s.a), to(s.b)];
    const l = far(a, b);
    if (l < 500 || l > 5000) continue;
    const d = unit(sub(b, a));
    let g = groups.find((x) => Math.abs(cross(x.e, d)) < 0.002);
    if (!g) groups.push((g = { e: d, list: [] }));
    const [p, q] = [into(g.e, a), into(g.e, b)];
    g.list.push({ v: (p.y + q.y) / 2, u0: Math.min(p.x, q.x), u1: Math.max(p.x, q.x), s });
  }
  for (const { e, list } of groups) {
    list.sort((p, q) => p.u0 - q.u0 || p.v - q.v);
    // 두 끝이 같은 것끼리 줄의 차례로
    const rows: (typeof list)[] = [];
    for (const x of list) ((row) => (row ? void row.push(x) : void rows.push([x])))(rows.slice(-40).find((r) => Math.abs(r[0]!.u0 - x.u0) < 20 && Math.abs(r[0]!.u1 - x.u1) < 20));
    for (const row of rows) {
      row.sort((p, q) => p.v - q.v);
      const one = row.filter((x, i) => !i || x.v - row[i - 1]!.v > SAME);
      for (let i = 0; i + 4 < one.length; ) {
        const gap = one[i + 1]!.v - one[i]!.v;
        let j = i + 1;
        while (j + 1 < one.length && Math.abs(one[j + 1]!.v - one[j]!.v - gap) <= SAME) j++;
        if (j - i < 4 || gap < THIN || gap > 450) {
          i = j;
          continue;
        }
        const [v0, v1] = [one[i]!.v, one[j]!.v];
        for (const x of row) if (x.v >= v0 - SAME && x.v <= v1 + SAME) own.add(x.s);
        at.push({ c: out(e, (one[i]!.u0 + one[i]!.u1) / 2, (v0 + v1) / 2), was: [j - i + 1, gap] });
        i = j;
      }
    }
  }
  return { own, at };
}

/** 긴 변이 짧은 변의 1.5배까지면 기둥으로 본다(mm). 600 × 400처럼 꼭 1.5배인 것이 돌리거나 m로 그린 도면의 반올림에 벽이 되지 않게 1 mm를 둔다(826차) */
export const stocky = (w: number, l: number): boolean => l <= 1.5 * w + 1;

/** 벽의 도면층에 홀로 선, 어느 선도 닿지 않은 짧은 네모: 기둥이다. 문짝의 곁에 있으면 그 사이가 문처럼 보이므로 먼저 뺀다. 기둥에 붙었거나 문과 창의 줄이 옆면에서 시작하거나 두 면이 앞뒤의 벽과 한 줄이면 개구부 옆의 짧은 벽이다 */
function lonersOf(ink: Ink, mine: (s: Stroke) => boolean, posts: readonly Poly[]): { own: Set<Stroke>; at: { c: Vec2; was: number[]; quad: Poly }[] } {
  const to = (p: Vec2): Vec2 => ({ x: p.x * ink.mm, y: p.y * ink.mm });
  const list = ink.strokes.filter(mine).map((s) => ({ s, a: to(s.a), b: to(s.b) }));
  const tree = boxTree(list.length, (i) => boundsOf([list[i]!.a, list[i]!.b]));
  // 이름이 문도 창도 아닌 블록(등 · 가구)의 선은 기둥에 걸쳐 놓여도 벽의 개구부가 아니다(832차)
  const others = ink.strokes.filter((s) => !mine(s) && (!s.names.length || !!said(s))).map((s) => ({ a: to(s.a), b: to(s.b) }));
  const rest = boxTree(others.length, (i) => boundsOf([others[i]!.a, others[i]!.b]));
  const own = new Set<Stroke>();
  /** 문이 도는 호의 두 끝과, 경첩에서 거기로 가는 방향 */
  const strikes = ink.bends.flatMap((b) => ((r) => (!b.full && !b.axes && r > 300 && r < 2000 && far(b.a, b.b) < 1.55 * b.r ? [b.a, b.b].map((p) => ({ p: to(p), e: unit(sub(p, b.c)) })) : []))(b.r * ink.mm));
  const at: { c: Vec2; was: number[]; quad: Poly }[] = [];
  for (const { pts } of boxesOf(list.map(({ a, b }) => ({ a, b, layer: '', on: null })), 1500)) {
    const [w, l] = [far(pts[0]!, pts[1]!), far(pts[1]!, pts[2]!)].sort((a, b) => a - b) as [number, number];
    if (w < 200 || !stocky(w, l)) continue;
    const quad = areaOf(pts) < 0 ? [...pts].reverse() : [...pts];
    const near = hits(tree, ...spread(boundsOf(grown(quad, 2 * SLIP)))).map((i) => list[i]!).filter((x) => ((c) => c.length > 1)(meetLine(x.a, x.b, grown(quad, SLIP))));
    if (!near.every((x) => [x.a, x.b].every((p) => inPoly(p, quad, SLIP)))) continue;
    if (posts.some((p) => areaOf(meetOf(grown(quad, 2 * SLIP), p)) > 1)) continue;
    const inner = grown(quad, -SLIP);
    const side = unit(sub(quad[1]!, quad[0]!));
    // 닫힌 문짝의 끝이 꼭 이 네모의 귀에 닿는 문이 있으면 그 문의 옆벽이다(830차)
    if (strikes.some(({ p, e }) => quad.some((q) => far(q, p) <= SLIP) && Math.min(Math.abs(cross(e, side)), Math.abs(dot(e, side))) < 0.02)) continue;
    if (hits(rest, ...spread(boundsOf(grown(quad, SLIP)))).some((i) => ((o) => [o.a, o.b].some((p) => inPoly(p, quad, SLIP)) && !meetLine(o.a, o.b, inner).length && Math.min(...[side, { x: -side.y, y: side.x }].map((e) => Math.abs(cross(e, unit(sub(o.b, o.a)))))) < 0.02)(others[i]!))) continue;
    // 두께가 같은 벽이 앞뒤 1.3 m 안에서 한 줄로 끝났으면 트인 데와 트인 데 사이의 벽이다(831차): 빼면 두 방이 하나로 이어진다
    const c = centre(quad);
    if ([side, { x: -side.y, y: side.x }].some((e) => {
      const pts = quad.map((p) => into(e, sub(p, c)));
      const [u0, u1, v0, v1] = [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y))];
      // 네모의 짧은 변에서 잰 방향이라 멀수록 조금 더 비켜도 한 줄이다
      const off = (side: 1 | -1, u: number): boolean => ((d) => d > SLIP && d <= NEAR + SLIP)(side * u - (side > 0 ? u1 : -u0));
      const meets = (v: number, side: 1 | -1) => ({ a, b }: { a: Vec2; b: Vec2 }): boolean => ((n, o) => off(side, n.x) && Math.abs(n.y - v) <= SLIP + 0.004 * Math.abs(n.x) && side * (o.x - n.x) > THIN && Math.abs(o.y - n.y) < 0.02 * Math.abs(o.x - n.x))(...((side * a.x < side * b.x ? [a, b] : [b, a]) as [Vec2, Vec2]));
      const faces = (side: 1 | -1) => ({ a, b }: { a: Vec2; b: Vec2 }): boolean => off(side, (a.x + b.x) / 2) && Math.abs(a.x - b.x) < 0.02 * Math.abs(a.y - b.y) && Math.min(a.y, b.y) <= v0 + SLIP && Math.max(a.y, b.y) >= v1 - SLIP;
      const ahead = (side: 1 | -1): { a: Vec2; b: Vec2 }[] => hits(tree, ...spread(boundsOf([v0, v1].flatMap((v) => [side > 0 ? u1 : u0, side > 0 ? u1 + NEAR : u0 - NEAR].flatMap((u) => ((p) => [{ x: p.x - 10, y: p.y - 10 }, { x: p.x + 10, y: p.y + 10 }])(add(c, out(e, u, v)))))))).map((i) => ({ a: into(e, sub(list[i]!.a, c)), b: into(e, sub(list[i]!.b, c)) }));
      const both = ([1, -1] as const).map((side) => ((l) => ({ line: [v0, v1].every((v) => l.some(meets(v, side))), face: l.some(faces(side)) }))(ahead(side)));
      // 한쪽은 한 줄에 놓인 벽이고, 다른 쪽은 그런 벽이거나 가로질러 선 벽의 면이다(트인 데가 구석에 붙음)
      return both.some((x) => x.line) && both.every((x) => x.line || x.face);
    })) continue;
    for (const x of near) own.add(x.s);
    at.push({ c: centre(quad), was: [w, l], quad });
  }
  return { own, at };
}

/** 홀로 선 것들의 겉(도면 좌표). posts = 기둥의 도면층이나 블록의 것, lone = 벽의 도면층에 홀로 선 네모와 동그라미, walls = 벽의 도면층에 홀로 선 길쭉한 네모(짧은 변 50 ~ 1,000 mm. 벽을 읽는 셈은 방과 비스듬히 선 짧은 것을 읽지 못한다), other = 그 밖의 도면층에 블록이 아니라 선으로 그린 같은 꼴 */
export interface Standing {
  posts: Poly[];
  lone: Poly[];
  walls: Poly[];
  other: Poly[];
  /** 벽과 기둥의 도면층의 동그라미들. 도면의 꺾은선은 스무 변쯤이라 넓이가 모자란다 */
  rounds: Poly[];
}
/**
 * 방 안에 홀로 선 기둥들(조도 계산 — 823차). 벽을 읽는 셈(readWalls)은 벽의 도면층에 홀로 선 네모를 먼저 빼고 읽어 방의 안쪽 고리에 남지 않는다: 같은 법으로 찾아 따로 낸다
 *  - 동그라미는 지름 200 ~ 1,500 mm이고 벽의 선이 닿지 않은 것
 *  - other는 기둥인지 가구인지 도면이 말하지 않는 것이다. 벽에 붙은 것과 글을 두른 것은 뺀다
 */
export function standIn(ink: Ink, isWall: (layer: string) => boolean, isPost: (x: { layer: string; names: readonly string[] }) => boolean): Standing {
  const back = (l: Poly): Poly => l.map((p) => ({ x: p.x / ink.mm, y: p.y / ink.mm }));
  const to = (p: Vec2): Vec2 => ({ x: p.x * ink.mm, y: p.y * ink.mm });
  const { rings: found, own } = postsOf(ink, isPost);
  const strokes = ink.strokes.filter((s) => !own.has(s) && isWall(s.layer));
  const posts = found.length ? unburied(found, strokes, ink.mm) : found;
  const lines = strokes.map((s) => ({ a: to(s.a), b: to(s.b) }));
  const tree = boxTree(lines.length, (i) => boundsOf([lines[i]!.a, lines[i]!.b]));
  /** 벽의 선이 겉에 닿는지. 온전히 속에 든 선(기둥 속의 엇갈린 줄)은 아니다 */
  const touched = (p: Poly): boolean => hits(tree, ...spread(boundsOf(grown(p, SLIP)))).some((i) => ((x) => meetLine(x.a, x.b, grown(p, SLIP)).length > 1 && ![x.a, x.b].every((q) => inPoly(q, p, SLIP)))(lines[i]!));
  const round = (mine: (x: { layer: string; names: readonly string[] }) => boolean): Poly[] => ink.bends.flatMap((b) => (b.full && mine(b) && b.r * 2 * ink.mm >= 200 && b.r * 2 * ink.mm <= 1500 ? [b.axes ? hullOf(b.pts.map(to)) : evenRound(to(b.c), b.r * ink.mm)] : [])).filter((p) => !touched(p));
  const lone = [...lonersOf(ink, (s) => !own.has(s) && isWall(s.layer), posts).at.map((x) => x.quad), ...round((b) => isWall(b.layer) && !isPost(b))];
  // boxesOf는 150 mm가 넘는 변만 본다: 세 배로 늘려 준다
  const big = (p: Vec2): Vec2 => ({ x: 3 * p.x, y: 3 * p.y });
  const walls = boxesOf(lines.map(({ a, b }) => ({ a: big(a), b: big(b), layer: '', on: null })), 30000).map(({ pts }) => pts.map((p) => ({ x: p.x / 3, y: p.y / 3 }))).filter((p) => Math.min(far(p[0]!, p[1]!), far(p[1]!, p[2]!)) <= 1000 && !lone.some((x) => inPoly(centre(p), x)) && !touched(areaOf(p) < 0 ? p.reverse() : p));
  const rest = (x: { layer: string; names: readonly string[] }): boolean => !isWall(x.layer) && !isPost(x) && !x.names.length;
  const other = [...lonersOf(ink, (s) => rest(s), [...posts, ...lone]).at.map((x) => x.quad), ...round(rest)].filter((p) => !hits(tree, ...spread(boundsOf(grown(p, SLIP)))).some((i) => meetLine(lines[i]!.a, lines[i]!.b, grown(p, SLIP)).length > 1) && !ink.labels.some((l) => inPoly(to(l.c), p)));
  return { posts: posts.map(back), lone: lone.map(back), walls: walls.map(back), other: other.map(back), rounds: ink.bends.flatMap((b) => (b.full && !b.axes && (isWall(b.layer) || isPost(b)) ? [back(evenRound(to(b.c), b.r * ink.mm))] : [])) };
}

/** 가장 긴 변을 가로로 눕힌 것 */
function laid(edges: readonly { a: Vec2; b: Vec2 }[]): { a: Vec2; b: Vec2 }[] {
  const long = edges.reduce((m, e) => (far(e.a, e.b) > far(m.a, m.b) ? e : m), edges[0]!);
  const e = unit(sub(long.b, long.a));
  const to = (p: Vec2): Vec2 => ({ x: dot(p, e), y: cross(e, p) });
  return edges.map((x) => ({ a: to(x.a), b: to(x.b) }));
}

/** 벽 속의 가장자리 한 토막. side = 벽 속이 줄의 왼쪽(+v)이면 1 */
interface Rim {
  a: Vec2;
  b: Vec2;
  tag: Tag;
  at: number;
}
interface Run {
  v: number;
  side: 1 | -1;
  u0: number;
  u1: number;
  own: { u0: number; u1: number; tag: Tag; at: number }[];
}
interface Band {
  e: Vec2;
  lo: number;
  hi: number;
  u0: number;
  u1: number;
  /** 귀에서 늘인 네 끝: 두 줄마다 왼쪽과 오른쪽 */
  ends: { lo0: number; hi0: number; lo1: number; hi1: number };
  quad: Poly;
  runs: [Run[], Run[]];
  /** 두 줄이 모두 있는 데의 길이 */
  sure: number;
}
const into = (e: Vec2, p: Vec2): Vec2 => ({ x: dot(p, e), y: cross(e, p) });
const out = (e: Vec2, u: number, v: number): Vec2 => ({ x: u * e.x - v * e.y, y: u * e.y + v * e.x });
const quadOf = (e: Vec2, lo: number, hi: number, lo0: number, hi0: number, lo1: number, hi1: number): Poly => [out(e, lo0, lo), out(e, lo1, lo), out(e, hi1, hi), out(e, hi0, hi)];

export function readWalls(ink0: Ink, isWall: (layer: string) => boolean, isPost: (x: { layer: string; names: readonly string[] }) => boolean, axisAt: ReadonlySet<Stroke>, mixed: boolean, opt: WallOpts): WallRead | null {
  // --- 기둥을 벽의 선과 함께 -----------------------------------------------------------
  const { rings: found, own } = postsOf(ink0, isPost);
  const back = (p: Vec2): Vec2 => ({ x: p.x / ink0.mm, y: p.y / ink0.mm });
  const rings = found.length ? unburied(found, ink0.strokes.filter((s) => !own.has(s) && isWall(s.layer)), ink0.mm) : found;
  const lone = lonersOf(ink0, (s) => !own.has(s) && isWall(s.layer), rings);
  const steps = stepsOf(ink0.strokes.filter((s) => !own.has(s) && !lone.own.has(s) && isWall(s.layer)), ink0.mm);
  const strokes: Stroke[] = [...ink0.strokes.filter((s) => !own.has(s) && !lone.own.has(s) && !steps.own.has(s)), ...rings.flatMap((r) => r.map((p, i): Stroke => ({ a: back(p), b: back(r[(i + 1) % r.length]!), layer: POST, names: [], dashed: false, on: null })))];
  const first = strokes.length - rings.reduce((n, r) => n + r.length, 0);
  const ink: Ink = { ...ink0, strokes, bends: ink0.bends.filter((b) => !(b.full && isPost(b))), fills: ink0.fills.filter((f) => !isPost(f)) };
  const got = readPlan(ink, (l) => l === POST || isWall(l), axisAt, mixed);
  if (!got) return null;
  const { frame } = got;
  const posts = rings.map((r) => r.map((p) => toPlan(frame, back(p))));
  const plan = { ...got, gaps: trueGaps(got.gaps, posts, got.walls.filter((w) => w.at < first), got.ends) };
  /** 개구부의 차례마다 놓은 자리. null = 사람이 벽이라고 했다 */
  const byGap = new Map<number, Hole | null>();

  // --- 선이 나눈 면 ---------------------------------------------------------------------
  const curves: Curve[] = [];
  const of: From[] = [];
  const line = (a: Vec2, b: Vec2, tag: Tag, at: number): void => {
    const x = far(a, b) > 1 ? pieceToCurve({ k: 'line', a, b }) : null;
    if (x) (curves.push(x), of.push({ tag, at }));
  };
  // 겹친 선은 먼저 넣은 것이 남는다: 벽의 선, 기둥, 막은 선의 차례
  for (const w of plan.walls) if (w.at < first) line(w.a, w.b, 'wall', w.at);
  for (const w of plan.walls) if (w.at >= first) line(w.a, w.b, 'post', w.at);
  const shut = plan.gaps.map((g) => !g.wide && isFlush(g));
  plan.gaps.forEach((g, i) => {
    if (g.wide) return;
    line(g.p[0], g.q[0], 'lid', i);
    line(g.p[1], g.q[1], 'lid', i);
    line(g.p[0], g.p[1], 'cap', i);
    line(g.q[0], g.q[1], 'cap', i);
  });
  // 둥근 기둥의 마주 본 두 현을 벽 끝으로 보아 기둥 속에 그은 줄은 뺀다(829차): 서로 가로지른 가운데에 남은 부스러기를 자리에 따라 방 안의 기둥 하나로 더 세었다
  for (const [a, b] of plan.ends) if (!posts.some((p) => inPoly(mid(a, b), p, -SLIP))) line(a, b, 'cap', -1);
  plan.bent.forEach(({ a, b }, i) => line(a, b, 'bad', i));
  const g = buildGraph(curves, { mergeTol: SAME, sampleTol: 2, gapTol: 0 });
  const { faces, face } = facesOf(g);
  const state = colour(g, of, faces, face, plan, posts, ink);

  // --- 벽 속의 가장자리 --------------------------------------------------------------------
  const faults: Fault[] = [];
  const spot = (p: Vec2): Vec2 => toDrawing(frame, p);
  const rims: Rim[] = [];
  const inner: Rim[] = [];
  const single: Rim[] = [];
  /** 벽 속과 기둥이 만나는 선: 띠를 늘일 때 여기서 멈춘다 */
  const stops: Rim[] = [];
  g.pieces.forEach((p, i) => {
    if (!p.alive) return;
    const [l, r] = [state[face[2 * i]!]!, state[face[2 * i + 1]!]!];
    const { tag, at } = of[p.curve]!;
    const [a, b] = [onLine(g, p, p.va), onLine(g, p, p.vb)];
    if (full(l) !== full(r)) rims.push(full(l) ? { a, b, tag, at } : { a: b, b: a, tag, at });
    else if (full(l) && tag === 'wall') inner.push({ a, b, tag, at });
    // 마감의 얇은 켜를 두른 선은 따로 말하지 않는다
    else if (tag === 'wall' && ![face[2 * i]!, face[2 * i + 1]!].some((f) => faces[f]!.wide < THIN - 2)) single.push({ a, b, tag, at });
    if (full(l) && full(r) && (l === COLUMN) !== (r === COLUMN)) stops.push({ a, b, tag, at });
  });
  // 매달려 지워진 선도 한 줄이다
  g.pieces.forEach((p) => {
    if (!p.alive && of[p.curve]!.tag === 'wall' && p.len >= 300) single.push({ a: onLine(g, p, p.va), b: onLine(g, p, p.vb), tag: 'wall', at: of[p.curve]!.at });
  });
  const boxOf = ({ a, b }: { a: Vec2; b: Vec2 }): { minX: number; minY: number; maxX: number; maxY: number } => ({ minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) });
  const all = [...rims, ...stops];
  const tree = boxTree(all.length, (i) => boxOf(all[i]!));

  // --- 띠 ---------------------------------------------------------------------------------
  /** 띠의 열린 속을 지나는 가장자리들이 차지한 구간. 나란한 것은 짝이 되는 줄이라 보지 않는다 */
  const across = (e: Vec2, u0: number, u1: number, lo: number, hi: number, stop: boolean): [number, number][] => {
    const box = quadOf(e, lo, hi, u0, u0, u1, u1);
    const [xs, ys] = [box.map((p) => p.x), box.map((p) => p.y)];
    return hits(tree, Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1).flatMap((i): [number, number][] => {
      if (i >= rims.length && !stop) return [];
      const c = clipped(into(e, all[i]!.a), into(e, all[i]!.b), lo + 2, hi - 2);
      return c && c[1] >= u0 - 1 && c[0] <= u1 + 1 ? [c] : [];
    });
  };
  const bands: Band[] = [];
  for (const { e, runs } of coursesOf(rims.filter((r) => r.tag === 'wall' || r.tag === 'lid'))) {
    const [los, his] = [runs.filter((r) => r.side > 0), runs.filter((r) => r.side < 0).sort((a, b) => a.v - b.v)];
    const pieces: { lo: Run; hi: Run; u0: number; u1: number }[] = [];
    for (const lo of los) {
      let free: [number, number][] = [[lo.u0, lo.u1]];
      for (let i = upTo(his, lo.v); i < his.length && his[i]!.v - lo.v <= THICK + 0.5 && free.length; i++) {
        const hi = his[i]!;
        const next: [number, number][] = [];
        for (const [a, b] of free) {
          const [x, y] = [Math.max(a, hi.u0), Math.min(b, hi.u1)];
          if (y - x < 1) {
            next.push([a, b]);
            continue;
          }
          if (x - a > 1) next.push([a, x]);
          if (b - y > 1) next.push([y, b]);
          if (hi.v - lo.v < THIN - 0.5) continue;
          for (const [p, q] of without([[x, y]], across(e, x, y, lo.v, hi.v, false))) if (q - p >= 10) pieces.push({ lo, hi, u0: p, u1: q });
        }
        free = next;
      }
    }
    // 두 줄의 자리가 같은 토막을 건너 잇는다
    pieces.sort((p, q) => p.u0 - q.u0);
    const made: Band[] = [];
    for (const p of pieces) {
      const had = made.find((b) => Math.abs(b.lo - p.lo.v) <= SLIP && Math.abs(b.hi - p.hi.v) <= SLIP && p.u0 - b.u1 > -1 && p.u0 - b.u1 <= BRIDGE && !across(e, b.u1, p.u0, Math.max(b.lo, p.lo.v), Math.min(b.hi, p.hi.v), false).length);
      if (had) {
        had.u1 = p.u1;
        had.runs[0].push(p.lo);
        had.runs[1].push(p.hi);
        // 긴 토막의 자리를 따른다
        if (p.u1 - p.u0 > had.sure) [had.lo, had.hi] = [p.lo.v, p.hi.v];
        had.sure += p.u1 - p.u0;
      } else made.push({ e, lo: p.lo.v, hi: p.hi.v, u0: p.u0, u1: p.u1, ends: { lo0: 0, hi0: 0, lo1: 0, hi1: 0 }, quad: [], runs: [[p.lo], [p.hi]], sure: p.u1 - p.u0 });
    }
    bands.push(...made);
  }
  for (const b of bands) b.quad = quadOf(b.e, b.lo, b.hi, b.u0, b.u0, b.u1, b.u1);
  const thick = (b: Band): number => b.hi - b.lo;
  const longOf = (b: Band): number => b.u1 - b.u0;
  /** 귀에서 늘인 것까지의 길이 */
  const reachOf = (b: Band): number => (b.ends.lo1 + b.ends.hi1 - b.ends.lo0 - b.ends.hi0) / 2;

  // --- 가로로 본 띠와 기둥 ----------------------------------------------------------------------
  // 짧은 벽 토막은 가로로도 두 줄이다. 두께보다 짧은 띠가 다른 띠들에 다 덮이면 그 벽을 가로로 본 것이다
  const live = new Set(bands);
  const quads = (): { list: Band[]; tree: BoxTree } => ((list) => ({ list, tree: boxTree(list.length, (i) => boundsOf(list[i]!.quad)) }))([...live]);
  let table = quads();
  const mates = (p: Poly): Band[] => ((b) => hits(table.tree, b.minX, b.minY, b.maxX, b.maxY).map((i) => table.list[i]!))(boundsOf(p));
  for (const b of [...bands].sort((p, q) => thick(q) / longOf(q) - thick(p) / longOf(p))) {
    if (longOf(b) >= 0.999 * thick(b)) break;
    const rest = mates(b.quad).filter((o) => o !== b && live.has(o)).reduce<Poly[]>((l, o) => cutAway(l, o.quad), [b.quad]);
    if (rest.reduce((n, p) => n + areaOf(p), 0) < 0.02 * areaOf(b.quad)) live.delete(b);
  }
  // 홀로 선 짧은 네모와, 둘레의 벽보다 두껍고 짧은 덩어리는 기둥이다
  let loners = lone.at.length;
  for (const x of lone.at) faults.push({ why: 'loner', at: back(x.c), was: x.was });
  for (const x of steps.at) faults.push({ why: 'steps', at: back(x.c), was: x.was });
  const lumps: Poly[] = [];
  const squat = (b: Band): boolean => stocky(thick(b), longOf(b)) && !b.runs.flat().some((r) => r.own.some((x) => x.tag === 'lid'));
  table = quads();
  for (const b of [...live]) {
    if (!live.has(b) || !squat(b)) continue;
    const near = mates(grown(b.quad, 5)).filter((o) => o !== b && live.has(o));
    const turned = near.filter((o) => squat(o) && Math.abs(cross(o.e, b.e)) > 0.7 && areaOf(meetOf(o.quad, b.quad)) > 0.98 * Math.max(areaOf(o.quad), areaOf(b.quad)));
    const others = near.filter((o) => !turned.includes(o));
    const alone = !others.length && !posts.some((p) => areaOf(meetOf(grown(b.quad, 5), p)) > 1);
    if (!alone && !(thick(b) >= 250 && others.length && others.every((o) => thick(b) >= 1.3 * thick(o) && longOf(o) > thick(o)))) continue;
    for (const o of [b, ...turned]) live.delete(o);
    if (alone) {
      loners++;
      faults.push({ why: 'loner', at: spot(centre(b.quad)), was: [longOf(b), thick(b)] });
    }
    lumps.push(b.quad);
  }
  const walls = [...live];
  // 다른 벽에도 개구부에도 닿지 않은 짧은 네모는 세되, 벽의 도면층에 그린 가구일 수 있다고 말한다
  for (const b of walls) if (longOf(b) <= ISLE && thick(b) >= DEEP && walls.length > 1 && !plan.gaps.some((x) => [...x.p, ...x.q].some((p) => inPoly(p, grown(b.quad, SLIP)))) && !b.runs.flat().some((r) => r.own.some((x) => x.tag === 'lid')) && !mates(grown(b.quad, SLIP)).some((o) => o !== b && live.has(o)) && !posts.some((p) => areaOf(meetOf(grown(b.quad, SLIP), p)) > 1)) faults.push({ why: 'apart', at: spot(centre(b.quad)), was: [longOf(b), thick(b)] });
  const blocks = lumps.flatMap((p) => p.map((a, i): Rim => ({ a, b: p[(i + 1) % p.length]!, tag: 'post', at: -1 })));
  all.push(...blocks);
  const bars = boxTree(all.length, (i) => boxOf(all[i]!));

  // --- 귀에서 늘인다 -------------------------------------------------------------------------
  for (const b of walls) {
    /** 줄 v를 따라 u에서 dir로 나아가 처음 만나는 가장자리까지 */
    const ray = (u: number, v: number, dir: 1 | -1): number => {
      const [p, q] = [out(b.e, u - dir * 2, v), out(b.e, u + dir * (REACH + 1), v)];
      let best = Infinity;
      for (const i of hits(bars, Math.min(p.x, q.x) - 1, Math.min(p.y, q.y) - 1, Math.max(p.x, q.x) + 1, Math.max(p.y, q.y) + 1)) {
        const [s, t] = [into(b.e, all[i]!.a), into(b.e, all[i]!.b)];
        // 거의 나란한 줄은 벽의 끝이 아니다(834차): 개구부를 덮은 줄의 끝이 4 mm 떨어진 점에 붙어 기울면 v를 비스듬히 지나, 창 1,000에서 벽이 963만에 끝난다고 했다
        if (Math.abs(s.y - t.y) < 0.02 * Math.abs(s.x - t.x) + 1e-6 || Math.min(s.y, t.y) > v || Math.max(s.y, t.y) < v) continue;
        const d = (s.x + ((v - s.y) / (t.y - s.y)) * (t.x - s.x) - u) * dir;
        if (d > -1.5 && d < best) best = d;
      }
      return best <= REACH ? Math.max(0, best) : Infinity;
    };
    // 끝점이 합쳐지며 3 mm까지 옮겨진 가장자리도 걸리게
    const [l, h] = [b.lo + INSET, b.hi - INSET];
    const reach = (u: number, dir: 1 | -1): [number, number] => {
      const [x, y] = [ray(u, l, dir), ray(u, h, dir)];
      if (x === Infinity && y === Infinity) return [u, u];
      // 한 줄만 끝나면 그 줄까지. 다른 줄은 나란히 이어진 두꺼운 벽 속이다
      const [p, q] = [x === Infinity ? y : x, y === Infinity ? x : y];
      // 줄에서 조금 안에서 잰 것을 줄까지 편다
      const k = (INSET * (q - p)) / (h - l);
      return [u + dir * (p - k), u + dir * (q + k)];
    };
    const [[lo0, hi0], [lo1, hi1]] = [reach(b.u0, -1), reach(b.u1, 1)];
    b.ends = { lo0, hi0, lo1, hi1 };
    b.quad = quadOf(b.e, b.lo, b.hi, lo0, hi0, lo1, hi1);
  }

  // --- 겹친 데의 임자 ---------------------------------------------------------------------------
  live.clear();
  for (const b of walls) live.add(b);
  table = quads();
  const over = new Map<Band, Band[]>();
  const nth = new Map(walls.map((b, i) => [b, i]));
  const tees = new Map<Band, number[]>();
  for (const [i, b] of walls.entries())
    for (const o of mates(b.quad)) {
      const k = nth.get(o)!;
      const m = k > i ? meetOf(b.quad, o.quad) : [];
      if (m.length < 3 || areaOf(m) < 100) continue;
      const flat = Math.abs(cross(b.e, o.e)) < 0.02;
      const passes = (x: Band): boolean => ((us) => Math.min(x.ends.lo0, x.ends.hi0) < Math.min(...us) - 10 && Math.max(x.ends.lo1, x.ends.hi1) > Math.max(...us) + 10)(m.map((p) => into(x.e, p).x));
      const [pb, po] = [!flat && passes(b), !flat && passes(o)];
      const wins = pb !== po ? pb : Math.abs(thick(b) - thick(o)) > 1 ? thick(b) > thick(o) : reachOf(b) >= reachOf(o);
      const [top, low] = wins ? [b, o] : [o, b];
      over.set(low, [...(over.get(low) ?? []), top]);
      if (!flat && passes(top)) tees.set(top, [...(tees.get(top) ?? []), ...(passes(low) ? [0, 0] : [0]).map(() => into(top.e, centre(m)).x)]);
    }

  // --- 종류마다의 토막으로 ------------------------------------------------------------------------
  const fills = ink.fills.map((f) => ({ ring: f.ring.map((p) => toPlan(frame, p)), pat: (f.pat ?? '').toUpperCase() })).filter((f) => !faces.some((x, i) => i && state[i] === VOID && x.wide > 400 && ringHas(f.ring, x.at)));
  const inks = fills.map((f) => boundsOf(f.ring));
  const fillTree = boxTree(fills.length, (i) => inks[i]!);
  const blocked = [...posts, ...lumps];
  const labels = ink.labels.flatMap((l) => ((m) => (m ? [{ mark: m, at: (l.tips?.length ? l.tips : [l.c]).map((p) => toPlan(frame, p)) }] : []))(wallMark(l.text)));
  const inRange = (l: [number, number][], u: number): boolean => l.some(([a, b]) => u > a && u < b);
  const spans: Span[] = [];
  const net: Poly[] = [];
  const holes = new Map<Band, Hole[]>();
  const placed = new Set<number>();
  plan.gaps.forEach((gap, i) => {
    const c = mid(mid(gap.p[0], gap.q[0]), mid(gap.p[1], gap.q[1]));
    // 넓게 트인 데로 보았어도 그 사이에 벽이 있으면(기둥에서 다른 기둥까지 잰 것) 트인 데가 아니다
    if (gap.wide) return void (walls.some((x) => inPoly(c, x.quad)) || faults.push({ why: 'wide', at: spot(c), was: [gap.w] }));
    const dir = unit(sub(gap.q[0], gap.p[0]));
    const b = shut[i] ? walls.filter((x) => Math.abs(cross(x.e, dir)) < 0.01 && inPoly(c, x.quad)).sort((p, q) => Math.abs(thick(p) - far(gap.p[0], gap.p[1])) - Math.abs(thick(q) - far(gap.p[0], gap.p[1])))[0] : undefined;
    if (!b || Math.abs(thick(b) - far(gap.p[0], gap.p[1])) > 2 * SLIP) return void faults.push({ why: 'between', at: spot(c), was: [gap.w] });
    const us = [...gap.p, ...gap.q].map((p) => into(b.e, p).x);
    placed.add(i);
    byGap.set(i, lentTo(gap, addHole(b, Math.min(...us), Math.max(...us), gap.vague ? 'unsure' : gap.kind, c)));
  });
  // 벽이 끊기지 않은 자리에 놓인 창: 폭은 알지만 문인지 창인지는 사람이 정한다
  const loose = new Map<Band, [number, number][]>();
  const free = (b: Band, u: number): boolean => !(holes.get(b) ?? []).some((h) => u > h.u0 - 60 && u < h.u1 + 60);
  for (const x of strokes) {
    if (!said(x) || far(x.a, x.b) * frame.mm < 300) continue;
    const [p, q] = [toPlan(frame, x.a), toPlan(frame, x.b)];
    const m = mid(p, q);
    // 벽의 면에 붙은 줄은 옆벽에 붙여 연 문짝일 수도 있다: 벽 속을 지나는 줄만 본다
    const b = mates([m, m, m]).find((w) => Math.abs(cross(w.e, unit(sub(q, p)))) < 0.01 && [m, p, q].every((z) => inPoly(z, w.quad, SLIP)) && ((v) => v > w.lo + 8 && v < w.hi - 8)(into(w.e, m).y));
    if (b && free(b, into(b.e, m).x)) loose.set(b, [...(loose.get(b) ?? []), ((c, d): [number, number] => [Math.min(c, d), Math.max(c, d)])(into(b.e, p).x, into(b.e, q).x)]);
  }
  /** 벽이 끊기지 않은 자리에 놓은 것 */
  const whole: { b: Band; hole: Hole }[] = [];
  const onWall = (b: Band, u0: number, u1: number, c: Vec2): void => ((hole) => void (hole && whole.push({ b, hole })))(addHole(b, u0, u1, 'unsure', c));
  for (const [b, l] of loose) for (const [u0, u1] of merged(l)) onWall(b, u0, u1, out(b.e, (u0 + u1) / 2, (b.lo + b.hi) / 2));
  // 벽의 도면층에 함께 그린 창
  for (const d of plan.doubts) {
    if (d.why !== 'window' || !d.w) continue;
    const b = walls.find((x) => inPoly(d.at, x.quad));
    const u = b && into(b.e, d.at).x;
    if (b && free(b, u!)) onWall(b, u! - d.w / 2, u! + d.w / 2, d.at);
  }
  // 벽 곁에 문이 도는 호가 있는데 자리를 찾지 못했으면 말한다
  for (const c of plan.hinges) {
    if (walls.some((x) => (holes.get(x) ?? []).some((h) => ((p) => p.x > h.u0 - 150 && p.x < h.u1 + 150 && p.y > x.lo - 150 && p.y < x.hi + 150)(into(x.e, c)))) || faults.some((f) => (f.why === 'between' || f.why === 'wide') && far(toPlan(frame, f.at), c) < f.was[0]!)) continue;
    if ([...walls.map((x) => x.quad), ...blocked].some((p) => inPoly(c, p, 150))) faults.push({ why: 'lost', at: spot(c), was: [] });
  }
  function holeAt(u0: number, u1: number, drawn: HoleKind, c: Vec2, ends: [Vec2, Vec2]): Hole | null {
    const at = spot(c);
    const said = opt.own.find((o) => far(o.at, at) * frame.mm <= 20)?.as;
    return said === 'wall' ? null : { u0, u1, kind: said ?? drawn, drawn, at, ends };
  }
  function addHole(b: Band, u0: number, u1: number, drawn: HoleKind, c: Vec2): Hole | null {
    const v = (b.lo + b.hi) / 2;
    const hole = holeAt(u0, u1, drawn, c, [spot(out(b.e, u0, v)), spot(out(b.e, u1, v))]);
    if (hole) holes.set(b, [...(holes.get(b) ?? []), hole]);
    return hole;
  }

  // --- 방마다의 둘레 ----------------------------------------------------------------------------
  /** 어느 벽에도 넣지 못한 자리(두께가 다른 벽 사이의 문)도 이 방에서는 개구부다 */
  const holeOf = (i: number): Hole | null => {
    const x = plan.gaps[i]!;
    if (!byGap.has(i)) byGap.set(i, lentTo(x, holeAt(0, x.w, x.vague ? 'unsure' : x.kind, mid(mid(x.p[0], x.q[0]), mid(x.p[1], x.q[1])), [spot(mid(x.p[0], x.p[1])), spot(mid(x.q[0], x.q[1]))])));
    return byGap.get(i)!;
  };
  /** 굽은 벽의 개구부(820차): 유리가 있으면 창, 곁에 문이 도는 가운데가 있으면 문 */
  const bows = new Map<number, Hole | null>();
  const bowOf = (i: number): Hole | null => {
    const x = plan.lids[i]!;
    if (!bows.has(i)) bows.set(i, holeAt(0, x.w, x.glass ? 'window' : plan.hinges.some((c) => x.ends.some((e) => far(e, c) <= THICK)) ? 'door' : 'open', x.at, [spot(x.ends[0]), spot(x.ends[1])]));
    return bows.get(i)!;
  };
  const voids: Vec2[][] = [];
  const hull = loopsOf(g).flatMap((l) => (l.area < -1e4 && !face[l.walk[0]!] ? [l.xs.map((x, k): Vec2 => ({ x, y: l.ys[k]! }))] : []));
  const rooms = faces.flatMap((f, i): RoomRead[] => {
    if (!i || state[i] !== VOID) return [];
    if (f.area < 1e6 || !roomy(edgesOf(f.loops))) {
      if (f.wide >= THIN) voids.push(f.loops[0]!.xs.map((x, k) => ({ x, y: f.loops[0]!.ys[k]! })));
      return [];
    }
    const rim = f.loops[0]!.walk.map((h) => ((p) => (({ tag, at }) => ({ a: onLine(g, p, g.start(h)), b: onLine(g, p, g.end(h)), hole: tag === 'lid' ? holeOf(at) : tag === 'bad' && plan.bent[at]!.lid >= 0 ? bowOf(plan.bent[at]!.lid) : null, bad: tag === 'bad', ...(tag === 'bad' ? { k: plan.bent[at]!.k } : {}) }))(of[p.curve]!))(g.pieces[h >> 1]!));
    const spots = whole.flatMap(({ b, hole }) => rim.flatMap((e): RoomRead['spots'] => {
      const [p, q] = [into(b.e, e.a), into(b.e, e.b)];
      const side = Math.abs(p.y - b.lo) <= SLIP && Math.abs(q.y - b.lo) <= SLIP ? b.lo : Math.abs(p.y - b.hi) <= SLIP && Math.abs(q.y - b.hi) <= SLIP ? b.hi : null;
      const [u0, u1] = [Math.max(hole.u0, Math.min(p.x, q.x)), Math.min(hole.u1, Math.max(p.x, q.x))];
      return side !== null && u1 - u0 > 1 ? [{ a: out(b.e, u0, side), b: out(b.e, u1, side), hole }] : [];
    }));
    return [{ rim, spots, isles: f.loops.length - 1, inner: f.loops.slice(1).map((l) => l.xs.map((x, k) => ({ x, y: l.ys[k]! }))), area: f.area }];
  });

  for (const b of walls) {
    const [a0, a1] = [Math.min(b.ends.lo0, b.ends.hi0), Math.max(b.ends.lo1, b.ends.hi1)];
    const v = (b.lo + b.hi) / 2;
    // 속에 나란히 든 줄들
    const plies = inner.flatMap((x) => {
      const [p, q] = [into(b.e, x.a), into(b.e, x.b)];
      if (Math.abs(p.y - q.y) > 0.01 * Math.abs(p.x - q.x) || Math.min(p.y, q.y) < b.lo + 8 || Math.max(p.y, q.y) > b.hi - 8) return [];
      const [u0, u1] = [Math.max(b.u0, Math.min(p.x, q.x)), Math.min(b.u1, Math.max(p.x, q.x))];
      return u1 - u0 > 1 ? [{ v: (p.y + q.y) / 2, u0, u1 }] : [];
    });
    const layered = merged(plies.map((x): [number, number] => [x.u0, x.u1])).filter(([p, q]) => q - p > Math.max(300, thick(b)));
    // 끊어 볼 자리들
    const hatched = hits(fillTree, ...spread(boundsOf(b.quad))).map((i) => fills[i]!);
    const edges = b.runs.flat().flatMap((r) => r.own);
    const own = holes.get(b) ?? [];
    const cuts = [a0, a1, ...layered.flat(), ...own.flatMap((h) => [h.u0, h.u1]), ...edges.flatMap((x) => [x.u0, x.u1]), ...hatched.flatMap((f) => f.ring.flatMap((p, i) => ((c) => (c ? [(c[0] + c[1]) / 2] : []))(clipped(into(b.e, p), into(b.e, f.ring[(i + 1) % f.ring.length]!), v - 0.01, v + 0.01))))].filter((u) => u >= a0 && u <= a1).sort((p, q) => p - q);
    interface Bit { u0: number; u1: number; layers: string | null; pat: string | null; deep: boolean; mark: string }
    let bits: Bit[] = [];
    for (let i = 1; i < cuts.length; i++) {
      const [u0, u1] = [cuts[i - 1]!, cuts[i]!];
      if (u1 - u0 < 1) continue;
      const m = (u0 + u1) / 2;
      const on = [b.runs[0], b.runs[1]].map((l) => l.flatMap((r) => r.own.filter((x) => x.tag === 'wall' && x.u0 < m && x.u1 > m))[0]);
      const wall = on[0] && on[1] ? [...new Set(on.map((x) => strokes[x!.at]!.layer))].sort().join('\n') : null;
      const solid = !!wall && !own.some((h) => h.u0 < m && h.u1 > m);
      const p = out(b.e, m, v);
      bits.push({ u0, u1, layers: solid ? wall : null, pat: solid ? (hatched.find((f) => ringHas(f.ring, p))?.pat ?? '') : null, deep: inRange(layered, m), mark: '' });
    }
    // 아주 짧은 토막(해치의 끝이 벽 끝에서 조금 물린 것)은 이웃을 따른다
    bits = bits.map((x) => (x.layers !== null && x.u1 - x.u0 < BIT && bits.length > 1 ? { ...x, layers: null, pat: null } : x));
    const alike = (p: Bit, q: Bit): boolean => p.layers === q.layers && p.pat === q.pat && p.deep === q.deep;
    const known = bits.filter((x) => x.layers !== null);
    if (!known.length) known.push(...bits.slice(0, 1).map((x) => ({ ...x, layers: '', pat: '' })));
    // 모르는 토막(문 · 창 · 건너 이은 데)은 두 옆이 같으면 그것이다. 다르면 문과 창만 임자가 없다
    const row: Bit[] = [];
    bits.forEach((x, i) => {
      let y = x;
      if (x.layers === null) {
        const [l, r] = [bits.slice(0, i).reverse().find((q) => q.layers !== null), bits.slice(i + 1).find((q) => q.layers !== null)];
        const to = l ?? r ?? known[0]!;
        const torn = !!l && !!r && !alike({ ...l, deep: x.deep }, { ...r, deep: x.deep }) && own.some((h) => h.u0 < (x.u0 + x.u1) / 2 && h.u1 > (x.u0 + x.u1) / 2);
        y = { ...x, layers: torn ? '?' : to.layers, pat: to.pat };
      }
      const last = row.at(-1);
      if (last && alike(last, y)) last.u1 = y.u1;
      else row.push({ ...y });
    });
    const steep = (u: number): [Vec2, Vec2] => [out(b.e, u, b.hi), out(b.e, u, b.lo)];
    for (const x of row) {
      // 띠를 이 토막만큼 자른다
      let polys = [b.quad];
      if (x.u0 > a0 + 0.5) polys = [leftOf(polys[0]!, ...steep(x.u0))];
      if (x.u1 < a1 - 0.5) polys = [leftOf(polys[0]!, ...(steep(x.u1).reverse() as [Vec2, Vec2]))];
      polys = polys.filter((p) => p.length > 2);
      for (const o of over.get(b) ?? []) polys = cutAway(polys, o.quad);
      for (const p of blocked) {
        const vs = p.map((q) => into(b.e, q)).filter((q) => q.x > a0 && q.x < a1);
        const all = p.map((q) => into(b.e, q).y);
        // 벽의 두께를 다 막은 기둥만 뺀다
        if (opt.cut && Math.min(...all) <= b.lo + 2 && Math.max(...all) >= b.hi - 2 && (vs.length || inPoly(out(b.e, (a0 + a1) / 2, v), p))) polys = cutAway(polys, p);
      }
      if (!polys.length) continue;
      net.push(...polys);
      const runs = merged(polys.map((p): [number, number] => ((us) => [low2(us), high2(us)])(p.map((q) => into(b.e, q).x))), 0.5);
      const area = polys.reduce((n, p) => n + areaOf(p), 0);
      const c = centre(polys.reduce((m, p) => (areaOf(p) > areaOf(m) ? p : m)));
      const inIt = (u: number): boolean => runs.some(([p, q]) => u > p - 1 && u < q + 1);
      const mine = own.filter((h) => inIt((h.u0 + h.u1) / 2) && (h.u0 + h.u1) / 2 >= x.u0 && (h.u0 + h.u1) / 2 <= x.u1);
      if (x.layers === '?') {
        for (const h of mine) faults.push({ why: 'between', at: h.at, was: [h.u1 - h.u0] });
        continue;
      }
      const deep = x.deep ? [...new Set(plies.filter((p) => p.u0 < x.u1 && p.u1 > x.u0).map((p) => p.v).sort((p, q) => p - q))].filter((p, i, l) => !i || p - l[i - 1]! > 2) : [];
      if (deep.length && opt.plies === 'ask') {
        faults.push({ why: 'layers', at: spot(c), was: [b.lo, ...deep, b.hi].slice(1).map((p, i) => p - [b.lo, ...deep, b.hi][i]!) });
        continue;
      }
      const mark = labels.find((l) => l.at.some((p) => ((q) => q.y > b.lo - 30 && q.y < b.hi + 30 && q.x > x.u0 && q.x < x.u1 && !mine.some((h) => q.x > h.u0 && q.x < h.u1))(into(b.e, p))))?.mark ?? '';
      /** 두 면에 드러난 구간. 켜마다 나눈 속의 면은 온 길이다 */
      const seen = (side: 0 | 1): [number, number][] => {
        const on = merged(b.runs[side].flatMap((r) => r.own.flatMap((o): [number, number][] => ((p, q) => (q - p > 1 ? [[p, q]] : []))(Math.max(o.u0, x.u0), Math.min(o.u1, x.u1)))));
        // 기둥이 지나는 데는 뺄 때는 빼고, 지나 셀 때는 기둥 앞까지 이어 붙인다
        const at = side ? b.hi - 1 : b.lo + 1;
        const hid = blocked.flatMap((p) => ((us) => (us.length ? [[Math.min(...us), Math.max(...us)] as [number, number]] : []))(p.flatMap((q, i) => clipped(into(b.e, q), into(b.e, p[(i + 1) % p.length]!), at, at) ?? [])));
        return opt.cut ? without(on, hid) : merged([...on, ...hid.flatMap(([p, q]) => runs.flatMap(([a, c]): [number, number][] => ((y, z) => (z - y > 1 ? [[y, z]] : []))(Math.max(p, a, x.u0), Math.min(q, c, x.u1))))]);
      };
      const look = (t: number): Look => ({ t, layers: x.layers ? x.layers.split('\n') : [], pat: x.pat ?? '', mark });
      const span = (t: number, long: number): Span => ({ look: look(t), long, runs, faces: [seen(0), seen(1)], holes: mine, tees: (tees.get(b) ?? []).filter(inIt), polys: polys.map((p) => p.map(spot)), e: b.e, lo: b.lo, hi: b.hi });
      if (deep.length && opt.plies === 'each') for (const [i, p] of [...deep, b.hi].entries()) ((t) => t >= THIN && spans.push(span(t, area / thick(b))))(p - [b.lo, ...deep][i]!);
      else spans.push(span(thick(b), area / thick(b)));
    }
  }

  // --- 덮지 못한 데 ----------------------------------------------------------------------------
  const netTree = boxTree(net.length, (i) => boundsOf(net[i]!));
  faces.forEach((f, i) => {
    if (!i || !full(state[i]!) || state[i] === COLUMN) return;
    const b = boundsOf(f.loops[0]!.xs.map((x, k) => ({ x, y: f.loops[0]!.ys[k]! })));
    const covers = (l: readonly Poly[]): number => l.reduce((n, p) => n + f.loops.reduce((m, r) => m + areaOf(meetOf(r.xs.map((x, k) => ({ x, y: r.ys[k]! })), p)), 0), 0);
    const left = f.area - covers(hits(netTree, ...spread(b)).map((k) => net[k]!)) - covers(blocked.filter((p) => ((q) => q.minX < b.maxX && q.maxX > b.minX && q.minY < b.maxY && q.maxY > b.minY)(boundsOf(p))));
    if (left < 10_000 || left < 0.01 * f.area) return;
    const bent = f.loops.some((l) => l.walk.some((h) => of[g.pieces[h >> 1]!.curve]!.tag === 'bad'));
    faults.push({ why: bent ? 'curve' : 'blob', at: spot(f.at), was: [left / 1e6] });
  });
  // 두 줄이 아닌 선: 한 줄에 이어진 것은 하나로
  for (const { e, runs } of coursesOf(single.flatMap((r) => [r, { ...r, a: r.b, b: r.a }]))) for (const r of runs) if (r.side > 0 && r.u1 - r.u0 >= 300) faults.push({ why: 'single', at: spot(out(e, (r.u0 + r.u1) / 2, r.v)), was: [r.u1 - r.u0] });
  for (const d of plan.doubts) if (d.why === 'hatch' && ![...net, ...blocked].some((p) => inPoly(d.at, p, 1))) faults.push({ why: 'hatch', at: spot(d.at), was: [] });
  return { frame, spans, rooms, faults, posts: blocked.map((p) => p.map(spot)), loners, isles: loopsOf(g).flatMap((l) => (l.area < -1e4 ? [l.xs.map((x, k) => spot({ x, y: l.ys[k]! }))] : [])), voids, hull };
}

// --- 도움 -----------------------------------------------------------------------------------

const lentTo = (g: Gap, h: Hole | null): Hole | null => (h && g.lent && h.kind === 'unsure' ? Object.assign(h, { lent: true as const }) : h);
const quadIn = (g: Gap): Poly => ((q) => (areaOf(q) < 0 ? q.reverse() : q))([g.p[0], g.q[0], g.q[1], g.p[1]]);
/** 벽 끝의 두 면에 직각으로, to가 있는 쪽 */
const aheadOf = (end: readonly [Vec2, Vec2], to: Vec2): Vec2 => ((w) => ((n) => (dot(n, sub(to, end[0])) < 0 ? { x: -n.x, y: -n.y } : n))({ x: w.y, y: -w.x }))(unit(sub(end[1], end[0])));
/**
 * 벽의 개구부가 아닌 것을 뺀다: 좁은 샤프트의 끝에서 바깥벽의 겉까지(샤프트를 두꺼운 벽으로, 바깥벽을 트인 데로 본 것), 기둥 속에서 끝난 벽의 선과 기둥의 겉 사이, 기둥과 기둥 사이의 빈 데, 그 사이에 벽이 있는 것(짧은 벽을 건너뛰어 기둥까지 잰 것), 같은 자리의 좁은 것이 따로 있는 것.
 * 한쪽 끝이 기둥이면 벽 끝의 두 면을 기둥까지 곧게 민다: 기둥은 벽보다 두껍다
 */
function trueGaps(gaps: readonly Gap[], posts: readonly Poly[], walls: readonly { a: Vec2; b: Vec2 }[], ends: readonly [Vec2, Vec2][]): Gap[] {
  /** 두 점이 벽 끝의 두 면인지 */
  const isEnd = ([a, b]: readonly [Vec2, Vec2]): boolean => ends.some(([p, q]) => Math.min(Math.max(far(a, p), far(b, q)), Math.max(far(a, q), far(b, p))) <= 2 * SLIP);
  /** 그 끝이 놓인 기둥. 둥근 기둥의 현이나 돌아간 기둥의 변에 비스듬히 닿으면 두 면의 점이 그 변의 연장에 놓여 기둥을 벗어나므로(830차) 가운데로 본다 */
  const postAt = (g: Gap, end: readonly [Vec2, Vec2]): Poly | undefined => {
    const slant = Math.abs(dot(unit(sub(mid(g.q[0], g.q[1]), mid(g.p[0], g.p[1]))), sub(end[1], end[0]))) > SLIP;
    return posts.find((p) => end.every((q) => inPoly(q, p, SLIP)) || (slant && inPoly(mid(end[0], end[1]), p, SLIP)));
  };
  /** 기둥 너머로 그 줄에 벽이 이어지는지: 트인 데의 방향으로 놓인 벽의 면이 기둥의 뒤에 닿는다 */
  const behind = (g: Gap, end: readonly [Vec2, Vec2], other: readonly [Vec2, Vec2]): boolean => {
    const post = postAt(g, end)!;
    const u = unit(sub(mid(end[0], end[1]), mid(other[0], other[1])));
    const [vs, us] = [post.map((p) => cross(u, p)), post.map((p) => dot(u, p))];
    const [lo, hi, back] = [Math.min(...vs) - SLIP, Math.max(...vs) + SLIP, Math.max(...us)];
    return walls.some((w) => ((s, t) => Math.abs(s.y - t.y) <= SLIP && s.y >= lo && s.y <= hi && Math.min(s.x, t.x) <= back + 50 && Math.max(s.x, t.x) > back + g.w / 10)(into(u, w.a), into(u, w.b)));
  };
  /** 그 자리의 것이 그려져 있지 않다: 트인 데와, 곁의 문의 문짝만 걸친 자리(825차: 돌린 기둥과 벽 사이에 옆문의 문짝이 열려 있으면 그 사이를 문으로 보아 방에서 떼어 냈다) */
  const bare = (g: Gap): boolean => g.kind === 'open' || !!g.lent;
  /** 한쪽 끝이 기둥인 자리의 그 기둥 */
  const on = new Map<Gap, number>();
  const list = gaps.flatMap((g): Gap[] => {
    const [p, q] = [!!postAt(g, g.p), !!postAt(g, g.q)];
    // 기둥과 기둥 사이에 두 줄뿐이면 보인지 창인지 모른다(819차)
    if (p && q) return g.kind === 'open' ? [] : [g.bare && g.kind === 'window' ? { ...g, vague: true } : g];
    // 기둥에서 벽 끝까지 넓게 비었으면 그 사이에 벽이 있다는 표시가 없다. 옆벽까지와 같은 1.3 m
    if ((p || q) && bare(g) && g.w > NEAR) return [];
    // 벽에서 튀어나온 기둥과 마주 본 벽 사이는 복도나 방의 좁은 데다(819차): 어느 쪽에도 그 줄의 벽이 없다
    if (p !== q && bare(g) && ((own, post) => !isEnd(own) && !behind(g, post, own))(p ? g.q : g.p, p ? g.p : g.q)) return [];
    if (g.wide) return [g];
    if (p === q) return [g];
    const [own, other] = p ? [g.q, g.p] : [g.p, g.q];
    const u = aheadOf(own, other[0]);
    // 비스듬히 선 기둥의 겉은 벽의 두 면에서 저마다 다른 거리에 있다(830차)
    const post = postAt(g, other)!;
    const ahead = (x: Vec2): number => ((hit) => (hit.length > 1 ? Math.min(...hit.map((h) => dot(u, sub(h, x)))) : Infinity))(meetLine(x, { x: x.x + u.x * (g.w + 2 * THICK), y: x.y + u.y * (g.w + 2 * THICK) }, post));
    const reach = (x: Vec2, to: Vec2): number => {
      // 벽의 면이 기둥의 옆면과 한 줄이면 1 mm 어긋난 것만으로 옆면의 가운데에 닿는다(832차): 조금 안쪽에서 본 앞면을 따른다
      const [d, near] = [ahead(x), ahead(((e) => ({ x: x.x + e.x * SLIP, y: x.y + e.y * SLIP }))(unit(sub(to, x))))];
      const at = d > near + 3 * SLIP ? near : d;
      return Math.abs(at - g.w) <= THICK ? at : g.w;
    };
    const to: Gap = { ...g, p: own, q: own.map((x, i) => ((d) => ({ x: x.x + u.x * d, y: x.y + u.y * d }))(reach(x, own[1 - i]!))) as [Vec2, Vec2] };
    on.set(to, posts.indexOf(post));
    return [to];
  });
  const quads = list.map(quadIn);
  const area = quads.map(areaOf);
  const tree = boxTree(quads.length, (i) => boundsOf(quads[i]!));
  const lines = boxTree(walls.length, (i) => boundsOf([walls[i]!.a, walls[i]!.b]));
  const real = list.filter((g, i) => {
    const q = quads[i]!;
    if (posts.some((p) => areaOf(meetOf(q, p)) > 0.02 * area[i]!)) return false;
    // 벽의 두께보다 좁은 트인 데는 문 자리가 아니다: 샤프트를 가로지른 짧은 벽을 거꾸로 본 것이다
    if (bare(g) && g.w < far(g.p[0], g.p[1])) return false;
    const u = aheadOf(g.p, mid(g.q[0], g.q[1]));
    const [a, b] = [into(u, g.p[0]), into(u, g.p[1])];
    const [lo, hi, u0, u1] = [Math.min(a.y, b.y) + SLIP, Math.max(a.y, b.y) - SLIP, Math.min(a.x, b.x) + SLIP, Math.min(a.x, b.x) + g.w - SLIP];
    // 그 사이를 가로지르거나 지나는 벽의 선
    if (hits(lines, ...spread(boundsOf(q))).some((k) => ((s, t) => ((c) => !!c && Math.min(c[1], u1) >= Math.max(c[0], u0) && (Math.min(c[1], u1) - Math.max(c[0], u0) > 20 || Math.abs(s.y - t.y) > 20))(clipped(s, t, lo, hi)))(into(u, walls[k]!.a), into(u, walls[k]!.b)))) return false;
    // 앞뒤에 벽의 면이 그어져 있으면 벽 속이다(벽보다 작은 기둥의 옆면을 벽 끝으로 본 것)
    if (bare(g) || postAt(g, g.p) || postAt(g, g.q)) {
      const drawn = (v: number): number => merged(hits(lines, ...spread(boundsOf(grown(q, SLIP)))).flatMap((k) => ((s, t): [number, number][] => (Math.abs(s.y - v) <= SLIP && Math.abs(t.y - v) <= SLIP ? ((x, y): [number, number][] => (y > x ? [[x, y]] : []))(Math.max(u0, Math.min(s.x, t.x)), Math.min(u1, Math.max(s.x, t.x))) : []))(into(u, walls[k]!.a), into(u, walls[k]!.b)))).reduce((n, [x, y]) => n + y - x, 0);
      if (Math.max(drawn(lo - SLIP), drawn(hi + SLIP)) > 0.5 * g.w) return false;
    }
    // 두 끝의 줄이 모두 옆으로 이어지면 그 사이가 벽이다
    if (g.kind === 'open' && g.w <= THICK) {
      const box = boundsOf(grown(q, 2 * THICK));
      const beside = (u2: number, way: 1 | -1): boolean =>
        hits(lines, ...spread(box)).some((k) => ((s, t) => {
          const [v0, v1] = way > 0 ? [hi + SLIP + 1, hi + SLIP + THICK] : [lo - SLIP - THICK, lo - SLIP - 1];
          return Math.abs(s.x - u2) <= SLIP && Math.abs(t.x - u2) <= SLIP && Math.min(v1, Math.max(s.y, t.y)) - Math.max(v0, Math.min(s.y, t.y)) > THIN;
        })(into(u, walls[k]!.a), into(u, walls[k]!.b)));
      const [near, away] = [(a.x + b.x) / 2, (into(u, g.q[0]).x + into(u, g.q[1]).x) / 2];
      if (([1, -1] as const).some((way) => beside(near, way) && beside(away, way))) return false;
    }
    return !hits(tree, ...spread(boundsOf(q))).some((k) => k !== i && (g.w > list[k]!.w + SLIP || (g.w > list[k]!.w - SLIP && k < i)) && Math.abs(cross(u, aheadOf(list[k]!.p, mid(list[k]!.q[0], list[k]!.q[1])))) < 0.01 && areaOf(meetOf(q, quads[k]!)) > 0.5 * area[k]!);
  });
  // 벽의 끝에서 홀로 선 기둥까지는 방을 나누지 않는다(830차): 그 기둥에서 다시 이어지는 벽도 트인 데도 없다. 트인 데로 보면 기둥의 둘레가 방의 둘레에 섞여, 둥근 기둥의 현마다 모서리를 셌다
  const held = real.map((g) => on.get(g) ?? -1);
  const alone = (k: number): boolean => held.filter((x) => x === k).length === 1 && ((ring) => !hits(lines, ...spread(boundsOf(ring))).some((i) => meetLine(walls[i]!.a, walls[i]!.b, ring).length > 1))(grown(posts[k]!, SLIP));
  return real.filter((g, i) => !(bare(g) && held[i]! >= 0 && alone(held[i]!)));
}
/** 벽 끝의 두 면이 줄을 따라 가지런한 개구부. 두께가 다른 두 벽 사이의 문은 아니다 */
const isFlush = ({ p, q }: Gap): boolean => {
  const [u, w] = [unit(sub(q[0], p[0])), unit(sub(p[1], p[0]))];
  return Math.abs(cross(u, unit(sub(q[1], p[1])))) < 0.01 && Math.abs(Math.abs(cross(u, w)) - 1) < 0.001 && Math.abs(Math.abs(cross(u, sub(q[1], p[0]))) - far(p[0], p[1])) < SLIP;
};
/** 벽의 부호. 창의 부호(AW1 · WW1)와 겹치므로, 벽에 적었거나 벽을 가리킨 것만 본다 */
export const wallMark = (text: string): string | null => ((t) => (/^(?:[A-Z]{0,2}W[A-Z]?|벽)-?\d{1,3}[A-Z]?$/.test(t) ? t : null))(text.normalize('NFKC').toUpperCase().replace(/[\s()]+/g, ''));
const hits = (t: BoxTree, x0: number, y0: number, x1: number, y1: number): number[] => climb(t, (a, b, c, d) => a <= x1 && c >= x0 && b <= y1 && d >= y0, Infinity)!;
const spread = (b: Bounds): [number, number, number, number] => [b.minX, b.minY, b.maxX, b.maxY];
const centre = (p: readonly Vec2[]): Vec2 => ({ x: p.reduce((n, q) => n + q.x, 0) / p.length, y: p.reduce((n, q) => n + q.y, 0) / p.length });
const grown = (p: Poly, d: number): Poly => ((c) => p.map((q) => ((l) => ({ x: q.x + ((q.x - c.x) * d) / l, y: q.y + ((q.y - c.y) * d) / l }))(far(q, c) || 1)))(centre(p));
const ringHas = (ring: readonly Vec2[], p: Vec2): boolean => pointInRing(p.x, p.y, ring.map((q) => q.x), ring.map((q) => q.y));
/** 볼록한 조각이 줄을 따라 놓인 구간: 두 끝마다 두 귀의 가운데 */
const low2 = (us: number[]): number => ((s) => (s[0]! + s[1]!) / 2)([...us].sort((a, b) => a - b));
const high2 = (us: number[]): number => ((s) => (s[0]! + s[1]!) / 2)([...us].sort((a, b) => b - a));
/** 선분에서 lo와 hi 사이에 든 부분의 u 구간 */
function clipped(a: Vec2, b: Vec2, lo: number, hi: number): [number, number] | null {
  if (Math.max(a.y, b.y) < lo || Math.min(a.y, b.y) > hi) return null;
  if (a.y === b.y) return [Math.min(a.x, b.x), Math.max(a.x, b.x)];
  const at = (v: number): number => a.x + ((v - a.y) / (b.y - a.y)) * (b.x - a.x);
  const [p, q] = [at(Math.min(hi, Math.max(lo, a.y))), at(Math.min(hi, Math.max(lo, b.y)))];
  return [Math.min(p, q), Math.max(p, q)];
}
function merged(l: [number, number][], tol = SAME): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of [...l].sort((p, q) => p[0] - q[0])) ((last) => (last && a <= last[1] + tol ? void (last[1] = Math.max(last[1], b)) : void out.push([a, b])))(out.at(-1));
  return out;
}
/** 구간들에서 구간들을 뺀다. 길이가 없는 것은 거기서 끊는다 */
function without(l: [number, number][], by: readonly [number, number][]): [number, number][] {
  for (const [p, q] of by) l = l.flatMap(([a, b]): [number, number][] => (q <= a || p >= b ? [[a, b]] : [...(p > a ? [[a, p] as [number, number]] : []), ...(q < b ? [[q, b] as [number, number]] : [])]));
  return l;
}
const upTo = (l: readonly Run[], v: number): number => {
  let [a, b] = [0, l.length];
  while (a < b) ((m) => (l[m]!.v <= v ? (a = m + 1) : (b = m)))((a + b) >> 1);
  return a;
};

/** 방향이 같은 가장자리들을 한 줄마다 잇는다 */
function coursesOf(rims: readonly Rim[]): { e: Vec2; runs: Run[] }[] {
  const groups = new Map<number, { e: Vec2; own: Rim[] }[]>();
  const bins = Math.round(Math.PI / 0.004);
  const list: { e: Vec2; own: Rim[] }[] = [];
  for (const r of [...rims].sort((p, q) => far(q.a, q.b) - far(p.a, p.b))) {
    const d = sub(r.b, r.a);
    const l = Math.hypot(d.x, d.y);
    if (l < 1) continue;
    const k = Math.round((((Math.atan2(d.y, d.x) % Math.PI) + Math.PI) % Math.PI) / 0.004) % bins;
    // 짧은 것은 끝점이 조금 옮겨진 것이라 방향을 덜 믿는다
    const near = [k, (k + 1) % bins, (k + bins - 1) % bins].flatMap((q) => groups.get(q) ?? []).find((x) => Math.abs(cross(x.e, d)) <= Math.max(0.002 * l, Math.min(1.5, 0.02 * l)));
    if (near) near.own.push(r);
    else {
      const e = { x: d.x / l, y: d.y / l };
      const flat = Math.abs(e.y) < 1e-6 ? { x: 1, y: 0 } : Math.abs(e.x) < 1e-6 ? { x: 0, y: 1 } : e;
      const made = { e: flat, own: [r] };
      list.push(made);
      groups.set(k, [...(groups.get(k) ?? []), made]);
    }
  }
  return list.map(({ e, own }) => {
    const rows = own.map((r) => ((p, q) => ({ v: (p.y + q.y) / 2, side: (q.x > p.x ? 1 : -1) as 1 | -1, u0: Math.min(p.x, q.x), u1: Math.max(p.x, q.x), tag: r.tag, at: r.at }))(into(e, r.a), into(e, r.b))).sort((p, q) => p.side - q.side || p.v - q.v);
    const runs: Run[] = [];
    for (let i = 0; i < rows.length; ) {
      const row = [rows[i++]!];
      while (i < rows.length && rows[i]!.side === row[0]!.side && rows[i]!.v - row[0]!.v <= 2) row.push(rows[i++]!);
      row.sort((p, q) => p.u0 - q.u0);
      let now: Run | null = null;
      for (const { v, side, u0, u1, tag, at } of row) {
        if (!now || u0 > now.u1 + SAME) runs.push((now = { v, side, u0, u1, own: [] }));
        const [had, add] = [now.u1 - now.u0, u1 - u0];
        if (now.own.length) now.v = (now.v * had + v * add) / (had + add || 1);
        now.u1 = Math.max(now.u1, u1);
        now.own.push({ u0, u1, tag, at });
      }
    }
    return { e, runs };
  });
}

/** 면마다 벽의 속인지 빈 데인지 */
function colour(g: Graph, of: readonly From[], faces: readonly Face[], face: Int32Array, plan: PlanRead, posts: readonly Poly[], ink: Ink): Uint8Array {
  const state = new Uint8Array(faces.length);
  state[0] = VOID;
  const quads = plan.gaps.map((x) => (x.wide ? null : quadIn(x)));
  /** 면마다 맞닿은 것들 */
  const sides: { to: number; tag: Tag; at: number; len: number; dir: Vec2 }[][] = faces.map(() => []);
  g.pieces.forEach((p, i) => {
    if (!p.alive || face[2 * i] === face[2 * i + 1]) return;
    const { tag, at } = of[p.curve]!;
    const dir = unit({ x: g.vx[p.vb]! - g.vx[p.va]!, y: g.vy[p.vb]! - g.vy[p.va]! });
    for (const [f, to] of [[face[2 * i]!, face[2 * i + 1]!], [face[2 * i + 1]!, face[2 * i]!]] as const) sides[f]!.push({ to, tag, at, len: p.len, dir });
  });
  const inGap = new Map<number, number>();
  for (let i = 1; i < faces.length; i++) {
    const f = faces[i]!;
    const lid = sides[i]!.find((s) => s.tag === 'lid' && quads[s.at] && inPoly(f.at, quads[s.at]!));
    if (posts.some((p) => inPoly(f.at, p))) state[i] = COLUMN;
    else if (lid) inGap.set(i, lid.at);
    // 두 줄이 겹쳐 그려진 사이와 마감의 켜는 벽이 아니다
    else if (f.wide < THIN - 2) state[i] = VOID;
    else if (f.area > 400_000 && (roomy(edgesOf(f.loops)) || roomy(laid(edgesOf(f.loops))))) state[i] = VOID;
  }
  for (const [i, k] of inGap) {
    const gap = plan.gaps[k]!;
    const u = unit(sub(gap.q[0], gap.p[0]));
    // 두께가 다른 두 벽 사이의 문은 어느 벽의 것도 아니다
    state[i] = isFlush(gap) ? OPEN : VOID;
    // 문 앞에 끝이 조금 걸친 벽은 빈 데가 아니다: 앞뒤로 넓게 닿은 것만
    const ahead = new Map<number, number>();
    for (const s of sides[i]!) {
      if (state[s.to] || inGap.has(s.to)) continue;
      if (Math.abs(cross(s.dir, u)) < 0.3) ahead.set(s.to, (ahead.get(s.to) ?? 0) + s.len);
      else state[s.to] = SOLID;
    }
    for (const [to, len] of ahead) if (!state[to] && len > 0.3 * gap.w) state[to] = VOID;
  }
  const told = faces.map((f, i) => (i && state[i] === VOID && f.wide > 400 ? [f.at] : [])).flat();
  const hatched = new Set<number>();
  for (const f of ink.fills) {
    const ring = f.ring.map((p) => toPlan(plan.frame, p));
    const b = boundsOf(ring);
    if (told.some((p) => p.x > b.minX && p.x < b.maxX && p.y > b.minY && p.y < b.maxY && ringHas(ring, p))) continue;
    faces.forEach(({ at: p }, i) => {
      if (i && !hatched.has(i) && p.x > b.minX && p.x < b.maxX && p.y > b.minY && p.y < b.maxY && ringHas(ring, p)) hatched.add(i);
    });
  }
  for (const i of hatched) if (!state[i]) state[i] = SOLID;
  const real = (i: number): (typeof sides)[number] => sides[i]!.filter((s) => s.tag === 'wall' || s.tag === 'bad');
  /** 귀마다 둘레의 빈 데를 본다: 십자로 겹쳐 그은 가운데는 네 귀가 모두 방에 닿는다 */
  const crossed = (i: number): boolean => {
    const l = faces[i]!.loops[0]!;
    const near = l.walk.map((h) => g.outs[g.start(h)]!.some((o) => state[face[o]!] === VOID || state[face[o ^ 1]!] === VOID));
    return faces[i]!.loops.length === 1 && l.walk.length < 9 && near.filter(Boolean).length >= 3;
  };
  let left = faces.map((_, i) => i).filter((i) => !state[i]);
  while (left.length) {
    const next = left.filter((i) => real(i).reduce((n, s) => n + (state[s.to] === VOID ? s.len : 0), 0) > 50);
    if (next.length) for (const i of next) state[i] = SOLID;
    else {
      // 빈 데에 닿지 않은 것은 하나씩 정한다: 이웃을 모두 아는 것, 넓은 것부터
      const i = left.sort((p, q) => +real(p).some((s) => !state[s.to]) - +real(q).some((s) => !state[s.to]) || faces[q]!.wide - faces[p]!.wide)[0]!;
      const f = faces[i]!;
      const b = boundsOf(laid(edgesOf(f.loops.slice(0, 1))).flatMap((e) => [e.a, e.b]));
      const [w, l] = [b.maxX - b.minX, b.maxY - b.minY].sort((p, q) => p - q) as [number, number];
      state[i] = crossed(i) ? SOLID : f.loops.length === 1 && (l < 4 * w || w > PLY || hatched.size > 0) ? VOID : CORE;
    }
    left = left.filter((i) => !state[i]);
  }
  return state;
}
