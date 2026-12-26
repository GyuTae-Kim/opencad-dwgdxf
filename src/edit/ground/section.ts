/**
 * 지반과 계획을 선을 따라 자른다(TERRAIN — 805차): 종단은 중심선을 따라, 횡단은 중심선에 직각으로. 길이는 m이고 세로를 늘이는 것은 그릴 때의 일이다: 넓이는 여기서 늘이지 않은 값으로 셈한다.
 *  - 횡단의 왼쪽은 측점이 커지는 쪽을 보고 선 왼쪽이다. 꺾인 데에서는 두 방향의 가운데로 직각을 잡는다
 *  - 평균 단면법: 이웃한 두 횡단의 넓이의 평균 × 중심선을 따라 잰 거리. 끝의 짧은 토막도 제 길이로 센다
 */
import { type Facet, type Finder, type P2, type Piece, type Plane, left, zAt } from './soup';

export interface Path {
  pts: readonly P2[];
  /** 점마다의 거리 */
  s: readonly number[];
  long: number;
}
export function pathOf(line: readonly P2[]): Path {
  const pts = line.filter((p, i) => !i || Math.hypot(p.x - line[i - 1]!.x, p.y - line[i - 1]!.y) > 1e-9);
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y));
  return { pts, s, long: s.at(-1)! };
}
/** 거리 s의 자리와 나아가는 방향 */
export function along({ pts, s }: Path, d: number): { p: P2; u: P2 } {
  const dir = (i: number): P2 => ((a, b, l) => ({ x: (b.x - a.x) / l, y: (b.y - a.y) / l }))(pts[i]!, pts[i + 1]!, s[i + 1]! - s[i]!);
  let i = 0;
  while (i < pts.length - 2 && s[i + 1]! <= d + 1e-9) i++;
  const [u, t] = [dir(i), d - s[i]!];
  const p = { x: pts[i]!.x + u.x * t, y: pts[i]!.y + u.y * t };
  if (i === 0 || t > 1e-6) return { p, u };
  const b = dir(i - 1);
  const [x, y] = [u.x + b.x, u.y + b.y];
  const l = Math.hypot(x, y);
  return { p, u: l > 1e-6 ? { x: x / l, y: y / l } : u };
}
/** 처음 · 간격마다 · 끝의 거리들 */
export function stations(long: number, every: number): number[] {
  const out: number[] = [];
  for (let i = 0; i * every < long - 1e-6; i++) out.push(i * every);
  return [...out, long];
}

/** 선이 지나는 조각들: 선을 따라 잰 거리의 구간. 두 조각의 맞댄 변을 따라가면 하나만 */
export function crossed<T extends { ring: readonly P2[] }>(find: Finder<T>, p: P2, q: P2): { f: T; a: number; b: number }[] {
  const long = Math.hypot(q.x - p.x, q.y - p.y);
  if (!(long > 0) || !find.list.length) return [];
  const u = { x: (q.x - p.x) / long, y: (q.y - p.y) / long };
  const seen = new Set<T>();
  const out: { f: T; a: number; b: number }[] = [];
  const n = Math.max(1, Math.min(64, Math.ceil(Math.sqrt(find.list.length))));
  for (let i = 0; i < n; i++) {
    const [c, d] = [i, i + 1].map((k) => ({ x: p.x + (u.x * long * k) / n, y: p.y + (u.y * long * k) / n })) as [P2, P2];
    find.near([Math.min(c.x, d.x), Math.min(c.y, d.y), Math.max(c.x, d.x), Math.max(c.y, d.y)], (f) => {
      if (seen.has(f)) return;
      seen.add(f);
      let [a, b] = [0, long];
      for (let k = 0; k < f.ring.length && a < b; k++) {
        const g = left(f.ring[k]!, f.ring[(k + 1) % f.ring.length]!);
        const [m, w] = [g(p), g(q)];
        // 한 끝이 변의 줄에 놓이고 다른 끝이 바깥이면 지나지 않는다. 둘 다 놓였으면 변을 따라간다
        if (m < 1e-9 && w < 1e-9) b = m < -1e-9 || w < -1e-9 ? -1 : b;
        else if (m < 0) a = Math.max(a, (m / (m - w)) * long);
        else if (w < 0) b = Math.min(b, (m / (m - w)) * long);
      }
      if (b - a > 1e-9) out.push({ f, a, b });
    });
  }
  out.sort((x, y) => x.a - y.a || y.b - x.b);
  let end = -Infinity;
  return out.flatMap((x) => {
    if (x.b <= end + 1e-9) return [];
    const a = Math.max(x.a, end);
    end = x.b;
    return [{ ...x, a }];
  });
}

export interface At {
  /** 선을 따라 잰 거리 */
  s: number;
  z: number;
}
/** 이어진 구간마다의 높이의 꺾은선 */
export function runsOf<T extends { ring: readonly P2[] }>(list: readonly { f: T; a: number; b: number }[], p: P2, u: P2, plane: (f: T) => Plane): At[][] {
  const out: At[][] = [];
  for (const { f, a, b } of list) {
    const z = (s: number): number => zAt(plane(f), { x: p.x + u.x * s, y: p.y + u.y * s });
    const last = out.at(-1);
    const joined = last && a - last.at(-1)!.s < 1e-6;
    const run = joined ? last : [];
    if (!joined) out.push(run);
    if (!joined || Math.abs(run.at(-1)!.z - z(a)) > 1e-6) run.push({ s: a, z: z(a) });
    run.push({ s: b, z: z(b) });
  }
  // 한 줄에 놓인 가운데 점은 뺀다
  return out.map((r) => r.reduce<At[]>((l, c) => {
    const [a, b] = [l.at(-2), l.at(-1)];
    if (a && b && c.s - b.s > 1e-9 && b.s - a.s > 1e-9 && Math.abs((b.z - a.z) * (c.s - a.s) - (c.z - a.z) * (b.s - a.s)) <= 1e-7 * (c.s - a.s)) l.pop();
    l.push(c);
    return l;
  }, []));
}
/** 그 거리의 높이. 없으면 null. 턱이 진 데면 앞의 것 */
export function zOf(runs: readonly At[][], s: number): number | null {
  for (const r of runs)
    for (let i = 1; i < r.length; i++) {
      const [a, b] = [r[i - 1]!, r[i]!];
      if (s >= a.s - 1e-6 && s <= b.s + 1e-6 && b.s > a.s) return a.z + ((b.z - a.z) * Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s))));
    }
  return null;
}

export interface Cut {
  ground: At[][];
  plan: At[][];
}
export interface Cross extends Cut {
  s: number;
  p: P2;
  /** 나아가는 방향 */
  u: P2;
  /** 깎는 넓이와 쌓는 넓이(m²) */
  cut: number;
  fill: number;
}
/** 중심선에 직각으로 자른 것. ground와 plan의 s는 중심에서 잰 거리: 왼쪽이 음수 */
export function crossAt(path: Path, s: number, [l, r]: readonly [number, number], ground: Finder<Facet>, work: Finder<Piece> | null): Cross {
  const { p, u } = along(path, s);
  const right = { x: u.y, y: -u.x };
  const [a, b] = [{ x: p.x - right.x * l, y: p.y - right.y * l }, { x: p.x + right.x * r, y: p.y + right.y * r }];
  const shift = (runs: At[][]): At[][] => runs.map((x) => x.map((c) => ({ s: c.s - l, z: c.z })));
  const pieces = work ? crossed(work, a, b) : [];
  const sums = [0, 0];
  for (const { f, a: from, b: to } of pieces) {
    const d = (t: number): number => ((c) => Math.abs(zAt(f.p, c) - zAt(f.g, c)))({ x: a.x + right.x * t, y: a.y + right.y * t });
    sums[f.cut ? 0 : 1]! += ((d(from) + d(to)) / 2) * (to - from);
  }
  return { s, p, u, ground: shift(runsOf(crossed(ground, a, b), a, right, (f) => f)), plan: shift(runsOf(pieces, a, right, (f) => f.p)), cut: sums[0]!, fill: sums[1]! };
}
/** 중심선을 따라 자른 것. s는 측점의 거리 */
export function alongCut({ pts, s }: Path, ground: Finder<Facet>, work: Finder<Piece> | null): Cut {
  const out: Cut = { ground: [], plan: [] };
  const put = (to: At[][], runs: At[][], by: number): void => {
    for (const r of runs) {
      const own = r.map((c) => ({ s: c.s + by, z: c.z }));
      const last = to.at(-1);
      if (last && Math.abs(last.at(-1)!.s - own[0]!.s) < 1e-6) last.push(...own.slice(Math.abs(last.at(-1)!.z - own[0]!.z) < 1e-6 ? 1 : 0));
      else to.push(own);
    }
  };
  for (let i = 1; i < pts.length; i++) {
    const [p, q] = [pts[i - 1]!, pts[i]!];
    const l = s[i]! - s[i - 1]!;
    const u = { x: (q.x - p.x) / l, y: (q.y - p.y) / l };
    put(out.ground, runsOf(crossed(ground, p, q), p, u, (f) => f), s[i - 1]!);
    if (work) put(out.plan, runsOf(crossed(work, p, q), p, u, (f) => f.p), s[i - 1]!);
  }
  return out;
}
/** 평균 단면법: 구간마다의 양과 모두 */
export function endAreas(list: readonly Pick<Cross, 's' | 'cut' | 'fill'>[]): { steps: { cut: number; fill: number }[]; cut: number; fill: number } {
  const steps = list.map((c, i) => ((b) => (b ? { cut: ((b.cut + c.cut) / 2) * (c.s - b.s), fill: ((b.fill + c.fill) / 2) * (c.s - b.s) } : { cut: 0, fill: 0 }))(list[i - 1]));
  return { steps, cut: steps.reduce((n, x) => n + x.cut, 0), fill: steps.reduce((n, x) => n + x.fill, 0) };
}
