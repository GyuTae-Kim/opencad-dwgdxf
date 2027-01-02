/**
 * 평면 치수(PLANDIM — 802차)가 재는 것을 읽는다: 벽의 바깥 둘레, 문과 창의 자리, 방. 화면을 모른다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다.
 *  - 모두 평면에 나란하게 돌리고 mm로 바꾼 좌표에서 셈한다(Frame). 재는 점은 그린 선의 끝점 그대로다
 *  - 벽: 고른 도면층의 곧은 선. 문 · 창 · 축의 도면층이나 블록에 든 것은 벽이 아니다. 문이 도는 호와 그 문짝도 아니다
 *  - 개구부: 벽의 나란한 두 면이 한자리에서 끝나고(벽 끝), 그 앞의 마주 본 벽 끝이나 가로지른 벽까지의 사이. 벽 끝이 없어도 창의 줄이 두 벽 사이를 끝에서 끝까지 이으면 개구부다.
 *    창 블록의 끝이 아니라 벽이 끊긴 자리를 잰다
 *  - 바깥 둘레: 벽과 개구부를 막은 선으로 나눈 평면의 바깥 고리. 겹쳐 그린 벽도 겉만 남는다
 *  - 읽지 못한 것은 그 자리와 함께 답한다: 굽은 벽, 열린 선, 해치로만 그린 벽, 벽이 끊기지 않은 창, 문도 창도 없이 넓게 트인 데
 * 일의 양: 벽의 선마다 그 곁의 것만 상자 나무로 찾는다. 둘레는 면을 나누는 셈(hatch/graph.ts) 한 번이다
 */
import type { Vec2 } from '../../core/model';
import { type Curve, pieceToCurve } from '../hatch/curves';
import { type Says, isBeamName, saysOf } from '../hatch/doorways';
import { type Graph, arrange, buildGraph, pointInRing, signedArea } from '../hatch/graph';
import { type BoxTree, boxTree, climb } from '../pdfsnap';
import { type Bend, type Ink, type Stroke, isAxisName } from './axes';
import { type CurvedWall, type Lid, curvedWalls, finer, isRound, ovalLids, roundLids, roundSpots } from './rounds';

/** 도면 좌표와 셈하는 좌표(평면에 나란하고 mm) 사이 */
export interface Frame {
  o: Vec2;
  angle: number;
  c: number;
  s: number;
  mm: number;
}
export const frameAt = (o: Vec2, angle: number, mm: number): Frame => ({ o, angle, c: angle ? Math.cos(angle) : 1, s: angle ? Math.sin(angle) : 0, mm });
export const toPlan = ({ o, c, s, mm }: Frame, p: Vec2): Vec2 => ((x, y) => ({ x: (x * c + y * s) * mm, y: (y * c - x * s) * mm }))(p.x - o.x, p.y - o.y);
export const toDrawing = ({ o, c, s, mm }: Frame, p: Vec2): Vec2 => ({ x: o.x + (p.x * c - p.y * s) / mm, y: o.y + (p.x * s + p.y * c) / mm });

/** 벽의 선 하나. at = ink.strokes의 차례 */
export interface Wall {
  a: Vec2;
  b: Vec2;
  at: number;
}
export type OpeningKind = 'window' | 'door' | 'open';
export interface Gap {
  kind: OpeningKind;
  /** 벽이 끊긴 자리의 네 귀: 한쪽 끝의 두 면, 다른 끝의 두 면 */
  p: [Vec2, Vec2];
  q: [Vec2, Vec2];
  w: number;
  /** 문도 창도 없이 LIMIT보다 넓게 트였다 */
  wide: boolean;
  /** 이름도 그림도 문인지 창인지 말하지 않는다: 벽의 두 면을 막은 줄이 없는, 이름이 창호뿐인 줄(미서기문도 이렇게 그린다 — 816차) */
  vague?: true;
  /** 이름 없이 벽의 두 면을 이은 줄뿐이고 그 속에 유리의 줄이 없다: 기둥과 기둥 사이면 보일 수도 있다(819차) */
  bare?: true;
  /** 문으로 본 까닭이 다른 개구부의 문짝뿐이다(824차): 옆벽의 열린 문짝이 벽 끝과 맞은편 벽 사이를 메워, 거기에 문이 있는지 트인 데인지 도면이 말하지 않는다. vague와 함께 온다 */
  lent?: true;
}
/** curve = 반지름을 재는 굽은 벽, oval = 타원이나 스플라인이라 반지름이 하나가 아닌 벽(809차) */
export type Why = 'curve' | 'oval' | 'loose' | 'hatch' | 'window' | 'wide';
export interface Doubt {
  why: Why;
  at: Vec2;
  /** 벽이 끊기지 않은 창의 폭(mm) */
  w?: number;
}
/** 둘레의 변. gap = 개구부의 차례, bad = 읽지 못한 벽 */
export interface Edge {
  a: Vec2;
  b: Vec2;
  gap: number;
  bad: boolean;
}
/** 굽은 벽을 편 토막 하나(820차). k = 토막의 길이에 곱하면 휜 길이, lid = 막은 개구부의 차례(벽이면 -1) */
export interface Bow {
  a: Vec2;
  b: Vec2;
  k: number;
  lid: number;
}
export interface PlanRoom {
  /** 방의 둘레와, 그 안에 선 벽들의 둘레 */
  edges: Edge[];
  ring: Vec2[];
  area: number;
}
export interface PlanRead {
  frame: Frame;
  walls: Wall[];
  tree: BoxTree;
  gaps: Gap[];
  /** 건물마다의 변들. 홀로 선 기둥은 뺀다 */
  rims: Edge[][];
  posts: number;
  rooms: PlanRoom[];
  doubts: Doubt[];
  /** 굽은 벽들(도면 좌표) */
  curved: CurvedWall[];
  /** 벽 끝마다의 두 면과, 굽은 벽을 편 토막들(벽의 물량이 면을 닫는 데 쓴다 — 816차) */
  ends: [Vec2, Vec2][];
  bent: Bow[];
  /** 굽은 벽의 개구부들(820차). bent의 lid가 가리킨다 */
  lids: { ends: [Vec2, Vec2]; at: Vec2; w: number; glass: boolean }[];
  /** 문이 도는 호의 가운데들 */
  hinges: Vec2[];
}

/** 벽으로 보는 두께(mm) */
const [THIN, THICK] = [30, 650];
/** 문도 창도 그려지지 않은 자리를 개구부로 보는 한도: 마주 본 벽 끝 사이, 벽 끝에서 옆벽까지(방 면적표의 어림과 같은 1.3 m) */
const [LIMIT, NEAR] = [3000, 1300];
/** 문과 창이 그려진 자리의 한도 */
const FAR = 15_000;
/** 가장 좁은 개구부 */
const LEAST = 100;
/** 한자리로 보는 거리. 벽의 두 면이 저마다 어긋난 것은 SLIP까지 */
export const SAME = 3;
/** 벽 물량이 기둥의 겉을 벽의 선과 함께 넣을 때의 도면층(wallqty/read.ts). 문짝으로 보지 않는다 */
export const POST = '\u0001post';
export const SLIP = 5;

const dist = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);
const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
const minus = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
const unitOf = (d: Vec2): Vec2 => ((l) => ({ x: d.x / l, y: d.y / l }))(Math.hypot(d.x, d.y) || 1);

/** 이름들이 말하는 문 · 창 */
const saysIn = (() => {
  const known = new Map<string, Says>();
  return (names: readonly string[]): Says => {
    for (const n of names) {
      let s = known.get(n);
      if (s === undefined) known.set(n, (s = saysOf(n)));
      if (s) return s;
    }
    return null;
  };
})();
/** 그 선의 도면층이나 블록의 이름이 말하는 문 · 창 */
export const said = (x: Pick<Stroke, 'layer' | 'names'>): Says => saysIn([...x.names, x.layer]);
/** 보의 도면층이나 블록에 든 선은 벽을 막은 유리가 아니다(819차) */
const isBeam = (x: Pick<Stroke, 'layer' | 'names'>): boolean => !said(x) && [...x.names, x.layer].some((n) => ((b) => (b === undefined ? (beams.set(n, isBeamName(n)), beams.get(n)!) : b))(beams.get(n)));
const beams = new Map<string, boolean>();
const isAxis = (x: Pick<Stroke, 'layer' | 'names'>): boolean => isAxisName(x.layer) || x.names.some(isAxisName);

/** 벽의 선들이 가장 많이 놓인 방향(-45° ~ 45°) */
export function leadAngle(lines: readonly { a: Vec2; b: Vec2 }[]): number {
  const quarter = Math.PI / 2;
  const bins = new Map<number, { l: number; best: number; a: number }>();
  for (const { a, b } of lines) {
    const l = dist(a, b);
    if (!(l > 0)) continue;
    const t = Math.atan2(b.y - a.y, b.x - a.x);
    const turn = t - Math.round(t / quarter) * quarter;
    const k = Math.round(turn / 0.01);
    const had = bins.get(k) ?? { l: 0, best: 0, a: 0 };
    had.l += l;
    if (l > had.best) [had.best, had.a] = [l, turn];
    bins.set(k, had);
  }
  // 칸의 경계에 걸친 방향은 이웃 칸과 함께 센다
  let top: { sum: number; a: number } = { sum: 0, a: 0 };
  for (const [k, v] of bins) {
    const sum = v.l + (bins.get(k - 1)?.l ?? 0) + (bins.get(k + 1)?.l ?? 0);
    if (sum > top.sum * 1.0001) top = { sum, a: v.a };
  }
  return Math.abs(top.a) < 1e-9 ? 0 : top.a;
}

/** 한 줄에 놓인 벽 면. v = 그 줄의 자리, u = 줄을 따라 */
interface Run {
  v: number;
  u0: number;
  u1: number;
}
/** 벽 끝: 나란한 면들이 한자리에서 끝났다. dir = 벽이 없는 쪽 */
interface End {
  u: number;
  dir: 1 | -1;
  lo: number;
  hi: number;
  /** 벽의 길이. 기둥과 가른다 */
  len: number;
  /** 두 면(lo, hi)마다의 길이 */
  long: [number, number];
  /** 두 면이 저마다 끝난 자리. 두께보다 짧고(두 문 사이의 벽을 옆에서 본 것) 4.5 mm 넘게 어긋난 것에만 쓴다. 덜 어긋난 것은 가운데로 모아야 벽의 끝과 한 점이 된다: 길이 100 mm의 옆면은 0.5 mm만 비껴도 줄의 방향이 0.5° 기울어, 550 mm 떨어진 두 끝을 한 자리로 보면 마구리가 벽의 면을 5 mm 가로질렀다(833차) */
  at: [number, number];
}

/** 방향이 같은 벽들. e = 줄의 방향 */
class Course {
  readonly runs: Run[] = [];
  readonly ends: End[] = [];
  constructor(
    readonly e: Vec2,
    walls: readonly Wall[],
  ) {
    const rows = walls.map(({ a, b }) => ((p, q) => ({ v: (p.y + q.y) / 2, u0: Math.min(p.x, q.x), u1: Math.max(p.x, q.x) }))(this.into(a), this.into(b))).sort((p, q) => p.v - q.v);
    for (let i = 0; i < rows.length; ) {
      const row = [rows[i++]!];
      while (i < rows.length && rows[i]!.v - row[0]!.v <= 1) row.push(rows[i++]!);
      row.sort((p, q) => p.u0 - q.u0);
      let now: Run | null = null;
      for (const r of row) {
        if (now && r.u0 <= now.u1 + SAME) now.u1 = Math.max(now.u1, r.u1);
        else this.runs.push((now = { ...r }));
      }
    }
  }
  into = (p: Vec2): Vec2 => ({ x: p.x * this.e.x + p.y * this.e.y, y: p.y * this.e.x - p.x * this.e.y });
  out = (u: number, v: number): Vec2 => ({ x: u * this.e.x - v * this.e.y, y: u * this.e.y + v * this.e.x });

  /** 벽 끝들을 찾는다. met = 그 자리에 두 줄을 잇는 것: cap 마구리, wall 다른 벽에 붙었다(그 벽의 면이나 T자로 이어 그린 두 귀), null 아무것도 없다 */
  settle(met: (u: number, lo: number, hi: number) => 'cap' | 'wall' | null, capped: (u: number, lo: number, hi: number, low: boolean) => number | null): void {
    const tips = this.runs.flatMap((r) => [{ u: r.u0, dir: -1 as const, r }, { u: r.u1, dir: 1 as const, r }]).sort((p, q) => p.dir - q.dir || p.u - q.u);
    for (let i = 0; i < tips.length; ) {
      const row = [tips[i++]!];
      // 도면의 다른 데서 조금 먼저 끝난 줄이 짝을 가르지 않게(816차), 이어진 것을 모두 모은 뒤 곁의 것끼리만 견준다
      while (i < tips.length && tips[i]!.dir === row[0]!.dir && tips[i]!.u - tips[i - 1]!.u <= SLIP) row.push(tips[i++]!);
      row.sort((p, q) => p.r.v - q.r.v);
      const left = new Set(row);
      for (const [k, t0] of row.entries()) {
        if (!left.has(t0)) continue;
        let own = [t0];
        for (let m = k + 1; m < row.length && row[m]!.r.v - t0.r.v <= THICK; m++) if (left.has(row[m]!) && Math.abs(row[m]!.u - t0.u) <= SLIP) own.push(row[m]!);
        // 나란히 끝난 벽이 가까이 둘이면 마구리로 가른다
        const cut = own.length > 2 ? own.findIndex((t, m) => m > 0 && met(t.u, own[m - 1]!.r.v, t.r.v) !== 'cap') : -1;
        if (cut > 0 && own.some((t, m) => m > 0 && met(t.u, own[m - 1]!.r.v, t.r.v) === 'cap')) {
          own = own.slice(0, cut);
        }
        for (const t of own) left.delete(t);
        // 옆벽의 창 옆면도 그 벽의 면과 가지런히 끝난다(816차): 벽 두께만 한 짧은 줄은 긴 두 줄이 있으면 벽의 면이 아니다
        const faces = own.length > 2 ? own.filter((t) => t.r.u1 - t.r.u0 > THICK) : own;
        if (faces.length === 2) own = faces;
        let [lo, hi] = [own[0]!.r.v, own.at(-1)!.r.v];
        if (hi - lo < THIN || met(own[0]!.u, lo, hi) === 'wall') continue;
        let long = [own[0]!, own.at(-1)!].map(({ r }) => r.u1 - r.u0) as [number, number];
        let at: End['at'] = [own[0]!.u, own.at(-1)!.u];
        // 구석에 붙은 개구부의 옆면과 옆벽의 개구부의 옆면이 한자리에서 끝나면 두 벽을 합친 두께처럼 보인다(830차): 긴 면에서 시작해 중간에 끝난 마구리가 있으면 거기까지가 이 벽이다
        if (Math.min(...long) <= THICK && Math.max(...long) > THICK) {
          const low = long[0] > long[1];
          const v = capped(own[0]!.u, lo, hi, low);
          if (v !== null) [lo, hi, long, at] = [low ? lo : v, low ? v : hi, [Math.max(...long), Math.max(...long)], low ? [at[0], at[0]] : [at[1], at[1]]];
        }
        this.ends.push({ u: own.reduce((s, t) => s + t.u, 0) / own.length, dir: own[0]!.dir, lo, hi, len: Math.min(...long), long, at });
      }
    }
  }
}

function coursesOf(walls: readonly Wall[]): Course[] {
  type Group = { e: Vec2; own: Wall[] };
  const groups = new Map<number, Group[]>();
  const all: Group[] = [];
  const long = [...walls].sort((p, q) => dist(q.a, q.b) - dist(p.a, p.b));
  const bins = Math.round(Math.PI / 0.004);
  for (const w of long) {
    const d = minus(w.b, w.a);
    const l = Math.hypot(d.x, d.y);
    const t = ((Math.atan2(d.y, d.x) % Math.PI) + Math.PI) % Math.PI;
    const k = Math.round(t / 0.004) % bins;
    // 한 칸에 방향이 둘일 수 있다(825차): 0.1° ~ 0.2° 어긋난 두 벽을 한 방향으로 보면 개구부의 자리가 벽 길이의 0.3 %까지 밀려, 창 하나가 두 자리로 읽혔다.
    // 가장 가까운 방향에 넣는다. 짧은 것은 끝점이 조금 옮겨진 것이라 방향을 덜 믿는다
    const off = (g: Group): number => Math.abs(cross(g.e, d));
    const near = [k, (k + 1) % bins, (k + bins - 1) % bins].flatMap((q) => groups.get(q) ?? []).reduce<Group | null>((m, g) => (off(g) <= Math.max(0.002 * l, Math.min(1.5, 0.02 * l)) && (!m || off(g) < off(m)) ? g : m), null);
    if (near) near.own.push(w);
    else {
      // 거의 가로거나 세로면 꼭 그 방향으로: 벽 둘의 각이 끝자리만 다르다
      const e = { x: d.x / l, y: d.y / l };
      const flat = Math.abs(e.y) < 1e-6 ? { x: 1, y: 0 } : Math.abs(e.x) < 1e-6 ? { x: 0, y: 1 } : e;
      const made = { e: flat, own: [w] };
      all.push(made);
      groups.set(k, [...(groups.get(k) ?? []), made]);
    }
  }
  return all.map(({ e, own }) => new Course(e, own));
}

/** 문이 도는 호: 가운데(경첩)와 두 끝 */
interface Swing {
  c: Vec2;
  r: number;
  tips: [Vec2, Vec2];
}
/**
 * 문짝 하나는 한 문의 것이다(824차): 벽이 만난 귀에 붙은 문을 열어 그리면, 그 문짝이 옆벽의 끝과 맞은편 벽 사이를 메워 거기에 닫힌 문을 그린 것과 선이 같다.
 * 호가 모두 다른 문의 것이면 문인지 트인 데인지 모른다. 어느 쪽에도 문짝이 없어 한 호를 두 자리가 나눠 가지면 둘 다 모른다
 */
function borrowed(claims: readonly { g: Gap; own: readonly Swing[]; may: readonly Swing[] }[]): void {
  const all = near(claims.flatMap((x) => [...x.own.map((s) => ({ s, x, own: true })), ...x.may.map((s) => ({ s, x, own: false }))]), (o) => o.s.c, 10);
  /** 겹쳐 두 번 그린 호는 하나다 */
  const same = (a: Swing, b: Swing): boolean => a === b || (dist(a.c, b.c) < 5 && Math.abs(a.r - b.r) < 5 && [b.tips, [b.tips[1], b.tips[0]] as const].some(([p, q]) => dist(a.tips[0], p) < 20 && dist(a.tips[1], q) < 20));
  const users = (s: Swing): { x: (typeof claims)[number]; own: boolean }[] => all(s.c).filter((o) => same(o.s, s));
  const lone = (l: readonly Swing[]): Swing[] => l.filter((s, i) => !l.slice(0, i).some((t) => same(s, t)));
  const free = new Map(claims.flatMap((x) => (x.may.length ? [[x, lone(x.may).filter((s) => !users(s).some((o) => o.own && o.x !== x))] as const] : [])));
  for (const [x, mine] of free) {
    // 같은 호를 놓고 다투는 자리들: 호가 자리보다 적으면 어느 것의 문인지 모른다
    const rivals = [...new Set([x, ...mine.flatMap((s) => users(s).map((o) => o.x)).filter((o) => free.has(o))])];
    if (!mine.length || lone(rivals.flatMap((o) => free.get(o)!)).length < rivals.length) [x.g.vague, x.g.lent] = [true, true];
  }
}
const swingsOf = (bends: readonly (Bend & { at: Vec2 })[], frame: Frame): Swing[] =>
  bends.flatMap((b) => {
    const r = b.r * frame.mm;
    const chord = dist(b.a, b.b) * frame.mm;
    // 60° ~ 100°를 돌고 반지름이 0.3 ~ 2 m
    return !b.full && r > 300 && r < 2000 && chord > 0.95 * r && chord < 1.55 * r && b.pts.length > 2 ? [{ c: toPlan(frame, b.c), r, tips: [toPlan(frame, b.a), toPlan(frame, b.b)] as [Vec2, Vec2] }] : [];
  });

/**
 * 벽과 창을 한 도면층에 그린 평면에서 창의 줄을 가린다: 벽 두께만 한 두 마구리 사이를 끝에서 끝까지 이은 줄이 벽 속에 있으면, 그 사이의 줄들은 유리다. 그 곁에 떠 있는 줄은 창대다.
 * 벽을 담은 것과 다른 블록에 든 것은 기호(창 · 가구)다. 벽마다 속에 줄이 있으면(세 줄 벽) 가릴 수 없으므로 두고 본다
 */
function symbolsIn(walls: readonly Wall[], strokes: readonly Stroke[]): Set<number> {
  const out = new Set<number>();
  const holder = (w: Wall): string => strokes[w.at]!.names.join('/');
  const sums = new Map<string, number>();
  for (const w of walls) sums.set(holder(w), (sums.get(holder(w)) ?? 0) + dist(w.a, w.b));
  const main = [...sums].sort((p, q) => q[1] - p[1])[0]?.[0];
  const own = walls.filter((w) => (holder(w) === main ? true : (out.add(w.at), false)));
  const jambs = own.filter((w) => ((l) => l >= THIN && l <= THICK)(dist(w.a, w.b)));
  const at = near(jambs.flatMap((w) => [{ w, p: mid(w.a, w.b) }]), (x) => x.p, THICK);
  /** 줄의 끝 p에 직각으로 선 마구리 */
  const capAt = (p: Vec2, u: Vec2): Wall | undefined =>
    at(p).find(({ w }) => {
      const d = minus(w.b, w.a);
      const l = Math.hypot(d.x, d.y);
      const t = ((p.x - w.a.x) * d.x + (p.y - w.a.y) * d.y) / l;
      return Math.abs(d.x * u.x + d.y * u.y) < 0.02 * l && Math.abs(cross(d, minus(p, w.a))) / l <= SAME && t > -SAME && t < l + SAME;
    })?.w;
  const spans: { a: Wall; b: Wall; w: Wall; inside: boolean }[] = [];
  for (const w of own) {
    const l = dist(w.a, w.b);
    if (l < 300) continue;
    const u = { x: (w.b.x - w.a.x) / l, y: (w.b.y - w.a.y) / l };
    const [a, b] = [capAt(w.a, u), capAt(w.b, u)];
    if (!a || !b || a === b || Math.abs(dist(a.a, a.b) - dist(b.a, b.b)) > SLIP) continue;
    const end = Math.min(dist(w.a, a.a), dist(w.a, a.b));
    spans.push({ a, b, w, inside: end > SLIP });
  }
  const key = (s: { a: Wall; b: Wall }): string => [s.a.at, s.b.at].sort((p, q) => p - q).join();
  const glass = new Set(spans.filter((s) => s.inside).map(key));
  const long = (l: readonly Wall[]): number => l.reduce((s, w) => s + dist(w.a, w.b), 0);
  const panes = spans.filter((s) => glass.has(key(s))).map((s) => s.w);
  if (long(panes) > 0.6 * long(own)) return out;
  for (const w of panes) out.add(w.at);
  // 창대: 양 끝이 아무 데도 닿지 않고 창에 나란히 붙은 줄
  const ends = near(own.flatMap((w) => [{ w, p: w.a }, { w, p: w.b }]), (x) => x.p, 50);
  const beside = near(panes, (w) => mid(w.a, w.b), 1500);
  for (const w of own) {
    if (out.has(w.at) || dist(w.a, w.b) < 300 || [w.a, w.b].some((p) => ends(p).some((x) => x.w !== w && dist(x.p, p) < 20))) continue;
    const m = mid(w.a, w.b);
    if (beside(m).some((g) => Math.abs(cross(minus(g.b, g.a), minus(w.b, w.a))) < 0.02 * dist(g.a, g.b) * dist(w.a, w.b) && dist(mid(g.a, g.b), m) < THICK)) out.add(w.at);
  }
  return out;
}

/**
 * 겹쳐 그은 두 선이 1.5 mm까지 비켜 나란하면 긴 것의 줄로 옮긴다(830차): 기둥의 면에 벽의 선을 또 그은 것이 0.5 mm쯤 엇갈리면 아주 얕은 각으로 만나,
 * 면을 나누는 셈이 그 사이를 잃고 기둥의 속까지 방으로 읽었다. 꼭 겹친 것과 이어지기만 한 것은 그대로 둔다
 * 일의 양: 선마다 그 곁의 것만 상자 나무로 찾는다
 */
function aligned(walls: readonly Wall[]): Wall[] {
  const out = [...walls];
  const order = walls.map((w, i) => ({ i, l: dist(w.a, w.b) })).sort((p, q) => q.l - p.l || p.i - q.i);
  const rank = new Int32Array(walls.length);
  order.forEach(({ i }, k) => (rank[i] = k));
  const tree = boxTree(walls.length, (i) => ((w) => ({ minX: Math.min(w.a.x, w.b.x), minY: Math.min(w.a.y, w.b.y), maxX: Math.max(w.a.x, w.b.x), maxY: Math.max(w.a.y, w.b.y) }))(walls[i]!));
  for (const { i, l } of order) {
    const w = walls[i]!;
    const [x0, y0, x1, y1] = [Math.min(w.a.x, w.b.x) - SAME, Math.min(w.a.y, w.b.y) - SAME, Math.max(w.a.x, w.b.x) + SAME, Math.max(w.a.y, w.b.y) + SAME];
    let best: { k: number; a: Vec2; b: Vec2 } | null = null;
    for (const j of climb(tree, (a, b, c, d) => a <= x1 && c >= x0 && b <= y1 && d >= y0, Infinity)!) {
      if (rank[j]! >= rank[i]! || (best && rank[j]! >= best.k)) continue;
      // 먼저 옮긴 것의 줄로: 긴 것부터 보므로 이미 정해졌다
      const m = out[j]!;
      const d = minus(m.b, m.a);
      const long = Math.hypot(d.x, d.y);
      const u = { x: d.x / long, y: d.y / long };
      const [p, q] = [minus(w.a, m.a), minus(w.b, m.a)];
      const [vp, vq] = [cross(u, p), cross(u, q)];
      const most = Math.max(Math.abs(vp), Math.abs(vq));
      if (most > SAME / 2) continue;
      const [sp, sq] = [p.x * u.x + p.y * u.y, q.x * u.x + q.y * u.y];
      if (Math.min(long, Math.max(sp, sq)) - Math.max(0, Math.min(sp, sq)) < Math.min(l, 2 * SAME) - 1e-6) continue;
      best = { k: rank[j]!, a: most < 1e-6 ? w.a : { x: m.a.x + sp * u.x, y: m.a.y + sp * u.y }, b: most < 1e-6 ? w.b : { x: m.a.x + sq * u.x, y: m.a.y + sq * u.y } };
    }
    if (best && (best.a !== w.a || best.b !== w.b)) out[i] = { ...w, a: best.a, b: best.b };
  }
  return out;
}

/**
 * 벽의 마구리를 두 토막으로 나눠 그린 것이 1 mm 안에서 꺾여 있으면 한 줄로 잇는다(834차): 줄의 방향이 조금 달라 한 토막만 벽 끝으로 보고, 두께 300인 벽의 창 자리를 176으로 읽었다.
 * 두 끝이 만나는 데에 다른 선이 없고, 이은 길이가 벽의 두께 안이고, 이은 줄에서 만나던 점이 벗어난 것이 1 mm 안일 때만. 꼭 한 줄인 것은 그대로 둔다
 * 일의 양: 선마다 그 두 끝에 닿은 것만
 */
function spliced(walls: readonly Wall[]): { walls: Wall[]; gone: number[] } {
  const ends = near(walls.flatMap((w, i) => [w.a, w.b].map((p) => ({ i, p }))), (x) => x.p, SAME);
  const dead = new Set<number>();
  const made: Wall[] = [];
  walls.forEach((w, i) => {
    if (dead.has(i) || dist(w.a, w.b) > THICK) return;
    for (const [p, from] of [[w.a, w.b], [w.b, w.a]] as const) {
      const at = ends(p).filter((x) => x.i !== i && dist(x.p, p) <= SAME / 2);
      const o = at.length === 1 && !dead.has(at[0]!.i) ? walls[at[0]!.i]! : null;
      if (!o) continue;
      const to = at[0]!.p === o.a ? o.b : o.a;
      const long = dist(from, to);
      const d = minus(to, from);
      const off = [p, at[0]!.p].map((q) => Math.abs(cross(d, minus(q, from))) / long);
      if (long > THICK || long < dist(w.a, w.b) + dist(o.a, o.b) - SAME || Math.max(...off) > SAME / 3 || Math.max(...off) < 0.01) continue;
      dead.add(i).add(at[0]!.i);
      made.push({ a: from, b: to, at: dist(o.a, o.b) > dist(w.a, w.b) ? o.at : w.at });
      return;
    }
  });
  const kept = new Set(made.map((m) => m.at));
  return { walls: dead.size ? [...walls.filter((_, i) => !dead.has(i)), ...made] : [...walls], gone: [...dead].map((i) => walls[i]!.at).filter((at) => !kept.has(at)) };
}

/** 이 도면층들을 벽으로 볼 때의 평면. 벽이 없으면 null. mixed = 그 도면층의 이름이 벽을 말하지 않아 창과 문도 함께 그렸을 수 있다 */
export function readPlan(ink: Ink, isWall: (layer: string) => boolean, axisAt: ReadonlySet<Stroke> = new Set(), mixed = false): PlanRead | null {
  const list = ink.strokes.map((s, at) => ({ s, at })).filter(({ s }) => isWall(s.layer) && !axisAt.has(s) && !isAxis(s) && !said(s));
  const bends = ink.bends.filter((b) => isWall(b.layer) && !said(b) && !isAxis(b));
  // 온 벽이 굽은 둥근 건물도 있다
  const ends = [...list.flatMap(({ s }) => [s.a, s.b]), ...(list.length ? [] : bends.flatMap((b) => b.pts))];
  if (!ends.length) return null;
  const box = ends.reduce((b, p) => [Math.min(b[0]!, p.x), Math.min(b[1]!, p.y), Math.max(b[2]!, p.x), Math.max(b[3]!, p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const frame = frameAt({ x: (box[0]! + box[2]!) / 2, y: (box[1]! + box[3]!) / 2 }, leadAngle(list.map(({ s }) => s)), ink.mm);
  const swings = swingsOf(ink.bends.map((b) => ({ ...b, at: b.c })), frame);
  const hinge = near(swings, (w) => w.c, 2200);
  /** 그 문의 문짝의 선: 경첩에서 호의 끝까지에 붙은 것 */
  const leafOf = ({ c, r, tips }: Swing, a: Vec2, b: Vec2): boolean =>
    tips.some((t) => {
      const u = { x: (t.x - c.x) / r, y: (t.y - c.y) / r };
      return [a, b].every((p) => ((d) => Math.abs(cross(u, d)) <= 60 && d.x * u.x + d.y * u.y > -30 && d.x * u.x + d.y * u.y < r + 60)(minus(p, c))) && (dist(a, b) > 0.8 * r || dist(a, b) < 70);
    });
  const leaf = (a: Vec2, b: Vec2): boolean => dist(a, b) < 2100 && hinge(a).some((w) => leafOf(w, a, b));
  const lines = list.map(({ s, at }): Wall => ({ a: toPlan(frame, s.a), b: toPlan(frame, s.b), at })).filter(({ a, b }) => dist(a, b) > 1);
  // 옆벽에 붙여 연 문짝은 그 벽의 면과 한 줄이다(816차): 두 끝이 모두 문짝이 아닌 벽의 선에 닿았거나, 그런 선에 곧게 이어진 토막은 벽의 면이다.
  // 한쪽 끝만 닿았어도, 마구리 없이 끝난 벽의 다른 면이 나란히 같은 데서 끝나면 벽의 면이다(821차)
  const shut = lines.filter((w) => !leaf(w.a, w.b));
  const joints = near(lines.length > shut.length ? shut.flatMap((w) => [w.a, w.b].map((p) => ({ p, w }))) : [], (x) => x.p, 50);
  const tips = near(lines.length > shut.length ? shut.flatMap((w) => [w.a, w.b].map((p) => ({ p, w }))) : [], (x) => x.p, THICK);
  const drawn = lines.filter((w) => {
    // 열린 문짝의 끝이 둥근 기둥에 닿으면 기둥의 짧은 현이 문짝의 일부처럼 보인다(829차): 둘을 빼면 기둥이 끊겨 통째로 사라진다
    if (!leaf(w.a, w.b) || ink.strokes[w.at]!.layer === POST) return true;
    const [a, b] = [w.a, w.b].map((p) => joints(p).filter((x) => dist(p, x.p) <= SAME));
    const d = minus(w.b, w.a);
    const l = Math.hypot(d.x, d.y);
    if ((a!.length > 0 && b!.length > 0) || (l < 70 && [...a!, ...b!].some((x) => ((e) => Math.abs(cross(d, e)) < 0.02 * l * Math.hypot(e.x, e.y))(minus(x.w.b, x.w.a))))) return true;
    if (!a!.length === !b!.length) return false;
    const [from, to] = a!.length ? [w.a, w.b] : [w.b, w.a];
    const u = { x: (to.x - from.x) / l, y: (to.y - from.y) / l };
    return tips(to).some((x) => {
      const [gap, back] = [minus(x.p, to), minus(x.p === x.w.a ? x.w.b : x.w.a, x.p)];
      const v = Math.abs(cross(u, gap));
      return Math.abs(gap.x * u.x + gap.y * u.y) <= SLIP && v >= THIN && v <= THICK && back.x * u.x + back.y * u.y < 0 && Math.abs(cross(u, back)) < 0.02 * Math.hypot(back.x, back.y);
    });
  });
  const symbols = mixed ? symbolsIn(drawn, ink.strokes) : new Set<number>();
  const one = spliced(drawn.filter((w) => !symbols.has(w.at)));
  const walls = aligned(one.walls);
  if (!walls.length && !bends.length) return null;
  const boxOf = ({ a, b }: { a: Vec2; b: Vec2 }): { minX: number; minY: number; maxX: number; maxY: number } => ({ minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) });
  const tree = boxTree(walls.length, (i) => boxOf(walls[i]!));
  const touching = (t: BoxTree, x0: number, y0: number, x1: number, y1: number): number[] => climb(t, (a, b, c, d) => a <= x1 && c >= x0 && b <= y1 && d >= y0, Infinity)!;

  // --- 문과 창의 그림 -----------------------------------------------------------------
  const seen = new Set([...walls.map((w) => w.at), ...one.gone]);
  const marks: { a: Vec2; b: Vec2; says: Says; r: number; dashed?: boolean; swing?: Swing }[] = [];
  /** 열린 문짝의 선들 */
  const leaves: { a: Vec2; b: Vec2 }[] = [];
  for (const [i, s] of ink.strokes.entries()) if (!seen.has(i) && !axisAt.has(s) && !isAxis(s) && !isBeam(s)) ((a, b) => void (leaf(a, b) ? leaves.push({ a, b }) : marks.push({ a, b, says: said(s) ?? (symbols.has(i) ? 'either' : null), r: 0, dashed: s.dashed })))(toPlan(frame, s.a), toPlan(frame, s.b));
  const leafAt = near(leaves.flatMap((x) => [{ c: x.a, tip: x.b }, { c: x.b, tip: x.a }]), (x) => x.c, 60);
  /** 경첩 c에서 벽의 줄 e에 직각으로 열린 문짝이 그려져 있는지: 그 줄의 문이다 */
  const hung = (c: Vec2, r: number, e: Vec2): boolean => leafAt(c).some((x) => ((d) => dist(c, x.c) <= 60 && Math.abs(Math.hypot(d.x, d.y) - r) < 0.2 * r && Math.abs(cross(d, e)) > 0.7 * r)(minus(x.tip, x.c)));
  for (const w of swings) marks.push({ a: w.c, b: w.c, says: 'door', r: w.r, swing: w });
  const markTree = boxTree(marks.length, (i) => boxOf(marks[i]!));

  const courses = coursesOf(walls);
  const gaps: Gap[] = [];
  /** 문으로 본 자리마다 그 까닭이 된 호: own = 제 문짝이 그 줄에 직각으로 열렸거나 두 짝이 가운데서 만난 것, may = 경첩과 폭만 맞는 것 */
  interface Claim {
    g: Gap;
    own: Swing[];
    may: Swing[];
  }
  const claims: Claim[] = [];
  /** 그 자리를 채운 문과 창. 도면층 이름이 말하지 않아도, 벽 사이를 끝에서 끝까지 이은 줄이 둘이면 창이다. 문은 그 폭만 한(두 짝이면 반만 한) 호가 벽 끝에 달린 것이다 */
  const drawnIn = (c: Course, u0: number, u1: number, lo: number, hi: number): (Pick<Gap, 'kind' | 'vague' | 'bare'> & { sure: boolean; by?: Omit<Claim, 'g'> }) | null => {
    const at = [c.out(u0 - 60, lo - 60), c.out(u1 + 60, lo - 60), c.out(u1 + 60, hi + 60), c.out(u0 - 60, hi + 60)];
    const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)];
    const w = u1 - u0;
    const may: Swing[] = [];
    /** 두 짝의 반쪽들: 왼쪽 끝과 오른쪽 끝에 달린 것 */
    const half: [{ s: Swing; on: boolean }[], { s: Swing; on: boolean }[]] = [[], []];
    const glass: { v: number; u0: number; u1: number; says: Says; dashed?: boolean }[] = [];
    for (const i of touching(markTree, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))) {
      const m = marks[i]!;
      const [p, q] = [c.into(m.a), c.into(m.b)];
      if (m.r) {
        const [l, r] = [Math.abs(p.x - u0) < 150, Math.abs(p.x - u1) < 150];
        if ((l || r) && m.r > 0.75 * w && m.r < 1.2 * w) {
          // 같은 경첩에 옆벽의 문도 달려 있을 수 있다: 이 줄의 문짝을 찾을 때까지 본다
          if (hung(m.a, m.r, c.e)) return { kind: 'door', sure: true, by: { own: [m.swing!], may: [] } };
          may.push(m.swing!);
        }
        if ((l || r) && m.r > 0.4 * w && m.r < 0.6 * w) half[l ? 0 : 1].push({ s: m.swing!, on: hung(m.a, m.r, c.e) });
      } else if (Math.abs(p.y - q.y) < 5 && Math.min(p.y, q.y) > lo - 60 && Math.max(p.y, q.y) < hi + 60) glass.push({ v: (p.y + q.y) / 2, u0: Math.max(u0, Math.min(p.x, q.x)), u1: Math.min(u1, Math.max(p.x, q.x)), says: m.says, dashed: m.dashed });
    }
    const two = half.every((l) => l.length > 0);
    if (may.length || two) return { kind: 'door', sure: two && half.flat().some((x) => x.on), by: { own: two ? half.flatMap((l) => ((on) => (on.length ? on : l.length === 1 ? l : []))(l.filter((x) => x.on)).map((x) => x.s)) : [], may: two ? [] : may } };
    // 겹쳐 그은 줄은 하나다(832차): 벽의 가운데를 따라 두 세대의 둘레를 저마다 그리면 트인 데를 두 줄이 지나 창처럼 보였다
    const [told, mute] = [glass.filter((g) => g.says), glass.filter((g, i) => !g.says && g.u1 - g.u0 > 0.9 * w && !glass.slice(0, i).some((o) => !o.says && o.u1 - o.u0 > 0.9 * w && Math.abs(o.v - g.v) <= SLIP))];
    const full = covers(told, u0, u1) > 0.8 * w;
    if (!full && mute.length < 2) return null;
    if (full && told.every((g) => g.says === 'door')) return { kind: 'door', sure: true };
    // 벽의 두 면을 막은 줄(창대)이 있거나 이름이 창이면 창이다
    const sill = [lo, hi].every((v) => covers(glass.filter((g) => Math.abs(g.v - v) <= SLIP), u0, u1) > 0.8 * w);
    const pane = told.length > 0 || mute.some((g) => !g.dashed && g.v > lo + 2 * SLIP && g.v < hi - 2 * SLIP);
    return { kind: 'window', sure: full, ...(sill || (full && told.some((g) => g.says === 'window')) ? {} : { vague: true as const }), ...(pane ? {} : { bare: true as const }) };
  };
  /** 자리 u에서 lo와 hi를 잇는 가로지른 벽의 선: 저마다의 높이에서 만나는 u. 없으면 null */
  const crossingAt = (c: Course, from: number, dir: 1 | -1, lo: number, hi: number, far: number): { u: number; ulo: number; uhi: number } | null => {
    const [a, b] = [c.out(from + dir * SAME, (lo + hi) / 2), c.out(from + dir * far, (lo + hi) / 2)];
    let best: { u: number; ulo: number; uhi: number } | null = null;
    const [v0, v1] = [lo + 0.3 * (hi - lo), hi - 0.3 * (hi - lo)];
    /** 벽 두께의 가운데를 혼자 덮지 못하는 토막들: 한 줄을 나눠 그린 것이다(816차) */
    const bits: { u: number; y0: number; y1: number; hit: { u: number; ulo: number; uhi: number } }[] = [];
    for (const i of touching(tree, Math.min(a.x, b.x) - 1 - (hi - lo), Math.min(a.y, b.y) - 1 - (hi - lo), Math.max(a.x, b.x) + 1 + (hi - lo), Math.max(a.y, b.y) + 1 + (hi - lo))) {
      const [p, q] = [c.into(walls[i]!.a), c.into(walls[i]!.b)];
      if (Math.abs(q.y - p.y) < 0.2 * Math.abs(q.x - p.x) || Math.abs(q.y - p.y) < THIN) continue;
      const at = (v: number): number => p.x + ((v - p.y) / (q.y - p.y)) * (q.x - p.x);
      const [y0, y1] = [Math.min(p.y, q.y), Math.max(p.y, q.y)];
      if (y1 < v0 || y0 > v1) continue;
      const u = at((lo + hi) / 2);
      if ((u - from) * dir <= SAME || (u - from) * dir > far) continue;
      const hit = { u, ulo: at(lo), uhi: at(hi) };
      if (y0 > v0 || y1 < v1) bits.push({ u, y0, y1, hit });
      else if (!best || (u - best.u) * dir < 0) best = hit;
    }
    for (const x of bits) {
      if (x.y0 > v0 || (best && (x.u - best.u) * dir >= 0)) continue;
      // 아래 끝을 덮은 토막에서 위로 이어 간다
      let top = x.y1;
      for (let more = true; more && top < v1; ) {
        more = false;
        for (const y of bits) if (Math.abs(y.u - x.u) <= SAME && y.y0 <= top + SAME && y.y1 > top + 1e-6) [top, more] = [y.y1, true];
      }
      if (top >= v1) best = x.hit;
    }
    return best;
  };
  /** 줄의 끝 (u, v)에 닿은 가로지른 벽의 선과 그 폭 */
  const jambAt = (c: Course, u: number, v: number): { u: number; lo: number; hi: number } | null => {
    const p = c.out(u, v);
    let best: { u: number; lo: number; hi: number } | null = null;
    for (const i of touching(tree, p.x - 50, p.y - 50, p.x + 50, p.y + 50)) {
      const [a, b] = [c.into(walls[i]!.a), c.into(walls[i]!.b)];
      if (Math.abs(a.x - b.x) > 0.02 * Math.abs(a.y - b.y)) continue;
      const got = { u: (a.x + b.x) / 2, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y) };
      if (got.lo <= v + SAME && got.hi >= v - SAME && Math.abs(got.u - u) <= 50 && (!best || Math.abs(got.u - u) < Math.abs(best.u - u))) best = got;
    }
    return best;
  };
  const doubts: Doubt[] = [];
  /** 짧은 네모에 닿은 개구부들: 네모는 가로로도 세로로도 벽 끝이라, 두 방향에 다 있으면 벽의 줄에 든 쪽만 남긴다. 그 줄을 막은 문이나 창이 그려져 있으면(sure) 남긴다: 벽 셋이 만난 귀마다 문이 붙은 것이다(821차) */
  const boxed: { g: Gap; e: Vec2; at: Vec2[]; n: number; sure: boolean }[] = [];
  /** 벽 끝이 짧은 네모의 옆면을 마주 본 것. 네모가 옆벽의 창과 창 사이에 든 좁은 벽이면 그 벽까지가 문 자리다. 홀로 선 기둥이면 아니다 */
  const aside: { g: Gap; e: Vec2; at: Vec2 }[] = [];
  /** 아무것도 그려지지 않은 개구부와, 그 벽 끝마다의 두 면(끝에서 벽 쪽으로) */
  const bareEnds: { g: Gap; ends: [Vec2, Vec2][][] }[] = [];
  /** 줄마다, 다른 방향의 개구부를 모두 안 뒤에 남은 짧은 네모를 다시 보는 것(832차) */
  const again: (() => boolean)[] = [];
  for (const c of courses) {
    /** 자리 u에 놓인 가로지른 선들이 덮은 구간: lo ~ hi 근처의 것 */
    const capsAt = (u: number, lo: number, hi: number): (readonly [number, number])[] => {
      const p = c.out(u, (lo + hi) / 2);
      const pad = (hi - lo) / 2 + SAME;
      const over = touching(tree, p.x - pad, p.y - pad, p.x + pad, p.y + pad).flatMap((i): [number, number][] => {
        const [a, b] = [c.into(walls[i]!.a), c.into(walls[i]!.b)];
        return Math.abs(a.x - b.x) <= SLIP && Math.abs((a.x + b.x) / 2 - u) <= SLIP ? [[Math.min(a.y, b.y), Math.max(a.y, b.y)]] : [];
      });
      // 벽 두께 안에서 이어진 토막들은 나눠 그린 마구리 하나다(835차): 첫 토막만 보고 벽 두께의 반까지가 벽 끝이라고 해, 그 자리를 어느 벽에도 넣지 못했다
      const own = over.filter(([y0, y1]) => y0 >= lo - SAME && y1 <= hi + SAME).sort((p, q) => p[0] - q[0]);
      if (own.length < 2) return over;
      const one: [number, number][] = [];
      for (const [y0, y1] of own) ((last) => (last && y0 <= last[1] + SAME ? (last[1] = Math.max(last[1], y1)) : one.push([y0, y1])))(one.at(-1));
      return [...over.filter((x) => !own.includes(x)), ...one];
    };
    c.settle((u, lo, hi) => {
      const over = capsAt(u, lo, hi);
      if (over.some(([y0, y1]) => y0 <= lo + SAME && y1 >= hi - SAME)) return over.some(([y0, y1]) => (y0 < lo - 2 * SAME || y1 > hi + 2 * SAME) && y0 <= hi && y1 >= lo) ? 'wall' : 'cap';
      return over.some(([y0, y1]) => Math.abs(y1 - lo) <= SAME && y0 < lo - THIN) && over.some(([y0, y1]) => Math.abs(y0 - hi) <= SAME && y1 > hi + THIN) ? 'wall' : null;
    }, (u, lo, hi, low) => {
      const over = capsAt(u, lo, hi);
      if (over.some(([y0, y1]) => y0 <= lo + SAME && y1 >= hi - SAME)) return null;
      const got = over.find(([y0, y1]) => (low ? Math.abs(y0 - lo) <= SAME && y1 < hi - THIN : Math.abs(y1 - hi) <= SAME && y0 > lo + THIN) && y1 - y0 >= THIN);
      return got ? (low ? got[1] : got[0]) : null;
    });
    const by = [...c.ends].sort((p, q) => p.u - q.u);
    const back = by.filter((e) => e.dir < 0);
    const done = new Set<End>();
    const broad = new Map<End, Gap>();
    /** 홀로 선 기둥일 수 있는 것: 짧은 네모의 끝 */
    const post = (e: End): boolean => e.len < 1.3 * THICK && c.ends.some((o) => o !== e && o.dir !== e.dir && Math.abs(o.lo - e.lo) <= SAME && Math.abs(o.hi - e.hi) <= SAME && Math.abs((e.u - o.u) * e.dir - e.len) <= 2 * SAME);
    /** 두께의 반보다 짧은 것은 벽이 아니라 귀나 옆면이다. 벽의 줄에 들었으면 개구부 사이의 좁은 벽이다 */
    const short = (e: End): boolean => e.len < 0.5 * (e.hi - e.lo);
    /** 벽의 줄에 든 네모: 다른 쪽 끝이 이미 개구부에 닿았다 */
    const held = new Set<End>();
    const other = (e: End): End | undefined => c.ends.find((o) => o.dir !== e.dir && Math.abs(o.lo - e.lo) <= SAME && Math.abs(o.hi - e.hi) <= SAME && Math.abs((e.u - o.u) * e.dir - e.len) <= 2 * SAME);
    const later: { e: End; met: End | null; g: Gap }[] = [];
    /** 벽 끝마다의 두 면: 끝에서 벽 쪽으로 */
    const facesAt = (l: readonly End[]): [Vec2, Vec2][][] => l.map((x) => [x.lo, x.hi].map((v): [Vec2, Vec2] => [c.out(x.u, v), c.out(x.u - x.dir * x.len, v)]));
    let first = 0;
    for (const e of by) {
      if (done.has(e)) continue;
      // 마주 본 벽 끝(-쪽을 보는 끝은 +쪽에서 이미 보았다)
      while (first < back.length && back[first]!.u <= e.u + LEAST) first++;
      let facing: End | undefined;
      if (e.dir > 0) for (let k = first; k < back.length && !facing && back[k]!.u - e.u <= FAR; k++) if (((o) => Math.min(e.hi, o.hi) - Math.max(e.lo, o.lo) >= 0.5 * Math.min(e.hi - e.lo, o.hi - o.lo))(back[k]!)) facing = back[k];
      const wall = crossingAt(c, e.u, e.dir, e.lo, e.hi, FAR);
      let met = facing && (!wall || wall.u >= facing.u - SAME) ? facing : null;
      if (!met && !wall) continue;
      const w = Math.abs((met ? met.u : wall!.u) - e.u);
      if (w < LEAST) continue;
      const [u0, u1] = ((x) => [Math.min(e.u, x), Math.max(e.u, x)])(met ? met.u : wall!.u) as [number, number];
      const drawn = drawnIn(c, u0, u1, e.lo, e.hi);
      let kind = drawn?.kind ?? null;
      // 문이 옆벽에 붙었는데 그 옆벽의 면이 바로 옆의 창 옆면까지 이어진 것(816차): 마주 본 것은 벽 끝이 아니라 옆벽의 면이다. 옆벽 쪽에서 본 것은 건너뛰고 문이 달린 벽의 끝에서 다시 본다
      const stub = (x: End, o: End): boolean => (short(x) || post(x)) && (x.lo < o.lo - SLIP || x.hi > o.hi + SLIP);
      // 구석에 붙은 창과 트인 데도 같다(819차): 옆벽의 면과 그 벽의 다른 개구부의 옆면이 한자리에서 끝나 두꺼운 벽 끝처럼 보인다
      if (met && stub(e, met) && !short(met) && (!post(met) || kind === 'window') && (kind === 'door' || Math.abs((crossingAt(c, met.u, met.dir, met.lo, met.hi, FAR)?.u ?? Infinity) - e.u) <= SAME)) continue;
      if (met && wall && stub(met, e) && !short(e) && Math.abs(wall.u - met.u) <= SAME) met = null;
      const flush = !!met && Math.abs(met.lo - e.lo) <= SAME && Math.abs(met.hi - e.hi) <= SAME;
      // 문 옆 벽의 옆면에서도 열린 문짝이 뻗어 나간다: 두 면이 가지런하지 않으면 그 문의 자리가 아니다
      const told = kind;
      if (kind === 'door' && !flush && (short(e) || (met && short(met)))) kind = null;
      if (!kind && !met && w > NEAR) continue;
      // 개구부와 개구부 사이의 짧은 벽도 네모다. 문이나 창이 그려졌거나, 건너편의 벽과 두 면이 가지런할 때만 벽 끝으로 본다
      const posts = +post(e) + +(!!met && post(met));
      // 구석에 붙은 개구부에서 옆벽의 문 옆면이 이 벽의 면과 가지런히 끝나면 두 벽을 합친 두께의 벽 끝처럼 보인다(830차): 맞은편 벽 끝의 두께까지만 막는다
      const fit = (x: End, o: End | null): [number, number] => {
        // 그 벽 끝의 두께만 한 마구리가 거기 그어져 있어도 그렇다
        const same = (): boolean => capsAt(x.u, o!.lo, o!.hi).some(([y0, y1]) => Math.abs(y0 - o!.lo) <= SAME && Math.abs(y1 - o!.hi) <= SAME);
        const extra = (k: 0 | 1): boolean => !!o && (k ? x.hi - o.hi : o.lo - x.lo) > THIN && Math.abs(k ? x.lo - o.lo : x.hi - o.hi) <= SLIP && ((x.long[k] <= THICK && x.long[1 - k]! > THICK) || same());
        return [extra(0) ? o!.lo : x.lo, extra(1) ? o!.hi : x.hi];
      };
      const [[p0, p1], [q0, q1]] = [fit(e, met), met ? fit(met, e) : [e.lo, e.hi]];
      const p: Gap['p'] = [c.out(e.u, p0), c.out(e.u, p1)];
      const q: Gap['q'] = met ? [c.out(met.u, q0), c.out(met.u, q1)] : [c.out(wall!.ulo, e.lo), c.out(wall!.uhi, e.hi)];
      const g: Gap = { kind: kind ?? 'open', p, q, w, wide: !kind && w > LIMIT, ...(kind && drawn?.vague ? { vague: true } : {}), ...(kind && drawn?.bare ? { bare: true } : {}) };
      if (!kind && (posts || short(e) || (met && short(met)))) {
        if (met && flush) later.push({ e, met, g });
        // 창이나 문에 이은 좁은 벽에서 옆벽까지(819차): 다른 쪽 끝이 개구부에 닿은 것이 드러나면 벽의 줄에 든 것이다
        else if (!met && post(e) && !short(e) && w <= NEAR) later.push({ e, met: null, g });
        else if (met && wall && post(met) && !post(e) && !short(e) && (told || w <= NEAR)) {
          const to: Gap = { ...g, kind: told ?? 'open', q: [c.out(wall.ulo, e.lo), c.out(wall.uhi, e.hi)], wide: false };
          aside.push({ g: to, e: c.e, at: c.out(met.u - (met.dir * met.len) / 2, (met.lo + met.hi) / 2) });
          if (told === 'door' && drawn?.by) claims.push({ g: to, ...drawn.by });
        }
        continue;
      }
      // 아무것도 그려지지 않은 채 아주 넓게 마주 본 것은 그 끝을 다 쓰지 않는다(816차): 그 앞에 옆벽까지의 문이 따로 있으면 그것이 맞다
      if (met && g.wide) broad.set(met, g);
      else if (met) done.add(met);
      const vast = broad.get(e);
      if (vast) gaps.splice(gaps.indexOf(vast), 1);
      broad.delete(e);
      for (const x of met ? [e, met] : [e]) if (other(x)) held.add(other(x)!);
      gaps.push(g);
      if (kind === 'door' && drawn?.by) claims.push({ g, ...drawn.by });
      if (!kind) bareEnds.push({ g, ends: facesAt(met ? [e, met] : [e]) });
      if (posts) boxed.push({ g, e: c.e, at: (met ? [e, met] : [e]).filter(post).map((x) => c.out(x.u - (x.dir * x.len) / 2, (x.lo + x.hi) / 2)), n: met ? 2 : 1, sure: !!kind && !!drawn?.sure });
    }
    const settle = (): void => {
      for (let more = true; more; ) {
        more = false;
        for (const [i, { e, met, g }] of later.entries()) {
          if (met ? done.has(met) || (post(e) && post(met) && !held.has(e) && !held.has(met)) || [e, met].every((x) => short(x) && !held.has(x)) || g.wide : !held.has(e)) continue;
          later.splice(i, 1);
          if (met) done.add(met);
          for (const x of met ? [e, met] : [e]) if (other(x)) held.add(other(x)!);
          gaps.push(g);
          if (!met) bareEnds.push({ g, ends: facesAt([e]) });
          more = true;
          break;
        }
      }
    };
    settle();
    /** 짧은 네모의 옆면에서 다른 방향의 개구부가 끝났는지: 길쭉하거나, 그 벽의 면이 네모의 끝과 한 줄이면 벽의 귀다 */
    const onSide = (e: End): boolean => {
      const [x0, x1] = [Math.min(e.u, e.u - e.dir * e.len), Math.max(e.u, e.u - e.dir * e.len)];
      return gaps.some((g) => !g.wide && Math.abs(cross(unitOf(minus(g.q[0], g.p[0])), c.e)) > 0.7 && [g.p, g.q].some((side) => ((l) => l.every((p) => p.x > x0 - SLIP && p.x < x1 + SLIP && Math.min(Math.abs(p.y - e.lo), Math.abs(p.y - e.hi)) <= SLIP) && (e.len > 1.5 * (e.hi - e.lo) + 1 || l.some((p) => Math.min(Math.abs(p.x - x0), Math.abs(p.x - x1)) <= SLIP)))(side.map((p) => c.into(p)))));
    };
    again.push(() => {
      const n = gaps.length;
      for (const { e, met } of later) for (const x of met ? [e, met] : [e]) if (post(x) && onSide(x)) held.add(x);
      settle();
      return gaps.length > n;
    });
  }
  // 벽 끝 없이 창의 줄로만 이은 자리: 기둥과 기둥, 벽과 기둥 사이의 창. 모든 방향의 벽 끝을 본 뒤에, 줄마다 가장 나란한 방향에서만 본다(825차: 0.2° 어긋난 다른 벽의 방향에서 먼저 보면 자리가 밀린다)
  const level = new Map<Course, { a: Vec2; b: Vec2; says: Says }[]>();
  for (const m of marks) {
    if (!m.says || m.r) continue;
    const d = minus(m.b, m.a);
    const own = courses.reduce<Course | null>((best, c) => (Math.abs(cross(c.e, d)) <= 5 && (!best || Math.abs(cross(c.e, d)) < Math.abs(cross(best.e, d))) ? c : best), null);
    if (own) (level.get(own) ?? (level.set(own, []), level.get(own)!)).push(m);
  }
  /**
   * 벽의 두 면 사이를 가로지른 창의 마구리인지(830차): 벽이 끊기지 않은 두꺼운 벽에서는 300 mm가 넘어 돌아앉은 창의 유리로 보였다.
   * 두 끝이 벽의 두께보다 길게 지나가는 두 면에 놓이고, 거기서 벽을 따라 나간 창의 줄이 있다: 두 면의 사이에 있거나, 면에 붙었으면 마구리보다 길다
   */
  const isReveal = (c: Course, m: { a: Vec2; b: Vec2 }, l: { u: number; lo: number; hi: number }, r: { u: number; lo: number; hi: number }): boolean => {
    const t = r.u - l.u;
    if (t > THICK + SLIP || l.hi - l.lo <= THICK || r.hi - r.lo <= THICK) return false;
    const [p, q] = [c.into(m.a), c.into(m.b)];
    const v = (p.y + q.y) / 2;
    return touching(markTree, Math.min(m.a.x, m.b.x) - SLIP, Math.min(m.a.y, m.b.y) - SLIP, Math.max(m.a.x, m.b.x) + SLIP, Math.max(m.a.y, m.b.y) + SLIP).some((i) => {
      const g = marks[i]!;
      if (!g.says || g.r) return false;
      const [a, b] = [c.into(g.a), c.into(g.b)];
      const u = (a.x + b.x) / 2;
      const long = Math.abs(a.y - b.y);
      if (Math.abs(a.x - b.x) > SLIP || long < LEAST || Math.min(Math.abs(a.y - v), Math.abs(b.y - v)) > SLIP || u < l.u - SLIP || u > r.u + SLIP) return false;
      return (u > l.u + 2 * SLIP && u < r.u - 2 * SLIP) || long > t + SLIP;
    });
  };
  /** 벽 끝에서 찾은 개구부들의 네 귀 */
  const gapAt = near(gaps.flatMap((g) => [...g.p, ...g.q].map((p) => ({ g, p }))), (x) => x.p, 60);
  for (const [c, lines] of level) {
    const panes = new Map<string, { u0: number; u1: number; lo: number; hi: number; kind: OpeningKind; sure: boolean }>();
    for (const m of lines) {
      let [p, q] = [c.into(m.a), c.into(m.b)];
      if (p.x > q.x) [p, q] = [q, p];
      if (q.x - p.x < 3 * LEAST) continue;
      // 호 없이 선 하나로 열어 그린 문짝의 끝이 기둥에 닿을 듯하면 벽과 기둥 사이를 막은 문처럼 보인다(832차): 제 문 자리의 귀에서 그 폭만큼 직각으로 나온 줄은 그 문의 문짝이다
      if (m.says === 'door' && [m.a, m.b].some((end) => gapAt(end).some(({ g, p: at }) => dist(at, end) <= 60 && Math.abs(g.w - (q.x - p.x)) <= 0.1 * g.w && Math.abs(cross(unitOf(minus(g.q[0], g.p[0])), c.e)) > 0.7))) continue;
      const v = (p.y + q.y) / 2;
      const [l, r] = [jambAt(c, p.x, v), jambAt(c, q.x, v)];
      if (!l || !r || r.u - l.u > FAR || isReveal(c, m, l, r)) continue;
      const key = `${Math.round(l.u / 10)},${Math.round(r.u / 10)}`;
      const had = panes.get(key) ?? { u0: l.u, u1: r.u, lo: v, hi: v, kind: m.says === 'door' ? ('door' as const) : ('window' as const), sure: m.says !== 'either' };
      if (v - had.lo > THICK || had.hi - v > THICK) continue;
      [had.lo, had.hi] = [Math.min(had.lo, v), Math.max(had.hi, v)];
      // 두 벽의 옆면이 벽 두께만 하면 그 두께를 다 막는다
      const [lo, hi] = [Math.max(l.lo, r.lo), Math.min(l.hi, r.hi)];
      if (hi - lo <= THICK && lo <= v + SAME && hi >= v - SAME) [had.lo, had.hi] = [Math.min(had.lo, lo), Math.max(had.hi, hi)];
      panes.set(key, had);
    }
    for (const { u0, u1, lo, hi, kind, sure } of panes.values()) {
      if (gaps.some((g) => [g.p, g.q].flat().every((x) => ((t) => t.x > u0 - 60 && t.x < u1 + 60 && t.y > lo - THICK && t.y < hi + THICK)(c.into(x))))) continue;
      // 벽의 줄이 그 자리를 지나면 벽이 끊기지 않은 창이다
      if (c.runs.some((r) => r.v > lo - 5 && r.v < hi + 5 && Math.min(r.u1, u1) - Math.max(r.u0, u0) > 0.5 * (u1 - u0))) continue;
      gaps.push({ kind, p: [c.out(u0, lo), c.out(u0, hi)], q: [c.out(u1, lo), c.out(u1, hi)], w: u1 - u0, wide: false, ...(sure ? {} : { vague: true as const }) });
    }
  }
  // 건물의 귀 바로 옆에 창이 있으면, 창의 옆면과 벽의 바깥 면이 나란히 끝나 벽 끝처럼 보인다. 그 앞은 ㄷ자로 들어간 바깥이지 문 자리가 아니다
  const jambs = near(gaps.filter((g) => g.kind !== 'open').flatMap((g) => [g.p, g.q]), ([p, q]) => mid(p, q), 100);
  const isJamb = ([a, b]: [Vec2, Vec2]): boolean => jambs(mid(a, b)).some(([p, q]) => Math.min(Math.max(dist(a, p), dist(b, q)), Math.max(dist(a, q), dist(b, p))) <= SLIP);
  // 두 벽이 만난 귀에 개구부가 바로 붙어도 벽 끝처럼 보인다(821차): 면의 끝 토막이 그 옆면이면, 귀에서 마주 본 벽까지는 꺾어 도는 복도이지 트인 데가 아니다
  const sides = near(gaps.filter((g) => !g.wide).flatMap((g) => [g.p, g.q].flatMap(([p, q]) => [[p, q], [q, p]] as const)), ([p]) => p, 50);
  /** 끝 a에서 벽 쪽 b로 가는 면이 그 귀에 붙은 개구부의 옆면으로 시작하는지 */
  const isCorner = ([a, b]: [Vec2, Vec2]): boolean => sides(a).some(([p, q]) => ((d, u) => dist(a, p) <= SLIP && Math.hypot(d.x, d.y) < Math.hypot(u.x, u.y) - SLIP && Math.abs(cross(u, d)) <= SLIP * Math.hypot(u.x, u.y) && u.x * d.x + u.y * d.y > 0)(minus(q, a), minus(b, a)));
  const unreal = ({ ends }: (typeof bareEnds)[number]): boolean => ends.every((faces) => faces.some(isJamb)) || (ends.length === 1 && ends[0]!.some(isCorner));
  for (const x of bareEnds) if (unreal(x)) gaps.splice(gaps.indexOf(x.g), 1);
  for (const { g, e, at } of aside) if (boxed.some((b) => Math.abs(cross(b.e, e)) > 0.7 && b.at.some((p) => dist(p, at) < 5))) gaps.push(g);
  const boxAt = near(boxed.flatMap((b) => b.at.map((p) => ({ b, p }))), (x) => x.p, 300);
  const score = (p: Vec2, e: Vec2): number => boxAt(p).reduce((n, x) => n + (dist(x.p, p) < 5 && Math.abs(cross(x.b.e, e)) < 0.01 ? x.b.n : 0), 0);
  const drop = new Set(boxed.filter((b) => !b.sure && b.at.some((p) => boxAt(p).some((x) => dist(x.p, p) < 5 && Math.abs(cross(x.b.e, b.e)) > 0.7 && score(p, x.b.e) > score(p, b.e)))).map((b) => b.g));
  if (drop.size) for (let i = gaps.length - 1; i >= 0; i--) if (drop.has(gaps[i]!)) gaps.splice(i, 1);
  // 구석에 남은 짧은 벽의 두 쪽이 모두 트였으면 저마다의 줄에서는 홀로 선 기둥처럼 보인다(832차): 한쪽을 건너뛰면 그 방이 바깥과 이어져 통째로 사라진다
  for (let more = true; more; ) {
    const n = bareEnds.length;
    more = again.map((f) => f()).some(Boolean);
    for (const x of bareEnds.slice(n)) if (unreal(x)) gaps.splice(gaps.indexOf(x.g), 1);
  }
  borrowed(claims.filter((x) => gaps.includes(x.g)));
  // 한 도면층에 그린 평면: 벽의 두 줄이 이어지고 그 사이에 마구리 둘과 유리의 줄이 있다
  for (const c of courses) for (const g of glazed(c, courses)) if (!gaps.some((o) => dist(o.p[0], g.p[0]) < 60 && dist(o.q[0], g.q[0]) < 60)) gaps.push(g);
  // 벽이 끊기지 않은 자리에 놓인 창
  for (const c of courses)
    for (const m of marks) {
      if (!m.says || m.r) continue;
      const [p, q] = [c.into(m.a), c.into(m.b)];
      const [u0, u1, v] = [Math.min(p.x, q.x), Math.max(p.x, q.x), (p.y + q.y) / 2];
      if (Math.abs(p.y - q.y) > 5 || u1 - u0 < 3 * LEAST) continue;
      const over = c.runs.filter((r) => Math.abs(r.v - v) < THICK && r.u0 < u0 - 5 && r.u1 > u1 + 5);
      if (!over.some((r) => r.v <= v + 1) || !over.some((r) => r.v >= v - 1)) continue;
      const at = c.out((u0 + u1) / 2, v);
      if (!gaps.some((g) => within(g, at)) && !doubts.some((d) => d.why === 'window' && dist(d.at, at) < 0.6 * (u1 - u0))) doubts.push({ why: 'window', at, w: u1 - u0 });
    }
  // 창을 함께 그린 도면층: 벽의 두 면 사이에 토막으로 든 줄은 창일 수 있다
  if (mixed)
    for (const c of courses)
      for (const r of c.runs) {
        if (r.u1 - r.u0 < 3 * LEAST) continue;
        const over = c.runs.filter((o) => Math.abs(o.v - r.v) < THICK && Math.abs(o.v - r.v) > SLIP && o.u0 < r.u0 - 50 && o.u1 > r.u1 + 50);
        if (!over.some((o) => o.v < r.v) || !over.some((o) => o.v > r.v) || Math.min(...over.flatMap((o) => (o.v > r.v ? [o.v] : []))) - Math.max(...over.flatMap((o) => (o.v < r.v ? [o.v] : []))) > THICK) continue;
        const at = c.out((r.u0 + r.u1) / 2, r.v);
        if (!gaps.some((g) => within(g, at)) && !doubts.some((d) => d.why === 'window' && dist(d.at, at) < 0.6 * (r.u1 - r.u0))) doubts.push({ why: 'window', at, w: r.u1 - r.u0 });
      }

  // 막은 선의 귀는 벽의 선이 끝난 점이다(831차): 줄의 가운데 높이로 놓아, 0.1° 기운 6 m짜리 벽의 끝에서는 5 mm 비켜섰고 전개도에 없는 모서리 줄이 생겼다. 3 mm 안은 면을 나누는 셈이 모은다
  const cornersAt = near(walls.flatMap((w) => [w.a, w.b]), (p) => p, 10);
  for (const g of gaps) for (const side of [g.p, g.q]) side.forEach((p, i) => ((l) => l.length && dist(l[0]!, p) > SAME && (side[i] = l[0]!))(cornersAt(p).filter((q) => dist(p, q) <= 10).sort((a, b) => dist(a, p) - dist(b, p))));

  // --- 면 나누기 ------------------------------------------------------------------------
  /** 곡선마다 어디서 왔는지: 벽, 개구부(차례), 읽지 못한 것 */
  const build = (wide: boolean): { curves: Curve[]; of: { gap: number; bad: boolean; wall: boolean }[] } => {
    const curves: Curve[] = [];
    const of: { gap: number; bad: boolean; wall: boolean }[] = [];
    const line = (a: Vec2, b: Vec2, gap: number, bad: boolean, wall: boolean): void => {
      const x = dist(a, b) > 1 ? pieceToCurve({ k: 'line', a, b }) : null;
      if (x) (curves.push(x), of.push({ gap, bad, wall }));
    };
    for (const w of walls) line(w.a, w.b, -1, false, true);
    gaps.forEach((g, i) => {
      if (g.wide && !wide) return;
      line(g.p[0], g.q[0], i, false, false);
      line(g.p[1], g.q[1], i, false, false);
    });
    for (const { a, b } of rounds) line(a, b, -1, true, false);
    for (const [a, b] of blots) line(a, b, -1, true, false);
    return { curves, of };
  };
  // 굽은 벽: 벽의 도면층에 놓였고 문이 도는 호가 아닌 것
  const rounds: Bow[] = [];
  const bow = (pts: readonly Vec2[], long: number, lid: number): void => {
    const flat = pts.reduce((l, p, i) => (i ? l + dist(p, pts[i - 1]!) : 0), 0);
    const k = flat > 0 ? Math.max(1, (long * frame.mm) / flat) : 1;
    for (let i = 1; i < pts.length; i++) rounds.push({ a: pts[i - 1]!, b: pts[i]!, k, lid });
  };
  const bent = new Set<Bend>();
  const ovals: Bend[] = [];
  const broad = bends.filter((b) => dist(b.a, b.b) * frame.mm >= 300);
  for (const b of bends) {
    const pts = b.pts.map((p) => toPlan(frame, p));
    const r = b.r * frame.mm;
    // 제 문짝이 있어야 문이다(830차): 반지름이 문만 한 굽은 벽을, 다른 문의 문짝에 붙은 벽의 선 때문에 문이 도는 호로 보아 그 벽을 잃었다
    const swing = !b.full && r < 2000 && walls.length && swings.filter((w) => dist(w.c, toPlan(frame, b.c)) < 1 && Math.abs(w.r - r) < 1).some((w) => list.some(({ s }) => ((p, q) => dist(p, q) > 0.8 * r && leafOf(w, p, q))(toPlan(frame, s.a), toPlan(frame, s.b))));
    const long = pts.reduce((l, p, i) => (i ? l + dist(p, pts[i - 1]!) : 0), 0);
    // 짧은 토막은 다른 굽은 벽과 한 동그라미에 놓인 것만: 창과 창 사이의 좁은 벽이다
    const slim = long < 300 && !broad.some((o) => o !== b && dist(o.c, b.c) * frame.mm <= 2 * SLIP && Math.abs(o.r - b.r) * frame.mm <= SLIP);
    if (swing || (b.full && r < 1000) || long < 1 || slim) continue;
    bent.add(b);
    bow(finer(b, frame.mm).map((p) => toPlan(frame, p)), b.long ?? 0, -1);
    // 벽 하나의 안쪽 선과 바깥 선은 한 곳이다
    const at = pts[pts.length >> 1]!;
    // 창으로 끊긴 타원 벽도 한 곳이다
    if (isRound(b, frame.mm) || doubts.some((d) => d.why === 'oval' && dist(d.at, at) < THICK) || ovals.some((o) => !!o.axes && !!b.axes && dist(o.c, b.c) * frame.mm <= 2 * SLIP && Math.abs(o.r - b.r) * frame.mm <= THICK)) continue;
    ovals.push(b);
    doubts.push({ why: 'oval', at });
  }
  // 굽은 벽의 개구부도 막는다: 막지 않으면 그 방이 바깥과 이어진다
  const panes = ink.bends.filter((b) => !bent.has(b));
  const curved = curvedWalls([...bent], panes, ink.mm);
  for (const p of roundSpots(curved)) doubts.push({ why: 'curve', at: toPlan(frame, p) });
  const lids = [...roundLids(curved), ...ovalLids([...bent], panes, ink.mm)].map((l: Lid, i): PlanRead['lids'][number] => {
    const pts = l.pts.map((p) => toPlan(frame, p));
    bow(pts, l.long, i);
    return { ends: [pts[0]!, pts.at(-1)!], at: toPlan(frame, l.at), w: l.long * frame.mm, glass: l.glass };
  });
  // 해치로만 그린 벽: 둘레에 벽의 선이 없다
  const blots: [Vec2, Vec2][] = [];
  for (const f of ink.fills) {
    if (!isWall(f.layer) || said(f)) continue;
    const ring = f.ring.map((p) => toPlan(frame, p));
    const sides = ring.map((p, i) => [p, ring[(i + 1) % ring.length]!] as [Vec2, Vec2]);
    const on = (p: Vec2): boolean => touching(tree, p.x - 5, p.y - 5, p.x + 5, p.y + 5).some((i) => ((w) => Math.abs(cross(minus(w.b, w.a), minus(p, w.a))) <= 5 * dist(w.a, w.b))(walls[i]!));
    const [all, bare] = sides.reduce(([m, n], [p, q]) => ((l) => [m + l, n + ([0.25, 0.5, 0.75].filter((t) => !on({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) })).length > 1 ? l : 0)])(dist(p, q)), [0, 0] as [number, number]);
    if (bare < 0.5 * all) continue;
    blots.push(...sides);
    doubts.push({ why: 'hatch', at: ring.reduce((s, p) => ({ x: s.x + p.x / ring.length, y: s.y + p.y / ring.length }), { x: 0, y: 0 }) });
  }
  const opt = { mergeTol: SAME, sampleTol: 2, gapTol: 0 };
  const full = build(true);
  const graph = buildGraph(full.curves, opt);
  // 매달린 끝: 어디에도 이어지지 않은 벽의 선
  const raw = arrange(full.curves, opt);
  const degree = new Map<number, number>();
  for (const p of raw.pieces) if (p.alive) for (const v of [p.va, p.vb]) degree.set(v, (degree.get(v) ?? 0) + 1);
  for (const p of raw.pieces) {
    if (!p.alive || !full.of[p.curve]!.wall || p.len < 300) continue;
    for (const v of [p.va, p.vb]) if (degree.get(v) === 1) doubts.push({ why: 'loose', at: { x: raw.vx[v]!, y: raw.vy[v]! } });
  }
  for (const g of gaps) if (g.wide) doubts.push({ why: 'wide', at: mid(mid(g.p[0], g.q[0]), mid(g.p[1], g.q[1])) });

  const inner = gaps.some((g) => g.wide) ? build(false) : full;
  const cells = inner === full ? graph : buildGraph(inner.curves, opt);
  const { rims, posts } = bodiesOf(raw, full.of, rimsOf(graph, full.of));
  return { frame, walls, tree, gaps, rims, posts, rooms: roomsOf(cells, inner.of), doubts, curved, ends: courses.flatMap((c) => c.ends.map((e): [Vec2, Vec2] => ((at): [Vec2, Vec2] => [c.out(at[0], e.lo), c.out(at[1], e.hi)])(e.len < e.hi - e.lo && Math.abs(e.at[0] - e.at[1]) > 4.5 ? e.at : [e.u, e.u]))), bent: rounds, lids, hinges: swings.map((w) => w.c) };
}

/** 구간들이 u0 ~ u1에서 덮은 길이 */
function covers(list: readonly { u0: number; u1: number }[], u0: number, u1: number): number {
  let [at, sum] = [u0, 0];
  for (const g of [...list].sort((p, q) => p.u0 - q.u0)) {
    if (g.u1 <= at) continue;
    sum += Math.min(g.u1, u1) - Math.max(g.u0, at);
    at = g.u1;
  }
  return sum;
}
const mid = (p: Vec2, q: Vec2): Vec2 => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
/** 점이 개구부의 네모 둘레(벽 두께만큼)에 있는지 */
function within(g: Gap, p: Vec2): boolean {
  const u = minus(g.q[0], g.p[0]);
  const l = Math.hypot(u.x, u.y);
  const w = minus(p, g.p[0]);
  return (w.x * u.x + w.y * u.y) / l > -60 && (w.x * u.x + w.y * u.y) / l < l + 60 && Math.abs(cross(u, w)) / l < THICK;
}
/** 자리마다 그 곁의 것들: 같은 크기의 칸 */
function near<T>(list: readonly T[], at: (t: T) => Vec2, r: number): (p: Vec2) => T[] {
  const cells = new Map<string, T[]>();
  for (const t of list) ((p, k = `${Math.floor(p.x / r)},${Math.floor(p.y / r)}`) => cells.set(k, [...(cells.get(k) ?? []), t]))(at(t));
  return (p) => (list.length ? [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cells.get(`${Math.floor(p.x / r) + i},${Math.floor(p.y / r) + j}`) ?? [])) : []);
}

/** 이어진 두 벽 줄 사이에 마구리 둘과 유리의 줄이 있는 자리 */
function glazed(c: Course, courses: readonly Course[]): Gap[] {
  const over = courses.find((o) => Math.abs(cross(o.e, c.e)) > 0.999);
  if (!over) return [];
  // 벽 두께만 한 짧은 가로줄: 마구리
  const jambs = over.runs.flatMap((r) => (r.u1 - r.u0 >= THIN && r.u1 - r.u0 <= THICK ? [((p, q) => ({ u: (p.x + q.x) / 2, lo: Math.min(p.y, q.y), hi: Math.max(p.y, q.y) }))(c.into(over.out(r.u0, r.v)), c.into(over.out(r.u1, r.v)))] : [])).sort((p, q) => p.u - q.u);
  const out: Gap[] = [];
  const spans = c.runs.filter((r) => r.u1 - r.u0 >= 3 * LEAST);
  const by = near(jambs, (j) => ({ x: j.u, y: (j.lo + j.hi) / 2 }), THICK);
  const got = new Map<string, { a: (typeof jambs)[number]; b: (typeof jambs)[number]; n: number }>();
  for (const r of spans) {
    const at = (u: number): (typeof jambs)[number] | undefined => by({ x: u, y: r.v }).find((j) => Math.abs(j.u - u) <= SAME && r.v > j.lo + 5 && r.v < j.hi - 5);
    const [a, b] = [at(r.u0), at(r.u1)];
    if (!a || !b || Math.abs(a.lo - b.lo) > SAME || Math.abs(a.hi - b.hi) > SAME) continue;
    const key = `${jambs.indexOf(a)},${jambs.indexOf(b)}`;
    got.set(key, { a, b, n: (got.get(key)?.n ?? 0) + 1 });
  }
  for (const { a, b } of got.values()) {
    // 두 면의 줄이 그 자리를 지나야 벽 속의 창이다
    if (![a.lo, a.hi].every((v) => c.runs.some((r) => Math.abs(r.v - v) <= SAME && r.u0 <= a.u + SAME && r.u1 >= b.u - SAME))) continue;
    out.push({ kind: 'window', p: [c.out(a.u, a.lo), c.out(a.u, a.hi)], q: [c.out(b.u, b.lo), c.out(b.u, b.hi)], w: b.u - a.u, wide: false });
  }
  return out;
}

type From = readonly { gap: number; bad: boolean; wall: boolean }[];
export const boundsOf = (list: readonly Edge[]): [number, number, number, number] => list.reduce<[number, number, number, number]>((b, { a, b: q }) => [Math.min(b[0], a.x, q.x), Math.min(b[1], a.y, q.y), Math.max(b[2], a.x, q.x), Math.max(b[3], a.y, q.y)], [Infinity, Infinity, -Infinity, -Infinity]);
/** 꼭짓점을 그 변의 선 위로 내린 자리. SAME 안의 두 점은 하나로 합쳐지므로(나눠 그린 벽의 이음이 방의 귀 곁에 올 때), 합친 점을 그대로 쓰면 벽의 면이 그만큼 옮겨 간다(807차 검토: 7905를 7903으로 적었다) */
export function onLine(g: Graph, p: Graph['pieces'][number], v: number): Vec2 {
  const [x, y, c] = [g.vx[v]!, g.vy[v]!, g.curves[p.curve]!];
  if (c.kind !== 'line') return { x, y };
  const u = minus(c.b, c.a);
  const t = ((x - c.a.x) * u.x + (y - c.a.y) * u.y) / (u.x * u.x + u.y * u.y);
  return { x: c.a.x + t * u.x, y: c.a.y + t * u.y };
}
/** 면을 도는 반모서리들을 변으로 */
function edgesOf(g: Graph, of: From, walk: readonly number[]): Edge[] {
  return walk.map((h) => {
    const { gap, bad } = of[g.pieces[h >> 1]!.curve]!;
    const p = g.pieces[h >> 1]!;
    return { a: onLine(g, p, g.start(h)), b: onLine(g, p, g.end(h)), gap, bad };
  });
}
/** 반모서리마다 한 번씩 돈 고리들 */
function* walks(g: Graph): Generator<number[]> {
  const seen = new Uint8Array(g.pieces.length * 2);
  for (let h = 0; h < seen.length; h++) {
    if (seen[h] || !g.pieces[h >> 1]!.alive) continue;
    const w = g.walk(h);
    if (!w.length) seen[h] = 1;
    for (const x of w) seen[x] = 1;
    if (w.length > 2) yield w;
  }
}
const ringOf = (list: readonly Edge[]): { xs: number[]; ys: number[] } => ({ xs: list.map((e) => e.a.x), ys: list.map((e) => e.a.y) });

/** 바깥 고리들: 다른 것 안에 들지 않은 것만 */
function rimsOf(g: Graph, of: From): Edge[][] {
  const all: { edges: Edge[]; xs: number[]; ys: number[]; area: number }[] = [];
  for (const w of walks(g)) {
    const edges = edgesOf(g, of, w);
    const { xs, ys } = ringOf(edges);
    const area = signedArea(xs, ys);
    if (area < 0) all.push({ edges, xs, ys, area: -area });
  }
  all.sort((p, q) => q.area - p.area);
  const out: typeof all = [];
  for (const r of all) if (!out.some((o) => pointInRing(r.xs[0]!, r.ys[0]!, o.xs, o.ys))) out.push(r);
  return out.map((r) => r.edges);
}

/**
 * 이어진 벽들의 무리(건물)마다의 변 모두. 닫히지 않은 둘레도 남는다: 쪽마다 가장 바깥의 것만 보므로 안쪽의 변은 가려진다. 다른 건물 안에 든 것과 홀로 선 기둥은 뺀다
 */
function bodiesOf(g: Graph, of: From, rings: readonly Edge[][]): { rims: Edge[][]; posts: number } {
  const up = new Map<number, number>();
  const top = (v: number): number => {
    let r = v;
    for (let p = up.get(r); p !== undefined && p !== r; p = up.get(r)) r = p;
    for (let p = v; p !== r; ) [p] = [up.get(p) ?? r, up.set(p, r)];
    return r;
  };
  for (const p of g.pieces) if (p.alive) up.set(top(p.va), top(p.vb));
  const lumps = new Map<number, Edge[]>();
  for (const p of g.pieces) {
    if (!p.alive) continue;
    const { gap, bad } = of[p.curve]!;
    const k = top(p.va);
    const e = { a: onLine(g, p, p.va), b: onLine(g, p, p.vb), gap, bad };
    const had = lumps.get(k);
    if (had) had.push(e);
    else lumps.set(k, [e]);
  }
  const shut = rings.map((r) => ({ box: boundsOf(r), ...ringOf(r) }));
  const all = [...lumps.values()].map((edges) => ({ edges, box: boundsOf(edges) })).filter(({ edges, box: b }) => {
    const p = edges[0]!.a;
    return !shut.some((o) => (o.box[2] - o.box[0]) * (o.box[3] - o.box[1]) > 1.01 * (b[2] - b[0]) * (b[3] - b[1]) && pointInRing(p.x, p.y, o.xs, o.ys));
  });
  const big = all.filter(({ box: b }) => b[2] - b[0] > 1500 || b[3] - b[1] > 1500);
  return { rims: (big.length ? big : all).map((x) => x.edges), posts: big.length ? all.length - big.length : 0 };
}

/** 방으로 보는 가장 작은 네모의 변. 벽 속(THICK까지)에는 들지 않는다 */
const WIDE = 800;
/** 그 안에 WIDE × WIDE의 네모가 드는지: 가로 띠마다 놓인 구간을 위로 이어 본다 */
export function roomy(edges: readonly Pick<Edge, 'a' | 'b'>[]): boolean {
  // 조금 기운 긴 벽의 속은 가로로 자르면 넓다(819차): 넓이와 둘레로 잰 두께가 가장 작은 방보다 얇으면 띠다
  const [area, per] = edges.reduce(([m, l], { a, b }) => [m + a.x * b.y - b.x * a.y, l + dist(a, b)], [0, 0]);
  if (Math.abs(area!) / per! < WIDE / 2 - SAME) return false;
  const ys = edges.flatMap((e) => [e.a.y, e.b.y]).sort((p, q) => p - q);
  const cuts = ys.filter((y, i) => !i || y - ys[i - 1]! > SAME);
  let live: { x0: number; x1: number; h: number }[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const h = cuts[i + 1]! - cuts[i]!;
    const m = (cuts[i]! + cuts[i + 1]!) / 2;
    const xs = edges.flatMap(({ a, b }) => (a.y > m !== b.y > m ? [a.x + ((m - a.y) / (b.y - a.y)) * (b.x - a.x)] : [])).sort((p, q) => p - q);
    const next: typeof live = [];
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const [x0, x1] = [xs[k]!, xs[k + 1]!];
      if (x1 - x0 < WIDE) continue;
      next.push({ x0, x1, h });
      for (const l of live) ((p, q) => q - p >= WIDE && next.push({ x0: p, x1: q, h: l.h + h }))(Math.max(l.x0, x0), Math.min(l.x1, x1));
    }
    if (next.some((l) => l.h >= WIDE)) return true;
    live = next;
  }
  return false;
}

/** 방으로 볼 닫힌 자리들: 벽 속과 좁은 자리를 뺀 것. 위에서 아래로, 왼쪽에서 오른쪽으로 */
function roomsOf(g: Graph, of: From): PlanRoom[] {
  const faces: { edges: Edge[]; xs: number[]; ys: number[]; area: number; comp: number }[] = [];
  const isles: typeof faces = [];
  for (const w of walks(g)) {
    const edges = edgesOf(g, of, w);
    const { xs, ys } = ringOf(edges);
    const area = signedArea(xs, ys);
    (area > 0 ? faces : isles).push({ edges, xs, ys, area: Math.abs(area), comp: g.comp[g.start(w[0]!)]! });
  }
  const out: PlanRoom[] = [];
  for (const f of faces) {
    const [x0, y0, x1, y1] = boundsOf(f.edges);
    if (f.area < 1e6 || x1 - x0 < WIDE || y1 - y0 < WIDE) continue;
    const own = isles.filter((r) => r.comp !== f.comp && r.area < f.area && r.xs[0]! > x0 && r.xs[0]! < x1 && r.ys[0]! > y0 && r.ys[0]! < y1 && pointInRing(r.xs[0]!, r.ys[0]!, f.xs, f.ys));
    const edges = [...f.edges, ...own.flatMap((r) => r.edges)];
    if (!roomy(edges)) continue;
    out.push({ edges, ring: f.edges.map((e) => e.a), area: f.area });
  }
  const top = (r: PlanRoom): [number, number] => ((b) => [b[0], b[3]])(boundsOf(r.edges));
  return out.sort((p, q) => ((a, b) => (Math.abs(a[1] - b[1]) > 600 ? b[1] - a[1] : a[0] - b[0]))(top(p), top(q)));
}
