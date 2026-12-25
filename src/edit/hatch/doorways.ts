/**
 * 방의 둘레에 난 문 · 창 · 트인 데를 찾아 폭을 재는 셈(방 면적표의 마감 물량 — 787차). AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다.
 * 둘레의 고리(boundary.ts)는 문에서 열린 문짝과 문이 도는 호를, 창에서 유리의 줄을 따라간다. 걸레받이와 벽면적에는 그 자리에서 벽이 끊긴 폭이 든다.
 *
 *  - 문: 문이 도는 호와 문짝이 있거나, 끊긴 벽의 한쪽에 그 폭만 한 문짝이 떠 있거나, 그 자리의 줄이 문의 도면층 · 블록에 있다. 폭은 호의 반지름이 아니라 벽에서 벽까지다(문틀이 든다)
 *  - 창: 벽 두께 사이에 나란한 줄이 끝에서 끝까지 놓였다. 두 면의 줄과 가운데 줄 하나, 또는 가운데의 두 줄. 창의 도면층 · 블록에 있어도 창이다
 *  - 트인 데: 막고 잰 열린 자리(openings.ts)에 아무 줄도 없다
 *  - 가르지 못함: 줄 하나로만 막힌 자리, 문턱만 두 줄인 자리, 어긋나 겹친 두 짝(미닫이 문도 창도 그림이 같다), 모서리에서 막은 자리. 빼지 않고 몇 곳인지 말한다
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
export type WayKind = 'door' | 'window' | 'open' | 'unsure';
export interface Way {
  kind: WayKind;
  /** 벽이 끊긴 두 끝 */
  a: Vec2;
  b: Vec2;
  /** 벽에서 벽까지의 폭 */
  w: number;
  /** 둘레가 이 자리에서 쓴 길이. 벽에 붙여 연 문짝 뒤의 벽은 뺀 것이라 폭보다 짧을 수도 있다 */
  run: number;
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
}
interface Row {
  v: number;
  /** 끝에서 끝까지 놓였는지와 덮은 길이, 놓인 데 */
  full: boolean;
  cover: number;
  from: number;
  to: number;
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
export function waysOf(loop: readonly Piece[], marks: readonly Mark[], cuts: readonly (readonly Vec2[])[], cap: number, hole = false): Way[] {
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
    return pc.k === 'line' && u ? [{ a: pc.a, b: pc.b, u, len: apart(pc.a, pc.b), says }] : [];
  });
  const arcs = marks.flatMap(({ pc }) => {
    const sweep = pc.k === 'arc' ? Math.abs(pc.sw) : pc.k === 'ell' ? Math.abs(pc.dt) : 0;
    return (pc.k === 'arc' || pc.k === 'ell') && sweep > 0.26 && sweep < 2 ? [{ c: pc.c, a: pieceAt(pc, 0), b: pieceAt(pc, 1), box: pieceBox(pc) }] : [];
  });
  const lineTree = boxTree(lines.length, (i) => ((l) => ({ minX: Math.min(l.a.x, l.b.x), minY: Math.min(l.a.y, l.b.y), maxX: Math.max(l.a.x, l.b.x), maxY: Math.max(l.a.y, l.b.y) }))(lines[i]!));
  const arcTree = boxTree(arcs.length, (i) => arcs[i]!.box);
  const out: Way[] = [];
  if (n < 3) return out;

  // --- 둘레의 변 ---------------------------------------------------------------
  function sidesOf(): Side[] {
    const left = pathSignedArea({ pieces: [...loop], closed: true, z: 0 }) > 0 !== hole;
    const list: Side[] = [];
    // 직각으로 연 문짝은 벽 끝의 마구리와 한 줄이다: 경첩에서는 잇지 않는다
    const hinges = loop.flatMap((pc) => (pc.k === 'arc' || pc.k === 'ell' ? [pc.c] : []));
    const joins = (s: Side, t: Side): boolean =>
      s.cut === t.cut && (s.u && t.u ? Math.abs(cross(s.u, t.u)) < 1e-6 && dot(s.u, t.u) > 0 && !hinges.some((c) => apart(c, s.b) <= tol) : !!s.c && !!t.c && apart(s.c, t.c) <= tol && Math.abs(apart(s.a, s.c) - apart(t.b, t.c)) <= tol);
    for (const pc of left ? loop : [...loop].reverse().map(reversePiece)) {
      const [a, b, len] = [pieceAt(pc, 0), pieceAt(pc, 1), pieceLength(pc)];
      if (!(len > tol / 100)) continue;
      const mid = pieceAt(pc, 0.5);
      const s: Side = { a, b, len, u: pc.k === 'line' ? unit(minus(b, a)) : null, c: pc.k === 'arc' || pc.k === 'ell' ? pc.c : null, cut: pc.k === 'line' ? cuts.findIndex((q) => onPath(q, mid)) : -1, used: false };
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
      return Math.max(u0, u1) >= us[0] && Math.min(u0, u1) <= us[1] && Math.max(v0, v1) >= vs[0] && Math.min(v0, v1) <= vs[1] ? [{ u0, v0, u1, v1, says: l.says }] : [];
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
  /** 벽과 나란한 줄들: 벽 속으로 lo에서 hi까지 */
  const rowsIn = (f: Frame, lo: number, hi: number): Row[] => {
    const list = seen(f, [0, f.w], [lo, hi])
      .filter((s) => Math.abs(s.v1 - s.v0) <= tol / 2 && Math.abs(s.u1 - s.u0) > thin)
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
      return { v: g[0]!.v, full: !twice && inside.some(([p, q]) => p <= edge && q >= f.w - edge), cover: inside.reduce((s, [p, q]) => s + q - p, 0), from: all[0]![0], to: all.at(-1)![1] };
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
  /** 마구리로 잰 벽 두께. 마구리에 이어 곧게 연 문짝이나 옆방의 벽이 있으면 벽의 다른 면이 닿은 데까지: 창 쪽에는 유리의 줄이 먼저 닿으므로 양쪽에서 처음 닿은 것 가운데 깊은 쪽이다. 마구리가 아니면 Infinity */
  const deepOf = (f: Frame, { u, stops }: Cap): number => {
    const touch = (side: number) => (v: number): boolean => seen(f, side < 0 ? [u - thin, u] : [u, u + thin], [v - tol, v + tol]).some((s) => Math.abs(s.v1 - s.v0) <= tol / 2 && (side < 0 ? Math.min(s.u0, s.u1) < u - thin / 2 : Math.max(s.u0, s.u1) > u + thin / 2));
    const met = stops.length > 1 ? [-1, 1].flatMap((side) => stops.find(touch(side)) ?? []) : [];
    return met.length ? met.reduce((m, v) => Math.max(m, v)) : (stops.at(-1) ?? Infinity);
  };
  /** 끝의 마구리로 잰 벽 두께. 없으면 null */
  const thickOf = (f: Frame, ends: readonly number[] = [0, f.w]): number | null => {
    const deep = ends.flatMap((u) => capsIn(f, u - tol, u + tol).map((q) => deepOf(f, q))).filter((d) => d < Infinity);
    return deep.length ? deep.reduce((m, d) => Math.min(m, d)) : null;
  };

  // --- 그 자리가 무엇인지 ----------------------------------------------------------
  /** 경첩 c에서 문짝의 끝 tip까지 그은 줄이 있는지 */
  const leafLine = (c: Vec2, tip: Vec2): boolean => {
    const d = unit(minus(tip, c));
    const l = apart(tip, c);
    if (!d) return false;
    const f = { o: c, d, n: wallward(d), w: l };
    return seen(f, [0, l], [-0.2 * cap, 0.2 * cap]).some((s) => Math.abs(s.v1 - s.v0) <= 0.03 * l && Math.min(s.u0, s.u1) <= 0.2 * cap && Math.max(s.u0, s.u1) >= 0.7 * l && Math.abs(s.u1 - s.u0) <= 1.1 * l);
  };
  /** 구석에 단 문을 옆벽에 붙여 연 것을 옆벽 쪽에서 보았는지: 닫히는 자리여야 할 데를 벽의 줄이 끊기지 않고 지나가고, 문짝이어야 할 줄은 그 끝을 지나 벽으로 이어진다 */
  const swapped = (c: Vec2, shut: Vec2, tip: Vec2): boolean => {
    const [d, e] = [unit(minus(shut, c)), unit(minus(tip, c))];
    if (!d || !e) return false;
    const [l, m] = [apart(shut, c), apart(tip, c)];
    const flat = (s: Seen): boolean => Math.abs(s.v1 - s.v0) <= tol / 2;
    return (
      seen({ o: c, d, n: wallward(d), w: l }, [0, l], [-tol, tol]).some((s) => flat(s) && Math.min(s.u0, s.u1) <= tol && Math.max(s.u0, s.u1) >= l - tol && Math.abs(s.u1 - s.u0) > l + jamb) &&
      seen({ o: c, d: e, n: wallward(e), w: m }, [m, m + jamb], [-tol, tol]).some((s) => flat(s) && Math.max(s.u0, s.u1) >= m + jamb)
    );
  };
  /** 문의 표시: 문이 도는 호들이 그 폭을 채우면 door, 일부만 차지하면 part */
  const swings = (f: Frame, deep: number): { is: 'door' | 'part'; lo: number; hi: number } | null => {
    const list: [number, number][] = [];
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
        if (swapped(q.c, shut, tip)) continue;
        // 문짝을 긋지 않은 호는 그 자리에 꼭 맞을 때만
        if (leafLine(q.c, tip) || (Math.abs(lo) <= 2 * tol && Math.abs(hi - f.w) <= 2 * tol && Math.min(Math.abs(cv), Math.abs(cv - deep)) <= 2 * tol)) list.push([lo, hi]);
      }
    }
    const all = spans(list, jamb);
    const width = all.reduce((s, [p, q]) => s + q - p, 0);
    return all.length ? { is: all.length === 1 && f.w - width <= 2 * slack && width >= 0.6 * f.w ? 'door' : 'part', lo: all[0]![0], hi: all.at(-1)![1] } : null;
  };
  /** 호 없이 열린 문짝: 한쪽 끝에서 비스듬히나 곧게 나와 떠 있고 그 폭만 하다. 두 짝이면 저마다 반 */
  const leaves = (f: Frame, deep: number): { end: number; share: number; hinge: Vec2; tip: Vec2 }[] =>
    seen(f, [-slack, f.w + slack], [-slack, deep + slack]).flatMap((s) => {
      const l = Math.hypot(s.u1 - s.u0, s.v1 - s.v0);
      if (Math.abs(s.u1 - s.u0) > 0.98 * l || l < 1.25 * cap || l > 3 * cap) return [];
      return ([[s.u0, s.v0, s.u1, s.v1], [s.u1, s.v1, s.u0, s.v0]] as const).flatMap(([hu, hv, tu, tv]) => {
        const end = Math.abs(hu) <= 0.11 * cap ? 0 : Math.abs(hu - f.w) <= 0.11 * cap ? 1 : -1;
        // 그 자리 쪽으로 기울거나 곧게 서서 벽 두께 밖으로 나온다
        if (end < 0 || hv < -jamb || hv > deep + jamb || (end ? hu - tu : tu - hu) < -0.02 * l || (tv > -0.2 * l && tv < deep + 0.2 * l)) return [];
        const tip = spot(f, tu, tv);
        const g = { o: tip, d: f.d, n: f.n, w: 0 };
        // 문이 도는 호가 달린 문짝은 그 호가 말한다
        if (near(arcTree, g, [-jamb, jamb], [-jamb, jamb]).some((k) => apart(arcs[k]!.a, tip) <= jamb || apart(arcs[k]!.b, tip) <= jamb)) return [];
        // 막고 잰 열린 자리에서 끝난 것은 벽이다
        if (cuts.some((c) => apart(c[0]!, tip) <= tol || apart(c.at(-1)!, tip) <= tol)) return [];
        // 떠 있는 끝: 문짝의 두께 말고는 닿은 것이 없다
        const self = (u: number, v: number): boolean => Math.hypot(u - (hu - tu), v - (hv - tv)) <= tol;
        const touched = seen(g, [-tol, tol], [-tol, tol]).some((q) => Math.hypot(q.u1 - q.u0, q.v1 - q.v0) > jamb && !self(q.u0, q.v0) && !self(q.u1, q.v1));
        return touched ? [] : [{ end, share: l / f.w, hinge: spot(f, hu, hv), tip }];
      });
    });
  const ajar = (f: Frame, deep: number): boolean => {
    const list = leaves(f, deep);
    return list.some((q) => q.share >= 0.8 && q.share <= 1.12) || list.some((p) => p.share >= 0.44 && p.share <= 0.52 && list.some((q) => q.end !== p.end && Math.abs(q.share - p.share) <= 0.01));
  };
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
  const named = (f: Frame, lo: number, hi: number): Says => {
    const list = seen(f, [0, f.w], [lo, hi]).filter((s) => s.says);
    const says = (['door', 'window', 'either'] as const).filter((k) => {
      const all = spans(list.filter((s) => s.says === k).map((s) => [Math.max(0, Math.min(s.u0, s.u1)), Math.min(f.w, Math.max(s.u0, s.u1))] as const), jamb);
      return all.reduce((s, [p, q]) => s + q - p, 0) >= 0.7 * f.w;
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
    out.push({ kind, a, b, w, run });
    for (const k of used) at(k).used = true;
  };
  /** 벽이 끊긴 자리(막은 자리나 벽 두께만큼 들어간 자리)가 무엇인지 */
  const broken = (f: Frame, t: number | null): WayKind | null => {
    const glass = t === null ? null : glazing(rowsIn(f, -tol, t + tol), f.w, t);
    // 창의 줄과 문이 도는 호가 함께 있으면 모른다
    const swing = swings(f, t ?? 0.5 * cap);
    if (swing) return swing.is === 'door' && glass !== 'window' ? 'door' : 'unsure';
    if (glass !== 'window' && ajar(f, t ?? 0)) return 'door';
    const says = named(f, t === null ? -0.5 * cap : -tol, (t ?? 0.5 * cap) + tol);
    if (says) return says === 'either' ? 'unsure' : says;
    if (t !== null) return glass === 'window' ? glass : glass ? 'unsure' : null;
    // 한 줄 벽: 벽의 줄을 사이에 두고 같은 거리에 놓인 두 줄이면 창이다
    const all = rowsIn(f, -0.5 * cap, 0.5 * cap).filter((r) => r.from >= -jamb && r.to <= f.w + jamb);
    const rows = all.filter((r) => r.full);
    if (rows.some((p) => p.v < -tol / 2 && rows.some((q) => q.v > tol / 2 && Math.abs(p.v + q.v) <= 0.3 * (q.v - p.v)))) return 'window';
    return rows.length || all.reduce((m, r) => m + r.cover, 0) >= 0.7 * f.w ? 'unsure' : null;
  };

  // --- 막고 잰 열린 자리 -----------------------------------------------------------
  sides.forEach((s, i) => {
    if (s.cut < 0 || s.used) return;
    if (cuts[s.cut]!.length > 2) {
      const all = sides.flatMap((q, k) => (q.cut === s.cut ? [k] : []));
      const w = all.reduce((m, k) => m + at(k).len, 0);
      const path = cuts[s.cut]!;
      if (w >= least) put('unsure', path[0]!, path.at(-1)!, w, w, all);
      return;
    }
    s.used = true;
    // 덜 닿은 벽을 이은 것은 문이 아니다
    if (s.len < least || !s.u) return;
    const f = { o: s.a, d: s.u, n: wallward(s.u), w: s.len };
    // 양쪽이 그 줄로 이어지는 벽일 때만 폭을 믿는다. 한쪽은 곧게 만난 옆벽이어도 된다
    const ends = [go(i - 1, -1), go(i + 1, 1)].map((q, k) => (!q.e ? 0 : ((c) => (c > 0.999 ? 2 : Math.abs(c) < 0.02 && q.len > cap ? 1 : 0))(dot(q.e, k ? s.u! : back(s.u!)))));
    const t = thickOf(f);
    // 두 짝 문의 한 짝만 막은 자리면 다른 짝의 호에서 끝난다
    const half = [at(i - 1), at(i + 1)].some((q) => q.c) && swings(f, t ?? 0.5 * cap)?.is === 'door';
    const kind = ends[0]! + ends[1]! > 2 || half ? (broken(f, t) ?? 'open') : 'unsure';
    // 문틀과 네모난 문짝의 두께까지가 벽이 끊긴 폭이다
    const [a, b] = [footOf(i - 1, -1, s.a, back(s.u)), footOf(i + 1, 1, s.b, s.u)].map((x) => (x.wall || x.deep ? 0 : x.run)) as [number, number];
    const swing = kind === 'door' ? swings(f, t ?? 0.5 * cap) : null;
    const [lo, hi] = [Math.max(-jamb, Math.min(-a, swing?.lo ?? 0)), Math.min(s.len + jamb, Math.max(s.len + b, swing?.hi ?? 0))];
    put(kind, spot(f, lo, 0), spot(f, hi, 0), hi - lo, hi - lo, [i]);
  });

  // --- 끊긴 자리의 끝에서 벽의 면까지 ---------------------------------------------------
  interface Foot {
    at: Vec2;
    run: number;
    /** 벽 두께로 지나온 깊이 */
    deep: number;
    /** 벽 끝이 아니라 옆벽을 만났다: 그 방향 */
    wall: Vec2 | null;
    used: number[];
    /** 마구리를 지나기 전 */
    flat: { at: Vec2; run: number };
  }
  /** 변 k부터 step 쪽으로 가며 문틀과 마구리를 지난다. away = 그 자리에서 멀어지는 방향 */
  function footOf(k: number, step: number, from: Vec2, away: Vec2, hinge?: Vec2): Foot {
    const foot: Foot = { at: from, run: 0, deep: 0, wall: null, used: [], flat: { at: from, run: 0 } };
    /** 변 i가 벽의 면인지: 멀어져 가고, 곧 다시 꺾여 벽으로 이어지는 문틀의 변이 아니다 */
    const face = (i: number): boolean => {
      const q = go(i, step);
      if (!q.e || dot(q.e, away) <= 0.26) return false;
      // 네모난 문짝의 밑동
      if (hinge && q.len <= 0.2 * cap && apart(q.to, hinge) <= 2 * tol) return false;
      return q.len > jamb || !short(i + step) || at(i + step).len > jamb;
    };
    /** 변 i가 벽이 아니라 아직 보지 않은 다른 문의 문짝인지: 호의 중심에서 시작해 호로 이어진다 */
    const leads = (i: number): boolean => ((q) => !!q.c && !q.used && apart(go(i, step).from, q.c) <= 0.2 * cap)(at(i + step));
    /** 변 i가 벽 끝의 마구리나 문틀의 옆변인지 */
    const short = (i: number): boolean => {
      const [q, r] = [go(i, step), go(i + step, step)];
      return !!q.e && Math.abs(dot(q.e, away)) <= 0.26 && q.len <= 1.05 * cap && !!r.e && r.len > tol && !at(i + step).used && dot(r.e, away) > 0.26 && !leads(i + step);
    };
    for (let i = k; foot.used.length < 6; i += step) {
      const q = go(i, step);
      if (!q.e || at(i).used || face(i)) break;
      const side = Math.abs(dot(q.e, away)) <= 0.26;
      if (side ? !short(i) : q.len > 0.2 * cap) {
        if (side) foot.wall = q.e;
        break;
      }
      [foot.at, foot.run] = [q.to, foot.run + q.len];
      if (side) foot.deep += q.len;
      foot.used.push(i);
    }
    // 벽의 면과 한 줄로 놓인 문틀: 그 바깥 변까지가 벽이 끊긴 폭이다
    const end = go(k + step * foot.used.length, step);
    if (!foot.wall && end.e && dot(end.e, away) > 0.26) {
      const n2 = wallward(step > 0 ? end.e : back(end.e));
      const frame = capsIn({ o: foot.at, d: end.e, n: n2, w: jamb }, tol, jamb).filter((x) => x.drawn && x.u <= end.len + tol && x.stops.length > 0).at(-1);
      if (frame) [foot.at, foot.run] = [along(foot.at, end.e, frame.u), foot.run + frame.u];
    }
    return foot;
  }

  // --- 둘레가 문짝과 호를 따라간 자리 ---------------------------------------------------
  /** 호 i의 step 쪽 끝에서 경첩까지 이어진 문짝 */
  const leafAt = (i: number, step: number): { next: number; run: number; at: Vec2; used: number[] } | null => {
    const s = at(i);
    const tip = step > 0 ? s.b : s.a;
    const long = apart(tip, s.c!);
    const w = unit(minus(s.c!, tip));
    let [k, run] = [i + step, 0];
    const used: number[] = [];
    // 네모난 문짝의 두께
    while (used.length < 3 && go(k, step).len <= 0.2 * cap && at(k).u) {
      run += at(k).len;
      used.push(k);
      k += step;
    }
    const q = go(k, step);
    if (!w || !q.e || q.len < 0.5 * long || q.len > long + 0.2 * cap || dot(q.e, w) < 0.99 || Math.abs(cross(minus(s.c!, q.from), q.e)) > 0.2 * cap) return null;
    return { next: k + step, run: run + q.len, at: q.to, used: [...used, k] };
  };
  const close = (a: Foot, b: Foot, inward: boolean): void => {
    for (const [p, q] of [[a, b], [b, a]] as const) {
      // 방 안으로 여는 문은 벽의 면에서 시작한다: 한쪽만 꺾인 것은 마구리가 아니라 덧기둥이다
      if (inward && p.deep > 0.1 * cap && Math.abs(p.deep - q.deep) > 0.1 * cap) [p.at, p.run, p.deep] = [p.flat.at, p.flat.run, 0];
      // 밖으로 여는 문의 한쪽이 옆벽이면 반대쪽 마구리만큼 문간이다
      else if (!inward && p.wall && q.deep > 0) [p.at, p.run, p.wall] = [along(p.at, p.wall, q.deep), p.run + q.deep, null];
    }
  };
  sides.forEach((s, i) => {
    if (!s.c || s.used) return;
    const [one, two] = [leafAt(i, 1), leafAt(i, -1)];
    // 두 변이 다 있는 부채꼴은 놓인 것이다
    if (one && two) return;
    const inward = cross(minus(s.b, s.a), minus(s.c, s.a)) < 0;
    const leaf = one ?? two;
    if (!leaf) {
      flush(s, i);
      return;
    }
    const step = one ? 1 : -1;
    const shut = step > 0 ? s.a : s.b;
    const r = apart(shut, s.c);
    if (r < leafMin || r > leafMax) return;
    // 두 짝 문: 두 호가 맞닿는다
    const k = i - step;
    const mate = at(k).c && !at(k).used && at(k) !== s ? leafAt(k, -step) : null;
    const d = unit(minus(mate ? at(k).c! : shut, s.c));
    if (!d) return;
    const [a, b] = [footOf(leaf.next, step, leaf.at, back(d), s.c), mate ? footOf(mate.next, -step, mate.at, d, at(k).c!) : footOf(k, -step, shut, d)];
    close(a, b, inward);
    const w = Math.abs(dot(minus(b.at, a.at), d));
    const own = mate ? apart(at(k).c!, s.c) : r;
    const run = s.len + leaf.run + a.run + b.run + (mate ? at(k).len + mate.run : 0);
    put(w >= 0.9 * own && w <= own + 2 * slack ? 'door' : 'unsure', a.at, b.at, w, run, [i, ...leaf.used, ...a.used, ...b.used, ...(mate ? [k, ...mate.used] : [])]);
  });
  /** 구석에 단 문을 옆벽에 붙여 열었다: 문짝이 옆벽의 줄에 겹쳐 둘레에는 호만 보인다. 문짝 뒤의 벽은 그대로 벽이다 */
  function flush(s: Side, i: number): void {
    for (const step of [1, -1]) {
      const [tip, shut] = step > 0 ? [s.b, s.a] : [s.a, s.b];
      const c = s.c!;
      const [w, d, r] = [unit(minus(tip, c)), unit(minus(shut, c)), apart(shut, c)];
      let [k, thick] = [i + step, 0];
      const used = [i];
      // 네모난 문짝의 두께
      while (used.length < 4 && go(k, step).len <= 0.2 * cap && at(k).u) {
        thick += at(k).len;
        used.push(k);
        k += step;
      }
      const q = go(k, step);
      if (!w || !d || r < leafMin || r > leafMax || !q.e || dot(q.e, w) < 0.99 || Math.abs(cross(minus(c, q.from), q.e)) > 2 * tol || !leafLine(c, tip)) continue;
      const b = footOf(i - step, -step, shut, d);
      if (b.wall || b.deep || swapped(c, shut, tip)) continue;
      put('door', c, b.at, dot(minus(b.at, c), d), s.len + thick + b.run - dot(minus(q.from, c), q.e), [...used, ...b.used]);
      return;
    }
  }

  /** 한 줄 벽에 걸쳐 놓인 창의 두 끝: 거기서 벽 쪽으로 나간 줄은 마구리가 아니다 */
  const posts: Vec2[] = [];

  // --- 벽 두께만큼 들어가거나 나온 자리 ---------------------------------------------------
  // 나온 자리부터: 한 줄 벽의 두 창 사이는 들어간 자리처럼 보인다. 한쪽이 옆벽인 것은 마지막에: 구석 가까이에 난 다른 문의 마구리를 벽의 면으로 본다
  for (const turn of ['bump', 'both', 'side'] as const) sides.forEach((s, i) => {
    const bump = turn === 'bump';
    if (!s.u || s.used || s.len < least) return;
    const [p, q] = [go(i - 1, -1), go(i + 1, 1)];
    const wall = wallward(s.u);
    if (!p.e || !q.e || at(i - 1).used || at(i + 1).used) return;
    const [a, b] = [footOf(i - 1, -1, s.a, back(s.u)), footOf(i + 1, 1, s.b, s.u)];
    const used = [i, ...a.used, ...b.used];
    const run = s.len + a.run + b.run;
    /** 벽의 면에서 그 변까지 들어간 깊이 */
    const [da, db] = [a, b].map((x) => dot(minus(s.a, x.at), wall)) as [number, number];
    if (bump !== (da < -tol && db < -tol) || (turn === 'side') !== (!!a.wall || !!b.wall)) return;
    if (bump) {
      if (Math.abs(da - db) > tol) return;
      // 한 줄 벽에 걸쳐 놓인 네모난 창
      const f = { o: a.at, d: s.u, n: wall, w: apart(a.at, b.at) };
      const deep = -da;
      const far = deep <= 0.4 * cap && rowsIn(f, tol, 0.5 * cap).some((x) => x.full && x.from >= -jamb && x.to <= f.w + jamb && Math.abs(x.v - deep) <= 0.3 * (x.v + deep) && f.w >= 2.9 * (x.v + deep));
      if (far) {
        put('window', a.at, b.at, f.w, run, used);
        posts.push(a.at, b.at);
      } else if (deep <= jamb) {
        // 벽의 줄 양쪽에 어긋나 겹친 두 짝: 미닫이 문도 창도 이렇게 그린다
        const mate = rowsIn(f, tol, 2 * jamb).find((x) => Math.abs(x.v - deep) <= 0.5 * deep && (x.from < -0.5 * f.w || x.to > 1.5 * f.w) && x.to - x.from <= 1.5 * f.w && x.cover > 0);
        if (mate) {
          const [lo, hi] = [Math.min(0, mate.from), Math.max(f.w, mate.to)];
          put('unsure', spot(f, lo, 0), spot(f, hi, 0), hi - lo, run + hi - lo - f.w, used);
        }
      }
      return;
    }
    if ((a.wall && b.wall) || (a.wall ? db : da) <= tol || (!a.wall && !b.wall && Math.abs(da - db) > tol)) return;
    const deep = a.wall ? db : da;
    if (deep > 1.05 * cap) return;
    const walled = [!!a.wall, !!b.wall];
    for (const x of [a, b]) if (x.wall) [x.at, x.run] = [along(x.at, x.wall, deep), x.run + deep];
    const f = { o: a.at, d: s.u, n: wall, w: dot(minus(b.at, a.at), s.u) };
    // 그 줄이 두 끝을 끊기지 않고 지나가면 두 가구 사이의 벽이다
    const through = seen(f, [-jamb, f.w + jamb], [deep - tol, deep + tol]).filter((x) => Math.abs(x.v1 - x.v0) <= tol / 2);
    if ([0, f.w].every((u) => through.some((x) => Math.min(x.u0, x.u1) < u - jamb && Math.max(x.u0, x.u1) > u + jamb))) return;
    // 옆벽의 줄은 그 변의 구석에서 끝나 벽 두께를 말하지 않는다
    const t = thickOf(f, [...(da > tol && !walled[0] ? [0] : []), ...(db > tol && !walled[1] ? [f.w] : [])]);
    const swing = swings(f, Math.max(t ?? 0, deep));
    let kind: WayKind | null = null;
    if (t !== null && t > deep + 2 * tol) kind = broken(f, t);
    else if (swing) kind = swing.is === 'door' ? 'door' : 'unsure';
    else if (ajar(f, deep)) kind = 'door';
    else if (t !== null) {
      // 마구리가 그 변에서 끝난다: 뒤에 벽이 있으면 벽감이고, 벽의 바깥 면에 그은 줄이면 막힌 자리다
      const says = named(f, -tol, deep + tol);
      const behind = rowsIn(f, deep + 2 * tol, deep + cap).some((x) => x.full);
      const left = !walled[0];
      const g = left ? { o: along(a.at, s.u, -thin), d: s.u, n: wall, w: thin } : { o: b.at, d: s.u, n: wall, w: thin };
      const skin = seen(g, [0, thin], [deep - 2 * tol, deep + 2 * tol]).some((x) => Math.abs(x.v1 - x.v0) <= tol && Math.abs(x.u1 - x.u0) >= thin / 2);
      kind = says === 'door' || says === 'window' ? says : !behind && skin ? 'unsure' : null;
    }
    if (kind) put(kind, a.at, b.at, f.w, s.len + a.run + b.run, used);
  });

  // --- 벽의 면이 곧게 지나가는 자리 -----------------------------------------------------
  for (const s of sides) {
    if (!s.u || s.used || s.cut >= 0 || s.len < least) continue;
    const f: Frame = { o: s.a, d: s.u, n: wallward(s.u), w: s.len };
    const found: [number, number][] = [];
    const caps = capsIn(f, -tol, s.len + tol).filter(({ u }) => !posts.some((p) => apart(p, spot(f, u, 0)) <= 2 * tol));
    const corner = (u: number): Cap => ({ u, stops: [], long: true, drawn: false });
    const cut = [...(caps[0] && caps[0].u <= tol ? [] : [corner(0)]), ...caps, ...(caps.length && caps.at(-1)!.u >= s.len - tol ? [] : [corner(s.len)])];
    const slots = cut.slice(1).map((q, k) => {
      const from = cut[k]!.u;
      const deep = [deepOf(f, cut[k]!), deepOf(f, q)] as const;
      const t = Math.min(...deep);
      const g = { ...f, o: along(s.a, s.u!, from), w: q.u - from };
      const rows = t < Infinity && g.w > tol ? rowsIn(g, -tol, t + tol) : [];
      return { i: k, g, t, from, to: q.u, glass: rows.length ? glazing(rows, g.w, t) : null, key: rows.filter((r) => r.full && r.v > 2 * tol && r.v < t - 2 * tol).map((r) => Math.round(r.v / tol / 4)).join(), both: Math.max(...deep) < Infinity, drawn: q.drawn && cut[k]!.drawn };
    });
    const real = slots.filter((q) => q.t < Infinity && q.g.w > thin);
    /** 벽 속에 아무 줄도 없는 토막이 있으면 줄이 있는 토막은 창이다. 없으면 온 벽에 마감선이 있다 */
    const plain = real.some((q) => q.glass === 'solid');
    const skin = new Set([real[0]?.key, real.at(-1)?.key]);
    for (const q of real) {
      if (q.g.w < least) continue;
      const lined = !plain && skin.has(q.key);
      /** 곁의 토막이 두 줄 벽인지 */
      const wall = [-1, 1].some((d) => {
        let k = q.i + d;
        // 문틀은 건너뛴다
        while (slots[k]?.drawn && slots[k]!.g.w <= jamb) k += d;
        return slots[k]?.glass === 'solid';
      });
      const swing = wall ? (swings(q.g, q.t)?.is ?? null) : null;
      const says = swing || !wall ? null : named(q.g, -tol, q.t + tol);
      const kind: WayKind | null = swing
        ? swing === 'door' && q.glass !== 'window' ? 'door' : q.glass === 'solid' ? null : 'unsure'
        : says === 'door' || says === 'window' ? says
          : q.glass === 'solid' ? (says ? 'unsure' : null)
            : q.glass === 'window' ? (lined ? null : 'window')
              : q.glass && wall && ajar(q.g, q.t) ? 'door'
                : q.glass === 'pair' ? 'unsure'
                  : !q.both ? null
                    : (q.glass === 'some' && !lined) || (q.glass === 'face' && wall && !rowsIn(q.g, q.t + 2 * tol, cap).some((x) => x.full)) ? 'unsure' : null;
      if (!kind) continue;
      // 문틀의 폭도 벽이 끊긴 폭이다
      const frame = (x: (typeof slots)[number] | undefined): number => (x?.both && x.drawn && x.g.w <= jamb ? x.g.w : 0);
      const [lo, hi] = [q.from - frame(slots[q.i - 1]), q.to + frame(slots[q.i + 1])];
      found.push([lo, hi]);
      put(kind, spot(f, lo, 0), spot(f, hi, 0), hi - lo, hi - lo);
    }
    // 벽의 줄이 끊긴 자리를 창이나 문의 도면층 · 블록의 줄이 잇는다
    const flat = seen(f, [0, s.len], [-tol, tol]).filter((x) => Math.abs(x.v1 - x.v0) <= tol / 2).map((x) => ({ lo: Math.min(x.u0, x.u1), hi: Math.max(x.u0, x.u1), says: x.says }));
    for (const says of ['window', 'door'] as const)
      for (const [lo, hi] of spans(flat.filter((x) => x.says === says).map((x) => [x.lo, x.hi] as const), tol)) {
        if (hi - lo < least || found.some(([p, q]) => p < hi - tol && q > lo + tol) || lo < -tol || hi > s.len + tol || flat.some((x) => x.says !== says && x.lo < hi - tol && x.hi > lo + tol)) continue;
        // 양쪽이 벽이어야 한다: 한 끝이 떠 있으면 벽에 나란히 열린 문짝이다
        const ends = [lo <= tol ? 1 : flat.some((x) => x.says !== says && Math.abs(x.hi - lo) <= tol) ? 2 : 0, hi >= s.len - tol ? 1 : flat.some((x) => x.says !== says && Math.abs(x.lo - hi) <= tol) ? 2 : 0];
        if (!ends[0] || !ends[1] || ends[0] + ends[1] < 3) continue;
        found.push([lo, hi]);
        put(says, spot(f, lo, 0), spot(f, hi, 0), hi - lo, hi - lo);
      }
    // 끊기지 않은 줄 위에 단 문: 경첩과 닫히는 자리가 다 그 줄 위에 있다
    const free = (lo: number, hi: number): boolean => lo >= -tol && hi <= s.len + tol && !found.some(([p, q]) => p < hi - tol && q > lo + tol);
    const doors: { span: [number, number]; shut: number; back: boolean }[] = [];
    for (const i of near(arcTree, f, [0, s.len], [-leafMax, leafMax])) {
      const q = arcs[i]!;
      const [cu, cv] = into(f, q.c);
      for (const [shut, tip] of [[q.a, q.b], [q.b, q.a]] as const) {
        const [pu, pv] = into(f, shut);
        const [lo, hi] = [Math.min(cu, pu), Math.max(cu, pu)];
        if (Math.abs(cv) <= 2 * tol && Math.abs(pv) <= 2 * tol && hi - lo >= leafMin && hi - lo <= leafMax && free(lo, hi) && Math.abs(into(f, tip)[1]) >= leafMin / 2 && leafLine(q.c, tip)) doors.push({ span: [lo, hi], shut: pu, back: swapped(q.c, shut, tip) });
      }
    }
    // 두 짝은 하나로 본다
    const sure = doors.filter((q) => !q.back || doors.some((p) => !p.back && Math.abs(p.shut - q.shut) <= tol && p.span[0] !== q.span[0]));
    for (const [lo, hi] of spans(sure.map((q) => q.span), tol)) {
      found.push([lo, hi]);
      put('door', spot(f, lo, 0), spot(f, hi, 0), hi - lo, hi - lo);
    }
    // 문턱만 따로 그은 자리: 그 줄의 한 끝에 길이가 똑같은 문짝이 떠 있다
    for (const x of seen(f, [0, s.len], [-tol, tol])) {
      const [lo, hi] = [Math.min(x.u0, x.u1), Math.max(x.u0, x.u1)];
      if (Math.abs(x.v1 - x.v0) > tol / 2 || hi - lo < leafMin || hi - lo > leafMax || !free(lo, hi)) continue;
      const leaf = leaves({ ...f, o: spot(f, lo, 0), w: hi - lo }, 0).find((q) => Math.abs(q.share - 1) <= 0.01);
      // 이미 찾은 자리에 달린 문짝이면 이 줄은 그 곁의 벽이다
      if (!leaf || out.some((q) => apart(q.a, leaf.hinge) <= jamb || apart(q.b, leaf.hinge) <= jamb)) continue;
      found.push([lo, hi]);
      // 그 경첩에 길이가 같은 줄이 또 있으면 어느 것이 문턱인지 모른다
      put(alike(leaf.hinge, leaf.tip, hi - lo) > 1 ? 'unsure' : 'door', spot(f, lo, 0), spot(f, hi, 0), hi - lo, hi - lo);
    }
  }
  // 맞닿은 두 짝은 한 문이다
  for (let i = 0; i < out.length; i++)
    for (let j = i + 1; j < out.length; j++) {
      const [p, q] = [out[i]!, out[j]!];
      if (p.kind !== 'door' || q.kind !== 'door') continue;
      const [near, one, two] = [[p.a, q.a, p.b, q.b], [p.a, q.b, p.b, q.a], [p.b, q.a, p.a, q.b], [p.b, q.b, p.a, q.a]].flatMap(([x, y, l, r]) => (apart(x!, y!) <= tol ? [[x!, l!, r!] as const] : []))[0] ?? [];
      const [d, e] = near ? [unit(minus(near, one!)), unit(minus(two!, near))] : [];
      if (!d || !e || dot(d, e) < 0.9999) continue;
      out[i] = { kind: 'door', a: one!, b: two!, w: p.w + q.w, run: p.run + q.run };
      out.splice(j, 1);
      j = i;
    }
  return out;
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
/** 이름이 벽이나 기둥을 말하는지 */
export const isWallName = (name: string): boolean => name.normalize('NFKC').toUpperCase().split(/[^\p{L}]+/u).some((w) => /WALL|COLUMN|기둥|壁|墙|柱/.test(w) || /^(?:COLS?|벽|벽체|옹벽|내벽|외벽)$/.test(w));
