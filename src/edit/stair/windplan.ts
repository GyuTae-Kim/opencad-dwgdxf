/**
 * 돌음계단과 나선의 평면(STAIR — 814차). 좌표와 규칙은 곧은 계단의 평면(plan.ts)과 같다. 다른 것만 적는다. 모두 정한 것이다
 *  - 자른 선은 자르는 디딤판의 가운데를 지나는 단의 선을 따라 긋는다: 부채꼴 단에서도 한 단 안에 놓인다
 *  - UP · DN의 화살은 폭의 가운데를 따라 돈다. 재는 줄이 가운데에 가까우면 재는 줄과 바깥의 사이로 비킨다
 *  - 한 바퀴를 넘는 나선은 위에서 보이는 단만 그린다: 맨 위층은 마지막 한 바퀴, 가운데층은 이 층에서 오르는 단에 가리지 않은 것
 *  - 나선의 UP · DN 글은 바깥 동그라미 밖에 둔다. 안에서는 단과 겹친다
 */
import type { Vec2 } from '../../core/model';
import { type Picture, type PlanKind, RAIL, cutOf, pairOf } from './plan';
import { type Stair, coverOf } from './shape';
import { type Bent, type Wind, minus } from './wind';

export function planWound(whole: Stair, kind: PlanKind, th: number, dims: boolean, level: number): Picture {
  const { s: own, below } = pairOf(whole, kind, level);
  const [w, low] = [own.wind!, below.wind!];
  const { spec, g } = own;
  const { width, nosing, rail } = spec;
  const out: Picture = { lines: [], paths: [], words: [], dims: [] };
  const cut = kind === 'top' ? null : cutOf(own);
  /** 이 층의 단을 보이는 데까지(재는 줄을 따라) */
  const end = cut ? cut.u + nosing : w.long;
  const { round } = w;
  /** 아래층의 것을 꺾이는 구석에 맞춰 옮기는 길이 */
  const slip = round ? 0 : w.x - low.x;
  const at = (p: Vec2, dx = 0): Vec2 => ((q) => ({ x: q.x + dx, y: q.y }))(w.out(p));
  const line = (a: Vec2, b: Vec2, pen: Picture['lines'][number]['pen'], dx = 0): void => void (Math.hypot(a.x - b.x, a.y - b.y) > 1e-6 && out.lines.push({ a: at(a, dx), b: at(b, dx), pen }));
  const path = ({ pts, bows }: Bent, pen: Picture['paths'][number]['pen'], dx = 0, more: object = {}): void => void (pts.length > 1 && out.paths.push({ pts: pts.map((p) => ({ x: p.x + dx, y: p.y })), ...(bows.some((b) => b) ? { bows } : {}), pen, ...more }));

  // --- 보이는 데 ---
  const cover = kind === 'top' ? Math.max(0, coverOf(own) + nosing) : 0;
  let mine: [number, number][] = [[round ? Math.max(0, end - round) : 0, end]];
  if (cover > 0) for (let q = 0; q === 0 || q * round < w.long; q++) if ((mine = minus(mine, [q * round, q * round + cover])), !round) break;
  let under: [number, number][] = kind === 'mid' && cut ? [[round ? Math.max(0, low.long - round) : 0, low.long]] : [];
  if (under.length && !round) under = minus(under, [-Infinity, end - slip]);
  if (under.length && round) for (let q = 0; q * round < low.long; q++) under = minus(under, [q * round, q * round + end]);
  /** 나선에서 이미 그린 선의 각: 한 바퀴를 돌아 같은 자리에 오는 선은 하나만 */
  const rays: number[] = [];
  const fresh = (s: number): boolean => {
    if (!round) return true;
    const f = s / round;
    if (rays.some((v) => Math.abs(v - f - Math.round(v - f)) < 1e-9)) return false;
    return rays.push(f) > 0;
  };
  const parts = [...mine.map((r) => ({ r, of: w, dx: 0, open: 0 })), ...under.map((r) => ({ r, of: low, dx: slip, open: 2e-6 }))];
  for (const { r: [a, b], of, dx, open } of parts) {
    // 아래층의 단이 자른 선과 꼭 겹치면 자른 선만 남긴다
    for (let i = Math.ceil(a / g - 1e-6 + (a > 0 ? open : 0)); i < of.n && i * g <= b + 1e-6; i++) {
      if (!fresh(i * g)) continue;
      const { in: p, out: q, stub } = of.rule(i * g);
      line(p, q, 'edge', dx);
      if (stub) line(...stub, 'edge', dx);
    }
    for (const side of ['outer', 'inner'] as const) for (const x of of.side(side, a, b)) path(x, 'edge', dx);
    if (rail > 0) for (const x of of.rail(RAIL, a, b)) path(x, 'rail', dx);
    path(of.line(of.a, a, b), 'walk', dx);
  }
  // 덮은 바닥의 가장자리와, 거기서 내려다보는 데의 난간
  if (cover > 0 && Math.abs(cover / g - Math.round(cover / g)) > 1e-6) ((r) => line(r.in, r.out, 'edge'))(w.rule(cover));
  // 한 바퀴를 다 도는 나선은 그 자리에 돌아 올라온 단이 있다
  if (kind === 'top' && rail > 0 && !(round && w.long > round - g)) ((r) => line(r.in, r.out, 'rail'))(w.rule(cover - RAIL));
  // 맨 아래층에서 자른 선이 기둥에 닿기 전이면 기둥도 자른 선 너머다
  const ring = kind === 'low' && !round && w.along(0, end) < w.x - w.x0 - w.post / 2 - 1e-6 ? null : w.postRing();
  if (ring) path(ring, round ? 'cut' : 'edge', 0, { shut: true });
  if (cut) path({ pts: tear(w, end, g).map(w.out), bows: [] }, 'thin');

  // --- 걷는 선과 글 ---
  const mid = Math.abs(width / 2 - w.a) < 0.12 * width ? (w.a + width) / 2 : width / 2;
  const [up, down] = [`UP ${own.n}R`, `DN ${below.n}R`];
  if (kind !== 'top') path(w.arrow(mid, mine[0]?.[0] ?? 0, cut ? end - 0.45 * g : end, 1.5 * th), 'path', 0, { head: true });
  if (kind === 'top') ((from) => path(w.arrow(mid, w.long, from + (from > cover + 1e-6 ? 0.45 * g : 0), 1.5 * th), 'path', 0, { head: true }))(mine.at(-1)?.[0] ?? 0);
  if (under.length) ((from) => path(low.arrow(mid, low.long, Math.min(low.long - 0.1 * g, from + (from > 1e-6 ? 0.45 * g : 0)), 1.5 * th), 'path', slip, { head: true }))(under.at(-1)![0]);
  const half = (t: string): number => 0.4 * th * t.length + 0.6 * th;
  if (round) {
    const R = low.post / 2 + width + 1.1 * th;
    const c = w.core;
    const put = (text: string, f: number, r: number): void => void out.words.push({ text, at: at({ x: c.x + r * Math.sin(f), y: c.y - r * Math.cos(f) }), turn: w.hand * f });
    if (kind !== 'top') put(up, -half(up) / R, R);
    // 한 바퀴를 거의 다 돌면 두 글이 만난다: 아래로 가는 글을 한 줄 밖에
    const left = (Math.ceil(low.sweep / (2 * Math.PI) - 1e-9) * 2 * Math.PI - low.sweep) * R;
    if (kind !== 'low') ((r) => put(down, low.sweep + half(down) / r, r))(kind === 'mid' && left < 2 * half(up) + 2 * half(down) ? R + 1.8 * th : R);
  } else {
    if (kind !== 'top') out.words.push({ text: up, at: at({ x: w.x0 - half(up), y: width - mid }), turn: 0 });
    if (kind !== 'low') {
      const [p, f] = [low.line(mid, low.long - 1, low.long).pts.at(-1)!, low.heading(true)];
      out.words.push({ text: down, at: { x: p.x + slip + Math.cos(f) * half(down), y: p.y + Math.sin(f) * half(down) }, turn: f });
    }
  }
  if (dims) gauges(out, w, kind === 'mid' && cut ? low : w, kind === 'low' ? end : Infinity, slip, th, up);
  return out;
}
/** 자른 선: 단의 선을 따라가다 가운데에서 꺾인다. 비추기 전 */
function tear(w: Wind, s: number, g: number): Vec2[] {
  const [r, a, b] = [w.rule(s), w.rule(s - g / 2), w.rule(s + g / 2)];
  const on = ({ in: p, out: q }: { in: Vec2; out: Vec2 }, t: number): Vec2 => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  const [p, q] = [on(a, 0.5), on(b, 0.5)];
  const bite = (t: number, k: number): Vec2 => ((m) => ({ x: m.x + (q.x - p.x) * k, y: m.y + (q.y - p.y) * k }))(on(r, t));
  return [on(r, 0), on(r, 0.44), bite(0.47, -0.3), bite(0.53, 0.3), on(r, 0.56), on(r, 1.06)];
}
/** 치수. shown = 맨 아래층이면 자른 데까지. last = 끝 구간이 그 층의 것(가운데층은 아래층) */
function gauges(out: Picture, w: Wind, last: Wind, shown: number, slip: number, th: number, up: string): void {
  const row = 4 * th;
  const put = (p: Vec2, q: Vec2, at: Vec2, more: object = {}): void => void (Math.hypot(p.x - q.x, p.y - q.y) > 1e-6 && out.dims.push({ p: w.out(p), q: w.out(q), at: w.out(at), turn: Math.abs(p.y - q.y) > Math.abs(p.x - q.x) ? Math.PI / 2 : 0, ...more }));
  const { x0, w: wide, g, a } = w;
  if (w.round) {
    const [R, r, x] = [w.post / 2 + wide, w.post / 2, w.core.x];
    // 바깥 동그라미의 아래에: 폭 · 폭, 기둥, 모두. 기둥은 좁아 글이 옆으로 밀려나니 제 줄에 둔다
    const flat = (from: number, to: number, y: number): void => put({ x: x + from, y: 0 }, { x: x + to, y: 0 }, { x, y });
    for (const [from, to] of [[-R, -r], [r, R]] as const) flat(from, to, -row);
    flat(-r, r, -2 * row);
    flat(-R, R, -3 * row);
    return put({ x: x0, y: wide - a }, { x: x0, y: wide }, { x: x - R - row, y: wide }, { say: 'walk' });
  }
  const far = Math.min(x0, w.form === 'wyu' && shown >= w.long ? last.x + slip - last.lead - last.after * g : x0) - 4.2 * th - 0.8 * th * up.length;
  const [s1, s2] = [w.before * g, (w.before + w.k) * g];
  const X = w.x + wide;
  put({ x: x0, y: 0 }, { x: x0, y: wide }, { x: far, y: 0 });
  if (shown >= s1 && w.before) put({ x: x0, y: 0 }, { x: x0 + s1, y: 0 }, { x: x0, y: -row }, { each: { n: w.before, v: g } });
  if (shown >= s2) put({ x: x0 + s1, y: 0 }, { x: X, y: 0 }, { x: x0, y: -row });
  const past = last.after * g;
  if (w.form === 'wel') {
    put({ x: x0, y: wide - a }, { x: x0, y: wide }, { x: far - row, y: 0 }, { say: 'walk' });
    if (shown < w.long) return;
    const y = wide + w.lead;
    put({ x: X, y: 0 }, { x: X, y }, { x: X + row, y: 0 });
    if (last.after) put({ x: X, y }, { x: X, y: y + past }, { x: X + row, y: 0 }, { each: { n: last.after, v: g } });
    return put({ x: w.x, y: y + past }, { x: X, y: y + past }, { x: X, y: y + past + 4.2 * th + 0.8 * th * up.length });
  }
  const top = 2 * wide + w.gap;
  // 사이는 좁아 글이 밀려난다: 재는 줄의 치수는 그 바깥에
  put({ x: x0, y: wide - a }, { x: x0, y: wide }, { x: far - (w.gap > 0 && shown >= w.long ? 2 : 1) * row, y: 0 }, { say: 'walk' });
  if (shown < w.long) return;
  const e = w.x - w.lead - past;
  put({ x: e, y: wide + w.gap }, { x: e, y: top }, { x: far, y: 0 });
  if (w.gap > 0) put({ x: x0, y: wide }, { x: e, y: wide + w.gap }, { x: far - row, y: 0 }, {});
  if (last.after) put({ x: e, y: top }, { x: e + past, y: top }, { x: e, y: top + row }, { each: { n: last.after, v: g } });
  put({ x: e + past, y: top }, { x: X, y: top }, { x: e, y: top + row });
}
