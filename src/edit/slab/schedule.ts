/**
 * 기초 · 슬래브 일람표 읽기(SLABQTY — 817차): 표 객체와 선으로 그린 표에서 부호마다의 크기 · 두께 · 배근. 표의 칸을 모으는 것은 frame/schedule.ts의 tablesOf와 함께 쓴다. AutoCAD에 같은 기능이 없어 모두 정한 것이다
 *  - 머리글이 위에 있는 표와 왼쪽에 있는 표가 같은 셈이다(왼쪽 것은 뒤집어 읽는다). 머리글은 몇 겹이어도 되고, 한 부호의 줄이 「단변 | 장변」으로 나뉜 것도 읽는다
 *  - 칸의 뜻 = 그 칸의 위에 있는 머리글들과, 같은 부호의 줄에서 왼쪽에 있는 이름(단변 · 상부근 · 단부)을 모은 것
 *  - 합친 칸은 걸친 것 모두의 것이다. 방향을 적지 않은 배근은 두 방향, 위와 아래를 적지 않은 것은 모르는 것이다
 *  - 한 부호의 같은 칸이 둘이고 값이 다르면 고르지 않는다
 * 일의 양: 표의 칸의 수 × 그 표의 머리글과 부호의 수
 */
import { type Rect, Plane, type Word } from '../batch/titleplane';
import type { Box } from '../compare/sets';
import { type RawCell, over, tablesOf } from '../frame/schedule';
import { type Bar, type Cage, type Family, type Say, axesOf, barText, barsIn, cageIn, cageText, markNames, numbersIn, pileIn, roundIn, saysOf } from './words';

export type Dir = 'short' | 'long' | 'x' | 'y';
export type Layer = 'top' | 'bottom';
export interface BarSpec {
  /** 비었으면 두 방향 */
  dirs: Dir[];
  /** 비었으면 위인지 아래인지 적지 않았다 */
  layers: Layer[];
  part: 'end' | 'mid' | 'all';
  bars: Bar[];
}
export interface BaseEntry {
  name: string;
  family: Family;
  /** mm. 적지 않았거나 읽지 못했으면 null */
  t: number | null;
  b: number | null;
  l: number | null;
  /** 둥근 기초와 말뚝의 지름(819차). 네모난 것이면 null */
  dia: number | null;
  /** 말뚝의 길이와, 현장에서 타설하는 것인지. 적지 않았으면 null */
  long: number | null;
  cast: boolean | null;
  /** 말뚝의 배근(821차). 적지 않았으면 null, 읽지 못했으면 그 글 */
  cage: Cage | string | null;
  /** 두 수를 적었는데 폭 × 길이인지 폭 × 두께인지 모른다 */
  vague: boolean;
  specs: BarSpec[];
  /** 배근이나 크기인데 읽지 못한 글 */
  unread: string[];
  twice: boolean;
  box: Box;
  on: Set<string>;
}
export interface BaseTables {
  list: BaseEntry[];
  areas: Box[];
}
const DIRS: readonly Dir[] = ['short', 'long', 'x', 'y'];

export function readBases(words: readonly Word[], segs: Float64Array, inch: boolean): BaseTables {
  const out: BaseTables = { list: [], areas: [] };
  const isHead = (t: string): boolean => ((s) => s.has('mark') || s.has('t') || s.has('size') || s.has('bar'))(saysOf(t));
  const turns: number[] = [];
  for (const w of words) if (isHead(w.text) && !turns.some((t) => Math.abs(Math.sin(t - w.dir)) < 0.02 && Math.cos(t - w.dir) > 0)) turns.push(w.dir);
  const done = new Set<string>();
  for (const turn of turns) {
    const plane = new Plane(words, segs, turn);
    for (const raw of tablesOf(plane, isHead)) {
      const id = [...new Set(raw.flatMap((c) => c.seats.map((s) => s.w.at)))].sort().join();
      if (done.has(id)) continue;
      done.add(id);
      const got = readTable(raw, plane, inch);
      if (!got.length) continue;
      out.list.push(...got);
      out.areas.push(plane.world(raw.reduce<Rect>((b, c) => [Math.min(b[0], c.r[0]), Math.min(b[1], c.r[1]), Math.max(b[2], c.r[2]), Math.max(b[3], c.r[3])], [Infinity, Infinity, -Infinity, -Infinity])));
    }
  }
  return out;
}

interface Cell {
  raw: RawCell;
  r: Rect;
  text: string;
  says: Set<Say>;
  names: { name: string; family: Family }[] | null;
}
function readTable(raw: readonly RawCell[], plane: Plane, inch: boolean): BaseEntry[] {
  let cells = raw.map((c): Cell => ({ raw: c, r: c.r, text: c.text, names: markNames(c.text), says: saysOf(c.text) }));
  const first = cells.filter((c) => c.names);
  const heads = cells.filter((c) => c.says.has('mark'));
  if (!first.length || !cells.some((c) => ['t', 'size', 'dia', 'b', 'bar', 'short', 'x', 'top', 'bottom'].some((k) => c.says.has(k as Say)))) return [];
  // 부호의 머리글이 부호의 왼쪽에 있거나, 머리글이 없고 부호가 옆으로 늘어섰으면 뒤집는다
  const beside = heads.some((h) => first.some((m) => m.r[0] >= h.r[2] - 1e-6 && over(h.r[1], h.r[3], m.r[1], m.r[3])));
  const below = heads.some((h) => first.some((m) => m.r[3] <= h.r[1] + 1e-6 && over(h.r[0], h.r[2], m.r[0], m.r[2])));
  if (beside && !below ? true : !heads.length && first.length > 1 && over(first[0]!.r[1], first[0]!.r[3], first[1]!.r[1], first[1]!.r[3])) cells = cells.map((c) => ({ ...c, r: [-c.r[3], -c.r[2], -c.r[1], -c.r[0]] }));
  const marks = cells.filter((c) => c.names);
  const slack = 0.5 * raw[0]!.h;
  const top = marks.reduce((m, c) => Math.max(m, c.r[3]), -Infinity);
  const foot = cells.reduce((m, c) => Math.min(m, c.r[1]), Infinity);
  /** 머리글의 줄: 첫 부호보다 위 */
  const caps = cells.filter((c) => c.says.size && c.r[1] >= top - slack);
  const out = new Map<string, BaseEntry>();
  const rows: { to: BaseEntry[]; dims: Dims }[] = [];
  for (const m of marks) {
    const to = m.names!.map(({ name, family }) => {
      const had = out.get(name);
      if (had) return { ...blank(name, family, plane.world(m.raw.r)), on: had.on };
      const e = blank(name, family, plane.world(m.raw.r));
      out.set(name, e);
      return e;
    });
    for (const e of to) for (const s of m.raw.seats) e.on.add(s.w.top);
    // 부호의 칸 밑이 비어 있으면(합치지 않고 비워 둔 것) 그 줄까지 이 부호의 것이다
    const under = cells.filter((c) => c !== m && c.r[3] <= m.r[1] + slack && over(c.r[0], c.r[2], m.r[0], m.r[2])).reduce((n, c) => Math.max(n, c.r[3]), foot);
    const band: [number, number] = [m.r[1] - under > slack ? under : m.r[1], m.r[3]];
    const inRow = cells.filter((c) => c !== m && c.r[0] >= m.r[2] - slack && over(c.r[1], c.r[3], ...band) && !marks.some((o) => o !== m && over(o.r[1], o.r[3], c.r[1], c.r[3]) && o.r[0] >= m.r[2] - slack && o.r[2] <= c.r[0] + slack));
    const dims: Dims = { t: [], b: [], l: [], dia: [], pair: [] };
    for (const c of inRow) {
      if (c.names || (c.says.size && !/\d{2}/.test(c.text))) continue;
      const up = caps.filter((h) => over(h.r[0], h.r[2], c.r[0], c.r[2]));
      const left = inRow.filter((h) => h !== c && h.says.size && h.r[2] <= c.r[0] + slack && over(h.r[1], h.r[3], c.r[1], c.r[3]));
      const says = new Set([...up, ...left].flatMap((h) => [...h.says]));
      if (to[0]!.family === 'pile') {
        // 머리글은 뜻을 아는 것(caps)만이 아니라 위와 왼쪽의 글을 모두 본다: 「주근」 · 「나선철근」 · 「두부보강」
        const cage = says.has('skip') ? null : cageIn(c.text, [...cells.filter((h) => h.r[1] >= top - slack && over(h.r[0], h.r[2], c.r[0], c.r[2])), ...inRow.filter((h) => h !== c && h.r[2] <= c.r[0] + slack && over(h.r[1], h.r[3], c.r[1], c.r[3]) && !/\d/.test(h.text))].map((h) => h.text));
        if (cage) caged(to, cage, c.text);
        else if (c.text.trim()) pile(to, pileIn(c.text, says, up.map((h) => h.text)), c.text);
        for (const e of to) for (const s of c.raw.seats) e.on.add(s.w.top);
        continue;
      }
      if (says.has('skip') || !c.text.trim()) continue;
      const round = says.has('size') || says.has('dia') || says.has('b') || says.has('t') ? roundIn(c.text) : null;
      if (round) {
        const v = round.v.map((x): Num => ({ v: x, mm: round.mm }));
        dims.dia.push(v[0]!);
        if (v[1]) dims.t.push(v[1]);
      } else if (says.has('dia') && !says.has('t')) ((got) => (got?.v.length === 1 ? void dims.dia.push({ v: got.v[0]!, mm: got.mm }) : /\d/.test(c.text) && to.forEach((e) => e.unread.push(c.text.replace(/\n/g, ' ')))))(numbersIn(c.text));
      else if (/D\s?\d|@|\u03c6|\u00d8/i.test(c.text)) for (const l of c.text.split('\n')) bars(to, says, l);
      else if (says.has('size') || says.has('t') || says.has('b') || says.has('l')) size(to, says, up, c.text, dims);
      else if (/^[-\s]+$/.test(c.text) && (says.has('top') || says.has('bottom')) && (says.has('end') || says.has('mid'))) bars(to, says, '');
      else continue;
      for (const e of to) for (const s of c.raw.seats) e.on.add(s.w.top);
    }
    rows.push({ to, dims });
  }
  // 단위: 표의 모든 수를 함께 본다
  const deep = caps.some((h) => h.says.has('t'));
  for (const { to, dims } of rows) for (const e of to) if (e.family !== 'pile') take(e, dims, rows.map((r) => r.dims), inch, deep);
  // 같은 부호가 두 줄이면 값이 같을 때만 하나다
  const seen = new Map<string, BaseEntry>();
  for (const { to } of rows)
    for (const e of to) {
      const had = seen.get(e.name);
      if (!had) seen.set(e.name, e);
      else if (!sameBase(had, e)) had.twice = true;
    }
  return [...seen.values()].filter((e) => (e.family === 'pile' ? e.dia !== null || e.twice : false) || (e.family !== 'pile' && e.dia !== null) || (e.family !== 'pile' && (e.t !== null || e.b !== null || e.specs.length || e.unread.length || e.vague || e.twice)));
}
const blank = (name: string, family: Family, box: Box): BaseEntry => ({ name, family, t: null, b: null, l: null, dia: null, long: null, cast: null, cage: null, vague: false, specs: [], unread: [], twice: false, box, on: new Set() });
const specText = (s: BarSpec): string => [s.dirs.join(), s.layers.join(), s.part, s.bars.map(barText).join('+')].join('|');
const near = (a: number | null, b: number | null): boolean => (a === null || b === null ? a === b : Math.abs(a - b) < 0.5);
/** 같은 부호를 두 표에 적었을 때 값이 같은지 */
export const sameBase = (a: BaseEntry, b: BaseEntry): boolean => near(a.t, b.t) && near(a.b, b.b) && near(a.l, b.l) && near(a.dia, b.dia) && near(a.long, b.long) && a.cast === b.cast && cageKey(a) === cageKey(b) && a.specs.map(specText).sort().join() === b.specs.map(specText).sort().join() && !a.twice && !b.twice;

const cageKey = (e: BaseEntry): string => (typeof e.cage === 'string' ? `? ${e.cage}` : e.cage ? cageText(e.cage) : '');
/** 말뚝의 배근을 적는다. 주근과 띠철근은 다른 칸에 적혀도 한 철근망이다. 같은 것을 두 번 다르게 적었으면 읽지 않는다 */
function caged(to: readonly BaseEntry[], got: Cage | 'unread', text: string): void {
  for (const e of to) {
    const had = e.cage;
    if (typeof had === 'string') continue;
    const twice = got !== 'unread' && had && ((had.main && got.main) || (had.tie && got.tie)) && cageText({ ...had, ...got }) !== cageText({ ...got, ...had });
    e.cage = got === 'unread' || twice ? text.replace(/\n/g, ' ') : { ...had, ...got };
  }
}

type Num = { v: number; mm: boolean };
interface Dims {
  t: Num[];
  b: Num[];
  l: Num[];
  dia: Num[];
  /** 축을 적지 않은 두 수 */
  pair: [Num, Num][];
}
function size(to: readonly BaseEntry[], says: ReadonlySet<Say>, up: readonly Cell[], text: string, dims: Dims): void {
  const got = numbersIn(text.replace(/\n/g, ' '));
  if (!got) {
    if (/\d/.test(text)) for (const e of to) e.unread.push(text.replace(/\n/g, ' '));
    return;
  }
  const v = got.v.map((x): Num => ({ v: x, mm: got.mm }));
  const axes = up.map((h) => axesOf(h.text)).find((a) => a?.length === v.length) ?? (v.length === 3 ? (['b', 'l', 't'] as const) : null);
  if (v.length === 1) {
    // 「크기」의 칸에 수가 하나면 슬래브는 두께, 기초는 폭이다(줄기초)
    dims[says.has('t') ? 't' : says.has('b') ? 'b' : says.has('l') ? 'l' : to.every((e) => e.family === 'slab') ? 't' : 'b'].push(v[0]!);
  } else if (axes) axes.forEach((a, i) => dims[a].push(v[i]!));
  else dims.pair.push([v[0]!, v[1]!]);
}
/** 말뚝의 칸 하나를 적는다. 같은 것을 두 칸에 다르게 적었으면 고르지 않는다 */
function pile(to: readonly BaseEntry[], got: ReturnType<typeof pileIn>, text: string): void {
  for (const e of to) {
    if (got === 'unread') {
      e.unread.push(text.replace(/\n/g, ' '));
      continue;
    }
    for (const [key, v] of [['dia', got.dia], ['t', got.wall], ['long', got.long]] as const) {
      if (v === undefined || (key === 'dia' && (v < 250 || v > 4000))) continue;
      if (e[key] !== null && Math.abs(e[key]! - v) > 0.5) e.twice = true;
      else e[key] = v;
    }
    if (got.cast !== undefined) e.cast ??= got.cast;
  }
}
/** 표에 적힌 수들을 mm로 */
function take(e: BaseEntry, d: Dims, all: readonly Dims[], inch: boolean, deep: boolean): void {
  const flats = all.flatMap((x) => [...x.b, ...x.l, ...x.dia, ...x.pair.flat()]).filter((n) => !n.mm).map((n) => n.v);
  const [wide, thick] = [flats.reduce((m, v) => Math.max(m, v), 0), all.flatMap((x) => x.t).filter((n) => !n.mm).map((n) => n.v)];
  /** 폭과 길이: 가장 큰 것이 12보다 작으면 m, 600보다 작으면 cm(인치 도면이면 인치) */
  const kFlat = !flats.length ? 1 : wide < 12 ? 1000 : wide < 600 ? (inch ? 25.4 : 10) : 1;
  const [lo, hi] = [thick.reduce((m, v) => Math.min(m, v), Infinity), thick.reduce((m, v) => Math.max(m, v), 0)];
  // 두께만 적은 표: 5보다 작으면 m, 슬래브는 40보다, 기초는 150보다 작으면 cm. 그 사이는 모른다
  const small = e.family === 'foot' ? 150 : 40;
  const kThick = !thick.length ? 1 : hi < 5 ? 1000 : flats.length && kFlat !== 1000 && hi < 600 && kFlat !== 1 ? kFlat : hi < small ? (inch ? 25.4 : 10) : lo >= (e.family === 'foot' ? 150 : 80) ? 1 : NaN;
  const one = (l: readonly Num[], k: number): number | null | undefined => {
    const v = l.map((n) => (n.mm ? n.v : n.v * k));
    return !v.length ? null : v.every((x) => Math.abs(x - v[0]!) < 0.5) ? v[0]! : undefined;
  };
  for (const [key, k] of [['b', kFlat], ['l', kFlat], ['dia', kFlat], ['t', kThick]] as const) {
    const v = one(d[key], k);
    if (v === undefined) e.twice = true;
    else if (v !== null && Number.isNaN(v)) e.unread.push(String(d[key][0]!.v));
    else e[key] = v;
  }
  // 지름과 폭을 함께 적었으면 어느 꼴인지 모른다
  if (e.dia !== null && (e.b !== null || e.l !== null)) e.vague = true;
  const [p] = d.pair;
  if (!p) return;
  if (d.pair.length > 1) return void (e.twice = true);
  const [x, y] = p.map((n) => (n.mm ? n.v : n.v * kFlat)) as [number, number];
  // 두께의 칸이 따로 있으면 폭 × 길이. 없으면 폭 × 길이인지 폭 × 두께인지 말하지 않는다
  if (deep || d.t.length) [e.b, e.l] = [x, y];
  else e.vague = true;
}

/** 배근 한 줄을 적는다. 빈 글은 「없음」이라고 적은 것 */
function bars(to: readonly BaseEntry[], heads: ReadonlySet<Say>, line: string): void {
  const text = line.trim();
  if (!text && line) return;
  const own = saysOf(text.replace(/\(?[2-9]?-?\s?[SUEH]{0,3}D\s?\d.*$/i, '').replace(/[:=]\s*$/, ''));
  const tail = saysOf(/[(\s]([^()\d@]+)\)?\s*$/.exec(text)?.[1] ?? '');
  const says = new Set([...heads, ...own, ...tail]);
  const got = text ? barsIn(text) : { bars: [], both: false, ways: false };
  if (!got || says.has('edge')) {
    for (const e of to) e.unread.push(text);
    return;
  }
  /** 칸의 글이 말하면 그것이 머리글보다 먼저다 */
  const pick = <K extends Say>(keys: readonly K[]): K[] => ((l) => (l.length ? l : keys.filter((k) => heads.has(k))))(keys.filter((k) => own.has(k) || tail.has(k)));
  const dirs = got.ways ? [] : pick(DIRS);
  const layers: Layer[] = got.both ? ['top', 'bottom'] : pick(['top', 'bottom'] as const);
  const [end, mid] = [says.has('end'), says.has('mid')];
  const spec: BarSpec = { dirs: dirs.length > 1 && (dirs.includes('short') === dirs.includes('long')) ? [] : dirs, layers, part: end === mid ? 'all' : end ? 'end' : 'mid', bars: got.bars };
  for (const e of to) {
    const same = e.specs.find((s) => s.part === spec.part && s.dirs.join() === spec.dirs.join() && s.layers.join() === spec.layers.join());
    if (!same) e.specs.push({ ...spec });
    // 한 자리에 두 줄로 나눠 적은 것은 어느 쪽인지 모른다
    else if (specText(same) !== specText(spec)) e.twice = true;
  }
}
