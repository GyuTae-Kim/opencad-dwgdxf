/**
 * 점 번호와 좌표표(POINTSET — 803차)의 차례: 점을 모으고, 번호를 매기고, 도면에 번호와 표를 넣고, 도면을 고친 뒤 다시 맞추고, 파일로 주고받는다. 판과 화면의 그림은 pointset-ui.ts, 셈은 edit/points.
 * AutoCAD에는 좌표를 하나씩 읽는 ID와, 고른 객체의 자리를 표로 뽑는 데이터 추출이 있다. 번호를 달고 측량 좌표로 바꾸고 잰 좌표와 견주는 것은 찾지 못했다: 규칙은 모두 정한 것이다.
 *  - 점과 번호는 모형에 있고 도면이 간직한다: 번호는 여러 줄 문자이고 표지를 단다(edit/points/mark.ts). 번호의 글을 도면에서 고치면 그것이 그 점의 번호다
 *  - 지시선은 옛 지시선(LEADER)이다: 다중 지시선은 2004 형식까지의 파일에 적을 수 없어, 저장하면 선과 글로 나뉘고 표지를 잃는다. 문자를 주석으로 이어 두어 글을 옮기면 끝이 따라간다
 *  - 도면을 고치면 점마다 제 객체의 그 점이 어디로 갔는지 본다. 저절로 바꾸지 않고, 달라진 것을 말하고 누를 때 한 번에 맞춘다
 *  - 좌표를 적는 법은 파일마다 기억하고, 넣은 표에도 적어 둔다
 */
import { leaderCount, leaderVertices, pack3 } from '../core/flat3';
import type { Entity, Layer, LeaderEntity, MTextEntity, Vec3 } from '../core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { slotLines } from '../edit/annot/textslots';
import { applyOverrides } from '../edit/annot/override';
import { missingAppOps } from '../edit/editcmds2/appid';
import { type Border, borderOf } from '../edit/points/border';
import { type Col, type Matched, type Row, type Twist, columnsOf, matched, twistOf, twisted } from '../edit/points/files';
import { type Frame, type Pt, dms, fitTwo, fixed, readAngle, told } from '../edit/points/frame';
import { POINT_APP, isPointMark, pointMark, readPointMark, readTableMark, tableMark } from '../edit/points/mark';
import { ORDERS, type Order, namer, nextNumber, ordered, plainName, spacing } from '../edit/points/names';
import { type Box, boxOf, placeNumbers } from '../edit/points/place';
import type { EditOp } from '../edit/session';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { sheetWord } from './drawntext';
import { fileGet, filePut } from './filekeep';
import { uiText } from './i18n-text';
import { unlockedOnly, validLayerName } from './layers';
import { type Found, POINT_KINDS, type PointKind, gather } from './pointgather';
import { textsIn } from './roomtext';
import { cellText } from './tablefit';
import { nameOrder } from './nameorder';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';
import { currentUcs, isWorld, ucsFrame, ucsOrigin } from './ucs';

const KEY = 'opencad.pointset.v1';

export type Base = 'world' | 'ucs' | 'point' | 'two';
export const BASES: readonly Base[] = ['world', 'ucs', 'point', 'two'];
/** 적는 단위: INSUNITS의 번호. 0 = 도면 단위 그대로 */
export const UNITS: readonly number[] = [6, 4, 5, 2, 21, 1, 0];

/** 좌표를 적는 법 */
export interface How {
  base: Base;
  ne: boolean;
  unit: number;
  places: number;
  z: boolean;
  /** 도면의 높이 0이 실제로 얼마인지(적는 단위) */
  rise: number;
  /** 고른 때의 UCS */
  ucs: { x: number; y: number; z: number; turn: number };
  /** 도면의 기준점 둘과 그 실제 좌표(x = E, y = N) */
  a: Pt | null;
  b: Pt | null;
  A: Pt | null;
  B: Pt | null;
  /** 도면의 위쪽이 북에서 시계 방향으로 돈 각(적은 글) */
  north: string;
}
export interface PointCfg {
  prefix: string;
  start: number;
  digits: number;
  order: Order;
  kinds: PointKind[];
  inner: boolean;
  /** 한자리로 볼 거리(도면 단위) */
  same: number;
  /** 단위가 없는 도면의 단위 하나(mm). 0이면 모른다 */
  mm: number;
  /** 번호의 글자 높이(도면 단위). 0이면 도면의 글에서 */
  height: number;
  layer: string;
  cols: string;
  head: boolean;
  /** 잰 좌표의 허용 차(적는 단위) */
  limit: number;
}

export interface Pin {
  id: number;
  no: string;
  note: string;
  p: Vec3;
  src: string;
  /** src의 객체의 점의 수 */
  of: number;
  /** 넣은 번호의 핸들 */
  label: string | null;
  /** new 아직 넣지 않음, put 그대로, moved 점이 옮겨감(p는 새 자리), gone 그 점이 도면에 없음 */
  state: 'new' | 'put' | 'moved' | 'gone';
  /** 도면에 적힌 번호나 설명과 다르다 */
  edited: boolean;
}
export interface Lot {
  key: string;
  /** 귀마다의 점 */
  pins: Pin[];
  border: Border;
  layer: string;
}
export interface Gaps extends Matched {
  name: string;
  rows: Row[];
  bad: number[];
  /** 읽는 법을 바꾼 것과, 바꾸면 맞을 것 */
  twist: Twist;
  hint: Twist | null;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const num = (v: unknown, or: number, test: (n: number) => boolean = () => true): number => (isNum(v) && test(v) ? v : or);
const pt = (v: unknown): Pt | null => ((o) => (isNum(o?.x) && isNum(o?.y) ? { x: o.x, y: o.y } : null))(v as Partial<Pt> | null);
const oneOf = <T>(v: unknown, of: readonly T[], or: T): T => of.find((x) => x === v) ?? or;
const text = (v: unknown, or: string): string => (typeof v === 'string' ? v.slice(0, 80) : or);
const far = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const slack = (p: Pt): number => 1e-6 + 1e-11 * Math.max(Math.abs(p.x), Math.abs(p.y));
const pathOf = (src: string): string => src.slice(0, src.lastIndexOf('#'));
const partOf = (src: string): number => Number(src.slice(src.lastIndexOf('#') + 1));
/** 지시선의 두 끝: 점과 글 쪽 */
const endsOf = (e: LeaderEntity | undefined): [Vec3, Vec3] | null => (e && leaderCount(e) > 1 ? ((v) => [v[0]!, v.at(-1)!] as [Vec3, Vec3])(leaderVertices(e)) : null);

function readHow(v: unknown, first: How): How {
  const o = (typeof v === 'object' && v ? v : {}) as Record<string, unknown>;
  const u = (o.ucs ?? {}) as Record<string, unknown>;
  return {
    base: oneOf(o.base, BASES, first.base),
    ne: typeof o.ne === 'boolean' ? o.ne : first.ne,
    unit: oneOf(o.unit, UNITS, first.unit),
    places: num(o.places, first.places, (n) => Number.isInteger(n) && n >= 0 && n <= 6),
    z: typeof o.z === 'boolean' ? o.z : first.z,
    rise: num(o.rise, 0),
    ucs: isNum(u.x) && isNum(u.y) && isNum(u.turn) ? { x: u.x, y: u.y, z: num(u.z, 0), turn: u.turn } : first.ucs,
    a: pt(o.a),
    b: pt(o.b),
    A: pt(o.A),
    B: pt(o.B),
    north: text(o.north, '0'),
  };
}

/** 도면에 넣은 번호 하나 */
interface Label {
  text: MTextEntity;
  leader?: LeaderEntity;
}
const written = (e: MTextEntity): string => slotLines(e.text, 'mtext').replace(/\s*\n\s*/g, ' ').trim();

/** 가까운 점을 칸에서 찾는다 */
class Near<T extends { p: Vec3 }> {
  private readonly cells = new Map<string, T[]>();
  constructor(private readonly tol: number, list: Iterable<T> = []) {
    for (const x of list) this.add(x);
  }
  private at = (v: number): number => Math.floor(v / (2 * this.tol));
  add(x: T): void {
    const k = `${this.at(x.p.x)} ${this.at(x.p.y)}`;
    const had = this.cells.get(k);
    if (had) had.push(x);
    else this.cells.set(k, [x]);
  }
  find(p: Vec3, z: boolean): T | undefined {
    let best: T | undefined;
    for (let i = this.at(p.x) - 1; i <= this.at(p.x) + 1; i++) for (let j = this.at(p.y) - 1; j <= this.at(p.y) + 1; j++) for (const x of this.cells.get(`${i} ${j}`) ?? []) if (far(x.p, p) <= this.tol && (!z || Math.abs(x.p.z - p.z) <= this.tol) && (!best || far(x.p, p) < far(best.p, p))) best = x;
    return best;
  }
}

export class PointSet {
  how: How;
  cfg: PointCfg;
  pins: Pin[] = [];
  lots: Lot[] = [];
  gaps: Gaps | null = null;
  /** 베껴진 번호: 같은 점의 번호가 둘 넘게 있어 뒤의 것은 이 목록에 들지 않는다 */
  copies = 0;
  /** 도면 단위 하나의 mm. 모르면 null */
  mm: number | null = null;
  /** 번호의 문자 → 그 지시선 */
  private leaders = new Map<string, LeaderEntity>();
  private serial = 0;
  private gen = -1;

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const kept = (fileGet(KEY, st) ?? {}) as { how?: unknown; cfg?: Record<string, unknown> };
    const u = currentUcs(st);
    const mm = INSUNITS_NAMES[unitSettings(st.doc).insunits]?.mm;
    const first: How = { base: isWorld(u) ? 'world' : 'ucs', ne: false, unit: mm ? 6 : 0, places: 3, z: false, rise: 0, ucs: { x: u.ox, y: u.oy, z: ucsOrigin(st).z, turn: u.angle }, a: null, b: null, A: null, B: null, north: '0' };
    this.how = readHow(kept.how ?? this.tables().map((t) => t.how).find(Boolean), first);
    const c = kept.cfg ?? {};
    this.cfg = {
      prefix: text(c.prefix, 'P'),
      start: num(c.start, 1, (n) => Number.isInteger(n) && n >= 0),
      digits: num(c.digits, 2, (n) => Number.isInteger(n) && n >= 1 && n <= 8),
      order: oneOf(c.order, ORDERS, 'rows'),
      kinds: Array.isArray(c.kinds) ? POINT_KINDS.filter((k) => (c.kinds as unknown[]).includes(k)) : [...POINT_KINDS],
      inner: c.inner === true,
      same: num(c.same, mm ? 1 / mm : 0.001, (n) => n > 0),
      mm: num(c.mm, 0, (n) => n > 0),
      height: num(c.height, 0, (n) => n > 0),
      layer: text(c.layer, '') || uiText('점번호'),
      cols: columnsOf(text(c.cols, ''))?.join('') ?? 'PNEZD',
      head: c.head !== false,
      limit: num(c.limit, 0.01, (n) => n > 0),
    };
    this.load();
  }

  /** 도면이 바뀌었는지 */
  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  set(to: { how?: Partial<How>; cfg?: Partial<PointCfg> }): void {
    Object.assign(this.how, to.how);
    Object.assign(this.cfg, to.cfg);
    filePut(KEY, this.st, { how: this.how, cfg: this.cfg });
    this.refresh();
  }
  /** 지금의 UCS를 적는 좌표로 */
  takeUcs(): void {
    const u = currentUcs(this.st);
    this.set({ how: { base: 'ucs', ucs: { x: u.ox, y: u.oy, z: ucsOrigin(this.st).z, turn: u.angle } } });
  }

  // --- 좌표 ---------------------------------------------------------------------------

  /** 도면 단위가 적는 단위로 얼마인지. 단위를 몰라 셈할 수 없으면 1 */
  private get k(): number {
    const to = INSUNITS_NAMES[this.how.unit]?.mm;
    return to && this.mm ? this.mm / to : 1;
  }
  /** 적는 단위의 이름. 도면 단위 그대로거나 도면의 단위를 모르면 빈 글 */
  get unit(): string {
    return this.how.unit && this.mm ? INSUNITS_NAMES[this.how.unit]!.abbr : (INSUNITS_NAMES[unitSettings(this.st.doc).insunits]?.abbr ?? '');
  }
  /** 두 점에 맞춘 뒤 둘째 점에 남는 차(실제 거리 − 도면의 거리)와 그 거리 */
  get fit(): { gap: number; real: number } | null {
    const { a, b, A, B } = this.how;
    return this.how.base === 'two' && a && b && A && B ? fitTwo(this.k, a, b, A, B) : null;
  }
  /** 좌표의 틀. 기준점을 다 넣지 않았으면 null */
  get frame(): Frame | null {
    const { how, k } = this;
    const zero = { x: 0, y: 0 };
    if (how.base === 'ucs') return { k, from: how.ucs, to: zero, turn: -how.ucs.turn, rise: how.rise - how.ucs.z * k };
    if (how.base === 'world') return { k, from: zero, to: zero, turn: 0, rise: how.rise };
    if (!how.a || !how.A) return null;
    const north = readAngle(how.north);
    const turn = how.base === 'two' ? (how.b && how.B ? fitTwo(k, how.a, how.b, how.A, how.B)?.turn : undefined) : north === null ? undefined : -north;
    return turn === undefined ? null : { k, from: how.a, to: how.A, turn, rise: how.rise };
  }
  row(x: Pin, f: Frame): Row {
    return { no: x.no, p: told(f, x.p), z: this.how.z ? x.p.z * f.k + f.rise : null, note: x.note };
  }
  /** 적을 점들. 도면에 없는 점은 뺀다 */
  rows(): Row[] {
    const f = this.frame;
    return f ? this.alive().map((x) => this.row(x, f)) : [];
  }
  alive = (): Pin[] => this.pins.filter((x) => x.state !== 'gone');
  /** 어느 좌표인지 */
  basis(word: (ko: string) => string): string {
    const { base } = this.how;
    return word(base === 'world' ? '표준좌표(WCS)' : base === 'ucs' ? '사용자 좌표(UCS)' : base === 'point' ? '기준점에 맞춘 좌표' : '두 점에 맞춘 좌표');
  }
  /** 두 좌표의 이름: 첫째가 표의 왼쪽 */
  get axes(): [string, string] {
    return this.how.ne ? ['N', 'E'] : ['X', 'Y'];
  }

  // --- 도면에서 읽기 ----------------------------------------------------------------------

  private *own(): Generator<Entity> {
    for (const e of this.st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) if (e.xdata && isPointMark(e)) yield e;
  }
  /** 넣은 표들: 모형과 배치 어디에나 */
  private tables(): { e: Entity; key: string; how: unknown }[] {
    return [...this.st.doc.blocks].flatMap(([k, b]) => (/^\*(MODEL|PAPER)_SPACE/i.test(k) ? b.entities.flatMap((e) => ((e.type === 'ACAD_TABLE' || e.type === 'INSERT') && isPointMark(e) ? ((m) => (m ? [{ e, ...m }] : []))(readTableMark(e)) : [])) : []));
  }

  /** 도면을 다시 읽는다. 아직 넣지 않은 점과 넣지 않은 고침은 남고, 도면에서 사라진 번호(명령 취소 · 지우기)는 아직 넣지 않은 점으로 돌아간다 */
  load(): void {
    const { st } = this;
    this.gen = st.gen;
    this.mm = INSUNITS_NAMES[unitSettings(st.doc).insunits]?.mm ?? (this.cfg.mm || null);
    const had = new Map(this.pins.flatMap((x) => (x.label ? [[x.label, x] as const] : [])));
    const seen = new Set<string>();
    this.copies = 0;
    const put: Pin[] = [];
    this.leaders.clear();
    for (const e of st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) if (e.type === 'LEADER' && e.annotation) this.leaders.set(e.annotation, e);
    for (const e of this.own()) {
      const m = e.type === 'MTEXT' ? readPointMark(e) : null;
      if (!m || e.type !== 'MTEXT') continue;
      // 베낀 번호는 객체의 점도 자리도 같다. 귀를 더해 차례가 밀린 것은 자리가 다르다
      const key = `${m.src}\n${m.at.join()}${m.src ? '' : `\n${m.no}`}`;
      if (seen.has(key)) {
        this.copies++;
        continue;
      }
      seen.add(key);
      const no = written(e) || m.no;
      const was = had.get(e.handle);
      const tip = endsOf(this.leaders.get(e.handle))?.[0];
      const p = { x: m.at[0], y: m.at[1], z: m.at[2] };
      const pin: Pin = { id: was?.id ?? ++this.serial, no, note: m.note, p, src: m.src, of: m.of, label: e.handle, state: 'put', edited: false };
      if (was?.edited) Object.assign(pin, { no: was.no, note: was.note, edited: was.no !== no || was.note !== m.note });
      // 찍은 점은 지시선의 끝이 그 점이다. 객체의 점은 끝이 떨어졌으면 돌려놓을 것이다
      if (tip && far(tip, p) > slack(p)) Object.assign(pin, m.src ? { state: 'moved' } : { state: 'moved', p: { ...tip, z: p.z } });
      put.push(pin);
    }
    const near = new Near(this.cfg.same, put);
    const loose = this.pins.filter((x) => (!x.label || !st.doc.entityIndex.has(x.label)) && !near.find(x.p, this.how.z));
    for (const x of loose) if (x.label) Object.assign(x, { label: null, state: 'new', edited: false });
    this.pins = [...put, ...loose];
    this.follow();
    this.refresh();
  }
  private labelOf = (x: Pin): MTextEntity | null => ((e) => (e?.type === 'MTEXT' ? e : null))(x.label ? this.st.doc.entityIndex.get(x.label) : undefined);

  /** 점마다 제 객체의 그 점이 어디로 갔는지 */
  private follow(): void {
    const by = new Map<string, Pin[]>();
    for (const x of this.pins) if (x.src) ((k) => void (by.get(k)?.push(x) ?? by.set(k, [x])))(pathOf(x.src));
    const now = new Map<string, Found[]>();
    for (const f of this.ends(new Set([...by.keys()].map((k) => k.split('/')[0]!)))) ((k) => void (now.get(k)?.push(f) ?? now.set(k, [f])))(pathOf(f.src));
    for (const [path, pins] of by) {
      const list = now.get(path) ?? [];
      const at = new Map(list.map((f) => [partOf(f.src), f]));
      const trusted = (x: Pin): Found | undefined => ((f) => (f && f.of === x.of ? f : undefined))(at.get(partOf(x.src)));
      const go = (x: Pin, f: Found): void => {
        const moved = far(f, x.p) > slack(x.p) || Math.abs(f.z - x.p.z) > slack(x.p);
        if (moved) Object.assign(x, { p: { x: f.x, y: f.y, z: f.z }, ...(x.label ? { state: 'moved' } : {}) });
        else if (x.state === 'gone') x.state = x.label ? 'put' : 'new';
        [x.src, x.of] = [f.src, f.of];
      };
      // 통째로 옮겼다: 저마다 제 차례의 점을 따라간다. 귀를 더하거나 빼 차례가 밀렸으면, 모든 점이 한 거리만큼 옮겨 앉는 자리를 찾는다
      const whole = this.shifted(pins, list, trusted);
      if (whole) {
        pins.forEach((x, i) => go(x, whole[i]!));
        continue;
      }
      // 제자리에 있는 점을 먼저, 남은 것은 귀의 수가 그대로일 때만 차례로
      const left = new Set(list);
      const rest = pins.filter((x) => {
        const f = [...left].find((q) => far(q, x.p) <= slack(x.p));
        if (f) {
          left.delete(f);
          go(x, f);
        }
        return !f;
      });
      for (const x of rest) {
        const f = ((q) => (q && left.has(q) ? q : rest.length === 1 && left.size === 1 ? [...left][0] : undefined))(trusted(x));
        if (f) {
          left.delete(f);
          go(x, f);
        } else x.state = 'gone';
      }
    }
  }
  /** 점마다의 새 자리: 모든 점이 같은 거리만큼 옮겼을 때(제자리도 그렇다). 아니면 null. 일의 양: 귀의 수. 어긋난 거리는 대개 첫 점이나 둘째 점에서 그친다 */
  private shifted(pins: readonly Pin[], list: readonly Found[], trusted: (x: Pin) => Found | undefined): Found[] | null {
    if (!list.length) return null;
    const tol = 4 * slack(pins[0]!.p);
    const own = pins.map(trusted);
    const by = (f: Found, x: Pin): Pt => ({ x: f.x - x.p.x, y: f.y - x.p.y });
    if (own[0] && own.every((f, i) => f && far(by(f, pins[i]!), by(own[0]!, pins[0]!)) <= tol)) return own as Found[];
    const near = new Near<{ p: Vec3; f: Found }>(tol, list.map((f) => ({ p: f, f })));
    const seat = (d: Pt): Found[] | null => {
      const out: Found[] = [];
      for (const x of pins) {
        const f = near.find({ x: x.p.x + d.x, y: x.p.y + d.y, z: 0 }, false)?.f;
        if (!f) return null;
        out.push(f);
      }
      return out;
    };
    const still = seat({ x: 0, y: 0 });
    if (still || pins.length < 2) return still;
    for (const f of list) {
      const got = seat(by(f, pins[0]!));
      if (got) return got;
    }
    return null;
  }
  private seen: { gen: number; by: Map<string, Found[]> } = { gen: -1, by: new Map() };
  /** 그 맨 위 객체들의 점 모두. 도면이 그대로면 다시 읽지 않는다 */
  private ends(tops: ReadonlySet<string>): Found[] {
    const { st } = this;
    if (this.seen.gen !== st.gen) this.seen = { gen: st.gen, by: new Map() };
    const { by } = this.seen;
    const need = [...tops].filter((h) => !by.has(h));
    const picker = need.length ? this.app.pickerFor(st, MODEL_SPACE) : null;
    if (picker) for (const h of need) ((e) => by.set(h, e ? gather(st, picker, [e], { kinds: new Set(POINT_KINDS), inner: true }) : []))(st.doc.entityIndex.get(h));
    return [...tops].flatMap((h) => by.get(h) ?? []);
  }

  /** 목록에서 나온 것들: 번호의 차례와, 경계와, 잰 좌표와의 차 */
  private refresh(): void {
    this.pins.sort((a, b) => nameOrder(a.no, b.no) || a.id - b.id);
    this.lots = this.borders();
    if (this.gaps) this.gaps = this.compare(this.gaps);
  }

  /** 귀마다 번호가 있는 닫힌 폴리선 */
  private borders(): Lot[] {
    const f = this.frame;
    const alive = this.alive();
    if (!f || alive.length < 2) return [];
    const tops = new Set(alive.flatMap((x) => (x.src ? [x.src.split(/[/#]/)[0]!] : [])));
    const paths = new Map<string, Found[]>();
    for (const e of this.ends(tops)) if (e.kind === 'vertex') ((k) => void (paths.get(k)?.push(e) ?? paths.set(k, [e])))(pathOf(e.src));
    const near = new Near(this.cfg.same, alive);
    return [...paths].flatMap(([key, list]): Lot[] => {
      // 끝점이 첫 점과 겹친 폴리선도 닫힌 것이다. 겹친 귀는 하나로 본다
      const at = (q: Found): Vec3 => ({ x: q.x, y: q.y, z: q.z });
      const shut = list[0]!.closed || (list.length > 3 && far(list[0]!, list.at(-1)!) <= this.cfg.same);
      const own = list.filter((q, i) => far(q, list[(i + 1) % list.length]!) > this.cfg.same);
      if (!shut || own.length < 2 || own.some((q) => Number.isNaN(q.bulge)) || (own.length === 2 && !own.some((q) => q.bulge))) return [];
      const pins = own.map((q) => near.find(at(q), false));
      if (pins.some((x) => !x)) return [];
      return [{ key, pins: pins as Pin[], layer: own[0]!.layer, border: borderOf(own.map((q, i) => ({ p: told(f, pins[i]!.p), bulge: q.bulge ?? 0 })), this.how.places) }];
    });
  }

  // --- 점과 번호 ---------------------------------------------------------------------------

  /** 모형에서 고르는 도면층과 블록마다의 점의 수 */
  choices(): { layers: [string, number][]; blocks: [string, number][] } {
    const [layers, blocks] = [new Map<string, number>(), new Map<string, number>()];
    for (const f of this.everything()) {
      layers.set(f.layer, (layers.get(f.layer) ?? 0) + 1);
      if (f.kind === 'block') blocks.set(f.block, (blocks.get(f.block) ?? 0) + 1);
    }
    const sorted = (m: Map<string, number>): [string, number][] => [...m].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
    return { layers: sorted(layers), blocks: sorted(blocks) };
  }
  private everything(): Found[] {
    return this.found(this.st.doc.blocks.get(MODEL_SPACE)?.entities ?? []);
  }
  private found(tops: readonly Entity[]): Found[] {
    const picker = this.app.pickerFor(this.st, MODEL_SPACE);
    return picker ? gather(this.st, picker, tops, { kinds: new Set(this.cfg.kinds), inner: this.cfg.inner }, isPointMark) : [];
  }
  addFrom(tops: readonly string[]): { added: number; same: number } {
    return this.add(this.found(tops.flatMap((h) => ((e) => (e ? [e] : []))(this.st.doc.entityIndex.get(h)))));
  }
  addBy(what: 'layer' | 'block', name: string): { added: number; same: number } {
    return this.add(this.everything().filter((f) => (what === 'layer' ? f.layer === name : f.kind === 'block' && f.block === name)));
  }
  /** 찍은 점. on = 스냅이 알린 객체의 길. 그 객체의 점이면 객체를 따라간다 */
  addPoint(p: Pt, z: number, on?: readonly string[]): { added: number; same: number } {
    const own = on?.length ? this.ends(new Set([on[0]!])).find((f) => far(f, p) <= 10 * slack(p) && pathOf(f.src).split('/').at(-1) === on.at(-1)) : undefined;
    return this.add([own ?? { x: p.x, y: p.y, z, kind: 'node', src: '', layer: '', block: '', of: 1 }], 'pick');
  }

  private add(found: readonly Found[], order = this.cfg.order): { added: number; same: number } {
    const near = new Near<{ p: Vec3 }>(this.cfg.same, this.alive());
    const fresh = ordered(found, order, currentUcs(this.st).angle).map((i) => found[i]!).filter((f) => {
      const p = { x: f.x, y: f.y, z: f.z };
      if (near.find(p, this.how.z)) return false;
      near.add({ p });
      return true;
    });
    const next = this.names();
    for (const f of fresh) this.pins.push({ id: ++this.serial, no: next(), note: f.block, p: { x: f.x, y: f.y, z: f.z }, src: f.src, of: f.of, label: null, state: 'new', edited: false });
    this.refresh();
    return { added: fresh.length, same: found.length - fresh.length };
  }
  private names(): () => string {
    const { prefix, start, digits } = this.cfg;
    const used = this.pins.map((x) => x.no);
    return namer(prefix, nextNumber(prefix, used, start), digits, new Set(used.map(plainName)));
  }
  /** 앞글자가 지금 고른 것과 다른 번호가 있는지 */
  get mixed(): boolean {
    const own = this.alive().filter((x) => this.mine(x)).length;
    return own > 0 && own < this.alive().length;
  }
  private mine = (x: Pin): boolean => ((n, head) => n.startsWith(head) && /^\d+$/.test(n.slice(head.length)))(plainName(x.no), plainName(this.cfg.prefix));
  /** 번호를 지금 규칙으로 다시 매긴다. all이 아니면 지금 앞글자의 것만. 도면에는 「넣기」를 눌러야 바뀐다 */
  renumber(all = true): void {
    const { prefix, start, digits, order } = this.cfg;
    const list = this.alive().filter((x) => all || this.mine(x));
    const going = new Set(list);
    const next = namer(prefix, start, digits, new Set(this.alive().flatMap((x) => (going.has(x) ? [] : [plainName(x.no)]))));
    const sorted = ordered(list.map((x) => x.p), order, currentUcs(this.st).angle).map((i) => list[i]!);
    for (const x of sorted) this.rename(x, { no: next() });
    this.refresh();
  }
  private rename(x: Pin, to: { no?: string; note?: string }): void {
    Object.assign(x, to);
    const m = this.labelOf(x);
    x.edited = !!m && (written(m) !== x.no || readPointMark(m)?.note !== x.note);
  }
  edit(x: Pin, to: { no?: string; note?: string }): void {
    this.rename(x, to);
    this.refresh();
  }
  /** 두 번 쓴 번호들 */
  twice(): string[] {
    const n = new Map<string, number>();
    for (const x of this.alive()) n.set(plainName(x.no), (n.get(plainName(x.no)) ?? 0) + 1);
    return [...new Set(this.alive().flatMap((x) => (n.get(plainName(x.no))! > 1 ? [x.no] : [])))];
  }
  /** 목록에서 뺀다. 도면에 넣은 번호는 지운다. 잠긴 도면층의 것은 남는다 */
  remove(list: readonly Pin[]): number {
    const going = new Set(list);
    const free = new Set(unlockedOnly(this.app, list.flatMap((x) => (x.label ? [x.label] : []))));
    const ops = this.erasing(free);
    if (ops.length) this.st.session.commit({ label: 'POINTSET', ops });
    this.pins = this.pins.filter((x) => !going.has(x) || (x.label && !free.has(x.label)));
    this.load();
    return list.length - this.pins.filter((x) => going.has(x)).length;
  }
  /** 번호와 그 지시선 */
  private erasing(labels: ReadonlySet<string>): EditOp[] {
    const gone = new Set([...labels].flatMap((h) => [h, ...((l) => (l ? [l.handle] : []))(this.leaders.get(h))]));
    const own = this.st.doc.blocks.get(MODEL_SPACE)!.entities;
    const ops: EditOp[] = [];
    if (gone.size) for (let index = own.length - 1; index >= 0; index--) if (gone.has(own[index]!.handle)) ops.push({ kind: 'remove', block: MODEL_SPACE, entity: own[index]!, index });
    return ops;
  }

  // --- 도면에 넣기 --------------------------------------------------------------------------

  /** 번호의 글자 높이: 고른 것, 이미 넣은 것, 도면의 글, 점들의 사이의 차례로 */
  get height(): number {
    if (this.cfg.height) return this.cfg.height;
    const put = this.pins.map((x) => this.labelOf(x)?.height ?? 0).find((v) => v > 0);
    if (put) return put;
    const said = middleTextHeight(this.st.doc.blocks.get(MODEL_SPACE)?.entities ?? []);
    if (said) return said;
    const b = boxOf(this.pins.length ? this.pins.map((x) => x.p) : [{ x: 0, y: 0 }]);
    // 이웃한 점 사이에 번호가 들 만큼
    const near = spacing(this.pins.map((x) => x.p)) / 6 || Infinity;
    return Math.min(Math.max(b.x1 - b.x0, b.y1 - b.y0) / 60, near) || (this.mm ? 250 / this.mm : 2.5);
  }

  /** 도면에 할 일: 새로 넣기 · 옮기거나 고치기 · 없어진 점의 번호 지우기 */
  get pending(): { fresh: number; moved: number; edited: number; gone: number } {
    const n = (f: (x: Pin) => boolean): number => this.pins.filter(f).length;
    return { fresh: n((x) => x.state === 'new'), moved: n((x) => x.state === 'moved'), edited: n((x) => x.edited && x.state !== 'moved' && x.state !== 'gone'), gone: n((x) => x.state === 'gone') };
  }
  /** 넣은 표 가운데 지금과 다른 것의 수 */
  async lateTables(): Promise<number> {
    const word = await this.words();
    return this.tables().filter(({ e, key }) => ((t) => !!t && tableDiffers(this.st.doc, placedTable(this.st.doc, e.handle), () => t))(this.texts(key, word))).length;
  }

  /** 번호를 넣고, 달라진 번호와 표를 맞춘다. 한 번에 되돌려진다 */
  async put(ctx: CommandContext): Promise<{ fresh: number; fixed: number; gone: number; tables: number; held: number }> {
    const { app, st } = this;
    const none = { fresh: 0, fixed: 0, gone: 0, tables: 0, held: 0 };
    const word = await this.words();
    if (app.active !== st || st.space !== MODEL_SPACE) return none;
    const { doc, session } = st;
    const h = this.height;
    const cfg = { ...this.cfg };
    // 귀를 더해 차례만 밀린 번호는 표지만 새로 적는다
    const slid = (x: Pin): boolean => x.state === 'put' && !x.edited && ((m) => !!m && (m.src !== x.src || m.of !== x.of))(((e) => e && readPointMark(e))(this.labelOf(x)));
    const changing = this.pins.filter((x) => x.label && (x.state !== 'put' || x.edited || slid(x)));
    const free = new Set(unlockedOnly(app, changing.map((x) => x.label!)));
    const ops: EditOp[] = [...missingAppOps(doc, [POINT_APP], () => session.newHandle())];
    const out = { ...none, held: changing.filter((x) => !free.has(x.label!) && !slid(x)).length };
    // 없어진 점의 번호
    const gone = new Set(changing.filter((x) => x.state === 'gone' && free.has(x.label!)).map((x) => x.label!));
    for (const o of this.erasing(gone)) ops.push(o);
    out.gone = gone.size;
    // 옮긴 점과 고친 번호: 글과 점 사이의 거리는 사람이 옮긴 그대로 둔다
    const now = new Map<Pin, Label>();
    for (const x of changing) {
      const e = this.labelOf(x);
      if (x.state === 'gone' || !free.has(x.label!) || !e) continue;
      const leader = this.leaders.get(e.handle);
      const after = this.refit(e, leader, x);
      now.set(x, after);
      ops.push({ kind: 'modify', block: MODEL_SPACE, before: e, after: after.text });
      if (leader && after.leader !== leader) ops.push({ kind: 'modify', block: MODEL_SPACE, before: leader, after: after.leader! });
      if (!slid(x)) out.fixed++;
    }
    const fresh = this.pins.filter((x) => x.state === 'new');
    if (fresh.length) {
      const layer = validLayerName(cfg.layer) === null ? cfg.layer.trim() : uiText('점번호');
      const had = doc.layers.get(tableKey(layer));
      if (!had) ops.push({ kind: 'layer', key: tableKey(layer), before: null, after: { name: layer, handle: session.newHandle(), flags: 0, color: { aci: 1 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
      const labels = this.pins.flatMap((x): Label[] => ((e) => (e && !gone.has(e.handle) ? [now.get(x) ?? { text: e, leader: this.leaders.get(e.handle) }] : []))(this.labelOf(x)));
      const owner = doc.blocks.get(MODEL_SPACE)!.recordHandle;
      for (const { text: t, leader } of this.drawnLabels(fresh, h, labels, had?.name ?? layer)) {
        [t.handle, leader!.handle] = [session.newHandle(), session.newHandle()];
        t.reactors = [leader!.handle];
        leader!.annotation = t.handle;
        for (const entity of [leader!, t]) ops.push({ kind: 'add', block: MODEL_SPACE, entity: { ...entity, ...(owner ? { owner } : {}) } });
      }
      out.fresh = fresh.length;
    }
    if (ops.some((o) => o.kind !== 'layer' && o.kind !== 'appId')) session.commit({ label: 'POINTSET', ops, group: ctx.group });
    // 넣은 점들은 도면에서 다시 읽는다
    this.pins = this.pins.filter((x) => x.label && !gone.has(x.label));
    this.load();
    const fits = this.tables().flatMap(({ e, key }): EditOp[] => {
      const [t, own] = [placedTable(doc, e.handle), this.texts(key, word)];
      if (!t || !own || !tableDiffers(doc, t, () => own)) return [];
      const made = refitOps(app, st, t, own);
      if (made.length) out.tables++;
      else out.held++;
      return made;
    });
    if (fits.length) session.commit({ label: 'POINTSET', ops: fits, group: ctx.group });
    this.gen = st.gen;
    return out;
  }

  /** 넣은 번호를 점의 새 자리와 새 글로. 지시선이 없으면 넣을 때의 자리에서 옮긴 만큼 */
  private refit(e: MTextEntity, leader: LeaderEntity | undefined, x: Pin): Label {
    const at = readPointMark(e)!.at;
    const tip = endsOf(leader)?.[0] ?? { x: at[0], y: at[1] };
    const by = { x: x.p.x - tip.x, y: x.p.y - tip.y };
    const go = (v: Vec3): Vec3 => ({ ...v, x: v.x + by.x, y: v.y + by.y });
    const xdata = [...(e.xdata ?? []).filter((d) => d.app !== POINT_APP), pointMark({ no: x.no, note: x.note, src: x.src, at: [x.p.x, x.p.y, x.p.z], of: x.of })];
    const t: MTextEntity = { ...e, insert: go(e.insert), ...(written(e) === x.no ? {} : { text: cellText(x.no) }), xdata };
    // 지시선의 끝은 점 그대로다
    return { text: t, leader: leader && (by.x || by.y) ? { ...leader, verts: pack3(leaderVertices(leader).map((v, i) => (i ? go(v) : { ...v, x: x.p.x, y: x.p.y }))) } : leader };
  }

  /** 새 번호들. 글은 지금 UCS의 가로를 따르고, 지시선의 크기는 치수 스타일이 아니라 글자 높이를 따른다 */
  private drawnLabels(pins: readonly Pin[], h: number, had: readonly Label[], layer: string): Label[] {
    const { app, st } = this;
    const { doc } = st;
    const { angle } = currentUcs(st);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const flat = (p: Pt): Pt => ({ x: p.x * c + p.y * s, y: p.y * c - p.x * s });
    const back = (p: Pt): Pt => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c });
    const style = ((n) => (typeof n === 'string' && doc.textStyles.has(tableKey(n)) ? n : 'Standard'))(doc.header.get('$TEXTSTYLE'));
    const width = (t: string): number => {
      try {
        const l = app.text.layoutMText({ text: cellText(t), height: h, width: 0, attachment: 1, lineSpacingStyle: 1, lineSpacingFactor: 1, style: doc.textStyles.get(tableKey(style)) });
        if (l.maxX > l.minX) return l.maxX - l.minX;
      } catch {
        /* 글꼴을 아직 받지 못했다 */
      }
      return [...t].reduce((n, ch) => n + (ch > '\u2000' ? 1 : 0.75), 0) * h;
    };
    const taken = had.flatMap(({ text: t, leader }) => {
      const p = flat(t.insert);
      const w = width(written(t));
      const right = ![3, 6, 9].includes(t.attachment);
      const ends = endsOf(leader)?.map(flat) as [Pt, Pt] | undefined;
      return [{ box: { x0: right ? p.x : p.x - w, x1: right ? p.x + w : p.x, y0: p.y - 0.75 * h, y1: p.y + 0.75 * h } }, ...(ends ? [{ box: boxOf(ends), seg: ends }] : [])];
    });
    const b = boxOf(pins.map((x) => x.p));
    const pad = 20 * h;
    const picker = app.pickerFor(st, MODEL_SPACE);
    const own = new Set(had.map((l) => l.text.handle));
    const texts = picker ? textsIn(doc, picker, { minX: b.x0 - pad, minY: b.y0 - pad, maxX: b.x1 + pad, maxY: b.y1 + pad }).filter((t) => !own.has(t.top)).map((t): Box => boxOf(t.corners.map(flat))) : [];
    const spots = placeNumbers(pins.map((x) => ({ p: flat(x.p), w: width(x.no) })), h, this.alive().map((x) => flat(x.p)), taken, texts);
    const gap = 0.25 * h;
    const { dir } = ucsFrame(st, { x: 0, y: 0 });
    const dimStyle = String(doc.header.get('$DIMSTYLE') ?? '') || 'Standard';
    return pins.map((x, i): Label => {
      const { land, right } = spots[i]!;
      const v = (p: Pt): Vec3 => ({ ...back(p), z: x.p.z });
      const [end, at] = [v(land), v({ x: land.x + (right ? gap : -gap), y: land.y })];
      const text: MTextEntity = { ...entityDefaults(), type: 'MTEXT', layer, insert: at, height: h, width: 0, attachment: right ? 4 : 6, drawingDirection: 1, text: cellText(x.no), style, rotation: angle, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5, xdata: [pointMark({ no: x.no, note: x.note, src: x.src, at: [x.p.x, x.p.y, x.p.z], of: x.of })] };
      const leader: LeaderEntity = { ...entityDefaults(), type: 'LEADER', layer, dimStyle, verts: pack3([{ ...x.p }, end]), arrowHead: true, pathType: 0, creation: 0, hooklineDirection: right ? 0 : 1, hookline: false, textHeight: h, textWidth: 0, horizontalDirection: dir, normal: { x: 0, y: 0, z: 1 }, annotationOffset: { x: at.x - end.x, y: at.y - end.y, z: 0 } };
      return { text, leader: applyOverrides(leader, { 40: 1, 41: 0.5 * h, 147: gap }) };
    });
  }

  // --- 표 --------------------------------------------------------------------------------

  /** 표의 말. 도면 글꼴로 그릴 수 없으면 모두 영어로 */
  private words = (): Promise<(ko: string) => string> =>
    sheetWord(this.app, (w) => {
      ['좌표표', '표준좌표(WCS)', '사용자 좌표(UCS)', '기준점에 맞춘 좌표', '두 점에 맞춘 좌표', '번호', '설명', '경계', '변', '거리', '방위각', '반지름', '호의 길이', '넓이', '둘레', '닫힘의 차', '잰 좌표와의 차', '한계를 넘음'].forEach(w);
    });
  /** 표의 글: 첫 줄이 제목, 둘째 줄이 머리글. 낼 것이 없으면 null */
  texts(key: string, word: (ko: string) => string): string[][] | null {
    const u = this.unit ? ` (${this.unit})` : '';
    const title = (s: string, cols: readonly string[]): string[] => cols.map((_, i) => (i ? '' : s));
    if (key === 'points') {
      const rows = this.rows();
      if (!rows.length) return null;
      const note = rows.some((r) => r.note);
      const cols = [word('번호'), ...this.axes.map((n) => n + u), ...(this.how.z ? [`Z${u}`] : []), ...(note ? [word('설명')] : [])];
      return [title(`${word('좌표표')} - ${this.basis(word)}`, cols), cols, ...rows.map((r) => [r.no, ...this.pair(r.p), ...(this.how.z ? [fixed(r.z!, this.how.places)] : []), ...(note ? [r.note] : [])])];
    }
    if (key === 'gaps') return this.gaps?.pairs.length ? ((s) => [title(word('잰 좌표와의 차'), s[0]!), ...s])(this.gapRows(word)) : null;
    const lot = this.lots.find((l) => `lot:${l.key}` === key);
    return lot ? ((s) => [title(`${word('경계')} ${lot.pins[0]!.no} - ${lot.pins.at(-1)!.no}`, s[0]!), ...s])(this.lotRows(lot, word)) : null;
  }
  /** 좌표 둘을 고른 차례의 글로 */
  pair(p: Pt): [string, string] {
    const [x, y] = [fixed(p.x, this.how.places), fixed(p.y, this.how.places)];
    return this.how.ne ? [y, x] : [x, y];
  }
  /** 경계의 변마다 한 줄과, 넓이 · 둘레 · 닫힘의 차 */
  lotRows({ pins, border }: Lot, word: (ko: string) => string): string[][] {
    const { places } = this.how;
    const u = this.unit ? ` (${this.unit})` : '';
    const arcs = border.sides.some((s) => s.arc);
    const cols = [word('변'), word('거리') + u, word('방위각'), ...(arcs ? [word('반지름') + u, word('호의 길이') + u] : [])];
    const tail = (name: string, v: string): string[] => cols.map((_, i) => [name, v][i] ?? '');
    const unit = this.unit && ` ${this.unit}`;
    return [
      cols,
      ...border.sides.map((s) => [`${pins[s.from]!.no} - ${pins[s.to]!.no}`, fixed(s.dist, places), s.sec === null ? '' : dms(s.sec), ...(arcs ? (s.arc ? [fixed(s.arc.r, places), fixed(s.arc.len, places)] : ['', '']) : [])]),
      tail(word('넓이'), `${fixed(border.area, Math.min(places, 4))}${this.unit && ` ${this.unit}\u00b2`}`),
      tail(word('둘레'), fixed(border.length, places) + unit),
      tail(word('닫힘의 차'), fixed(border.miss, places) + unit),
    ];
  }
  /** 자리를 물어 표를 넣는다. 배치를 보고 있으면 배치에 */
  async insertTable(ctx: CommandContext, key: string): Promise<boolean> {
    const word = await this.words();
    if (!this.texts(key, word)) return false;
    const handle = await placeTable(this.app, this.st, ctx, 'POINTSET', this.height, async (picked) => {
      if (picked && this.late) this.load();
      return this.app.active === this.st && !ctx.signal?.aborted ? this.texts(key, word) : null;
    }, { xdata: [tableMark(key, this.how)] });
    this.gen = this.st.gen;
    return !!handle;
  }

  // --- 잰 좌표 ----------------------------------------------------------------------------

  /** 파일의 줄들을 번호로 짝지어 견준다 */
  take(name: string, rows: Row[], bad: number[]): Gaps {
    return (this.gaps = this.compare({ name, rows, bad, twist: { swap: false, k: 1 } }));
  }
  private compare({ name, rows, bad, twist }: Pick<Gaps, 'name' | 'rows' | 'bad' | 'twist'>): Gaps {
    const own = this.given();
    const read = twist.swap || twist.k !== 1 ? twisted(rows, twist) : rows;
    const m = matched(own, read);
    const over = (p: Matched['pairs'][number]): number => +this.over(p);
    // 한계를 넘은 것부터, 큰 것부터
    m.pairs.sort((a, b) => over(b) - over(a) || Math.max(b.dist, Math.abs(b.dz ?? 0)) - Math.max(a.dist, Math.abs(a.dz ?? 0)) || a.i - b.i);
    return { ...m, name, rows, bad, twist, hint: twist.swap || twist.k !== 1 ? null : twistOf(own, rows) };
  }
  /** 측량기에 준 좌표: 표에 적은 자릿수까지다. 잰 것은 이것과 견준다 */
  private given(): Row[] {
    const { places } = this.how;
    const cut = (v: number): number => Number(fixed(v, places));
    return this.rows().map((r) => ({ ...r, p: { x: cut(r.p.x), y: cut(r.p.y) }, z: r.z === null ? null : cut(r.z) }));
  }
  /** 읽는 법을 바꾼다. null이면 파일 그대로 */
  retwist(to: Twist | null): void {
    if (this.gaps) this.gaps = this.compare({ ...this.gaps, twist: to ?? { swap: false, k: 1 } });
  }
  /** 한계를 넘었는지. 적는 자릿수까지 같으면 넘지 않은 것이다 */
  over = ({ dist, dz }: { dist: number; dz: number | null }): boolean => Math.max(dist, Math.abs(dz ?? 0)) > this.cfg.limit * (1 + 1e-9) + 1e-9;
  gapRows(word: (ko: string) => string): string[][] {
    const { gaps, how, unit } = this;
    const u = unit ? ` (${unit})` : '';
    const own = this.rows();
    const [a, b] = this.axes;
    const z = !!gaps?.pairs.some((p) => p.dz !== null);
    return [
      [word('번호'), `d${a}${u}`, `d${b}${u}`, word('거리') + u, ...(z ? [`dZ${u}`] : []), word('한계를 넘음')],
      ...(gaps?.pairs ?? []).map((p) => [own[p.i]!.no, ...this.pair(p.d), fixed(p.dist, how.places), ...(z ? [p.dz === null ? '' : fixed(p.dz, how.places)] : []), this.over(p) ? 'X' : '']),
    ];
  }
  /** 파일로 낼 견줌: 두 좌표와 차, 짝이 없는 것까지 */
  gapSheet(word: (ko: string) => string): string[][] {
    const { gaps, unit } = this;
    if (!gaps) return [];
    const u = unit ? ` (${unit})` : '';
    const own = this.given();
    const [a, b] = this.axes;
    const read = twisted(gaps.rows, gaps.twist);
    const z = own.some((r) => r.z !== null) || read.some((r) => r.z !== null);
    const three = (r: Row | null): string[] => (r ? [...this.pair(r.p), ...(z ? [r.z === null ? '' : fixed(r.z, this.how.places)] : [])] : ['', '', ...(z ? [''] : [])]);
    const head = (s: string): string[] => [a, b, ...(z ? ['Z'] : [])].map((n) => `${s}${n}${u}`);
    return [
      [word('번호'), ...head(`${word('도면')} `), ...head(`${word('잰 값')} `), ...head('d'), word('거리') + u, word('한계를 넘음')],
      ...gaps.pairs.map((p) => [own[p.i]!.no, ...three(own[p.i]!), ...three(p.got), ...three({ no: '', p: p.d, z: p.dz, note: '' }), fixed(p.dist, this.how.places), this.over(p) ? 'X' : '']),
      ...gaps.missing.map((i) => [own[i]!.no, ...three(own[i]!), ...three(null), ...three(null), '', word('재지 않음')]),
      ...gaps.strange.map((r) => [r.no, ...three(null), ...three(r), ...three(null), '', word('도면에 없음')]),
    ];
  }
  /** 측량기나 엑셀에 낼 열 */
  get columns(): Col[] {
    return columnsOf(this.cfg.cols)!.filter((c) => c !== 'Z' || this.how.z);
  }
}

/** 도면마다 하나. 판을 닫아도 넣지 않은 점이 남는다 */
const sets = new WeakMap<DocState, PointSet>();
export function pointsOf(app: App, st: DocState): PointSet {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new PointSet(app, st)));
  else if (s.late) s.load();
  return s;
}
