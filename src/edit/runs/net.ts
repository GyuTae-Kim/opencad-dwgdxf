/**
 * 도면의 선에서 배관과 배선의 길을 읽는다(RUNQTY — 804차): 이어진 선을 따라가 굵기를 알아내고, 길이와 이음쇠를 낸다. 화면을 모른다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 * (AutoCAD MEP와 Plant 3D는 관 객체에 굵기가 적혀 있어 이런 셈이 필요 없다).
 *  - 한 계통(도면층)의 것끼리만 잇는다. 끝이 6 mm 안이면 이어진 것이고(한 귀에서 저마다 3 mm씩 어긋난 두 끝까지 — 808차), 선의 가운데에 닿은 끝은 갈래다. 끝이 없이 가로지르기만 한 것은 이어지지 않았다
 *  - 겹쳐 그린 토막은 한 번만. 두 줄로 그린 관은 가운데 선 하나로: 두 줄의 사이가 곁에 적힌 굵기와 맞거나 가운데 선이 그려져 있을 때만이다
 *  - 뛰어넘는 반원은 곧게 간 것으로. 한 줄에 놓인 두 끝의 틈은 그 사이로 다른 선이나 기호나 글이 지날 때 이어진 것이고, 그 길이도 센다
 *  - 나란한 두 줄에 굵기도 가운데 선도 없으면 관 둘인지 두 줄로 그린 관 하나인지 알 길이 없다: 따로 세고, 두 배일 수 있다고 말한다(twins — 805차)
 *  - 굵기: 곁에 적힌 글이나 지시선의 끝(said), 갈래가 나올 때까지 이어진 데(along), 갈래 너머(guess — 짐작), 알 길 없음(none)
 *  - 셈은 mm로 한다. 일의 양: 선마다 둘레의 칸에 든 선만 본다
 */
import type { Vec2 } from '../../core/model';
import type { Ink } from '../plandim/axes';
import { type Lead, leadFinder } from './lead';
import { Grid, add, boxGap, cross, dot, far, meets, mid, sub, toSeg, unit } from './plane';
import { type Size, fitsWide, readSize } from './sizes';

/** 이어진 끝, 겹친 선의 옆 거리(mm) */
const TOUCH = 6;
const SAME = 3;
/** 까닭 없이도 잇는 틈(mm) */
const SLIP = 30;
/** 두 줄로 그린 관의 사이(mm) */
const WIDE: readonly [number, number] = [8, 1500];
/** 이보다 적게 꺾인 데는 곧은 것이다(라디안) */
const STRAIGHT = (5 * Math.PI) / 180;

export interface RunOpt {
  /** 이을 틈의 한계(mm) */
  gap: number;
  /** 두 줄로 그린 것: auto 굵기나 가운데 선이 말할 때만, bare 굵기를 모르는 두 줄도(805차), all 나란하면 모두, no 하지 않음 */
  fold: 'auto' | 'bare' | 'all' | 'no';
  /** 셀 도면층에 그린 지시선(806차): auto 화살이 있는 것만 빼고 나머지는 말한다, all 지시선으로 보이면 모두 뺀다, no 모두 관으로 센다 */
  leads?: 'auto' | 'all' | 'no';
}
export type How = 'said' | 'along' | 'guess' | 'none';
export interface Edge {
  sys: string;
  /** 두 끝의 마디 */
  ends: [number, number];
  /** 길이(mm) */
  len: number;
  /** 도면 좌표의 꺾은선 */
  pts: Vec2[];
  /** 그린 객체들(맨 위의 핸들) */
  on: ReadonlySet<string>;
  /** 틈을 이은 것 */
  bridge: boolean;
  /** 두 줄로 그린 것이면 그 사이의 반(mm) */
  half: number;
  /** 굽은 것이면 돈 각(라디안) */
  sweep: number;
  size: Size | null;
  how: How;
}
export type FitKind = 'elbow' | 'tee' | 'wye' | 'cross' | 'many' | 'reducer';
export interface Fit {
  kind: FitKind;
  sys: string;
  at: Vec2;
  /** 엘보의 각(도). 다른 것은 0. many는 갈래의 수 */
  n: number;
  /** 굵기들: 곧게 가는 둘, 갈래의 차례. 모르면 빈 글 */
  sizes: string[];
  name: string;
  /** 굵기가 모두 짐작이 아니다 */
  sure: boolean;
  on: ReadonlySet<string>;
}
export interface RunRead {
  edges: Edge[];
  fits: Fit[];
  /** 굵기를 적었으나 어느 선의 것인지 정하지 못한 글들 */
  stray: { text: string; at: Vec2 }[];
  /** 겹쳐 그려 한 번만 센 토막과 그 길이(mm) */
  twice: { n: number; len: number };
  /** 두 줄로 그려 하나로 센 자리, 곧게 센 반원, 이은 틈과 그 길이 */
  folded: number;
  jumps: number;
  bridged: { n: number; len: number };
  /** 앞에 이어질 듯한 선이 있는데 잇지 못한 끝 */
  loose: Vec2[];
  /** 관 하나를 두 줄로 그린 것일 수 있는 나란한 두 줄(805차): 겹친 길이(mm)와 두 번째 줄의 그 토막 */
  twins: Twin[];
  /** 셀 도면층에 그려져 관으로 세지 않은 지시선의 수와, 지시선일 수 있으나 관으로 센 것들(806차) */
  led: number;
  maybe: { at: Vec2; len: number; pts: Vec2[] }[];
}
export interface Twin {
  sys: string;
  len: number;
  pts: [Vec2, Vec2];
}

interface Seg {
  sys: string;
  p: Vec2;
  q: Vec2;
  on: ReadonlySet<string>;
  len: number;
  half: number;
  bridge?: boolean;
  /** 끊긴 선종류: 관의 가운데 선일 수 있다 */
  dashed?: boolean;
  /** 굽은 선: 펴 놓은 점들과 돈 각. 두 끝에서 바깥으로 나가는 방향 */
  bow?: { pts: Vec2[]; sweep: number; c: Vec2; r: number };
}

const lineOf = (sys: string, p: Vec2, q: Vec2, on: ReadonlySet<string>, half = 0): Seg => ({ sys, p, q, on, len: far(p, q), half });
const joined = (l: Iterable<ReadonlySet<string>>): Set<string> => {
  const s = new Set<string>();
  for (const o of l) for (const h of o) s.add(h);
  return s;
};
const gridOf = (list: readonly Seg[], size: number): Grid<Seg> => {
  const g = new Grid<Seg>(size);
  for (const s of list) if (s.bow) s.bow.pts.slice(1).forEach((q, i) => g.put(s, s.bow!.pts[i]!, q));
  else g.put(s, s.p, s.q);
  return g;
};
class Union {
  private readonly up: number[];
  constructor(n: number) {
    this.up = Array.from({ length: n }, (_, i) => i);
  }
  find(i: number): number {
    while (this.up[i] !== i) i = this.up[i] = this.up[this.up[i]!]!;
    return i;
  }
  join(a: number, b: number): void {
    this.up[this.find(a)] = this.find(b);
  }
}

/** 같은 계통에서 겹쳐 그린 것을 한 번만. 겹친 선들의 끝마다 나누어, 끝에 닿은 갈래가 그대로 이어진다 */
function unite(list: readonly Seg[], cell: number, twice: RunRead['twice']): Seg[] {
  const g = gridOf(list, cell);
  const at = new Map(list.map((s, i) => [s, i]));
  const set = new Union(list.length);
  for (const [i, s] of list.entries())
    for (const o of g.near(s.p, s.q)) {
      const j = at.get(o)!;
      if (j <= i || o.sys !== s.sys || !!s.bow !== !!o.bow) continue;
      if (s.bow && o.bow) {
        const same = (a: Seg, b: Seg): boolean => (far(a.p, b.p) <= SAME && far(a.q, b.q) <= SAME) || (far(a.p, b.q) <= SAME && far(a.q, b.p) <= SAME);
        if (same(s, o) && far(s.bow.c, o.bow.c) <= SAME && Math.abs(Math.abs(s.bow.sweep) - Math.abs(o.bow.sweep)) < 0.02) set.join(i, j);
        continue;
      }
      const [a, b] = s.len >= o.len ? [s, o] : [o, s];
      const u = unit(sub(a.q, a.p));
      if (Math.abs(cross(u, sub(b.p, a.p))) > SAME || Math.abs(cross(u, sub(b.q, a.p))) > SAME) continue;
      const [t0, t1] = [dot(u, sub(b.p, a.p)), dot(u, sub(b.q, a.p))];
      if (Math.min(a.len, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1)) > TOUCH) set.join(i, j);
    }
  const groups = new Map<number, Seg[]>();
  list.forEach((s, i) => ((k) => ((l) => (l ? void l.push(s) : void groups.set(k, [s])))(groups.get(k)))(set.find(i)));
  return [...groups.values()].flatMap((l): Seg[] => {
    if (l.length === 1) return l;
    const base = l.reduce((m, s) => (s.len > m.len ? s : m));
    twice.n += l.length - 1;
    if (base.bow) {
      twice.len += (l.length - 1) * base.len;
      return [{ ...base, on: joined(l.map((s) => s.on)) }];
    }
    const u = unit(sub(base.q, base.p));
    const spans = l.map((s) => ((a, b) => ({ s, t0: Math.min(a, b), t1: Math.max(a, b) }))(dot(u, sub(s.p, base.p)), dot(u, sub(s.q, base.p))));
    const cuts = spans.flatMap((x) => [x.t0, x.t1]).sort((a, b) => a - b).filter((t, i, all) => !i || t - all[i - 1]! > SAME);
    const out = cuts.slice(1).flatMap((t, i): Seg[] => {
      const m = (t + cuts[i]!) / 2;
      const over = spans.filter((x) => x.t0 < m && x.t1 > m);
      return over.length ? [{ ...lineOf(base.sys, add(base.p, u, cuts[i]!), add(base.p, u, t), joined(over.map((x) => x.s.on))), dashed: base.dashed }] : [];
    });
    twice.len += l.reduce((n, s) => n + s.len, 0) - out.reduce((n, s) => n + s.len, 0);
    return out;
  });
}

interface Word {
  size: Size;
  text: string;
  c: Vec2;
  h: number;
  ring: Vec2[];
  /** 읽는 방향 */
  u: Vec2;
  /** 지시선의 끝들(805차). 있으면 글의 자리가 아니라 이 자리의 선이다 */
  tips?: Vec2[];
}
/** 나란한 두 줄의 겹친 토막의 가운데(두 줄에서 하나씩) */
interface Pairing {
  a: Vec2;
  b: Vec2;
  twin: Twin;
}
/** 계통의 이름에서 도면층의 몫: 색이나 선종류로 나누면 줄을 바꿔 덧붙인다 */
const baseOf = (sys: string): string => sys.split('\n')[0]!;

/** 두 줄로 그린 관을 가운데 선 하나로. force = 하나로 볼 두 줄들 */
function fold(list: Seg[], cell: number, words: readonly Word[], centres: readonly Seg[], mode: RunOpt['fold'], force: readonly Pairing[] = []): { segs: Seg[]; n: number; bare: Pairing[] } {
  const lines = list.filter((s) => !s.bow);
  const g = gridOf(lines, Math.max(cell, WIDE[1] / 2));
  const at = new Map(lines.map((s, i) => [s, i]));
  interface Pair { a: Seg; b: Seg; u: Vec2; d: number; side: number; s: [number, number]; e: [number, number] }
  const pairs: Pair[] = [];
  const spanOf = (a: Seg, u: Vec2, b: Seg): [number, number] => ((x, y) => [Math.min(x, y), Math.max(x, y)] as [number, number])(dot(u, sub(b.p, a.p)), dot(u, sub(b.q, a.p)));
  for (const [i, a] of lines.entries()) {
    const u = unit(sub(a.q, a.p));
    for (const b of g.near(a.p, a.q)) {
      if (at.get(b)! <= i || b.sys !== a.sys || Math.abs(cross(u, unit(sub(b.q, b.p)))) > 0.004) continue;
      const side = cross(u, sub(mid(b.p, b.q), a.p));
      const d = Math.abs(side);
      if (d < WIDE[0] || d > WIDE[1]) continue;
      const [t0, t1] = spanOf(a, u, b);
      const over = Math.min(a.len, t1) - Math.max(0, t0);
      // 갈래가 양쪽에 번갈아 나면 두 줄이 어긋나 겹친다
      if ((over < 0.5 * Math.min(a.len, b.len) && over < 3 * d) || over < TOUCH) continue;
      pairs.push({ a, b, u, d, side: Math.sign(side), s: [0, t0], e: [a.len, t1] });
    }
  }
  if (!pairs.length) return { segs: list, n: 0, bare: [] };
  // 사이에 같은 계통의 나란한 선이 또 있으면 그 둘은 짝이 아니다. 가운데에 놓인 선은 관의 가운데 선이다
  const between = (p: Pair): Seg[] => [...g.near(p.a.p, p.a.q)].filter((x) => {
    if (x === p.a || x === p.b || (x.sys !== p.a.sys && !(x.dashed && baseOf(x.sys) === baseOf(p.a.sys))) || Math.abs(cross(p.u, unit(sub(x.q, x.p)))) > 0.004) return false;
    const v = cross(p.u, sub(mid(x.p, x.q), p.a.p)) * p.side;
    const [t0, t1] = spanOf(p.a, p.u, x);
    return v > SAME && v < p.d - SAME && Math.min(p.e[0], p.e[1], t1) - Math.max(p.s[0], p.s[1], t0) > TOUCH;
  });
  const axis = (p: Pair, c: Seg): boolean => {
    if (Math.abs(cross(p.u, unit(sub(c.q, c.p)))) > 0.004) return false;
    const v = cross(p.u, sub(mid(c.p, c.q), p.a.p)) * p.side;
    const [t0, t1] = spanOf(p.a, p.u, c);
    const [s, e] = [Math.max(...p.s), Math.min(...p.e)];
    return Math.abs(v - p.d / 2) <= Math.max(SAME, 0.1 * p.d) && Math.min(e, t1) - Math.max(s, t0) > 0.5 * (e - s);
  };
  const cg = gridOf(centres, Math.max(cell, WIDE[1] / 2));
  const free = pairs.flatMap((p) => ((m) => (m.every((x) => axis(p, x)) ? [{ p, own: m, plain: m.some((x) => !x.dashed) }] : []))(between(p)));
  // 가운데에 놓인 것이 보통 선이면 관의 가운데 선이 아니라 옆 관의 줄일 수 있다: 바깥 두 줄의 사이가 적힌 굵기와 맞을 때만 짝이다
  const told = free.filter(({ p, own, plain }) => {
    if (!plain && (mode === 'all' || own.length || [...cg.near(p.a.p, p.a.q)].some((c) => axis(p, c)))) return true;
    const [m0, m1] = [Math.max(...p.s), Math.min(...p.e)];
    return words.some((w) => {
      if (w.tips) return fitsWide(w.size, p.d) && w.tips.some((c) => ((v, t) => t > m0 && t < m1 && v > -2 * TOUCH && v < p.d + 2 * TOUCH)(cross(p.u, sub(c, p.a.p)) * p.side, dot(p.u, sub(c, p.a.p))));
      return fitsWide(w.size, p.d) && w.ring.some((c) => ((v, t) => t > m0 - w.h && t < m1 + w.h && v > -2 * w.h && v < p.d + 2 * w.h)(cross(p.u, sub(c, p.a.p)) * p.side, dot(p.u, sub(c, p.a.p))));
    });
  });
  const widths = new Map<string, number[]>();
  for (const { p } of told) ((l) => (l ? void l.push(p.d) : void widths.set(p.a.sys, [p.d])))(widths.get(p.a.sys));
  /** 겹친 토막의 가운데 */
  const pairing = (p: Pair): Pairing => {
    const [t0, t1] = [Math.max(...p.s), Math.min(...p.e)];
    const n = { x: -p.u.y * p.side, y: p.u.x * p.side };
    const place = (t: number, v: number): Vec2 => add(add(p.a.p, p.u, t), n, v);
    return { a: place((t0 + t1) / 2, 0), b: place((t0 + t1) / 2, p.d), twin: { sys: p.a.sys, len: t1 - t0, pts: [place(t0, p.d), place(t1, p.d)] } };
  };
  const forced = new Set(force.length ? free.flatMap(({ p }) => ((x) => (force.some((f) => f.twin.sys === x.twin.sys && far(f.a, x.a) <= 1 && far(f.b, x.b) <= 1) ? [p] : []))(pairing(p))) : []);
  const bareWidths = [...forced].map((p) => ({ sys: p.a.sys, d: p.d }));
  const isWide = (sys: string, d: number): boolean => !!widths.get(sys)?.some((w) => Math.abs(w - d) <= 2);
  const wideBow = (sys: string, d: number): boolean => isWide(sys, d) || bareWidths.some((w) => w.sys === sys && Math.abs(w.d - d) <= 2);
  // 같은 폭의 관 둘이 그 폭만큼 떨어져 나란하면 가운데의 두 줄도 짝으로 보인다. 맨 바깥 줄부터 짝짓고, 맞은쪽과 이미 짝이 된 줄은 다시 쓰지 않는다
  /** 그리는 방향과 상관없는 옆 방향 */
  const across = ({ x, y }: Vec2): Vec2 => (x < -1e-6 || (Math.abs(x) <= 1e-6 && y < 0) ? { x: y, y: -x } : { x: -y, y: x });
  const mates = new Map<Seg, { up: boolean; ends: [Vec2, Vec2] }[]>();
  const sure = new Set(told.map((x) => x.p));
  const outer = (l: typeof free): typeof free => l
    .map((x) => ((n) => ({ ...x, low: Math.min(dot(n, x.p.a.p), dot(n, x.p.b.p)), aLow: dot(n, x.p.a.p) < dot(n, x.p.b.p) }))(across(x.p.u)))
    .sort((x, y) => x.low - y.low)
    .filter(({ p, aLow }) => {
      const [t0, t1] = [Math.max(...p.s), Math.min(...p.e)];
      const both = [{ l: p.a, up: aLow }, { l: p.b, up: !aLow }];
      if (both.some(({ l, up }) => mates.get(l)?.some((m) => m.up !== up && ((a, b) => Math.min(t1, Math.max(a, b)) - Math.max(t0, Math.min(a, b)) > TOUCH)(dot(p.u, sub(m.ends[0], p.a.p)), dot(p.u, sub(m.ends[1], p.a.p)))))) return false;
      const ends: [Vec2, Vec2] = [add(p.a.p, p.u, t0), add(p.a.p, p.u, t1)];
      for (const { l, up } of both) ((m) => (m ? void m.push({ up, ends }) : void mates.set(l, [{ up, ends }])))(mates.get(l));
      return true;
    });
  const good = outer(free.filter(({ p, plain }) => forced.has(p) || (isWide(p.a.sys, p.d) && (!plain || sure.has(p)))));
  // 짝짓지 않은 나란한 두 줄: 폭보다 세 배 넘게 길게 겹친 것만. 관 하나일 수 있는지는 굵기를 따라간 뒤에 안다
  const [taken, bare] = [new Set(good.flatMap(({ p }) => [p.a, p.b])), [] as Pairing[]];
  if (mode === 'auto' || mode === 'bare') for (const { p } of outer(free.filter(({ p, own }) => !own.length && !taken.has(p.a) && !taken.has(p.b) && Math.min(...p.e) - Math.max(...p.s) >= 3 * p.d))) bare.push(pairing(p));
  if (!good.length) return { segs: list, n: 0, bare };
  const gone = new Set<Seg>();
  const made: Seg[] = [];
  /** 선마다 그 선이 낀 가운데 선들 */
  const by = new Map<Seg, Seg[]>();
  for (const { p, own } of good) {
    const near = (x: readonly [number, number]): boolean => Math.abs(x[0] - x[1]) <= p.d + TOUCH;
    const t0 = near(p.s) ? (p.s[0] + p.s[1]) / 2 : Math.max(...p.s);
    const t1 = near(p.e) ? (p.e[0] + p.e[1]) / 2 : Math.min(...p.e);
    const n = { x: -p.u.y * p.side, y: p.u.x * p.side };
    const place = (t: number): Vec2 => add(add(p.a.p, p.u, t), n, p.d / 2);
    const m = lineOf(p.a.sys, place(t0), place(t1), joined([p.a.on, p.b.on]), p.d / 2);
    made.push(m);
    for (const x of [p.a, p.b, ...own]) gone.add(x);
    for (const x of [p.a, p.b]) ((l) => (l ? void l.push(m) : void by.set(x, [m])))(by.get(x));
    // 이음매 · 마개 · 귀의 빗금: 두 끝이 모두 관의 폭 안에 있는 짧은 선
    for (const x of g.near(p.a.p, p.a.q)) {
      if (gone.has(x) || x.sys !== p.a.sys || x.len > 2 * p.d + TOUCH) continue;
      const inside = (c: Vec2): boolean => ((v, t) => v > -TOUCH && v < p.d + TOUCH && t > t0 - p.d - TOUCH && t < t1 + p.d + TOUCH)(cross(p.u, sub(c, p.a.p)) * p.side, dot(p.u, sub(c, p.a.p)));
      if (inside(x.p) && inside(x.q) && Math.abs(dot(p.u, unit(sub(x.q, x.p)))) < 0.9) gone.add(x);
    }
  }
  // 한 줄은 이어졌는데 맞은쪽이 갈래에서 끊긴 자리: 가운데 선도 이어진다
  for (const [l, own] of by) {
    if (own.length < 2) continue;
    const u = unit(sub(l.q, l.p));
    const at = own.map((m) => ((a, b) => (a < b ? { m, t0: a, t1: b, end: 'q' as const, start: 'p' as const } : { m, t0: b, t1: a, end: 'p' as const, start: 'q' as const }))(dot(u, sub(m.p, l.p)), dot(u, sub(m.q, l.p)))).sort((a, b) => a.t0 - b.t0);
    at.slice(1).forEach((b, i) => {
      const a = at[i]!;
      const gap = b.t0 - a.t1;
      if (gap > TOUCH && gap <= 2 * WIDE[1] && Math.abs(cross(u, sub(b.m.p, a.m.p))) <= SAME && Math.abs(a.m.half - b.m.half) <= 1) made.push(lineOf(l.sys, a.m[a.end], b.m[b.start], l.on, a.m.half));
    });
  }
  // 둥근 귀: 가운데가 같고 반지름의 차가 관의 폭인 두 호
  const bows = list.filter((s) => s.bow);
  const bg = new Grid<Seg>(cell);
  for (const s of bows) bg.put(s, s.bow!.c, s.bow!.c);
  for (const a of bows)
    for (const b of bg.near(a.bow!.c, a.bow!.c)) {
      if (b === a || gone.has(a) || gone.has(b) || a.sys !== b.sys || far(a.bow!.c, b.bow!.c) > TOUCH || !wideBow(a.sys, Math.abs(a.bow!.r - b.bow!.r)) || Math.abs(Math.abs(a.bow!.sweep) - Math.abs(b.bow!.sweep)) > 0.1) continue;
      const flip = far(a.p, b.p) > far(a.p, b.q);
      const k = (a.bow!.r + b.bow!.r) / 2 / a.bow!.r;
      const pts = a.bow!.pts.map((p) => add(a.bow!.c, sub(p, a.bow!.c), k));
      [pts[0], pts[pts.length - 1]] = [mid(a.p, flip ? b.q : b.p), mid(a.q, flip ? b.p : b.q)];
      made.push({ sys: a.sys, p: pts[0]!, q: pts.at(-1)!, on: joined([a.on, b.on]), len: (a.len + b.len) / 2, half: Math.abs(a.bow!.r - b.bow!.r) / 2, bow: { ...a.bow!, pts, r: k * a.bow!.r } });
      gone.add(a);
      gone.add(b);
    }
  // 폭이 다른 두 관을 잇는 빗선: 두 끝이 모두 합친 줄의 끝이다
  const ends = new Grid<Vec2>(4 * TOUCH);
  for (const s of gone) if (!s.bow) for (const c of [s.p, s.q]) ends.put(c, c, c);
  const ended = (c: Vec2): boolean => [...ends.near(c, c)].some((x) => far(x, c) <= TOUCH);
  for (const s of list) if (!s.bow && !gone.has(s) && s.len <= 2 * WIDE[1] && (widths.has(s.sys) || bareWidths.some((w) => w.sys === s.sys)) && ended(s.p) && ended(s.q)) gone.add(s);
  // 갈래의 가운데 선은 몸통의 겉에서 끝난다: 몸통의 가운데까지 잇는다
  const mg = gridOf(made, Math.max(cell, WIDE[1] / 2));
  for (const m of made) {
    if (m.bow) continue;
    for (const k of ['p', 'q'] as const) {
      const [c, u] = [m[k], unit(sub(m[k], m[k === 'p' ? 'q' : 'p']))];
      let best: { t: number; x: Vec2 } | null = null;
      // 이미 다른 가운데 선으로 이어진 끝은 그대로 둔다
      if ([...mg.near(c, c)].some((o) => o !== m && o.sys === m.sys && Math.min(far(o.p, c), far(o.q, c)) <= TOUCH)) continue;
      for (const o of mg.near(c, add(c, u, WIDE[1] / 2))) {
        if (o === m || o.sys !== m.sys || o.bow) continue;
        const v = unit(sub(o.q, o.p));
        const s = cross(u, v);
        if (Math.abs(s) < Math.sin(STRAIGHT)) continue;
        const t = cross(sub(o.p, c), v) / s;
        const x = add(c, u, t);
        const along = dot(sub(x, o.p), v);
        if (t > TOUCH / 2 && t <= o.half / Math.abs(s) + TOUCH && along > -o.half - TOUCH && along < o.len + o.half + TOUCH && (!best || t < best.t)) best = { t, x };
      }
      if (best) {
        m[k] = best.x;
        m.len = far(m.p, m.q);
      }
    }
  }
  return { segs: [...list.filter((s) => !gone.has(s)), ...made], n: good.length, bare };
}

/** 뛰어넘는 반원: 두 끝이 현과 나란한 선에 닿는다 */
function unjump(list: Seg[], cell: number): { segs: Seg[]; n: number } {
  const g = gridOf(list.filter((s) => !s.bow), cell);
  let n = 0;
  const segs = list.map((s) => {
    if (!s.bow || Math.abs(s.bow.sweep) < 2 || Math.abs(s.bow.sweep) > 4.3 || s.bow.r > WIDE[1]) return s;
    const u = unit(sub(s.q, s.p));
    const met = (c: Vec2, out: number): boolean => [...g.near(c, c)].some((o) => o.sys === s.sys && ((far(o.p, c) <= TOUCH && dot(unit(sub(o.q, o.p)), u) * out > 0.999) || (far(o.q, c) <= TOUCH && dot(unit(sub(o.p, o.q)), u) * out > 0.999)));
    if (!met(s.p, -1) || !met(s.q, 1)) return s;
    n++;
    return lineOf(s.sys, s.p, s.q, s.on, s.half);
  });
  return { segs, n };
}

/** 선의 가운데에 닿은 끝에서 나눈다 */
function split(list: readonly Seg[], cell: number): Seg[] {
  const g = gridOf(list, cell);
  const cuts = new Map<Seg, number[]>();
  for (const s of list)
    for (const c of [s.p, s.q])
      for (const o of g.near(c, c)) {
        if (o === s || o.sys !== s.sys || o.bow) continue;
        const { d, t } = toSeg(c, o.p, o.q);
        if (d <= TOUCH && t * o.len > TOUCH && (1 - t) * o.len > TOUCH) ((l) => (l ? void l.push(t) : void cuts.set(o, [t])))(cuts.get(o));
      }
  return list.flatMap((s): Seg[] => {
    const ts = cuts.get(s)?.sort((a, b) => a - b).filter((t, i, all) => !i || (t - all[i - 1]!) * s.len > SAME);
    if (!ts) return [s];
    const at = [0, ...ts, 1].map((t) => add(s.p, sub(s.q, s.p), t));
    return at.slice(1).map((q, i) => lineOf(s.sys, at[i]!, q, s.on, s.half));
  });
}


/**
 * 셀 도면층에 함께 그린 지시선을 뺀다(806차). 화살의 짧은 선이 있으면 지시선이다. 글의 받침에서 비스듬히 나간 것은 짧은 관에 굵기를 적고 45도로 붙인 것과 꼴이 같아 가를 수 없다: 세고, 그렇다고 말한다.
 * 받침도 화살도 없으면 끝에 굵기를 적은 관이다
 */
function unled(segs: Seg[], words: Word[], cell: number, all: boolean, out: RunRead, drawing: (p: Vec2) => Vec2): Seg[] {
  const lines = segs.filter((s) => !s.bow);
  const find = leadFinder(lines.map((s) => ({ p: s.p, q: s.q, layer: s.sys })), Math.max(...words.map((w) => w.h)), false, segs.flatMap((s) => (s.bow ? [s.p, s.q].map((c) => ({ c, layer: s.sys })) : [])));
  const grid = gridOf(segs, cell);
  const gone = new Set<Seg>();
  for (const w of words) {
    const to = w.tips ? null : find(w);
    if (!to || !(to.barbs.length || (to.under && to.slant))) continue;
    const own = new Set([...to.path, ...to.barbs].map((i) => lines[i]!));
    if (![...grid.near(to.at, to.at)].some((s) => !own.has(s) && (s.bow ? s.bow.pts.slice(1).some((q, i) => toSeg(to.at, s.bow!.pts[i]!, q).d <= TOUCH + 0.3 * w.h) : toSeg(to.at, s.p, s.q).d <= TOUCH + 0.3 * w.h))) continue;
    const path = to.path.map((i) => lines[i]!);
    if (!to.barbs.length && !all) {
      out.maybe.push({ at: drawing(w.c), len: path.reduce((n, s) => n + s.len, 0), pts: path.flatMap((s) => [s.p, s.q]).map(drawing) });
      continue;
    }
    for (const s of own) gone.add(s);
    w.tips = [to.at];
    out.led++;
  }
  return gone.size ? segs.filter((s) => !gone.has(s)) : segs;
}

/** sysOf = 그 선을 셀 계통의 이름. 세지 않을 것이면 null */
export function readRuns(ink: Ink, sysOf: (x: { layer: string; look?: string; on: readonly string[] | null }) => string | null, opt: RunOpt): RunRead {
  const first = runsOnce(ink, sysOf, opt);
  // 굵기를 모르는 두 줄도 하나로: 어느 것이 그런지는 한 번 읽어 보아야 안다
  return opt.fold === 'bare' && first.bare.length ? runsOnce(ink, sysOf, opt, first.bare).out : first.out;
}
function runsOnce(ink: Ink, sysOf: (x: { layer: string; look?: string; on: readonly string[] | null }) => string | null, opt: RunOpt, force: readonly Pairing[] = []): { out: RunRead; bare: Pairing[] } {
  const out: RunRead = { edges: [], fits: [], stray: [], twice: { n: 0, len: 0 }, folded: 0, jumps: 0, bridged: { n: 0, len: 0 }, loose: [], twins: [], led: 0, maybe: [] };
  const first = ink.strokes[0]?.a ?? ink.bends[0]?.c;
  if (!first) return { out, bare: [] };
  // 먼 좌표에서 자릿수를 잃지 않게 가까운 데로 옮겨 mm로 셈한다
  const [o, k] = [{ ...first }, ink.mm];
  const mm = (p: Vec2): Vec2 => ({ x: (p.x - o.x) * k, y: (p.y - o.y) * k });
  const drawing = (p: Vec2): Vec2 => ({ x: p.x / k + o.x, y: p.y / k + o.y });
  const own = (on: readonly string[] | null | undefined): Set<string> => new Set(on?.length ? [on[0]!] : []);
  let segs: Seg[] = [];
  const others: { p: Vec2; q: Vec2; layer: string }[] = [];
  const centres: Seg[] = [];
  for (const s of ink.strokes) {
    const sys = sysOf(s);
    const [p, q] = [mm(s.a), mm(s.b)];
    if (sys !== null && far(p, q) > 0.01) segs.push({ ...lineOf(sys, p, q, own(s.on)), dashed: s.dashed });
    else if (sys === null) {
      others.push({ p, q, layer: s.layer });
      if (s.dashed && far(p, q) > TOUCH) centres.push(lineOf('', p, q, own(s.on)));
    }
  }
  const rounds: { c: Vec2; r: number }[] = [];
  for (const b of ink.bends) {
    const sys = sysOf({ layer: b.layer, on: b.on ?? null, ...(b.look ? { look: b.look } : {}) });
    const pts = b.pts.map(mm);
    // 온 동그라미는 기호다
    if (b.full) {
      rounds.push({ c: mm(b.c), r: b.r * k });
      continue;
    }
    if (sys === null) {
      pts.slice(1).forEach((q, i) => others.push({ p: pts[i]!, q, layer: b.layer }));
      continue;
    }
    let sweep = 0;
    for (let i = 1; i < pts.length - 1; i++) ((u, v) => void (sweep += Math.atan2(cross(u, v), dot(u, v))))(sub(pts[i]!, pts[i - 1]!), sub(pts[i + 1]!, pts[i]!));
    // 펴 놓은 꺾은선은 두 끝의 반 칸씩 덜 돈다
    if (pts.length > 2) sweep *= (pts.length - 1) / (pts.length - 2);
    const len = b.r > 0 ? Math.abs(sweep) * b.r * k : pts.slice(1).reduce((n, q, i) => n + far(q, pts[i]!), 0);
    segs.push({ sys, p: pts[0]!, q: pts.at(-1)!, on: own(b.on), len, half: 0, bow: { pts, sweep, c: mm(b.c), r: b.r * k } });
  }
  if (!segs.length) return { out, bare: [] };
  const cell = Math.max(200, segs.reduce((n, s) => n + s.len, 0) / segs.length);
  const words = ink.labels.flatMap((l): Word[] => {
    const size = readSize(l.text);
    if (!size) return [];
    // 관 여럿의 굵기를 쌓아 적은 글은 어느 줄이 어느 관인지 적혀 있지 않다
    if ((l.lines ?? []).filter((t) => readSize(t)?.wide.length).length > 1) {
      out.stray.push({ text: l.text, at: { ...l.c } });
      return [];
    }
    const ring = l.corners.map(mm);
    return [{ size, text: l.text, c: mm(l.c), h: l.h * k, ring, u: ring.length > 1 ? unit(sub(ring[1]!, ring[0]!)) : { x: 1, y: 0 }, ...(l.tips?.length ? { tips: l.tips.map(mm) } : {}) }];
  });
  // 선으로 그린 지시선: 세지 않는 선이고 끝이 셀 선에 닿는다
  if (words.some((w) => !w.tips)) {
    const [find, sg0] = [leadFinder(others, Math.max(...words.map((w) => w.h)), true), gridOf(segs, cell)];
    for (const w of words) {
      const to = w.tips ? null : find(w);
      if (to && [...sg0.near(to.at, to.at)].some((s) => (s.bow ? s.bow.pts.slice(1).some((q, i) => toSeg(to.at, s.bow!.pts[i]!, q).d <= TOUCH + 0.3 * w.h) : toSeg(to.at, s.p, s.q).d <= TOUCH + 0.3 * w.h))) w.tips = [to.at];
    }
  }
  if (opt.leads !== 'no' && words.some((w) => !w.tips)) segs = unled(segs, words, cell, opt.leads === 'all', out, drawing);

  segs = unite(segs, cell, out.twice);
  let bare: Pairing[] = [];
  if (opt.fold !== 'no') ({ segs, n: out.folded, bare } = fold(segs, cell, words, centres, opt.fold, force));
  ({ segs, n: out.jumps } = unjump(segs, cell));
  segs = split(segs, cell);

  // --- 마디 -----------------------------------------------------------------------
  const tips = segs.flatMap((s) => [{ s, c: s.p }, { s, c: s.q }]);
  const set = new Union(tips.length);
  const tg = new Grid<number>(4 * TOUCH);
  tips.forEach((t, i) => tg.put(i, t.c, t.c));
  tips.forEach((t, i) => tg.near(t.c, t.c).forEach((j) => j > i && tips[j]!.s.sys === t.s.sys && far(tips[j]!.c, t.c) <= TOUCH && set.join(i, j)));
  const ids = new Map<number, number>();
  const nodes: { at: Vec2; out: { e: number; u: Vec2 }[] }[] = [];
  const nodeOf = (i: number): number => {
    const r = set.find(i);
    let n = ids.get(r);
    if (n === undefined) ids.set(r, (n = nodes.push({ at: tips[r]!.c, out: [] }) - 1));
    return n;
  };
  const edges: (Edge & { p: Vec2; q: Vec2 })[] = [];
  /** 끝에서 선으로 들어가는 방향 */
  const into = (s: Seg, end: 0 | 1): Vec2 => (s.bow ? ((b) => (end ? sub(b.at(-2)!, b.at(-1)!) : sub(b[1]!, b[0]!)))(s.bow.pts) : end ? sub(s.p, s.q) : sub(s.q, s.p));
  const push = (s: Seg, a: number, b: number): void => {
    const e = edges.push({ sys: s.sys, ends: [a, b], len: s.len, pts: (s.bow?.pts ?? [s.p, s.q]).map(drawing), on: s.on, bridge: !!s.bridge, half: s.half, sweep: s.bow?.sweep ?? 0, size: null, how: 'none', p: s.p, q: s.q }) - 1;
    const turn = s.bow && s.bow.pts.length > 2 ? s.bow.sweep / (s.bow.pts.length - 1) / 2 : 0;
    // 호의 끝의 방향은 첫 토막에서 반 칸 덜 돈 것이다
    const spin = (d: Vec2, t: number): Vec2 => unit({ x: d.x * Math.cos(t) - d.y * Math.sin(t), y: d.x * Math.sin(t) + d.y * Math.cos(t) });
    nodes[a]!.out.push({ e, u: spin(into(s, 0), -turn) });
    nodes[b]!.out.push({ e, u: spin(into(s, 1), turn) });
  };
  segs.forEach((s, i) => {
    const [a, b] = [nodeOf(2 * i), nodeOf(2 * i + 1)];
    if (a !== b || s.len > 2 * TOUCH) push(s, a, b);
  });

  // --- 틈 -------------------------------------------------------------------------
  const reach = Math.max(opt.gap, SLIP);
  const og = new Grid<{ p: Vec2; q: Vec2 }>(cell);
  for (const x of [...others, ...segs.flatMap((s) => (s.bow ? s.bow.pts.slice(1).map((q, i) => ({ p: s.bow!.pts[i]!, q })) : [s]))]) og.put(x, x.p, x.q);
  const rg = new Grid<{ c: Vec2; r: number }>(cell);
  for (const x of rounds) for (const d of [{ x: x.r, y: 0 }, { x: 0, y: x.r }]) rg.put(x, sub(x.c, d), add(x.c, d));
  const lg = new Grid<{ c: Vec2; h: number }>(cell);
  for (const l of ink.labels) ((c) => lg.put({ c, h: l.h * k }, c, c))(mm(l.c));
  const passes = (p: Vec2, q: Vec2): boolean => {
    const u = unit(sub(q, p));
    const [a, b] = [add(p, u, 0.02 * far(p, q)), add(q, u, -0.02 * far(p, q))];
    for (const x of og.near(p, q)) if (meets(a, b, x.p, x.q) && Math.abs(cross(u, unit(sub(x.q, x.p)))) > 0.05) return true;
    return [...rg.near(p, q)].some((c) => toSeg(c.c, a, b).d < c.r) || [...lg.near(p, q)].some((l) => toSeg(l.c, a, b).d < 0.7 * l.h);
  };
  const free = nodes.flatMap((n, i) => (n.out.length === 1 ? [{ i, at: n.at, sys: edges[n.out[0]!.e]!.sys, half: edges[n.out[0]!.e]!.half, u: { x: -n.out[0]!.u.x, y: -n.out[0]!.u.y } }] : []));
  // 잇지는 않아도 세 배 떨어진 데까지는 이어질 듯한 끝으로 말한다
  const wide = 3 * reach;
  const fg = new Grid<(typeof free)[number]>(wide);
  for (const f of free) fg.put(f, f.at, f.at);
  const mate = (f: (typeof free)[number], most = reach): (typeof free)[number] | null => {
    let best: (typeof free)[number] | null = null;
    for (const x of fg.near(f.at, f.at)) {
      const w = sub(x.at, f.at);
      const d = Math.hypot(w.x, w.y);
      if (x === f || x.sys !== f.sys || d > Math.max(most, 6 * Math.max(f.half, x.half)) || dot(w, f.u) <= 0 || dot(x.u, f.u) > -0.998 || Math.abs(cross(f.u, w)) > SAME + 0.01 * d) continue;
      if (!best || d < far(best.at, f.at)) best = x;
    }
    return best;
  };
  const linked = new Set<number>();
  for (const f of free) {
    const m = linked.has(f.i) ? null : mate(f);
    if (!m || linked.has(m.i) || mate(m) !== f) continue;
    const d = far(f.at, m.at);
    if (d > SLIP && !(f.half && m.half) && !passes(f.at, m.at)) continue;
    linked.add(f.i).add(m.i);
    const s = lineOf(f.sys, f.at, m.at, joined([edges[nodes[f.i]!.out[0]!.e]!.on, edges[nodes[m.i]!.out[0]!.e]!.on]), Math.min(f.half, m.half));
    push({ ...s, bridge: true }, f.i, m.i);
    out.bridged.n++;
    out.bridged.len += d;
  }
  // 앞에 같은 계통의 선이 있는데 잇지 못한 끝
  const sg = gridOf(segs, cell);
  for (const f of free) {
    if (linked.has(f.i)) continue;
    const to = add(f.at, f.u, reach);
    if ([...sg.near(f.at, to)].some((s) => s.sys === f.sys && !s.bow && far(s.p, f.at) > TOUCH && far(s.q, f.at) > TOUCH && toSeg(f.at, s.p, s.q).d > TOUCH && Math.abs(cross(f.u, unit(sub(s.q, s.p)))) > 0.05 && meets(f.at, to, s.p, s.q)) || mate(f, wide)) out.loose.push(drawing(f.at));
  }

  // --- 굵기의 글 --------------------------------------------------------------------
  const eg = new Grid<number>(cell);
  edges.forEach((e, i) => (e.sweep ? e.pts.map(mm).forEach((q, j, l) => j && eg.put(i, l[j - 1]!, q)) : eg.put(i, e.p, e.q)));
  const says = new Map<number, { size: Size; t: number }[]>();
  const says1 = (i: number, size: Size, t: number): void => ((l) => (l ? void l.push({ size, t }) : void says.set(i, [{ size, t }])))(says.get(i));
  for (const w of words) {
    if (w.tips) {
      // 지시선의 끝마다: 끝이 놓인 선. 이어지지 않은 두 선이 거의 같은 거리면 모른다
      const ok = w.tips.map((tip) => {
        const near = [...eg.near(tip, tip)].map((i) => ((e) => ({ i, ...(e.sweep ? e.pts.map(mm).reduce((m, q, j, l) => (j ? ((x) => (x.d < m.d ? x : m))(toSeg(tip, l[j - 1]!, q)) : m), { d: Infinity, t: 0.5 }) : toSeg(tip, e.p, e.q)), half: e.half }))(edges[i]!)).map((x) => ({ ...x, d: Math.max(0, x.d - x.half) })).filter((x) => x.d <= Math.max(2 * TOUCH, 0.5 * w.h)).sort((a, b) => a.d - b.d);
        const [best] = near;
        if (!best || near.some((x) => x !== best && x.d - best.d < 3 && edges[x.i]!.ends.every((n) => !edges[best.i]!.ends.includes(n)))) return false;
        says1(best.i, w.size, best.t);
        return true;
      });
      if (!ok.every(Boolean)) out.stray.push({ text: w.text, at: drawing(w.c) });
      continue;
    }
    const list: { i: number; score: number; t: number }[] = [];
    const span = 4 * w.h + WIDE[1] / 2;
    for (const i of eg.near(add(w.c, w.u, -span), add(w.c, w.u, span))) {
      const e = edges[i]!;
      if (e.sweep) continue;
      const v = unit(sub(e.q, e.p));
      const box = boxGap(w.ring, e.p, e.q);
      const gap = Math.max(0, box - e.half);
      const flat = Math.abs(cross(v, w.u)) < 0.26;
      if (gap > (flat ? 1.8 : 1.2) * w.h) continue;
      const { t } = toSeg(w.c, e.p, e.q);
      const foot = add(e.p, sub(e.q, e.p), t);
      // 글은 제 선의 위에 적는다: 선이 글의 위에 있으면 조금 멀리 본다
      const above = dot(sub(foot, w.c), { x: -w.u.y, y: w.u.x }) > 0;
      // 선의 끝을 지나 놓인 글은 그 선의 것이 아니다
      const past = flat ? Math.max(0, Math.abs(dot(sub(foot, w.c), w.u)) - 0.1 * w.h) : 0;
      if (past > far(w.ring[0]!, w.ring[1] ?? w.ring[0]!) / 2) continue;
      list.push({ i, t, score: gap + (flat ? 0 : 0.7 * w.h) + (flat && above && box > 0 ? 0.4 * w.h : 0) + past });
    }
    list.sort((a, b) => a.score - b.score);
    const [best] = list;
    // 다른 길의 선이 거의 같은 거리에 있으면 어느 것의 글인지 모른다
    const rival = best && list.find((x) => x !== best && x.score - best.score < 0.15 * w.h && edges[x.i]!.ends.every((n) => !edges[best.i]!.ends.includes(n)));
    if (!best || rival) out.stray.push({ text: w.text, at: drawing(w.c) });
    else says1(best.i, w.size, best.t);
  }
  const nameOf = (s: Size | null): string => (s ? `${s.name}\n${s.key}` : '');
  // 한 선에 굵기가 둘이면 두 글의 가운데에서 나눈다. 어디서 바뀌는지는 짐작이다
  for (const [i, l] of [...says]) {
    l.sort((a, b) => a.t - b.t);
    const e = edges[i]!;
    const cuts = l.slice(1).flatMap((x, j) => (nameOf(x.size) === nameOf(l[j]!.size) ? [] : [{ t: (x.t + l[j]!.t) / 2, next: x.size }]));
    if (!cuts.length) continue;
    const [p, q, last] = [e.p, e.q, e.ends[1]];
    nodes[last]!.out = nodes[last]!.out.filter((x) => x.e !== i);
    const u = unit(sub(q, p));
    let [at, from, id] = [p, 0, i];
    for (const [j, c] of [...cuts, null].entries()) {
      const to = c ? add(p, sub(q, p), c.t) : q;
      const n = c ? nodes.push({ at: to, out: [] }) - 1 : last;
      const piece = { ...e, ends: [j ? nodes.length - (c ? 2 : 1) : e.ends[0], n] as [number, number], len: e.len * ((c?.t ?? 1) - from), pts: [drawing(at), drawing(to)], p: at, q: to, size: j ? cuts[j - 1]!.next : l[0]!.size, how: 'guess' as How };
      if (j) id = edges.push(piece) - 1;
      else edges[i] = piece;
      if (j) nodes[piece.ends[0]]!.out.push({ e: id, u });
      nodes[n]!.out.push({ e: id, u: { x: -u.x, y: -u.y } });
      says.set(id, [{ size: piece.size!, t: 0.5 }]);
      [at, from] = [to, c?.t ?? 1];
    }
  }
  for (const [i, [x]] of says) if (edges[i]!.how === 'none') [edges[i]!.size, edges[i]!.how] = [x!.size, 'said'];

  // --- 굵기를 따라가기 ----------------------------------------------------------------
  const seen = new Set<number>();
  const chains: { list: number[]; ends: [number, number] }[] = [];
  /** 갈래가 나올 때까지 이어진 선들을 차례로 */
  const walk = (i: number, n: number): { list: number[]; end: number } => {
    const list: number[] = [];
    for (let [e, at] = [i, n]; ; ) {
      const two = nodes[at]!.out;
      if (two.length !== 2) return { list, end: at };
      const next = two[0]!.e === e ? two[1]!.e : two[0]!.e;
      if (next === e || seen.has(next)) return { list, end: at };
      seen.add(next);
      list.push(next);
      [e, at] = [next, edges[next]!.ends[0] === at ? edges[next]!.ends[1] : edges[next]!.ends[0]];
    }
  };
  edges.forEach((e, i) => {
    if (seen.has(i)) return;
    seen.add(i);
    const [a, b] = [walk(i, e.ends[0]), walk(i, e.ends[1])];
    chains.push({ list: [...a.list.reverse(), i, ...b.list], ends: [a.end, b.end] });
  });
  /** 이웃한 두 선 사이의 마디 */
  const between = (a: number, b: number): number => edges[a]!.ends.find((n) => edges[b]!.ends.includes(n))!;
  const turnAt = (n: number, a: number, b: number): number => ((x, y) => (x && y ? Math.PI - Math.abs(Math.atan2(cross(x.u, y.u), dot(x.u, y.u))) : 0))(nodes[n]!.out.find((v) => v.e === a), nodes[n]!.out.find((v) => v.e === b && (a !== b || v !== nodes[n]!.out[0])));
  const give = (list: readonly number[], size: Size, how: How): void => {
    for (const i of list) if (edges[i]!.how === 'none') [edges[i]!.size, edges[i]!.how] = [size, how];
  };
  for (const { list } of chains) {
    const known = list.flatMap((i, at) => (edges[i]!.size ? [at] : []));
    if (!known.length) continue;
    give(list.slice(0, known[0]), edges[list[known[0]!]!]!.size!, 'along');
    give(list.slice(known.at(-1)! + 1), edges[list[known.at(-1)!]!]!.size!, 'along');
    known.slice(1).forEach((b, j) => {
      const a = known[j]!;
      const [x, y] = [edges[list[a]!]!, edges[list[b]!]!];
      if (nameOf(x.size) === nameOf(y.size)) return give(list.slice(a, b), x.size!, 'along');
      // 굵기가 바뀌는 데: 두 글 사이에 곧게 이어 그린 마디가 하나뿐이면 거기다
      const joints = Array.from({ length: b - a }, (_, m) => a + m).filter((m) => turnAt(between(list[m]!, list[m + 1]!), list[m]!, list[m + 1]!) < STRAIGHT);
      const [cut, how]: [number, How] = b - a === 1 || (b - a === 2 && edges[list[a + 1]!]!.bridge) ? [a, 'along'] : joints.length === 1 ? [joints[0]!, 'along'] : [a + Math.floor((b - a - 1) / 2), 'guess'];
      give(list.slice(a, cut + 1), x.size!, how);
      give(list.slice(cut + 1, b), y.size!, how);
    });
  }
  // 갈래 너머: 곧게 이어진 쪽의 굵기를, 없으면 옆의 것을 짐작으로 물려받는다. 가까운 데부터
  let front = chains.filter((c) => edges[c.list[0]!]!.size);
  const left = new Set(chains.filter((c) => !edges[c.list[0]!]!.size));
  const chainOf = new Map(chains.flatMap((c) => c.list.map((i) => [i, c] as const)));
  while (front.length && left.size) {
    const next: typeof front = [];
    const reached = new Set(front.flatMap((c) => c.ends).flatMap((n) => nodes[n]!.out.map((x) => chainOf.get(x.e)!)).filter((c) => left.has(c)));
    const found = [...reached].map((c) => {
      const near = c.ends.flatMap((n) => {
        const mine = c.list[0] !== undefined && edges[c.list[0]]!.ends.includes(n) ? c.list[0] : c.list.at(-1)!;
        return nodes[n]!.out.flatMap((x) => (edges[x.e]!.size && !c.list.includes(x.e) ? [{ size: edges[x.e]!.size!, turn: turnAt(n, mine, x.e) }] : []));
      });
      return { c, size: near.reduce((m, x) => (x.turn < m.turn ? x : m)).size };
    });
    for (const { c, size } of found) {
      give(c.list, size, 'guess');
      left.delete(c);
      next.push(c);
    }
    front = next;
  }

  // 두 줄의 굵기를 모두 모르면 관 하나를 두 줄로 그린 것일 수 있다
  const blank = (c: Vec2, sys: string): boolean => [...eg.near(c, c)].some((i) => ((e) => e.sys === sys && !e.size && !e.sweep && toSeg(c, e.p, e.q).d <= TOUCH)(edges[i]!));
  bare = bare.filter((x) => blank(x.a, x.twin.sys) && blank(x.b, x.twin.sys));
  out.twins = bare.map(({ twin }) => ({ ...twin, pts: [drawing(twin.pts[0]), drawing(twin.pts[1])] }));

  // --- 이음쇠 ----------------------------------------------------------------------
  const sure = (l: readonly Edge[]): boolean => l.every((e) => e.how === 'said' || e.how === 'along');
  const fit = (kind: FitKind, at: Vec2, l: readonly Edge[], n = 0, pt = drawing(at)): void => void out.fits.push({ kind, sys: l[0]!.sys, at: pt, n, sizes: l.map((e) => e.size?.key ?? ''), name: l[0]!.size?.name ?? '', sure: sure(l), on: joined(l.map((e) => e.on)) });
  const round = (a: number): number => ((d) => [90, 45].find((x) => Math.abs(d - x) <= 8) ?? Math.round(d))((a * 180) / Math.PI);
  for (const e of edges) if (Math.abs(e.sweep) >= STRAIGHT) fit('elbow', e.p, [e], round(Math.abs(e.sweep)), e.pts[e.pts.length >> 1]!);
  for (const n of nodes) {
    const l = n.out;
    if (l.length < 2) continue;
    const es = l.map((x) => edges[x.e]!);
    const turn = (a: number, b: number): number => Math.PI - Math.abs(Math.atan2(cross(l[a]!.u, l[b]!.u), dot(l[a]!.u, l[b]!.u)));
    if (l.length === 2) {
      const t = turn(0, 1);
      const [a, b] = [es[0]!, es[1]!];
      if (t >= STRAIGHT) fit('elbow', n.at, [a], round(t));
      if (a.size && b.size && a.size.key !== b.size.key) fit('reducer', n.at, [a, b]);
      continue;
    }
    // 곧게 이어지는 짝들
    const main: [number, number][] = [];
    const used = new Set<number>();
    const pairs = l.flatMap((_, a) => l.slice(a + 1).map((__, j) => [a, a + 1 + j] as [number, number])).map((p) => ({ p, t: turn(...p) })).filter((x) => x.t < 2 * STRAIGHT).sort((x, y) => x.t - y.t);
    for (const { p } of pairs) if (!p.some((i) => used.has(i))) (main.push(p), p.forEach((i) => used.add(i)));
    const order = [...main.flat(), ...l.map((_, i) => i).filter((i) => !used.has(i))].map((i) => es[i]!);
    if (l.length === 3) fit(main.length ? 'tee' : 'wye', n.at, order);
    else if (l.length === 4 && main.length === 2) fit('cross', n.at, order);
    else fit('many', n.at, order, l.length);
  }
  out.edges = edges.map(({ p: _p, q: _q, ...e }) => e);
  return { out, bare };
}

/** 굵기의 글이 붙은 도면층들: 셀 도면층의 첫 짐작 */
export const guessSystems = (ink: Ink): Set<string> => sizedLayers(ink).on;
/**
 * 굵기의 글이 붙은 도면층들. 글마다 나란하고 가장 가까운 선 하나의 도면층에 한 표. 지시선으로 끌어낸 글은 가리킨 선의 도면층에.
 * doubt = 글이 붙어 있지만 지시선으로 보아 고르지 않은 도면층 가운데, 지시선이 아닌 선이 더 있거나 화살도 비스듬한 데도 없거나, 화살 없이 하나뿐인 것(810차): 관일 수 있어 판이 말한다
 */
export function sizedLayers(ink: Ink): { on: Set<string>; doubt: Set<string> } {
  const [out, doubt] = [new Set<string>(), new Set<string>()];
  const words = ink.labels.filter((l) => (l.corners.length > 1 || l.tips?.length) && readSize(l.text));
  if (!words.length || !ink.strokes.length) return { on: out, doubt };
  const size = Math.max(...words.map((w) => 4 * w.h), 1e-9);
  const g = new Grid<Ink['strokes'][number]>(size);
  // 짧은 선은 기호의 것이다
  for (const s of ink.strokes) if (far(s.a, s.b) > size / 2) g.put(s, s.a, s.b);
  const k = ink.mm;
  const mm = (p: Vec2): Vec2 => ({ x: p.x * k, y: p.y * k });
  const bows = ink.bends.flatMap((b) => (b.full || b.pts.length < 2 ? [] : [b.pts[0]!, b.pts.at(-1)!].map((p) => ({ c: mm(p), layer: b.layer }))));
  const find = leadFinder(ink.strokes.map((s) => ({ p: mm(s.a), q: mm(s.b), layer: s.layer })), (size * k) / 4, false, bows);
  const leadOf = (w: Ink['labels'][number]): Lead | null => find({ ring: w.corners.map(mm), h: w.h * k, u: unit(sub(w.corners[1]!, w.corners[0]!)) });
  /** 지시선의 끝이 놓인 선의 도면층에 */
  const led = (tip: Vec2, h: number, not = ''): boolean => {
    let best: { d: number; layer: string } | null = null;
    for (const s of g.near(tip, tip)) if (s.layer !== not) ((d) => d <= Math.max(10 / k, 0.5 * h) && (!best || d < best.d) && (best = { d, layer: s.layer }))(toSeg(tip, s.a, s.b).d);
    const to = (best as { layer: string } | null)?.layer;
    if (to !== undefined) out.add(to);
    return to !== undefined;
  };
  const drawnOn = new Set<string>();
  for (const w of words) {
    if (w.tips?.length) {
      for (const t of w.tips) led(t, w.h);
      continue;
    }
    const u = unit(sub(w.corners[1]!, w.corners[0]!));
    const drawn = leadOf(w);
    if (drawn && led({ x: drawn.at.x / k, y: drawn.at.y / k }, w.h, drawn.layer)) {
      drawnOn.add(drawn.layer);
      if (!drawn.barbs.length && !drawn.slant) doubt.add(drawn.layer);
      continue;
    }
    let best: { d: number; layer: string } | null = null;
    // 나란하지 않은 선(세로 관 옆에 가로로 적은 글)은 조금 멀리 본다. 글의 옆에 놓인 선만
    for (const s of g.near(w.corners[0]!, w.corners[1]!)) {
      const flat = Math.abs(cross(u, unit(sub(s.b, s.a)))) <= 0.26;
      const d = boxGap(w.corners, s.a, s.b);
      const score = d + (flat ? 0 : 0.7 * w.h);
      if (d <= (flat ? 1.8 : 1.2) * w.h && (!best || score < best.d)) best = { d: score, layer: s.layer };
    }
    if (best) out.add(best.layer);
  }
  const asked = [...drawnOn].filter((l) => !out.has(l));
  if (asked.length) {
    // 굵기가 아닌 글의 지시선도 지시선이다
    const leads = ink.labels.flatMap((w) => ((x) => (x ? [x] : []))(w.corners.length > 3 && !w.tips?.length ? leadOf(w) : null));
    const own = new Set(leads.flatMap((x) => [...x.path, ...x.barbs]));
    for (const l of asked) ((all) => all.length === 1 && !all[0]!.barbs.length && doubt.add(l))(leads.filter((x) => x.layer === l));
    ink.strokes.forEach((s, i) => asked.includes(s.layer) && !own.has(i) && far(s.a, s.b) > size / 2 && doubt.add(s.layer));
  }
  for (const l of out) doubt.delete(l);
  return { on: out, doubt };
}
