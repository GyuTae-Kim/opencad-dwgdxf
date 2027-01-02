/**
 * 방수 · 단열 · 미장처럼 바르고 붙이는 것의 물량(COATQTY — 829차). 화면을 모른다. 방의 둘레와 문과 창은 벽 물량(wallqty/read.ts)이 읽은 것이다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 벽: 방의 둘레를 따라간 길이 × 바르는 높이. 벽에서 나온 기둥의 옆면과 방 안에 선 기둥의 둘레까지 든다. 굽은 벽은 호의 길이다
 *  - 문과 창과 트인 데는 바르는 높이에 걸친 만큼만 뺀다: 창대보다 낮게 바르면 창은 빼지 않고, 문 위의 벽은 천장까지 바를 때 든다. 문턱을 타고 오르는 것은 켤 때만, 문턱의 높이만큼
 *  - 구석: 바닥과 벽, 벽과 벽(안으로 꺾인 구석과 밖으로 튀어나온 모서리), 천장과 벽. 두 면이 모두 발린 만큼의 길이다. 10°까지 꺾인 것은 구석이 아니다
 *  - 앞뒤가 모두 이 방인 트인 데(방 안의 칸막이와 칸막이 사이)는 그 사이의 바닥과, 칸막이의 끝의 두 면과 모서리까지 든다
 *  - 모르는 것은 더하지 않는다: 높이를 모르는 문과 창은 바르는 높이를 다 빼고, 그래서 얼마까지 더 들 수 있는지 함께 답한다
 *  - 바깥에 닿는 벽: 벽의 뒤로 650 mm 안에서 처음 만나는 면이 건물의 겉이면 바깥, 다른 방이면 안이다. 방으로 읽지 않은 빈 데(샤프트)와 발코니처럼 바깥일 수 있는 방이면 모른다
 * 일의 양: 방마다 둘레의 변의 수. 바깥을 가릴 때는 변마다 상자 나무로 찾은 650 mm 안의 변의 수
 */
import type { Vec2 } from '../../core/model';
import { type BoxTree, boxTree, climb } from '../pdfsnap';
import { cross, dot, far, mid, sub, toSeg, unit } from '../runs/plane';
import { boundsOf } from '../wallqty/faces';
import type { Hole, RoomRead } from '../wallqty/read';

/** 이보다 덜 꺾이면 이어진 한 면이다(°). 굽은 벽의 토막 사이는 30°, 둥근 기둥의 현과 현 사이는 35°(작은 것은 열두 토막이라 꼭 30°다. 여덟모 기둥의 45°는 모서리다) */
const [BEND, CURVE, ROUND] = [10, 30, 35].map((d) => (d * Math.PI) / 180) as [number, number, number];
/** 벽의 두 끝이 한 점으로 합쳐지며 옮겨진 만큼(mm): 전개도와 같다(elev/walls.ts) */
const SLOP = 5;
/** 벽의 두께로 보는 한도(mm) */
const THICK = 650;
const TINY = 1e-6;

// --- 방의 면들 -----------------------------------------------------------------------------

/** 개구부가 비운 높이(mm, 바닥에서). null이면 모른다 */
export interface Gap {
  /** 바닥까지 트였다(문 · 트인 데). 창이면 거짓 */
  low: boolean;
  z0: number | null;
  z1: number | null;
}
export type Side = 'out' | 'in' | '?';
/** 방의 둘레의 한 토막. 방은 a에서 b로 가는 왼쪽에 있다 */
export interface Edge {
  a: Vec2;
  b: Vec2;
  /** 길이(mm). 굽은 벽이면 호의 길이 */
  long: number;
  hole: Hole | null;
  bad: boolean;
  /** 방 안에 따로 선 것의 면 */
  isle: boolean;
  /** 몇째 벽인지(elev/walls.ts의 차례). 방 안에 선 것은 -1 */
  wall: number;
  side: Side;
  /** 뒤에 샤프트나 발코니가 있는 것은 아는데 바깥인지는 모른다 */
  ask?: true;
  /** 뒤가 바로 이 방이다: 벽에서 나온 기둥의 옆면이나, 방 안으로 나온 짧은 벽 */
  back?: true;
  /** 앞뒤가 모두 이 방인 트인 데(칸막이와 칸막이 사이)의 두께. 두 면 가운데 뒤의 것에는 0을 적는다 */
  thru?: number;
}
/** 이어진 한 바퀴. turns[i] = i째 토막의 끝에서 꺾인 각(라디안, 왼쪽이 +). 구석이 아니면 0 */
export interface Loop {
  edges: Edge[];
  turns: number[];
}
export interface Faces {
  /** mm². 방 안에 선 것은 뺐다 */
  floor: number;
  loops: Loop[];
}
const turnOf = (d: Vec2, e: Vec2): number => Math.atan2(cross(d, e), dot(d, e));
const dirOf = (e: { a: Vec2; b: Vec2 }): Vec2 => unit(sub(e.b, e.a));
/** 현의 길이의 몇 배가 호인지에서 호의 각 */
const sweepOf = (k: number): number => Math.sqrt(Math.max(0, 24 * (k - 1)));
const area2 = (l: readonly Vec2[]): number => l.reduce((n, p, i) => n + cross(p, l[(i + 1) % l.length]!), 0) / 2;

/** 방의 둘레를 토막으로: 창이 난 벽은 창의 자리에서 나누고, 벽의 면과 개구부를 막은 줄이 어긋난 토막은 뺀다 */
export function facesOf(room: Pick<RoomRead, 'rim' | 'spots' | 'inner'>): Faces {
  const rim = room.rim.filter((e) => far(e.a, e.b) > 0.5);
  const clean = rim.filter((e, i) => far(e.a, e.b) > SLOP || ((u, d) => Math.abs(dot(u, d)) >= Math.abs(cross(u, d)))(dirOf(rim[(i + rim.length - 1) % rim.length]!), sub(e.b, e.a)));
  const fine = clean.flatMap((e): Edge[] => {
    const u = dirOf(e);
    const l = far(e.a, e.b);
    const base = { bad: e.bad, isle: false, wall: -1, side: '?' as Side };
    const at = (s: number): Vec2 => ({ x: e.a.x + u.x * s, y: e.a.y + u.y * s });
    const cut = e.hole ? [] : room.spots.flatMap((s) => {
      const [p, q] = [sub(s.a, e.a), sub(s.b, e.a)];
      if ([p, q].some((v) => Math.abs(cross(u, v)) > 10 || dot(u, v) < -SLOP || dot(u, v) > l + SLOP)) return [];
      const [lo, hi] = [dot(u, p), dot(u, q)].sort((a, b) => a - b) as [number, number];
      return [{ lo: Math.max(0, lo), hi: Math.min(l, hi), hole: s.hole }];
    }).sort((a, b) => a.lo - b.lo);
    const out: Edge[] = [];
    let s = 0;
    const put = (to: number, hole: Hole | null): void => {
      if (to - s > 0.5) out.push({ ...base, a: at(s), b: at(to), long: (to - s) * (e.k ?? 1), hole });
      s = Math.max(s, to);
    };
    for (const c of cut) (put(c.lo, null), put(c.hi, c.hole));
    put(l, e.hole);
    return out;
  });
  // 구석에 붙은 개구부의 끝과 벽 사이에 남은 실낱 같은 벽은 이웃에 붙인다: 거기서만 벽이 온 높이인 것으로 구석을 세지 않게
  const edges = fine.filter((e, i) => {
    if (e.long > SLOP || fine.length < 4) return true;
    const [p, q] = [fine[(i + fine.length - 1) % fine.length]!, fine[(i + 1) % fine.length]!];
    const into = Math.abs(turnOf(dirOf(p), dirOf(e))) < Math.abs(turnOf(dirOf(e), dirOf(q))) ? p : q;
    into.long += e.long;
    if (into === p) into.b = e.b;
    else into.a = e.a;
    return false;
  });
  let floor = area2(rim.map((e) => e.a));
  // 굽은 벽: 현과 호 사이의 넓이. 왼쪽으로 꺾여 가면 방이 부푼 것이다
  rim.forEach((e, i) => {
    if (!e.bad || !e.k || e.k <= 1) return;
    const [p, q] = [rim[(i + rim.length - 1) % rim.length]!, rim[(i + 1) % rim.length]!];
    const turn = (p.bad ? turnOf(dirOf(p), dirOf(e)) : 0) + (q.bad ? turnOf(dirOf(e), dirOf(q)) : 0);
    floor += (Math.sign(turn) * far(e.a, e.b) ** 2 * sweepOf(e.k)) / 12;
  });
  // 앞뒤가 모두 이 방인 트인 데: 벽의 두께만큼의 바닥이 방에서 빠져 있다
  for (const e of edges) {
    if (e.hole?.kind !== 'open' || e.bad || e.thru !== undefined) continue;
    // 얕게 엇갈린 선에서 한 트인 데의 한 면이 두 토막으로 나뉘기도 한다(830차): 토막마다 칸막이의 끝을 거듭 세지 않는다
    const all = edges.filter((x) => x.hole === e.hole && !x.bad);
    const [one, two] = [1, -1].map((k) => all.filter((x) => k * dot(dirOf(x), dirOf(e)) > 0.9)) as [Edge[], Edge[]];
    const other = two[0];
    if (!other) continue;
    for (const x of [...one, ...two]) x.thru = 0;
    e.thru = Math.abs(cross(dirOf(e), sub(mid(other.a, other.b), e.a)));
    const [l, m] = [one, two].map((g) => g.reduce((n, x) => n + x.long, 0)) as [number, number];
    floor += (e.thru * (l + m)) / 2;
  }
  const loops: Loop[] = [{ edges, turns: edges.map((e, i) => ((f) => ((t) => (Math.abs(t) < (e.bad && f.bad ? CURVE : BEND) ? 0 : t))(turnOf(dirOf(e), dirOf(f))))(edges[(i + 1) % edges.length]!)) }];
  for (const l of room.inner) {
    // 50 × 50 mm보다 작은 것은 기둥이 아니라 읽은 선의 부스러기다
    if (Math.abs(area2(l)) < 2500) continue;
    floor -= Math.abs(area2(l));
    // 방은 왼쪽에 있어야 한다: 안에 선 것은 시계 방향으로 돈다
    const ring = area2(l) > 0 ? [...l].reverse() : l;
    const sides = ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length]! })).filter((e) => far(e.a, e.b) > 0.5);
    const turns = sides.map((e, i) => turnOf(dirOf(e), dirOf(sides[(i + 1) % sides.length]!)));
    const own = sides.map((e, i): Edge => {
      // 둥근 기둥: 35°보다 덜 꺾여 이어지는 변은 호의 현이다
      const [p, q] = [Math.abs(turns[(i + turns.length - 1) % turns.length]!), Math.abs(turns[i]!)];
      const t = p < ROUND && q < ROUND ? (p + q) / 2 : 0;
      if (t > 1e-3) floor -= (far(e.a, e.b) ** 2 * t) / 12;
      return { ...e, long: far(e.a, e.b) * (t > 1e-3 ? t / 2 / Math.sin(t / 2) : 1), hole: null, bad: t > 1e-3, isle: true, wall: -1, side: 'in' };
    });
    loops.push({ edges: own, turns: turns.map((t) => (Math.abs(t) < ROUND ? 0 : t)) });
  }
  return { floor, loops };
}

/** 토막마다 몇째 벽인지 적는다. lines = 벽마다 둘레를 따라간 점들과 바라보는 쪽(elev/walls.ts). 귀에 선 기둥의 면은 두 벽의 것이라 나란한 벽의 것으로 본다 */
export function walled(loop: Loop, walls: readonly { line: readonly Vec2[]; look: Vec2 }[]): void {
  for (const e of loop.edges) {
    const [m, u] = [mid(e.a, e.b), dirOf(e)];
    const near = walls.map((w, i) => ({ i, d: w.line.slice(1).reduce((n, p, k) => Math.min(n, toSeg(m, w.line[k]!, p).d), Infinity), turn: Math.abs(dot(u, w.look)) }));
    const least = near.reduce((n, x) => Math.min(n, x.d), Infinity);
    if (least < 4 * SLOP) e.wall = near.filter((x) => x.d < least + 1).reduce((a, b) => (b.turn < a.turn ? b : a)).i;
  }
}

// --- 바깥에 닿는 벽 ---------------------------------------------------------------------------

/** 벽의 뒤에서 만날 면 하나: 방의 둘레면 'in', 건물의 겉이면 'out', 방으로 읽지 않은 빈 데나 바깥일 수 있는 방이면 '?' */
export interface Back {
  a: Vec2;
  b: Vec2;
  as: Side;
  /** 몇째 방의 둘레인지 */
  room?: number;
}
/** 면들을 담은 상자 나무 */
export interface Backs {
  list: readonly Back[];
  tree: BoxTree;
}
export const backsOf = (list: readonly Back[]): Backs => ({ list, tree: boxTree(list.length, (i) => boundsOf([list[i]!.a, list[i]!.b])) });
/** 몇째 방의 토막마다 벽의 너머가 바깥인지 적는다. 한 토막의 일부만 바깥이면 거기서 나눈다 */
export function sided(loop: Loop, backs: Backs, room: number): Loop {
  const edges: Edge[] = [];
  const turns: number[] = [];
  loop.edges.forEach((e, n) => {
    const b = boundsOf([e.a, e.b]);
    const near = e.isle ? [] : climb(backs.tree, (x0, y0, x1, y1) => x0 <= b.maxX + THICK && x1 >= b.minX - THICK && y0 <= b.maxY + THICK && y1 >= b.minY - THICK, Infinity)!.map((i) => backs.list[i]!);
    const parts = e.isle ? [{ ...e, side: 'in' as Side }] : split(e, near, room);
    // 나뉜 토막마다 칸막이의 끝을 거듭 세지 않는다
    for (const x of parts.slice(1)) if (x.thru) x.thru = 0;
    edges.push(...parts);
    turns.push(...parts.slice(1).map(() => 0), loop.turns[n]!);
  });
  // 벽에 붙은 기둥의 옆면처럼 뒤가 멀거나 이 방인 토막은, 같은 벽의 나머지가 모두 같으면 그것을 따른다. 따를 것이 없으면 방 안으로 나온 짧은 벽의 두 면이다
  for (const e of edges) {
    if (e.ask || (e.side !== '?' && !e.back)) continue;
    const known = new Set(edges.filter((x) => x.wall === e.wall && !x.back && (x.ask || x.side !== '?')).map((x) => x.side));
    if (e.wall >= 0 && known.size === 1) e.side = [...known][0]!;
    else if (e.back) e.side = 'in';
  }
  // 방 안으로 나온 짧은 벽의 끝: 이 방을 등진 두 면 사이에 잇달아 놓인 짧은 토막들이다
  const n = edges.length;
  edges.forEach((e, i) => {
    if (!e.back) return;
    const run: Edge[] = [];
    for (let k = 1; k < n && edges[(i + k) % n]!.side === '?' && !edges[(i + k) % n]!.ask; k++) run.push(edges[(i + k) % n]!);
    if (run.length && run.reduce((l, x) => l + x.long, 0) <= THICK && edges[(i + run.length + 1) % n]!.back) for (const x of run) x.side = 'in';
  });
  return { edges, turns };
}
function split(e: Edge, backs: readonly Back[], me: number): Edge[] {
  const u = dirOf(e);
  const l = far(e.a, e.b);
  // 방은 왼쪽: 벽의 속은 오른쪽이다
  const spans = backs.flatMap(({ a, b, as, room }) => {
    const [p, q] = [sub(a, e.a), sub(b, e.a)];
    const [s0, s1, d0, d1] = [dot(u, p), dot(u, q), -cross(u, p), -cross(u, q)];
    const most = e.bad ? 0.5 : 0.05;
    if (Math.abs(d1 - d0) > most * Math.abs(s1 - s0) || Math.min(d0, d1) < 10 || Math.min(d0, d1) > THICK) return [];
    const [lo, hi] = [Math.max(0, Math.min(s0, s1)), Math.min(l, Math.max(s0, s1))];
    return hi - lo > 1 ? [{ lo, hi, d: (d0 + d1) / 2, as: room === me ? ('own' as const) : as }] : [];
  });
  // 1 mm보다 가까운 두 자리는 하나다: 토막을 버리면 길이가 준다
  const cuts = [0, ...spans.flatMap((s) => [s.lo, s.hi]).sort((a, b) => a - b).reduce<number[]>((m, c) => (c - (m.at(-1) ?? 0) < 1 || l - c < 1 ? m : [...m, c]), []), l];
  let list = cuts.slice(1).map((hi, i) => {
    const lo = cuts[i]!;
    const near = spans.filter((s) => s.lo <= lo + 1 && s.hi >= hi - 1).reduce<(typeof spans)[number] | null>((m, s) => (!m || s.d < m.d ? s : m), null);
    return { lo, hi, as: near?.as ?? null };
  });
  // 뒤에 다른 벽이 와 붙은 데(벽의 두께만큼)는 옆의 것을 따른다. 한쪽이라도 바깥이면 바깥이다
  list = list.map((x, i) => {
    if (x.as || x.hi - x.lo > THICK) return x;
    const [p, q] = [list.slice(0, i).reverse().find((y) => y.as)?.as, list.slice(i + 1).find((y) => y.as)?.as];
    return { ...x, as: p === 'out' || q === 'out' ? 'out' : (p ?? q ?? null) };
  });
  const out: Edge[] = [];
  const of = (s: number): Vec2 => ({ x: e.a.x + u.x * s, y: e.a.y + u.y * s });
  for (const x of list) {
    const last = out.at(-1);
    const back = x.as === 'own';
    const as = x.as === 'own' ? '?' : (x.as ?? '?');
    const ask = x.as === '?';
    const long = ((x.hi - x.lo) / l) * e.long;
    if (last && last.side === as && !!last.ask === ask && !!last.back === back) [last.b, last.long] = [of(x.hi), last.long + long];
    else out.push({ ...e, a: of(x.lo), b: of(x.hi), long, side: as, ...(ask ? { ask: true as const } : {}), ...(back ? { back: true as const } : {}) });
  }
  return out;
}

// --- 바르는 것 ----------------------------------------------------------------------------------

/** 양을 내는 법: 1 m²에 드는 양으로 · 켜의 두께로 부피를 · 넓이로 */
export type How = 'per' | 'vol' | 'area';
export interface Coat {
  id: string;
  name: string;
  how: How;
  plies: number | null;
  /** 켜 하나의 두께(mm) */
  t: number | null;
  /** 한 켜가 1 m²에 드는 양과 그 단위 */
  per: number | null;
  unit: string;
  waste: number | null;
  /** 구석과 드레인에 덧바름: 두 면에 걸친 온 폭, 드레인 하나에 덧바르는 네모의 한 변(mm), 덧바르는 켜의 수 */
  laps: boolean;
  lap: number | null;
  drain: number | null;
  more: number | null;
  /** 밖으로 튀어나온 모서리에도 */
  corners: boolean;
  /** 문턱을 타고 오름 */
  sills: boolean;
  /** 문과 창의 안쪽 면과 그 깊이(mm) */
  jamb: boolean;
  deep: number | null;
}
export type Lack = 'plies' | 't' | 'per' | 'unit' | 'waste' | 'lap' | 'drain' | 'more' | 'deep';
/** 셈하려면 더 넣을 것 */
export const lacksOf = (c: Coat): Lack[] => [
  ...(c.plies === null ? ['plies' as const] : []),
  ...(c.how === 'vol' && c.t === null ? ['t' as const] : []),
  ...(c.how === 'per' && c.per === null ? ['per' as const] : []),
  ...(c.how === 'per' && !c.unit ? ['unit' as const] : []),
  ...(c.waste === null ? ['waste' as const] : []),
  ...(c.laps ? (['lap', 'drain', 'more'] as const).filter((k) => c[k] === null) : []),
  ...(c.jamb && c.deep === null ? ['deep' as const] : []),
];
/** 이름의 말이 같은 방들에서 어디에 바르는지 */
export interface Put {
  coat: string;
  key: string;
  floor: boolean;
  ceil: boolean;
  /** 벽: 바르지 않음 · 바닥에서 h까지 · 천장까지 */
  wall: '' | 'high' | 'full';
  h: number | null;
  /** 바깥에 닿는 벽만 */
  out: boolean;
  /** 문턱의 높이(mm) */
  sill: number | null;
}
/** 벽 하나에 사람이 정한 것: 바르지 않음 · 바름 · 이 높이까지 */
export type WallSet = 'off' | 'on' | number;

export interface Got {
  /** mm² */
  floor: number;
  ceil: number;
  wall: number;
  jamb: number;
  /** mm: 바닥과 벽 · 안으로 꺾인 구석 · 밖으로 튀어나온 모서리 · 천장과 벽 */
  foot: number;
  inner: number;
  outer: number;
  head: number;
  /** 드레인의 수. 모르면 null */
  drains: number | null;
  /** 높이나 갈래를 모르는 개구부들과, 그래서 더 들 수 있는 넓이(mm²) */
  dark: { holes: Hole[]; most: number };
  /** 바깥인지 몰라 더하지 않은 벽들 */
  unsure: { walls: number[]; long: number };
  /** 벽마다 바른 높이(그림에 적는다) */
  highs: { edge: Edge; h: number }[];
  /** 둘레의 토막마다의 몫: 꺾인 구석은 앞 토막의 것이다. 두 판을 견줄 때 쓴다(833차) */
  own: ({ edge: Edge } & Pick<Got, 'wall' | 'jamb' | 'foot' | 'head' | 'inner' | 'outer'>)[];
}
export type RoomLack = 'h' | 'tall' | 'sill';
type Bit = readonly [number, number];
const length = (l: readonly Bit[]): number => l.reduce((n, [a, b]) => n + b - a, 0);
const both = (p: readonly Bit[], q: readonly Bit[]): number => p.reduce((n, [a, b]) => n + q.reduce((m, [c, d]) => m + Math.max(0, Math.min(b, d) - Math.max(a, c)), 0), 0);

/** 방 하나에 바르는 것 하나. 높이가 비었으면 무엇이 비었는지 */
export function coatRoom(f: Faces, tall: number | null, c: Coat, put: Put, gapOf: (h: Hole) => Gap, drains: number | null, wallSet: (wall: number) => WallSet | null = () => null): Got | RoomLack[] {
  const edges = f.loops.flatMap((l) => l.edges);
  const climbs = put.wall !== '' || edges.some((e) => e.wall >= 0 && typeof wallSet(e.wall) === 'number');
  const lacks: RoomLack[] = [];
  if (put.wall === 'high' && put.h === null) lacks.push('h');
  if (put.wall === 'full' && tall === null) lacks.push('tall');
  if (climbs && c.sills && put.sill === null && edges.some((e) => e.hole && e.thru === undefined && gapOf(e.hole).low)) lacks.push('sill');
  if (lacks.length) return lacks;
  const most = tall ?? Infinity;
  const common = put.wall === 'full' ? tall! : put.wall === 'high' ? Math.min(put.h!, most) : 0;
  const sill = c.sills ? (put.sill ?? 0) : 0;
  const out: Got = { floor: put.floor ? f.floor : 0, ceil: put.ceil ? f.floor : 0, wall: 0, jamb: 0, foot: 0, inner: 0, outer: 0, head: 0, drains, dark: { holes: [], most: 0 }, unsure: { walls: [], long: 0 }, highs: [], own: [] };
  for (const { edges: list, turns } of f.loops) {
    /** 토막마다 발린 높이의 구간들 */
    const shares = list.map((edge): Got['own'][number] => ({ edge, wall: 0, jamb: 0, foot: 0, head: 0, inner: 0, outer: 0 }));
    out.own.push(...shares);
    const give = (i: number, k: 'wall' | 'jamb' | 'foot' | 'head' | 'inner' | 'outer', v: number): void => void ((out[k] += v), (shares[i]![k] += v));
    const bits = list.map((e, i): Bit[] => {
      const own = e.wall >= 0 ? wallSet(e.wall) : null;
      let H = own === 'off' ? 0 : typeof own === 'number' ? Math.min(own, most) : common;
      if (put.out && own === null && H > 0 && e.side !== 'out') {
        if (e.side === '?') ((out.unsure.long += e.long), !out.unsure.walls.includes(e.wall) && out.unsure.walls.push(e.wall));
        H = 0;
      }
      if (H <= 0) return [];
      if (!e.hole) return (out.highs.push({ edge: e, h: H }), [[0, H]]);
      const g = gapOf(e.hole);
      // 방 안의 칸막이 사이에는 문턱이 없다
      const lo = g.low ? (g.z0 === null ? null : g.z0 + (e.thru === undefined ? sill : 0)) : g.z0;
      // 창대가 바르는 높이보다 높으면 창의 높이를 몰라도 된다
      const sure: Bit[] = lo === null ? [] : lo >= H ? [[0, H]] : [...(lo > 0 ? [[0, lo] as Bit] : []), ...(g.z1 !== null && g.z1 < H ? [[Math.max(lo, g.z1), H] as Bit] : [])];
      // 칸막이의 끝의 두 면과 네 모서리. 트인 높이를 몰라도 바르는 높이까지는 선 벽이다
      if (e.thru) {
        const top = Math.min(H, g.z1 ?? H);
        give(i, 'wall', 2 * e.thru * top);
        give(i, 'outer', 4 * top);
        if (put.floor) give(i, 'foot', 2 * e.thru);
        if (put.ceil && tall !== null && top > tall - TINY) give(i, 'head', 2 * e.thru);
      }
      if (lo === null || (lo < H && g.z1 === null)) {
        if (!out.dark.holes.includes(e.hole)) out.dark.holes.push(e.hole);
        out.dark.most += e.long * (H - length(sure));
      } else if (lo < H && c.jamb && c.deep !== null && e.thru === undefined) {
        // 옆의 두 면과, 바른 높이 안의 윗면과 아랫면. 문이면 문간의 바닥을 바닥과 함께
        // 둘레에서 잇달아 나뉜 한 개구부의 옆면은 한 번만
        const again = list.length > 1 && list[(i + list.length - 1) % list.length]!.hole === e.hole;
        give(i, 'jamb', c.deep * ((again ? 0 : 2 * (Math.min(H, g.z1!) - lo)) + (g.z1! <= H ? e.long : 0) + (!g.low || put.floor ? e.long : 0)));
      }
      return sure;
    });
    list.forEach((e, i) => {
      const b = bits[i]!;
      give(i, 'wall', e.long * length(b));
      if (put.floor && b.some(([a]) => a < TINY)) give(i, 'foot', e.long);
      if (put.ceil && tall !== null && b.some(([, z]) => z > tall - TINY)) give(i, 'head', e.long);
      const turn = turns[i]!;
      if (turn) give(i, turn > 0 ? 'inner' : 'outer', both(b, bits[(i + 1) % list.length]!));
    });
  }
  return out;
}

// --- 더하기 --------------------------------------------------------------------------------------

export interface Sum {
  /** mm² */
  net: number;
  lap: number;
  /** 시키는 양: 넣은 단위 · m³ · m². 빈 값이 있으면 null */
  qty: number | null;
}
export const unitOf = (c: Coat): string => (c.how === 'per' ? c.unit : c.how === 'vol' ? 'm³' : 'm²');
/** 덧바르는 넓이(mm²): 구석의 길이 × 온 폭과 드레인마다의 네모, 덧바르는 켜마다 */
export const lapOf = (c: Coat, g: Pick<Got, 'foot' | 'inner' | 'outer' | 'head' | 'drains'>): number => (c.laps && c.lap !== null && c.more !== null ? c.more * ((g.foot + g.head + g.inner + (c.corners ? g.outer : 0)) * c.lap + (g.drains ?? 0) * (c.drain ?? 0) ** 2) : 0);
export const netOf = (g: Pick<Got, 'floor' | 'ceil' | 'wall' | 'jamb'>): number => g.floor + g.ceil + g.wall + g.jamb;
export function sumOf(c: Coat, list: readonly Got[]): Sum {
  const [net, lap] = [list.reduce((n, g) => n + netOf(g), 0), list.reduce((n, g) => n + lapOf(c, g), 0)];
  if (lacksOf(c).length) return { net, lap, qty: null };
  const all = ((net * c.plies! + lap) * (1 + c.waste! / 100)) / 1e6;
  return { net, lap, qty: c.how === 'per' ? all * c.per! : c.how === 'vol' ? (all * c.t!) / 1000 : all };
}
/** 시키는 양은 0.01까지 올린다. 셈의 끝자리로 늘지 않게 */
export const upTo = (v: number): number => Math.ceil(v * 100 - 1e-6 * Math.max(1, v)) / 100;
