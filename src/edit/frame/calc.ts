/**
 * 보와 기둥의 콘크리트 · 거푸집 · 철근(FRAMEQTY — 815차). 길이는 모두 mm. 규칙은 정한 것이다
 *  - 만나는 데는 한 번만 센다. 기둥이 먼저(층고를 모두), 보는 받치는 것의 겉에서 겉까지다. 슬래브와 겹치는 두께는 고른 쪽의 것이다: 보와 기둥이 갖거나(춤을 모두), 슬래브가 갖거나(슬래브 밑만)
 *  - 거푸집 = 보의 밑과 두 옆에서 슬래브가 붙는 두께와 다른 보가 닿는 자리를 뺀 것, 기둥의 둘레에서 보와 슬래브가 닿는 자리를 뺀 것. 받친 보보다 깊은 보는 그 아래로 나온 마구리를 더한다. 허공에 뜬 끝(내민보)의 마구리도
 *  - 슬래브의 두께는 넣은 하나이거나, 슬래브 평면에서 읽은 칸마다의 것이다(818차 — slab/tops.ts)
 *  - 주근은 끝과 가운데에 함께 있는 가닥만큼 안목 길이를 지나 양쪽에 정착하고, 끝에 더 있는 것은 단부의 길이 + 정착 + 여장, 가운데에 더 있는 것은 중앙의 길이 + 여장 둘이다. 표피근은 안목 길이 그대로
 *  - 늑근은 단부와 중앙의 간격마다 칸을 올려 센다. 경계의 것은 단부의 것이다. 닫힌 늑근의 길이는 바깥에서 바깥까지의 둘레에 갈고리 둘. 다리가 셋 이상이면 더 있는 다리마다 외가닥 하나
 *  - 기둥의 주근은 층마다 층고에 이음 하나를 더하고, 띠철근은 층고를 모두 두른다
 *  - 정착 · 이음 · 여장 · 갈고리는 넣은 배수에 지름을 곱한 것이다. 기준에 맞는지는 보지 않는다
 */
import { countOf, piecesOf, unitOf } from '../rebar/calc';
import { kgOf } from '../rebar/sheet';
import type { Top, Tops } from '../slab/tops';
import type { Beam, Column, PlanRead } from './plan';
import type { Entry } from './schedule';
import type { Bars, Part, Size, Tie } from './words';

export interface Opts {
  /** 층고 · 슬래브 두께(mm) */
  tall: number;
  slab: number;
  /** 슬래브와 겹치는 두께를 갖는 쪽 */
  first: 'beam' | 'slab';
  /** 같은 층의 수 */
  times: number;
  /** 피복(mm) */
  coverB: number;
  coverC: number;
  /** 지름의 배수 */
  anchor: number;
  lap: number;
  extra: number;
  hook: number;
  /** 단부의 길이: 안목 길이의 몇 %, 기둥은 mm */
  zone: number;
  zoneC: number;
  /** 첫 늑근이 받치는 데에서 떨어진 거리 */
  inset: number;
  /** 정척(mm). 0이면 나누지 않는다 */
  stock: number;
  /** 슬래브가 닿는 옆: 도면에서 짐작 · 모두 · 없음 */
  sides: SideHow;
}
export type SideHow = 'auto' | 'both' | 'one' | 'none';
export const FIRST_OPTS: Opts = { tall: 3000, slab: 150, first: 'beam', times: 1, coverB: 40, coverC: 40, anchor: 40, lap: 50, extra: 15, hook: 10, zone: 25, zoneC: 600, inset: 50, stock: 12000, sides: 'auto' };

export type BarRole = 'top' | 'bottom' | 'main' | 'web' | 'tie';
export interface BarRun {
  role: BarRole;
  grade: string;
  d: number;
  /** 한 가닥(이음을 뺀 것)과 가닥 수 */
  long: number;
  n: number;
}
const threeOf = <T>(by: Partial<Record<Part, T>>): { a: T; b: T; mid: T } | null => {
  const [a, b, mid] = [by.ext ?? by.end ?? by.all, by.int ?? by.end ?? by.all, by.mid ?? by.all];
  return a !== undefined && b !== undefined && mid !== undefined ? { a, b, mid } : null;
};
const nOf = (l: readonly Bars[], g: string, d: number): number => l.reduce((n, x) => n + (x.d === d && x.grade === g ? x.n : 0), 0);

/** 위나 아래의 주근 */
function mains(role: BarRole, by: Partial<Record<Part, Bars[]>>, clear: number, o: Opts): BarRun[] | null {
  const at = threeOf(by);
  if (!at) return null;
  const out: BarRun[] = [];
  const kinds = [...new Map([...at.a, ...at.b, ...at.mid].map((x) => [x.grade + x.d, x])).values()];
  const end = (clear * o.zone) / 100;
  for (const { grade, d } of kinds) {
    const [a, b, m] = [at.a, at.b, at.mid].map((l) => nOf(l, grade, d)) as [number, number, number];
    const through = Math.min(a, b, m);
    const put = (n: number, long: number): void => void (n > 0 && out.push({ role, grade, d, long, n }));
    put(through, clear + 2 * o.anchor * d);
    put(a + b - 2 * through, end + (o.anchor + o.extra) * d);
    put(m - through, clear - 2 * end + 2 * o.extra * d);
  }
  return out;
}
/** 늑근과 띠철근: 두 끝과 가운데의 수. zone = 단부의 길이 */
function ties(by: Partial<Record<Part, Tie>>, long: number, zone: number, inset: number): { tie: Tie; n: number }[] | null {
  if (by.all && Object.keys(by).length === 1) return ((n) => (n === null ? null : [{ tie: by.all!, n }]))(countOf(long, by.all.gap, 'both', true, inset));
  const at = threeOf(by);
  if (!at) return null;
  const rest = long - 2 * zone;
  const bays = (l: number, gap: number): number => Math.max(0, Math.ceil((l - 0.5) / gap));
  if (!(zone > inset) || !(rest > 0)) return null;
  return [
    { tie: at.a, n: bays(zone - inset, at.a.gap) + 1 },
    { tie: at.b, n: bays(zone - inset, at.b.gap) + 1 },
    { tie: at.mid, n: Math.max(0, bays(rest, at.mid.gap) - 1) },
  ];
}

export function beamBars(e: Entry, clear: number, o: Opts): BarRun[] | null {
  if (!e.size || 'dia' in e.size || e.unread.length || e.twice) return null;
  const { b, d } = e.size;
  const [top, bottom] = [mains('top', e.top, clear, o), mains('bottom', e.bottom, clear, o)];
  const hoops = ties(e.tie, clear, (clear * o.zone) / 100, o.inset);
  const [w, h] = [b - 2 * o.coverB, d - 2 * o.coverB];
  if (!top || !bottom || !hoops || !(w > 0) || !(h > 0)) return null;
  const web = e.web.all ?? e.web.mid ?? [];
  return [
    ...top,
    ...bottom,
    ...web.map((x): BarRun => ({ role: 'web', grade: x.grade, d: x.d, long: clear, n: x.n })),
    ...hoops.flatMap(({ tie, n }): BarRun[] => [
      { role: 'tie', grade: tie.grade, d: tie.d, long: 2 * (w + h) + 2 * o.hook * tie.d, n },
      ...(tie.legs > 2 ? [{ role: 'tie' as const, grade: tie.grade, d: tie.d, long: h + 2 * o.hook * tie.d, n: n * (tie.legs - 2) }] : []),
    ]),
  ].filter((x) => x.n > 0);
}
export function columnBars(e: Entry, o: Opts): BarRun[] | null {
  if (!e.size || e.unread.length || e.twice) return null;
  const main = threeOf(e.main);
  const hoops = ties(e.tie, o.tall, o.zoneC, o.inset);
  // 끝과 가운데의 주근이 다르면 어디서 바뀌는지 모른다
  if (!main || !hoops || ![main.b, main.mid].every((l) => l.length === main.a.length && l.every((x) => nOf(main.a, x.grade, x.d) === x.n)) || hoops.some((x) => x.tie.legs > 2)) return null;
  const c = 2 * o.coverC;
  const loop = 'dia' in e.size ? Math.PI * (e.size.dia - c) : 2 * (e.size.b + e.size.d - 2 * c);
  if (!(('dia' in e.size ? e.size.dia : Math.min(e.size.b, e.size.d)) > c)) return null;
  return [...main.a.map((x): BarRun => ({ role: 'main', grade: x.grade, d: x.d, long: o.tall + o.lap * x.d, n: x.n })), ...hoops.map(({ tie, n }): BarRun => ({ role: 'tie', grade: tie.grade, d: tie.d, long: loop + 2 * o.hook * tie.d, n }))].filter((x) => x.n > 0);
}

/** 콘크리트(m³)와 거푸집(m²), 위에 슬래브가 덮인 넓이(m²) */
export interface Form {
  concrete: number;
  form: number;
  lid: number;
}
/** 보 하나. how = 이 보의 슬래브가 닿는 옆, tops = 두 옆에 닿은 칸마다의 두께(how는 거기 이미 들었다) */
export function beamForm(beam: Beam, all: readonly Beam[], o: Opts, how: SideHow = o.sides, tops?: readonly [readonly Top[], readonly Top[]]): Form {
  if (tops) return beamUnder(beam, all, o, tops);
  const t = Math.min(o.slab, beam.d);
  const low = beam.d - t;
  const free = o.first === 'slab' ? low : beam.d;
  let form = beam.area;
  const more = beam.sides[1].slab > beam.sides[0].slab ? 1 : 0;
  beam.sides.forEach((s, k) => {
    const met = s.met.reduce((n, m) => n + m.long, 0);
    const rest = Math.max(0, s.long - met);
    const slab = how === 'auto' ? Math.min(rest, s.slab) : how === 'both' || (how === 'one' && k === more) ? rest : 0;
    form += slab * low + (rest - slab) * free + s.met.reduce((n, m) => n + m.long * Math.max(0, beam.d - all[m.i]!.d), 0);
  });
  // 받친 보보다 깊은 보의 마구리, 내민보의 끝
  for (const e of beam.ends) {
    const wide = e.edge.length > 1 ? Math.hypot(e.edge.at(-1)!.t - e.edge[0]!.t, e.edge.at(-1)!.s - e.edge[0]!.s) : beam.b;
    if (e.stop.k === 'beam') form += wide * Math.max(0, beam.d - all[e.stop.i]!.d);
    else if (e.stop.k === 'tip') form += wide * free;
  }
  return { concrete: (beam.area * (o.first === 'slab' ? low : beam.d)) / 1e9, form: form / 1e6, lid: beam.area / 1e6 };
}
/** 칸마다의 두께로: 보의 위는 두 옆의 두께가 반씩 갖고, 한 옆에만 있으면 그 두께다 */
function beamUnder(beam: Beam, all: readonly Beam[], o: Opts, tops: readonly [readonly Top[], readonly Top[]]): Form {
  const thick = (t: number): number => Math.min(t, beam.d);
  /** 그 자리의 옆의 두께. 다른 보가 닿은 데는 모른다 */
  const side = (k: 0 | 1, s: number): number | null => tops[k].find((x) => s > x.from && s < x.to)?.t ?? null;
  const cuts = [...new Set([...tops.flat().flatMap((x) => [x.from, x.to]), ...beam.sides.flatMap((x) => x.met.flatMap((m) => [m.from, m.to]))])].sort((x, y) => x - y);
  /** 그 옆 쪽의 위에 놓인 두께: 제 옆, 없으면 저쪽 옆. 두 옆에 다른 보가 닿은 데는 가까운 토막의 것 */
  const over = (k: 0 | 1, s: number): number => {
    const [own, far] = [side(k, s), side(k ? 0 : 1, s)];
    if (own || far) return thick(own || far || 0);
    if (own !== null || far !== null) return 0;
    const near = tops.flat().reduce<Top | null>((m, x) => ((d) => (!m || d(x) < d(m) ? x : m))((x: Top) => Math.max(x.from - s, s - x.to)), null);
    return thick(near?.t ?? 0);
  };
  const slab = o.first === 'slab';
  let [form, sum, held, long] = [beam.area, 0, 0, 0];
  for (let i = 1; i < cuts.length; i++) {
    const [l, s] = [cuts[i]! - cuts[i - 1]!, (cuts[i]! + cuts[i - 1]!) / 2];
    if (l < 1e-6) continue;
    for (const k of [0, 1] as const) {
      const [own, lid] = [side(k, s), over(k, s)];
      if (own !== null) form += l * (beam.d - (slab ? lid : thick(own)));
      sum += l * lid;
      held += lid > 0 ? l : 0;
      long += l;
    }
  }
  beam.sides.forEach((x) => (form += x.met.reduce((n, m) => n + m.long * Math.max(0, beam.d - all[m.i]!.d), 0)));
  const mean = long ? sum / long : 0;
  beam.ends.forEach((e, i) => {
    const wide = e.edge.length > 1 ? Math.hypot(e.edge.at(-1)!.t - e.edge[0]!.t, e.edge.at(-1)!.s - e.edge[0]!.s) : beam.b;
    if (e.stop.k === 'beam') form += wide * Math.max(0, beam.d - all[e.stop.i]!.d);
    else if (e.stop.k === 'tip') ((s) => (form += wide * (beam.d - (slab && cuts.length > 1 ? (over(0, s) + over(1, s)) / 2 : 0))))(i ? cuts.at(-1)! - 1e-3 : (cuts[0] ?? 0) + 1e-3);
  });
  return { concrete: (beam.area * (beam.d - (slab ? mean : 0))) / 1e9, form: form / 1e6, lid: long ? (beam.area * held) / long / 1e6 : 0 };
}
export function columnForm(c: Column, all: readonly Beam[], o: Opts, tops?: readonly Top[]): Form {
  // 칸마다의 두께에서는 닿은 것 가운데 가장 두꺼운 것이 기둥의 위를 지난다
  const most = tops ? tops.reduce((n, x) => Math.max(n, x.t), 0) : o.slab;
  const cut = o.first === 'slab' ? most : 0;
  const tall = Math.max(0, o.tall - cut);
  const met = c.met.reduce((n, m) => n + m.long * Math.max(0, all[m.i]!.d - cut), 0);
  return { concrete: (c.area * tall) / 1e9, form: Math.max(0, c.girth * tall - met - (o.first === 'slab' ? 0 : tops ? tops.reduce((n, x) => n + (x.to - x.from) * Math.min(x.t, o.tall), 0) : c.slab * o.slab)) / 1e6, lid: most ? c.area / 1e6 : 0 };
}

export interface FrameRow {
  key: string;
  name: string;
  kind: 'beam' | 'column';
  size: Size;
  n: number;
  /** 안목 길이(기둥은 층고)의 합과 심에서 심까지의 합(m) */
  run: number;
  axis: number;
  concrete: number;
  form: number;
  /** kg. 모르면 null */
  kg: number | null;
  /** 지름마다 */
  steel: { bar: string; d: number; pieces: number; run: number; kg: number }[];
  bars: BarRun[] | null;
  entry: Entry;
  beams: number[];
  columns: number[];
  /** 보나 기둥 하나마다의 몫: 콘크리트와 거푸집, 안목 길이(구역마다 나눌 때 — 833차) */
  own: { concrete: number; form: number; run: number }[];
}
const round = (v: number, k: number): number => Math.round(v * k + 1e-6) / k;

/** 부호마다의 줄. entryOf = 그 부호의 일람표 */
export function rowsOf(plan: PlanRead, entryOf: (name: string) => Entry | null, o: Opts, how: (sign: number) => SideHow | undefined, tops: Tops | null = null): FrameRow[] {
  const rows = new Map<string, FrameRow>();
  const row = (name: string, kind: FrameRow['kind']): FrameRow | null => {
    const entry = entryOf(name);
    if (!entry?.size) return null;
    let r = rows.get(name);
    if (!r) rows.set(name, (r = { key: name, name, kind, size: entry.size, n: 0, run: 0, axis: 0, concrete: 0, form: 0, kg: 0, steel: [], bars: [], entry, beams: [], columns: [], own: [] }));
    return r;
  };
  const add = (r: FrameRow, bars: BarRun[] | null): void => {
    if (!bars) r.bars = null;
    for (const b of (r.bars && bars) ?? []) {
      const had = r.bars!.find((x) => x.role === b.role && x.grade === b.grade && x.d === b.d && Math.abs(x.long - b.long) < 0.5);
      if (had) had.n += b.n * o.times;
      else r.bars!.push({ ...b, n: b.n * o.times });
    }
  };
  plan.beams.forEach((b, i) => {
    const r = row(b.name, 'beam');
    if (!r) return;
    const v = beamForm(b, plan.beams, o, how(b.sign), tops?.beams[i]);
    r.beams.push(i);
    r.own.push({ concrete: v.concrete, form: v.form, run: b.clear });
    r.n += o.times;
    r.run += (b.clear * o.times) / 1000;
    r.axis += (b.axis * o.times) / 1000;
    r.concrete += v.concrete * o.times;
    r.form += v.form * o.times;
    add(r, beamBars(r.entry, b.clear, o));
  });
  plan.columns.forEach((c, i) => {
    const r = row(c.name, 'column');
    if (!r) return;
    const v = columnForm(c, plan.beams, o, tops?.columns[i]);
    r.columns.push(i);
    r.own.push({ concrete: v.concrete, form: v.form, run: o.tall });
    r.n += o.times;
    r.run += (o.tall * o.times) / 1000;
    r.axis += (o.tall * o.times) / 1000;
    r.concrete += v.concrete * o.times;
    r.form += v.form * o.times;
    add(r, columnBars(r.entry, o));
  });
  for (const r of rows.values()) {
    [r.concrete, r.form, r.run, r.axis] = [round(r.concrete, 1000), round(r.form, 100), round(r.run, 1000), round(r.axis, 1000)];
    const by = new Map<string, FrameRow['steel'][number]>();
    for (const b of r.bars ?? []) {
      const pieces = piecesOf(b.long, o.stock, o.lap * b.d);
      if (!pieces) {
        r.bars = null;
        break;
      }
      const s = by.get(b.grade + b.d) ?? { bar: b.grade + b.d, d: b.d, pieces: 0, run: 0, kg: 0 };
      by.set(s.bar, s);
      s.pieces += b.n;
      s.run += (b.n * pieces.reduce((n, p) => n + p, 0)) / 1000;
      s.kg += ((b.n * pieces.reduce((n, p) => n + p, 0)) / 1000) * unitOf(b.grade, b.d);
    }
    r.steel = r.bars ? [...by.values()].map((s) => ({ ...s, kg: kgOf(s.kg) })).sort((a, b) => a.d - b.d) : [];
    r.kg = r.bars ? round(r.steel.reduce((n, s) => n + s.kg, 0), 100) : null;
  }
  return [...rows.values()].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'beam' ? -1 : 1));
}
