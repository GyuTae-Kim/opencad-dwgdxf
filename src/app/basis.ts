/**
 * 면적 산출 근거(AREABASIS — 798차)의 목록과 도면에 넣기: 방 면적표(roomcmd.ts)의 방이나 고른 닫힌 도형을 네모와 세모로 나누고(edit/basis/split.ts), 적은 수로 셈해(sums.ts), 그림과 표를
 * 도면에 넣는다. 창은 basis-ui.ts, PDF는 basispdf.ts. AutoCAD에서 찾지 못한 기능이라 모두 정한 것이다.
 *  - 방은 방 면적표가 잰 그대로다: 막을 틈 · 벽 끝 · 안쪽 도형의 고르기를 따른다. 재지 못한 줄은 넣지 않는다
 *  - 고른 닫힌 도형이나 한 도면층의 닫힌 도형들도 된다(821차). 저를 가로지르거나 일부만 겹친 도형은 까닭을 말하고 셈하지 않는다(edit/basis/relate.ts)
 *  - 대지의 넓이는 넣은 수이거나 도면에서 고른 둘레의 넓이다(822차): 닫힌 도형이나 끝이 이어진 선. 도면을 고치면 따라 바뀌고, 셈하지 못하면 앞의 넓이로 두고 까닭을 말한다. 그 둘레는 근거를 낼 도형에서 뺀다
 *  - 도면에 넣은 것에는 확장 자료로 어느 방의 것인지와 그때 방의 모양을 적는다. 도면을 고치면 달라진 방을 말하고 그 방만 다시 그린다. 저장하고 다시 열어도 알아본다
 *  - 용도 · 층 · 나누는 선 · 자릿수는 이 브라우저에 그 파일의 것으로 남는다(filekeep.ts). 도면에는 넣은 그림과 표만 남는다
 */
import type { CadDocument, Entity, Layer, LineEntity, MTextEntity, XData } from '../core/model';
import { entityDefaults, tableKey } from '../core/model';
import { type Digits, type Entry, type Sheet, type Site, BASIS_WORDS, NO_SITE, basisCells, basisCsv, basisOf, basisSheet, digitsFor, mixedWalls, plainOf, told, wallGaps } from '../edit/basis/sums';
import { type Outline, crossesItself, relate, shared, slits } from '../edit/basis/relate';
import { type Plan, type Pt, type Seg4, type Shapes, type Split, isPlainPlan, partSize, plainPlan, splitRegion } from '../edit/basis/split';
import { type Figure, figureOf } from '../edit/basis/figure';
import { BASIS_APP, BASIS_KEEP } from '../edit/basis/mark';
import { isAside } from '../edit/elev/name';
import { dimensionBlockOps } from '../edit/dim/blockops';
import { createAlignedDimension } from '../edit/dim/create';
import { missingAppOps } from '../edit/editcmds2/appid';
import { chainsOf } from '../edit/express/exoffset';
import { type Piece, flattenPiece, pathSignedArea, pieceAt } from '../edit/geom/curve';
import { entityPath } from '../edit/geom/path';
import type { ExtractResult } from '../edit/extract';
import { STANDARD_LINETYPES, makeLinetype } from '../edit/linetypes';
import type { EditOp } from '../edit/session';
import type { XCell } from '../edit/util/xlsx';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { sheetWord } from './drawntext';
import { fileGet, filePut } from './filekeep';
import { uiFill, uiText } from './i18n-text';
import { unlockedOnly, validLayerName } from './layers';
import type { LateThing } from './drawnlate';
import { type RoomList, type Rooms, roomsOf } from './roomcmd';
import { THICK } from './roomrule';
import { lengthOf, unitsOf } from './rooms';
import { textsIn } from './roomtext';
import { placeTable, placedTable, refitOps, tableDiffers } from './sheettable';

/** 표의 열이 넘지 않을 폭(글자 높이의 배) */
const WIDE = 44;

export interface BasisSet {
  digits: Digits;
  method: Shapes | 'xy';
  layer: string;
  /** 번호 · 치수 · 나눈 선 · 높이를 저마다의 도면층에(821차) */
  apart: boolean;
  /** 대지의 넓이와 견줄 층들(821차) */
  site: Site;
}
/** 넣은 그림의 도면층의 갈래: 고른 이름 뒤에 붙는 말과 색 */
const PARTS = { line: ['나눈 선', 5], size: ['치수', 3], high: ['높이', 8], tag: ['번호', 30] } as const;
type PartKey = keyof typeof PARTS;
interface Own {
  use: string;
  floor: string;
  plan: Plan;
}
/** 근거를 낼 자리 하나 */
export interface Item extends Own {
  /** 방의 이름표(r:…)나 도형의 핸들(h:…) */
  key: string;
  no: number;
  name: string;
  loops: readonly (readonly Piece[])[];
  /** 잰 넓이(도면 단위의 제곱) */
  area: number;
  /** 바깥 고리를 두른 상자의 왼쪽 아래: 나누는 선은 여기서 잰다 */
  at: Pt;
  split: Split;
  entry: Entry;
  /** 막고 잰 자리들의 길이(도면 단위) */
  shut: number[];
  /** 고른 도형이면 그것과 거기서 빼는 것들의 핸들 */
  of: string[];
  /** 셈하지 않은 까닭(821차). 있으면 표와 그림에 넣지 않는다 */
  bad?: string;
  /** 도면에 넣은 그림과 견준 것. set = 방은 그대로이고 나누기나 자릿수가 다르다 */
  put: 'none' | 'same' | 'moved' | 'set';
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 80) : '');
const segs = (v: unknown): Seg4[] => (Array.isArray(v) ? v.filter((q): q is Seg4 => Array.isArray(q) && q.length === 4 && q.every(isNum)) : []);
function readOwn(v: unknown): Own {
  const o = (typeof v === 'object' && v ? v : {}) as Record<string, unknown>;
  return { use: text(o.use), floor: text(o.floor), plan: { way: o.way === 'h' || o.way === 'v' ? o.way : 'auto', angle: isNum(o.angle) ? o.angle : null, cuts: segs(o.cuts), bans: segs(o.bans) } };
}
const packOwn = ({ use, floor, plan: p }: Own): object => ({ ...(use ? { use } : {}), ...(floor ? { floor } : {}), ...(p.way === 'auto' ? {} : { way: p.way }), ...(p.angle === null ? {} : { angle: p.angle }), ...(p.cuts.length ? { cuts: p.cuts } : {}), ...(p.bans.length ? { bans: p.bans } : {}) });
const pick = <T>(v: unknown, of: readonly T[], or: T): T => of.find((x) => x === v) ?? or;

// --- 도면에 넣은 것 -----------------------------------------------------------------------

/** 도형의 모양을 견줄 열 수: 상자 · 넓이 · 귀의 수와, 귀와 원의 자리의 합들. 벽의 이은 점이 늘거나 고리의 첫 점이 달라져도 같다 */
export function shapeOf(split: Split, area: number): number[] {
  const pts = [...split.rings.flatMap((r) => r.pts), ...split.parts.flatMap((p) => ('c' in p ? [p.c, { x: p.c.x + p.r, y: p.c.y }] : []))];
  const box = pts.reduce((b, p) => [Math.min(b[0]!, p.x), Math.min(b[1]!, p.y), Math.max(b[2]!, p.x), Math.max(b[3]!, p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const sum = (f: (x: number, y: number) => number): number => pts.reduce((s, p) => s + f(p.x - box[0]!, p.y - box[1]!), 0);
  return [...box, area, pts.length, sum((x) => x), sum((_, y) => y), sum((x, y) => x * x + y * y), sum((x, y) => x * y)];
}
function sameShape(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const size = Math.max(b[2]! - b[0]!, b[3]! - b[1]!);
  const far = 1e-6 * size + 1e-11 * Math.max(Math.abs(b[0]!), Math.abs(b[1]!));
  const n = Math.max(1, b[5]!);
  return [far, far, far, far, 2 * far * size, 0, n * far, n * far, 2 * n * far * size, 2 * n * far * size].every((tol, i) => Math.abs(a[i]! - b[i]!) <= tol);
}
/** 짧은 지문 */
function printOf(s: string): string {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0;
  return h.toString(36);
}
interface Mark {
  kind: 'piece' | 'table';
  key: string;
  look: string;
  shape: number[];
  /** 고른 도형의 핸들들, 도면층으로 골랐으면 「*이름」(821차): 인쇄하기 전에 다시 견준다 */
  of: string[];
}
/** 핸들이 이보다 많으면 적지 않는다: 확장 자료는 객체 하나에 16 KB까지다 */
const MANY = 1000;
const markData = ({ kind, key, look, shape, of }: Mark): XData => ({ app: BASIS_APP, items: [...[kind, key, look, ...(of.length > MANY ? [] : of)].map((value) => ({ code: 1000, value })), ...shape.map((value) => ({ code: 1040, value }))] });
function readMark(e: Entity): Mark | null {
  const x = e.xdata?.find((d) => d.app === BASIS_APP);
  if (!x) return null;
  const [kind, key = '', look = '', ...of] = x.items.filter((i) => i.code === 1000).map((i) => String(i.value));
  return kind === 'piece' || kind === 'table' ? { kind, key, look, shape: x.items.flatMap((i) => (i.code === 1040 && typeof i.value === 'number' ? [i.value] : [])), of } : null;
}

export class AreaBasis {
  items: Item[] = [];
  set: BasisSet;
  /** 고른 도형 가운데 닫히지 않아 뺀 것과, 목록에서 재지 못해 뺀 줄 */
  skipped = 0;
  /** 다른 것과 꼭 겹쳐 하나만 셈한 도형의 수 */
  twins = 0;
  /** 대지로 고른 둘레를 지금 셈하지 못하는 까닭(822차) */
  landBad = '';
  private raw: ReturnType<AreaBasis['fromRooms']> = [];
  /** 적는 길이로 1 도면 단위가 얼마인지와 그 단위 */
  k = 1;
  unit = '';
  private readonly kept: Record<string, unknown>;

  constructor(
    readonly app: App,
    readonly st: DocState,
    private readonly rooms: Rooms,
    readonly l: RoomList,
    /** 고른 닫힌 도형들. 비면 방 면적표의 방 */
    public shapes: readonly string[],
    /** 도형들을 고른 도면층(821차): 읽을 때마다 그 도면층의 닫힌 도형을 다시 모은다 */
    readonly layer: string | null = null,
  ) {
    if (layer !== null) this.shapes = shapesOn(st, layer);
    const v = (fileGet(BASIS_KEEP, st) ?? {}) as { set?: Record<string, unknown>; items?: Record<string, unknown> };
    this.kept = typeof v.items === 'object' && v.items ? { ...v.items } : {};
    const s = typeof v.set === 'object' && v.set ? v.set : {};
    this.set = { digits: { len: pick(s.len, [1, 2, 3], 0), area: pick(s.area, [1, 2, 3, 4], 2), cutLen: pick(s.cutLen, ['round', 'floor'] as const, 'round'), cutArea: pick(s.cutArea, ['round', 'floor'] as const, 'round') }, method: pick(s.method, ['parts', 'trap', 'tri', 'xy'] as const, 'parts'), layer: text(s.layer) || uiText('면적산출'), apart: typeof s.apart === 'boolean' ? s.apart : !v.set, site: readSite(s.site) };
  }

  /** 고른 도형에서 냈는지(방 면적표의 방이 아니라) */
  get picked(): boolean {
    return this.shapes.length > 0 || this.layer !== null;
  }
  get space(): string {
    return this.picked ? this.st.space : this.l.space;
  }
  /** 셈한 것들. 까닭이 있어 셈하지 않은 도형은 뺀다 */
  get good(): Item[] {
    return this.items.filter((x) => !x.bad);
  }

  /** 자리들을 모아 다시 나누고 셈한다 */
  async load(): Promise<void> {
    const { st, l } = this;
    if (this.layer !== null) this.shapes = shapesOn(st, this.layer);
    if (!this.picked) await this.rooms.fresh(l);
    const u = this.picked ? unitsOf(st.units, l.unit, false) : this.rooms.units(l);
    [this.k, this.unit] = u.mm === null ? [1, u.abbr] : [u.mm / 1000, 'm'];
    this.relandNow();
    const raw = (this.raw = this.picked ? this.fromShapes() : this.fromRooms());
    // 길이가 모두 떨어지는 가장 적은 자릿수에서 시작한다
    if (!this.set.digits.len) this.set.digits.len = digitsFor(raw.filter((r) => !r.bad).flatMap(({ loops }) => splitRegion(loops, plainPlan(), 0.001 / this.k).parts.filter((p) => 'pts' in p).flatMap(partSize)).map((v) => v * this.k));
    const marks = this.marks();
    this.items = raw.map((r) => this.made(r, marks));
  }

  private fromRooms(): (Pick<Item, 'key' | 'no' | 'name' | 'loops' | 'area' | 'shut' | 'of' | 'bad'>)[] {
    const ok = this.l.rooms.map((r, i) => ({ r, no: i + 1 })).filter(({ r }) => r.state === 'ok');
    this.skipped = this.l.rooms.length - ok.length;
    return ok.map(({ r, no }) => ({ key: `r:${r.uid}`, no, name: r.name, loops: r.out ? r.loops : r.loops.slice(0, 1), area: r.a, shut: [...r.openings, ...r.jambs].map(lengthOf), of: [] }));
  }
  /** 적는 넓이의 끝자리의 반(도면 단위의 제곱): 이보다 덜 겹친 것은 겹치지 않은 것이다 */
  private get least(): number {
    return (0.5 * 10 ** -this.set.digits.area) / this.k ** 2;
  }
  /** 고리를 편 것과, 둥근 변을 펴며 넓이가 어긋났을 수 있는 만큼 */
  private outline(loop: readonly Piece[]): Outline {
    const rough = loop.flatMap((p) => (p.k === 'line' ? [p.a] : [0, 0.25, 0.5, 0.75].map((t) => pieceAt(p, t))));
    const long = rough.reduce((n, p, i) => ((q) => n + Math.hypot(q.x - p.x, q.y - p.y))(rough[(i + 1) % rough.length]!), 0);
    const tol = Math.max(3e-6 * long, (0.2 * this.least) / (long || 1));
    const pts = loop.flatMap((p) => flattenPiece(p, tol).map(({ x, y }) => ({ x, y })));
    return { ring: pts.filter((p, i) => ((q) => p.x !== q.x || p.y !== q.y)(pts[(i + 1) % pts.length]!)), off: loop.some((p) => p.k !== 'line') ? tol * long : 0 };
  }
  /** 도면에서 고른 대지의 둘레의 넓이(822차). 끝이 1 mm 안에서 이어진 선과 호도 한 둘레다. 다른 둘레 안에 든 것은 뺀다. 셈하지 못하면 까닭 */
  landOf(handles: readonly string[]): { area: string; of: string[] } | string {
    const { doc } = this.st;
    const list = handles.flatMap((h) => ((e) => (e && entityPath(e)?.pieces.length ? [e] : []))(doc.entityIndex.get(h)));
    if (!list.length || list.length < handles.length) return uiText(list.length ? '둘레가 아닌 것이 섞여 있거나 지워졌습니다' : '고른 둘레가 도면에 없습니다');
    const open = list.filter((e) => !entityPath(e)!.closed);
    const all: (Outline & { area: number })[] = [];
    for (const e of [...list.filter((x) => !open.includes(x)), ...(open.length ? chainsOf(open, 0.001 / this.k).map((c) => c.entity) : [])]) {
      const p = entityPath(e)!;
      const [a, b] = [pieceAt(p.pieces[0]!, 0), pieceAt(p.pieces.at(-1)!, 1)];
      const gap = p.closed ? 0 : Math.hypot(a.x - b.x, a.y - b.y) * this.k * 1000;
      if (gap > 1) return uiFill('둘레가 닫히지 않습니다. 두 끝이 {0} mm 떨어져 있습니다', String(Math.round(gap)));
      const line = this.outline(p.pieces);
      if (line.ring.length < 3) return uiText('둘레가 닫히지 않습니다');
      all.push({ ...line, area: Math.abs(pathSignedArea(p)) });
    }
    const { tops } = relate(all, this.least);
    if (tops.some((t) => t.why)) return uiText(tops.some((t) => t.why === 'self') ? '둘레가 저를 가로지릅니다' : '둘레들이 서로 일부만 겹쳤습니다');
    const { area: p, cutArea } = this.set.digits;
    const v = tops.reduce((n, t) => t.isles.reduce((m, i) => m - all[i]!.area, n + all[t.i]!.area), 0) * this.k ** 2 * 10 ** p;
    const area = told(BigInt(cutArea === 'round' ? Math.round(v) : Math.floor(v + 1e-6)), p);
    return plainOf(area) ? { area, of: list.map((e) => e.handle) } : uiText('둘레의 넓이가 0입니다');
  }
  /** 고른 둘레에서 넓이를 다시 받는다. 셈하지 못하면 앞의 넓이로 둔다 */
  private relandNow(): void {
    const { site } = this.set;
    const got = site.of?.length && this.unit === 'm' ? this.landOf(site.of) : null;
    this.landBad = typeof got === 'string' ? got : '';
    if (!got || typeof got === 'string' || got.area === site.area) return;
    this.set.site = { ...site, area: got.area };
    // 나중에 둘레를 셈하지 못하면 이것이 앞의 넓이다
    this.keep();
  }
  /** 근거를 낼 도형들: 대지로 고른 둘레는 뺀다. 그것만 골랐으면 그대로 낸다 */
  private get taken(): readonly string[] {
    const rest = this.shapes.filter((h) => !this.set.site.of?.includes(h));
    return rest.length ? rest : this.shapes;
  }
  /** 고른 도형: 다른 도형 안에 든 것은 그 도형에서 빼는 섬이다. 섬 안의 것은 다시 자리 하나다 */
  private fromShapes(): ReturnType<AreaBasis['fromRooms']> {
    const { doc } = this.st;
    const all = this.taken.flatMap((h) => {
      const e = doc.entityIndex.get(h);
      const p = e && entityPath(e);
      if (!p?.pieces.length) return [];
      const [a, b] = [pieceAt(p.pieces[0]!, 0), pieceAt(p.pieces.at(-1)!, 1)];
      const { ring, off } = this.outline(p.pieces);
      const area = Math.abs(pathSignedArea(p));
      const size = ring.reduce((m, q) => Math.max(m, Math.hypot(q.x - ring[0]!.x, q.y - ring[0]!.y)), 0);
      // 8자는 두 쪽이 지워져 넓이가 0일 수 있다
      return (p.closed || Math.hypot(a.x - b.x, a.y - b.y) <= 1e-6 * size) && ring.length > 2 && size > 0 && (area > 1e-9 * size * size || crossesItself(ring)) ? [{ h, loop: p.pieces, ring, off, area }] : [];
    });
    this.skipped = this.taken.length - all.length;
    const { tops, twins } = relate(all satisfies Outline[], this.least);
    this.twins = twins.length;
    const no = new Map(tops.map((t, i) => [t.i, i + 1]));
    /** 겹친 상대의 번호. 빼는 도형이면 그것을 품은 도형의 번호 */
    const numbers = (l: readonly number[]): string => [...new Set(l.flatMap((x) => no.get(x) ?? tops.flatMap((t, i) => (t.isles.includes(x) ? [i + 1] : []))))].sort((a, b) => a - b).join(', ');
    return tops.map(({ i, isles, why, by }, n) => {
      const s = all[i]!;
      const bad = why === 'self' ? uiText('둘레가 저를 가로질러 셈하지 않음') : why === 'over' ? uiFill('일부만 겹친 도형이 있어 셈하지 않음: {0}번', numbers(by)) : why === 'isle' ? uiText('빼는 도형들이 서로 일부만 겹쳐 셈하지 않음') : '';
      return { key: `h:${s.h}`, no: n + 1, name: '', loops: [s.loop, ...isles.map((k) => all[k]!.loop)], area: isles.reduce((m, k) => m - all[k]!.area, s.area), shut: [], of: [s.h, ...isles.map((k) => all[k]!.h)], ...(bad ? { bad } : {}) };
    });
  }

  private made(r: ReturnType<AreaBasis['fromRooms']>[number], marks: ReadonlyMap<string, { mark: Mark }>): Item {
    const { digits, method } = this.set;
    const own = readOwn(this.kept[r.key]);
    const at = r.loops[0]!.reduce((b, p) => [0, 0.25, 0.5, 0.75, 1].reduce((c, t) => ((q) => ({ x: Math.min(c.x, q.x), y: Math.min(c.y, q.y) }))(pieceAt(p, t)), b), { x: Infinity, y: Infinity });
    if (r.bad) return { ...r, ...own, at, split: { parts: [], cuts: [], rings: [], coarse: false, unused: 0, ok: true }, entry: { no: r.no, name: r.name, use: own.use, floor: own.floor, basis: { lines: [], rings: [], sum: 0n, real: 0n, thin: { n: 0, area: 0 } }, notes: [] }, put: marks.has(r.key) ? 'moved' : 'none' };
    const split = splitRegion(r.loops, own.plan, 10 ** -digits.len / this.k, method === 'xy' ? 'parts' : method);
    const basis = basisOf(split, r.area, this.k, digits, method);
    const notes = [
      ...(split.ok || method === 'xy' ? [] : [uiText('네모와 세모로 나눌 수 없어 좌표로 셈함')]),
      ...(basis.thin.n ? [uiFill('적으면 0이 되는 얇은 조각 {0}개를 뺌', String(basis.thin.n))] : []),
      ...(split.coarse ? [uiText('둥근 벽을 호로 어림함')] : []),
      ...(r.shut.length ? [`${uiText('막은 자리')}: ${r.shut.map((v) => `${told(BigInt(Math.round(v * this.k * 10 ** digits.len)), digits.len)}${this.unit && ` ${this.unit}`}`).join(' + ')}`] : []),
    ];
    const item: Item = { ...r, ...own, at, split, entry: { no: r.no, name: r.name, use: own.use, floor: own.floor, basis, notes }, put: 'none' };
    const was = marks.get(r.key)?.mark;
    if (was) item.put = !sameShape(was.shape, shapeOf(split, r.area)) ? 'moved' : was.look === this.look(item) ? 'same' : 'set';
    return item;
  }
  /** 고른 도형 하나의 모양을 길이의 자릿수마다. 셈하지 않는 도형이면 비어 있다 */
  shapeOfKey(key: string): number[][] {
    const u = unitsOf(this.st.units, this.l.unit, false);
    this.k = u.mm === null ? 1 : u.mm / 1000;
    const r = this.fromShapes().find((x) => x.key === key && !x.bad);
    return r ? [1, 2, 3].map((len) => shapeOf(splitRegion(r.loops, plainPlan(), 10 ** -len / this.k), r.area)) : [];
  }
  /** 방의 모양 말고 그림을 가르는 것 */
  private look = ({ no, plan, entry: { basis } }: Item): string => printOf(JSON.stringify([no, this.set.method, this.set.digits, isPlainPlan(plan) ? 0 : plan, basis.lines.length, String(basis.sum), ...(this.set.apart ? ['apart'] : [])]));

  // --- 고르기 -----------------------------------------------------------------------------

  private redo(only?: Item): void {
    const marks = this.marks();
    this.items = this.items.map((x) => (only && only.key !== x.key ? x : this.made(x, marks)));
  }
  /** 용도 · 층 · 나누는 법을 바꾼다 */
  change(x: Item, to: Partial<Own>): void {
    this.kept[x.key] = packOwn({ use: x.use, floor: x.floor, plan: x.plan, ...to });
    this.redo(x);
    this.keep();
  }
  setAll(to: Partial<Omit<BasisSet, 'digits'>> & { digits?: Partial<Digits> }): void {
    this.set = { ...this.set, ...to, digits: { ...this.set.digits, ...to.digits } };
    if (to.digits) this.relandNow();
    // 얼마나 겹쳐야 겹친 것인지는 넓이의 자릿수를 따른다
    if (this.picked && to.digits?.area) {
      this.raw = this.fromShapes();
      const marks = this.marks();
      this.items = this.raw.map((r) => this.made(r, marks));
    } else this.redo();
    this.keep();
  }
  private keep(): void {
    const { digits, method, layer, apart, site } = this.set;
    filePut(BASIS_KEEP, this.st, { set: { ...digits, method, layer, apart, ...(site.area ? { site } : {}) }, items: Object.fromEntries(Object.entries(this.kept).filter(([, v]) => Object.keys(v as object).length)) });
  }

  /** 줄을 옮긴다: 그 선 대신 p를 지나는 나란한 선으로 */
  moveCut(x: Item, i: number, p: Pt): void {
    const c = x.split.cuts[i]!;
    const [dx, dy] = [c.b.x - c.a.x, c.b.y - c.a.y];
    const t = ((p.x - c.a.x) * -dy + (p.y - c.a.y) * dx) / (dx * dx + dy * dy);
    const by = { x: -dy * t, y: dx * t };
    const plan = this.without(x, i);
    this.change(x, { plan: { ...plan, cuts: [...plan.cuts, this.seg(x, { x: c.a.x + by.x, y: c.a.y + by.y }, { x: c.b.x + by.x, y: c.b.y + by.y })] } });
  }
  /** 두 점을 이은 선으로 먼저 가른다 */
  addCut(x: Item, a: Pt, b: Pt): void {
    this.change(x, { plan: { ...x.plan, cuts: [...x.plan.cuts, this.seg(x, a, b)] } });
  }
  /** 그 선을 쓰지 않고 다시 나눈다: 양쪽이 한 조각이 될 수 있으면 합쳐진다 */
  dropCut(x: Item, i: number): void {
    this.change(x, { plan: this.without(x, i) });
  }
  private seg = (x: Item, a: Pt, b: Pt): Seg4 => [a.x - x.at.x, a.y - x.at.y, b.x - x.at.x, b.y - x.at.y];
  private without(x: Item, i: number): Plan {
    const c = x.split.cuts[i]!;
    if (c.kind !== 'own') return { ...x.plan, bans: [...x.plan.bans, this.seg(x, c.a, c.b)] };
    // 사람이 그은 선은 그은 차례대로 있고, 방을 가르지 못한 것은 cuts에 없다: 같은 줄에 놓인 것을 찾는다
    const s = this.seg(x, c.a, c.b);
    const l = Math.hypot(s[2] - s[0], s[3] - s[1]);
    const off = ([x0, y0, x1, y1]: Seg4): number => Math.max(...[[x0, y0], [x1, y1]].map(([px, py]) => Math.abs((s[2] - s[0]) * (py! - s[1]) - (s[3] - s[1]) * (px! - s[0])) / l));
    const best = x.plan.cuts.reduce((m, q, k) => (off(q) < off(x.plan.cuts[m]!) ? k : m), 0);
    return { ...x.plan, cuts: x.plan.cuts.filter((_, k) => k !== best) };
  }

  // --- 표와 그림 ---------------------------------------------------------------------------

  sheet = (word: (ko: string) => string, items?: readonly Item[]): Sheet => basisSheet((items ?? this.good).filter((x) => !x.bad).map((x) => x.entry), this.set.digits, this.unit, word, items ? NO_SITE : this.site);
  csv = (): ExtractResult => basisCsv(this.good.map((x) => x.entry), this.set.digits, this.unit, uiText, this.site);
  /** 엑셀의 칸들: 넓이와 합과 비율의 식이 살아 있다 */
  cells = (): XCell[][] => basisCells(this.good.map((x) => x.entry), this.set.digits, this.unit, uiText, this.site);
  /** 대지의 넓이는 m²로 넣는다: 도면의 단위를 모르면 견주지 않는다 */
  private get site(): Site {
    return this.unit === 'm' ? this.set.site : NO_SITE;
  }
  figure = (x: Item, h: number, taken?: Pt[][]): Figure => figureOf(x.split, x.entry.basis, x.no, this.set.digits.len, h, taken);
  /** 도면에서 그 방에 놓인 글의 자리들. 번호가 이름을 덮지 않게 비킨다 */
  private textsAt(x: Item): Pt[][] {
    const picker = this.rooms.picker(this.st, this.space, null);
    const pts = x.split.rings.flatMap((r) => r.pts);
    if (!picker || !pts.length) return [];
    const box = pts.reduce((b, p) => ({ minX: Math.min(b.minX, p.x), minY: Math.min(b.minY, p.y), maxX: Math.max(b.maxX, p.x), maxY: Math.max(b.maxY, p.y) }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
    return textsIn(this.st.doc, picker, box).flatMap((t) => (isAside(this.st.doc.entityIndex.get(t.top)) ? [] : [[...t.corners]]));
  }
  get height(): number {
    const own = this.good.map((x) => Math.sqrt(x.area)).sort((a, b) => a - b);
    return (this.picked ? (own[own.length >> 1] ?? 1) / 18 : this.rooms.textHeight(this.l)) * 0.8;
  }

  private said: { of: readonly Item[]; list: string[] } | null = null;
  /** 살필 것들. 목록이 그대로면 다시 셈하지 않는다 */
  notes(): string[] {
    if (this.said?.of !== this.items) this.said = { of: this.items, list: this.checks() };
    return this.said.list;
  }
  private checks(): string[] {
    const { digits } = this.set;
    const xy = this.set.method === 'xy';
    const good = this.good;
    const gaps = xy ? [] : good.flatMap((x) => (x.split.ok ? wallGaps(x.split, this.k, digits).map((g) => ({ x, g })) : []));
    const mixed = mixedWalls(good.map((x) => x.split.rings.find((r) => r.sign > 0)?.pts ?? []), this.unit === 'm' ? THICK / 1000 / this.k : 0);
    // 고른 도형은 겹치면 셈하지 않는다. 방 면적표의 방은 거기서 고르게 말만 한다
    const inside = this.picked ? [] : this.lapped(good);
    const slit = this.picked && this.unit === 'm' ? slits(good.map((x) => this.outline(x.loops[0]!).ring), 0.0005 / this.k, 0.03 / this.k) : [];
    const thin = xy || this.set.method !== 'parts' ? [] : good.filter((x) => x.entry.basis.lines.some((l) => l.part.kind === 'tri' && ((s) => Math.min(...s) < 0.02 * Math.max(...s))(partSize(l.part))));
    const lost = good.length < this.items.length;
    const unused = good.filter((x) => x.split.unused);
    const nos = (l: readonly Item[]): string => l.map((x) => x.no).join(', ');
    const first = gaps[0];
    return [
      ...(lost ? [uiFill('셈하지 않은 도형: {0}번. 합계에 들지 않습니다.', nos(this.items.filter((x) => x.bad)))] : []),
      ...(this.picked && this.taken.length < this.shapes.length ? [uiText('대지로 고른 둘레는 셈에서 뺐습니다.')] : []),
      ...(this.landBad ? [uiFill('대지로 고른 둘레를 지금 셈하지 못해 앞의 넓이로 두었습니다: {0}.', this.landBad)] : []),
      ...(this.twins ? [uiFill('같은 도형이 겹쳐 있어 하나만 셈한 것: {0}개', String(this.twins))] : []),
      ...(slit.length ? [uiFill('이웃한 도형 사이가 조금 벌어진 데가 {0}곳 있습니다({1}번과 {2}번: {3} mm).', String(slit.length), String(good[slit[0]![0]]!.no), String(good[slit[0]![1]]!.no), String(Math.round(slit[0]![2] * this.k * 1e4) / 10))] : []),
      ...(thin.length ? [uiFill('바늘처럼 얇은 세모가 있습니다: {0}번. 셈하는 법에서 사다리꼴도 쓰게 고르면 대개 사라집니다.', nos(thin))] : []),
      ...(this.skipped ? [uiFill(this.picked ? '닫힌 도형이 아닌 것 {0}개는 뺐습니다.' : '재지 못했거나 겹친 줄 {0}개는 뺐습니다.', String(this.skipped))] : []),
      ...(first ? [uiFill('벽 하나를 나눠 적은 치수의 합이 벽 길이와 다른 데가 {0}곳 있습니다({1}번: {2}). 길이의 자릿수를 늘리면 줄어듭니다.', String(gaps.length), String(first.x.no), `${first.g.parts.join(' + ')} ≠ ${first.g.wall}`)] : []),
      ...(mixed.length ? [uiFill('벽을 사이에 두고 잰 방과 같은 선을 함께 쓰는 방이 섞여 있습니다. 벽 안쪽과 벽 가운데를 섞어 재지 않았는지 보십시오: {0}번', nos(mixed.map((i) => good[i]!)))] : []),
      ...(inside.length ? [uiFill('다른 자리와 겹쳐 두 번 더해지는 방이 있습니다: {0}번', nos(inside))] : []),
      ...(unused.length ? [uiFill('그은 선이 방을 지나지 않아 쓰지 못했습니다: {0}번', nos(unused))] : []),
      ...(this.unit === '' ? [uiText('도면에 단위가 없어 도면 단위 그대로 적습니다. 방 면적표의 벽과 틈 설정에서 단위를 고를 수 있습니다.')] : []),
    ];
  }

  /** 다른 방과 겹친 방들: 섬을 뺀 두 방이 함께 가진 넓이로 안다 */
  private lapped(list: readonly Item[]): Item[] {
    const rings = list.map((x) => x.loops.map((l) => this.outline(l)));
    const boxes = rings.map(([r]) => r!.ring.reduce((b, p) => [Math.min(b[0]!, p.x), Math.min(b[1]!, p.y), Math.max(b[2]!, p.x), Math.max(b[3]!, p.y)], [Infinity, Infinity, -Infinity, -Infinity]));
    const hit = new Set<number>();
    const order = list.map((_, i) => i).sort((a, b) => boxes[a]![0]! - boxes[b]![0]!);
    order.forEach((i, at) => {
      for (let k = at + 1; k < order.length && boxes[order[k]!]![0]! < boxes[i]![2]!; k++) {
        const j = order[k]!;
        if (boxes[i]![1]! >= boxes[j]![3]! || boxes[j]![1]! >= boxes[i]![3]!) continue;
        const both = rings[i]!.reduce((n, p, a) => n + rings[j]!.reduce((m, q, b) => m + (a ? -1 : 1) * (b ? -1 : 1) * shared(p.ring, q.ring), 0), 0);
        if (both > this.least + rings[i]!.reduce((n, p) => n + p.off, 0) + rings[j]!.reduce((n, p) => n + p.off, 0)) (hit.add(i), hit.add(j));
      }
    });
    return list.filter((_, i) => hit.has(i));
  }

  // --- 도면에 넣기 --------------------------------------------------------------------------

  /** 이 목록의 표: 방 면적표의 표와 고른 도형들의 표는 서로 다른 표다 */
  private get tableKey(): string {
    return `표 ${this.layer !== null ? `*${this.layer}` : this.shapes.length ? printOf([...this.shapes].sort().join()) : '방'}`;
  }
  /** 도면에 남은, 이 목록에 없는 방의 그림들. 도형은 그때그때 고르는 것이라 고르지 않은 도형의 그림은 남은 것이 아니고, 도형이 지워진 것만이다(821차) */
  private lost(marks: ReadonlyMap<string, unknown>): string[] {
    const own = new Set(this.items.map((x) => x.key));
    return [...marks.keys()].filter((k) => (this.picked ? k.startsWith('h:') && !this.st.doc.entityIndex.has(k.slice(2)) : k.startsWith('r:') && !own.has(k)));
  }
  /** 도면에 넣은 그림들: 방마다 표지와 객체들 */
  private marks(): Map<string, { mark: Mark; list: Entity[] }> {
    const out = new Map<string, { mark: Mark; list: Entity[] }>();
    for (const e of this.st.doc.blocks.get(tableKey(this.space))?.entities ?? []) {
      const mark = e.xdata && readMark(e);
      if (!mark) continue;
      const key = mark.kind === 'table' ? `표 ${mark.key}` : mark.key;
      const own = out.get(key);
      if (own) own.list.push(e);
      else out.set(key, { mark, list: [e] });
    }
    return out;
  }
  private get table(): ReturnType<typeof placedTable> {
    return placedTable(this.st.doc, this.marks().get(this.tableKey)?.list.at(-1)?.handle);
  }
  /** 넣은 그림과 표가 지금과 다른지, 목록에 없는 방의 그림이 남았는지 */
  async late(): Promise<{ rooms: Item[]; lost: number; table: boolean }> {
    const { table } = this;
    const word = table ? await this.words() : uiText;
    return { rooms: this.items.filter((x) => x.put === 'moved' || x.put === 'set'), lost: this.lost(this.marks()).length, table: tableDiffers(this.st.doc, table, () => this.texts(word)) };
  }
  private words = (): Promise<(ko: string) => string> => sheetWord(this.app, (w) => (BASIS_WORDS.forEach(w), this.sheet(w)));
  private texts(word: (ko: string) => string): string[][] {
    const { columns, rows } = this.sheet(word);
    return [columns.map((_, i) => (i ? '' : word('면적 산출 근거'))), columns, ...rows];
  }

  /**
   * 고른 방들의 그림을 도면에 넣고, 앞서 넣은 것은 지운다. 넣은 표가 다르면 함께 맞춘다. 한 번에 되돌려진다.
   * all이면 목록에 없는 방의 그림도 지운다. 잠긴 도면층의 그림은 지우지 못해 그 방은 그대로 둔다
   */
  async draw(list: readonly Item[], all: boolean): Promise<{ n: number; held: number; hidden: boolean }> {
    const { app, st, space, set } = this;
    const { doc, session } = st;
    const word = this.table ? await this.words() : uiText;
    // 표의 말을 정하는 사이 도면을 닫거나 바꿨다
    if (app.active !== st) return { n: 0, held: 0, hidden: false };
    const marks = this.marks();
    const going = new Set([...list.map((x) => x.key), ...(all ? this.lost(marks) : [])]);
    const old = [...marks].filter(([k]) => going.has(k));
    const free = new Set(unlockedOnly(app, old.flatMap(([, m]) => m.list.map((e) => e.handle))));
    const held = new Set(old.filter(([, m]) => m.list.some((e) => !free.has(e.handle))).map(([k]) => k));
    const out = new Set(old.filter(([k]) => !held.has(k)).flatMap(([, m]) => m.list.map((e) => e.handle)));
    const ops: EditOp[] = [...missingAppOps(doc, [BASIS_APP], () => session.newHandle())];
    const layer = validLayerName(set.layer) === null ? set.layer.trim() : uiText('면적산출');
    let hidden = false;
    const drawn = list.filter((x) => !held.has(x.key) && !x.bad);
    /** 갈래마다의 도면층. 나누지 않으면 모두 하나다 */
    const layers = Object.fromEntries((Object.keys(PARTS) as PartKey[]).map((part) => {
      const name = set.apart ? `${layer}-${uiText(PARTS[part][0])}` : layer;
      const had = doc.layers.get(tableKey(name));
      hidden ||= !!had && (had.off || had.frozen);
      if (!had && drawn.length && !ops.some((o) => o.kind === 'layer' && o.key === tableKey(name))) ops.push({ kind: 'layer', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), flags: 0, color: { aci: set.apart ? PARTS[part][1] : 30 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
      return [part, had?.name ?? name];
    })) as Record<PartKey, string>;
    const own = doc.blocks.get(tableKey(space))!;
    for (let index = own.entities.length - 1; index >= 0; index--) if (out.has(own.entities[index]!.handle)) ops.push({ kind: 'remove', block: tableKey(space), entity: own.entities[index]!, index });
    const names = new Set<string>();
    const h = this.height;
    const dash = set.apart && drawn.length ? this.dashed(h, ops) : {};
    for (const x of drawn) {
      const mark = markData({ kind: 'piece', key: x.key, look: this.look(x), shape: shapeOf(x.split, x.area), of: x.of });
      const base = { ...entityDefaults(), ...(own.recordHandle ? { owner: own.recordHandle } : {}), ...(/^\*PAPER/i.test(space) ? { paperSpace: true } : {}), xdata: [mark] };
      for (const e of entitiesOf(doc, this.figure(x, h, this.textsAt(x)), base, layers, dash)) {
        if (e.type === 'DIMENSION') ops.push(...dimensionBlockOps(st, e, false, names));
        e.handle = session.newHandle();
        ops.push({ kind: 'add', block: tableKey(space), entity: e });
      }
    }
    const { table } = this;
    if (table && tableDiffers(doc, table, () => this.texts(word))) ops.push(...refitOps(app, st, table, this.texts(word), WIDE));
    if (ops.some((o) => o.kind !== 'layer' && o.kind !== 'appId')) session.commit({ label: 'AREABASIS', ops });
    this.redo();
    return { n: drawn.length, held: held.size, hidden };
  }
  /** 높이의 점선(821차): 도면에 DASHED가 있으면 그것, 없으면 더한다. 한 토막이 글자 높이의 1.5배로 보이게 */
  private dashed(h: number, ops: EditOp[]): object {
    const { doc, session } = this.st;
    const key = tableKey('DASHED');
    const had = doc.linetypes.get(key);
    const lt = had ?? makeLinetype(STANDARD_LINETYPES.find((l) => l.name === 'DASHED')!, session.newHandle(), Number(doc.header.get('$MEASUREMENT') ?? 1) === 1);
    if (!had) ops.push({ kind: 'linetype', key, before: null, after: lt });
    const all = Number(doc.header.get('$LTSCALE')) > 0 ? Number(doc.header.get('$LTSCALE')) : 1;
    return { linetype: lt.name, ltscale: lt.patternLength > 0 ? (1.5 * h) / lt.patternLength / all : 1 };
  }

  /** 이 목록의 넣은 그림을 모두 지운다. 표는 둔다 */
  erase(): number {
    const { st, space } = this;
    const marks = this.marks();
    const going = new Set([...this.items.map((x) => x.key), ...this.lost(marks)]);
    const all = [...marks].filter(([k]) => going.has(k)).flatMap(([, m]) => m.list.map((e) => e.handle));
    const free = new Set(unlockedOnly(this.app, all));
    const own = st.doc.blocks.get(tableKey(space))!.entities;
    const ops: EditOp[] = [];
    for (let index = own.length - 1; index >= 0; index--) if (free.has(own[index]!.handle)) ops.push({ kind: 'remove', block: tableKey(space), entity: own[index]!, index });
    if (ops.length) st.session.commit({ label: 'AREABASIS', ops });
    this.redo();
    return ops.length;
  }

  async insertTable(ctx: CommandContext): Promise<void> {
    const word = await this.words();
    const handle = await placeTable(this.app, this.st, ctx, 'AREABASIS', this.height / 0.8, async (picked) => {
      // 묻는 동안 도면이 바뀌었을 수 있다
      if (picked) await this.load();
      return this.app.active === this.st && !ctx.signal?.aborted && this.good.length ? this.texts(word) : null;
    }, { wide: WIDE, xdata: [markData({ kind: 'table', key: this.tableKey.slice(2), look: '', shape: [], of: this.layer !== null ? [`*${this.layer}`] : [...this.shapes] })] });
    if (handle) ctx.print(`방 ${this.good.length}곳의 면적 산출 근거 표를 넣었습니다.`);
  }
}
/** 그 공간의 한 도면층에 놓인 닫힌 도형들(821차). 앱이 넣은 그림은 뺀다 */
export function shapesOn(st: DocState, layer: string): string[] {
  return (st.doc.blocks.get(tableKey(st.space))?.entities ?? []).flatMap((e) => (tableKey(e.layer) === tableKey(layer) && CLOSED.has(e.type) && !isAside(e) && entityPath(e)?.closed ? [e.handle] : []));
}
const CLOSED: ReadonlySet<string> = new Set(['LWPOLYLINE', 'POLYLINE', 'CIRCLE', 'ELLIPSE', 'SPLINE']);
/** 닫힌 도형이 있는 도면층과 그 수. 많은 것부터 */
export function shapeLayers(st: DocState): { name: string; n: number }[] {
  const by = new Map<string, { name: string; n: number }>();
  for (const e of st.doc.blocks.get(tableKey(st.space))?.entities ?? []) if (CLOSED.has(e.type) && !isAside(e) && entityPath(e)?.closed) ((k) => ((v) => (v ? void v.n++ : void by.set(k, { name: st.doc.layers.get(k)?.name ?? e.layer, n: 1 })))(by.get(k)))(tableKey(e.layer));
  return [...by.values()].sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1));
}
function readSite(v: unknown): Site {
  const o = (typeof v === 'object' && v ? v : {}) as Record<string, unknown>;
  const area = typeof o.area === 'string' && plainOf(o.area) ? o.area : '';
  return { area, foot: typeof o.foot === 'string' ? o.foot.slice(0, 80) : null, out: Array.isArray(o.out) ? o.out.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 80)) : [], of: area && Array.isArray(o.of) ? o.of.filter((x): x is string => typeof x === 'string') : [] };
}

/** 그림을 도면의 객체로: 나눈 선은 선, 치수는 적은 글을 단 정렬 치수, 번호는 글. 따로 그어 준 높이는 점선이다(dash) */
function entitiesOf(doc: CadDocument, f: Figure, base: object, on: Record<PartKey, string>, dash: object): (LineEntity | MTextEntity | ReturnType<typeof createAlignedDimension>)[] {
  const v = (p: Pt) => ({ x: p.x, y: p.y, z: 0 });
  const style = ((s) => (typeof s === 'string' && doc.textStyles.has(tableKey(s)) ? s : 'Standard'))(doc.header.get('$TEXTSTYLE'));
  return [
    ...f.lines.map(({ a, b }) => ({ ...base, layer: on.line, type: 'LINE', start: v(a), end: v(b) }) as LineEntity),
    ...f.dims.map(({ a, b, text: t, h, below, bare }) => {
      const d = createAlignedDimension(doc, v(a), v(b), v(b), { text: t });
      // 치수보조선 없이 변 위에, 글은 선을 따라 그 위나 아래에. 크기는 도면의 치수 스타일이 아니라 이 그림의 것이다
      return { ...d, ...base, layer: bare ? on.high : on.size, ...(bare ? dash : {}), overrides: { 40: 1, 41: 0.5 * h, 73: 0, 74: 0, 75: 1, 76: 1, 77: below ? 4 : 1, 140: h, 147: 0.35 * h, 174: 1, 172: 1, 279: 2 } } as typeof d;
    }),
    ...f.notes.map(({ p, text: t, h, rot, tag }) => ({ ...base, layer: tag ? on.tag : on.size, type: 'MTEXT', insert: v(p), height: h, width: 0, attachment: 5, drawingDirection: 1, text: tag ? `\\L${t}\\l` : t, style, rotation: rot, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 }) as MTextEntity),
  ];
}

/** 넣은 그림과 표가 지금과 다르다고 하는 말 */
const LATE = '도면과 다른 면적 산출 근거. AREABASIS로 맞춥니다.';
/** 고른 도형에서 넣은 산출 근거가 지금의 도형과 다른지(821차). 도형의 핸들이 도면에 적혀 있어 어느 창에서 열어도 안다. 표는 용도와 자릿수를 이 브라우저가 기억할 때만 견준다 */
async function lateShapes(app: App, st: DocState): Promise<boolean> {
  const rooms = roomsOf(app);
  const seen = new Set<string>();
  for (const [name, b] of st.doc.blocks) {
    if (!/^\*(MODEL|PAPER)_SPACE/i.test(name)) continue;
    for (const e of b.entities) {
      const m = e.xdata && readMark(e);
      if (!m?.of.length || seen.has(`${m.kind}|${m.key}`)) continue;
      seen.add(`${m.kind}|${m.key}`);
      if (m.kind === 'piece') {
        if (!m.of.every((h) => st.doc.entityIndex.has(h))) return true;
        const list = new AreaBasis(app, st, rooms, rooms.list(st), m.of);
        // 둥근 벽을 어림한 점은 길이의 자릿수를 따른다: 넣을 때의 자릿수를 모르므로 셋 가운데 하나라도 같으면 같은 것이다
        if (!list.shapeOfKey(m.key).some((s) => sameShape(m.shape, s))) return true;
      } else if (fileGet(BASIS_KEEP, st) !== undefined && tableKey(st.space) === name) {
        const layer = m.of[0]!.startsWith('*') ? m.of[0]!.slice(1) : null;
        const list = new AreaBasis(app, st, rooms, rooms.list(st), layer === null ? m.of : [], layer);
        await list.load();
        if ((await list.late()).table) return true;
      }
    }
  }
  return false;
}

/** 인쇄하기 전에: 방 면적표의 방에서 넣은 산출 근거가 지금 도면과 다른지(804차). 이 창에서 방 면적표를 연 도면만: 방의 목록이 도면 파일에 없다 */
export async function lateBasis(app: App, st: DocState): Promise<LateThing[]> {
  if (await lateShapes(app, st)) return [{ text: uiText(LATE) }];
  const rooms = roomsOf(app);
  const l = rooms.known(st);
  if (!l?.looked || !l.rooms.length) return [];
  await app.ensureScene(st, l.space);
  const b = new AreaBasis(app, st, rooms, l, []);
  await b.load();
  const { rooms: list, table } = await b.late();
  const moved = list.filter((x) => x.put === 'moved').length;
  return moved || table ? [{ text: uiText(LATE) }] : [];
}
