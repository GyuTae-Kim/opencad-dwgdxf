/**
 * 드는 개수를 줄과 칸으로 늘어놓은 자리(ROOMLIGHT — 823차). 화면을 모른다. 모두 mm이고, 방의 방향으로 돌린 좌표에서 셈한다
 *  - 줄과 칸을 고르게 나눈 자리에서, 기구가 방 안에 온전히 들고 기둥과 피할 것에 걸리지 않는 데만 쓴다. 가운데는 방 안인데 걸린 자리는 그 줄이나 칸을 따라 가장 가까운 빈 데로 옮긴다(옆 기구와 겹치지 않게 사이의 절반까지)
 *  - 드는 개수보다 적지 않은 것 가운데 가장 적은 수, 같으면 두 쪽의 사이가 가장 비슷한 것. 두 쪽의 사이는 두 배 넘게 다르지 않게 하고(한 줄이면 줄이 놓인 폭이 사이의 두 배까지), 그런 것이 없으면 그 한계를 두지 않는다
 *  - 벽에서 첫 줄까지는 넣은 거리이거나, 비우면 사이의 절반
 *  - 바깥 줄이 모두 벽에 걸려 등이 한 줄에만 놓였으면 한 줄로 본다(833차): 비운 줄까지의 사이로 고르다고 하지 않는다
 */
import type { Vec2 } from '../../core/model';
import { meets } from '../runs/plane';
import { type Shape, areaOf, boxOf, frameOf, inRing } from './calc';

export interface LayOpt {
  /** 드는 개수 */
  n: number;
  /** 방의 방향으로 잰 기구의 크기 */
  w: number;
  d: number;
  /** 벽에서 첫 줄의 가운데까지. null이면 사이의 절반 */
  wall: number | null;
  /** 등 사이의 가장 먼 거리. null이면 정하지 않음 */
  most: number | null;
  /** 피할 것: 선들과, 그 안이 막힌 네모들(도면의 좌표) */
  lines: readonly (readonly [Vec2, Vec2])[];
  blocks: readonly (readonly Vec2[])[];
}
export interface Laid {
  /** 도면 좌표의 가운데들 */
  pts: Vec2[];
  /** 가로로 놓인 칸과 세로로 놓인 줄의 수, 그 사이 */
  cols: number;
  rows: number;
  su: number;
  sv: number;
  /** 옮긴 것과, 놓을 데가 없어 비운 것 */
  moved: number;
  lost: number;
  /** 드는 개수에 모자란다 */
  short: boolean;
  /** 등 사이의 가장 먼 거리를 지키지 못했다: 지키면 기구끼리 겹친다 */
  wide: boolean;
}
/** 옮겨 볼 걸음 */
const STEP = 25;

/** 나란한 두 선 사이(1 m 안)의 네모들: 보는 두 줄로 그린다 */
export function bandsOf(lines: readonly (readonly [Vec2, Vec2])[]): Vec2[][] {
  const out: Vec2[][] = [];
  lines.forEach(([a, b], i) => {
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l < 300) return;
    const [ux, uy] = [(b.x - a.x) / l, (b.y - a.y) / l];
    for (const [p, q] of lines.slice(i + 1)) {
      const at = [p, q].map((r) => ({ u: (r.x - a.x) * ux + (r.y - a.y) * uy, v: (r.y - a.y) * ux - (r.x - a.x) * uy }));
      const v = (at[0]!.v + at[1]!.v) / 2;
      if (Math.abs(at[0]!.v - at[1]!.v) > 5 || Math.abs(v) < 1 || Math.abs(v) > 1000) continue;
      const [u0, u1] = [Math.max(0, Math.min(at[0]!.u, at[1]!.u)), Math.min(l, Math.max(at[0]!.u, at[1]!.u))];
      if (u1 - u0 < 100) continue;
      out.push([[u0, 0], [u1, 0], [u1, v], [u0, v]].map(([u, w]) => ({ x: a.x + ux * u! - uy * w!, y: a.y + uy * u! + ux * w! })));
    }
  });
  return out;
}

export function arrange(s: Shape, turn: number, o: LayOpt): Laid | null {
  const f = frameOf(turn);
  const ring = s.ring.map(f.to);
  const [x0, y0, x1, y1] = boxOf(ring);
  const [W, D] = [x1 - x0, y1 - y0];
  if (!(W > 0 && D > 0)) return null;
  const solid = [...s.inner, ...o.blocks].map((r) => r.map(f.to));
  const near = (l: readonly Vec2[]): boolean => ((b) => b[0] <= x1 && b[2] >= x0 && b[1] <= y1 && b[3] >= y0)(boxOf(l));
  const blocks = solid.filter(near).map((r) => ({ r, b: boxOf(r) }));
  const edges = [...ring.map((p, i) => [p, ring[(i + 1) % ring.length]!] as const), ...blocks.flatMap(({ r }) => r.map((p, i) => [p, r[(i + 1) % r.length]!] as const)), ...o.lines.map(([a, b]) => [f.to(a), f.to(b)] as const).filter(near)];
  const [hw, hd] = [o.w / 2, o.d / 2];
  /** 그 자리에 놓을 수 있는지: 벽에 꼭 붙은 것은 걸린 것이 아니다 */
  const memo = new Map<number, boolean>();
  const fits = (x: number, y: number): boolean => {
    const key = Math.round((x - x0) * 16) * 0x4000000 + Math.round((y - y0) * 16);
    const had = memo.get(key);
    if (had !== undefined) return had;
    const [a, b, c, d] = [x - hw + 0.5, y - hd + 0.5, x + hw - 0.5, y + hd - 0.5];
    const q = [{ x: a, y: b }, { x: c, y: b }, { x: c, y: d }, { x: a, y: d }];
    const ok = inRing(ring, { x, y }) && !blocks.some(({ r, b: e }) => e[0] < c && e[2] > a && e[1] < d && e[3] > b && inRing(r, { x, y })) &&
      !edges.some(([p, r]) => Math.min(p.x, r.x) < c && Math.max(p.x, r.x) > a && Math.min(p.y, r.y) < d && Math.max(p.y, r.y) > b && ((p.x > a && p.x < c && p.y > b && p.y < d) || q.some((k, i) => meets(p, r, k, q[(i + 1) % 4]!))));
    memo.set(key, ok);
    return ok;
  };
  const along = (from: number, long: number, n: number): { at: number[]; gap: number } => {
    const wall = o.wall !== null && 2 * o.wall < long ? o.wall : null;
    if (n === 1 || wall === null) return { at: Array.from({ length: n }, (_, i) => from + (long * (i + 0.5)) / n), gap: long / n };
    const gap = (long - 2 * wall) / (n - 1);
    return { at: Array.from({ length: n }, (_, i) => from + wall + gap * i), gap };
  };
  /** enough보다 적게 놓이거나 limit보다 많이 놓이면 그만둔다 */
  const place = (cols: number, rows: number, enough: number, limit = Infinity): { pts: Vec2[]; moved: number; lost: number; used: [number, number] } | null => {
    const [us, vs] = [along(x0, W, cols), along(y0, D, rows)];
    const [mu, mv] = [Math.max(0, (us.gap - o.w) / 2), Math.max(0, (vs.gap - o.d) / 2)];
    const out = { pts: [] as Vec2[], moved: 0, lost: 0 };
    const [inU, inV] = [new Set<number>(), new Set<number>()];
    let left = cols * rows;
    for (const v of vs.at)
      for (const u of us.at) {
        if (out.pts.length + left-- < enough || out.pts.length > limit) return null;
        if (fits(u, v)) {
          out.pts.push({ x: u, y: v });
          (inU.add(u), inV.add(v));
          continue;
        }
        // 벽의 선에 꼭 놓인 자리는 방 안이다: 옮겨 본다
        if (![[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].some(([x, y]) => inRing(ring, { x: u + x!, y: v + y! }))) continue;
        let found: Vec2 | null = null;
        for (let k = STEP; !found && k <= Math.max(mu, mv); k += STEP) for (const [dx, dy] of [[k, 0], [-k, 0], [0, k], [0, -k]] as const) if (!found && Math.abs(dx) <= mu && Math.abs(dy) <= mv && fits(u + dx, v + dy)) found = { x: u + dx, y: v + dy };
        if (found) (out.pts.push(found), out.moved++, inU.add(u), inV.add(v));
        else out.lost++;
      }
    return { ...out, used: [inU.size, inV.size] };
  };
  const fill = Math.max(0.05, areaOf(s.ring) / (W * D));
  /** 놓을 수 있는 데의 몫: 기둥과 보가 많은 방에서는 줄과 칸을 더 잘게 나눠 본다 */
  const open = ((): number => {
    let n = 0;
    for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) if (fits(x0 + (W * (i + 0.5)) / 40, y0 + (D * (j + 0.5)) / 40)) n++;
    return Math.max(0.05, n / 1600);
  })();
  const most = o.most ?? Infinity;
  const least = (long: number): number => {
    for (let n = 1; ; n++) if (along(0, long, n).gap <= most + 1e-6) return n;
  };
  const [c0, r0] = [least(W), least(D)];
  type Pick = { got: NonNullable<ReturnType<typeof place>>; cols: number; rows: number; su: number; sv: number; off: number };
  // 놓일 몫은 개수가 많을수록 고르다: 많으면 덜 넉넉히 잡는다
  const share = open * (1 - 0.5 * Math.min(1, Math.sqrt(20 / o.n)));
  const search = (loose: boolean): Pick | null => {
    let best: Pick | null = null;
    const top = (): number => (best ? best.got.pts.length : Infinity) / share;
    // 칸 × 줄이 작은 것부터. 놓을 수 있는 데의 몫을 넉넉히 잡아, 더 적은 수가 나오기 어려울 때 그친다
    for (let all = Math.max(o.n, c0 * r0); all <= Math.min(top(), 4 * (o.n / fill) + 4 * c0 * r0 + 16); all++)
      for (let rows = r0; rows * c0 <= all; rows++) {
        if (all % rows) continue;
        const cols = all / rows;
        const [su, sv] = [along(0, W, cols).gap, along(0, D, rows).gap];
        // 사이가 기구보다 좁으면 옆의 것과 겹친다
        if ((cols > 1 && su < o.w) || (rows > 1 && sv < o.d)) continue;
        // 한 줄로 놓은 쪽은 좁은 것은 괜찮고 넓은 것만 안 된다
        if (!loose && ((su > 2 * sv && rows > 1) || (sv > 2 * su && cols > 1))) continue;
        const got = place(cols, rows, o.n, best?.got.pts.length);
        if (!got || got.pts.length < o.n) continue;
        const [nu, nv] = got.used;
        const [eu, ev] = [nu === 1 ? W : su, nv === 1 ? D : sv];
        if (Math.max(eu, ev) > most + 1e-6 || (!loose && ((eu > 2 * ev && nv > 1) || (ev > 2 * eu && nu > 1)))) continue;
        const off = Math.abs(Math.log(eu / ev));
        if (!best || got.pts.length < best.got.pts.length || (got.pts.length === best.got.pts.length && (off < best.off - 1e-9 || (off < best.off + 1e-9 && got.moved < best.got.moved)))) best = { got, cols, rows, su: eu, sv: ev, off };
      }
    return best;
  };
  const best = search(false) ?? search(true);
  if (best) return { pts: best.got.pts.map(f.back), cols: best.cols, rows: best.rows, su: best.su, sv: best.sv, moved: best.got.moved, lost: best.got.lost, short: false, wide: false };
  // 드는 개수를 놓을 데가 없다: 가장 가까운 줄과 칸에 놓을 수 있는 만큼
  const shrink = (n: number, long: number, size: number): number => {
    while (n > 1 && along(0, long, n).gap < size) n--;
    return n;
  };
  const cols = shrink(Math.max(c0, Math.round(Math.sqrt((o.n * W) / (D * fill))) || 1), W, o.w);
  const rows = shrink(Math.max(r0, Math.ceil(o.n / fill / cols)), D, o.d);
  const got = place(cols, rows, 0)!;
  const [su, sv] = [got.used[0] === 1 ? W : along(0, W, cols).gap, got.used[1] === 1 ? D : along(0, D, rows).gap];
  return got.pts.length ? { pts: got.pts.map(f.back), cols, rows, su, sv, moved: got.moved, lost: got.lost, short: got.pts.length < o.n, wide: Math.max(su, sv) > most + 1e-6 } : null;
}
