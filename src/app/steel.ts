/**
 * 철골 물량(STEELQTY — 831차)의 차례: 철골 평면과 입면에서 부재의 선과 부호를 잇고, 부호의 규격을 일람표에서 읽어, 부호마다의 수 · 길이 · 무게 · 칠하는 넓이를 표와 파일로 낸다. 셈은 edit/steel, 판은 steel-ui.ts
 * 이미 있는 것과 겹치지 않는 데: 보 · 기둥 물량(FRAMEQTY)은 콘크리트의 단면과 배근을, 배관 · 배선 수량(RUNQTY)은 이어진 길을 따라간 굵기를 센다. 선과 글을 모으는 것(planink), 표의 칸(frame/schedule의 tablesOf), 선으로 그린 지시선(runs/lead), 물매의 글(roof/words)은 그것들과 함께 쓴다. AutoCAD에 같은 명령이 없어 모두 정한 것이다
 *  - 모르는 것은 세지 않고 까닭과 함께 말한다: 부호가 없는 부재, 부재를 찾지 못한 부호, 규격을 모르는 부호, 길이를 모르는 기둥
 *  - 무게는 이름의 치수에서 셈하고, 사람이 표준의 무게를 넣으면 그것을 쓴다. 이음과 볼트의 몫, 높이 차, 칠하는 면은 정하지 않는다. 버티는지 · 접합 · 내화피복의 두께는 말하지 않는다
 *  - 도면은 표를 넣을 때만 바뀐다. 넣은 값은 표에 적어 둔다
 */
import { type CadDocument, type Entity, MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { type Rect, SheetInk } from '../edit/batch/titleplane';
import type { ExtractResult } from '../edit/extract';
import { flat } from '../edit/frame/words';
import { isAxisName } from '../edit/plandim/axes';
import { fixed } from '../edit/points/frame';
import { pitchOf } from '../edit/roof/words';
import { leadFinder } from '../edit/runs/lead';
import { boxGap, cross, dot, far, sub, toSeg, unit } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import { type Own, STEEL_APP, type Slope, type SteelCfg, cfgOf, readTableMark, tableMark } from '../edit/steel/mark';
import { type Bad, type Bow, type Member, type Sign, type SteelRead, type Stroke, middleOf, readSteel, spotOf } from '../edit/steel/plan';
import { type Given, type Section, areaOf, isShort, kgOf, offBy, readSection, skinOf, wideOf } from '../edit/steel/section';
import { shapesIn } from '../edit/steel/shapes';
import { BARS, type Piece, type Stocked, stockOf } from '../edit/steel/stock';
import { type Entry, type Mark, type Schedule, isName, isPostName, isSteelName, nameKey, readMark, readSchedules } from '../edit/steel/words';
import { isEditableTable } from '../edit/table/entity';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { type LateThing, lateLists } from './drawnlate';
import { sheetWord } from './drawntext';
import { fileGet, filePut } from './filekeep';
import { uiText } from './i18n-text';
import { nameOrder } from './nameorder';
import { type LayerPick, layersOf } from './plandim';
import { inkOf } from './planink';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';

export const KEY = 'opencad.steel.v1';
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
type Word = (ko: string) => string;
const upper = (n: string): string => n.normalize('NFKC').toUpperCase();
const STEEL = /철골|강재|가새|브레이[스싱]|중도리|띠장|거더|트러스|STEEL|(?:^|[^A-Z])(?:STL|SBEAM|S-?BEAM|S-?GIRDER|BEAMS?|GIRDERS?|BRACES?|BRACING|TRUSS(?:ES)?|PURLINS?|GIRTS?|JOISTS?|S[BGP]|ST)(?![A-Z])|鉄骨|鋼|梁|母屋|胴縁|钢|檩|STAHL|TRÄGER|TRAEGER/;
const COLUMN = /기둥|(?:^|[^A-Z])(?:COLS?|COLUMNS?|POSTS?|STANCHIONS?|S-?COL)(?![A-Z])|柱|STÜTZE|STUETZE/;
const NOT = /TEXT|TXT|(?:^|[^A-Z])DIM|ANNO|MARK|SYM|TAG|NOTE|글|문자|치수|부호|기호|주석|일람|표제|HATCH|HTCH|해치|가구|FURN|DOOR|WINDOW|창호|벽|WALL|文字|寸法|标注|標注/;
const isSteelLayer = (n: string): boolean => ((t) => (STEEL.test(t) || COLUMN.test(t)) && !NOT.test(t))(upper(n));
const isPostWord = (n: string): boolean => COLUMN.test(upper(n));

export type Why = Bad | 'name' | 'floor' | 'twice' | 'clash';
export interface Fault {
  name: string;
  why: Why;
  at: Vec2;
  was: string;
  h: string;
}
/** 부호 하나의 규격: 어디서 왔는지 */
export interface Spec {
  section: Section;
  n: number;
}
export type Dark = 'name' | 'floor' | 'twice' | 'thin' | 'tall';
export interface Row {
  key: string;
  name: string;
  spec: Spec | null;
  /** 평면에 단면으로 그린 기둥 */
  post: boolean;
  /** 부재나 기둥의 차례 */
  list: number[];
  /** 개수(짝지은 것은 둘), 평면의 길이와 참길이(m), 무게(kg), 칠하는 넓이(m²). 모르면 null */
  n: number;
  plan: number | null;
  run: number | null;
  kg: number | null;
  skin: number | null;
  /** 높이 차나 물매를 쓴 것의 수 */
  sloped: number;
  /** 둥근 데의 살이 빠져 표준보다 적다 */
  short: boolean;
  dark: Dark | null;
}
export interface Totals {
  n: number;
  kg: number;
  /** 더할 몫까지 */
  all: number;
  skin: number | null;
  /** 세지 못한 것이 있다 · 둥근 데가 빠진 것이 있다 · 칠하는 넓이를 모르는 것이 있다 */
  least: boolean;
  short: boolean;
  bald: boolean;
}
const round = (v: number, k: number): number => Math.round(v * k + 1e-6) / k;

export class SteelQty {
  cfg: SteelCfg;
  mm: number | null = null;
  layers: LayerPick[] = [];
  read: SteelRead = { members: [], posts: [], bad: [], folded: 0, twice: 0, grown: 0 };
  schedule: Schedule = { list: [], areas: [] };
  rows: Row[] = [];
  faults: Fault[] = [];
  /** 도면의 부호들: 차례가 Sign의 차례다 */
  signs: (Mark & { h: string })[] = [];
  /** 부호가 없는 부재와 기둥의 차례, 사람이 뺀 부재 */
  bare: number[] = [];
  blank: number[] = [];
  off: number[] = [];
  private gen = -1;
  private table: string | null = null;

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const own = this.placed();
    const kept = fileGet(KEY, st);
    this.cfg = kept ? cfgOf(kept) : ((own && readTableMark(own)) ?? cfgOf(null));
  }
  private placed(): Entity | undefined {
    const t = this.table ? this.st.doc.entityIndex.get(this.table) : undefined;
    if (t) return t;
    for (const [space, b] of this.st.doc.blocks) if (/^\*(MODEL|PAPER)_SPACE/i.test(space)) for (const e of b.entities) if (e.xdata && readTableMark(e)) return ((this.table = e.handle), e);
    return undefined;
  }
  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  get k(): number {
    return this.mm ?? 1;
  }
  set(to: Partial<SteelCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    // 무게와 기운 부재의 값만 바뀌면 도면을 다시 읽지 않는다
    if (this.late || ['mm', 'area', 'floor', 'layers', 'joint', 'through', 'pair', 'reach', 'typed'].some((k) => k in to)) this.load();
    else this.count();
  }
  to = (p: Vec2): Vec2 => ({ x: p.x * this.k, y: p.y * this.k });
  back = (p: Vec2): Vec2 => ({ x: p.x / this.k, y: p.y / this.k });

  // --- 읽기 -------------------------------------------------------------------------------

  /** 그 부호의 규격. 층이 갈리면 이 평면의 층의 것. 없거나 고를 수 없으면 까닭 */
  specOf(name: string): Spec | 'name' | 'floor' | 'twice' {
    const { floor, typed } = this.cfg;
    const one = (l: readonly (Spec | Entry)[]): Spec | 'twice' => (l.every((e) => e.section.key === l[0]!.section.key && e.n === l[0]!.n) ? l[0]! : 'twice');
    const all = this.schedule.list.filter((e) => e.name === name);
    if (all.length) {
      const fit = all.filter((e) => !e.floors || (floor !== null && e.floors.some(([a, b]) => floor >= a && floor <= b)));
      const got = one(floor === null ? all : fit.length ? fit : all);
      return floor !== null && !fit.length ? 'floor' : got === 'twice' && floor === null && all.some((e) => e.floors) ? 'floor' : got;
    }
    if (typed[name]) return ((s) => ({ section: s.section, n: s.n }))(readSection(typed[name]!)!);
    const wrote = this.signs.flatMap((s) => (s.name === name && s.section ? [{ section: s.section, n: s.n }] : []));
    if (wrote.length) return one(wrote);
    // 부재에 규격을 바로 적어 준 것
    return ((s) => (s ? { section: s.section, n: s.n } : 'name'))(readSection(name));
  }

  /** 도면을 읽고 센다. 모형의 그림이 없으면 거짓 */
  load(): boolean {
    const { app, st, cfg, to } = this;
    const { doc } = st;
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return false;
    this.gen = st.gen;
    this.mm = INSUNITS_NAMES[unitSettings(doc).insunits]?.mm ?? (cfg.mm || null);
    const { k } = this;
    this.schedule = schedulesIn(doc);
    const { areas } = this.schedule;
    const out = (p: Vec2): boolean => areas.some((b) => p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY) || (!!cfg.area && (p.x < cfg.area[0] || p.y < cfg.area[1] || p.x > cfg.area[2] || p.y > cfg.area[3]));
    const ink = inkOf(doc, picker, EVERY, k, (e) => isEditableTable(e), true);
    this.faults = [];

    // --- 부호의 글 --------------------------------------------------------------------------
    const found = ink.labels.flatMap((l) => (out(l.c) ? [] : ((m) => (m ? [{ l, m }] : []))(readMark((l.lines ?? [l.text]).join('\n')))));
    const marks = this.joined(found.map(({ l, m }) => ({ m, c: to(l.c), h: l.h * k, ring: l.corners.map(to), tips: (l.tips ?? []).map(to), top: l.top ?? '' })));

    // --- 철골의 선 ---------------------------------------------------------------------------
    this.layers = layersOf(ink).filter((l) => !isAxisName(l.key));
    const known = cfg.layers?.filter((l) => this.layers.some((x) => x.key === l)) ?? [];
    const named = this.layers.filter((l) => isSteelLayer(l.key)).map((l) => l.key);
    const on = new Set(known.length ? known : named.some((l) => !isPostWord(l)) ? named : [...named, ...this.beside(ink.strokes, marks)]);
    for (const l of this.layers) l.wall = on.has(l.key);
    const pieces = ink.strokes.filter((s) => s.on && !out(s.a) && !out(s.b)).map((s) => ({ a: to(s.a), b: to(s.b), layer: s.layer, names: s.names, on: s.on }));
    const mine = pieces.filter((s) => on.has(s.layer));
    const rounds = [
      ...ink.bends.filter((b) => b.full && !b.axes && b.on && !out(b.c)).map((b) => ({ ring: Array.from({ length: 48 }, (_, i) => ((a) => to({ x: b.c.x + b.r * Math.cos(a), y: b.c.y + b.r * Math.sin(a) }))((i * Math.PI) / 24)), layer: b.layer, names: b.names, on: b.on!.join('/') })),
      ...ink.fills.filter((f) => f.on && !out(f.ring[0]!)).map((f) => ({ ring: f.ring.map(to), layer: f.layer, names: f.names, on: f.on!.join('/') })),
    ];
    const shapes = shapesIn(pieces.filter((s) => on.has(s.layer) || isPostWord(s.layer) || s.names.some(isPostWord)), rounds.filter((r) => on.has(r.layer) || isPostWord(r.layer) || r.names.some(isPostWord)), isPostWord);
    const strokes = mine.map((s): Stroke => ({ a: s.a, b: s.b, layer: s.layer, on: s.on!.join('/') }));
    const bows = ink.bends.filter((b) => !b.full && b.on && on.has(b.layer) && !out(b.a)).map((b): Bow => ({ pts: b.pts.map(to), c: to(b.c), r: b.axes ? 0 : b.r * k, long: (b.long ?? 0) * k, layer: b.layer, on: b.on!.join('/') }));

    // --- 부호의 규격 ---------------------------------------------------------------------------
    this.signs = marks.map(({ m, top }) => ({ ...m, h: top }));
    const others = pieces.filter((s) => !on.has(s.layer));
    const lead = marks.length ? leadFinder(others.map((s) => ({ p: s.a, q: s.b, layer: s.layer })), marks.reduce((n, x) => Math.max(n, x.h), 0), true) : null;
    const signs: Sign[] = [];
    marks.forEach(({ m, c, h, ring, tips, top }, id) => {
      const spec = this.specOf(m.name);
      const at = this.back(c);
      const entry = this.schedule.list.find((e) => e.name === m.name);
      if (typeof spec !== 'string' && m.section && entry && spec.section.key !== m.section.key) return void this.faults.push({ name: m.name, why: 'clash', at, was: m.section.key, h: top });
      const dir = ring.length > 1 ? Math.atan2(ring[1]!.y - ring[0]!.y, ring[1]!.x - ring[0]!.x) : 0;
      const end = !tips.length && lead && ring.length === 4 ? lead({ ring, h, u: { x: Math.cos(dir), y: Math.sin(dir) } }) : null;
      // 규격을 모르는 이름은 철골로 보일 때만 부재를 찾는다: 축의 이름이나 방의 번호일 수 있다
      if (typeof spec === 'string' && !isSteelName(m.name)) return;
      const section = typeof spec === 'string' ? null : spec.section;
      signs.push({ id, name: m.name, c, h, ring, dir, tips: end ? [end.at] : tips, post: isPostName(m.name) || (m.bare && this.nearPost(c, h, ring, shapes, strokes)), wide: section ? wideOf(section) : [], web: section?.t ?? 0 });
    });
    this.read = readSteel(strokes, bows, shapes, signs, { joint: cfg.joint, through: cfg.through, pair: cfg.pair, reach: cfg.reach, wide: [...this.schedule.list.map((e) => e.section), ...Object.values(cfg.typed).map((t) => readSection(t)!.section)].flatMap(wideOf) });
    for (const b of this.read.bad) {
      const s = this.signs[b.sign]!;
      // 일람표에도 없고 곁에 철골의 선도 없는 이름은 철골의 부호가 아니다
      if (b.why === 'none' && typeof this.specOf(s.name) === 'string') continue;
      // 부재를 찾은 부호의 규격을 따로 적어 둔 글(「SB1 : H-…」)은 범례다
      if (b.why === 'none' && s.section && !s.bare && [...this.read.members, ...this.read.posts].some((m) => m.name === s.name)) continue;
      this.faults.push({ name: s.name, why: b.why, at: this.back(b.at), was: '', h: s.h });
    }
    this.count();
    return true;
  }
  /** 규격만 적은 글이 기둥의 것인지: 기둥의 꼴이 곁에 있고, 글의 바로 밑이나 위를 지나는 나란한 선이 없다 */
  private nearPost(c: Vec2, h: number, ring: readonly Vec2[], shapes: readonly { sure: boolean; ring: readonly Vec2[] }[], strokes: readonly Stroke[]): boolean {
    const box = ring.length === 4 ? ring : [c];
    const gap = (l: readonly Vec2[]): number => l.reduce((m, p, i) => ((q) => Math.min(m, box.length > 1 ? boxGap(box, p, q) : toSeg(c, p, q).d))(l[(i + 1) % l.length]!), Infinity);
    if (!shapes.some((s) => s.sure && gap(s.ring) < 1.5 * h)) return false;
    const u = box.length > 1 ? unit(sub(box[1]!, box[0]!)) : null;
    return !u || !strokes.some((s) => Math.abs(cross(u, unit(sub(s.b, s.a)))) < 0.09 && ((a, b) => Math.min(a, b) < 0 && Math.max(a, b) > 0)(dot(u, sub(s.a, c)), dot(u, sub(s.b, c))) && boxGap(box, s.a, s.b) < 0.8 * h);
  }
  /** 부호와 규격을 따로 적은 글 둘을 하나로: 바로 위와 밑이나 바로 옆 */
  private joined<T extends { m: Mark; c: Vec2; h: number; ring: Vec2[]; tips: Vec2[] }>(list: readonly T[]): T[] {
    const gone = new Set<T>();
    const out = new Map<T, T>();
    for (const s of list) {
      if (!s.m.bare || s.ring.length < 4) continue;
      const u = unit(sub(s.ring[1]!, s.ring[0]!));
      const half = (x: T): number => far(x.ring[0]!, x.ring[1]!) / 2;
      const near = list.flatMap((x) => {
        if (x === s || x.m.bare || x.m.section || gone.has(x) || out.has(x) || x.ring.length < 4 || Math.abs(cross(u, unit(sub(x.ring[1]!, x.ring[0]!)))) > 0.02) return [];
        const d = sub(x.c, s.c);
        const [du, dv] = [Math.abs(dot(u, d)), Math.abs(cross(u, d))];
        const h = Math.max(x.h, s.h);
        const gap = du - half(x) - half(s);
        const over = dv >= 0.5 * h && dv <= 2.2 * h && gap < 0;
        return over || (dv <= 0.4 * h && gap <= 2 * h) ? [{ x, d: Math.hypot(du, dv) + (over ? 0 : 2 * h) }] : [];
      }).sort((a, b) => a.d - b.d)[0];
      if (!near) continue;
      gone.add(s);
      const { x } = near;
      const pts = [...x.ring, ...s.ring].map((p) => ({ u: dot(u, p), v: cross(u, p) }));
      const [u0, u1, v0, v1] = [Math.min(...pts.map((p) => p.u)), Math.max(...pts.map((p) => p.u)), Math.min(...pts.map((p) => p.v)), Math.max(...pts.map((p) => p.v))];
      const at = (a: number, b: number): Vec2 => ({ x: a * u.x - b * u.y, y: a * u.y + b * u.x });
      out.set(x, { ...x, m: { ...x.m, section: s.m.section, n: s.m.n }, c: at((u0 + u1) / 2, (v0 + v1) / 2), ring: [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], tips: [...x.tips, ...s.tips] });
    }
    return list.flatMap((x) => (gone.has(x) ? [] : [out.get(x) ?? x]));
  }
  /** 도면층의 이름으로 알 수 없을 때: 부호의 글과 나란히 곁에 놓인 선의 도면층 */
  private beside(strokes: readonly { a: Vec2; b: Vec2; layer: string }[], marks: readonly { m: Mark; c: Vec2; h: number; ring: Vec2[]; tips: Vec2[] }[]): string[] {
    const list = strokes.filter((s) => !NOT.test(upper(s.layer)) && !isAxisName(s.layer)).map((s) => ({ a: this.to(s.a), b: this.to(s.b), layer: s.layer }));
    const by = new Map<string, number>();
    let n = 0;
    for (const { m, h, ring, tips } of marks.slice(0, 400)) {
      if ((!m.section && !isSteelName(m.name)) || (ring.length < 4 && !tips.length)) continue;
      const u = ring.length < 4 ? null : unit(sub(ring[1]!, ring[0]!));
      const best = list.reduce<{ d: number; layer: string } | null>((b, s) => {
        const d = tips.length ? toSeg(tips[0]!, s.a, s.b).d : Math.abs(cross(u!, unit(sub(s.b, s.a)))) < 0.09 && far(s.a, s.b) > 3 * h ? boxGap(ring, s.a, s.b) : Infinity;
        return d <= 2 * h && (!b || d < b.d) ? { d, layer: s.layer } : b;
      }, null);
      if (best) (n++, by.set(best.layer, (by.get(best.layer) ?? 0) + 1));
    }
    return [...by].filter(([, v]) => v >= 0.1 * n).map(([l]) => l);
  }

  // --- 셈 --------------------------------------------------------------------------------

  /** 부재 하나에 정해 둔 것 */
  ownOf = (m: Member): Own | undefined => this.cfg.own.find((o) => this.isOwn(m, o));
  private isOwn(m: Member, o: Vec2): boolean {
    const p = this.to(o);
    const c = spotOf(m);
    return far(p, c) < 5 || (!m.pts && toSeg(p, m.a, m.b).d < 5 && far(p, c) < 0.2 * m.long);
  }
  /** 부재의 참길이(mm)와, 기운 것으로 셈했는지 */
  trueOf(m: Member, name: string): { long: number; sloped: boolean } {
    const own = this.ownOf(m);
    const s: Slope = own && (own.rise !== undefined || own.pitch) ? own : own?.flat ? {} : (this.cfg.slopes[name] ?? {});
    const g = s.pitch ? pitchOf(s.pitch) : null;
    const long = s.rise !== undefined ? Math.hypot(m.long, s.rise) : g ? m.long * Math.hypot(1, g) : m.long;
    return { long, sloped: long > m.long + 1e-9 };
  }
  private count(): void {
    const { cfg, read } = this;
    const rows = new Map<string, Row>();
    [this.bare, this.blank, this.off] = [[], [], []];
    this.faults = this.faults.filter((f) => !['name', 'floor', 'twice'].includes(f.why));
    const row = (name: string, post: boolean): Row => {
      const key = `${name}${post ? '|post' : ''}`;
      let r = rows.get(key);
      if (!r) {
        const spec = this.specOf(name);
        rows.set(key, (r = { key, name, spec: typeof spec === 'string' ? null : spec, post, list: [], n: 0, plan: 0, run: 0, kg: null, skin: null, sloped: 0, short: false, dark: typeof spec === 'string' ? spec : spec.section.thin ? 'thin' : null }));
      }
      return r;
    };
    read.members.forEach((m, i) => {
      const own = this.ownOf(m);
      const name = own?.name ?? m.name;
      if (own?.off) return void this.off.push(i);
      if (!name) return void this.bare.push(i);
      const r = row(name, false);
      const t = this.trueOf(m, name);
      r.list.push(i);
      r.plan! += m.long;
      r.run! += t.long;
      r.sloped += +t.sloped;
    });
    read.posts.forEach((p, i) => (p.name ? row(p.name, true).list.push(i) : this.blank.push(i)));
    for (const r of rows.values()) {
      const each = (r.spec?.n ?? 1) * cfg.times;
      r.n = r.list.length * each;
      if (r.post) [r.plan, r.run] = cfg.tall === null ? [null, null] : [0, cfg.tall * r.list.length];
      if (r.post && cfg.tall === null) r.dark ??= 'tall';
      if (r.plan !== null) r.plan = round((r.plan * each) / 1000, 1000);
      if (r.run !== null) r.run = round((r.run * each) / 1000, 1000);
      const given = this.givenOf(r);
      const kg = r.spec && kgOf(r.spec.section, given);
      // 길이는 표에 적은 자릿수로 끝맺은 것을 곱한다: 표에서 다시 곱해도 같다
      if (kg !== null && r.run !== null) r.kg = round(r.run * round(kg, 1000), 10);
      if (r.dark === 'thin' && kg !== null) r.dark = null;
      if (cfg.skin && r.spec && r.run !== null) ((s) => s !== null && (r.skin = round(r.run! * round(s, 10000), 100)))(skinOf(r.spec.section, cfg.skin, given));
      r.short = !!r.spec && isShort(r.spec.section, given);
      if (r.dark === 'name' || r.dark === 'floor' || r.dark === 'twice') ((m) => this.faults.push({ name: r.name, why: r.dark as Why, at: this.back(m), was: '', h: this.signs.find((s) => s.name === r.name)?.h ?? '' }))(r.post ? read.posts[r.list[0]!]!.c : middleOf(read.members[r.list[0]!]!));
    }
    this.rows = [...rows.values()].sort((a, b) => +a.post - +b.post || nameOrder(a.name, b.name));
  }
  givenOf = (r: Pick<Row, 'spec'>): Given => (r.spec && this.cfg.given[r.spec.section.key]) || {};
  /** 1 m의 무게. 모르면 null */
  unitOf = (r: Pick<Row, 'spec'>): number | null => r.spec && kgOf(r.spec.section, this.givenOf(r));
  /** 넣은 표준의 무게가 이름의 치수와 2 %를 넘게 다른 규격들 */
  odd(): { key: string; off: number }[] {
    return [...new Map(this.rows.flatMap((r) => (r.spec ? [[r.spec.section.key, r.spec.section] as const] : []))).values()].flatMap((s) => ((off) => (off !== null && Math.abs(off) > 0.02 ? [{ key: s.key, off }] : []))(offBy(s, this.cfg.given[s.key] ?? {})));
  }
  total(): Totals {
    const { rows, cfg } = this;
    const kg = round(rows.reduce((n, r) => n + (r.kg ?? 0), 0), 10);
    return {
      n: rows.reduce((n, r) => n + r.n, 0), kg, all: round(kg * (1 + (cfg.extra ?? 0) / 100), 10),
      skin: cfg.skin ? round(rows.reduce((n, r) => n + (r.skin ?? 0), 0), 100) : null,
      least: rows.some((r) => r.kg === null) || this.faults.length > 0 || this.bare.length > 0 || this.blank.length > 0, short: rows.some((r) => r.short), bald: !!cfg.skin && rows.some((r) => r.skin === null),
    };
  }
  /** 규격마다의 합: 시킬 때 쓴다 */
  bySection(): { section: Section; n: number; run: number | null; kg: number | null; skin: number | null; short: boolean }[] {
    const by = new Map<string, { section: Section; n: number; run: number | null; kg: number | null; skin: number | null; short: boolean }>();
    const sum = (a: number | null, b: number | null, k: number): number | null => (a === null || b === null ? null : round(a + b, k));
    for (const r of this.rows) {
      if (!r.spec) continue;
      const had = by.get(r.spec.section.key);
      if (!had) by.set(r.spec.section.key, { section: r.spec.section, n: r.n, run: r.run, kg: r.kg, skin: r.skin, short: r.short });
      else [had.n, had.run, had.kg, had.skin] = [had.n + r.n, sum(had.run, r.run, 1000), sum(had.kg, r.kg, 10), sum(had.skin, r.skin, 100)];
    }
    return [...by.values()].sort((a, b) => nameOrder(a.section.key, b.section.key));
  }
  /** 규격마다 시킬 길이의 토막들. 길이를 모르는 기둥은 빠진다 */
  private pieces(): { section: Section; list: Piece[]; dark: boolean }[] {
    const by = new Map<string, { section: Section; list: Piece[]; dark: boolean }>();
    for (const r of this.rows) {
      if (!r.spec) continue;
      const { section, n } = r.spec;
      let x = by.get(section.key);
      if (!x) by.set(section.key, (x = { section, list: [], dark: false }));
      if (r.post && this.cfg.tall === null) x.dark = true;
      else for (const i of r.list) ((long) => x.list.push(...Array.from({ length: n * this.cfg.times }, () => ({ name: r.name, long }))))(r.post ? this.cfg.tall! : this.trueOf(this.read.members[i]!, r.name).long);
    }
    return [...by.values()].sort((a, b) => nameOrder(a.section.key, b.section.key));
  }
  private readonly cuts = new Map<string, Stocked>();
  private cut(key: string, list: readonly Piece[], bar: number): Stocked {
    const { saw, trim, splice } = this.cfg.stock;
    const k = JSON.stringify([key, bar, saw, trim, splice, list.map((p) => [p.name, p.long])]);
    let got = this.cuts.get(k);
    if (!got) {
      if (this.cuts.size > 400) this.cuts.clear();
      this.cuts.set(k, (got = stockOf(list, bar, saw!, trim!, splice)));
    }
    return got;
  }
  /** 규격마다 정척에서 자른 것(832차). 톱날의 폭과 못 쓰는 끝을 넣기 전에는 셈하지 않고, 시킬 길이를 고르지 않은 규격은 got이 null이다 */
  stocks(): { section: Section; got: Stocked | null; dark: boolean }[] {
    const { stock } = this.cfg;
    if (stock.saw === null || stock.trim === null) return [];
    return this.pieces().map(({ section, list, dark }) => ((bar) => ({ section, dark, got: bar === null ? null : this.cut(section.key, list, bar) }))(stock.each[section.key] ?? stock.bar));
  }
  /** 그 규격을 시킬 길이마다 잘라 본 것: 어느 길이가 덜 남는지 */
  compare(key: string): Stocked[] {
    const { saw, trim } = this.cfg.stock;
    const own = this.pieces().find((x) => x.section.key === key);
    return !own || saw === null || trim === null ? [] : BARS.map((bar) => this.cut(key, own.list, bar));
  }
  /** 부호 없는 부재의 길이의 합(m) */
  bareLong = (): number => round(this.bare.reduce((n, i) => n + this.read.members[i]!.long, 0) / 1000, 1000);

  // --- 사람이 정하는 것 ---------------------------------------------------------------------

  /** 부재 하나에 정한다. undefined인 것은 지운다 */
  own(m: Member, to: Partial<{ [K in keyof Own]: Own[K] | undefined }>): void {
    this.set({ own: this.ownNext(this.cfg.own, m, to) });
  }
  /** 여러 부재에 한 번에 */
  ownAll(list: readonly Member[], to: Partial<{ [K in keyof Own]: Own[K] | undefined }>): void {
    this.set({ own: list.reduce((l, m) => this.ownNext(l, m, to), this.cfg.own) });
  }
  private ownNext(list: readonly Own[], m: Member, to: Partial<{ [K in keyof Own]: Own[K] | undefined }>): Own[] {
    const had = list.find((o) => this.isOwn(m, o));
    const next = { ...had, ...to, ...this.back(spotOf(m)) } as Own;
    for (const k of ['name', 'off', 'flat', 'rise', 'pitch'] as const) if (next[k] === undefined) delete next[k];
    return [...list.filter((o) => o !== had), ...(Object.keys(next).length > 2 ? [next] : [])];
  }
  slope(name: string, to: Slope | null): void {
    const { [name]: _, ...rest } = this.cfg.slopes;
    this.set({ slopes: to ? { ...rest, [name]: to } : rest });
  }
  give(key: string, to: Partial<{ [K in keyof Given]: Given[K] | undefined }>): void {
    const next: Given = { ...this.cfg.given[key], ...to } as Given;
    for (const k of ['kg', 'r', 'skin'] as const) if (next[k] === undefined) delete next[k];
    const { [key]: _, ...rest } = this.cfg.given;
    this.set({ given: Object.keys(next).length ? { ...rest, [key]: next } : rest });
  }
  /** 일람표에 없는 부호의 규격. 읽지 못하는 글이면 거짓 */
  type(name: string, text: string): boolean {
    const { [name]: _, ...rest } = this.cfg.typed;
    if (text && !readSection(text)) return false;
    this.set({ typed: text ? { ...rest, [name]: text } : rest });
    return true;
  }
  /** 부재에 붙일 수 있는 이름들: 일람표와 도면과 적어 준 것 */
  names = (): string[] => [...new Set([...this.schedule.list.map((e) => e.name), ...Object.keys(this.cfg.typed), ...this.rows.map((r) => r.name)])].filter((n) => typeof this.specOf(n) !== 'string').sort(nameOrder);
  /** 줄의 객체들 */
  handles(r: Row): string[] {
    const { members, posts } = this.read;
    return [...new Set(r.list.flatMap((i) => (r.post ? [...posts[i]!.on, this.signs[posts[i]!.sign]?.h ?? ''] : [...members[i]!.on, ...members[i]!.signs.map((s) => this.signs[s]!.h)])).map((x) => x.split('/')[0]!))].filter((h) => this.st.doc.entityIndex.has(h));
  }

  // --- 표와 파일 ----------------------------------------------------------------------------

  sheet(word: Word): string[][] {
    const { cfg, rows } = this;
    const t = this.total();
    const ge = (on: boolean): string => (on ? '\u2265 ' : '');
    const m = (v: number | null): string => (v === null ? '?' : fixed(v, 3));
    const skin = (v: number | null, on = false): string[] => (cfg.skin ? [v === null ? '?' : ge(on) + fixed(v, 2)] : []);
    const kg = (v: number | null): string => (v === null ? '?' : fixed(v, 1));
    const head = ['부호', '규격', '개수', '평면의 길이(m)', '참길이(m)', '1 m의 무게(kg)', '무게(kg)', ...(cfg.skin ? [SKINS[cfg.skin]] : [])].map(word);
    const wide = (l: readonly string[]): string[] => head.map((_, i) => l[i] ?? '');
    const left = [
      ...(this.bare.length ? [`${word('부호가 없어 세지 않은 부재')}: ${this.bare.length} (${fixed(this.bareLong(), 3)} m)`] : []),
      ...(this.blank.length ? [`${word('부호가 없어 세지 않은 기둥')}: ${this.blank.length}`] : []),
      ...(this.faults.length ? [`${word('세지 않은 부호')}: ${[...new Set(this.faults.map((f) => f.name))].join(', ')}`] : []),
      ...(t.short ? [word(SHORT)] : []),
      ...(rows.some((r) => !r.post && r.sloped < r.list.length) ? [word(FLAT)] : []),
    ];
    const by = this.bySection();
    return [
      head,
      ...rows.map((r) => [r.name, r.spec ? sectionText(r.spec) : '?', String(r.n), r.post ? '' : m(r.plan), m(r.run), ((u) => (u === null ? '?' : fixed(u, 3)))(this.unitOf(r)), ge(r.short && r.kg !== null) + kg(r.kg), ...skin(r.skin)]),
      wide([word('합계'), '', String(t.n), '', '', '', ge(t.least || t.short) + kg(t.kg), ...skin(t.skin, t.least || t.bald)]),
      ...(cfg.extra ? [wide([`${word('이음 \u00b7 볼트 \u00b7 거싯의 몫')} ${cfg.extra} %`, '', '', '', '', '', ge(t.least || t.short) + kg(t.all)])] : []),
      ...(by.length > 1 || by.length !== rows.length ? [wide(['규격', '', '개수', '', '길이의 합(m)', '', '무게(kg)'].map((x) => (x ? word(x) : ''))), ...by.map((s) => wide([s.section.key, '', String(s.n), '', m(s.run), '', ge(s.short && s.kg !== null) + kg(s.kg), ...skin(s.skin)]))] : []),
      ...((l) => (l.length ? [wide(['정척에서 자르기', '시킬 길이(mm)', '가락의 수', '', '산 길이(m)', '', '산 무게(kg)'].map((x) => (x ? word(x) : ''))), ...l.map((x) => wide([x.section.key, String(x.got!.bar), ge(x.got!.over.length > 0 || x.dark) + String(x.got!.n), '', fixed((x.got!.n * x.got!.bar) / 1000, 3), '', ((u) => (u === null ? '?' : ge(x.got!.over.length > 0 || x.dark) + fixed((round(u, 1000) * x.got!.n * x.got!.bar) / 1000, 1)))(kgOf(x.section, cfg.given[x.section.key] ?? {}))]))] : []))(this.stocks().filter((x) => x.got?.n || x.got?.over.length)),
      ...left.map((x) => wide([x])),
    ];
  }
  /** 부재 하나하나의 줄까지 */
  csv(word: Word): ExtractResult {
    const [columns, ...rows] = this.sheet(word) as [string[], ...string[][]];
    const most = Math.max(columns.length, 7);
    const pad = (l: readonly string[]): string[] => Array.from({ length: most }, (_, i) => l[i] ?? '');
    const { members, posts } = this.read;
    return {
      columns: pad(columns),
      rows: [
        ...rows.map(pad), pad([]),
        pad(['부재', '규격', '번호', '평면의 길이(m)', '참길이(m)', '두 끝', '비고'].map(word)),
        ...this.rows.flatMap((r) => r.list.map((i, n) => pad(r.post ? [r.name, r.spec ? sectionText(r.spec) : '?', String(n + 1), '', this.cfg.tall === null ? '?' : fixed(this.cfg.tall / 1000, 3), '', word('기둥')] : ((x) => [r.name, r.spec ? sectionText(r.spec) : '?', String(n + 1), fixed(x.long / 1000, 3), fixed(this.trueOf(x, r.name).long / 1000, 3), x.ends.map((e) => word(ENDS[e])).join(' \u00b7 '), this.trueOf(x, r.name).sloped ? word('기운 부재') : ''])(members[i]!)))),
        ...this.bare.map((i, n) => pad([word('부호 없음'), '', String(n + 1), fixed(members[i]!.long / 1000, 3), '', members[i]!.ends.map((e) => word(ENDS[e])).join(' \u00b7 '), word('세지 않음')])),
        ...this.blank.map((i, n) => pad([word('부호 없음'), '', String(n + 1), '', '', '', `${word('기둥')} \u00b7 ${word('세지 않음')} (${fixed(posts[i]!.c.x, 0)}, ${fixed(posts[i]!.c.y, 0)})`])),
        ...this.faults.map((f) => pad([f.name, f.was, '', '', '', '', word(WHY[f.why])])),
        ...((l) => (l.length ? [pad([]), pad(['규격', '시킬 길이(mm)', '가락의 수', '남는 토막(mm)', '', '자르는 차례', '비고'].map((x) => (x ? word(x) : ''))), ...l.flatMap(({ section, got }) => [
          ...got!.cuts.map((c) => pad([section.key, String(got!.bar), String(c.n), fixed(c.left, 1), '', c.list.map((p) => pieceText(p, section.key)).join(' + '), ''])),
          ...got!.over.map((p) => pad([section.key, String(got!.bar), '', '', '', pieceText(p, section.key), word(OVER)])),
        ])] : []))(this.stocks().filter((x) => x.got)),
      ],
    };
  }
  private words = (): Promise<Word> => sheetWord(this.app, (w) => void (WORDS.forEach(w), this.sheet(w)));
  private texts(word: Word): string[][] {
    const s = this.sheet(word);
    return [s[0]!.map((_, i) => (i ? '' : word('철골 물량표'))), ...s];
  }
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.mm ? 250 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'STEELQTY', h, async (picked) => {
      if (picked && this.late) this.load();
      return app.active === st && !ctx.signal?.aborted && this.rows.length ? this.texts(word) : null;
    }, { xdata: [tableMark(this.cfg)] });
    if (handle) [this.table, this.gen] = [handle, st.gen];
    return !!handle;
  }
  get tabled(): boolean {
    return !!placedTable(this.st.doc, this.placed()?.handle);
  }
  async tableLate(): Promise<boolean> {
    const t = placedTable(this.st.doc, this.placed()?.handle);
    if (!t) return false;
    const word = await this.words();
    return tableDiffers(this.st.doc, t, () => this.texts(word));
  }
  async refit(ctx: CommandContext): Promise<boolean> {
    const { app, st } = this;
    const word = await this.words();
    if (this.late) this.load();
    const t = placedTable(st.doc, this.placed()?.handle);
    const ops = t && app.active === st ? refitOps(app, st, t, this.texts(word)) : [];
    if (ops.length) st.session.commit({ label: 'STEELQTY', ops: ops.map((o): EditOp => (o.kind === 'modify' && o.after.handle === t!.e.handle ? { ...o, after: { ...o.after, xdata: [...(o.after.xdata ?? []).filter((x) => x.app !== STEEL_APP), tableMark(this.cfg)] } } : o)), group: ctx.group });
    this.gen = st.gen;
    return ops.length > 0;
  }
}
/** 규격의 글. 짝지은 것은 앞에 개수 */
export const sectionText = (s: Spec): string => (s.n > 1 ? `${s.n}${s.section.key}` : s.section.key);
export const SKINS: Record<NonNullable<SteelCfg['skin']>, string> = { all: '칠하는 넓이(m²): 겉을 모두', top: '칠하는 넓이(m²): 윗면을 뺌', wrap: '두르는 넓이(m²): 네모로 모두', wrapTop: '두르는 넓이(m²): 네모로 윗면을 뺌' };
export const WHY: Record<Why, string> = {
  name: '규격을 모르는 부호',
  floor: '층마다 규격이 달라 이 평면의 층을 정해야 하는 부호',
  twice: '일람표에 규격이 둘인 부호',
  clash: '평면에 적은 규격이 일람표와 다른 부호',
  none: '곁에 철골의 선이 없는 부호',
  many: '어느 부재의 것인지 하나로 정해지지 않는 부호',
  twin: '한 부재에 다른 부호가 둘인 것',
};
export const ENDS: Record<Member['ends'][number], string> = { post: '기둥', beam: '부재', free: '받치는 것 없음' };
export const SHORT = '이름의 치수에는 모서리의 둥근 데가 없어, \u2265로 적은 무게는 표준의 무게보다 몇 % 적습니다.';
export const FLAT = '높이 차나 물매를 넣지 않은 부재는 평면의 길이입니다.';
/** 토막의 글: 부호와 길이(mm). 부호가 따로 없이 규격만 적은 부재는 길이만 */
export const pieceText = (p: Piece, key: string): string => (p.name === key ? '' : `${p.name} `) + fixed(p.long, 0);
export const OVER = '정척보다 길어 자를 수 없음';
const WORDS = ['정척에서 자르기', '시킬 길이(mm)', '가락의 수', '산 길이(m)', '산 무게(kg)', '철골 물량표', '부호', '규격', '개수', '평면의 길이(m)', '참길이(m)', '1 m의 무게(kg)', '무게(kg)', ...Object.values(SKINS), '합계', '이음 \u00b7 볼트 \u00b7 거싯의 몫', '길이의 합(m)', '부호가 없어 세지 않은 부재', '부호가 없어 세지 않은 기둥', '세지 않은 부호', SHORT, FLAT];
/** 도면의 철골 일람표들. 모형에 없으면 배치에서 */
export function schedulesIn(doc: CadDocument): Schedule {
  for (const [space, b] of [...doc.blocks].sort(([a], [z]) => +(z === MODEL_SPACE) - +(a === MODEL_SPACE))) {
    if (!/^\*(MODEL|PAPER)_SPACE/i.test(space) || !b.entities.length) continue;
    const ink = new SheetInk(doc, space, new Map());
    // 앱이 넣은 물량표도 부호와 규격이 있는 표다: 일람표로 읽지 않는다
    const mine = new Set(b.entities.flatMap((e) => (e.xdata && readTableMark(e) ? [e.handle] : [])));
    const words = ink.words.filter((w) => !mine.has(w.top));
    if (!words.some((w) => readSection(w.text))) continue;
    const got = readSchedules(words, ink.segments());
    if (got.list.length) return space === MODEL_SPACE ? got : { ...got, areas: [] };
  }
  return { list: [], areas: [] };
}
export { areaOf, flat, isName, nameKey };
export type { Member, Row as SteelRow };

const sets = new WeakMap<DocState, SteelQty>();
/** 이 창에서 연 적이 있거나 그 도면에 표를 넣었는지: 내역서가 묻는다 */
export const knownSteel = (st: DocState): boolean => sets.has(st) || fileGet(KEY, st) !== undefined || [...st.doc.blocks].some(([k, b]) => /^\*(MODEL|PAPER)_SPACE/i.test(k) && b.entities.some((e) => !!e.xdata && !!readTableMark(e)));
export function steelOf(app: App, st: DocState): SteelQty {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new SteelQty(app, st)));
  if (s.late) s.load();
  return s;
}
lateLists.add(async (app, st): Promise<LateThing[]> => {
  const s = sets.get(st);
  if (!s?.tabled) return [];
  await app.ensureScene(st, MODEL_SPACE);
  if (s.late) s.load();
  return (await s.tableLate()) ? [{ text: uiText('도면과 다른 철골 물량표'), fix: (ctx) => s.refit(ctx) }] : [];
});
