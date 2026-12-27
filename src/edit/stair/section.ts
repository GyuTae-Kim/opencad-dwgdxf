/**
 * 계단의 단면(STAIR — 811차). 첫 챌판의 앞면이 x = 0, 맨 아래층의 바닥이 y = 0인 mm 좌표의 그림. 규칙은 모두 정한 것이다
 *  - ㄷ자는 고른 구간을 자르고 다른 구간은 뒤에 보이는 것으로 그린다. 자른 것에 가린 데는 그리지 않는다. ㄱ자는 참에서 펼쳐 두 구간을 다 보인다
 *  - 계단판의 아랫면은 안쪽 귀들을 이은 선에서 직각으로 두께만큼 내린 선이고, 참과 바닥의 아랫면과 만나는 데서 꺾인다
 *  - 돌음계단과 나선(814차)은 재는 줄을 따라 편다: 디딤판이 모두 같아 곧은 계단 하나가 된다. 한 바퀴를 넘는 나선은 바로 위에 돌아 올라온 계단판을 가는 선으로 함께 보인다
 *  - 난간은 코끝에서 잰 높이로 이어진다. 층이 여럿이면 같은 계단을 층고마다 되풀이한다. 층고가 층마다 다르면(812차) 층마다의 계단을 참의 자리에 맞춰 잇는다
 */
import type { Vec2 } from '../../core/model';
import type { Gauge, Picture } from './plan';
import { type Stair, coverOf, headroom, heightOf, laneAt, mixedRises, spanOf, tiersOf } from './shape';

/** 닫힌 꼴의 안이거나 가장자리에 놓인 자리 */
function onOrIn(ring: readonly Vec2[], p: Vec2): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i]!, ring[j]!];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const l = Math.hypot(dx, dy);
    if (l > 0) {
      const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l;
      if (t > -1e-3 && t < l + 1e-3 && Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / l < 1e-3) return true;
    }
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
/** 선에서 꼴들에 가리지 않은 토막들 */
export function unhidden(a: Vec2, b: Vec2, rings: readonly (readonly Vec2[])[]): { a: Vec2; b: Vec2 }[] {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const cuts = [0, 1];
  for (const ring of rings)
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      const [ex, ey] = [q.x - p.x, q.y - p.y];
      const den = dx * ey - dy * ex;
      const l2 = dx * dx + dy * dy;
      // 나란한 변은 두 끝을 본다
      if (Math.abs(den) < 1e-9 * Math.sqrt(l2 * (ex * ex + ey * ey))) for (const c of [p, q]) cuts.push(((c.x - a.x) * dx + (c.y - a.y) * dy) / l2);
      else cuts.push(((p.x - a.x) * ey - (p.y - a.y) * ex) / den);
    });
  const at = [...new Set(cuts.filter((t) => t >= 0 && t <= 1))].sort((p, q) => p - q);
  const on = (t: number): Vec2 => ({ x: a.x + dx * t, y: a.y + dy * t });
  const out: { a: Vec2; b: Vec2; t: number }[] = [];
  for (let i = 1; i < at.length; i++) {
    const [s, t] = [at[i - 1]!, at[i]!];
    if ((t - s) * Math.hypot(dx, dy) < 1e-3 || rings.some((r) => onOrIn(r, on((s + t) / 2)))) continue;
    const had = out.at(-1);
    if (had && had.t === s) [had.b, had.t] = [on(t), t];
    else out.push({ a: on(s), b: on(t), t });
  }
  return out.map(({ a: p, b: q }) => ({ a: p, b: q }));
}

export function sectionOf(s: Stair, th: number, dims = true): Picture {
  const { spec, g } = s;
  const { slab, form, nosing, rail } = spec;
  const [left, right] = spanOf(s);
  const tiers = tiersOf(s);
  const last = tiers.at(-1)!;
  const [high, cover] = [heightOf(s), coverOf(last.stair) + last.dx];
  const you = form === 'you';
  const mine: 1 | 2 = you ? spec.cutRun : 1;
  const out: Picture = { lines: [], paths: [], words: [], dims: [] };
  const box = (x0: number, x1: number, z: number, t: number): Vec2[] => [{ x: x0, y: z }, { x: x1, y: z }, { x: x1, y: z - t }, { x: x0, y: z - t }];

  // 자른 것: 맨 아래 바닥, 층마다의 계단, 맨 위 바닥
  const rings: Vec2[][] = [box(left, right, 0, slab)];
  for (const [k, t] of tiers.entries()) {
    const { top, under } = laneAt(s, t, mine, !k);
    rings.push(trimmed([...top, ...[...under].reverse()], mine === 1 && !k));
  }
  if (mine === 1) rings.push(box(left, cover, high, slab));
  for (const pts of rings) out.paths.push({ pts, pen: 'cut', shut: true });

  // 뒤에 보이는 구간
  if (you)
    for (const [k, t] of tiers.entries()) {
      const lane = laneAt(s, t, mine === 1 ? 2 : 1, !k);
      for (const l of [lane.top, lane.under]) for (const [i, p] of l.entries()) if (i) for (const x of unhidden(l[i - 1]!, p, rings)) out.lines.push({ ...x, pen: 'edge' });
    }
  if (you && mine === 2) {
    const [, b, c] = box(left, cover, high, slab) as [Vec2, Vec2, Vec2, Vec2];
    for (const [p, q] of [[{ x: left, y: b.y }, b], [b, c], [c, { x: left, y: c.y }]] as const) for (const x of unhidden(p, q, rings)) out.lines.push({ ...x, pen: 'edge' });
  }

  // 난간: 코끝에서 잰 높이. 디딤판마다 살 하나
  if (rail > 0)
    for (const [k, t] of tiers.entries())
      for (const lane of (you ? [1, 2] : [1]) as (1 | 2)[]) {
        const { tips } = laneAt(s, t, lane, !k);
        const { runs, h: rise } = t.stair;
        const own = you ? [runs[lane - 1]!] : runs;
        let i = 0;
        const hand: Vec2[] = [];
        for (const r of own) {
          const part = tips.slice(i, i + r.n);
          i += r.n;
          part.forEach((p, j) => {
            const q = part[j + 1];
            if (!q) return;
            // 디딤판의 가운데에 선 살은 기운 난간까지
            const x = (p.x + q.x) / 2;
            for (const l of unhidden({ x, y: p.y }, { x, y: (p.y + q.y) / 2 + rail }, rings)) out.lines.push({ ...l, pen: 'rail' });
          });
          // 참에서는 반듯하게 가다가 다음 구간의 기울기로 오른다
          if (hand.length && part[0] && part[0].x - g > hand.at(-1)!.x) hand.push({ x: part[0].x - g, y: part[0].y - rise + rail });
          hand.push(...part.map((p) => ({ x: p.x, y: p.y + rail })));
        }
        // 곧게 이어지는 점은 하나로
        const line = hand.filter((p, j) => !hand[j - 1] || !hand[j + 1] || Math.abs((p.x - hand[j - 1]!.x) * (hand[j + 1]!.y - p.y) - (p.y - hand[j - 1]!.y) * (hand[j + 1]!.x - p.x)) > 1e-3);
        line.slice(1).forEach((q, j) => unhidden(line[j]!, q, rings).forEach((l) => out.lines.push({ ...l, pen: 'rail' })));
      }

  // 나선: 한 바퀴 위의 것. 편 단면에서는 옆으로 떨어져 있다
  const round = s.wind?.round ?? 0;
  if (round)
    for (const t of tiers)
      for (let q = 1; q * round < t.stair.runs[0]!.long; q++) {
        const { top, under } = laneAt(s, t, 1, false);
        const lo = -nosing;
        const hi = t.stair.runs[0]!.long - q * round;
        for (const l of [top, under])
          for (const [i, p] of l.entries()) {
            const o = l[i - 1];
            if (!o) continue;
            const [a, b] = [o, p].map((v) => ({ x: v.x - q * round, y: v.y })) as [Vec2, Vec2];
            const on = (x: number): Vec2 => (a.x === b.x ? a : { x, y: a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) });
            const [x0, x1] = [Math.max(lo, Math.min(a.x, b.x)), Math.min(hi, Math.max(a.x, b.x))];
            if (x1 < x0 - 1e-9 || (a.x !== b.x && x1 - x0 < 1e-6)) continue;
            for (const v of unhidden(a.x === b.x ? a : on(x0), a.x === b.x ? b : on(x1), rings)) out.lines.push({ ...v, pen: 'thin' });
          }
      }

  if (!dims) return out;
  const row = 4 * th;
  const upright = (y0: number, y1: number, x: number, each?: Gauge['each']): void => void out.dims.push({ p: { x: left, y: y0 }, q: { x: left, y: y1 }, at: { x, y: y0 }, turn: Math.PI / 2, ...(each ? { each } : {}) });
  for (const { stair, z } of tiers) {
    let y = z;
    for (const { n } of stair.runs) (upright(y, y + n * stair.h, left - row, { n, v: stair.h }), (y += n * stair.h));
    if (stair.runs.length > 1) upright(z, z + stair.n * stair.h, left - 2 * row);
  }
  // 층마다 다르면 모든 층을 더한 높이도
  if (mixedRises(spec) && tiers.length > 1) upright(0, high, left - (s.runs.length > 1 ? 3 : 2) * row);
  const flat = (x0: number, x1: number, y: number, on: number, each?: Gauge['each']): void => void (Math.abs(x1 - x0) > 1e-6 && out.dims.push({ p: { x: Math.min(x0, x1), y: on }, q: { x: Math.max(x0, x1), y: on }, at: { x: x0, y }, turn: 0, ...(each ? { each } : {}) }));
  const low = -slab;
  const [a, b] = [s.runs[0]!, s.runs[1]];
  const e = a.long - nosing;
  flat(-nosing, e, low - row, low, { n: a.n - 1, v: g });
  if (b && you) {
    flat(e, e + spec.landing, low - row, low);
    // 위의 치수는 맨 위층의 되돌아오는 구간의 것이다
    const c = last.stair.runs[1]!;
    const x = c.at.x + last.dx + nosing;
    flat(x, x - c.long, high + row, high, { n: c.n - 1, v: g });
  } else if (b) {
    const x = a.long + s.cross - nosing;
    flat(e, x, low - row, low);
    flat(x, x + b.long, low - row, low, { n: b.n - 1, v: g });
  }
  // 머리 위의 가장 낮은 데. 위의 바닥이 단보다 낮으면(음수) 잴 것이 없다: 치수는 음수를 적지 못한다
  const head = headroom(s);
  if (head && head.d > 0) out.dims.push({ p: { x: head.x, y: head.z }, q: { x: head.x, y: head.z + head.d }, at: { x: head.x, y: head.z }, turn: Math.PI / 2, say: 'head' });
  return out;
}
/** 맨 아래층의 첫 줄은 바닥 위에 서 있다: 바닥의 윗면을 따라가는 부분을 떼고 계단부터 닫는다 */
function trimmed(ring: Vec2[], floor: boolean): Vec2[] {
  if (!floor) return ring;
  return ring.slice(ring.findIndex((p) => p.x > -1e-9 && Math.abs(p.y) < 1e-9));
}
