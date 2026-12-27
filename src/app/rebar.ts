/**
 * 철근 일람표(REBAR — 813차)의 값: 배근의 글과 철근의 선과 범위를 이어, 한 가닥의 길이와 개수와 무게를 셈한다. 셈은 edit/rebar, 도면에 그리기는 rebar-draw.ts, 판은 rebar-ui.ts
 * 순정 AutoCAD에는 이런 명령이 없다(Structural Detailing의 철근 표가 하는 일이다): 규칙은 모두 정한 것이다
 *  - 길이는 철근의 선에서, 범위는 범위의 선이나 치수에서, 지름과 간격은 배근의 글에서 늘 다시 읽는다: 도면을 고치면 표가 옛것임을 안다
 *  - 모르는 것은 모른다고 하고 셈하지 않는다. 배근이 구조에 맞는지, 이음 길이가 기준에 맞는지는 보지 않는다
 *  - 이미 있는 것과 겹치지 않는 데: 도면층 물량표와 배관 수량은 그려진 선의 길이만 더한다. 여기서는 그려지지 않은 가닥을 간격에서 센다
 */
import { leaderVertices } from '../core/flat3';
import { type DimensionEntity, type Entity, MODEL_SPACE, type MTextEntity, type TextEntity, type Vec2, tableKey } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import type { ExtractResult } from '../edit/extract';
import { boxCorners, hasTextBox, textBox } from '../edit/express/textbox';
import { flattenPiece, pieceLength, pieceSize } from '../edit/geom/curve';
import { dimGeomMeasurement } from '../edit/geom/dimmeasure';
import { entityPath } from '../edit/geom/path';
import { countOf, joinRanges, packOf, piecesOf, type Stock, unitOf } from '../edit/rebar/calc';
import { findBars, type Found, type Gauge, type Wire, type Word } from '../edit/rebar/find';
import { type BarMark, FIRST, FIRST_OPTS, type Opts, type Values, isRebarMark, isRebarOwn, readBarMark, readLinks, type Role } from '../edit/rebar/mark';
import { dimsText, sameShape, type Shape, shapeOf } from '../edit/rebar/shape';
import { kgOf, kgSum, num, type Row, type Sum } from '../edit/rebar/sheet';
import { nameOf, readBar, type Said } from '../edit/rebar/words';
import { Grid, boxGap, cross, dot, far, sub, unit } from '../edit/runs/plane';
import { decodePercent } from '../text/mtext';
import { codePointsOf } from '../core/arrays';
import type { App } from './app';
import type { DocState } from './docstate';
import { fileGet, filePut } from './filekeep';
import { plainText } from './inquiry';

const KEY = 'opencad.rebar.v1';
export type Fault = 'shape' | 'split' | 'range' | 'amount' | 'short' | 'lap' | 'said' | 'ways' | 'written' | 'lapped' | 'met' | 'edge' | 'twin' | 'name';
export interface Own {
  /** 이름표. 베낀 것은 뒤에 「~」와 차례가 붙는다 */
  id: string;
  copy: boolean;
  m: BarMark | null;
  e: TextEntity | null;
  v: Values;
  order: number;
  links: Record<Role, Entity[]>;
  /** 이은 글의 지금 글자들과, 거기서 새로 읽은 값인지 */
  text: string | null;
  heard: boolean;
  shape: Shape | null;
  /** 한 가닥의 길이(갈고리 · 정착을 든 것, mm) */
  long: number | null;
  /** 셈한 범위들(mm)과, 거기 놓이는 자리의 수 */
  ranges: number[];
  places: number | null;
  /** 한 부재의 가닥 수 */
  count: number | null;
  /** 정척으로 나눈 한 가닥의 토막들 */
  pieces: number[] | null;
  /** 글에 적힌 길이(「L=3500」)가 그린 것과 다르면 그것 */
  written: number | null;
  faults: Set<Fault>;
}
export interface Group {
  id: string;
  opts: Opts;
  bars: Own[];
}
/** 읽은 뒤의 보고 */
export interface Reading {
  made: Own[];
  /** 지름이나 간격이 둘 이상이라 읽지 않은 글 */
  mixed: { text: string; at: Vec2 }[];
  /** 이미 이은 글, 블록 안의 글은 읽지 않는다 */
  had: number;
}

export const plainOf = (e: Entity): string | null => {
  if (e.type === 'MTEXT') return plainText(e.text).replace(/\n/g, ' ').trim();
  if (e.type === 'TEXT') return codePointsOf(decodePercent(e.text).filter((c) => c >= 0)).trim();
  if (e.type === 'DIMENSION') return e.text ? plainText(e.text).replace(/\n/g, ' ').trim() : null;
  if (e.type === 'MULTILEADER') return e.context.text ? plainText(e.context.text.text).replace(/\n/g, ' ').trim() : null;
  return null;
};
/** 치수선의 두 끝(도면 좌표). 길이를 재는 치수만 */
export function gaugeOf(d: DimensionEntity): { a: Vec2; b: Vec2 } | null {
  const kind = d.dimType & 7;
  if (kind > 1 || d.subtype || (d.extrusion && !(d.extrusion.z > 0.999))) return null;
  const [p, q, o] = [d.defPoint2, d.defPoint3, d.defPoint];
  const u = kind ? unit(sub(q, p)) : { x: Math.cos(d.rotation), y: Math.sin(d.rotation) };
  const on = (c: Vec2): Vec2 => ((t) => ({ x: o.x + u.x * t, y: o.y + u.y * t }))(dot(sub(c, o), u));
  const [a, b] = [on(p), on(q)];
  return far(a, b) > 1e-9 ? { a, b } : null;
}
/** 객체가 놓인 자리 하나: 베낀 것과 함께 옮긴 것을 가린다 */
export function spotOf(e: Entity): Vec2 {
  if (e.type === 'TEXT' && e.halign) return ((p) => ({ x: p.x, y: p.y }))(e.alignPoint ?? e.insert);
  if ('insert' in e) return ((p) => ({ x: p.x, y: p.y }))((e as { insert: Vec2 }).insert);
  if (e.type === 'DIMENSION') return { x: e.defPoint.x, y: e.defPoint.y };
  if (e.type === 'MULTILEADER') return { x: e.context.contentBase.x, y: e.context.contentBase.y };
  const p = entityPath(e)?.pieces[0];
  return p ? ((q) => ({ x: q.x, y: q.y }))(flattenPiece(p, pieceSize(p))[0]!) : { x: 0, y: 0 };
}
const LINES = new Set(['LINE', 'LWPOLYLINE', 'POLYLINE', 'ARC', 'CIRCLE', 'ELLIPSE', 'SPLINE']);
const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export class Rebar {
  groups: Group[] = [];
  id: string | null = null;
  /** 도면 단위 하나의 mm. 모르면 null이고 mm로 본다 */
  mm: number | null = null;
  private unit = 0;
  private gen = -1;
  /** 번호 글이 없어져 임자가 없는 이음표의 수 */
  orphans: Entity[] = [];

  constructor(
    readonly app: App,
    readonly st: DocState,
    /** 도면에 단위가 없고 고른 적도 없으면 따를 것 */
    unit = 0,
  ) {
    const mm = obj(fileGet(KEY, st)).mm;
    this.unit = typeof mm === 'number' && mm > 0 && Number.isFinite(mm) ? mm : unit;
  }
  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  get k(): number {
    return this.mm ?? 1;
  }
  get unitSet(): number {
    return this.unit;
  }
  setUnit(mm: number): void {
    this.unit = mm;
    filePut(KEY, this.st, { mm });
    this.load();
  }
  get mine(): Group | null {
    return this.groups.find((g) => g.id === this.id) ?? null;
  }
  private get model(): Entity[] {
    return this.st.doc.blocks.get(MODEL_SPACE)?.entities ?? [];
  }

  // --- 도면에서 --------------------------------------------------------------------------

  load(): void {
    const { st } = this;
    this.gen = st.gen;
    this.mm = INSUNITS_NAMES[unitSettings(st.doc).insunits]?.mm ?? (this.unit || null);
    const heads = new Map<string, Own[]>();
    const links: { e: Entity; got: NonNullable<ReturnType<typeof readLinks>> }[] = [];
    for (const e of this.model) {
      if (!e.xdata || !isRebarMark(e)) continue;
      const m = e.type === 'TEXT' ? readBarMark(e) : null;
      if (m) {
        const l = heads.get(m.id) ?? [];
        l.push({ ...this.blank(l.length ? `${m.id}~${l.length}` : m.id, m.v, m.order), copy: l.length > 0, m, e: e as TextEntity });
        heads.set(m.id, l);
        continue;
      }
      const got = readLinks(e);
      if (got) links.push({ e, got });
    }
    this.orphans = [];
    for (const { e, got } of links) {
      const now = spotOf(e);
      const by = sub(now, got.at);
      let any = false;
      for (const { role, id } of got.links) {
        const l = heads.get(id);
        if (!l) continue;
        any = true;
        // 베낀 것이 있으면 함께 움직인 번호의 것이다
        const o = l.length < 2 ? l[0]! : l.reduce((m, x) => ((d: (y: Own) => number) => (d(x) < d(m) ? x : m))((y) => far(sub(spotOf(y.e!), y.m!.put), by)));
        o.links[role].push(e);
      }
      if (!any) this.orphans.push(e);
    }
    const groups = new Map<string, Group>();
    for (const o of [...heads.values()].flat().sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))) {
      const { set, opts } = o.m!;
      const g = groups.get(set) ?? { id: set, opts: { ...opts }, bars: [] };
      groups.set(set, g);
      g.bars.push(o);
      this.hear(o);
    }
    this.groups = [...groups.values()];
    if (this.id && !groups.has(this.id)) this.id = null;
    this.id ??= this.groups[0]?.id ?? null;
    for (const g of this.groups) this.finish(g);
  }
  blank(id: string, v: Values, order: number): Own {
    return { id, copy: false, m: null, e: null, v: { ...v, ranges: [...v.ranges] }, order, links: { bar: [], span: [], says: [] }, text: null, heard: false, shape: null, long: null, ranges: [], places: null, count: null, pieces: null, written: null, faults: new Set() };
  }
  /** 이은 글이 읽었던 때와 다르면 거기서 지름 · 간격 · 개수를 새로 읽는다 */
  private hear(o: Own): void {
    const text = o.links.says[0] ? plainOf(o.links.says[0]) : null;
    o.text = text;
    if (text === null || text === o.m!.said) return;
    const { said } = readBar(text, o.v.turn);
    if (said) (this.take(o.v, said), (o.heard = true));
  }
  take(v: Values, s: Said): void {
    Object.assign(v, { grade: s.grade, d: s.d, gap: s.gap, n: s.n, each: s.each, faces: s.faces, of: s.of, turn: s.turn });
  }
  /** 한 글에 적혀 번갈아 놓이는 철근들. 혼자면 저 하나 */
  mates = (g: Group, o: Own): Own[] => (o.v.of > 1 && o.links.says[0] ? g.bars.filter((x) => x.v.of > 1 && x.links.says[0] === o.links.says[0]) : [o]);
  /** 한 글의 간격은 하나다: 판에서 하나를 고치면 함께 간다 */
  pairUp(g: Group): void {
    for (const o of g.bars) {
      if (o.v.of < 2 || o.text === null || o.v.gap === null) continue;
      const said = readBar(o.text, o.v.turn).said;
      if (said && said.gap !== o.v.gap) for (const x of this.mates(g, o)) if (x.v.gap !== null) x.v.gap = o.v.gap;
    }
  }

  // --- 셈 --------------------------------------------------------------------------------

  /** 부재 하나를 다시 셈한다 */
  finish(g: Group): Group {
    const { opts } = g;
    const k = this.k * opts.scale;
    for (const o of g.bars) {
      const { v, links } = o;
      o.faults = new Set();
      const said = o.text === null ? null : readBar(o.text, v.turn);
      if (said && !said.said) o.faults.add('said');
      if (said?.said?.ways) o.faults.add('ways');
      const shape = links.bar.length ? shapeOf(links.bar.map((e) => entityPath(e)?.pieces ?? []), k) : null;
      if (!shape) o.faults.add('shape');
      else if (shape === 'split') o.faults.add('split');
      o.shape = shape === 'split' ? null : shape;
      o.long = o.shape && o.shape.long + v.hookA + v.hookB + v.more;
      const wrote = said?.said?.long ?? null;
      o.written = wrote !== null && o.long !== null && Math.abs(wrote - o.long) > 1 ? wrote : null;
      if (o.written !== null) o.faults.add('written');
      this.count(o, opts, k);
      o.pieces = o.long === null ? null : piecesOf(o.long, opts.stock, v.lap);
      if (o.long !== null && !o.pieces) o.faults.add('lap');
    }
    this.pairs(g);
    return g;
  }
  private count(o: Own, opts: Opts, k: number): void {
    const { v, links } = o;
    [o.ranges, o.places, o.count] = [[], null, null];
    if (v.gap === null) {
      if (v.n === null) o.faults.add('amount');
      else [o.places, o.count] = [v.n, v.n * v.faces];
      return;
    }
    // 한 줄 위에 놓인 범위들은 합친다: 겹친 데와 맞닿은 데의 가닥을 두 번 세지 않는다
    const lines: { a: Vec2; b: Vec2 }[] = [];
    for (const e of links.span) {
      const s = this.spanOf(e);
      if (!s) continue;
      if (s.line) lines.push(s.line);
      else o.ranges.push(s.long * k);
    }
    const left = [...lines];
    const wide = o.shape ? o.shape.legs.reduce((m, l) => Math.max(m, l.long), 0) / k : 0;
    while (left.length) {
      const one = left.shift()!;
      const u = unit(sub(one.b, one.a));
      const same = [one, ...left.filter((x) => Math.abs(cross(u, unit(sub(x.b, x.a)))) < 0.02 && Math.abs(cross(u, sub(x.a, one.a))) <= wide)];
      for (const x of same.slice(1)) left.splice(left.indexOf(x), 1);
      const got = joinRanges(same.map((x) => [dot(u, sub(x.a, one.a)) * k, dot(u, sub(x.b, one.a)) * k].sort((p, q) => p - q) as [number, number]));
      if (got.lapped) o.faults.add('lapped');
      if (got.met) o.faults.add('met');
      o.ranges.push(...got.ranges.map(([a, b]) => b - a));
    }
    o.ranges.push(...v.ranges);
    if (!o.ranges.length) return void o.faults.add('range');
    const list = o.ranges.map((r) => countOf(r, v.gap!, v.ends, opts.up, opts.inset));
    if (list.includes(null)) return void o.faults.add('short');
    // 번갈아 놓이면 범위마다 첫 자리부터 하나씩 돌아간다: 첫째의 것이 하나 더 많을 수 있다
    const share = (n: number): number => (v.of > 1 && !v.full ? Math.max(0, Math.ceil((n - v.turn) / v.of)) : n);
    o.places = list.reduce((n: number, x) => n + share(x!), 0);
    o.count = o.places * v.each * v.faces;
  }
  /** 범위의 선이나 치수: 길이와, 곧으면 그 두 끝(도면 좌표) */
  spanOf(e: Entity): { long: number; line: { a: Vec2; b: Vec2 } | null } | null {
    if (e.type === 'DIMENSION') {
      const long = dimGeomMeasurement(e);
      return long > 0 ? { long, line: gaugeOf(e) } : null;
    }
    const pieces = entityPath(e)?.pieces ?? [];
    const long = pieces.reduce((n, p) => n + pieceLength(p), 0);
    if (!(long > 0)) return null;
    const [a, b] = [flattenPiece(pieces[0]!, long)[0]!, flattenPiece(pieces.at(-1)!, long).at(-1)!];
    return { long, line: Math.abs(far(a, b) - long) <= 1e-6 * long ? { a, b } : null };
  }
  /** 서로 견줄 것: 다른 번호의 범위와 맞닿은 데, 같은 선을 두 번호가 쓰는 데, 번호가 같은데 다른 것 */
  private pairs(g: Group): void {
    const k = this.k * g.opts.scale;
    const spans = g.bars.flatMap((o) => (o.v.gap === null ? [] : o.links.span.flatMap((e) => ((s) => (s?.line ? [{ o, ...s.line }] : []))(this.spanOf(e)))));
    const grid = new Grid<{ o: Own; p: Vec2; q: Vec2 }>(Math.max(100, spans.length ? spans.map((s) => far(s.a, s.b)).sort((a, b) => a - b)[spans.length >> 1]! : 1));
    for (const s of spans) for (const [p, q] of [[s.a, s.b], [s.b, s.a]] as const) grid.put({ o: s.o, p, q }, p, p);
    for (const s of spans)
      for (const [p, q] of [[s.a, s.b], [s.b, s.a]] as const)
        for (const x of grid.near(p, p)) if (x.o !== s.o && x.o.v.d === s.o.v.d && x.o.v.ends === 'both' && s.o.v.ends === 'both' && far(x.p, p) * k <= 1 && (!x.o.v.turn || x.o.v.full) && (!s.o.v.turn || s.o.v.full) && dot(unit(sub(q, p)), unit(sub(x.q, x.p))) < -0.999) s.o.faults.add('edge');
    const users = new Map<Entity, Own[]>();
    for (const o of g.bars) for (const e of o.links.bar) users.set(e, [...(users.get(e) ?? []), o]);
    for (const l of users.values()) if (l.length > 1 && ((m) => !l.every((o) => m.includes(o)))(this.mates(g, l[0]!))) for (const o of l) o.faults.add('twin');
    for (const l of this.named(g).values()) if (l.length > 1) for (const o of l) if (!this.alike(l[0]!, o)) for (const x of l) x.faults.add('name');
  }
  named(g: Group): Map<string, Own[]> {
    const by = new Map<string, Own[]>();
    for (const o of g.bars) ((l) => (l ? void l.push(o) : void by.set(o.v.name, [o])))(by.get(o.v.name));
    return by;
  }
  /** 같은 철근인지: 지름 · 모양 · 더한 길이 */
  alike(a: Own, b: Own): boolean {
    return a === b || (a.v.d === b.v.d && a.v.grade === b.v.grade && !!a.shape && !!b.shape && sameShape(a.shape, b.shape) && Math.abs(a.v.hookA + a.v.hookB - b.v.hookA - b.v.hookB) < 1 && Math.abs(a.v.more - b.v.more) < 1);
  }
  unitOf = (v: Values): number => v.unit ?? unitOf(v.grade, v.d);
  /** 글자 높이(그린 mm): 정한 것, 아니면 이은 글의 가운뎃값 */
  tall(g: Group): number {
    if (g.opts.tall) return g.opts.tall;
    const l = g.bars.flatMap((o) => o.links.says.flatMap((e) => ((h) => (h > 0 ? [h * this.k] : []))(e.type === 'TEXT' || e.type === 'MTEXT' ? e.height : e.type === 'MULTILEADER' ? e.context.textHeight : 0))).sort((a, b) => a - b);
    return l[l.length >> 1] ?? 100;
  }

  // --- 표 --------------------------------------------------------------------------------

  /** 번호마다 한 줄. 번호가 같아도 다른 철근이면 나눈다. adds = 그리지 않고 더한 것의 글 */
  rows(g: Group, word: (ko: string) => string): (Row & { bars: Own[] })[] {
    return [...this.named(g)].flatMap(([name, list]) => {
      const kinds: Own[][] = [];
      for (const o of list) ((l) => (l ? void l.push(o) : void kinds.push([o])))(kinds.find((l) => this.alike(l[0]!, o)));
      return kinds.map((bars) => {
        const o = bars[0]!;
        const count = bars.some((x) => x.count === null) ? null : bars.reduce((n, x) => n + x.count!, 0);
        const all = count === null ? null : count * g.opts.times;
        const cut = o.pieces?.reduce((n, p) => n + p, 0) ?? null;
        const run = all === null || cut === null ? null : (all * cut) / 1000;
        const laps = (o.pieces?.length ?? 1) - 1;
        // 모서리의 호는 치수에 없다: 치수의 합과 길이가 다른 까닭을 적는다
        const bends = [...new Set((o.shape?.legs ?? []).flatMap((l) => (l.bow?.r && o.shape!.legs.length > 1 ? [`R${Math.round(l.bow.r)}`] : [])))];
        const adds = [...bends, ...(o.v.hookA + o.v.hookB ? [`${word('갈고리')} ${[o.v.hookA, o.v.hookB].filter(Boolean).map((x) => Math.round(x)).join(' + ')}`] : []), ...(o.v.more ? [`${word('정착')} ${Math.round(o.v.more)}`] : []), ...(laps ? [`${word('이음')} ${laps} \u00d7 ${Math.round(o.v.lap!)}`] : [])].join(' \u00b7 ');
        return { bars, name, bar: nameOf(o.v.grade, o.v.d), shape: o.shape, adds, long: o.long, count, all, run, kg: run === null ? null : kgOf(run * this.unitOf(o.v)) };
      });
    });
  }
  /** 부재 하나의 줄들. 도면의 객체를 쥐지 않는다: 여러 도면의 것을 한 표로 모을 때 도면을 닫아도 남는다 */
  lines(g: Group, word: (ko: string) => string): BarLine[] {
    return this.rows(g, word).map((r) => {
      const { v, pieces } = r.bars[0]!;
      return { title: g.opts.title, name: r.name, bar: r.bar, d: v.d, unit: this.unitOf(v), shape: r.shape ? dimsText(r.shape) : '?', adds: r.adds, long: r.long, all: r.all, run: r.run, kg: r.kg, pieces, stock: g.opts.stock };
    });
  }
  /** 지름마다의 합계와 정척 */
  sums = (list: readonly Group[]): BarSum[] => sumLines(list.flatMap((g) => this.lines(g, (w) => w)));
  /** 배근의 글인데 아직 세지 않은 것의 수. 번갈아 놓이는 것도 글 하나다 */
  unread(): number {
    const live = new Set(this.groups.flatMap((g) => g.bars.map((o) => o.m?.id)));
    return this.model.filter((e) => !isRebarOwn(e) && ((t) => !!t && ((r) => !!r.said || !!r.mixed)(readBar(t)))(plainOf(e)) && !(e.xdata && readLinks(e)?.links.some((l) => l.role === 'says' && live.has(l.id)))).length;
  }
  /** CSV와 엑셀의 줄들. 부재마다 */
  file(word: (ko: string) => string): ExtractResult {
    return {
      columns: ['부재', '같은 부재의 수', '철근 번호', '철근 지름', '모양과 치수(mm)', '갈고리와 이음', '한 가닥의 길이(mm)', '한 부재의 개수', '모두의 개수', '모두의 길이(m)', '단위 무게(kg/m)', '무게(kg)'].map(word),
      rows: this.groups.flatMap((g) => this.rows(g, word).map((r) => [g.opts.title, String(g.opts.times), r.name, r.bar, r.shape ? dimsText(r.shape) : '?', r.adds, num(r.long), num(r.count), num(r.all), num(r.run, 3), String(this.unitOf(r.bars[0]!.v)), num(r.kg, 2)])),
    };
  }

  // --- 읽기 ------------------------------------------------------------------------------

  /** 고른 것(없으면 보이는 모두)에서 배근의 글을 읽어 철근과 범위를 잇는다. 도면은 바꾸지 않는다 */
  read(handles: readonly string[] | null): { found: Found[]; mixed: Reading['mixed']; had: number } {
    const { doc } = this.st;
    const only = handles && new Set(handles);
    const shown = (e: Entity): boolean => !e.invisible && ((l) => !l || (!l.off && !l.frozen))(doc.layers.get(tableKey(e.layer)));
    const { k } = this;
    const at = (p: Vec2): Vec2 => ({ x: p.x * k, y: p.y * k });
    const [words, wires, gauges, marks]: [Word[], Wire[], Gauge[], Vec2[]] = [[], [], [], []];
    const [leads, mixed]: [Extract<Entity, { type: 'LEADER' }>[], Reading['mixed']] = [[], []];
    let had = 0;
    const live = new Set(this.groups.flatMap((g) => g.bars.map((o) => o.m?.id)));
    for (const e of this.model) {
      if (!shown(e) || isRebarOwn(e)) continue;
      const text = plainOf(e);
      if (text && (!only || only.has(e.handle))) {
        const r = readBar(text);
        const known = e.xdata && readLinks(e)?.links.some((l) => l.role === 'says' && live.has(l.id));
        if (known) had += r.said ? 1 : 0;
        else if (r.mixed) mixed.push({ text, at: spotOf(e) });
        else if (r.said) {
          // 번갈아 놓이는 것은 글 하나가 철근 둘 이상이다
          const all = Array.from({ length: r.said.of }, (_, i) => readBar(text, i).said!);
          const put = (w: Omit<Word, 'h' | 'said'>): void => all.forEach((said) => words.push({ h: e.handle, said, ...w, tips: [...w.tips] }));
          const box = hasTextBox(e) ? textBox(e, doc) : null;
          if (box) put({ ring: boxCorners(box).map(at), tall: ((e as TextEntity | MTextEntity).height || box.h) * k, tips: [] });
          else if (e.type === 'MULTILEADER') put({ ring: [], tall: (e.context.text?.height || e.context.textHeight) * k, tips: e.context.leaders.flatMap((l) => l.lines.flatMap((x) => (x.vertices[0] ? [at(x.vertices[0])] : []))) });
          else if (e.type === 'DIMENSION' && gaugeOf(e)) put({ ring: [], tall: 100, tips: [], dim: e.handle });
        }
      }
      if (e.type === 'DIMENSION') ((g) => g && gauges.push({ h: e.handle, a: at(g.a), b: at(g.b) }))(gaugeOf(e));
      else if (e.type === 'LEADER') leads.push(e);
      else if (e.type === 'INSERT') marks.push(at(e.insert));
      else if (e.type === 'SOLID') for (const p of e.points) marks.push(at(p));
      else if (LINES.has(e.type)) {
        const pieces = entityPath(e)?.pieces ?? [];
        const pts = pieces.flatMap((p, i) => flattenPiece(p, pieceSize(p) / 50).slice(i ? 1 : 0).map(at));
        if (pts.length < 2 || !pts.every((p) => Number.isFinite(p.x + p.y))) continue;
        if (e.type === 'CIRCLE') marks.push(at(e.center));
        wires.push({ h: e.handle, layer: tableKey(e.layer), pts });
        // 폭이 좁아지는 화살을 끝에 단 폴리선
        if (e.type === 'LWPOLYLINE' && e.widths) for (const [i, j] of [[0, 1], [e.widths.length - 2, e.widths.length - 1]] as const) if (Math.abs((e.widths[i] ?? 0) - (e.widths[j] ?? 0)) > 0) marks.push(i ? pts.at(-1)! : pts[0]!);
      }
    }
    // 글을 잇지 않은 옛 지시선은 꼬리에서 가장 가까운 글의 것이다
    for (const e of leads) {
      const v = leaderVertices(e).map(at);
      if (v.length < 2) continue;
      const w = words.find((x) => x.h === e.annotation) ?? words.reduce<{ w: Word | undefined; d: number }>((m, x) => ((d) => (x.ring.length && d <= 1.5 * x.tall && d < m.d ? { w: x, d } : m))(x.ring.length ? boxGap(x.ring, v.at(-1)!, v.at(-1)!) : Infinity), { w: undefined, d: Infinity }).w;
      if (w) for (const x of words) if (x.h === w.h) x.tips.push(v[0]!);
    }
    return { found: findBars(words, wires, gauges, marks), mixed, had };
  }
  /** 이름이 없는 철근에 번호를: 같은 철근이 있으면 그 번호, 없으면 다음 수. 길이가 같은 것끼리만 견준다 */
  nameAll(g: Group): void {
    const used = new Set(g.bars.map((x) => x.v.name));
    const by = new Map<string, Own[]>();
    const key = (o: Own, by: number): string => `${o.v.grade}${o.v.d} ${Math.round(o.long! / 2) + by}`;
    const keep = (o: Own): void => void (o.long !== null && ((l) => (l ? void l.push(o) : void by.set(key(o, 0), [o])))(by.get(key(o, 0))));
    for (const o of g.bars) if (o.v.name) keep(o);
    let n = 1;
    for (const o of g.bars) {
      if (o.v.name) continue;
      const twin = o.long === null ? undefined : [-1, 0, 1].flatMap((d) => by.get(key(o, d)) ?? []).find((x) => this.alike(x, o));
      if (!twin) while (used.has(String(n))) n++;
      o.v.name = twin?.v.name ?? String(n++);
      if (!twin) keep(o);
    }
  }
  /** 이 지름에 앞서 정한 이음 길이와 단위 무게 */
  inherit(v: Values): void {
    const same = this.groups.flatMap((g) => g.bars).find((o) => o.v.d === v.d && o.v.grade === v.grade && (o.v.lap !== null || o.v.unit !== null));
    if (same) [v.lap, v.unit] = [same.v.lap, same.v.unit];
  }
}
/** 번호 하나의 줄: 셈의 결과만 */
export interface BarLine extends Omit<Row, 'shape' | 'count'> {
  title: string;
  d: number;
  unit: number;
  shape: string;
  pieces: number[] | null;
  stock: number;
}
export type BarSum = Sum & { stock: Stock | null; least: number | null };
/** 지름마다의 합계와 정척. 셈할 수 없는 줄은 빼고, 단위 무게는 첫 줄의 것이다. 정척이 서로 다르면 나누지 않는다 */
export function sumLines(lines: readonly BarLine[]): BarSum[] {
  const by = new Map<string, { d: number; unit: number; run: number; kg: (number | null)[]; cuts: { long: number; n: number }[]; stock: number }>();
  for (const r of lines) {
    const x = by.get(r.bar) ?? { d: r.d, unit: r.unit, run: 0, kg: [], cuts: [], stock: r.stock };
    by.set(r.bar, x);
    if (x.stock !== r.stock) x.stock = 0;
    if (r.run === null || !r.pieces) continue;
    x.run += r.run;
    x.kg.push(r.kg);
    for (const p of r.pieces) x.cuts.push({ long: p, n: r.all! });
  }
  return [...by].sort((a, b) => a[1].d - b[1].d || (a[0] < b[0] ? -1 : 1)).map(([bar, x]) => {
    const stock = packOf(x.cuts, x.stock);
    return { bar, unit: x.unit, run: x.run, kg: kgSum(x.kg), sticks: stock?.sticks ?? null, left: stock && stock.left / 1000, stock, least: stock?.least ?? null };
  });
}
export const newGroup = (id: string, from?: Opts): Group => ({ id, opts: { ...FIRST_OPTS, ...(from ? { ...from, title: '', times: 1 } : {}) }, bars: [] });
export const firstValues = (): Values => ({ ...FIRST, name: '', ranges: [] });

/** 도면마다 하나 */
const kept = new WeakMap<DocState, Rebar>();
export function rebarOf(app: App, st: DocState): Rebar {
  let r = kept.get(st);
  if (!r) kept.set(st, (r = new Rebar(app, st)));
  if (r.late) r.load();
  return r;
}
