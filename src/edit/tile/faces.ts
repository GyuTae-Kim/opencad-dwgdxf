/** 타일을 나눌 면을 짓는 것(TILELAYOUT — 820차): 전개도의 벽에서 문과 창을 뺀 것, 방의 바닥, 닫힌 도형. 화면을 모른다. 모두 mm */
import type { Vec2 } from '../../core/model';
import { cross, dot, far, sub, unit } from '../runs/plane';
import { type Loops, areaOf, boxOf, wound } from './cut';
import type { Face } from './lay';

export type Box = [number, number, number, number];
/** 네모에서 네모들을 뺀 테두리들: 테두리에 닿은 것은 물고, 속의 것은 구멍이다 */
export function carve([x0, y0, x1, y1]: Box, by: readonly Box[]): Loops {
  const line = (lo: number, hi: number, vs: readonly number[]): number[] => [lo, ...[...new Set(vs)].filter((v) => v > lo + 1e-6 && v < hi - 1e-6).sort((a, b) => a - b), hi];
  const xs = line(x0, x1, by.flatMap((b) => [b[0], b[2]]));
  const ys = line(y0, y1, by.flatMap((b) => [b[1], b[3]]));
  const on = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < xs.length - 1 && j < ys.length - 1 && ((x, y) => !by.some((b) => x > b[0] && x < b[2] && y > b[1] && y < b[3]))((xs[i]! + xs[i + 1]!) / 2, (ys[j]! + ys[j + 1]!) / 2);
  /** 속을 왼쪽에 둔 토막들: 시작하는 자리 → 끝나는 자리와 간 쪽 */
  const from = new Map<string, { to: [number, number]; d: number }[]>();
  const add = (a: [number, number], to: [number, number], d: number): void => ((l) => (l ? void l.push({ to, d }) : void from.set(a.join(), [{ to, d }])))(from.get(a.join()));
  for (let j = 0; j < ys.length - 1; j++)
    for (let i = 0; i < xs.length - 1; i++) {
      if (!on(i, j)) continue;
      if (!on(i, j - 1)) add([i, j], [i + 1, j], 0);
      if (!on(i + 1, j)) add([i + 1, j], [i + 1, j + 1], 1);
      if (!on(i, j + 1)) add([i + 1, j + 1], [i, j + 1], 2);
      if (!on(i - 1, j)) add([i, j + 1], [i, j], 3);
    }
  const out: Loops = [];
  for (const [key, list] of from)
    while (list.length) {
      const first = list.pop()!;
      const pts: Vec2[] = [];
      let at = key;
      for (let e: typeof first | undefined = first, was = -1; e; ) {
        const [i, j] = at.split(',').map(Number) as [number, number];
        if (e.d !== was) pts.push({ x: xs[i]!, y: ys[j]! });
        [at, was] = [e.to.join(), e.d];
        // 귀만 닿은 두 칸은 이어진 것이 아니다: 왼쪽으로 꺾는 것부터
        const next: (typeof first)[] = from.get(at)!;
        const turn = (x: typeof first): number => (x.d - was + 5) % 4;
        const go: typeof first | undefined = [...next, ...(at === key ? [first] : [])].reduce<typeof first | undefined>((m, x) => (!m || turn(x) > turn(m) ? x : m), undefined);
        if (go && go !== first) next.splice(next.indexOf(go), 1);
        e = go === first ? undefined : go;
      }
      if (pts.length > 3) out.push(pts);
    }
  return wound(out);
}

export interface WallAsk {
  w: number;
  /** 붙이는 높이: 아래와 위 */
  y0: number;
  y1: number;
  /** 벽의 두 끝에서 뺄 폭(음수면 더 나간다): 옆 벽의 타일의 두께 */
  cut: [number, number];
  /** 모서리 줄의 자리와 거기 숨은 옆면의 깊이. null이면 옆면이 없거나 모른다 */
  steps: { x: number; d: number | null }[];
  opens: Box[];
}
/** 전개도의 벽 하나: 모서리 줄마다 나눈 면들과, 그림에 보이지 않는 옆면들 */
export function wallFace({ w, y0, y1, cut, steps, opens }: WallAsk): Face {
  const [lo, hi] = [cut[0], w - cut[1]];
  if (y1 - y0 < 1 || hi - lo < 1) return { parts: [], sides: [] };
  const at = [lo, ...[...new Set(steps.map((s) => s.x))].filter((x) => x > lo + 0.5 && x < hi - 0.5).sort((a, b) => a - b), hi];
  return {
    parts: at.slice(1).flatMap((x, i) => ((l) => (l.length ? [l] : []))(carve([at[i]!, y0, x, y1], opens.filter((o) => o[2] > at[i]! && o[0] < x && o[3] > y0 && o[1] < y1)))),
    sides: steps.flatMap(({ d }) => (d !== null && d > 0.5 ? [{ w: d, y0, y1 }] : [])),
  };
}

/** 둘레를 안으로 물린다: 변마다 물릴 만큼. 이웃한 변이 한 줄이면 그 자리에서 턱이 진다 */
export function inset(ring: readonly Vec2[], by: readonly number[]): Vec2[] {
  const n = ring.length;
  const ccw = areaOf([ring]) > 0 ? 1 : -1;
  const lines = ring.map((a, i) => {
    const u = unit(sub(ring[(i + 1) % n]!, a));
    const d = by[i]! * ccw;
    return { u, a: { x: a.x - u.y * d, y: a.y + u.x * d } };
  });
  return ring.flatMap((p, i) => {
    const [s, t] = [lines[(i + n - 1) % n]!, lines[i]!];
    const k = cross(s.u, t.u);
    if (Math.abs(k) < 0.02) return ((q) => [{ x: p.x - s.u.y * q[0]!, y: p.y + s.u.x * q[0]! }, { x: p.x - t.u.y * q[1]!, y: p.y + t.u.x * q[1]! }])([by[(i + n - 1) % n]! * ccw, by[i]! * ccw]);
    const d = cross(sub(t.a, s.a), t.u) / k;
    return [{ x: s.a.x + s.u.x * d, y: s.a.y + s.u.y * d }];
  }).filter((p, i, all) => far(p, all[(i + all.length - 1) % all.length]!) > 1e-6);
}

/** 바닥의 축: 가장 긴 쪽의 변들이 놓인 방향. 두 쪽이 비슷하면 도면의 가로에 가까운 쪽 */
export function axisOf(ring: readonly Vec2[]): number {
  const quarter = Math.PI / 2;
  const list = ring.map((a, i) => ((d) => ({ l: Math.hypot(d.x, d.y), a: ((Math.atan2(d.y, d.x) % Math.PI) + Math.PI) % Math.PI }))(sub(ring[(i + 1) % ring.length]!, a)));
  const near = (p: number, q: number): boolean => ((d) => Math.min(d, Math.PI - d) < 0.01)(Math.abs(p - q));
  const sum = (a: number): number => list.reduce((n, e) => n + (near(e.a, a) ? e.l : 0), 0);
  const long = list.reduce((m, e) => (e.l > m.l + 1e-6 ? e : m), list[0]!);
  const best = list.reduce((m, e) => (sum(e.a) > sum(m.a) * 1.01 ? e : m), long);
  // 도면의 가로에서 -90° ~ 90°
  const flat = (a: number): number => (a > quarter + 1e-9 ? a - Math.PI : a);
  const other = flat((best.a + quarter) % Math.PI);
  const own = flat(best.a);
  return Math.abs(sum(best.a) - sum((best.a + quarter) % Math.PI)) <= 0.01 * sum(best.a) && Math.abs(other) < Math.abs(own) ? other : own;
}
/** 도면의 점들을 바닥의 축으로 옮긴 것과 그 원점. k = 도면 단위 하나의 mm */
export function floorFace(rings: readonly (readonly Vec2[])[], turn: number, k: number): { face: Face; o: Vec2 } {
  const [u, v] = [{ x: Math.cos(turn), y: Math.sin(turn) }, { x: -Math.sin(turn), y: Math.cos(turn) }];
  const p0 = rings[0]![0]!;
  const local = rings.map((r) => r.map((p) => ((d) => ({ x: dot(d, u) * k, y: dot(d, v) * k }))(sub(p, p0))));
  const b = boxOf(local);
  return {
    face: { parts: [wound(local.map((r) => r.map((p) => ({ x: p.x - b.x0, y: p.y - b.y0 }))))], sides: [] },
    o: { x: p0.x + (u.x * b.x0 + v.x * b.y0) / k, y: p0.y + (u.y * b.x0 + v.y * b.y0) / k },
  };
}

/** 면의 꼴을 적은 수들: 면마다 폭과 높이, 넓이와 일차 · 이차 모멘트. 넣은 그림이 지금의 면과 같은지 견준다. 콘센트 하나가 2 mm 옮겨져도 갈린다 */
export function printOf(face: Face): number[][] {
  const one = (loops: Loops): number[] => {
    const b = boxOf(loops);
    let [a, x, y, xx, yy, xy] = [0, 0, 0, 0, 0, 0];
    for (const l of loops)
      l.forEach((p, i) => {
        const q = l[(i + 1) % l.length]!;
        const c = cross(p, q);
        [a, x, y] = [a + c / 2, x + ((p.x + q.x) * c) / 6, y + ((p.y + q.y) * c) / 6];
        [xx, yy, xy] = [xx + ((p.x * p.x + p.x * q.x + q.x * q.x) * c) / 12, yy + ((p.y * p.y + p.y * q.y + q.y * q.y) * c) / 12, xy + ((p.x * q.y + 2 * p.x * p.y + 2 * q.x * q.y + q.x * p.y) * c) / 24];
      });
    return [b.x1 - b.x0, b.y1 - b.y0, a, x, y, xx, yy, xy];
  };
  return [...face.parts.map(one), ...face.sides.map((s) => [s.w, s.y0, s.y1])].map((l) => l.map((v) => Number(v.toPrecision(12))));
}
/** 변이 0.0002 mm쯤 어긋난 것까지는 같다 */
export function samePrint(a: readonly (readonly number[])[], b: readonly (readonly number[])[]): boolean {
  return a.length === b.length && a.every((p, i) => {
    const q = b[i]!;
    const long = (p[0] ?? 0) + (p[1] ?? 0);
    return p.length === q.length && p.every((v, k) => Math.abs(v - q[k]!) <= (p.length < 8 || k < 2 ? 0.2 : k < 3 ? 0.05 * long : 2e-4 * long ** (k < 5 ? 2 : 3)));
  });
}
