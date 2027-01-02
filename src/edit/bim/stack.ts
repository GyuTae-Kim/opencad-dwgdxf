/**
 * 쌓은 층끼리 맞지 않는 데(IFCEXPORT — 835차). 고치지 않고 말하기만 한다. 모두 mm이고, 층마다의 맞출 점을 (0, 0)으로 옮긴 뒤의 자리다
 *  - 층고와 두 바닥의 높이 차: 층고는 바닥판의 위에서 위층 바닥판의 위까지다(IfcBuildingStorey의 GrossHeight). 바닥판의 두께는 그 안에 들어 있다
 *  - 벽과 기둥의 위 끝과 위층 바닥판의 밑 사이가 뜨거나 겹친 만큼, 방의 위가 그 밑을 넘은 만큼. 위층 바닥판이 덮은 데의 것만 견준다
 *  - 아래층의 벽이나 기둥 위에 서지 않은 위층의 벽: 벽을 따라가며 아래의 것이 두께의 반 넘게 받친 데를 뺀 길이. 문과 창의 자리도 벽이 이어진 것으로 본다
 * 일의 양: 벽마다 그 곁의 아래층 벽(칸으로 찾음) × 조각의 점의 수
 */
import type { Vec2 } from '../../core/model';
import { type BoxTree, boxTree, climb } from '../pdfsnap';
import { pointInRing } from '../hatch/graph';
import { boundsOf } from '../wallqty/faces';
import { type BimPost, type BimStorey, type BimWall, signedOf } from './model';

/** 이보다 덜 뜨거나 겹친 것은 끝수다 */
const EVEN = 0.5;
/** 받치지 않은 길이가 이보다 짧은 벽은 말하지 않는다 */
const BARE = 100;
/** 겹친 넓이가 작은 쪽의 이만큼에 못 미치면 맞출 점이 틀린 것일 수 있다 */
const SHARE = 0.5;

export interface Top {
  what: 'wall' | 'post' | 'room';
  /** + 뜬 만큼, − 겹친 만큼(mm) */
  by: number;
  n: number;
  at: Vec2;
}
export interface Between {
  /** 아래층과 위층의 차례 */
  low: number;
  high: number;
  /** 두 바닥의 높이 차와, 그것과 다른 층고(같거나 비었으면 null) */
  rise: number;
  told: number | null;
  /** 위층 바닥판의 밑을 모르면(두께를 넣지 않음) 위층 바닥을 넘은 것만 */
  tops: Top[];
  /** 아래층의 것 위에 서지 않은 위층의 벽과 그 길이, 그런 기둥 */
  walls: { at: Vec2; long: number }[];
  posts: Vec2[];
  /** 두 층이 놓인 데가 거의 겹치지 않는다 */
  apart: boolean;
}
type Box = { minX: number; minY: number; maxX: number; maxY: number };
const ringOfPost = (p: BimPost): Vec2[] => ('ring' in p.shape ? (signedOf(p.shape.ring) < 0 ? [...p.shape.ring].reverse() : p.shape.ring) : ((c, r) => Array.from({ length: 32 }, (_, i): Vec2 => ({ x: c.x + r * Math.cos((i * Math.PI) / 16), y: c.y + r * Math.sin((i * Math.PI) / 16) })))(p.shape.c, p.shape.r));
const midOf = (l: readonly Vec2[]): Vec2 => ({ x: l.reduce((n, p) => n + p.x, 0) / l.length, y: l.reduce((n, p) => n + p.y, 0) / l.length });
const has = (l: readonly Vec2[], p: Vec2): boolean => pointInRing(p.x, p.y, l.map((q) => q.x), l.map((q) => q.y));
const along = (w: BimWall, p: Vec2): { u: number; v: number } => ((x, y) => ({ u: x * w.e.x + y * w.e.y, v: y * w.e.x - x * w.e.y }))(p.x - w.at.x, p.y - w.at.y);
const on = (w: BimWall, u: number): Vec2 => ({ x: w.at.x + u * w.e.x, y: w.at.y + u * w.e.y });
/** 벽이 차지한 구간(벽을 따라) */
const spanOf = (w: BimWall): [number, number] => w.parts.flat().reduce<[number, number]>(([a, b], p) => ((u) => [Math.min(a, u), Math.max(b, u)])(along(w, p).u), [Infinity, -Infinity]);
/** 자리 u에서 벽을 가로지른 줄이 고리들 속에 든 길이 */
function across(w: BimWall, rings: readonly (readonly Vec2[])[], u: number): number {
  return rings.reduce((n, l) => {
    const q = l.map((p) => along(w, p));
    const vs = q.flatMap((a, i) => ((b) => (a.u > u !== b.u > u ? [a.v + ((u - a.u) / (b.u - a.u)) * (b.v - a.v)] : []))(q[(i + 1) % q.length]!)).sort((a, b) => a - b);
    for (let i = 0; i + 1 < vs.length; i += 2) n += Math.max(0, Math.min(vs[i + 1]!, w.t / 2) - Math.max(vs[i]!, -w.t / 2));
    return n;
  }, 0);
}
const boxOf = (t: BimStorey): Box => boundsOf([...t.walls.flatMap((w) => w.parts.flat()), ...t.rooms.flatMap((r) => r.ring), ...(t.slabs ?? []).flatMap((s) => s.ring), ...t.posts.flatMap(ringOfPost)]);

/** 벽마다 아래의 것이 받치지 않은 길이와, 가장 긴 그런 구간의 가운데 */
function bareOf(w: BimWall, tree: BoxTree, under: readonly (readonly Vec2[])[]): { at: Vec2; long: number } | null {
  const b = boundsOf(w.parts.flat());
  const near = climb(tree, (x0, y0, x1, y1) => x0 <= b.maxX && x1 >= b.minX && y0 <= b.maxY && y1 >= b.minY, Infinity)!.map((i) => under[i]!);
  const cuts = [...w.parts, ...near].flatMap((l) => l.map((p) => along(w, p).u)).sort((p, q) => p - q);
  const [u0, u1] = spanOf(w);
  const us = [u0, ...cuts.filter((u) => u > u0 && u < u1), u1];
  const bare: [number, number][] = [];
  for (let i = 1; i < us.length; i++) {
    const [a, c] = [us[i - 1]!, us[i]!];
    if (c - a < 0.01) continue;
    const own = across(w, w.parts, (a + c) / 2);
    if (own < 1 || across(w, near, (a + c) / 2) >= own / 2) continue;
    const last = bare.at(-1);
    if (last && a - last[1] < 0.01) last[1] = c;
    else bare.push([a, c]);
  }
  const long = bare.reduce((n, [a, c]) => n + c - a, 0);
  if (long <= BARE) return null;
  const most = bare.reduce((m, x) => (x[1] - x[0] > m[1] - m[0] ? x : m));
  return { at: on(w, (most[0] + most[1]) / 2), long };
}

/** 이웃한 두 층마다. storeys는 낮은 층부터 */
export function betweenOf(storeys: readonly BimStorey[]): Between[] {
  return storeys.slice(1).map((up, k): Between => {
    const t = storeys[k]!;
    const plates = up.slabs ?? [];
    const thick = plates[0]?.t ?? 0;
    const rise = up.z - t.z;
    const covered = (p: Vec2): boolean => plates.some((s) => has(s.ring, p) && !s.holes.some((l) => has(l, p)));
    const tops: Top[] = [];
    const put = (what: Top['what'], tall: number, at: Vec2, spots: readonly Vec2[]): void => {
      // 바닥판이 없으면 그 밑을 모른다: 위층의 바닥을 넘은 것만 겹친 것이 뚜렷하다
      const by = plates.length ? rise - thick - tall : Math.min(0, rise - tall);
      if (Math.abs(by) <= EVEN || (what === 'room' && by > 0) || (plates.length > 0 && !spots.some(covered))) return;
      // 값이 꼭 같지 않아도 허용 안이면 한 줄이다
      const had = tops.find((x) => x.what === what && Math.abs(x.by - by) <= EVEN);
      if (had) had.n++;
      else tops.push({ what, by, n: 1, at });
    };
    for (const w of t.walls) ((u0, u1) => put('wall', w.tall, on(w, (u0 + u1) / 2), [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => on(w, u0 + f * (u1 - u0)))))(...spanOf(w));
    for (const p of t.posts) ((c) => put('post', p.tall, c, [c]))(midOf(ringOfPost(p)));
    for (const r of t.rooms) ((c) => put('room', r.tall, c, [c, ...r.ring.map((p) => ({ x: p.x + (c.x - p.x) * 0.01, y: p.y + (c.y - p.y) * 0.01 }))]))(midOf(r.ring));
    const under = [...t.walls.flatMap((w) => w.parts), ...t.posts.map(ringOfPost)];
    const tree = boxTree(under.length, (i) => boundsOf(under[i]!));
    const [a, b] = [boxOf(t), boxOf(up)];
    const size = (x: Box): number => Math.max(0, x.maxX - x.minX) * Math.max(0, x.maxY - x.minY);
    const both: Box = { minX: Math.max(a.minX, b.minX), minY: Math.max(a.minY, b.minY), maxX: Math.min(a.maxX, b.maxX), maxY: Math.min(a.maxY, b.maxY) };
    return {
      low: k, high: k + 1, rise, told: t.high !== null && Math.abs(t.high - rise) > EVEN ? t.high : null, tops,
      walls: under.length ? up.walls.flatMap((w) => ((x) => (x ? [x] : []))(bareOf(w, tree, under))) : [],
      posts: under.length ? up.posts.map((p) => midOf(ringOfPost(p))).filter((c) => !under.some((l) => has(l, c))) : [],
      apart: Number.isFinite(size(a)) && Number.isFinite(size(b)) && size(both) < SHARE * Math.min(size(a), size(b)),
    };
  });
}

/** 이름이 붙은 축선 하나(mm) */
export interface NamedAxis {
  name: string;
  a: Vec2;
  b: Vec2;
}
/** 두 층에 모두 하나씩 있는 이름의 축이 어긋난 만큼: by = 아래층의 축에서 위층의 축까지(mm), turn = 벌어진 각(도) */
export function axesApart(low: readonly NamedAxis[], up: readonly NamedAxis[], least = 1): { name: string; at: Vec2; by: number; turn: number }[] {
  const only = (l: readonly NamedAxis[], n: string): NamedAxis | null => ((x) => (x.length === 1 ? x[0]! : null))(l.filter((q) => q.name === n));
  return [...new Set(low.map((x) => x.name))].flatMap((name) => {
    const [p, q] = [only(low, name), only(up, name)];
    if (!p || !q || !name) return [];
    const [l, m] = [Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y), Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y)];
    const [u, v] = [{ x: (p.b.x - p.a.x) / l, y: (p.b.y - p.a.y) / l }, { x: (q.b.x - q.a.x) / m, y: (q.b.y - q.a.y) / m }];
    const turn = (Math.asin(Math.max(-1, Math.min(1, u.x * v.y - u.y * v.x))) * 180 * Math.sign(u.x * v.x + u.y * v.y || 1)) / Math.PI;
    const at = { x: (q.a.x + q.b.x) / 2, y: (q.a.y + q.b.y) / 2 };
    const by = Math.abs(u.x * (at.y - p.a.y) - u.y * (at.x - p.a.x));
    return by > least || Math.abs(turn) > 0.05 ? [{ name, at, by, turn: Math.abs(turn) > 0.05 ? turn : 0 }] : [];
  });
}
