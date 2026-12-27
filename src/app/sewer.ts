/**
 * 관로 종단도(SEWER — 812차)의 차례: 도면의 선을 관로로 잡아 맨홀과 구간의 글을 넣고, 관 바닥의 높이를 셈해 종단도와 표를 넣고, 값이나 선이 바뀌면 모두 함께 다시 그린다. 셈은 edit/sewer, 도면에 그리기는
 * sewer-draw.ts, 판은 sewer-ui.ts. 순정 AutoCAD에는 이런 명령이 없다(Civil 3D의 관망이 하는 일이다): 규칙은 모두 정한 것이다
 *  - 관로의 자리는 도면의 선이고, 값은 맨홀의 동그라미에 적혀 있다(edit/sewer/mark.ts). 저장하고 다시 연 뒤에도 고칠 수 있다
 *  - 선의 꼭짓점을 옮겨도 어느 맨홀인지 안다: 동그라미가 놓인 자리로, 그다음은 이웃한 맨홀로. 알 수 없으면 새 맨홀로 보고 값을 모른다고 한다
 *  - 땅의 높이는 사람이 넣은 것, 없으면 지반(TERRAIN)에서 읽은 것이다. 지반을 읽을 수 없으면 앞서 적어 둔 것을 쓰고 그렇다고 말한다
 *  - 이미 있는 것과 겹치지 않는 데: 지반의 종단면도는 땅과 계획면만 알고, 배관 수량은 길이만 센다
 */
import { type CircleEntity, type Entity, type InsertEntity, MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import type { ExtractResult } from '../edit/extract';
import { flattenPiece, pieceSize } from '../edit/geom/curve';
import { entityPath } from '../edit/geom/path';
import { alongCut, pathOf } from '../edit/ground/section';
import { zAt } from '../edit/ground/soup';
import { fixed } from '../edit/points/frame';
import { Grid, boxGap, far, toSeg } from '../edit/runs/plane';
import { type Fault, type Hole, type Land, type Leg, type Levels, type Pass, type Pipe, levelsOf, passes } from '../edit/sewer/levels';
import { FIRST_OPTS, FIRST_PIPE, type HoleMark, type Opts, type NoteMark, isSewerMark, kindOf, netIdOf, readHole, readNote } from '../edit/sewer/mark';
import { type Flow, JOIN, type Net, type Span, type Way, flowOf, netOf, parts, pointAt } from '../edit/sewer/net';
import { type Said, agrees, plain, readLevels, readSpan, slopeText } from '../edit/sewer/words';
import type { App } from './app';
import type { DocState } from './docstate';
import type { Rect } from './endless';
import { fileGet, filePut } from './filekeep';
import { inkOf } from './planink';
import { knownTerrain, terrainOf } from './terrain';

const KEY = 'opencad.sewer.v1';
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];

export type Values = Hole & Pipe & { id: string; name: string };
/** 맨홀 하나 */
export interface Node {
  /** 자리(m, 도면의 첫 점에서) */
  p: Vec2;
  v: Values;
  /** 도면의 동그라미와 거기 적힌 것 */
  e: CircleEntity | null;
  m: HoleMark | null;
  /** 적힌 값이 없던 맨홀: 새로 생긴 꼭짓점이거나 동그라미를 지웠다 */
  fresh: boolean;
  /** 땅의 높이. read = 지반에서, old = 지반을 읽을 수 없어 앞서 적은 것 */
  z: number | null;
  read: boolean;
  old: boolean;
}
export interface Own {
  id: string;
  /** 베껴 온 것: 고칠 때 새 이름표를 준다 */
  copy: boolean;
  ways: Entity[];
  net: Net;
  /** 나가는 끝을 모르거나 고리가 있으면 null */
  flow: Flow | null;
  loops: Span[];
  nodes: Node[];
  opts: Opts;
  levels: Levels;
  /** 나가는 끝에 이어지지 않은 선의 수, 어느 꼭짓점의 것인지 모르는 동그라미의 수 */
  apart: number;
  lost: CircleEntity[];
  /** 표시만 옮겨진 맨홀: 꼭짓점의 차례와 표시의 자리(도면 좌표) */
  strayed: { i: number; to: Vec2 }[];
  /** 지반에서 읽지 못해 두 맨홀을 곧게 이은 구간 */
  straight: Set<Span>;
}
/** 어긋난 것 하나. i = 위 맨홀의 차례 */
export interface Trouble {
  fault: Fault;
  i: number;
  leg: Leg;
}
/** 도면에 적힌 글이 셈과 다른 것 */
export interface Differs {
  text: string;
  at: Vec2;
  /** 무엇이 다른지: 적힌 것과 셈한 것 */
  what: 'd' | 'long' | 'slope' | 'ground' | 'low';
  said: string;
  now: string;
  own: Own;
  i: number;
}
export interface Written {
  differs: Differs[];
  /** 견준 글의 수와, 어느 것의 글인지 모르는 것 */
  seen: number;
  unsure: { text: string; at: Vec2 }[];
  /** 채울 값: 맨홀마다 */
  fill: Map<Node, Partial<Values>>;
}

const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const centre = (e: CircleEntity): Vec2 => ({ x: e.center.x, y: e.center.y });

export class Sewer {
  own: Own[] = [];
  id: string | null = null;
  mm: number | null = null;
  /** 단위가 없는 도면의 단위 하나(mm). 0이면 모른다 */
  private unit = 0;
  private o: Vec2 = { x: 0, y: 0 };
  private gen = -1;
  crossed: Pass[] = [];
  /** 쓸 수 있는 지반이 있는지 */
  terrain = false;

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const mm = obj(fileGet(KEY, st)).mm;
    this.unit = typeof mm === 'number' && mm > 0 && Number.isFinite(mm) ? mm : 0;
  }
  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  settle(): void {
    this.gen = this.st.gen;
  }
  /** 도면 단위 하나의 m. 모르면 m로 본다 */
  get k(): number {
    return (this.mm ?? 1000) / 1000;
  }
  get unitSet(): number {
    return this.unit;
  }
  setUnit(mm: number): void {
    this.unit = mm;
    filePut(KEY, this.st, { mm });
    this.load();
  }
  home = (p: Vec2): Vec2 => ({ x: (p.x - this.o.x) * this.k, y: (p.y - this.o.y) * this.k });
  away = (p: Vec2): Vec2 => ({ x: p.x / this.k + this.o.x, y: p.y / this.k + this.o.y });
  get mine(): Own | null {
    return this.own.find((o) => o.id === this.id) ?? null;
  }

  // --- 읽기 -----------------------------------------------------------------------------

  load(): void {
    const { st } = this;
    const { doc } = st;
    this.gen = st.gen;
    this.mm = INSUNITS_NAMES[unitSettings(doc).insunits]?.mm ?? (this.unit || null);
    const ways = new Map<string, Entity[]>();
    const holes = new Map<string, { e: CircleEntity; m: HoleMark; c: Vec2 }[]>();
    const put = <T>(m: Map<string, T[]>, k: string, v: T): void => ((l) => (l ? void l.push(v) : void m.set(k, [v])))(m.get(k));
    for (const e of doc.blocks.get(MODEL_SPACE)?.entities ?? []) {
      if (!e.xdata || !isSewerMark(e)) continue;
      const kind = kindOf(e);
      if (kind === 'way') put(ways, netIdOf(e), e);
      else if (kind === 'hole' && e.type === 'CIRCLE') ((m) => m && put(holes, m.net, { e, m, c: centre(e) }))(readHole(e));
    }
    const first = [...ways.values()][0]?.[0];
    const p = first && entityPath(first)?.pieces[0];
    if (p) this.o = ((q) => ({ x: q.x, y: q.y }))(flattenPiece(p, pieceSize(p))[0]!);
    this.own = [...ways].flatMap(([id, list]) => this.assemble(id, list, holes.get(id) ?? []));
    if (this.id && !this.own.some((o) => o.id === this.id)) this.id = null;
    this.cross();
  }
  private cross(): void {
    this.crossed = passes(this.own.flatMap((o) => [...o.levels.legs.values()]));
  }

  /** 선을 펴서 m로. 호의 길이는 편 토막이 아니라 호의 것이다 */
  wayOf(e: Entity): Way | null {
    const path = entityPath(e);
    if (!path?.pieces.length) return null;
    const pts: Vec2[] = [];
    const s: number[] = [];
    const stops: number[] = [];
    for (const pc of path.pieces) {
      const flat = flattenPiece(pc, 0.001 / this.k).map((q) => this.home(q));
      const chords = flat.slice(1).map((q, i) => far(q, flat[i]!));
      const sum = chords.reduce((n, v) => n + v, 0);
      const long = pc.k === 'arc' ? Math.abs(pc.r * pc.sw) * this.k : sum;
      if (!(sum > 1e-9)) continue;
      if (!pts.length) (pts.push(flat[0]!), s.push(0), stops.push(0));
      chords.forEach((c, i) => (pts.push(flat[i + 1]!), s.push(s.at(-1)! + (c * long) / sum)));
      stops.push(pts.length - 1);
    }
    return pts.length > 1 ? { id: e.handle, pts, s, stops } : null;
  }

  /** 한 이름표의 선들과 동그라미들에서 관로를. 이어지지 않은 묶음이 저마다 나가는 끝을 가졌으면 베낀 것이다 */
  assemble(id: string, ways: Entity[], holes: { e: CircleEntity | null; m: HoleMark; c: Vec2 }[]): Own[] {
    const net = netOf(ways.flatMap((e) => ((w) => (w ? [w] : []))(this.wayOf(e))));
    const groups = parts(net);
    const taken = new Map<number, (typeof holes)[number]>();
    const left = new Set(holes);
    const spots = new Grid<{ h: (typeof holes)[number]; p: Vec2 }>(1);
    for (const h of holes) ((p) => spots.put({ h, p }, p, p))(this.home(h.c));
    // 꼭 놓인 자리
    net.nodes.forEach((p, i) => {
      const hit = [...spots.near(p, p)].filter(({ h, p: q }) => left.has(h) && far(p, q) <= 2 * JOIN).sort((a, b) => far(p, a.p) - far(p, b.p))[0];
      if (hit) (taken.set(i, hit.h), left.delete(hit.h));
    });
    const strayed: Own['strayed'] = [];
    // 선의 꼭짓점은 그대로인데 표시만 옮겨진 것
    net.nodes.forEach((p, i) => {
      if (taken.has(i)) return;
      const hit = [...left].filter((h) => far(p, this.home(h.m.at)) <= 2 * JOIN);
      if (hit.length === 1) (taken.set(i, hit[0]!), left.delete(hit[0]!), strayed.push({ i, to: hit[0]!.c }));
    });
    // 옮겨진 꼭짓점: 이웃한 맨홀이 같은 것
    const by = net.nodes.map((): number[] => []);
    for (const s of net.spans) (by[s.a]!.push(s.b), by[s.b]!.push(s.a));
    const mates = (h: (typeof holes)[number]): Set<string> => new Set([...(h.m.to ? [h.m.to] : []), ...holes.flatMap((x) => (x.m.to === h.m.id ? [x.m.id] : []))]);
    for (let more = true; more && left.size; ) {
      more = false;
      const sureOf = new Set([...taken.values()].map((h) => h.m.id));
      const want = [...left].map((h) => ({ h, ids: [...mates(h)].filter((x) => sureOf.has(x)) })).filter((w) => w.ids.length);
      const open = net.nodes.flatMap((_, i) => (taken.has(i) ? [] : [{ i, ids: new Set(by[i]!.flatMap((n) => taken.get(n)?.m.id ?? [])) }])).filter((o) => o.ids.size);
      // 이웃이 꼭 같은 것부터. 없으면 앞의 이웃을 모두 지닌 것: 옮긴 자리가 다른 관에 닿아 이웃이 늘었다
      for (const exact of [true, false]) {
        const fits = (w: (typeof want)[number], o: (typeof open)[number]): boolean => w.ids.every((x) => o.ids.has(x)) && (!exact || w.ids.length === o.ids.size);
        for (const o of open) {
          const own = want.filter((w) => fits(w, o));
          if (own.length !== 1 || open.filter((x) => fits(own[0]!, x)).length !== 1 || taken.has(o.i) || !left.has(own[0]!.h)) continue;
          (taken.set(o.i, own[0]!.h), left.delete(own[0]!.h), (more = true));
        }
        if (more) break;
      }
    }
    const ends = groups.map((g) => ((l) => l.find((n) => taken.get(n)?.m.to === ''))([...new Set(g.flatMap((i) => [net.spans[i]!.a, net.spans[i]!.b]))]));
    const real = groups.flatMap((g, i) => (ends[i] === undefined ? [] : [{ g, end: ends[i]! }]));
    const opts = (own: number[]): Opts => ((h) => ({ ...FIRST_OPTS, ...(h?.m.opts ?? holes[0]?.m.opts ?? {}) }))(own.map((n) => taken.get(n)).find(Boolean));
    if (!real.length) {
      // 나가는 끝의 표시를 지웠다: 다시 골라야 한다
      const all = net.nodes.map((_, i) => i);
      return net.spans.length ? [this.finish({ id, copy: false, ways, net, flow: null, loops: [], nodes: this.nodesOf(net, taken, null), opts: opts(all), levels: { legs: new Map(), holes: new Map() }, apart: 0, lost: [...left].flatMap((h) => h.e ?? []), strayed, straight: new Set() })] : [];
    }
    const loose = groups.length - real.length;
    return real.map(({ g, end }, k) => {
      // 이 묶음의 것만 남긴 짜임. 이어지지 않은 선은 첫 관로의 것으로 말한다
      const used = [...new Set(g.flatMap((i) => [net.spans[i]!.a, net.spans[i]!.b]))].sort((a, b) => a - b);
      const to = new Map(used.map((n, i) => [n, i]));
      const mine: Net = real.length + loose === 1 ? net : { nodes: used.map((n) => net.nodes[n]!), spans: g.map((i) => ((s) => ({ ...s, a: to.get(s.a)!, b: to.get(s.b)! }))(net.spans[i]!)), twins: k ? 0 : net.twins };
      const own = real.length + loose === 1 ? taken : new Map([...taken].flatMap(([n, h]) => (to.has(n) ? [[to.get(n)!, h] as const] : [])));
      const flow = flowOf(mine, to.get(end) ?? end);
      const names = new Set(g.map((i) => net.spans[i]!.way));
      return this.finish({ id: k ? `${id}~${k}` : id, copy: k > 0, ways: ways.filter((e) => names.has(e.handle) || (!k && !real.some((r) => r.g.some((i) => net.spans[i]!.way === e.handle)))), net: mine, flow: flow.loops.length ? null : flow, loops: flow.loops, nodes: this.nodesOf(mine, own, flow), opts: opts(used), levels: { legs: new Map(), holes: new Map() }, apart: k ? 0 : loose, lost: k ? [] : [...left].flatMap((h) => h.e ?? []), strayed: strayed.flatMap((x) => (to.has(x.i) ? [{ ...x, i: to.get(x.i)! }] : [])), straight: new Set() });
    });
  }
  private nodesOf(net: Net, taken: ReadonlyMap<number, { e: CircleEntity | null; m: HoleMark }>, flow: Flow | null): Node[] {
    const names = new Set([...taken.values()].map((h) => h.m.name));
    const ids = new Set([...taken.values()].map((h) => h.m.id));
    const nodes = net.nodes.map((p, i): Node => ((h) => ({ p, e: h?.e ?? null, m: h?.m ?? null, fresh: !h, z: null, read: false, old: false, v: h ? { id: h.m.id, name: h.m.name, ground: h.m.read ? null : h.m.ground, drop: h.m.drop, d: h.m.d, t: h.m.t, slope: h.m.slope, up: h.m.up, down: h.m.down } : { id: '', name: '', ground: null, drop: null, ...FIRST_PIPE } }))(taken.get(i)));
    // 새 맨홀의 구간은 바로 위의 구간과 같은 관이고, 처음이면 바로 아래의 것과 같다
    const pipe = (v: Values): Partial<Values> => ({ d: v.d, t: v.t, slope: v.slope });
    for (const n of flow?.order ?? []) {
      const at = nodes[n]!;
      if (!at.fresh) continue;
      const above = flow!.into.get(n)!.map((s) => nodes[s.a]!).sort((a, b) => b.v.d - a.v.d)[0];
      if (above) Object.assign(at.v, pipe(above.v));
    }
    for (const n of [...(flow?.order ?? [])].reverse()) {
      const at = nodes[n]!;
      const below = flow!.out.get(n);
      if (at.fresh && !flow!.into.get(n)!.length && below) Object.assign(at.v, pipe(nodes[below.b]!.v));
    }
    // 이름표와 번호: 줄기의 차례로
    const head = [...names].map((x) => /^(.*?)\d+$/.exec(x)?.[1]).find((x) => x !== undefined) ?? 'MH-';
    let [k, id] = [1, 1];
    for (const n of new Set([...(flow?.lines.flat() ?? []), ...nodes.keys()])) {
      const { v } = nodes[n]!;
      if (v.id) continue;
      while (names.has(`${head}${k}`)) k++;
      while (ids.has(`n${id}`)) id++;
      [v.id, v.name] = [`n${id++}`, `${head}${k++}`];
    }
    return nodes;
  }

  // --- 땅과 셈 ----------------------------------------------------------------------------

  /** 땅과 높이를 다시 셈한다 */
  finish(o: Own): Own {
    const { app, st } = this;
    const land = knownTerrain(st) ? terrainOf(app, st) : null;
    this.terrain = !!land?.base.length;
    const zOfLand = (p: Vec2): number | null => (this.terrain ? ((q) => ((f) => (f ? zAt(f, q) : null))(land!.find.at(q)))(land!.local(this.away(p))) : null);
    for (const n of o.nodes) {
      const seen = n.v.ground === null ? zOfLand(n.p) : null;
      const kept = n.v.ground === null && seen === null && n.m?.read ? n.m.ground : null;
      [n.z, n.read, n.old] = [n.v.ground ?? seen ?? kept, seen !== null || kept !== null, kept !== null];
    }
    o.straight = new Set();
    if (!o.flow) return o;
    const landOf = (s: Span): Land | null => {
      const [a, b] = [o.nodes[s.a]!, o.nodes[s.b]!];
      if (a.z === null || b.z === null) return null;
      const flat = [{ s: 0, z: a.z }, { s: s.long, z: b.z }];
      if (!a.read || !b.read) return flat;
      if (this.terrain) {
        const path = pathOf(s.pts.map((p) => land!.local(this.away(p))));
        const [run, ...more] = path.long > 0 ? alongCut(path, land!.find, null).ground : [];
        const k = s.long / path.long;
        if (run && !more.length && run[0]!.s < 1e-3 && run.at(-1)!.s > path.long - 1e-3) return run.map((q, i) => ({ s: i ? (i === run.length - 1 ? s.long : q.s * k) : 0, z: q.z }));
      }
      o.straight.add(s);
      return flat;
    };
    const { slope, drop, match, cover, mild, steep, apart, wide, side, bed } = o.opts;
    o.levels = levelsOf(o.flow, { slope, drop, match, cover, mild, steep, apart, wide, side, bed }, (n) => ({ ground: o.nodes[n]!.z, drop: o.nodes[n]!.v.drop }), (n) => o.nodes[n]!.v, landOf);
    return o;
  }

  /** 어긋난 것들: 줄기의 차례로 */
  troubles(o: Own): Trouble[] {
    return this.legs(o).flatMap(({ leg, i }) => leg.faults.map((fault) => ({ fault, i, leg })));
  }
  /** 구간들: 줄기마다 위에서 아래로 */
  legs(o: Own): { i: number; leg: Leg }[] {
    return (o.flow?.lines ?? []).flatMap((l) => l.slice(0, -1)).flatMap((i) => ((leg) => (leg ? [{ i, leg }] : []))(o.levels.legs.get(i)));
  }
  /** 맨홀들: 줄기의 차례로 */
  holes(o: Own): number[] {
    return [...new Set([...(o.flow?.lines.flat() ?? []), ...o.nodes.keys()])];
  }
  spanName = (o: Own, { a, b }: Pick<Span, 'a' | 'b'>): string => `${o.nodes[a]!.v.name} ~ ${o.nodes[b]!.v.name}`;
  /** 관로의 이름: 가장 긴 줄기의 처음과 끝 */
  titleOf = (o: Own): string => ((l) => (l ? `${o.nodes[l[0]!]!.v.name} ~ ${o.nodes[l.at(-1)!]!.v.name}` : `${o.nodes.length}`))(o.flow?.lines[0]);
  /** 흙덮기가 모자란 것을 모두 채우려면 처음 바닥들을 얼마나 내려야 하는지. 바닥을 사람이 넣은 구간이 있으면 알 수 없다 */
  lower(o: Own): number | null {
    const legs = [...o.levels.legs.values()];
    const least = legs.reduce((m, l) => (l.least ? Math.min(m, l.least.v) : m), Infinity);
    if (!(least < o.opts.cover - 1e-6)) return null;
    const heads = new Set(o.flow!.lines.map((l) => l[0]!));
    return [...o.levels.legs].every(([i, l]) => l.least && l.pipe.down === null && (l.pipe.up === null || heads.has(i))) ? o.opts.cover - least : null;
  }

  // --- 적힌 글 ----------------------------------------------------------------------------

  /** 도면에 적힌 관경 · 거리 · 기울기와 지반고 · 관저고를 읽어 셈과 견준다. 앱이 넣고 그대로인 글은 빼고 */
  written(): Written {
    const { app, st } = this;
    const out: Written = { differs: [], seen: 0, unsure: [], fill: new Map() };
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return out;
    const mineStill = (e: Entity): boolean => ((n) => !!n && (n.kind === 'chart' || ('text' in e && (e as { text: string }).text === n.text)))(readNote(e));
    const ink = inkOf(st.doc, picker, EVERY, 1, (e) => e.type === 'ACAD_TABLE' || (isSewerMark(e) && (kindOf(e) === 'chart' || mineStill(e) || kindOf(e) === 'holes' || kindOf(e) === 'pipes')), true);
    const legs = this.own.flatMap((o) => this.legs(o).map((x) => ({ ...x, o })));
    const nodes = this.own.flatMap((o) => o.nodes.map((n, i) => ({ o, n, i })));
    const put = (n: Node, v: Partial<Values>): void => void out.fill.set(n, { ...v, ...out.fill.get(n) });
    for (const l of ink.labels) {
      const [span, level] = [readSpan(l.text), readLevels(l.text)];
      if (!span && !level) continue;
      const c = this.home(l.c);
      const h = l.h * this.k;
      const ring = l.corners.map(this.home);
      const [p, q] = ring.length > 1 ? [ring[0]!, ring[1]!] : [c, { x: c.x + 1, y: c.y }];
      const turn = Math.atan2(q.y - p.y, q.x - p.x);
      if (span) {
        /** 나란히 놓인 구간까지의 거리 */
        const near = legs.flatMap((x) => {
          let d = Infinity;
          x.leg.span.pts.slice(1).forEach((b, i) => {
            const a = x.leg.span.pts[i]!;
            const at = toSeg(c, a, b);
            if (at.t > 0 && at.t < 1 && Math.abs(Math.sin(Math.atan2(b.y - a.y, b.x - a.x) - turn)) < 0.18) d = Math.min(d, ring.length > 2 ? boxGap(ring, a, b) : at.d);
          });
          return d <= 4 * h ? [{ x, d }] : [];
        }).sort((a, b) => a.d - b.d);
        const [one, two] = near;
        if (!one) continue;
        // 두 구간에 거의 같은 거리면 어느 것의 글인지 모른다
        if (two && two.d < Math.max(1.5 * one.d, one.d + 0.6 * h)) {
          out.unsure.push({ text: l.text, at: l.c });
          continue;
        }
        const { o, i, leg } = one.x;
        const tell = (what: Differs['what'], s: Said, now: number | null, said: string, text: string): void => void ((out.seen += 1), now !== null && !agrees(s, now) && out.differs.push({ text: l.text, at: l.c, what, said, now: text, own: o, i }));
        if (span.d) tell('d', span.d, leg.pipe.d, `\u00d8${plain(span.d.v, 1)}`, `\u00d8${plain(leg.pipe.d, 1)}`);
        if (span.long) tell('long', span.long, leg.span.long, `L=${plain(span.long.v, 3)}`, `L=${plain(leg.span.long, 3)}`);
        if (span.slope && leg.slope !== null) tell('slope', span.slope, leg.slope, `S=${slopeText(span.slope.v, o.opts.unit)}`, `S=${slopeText(leg.slope, o.opts.unit)}`);
        put(o.nodes[i]!, { ...(span.d ? { d: span.d.v } : {}), ...(span.slope ? { slope: span.slope.v } : {}) });
      }
      if (level) {
        const near = nodes.map((x) => ({ x, d: ring.length > 2 ? boxGap(ring, x.n.p, x.n.p) : far(c, x.n.p) })).filter((x) => x.d <= Math.max(6 * h, x.x.o.opts.size)).sort((a, b) => a.d - b.d);
        const [one, two] = near;
        if (!one) continue;
        if (two && two.d < Math.max(1.5 * one.d, one.d + 0.6 * h)) {
          out.unsure.push({ text: l.text, at: l.c });
          continue;
        }
        const { o, n, i } = one.x;
        const { places } = o.opts;
        if (level.ground) {
          out.seen++;
          if (n.z !== null && !agrees(level.ground, n.z)) out.differs.push({ text: l.text, at: l.c, what: 'ground', said: fixed(level.ground.v, places), now: fixed(n.z, places), own: o, i });
          put(n, { ground: level.ground.v });
        }
        const lows = [...(o.flow?.into.get(i) ?? []).map((s) => o.levels.legs.get(s.a)?.down), o.levels.legs.get(i)?.up].filter((v): v is number => typeof v === 'number');
        for (const s of level.low ?? []) {
          out.seen++;
          if (lows.length && !lows.some((v) => agrees(s, v))) out.differs.push({ text: l.text, at: l.c, what: 'low', said: fixed(s.v, places), now: [...new Set(lows.map((v) => fixed(v, places)))].join(' / '), own: o, i });
        }
        // 처음 맨홀에 하나만 적힌 바닥은 거기서 나가는 관의 것이다
        if (level.low?.length === 1 && o.flow && !o.flow.into.get(i)!.length && i !== o.flow.outlet) put(n, { up: level.low[0]!.v });
      }
    }
    return out;
  }

  // --- 표 ---------------------------------------------------------------------------------

  holeRows(o: Own, word: (ko: string) => string): string[][] {
    const v = (z: number | null): string => (z === null ? '' : fixed(z, o.opts.places));
    const cols = [word('맨홀'), word('지반고(m)'), word('들어오는 관저고(m)'), word('나가는 관저고(m)'), word('떨어지는 높이(m)'), word('깊이(m)')];
    return [
      cols.map((_, i) => (i ? '' : word('맨홀의 표'))),
      cols,
      ...this.holes(o).map((i) => {
        const n = o.nodes[i]!;
        const { low = null, out = null } = o.levels.holes.get(i) ?? {};
        const foot = low === null ? out : out === null ? low : Math.min(low, out);
        return [n.v.name, v(n.z), v(low), v(out), low !== null && out !== null ? v(low - out) : '', n.z !== null && foot !== null ? v(n.z - foot) : ''];
      }),
    ];
  }
  pipeRows(o: Own, word: (ko: string) => string): string[][] {
    const v = (z: number | null | undefined): string => (z === null || z === undefined ? '' : fixed(z, o.opts.places));
    const legs = this.legs(o);
    const dig = o.opts.wide > 0;
    const cols = [word('관로 구간'), word('관경(mm)'), word('길이(m)'), word('관의 기울기'), word('위 관저고(m)'), word('아래 관저고(m)'), word('위 토피(m)'), word('아래 토피(m)'), word('가장 얕은 토피(m)'), ...(dig ? [word('평균 깊이(m)'), word('파는 흙(m\u00b3)')] : [])];
    const known = legs.every((l) => l.leg.dig !== null);
    return [
      cols.map((_, i) => (i ? '' : word('구간의 표'))),
      cols,
      ...legs.map(({ leg: l }) => [this.spanName(o, l.span), plain(l.pipe.d, 1), fixed(l.span.long, 2), l.slope === null ? '' : slopeText(l.slope, o.opts.unit), v(l.up), v(l.down), v(l.coverUp), v(l.coverDown), v(l.least?.v), ...(dig ? [v(l.deep?.mean), l.dig === null ? '' : fixed(l.dig, 1)] : [])]),
      [word('합계'), '', fixed(legs.reduce((n, l) => n + l.leg.span.long, 0), 2), '', '', '', '', '', '', ...(dig ? ['', known ? fixed(legs.reduce((n, l) => n + l.leg.dig!, 0), 1) : ''] : [])],
    ];
  }
  csv(rows: string[][]): ExtractResult {
    return { columns: rows[1]!, rows: rows.slice(2) };
  }
  /** 이 관로의 글 · 종단도들 */
  notes(o: Own): { e: Entity; n: NoteMark }[] {
    const id = o.copy ? o.id.replace(/~\d+$/, '') : o.id;
    const all = (this.st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).flatMap((e) => ((n) => (n?.net === id ? [{ e, n }] : []))(e.xdata ? readNote(e) : null));
    if (this.own.filter((x) => x.id.replace(/~\d+$/, '') === id).length < 2) return all;
    // 베낀 관로와 이름표를 나눠 쓴다: 글은 제 맨홀이나 구간에 가까운 쪽의 것이고, 종단도는 처음 것이다
    const near = (e: Entity): Own => {
      const p = this.home('insert' in e ? (e as InsertEntity).insert : e.type === 'LWPOLYLINE' ? { x: e.verts[0]!, y: e.verts[1]! } : { x: 0, y: 0 });
      return this.own.filter((x) => x.id.replace(/~\d+$/, '') === id).map((x) => ({ x, d: x.net.spans.reduce((m, s) => s.pts.slice(1).reduce((q, b, i) => Math.min(q, toSeg(p, s.pts[i]!, b).d), m), Infinity) })).sort((a, b) => a.d - b.d)[0]!.x;
    };
    return all.filter(({ e, n }) => (n.kind === 'chart' ? !o.copy : near(e) === o));
  }
  /** 구간의 가운데 */
  middle = (s: Span): Vec2 => pointAt(s, s.long / 2);
}

const sets = new WeakMap<DocState, Sewer>();
export function sewerOf(app: App, st: DocState): Sewer {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new Sewer(app, st)));
  if (s.late) s.load();
  return s;
}
