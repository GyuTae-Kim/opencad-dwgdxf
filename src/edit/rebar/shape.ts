/**
 * 철근 한 가닥의 모양(REBAR — 813차): 도면의 선들을 끝에서 끝으로 이어 변과 꺾인 각으로. 길이는 그려진 선의 가운데를 따라 잰 것이고, 모서리의 호는 호의 길이다
 *  - 갈라지거나 떨어진 선은 한 가닥이 아니다: 어느 길인지 고르지 않는다
 *  - 뒤집거나 거꾸로 놓은 것은 같은 모양이다. 변은 1 mm, 각은 0.5도까지 같게 본다
 * 표의 그림은 비례가 아니다: 짧은 변도 보이게 늘인다. 치수는 실제의 것이다
 */
import type { Vec2 } from '../../core/model';
import { type Piece, flattenPiece, pieceLength, pieceSize } from '../geom/curve';
import { cross, dot, far, sub, unit } from '../runs/plane';

/** 곧은 변 또는 굽은 변. turn = 앞의 변에서 꺾인 각(왼쪽이 +) */
export interface Leg {
  long: number;
  turn: number;
  /** 굽은 변의 반지름과 돈 각. 원이 아니면 r = 0 */
  bow?: { r: number; sweep: number };
}
export interface Shape {
  legs: Leg[];
  long: number;
  shut: boolean;
  /** 펴서 이은 점들(mm) */
  pts: Vec2[];
}
/** 끝이 이만큼(mm) 안이면 이어진 것이다 */
export const TOUCH = 2;

/** 선들을 이어 한 줄로. 도면의 좌표에서 받아 k(도면 단위 하나의 실제 mm)를 곱한다 */
export function shapeOf(parts: readonly (readonly Piece[])[], k: number): Shape | 'split' | null {
  const items = parts.flatMap((pieces) => {
    const list = pieces.map((pc) => ({ pc, pts: flattenPiece(pc, pieceSize(pc) / 400).map((p) => ({ x: p.x * k, y: p.y * k })) })).filter((x) => x.pts.length > 1 && far(x.pts[0]!, x.pts.at(-1)!) + pieceLength(x.pc) * k > 1e-6);
    return list.length ? [{ list, a: list[0]!.pts[0]!, b: list.at(-1)!.pts.at(-1)! }] : [];
  });
  if (!items.length) return null;
  // 끝에서 끝으로. 한 끝에 셋이 모이면 갈라진 것이다
  const left = new Set(items);
  const ends = (p: Vec2): number => items.reduce((n, x) => n + (far(x.a, p) <= TOUCH ? 1 : 0) + (far(x.b, p) <= TOUCH ? 1 : 0), 0);
  if (items.some((x) => ends(x.a) > 2 || ends(x.b) > 2)) return 'split';
  const free = items.find((x) => ends(x.a) === 1) ?? items.find((x) => ends(x.b) === 1);
  const first = free ?? items[0]!;
  const line: { pc: Piece; pts: Vec2[]; back?: boolean }[] = [];
  const back = (x: (typeof items)[number]): typeof line => [...x.list].reverse().map((y) => ({ pc: y.pc, pts: [...y.pts].reverse(), back: true }));
  let at: Vec2;
  if (ends(first.a) === 1 || !free) (line.push(...first.list), (at = first.b));
  else (line.push(...back(first)), (at = first.a));
  left.delete(first);
  while (left.size) {
    const x = [...left].find((y) => far(y.a, at) <= TOUCH || far(y.b, at) <= TOUCH);
    if (!x) return 'split';
    if (far(x.a, at) <= TOUCH) (line.push(...x.list), (at = x.b));
    else (line.push(...back(x)), (at = x.a));
    left.delete(x);
  }
  const start = line[0]!.pts[0]!;
  const shut = far(start, at) <= TOUCH && (line.length > 1 || line[0]!.pc.k !== 'line');
  const legs: Leg[] = [];
  let dir: Vec2 | null = null;
  const angle = (u: Vec2, v: Vec2): number => Math.atan2(cross(u, v), dot(u, v));
  for (const { pc, pts, back: turned } of line) {
    const [u, v] = [unit(sub(pts[1]!, pts[0]!)), unit(sub(pts.at(-1)!, pts.at(-2)!))];
    const long = pieceLength(pc) * k;
    const last = legs.at(-1);
    if (pc.k === 'line') {
      const turn = dir ? angle(dir, u) : 0;
      // 곧게 이어 그린 것은 한 변이다
      if (last && !last.bow && Math.abs(turn) < 0.0087) last.long += long;
      else legs.push({ long, turn });
    } else {
      const round = pc.k === 'arc';
      const sweep = round ? (turned ? -pc.sw : pc.sw) : pts.slice(2).reduce((s, p, i) => s + angle(sub(pts[i + 1]!, pts[i]!), sub(p, pts[i + 1]!)), 0);
      // 편 첫 토막은 접선에서 반 칸 돌아 있다
      const lean = round ? sweep / (pts.length - 1) / 2 : 0;
      const turn = dir ? angle(dir, u) - lean : 0;
      legs.push({ long, turn: Math.abs(turn) < 0.0087 ? 0 : turn, bow: { r: round ? pc.r * k : 0, sweep } });
      const [c, s] = [Math.cos(lean), Math.sin(lean)];
      dir = { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
      continue;
    }
    dir = v;
  }
  if (shut && dir) {
    // 닫힌 것은 첫 변의 꺾임도 센다. 곧은 변의 가운데에서 시작했으면 두 토막은 한 변이다
    const u = unit(sub(line[0]!.pts[1]!, line[0]!.pts[0]!));
    const turn = angle(dir, u);
    if (Math.abs(turn) < 0.0087 && legs.length > 1 && !legs[0]!.bow && !legs.at(-1)!.bow) ((last) => (legs[0] = { ...legs[0]!, long: legs[0]!.long + last.long, turn: last.turn }))(legs.pop()!);
    else legs[0] = { ...legs[0]!, turn: Math.abs(turn) < 0.0087 ? 0 : turn };
  }
  return { legs, long: legs.reduce((n, l) => n + l.long, 0), shut, pts: line.flatMap((x, i) => (i ? x.pts.slice(1) : x.pts)) };
}

/** 거꾸로 따라간 변들 */
const reversed = (s: Shape): Leg[] => {
  const n = s.legs.length;
  return s.legs.map((_, i) => {
    const own = s.legs[n - 1 - i]!;
    const turn = i ? s.legs[n - i]!.turn : s.shut ? s.legs[0]!.turn : 0;
    return { ...own, turn: -turn, ...(own.bow ? { bow: { r: own.bow.r, sweep: -own.bow.sweep } } : {}) };
  });
};
export function sameShape(a: Shape, b: Shape): boolean {
  const n = a.legs.length;
  if (n !== b.legs.length || a.shut !== b.shut || Math.abs(a.long - b.long) > 1) return false;
  const like = (p: readonly Leg[], q: readonly Leg[], sign: number, from: number): boolean =>
    p.every((x, i) => {
      const y = q[(i + from) % n]!;
      return Math.abs(x.long - y.long) <= 1 && Math.abs(x.turn - sign * y.turn) <= 0.0087 && !x.bow === !y.bow && (!x.bow || (Math.abs(x.bow.r - y.bow!.r) <= 1 && Math.abs(x.bow.sweep - sign * y.bow!.sweep) <= 0.0087));
    });
  const r = reversed(b);
  // 닫힌 것은 어느 변에서 시작했는지도 상관없다
  for (let from = 0; from < (a.shut ? n : 1); from++) if (like(a.legs, b.legs, 1, from) || like(a.legs, b.legs, -1, from) || like(a.legs, r, 1, from) || like(a.legs, r, -1, from)) return true;
  return false;
}
/** 변의 치수들: 「300 + 4500 + 300」 */
export const dimsText = (s: Shape): string => s.legs.map((l) => `${l.bow && l.bow.r ? `R${Math.round(l.bow.r)} ` : ''}${Math.round(l.long)}`).join(' + ');

export interface Figure {
  lines: Vec2[][];
  texts: { text: string; at: Vec2; turn: number }[];
}
/** 표의 칸(w × tall, 왼쪽 아래가 0, 0)에 드는 그림. h = 치수 글자의 높이 */
export function figureOf(s: Shape, w: number, tall: number, h: number): Figure {
  const top = s.legs.reduce((m, l) => Math.max(m, l.long), 0);
  // 모서리의 작은 호는 각진 귀로 그리고, 크게 굽었거나 닫힌 것은 비례대로 그린다
  const bent = s.legs.some((l) => l.bow && (l.long > 0.25 * top || !l.bow.r));
  let pts: Vec2[];
  let marks: { i: number; long: number }[] = [];
  if (bent || s.shut) {
    pts = s.pts;
    if (!bent) {
      const straight = s.legs.filter((l) => !l.bow);
      // 닫힌 것의 변은 편 점에서 같은 차례의 토막이다
      let at = 0;
      const near = (d: number): number => {
        let [i, sum] = [1, 0];
        while (i < pts.length - 1 && sum + far(pts[i - 1]!, pts[i]!) < d) (sum += far(pts[i - 1]!, pts[i]!), i++);
        return i;
      };
      for (const l of s.legs) (straight.includes(l) && marks.push({ i: near(at + l.long / 2), long: l.long }), (at += l.long));
    }
  } else {
    pts = [{ x: 0, y: 0 }];
    let dir = 0;
    for (const l of s.legs) {
      dir += l.turn + (l.bow ? l.bow.sweep : 0);
      if (l.bow) continue;
      const long = Math.max(0.16, (l.long / top) ** 0.6);
      const p = pts.at(-1)!;
      pts.push({ x: p.x + Math.cos(dir) * long, y: p.y + Math.sin(dir) * long });
      marks.push({ i: pts.length - 1, long: l.long });
    }
  }
  // 가장 긴 변이 눕게 돌린다
  const main = pts.slice(1).reduce((m, p, i) => ((d) => (d > m.d + 1e-9 ? { d, i } : m))(far(p, pts[i]!)), { d: 0, i: 0 }).i;
  const lie = unit(sub(pts[main + 1]!, pts[main]!));
  const turned = pts.map((p) => ({ x: p.x * lie.x + p.y * lie.y, y: p.y * lie.x - p.x * lie.y }));
  const [x0, x1, y0, y1] = turned.reduce(([a, b, c, d], p) => [Math.min(a, p.x), Math.max(b, p.x), Math.min(c, p.y), Math.max(d, p.y)] as [number, number, number, number], [Infinity, -Infinity, Infinity, -Infinity] as [number, number, number, number]);
  const pad = 1.9 * h;
  const k = Math.min((w - 2 * pad) / Math.max(x1 - x0, 1e-9), (tall - 2 * pad) / Math.max(y1 - y0, 1e-9));
  const put = (p: Vec2): Vec2 => ({ x: w / 2 + (p.x - (x0 + x1) / 2) * k, y: tall / 2 + (p.y - (y0 + y1) / 2) * k });
  const line = turned.map(put);
  const c = line.reduce((m, p) => ({ x: m.x + p.x / line.length, y: m.y + p.y / line.length }), { x: 0, y: 0 });
  if (marks.length > 9) marks = [];
  const texts = marks.map(({ i, long }) => {
    const [a, b] = [line[i - 1]!, line[i]!];
    const u = unit(sub(b, a));
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // 그림의 바깥쪽에. 곧은 한 변이면 위에
    const out = Math.abs(cross(u, sub(c, m))) < 1e-6 * w ? 1 : -Math.sign(cross(u, sub(c, m)));
    let turn = Math.atan2(u.y, u.x);
    let side = out;
    if (turn > Math.PI / 2 + 1e-6 || turn <= -Math.PI / 2 + 1e-6) (turn += turn > 0 ? -Math.PI : Math.PI);
    if (marks.length === 1) side = Math.cos(Math.atan2(u.y, u.x)) >= 0 ? 1 : -1;
    return { text: String(Math.round(long)), at: { x: m.x - u.y * side * 0.95 * h, y: m.y + u.x * side * 0.95 * h }, turn };
  });
  return { lines: [line], texts: bent ? [{ text: `L=${Math.round(s.long)}`, at: { x: w / 2, y: 0.8 * h }, turn: 0 }] : texts };
}
