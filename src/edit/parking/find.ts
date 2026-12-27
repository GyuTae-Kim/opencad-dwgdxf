/**
 * 도면에 이미 그려진 주차 구획을 선에서 읽는다(PARKING — 810차). mm로만 본다. 블록 · 폴리선 · 풀린 선이 같다: 모두 선으로 본다. 기호 세기(808차)는 귀에서 선이 끝나는 꼴을 찾아, 이웃과 선을
 * 나눠 쓰는 구획에는 쓸 수 없어 따로 짓는다. 규칙은 모두 정한 것이다
 *  - 구획 = 길이와 방향이 같은 이웃한 두 가름선(3 ~ 8 m)이 한쪽 끝에서 한 줄(뒤나 앞의 선)로 이어지고, 그 사이가 1.7 ~ 4.6 m인 것
 *  - 맞댄 두 줄을 한 선으로 가른 것은 가운데 줄에서 나눠 본다. 겹쳐 그린 것은 하나다. 두 줄로 그린 가름선은 안쪽 두 선 사이가 구획이다
 *  - 가운데를 가로지르는 선이 있으면 더 작은 구획들이고, 비스듬히 가로지르는 선이 있으면 빗금 친 빈 자리다: 세지 않고 따로 준다
 *  - 줄 끝의 벽이 한쪽 선을 겸한 것은 폭이 같은 줄의 다른 구획과 같을 때만 구획이다. 다르면 남은 자리로 따로 준다
 * 일의 양: 선의 수 × 곁에 닿은 선의 수
 */
import type { Vec2 } from '../../core/model';
import { around } from './row';

export interface Drawn {
  /** 네 귀: 줄의 선 위의 둘, 그 맞은편 둘(도는 차례) */
  q: [Vec2, Vec2, Vec2, Vec2];
  w: number;
  l: number;
  /** 그린 객체들 */
  on: string[];
  /** 한쪽 선이 벽 */
  wall?: true;
  /** 길이가 줄을 따라가는 것(나란히 세우는 줄): 짧은 변으로 이웃과 이어진다 */
  flat?: true;
}
export interface FoundStalls {
  stalls: Drawn[];
  /** 빗금 친 자리 */
  hatched: Drawn[];
  /** 벽과 마지막 가름선 사이의, 폭이 다른 자리 */
  rest: Drawn[];
}
interface In {
  a: Vec2;
  b: Vec2;
  on?: string;
}

// 돌려 그린 도면에서 딱 3 m인 것이 셈의 끝자리 때문에 빠지지 않게 1 mm씩 넓힌다
const [SHORT, LONG] = [2999, 8001];
const [THIN, WIDE] = [1699, 4601];
/** 이어진 것으로 보는 거리(mm) */
const NEAR = 12;

interface Line {
  /** 한 점과 방향, 그 위의 구간 */
  o: Vec2;
  u: Vec2;
  s0: number;
  s1: number;
  /** 끊어 볼 자리들 */
  cuts: number[];
  /** 자리마다: 그 자리를 끊은 선들의 방향. null이면 그린 선의 끝 */
  by: (readonly Vec2[] | null)[];
  on: Set<string>;
  /** 이은 선의 수. 1이면 한 번에 그은 선 */
  n: number;
}
const far = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);
const at = (l: Line, s: number): Vec2 => ({ x: l.o.x + l.u.x * s, y: l.o.y + l.u.y * s });
const half = (p: Vec2, q: Vec2): Vec2 => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;

/** 한 줄에 놓여 겹치거나 닿은 선들을 하나로. 원래의 끝은 끊어 볼 자리로 남긴다 */
function joined(list: readonly In[]): Line[] {
  const bin = 0.5 * (Math.PI / 180);
  const all = Math.round(Math.PI / bin);
  const out: Line[] = [];
  const keyed = list.flatMap(({ a, b, on }) => {
    if (far(a, b) < 300) return [];
    const flip = b.y < a.y || (b.y === a.y && b.x < a.x);
    const [p, q] = flip ? [b, a] : [a, b];
    const d = far(p, q);
    const u = { x: (q.x - p.x) / d, y: (q.y - p.y) / d };
    return [{ p, q, u, t: Math.atan2(u.y, u.x), on }];
  });
  // 방향이 거의 같은 것은 같은 방향으로 본다: 먼저 나온 것의 방향을 따른다
  const dirs = new Map<number, Vec2[]>();
  const dirOf = (t: number, u: Vec2): Vec2 => {
    const k = Math.round(t / bin);
    for (const i of [k - 1, k, k + 1]) for (const v of dirs.get(((i % all) + all) % all) ?? []) if (Math.abs(cross(u, v)) < 0.0012) return v;
    dirs.set(((k % all) + all) % all, [...(dirs.get(((k % all) + all) % all) ?? []), u]);
    return u;
  };
  const groups = new Map<Vec2, { a: Vec2; b: Vec2; v: number; on?: string }[]>();
  for (const { p, q, u, t, on } of keyed) {
    const d = dirOf(t, u);
    const e = { a: p, b: q, v: cross(d, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }), on };
    ((l) => (l ? void l.push(e) : void groups.set(d, [e])))(groups.get(d));
  }
  for (const [u, all] of groups) {
    all.sort((a, b) => a.v - b.v);
    for (let i = 0; i < all.length; ) {
      const { v } = all[i]!;
      let j = i;
      while (j < all.length && all[j]!.v - v <= 4) j++;
      const o = { x: -u.y * v, y: u.x * v };
      const parts = all.slice(i, j).map((e) => ({ s0: Math.min(dot(u, e.a), dot(u, e.b)), s1: Math.max(dot(u, e.a), dot(u, e.b)), on: e.on })).sort((a, b) => a.s0 - b.s0);
      let last: Line | null = null;
      for (const p of parts) {
        if (last && p.s0 <= last.s1 + 5) {
          last.cuts.push(p.s0, p.s1);
          last.s1 = Math.max(last.s1, p.s1);
          last.n++;
          if (p.on) last.on.add(p.on);
        } else out.push((last = { o, u, s0: p.s0, s1: p.s1, cuts: [p.s0, p.s1], by: [], on: new Set(p.on ? [p.on] : []), n: 1 }));
      }
      i = j;
    }
  }
  return out;
}
/** 자리로 선을 찾는 칸. 선은 지나는 칸에만 둔다. 칸의 열쇠가 겹쳐도 부르는 쪽이 자리를 다시 보므로 답은 같다 */
export class Cells {
  private readonly map = new Map<number, number[]>();
  private seen = new Int32Array(1024);
  private turn = 0;
  constructor(private readonly size: number) {}
  private static key = (x: number, y: number): number => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) | 0;
  put(i: number, a: Vec2, b: Vec2): void {
    const { size } = this;
    if (i >= this.seen.length) this.seen = ((n) => (n.set(this.seen), n))(new Int32Array(2 * i + 2));
    const [p, q] = a.x <= b.x ? [a, b] : [b, a];
    const slope = q.x > p.x ? (q.y - p.y) / (q.x - p.x) : 0;
    const last = Math.floor(q.x / size);
    for (let x = Math.floor(p.x / size); x <= last; x++) {
      // 그 세로줄 안에서 지나는 높이
      const [y0, y1] = q.x > p.x ? [Math.max(p.x, x * size), Math.min(q.x, (x + 1) * size)].map((u) => p.y + (u - p.x) * slope) : [p.y, q.y];
      const top = Math.floor((Math.max(y0!, y1!) + 1e-3) / size);
      for (let y = Math.floor((Math.min(y0!, y1!) - 1e-3) / size); y <= top; y++) {
        const k = Cells.key(x, y);
        const had = this.map.get(k);
        if (!had) this.map.set(k, [i]);
        else if (had.at(-1) !== i) had.push(i);
      }
    }
  }
  /** 점들을 두른 네모에 */
  over(pts: readonly Vec2[]): number[] {
    const [x0, y0, x1, y1] = around(pts);
    return this.near(x0, y0, x1, y1);
  }
  /** 네모(12 mm 넓힌)에 닿을 수 있는 것들. 하나씩 한 번 */
  near(x0: number, y0: number, x1: number, y1: number): number[] {
    const { size, seen } = this;
    const now = ++this.turn;
    const out: number[] = [];
    for (let x = Math.floor((x0 - NEAR) / size); x <= Math.floor((x1 + NEAR) / size); x++)
      for (let y = Math.floor((y0 - NEAR) / size); y <= Math.floor((y1 + NEAR) / size); y++)
        for (const i of this.map.get(Cells.key(x, y)) ?? []) if (seen[i] !== now) (seen[i] = now, out.push(i));
    return out;
  }
}

export function findStalls(list: readonly In[]): FoundStalls {
  const lines = joined(list);
  const grid = new Cells(1500);
  lines.forEach((l, i) => grid.put(i, at(l, l.s0), at(l, l.s1)));
  // --- 끊어 볼 자리: 다른 선이 닿거나 지나는 데 ----------------------------------------------
  lines.forEach((l, i) => {
    if (l.s1 - l.s0 < SHORT) return;
    const hits: { s: number; u: Vec2 | null }[] = l.cuts.map((s) => ({ s, u: null }));
    for (const j of grid.over([at(l, l.s0), at(l, l.s1)])) {
      const m = lines[j]!;
      const d = cross(l.u, m.u);
      if (j === i || Math.abs(d) < 0.17) continue;
      const w = { x: m.o.x - l.o.x, y: m.o.y - l.o.y };
      const [s, t] = [cross(w, m.u) / d, cross(w, l.u) / d];
      if (s > l.s0 - NEAR && s < l.s1 + NEAR && t > m.s0 - NEAR && t < m.s1 + NEAR) hits.push({ s, u: m.u });
    }
    hits.sort((a, b) => a.s - b.s);
    [l.cuts, l.by] = [[], []];
    hits.forEach(({ s, u }, k) => {
      if (!k || s - hits[k - 1]!.s > 5) return void (l.cuts.push(s), l.by.push(u && [u]));
      const had = l.by.at(-1)!;
      l.by[l.by.length - 1] = had && u && [...had, u];
    });
  });

  // --- 가름선: 줄의 선에 한 끝이 닿은 것 -------------------------------------------------------
  /** 줄의 선마다: 닿은 자리, 어느 쪽으로 뻗는지, 맞은편 끝 */
  interface Rib {
    s: number;
    side: 1 | -1;
    p: Vec2;
    q: Vec2;
    long: number;
    /** 줄의 선과 이루는 방향 */
    f: Vec2;
    line: number;
  }
  const ribs = new Map<number, Rib[]>();
  lines.forEach((l, i) => {
    if (l.s1 - l.s0 < SHORT) return;
    for (let a = 0; a < l.cuts.length; a++)
      for (let b = a + 1; b < l.cuts.length && l.cuts[b]! - l.cuts[a]! <= LONG; b++) {
        const long = l.cuts[b]! - l.cuts[a]!;
        if (long < SHORT) continue;
        for (const [s, t, end] of [[l.cuts[a]!, l.cuts[b]!, l.by[b]!], [l.cuts[b]!, l.cuts[a]!, l.by[a]!]] as const) {
          const [p, q] = [at(l, s), at(l, t)];
          for (const j of grid.near(p.x, p.y, p.x, p.y)) {
            const m = lines[j]!;
            if (j === i || m.s1 - m.s0 < THIN || Math.abs(cross(l.u, m.u)) < 0.3) continue;
            const w = { x: p.x - m.o.x, y: p.y - m.o.y };
            if (Math.abs(cross(m.u, w)) > NEAR) continue;
            const pos = dot(m.u, w);
            if (pos < m.s0 - NEAR || pos > m.s1 + NEAR) continue;
            // 맞은편 끝은 그린 선의 끝이거나 줄의 선과 나란한 선이 지나는 데다. 맞은편 칸의 빗금이 닿은 데에서 끊으면 줄을 넘어간 긴 구획이 된다(815차)
            if (end?.every((v) => Math.abs(cross(m.u, v)) > 0.02)) continue;
            const f = { x: (q.x - p.x) / long, y: (q.y - p.y) / long };
            ((o) => (o ? void o.push({ s: pos, side: cross(m.u, f) > 0 ? 1 : -1, p, q, long, f, line: i }) : void ribs.set(j, [{ s: pos, side: cross(m.u, f) > 0 ? 1 : -1, p, q, long, f, line: i }])))(ribs.get(j));
          }
        }
      }
  });

  // --- 이웃한 둘 ----------------------------------------------------------------------------
  const made: (Drawn & { size: number; cells: number; loose: boolean; bad: 'split' | 'hatch' | null; kind: 'stall' | 'wall' | 'rest' })[] = [];
  const judge = (q: Drawn['q'], w: number, long: number): 'split' | 'hatch' | null => {
    const e = { x: (q[1].x - q[0].x) / far(q[0], q[1]), y: (q[1].y - q[0].y) / far(q[0], q[1]) };
    const f = { x: (q[3].x - q[0].x) / long, y: (q[3].y - q[0].y) / long };
    const area = cross(e, f);
    const along = far(q[0], q[1]);
    let hatch = false;
    for (const i of grid.over(q)) {
      const l = lines[i]!;
      if (Math.abs(cross(l.u, f)) < 0.17) continue;
      // 네모의 좌표로: 폭 쪽 0 ~ 1, 길이 쪽 0 ~ 1
      const to = (p: Vec2): Vec2 => ((d) => ({ x: cross(d, f) / area / along, y: cross(e, d) / area / long }))({ x: p.x - q[0].x, y: p.y - q[0].y });
      const [a, b] = [to(at(l, l.s0)), to(at(l, l.s1))];
      let [t0, t1] = [0, 1];
      for (const [p, d, lo, hi] of [[a.x, b.x - a.x, 0.03, 0.97], [a.y, b.y - a.y, 0.03, 0.97]] as const) {
        if (Math.abs(d) < 1e-9) {
          if (p < lo || p > hi) t1 = -1;
          continue;
        }
        const [m, n] = [(lo - p) / d, (hi - p) / d];
        [t0, t1] = [Math.max(t0, Math.min(m, n)), Math.min(t1, Math.max(m, n))];
      }
      if (t1 <= t0) continue;
      const own = (t1 - t0) * (l.s1 - l.s0);
      const mid = a.y + (b.y - a.y) * ((t0 + t1) / 2);
      if (Math.abs(cross(l.u, e)) < 0.17) {
        if (own > 0.85 * along && mid > 0.24 && mid < 0.76) return 'split';
        // 뒤에서 앞까지 비스듬히 지나는 선도: 빗금 친 두 칸의 대각선을 가름선으로 본 네모는 그 사이의 곧은 가름선이 지난다(811차)
      } else if (own > 0.8 * w || (t1 - t0) * Math.abs(b.y - a.y) > 0.85) hatch = true;
    }
    return hatch ? 'hatch' : null;
  };
  for (const [j, all] of ribs) {
    const m = lines[j]!;
    const groups = new Map<string, Rib[]>();
    for (const r of all) {
      const t = Math.round(Math.atan2(cross(m.u, r.f), dot(m.u, r.f)) / 0.01);
      const k = `${r.side}|${t}|${Math.round(r.long / 40)}`;
      // 금에 걸친 것은 이웃 묶음과 함께
      const had = [k, ...[-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => `${r.side}|${t + a}|${Math.round(r.long / 40) + b}`))].find((x) => groups.get(x)?.some((o) => Math.abs(o.long - r.long) <= 20 && Math.abs(cross(o.f, r.f)) < 0.006));
      ((l) => (l ? void l.push(r) : void groups.set(k, [r])))(groups.get(had ?? k));
    }
    for (const g of groups.values()) {
      g.sort((a, b) => a.s - b.s);
      // 한 자리에 여럿이면(곁을 스친 딴 선이 한 번 더 끊은 것) 이웃들과 길이가 가장 가까운 것
      const common = [...g].sort((a, b) => a.long - b.long)[g.length >> 1]!.long;
      const own: Rib[] = [];
      g.forEach((r, i) => {
        if (!i || r.s - g[i - 1]!.s > 5) own.push(r);
        else if (Math.abs(r.long - common) < Math.abs(own.at(-1)!.long - common)) own[own.length - 1] = r;
      });
      const wide = (a: Rib, b: { s: number }): number => Math.abs((b.s - a.s) * cross(m.u, a.f));
      const widths: number[] = [];
      const put = (a: Rib, p2: Vec2, q2: Vec2, w: number, on: Iterable<string>, kind: 'stall' | 'wall' | 'rest', cells: number, ends: readonly Rib[]): void => {
        const q: Drawn['q'] = [a.p, p2, q2, a.q];
        made.push({ q, w, l: a.long, on: [...on], size: own.length, cells, loose: ends.some((r) => ((n) => [r.p, r.q].some((c) => ((v) => v > n.s0 + NEAR && v < n.s1 - NEAR)(dot(n.u, c))))(lines[r.line]!)), bad: judge(q, w, a.long), kind });
      };
      /** 이 줄에서 폭이 구획다운 칸의 수 */
      const cells = own.slice(1).filter((b, i) => ((w) => w >= THIN && w <= WIDE)(wide(own[i]!, b))).length;
      for (let i = 1; i < own.length; i++) {
        const [a, b] = [own[i - 1]!, own[i]!];
        const w = wide(a, b);
        if (w < THIN || w > WIDE) continue;
        widths.push(w);
        put(a, b.p, b.q, w, new Set([...lines[a.line]!.on, ...lines[b.line]!.on]), 'stall', cells, [a, b]);
      }
      if (!widths.length) continue;
      const usual = [...widths].sort((a, b) => a - b)[widths.length >> 1]!;
      // 줄의 두 끝에서 벽까지
      for (const [a, way] of [[own[0]!, -1], [own.at(-1)!, 1]] as const) {
        let best: { w: number; p: Vec2; q: Vec2; on: Set<string> } | null = null;
        for (const i of grid.over([a.p, a.q, { x: a.p.x + way * m.u.x * WIDE, y: a.p.y + way * m.u.y * WIDE }])) {
          const l = lines[i]!;
          if (i === a.line || l.s1 - l.s0 < 0.95 * a.long || Math.abs(cross(l.u, a.f)) > 0.006) continue;
          // 줄의 선을 그 벽까지 이은 자리
          const d = cross(m.u, l.u);
          const s = cross({ x: l.o.x - m.o.x, y: l.o.y - m.o.y }, l.u) / d;
          const w = Math.abs((s - a.s) * cross(m.u, a.f));
          if ((s - a.s) * way <= 0 || w < THIN || w > WIDE || s < m.s0 - NEAR || s > m.s1 + NEAR) continue;
          const p = at(m, s);
          const q = { x: p.x + a.f.x * a.long, y: p.y + a.f.y * a.long };
          const [t0, t1] = [dot(l.u, p), dot(l.u, q)].sort((x, y) => x - y) as [number, number];
          if (l.s0 > t0 + 0.05 * a.long || l.s1 < t1 - 0.05 * a.long) continue;
          if (!best || w < best.w) best = { w, p, q, on: l.on };
        }
        if (best) put(a, best.p, best.q, best.w, new Set([...lines[a.line]!.on]), Math.abs(best.w - usual) <= 0.02 * usual ? 'wall' : 'rest', cells, [a]);
      }
    }
  }

  // --- 겹친 것은 하나로 -------------------------------------------------------------------------
  const mid = (d: Drawn): Vec2 => ({ x: (d.q[0].x + d.q[2].x) / 2, y: (d.q[0].y + d.q[2].y) / 2 });
  /**
   * 세 변을 나눠 쓰는 둘 가운데 큰 것은, 가름선이 그 끝을 지나 이어지고 작은 것의 줄에 칸이 더 많으면 구획이 아니다(815차): 짧은 칸의 맞댄 두 줄에서 맞은편 칸의 가로줄까지 늘어난 것, 옆의 기둥 자리까지 넓어진 것.
   * 끝이 거기서 그친 가름선(한 줄에 섞인 긴 구획)과, 칸의 수가 같은 것(칸마다 가로지른 멈춤선)은 전처럼 큰 것이다
   */
  const spots = new Cells(3000);
  made.forEach((d, i) => ((c) => spots.put(i, c, c))(mid(d)));
  /**
   * 맞은편 줄이 통째로 가로줄로 채워진 것(816차): 줄의 선 너머로 고른 사이의 나란한 선이 둘 넘게 이어지면, 그 하나를 끝으로 삼은 것은 구획이 아니라 줄을 넘어간 것이다.
   * 맞댄 두 줄의 칸마다 뒤에서 같은 거리에 멈춤선을 그은 것도 같다: 맞은편 칸의 멈춤선을 끝으로 삼으면, 안에 줄의 선과 제 멈춤선이 같은 사이로 놓인다
   */
  const laddered = (d: Drawn): boolean =>
    ([[0, 1, 3, 2], [3, 2, 0, 1]] as const).some(([a, b, c, e]) => {
      const [m, n] = [half(d.q[a], d.q[b]), half(d.q[c], d.q[e])];
      const f = { x: (m.x - n.x) / d.l, y: (m.y - n.y) / d.l };
      const side = { x: d.q[b].x - d.q[a].x, y: d.q[b].y - d.q[a].y };
      const reach = 0.5 * d.l;
      // 끝의 선에서 바깥이 +
      const hits = grid.over([{ x: m.x - f.x * reach, y: m.y - f.y * reach }, { x: m.x + f.x * reach, y: m.y + f.y * reach }]).flatMap((i) => {
        const l = lines[i]!;
        const k = cross(f, l.u);
        if (Math.abs(cross(side, l.u)) > 0.02 * far(d.q[a], d.q[b]) || Math.abs(k) < 0.17) return [];
        const w = { x: l.o.x - m.x, y: l.o.y - m.y };
        const [s, t] = [cross(w, l.u) / k, cross(w, f) / k];
        // 맞은편 끝과 그 너머의 선은 이 끝의 것이 아니다
        return t > l.s0 && t < l.s1 && Math.abs(s) < reach ? [{ s, one: l.n === 1 }] : [];
      }).sort((x, y) => x.s - y.s);
      const [near, next] = hits.filter((h) => h.s < -5).reverse();
      const [g, two] = hits.flatMap((h) => (h.s > 5 ? [h.s] : []));
      // 끝의 선만 한 번에 그었고 안의 선은 칸마다 그은 것이면, 끝이 줄의 선이고 안의 것은 멈춤선이다
      if (!near || (!near.one && hits.some((h) => h.one && Math.abs(h.s) <= 5))) return false;
      const inner = near.s;
      const even = (x: number, y: number | undefined): boolean => y !== undefined && Math.abs(y - 2 * x) <= Math.max(NEAR, 0.05 * Math.abs(x));
      return (g !== undefined && even(g, two) && -inner <= 1.05 * g) || (even(inner, next?.s) && !(g! <= -1.05 * inner));
    });
  const more = made.filter((d) => {
    if (!d.loose || d.bad === 'split') return true;
    if (laddered(d)) return false;
    const c = mid(d);
    return !spots.near(c.x - WIDE / 2, c.y - WIDE / 2, c.x + WIDE / 2, c.y + WIDE / 2).some((i) => {
      const o = made[i]!;
      if (o.kind !== 'stall' || o.cells <= d.cells || o.w * o.l > 0.99 * d.w * d.l) return false;
      const apart = o.q.filter((p) => !d.q.some((v) => far(p, v) <= 2 * NEAR));
      return apart.length === 2 && apart.every((p) => d.q.some((a, k) => ((b, len) => Math.abs(cross(b, { x: p.x - a.x, y: p.y - a.y })) <= NEAR * len && ((t) => t > 0 && t < len * len)(dot(b, { x: p.x - a.x, y: p.y - a.y })))({ x: d.q[(k + 1) % 4]!.x - a.x, y: d.q[(k + 1) % 4]!.y - a.y }, far(a, d.q[(k + 1) % 4]!))));
    });
  });
  // 벽보다 가름선인 것, 가름선이 셋 넘게 이어진 줄의 것, 빗금 친 것끼리는 줄에 칸이 많은 것(나란한 두 칸의 대각선도 가름선처럼 보인다 — 815차), 넓은 것(안에 그린 차의 겉선은 더 작다), 길쭉한 것(비스듬한 줄은 줄의 선을 가름선으로 보아도 네모가 된다)의 차례로 믿는다
  const rank = { stall: 0, wall: 1, rest: 2 };
  more.sort((a, b) => rank[a.kind] - rank[b.kind] || +!!a.bad - +!!b.bad || Math.min(b.size, 3) - Math.min(a.size, 3) || (a.bad && b.bad ? b.cells - a.cells : 0) || b.w * b.l - a.w * a.l);
  const out: FoundStalls = { stalls: [], hatched: [], rest: [] };
  const placed = new Cells(3000);
  const kept: Drawn[] = [];
  /** 넓이가 같은데 더 길쭉한 것 */
  const slimmer = (a: Drawn, b: Drawn): boolean => Math.abs(a.w * a.l - b.w * b.l) < 0.01 * b.w * b.l && a.l / a.w > 1.01 * (b.l / b.w);
  const kinds: { bad: 'hatch' | null; kind: 'stall' | 'wall' | 'rest'; size: number; cells: number }[] = [];
  for (const { size, cells, loose: _, bad, kind, ...d } of more) {
    if (bad === 'split') continue;
    const c = mid(d);
    const reach = 0.5 * LONG;
    const hits = placed.near(c.x - reach, c.y - reach, c.x + reach, c.y + reach).filter((i) => ((o) => far(mid(o), c) < 0.45 * Math.min(o.w, d.w) || inQuad(o.q, c) || inQuad(d.q, mid(o)))(kept[i]!));
    // 빗금 친 자리는 이미 둔 칸에 걸치지 않는다: 기둥을 사이에 둔 두 칸의 대각선이 그 사이에 또 한 칸을 지어 보인다(815차)
    if (bad && !hits.length && placed.near(c.x - reach, c.y - reach, c.x + reach, c.y + reach).some((i) => [0, 1, 2, 3].some((k) => inQuad(kept[i]!.q, half(c, d.q[k]!)) || inQuad(d.q, half(mid(kept[i]!), kept[i]!.q[k]!))))) continue;
    if (hits.length) {
      const [i] = hits;
      if ((hits.length === 1 && kinds[i!]!.kind === kind && Math.min(kinds[i!]!.size, 3) === Math.min(size, 3) && (!bad || kinds[i!]!.cells <= cells) && slimmer(d, kept[i!]!)) || (hits.length === 1 && kind !== 'stall' && kinds[i!]!.size === 2 && kept[i!]!.w * kept[i!]!.l < 0.85 * d.w * d.l)) [kept[i!], kinds[i!]] = [d, { bad, kind, size, cells }];
      continue;
    }
    placed.put(kept.push(d) - 1, c, c);
    kinds.push({ bad, kind, size, cells });
  }
  /** 그만큼 옮긴 데에 같은 크기의 이웃이 있는지 */
  const has = (d: Drawn, k: 1 | 3): boolean => {
    const [c, v] = [mid(d), { x: d.q[k].x - d.q[0].x, y: d.q[k].y - d.q[0].y }];
    return [1, -1].some((s) => placed.near(c.x + s * v.x - WIDE, c.y + s * v.y - WIDE, c.x + s * v.x + WIDE, c.y + s * v.y + WIDE).some((i) => far(mid(kept[i]!), { x: c.x + s * v.x, y: c.y + s * v.y }) < 0.25 * d.w));
  };
  kept.forEach((d, i) => {
    const { bad, kind, size } = kinds[i]!;
    if (size === 2 && !has(d, 1) && has(d, 3)) d.flat = true;
    if (bad) out.hatched.push(d);
    else if (kind === 'rest') out.rest.push(d);
    else out.stalls.push(kind === 'wall' ? { ...d, wall: true } : d);
  });
  return out;
}
/** 볼록한 네모 안인지 */
export function inQuad(q: readonly Vec2[], p: Vec2): boolean {
  let sign = 0;
  for (let i = 0; i < q.length; i++) {
    const [a, b] = [q[i]!, q[(i + 1) % q.length]!];
    const v = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (!v) continue;
    if (sign && Math.sign(v) !== sign) return false;
    sign = Math.sign(v);
  }
  return true;
}
