/**
 * 같은 밝기의 선(ROOMLIGHT — 826차). 화면을 모른다. 길이는 mm, 밝기는 lx. AutoCAD에 같은 기능이 없어 모두 정한 것이다
 *  - 방을 덮는 칸의 귀와 가운데(등이 든 칸이면 그 등의 바로 아래)에서 밝기를 내고, 칸을 나눈 세모마다 그 밝기를 지나는 데를 잇는다. 지나는 자리는 변을 따라 반씩 좁혀 찾고, 이은 선이 3 mm 넘게 벗어나는 데는 더 나눈다
 *  - 벽 속의 점은 가장 가까운 방 안의 점에서 보이는 등만 본 밝기다: 선이 벽까지 이어진다. 그런 뒤 방의 둘레와 기둥에서 자른다
 *  - 기둥의 그늘처럼 밝기가 갑자기 바뀌는 데에서는 그 그늘의 가장자리를 따라간다
 *  - 칸의 점들에서 모두 보이는 등은 그 칸에서 늘 보이는 것으로 본다: 가리는지는 그늘의 가장자리가 지나는 칸에서만 다시 본다
 * 일의 양: 칸의 수 × 등의 수 × 변의 수, 지나는 변의 수 × 좁히는 횟수 × 등의 수
 */
import type { Vec2 } from '../../core/model';
import { cross, far, mid, sub, toSeg } from '../runs/plane';
import { type Lit, type Shape, boxOf, frameOf, inside, luxOf, sightIn } from './calc';

export interface IsoLine {
  /** 밝기(lx) */
  v: number;
  pts: Vec2[];
  closed: boolean;
}
/** 칸의 크기(mm)와 칸의 수의 어림. 넓은 방은 칸을 넓힌다 */
const [CELL, MANY] = [250, 12_000];
/** 이은 선이 이만큼 벗어나면 더 나누고, 이보다 덜 꺾인 점은 뺀다(mm) */
const [BEND, FLAT] = [3, 1];
const AROUND = Array.from({ length: 72 }, (_, i) => (i * Math.PI) / 36);

export function isoOf(s: Shape, turn: number, list: readonly Lit[], levels: readonly number[]): IsoLine[] {
  if (!list.length || !levels.length) return [];
  const sees = sightIn(s);
  const sides = [s.ring, ...s.inner].flatMap((r) => r.map((a, i) => ({ a, b: r[(i + 1) % r.length]! })));
  /** 벽 속의 점에서 가장 가까운 방 안의 점 */
  const inward = (p: Vec2): Vec2 => {
    let best = { d: Infinity, p };
    for (const { a, b } of sides) {
      const { d, t } = toSeg(p, a, b);
      if (d >= best.d) continue;
      const q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const lean = Math.atan2(b.x - a.x, a.y - b.y);
      // 벽의 면에서 방 쪽으로. 뾰족한 귀에서는 두 벽의 어느 쪽도 방 밖이라 둘러 본다
      const at = [lean, lean + Math.PI, ...(t > 0 && t < 1 ? [] : AROUND)].map((k) => ({ x: q.x + 0.05 * Math.cos(k), y: q.y + 0.05 * Math.sin(k) })).find((x) => inside(s, x));
      if (at) best = { d, p: at };
    }
    return best.p;
  };
  /** 그 둘레에서 늘 보이는 등과, 보였다 안 보였다 하는 등 */
  interface Near { sure: Lit[]; maybe: Lit[] }
  const lux = (p: Vec2, { sure, maybe }: Near): number => {
    let e = 0;
    for (const l of sure) e += luxOf(l, p);
    if (!maybe.length) return e;
    const from = inside(s, p) ? p : inward(p);
    for (const l of maybe) ((v) => v > 0 && sees(l.at, from) && (e += v))(luxOf(l, p));
    return e;
  };
  // --- 칸 -----------------------------------------------------------------------------------
  const f = frameOf(turn);
  const [x0, y0, x1, y1] = boxOf(s.ring.map(f.to));
  const low = list.reduce((m, l) => (l.h > 0 ? Math.min(m, l.h) : m), Infinity);
  const step = Math.max(Math.min(CELL, low / 4), Math.sqrt(((x1 - x0) * (y1 - y0)) / MANY));
  const [n, m] = [Math.ceil((x1 - x0) / step) + 2, Math.ceil((y1 - y0) / step) + 2];
  const at = (i: number, j: number): Vec2 => f.back({ x: x0 + (i - 1) * step, y: y0 + (j - 1) * step });
  /** 방에 닿는 칸 */
  const cells: number[] = [];
  const touch = new Set<number>();
  for (const { a, b } of sides) {
    // 변이 지나는 칸: 칸보다 잘게 걸으며 그 둘레까지
    const k = Math.ceil(far(a, b) / (step / 2)) || 1;
    for (let t = 0; t <= k; t++) ((q) => ((i, j) => [-1, 0, 1].forEach((u) => [-1, 0, 1].forEach((v) => i + u >= 0 && i + u < n && j + v >= 0 && j + v < m && touch.add((j + v) * n + i + u))))(Math.floor((q.x - x0) / step) + 1, Math.floor((q.y - y0) / step) + 1))(f.to({ x: a.x + ((b.x - a.x) * t) / k, y: a.y + ((b.y - a.y) * t) / k }));
  }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) if (touch.has(j * n + i) || inside(s, mid(at(i, j), at(i + 1, j + 1)))) cells.push(j * n + i);
  // 가운데: 등이 든 칸이면 가장 밝은 등의 바로 아래. 작은 고리를 놓치지 않는다
  const hub = new Map<number, Vec2>();
  for (const l of [...list].sort((a, b) => a.h - b.h)) ((q) => ((k) => void (hub.has(k) || hub.set(k, l.at)))((Math.floor((q.y - y0) / step) + 1) * n + Math.floor((q.x - x0) / step) + 1))(f.to(l.at));
  const pts: Vec2[] = [];
  const es: number[] = [];
  /** 점마다 등마다 보이는지 */
  const seen: Uint8Array[] = [];
  const ids = new Map<number, number>();
  const add = (p: Vec2): number => {
    const from = inside(s, p) ? p : inward(p);
    const on = Uint8Array.from(list, (l) => Number(sees(l.at, from)));
    pts.push(p);
    seen.push(on);
    es.push(list.reduce((e, l, i) => (on[i] ? e + luxOf(l, p) : e), 0));
    return pts.length - 1;
  };
  /** 그 점들 사이에서: 모두에서 보이는 등은 늘 보이는 것으로, 어디에서도 보이지 않는 등은 없는 것으로 본다. 그을 밝기의 1/1000도 주지 못하는 먼 등은 반 넘게 보이면 보이는 것이다 */
  const near = (l: readonly number[], v: number): Near => {
    const out: Near = { sure: [], maybe: [] };
    list.forEach((x, i) => {
      const k = l.reduce((m, j) => m + seen[j]![i]!, 0);
      if (!k) return;
      if (k === l.length) out.sure.push(x);
      else {
        // 원뿔의 밖이라 0인 점이 있으니 가장 밝은 점에서 본다
        const e = l.reduce((m, j) => Math.max(m, luxOf(x, pts[j]!)), 0);
        if (!e || e > 1e-3 * v) out.maybe.push(x);
        else if (2 * k > l.length) out.sure.push(x);
      }
    });
    return out;
  };
  const node = (i: number, j: number): number => ((k) => ids.get(k) ?? ((id) => (ids.set(k, id), id))(add(at(i, j))))(j * (n + 1) + i);
  const tris = cells.flatMap((c) => {
    const [i, j] = [c % n, Math.floor(c / n)];
    const q = [node(i, j), node(i + 1, j), node(i + 1, j + 1), node(i, j + 1)];
    const o = add(hub.get(c) ?? mid(at(i, j), at(i + 1, j + 1)));
    return q.map((a, k): [number, number, number] => [a, q[(k + 1) % 4]!, o]);
  });
  // --- 선 -----------------------------------------------------------------------------------
  const out: IsoLine[] = [];
  const big = pts.length;
  for (const v of levels) {
    const up = (i: number): boolean => es[i]! >= v;
    const spot = new Map<number, Vec2>();
    const next = new Map<number, number[]>();
    for (const t of tris) {
      const on = [0, 1, 2].flatMap((k) => ((a, b) => (up(a) === up(b) ? [] : [Math.min(a, b) * big + Math.max(a, b)]))(t[k]!, t[(k + 1) % 3]!));
      if (on.length !== 2) continue;
      for (const [a, b] of [[on[0]!, on[1]!], [on[1]!, on[0]!]] as const) ((l) => (l ? void l.push(b) : void next.set(a, [b])))(next.get(a));
    }
    const where = (k: number): Vec2 => {
      let p = spot.get(k);
      if (!p) ((a, b) => spot.set(k, (p = up(a) ? halve(pts[a]!, pts[b]!, v, near([a, b], v)) : halve(pts[b]!, pts[a]!, v, near([a, b], v)))))(Math.floor(k / big), k % big);
      return p!;
    };
    const left = new Set(next.keys());
    const follow = (from: number): number[] => {
      const row = [from];
      left.delete(from);
      for (let k: number | undefined = from; k !== undefined; ) {
        k = next.get(k)!.find((x) => left.has(x));
        if (k !== undefined) (left.delete(k), row.push(k));
      }
      return row;
    };
    const rows = [...next].flatMap(([k, l]) => (l.length === 1 && left.has(k) ? [{ row: follow(k), closed: false }] : []));
    for (const k of next.keys()) if (left.has(k)) rows.push({ row: follow(k), closed: true });
    for (const { row, closed } of rows) {
      const keys = closed ? [...row, row[0]!] : row;
      const line = keys.map(where);
      const fine = [line[0]!, ...line.slice(1).flatMap((b, i) => [...bend(line[i]!, b, v, 7, near([...new Set([keys[i]!, keys[i + 1]!].flatMap((k) => [Math.floor(k / big), k % big]))], v)), b])];
      for (const piece of clip(fine, closed)) out.push({ v, ...piece });
    }
  }
  return out;

  /** hi에서는 v보다 밝고 lo에서는 어둡다: 그 사이에서 바뀌는 자리. 두 끝의 밝기로 어림한 자리를 보되, 셋째마다 가운데를 본다(밝기가 갑자기 바뀌는 데에서도 좁혀지게) */
  function halve(hi: Vec2, lo: Vec2, v: number, by: Near): Vec2 {
    let [a, b] = [hi, lo];
    let [ea, eb] = [lux(a, by), lux(b, by)];
    for (let i = 0; i < 40 && far(a, b) > 0.01; i++) {
      const t = i % 3 === 2 || !(ea > eb) ? 0.5 : Math.min(0.95, Math.max(0.05, (ea - v) / (ea - eb)));
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const e = lux(p, by);
      if (Math.abs(e - v) < 1e-5 * v) return p;
      if (e >= v) [a, ea] = [p, e];
      else [b, eb] = [p, e];
    }
    return mid(a, b);
  }
  /** 두 점 사이에 더 넣을 점들. 가운데와, 그늘의 가장자리가 지날 수 있는 데에서는 두 끝 곁에서도 옆으로 벗어난 만큼을 본다 */
  function bend(a: Vec2, b: Vec2, v: number, deep: number, by: Near): Vec2[] {
    const l = far(a, b);
    if (!deep || l < 4 * BEND) return [];
    const u = { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
    for (const t of by.maybe.length ? [0.5, 0.2, 0.8] : [0.5]) {
      const c = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const off = (d: number): Vec2 => ({ x: c.x + u.x * d, y: c.y + u.y * d });
      const up = (d: number): boolean => lux(off(d), by) >= v;
      if (up(BEND) !== up(-BEND)) continue;
      const here = up(0);
      const d = [0.06, 0.12, 0.25, 0.5, 1].flatMap((k) => [k * l, -k * l]).find((x) => Math.abs(x) > BEND && up(x) !== here);
      if (d === undefined) continue;
      const p = here ? halve(c, off(d), v, by) : halve(off(d), c, v, by);
      return [...bend(a, p, v, deep - 1, by), p, ...bend(p, b, v, deep - 1, by)];
    }
    return [];
  }
  /** 방 안의 토막들만. 거의 곧은 점은 뺀다 */
  function clip(line: readonly Vec2[], closed: boolean): { pts: Vec2[]; closed: boolean }[] {
    const rows: Vec2[][] = [];
    let now: Vec2[] | null = null;
    let whole = closed;
    line.slice(1).forEach((b, i) => {
      const a = line[i]!;
      const d = sub(b, a);
      const cuts = sides.flatMap((e) => {
        const w = sub(e.b, e.a);
        const k = cross(d, w);
        if (Math.abs(k) < 1e-9) return [];
        const [t, r] = [cross(sub(e.a, a), w) / k, cross(sub(e.a, a), d) / k];
        return t > 1e-9 && t < 1 - 1e-9 && r >= -1e-9 && r <= 1 + 1e-9 ? [t] : [];
      }).sort((p, q) => p - q);
      const on = (t: number): Vec2 => ({ x: a.x + d.x * t, y: a.y + d.y * t });
      const marks = [0, ...cuts, 1];
      for (let k = 1; k < marks.length; k++) {
        const [s0, s1] = [marks[k - 1]!, marks[k]!];
        if ((s1 - s0) * Math.hypot(d.x, d.y) < 1e-6) continue;
        if (!inside(s, on((s0 + s1) / 2))) {
          [now, whole] = [null, false];
          continue;
        }
        if (!now) rows.push((now = [on(s0)]));
        now.push(on(s1));
      }
    });
    // 닫힌 고리를 자른 것이면 처음과 끝이 한 토막이다
    if (closed && !whole && rows.length > 1 && far(rows[0]![0]!, rows.at(-1)!.at(-1)!) < 1e-6) rows[0] = [...rows.pop()!, ...rows[0]!.slice(1)];
    return rows.flatMap((r) => {
      const thin = tidy(r);
      const long = thin.slice(1).reduce((t, p, i) => t + far(thin[i]!, p), 0);
      if (long < 10) return [];
      return [whole ? { pts: thin.slice(0, -1), closed: true } : { pts: thin, closed: false }];
    });
  }
}
/** 곧은 데의 점을 뺀다: 남긴 두 점을 이은 줄에서 FLAT 안의 것 */
function tidy(line: readonly Vec2[]): Vec2[] {
  const keep = new Set([0, line.length - 1]);
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let [best, k] = [FLAT, -1];
    for (let x = i + 1; x < j; x++) ((d) => d > best && ([best, k] = [d, x]))(toSeg(line[x]!, line[i]!, line[j]!).d);
    if (k > 0) (keep.add(k), stack.push([i, k], [k, j]));
  }
  return line.filter((_, i) => keep.has(i));
}
