/**
 * 주차 구획을 넣은 값과 견주어 재는 셈(PARKING — 810차). mm로만 본다. 법의 기준값은 알지 못한다: 사용자가 넣은 폭 · 길이 · 차로의 폭 · 사이 · 회전 반지름과만 견준다. 규칙은 모두 정한 것이다
 *  - 차로의 폭: 구획의 앞에서, 줄에 직각으로, 맨 먼저 만나는 것(벽 · 기둥 · 맞은편 구획)까지. 비스듬한 구획도 구획의 방향이 아니라 차로의 방향에 직각으로 잰다. 기둥이 튀어나왔으면 기둥까지다
 *  - 앞을 모르는 구획(그려져 있던 것)은 더 멀리 트인 쪽이 앞이다. 벽에 붙은 쪽은 앞이 아니다
 *  - 기둥과의 사이: 옆선에서 잰다. 뒤쪽 벽에 붙은 것은 보지 않는다. 구획 안으로 들어온 것은 그만큼을 말한다
 *  - 도는 자리: 찍은 길의 꺾인 데를 그 반지름의 호로 잇고, 폭의 반보다 가까운 것이 있는지 본다. 두 꺾임 사이가 짧아 그 반지름으로 돌 수 없는 데도 말한다
 * 일의 양: 구획의 수 × 곁에 든 선
 */
import type { Vec2 } from '../../core/model';
import { Cells } from './find';
import { around } from './row';

export interface Bay {
  /** 네 귀. 앞의 둘이 뒤쪽(줄의 선)이고 도는 차례다 */
  q: readonly Vec2[];
  w: number;
  l: number;
  /** 줄의 방향(단위 벡터) */
  e: Vec2;
  /** 차로가 놓인 쪽(줄에 직각인 단위 벡터). 모르면 null */
  out: Vec2 | null;
}
export interface Seg {
  a: Vec2;
  b: Vec2;
}
const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
/** 보이는 끝: 이보다 먼 것은 트인 것이다(mm) */
export const OPEN = 15000;

/** 좌표가 [x0, x1] 안인 토막 */
function clipX(a: Vec2, b: Vec2, x0: number, x1: number): [Vec2, Vec2] | null {
  const d = b.x - a.x;
  if (!d) return a.x >= x0 && a.x <= x1 ? [a, b] : null;
  const [t0, t1] = [(x0 - a.x) / d, (x1 - a.x) / d].sort((p, q) => p - q) as [number, number];
  const [s, e] = [Math.max(0, t0), Math.min(1, t1)];
  return s < e ? [s, e].map((t) => ({ x: a.x + d * t, y: a.y + (b.y - a.y) * t })) as [Vec2, Vec2] : null;
}

/** 재는 데 쓰는 것: 벽 · 기둥의 선과 구획들 */
export class Lot {
  private readonly wallCells = new Cells(3000);
  private readonly bayCells = new Cells(3000);
  constructor(
    readonly bays: readonly Bay[],
    readonly walls: readonly Seg[],
  ) {
    walls.forEach((s, i) => this.wallCells.put(i, s.a, s.b));
    bays.forEach((b, i) => b.q.forEach((p, k) => this.bayCells.put(i, p, b.q[(k + 1) % 4]!)));
  }
  /** 구획 i에서 줄에 직각인 n 쪽이 트인 거리와, 막은 자리. 트였으면 OPEN. shut = 그쪽 변이 벽에 붙어 있다 */
  ahead(i: number, n: Vec2): { d: number; at: Vec2 | null; shut: boolean } {
    const b = this.bays[i]!;
    const back = mid(b.q[0]!, b.q[1]!);
    const to = (p: Vec2): Vec2 => ({ x: dot(sub(p, back), b.e), y: dot(sub(p, back), n) });
    const own = b.q.map(to);
    // 직각인 것과 나란한 것은 가장 먼 변이, 비스듬한 것은 그쪽의 짧은 변이 차로에 닿는다
    const top = [...own].sort((p, q) => q.y - p.y).slice(0, 2);
    const flat = Math.abs(top[0]!.y - top[1]!.y) < 1;
    const mouth = flat ? top : own[2]!.y + own[3]!.y > own[0]!.y + own[1]!.y ? [own[2]!, own[3]!] : [own[0]!, own[1]!];
    const y0 = top[0]!.y;
    const [x0, x1] = [Math.min(mouth[0]!.x, mouth[1]!.x) + 10, Math.max(mouth[0]!.x, mouth[1]!.x) - 10];
    let [d, at, shut]: [number, Vec2 | null, boolean] = [OPEN, null, false];
    const look = (a: Vec2, c: Vec2, wall: boolean): void => {
      const t = clipX(to(a), to(c), x0, x1);
      if (!t) return;
      if (wall && Math.abs(t[0].y - y0) < 50 && Math.abs(t[1].y - y0) < 50 && Math.abs(t[1].x - t[0].x) > 0.5 * (x1 - x0)) shut = true;
      // 구획의 앞선에 놓인 선은 막은 것이 아니다. 앞선을 가로지르는 선은 0이다
      if (Math.max(t[0].y, t[1].y) < y0 + 5) return;
      const p = t[0].y < t[1].y ? t[0] : t[1];
      const v = Math.max(0, p.y - y0);
      if (v < d) [d, at] = [v, { x: back.x + b.e.x * p.x + n.x * p.y, y: back.y + b.e.y * p.x + n.y * p.y }];
    };
    const far = [x0, x1].flatMap((x) => [y0, y0 + OPEN].map((y) => ({ x: back.x + b.e.x * x + n.x * y, y: back.y + b.e.y * x + n.y * y })));
    const [bx0, by0, bx1, by1] = around(far);
    for (const k of this.wallCells.near(bx0, by0, bx1, by1)) look(this.walls[k]!.a, this.walls[k]!.b, true);
    for (const k of this.bayCells.near(bx0, by0, bx1, by1)) if (k !== i) this.bays[k]!.q.forEach((p, m) => look(p, this.bays[k]!.q[(m + 1) % 4]!, false));
    return { d, at, shut };
  }
  /** 차로가 놓인 쪽에서 잰 폭 */
  aisle(i: number): { d: number; at: Vec2 | null } {
    const { e, out } = this.bays[i]!;
    const front = this.ahead(i, out ?? { x: -e.y, y: e.x });
    if (out) return front;
    const back = this.ahead(i, { x: e.y, y: -e.x });
    return front.shut !== back.shut ? (front.shut ? back : front) : back.d > front.d ? back : front;
  }
  /** 옆선에서 기둥 · 벽까지. 구획 안으로 들어왔으면 음수로 그 깊이 */
  beside(i: number, clear: number): { d: number; at: Vec2 } | null {
    const b = this.bays[i]!;
    const [o, ex] = [b.q[0]!, unit(sub(b.q[1]!, b.q[0]!))];
    const fy = unit(sub(b.q[3]!, b.q[0]!));
    const area = ex.x * fy.y - ex.y * fy.x;
    const long = Math.hypot(b.q[3]!.x - o.x, b.q[3]!.y - o.y);
    /** 옆선에 직각인 거리와 길이 쪽의 자리 */
    const to = (p: Vec2): Vec2 => ((d) => ({ x: (d.x * fy.y - d.y * fy.x) * Math.sign(area), y: (ex.x * d.y - ex.y * d.x) / area }))(sub(p, o));
    let best: { d: number; at: Vec2 } | null = null;
    const [x0, y0, x1, y1] = around(b.q);
    for (const k of this.wallCells.near(x0 - clear, y0 - clear, x1 + clear, y1 + clear)) {
      const { a, b: c } = this.walls[k]!;
      const [p, q] = [to(a), to(c)];
      // 뒤와 앞의 선에 붙은 것은 빼고, 길이 안에 든 토막만
      const t = clipX({ x: p.y, y: p.x }, { x: q.y, y: q.x }, 10, long - 10);
      if (!t) continue;
      const [m, n] = [Math.min(t[0].y, t[1].y), Math.max(t[0].y, t[1].y)];
      const d = n <= 0 ? -n : m >= b.w ? m - b.w : -Math.min(n, b.w - m);
      if (d >= clear - 0.5 || Math.abs(d) < 1e-6 * b.w && clear <= 0) continue;
      if (!best || d < best.d) best = { d, at: mid(a, c) };
    }
    return best && (best.d < -1 || clear > 0) ? best : null;
  }
}
const mid = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const unit = (p: Vec2): Vec2 => ((l) => ({ x: p.x / l, y: p.y / l }))(Math.hypot(p.x, p.y) || 1);

// --- 도는 자리 --------------------------------------------------------------------------

export interface TurnNote {
  /** 몇째 꺾임인지(1부터). 곧은 데면 0 */
  no: number;
  /** hit 걸림, short 그 반지름으로 돌 자리가 모자람 */
  why: 'hit' | 'short';
  /** 걸리는 깊이, 또는 돌 수 있는 가장 큰 반지름(mm) */
  by: number;
  at: Vec2;
}
/** 길을 따라 폭 wide인 차가 지날 때. radius = 가운데 선의 반지름. 돌 수 없는 꺾임은 그 자리에서 돌 수 있는 만큼으로 보고 걸리는지도 본다 */
export function driveAlong(path: readonly Vec2[], radius: number, wide: number, things: readonly Seg[]): { notes: TurnNote[]; line: Vec2[] } {
  const pts = path.filter((p, i) => !i || Math.hypot(p.x - path[i - 1]!.x, p.y - path[i - 1]!.y) > 1);
  const notes: TurnNote[] = [];
  const legs = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i]!.x, p.y - pts[i]!.y));
  /** 꺾임마다 돌아선 각과, 그 반지름에 드는 곧은 길 */
  const bends = pts.map((p, i) => {
    if (!i || i === pts.length - 1) return { turn: 0, need: 0 };
    const [u, v] = [unit(sub(p, pts[i - 1]!)), unit(sub(pts[i + 1]!, p))];
    const turn = Math.atan2(u.x * v.y - u.y * v.x, dot(u, v));
    return { turn, need: Math.abs(turn) > 0.01 ? radius * Math.tan(Math.min(Math.abs(turn), 3.1) / 2) : 0 };
  });
  // 이웃한 두 꺾임이 한 길을 나눠 쓴다: 모자라면 드는 만큼에 맞춰 나눈다
  const rate = legs.map((l, i) => Math.min(1, l / (bends[i]!.need + bends[i + 1]!.need || 1e-9)));
  const pieces: { a: Vec2; b: Vec2; no: number; sag: number }[] = [];
  const line: Vec2[] = [pts[0]!];
  const go = (p: Vec2, no: number, sag = 0): void => {
    pieces.push({ a: line.at(-1)!, b: p, no, sag });
    line.push(p);
  };
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!;
    const { turn, need } = bends[i]!;
    if (!need) {
      go(p, 0);
      continue;
    }
    const k = Math.min(rate[i - 1]!, rate[i]!);
    const r = radius * k;
    if (k < 1 - 1e-9) notes.push({ no: i, why: 'short', by: r, at: p });
    const t = need * k;
    const [u, v] = [unit(sub(p, pts[i - 1]!)), unit(sub(pts[i + 1]!, p))];
    const [from, side] = [{ x: p.x - u.x * t, y: p.y - u.y * t }, Math.sign(turn)];
    const c = { x: from.x - u.y * side * r, y: from.y + u.x * side * r };
    go(from, 0);
    const n = Math.max(2, Math.ceil(Math.abs(turn) / (Math.PI / 90)));
    const a0 = Math.atan2(from.y - c.y, from.x - c.x);
    for (let j = 1; j <= n; j++) go(j === n ? { x: p.x + v.x * t, y: p.y + v.y * t } : { x: c.x + r * Math.cos(a0 + (turn * j) / n), y: c.y + r * Math.sin(a0 + (turn * j) / n) }, i, r * (1 - Math.cos(Math.abs(turn) / n / 2)));
  }
  const cells = new Cells(3000);
  things.forEach((s, i) => cells.put(i, s.a, s.b));
  const worst = new Map<number, TurnNote>();
  let straight = 0;
  pieces.forEach(({ a, b, no, sag }, i) => {
    // 곧은 데는 이어진 것끼리 하나로 말한다
    const key = no || -(pieces[i - 1]?.no === 0 && i ? straight : ++straight);
    for (const j of cells.near(Math.min(a.x, b.x) - wide, Math.min(a.y, b.y) - wide, Math.max(a.x, b.x) + wide, Math.max(a.y, b.y) + wide)) {
      const s = things[j]!;
      const [d, at] = apart(a, b, s.a, s.b);
      const by = wide / 2 + sag - d;
      if (by > 0.5 && (worst.get(key)?.by ?? 0) < by) worst.set(key, { no, why: 'hit', by, at });
    }
  });
  return { notes: [...notes, ...worst.values()].sort((a, b) => a.no - b.no), line };
}
/** 두 선분의 가장 가까운 거리와 둘째 것의 그 자리 */
function apart(a: Vec2, b: Vec2, c: Vec2, d: Vec2): [number, Vec2] {
  const on = (p: Vec2, u: Vec2, v: Vec2): Vec2 => ((w) => ((t) => ({ x: u.x + w.x * t, y: u.y + w.y * t }))(Math.max(0, Math.min(1, dot(sub(p, u), w) / (dot(w, w) || 1)))))(sub(v, u));
  const cr = (p: Vec2, q: Vec2, r: Vec2): number => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  if (cr(a, b, c) * cr(a, b, d) < 0 && cr(c, d, a) * cr(c, d, b) < 0) {
    const t = cr(a, b, c) / (cr(a, b, c) - cr(a, b, d));
    return [0, { x: c.x + (d.x - c.x) * t, y: c.y + (d.y - c.y) * t }];
  }
  const ways: [Vec2, Vec2][] = [[a, on(a, c, d)], [b, on(b, c, d)], [on(c, a, b), c], [on(d, a, b), d]];
  return ways.map(([p, q]): [number, Vec2] => [Math.hypot(p.x - q.x, p.y - q.y), q]).reduce((m, x) => (x[0] < m[0] ? x : m));
}
