/**
 * 벽의 물량(WALLQTY — 816차)의 차례: 평면에서 벽을 종류(두께 · 도면층 · 해치 · 부호)마다 읽어 길이 · 넓이 · 부피와 벽돌 · 보드 · 스터드의 수를 표와 파일로 낸다. 셈은 edit/wallqty, 판은 wallqty-ui.ts
 * 이미 있는 것과 겹치지 않는 데: 평면 치수(PLANDIM)는 벽의 자리를 재고, 방 면적표(ROOMAREAS)는 방 안에서 본 벽면적을 낸다. 여기서는 벽 하나를 한 번만 세어 종류마다 더한다. AutoCAD에 같은 명령이 없어 모두 정한 것이다
 *  - 높이와 장수는 도면에 없다. 넣지 않은 것은 셈하지 않고 무엇이 모자란지 말한다
 *  - 창호표가 있으면 부호가 있는 문과 창의 높이는 거기서 읽는다(817차). 부호가 없거나 표에 없는 것은 넣은 값이고, 몇 곳인지 말한다
 *  - 모르는 것은 세지 않고 까닭과 함께 말한다: 켜로 나뉜 벽, 두 줄이 아닌 선, 굽은 벽, 문인지 창인지 모르는 자리
 *  - 도면은 표를 넣을 때만 바뀐다. 넣은 값은 표에 적어 둔다
 */
import { type Entity, MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { isBasisMark } from '../edit/basis/mark';
import type { ExtractResult } from '../edit/extract';
import { isAxisName, axesOf, type Ink } from '../edit/plandim/axes';
import { isPlanMark } from '../edit/plandim/mark';
import { fixed } from '../edit/points/frame';
import { heightsAt } from '../edit/finish/openings';
import { isWallName } from '../edit/hatch/doorways';
import { far } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import { isEditableTable } from '../edit/table/entity';
import { type Amount, type Group, type Kind, NO_MAKE, amountOf, groupsOf, isGap, kindOf, thickOf } from '../edit/wallqty/calc';
import { type Own, type WallCfg, WALL_APP, cfgOf, readTableMark, tableMark } from '../edit/wallqty/mark';
import { type Fault, type HoleKind, type Span, type WallRead, readWalls } from '../edit/wallqty/read';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { type LateThing, lateLists } from './drawnlate';
import { sheetWord } from './drawntext';
import type { Rect } from './endless';
import { fileGet, filePut } from './filekeep';
import { uiText } from './i18n-text';
import { inkOf } from './planink';
import { openingsFor } from './openread';
import { type LayerPick, guessWalls, layersOf } from './plandim';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';

export const KEY = 'opencad.wallqty.v1';
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
/** 표와 판의 줄 하나: 이름이 같은 종류들을 더한 것 */
export interface WallRow {
  key: string;
  /** 붙인 이름이나 도면에서 읽은 부호. 없으면 빈 글 */
  name: string;
  groups: Group[];
  /** 두께들(mm) */
  t: number[];
  sum: Amount;
  /** 모르는 자리가 있어 넓이와 장수가 이보다 많다 */
  least: boolean;
}
/** 기둥을 말하는 이름. 벽도 함께 말하면 벽이다 */
const isPostName = (n: string): boolean => /COLUMN|기둥|柱/i.test(n) || n.toUpperCase().split(/[^\p{L}]+/u).some((w) => /^COLS?$/.test(w));
const saysWall = (n: string): boolean => /WALL|벽|壁|墙|墻/i.test(n);
/** 기둥의 도면층인지 */
const saysPost = (x: { layer: string; names: readonly string[] }): boolean => ((l) => l.some(isPostName) && !l.some(saysWall))([...x.names, x.layer].map((n) => n.normalize('NFKC')));

/** 그 선이 기둥의 것인지: 도면층이나 블록의 이름이 기둥이고, 벽이나 축선은 아니다 */
export const isPost = (x: { layer: string; names: readonly string[] }): boolean => saysPost(x) && !isAxisName(x.layer);

export class WallQty {
  cfg: WallCfg;
  mm: number | null = null;
  read: WallRead | null = null;
  layers: LayerPick[] = [];
  groups: Group[] = [];
  rows: WallRow[] = [];
  faults: Fault[] = [];
  /** 읽은 평면의 글들: 방의 이름(전개도 — 819차) */
  labels: Ink['labels'] = [];
  /** 읽은 선들 모두: 벽마다의 객체와 홀로 선 기둥(IFC — 834차) */
  ink: Ink | null = null;
  /** 창호표에서 읽은 부호의 수와, 이 도면의 창호표인지 */
  sched = { n: 0, own: false };
  private gen = -1;
  private table: string | null = null;

  constructor(
    readonly app: App,
    readonly st: DocState,
    /** 여러 도면을 모을 때: 그 도면에 넣은 표가 없으면 따를 값 */
    or: WallCfg | null = null,
  ) {
    const own = this.placed();
    const kept = or ? undefined : fileGet(KEY, st);
    this.cfg = kept ? cfgOf(kept) : (own && readTableMark(own)) || (or ? { ...cfgOf(JSON.parse(JSON.stringify(or))), area: null, own: [], walls: null } : cfgOf(null));
  }
  /** 이 도면에 넣은 물량표 */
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
  set(to: Partial<WallCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    if (this.late || ['mm', 'area', 'walls', 'cut', 'plies', 'own', 'sched', 'given'].some((x) => x in to)) this.load();
    else this.count();
  }

  /** 도면을 읽고 센다. 모형의 그림이 없으면 거짓 */
  load(): boolean {
    const { app, st, cfg } = this;
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return false;
    this.gen = st.gen;
    this.mm = INSUNITS_NAMES[unitSettings(st.doc).insunits]?.mm ?? (cfg.mm || null);
    const all = inkOf(st.doc, picker, EVERY, this.k, (e) => isEditableTable(e) || isBasisMark(e) || isPlanMark(e), true);
    const a = cfg.area;
    const inside = (p: Vec2): boolean => !a || (p.x >= a[0] && p.y >= a[1] && p.x <= a[2] && p.y <= a[3]);
    const ink: Ink = { ...all, strokes: all.strokes.filter((s) => inside(s.a) && inside(s.b)), bends: all.bends.filter((b) => inside(b.a) && inside(b.b)), fills: all.fills.filter((f) => f.ring.every(inside)), labels: all.labels.filter((l) => inside(l.c)) };
    this.labels = ink.labels;
    this.ink = ink;
    // 기둥의 도면층은 고르지 않아도 기둥이다
    this.layers = layersOf(ink).filter((l) => !saysPost({ layer: l.key, names: [] }));
    const known = new Set(this.layers.map((l) => l.key));
    const picked = cfg.walls?.some((l) => known.has(l)) ? new Set(cfg.walls) : guessWalls(this.layers, ink);
    for (const l of this.layers) l.wall = picked.has(l.key);
    const on = new Set(axesOf(ink).flatMap((x) => x.on.filter((h) => h !== null)));
    this.read = readWalls(ink, (l) => picked.has(l), isPost, new Set(ink.strokes.filter((s) => s.on && on.has(s.on))), ![...picked].some(isWallName), { cut: cfg.cut, plies: cfg.plies, own: cfg.own.map((o) => ({ at: { x: o.x, y: o.y }, as: o.as })) });
    this.tell();
    const gaps = this.read?.spans.filter(isGap) ?? [];
    this.faults = [...(this.read?.faults ?? []), ...gaps.flatMap((s) => s.holes.flatMap((h): Fault[] => (h.kind === 'unsure' ? [{ why: 'bay', at: h.at, was: [h.u1 - h.u0] }] : [])))];
    this.groups = this.read ? groupsOf(this.read.spans.filter((s) => !gaps.includes(s))) : [];
    this.count();
    return true;
  }
  /** 문과 창마다 창호표의 높이를 단다. 문인지 창인지 모르는 자리는 부호가 말하면(SD1 · AW1) 그것으로 */
  private tell(): void {
    // 두께가 다른 벽 사이의 문은 어느 벽에도 들지 않지만 부호의 임자일 수 있다(819차)
    const holes = this.cfg.sched ? [...new Set([...(this.read?.spans.flatMap((s) => s.holes) ?? []), ...(this.read?.rooms.flatMap((r) => [...r.rim, ...r.spots].flatMap((e) => e.hole ?? [])) ?? [])])] : [];
    const { got, own } = this.cfg.sched ? openingsFor(this.st, this.cfg.given) : { got: null, own: false };
    this.sched = { n: got ? [...got.sizes.values()].filter((x) => x).length : 0, own };
    if (!got?.sizes.size) return;
    heightsAt(holes.map((h) => ({ a: h.ends[0], b: h.ends[1], w: h.u1 - h.u0 })), got, MODEL_SPACE, this.k).forEach((t, i) => {
      const h = holes[i]!;
      if (!t || h.kind === 'unsure' && !t.says) return;
      if (h.kind === 'unsure') h.kind = t.says!;
      h.told = { mark: t.mark, h: t.h };
    });
  }
  /** 창호표에서 높이를 읽은 문과 창과 트인 데의 수 */
  get scheduled(): number {
    return new Set(this.groups.flatMap((g) => (kindOf(this.cfg.kinds, g)?.off ? [] : g.spans.flatMap((s) => s.holes.filter((h) => h.told))))).size;
  }
  /** 창호표를 쓰는데 높이를 거기서 읽지 못해 넣은 값으로 뺀 문과 창들 */
  get typed(): { at: Vec2; span: Span }[] {
    return this.sched.n ? (['door', 'window'] as const).flatMap((k) => this.holes(k)).filter(({ at, span }) => !span.holes.find((h) => h.at === at)!.told) : [];
  }
  private count(): void {
    const { cfg } = this;
    const rows = new Map<string, WallRow>();
    this.groups.forEach((g, i) => {
      const own = kindOf(cfg.kinds, g);
      if (own?.off) return;
      const sum = times(amountOf(g.spans, { tall: own?.tall ?? cfg.tall, door: cfg.door, window: cfg.window }, own ?? NO_MAKE), cfg.times);
      const name = own?.name || g.mark;
      const key = own?.name ? `n${own.name}` : `g${i}`;
      const had = rows.get(key);
      if (!had) rows.set(key, { key, name, groups: [g], t: [thickOf(g)], sum, least: sum.unsure > 0 });
      else {
        had.groups.push(g);
        if (!had.t.some((t) => Math.abs(t - thickOf(g)) <= 1.5)) had.t.push(thickOf(g));
        had.sum = plus(had.sum, sum);
        had.least ||= sum.unsure > 0;
      }
    });
    this.rows = [...rows.values()];
  }
  /** 종류에 넣은 값을 바꾼다 */
  setKind(g: Group, to: Partial<Kind>): void {
    const had = kindOf(this.cfg.kinds, g);
    const now: Kind = { ...NO_MAKE, t: g.t, layer: g.layer, pat: g.pat, mark: g.mark, name: '', off: false, tall: null, ...had, ...to };
    this.set({ kinds: [...this.cfg.kinds.filter((k) => k !== had), now] });
  }
  /** 문인지 창인지 정한다. null이면 다시 모름으로 */
  settle(at: Vec2, as: Own | null): void {
    const rest = this.cfg.own.filter((o) => far(o, at) * this.k > 20);
    this.set({ own: as ? [...rest, { x: at.x, y: at.y, as }] : rest });
  }
  /** 문과 창의 자리들 */
  holes(kind: HoleKind): { at: Vec2; span: Span }[] {
    return this.groups.flatMap((g) => (kindOf(this.cfg.kinds, g)?.off ? [] : g.spans.flatMap((span) => span.holes.flatMap((h) => (h.kind === kind ? [{ at: h.at, span }] : [])))));
  }
  /** 세지 않기로 한 종류들 */
  get offs(): Group[] {
    return this.groups.filter((g) => kindOf(this.cfg.kinds, g)?.off);
  }

  // --- 표와 파일 ----------------------------------------------------------------------

  /** 줄의 이름: 붙인 이름, 부호, 없으면 두께와 도면층과 해치 */
  label(r: WallRow): string {
    const g = r.groups[0]!;
    return r.name || [`${fixed(r.t[0]!, 0)} mm`, g.layer, g.pat].filter(Boolean).join(' \u00b7 ');
  }
  sheet(word: (ko: string) => string): string[][] {
    return sheetOf([{ name: '', rows: this.rows.map((r) => ({ label: this.label(r), t: r.t, sum: r.sum, least: r.least })) }], word);
  }
  /** 종류마다의 줄 뒤에 벽 하나마다의 줄과 세지 않은 자리 */
  csv(word: (ko: string) => string): ExtractResult {
    const [columns, ...rows] = this.sheet(word) as [string[], ...string[][]];
    const wide = columns.length;
    const pad = (l: string[]): string[] => [...l, ...Array.from({ length: Math.max(0, wide - l.length) }, () => '')];
    const holes = (s: Span): string => (['door', 'window', 'open', 'unsure'] as const).flatMap((k) => ((l) => (l.length ? [`${word(HOLES[k])}: ${l.map((h) => fixed(h.u1 - h.u0, 0) + (h.told ? `\u00d7${fixed(h.told.h, 0)}(${h.told.mark})` : '')).join(' + ')}`] : []))(s.holes.filter((h) => h.kind === k))).join(' / ');
    return {
      columns: [...columns, word('비고')],
      rows: [
        ...rows.map((r) => [...pad(r), '']),
        ...this.rows.flatMap((r) => r.groups.flatMap((g) => g.spans).map((s, i) => [...pad([`${this.label(r)} #${i + 1}`, fixed(s.look.t, 0), fixed(s.long / 1000, 3)]), holes(s)])),
        ...this.faults.map((f) => [...pad([word(f.why === 'apart' ? '확인할 벽' : '세지 않음')]), `${word(WHY[f.why])}${f.was.length ? ` ${wasText(f)}` : ''}`]),
      ],
    };
  }
  private words = (): Promise<(ko: string) => string> => sheetWord(this.app, (w) => void (TABLE_WORDS.forEach(w), this.sheet(w)));
  private texts(word: (ko: string) => string): string[][] {
    const s = this.sheet(word);
    return [s[0]!.map((_, i) => (i ? '' : word('벽 물량표'))), ...s];
  }
  /** 자리를 물어 표를 넣는다 */
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.mm ? 250 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'WALLQTY', h, async (picked) => {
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
    if (ops.length) st.session.commit({ label: 'WALLQTY', ops: ops.map((o): EditOp => (o.kind === 'modify' && o.after.handle === t!.e.handle ? { ...o, after: { ...o.after, xdata: [...(o.after.xdata ?? []).filter((x) => x.app !== WALL_APP), tableMark(this.cfg)] } } : o)), group: ctx.group });
    this.gen = st.gen;
    return ops.length > 0;
  }
}

/** 도면 하나의 줄들. name = 도면의 이름(하나만 낼 때는 빈 글) */
export interface WallSheet {
  name: string;
  rows: { label: string; t: readonly number[]; sum: Amount; least: boolean }[];
}
/** 줄들을 글로: 첫 줄이 머리글, 마지막이 합계. 쓰지 않는 칸은 넣지 않는다 */
export function sheetOf(sheets: readonly WallSheet[], word: (ko: string) => string): string[][] {
  const all = sheets.flatMap((s) => s.rows);
  const many = sheets.length > 1;
  const [brick, board, stud] = [all.some((r) => r.sum.bricks !== null), all.some((r) => r.sum.boards), all.some((r) => r.sum.studs)];
  const num = (v: number | null, d: number, least = false): string => (v === null ? '?' : (least ? '\u2265 ' : '') + fixed(v, d));
  /** 합에서는 그 재료를 쓰는 줄에 모르는 자리가 있을 때만 장수가 「≥」다 */
  const less = (k: 'bricks' | 'boards' | 'studs', own?: boolean): boolean => own ?? all.some((r) => r.least && r.sum[k] !== null);
  const cells = (a: Amount, least: boolean, own?: boolean): string[] => [
    fixed(a.long / 1000, 2), num(a.area, 2, least), num(a.volume, 3, least),
    ...(brick ? [a.bricks === null ? '' : num(a.bricks, 0, less('bricks', own))] : []),
    ...(board ? [a.boards ? num(a.boards.area, 0, less('boards', own)) : '', a.boards ? num(a.boards.whole, 0, less('boards', own)) : ''] : []),
    ...(stud ? [a.studs ? num(a.studs.n, 0) : '', a.studs ? num(a.studs.run, 2, less('studs', own)) : '', a.studs ? num(a.studs.track, 2) : ''] : []),
  ];
  const sum = all.length ? all.slice(1).reduce((n, r) => plus(n, r.sum), all[0]!.sum) : null;
  const same = many ? byLabel(all) : [];
  return [
    [...(many ? [word('도면')] : []), word('벽의 종류'), word('두께(mm)'), word('길이(m)'), word('넓이(m²)'), word('부피(m³)'), ...(brick ? [word('벽돌 · 블록(장)')] : []), ...(board ? [word('보드: 넓이로(장)'), word('보드: 남는 것 버림(장)')] : []), ...(stud ? [word('스터드(개)'), word('스터드(m)'), word('러너(m)')] : [])],
    ...sheets.flatMap((s) => s.rows.map((r) => [...(many ? [s.name] : []), r.label, r.t.map((t) => fixed(t, 0)).join(' \u00b7 '), ...cells(r.sum, r.least, r.least)])),
    ...same.map((r) => [word('합계'), r.label, r.t.map((t) => fixed(t, 0)).join(' \u00b7 '), ...cells(r.sum, r.least, r.least)]),
    ...(sum ? [[...(many ? [word('합계')] : []), many ? '' : word('합계'), '', ...cells(sum, all.some((r) => r.least))]] : []),
  ];
}
/** 여러 도면에서 이름과 두께가 같은 줄을 더한 것 */
function byLabel(all: WallSheet['rows']): WallSheet['rows'] {
  const out: WallSheet['rows'] = [];
  for (const r of all) {
    const i = out.findIndex((x) => x.label === r.label && Math.abs(x.t[0]! - r.t[0]!) <= 1.5);
    if (i < 0) out.push({ ...r });
    else out[i] = { ...out[i]!, sum: plus(out[i]!.sum, r.sum), least: out[i]!.least || r.least };
  }
  return out;
}
const add = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : a + b);
/** 더하기. 장수는 쓰지 않는 종류를 건너뛰고, 넓이는 하나라도 모르면 모른다 */
export function plus(a: Amount, b: Amount): Amount {
  const either = (x: number | null, y: number | null): number | null => (x === null ? y : y === null ? x : x + y);
  return {
    long: a.long + b.long, n: a.n + b.n, area: add(a.area, b.area), volume: add(a.volume, b.volume), lack: [...new Set([...a.lack, ...b.lack])],
    doors: a.doors + b.doors, windows: a.windows + b.windows, opens: a.opens + b.opens, unsure: a.unsure + b.unsure,
    bricks: either(a.bricks, b.bricks),
    boards: a.boards && b.boards ? { area: a.boards.area + b.boards.area, whole: a.boards.whole + b.boards.whole } : (a.boards ?? b.boards),
    studs: a.studs && b.studs ? { n: a.studs.n + b.studs.n, run: add(a.studs.run, b.studs.run), track: a.studs.track + b.studs.track } : (a.studs ?? b.studs),
  };
}
/** 같은 층의 수만큼 */
function times(a: Amount, k: number): Amount {
  if (k === 1) return a;
  const by = (v: number | null): number | null => (v === null ? null : v * k);
  return { ...a, long: a.long * k, n: a.n * k, area: by(a.area), volume: by(a.volume), doors: a.doors * k, windows: a.windows * k, opens: a.opens * k, unsure: a.unsure * k, bricks: by(a.bricks), boards: a.boards && { area: a.boards.area * k, whole: a.boards.whole * k }, studs: a.studs && { n: a.studs.n * k, run: by(a.studs.run), track: a.studs.track * k } };
}
/** 옆문의 문짝이 벽 끝과 맞은편 벽 사이를 메운 자리(824차) */
export const LENT = '문인지 트인 데인지 모르는 자리(곁의 문의 문짝이 메움)';
export const HOLES: Record<HoleKind, string> = { door: '문', window: '창문', open: '트인 데', unsure: '모르는 자리' };
export const WHY: Record<Fault['why'], string> = {
  layers: '속에 나란한 줄이 더 있어 두께를 정할 수 없는 벽',
  between: '맞닿은 두 벽이 달라 어느 종류에 넣을지 모르는 문이나 창',
  lost: '벽 끝을 찾지 못해 빼지 않은 문',
  blob: '두께가 고르지 않아 다 읽지 못한 데(m²)',
  curve: '굽은 벽',
  single: '두 줄로 짝지어지지 않은 선(m)',
  hatch: '선이 없이 해치로만 그린 벽',
  wide: '문도 창도 없이 3 m보다 넓게 트여 벽으로 보지 않은 데(m)',
  steps: '벽의 도면층에 고르게 늘어선 줄(계단 · 무늬)',
  loner: '벽의 도면층에 홀로 선 기둥으로 본 것',
  apart: '다른 벽에 닿지 않아 가구일 수도 있는 벽(물량에 들어 있음)',
  bay: '기둥 사이에 두 줄만 그어 보인지 창인지 모르는 데(m)',
};
/** 그 자리의 크기를 짧은 글로 */
export function wasText({ why, was }: Fault): string {
  if (why === 'layers') return was.map((v) => fixed(v, 0)).join(' + ');
  if (why === 'steps') return `${was[0]} @ ${fixed(was[1]!, 0)}`;
  if (why === 'loner' || why === 'apart') return was.map((v) => fixed(v, 0)).join('\u00d7');
  if (why === 'blob' || why === 'curve') return fixed(was[0] ?? 0, 2);
  return was.length ? fixed(was[0]! / 1000, 2) : '';
}
const TABLE_WORDS = ['벽 물량표', '벽의 종류', '두께(mm)', '길이(m)', '넓이(m²)', '부피(m³)', '벽돌 · 블록(장)', '보드: 넓이로(장)', '보드: 남는 것 버림(장)', '스터드(개)', '스터드(m)', '러너(m)', '합계', '도면'];

const sets = new WeakMap<DocState, WallQty>();
/** 이 도면에서 벽을 센 적이 있는지: 어느 도면에서나 벽으로 짐작할 선은 있다(818차 — bill.ts) */
/** 정한 값(벽의 도면층 · 정한 문과 창)의 글: 이것으로 읽은 방이 옛것인지 안다(824차) */
export const wallsKept = (st: DocState): string => JSON.stringify(fileGet(KEY, st) ?? null);
export const knownWalls = (st: DocState): boolean => sets.has(st) || fileGet(KEY, st) !== undefined;
export function wallsOf(app: App, st: DocState): WallQty {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new WallQty(app, st)));
  if (s.late) s.load();
  return s;
}
lateLists.add(async (app, st): Promise<LateThing[]> => {
  const s = sets.get(st);
  if (!s?.tabled) return [];
  await app.ensureScene(st, MODEL_SPACE);
  if (s.late) s.load();
  return (await s.tableLate()) ? [{ text: uiText('도면과 다른 벽 물량표'), fix: (ctx) => s.refit(ctx) }] : [];
});
