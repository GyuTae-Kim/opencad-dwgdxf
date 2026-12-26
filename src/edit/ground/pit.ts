/**
 * 바닥에서 비탈을 올린 터파기와 쌓기(TERRAIN — 805차). 정한 것이다
 *  - 비탈은 변마다의 평면이다. 귀에서는 두 평면을 그대로 늘여 만나게 한다: 네모 바닥이면 손으로 셈하는 각뿔대의 부피와 같다. 들어간 귀(ㄴ자의 안쪽)와 좁은 틈에서는 먼저 닿는 비탈이 이긴다
 *  - 비탈은 땅에 닿으면 끝난다: 골짜기 너머의 언덕까지 파지 않는다. 바닥에서 이어진 데만 센다
 */
import { type Facet, type P2, type Piece, Finder, area, common, keep, left, without } from './soup';
import { fillLoops } from './tin';

/** 꼭짓점의 겹침과 되돌아간 뾰족한 데를 걷고 반시계로 */
export function tidyRing(ring: readonly P2[], eps = 1e-6): P2[] {
  let r = ring.filter((p, i) => ((q) => Math.hypot(p.x - q.x, p.y - q.y) > eps)(ring[(i + ring.length - 1) % ring.length]!));
  for (let was = -1; was !== r.length && r.length > 2; ) {
    was = r.length;
    r = r.filter((p, i) => {
      const [a, b] = [r[(i + r.length - 1) % r.length]!, r[(i + 1) % r.length]!];
      const [ux, uy, vx, vy] = [p.x - a.x, p.y - a.y, b.x - p.x, b.y - p.y];
      const l = Math.hypot(ux, uy) * Math.hypot(vx, vy);
      return Math.abs(ux * vy - uy * vx) > 1e-9 * l;
    });
  }
  const s = r.reduce((n, p, i) => ((q) => n + (p.x - r[0]!.x) * (q.y - r[0]!.y) - (q.x - r[0]!.x) * (p.y - r[0]!.y))(r[(i + 1) % r.length]!), 0);
  return s < 0 ? r.reverse() : r;
}

/** 바닥의 바깥을 비탈마다 나눈다. 높이는 바닥의 변에서 바깥으로 잰 거리다(변의 평면끼리는 귀에서 만난다). reach까지 */
export function aprons(floor: readonly P2[], reach: number): Facet[] {
  const n = floor.length;
  if (n < 3 || !(reach > 0)) return [];
  const out = floor.map((p, i) => ((q) => ((l) => ({ x: (q.y - p.y) / l, y: -(q.x - p.x) / l }))(Math.hypot(q.x - p.x, q.y - p.y)))(floor[(i + 1) % n]!));
  /** 귀가 거리 1에 나가는 만큼 */
  const go = floor.map((_, i) => ((a, b) => ((k) => ({ x: (a.x + b.x) / k, y: (a.y + b.y) / k }))(Math.max(1e-3, 1 + a.x * b.x + a.y * b.y)))(out[(i + n - 1) % n]!, out[i]!));
  const slabs = floor.map((p, i): Facet => {
    const j = (i + 1) % n;
    const [q, u, v, o] = [floor[j]!, go[i]!, go[j]!, out[i]!];
    const l = Math.hypot(q.x - p.x, q.y - p.y);
    // 두 귀가 가까워지면 만나는 데까지만
    const shrink = ((q.x - p.x) * (u.x - v.x) + (q.y - p.y) * (u.y - v.y)) / l;
    const t = shrink > 0 ? Math.min(reach, l / shrink) : reach;
    const [far, near] = [{ x: p.x + u.x * t, y: p.y + u.y * t }, { x: q.x + v.x * t, y: q.y + v.y * t }];
    return { ring: t < reach ? [q, p, far] : [q, p, far, near], x: p.x, y: p.y, z: 0, a: o.x, b: o.y };
  });
  const inner = fillLoops([floor]) ?? [];
  const find = new Finder(slabs);
  return slabs.flatMap((s, i) => {
    let rest: P2[][] = [s.ring];
    const cut = (hole: readonly P2[]): void => void (rest = rest.flatMap((r) => (common(r, hole).length > 2 ? without(r, hole) : [r])));
    for (const t of inner) cut(t);
    const box = s.ring.reduce<[number, number, number, number]>((m, p) => [Math.min(m[0], p.x), Math.min(m[1], p.y), Math.max(m[2], p.x), Math.max(m[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
    find.near(box, (o, j) => {
      if (j === i || !rest.length) return;
      // 더 가까운 비탈이 덮은 데를 뺀다. 거리가 같으면 앞의 것이 갖는다
      const d = (p: P2): number => s.a * (p.x - s.x) + s.b * (p.y - s.y) - o.a * (p.x - o.x) - o.b * (p.y - o.y);
      const same = Math.abs(s.a - o.a) < 1e-12 && Math.abs(s.b - o.b) < 1e-12;
      if (same && Math.abs(d(o)) < 1e-9 && j > i) return;
      const hole = same && Math.abs(d(o)) < 1e-9 ? o.ring : keep(o.ring, d);
      if (hole.length > 2 && area(hole) > 1e-10) cut(hole);
    });
    return rest.map((ring) => ({ ...s, ring }));
  });
}

/** 바닥에 닿은 것(starts)에서 변을 맞대고 이어진 토막만 */
export function reached(pieces: readonly Piece[], starts: (p: Piece) => boolean): Piece[] {
  if (!pieces.length) return [];
  const find = new Finder(pieces);
  const at = new Map(pieces.map((p, i) => [p, i]));
  const done = new Uint8Array(pieces.length);
  // 이웃: 변마다 두 끝 가까이와 가운데의 바로 바깥을 덮는 것. 한쪽에서만 보여도 이웃이다
  const next: number[][] = pieces.map(() => []);
  pieces.forEach((p, i) =>
    p.ring.forEach((a, k) => {
      const b = p.ring[(k + 1) % p.ring.length]!;
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l < 1e-5) return;
      const [ux, uy] = [(b.x - a.x) / l, (b.y - a.y) / l];
      const e = Math.min(2e-6, l / 4);
      for (const t of [2 * e, l / 2, l - 2 * e]) {
        const c = { x: a.x + ux * t + uy * e, y: a.y + uy * t - ux * e };
        find.near([c.x, c.y, c.x, c.y], (q) => {
          const j = at.get(q)!;
          if (j !== i && q.ring.every((m, r) => left(m, q.ring[(r + 1) % q.ring.length]!)(c) >= -e)) next[i]!.push(j), next[j]!.push(i);
        });
      }
    }),
  );
  const queue = pieces.flatMap((p, i) => (starts(p) ? [i] : []));
  for (const i of queue) done[i] = 1;
  for (let i = queue.pop(); i !== undefined; i = queue.pop()) for (const j of next[i]!) if (!done[j]) (done[j] = 1), queue.push(j);
  return pieces.filter((_, i) => done[i]);
}
