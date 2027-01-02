/**
 * 평면에서 IFC 만들기(IFCEXPORT — 834차)의 차례: 평면에서 읽은 벽 · 문 · 창 · 방 · 기둥을 넣은 높이로 세워 IFC4의 글로 내고, 그 글을 다시 읽어 물량과 같을 때만 준다. 꼴은 edit/bim, 판은 bim-ui.ts
 * 이미 있는 셈을 부른다: 벽과 뚫린 데와 기둥은 벽 물량(edit/wallqty), 방의 둘레와 이름과 문 · 창의 높이는 전개도(elev.ts), 창호표는 openread.ts. 순정 AutoCAD에는 IFC로 내보내는 명령이 없다(Architecture · MEP · Civil 3D의 IFCEXPORT는 그 도구로 그린 벽과 문을 낸다). 규칙은 모두 정한 것이다
 *  - 높이는 도면에 없다. 넣지 않은 높이가 드는 것은 만들지 않고, 무엇이 비었는지 말한다. 높이를 모르는 창이 든 벽은 벽도 만들지 않는다: 메운 벽이 되거나 통째로 뚫린 벽이 된다
 *  - 읽지 못한 벽과 벽에 들지 않는 문은 까닭과 자리를 말한다
 *  - 문인지 창인지 모르는 자리는 벽 물량과 같이 바닥에서 꼭대기까지 뚫고 그렇게 말한다
 *  - 바닥판(835차)의 두께와 둘레와 뚫을 데는 사람이 정한다: 두께가 비었으면 만들지 않는다. 둘레는 벽의 바깥이거나 고른 도면층의 선이다. 이름이 계단실과 승강로인 방은 아래에 층이 있으면 뚫고, 맨 아래 층에서는 막는다. 한 층뿐이라 아래에 층이 있는지 모르거나 샤프트처럼 막기도 뚫기도 하는 데는 정할 때까지 바닥판을 만들지 않는다
 *  - 여러 층(835차)은 bimhouse.ts가 모은다. 여기 것은 한 층이다. 보 · 지붕 · 계단은 만들지 않는다
 *  - 도면은 바뀌지 않는다
 */
import type { Vec2 } from '../core/model';
import { type Plate, flatOf, outlinesOf, platesOf } from '../edit/bim/slab';
import { type BimModel, type BimOpen, type BimPost, type BimRoom, type BimWall, type OpenKind, signedOf } from '../edit/bim/model';
import { ifcText } from '../edit/bim/build';
import { faultsIn } from '../edit/bim/check';
import { type ElevCfg, cfgOf as elevCfg } from '../edit/elev/mark';
import { planMark } from '../edit/frame/words';
import type { Ink } from '../edit/plandim/axes';
import { toDrawing, toPlan } from '../edit/plandim/walls';
import { fixed } from '../edit/points/frame';
import { Grid, far, toSeg } from '../edit/runs/plane';
import { findStairs } from '../edit/stair/find';
import { type Group, kindOf } from '../edit/wallqty/calc';
import { widest } from '../edit/wallqty/faces';
import { type Fault, type Hole, type Span, THICK, standIn } from '../edit/wallqty/read';
import type { App } from './app';
import { Plan, ROOM_WORD, straysIn, upper } from './coat';
import type { DocState } from './docstate';
import { type ElevRoom, Elevs } from './elev';
import { nameOrder } from './nameorder';
import { inRing } from './plandim';
import { markOf } from './roomkeep';
import { chordsOf } from './slab';
import { WallQty, isPost } from './wallqty';

export const KEY = 'opencad.ifcout.v1';
export interface BimCfg {
  /** 벽 읽기와, 방 · 문 · 창의 높이(mm) */
  plan: ElevCfg;
  /** 벽 · 기둥의 높이(mm) */
  high: number | null;
  post: number | null;
  /** 층의 이름, 바닥의 높이, 층고(mm) */
  name: string;
  z: number | null;
  storey: number | null;
  /** IFC의 (0, 0)으로 삼을 도면의 점. null이면 도면의 원점 */
  base: [number, number] | null;
  /** 속에 줄이 더 있는 벽: 만들지 않음 · 바깥에서 바깥까지 하나 */
  plies: 'ask' | 'whole';
  /** 도면의 원점을 맞출 점으로 쓰기로 사람이 정했다. 층이 여럿일 때만 묻는다 */
  origin: boolean;
  /** 바닥판의 두께(mm)와, 둘레를 그린 도면층(빈 글이면 벽의 바깥) */
  slab: number | null;
  rim: string;
  /** 사람이 바닥을 뚫거나 막기로 한 방 안의 점과, 두른 구멍들의 귀(x, y가 번갈아) */
  holes: { x: number; y: number; as: 'open' | 'shut' }[];
  cuts: number[][];
}
/** 비어 있어 만들지 못하는 까닭 */
export const LACKS = { high: '벽 높이', door: '문 높이', window: '창 높이', sill: '창대 높이', open: '트인 데의 높이', room: '방 높이', post: '기둥 높이' } as const;
export type Lack = keyof typeof LACKS;
export const WORDS: Record<OpenKind, string> = { door: '문', window: '창문', open: '트인 데', unsure: '모르는 자리' };
interface Spotted {
  at: Vec2;
  text: string;
}
/** 만든 것의 한 줄 */
export interface BimLine {
  key: string;
  kind: 'wall' | OpenKind | 'room' | 'post' | 'slab';
  label: string;
  n: number;
  /** m · m² · m³. 재지 않는 것은 null */
  long: number | null;
  area: number | null;
  volume: number | null;
  /** 도면 좌표의 둘레들 */
  rings: Vec2[][];
}
const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
export const LIMITS = { high: [100, 100_000], post: [100, 100_000], z: [-1_000_000, 10_000_000], storey: [100, 100_000], slab: [10, 10_000] } as const;
export function cfgOf(v: unknown): BimCfg {
  const o = obj(v);
  const b = Array.isArray(o.base) && o.base.length === 2 && o.base.every(Number.isFinite) ? (o.base as [number, number]) : null;
  const pts = (x: unknown, n: number): x is number[] => Array.isArray(x) && x.length >= n && x.length % 2 === 0 && x.every(Number.isFinite);
  const extra = {
    origin: o.origin === true, slab: num(o.slab, ...LIMITS.slab), rim: typeof o.rim === 'string' ? o.rim.slice(0, 255) : '',
    holes: Array.isArray(o.holes) ? o.holes.map(obj).flatMap((h): BimCfg['holes'] => (pts([h.x, h.y], 2) && (h.as === 'open' || h.as === 'shut') ? [{ x: h.x as number, y: h.y as number, as: h.as }] : [])) : [],
    cuts: Array.isArray(o.cuts) ? o.cuts.filter((c): c is number[] => pts(c, 6)) : [],
  };
  return { ...extra, plan: elevCfg(o.plan), high: num(o.high, ...LIMITS.high), post: num(o.post, ...LIMITS.post), name: typeof o.name === 'string' ? o.name.slice(0, 100) : '', z: num(o.z, ...LIMITS.z), storey: num(o.storey, ...LIMITS.storey), base: b, plies: o.plies === 'whole' ? 'whole' : 'ask' };
}
/** 안에 따로 선 것을 뺀 한 점 */
const openIn = (loops: readonly (readonly Vec2[])[]): Vec2 => ((p) => ({ x: p.x, y: p.y }))(widest(loops.map((l) => ({ xs: l.map((q) => q.x), ys: l.map((q) => q.y) }))));
/** 바닥판의 밖에 적은 방 이름을 둘레에서 이만큼까지 본다(mm) */
const OUT = 3000;
/** 켜로 나뉜 벽을 어떻게 볼지는 여기서 고른 것을 따른다 */
export class WallPlan extends Plan {
  plies: BimCfg['plies'] = 'ask';
  /** 읽을 때의 설정 */
  key = '';
  protected override tune(q: WallQty): void {
    q.cfg.plies = this.plies;
  }
}
/** 이름이 말하는 바닥: stair = 계단실 · 승강로 · 뚫린 데, ask = 샤프트와 중정처럼 막기도 뚫기도 하는 데. 승강기 앞의 홀과 계단 밑의 창고에는 바닥이 있다 */
const FLOORED = /홀|HALL|로비|LOBBY|전실|승강장|기계실|MACHINE|MASCHINEN|ホール|乗場|乗り場|厅|前室|VORRAUM|VORPLATZ|창고|밑|아래|UNDER|STORAGE|계단식|상부|ABOVE/;
const STAIRS = /계단|STAIR|TREPPE|階段|楼梯|승강[기로]|엘리?베이터|엘레베이터|리프트|ELEVATOR|(?:^|[^A-Z])(?:ELEV|E[/.]?V|EL[/.]?V|LIFT|VOID)(?![A-Z])|AUFZUG|エレベータ|昇降路|电梯|에스컬레이터|ESCALATOR|보이드|吹き?抜|中空|挑空/;
const SHAFTS = /샤프트|SHAFT|SCHACHT|シャフト|竖井|管井|덕트|(?:^|[^A-Z])(?:[A-Z]?PS|PD|AD|DS|AV|DUCT)(?![A-Z])|중정|COURTYARD|中庭|ATRIUM|아트리움|INNENHOF|(?:^|하부 ?)(?:오픈|OPEN)$/;
export const floorWord = (name: string): 'stair' | 'ask' | null => ((n) => (FLOORED.test(n) ? null : STAIRS.test(n) ? 'stair' : SHAFTS.test(n) ? 'ask' : null))(upper(name));
/** 바닥을 뚫을지 보는 데 하나. open이 null이면 사람이 정해야 한다. small = 방으로 읽지 않은 좁은 데, box = 사람이 두른 네모 */
export interface Well {
  at: Vec2;
  name: string;
  ring: Vec2[];
  /** 그 안에 따로 선 건물의 둘레 */
  keep: Vec2[][];
  open: boolean | null;
  how: 'name' | 'own' | 'small' | 'box';
}
/** 바닥판을 만들지 못하는 까닭: 정하지 않은 데가 있음 · 바깥벽이 넓게 트여 둘레를 모름 · 둘레가 없음 · 둘레끼리 한 점에서 닿음 */
export type NoSlab = 'ask' | 'leak' | 'none' | 'touch';
const around = (l: readonly Vec2[]): number => l.reduce((n, p, i) => n + far(p, l[(i + 1) % l.length]!), 0);
const middle = (l: readonly Vec2[]): Vec2 => ({ x: l.reduce((n, p) => n + p.x, 0) / l.length, y: l.reduce((n, p) => n + p.y, 0) / l.length });
const size = (l: readonly (readonly Vec2[])[]): number => l.reduce((n, p) => n + Math.abs(signedOf(p)), 0);
const inside = (l: readonly [number, number][], a: number, b: number): [number, number][] => l.flatMap(([p, q]): [number, number][] => ((x, y) => (y - x > 1e-6 ? [[x, y]] : []))(Math.max(a, p), Math.min(b, q)));

/** 선마다의 객체: 벽과 기둥의 늘 같은 이름표를 그 객체의 핸들에서 짓는다 */
class Owners {
  private readonly grid = new Grid<{ a: Vec2; b: Vec2; on: string }>(1000);
  private readonly rounds: { c: Vec2; on: string }[] = [];
  private readonly given = new Map<string, number>();
  constructor(
    ink: Ink,
    readonly to: (p: Vec2) => Vec2,
    private readonly head: string,
  ) {
    for (const s of ink.strokes) if (s.on) ((a, b) => this.grid.put({ a, b, on: s.on!.join('/') }, a, b))(to(s.a), to(s.b));
    for (const b of ink.bends) if (b.on && b.full) this.rounds.push({ c: to(b.c), on: b.on.join('/') });
  }
  /** 그 변들 위에 놓인 선들의 핸들 가운데 가장 앞의 것. 없으면 빈 글(외부 참조 · 여러 줄) */
  on(edges: readonly (readonly [Vec2, Vec2])[]): string {
    let best = '';
    for (const [a, b] of edges)
      for (const s of this.grid.near({ x: Math.min(a.x, b.x) - 6, y: Math.min(a.y, b.y) - 6 }, { x: Math.max(a.x, b.x) + 6, y: Math.max(a.y, b.y) + 6 })) {
        const [p, q] = [toSeg(s.a, a, b), toSeg(s.b, a, b)];
        const d = far(a, b) || 1;
        const off = (v: Vec2): number => Math.abs((b.x - a.x) * (v.y - a.y) - (b.y - a.y) * (v.x - a.x)) / d;
        if (off(s.a) > 5 || off(s.b) > 5 || Math.abs(p.t - q.t) * d < 1) continue;
        if (!best || s.on.length < best.length || (s.on.length === best.length && s.on < best)) best = s.on;
      }
    return best;
  }
  round = (c: Vec2): string => this.rounds.find((r) => far(r.c, c) < 5)?.on ?? '';
  /** 같은 객체에서 나온 것이 여럿이면 차례를 붙인다 */
  key(kind: string, on: string): string {
    const k = `${kind}\n${on}`;
    const n = (this.given.get(k) ?? 0) + 1;
    this.given.set(k, n);
    return `${this.head}\n${k}\n${n}`;
  }
}

export class BimSet {
  cfg: BimCfg;
  plan: WallPlan;
  model: BimModel | null = null;
  lines: BimLine[] = [];
  /** 값이 비어 만들지 못한 것: 까닭마다 그 자리들 */
  lacks = new Map<Lack, Vec2[]>();
  /** 읽지 못했거나 만들지 않은 벽 · 문 · 창 */
  faults: Fault[] = [];
  /** 세지 않기로 한 종류의 벽, 벽보다 높은 문과 창, 다른 벽이 걸쳐 일부만 뚫은 것, 모르는 자리 */
  off: Vec2[] = [];
  over: Spotted[] = [];
  torn: Spotted[] = [];
  unsure: Vec2[] = [];
  /** 이름이 없는 방, 굽은 벽에 닿은 방, 방으로 읽지 못한 둘레의 수 */
  nameless: Vec2[] = [];
  bent: Vec2[] = [];
  lostRooms = 0;
  /** 기둥인지 가구인지 모르는 것 */
  maybe: Vec2[] = [];
  /** 아래에 층이 있는지. 한 층만 만들면 모른다(null) */
  below: boolean | null = null;
  /** 바닥을 뚫을지 본 데들과, 정하지 않아 막은 좁은 데의 자리 */
  wells: Well[] = [];
  narrow: Vec2[] = [];
  /** 바닥판을 만들지 못한 까닭과, 둘레가 새는 자리 */
  noSlab: NoSlab | null = null;
  leaks: Vec2[] = [];
  /** 계단을 그렸는데 바닥을 뚫지 않은 데, 바닥판 밖에 이름을 적은 방, 방이 없는 외딴 벽과 기둥의 둘레 수 */
  steps: Vec2[] = [];
  outside: Spotted[] = [];
  bare = 0;
  /** 기준점에서 가장 먼 데까지(mm) */
  away = 0;
  private gen = -1;
  /** 벽마다 물량이 말하는 넓이(mm²) */
  told: number[] = [];
  /** 기둥에 붙은 부호들 */
  private marked = new Set<string>();

  /** kept = 이 층에 간직한 것(없으면 처음 값), keep = 바뀐 것을 간직한다 */
  constructor(
    readonly app: App,
    readonly st: DocState,
    kept: BimCfg | null = null,
    private readonly keep: () => void = () => {},
  ) {
    this.cfg = kept ?? this.first();
    this.plan = new WallPlan(app, st);
  }
  /** 처음 값: 전개도와 벽 물량에서 이 도면에 이미 넣은 높이 */
  private first(): BimCfg {
    const w = new WallQty(this.app, this.st).cfg;
    const plan = elevCfg(JSON.parse(JSON.stringify(new Elevs(this.app, this.st).cfg)));
    return { ...cfgOf(null), plan: { ...plan, door: plan.door ?? w.door, window: plan.window ?? w.window, open: plan.open ?? w.door }, high: w.tall, plies: w.plies === 'ask' ? 'ask' : 'whole' };
  }
  /** 전개도와 벽 물량에서 그 뒤에 넣은 높이를 가져온다. 거기서 비운 것은 여기 것을 둔다. 바뀐 가짓수를 답한다 */
  borrow(): number {
    const { plan: p, high } = this.first();
    const mine = this.cfg.plan;
    const to: Partial<ElevCfg> = Object.fromEntries((['tall', 'door', 'window', 'sill', 'open'] as const).flatMap((k) => (p[k] !== null && p[k] !== mine[k] ? [[k, p[k]]] : [])));
    for (const k of ['rooms', 'highs'] as const) if (p[k].length && JSON.stringify(p[k]) !== JSON.stringify(mine[k])) Object.assign(to, { [k]: p[k] });
    const tall = high !== null && high !== this.cfg.high;
    const n = Object.keys(to).length + (tall ? 1 : 0);
    if (n) this.set({ plan: { ...mine, ...to }, ...(tall ? { high } : {}) });
    return n;
  }
  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  get k(): number {
    return this.plan.k;
  }
  get mm(): number | null {
    return this.plan.mm;
  }
  set(to: Partial<BimCfg>): void {
    Object.assign(this.cfg, to);
    this.keep();
    this.load();
  }
  setPlan(to: Partial<ElevCfg>): void {
    this.set({ plan: { ...this.cfg.plan, ...to } });
  }
  /** 문인지 창인지 정한다 */
  settle(at: Vec2, as: 'door' | 'window' | 'open' | 'wall'): void {
    this.setPlan({ own: [...this.cfg.plan.own.filter((o) => far(o, at) * this.k > 20), { x: at.x, y: at.y, as }] });
  }

  /** 도면을 읽고 세운다. 모형의 그림이 없으면 거짓. seen = 한 번에 여러 층을 읽을 때 이미 읽은 평면들: 기준층처럼 같은 평면을 여러 층에 쓰면 벽은 한 번만 읽는다 */
  load(seen: WallPlan[] = []): boolean {
    const { st, cfg } = this;
    const key = JSON.stringify([cfg.plan, cfg.plies]);
    const had = seen.find((p) => p.st === st && p.key === key);
    const plan = (this.plan = had ?? new WallPlan(this.app, st));
    if (!had) {
      Object.assign(plan, { cfg: cfg.plan, plies: cfg.plies, key });
      if (!plan.load()) return false;
      seen.push(plan);
    }
    this.gen = st.gen;
    Object.assign(this, { model: null, lines: [], lacks: new Map(), faults: [], off: [], over: [], torn: [], unsure: [], nameless: [], bent: [], lostRooms: 0, maybe: [], away: 0, told: [], wells: [], narrow: [], noSlab: null, leaks: [], steps: [], outside: [], bare: 0 });
    const q = plan.walls!;
    const { read, ink } = q;
    if (!ink) return true;
    const o = cfg.base ?? [0, 0];
    const to = (p: Vec2): Vec2 => ({ x: (p.x - o[0]) * this.k, y: (p.y - o[1]) * this.k });
    const head = `${markOf(st) || st.saveName}\n${cfg.name.trim()}`;
    const owners = new Owners(ink, to, head);
    // --- 벽과 뚫린 데 --------------------------------------------------------------------------
    // 홀로 선 네모는 기둥으로 만든다. 「떨어져 선 벽」은 만들고 알린다
    this.faults = (q.faults ?? []).filter((f) => f.why !== 'loner');
    const spans = q.groups.flatMap((g) => g.spans.map((s) => ({ s, g })));
    const walls = read ? spans.flatMap(({ s, g }) => this.wallOf(s, g, q, to)) : [];
    walls.sort((a, b) => a.wall.at.x - b.wall.at.x || a.wall.at.y - b.wall.at.y);
    for (const { wall, faces } of walls) {
      wall.key = owners.key('wall', owners.on(faces));
      wall.opens.forEach((x, i) => (x.key = `${wall.key}\nopen ${i + 1}`));
    }
    // --- 방 -----------------------------------------------------------------------------------
    const posts = this.postsOf(ink, q, to, owners);
    const rooms = plan.rooms.flatMap((r): { room: BimRoom; r: ElevRoom }[] => {
      // 이름 없는 방에 기둥의 부호만 적혔으면 그것은 방의 이름이 아니다
      const name = planMark(r.name)?.kind === 'column' && this.marked.has(planMark(r.name)!.name) ? '' : r.name;
      if (!name) this.nameless.push(r.at);
      if (r.raw.rim.some((e) => e.bad)) this.bent.push(r.at);
      if (r.tall === null) return this.lack('room', r.at), [];
      const label = name ? q.labels.find((l) => l.top && inRing(r.ring, l.c) && (l.lines ?? [l.text]).some((t) => t.includes(name))) : undefined;
      const ring = r.ring.map(to);
      return [{ r, room: { key: owners.key('room', label?.top ?? owners.on(ring.map((p, i) => [p, ring[(i + 1) % ring.length]!]))), no: String(r.no), name, tall: r.tall, ring, holes: r.inner.map((l) => l.map(to)), area: r.raw.area } }];
    });
    this.lostRooms = (read?.rooms.length ?? 0) - plan.rooms.length;
    const storey = { key: `${head}\nstorey`, name: cfg.name.trim(), z: cfg.z ?? 0, high: cfg.storey, walls: walls.map((w) => w.wall), rooms: rooms.map((r) => r.room), posts: posts.map((p) => p.post) };
    this.told = walls.map((w) => w.told);
    this.model = { title: st.saveName.replace(/\.(?:dwg|dxf|dxb|dwt)$/i, ''), key: markOf(st) || st.saveName, mm: this.k, storeys: [storey] };
    const all = [...storey.walls.flatMap((w) => w.parts.flat()), ...storey.rooms.flatMap((r) => r.ring)];
    this.away = all.reduce((m, p) => Math.max(m, Math.hypot(p.x, p.y)), 0);
    this.tally(walls, rooms, posts);
    const o2 = (p: Vec2): Vec2 => ({ x: p.x / this.k + o[0], y: p.y / this.k + o[1] });
    this.layer = { to, back: o2, key: owners.key('slab', '') };
    this.lay(this.below);
    return true;
  }

  // --- 바닥판(835차) ------------------------------------------------------------------------
  private layer: { to: (p: Vec2) => Vec2; back: (p: Vec2) => Vec2; key: string } | null = null;
  /** 바닥판을 다시 만든다. 아래에 층이 있는지는 층을 모은 데(bimhouse.ts)가 말해 준다 */
  lay(below: boolean | null): void {
    this.below = below;
    const { model, layer, cfg } = this;
    Object.assign(this, { wells: [], narrow: [], noSlab: null, leaks: [], steps: [], outside: [], bare: 0 });
    this.lines = this.lines.filter((l) => l.kind !== 'slab');
    if (!model || !layer) return;
    const storey = model.storeys[0]!;
    delete storey.slabs;
    if (cfg.slab === null) return;
    this.wells = this.wellsOf();
    const { outer, holes } = this.rims();
    const open = this.wells.filter((w) => w.open);
    this.noSlab = this.wells.some((w) => w.open === null) ? 'ask' : this.leaks.length ? 'leak' : !outer.length ? 'none' : null;
    this.steps = below === false ? [] : this.stairsIn(open);
    if (this.noSlab) return;
    const plates = platesOf(outer, [...holes, ...open.map((w) => w.ring.map(layer.to))], open.flatMap((w) => w.keep.map((l) => l.map(layer.to))));
    if (!plates?.length) return void (this.noSlab = plates ? 'none' : 'touch');
    storey.slabs = plates.map((p, i) => ({ key: `${layer.key}\n${i + 1}`, t: cfg.slab!, ring: p.ring, holes: p.holes }));
    this.outside = this.straysOut(plates);
    const area = plates.reduce((n, p) => n + flatOf(p), 0);
    this.lines.push({ key: 'slab\n', kind: 'slab', label: '', n: plates.length, long: null, area: area / 1e6, volume: (area * cfg.slab) / 1e9, rings: plates.flatMap((p) => [p.ring, ...p.holes].map((l) => l.map(layer.back))) });
  }
  /** 뚫을지 볼 데: 이름이 말하는 방과 좁은 데, 사람이 정한 방, 두른 네모 */
  private wellsOf(): Well[] {
    const { cfg, plan, below } = this;
    const q = plan.walls!;
    const auto = (word: 'stair' | 'ask' | null): boolean | null => (below === false || !word ? false : word === 'stair' && below ? true : null);
    const ownOf = (ring: readonly Vec2[], inner: readonly (readonly Vec2[])[]): boolean | null => ((h) => (h ? h.as === 'open' : null))(cfg.holes.find((h) => inRing(ring, h) && !inner.some((l) => inRing(l, h))));
    /** 이름이 없는 데에 적힌 글 가운데 바닥을 말하는 것(E/V는 방의 이름으로 읽지 않는다) */
    const textIn = (ring: readonly Vec2[]): string => q.labels.filter((l) => inRing(ring, l.c)).flatMap((l) => l.lines ?? [l.text]).find((t) => floorWord(t)) ?? '';
    const out = plan.rooms.flatMap((r): Well[] => {
      const name = r.name || textIn(r.ring);
      const [word, own] = [floorWord(name), ownOf(r.ring, r.inner)];
      // 중정 안에 따로 선 건물: 방이 든 것만
      return word || own !== null ? [{ at: r.inner.some((l) => inRing(l, r.at)) ? openIn([r.ring, ...r.inner]) : r.at, name, ring: r.ring, keep: r.inner.filter((l) => plan.rooms.some((x) => x !== r && inRing(l, x.at))), open: own ?? auto(word), how: own === null ? 'name' : 'own' }] : [];
    });
    const frame = q.read?.frame;
    // 두께가 다른 두 벽 사이의 문 자리도 벽으로 둘러싸인 좁은 데다: 샤프트가 아니다
    const gates = (q.read?.rooms ?? []).flatMap((r) => r.rim.flatMap((e) => (e.hole ? [e.hole.at] : [])));
    for (const l of q.read?.voids ?? []) {
      const ring = l.map((p) => toDrawing(frame!, p));
      if (gates.some((g) => inRing(ring, g))) continue;
      const name = textIn(ring);
      const [word, own] = [floorWord(name), ownOf(ring, [])];
      if (word || own !== null) out.push({ at: middle(ring), name, ring, keep: [], open: own ?? auto(word), how: 'small' });
      else this.narrow.push(middle(ring));
    }
    for (const c of cfg.cuts) ((ring) => out.push({ at: middle(ring), name: '', ring, keep: [], open: true, how: 'box' }))(Array.from({ length: c.length / 2 }, (_, i): Vec2 => ({ x: c[2 * i]!, y: c[2 * i + 1]! })));
    return out;
  }
  /** 바닥판의 둘레: 방이 든 벽의 바깥 고리들이나, 고른 도면층의 선 */
  private rims(): { outer: Vec2[][]; holes: Vec2[][] } {
    const { cfg, plan } = this;
    const { read, ink } = plan.walls!;
    const { to } = this.layer!;
    if (cfg.rim) return outlinesOf([...ink!.strokes.filter((s) => s.layer === cfg.rim).map((s) => [to(s.a), to(s.b)] as const), ...ink!.bends.filter((b) => b.layer === cfg.rim).flatMap((b) => chordsOf(b).map(([a, b2]) => [to(a), to(b2)] as const))]);
    if (!read) return { outer: [], holes: [] };
    const own = read.hull.filter((l) => read.rooms.some((r) => inRing(l, r.rim[0]!.a)));
    this.bare = read.hull.length - own.length;
    // 넓게 트여 벽이 끊긴 데가 둘레의 바로 밖이면, 둘레가 그리로 들어가 방을 빼놓았다
    for (const f of read.faults) {
      if (f.why !== 'wide') continue;
      const p = toPlan(read.frame, f.at);
      if (!read.hull.some((l) => inRing(l, p)) && (own.length ? own : read.hull).some((l) => l.some((a, i) => toSeg(p, a, l[(i + 1) % l.length]!).d <= f.was[0]! / 2 + THICK))) this.leaks.push(f.at);
    }
    return { outer: own.map((l) => l.map((p) => to(toDrawing(read.frame, p)))), holes: [] };
  }
  /** 이 평면의 방 안에 그린 계단 가운데 뚫지 않은 것 */
  private stairsIn(open: readonly Well[]): Vec2[] {
    const { plan } = this;
    const { ink, layers } = plan.walls!;
    const walls = new Set(layers.filter((l) => l.wall).map((l) => l.key));
    const { to, back } = this.layer!;
    return findStairs(ink!.strokes.filter((s) => !walls.has(s.layer)).map((s) => ({ a: to(s.a), b: to(s.b) }))).flatMap((f) => {
      const at = back(middle(f.runs.flatMap((r) => r.lines.flatMap((l) => [l.a, l.b]))));
      return plan.rooms.some((r) => inRing(r.ring, at)) && !open.some((w) => inRing(w.ring, at)) ? [at] : [];
    });
  }
  /** 방을 뜻하는 말로 적은 이름이 바닥판의 밖에 있다: 벽이 없는 발코니이거나, 둘레를 잘못 읽은 것이다 */
  private straysOut(plates: readonly Plate[]): Spotted[] {
    const { to } = this.layer!;
    const box = plates.flatMap((p) => p.ring).reduce((b, p) => [Math.min(b[0]!, p.x), Math.min(b[1]!, p.y), Math.max(b[2]!, p.x), Math.max(b[3]!, p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
    return straysIn(this.plan.walls?.labels ?? [], this.plan.rooms).filter((t) => ROOM_WORD.test(upper(t.key)) && ((p) => p.x > box[0]! - OUT && p.y > box[1]! - OUT && p.x < box[2]! + OUT && p.y < box[3]! + OUT && !plates.some((l) => inRing(l.ring, p)))(to(t.at))).map((t) => ({ at: t.at, text: t.name }));
  }
  /** 그 자리의 방이나 좁은 데를 뚫거나 막는다. 그런 데가 없으면 거짓 */
  well(at: Vec2, as?: 'open' | 'shut'): boolean {
    const { plan } = this;
    const small = (plan.walls?.read?.voids ?? []).map((l) => l.map((p) => toDrawing(plan.walls!.read!.frame, p)));
    const ring = plan.rooms.find((r) => inRing(r.ring, at) && !r.inner.some((l) => inRing(l, at)))?.ring ?? small.find((l) => inRing(l, at));
    if (!ring) return false;
    const now = this.wells.find((w) => w.how !== 'box' && inRing(w.ring, at))?.open;
    this.set({ holes: [...this.cfg.holes.filter((h) => !inRing(ring, h)), { x: at.x, y: at.y, as: as ?? (now ? 'shut' : 'open') }] });
    return true;
  }
  /** 두 점을 마주 본 귀로 하는 네모. 변은 평면의 벽과 나란하다 */
  boxFrom(p: Vec2, q: Vec2): Vec2[] {
    const f = this.plan.walls?.read?.frame;
    const [a, b] = f ? [toPlan(f, p), toPlan(f, q)] : [p, q];
    const l = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
    return f ? l.map((v) => toDrawing(f, v)) : l;
  }
  /** 정하지 않은 데를 모두 뚫거나 막는다 */
  wellsTo(as: 'open' | 'shut'): void {
    this.set({ holes: [...this.cfg.holes, ...this.wells.filter((w) => w.open === null).map((w) => ({ x: w.at.x, y: w.at.y, as }))] });
  }
  private lack(k: Lack, at: Vec2): void {
    const l = this.lacks.get(k);
    if (l) l.push(at);
    else this.lacks.set(k, [at]);
  }
  private wallOf(s: Span, g: Group, q: WallQty, to: (p: Vec2) => Vec2): { wall: BimWall; faces: [Vec2, Vec2][]; told: number; rings: Vec2[][]; holes: { o: BimOpen; ring: Vec2[] }[] }[] {
    const own = kindOf(q.cfg.kinds, g);
    const { frame } = q.read!;
    const spot = (u: number, v: number): Vec2 => toDrawing(frame, { x: u * s.e.x - v * s.e.y, y: u * s.e.y + v * s.e.x });
    const mid = ((r) => spot((r[0] + r[1]) / 2, (s.lo + s.hi) / 2))(s.runs[0]!);
    // 어긋나게 그린 귀에 남은 1 mm보다 얇은 부스러기는 벽이 아니다
    const parts = s.polys.filter((p) => (2 * size([p]) * this.k) / around(p) >= 1);
    if (!parts.length) return [];
    if (own?.off) return this.off.push(mid), [];
    const H = own?.tall ?? this.cfg.high;
    if (H === null) return this.lack('high', mid), [];
    const [from, till] = [s.runs.reduce((m, r) => Math.min(m, r[0]), Infinity), s.runs.reduce((m, r) => Math.max(m, r[1]), -Infinity)];
    const v = (s.lo + s.hi) / 2;
    const e = ((a, b) => ((l) => ({ x: (b.x - a.x) / l, y: (b.y - a.y) / l }))(far(a, b)))(spot(0, v), spot(till - from || 1, v));
    let short = false;
    const opens = [...s.holes].sort((a, b) => a.u0 - b.u0).flatMap((h): { o: BimOpen; ring: Vec2[] }[] => {
      const bits = inside(s.runs, h.u0, h.u1);
      const got = this.highOf(h, H);
      if (Array.isArray(got)) {
        short = true;
        for (const k of got) this.lack(k, h.at);
        return [];
      }
      if (h.kind === 'unsure') this.unsure.push(h.at);
      if (got.over) this.over.push({ at: h.at, text: fixed(got.top, 0) });
      if (!bits.length || got.z1 - got.z0 <= 0) return [];
      // 다른 벽이나 기둥이 걸친 데는 이 벽이 아니다
      const sum = bits.reduce((n, [a, b]) => n + b - a, 0);
      if (bits.length > 1 || h.u1 - h.u0 - sum > 5) this.torn.push({ at: h.at, text: `${fixed(sum, 0)}/${fixed(h.u1 - h.u0, 0)}` });
      return bits.map(([u0, u1], i) => ({ o: { key: '', kind: i ? 'open' : h.kind, mark: h.told?.mark ?? '', u0: u0 - from, u1: u1 - from, z0: got.z0, z1: got.z1 }, ring: [spot(u0, s.lo), spot(u1, s.lo), spot(u1, s.hi), spot(u0, s.hi)] }));
    });
    if (short) return [];
    const wall: BimWall = { key: '', name: own?.name || g.mark || [`${fixed(g.t, 0)} mm`, g.layer, g.pat].filter(Boolean).join(' \u00b7 '), mark: s.look.mark, t: s.hi - s.lo, tall: H, at: to(spot(from, v)), e, parts: parts.map((p) => p.map(to)), opens: opens.map((x) => x.o) };
    return [{ wall, rings: parts, holes: opens, faces: [s.lo, s.hi].map((w): [Vec2, Vec2] => [to(spot(from, w)), to(spot(till, w))]), told: s.long * (s.hi - s.lo) - (size(s.polys) - size(parts)) * this.k ** 2 }];
  }
  /** 뚫린 데의 밑과 위. 비어 있으면 무엇이 비었는지 */
  private highOf(h: Hole, tall: number): { z0: number; z1: number; top: number; over: boolean } | Lack[] {
    if (h.kind === 'unsure') return { z0: 0, z1: tall, top: tall, over: false };
    const { z0, z1 } = this.plan.openOf(h, 0, h.u1 - h.u0, null);
    if (z0 === null || z1 === null) {
      // 창은 높이와 창대가 저마다 빌 수 있다
      if (h.kind !== 'window') return [h.kind];
      const by = this.plan.heightOf(h);
      return [...(by === null ? ['window' as const] : []), ...(z0 === null ? ['sill' as const] : [])];
    }
    return { z0: Math.min(z0, tall), z1: Math.min(z1, tall), top: z1, over: z1 > tall + 0.5 };
  }
  private postsOf(ink: Ink, q: WallQty, to: (p: Vec2) => Vec2, owners: Owners): { post: BimPost; ring: Vec2[] }[] {
    const on = new Set(q.layers.filter((l) => l.wall).map((l) => l.key));
    const got = standIn(ink, (l) => on.has(l), isPost);
    const centre = (l: readonly Vec2[]): Vec2 => ({ x: l.reduce((n, p) => n + p.x, 0) / l.length, y: l.reduce((n, p) => n + p.y, 0) / l.length });
    this.maybe = got.other.map(centre);
    const rings = [...got.posts, ...got.lone, ...(q.read?.posts ?? [])].reduce<Vec2[][]>((l, r) => (l.some((x) => inRing(x, centre(r)) || inRing(r, centre(x))) ? l : [...l, r]), []);
    const marks = q.labels.flatMap((l) => ((m) => (m?.kind === 'column' ? [{ c: l.c, name: m.name }] : []))(planMark(l.text)));
    const list = rings.map((ring) => {
      const c = centre(ring);
      const round = got.rounds.find((r) => far(centre(r), c) * this.k < 2 && Math.abs(size([r]) / size([ring]) - 1) < 0.08);
      const reach = ring.reduce((m, p) => Math.max(m, far(p, c)), 0) + 1200 / this.k;
      const near = marks.map((m) => ({ m, d: far(m.c, c) })).filter((x) => x.d <= reach).sort((a, b) => a.d - b.d)[0];
      return { ring, c, r: round ? Math.sqrt(size([round]) / Math.PI) : null, name: near && !rings.some((x) => x !== ring && far(centre(x), near.m.c) < near.d) ? near.m.name : '' };
    }).sort((a, b) => a.c.x - b.c.x || a.c.y - b.c.y);
    this.marked = new Set(list.map((x) => x.name).filter(Boolean));
    return list.flatMap(({ ring, c, r, name }): { post: BimPost; ring: Vec2[] }[] => {
      const tall = this.cfg.post;
      if (tall === null) return this.lack('post', c), [];
      const l = ring.map(to);
      const key = owners.key('column', r === null ? owners.on(l.map((p, i) => [p, l[(i + 1) % l.length]!])) : owners.round(to(c)));
      return [{ ring, post: { key, name, tall, shape: r === null ? { ring: l } : { c: to(c), r: r * this.k } } }];
    });
  }
  /** 만든 것의 줄들: 벽의 종류, 문과 창의 부호, 방, 기둥의 부호 */
  private tally(walls: readonly ReturnType<BimSet['wallOf']>[number][], rooms: readonly { room: BimRoom; r: ElevRoom }[], posts: readonly { post: BimPost; ring: Vec2[] }[]): void {
    const by = new Map<string, BimLine>();
    const put = (kind: BimLine['kind'], label: string, sums: readonly (number | null)[], rings: readonly Vec2[][]): void => {
      const key = `${kind}\n${label}`;
      const had = by.get(key);
      const [long, area, volume] = sums as [number | null, number | null, number | null];
      const plus = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : a + b);
      if (!had) by.set(key, { key, kind, label, n: 1, long, area, volume, rings: [...rings] });
      else Object.assign(had, { n: had.n + 1, long: plus(had.long, long), area: plus(had.area, area), volume: plus(had.volume, volume), rings: [...had.rings, ...rings] });
    };
    for (const { wall: w, rings, told } of walls) {
      const net = (told / w.t) * w.tall - w.opens.reduce((n, o) => n + (o.u1 - o.u0) * (o.z1 - o.z0), 0);
      put('wall', w.name, [told / w.t / 1e3, net / 1e6, (net * w.t) / 1e9], rings);
    }
    for (const { o, ring } of walls.flatMap((w) => w.holes)) put(o.kind, o.mark, [null, ((o.u1 - o.u0) * (o.z1 - o.z0)) / 1e6, null], [ring]);
    for (const { room, r } of rooms) put('room', '', [null, room.area / 1e6, (room.area * room.tall) / 1e9], [r.ring]);
    for (const { post: p, ring } of posts) ((a) => put('post', p.name, [null, null, (a * p.tall) / 1e9]  , [ring]))('ring' in p.shape ? size([p.shape.ring]) : Math.PI * p.shape.r ** 2);
    const order = ['wall', 'door', 'window', 'open', 'unsure', 'room', 'post'];
    this.lines = [...by.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || nameOrder(a.label, b.label));
  }
  /** 파일을 낼 수 있는지: 만들 것이 있고 바닥의 높이를 넣었다 */
  get ready(): boolean {
    return this.lines.length > 0 && this.cfg.z !== null;
  }
  /** IFC의 글. 다시 읽은 것이 물량과 다르면 글 대신 어긋난 것들 */
  make(now = new Date()): { text: string } | { faults: string[] } {
    return this.model && this.ready ? this.write(this.model, this.told, now) : { faults: [] };
  }
  /** told = 낮은 층부터 벽마다 물량이 말하는 넓이 */
  write(model: BimModel, told: readonly number[], now: Date): { text: string } | { faults: string[] } {
    const two = (n: number): string => String(n).padStart(2, '0');
    const when = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}T${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`;
    const text = ifcText(model, when, 'OpenCAD DWG\u00b7DXF');
    const faults = faultsIn(text, model);
    // 세운 것이 벽 물량의 길이 × 두께와 같은지
    model.storeys.flatMap((t) => t.walls).forEach((w, i) => {
      const t = told[i]!;
      if (Math.abs(size(w.parts) - t) > Math.max(1, t * 1e-4)) faults.push(`벽 ${i + 1} 물량 ${size(w.parts)} \u2260 ${t}`);
    });
    return faults.length ? { faults } : { text };
  }
  toModel = (p: Vec2): Vec2 => this.layer!.to(p);
  fromModel = (p: Vec2): Vec2 => this.layer!.back(p);
}
