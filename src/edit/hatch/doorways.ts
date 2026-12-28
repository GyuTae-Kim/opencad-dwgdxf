/**
 * 방의 둘레에 난 문 · 창 · 트인 데를 찾아 폭을 재는 셈(방 면적표의 마감 물량 — 787차). AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다.
 * 둘레의 고리(boundary.ts)는 문에서 열린 문짝과 문이 도는 호를, 창에서 유리의 줄을 따라간다. 걸레받이와 벽면적에는 그 자리에서 벽이 끊긴 폭이 든다.
 *
 *  - 문: 문이 도는 호와 문짝이 있거나, 끊긴 벽의 한쪽에 그 폭만 한 문짝이 떠 있거나, 그 자리의 줄이 문의 도면층 · 블록에 있다. 폭은 호의 반지름이 아니라 벽에서 벽까지다(문틀이 든다)
 *  - 창: 벽 두께 사이에 나란한 줄이 끝에서 끝까지 놓였다. 두 면의 줄과 가운데 줄 하나, 또는 가운데의 두 줄. 창의 도면층 · 블록에 있어도 창이다
 *  - 트인 데: 막고 잰 열린 자리(openings.ts)에 아무 줄도 없다
 *  - 가르지 못함: 줄 하나로만 막힌 자리, 문턱만 두 줄인 자리, 어긋나 겹친 두 짝(미닫이 문도 창도 그림이 같다), 모서리에서 막은 자리. 빼지 않고 몇 곳인지 말한다
 *    그 자리에 그려진 것의 자(ink)를 함께 답한다: 사용자가 정한 것을 다음에도 쓸지 견준다(roomfinish.ts의 settle)
 *  - 확실하지 않음(odd): 둘레가 문짝에서 벽까지 이은 선이나 벽 속을 지난다, 문이 도는 호가 벽에 달렸는데 문을 찾지 못했다, 문짝에 가린 데가 있다. 폭과 걸레받이를 믿을 수 없다
 *  - 벽: 그 밖의 것. 벽에서 나온 덧기둥, 벽감, 벽에 붙은 가구는 둘레 그대로다. 벽 속의 마감선은 그 벽의 다른 토막에도 있으면 창이 아니다
 *
 * 일의 양: 둘레의 변마다 벽 두께 안에 놓인 조각만 상자 나무로 찾는다(둘레의 변 × 그 곁의 조각)
 */
import type { Vec2 } from '../../core/model';
import { type Piece, pathSignedArea, pieceAt, pieceBox, pieceLength, reversePiece } from '../geom/curve';
import { type BoxTree, boxTree, climb } from '../pdfsnap';
import { cross, dot, minus, unit } from './jambs';

/** 도면층과 블록의 이름이 말하는 것. either = 문이나 창(창호) */
export type Says = 'door' | 'window' | 'either' | null;
/** 둘레 곁에 보이는 조각 */
export interface Mark {
  pc: Piece;
  says: Says;
}
/** unsure = 가르지 못했다, wall = 사용자가 벽이라고 했다(여기서는 내지 않는다) */
export type WayKind = 'door' | 'window' | 'open' | 'unsure' | 'wall';
export interface Way {
  kind: WayKind;
  /** 벽이 끊긴 두 끝 */
  a: Vec2;
  b: Vec2;
  /** 벽에서 벽까지의 폭 */
  w: number;
  /** 둘레가 이 자리에서 쓴 길이. 벽에 붙여 연 문짝 뒤의 벽은 뺀 것이라 폭보다 짧을 수도 있다 */
  run: number;
  /** 가르지 못한 자리에 그려진 것의 자(inkOf). 도면이 바뀐 뒤에도 그 자리가 그대로인지 견준다 */
  ink?: number[];
  /** 가르지 못한 자리를 정한 창호표의 부호(818차). 사용자가 정한 것이 먼저다 */
  mark?: string;
}

/** 닫힌 자리를 찾으며 어림해 막은 것: 열린 자리들과 벽 끝들 */
export interface Closed {
  cuts?: readonly (readonly Vec2[])[];
  bars?: readonly (readonly Vec2[])[];
}
export interface Found {
  ways: Way[];
  /** 둘레가 벽도 문도 창도 아닌 데를 지나는 자리들: 문짝에서 벽까지 이은 선, 벽 속, 풀지 못한 벽 끝. 있으면 걸레받이를 믿을 수 없다 */
  odd: Vec2[][];
}

interface Side {
  a: Vec2;
  b: Vec2;
  len: number;
  /** 곧은 변의 방향 */
  u: Vec2 | null;
  /** 호의 중심 */
  c: Vec2 | null;
  /** 막고 잰 열린 자리의 차례. 아니면 -1 */
  cut: number;
  /** 막은 벽 끝인지 */
  bar: boolean;
  used: boolean;
}
/** 벽의 면 위의 자: o에서 d로 폭 w, n은 벽 쪽 */
interface Frame {
  o: Vec2;
  d: Vec2;
  n: Vec2;
  w: number;
}
/** 자로 읽은 선: u는 벽을 따라, v는 벽 속으로 */
interface Seen {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  says: Says;
  /** 벽 끝을 막은 선 */
  bar: boolean;
}
interface Row {
  v: number;
  /** 끝에서 끝까지 놓였는지와 덮은 길이, 놓인 데 */
  full: boolean;
  cover: number;
  from: number;
  to: number;
  /** 그 안에서 놓인 구간들 */
  on: (readonly [number, number])[];
}

const apart = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);
const along = (p: Vec2, e: Vec2, d: number): Vec2 => ({ x: p.x + e.x * d, y: p.y + e.y * d });
const back = (e: Vec2): Vec2 => ({ x: -e.x, y: -e.y });
/** 방이 왼쪽에 놓이게 도는 둘레에서 벽 쪽 */
const wallward = (u: Vec2): Vec2 => ({ x: u.y, y: -u.x });

/**
 * 고리 하나에서 찾는다. hole이면 방 안에 선 벽의 바깥 둘레다. marks = 그 곁에 보이는 조각(벽의 줄도 든다. 끊긴 선은 뺀다), cuts = 막고 잰 열린 자리들,
 * cap = 가장 두꺼운 벽(400 mm). 모든 길이의 자가 된다
 */
export function waysOf(loop: readonly Piece[], marks: readonly Mark[], { cuts = [], bars = [] }: Closed, cap: number, hole = false): Found {
  const tol = cap / 100;
  const thin = cap / 8;
  /** 문틀 하나의 폭과, 벽 끝에서 이만큼까지는 그 자리의 끝으로 본다 */
  const jamb = 0.15 * cap;
  const slack = 0.3 * cap;
  /** 가장 좁은 문과 창(300 mm), 문짝 하나의 폭 */
  const least = 0.75 * cap;
  const [leafMin, leafMax] = [0.6 * cap, 4 * cap];

  const sides = sidesOf();
  const n = sides.length;
  const lines = marks.flatMap(({ pc, says }) => {
    const u = pc.k === 'line' ? unit(minus(pc.b, pc.a)) : null;
    return pc.k === 'line' && u ? [{ a: pc.a, b: pc.b, u, len: apart(pc.a, pc.b), says, bar: false }] : [];
  });
  // 벽 끝을 막은 선도 벽의 마구리다
  for (const q of bars)
    for (const [i, b] of q.slice(1).entries()) {
      const u = unit(minus(b, q[i]!));
      if (u) lines.push({ a: q[i]!, b, u, len: apart(q[i]!, b), says: null, bar: true });
    }
  const arcs = marks.flatMap(({ pc }) => {
    const sweep = pc.k === 'arc' ? Math.abs(pc.sw) : pc.k === 'ell' ? Math.abs(pc.dt) : 0;
    return (pc.k === 'arc' || pc.k === 'ell') && sweep > 0.26 && sweep < 2 ? [{ c: pc.c, a: pieceAt(pc, 0), b: pieceAt(pc, 1), box: pieceBox(pc) }] : [];
  });
  const lineTree = boxTree(lines.length, (i) => ((l) => ({ minX: Math.min(l.a.x, l.b.x), minY: Math.min(l.a.y, l.b.y), maxX: Math.max(l.a.x, l.b.x), maxY: Math.max(l.a.y, l.b.y) }))(lines[i]!));
  const arcTree = boxTree(arcs.length, (i) => arcs[i]!.box);
  const ways: Way[] = [];
  const odd: Vec2[][] = [];
  if (n < 3) return { ways, odd };

  // --- 둘레의 변 ---------------------------------------------------------------
  function sidesOf(): Side[] {
    const left = pathSignedArea({ pieces: [...loop], closed: true, z: 0 }) > 0 !== hole;
    const list: Side[] = [];
    // 직각으로 연 문짝은 벽 끝의 마구리와 한 줄이다: 경첩에서는 잇지 않는다
    const hinges = loop.flatMap((pc) => (pc.k === 'arc' || pc.k === 'ell' ? [pc.c] : []));
    const joins = (s: Side, t: Side): boolean =>
      s.cut === t.cut && s.bar === t.bar && (s.u && t.u ? Math.abs(cross(s.u, t.u)) < 1e-6 && dot(s.u, t.u) > 0 && !hinges.some((c) => apart(c, s.b) <= tol) : !!s.c && !!t.c && apart(s.c, t.c) <= tol && Math.abs(apart(s.a, s.c) - apart(t.b, t.c)) <= tol);
    for (const pc of left ? loop : [...loop].reverse().map(reversePiece)) {
      const [a, b, len] = [pieceAt(pc, 0), pieceAt(pc, 1), pieceLength(pc)];
      if (!(len > tol / 100)) continue;
      const mid = pieceAt(pc, 0.5);
      const s: Side = { a, b, len, u: pc.k === 'line' ? unit(minus(b, a)) : null, c: pc.k === 'arc' || pc.k === 'ell' ? pc.c : null, cut: pc.k === 'line' ? cuts.findIndex((q) => onPath(q, mid)) : -1, bar: pc.k === 'line' && bars.some((q) => onPath(q, mid)), used: false };
      const last = list.at(-1);
      if (last && joins(last, s)) [last.b, last.len] = [b, last.len + len];
      else list.push(s);
    }
    const [first, last] = [list[0], list.at(-1)];
    if (first && last && first !== last && joins(last, first)) {
      [first.a, first.len] = [last.a, first.len + last.len];
      list.pop();
    }
    return list;
  }
  function onPath(pts: readonly Vec2[], p: Vec2): boolean {
    return pts.slice(1).some((b, i) => Math.abs(apart(pts[i]!, p) + apart(p, b) - apart(pts[i]!, b)) <= tol / 100);
  }
  const at = (k: number): Side => sides[((k % n) + n) % n]!;
  /** 변 k를 둘레의 차례로(1) 또는 거꾸로(-1) 지나는 길 */
  const go = (k: number, step: number): { len: number; e: Vec2 | null; from: Vec2; to: Vec2 } => {
    const { len, u, a, b } = at(k);
    return step > 0 ? { len, e: u, from: a, to: b } : { len, e: u && back(u), from: b, to: a };
  };

  // --- 벽의 면에서 본 줄 ----------------------------------------------------------
  const into = ({ o, d, n: m }: Frame, p: Vec2): [number, number] => ((q) => [dot(q, d), dot(q, m)])(minus(p, o));
  const spot = ({ o, d, n: m }: Frame, u: number, v: number): Vec2 => along(along(o, d, u), m, v);
  const near = (tree: BoxTree, f: Frame, [u0, u1]: readonly [number, number], [v0, v1]: readonly [number, number]): number[] => {
    const q = [spot(f, u0, v0), spot(f, u1, v0), spot(f, u1, v1), spot(f, u0, v1)];
    const low = (of: (p: Vec2) => number): number => q.reduce((m, p) => Math.min(m, of(p)), Infinity);
    const [x0, y0, x1, y1] = [low((p) => p.x), low((p) => p.y), -low((p) => -p.x), -low((p) => -p.y)];
    return climb(tree, (a, b, c, d) => a <= x1 && c >= x0 && b <= y1 && d >= y0, Infinity)!;
  };
  /** 띠 안에 닿는 선들 */
  const seen = (f: Frame, us: readonly [number, number], vs: readonly [number, number]): Seen[] =>
    near(lineTree, f, us, vs).flatMap((i) => {
      const l = lines[i]!;
      const [[u0, v0], [u1, v1]] = [into(f, l.a), into(f, l.b)];
      return Math.max(u0, u1) >= us[0] && Math.min(u0, u1) <= us[1] && Math.max(v0, v1) >= vs[0] && Math.min(v0, v1) <= vs[1] ? [{ u0, v0, u1, v1, says: l.says, bar: l.bar }] : [];
    });
  /** 이어진 구간들로 */
  const spans = (list: readonly (readonly [number, number])[], gap: number): [number, number][] => {
    const all: [number, number][] = [];
    for (const [lo, hi] of [...list].sort((p, q) => p[0] - q[0])) {
      const last = all.at(-1);
      if (last && lo <= last[1] + gap) last[1] = Math.max(last[1], hi);
      else all.push([lo, hi]);
    }
    return all;
  };
  /** 벽과 나란한 줄들: 벽 속으로 lo에서 hi까지. plain = 문이나 창의 이름이 있는 줄은 뺀다 */
  const rowsIn = (f: Frame, lo: number, hi: number, plain = false): Row[] => {
    const list = seen(f, [-tol, f.w + tol], [lo, hi])
      .filter((s) => !(plain && s.says) && Math.abs(s.v1 - s.v0) <= tol / 2 && Math.abs(s.u1 - s.u0) > 2 * tol)
      .map((s) => ({ v: (s.v0 + s.v1) / 2, span: [Math.min(s.u0, s.u1), Math.max(s.u0, s.u1)] as const }))
      .sort((p, q) => p.v - q.v);
    const groups: (typeof list)[] = [];
    for (const s of list) {
      const last = groups.at(-1);
      if (last && s.v - last[0]!.v <= tol / 4) last.push(s);
      else groups.push([s]);
    }
    const edge = Math.min(slack, 0.2 * f.w);
    return groups.map((g) => {
      const all = spans(g.map((s) => s.span), jamb);
      const inside = all.map(([p, q]) => [Math.max(p, 0), Math.min(q, f.w)] as const).filter(([p, q]) => q > p);
      // 어긋나 겹친 두 짝이 한 줄을 나눠 쓰면 이은 줄이 아니다
      const long = g.reduce((m, s) => Math.max(m, s.span[1] - s.span[0]), 0);
      const twice = g.reduce((m, s) => m + s.span[1] - s.span[0], 0) - all.reduce((m, [p, q]) => m + q - p, 0) > tol && long < 0.7 * f.w;
      return { v: g[0]!.v, full: !twice && inside.some(([p, q]) => p <= edge && q >= f.w - edge), cover: inside.reduce((s, [p, q]) => s + q - p, 0), from: all[0]![0], to: all.at(-1)![1], on: inside };
    });
  };
  /** 벽의 면에서 벽 속으로 곧게 들어간 줄: 자리와, 그 줄을 이룬 토막들이 끝나는 깊이들(벽 두께의 한도까지). long = 한도보다 깊이 들어간다 */
  interface Cap {
    u: number;
    stops: number[];
    long: boolean;
    /** 그은 줄인지. 아니면 벽의 두 줄이 함께 끝난 자리다 */
    drawn: boolean;
  }
  const capsIn = (f: Frame, lo: number, hi: number): Cap[] => {
    const list = seen(f, [lo, hi], [-tol, cap])
      .filter((s) => Math.abs(s.u1 - s.u0) <= tol / 2)
      .map((s) => ({ u: (s.u0 + s.u1) / 2, span: [Math.min(s.v0, s.v1), Math.max(s.v0, s.v1)] as const }))
      .sort((p, q) => p.u - q.u);
    const groups: (typeof list)[] = [];
    for (const s of list) {
      const last = groups.at(-1);
      if (last && s.u - last[0]!.u <= tol / 4) last.push(s);
      else groups.push([s]);
    }
    const out = groups.flatMap((g): Cap[] => {
      const on = spans(g.map((s) => s.span), tol / 2).find(([p, q]) => p <= tol && q >= thin);
      return on ? [{ u: g[0]!.u, stops: g.map((s) => s.span[1]).filter((v) => v >= thin && v <= Math.min(on[1], 1.05 * cap)).sort((p, q) => p - q), long: on[1] > 1.05 * cap, drawn: true }] : [];
    });
    // 마구리를 긋지 않은 벽 끝: 벽의 면과 나란한 줄이 같은 데서 끝난다
    const flat = seen(f, [lo, hi], [-tol, 1.05 * cap]).flatMap((s) => (Math.abs(s.v1 - s.v0) <= tol / 2 ? [s.u0, s.u1].flatMap((u) => (u >= lo && u <= hi ? [{ u, v: (s.v0 + s.v1) / 2 }] : [])) : []));
    for (const { u, v } of flat) {
      if (v > tol || out.some((q) => Math.abs(q.u - u) <= tol)) continue;
      const stops = flat.filter((q) => q.v >= thin && Math.abs(q.u - u) <= tol).map((q) => q.v).sort((p, q) => p - q);
      if (stops.length) out.push({ u, stops, long: false, drawn: false });
    }
    return out.sort((p, q) => p.u - q.u);
  };
  /** 마구리로 잰 벽 두께. 마구리에 이어 곧게 연 문짝이나 옆방의 벽이 있으면 벽의 다른 면이 닿은 데까지: 창 쪽에는 유리의 줄이 먼저 닿으므로 양쪽에서 처음 닿은 것 가운데 깊은 쪽이다. 마구리가 아니면 Infinity.
   * half = 한쪽만 닿았다(방의 구석에 붙은 창): 먼저 닿은 것이 유리인지 벽의 면인지 모르므로 다른 끝의 것을 믿는다 */
  const deepOf = (f: Frame, { u, stops, drawn }: Cap, sidesOn: readonly number[] = [-1, 1]): { d: number; half: boolean; two: boolean } => {
    const touch = (side: number) => (v: number): boolean => seen(f, side < 0 ? [u - thin, u] : [u, u + thin], [v - tol, v + tol]).some((s) => Math.abs(s.v1 - s.v0) <= tol / 2 && (side < 0 ? Math.min(s.u0, s.u1) < u - thin / 2 : Math.max(s.u0, s.u1) > u + thin / 2));
    const met = stops.length > 1 || !drawn ? sidesOn.flatMap((side) => stops.find(touch(side)) ?? []) : [];
    const last = stops.at(-1) ?? Infinity;
    const half = met.length === 1 || sidesOn.length === 1;
    return met.length === 1 ? { d: drawn ? met[0]! : last, half, two: false } : { d: met.length ? met.reduce((m, v) => Math.max(m, v)) : last, half, two: met.length > 1 };
  };
  /** 끝들에서 잰 것으로 정한 벽 두께. 잰 것이 없으면 Infinity */
  const agreed = (all: readonly { d: number; half: boolean }[]): number => {
    const known = all.filter((q) => q.d < Infinity);
    const whole = known.filter((q) => !q.half);
    return (whole.length ? whole : known).reduce((m, q) => Math.min(m, q.d), Infinity);
  };
  /** 끝의 마구리로 잰 벽 두께. 없으면 null */
  const thickOf = (f: Frame, ends: readonly number[] = [0, f.w]): number | null => {
    const t = agreed(ends.flatMap((u) => capsIn(f, u - tol, u + tol).map((q) => deepOf(f, q))));
    return t < Infinity ? t : null;
  };

  // --- 그 자리가 무엇인지 ----------------------------------------------------------
  /** 경첩 c에서 문짝의 끝 tip까지 그은 줄이 있는지. slant = 기울기의 한도: 두꺼운 문짝은 호의 끝을 가려 tip이 그만큼 비켜 있다 */
  const leafLine = (c: Vec2, tip: Vec2, slant = 0.03): boolean => {
    const d = unit(minus(tip, c));
    const l = apart(tip, c);
    if (!d) return false;
    const f = { o: c, d, n: wallward(d), w: l };
    return seen(f, [0, l], [-0.2 * cap, 0.2 * cap]).some((s) => !s.bar && Math.abs(s.v1 - s.v0) <= slant * l && Math.min(s.u0, s.u1) <= 0.2 * cap && Math.max(s.u0, s.u1) >= 0.7 * l && Math.abs(s.u1 - s.u0) <= 1.1 * l);
  };
  // --- 문짝이 어느 쪽인지 -----------------------------------------------------------
  /** 경첩 c에서 e까지를 벽의 줄 하나가 끊기지 않고 지나가는지. off = e가 벽에서 떨어진 만큼(문짝의 두께)까지 본다 */
  const through = (c: Vec2, e: Vec2, off = tol): boolean => {
    const d = unit(minus(e, c));
    const l = apart(e, c);
    return !!d && seen({ o: c, d, n: wallward(d), w: l }, [0, l], [-off, off]).some((s) => Math.abs(s.v1 - s.v0) <= 0.08 * Math.abs(s.u1 - s.u0) && Math.min(s.u0, s.u1) <= off && Math.max(s.u0, s.u1) >= l + jamb);
  };
  /** e를 지나 같은 쪽으로 벽이 이어지는지 */
  const goesOn = (c: Vec2, e: Vec2, off = tol): boolean => {
    const d = unit(minus(e, c));
    const l = apart(e, c);
    return !!d && seen({ o: c, d, n: wallward(d), w: l }, [l, l + jamb], [-off, off]).some((s) => Math.abs(s.v1 - s.v0) <= 0.08 * Math.abs(s.u1 - s.u0) && Math.max(s.u0, s.u1) >= l + jamb);
  };
  /** c에서 e로 가는 줄이 e에서 다른 벽을 만나는지 */
  const butts = (c: Vec2, e: Vec2): boolean => {
    const d = unit(minus(e, c));
    return !!d && seen({ o: e, d, n: wallward(d), w: 0 }, [-tol, tol], [-tol, tol]).some((s) => Math.abs(s.u1 - s.u0) <= tol && Math.abs(s.v1 - s.v0) > jamb);
  };
  /**
   * 호의 두 끝 가운데 shut이 닫히는 자리인지: 1 그렇다, -1 거꾸로다(tip이 닫히는 자리), 0 모른다. 구석에 단 문을 옆벽에 붙여 열면 두 끝이 다 벽에 닿는다:
   * 문짝 쪽은 벽의 줄이 끊기지 않고 지나가고, 닫히는 쪽은 끊겨 있다
   */
  const facing = (c: Vec2, shut: Vec2, tip: Vec2): 1 | 0 | -1 => {
    const off = 0.12 * cap;
    const [a, b] = [through(c, shut), through(c, tip, off)];
    // 문짝의 끝은 떠 있다. 끊기지 않은 벽 위라면 다른 벽에 닿은 끝도 떠 있는 것이 아니다
    if (!goesOn(c, tip, off) && !(a && butts(c, tip))) return 1;
    if (a !== b) return b ? 1 : -1;
    // 닫히는 자리의 끝은 벽이다
    return a || goesOn(c, shut) ? 0 : -1;
  };
  /** 문의 표시: 문이 도는 호들이 그 폭을 채우면 door, 일부만 차지하면 part */
  const swings = (f: Frame, deep: number): { is: 'door' | 'part'; lo: number; hi: number; n: number } | null => {
    const list: [number, number][] = [];
    let vague = false;
    for (const i of near(arcTree, f, [-leafMax, f.w + leafMax], [-leafMax, deep + leafMax])) {
      const q = arcs[i]!;
      const [cu, cv] = into(f, q.c);
      // 경첩은 벽 두께 안에 있다. 그 밖에 있으면 곁의 다른 벽에 단 문의 문짝이 나란히 열린 것이다
      if (cv < -jamb / 3 || cv > deep + jamb / 3) continue;
      for (const [shut, tip] of [[q.a, q.b], [q.b, q.a]] as const) {
        const [pu, pv] = into(f, shut);
        const r = apart(shut, q.c);
        const [lo, hi] = [Math.min(cu, pu), Math.max(cu, pu)];
        if (r < leafMin || r > leafMax || Math.abs(pv - cv) > 0.12 * r || lo < -slack || hi > f.w + slack) continue;
        const way = facing(q.c, shut, tip);
        if (way < 0) continue;
        // 문짝을 긋지 않은 호는 그 자리에 꼭 맞을 때만
        if (leafLine(q.c, tip) || (Math.abs(lo) <= 2 * tol && Math.abs(hi - f.w) <= 2 * tol && Math.min(Math.abs(cv), Math.abs(cv - deep)) <= 2 * tol)) list.push([lo, hi]);
        else continue;
        if (!way) vague = true;
      }
    }
    const all = spans(list, jamb);
    const width = all.reduce((s, [p, q]) => s + q - p, 0);
    return all.length ? { is: !vague && all.length === 1 && f.w - width <= 2 * slack && width >= 0.6 * f.w ? 'door' : 'part', lo: all[0]![0], hi: all.at(-1)![1], n: list.length } : null;
  };
  /** 문짝처럼 보이는 줄이 이 방의 벽인지 */
  const onRim = (hinge: Vec2, tip: Vec2): boolean =>
    sides.some((q, k) => {
      if (!q.u || q.len < 0.8 * apart(hinge, tip) || apart(hinge, tip) < tol) return false;
      const ends = [apart(q.a, tip), apart(q.b, tip)];
      const at0 = ends[0]! <= tol ? -1 : ends[1]! <= tol ? 1 : 0;
      return at0 !== 0 && Math.abs(cross(minus(hinge, q.a), q.u)) <= tol && !at(k + at0).bar && at(k + at0).len > 0.2 * cap;
    });
  /** 호 없이 열린 문짝: 한쪽 끝에서 비스듬히나 곧게 나와 떠 있고 그 폭만 하다. 두 짝이면 저마다 반 */
  const leaves = (f: Frame, deep: number): { end: number; share: number; hinge: Vec2; tip: Vec2 }[] =>
    seen(f, [-slack, f.w + slack], [-slack, deep + slack]).flatMap((s) => {
      const l = Math.hypot(s.u1 - s.u0, s.v1 - s.v0);
      if (Math.abs(s.u1 - s.u0) > 0.98 * l || l < 1.25 * cap || l > 3 * cap) return [];
      return ([[s.u0, s.v0, s.u1, s.v1], [s.u1, s.v1, s.u0, s.v0]] as const).flatMap(([hu, hv, tu, tv]) => {
        const end = hu >= -2 * tol && hu <= 0.11 * cap ? 0 : hu >= f.w - 0.11 * cap && hu <= f.w + 2 * tol ? 1 : -1;
        // 그 자리 쪽으로 기울거나 곧게 서서 벽 두께 밖으로 나온다
        if (end < 0 || hv < -jamb || hv > deep + jamb || (end ? hu - tu : tu - hu) < -0.02 * l || (tv > -0.2 * l && tv < deep + 0.2 * l)) return [];
        const tip = spot(f, tu, tv);
        const g = { o: tip, d: f.d, n: f.n, w: 0 };
        // 문이 도는 호가 달린 문짝은 그 호가 말한다
        if (near(arcTree, g, [-jamb, jamb], [-jamb, jamb]).some((k) => apart(arcs[k]!.a, tip) <= jamb || apart(arcs[k]!.b, tip) <= jamb)) return [];
        // 둘레의 변이면서 끝에서 문짝의 두께만큼 꺾이지 않으면 이 방의 벽이다
        if (onRim(spot(f, hu, hv), tip)) return [];
        // 이미 찾은 자리에 달린 문짝은 이 자리의 것이 아니다
        if (ways.some((w) => Math.abs(l - w.w) <= 2 * jamb && [w.a, w.b].some((p) => apart(p, spot(f, hu, hv)) <= jamb) && Math.abs(dot(minus(w.b, w.a), f.d)) < 0.98 * apart(w.a, w.b) && !swung(w))) return [];
        // 막고 잰 열린 자리에서 끝난 것은 벽이다
        if (cuts.some((c) => apart(c[0]!, tip) <= tol || apart(c.at(-1)!, tip) <= tol)) return [];
        // 떠 있는 끝: 문짝의 두께 말고는 닿은 것이 없다
        const self = (u: number, v: number): boolean => Math.hypot(u - (hu - tu), v - (hv - tv)) <= tol;
        const touched = seen(g, [-tol, tol], [-tol, tol]).some((q) => !q.bar && Math.hypot(q.u1 - q.u0, q.v1 - q.v0) > jamb && !self(q.u0, q.v0) && !self(q.u1, q.v1));
        return touched ? [] : [{ end, share: l / f.w, hinge: spot(f, hu, hv), tip }];
      });
    });
  /** 그 자리를 채우는 문짝이 있으면 door. 경첩 너머로 같은 줄이 이어지면 옆방의 벽일 수도 있어 unsure */
  const ajar = (f: Frame, deep: number): 'door' | 'unsure' | null => {
    const all = leaves(f, deep);
    return fills(all.filter((q) => !walled(q) && !cornered(q, f, deep) && !barred(q.tip))) ? 'door' : fills(all) ? 'unsure' : null;
  };
  /** 문짝의 끝을 벽 끝으로 보고 막았거나, 두 줄로 그린 벽의 끝이 문짝처럼 보인다 */
  const barred = (tip: Vec2): boolean => bars.some((q) => q.some((p) => apart(p, tip) <= tol));
  /** 문짝의 줄이 경첩 너머로도 벽 두께보다 길게 이어지는지: 마구리가 아니라 벽이다 */
  const walled = ({ hinge, tip }: { hinge: Vec2; tip: Vec2 }): boolean => {
    const d = unit(minus(hinge, tip))!;
    return seen({ o: hinge, d, n: wallward(d), w: jamb }, [0, jamb], [-tol, tol]).some((x) => !x.bar && Math.abs(x.v1 - x.v0) <= tol / 2 && Math.max(x.u0, x.u1) >= 1.1 * cap);
  };
  /** 벽 너머로 연 문짝처럼 보이는 줄이 방 쪽으로도 이어지면 그 구석의 옆벽이 옆방까지 이어진 것이다 */
  const cornered = ({ hinge, tip }: { hinge: Vec2; tip: Vec2 }, f: Frame, deep: number): boolean => {
    if (into(f, tip)[1] <= deep) return false;
    const d = unit(minus(hinge, tip))!;
    return seen({ o: hinge, d, n: wallward(d), w: cap }, [0, 1.1 * cap], [-tol, tol]).some((x) => !x.bar && Math.abs(x.v1 - x.v0) <= tol / 2 && [x.u0, x.u1].some((u) => into(f, along(hinge, d, u))[1] <= -thin));
  };
  /** 문짝 하나가 그 폭만 하거나, 양쪽 끝의 둘이 저마다 반이다 */
  const fills = (list: readonly { end: number; share: number }[]): boolean =>
    list.some((q) => q.share >= 0.8 && q.share <= 1.12) || list.some((p) => p.share >= 0.44 && p.share <= 0.52 && list.some((q) => q.end !== p.end && Math.abs(q.share - p.share) <= 0.01));
  /** 떠 있는 문짝 말고 그 경첩에서 시작하는, 길이가 l인 줄의 수 */
  const alike = (hinge: Vec2, tip: Vec2, l: number): number => {
    const g = { o: hinge, d: { x: 1, y: 0 }, n: { x: 0, y: -1 }, w: 0 };
    const [tu, tv] = into(g, tip);
    return seen(g, [-tol, tol], [-tol, tol]).filter((s) => {
      const far = Math.hypot(s.u0, s.v0) <= tol ? [s.u1, s.v1] : Math.hypot(s.u1, s.v1) <= tol ? [s.u0, s.v0] : null;
      return !!far && Math.abs(Math.hypot(far[0]!, far[1]!) - l) <= 0.01 * l && Math.hypot(far[0]! - tu, far[1]! - tv) > tol;
    }).length;
  };
  /** 그 자리를 채운 것의 이름이 말하는 것 */
  const named = (f: Frame, lo: number, hi: number, share = 0.7): Says => {
    const list = seen(f, [0, f.w], [lo, hi]).filter((s) => s.says);
    const says = (['door', 'window', 'either'] as const).filter((k) => {
      const all = spans(list.filter((s) => s.says === k).map((s) => [Math.max(0, Math.min(s.u0, s.u1)), Math.min(f.w, Math.max(s.u0, s.u1))] as const), jamb);
      return all.reduce((s, [p, q]) => s + q - p, 0) >= share * f.w;
    });
    return says.length > 1 ? 'either' : (says[0] ?? null);
  };
  /** 벽 두께 안에 일부만 놓인 줄들이 함께 그 폭을 채우는지: 어긋나 겹친 두 짝 */
  const sashes = (rows: readonly Row[], w: number, t: number): boolean => rows.filter((r) => !r.full && r.v > 2 * tol && r.v < t - 2 * tol).reduce((s, r) => s + r.cover, 0) >= 0.7 * w;
  /** 벽 두께 t 안의 줄들로 본 창. some = 줄은 있으나 창인지 모른다, pair = 어긋나 겹친 두 짝, solid = 두 면의 줄뿐이다, face = 한 면의 줄뿐이다 */
  const glazing = (rows: readonly Row[], w: number, t: number): 'window' | 'some' | 'pair' | 'solid' | 'face' | null => {
    const full = rows.filter((r) => r.full);
    const inner = full.filter((r) => r.v > 2 * tol && r.v < t - 2 * tol).map((r) => r.v);
    const faces = Number(full.some((r) => r.v <= 2 * tol)) + Number(full.some((r) => r.v >= t - 2 * tol));
    const [p = 0, q = 0] = inner;
    if (inner.length > 2 || (inner.length === 2 && (q - p > 0.2 * cap || Math.abs((p + q) / 2 - t / 2) <= 0.2 * t))) return 'window';
    if (inner.length === 1 && faces === 2 && Math.min(p, t - p) > 0.11 * cap) return 'window';
    if (inner.length) return 'some';
    if (sashes(rows, w, t)) return 'pair';
    return faces === 2 ? 'solid' : faces ? 'face' : null;
  };
  const put = (kind: WayKind, a: Vec2, b: Vec2, w: number, run: number, used: readonly number[] = []): void => {
    ways.push({ kind, a, b, w, run });
    for (const k of used) at(k).used = true;
  };
  /** 벽이 끊긴 자리(막은 자리나 벽 두께만큼 들어간 자리)가 무엇인지 */
  const broken = (f: Frame, t: number | null): WayKind | null => {
    const glass = t === null ? null : glazing(rowsIn(f, -tol, t + tol), f.w, t);
    // 창의 줄과 문이 도는 호가 함께 있으면 모른다
    const swing = swings(f, t ?? 0.5 * cap);
    if (swing) return swing.is === 'door' && glass !== 'window' ? 'door' : 'unsure';
    const leaf = glass === 'window' ? null : ajar(f, t ?? 0);
    if (leaf) return leaf;
    const says = named(f, t === null ? -0.5 * cap : -tol, (t ?? 0.5 * cap) + tol);
    if (says) return says === 'either' ? 'unsure' : says;
    if (t !== null) return glass === 'window' ? glass : glass ? 'unsure' : null;
    // 한 줄 벽: 벽의 줄을 사이에 두고 같은 거리에 놓인 두 줄이면 창이다
    const all = rowsIn(f, -0.5 * cap, 0.5 * cap).filter((r) => r.from >= -jamb && r.to <= f.w + jamb);
    const rows = all.filter((r) => r.full);
    if (rows.some((p) => p.v < -tol / 2 && rows.some((q) => q.v > tol / 2 && Math.abs(p.v + q.v) <= 0.3 * (q.v - p.v)))) return 'window';
    return rows.length || all.reduce((m, r) => m + r.cover, 0) >= 0.7 * f.w ? 'unsure' : null;
  };

  // --- 끊긴 자리의 끝에서 벽의 면까지 ---------------------------------------------------
  interface Foot {
    at: Vec2;
    run: number;
    /** 벽 끝이 아니라 옆벽을 만났다: 그 방향. short = 벽 두께만큼 짧아 마구리일 수도 있다 */
    wall: Vec2 | null;
    short: boolean;
    /** 벽의 면도 옆벽도 만나지 못했다 */
    loose: boolean;
    used: number[];
  }
  /**
   * 변 k부터 step 쪽으로 가며 문틀과 마구리를 지나, 벽의 면이 시작하는 자리일 수 있는 데를 가까운 것부터 모은다. away = 그 자리에서 멀어지는 방향, hinge = 네모난 문짝이면 그 경첩.
   * 짧은 변(문틀의 폭까지)은 벽의 면일 수도 문틀일 수도 있어 둘 다 담는다: 어느 것인지는 건너편 끝의 깊이가 말한다
   */
  function feetOf(k: number, step: number, from: Vec2, away: Vec2, hinge?: Vec2): Foot[] {
    const out: Foot[] = [];
    let now: Foot = { at: from, run: 0, wall: null, short: false, loose: false, used: [] };
    /** 변 i가 벽이 아니라 아직 보지 않은 다른 문의 문짝인지: 호의 중심에서 시작해 호로 이어진다 */
    const leads = (i: number): boolean => ((q) => !!q.c && !q.used && apart(go(i, step).from, q.c) <= 0.2 * cap)(at(i + step));
    const turns = (i: number): boolean => ((q) => !!q.e && q.len > tol && !at(i).used && dot(q.e, away) > 0.26 && !leads(i))(go(i, step));
    for (let i = k; ; i += step) {
      const q = go(i, step);
      const f = q.e ? dot(q.e, away) : 0;
      // 막은 선은 벽이 아니다. 벽과 한 줄이면 그 앞까지는 벽의 면이다
      if (!q.e || at(i).used || now.used.length > 6 || (at(i).cut >= 0 && f < 0.999)) {
        out.push({ ...now, loose: true });
        break;
      }
      if (f > 0.26) {
        // 네모난 문짝의 밑동은 벽이 아니다
        if (!(hinge && q.len <= 0.2 * cap && apart(q.to, hinge) <= 2 * tol)) {
          out.push(framed(now, i, step, away));
          if (q.len > jamb) break;
        }
      } else if (f >= -0.26) {
        const short = q.len <= 1.05 * cap && turns(i + step);
        out.push({ ...now, wall: q.e, short });
        if (!short) break;
      } else if (q.len > 0.2 * cap) {
        out.push({ ...now, loose: true });
        break;
      }
      now = { ...now, at: q.to, run: now.run + q.len, used: [...now.used, i] };
    }
    return out;
  }
  /** 벽의 면과 한 줄로 놓인 문틀: 그 바깥 변까지가 벽이 끊긴 폭이다 */
  function framed(foot: Foot, i: number, step: number, away: Vec2): Foot {
    const end = go(i, step);
    if (!end.e || dot(end.e, away) <= 0.26) return foot;
    const frame = capsIn({ o: foot.at, d: end.e, n: wallward(step > 0 ? end.e : back(end.e)), w: jamb }, tol, jamb).filter((x) => x.drawn && x.u <= end.len + tol && x.stops.length > 0).at(-1);
    return frame ? { ...foot, at: along(foot.at, end.e, frame.u), run: foot.run + frame.u } : foot;
  }
  /** 두 끝의 깊이가 같은 짝: 둘 다 벽의 면이거나, 한쪽은 옆벽이어서 그만큼 옆벽을 따라간다. soft = 마구리만큼 짧은 변도 옆벽(덧기둥)일 수 있다 */
  const pairOf = (as: readonly Foot[], bs: readonly Foot[], d: Vec2, soft: boolean, stub = false): [Foot, Foot] | null => {
    const m = wallward(d);
    const deep = (x: Foot): number => dot(x.at, m);
    const list: { pair: [Foot, Foot]; cost: number }[] = [];
    for (const a of as)
      for (const b of bs) {
        if (a.loose || b.loose || ((a.short || b.short) && !soft && !stub)) continue;
        const gap = deep(b) - deep(a);
        const cost = a.run + b.run + (a.short || b.short ? cap : 0);
        if (Math.abs(gap) <= 2 * tol) {
          if (!(a.wall && b.wall) || (!a.short && !b.short)) list.push({ pair: [a, b], cost });
          continue;
        }
        const [side, face] = a.wall ? [a, b] : [b, a];
        if (!side.wall || face.wall || (side.short && !stub)) continue;
        const on = (deep(face) - deep(side)) / dot(side.wall, m);
        if (!(on > 0) || on > 1.05 * cap) continue;
        const moved = { ...side, at: along(side.at, side.wall, on), run: side.run + on };
        list.push({ pair: a.wall ? [moved, b] : [a, moved], cost: cost + on });
      }
    return list.reduce<(typeof list)[number] | null>((p, q) => (!p || q.cost < p.cost - tol / 10 ? q : p), null)?.pair ?? null;
  };

  // --- 막고 잰 열린 자리 -----------------------------------------------------------
  /** 문이 도는 호가 달린 문짝 위의 자리인지 */
  const onLeaf = (p: Vec2): boolean =>
    near(arcTree, { o: p, d: { x: 1, y: 0 }, n: { x: 0, y: -1 }, w: 0 }, [-leafMax, leafMax], [-leafMax, leafMax]).some((i) => {
      const { c, a, b } = arcs[i]!;
      return [a, b].some((tip) => {
        const [e, l] = [unit(minus(tip, c)), apart(tip, c)];
        const [u, v] = e ? [dot(minus(p, c), e), cross(e, minus(p, c))] : [-1, 0];
        return u > 0.2 * cap && u <= l + jamb && Math.abs(v) <= 0.12 * cap && leafLine(c, tip) && !goesOn(c, tip, 0.12 * cap) && !butts(c, tip);
      });
    });
  /** 호 없이 열린 문짝 위의 자리인지: 그 줄의 한 끝이 다른 막은 자리의 끝이고 길이가 그 폭이거나 그 반이다 */
  const onLoose = (p: Vec2, e: Vec2, own: number): boolean =>
    seen({ o: p, d: e, n: wallward(e), w: 0 }, [-tol, tol], [-tol, tol]).some((l) => {
      const long = Math.abs(l.u1 - l.u0);
      if (Math.abs(l.v1 - l.v0) > tol / 2 || long < leafMin) return false;
      const ends = [l.u0, l.u1].map((u) => along(p, e, u));
      return sides.some((q) => q.cut >= 0 && q.cut !== own && q.len >= least && Math.min(Math.abs(long - q.len), 2 * Math.abs(long - q.len / 2)) <= 2 * jamb && Math.abs(dot(e, q.u!)) < 0.98 && [q.a, q.b].some((h) => ends.some((x) => apart(x, h) <= jamb)));
    });
  /** 막은 선으로 찾은 트인 데와 모르는 자리(at), 문보다 좁은 틈(-1): 그 선이 정말 벽의 줄 위에 놓였는지 끝에서 다시 본다 */
  const spanned: { at: number; i: number }[] = [];
  sides.forEach((s, i) => {
    if (s.cut < 0 || s.used) return;
    if (cuts[s.cut]!.length > 2) {
      const all = sides.flatMap((q, k) => (q.cut === s.cut ? [k] : []));
      const w = all.reduce((m, k) => m + at(k).len, 0);
      const path = cuts[s.cut]!;
      if (w >= least) put('unsure', path[0]!, path.at(-1)!, w, w, all);
      // 모서리를 돌아 길게 막았으면 두 벽에 난 자리가 여럿일 수 있다
      if (w > 6 * cap) odd.push(path.slice());
      return;
    }
    if (!s.u) return;
    /** 그 끝에서 벽이 그 줄로 이어지면 2, 문짝이나 문이 도는 호에 닿으면 0, 그 밖의 것이면 1 */
    const end = (k: number): number => {
      const q = go(i + k, k);
      return !q.e || onLeaf(q.from) || (at(i + k).cut < 0 && onLoose(q.from, q.e, s.cut)) ? 0 : dot(q.e, k > 0 ? s.u! : back(s.u!)) > 0.9999 && at(i + k).cut < 0 ? 2 : 1;
    };
    const ends = [end(-1), end(1)] as const;
    /** 폭을 믿을 수 있는지: 한쪽은 그 줄로 이어지고 다른 쪽은 이어지거나 곧게 만난 옆벽이다 */
    const whole = ends[0] + ends[1] > 2 && [-1, 1].every((k, j) => ends[j] === 2 || (at(i + k).cut < 0 && Math.abs(dot(go(i + k, k).e!, s.u!)) < 0.02 && at(i + k).len > (s.len < least ? 0 : cap)));
    const f = { o: s.a, d: s.u, n: wallward(s.u), w: s.len };
    if (s.len < least) {
      s.used = true;
      // 덜 닿은 벽을 이은 것은 문이 아니다. 문짝에서 벽까지 이은 것이면 그 너머의 벽을 보지 못했다
      if (!whole && s.len > 2 * tol) odd.push([s.a, s.b]);
      else if (s.len > 2 * tol) spanned.push({ at: -1, i });
      return;
    }
    const t = thickOf(f);
    const swing = swings(f, t ?? 0.5 * cap);
    // 두 짝 문의 한 짝만 막은 자리면 다른 짝의 호에서 끝난다: 그 호와 함께 본다
    if ([at(i - 1), at(i + 1)].some((q) => q.c && !q.used) && swing) return;
    s.used = true;
    if (!whole) {
      if (ends[0] && ends[1]) put('unsure', s.a, s.b, s.len, s.len);
      // 어느 쪽도 벽의 줄로 이어지지 않거나 비스듬히 만나면 벽의 어디를 막았는지 모른다
      const slant = [-1, 1].some((k, j) => ends[j] === 1 && at(i + k).cut < 0 && Math.abs(dot(go(i + k, k).e!, s.u!)) >= 0.02);
      if (!(ends[0] && ends[1]) || ends[0] + ends[1] < 3 || slant) odd.push([s.a, s.b]);
      else if (!swing) spanned.push({ at: ways.length - 1, i });
      return;
    }
    const kind = broken(f, t) ?? 'open';
    // 문틀과 네모난 문짝의 두께까지가 벽이 끊긴 폭이다
    const [a, b] = [feetOf(i - 1, -1, s.a, back(s.u)), feetOf(i + 1, 1, s.b, s.u)].map((x) => (x[0]!.wall || x[0]!.loose ? 0 : x[0]!.run)) as [number, number];
    const [lo, hi] = [Math.max(-jamb, Math.min(-a, kind === 'door' && swing ? swing.lo : 0)), Math.min(s.len + jamb, Math.max(s.len + b, kind === 'door' && swing ? swing.hi : 0))];
    // 막은 선이 벽의 바깥 면에 놓였으면 양쪽 문간의 옆면도 둘레가 지나갔다
    const sills = t === null ? [feetOf(i - 1, -1, s.a, back(s.u)), feetOf(i + 1, 1, s.b, s.u)].map((x) => ((q) => (q && !q.wall && !q.loose ? dot(minus(q.at, s.a), back(f.n)) : 0))(x.find((y) => y.run > a + b + thin))) : [0, 0];
    const deep = Math.abs(sills[0]! - sills[1]!) <= 2 * tol && sills[0]! > thin && sills[0]! <= 1.05 * cap ? sills[0]! + sills[1]! : 0;
    put(kind, spot(f, lo, 0), spot(f, hi, 0), hi - lo, hi - lo + deep);
    if (kind === 'open' || (kind === 'unsure' && !swing)) spanned.push({ at: ways.length - 1, i });
  });

  // --- 둘레가 문짝과 호를 따라간 자리 ---------------------------------------------------
  interface Leaf {
    /** 문짝을 지난 다음 변과, 거기까지의 길이와 자리 */
    next: number;
    run: number;
    at: Vec2;
    used: number[];
    /** 옆벽에 붙여 열었다: 자리가 경첩이고 더 갈 것이 없다 */
    flush: boolean;
  }
  /** 네모난 문짝의 두께를 지난다 */
  const past = (i: number, step: number): { k: number; run: number; used: number[] } => {
    let [k, run] = [i + step, 0];
    const used: number[] = [];
    while (used.length < 3 && go(k, step).len <= 0.2 * cap && at(k).u && !at(k).used) {
      run += at(k).len;
      used.push(k);
      k += step;
    }
    return { k, run, used };
  };
  /** 호 i의 step 쪽 끝에서 경첩까지 이어진 문짝 */
  const leafAt = (i: number, step: number): Leaf | null => {
    const s = at(i);
    const tip = step > 0 ? s.b : s.a;
    const long = apart(tip, s.c!);
    const w = unit(minus(s.c!, tip));
    const { k, run, used } = past(i, step);
    const q = go(k, step);
    if (!w || !q.e || q.len < 0.5 * long || q.len > long + 0.2 * cap || dot(q.e, w) < 0.99 || Math.abs(cross(minus(s.c!, q.from), q.e)) > 0.2 * cap) return null;
    return { next: k + step, run: run + q.len, at: q.to, used: [...used, k], flush: false };
  };
  /** 문짝이 옆벽의 줄에 겹쳐 둘레에는 호만 보인다: 호의 step 쪽 끝에서 둘레가 옆벽을 따라 경첩에서 멀어져 간다. 문짝 뒤의 벽은 그대로 벽이다 */
  const flushAt = (i: number, step: number): Leaf | null => {
    const s = at(i);
    const [tip, c] = [step > 0 ? s.b : s.a, s.c!];
    const w = unit(minus(tip, c));
    const { k, run, used } = past(i, step);
    const q = go(k, step);
    if (!w || !q.e || dot(q.e, w) < 0.99 || Math.abs(cross(minus(c, q.from), q.e)) > 2 * tol || !leafLine(c, along(c, q.e, apart(tip, c)))) return null;
    return { next: k, run: run - dot(minus(q.from, c), q.e), at: c, used, flush: true };
  };
  /** 호의 양쪽에 보이는 문짝. 한쪽만 경첩까지 이어지면 다른 쪽은 문짝이 아니라 벽이다 */
  const leavesAt = (i: number): [Leaf | null, Leaf | null] => {
    const [one, two] = [leafAt(i, 1), leafAt(i, -1)];
    const [p, q] = [reaches(one, i), reaches(two, i)];
    return one && two && p !== q ? (p ? [one, null] : [null, two]) : [one, two];
  };
  /** 문짝이 경첩까지 보이는지. 아니면 그 문짝이 다른 문의 자리를 덮고 있다 */
  const reaches = (x: Leaf | null, i: number): boolean => !!x && apart(x.at, at(i).c!) <= 0.2 * cap;
  /** 문짝에 가린 벽이 시작하는 자리들: 벽에 붙여 연 문짝의 끝과, 경첩까지 보이지 않는 문짝이 끊긴 데. 그 뒤에 가려진 것이 있을 수 있다 */
  const tips: Vec2[] = [];
  /** 벽에 붙여 연 문짝 뒤의 벽까지 변을 잇는다. 그 벽의 줄이 끊겼으면 가려진 것이 있다 */
  const unhide = (k: number, step: number, c: Vec2): void => {
    const s = at(k);
    const q = go(k, step);
    const hid = dot(minus(q.from, c), q.e!);
    const lines = seen({ o: c, d: q.e!, n: wallward(q.e!), w: hid }, [0, hid], [-tol, tol])
      .filter((x) => Math.abs(x.v1 - x.v0) <= tol / 2)
      .map((x) => [Math.min(x.u0, x.u1), Math.max(x.u0, x.u1)] as const)
      .filter(([lo, hi]) => Math.abs(lo) > tol || Math.abs(hi - hid) > 2 * tol);
    if (!spans(lines, tol).some(([lo, hi]) => lo <= tol && hi >= hid - tol)) odd.push([c, q.from]);
    tips.push(q.from);
    [s[step > 0 ? 'a' : 'b'], s.len] = [along(q.from, q.e!, -hid), s.len + hid];
  };
  sides.forEach((s, i) => {
    if (!s.c || s.used) return;
    const [one, two] = leavesAt(i);
    // 두 변이 다 있는 부채꼴은 놓인 것이다
    if (one && two) return;
    const inward = cross(minus(s.b, s.a), minus(s.c, s.a)) < 0;
    for (const step of [1, -1]) {
      const leaf = (step > 0 ? one : two) ?? (one || two ? null : flushAt(i, step));
      if (!leaf) continue;
      const [shut, tip] = step > 0 ? [s.a, s.b] : [s.b, s.a];
      const r = apart(shut, s.c);
      if (r < leafMin || r > leafMax) continue;
      if (!reaches(leaf, i)) tips.push(leaf.at);
      const way = leaf.flush ? facing(s.c, shut, tip) : 1;
      if (way < 0) continue;
      const k = i - step;
      const next = at(k);
      /** 두 짝 문: 두 호가 맞닿는다 */
      const lined = !!next.c && Math.abs(apart(next.c, s.c) - r - apart(shut, next.c)) <= 2 * tol;
      const mate = lined && !next.used && next !== s ? (leafAt(k, -step) ?? flushAt(k, -step)) : null;
      /** 다른 짝이 있는 데를 막고 쟀다 */
      const shutBy = next.cut >= 0 && !next.used && next.u ? go(k, -step) : null;
      const d = unit(minus(mate ? next.c! : shut, s.c));
      if (!d) continue;
      const start = (x: Leaf, away: Vec2, c: Vec2): Foot[] => (x.flush ? [{ at: x.at, run: 0, wall: null, short: false, loose: false, used: [] }] : feetOf(x.next, x === leaf ? step : -step, x.at, away, c));
      const as = start(leaf, back(d), s.c);
      // 구석에서 두 벽의 문이 만났다: 이 문은 구석까지다
      const met: Foot = { at: shut, run: 0, wall: null, short: false, loose: false, used: [] };
      const bs = next.c && !lined ? [met] : mate ? start(mate, d, next.c!) : shutBy && dot(shutBy.e!, d) > 0.99 ? feetOf(k - step, -step, shutBy.to, d) : feetOf(k, -step, shut, d);
      // 구석에 단 문의 옆벽이 곧 다른 창에서 끊기면 그 토막은 마구리만큼 짧다
      const pair = pairOf(as, bs, d, inward) ?? pairOf(as, bs, d, false, true);
      const used = [i, ...leaf.used, ...(mate ? [k, ...mate.used] : shutBy ? [k] : [])];
      const run = s.len + leaf.run + (mate ? next.len + mate.run : shutBy ? next.len : 0);
      if (!pair) {
        // 벽의 면을 찾지 못했다: 폭은 호의 것으로 어림하고 모른다고 한다
        put('unsure', s.c, mate ? next.c! : shut, mate ? apart(next.c!, s.c) : r, run, used);
        return;
      }
      const [a, b] = pair;
      const w = Math.abs(dot(minus(b.at, a.at), d));
      const own = mate ? apart(next.c!, s.c) : shutBy ? r + next.len : r;
      const known = way > 0 && w >= 0.9 * own && w <= own + 2 * jamb + tol;
      // 두꺼운 문짝의 밑동까지가 벽이 끊긴 폭이다
      const f = { o: a.at, d, n: wallward(step > 0 ? back(d) : d), w };
      const swing = known ? swings(f, thickOf(f) ?? 0.5 * cap) : null;
      const [lo, hi] = swing ? [Math.max(-jamb, Math.min(0, swing.lo)), Math.min(w + jamb, Math.max(w, swing.hi))] : [0, w];
      put(known ? 'door' : 'unsure', swing ? spot(f, lo, 0) : a.at, swing ? spot(f, hi, 0) : b.at, hi - lo, run + a.run + b.run + hi - lo - w, [...used, ...a.used, ...b.used]);
      // 문짝을 어느 벽에 붙여 연 것인지 모르면 그 뒤에 가려진 것도 모른다. 막은 선을 마구리로 지나왔으면 그 너머의 벽을 보지 못했다
      if (!way || [...a.used, ...b.used].some((j) => at(j).cut >= 0 && at(j).len >= least)) odd.push([a.at, b.at]);
      if (leaf.flush) unhide(leaf.next, step, s.c);
      if (mate?.flush) unhide(mate.next, -step, next.c!);
      return;
    }
  });

  /** 한 줄 벽에 걸쳐 놓인 창의 두 끝: 거기서 벽 쪽으로 나간 줄은 마구리가 아니다 */
  const posts: Vec2[] = [];

  // --- 벽 두께만큼 들어가거나 나온 자리 ---------------------------------------------------
  /** 아직 아무것도 찾지 못한 둘레에서 벽 두께 안에 나란한 줄이 있는 몫: 두 줄로 그린 벽이면 1에, 한 줄이면 0에 가깝다 */
  const paired = (skip: readonly number[] = []): number => {
    const all = sides.flatMap((s, k) => (s.u && s.cut < 0 && !s.used && !skip.includes(k) && s.len >= least ? [{ len: s.len, on: rowsIn({ o: s.a, d: s.u, n: wallward(s.u), w: s.len }, thin, cap).some((r) => r.cover >= 0.4 * s.len) }] : []));
    return all.reduce((m, q) => m + (q.on ? q.len : 0), 0) / Math.max(tol, all.reduce((m, q) => m + q.len, 0));
  };
  /** 변 i에서 벽을 따라 방의 구석까지 가서, 구석이 f의 어느 깊이에 있는지. 호를 만나면 null */
  const cornerOf = (i: number, step: number, f: Frame): number | null => {
    let v = 0;
    for (let k = i + step; Math.abs(k - i) < n; k += step) {
      const q = go(k, step);
      if (!q.e) return null;
      if (Math.abs(dot(q.e, f.d)) > 0.99) v = into(f, q.from)[1];
      else if (q.len > 1.05 * cap) return v;
    }
    return null;
  };
  interface Nook {
    a: Foot;
    b: Foot;
    /** 벽의 면에서 그 변까지 들어간 깊이. 음수면 나왔다 */
    deep: number;
    used: number[];
    /** 벽의 면으로 본 변들 */
    faces: number[];
  }
  const turned = (k: number): number => ((k % n) + n) % n;
  const nook = (i: number, turn: 'bump' | 'both' | 'side'): Nook | null => {
    const s = at(i);
    if (!s.u || s.used || s.cut >= 0 || s.len < least || !go(i - 1, -1).e || !go(i + 1, 1).e || at(i - 1).used || at(i + 1).used) return null;
    const pair = pairOf(feetOf(i - 1, -1, s.a, back(s.u)), feetOf(i + 1, 1, s.b, s.u), s.u, false);
    if (!pair) return null;
    const [a, b] = pair;
    const deep = dot(minus(s.a, a.at), wallward(s.u));
    if (Math.abs(deep) <= tol || (turn === 'bump') !== deep < 0 || (a.wall && b.wall) || (turn !== 'bump' && (turn === 'side') !== !!(a.wall || b.wall))) return null;
    return { a, b, deep, used: [i, ...a.used, ...b.used].map(turned), faces: [...(a.wall ? [] : [turned(i - a.used.length - 1)]), ...(b.wall ? [] : [turned(i + b.used.length + 1)])] };
  };
  /** 벽의 면으로 본 변 뒤의 벽 두께. 뒤에 줄이 없으면 Infinity */
  const behind = (k: number): number => ((q) => (q.u ? (rowsIn({ o: q.a, d: q.u, n: wallward(q.u), w: q.len }, thin, cap).find((x) => x.full)?.v ?? Infinity) : Infinity))(sides[k]!);
  /** 변마다 마구리가 벽의 다른 면에 닿은 깊이: 이 방의 벽 두께들. 가구의 앞면이면 가구의 깊이이므로 견주는 자리의 것은 빼고 본다 */
  const wallDepths = sides.flatMap((s, k) => {
    if (!s.u || s.cut >= 0 || s.len <= thin) return [];
    const f = { o: s.a, d: s.u, n: wallward(s.u), w: s.len };
    return capsIn(f, -tol, s.len + tol).flatMap((q) => {
      const { d, two } = deepOf(f, q);
      return d < Infinity && !q.long && (two || (q.drawn && q.stops.length === 1 && [q.u - thin, q.u].some((u) => seen(f, [u, u + thin], [d - tol, d + tol]).some((x) => Math.abs(x.v1 - x.v0) <= tol / 2 && Math.min(u + thin, Math.max(x.u0, x.u1)) - Math.max(u, Math.min(x.u0, x.u1)) >= thin / 2)))) ? [{ k, d }] : [];
    });
  });
  // 나온 자리부터: 한 줄 벽의 두 창 사이는 들어간 자리처럼 보인다. 한쪽이 옆벽인 것은 마지막에: 구석 가까이에 난 다른 문의 마구리를 벽의 면으로 본다
  for (const turn of ['bump', 'both', 'side'] as const)
    sides.forEach((s, i) => {
      const got = nook(i, turn);
      if (!got || !s.u) return;
      const { a, b, deep, used } = got;
      const wall = wallward(s.u);
      // 구석의 홈은 두 벽 가운데 어느 쪽에 난 것인지 둘로 읽힌다: 한쪽의 마구리가 다른 쪽의 벽이다. 벽 두께의 한도보다 길고 방의 구석에 닿은 쪽이 벽이고(가구의 앞면은 닿지 않는다), 둘 다 짧으면 더 얇은 것이 벽이다
      const rivals = turn === 'bump' ? [] : [-3, -2, 2, 3].flatMap((k) => {
        const q = nook(turned(i + k), 'both') ?? nook(turned(i + k), 'side');
        const [mine, other] = [got.faces.find((x) => q?.used.includes(x, 1)), q?.faces.find((x) => used.includes(x, 1))];
        if (!q || mine === undefined || other === undefined) return [];
        const [one, two] = [got, q].map((x) => x.faces.some((j) => sides[j]!.len > 1.05 * cap && [[j - 1, j], [j, j + 1]].some(([p, e]) => at(p!).u && at(e!).u && cross(at(p!).u!, at(e!).u!) > 0.5)));
        return [one === two ? behind(other) - behind(mine) : one ? Infinity : -Infinity];
      });
      if (rivals.some((d) => d < -tol)) return;
      const run = s.len + a.run + b.run;
      const f = { o: a.at, d: s.u, n: wall, w: dot(minus(b.at, a.at), s.u) };
      if (deep < 0) {
        // 한 줄 벽에 걸쳐 놓인 네모난 창. 두 줄 벽에서 유리 하나로 그린 두 창 사이의 벽도 이렇게 보인다: 그때는 방의 구석이 그 네모의 앞면에 있다
        const far = -deep <= 0.4 * cap && seen(f, [0, f.w], [tol, 0.5 * cap]).some((x) => Math.abs(x.v1 - x.v0) <= tol / 2 && Math.min(x.u0, x.u1) >= -jamb && Math.max(x.u0, x.u1) <= f.w + jamb && Math.abs(x.u1 - x.u0) >= 0.8 * f.w && Math.abs(x.v0 + deep) <= 0.3 * (x.v0 - deep) && f.w >= 2.9 * (x.v0 - deep));
        if (far) {
          const corners = [cornerOf(i, -1, f), cornerOf(i, 1, f)];
          if (corners.some((v) => v !== null && Math.abs(v - deep) <= tol)) return;
          const share = rowsIn(f, -tol, tol).some((x) => x.full) ? 0 : paired();
          if (share >= 0.5 && corners.some((v) => v === null || Math.abs(v) > tol)) return;
          put(share < 0.3 || (share < 0.5 && corners.every((v) => v !== null && Math.abs(v) <= tol)) ? 'window' : 'unsure', a.at, b.at, f.w, run, used);
          posts.push(a.at, b.at);
        } else if (-deep <= jamb) {
          // 벽의 줄 양쪽에 어긋나 겹친 두 짝: 미닫이 문도 창도 이렇게 그린다
          const mate = rowsIn(f, tol, 2 * jamb).find((x) => Math.abs(x.v + deep) <= -0.5 * deep && (x.from < -0.5 * f.w || x.to > 1.5 * f.w) && x.to - x.from <= 1.5 * f.w && x.cover > 0);
          if (mate) {
            const [lo, hi] = [Math.min(0, mate.from), Math.max(f.w, mate.to)];
            put('unsure', spot(f, lo, 0), spot(f, hi, 0), hi - lo, run + hi - lo - f.w, used);
          }
        }
        return;
      }
      if (deep > 1.05 * cap) return;
      // 그 줄이 두 끝을 끊기지 않고 지나가면 두 가구 사이의 벽이다
      const line = seen(f, [-jamb, f.w + jamb], [deep - tol, deep + tol]).filter((x) => Math.abs(x.v1 - x.v0) <= tol / 2);
      if ([0, f.w].every((u) => line.some((x) => Math.min(x.u0, x.u1) < u - jamb && Math.max(x.u0, x.u1) > u + jamb))) return;
      // 옆벽의 줄은 그 변의 구석에서 끝나 벽 두께를 말하지 않는다
      const t = thickOf(f, [...(a.wall ? [] : [0]), ...(b.wall ? [] : [f.w])]);
      let kind: WayKind | null;
      if (t !== null && t > deep + 2 * tol) kind = broken(f, t);
      else {
        const swing = swings(f, Math.max(t ?? 0, deep));
        // 방 쪽의 벽에 난 창이 그 변의 일부일 수도 있고, 옆방의 문짝이 벽 위에 겹쳐 있을 수도 있다
        const says = rowsIn(f, deep - tol, deep + tol, true).some((x) => x.full) ? null : named(f, -tol, deep + tol, 0.9);
        // 문이 그 변의 일부에만 달렸으면 들어간 자리가 아니라 문이 난 벽이다. 두 짝의 한 짝만 보이면 반이다
        kind = swing && (swing.is === 'door' || (swing.n < 2 && swing.hi - swing.lo >= 0.45 * f.w)) ? (swing.is === 'door' ? 'door' : 'unsure') : ajar(f, deep);
        if (!kind) {
          // 마구리가 그 변에서 끝난다. 그 뒤에 벽이 이어져 있으면 벽감이거나 기둥 · 가구 곁의 벽이고, 없으면 벽의 바깥 면에 그은 줄로 막힌 자리다.
          // 들어간 깊이와 그 뒤의 두께 가운데 어느 것이 이 방의 다른 벽 두께와 같은지로 가른다
          const isWall = (v: number): boolean => wallDepths.some(({ k, d }) => !got.faces.includes(k) && !used.includes(k) && Math.abs(d - v) <= 2 * tol);
          // 벽의 줄이면 벽의 면으로 본 변의 뒤로도 이어져 있다. 옆방의 문짝은 거기서 끝난다
          const under = (v: number, from: number, to: number): boolean => rowsIn({ ...f, o: along(f.o, f.d, from), w: to - from }, v - tol / 4, v + tol / 4).some((x) => x.cover >= 0.9 * (to - from));
          const [left, right] = [a, b].map((x, j) => (x.wall ? 0 : Math.min(2 * cap, sides[got.faces[j ? got.faces.length - 1 : 0]!]!.len)));
          const back = rowsIn(f, deep + thin, deep + 1.05 * cap).filter((x) => (!left || under(x.v, -left, 0)) && (!right || under(x.v, f.w, f.w + right)));
          // 가장 얇은 벽(72 mm)보다 가까운 줄은 벽 뒤에 붙은 옆방의 문짝이다
          const cover = spans(back.flatMap((x) => (x.v - deep >= 0.18 * cap ? x.on : [])), tol).reduce((m, [p, q]) => m + q - p, 0);
          const [after, before] = [back.some((x) => isWall(x.v - deep)), isWall(deep)];
          // 둘 다 벽 두께와 같으면 건너편 구석을 본다: 그 구석도 같은 깊이에 있으면 벽 가운데에 선 기둥이나 가구다
          const pillar = after && before && !!(a.wall || b.wall) && ((v) => v !== null && Math.abs(v - deep) <= tol)(cornerOf(i, a.wall ? 1 : -1, f));
          // 그 변의 줄이 끊기지 않고 벽의 면으로 본 변 밑으로 지나가면, 벽에 기둥이나 가구를 덧그린 것이다. 벽을 튼 자리의 줄은 마구리에서 끝난다
          const passes = [...(a.wall ? [] : [0]), ...(b.wall ? [] : [f.w])].every((u) => line.some((x) => Math.min(x.u0, x.u1) < u - thin && Math.max(x.u0, x.u1) > u + thin));
          const goesBehind = after ? passes || !before || pillar : (passes || !before) && cover >= 0.3 * f.w;
          if (after && before && !passes && !pillar && t !== null) odd.push([a.at, b.at]);
          if (says === 'door' || says === 'window') kind = goesBehind ? null : says;
          else if (t !== null && (says || (!goesBehind && deep > jamb && paired([...used, ...got.faces]) >= (passes ? 0.5 : 0.3)))) kind = 'unsure';
        }
      }
      if (kind) put(rivals.some((d) => !(d > tol)) ? 'unsure' : kind, a.at, b.at, f.w, run, used);
    });

  /** 찾은 자리에 문이 도는 호가 달렸는지 */
  function swung({ a, b, w }: Way): boolean {
    const d = unit(minus(b, a));
    return !!d && [wallward(d), back(wallward(d))].some((m) => swings({ o: a, d, n: m, w }, 0.5 * cap) !== null);
  }

  /** 문턱 a ~ b의 한 끝에서 나온 길이가 같은 줄이 옆벽의 줄 위에 겹쳐 있으면, 옆벽에 붙여 연 문짝이다(구석에 단 문). 옆벽이 창에서 끊겨 문짝이 그 너머까지 간다 */
  const laid = (a: Vec2, b: Vec2): { hinge: Vec2; tip: Vec2 } | null => {
    const l = apart(a, b);
    for (const [hinge, e] of [[a, unit(minus(b, a))], [b, unit(minus(a, b))]] as const) {
      const g = { o: hinge, d: e!, n: wallward(e!), w: 0 };
      for (const x of seen(g, [-tol, tol], [-tol, tol])) {
        const far = Math.hypot(x.u0, x.v0) <= tol ? [x.u1, x.v1] : Math.hypot(x.u1, x.v1) <= tol ? [x.u0, x.v0] : null;
        if (!far || x.bar || Math.abs(Math.hypot(far[0]!, far[1]!) - l) > 0.01 * l || Math.abs(far[0]!) > 0.5 * l) continue;
        const tip = spot(g, far[0]!, far[1]!);
        const d = unit(minus(tip, hinge))!;
        if (seen({ o: tip, d, n: wallward(d), w: 0 }, [-jamb, jamb], [-tol, tol]).some((y) => Math.abs(y.v1 - y.v0) <= tol / 2 && Math.min(y.u0, y.u1) <= -jamb && Math.max(y.u0, y.u1) >= jamb)) return { hinge, tip };
      }
    }
    return null;
  };

  // --- 벽의 면이 곧게 지나가는 자리 -----------------------------------------------------
  /** 두 줄로 그린 벽인지 */
  const double = paired() >= 0.3;
  const straight = sides.flatMap((s) => {
    if (!s.u || s.used || s.cut >= 0 || s.len < least) return [];
    const f: Frame = { o: s.a, d: s.u, n: wallward(s.u), w: s.len };
    const caps = capsIn(f, -tol, s.len + tol).filter(({ u }) => !posts.some((p) => apart(p, spot(f, u, 0)) <= 2 * tol));
    const corner = (u: number): Cap => ({ u, stops: [], long: true, drawn: false });
    const cut = [...(caps[0] && caps[0].u <= tol ? [] : [corner(0)]), ...caps, ...(caps.length && caps.at(-1)!.u >= s.len - tol ? [] : [corner(s.len)])];
    return [{ s, f, cut: cut.map((x) => ({ ...x, ...deepOf(f, x, x.u <= tol ? [1] : x.u >= s.len - tol ? [-1] : [-1, 1]) })) }];
  });
  /** 양쪽의 줄로 잰 벽 두께들 */
  const known = straight.flatMap(({ cut }) => cut.flatMap((x) => (x.d < Infinity && x.two && !x.half ? [x.d] : [])));
  const usual = (v: number): boolean => known.some((t) => Math.abs(t - v) <= tol);
  type End = Cap & ReturnType<typeof deepOf>;
  /**
   * 토막의 두 끝에서 정한 벽 두께. 한쪽만 본 끝(방의 구석)에는 유리의 줄이나 벽 뒤에 붙은 옆방의 가구도 닿아 있다: 이 방의 다른 벽에서 잰 두께를 믿고,
   * 그런 것이 없으면 두 끝에 함께 있는 첫 줄로 본다. 다른 끝에 아무 줄도 없으면 거기서 끝나는 창은 없으므로 처음 닿은 것이 벽이다
   */
  const thickness = (p: End, q: End): number => {
    const [one, two] = [p, q].map((x) => [...x.stops].sort((v, w) => v - w)) as [number[], number[]];
    if (p.half && q.half && one.length && two.length) {
      const both = one.filter((v) => two.some((x) => Math.abs(x - v) <= tol));
      const first = Math.min(both[0] ?? Infinity, one.find(usual) ?? Infinity, two.find(usual) ?? Infinity);
      return both.filter(usual).at(-1) ?? (first < Infinity ? first : agreed([p, q]));
    }
    return agreed([p, q].map((x, i) => (x.half ? { ...x, d: ([p, q][1 - i]!.stops.length ? x.stops.find(usual) : x.stops.at(0)) ?? x.d } : x)));
  };
  const walls = straight.map(({ s, f, cut }) => {
    const slots = cut.slice(1).map((q, k) => {
      const from = cut[k]!.u;
      const t = thickness(cut[k]!, q);
      const g = { ...f, o: along(s.a, s.u!, from), w: q.u - from };
      const rows = t < Infinity && g.w > tol ? rowsIn(g, -tol, t + tol) : [];
      return { i: k, g, t, from, to: q.u, glass: rows.length ? glazing(rows, g.w, t) : null, key: rows.filter((r) => r.full && r.v > 2 * tol && r.v < t - 2 * tol).map((r) => Math.round(r.v / tol / 4)).join(), both: [cut[k]!, q].every((x) => x.d < Infinity), drawn: q.drawn && cut[k]!.drawn };
    });
    return {
      s,
      f,
      slots,
      real: slots.filter((q) => q.t < Infinity && q.g.w > thin),
      /** 벽 속에 아무 줄도 없는 토막이 있는지. 구석에 남은 좁은 벽도 든다 */
      plain: slots.some((q) => q.glass === 'solid' && q.g.w > (q.i === 0 || q.i === slots.length - 1 ? 2 * tol : thin)),
    };
  });
  for (const { s, f, slots, real, plain } of walls) {
    // 다른 변에서 찾은 것이 이 벽의 줄 위에 있을 수도 있다
    const found: [number, number][] = ways.flatMap((w) => ((p, q): [number, number][] => (Math.max(Math.abs(p[1]), Math.abs(q[1])) <= jamb ? [[Math.min(p[0], q[0]), Math.max(p[0], q[0])]] : []))(into(f, w.a), into(f, w.b)));
    const free = (lo: number, hi: number): boolean => lo >= -tol && hi <= s.len + tol && !found.some(([p, q]) => p < hi - tol && q > lo + tol);
    // 벽 속에 아무 줄도 없는 토막이 있으면 줄이 있는 토막은 창이다. 없으면 온 벽에 마감선이 있다
    const skin = new Set([real[0]?.key, real.at(-1)?.key]);
    for (const q of real) {
      if (q.g.w < least) continue;
      const lined = !plain && skin.has(q.key);
      // 벽 하나를 다 차지한 것은 견줄 토막이 없다. 다른 벽에도 같은 줄이 있어야 마감선이다
      const alone = lined && !!q.key && real.length === 1 && !walls.some((x) => x.s !== s && !x.plain && x.real.some((y) => y.key === q.key));
      /** 곁의 토막이 두 줄 벽인지 */
      const wall = [-1, 1].some((d) => {
        let k = q.i + d;
        // 문틀은 건너뛴다. 그 너머가 구석이면 문틀이 아니라 좁은 벽이다
        while (slots[k]?.drawn && slots[k]!.g.w <= jamb && slots[k + d]) k += d;
        return slots[k]?.glass === 'solid';
      });
      const swing = wall ? (swings(q.g, q.t)?.is ?? null) : null;
      // 옆방의 문턱이나 문짝이 벽 위에 겹쳐 있으면 그 이름은 이 토막의 것이 아니다
      const says = swing || (!wall && !(real.length === 1 && q.glass === 'solid' && double)) || ((q.glass === 'solid' || q.glass === 'face') && glazing(rowsIn(q.g, -tol, q.t + tol, true), q.g.w, q.t) === q.glass) ? null : named(q.g, -tol, q.t + tol);
      const leaf = wall && q.glass && !swing ? ajar(q.g, q.t) : null;
      const kind: WayKind | null = swing
        ? swing === 'door' && q.glass !== 'window' ? 'door' : q.glass === 'solid' ? null : 'unsure'
        : says === 'door' || says === 'window' ? says
          : q.glass === 'solid' ? (says ? 'unsure' : null)
            : q.glass === 'window' ? (alone ? 'unsure' : lined ? null : 'window')
              : alone || (q.glass === 'pair' && real.length === 1 && double) ? 'unsure'
              : q.glass && wall && leaf ? leaf
                : q.glass === 'pair' && double ? 'unsure'
                  : !q.both && !wall ? null
                    : double && ((q.glass === 'some' && !lined) || (q.glass === 'face' && wall && !rowsIn(q.g, q.t + 2 * tol, cap).some((x) => x.full && x.from >= -jamb && x.to <= q.g.w + jamb))) ? 'unsure' : null;
      if (!kind) continue;
      // 문틀의 폭도 벽이 끊긴 폭이다
      const frame = (x: (typeof slots)[number] | undefined): number => (x?.both && x.drawn && x.g.w <= jamb ? x.g.w : 0);
      const [lo, hi] = [q.from - frame(slots[q.i - 1]), q.to + frame(slots[q.i + 1])];
      if (found.some(([p, x]) => p < hi - tol && x > lo + tol)) continue;
      found.push([lo, hi]);
      put(kind, spot(f, lo, 0), spot(f, hi, 0), hi - lo, hi - lo);
    }
    // 두 줄로 그린 방에서 벽 하나만 뒤의 줄이 없다: 벽 하나를 다 차지한 창이나 트인 데일 수 있다. 붙박이 가구의 변은 한쪽이라도 방 쪽으로 꺾인다
    const [p, q] = [at(sides.indexOf(s) - 1).u, at(sides.indexOf(s) + 1).u];
    if (double && !hole && p && q && cross(p, s.u!) > 0.5 && cross(s.u!, q) > 0.5 && free(0, s.len) && real.length < 2 && !rowsIn(f, thin, 1.05 * cap).some((x) => x.cover >= 0.5 * s.len)) {
      found.push([0, s.len]);
      put('unsure', s.a, s.b, s.len, s.len);
    }
    // 벽의 줄이 끊긴 자리를 창이나 문의 도면층 · 블록의 줄이 잇는다
    const flat = seen(f, [0, s.len], [-tol, tol]).filter((x) => Math.abs(x.v1 - x.v0) <= tol / 2).map((x) => ({ lo: Math.min(x.u0, x.u1), hi: Math.max(x.u0, x.u1), says: x.says }));
    for (const says of ['window', 'door'] as const)
      for (const [lo, hi] of spans(flat.filter((x) => x.says === says).map((x) => [x.lo, x.hi] as const), tol)) {
        if (hi - lo < least || !free(lo, hi) || flat.some((x) => x.says !== says && x.lo < hi - tol && x.hi > lo + tol)) continue;
        // 양쪽이 벽이어야 한다: 한 끝이 떠 있으면 벽에 나란히 열린 문짝이다
        const ends = [lo <= tol ? 1 : flat.some((x) => x.says !== says && Math.abs(x.hi - lo) <= tol) ? 2 : 0, hi >= s.len - tol ? 1 : flat.some((x) => x.says !== says && Math.abs(x.lo - hi) <= tol) ? 2 : 0];
        if (!ends[0] || !ends[1] || ends[0] + ends[1] < 3) continue;
        found.push([lo, hi]);
        put(says, spot(f, lo, 0), spot(f, hi, 0), hi - lo, hi - lo);
      }
    // 끊기지 않은 줄 위에 단 문: 경첩과 닫히는 자리가 다 그 줄 위에 있다
    const doors: { span: [number, number]; shut: number; way: 1 | 0 | -1 }[] = [];
    for (const i of near(arcTree, f, [0, s.len], [-leafMax, leafMax])) {
      const q = arcs[i]!;
      const [cu, cv] = into(f, q.c);
      for (const [shut, tip] of [[q.a, q.b], [q.b, q.a]] as const) {
        const [pu, pv] = into(f, shut);
        const [lo, hi] = [Math.min(cu, pu), Math.max(cu, pu)];
        if (Math.abs(cv) <= 2 * tol && Math.abs(pv) <= 2 * tol && hi - lo >= leafMin && hi - lo <= leafMax && free(lo, hi) && Math.abs(into(f, tip)[1]) >= leafMin / 2 && leafLine(q.c, tip)) doors.push({ span: [lo, hi], shut: pu, way: facing(q.c, shut, tip) });
      }
    }
    // 두 짝은 하나로 본다
    const sure = doors.filter((q) => q.way >= 0 || doors.some((p) => p.way > 0 && Math.abs(p.shut - q.shut) <= tol && p.span[0] !== q.span[0]));
    for (const [lo, hi] of spans(sure.map((q) => q.span), tol)) {
      found.push([lo, hi]);
      const known = sure.some((q) => q.way > 0 && q.span[0] >= lo - tol && q.span[1] <= hi + tol);
      put(known ? 'door' : 'unsure', spot(f, lo, 0), spot(f, hi, 0), hi - lo, hi - lo);
    }
    // 문턱만 따로 그은 자리: 그 줄의 한 끝에 길이가 똑같은 문짝이 떠 있다
    const sills = seen(f, [0, s.len], [-tol, tol]).flatMap((x) => {
      const [lo, hi] = [Math.min(x.u0, x.u1), Math.max(x.u0, x.u1)];
      if (Math.abs(x.v1 - x.v0) > tol / 2 || hi - lo < leafMin || hi - lo > leafMax || !free(lo, hi)) return [];
      // 벽의 줄 위에 겹친 것이면 옆방의 문짝이다
      if (flat.some((q) => q.lo <= lo + tol && q.hi >= hi - tol && q.hi - q.lo > hi - lo + jamb)) return [];
      const afloat = leaves({ ...f, o: spot(f, lo, 0), w: hi - lo }, 0).find((q) => Math.abs(q.share - 1) <= 0.01);
      // 변을 다 차지한 줄은 문턱이 아니라 벽에 붙은 가구의 한 변이다
      const leaf = afloat ?? (hi - lo < s.len - jamb ? laid(spot(f, lo, 0), spot(f, hi, 0)) : null);
      // 이미 찾은 자리에 달린 문짝이면 이 줄은 그 곁의 벽이다
      const e = leaf && unit(minus(leaf.tip, leaf.hinge));
      // 호가 달린 문에는 제 문짝이 따로 있다
      const hung = e ? ways.filter((q) => (apart(q.a, leaf.hinge) <= jamb || apart(q.b, leaf.hinge) <= jamb) && !swung(q)) : [];
      // 문짝이 옆벽에서 찾은 자리를 덮고 있으면 어느 것이 문짝이고 어느 것이 문턱인지 모른다
      const over = hung.length > 0 && hung.every((q) => ((m) => !!m && Math.abs(dot(m, e!)) > 0.999)(unit(minus(q.b, q.a))));
      return !leaf || (hung.length && !over) ? [] : [{ lo, hi, ...leaf, over: over || !afloat }];
    });
    for (const { lo, hi, hinge, tip, over } of sills) {
      if (!free(lo, hi)) continue;
      found.push([lo, hi]);
      // 그 경첩에 길이가 같은 줄이 또 있거나 문짝이 경첩 너머의 벽과 한 줄이면 어느 것이 문턱인지 모른다
      put(over || walled({ hinge, tip }) || cornered({ hinge, tip }, { ...f, o: spot(f, lo, 0), w: hi - lo }, 0) || barred(tip) || alike(hinge, tip, hi - lo) > 1 ? 'unsure' : 'door', spot(f, lo, 0), spot(f, hi, 0), hi - lo, hi - lo);
    }
  }
  // 맞닿은 두 짝은 한 문이다
  for (let i = 0; i < ways.length; i++)
    for (let j = i + 1; j < ways.length; j++) {
      const [p, q] = [ways[i]!, ways[j]!];
      if (p.kind !== 'door' || q.kind !== 'door') continue;
      const [near, one, two] = [[p.a, q.a, p.b, q.b], [p.a, q.b, p.b, q.a], [p.b, q.a, p.a, q.b], [p.b, q.b, p.a, q.a]].flatMap(([x, y, l, r]) => (apart(x!, y!) <= tol ? [[x!, l!, r!] as const] : []))[0] ?? [];
      const [d, e] = near ? [unit(minus(near, one!)), unit(minus(two!, near))] : [];
      if (!d || !e || dot(d, e) < 0.9999) continue;
      ways[i] = { kind: 'door', a: one!, b: two!, w: p.w + q.w, run: p.run + q.run };
      ways.splice(j, 1);
      j = i;
    }

  /** 찾은 문이나 트인 데의 한 끝에서 그 폭만큼 나온 문짝의 끝인지: 옆벽과 나란한 문짝을 벽의 다른 면으로 보고 막은 것이다 */
  const isTip = (p: Vec2): boolean =>
    ways.some((w) =>
      ([[w.a, w.b], [w.b, w.a]] as const).some(([h, e]) => {
        const l = apart(p, h);
        const [d, m] = [unit(minus(p, h)), unit(minus(e, h))];
        return !!d && !!m && (Math.abs(l - w.w) <= 2 * jamb || Math.abs(l - w.w / 2) <= jamb) && Math.abs(dot(d, m)) < 0.98 && leafLine(h, p);
      }),
    );

  // --- 막은 선이 방을 가로질렀는지 ------------------------------------------------------
  /**
   * 막은 선의 step 쪽 끝에서 벽이 그 줄로 이어지는지. 이어진 것이 벽이 아니면 막은 선이 벽의 줄 위에 놓였다고 할 수 없다. 벽이 아닌 것:
   *  - 열린 문짝: 문이 도는 호가 달렸거나, 그 줄이 닿은 벽이 거기서 바깥쪽으로 꼭 그 길이만큼 끊겨 있다
   *  - 가구나 네모난 창의 변: 막은 선의 끝에서 바깥으로 곧게 선 줄과 그 줄의 끝에서 되돌아오는 줄이 네모를 이룬다. 두 줄로 그린 벽의 끝도 그렇게 보이므로, 그때는 2 m보다 짧고 이 방의 어느 벽보다 두꺼울 때만
   *  - 벽 두께보다 짧은 마구리나 미닫이 짝의 옆면: 이미 찾은 문이나 창에 든 변이거나, 다른 쪽을 보는 문이나 창이 막은 선의 끝에서 시작하거나, 바깥으로 선 줄이 벽 두께보다 길다.
   *    두 자리 사이의 좁은 벽이면 그 토막이 더 긴 쪽이 벽이 뻗은 쪽이다. 건너편 자리가 막은 선과 한 줄이면 벽이 맞다
   */
  const onWallLine = (i: number, step: number, own: number): boolean => {
    const s = at(i);
    const [q, next] = [go(i + step, step), go(i + 2 * step, step)];
    if (!q.e || at(i + step).cut >= 0 || dot(q.e, step > 0 ? s.u! : back(s.u!)) < 0.9999 || Math.abs(cross(q.e, s.u!)) > 2e-3) return false;
    const out = wallward(s.u!);
    /** 바깥으로 곧게 선 줄의 길이와, 거기서 그 토막만큼 되돌아오는 줄이 있는지 */
    const f = { o: q.from, d: q.e, n: out, w: q.len };
    const across = seen(f, [-tol, tol], [tol, leafMax]).filter((x) => Math.abs(x.u1 - x.u0) <= tol / 2);
    const deep = spans(across.map((x) => [Math.min(x.v0, x.v1), Math.max(x.v0, x.v1)] as const), tol).find(([lo]) => lo <= tol)?.[1] ?? 0;
    const box = deep > thin && rowsIn(f, deep - tol, deep + tol).some((x) => x.from <= tol && x.to >= q.len - tol);
    // 벽 뒤에 붙은 옆방의 가구를 잰 것도 섞여 있다: 막은 선의 건너편 끝에서 쟀거나 두 번 넘게 나온 두께만 믿는다
    const others = wallDepths.filter(({ k }) => k !== turned(i + step));
    const most = others.reduce((m, { k, d }) => (k === turned(i - step) || others.filter((x) => Math.abs(x.d - d) <= tol).length > 1 ? Math.max(m, d) : m), 0);
    if (box && (!double || deep > 1.05 * cap || (deep > 0.6 * cap && q.len <= 5 * cap && most > 0 && deep > 1.1 * most))) return false;
    if (q.len > 1.05 * cap) {
      const wall = seen({ o: q.to, d: out, n: wallward(out), w: q.len }, [tol, q.len + 2 * jamb], [-tol, tol]).filter((x) => Math.abs(x.v1 - x.v0) <= tol / 2);
      const gap = wall.reduce((m, x) => Math.min(m, x.u0, x.u1), Infinity);
      return !onLeaf(along(q.from, q.e, cap / 2)) && !(q.len <= leafMax && Math.abs(gap - q.len) <= 2 * jamb);
    }
    /** 그 점에서 시작하는 찾은 자리가 막은 선과 한 줄인지(1), 다른 쪽을 보는지(-1) */
    const meets = (p: Vec2): number =>
      ways.reduce((m, w, k) => {
        const d = k !== own && Math.min(apart(w.a, p), apart(w.b, p)) <= tol ? unit(minus(w.b, w.a)) : null;
        return d ? (Math.abs(dot(d, s.u!)) > 0.9999 ? 1 : m || -1) : m;
      }, 0);
    if (meets(q.to) > 0) return true;
    if (at(i + step).used || meets(q.from) < 0) return false;
    /** 그 토막의 다른 끝에서 둘레가 방 쪽이 아니라 바깥쪽으로 꺾인다 */
    const juts = !!next.e && dot(next.e, out) > 0.5;
    return deep <= (double ? 1.05 : 0.6) * cap && !(juts && q.len <= deep + tol);
  };
  for (const { at: k, i } of spanned) {
    const s = at(i);
    // 두 자리와 그 사이의 좁은 벽을 하나로 이었으면 그 벽의 줄이 막은 선 위에 있다
    const pier = rowsIn({ o: s.a, d: s.u!, n: wallward(s.u!), w: s.len }, -tol, tol).some((x) => !x.full && x.on.some(([p, q]) => q - p > thin && p > jamb && q < s.len - jamb));
    if (!pier && (onWallLine(i, -1, k) || onWallLine(i, 1, k))) continue;
    if (k >= 0) ways[k] = { ...ways[k]!, kind: 'unsure' };
    odd.push([s.a, s.b]);
  }

  // --- 풀지 못한 것 ------------------------------------------------------------------
  // 문이 도는 호에 닿아 미뤄 둔 막은 선을 그 문이 쓰지 않았다
  for (const s of sides) if (s.cut >= 0 && !s.used && s.len >= least) odd.push([s.a, s.b]);
  // 막은 벽 끝이 어느 자리의 마구리도 아니면 둘레가 벽 속이나 옆방으로 들어갔다
  for (const s of sides) if (s.bar && (!s.used || [s.a, s.b].some(isTip))) odd.push([s.a, s.b]);
  // 방 안쪽으로 벽 두께 안에 둘레와 나란한 줄이 길게 떠 있다: 둘레가 벽의 바깥 면이고 벽 속이 방에 붙었다
  if (!hole) {
    const all = sides.filter((s) => s.u && s.len > cap).map((s) => ({ s, on: rowsIn({ o: s.a, d: s.u!, n: back(wallward(s.u!)), w: s.len }, thin, cap).reduce((m, x) => Math.max(m, x.cover), 0) }));
    if (all.reduce((m, q) => m + q.on, 0) >= 0.2 * sides.reduce((m, s) => m + s.len, 0)) odd.push(...all.filter((q) => q.on > cap).map(({ s }) => [s.a, s.b]));
  }
  // 찾은 것이 문짝에 가린 자리에서 시작한다: 나머지는 보지 못했다
  for (const w of ways) if ([w.a, w.b].some((p) => tips.some((q) => apart(p, q) <= 2 * tol))) odd.push([w.a, w.b]);
  // 둘레가 따라간 호를 풀지 못했다. 두 변이 다 보이는 부채꼴은 놓인 것이다
  sides.forEach((s, i) => {
    if (s.c && !s.used && apart(s.a, s.c) >= leafMin && apart(s.a, s.c) <= leafMax && (leafLine(s.c, s.a, 0.1) || leafLine(s.c, s.b, 0.1)) && !leavesAt(i).every((x) => x)) odd.push([s.a, s.b]);
  });
  // 문이 도는 호가 벽에 달렸는데 그 자리에서 아무것도 찾지 못했다
  const hung = new Map<number, { ends: [Vec2, Vec2]; open: boolean; met: boolean }>();
  for (const s of sides) {
    if (!s.u || s.cut >= 0 || s.used) continue;
    const f = { o: s.a, d: s.u, n: wallward(s.u), w: s.len };
    for (const i of near(arcTree, f, [-slack, s.len + slack], [-leafMax, cap + leafMax])) {
      const q = arcs[i]!;
      const [cu, cv] = into(f, q.c);
      if (cv < -tol || cv > cap) continue;
      for (const [shut, tip] of [[q.a, q.b], [q.b, q.a]] as const) {
        const [pu, pv] = into(f, shut);
        const r = apart(shut, q.c);
        const [lo, hi] = [Math.min(cu, pu), Math.max(cu, pu)];
        if (r < leafMin || r > leafMax || Math.abs(pv - cv) > 0.12 * r || lo < -slack || hi > s.len + slack || !leafLine(q.c, tip)) continue;
        // 경첩이 놓인 줄이 그 문 밖으로도 이어져야 이 벽에 단 문이다. 아니면 곁에 선 다른 벽의 문이 나란히 열린 것이다
        const on = seen(f, [lo - jamb, hi + jamb], [cv - 2 * tol, cv + 2 * tol]).some((x) => Math.abs(x.v1 - x.v0) <= tol / 2 && (Math.min(x.u0, x.u1) < lo - jamb || Math.max(x.u0, x.u1) > hi + jamb));
        if (!on) continue;
        const met = ways.some((w) => ((a, b) => Math.max(Math.abs(a[1]), Math.abs(b[1])) <= 1.1 * cap && Math.min(hi, Math.max(a[0], b[0])) - Math.max(lo, Math.min(a[0], b[0])) > 0.5 * r)(into(f, w.a), into(f, w.b)));
        const was = hung.get(i) ?? { ends: [q.c, shut], open: false, met: false };
        hung.set(i, { ends: was.ends, open: was.open || facing(q.c, shut, tip) >= 0, met: was.met || met });
      }
    }
  }
  for (const { ends, open, met } of hung.values()) if (open && !met) odd.push(ends);

  /** 그 자리에 그려진 것의 자: 줄의 수, 길이의 합, 벽의 면과 가운데에서 떨어진 거리, 호의 수와 크기. 폭을 1로 보므로 옮기거나 돌리거나 크기를 바꾸어도 같다 */
  function inkOf({ a, b }: Way): number[] {
    const [d, w] = [unit(minus(b, a)), apart(a, b)];
    if (!d) return [];
    const f = { o: a, d, n: wallward(d), w };
    const sum = [0, 0, 0, 0, 0, 0];
    for (const s of seen(f, [0, w], [-cap, cap])) {
      let [lo, hi] = [0, s.bar ? 0 : 1];
      for (const [p, q, least, most] of [[s.u0, s.u1, 0, w], [s.v0, s.v1, -cap, cap]] as const) {
        if (Math.abs(q - p) <= tol / 2) continue;
        const [x, y] = [(least - p) / (q - p), (most - p) / (q - p)];
        [lo, hi] = [Math.max(lo, Math.min(x, y)), Math.min(hi, Math.max(x, y))];
      }
      const len = (hi - lo) * Math.hypot(s.u1 - s.u0, s.v1 - s.v0);
      if (!(len > tol)) continue;
      const mid = (lo + hi) / 2;
      sum[0]! += 1;
      sum[1]! += len / w;
      sum[2]! += (len * Math.abs(s.v0 + (s.v1 - s.v0) * mid)) / w / w;
      sum[3]! += (len * Math.abs(s.u0 + (s.u1 - s.u0) * mid - w / 2)) / w / w;
    }
    for (const i of near(arcTree, f, [-tol, w + tol], [-cap, cap])) {
      const { c, a: p } = arcs[i]!;
      const [u, v] = into(f, c);
      if (u < -tol || u > w + tol || Math.abs(v) > cap) continue;
      sum[4]! += 1;
      sum[5]! += apart(c, p) / w;
    }
    return sum;
  }
  return { ways: ways.map((w) => (w.kind === 'unsure' ? { ...w, ink: inkOf(w) } : w)), odd };
}

/** 이름(도면층 · 블록)이 문이나 창을 말하는지. 낱말로 떼어 본다: 「문자」 「창고」 「방문자」는 아니다 */
export function saysOf(name: string): Says {
  const words = name.normalize('NFKC').toUpperCase().split(/[^\p{L}]+/u).filter(Boolean);
  const [door, window] = [
    words.some((w) => /DOOR|도어|ドア|扉|門|门/.test(w) || /^(?:DR|문)$/.test(w) || /^문(?:짝|틀|선|턱)$/.test(w) || /(?:방화|현관|출입|자동|미닫이|여닫이|미서기|방|욕실|철|목|외|쌍)문$/.test(w)),
    words.some((w) => /WINDOW|GLAZ|창문|窗|窓/.test(w) || /^(?:WIN|WD?W|창|창틀)$/.test(w) || /(?:고정|미서기|미닫이|여닫이|발코니|외부|내부)창$/.test(w)),
  ];
  return door && window ? 'either' : door ? 'door' : window ? 'window' : words.some((w) => /창호|建具/.test(w)) ? 'either' : null;
}
/** 이름이 보를 말하는지 */
export const isBeamName = (name: string): boolean => /BEAM|GIRDER|(?:^|[^A-Z])(?:BM|GDR)(?![A-Z])|거더|(?:^|[^가-힣])(?:큰|작은)?보(?![가-힣])|梁/.test(name.normalize('NFKC').toUpperCase());
/** 이름이 벽이나 기둥을 말하는지 */
export const isWallName = (name: string): boolean => name.normalize('NFKC').toUpperCase().split(/[^\p{L}]+/u).some((w) => /WALL|COLUMN|기둥|壁|墙|柱/.test(w) || /^(?:COLS?|벽|벽체|옹벽|내벽|외벽)$/.test(w));
