/**
 * 구조 평면에서 보와 기둥 읽기(FRAMEQTY — 815차). mm로만 본다. AutoCAD에 같은 기능이 없어 모두 정한 것이다
 *  - 기둥 = 닫힌 꼴(폴리선 · 네 선 · 동그라미 · 채운 해치) 가운데 기둥의 부호가 가리키는 것. 같은 도면층에 같은 크기로 그린 나머지도 기둥이지만 부호가 없다
 *  - 보 = 부호의 글과 나란하고 사이가 일람표의 폭과 같은 두 줄. 나란하지 않은 것(세로 보의 곁에 가로로 적은 글)은 그만큼 멀리 있는 것으로 견준다. 그 폭의 두 줄이 없거나 둘 이상이 똑같이 가까우면 고르지 않는다
 *  - 보 하나는 받치는 데에서 받치는 데까지다: 기둥, 먼저 지나가는 다른 보, 두 줄이 함께 닿은 선(벽이나 부호 없는 보). 안목 길이는 받치는 것의 겉에서 겉까지를 보의 가운데 줄에서 잰다
 *  - 기둥 없이 두 보가 엇갈리면 하나만 지나간다: 끊기지 않고 그린 것, 큰 보(G), 춤이 큰 것, 폭이 넓은 것, 부호의 차례가 앞인 것의 차례다. 만나는 데를 한 번만 세려는 것이다
 *  - 슬래브 = 네 쪽(그 평면에서 가장 길게 놓인 보의 방향과 그 직각)으로 나아가 모두 보나 기둥이나 벽을 만나는 칸. 뚫린 데는 도면의 선만으로 모르니 사람이 고친다
 * 일의 양: 보마다 그 줄의 선과, 그 줄에 걸친 기둥과 보. 선은 칸으로 나눠 찾는다
 */
import type { Vec2 } from '../../core/model';
import { Grid, boxGap, cross, dot, far, mid, sub, unit } from '../runs/plane';
import type { Size } from './words';

export interface Line {
  a: Vec2;
  b: Vec2;
  layer: string;
  /** 그 객체까지의 길. 외부 참조 안이라 모르면 null */
  on: string | null;
}
export interface Ring {
  pts: Vec2[];
  round: boolean;
  layer: string;
  on: string[];
}
export interface Sign {
  /** 부른 쪽의 차례 */
  id: number;
  name: string;
  c: Vec2;
  h: number;
  /** 글을 두른 네모. 없으면 빈 것 */
  ring: readonly Vec2[];
  dir: number;
  tips: readonly Vec2[];
  size: Size | null;
}
export type Stop = { k: 'column'; i: number } | { k: 'beam'; i: number } | { k: 'line' | 'tip' };
export type Bad = 'lines' | 'wide' | 'many' | 'open' | 'shape' | 'sizes' | 'twin';
export interface Beam {
  sign: number;
  name: string;
  /** 가운데 줄의 한 점과 방향, 폭 */
  o: Vec2;
  u: Vec2;
  b: number;
  d: number;
  /** 두 끝: 가운데 줄에서의 자리와, 폭을 따라 얼마나 들쭉날쭉한지(t, s) */
  ends: [End, End];
  /** 안목 길이, 위에서 본 넓이, 심에서 심까지 */
  clear: number;
  area: number;
  axis: number;
  /** 두 옆(t = −, +): 받치는 것 사이의 길이와, 거기 닿은 보들, 슬래브가 닿는 길이 */
  sides: [Side, Side];
  on: Set<string>;
}
export interface End {
  s: number;
  stop: Stop;
  /** 폭을 따라 끝이 놓인 자리들 */
  edge: { t: number; s: number }[];
  /** 받치는 것의 심 */
  heart: number;
}
export interface Side {
  long: number;
  /** 이 옆에 끝이 닿는 보: 차례와 닿은 길이, 그 자리에 슬래브가 있는지 */
  met: { i: number; long: number; from: number; to: number }[];
  /** 보가 닿은 데를 뺀 나머지에서 슬래브가 닿는 길이 */
  slab: number;
  /** 그 나머지의 토막마다(818차 — slab/tops.ts) */
  spans: { from: number; to: number; slab: boolean }[];
}
export interface Column {
  sign: number;
  name: string;
  ring: Vec2[];
  c: Vec2;
  round: boolean;
  /** 잰 크기: 긴 쪽부터가 아니라 도면의 가로에 가까운 변부터 */
  b: number;
  d: number;
  area: number;
  girth: number;
  /** 닿은 보: 차례와 닿은 겉의 길이 */
  met: { i: number; long: number }[];
  /** 보가 닿은 데를 뺀 둘레에서 슬래브가 닿는 길이 */
  slab: number;
  /** 그 둘레의 토막마다(818차) */
  faces: { a: Vec2; b: Vec2; slab: boolean }[];
  on: string[];
}
export interface PlanRead {
  beams: Beam[];
  columns: Column[];
  /** 부호가 없는 기둥 */
  bare: { c: Vec2; on: string[] }[];
  /** 세지 않은 부호와 까닭. was = 잰 폭이나 크기 */
  bad: { sign: number; why: Bad; at: Vec2; was: string }[];
  /** 부호가 없는 보: 부호를 단 보의 줄에 이어진 칸과, 보의 도면층에 보의 폭으로 놓인 두 줄 */
  gaps: { at: Vec2; long: number; u: Vec2; b: number }[];
}

/** 이어진 것으로 보는 거리와, 기둥에서 떨어져 끊긴 선을 기둥에 닿은 것으로 보는 거리(mm) */
const [TOUCH, REACH] = [5, 50];
/** 슬래브가 있는지 보는 자리: 보의 옆에서 이만큼 들어간 데. 보보다 넓은 기둥이 비켜 나온 만큼은 넘어야 한다 */
const IN = 317;
/** 옆에 붙는 보의 입은 이만큼까지 */
const MOUTH = 600;
/** 보와 나란하지 않은 글은 글자 높이의 이만큼 더 멀리 있는 것으로 본다 */
const ASKEW = 1.5;
const at = (o: Vec2, u: Vec2, s: number, t = 0): Vec2 => ({ x: o.x + u.x * s - u.y * t, y: o.y + u.y * s + u.x * t });
export const areaOf = (p: readonly Vec2[]): number => Math.abs(p.reduce((n, a, i) => n + cross(a, p[(i + 1) % p.length]!), 0)) / 2;
const heartOf = (p: readonly Vec2[]): Vec2 => {
  let [x, y, n] = [0, 0, 0];
  const o = p[0]!;
  for (let i = 1; i < p.length - 1; i++) ((a, b) => ((k) => ([x, y, n] = [x + (k * (a.x + b.x)) / 3, y + (k * (a.y + b.y)) / 3, n + k]))(cross(a, b)))(sub(p[i]!, o), sub(p[i + 1]!, o));
  return n ? { x: o.x + x / n, y: o.y + y / n } : o;
};
export function within(p: Vec2, ring: readonly Vec2[]): boolean {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i]!, ring[j]!];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on;
  }
  return on;
}

/** 네 선으로 그린 네모를 기둥의 꼴로. 닫힌 폴리선의 변도 여기로 온다 */
export function boxesOf(lines: readonly Line[], most = 4000): Ring[] {
  const short = lines.filter((l) => ((d) => d >= 150 && d <= most)(far(l.a, l.b)));
  const grid = new Grid<{ l: Line; p: Vec2; q: Vec2 }>(500);
  for (const l of short) for (const [p, q] of [[l.a, l.b], [l.b, l.a]] as const) grid.put({ l, p, q }, p, p);
  const out: Ring[] = [];
  const seen = new Grid<{ c: Vec2; round: number }>(500);
  for (const l of short) {
    // 왼쪽으로 세 번 꺾어 돌아온다
    const next = (p: Vec2, u: Vec2): { l: Line; p: Vec2; q: Vec2 }[] => [...grid.near(p, p)].filter((x) => far(x.p, p) <= TOUCH && ((v) => cross(u, v) > 0.9998 && Math.abs(dot(u, v)) < 0.018)(unit(sub(x.q, x.p))));
    for (const [a, b] of [[l.a, l.b], [l.b, l.a]] as const)
      for (const m of next(b, unit(sub(b, a))))
        for (const n of next(m.q, unit(sub(m.q, m.p))))
          for (const e of next(n.q, unit(sub(n.q, n.p)))) {
            if (far(e.q, a) > TOUCH) continue;
            const pts = [a, b, m.q, n.q];
            const c = mid(a, m.q);
            // 한 네모를 네 변에서 찾는다. 자리와 둘레를 허용 안에서 견준다
            const round = far(a, b) + far(b, m.q);
            if ([...seen.near(c, c)].some((x) => far(x.c, c) <= 2 * TOUCH && Math.abs(x.round - round) <= 4 * TOUCH)) continue;
            seen.put({ c, round }, c, c);
            out.push({ pts, round: false, layer: l.layer, on: [...new Set([l, m.l, n.l, e.l].flatMap((x) => (x.on ? [x.on] : [])))] });
          }
  }
  return out;
}

/** 한 줄에 놓인 토막들: 합친 구간들 */
type Runs = [number, number][];
const joined = (l: Runs, tol = TOUCH): Runs => {
  const out: Runs = [];
  for (const [a, b] of l.sort((p, q) => p[0] - q[0])) ((last) => (last && a <= last[1] + tol ? void (last[1] = Math.max(last[1], b)) : void out.push([a, b])))(out.at(-1));
  return out;
};
const has = (l: Runs, a: number, b = a, tol = TOUCH): boolean => l.some(([x, y]) => x <= a + tol && y >= b - tol);

/** 두 줄 하나: 부호가 다른 칸들이 한 줄에 이어질 수 있다 */
interface Strip {
  o: Vec2;
  u: Vec2;
  b: number;
  /** 두 변의 토막들과 그 합 */
  runs: [Runs, Runs];
  both: Runs;
  signs: { id: number; name: string; d: number; s: number }[];
  layers: Set<string>;
  on: Set<string>;
}
/** a ~ b의 열에 일곱 넘게 이어졌는지. 옆에 붙은 보의 입은 끊겨 있다 */
const mostly = (l: Runs, a: number, b: number): boolean => l.reduce((n, [x, y]) => n + Math.max(0, Math.min(y, b) - Math.max(x, a)), 0) >= 0.7 * (b - a);
interface Hit {
  a: number;
  b: number;
  stop: Stop;
}

/** widths = 일람표에 있는 보의 폭들: 부호가 없는 보를 찾는 데 쓴다. foot = 기초를 읽는다(SLABQTY — 817차): 독립기초를 기둥으로, 줄기초를 보로 준 것. 꼴이 기둥보다 크고, 기둥 없이 ㄱ자로 꺾인 귀가 있다 */
export function readPlan(signs: readonly { sign: Sign; kind: 'beam' | 'column'; size: Size | null }[], lines: readonly Line[], rings: readonly Ring[], widths: readonly number[] = [], foot = false): PlanRead {
  const out: PlanRead = { beams: [], columns: [], bare: [], bad: [], gaps: [] };
  const bad = (sign: number, why: Bad, p: Vec2, was = ''): void => void (sign >= 0 && out.bad.push({ sign, why, at: p, was }));

  // --- 기둥 -----------------------------------------------------------------------------
  const shapes = rings.filter((r) => ((a) => a > 20_000 && a < (foot ? 2.5e8 : 1.6e7))(areaOf(r.pts)));
  const spots = new Grid<number>(4000);
  shapes.forEach((r, i) => ((b) => spots.put(i, { x: b[0], y: b[1] }, { x: b[2], y: b[3] }))(boundOf(r.pts)));
  const owner = new Map<number, { sign: Sign; size: Size | null }>();
  const gone = new Set<number>();
  for (const { sign, kind, size } of signs) {
    if (kind !== 'column') continue;
    const from = sign.tips.length ? sign.tips : [sign.c];
    for (const p of from) {
      const gap = (i: number): number => (within(p, shapes[i]!.pts) ? 0 : sign.tips.length ? edgeGap(p, shapes[i]!.pts) : shapes[i]!.pts.reduce((m, q, k, l) => Math.min(m, sign.ring.length ? boxGap(sign.ring, q, l[(k + 1) % l.length]!) : edgeGap(sign.c, l)), Infinity));
      const r = 3 * sign.h + 300;
      const near = [...spots.near(p, p)].map((i) => ({ i, d: gap(i), fits: fits(shapes[i]!, size) })).filter((x) => x.d <= r).sort((x, y) => +y.fits - +x.fits || x.d - y.d);
      // 기초의 부호는 대개 테두리 안에 적는다: 제 테두리의 크기가 다르면 곁의 크기가 맞는 기초로 가지 않고 다르다고 말한다
      const mine = foot && size ? near.filter((x) => !x.d && ((k) => k > 0.25 && k < 4)(areaOf(shapes[x.i]!.pts) / ('dia' in size ? (Math.PI / 4) * size.dia ** 2 : size.b * size.d))) : [];
      if (mine.length && !mine.some((x) => x.fits)) {
        bad(sign.id, 'sizes', sign.c, girthText(shapes[mine[0]!.i]!));
        continue;
      }
      const [one, two] = near;
      if (!one) bad(sign.id, 'shape', sign.c);
      // 기초의 부호가 한 테두리의 안에만 놓였으면 그것이다(835차): 겹치거나 맞닿은 기초에서 글의 끝이 옆 기초의 테두리에 닿으면 어느 것인지 모른다고 했다
      else if (two && two.fits === one.fits && two.d < one.d * 1.5 + 0.3 * sign.h && !(foot && within(p, shapes[one.i]!.pts) && !within(p, shapes[two.i]!.pts)) && far(heartOf(shapes[one.i]!.pts), heartOf(shapes[two.i]!.pts)) > 50) bad(sign.id, 'many', sign.c);
      else if (size && !one.fits) bad(sign.id, 'sizes', sign.c, girthText(shapes[one.i]!));
      else if (owner.has(one.i) || gone.has(one.i)) {
        // 한 기둥에 부호가 둘: 같은 이름이면 두 번 적은 것이다
        const had = owner.get(one.i);
        if (had && had.sign.name === sign.name) continue;
        gone.add(one.i);
        owner.delete(one.i);
        if (had) bad(had.sign.id, 'twin', had.sign.c);
        bad(sign.id, 'twin', sign.c);
      } else owner.set(one.i, { sign, size });
    }
  }
  const like = [...new Set([...owner.keys(), ...gone])].map((i) => shapes[i]!);
  const posts: { ring: Ring; c: Vec2 }[] = [];
  // 부호를 단 것부터: 겹쳐 그린 꼴(테두리와 해치)은 하나다
  for (const i of shapes.map((_, k) => k).sort((a, b) => +owner.has(b) - +owner.has(a))) {
    const ring = shapes[i]!;
    const own = owner.has(i);
    if (!own && !like.some((l) => l.layer === ring.layer && l.round === ring.round && Math.abs(areaOf(l.pts) - areaOf(ring.pts)) < 0.02 * areaOf(l.pts))) continue;
    const c = heartOf(ring.pts);
    const twin = posts.findIndex((p) => far(p.c, c) < 50);
    if (twin >= 0) {
      // 테두리와 해치에 서로 다른 부호가 이어졌으면 어느 것인지 모른다
      const [x, y] = [out.columns.findIndex((k) => k.ring === posts[twin]!.ring.pts), owner.get(i)];
      if (x >= 0 && y && y.sign.name !== out.columns[x]!.name) (bad(out.columns[x]!.sign, 'twin', c), bad(y.sign.id, 'twin', c), out.columns.splice(x, 1));
      continue;
    }
    posts.push({ ring, c });
    const had = owner.get(i);
    if (!had) {
      out.bare.push({ c, on: ring.on });
      continue;
    }
    const [b, d] = spanOf(ring);
    out.columns.push({ sign: had.sign.id, name: had.sign.name, ring: ring.pts, c, round: ring.round, b, d, area: areaOf(ring.pts) * roundUp(ring)[0], girth: girthOf(ring.pts) * roundUp(ring)[1], met: [], slab: 0, faces: [], on: ring.on });
  }
  // --- 보의 두 줄 -------------------------------------------------------------------------
  const grid = new Grid<number>(2000);
  lines.forEach((l, i) => grid.put(i, l.a, l.b));
  // 기둥의 변은 보의 변이 아니다: 축선과 짝지으면 보의 폭이 된다
  const posted = new Set(posts.flatMap((p) => p.ring.on));
  const loose = new Grid<number>(2000);
  const isPost = (l: Line): boolean => !!l.on && posted.has(l.on);
  /** 기초가 아닌 닫힌 꼴들: 줄기초 안의 기둥은 폭이 같으면 그 변이 줄기초의 변과 한 줄이다(828차) */
  const cores = new Map(foot ? shapes.filter((r) => !r.round && !r.on.some((o) => posted.has(o))).flatMap((r) => r.on.map((o) => [o, r.pts] as const)) : []);
  // 줄기초의 변이 끝난 귀에서 곧게 이어진 독립기초의 변은 줄기초의 변이기도 하다(825차): 맞닿은 옆은 한 번만 긋는다
  // 두 기초의 사이가 좁으면 줄기초의 제 변은 그 틈에만 짧게 남는다(830차). 틈도 없으면 기초의 귀에서 줄기초의 폭만큼 직각으로 내려간 끝의 선으로 안다
  const shares = (l: Line): boolean =>
    [[l.a, l.b], [l.b, l.a]].some(([p, q]) =>
      [...grid.near(p!, p!)].some((i) => {
        const o = lines[i]!;
        const long = far(o.a, o.b);
        if (isPost(o) || long <= 4 * TOUCH) return false;
        return ([[o.a, o.b], [o.b, o.a]] as const).some(([x, y]) => far(x, p!) <= TOUCH && ((u, v) => (dot(u, v) < 0 && Math.abs(cross(u, v)) < 0.002) || (Math.abs(dot(u, v)) < 0.002 && widths.some((b) => Math.abs(b - long) <= Math.max(3, 0.01 * b))))(unit(sub(q!, p!)), unit(sub(y, x))));
      }),
    );
  lines.forEach((l, i) => (!isPost(l) || (foot && far(l.a, l.b) > 100 && shares(l))) && loose.put(i, l.a, l.b));
  const strips: Strip[] = [];
  for (const { sign, kind, size } of signs) {
    if (kind !== 'beam') continue;
    if (!size || 'dia' in size) continue;
    for (const p of sign.tips.length ? sign.tips : [sign.c]) {
      const got = pairAt(p, sign, size.b, lines, loose);
      if (typeof got === 'string') {
        bad(sign.id, got === 'none' ? 'lines' : got === 'many' ? 'many' : 'wide', sign.c, got.startsWith('w') ? got.slice(1) : '');
        continue;
      }
      const had = strips.find((x) => Math.abs(cross(x.u, got.u)) < 0.002 && Math.abs(x.b - got.b) < 1.5 && Math.abs(cross(x.u, sub(got.o, x.o))) < 1.5);
      const own = { id: sign.id, name: sign.name, d: size.d };
      if (had) had.signs.push({ ...own, s: dot(had.u, sub(p, had.o)) });
      else strips.push({ ...got, signs: [{ ...own, s: 0 }] });
    }
  }
  const used = new Set<number>();
  for (const s of strips) follow(s, lines, grid, posted, cores).forEach((i) => used.add(i));
  // 부호가 없는 보: 말없이 빠뜨리지 않으려고, 보의 도면층에 남은 선에서 일람표의 폭으로 놓인 두 줄을 찾는다. 이름이 빈 부호로 함께 읽고 세지는 않는다
  const own = new Set(strips.flatMap((s) => [...s.layers]));
  lines.forEach((l, i) => {
    if (used.has(i) || !own.has(l.layer) || isPost(l) || far(l.a, l.b) < 800) return;
    const [m, u] = [mid(l.a, l.b), unit(sub(l.b, l.a))];
    for (const b of widths)
      for (const way of [1, -1]) {
        const p = at(m, u, 0, (way * b) / 2);
        const got = pairAt(p, { id: -1, name: '', c: p, h: 0, ring: [], dir: 0, tips: [p], size: null }, b, lines, loose);
        if (typeof got === 'string' || used.has(i)) continue;
        const s: Strip = { ...got, signs: [{ id: -1, name: '', d: 0, s: 0 }] };
        const mine = follow(s, lines, grid, posted, cores);
        // 이미 읽은 보의 선이 더 많으면 새 보가 아니다. 한둘은 몇 mm 비켜 한 줄에 놓인 이웃 칸의 것이다
        if (2 * [...mine].filter((k) => used.has(k)).length > mine.size || !s.runs[0].length || !s.runs[1].length) continue;
        mine.forEach((k) => used.add(k));
        strips.push(s);
      }
  });

  // --- 받치는 데에서 받치는 데까지 ------------------------------------------------------------
  const held = strips.map((a) =>
    posts.flatMap((c, i): Hit[] => {
      const r = axisIn(a, c.ring.pts);
      return r ? [{ a: r[0], b: r[1], stop: { k: 'column', i } }] : [];
    }),
  );
  // 기둥 안의 선은 보의 것이 아니다: 폭이 같은 기둥의 변은 보의 변과 한 줄에 놓인다
  strips.forEach((a, i) => {
    const cuts = joined(held[i]!.map((h): [number, number] => [h.a, h.b]), 0);
    a.runs = [a.runs[0].flatMap((r) => without(r, cuts)), a.runs[1].flatMap((r) => without(r, cuts))];
    // 두 옆에 붙은 보의 입이 귀에서 맞닿으면 두 변이 함께 몇 mm 비어 보인다
    a.both = joined([...a.runs[0], ...a.runs[1]].map(([x, y]): [number, number] => [x, y]), 30);
  });
  /** 그 자리의 칸에 적힌 부호: 사이에 기둥이 없는 가장 가까운 것 */
  const nameAt = (i: number, s: number): Strip['signs'][number] => {
    const { signs } = strips[i]!;
    const free = signs.filter((x) => !held[i]!.some((h) => h.a > Math.min(x.s, s) && h.b < Math.max(x.s, s)));
    return (free.length ? free : signs).reduce((m, x) => (Math.abs(x.s - s) < Math.abs(m.s - s) ? x : m));
  };
  /** 줄 b가 줄 a의 폭을 지나 양쪽으로 이어지는지. q = b에서의 자리 */
  const passes = (a: Strip, b: Strip, q: number): boolean => {
    const k = Math.abs(cross(a.u, b.u));
    const half = a.b / 2 / k + ((b.b / 2) * Math.abs(dot(a.u, b.u))) / k + 20;
    // 한 변만 이어진 것은 우연히 한 줄에 놓인 딴 선일 수 있다. 옆에 붙은 보의 입은 봐준다
    return [q - half, q + half].every((x) => has(b.both, x) && b.runs.every((r) => has(r, x, x, MOUTH)));
  };
  // 귀만 남기고 가운데를 비운 엇갈림: 두 보의 네 변이 모두 거기서 끊긴다. 저쪽에서 다시 이어지면 한 줄이다
  const drawn = strips.map((a) => a.both);
  strips.forEach((a, i) =>
    strips.forEach((b, j) => {
      const k = Math.abs(cross(a.u, b.u));
      if (i === j || k < 0.17) return;
      const s = cross(sub(b.o, a.o), b.u) / cross(a.u, b.u);
      // 부호가 없는 보가 저쪽까지 지나면 어느 것이 지나가는지 모른다. 한쪽에만 붙은 것의 입은 잇는다
      if (a.signs.some((g) => g.name) && !b.signs.some((g) => g.name) && passes(a, b, dot(b.u, sub(at(a.o, a.u, s), b.o)))) return;
      const w = b.b / 2 / k + ((a.b / 2) * Math.abs(dot(a.u, b.u))) / k;
      if (!has(a.both, s - w, s + w) && has(a.both, s - w - 20) && has(a.both, s + w + 20)) a.both = joined([...a.both, [s - w - 20, s + w + 20]]);
    }),
  );
  // 줄기초가 ㄱ자로 만나는 귀: 둘 다 서로의 바깥 면까지 가서 끝난다. 하나만 귀를 갖고 다른 것은 그 옆에 닿는다
  const elbows: Hit[][] = strips.map(() => []);
  const turns: number[][] = strips.map(() => []);
  if (foot)
    strips.forEach((a, i) =>
      strips.slice(i + 1).forEach((b, n) => {
        const j = i + 1 + n;
        const k = cross(a.u, b.u);
        if (Math.abs(k) < 0.9998 || ![a, b].every((x) => x.signs.some((g) => g.name))) return;
        const s = cross(sub(b.o, a.o), b.u) / k;
        const q = dot(b.u, sub(at(a.o, a.u, s), b.o));
        /** 한쪽으로는 이어지고 다른 쪽은 저쪽의 바깥 면에서 끝난다 */
        const ends = (x: Strip, at0: number, w: number): boolean => has(x.both, at0 - w, at0 + w) && has(x.both, at0 - w - 20) !== has(x.both, at0 + w + 20);
        if (held[i]!.some((h) => h.a < s && h.b > s) || !ends(a, s, b.b / 2) || !ends(b, q, a.b / 2)) return;
        const [x, y] = [nameAt(i, s), nameAt(j, q)];
        // 귀의 바깥에 꼭 맞닿은 독립기초의 저쪽에서 다시 이어지는 것이 지나간다(828차): 기초가 조금 떨어져 있을 때와 같게
        const [p0, p1] = ([[i, s, b.b / 2], [j, q, a.b / 2]] as const).map(([of, c, w]) => held[of]!.some((h) => (Math.abs(h.a - c - w) <= TOUCH && has(strips[of]!.both, h.b + 20)) || (Math.abs(h.b - c + w) <= TOUCH && has(strips[of]!.both, h.a - 20))));
        const mine = p0 !== p1 ? p0! : Math.abs(x.d - y.d) > 0.5 ? x.d > y.d : Math.abs(a.b - b.b) > 0.5 ? a.b > b.b : x.name !== y.name ? x.name < y.name : true;
        const [own, to, w] = mine ? [i, s, b.b / 2] : [j, q, a.b / 2];
        const me = strips[own]!;
        me.runs = me.runs.map((r) => joined([...r, [to - w, to + w]])) as Strip['runs'];
        turns[own]!.push(to - w, to + w);
        if (mine) elbows[j]!.push({ a: q - a.b / 2, b: q + a.b / 2, stop: { k: 'beam', i } });
        else elbows[i]!.push({ a: s - b.b / 2, b: s + b.b / 2, stop: { k: 'beam', i: j } });
      }),
    );
  const made: Beam[] = [];
  const ringAt = (i: number): readonly Vec2[] => posts[i]!.ring.pts;
  strips.forEach((a, i) => {
    const hits = [...held[i]!, ...elbows[i]!];
    const named = a.signs.some((g) => g.name);
    strips.forEach((b, j) => {
      const k = cross(a.u, b.u);
      // 부호가 없는 두 줄은 짐작이라, 부호가 있는 보의 끝을 바꾸지 않는다
      if (i === j || Math.abs(k) < 0.17 || (named && !b.signs.some((g) => g.name))) return;
      const s = cross(sub(b.o, a.o), b.u) / k;
      const q = dot(b.u, sub(at(a.o, a.u, s), b.o));
      if (!passes(a, b, q)) return;
      if (passes(b, a, s)) {
        // 서로 지나간다: 하나만 끊기지 않고 그렸으면 그것, 아니면 G가 B보다, 그다음은 춤 · 폭 · 부호의 차례로 하나만
        const [x, y] = [nameAt(i, s), nameAt(j, q)];
        const [whole, other] = [has(drawn[i]!, s - b.b / 2 / Math.abs(k), s + b.b / 2 / Math.abs(k)), has(drawn[j]!, q - a.b / 2 / Math.abs(k), q + a.b / 2 / Math.abs(k))];
        const [g, h] = [x.name, y.name].map((v) => /G\d/.test(v));
        if (whole !== other ? whole : g !== h ? g : Math.abs(x.d - y.d) > 0.5 ? x.d > y.d : Math.abs(a.b - b.b) > 0.5 ? a.b > b.b : x.name !== y.name ? x.name < y.name : i < j) return;
      }
      const w = b.b / 2 / Math.abs(k);
      hits.push({ a: s - w, b: s + w, stop: { k: 'beam', i: j } });
    });
    hits.sort((x, y) => x.a - y.a);
    const spans: { from: number; to: number; list: Strip['signs']; ends: [End, End] }[] = [];
    for (const g of a.signs) {
      // 받치는 것 위에 적은 부호는 어느 칸의 것인지 모른다
      if (hits.some((h) => g.s > h.a + 1 && g.s < h.b - 1)) {
        bad(g.id, 'many', at(a.o, a.u, g.s));
        continue;
      }
      const [e0, e1] = [endOf(a, g.s, -1, hits, lines, grid, strips, ringAt, foot ? posted : null), endOf(a, g.s, 1, hits, lines, grid, strips, ringAt, foot ? posted : null)];
      if (!e0 || !e1) {
        bad(g.id, 'open', at(a.o, a.u, g.s));
        continue;
      }
      for (const e of [e0, e1]) if (e.stop.k === 'line' && turns[i]!.some((t) => Math.abs(t - e.s) < TOUCH)) e.stop = { k: 'tip' };
      const had = spans.find((x) => Math.abs(x.from - e0.s) < 1);
      if (had) had.list.push(g);
      else spans.push({ from: e0.s, to: e1.s, list: [g], ends: [e0, e1] });
    }
    for (const { list, ends } of spans) {
      const g = list[0]!;
      // 한 칸에 다른 부호가 둘이면 어느 것인지 모른다. 같은 부호를 두 번 적은 것은 하나다
      if (list.some((x) => x.name !== g.name)) {
        for (const x of list) bad(x.id, 'twin', at(a.o, a.u, x.s));
        continue;
      }
      // 부호가 없는 것은 두 변이 다 이어진 것만: 축선이나 기둥의 변과 짝지은 것은 보가 아니다
      if (!g.name && a.runs.some((r) => !mostly(r, ends[0].s, ends[1].s))) continue;
      const side = (): Side => ({ long: 0, met: [], slab: 0, spans: [] });
      made.push({ sign: g.id, name: g.name, o: a.o, u: a.u, b: a.b, d: g.d, ends, clear: ends[1].s - ends[0].s, area: areaBetween(ends[0], ends[1], a.b), axis: 0, sides: [side(), side()], on: a.on });
    }
    // 부호 없이 이어진 칸
    const cuts = [...hits.map((h): [number, number] => [h.a, h.b]), ...spans.map((x): [number, number] => [x.from, x.to])].sort((x, y) => x[0] - y[0]);
    const lost = a.signs.filter((g) => !spans.some((x) => x.list.includes(g)));
    for (const [p, q] of a.both) {
      let s = p;
      for (const [x, y] of [...cuts, [q, q] as [number, number]]) {
        const to = Math.min(x, q);
        const m = (s + to) / 2;
        if (to - s > 500 && a.runs.every((r) => mostly(r, s, to)) && !lost.some((g) => g.s > s && g.s < to)) out.gaps.push({ at: at(a.o, a.u, m), long: to - s, u: a.u, b: a.b });
        s = Math.max(s, y);
      }
    }
  });
  // 몇 mm 비켜 놓인 두 줄은 저마다 읽어, 한 칸을 둘이 셀 수 있다: 부호가 같으면 하나, 다르면 어느 것인지 모른다
  const cover = (a: Beam, b: Beam): boolean => a !== b && Math.abs(cross(a.u, b.u)) < 0.01 && ((p) => Math.abs(p.t) < (a.b + b.b) / 4 && p.s > a.ends[0].s && p.s < a.ends[1].s)(((p) => ({ s: dot(a.u, sub(p, a.o)), t: cross(a.u, sub(p, a.o)) }))(at(b.o, b.u, (b.ends[0].s + b.ends[1].s) / 2)));
  const twins = new Set<Beam>();
  const spare = new Set<Beam>();
  const lanes = new Grid<Beam>(4000);
  for (const b of made) lanes.put(b, at(b.o, b.u, b.ends[0].s), at(b.o, b.u, b.ends[1].s));
  for (const b of made) for (const a of lanes.near(at(b.o, b.u, (b.ends[0].s + b.ends[1].s) / 2), at(b.o, b.u, (b.ends[0].s + b.ends[1].s) / 2))) if (cover(a, b) && !spare.has(a)) a.name === b.name || !b.name ? spare.add(b) : a.name && (twins.add(a), twins.add(b));
  for (const b of twins) bad(b.sign, 'twin', at(b.o, b.u, (b.ends[0].s + b.ends[1].s) / 2));
  const real = made.filter((b) => b.name && !twins.has(b) && !spare.has(b));
  for (const b of made) if (!b.name && !spare.has(b)) out.gaps.push({ at: at(b.o, b.u, (b.ends[0].s + b.ends[1].s) / 2), long: b.clear, u: b.u, b: b.b });
  made.splice(0, made.length, ...real);
  out.gaps = out.gaps.filter((g) => !real.some((b) => ((p) => Math.abs(cross(b.u, p)) < b.b / 2 && dot(b.u, p) > b.ends[0].s && dot(b.u, p) < b.ends[1].s)(sub(g.at, b.o))));
  out.beams = made;

  // --- 옆에 닿은 보와 슬래브 ------------------------------------------------------------------
  const sure = new Set<End>();
  const group = made.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i]!)));
  const near = new Grid<number>(4000);
  made.forEach((b, i) => near.put(i, at(b.o, b.u, b.ends[0].s), at(b.o, b.u, b.ends[1].s)));
  made.forEach((o, i) => {
    for (const e of o.ends) {
      if (e.stop.k !== 'beam' && e.stop.k !== 'line') continue;
      const tip = at(o.o, o.u, e.s);
      const inner = at(o.o, o.u, (o.ends[0].s + o.ends[1].s) / 2);
      for (const me of near.near(tip, tip)) {
        const beam = made[me]!;
        if (me === i || Math.abs(cross(beam.u, o.u)) < 0.17) continue;
        const ps = [-o.b / 2, o.b / 2].map((q) => at(o.o, o.u, edgeAt(e, q), q)).map((p) => ({ s: dot(beam.u, sub(p, beam.o)), t: cross(beam.u, sub(p, beam.o)) }));
        const k = cross(beam.u, sub(inner, beam.o)) > 0 ? 1 : 0;
        const t = (k ? 1 : -1) * (beam.b / 2);
        if (!ps.every((p) => Math.abs(p.t - t) <= 2 * TOUCH)) continue;
        const [x, y] = [Math.max(edgeAt(beam.ends[0], t), Math.min(ps[0]!.s, ps[1]!.s)), Math.min(edgeAt(beam.ends[1], t), Math.max(ps[0]!.s, ps[1]!.s))];
        if (y - x < 1) continue;
        beam.sides[k]!.met.push({ i, long: y - x, from: x, to: y });
        e.stop = { k: 'beam', i: me };
        e.heart = cross(sub(beam.o, o.o), beam.u) / cross(o.u, beam.u);
        sure.add(e);
        group[root(i)] = root(me);
      }
      // 부호가 없거나 세지 못한 보에 걸친 것
      if (e.stop.k === 'beam' && !sure.has(e)) e.stop = { k: 'line' };
    }
  });
  // 여기까지 기둥의 차례는 posts의 것이다
  const users = new Map<number, number>();
  made.forEach((b, i) => {
    for (const e of b.ends) if (e.stop.k === 'column') ((had) => (had === undefined ? void users.set((e.stop as { i: number }).i, i) : void (group[root(i)] = root(had))))(users.get(e.stop.i));
    b.axis = b.ends[1].heart - b.ends[0].heart;
  });
  const layers = new Set(strips.flatMap((s) => [...s.layers]));
  const bounds = new Grid<{ a: Vec2; b: Vec2 }>(3000);
  const wall = (a: Vec2, b: Vec2): void => bounds.put({ a, b }, a, b);
  for (const b of made) for (const e of b.ends) if (e.stop.k === 'line') for (const l of touching(lines, grid, at(b.o, b.u, e.s))) (layers.add(l.layer), wall(l.a, l.b));
  // 기둥에서 뻗은 선은 벽이다: 보 없이 벽으로 닫힌 칸
  for (const { ring } of posts) {
    ring.pts.forEach((p, i, all) => {
      const q = all[(i + 1) % all.length]!;
      const m = mid(p, q);
      if (ring.round && i % 6) return;
      for (const k of grid.near(p, q)) {
        const l = lines[k]!;
        if (far(l.a, l.b) < 300 || ring.on.includes(l.on ?? '')) continue;
        if ([l.a, l.b].some((e) => edgeGap(e, [p, q]) <= TOUCH) && Math.abs(cross(unit(sub(l.b, l.a)), unit(sub(q, p)))) > 0.5 && !within(mid(l.a, l.b), ring.pts) && far(mid(l.a, l.b), m) > 0) (layers.add(l.layer), wall(l.a, l.b));
      }
    });
  }
  layers.delete('0');
  // 기둥의 가운데를 지나는 선은 축선이다. 보의 줄은 아래에서 따로 넣는다
  const axes = new Set<Line>();
  for (const { c } of posts) for (const k of grid.near(c, c)) if (edgeGap(c, [lines[k]!.a, lines[k]!.b]) < 60) axes.add(lines[k]!);
  for (const l of lines) if (layers.has(l.layer) && !axes.has(l)) wall(l.a, l.b);
  // 맞은편 변이 곁에 있는 만큼만 보다: 보의 한 변과 꼭 한 줄인 축선은 평면 밖까지 뻗는다
  for (const a of strips)
    for (const k of [0, 1] as const)
      for (const [x, y] of a.runs[k])
        for (const [p, q] of a.runs[k ? 0 : 1]) ((lo, hi) => hi > lo && wall(at(a.o, a.u, lo, (k ? 1 : -1) * (a.b / 2)), at(a.o, a.u, hi, (k ? 1 : -1) * (a.b / 2))))(Math.max(x, p - MOUTH), Math.min(y, q + MOUTH));
  for (const { ring } of posts) ring.pts.forEach((p, i, l) => wall(p, l[(i + 1) % l.length]!));
  // 옆에 놓인 다른 층의 평면까지 나아가지 않게, 이어진 보들을 두른 네모 안에서만 본다
  const boxes = new Map<number, [number, number, number, number]>();
  made.forEach((b, i) => {
    const r = boxes.get(root(i)) ?? [Infinity, Infinity, -Infinity, -Infinity];
    for (const e of b.ends) ((p) => boxes.set(root(i), [Math.min(r[0], p.x), Math.min(r[1], p.y), Math.max(r[2], p.x), Math.max(r[3], p.y)].map((v, k) => (r[k] = v)) as [number, number, number, number]))(at(b.o, b.u, e.s));
  });
  /** 이어진 보들의 두 방향: 가장 길게 놓인 것. 비스듬한 작은 보의 방향으로 나아가면 열린 칸에서도 언제나 무엇인가를 만난다 */
  const mains = new Map<number, Vec2>();
  const long = made.map((b, i) => ({ u: b.u, clear: made.reduce((n, o, k) => (root(k) === root(i) && Math.min(Math.abs(cross(o.u, b.u)), Math.abs(dot(o.u, b.u))) < 0.02 ? n + o.clear : n), 0), of: root(i) })).sort((a, b) => b.clear - a.clear);
  for (const x of long) if (!mains.has(x.of)) mains.set(x.of, x.u);
  const slab = (p: Vec2, of: number): boolean => {
    const r = boxes.get(root(of))!;
    const u = mains.get(root(of))!;
    const pad = 2000;
    return [u, { x: -u.y, y: u.x }, { x: -u.x, y: -u.y }, { x: u.y, y: -u.x }].every((v) => {
      // 3 m씩 나아가며 만나는 선을 본다
      for (let s = 0; ; s += 3000) {
        const [a, b] = [at(p, v, s), at(p, v, s + 3000)];
        if (a.x < r[0] - pad || a.x > r[2] + pad || a.y < r[1] - pad || a.y > r[3] + pad) return false;
        for (const l of bounds.near(a, b)) {
          const [x, y] = [cross(v, sub(l.a, p)), cross(v, sub(l.b, p))];
          if (x > 0 === y > 0) continue;
          const t = dot(v, sub(l.a, p)) + ((dot(v, sub(l.b, p)) - dot(v, sub(l.a, p))) * x) / (x - y);
          if (t > 1) return true;
        }
      }
    });
  };
  made.forEach((beam, me) =>
    beam.sides.forEach((side, k) => {
      const t = (k ? 1 : -1) * (beam.b / 2);
      const [s0, s1] = [edgeAt(beam.ends[0], t), edgeAt(beam.ends[1], t)];
      side.long = Math.max(0, s1 - s0);
      for (const [x, y] of without([s0, s1], joined(side.met.map((m): [number, number] => [m.from, m.to]), 0))) {
        const has = slab(at(beam.o, beam.u, (x + y) / 2, t + Math.sign(t) * IN), me);
        side.spans.push({ from: x, to: y, slab: has });
        if (has) side.slab += y - x;
      }
    }),
  );
  const place = posts.map((p) => out.columns.findIndex((c) => c.ring === p.ring.pts));
  out.columns.forEach((c, me) => {
    const { ring } = c;
    const own = made.flatMap((b, i) => b.ends.flatMap((e, k) => (e.stop.k === 'column' && place[e.stop.i] === me ? [{ b, i, way: k ? -1 : 1 }] : [])));
    for (const x of own) c.met.push({ i: x.i, long: 0 });
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      const long = far(p, q);
      if (!(long > 0)) return;
      const v = unit(sub(q, p));
      // 보의 두 변이 지나는 데에서 나눈다
      const cuts = [0, long];
      for (const { b } of own) for (const t of [-b.b / 2, b.b / 2]) ((a0, a1) => a0 * a1 < 0 && cuts.push((long * a0) / (a0 - a1)))(cross(b.u, sub(p, b.o)) - t, cross(b.u, sub(q, b.o)) - t);
      cuts.sort((x, y) => x - y);
      const outer = areaSign(ring) > 0 ? { x: v.y, y: -v.x } : { x: -v.y, y: v.x };
      for (let k = 1; k < cuts.length; k++) {
        const l = cuts[k]! - cuts[k - 1]!;
        if (l < 1e-6) continue;
        const m = at(p, v, (cuts[k]! + cuts[k - 1]!) / 2);
        const hit = own.findIndex(({ b, way }) => Math.abs(cross(b.u, sub(m, b.o))) < b.b / 2 && dot(outer, b.u) * way > 0.02);
        if (hit >= 0) c.met[hit]!.long += l;
        else if (own.length) {
          // 이 면에 보가 닿았으면 그 보의 어느 옆인지로 칸을 정한다. 없으면 면의 바로 앞
          const x = own.reduce((a, o) => (dot(outer, o.b.u) * o.way > dot(outer, a.b.u) * a.way ? o : a));
          const v2 = sub(m, x.b.o);
          const side = cross(x.b.u, v2);
          const spot = dot(outer, x.b.u) * x.way > 0.5 ? at(x.b.o, x.b.u, dot(x.b.u, v2) + x.way * IN, Math.sign(side) * (x.b.b / 2 + IN)) : { x: m.x + outer.x * IN, y: m.y + outer.y * IN };
          const has = slab(spot, x.i);
          c.faces.push({ a: at(p, v, cuts[k - 1]!), b: at(p, v, cuts[k]!), slab: has });
          if (has) c.slab += l;
        } else c.faces.push({ a: at(p, v, cuts[k - 1]!), b: at(p, v, cuts[k]!), slab: false });
      }
    });
  });
  for (const b of made) for (const e of b.ends) if (e.stop.k === 'column') e.stop = { k: 'column', i: place[e.stop.i]! };
  return out;
}
const areaSign = (p: readonly Vec2[]): number => p.reduce((n, a, i) => n + cross(a, p[(i + 1) % p.length]!), 0);
const boundOf = (p: readonly Vec2[]): [number, number, number, number] => p.reduce<[number, number, number, number]>((b, q) => [Math.min(b[0], q.x), Math.min(b[1], q.y), Math.max(b[2], q.x), Math.max(b[3], q.y)], [Infinity, Infinity, -Infinity, -Infinity]);
const girthOf = (p: readonly Vec2[]): number => p.reduce((n, a, i) => n + far(a, p[(i + 1) % p.length]!), 0);
const edgeGap = (p: Vec2, ring: readonly Vec2[]): number => ring.reduce((m, a, i) => Math.min(m, ((b, l) => ((t) => far(p, at(a, b, Math.min(l, Math.max(0, t)))))(dot(b, sub(p, a))))(unit(sub(ring[(i + 1) % ring.length]!, a)), far(a, ring[(i + 1) % ring.length]!))), Infinity);
/** 동그라미를 어림한 다각형과 참 동그라미의 넓이 · 둘레의 비(819차): 180각형은 넓이가 0.02% 작다 */
const roundUp = ({ pts, round }: Ring): [number, number] => ((x) => (round ? [(2 * x) / Math.sin(2 * x), x / Math.sin(x)] : [1, 1]))(Math.PI / pts.length);
/** 꼴의 가로와 세로: 첫 변의 방향에서 잰다. 가로에 가까운 쪽이 앞 */
function spanOf(r: Ring): [number, number] {
  const { pts } = r;
  if (r.round) return ((d) => [d, d] as [number, number])(2 * Math.sqrt((areaOf(pts) * roundUp(r)[0]) / Math.PI));
  let u = unit(sub(pts[1]!, pts[0]!));
  if (Math.abs(u.y) > Math.abs(u.x)) u = { x: u.y, y: -u.x };
  const [x0, y0, x1, y1] = boundOf(pts.map((p) => ({ x: dot(u, p), y: cross(u, p) })));
  return [x1 - x0, y1 - y0];
}
const girthText = (r: Ring): string => ((s) => (r.round ? `\u03c6${Math.round(s[0])}` : `${Math.round(s[0])}\u00d7${Math.round(s[1])}`))(spanOf(r));
/** 꼴의 크기가 일람표의 단면과 같은지(가로와 세로가 바뀐 것도). 단면을 모르면 참 */
function fits(r: Ring, size: Size | null): boolean {
  if (!size) return true;
  const [b, d] = spanOf(r);
  const same = (x: number, y: number): boolean => Math.abs(x - y) <= Math.max(3, 0.01 * y);
  if ('dia' in size) return r.round && same(b, size.dia);
  return !r.round && ((same(b, size.b) && same(d, size.d)) || (same(b, size.d) && same(d, size.b))) && areaOf(r.pts) > 0.98 * b * d;
}

/** 부호의 곁에서 그 폭의 두 줄. 'none' 줄이 없음, 'many' 고를 수 없음, 'w350' 폭이 다름 */
function pairAt(p: Vec2, sign: Sign, b: number, lines: readonly Line[], grid: Grid<number>): Omit<Strip, 'signs'> | string {
  const led = sign.tips.length > 0;
  const reach = b + (led ? 100 : 4 * sign.h);
  const near = [...new Set([...grid.near({ x: p.x - reach, y: p.y }, { x: p.x + reach, y: p.y }), ...grid.near({ x: p.x, y: p.y - reach }, { x: p.x, y: p.y + reach })])].map((i) => lines[i]!).filter((l) => far(l.a, l.b) > 100);
  const text = { x: Math.cos(sign.dir), y: Math.sin(sign.dir) };
  const dirs: Vec2[] = [];
  for (const l of near) ((u) => !dirs.some((d) => Math.abs(cross(d, u)) < 0.002) && dirs.push(u))(unit(sub(l.b, l.a)));
  const all: { u: Vec2; lo: number; hi: number; gap: number; miss: number; askew: number }[] = [];
  let other: { w: number; gap: number } | null = null;
  for (const d of dirs) {
    // 글은 보와 나란히 적는다. 세로 보의 곁에 가로로 적은 것은 그만큼 멀리 있는 것으로 본다
    const askew = led || Math.abs(cross(unit(d), text)) < 0.02 ? 0 : ASKEW * sign.h;
    const u = d.x < -1e-9 || (Math.abs(d.x) <= 1e-9 && d.y < 0) ? { x: -d.x, y: -d.y } : d;
    // 글의 가운데를 덮는 나란한 선들의 자리. 옆에 붙는 보의 입에서 끊긴 변은 그 곁의 토막으로 안다
    const ts: { t: number; d: number }[] = [];
    for (const l of near) {
      if (Math.abs(cross(unit(sub(l.b, l.a)), u)) > 0.002) continue;
      const [s0, s1] = [dot(u, sub(l.a, p)), dot(u, sub(l.b, p))];
      const d = Math.max(0, Math.min(s0, s1), -Math.max(s0, s1));
      if (d > MOUTH) continue;
      const t = (cross(u, sub(l.a, p)) + cross(u, sub(l.b, p))) / 2;
      const had = ts.find((x) => Math.abs(x.t - t) <= 1);
      if (had) had.d = Math.min(had.d, d);
      else ts.push({ t, d });
    }
    ts.sort((x, y) => x.t - y.t);
    for (let i = 0; i < ts.length; i++)
      for (let j = i + 1; j < ts.length; j++) {
        const [lo, hi] = [ts[i]!.t, ts[j]!.t];
        const miss = +(ts[i]!.d > TOUCH) + +(ts[j]!.d > TOUCH);
        const gap = Math.max(0, lo, -hi);
        if (gap > (led ? 60 : 3 * sign.h)) continue;
        if (Math.abs(hi - lo - b) <= Math.max(3, 0.01 * b)) all.push({ u, lo, hi, gap, miss, askew });
        // 잰 폭은 알리는 데만 쓴다: 글에 가깝고 좁은 짝. 글을 사이에 둔 이웃한 두 보의 틈이 아니라
        else if ((!askew || gap <= 1.5 * sign.h) && hi - lo >= 100 && hi - lo <= 1500 && (!other || gap + askew + hi - lo < other.gap + other.w)) other = { w: hi - lo, gap: gap + askew };
      }
  }
  // 부호의 자리에서 끊긴 변은 글자 높이의 4분의 1만큼 멀리 있는 것으로. 지시선의 끝은 끊기지 않은 것이 먼저다
  const score = (x: (typeof all)[number]): number => x.gap + x.askew + x.miss * (led ? 1000 : 0.25 * sign.h);
  all.sort((x, y) => score(x) - score(y));
  const [one, two] = all;
  if (!one) return other ? `w${Math.round(other.w)}` : 'none';
  // 글을 가운데 둔 것은 그 보다. 곁에 둔 것은 다른 보보다 뚜렷이 가까워야 한다
  if (two && two.miss === one.miss && two.askew === one.askew && (one.gap === 0 ? two.gap === 0 : two.gap < 1.5 * one.gap + 0.3 * sign.h)) return 'many';
  return { o: at(p, one.u, 0, (one.lo + one.hi) / 2), u: one.u, b: one.hi - one.lo, runs: [[], []], both: [], layers: new Set(), on: new Set() };
}
/** 보의 두 변을 따라 놓인 토막들을 모은다. posted = 기둥의 선, cores = 기초 안의 기둥일 수 있는 닫힌 꼴의 선 */
function follow(a: Strip, lines: readonly Line[], grid: Grid<number>, posted: ReadonlySet<string>, cores: ReadonlyMap<string, readonly Vec2[]>): Set<number> {
  const seen = new Set<number>();
  /** 기둥의 변이 아닌 것들만 */
  const own: Runs = [];
  /** 줄기초 안의 기둥의 변: 놓인 구간과 어느 쪽인지 */
  const inner: { r: [number, number]; side: 0 | 1 }[] = [];
  let flush = false;
  const queue = [0];
  const step = 4000;
  // 이어진 데까지만 따라간다: 두 쪽으로 넉 미터씩
  const been = new Set<number>();
  while (queue.length) {
    const k = queue.pop()!;
    if (been.has(k)) continue;
    been.add(k);
    let hit = false;
    const [p, q] = [at(a.o, a.u, k * step - step / 2), at(a.o, a.u, k * step + step / 2)];
    for (const i of grid.near(p, q)) {
      const l = lines[i]!;
      if (far(l.a, l.b) < 1 || Math.abs(cross(unit(sub(l.b, l.a)), a.u)) > 0.003) continue;
      const t = (cross(a.u, sub(l.a, a.o)) + cross(a.u, sub(l.b, a.o))) / 2;
      const side = Math.abs(t + a.b / 2) <= 2.5 ? 0 : Math.abs(t - a.b / 2) <= 2.5 ? 1 : -1;
      if (side < 0) continue;
      hit = true;
      if (seen.has(i)) continue;
      seen.add(i);
      const r = [dot(a.u, sub(l.a, a.o)), dot(a.u, sub(l.b, a.o))].sort((x, y) => x - y) as [number, number];
      const core = coreIn(a, cores.get(l.on ?? ''));
      if (core) inner.push({ r, side: side as 0 | 1 });
      else {
        a.runs[side as 0 | 1].push(r);
        if (l.on && posted.has(l.on)) flush = true;
        else own.push([...r]);
      }
      a.layers.add(l.layer);
      if (l.on) a.on.add(l.on);
    }
    if (hit) queue.push(k - 1, k + 1);
  }
  // 줄기초의 선이 기둥의 겉에서 끊긴 것은 거기까지가 줄기초다. 떨어져 있거나 줄기초의 끝 밖으로 나간 기둥의 변은 줄기초의 것이 아니다
  for (const { r, side } of inner.filter((c) => own.some((o) => c.r.some((v) => o.some((w) => Math.abs(v - w) <= TOUCH))))) (own.push([...r]), a.runs[side].push(r));
  a.runs = [joined(a.runs[0]), joined(a.runs[1])];
  if (flush && own.length) trimTails(a, own, lines, grid, (l) => ((c) => !!c && !own.some((r) => r[0] <= c[0] + TOUCH && r[1] >= c[1] - TOUCH))(coreIn(a, cores.get(l.on ?? ''))));
  return seen;
}
/** 폭이 꼭 줄기초만 한 짧은 닫힌 꼴(길이가 폭의 두 배까지)이고 부호가 놓이지 않은 것은 기둥이다: 그 구간 */
function coreIn(a: Strip, ring: readonly Vec2[] | undefined): [number, number] | null {
  if (!ring || ring.some((p) => Math.abs(cross(a.u, sub(p, a.o))) > a.b / 2 + 2.5)) return null;
  const ss = ring.map((p) => dot(a.u, sub(p, a.o))).sort((x, y) => x - y);
  const [lo, hi] = [ss[0]!, ss.at(-1)!];
  return hi - lo > 2 * a.b || a.signs.some((g) => g.s > lo && g.s < hi) ? null : [lo, hi];
}
/**
 * 곁의 기둥(독립기초)의 옆이 보(줄기초)의 변과 꼭 한 줄이면(825차), 그 변이 보의 끝을 지나 기둥의 귀까지 이어져 보인다. 제 선이 끝난 데에서 바깥으로 나아가,
 * 기둥의 변에서 시작해 폭을 가로지른 선(보의 끝이나 ㄱ자로 꺾인 바깥 면)이 있으면 거기까지, 없고 기둥이 한쪽에만 있으면 제 선까지다
 */
function trimTails(a: Strip, own: Runs, lines: readonly Line[], grid: Grid<number>, skip: (l: Line) => boolean): void {
  const half = a.b / 2;
  const cut: Runs = [];
  for (const [x, y] of joined([...a.runs[0], ...a.runs[1]].map(([p, q]): [number, number] => [p, q]))) {
    const mine = own.filter(([p, q]) => q > x && p < y);
    if (!mine.length) continue;
    const [lo, hi] = mine.reduce(([p, q], r) => [Math.min(p, r[0]), Math.max(q, r[1])], [Infinity, -Infinity]);
    for (const [from, to, way] of [[lo, x, -1], [hi, y, 1]] as const) {
      if ((to - from) * way <= TOUCH) continue;
      const on = ([0, 1] as const).map((k) => has(a.runs[k], Math.min(from, to) + TOUCH, Math.max(from, to) - TOUCH));
      let end: number | null = null;
      const [p, q] = [at(a.o, a.u, from), at(a.o, a.u, to)];
      for (const i of grid.near(p, q)) {
        const l = lines[i]!;
        const v = sub(l.b, l.a);
        if (Math.abs(cross(unit(v), a.u)) < 0.17 || skip(l)) continue;
        const ts = [cross(a.u, sub(l.a, a.o)), cross(a.u, sub(l.b, a.o))].sort((m, n) => m - n) as [number, number];
        if (ts[0] > TOUCH - half || ts[1] < half - TOUCH || !((on[0] && ts[0] > -half - TOUCH) || (on[1] && ts[1] < half + TOUCH))) continue;
        const s = dot(a.u, sub(l.a, a.o)) + (dot(a.u, v) * -cross(a.u, sub(l.a, a.o))) / cross(a.u, v);
        if ((s - from) * way > -TOUCH && (to - s) * way > -TOUCH && (end === null || (end - s) * way > 0)) end = s;
      }
      if (end === null && on[0] && on[1]) continue;
      end ??= from;
      if ((to - end) * way > TOUCH) cut.push(way > 0 ? [end, to + 1] : [to - 1, end]);
    }
  }
  if (cut.length) a.runs = a.runs.map((l) => l.flatMap((r) => without(r, joined(cut, 0)))) as Strip['runs'];
}
/** 가운데 줄이 꼴을 지나는 구간. 가운데 줄은 비켜 가고 폭만 걸치면 걸친 데의 구간 */
function axisIn(a: Strip, ring: readonly Vec2[]): [number, number] | null {
  for (const t of [0, -a.b / 4, a.b / 4]) {
    const s = crossings(a.o, a.u, t, ring);
    if (s.length > 1) return [s[0]!, s.at(-1)!];
  }
  return null;
}
function crossings(o: Vec2, u: Vec2, t: number, ring: readonly Vec2[]): number[] {
  const out: number[] = [];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    const [a, b] = [cross(u, sub(p, o)) - t, cross(u, sub(q, o)) - t];
    if (a > 0 !== b > 0) out.push(dot(u, sub(p, o)) + ((dot(u, sub(q, o)) - dot(u, sub(p, o))) * a) / (a - b));
  });
  return out.sort((x, y) => x - y);
}
const touching = (lines: readonly Line[], grid: Grid<number>, p: Vec2, tol = TOUCH): Line[] =>
  [...grid.near(p, p)].map((i) => lines[i]!).filter((l) => ((v, len) => Math.abs(cross(v, sub(p, l.a))) <= tol && ((s) => s >= -tol && s <= len + tol)(dot(v, sub(p, l.a))))(unit(sub(l.b, l.a)), far(l.a, l.b)));

/** 자리 s에서 한쪽으로 나아가 받치는 데까지. pads = 독립기초의 선(기초를 읽을 때만) */
function endOf(a: Strip, s: number, way: 1 | -1, hits: readonly Hit[], lines: readonly Line[], grid: Grid<number>, strips: readonly Strip[], ring: (i: number) => readonly Vec2[], pads: ReadonlySet<string> | null): End | null {
  /** 그쪽으로 가장 가까운 받침 */
  const ahead = hits.filter((h) => (way > 0 ? h.a >= s - 1 : h.b <= s + 1)).sort((x, y) => (way > 0 ? x.a - y.a : y.b - x.b));
  // 기둥과 폭이 같은 보가 기둥을 지나가면 겉이 한 자리다: 기둥이 먼저
  const next = ahead.find((h) => h.stop.k === 'column' && Math.abs(way > 0 ? h.a - ahead[0]!.a : h.b - ahead[0]!.b) <= 1) ?? ahead[0];
  const face = next && (way > 0 ? next.a : next.b);
  // 두 변의 선이 함께 끝나는 데. 한 변만 끊긴 것은 옆에 붙은 보의 입이다
  const run = a.both.find(([x, y]) => x <= s + TOUCH && y >= s - TOUCH);
  if (!run) return null;
  const stop = way > 0 ? run[1] : run[0];
  if (next && face !== undefined && (stop - face) * way >= -REACH) {
    const edge: End['edge'] = [];
    if (next.stop.k === 'column') {
      // 꼴의 귀마다 꺾인다. 폭의 끝이 꼴의 변과 한 줄이면(면을 맞춘 보) 1/1000 mm 안쪽에서 잰다
      const shape = ring(next.stop.i);
      const half = a.b / 2 - 1e-3;
      // 꼴의 귀를 꼭 지나는 줄은 끝자리에 따라 저쪽 겉을 답하므로(828차) 귀의 두 쪽에서 잰다
      const ts = [-half, half, ...shape.map((p) => cross(a.u, sub(p, a.o))).filter((t) => Math.abs(t) < half - 1).flatMap((t) => [t - 1e-3, t + 1e-3])].sort((x, y) => x - y);
      for (const t of ts) ((c) => edge.push({ t, s: c.length ? (way > 0 ? c[0]! : c.at(-1)!) : face }))(crossings(a.o, a.u, t, shape));
      return { s: face, stop: next.stop, edge, heart: (next.a + next.b) / 2 };
    }
    const b = strips[next.stop.k === 'beam' ? next.stop.i : 0]!;
    for (const t of [-a.b / 2, a.b / 2]) edge.push({ t, s: lineAt(a, t, b, way) });
    return { s: face, stop: next.stop, edge, heart: (next.a + next.b) / 2 };
  }
  // 선이 끝난 데: 두 변의 끝이 저마다 가로지른 선에 닿았는지
  const edge = ([0, 1] as const).map((k) => {
    const r = a.runs[k].filter(([x, y]) => (way > 0 ? y <= stop + TOUCH && y >= s : x >= stop - TOUCH && x <= s)).map((x) => (way > 0 ? x[1] : x[0]));
    return { t: k ? a.b / 2 : -a.b / 2, s: r.length ? r.reduce((m, v) => (v * way > m * way ? v : m)) : NaN };
  });
  if (edge.some((e) => !Number.isFinite(e.s))) return null;
  const met = edge.map((e) => touching(lines, grid, at(a.o, a.u, e.s, e.t)).filter((l) => Math.abs(cross(unit(sub(l.b, l.a)), a.u)) > 0.17));
  if (!met[0]!.length || !met[1]!.length) return null;
  const slope = unit(sub(at(a.o, a.u, edge[1]!.s, a.b / 2), at(a.o, a.u, edge[0]!.s, -a.b / 2)));
  const along = [met[0]!, met[1]!].map((l) => l.filter((x) => Math.abs(cross(unit(sub(x.b, x.a)), slope)) < 0.02));
  if (!along[0]!.length || !along[1]!.length) return null;
  // 줄의 끝이 조금 모자라거나 넘었으면 받치는 선과 만나는 데로
  edge.forEach((e, k) => {
    const l = along[k]![0]!;
    const v = sub(l.b, l.a);
    e.s += cross(sub(l.a, at(a.o, a.u, e.s, e.t)), v) / cross(a.u, v);
  });
  // 두 귀를 잇는 선이 보의 폭만 하면 보의 끝이다. 받치는 데의 선은 폭 밖으로 뻗는다. 옆에 맞닿은 독립기초의 변이 줄기초의 끝과 한 줄인 것은 받치는 것이 아니다(830차)
  const long = [along[0]!, along[1]!].map((l, k) => l.some((x) => !(x.on && pads?.has(x.on)) && [x.a, x.b].some((p) => ((t) => (k ? t > a.b / 2 + 20 : t < -a.b / 2 - 20))(cross(a.u, sub(p, a.o))))));
  const mean = (edge[0]!.s + edge[1]!.s) / 2;
  return { s: mean, stop: { k: long[0] || long[1] ? 'line' : 'tip' }, edge, heart: mean };
}
/** 보 a의 변(t)이 보 b의 가까운 변과 만나는 데 */
function lineAt(a: Strip, t: number, b: Strip, way: 1 | -1): number {
  const k = cross(a.u, b.u);
  const s = [-b.b / 2, b.b / 2].map((q) => {
    const [p, r] = [at(a.o, a.u, 0, t), at(b.o, b.u, 0, q)];
    return cross(sub(r, p), b.u) / k;
  });
  return way > 0 ? Math.min(s[0]!, s[1]!) : Math.max(s[0]!, s[1]!);
}
const edgeAt = (e: End, t: number): number => {
  const l = e.edge;
  if (!l.length) return e.s;
  if (t <= l[0]!.t) return l[0]!.s;
  for (let i = 1; i < l.length; i++) if (t <= l[i]!.t) return ((p, q) => (q.t > p.t ? p.s + ((q.s - p.s) * (t - p.t)) / (q.t - p.t) : q.s))(l[i - 1]!, l[i]!);
  return l.at(-1)!.s;
};
/** 두 끝 사이의 넓이: 폭을 따라 꺾이는 데마다 나눠 더한다 */
function areaBetween(p: End, q: End, b: number): number {
  const ts = [...new Set([-b / 2, b / 2, ...p.edge.map((e) => e.t), ...q.edge.map((e) => e.t)])].filter((t) => Math.abs(t) <= b / 2).sort((x, y) => x - y);
  let n = 0;
  for (let i = 1; i < ts.length; i++) n += (((edgeAt(q, ts[i - 1]!) - edgeAt(p, ts[i - 1]!) + edgeAt(q, ts[i]!) - edgeAt(p, ts[i]!)) / 2) * (ts[i]! - ts[i - 1]!));
  return n;
}
const without = ([a, b]: [number, number], cuts: Runs): Runs => {
  const out: Runs = [];
  let s = a;
  for (const [x, y] of cuts) {
    if (y < a || x > b) continue;
    if (x > s + 1e-6) out.push([s, Math.min(x, b)]);
    s = Math.max(s, y);
  }
  if (b > s + 1e-6) out.push([s, b]);
  return out;
};
