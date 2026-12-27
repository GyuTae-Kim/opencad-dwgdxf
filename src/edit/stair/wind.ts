/**
 * 돌음계단의 평면 셈(STAIR — 814차): 꺾이는 데에 참 대신 부채꼴 디딤판을 둔 ㄱ자 · ㄷ자와 나선. 순정 AutoCAD에는 없고, AutoCAD Architecture의 돌음단 스타일(고르게 · 한 점 · 손으로 — 도움말)은 안쪽 끝의 폭과 재는 줄을 말하지 않는다. 규칙은 모두 정한 것이다
 *  - 재는 줄은 안쪽 가장자리에서 정한 거리만큼 떨어져 가는 선이다. 구석에서는 안쪽 구석을 가운데로 한 호로 돈다. 디딤판의 너비는 그 줄을 따라 잰 길이이고, 곧은 데와 부채꼴에서 모두 같다
 *  - 돌면서 오르는 단은 구석의 가운데에 맞춰 놓는다. 그 단들이 안쪽 가장자리에서 차지하는 길이를 단의 수로 똑같이 나눈다: 단의 선은 안쪽의 그 점과 재는 줄의 점을 잇고 바깥까지 뻗는다. 단의 수를 늘리면 곧은 데의 단까지 함께 돌고 안쪽 끝이 넓어진다
 *  - 안쪽 기둥은 안쪽 구석을 가운데로 한 네모다. ㄷ자는 두 구석과 그 사이를 덮는 하나다. 단의 선은 기둥에서 끝나고, 안쪽 끝의 폭은 이웃한 두 선의 안쪽 끝 사이의 곧은 거리다
 *  - 나선은 둥근 기둥의 겉에서 재는 줄을 재고, 단의 선이 모두 가운데를 향한다
 * 좌표: 첫 챌판의 앞면이 x = 0, 바깥이 y = 0, 안쪽 가장자리가 y = 폭, 왼쪽으로 도는 것. s = 첫 코끝에서 재는 줄을 따라 잰 길이. 오른쪽으로 도는 것은 내보낼 때 거울에 비춘다
 */
import type { Vec2 } from '../../core/model';
import type { StairSpec } from './shape';

export type WoundForm = 'wel' | 'wyu' | 'spi';
export const WOUND: readonly WoundForm[] = ['wel', 'wyu', 'spi'];
export const isWound = (f: string): f is WoundForm => (WOUND as readonly string[]).includes(f);

/** 이어진 선. bows[i] = i째 점에서 다음 점까지의 볼록(LWPOLYLINE의 것) */
export interface Bent {
  pts: Vec2[];
  bows: number[];
}
/** 단의 선 하나: 안쪽 끝 · 재는 줄 위 · 바깥 끝. stub = 기둥에 먹힌 선에서 안쪽 가장자리와 기둥 사이에 남는 토막 */
export interface Rule {
  in: Vec2;
  walk: Vec2;
  out: Vec2;
  stub: [Vec2, Vec2] | null;
}
type Track = 'inner' | 'outer';
const HALF = Math.PI / 2;
const EPS = 1e-9;

export class Wind {
  /** 첫 코끝의 x, 폭, 안쪽 가장자리에서 재는 줄까지, 기둥의 크기, 두 구간의 사이 */
  readonly x0: number;
  readonly w: number;
  readonly a: number;
  readonly post: number;
  readonly gap: number;
  /** 돌면서 오르는 디딤판의 수 */
  readonly k: number;
  /** 그 앞과 뒤의 곧은 디딤판의 수 */
  readonly before: number;
  readonly after: number;
  /** 구석에서 앞뒤로 도는 데에 드는 곧은 길이 */
  readonly lead: number;
  /** 안쪽 구석의 x. 나선은 기둥의 가운데의 x */
  readonly x: number;
  /** 나선: 재는 줄의 반지름과 도는 각(라디안). 아니면 0 */
  readonly rho: number;
  readonly sweep: number;
  /** 재는 줄의 길이 */
  readonly long: number;
  readonly hand: 1 | -1;

  constructor(
    readonly form: WoundForm,
    spec: StairSpec,
    readonly n: number,
    readonly g: number,
    /** 돌면서 오르는 디딤판의 수(나선은 모두) */
    winders: number,
  ) {
    const { width, nosing, walk, post, gap, first, hand } = spec;
    [this.x0, this.w, this.a, this.post, this.hand] = [-nosing, width, Math.min(walk, width), post, hand];
    this.gap = form === 'wyu' ? gap : 0;
    this.long = (n - 1) * g;
    this.rho = form === 'spi' ? post / 2 + this.a : 0;
    this.sweep = form === 'spi' ? this.long / this.rho : 0;
    this.k = form === 'spi' ? n - 1 : Math.min(n - 1, winders);
    const rest = n - 1 - this.k;
    this.before = form === 'spi' ? 0 : Math.min(rest, first >= 1 ? Math.floor(first) - 1 : Math.ceil(rest / 2));
    this.after = rest - this.before;
    this.lead = form === 'spi' ? 0 : (this.k * g - turnLong(form, this.a, this.gap)) / 2;
    this.x = form === 'spi' ? this.x0 : this.x0 + this.before * g + this.lead;
  }
  /** 거울에 비춘 것까지: 평면의 좌표 */
  out = (p: Vec2): Vec2 => ({ x: p.x, y: p.y * this.hand || 0 });
  bent = ({ pts, bows }: Bent): Bent => ({ pts: pts.map(this.out), bows: bows.map((b) => b * this.hand || 0) });
  /** 나선의 기둥의 가운데(비추기 전) */
  get core(): Vec2 {
    return { x: this.x0, y: this.post / 2 + this.w };
  }
  /** 나선이 재는 줄에서 한 바퀴를 도는 길이. 나선이 아니면 0 */
  get round(): number {
    return 2 * Math.PI * this.rho;
  }

  /** 안쪽 가장자리를 따라 잰 길이: 구석에서 꺾어 잰다 */
  private inner(s: number): number {
    const [s1, s2] = [this.before * this.g, (this.before + this.k) * this.g];
    const all = 2 * this.lead + this.gap;
    return s <= s1 ? s : s >= s2 ? s1 + all + s - s2 : s1 + ((s - s1) / (s2 - s1)) * all;
  }
  /** 안쪽 가장자리의 자리 */
  private edgeAt(q: number): Vec2 {
    const c = this.x - this.x0;
    if (q <= c) return { x: this.x0 + q, y: this.w };
    if (this.form === 'wel' || q <= c + this.gap) return { x: this.x, y: this.w + q - c };
    return { x: this.x - (q - c - this.gap), y: this.w + this.gap };
  }
  /** 안쪽에서 d만큼 떨어진 줄의 토막들: 곧은 길이와, 도는 반지름(0이면 곧다) · 각 */
  private pieces(d: number): { r: number; long: number }[] {
    if (this.form === 'spi') return [{ r: this.post / 2 + d, long: this.sweep * (this.post / 2 + d) }];
    const [c, q, e] = [this.x - this.x0, { r: d, long: d * HALF }, this.lead + this.after * this.g];
    return this.form === 'wel' ? [{ r: 0, long: c }, q, { r: 0, long: e }] : [{ r: 0, long: c }, q, { r: 0, long: this.gap }, q, { r: 0, long: e }];
  }
  /** 안쪽에서 d만큼 떨어진 줄을 t0에서 t1까지(그 줄을 따라 잰 길이) */
  private track(d: number, t0: number, t1: number): Bent {
    const out: Bent = { pts: [], bows: [] };
    let [at, turn, done]: [Vec2, number, number] = [{ x: this.x0, y: this.w - d }, 0, 0];
    const list = this.pieces(d);
    list.forEach(({ r, long }, i) => {
      const from = i ? Math.max(0, t0 - done) : t0 - done;
      const to = i < list.length - 1 ? Math.min(long, t1 - done) : t1 - done;
      const on = (t: number): Vec2 => (r ? { x: at.x + r * (Math.sin(turn + t / r) - Math.sin(turn)), y: at.y - r * (Math.cos(turn + t / r) - Math.cos(turn)) } : { x: at.x + Math.cos(turn) * t, y: at.y + Math.sin(turn) * t });
      if (to > from + EPS) {
        if (!out.pts.length) (out.pts.push(on(from)), out.bows.push(0));
        // 반 바퀴보다 긴 호는 나눈다
        const m = r ? Math.max(1, Math.ceil((to - from) / r / Math.PI - 1e-6)) : 1;
        for (let j = 1; j <= m; j++) {
          out.bows[out.bows.length - 1] = r ? Math.tan((to - from) / m / r / 4) : 0;
          out.pts.push(on(from + ((to - from) * j) / m));
          out.bows.push(0);
        }
      }
      [at, turn, done] = [on(long), r ? turn + long / r : turn, done + long];
    });
    return out;
  }
  /** 단의 선이 안쪽에서 d만큼 떨어진 줄과 만나는 데까지, 그 줄을 따라 잰 길이 */
  along(d: number, s: number): number {
    if (this.form === 'spi') return (s / this.rho) * (this.post / 2 + d);
    const c = this.x - this.x0;
    const [s1, s2] = [this.before * this.g, (this.before + this.k) * this.g];
    if (s <= s1) return s;
    const [q0, all] = [d * HALF, this.pieces(d).reduce((n, p) => n + p.long, 0)];
    if (s >= s2) return all - (this.long - s);
    const { from, to } = this.ray(s);
    const [x, y, top] = [this.x, this.w, this.w + this.gap];
    /** 안쪽 가장자리에서 떨어진 거리 */
    const off = (p: Vec2): number => (p.y <= y ? (p.x <= x ? y - p.y : Math.hypot(p.x - x, y - p.y)) : this.form === 'wel' || p.y <= top ? p.x - x : p.x <= x ? p.y - top : Math.hypot(p.x - x, p.y - top));
    let [lo, hi] = [0, 1];
    const on = (t: number): Vec2 => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
    for (let i = 0; i < 50; i++) ((m) => (off(on(m)) < d ? (lo = m) : (hi = m)))((lo + hi) / 2);
    const p = on(hi);
    if (p.y <= y) return p.x <= x ? p.x - this.x0 : c + d * Math.atan2(p.x - x, y - p.y);
    if (this.form === 'wel') return c + q0 + p.y - y;
    if (p.y <= top) return c + q0 + p.y - y;
    return p.x >= x ? c + q0 + this.gap + d * Math.atan2(p.y - top, p.x - x) : c + 2 * q0 + this.gap + x - p.x;
  }
  /** 재는 줄의 자리 */
  private walkAt = (s: number): Vec2 => this.track(this.a, 0, Math.max(s, 1e-6)).pts.at(-1)!;
  /** 단의 선: 안쪽 가장자리의 점에서 바깥 가장자리까지(기둥은 보지 않는다) */
  private ray(s: number): { from: Vec2; walk: Vec2; to: Vec2 } {
    if (this.form === 'spi') {
      const [c, f] = [this.core, s / this.rho];
      const at = (r: number): Vec2 => ({ x: c.x + r * Math.sin(f), y: c.y - r * Math.cos(f) });
      return { from: at(this.post / 2), walk: at(this.rho), to: at(this.post / 2 + this.w) };
    }
    if (s <= this.before * this.g + EPS) return ((x) => ({ from: { x, y: this.w }, walk: { x, y: this.w - this.a }, to: { x, y: 0 } }))(this.x0 + s);
    const [from, walk] = [this.edgeAt(this.inner(s)), this.walkAt(s)];
    const d = { x: walk.x - from.x, y: walk.y - from.y };
    const far = 2 * this.w + this.gap;
    const t = Math.min(d.y < -EPS ? -from.y / d.y : Infinity, d.x > EPS ? (this.x + this.w - from.x) / d.x : Infinity, this.form === 'wyu' && d.y > EPS ? (far - from.y) / d.y : Infinity);
    return { from, walk, to: { x: from.x + d.x * t, y: from.y + d.y * t } };
  }
  /** 단의 선 하나(비추기 전). 기둥에 닿으면 기둥의 겉에서 끝난다 */
  rule(s: number): Rule {
    const { from, walk, to } = this.ray(s);
    const p = this.post / 2;
    if (this.form === 'spi' || !(p > 0)) return { in: from, walk, out: to, stub: null };
    const box = [this.x - p, this.x + p, this.w - p, this.w + this.gap + p] as const;
    const d = { x: to.x - from.x, y: to.y - from.y };
    let [t0, t1] = [0, 1];
    for (const [o, v, lo, hi] of [[from.x, d.x, box[0], box[1]], [from.y, d.y, box[2], box[3]]] as const) {
      if (Math.abs(v) < EPS) {
        if (o <= lo + EPS || o >= hi - EPS) return { in: from, walk, out: to, stub: null };
      } else {
        const [m, n] = [(lo - o) / v, (hi - o) / v];
        [t0, t1] = [Math.max(t0, Math.min(m, n)), Math.min(t1, Math.max(m, n))];
      }
    }
    const on = (t: number): Vec2 => ({ x: from.x + d.x * t, y: from.y + d.y * t });
    if (t1 <= t0 + EPS) return { in: from, walk, out: to, stub: null };
    return { in: on(t1), walk, out: to, stub: t0 > EPS ? [from, on(t0)] : null };
  }
  rules = (): Rule[] => Array.from({ length: this.n }, (_, i) => this.rule(i * this.g));
  /** 돌면서 오르는 디딤판마다: 안쪽 끝의 폭과 바깥 끝의 길이(구석을 따라 잰 것) */
  treads(): { at: number; inner: number; outer: number }[] {
    const far = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);
    return Array.from({ length: this.k }, (_, j) => {
      const at = this.before + j;
      const [p, q] = [this.rule(at * this.g), this.rule((at + 1) * this.g)];
      return { at, inner: far(p.in, q.in), outer: this.form === 'spi' ? (this.g / this.rho) * (this.post / 2 + this.w) : this.outerAt(q.out) - this.outerAt(p.out) };
    });
  }
  /** 바깥 가장자리를 따라 잰 길이 */
  private outerAt(p: Vec2): number {
    const [c, far] = [this.x + this.w, 2 * this.w + this.gap];
    if (p.y < 1e-6) return p.x - this.x0;
    return this.form === 'wyu' && p.y > far - 1e-6 ? c - this.x0 + far + c - p.x : c - this.x0 + p.y;
  }

  // --- 그릴 것(비춘 것) ----------------------------------------------------------------------

  /** 안쪽에서 d만큼 떨어진 줄을, 단의 선 s0에서 s1까지 */
  line = (d: number, s0: number, s1: number): Bent => this.bent(this.track(d, this.along(d, s0), this.along(d, s1)));
  /** 걷는 화살표의 줄: 단의 선 s0에서 s1까지(거꾸로도). 끝의 tip만큼은 곧다 */
  arrow(d: number, s0: number, s1: number, tip: number): Bent {
    const [t0, t1] = [this.along(d, s0), this.along(d, s1)];
    const back = Math.min(tip, 0.6 * Math.abs(t1 - t0)) * Math.sign(t1 - t0);
    const [neck, end] = [t1 - back, this.track(d, Math.min(t1, t1 - back), Math.max(t1, t1 - back)).pts.at(back > 0 ? -1 : 0)!];
    const body = this.track(d, Math.min(t0, neck), Math.max(t0, neck));
    const turned = back > 0 ? body : { pts: [...body.pts].reverse(), bows: [...body.bows.slice(0, -1).reverse().map((b) => -b), 0] };
    return this.bent({ pts: [...turned.pts, end], bows: [...turned.bows, 0] });
  }
  /** 난간: ㄱ자 · ㄷ자는 안쪽(기둥에서 끊긴다), 나선은 바깥 */
  rail(d: number, s0: number, s1: number): Bent[] {
    if (this.form === 'spi') return [this.line(this.w - d, s0, s1)];
    const [t0, t1, c, p] = [this.along(d, s0), this.along(d, s1), this.x - this.x0, this.post / 2];
    const past = c + (this.form === 'wel' ? d * HALF : 2 * d * HALF + this.gap);
    return ((p > 0 ? [[t0, Math.min(t1, c - p)], [Math.max(t0, past + p), t1]] : [[t0, t1]]) as [number, number][]).flatMap(([a, b]) => (b > a + 1e-6 ? [this.bent(this.track(d, a, b))] : []));
  }
  /** 가장자리를 단의 선 s0에서 s1까지. 안쪽은 기둥에 먹힌 데를 뺀다 */
  side(which: Track, s0: number, s1: number): Bent[] {
    if (this.form === 'spi') return which === 'outer' ? [this.line(this.w, s0, s1)] : [];
    if (which === 'outer') {
      const [p, q] = [this.rule(s0).out, this.rule(s1).out];
      const [a, b] = [this.outerAt(p), this.outerAt(q)];
      const mid = [{ x: this.x + this.w, y: 0 }, ...(this.form === 'wyu' ? [{ x: this.x + this.w, y: 2 * this.w + this.gap }] : [])].filter((c) => ((t) => t > a + 1e-6 && t < b - 1e-6)(this.outerAt(c)));
      return [this.bent({ pts: [p, ...mid, q], bows: [0, ...mid.map(() => 0), 0] })];
    }
    const [q0, q1, c, p] = [this.inner(s0), this.inner(s1), this.x - this.x0, this.post / 2];
    return ([[-Infinity, c - p], ...(p > 0 ? [] : [[c, c + this.gap]]), [c + this.gap + p, Infinity]] as [number, number][]).flatMap(([lo, hi]) => ((a, b) => (b > a + 1e-6 ? [this.bent({ pts: [this.edgeAt(a), this.edgeAt(b - 1e-12)], bows: [0, 0] })] : []))(Math.max(lo, q0), Math.min(hi, q1)));
  }
  /** 기둥의 겉: ㄱ자 · ㄷ자는 네모, 나선은 동그라미 */
  postRing(): Bent | null {
    const p = this.post / 2;
    if (!(p > 0)) return null;
    const c = this.core;
    if (this.form === 'spi') return this.bent({ pts: [{ x: c.x, y: c.y - p }, { x: c.x, y: c.y + p }], bows: [1, 1] });
    const [x, y, top] = [this.x, this.w, this.w + this.gap];
    return this.bent({ pts: [{ x: x - p, y: y - p }, { x: x + p, y: y - p }, { x: x + p, y: top + p }, { x: x - p, y: top + p }], bows: [0, 0, 0, 0] });
  }
  /** 걷는 쪽(라디안, 비춘 것) */
  heading = (end: boolean): number => (!end ? 0 : this.hand * (this.form === 'spi' ? this.sweep : this.form === 'wel' ? HALF : Math.PI));
  /** 평면에서 차지하는 네모(비춘 것) */
  size(): { x0: number; x1: number; y0: number; y1: number } {
    const pts: Vec2[] = [];
    if (this.form === 'spi') {
      const [c, R, p] = [this.core, this.post / 2 + this.w, this.post / 2];
      pts.push({ x: c.x - p, y: c.y - p }, { x: c.x + p, y: c.y + p });
      for (const f of [0, this.sweep, ...[1, 2, 3, 4].map((i) => i * HALF).filter((v) => v < this.sweep)]) pts.push({ x: c.x + R * Math.sin(f), y: c.y - R * Math.cos(f) });
    } else {
      const [first, last] = [this.rule(0), this.rule(this.long)];
      const p = this.post / 2;
      pts.push(first.out, { x: this.x0, y: this.w }, { x: this.x + this.w, y: 0 }, last.out, this.edgeAt(this.inner(this.long)), { x: this.x - p, y: this.w - p }, { x: this.x + p, y: this.w + this.gap + p }, ...(this.form === 'wyu' ? [{ x: this.x + this.w, y: 2 * this.w + this.gap }] : []));
    }
    return pts.map(this.out).reduce((b, q) => ({ x0: Math.min(b.x0, q.x), x1: Math.max(b.x1, q.x), y0: Math.min(b.y0, q.y), y1: Math.max(b.y1, q.y) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
  }
}
/** 재는 줄이 구석을 도는 길이 */
const turnLong = (form: WoundForm, a: number, gap: number): number => (form === 'wel' ? HALF * a : Math.PI * a + gap);
/** 재는 줄에서 구석을 다 도는 데 드는 가장 적은 디딤판의 수 */
export const leastWinders = (form: WoundForm, a: number, gap: number, g: number): number => (form === 'spi' ? 1 : Math.max(1, Math.ceil(turnLong(form, a, gap) / g - 1e-9)));

/** 볼록을 곧은 토막들로: 화면에 미리 그릴 때 */
export function flatBent(pts: readonly Vec2[], bows: readonly number[] = []): Vec2[] {
  return pts.flatMap((p, i) => {
    const [q, b] = [pts[i + 1], bows[i] ?? 0];
    if (!q || !b) return [p];
    const [f, dx, dy] = [4 * Math.atan(b), q.x - p.x, q.y - p.y];
    const k = 0.5 / Math.tan(f / 2);
    const c = { x: (p.x + q.x) / 2 - dy * k, y: (p.y + q.y) / 2 + dx * k };
    const m = Math.max(1, Math.ceil(Math.abs(f) / 0.1));
    return Array.from({ length: m }, (_, j) => ((t) => ({ x: c.x + (p.x - c.x) * Math.cos(t) - (p.y - c.y) * Math.sin(t), y: c.y + (p.x - c.x) * Math.sin(t) + (p.y - c.y) * Math.cos(t) }))((f * j) / m));
  });
}
/** 나선에서 위에 있는 것에 가리는 데를 뺀 토막들 */
export const minus = (from: readonly [number, number][], cut: readonly [number, number]): [number, number][] => from.flatMap(([a, b]): [number, number][] => [[a, Math.min(b, cut[0])], [Math.max(a, cut[1]), b]].filter(([x, y]) => y! > x! + 1e-6) as [number, number][]);
