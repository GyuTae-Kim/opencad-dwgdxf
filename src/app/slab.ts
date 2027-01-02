/**
 * 기초 · 슬래브 물량(SLABQTY — 817차)의 차례: 평면에서 부호와 기초의 테두리 · 슬래브의 칸을 읽고, 일람표에서 두께와 배근을 읽어, 부호마다의 콘크리트 · 거푸집 · 철근과 버림콘크리트 · 잡석을 표와 파일로 낸다. 셈은 edit/slab, 판은 slab-ui.ts
 * 이미 있는 것과 겹치지 않는 데: 보 · 기둥 물량(FRAMEQTY)은 보와 기둥만 세고 슬래브의 두께를 사람이 넣는다. 철근 일람표(REBAR)는 그린 철근을 센다. 지반(TERRAIN)은 고른 바닥에서 비탈을 올린다: 여기서는 그 바닥이 될 테두리를 그려 준다. AutoCAD에 같은 명령이 없어 모두 정한 것이다
 *  - 만나는 데의 차례는 보 · 기둥 물량과 같다: 슬래브는 보의 안쪽 면까지다. 거기서 「슬래브가 가짐」을 골랐으면 보와 기둥 위의 두께를 여기서 한 줄로 더한다
 *  - 모르는 것은 세지 않고 까닭과 함께 말한다: 일람표에 없는 부호, 두께를 모르는 부호, 닫히지 않은 칸, 부호가 없는 칸. 짐작한 값을 합에 넣지 않는다
 *  - 도면은 표나 바닥의 테두리를 넣을 때만 바뀐다. 넣은 값은 표에 적어 둔다
 */
import { type Entity, MODEL_SPACE, type Vec2, entityDefaults } from '../core/model';
import { packLw } from '../core/lwpoly';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { isBasisMark } from '../edit/basis/mark';
import { SheetInk } from '../edit/batch/titleplane';
import type { ExtractResult } from '../edit/extract';
import { type Form, beamForm, columnForm } from '../edit/frame/calc';
import { type Bad, type Line, type PlanRead, type Ring, type Sign, areaOf, boxesOf, readPlan, within } from '../edit/frame/plan';
import { isBeamName, isWallName } from '../edit/hatch/doorways';
import { type Bend, axesOf, isAxisName } from '../edit/plandim/axes';
import { isPlanMark } from '../edit/plandim/mark';
import { boxTree, climb } from '../edit/pdfsnap';
import { fixed } from '../edit/points/frame';
import { isRebarOwn } from '../edit/rebar/mark';
import { kgSum } from '../edit/rebar/sheet';
import { far } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import { type Amount, type Bases, type NoSteel, type Run, type Steel, basesOf, cellAmount, footprint, padAmounts, pileBars, stripAmounts, weigh } from '../edit/slab/calc';
import { type CellBad, type CellRead, readCells } from '../edit/slab/cells';
import { SLAB_APP, type SlabCfg, cfgOf, readTableMark, tableMark } from '../edit/slab/mark';
import { type BaseEntry, type BaseTables, readBases, sameBase } from '../edit/slab/schedule';
import { type Family, planBase } from '../edit/slab/words';
import { type PileRead, readPiles } from '../edit/slab/piles';
import { isEditableTable } from '../edit/table/entity';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { currentProps } from './draw';
import { type LateThing, lateLists } from './drawnlate';
import { sheetWord } from './drawntext';
import type { Rect } from './endless';
import { fileGet, filePut } from './filekeep';
import { type FrameQty, type SlabCells, frameOf, slabSource } from './frame';
import { uiText } from './i18n-text';
import { nameOrder } from './nameorder';
import { inkOf } from './planink';
import { type LayerPick, layersOf } from './plandim';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';

export const KEY = 'opencad.slab.v1';
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
export type Why = Bad | CellBad | 'disc' | 'none' | 'thick' | 'vague' | 'twice' | 'clash';
export interface Fault {
  name: string;
  why: Why;
  at: Vec2;
  was: string;
  h: string;
}
interface Seen {
  name: string;
  at: Vec2;
  h: string;
}
export type RowKind = 'pad' | 'strip' | 'mat' | 'pile' | 'slab' | 'over' | 'lean' | 'rubble';
/** 세는 것 하나: 도면 좌표의 테두리들(칠할 것)과 부호 글 */
export interface Item {
  rings: Vec2[][];
  h: string;
  area: number;
  /** 이것 하나의 콘크리트와 거푸집(구역마다 나눌 때 — 833차). 없으면 넓이의 몫이다 */
  concrete?: number;
  form?: number;
}
export interface BaseRow {
  key: string;
  kind: RowKind;
  /** 부호. 부호가 없는 줄(버림콘크리트)은 빈 글 */
  name: string;
  /** 두께(mm) */
  t: number;
  size: string;
  n: number;
  area: number;
  concrete: number;
  form: number;
  /** 너머를 몰라 거푸집에 넣지 못한 끝의 길이(m) */
  dark: number;
  kg: number | null;
  why?: NoSteel;
  steel: Steel[];
  runs: Run[];
  items: Item[];
  entry: BaseEntry | null;
  /** 말뚝의 길이의 합(m). 길이를 모르면 null. 말뚝이 아니면 없다 */
  run?: number | null;
  /** 현장에서 타설하는데 길이를 몰라 콘크리트를 내지 못했다 */
  short?: true;
}
const round = (v: number, k: number): number => Math.round(v * k + 1e-6) / k;

// --- 도면층의 이름 -----------------------------------------------------------------------------
const key = (n: string): string => n.normalize('NFKC').toUpperCase();
const NOT_EDGE = /TEXT|TXT|(?:^|[^A-Z])DIM|ANNO|MARK|SYM|TAG|NOTE|글|문자|치수|부호|기호|주석|HATCH|HTCH|REBAR|REINF|배근|철근|해치|가구|FURN|DOOR|WINDOW|창호|LEAN|버림|잡석|文字|寸法|标注|標注|鉄筋|钢筋/;
const isCol = (n: string): boolean => /COLUMN|(?:^|[^A-Z])COLS?(?![A-Z])|기둥|柱/.test(key(n));
const isFoot = (n: string): boolean => /FOOT|FDN|FOUND|RAFT|(?:^|[^A-Z])MAT(?![A-Z])|기초|매트|基礎|基础/.test(key(n));
const isSlab = (n: string): boolean => /SLAB|(?:^|[^A-Z])SLB(?![A-Z])|슬래브|슬라브|바닥판|床版|スラブ|楼板|樓板|OPEN|VOID|HOLE|개구|오픈|洞口|開口/.test(key(n));
const isWall = (n: string): boolean => isWallName(n) || /WALL|벽|壁|墙|墻/.test(key(n));
const VOID_WORD = /^(?:OPEN(?:ING)?S?|VOID|개구부|오픈|뚫림|吹\s?抜け?|開口部?|洞口?)$/i;

export class SlabQty {
  cfg: SlabCfg;
  mm: number | null = null;
  tables: BaseTables = { list: [], areas: [] };
  layers: LayerPick[] = [];
  rows: BaseRow[] = [];
  faults: Fault[] = [];
  /** 부호가 없는 칸 · 기초, 일람표에만 있는 부호, 뚫린 데 */
  bare: { at: Vec2; area: number }[] = [];
  lone: Vec2[] = [];
  opens: { at: Vec2; area: number }[] = [];
  /** 지름은 말뚝과 같으나 어느 말뚝인지 모르는 동그라미 */
  loose: Vec2[] = [];
  unused: string[] = [];
  /** 일람표가 든 다른 열린 도면. null이면 이 도면 */
  from: DocState | null = null;
  private seen: Seen[] = [];
  private plan: PlanRead | null = null;
  private slabs: CellRead | null = null;
  private mats: CellRead | null = null;
  private piles: PileRead = { piles: [], loose: [], bad: [] };
  private bases: Bases = { pads: [], strips: [], mats: [] };
  private wrote = new Map<string, number>();
  private gen = -1;
  private fromGen = -1;
  private by = '';
  /** 읽은 칸들의 자: 보 · 기둥 물량이 칸마다의 두께로 셈할 때 달라졌는지 안다(818차) */
  private sig = '';
  private busy = false;
  private table: string | null = null;

  constructor(
    readonly app: App,
    readonly st: DocState,
    /** 여러 도면을 모을 때: 그 도면에 넣은 표가 없으면 따를 값과 일람표 */
    private readonly or: { cfg: SlabCfg; tables: BaseTables } | null = null,
  ) {
    const own = this.placed();
    const kept = or ? undefined : fileGet(KEY, st);
    this.cfg = kept ? cfgOf(kept) : (own && readTableMark(own)) || (or ? { ...or.cfg, area: null, layers: null } : cfgOf(null));
  }
  /** 이 도면에 넣은 물량표 */
  private placed(): Entity | undefined {
    const t = this.table ? this.st.doc.entityIndex.get(this.table) : undefined;
    if (t) return t;
    for (const [space, b] of this.st.doc.blocks) if (/^\*(MODEL|PAPER)_SPACE/i.test(space)) for (const e of b.entities) if (e.xdata && readTableMark(e)) return ((this.table = e.handle), e);
    return undefined;
  }
  get late(): boolean {
    return this.gen !== this.st.gen || (!!this.from && this.fromGen !== this.from.gen) || this.by !== this.frameBy();
  }
  get k(): number {
    return this.mm ?? 1;
  }
  set(to: Partial<SlabCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    if (this.late || 'mm' in to || 'area' in to || 'layers' in to) this.load();
    else this.count();
  }
  setFrom(st: DocState | null): void {
    this.from = st === this.st ? null : st;
    this.load();
  }
  /** 보 · 기둥 물량. 슬래브의 칸을 가르는 데와 한 층의 합에 쓴다 */
  get frame(): FrameQty {
    return frameOf(this.app, this.st);
  }

  /** 보 · 기둥 물량에서 바꾸면 여기의 답도 달라지는 것 */
  private frameBy = (): string => ((f) => [f.cfg.first, f.cfg.slab, f.cfg.per, f.cfg.times, f.rows.length, f.tabled, ...f.rows.flatMap((r) => [r.name, r.concrete, r.form])].join())(this.frame);

  /** 칸과 칸마다의 두께(818차) */
  get cells(): SlabCells {
    const { slabs } = this;
    return { sig: this.sig, read: slabs, thick: (i) => this.thick(slabs!.cells[i]!.name) };
  }
  private thick(name: string): number {
    return ((e) => (typeof e === 'string' ? null : e.t))(this.entry(name)) ?? this.wrote.get(name) ?? 0;
  }
  /** 달라졌으면 다시 센다. 보 · 기둥 물량이 셈하며 부를 때는 읽은 것을 그대로 준다 */
  refresh(): void {
    if (!this.busy && this.late) this.load();
  }

  /** 도면을 읽고 센다. 모형의 그림이 없으면 거짓 */
  load(): boolean {
    this.busy = true;
    readers.set(this.st, this);
    try {
      return this.read();
    } finally {
      this.busy = false;
    }
  }
  private read(): boolean {
    const { app, st, cfg } = this;
    const { doc } = st;
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return false;
    if (this.from && !app.docs.includes(this.from)) this.from = null;
    [this.gen, this.fromGen] = [st.gen, this.from?.gen ?? -1];
    this.mm = INSUNITS_NAMES[unitSettings(doc).insunits]?.mm ?? (cfg.mm || null);
    const { k } = this;
    const mine = basesIn(st);
    this.tables = this.from ? basesIn(this.from) : mine.list.length || !this.or ? mine : this.or.tables;
    const frame = this.frame;
    // 일람표의 칸은 평면이 아니다
    const areas = [...mine.areas, ...(frame.from ? [] : frame.schedule.areas)];
    const a = cfg.area;
    const out = (p: Vec2): boolean => areas.some((b) => p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY) || (!!a && (p.x < a[0] || p.y < a[1] || p.x > a[2] || p.y > a[3]));
    const all = inkOf(doc, picker, EVERY, k, (e) => isEditableTable(e) || isRebarOwn(e) || isBasisMark(e) || isPlanMark(e), true);
    const ink = { ...all, strokes: all.strokes.filter((s) => !out(s.a) && !out(s.b)), bends: all.bends.filter((b) => !out(b.a) && !out(b.b)), fills: all.fills.filter((f) => !f.ring.some(out)), labels: all.labels.filter((l) => !out(l.c)) };
    const to = (p: Vec2): Vec2 => ({ x: p.x * k, y: p.y * k });
    const axis = new Set(axesOf(ink).flatMap((x) => x.on.flatMap((h) => (h ? [h.join('/')] : []))));
    const lines = ink.strokes.flatMap((s): Line[] => ((on) => (isAxisName(s.layer) || (on && axis.has(on)) ? [] : [{ a: to(s.a), b: to(s.b), layer: s.layer, on }]))(s.on?.join('/') ?? null));
    const arcs = ink.bends.filter((b) => !b.full).flatMap((b) => chordsOf(b).map(([p, q]): Line => ({ a: to(p), b: to(q), layer: b.layer, on: b.on?.join('/') ?? null })));

    // --- 부호 -------------------------------------------------------------------------------
    [this.faults, this.seen, this.wrote] = [[], [], new Map()];
    type Want = { id: number; sign: Sign; e: BaseEntry | null; family: Family; t: number | null };
    const wants: Want[] = [];
    const voids: Vec2[] = [];
    const marked = new Set<string>();
    for (const l of ink.labels) {
      if (VOID_WORD.test(l.text.trim())) voids.push(to(l.c));
      const m = planBase((l.lines ?? [l.text]).join('\n'));
      if (!m) continue;
      // 말뚝의 일람표가 없으면 P1은 펌프나 배관의 부호다
      if (m.family === 'pile' && !this.tables.list.some((e) => e.family === 'pile')) continue;
      const id = this.seen.push({ name: m.name, at: { x: l.c.x, y: l.c.y }, h: l.top ?? '' }) - 1;
      marked.add(m.name);
      const e = this.entry(m.name);
      const t = (typeof e === 'string' ? null : e.t) ?? m.t;
      const why: Why | null = e === 'twice' ? 'twice' : m.family === 'pile' ? (e === 'none' ? 'none' : null) : e === 'none' ? (m.family === 'slab' && m.t !== null ? null : 'none') : e.vague ? 'vague' : e.t !== null && m.t !== null && Math.abs(e.t - m.t) > 0.5 ? 'clash' : t === null ? 'thick' : null;
      if (why) this.fault(id, why, why === 'clash' ? String(m.t) : '');
      else if (m.family !== 'pile' && (typeof e === 'string' || e.t === null)) this.wrote.set(m.name, t!);
      const sign: Sign = { id, name: m.name, c: to(l.c), h: l.h * k, ring: l.corners.map(to), dir: l.corners.length > 1 ? Math.atan2(l.corners[1]!.y - l.corners[0]!.y, l.corners[1]!.x - l.corners[0]!.x) : 0, tips: (l.tips ?? []).map(to), size: null };
      wants.push({ id, sign, e: typeof e === 'string' ? null : e, family: m.family, t: why ? null : t });
    }

    // --- 독립기초와 줄기초 ---------------------------------------------------------------------
    const kindOf = (e: BaseEntry | null): RowKind => (!e || e.family === 'slab' ? 'slab' : e.dia !== null ? 'pad' : e.b === null ? 'mat' : e.l === null ? 'strip' : 'pad');
    const sized = this.tables.list.filter((e) => e.family === 'foot' && (e.b !== null || e.dia !== null));
    const [pads, strips] = [sized.filter((e) => e.l !== null || e.dia !== null), sized.filter((e) => e.l === null && e.dia === null)];
    const foots = wants.filter((w) => w.t !== null && w.family === 'foot' && kindOf(w.e) !== 'mat');
    this.plan = null;
    if (foots.length) {
      const rings: Ring[] = [
        ...boxesOf(lines, 15_000),
        ...ink.bends.filter((b) => b.full && !b.axes).map((b): Ring => ({ pts: Array.from({ length: 180 }, (_, i) => ((x) => ({ x: (b.c.x + b.r * Math.cos(x)) * k, y: (b.c.y + b.r * Math.sin(x)) * k }))((i * Math.PI) / 90)), round: true, layer: b.layer, on: b.on ? [b.on.join('/')] : [] })),
        ...ink.fills.map((f): Ring => ({ pts: f.ring.map(to), round: false, layer: f.layer, on: f.on ? [f.on.join('/')] : [] })),
      ];
      this.plan = readPlan(
        foots.map((w) => ({ sign: w.sign, kind: kindOf(w.e) === 'pad' ? ('column' as const) : ('beam' as const), size: kindOf(w.e) === 'pad' ? (w.e!.dia !== null ? { dia: w.e!.dia } : { b: w.e!.b!, d: w.e!.l! }) : { b: w.e!.b!, d: w.t! } })),
        lines,
        outer(rings, pads),
        [...new Set(strips.map((e) => e.b!))],
        true,
      );
      for (const b of this.plan.bad) this.fault(b.sign, b.why, b.was);
    }

    // --- 말뚝 ------------------------------------------------------------------------------
    const types = [...new Set(this.tables.list.flatMap((e) => (e.family === 'pile' && e.dia !== null ? [e.name] : [])))].flatMap((name) => ((e) => (typeof e !== 'string' && e.dia !== null ? [{ name, dia: e.dia }] : []))(this.entry(name)));
    this.piles = types.length ? readPiles(ink.bends.filter((b) => b.full && !b.axes).map((b) => ({ c: to(b.c), r: b.r * k, layer: b.layer, post: isCol(b.layer) })).filter((d) => !this.plan?.columns.some((p) => p.round && far(p.c, d.c) < 20 && Math.abs(p.b - 2 * d.r) < 4) && !this.plan?.bare.some((p) => far(p.c, d.c) < 20)), wants.filter((w) => w.family === 'pile' && w.e && w.e.dia !== null && !this.faults.some((x) => x.h === this.seen[w.id]!.h && x.at === this.seen[w.id]!.at)).map((w) => ({ id: w.id, name: w.sign.name, c: w.sign.c, h: w.sign.h, tips: w.sign.tips })), types) : { piles: [], loose: [], bad: [] };
    for (const b of this.piles.bad) this.fault(b.sign, b.why === 'shape' ? 'disc' : b.why, b.was);

    // --- 칸 --------------------------------------------------------------------------------
    this.layers = layersOf(ink).filter((l) => !isAxisName(l.key));
    const picked = cfg.layers?.length && this.layers.some((l) => cfg.layers!.includes(l.key)) ? new Set(cfg.layers) : null;
    const held = new Set(frame.plan?.beams.flatMap((b) => [...b.on]) ?? []);
    const guess = (...order: ((l: LayerPick) => boolean)[]): ReadonlySet<string> => {
      if (picked) return picked;
      const plain = this.layers.filter((l) => !NOT_EDGE.test(key(l.key)));
      const got = order.map((is) => plain.filter(is)).find((l) => l.length) ?? (plain.length ? plain : this.layers);
      return new Set(got.map((l) => l.key));
    };
    const beamLayers = new Set(lines.filter((l) => l.on && held.has(l.on)).map((l) => l.layer));
    const marksOf = (family: Family): Want[] => wants.filter((w) => w.family === family && (family === 'slab' || !w.e || kindOf(w.e) === 'mat'));
    const cells = (list: readonly Want[], on: ReadonlySet<string>, solid: boolean): CellRead =>
      readCells({
        lines: [...lines, ...arcs].filter((l) => on.has(l.layer)),
        all: lines,
        marks: list.flatMap((w) => (w.sign.tips.length ? w.sign.tips : [w.sign.c]).map((p) => ({ id: w.id, name: w.sign.name, p, h: w.sign.h, dead: w.t === null }))),
        voids,
        posts: solid ? [] : (frame.plan?.columns.map((c) => c.ring) ?? []),
        spots: solid ? [] : (frame.plan?.bare.map((c) => c.c) ?? []),
        beams: solid ? [] : (frame.plan?.beams ?? []).map((b) => bandOf(b)),
        pads: this.plan?.columns.map((c) => c.ring) ?? [],
        isPost: isCol,
        solid,
      });
    const [slabMarks, matMarks] = [marksOf('slab'), marksOf('foot').filter((w) => w.t !== null)];
    const slabOn = guess((l) => isSlab(l.key) || isBeamName(l.key) || isCol(l.key) || isWall(l.key) || isFoot(l.key) || beamLayers.has(l.key));
    const matOn = guess((l) => isFoot(l.key), (l) => !isCol(l.key) && !isWall(l.key) && !isBeamName(l.key));
    this.slabs = slabMarks.length ? cells(slabMarks, slabOn, false) : null;
    this.mats = matMarks.length ? cells(matMarks, matOn, true) : null;
    this.sig = JSON.stringify(this.slabs && [this.slabs.cells.map((c) => [c.name, this.thick(c.name), Math.round(c.area), Math.round(c.at.x), Math.round(c.at.y)]), this.slabs.others.map((o) => [o.open, o.loops.flat().map((p) => [Math.round(p.x), Math.round(p.y)])])]);
    for (const l of this.layers) l.wall = (!!slabMarks.length && slabOn.has(l.key)) || (!!matMarks.length && matOn.has(l.key));
    // 이미 까닭을 말한 부호는 다시 말하지 않는다
    for (const r of [this.slabs, this.mats]) for (const b of r?.bad ?? []) if (!this.faults.some((f) => f.h === this.seen[b.sign]!.h && f.at === this.seen[b.sign]!.at)) this.fault(b.sign, b.why);
    const from = (p: Vec2): Vec2 => ({ x: p.x / k, y: p.y / k });
    [this.bare, this.opens] = [this.slabs?.bare ?? [], [...(this.slabs?.opens ?? []), ...(this.mats?.opens ?? [])]].map((l) => l.map((x) => ({ at: from(x.at), area: x.area / 1e6 }))) as [SlabQty['bare'], SlabQty['opens']];
    this.lone = [...(this.plan?.bare.map((b) => b.c) ?? []), ...(this.plan?.gaps.map((g) => g.at) ?? [])].map(from);
    this.loose = this.piles.loose.map(from);
    const driven = new Set(this.piles.piles.map((p) => p.name));
    this.unused = [...new Set(this.tables.list.map((e) => e.name))].filter((n) => !marked.has(n) && !driven.has(n)).sort(nameOrder);
    this.count();
    return true;
  }
  private fault(id: number, why: Why, was = ''): void {
    const s = this.seen[id]!;
    this.faults.push({ name: s.name, why, at: s.at, was, h: s.h });
  }
  /** 그 부호의 일람표. 없거나 고를 수 없으면 까닭 */
  entry(name: string): BaseEntry | 'none' | 'twice' {
    const all = this.tables.list.filter((e) => e.name === name);
    if (!all.length) return 'none';
    return all.some((e) => e.twice || !sameBase(e, all[0]!)) ? 'twice' : all[0]!;
  }

  private count(): void {
    const { cfg, plan, slabs, mats, k } = this;
    this.by = this.frameBy();
    const known = (name: string): BaseEntry | null => ((e) => (typeof e === 'string' ? null : e))(this.entry(name));
    const thick = (name: string): number => this.thick(name);
    const from = (r: readonly Vec2[]): Vec2[] => r.map((p) => ({ x: p.x / k, y: p.y / k }));
    const rows = new Map<string, BaseRow>();
    const row = (kind: RowKind, name: string, size: string, entry: BaseEntry | null): BaseRow => {
      const id = `${kind}|${name}`;
      let r = rows.get(id);
      if (!r) rows.set(id, (r = { key: id, kind, name, t: name ? thick(name) : 0, size, n: 0, area: 0, concrete: 0, form: 0, dark: 0, kg: 0, steel: [], runs: [], items: [], entry }));
      return r;
    };
    const add = (r: BaseRow, v: Amount & { dark?: number }, by: number, item: Item): void => {
      r.n += by;
      r.area += v.area * by;
      r.concrete += v.concrete * by;
      r.form += v.form * by;
      r.dark += ((v.dark ?? 0) * by) / 1000;
      r.items.push({ ...item, concrete: v.concrete * by, form: v.form * by });
      if (!v.runs) [r.kg, r.why] = [null, v.why];
      for (const x of v.runs ?? []) ((had) => (had ? void (had.n += x.n * by) : void r.runs.push({ ...x, n: x.n * by })))(r.runs.find((y) => y.dir === x.dir && y.layer === x.layer && y.part === x.part && y.grade === x.grade && y.d === x.d && Math.abs(y.long - x.long) < 0.5));
    };
    const h = (sign: number): string => this.seen[sign]!.h;
    const bases = (this.bases = plan || mats ? basesOf(plan ?? { beams: [], columns: [], bare: [], bad: [], gaps: [] }, mats?.cells ?? [], known, (n) => this.wrote.get(n) ?? null) : { pads: [], strips: [], mats: [] });
    const num = (v: number): string => fixed(round(v, 10), 0);
    padAmounts(bases, cfg).forEach((v, i) => ((p) => add(row('pad', p.c.name, `${p.e.dia !== null ? `\u03c6${num(p.e.dia)}` : `${num(p.e.b!)}\u00d7${num(p.e.l!)}`}\u00d7${num(p.t)}`, p.e), v, 1, { rings: [from(p.c.ring)], h: h(p.c.sign), area: v.area }))(bases.pads[i]!));
    stripAmounts(bases, cfg).forEach((v, i) => ((p) => add(row('strip', p.b.name, `${num(p.e.b!)}\u00d7${num(p.t)}`, p.e), v, 1, { rings: [from(bandOf(p.b))], h: h(p.b.sign), area: v.area }))(bases.strips[i]!));
    const padT = (i: number): number => (plan?.columns[i] ? thick(plan.columns[i]!.name) : 0);
    for (const [read, kind] of [[mats, 'mat'], [slabs, 'slab']] as const)
      for (const c of read?.cells ?? []) {
        const e = known(c.name) ?? { name: c.name, family: 'slab' as const, t: thick(c.name), b: null, l: null, dia: null, long: null, cast: null, cage: null, vague: false, specs: [], unread: [], twice: false, box: { minX: 0, minY: 0, maxX: 0, maxY: 0 }, on: new Set<string>() };
        const v = cellAmount(c, e, thick(c.name), { cell: (i) => thick(read!.cells[i]!.name), pad: padT }, cfg);
        add(row(kind, c.name, num(thick(c.name)), e), v, kind === 'slab' ? cfg.times : 1, { rings: c.loops.map((l) => from(l.map((r) => r.a))), h: h(c.signs[0]!), area: v.area });
      }
    for (const { name, at: d, sign } of this.piles.piles) {
      const e = known(name)!;
      const flat = (Math.PI / 4) * e.dia! ** 2;
      const r = row('pile', name, `\u03c6${num(e.dia!)}${e.t !== null ? `\u00d7${num(e.t)}` : ''}${e.long !== null ? ` L=${num(e.long)}` : ''}`, e);
      add(r, { area: 0, concrete: e.cast && e.long !== null ? (flat * e.long) / 1e9 : 0, form: 0, ...((got) => (typeof got === 'string' ? { runs: null, why: got } : { runs: got }))(pileBars(e, cfg)) }, 1, { rings: [Array.from({ length: 24 }, (_, i) => ({ x: (d.c.x + d.r * Math.cos((i * Math.PI) / 12)) / k, y: (d.c.y + d.r * Math.sin((i * Math.PI) / 12)) / k }))], h: sign < 0 ? '' : h(sign), area: flat / 1e6 });
      r.run = e.long === null ? null : (r.n * e.long) / 1000;
      if (e.cast && e.long === null) r.short = true;
    }
    const list = [...rows.values()];
    for (const r of list) {
      const steel = r.kg === null ? null : weigh(r.runs, cfg);
      r.steel = steel ?? [];
      r.kg = steel ? kgSum(steel.map((s) => s.kg)) : null;
      if (r.kg === null) r.runs = [];
      [r.area, r.concrete, r.form, r.dark] = [round(r.area, 1000), round(r.concrete, 1000), round(r.form, 100), round(r.dark, 1000)];
      if (r.run) r.run = round(r.run, 1000);
    }
    const ORDER: RowKind[] = ['pad', 'strip', 'mat', 'pile', 'slab'];
    list.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || nameOrder(a.name, b.name));
    // 보 · 기둥 물량에서 「슬래브가 가짐」을 골랐으면 보와 기둥 위의 두께는 여기 것이다
    const { frame } = this;
    if (slabs?.cells.length && frame.cfg.first === 'slab' && frame.rows.length && frame.plan) {
      const [o, whole, p] = [frame.cfg, { ...frame.cfg, first: 'beam' as const }, frame.plan];
      const [bi, ci] = [[...new Set(frame.rows.flatMap((r) => r.beams))], [...new Set(frame.rows.flatMap((r) => r.columns))]];
      const [beams, cols] = [bi.map((i) => p.beams[i]!), ci.map((i) => p.columns[i]!)];
      const { tops } = frame;
      // 보마다 사람이 정한 옆(own)도 함께: 빼먹으면 슬래브가 닿지 않는 옆의 거푸집이 두 표 어디에도 없다
      const parts = [...bi.map((i) => ((b) => [whole, o].map((x) => beamForm(b, p.beams, x, frame.sideOf(b), tops?.beams[i])))(p.beams[i]!)), ...ci.map((i) => [whole, o].map((x) => columnForm(p.columns[i]!, p.beams, x, tops?.columns[i])))] as [Form, Form][];
      const lids = [...(tops?.beams.flatMap((l, i) => (bi.includes(i) ? l.flat() : [])) ?? []), ...(tops?.columns.flatMap((l, i) => (ci.includes(i) ? l : [])) ?? [])].flatMap((x) => (x.t > 0 ? [x.t] : []));
      const span = tops ? [...new Set(lids.reduce<[number, number]>((m, t) => [Math.min(m[0], t), Math.max(m[1], t)], [Infinity, 0]))].filter(Number.isFinite) : [o.slab];
      const rings = [...beams.map((b) => from(bandOf(b))), ...cols.map((c) => from(c.ring))];
      const [area, concrete, form] = [parts.reduce((n, [a]) => n + a.lid, 0), parts.reduce((n, [a, b]) => n + a.concrete - b.concrete, 0), parts.reduce((n, [a, b]) => n + a.form - b.form, 0)];
      list.push({ key: 'over', kind: 'over', name: '', t: span.at(-1) ?? 0, size: span.map(num).join(' ~ '), n: rings.length, area: round(area * o.times, 1000), concrete: round(concrete * o.times, 1000), form: round(form * o.times, 100), dark: 0, kg: 0, steel: [], runs: [], items: [{ rings, h: '', area }], entry: null });
    }
    if (bases.pads.length + bases.strips.length + bases.mats.length)
      for (const [kind, t, d] of [['lean', cfg.lean, cfg.leanOut], ['rubble', cfg.rubble, cfg.rubbleOut]] as const) {
        if (!t) continue;
        const f = footprint(bases, d);
        list.push({ key: kind, kind, name: '', t, size: num(t), n: f.rings.length, area: round(f.area / 1e6, 1000), concrete: round((f.area * t) / 1e9, 1000), form: 0, dark: 0, kg: 0, steel: [], runs: [], items: [{ rings: f.rings.map(from), h: '', area: f.area / 1e6 }], entry: null });
      }
    this.rows = list;
  }
  /** 터파기의 바닥: 기초와 버림콘크리트 · 잡석의 가장 바깥에 넣은 여유를 더해 합친 테두리들(도면 좌표) */
  pit(): { rings: Vec2[][]; area: number } {
    const { cfg, k } = this;
    const f = footprint(this.bases, Math.max(cfg.lean ? cfg.leanOut : 0, cfg.rubble ? cfg.rubbleOut : 0) + cfg.room);
    return { rings: f.rings.map((r) => r.map((p) => ({ x: p.x / k, y: p.y / k }))), area: f.area / 1e6 };
  }
  /** 그 테두리들을 지금 도면층에 닫힌 폴리선으로 그린다. 그린 수를 답한다 */
  drawPit(ctx: CommandContext): number {
    const { app, st } = this;
    const { rings } = this.pit();
    const block = MODEL_SPACE;
    const ops = rings.map((r): EditOp => ({ kind: 'add', block, entity: { ...entityDefaults(), ...currentProps(app), type: 'LWPOLYLINE', handle: st.session.newHandle(), ...packLw(r.map((p) => ({ ...p, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true, plinegen: false, constantWidth: 0, elevation: 0 } as Entity }));
    if (ops.length) st.session.commit({ label: 'SLABQTY', ops, group: ctx.group });
    return ops.length;
  }

  // --- 표와 파일 ----------------------------------------------------------------------

  label(r: BaseRow, word: (ko: string) => string): string {
    return r.name || word(KINDS[r.kind]);
  }
  /** 지름마다의 합 */
  steel(): Steel[] {
    return steelOf(this.rows);
  }
  total(): Totals {
    return totalOf(this.rows);
  }
  /** 보 · 기둥 물량과 합친 한 층. 그 도면에 보 · 기둥 물량이 없으면 null */
  floor(): { frame: Totals; all: Totals } | null {
    const { frame } = this;
    if (!frame.rows.length || !this.rows.length) return null;
    const [f, own] = [frame.total(), this.total()];
    const t: Totals = { concrete: f.concrete, lean: 0, form: f.form, kg: f.kg, open: f.open, least: false };
    return { frame: t, all: { concrete: t.concrete + own.concrete, lean: own.lean, form: t.form + own.form, kg: kgSum([t.kg, own.kg]), open: t.open || own.open, least: own.least, ...(own.short ? { short: true } : {}) } };
  }
  /** 보 · 기둥 물량에 넣은 슬래브 두께와 층의 수가 여기와 다른 것 */
  get apart(): { slab: number | null; times: boolean } {
    const { frame, slabs, cfg } = this;
    const own = frame.rows.length && slabs ? [...new Set(this.rows.filter((r) => r.kind === 'slab').map((r) => r.t))] : [];
    return { slab: !frame.cfg.per && own.length && own.some((t) => Math.abs(t - frame.cfg.slab) > 0.5) ? (own.length === 1 ? own[0]! : NaN) : null, times: own.length > 0 && frame.cfg.times !== cfg.times };
  }
  sheet(word: (ko: string) => string): string[][] {
    const f = this.frame.tabled ? this.floor() : null;
    return [...sheetOf([{ name: '', rows: this.rows.map((r) => sheetRow(r, this.label(r, word))) }], word), ...(f ? [sumLine(word('보 · 기둥'), f.frame, word), sumLine(word('한 층의 합'), f.all, word)] : []), ...(this.faults.length ? [[`${word('세지 않은 부호')}: ${[...new Set(this.faults.map((x) => x.name))].join(', ')}`, '', String(this.faults.length), '', '', '', '']] : [])];
  }
  /** 물량, 하나하나의 넓이, 철근의 가닥, 세지 않은 것 */
  csv(word: (ko: string) => string): ExtractResult {
    const f = this.floor();
    const pit = this.pit();
    const line = (name: string, what: string, more: Partial<Record<'size' | 'n' | 'long' | 'run' | 'area' | 'concrete' | 'form' | 'kg', string>>): string[] => [name, what, ...(['size', 'n', 'long', 'run', 'area', 'concrete', 'form', 'kg'] as const).map((x) => more[x] ?? '')];
    const sum = (name: string, t: Totals): string[] => line(name, word('합계'), { concrete: (t.short ? '\u2265 ' : '') + fixed(t.concrete, 3), form: (t.least ? '\u2265 ' : '') + fixed(t.form, 2), kg: fixed(t.kg, 2) + (t.open ? ` (${word('? 제외')})` : '') });
    return {
      columns: ['부호', '항목', '크기(mm)', '개수', '한 가닥의 길이(mm)', '길이의 합(m)', '넓이(m²)', '콘크리트(m³)', '거푸집(m²)', '철근(kg)'].map(word),
      rows: [
        ...this.rows.flatMap((r) => [
          r.kind === 'pile' ? line(r.name, word(KINDS.pile), { size: r.size, n: String(r.n), long: r.entry?.long == null ? '?' : fixed(r.entry.long, 0), run: r.run == null ? '?' : fixed(r.run, 2), concrete: r.short ? '?' : r.concrete ? fixed(r.concrete, 3) : '', kg: pileKg(r) }) : line(this.label(r, word), word(KINDS[r.kind]), { size: r.size, n: String(r.n), area: fixed(r.area, 3), concrete: fixed(r.concrete, 3), form: (r.dark ? '\u2265 ' : '') + fixed(r.form, 2), kg: r.kg === null ? '?' : fixed(r.kg, 2) }),
          ...(r.items.length > 1 && r.name && r.kind !== 'pile' ? r.items.map((x, i) => line(`${r.name} #${i + 1}`, word('넓이'), { area: fixed(x.area, 3) })) : []),
          ...r.runs.map((b) => line(r.name, `${b.part ? word(PARTS[b.part]) : `${word(b.layer === 'top' ? '상부근' : '하부근')} ${word(b.dir === 'short' ? '단변' : '장변')}`} ${b.grade}${b.d}`, { n: String(b.n), long: fixed(b.long, 0), run: fixed((b.n * b.long) / 1000, 2) })),
        ]),
        sum('', this.total()),
        ...(f ? [sum(word('보 · 기둥'), f.frame), sum(word('한 층의 합'), f.all)] : []),
        ...this.steel().map((s) => line(s.bar, word('철근'), { n: String(s.pieces), run: fixed(s.run, 2), kg: fixed(s.kg, 2) })),
        ...pit.rings.map((r, i) => line(`#${i + 1}`, word('터파기의 바닥'), { area: fixed((areaOf(r) * this.k * this.k) / 1e6, 3) })),
        ...this.faults.map((x) => line(x.name, `${word(WHY[x.why])}${x.was ? ` ${x.was}` : ''}`, {})),
        ...this.bare.map((b, i) => line(`#${i + 1}`, word('부호도 X 표시도 없는 칸'), { area: fixed(b.area, 3) })),
        ...(this.loose.length ? [line('', word('어느 말뚝인지 모르는 동그라미'), { n: String(this.loose.length) })] : []),
        ...this.unused.map((n) => line(n, word('일람표에만 있고 평면에 없음'), {})),
      ],
    };
  }
  private words = (): Promise<(ko: string) => string> => sheetWord(this.app, (w) => void (TABLE_WORDS.forEach(w), this.sheet(w)));
  private texts(word: (ko: string) => string): string[][] {
    const s = this.sheet(word);
    return [s[0]!.map((_, i) => (i ? '' : word('기초 · 슬래브 물량표'))), ...s];
  }
  /** 자리를 물어 표를 넣는다 */
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.mm ? 250 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'SLABQTY', h, async (picked) => {
      if (picked && this.late) this.load();
      return app.active === st && !ctx.signal?.aborted && this.rows.length ? this.texts(word) : null;
    }, { xdata: [tableMark(this.cfg)] });
    if (handle) [this.table, this.gen] = [handle, st.gen];
    return !!handle;
  }
  get tabled(): boolean {
    return !!placedTable(this.st.doc, this.placed()?.handle);
  }
  /** 넣은 표가 지금과 다른지 */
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
    if (ops.length) st.session.commit({ label: 'SLABQTY', ops: ops.map((o): EditOp => (o.kind === 'modify' && o.after.handle === t!.e.handle ? { ...o, after: { ...o.after, xdata: [...(o.after.xdata ?? []).filter((x) => x.app !== SLAB_APP), tableMark(this.cfg)] } } : o)), group: ctx.group });
    this.gen = st.gen;
    return ops.length > 0;
  }
}
/** 보나 줄기초의 네 귀(mm) */
function bandOf(b: PlanRead['beams'][number]): Vec2[] {
  const p = (k: 0 | 1, t: number): Vec2 => ((s) => ({ x: b.o.x + b.u.x * s - b.u.y * t, y: b.o.y + b.u.y * s + b.u.x * t }))((t < 0 ? b.ends[k].edge[0]?.s : b.ends[k].edge.at(-1)?.s) ?? b.ends[k].s);
  const w = b.b / 2;
  return [p(0, -w), p(1, -w), p(1, w), p(0, w)];
}
/** 호를 현으로. 현과 호의 사이가 반지름의 1/20,000을 넘지 않게 */
export function chordsOf(b: Bend): [Vec2, Vec2][] {
  const { pts } = b;
  if (b.axes || !(b.r > 0)) return pts.slice(1).map((q, i) => [pts[i]!, q]);
  const at = (p: Vec2): number => Math.atan2(p.y - b.c.y, p.x - b.c.x);
  const turn = pts.slice(1).reduce((n, q, i) => n + ((d) => d - 2 * Math.PI * Math.round(d / (2 * Math.PI)))(at(q) - at(pts[i]!)), 0);
  const n = Math.max(1, Math.ceil(Math.abs(turn) / 0.02));
  const on = (i: number): Vec2 => (i === 0 ? pts[0]! : i === n ? pts.at(-1)! : { x: b.c.x + b.r * Math.cos(at(pts[0]!) + (turn * i) / n), y: b.c.y + b.r * Math.sin(at(pts[0]!) + (turn * i) / n) });
  return Array.from({ length: n }, (_, i) => [on(i), on(i + 1)]);
}
/** 기초의 테두리일 수 있는 꼴들: 일람표의 크기와 같은 것과, 다른 꼴 안에 들지 않은 것. 기초 속의 기둥과 다리를 기초로 보지 않게 */
function outer(rings: readonly Ring[], pads: readonly BaseEntry[]): Ring[] {
  const list = rings.map((r) => ({ r, area: areaOf(r.pts), box: r.pts.reduce((m, p) => ({ minX: Math.min(m.minX, p.x), minY: Math.min(m.minY, p.y), maxX: Math.max(m.maxX, p.x), maxY: Math.max(m.maxY, p.y) }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }) }));
  const tree = boxTree(list.length, (i) => list[i]!.box);
  const fits = (x: (typeof list)[number]): boolean => (x.r.round ? pads.some((e) => e.dia !== null && Math.abs(2 * Math.sqrt(x.area / Math.PI) - e.dia) <= Math.max(3, 0.01 * e.dia)) : x.r.pts.length === 4) && (x.r.round || ((a, b) => pads.some((e) => e.b !== null && e.l !== null && [[e.b, e.l], [e.l, e.b]].some(([p, q]) => Math.abs(a - p!) <= Math.max(3, 0.01 * p!) && Math.abs(b - q!) <= Math.max(3, 0.01 * q!))))(far(x.r.pts[0]!, x.r.pts[1]!), far(x.r.pts[1]!, x.r.pts[2]!)));
  return list.filter((x, i) => fits(x) || !climb(tree, (x0, y0, x1, y1) => x0 <= x.box.minX && y0 <= x.box.minY && x1 >= x.box.maxX && y1 >= x.box.maxY, Infinity)!.some((k) => k !== i && list[k]!.area > 1.02 * x.area && x.r.pts.every((p) => within(p, list[k]!.r.pts)))).map((x) => x.r);
}

const kept = new WeakMap<DocState, { gen: number; got: BaseTables }>();
/** 도면의 일람표들. 모형에 없으면 배치에서 */
export function basesIn(st: DocState): BaseTables {
  const had = kept.get(st);
  if (had?.gen === st.gen) return had.got;
  const got = ((): BaseTables => {
    const { doc } = st;
    for (const [space, b] of [...doc.blocks].sort(([a], [z]) => +(z === MODEL_SPACE) - +(a === MODEL_SPACE))) {
      if (!/^\*(MODEL|PAPER)_SPACE/i.test(space) || !b.entities.length) continue;
      const ink = new SheetInk(doc, space, new Map());
      // 앱이 넣은 물량표도 부호와 크기가 있는 표다: 일람표로 읽지 않는다
      const mine = new Set(b.entities.flatMap((e) => (e.xdata && readTableMark(e) ? [e.handle] : [])));
      const words = ink.words.filter((w) => !mine.has(w.top));
      const read = words.length ? readBases(words, ink.segments(), [1, 2].includes(unitSettings(doc).insunits)) : null;
      if (read?.list.length) return space === MODEL_SPACE ? read : { ...read, areas: [] };
    }
    return { list: [], areas: [] };
  })();
  kept.set(st, { gen: st.gen, got });
  return got;
}

// --- 표 ---------------------------------------------------------------------------------

export interface Totals {
  concrete: number;
  /** 버림콘크리트(m³). concrete에 들지 않는다 */
  lean: number;
  form: number;
  kg: number;
  /** 철근을 셈하지 못한 줄이 있다 · 거푸집이 이보다 많다 */
  open: boolean;
  least: boolean;
  /** 콘크리트가 이보다 많다: 길이를 모르는 현장타설 말뚝이 있다 */
  short?: true;
}
export type SheetRow = Pick<BaseRow, 'kind' | 'size' | 'n' | 'area' | 'concrete' | 'form' | 'dark' | 'kg' | 'steel' | 'run' | 'short'> & { label: string };
export const sheetRow = (r: BaseRow, label: string): SheetRow => ({ label, kind: r.kind, size: r.size, n: r.n, area: r.area, concrete: r.concrete, form: r.form, dark: r.dark, kg: r.kg, steel: r.steel, ...(r.run === undefined ? {} : { run: r.run }), ...(r.short ? { short: true } : {}) });
/** 버림콘크리트와 잡석은 구조체의 콘크리트에 더하지 않는다 */
export const totalOf = (rows: readonly Pick<BaseRow, 'kind' | 'concrete' | 'form' | 'dark' | 'kg' | 'short'>[]): Totals => {
  const own = rows.filter((r) => r.kind !== 'lean' && r.kind !== 'rubble');
  return { concrete: own.reduce((n, r) => n + r.concrete, 0), lean: rows.reduce((n, r) => n + (r.kind === 'lean' ? r.concrete : 0), 0), form: own.reduce((n, r) => n + r.form, 0), kg: kgSum(own.map((r) => r.kg)), open: own.some((r) => r.kg === null), least: own.some((r) => r.dark > 0), ...(own.some((r) => r.short) ? { short: true } : {}) };
};
const steelOf = (rows: readonly Pick<BaseRow, 'steel'>[]): Steel[] => {
  const by = new Map<string, Steel>();
  for (const r of rows) for (const s of r.steel) ((x) => (x ? void ([x.pieces, x.run, x.kg] = [x.pieces + s.pieces, x.run + s.run, kgSum([x.kg, s.kg])]) : void by.set(s.bar, { ...s })))(by.get(s.bar));
  return [...by.values()].sort((a, b) => a.d - b.d || (a.bar < b.bar ? -1 : 1));
};
const sumLine = (name: string, t: Totals, word: (ko: string) => string): string[] => [name, '', '', '', (t.short ? '\u2265 ' : '') + fixed(t.concrete, 3), (t.least ? '\u2265 ' : '') + fixed(t.form, 2), fixed(t.kg, 2) + (t.open ? ` (${word('? 제외')})` : '')];
/** 도면마다의 줄들을 글로: 첫 줄이 머리글. 여럿이면 도면의 칸이 앞에 있다 */
export function sheetOf(sheets: readonly { name: string; rows: readonly SheetRow[] }[], word: (ko: string) => string): string[][] {
  const many = sheets.length > 1;
  const all = sheets.flatMap((s) => s.rows);
  const lead = (t: string): string[] => (many ? [t] : []);
  const cells = (r: SheetRow): string[] => r.kind === 'pile' ? [r.label, r.size, String(r.n), '', r.short ? '?' : r.concrete ? fixed(r.concrete, 3) : '', '', pileKg(r)] : [r.label, r.size, String(r.n), fixed(r.area, 2), fixed(r.concrete, 3), r.kind === 'lean' || r.kind === 'rubble' ? '' : (r.dark ? '\u2265 ' : '') + fixed(r.form, 2), r.kind === 'over' || r.kind === 'lean' || r.kind === 'rubble' ? '' : r.kg === null ? '?' : fixed(r.kg, 2)];
  // 표의 줄을 사람이 더해도 어긋나 보이지 않게
  const bed = all.some((r) => r.kind === 'lean' || r.kind === 'rubble');
  const sum = sumLine(word('합계') + (bed ? ` (${word('버림콘크리트와 잡석 제외')})` : ''), totalOf(all), word);
  return [
    [...lead(word('도면')), word('부호'), word('크기(mm)'), word('개수'), word('넓이(m²)'), word('콘크리트(m³)'), word('거푸집(m²)'), word('철근(kg)')],
    ...sheets.flatMap((s) => s.rows.map((r) => [...lead(s.name), ...cells(r)])),
    ...(many ? sheets.map((s) => [s.name, ...sumLine(word('합계'), totalOf(s.rows), word)]) : []),
    [...lead(sum[0]!), ...(many ? ['', ...sum.slice(1)] : sum)],
    // 말뚝의 길이의 합: 길이를 모르는 것은 비운다
    ...sheets.flatMap((s) => s.rows.filter((r) => r.kind === 'pile').map((r) => [...lead(s.name), `${word('말뚝의 길이의 합(m)')} ${r.label}`, r.run == null ? '?' : fixed(r.run, 2), String(r.n), '', '', '', ''])),
    ...steelOf(all).map((s) => [...lead(''), `${word('철근')} ${s.bar}`, '', String(s.pieces), '', '', '', fixed(s.kg, 2)]),
  ];
}
/** 말뚝의 철근 칸: 만들어 온 말뚝은 비운다 */
export const pileKg = (r: Pick<BaseRow, 'kg'>, places = 2): string => (r.kg === null ? '?' : r.kg ? fixed(r.kg, places) : '');
export const PARTS: Record<NonNullable<Run['part']>, string> = { main: '주근', tie: '띠철근', coil: '나선철근' };
export const KINDS: Record<RowKind, string> = { pad: '독립기초', strip: '줄기초', mat: '온통기초', pile: '말뚝', slab: '슬래브', over: '보와 기둥에 겹친 슬래브', lean: '버림콘크리트', rubble: '잡석' };
export const WHY: Record<Why, string> = {
  none: '일람표에 없는 부호',
  thick: '두께를 모르는 부호',
  vague: '크기가 폭 × 길이인지 폭 × 두께인지 모르는 부호',
  twice: '일람표에 값이 둘인 부호',
  clash: '평면에 적은 두께가 일람표와 다른 부호',
  leak: '둘러싼 선이 닫히지 않은 칸의 부호',
  crossed: 'X 표시로 뚫린 데에 놓인 부호',
  edge: '칸이 아니라 보나 벽이나 기둥 위에 놓인 부호',
  twin: '한 자리에 다른 부호가 둘인 것',
  shape: '곁에 기초의 테두리가 없는 부호',
  sizes: '기초의 크기가 일람표와 다른 부호',
  many: '어느 것의 부호인지 하나로 정해지지 않는 것',
  lines: '곁에 줄기초의 두 줄이 없는 부호',
  wide: '두 줄의 폭이 일람표와 다른 부호',
  disc: '곁에 동그라미가 없는 말뚝의 부호',
  open: '두 줄의 끝이 닫히지 않아 길이를 모르는 줄기초',
};
const TABLE_WORDS = ['기초 · 슬래브 물량표', '부호', '크기(mm)', '개수', '넓이(m²)', '콘크리트(m³)', '거푸집(m²)', '철근(kg)', '합계', '버림콘크리트와 잡석 제외', '? 제외', '철근', '도면', '세지 않은 부호', '보 · 기둥', '한 층의 합', '말뚝의 길이의 합(m)', ...Object.values(KINDS)];

const sets = new WeakMap<DocState, SlabQty>();
/** 그 도면의 칸을 마지막으로 읽은 것: 보 · 기둥 물량이 칸마다의 두께를 여기서 얻는다 */
const readers = new WeakMap<DocState, SlabQty>();
/** 그 도면에서 값을 정한 적이 있는지: 처음 값으로만 본 것은 아니다(834차 — 두 판을 견줄 때 어느 쪽 설정이 있는지) */
export const knownSlab = (st: DocState): boolean => fileGet(KEY, st) !== undefined || [...st.doc.blocks].some(([k, b]) => /^\*(MODEL|PAPER)_SPACE/i.test(k) && b.entities.some((e) => !!e.xdata && !!readTableMark(e)));
export function slabOf(app: App, st: DocState): SlabQty {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new SlabQty(app, st)));
  s.refresh();
  return s;
}
slabSource.of = (app, st) => ((s) => (s.refresh(), s.cells))(readers.get(st) ?? slabOf(app, st));
slabSource.peek = (st) => readers.get(st)?.cells.sig ?? null;
lateLists.add(async (app, st): Promise<LateThing[]> => {
  const s = sets.get(st);
  if (!s?.tabled) return [];
  await app.ensureScene(st, MODEL_SPACE);
  if (s.late) s.load();
  return (await s.tableLate()) ? [{ text: uiText('도면과 다른 기초 · 슬래브 물량표'), fix: (ctx) => s.refit(ctx) }] : [];
});
