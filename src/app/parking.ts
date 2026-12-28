/**
 * 주차 구획 넣기와 세기(PARKING — 810차)의 차례: 선을 따라 놓거나 두른 자리에 채우고, 번호를 매기고, 종류마다 세고, 넣은 값과 견준다. 셈은 edit/parking, 판은 parking-ui.ts.
 * AutoCAD에는 주차 구획의 명령이 없다. Autodesk Vehicle Tracking(따로 파는 제품)과 Vectorworks의 「Parking Along Path」가 선을 따라 놓고 번호를 매기는 것을 보고 갈래를 정했고, 규칙은 모두 정한 것이다
 *  - 구획의 크기 · 차로의 폭 · 회전 반지름은 사용자가 넣는다. 앱은 법의 기준값을 적지 않고, 어느 규정에 맞는지 말하지 않는다
 *  - 구획 하나가 블록 참조 하나다: 번호는 보이는 속성, 종류 · 층 · 구역은 숨긴 속성. 어느 줄의 것인지는 확장 자료에 적어, 저장하고 다시 연 뒤에도 줄 전체를 다시 놓는다
 *  - 이미 그려진 도면의 구획은 선에서 읽어(edit/parking/find.ts) 함께 센다. 도면은 고치지 않는다
 *  - 이미 있는 것과 겹치지 않는 데: 배열은 걸리는 자리를 모르고 베낀 글이 모두 같고, TCOUNT는 번호를 다시 적기만 하고, COUNT는 블록을 이름으로만 센다
 */
import { type AttribEntity, type BlockDef, type Entity, type InsertEntity, MODEL_SPACE, type Vec2, entityDefaults, tableKey } from '../core/model';
import { maxOf, pushAll } from '../core/arrays';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { missingAppOps } from '../edit/editcmds2/appid';
import type { ExtractResult } from '../edit/extract';
import { flattenPiece, pieceSize } from '../edit/geom/curve';
import { edgePieces } from '../edit/geom/edges';
import { isWallName } from '../edit/hatch/doorways';
import { legendsIn } from '../edit/legend';
import { type Bay, Lot, type Seg, type TurnNote, driveAlong } from '../edit/parking/check';
import { type Seat, alongArc, arcStep, rowFrom, seated } from '../edit/parking/bend';
import { type FillRules, type Put, type Rules, type Things, alongLine, edgesOf, fillArea } from '../edit/parking/fill';
import { type Drawn, type FoundStalls, findStalls, inQuad } from '../edit/parking/find';
import { type BayMark, PARK_APP, TAGS, attrOf, isParkMark, numberText, parkMark, readParkMark } from '../edit/parking/mark';
import { type Kind, type Shape, type Side, aisleOf, shapeOf, stepOf } from '../edit/parking/row';
import type { Ink } from '../edit/plandim/axes';
import type { EditOp } from '../edit/session';
import { packLw } from '../core/lwpoly';
import { planView } from '../edit/dim/viewlink';
import { vpScale } from '../edit/viewtools/vpsync';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { type LateThing, lateLists } from './drawnlate';
import { currentProps } from './draw';
import { sheetWord } from './drawntext';
import type { Rect } from './endless';
import { fileGet, filePut } from './filekeep';
import { uiText } from './i18n-text';
import { nameOrder } from './nameorder';
import { layoutViewports } from './paperinfo';
import { inkOf } from './planink';
import { newUid } from './roomkeep';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';

const KEY = 'opencad.parking.v1';
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
const TAU = Math.PI * 2;

export interface KindRow extends Kind {
  /** 놓을 때 앞에서부터 이 종류로 놓을 수. 첫 줄의 종류는 나머지 모두다 */
  n: number;
}
export interface ParkCfg {
  kinds: KindRow[];
  angle: number;
  lean: 1 | -1;
  aisle: number;
  clear: number;
  back: boolean;
  /** 선의 양쪽에 놓는다 */
  both: boolean;
  double: boolean;
  cross: FillRules['cross'];
  /** 채울 때의 방향: 긴 변이나 기둥의 줄을 따라 많은 쪽, 또는 두 점으로 고르기 */
  pickTurn: boolean;
  floor: string;
  zone: string;
  /** 번호의 머리글. null이면 층과 구역을 이은 것 */
  head: string | null;
  /** 0이면 이어서 */
  start: number;
  digits: number;
  zigzag: boolean;
  /** 번호의 글자 높이(mm). 0이면 배치의 축척에서 정한다 */
  tall: number;
  /** 피할 것을 그린 도면층. null이면 벽과 기둥의 이름인 것 */
  walls: string[] | null;
  /** 피할 자리로 고른 닫힌 객체 */
  solids: string[];
  /** 그려진 구획도 센다 */
  drawn: boolean;
  /** 그려진 크기에 붙인 이름 */
  names: Record<string, string>;
  zones: { name: string; rect: Rect }[];
  radius: number;
  car: number;
  mm: number;
}
const FIRST: ParkCfg = { kinds: [{ name: '', w: 2500, l: 5000, n: 0 }], angle: 90, lean: 1, aisle: 6000, clear: 0, back: false, both: false, double: true, cross: 3, pickTurn: false, floor: '', zone: '', head: null, start: 0, digits: 2, zigzag: false, tall: 0, walls: null, solids: [], drawn: true, names: {}, zones: [], radius: 6000, car: 2000, mm: 0 };

/** 도면에 있거나 놓을 구획 하나 */
export interface Stall {
  /** 넣은 것이면 그 참조. 그려져 있던 것이면 null */
  e: InsertEntity | null;
  m: BayMark | null;
  bay: Bay;
  kind: string;
  floor: string;
  zone: string;
  no: string;
  /** 사람이 번호를 고쳤다 */
  hand: boolean;
  on: string[];
  c: Vec2;
}
export interface Trouble {
  why: 'wide' | 'long' | 'aisle' | 'post' | 'near';
  stalls: number[];
  /** 잰 값과 넣은 값(mm) */
  d: number;
  want: number;
  /** 도면 좌표 */
  at: Vec2;
}
/** 놓을 줄 하나: 자리는 mm 좌표 */
interface NewRow extends Put {
  seq: number;
  row: string;
}

const num = (v: unknown, or: number, ok: (n: number) => boolean = (n) => n >= 0): number => (typeof v === 'number' && Number.isFinite(v) && ok(v) ? v : or);
const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
export const isPostName = (name: string): boolean => isWallName(name) || /POST|PILLAR|STÜTZE|기둥|코어|CORE/i.test(name.normalize('NFKC'));
/** 이름을 모르는 크기의 이름 */
export const sizeName = (w: number, l: number): string => `${Math.round(w / 10) * 10} \u00d7 ${Math.round(l / 10) * 10}`;
const upright = (t: number): number => {
  let a = ((t % TAU) + TAU) % TAU;
  if (a > Math.PI) a -= TAU;
  // 90도로 선 글은 오른쪽에서 읽고, -90도는 뒤집는다
  return a > Math.PI / 2 + 1e-6 ? a - Math.PI : a <= -Math.PI / 2 + 1e-6 ? a + Math.PI : a;
};

export class Parking {
  cfg: ParkCfg;
  /** 도면 단위 하나의 mm. 모르면 null */
  mm: number | null = null;
  stalls: Stall[] = [];
  found: FoundStalls = { stalls: [], hatched: [], rest: [] };
  troubles: Trouble[] = [];
  /** 도면층마다의 선의 길이(m)와, 피할 것으로 보는지 */
  layers: { key: string; long: number; on: boolean }[] = [];
  /** 마지막에 놓을 때 걸려서 놓지 않은 자리(도면 좌표) */
  missed: Vec2[] = [];
  /** 마지막에 본 길: 도면 좌표의 선과 말할 것 */
  drive: { line: Vec2[]; notes: TurnNote[] } | null = null;
  legends = 0;
  private ink: Ink | null = null;
  private walls: Seg[] = [];
  private o: Vec2 = { x: 0, y: 0 };
  private gen = -1;
  private table: string | null = null;
  /** 이 도면에서 고른 것이 간직되어 있었다 */
  readonly own: boolean;

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const kept = fileGet(KEY, st);
    this.own = !!kept;
    const v = obj(kept);
    const kinds = (Array.isArray(v.kinds) ? v.kinds : []).flatMap((k): KindRow[] => ((o) => (typeof o.name === 'string' && num(o.w, 0) > 0 && num(o.l, 0) > 0 ? [{ name: o.name, w: o.w as number, l: o.l as number, n: Math.floor(num(o.n, 0)) }] : []))(obj(k)));
    const angle = num(v.angle, FIRST.angle, (n) => n >= 0 && n <= 90);
    this.cfg = {
      kinds: kinds.length ? kinds : [{ ...FIRST.kinds[0]!, name: uiText('일반') }],
      angle,
      lean: v.lean === -1 ? -1 : 1,
      aisle: num(v.aisle, FIRST.aisle),
      clear: num(v.clear, 0),
      back: v.back === true,
      both: v.both === true,
      double: v.double !== false,
      cross: ([0, 1, 2, 3] as const).find((x) => x === v.cross) ?? 3,
      pickTurn: v.pickTurn === true,
      floor: str(v.floor),
      zone: str(v.zone),
      head: typeof v.head === 'string' ? v.head : null,
      start: Math.floor(num(v.start, 0)),
      digits: Math.floor(num(v.digits, 2, (n) => n >= 1 && n <= 9)),
      zigzag: v.zigzag === true,
      tall: num(v.tall, 0),
      walls: Array.isArray(v.walls) ? strs(v.walls) : null,
      solids: strs(v.solids),
      drawn: v.drawn !== false,
      names: Object.fromEntries(Object.entries(obj(v.names)).filter((x): x is [string, string] => typeof x[1] === 'string')),
      zones: (Array.isArray(v.zones) ? v.zones : []).flatMap((z): ParkCfg['zones'] => ((o) => (typeof o.name === 'string' && Array.isArray(o.rect) && o.rect.length === 4 && o.rect.every(Number.isFinite) ? [{ name: o.name, rect: o.rect as unknown as Rect }] : []))(obj(z))),
      radius: num(v.radius, FIRST.radius),
      car: num(v.car, FIRST.car),
      mm: num(v.mm, 0),
    };
  }

  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  settle(): void {
    this.gen = this.st.gen;
  }
  layerName = (key: string): string => this.st.layers.get(key)?.name ?? this.st.doc.layers.get(key)?.name ?? key;
  private get k(): number {
    return this.mm ?? 1;
  }
  /** 도면 좌표를 가까운 0점의 mm로, 그 반대로 */
  private home = (p: Vec2): Vec2 => ({ x: (p.x - this.o.x) * this.k, y: (p.y - this.o.y) * this.k });
  readonly away = (p: Vec2): Vec2 => ({ x: p.x / this.k + this.o.x, y: p.y / this.k + this.o.y });

  set(to: Partial<ParkCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    if ('mm' in to || 'drawn' in to) this.load();
    else if (['walls', 'names', 'zones', 'kinds', 'aisle', 'clear', 'solids'].some((k) => k in to)) this.count();
  }

  // --- 읽기 -----------------------------------------------------------------------------

  /** 도면을 읽고 센다. 모형의 그림이 없으면 거짓 */
  load(): boolean {
    const { app, st } = this;
    const { doc } = st;
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return false;
    this.gen = st.gen;
    // 도면을 고쳤으면 앞서 놓을 때의 자리와 길은 옛것이다
    [this.missed, this.drive] = [[], null];
    this.mm = INSUNITS_NAMES[unitSettings(doc).insunits]?.mm ?? (this.cfg.mm || null);
    const tops = doc.blocks.get(MODEL_SPACE)?.entities ?? [];
    const legend = legendsIn(doc, tops, true);
    const out = new Set(tops.filter((e) => legend.has(e)).map((e) => e.handle));
    this.legends = out.size;
    this.ink = inkOf(doc, picker, EVERY, this.k, (e) => out.has(e.handle) || e.type === 'ACAD_TABLE' || isParkMark(e), true);
    const mine = tops.find(isParkMark)?.insert;
    this.o = mine ? { x: mine.x, y: mine.y } : (this.ink.strokes[0]?.a ?? { x: 0, y: 0 });
    this.found = this.cfg.drawn ? findStalls(this.ink.strokes.map((s) => ({ a: this.home(s.a), b: this.home(s.b), ...(s.on?.[0] ? { on: s.on[0] } : {}) }))) : { stalls: [], hatched: [], rest: [] };
    this.count();
    return true;
  }

  private count(): void {
    const { ink, cfg } = this;
    if (!ink) return;
    const long = new Map<string, number>();
    for (const s of ink.strokes) long.set(s.layer, (long.get(s.layer) ?? 0) + (Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) * ink.mm) / 1000);
    for (const f of [...ink.fills, ...ink.bends]) if (!long.has(f.layer)) long.set(f.layer, 0);
    const on = cfg.walls ? new Set(cfg.walls) : new Set([...long.keys()].filter((l) => isPostName(this.layerName(l))));
    this.layers = [...long].map(([key, l]) => ({ key, long: l, on: on.has(key) })).sort((a, b) => b.long - a.long);
    this.walls = [
      ...ink.strokes.flatMap((s) => (on.has(s.layer) ? [{ a: this.home(s.a), b: this.home(s.b) }] : [])),
      ...ink.bends.flatMap((b) => (on.has(b.layer) ? ((l) => l.slice(1).map((p, i) => ({ a: l[i]!, b: p })))(finely(b.pts.map(this.home), b.r > 0 && !b.axes ? this.home(b.c) : null)) : [])),
      ...ink.fills.flatMap((f) => (on.has(f.layer) ? edgesOf(f.ring.map(this.home)) : [])),
      ...this.solids().flatMap(edgesOf),
    ];
    this.stalls = [...this.placed(), ...this.drawn()];
    this.measure();
  }
  /** 피할 자리로 고른 닫힌 객체들의 고리(mm) */
  private solids(): Vec2[][] {
    return this.cfg.solids.flatMap((h) => ((r) => (r ? [r] : []))(this.ringOf(h)));
  }
  /** 닫힌 객체의 고리(mm). 닫히지 않았으면 null */
  ringOf(handle: string): Vec2[] | null {
    const e = this.st.doc.entityIndex.get(handle);
    if (!e || !(e.type === 'CIRCLE' || ((e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') && !('kind' in e && e.kind !== '2d')))) return null;
    const pts = edgePieces(e, this.st.doc).flatMap((pc) => flattenPiece(pc, pieceSize(pc) / 200).slice(0, -1).map(this.home));
    const last = edgePieces(e, this.st.doc).at(-1);
    const end = last && flattenPiece(last, pieceSize(last) / 200).at(-1);
    if (pts.length < 3 || !end || Math.hypot(this.home(end).x - pts[0]!.x, this.home(end).y - pts[0]!.y) > 1) return null;
    return pts;
  }

  /** 앱이 넣은 구획들 */
  private placed(): Stall[] {
    const out: Stall[] = [];
    for (const e of this.st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) {
      if (!isParkMark(e) || !this.seen(e)) continue;
      const m = readParkMark(e);
      if (!m) continue;
      // 늘이거나 뒤집은 것은 그린 크기로 본다
      const [sx, sy] = [Math.abs(e.scale.x), Math.abs(e.scale.y)];
      const [c, s] = [Math.cos(e.rotation), Math.sin(e.rotation)];
      const b = this.home(e.insert);
      const ex = { x: c * Math.sign(e.scale.x), y: s * Math.sign(e.scale.x) };
      const ey = { x: -s * Math.sign(e.scale.y), y: c * Math.sign(e.scale.y) };
      const [w, l] = [m.kind.w * sx, m.kind.l * sy];
      const q = [[0, 0], [w, 0], [w, l], [0, l]].map(([u, v]) => ({ x: b.x + ex.x * u! + ey.x * v!, y: b.y + ex.y * u! + ey.y * v! }));
      const no = attrOf(e, TAGS.no);
      out.push({ e, m, bay: ((u) => ({ q, w, l, e: u, out: { x: -m.side * u.y, y: m.side * u.x } }))(this.rowDir(e, m)), kind: attrOf(e, TAGS.kind) || m.kind.name, floor: attrOf(e, TAGS.floor), zone: attrOf(e, TAGS.zone), no, hand: no !== m.auto, on: [e.handle], c: this.away({ x: (q[0]!.x + q[2]!.x) / 2, y: (q[0]!.y + q[2]!.y) / 2 }) });
    }
    return out;
  }
  private seen(e: Entity): boolean {
    const l = this.st.layers.get(tableKey(e.layer)) ?? this.st.doc.layers.get(tableKey(e.layer));
    return !e.invisible && !(l as { off?: boolean; frozen?: boolean } | undefined)?.off && !(l as { frozen?: boolean } | undefined)?.frozen;
  }
  /** 넣을 때의 줄의 방향: 블록이 돌아간 각에서 구획이 줄과 이루는 각을 뺀다 */
  private rowDir(e: InsertEntity, m: BayMark): Vec2 {
    const { e: u } = shapeOf(m.kind, m, m.side);
    const t = e.rotation - Math.atan2(m.side * u.y, u.x);
    return { x: Math.cos(t), y: Math.sin(t) };
  }

  /** 그려져 있던 구획들. 안에 적은 글에서 번호와 종류를 읽는다 */
  private drawn(): Stall[] {
    const { cfg, ink } = this;
    const labels = (ink?.labels ?? []).map((l) => ({ p: this.home(l.c), lines: (l.lines ?? [l.text]).map((t) => t.trim()).filter(Boolean) }));
    const cells = new Map<string, number[]>();
    const cell = (v: number): number => Math.floor(v / 8000);
    labels.forEach((l, i) => ((k) => ((c) => (c ? void c.push(i) : void cells.set(k, [i])))(cells.get(k)))(`${cell(l.p.x)},${cell(l.p.y)}`));
    /** 두 구획 넘게 되풀이해 적은 말은 종류의 이름이다(장애인 · 경형 · EV). 수가 든 글은 번호다 */
    const isWord = (t: string): boolean => t.length <= 12 && /\p{L}/u.test(t) && !/\d/.test(t);
    const said = new Map<string, number>();
    const list = this.found.stalls.map((d: Drawn) => {
      const mid = { x: (d.q[0].x + d.q[2].x) / 2, y: (d.q[0].y + d.q[2].y) / 2 };
      const inside: string[] = [];
      for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const i of cells.get(`${cell(mid.x) + x},${cell(mid.y) + y}`) ?? []) if (inQuad(d.q, labels[i]!.p)) pushAll(inside, labels[i]!.lines);
      for (const t of new Set(inside.filter(isWord))) said.set(t, (said.get(t) ?? 0) + 1);
      return { d, mid, inside };
    });
    return list.map(({ d, mid, inside }): Stall => {
      const named = cfg.kinds.find((k) => k.name && inside.some((t) => t.includes(k.name)));
      const size = sizeName(d.w, d.l);
      const same = cfg.kinds.find((k) => Math.abs(k.w - d.w) < 15 && Math.abs(k.l - d.l) < 15);
      const c = this.away(mid);
      const zone = cfg.zones.find(({ rect: [x0, y0, x1, y1] }) => c.x >= x0 && c.x < x1 && c.y >= y0 && c.y < y1)?.name ?? '';
      const no = inside.find((t) => /\d/.test(t) && /^[\p{L}\d\s\-_.]{1,16}$/u.test(t) && t !== named?.name) ?? '';
      // 줄의 방향: 나란히 세운 줄이면 길이 쪽
      const [p, q] = d.flat ? [d.q[0], d.q[3]] : [d.q[0], d.q[1]];
      const along = Math.hypot(q.x - p.x, q.y - p.y);
      return { e: null, m: null, bay: { q: d.q, w: d.w, l: d.l, e: { x: (q.x - p.x) / along, y: (q.y - p.y) / along }, out: null }, kind: named?.name ?? inside.find((t) => isWord(t) && said.get(t)! > 1) ?? cfg.names[size] ?? same?.name ?? size, floor: '', zone, no, hand: false, on: d.on, c };
    });
  }

  // --- 재기 -----------------------------------------------------------------------------

  private measure(): void {
    const { cfg } = this;
    const bays = this.stalls.map((s) => s.bay);
    const lot = new Lot(bays, this.walls);
    const out: Trouble[] = [];
    const aisles: { i: number; d: number; at: Vec2 }[] = [];
    this.stalls.forEach((s, i) => {
      const kind = cfg.kinds.find((k) => k.name === s.kind);
      // 넣은 그대로인 것은 줄째로 바꿀 수 있어 따로 말한다(outsized)
      if (kind && !(s.m && s.bay.w === s.m.kind.w && s.bay.l === s.m.kind.l)) {
        if (s.bay.w < kind.w - 1) out.push({ why: 'wide', stalls: [i], d: s.bay.w, want: kind.w, at: s.c });
        if (s.bay.l < kind.l - 1) out.push({ why: 'long', stalls: [i], d: s.bay.l, want: kind.l, at: s.c });
      }
      const side = lot.beside(i, cfg.clear);
      if (side) out.push({ why: side.d < -1 ? 'post' : 'near', stalls: [i], d: Math.abs(side.d), want: cfg.clear, at: this.away(side.at) });
      if (cfg.aisle > 0) ((a) => a.at && a.d < cfg.aisle - 1 && aisles.push({ i, d: a.d, at: this.away(a.at) }))(lot.aisle(i));
    });
    // 이웃한 구획들의 앞이 함께 좁으면 하나로, 가장 좁은 데를
    const left = new Set(aisles);
    for (const a of aisles) {
      if (!left.delete(a)) continue;
      const group = [a];
      for (const g of group) for (const b of left) if (Math.hypot(this.stalls[g.i]!.c.x - this.stalls[b.i]!.c.x, this.stalls[g.i]!.c.y - this.stalls[b.i]!.c.y) * this.k < 1.7 * Math.max(bays[g.i]!.w, bays[b.i]!.w) && Math.abs(bays[g.i]!.e.x * bays[b.i]!.e.y - bays[g.i]!.e.y * bays[b.i]!.e.x) < 0.02) (left.delete(b), group.push(b));
      const least = group.reduce((m, x) => (x.d < m.d ? x : m));
      out.push({ why: 'aisle', stalls: group.map((g) => g.i), d: least.d, want: cfg.aisle, at: least.at });
    }
    this.troubles = out;
  }
  /** 종류의 크기를 바꾼 뒤 옛 크기로 남아 있는 구획의 수 */
  outsized(k: Kind): number {
    return this.stalls.filter((s) => s.m && s.kind === k.name && (s.m.kind.w !== k.w || s.m.kind.l !== k.l)).length;
  }
  /** 같은 층과 구역에서 겹친 번호 */
  twins(): { no: string; stalls: number[] }[] {
    const by = new Map<string, number[]>();
    this.stalls.forEach((s, i) => s.no && ((k) => ((l) => (l ? void l.push(i) : void by.set(k, [i])))(by.get(k)))(s.no));
    return [...by].flatMap(([no, stalls]) => (stalls.length > 1 ? [{ no, stalls }] : [])).sort((a, b) => nameOrder(a.no, b.no));
  }
  /** 찍은 길(도면 좌표)을 넣은 반지름과 폭으로 */
  driveCheck(path: readonly Vec2[]): void {
    const things = [...this.walls, ...this.stalls.flatMap((s) => edgesOf(s.bay.q))];
    const got = driveAlong(path.map(this.home), this.cfg.radius, this.cfg.car, things);
    this.drive = { line: got.line.map(this.away), notes: got.notes.map((n) => ({ ...n, at: this.away(n.at) })) };
  }

  // --- 놓기 -----------------------------------------------------------------------------

  /** 놓을 차례마다의 종류: 수를 정한 것부터, 나머지는 첫 줄의 종류 */
  private kindsAt(): (i: number) => Kind {
    const [base, ...more] = this.cfg.kinds as [KindRow, ...KindRow[]];
    const list = more.flatMap((k) => Array.from({ length: k.n }, () => k as Kind));
    return (i) => list[i] ?? base;
  }
  private things(skip: ReadonlySet<Stall> = new Set()): Things {
    return { segs: this.walls, solids: [...this.solids(), ...this.stalls.flatMap((s) => (skip.has(s) ? [] : [[...s.bay.q]]))] };
  }
  /** 이어진 선과 호(도면 좌표)를 따라. side = 가는 방향의 왼쪽이 차로면 1 */
  along(path: readonly Way[], side: Side): { rows: Put[]; missed: Vec2[] } {
    const { cfg } = this;
    const rows: Put[] = [];
    const missed: Vec2[] = [];
    const things = this.things();
    const lanes: Vec2[][] = [];
    const solids = [...things.solids];
    const kinds = this.kindsAt();
    let n = 0;
    for (const way of cfg.both ? ([side, -side] as Side[]) : [side])
      for (let i = 1; i < path.length; i++) {
        const { arc } = path[i]!;
        const [a, b, c] = [this.home(path[i - 1]!), this.home(path[i]!), arc && this.home(arc.c)];
        const sw = arc?.sw ?? 0;
        // 호의 가운데가 왼쪽이면 왼쪽으로 돈다
        const bend = c ? Math.hypot(a.x - c.x, a.y - c.y) * Math.sign(sw) : 0;
        const long = c ? Math.abs(bend * sw) : Math.hypot(b.x - a.x, b.y - a.y);
        if (long < 1) continue;
        const turn = c ? Math.atan2(a.y - c.y, a.x - c.x) + (Math.sign(sw) * Math.PI) / 2 : Math.atan2(b.y - a.y, b.x - a.x);
        const at = n;
        const put = layRow({ at: a, turn, side: way, bend }, long, (j) => kinds(at + j), cfg, { ...things, solids, lanes });
        for (const x of put.missed) missed.push(this.away(centre(put, x)));
        if (!put.list.length) continue;
        n += put.list.length;
        rows.push(put);
        // 귀에서 다음 줄이 이 줄의 구획과 차로에 겹치지 않게
        for (const x of put.list) {
          solids.push(cornersOf(put, x));
          if (cfg.aisle > 0) lanes.push(seated(put, x, aisleOf(x.s, cfg.aisle)));
        }
      }
    return { rows, missed };
  }
  /** 두른 자리(도면의 닫힌 객체)에 */
  async fill(handle: string, turn: number | null, rest: () => Promise<unknown>, tell: (done: number) => void): Promise<{ rows: Put[]; missed: Vec2[] } | null> {
    const ring = this.ringOf(handle);
    if (!ring) return null;
    const { cfg } = this;
    const box = ring.reduce((b, p) => ({ x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    const inBox = (a: Vec2, b: Vec2): boolean => Math.min(a.x, b.x) <= box.x1 && Math.max(a.x, b.x) >= box.x0 && Math.min(a.y, b.y) <= box.y1 && Math.max(a.y, b.y) >= box.y0;
    const t = this.things();
    const things: Things = { segs: t.segs.filter((s) => inBox(s.a, s.b)), solids: t.solids.filter((r) => r.some((p, i) => inBox(p, r[(i + 1) % r.length]!))) };
    const rules: FillRules = { ...cfg, turn, mixed: cfg.kinds.slice(1).filter((k) => k.n > 0) };
    const kinds = this.kindsAt();
    const got = await fillArea({ rings: [ring] }, cfg.kinds[0]!, kinds, rules, things, rest, tell);
    return { rows: got.rows.map((r) => ({ ...r, area: handle })), missed: got.missed.map(this.away) };
  }

  /** 배치에서 이 모형을 보이는 축척들(분모, 도면이 mm일 때) */
  scales(): number[] {
    const { doc } = this.st;
    const own = doc.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).flatMap((l) => layoutViewports(doc, l).flatMap((v) => (planView(v) && vpScale(v) > 0 ? [this.k / (vpScale(v) * (l.plot.paperUnits === 0 ? 25.4 : 1))] : [])));
    return [...new Set(own.map((s) => Number(s.toPrecision(4))))].sort((a, b) => a - b);
  }
  /** 번호의 글자 높이(mm): 가장 작게 보이는 배치에서 2 mm, 배치가 없으면 300. 구획의 폭을 넘지 않는다 */
  tall(): number {
    const { cfg } = this;
    if (cfg.tall) return cfg.tall;
    const most = this.scales().at(-1);
    return cfg.kinds.reduce((m, k) => Math.min(m, 0.25 * k.w), most ? 2 * most : 300);
  }
  head(): string {
    const { head, floor, zone } = this.cfg;
    return head ?? [floor, zone].filter(Boolean).map((x) => `${x}-`).join('');
  }

  /** 구획 하나를 넣을 참조로. 블록이 없으면 만드는 일을 더한다 */
  private insertOf(at: Vec2, rotation: number, kind: Kind, mark: BayMark, says: { floor: string; zone: string; no: string }, tall: number, props: object, defs: Map<string, { name: string; ops: EditOp[]; def: BlockDef }>): InsertEntity {
    const { doc, session } = this.st;
    const nh = (): string => session.newHandle();
    const key = `${kind.name}\n${kind.w}\n${kind.l}`;
    let d = defs.get(key);
    if (!d) defs.set(key, (d = this.blockFor(kind, tall)));
    const handle = nh();
    const [c, s] = [Math.cos(rotation), Math.sin(rotation)];
    const mid = { x: at.x + (c * kind.w) / 2 - (s * kind.l) / 2, y: at.y + (s * kind.w) / 2 + (c * kind.l) / 2 };
    const p = { ...this.away(mid), z: 0 };
    const h = tall / this.k;
    const attrib = (tag: string, text: string, hidden: boolean): AttribEntity => ({ ...entityDefaults(), ...props, type: 'ATTRIB', handle: nh(), owner: handle, tag, text, attFlags: hidden ? 1 : 0, insert: { ...p }, alignPoint: { ...p }, halign: 1, valign: 2, height: h, rotation: upright(rotation), widthFactor: 1, oblique: 0, style: this.style(), generation: 0 });
    return {
      ...entityDefaults(), ...props, type: 'INSERT', handle, owner: doc.blocks.get(MODEL_SPACE)!.recordHandle, block: d.name, insert: { ...this.away(at), z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: ((rotation % TAU) + TAU) % TAU, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0,
      attribs: [attrib(TAGS.no, says.no, false), attrib(TAGS.kind, kind.name, true), attrib(TAGS.floor, says.floor, true), attrib(TAGS.zone, says.zone, true)],
      xdata: [parkMark({ ...mark, kind })],
    };
  }
  private style = (): string => ((s) => (typeof s === 'string' && this.st.doc.textStyles.has(tableKey(s)) ? s : 'Standard'))(this.st.doc.header.get('$TEXTSTYLE'));
  /** 그 크기의 구획 블록. 앱이 만든 같은 크기의 것이 있으면 그것을 쓴다 */
  private blockFor(kind: Kind, tall: number): { name: string; ops: EditOp[]; def: BlockDef } {
    const { doc, session } = this.st;
    const k = 1 / this.k;
    const base = `PARK_${`${kind.name}`.replace(/[<>/\\":;?*|,=`\u0000-\u001f]/g, '_').trim()}_${Math.round(kind.w)}x${Math.round(kind.l)}`;
    const ours = (d: BlockDef | undefined): boolean => {
      const r = d?.entities.find((e) => e.type === 'LWPOLYLINE') as Extract<Entity, { type: 'LWPOLYLINE' }> | undefined;
      return !!d && !!r && d.entities.some((e) => e.type === 'ATTDEF' && (e as AttribEntity).tag === TAGS.no) && Math.abs(r.verts[6]! - kind.w * k) < 1e-6 * kind.w * k && Math.abs(r.verts[7]! - kind.l * k) < 1e-6 * kind.l * k;
    };
    let [name, n] = [base, 2];
    for (; doc.blocks.has(tableKey(name)) || doc.blockRecords.has(tableKey(name)); name = `${base}_${n++}`) if (ours(doc.blocks.get(tableKey(name)))) return { name: doc.blocks.get(tableKey(name))!.name, ops: [], def: doc.blocks.get(tableKey(name))! };
    const nh = (): string => session.newHandle();
    const recordHandle = nh();
    const own = { ...entityDefaults(), owner: recordHandle };
    const ring = [[0, 0], [kind.w, 0], [kind.w, kind.l], [0, kind.l]].map(([x, y]) => ({ x: x! * k, y: y! * k, bulge: 0, startWidth: 0, endWidth: 0 }));
    const p = { x: (kind.w / 2) * k, y: (kind.l / 2) * k, z: 0 };
    const attdef = (tag: string, hidden: boolean): Entity => ({ ...own, type: 'ATTDEF', handle: nh(), tag, prompt: tag, text: '', attFlags: hidden ? 1 : 0, insert: { ...p }, alignPoint: { ...p }, halign: 1, valign: 2, height: tall * k, rotation: 0, widthFactor: 1, oblique: 0, style: this.style(), generation: 0 }) as Entity;
    const entities = [{ ...own, type: 'LWPOLYLINE', handle: nh(), ...packLw(ring), closed: true, plinegen: false, constantWidth: 0, elevation: 0 } as Entity, attdef(TAGS.no, false), attdef(TAGS.kind, true), attdef(TAGS.floor, true), attdef(TAGS.zone, true)];
    const def: BlockDef = { name, handle: nh(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags: 2, layer: '0', entities, endHandle: nh() };
    const key = tableKey(name);
    return { name, def, ops: [{ kind: 'blockRecord', key, before: null, after: { name, handle: recordHandle, flags: 2, insertUnits: Number(doc.header.get('$INSUNITS') ?? 0) || 0, explodable: true, scalable: true } }, { kind: 'blockDef', key, before: null, after: def }] };
  }

  /** 줄들을 넣는다. 한 번에 되돌려진다. 놓은 수를 돌려준다 */
  commit(rows: readonly Put[], missed: readonly Vec2[], ctx: Pick<CommandContext, 'group'>): number {
    const { cfg, st } = this;
    const head = this.head();
    const mine = this.stalls.filter((s) => s.m);
    let seq = mine.reduce((m, s) => Math.max(m, s.m!.seq), 0);
    const list: NewRow[] = rows.map((r) => ({ ...r, seq: ++seq, row: newUid() }));
    const used = new Set(this.stalls.map((s) => s.no));
    const last = maxOf([0, ...mine.flatMap((s) => (s.no.startsWith(head) && /^\d+$/.test(s.no.slice(head.length)) ? [Number(s.no.slice(head.length))] : []))]);
    let n = cfg.start || last + 1;
    // 이미 있는 층과 구역이면 그 첫 번호를 따른다
    const start = cfg.start || (mine.filter((s) => s.floor === cfg.floor && s.zone === cfg.zone).sort((a, b) => a.m!.seq - b.m!.seq)[0]?.m!.start ?? n);
    const next = (): string => {
      // 이어서 매길 때는 사람이 적어 둔 번호를 건너뛴다
      while (!cfg.start && used.has(numberText(head, n, cfg.digits))) n++;
      return numberText(head, n++, cfg.digits);
    };
    const tall = this.tall();
    const props = currentProps(this.app);
    const defs = new Map<string, { name: string; ops: EditOp[]; def: BlockDef }>();
    const adds: EditOp[] = [];
    list.forEach((r, j) => {
      const order = r.list.map((_, i) => i);
      if (cfg.zigzag && j % 2) order.reverse();
      const no = new Map(order.map((i) => [i, next()]));
      r.list.forEach((x, i) => {
        const says = { floor: cfg.floor, zone: cfg.zone, no: no.get(i)! };
        const mark: BayMark = { ...rowMark(r, cfg), start, kind: x.s.kind, x: x.x, i, n: r.list.length, auto: says.no };
        const [at, turn] = baseOf(r, x);
        adds.push({ kind: 'add', block: MODEL_SPACE, entity: this.insertOf(at, turn, x.s.kind, mark, says, tall, props, defs) });
      });
    });
    if (!adds.length) return 0;
    st.session.commit({ label: 'PARKING', ops: [...missingAppOps(st.doc, [PARK_APP], () => st.session.newHandle()), ...[...defs.values()].flatMap((d) => d.ops), ...adds], group: ctx.group });
    this.app.lastCreated = adds.map((a) => (a as Extract<EditOp, { kind: 'add' }>).entity.handle);
    // 다음에 놓는 것은 이어서 매긴다
    if (cfg.start) this.set({ start: 0 });
    this.load();
    this.missed = [...missed];
    return adds.length;
  }

  // --- 번호와 줄 다시 놓기 ------------------------------------------------------------------

  /** 줄마다: 남은 구획들과, 가장 많은 것이 말하는 줄의 0점. 줄에서 옮겨진 것은 빠진다 */
  private rowsNow(): Map<string, { members: Stall[]; put: Put }> {
    const by = new Map<string, Stall[]>();
    for (const s of this.stalls) if (s.m && s.e) ((l) => (l ? void l.push(s) : void by.set(s.m!.row, [s])))(by.get(s.m.row));
    const out = new Map<string, { members: Stall[]; put: Put }>();
    for (const [row, list] of by) {
      const votes = list.map((s) => {
        const m = s.m!;
        const turn = Math.atan2(s.bay.e.y, s.bay.e.x);
        const shape = shapeOf(m.kind, m, m.side);
        const b = this.home(s.e!.insert);
        const plain = Math.abs(s.e!.scale.x - 1) < 1e-9 && Math.abs(s.e!.scale.y - 1) < 1e-9;
        return { s, ...rowFrom(b, turn, m.side, m.bend, m.x, shape), plain };
      });
      const near = (a: (typeof votes)[number], b: (typeof votes)[number]): boolean => a.plain && b.plain && Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y) < 2 && Math.abs(Math.sin(a.turn - b.turn)) < 1e-3;
      const best = votes.reduce((m, v) => ((n) => (n > m.n ? { v, n } : m))(votes.filter((x) => near(v, x)).length), { v: votes[0]!, n: 0 });
      const own = votes.filter((v) => near(best.v, v)).map((v) => v.s).sort((a, b) => a.m!.i - b.m!.i);
      // 베껴 둔 줄은 같은 이름을 쓴다: 0점이 다른 묶음은 저마다의 줄이다
      const rest = votes.filter((v) => !near(best.v, v));
      const put = (v: (typeof votes)[number]): Put => ({ at: v.at, turn: v.turn, side: v.s.m!.side, lean: v.s.m!.lean, long: v.s.m!.long, bend: v.s.m!.bend, list: [] });
      if (own.length) out.set(row, { members: own, put: put(best.v) });
      let k = 1;
      const left = [...rest];
      while (left.length) {
        const v = left[0]!;
        const group = v.plain ? left.filter((x) => near(v, x)) : [v];
        for (const g of group) left.splice(left.indexOf(g), 1);
        if (group.length > 1) out.set(`${row}#${k++}`, { members: group.map((g) => g.s).sort((a, b) => a.m!.i - b.m!.i), put: put(v) });
      }
    }
    return out;
  }
  /** 사람이 고친 번호의 수 */
  get hands(): number {
    return this.stalls.filter((s) => s.m && s.hand).length;
  }
  /** 번호를 다시 매긴다: 층과 구역마다 줄의 차례로. keep이면 사람이 고친 번호는 두고, 같은 번호를 다시 쓰지 않는다. 바뀐 수 */
  renumber(keep: boolean, ctx: Pick<CommandContext, 'group'>): number {
    const rows = this.rowsNow();
    const list = this.stalls.filter((s) => s.m).map((s) => ({ s, floor: s.floor, zone: s.zone, hand: keep && s.hand, no: s.no }));
    const line = new Map<Stall, { seq: number; row: string; x: number; start: number }>();
    for (const [row, { members }] of rows) for (const s of members) line.set(s, { seq: s.m!.seq, row, x: s.m!.x * (s.m!.back ? -1 : 1), start: s.m!.start });
    const given = this.assign(list.map((x) => ({ ...x, at: line.get(x.s) ?? { seq: 1e9, row: `!${x.s.e!.handle}`, x: 0, start: x.s.m!.start } })));
    const ops: EditOp[] = [];
    list.forEach((x, i) => {
      const no = given[i]!;
      if (no === x.s.no && (x.hand || x.s.m!.auto === no)) return;
      ops.push(this.renamed(x.s, no, x.hand ? x.s.m!.auto : no));
    });
    if (ops.length) this.st.session.commit({ label: 'PARKING', ops, group: ctx.group });
    this.load();
    return ops.length;
  }
  private renamed(s: Stall, no: string, auto: string): EditOp {
    const before = s.e!;
    const after: InsertEntity = { ...before, attribs: before.attribs.map((a) => (a.tag.toUpperCase() === TAGS.no ? ((c) => (delete (c as { dwgRaw?: unknown }).dwgRaw, c))({ ...a, text: no }) : a)), xdata: [...(before.xdata ?? []).filter((x) => x.app !== PARK_APP), parkMark({ ...s.m!, auto })] };
    delete (after as { dwgRaw?: unknown }).dwgRaw;
    return { kind: 'modify', block: MODEL_SPACE, before, after };
  }
  /** 차례대로 번호의 글. hand인 것은 제 번호를 그대로 */
  private assign(list: readonly { floor: string; zone: string; hand: boolean; no: string; at: { seq: number; row: string; x: number; start: number } }[]): string[] {
    const { cfg } = this;
    const out = list.map((x) => x.no);
    const groups = new Map<string, number[]>();
    list.forEach((x, i) => ((k) => ((l) => (l ? void l.push(i) : void groups.set(k, [i])))(groups.get(k)))(`${x.floor}\n${x.zone}`));
    for (const [k, own] of groups) {
      const [floor, zone] = k.split('\n') as [string, string];
      const head = cfg.head !== null && floor === cfg.floor && zone === cfg.zone ? cfg.head : headOf(own.map((i) => list[i]!.no), [floor, zone].filter(Boolean).map((x) => `${x}-`).join(''));
      const taken = new Set(own.filter((i) => list[i]!.hand).map((i) => list[i]!.no));
      const rows = new Map<string, number[]>();
      for (const i of own) ((r) => ((l) => (l ? void l.push(i) : void rows.set(r, [i])))(rows.get(r)))(list[i]!.at.row);
      const order = [...rows.values()].sort((a, b) => list[a[0]!]!.at.seq - list[b[0]!]!.at.seq || (list[a[0]!]!.at.row < list[b[0]!]!.at.row ? -1 : 1));
      let n = list[order[0]![0]!]!.at.start;
      order.forEach((r, j) => {
        r.sort((a, b) => list[a]!.at.x - list[b]!.at.x);
        if (cfg.zigzag && j % 2) r.reverse();
        for (const i of r) {
          if (list[i]!.hand) continue;
          while (taken.has(numberText(head, n, cfg.digits))) n++;
          out[i] = numberText(head, n++, cfg.digits);
        }
      });
    }
    return out;
  }

  /**
   * 넣은 줄들을 다시 놓는다: 크기를 바꾼 종류(to: 옛 종류의 이름과 크기 → 새 종류)나 옮긴 기둥에 맞춰. 사람이 지운 자리는 비워 두고(holes), 고친 번호는 가장 가까운 새 구획이 이어받는다.
   * 바뀐 것이 없으면 0, 있으면 새로 놓은 구획의 수
   */
  relay(to: (k: Kind) => Kind, holes: boolean, keep: boolean, ctx: Pick<CommandContext, 'group'>): { rows: number; before: number; after: number } {
    const { st } = this;
    const rows = this.rowsNow();
    const mine = new Set([...rows.values()].flatMap((r) => r.members));
    const things = this.things(mine);
    const props = currentProps(this.app);
    const defs = new Map<string, { name: string; ops: EditOp[]; def: BlockDef }>();
    const at = new Map((st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).map((e, i) => [e.handle, i]));
    const [gone, news]: [Stall[], { r: Put; x: { x: number; s: Shape }; from: Stall; mark: BayMark; floor: string; zone: string; hand: string | null; layer: object; tall: number }[]] = [[], []];
    let touched = 0;
    // 앞의 줄부터 놓고, 뒤의 줄은 새로 놓은 구획과 그 차로를 피한다: 귀에서 만나는 줄들
    const solids = [...things.solids];
    const lanes: Vec2[][] = [];
    for (const { members, put } of [...rows.values()].sort((a, b) => a.members[0]!.m!.seq - b.members[0]!.m!.seq)) {
      const first = members[0]!.m!;
      const kinds = members.map((s) => to(s.m!.kind));
      // 그 줄에 가장 많은 종류로 남는 데를 채운다
      const base = [...kinds].sort((a, b) => kinds.filter((k) => k.name === b.name).length - kinds.filter((k) => k.name === a.name).length)[0]!;
      const rules = { angle: first.angle, lean: first.lean, aisle: first.aisle, clear: first.clear, back: first.back };
      // 지운 자리: 놓은 차례에서 빠진 번호. 옆의 것에서 잇따른 자리로 어림한다
      const rim = ((r) => (r ? { rim: [r] } : {}))(first.area ? this.ringOf(first.area) : null);
      const lost: number[] = [];
      if (holes) {
        /** 옛 크기로 다시 놓아 본 자리들. 앞뒤에서 잰 자리가 다르거나(그 사이에 기둥이 있다) 뒤에 남은 것이 없을 때만(그 앞에 기둥이 있을 수 있다 — 820차) */
        let old0: { x: number }[] | null = null;
        const step = (s: Shape): number => (first.bend ? arcStep(s, s, first.bend, first.side) : stepOf(s, s)) * (first.back ? -1 : 1);
        const have = new Map(members.map((s) => [s.m!.i, s.m!]));
        const old = shapeOf(members[0]!.m!.kind, first, first.side);
        let x = first.back ? first.long - old.wide : 0;
        for (let i = 0; i < first.n; i++) {
          const m = have.get(i);
          if (m) x = m.x + step(shapeOf(m.kind, first, first.side));
          else {
            // 뒤에 남은 것이 있으면 그 앞에 붙은 자리다
            const nextI = [...have.keys()].filter((q) => q > i).sort((p, q) => p - q)[0];
            const after = nextI === undefined ? x : have.get(nextI)!.x - step(old) * (nextI - i);
            let own = after;
            if (nextI === undefined || Math.abs(after - x) > 1) {
              const olds = members.map((s) => s.m!.kind);
              old0 ??= layRow(put, put.long, (k) => kindsWith(olds, members.map((s) => s.m!.i), olds[0]!, k), rules, { ...things, ...rim }).list;
              const was = old0[i]?.x;
              const [lo, hi] = nextI !== undefined ? [Math.min(x, after), Math.max(x, after)] : first.back ? [-Infinity, x] : [x, Infinity];
              if (was !== undefined && was > lo - 1 && was < hi + 1) own = was;
            }
            lost.push(own + old.wide / 2);
            x = own + step(old);
          }
        }
      }
      // 빈 자리까지 놓아 본 뒤 뺀다: 차례의 종류는 남은 것들의 차례를 따른다
      const trial = layRow(put, put.long, (i) => kindsWith(kinds, members.map((s) => s.m!.i), base, i), rules, { ...things, solids, lanes, ...rim });
      const list = trial.list.map((x) => ({ ...x }));
      // 온 동그라미는 시작이 옮겨질 수 있다: 옛 자리를 새 0점에서 잰다
      const moved = (v: number): number => (trial.moved ? (((v - trial.moved) % first.long) + first.long) % first.long : v);
      for (const c of lost.map(moved)) {
        const near = list.map((x, i) => ({ i, d: Math.abs(x.x + x.s.wide / 2 - c) })).sort((p, q) => p.d - q.d)[0];
        if (near && near.d < 0.75 * list[near.i]!.s.wide) list.splice(near.i, 1);
      }
      for (const x of list) {
        solids.push(cornersOf(trial, x));
        if (first.aisle > 0) lanes.push(seated(trial, x, aisleOf(x.s, first.aisle)));
      }
      const total = trial.list.length;
      const same = !trial.moved && list.length === members.length && list.every((x, i) => ((m) => Math.abs(x.x - m.m!.x) < 0.5 && x.s.kind.name === m.m!.kind.name && x.s.kind.w === m.m!.kind.w && x.s.kind.l === m.m!.kind.l)(members[i]!));
      if (same) continue;
      touched++;
      pushAll(gone, members);
      const free = new Set(members.filter((s) => s.hand));
      const placedAt = list.map((x) => ({ x, i: trial.list.findIndex((t) => t.x === x.x) }));
      const heir = new Map<number, Stall>();
      for (const s of free) {
        const c = moved(s.m!.x + shapeOf(s.m!.kind, first, first.side).wide / 2);
        const near = placedAt.map((p, j) => ({ j, d: Math.abs(p.x.x + p.x.s.wide / 2 - c) })).filter((p) => !heir.has(p.j)).sort((p, q) => p.d - q.d)[0];
        if (near) heir.set(near.j, s);
      }
      const rowIs = { at: trial.at, turn: trial.turn, side: first.side, lean: first.lean, long: first.long, bend: first.bend, list };
      placedAt.forEach(({ x, i }, j) => {
        const from = members[Math.min(j, members.length - 1)]!;
        const no = from.e!.attribs.find((a) => a.tag.toUpperCase() === TAGS.no);
        const { layer, color, linetype, lineweight, ltscale, transparency } = from.e!;
        news.push({ r: rowIs, x, from, mark: { ...first, kind: x.s.kind, x: x.x, i, n: total, auto: '' }, floor: from.floor, zone: from.zone, hand: keep ? (heir.get(j)?.no ?? null) : null, layer: { layer, color, linetype, lineweight, ltscale, transparency }, tall: (no?.height ?? this.tall() / this.k) * this.k });
      });
    }
    if (!touched) return { rows: 0, before: 0, after: 0 };
    // 번호는 도면 전체에서 다시
    const stay = this.stalls.filter((s) => s.m && !gone.includes(s));
    const line = new Map<Stall, { seq: number; row: string; x: number; start: number }>();
    for (const [row, { members }] of rows) for (const s of members) line.set(s, { seq: s.m!.seq, row, x: s.m!.x * (s.m!.back ? -1 : 1), start: s.m!.start });
    const all = [...stay.map((s) => ({ floor: s.floor, zone: s.zone, hand: keep && s.hand, no: s.no, at: line.get(s) ?? { seq: 1e9, row: `!${s.e!.handle}`, x: 0, start: s.m!.start } })), ...news.map((x) => ({ floor: x.floor, zone: x.zone, hand: x.hand !== null, no: x.hand ?? x.from.no, at: { seq: x.mark.seq, row: line.get(x.from)!.row, x: x.x.x * (x.mark.back ? -1 : 1), start: x.mark.start } }))];
    const given = this.assign(all);
    const ops: EditOp[] = [];
    stay.forEach((s, i) => (given[i] !== s.no || (!all[i]!.hand && s.m!.auto !== given[i])) && ops.push(this.renamed(s, given[i]!, all[i]!.hand ? s.m!.auto : given[i]!)));
    const adds = news.map((x, i): EditOp => {
      const no = given[stay.length + i]!;
      const [p, turn] = baseOf(x.r, x.x);
      return { kind: 'add', block: MODEL_SPACE, entity: this.insertOf(p, turn, x.x.s.kind, { ...x.mark, auto: x.hand === null ? no : '' }, { floor: x.floor, zone: x.zone, no }, x.tall, { ...props, ...x.layer }, defs) };
    });
    const removes = gone.map((s): EditOp => ({ kind: 'remove', block: MODEL_SPACE, entity: s.e!, index: at.get(s.e!.handle)! })).sort((p, q) => (q as { index: number }).index - (p as { index: number }).index);
    st.session.commit({ label: 'PARKING', ops: [...[...defs.values()].flatMap((d) => d.ops), ...ops, ...removes, ...adds], group: ctx.group });
    const done = { rows: touched, before: gone.length, after: news.length };
    this.load();
    return done;
  }

  // --- 세기와 표 ---------------------------------------------------------------------------

  /** 표에 적을 종류의 이름들: 정한 차례대로, 그려진 크기는 뒤에 */
  kindNames(): string[] {
    const have = new Set(this.stalls.map((s) => s.kind));
    const own = this.cfg.kinds.map((k) => k.name).filter((n) => have.has(n));
    return [...new Set(own), ...[...have].filter((n) => !own.includes(n)).sort(nameOrder)];
  }
  /** 층과 구역마다의 수 */
  rows(): { floor: string; zone: string; by: Map<string, number[]>; all: number }[] {
    const out = new Map<string, { floor: string; zone: string; by: Map<string, number[]>; all: number }>();
    this.stalls.forEach((s, i) => {
      const k = `${s.floor}\n${s.zone}`;
      let r = out.get(k);
      if (!r) out.set(k, (r = { floor: s.floor, zone: s.zone, by: new Map(), all: 0 }));
      r.all++;
      ((l) => (l ? void l.push(i) : void r.by.set(s.kind, [i])))(r.by.get(s.kind));
    });
    return [...out.values()].sort((a, b) => nameOrder(a.floor, b.floor) || nameOrder(a.zone, b.zone));
  }
  /** 줄들을 글로: 첫 줄이 머리글, 마지막이 합계 */
  sheet(word: (ko: string) => string): string[][] {
    const rows = this.rows();
    const names = this.kindNames();
    const [floor, zone] = [rows.some((r) => r.floor), rows.some((r) => r.zone)];
    const sum = (n: string): number => rows.reduce((m, r) => m + (r.by.get(n)?.length ?? 0), 0);
    const other = word('그 밖');
    return [
      [...(floor ? [word('층')] : []), ...(zone ? [word('구역')] : []), ...(floor || zone ? [] : [word('주차 구획')]), ...names, word('합계')],
      ...(rows.length > 1 || floor || zone ? rows.map((r) => [...(floor ? [r.floor || other] : []), ...(zone ? [r.zone || (floor ? '' : other)] : []), ...(floor || zone ? [] : [other]), ...names.map((n) => String(r.by.get(n)?.length ?? 0)), String(r.all)]) : []),
      [word('합계'), ...(floor && zone ? [''] : []), ...names.map((n) => String(sum(n))), String(this.stalls.length)],
    ];
  }
  /** 구획 하나에 한 줄 */
  list(word: (ko: string) => string): string[][] {
    const at = (s: Stall): string[] => [s.floor, s.zone, s.no, s.kind, String(Math.round(s.bay.w)), String(Math.round(s.bay.l)), word(s.e ? '앱이 넣음' : '그려진 것')];
    return [['층', '구역', '번호', '종류', '폭(mm)', '길이(mm)', '구분'].map(word), ...[...this.stalls].sort((a, b) => nameOrder(a.floor, b.floor) || nameOrder(a.zone, b.zone) || nameOrder(a.no, b.no)).map(at)];
  }
  csv(word: (ko: string) => string, each: boolean): ExtractResult {
    const [columns, ...rows] = (each ? this.list(word) : this.sheet(word)) as [string[], ...string[][]];
    return { columns, rows };
  }
  private words = (): Promise<(ko: string) => string> => sheetWord(this.app, (w) => void (WORDS.forEach(w), this.sheet(w)));
  private texts(word: (ko: string) => string): string[][] {
    const s = this.sheet(word);
    return [s[0]!.map((_, i) => (i ? '' : word('주차 구획의 수'))), ...s];
  }
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight((st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => e.type !== 'INSERT')) || (this.mm ? 300 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'PARKING', h, async (picked) => {
      if (picked && this.late) this.load();
      return app.active === st && !ctx.signal?.aborted && this.stalls.length ? this.texts(word) : null;
    });
    if (handle) [this.table, this.gen] = [handle, st.gen];
    return !!handle;
  }
  get tabled(): boolean {
    return !!placedTable(this.st.doc, this.table ?? undefined);
  }
  /** 넣은 표가 지금과 다른지. 이 창에서 넣은 것만 안다 */
  async tableLate(): Promise<boolean> {
    const t = placedTable(this.st.doc, this.table ?? undefined);
    if (!t) return false;
    const word = await this.words();
    return tableDiffers(this.st.doc, t, () => this.texts(word));
  }
  async refit(ctx: CommandContext): Promise<boolean> {
    const { app, st } = this;
    const word = await this.words();
    const t = placedTable(st.doc, this.table ?? undefined);
    const ops = t && app.active === st ? refitOps(app, st, t, this.texts(word)) : [];
    if (ops.length) st.session.commit({ label: 'PARKING', ops, group: ctx.group });
    this.gen = st.gen;
    return ops.length > 0;
  }
}
const WORDS = ['주차 구획의 수', '주차 구획', '층', '구역', '합계', '그 밖'];

// --- 자리 ---------------------------------------------------------------------------------

/** 호를 편 꺾은선을 호에서 1 mm 넘게 벗어나지 않게 더 나눈다: 큰 호는 펼 때의 어림이 10 cm를 넘는다(811차) */
function finely(pts: readonly Vec2[], c: Vec2 | null): readonly Vec2[] {
  if (!c) return pts;
  const r = Math.hypot(pts[0]!.x - c.x, pts[0]!.y - c.y);
  const most = r > 1 ? 2 * Math.acos(1 - 1 / r) : Math.PI;
  return pts.flatMap((p, i) => {
    const q = pts[i - 1];
    if (!q) return [p];
    const a0 = Math.atan2(q.y - c.y, q.x - c.x);
    const sw = Math.atan2(Math.sin(Math.atan2(p.y - c.y, p.x - c.x) - a0), Math.cos(Math.atan2(p.y - c.y, p.x - c.x) - a0));
    const n = Math.ceil(Math.abs(sw) / most);
    return Array.from({ length: Math.max(1, n) }, (_, k) => (k + 1 >= n ? p : { x: c.x + r * Math.cos(a0 + (sw * (k + 1)) / n), y: c.y + r * Math.sin(a0 + (sw * (k + 1)) / n) }));
  });
}

export const cornersOf = (r: Seat, x: { x: number; s: Shape }): Vec2[] => seated(r, x, x.s.pts);
const centre = (r: Seat, x: { x: number; s: Shape }): Vec2 => ((q) => ({ x: (q[0]!.x + q[2]!.x) / 2, y: (q[0]!.y + q[2]!.y) / 2 }))(cornersOf(r, x));
/** 블록을 놓을 자리(mm)와 돌릴 각 */
function baseOf(r: Seat, x: { x: number; s: Shape }): [Vec2, number] {
  const [p, q] = seated(r, x, x.s.pts);
  return [p!, Math.atan2(q!.y - p!.y, q!.x - p!.x)];
}
/** 넣을 때의 규칙으로 줄 하나를 놓아 본다. 굽었으면 호를 따라 */
function layRow({ at, turn, side, bend }: Seat, long: number, kinds: (i: number) => Kind, rules: Rules, things: Things): ReturnType<typeof alongLine> & { moved?: number } {
  return bend ? alongArc({ at, turn, side, bend }, long, kinds, rules, things) : alongLine(at, { x: at.x + long * Math.cos(turn), y: at.y + long * Math.sin(turn) }, side, kinds, rules, things);
}
/** 줄을 놓을 길의 점. 앞의 점에서 호로 오면 그 가운데와 도는 각이 든다 */
export interface Way extends Vec2 {
  arc?: { c: Vec2; sw: number };
}
const rowMark = (r: NewRow, cfg: ParkCfg): Omit<BayMark, 'kind' | 'x' | 'i' | 'n' | 'auto' | 'start'> => ({ row: r.row, seq: r.seq, side: r.side, angle: cfg.angle, lean: r.lean, long: r.long, aisle: cfg.aisle, clear: cfg.clear, back: cfg.back, bend: r.bend ?? 0, area: r.area ?? '' });
/** 놓을 차례 i의 종류: 남아 있는 것은 제 종류, 빠진 차례와 그 뒤는 base */
const kindsWith = (kinds: readonly Kind[], at: readonly number[], base: Kind, i: number): Kind => ((k) => (k < 0 ? base : kinds[k]!))(at.indexOf(i));
/** 번호들의 머리글: 수를 뺀 앞의 글이 가장 많은 것 */
function headOf(list: readonly string[], or: string): string {
  const by = new Map<string, number>();
  for (const n of list) ((m) => m && by.set(m[1]!, (by.get(m[1]!) ?? 0) + 1))(/^(.*?)\d+$/.exec(n));
  return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? or;
}
const lots = new WeakMap<DocState, Parking>();
export function parkingOf(app: App, st: DocState): Parking {
  let s = lots.get(st);
  if (!s) lots.set(st, (s = new Parking(app, st)));
  if (s.late) s.load();
  return s;
}
lateLists.add(async (app, st): Promise<LateThing[]> => {
  const s = lots.get(st);
  if (!s?.tabled) return [];
  await app.ensureScene(st, MODEL_SPACE);
  if (s.late) s.load();
  return (await s.tableLate()) ? [{ text: uiText('도면과 다른 주차 구획의 표'), fix: (ctx) => s.refit(ctx) }] : [];
});
