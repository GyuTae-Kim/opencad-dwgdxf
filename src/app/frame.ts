/**
 * 보 · 기둥 물량(FRAMEQTY — 815차)의 차례: 구조 평면에서 부호와 그 두 줄 · 꼴을 읽고, 일람표에서 단면과 배근을 읽어, 부호마다의 콘크리트 · 거푸집 · 철근을 표와 파일로 낸다. 셈은 edit/frame, 판은 frame-ui.ts
 * 이미 있는 것과 겹치지 않는 데: 철근 일람표(REBAR)는 그린 철근을 세고, 여러 도면 점검(CHECKSET)은 일람표의 개수를 견준다. 여기서는 평면의 길이에 일람표의 단면을 곱한다. AutoCAD에 같은 명령이 없어 모두 정한 것이다
 *  - 모르는 것은 세지 않고 까닭과 함께 말한다: 일람표에 없는 부호, 두 줄이 없는 보, 하나로 정해지지 않는 부호. 짐작한 값을 합에 넣지 않는다
 *  - 도면은 표를 넣을 때만 바뀐다. 넣은 값은 표에 적어 둔다
 */
import { type CadDocument, type DimensionEntity, type Entity, MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { type Rect, SheetInk, type Word } from '../edit/batch/titleplane';
import type { ExtractResult } from '../edit/extract';
import { type FrameRow, type SideHow, rowsOf } from '../edit/frame/calc';
import { type FrameCfg, cfgOf, readTableMark, tableMark } from '../edit/frame/mark';
import { type Bad, type Beam, type Line, type PlanRead, type Ring, type Sign, areaOf, boxesOf, readPlan } from '../edit/frame/plan';
import type { CellRead } from '../edit/slab/cells';
import { type Tops, topsOf } from '../edit/slab/tops';
import { type Entry, type Schedule, readSchedules } from '../edit/frame/schedule';
import { type Kind, planMark, sameSize, sizeOf, sizeText } from '../edit/frame/words';
import { dimMeasurementOf } from '../edit/geom/dimmeasure';
import { fixed } from '../edit/points/frame';
import { isRebarOwn } from '../edit/rebar/mark';
import { kgSum } from '../edit/rebar/sheet';
import { cross, dot, far, sub } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import { isEditableTable } from '../edit/table/entity';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { type LateThing, lateLists } from './drawnlate';
import { sheetWord } from './drawntext';
import { fileGet, filePut } from './filekeep';
import { uiText } from './i18n-text';
import { plainText } from './inquiry';
import { nameOrder } from './nameorder';
import { inkOf } from './planink';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';

export const KEY = 'opencad.frame.v1';
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
export type Why = Bad | 'none' | 'size' | 'floor' | 'twice' | 'clash';
export interface Fault {
  name: string;
  why: Why;
  at: Vec2;
  /** 잰 폭이나 크기, 평면에 적은 단면 */
  was: string;
  h: string;
  /** 가리키는 자리(mm): 지시선의 끝이나 글의 가운데 */
  to: Vec2;
}
/** 평면에서 읽은 부호 하나: 도면 좌표의 자리와 글의 객체 */
interface Seen {
  name: string;
  kind: Kind;
  at: Vec2;
  h: string;
  sign: Sign;
}

/** 칸마다의 두께를 읽은 슬래브 물량(slab.ts가 채운다). 서로 부르는 두 모듈이라 여기서는 이름으로만 안다. sig = 읽은 칸들의 자 */
export interface SlabCells {
  sig: string;
  read: CellRead | null;
  thick: (cell: number) => number;
}
export const slabSource: { of: ((app: App, st: DocState) => SlabCells) | null; peek: ((st: DocState) => string | null) | null } = { of: null, peek: null };

export class FrameQty {
  cfg: FrameCfg;
  mm: number | null = null;
  plan: PlanRead | null = null;
  schedule: Schedule = { list: [], areas: [] };
  rows: FrameRow[] = [];
  faults: Fault[] = [];
  /** 일람표에 있는데 평면에 없는 부호 */
  unused: string[] = [];
  /** 부호마다의 셈을 찾은 부호 글 */
  seen: Seen[] = [];
  /** 일람표가 든 다른 열린 도면. null이면 이 도면 */
  from: DocState | null = null;
  /** 칸마다의 두께로 셈할 때: 보와 기둥마다 닿은 칸들과, 읽은 두께들(mm)과 칸의 수 */
  tops: Tops | null = null;
  bays: { n: number; t: number[] } = { n: 0, t: [] };
  private slabSig = '';
  private busy = false;
  private gen = -1;
  private fromGen = -1;
  private table: string | null = null;

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const kept = fileGet(KEY, st);
    const own = this.placed();
    this.cfg = kept ? cfgOf(kept) : (own && readTableMark(own)) || cfgOf(null);
  }
  /** 이 도면에 넣은 물량표 */
  private placed(): Entity | undefined {
    const t = this.table ? this.st.doc.entityIndex.get(this.table) : undefined;
    if (t) return t;
    for (const [space, b] of this.st.doc.blocks) if (/^\*(MODEL|PAPER)_SPACE/i.test(space)) for (const e of b.entities) if (e.xdata && readTableMark(e)) return ((this.table = e.handle), e);
    return undefined;
  }
  get late(): boolean {
    return this.old || this.thin;
  }
  private get old(): boolean {
    return this.gen !== this.st.gen || (!!this.from && this.fromGen !== this.from.gen);
  }
  /** 셈한 뒤에 슬래브의 칸이나 두께가 달라졌다 */
  private get thin(): boolean {
    return this.cfg.per && !!slabSource.peek && this.slabSig !== slabSource.peek(this.st);
  }
  /** 달라진 것만큼만 다시 센다. 슬래브 물량이 칸을 읽으며 부를 때는 읽은 평면을 그대로 준다 */
  refresh(): void {
    if (this.busy) return;
    if (this.old) this.load();
    else if (this.thin) this.count();
  }
  get k(): number {
    return this.mm ?? 1;
  }
  set(to: Partial<FrameCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    if ('mm' in to || 'area' in to || 'floor' in to) this.load();
    else this.count();
  }
  setFrom(st: DocState | null): void {
    this.from = st === this.st ? null : st;
    this.load();
  }

  /** 도면을 읽고 센다. 모형의 그림이 없으면 거짓 */
  load(): boolean {
    const { app, st, cfg } = this;
    const { doc } = st;
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return false;
    if (this.from && !app.docs.includes(this.from)) this.from = null;
    [this.gen, this.fromGen] = [st.gen, this.from?.gen ?? -1];
    const units = INSUNITS_NAMES[unitSettings(doc).insunits];
    this.mm = units?.mm ?? (cfg.mm || null);
    const { k } = this;
    // 다른 도면의 일람표를 써도, 이 도면에 있는 일람표의 칸은 평면의 부호가 아니다
    const mine = schedulesIn(doc);
    this.schedule = this.from ? schedulesIn(this.from.doc) : mine;
    const { areas } = mine;
    const out = (p: Vec2): boolean => areas.some((b) => p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY);
    const ink = inkOf(doc, picker, EVERY, k, (e) => isEditableTable(e) || isRebarOwn(e), true);
    const to = (p: Vec2): Vec2 => ({ x: p.x * k, y: p.y * k });
    const lines = ink.strokes.filter((s) => !out(s.a)).map((s): Line => ({ a: to(s.a), b: to(s.b), layer: s.layer, on: s.on?.join('/') ?? null }));
    const rings: Ring[] = [
      ...boxesOf(lines),
      ...ink.bends.filter((b) => b.full && !b.axes && !out(b.c)).map((b): Ring => ({ pts: Array.from({ length: 180 }, (_, i) => ((a) => ({ x: (b.c.x + b.r * Math.cos(a)) * k, y: (b.c.y + b.r * Math.sin(a)) * k }))((i * Math.PI) / 90)), round: true, layer: b.layer, on: b.on ? [b.on.join('/')] : [] })),
      ...ink.fills.filter((f) => !out(f.ring[0]!)).map((f): Ring => ({ pts: f.ring.map(to), round: isRound(f.ring), layer: f.layer, on: f.on ? [f.on.join('/')] : [] })),
    ];
    this.faults = [];
    this.seen = [];
    const marked = new Set<string>();
    const wants: { sign: Sign; kind: Kind; size: Entry['size'] }[] = [];
    const inch = isInch(doc);
    for (const l of ink.labels) {
      if (out(l.c) || (cfg.area && (l.c.x < cfg.area[0] || l.c.y < cfg.area[1] || l.c.x > cfg.area[2] || l.c.y > cfg.area[3]))) continue;
      const m = planMark((l.lines ?? [l.text]).join('\n'));
      if (!m) continue;
      const h = l.top ?? '';
      const fault = (why: Why, was = ''): void => void this.faults.push({ name: m.name, why, at: { x: l.c.x, y: l.c.y }, was, h, to: to(l.tips?.[0] ?? l.c) });
      const wrote = m.rest ? sizeOf(m.rest, inch) : null;
      const entry = this.entry(m.name);
      const sign: Sign = { id: this.seen.length, name: m.name, c: to(l.c), h: l.h * k, ring: l.corners.map(to), dir: dirOf(l.corners), tips: (l.tips ?? []).map(to), size: wrote };
      marked.add(m.name);
      if (typeof entry === 'string') {
        // 일람표에 없어도 평면에 단면을 적었으면 그것으로. 배근은 모른다
        if (entry !== 'none' || !wrote) {
          fault(entry);
          continue;
        }
        this.wrote.set(m.name, wrote);
      } else if (!entry.size) {
        fault('size');
        continue;
      } else if (wrote && !sameSize(wrote, entry.size)) {
        fault('clash', sizeText(wrote));
        continue;
      }
      const size = typeof entry === 'string' ? wrote : entry.size;
      if (m.kind === 'beam' && size && 'dia' in size) {
        fault('size');
        continue;
      }
      this.seen.push({ name: m.name, kind: m.kind, at: { x: l.c.x, y: l.c.y }, h, sign });
      wants.push({ sign, kind: m.kind, size });
    }
    this.plan = readPlan(wants, lines, rings, [...new Set(this.schedule.list.flatMap((e) => (e.kind === 'beam' && e.size && !('dia' in e.size) ? [e.size.b] : [])))]);
    for (const b of this.plan.bad) ((s) => this.faults.push({ name: s.name, why: b.why, at: { x: b.at.x / k, y: b.at.y / k }, was: b.was, h: s.h, to: s.sign.tips[0] ?? s.sign.c }))(this.seen[b.sign]!);
    // 모르는 부호가 곁에 적힌 두 줄은 이미 말했다
    this.plan.gaps = this.plan.gaps.filter((g) => !this.faults.some((f) => ((p) => Math.abs(dot(g.u, p)) < g.long / 2 && Math.abs(cross(g.u, p)) < g.b / 2 + 800)(sub(f.to, g.at))));
    this.unused = [...new Set(this.schedule.list.map((e) => e.name))].filter((n) => !marked.has(n) && typeof this.entry(n) !== 'string').sort(nameOrder);
    this.count();
    return true;
  }
  /** 평면에 단면을 적은, 일람표에 없는 부호 */
  private readonly wrote = new Map<string, NonNullable<Entry['size']>>();

  /** 그 부호의 일람표. 층이 갈리면 이 평면의 층의 것. 없거나 고를 수 없으면 까닭 */
  entry(name: string): Entry | 'none' | 'floor' | 'twice' {
    const { floor } = this.cfg;
    const all = this.schedule.list.filter((e) => e.name === name);
    if (!all.length) return 'none';
    const fit = all.filter((e) => !e.floors || (floor !== null && e.floors.some(([a, b]) => floor >= a && floor <= b)));
    const list = floor === null && all.some((e) => e.floors) ? all : fit;
    if (!list.length) return 'floor';
    const bars = (e: Entry): string => JSON.stringify([e.top, e.bottom, e.main, e.tie, e.web]);
    const same = (a: Entry, b: Entry): boolean => (a.size && b.size ? sameSize(a.size, b.size) : a.size === b.size) && bars(a) === bars(b);
    if (list.some((e) => !same(e, list[0]!))) return list.some((e) => e.floors) && floor === null ? 'floor' : 'twice';
    return list[0]!.twice ? 'twice' : list[0]!;
  }
  /** 이 보의 슬래브가 닿는 옆: 사람이 정한 것이 먼저다 */
  sideOf(b: Beam): SideHow {
    return this.cfg.own[this.seen[b.sign]?.h ?? ''] ?? this.cfg.sides;
  }
  private count(): void {
    const { plan, cfg } = this;
    if (!plan) return;
    this.tops = null;
    this.bays = { n: 0, t: [] };
    if (cfg.per && slabSource.of) {
      this.busy = true;
      try {
        const slab = slabSource.of(this.app, this.st);
        this.slabSig = slab.sig;
        const n = slab.read?.cells.length ?? 0;
        this.bays = { n, t: [...new Set(Array.from({ length: n }, (_, i) => slab.thick(i)))].sort((a, b) => a - b) };
        this.tops = topsOf(plan, slab.read ?? { cells: [], bad: [], bare: [], opens: [], others: [] }, slab.thick, cfg.slab, (b) => this.sideOf(b));
      } finally {
        this.busy = false;
      }
    }
    const known = (name: string): Entry | null => {
      const e = this.entry(name);
      if (typeof e !== 'string') return e;
      const size = this.wrote.get(name);
      return size ? { name, kind: 'dia' in size ? 'column' : 'beam', floors: null, size, top: {}, bottom: {}, main: {}, web: {}, tie: {}, unread: [], twice: false, box: { minX: 0, minY: 0, maxX: 0, maxY: 0 }, on: new Set() } : null;
    };
    this.rows = rowsOf(plan, known, cfg, (sign) => cfg.own[this.seen[sign]?.h ?? ''], this.tops).sort((a, b) => (a.kind === b.kind ? nameOrder(a.name, b.name) : a.kind === 'beam' ? -1 : 1));
  }
  /** 줄의 객체들: 부호 글과 보의 두 줄이나 기둥의 꼴 */
  handles(r: FrameRow): string[] {
    const { plan, seen } = this;
    return [...new Set([...r.beams.flatMap((i) => [seen[plan!.beams[i]!.sign]!.h]), ...r.columns.flatMap((i) => ((c) => [seen[c.sign]!.h, ...c.on.map(topOf)])(plan!.columns[i]!))])].filter((h) => this.st.doc.entityIndex.has(h));
  }

  // --- 표와 파일 ----------------------------------------------------------------------

  /** 지름마다의 합 */
  steel(): { bar: string; d: number; pieces: number; run: number; kg: number }[] {
    const by = new Map<string, { bar: string; d: number; pieces: number; run: number; kg: number }>();
    for (const r of this.rows) for (const s of r.steel) ((x) => (x ? void ([x.pieces, x.run, x.kg] = [x.pieces + s.pieces, x.run + s.run, kgSum([x.kg, s.kg])]) : void by.set(s.bar, { ...s })))(by.get(s.bar));
    return [...by.values()].sort((a, b) => a.d - b.d || (a.bar < b.bar ? -1 : 1));
  }
  total(): { concrete: number; form: number; kg: number; open: boolean } {
    const { rows } = this;
    return { concrete: rows.reduce((n, r) => n + r.concrete, 0), form: rows.reduce((n, r) => n + r.form, 0), kg: kgSum(rows.map((r) => r.kg)), open: rows.some((r) => r.kg === null) };
  }
  sheet(word: (ko: string) => string): string[][] {
    const t = this.total();
    const left = this.faults.length;
    return [
      [word('부호'), word('단면(mm)'), word('개수'), word('길이의 합(m)'), word('콘크리트(m³)'), word('거푸집(m²)'), word('철근(kg)')],
      ...this.rows.map((r) => [r.name, sizeText(r.size), String(r.n), fixed(r.run, 3), fixed(r.concrete, 3), fixed(r.form, 2), r.kg === null ? '?' : fixed(r.kg, 2)]),
      [word('합계'), '', String(this.rows.reduce((n, r) => n + r.n, 0)), '', fixed(t.concrete, 3), fixed(t.form, 2), fixed(t.kg, 2) + (t.open ? ` (${word('? 제외')})` : '')],
      ...this.steel().map((s) => [`${word('철근')} ${s.bar}`, '', String(s.pieces), fixed(s.run, 2), '', '', fixed(s.kg, 2)]),
      ...(left ? [[`${word('세지 않은 부호')}: ${[...new Set(this.faults.map((f) => f.name))].join(', ')}`, '', String(left), '', '', '', '']] : []),
    ];
  }
  /** 물량과 철근의 가닥을 한 파일로 */
  csv(word: (ko: string) => string): ExtractResult {
    const roles = { top: '상부근', bottom: '하부근', main: '주근', web: '표피근', tie: '늑근 · 띠철근' } as const;
    const columns = ['부호', '단면(mm)', '항목', '개수', '한 가닥의 길이(mm)', '길이의 합(m)', '심에서 심까지의 합(m)', '콘크리트(m³)', '거푸집(m²)', '철근(kg)'].map(word);
    return {
      columns,
      rows: [
        ...this.rows.flatMap((r) => [
          [r.name, sizeText(r.size), word(r.kind === 'beam' ? '보' : '기둥'), String(r.n), '', fixed(r.run, 3), fixed(r.axis, 3), fixed(r.concrete, 3), fixed(r.form, 2), r.kg === null ? '?' : fixed(r.kg, 2)],
          ...(r.bars ?? []).map((b) => [r.name, `${b.grade}${b.d}`, word(roles[b.role]), String(b.n), fixed(b.long, 0), fixed((b.n * b.long) / 1000, 2), '', '', '', '']),
        ]),
        ...this.faults.map((f) => [f.name, f.was, word(WHY[f.why]), '', '', '', '', '', '', '']),
        ...this.unused.map((n) => [n, '', word('일람표에만 있고 평면에 없음'), '', '', '', '', '', '', '']),
      ],
    };
  }
  private words = (): Promise<(ko: string) => string> => sheetWord(this.app, (w) => void (TABLE_WORDS.forEach(w), this.sheet(w)));
  private texts(word: (ko: string) => string): string[][] {
    const s = this.sheet(word);
    return [s[0]!.map((_, i) => (i ? '' : word('보 · 기둥 물량표'))), ...s];
  }
  /** 자리를 물어 표를 넣는다 */
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.mm ? 250 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'FRAMEQTY', h, async (picked) => {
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
    if (ops.length) st.session.commit({ label: 'FRAMEQTY', ops: ops.map((o): EditOp => (o.kind === 'modify' && o.after.handle === t!.e.handle ? { ...o, after: { ...o.after, xdata: [...(o.after.xdata ?? []).filter((x) => x.app !== 'OPENCAD_FRAME'), tableMark(this.cfg)] } } : o)), group: ctx.group });
    this.gen = st.gen;
    return ops.length > 0;
  }
}
export const WHY: Record<Why, string> = {
  none: '일람표에 없는 부호',
  size: '일람표에서 단면을 읽지 못한 부호',
  floor: '층마다 단면이 달라 이 평면의 층을 정해야 하는 부호',
  twice: '일람표에 값이 둘인 부호',
  clash: '평면에 적은 단면이 일람표와 다른 부호',
  lines: '곁에 보의 두 줄이 없는 부호',
  wide: '두 줄의 폭이 일람표와 다른 부호',
  many: '어느 것의 부호인지 하나로 정해지지 않는 것',
  open: '두 줄이 받치는 데에 닿지 않아 끝을 모르는 보',
  shape: '곁에 기둥의 꼴이 없는 부호',
  sizes: '기둥의 크기가 일람표와 다른 부호',
  twin: '한 자리에 다른 부호가 둘인 것',
};
const TABLE_WORDS = ['보 · 기둥 물량표', '부호', '단면(mm)', '개수', '길이의 합(m)', '콘크리트(m³)', '거푸집(m²)', '철근(kg)', '합계', '? 제외', '철근', '세지 않은 부호'];
/** 블록 안까지의 길(「맨 위/안쪽」)에서 고를 수 있는 맨 위의 것 */
export const topOf = (path: string): string => path.split('/')[0]!;
const isInch = (doc: CadDocument): boolean => [1, 2].includes(unitSettings(doc).insunits);
/** 글의 방향: 상자의 아래 변 */
const dirOf = (c: readonly Vec2[]): number => (c.length > 1 ? Math.atan2(c[1]!.y - c[0]!.y, c[1]!.x - c[0]!.x) : 0);
function isRound(ring: readonly Vec2[]): boolean {
  if (ring.length < 24) return false;
  const c = ring.reduce((m, p) => ({ x: m.x + p.x / ring.length, y: m.y + p.y / ring.length }), { x: 0, y: 0 });
  const r = Math.sqrt(areaOf(ring) / Math.PI);
  return ring.every((p) => Math.abs(far(p, c) - r) < 0.02 * r);
}
/** 도면의 일람표들. 모형에 없으면 배치에서 */
export function schedulesIn(doc: CadDocument): Schedule {
  for (const [space, b] of [...doc.blocks].sort(([a], [z]) => +(z === MODEL_SPACE) - +(a === MODEL_SPACE))) {
    if (!/^\*(MODEL|PAPER)_SPACE/i.test(space) || !b.entities.length) continue;
    const ink = new SheetInk(doc, space, new Map());
    // 앱이 넣은 물량표도 부호와 단면이 있는 표다: 일람표로 읽지 않는다
    const mine = new Set(b.entities.flatMap((e) => (e.xdata && readTableMark(e) ? [e.handle] : [])));
    const words = ink.words.filter((w) => !mine.has(w.top));
    if (!words.length) continue;
    const got = readSchedules([...words, ...b.entities.flatMap((e) => (e.type === 'DIMENSION' ? dimWord(e, doc) : []))], ink.segments(), isInch(doc));
    if (got.list.length) return space === MODEL_SPACE ? got : { ...got, areas: [] };
  }
  return { list: [], areas: [] };
}
/** 단면 그림의 치수를 글처럼 */
function dimWord(d: DimensionEntity, doc: CadDocument): Word[] {
  const wrote = d.text ? plainText(d.text).trim() : '';
  const text = wrote && wrote !== '<>' ? wrote : String(Math.round(dimMeasurementOf(d, doc)));
  const turn = (d.dimType & 7) === 1 ? Math.atan2(d.defPoint3.y - d.defPoint2.y, d.defPoint3.x - d.defPoint2.x) : d.rotation;
  const h = 1e-6 + Math.hypot(d.defPoint3.x - d.defPoint2.x, d.defPoint3.y - d.defPoint2.y) / 20;
  return /^\d{2,4}$/.test(text) ? [{ at: d.handle, text, slot: { kind: 'text', mode: 'text', src: text } as Word['slot'], x: d.textMid.x, y: d.textMid.y, h, dir: turn, first: 0, w: h, left: -h / 2, locked: false, top: d.handle, home: '' }] : [];
}
export type { FrameRow, SideHow };

const sets = new WeakMap<DocState, FrameQty>();
/** 그 도면에서 값을 정한 적이 있는지: 처음 값으로만 본 것은 아니다(834차 — 두 판을 견줄 때 어느 쪽 설정이 있는지) */
export const knownFrame = (st: DocState): boolean => fileGet(KEY, st) !== undefined || [...st.doc.blocks].some(([k, b]) => /^\*(MODEL|PAPER)_SPACE/i.test(k) && b.entities.some((e) => !!e.xdata && !!readTableMark(e)));
export function frameOf(app: App, st: DocState): FrameQty {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new FrameQty(app, st)));
  s.refresh();
  return s;
}
lateLists.add(async (app, st): Promise<LateThing[]> => {
  const s = sets.get(st);
  if (!s?.tabled) return [];
  await app.ensureScene(st, MODEL_SPACE);
  if (s.late) s.load();
  return (await s.tableLate()) ? [{ text: uiText('도면과 다른 보 · 기둥 물량표'), fix: (ctx) => s.refit(ctx) }] : [];
});
