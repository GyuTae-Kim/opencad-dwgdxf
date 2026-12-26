/**
 * 붙은 조각들의 테두리(TERRAIN — 806차): 깎는 데와 쌓는 데를 도면에 두를 닫힌 선. 길이는 m. 정한 것
 *  - 이웃한 조각의 변은 서로 다른 데서 나뉘어 있다(지반의 세모와 계획의 조각이 다르다). 변마다 마주 본 변이 덮은 구간을 빼고 남은 것이 테두리다
 *  - 안쪽이 늘 왼쪽이다: 바깥 고리는 반시계, 빈 데의 고리는 시계 방향. 넓이를 모두 더하면 조각들의 넓이와 같다
 * 일의 양: 변마다 곁의 조각만 본다
 */
import { Finder, type P2, area } from './soup';

/** 한자리로 보는 거리(m) */
const SAME = 1e-5;
/** 이보다 좁은 고리는 높이가 거의 같은 데의 얼룩이다(m²) */
const LEAST = 0.01;

export function rimsOf(pieces: readonly { ring: readonly P2[] }[]): P2[][] {
  if (!pieces.length) return [];
  const find = new Finder(pieces);
  const segs: { a: P2; b: P2 }[] = [];
  for (const own of pieces)
    own.ring.forEach((p, i) => {
      const { ring } = own;
      const q = ring[(i + 1) % ring.length]!;
      const l = Math.hypot(q.x - p.x, q.y - p.y);
      if (l < SAME) return;
      const [ux, uy] = [(q.x - p.x) / l, (q.y - p.y) / l];
      const over: [number, number][] = [];
      find.near([Math.min(p.x, q.x) - SAME, Math.min(p.y, q.y) - SAME, Math.max(p.x, q.x) + SAME, Math.max(p.y, q.y) + SAME], (o) => {
        // 실처럼 가는 조각에서는 제 두 변이 마주 본다: 서로 지우면 그 조각이 막던 테두리가 끊긴다
        if (o === own) return;
        o.ring.forEach((a, k) => {
          const b = o.ring[(k + 1) % o.ring.length]!;
          const [ta, tb] = [(a.x - p.x) * ux + (a.y - p.y) * uy, (b.x - p.x) * ux + (b.y - p.y) * uy];
          // 거꾸로 가는 변만: 같은 쪽으로 가는 것은 제 변이거나 겹친 조각의 것이다
          if (ta - tb < SAME || ta < SAME || tb > l - SAME) return;
          if (Math.abs((a.y - p.y) * ux - (a.x - p.x) * uy) <= SAME && Math.abs((b.y - p.y) * ux - (b.x - p.x) * uy) <= SAME) over.push([tb, ta]);
        });
      });
      over.sort((m, n) => m[0] - n[0]);
      const at = (t: number): P2 => (t <= 0 ? p : t >= l ? q : { x: p.x + ux * t, y: p.y + uy * t });
      let from = 0;
      for (const [t0, t1] of [...over, [l, l] as const]) {
        if (t0 - from > SAME) segs.push({ a: at(from), b: at(Math.min(t0, l)) });
        from = Math.max(from, t1);
      }
    });
  return chained(segs);
}

/** 이어진 토막들을 고리로. 한 귀에서 여럿이 만나면 가장 왼쪽으로 꺾는 것: 귀만 닿은 두 자리가 한 고리로 섞이지 않는다 */
function chained(segs: readonly { a: P2; b: P2 }[]): P2[][] {
  // 셈의 끝자리만 다른 귀는 하나로 본다. 그러고도 길이가 없는 토막은 버린다
  const cell = 8 * SAME;
  const cells = new Map<string, number[]>();
  const pts: P2[] = [];
  const idOf = (p: P2): number => {
    const [cx, cy] = [Math.floor(p.x / cell), Math.floor(p.y / cell)];
    for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++) for (const k of cells.get(`${cx + dx},${cy + dy}`) ?? []) if (Math.hypot(pts[k]!.x - p.x, pts[k]!.y - p.y) <= cell / 2) return k;
    const k = pts.push(p) - 1;
    const at = `${cx},${cy}`;
    cells.set(at, [...(cells.get(at) ?? []), k]);
    return k;
  };
  const from = new Map<number, number[]>();
  for (const { a, b } of segs) {
    const [i, j] = [idOf(a), idOf(b)];
    if (i !== j) from.set(i, [...(from.get(i) ?? []), j]);
  }
  const out: P2[][] = [];
  for (const [start, list] of from)
    while (list.length) {
      const ring = [start];
      let [was, at] = [start, list.pop()!];
      while (at !== start) {
        ring.push(at);
        const more = from.get(at);
        if (!more?.length) break;
        const [p, q] = [pts[was]!, pts[at]!];
        const turn = (k: number): number => ((v) => Math.atan2((q.x - p.x) * (v.y - q.y) - (q.y - p.y) * (v.x - q.x), (q.x - p.x) * (v.x - q.x) + (q.y - p.y) * (v.y - q.y)))(pts[k]!);
        let best = 0;
        for (let k = 1; k < more.length; k++) if (turn(more[k]!) > turn(more[best]!)) best = k;
        [was, at] = [at, more.splice(best, 1)[0]!];
      }
      const neat = straight(ring.map((k) => pts[k]!));
      if (neat.length > 2 && Math.abs(area(neat)) > LEAST) out.push(neat);
    }
  return out.sort((m, n) => Math.abs(area(n)) - Math.abs(area(m)));
}

/** 곧게 이어진 점을 뺀다 */
function straight(ring: readonly P2[]): P2[] {
  let list = [...ring];
  for (let more = true; more && list.length > 3; ) {
    const kept: P2[] = [];
    list.forEach((p, i) => {
      const a = kept.at(-1) ?? list.at(-1)!;
      const b = list[(i + 1) % list.length]!;
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      const far = l > SAME ? Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l : Math.hypot(p.x - a.x, p.y - a.y);
      const on = (p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y) >= 0;
      if (far > SAME || !on) kept.push(p);
    });
    more = kept.length < list.length;
    list = kept;
  }
  return list;
}
