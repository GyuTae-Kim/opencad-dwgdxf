/**
 * 이미 그려진 계단의 평면에서 단을 세는 셈(STAIR — 811차). mm로만 본다. 규칙은 모두 정한 것이다
 *  - 단의 선 = 나란하고, 사이가 같고, 두 끝이 나란히 놓인 선 셋 넘게. 자른 선에 잘린 짧은 것도 그 줄의 것이다. 나눠 그린 토막은 잇는다
 *  - 끝의 선이 참이나 바닥의 가장자리면 옆 구간까지 길게 그은 것일 수 있다: 같은 사이에 놓인 더 긴 선도 센다
 *  - 가로지르는 선들도 같은 사이면 타일이나 격자다. 마흔이 넘는 것과 하나뿐인 줄이 아닌 마루도 계단이 아니다
 *  - 방향과 사이가 같은 구간이 참을 두고 이어지거나, 나란히 놓이거나, 직각으로 이어지면 한 계단이다
 *  - 선 하나가 챌판 하나다. 자른 선까지만 그린 것은 모두 몇인지 모른다고 한다
 *  - 자른 선 너머에 온전한 단이 하나뿐이거나 없으면 다음 구간을 구간으로 세지 못한다(812차): 참의 둘레에 비스듬히 자른 선과 단의 선이 있으면 앞 구간만 셌다고 한다
 * 일의 양: 두 끝이 같은 선마다, 디딤판의 너비(420 mm) 안에 든 선의 수 × 마흔
 */
import type { Vec2 } from '../../core/model';

export interface Seg {
  a: Vec2;
  b: Vec2;
}
/** 단의 선들이 놓인 구간 하나 */
export interface FoundRun {
  /** 단의 선마다의 두 끝(구간의 폭으로 편 것). 놓인 차례대로 */
  lines: Seg[];
  /** 그 선이 실제로 놓인 토막: 폭에서의 비율 */
  seen: [number, number][];
  /** 디딤판의 너비와 폭 */
  g: number;
  w: number;
  /** 놓인 방향(단위 벡터) */
  u: Vec2;
  /** 끝에서 잘린 선이 있다 */
  torn: boolean;
  /** 넓은 데의 가운데에 선이 하나 있어 한 구간인지 나란한 두 구간인지 모른다 */
  doubt?: boolean;
  /** 온전한 선이 둘뿐이다: 다른 구간에 이어질 때만 단이다 */
  weak?: boolean;
}
export interface FoundStair {
  runs: FoundRun[];
  /** 챌판의 수 */
  n: number;
  /** 자른 선까지만 보여 모두 몇인지 알 수 없다 */
  part: boolean;
  /** 참 너머에 자른 선이 있는데 그 구간의 단은 세지 못했다: 앞 구간만 셌다 */
  front: boolean;
  /** 나란한 두 구간을 하나로 셌을 수 있다 */
  doubt: boolean;
}
const [NARROW, WIDE, SHORT, LONG, MOST] = [195, 420, 500, 6000, 40];
/** 한 단에 두 선(코와 챌판)을 그릴 때 둘이 떨어진 만큼 */
const PAIR = 70;
const [LOOSE, SKEW] = [6, 0.002];
const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;

interface Rail {
  /** 줄의 방향에서 잰 자리와 두 끝 */
  at: number;
  lo: number;
  hi: number;
}
/** 한 방향의 선들. 한 줄에 놓여 이어지거나 겹친 것은 하나로 */
function rowsOf(segs: readonly Seg[], u: Vec2): Rail[] {
  const v = { x: -u.y, y: u.x };
  const list = segs.map((s): Rail => ((p, q) => ({ at: (dot(s.a, v) + dot(s.b, v)) / 2, lo: Math.min(p, q), hi: Math.max(p, q) }))(dot(s.a, u), dot(s.b, u))).sort((p, q) => p.at - q.at || p.lo - q.lo);
  const out: Rail[] = [];
  let from = 0;
  while (from < list.length) {
    let to = from + 1;
    while (to < list.length && list[to]!.at - list[from]!.at < 1.5) to++;
    const row = list.slice(from, to).sort((p, q) => p.lo - q.lo);
    for (const r of row) {
      const had = out.at(-1);
      // 화살표나 글을 비켜 끊은 데까지
      if (had && Math.abs(had.at - r.at) < 1.5 && r.lo <= had.hi + 60) had.hi = Math.max(had.hi, r.hi);
      else out.push({ ...r });
    }
    from = to;
  }
  return out;
}

export function findStairs(segs: readonly Seg[]): FoundStair[] {
  // 방향마다 묶는다
  const groups: { u: Vec2; list: Seg[] }[] = [];
  const seen = new Map<number, { u: Vec2; list: Seg[] }[]>();
  for (const s of segs) {
    const l = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    if (l < 20 || l > 3 * LONG) continue;
    let t = Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x);
    t = ((t % Math.PI) + Math.PI) % Math.PI;
    const k = Math.round(t / SKEW);
    const turns = Math.round(Math.PI / SKEW);
    let g = [k, k - 1, k + 1].flatMap((i) => seen.get(((i % turns) + turns) % turns) ?? []).find((x) => Math.abs(x.u.x * Math.sin(t) - x.u.y * Math.cos(t)) < 1.5 * SKEW);
    if (!g) {
      groups.push((g = { u: { x: Math.cos(t), y: Math.sin(t) }, list: [] }));
      ((m) => (m ? void m.push(g!) : void seen.set(((k % turns) + turns) % turns, [g!])))(seen.get(((k % turns) + turns) % turns));
    }
    g.list.push(s);
  }
  const made = groups.map((g) => ({ u: g.u, rows: rowsOf(g.list, g.u) }));
  const known = made.flatMap((g) => runsIn(g.rows, g.u)).flatMap((r) => split(r, made));
  // 이미 찾은 구간의 선은 나머지가 아니다
  const own = (r: FoundRun): boolean => known.some((k) => k.lines.some((l) => Math.abs(l.a.x - r.lines[1]!.a.x) + Math.abs(l.a.y - r.lines[1]!.a.y) < 2 * LOOSE));
  const slant = slanted(segs);
  return joined([...known, ...made.flatMap((g) => scraps(g.rows, g.u, known)).filter((r) => !own(r))]).map((f) => (f.part || !slant.length || !f.runs.some((r) => tornBeyond(r, f.runs, made, slant)) ? f : { ...f, part: true, front: true }));
}

/** 자른 선의 토막일 수 있는 것: 비스듬한지는 구간마다 본다 */
const slanted = (segs: readonly Seg[]): Seg[] => segs.filter(({ a, b }) => ((l) => l > 150 && l < 2 * LONG)(Math.hypot(b.x - a.x, b.y - a.y)));
/**
 * 구간의 끝(참의 가장자리) 너머에 세지 못한 구간이 있는지: 옆이나 앞이나 직각으로 놓인 자리에, 폭의 셋째 몫을 넘는 단의 선과 그것에서 디딤판 둘 안에 놓인 비스듬한 선이 있다
 * 옆의 구간은 단의 선이 이 구간과 같은 사이로 놓인다
 */
function tornBeyond(r: FoundRun, runs: readonly FoundRun[], groups: readonly { u: Vec2; rows: readonly Rail[] }[], slant: readonly Seg[]): boolean {
  const { u, w, g } = r;
  const v = { x: -u.y, y: u.x };
  const [first, last] = [r.lines[0]!, r.lines.at(-1)!];
  const lat = [dot(first.a, v), dot(first.b, v)].sort((a, b) => a - b) as [number, number];
  const [e0, e1] = [dot(first.a, u), dot(last.a, u)];
  /** 이 구간의 좌표로 두른 네모: 놓인 방향과 폭 */
  const boxed = (a: Vec2, b: Vec2): { s0: number; s1: number; t0: number; t1: number } => ((p, q, m, n) => ({ s0: Math.min(p, q), s1: Math.max(p, q), t0: Math.min(m, n), t1: Math.max(m, n) }))(dot(a, u), dot(b, u), dot(a, v), dot(b, v));
  const taken = runs.flatMap((x) => (x === r ? [] : [x.lines.map((l) => boxed(l.a, l.b)).reduce((m, b) => ({ s0: Math.min(m.s0, b.s0), s1: Math.max(m.s1, b.s1), t0: Math.min(m.t0, b.t0), t1: Math.max(m.t1, b.t1) }))]));
  /** 비스듬한 선이 단의 선 곁에서 폭을 가로지른다 */
  const torn = (l: { s0: number; s1: number; t0: number; t1: number }): boolean => slant.some(({ a, b }) => {
    const c = boxed(a, b);
    const lying = l.t1 - l.t0 > l.s1 - l.s0;
    const [across, deep] = lying ? [Math.min(c.t1, l.t1) - Math.max(c.t0, l.t0), c.s1 - c.s0] : [Math.min(c.s1, l.s1) - Math.max(c.s0, l.s0), c.t1 - c.t0];
    // 단의 선이나 옆선과 나란한 것은 자른 선이 아니다
    if (across < 0.3 * w || deep < 0.06 * across || across < 0.06 * deep) return false;
    const [m, at] = lying ? [(c.s0 + c.s1) / 2, l.s0] : [(c.t0 + c.t1) / 2, l.t0];
    if (Math.abs(m - at) > 2 * g) return false;
    return !taken.some((x) => (c.s0 + c.s1) / 2 > x.s0 - g && (c.s0 + c.s1) / 2 < x.s1 + g && (c.t0 + c.t1) / 2 > x.t0 && (c.t0 + c.t1) / 2 < x.t1);
  });
  for (const { u: d, rows } of groups) {
    const along = Math.abs(dot(d, v)) > 0.9999;
    if (!along && Math.abs(dot(d, u)) < 0.9999) continue;
    const n = { x: -d.y, y: d.x };
    for (const x of rows) {
      if (x.hi - x.lo < 0.3 * w || (along && x.hi - x.lo > 2 * w + 700)) continue;
      const l = boxed({ x: d.x * x.lo + n.x * x.at, y: d.y * x.lo + n.y * x.at }, { x: d.x * x.hi + n.x * x.at, y: d.y * x.hi + n.y * x.at });
      if (along) {
        const s = l.s0;
        // 앞: 참을 두고 같은 줄에
        const ahead = Math.max(s - e1, e0 - s);
        if (ahead > 1.5 * g && ahead < 4000 && l.t0 > lat[0] - LOOSE && l.t1 < lat[1] + LOOSE && torn(l)) return true;
        // 옆: 폭 밖으로 나간 토막이 같은 사이의 자리에
        const phase = Math.abs((s - e0) / g - Math.round((s - e0) / g)) * g;
        if (phase > 4 || s < e0 - 1.5 * g || s > e1 + 1.5 * g) continue;
        for (const [t0, t1] of [[lat[1], lat[1] + 600 + w], [lat[0] - 600 - w, lat[0]]] as const) {
          const [p, q] = [Math.max(l.t0, t0), Math.min(l.t1, t1)];
          if (q - p > 0.3 * w && l.t0 > t0 - w - LOOSE && l.t1 < t1 + w + LOOSE && torn({ ...l, t0: p, t1: q })) return true;
        }
      } else {
        // 직각: 참의 옆 변에서. 참의 크기는 두 구간을 잇는 셈(joined)과 같이 본다: 좁게 보던 것은 폭 800에 참 2,370인 계단의 앞 구간만 세고 모두라고 했다(826차). 단의 선은 참의 변이나 이 구간의 옆선과 한 줄로 이어지기도 한다: 구간의 끝을 넘은 토막만 본다
        const aside = Math.max(l.t0 - lat[1], lat[0] - l.t1);
        if (aside < -PAIR || aside > w + 1500) continue;
        for (const [s0, s1] of [[e1 - PAIR, e1 + 2 * w + 1500], [e0 - 2 * w - 1500, e0 + PAIR]] as const) {
          const [p, q] = [Math.max(l.s0, s0), Math.min(l.s1, s1)];
          if (q - p > 0.3 * w && torn({ ...l, s0: p, s1: q })) return true;
        }
      }
    }
  }
  return false;
}

/** 그 자리(줄의 방향에 직각으로 잰 것)에 놓인 줄들. rows는 자리의 차례다 */
function rowsAt(rows: readonly Rail[], at: number, tol: number): Rail[] {
  let [lo, hi] = [0, rows.length];
  while (lo < hi) ((m) => (rows[m]!.at < at - tol ? (lo = m + 1) : (hi = m)))((lo + hi) >> 1);
  const out: Rail[] = [];
  for (let i = lo; i < rows.length && rows[i]!.at <= at + tol; i++) out.push(rows[i]!);
  return out;
}
/** 두 끝 너머로 같은 사이마다 잇는다: 참의 가장자리처럼 더 길게 그은 선과, 자른 선에 잘린 짧은 선. 앞의 선의 한 끝에 맞고 그 안에 든 것이 짧은 선이다 */
function grow(rows: readonly Rail[], first: readonly Rail[], lo: number, hi: number, g: number): { list: Rail[]; cut: Rail[] } {
  const list = [...first];
  const cut: Rail[] = [];
  for (const way of [-1, 1] as const)
    for (;;) {
      const last = way < 0 ? list[0]! : list.at(-1)!;
      const near = rowsAt(rows, last.at + way * g, 2.5);
      const [a, b] = [Math.max(lo, last.lo), Math.min(hi, last.hi)];
      const next = near.find((r) => r.lo <= lo + LOOSE && r.hi >= hi - LOOSE) ?? near.find((r) => (Math.abs(r.lo - a) <= LOOSE || Math.abs(r.hi - b) <= LOOSE) && r.lo >= a - LOOSE && r.hi <= b + LOOSE);
      if (!next) break;
      const full = next.lo <= lo + LOOSE && next.hi >= hi - LOOSE;
      if (!full) cut.push(next);
      if (way < 0) list.unshift(next);
      else list.push(next);
      if (list.length > 2 * MOST) break;
    }
  return { list, cut };
}
const runOf = (list: readonly Rail[], u: Vec2, lo: number, hi: number, g: number, torn: boolean): FoundRun => ((v) => ({ seen: list.map((r): [number, number] => [(r.lo - lo) / (hi - lo), (r.hi - lo) / (hi - lo)]), lines: list.map((r) => ({ a: { x: u.x * lo + v.x * r.at, y: u.y * lo + v.y * r.at }, b: { x: u.x * hi + v.x * r.at, y: u.y * hi + v.y * r.at } })), g, w: hi - lo, u: v, torn }))({ x: -u.y, y: u.x });
/** 온전한 단의 선이 한둘뿐인 나머지 구간: 자른 선에 잘린 선이 있을 때만, 이미 찾은 구간의 디딤판과 폭으로 잇는다 */
function scraps(rows: readonly Rail[], u: Vec2, known: readonly FoundRun[]): FoundRun[] {
  const out: FoundRun[] = [];
  const kinds = known.filter((r, i) => known.findIndex((x) => Math.abs(x.g - r.g) < 1 && Math.abs(x.w - r.w) < 3) === i);
  const done = new Set<Rail>();
  for (const r of rows)
    for (const { g, w } of kinds) {
      if (done.has(r) || Math.abs(r.hi - r.lo - w) > 2 * LOOSE) continue;
      const { list, cut } = grow(rows, [r], r.lo, r.hi, g);
      if (!cut.length || list.length < 3 || list.length > MOST) continue;
      for (const x of list) done.add(x);
      out.push({ ...runOf(list, u, r.lo, r.hi, g, true), weak: true });
    }
  return out;
}
/** 한 방향의 줄들에서 같은 사이로 놓인 것들 */
function runsIn(rows: readonly Rail[], u: Vec2): FoundRun[] {
  const out: FoundRun[] = [];
  const cell = (x: number): number => Math.floor(x / (2 * LOOSE));
  const index = new Map(rows.map((r, i) => [r, i]));
  const by = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const w = r.hi - r.lo;
    if (w >= SHORT && w <= LONG) ((k) => ((l) => (l ? void l.push(i) : void by.set(k, [i])))(by.get(k)))(`${cell(r.lo)},${cell(r.hi)}`);
  });
  const used = new Set<number>();
  // 넓은 것부터: 두 구간을 한 선으로 그은 것이 한쪽에만 놓인 나머지 단까지 가져간다
  const order = rows.map((_, i) => i).sort((p, q) => rows[q]!.hi - rows[q]!.lo - rows[p]!.hi + rows[p]!.lo || p - q);
  order.forEach((first) => {
    const { lo, hi } = rows[first]!;
    if (used.has(first) || hi - lo < SHORT || hi - lo > LONG) return;
    const [a, b] = [cell(lo), cell(hi)];
    // 두 끝이 같은 것끼리: 구간의 옆선에 닿은 단의 선들
    const same = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => by.get(`${a + i},${b + j}`) ?? [])).filter((i) => !used.has(i) && Math.abs(rows[i]!.lo - lo) <= LOOSE && Math.abs(rows[i]!.hi - hi) <= LOOSE).sort((p, q) => p - q);
    for (const i of same) used.add(i);
    const left = new Set(same);
    const seat = new Map(same.map((i, n) => [i, n]));
    /** 그 선에서 시작해 같은 사이로 가장 길게 잇는다 */
    const chainFrom = (from: number): number[] => {
      let best: number[] = [];
      for (let n = from + 1; n < same.length; n++) {
        const g = rows[same[n]!]!.at - rows[same[from]!]!.at;
        if (g > WIDE) break;
        if (g < NARROW) continue;
        const chain = [same[from]!, same[n]!];
        // 마흔을 넘으면 계단이 아니다: 더 잇지 않는다
        for (let m = n + 1; chain.length <= MOST; m++) {
          while (m < same.length && rows[same[m]!]!.at - rows[chain.at(-1)!]!.at < g - 2.5) m++;
          if (m >= same.length || rows[same[m]!]!.at - rows[chain.at(-1)!]!.at > g + 2.5) break;
          chain.push(same[m]!);
        }
        if (chain.length > best.length) best = chain;
      }
      return best;
    };
    for (const i of same) {
      if (!left.has(i)) continue;
      // 가장 길게 이어지는 같은 사이. 코와 챌판을 두 선으로 그린 것은 둘 가운데 더 길게 이어지는 쪽만 잇는다: 참의 가장자리는 한 선이다
      let best: number[] = [];
      let long = 0;
      for (let f = seat.get(i)!; f < same.length && rows[same[f]!]!.at - rows[i]!.at < PAIR; f++) {
        const chain = left.has(same[f]!) ? chainFrom(f) : [];
        if (chain.length < 3) continue;
        const n = grow(rows, chain.map((k) => rows[k]!), lo, hi, (rows[chain.at(-1)!]!.at - rows[chain[0]!]!.at) / (chain.length - 1)).list.length;
        if (n > long) [best, long] = [chain, n];
      }
      if (best.length < 3) continue;
      const [x0, x1] = [rows[best[0]!]!.at, rows[best.at(-1)!]!.at];
      const g = (x1 - x0) / (best.length - 1);
      // 단과 단 사이에도 폭을 다 지나는 선이 있으면 더 촘촘한 것(루버 · 해치)을 건너뛰며 이은 것이다
      const own = best.map((k) => rows[k]!.at);
      const between = rowsAt(rows, (x0 + x1) / 2, (x1 - x0) / 2).filter((r) => r.lo <= lo + LOOSE && r.hi >= hi - LOOSE && own.every((v) => Math.abs(v - r.at) > PAIR)).length;
      if (between > best.length / 2) {
        for (const k of same) if (rows[k]!.at >= x0 - 1 && rows[k]!.at <= x1 + g) left.delete(k);
        continue;
      }
      const { list, cut } = grow(rows, best.map((k) => rows[k]!), lo, hi, g);
      for (const k of same) if (rows[k]!.at >= x0 - 1 && rows[k]!.at <= x1 + 1) left.delete(k);
      for (const r of cut) used.add(index.get(r)!);
      if (list.length > MOST) continue;
      // 한쪽 구간에만 놓인 단의 둘째 선(코나 챌판)도 이 단의 것이다
      for (const r of list) for (const x of rowsAt(rows, r.at, PAIR)) if (x.lo >= lo - LOOSE && x.hi <= hi + LOOSE) used.add(index.get(x)!);
      out.push(runOf(list, u, lo, hi, g, cut.length > 0));
      // 사이 없이 붙은 옆 구간의 선이 이 구간의 선과 한 줄이고 자른 선에 잘렸으면, 넘친 토막이 옆 구간의 단이다
      const w = hi - lo;
      for (const side of [-1, 1] as const) {
        const past = (r: Rail): number => (side < 0 ? lo - r.lo : r.hi - hi);
        const over = list.filter((r) => past(r) > LOOSE);
        if (over.length > 2 && over.some((r) => past(r) > w - LOOSE) && over.some((r) => past(r) < w - LOOSE)) out.push({ ...runOf(over, u, side < 0 ? lo - w : hi, side < 0 ? lo : hi + w, g, true) });
      }
    }
  });
  return out;
}

/**
 * 구간 안을 끝에서 끝까지 가로지르는 선들을 본다. 같은 사이로 셋 넘게 놓였으면 타일이라 버린다. 두 구간을 한 선으로 그은 ㄷ자는 가운데에 옆선이 하나나 둘 있고, 걷는 선이 반의 반에 있다: 둘로 가른다.
 * 가운데의 선이 옆선인지 걷는 선이나 난간인지 모르면 모른다고 한다
 */
function split(r: FoundRun, groups: readonly { u: Vec2; rows: readonly Rail[] }[]): FoundRun[] {
  const g = groups.find((x) => Math.abs(dot(x.u, r.u)) > 0.9999);
  if (!g) return [r];
  const v = { x: -g.u.y, y: g.u.x };
  const [p, q] = [r.lines[0]!, r.lines.at(-1)!];
  const [s0, s1] = [dot(p.a, v), dot(p.b, v)].sort((a, b) => a - b) as [number, number];
  const [t0, t1] = [dot(p.a, g.u), dot(q.a, g.u)].sort((a, b) => a - b) as [number, number];
  const lie = (part: number): number[] => rowsAt(g.rows, (s0 + s1) / 2, (s1 - s0) / 2 - 20).filter((x) => Math.min(x.hi, t1) - Math.max(x.lo, t0) > part * (t1 - t0)).map((x) => (x.at - s0) / (s1 - s0));
  const over = lie(0.6);
  // 난간과 걷는 선은 하나둘이고 사이가 고르지 않다. 두 구간의 옆선과 걷는 선 둘은 폭을 넷으로 나누지만 사이가 디딤판과 다르다. 폭이 4 m를 넘으면 칸이 넷인 표로 본다
  const four = over.length === 3 && s1 - s0 < 4000 && over.every((x, i) => Math.abs(x - 0.25 * (i + 1)) < 0.01) && Math.abs((s1 - s0) / 4 - r.g) > 0.1 * r.g;
  // 디딤판의 너비마다 빠짐없이 가로지르면 네모난 타일이다
  const squares = Math.round((s1 - s0) / r.g) - 1;
  if (squares > 1 && Array.from({ length: squares }, (_, i) => ((i + 1) * r.g) / (s1 - s0)).every((v) => over.some((x) => Math.abs(x - v) * (s1 - s0) < 4))) return [];
  if (!four && over.length > 2 && over.slice(2).filter((x, i) => Math.abs(x - 2 * over[i + 1]! + over[i]!) * (s1 - s0) < 3).length * 2 >= over.length - 1) return [];
  // 옆선 곁의 난간, 가운데의 것, 걷는 선 말고 다른 데를 지나는 선이 둘 넘으면 표의 칸이다
  const strange = over.filter((x) => Math.min(x, 1 - x) * (s1 - s0) > 200 && Math.abs(x - 0.5) * (s1 - s0) > 320 && Math.abs(Math.abs(x - 0.5) - 0.25) > 0.06).length;
  if (strange > 1 || (strange && r.w > 2500)) return [];
  if (r.w < 2 * SHORT) return [r];
  const mid = over.filter((x) => Math.abs(x - 0.5) * (s1 - s0) < 320);
  const one = mid.some((x) => Math.abs(x - 0.5) * (s1 - s0) < 2);
  // 가운데를 두고 같은 거리에 놓인 두 선: 구간의 사이. 안쪽의 것부터
  const gap = one ? 0.5 : mid.filter((x) => x < 0.5).reverse().find((x) => mid.some((y) => y > 0.5 && Math.abs(x + y - 1) * (s1 - s0) < 2 * LOOSE));
  // 둘이라는 증거: 걷는 선이 반의 반에 있거나, 한쪽에만 놓인 단의 선이 있다. 넓은 한 구간의 가운데에도 난간이 있다
  const half = (a: number, b: number): boolean => gap !== undefined && [[0, gap], [1 - gap, 1]].some(([p, q]) => (Math.abs(a - p!) + Math.abs(b - q!)) * (s1 - s0) < 3 * LOOSE);
  const twin = lie(0.25).some((x) => Math.abs(Math.abs(x - 0.5) - 0.25) < 0.05) || r.seen.some(([a, b]) => half(a, b));
  if (gap !== undefined && twin) {
    const cut = gap;
    // 한쪽에만 놓인 선은 그쪽의 단이다: 두 구간의 단 수가 다르다. 자른 선에 잘려 짧아진 끝도 그쪽에서 다시 잇는다
    const mine = groups.find((x) => x.u.x === r.u.y && x.u.y === -r.u.x)!;
    const lo = dot(p.a, mine.u);
    const part = (from: number, to: number): FoundRun => {
      const [a, b] = [lo + from * r.w, lo + to * r.w];
      const list = r.lines.map((l, i): Rail => ({ at: dot(l.a, r.u), lo: Math.max(a, lo + r.seen[i]![0] * r.w), hi: Math.min(b, lo + r.seen[i]![1] * r.w) })).filter((x) => x.hi - x.lo > 0.05 * (b - a));
      const { list: all } = grow(mine.rows, list, a, b, r.g);
      return runOf(all, mine.u, a, b, r.g, all.some((x) => x.lo > a + LOOSE || x.hi < b - LOOSE));
    };
    return [part(0, cut), part(1 - cut, 1)];
  }
  // 걷는 선은 첫 단 앞에서 시작하거나 끝에 화살이 있다. 첫 단에서 끝 단까지 꼭 맞는 가운데 선은 옆선일 수 있다
  const exact = rowsAt(g.rows, (s0 + s1) / 2, 2).some((x) => Math.abs(x.lo - t0) < PAIR && Math.abs(x.hi - t1) < PAIR);
  return [gap !== undefined && (r.w > 2000 || (r.w > 1400 && exact)) ? { ...r, doubt: true } : r];
}

/** 같은 계단의 구간끼리 */
function joined(runs: readonly FoundRun[]): FoundStair[] {
  const left = new Set(runs);
  const out: FoundStair[] = [];
  const mate = (a: FoundRun, b: FoundRun): boolean => {
    if (Math.abs(a.g - b.g) > 3 || Math.abs(a.w - b.w) > 0.05 * a.w) return false;
    const c = Math.abs(dot(a.u, b.u));
    const v = { x: -a.u.y, y: a.u.x };
    const span = (r: FoundRun, d: Vec2): [number, number] => ((l) => [Math.min(...l), Math.max(...l)])([r.lines[0]!, r.lines.at(-1)!].flatMap((s) => [dot(s.a, d), dot(s.b, d)]));
    const [[a0, a1], [b0, b1], [p0, p1], [q0, q1]] = [span(a, a.u), span(b, a.u), span(a, v), span(b, v)];
    const [along, aside] = [Math.max(b0 - a1, a0 - b1), Math.max(q0 - p1, p0 - q1)];
    if (c > 0.999) {
      // 참을 두고 한 줄로, 또는 나란히 붙어서(참 쪽의 끝이 한 줄이다)
      if (Math.abs(p0 - q0) < 3 * LOOSE && along > 1.5 * a.g && along < 4000) return true;
      return aside > -LOOSE && aside < 600 && along < 0 && Math.min(Math.abs(a0 - b0), Math.abs(a1 - b1)) < 0.5 * a.g;
    }
    // 직각으로: 참의 두 변에서
    return c < 0.001 && along > -PAIR && along < a.w + 1500 && aside > -PAIR && aside < a.w + 1500;
  };
  for (const r of runs) {
    if (r.weak || !left.delete(r)) continue;
    const own = [r];
    for (const x of own) for (const y of left) if (mate(x, y)) (left.delete(y), own.push(y));
    out.push({ runs: own, n: own.reduce((n, x) => n + x.lines.length, 0), part: own.some((x) => x.torn), front: false, doubt: own.some((x) => x.doubt) });
  }
  return out;
}
