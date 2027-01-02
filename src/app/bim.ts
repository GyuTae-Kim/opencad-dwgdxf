/**
 * 평면에서 IFC 만들기(IFCEXPORT — 834차)의 차례: 평면에서 읽은 벽 · 문 · 창 · 방 · 기둥을 넣은 높이로 세워 IFC4의 글로 내고, 그 글을 다시 읽어 물량과 같을 때만 준다. 꼴은 edit/bim, 판은 bim-ui.ts
 * 이미 있는 셈을 부른다: 벽과 뚫린 데와 기둥은 벽 물량(edit/wallqty), 방의 둘레와 이름과 문 · 창의 높이는 전개도(elev.ts), 창호표는 openread.ts. 순정 AutoCAD에는 IFC로 내보내는 명령이 없다(Architecture · MEP · Civil 3D의 IFCEXPORT는 그 도구로 그린 벽과 문을 낸다). 규칙은 모두 정한 것이다
 *  - 높이는 도면에 없다. 넣지 않은 높이가 드는 것은 만들지 않고, 무엇이 비었는지 말한다. 높이를 모르는 창이 든 벽은 벽도 만들지 않는다: 메운 벽이 되거나 통째로 뚫린 벽이 된다
 *  - 읽지 못한 벽과 벽에 들지 않는 문은 까닭과 자리를 말한다
 *  - 문인지 창인지 모르는 자리는 벽 물량과 같이 바닥에서 꼭대기까지 뚫고 그렇게 말한다
 *  - 도면 하나가 한 층이다. 바닥판 · 지붕 · 보와 여러 층은 만들지 않는다
 *  - 도면은 바뀌지 않는다
 */
import type { Vec2 } from '../core/model';
import { type BimModel, type BimOpen, type BimPost, type BimRoom, type BimWall, type OpenKind, signedOf } from '../edit/bim/model';
import { ifcText } from '../edit/bim/build';
import { faultsIn } from '../edit/bim/check';
import { type ElevCfg, cfgOf as elevCfg } from '../edit/elev/mark';
import { planMark } from '../edit/frame/words';
import type { Ink } from '../edit/plandim/axes';
import { toDrawing } from '../edit/plandim/walls';
import { fixed } from '../edit/points/frame';
import { Grid, far, toSeg } from '../edit/runs/plane';
import { type Group, kindOf } from '../edit/wallqty/calc';
import { type Fault, type Hole, type Span, standIn } from '../edit/wallqty/read';
import type { App } from './app';
import { Plan } from './coat';
import type { DocState } from './docstate';
import { type ElevRoom, Elevs } from './elev';
import { fileGet, filePut } from './filekeep';
import { nameOrder } from './nameorder';
import { inRing } from './plandim';
import { markOf } from './roomkeep';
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
  kind: 'wall' | OpenKind | 'room' | 'post';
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
export const LIMITS = { high: [100, 100_000], post: [100, 100_000], z: [-1_000_000, 10_000_000], storey: [100, 100_000] } as const;
export function cfgOf(v: unknown): BimCfg {
  const o = obj(v);
  const b = Array.isArray(o.base) && o.base.length === 2 && o.base.every(Number.isFinite) ? (o.base as [number, number]) : null;
  return { plan: elevCfg(o.plan), high: num(o.high, ...LIMITS.high), post: num(o.post, ...LIMITS.post), name: typeof o.name === 'string' ? o.name.slice(0, 100) : '', z: num(o.z, ...LIMITS.z), storey: num(o.storey, ...LIMITS.storey), base: b, plies: o.plies === 'whole' ? 'whole' : 'ask' };
}
/** 켜로 나뉜 벽을 어떻게 볼지는 여기서 고른 것을 따른다 */
class WallPlan extends Plan {
  plies: BimCfg['plies'] = 'ask';
  protected override tune(q: WallQty): void {
    q.cfg.plies = this.plies;
  }
}
const around = (l: readonly Vec2[]): number => l.reduce((n, p, i) => n + far(p, l[(i + 1) % l.length]!), 0);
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
  readonly plan: WallPlan;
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
  /** 기준점에서 가장 먼 데까지(mm) */
  away = 0;
  private gen = -1;
  /** 벽마다 물량이 말하는 넓이(mm²) */
  private told: number[] = [];
  /** 기둥에 붙은 부호들 */
  private marked = new Set<string>();

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const kept = fileGet(KEY, st);
    this.cfg = kept ? cfgOf(kept) : this.first();
    this.plan = new WallPlan(app, st);
    this.plan.onSet = () => this.set({});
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
    filePut(KEY, this.st, this.cfg);
    this.load();
  }
  setPlan(to: Partial<ElevCfg>): void {
    this.set({ plan: { ...this.cfg.plan, ...to } });
  }
  /** 문인지 창인지 정한다 */
  settle(at: Vec2, as: 'door' | 'window' | 'open' | 'wall'): void {
    this.setPlan({ own: [...this.cfg.plan.own.filter((o) => far(o, at) * this.k > 20), { x: at.x, y: at.y, as }] });
  }

  /** 도면을 읽고 세운다. 모형의 그림이 없으면 거짓 */
  load(): boolean {
    const { st, plan, cfg } = this;
    plan.cfg = cfg.plan;
    plan.plies = cfg.plies;
    if (!plan.load()) return false;
    this.gen = st.gen;
    Object.assign(this, { model: null, lines: [], lacks: new Map(), faults: [], off: [], over: [], torn: [], unsure: [], nameless: [], bent: [], lostRooms: 0, maybe: [], away: 0, told: [] });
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
    return true;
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
    const { model } = this;
    if (!model || !this.ready) return { faults: [] };
    const two = (n: number): string => String(n).padStart(2, '0');
    const when = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}T${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`;
    const text = ifcText(model, when, 'OpenCAD DWG\u00b7DXF');
    const faults = faultsIn(text, model);
    // 세운 것이 벽 물량의 길이 × 두께와 같은지
    model.storeys[0]!.walls.forEach((w, i) => {
      const t = this.told[i]!;
      if (Math.abs(size(w.parts) - t) > Math.max(1, t * 1e-4)) faults.push(`벽 ${i + 1} 물량 ${size(w.parts)} \u2260 ${t}`);
    });
    return faults.length ? { faults } : { text };
  }
}

const sets = new WeakMap<DocState, BimSet>();
export function bimOf(app: App, st: DocState): BimSet {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new BimSet(app, st)));
  if (s.late) s.load();
  return s;
}
