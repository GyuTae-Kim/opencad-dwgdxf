/**
 * 두른 기호 하나와 같은 모양을 도면에서 모두 찾는다(SYMBOLCOUNT — 808차). 화면을 모른다. AutoCAD의 BSEARCH가 같은 모양을 찾지만 도움말에 무엇을 같다고 보는지가 없어 규칙은 모두 정한 것이다
 *  - 같은 것 = 기호의 모든 선이 도면의 선으로 덮이고, 글이 같고, 기호 안에 다른 것이 없다. 덮은 선이 나뉘었거나 더 길어도 된다: 폴리선 · 선 · 블록이 같고, 배선이 이어 그려져도 같다
 *  - 기호를 지나가거나 밖에서 들어온 선은 배선이나 벽이다(꿰뚫고 두 끝이 모두 기호의 반지름보다 멀리 나가면 끝이 어디에 닿지 않아도). 안에 갇힌 선 · 호 · 글 · 채운 자리와, 밖으로 나가다 아무것에도 닿지 않고 끝난 짧은 선은 기호의 것이라 다른 기호로 본다
 *  - 비슷하지만 다른 것은 세지 않고 까닭과 함께 따로 준다: 글이 다름 · 더 있음 · 끊김 · 크기가 다름 · 뒤집힘 · 도면층이나 색이 다름
 *  - 밖으로 나가는 긴 선이 덮었는데 그 선의 끝이 획의 끝과 맞지 않으면, 획이 그려져 있는지 알 수 없다. 제 선으로 다 덮인 다른 자세가 있으면 그것이고, 없으면 기호의
 *    한가운데를 지나는 획은 지나가는 선이 이룬 모양일 수 있다고 말한다(810차). 기호의 가장자리에 놓인 획은 벽의 선이 겸한 것으로 보고 센다(벽에 붙인 콘센트)
 *  - 선만으로 된 기호는 귀와 끝에서 선이 꺾이거나 끝나야 한다. 넷에 하나까지는 지나가도 되고(벽의 선이 책상의 한 변을 겸함), 반까지는 확실하지 않은 것으로 말하고, 그보다 많으면 벽과 격자가 만난 자리다
 * 일의 양: 첫 조각(가장 큰 동그라미나 긴 선)과 크기가 맞는 것마다 돌린 각 몇 가지를, 점 몇 개에서 먼저 보고 어긋나면 그친다
 */
import type { Vec2 } from '../../core/model';
import { Grid, type Mark, TAU, boxOf, covers, far, full, onArc, turn } from './ink';

export interface FindOpt {
  /** 뒤집은 것도 같은 것으로 */
  flip: boolean;
  /** 크기가 다른 것도 같은 것으로 */
  scale: boolean;
  /** 도면층 · 색과 선종류까지 같아야 한다 */
  layer: boolean;
  look: boolean;
}
export const FIRST_FIND: FindOpt = { flip: true, scale: false, layer: false, look: false };

/** 다른 까닭: 글 · 더 있음 · 끊김 · 지나가는 선이 이룸 · 크기 · 뒤집힘 · 도면층 · 색 */
export const WHYS = ['text', 'more', 'part', 'run', 'size', 'flip', 'layer', 'look'] as const;
export type Why = (typeof WHYS)[number];

/** 기호의 자리로 옮기기: 점 p는 to + s·R(a)·F·(p − from)에 놓인다 */
export interface Pose {
  to: Vec2;
  s: number;
  a: number;
  flip: boolean;
}
export interface Hit extends Pose {
  why: Why[];
  /** 다른 글이면 그 글 */
  said: string;
  /** 덮인 몫(0 ~ 1) */
  share: number;
  /** 겹쳐 그린 같은 것의 수(자신은 빼고) */
  twins: number;
  /** 이룬 조각들의 자리(marks의 차례) */
  marks: number[];
  /** 도면층: 가장 길게 덮은 것 */
  layer: string;
  /** 기호 밖으로 나가는 선만 덮은 몫(0 ~ 1): 같은 자리에 제 선으로 다 덮인 자세가 있으면 그것이 맞다(810차) */
  lean: number;
}

/** 어긋남의 한도: 기호 반지름의 몫 */
const LOOSE = 0.03;
/** 이만큼은 덮여야 비슷한 것이다. 선만으로 된 기호는 흔한 꼴이라 더 */
const [LIKE, LIKE_LINES] = [0.6, 0.78];
/** 크기가 다른 것은 이 배 안에서 */
const [SMALL, BIG] = [0.2, 5];

interface Sample {
  p: Vec2;
  dir: number;
  /** 길이의 몫과, 어느 조각의 것인지 */
  w: number;
  of: number;
}
interface End {
  p: Vec2;
  /** 바깥으로 나가는 쪽 */
  dir: number;
}
export interface Symbol {
  marks: readonly Mark[];
  from: Vec2;
  /** 가운데에서 가장 먼 데까지 */
  r: number;
  hull: Vec2[];
  samples: Sample[];
  ends: End[];
  texts: Extract<Mark, { k: 't' }>[];
  fills: Extract<Mark, { k: 'f' }>[];
  lines: Stroke[];
  arcs: Extract<Mark, { k: 'a' }>[];
  /** 조각(samples의 of)마다 기호를 가로지르는 곧은 획의 두 끝. 호나, 기호가 한쪽에만 있는 가장자리의 획이면 null */
  tips: (Stroke | null)[];
}
interface Stroke {
  a: Vec2;
  b: Vec2;
}

const dirOf = (p: Vec2, q: Vec2): number => Math.atan2(q.y - p.y, q.x - p.x);
/** 나란한지 */
const along = (a: number, b: number, loose = 0.03): boolean => Math.abs(Math.sin(a - b)) <= loose;

/** 그 자세에 놓인 기호의 선 위에 통째로 놓인 조각들만: 기호의 선을 겸한 배선과 벽은 빠진다 */
export function ownMarks(marks: readonly Mark[], sym: Symbol, h: Hit): number[] {
  const { to, s, a, flip } = h;
  const back = placer({ from: { x: 0, y: 0 } }, { to: { x: 0, y: 0 }, s: 1 / s, a: flip ? a : -a, flip });
  const home = (p: Vec2): Vec2 => ((q) => ({ x: q.x + sym.from.x, y: q.y + sym.from.y }))(back.p({ x: p.x - to.x, y: p.y - to.y }));
  const on = (p: Vec2, dir: number): boolean => ((q, d) => sym.marks.some((m) => covers(m, q, d, 1.2 * LOOSE * sym.r)))(home(p), flip ? a - dir : dir - a);
  return h.marks.filter((i) => {
    const m = marks[i]!;
    if (m.k === 't' || m.k === 'f') return true;
    return Array.from({ length: 9 }, (_, k) => k / 8).every((t) => (m.k === 'l' ? on({ x: m.a.x + (m.b.x - m.a.x) * t, y: m.a.y + (m.b.y - m.a.y) * t }, dirOf(m.a, m.b)) : on(onArc(m.c, m.r, m.a0 + m.sw * t), m.a0 + m.sw * t + Math.PI / 2)));
  });
}

/** 돌려도 같은 그림인지(825차): 동그라미나 반듯한 네모처럼 제 안에서 돌려 놓아도 겹치면, 찾은 자세의 각이 그림이 가리키는 쪽을 말하지 않는다 */
export function sameTurned({ marks, samples, r }: Symbol): boolean {
  const all = samples.reduce((n, s) => n + s.w, 0) || 1;
  const c = samples.reduce((m, s) => ({ x: m.x + (s.p.x * s.w) / all, y: m.y + (s.p.y * s.w) / all }), { x: 0, y: 0 });
  return [1, ...[2, 3, 4, 5, 6, 8].map((n) => TAU / n)].some((a) => {
    const [k, i] = [Math.cos(a), Math.sin(a)];
    return samples.every(({ p, dir }) => ((q) => marks.some((m) => covers(m, q, dir + a, 2 * LOOSE * r)))({ x: c.x + (p.x - c.x) * k - (p.y - c.y) * i, y: c.y + (p.x - c.x) * i + (p.y - c.y) * k }));
  });
}

/** 볼록한 둘레. 반시계 */
function hullOf(pts: readonly Vec2[]): Vec2[] {
  // 끝자리만 다른 점은 하나다: 길이가 없는 변은 방향을 모른다
  const size = pts.reduce((m, p) => Math.max(m, far(p, pts[0]!)), 0);
  const l = [...pts].sort((a, b) => a.x - b.x || a.y - b.y).filter((p, i, all) => !all.slice(Math.max(0, i - 4), i).some((q) => far(p, q) <= 1e-7 * size));
  if (l.length < 3) return l;
  const half = (list: readonly Vec2[]): Vec2[] => {
    const out: Vec2[] = [];
    for (const p of list) {
      while (out.length > 1 && ((a, b) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x))(out.at(-2)!, out.at(-1)!) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(l), ...half(l.reverse())];
}
/** 볼록한 둘레 안으로 들어간 깊이. 밖이면 음수 */
function depth(hull: readonly Vec2[], p: Vec2): number {
  if (hull.length < 3) return hull.length === 2 ? -Math.abs((hull[1]!.x - hull[0]!.x) * (p.y - hull[0]!.y) - (hull[1]!.y - hull[0]!.y) * (p.x - hull[0]!.x)) / far(hull[0]!, hull[1]!) : -Infinity;
  let least = Infinity;
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length]!;
    least = Math.min(least, ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / far(a, b));
  });
  return least;
}

/** 끝이 맞닿아 곧게 이어지는 선들을 하나로 */
export function strokesOf(lines: readonly Stroke[], tol: number): Stroke[] {
  const cells = new Map<number, { i: number; end: 0 | 1; p: Vec2 }[]>();
  const w = Math.max(4 * tol, 1e-9);
  // 다른 칸과 겹쳐도 거리를 다시 보므로 답은 같다
  const at = (p: Vec2, dx = 0, dy = 0): number => (Math.imul(Math.floor(p.x / w) + dx, 73856093) ^ Math.imul(Math.floor(p.y / w) + dy, 19349663)) | 0;
  lines.forEach((l, i) => [l.a, l.b].forEach((p, end) => ((k) => ((c) => (c ? void c.push({ i, end: end as 0 | 1, p }) : void cells.set(k, [{ i, end: end as 0 | 1, p }])))(cells.get(k)))(at(p))));
  /** 그 끝에서 곧게 이어지는 다음 선 */
  const next = (i: number, end: 0 | 1): { i: number; end: 0 | 1 } | null => {
    const l = lines[i]!;
    const [p, q] = end ? [l.b, l.a] : [l.a, l.b];
    for (let dx = -1; dx < 2; dx++)
      for (let dy = -1; dy < 2; dy++)
        for (const c of cells.get(at(p, dx, dy)) ?? []) {
          if (c.i === i || far(c.p, p) > tol) continue;
          const o = c.end ? lines[c.i]!.a : lines[c.i]!.b;
          if (Math.cos(dirOf(q, p) - dirOf(c.p, o)) > 0.9995) return { i: c.i, end: c.end ? 0 : 1 };
        }
    return null;
  };
  const used = new Uint8Array(lines.length);
  const out: Stroke[] = [];
  lines.forEach((_, i) => {
    if (used[i]) return;
    used[i] = 1;
    const reach = (end: 0 | 1): Vec2 => {
      let [k, e] = [i, end];
      for (let n = next(k, e); n && !used[n.i]; n = next(k, e)) {
        used[n.i] = 1;
        [k, e] = [n.i, n.end];
      }
      return e ? lines[k]!.b : lines[k]!.a;
    };
    out.push({ a: reach(0), b: reach(1) });
  });
  return out;
}

/** 그 선의 양쪽에 점이 있는지 */
const crosses = ({ a, b }: Stroke, pts: readonly Vec2[], tol: number): boolean => {
  const l = far(a, b);
  const side = (p: Vec2): number => ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l;
  return pts.some((p) => side(p) > tol) && pts.some((p) => side(p) < -tol);
};
/** 기호 하나를 찾을 꼴로. 선도 호도 채운 자리도 없으면 null: 글만 찾는 것은 FIND의 일이다 */
export function symbolOf(marks: readonly Mark[]): Symbol | null {
  if (!marks.some((m) => m.k !== 't')) return null;
  const pts = marks.flatMap((m): Vec2[] => {
    if (m.k === 'l') return [m.a, m.b];
    if (m.k === 'f') return [...m.ring];
    if (m.k === 't') return [m.c];
    return Array.from({ length: 33 }, (_, i) => onArc(m.c, m.r, m.a0 + (m.sw * i) / 32));
  });
  const box = pts.reduce((b, p) => ({ x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const from = { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
  const r = pts.reduce((m, p) => Math.max(m, far(p, from)), 0);
  if (!(r > 0)) return null;
  const tol = LOOSE * r;
  const lines = strokesOf(marks.flatMap((m) => (m.k === 'l' && !m.soft ? [{ a: m.a, b: m.b }] : [])), tol / 3).filter((l) => far(l.a, l.b) > tol);
  const arcs = marks.filter((m): m is Extract<Mark, { k: 'a' }> => m.k === 'a');
  // 겹쳐 그린 것은 한 번만
  const drawn: Mark[] = [];
  const samples: Sample[] = [];
  const add = (m: Mark, len: number, at: (t: number) => { p: Vec2; dir: number }): void => {
    const n = Math.max(3, Math.min(24, Math.ceil(len / (0.15 * r))));
    const own = Array.from({ length: n }, (_, i) => ({ ...at((i + 0.5) / n), w: len / n, of: drawn.length }));
    if (!(len > 1e-9 * r) || own.every((s) => drawn.some((d) => covers(d, s.p, s.dir, tol / 3)))) return;
    drawn.push(m);
    for (const s of own) samples.push(s);
  };
  const long = (m: Mark): number => (m.k === 'l' ? far(m.a, m.b) : m.k === 'a' ? m.r * m.sw : 0);
  for (const m of [...marks].sort((a, b) => long(b) - long(a)))
    if (m.k === 'l') add(m, long(m), (t) => ({ p: { x: m.a.x + (m.b.x - m.a.x) * t, y: m.a.y + (m.b.y - m.a.y) * t }, dir: dirOf(m.a, m.b) }));
    else if (m.k === 'a') add(m, long(m), (t) => ({ p: onArc(m.c, m.r, m.a0 + m.sw * t), dir: m.a0 + m.sw * t + Math.PI / 2 }));
  const ends: End[] = [
    ...lines.flatMap((l) => [{ p: l.a, dir: dirOf(l.b, l.a) }, { p: l.b, dir: dirOf(l.a, l.b) }]),
    ...arcs.flatMap((m) => (full(m) ? [] : [{ p: onArc(m.c, m.r, m.a0), dir: m.a0 - Math.PI / 2 }, { p: onArc(m.c, m.r, m.a0 + m.sw), dir: m.a0 + m.sw + Math.PI / 2 }])),
  ].filter((e) => !drawn.some((d) => covers(d, { x: e.p.x + 3 * tol * Math.cos(e.dir), y: e.p.y + 3 * tol * Math.sin(e.dir) }, e.dir, 1.2 * tol)));
  return { marks, from, r, hull: hullOf(pts), samples, ends, lines, arcs, tips: drawn.map((m) => (m.k === 'l' && crosses(m, pts, 2 * tol) ? { a: m.a, b: m.b } : null)), texts: marks.filter((m): m is Extract<Mark, { k: 't' }> => m.k === 't' && !!m.text), fills: marks.filter((m): m is Extract<Mark, { k: 'f' }> => m.k === 'f') };
}

/** 옮긴 점과 방향 */
export const placer = (sym: Pick<Symbol, 'from'>, { to, s, a, flip }: Pose): { p: (q: Vec2) => Vec2; dir: (d: number) => number } => {
  const [c, n] = [s * Math.cos(a), s * Math.sin(a)];
  return {
    p: (q) => ((x, y) => ({ x: to.x + c * x - n * y, y: to.y + n * x + c * y }))(q.x - sym.from.x, flip ? sym.from.y - q.y : q.y - sym.from.y),
    dir: (d) => (flip ? -d : d) + a,
  };
};

export interface Finder {
  marks: readonly Mark[];
  grid: Grid;
  /** 곧게 이은 선들의 자리. 첫 조각을 찾는 데만 쓴다 */
  strokes: readonly Stroke[];
}
/** 도면을 한 번 읽어 둔다. r = 찾을 기호의 반지름 */
export function finderOf(marks: readonly Mark[], r: number): Finder {
  const own = marks.flatMap((m) => (m.k === 'l' && !m.soft ? [{ a: m.a, b: m.b }] : []));
  const long = strokesOf(own, (LOOSE * r) / 3);
  // 이어 그린 배선이 붙은 선은 이은 것과 하나씩인 것을 다 본다
  return { marks, grid: new Grid(marks, r), strokes: long.length < own.length ? [...long, ...own] : own };
}
/** 큰 도면이면 나눠 읽는다. rest = 쉬는 자리 */
export async function finderIn(marks: readonly Mark[], r: number, rest: () => Promise<unknown>): Promise<Finder> {
  const grid = new Grid(marks, r, true);
  for (let i = 0; i < marks.length; i += 4096) {
    grid.fill(i, i + 4096);
    await rest();
  }
  const own = marks.flatMap((m) => (m.k === 'l' && !m.soft ? [{ a: m.a, b: m.b }] : []));
  const long = strokesOf(own, (LOOSE * r) / 3);
  await rest();
  return { marks, grid, strokes: long.length < own.length ? long.concat(own) : own };
}

export interface Found {
  hits: Hit[];
  near: Hit[];
}
/** 도면에서 기호를 찾는다. rest = 오래 걸리면 쉬는 자리(멈추려면 던진다), step = 진행(0 ~ 1) */
export async function findSymbols(f: Finder, sym: Symbol, opt: FindOpt, rest: () => Promise<unknown> = async () => {}, step: (done: number) => void = () => {}): Promise<Found> {
  const { r } = sym;
  const near: Hit[] = [];
  const hits: Hit[] = [];
  const places = new Map<string, Hit[]>();
  const cell = (s: number): number => Math.max(s, SMALL) * r;
  /** 그 자리에 이미 찾은 것. 크기가 다를 수 있어 칸은 하나의 크기로 */
  const around = (p: Vec2, d: number): Hit[] => {
    const w = cell(1);
    const out: Hit[] = [];
    for (let x = Math.floor((p.x - d) / w); x <= Math.floor((p.x + d) / w); x++) for (let y = Math.floor((p.y - d) / w); y <= Math.floor((p.y + d) / w); y++) for (const h of places.get(`${x},${y}`) ?? []) if (far(h.to, p) <= d) out.push(h);
    return out;
  };
  const keep = (h: Hit): void => {
    const w = cell(1);
    const k = `${Math.floor(h.to.x / w)},${Math.floor(h.to.y / w)}`;
    places.set(k, [...(places.get(k) ?? []), h]);
  };
  const judge = new Judge(f, sym, opt);
  let n = 0;
  const all = f.marks.length + f.strokes.length;
  /** 한자리의 여러 자세 가운데 가장 잘 맞는 것 */
  const take = (poses: Iterable<Pose>, quick?: (p: Pose) => boolean): void => {
    let best: Hit | null = null;
    for (const p of poses) {
      const had = around(p.to, 0.3 * r * p.s);
      if (had.some((h) => !h.why.length && !h.lean) || (quick && !quick(p))) continue;
      const h = judge.look(p);
      if (h && (!best || score(h) > score(best))) best = h;
      if (best && !best.why.length && !best.lean) break;
    }
    if (!best) return;
    // 비슷한 것끼리는 더 잘 맞는 것 하나만
    const had = around(best.to, 0.5 * r * best.s);
    if (had.some((h) => score(h) >= score(best!))) return;
    for (const h of had) h.share = -1;
    keep(best);
  };
  const lead = leadOf(sym);
  if (lead.k === 'l') {
    for (const [i, own] of lead.lines.entries()) {
      const quick = judge.quick(own);
      const [l, d] = [far(own.a, own.b), dirOf(own.a, own.b)];
      for (const s of f.strokes) {
        if (!(++n & 63)) (step(Math.min(1, n / (all * lead.lines.length))), await rest());
        const k = far(s.a, s.b) / l;
        const same = Math.abs(k - 1) * l <= 2 * LOOSE * r;
        // 크기가 같은 것만 찾을 때도, 크기가 다른 것은 비슷한 것으로 말한다. 그때는 가장 긴 선으로만 본다
        if (!same && (!(k >= SMALL && k <= BIG) || (i && !opt.scale))) continue;
        const e = dirOf(s.a, s.b);
        take(poses(sym, own.a, same ? 1 : k, [s.a, s.b].flatMap((p, t) => [{ p, a: e + t * Math.PI - d, flip: false }, { p, a: e + t * Math.PI + d, flip: true }])), quick);
      }
    }
  } else
    for (const m of f.marks) {
      if (!(++n & 63)) (step(Math.min(1, n / all)), await rest());
      if (m.k !== lead.k) continue;
      const k = m.k === 'a' ? m.r / (lead.m as typeof m).r : Math.sqrt((m as Extract<Mark, { k: 'f' }>).area / (lead.m as Extract<Mark, { k: 'f' }>).area);
      const same = Math.abs(k - 1) * (lead.k === 'a' ? (lead.m as { r: number }).r : r) <= LOOSE * r;
      if (!same && !(k >= SMALL && k <= BIG)) continue;
      const s = same ? 1 : k;
      const c = m.k === 'a' || m.k === 'f' ? m.c : null;
      if (c) take(poses(sym, lead.m!.c, s, judge.turns(lead.m!, m, s).map((t) => ({ p: c, ...t }))));
    }
  for (const list of places.values()) for (const h of list) if (h.share >= 0) (h.why.length ? near : hits).push(h);
  // 같은 선들을 뒤집어 비스듬히 맞춘 것은 이미 찾은 그 기호다
  const own = new Set(hits.flatMap((h) => h.marks));
  const alone = near.sort((a, b) => score(b) - score(a)).filter((h) => {
    // 배선이 기호의 선을 겸한 몫은 빼고 본다
    if ([h.marks, ownMarks(f.marks, sym, h)].some((l) => 2 * l.filter((i) => own.has(i)).length > l.length)) return false;
    for (const i of h.marks) own.add(i);
    return true;
  });
  const order = (a: Hit, b: Hit): number => b.to.y - a.to.y || a.to.x - b.to.x;
  step(1);
  return { hits: hits.sort(order), near: alone.sort(order) };
}
/** 모양이 다른 까닭이 없는 것이 먼저다. 그 가운데서는 밖으로 나가는 선에 덜 기댄 것, 같으면 뒤집지 않은 것 */
const score = (h: Hit): number => (h.why.some((w) => w === 'text' || w === 'more' || w === 'part' || w === 'run') ? 0 : 10) + h.share - h.lean - (h.lean ? 0.2 : 0) - 0.05 * h.why.length - (h.flip ? 0.01 : 0) - (h.why.includes('part') || h.why.includes('run') ? 0.5 : 0);

/** 기호의 점 at이 p에 놓이는 자세들 */
function* poses(sym: Symbol, at: Vec2, s: number, list: readonly { p: Vec2; a: number; flip: boolean }[]): Generator<Pose> {
  for (const { p, a, flip } of list) {
    const q = placer(sym, { to: { x: 0, y: 0 }, s, a, flip }).p(at);
    yield { to: { x: p.x - q.x, y: p.y - q.y }, s, a, flip };
  }
}

/** 찾기를 시작할 조각: 가장 큰 동그라미나 호, 없으면 긴 선 셋, 그것도 없으면 가장 넓은 채운 자리 */
function leadOf(sym: Symbol): { k: 'a' | 'f'; m: Extract<Mark, { k: 'a' | 'f' }>; lines: Stroke[] } | { k: 'l'; m: null; lines: Stroke[] } {
  const arc = sym.arcs.filter((a) => a.r > 0.08 * sym.r).sort((a, b) => b.r * Math.min(b.sw, Math.PI) - a.r * Math.min(a.sw, Math.PI))[0];
  if (arc) return { k: 'a', m: arc, lines: [] };
  // 셋을 서로 다른 것으로: 하나에 배선이 이어 붙어도 다른 것으로 찾는다
  const long = [...sym.lines].sort((a, b) => far(b.a, b.b) - far(a.a, a.b));
  const lines = long.filter((l, i) => !long.slice(0, i).some((o) => Math.abs(far(o.a, o.b) - far(l.a, l.b)) < 2 * LOOSE * sym.r && along(dirOf(o.a, o.b), dirOf(l.a, l.b)))).slice(0, 3);
  if (lines.length) return { k: 'l', m: null, lines };
  const fill = [...sym.fills].sort((a, b) => b.area - a.area)[0];
  return fill ? { k: 'f', m: fill, lines: [] } : { k: 'l', m: null, lines: [] };
}

class Judge {
  constructor(
    private readonly f: Finder,
    private readonly sym: Symbol,
    private readonly opt: FindOpt,
  ) {
    // 어긋나는 것을 일찍 알도록, 가운데에서 먼 점부터 섞어 본다
    this.order = sym.samples.map((s, i) => ({ i, d: far(s.p, sym.from) })).sort((a, b) => ((a.i * 7919) % 13) - ((b.i * 7919) % 13) || b.d - a.d).map((x) => x.i);
    this.all = sym.samples.reduce((n, s) => n + s.w, 0);
    this.like = sym.arcs.length || sym.fills.length ? LIKE : LIKE_LINES;
  }
  private readonly order: number[];
  private readonly all: number;
  private readonly like: number;

  /** 첫 선 말고 가장 긴 두 선의 가운데 가운데 하나는 덮여야 볼 것이 있다. 선은 흔해, 다 재기 전에 거른다 */
  quick(own: Stroke): (pose: Pose) => boolean {
    const { sym, f } = this;
    const rest = sym.lines.filter((l) => l !== own).sort((a, b) => far(b.a, b.b) - far(a.a, a.b)).slice(0, 2).map((l) => ({ p: { x: 0.45 * l.a.x + 0.55 * l.b.x, y: 0.45 * l.a.y + 0.55 * l.b.y }, dir: dirOf(l.a, l.b) }));
    if (!rest.length) return () => true;
    return (pose) => {
      const at = placer(sym, pose);
      const tol = LOOSE * sym.r * pose.s + 1e-12 * Math.max(Math.abs(pose.to.x), Math.abs(pose.to.y));
      return rest.some((x) => {
        const [p, dir] = [at.p(x.p), at.dir(x.dir)];
        let on = false;
        f.grid.near(p, tol, (m) => (on = covers(m, p, dir, tol)));
        return on;
      });
    };
  }

  /** 동그라미의 가운데가 정해졌을 때 돌린 각들. 가운데에서 가장 긴 선이나, 비켜 있는 것의 방향으로 */
  turns(own: Extract<Mark, { k: 'a' | 'f' }>, at: Mark, s: number): { a: number; flip: boolean }[] {
    const { sym, f } = this;
    const { r } = sym;
    const tol = 2 * LOOSE * r * s;
    const o = (at as Extract<Mark, { k: 'a' }>).c;
    const out: { a: number; flip: boolean }[] = [];
    const add = (a: number, flip: boolean): void => {
      if (!out.some((x) => x.flip === flip && Math.abs(Math.sin((x.a - a) / 2)) < 0.004)) out.push({ a, flip });
    };
    const guide = [...sym.lines].sort((a, b) => far(b.a, b.b) - far(a.a, a.b))[0];
    if (guide) {
      const d = dirOf(guide.a, guide.b);
      // 가운데에서 선까지의 거리(부호 있음)
      const off = (guide.a.x - own.c.x) * Math.sin(d) - (guide.a.y - own.c.y) * Math.cos(d);
      const mid = { x: (guide.a.x + guide.b.x) / 2, y: (guide.a.y + guide.b.y) / 2 };
      f.grid.near(o, (far(mid, own.c) + 0.3 * r) * s, (m) => {
        if (m.k !== 'l') return;
        const e = dirOf(m.a, m.b);
        const has = (m.a.x - o.x) * Math.sin(e) - (m.a.y - o.y) * Math.cos(e);
        if (Math.abs(Math.abs(has) - Math.abs(off) * s) > tol) return;
        for (const t of [0, Math.PI]) (add(e + t - d, false), add(e + t + d, true));
      });
      return out;
    }
    // 선이 없으면 비켜 있는 호 · 채운 자리 · 글의 가운데로, 그것도 없으면 호의 끝으로
    const side = [...sym.arcs, ...sym.fills, ...sym.texts].filter((m) => far(m.c, own.c) > 0.1 * r).sort((a, b) => far(b.c, own.c) - far(a.c, own.c))[0];
    if (side) {
      const [d, b] = [far(side.c, own.c) * s, dirOf(own.c, side.c)];
      f.grid.near(o, d + tol, (m) => {
        if (m.k !== side.k || (m.k === 't' && side.k === 't' && m.text !== side.text) || Math.abs(far(m.c, o) - d) > (side.k === 't' ? Math.max(tol, 0.4 * side.h * s) : tol)) return;
        add(dirOf(o, m.c) - b, false);
        add(dirOf(o, m.c) + b, true);
      });
    }
    const open = sym.arcs.find((m) => !full(m));
    if (open && !side)
      f.grid.near(o, open.r * s, (m) => {
        if (m.k !== 'a' || full(m) || Math.abs(m.r - open.r * s) > tol || far(m.c, o) > tol + far(open.c, own.c) * s) return;
        for (const e of [m.a0, m.a0 + m.sw]) for (const u of [open.a0, open.a0 + open.sw]) (add(e - u, false), add(e + u, true));
      });
    if (!out.length) add(0, false);
    return out;
  }

  /** 그 자세로 놓고 본다. 닮지도 않았으면 null */
  look(pose: Pose): Hit | null {
    const { sym, f, opt } = this;
    const { r } = sym;
    const { s } = pose;
    const at = placer(sym, pose);
    const tol = LOOSE * r * s + 1e-12 * Math.max(Math.abs(pose.to.x), Math.abs(pose.to.y));
    let [miss, lean] = [0, 0];
    const got = new Map<number, { w: number; /** 기호를 지나가는 선만 덮은 몫 */ by: number; lies: Map<number, number> }>();
    /** 밖으로 나가는 선이고, 획의 끝에서 끝나거나 시작하지 않는다 */
    const leaves = (m: Mark): boolean => m.k === 'l' && !m.soft && Math.max(far(m.a, pose.to), far(m.b, pose.to)) > r * s + 2.5 * tol;
    const past = (m: Mark, t: Stroke | null): boolean => !!t && m.k === 'l' && leaves(m) && ![m.a, m.b].some((e) => far(e, at.p(t.a)) <= 3 * tol || far(e, at.p(t.b)) <= 3 * tol);
    const layers = new Map<string, number>();
    const looks = { layer: 0, look: 0 };
    for (const i of this.order) {
      const x = sym.samples[i]!;
      const [p, dir] = [at.p(x.p), at.dir(x.dir)];
      let hit = false;
      let g = got.get(x.of);
      if (!g) got.set(x.of, (g = { w: 0, by: 0, lies: new Map() }));
      const { lies } = g;
      const own = this.kinds(x.of);
      let [sameLayer, sameLook, drawn, held] = [false, false, false, false];
      f.grid.near(p, tol, (m, k) => {
        if (!covers(m, p, dir, tol)) return;
        hit = true;
        held ||= !leaves(m);
        drawn ||= held || !past(m, sym.tips[x.of]!);
        lies.set(k, (lies.get(k) ?? 0) + 1);
        layers.set(m.layer, (layers.get(m.layer) ?? 0) + x.w);
        if (m.layer === own.layer) sameLayer = true;
        if (m.look === own.look) sameLook = true;
      });
      if (hit) {
        g.w += x.w;
        if (!drawn) g.by += x.w;
        if (!held) lean += x.w;
        if (!sameLayer) looks.layer += x.w;
        if (!sameLook) looks.look += x.w;
      } else if ((miss += x.w) > (1 - this.like) * this.all) return null;
    }
    const why = new Set<Why>();
    const share = this.all ? 1 - miss / this.all : 1;
    // 조각마다 거의 다 덮여야 한다: 짧은 획 하나가 없는 것은 다른 기호다
    const pieces = this.sizes();
    if (share < 0.95 || [...got].some(([of, g]) => g.w < 0.81 * pieces[of]!)) why.add('part');

    // --- 글과 채운 자리 ------------------------------------------------------------
    const used = new Set<number>();
    let said = '';
    const pairs: [Extract<Mark, { k: 't' }>, Extract<Mark, { k: 't' }>][] = [];
    for (const t of sym.texts) {
      const p = at.p(t.c);
      let [near, d0]: [number, number] = [-1, Infinity];
      const reach = Math.max(4 * tol, 0.45 * t.h * s);
      f.grid.near(p, reach, (m, k) => {
        if (m.k !== 't' || used.has(k)) return;
        const d = far(m.c, p) + (m.text === t.text ? 0 : reach);
        if (far(m.c, p) <= reach && d < d0) [near, d0] = [k, d];
      });
      const m = f.marks[near] as Extract<Mark, { k: 't' }> | undefined;
      if (near >= 0) used.add(near);
      if (!m || m.text !== t.text) (why.add('text'), (said ||= m?.text ?? ''));
      if (m) pairs.push([t, m]);
    }
    // 읽는 쪽에서 위아래가 뒤바뀐 것(1 / SD와 SD / 1)은 돌리거나 뒤집은 같은 기호가 아니라 글이 다른 기호다(810차)
    const swapped = pairs.some(([a, x], i) => pairs.slice(0, i).some(([b, y]) => ((p, q) => p !== 0 && q !== 0 && p !== q)(above(a, b), above(x, y))));
    if (swapped && !why.has('text')) (why.add('text'), (said ||= pairs[0]![1].text));
    for (const t of sym.fills) {
      const p = at.p(t.c);
      let ok = -1;
      f.grid.near(p, tol, (m, k) => {
        if (m.k !== 'f' || used.has(k) || far(m.c, p) > 2 * tol || Math.abs(Math.sqrt(m.area / (t.area * s * s)) - 1) > 0.08 || m.pat !== t.pat) return;
        ok = k;
        return true;
      });
      if (ok >= 0) used.add(ok);
      else why.add('part');
    }
    if (why.has('part') && !sym.samples.length) return null;

    // --- 기호 안의 다른 것 -----------------------------------------------------------
    const hull = sym.hull.map(at.p);
    if (pose.flip) hull.reverse();
    const extra = this.extras(pose, hull, at, tol, used);
    if (extra.said) (why.add('text'), (said ||= extra.said));
    if (extra.more) why.add('more');

    // --- 이어진 끝 -----------------------------------------------------------------
    let runs = 0;
    const lines = !sym.arcs.length && !sym.fills.length;
    for (const e of sym.ends) {
      const [p, dir] = [at.p(e.p), at.dir(e.dir)];
      const q = { x: p.x + 3 * tol * Math.cos(dir), y: p.y + 3 * tol * Math.sin(dir) };
      let [on, ends] = [false, false];
      f.grid.near(q, 1.2 * tol, (m) => (on ||= covers(m, q, dir, 1.2 * tol)));
      // 벽에 붙여 그린 것은 제 선이 따로 있어 거기서 끝난다
      if (on) f.grid.near(p, 1.5 * tol, (m) => (ends ||= m.k === 'l' && [[m.a, m.b], [m.b, m.a]].some(([u, v]) => far(v!, p) <= 1.5 * tol && Math.cos(dirOf(u!, v!) - dir) > 0.99)));
      if (on && !ends) runs++;
    }
    if (lines && 2 * runs > sym.ends.length) return null;
    if (lines ? 4 * runs > sym.ends.length : [...got].some(([of, g]) => g.by > 0.5 * pieces[of]!)) why.add('run');

    // 두 가지가 함께 다르면 동그라미의 크기만 같은 다른 기호다
    const apart = (['text', 'more', 'part', 'run'] as const).filter((w) => why.has(w)).length;
    if (apart > 1 || (apart && s !== 1 && !opt.scale)) return null;

    // --- 고르기 -------------------------------------------------------------------
    if (s !== 1 && !opt.scale) why.add('size');
    if (pose.flip && !opt.flip && !this.plain(pose)) why.add('flip');
    if (opt.layer && looks.layer > 0.05 * this.all) why.add('layer');
    if (opt.look && looks.look > 0.05 * this.all) why.add('look');

    const marks = [...new Set([...used, ...[...got.values()].flatMap((g) => [...g.lies].filter(([, n]) => n > 1 || g.lies.size === 1).map(([k]) => k))])];
    // 겹쳐 그린 것: 조각마다 저마다의 점을 덮은 것이 몇 겹인지
    let deep = Infinity;
    for (const g of got.values()) deep = Math.min(deep, Math.floor([...g.lies.values()].reduce((a, b) => a + b, 0) / Math.max(1, this.counts()[[...got.entries()].find(([, v]) => v === g)![0]]!)));
    const layer = [...layers].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    return { ...pose, a: turn(pose.a), why: WHYS.filter((w) => why.has(w)), said, share, twins: Number.isFinite(deep) ? Math.max(0, deep - 1) : 0, marks, layer, lean: (this.all ? lean / this.all : 0) + (swapped ? 0.05 : 0) };
  }

  private kindsOf: { layer: string; look: string }[] | null = null;
  private kinds(of: number): { layer: string; look: string } {
    // samples의 of는 겹친 것을 뺀 뒤의 차례다: 그 조각을 덮은 기호의 조각에서 읽는다
    this.kindsOf ??= this.sizes().map((_, i) => ((x) => this.sym.marks.find((m) => covers(m, x.p, x.dir, 1e-6 * this.sym.r)) ?? this.sym.marks[0]!)(this.sym.samples.find((q) => q.of === i)!));
    return this.kindsOf[of]!;
  }
  private made: { w: number[]; n: number[] } | null = null;
  private sizes = (): number[] => this.tally().w;
  private counts = (): number[] => this.tally().n;
  private tally(): { w: number[]; n: number[] } {
    if (this.made) return this.made;
    const out = { w: [] as number[], n: [] as number[] };
    for (const x of this.sym.samples) [out.w[x.of], out.n[x.of]] = [(out.w[x.of] ?? 0) + x.w, (out.n[x.of] ?? 0) + 1];
    return (this.made = out);
  }

  /** 뒤집어도 돌린 것과 같은 기호인지: 뒤집었다고 말하지 않는다 */
  private twinned: boolean | null = null;
  private plain(_: Pose): boolean {
    if (this.twinned !== null) return this.twinned;
    const { sym } = this;
    const f: Finder = { marks: sym.marks, grid: new Grid(sym.marks, sym.r), strokes: [] };
    const own = new Judge(f, sym, { flip: true, scale: false, layer: false, look: false });
    this.twinned = true;
    this.twinned = Array.from({ length: 72 }, (_x, i) => (i * TAU) / 72).some((a) => ((h) => !!h && !h.why.length)(own.look({ to: sym.from, s: 1, a, flip: true })));
    return this.twinned;
  }

  /** 기호의 둘레 안에 있는데 기호의 것이 아닌 것 */
  private extras(pose: Pose, hull: readonly Vec2[], at: ReturnType<typeof placer>, tol: number, used: ReadonlySet<number>): { more: boolean; said: string } {
    const { sym, f } = this;
    const R = sym.r * pose.s;
    const back = placer({ from: { x: 0, y: 0 } }, { to: { x: 0, y: 0 }, s: 1 / pose.s, a: pose.flip ? pose.a : -pose.a, flip: pose.flip });
    /** 도면의 점을 기호의 좌표로 */
    const home = (p: Vec2): Vec2 => ((q) => ({ x: q.x + sym.from.x, y: q.y + sym.from.y }))(back.p({ x: p.x - pose.to.x, y: p.y - pose.to.y }));
    const homeDir = (d: number): number => (pose.flip ? pose.a - d : d - pose.a);
    const mine = (p: Vec2, dir: number): boolean => ((q, d) => sym.marks.some((m) => covers(m, q, d, 1.6 * LOOSE * sym.r)))(home(p), homeDir(dir));
    let said = '';
    let more = false;
    /** 안쪽에 남은 길이가 있는 선과 호 */
    const odd: { m: Mark; ends: Vec2[] }[] = [];
    const inside = 2.5 * tol;
    /** 기호의 선에 끝이 닿아 밖으로 삐져나온 것: 눈금 하나가 더 있는 스위치 */
    const stuck = (m: Mark, ends: readonly Vec2[]): boolean => {
      const b = boxOf(m);
      return Math.max(b.x1 - b.x0, b.y1 - b.y0) <= 1.6 * R && ends.some((p) => ((q) => sym.marks.some((o) => reach(o, q) <= LOOSE * sym.r))(home(p)));
    };
    f.grid.near(pose.to, R, (m, k) => {
      if (used.has(k)) return;
      if (m.k === 't') {
        // 겹쳐 그린 같은 글은 다른 글이 아니다
        if (!said && m.text && depth(hull, m.c) > 0 && !sym.texts.some((t) => t.text === m.text && far(at.p(t.c), m.c) <= Math.max(4 * tol, 0.45 * t.h * pose.s))) said = m.text;
        return;
      }
      if (m.k === 'f') {
        if (depth(hull, m.c) > 0 && m.area < 1.3 * polyArea(hull) && far(m.c, pose.to) < R && !sym.fills.some((t) => far(at.p(t.c), m.c) <= 2 * tol)) more = true;
        return;
      }
      // 둘레 안에 든 토막만 본다
      let left = 0;
      if (m.k === 'l') {
        const l = far(m.a, m.b);
        const [ux, uy] = [(m.b.x - m.a.x) / (l || 1), (m.b.y - m.a.y) / (l || 1)];
        const t0 = Math.max(0, (pose.to.x - m.a.x) * ux + (pose.to.y - m.a.y) * uy - R);
        const t1 = Math.min(l, (pose.to.x - m.a.x) * ux + (pose.to.y - m.a.y) * uy + R);
        const n = Math.max(3, Math.ceil((t1 - t0) / (0.08 * R)));
        if (t1 <= t0) return;
        let out = 0;
        for (let i = 0; i < n; i++) {
          const t = t0 + ((t1 - t0) * (i + 0.5)) / n;
          const p = { x: m.a.x + ux * t, y: m.a.y + uy * t };
          if (mine(p, dirOf(m.a, m.b))) continue;
          if (depth(hull, p) > inside) left += (t1 - t0) / n;
          else out += (t1 - t0) / n;
        }
        if (left > 0.06 * R || (left + out > 0.12 * R && stuck(m, [m.a, m.b]))) odd.push({ m, ends: [m.a, m.b] });
        return;
      }
      const n = Math.max(8, Math.min(200, Math.ceil((m.r * m.sw) / (0.08 * R))));
      const ends = full(m) ? [] : [onArc(m.c, m.r, m.a0), onArc(m.c, m.r, m.a0 + m.sw)];
      let out = 0;
      for (let i = 0; i < n; i++) {
        const a = m.a0 + (m.sw * (i + 0.5)) / n;
        const p = onArc(m.c, m.r, a);
        if (mine(p, a + Math.PI / 2)) continue;
        if (depth(hull, p) > inside) left += (m.r * m.sw) / n;
        else out += (m.r * m.sw) / n;
      }
      if (left > 0.06 * R || (left + out > 0.12 * R && stuck(m, ends))) odd.push({ m, ends });
    });
    if (more || !odd.length) return { more, said };
    // 이어진 것끼리 묶어, 밖의 무엇에 닿는 묶음은 지나가는 것이다
    const group = odd.map((_, i) => i);
    const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i]!)));
    odd.forEach((x, i) => odd.slice(0, i).forEach((y, j) => x.ends.some((p) => y.ends.some((q) => far(p, q) <= tol)) && (group[root(i)] = root(j))));
    const passes = new Set<number>();
    odd.forEach((x, i) => {
      if (full(x.m as { sw: number }) && x.m.k === 'a') {
        // 기호보다 큰 동그라미가 지나가거나, 가운데가 밖에 있고 기호의 반지름보다 멀리 나간 동그라미는 이웃한 기호의 것이다(832차: 가지가 겹친 나무)
        if (x.m.r > 1.2 * R || ((out) => out > 0 && out + x.m.r > R)(-depth(hull, x.m.c))) passes.add(root(i));
        return;
      }
      // 기호를 꿰뚫고 두 끝이 모두 기호의 반지름보다 멀리 나간 선은 허공에서 끝나도 배선이다(830차): 크게 그린 기호에서는 긴 배선도 반지름의 두 배 안에서 끝난다
      if (x.ends.every((p) => -depth(hull, p) > R)) passes.add(root(i));
      for (const p of x.ends) {
        const out = -depth(hull, p);
        if (out <= inside) continue;
        if (out > 2.5 * R || this.joined(p, x.m, tol)) passes.add(root(i));
      }
    });
    return { more: odd.some((_, i) => !passes.has(root(i))), said };
  }
  /** 그 끝이 다른 것에 닿았는지 */
  private joined(p: Vec2, own: Mark, tol: number): boolean {
    let on = false;
    this.f.grid.near(p, tol, (m) => {
      if (m === own || m.k === 't' || m.k === 'f') return;
      const b = boxOf(m);
      if (p.x < b.x0 - tol || p.x > b.x1 + tol || p.y < b.y0 - tol || p.y > b.y1 + tol) return;
      on = m.k === 'l' ? gap(m.a, m.b, p) <= tol : Math.abs(far(m.c, p) - m.r) <= tol && (full(m) || turn(dirOf(m.c, p) - m.a0 + tol / m.r) <= m.sw + (2 * tol) / m.r);
      return on;
    });
    return on;
  }
}
/** 읽는 방향에서 b가 a의 위면 1, 아래면 -1. 옆이거나 방향을 모르면 0 */
const above = (a: Extract<Mark, { k: 't' }>, b: Extract<Mark, { k: 't' }>): number => {
  if (a.dir === undefined) return 0;
  const [dx, dy] = [b.c.x - a.c.x, b.c.y - a.c.y];
  const [u, v] = [dx * Math.cos(a.dir) + dy * Math.sin(a.dir), dy * Math.cos(a.dir) - dx * Math.sin(a.dir)];
  return Math.abs(v) > Math.abs(u) ? Math.sign(v) : 0;
};
/** 선이나 호까지의 거리. 글과 채운 자리는 없는 것으로 */
const reach = (m: Mark, p: Vec2): number => {
  if (m.k === 'l') return gap(m.a, m.b, p);
  if (m.k !== 'a') return Infinity;
  if (full(m) || turn(dirOf(m.c, p) - m.a0) <= m.sw) return Math.abs(far(m.c, p) - m.r);
  return Math.min(far(p, onArc(m.c, m.r, m.a0)), far(p, onArc(m.c, m.r, m.a0 + m.sw)));
};
const gap = (a: Vec2, b: Vec2, p: Vec2): number => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
};
const polyArea = (l: readonly Vec2[]): number => Math.abs(l.reduce((n, p, i) => ((q) => n + (p.x - l[0]!.x) * (q.y - l[0]!.y) - (q.x - l[0]!.x) * (p.y - l[0]!.y))(l[(i + 1) % l.length]!), 0)) / 2;
