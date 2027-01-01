/**
 * 둘레만 그린 지붕에서 마루 · 추녀 · 골을 셈한다(ROOFQTY — 828차). 화면을 모른다. mm. AutoCAD에 같은 기능이 없어 모두 정한 것이다
 *  - 처마는 모두 한 높이다. 처마 변마다 안으로 오르는 기운 평면을 세우고, 높이를 올려 가며 그 높이의 등고선을 안으로 민다: 변은 1 ÷ 물매의 빠르기로 나란히 가고, 박공 변은 제자리에 선다. 등고선의 귀가 지나간 자리가 마루 · 추녀 · 골이다
 *  - 변이 없어지거나 오목한 귀가 맞은편 변에 닿으면 등고선을 다시 잇는다: 그 높이에서 꼭 겹친 두 변은 걷어 수평한 마루로 남기고, 닿은 데에서 갈라진 고리는 저마다 간다. 한 점에 여럿이 모여도 한꺼번에 본다
 *  - 풀 수 없으면 그리지 않고 어디서 왜 그런지 답한다: 나란한 두 변의 물매가 달라 어느 것이 위인지 모름(parallel), 박공이 오목한 귀에 닿아 벽이 지붕 위로 섬(notch), 그 밖(lost)
 *  - 20 mm보다 짧은 변은 처마가 아니라 선이 어긋난 것이다(831차): 방향에 뜻이 없어, 그대로 밀면 1 mm짜리 변이 온 지붕을 기울인다. 양옆의 변을 이어 한 귀로 본다
 *  - 끝에 변마다의 면이 닫히고 넓이의 합이 둘레 안과 같은지 본다
 * 일의 양: 사건(변의 수쯤)마다 오목한 귀의 수 × 변의 수
 */
import type { Vec2 } from '../../core/model';
import { Grid, add, cross, dot, far, mid, sub, unit } from '../runs/plane';

/** 지붕 둘레의 변 하나. 지붕이 왼쪽이다. g = 물매, null이면 박공 */
export interface Rim {
  a: Vec2;
  b: Vec2;
  g: number | null;
}
/** 셈한 선: a → b의 왼쪽과 오른쪽 면의 변(차례)과, 처마에서 잰 두 끝의 높이 */
export interface Fold {
  a: Vec2;
  b: Vec2;
  za: number;
  zb: number;
  l: number;
  r: number;
  name: 'ridge' | 'hip' | 'valley' | 'bend';
}
export interface Stuck {
  at: Vec2;
  why: 'parallel' | 'notch' | 'lost';
}
/** 한 점으로 보는 거리 · 마치고 나서 한 점으로 모으는 거리(mm): 1 ~ 2 mm 어긋난 둘레에서 마루가 1 mm짜리로 갈리지 않게 */
const [EPS, GATHER] = [0.02, 5];
/** 이보다 짧은 변은 처마로 보지 않는다(mm) */
const GRIT = 20;

interface Edge {
  /** 처음의 자리, 방향, 안쪽, 빠르기(높이 1에 가는 거리) */
  a: Vec2;
  u: Vec2;
  n: Vec2;
  w: number;
}
/** 고리의 귀: 거기서 떠나는 변과 지금의 자리 */
interface Node {
  e: number;
  p: Vec2;
}

/** 귀 하나: 거기서 떠나는 변과 자리, 짧은 변을 접은 데면 도면에 그려진 자리 */
interface Ear extends Node {
  drawn?: Vec2;
}
/** 짧은 변을 접은 둘레. 양옆의 변을 이은 점이 가까이 없으면(나란한 두 변이 몇 mm 비켜섬) 5 mm까지만 그 가운데로 모은다 */
function swept(ring: readonly Ear[]): Ear[] {
  const list = [...ring];
  for (let i = 0; i < list.length && list.length > 3; ) {
    const [o, x, y, z] = [list.at(i - 1)!, list[i]!, list[(i + 1) % list.length]!, list[(i + 2) % list.length]!];
    const long = far(x.p, y.p);
    if (long >= GRIT) {
      i++;
      continue;
    }
    const m = mid(x.p, y.p);
    const [u, v] = [unit(sub(x.p, o.p)), unit(sub(z.p, y.p))];
    const k = cross(u, v);
    const p = Math.abs(k) < 0.02 ? m : add(x.p, u, cross(sub(y.p, x.p), v) / k);
    const near = far(p, m) <= GRIT;
    if (!near && long >= GATHER) {
      i++;
      continue;
    }
    list[(i + 1) % list.length] = { e: y.e, p: near ? p : m, drawn: m };
    list.splice(i, 1);
    // 앞의 변도 이제 짧을 수 있다
    i = Math.max(0, i - 1);
  }
  return list;
}

/** 지붕 하나의 둘레(바깥은 반시계, 뚫린 데는 시계)에서. 변은 고리를 따라 이어져 있다 */
export function foldsOf(loops: readonly (readonly Rim[])[]): { folds: Fold[] } | { stuck: Stuck } {
  const o = loops[0]?.[0]?.a ?? { x: 0, y: 0 };
  const rims = loops.flat();
  let no = 0;
  const ears = loops.map((l) => swept(l.map((r): Ear => ({ e: no++, p: sub(r.a, o) }))));
  const ends = rims.map((r) => [sub(r.a, o), sub(r.b, o)] as [Vec2, Vec2]);
  const kept = new Set<number>();
  for (const l of ears) l.forEach((x, i) => (kept.add(x.e), (ends[x.e] = [x.p, l[(i + 1) % l.length]!.p])));
  const edges = ends.map(([a, b], i): Edge => ((u, g) => ({ a, u, n: { x: -u.y, y: u.x }, w: g === null ? 0 : 1 / g }))(unit(sub(b, a)), rims[i]!.g));
  let rings: Node[][] = ears;
  const raw: { a: Vec2; b: Vec2; za: number; zb: number; l: number; r: number }[] = [];
  const fail = (p: Vec2, why: Stuck['why']): { stuck: Stuck } => ({ stuck: { at: add(p, o), why } });
  /** 두 변이 처음부터 한 줄에 놓인 같은 평면인지 */
  const same = (i: number, j: number): boolean => i === j || ((p, q) => dot(p.u, q.u) > 0 && Math.abs(cross(p.u, q.u)) < 2e-5 && Math.abs(p.w - q.w) < 1e-9 * (1 + p.w) && Math.abs(dot(p.n, sub(q.a, p.a))) < 1)(edges[i]!, edges[j]!);
  /** 들어오는 변과 나가는 변 사이의 귀가 높이 1에 가는 만큼 */
  const speed = (i: number, j: number): Vec2 | Stuck['why'] => {
    const [p, q] = [edges[i]!, edges[j]!];
    const k = cross(p.u, q.u);
    if (same(i, j) || (Math.abs(k) < 2e-5 && dot(p.u, q.u) > 0 && Math.abs(p.w - q.w) < 1e-9 * (1 + p.w))) return { x: p.n.x * p.w, y: p.n.y * p.w };
    if (!p.w && !q.w) return { x: 0, y: 0 };
    // 마주 보고 거의 나란한 두 변의 귀는 빠르게 나아가는 거의 수평한 마루다: 1 mm 어긋나게 그린 네모
    if (dot(p.u, q.u) < 0 ? Math.abs(k) < 1e-9 : Math.abs(k) < 2e-3 && Math.abs(p.w - q.w) > 1e-6 * (1 + p.w)) return 'parallel';
    if (k < 0 && (!p.w || !q.w) && (p.w || q.w)) return 'notch';
    // 두 줄을 안으로 저마다의 빠르기로 밀었을 때 만나는 점
    return { x: (q.u.x * p.w - p.u.x * q.w) / k, y: (q.u.y * p.w - p.u.y * q.w) / k };
  };

  let z = 0;
  const most = 20 * rims.length + 100;
  for (let step = 0; rings.length; step++) {
    if (step > most) return fail(rings[0]![0]!.p, 'lost');
    const moves = rings.map((ring) => ring.map((x, i) => speed(ring.at(i - 1)!.e, x.e)));
    for (const [k, l] of moves.entries()) for (const [i, v] of l.entries()) if (typeof v === 'string') return fail(rings[k]![i]!.p, v);
    const go = moves as Vec2[][];
    // --- 다음 사건까지 오르는 높이 -----------------------------------------------------------
    let up = Infinity;
    rings.forEach((ring, k) =>
      ring.forEach((x, i) => {
        const j = (i + 1) % ring.length;
        const { u } = edges[x.e]!;
        const d = dot(sub(go[k]![j]!, go[k]![i]!), u);
        if (d < -1e-12) up = Math.min(up, Math.max(0, dot(sub(ring[j]!.p, x.p), u)) / -d);
      }),
    );
    rings.forEach((ring, k) =>
      ring.forEach((x, i) => {
        const before = ring.at(i - 1)!.e;
        if (cross(edges[before]!.u, edges[x.e]!.u) > -1e-9) return;
        const v = go[k]![i]!;
        rings.forEach((other, m) =>
          other.forEach((y, s) => {
            const t = (s + 1) % other.length;
            if (other === ring && (s === i || t === i)) return;
            const e = edges[y.e]!;
            const close = e.w - dot(e.n, v);
            const gap = dot(e.n, sub(x.p, y.p));
            if (close <= 1e-12 || gap < -EPS) return;
            const h = Math.max(0, gap) / close;
            if (h >= up) return;
            const p = add(x.p, v, h);
            if (dot(e.u, sub(p, add(y.p, go[m]![s]!, h))) >= -EPS && dot(e.u, sub(p, add(other[t]!.p, go[m]![t]!, h))) <= EPS) up = h;
          }),
        );
      }),
    );
    if (!Number.isFinite(up)) return fail(rings[0]![0]!.p, 'lost');
    // --- 거기까지 옮기고, 귀가 지나간 자리를 남긴다 ---------------------------------------------
    const spots: Vec2[] = [];
    const near = new Grid<number>(1);
    /** 그 자리의 점: 0.02 mm 안은 하나다 */
    const spot = (p: Vec2): number => {
      for (const i of near.near({ x: p.x - EPS, y: p.y - EPS }, { x: p.x + EPS, y: p.y + EPS })) if (far(spots[i]!, p) <= EPS) return i;
      near.put(spots.length, p, p);
      return spots.push(p) - 1;
    };
    const links: { a: number; b: number; e: number }[] = [];
    rings.forEach((ring, k) => {
      const to = ring.map((x, i) => add(x.p, go[k]![i]!, up));
      ring.forEach((x, i) => {
        if (far(x.p, to[i]!) > 1e-9) raw.push({ a: x.p, b: to[i]!, za: z, zb: z + up, l: ring.at(i - 1)!.e, r: x.e });
      });
      const ids = to.map(spot);
      ring.forEach((x, i) => ids[i] !== ids[(i + 1) % ids.length] && links.push({ a: ids[i]!, b: ids[(i + 1) % ids.length]!, e: x.e }));
    });
    z += up;
    // --- 닿은 데에서 변을 나누고, 꼭 겹친 두 변을 걷는다 --------------------------------------------
    const cut = links.flatMap(({ a, b, e }) => {
      const [p, q] = [spots[a]!, spots[b]!];
      const u = unit(sub(q, p));
      const on = spots.flatMap((c, i) => (i === a || i === b ? [] : ((d, s) => (Math.abs(cross(u, d)) <= EPS && s > 0 && s < far(p, q) ? [{ i, s }] : []))(sub(c, p), dot(u, sub(c, p))))).sort((x, y) => x.s - y.s);
      const ids = [a, ...on.map((x) => x.i), b];
      return ids.slice(1).map((id, i) => ({ a: ids[i]!, b: id, e, used: false }));
    });
    const outs = new Map<number, (typeof cut)[number][]>();
    for (const x of cut) ((l) => (l ? void l.push(x) : void outs.set(x.a, [x])))(outs.get(x.a));
    for (const x of cut) {
      const back = x.used ? undefined : outs.get(x.b)?.find((y) => y.b === x.a && !y.used);
      if (!back) continue;
      x.used = back.used = true;
      // 등고선의 오른쪽이 이미 지나간 면이다
      raw.push({ a: spots[x.a]!, b: spots[x.b]!, za: z, zb: z, l: back.e, r: x.e });
    }
    // --- 남은 변을 고리로: 들어온 쪽에서 시계 방향으로 처음 만나는 변이 같은 지붕의 것이다 ---------------
    const next: Node[][] = [];
    for (const first of cut) {
      if (first.used) continue;
      const walk = [first];
      first.used = true;
      for (let now = first; now.b !== first.a; ) {
        const back = unit(sub(spots[now.a]!, spots[now.b]!));
        const turn = (y: (typeof cut)[number]): number => ((d) => ((t) => (t <= 1e-9 ? t + 2 * Math.PI : t))(-Math.atan2(cross(back, d), dot(back, d))))(unit(sub(spots[y.b]!, spots[y.a]!)));
        const on = (outs.get(now.b) ?? []).filter((y) => !y.used);
        if (!on.length) return fail(spots[now.b]!, 'lost');
        now = on.reduce((m, y) => (turn(y) < turn(m) ? y : m));
        now.used = true;
        walk.push(now);
      }
      // 나뉘었다가 한 고리에 남은 한 변은 다시 하나다
      const ring = walk.map((x) => ({ e: x.e, p: spots[x.a]! })).filter((x, i, l) => l.at(i - 1)!.e !== x.e);
      if (ring.length > 2) next.push(ring);
      else return fail(spots[first.a]!, 'lost');
    }
    rings = next;
  }

  // --- 변마다의 면이 닫히는지, 넓이의 합이 맞는지 ---------------------------------------------------
  const sums = ends.map(([a, b], i) => (kept.has(i) ? { x: b.x - a.x, y: b.y - a.y, area: cross(a, b) / 2 } : { x: 0, y: 0, area: 0 }));
  const put = (e: number, a: Vec2, b: Vec2): void => ((s) => void ([s.x, s.y, s.area] = [s.x + b.x - a.x, s.y + b.y - a.y, s.area + cross(a, b) / 2]))(sums[e]!);
  for (const x of raw) (put(x.l, x.a, x.b), put(x.r, x.b, x.a));
  const wrong = sums.findIndex((s, i) => Math.hypot(s.x, s.y) > 1 || s.area < -1000 || (rims[i]!.g === null && Math.abs(s.area) > 1000));
  if (wrong >= 0) return { stuck: { at: rims[wrong]!.a, why: 'lost' } };
  // 접은 귀에서 나가는 선은 도면에 그려진 둘레에서 시작한다
  const bent = ears.flat().filter((x) => x.drawn);
  const back = (p: Vec2): Vec2 => add(bent.find((x) => far(x.p, p) <= GATHER)?.drawn ?? p, o);
  return { folds: tidy(raw.filter((x) => edges[x.l]!.w > 0 && edges[x.r]!.w > 0 && !same(x.l, x.r)), edges).map((x) => ({ ...x, a: x.za < GATHER ? back(x.a) : add(x.a, o), b: x.zb < GATHER ? back(x.b) : add(x.b, o) })) };
}

/** 5 mm 안의 점을 하나로 모으고, 두 선만 만나는 점에서 곧게 이어지는 같은 선을 잇고, 이름을 짓는다 */
function tidy(raw: readonly Omit<Fold, 'name'>[], edges: readonly Edge[]): Fold[] {
  const ends = raw.flatMap((x) => [x.a, x.b]);
  const near = new Grid<number>(100);
  ends.forEach((p, i) => near.put(i, p, p));
  const up = ends.map((_, i) => i);
  const top = (i: number): number => (up[i] === i ? i : (up[i] = top(up[i]!)));
  ends.forEach((p, i) => {
    for (const j of near.near({ x: p.x - GATHER, y: p.y - GATHER }, { x: p.x + GATHER, y: p.y + GATHER })) if (j < i && far(ends[j]!, p) <= GATHER) up[top(i)] = top(j);
  });
  const at = (i: number): Vec2 => ends[top(i)]!;
  const nodes = [...new Set(ends.map((_, i) => at(i)))];
  // 점을 5 mm 안으로 지나는 선은 거기서 나눈다
  const bits = raw.flatMap((x, i) => {
    const [a, b] = [at(2 * i), at(2 * i + 1)];
    if (a === b) return [];
    const [u, long] = [unit(sub(b, a)), far(a, b)];
    const on = nodes.flatMap((p) => ((d) => ((t) => (p !== a && p !== b && t > 0 && t < long && Math.abs(cross(u, d)) <= GATHER ? [{ p, t }] : []))(dot(u, d)))(sub(p, a))).sort((p, q) => p.t - q.t);
    const pts = [{ p: a, t: 0 }, ...on, { p: b, t: long }];
    return pts.slice(1).map((q, k) => ({ ...x, a: pts[k]!.p, b: q.p, za: x.za + ((x.zb - x.za) * pts[k]!.t) / long, zb: x.za + ((x.zb - x.za) * q.t) / long }));
  });
  // 두 점을 함께 잇는 선이 여럿이면 그 사이의 면은 실오라기다: 가장 바깥의 두 면만 남긴다
  let list: typeof bits = [];
  for (const x of bits) {
    const k = list.findIndex((y) => (y.a === x.a && y.b === x.b) || (y.a === x.b && y.b === x.a));
    const [had, y] = [list[k], k >= 0 && list[k]!.a !== x.a ? { ...x, a: x.b, b: x.a, za: x.zb, zb: x.za, l: x.r, r: x.l } : x];
    if (!had) list.push(x);
    else list[k] = had.r === y.l ? { ...had, r: y.r } : had.l === y.r ? { ...had, l: y.l } : had;
  }
  list = list.filter((x) => x.l !== x.r);
  for (let moved = true; moved; ) {
    moved = false;
    const by = new Map<Vec2, number[]>();
    list.forEach((x, i) => [x.a, x.b].forEach((p) => ((l) => (l ? void l.push(i) : void by.set(p, [i])))(by.get(p))));
    const gone = new Set<number>();
    for (const [p, own] of by) {
      const [i, j] = own as [number, number];
      if (own.length !== 2 || gone.has(i) || gone.has(j)) continue;
      const [x, y] = [list[i]!, list[j]!].map((s) => (s.b === p ? s : { a: s.b, b: s.a, za: s.zb, zb: s.za, l: s.r, r: s.l })) as [(typeof list)[number], (typeof list)[number]];
      // y도 p에서 끝나게 돌렸으니 왼쪽과 오른쪽이 서로 바뀐 것이 한 줄이다
      if (x.l !== y.r || x.r !== y.l || dot(unit(sub(p, x.a)), unit(sub(y.a, p))) < 0.9999) continue;
      list[i] = { ...x, b: y.a, zb: y.za };
      gone.add(j);
      moved = true;
    }
    list = list.filter((_, i) => !gone.has(i));
  }
  return list.map((x) => {
    const t = unit(sub(x.b, x.a));
    const m = { x: -t.y, y: t.x };
    // 면은 변의 안쪽으로 오른다. 선에서 멀어지며 오르면 그 선으로 낮아지는 것이다
    const [l, r] = [dot(edges[x.l]!.n, m) / edges[x.l]!.w, -dot(edges[x.r]!.n, m) / edges[x.r]!.w];
    return { ...x, name: l <= 1e-6 && r <= 1e-6 ? (Math.abs(x.za - x.zb) <= 0.02 * far(x.a, x.b) * Math.max(1 / edges[x.l]!.w, 1 / edges[x.r]!.w) ? 'ridge' : 'hip') : l >= -1e-6 && r >= -1e-6 ? 'valley' : 'bend' };
  });
}
