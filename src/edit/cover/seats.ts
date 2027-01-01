/**
 * 더할 기호를 놓을 수 있는 자리(COVERAGE — 826차). 화면을 모른다. 길이는 mm. AutoCAD에 같은 명령이 없어 모두 정한 것이다
 *  - 천장 어디나 · 벽에 붙임(벽과 기둥의 면에 그림이 닿게, 문과 창과 트인 데의 앞은 뺌) · 격자의 칸마다의 가운데 · 방의 가운데 줄(마주 본 두 벽에서 같은 거리인 줄)
 *  - 그림이 벽이나 기둥에 걸리는 자리는 쓰지 않는다. 그림을 모르거나 1 m보다 크면(덮는 원까지 그린 블록) 가운데만 본다
 *  - 벽에서의 가까운 거리와 이미 놓인 기호까지의 가까운 거리를 어긴 자리도 까닭과 함께 내어, 왜 놓지 못했는지 말할 수 있게 한다
 *  - 놓을 수 있는 데의 둘레(벽에서 꼭 그만큼 띄운 줄, 튀어나온 귀와 놓인 기호에서 꼭 그만큼인 동그라미)와 그것들이 만나는 점도 낸다: 폭이 몇 cm뿐인 데도 놓치지 않는다
 * 일의 양: 자리의 수 × 방의 변의 수. 둘레가 만나는 점은 (변 + 기호)의 수의 제곱이고 한 번만 낸다
 */
import type { Vec2 } from '../../core/model';
import { type Shape, boxOf, frameOf, inRing, inside, offRing } from '../light/calc';
import { cross, dot, far, meets, sub, toSeg, unit } from '../runs/plane';

export type Where = 'any' | 'wall' | 'grid' | 'mid';
/** 그 자리에 놓지 못하는 까닭: 벽에 너무 가까움 · 이미 놓인 기호에 너무 가까움 */
export type Bar = 'wallNear' | 'gapNear' | null;
export interface Seat {
  p: Vec2;
  room: number;
  bar: Bar;
}
export interface Hall {
  /** 칸을 나눈 것(space.ts)에서의 방의 차례 */
  room: number;
  shape: Shape;
  turn: number;
  /** 벽에 붙이지 못하는 데: 문과 창과 트인 데의 줄들 */
  doors: readonly (readonly [Vec2, Vec2])[];
  /** 이미 놓인 기호들의 가운데와 그림의 반지름 */
  signs: readonly { p: Vec2; r: number }[];
}
export interface SeatOpt {
  where: Where;
  /** 가운데에서 잰 그림의 둘레. null이면 가운데만 본다 */
  body: readonly Vec2[] | null;
  /** 격자의 칸(mm)과, 칸을 방의 가운데에서 양쪽으로 나누는지(아니면 방의 왼쪽 아래 귀에서) */
  grid: readonly [number, number];
  centred: boolean;
  /** 벽에서와 기호 사이의 가장 가까운 거리(mm). 없으면 0 */
  wall: number;
  gap: number;
  /** 천장 어디나에서 자리를 살필 걸음 */
  step: number;
}
/** 자리가 놓인 줄 하나. 점이면 두 끝이 같다 */
type Row = readonly [Vec2, Vec2];
export interface Round {
  c: Vec2;
  r: number;
}
export type Edge = Row | Round;
export interface Rim {
  edges: readonly Edge[];
  joints: readonly Vec2[];
  box: readonly [number, number, number, number];
}
/** 둘레에서 들이는 만큼(mm) */
export const IN = 0.01;
/** 둥근 기둥과 굽은 벽은 여러모꼴로 읽어 겉이 0.5 mm까지 안으로 든다: 꼭 그 거리에 놓으면 그만큼 가까워지므로 더 들인다 */
const inOf = (r: readonly Vec2[]): number => (r.length > 16 ? 0.5 : IN);

/** 그림의 반지름 */
export const reachOfBody = (body: readonly Vec2[] | null): number => (body ?? []).reduce((m, p) => Math.max(m, Math.hypot(p.x, p.y)), 0);

export class Seats {
  readonly body: readonly Vec2[] | null;
  readonly size: number;
  private readonly rows: Row[];
  /** 거리 조건까지 지키는 데만 */
  private readonly free: Row[];
  private readonly lines: readonly (readonly Vec2[])[];
  private readonly f: ReturnType<typeof frameOf>;
  private readonly box: [number, number, number, number];

  constructor(
    readonly hall: Hall,
    readonly opt: SeatOpt,
  ) {
    const r = reachOfBody(opt.body);
    this.size = r;
    // 벽의 면에 꼭 닿은 것은 걸린 것이 아니다
    this.body = opt.body && r > 1 ? opt.body.map((p) => ({ x: p.x * (1 - 0.5 / r), y: p.y * (1 - 0.5 / r) })) : null;
    this.lines = [hall.shape.ring, ...hall.shape.inner];
    this.f = frameOf(hall.turn);
    this.box = boxOf(hall.shape.ring.map(this.f.to));
    this.rows = opt.where === 'wall' ? this.wallRows() : opt.where === 'mid' ? this.midRows().flatMap((r) => parts(r, (p) => this.fits(p))) : [];
    this.free = this.rows.flatMap((r) => parts(r, (p) => this.bar(p) === null));
  }
  /** 방 안에 온전히 드는지 */
  fits(p: Vec2): boolean {
    return inside(this.hall.shape, p) && (!this.body || this.off(p) >= this.size || this.clear(p));
  }
  /** 벽과 기둥의 면까지 */
  private off(p: Vec2): number {
    return this.lines.reduce((m, r) => Math.min(m, offRing(r, p)), Infinity);
  }
  /** 면에 반지름보다 가까워도 그림은 걸리지 않는지 */
  private clear(p: Vec2): boolean {
    const { shape } = this.hall;
    const body = this.body!;
    const own = body.map((q) => ({ x: p.x + q.x, y: p.y + q.y }));
    return own.every((q) => inside(shape, q)) && this.lines.every((r) => r.every((a, i) => !inRing(own, a) && own.every((c, k) => !meets(a, r[(i + 1) % r.length]!, c, own[(k + 1) % own.length]!))));
  }
  /** 놓을 수 있으면 null, 거리 조건을 어기면 그 까닭, 걸리면 거짓 */
  bar(p: Vec2): Bar | false {
    if (!inside(this.hall.shape, p)) return false;
    const { wall, gap } = this.opt;
    const d = this.body || wall > 0 ? this.off(p) : Infinity;
    if (this.body && d < this.size && !this.clear(p)) return false;
    if (d < wall * (1 - 1e-9)) return 'wallNear';
    return this.hall.signs.some((s) => far(s.p, p) < Math.max(gap * (1 - 1e-9), s.r + this.size)) ? 'gapNear' : null;
  }
  /**
   * 놓을 수 있는 데의 둘레와, 그것들이 만나는 점 가운데 놓을 수 있는 것, 그 점들의 상자. 놓을 데가 없으면 null.
   * 둘레는 곧은 줄과 안으로 굽은 호뿐이라, 놓을 수 있는 데는 늘 만나는 점들의 상자 안에 있다
   */
  get rim(): Rim | null {
    if (this.round === undefined) {
      const { edges, joints } = this.rimOf();
      const box = joints.length ? (([x0, y0, x1, y1]) => [x0 - 1, y0 - 1, x1 + 1, y1 + 1] as const)(boxOf(joints)) : null;
      this.round = box && { edges: edges.filter((e) => ((b) => b[0] <= box[2] && b[2] >= box[0] && b[1] <= box[3] && b[3] >= box[1])(boxOfEdge(e))), joints, box };
    }
    return this.round;
  }
  private round: Rim | null | undefined;
  private rimOf(): { edges: Edge[]; joints: Vec2[] } {
    const { hall, opt, body, size } = this;
    if (opt.where === 'grid') return { edges: [], joints: this.list().flatMap((x) => (x.bar === null ? [x.p] : [])) };
    if (opt.where !== 'any') return { edges: [...this.free], joints: this.free.flat() };
    const edges: Edge[] = hall.signs.map((s) => ({ c: s.p, r: Math.max(opt.gap, s.r + size) + IN }));
    this.lines.forEach((r, k) => {
      const need = Math.max(opt.wall, size) + inOf(r);
      // 방 쪽이 왼쪽이면 1
      const side = r.reduce((n, p, i) => n + cross(p, r[(i + 1) % r.length]!), 0) > 0 === (k === 0) ? 1 : -1;
      const pts = r.filter((p, i) => far(p, r[(i + 1) % r.length]!) > 1e-6);
      pts.forEach((a, i) => {
        const [o, b] = [pts[(i + pts.length - 1) % pts.length]!, pts[(i + 1) % pts.length]!];
        const u = unit(sub(b, a));
        const n = { x: -u.y * side, y: u.x * side };
        // 그림이 네모면 벽에 반지름보다 가까이 갈 수 있다
        const lean = (body ?? []).reduce((m, q) => Math.max(m, -dot(q, n)), 0);
        for (const d of [need, ...((d) => (d < need - 1 ? [d] : []))(Math.max(opt.wall, lean) + inOf(r))]) edges.push([{ x: a.x + n.x * d, y: a.y + n.y * d }, { x: b.x + n.x * d, y: b.y + n.y * d }]);
        // 방 쪽으로 튀어나온 귀
        if (cross(unit(sub(a, o)), u) * side < -1e-6) edges.push({ c: a, r: need });
      });
    });
    return { edges, joints: [...edges.flatMap((e) => ('c' in e ? [] : [...e])), ...crossings(edges, edges)].filter((p) => this.bar(p) === null) };
  }
  /** 살필 자리들 */
  list(): Seat[] {
    const { opt, hall, f } = this;
    const { step } = opt;
    const [x0, y0, x1, y1] = this.box;
    const pts: Vec2[] = [];
    if (opt.where === 'grid') {
      for (const x of this.ticks(0)) for (const y of this.ticks(1)) pts.push(f.back({ x, y }));
    } else if (opt.where === 'any') {
      const split = (a: number, b: number): number[] => ((n) => Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n))(Math.max(3, Math.ceil((b - a) / step)));
      for (const x of split(x0, x1)) for (const y of split(y0, y1)) pts.push(f.back({ x, y }));
    } else {
      for (const [a, b] of this.rows) ((n) => {
        for (let i = 0; i <= n; i++) pts.push({ x: a.x + ((b.x - a.x) * i) / (n || 1), y: a.y + ((b.y - a.y) * i) / (n || 1) });
      })(Math.ceil(far(a, b) / (step / 2)));
    }
    return pts.flatMap((p) => ((bar) => (bar === false ? [] : [{ p, room: hall.room, bar }]))(this.bar(p)));
  }
  /** 격자의 줄들: 칸마다의 가운데. 벽에 잘린 칸은 쓰지 않는다 */
  private ticks(axis: 0 | 1): number[] {
    const g = this.opt.grid[axis];
    const [a, b] = [this.box[axis], this.box[axis + 2]!];
    const from = this.opt.centred ? (a + b) / 2 : a;
    const out: number[] = [];
    for (let i = Math.ceil((a - from) / g - 1e-6); from + (i + 1) * g <= b + 1e-3; i++) out.push(from + (i + 0.5) * g);
    return out;
  }
  /** 바라는 자리에서 가장 가까운, 놓을 수 있는 자리. to = 자리를 맞출 눈금(mm, 방의 귀나 줄의 끝에서 잰 것. 0이면 맞추지 않음) */
  snap(p: Vec2, to = 0): Vec2 | null {
    const { f, opt } = this;
    const even = (v: number, from: number): number => (to ? from + Math.round((v - from) / to) * to : v);
    const ok = (q: Vec2): boolean => this.bar(q) === null;
    if (opt.where === 'any') {
      const q = f.to(p);
      const x = f.back({ x: even(q.x, this.box[0]), y: even(q.y, this.box[1]) });
      if (ok(x)) return x;
      if (to) return null;
      // 벽에 가까우면 벽에서 밀어 내고, 그래도 걸리면 둘레의 가까운 데로
      const need = Math.max(opt.wall, this.size);
      let y = x;
      for (let k = 0; k < 4; k++) {
        const near = this.lines.flatMap((r) => r.map((a, i) => ((b, t) => ({ d: t.d, in: inOf(r), q: { x: a.x + (b.x - a.x) * t.t, y: a.y + (b.y - a.y) * t.t } }))(r[(i + 1) % r.length]!, toSeg(y, a, r[(i + 1) % r.length]!)))).filter((e) => e.d < need && e.d > 1e-6);
        if (!near.length) break;
        const e = near.reduce((m, v) => (v.d < m.d ? v : m));
        const on = inside(this.hall.shape, y) ? 1 : -1;
        y = { x: e.q.x + ((y.x - e.q.x) / e.d) * on * (need + e.in), y: e.q.y + ((y.y - e.q.y) / e.d) * on * (need + e.in) };
      }
      if (ok(y)) return y;
      for (const d of [0.05, 0.1, 0.2, 0.4, 0.7, 1])
        for (let i = 0; i < 16; i++) {
          const q2 = { x: x.x + d * opt.step * Math.cos((i * Math.PI) / 8), y: x.y + d * opt.step * Math.sin((i * Math.PI) / 8) };
          if (ok(q2)) return q2;
        }
      return null;
    }
    if (opt.where === 'grid') {
      const q = f.to(p);
      const near = (l: number[], v: number): number[] => [...l].sort((a, b) => Math.abs(a - v) - Math.abs(b - v)).slice(0, 3);
      const all = near(this.ticks(0), q.x).flatMap((x) => near(this.ticks(1), q.y).map((y) => f.back({ x, y }))).sort((a, b) => far(a, p) - far(b, p));
      return all.find(ok) ?? null;
    }
    const at = this.free.map(([a, b]) => {
      const l = far(a, b);
      const s = l ? Math.min(l, Math.max(0, even(toSeg(p, a, b).t * l, 0))) : 0;
      return l ? { x: a.x + ((b.x - a.x) * s) / l, y: a.y + ((b.y - a.y) * s) / l } : a;
    }).sort((a, b) => far(a, p) - far(b, p));
    return at.slice(0, 6).find(ok) ?? null;
  }

  // --- 줄들 -----------------------------------------------------------------------------------

  /** 벽과 기둥의 면에서 그림이 닿게 띄운 줄들 */
  private wallRows(): Row[] {
    const { shape, doors } = this.hall;
    const hull = this.opt.body && this.size > 1 ? this.opt.body : null;
    const lean = (n: Vec2): number => (hull ?? []).reduce((m, q) => Math.max(m, dot(q, n)), 0);
    return this.lines.flatMap((r) =>
      wallsOf(r).flatMap(([a, b]): Row[] => {
        const u = unit(sub(b, a));
        const long = far(a, b);
        const n = facing(a, b, (p) => inside(shape, p));
        if (!n || long < 1) return [];
        // 그림이 벽에 닿는 만큼. 그림을 모르면 벽 바로 앞
        const off = Math.max(1, lean({ x: -n.x, y: -n.y }));
        const at = (s: number): Vec2 => ({ x: a.x + u.x * s + n.x * off, y: a.y + u.y * s + n.y * off });
        const [fore, back] = [lean(u), lean({ x: -u.x, y: -u.y })];
        // 그림에서 벽에 닿는 점이 그 면의 앞에 있어야 한다: 좁은 기둥의 귀에서 비켜 서면 닿지 않는다
        const feet = (hull ?? [{ x: 0, y: 0 }]).filter((q) => -dot(q, n) > off - 1).map((q) => dot(q, u));
        const shut = doors.flatMap(([p, q]): [number, number][] => {
          if (Math.abs(cross(u, sub(p, a))) > 60 || Math.abs(cross(u, sub(q, a))) > 60) return [];
          const [s, t] = [dot(sub(p, a), u), dot(sub(q, a), u)].sort((x, y) => x - y) as [number, number];
          return t > 1 && s < long - 1 ? [[s - fore, t + back]] : [];
        });
        return parts([at(0), at(long)], (p, s) => !shut.some(([x, y]) => s > x + 1e-6 && s < y - 1e-6) && (!hull || feet.some((f) => s + f > -1e-6 && s + f < long + 1e-6)) && this.fits(p));
      }),
    );
  }
  /** 마주 본 두 벽의 가운데 줄들. 곧은 줄은 두 끝의 벽까지 늘인다 */
  private midRows(): Row[] {
    const { shape } = this.hall;
    const { ring } = shape;
    const sides = ring.map((a, i) => [a, ring[(i + 1) % ring.length]!] as const);
    const shoot = (p: Vec2, d: Vec2): number => sides.reduce((m, [a, b]) => {
      const e = sub(b, a);
      const k = cross(d, e);
      if (Math.abs(k) < 1e-9) return m;
      const [t, s] = [cross(sub(a, p), e) / k, cross(sub(a, p), d) / k];
      return t > 1e-6 && s >= -1e-9 && s <= 1 + 1e-9 ? Math.min(m, t) : m;
    }, Infinity);
    const out: Row[] = [];
    for (const [a, b] of wallsOf(ring)) {
      const u = unit(sub(b, a));
      const long = far(a, b);
      if (long < 50) continue;
      const n = facing(a, b, (p) => inRing(ring, p));
      if (!n) continue;
      const count = Math.max(2, 2 * Math.ceil(long / 200));
      const mids = Array.from({ length: count - 1 }, (_, i): Vec2 | null => {
        const s = { x: a.x + (u.x * long * (i + 1)) / count, y: a.y + (u.y * long * (i + 1)) / count };
        const d = 1 + shoot({ x: s.x + n.x, y: s.y + n.y }, n);
        const m = { x: s.x + (n.x * d) / 2, y: s.y + (n.y * d) / 2 };
        return Number.isFinite(d) && offRing(ring, m) >= (d / 2) * (1 - 2e-3) - 1 ? m : null;
      });
      for (let i = 0; i < mids.length; i++) {
        if (!mids[i]) continue;
        let k = i;
        while (k + 1 < mids.length && mids[k + 1] && (k === i || Math.abs(cross(unit(sub(mids[i + 1]!, mids[i]!)), unit(sub(mids[k + 1]!, mids[k]!)))) < 0.01)) k++;
        let [p, q] = [mids[i]!, mids[k]!];
        // 벽이 길면 그 줄을 벽까지 늘인다: 한 점뿐이면(네모난 방) 벽의 쪽으로
        if (long >= 1000) {
          const d = far(p, q) > 1 ? unit(sub(q, p)) : u;
          const [s, t] = [shoot(p, { x: -d.x, y: -d.y }), shoot(q, d)];
          [p, q] = [{ x: p.x - d.x * s, y: p.y - d.y * s }, { x: q.x + d.x * t, y: q.y + d.y * t }];
        }
        if (!out.some(([x, y]) => (far(x, p) < 5 && far(y, q) < 5) || (far(x, q) < 5 && far(y, p) < 5))) out.push([p, q]);
        i = k;
      }
    }
    return out;
  }
}
/** 벽에서 방 쪽을 보는 단위 벡터. 벽의 한 데에 기둥이 붙어 있을 수 있어 여러 데에서 본다 */
export function facing(a: Vec2, b: Vec2, open: (p: Vec2) => boolean): Vec2 | undefined {
  const u = unit(sub(b, a));
  return [0.5, 0.25, 0.75, 0.1, 0.9].flatMap((t) => [1, -1].map((k) => ({ t, v: { x: -u.y * k, y: u.x * k } }))).find(({ t, v }) => open({ x: a.x + (b.x - a.x) * t + v.x, y: a.y + (b.y - a.y) * t + v.y }))?.v;
}
/** 줄에서 쓸 수 있는 토막들. 5 cm마다의 가운데를 보고, 끝은 반씩 좁혀 찾는다 */
function parts([a, b]: Row, free: (p: Vec2, s: number) => boolean): Row[] {
  const long = far(a, b);
  const at = (s: number): Vec2 => (long ? { x: a.x + ((b.x - a.x) * s) / long, y: a.y + ((b.y - a.y) * s) / long } : a);
  const on = (s: number): boolean => free(at(s), s);
  const n = Math.max(1, Math.ceil(long / 50));
  /** yes에서는 쓸 수 있고 no에서는 없다: 그 사이의 끝 */
  const edge = (yes: number, no: number): number => {
    if (on(no)) return no;
    let [x, y] = [yes, no];
    for (let i = 0; i < 12; i++) ((m) => (on(m) ? (x = m) : (y = m)))((x + y) / 2);
    return x;
  };
  const out: Row[] = [];
  let from: number | null = null;
  for (let i = 0; i <= n; i++) {
    const s = ((i + 0.5) * long) / n;
    const was = ((i - 0.5) * long) / n;
    const yes = i < n && on(s);
    if (yes && from === null) from = edge(s, Math.max(0, was));
    if (!yes && from !== null) {
      out.push([at(from), at(edge(was, Math.min(s, long)))]);
      from = null;
    }
  }
  return out;
}
const boxOfEdge = (e: Edge): readonly [number, number, number, number] => ('c' in e ? [e.c.x - e.r, e.c.y - e.r, e.c.x + e.r, e.c.y + e.r] : [Math.min(e[0].x, e[1].x), Math.min(e[0].y, e[1].y), Math.max(e[0].x, e[1].x), Math.max(e[0].y, e[1].y)]);
/** 두 벌의 둘레가 만나는 점들. 같은 벌이면 짝마다 한 번 */
export function crossings(p: readonly Edge[], q: readonly Edge[]): Vec2[] {
  const [s, t] = [p.map(boxOfEdge), p === q ? null : q.map(boxOfEdge)];
  const out: Vec2[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = s[i]!;
    for (let j = t ? 0 : i + 1; j < q.length; j++) {
      const b = (t ?? s)[j]!;
      if (a[0] <= b[2] + 1 && b[0] <= a[2] + 1 && a[1] <= b[3] + 1 && b[1] <= a[3] + 1) meetOfEdges(p[i]!, q[j]!, out);
    }
  }
  return out;
}
function meetOfEdges(p: Edge, q: Edge, out: Vec2[]): void {
  if ('c' in p) {
    if (!('c' in q)) return meetOfEdges(q, p, out);
    const d = far(p.c, q.c);
    if (d < 1e-9 || d > p.r + q.r || d < Math.abs(p.r - q.r)) return;
    const k = (d * d + p.r * p.r - q.r * q.r) / (2 * d);
    const h = Math.sqrt(Math.max(0, p.r * p.r - k * k));
    const u = unit(sub(q.c, p.c));
    for (const v of [h, -h]) out.push({ x: p.c.x + u.x * k - u.y * v, y: p.c.y + u.y * k + u.x * v });
    return;
  }
  const [a, b] = p;
  const d = sub(b, a);
  const l = Math.hypot(d.x, d.y);
  if (l < 1e-9) return;
  const on = (t: number): void => void (t > -1 / l && t < 1 + 1 / l && out.push({ x: a.x + d.x * t, y: a.y + d.y * t }));
  if ('c' in q) {
    const t = dot(sub(q.c, a), d) / (l * l);
    const h = q.r * q.r - far({ x: a.x + d.x * t, y: a.y + d.y * t }, q.c) ** 2;
    if (h >= 0) (on(t - Math.sqrt(h) / l), on(t + Math.sqrt(h) / l));
    return;
  }
  const e = sub(q[1], q[0]);
  const k = cross(d, e);
  const m = Math.hypot(e.x, e.y);
  if (Math.abs(k) < 1e-9 * l * m) return;
  const s = cross(sub(q[0], a), d) / k;
  if (s > -1 / m && s < 1 + 1 / m) on(cross(sub(q[0], a), e) / k);
}
/** 그 점에서 가장 가까운 둘레의 점 */
export function footOn(e: Edge, p: Vec2): Vec2 {
  if (!('c' in e)) return ((t) => ({ x: e[0].x + (e[1].x - e[0].x) * t, y: e[0].y + (e[1].y - e[0].y) * t }))(toSeg(p, e[0], e[1]).t);
  const d = far(p, e.c);
  return d < 1e-9 ? { x: e.c.x + e.r, y: e.c.y } : { x: e.c.x + ((p.x - e.c.x) * e.r) / d, y: e.c.y + ((p.y - e.c.y) * e.r) / d };
}
/** 한 줄에 이어진 변(문 자리로 나뉜 벽)을 하나로 */
export function wallsOf(ring: readonly Vec2[]): [Vec2, Vec2][] {
  const n = ring.length;
  const bend = ring.map((p, i) => ((a, b) => Math.abs(cross(a, b)) > 1e-3 * Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y) || a.x * b.x + a.y * b.y < 0)(sub(p, ring[(i + n - 1) % n]!), sub(ring[(i + 1) % n]!, p)));
  const first = bend.indexOf(true);
  if (first < 0) return [];
  const at = bend.flatMap((b, i) => (b ? [i] : []));
  return at.map((i, k) => [ring[i]!, ring[at[(k + 1) % at.length]!]!]);
}
