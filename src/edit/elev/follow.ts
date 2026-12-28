/**
 * 넣은 전개도가 지금의 어느 방인지(820차). 평면을 통째로 옮기거나 돌리면 그릴 때의 자리에 그 방이 없다: 벽들의 꼴(폭 · 모서리 줄 · 개구부의 자리)이 그대로인 방을 찾는다. 화면을 모른다. 규칙은 모두 정한 것이다
 *  - 같은 꼴의 방이 하나뿐일 때만 그 방이다. 둘 이상이면 이름, 함께 옮겨진 방향 표시, 다른 방들이 함께 옮겨진 만큼으로 가리고, 그래도 모르면 묻는다
 *  - 그릴 때의 자리의 방이 벽 하나만 달라졌으면 그 방을 고친 것이다: 다른 데의 똑같은 방으로 건너가지 않는다
 *  - 글자는 벽을 따라간다: 평면을 돌려도 A라고 그린 벽이 A다
 * 일의 양: 묶음의 수 × 방의 수 × 벽의 수의 제곱
 */
import type { Vec2 } from '../../core/model';
import { cross, dot, far } from '../runs/plane';
import type { WallSpec } from './draw';

/** 도면 좌표의 옮김과 돌림: p → 돌리고 더한 것 */
export interface Motion {
  c: number;
  s: number;
  x: number;
  y: number;
}
export const STILL: Motion = { c: 1, s: 0, x: 0, y: 0 };
export const moved = (m: Motion, p: Vec2): Vec2 => ({ x: m.c * p.x - m.s * p.y + m.x, y: m.s * p.x + m.c * p.y + m.y });
export const undone = (m: Motion): Motion => ({ c: m.c, s: -m.s, x: -m.c * m.x - m.s * m.y, y: m.s * m.x - m.c * m.y });
/** 첫 벽의 왼쪽 끝과 바라보는 쪽(도면 좌표) */
export interface Pose {
  p: Vec2;
  look: Vec2;
}
const motionOf = (a: Pose, b: Pose): Motion => {
  const l = Math.hypot(a.look.x, a.look.y) * Math.hypot(b.look.x, b.look.y) || 1;
  const [c, s] = [dot(a.look, b.look) / l, cross(a.look, b.look) / l];
  return { c, s, x: b.p.x - (c * a.p.x - s * a.p.y), y: b.p.y - (s * a.p.x + c * a.p.y) };
};

/** 함께 넣은 것들 하나 */
export interface Held {
  id: string;
  name: string;
  /** 넣을 때의 벽의 수와, 남아 있는 그림의 벽들(차례 → 그림) */
  of: number;
  walls: ReadonlyMap<number, WallSpec>;
  at: Vec2;
  /** 넣을 때의 첫 벽. 819차에 넣은 것에는 없다 */
  pose: Pose | null;
  /** 방향 표시가 지금 놓인 자리 */
  sign: Vec2 | null;
}
export interface Room {
  name: string;
  at: Vec2;
  has: (p: Vec2) => boolean;
  walls: readonly { spec: WallSpec; pose: Pose }[];
}
export interface Found {
  /** 방의 차례. 모르면 -1 */
  room: number;
  /** 넣을 때의 첫 벽이 그 방의 몇째 벽인지 */
  turn: number;
  /** 그 방이 될 수 있는 것들: 사람이 고른다 */
  ask: number[];
  /** 옮겨졌다 */
  far: boolean;
}

/** 똑같은 방이 또 있어도 이만큼까지 옮겨진 것은 제자리의 방이다(mm) */
const NUDGE = 300;
const near = (a: number, b: number): boolean => Math.abs(a - b) <= 2;
/** 꼴만 견준다: 높이와 부호는 설정이 바꾼다. 문인지 창인지는 사람이 정한 것을 잃었을 수 있다 */
const alike = (a: WallSpec, b: WallSpec): boolean =>
  near(a.w, b.w) && a.steps.length === b.steps.length && a.steps.every((s, i) => near(s.x, b.steps[i]!.x)) &&
  a.opens.length === b.opens.length && a.opens.every((o, i) => ((q) => near(o.x0, q.x0) && near(o.x1, q.x1) && (o.kind === q.kind || o.kind === 'unsure' || q.kind === 'unsure'))(b.opens[i]!));
/** 첫 벽을 몇째 벽으로 보면 모두 같은지 */
const turnsOf = (h: Held, r: Room): number[] => (!h.walls.size || h.of !== r.walls.length ? [] : r.walls.flatMap((_, k) => ([...h.walls].every(([i, w]) => alike(w, r.walls[(i + k) % r.walls.length]!.spec)) ? [k] : [])));

/** picks = 사람이 고른 방의 안쪽 점. k = 도면 단위 하나의 mm */
export function follow(helds: readonly Held[], rooms: readonly Room[], k: number, picks: ReadonlyMap<string, Vec2> = new Map()): { found: Found[]; motion: Motion | null } {
  const SAME = 3 / k;
  /** 제자리에서: 바라보는 쪽이 가장 가까운 벽이 첫 벽이다 */
  const turnAt = (h: Held, r: Room, by: Motion): number => {
    if (!h.pose) return 0;
    const at = moved(by, h.pose.p);
    const look = { x: by.c * h.pose.look.x - by.s * h.pose.look.y, y: by.s * h.pose.look.x + by.c * h.pose.look.y };
    const off = r.walls.map(({ pose }) => Math.abs(Math.atan2(cross(look, pose.look), dot(look, pose.look))));
    if (off[0]! < 0.2) return 0;
    const least = off.reduce((m, v) => Math.min(m, v), Infinity);
    return off.reduce((b, v, i) => (v < least + 0.1 && (b < 0 || far(r.walls[i]!.pose.p, at) < far(r.walls[b]!.pose.p, at)) ? i : b), -1);
  };
  const list = helds.map((h) => {
    const other = (r: Room): boolean => !!h.name && !!r.name && h.name !== r.name;
    const twins = rooms.flatMap((r, i) => ((turns) => (turns.length && !other(r) ? [{ i, turns }] : []))(turnsOf(h, r)));
    const here = rooms.findIndex((r) => r.has(h.at));
    // 제자리의 방이 꼴은 같아도 이름이 다르고, 이름까지 같은 방이 따로 있으면 옆방이 옮겨 온 것이다
    return { h, here, turns: here < 0 || (twins.length && other(rooms[here]!)) ? [] : turnsOf(h, rooms[here]!), twins };
  });
  type One = (typeof list)[number];
  /** 그 방이면 어떻게 옮겨진 것인지들. 819차에 넣은 것은 방의 자리로만 안다 */
  const motions = ({ h }: One, i: number, turns: readonly number[]): Motion[] => (h.pose ? turns.map((t) => motionOf(h.pose!, rooms[i]!.walls[t]!.pose)) : turns.includes(0) ? [{ ...STILL, x: rooms[i]!.at.x - h.at.x, y: rooms[i]!.at.y - h.at.y }] : []);
  /** 어느 것이든 옮겨지지 않은 것이면 */
  const still = ({ h }: One, l: readonly Motion[], by = SAME): boolean => l.some((m) => Math.abs(m.s) < 1e-3 && m.c > 0 && far(moved(m, h.at), h.at) <= by);
  // --- 옮겨진 것이 분명한 것들 -------------------------------------------------------------------
  const votes: { m: Motion; n: number }[] = [];
  const vote = (l: readonly Motion[], n = 1): void => {
    for (const m of l) {
      const had = votes.find((v) => Math.hypot(v.m.c - m.c, v.m.s - m.s) < 1e-3 && list.every(({ h }) => far(moved(v.m, h.at), moved(m, h.at)) <= SAME));
      if (had) had.n += n / l.length;
      else votes.push({ m, n: n / l.length });
    }
  };
  for (const x of list) {
    const { h, here, turns, twins } = x;
    const pick = picks.get(h.id);
    if (pick) {
      const i = rooms.findIndex((r) => r.has(pick));
      const by = i >= 0 ? motions(x, i, turnsOf(h, rooms[i]!)) : [];
      if (by.length && !still(x, by)) vote(by);
      continue;
    }
    // 방향 표시가 그 방의 자리로 함께 옮겨졌다
    const by = h.sign && far(h.sign, h.at) > SAME ? twins.flatMap((t) => motions(x, t.i, t.turns).filter((m) => far(moved(m, h.at), h.sign!) <= SAME)) : [];
    const here0 = turns.length ? motions(x, here, turns) : [];
    if (by.length) vote(by.slice(0, 1));
    // 제자리의 방이 그대로다. 조금 옮겨졌을 수 있다
    else if (here0.length) (still(x, here0) || twins.length < 2) && vote(still(x, here0) ? [STILL] : here0, twins.length < 2 ? 1 : 0.5);
    else if (twins.length === 1 && !turns.length && (here < 0 || (h.name && rooms[here]!.name !== h.name && rooms[twins[0]!.i]!.name === h.name))) vote(motions(x, twins[0]!.i, twins[0]!.turns));
    // 그 자리에 다른 방이 있고 꼭 같은 방이 하나뿐인 것: 홀로는 모르지만 둘이 같은 만큼 옮겨졌으면 옮겨진 것이다
    else if (twins.length === 1 && !turns.length) vote(motions(x, twins[0]!.i, twins[0]!.turns), 0.5);
  }
  const motion = votes.reduce<{ m: Motion; n: number } | null>((b, v) => (!b || v.n > b.n + 1e-9 ? v : b), null)?.m ?? null;
  const most = votes.reduce((m, v) => Math.max(m, v.n), 0);
  // 하나뿐인 약한 증거나, 저마다 다르게 말하는 것으로는 정하지 않는다
  const gone = motion && (motion === STILL || most < 1 - 1e-9 || votes.filter((v) => v.n > most - 1e-9).length > 1) ? null : motion;
  // --- 하나씩 -----------------------------------------------------------------------------------
  const found = list.map((x): Found => {
    const { h, here, turns, twins } = x;
    const got = (room: number, turn: number, away: boolean): Found => ({ room, turn, ask: [], far: away });
    const pick = picks.get(h.id);
    const picked = pick ? rooms.findIndex((r) => r.has(pick)) : -1;
    if (picked >= 0) return got(picked, turnsOf(h, rooms[picked]!)[0] ?? turnAt(h, rooms[picked]!, STILL), picked !== here || !still(x, motions(x, picked, turnsOf(h, rooms[picked]!))));
    if (gone) {
      const at = moved(gone, h.at);
      for (const t of twins) for (const [q, m] of motions(x, t.i, t.turns).entries()) if (Math.hypot(m.c - gone.c, m.s - gone.s) < 1e-3 && far(moved(m, h.at), at) <= SAME) return got(t.i, h.pose ? t.turns[q]! : 0, true);
      // 옮긴 뒤에 고친 방
      if (!turns.length) for (const i of [rooms.findIndex((r) => r.has(at))]) if (i >= 0) return got(i, turnAt(h, rooms[i]!, gone), true);
    }
    if (here >= 0) {
      const t = turnAt(h, rooms[here]!, STILL);
      const by = motions(x, here, turns);
      if (turns.length && (twins.length < 2 || !by.length || still(x, by, NUDGE / k))) return got(here, turns.includes(t) ? t : turns[0]!, !turns.includes(t) || !still(x, by));
      // 똑같은 방이 없으면 이 방을 고친 것이다. 있어도 방향 표시와 첫 벽이 제자리이고 벽 하나만 달라졌으면 그렇다. 나머지는 묻는다
      const r = rooms[here]!;
      const stays = (): boolean => !!h.sign && far(h.sign, h.at) <= SAME && !!h.pose && far(r.walls[t]!.pose.p, h.pose.p) <= SAME && h.of === r.walls.length && [...h.walls].filter(([i, w]) => !alike(w, r.walls[(i + t) % r.walls.length]!.spec)).length < 2;
      if (!turns.length && (!twins.length || stays())) return got(here, t, false);
      return { room: -1, turn: 0, ask: [...new Set([here, ...twins.map((q) => q.i)])], far: true };
    }
    if (twins.length === 1) return got(twins[0]!.i, twins[0]!.turns[0]!, true);
    // 방향 표시가 든 방
    const by = h.sign ? rooms.findIndex((r) => r.has(h.sign!)) : -1;
    if (by >= 0 && (!twins.length || twins.some((q) => q.i === by))) return got(by, twins.find((q) => q.i === by)?.turns[0] ?? 0, true);
    return { room: -1, turn: 0, ask: twins.map((q) => q.i), far: true };
  });
  return { found, motion: gone };
}
