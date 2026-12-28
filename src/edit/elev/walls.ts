/**
 * 방의 전개도에 그릴 벽(ROOMELEV — 819차): 방의 둘레를 방 안에 서서 바라본 벽 하나하나로 나누고, 벽마다 왼쪽 끝에서 잰 폭 · 문과 창의 자리 · 모서리 줄을 낸다. 화면을 모른다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 보는 법: 방 안에 서서 그 벽을 똑바로 바라본다. 둘레를 시계 방향으로 돌면 벽을 왼쪽에서 오른쪽으로 지나간다. 그래서 벽의 왼쪽 끝은 시계 방향으로 앞선 끝이고, 펼쳐 이으면 다음 벽이 오른쪽에 붙는다
 *  - 글자: 도면의 위쪽(북쪽)을 바라보는 벽이 A이고 시계 방향으로 B · C · D다. 위쪽을 보는 벽이 둘이면 더 위에 있는 것, 같으면 왼쪽의 것이 A다
 *  - 한 벽: 한 줄에 놓인 것들과, 10°보다 덜 꺾인 것들, 얕게 꺾였다가 같은 쪽을 보는 것들(튀어나온 기둥 · 벽감). 꺾인 데마다 모서리 줄을 긋고, 옆에서 보이는 면은 폭이 없다. 폭은 편 길이다
 *  - 굽은 벽은 곧은 벽에 매끈하게 이어져도 따로 한 벽이다. 폭은 휜 길이를 편 것이고(820차), 거기 뚫린 문과 창의 폭도 벽을 따라 잰다
 * 일의 양: 둘레의 변의 수
 */
import type { Vec2 } from '../../core/model';
import { cross, dot, far, mid, sub, unit } from '../runs/plane';
import type { Hole, RoomRead } from '../wallqty/read';

/** 이보다 덜 꺾이면 이어진 한 벽이다. 1°보다 덜 꺾인 것은 곧은 것이다. 굽은 벽의 토막 사이는 30° */
const [STRAIGHT, BEND, CURVE] = [1, 10, 30].map((d) => Math.sin((d * Math.PI) / 180)) as [number, number, number];
/** 이만큼까지 어긋난 것은 꺾인 것이 아니다: 벽의 두 끝이 한 점으로 합쳐지며 옮겨진 것 */
const SLOP = 5;
/** 튀어나온 데와 들어간 데를 한 벽으로 볼 깊이(mm)의 처음 값 */
export const DEEP = 600;

export interface Opening {
  /** 왼쪽 끝에서 */
  x0: number;
  x1: number;
  hole: Hole;
}
export interface Step {
  x: number;
  /** 왼쪽에서 오른쪽으로 가며 앞으로 나옴 · 뒤로 들어감 · 비스듬히 꺾임 */
  k: 'out' | 'in' | 'bend';
  /** 옆에서 보이는 면의 깊이(820차): 그림에는 폭이 없지만 타일은 붙는다. 비스듬한 옆면에는 없다 */
  d?: number;
}
export interface Wall {
  /** 폭(mm) */
  w: number;
  /** 왼쪽 끝과 오른쪽 끝(셈하는 좌표), 바라보는 쪽 */
  from: Vec2;
  to: Vec2;
  look: Vec2;
  /** 둘레를 따라간 점들. 도면에 칠한다 */
  line: Vec2[];
  steps: Step[];
  opens: Opening[];
  /** 굽은 벽이 들었다 */
  bent: boolean;
}

/** 둘레의 한 토막을 왼쪽에서 오른쪽으로 */
interface Seg {
  l: Vec2;
  r: Vec2;
  hole: Hole | null;
  bad: boolean;
  /** 길이. 굽은 벽이면 휜 길이 */
  long: number;
  spots: { a: Vec2; b: Vec2; hole: Hole }[];
}
/** 꺾이지 않은 토막들 */
interface Plane {
  segs: Seg[];
  long: number;
  u: Vec2;
}
const dirOf = (s: Seg): Vec2 => unit(sub(s.r, s.l));
/** 두 방향이 이만큼(사인)보다 덜 꺾였는지 */
const along = (u: Vec2, v: Vec2, least: number): boolean => dot(u, v) > 0 && Math.abs(cross(u, v)) < least;

/** 방 하나의 벽들: A부터 시계 방향. up = 도면의 위쪽(셈하는 좌표) */
export function wallsIn(room: Pick<RoomRead, 'rim' | 'spots'>, up: Vec2, deep = DEEP): Wall[] {
  const segs: Seg[] = [...room.rim].reverse().flatMap(({ a, b, hole, bad, k = 1 }) => (far(a, b) > 0.5 ? [{ l: b, r: a, hole, bad, long: k * far(a, b), spots: room.spots.filter((s) => onSeg(a, b, s.a) && onSeg(a, b, s.b)) }] : [])).filter((s, i, all) => {
    // 벽의 면과 개구부를 막은 줄이 어긋난 만큼의 토막은 벽이 아니다
    const [u, d] = [dirOf(all[(i + all.length - 1) % all.length]!), sub(s.r, s.l)];
    return far(s.l, s.r) > SLOP || Math.abs(dot(u, d)) >= Math.abs(cross(u, d));
  });
  if (segs.length < 3) return [];
  // --- 꺾이지 않은 토막들로 ------------------------------------------------------------------
  const joins = (p: Seg, q: Seg): boolean => p.bad === q.bad && (along(dirOf(p), dirOf(q), p.bad ? CURVE : BEND) || (dot(dirOf(p), dirOf(q)) > 0 && Math.abs(cross(dirOf(p), dirOf(q))) * Math.min(far(p.l, p.r), far(q.l, q.r)) <= SLOP));
  const start = segs.findIndex((s, i) => !joins(segs[(i + segs.length - 1) % segs.length]!, s));
  if (start < 0) return [];
  const planes: Plane[] = [];
  segs.forEach((_, i) => {
    const [s, was] = [segs[(start + i) % segs.length]!, segs[(start + i + segs.length - 1) % segs.length]!];
    if (i && joins(was, s)) planes.at(-1)!.segs.push(s);
    else planes.push({ segs: [s], long: 0, u: dirOf(s) });
  });
  // 벽의 귀는 두 면이 만나는 점이다: 비스듬한 벽에서는 합쳐진 끝점을 면으로 내린 자리가 몇 mm 짧고, 구석에 붙은 개구부를 막은 줄은 벽의 면에서 몇 mm 비켜 있다
  const face = (list: readonly Seg[]): Seg | undefined => list.find((s) => !s.hole && !s.bad && far(s.l, s.r) >= 40 * SLOP) ?? list.find((s) => !s.bad && far(s.l, s.r) >= 10 * SLOP);
  planes.forEach((p, i) => {
    const q = planes[(i + 1) % planes.length]!;
    const [s, t, end, start] = [face([...p.segs].reverse()), face(q.segs), p.segs.at(-1)!, q.segs[0]!];
    const k = s && t ? cross(dirOf(s), dirOf(t)) : 0;
    if (!s || !t || Math.abs(k) < BEND || end.bad || start.bad) return;
    const [u, d] = [dirOf(s), cross(sub(t.l, s.r), dirOf(t)) / k];
    const x = { x: s.r.x + u.x * d, y: s.r.y + u.y * d };
    if (Math.max(far(x, end.r), far(x, start.l)) > 2 * SLOP) return;
    [end.r, start.l] = [x, x];
    for (const e of [end, start]) e.long = far(e.l, e.r);
  });
  for (const p of planes) [p.long, p.u] = [p.segs.reduce((n, s) => n + s.long, 0), unit(sub(p.segs.at(-1)!.r, p.segs[0]!.l))];
  // --- 얕게 꺾였다가 같은 쪽을 보는 것은 한 벽 -----------------------------------------------------
  const n = planes.length;
  const next = (i: number, d: number): number => (i + d + n) % n;
  const jog = planes.map((p, i) => ((a, b) => n > 3 && p.long <= deep && !p.segs.some((s) => s.hole || s.spots.length || s.bad) && along(a.u, b.u, BEND) && Math.abs(cross(a.u, p.u)) > 0.7)(planes[next(i, -1)]!, planes[next(i, 1)]!));
  // 모두 얕게 꺾인 것뿐이면 하나하나가 벽이다
  if (jog.every((x) => x)) jog.fill(false);
  const done = new Set<number>();
  const out: (Wall & { at: number })[] = [];
  for (let i = 0; i < n; i++) {
    if (jog[i] || done.has(i)) continue;
    // 옆으로 이어진 것들: 얕게 꺾인 것을 사이에 두고 하나씩 건너간다. 귀에 선 기둥의 앞면은 옆의 벽에서는 꺾인 데이면서 이 벽의 면이다
    const list = [i];
    while (jog[next(list[0]!, -1)] && list.length < n / 2) list.unshift(next(list[0]!, -2));
    while (jog[next(list.at(-1)!, 1)] && list.length < n / 2) list.push(next(list.at(-1)!, 2));
    for (const k of list) if (!jog[k]) done.add(k);
    out.push({ ...assemble(planes, list, next), at: i });
  }
  // --- 북쪽의 것부터 시계 방향 ------------------------------------------------------------------
  const off = (w: Wall): number => Math.abs(Math.atan2(cross(up, w.look), dot(up, w.look)));
  const least = out.reduce((m, w) => Math.min(m, off(w)), Infinity);
  const side = { x: up.y, y: -up.x };
  const first = out.filter((w) => off(w) < least + 0.01).sort((p, q) => ((a, b) => (Math.abs(a - b) > 1 ? b - a : dot(mid(p.from, p.to), side) - dot(mid(q.from, q.to), side)))(dot(mid(p.from, p.to), up), dot(mid(q.from, q.to), up)))[0];
  const k = first ? out.indexOf(first) : 0;
  return [...out.slice(k), ...out.slice(0, k)].map(({ at: _, ...w }) => w);
}
function onSeg(a: Vec2, b: Vec2, p: Vec2): boolean {
  const u = unit(sub(b, a));
  const s = dot(u, sub(p, a));
  return Math.abs(cross(u, sub(p, a))) < 10 && s > -5 && s < far(a, b) + 5;
}

/** 토막들을 왼쪽에서 오른쪽으로 이은 벽 하나 */
function assemble(planes: readonly Plane[], list: readonly number[], next: (i: number, d: number) => number): Wall {
  const main = list.reduce((m, i) => (planes[i]!.long > planes[m]!.long ? i : m), list[0]!);
  const { u } = planes[main]!;
  const out: Wall = { w: 0, from: planes[list[0]!]!.segs[0]!.l, to: planes[list.at(-1)!]!.segs.at(-1)!.r, look: { x: -u.y, y: u.x }, line: [planes[list[0]!]!.segs[0]!.l], steps: [], opens: [], bent: false };
  let x = 0;
  let was: Seg | null = null;
  let end: Vec2 | null = null;
  list.forEach((i, k) => {
    if (k) {
      const side = planes[next(list[k - 1]!, 1)]!;
      const [a, b] = [side.segs[0]!.l, side.segs.at(-1)!.r];
      // 방은 오른쪽에 있다: 오른쪽으로 꺾이면 앞으로 나온 것이다
      const kind = cross(u, sub(b, a)) < 0 ? 'out' : 'in';
      const wide = Math.max(0, dot(u, sub(b, a)));
      // 비스듬히 꺾인 옆면은 그만큼 보인다. 벽의 두 줄이 조금 어긋난 것은 모서리가 아니다
      if (Math.abs(cross(u, sub(b, a))) > SLOP) out.steps.push({ x, k: kind, ...(wide > SLOP ? {} : { d: far(a, b) }) }, ...(wide > SLOP ? [{ x: x + wide, k: kind } as const] : []));
      x += wide;
      out.line.push(b);
      was = end = null;
    }
    for (const s of planes[i]!.segs) {
      const { long } = s;
      // 토막 사이의 틈이나 겹침도 폭이다
      if (end) x += dot(dirOf(s), sub(s.l, end));
      end = s.r;
      if (was && !s.hole && !was.hole && !s.bad && !was.bad && !along(dirOf(was), dirOf(s), STRAIGHT) && Math.abs(cross(dirOf(was), dirOf(s))) * Math.min(long, far(was.l, was.r)) > SLOP) out.steps.push({ x, k: 'bend' });
      if (s.hole) {
        const last = out.opens.at(-1);
        if (last && last.hole === s.hole && Math.abs(last.x1 - x) <= 2 * SLOP) last.x1 = x + long;
        else out.opens.push({ x0: x, x1: x + long, hole: s.hole });
      }
      const d = dirOf(s);
      for (const p of s.spots) ((a, b) => out.opens.push({ x0: x + Math.max(0, Math.min(a, b)), x1: x + Math.min(long, Math.max(a, b)), hole: p.hole }))(dot(d, sub(p.a, s.l)), dot(d, sub(p.b, s.l)));
      out.bent ||= s.bad;
      x += long;
      out.line.push(s.r);
      if (!was || long > 10 * SLOP) was = s;
    }
  });
  out.w = x;
  out.opens.sort((p, q) => p.x0 - q.x0);
  return out;
}
/** 벽의 글자: A ~ Z, 그다음은 A2 · B2 */
export const letterOf = (i: number): string => String.fromCharCode(65 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26) + 1) : '');
