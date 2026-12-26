/**
 * 점 번호와 좌표표(POINTSET)를 도면만 보고 읽는 몫(804차에 pointset.ts에서 나눔): 넣은 번호와 표를 읽고, 점마다 제 객체를 따라가고, 표에 적을 글을 낸다. 판(pointset.ts)과 인쇄하기 전의 물음(drawnlate.ts),
 * 워커의 여러 도면 점검(edit/check/facts.ts)이 함께 쓴다: 세 곳의 답이 같다. 화면도 앱도 모른다
 */
import { leaderCount, leaderVertices } from '../core/flat3';
import type { CadDocument, Entity, InsertEntity, LeaderEntity, MTextEntity, TableEntity, Vec3 } from '../core/model';
import { MODEL_SPACE } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { slotLines } from '../edit/annot/textslots';
import { type Border, borderOf, isClockwise, wayFrom } from '../edit/points/border';
import type { Row } from '../edit/points/files';
import { type Frame, type Pt, dms, fitTwo, fixed, quadrant, readAngle, told } from '../edit/points/frame';
import { isPointMark, readPointMark, readTableMark } from '../edit/points/mark';
import { isShown } from '../edit/nested';
import { readTable } from '../edit/table/read';
import { oneLine } from '../edit/util/oneline';
import { nameOrder } from './nameorder';
import { type Found, type GatherFrom, type GatherIn, POINT_KINDS, gather, refDocs } from './pointgather';
import { cellText } from './tablefit';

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
  /** 변의 방향을 방위각 대신 방위(N 45°10'20" E)로 적는다(804차) */
  quad: boolean;
  /** 경계마다 고른 첫 귀와 도는 방향(804차). 없으면 그린 차례 */
  turns: Record<string, Turn>;
}
/** 첫 귀는 번호로, 번호가 바뀌었으면 객체의 점으로 찾는다 */
export interface Turn {
  no: string;
  src: string;
  cw: boolean;
}export interface Pin {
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
  /** 이 차례가 시계 방향인지 */
  cw: boolean;
  layer: string;
}export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const num = (v: unknown, or: number, test: (n: number) => boolean = () => true): number => (isNum(v) && test(v) ? v : or);
const pt = (v: unknown): Pt | null => ((o) => (isNum(o?.x) && isNum(o?.y) ? { x: o.x, y: o.y } : null))(v as Partial<Pt> | null);
export const oneOf = <T>(v: unknown, of: readonly T[], or: T): T => of.find((x) => x === v) ?? or;
export const text = (v: unknown, or: string): string => (typeof v === 'string' ? v.slice(0, 80) : or);
export const far = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
export const slack = (p: Pt): number => 1e-6 + 1e-11 * Math.max(Math.abs(p.x), Math.abs(p.y));
export const pathOf = (src: string): string => src.slice(0, src.lastIndexOf('#'));
const partOf = (src: string): number => Number(src.slice(src.lastIndexOf('#') + 1));
/** 지시선의 두 끝: 점과 글 쪽 */
export const endsOf = (e: LeaderEntity | undefined): [Vec3, Vec3] | null => (e && leaderCount(e) > 1 ? ((v) => [v[0]!, v.at(-1)!] as [Vec3, Vec3])(leaderVertices(e)) : null);

export function readHow(v: unknown, first: How): How {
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
    quad: o.quad === true,
    turns: Object.fromEntries(Object.entries((o.turns ?? {}) as Record<string, Partial<Turn> | null>).flatMap(([k, t]) => (typeof t?.no === 'string' && typeof t.src === 'string' ? [[k, { no: t.no, src: t.src, cw: t.cw === true }]] : []))),
  };
}

/** 도면에 넣은 번호 하나 */
export interface Label {
  text: MTextEntity;
  leader?: LeaderEntity;
}
export const written = (e: MTextEntity): string => oneLine(slotLines(e.text, 'mtext')).trim();

/** 가까운 점을 칸에서 찾는다 */
export class Near<T extends { p: Vec3 }> {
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
/** 볼 도면. gen은 고칠 때마다 바뀐다 */
export interface PointHost extends GatherIn {
  readonly gen: number;
}

export class PointBook {
  how: How;
  pins: Pin[] = [];
  lots: Lot[] = [];
  /** 베껴진 번호: 같은 점의 번호가 둘 넘게 있어 뒤의 것은 이 목록에 들지 않는다 */
  copies = 0;
  /** 도면 단위 하나의 mm. 모르면 null */
  mm: number | null = null;
  /** 번호의 문자 → 그 지시선 */
  protected leaders = new Map<string, LeaderEntity>();
  protected serial = 0;
  protected gen = -1;

  constructor(
    readonly st: PointHost,
    how?: How,
  ) {
    this.how = how ?? plainHow(st.doc);
  }

  /** 이은 외부 참조를 보는 길. 참조를 볼 수 없으면 그 안의 점은 그대로 있는 것으로 본다 */
  protected picker(): GatherFrom | null {
    return { layers: () => undefined };
  }
  /** 한자리로 볼 거리(도면 단위) */
  protected get same(): number {
    return this.mm ? 1 / this.mm : 0.001;
  }
  /** 단위를 적지 않은 도면의 단위 하나(mm): 사람이 정했거나 표에 적어 둔 것 */
  protected get told(): number | null {
    return this.tables().map((t) => num((t.how as { mm?: unknown } | null)?.mm, 0)).find((v) => v > 0) ?? null;
  }

  // --- 좌표 ---------------------------------------------------------------------------

  /** 도면 단위가 적는 단위로 얼마인지. 단위를 몰라 셈할 수 없으면 1 */
  protected get k(): number {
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

  protected *own(): Generator<Entity> {
    for (const e of this.st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) if (e.xdata && isPointMark(e)) yield e;
  }
  /** 넣은 표들: 모형과 배치 어디에나 */
  protected tables(): { e: TableEntity | InsertEntity; key: string; how: unknown }[] {
    return [...this.st.doc.blocks].flatMap(([k, b]) => (/^\*(MODEL|PAPER)_SPACE/i.test(k) ? b.entities.flatMap((e) => ((e.type === 'ACAD_TABLE' || e.type === 'INSERT') && isPointMark(e) ? ((m) => (m ? [{ e, ...m }] : []))(readTableMark(e)) : [])) : []));
  }

  /** 도면을 다시 읽는다. 아직 넣지 않은 점과 넣지 않은 고침은 남고, 도면에서 사라진 번호(명령 취소 · 지우기)는 아직 넣지 않은 점으로 돌아간다 */
  load(): void {
    const { st } = this;
    this.gen = st.gen;
    this.mm = INSUNITS_NAMES[unitSettings(st.doc).insunits]?.mm ?? this.told;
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
    const near = new Near(this.same, put);
    const loose = this.pins.filter((x) => (!x.label || !st.doc.entityIndex.has(x.label)) && !near.find(x.p, this.how.z));
    for (const x of loose) if (x.label) Object.assign(x, { label: null, state: 'new', edited: false });
    this.pins = [...put, ...loose];
    this.follow();
    this.refresh();
  }
  protected labelOf = (x: Pin): MTextEntity | null => ((e) => (e?.type === 'MTEXT' ? e : null))(x.label ? this.st.doc.entityIndex.get(x.label) : undefined);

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
        } else if (!this.unseen(path)) x.state = 'gone';
      }
    }
  }
  /** 외부 참조 안의 객체라 지금은 볼 수 없을 뿐인지: 참조를 잇지 않았거나, 참조 도면에는 그대로 있다(804차) */
  protected unseen(path: string): boolean {
    const [top, tag, rest] = /^([^/]+)\/x([^:]*):(.*)$/.exec(path)?.slice(1) ?? [];
    if (!top || !this.st.doc.entityIndex.has(top)) return false;
    const doc = refDocs(this.picker(), top).get(tag!);
    return !doc || doc.entityIndex.has(rest!.split('/').at(-1)!);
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
  /** 그 맨 위 객체들의 점 모두. 끄거나 동결한 도면층의 것도 든다: 층을 껐다고 점이 없어진 것이 아니다(804차). 도면이 그대로면 다시 읽지 않는다 */
  protected ends(tops: ReadonlySet<string>): Found[] {
    const { st } = this;
    if (this.seen.gen !== st.gen) this.seen = { gen: st.gen, by: new Map() };
    const { by } = this.seen;
    const need = [...tops].filter((h) => !by.has(h));
    const picker = need.length ? this.picker() : null;
    if (picker) for (const h of need) ((e) => by.set(h, e ? gather(st, picker, [e], { kinds: new Set(POINT_KINDS), inner: true, all: true }) : []))(st.doc.entityIndex.get(h));
    return [...tops].flatMap((h) => by.get(h) ?? []);
  }

  /** 목록에서 나온 것들: 번호의 차례와, 경계와, 잰 좌표와의 차 */
  protected refresh(): void {
    this.pins.sort((a, b) => nameOrder(a.no, b.no) || a.id - b.id);
    this.lots = this.borders();

  }

  /** 귀마다 번호가 있는 닫힌 폴리선 */
  private borders(): Lot[] {
    const f = this.frame;
    const alive = this.alive();
    if (!f || alive.length < 2) return [];
    const tops = new Set(alive.flatMap((x) => (x.src ? [x.src.split(/[/#]/)[0]!] : [])));
    const paths = new Map<string, Found[]>();
    for (const e of this.ends(tops)) if (e.kind === 'vertex') ((k) => void (paths.get(k)?.push(e) ?? paths.set(k, [e])))(pathOf(e.src));
    const near = new Near(this.same, alive);
    return [...paths].flatMap(([key, list]): Lot[] => {
      // 끝점이 첫 점과 겹친 폴리선도 닫힌 것이다. 겹친 귀는 하나로 본다
      const at = (q: Found): Vec3 => ({ x: q.x, y: q.y, z: q.z });
      const shut = list[0]!.closed || (list.length > 3 && far(list[0]!, list.at(-1)!) <= this.same);
      const own = list.filter((q, i) => far(q, list[(i + 1) % list.length]!) > this.same);
      if (!shut || own.length < 2 || own.some((q) => Number.isNaN(q.bulge)) || (own.length === 2 && !own.some((q) => q.bulge))) return [];
      const pins = own.map((q) => near.find(at(q), false));
      if (pins.some((x) => !x)) return [];
      const drawnWay = own.map((q, i) => ({ pin: pins[i]!, p: told(f, pins[i]!.p), bulge: q.bulge ?? 0 }));
      const t = this.how.turns[key];
      const at0 = t ? Math.max(0, ((i) => (i < 0 ? pins.findIndex((x) => x!.src === t.src) : i))(pins.findIndex((x) => x!.no === t.no))) : 0;
      const cs = t ? wayFrom(drawnWay, at0, t.cw) : drawnWay;
      return [{ key, pins: cs.map((c) => c.pin), layer: own[0]!.layer, border: borderOf(cs, this.how.places), cw: isClockwise(cs) }];
    });
  }

  // --- 표의 글 -----------------------------------------------------------------------------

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
    const cols = [word('변'), word('거리') + u, word(this.how.quad ? '방위' : '방위각'), ...(arcs ? [word('반지름') + u, word('호의 길이') + u] : [])];
    const tail = (name: string, v: string): string[] => cols.map((_, i) => [name, v][i] ?? '');
    const unit = this.unit && ` ${this.unit}`;
    return [
      cols,
      ...border.sides.map((s) => [`${pins[s.from]!.no} - ${pins[s.to]!.no}`, fixed(s.dist, places), s.sec === null ? '' : (this.how.quad ? quadrant : dms)(s.sec), ...(arcs ? (s.arc ? [fixed(s.arc.r, places), fixed(s.arc.len, places)] : ['', '']) : [])]),
      tail(word('넓이'), `${fixed(border.area, Math.min(places, 4))}${this.unit && ` ${this.unit}\u00b2`}`),
      tail(word('둘레'), fixed(border.length, places) + unit),
      tail(word('닫힘의 차'), fixed(border.miss, places) + unit),
    ];
  }
}

/** 처음의 적는 법: 표준좌표를 m로 */
export const plainHow = (doc: CadDocument): How => ({ base: 'world', ne: false, unit: INSUNITS_NAMES[unitSettings(doc).insunits]?.mm ? 6 : 0, places: 3, z: false, rise: 0, ucs: { x: 0, y: 0, z: 0, turn: 0 }, a: null, b: null, A: null, B: null, north: '0', quad: false, turns: {} });

/** 도면과 맞지 않게 된 것들 */
export interface LatePoints {
  /** 점이 옮겨졌거나 없어진 번호 */
  labels: MTextEntity[];
  tables: (TableEntity | InsertEntity)[];
}
class Reader extends PointBook {
  constructor(
    st: PointHost,
    how: How,
    private readonly from: GatherFrom | null,
  ) {
    super(st, how);
    this.load();
  }
  protected override picker(): GatherFrom | null {
    return this.from ?? super.picker();
  }
  late(): LatePoints {
    const labels = this.pins.flatMap((x) => (x.state === 'moved' || x.state === 'gone' ? ((e) => (e && isShown(this.st.doc, e) ? [e] : []))(this.labelOf(x)) : []));
    const tables = this.tables().flatMap(({ e, key, how }) => {
      if (!how || key === 'gaps' || !isShown(this.st.doc, e)) return [];
      const { mm, loose } = how as { mm?: unknown; loose?: unknown };
      this.how = readHow(how, this.how);
      // 단위를 적지 않은 도면의 옛 표는 어느 단위로 보고 적었는지 알 길이 없다
      if (this.how.unit && !this.mm && !num(mm, 0)) return [];
      this.refresh();
      return this.differs(e, key, num(loose, 0) > 0) ? [e] : [];
    });
    return { labels, tables };
  }
  /** 표의 값이 지금 도면의 것과 다른지. 제목과 머리글은 그때의 화면 언어라 보지 않는다. loose = 번호를 넣지 않은 점도 적은 표: 번호가 있는 줄만 본다 */
  private differs(e: TableEntity | InsertEntity, key: string, loose: boolean): boolean {
    const data = readTable(e, this.st.doc)?.data;
    if (!data) return false;
    const has = Array.from({ length: data.rows }, (_, r) => data.cells.slice(r * data.cols, (r + 1) * data.cols).map((c) => c.text)).slice(2);
    const want = this.texts(key, (w) => w)?.slice(2).map((row) => row.map(cellText));
    // 번호를 모두 지운 도면의 표는 견줄 것이 없다
    if (!want) return !loose && this.pins.length > 0 && !this.pins.some((x) => x.src && this.unseen(pathOf(x.src)));
    const name = key !== 'points';
    const row = (l: readonly string[]): string => l.slice(name && l[2] === '' ? 1 : 0).join('\n');
    if (!loose) return has.length !== want.length || want.some((l, i) => row(l) !== row(has[i]!));
    const by = new Map(has.map((l) => [l[0], row(l)]));
    return want.some((l) => by.has(l[0]) && by.get(l[0]) !== row(l));
  }
}
/** 넣은 번호와 표 가운데 도면을 고친 뒤 맞추지 않은 것. 꺼지거나 동결한 도면층의 것은 나가지 않으니 뺀다. 표마다 넣을 때의 법으로 다시 적어 본다. 일의 양: 객체를 한 번, 번호를 단 객체의 점을 한 번, 표의 칸 */
export function latePoints(st: PointHost, from: GatherFrom | null = null): LatePoints {
  if (![...st.doc.blocks].some(([k, b]) => /^\*(MODEL|PAPER)_SPACE/i.test(k) && b.entities.some((e) => e.xdata && isPointMark(e)))) return { labels: [], tables: [] };
  return new Reader(st, plainHow(st.doc), from).late();
}
