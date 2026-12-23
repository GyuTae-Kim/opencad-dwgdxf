/**
 * 772차 시험의 셈: 블록 참조 안의 객체를 도면에 놓은 곡선과, 거기서 스냅 모드마다 잡혀야 하는 점.
 * 소스의 셈을 쓰지 않는다: 곡선은 매개변수 식으로 적고, 근처점 · 수직 · 접점 · 사분점은 부호가 바뀌는 자리를 반씩 좁혀 찾는다
 */
import { Picker } from '../../src/app/pick';
import { type ExtAnchor, findExtAnchor, findSnaps, segmentDirAt } from '../../src/app/snap';
import type { SnapKind } from '../../src/app/view';
import type { CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { packLw } from '../../src/core/lwpoly';
import { packPoly } from '../../src/core/polyverts';
import { pack3 } from '../../src/core/flat3';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';

export type Pt = { x: number; y: number };
export type V = readonly [number, number, number];
export const TAU = Math.PI * 2;
const text = new TextEngine(null);
const P = (v: V) => ({ x: v[0], y: v[1], z: v[2] });
let seed = 1;
export const reseed = (n: number): void => void (seed = n);
export const roll = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
export const of = (a: number, b: number): number => a + (b - a) * roll();
export const pick = <T>(l: readonly T[]): T => l[Math.floor(roll() * l.length)]!;
let serial = 0xa000;
export const H = (): string => (serial++).toString(16).toUpperCase();

const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V): V => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a: V, s: number, b: V, t: number): V => [a[0] * s + b[0] * t, a[1] * s + b[1] * t, a[2] * s + b[2] * t];
const add = (a: V, b: V): V => mix(a, 1, b, 1);
const sub = (a: V, b: V): V => mix(a, 1, b, -1);

/** 놓는 셈: 점은 p, 방향은 d */
export interface Move { p: (v: V) => V; d: (v: V) => V }
export const STAY: Move = { p: (v) => v, d: (v) => v };
const then = (a: Move, b: Move): Move => ({ p: (v) => b.p(a.p(v)), d: (v) => b.d(a.d(v)) });
/** 평면 n 위의 좌표 → 도면 좌표(임의 축) */
function plane(n: V): Move['d'] {
  const ax = unit(Math.abs(n[0]) < 1 / 64 && Math.abs(n[1]) < 1 / 64 ? cross([0, 1, 0], n) : cross([0, 0, 1], n));
  const ay = unit(cross(n, ax));
  return (v) => add(add(mix(ax, v[0], ay, v[1]), [0, 0, 0]), mix(n, v[2], n, 0));
}
export interface Put { at: V; s: V; rot: number; n: V; cols: number; rows: number; dx: number; dy: number }
export function mover({ at, s, rot, n, dx, dy }: Put, i = 0, j = 0): Move {
  const out = plane(n);
  const [c, q] = [Math.cos(rot), Math.sin(rot)];
  const turn = ([x, y, z]: V): V => [c * x - q * y, q * x + c * y, z];
  return { d: (v) => out(turn([v[0] * s[0], v[1] * s[1], v[2] * s[2]])), p: (v) => out(add(at, turn([v[0] * s[0] + i * dx, v[1] * s[1] + j * dy, v[2] * s[2]]))) };
}

/** 곡선 하나: 매개변수 a ~ b의 점과 기울기. w = 원 · 타원이면 가운데와 두 켤레 반지름(기울기가 매개변수를 π/2 돌린 점) */
export interface Curve { p: (t: number) => V; d: (t: number) => V; a: number; b: number; round?: { c: V; u: V; v: V }; line?: boolean }
export interface Item { type: string; e: Entity; curves: Curve[]; end: V[]; mid: V[]; cen: V[]; nod: V[]; ins: V[]; gcen?: V; closed?: boolean }

const base = (type: string) => ({ ...entityDefaults(), type, handle: H() });
const segment = (a: V, b: V): Curve => ({ p: (t) => mix(a, 1 - t, b, t), d: () => sub(b, a), a: 0, b: 1, line: true });
const oval = (c: V, u: V, v: V, a: number, b: number): Curve => ({ p: (t) => add(c, mix(u, Math.cos(t), v, Math.sin(t))), d: (t) => mix(u, -Math.sin(t), v, Math.cos(t)), a, b, round: { c, u, v } });
const none = () => ({ end: [] as V[], mid: [] as V[], cen: [] as V[], nod: [] as V[], ins: [] as V[] });

export const TYPES = ['선', '구성선', '광선', '원', '호', '타원', '타원호', '스플라인', '닫힌 폴리선', '열린 폴리선', '무거운 폴리선', '3D 폴리선', '점', '글자'] as const;
/** 가운데 o 둘레의 객체 하나. n은 평면 객체의 돌출 */
export function item(type: (typeof TYPES)[number], o: V, n: V): Item {
  const at = (r = 12): V => add(o, [of(-r, r), of(-r, r), 0]);
  const tall = (r = 12): V => add(o, [of(-r, r), of(-r, r), of(-4, 4)]);
  const w = of(0, TAU);
  const dirOf = plane(n);
  /** 평면 좌표의 점(가운데 o가 평면 좌표에서도 가운데가 되게 거꾸로 옮긴다) */
  const [ex, ey, ez] = [dirOf([1, 0, 0]), dirOf([0, 1, 0]), dirOf([0, 0, 1])];
  const into = (v: V): V => [dot(v, ex), dot(v, ey), dot(v, ez)];
  const c0 = into(at());
  const world = (x: number, y: number): V => dirOf([x, y, c0[2]]);
  const flat = { extrusion: P(n) };
  switch (type) {
    case '선': {
      const [a, b] = [tall(), tall()];
      return { ...none(), type, e: { ...base('LINE'), start: P(a), end: P(b) } as never, curves: [segment(a, b)], end: [a, b], mid: [mix(a, 0.5, b, 0.5)] };
    }
    case '구성선':
    case '광선': {
      const a = tall();
      const d = unit([Math.cos(w), Math.sin(w), of(-0.4, 0.4)]);
      const x = type === '구성선';
      return { ...none(), type, e: { ...base(x ? 'XLINE' : 'RAY'), base: P(a), direction: P(d) } as never, curves: [{ p: (t) => add(a, mix(d, t, d, 0)), d: () => d, a: x ? -300 : 0, b: 300, line: true }], ...(x ? { mid: [a] } : { end: [a] }) };
    }
    case '원':
    case '호': {
      const r = of(2, 9);
      const [a0, sw] = type === '원' ? [0, TAU] : [w, of(0.6, 5.5)];
      const c = world(c0[0], c0[1]);
      const k = oval(c, mix(ex, r, ex, 0), mix(ey, r, ey, 0), a0, a0 + sw);
      const e = type === '원' ? { ...base('CIRCLE'), center: P(c0), radius: r, ...flat } : { ...base('ARC'), center: P(c0), radius: r, startAngle: a0, endAngle: (a0 + sw) % TAU, ...flat };
      return { ...none(), type, e: e as never, curves: [k], cen: [c], ...(type === '원' ? {} : { end: [k.p(a0), k.p(a0 + sw)], mid: [k.p(a0 + sw / 2)] }) };
    }
    case '타원':
    case '타원호': {
      const [r, ratio] = [of(3, 9), of(0.25, 0.95)];
      const [a0, sw] = type === '타원' ? [0, TAU] : [of(0, TAU), of(0.6, 5.5)];
      const c = world(c0[0], c0[1]);
      const u = mix(ex, r * Math.cos(w), ey, r * Math.sin(w));
      const k = oval(c, u, mix(cross(n, u), ratio, u, 0), a0, a0 + sw);
      const e = { ...base('ELLIPSE'), center: P(c), majorAxis: P(u), ratio, startParam: a0, endParam: type === '타원' ? TAU : (a0 + sw) % TAU, ...flat };
      return { ...none(), type, e: e as never, curves: [k], cen: [c], ...(type === '타원' ? {} : { end: [k.p(a0), k.p(a0 + sw)], mid: [k.p(a0 + sw / 2)] }) };
    }
    case '스플라인': {
      const c = [tall(), tall(), tall(), tall()] as const;
      const p = (t: number): V => add(mix(c[0], (1 - t) ** 3, c[1], 3 * t * (1 - t) ** 2), mix(c[2], 3 * t * t * (1 - t), c[3], t ** 3));
      const d = (t: number): V => add(mix(sub(c[1], c[0]), 3 * (1 - t) ** 2, sub(c[2], c[1]), 6 * t * (1 - t)), mix(sub(c[3], c[2]), 3 * t * t, c[3], 0));
      const e = { ...base('SPLINE'), flags: 0, degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1], controlVerts: pack3(c.map(P)), fitVerts: new Float64Array(0), knotTolerance: 1e-10, controlTolerance: 1e-10, fitTolerance: 1e-10 };
      return { ...none(), type, e: e as never, curves: [{ p, d, a: 0, b: 1 }], end: [c[0], c[3]] };
    }
    case '닫힌 폴리선':
    case '열린 폴리선':
    case '무거운 폴리선': {
      const closed = type === '닫힌 폴리선' || (type === '무거운 폴리선' && roll() < 0.5);
      const m = 3 + Math.floor(roll() * 3);
      const vs = Array.from({ length: m }, (_, i) => {
        const [a, r] = [w + ((i + of(-0.25, 0.25)) / m) * TAU, of(4, 10)];
        return { x: c0[0] + r * Math.cos(a), y: c0[1] + r * Math.sin(a), bulge: roll() < 0.4 ? pick([-1, 1]) * of(0.2, 0.8) : 0 };
      });
      const heavy = type === '무거운 폴리선';
      const e = heavy
        ? { ...base('POLYLINE'), kind: '2d', flags: closed ? 1 : 0, elevation: c0[2], startWidth: 0, endWidth: 0, meshM: 0, meshN: 0, smoothType: 0, ...packPoly(vs.map((v) => ({ location: { x: v.x, y: v.y, z: 0 }, bulge: v.bulge, startWidth: 0, endWidth: 0, flags: 0, tangent: 0 })) as never), ...flat }
        : { ...base('LWPOLYLINE'), ...packLw(vs.map((v) => ({ ...v, startWidth: 0, endWidth: 0 }))), closed, plinegen: false, constantWidth: 0, elevation: c0[2], ...flat };
      const out: Item = { ...none(), type, e: e as never, curves: [], closed, end: vs.map((v) => world(v.x, v.y)) };
      // 넓이와 넓이 중심: 다각형에 활꼴을 더한다
      let [A, Sx, Sy] = [0, 0, 0];
      for (let i = 0; i < (closed ? m : m - 1); i++) {
        const [a, b] = [vs[i]!, vs[(i + 1) % m]!];
        const f = ((a.x - c0[0]) * (b.y - c0[1]) - (b.x - c0[0]) * (a.y - c0[1])) / 2;
        A += f;
        Sx += (f * (a.x + b.x - 2 * c0[0])) / 3;
        Sy += (f * (a.y + b.y - 2 * c0[1])) / 3;
        if (!a.bulge) {
          const s = segment(world(a.x, a.y), world(b.x, b.y));
          out.curves.push(s);
          out.mid.push(s.p(0.5));
          continue;
        }
        const th = 4 * Math.atan(a.bulge);
        const [hx, hy] = [(b.x - a.x) / 2, (b.y - a.y) / 2];
        const k = 1 / Math.tan(th / 2);
        const [cx, cy] = [a.x + hx - hy * k, a.y + hy + hx * k];
        const r = Math.hypot(a.x - cx, a.y - cy);
        const a0 = Math.atan2(a.y - cy, a.x - cx);
        const arc = oval(world(cx, cy), mix(ex, r, ex, 0), mix(ey, r, ey, 0), a0, a0 + th);
        out.curves.push(arc);
        out.mid.push(arc.p(a0 + th / 2));
        out.cen.push(world(cx, cy));
        const g = (r * r * (th - Math.sin(th))) / 2;
        const far = (4 * r * Math.sin(th / 2) ** 3) / (3 * (th - Math.sin(th)));
        A += g;
        Sx += g * (cx - c0[0] + far * Math.cos(a0 + th / 2));
        Sy += g * (cy - c0[1] + far * Math.sin(a0 + th / 2));
      }
      if (closed) out.gcen = world(c0[0] + Sx / A, c0[1] + Sy / A);
      return out;
    }
    case '3D 폴리선': {
      const vs = [tall(), tall(), tall()];
      const e = { ...base('POLYLINE'), kind: '3d', flags: 8, elevation: 0, startWidth: 0, endWidth: 0, meshM: 0, meshN: 0, smoothType: 0, ...packPoly(vs.map((v) => ({ location: P(v), bulge: 0, startWidth: 0, endWidth: 0, flags: 32, tangent: 0 })) as never) };
      return { ...none(), type, e: e as never, curves: [segment(vs[0]!, vs[1]!), segment(vs[1]!, vs[2]!)], end: vs };
    }
    case '점': {
      const a = tall();
      return { ...none(), type, e: { ...base('POINT'), position: P(a) } as never, curves: [], nod: [a] };
    }
    default: {
      const a = world(c0[0], c0[1]);
      return { ...none(), type, e: { ...base('TEXT'), insert: P(c0), height: 2, text: 'AB', rotation: w, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0, ...flat } as never, curves: [], ins: [a] };
    }
  }
}

/** 놓은 객체 하나 */
export interface Laid { it: Item; m: Move; curves: Curve[] }
const lay = (it: Item, m: Move): Laid => ({ it, m, curves: it.curves.map((c) => ({ ...c, p: (t) => m.p(c.p(t)), d: (t) => m.d(c.d(t)), ...(c.round ? { round: { c: m.p(c.round.c), u: m.d(c.round.u), v: m.d(c.round.v) } } : {}) })) });

export const far = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const flat = (v: V): Pt => ({ x: v[0], y: v[1] });
/** a ~ b에서 f의 부호가 바뀌는 자리 */
function roots(f: (t: number) => number, a: number, b: number, n = 96): number[] {
  const out: number[] = [];
  let [t0, f0] = [a, f(a)];
  for (let i = 1; i <= n; i++) {
    const t1 = a + ((b - a) * i) / n;
    const f1 = f(t1);
    if (f0 === 0) out.push(t0);
    else if (f0 * f1 < 0) {
      let [u, v] = [t0, t1];
      for (let k = 0; k < 70; k++) { const m = (u + v) / 2; if (f(m) * f0 > 0) u = m; else v = m; }
      out.push((u + v) / 2);
    }
    [t0, f0] = [t1, f1];
  }
  return out;
}
/** 점 q에서 곡선의 가장 가까운 점 */
export function nearest(c: Curve, q: Pt): { p: Pt; d: number; end: boolean } {
  const g = (t: number): number => { const [x, d] = [c.p(t), c.d(t)]; return (x[0] - q.x) * d[0] + (x[1] - q.y) * d[1]; };
  let best = { p: flat(c.p(c.a)), d: Infinity, end: true };
  const ring = !!c.round && c.b - c.a > TAU - 1e-9;
  for (const [t, end] of [[c.a, !ring] as const, [c.b, !ring] as const, ...roots(g, c.a, c.b).map((r) => [r, false] as const)]) {
    const p = flat(c.p(t));
    if (far(p, q) < best.d) best = { p, d: far(p, q), end };
  }
  return best;
}
const inRange = (c: Curve, t: number): boolean => { const k = (t - c.a) - TAU * Math.floor((t - c.a) / TAU); return k <= c.b - c.a + 1e-9 || k > TAU - 1e-9; };
/** 보이는 원 · 타원의 사분점: 3D에서 여전히 원이면 제 축, 아니면 두 축의 끝 */
function quads(c: Curve): Pt[] {
  if (!c.round) return [];
  const { u, v } = c.round;
  const [a, b, k] = [Math.hypot(...u), Math.hypot(...v), dot(u, v)];
  if (Math.abs(a - b) <= 1e-7 * a && Math.abs(k) <= 1e-7 * a * a) return [0, 1, 2, 3].map((i) => (i * TAU) / 4).filter((t) => inRange(c, t)).map((t) => flat(c.p(t)));
  // 가운데에서의 거리가 가장 크거나 작은 자리
  const g = (t: number): number => dot(mix(u, Math.cos(t), v, Math.sin(t)), mix(u, -Math.sin(t), v, Math.cos(t)));
  return roots(g, 0.123, 0.123 + TAU).filter((t) => inRange(c, t)).map((t) => flat(c.p(t)));
}

/** ins = 블록 참조의 삽입점들 */
export interface Scene { doc: CadDocument; pk: Picker; laid: Laid[]; ins: Pt[]; label: string; tol: number }
/** 맨 위의 객체는 그려진 상자가 커서에 닿을 때만 후보다: 상자 밖에 있는 호의 중심은 그 자리에 커서를 두어도 잡히지 않는다 */
const reachable = ({ pk, laid, ins }: Scene, cur: Pt, ap: number): readonly Laid[] => {
  if (ins.length) return pk.candidates(cur.x, cur.y, ap).length ? laid : [];
  const near = new Set(pk.candidates(cur.x, cur.y, ap).map((c) => c.handle));
  return laid.filter(({ it }) => near.has(it.e.handle));
};
export const pickerOf = (doc: CadDocument): Picker => {
  const { list } = buildSpace(doc, MODEL_SPACE, { text });
  return new Picker(doc, list.entities, text, MODEL_SPACE, undefined, undefined, list);
};
export const put = (doc: CadDocument, ...list: Entity[]): void => {
  for (const e of list) { doc.blocks.get(MODEL_SPACE)!.entities.push(e); doc.entityIndex.set(e.handle, e); }
};
export const define = (doc: CadDocument, name: string, entities: Entity[], more: object = {}): void => void doc.blocks.set(tableKey(name), { name, handle: H(), recordHandle: H(), basePoint: P([0, 0, 0]), flags: 0, entities, ...more } as never);
export const insertOf = (block: string, p: Put): InsertEntity =>
  ({ ...entityDefaults(), type: 'INSERT', handle: H(), block, insert: P(p.at), scale: P(p.s), rotation: p.rot, extrusion: P(p.n), columnCount: p.cols, rowCount: p.rows, columnSpacing: p.dx, rowSpacing: p.dy, attribs: [] }) as unknown as InsertEntity;

export const FORMS = ['고름', '다름', '거울', '뒤집힘', '기욺'] as const;
export function randomPut(form: (typeof FORMS)[number], grid: boolean, big: boolean): Put {
  const k = of(0.5, 2);
  const s: V = form === '다름' ? [k, of(0.4, 2.2), of(0.5, 2)] : form === '거울' ? [-k, k, k] : [k, k, k];
  const [w, tilt] = [of(0, TAU), of(0.2, 0.7)];
  const n: V = form === '뒤집힘' ? [0, 0, -1] : form === '기욺' ? [tilt * Math.cos(w), tilt * Math.sin(w), Math.sqrt(1 - tilt * tilt)] : [0, 0, 1];
  const at: V = [of(-40, 40) + (big ? 412345.678 : 0), of(-40, 40) + (big ? 4123456.789 : 0), form === '기욺' ? of(-3, 3) : 0];
  return { at, s, rot: pick([0, Math.PI / 2, of(0, TAU)]), n, cols: grid ? 3 : 1, rows: grid ? 2 : 1, dx: grid ? of(20, 60) : 0, dy: grid ? of(20, 60) : 0 };
}
export function* cellsOf(p: Put): Generator<Move> {
  for (let j = 0; j < p.rows; j++) for (let i = 0; i < p.cols; i++) yield mover(p, i, j);
}
const NORMALS: V[] = [[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, -1], unit([0.3, -0.2, 0.9])];
export const randomItems = (n: number, o: V = [0, 0, 0]): Item[] => Array.from({ length: n }, () => item(pick(TYPES), o, pick(NORMALS)));

export const PLACES = ['바로', '블록', '겹친 블록', '다중 삽입', '겹친 다중 삽입'] as const;
export function makeScene(place: (typeof PLACES)[number], form: (typeof FORMS)[number], big: boolean): Scene {
  const doc = createNewDocument('metric');
  const o: V = big && place === '바로' ? [401234.5, 4001234.25, 0] : [0, 0, 0];
  const items = randomItems(5, o);
  const label = `${place}${place === '바로' ? '' : ` ${form}`}${big ? ' 측량' : ''}`;
  const tol = big ? 3e-6 : 1e-7;
  if (place === '바로') {
    put(doc, ...items.map((i) => i.e));
    return { doc, pk: pickerOf(doc), laid: items.map((i) => lay(i, STAY)), ins: [], label, tol };
  }
  define(doc, 'B', items.map((i) => i.e));
  const p = randomPut(form, place === '다중 삽입', big);
  let moves = [...cellsOf(p)];
  // 다중 삽입의 칸마다 삽입점이 있다(맨 바깥 참조의 것은 첫 칸뿐)
  const ins = [flat(moves[0]!.p([0, 0, 0]))];
  if (place === '겹친 블록' || place === '겹친 다중 삽입') {
    const q = randomPut(pick(FORMS), place === '겹친 다중 삽입', false);
    define(doc, 'O', [insertOf('B', q)]);
    put(doc, insertOf('O', p));
    ins.push(flat(moves[0]!.p(P3(q.at, q.n))));
    moves = [...cellsOf(q)].flatMap((a) => moves.map((b) => then(a, b)));
  } else put(doc, insertOf('B', p));
  return { doc, pk: pickerOf(doc), laid: moves.flatMap((m) => items.map((i) => lay(i, m))), ins, label, tol };
}
/** 돌출 n의 참조에 적힌 삽입점 → 담은 좌표 */
function P3(at: V, n: V): V { return plane(n)(at); }
export const laidOf = (items: readonly Item[], p: Put): Laid[] => [...cellsOf(p)].flatMap((m) => items.map((i) => lay(i, m)));

/** 한 모드에서 잡힐 수 있는 점과 그 차례(커서까지의 거리, 테두리로 잡는 중심은 조준창의 절반) */
interface Want { p: Pt; d: number; type: string }
export function wants(laid: readonly Laid[], kind: SnapKind | 'tan지연', cur: Pt, ap: number, from: Pt): { list: Want[]; vague: boolean } {
  const list: Want[] = [];
  let vague = false;
  const take = (p: Pt, type: string, d = far(p, cur)): void => {
    if (Math.abs(d - ap) < 0.01 * ap) vague = true;
    if (d <= ap) list.push({ p, d, type });
  };
  for (const { it, m, curves } of laid) {
    if (kind === 'end' || kind === 'mid' || kind === 'nod' || kind === 'ins') { for (const v of it[kind]) take(flat(m.p(v)), it.type); continue; }
    if (kind === 'cen') for (const v of it.cen) take(flat(m.p(v)), it.type);
    if (kind === 'qua' && !it.type.includes('폴리선')) for (const c of curves) for (const q of quads(c)) take(q, it.type);
    if (kind === 'cen' ? !it.cen.length : kind === 'gcen' ? !it.gcen : kind === 'qua') continue;
    for (const c of curves) {
      const n = nearest(c, cur);
      if (Math.abs(n.d - ap) < 0.01 * ap) vague = true;
      if (n.d > ap * 1.01) continue;
      if (kind === 'nea') take(n.p, it.type);
      // 중심은 그 곡선의 것이다: 폴리선은 커서가 올라간 호 구간의(773차)
      else if (kind === 'cen') { if (c.round) take(flat(c.round.c), it.type, ap / 2); }
      else if (kind === 'gcen') take(flat(m.p(it.gcen!)), it.type, ap / 2);
      else if (kind === 'tan지연') { if (n.end && !c.line) vague = true; if (!c.line) take(n.p, it.type); }
      else if (kind === 'per' || (kind === 'tan' && !c.line)) {
        const g = (t: number): number => {
          const [x, d] = [c.p(t), c.d(t)];
          const [dx, dy] = [x[0] - from.x, x[1] - from.y];
          return kind === 'per' ? dx * d[0] + dy * d[1] : dx * d[1] - dy * d[0];
        };
        // 구간의 끝에 걸린 발은 있고 없음이 갈리지 않는다
        for (const t of [c.a, c.b]) if (c.b - c.a < TAU - 1e-9 && Math.abs(g(t)) < 1e-3 * Math.hypot(...c.d(t))) vague = true;
        for (const t of roots(g, c.a, c.b, 192)) take(flat(c.p(t)), it.type);
      }
    }
  }
  return { list: list.sort((a, b) => a.d - b.d), vague };
}

export const KINDS = ['end', 'mid', 'cen', 'gcen', 'nod', 'qua', 'ins', 'per', 'tan', 'nea', 'tan지연'] as const;
export interface Tally { seen: Map<string, [number, number]>; wrong: string[]; skipped: number }
export const newTally = (): Tally => ({ seen: new Map(), wrong: [], skipped: 0 });
const count = (t: Tally, k: string, bad: boolean): void => { const v = t.seen.get(k) ?? [0, 0]; v[0] += bad ? 1 : 0; v[1]++; t.seen.set(k, v); };

/** 커서 하나에서 모든 모드를 견준다 */
export function probe(s: Scene, cur: Pt, ap: number, from: Pt, tally: Tally): void {
  const { doc, pk, laid, ins, label, tol } = s;
  const say = (kind: string, type: string, bad: boolean, got: unknown, want: unknown): void => {
    if (bad && type === '없음') got = [got, laid.map((l) => l.it.type).join()];
    count(tally, `자리 ${label.replace(' 측량', '')} ${kind}`, bad);
    count(tally, `객체 ${type} ${kind}`, bad);
    if (bad) tally.wrong.push(`${label} ${kind} ${type} (${cur.x}, ${cur.y}) ap ${ap} from (${from.x}, ${from.y}): ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
  };
  const written = laid.some(({ it }) => it.type === '글자');
  for (const kind of KINDS) {
    const { list, vague } = wants(kind === 'cen' ? reachable(s, cur, ap) : laid, kind, cur, ap, from);
    if (kind === 'ins') for (const p of ins) if (far(p, cur) <= ap) list.push({ p, d: far(p, cur), type: '참조' });
    list.sort((a, b) => a.d - b.d);
    if (vague || (kind === 'ins' && ins.some((p) => Math.abs(far(p, cur) - ap) < 0.01 * ap))) { tally.skipped++; continue; }
    const late = kind === 'tan지연';
    const got = findSnaps(doc, pk, cur, ap, new Set<SnapKind>([late ? 'tan' : kind]), late ? null : from, late ? { deferTan: true } : undefined)[0];
    const best = list[0];
    // 글자의 획과 점의 표시에 걸린 근처점과 수선의 발은 셈하지 않는다
    if ((kind === 'nea' || kind === 'per') && got && laid.some(({ it }) => it.type === '글자' || it.type === '점') && !laid.some(({ curves }) => curves.some((c) => nearest(c, got).d <= tol))) { tally.skipped++; continue; }
    // 곡선 위의 가장 가까운 점은 거리의 바닥이 평평해 자리가 √ε만큼 흔들린다: 곡선 위이고 거리가 같으면 맞다
    const slides = kind === 'nea' || late;
    const ok = !best ? !got : !!got && (slides ? far(got, cur) <= best.d + 2 * tol && laid.some(({ curves }) => curves.some((c) => nearest(c, got).d <= tol)) : list.some((w) => w.d <= best.d + 2 * tol && far(w.p, got) <= tol));
    if (!best && !got) count(tally, `없음 ${kind}`, false);
    else say(kind, best?.type ?? '없음', !ok, got && { x: got.x, y: got.y }, best ?? null);
  }
  // 연장의 획득점: 선 · 광선 · 호 · 열린 폴리선의 끝. 호는 보이는 모양이 원일 때만
  const ends: { p: Pt; d: number; ok: (a: ExtAnchor) => boolean; type: string }[] = [];
  let vague = false;
  for (const { it, curves } of laid) {
    if (!['선', '광선', '호', '열린 폴리선', '무거운 폴리선'].includes(it.type) || it.closed) continue;
    for (const [c, t, s] of [[curves[0]!, curves[0]!.a, -1], ...(it.type === '광선' ? [] : [[curves.at(-1)!, curves.at(-1)!.b, 1]])] as [Curve, number, number][]) {
      const p = flat(c.p(t));
      const d = far(p, cur);
      if (Math.abs(d - ap) < 0.01 * ap) vague = true;
      if (d > ap) continue;
      if (c.round) {
        const { c: o, u, v } = c.round;
        const [a, b] = [Math.hypot(u[0], u[1]), Math.hypot(v[0], v[1])];
        if (Math.abs(a - b) > 1e-7 * a || Math.abs(u[0] * v[0] + u[1] * v[1]) > 1e-7 * a * a) continue;
        ends.push({ p, d, type: it.type, ok: ({ arc }) => !!arc && Math.abs(arc.cx - o[0]) <= tol && Math.abs(arc.cy - o[1]) <= tol && Math.abs(arc.r - a) <= tol });
      } else {
        const w = c.d(t);
        const l = Math.hypot(w[0], w[1]);
        ends.push({ p, d, type: it.type, ok: ({ dir }) => !!dir && Math.hypot(dir.x - (s * w[0]) / l, dir.y - (s * w[1]) / l) <= 1e-6 });
      }
    }
  }
  if (!vague) {
    const got = (findExtAnchor as (pk: Picker, p: Pt, ap: number, doc: CadDocument) => ExtAnchor | null)(pk, cur, ap, doc);
    const best = ends.sort((a, b) => a.d - b.d)[0];
    if (!best && !got) count(tally, '없음 ext', false);
    else say('ext', best?.type ?? '없음', !(best && got && ends.some((w) => w.d <= best.d + 2 * tol && far(w.p, got.p) <= tol && w.ok(got))), got, best?.p ?? null);
  }
  // 평행의 방향: 가장 가까운 곧은 선
  const rows = laid.flatMap(({ it, curves }) => curves.filter((c) => c.line).map((c) => ({ it, c, ...nearest(c, cur) }))).sort((a, b) => a.d - b.d);
  const [one, two] = rows;
  if (one && Math.abs(one.d - ap) > 0.01 * ap && !(two && two.d - one.d < 0.02 * ap) && !written) {
    const got = segmentDirAt(doc, pk, cur, ap);
    if (one.d > ap) { if (got) say('par', '없음', true, got, null); else count(tally, '없음 par', false); } else {
      const w = one.c.d(0);
      const l = Math.hypot(w[0], w[1]);
      say('par', one.it.type, !got || far(got.at, one.p) > tol || Math.abs(got.dir.x * w[1] - got.dir.y * w[0]) / l > 1e-6, got, one.p);
    }
  }
}

/** 커서 자리: 곡선 위 · 곁 · 조준창 끝 · 정의점 곁 */
export function cursors(s: Scene, n: number, tally: Tally): void {
  const spots = s.laid.flatMap(({ it, m }) => [...it.end, ...it.mid, ...it.cen, ...it.nod, ...it.ins].map((v) => flat(m.p(v))));
  const curves = s.laid.flatMap((l) => l.curves);
  for (let k = 0; k < n; k++) {
    const ap = of(0.3, 2.5);
    const c = roll() < 0.6 && curves.length ? pick(curves) : null;
    const at = c ? flat(c.p(c.line && c.b > 1 ? of(Math.max(c.a, -30), 30) : of(c.a, c.b))) : pick(spots);
    const j = pick([0.05, 0.6, 1.4]) * ap;
    const cur = { x: at.x + of(-j, j), y: at.y + of(-j, j) };
    const w = of(0, TAU);
    const r = of(1, 30);
    probe(s, cur, ap, { x: cur.x + r * Math.cos(w), y: cur.y + r * Math.sin(w) }, tally);
  }
}

export function run(start: number, scenes: number, each: number, tally = newTally()): Tally {
  reseed(start);
  for (let i = 0; i < scenes; i++) {
    const place = PLACES[i % PLACES.length]!;
    const form = FORMS[Math.floor(i / PLACES.length) % FORMS.length]!;
    cursors(makeScene(place, form, Math.floor(i / (PLACES.length * FORMS.length)) % 2 === 1), each, tally);
  }
  return tally;
}
/** 자리 × 모드의 표(틀린 수/본 수) */
export function table(t: Tally, head: '자리' | '객체'): string {
  const rows = new Map<string, Map<string, string>>();
  const kinds = [...KINDS, 'ext', 'par'];
  for (const [k, [bad, all]] of t.seen) {
    if (!k.startsWith(`${head} `)) continue;
    const at = k.lastIndexOf(' ');
    const row = k.slice(head.length + 1, at);
    if (!rows.has(row)) rows.set(row, new Map());
    rows.get(row)!.set(k.slice(at + 1), `${bad}/${all}`);
  }
  return [[head, ...kinds].join('\t'), ...[...rows].sort().map(([r, m]) => [r, ...kinds.map((k) => m.get(k) ?? '-')].join('\t'))].join('\n');
}
