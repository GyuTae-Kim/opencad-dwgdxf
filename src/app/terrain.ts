/**
 * 지반 · 등고선 · 단면 · 토공량(TERRAIN — 805차)의 차례: 도면에서 높이가 든 점을 모으고, 삼각망을 짓고, 계획면과의 사이를 셈하고, 도면에 넣고, 표로 낸다. 셈은 edit/ground, 도면 읽기는 terrain-read.ts,
 * 그리기는 terrain-draw.ts, 판은 terrain-ui.ts. AutoCAD에는 이런 명령이 없다(Civil 3D의 지표면 객체가 하는 일이다): 규칙은 모두 정한 것이다
 *  - 셈은 모두 m로 하고, 첫 점의 둘레로 옮겨 자릿수를 잃지 않는다
 *  - 도면은 「넣기」를 누를 때만 바뀐다. 넣은 것에는 표지를 달아 다시 넣으면 앞의 것을 바꾸고, 도면을 고친 뒤 옛것인지 안다
 *  - 고르기는 파일마다 이 브라우저에 간직한다. 점과 선은 도면에 있다
 */
import type { Entity } from '../core/model';
import { MODEL_SPACE } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import type { ExtractResult } from '../edit/extract';
import { type Ground, type Ridge, type Shot, buildGround } from '../edit/ground/build';
import { type Contour, clipContour, contours, smoothed } from '../edit/ground/contour';
import { type GroundKind, isGroundMark, readGroundMark, sumOf } from '../edit/ground/mark';
import { aprons, reached, tidyRing } from '../edit/ground/pit';
import { type Cross, type Cut, type Path, alongCut, crossAt, endAreas, pathOf, stations } from '../edit/ground/section';
import { rimsOf } from '../edit/ground/rims';
import { type Facet, Finder, type P2, type Piece, area, cutFill, flat, overlay, without, common, zAt } from '../edit/ground/soup';
import { fillLoops, insideOf } from '../edit/ground/tin';
import { fixed } from '../edit/points/frame';
import type { App } from './app';
import type { DocState } from './docstate';
import { fileGet, filePut } from './filekeep';
import { nameOrder } from './nameorder';
import { type Seen, lineFrom, readTerrain } from './terrain-read';

const KEY = 'opencad.terrain.v1';
export const PLANS = ['none', 'level', 'slope', 'pit', 'ground'] as const;
export type PlanKind = (typeof PLANS)[number];
export const ZUNITS = ['auto', 'draw', 'm'] as const;

export interface TerrainCfg {
  /** 높이를 읽을 도면층. null이면 짐작한 것 */
  layers: string[] | null;
  zunit: (typeof ZUNITS)[number];
  /** 높이가 0인 점도 0으로 본다 */
  zero: boolean;
  /** 뺀 점 */
  off: string[];
  /** 꺾이는 선 · 바깥 경계 · 빼는 자리의 객체 */
  breaks: string[];
  edge: string | null;
  holes: string[];
  /** 이보다 긴 바깥 변의 세모를 벗긴다(m). 0이면 그대로 */
  trim: number;
  step: number;
  major: number;
  smooth: boolean;
  plan: PlanKind;
  /** 계획고(m) */
  z: number | null;
  /** 기운 면: 계획고가 놓인 점과, 올라가는 쪽의 점(도면의 자리), 기울기(%) */
  base: [number, number] | null;
  toward: [number, number] | null;
  grade: number;
  /** 다른 지반의 도면층 */
  other: string[];
  /** 계획면의 범위나 터파기의 바닥 */
  floor: string | null;
  /** 깎는 비탈과 쌓는 비탈: 1에 대한 가로. 0이면 곧추선 벽 */
  cutSide: number;
  fillSide: number;
  /** 흐트러짐(L)과 다짐(C) */
  swell: number;
  pack: number;
  axis: string | null;
  every: number;
  left: number;
  right: number;
  hs: number;
  vs: number;
  mm: number;
}
const FIRST: TerrainCfg = { layers: null, zunit: 'auto', zero: false, off: [], breaks: [], edge: null, holes: [], trim: 0, step: 1, major: 5, smooth: false, plan: 'none', z: null, base: null, toward: null, grade: 2, other: [], floor: null, cutSide: 1, fillSide: 1.5, swell: 1, pack: 1, axis: null, every: 20, left: 20, right: 20, hs: 500, vs: 100, mm: 0 };

/** 간직한 것에서 꼴이 맞는 칸만 */
function readCfg(v: unknown): TerrainCfg {
  const o = (typeof v === 'object' && v ? v : {}) as Record<string, unknown>;
  const out = { ...FIRST } as unknown as Record<string, unknown>;
  const pair = (x: unknown): boolean => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite);
  const strings = (x: unknown): boolean => Array.isArray(x) && x.every((s) => typeof s === 'string');
  for (const [k, first] of Object.entries(FIRST)) {
    const x = o[k];
    const ok = k === 'plan' ? PLANS.includes(x as PlanKind) : k === 'zunit' ? ZUNITS.includes(x as 'auto') : k === 'layers' ? x === null || strings(x) : k === 'base' || k === 'toward' ? pair(x) : k === 'edge' || k === 'floor' || k === 'axis' ? typeof x === 'string' : k === 'z' ? typeof x === 'number' && Number.isFinite(x) : Array.isArray(first) ? strings(x) : typeof x === typeof first && (typeof x !== 'number' || Number.isFinite(x));
    if (ok) out[k] = x;
  }
  return out as unknown as TerrainCfg;
}

export interface LayerRow {
  name: string;
  /** 높이가 든 점 · 높이를 알 수 없는 점 · 높이가 든 선 */
  points: number;
  blank: number;
  lines: number;
  on: boolean;
}
export interface Sums {
  cut: number;
  fill: number;
  cutArea: number;
  fillArea: number;
}

export class Terrain {
  cfg: TerrainCfg;
  mm: number | null = null;
  seen: Seen | null = null;
  layers: LayerRow[] = [];
  /** 객체의 Z를 무엇으로 읽었는지: 도면 단위인지 m인지 */
  zread: 'draw' | 'm' = 'draw';
  /** 도면의 Z 하나의 m: 도면에 넣을 때도 같은 단위로 적는다 */
  zk = 1;
  ground: Ground | null = null;
  /** 경계 안의 지반 */
  base: Facet[] = [];
  lines: Contour[] = [];
  work: Piece[] = [];
  sums: Sums = { cut: 0, fill: 0, cutArea: 0, fillArea: 0 };
  /** 계획면을 세우지 못한 까닭 */
  lack: 'z' | 'slope' | 'floor' | 'other' | null = null;
  /** 저를 가로지르는 고리 */
  knots: ('edge' | 'hole' | 'floor')[] = [];
  /** 비탈이 땅에 닿기 전에 지반이 끝나는지 */
  short = false;
  axis: Path | null = null;
  long: Cut = { ground: [], plan: [] };
  cross: Cross[] = [];
  ends: ReturnType<typeof endAreas> = { steps: [], cut: 0, fill: 0 };
  /** 옮긴 원점(도면의 자리) */
  private o: P2 = { x: 0, y: 0 };
  private gen = -1;
  private built = '';
  private sumOfGround = '';

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    this.cfg = readCfg(fileGet(KEY, st));
  }
  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  /** 도면 단위 하나의 m. 단위를 모르면 m로 본다 */
  get k(): number {
    return (this.mm ?? 1000) / 1000;
  }
  local = (p: P2): P2 => ({ x: (p.x - this.o.x) * this.k, y: (p.y - this.o.y) * this.k });
  back = (p: P2): P2 => ({ x: this.o.x + p.x / this.k, y: this.o.y + p.y / this.k });

  load(): boolean {
    const { st, app } = this;
    const seen = readTerrain(app, st);
    if (!seen) return false;
    this.gen = st.gen;
    this.mm = INSUNITS_NAMES[unitSettings(st.doc).insunits]?.mm ?? (this.cfg.mm || null);
    this.seen = seen;
    this.o = seen.spots[0]?.p ?? seen.lines[0]?.pts[0] ?? { x: 0, y: 0 };
    this.o = { x: this.o.x, y: this.o.y };
    this.built = '';
    this.compute();
    return true;
  }
  /** 넣은 것은 셀 것을 바꾸지 않는다: 도면을 다시 읽지 않는다 */
  settle(): void {
    this.gen = this.st.gen;
  }
  set(to: Partial<TerrainCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    if ('mm' in to) this.load();
    else this.compute();
  }

  /** 객체의 Z 하나의 m */
  private readZk(): number {
    const { zunit } = this.cfg;
    if (zunit === 'auto') {
      // mm나 cm 도면인데 그 단위로 보면 모두 2 m 아래이고 소수가 있으면 m로 적은 것이다
      const z = [...this.seen!.spots.map((s) => s.z), ...this.seen!.lines.flatMap((l) => l.pts.map((p) => p.z))].filter(Boolean);
      const small = this.k <= 0.01 && z.length > 0 && z.filter((v) => Math.abs(v) * this.k < 2).length > 0.9 * z.length && z.some((v) => Math.abs(v - Math.round(v)) > 1e-6);
      this.zread = small ? 'm' : 'draw';
    } else this.zread = zunit;
    return (this.zk = this.zread === 'm' ? 1 : this.k);
  }
  private shotsOn(on: ReadonlySet<string>, zk: number): { shots: Shot[]; ridges: Ridge[]; blank: P2[] } {
    const off = new Set(this.cfg.off);
    const [shots, blank]: [Shot[], P2[]] = [[], []];
    for (const s of this.seen!.spots) {
      if (!on.has(s.layer) || off.has(s.src)) continue;
      const z = s.said ?? (s.z || this.cfg.zero ? s.z * zk : null);
      if (z === null) blank.push(s.p);
      else shots.push({ ...this.local(s.p), z, src: s.src });
    }
    return { shots, blank, ridges: this.seen!.lines.filter((l) => on.has(l.layer) && !off.has(l.src)).map((l) => ({ src: l.src, closed: l.closed, pts: l.pts.map((p) => ({ ...this.local(p), z: p.z * zk })) })) };
  }
  blank: P2[] = [];
  private ring(handle: string, what: 'edge' | 'hole' | 'floor'): P2[] | null {
    const l = lineFrom(this.st, handle, 0.005 / this.k);
    const r = l && l.pts.length > 2 ? tidyRing(l.pts.map(this.local)) : [];
    if (r.length < 3) return null;
    if (!fillLoops([r])) {
      this.knots.push(what);
      return null;
    }
    return r;
  }
  /** 경계 · 빼는 자리 · 바닥의 고리(m) */
  rings: { edge: P2[] | null; holes: P2[][]; floor: P2[] | null } = { edge: null, holes: [], floor: null };

  private compute(): void {
    const { cfg, seen } = this;
    if (!seen) return;
    const zk = this.readZk();
    const rows = new Map<string, LayerRow>();
    const row = (name: string): LayerRow => rows.get(name) ?? (rows.set(name, { name, points: 0, blank: 0, lines: 0, on: false }), rows.get(name)!);
    const nodes = new Map<string, number>();
    for (const s of seen.spots) {
      const has = s.z || s.said !== null;
      row(s.layer)[has ? 'points' : 'blank']++;
      if (has && s.node) nodes.set(s.layer, (nodes.get(s.layer) ?? 0) + 1);
    }
    for (const l of seen.lines) row(l.layer).lines++;
    this.layers = [...rows.values()].filter((r) => r.points || r.lines).sort((a, b) => nameOrder(a.name, b.name));
    // 처음 고르기: 높이가 든 점 객체의 도면층, 없으면 블록의 것, 그것도 없으면 등고선처럼 높이가 든 선의 것
    const guess = [(r: LayerRow) => (nodes.get(r.name) ?? 0) > 2, (r: LayerRow) => r.points > 2, (r: LayerRow) => r.lines > 0].map((f) => this.layers.filter(f)).find((l) => l.length) ?? [];
    const on = new Set(cfg.layers ?? guess.map((r) => r.name));
    for (const r of this.layers) r.on = on.has(r.name);
    const read = this.shotsOn(on, zk);
    this.blank = read.blank;
    this.knots = [];
    this.rings = { edge: cfg.edge ? this.ring(cfg.edge, 'edge') : null, holes: cfg.holes.flatMap((x) => ((r) => (r ? [r] : []))(this.ring(x, 'hole'))), floor: cfg.floor ? this.ring(cfg.floor, 'floor') : null };
    const ridges = [...read.ridges, ...cfg.breaks.flatMap((handle): Ridge[] => {
      const l = lineFrom(this.st, handle, 0.01 / this.k);
      return l && !read.ridges.some((r) => r.src === handle) ? [{ src: handle, closed: l.closed, pts: l.pts.map((p) => ({ ...this.local(p), z: p.z ? p.z * zk : null })) }] : [];
    })];
    const key = sumOf([cfg.trim, this.k, ...read.shots.flatMap((s) => [s.x, s.y, s.z]), ...ridges.flatMap((r) => ['l', String(r.closed), ...r.pts.flatMap((p) => [p.x, p.y, String(p.z)])]), ...[this.rings.edge ?? [], ...this.rings.holes].flatMap((r) => ['r', ...r.flatMap((p) => [p.x, p.y])])]);
    if (key !== this.built) {
      this.ground = read.shots.length + ridges.length ? buildGround(read.shots, ridges, cfg.trim) : null;
      this.base = this.inside(this.ground?.faces ?? []);
      this.find = new Finder(this.base);
      this.built = key;
    }
    this.sumOfGround = key;
    this.lines = this.contoursOf();
    this.plan(zk);
    this.sections();
  }
  find: Finder<Facet> = new Finder<Facet>([]);

  /** 경계의 안, 빼는 자리의 밖 */
  private inside(faces: Facet[]): Facet[] {
    let out = faces;
    if (this.rings.edge) {
      const own: Facet[] = [];
      overlay(faces, new Finder(fillLoops([this.rings.edge])!.map((ring) => ({ ring }))), (ring, f) => void own.push({ ...f, ring }));
      out = own;
    }
    for (const h of this.rings.holes) {
      const tris = fillLoops([h])!;
      const box = h.reduce((m, p) => [Math.min(m[0]!, p.x), Math.min(m[1]!, p.y), Math.max(m[2]!, p.x), Math.max(m[3]!, p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
      out = out.flatMap((f) => {
        if (f.ring.every((p) => p.x < box[0]!) || f.ring.every((p) => p.x > box[2]!) || f.ring.every((p) => p.y < box[1]!) || f.ring.every((p) => p.y > box[3]!)) return [f];
        let rest: P2[][] = [f.ring];
        for (const t of tris) rest = rest.flatMap((r) => (common(r, t).length > 2 ? without(r, t) : [r]));
        return rest.map((ring) => ({ ...f, ring }));
      });
    }
    return out;
  }
  private contoursOf(): Contour[] {
    const { ground, cfg, rings } = this;
    if (!ground || !(cfg.step > 0)) return [];
    const net = { ...ground.tin, dead: ground.dead };
    const all = contours(cfg.smooth ? smoothed(net) : net, cfg.step);
    if (!rings.edge && !rings.holes.length) return all;
    const [within, out] = [rings.edge ? insideOf([rings.edge]) : () => true, rings.holes.map((h) => insideOf([h]))];
    return all.flatMap((c) => clipContour(c, [...(rings.edge ? [rings.edge] : []), ...rings.holes], (p) => within(p) && !out.some((f) => f(p))));
  }

  // --- 계획면 ---------------------------------------------------------------------------

  private plan(zk: number): void {
    const { cfg, base, rings } = this;
    [this.work, this.lack, this.short] = [[], null, false];
    const lack = (why: Terrain['lack']): void => void (this.lack = why);
    const work: Piece[] = [];
    if (cfg.plan !== 'none' && base.length) {
      const big = ((b) => [{ x: b[0]! - 1, y: b[1]! - 1 }, { x: b[2]! + 1, y: b[1]! - 1 }, { x: b[2]! + 1, y: b[3]! + 1 }, { x: b[0]! - 1, y: b[3]! + 1 }])(base.reduce((m, f) => f.ring.reduce((n, p) => [Math.min(n[0]!, p.x), Math.min(n[1]!, p.y), Math.max(n[2]!, p.x), Math.max(n[3]!, p.y)], m), [Infinity, Infinity, -Infinity, -Infinity]));
      /** 범위를 골랐으면 그 안에서만 */
      const over = rings.floor ? fillLoops([rings.floor])! : [big];
      const against = (planes: Facet[]): void => overlay(base, new Finder(planes), (ring, g, p) => void work.push(...cutFill(ring, g, p)));
      if (cfg.plan === 'ground') {
        const other = this.shotsOn(new Set(cfg.other), zk);
        const g = other.shots.length + other.ridges.length ? buildGround(other.shots, other.ridges, cfg.trim) : null;
        if (!g) lack('other');
        else if (!rings.floor) against(g.faces);
        else {
          const own: Facet[] = [];
          overlay(g.faces, new Finder(over.map((ring) => ({ ring }))), (ring, f) => void own.push({ ...f, ring }));
          against(own);
        }
      } else if (cfg.z === null) lack('z');
      else if (cfg.plan === 'level') against(over.map((ring) => ({ ...flat(cfg.z!), ring })));
      else if (cfg.plan === 'slope') {
        const [a, b] = [cfg.base, cfg.toward].map((p) => p && this.local({ x: p[0], y: p[1] }));
        const l = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
        if (!a || !b || !(l > 0)) lack('slope');
        else against(over.map((ring) => ({ x: a.x, y: a.y, z: cfg.z!, a: ((b.x - a.x) / l) * (cfg.grade / 100), b: ((b.y - a.y) / l) * (cfg.grade / 100), ring })));
      } else if (!rings.floor) lack('floor');
      else {
        against(over.map((ring) => ({ ...flat(cfg.z!), ring })));
        const [lo, hi] = base.reduce((m, f) => f.ring.reduce((n, p) => ((z) => [Math.min(n[0]!, z), Math.max(n[1]!, z)])(zAt(f, p)), m), [Infinity, -Infinity]);
        for (const [cut, side, high] of [[true, cfg.cutSide, hi! - cfg.z], [false, cfg.fillSide, cfg.z - lo!]] as const) {
          if (!(side > 0) || !(high > 0)) continue;
          const sign = cut ? 1 : -1;
          const from = new Map<Piece, Facet>();
          const banks = aprons(rings.floor, side * high * 1.001 + 0.01).map((f): Facet => ({ ...f, z: cfg.z!, a: (sign * f.a) / side, b: (sign * f.b) / side }));
          overlay(base, new Finder(banks), (ring, g, p) => {
            for (const x of cutFill(ring, g, p)) if (x.cut === cut) from.set(x, p);
          });
          // 바닥의 변에 닿은 것에서 이어진 데만
          const own = reached([...from.keys()], (x) => x.ring.filter((p) => Math.abs(zAt(from.get(x)!, p) - cfg.z!) < 1e-7).length > 1);
          for (const x of own) work.push(x);
        }
        this.short = this.cutShort(work);
      }
    }
    this.work = work;
    const sum = (cut: boolean, f: (p: Piece) => number): number => work.reduce((n, p) => n + (p.cut === cut ? f(p) : 0), 0);
    this.sums = { cut: sum(true, (p) => p.sum), fill: sum(false, (p) => p.sum), cutArea: sum(true, (p) => p.area), fillArea: sum(false, (p) => p.area) };
  }
  /** 비탈이 땅에 닿기 전에 지반의 끝에서 잘렸는지: 높이의 차가 남은 바깥 변의 바로 밖에 지반이 없다 */
  private cutShort(work: readonly Piece[]): boolean {
    return work.some((x) => x.ring.some((p, i) => {
      const q = x.ring[(i + 1) % x.ring.length]!;
      const l = Math.hypot(q.x - p.x, q.y - p.y);
      const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      return l > 0.01 && Math.abs(zAt(x.p, m) - zAt(x.g, m)) > 0.02 && !this.find.at({ x: m.x + ((q.y - p.y) / l) * 1e-3, y: m.y - ((q.x - p.x) / l) * 1e-3 });
    }));
  }

  // --- 단면 -----------------------------------------------------------------------------

  private sections(): void {
    const { cfg, base, work } = this;
    const l = cfg.axis ? lineFrom(this.st, cfg.axis, 0.005 / this.k) : null;
    const pts = l ? [...l.pts, ...(l.closed ? [l.pts[0]!] : [])].map(this.local) : [];
    [this.axis, this.long, this.cross, this.ends] = [null, { ground: [], plan: [] }, [], { steps: [], cut: 0, fill: 0 }];
    if (pts.length < 2 || !base.length || !(cfg.every > 0)) return;
    const path = pathOf(pts);
    if (!(path.long > 0)) return;
    this.axis = path;
    const pieces = work.length ? new Finder(work) : null;
    this.long = alongCut(path, this.find, pieces);
    this.cross = stations(path.long, cfg.every).map((s) => crossAt(path, s, [cfg.left, cfg.right], this.find, pieces));
    this.ends = endAreas(this.cross);
  }

  // --- 넣은 것이 옛것인지 -----------------------------------------------------------------

  /** 깎는 데와 쌓는 데의 테두리(m). 저마다 가장 왼쪽 아래의 귀에서 시작한다: 다른 데의 점을 고쳐 세모가 달리 나뉘어도 같은 자리는 같은 글이다 */
  private rimsAt: { work: Piece[]; rims: { cut: boolean; ring: P2[] }[] } | null = null;
  zones(): { cut: boolean; ring: P2[] }[] {
    if (this.rimsAt?.work !== this.work)
      this.rimsAt = {
        work: this.work,
        rims: [true, false].flatMap((cut) =>
          rimsOf(this.work.filter((w) => w.cut === cut)).map((ring) => {
            const from = ring.reduce((m, p, i) => (p.x < ring[m]!.x - 1e-6 || (p.x < ring[m]!.x + 1e-6 && p.y < ring[m]!.y) ? i : m), 0);
            return { cut, ring: [...ring.slice(from), ...ring.slice(0, from)] };
          }),
        ),
      };
    return this.rimsAt.rims;
  }

  /** 그것을 정하는 자료의 지문 */
  sumOf(kind: GroundKind): string {
    if (kind === 'zone') return sumOf(this.zones().flatMap(({ cut, ring }) => [String(cut), ...ring.map((p) => ((q) => `${(q.x * this.k).toFixed(4)} ${(q.y * this.k).toFixed(4)}`)(this.back(p)))]).sort());
    const { cfg: c } = this;
    const plan = [c.plan, String(c.z), ...(c.base ?? []), ...(c.toward ?? []), c.grade, c.cutSide, c.fillSide, ...(this.rings.floor ?? []).flatMap((p) => [p.x, p.y]), this.sums.cut, this.sums.fill];
    const line = this.axis ? this.axis.pts.flatMap((p) => [p.x, p.y]) : [];
    return sumOf([this.sumOfGround, ...(kind === 'contour' ? [c.step, c.major, String(c.smooth)] : kind === 'profile' ? [...plan, ...line, c.every, c.hs, c.vs] : kind === 'cross' ? [...plan, ...line, c.every, c.left, c.right, c.hs, c.vs] : [])]);
  }
  /** 도면에 넣은 것들: 갈래마다 객체와, 지금과 다른지 */
  placed(): Map<GroundKind, { list: Entity[]; late: boolean }> {
    const out = new Map<GroundKind, { list: Entity[]; late: boolean }>();
    for (const e of this.st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) {
      const m = isGroundMark(e) ? readGroundMark(e) : null;
      if (!m || m.kind === 'shot' || m.kind === 'volume' || m.kind === 'stations') continue;
      const x = out.get(m.kind) ?? { list: [], late: false };
      out.set(m.kind, x);
      x.list.push(e);
      x.late ||= m.sum !== this.sumOf(m.kind);
    }
    return out;
  }

  // --- 표 -------------------------------------------------------------------------------

  /** 토공량표: 첫 줄이 제목 */
  volumeRows(word: (ko: string) => string): string[][] {
    const { cfg, sums, ends, axis } = this;
    const v = (n: number): string => fixed(n, 1);
    const off = (a: number, b: number): string => (a > 0.05 || b > 0.05 ? `${b >= a ? '+' : ''}${fixed((100 * (b - a)) / Math.max(a, 1e-9), 1)}%` : '');
    const both = !!axis;
    const cols = [word('항목'), word('단위'), word('삼각망'), ...(both ? [word('평균 단면법'), word('차')] : [])];
    const line = (name: string, unit: string, a: number, b?: number): string[] => [name, unit, v(a), ...(both ? (b === undefined ? ['', ''] : [v(b), off(a, b)]) : [])];
    const need = (fill: number): number => fill / cfg.pack;
    const rest = (cut: number, fill: number): number => cut - need(fill);
    const left = rest(sums.cut, sums.fill);
    const more = cfg.swell !== 1 || cfg.pack !== 1;
    return [
      cols.map((_, i) => (i ? '' : word('토공량'))),
      cols,
      line(word('깎기(자연 상태)'), 'm\u00b3', sums.cut, ends.cut),
      line(word('쌓기(다진 상태)'), 'm\u00b3', sums.fill, ends.fill),
      ...(more ? [line(`${word('쌓기에 드는 자연 상태의 흙')} (C ${cfg.pack})`, 'm\u00b3', need(sums.fill), need(ends.fill))] : []),
      line(word(left >= 0 ? '남는 흙(자연 상태)' : '모자라는 흙(자연 상태)'), 'm\u00b3', Math.abs(left), left >= 0 === rest(ends.cut, ends.fill) >= 0 ? Math.abs(rest(ends.cut, ends.fill)) : undefined),
      ...(more ? [line(`${word(left >= 0 ? '남는 흙(흐트러진 상태)' : '모자라는 흙(흐트러진 상태)')} (L ${cfg.swell})`, 'm\u00b3', Math.abs(left) * cfg.swell)] : []),
      line(word('깎는 넓이'), 'm\u00b2', sums.cutArea),
      line(word('쌓는 넓이'), 'm\u00b2', sums.fillArea),
    ];
  }
  /** 측점마다의 단면적과 구간의 양 */
  stationRows(word: (ko: string) => string): string[][] {
    const { cross, ends } = this;
    const cols = [word('거리(m)'), word('지반고'), word('계획고'), word('깎는 넓이(m\u00b2)'), word('쌓는 넓이(m\u00b2)'), word('깎기(m\u00b3)'), word('쌓기(m\u00b3)'), word('깎기의 합'), word('쌓기의 합')];
    let [a, b] = [0, 0];
    return [
      cols.map((_, i) => (i ? '' : word('측점마다의 토공량'))),
      cols,
      ...cross.map((c, i) => {
        const s = ends.steps[i]!;
        [a, b] = [a + s.cut, b + s.fill];
        const [g, p] = [this.find.at(c.p), this.planAt(c.p)];
        return [fixed(c.s, 2), g ? fixed(zAt(g, c.p), 2) : '', p === null ? '' : fixed(p, 2), fixed(c.cut, 2), fixed(c.fill, 2), fixed(s.cut, 1), fixed(s.fill, 1), fixed(a, 1), fixed(b, 1)];
      }),
    ];
  }
  private planAt(p: P2): number | null {
    const x = this.work.find((w) => w.ring.every((c, i) => ((q) => (q.x - c.x) * (p.y - c.y) - (q.y - c.y) * (p.x - c.x) >= -1e-9)(w.ring[(i + 1) % w.ring.length]!)));
    return x ? zAt(x.p, p) : null;
  }
  csv(rows: string[][]): ExtractResult {
    return { columns: rows[1]!, rows: rows.slice(2) };
  }
  /** 지반의 넓이(m²)와 가장 낮은 · 높은 높이 */
  get facts(): { area: number; lo: number; hi: number } {
    return this.base.reduce((m, f) => {
      const z = f.ring.map((p) => zAt(f, p));
      return { area: m.area + area(f.ring), lo: z.reduce((a, b) => Math.min(a, b), m.lo), hi: z.reduce((a, b) => Math.max(a, b), m.hi) };
    }, { area: 0, lo: Infinity, hi: -Infinity });
  }
}

const sets = new WeakMap<DocState, Terrain>();
export function terrainOf(app: App, st: DocState): Terrain {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new Terrain(app, st)));
  if (s.late) s.load();
  return s;
}
/** 이 브라우저가 그 파일의 고르기를 간직하고 있는지: 없으면 넣은 것이 옛것인지 알 길이 없다 */
export const knownTerrain = (st: DocState): boolean => sets.has(st) || fileGet(KEY, st) !== undefined;
