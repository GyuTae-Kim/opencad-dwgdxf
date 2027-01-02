/**
 * 기초와 슬래브의 콘크리트 · 거푸집 · 철근과 버림콘크리트 · 잡석(SLABQTY — 817차). 길이는 모두 mm. 규칙은 정한 것이다
 *  - 만나는 데는 한 번만 센다. 겹친 독립기초는 두꺼운 것이, 독립기초와 줄기초는 독립기초가, 줄기초끼리는 하나만 지나간다(보와 같은 차례). 온통기초 안의 더 두꺼운 데(제 부호가 있는 것)는 그 부호의 두께로 바닥까지 센다
 *  - 거푸집: 기초는 옆만(밑은 버림콘크리트에 닿는다). 맞닿은 것이 있으면 더 두꺼운 만큼만. 슬래브는 밑과, 받치는 것 없이 드러난 끝과 뚫린 데의 옆
 *  - 버림콘크리트와 잡석: 기초의 겉을 넣은 폭만큼 내민 것들을 겹친 데는 한 번만 센 넓이 × 넣은 두께
 *  - 철근은 넣은 간격으로 한 가닥씩 놓아, 그 자리에서 칸을 지나는 길이를 잰다: ㄴ자와 비스듬한 칸, 뚫린 데에서 끊긴 것도 같은 셈이다. 받치는 데에서는 정착만큼 더하고, 드러난 끝에서는 피복만큼 빼고 넣은 길이만큼 구부린다
 *  - 단부와 중앙이 다른 상부근: 두 데에 함께 드는 가닥은 지나가고, 단부에 더 있는 것은 단부의 길이 + 정착 + 여장, 중앙에 더 있는 것은 중앙의 길이 + 여장 둘(보와 같음)
 *  - 말뚝(819차)은 개수와 길이의 합이다. 현장에서 타설한다고 적은 것만 지름과 길이로 콘크리트를 낸다: 만들어 온 말뚝의 콘크리트는 타설하지 않는다
 *  - 말뚝의 철근(821차): 주근은 말뚝의 길이에서 밑의 피복을 빼고 기초로 들어가는 정착을 더한 것. 띠철근은 두 끝에서 피복만큼 안쪽부터 적힌 간격으로 두르고, 둘레는 피복을 뺀 동그라미에 갈고리 둘(기둥과 같음).
 *    나선은 같은 구간을 적힌 간격으로 감은 한 가닥의 길이에 두 끝에서 더 감는 수를 더한다. 길이를 모르거나 주근과 띠철근 가운데 하나만 적었으면 셈하지 않는다
 *  - 뚫린 데의 둘레와 귀를 보강하는 철근, 받침 철근(우마 · 스페이서)은 표에 없으면 세지 않는다
 */
import type { Vec2 } from '../../core/model';
import type { Beam, Column, PlanRead } from '../frame/plan';
import { pieceToCurve } from '../hatch/curves';
import { buildGraph } from '../hatch/graph';
import { countOf, piecesOf, unitOf } from '../rebar/calc';
import { kgOf } from '../rebar/sheet';
import { cross, dot, far, sub, unit } from '../runs/plane';
import { facesOf } from '../wallqty/faces';
import { areaOf, cutAway, meetLine, meetOf } from '../wallqty/poly';
import type { Cell, Rim } from './cells';
import type { BarSpec, BaseEntry, Dir, Layer } from './schedule';
import type { Bar } from './words';

export interface BaseOpts {
  /** 같은 층의 수. 슬래브에만 */
  times: number;
  /** 버림콘크리트와 잡석의 두께, 기초의 겉에서 내민 폭. 0이면 없다 */
  lean: number;
  leanOut: number;
  rubble: number;
  rubbleOut: number;
  /** 피복 */
  coverF: number;
  coverS: number;
  /** 기초 철근의 끝을 구부려 올린 길이 */
  bend: number;
  /** 지름의 배수: 정착 · 이음 · 여장 */
  anchor: number;
  lap: number;
  extra: number;
  /** 상부근의 단부: 짧은 쪽 안목 길이의 % */
  zone: number;
  /** 첫 가닥이 받치는 데에서 떨어진 거리 */
  inset: number;
  stock: number;
  /** 위와 아래를 적지 않은 기초의 배근: 셈하지 않음 · 아래만 · 두 켜 */
  bare: 'ask' | 'one' | 'two';
  /** 말뚝(821차): 피복, 띠철근의 갈고리(지름의 배), 나선의 두 끝에서 더 감는 수 */
  coverP: number;
  hook: number;
  turns: number;
}
export const FIRST_OPTS: BaseOpts = { times: 1, lean: 0, leanOut: 100, rubble: 0, rubbleOut: 100, coverF: 80, coverS: 20, bend: 0, anchor: 40, lap: 50, extra: 15, zone: 25, inset: 50, stock: 12000, bare: 'ask', coverP: 80, hook: 10, turns: 1.5 };

export interface Run {
  dir: 'short' | 'long';
  layer: Layer;
  grade: string;
  d: number;
  long: number;
  n: number;
  /** 말뚝의 것이면 어느 철근인지. dir과 layer는 뜻이 없다 */
  part?: 'main' | 'tie' | 'coil';
}
/** 철근을 셈하지 못한 까닭. long · half · made · thin은 말뚝의 것: 길이를 모름 · 주근이나 띠철근이 없음 · 만들어 온 말뚝 · 피복보다 가늚 */
export type NoSteel = 'none' | 'unread' | 'layer' | 'long' | 'half' | 'made' | 'thin';
export interface Amount {
  area: number;
  concrete: number;
  form: number;
  runs: Run[] | null;
  why?: NoSteel;
}
type Loops = readonly (readonly Rim[])[];

// --- 철근 -----------------------------------------------------------------------------------

/** 가닥 하나가 지나는 구간: 길이와, 두 끝이 받치는 데인지 */
interface Chord {
  long: number;
  held: [boolean, boolean];
}
/** 방향 u로 v 자리에 놓은 가닥이 고리들 안을 지나는 구간들 */
function chordsAt(loops: Loops, u: Vec2, v: number): Chord[] {
  const hits: { s: number; held: boolean }[] = [];
  for (const l of loops)
    for (const { a, b, to } of l) {
      const [p, q] = [cross(u, a) - v, cross(u, b) - v];
      if (p > 0 === q > 0) continue;
      hits.push({ s: dot(u, a) + ((dot(u, b) - dot(u, a)) * p) / (p - q), held: to.k !== 'free' && to.k !== 'bare' });
    }
  hits.sort((x, y) => x.s - y.s);
  const out: Chord[] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i + 1]!.s - hits[i]!.s > 1) out.push({ long: hits[i + 1]!.s - hits[i]!.s, held: [hits[i]!.held, hits[i + 1]!.held] });
  return out;
}
const spread = (loops: Loops, w: Vec2): [number, number] => loops[0]!.reduce<[number, number]>((m, { a }) => ((t) => [Math.min(m[0], t), Math.max(m[1], t)])(cross(w, a)), [Infinity, -Infinity]);
/** 칸의 두 방향: 가장 길게 놓인 변의 방향과 그 직각. short = 짧은 쪽과 나란한 방향 */
export function axesIn(loops: Loops): { short: Vec2; long: Vec2; x: Vec2; y: Vec2; clear: [number, number] } {
  const list: { u: Vec2; n: number }[] = [];
  for (const { a, b } of loops[0]!) {
    const d = far(a, b);
    if (d < 1) continue;
    const u = unit(sub(b, a));
    const had = list.find((x) => Math.min(Math.abs(cross(x.u, u)), Math.abs(dot(x.u, u))) < 0.01);
    if (had) had.n += d;
    else list.push({ u, n: d });
  }
  let u = list.reduce((m, x) => (x.n > m.n + 1 ? x : m)).u;
  // 도면의 가로에 가까운 쪽이 x
  if (Math.abs(u.y) > Math.abs(u.x) + 1e-9) u = { x: u.y, y: -u.x };
  if (u.x < 0) u = { x: -u.x, y: -u.y };
  const v = { x: -u.y, y: u.x };
  const [y0, y1] = spread(loops, u);
  const [x0, x1] = spread(loops, v);
  const [wide, tall] = [x1 - x0, y1 - y0];
  return wide <= tall ? { short: u, long: v, x: u, y: v, clear: [wide, tall] } : { short: v, long: u, x: u, y: v, clear: [tall, wide] };
}

interface Lay {
  loops: Loops;
  axes: ReturnType<typeof axesIn>;
  /** 드러난 끝에서 빼는 피복과 더하는 구부림, 첫 가닥까지 */
  cover: number;
  bend: number;
  inset: number;
}
type Slot = { end: Bar[] | null; mid: Bar[] | null };
/** 그 켜와 방향의 배근: 단부와 중앙. 적지 않았으면 null */
function slotOf(specs: readonly BarSpec[], layer: Layer, dir: 'short' | 'long', named: Dir, loose: boolean): Slot {
  const own = specs.filter((s) => (s.layers.length ? s.layers.includes(layer) : loose) && (!s.dirs.length || s.dirs.includes(dir) || s.dirs.includes(named)));
  const at = (part: 'end' | 'mid'): Bar[] | null => own.find((s) => s.part === part)?.bars ?? own.find((s) => s.part === 'all')?.bars ?? null;
  const [end, mid] = [at('end'), at('mid')];
  // 한쪽만 적은 것은 다른 쪽에 없는 것이다
  return end || mid ? { end: end ?? [], mid: mid ?? [] } : { end: null, mid: null };
}
/** 폭을 따라 놓는 가닥의 수 */
const countIn = (b: Bar, wide: number, inset: number): number => (b.gap === null ? b.n : b.n * (countOf(wide, b.gap, 'both', true, inset) ?? 0));

/** 고리 하나에 놓이는 철근. 읽지 못했거나 모자라면 까닭 */
export function barsOf(e: BaseEntry, lay: Lay, o: BaseOpts): Run[] | NoSteel {
  if (e.unread.length || e.twice) return 'unread';
  if (!e.specs.length) return 'none';
  const loose = e.specs.some((s) => !s.layers.length);
  if (loose && o.bare === 'ask') return 'layer';
  const { loops, axes } = lay;
  const out: Run[] = [];
  const end = (axes.clear[0] * o.zone) / 100;
  for (const layer of ['bottom', 'top'] as const)
    for (const dir of ['short', 'long'] as const) {
      const u = axes[dir];
      const slot = slotOf(e.specs, layer, dir, u === axes.x ? 'x' : 'y', loose && (layer === 'bottom' || o.bare === 'two'));
      if (!slot.end || !slot.mid) continue;
      const [v0, v1] = spread(loops, u);
      const wide = v1 - v0;
      const kinds = [...new Map([...slot.end, ...slot.mid].map((b) => [b.grade + b.d, b])).values()];
      for (const { grade, d } of kinds) {
        const nOf = (l: readonly Bar[]): number => l.reduce((n, b) => n + (b.grade === grade && b.d === d ? countIn(b, wide, lay.inset) : 0), 0);
        const [nEnd, nMid] = [nOf(slot.end), nOf(slot.mid)];
        const through = Math.min(nEnd, nMid);
        /** 끝 하나에 더하는 길이 */
        const tail = (held: boolean): number => (held ? o.anchor * d : lay.bend - lay.cover);
        const put = (n: number, long: (c: Chord) => number[]): void => {
          for (let i = 0; i < n; i++) {
            const v = n === 1 ? (v0 + v1) / 2 : v0 + lay.inset + ((wide - 2 * lay.inset) * i) / (n - 1);
            for (const c of chordsAt(loops, u, v)) for (const x of long(c)) if (x > 1) add(out, { dir, layer, grade, d, long: x, n: 1 });
          }
        };
        put(through, (c) => [c.long + tail(c.held[0]) + tail(c.held[1])]);
        // 단부에만 더 있는 것은 받치는 데가 있는 끝에만
        put(nEnd - through, (c) => c.held.flatMap((h) => (h ? [Math.min(end, c.long) + (o.anchor + o.extra) * d] : [])));
        put(nMid - through, (c) => [c.long - c.held.filter((h) => h).length * end + 2 * o.extra * d]);
      }
    }
  return out;
}
/** 같은 것은 하나로. 길이는 반올림한 열쇠로 가르지 않고 0.5 mm 안에서 견준다 */
function add(list: Run[], r: Run): void {
  const had = list.find((x) => x.d === r.d && x.layer === r.layer && x.dir === r.dir && x.grade === r.grade && Math.abs(x.long - r.long) < 0.5);
  if (had) had.n += r.n;
  else list.push({ ...r });
}

/** 말뚝 하나의 철근(821차). 배근을 적지 않은 만들어 온 말뚝은 철근이 없는 것이 아니라 셀 것이 없는 것이라 빈 목록이다 */
export function pileBars(e: BaseEntry, o: BaseOpts): Run[] | NoSteel {
  const { cage } = e;
  if (!cage) return e.cast ? 'none' : [];
  if (e.twice || typeof cage === 'string') return 'unread';
  // PHC나 강관에 적힌 배근은 두부를 기초에 잇는 것일 수 있다: 온 길이로 셈하지 않는다
  if (e.cast === false) return 'made';
  if (!cage.main || !cage.tie) return 'half';
  if (e.long === null || e.dia === null) return 'long';
  const { tie } = cage;
  const ring = Math.PI * (e.dia - 2 * o.coverP);
  const high = e.long - 2 * o.coverP;
  const n = countOf(e.long, tie.gap, 'both', true, o.coverP);
  if (!(ring > 0) || !(high > 0) || n === null) return 'thin';
  const own = { dir: 'long', layer: 'bottom' } as const;
  return [
    ...cage.main.map((b): Run => ({ ...own, part: 'main', grade: b.grade, d: b.d, long: e.long! - o.coverP + o.anchor * b.d, n: b.n })),
    tie.coil ? { ...own, part: 'coil', grade: tie.grade, d: tie.d, long: (high / tie.gap) * Math.hypot(ring, tie.gap) + 2 * o.turns * ring, n: 1 } : { ...own, part: 'tie', grade: tie.grade, d: tie.d, long: ring + 2 * o.hook * tie.d, n },
  ];
}

// --- 기초 -----------------------------------------------------------------------------------

const outward = (r: readonly Vec2[]): readonly Vec2[] => (r.reduce((n, a, i) => n + cross(a, r[(i + 1) % r.length]!), 0) < 0 ? [...r].reverse() : r);
/** 평면에서 읽은 독립기초(columns)와 줄기초(beams), 온통기초(cells)의 물량. tOf = 그 부호의 두께 */
export interface Bases {
  pads: { c: Column; e: BaseEntry; t: number }[];
  strips: { b: Beam; e: BaseEntry; t: number }[];
  mats: { cell: Cell; e: BaseEntry; t: number }[];
}
export function basesOf(plan: PlanRead, cells: readonly Cell[], entryOf: (name: string) => BaseEntry | null, wrote: (name: string) => number | null): Bases {
  const thick = (e: BaseEntry): number => e.t ?? wrote(e.name) ?? 0;
  const take = <T extends { name: string }>(l: readonly T[]): { x: T; e: BaseEntry }[] => l.flatMap((x) => ((e) => (e ? [{ x, e }] : []))(entryOf(x.name)));
  return {
    pads: take(plan.columns).map(({ x, e }) => ({ c: x, e, t: thick(e) })),
    strips: take(plan.beams).map(({ x, e }) => ({ b: x, e, t: thick(e) })),
    mats: take(cells).flatMap(({ x, e }) => (e.family === 'foot' ? [{ cell: x, e, t: thick(e) }] : [])),
  };
}

/**
 * 독립기초의 변 a → b(바깥이 오른쪽)가 줄기초의 옆과 한 줄로 맞닿은 데(825차): 그 사이에는 거푸집이 없다. 줄기초의 끝이 닿은 데(met)와는 다르다. 자리는 변을 따라, 그리고 줄기초를 따라
 */
function beside(a: Vec2, b: Vec2, { b: s }: Bases['strips'][number]): { s0: number; s1: number; u0: number; u1: number; side: 0 | 1 } | null {
  const [u, l] = [unit(sub(b, a)), far(a, b)];
  if (l < 1e-6 || Math.abs(cross(u, s.u)) > 0.01) return null;
  const [p, q] = [sub(a, s.o), sub(b, s.o)];
  const t = (cross(s.u, p) + cross(s.u, q)) / 2;
  const way = dot(u, s.u) > 0 ? 1 : -1;
  // 바깥(변의 오른쪽)이 줄기초의 속이어야 한다
  if (Math.abs(Math.abs(t) - s.b / 2) > 5 || t * way < 0) return null;
  const side = t > 0 ? 1 : 0;
  const [x, y] = ([0, 1] as const).map((k) => ((e) => (!e.length ? s.ends[k].s : (side ? e.at(-1)! : e[0]!).s))(s.ends[k].edge)) as [number, number];
  const at = dot(s.u, p);
  const [u0, u1] = [Math.max(x, Math.min(at, at + way * l)), Math.min(y, Math.max(at, at + way * l))];
  if (u1 - u0 < 1) return null;
  return { u0, u1, side, ...(way > 0 ? { s0: u0 - at, s1: u1 - at } : { s0: at - u1, s1: at - u0 }) };
}

/** 그 변이 줄기초의 끝(k)의 줄에 놓여 끝을 막은 데(828차): 변을 따라, 그리고 폭을 따라. 끝의 한쪽만 막는 기초도 있다 */
function atEnd(a: Vec2, b: Vec2, { b: s }: Bases['strips'][number], k: 0 | 1): { s0: number; s1: number; t0: number; t1: number } | null {
  const [u, l] = [unit(sub(b, a)), far(a, b)];
  // 바깥(변의 오른쪽)이 줄기초의 속이어야 한다
  const way = cross(u, s.u) > 0 ? 1 : -1;
  if (l < 1e-6 || Math.abs(dot(u, s.u)) > 0.01 || way !== (k ? 1 : -1) || Math.abs(dot(s.u, sub(a, s.o)) - s.ends[k].s) > 5) return null;
  const [p, q] = [cross(s.u, sub(a, s.o)), cross(s.u, sub(b, s.o))];
  const [t0, t1] = [Math.max(-s.b / 2, Math.min(p, q)), Math.min(s.b / 2, Math.max(p, q))];
  if (t1 - t0 < 1) return null;
  return { t0, t1, ...(q > p ? { s0: t0 - p, s1: t1 - p } : { s0: p - t1, s1: p - t0 }) };
}
/** 줄기초의 끝에서 독립기초들이 막은 데들 */
const endsAt = (rings: readonly (readonly Vec2[])[], strip: Bases['strips'][number], k: 0 | 1): { i: number; t0: number; t1: number }[] => rings.flatMap((r, i) => r.flatMap((p, n) => ((m) => (m ? [{ i, t0: m.t0, t1: m.t1 }] : []))(atEnd(p, r[(n + 1) % r.length]!, strip, k))));

/** 독립기초 하나하나. 겹친 것은 두꺼운 것이 갖는다 */
export function padAmounts({ pads, strips, mats }: Bases, o: BaseOpts): Amount[] {
  const rings = pads.map((p) => outward(p.c.ring));
  const boxes = rings.map((r) => r.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }));
  /** i보다 먼저인지: 두꺼운 것, 넓은 것, 앞의 것 */
  const before = (k: number, i: number): boolean => (Math.abs(pads[k]!.t - pads[i]!.t) > 0.5 ? pads[k]!.t > pads[i]!.t : Math.abs(pads[k]!.c.area - pads[i]!.c.area) > 1 ? pads[k]!.c.area > pads[i]!.c.area : k < i);
  const met = pads.map((p) => p.c.met.reduce((n, m) => n + m.long * Math.min(p.t, strips[m.i]?.t ?? 0), 0));
  // 온통기초 속에 놓인 것: 맞닿은 옆은 온통기초의 두께만큼 묻힌다
  for (const m of mats) for (const l of m.cell.loops) for (const r of l) if (r.to.k === 'pad') met[r.to.i]! += far(r.a, r.b) * Math.min(pads[r.to.i]!.t, m.t);
  return pads.map((p, i) => {
    const near = rings.flatMap((_, k) => (k !== i && boxes[k]!.x0 < boxes[i]!.x1 + 2 && boxes[k]!.x1 > boxes[i]!.x0 - 2 && boxes[k]!.y0 < boxes[i]!.y1 + 2 && boxes[k]!.y1 > boxes[i]!.y0 - 2 ? [k] : []));
    const over = near.filter((k) => areaOf(meetOf(rings[i]!, rings[k]!)) > 1);
    const area = over.filter((k) => before(k, i)).reduce((l, k) => cutAway(l, rings[k]!), [rings[i]! as Vec2[]]).reduce((n, q) => n + areaOf(q), 0);
    let form = 0;
    rings[i]!.forEach((a, n) => {
      const b = rings[i]![(n + 1) % rings[i]!.length]!;
      const l = far(a, b);
      if (l < 1e-6) return;
      const u = unit(sub(b, a));
      // 겉에서 1 mm 바깥에 놓인 다른 기초가 덮는 만큼. 여럿이면 가장 두꺼운 것
      const off = { x: u.y, y: -u.x };
      const met1 = (way: 1 | -1, list: readonly number[]): { s0: number; s1: number; t: number }[] => list.flatMap((k) => ((m) => (m.length ? [{ s0: dot(u, sub(m[0]!, a)), s1: dot(u, sub(m[1]!, a)), t: pads[k]!.t }] : []))(meetLine({ x: a.x + way * off.x, y: a.y + way * off.y }, { x: b.x + way * off.x, y: b.y + way * off.y }, rings[k]!)));
      const hid = [...met1(1, near), ...strips.flatMap((x) => ((m) => (m ? [{ s0: m.s0, s1: m.s1, t: x.t }] : []))(beside(a, b, x))), ...strips.flatMap((x) => ([0, 1] as const).flatMap((k) => (x.b.ends[k].stop.k === 'tip' ? ((m) => (m ? [{ s0: m.s0, s1: m.s1, t: x.t }] : []))(atEnd(a, b, x, k)) : [])))];
      // 안쪽이 먼저인 기초의 자리면 이 변은 그 기초 속이거나 그 기초가 센다
      const theirs = met1(-1, over.filter((k) => before(k, i)));
      const cuts = [0, l, ...[...hid, ...theirs].flatMap((h) => [h.s0, h.s1])].filter((s) => s >= 0 && s <= l).sort((x, y) => x - y);
      for (let k = 1; k < cuts.length; k++) ((s) => !theirs.some((h) => s > h.s0 && s < h.s1) && (form += (cuts[k]! - cuts[k - 1]!) * Math.max(0, p.t - hid.reduce((m, h) => (s > h.s0 && s < h.s1 ? Math.max(m, h.t) : m), 0))))((cuts[k]! + cuts[k - 1]!) / 2);
    });
    // 둥근 기초(819차): 다각형으로 잰 것을 참 동그라미의 넓이와 둘레로 고치고, 철근은 도면의 가로와 세로로 놓는다
    const { c } = p;
    const [ka, kf] = c.round ? [c.area / areaOf(rings[i]!), c.girth / rings[i]!.reduce((n, a, k) => n + far(a, rings[i]![(k + 1) % rings[i]!.length]!), 0)] : [1, 1];
    const free: Rim[] = rings[i]!.map((a, n) => ({ a, b: rings[i]![(n + 1) % rings[i]!.length]!, to: { k: 'free' } }));
    const got = barsOf(p.e, { loops: [free], axes: c.round ? { short: { x: 1, y: 0 }, long: { x: 0, y: 1 }, x: { x: 1, y: 0 }, y: { x: 0, y: 1 }, clear: [c.b, c.b] } : turned(axesIn([free]), p), cover: o.coverF, bend: o.bend, inset: o.coverF }, o);
    return { area: (area * ka) / 1e6, concrete: (area * ka * p.t) / 1e9, form: Math.max(0, form * kf - met[i]!) / 1e6, ...steel(got) };
  });
}
/** 일람표의 X는 앞에 적은 수(폭)의 방향이다: 돌려 놓은 기초에서도 */
const turned = (a: ReturnType<typeof axesIn>, { e }: Bases['pads'][number]): ReturnType<typeof axesIn> => (e.b === null || e.l === null || Math.abs(e.b - e.l) < 1 ? a : e.b < e.l ? { ...a, x: a.short, y: a.long } : { ...a, x: a.long, y: a.short });
const steel = (got: Run[] | NoSteel): Pick<Amount, 'runs' | 'why'> => (typeof got === 'string' ? { runs: null, why: got } : { runs: got });

/** 줄기초 하나하나. 길이는 받치는 것(독립기초 · 먼저 지나가는 줄기초)의 겉에서 겉까지다 */
export function stripAmounts({ pads, strips }: Bases, o: BaseOpts): Amount[] {
  const rings = pads.map((p) => outward(p.c.ring));
  return strips.map((strip) => {
    const { b, e, t } = strip;
    let form = 0;
    for (const s of b.sides) form += Math.max(0, s.long - s.met.reduce((n, m) => n + m.long, 0)) * t + s.met.reduce((n, m) => n + m.long * Math.max(0, t - (strips[m.i]?.t ?? 0)), 0);
    // 옆에 맞닿은 독립기초: 겹친 두 기초가 함께 닿은 데는 두꺼운 것으로 한 번만
    const by = rings.flatMap((r, i) => r.flatMap((p, k) => ((m) => (m ? [{ ...m, t: Math.min(t, pads[i]!.t) }] : []))(beside(p, r[(k + 1) % r.length]!, strip))));
    for (const k of [0, 1] as const) {
      const mine = by.filter((m) => m.side === k);
      const cuts = mine.flatMap((m) => [m.u0, m.u1]).sort((x, y) => x - y);
      for (let i = 1; i < cuts.length; i++) ((m) => (form -= (cuts[i]! - cuts[i - 1]!) * mine.reduce((n, x) => (m > x.u0 && m < x.u1 ? Math.max(n, x.t) : n), 0)))((cuts[i]! + cuts[i - 1]!) / 2);
    }
    for (const k of [0, 1] as const) {
      const x = b.ends[k];
      const at = x.stop.k === 'tip' || x.stop.k === 'column' ? endsAt(rings, strip, k) : [];
      if (at.length) {
        // 기초가 막지 않은 데는 드러난 끝이다
        const cuts = [-b.b / 2, b.b / 2, ...at.flatMap((m) => [m.t0, m.t1])].sort((p, q) => p - q);
        for (let i = 1; i < cuts.length; i++) ((m) => (form += (cuts[i]! - cuts[i - 1]!) * Math.max(0, t - at.reduce((n, y) => (m > y.t0 && m < y.t1 ? Math.max(n, pads[y.i]!.t) : n), 0))))((cuts[i]! + cuts[i - 1]!) / 2);
        continue;
      }
      const wide = x.edge.length > 1 ? far({ x: x.edge[0]!.t, y: x.edge[0]!.s }, { x: x.edge.at(-1)!.t, y: x.edge.at(-1)!.s }) : b.b;
      const over = x.stop.k === 'column' ? (pads[x.stop.i]?.t ?? 0) : x.stop.k === 'beam' ? (strips[x.stop.i]?.t ?? 0) : x.stop.k === 'line' ? t : 0;
      form += wide * Math.max(0, t - over);
    }
    const p = (s: number, q: number): Vec2 => ({ x: b.o.x + b.u.x * s - b.u.y * q, y: b.o.y + b.u.y * s + b.u.x * q });
    const [w, s0, s1] = [b.b / 2, b.ends[0].s, b.ends[1].s];
    // 기초가 끝의 일부만 막으면 거기 닿은 가닥만 정착한다(834차): 전에는 모두 정착한 것으로 세었다
    const tip = (k: 0 | 1): Rim[] => {
      const { s, stop } = b.ends[k];
      const at = stop.k === 'tip' || stop.k === 'column' ? endsAt(rings, strip, k) : [];
      const in2 = (q: number): boolean => (at.length ? at.some((m) => q > m.t0 && q < m.t1) : stop.k !== 'tip');
      const qs = [-w, w, ...at.flatMap((m) => [m.t0, m.t1])].filter((q, i, l) => q >= -w && q <= w && l.indexOf(q) === i).sort((x, y) => (k ? x - y : y - x));
      return qs.slice(1).map((q, i): Rim => ({ a: p(s, qs[i]!), b: p(s, q), to: { k: in2((q + qs[i]!) / 2) ? 'hold' : 'free' } }));
    };
    const loop: Rim[] = [{ a: p(s0, -w), b: p(s1, -w), to: { k: 'free' } }, ...tip(1), { a: p(s1, w), b: p(s0, w), to: { k: 'free' } }, ...tip(0)];
    // 「단변」은 폭을 가로지르는 것이다: 폭보다 짧은 토막에서도
    const across = { x: -b.u.y, y: b.u.x };
    const got = barsOf(e, { loops: [loop], axes: { short: across, long: b.u, x: across, y: b.u, clear: [b.b, s1 - s0] }, cover: o.coverF, bend: o.bend, inset: o.coverF }, o);
    return { area: b.area / 1e6, concrete: (b.area * t) / 1e9, form: form / 1e6, ...steel(got) };
  });
}

/** 칸 하나: 온통기초면 옆만, 슬래브면 밑과 드러난 끝. tOf = 이웃한 칸과 독립기초의 두께 */
export function cellAmount(cell: Cell, e: BaseEntry, t: number, thick: { cell: (i: number) => number; pad: (i: number) => number }, o: BaseOpts): Amount & { dark: number } {
  let [form, dark] = [e.family === 'slab' ? cell.area : 0, 0];
  for (const l of cell.loops)
    for (const { a, b, to } of l) {
      const d = far(a, b);
      if (to.k === 'free') form += d * t;
      // 부호가 없는 칸의 너머는 모른다
      else if (to.k === 'bare') dark += d;
      else if (to.k === 'cell') form += d * Math.max(0, t - thick.cell(to.i));
      else if (to.k === 'pad') form += d * Math.max(0, t - thick.pad(to.i));
    }
  const foot = e.family === 'foot';
  const got = barsOf(e, { loops: cell.loops, axes: axesIn(cell.loops), cover: foot ? o.coverF : o.coverS, bend: foot ? o.bend : 0, inset: foot ? o.coverF : o.inset }, o);
  return { area: cell.area / 1e6, concrete: (cell.area * t) / 1e9, form: form / 1e6, dark, ...steel(got) };
}

// --- 버림콘크리트와 터파기의 바닥 ---------------------------------------------------------------

/** 고리를 d만큼 바깥으로. 귀에서는 두 변을 늘여 만나게 한다 */
function grown(ring: readonly Vec2[], d: number): Vec2[] {
  const r = outward(ring).filter((p, i, l) => far(p, l[(i + 1) % l.length]!) > 1e-6);
  return r.map((p, i) => {
    const [u, v] = [unit(sub(p, r[(i + r.length - 1) % r.length]!)), unit(sub(r[(i + 1) % r.length]!, p))];
    const [m, n] = [{ x: u.y, y: -u.x }, { x: v.y, y: -v.x }];
    const k = 1 + dot(m, n);
    // 되꺾인 뾰족한 귀는 두 변의 가운데로만
    return k < 0.2 ? { x: p.x + m.x * d, y: p.y + m.y * d } : { x: p.x + ((m.x + n.x) / k) * d, y: p.y + ((m.y + n.y) / k) * d };
  });
}
const wound = (p: Vec2, ring: readonly Vec2[]): number => ring.reduce((n, a, i) => ((b) => (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x ? n + (b.y > a.y ? 1 : -1) : n))(ring[(i + 1) % ring.length]!), 0);
/** 기초들의 겉을 d만큼 내민 것을 합친 넓이(mm²)와 그 테두리들(구멍은 빼고). 겹친 데는 한 번 */
export function footprint({ pads, strips, mats }: Bases, d: number): { area: number; rings: Vec2[][] } {
  const shapes = pads.map((p) => outward(p.c.ring));
  const strip = (one: Bases['strips'][number]): Vec2[] => {
    const { b } = one;
    const p = (s: number, q: number): Vec2 => ({ x: b.o.x + b.u.x * s - b.u.y * q, y: b.o.y + b.u.y * s + b.u.x * q });
    const edge = (k: 0 | 1, q: number): number => ((l) => (!l.length ? b.ends[k].s : (q < 0 ? l[0]! : l.at(-1)!).s))(b.ends[k].edge);
    const w = b.b / 2;
    const quad = [p(edge(0, -w), -w), p(edge(1, -w), -w), p(edge(1, w), w), p(edge(0, w), w)];
    // 받치는 것에 닿은 끝은 내밀지 않는다: 그 너머는 받치는 것의 몫이다
    const out = (k: 0 | 1): number => (b.ends[k].stop.k === 'tip' || (b.ends[k].stop.k === 'column' && ((l) => l.length > 0 && l.reduce((n, m) => Math.max(n, m.t1), -b.b) - l.reduce((n, m) => Math.min(n, m.t0), b.b) < b.b - 5)(endsAt(shapes, one, k))) ? d : 0);
    const go = (v: Vec2, s: number, q: number): Vec2 => ({ x: v.x + b.u.x * s - b.u.y * q, y: v.y + b.u.y * s + b.u.x * q });
    return [go(quad[0]!, -out(0), -d), go(quad[1]!, out(1), -d), go(quad[2]!, out(1), d), go(quad[3]!, -out(0), d)];
  };
  const list = [...pads.map((p) => grown(p.c.ring, d)), ...strips.map(strip), ...mats.map((m) => grown(m.cell.loops[0]!.map((r) => r.a), d))];
  const first = list[0]?.[0];
  if (!first) return { area: 0, rings: [] };
  const own = list.map((r) => r.map((p) => sub(p, first)));
  const curves = own.flatMap((r) => r.flatMap((a, i) => ((b) => (far(a, b) > 1e-6 ? [pieceToCurve({ k: 'line', a, b })!] : []))(r[(i + 1) % r.length]!)));
  const g = buildGraph(curves, { mergeTol: 0.5, sampleTol: 2, gapTol: 0 });
  const { faces, face } = facesOf(g);
  const full = faces.map((f, i) => i > 0 && own.some((r) => wound(f.at, r) > 0));
  // 덮인 면과 덮이지 않은 면 사이의 변을 이어 테두리로
  const next = new Map<number, number[]>();
  g.pieces.forEach((p, i) => {
    if (p.alive) for (const h of [2 * i, 2 * i + 1]) if (full[face[h]!] && !full[face[h ^ 1]!]) ((l) => (l ? void l.push(h) : void next.set(g.start(h), [h])))(next.get(g.start(h)));
  });
  const rings: Vec2[][] = [];
  for (const start of [...next.keys()])
    for (let h = next.get(start)?.pop(); h !== undefined; h = next.get(start)?.pop()) {
      const ring: Vec2[] = [];
      for (let at: number | undefined = h; at !== undefined; at = next.get(g.end(at))?.pop()) ring.push({ x: g.vx[g.start(at)]!, y: g.vy[g.start(at)]! });
      const tidy = ring.filter((p, i, l) => ((a, b) => Math.abs(cross(unit(sub(p, a)), unit(sub(b, p)))) > 1e-6)(l[(i + l.length - 1) % l.length]!, l[(i + 1) % l.length]!));
      if (tidy.length > 2 && tidy.reduce((n, a, i) => n + cross(a, tidy[(i + 1) % tidy.length]!), 0) > 0) rings.push(tidy.map((p) => ({ x: p.x + first.x, y: p.y + first.y })));
    }
  return { area: faces.reduce((n, f, i) => n + (full[i] ? f.area : 0), 0), rings };
}

// --- 무게 -----------------------------------------------------------------------------------

export interface Steel {
  bar: string;
  d: number;
  pieces: number;
  run: number;
  kg: number;
}
/** 지름마다의 길이와 무게. 이음 길이를 몰라 정척으로 나눌 수 없으면 null */
export function weigh(runs: readonly Run[], o: BaseOpts): Steel[] | null {
  const by = new Map<string, Steel>();
  for (const r of runs) {
    const cut = piecesOf(r.long, o.stock, o.lap * r.d);
    if (!cut) return null;
    const all = (r.n * cut.reduce((n, p) => n + p, 0)) / 1000;
    const s = by.get(r.grade + r.d) ?? { bar: r.grade + r.d, d: r.d, pieces: 0, run: 0, kg: 0 };
    by.set(s.bar, s);
    [s.pieces, s.run, s.kg] = [s.pieces + r.n, s.run + all, s.kg + all * unitOf(r.grade, r.d)];
  }
  return [...by.values()].map((s) => ({ ...s, kg: kgOf(s.kg) })).sort((a, b) => a.d - b.d);
}
